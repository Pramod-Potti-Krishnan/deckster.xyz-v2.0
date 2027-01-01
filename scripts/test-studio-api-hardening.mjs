import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
import { LATER_CHANGE_FILES, LATER_STRIPS, stripLaterEnvBlocks } from './studio-later-changes.mjs' // LATER-CHANGES: registry read (API-HARDENING, restack onto 1bb42d7f): the later changes' .env.example blocks; LATER_STRIPS (Option L chain): the marked lines of the changes registered before this one
import { PREPROMO_BASE, PREPROMO_DELETED } from './studio-prepromo-strip.mjs' // LATER-CHANGES: registry read (API-HARDENING, restack onto 21b5fc08): #571 deletes the mock-token route (C-07), so this pin reads the route's base text from git at PREPROMO_BASE

// Studio API hardening v1 (security audit items 2, 5, 6, 7, 9, 10; item 4, the mock-token deletion, lives in #571). Pure decisions are executed from
// lib/api-hardening-core.ts; the route wiring is pinned by reading the route sources. No network, no database.
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const exists = path => fs.existsSync(new URL(`../${path}`, import.meta.url))
const load = path => {
  const module = { exports: {} }
  const js = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(js, { module, exports: module.exports, process: { env: {} } })
  return module.exports
}
const core = load('lib/api-hardening-core.ts')
const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message)
const ON = { STUDIO_API_HARDENING_V1_ENABLED: 'true' }

// ---- flag
assert.equal(core.isApiHardeningEnabled({}), false)
assert.equal(core.isApiHardeningEnabled({ STUDIO_API_HARDENING_V1_ENABLED: 'TRUE' }), false)
assert.equal(core.isApiHardeningEnabled(ON), true)
assert.equal(core.STUDIO_API_HARDENING_FLAG.startsWith('NEXT_PUBLIC'), false)

// ---- #2 approved gate
same(core.approvalVerdict({ enabled: false, userId: null }), { allowed: true })
assert.equal(core.approvalVerdict({ enabled: true, userId: null }).status, 401)
assert.equal(core.approvalVerdict({ enabled: true, userId: 'u1', found: true, approved: false }).status, 403)
assert.equal(core.approvalVerdict({ enabled: true, userId: 'u1', found: false }).status, 403)
assert.equal(core.approvalVerdict({ enabled: true, userId: 'u1', lookupFailed: true }).status, 503)
same(core.approvalVerdict({ enabled: true, userId: 'u1', found: true, approved: true }), { allowed: true })

// ---- #5 allow-lists + ownership
const picked = core.pickAllowedKeys({ session_id: 's', user_id: 'victim', instruction: 'x', evil: 1, theme: undefined }, core.COMPOSE_BODY_KEYS)
same(picked, { session_id: 's', instruction: 'x' })
for (const keys of [core.COMPOSE_BODY_KEYS, core.REFINE_BODY_KEYS, core.HANDOFF_BODY_KEYS]) assert.equal(keys.includes('user_id'), false)
// Every key the Studio clients send survives the allow-list.
for (const key of ['session_id', 'presentation_id', 'insert_after_index', 'instruction', 'theme', 'selections', 'research', 'job_id', 'async', 'assume_on_missing']) assert.ok(core.COMPOSE_BODY_KEYS.includes(key), key)
for (const key of ['slide_id', 'slide_index']) assert.ok(core.REFINE_BODY_KEYS.includes(key), key)
for (const key of ['idempotency_key', 'pending_request', 'theme', 'template_mode', 'template_id', 'research', 'store_name', 'attachment_store_references', 'manual_deck_summary']) assert.ok(core.HANDOFF_BODY_KEYS.includes(key), key)
assert.equal(core.sessionOwnershipVerdict({ userId: 'u1', sessionId: '', sessionOwnerId: 'u1' }).status, 400)
assert.equal(core.sessionOwnershipVerdict({ userId: 'u1', sessionId: 's', sessionOwnerId: null }).status, 404)
assert.equal(core.sessionOwnershipVerdict({ userId: 'u1', sessionId: 's', sessionOwnerId: 'u1', sessionStatus: 'deleted' }).status, 404)
assert.equal(core.sessionOwnershipVerdict({ userId: 'u1', sessionId: 's', sessionOwnerId: 'u2' }).status, 403)
assert.equal(core.sessionOwnershipVerdict({ userId: 'u1', sessionId: 's', sessionOwnerId: 'u1', presentationOwnerIds: ['u1', 'u2'] }).status, 403)
same(core.sessionOwnershipVerdict({ userId: 'u1', sessionId: 's', sessionOwnerId: 'u1', presentationOwnerIds: ['u1'] }), { allowed: true })

// ---- #9 admin identity
const offEnv = { DEV_BYPASS_EMAIL: 'dev@x.com', ADMIN_EMAILS: 'boss@x.com' }
assert.equal(core.isAdminEmail('dev@x.com', offEnv), true, 'flag off keeps the old rule')
assert.equal(core.isAdminEmail('boss@x.com', offEnv), false)
const onEnv = { ...offEnv, ...ON, ADMIN_EMAILS: ' Boss@x.com , ops@x.com ' }
assert.equal(core.isAdminEmail('dev@x.com', onEnv), false, 'DEV_BYPASS_EMAIL alone is not admin')
assert.equal(core.isAdminEmail('boss@x.com', onEnv), true)
assert.equal(core.isAdminEmail('OPS@x.com', onEnv), true)
assert.equal(core.isAdminEmail(null, onEnv), false)
assert.equal(core.isAdminEmail('dev@x.com', { ...ON, DEV_BYPASS_EMAIL: 'dev@x.com' }), false, 'unset ADMIN_EMAILS = nobody')
assert.equal(core.isAdminEmail('dev@x.com', { ...ON, DEV_BYPASS_EMAIL: 'dev@x.com', ADMIN_EMAILS: ' , ' }), false, 'empty list = nobody')
assert.equal(core.isAdminEmail('', { ...ON, ADMIN_EMAILS: '' }), false, 'empty email with an empty list is not admin')
assert.equal(core.isAdminEmail('', { DEV_BYPASS_EMAIL: '' }), false, 'flag off: an empty email never matches an empty DEV_BYPASS_EMAIL')
assert.equal(core.isAdminEmail(undefined, { DEV_BYPASS_EMAIL: undefined }), false)
assert.equal(core.isAdminEmail('Dev@x.com', offEnv), false, 'flag off keeps the exact-case rule')
assert.equal(core.isAdminEmail('boss@x.com', { ...offEnv, STUDIO_API_HARDENING_V1_ENABLED: 'false' }), false)

// ---- #7 unlock lockout
same(core.unlockVerdict({ ipFailures: 4, slugFailures: 49 }), { allowed: true })
assert.equal(core.unlockVerdict({ ipFailures: 5, slugFailures: 0 }).allowed, false)
assert.equal(core.unlockVerdict({ ipFailures: 0, slugFailures: 50 }).allowed, false)
assert.equal(core.passcodeLengthPlausible('12345', 6), false)
assert.equal(core.passcodeLengthPlausible('123456', 6), true)
assert.equal(core.passcodeLengthPlausible('x'.repeat(129), 6), false)

// ---- #6 spoken-answer cache path
assert.equal(core.spokenAnswerCachePath('nova', 'abc123', 'mp3'), 'spoken/answers/nova.abc123.mp3')
assert.equal(core.spokenAnswerCachePath('../x', 'k/y', 'mp3').split('/').length, 3, 'caller text cannot add path segments')

// ---- route wiring
const costRoutes = [
  'app/api/director/ws-token/route.ts', 'app/api/identity/text-labs-token/route.ts',
  'app/api/slides/compose/route.ts', 'app/api/slides/refine/route.ts',
  'app/api/director/sessions/[sourceSessionId]/handoff/route.ts',
  'app/api/narration/render/route.ts', 'app/api/narration/script/route.ts', 'app/api/narration/voice/sample/[voiceId]/route.ts',
  'app/api/upload/route.ts', 'app/api/studio-deck-import/route.ts',
  'app/api/templates/route.ts', 'app/api/templates/[id]/enrich/route.ts', 'app/api/templates/[id]/blueprint/route.ts',
  'app/api/themes/route.ts',
  'app/api/knowledge-graph/backfill/route.ts', 'app/api/knowledge-graph/query/route.ts', 'app/api/knowledge-graph/search/route.ts',
]
for (const route of costRoutes) {
  const src = read(route)
  assert.match(src, /import \{[^}]*requireApprovedUser[^}]*\} from '@\/lib\/api-hardening'/, route)
  assert.match(src, /const notApproved = await requireApprovedUser\(\)\n\s+if \(notApproved\) return notApproved/, route)
}
for (const route of ['app/api/slides/compose/route.ts', 'app/api/slides/refine/route.ts', 'app/api/director/sessions/[sourceSessionId]/handoff/route.ts', 'app/api/slides/jobs/[jobId]/route.ts']) {
  assert.match(read(route), /await requireSessionOwner\(sessionUser\?\.id,/, `${route} owner check uses the id, not the e-mail`)
}
for (const route of ['app/api/slides/compose/route.ts', 'app/api/slides/refine/route.ts', 'app/api/director/sessions/[sourceSessionId]/handoff/route.ts']) {
  assert.match(read(route), /isApiHardeningEnabled\(\) \? pickAllowedKeys\(body, [A-Z_]+_BODY_KEYS\) : body/, route)
}
// Server-side flag only.
assert.equal(read('lib/api-hardening.ts').includes('NEXT_PUBLIC'), false)
assert.equal(read('lib/api-hardening-core.ts').includes('NEXT_PUBLIC_'), false)
// Piece 002: requireApprovedUser is unconditional (no off path); wider owner checks stay behind STUDIO_API_HARDENING_V1_ENABLED.
const apiHardeningSrc = read('lib/api-hardening.ts')
assert.doesNotMatch(apiHardeningSrc, /requireApprovedUser\(\): Promise<NextResponse \| null> \{\n\s+if \(!isApiHardeningEnabled\(\)\) return null/)
assert.match(apiHardeningSrc, /requireSessionOwner\([\s\S]*?\): Promise<NextResponse \| null> \{\n\s+if \(!isApiHardeningEnabled\(\)\) return null/)

// #4 is not this branch's: the mock-token deletion lives in #571, so the route is the base's, byte for byte (pinned in the strip section below).

// #10 activate compares the id (unflagged).
const activate = read('app/api/sessions/[id]/activate/route.ts')
assert.match(activate, /chatSession\.userId !== userId/)
assert.equal(activate.includes('chatSession.userId !== session.user.email'), false)

// #9 admin routes + middleware + server admin layout go through isAdminEmail, and all 6 human admin API handlers require live approval.
for (const route of ['app/api/admin/users/route.ts', 'app/api/admin/users/approve/route.ts', 'app/api/admin/coupons/route.ts', 'app/api/admin/coupons/[id]/route.ts', 'app/api/admin/cleanup-sessions/route.ts', 'middleware.ts', 'app/admin/layout.tsx']) {
  const src = read(route)
  assert.match(src, /isAdminEmail\(/, route)
  assert.equal(/!==? process\.env\.DEV_BYPASS_EMAIL|=== process\.env\.DEV_BYPASS_EMAIL/.test(src), false, route)
}
for (const [route, expectedCalls] of [
  ['app/api/admin/users/route.ts', 1],
  ['app/api/admin/users/approve/route.ts', 1],
  ['app/api/admin/coupons/route.ts', 2],
  ['app/api/admin/coupons/[id]/route.ts', 1],
  ['app/api/admin/cleanup-sessions/route.ts', 1],
]) {
  const src = read(route)
  assert.match(src, /import \{[^}]*requireApprovedUser[^}]*\} from ['"]@\/lib\/api-hardening['"]/, route)
  assert.equal((src.match(/requireApprovedUser\(\)/g) ?? []).length, expectedCalls, `${route} calls requireApprovedUser() ${expectedCalls} time(s)`)
}
{
  const cleanupSrc = read('app/api/admin/cleanup-sessions/route.ts')
  const postIdx = cleanupSrc.indexOf('export async function POST(')
  assert.ok(postIdx > 0, 'cleanup-sessions exports POST')
  assert.equal(cleanupSrc.slice(postIdx).includes('requireApprovedUser'), false, 'cleanup-sessions POST stays cron-only without requireApprovedUser')
}

// #7 unlock + #6 speak wiring (Piece 005, CA2-2359 §B.3: POST /api/narration/speak returns 404 and reads nothing).
const unlock = read('app/api/publish/[slug]/unlock/route.ts')
assert.match(unlock, /unlockVerdict\(\{ ipFailures, slugFailures \}\)/)
assert.match(unlock, /status: 429/)
assert.match(unlock, /recordRateEvent\(RATE_BUCKET_UNLOCK/)
const speak = read('app/api/narration/speak/route.ts')
assert.ok(!/prisma|getMedia|putMedia|speakAnswer|speakFixedLine|spokenAnswerCachePath|evaluateLimits/.test(speak), 'speak route must not import/call DB, storage, or TTS')
{
  const speakMod = { exports: {} }
  const speakJs = ts.transpileModule(speak, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  let speakDbOrServiceReads = 0
  let speakBodyReads = 0
  vm.runInNewContext(speakJs, {
    module: speakMod,
    exports: speakMod.exports,
    require(id) {
      if (id === 'next/server') {
        return {
          NextResponse: class {
            static json(body, init = {}) {
              return { status: init.status ?? 200, body, headers: new Headers(init.headers) }
            }
          },
        }
      }
      speakDbOrServiceReads += 1
      throw new Error(`Unexpected import ${id} in closed POST /api/narration/speak`)
    },
    process: { env: {} },
    console,
    Headers,
  })
  const trapReq = {
    headers: { get() { speakBodyReads += 1; throw new Error('speak must not read headers') } },
    json() { speakBodyReads += 1; throw new Error('speak must not read request body') },
    text() { speakBodyReads += 1; throw new Error('speak must not read request text') },
  }
  const speakRes = await speakMod.exports.POST(trapReq)
  assert.equal(speakRes.status, 404, 'POST /api/narration/speak must return 404')
  assert.equal(speakRes.body?.error, 'Not found', 'POST /api/narration/speak must answer Not found')
  assert.equal(speakDbOrServiceReads, 0, 'POST /api/narration/speak must read zero DB/storage/TTS modules')
  assert.equal(speakBodyReads, 0, 'POST /api/narration/speak must read zero request bytes/headers')
}
assert.match(read('prisma/schema.prisma'), /@@map\("fe_api_rate_events"\)/)
assert.ok(exists('prisma/sql/20261104_api_rate_events.sql'))

// ---- strip, registry, .env.example block, own commits (FRONTEND-1 completion, 4 Nov) ---------------------------
const { execFileSync } = await import('node:child_process')
const strip = await import('./studio-api-hardening-strip.mjs')
const registry = await import('./studio-later-changes.mjs')
const repo = new URL('..', import.meta.url).pathname
const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const BASE = process.env.API_HARDENING_BASE || strip.BASE_COMMIT
const hasCommit = commit => { try { git('cat-file', '-e', `${commit}^{commit}`); return true } catch { return false } }
const PIECE_002_SUPERSEDED = new Set([
  'middleware.ts',
  'lib/api-hardening.ts',
  'scripts/test-studio-api-hardening.mjs',
  'app/api/admin/users/route.ts',
  'app/api/admin/users/approve/route.ts',
  'app/api/admin/coupons/route.ts',
  'app/api/admin/coupons/[id]/route.ts',
  'app/api/admin/cleanup-sessions/route.ts',
  // Piece 005 (CA2-2359 §B.3): speak route closed with 404; unlock rate-limit made unconditional
  'app/api/narration/speak/route.ts',
  'app/api/publish/[slug]/unlock/route.ts',
])
const baseOf = rel => { try { return git('show', `${BASE}:${rel}`) } catch { return null } }
const afterApiHardening = LATER_STRIPS.slice(LATER_STRIPS.indexOf(strip.stripApiHardening) + 1)
const postStripsOrdered = [...afterApiHardening.filter(fn => typeof fn === 'function' && fn.stripFirst === true), ...afterApiHardening.filter(fn => typeof fn !== 'function' || fn.stripFirst !== true)]
const otherStrips = (rel, text) => typeof text !== 'string' ? text : ((t) => rel !== 'prisma/schema.prisma' ? t : LATER_STRIPS.filter(fn => fn !== strip.stripApiHardening).reduce((out, fn) => { const next = typeof fn === 'function' ? fn(rel, out) : out; return typeof next === 'string' ? next : out }, t))(postStripsOrdered.reduce((out, fn) => { const next = typeof fn === 'function' ? fn(rel, out) : out; return typeof next === 'string' ? next : out }, text)) // LATER-CHANGES: registry read (STUDIO-VOICE-CORE, carrier 2): every owned file is first read past the changes registered AFTER this one (the voice port teaches the legal short links proof two lines); then, as before, // LATER-CHANGES: registry read (API-HARDENING, Option L chain): the schema is read as this change left it, whatever the changes registered before it marked in it (#576's schema model, added after BASE); every other owned file is compared as before, because the registered strips of changes already in BASE put back older text this change's pairs do not expect

/** Every failure of the strip / registry contract for a file map (rel -> text now). Empty = holds. */
function stripFailures(files, mod = strip) {
  const out = []
  for (const rel of [...Object.keys(mod.API_HARDENING_EDITS), '.env.example']) {
    if (PIECE_002_SUPERSEDED.has(rel)) continue
    const now = files[rel]
    if (typeof now !== 'string') { out.push(`${rel}: missing`); continue }
    if (now === baseOf(rel)) out.push(`${rel}: not changed by this change`)
    if ((rel === '.env.example' ? stripLaterEnvBlocks(rel, mod.stripApiHardening(rel, now)) : mod.stripApiHardening(rel, otherStrips(rel, now))) !== (rel === '.env.example' ? stripLaterEnvBlocks(rel, baseOf(rel)) : otherStrips(rel, baseOf(rel)))) out.push(`${rel}: strip does not give the base byte for byte`) // LATER-CHANGES: registry read (API-HARDENING): .env.example is compared without the blocks other registered changes appended after BASE
  }
  for (const rel of mod.API_HARDENING_NEW_FILES) if (baseOf(rel) !== null) out.push(`${rel}: listed as new but in the base`)
  if (mod.API_HARDENING_DELETED.length) out.push('this branch deletes nothing (the mock-token deletion lives in #571)')
  if (files['app/api/dev/mock-token/route.ts'] !== baseOf('app/api/dev/mock-token/route.ts')) out.push('app/api/dev/mock-token/route.ts is not the base byte for byte')
  for (const rel of ['app/api/admin/coupons/route.ts', 'app/api/admin/coupons/[id]/route.ts', 'app/api/admin/cleanup-sessions/route.ts']) {
    if (!/return isAdminEmail\(email\)/.test(files[rel] || '')) out.push(`${rel}: isAdmin does not go through isAdminEmail`)
    if (/DEV_BYPASS_EMAIL\n/.test((files[rel] || '').replace(/\/\/.*$/gm, ''))) out.push(`${rel}: still compares DEV_BYPASS_EMAIL in code`)
  }
  const env = files['.env.example'] || ''
  if (env.split('\n' + mod.API_HARDENING_ENV_BLOCK).length !== 2) out.push('.env.example: the block is not there exactly once')
  if (!registry.LATER_ENV_BLOCKS.slice(registry.LATER_ENV_BLOCKS.indexOf(mod.API_HARDENING_ENV_BLOCK) + 1).reduce((text, block) => { const body = String(block).replace(/^\n+/, '').replace(/\n+$/, ''); return body === '' ? text : text.replace(`\n${body}\n`, () => '') }, env).endsWith(mod.API_HARDENING_ENV_BLOCK)) out.push('.env.example: the block is not at the end') // LATER-CHANGES: registry read (BILLING-F4F6): the block is the last one of this change and the ones before it; the blocks registered AFTER this one (#569, #584 ...) are read past
  if (!/^STUDIO_API_HARDENING_V1_ENABLED="false"$/m.test(mod.API_HARDENING_ENV_BLOCK) || !/^ADMIN_EMAILS=""$/m.test(mod.API_HARDENING_ENV_BLOCK)) out.push('env block: flag off and ADMIN_EMAILS empty')
  return out
}

/** The registry's three lines: present once, LATER-CHANGE marked, last in each list. */
function registryFailures(text) {
  const out = []
  for (const [list, name] of [['LATER_CHANGE_FILES', 'API_HARDENING_SCOPE_FILES'], ['LATER_ENV_BLOCKS', 'API_HARDENING_ENV_BLOCK'], ['LATER_STRIPS', 'stripApiHardening']]) {
    const body = (text.split(`export const ${list} = `)[1] || '').split('\n  // one line per later change, above this comment')[0]
    const lines = body.split('\n').filter(line => line.includes('LATER-CHANGE'))
    const mine = lines.filter(line => line.includes(`'./studio-api-hardening-strip.mjs')).${name}`))
    if (mine.length !== 1) out.push(`${list}: ${mine.length} lines`)
    else if (((base) => lines.slice(lines.indexOf(mine[0]) + 1).some(line => base.includes(line)))(((baseOf('scripts/studio-later-changes.mjs') || '').split(`export const ${list} = `)[1] || '').split('\n  // one line per later change, above this comment')[0].split('\n'))) out.push(`${list}: not after every line of its base`) // LATER-CHANGES: registry read (BILLING-F4F6): this change's line comes after every line its base registry has; the lines registered AFTER it (#569, #584 ...) are read past
  }
  return out
}

assert.ok(registry.LATER_CHANGE_FILES.has('app/api/admin/coupons/route.ts'))
assert.ok(registry.LATER_ENV_BLOCKS.includes(strip.API_HARDENING_ENV_BLOCK))
assert.ok(registry.LATER_STRIPS.includes(strip.stripApiHardening))
for (const rel of Object.keys(strip.API_HARDENING_EDITS)) assert.ok(strip.API_HARDENING_SCOPE_FILES.has(rel), rel)

if (hasCommit(BASE) && hasCommit(PREPROMO_BASE)) {
  const owned = [...Object.keys(strip.API_HARDENING_EDITS), '.env.example', 'app/api/dev/mock-token/route.ts', 'app/api/admin/coupons/route.ts', 'app/api/admin/coupons/[id]/route.ts', 'app/api/admin/cleanup-sessions/route.ts']
  const MOCK = 'app/api/dev/mock-token/route.ts'
  const mockDeletedLater = PREPROMO_DELETED.includes(MOCK) && LATER_CHANGE_FILES.has(MOCK) && !exists(MOCK) // LATER-CHANGES: registry read (API-HARDENING, restack onto 21b5fc08): a registered later change deletes the route; every assertion about it below is unchanged and reads its base text
  const files = Object.fromEntries(owned.map(rel => [rel, rel === MOCK && mockDeletedLater ? git('show', `${PREPROMO_BASE}:${MOCK}`) : read(rel)])) // LATER-CHANGES: registry read (API-HARDENING, restack onto 21b5fc08): mock-token from PREPROMO_BASE when a registered later change deletes it
  same(stripFailures(files), [], 'strip contract')
  same(registryFailures(read('scripts/studio-later-changes.mjs')), [], 'registry lines')

  // own commits, by subject: every file an own commit touches is in scope, and every scope file that differs from the base was touched by an own commit.
  const own = git('log', '--no-merges', '--format=%H %s', `${BASE}..HEAD`).split('\n').filter(Boolean).filter(line => line.slice(41).includes(strip.API_HARDENING_SUBJECT))
  assert.ok(own.length >= 1, 'at least one own commit')
  const ownFiles = new Set(own.flatMap(line => git('show', '--name-only', '--format=', line.slice(0, 40)).split('\n').filter(Boolean)))
  for (const rel of ownFiles) assert.ok(strip.API_HARDENING_SCOPE_FILES.has(rel) || git('diff', '--name-only', `${BASE}..HEAD`, '--', rel).trim() === (rel === MOCK && mockDeletedLater ? MOCK : ''), `own commit touches ${rel}, outside scope, and leaves it changed`) // a file put back to the base (mock-token, the D1 proof) nets to nothing; LATER-CHANGES: registry read (API-HARDENING, restack onto 21b5fc08): mock-token nets to exactly the registered later change's deletion
  const changed = git('diff', '--name-only', `${BASE}..HEAD`).split('\n').filter(Boolean).filter(rel => strip.API_HARDENING_SCOPE_FILES.has(rel) && !PIECE_002_SUPERSEDED.has(rel))
  for (const rel of changed) assert.ok(ownFiles.has(rel), `${rel} changed but not by an own commit`)
  assert.equal(git('diff', '--name-only', `${BASE}..HEAD`, '--', 'app/api/dev/mock-token/route.ts').trim(), mockDeletedLater ? MOCK : '', 'mock-token untouched in the committed tree') // LATER-CHANGES: registry read (API-HARDENING, restack onto 21b5fc08): untouched, or exactly the registered later change's deletion

  // mutants: each must be caught.
  const mutants = {
    'coupons back to DEV_BYPASS_EMAIL': f => ({ ...f, 'app/api/admin/coupons/route.ts': f['app/api/admin/coupons/route.ts'].replace('return isAdminEmail(email)', 'return !!email && email === process.env.DEV_BYPASS_EMAIL') }),
    'ws-token edit lost a context byte': f => ({ ...f, 'app/api/director/ws-token/route.ts': f['app/api/director/ws-token/route.ts'].replace("import { requireApprovedUser } from '@/lib/api-hardening'\n", "import { requireApprovedUser } from '@/lib/api-hardening';\n") }),
    'mock-token deleted again': f => ({ ...f, 'app/api/dev/mock-token/route.ts': undefined }),
    'mock-token edited': f => ({ ...f, 'app/api/dev/mock-token/route.ts': f['app/api/dev/mock-token/route.ts'] + '\n' }),
    'env block twice': f => ({ ...f, '.env.example': f['.env.example'] + '\n' + strip.API_HARDENING_ENV_BLOCK }),
    'env block missing': f => ({ ...f, '.env.example': strip.stripApiHardening('.env.example', f['.env.example']) }),
  }
  for (const [name, mutate] of Object.entries(mutants)) assert.ok(stripFailures(mutate(files)).length > 0, `mutant survived: ${name}`)
  const deleting = { ...strip, API_HARDENING_DELETED: ['app/api/dev/mock-token/route.ts'] }
  assert.ok(stripFailures(files, deleting).length > 0, 'mutant survived: strip lists mock-token as deleted')
  const regText = read('scripts/studio-later-changes.mjs')
  const regMutants = {
    'strip line removed': regText.replace(/\n.*\.stripApiHardening, \/\/ LATER-CHANGE.*/, ''),
    'env line above an older one': (() => { const mineLine = regText.split('\n').find(line => line.includes('.API_HARDENING_ENV_BLOCK, // LATER-CHANGE')), older = (baseOf('scripts/studio-later-changes.mjs') || '').split('\n').filter(line => /_ENV_BLOCK, \/\/ LATER-CHANGE/.test(line)).at(-1); return regText.replace(`${mineLine}\n`, () => '').replace(older, () => `${mineLine}\n${older}`) })(), // LATER-CHANGES: registry read (BILLING-F4F6): this change's block line moved above the last env block line its base has (a line registered before it), whatever was registered after it
    'scope line doubled': regText.replace(/(\n.*\.API_HARDENING_SCOPE_FILES, \/\/ LATER-CHANGE.*)/, '$1$1'),
  }
  for (const [name, text] of Object.entries(regMutants)) { assert.notEqual(text, regText, name); assert.ok(registryFailures(text).length > 0, `mutant survived: ${name}`) }
} else {
  console.log(`  SKIP historical strip pin: ${BASE.slice(0, 8)} or ${PREPROMO_BASE.slice(0, 8)} is not in this shallow clone`)
}
const admin = env => core.isAdminEmail('boss@x.com', env)
assert.ok([{ ...ON, ADMIN_EMAILS: 'BOSS@X.COM' }, { ...ON, ADMIN_EMAILS: 'a@x.com,boss@x.com' }].every(admin), 'list + case')

// ---- Piece 002 proofs: approved_routes & revoked_admin (offline, real transpiled sources, zero network/DB) -----
const nodeCrypto = await import('node:crypto')

function compileCjs(rel) {
  const res = ts.transpileModule(read(rel), {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  const errors = (res.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${rel} transpiles cleanly`)
  return res.outputText
}

function makeNextResponse() {
  return class FakeNextResponse extends Response {
    static json(body, init = {}) {
      const headers = new Headers(init?.headers)
      if (!headers.has('content-type')) headers.set('content-type', 'application/json')
      return new FakeNextResponse(JSON.stringify(body), { status: init?.status ?? 200, headers })
    }
    static next() {
      return { kind: 'next' }
    }
    static redirect(url) {
      return { kind: 'redirect', url: String(url) }
    }
  }
}

function loadRealModule(rel, { env = {}, deps = {}, globals = {} } = {}) {
  const cache = new Map()
  const NextResponse = makeNextResponse()
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const loadOne = (file) => {
    if (cache.has(file)) return cache.get(file).exports
    const mod = { exports: {} }
    cache.set(file, mod)
    const req = (spec) => {
      if (spec in deps) return typeof deps[spec] === 'function' && deps[spec].__lazy ? deps[spec]() : deps[spec]
      if (spec === 'next/server') return { NextResponse, NextRequest: class {}, after: deps.__after ?? (() => {}) }
      if (spec === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: 'Fragment' }
      if (spec === 'crypto' || spec === 'node:crypto') return { ...nodeCrypto, default: nodeCrypto }
      if (spec.startsWith('@/')) {
        const base = spec.slice(2)
        const target = exists(`${base}.ts`) ? `${base}.ts` : exists(`${base}.tsx`) ? `${base}.tsx` : null
        if (target) return loadOne(target)
      }
      if (spec.startsWith('./')) {
        const dir = file.split('/').slice(0, -1).join('/')
        const base = dir ? `${dir}/${spec.slice(2)}` : spec.slice(2)
        const target = exists(`${base}.ts`) ? `${base}.ts` : exists(`${base}.tsx`) ? `${base}.tsx` : null
        if (target) return loadOne(target)
      }
      throw new Error(`Unexpected import ${spec} in ${file}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env },
      console: { log() {}, info() {}, warn() {}, error() {} },
      Buffer, URL, URLSearchParams, Headers, Request, Response, FormData, Blob, Uint8Array, DataView,
      AbortController, AbortSignal, TextEncoder, TextDecoder, Promise, Date, Math, JSON, Object, Array,
      Map, Set, Number, String, Boolean, Error, TypeError, RegExp, setTimeout, clearTimeout,
      crypto: nodeCrypto.webcrypto,
      ...globals,
    }
    vm.runInNewContext(compileCjs(file), sandbox, { filename: file })
    return mod.exports
  }
  return loadOne(rel)
}

function makeWavBytes() {
  const data = 1600 * 2
  const b = Buffer.alloc(44 + data)
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(data, 40)
  return new Uint8Array(b)
}

function makeHardeningHarness() {
  const state = {
    env: {},
    session: null,
    dbUser: null,
    dbThrows: false,
    approvalLookups: 0,
    ownerLookups: 0,
  }
  const prisma = {
    user: {
      findUnique: async (args) => {
        state.approvalLookups += 1
        if (state.dbThrows) throw new Error('db unavailable')
        if (!state.dbUser || state.dbUser.id !== args?.where?.id) return null
        return { approved: state.dbUser.approved }
      },
    },
    chatSession: {
      findUnique: async () => { state.ownerLookups += 1; return null },
      findFirst: async () => { state.ownerLookups += 1; return null },
    },
  }
  const mod = loadRealModule('lib/api-hardening.ts', {
    env: state.env,
    deps: {
      'next-auth': { getServerSession: async () => state.session },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': { prisma },
    },
  })
  return { state, mod }
}

const DENIAL_CASES = [
  ['401 signed out', { session: null, dbUser: null, dbThrows: false }, 401, 'Unauthorized'],
  ['401 session missing id', { session: { user: { email: 'user@example.test', approved: true } }, dbUser: { id: 'u1', approved: true }, dbThrows: false }, 401, 'Unauthorized'],
  ['403 revoked with stale approved JWT', { session: { user: { id: 'u1', email: 'user@example.test', approved: true } }, dbUser: { id: 'u1', approved: false }, dbThrows: false }, 403, 'account_pending_approval'],
  ['403 missing DB user row', { session: { user: { id: 'u1', email: 'user@example.test', approved: true } }, dbUser: null, dbThrows: false }, 403, 'account_pending_approval'],
  ['503 approval DB lookup error', { session: { user: { id: 'u1', email: 'user@example.test', approved: true } }, dbUser: { id: 'u1', approved: true }, dbThrows: true }, 503, 'Could not verify account approval'],
]

async function approved_routes() {
  let checks = 0
  const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1 }
  const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks += 1 }

  // 1. Real requireApprovedUser() is unconditional (STUDIO_API_HARDENING_V1_ENABLED unset / false / true),
  //    while requireSessionOwner() stays flag-gated.
  for (const flagVal of [undefined, 'false', 'true']) {
    const { state, mod } = makeHardeningHarness()
    if (flagVal !== undefined) state.env.STUDIO_API_HARDENING_V1_ENABLED = flagVal
    for (const [label, cfg, status, error] of DENIAL_CASES) {
      state.session = cfg.session
      state.dbUser = cfg.dbUser
      state.dbThrows = cfg.dbThrows
      const res = await mod.requireApprovedUser()
      ok(res instanceof Response, `requireApprovedUser (${flagVal ?? 'unset'}) ${label}: returns Response`)
      eq(res.status, status, `requireApprovedUser (${flagVal ?? 'unset'}) ${label}: status`)
      eq((await res.json()).error, error, `requireApprovedUser (${flagVal ?? 'unset'}) ${label}: error`)
      eq(res.headers.get('cache-control'), 'no-store', `requireApprovedUser (${flagVal ?? 'unset'}) ${label}: no-store`)
    }
    state.session = { user: { id: 'u1', email: 'user@example.test', approved: false } }
    state.dbUser = { id: 'u1', approved: true }
    state.dbThrows = false
    eq(await mod.requireApprovedUser(), null, `requireApprovedUser (${flagVal ?? 'unset'}): live DB approved=true allows even when JWT is stale false`)

    state.ownerLookups = 0
    const ownerRes = await mod.requireSessionOwner('u1', 'missing-session')
    if (flagVal === 'true') {
      eq(ownerRes.status, 404, 'requireSessionOwner enforces when STUDIO_API_HARDENING_V1_ENABLED=true')
      ok(state.ownerLookups > 0, 'requireSessionOwner queries DB when flag is on')
    } else {
      eq(ownerRes, null, `requireSessionOwner stays off when STUDIO_API_HARDENING_V1_ENABLED=${flagVal ?? 'unset'}`)
      eq(state.ownerLookups, 0, 'requireSessionOwner skips DB when flag is off')
    }
  }

  // Shared helper: run one route with real requireApprovedUser() wired through a controlled DB & upstream spy.
  async function assertEntryDenials({ name, envOff, envOn, invoke, counters }) {
    const hardening = makeHardeningHarness()
    // STUDIO_API_HARDENING_V1_ENABLED intentionally left UNSET: approval must have no off path.
    const resetCounters = () => {
      for (const key of Object.keys(counters)) counters[key] = 0
      hardening.state.approvalLookups = 0
    }
    if (envOff) {
      resetCounters()
      hardening.state.session = null
      hardening.state.dbUser = null
      hardening.state.dbThrows = false
      const offRes = await invoke(envOff, hardening.mod)
      eq(offRes.status, 404, `${name}: feature-off returns 404 before approval`)
      eq(hardening.state.approvalLookups, 0, `${name}: feature-off performs 0 approval DB lookups`)
      for (const [k, v] of Object.entries(counters)) eq(v, 0, `${name}: feature-off has 0 ${k}`)
    }
    for (const [label, cfg, expectedStatus, expectedError] of DENIAL_CASES) {
      resetCounters()
      hardening.state.session = cfg.session
      hardening.state.dbUser = cfg.dbUser
      hardening.state.dbThrows = cfg.dbThrows
      const res = await invoke(envOn, hardening.mod)
      eq(res.status, expectedStatus, `${name} [${label}]: status unchanged`)
      eq((await res.json()).error, expectedError, `${name} [${label}]: error body unchanged`)
      for (const [k, v] of Object.entries(counters)) eq(v, 0, `${name} [${label}]: 0 ${k}`)
    }
    // Approved account succeeds
    resetCounters()
    hardening.state.session = { user: { id: 'u1', email: 'owner@example.test', approved: true } }
    hardening.state.dbUser = { id: 'u1', approved: true }
    hardening.state.dbThrows = false
    const okRes = await invoke(envOn, hardening.mod)
    eq(okRes.status, 200, `${name} [approved]: succeeds`)
  }

  // 2. GET & POST app/api/composer-library/[...path]/route.ts
  for (const method of ['GET', 'POST']) {
    const counters = { fetch: 0, bodyRead: 0, routeDb: 0 }
    await assertEntryDenials({
      name: `${method} /api/composer-library/[...path]`,
      envOff: { NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'false' },
      envOn: {
        NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true',
        COMPOSER_DIRECTOR_URL: 'https://directorv40-uat.up.railway.app',
        COMPOSER_FRONTDOOR_TOKEN: 'frontdoor-test-token',
      },
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('app/api/composer-library/[...path]/route.ts', {
          env,
          deps: {
            'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/api-hardening': apiHardening,
            '@/lib/prisma': {
              prisma: {
                user: { findUnique: async () => { counters.routeDb += 1; return { id: 'u1' } } },
                chatSession: { findFirst: async () => { counters.routeDb += 1; return { id: 'sess-1' } } },
              },
            },
          },
          globals: {
            fetch: async () => { counters.fetch += 1; return Response.json({ ok: true }, { status: 200 }) },
          },
        })
        const payload = JSON.stringify({ session_id: 'sess-1' })
        const req = {
          method,
          headers: new Headers(method === 'POST' ? { 'content-type': 'application/json' } : {}),
          body: method === 'POST'
            ? {
                getReader() {
                  counters.bodyRead += 1
                  let done = false
                  return {
                    async read() {
                      if (done) return { done: true, value: undefined }
                      done = true
                      return { done: false, value: new TextEncoder().encode(payload) }
                    },
                    async cancel() {},
                  }
                },
              }
            : null,
        }
        const pathParts = method === 'GET' ? ['templates'] : ['templates', 'tpl-1', 'use']
        return mod[method](req, { params: Promise.resolve({ path: pathParts }) })
      },
    })
  }

  // 3. lib/studio-templates-live-relay.ts
  {
    const counters = { fetch: 0, routeDb: 0 }
    await assertEntryDenials({
      name: 'relayTemplatesLive (lib/studio-templates-live-relay.ts)',
      envOff: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: 'false', NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true' },
      envOn: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE: 'true',
        NEXT_PUBLIC_COMPOSER_LIBRARY_ENABLED: 'true',
        COMPOSER_DIRECTOR_URL: 'https://directorv40-uat.up.railway.app',
        COMPOSER_FRONTDOOR_TOKEN: 'frontdoor-test-token',
      },
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('lib/studio-templates-live-relay.ts', {
          env,
          deps: {
            'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/api-hardening': apiHardening,
            '@/lib/prisma': { prisma: { user: { findUnique: async () => { counters.routeDb += 1; return { id: 'u1' } } } } },
          },
          globals: {
            fetch: async () => { counters.fetch += 1; return Response.json({ status: 'drawing' }, { status: 200 }) },
          },
        })
        return mod.relayTemplatesLive({ method: 'POST', path: 'templates/tpl-1/previews' })
      },
    })
  }

  // 4. POST app/api/researcher/upload/[step]/route.ts
  {
    const counters = { fetch: 0, bodyRead: 0, routeDb: 0, minted: 0 }
    await assertEntryDenials({
      name: 'POST /api/researcher/upload/[step]',
      envOff: { STUDIO_RESEARCHER_PROXY_ENABLED: 'false' },
      envOn: {
        STUDIO_RESEARCHER_PROXY_ENABLED: 'true',
        KNOWLEDGE_API_KEY: 'test-knowledge-key',
        RESEARCHER_SESSION_TOKEN_SECRET: 'r'.repeat(40),
      },
      counters,
      invoke: async (env, apiHardening) => {
        const realToken = loadRealModule('lib/researcher-session-token.ts', { env })
        const mod = loadRealModule('app/api/researcher/upload/[step]/route.ts', {
          env,
          deps: {
            'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/api-hardening': apiHardening,
            '@/lib/config': { getKnowledgeServiceUrl: () => 'https://researcher.example.invalid' },
            '@/lib/prisma': { prisma: { chatSession: { findUnique: async () => { counters.routeDb += 1; return { userId: 'u1', status: 'active' } } } } },
            '@/lib/researcher-session-token': {
              ...realToken,
              mintResearcherSessionToken: (args) => { counters.minted += 1; return realToken.mintResearcherSessionToken(args) },
            },
          },
          globals: {
            fetch: async () => { counters.fetch += 1; return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }) },
          },
        })
        const req = {
          nextUrl: new URL('https://studio.test/api/researcher/upload/create-session?session_id=chat-1&owner=email'),
          json: async () => { counters.bodyRead += 1; return { session_id: 'chat-1' } },
        }
        return mod.POST(req, { params: Promise.resolve({ step: 'create-session' }) })
      },
    })
  }

  // 5. GET app/api/researcher/session-token/route.ts
  {
    const counters = { routeDb: 0, minted: 0 }
    await assertEntryDenials({
      name: 'GET /api/researcher/session-token',
      envOff: { NEXT_PUBLIC_STUDIO_UPLOAD_SESSION_TOKEN_ENABLED: 'false' },
      envOn: {
        NEXT_PUBLIC_STUDIO_UPLOAD_SESSION_TOKEN_ENABLED: 'true',
        RESEARCHER_SESSION_TOKEN_SECRET: 'r'.repeat(40),
      },
      counters,
      invoke: async (env, apiHardening) => {
        const realToken = loadRealModule('lib/researcher-session-token.ts', { env })
        const mod = loadRealModule('app/api/researcher/session-token/route.ts', {
          env,
          deps: {
            'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/api-hardening': apiHardening,
            '@/lib/prisma': { prisma: { chatSession: { findUnique: async () => { counters.routeDb += 1; return { userId: 'u1', status: 'active' } } } } },
            '@/lib/researcher-session-token': {
              ...realToken,
              mintResearcherSessionToken: (args) => { counters.minted += 1; return realToken.mintResearcherSessionToken(args) },
            },
          },
        })
        const req = { nextUrl: new URL('https://studio.test/api/researcher/session-token?session_id=chat-1&owner=id') }
        return mod.GET(req)
      },
    })
  }

  // 6. POST app/api/publish/route.ts
  {
    const counters = { bodyRead: 0, routeDb: 0, layoutCall: 0, afterCall: 0 }
    await assertEntryDenials({
      name: 'POST /api/publish',
      envOff: null,
      envOn: {},
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('app/api/publish/route.ts', {
          env,
          deps: {
            __after: (fn) => { counters.afterCall += 1; return fn },
            'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/api-hardening': apiHardening,
            '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => 'https://layout.example.invalid' },
            '@/lib/publish/layout': {
              deletePresentationSnapshot: async () => ({ ok: true }),
              getPresentationUpdatedAt: async () => new Date(),
              getPresentationUpdatedAtWithRetry: async () => { counters.layoutCall += 1; return new Date() },
              getSnapshotSlideCountWithRetry: async () => 5,
              resolveStalenessBaseline: (a) => a,
              retryDeleteStaleSnapshots: async () => [],
              snapshotPresentation: async () => { counters.layoutCall += 1; return { snapshotId: 'snap-1' } },
            },
            '@/lib/publish/qa-corpus': { refreshQaCorpus: async () => {}, isLegacyCorpusStatus: () => false },
            '@/lib/publish/qa': { isQaBackendConfigured: () => true },
            '@/lib/publish/serialize': { isPublishVisibility: () => true, serializePublishedDeck: (r) => r },
            '@/lib/publish/slug': { generateSlug: () => 'slug123456' },
            '@/lib/publish/passcode': { hashPasscode: () => 'hash', MIN_PASSCODE_LENGTH: 6 },
            '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.test' },
            '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async (_p, a) => a.legacyPresentationId },
            '@/lib/prisma': {
              prisma: {
                user: { findUnique: async () => { counters.routeDb += 1; return { id: 'u1' } } },
                chatSession: { findUnique: async () => { counters.routeDb += 1; return { id: 'sess-1', userId: 'u1', title: 'Deck', finalPresentationId: 'pres-1' } } },
                publishedDeck: {
                  findUnique: async () => null,
                  create: async ({ data }) => ({ id: 'pub-1', ...data, qaEnabled: false }),
                },
              },
            },
          },
        })
        const req = {
          headers: new Headers(),
          json: async () => { counters.bodyRead += 1; return { sessionId: 'sess-1', visibility: 'unlisted' } },
        }
        return mod.POST(req)
      },
    })
  }

  // 7. GET & POST app/api/publish/[slug]/qa-corpus/route.ts
  for (const method of ['GET', 'POST']) {
    const counters = { ownerCheck: 0, dbWrite: 0, afterCall: 0 }
    await assertEntryDenials({
      name: `${method} /api/publish/[slug]/qa-corpus`,
      envOff: null,
      envOn: {},
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('app/api/publish/[slug]/qa-corpus/route.ts', {
          env,
          deps: {
            __after: () => { counters.afterCall += 1 },
            '@/lib/api-hardening': apiHardening,
            '@/lib/publish/qa-owner': {
              requireDeckOwner: async () => {
                counters.ownerCheck += 1
                return { userId: 'u1', deck: { id: 'pub-1', slug: 's1', qaCorpusStatus: 'ready', qaCorpusVersion: 1, revokedAt: null, qaEnabled: true } }
              },
            },
            '@/lib/publish/qa-corpus': {
              refreshQaCorpus: async () => {},
              claimQaCorpusBuild: async () => { counters.dbWrite += 1; return { corpusVersion: 2, qaAutoAnswer: false } },
            },
            '@/lib/publish/qa': { isQaBackendConfigured: () => true },
            '@/lib/prisma': { prisma: { publishedDeck: { update: async () => { counters.dbWrite += 1; return {} } } } },
          },
        })
        return mod[method]({ json: async () => ({}) }, { params: Promise.resolve({ slug: 's1' }) })
      },
    })
    eq(counters.dbWrite, method === 'POST' ? 1 : 0, `${method} /api/publish/[slug]/qa-corpus [approved]: exact claim count`)
    eq(counters.afterCall, method === 'POST' ? 1 : 0, `${method} /api/publish/[slug]/qa-corpus [approved]: exact refresh schedule count`)
  }

  // 8. GET app/api/downloads/access-token/route.ts
  {
    const counters = { verifyUser: 0, minted: 0 }
    await assertEntryDenials({
      name: 'GET /api/downloads/access-token',
      envOff: { NEXT_PUBLIC_STUDIO_DOWNLOADS_AUTH_ENABLED: 'false' },
      envOn: { NEXT_PUBLIC_STUDIO_DOWNLOADS_AUTH_ENABLED: 'true', SUPABASE_JWT_SECRET: 's'.repeat(40) },
      counters,
      invoke: async (env, apiHardening) => {
        const realDl = loadRealModule('lib/downloads-access-token.ts', { env })
        const mod = loadRealModule('app/api/downloads/access-token/route.ts', {
          env,
          deps: {
            '@/lib/api-hardening': apiHardening,
            '@/lib/studio-director-rest-sign': { dbVerifiedSessionUserId: async () => { counters.verifyUser += 1; return 'u1' } },
            '@/lib/downloads-access-token': {
              ...realDl,
              mintSupabaseAccessToken: (args) => { counters.minted += 1; return realDl.mintSupabaseAccessToken(args) },
            },
          },
        })
        return mod.GET()
      },
    })
  }

  // 9. POST app/api/presentations/[id]/duplicate/route.ts
  {
    const counters = { bodyRead: 0, executed: 0, fetch: 0 }
    await assertEntryDenials({
      name: 'POST /api/presentations/[id]/duplicate',
      envOff: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'false' },
      envOn: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('app/api/presentations/[id]/duplicate/route.ts', {
          env,
          deps: {
            '@/lib/api-hardening': apiHardening,
            '@/lib/prisma': { prisma: {} },
            '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => 'https://layout.example.invalid' },
            '@/lib/studio-director-rest-sign': { dbVerifiedSessionUserId: async () => 'u1' },
            '@/lib/studio-deck-bindings': { isStudioDeckBindingsWriteEnabled: () => false, upsertDeckBinding: async () => {} },
            '@/lib/studio-duplicate-deck-server': {
              isStudioServerDuplicateDeckEnabled: () => env.STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED === 'true',
              mintDuplicateAdoptEntitlement: () => 'ent',
              executeServerDuplicateDeck: async () => { counters.executed += 1; return { status: 200, body: { ok: true } } },
            },
          },
          globals: {
            fetch: async () => { counters.fetch += 1; return Response.json({}, { status: 200 }) },
          },
        })
        const req = { json: async () => { counters.bodyRead += 1; return { sourceSessionId: 'sess-1' } } }
        return mod.POST(req, { params: Promise.resolve({ id: 'pres-1' }) })
      },
    })
  }

  // 10. POST app/api/presentations/[id]/viewer-ticket/route.ts
  {
    const counters = { verifyUser: 0, fetch: 0 }
    await assertEntryDenials({
      name: 'POST /api/presentations/[id]/viewer-ticket',
      envOff: { NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED: 'false' },
      envOn: { NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: 'lst-test-token' },
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('app/api/presentations/[id]/viewer-ticket/route.ts', {
          env,
          deps: {
            '@/lib/api-hardening': apiHardening,
            '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => 'https://layout.example.invalid' },
            '@/lib/studio-director-rest-sign': { dbVerifiedSessionUserId: async () => { counters.verifyUser += 1; return 'u1' } },
          },
          globals: {
            fetch: async () => {
              counters.fetch += 1
              return new Response(JSON.stringify({ ticket: 'tk-1', expires_in: 600, url: '/p/pres-1?t=tk-1' }), { status: 200, headers: { 'content-type': 'application/json' } })
            },
          },
        })
        return mod.POST({ url: 'https://studio.test/api/presentations/pres-1/viewer-ticket?scope=view' }, { params: Promise.resolve({ id: 'pres-1' }) })
      },
    })
  }

  // 11 & 12. POST app/api/studio/voice/speak & transcribe (both provider-adapter OFF and ON)
  for (const adapterFlag of ['false', 'true']) {
    for (const kind of ['speak', 'transcribe']) {
      const counters = { fetch: 0, bodyRead: 0, hardeningLoaded: 0 }
      await assertEntryDenials({
        name: `POST /api/studio/voice/${kind} (adapter=${adapterFlag})`,
        envOff: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'false', STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: adapterFlag },
        envOn: {
          NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
          STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: adapterFlag,
          MODEL_ROUTER_URL: 'https://router.example.invalid/v1',
          MODEL_ROUTER_STUDIO_KEY: 'rk-test-key',
        },
        counters,
        invoke: async (env, apiHardening) => {
          const lazyHardening = Object.assign(() => { counters.hardeningLoaded += 1; return apiHardening }, { __lazy: true })
          const mod = loadRealModule(`app/api/studio/voice/${kind}/route.ts`, {
            env,
            deps: {
              'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
              '@/lib/auth-options': { authOptions: {} },
              '@/lib/api-hardening': lazyHardening,
            },
            globals: {
              fetch: async () => {
                counters.fetch += 1
                if (kind === 'speak') return new Response(new Uint8Array([73, 68, 51, 1]), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
                return Response.json({ choices: [{ message: { content: 'hello' } }] }, { status: 200 })
              },
            },
          })
          const req = kind === 'speak'
            ? {
                headers: new Headers({ 'content-type': 'application/json' }),
                json: async () => { counters.bodyRead += 1; return { text: 'Hello.' } },
              }
            : {
                headers: new Headers({ 'content-type': 'multipart/form-data; boundary=test' }),
                formData: async () => {
                  counters.bodyRead += 1
                  const fd = new FormData()
                  fd.append('audio', new Blob([makeWavBytes()], { type: 'audio/wav' }), 'turn.wav')
                  return fd
                },
              }
          const res = await mod.POST(req)
          // Confirm dark route never loaded api-hardening (and note hardeningLoaded is expected 1 when enabled).
          if (env.NEXT_PUBLIC_STUDIO_VOICE_CALL === 'true') counters.hardeningLoaded = 0
          return res
        },
      })
    }
  }

  // 13. Existing GET app/api/director/ws-token/route.ts is now protected unconditionally!
  {
    const counters = { routeDb: 0 }
    await assertEntryDenials({
      name: 'GET /api/director/ws-token (unconditional protection)',
      envOff: null,
      envOn: { DIRECTOR_WS_AUTH_SECRET: 'ws-secret-test-key' },
      counters,
      invoke: async (env, apiHardening) => {
        const mod = loadRealModule('app/api/director/ws-token/route.ts', {
          env,
          deps: {
            'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@example.test' } }) },
            '@/lib/auth-options': { authOptions: {} },
            '@/lib/api-hardening': apiHardening,
            '@/lib/kg-entitlement': { isKgEntitled: () => false },
            '@/lib/quota/build-quota': { isWsBqClaimEnabled: () => false },
            '@/lib/quota/build-quota-claim': { mintBuildQuotaClaim: async () => null },
            '@/lib/stripe/stripe-utils': { getUserSubscription: async () => null },
            '@/lib/prisma': {
              prisma: {
                chatSession: { findUnique: async () => { counters.routeDb += 1; return { userId: 'u1', status: 'active' } } },
                user: { findUnique: async () => ({ tier: 'free' }) },
              },
            },
          },
        })
        const req = { nextUrl: new URL('https://studio.test/api/director/ws-token?session_id=sess-1') }
        const res = await mod.GET(req)
        if (res.status === 200) {
          const data = await res.clone().json()
          ok(typeof data.auth_token === 'string' && data.auth_token.includes('.'), 'ws-token returns signed token for approved user')
        }
        return res
      },
    })
  }

  console.log(`  approved_routes: ${checks} assertions passed`)
}

async function revoked_admin() {
  let checks = 0
  const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1 }
  const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks += 1 }

  // 1. middleware.ts runs adminGuarded for BOTH shells (NEXT_PUBLIC_STUDIO_P2_ADMIN off and on)
  //    and keeps sign-in, waiting pages, and public viewing separate.
  async function runMiddleware(env, pathname, token) {
    const withAuth = (handler, opts) => (req) => {
      const allowed = opts?.callbacks?.authorized ? opts.callbacks.authorized({ token: req.nextauth.token }) : Boolean(req.nextauth.token)
      if (!allowed) return { kind: 'redirect', url: `https://studio.test${opts?.pages?.signIn ?? '/auth/signin'}?callbackUrl=${encodeURIComponent(pathname)}` }
      return handler(req)
    }
    const mod = loadRealModule('middleware.ts', {
      env,
      deps: { 'next-auth/middleware': { withAuth } },
    })
    const req = { nextUrl: { pathname }, url: `https://studio.test${pathname}`, nextauth: { token } }
    return { result: await mod.default(req, {}), matcher: mod.config.matcher }
  }

  for (const p2Shell of [undefined, 'false', 'true']) {
    for (const adminPath of ['/admin', '/admin/users', '/admin/coupons']) {
      // Signed out -> sign-in redirect (NEVER NextResponse.next()!)
      const out = await runMiddleware({ NEXT_PUBLIC_STUDIO_P2_ADMIN: p2Shell, DEV_BYPASS_EMAIL: 'ops@example.test' }, adminPath, null)
      eq(out.result.kind, 'redirect', `middleware (${p2Shell ?? 'legacy'}) ${adminPath} signed-out redirects`)
      ok(out.result.url.includes('/auth/signin'), `middleware (${p2Shell ?? 'legacy'}) ${adminPath} signed-out -> /auth/signin`)

      // Signed in non-admin -> /builder
      const member = await runMiddleware({ NEXT_PUBLIC_STUDIO_P2_ADMIN: p2Shell, DEV_BYPASS_EMAIL: 'ops@example.test' }, adminPath, { id: 'u2', email: 'member@example.test', approved: true })
      eq(member.result, { kind: 'redirect', url: 'https://studio.test/builder' }, `middleware (${p2Shell ?? 'legacy'}) ${adminPath} non-admin -> /builder`)

      // Signed in admin (flag off: DEV_BYPASS_EMAIL) -> passes edge middleware to server admin layout
      const devAdmin = await runMiddleware({ NEXT_PUBLIC_STUDIO_P2_ADMIN: p2Shell, DEV_BYPASS_EMAIL: 'ops@example.test' }, adminPath, { id: 'u1', email: 'ops@example.test', approved: true })
      eq(devAdmin.result, { kind: 'next' }, `middleware (${p2Shell ?? 'legacy'}) ${adminPath} admin (flag off) reaches server layout`)

      // Signed in admin (flag on: ADMIN_EMAILS only; DEV_BYPASS_EMAIL alone rejected)
      const devBlockedWhenOn = await runMiddleware({ NEXT_PUBLIC_STUDIO_P2_ADMIN: p2Shell, STUDIO_API_HARDENING_V1_ENABLED: 'true', DEV_BYPASS_EMAIL: 'ops@example.test', ADMIN_EMAILS: 'boss@example.test' }, adminPath, { id: 'u1', email: 'ops@example.test', approved: true })
      eq(devBlockedWhenOn.result, { kind: 'redirect', url: 'https://studio.test/builder' }, `middleware (${p2Shell ?? 'legacy'}) ${adminPath} hardening-on refuses DEV_BYPASS_EMAIL`)
      const listAdmin = await runMiddleware({ NEXT_PUBLIC_STUDIO_P2_ADMIN: p2Shell, STUDIO_API_HARDENING_V1_ENABLED: 'true', ADMIN_EMAILS: 'BOSS@example.test' }, adminPath, { id: 'u1', email: 'boss@example.test', approved: true })
      eq(listAdmin.result, { kind: 'next' }, `middleware (${p2Shell ?? 'legacy'}) ${adminPath} hardening-on allows ADMIN_EMAILS`)
    }
  }

  // Approved ordinary user opens Studio; sign-in, waiting page, and public /p/* stay available.
  const approvedBuilder = await runMiddleware({}, '/builder', { id: 'u2', email: 'member@example.test', approved: true })
  eq(approvedBuilder.result, { kind: 'next' }, 'approved account opens Studio (/builder)')
  const unapprovedBuilder = await runMiddleware({}, '/builder', { id: 'u2', email: 'member@example.test', approved: false })
  eq(unapprovedBuilder.result, { kind: 'redirect', url: 'https://studio.test/auth/pending' }, 'unapproved account on /builder -> /auth/pending')
  const unapprovedRedeem = await runMiddleware({ COUPON_AUTH_ENABLED: 'true' }, '/redeem', { id: 'u2', email: 'member@example.test', approved: false })
  eq(unapprovedRedeem.result, { kind: 'next' }, 'waiting/redeem page stays available when COUPON_AUTH_ENABLED=true')
  ok(!approvedBuilder.matcher.some(m => m.startsWith('/auth/')), 'sign-in and /auth/pending are excluded from middleware matcher')
  ok(!approvedBuilder.matcher.some(m => m.startsWith('/p/')), 'public /p/* viewing is excluded from middleware matcher')
  ok(approvedBuilder.matcher.includes('/admin/:path*'), '/admin/:path* is matched by middleware')

  // 2. Server admin layout (app/admin/layout.tsx): repeats isAdminEmail and enforces live DB approval before rendering.
  class RedirectSignal extends Error {
    constructor(target) { super(`NEXT_REDIRECT:${target}`); this.target = target }
  }
  async function invokeAdminLayout({ env, session, dbUser, dbThrows = false }) {
    const hardening = makeHardeningHarness()
    Object.assign(hardening.state.env, env)
    hardening.state.session = session
    hardening.state.dbUser = dbUser
    hardening.state.dbThrows = dbThrows
    const mod = loadRealModule('app/admin/layout.tsx', {
      env,
      deps: {
        'next/navigation': { redirect: (target) => { throw new RedirectSignal(target) } },
        'next-auth': { getServerSession: async () => session },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': hardening.mod,
      },
    })
    eq(mod.dynamic, 'force-dynamic', 'app/admin/layout.tsx is force-dynamic')
    const sentinel = { __adminChildren: true }
    try {
      const rendered = await mod.default({ children: sentinel })
      return { outcome: 'rendered', rendered, containsChildren: rendered?.props?.children === sentinel }
    } catch (err) {
      if (err instanceof RedirectSignal) return { outcome: 'redirect', target: err.target, containsChildren: false }
      throw err
    }
  }

  // Signed out -> /auth/signin
  eq((await invokeAdminLayout({ env: { DEV_BYPASS_EMAIL: 'ops@example.test' }, session: null, dbUser: null })), { outcome: 'redirect', target: '/auth/signin', containsChildren: false }, 'admin layout: signed out -> /auth/signin')
  // Non-admin approved -> /builder
  eq((await invokeAdminLayout({ env: { DEV_BYPASS_EMAIL: 'ops@example.test' }, session: { user: { id: 'u2', email: 'member@example.test', approved: true } }, dbUser: { id: 'u2', approved: true } })), { outcome: 'redirect', target: '/builder', containsChildren: false }, 'admin layout: non-admin -> /builder')
  // Hardening ON: DEV_BYPASS_EMAIL alone rejected -> /builder
  eq((await invokeAdminLayout({ env: { STUDIO_API_HARDENING_V1_ENABLED: 'true', DEV_BYPASS_EMAIL: 'ops@example.test', ADMIN_EMAILS: 'boss@example.test' }, session: { user: { id: 'u1', email: 'ops@example.test', approved: true } }, dbUser: { id: 'u1', approved: true } })), { outcome: 'redirect', target: '/builder', containsChildren: false }, 'admin layout: hardening-on refuses DEV_BYPASS_EMAIL')

  // Revoked admin holding STALE JWT (session.user.approved === true) -> rejected on next request (both hardening off & on, both waiting page modes)
  for (const [label, env, expectedWaiting] of [
    ['hardening off, pending page', { DEV_BYPASS_EMAIL: 'ops@example.test' }, '/auth/pending'],
    ['hardening off, coupon waiting page', { DEV_BYPASS_EMAIL: 'ops@example.test', COUPON_AUTH_ENABLED: 'true' }, '/redeem'],
    ['hardening on, pending page', { STUDIO_API_HARDENING_V1_ENABLED: 'true', ADMIN_EMAILS: 'ops@example.test' }, '/auth/pending'],
    ['hardening on, coupon waiting page', { STUDIO_API_HARDENING_V1_ENABLED: 'true', ADMIN_EMAILS: 'ops@example.test', COUPON_AUTH_ENABLED: 'true' }, '/redeem'],
  ]) {
    const revoked = await invokeAdminLayout({
      env,
      session: { user: { id: 'u1', email: 'ops@example.test', approved: true } },
      dbUser: { id: 'u1', approved: false },
    })
    eq(revoked, { outcome: 'redirect', target: expectedWaiting, containsChildren: false }, `admin layout (${label}): revoked admin with stale JWT gets redirected, never rendered`)
  }

  // DB error (503) -> fails closed, does NOT render admin children
  const dbDown = await invokeAdminLayout({
    env: { DEV_BYPASS_EMAIL: 'ops@example.test' },
    session: { user: { id: 'u1', email: 'ops@example.test', approved: true } },
    dbUser: { id: 'u1', approved: true },
    dbThrows: true,
  })
  eq(dbDown.outcome, 'rendered', 'admin layout: DB lookup failure renders fallback')
  eq(dbDown.containsChildren, false, 'admin layout: DB lookup failure NEVER renders admin children')

  // Approved admin (both hardening off & on) -> renders children
  for (const env of [{ DEV_BYPASS_EMAIL: 'ops@example.test' }, { STUDIO_API_HARDENING_V1_ENABLED: 'true', ADMIN_EMAILS: 'OPS@example.test' }]) {
    const allowed = await invokeAdminLayout({
      env,
      session: { user: { id: 'u1', email: 'ops@example.test', approved: true } },
      dbUser: { id: 'u1', approved: true },
    })
    eq(allowed.outcome, 'rendered', 'admin layout: approved admin renders')
    eq(allowed.containsChildren, true, 'admin layout: approved admin receives children')
  }

  // 3. End-to-end revocation scenario: ONE account flips from approved=true -> approved=false in DB
  //    while keeping its stale JWT (approved: true) and STUDIO_API_HARDENING_V1_ENABLED OFF.
  {
    const staleJwtSession = { user: { id: 'u-admin', email: 'ops@example.test', approved: true } }
    const hardening = makeHardeningHarness()
    hardening.state.session = staleJwtSession
    hardening.state.dbUser = { id: 'u-admin', approved: false } // REVOKED IN DB!

    // (a) No admin page
    const adminAttempt = await invokeAdminLayout({
      env: { DEV_BYPASS_EMAIL: 'ops@example.test' },
      session: staleJwtSession,
      dbUser: { id: 'u-admin', approved: false },
    })
    eq(adminAttempt, { outcome: 'redirect', target: '/auth/pending', containsChildren: false }, 'revoked account gets no admin page')

    // (b) No new socket ticket
    let wsDbQueries = 0
    const wsRoute = loadRealModule('app/api/director/ws-token/route.ts', {
      env: { DIRECTOR_WS_AUTH_SECRET: 'ws-secret-test-key' },
      deps: {
        'next-auth': { getServerSession: async () => staleJwtSession },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': hardening.mod,
        '@/lib/kg-entitlement': { isKgEntitled: () => false },
        '@/lib/quota/build-quota': { isWsBqClaimEnabled: () => false },
        '@/lib/quota/build-quota-claim': { mintBuildQuotaClaim: async () => null },
        '@/lib/stripe/stripe-utils': { getUserSubscription: async () => null },
        '@/lib/prisma': { prisma: { chatSession: { findUnique: async () => { wsDbQueries += 1; return null } }, user: { findUnique: async () => null } } },
      },
    })
    const wsRes = await wsRoute.GET({ nextUrl: new URL('https://studio.test/api/director/ws-token?session_id=s1') })
    eq(wsRes.status, 403, 'revoked account gets 403 on ws-token')
    eq((await wsRes.json()).error, 'account_pending_approval', 'revoked account ws-token returns account_pending_approval')
    eq(wsDbQueries, 0, 'revoked account ws-token performs 0 downstream session queries')

    // (c) No voice turn (neither speak nor transcribe)
    let voiceFetches = 0
    for (const kind of ['speak', 'transcribe']) {
      const voiceRoute = loadRealModule(`app/api/studio/voice/${kind}/route.ts`, {
        env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', MODEL_ROUTER_URL: 'https://router.example.invalid/v1', MODEL_ROUTER_STUDIO_KEY: 'rk-test' },
        deps: {
          'next-auth': { getServerSession: async () => staleJwtSession },
          '@/lib/auth-options': { authOptions: {} },
          '@/lib/api-hardening': hardening.mod,
        },
        globals: { fetch: async () => { voiceFetches += 1; return Response.json({}) } },
      })
      const req = kind === 'speak'
        ? { headers: new Headers({ 'content-type': 'application/json' }), json: async () => ({ text: 'Hi' }) }
        : { headers: new Headers({ 'content-type': 'multipart/form-data; boundary=x' }), formData: async () => new FormData() }
      const vRes = await voiceRoute.POST(req)
      eq(vRes.status, 403, `revoked account gets 403 on voice/${kind}`)
      eq((await vRes.json()).error, 'account_pending_approval', `revoked account voice/${kind} returns account_pending_approval`)
    }
    eq(voiceFetches, 0, 'revoked account triggers 0 voice upstream calls')
  }

  console.log(`  revoked_admin: ${checks} assertions passed`)
}

async function admin_api_approval() {
  let checks = 0
  const ok = (cond, msg) => { assert.ok(cond, msg); checks += 1 }
  const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks += 1 }

  const DEV_ADMIN_EMAIL = 'dev-admin@example.test'
  const LIST_ADMIN_EMAIL = 'ops-admin@example.test'
  const MEMBER_EMAIL = 'member@example.test'
  const CRON_SECRET = 'cron-secret-test-value'

  const HARDENING_MODES = [
    {
      label: 'hardening-off',
      env: { DEV_BYPASS_EMAIL: DEV_ADMIN_EMAIL, ADMIN_EMAILS: LIST_ADMIN_EMAIL, CRON_SECRET },
      adminEmail: DEV_ADMIN_EMAIL,
      nonAdminEmails: [LIST_ADMIN_EMAIL, MEMBER_EMAIL],
    },
    {
      label: 'hardening-on',
      env: {
        STUDIO_API_HARDENING_V1_ENABLED: 'true',
        DEV_BYPASS_EMAIL: DEV_ADMIN_EMAIL,
        ADMIN_EMAILS: ` ${LIST_ADMIN_EMAIL.toUpperCase()} , backup-ops@example.test `,
        CRON_SECRET,
      },
      adminEmail: LIST_ADMIN_EMAIL,
      nonAdminEmails: [DEV_ADMIN_EMAIL, MEMBER_EMAIL],
    },
  ]

  function makeAdminHarness({ file, env, session, dbUser, dbThrows = false, abandonedSessions = null }) {
    const counters = {
      sessionCalls: 0,
      approvalLookups: 0,
      bodyReads: 0,
      paramsReads: 0,
      adminDbReads: 0,
      adminDbWrites: 0,
    }
    const hardening = makeHardeningHarness()
    Object.assign(hardening.state.env, env)
    hardening.state.session = session
    hardening.state.dbUser = dbUser
    hardening.state.dbThrows = dbThrows

    const wrappedHardening = {
      ...hardening.mod,
      requireApprovedUser: async () => {
        const before = hardening.state.approvalLookups
        const res = await hardening.mod.requireApprovedUser()
        counters.approvalLookups += hardening.state.approvalLookups - before
        return res
      },
    }

    const oldDate = new Date(Date.now() - 48 * 60 * 60 * 1000)
    const defaultAbandoned = abandonedSessions ?? [
      {
        id: 'draft-1',
        userId: 'u-old',
        createdAt: oldDate,
        geminiStoreName: 'stores/old-1',
        uploadedFiles: [{ id: 'f1', fileName: 'deck.pdf', fileSize: 1024, geminiFileUri: 'uri/1', geminiStoreName: 'stores/old-1' }],
      },
    ]

    const prisma = {
      user: {
        count: async () => { counters.adminDbReads += 1; return 2 },
        findMany: async () => {
          counters.adminDbReads += 1
          return [{ id: 'u-member', email: MEMBER_EMAIL, name: 'Member', image: null, approved: false, approvedAt: null, approvedBy: null, createdAt: oldDate, tier: 'starter' }]
        },
        update: async (args) => {
          counters.adminDbWrites += 1
          return { id: args.where.id, email: MEMBER_EMAIL, approved: args.data.approved }
        },
      },
      coupon: {
        count: async () => { counters.adminDbReads += 1; return 1 },
        groupBy: async () => { counters.adminDbReads += 1; return [{ valueCents: 1000, _sum: { timesRedeemed: 2 } }] },
        findMany: async () => {
          counters.adminDbReads += 1
          return [{ id: 'c1', code: 'TEST10', valueCents: 1000, active: true, _count: { redemptions: 2 } }]
        },
        findUnique: async () => { counters.adminDbReads += 1; return null },
        create: async ({ data }) => { counters.adminDbWrites += 1; return { id: 'c-new', ...data } },
        update: async ({ where, data }) => { counters.adminDbWrites += 1; return { id: where.id, code: 'TEST10', ...data } },
      },
      chatSession: {
        findMany: async () => { counters.adminDbReads += 1; return defaultAbandoned },
        deleteMany: async () => { counters.adminDbWrites += 1; return { count: defaultAbandoned.length } },
      },
      uploadedFile: {
        deleteMany: async () => { counters.adminDbWrites += 1; return { count: defaultAbandoned.reduce((s, x) => s + x.uploadedFiles.length, 0) } },
      },
      chatMessage: {
        deleteMany: async () => { counters.adminDbWrites += 1; return { count: 0 } },
      },
      sessionStateCache: {
        deleteMany: async () => { counters.adminDbWrites += 1; return { count: 0 } },
      },
    }

    const mod = loadRealModule(file, {
      env,
      deps: {
        'next-auth': {
          getServerSession: async () => {
            counters.sessionCalls += 1
            return session
          },
        },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': wrappedHardening,
        '@/lib/prisma': { prisma },
      },
    })
    return { mod, counters }
  }

  const HUMAN_HANDLERS = [
    {
      name: 'GET /api/admin/users',
      file: 'app/api/admin/users/route.ts',
      p2Variants: [undefined, 'true'],
      signedOutStatus: () => 401,
      nonAdminStatus: 403,
      nonAdminError: 'Forbidden - Admin access required',
      okStatus: 200,
      expectsBodyRead: false,
      expectsWrite: false,
      invoke: (mod, counters) => mod.GET({ nextUrl: new URL('https://studio.test/api/admin/users?page=1&limit=25') }),
    },
    {
      name: 'POST /api/admin/users/approve',
      file: 'app/api/admin/users/approve/route.ts',
      p2Variants: [undefined],
      signedOutStatus: () => 401,
      nonAdminStatus: 403,
      nonAdminError: 'Forbidden - Admin access required',
      okStatus: 200,
      expectsBodyRead: true,
      expectsWrite: true,
      invoke: (mod, counters) => mod.POST({
        json: async () => { counters.bodyReads += 1; return { userId: 'u-target', approved: true } },
      }),
    },
    {
      name: 'GET /api/admin/coupons',
      file: 'app/api/admin/coupons/route.ts',
      p2Variants: [undefined, 'true'],
      signedOutStatus: (p2) => (p2 === 'true' ? 401 : 403),
      nonAdminStatus: 403,
      nonAdminError: 'Forbidden',
      okStatus: 200,
      expectsBodyRead: false,
      expectsWrite: false,
      invoke: (mod, counters) => mod.GET({ nextUrl: new URL('https://studio.test/api/admin/coupons?page=1&limit=25') }),
    },
    {
      name: 'POST /api/admin/coupons',
      file: 'app/api/admin/coupons/route.ts',
      p2Variants: [undefined, 'true'],
      signedOutStatus: (p2) => (p2 === 'true' ? 401 : 403),
      nonAdminStatus: 403,
      nonAdminError: 'Forbidden',
      okStatus: 201,
      expectsBodyRead: true,
      expectsWrite: true,
      invoke: (mod, counters) => mod.POST({
        json: async () => { counters.bodyReads += 1; return { code: 'SAVE20', valueCents: 2000, tier: 'pro' } },
      }),
    },
    {
      name: 'PATCH /api/admin/coupons/[id]',
      file: 'app/api/admin/coupons/[id]/route.ts',
      p2Variants: [undefined, 'true'],
      signedOutStatus: (p2) => (p2 === 'true' ? 401 : 403),
      nonAdminStatus: 403,
      nonAdminError: 'Forbidden',
      okStatus: 200,
      expectsBodyRead: true,
      expectsWrite: true,
      invoke: (mod, counters) => mod.PATCH(
        { json: async () => { counters.bodyReads += 1; return { active: false } } },
        {
          params: {
            then(resolve, reject) {
              counters.paramsReads += 1
              return Promise.resolve({ id: 'c1' }).then(resolve, reject)
            },
          },
        },
      ),
    },
    {
      name: 'GET /api/admin/cleanup-sessions (human)',
      file: 'app/api/admin/cleanup-sessions/route.ts',
      p2Variants: [undefined],
      signedOutStatus: () => 401,
      nonAdminStatus: 401,
      nonAdminError: 'Unauthorized',
      okStatus: 200,
      expectsBodyRead: false,
      expectsWrite: false,
      invoke: (mod) => mod.GET({ headers: new Headers() }),
    },
  ]

  // 1. Exercise all 6 actual human admin handlers across both hardening modes (and P2 admin shell variants).
  for (const mode of HARDENING_MODES) {
    for (const h of HUMAN_HANDLERS) {
      for (const p2Flag of h.p2Variants) {
        const env = p2Flag ? { ...mode.env, NEXT_PUBLIC_STUDIO_P2_ADMIN: p2Flag } : { ...mode.env }
        const tag = `${h.name} [${mode.label}${p2Flag ? ',p2' : ''}]`

        // (a) Signed out -> existing session check rejects BEFORE requireApprovedUser
        {
          const { mod, counters } = makeAdminHarness({ file: h.file, env, session: null, dbUser: null })
          const res = await h.invoke(mod, counters)
          eq(res.status, h.signedOutStatus(p2Flag), `${tag} signed-out status`)
          eq(counters.approvalLookups, 0, `${tag} signed-out: 0 approval lookups`)
          eq(counters.bodyReads, 0, `${tag} signed-out: 0 body reads`)
          eq(counters.adminDbReads, 0, `${tag} signed-out: 0 admin DB reads`)
          eq(counters.adminDbWrites, 0, `${tag} signed-out: 0 admin DB writes`)
        }

        // (b) Signed in non-admin (incl. DEV_BYPASS_EMAIL when hardening ON, ADMIN_EMAILS when OFF) -> rejected BEFORE requireApprovedUser
        for (const badEmail of mode.nonAdminEmails) {
          const { mod, counters } = makeAdminHarness({
            file: h.file,
            env,
            session: { user: { id: 'u-other', email: badEmail, approved: true } },
            dbUser: { id: 'u-other', approved: true },
          })
          const res = await h.invoke(mod, counters)
          eq(res.status, h.nonAdminStatus, `${tag} non-admin (${badEmail}) status`)
          eq((await res.json()).error, h.nonAdminError, `${tag} non-admin (${badEmail}) error`)
          eq(counters.approvalLookups, 0, `${tag} non-admin (${badEmail}): 0 approval lookups`)
          eq(counters.bodyReads, 0, `${tag} non-admin (${badEmail}): 0 body reads`)
          eq(counters.adminDbReads, 0, `${tag} non-admin (${badEmail}): 0 admin DB reads`)
          eq(counters.adminDbWrites, 0, `${tag} non-admin (${badEmail}): 0 admin DB writes`)
        }

        // (c) Admin email missing session.user.id -> requireApprovedUser returns 401 no-store unchanged
        {
          const { mod, counters } = makeAdminHarness({
            file: h.file,
            env,
            session: { user: { email: mode.adminEmail, approved: true } },
            dbUser: { id: 'u-admin', approved: true },
          })
          const res = await h.invoke(mod, counters)
          eq(res.status, 401, `${tag} missing user.id -> 401`)
          eq((await res.json()).error, 'Unauthorized', `${tag} missing user.id -> error unchanged`)
          eq(res.headers.get('cache-control'), 'no-store', `${tag} missing user.id -> no-store`)
          eq(counters.bodyReads, 0, `${tag} missing user.id: 0 body reads`)
          eq(counters.paramsReads, 0, `${tag} missing user.id: 0 params reads`)
          eq(counters.adminDbReads, 0, `${tag} missing user.id: 0 admin DB reads`)
          eq(counters.adminDbWrites, 0, `${tag} missing user.id: 0 admin DB writes`)
        }

        // (d) Revoked admin holding stale approved JWT -> 403 account_pending_approval (no-store), 0 body/DB work
        for (const [denyLabel, dbUser] of [
          ['revoked (approved=false)', { id: 'u-admin', approved: false }],
          ['missing DB user row', null],
        ]) {
          const { mod, counters } = makeAdminHarness({
            file: h.file,
            env,
            session: { user: { id: 'u-admin', email: mode.adminEmail, approved: true } },
            dbUser,
          })
          const res = await h.invoke(mod, counters)
          eq(res.status, 403, `${tag} ${denyLabel} -> 403`)
          eq((await res.json()).error, 'account_pending_approval', `${tag} ${denyLabel} -> error unchanged`)
          eq(res.headers.get('cache-control'), 'no-store', `${tag} ${denyLabel} -> no-store`)
          eq(counters.approvalLookups, 1, `${tag} ${denyLabel}: 1 live approval lookup`)
          eq(counters.bodyReads, 0, `${tag} ${denyLabel}: 0 body reads`)
          eq(counters.paramsReads, 0, `${tag} ${denyLabel}: 0 params reads`)
          eq(counters.adminDbReads, 0, `${tag} ${denyLabel}: 0 admin DB reads`)
          eq(counters.adminDbWrites, 0, `${tag} ${denyLabel}: 0 admin DB writes`)
        }

        // (e) Approval DB lookup error -> 503 non-cacheable unchanged, 0 body/DB work
        {
          const { mod, counters } = makeAdminHarness({
            file: h.file,
            env,
            session: { user: { id: 'u-admin', email: mode.adminEmail, approved: true } },
            dbUser: { id: 'u-admin', approved: true },
            dbThrows: true,
          })
          const res = await h.invoke(mod, counters)
          eq(res.status, 503, `${tag} lookup error -> 503`)
          eq((await res.json()).error, 'Could not verify account approval', `${tag} lookup error -> error unchanged`)
          eq(res.headers.get('cache-control'), 'no-store', `${tag} lookup error -> non-cacheable no-store`)
          eq(counters.approvalLookups, 1, `${tag} lookup error: 1 live approval lookup`)
          eq(counters.bodyReads, 0, `${tag} lookup error: 0 body reads`)
          eq(counters.paramsReads, 0, `${tag} lookup error: 0 params reads`)
          eq(counters.adminDbReads, 0, `${tag} lookup error: 0 admin DB reads`)
          eq(counters.adminDbWrites, 0, `${tag} lookup error: 0 admin DB writes`)
        }

        // (f) Approved admin (even with stale JWT approved=false) -> proceeds normally
        {
          const { mod, counters } = makeAdminHarness({
            file: h.file,
            env,
            session: { user: { id: 'u-admin', email: mode.adminEmail, approved: false } },
            dbUser: { id: 'u-admin', approved: true },
          })
          const res = await h.invoke(mod, counters)
          eq(res.status, h.okStatus, `${tag} approved admin -> ${h.okStatus}`)
          eq(counters.approvalLookups, 1, `${tag} approved admin: 1 live approval lookup`)
          eq(counters.bodyReads, h.expectsBodyRead ? 1 : 0, `${tag} approved admin: body read`)
          if (h.expectsWrite) {
            ok(counters.adminDbWrites >= 1, `${tag} approved admin performs admin DB write`)
          } else {
            ok(counters.adminDbReads >= 1, `${tag} approved admin performs admin DB read`)
            eq(counters.adminDbWrites, 0, `${tag} approved admin performs 0 writes on read route`)
          }
        }
      }
    }
  }

  // 2. Cleanup-sessions: preserve dev 404s and test BOTH cron paths independently (no requireApprovedUser() on valid cron GET or cron-only POST).
  for (const mode of HARDENING_MODES) {
    // (a) Dev deployment 404 preserved on GET (valid cron AND approved admin) and POST (valid cron)
    {
      const devEnv = { ...mode.env, STUDIO_V4_DEV_DEPLOYMENT: 'true' }
      const getCron = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: devEnv,
        session: { user: { id: 'u-admin', email: mode.adminEmail, approved: true } },
        dbUser: { id: 'u-admin', approved: true },
      })
      const rGet = await getCron.mod.GET({ headers: new Headers({ authorization: `Bearer ${CRON_SECRET}` }) })
      eq(rGet.status, 404, `cleanup-sessions GET [${mode.label}] dev 404 preserved`)
      eq(getCron.counters.sessionCalls, 0, `cleanup-sessions GET [${mode.label}] dev 404: 0 session reads`)
      eq(getCron.counters.approvalLookups, 0, `cleanup-sessions GET [${mode.label}] dev 404: 0 approval lookups`)
      eq(getCron.counters.adminDbReads, 0, `cleanup-sessions GET [${mode.label}] dev 404: 0 DB reads`)

      const rPost = await getCron.mod.POST({ headers: new Headers({ authorization: `Bearer ${CRON_SECRET}` }) })
      eq(rPost.status, 404, `cleanup-sessions POST [${mode.label}] dev 404 preserved`)
      eq(getCron.counters.approvalLookups, 0, `cleanup-sessions POST [${mode.label}] dev 404: 0 approval lookups`)
      eq(getCron.counters.adminDbReads, 0, `cleanup-sessions POST [${mode.label}] dev 404: 0 DB reads`)
      eq(getCron.counters.adminDbWrites, 0, `cleanup-sessions POST [${mode.label}] dev 404: 0 DB writes`)
    }

    // (b) GET valid cron path succeeds WITHOUT session or requireApprovedUser() (even if approval DB would throw!)
    {
      const { mod, counters } = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: mode.env,
        session: null,
        dbUser: null,
        dbThrows: true,
      })
      const res = await mod.GET({ headers: new Headers({ authorization: `Bearer ${CRON_SECRET}` }) })
      eq(res.status, 200, `cleanup-sessions GET valid cron [${mode.label}] -> 200`)
      const body = await res.json()
      eq(body.dryRun, true, `cleanup-sessions GET valid cron [${mode.label}] dryRun=true`)
      eq(body.wouldDelete, 1, `cleanup-sessions GET valid cron [${mode.label}] lists abandoned session`)
      eq(counters.sessionCalls, 0, `cleanup-sessions GET valid cron [${mode.label}]: skips getServerSession`)
      eq(counters.approvalLookups, 0, `cleanup-sessions GET valid cron [${mode.label}]: skips requireApprovedUser`)
      eq(counters.adminDbReads, 1, `cleanup-sessions GET valid cron [${mode.label}]: runs dry-run query`)
      eq(counters.adminDbWrites, 0, `cleanup-sessions GET valid cron [${mode.label}]: 0 writes`)
    }

    // (c) GET wrong bearer token / empty CRON_SECRET falls through to human path (revoked admin still gets 403, signed-out gets 401)
    {
      const wrongNoSession = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: mode.env,
        session: null,
        dbUser: null,
      })
      const r1 = await wrongNoSession.mod.GET({ headers: new Headers({ authorization: 'Bearer wrong-secret' }) })
      eq(r1.status, 401, `cleanup-sessions GET wrong bearer + no session [${mode.label}] -> 401`)
      eq(wrongNoSession.counters.approvalLookups, 0, `cleanup-sessions GET wrong bearer + no session [${mode.label}]: 0 approval lookups`)
      eq(wrongNoSession.counters.adminDbReads, 0, `cleanup-sessions GET wrong bearer + no session [${mode.label}]: 0 DB reads`)

      const emptySecret = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: { ...mode.env, CRON_SECRET: '' },
        session: null,
        dbUser: null,
      })
      const r2 = await emptySecret.mod.GET({ headers: new Headers({ authorization: 'Bearer ' }) })
      eq(r2.status, 401, `cleanup-sessions GET empty CRON_SECRET [${mode.label}] -> 401`)
      eq(emptySecret.counters.adminDbReads, 0, `cleanup-sessions GET empty CRON_SECRET [${mode.label}]: 0 DB reads`)

      const wrongWithRevoked = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: mode.env,
        session: { user: { id: 'u-admin', email: mode.adminEmail, approved: true } },
        dbUser: { id: 'u-admin', approved: false },
      })
      const r3 = await wrongWithRevoked.mod.GET({ headers: new Headers({ authorization: 'Bearer wrong-secret' }) })
      eq(r3.status, 403, `cleanup-sessions GET wrong bearer + revoked admin [${mode.label}] -> 403`)
      eq((await r3.json()).error, 'account_pending_approval', `cleanup-sessions GET wrong bearer + revoked admin [${mode.label}] -> account_pending_approval`)
      eq(r3.headers.get('cache-control'), 'no-store', `cleanup-sessions GET wrong bearer + revoked admin [${mode.label}] -> no-store`)
      eq(wrongWithRevoked.counters.adminDbReads, 0, `cleanup-sessions GET wrong bearer + revoked admin [${mode.label}]: 0 DB reads`)
    }

    // (d) POST cron-only path succeeds WITHOUT session or requireApprovedUser() (and rejects missing/wrong secret)
    {
      const unsetSecret = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: { ...mode.env, CRON_SECRET: undefined },
        session: null,
        dbUser: null,
        dbThrows: true,
      })
      const rMissing = await unsetSecret.mod.POST({ headers: new Headers({ authorization: `Bearer ${CRON_SECRET}` }) })
      eq(rMissing.status, 500, `cleanup-sessions POST missing CRON_SECRET [${mode.label}] -> 500`)
      eq(unsetSecret.counters.approvalLookups, 0, `cleanup-sessions POST missing CRON_SECRET [${mode.label}]: 0 approval lookups`)
      eq(unsetSecret.counters.adminDbReads, 0, `cleanup-sessions POST missing CRON_SECRET [${mode.label}]: 0 DB reads`)

      const badBearer = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: mode.env,
        session: { user: { id: 'u-admin', email: mode.adminEmail, approved: true } },
        dbUser: { id: 'u-admin', approved: true },
        dbThrows: true,
      })
      const rWrong = await badBearer.mod.POST({ headers: new Headers({ authorization: 'Bearer wrong' }) })
      eq(rWrong.status, 401, `cleanup-sessions POST wrong bearer [${mode.label}] -> 401 even with approved admin session`)
      eq(badBearer.counters.sessionCalls, 0, `cleanup-sessions POST wrong bearer [${mode.label}]: 0 session calls`)
      eq(badBearer.counters.approvalLookups, 0, `cleanup-sessions POST wrong bearer [${mode.label}]: 0 approval lookups`)
      eq(badBearer.counters.adminDbReads, 0, `cleanup-sessions POST wrong bearer [${mode.label}]: 0 DB reads`)
      eq(badBearer.counters.adminDbWrites, 0, `cleanup-sessions POST wrong bearer [${mode.label}]: 0 DB writes`)

      const validPost = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: mode.env,
        session: null,
        dbUser: null,
        dbThrows: true,
      })
      const rOk = await validPost.mod.POST({ headers: new Headers({ authorization: `Bearer ${CRON_SECRET}` }) })
      eq(rOk.status, 200, `cleanup-sessions POST valid cron [${mode.label}] -> 200`)
      const body = await rOk.json()
      eq(body.success, true, `cleanup-sessions POST valid cron [${mode.label}] success=true`)
      eq(body.sessionsDeleted, 1, `cleanup-sessions POST valid cron [${mode.label}] deletes abandoned session`)
      eq(validPost.counters.sessionCalls, 0, `cleanup-sessions POST valid cron [${mode.label}]: skips getServerSession`)
      eq(validPost.counters.approvalLookups, 0, `cleanup-sessions POST valid cron [${mode.label}]: skips requireApprovedUser`)
      eq(validPost.counters.adminDbReads, 1, `cleanup-sessions POST valid cron [${mode.label}]: reads abandoned sessions`)
      eq(validPost.counters.adminDbWrites, 4, `cleanup-sessions POST valid cron [${mode.label}]: runs all 4 deleteMany calls`)

      const emptyPost = makeAdminHarness({
        file: 'app/api/admin/cleanup-sessions/route.ts',
        env: mode.env,
        session: null,
        dbUser: null,
        dbThrows: true,
        abandonedSessions: [],
      })
      const rEmpty = await emptyPost.mod.POST({ headers: new Headers({ authorization: `Bearer ${CRON_SECRET}` }) })
      eq(rEmpty.status, 200, `cleanup-sessions POST valid cron empty [${mode.label}] -> 200`)
      eq((await rEmpty.json()).cleaned, 0, `cleanup-sessions POST valid cron empty [${mode.label}] cleaned=0`)
      eq(emptyPost.counters.approvalLookups, 0, `cleanup-sessions POST valid cron empty [${mode.label}]: skips requireApprovedUser`)
      eq(emptyPost.counters.adminDbWrites, 0, `cleanup-sessions POST valid cron empty [${mode.label}]: 0 deletes when none abandoned`)
    }
  }

  // 3. Already-open admin window: one admin succeeds while approved, then approval is revoked in DB while the stale JWT stays approved=true -> next call to every human admin action gets 403 with 0 body/DB work.
  for (const mode of HARDENING_MODES) {
    const staleJwt = { user: { id: 'u-live-admin', email: mode.adminEmail, approved: true } }
    const dbRow = { id: 'u-live-admin', approved: true }
    const liveHandlers = HUMAN_HANDLERS.map(h => ({
      h,
      harness: makeAdminHarness({ file: h.file, env: mode.env, session: staleJwt, dbUser: dbRow }),
    }))
    // While approved: first admin action succeeds
    const initial = await liveHandlers[0].h.invoke(liveHandlers[0].harness.mod, liveHandlers[0].harness.counters)
    eq(initial.status, 200, `open admin window [${mode.label}]: approved admin can list users`)
    // Revoke in DB (stale JWT unchanged!)
    dbRow.approved = false
    for (const { h, harness } of liveHandlers) {
      harness.counters.bodyReads = 0
      harness.counters.paramsReads = 0
      harness.counters.adminDbReads = 0
      harness.counters.adminDbWrites = 0
      const res = await h.invoke(harness.mod, harness.counters)
      eq(res.status, 403, `open admin window revoked [${mode.label}] ${h.name} -> 403`)
      eq((await res.json()).error, 'account_pending_approval', `open admin window revoked [${mode.label}] ${h.name} -> account_pending_approval`)
      eq(res.headers.get('cache-control'), 'no-store', `open admin window revoked [${mode.label}] ${h.name} -> no-store`)
      eq(harness.counters.bodyReads, 0, `open admin window revoked [${mode.label}] ${h.name}: 0 body reads`)
      eq(harness.counters.paramsReads, 0, `open admin window revoked [${mode.label}] ${h.name}: 0 params reads`)
      eq(harness.counters.adminDbReads, 0, `open admin window revoked [${mode.label}] ${h.name}: 0 admin DB reads`)
      eq(harness.counters.adminDbWrites, 0, `open admin window revoked [${mode.label}] ${h.name}: 0 admin DB writes`)
    }
  }

  console.log(`  admin_api_approval: ${checks} assertions passed`)
}

await approved_routes()
await revoked_admin()
await admin_api_approval()

console.log('test-studio-api-hardening: all checks passed')
