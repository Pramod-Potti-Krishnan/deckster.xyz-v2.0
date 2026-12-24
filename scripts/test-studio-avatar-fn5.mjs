// OWNER-F Builder 4 (CA2-228; F-N5 / AV-G5 + COMP-2):
//   - lib/avatar-primary-companion.ts (pure contract module: flags, catalog, ordering, voice metadata, auth)
//   - lib/server/avatar-pack-access.ts (GET/PATCH /api/avatar/companions primary_companion_id, flag-off byte-identity)
//   - app/api/avatar/companions/route.ts (HMAC-SHA256 HttpOnly owner-bound cookie reload persistence & isolation)
//   - lib/studio-my-companions.ts (savePrimaryCompanion helper, exact 2 process.env reads)
//
//   node scripts/test-studio-avatar-fn5.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const LIB_REL = 'lib/avatar-primary-companion.ts'
const ACCESS_REL = 'lib/server/avatar-pack-access.ts'
const ROUTE_REL = 'app/api/avatar/companions/route.ts'
const CLIENT_REL = 'lib/studio-my-companions.ts'

const RAW_SOURCE = fs.readFileSync(path.join(ROOT, LIB_REL), 'utf8')
const RAW_ACCESS = fs.readFileSync(path.join(ROOT, ACCESS_REL), 'utf8')
const RAW_ROUTE = fs.readFileSync(path.join(ROOT, ROUTE_REL), 'utf8')
const RAW_CLIENT = fs.readFileSync(path.join(ROOT, CLIENT_REL), 'utf8')

const SHELL_FLAG = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
const MINE_FLAG = ['NEXT', 'PUBLIC', 'STUDIO', 'MY', 'COMPANIONS'].join('_')
const FN1_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED'
const FN5_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED'
const REGISTRY_VAR = 'AVATAR_COMPANIONS_REGISTRY'
const TEST_SIGN_KEY = 'fn5-comp2-test-hmac-secret-key-0123456789abcdef'

const PACK_A = 'u-aaaaaaaaaaaaaaaaaaaaaaaaaa'
const PACK_B = 'u-bbbbbbbbbbbbbbbbbbbbbbbbbb'
const PACK_C = 'u-cccccccccccccccccccccccccc'
const PACK_FOREIGN = 'u-ffffffffffffffffffffffffff'
const PACK_ERASED = 'u-eeeeeeeeeeeeeeeeeeeeeeeeee'
const PACK_UNKNOWN = 'u-99999999999999999999999999'

const USER_A = 'user-fn5-owner-a'
const USER_B = 'user-fn5-owner-b'
const USER_C = 'user-fn5-non-owner-c'

const BASE_ENV_MINE = { [SHELL_FLAG]: 'true', [MINE_FLAG]: 'true' }
const ENV_FN5_ONLY = { ...BASE_ENV_MINE, [FN5_FLAG]: 'true' }
const ENV_FN1_ONLY = { ...BASE_ENV_MINE, [FN1_FLAG]: 'true' }
const ENV_BOTH = { ...BASE_ENV_MINE, [FN1_FLAG]: 'true', [FN5_FLAG]: 'true' }

const TEST_REGISTRY = JSON.stringify([
  { id: PACK_A, displayName: 'Coach Aria', owner: { userId: USER_A }, presenter_profile: { label: 'woman', voice_id: 'ava' } },
  { id: PACK_C, displayName: 'Coach Cam', owner: { userId: USER_A } },
  { id: PACK_ERASED, displayName: 'Erased Pack', owner: { userId: USER_A }, erased: true },
  { id: PACK_B, displayName: 'Other Owner Pack', owner: { userId: USER_B }, presenter_profile: { label: 'man', voice_id: 'andrew' } },
])

function makePrivate(id, displayName, extra = {}) {
  return {
    id,
    displayName,
    packBaseUrl: `/api/avatar/pack/${id}`,
    ...extra,
  }
}

/** Normalizes cross-realm vm objects/arrays for node:assert/strict deepEqual comparisons. */
function plain(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value))
}

function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '')
}

function extractCookiePair(setCookie) {
  assert.equal(typeof setCookie, 'string', 'expected Set-Cookie header string')
  return setCookie.split(';')[0]
}

async function responseSignature(res) {
  return {
    status: res.status,
    contentType: res.headers.get('content-type'),
    cacheControl: res.headers.get('cache-control'),
    body: await res.text(),
  }
}

const NOT_FOUND_SIG = {
  status: 404,
  contentType: 'application/json',
  cacheControl: 'private, no-store',
  body: JSON.stringify({ error: 'Not found' }),
}

// ---- test & mutant runner -------------------------------------------------------------------

let checksPassed = 0
const checksFailed = []

async function check(label, fn) {
  try {
    await fn()
    checksPassed++
    console.log(`PASS ${label}`)
  } catch (error) {
    checksFailed.push(label)
    console.error(`FAIL ${label}: ${error?.stack?.split('\n').slice(0, 5).join(' | ') ?? error}`)
  }
}

class SwapError extends Error {}

function swapOnce(source, target, replacement) {
  const parts = source.split(target)
  if (parts.length !== 2) {
    throw new SwapError(
      `expected exactly 1 occurrence of ${JSON.stringify(target.slice(0, 80))}, found ${parts.length - 1}`,
    )
  }
  return parts[0] + replacement + parts[1]
}

let mutantsCaught = 0
const mutantsMissed = []

async function mutant(label, run) {
  try {
    await run()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (error) {
    if (error instanceof SwapError || error?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(
        `MISSED mutant ${label}: did not fail an assertion (${String(error?.message ?? error).slice(0, 160)})`,
      )
    } else {
      mutantsCaught++
      console.log(
        `CAUGHT mutant ${label}  [${String(error.message).replace(/\s+/g, ' ').slice(0, 110)}]`,
      )
    }
  }
}

// ---- transpile & bare-vm loaders ------------------------------------------------------------

const transpileCache = new Map()

function transpileTs(sourceText, fileName, moduleKind = ts.ModuleKind.CommonJS) {
  const cacheKey = `${moduleKind}:${fileName}:${sourceText}`
  let code = transpileCache.get(cacheKey)
  if (!code) {
    const out = ts.transpileModule(sourceText, {
      fileName,
      compilerOptions: {
        module: moduleKind,
        target: ts.ScriptTarget.ES2022,
        strict: true,
        esModuleInterop: true,
      },
      reportDiagnostics: true,
    })
    if (out.diagnostics?.length) {
      const msg = out.diagnostics
        .map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'))
        .join('; ')
      throw new Error(`TypeScript transpile diagnostics (${fileName}): ${msg}`)
    }
    code = out.outputText
    transpileCache.set(cacheKey, code)
  }
  return code
}

function loadBareModule(sourceText, fileName, env = {}, { noProcess = false, withWebGlobals = false } = {}) {
  const code = transpileTs(sourceText, fileName, ts.ModuleKind.CommonJS)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require(spec) {
      throw new Error(`Unexpected import "${spec}" in pure import-free ${fileName}`)
    },
  }
  if (!noProcess) {
    sandbox.process = { env: { ...env } }
  }
  if (withWebGlobals) {
    sandbox.Response = Response
    sandbox.URL = URL
    sandbox.TextEncoder = TextEncoder
  }
  vm.runInNewContext(code, sandbox, { filename: fileName })
  return mod.exports
}

function loadPrimaryCompanion(sourceText = RAW_SOURCE, env = {}, opts = {}) {
  return loadBareModule(sourceText, LIB_REL, env, opts)
}

function loadAccess(sourceText = RAW_ACCESS) {
  return loadBareModule(sourceText, ACCESS_REL, {}, { withWebGlobals: true })
}

function loadClient(sourceText = RAW_CLIENT, env = BASE_ENV_MINE) {
  return loadBareModule(sourceText, CLIENT_REL, env)
}

// ---- ESM route harness (real app/api/avatar/companions/route.ts + real node:crypto) ---------

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deckster-fn5-route-'))
let routeSeq = 0

async function loadCompanionsRoute(accessSource = RAW_ACCESS, routeSource = RAW_ROUTE) {
  const id = ++routeSeq
  const nextAuthPath = path.join(tmpDir, `next-auth-${id}.mjs`)
  const authOptionsPath = path.join(tmpDir, `auth-options-${id}.mjs`)
  const accessPath = path.join(tmpDir, `access-${id}.mjs`)
  const spawnProxyPath = path.join(tmpDir, `spawn-proxy-${id}.mjs`)
  const routePath = path.join(tmpDir, `route-${id}.mjs`)

  fs.writeFileSync(nextAuthPath, 'export async function getServerSession() { return globalThis.__fn5Session ?? null }\n')
  fs.writeFileSync(authOptionsPath, 'export const authOptions = {}\n')
  fs.writeFileSync(spawnProxyPath, 'export async function listGeneratedSpawnPacks() { return null }\n')
  fs.writeFileSync(accessPath, transpileTs(accessSource, ACCESS_REL, ts.ModuleKind.ESNext))

  const companionPath = path.join(tmpDir, `cast-${id}.mjs`)
  fs.writeFileSync(companionPath, transpileTs(fs.readFileSync('lib/studio-companion.ts', 'utf8'), 'lib/studio-companion.ts', ts.ModuleKind.ESNext))
  const pilotPath = path.join(tmpDir, `pilot-${id}.mjs`)
  fs.writeFileSync(pilotPath, 'export const canAccessAvatarPilot = async () => false, canAccessHumanCall = async () => false')
  let routeJs = transpileTs(routeSource, ROUTE_REL, ts.ModuleKind.ESNext)
  const replacements = {
    'next-auth': pathToFileURL(nextAuthPath).href,
    '@/lib/auth-options': pathToFileURL(authOptionsPath).href,
    '@/lib/studio-companion': pathToFileURL(companionPath).href,
    '@/lib/server/avatar-pilot-access': pathToFileURL(pilotPath).href,
    '@/lib/server/human-call-assets': pathToFileURL(pilotPath).href,
    '@/lib/server/avatar-pack-access': pathToFileURL(accessPath).href,
    '@/lib/server/avatar-spawn-proxy': pathToFileURL(spawnProxyPath).href,
  }
  for (const [spec, target] of Object.entries(replacements)) {
    routeJs = routeJs.replaceAll(`'${spec}'`, `'${target}'`).replaceAll(`"${spec}"`, `"${target}"`)
  }
  fs.writeFileSync(routePath, routeJs)
  return import(pathToFileURL(routePath).href)
}

function jsonPatchRequest(bodyObj, cookie = '') {
  const headers = { 'Content-Type': 'application/json' }
  if (cookie) headers.Cookie = cookie
  return new Request('http://studio.test/api/avatar/companions', {
    method: 'PATCH',
    headers,
    body: JSON.stringify(bodyObj),
  })
}

function getRequest(cookie = '') {
  const headers = cookie ? { Cookie: cookie } : undefined
  return new Request('http://studio.test/api/avatar/companions', { method: 'GET', headers })
}

// ---- reusable invariant assertions (used by both live checks and mutants) -------------------

function assertCatalogInvariants(result, expectedPrimaryId, expectedPrivateIds, label) {
  assert.equal(typeof result.primaryCompanionId, 'string', `${label}: primaryCompanionId must be string`)
  assert.equal(result.primaryCompanionId, expectedPrimaryId, `${label}: primaryCompanionId mismatch`)
  assert.ok(Array.isArray(result.companions), `${label}: companions must be array`)

  const expectedCount = 3 + expectedPrivateIds.length
  assert.equal(result.companions.length, expectedCount, `${label}: companion count`)

  // AV-G5: EXACTLY ONE primary at all times (never 0, never 2+)
  const primaries = result.companions.filter((c) => c.isPrimary === true)
  assert.equal(primaries.length, 1, `${label}: expected exactly 1 primary, got ${primaries.length}`)
  assert.equal(primaries[0].id, expectedPrimaryId, `${label}: primary entry id mismatch`)

  // AV-G5.2: primary companion is strictly FIRST (index 0)
  assert.equal(result.companions[0].id, expectedPrimaryId, `${label}: index 0 must be primary`)
  assert.equal(result.companions[0].isPrimary, true, `${label}: index 0 must have isPrimary=true`)
  for (let i = 1; i < result.companions.length; i++) {
    assert.equal(result.companions[i].isPrimary, false, `${label}: index ${i} must have isPrimary=false`)
  }

  // Unique ids
  const ids = result.companions.map((c) => c.id)
  assert.equal(new Set(ids).size, ids.length, `${label}: duplicate companion ids`)

  // Stable group ordering after index 0: remaining private first, then remaining stock
  const rest = result.companions.slice(1)
  const remainingPrivate = expectedPrivateIds.filter((id) => id !== expectedPrimaryId)
  const remainingStock = ['felix', 'bob', 'maya'].filter((id) => id !== expectedPrimaryId)
  assert.deepEqual(
    plain(rest.map((c) => c.id)),
    [...remainingPrivate, ...remainingStock],
    `${label}: ordering after primary must be remaining owned private then remaining stock`,
  )

  // Every companion has complete, valid metadata
  for (const c of result.companions) {
    assert.equal(typeof c.displayName, 'string', `${label}: ${c.id} displayName`)
    assert.ok(c.displayName.length >= 1 && c.displayName.length <= 40, `${label}: ${c.id} displayName length`)
    assert.ok(c.kind === 'stock' || c.kind === 'private', `${label}: ${c.id} kind`)
    assert.equal(typeof c.voiceLabel, 'string', `${label}: ${c.id} voiceLabel`)
    assert.ok(c.voiceLabel.length > 0, `${label}: ${c.id} non-empty voiceLabel`)
    assert.equal(typeof c.canAnswerAloud, 'boolean', `${label}: ${c.id} canAnswerAloud`)
    if (c.kind === 'stock') {
      assert.equal(c.packBaseUrl, `/companions/${c.id}`, `${label}: stock baseUrl`)
    } else {
      assert.equal(c.packBaseUrl, `/api/avatar/pack/${c.id}`, `${label}: private baseUrl`)
    }
  }
}

function assertFlagSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})
  assert.equal(M.AVATAR_PRIMARY_COMPANION_FLAG, FN5_FLAG)
  assert.equal(M.AVATAR_PRIMARY_COMPANION_ENABLED, false, 'build-time flag must default OFF')
  assert.equal(M.avatarPrimaryCompanionOn({}), false, 'empty env must be OFF')
  assert.equal(M.avatarPrimaryCompanionOn(null), false, 'null env must be OFF')

  const truthyOnlyValues = [
    [undefined, false],
    ['', false],
    ['false', false],
    ['0', false],
    ['1', false],
    ['TRUE', false],
    ['True', false],
    [' true', false],
    ['true ', false],
    ['yes', false],
    ['on', false],
    ['true', true],
  ]

  for (const [val, expected] of truthyOnlyValues) {
    const fn5Env = val === undefined ? {} : { [FN5_FLAG]: val }
    assert.equal(
      M.avatarPrimaryCompanionOn({ [SHELL_FLAG]: 'true', ...fn5Env }),
      expected,
      `fn5 flag value ${JSON.stringify(val)}`,
    )
    const buildMod = loadPrimaryCompanion(sourceText, { [SHELL_FLAG]: 'true', ...fn5Env })
    assert.equal(
      buildMod.AVATAR_PRIMARY_COMPANION_ENABLED,
      expected,
      `build-time fn5 flag value ${JSON.stringify(val)}`,
    )

    const shellEnv = val === undefined ? {} : { [SHELL_FLAG]: val }
    assert.equal(
      M.avatarPrimaryCompanionOn({ ...shellEnv, [FN5_FLAG]: 'true' }),
      expected,
      `shell flag value ${JSON.stringify(val)}`,
    )
    const buildShellMod = loadPrimaryCompanion(sourceText, { ...shellEnv, [FN5_FLAG]: 'true' })
    assert.equal(
      buildShellMod.AVATAR_PRIMARY_COMPANION_ENABLED,
      expected,
      `build-time shell flag value ${JSON.stringify(val)}`,
    )
  }

  const noProcMod = loadPrimaryCompanion(sourceText, {}, { noProcess: true })
  assert.equal(noProcMod.AVATAR_PRIMARY_COMPANION_ENABLED, false)
  assert.equal(noProcMod.avatarPrimaryCompanionOn(), false)
}

function assertResolveAndCatalogSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})

  assert.equal(M.DEFAULT_PRIMARY_COMPANION_ID, 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], undefined), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], null), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], ''), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], 'maya'), 'maya')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya', PACK_A], PACK_A), PACK_A)
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], PACK_ERASED), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya', PACK_A], PACK_FOREIGN), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], 42), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['felix', 'bob', 'maya'], ['maya']), 'felix')
  assert.equal(M.resolvePrimaryCompanionId(['bob', 'maya'], 'unknown'), 'bob')
  assert.equal(M.resolvePrimaryCompanionId(['bob', 'maya'], 'maya'), 'maya')
  assert.equal(M.resolvePrimaryCompanionId([], 'maya'), 'felix')

  const fresh = M.buildCompanionCatalog({ ownedPrivate: [] })
  assertCatalogInvariants(fresh, 'felix', [], 'fresh account')

  const nonOwnerForeign = M.buildCompanionCatalog({ ownedPrivate: [], primaryId: PACK_FOREIGN })
  assertCatalogInvariants(nonOwnerForeign, 'felix', [], 'non-owner foreign primary')
  assert.equal(nonOwnerForeign.companions.filter((c) => c.kind === 'private').length, 0)
  const serializedNonOwner = JSON.stringify(nonOwnerForeign)
  assert.equal(serializedNonOwner.includes('/api/avatar/pack/'), false)
  assert.equal(serializedNonOwner.includes('u-'), false)

  const nonOwnerMaya = M.buildCompanionCatalog({ ownedPrivate: [], primaryId: 'maya' })
  assertCatalogInvariants(nonOwnerMaya, 'maya', [], 'non-owner maya primary')

  const ownerDefault = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Coach Aria', { presenter_profile: { voice_id: 'ava', label: 'woman' } }),
      makePrivate(PACK_B, 'Coach Ben', { presenter_profile: { voice_id: 'andrew', label: 'man' } }),
    ],
    primaryId: null,
  })
  assertCatalogInvariants(ownerDefault, 'felix', [PACK_A, PACK_B], 'owner default felix')

  const ownerPrivatePrimary = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Coach Aria', { presenter_profile: { voice_id: 'ava', label: 'woman' } }),
      makePrivate(PACK_B, 'Coach Ben', { presenter_profile: { voice_id: 'andrew', label: 'man' } }),
      makePrivate(PACK_C, 'Coach Cam'),
    ],
    primaryId: PACK_B,
  })
  assertCatalogInvariants(ownerPrivatePrimary, PACK_B, [PACK_A, PACK_B, PACK_C], 'owner private primary')

  const ownerErasedPrimary = M.buildCompanionCatalog({
    ownedPrivate: [makePrivate(PACK_A, 'Coach Aria')],
    primaryId: PACK_ERASED,
  })
  assertCatalogInvariants(ownerErasedPrimary, 'felix', [PACK_A], 'owner erased primary')

  const dirtyCatalog = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Valid First', { userId: 'secret-uid', r2Key: 'private/key' }),
      makePrivate(PACK_A, 'Duplicate Should Drop'),
      { id: PACK_B, displayName: 'Wrong Base', packBaseUrl: `/api/avatar/pack/${PACK_C}` },
      { id: PACK_C, displayName: 'External URL', packBaseUrl: `https://evil.example/api/avatar/pack/${PACK_C}` },
      { id: 'felix', displayName: 'Spoofed Stock', packBaseUrl: '/api/avatar/pack/felix' },
      { id: 'u-short', displayName: 'Short ID', packBaseUrl: '/api/avatar/pack/u-short' },
      { id: PACK_B, displayName: '   \u0000\n  ', packBaseUrl: `/api/avatar/pack/${PACK_B}` },
    ],
    primaryId: PACK_A,
  })
  assertCatalogInvariants(dirtyCatalog, PACK_A, [PACK_A], 'dirty private filtering')
  assert.equal(dirtyCatalog.companions[0].displayName, 'Valid First')
  assert.equal('userId' in dirtyCatalog.companions[0], false)
  assert.equal('r2Key' in dirtyCatalog.companions[0], false)

  const dupNonPrimary = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'First A'),
      makePrivate(PACK_A, 'Duplicate A'),
      makePrivate(PACK_B, 'Only B'),
    ],
    primaryId: 'felix',
  })
  assertCatalogInvariants(dupNonPrimary, 'felix', [PACK_A, PACK_B], 'duplicate non-primary private')
  assert.equal(dupNonPrimary.companions[1].displayName, 'First A')
}

function assertPayloadAndAuthSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})

  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: 'felix' })), { primary_companion_id: 'felix' })
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: 'bob' })), { primary_companion_id: 'bob' })
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: 'maya' })), { primary_companion_id: 'maya' })
  assert.deepEqual(plain(M.parseSetPrimaryPayload({ primary_companion_id: PACK_A, extra: 'ignored' })), {
    primary_companion_id: PACK_A,
  })

  const badPayloads = [
    null,
    undefined,
    'felix',
    123,
    [],
    {},
    { primary_companion_id: '' },
    { primary_companion_id: 'Felix' },
    { primary_companion_id: ' felix' },
    { primary_companion_id: 'felix ' },
    { primary_companion_id: 'alice' },
    { primary_companion_id: 'u-AAAAAAAAAAAAAAAAAAAAAAAAAA' },
    { primary_companion_id: 'u-aaaaaaaaaaaaaaaaaaaaaaaaa' },
    { primary_companion_id: 'u-aaaaaaaaaaaaaaaaaaaaaaaaaaa' },
    { primary_companion_id: 'u-aaaaaaaaaaaaaaaaaaaaaaa_aa' },
    { primary_companion_id: '../felix' },
    { primary_companion_id: 123 },
    Object.create({ primary_companion_id: 'felix' }),
  ]
  for (const raw of badPayloads) {
    assert.equal(M.parseSetPrimaryPayload(raw), null, `bad payload should return null: ${String(raw)}`)
  }

  assert.equal(M.canSetPrimaryCompanion('felix', []), true)
  assert.equal(M.canSetPrimaryCompanion('bob', []), true)
  assert.equal(M.canSetPrimaryCompanion('maya', []), true)
  assert.equal(M.canSetPrimaryCompanion(PACK_A, [PACK_A, PACK_B]), true)
  assert.equal(M.canSetPrimaryCompanion(PACK_B, [PACK_A, PACK_B]), true)
  assert.equal(M.canSetPrimaryCompanion(PACK_FOREIGN, []), false, 'non-owner cannot select foreign private companion')
  assert.equal(M.canSetPrimaryCompanion(PACK_FOREIGN, [PACK_A, PACK_B]), false)
  assert.equal(M.canSetPrimaryCompanion('alice', ['alice']), false)
  assert.equal(M.canSetPrimaryCompanion('../etc/passwd', ['../etc/passwd']), false)
  assert.equal(M.canSetPrimaryCompanion('', ['']), false)
}

function assertVoiceCatalogSuite(sourceText) {
  const M = loadPrimaryCompanion(sourceText, {})

  for (const liveId of ['andrew', 'ava', 'alloy']) {
    const entry = M.VOICE_CATALOG_LABELS[liveId]
    assert.ok(entry, `VOICE_CATALOG_LABELS must include ${liveId}`)
    assert.equal(entry.canAnswerAloud, true, `${liveId} must have canAnswerAloud=true`)
    assert.ok(entry.firstAudioSeconds <= 2.0)
    assert.equal(M.canVoiceAnswerAloud(liveId), true)
  }

  for (const narrationOnlyId of ['heart', 'zephyr', 'puck', 'charon', 'kore', 'aoede']) {
    const entry = M.VOICE_CATALOG_LABELS[narrationOnlyId]
    assert.ok(entry, `VOICE_CATALOG_LABELS must include ${narrationOnlyId}`)
    assert.equal(entry.canAnswerAloud, false, `${narrationOnlyId} must have canAnswerAloud=false`)
    assert.ok(entry.firstAudioSeconds > 2.0)
    assert.equal(M.canVoiceAnswerAloud(narrationOnlyId), false)
  }

  for (const unknown of ['nonexistent', '', null, undefined, '__proto__', 'constructor', 'toString']) {
    assert.equal(M.canVoiceAnswerAloud(unknown), false)
    assert.equal(M.getVoiceMetadata(unknown).canAnswerAloud, false)
  }

  const cat = M.buildCompanionCatalog({
    ownedPrivate: [
      makePrivate(PACK_A, 'Live Companion', { presenter_profile: { voice_id: 'ava', label: 'woman' } }),
      makePrivate(PACK_B, 'Narrator Only', { presenter_profile: { voice_id: 'heart', label: 'woman' } }),
    ],
    primaryId: 'felix',
  })
  assert.equal(cat.companions.find((c) => c.id === PACK_A).canAnswerAloud, true)
  assert.equal(cat.companions.find((c) => c.id === PACK_B).canAnswerAloud, false)
}

async function assertServerAccessSuite(accessSource) {
  const A = loadAccess(accessSource)
  assert.equal(A.PRIMARY_COMPANION_FLAG, FN5_FLAG)
  assert.equal(A.primaryCompanionOn(BASE_ENV_MINE), false, 'primaryCompanionOn default OFF')
  assert.equal(A.primaryCompanionOn(ENV_FN1_ONLY), false, 'F-N1 alone must not enable F-N5')
  assert.equal(A.primaryCompanionOn(ENV_FN5_ONLY), true, 'F-N5 works independently of F-N1')
  assert.equal(A.primaryCompanionOn(ENV_BOTH), true, 'F-N5 works with F-N1')
  assert.equal(A.primaryCompanionOn({ [SHELL_FLAG]: 'true', [FN5_FLAG]: 'true' }), false, 'requires my-companions flag')
  assert.equal(A.primaryCompanionOn({ [MINE_FLAG]: 'true', [FN5_FLAG]: 'true' }), false, 'requires shell flag')

  // 1. Flag-OFF byte-identity: both F-N1 and F-N5 OFF
  let storeReads = 0
  const envOff = { ...BASE_ENV_MINE, [REGISTRY_VAR]: TEST_REGISTRY }
  const offGet = await A.handleCompanions(getRequest(), {
    env: envOff,
    userId: async () => USER_A,
    profileStore: {
      async read() { storeReads++; return { by_pack: {}, primary_companion_id: 'maya' } },
      async write() { throw new Error('must not write when flags off') },
    },
  })
  assert.equal(storeReads, 0, 'flag-off GET must not touch profileStore')
  assert.equal(offGet.status, 200)
  assert.equal(offGet.headers.get('cache-control'), 'private, no-store')
  const offBody = await offGet.text()
  assert.equal(
    offBody,
    JSON.stringify({
      companions: [
        { id: PACK_A, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${PACK_A}` },
        { id: PACK_C, displayName: 'Coach Cam', packBaseUrl: `/api/avatar/pack/${PACK_C}` },
      ],
    }),
    'flag-off GET must be 100% byte-identical without primary_companion_id',
  )
  const offPatch = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: 'maya' }), {
    env: envOff,
    userId: async () => USER_A,
  })
  assert.deepEqual(await responseSignature(offPatch), NOT_FOUND_SIG, 'both flags OFF -> PATCH returns exact 404')

  // 2. F-N1 ON, F-N5 OFF -> omits primary_companion_id completely; PATCH primary rejected with 400
  const envFn1 = { ...ENV_FN1_ONLY, [REGISTRY_VAR]: TEST_REGISTRY }
  const fn1OnlyGet = await A.handleCompanions(getRequest(), {
    env: envFn1,
    userId: async () => USER_A,
    profileStore: {
      async read() { return { by_pack: {}, primary_companion_id: 'maya' } },
      async write() { return null },
    },
  })
  const fn1OnlyJson = await fn1OnlyGet.json()
  assert.equal('primary_companion_id' in fn1OnlyJson, false, 'F-N5 OFF must omit primary_companion_id even when F-N1 ON')

  let fn1Writes = 0
  const fn1PatchPrimary = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: 'maya' }), {
    env: envFn1,
    userId: async () => USER_A,
    profileStore: {
      async read() { return { by_pack: {} } },
      async write() { fn1Writes++; return null },
    },
  })
  assert.equal(fn1PatchPrimary.status, 400, 'F-N5 OFF rejects primary_companion_id PATCH')
  assert.equal(fn1Writes, 0)

  // 3. F-N5 ON, F-N1 OFF -> GET resolves primary_companion_id cleanly without F-N1 fields
  const envFn5 = { ...ENV_FN5_ONLY, [REGISTRY_VAR]: TEST_REGISTRY }
  const makeStore = (initial) => {
    let state = initial
    return {
      getState: () => state,
      store: {
        async read() { return state },
        async write(_uid, next) { state = next; return 'deckster_avatar_profiles=stub.sig; HttpOnly; SameSite=Lax; Path=/api/avatar; Max-Age=31536000' },
      },
    }
  }

  // Fresh account -> felix, no default_presenter_profile
  const freshGet = await A.handleCompanions(getRequest(), {
    env: envFn5,
    userId: async () => USER_A,
    profileStore: makeStore(null).store,
  })
  assert.equal(freshGet.status, 200)
  assert.equal(freshGet.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await freshGet.json(), {
    companions: [
      { id: PACK_A, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${PACK_A}` },
      { id: PACK_C, displayName: 'Coach Cam', packBaseUrl: `/api/avatar/pack/${PACK_C}` },
    ],
    primary_companion_id: 'felix',
  })

  // Stored stock / live owned / erased / foreign / garbage fallback on GET
  for (const [storedPrimary, expectedPrimary, label] of [
    ['bob', 'bob', 'stored stock bob'],
    ['maya', 'maya', 'stored stock maya'],
    [PACK_A, PACK_A, 'stored live owned pack'],
    [PACK_ERASED, 'felix', 'erased pack falls back to felix'],
    [PACK_B, 'felix', 'foreign account pack falls back to felix'],
    [PACK_UNKNOWN, 'felix', 'removed/unknown pack falls back to felix'],
    ['alice', 'felix', 'invalid id falls back to felix'],
  ]) {
    const r = await A.handleCompanions(getRequest(), {
      env: envFn5,
      userId: async () => USER_A,
      profileStore: makeStore({ by_pack: {}, primary_companion_id: storedPrimary }).store,
    })
    assert.equal((await r.json()).primary_companion_id, expectedPrimary, `GET primary resolution: ${label}`)
  }

  // Non-owner (0 owned packs): sees empty companions and stock primary, never another account's pack
  const nonOwnerGet = await A.handleCompanions(getRequest(), {
    env: envFn5,
    userId: async () => USER_C,
    profileStore: makeStore({ by_pack: {}, primary_companion_id: PACK_A }).store,
  })
  assert.deepEqual(await nonOwnerGet.json(), { companions: [], primary_companion_id: 'felix' })

  // Signed-out GET & PATCH -> exact 404 refuse()
  assert.deepEqual(
    await responseSignature(await A.handleCompanions(getRequest(), { env: envFn5, userId: async () => null })),
    NOT_FOUND_SIG,
    'signed-out GET -> exact 404',
  )
  assert.deepEqual(
    await responseSignature(await A.handleCompanions(jsonPatchRequest({ primary_companion_id: 'maya' }), { env: envFn5, userId: async () => null })),
    NOT_FOUND_SIG,
    'signed-out PATCH -> exact 404',
  )
  // Unsupported method -> exact 404
  assert.deepEqual(
    await responseSignature(await A.handleCompanions(new Request('http://studio.test/api/avatar/companions', { method: 'POST' }), { env: envFn5, userId: async () => USER_A })),
    NOT_FOUND_SIG,
    'POST -> exact 404',
  )

  // PATCH valid stock (even for non-owner with 0 packs) & preserves existing profiles/default_profile
  const preservedBox = makeStore({
    default_profile: { voice_id: 'ava', label: 'woman' },
    by_pack: { [PACK_A]: { voice_id: 'andrew', label: 'boy' } },
  })
  const patchStock = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: 'maya' }), {
    env: envFn5,
    userId: async () => USER_A,
    profileStore: preservedBox.store,
  })
  assert.equal(patchStock.status, 200)
  assert.equal(patchStock.headers.get('cache-control'), 'private, no-store')
  assert.ok(patchStock.headers.get('set-cookie')?.includes('deckster_avatar_profiles='))
  assert.deepEqual(await patchStock.json(), { primary_companion_id: 'maya' })
  assert.deepEqual(plain(preservedBox.getState()), {
    default_profile: { voice_id: 'ava', label: 'woman' },
    by_pack: { [PACK_A]: { voice_id: 'andrew', label: 'boy' } },
    primary_companion_id: 'maya',
  }, 'PATCH primary must preserve existing default_profile and by_pack')

  // Non-owner can set stock primary
  const nonOwnerBox = makeStore(null)
  const patchNonOwnerStock = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: 'bob' }), {
    env: envFn5,
    userId: async () => USER_C,
    profileStore: nonOwnerBox.store,
  })
  assert.equal(patchNonOwnerStock.status, 200)
  assert.deepEqual(await patchNonOwnerStock.json(), { primary_companion_id: 'bob' })

  // Owner can set live owned private pack
  const patchOwned = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: PACK_A }), {
    env: envFn5,
    userId: async () => USER_A,
    profileStore: preservedBox.store,
  })
  assert.equal(patchOwned.status, 200)
  assert.deepEqual(await patchOwned.json(), { primary_companion_id: PACK_A })

  // Foreign, erased, or unknown u- pack id -> exact 404 refuse() (zero existence leak!)
  for (const [badPackId, actor, label] of [
    [PACK_B, USER_A, 'foreign owned pack'],
    [PACK_A, USER_B, 'other owner pack'],
    [PACK_A, USER_C, 'non-owner attempting owned pack'],
    [PACK_ERASED, USER_A, 'erased pack'],
    [PACK_UNKNOWN, USER_A, 'unknown pack'],
  ]) {
    let wrote = false
    const res = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: badPackId }), {
      env: envFn5,
      userId: async () => actor,
      profileStore: {
        async read() { return { by_pack: {} } },
        async write() { wrote = true; return null },
      },
    })
    assert.deepEqual(await responseSignature(res), NOT_FOUND_SIG, `PATCH ${label} must return exact 404`)
    assert.equal(wrote, false, `PATCH ${label} must never write`)
  }

  // Invalid primary values -> 400 { error: 'Invalid primary companion' } private, no-store
  for (const badBody of [
    { primary_companion_id: '' },
    { primary_companion_id: 'alice' },
    { primary_companion_id: 'Felix' },
    { primary_companion_id: 'u-short' },
    { primary_companion_id: 123 },
    { primary_companion_id: null },
    { default_presenter_profile: { label: 'man' } }, // F-N1 is OFF
    {},
  ]) {
    const res = await A.handleCompanions(jsonPatchRequest(badBody), {
      env: envFn5,
      userId: async () => USER_A,
      profileStore: preservedBox.store,
    })
    assert.equal(res.status, 400, `bad PATCH body ${JSON.stringify(badBody)} -> 400`)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await res.json(), { error: 'Invalid primary companion' })
  }

  // Write failure -> 500
  const writeFailRes = await A.handleCompanions(jsonPatchRequest({ primary_companion_id: 'bob' }), {
    env: envFn5,
    userId: async () => USER_A,
    profileStore: {
      async read() { return { by_pack: {} } },
      async write() { throw new Error('signing unavailable') },
    },
  })
  assert.equal(writeFailRes.status, 500)
  assert.equal(writeFailRes.headers.get('set-cookie'), null)

  // 4. BOTH F-N1 and F-N5 ON -> combined GET & cross-preserving PATCH
  const envBoth = { ...ENV_BOTH, [REGISTRY_VAR]: TEST_REGISTRY }
  const bothBox = makeStore({ by_pack: {}, primary_companion_id: PACK_A })

  // F-N1 profile PATCH must preserve primary_companion_id!
  const fn1PatchPreserves = await A.handleCompanions(
    jsonPatchRequest({ id: PACK_A, presenter_profile: { label: 'boy' } }),
    { env: envBoth, userId: async () => USER_A, profileStore: bothBox.store },
  )
  assert.equal(fn1PatchPreserves.status, 200)
  assert.equal(bothBox.getState().primary_companion_id, PACK_A, 'F-N1 companion PATCH must preserve primary_companion_id')

  const fn1DefaultPreserves = await A.handleCompanions(
    jsonPatchRequest({ default_presenter_profile: { label: 'woman' } }),
    { env: envBoth, userId: async () => USER_A, profileStore: bothBox.store },
  )
  assert.equal(fn1DefaultPreserves.status, 200)
  assert.equal(bothBox.getState().primary_companion_id, PACK_A, 'F-N1 default PATCH must preserve primary_companion_id')

  const bothGet = await A.handleCompanions(getRequest(), {
    env: envBoth,
    userId: async () => USER_A,
    profileStore: bothBox.store,
  })
  assert.deepEqual(await bothGet.json(), {
    companions: [
      { id: PACK_A, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${PACK_A}`, presenter_profile: { voice_id: 'andrew', label: 'boy' } },
      { id: PACK_C, displayName: 'Coach Cam', packBaseUrl: `/api/avatar/pack/${PACK_C}`, presenter_profile: { voice_id: 'ava', label: 'woman' } },
    ],
    default_presenter_profile: { voice_id: 'ava', label: 'woman' },
    primary_companion_id: PACK_A,
  })

  // Mixing primary_companion_id with F-N1 fields -> 400
  const mixedRes = await A.handleCompanions(
    jsonPatchRequest({ primary_companion_id: 'maya', default_presenter_profile: { label: 'man' } }),
    { env: envBoth, userId: async () => USER_A, profileStore: bothBox.store },
  )
  assert.equal(mixedRes.status, 400)
}

async function assertRouteCookieSuite(accessSource = RAW_ACCESS, routeSource = RAW_ROUTE) {
  const saved = { ...process.env }
  const setEnv = (extra = {}) => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
    for (const k of [SHELL_FLAG, MINE_FLAG, FN1_FLAG, FN5_FLAG, REGISTRY_VAR, 'NEXTAUTH_SECRET']) delete process.env[k]
    Object.assign(process.env, {
      ...ENV_FN5_ONLY,
      [REGISTRY_VAR]: TEST_REGISTRY,
      NODE_ENV: 'test',
      NEXTAUTH_SECRET: TEST_SIGN_KEY,
      ...extra,
    })
    for (const [k, v] of Object.entries(extra)) if (v === undefined) delete process.env[k]
  }

  try {
    const route = await loadCompanionsRoute(accessSource, routeSource)
    setEnv()

    // Owner A sets primary to PACK_A -> signed HttpOnly SameSite=Lax Path=/api/avatar cookie
    globalThis.__fn5Session = { user: { id: USER_A } }
    const p1 = await route.PATCH(jsonPatchRequest({ primary_companion_id: PACK_A }))
    assert.equal(p1.status, 200)
    assert.deepEqual(await p1.json(), { primary_companion_id: PACK_A })
    const sc1 = p1.headers.get('set-cookie') ?? ''
    assert.ok(sc1.includes('deckster_avatar_profiles='), 'cookie name present')
    assert.ok(sc1.includes('; HttpOnly; SameSite=Lax; Path=/api/avatar; Max-Age=31536000'), 'cookie flags present')
    assert.equal(sc1.includes('; Secure'), false, 'non-prod http omits Secure')

    // Production sets Secure
    setEnv({ NODE_ENV: 'production' })
    const pProd = await route.PATCH(jsonPatchRequest({ primary_companion_id: PACK_A }))
    const scProd = pProd.headers.get('set-cookie') ?? ''
    assert.ok(scProd.includes('; Secure'), 'production cookie includes Secure')
    setEnv()

    // Reload persistence: GET with signed cookie returns PACK_A
    const cookieA = extractCookiePair(sc1)
    const reloadA = await route.GET(getRequest(`other=1; ${cookieA}; theme=dark`))
    assert.equal(reloadA.status, 200)
    assert.deepEqual(await reloadA.json(), {
      companions: [
        { id: PACK_A, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${PACK_A}` },
        { id: PACK_C, displayName: 'Coach Cam', packBaseUrl: `/api/avatar/pack/${PACK_C}` },
      ],
      primary_companion_id: PACK_A,
    })

    // Cross-account cookie replay: Account B sending Account A's valid signed cookie MUST fall back to 'felix'
    globalThis.__fn5Session = { user: { id: USER_B } }
    const replayB = await route.GET(getRequest(cookieA))
    assert.deepEqual(await replayB.json(), {
      companions: [
        { id: PACK_B, displayName: 'Other Owner Pack', packBaseUrl: `/api/avatar/pack/${PACK_B}` },
      ],
      primary_companion_id: 'felix',
    })

    // Account B PATCH attempting Account A's pack -> exact 404, no Set-Cookie
    const crossPatch = await route.PATCH(jsonPatchRequest({ primary_companion_id: PACK_A }, cookieA))
    assert.deepEqual(await responseSignature(crossPatch), NOT_FOUND_SIG)
    assert.equal(crossPatch.headers.get('set-cookie'), null)

    // Erased/removed primary fallback on reload: PACK_A is erased -> same valid cookie falls back to 'felix'!
    globalThis.__fn5Session = { user: { id: USER_A } }
    setEnv({
      [REGISTRY_VAR]: JSON.stringify([
        { id: PACK_A, displayName: 'Coach Aria', owner: { userId: USER_A }, erased: true },
        { id: PACK_C, displayName: 'Coach Cam', owner: { userId: USER_A } },
      ]),
    })
    const erasedReload = await route.GET(getRequest(cookieA))
    assert.deepEqual(await erasedReload.json(), {
      companions: [
        { id: PACK_C, displayName: 'Coach Cam', packBaseUrl: `/api/avatar/pack/${PACK_C}` },
      ],
      primary_companion_id: 'felix',
    })

    // Combined F-N1 + F-N5 reload persistence in the SAME HMAC cookie
    setEnv({ [FN1_FLAG]: 'true' })
    const pDef = await route.PATCH(jsonPatchRequest({ default_presenter_profile: { label: 'woman' } }, cookieA))
    assert.equal(pDef.status, 200)
    const cookieA2 = extractCookiePair(pDef.headers.get('set-cookie'))
    const combinedReload = await route.GET(getRequest(cookieA2))
    assert.deepEqual(await combinedReload.json(), {
      companions: [
        { id: PACK_A, displayName: 'Coach Aria', packBaseUrl: `/api/avatar/pack/${PACK_A}`, presenter_profile: { voice_id: 'ava', label: 'woman' } },
        { id: PACK_C, displayName: 'Coach Cam', packBaseUrl: `/api/avatar/pack/${PACK_C}`, presenter_profile: { voice_id: 'ava', label: 'woman' } },
      ],
      default_presenter_profile: { voice_id: 'ava', label: 'woman' },
      primary_companion_id: PACK_A,
    })

    // Tampered cookie rejected -> falls back to 'felix'
    setEnv()
    const rawVal = cookieA.slice('deckster_avatar_profiles='.length)
    const [payloadPart, sigPart] = rawVal.split('.')
    const flip = (s) => (s[0] === 'A' ? 'B' : 'A') + s.slice(1)
    const wrongKeySig = crypto
      .createHmac('sha256', 'wrong-secret')
      .update('deckster-avatar-profiles-v1:')
      .update(payloadPart)
      .digest('base64url')
    for (const tok of [`${payloadPart}.${flip(sigPart)}`, `${flip(payloadPart)}.${sigPart}`, `${payloadPart}.${wrongKeySig}`]) {
      const r = await route.GET(getRequest(`deckster_avatar_profiles=${tok}`))
      assert.equal((await r.json()).primary_companion_id, 'felix', 'tampered cookie must fall back to felix')
    }

    // Missing NEXTAUTH_SECRET -> PATCH fails closed 500, GET ignores cookie safely
    setEnv({ NEXTAUTH_SECRET: undefined })
    const noSecretPatch = await route.PATCH(jsonPatchRequest({ primary_companion_id: 'bob' }))
    assert.equal(noSecretPatch.status, 500)
    assert.equal(noSecretPatch.headers.get('set-cookie'), null)
    const noSecretGet = await route.GET(getRequest(cookieA))
    assert.equal((await noSecretGet.json()).primary_companion_id, 'felix')

    // Flag OFF -> route returns byte-identical { companions } without primary_companion_id
    setEnv({ [FN5_FLAG]: undefined })
    const flagOffGet = await route.GET(getRequest(cookieA))
    const flagOffJson = await flagOffGet.json()
    assert.equal('primary_companion_id' in flagOffJson, false, 'route flag-off omits primary_companion_id')
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
    if (saved.NODE_ENV === undefined) delete process.env.NODE_ENV
    delete globalThis.__fn5Session
  }
}

async function assertClientHelperSuite(clientSource = RAW_CLIENT) {
  const C = loadClient(clientSource, BASE_ENV_MINE)
  const calls = []
  const fakeFetch = async (input, init) => {
    calls.push({ input, init })
    const parsed = JSON.parse(init.body)
    return { status: 200, async json() { return { primary_companion_id: parsed.primary_companion_id } } }
  }

  for (const id of ['felix', 'bob', 'maya', PACK_A]) {
    calls.length = 0
    const res = await C.savePrimaryCompanion(fakeFetch, id)
    assert.deepEqual(plain(res), { ok: true, status: 200, primary_companion_id: id })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].input, '/api/avatar/companions')
    assert.equal(calls[0].init.method, 'PATCH')
    assert.equal(calls[0].init.credentials, 'same-origin')
    assert.equal(calls[0].init.cache, 'no-store')
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
    assert.equal(calls[0].init.body, JSON.stringify({ primary_companion_id: id }))
  }

  // Invalid inputs fail closed locally without invoking fetchFn
  calls.length = 0
  for (const bad of ['', 'alice', 'Felix', 'u-short', null, undefined, 123, {}]) {
    const res = await C.savePrimaryCompanion(fakeFetch, bad)
    assert.deepEqual(plain(res), { ok: false, status: 0 })
  }
  assert.equal(calls.length, 0, 'invalid primary ids must not call fetchFn')
  assert.deepEqual(plain(await C.savePrimaryCompanion(null, 'felix')), { ok: false, status: 0 })

  // Server 404 / 400 / 500 / bad JSON / throwing fetch -> never throws
  assert.deepEqual(
    plain(await C.savePrimaryCompanion(async () => ({ status: 404, async json() { return { error: 'Not found' } } }), PACK_B)),
    { ok: false, status: 404 },
  )
  assert.deepEqual(
    plain(await C.savePrimaryCompanion(async () => ({ status: 200, async json() { return { primary_companion_id: 'invalid' } } }), 'felix')),
    { ok: false, status: 200 },
  )
  assert.deepEqual(
    plain(await C.savePrimaryCompanion(async () => { throw new Error('network down') }, 'felix')),
    { ok: false, status: 0 },
  )
}

// =============================================================================================
// RUN CHECKS & MUTANTS
// =============================================================================================

try {
  await check('1.1 pure, import-free, zero console.*, zero DOM/React', () => {
    assert.equal(/^\s*import\b/m.test(RAW_SOURCE), false)
    assert.equal(/\brequire\s*\(/.test(RAW_SOURCE), false)
    assert.equal(/\bconsole\s*\./.test(RAW_SOURCE), false)
    assert.equal(/\b(window|document|localStorage|sessionStorage|React)\b/.test(RAW_SOURCE), false)
    assert.equal(/\bfetch\s*\(/.test(RAW_SOURCE), false)
    const M = loadPrimaryCompanion(RAW_SOURCE, {})
    assert.equal(typeof M.buildCompanionCatalog, 'function')
  })

  await check('1.2 zero references to forbidden companions flag literal anywhere in primary lib', () => {
    assert.equal(RAW_SOURCE.includes(MINE_FLAG), false)
  })

  await check('2.1 strict "true" flag gate (build-time literal & runtime helper)', () => {
    assertFlagSuite(RAW_SOURCE)
  })

  await check('3.1 STOCK_COMPANIONS exact entries and deep freeze', () => {
    const M = loadPrimaryCompanion(RAW_SOURCE, {})
    assert.ok(Object.isFrozen(M.STOCK_COMPANIONS))
    assert.equal(M.STOCK_COMPANIONS.length, 3)
    assert.deepEqual(plain(M.STOCK_COMPANIONS[0]), {
      id: 'felix', displayName: 'Felix', kind: 'stock', packBaseUrl: '/companions/felix',
      presenter_profile: { voice_id: 'andrew', label: 'man' }, voiceLabel: 'Male · clear · mid pace', canAnswerAloud: true,
    })
    assert.deepEqual(plain(M.STOCK_COMPANIONS[1]), {
      id: 'bob', displayName: 'Bob', kind: 'stock', packBaseUrl: '/companions/bob',
      presenter_profile: { voice_id: 'alloy', label: 'man' }, voiceLabel: 'Male · warm · mid pace', canAnswerAloud: true,
    })
    assert.deepEqual(plain(M.STOCK_COMPANIONS[2]), {
      id: 'maya', displayName: 'Maya', kind: 'stock', packBaseUrl: '/companions/maya',
      presenter_profile: { voice_id: 'ava', label: 'woman' }, voiceLabel: 'Female · bright · mid pace', canAnswerAloud: true,
    })
    assert.deepEqual(
      plain(M.STOCK_COMPANIONS.map((s) => [s.id, s.presenter_profile.voice_id])),
      [['felix', 'andrew'], ['bob', 'alloy'], ['maya', 'ava']],
      'stock companions must cover all 3 live voices (felix -> andrew, bob -> alloy, maya -> ava)',
    )
    for (const stock of M.STOCK_COMPANIONS) {
      assert.ok(Object.isFrozen(stock))
      assert.ok(Object.isFrozen(stock.presenter_profile))
    }
  })

  await check('3.2 VOICE_CATALOG_LABELS and canAnswerAloud (AV-G1.7 / AV-G5)', () => {
    const M = loadPrimaryCompanion(RAW_SOURCE, {})
    assert.ok(Object.isFrozen(M.VOICE_CATALOG_LABELS))
    for (const entry of Object.values(M.VOICE_CATALOG_LABELS)) assert.ok(Object.isFrozen(entry))
    assertVoiceCatalogSuite(RAW_SOURCE)
  })

  await check('4.1 resolvePrimaryCompanionId + buildCompanionCatalog core invariants (AV-G5.1..AV-G5.6)', () => {
    assertResolveAndCatalogSuite(RAW_SOURCE)
  })

  await check('4.2 exhaustive state matrix: exact 1 primary at index 0 across all combinations', () => {
    const M = loadPrimaryCompanion(RAW_SOURCE, {})
    const ownedSets = [
      [],
      [makePrivate(PACK_A, 'One')],
      [makePrivate(PACK_A, 'One'), makePrivate(PACK_B, 'Two')],
      [makePrivate(PACK_A, 'One'), makePrivate(PACK_B, 'Two'), makePrivate(PACK_C, 'Three')],
    ]
    const requestedPrimaries = [undefined, null, '', 'felix', 'bob', 'maya', PACK_A, PACK_B, PACK_C, PACK_ERASED, PACK_FOREIGN, 'unknown']
    for (const owned of ownedSets) {
      const ownedIds = owned.map((o) => o.id)
      const validAvailable = new Set(['felix', 'bob', 'maya', ...ownedIds])
      for (const req of requestedPrimaries) {
        const expectedPrimary = typeof req === 'string' && validAvailable.has(req) ? req : 'felix'
        const res = M.buildCompanionCatalog({ ownedPrivate: owned, primaryId: req })
        assertCatalogInvariants(res, expectedPrimary, ownedIds, `owned=${ownedIds.length} req=${String(req)}`)
      }
    }
  })

  await check('4.3 private companion cap (20), displayName cleaning, prototype defense, and profile fallback chain', () => {
    const M = loadPrimaryCompanion(RAW_SOURCE, {})
    const twentyFive = Array.from({ length: 25 }, (_, i) => makePrivate(`u-${String(i).padStart(26, '0')}`, `Companion ${i}`))
    const capped = M.buildCompanionCatalog({ ownedPrivate: twentyFive })
    assert.equal(capped.companions.length, 23)
    assert.equal(capped.companions[0].id, 'felix')

    const name40 = 'A'.repeat(40)
    const name41 = 'B'.repeat(41)
    const cleaned = M.buildCompanionCatalog({
      ownedPrivate: [
        makePrivate(PACK_A, '  Dr.\t\u0007  Ada   Lovelace  '),
        makePrivate(PACK_B, name40),
        makePrivate(PACK_C, name41),
      ],
    })
    const byId = Object.fromEntries(cleaned.companions.map((c) => [c.id, c]))
    assert.equal(byId[PACK_A].displayName, 'Dr. Ada Lovelace')
    assert.equal(byId[PACK_B].displayName, name40)
    assert.equal(byId[PACK_C], undefined)

    const protoEntry = Object.create(makePrivate(PACK_A, 'Inherited'))
    assert.equal(M.buildCompanionCatalog({ ownedPrivate: [protoEntry] }).companions.length, 3)

    const profCat = M.buildCompanionCatalog({
      ownedPrivate: [
        makePrivate(PACK_A, 'Has Own', { presenter_profile: { voice_id: 'ava', label: 'girl' } }),
        makePrivate(PACK_B, 'Uses Default'),
        makePrivate(PACK_C, 'Bad Own Uses Default', { presenter_profile: { voice_id: 'bogus', label: 'man' } }),
      ],
      defaultProfile: { voice_id: 'andrew', label: 'man' },
    })
    const pById = Object.fromEntries(profCat.companions.map((c) => [c.id, c]))
    assert.deepEqual(plain(pById[PACK_A].presenter_profile), { voice_id: 'ava', label: 'girl' })
    assert.deepEqual(plain(pById[PACK_B].presenter_profile), { voice_id: 'andrew', label: 'man' })
    assert.deepEqual(plain(pById[PACK_C].presenter_profile), { voice_id: 'andrew', label: 'man' })

    const fallbackCat = M.buildCompanionCatalog({
      ownedPrivate: [makePrivate(PACK_A, 'No Default')],
      defaultProfile: { voice_id: 'invalid', label: 'invalid' },
    })
    assert.deepEqual(plain(fallbackCat.companions.find((c) => c.id === PACK_A).presenter_profile), { voice_id: 'alloy', label: 'neutral' })

    const catA = M.buildCompanionCatalog({ ownedPrivate: [] })
    catA.companions[0].displayName = 'MUTATED'
    catA.companions[0].presenter_profile.voice_id = 'MUTATED'
    assert.equal(M.STOCK_COMPANIONS[0].displayName, 'Felix')
    assert.equal(M.STOCK_COMPANIONS[0].presenter_profile.voice_id, 'andrew')
  })

  await check('5.1 parseSetPrimaryPayload + canSetPrimaryCompanion (AV-G5.5 / AV-G5.6)', () => {
    assertPayloadAndAuthSuite(RAW_SOURCE)
  })

  await check('6.1 COMP-2 server handleCompanions GET/PATCH, flag-off byte-identity, ownership & fallback', async () => {
    assert.equal(/\bconsole\b/.test(stripComments(RAW_ACCESS)), false, 'access lib zero console.*')
    await assertServerAccessSuite(RAW_ACCESS)
  })

  await check('7.1 COMP-2 route HMAC-SHA256 HttpOnly owner-bound cookie reload persistence & cross-account isolation', async () => {
    assert.equal(/\bconsole\b/.test(stripComments(RAW_ROUTE)), false, 'route zero console.*')
    await assertRouteCookieSuite(RAW_ACCESS, RAW_ROUTE)
  })

  await check('8.1 COMP-2 client savePrimaryCompanion helper & hygiene (exact 2 process.env reads)', async () => {
    const clientCode = stripComments(RAW_CLIENT)
    assert.equal((clientCode.match(/process\.env/g) ?? []).length, 2, 'lib/studio-my-companions.ts must have exact 2 process.env reads')
    assert.equal(/\bconsole\b/.test(clientCode), false, 'client lib zero console.*')
    await assertClientHelperSuite(RAW_CLIENT)
  })

  await check('9.1 CF-S8 COMP-2 strip byte-exact restore to d417a867 and idempotency', async () => {
    const stripSrc = fs.readFileSync(path.join(ROOT, 'scripts/studio-avatar-comp2-strip.mjs'), 'utf8')
    assert.equal(/\bconsole\b/.test(stripComments(stripSrc)), false, 'strip module zero console.*')
    assert.equal(/\b(node:fs|node:child_process|readFileSync|execSync|execFileSync)\b/.test(stripComments(stripSrc)), false, 'strip module zero disk/git reads')

    const { stripLaterChanges, LATER_STRIPS, LATER_ENV_BLOCKS } = await import(
      pathToFileURL(path.join(ROOT, 'scripts/studio-later-changes.mjs')).href
    )
    const { stripAvatarComp2, AVATAR_COMP2_SCOPE_FILES, AVATAR_COMP2_ENV_BLOCK } = await import(
      pathToFileURL(path.join(ROOT, 'scripts/studio-avatar-comp2-strip.mjs')).href
    )
    const peelLaterPeers = (rel, text, baseRegistry) => {
      const at = LATER_STRIPS.indexOf(stripAvatarComp2)
      const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
      return later.reduce((out, fn) => {
        if (fn === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)
        const next = typeof fn === 'function' ? fn(rel, out) : out
        return typeof next === 'string' ? next : out
      }, text)
    }
    const peelLaterEnvBlocks = (text) => {
      const at = LATER_ENV_BLOCKS.indexOf(AVATAR_COMP2_ENV_BLOCK)
      const later = at === -1 ? [] : LATER_ENV_BLOCKS.slice(at + 1).reverse()
      let out = text
      for (const reg of later) {
        const block = String(reg).replace(/^\n+/, '').replace(/\n+$/, '')
        if (!block) continue
        const idx = out.indexOf(block)
        if (idx === -1) continue
        const before = out.slice(0, idx), after = out.slice(idx + block.length)
        if (/^\n*$/.test(after)) out = before.endsWith('\n\n') ? before.slice(0, -1) : before
        else if (after.startsWith('\n\n')) out = before + after.slice(2)
        else out = before + after.slice(1)
      }
      return out
    }

    assert.equal(stripAvatarComp2('unrelated/file.ts', 'untouched'), 'untouched', 'unrelated file untouched')
    assert.ok(AVATAR_COMP2_ENV_BLOCK.endsWith('\n'), 'AVATAR_COMP2_ENV_BLOCK ends with trailing newline')
    for (const expected of [
      'app/api/avatar/companions/route.ts',
      'lib/avatar-primary-companion.ts',
      'lib/server/avatar-pack-access.ts',
      'lib/studio-my-companions.ts',
      'scripts/test-studio-avatar-fn5.mjs',
      'scripts/studio-avatar-comp2-strip.mjs',
      'scripts/studio-later-changes.mjs',
      '.env.example',
    ]) {
      assert.ok(AVATAR_COMP2_SCOPE_FILES.has(expected), `AVATAR_COMP2_SCOPE_FILES includes ${expected}`)
    }

    for (const rel of [
      'app/api/avatar/companions/route.ts',
      'lib/server/avatar-pack-access.ts',
      'lib/studio-my-companions.ts',
    ]) {
      const base = execFileSync('git', ['show', `d417a867:${rel}`], { cwd: ROOT, encoding: 'utf8' })
      const current = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      const peeled = peelLaterPeers(rel, current)
      const once = stripLaterChanges(rel, current)
      const twice = stripLaterChanges(rel, once)
      assert.equal(once, base, `${rel}: stripLaterChanges(current) must equal d417a867 byte-for-byte`)
      assert.equal(twice, once, `${rel}: stripLaterChanges must be idempotent`)
      assert.equal(stripAvatarComp2(rel, peeled), base, `${rel}: stripAvatarComp2(peeled) must equal d417a867`)
      assert.equal(stripAvatarComp2(rel, base), base, `${rel}: stripAvatarComp2 must be idempotent`)
    }

    const envBase = execFileSync('git', ['show', 'd417a867:.env.example'], { cwd: ROOT, encoding: 'utf8' })
    const envCur = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8')
    const envPeeled = peelLaterEnvBlocks(envCur)
    const envOnce = stripLaterChanges('.env.example', envCur)
    const envTwice = stripLaterChanges('.env.example', envOnce)
    assert.equal(envOnce, stripLaterChanges('.env.example', envBase), '.env.example: stripLaterChanges(current) must match stripped d417a867 byte-for-byte')
    assert.equal(envTwice, envOnce, '.env.example: stripLaterChanges must be idempotent')
    assert.equal(envPeeled.endsWith(`\n\n${AVATAR_COMP2_ENV_BLOCK}`), true, '.env.example (peeled of later peers) must end with blank line + AVATAR_COMP2_ENV_BLOCK')
    const envUat = execFileSync('git', ['show', '5b354f9d:.env.example'], { cwd: ROOT, encoding: 'utf8' })
    const envDirect = stripAvatarComp2('.env.example', envPeeled)
    assert.equal(envDirect, envUat, '.env.example: stripAvatarComp2(peeled) must match 5b354f9d byte-for-byte')
    assert.equal(stripAvatarComp2('.env.example', envDirect), envDirect, '.env.example: stripAvatarComp2 must be idempotent')

    const regUat = execFileSync('git', ['show', '5b354f9d:scripts/studio-later-changes.mjs'], { cwd: ROOT, encoding: 'utf8' })
    const regCur = fs.readFileSync(path.join(ROOT, 'scripts/studio-later-changes.mjs'), 'utf8')
    const regPeeled = peelLaterPeers('scripts/studio-later-changes.mjs', regCur, regUat)
    const regDirect = stripAvatarComp2('scripts/studio-later-changes.mjs', regPeeled)
    assert.equal(regDirect, regUat, 'scripts/studio-later-changes.mjs: stripAvatarComp2(peeled) must match 5b354f9d byte-for-byte')
    assert.equal(stripAvatarComp2('scripts/studio-later-changes.mjs', regDirect), regDirect, 'scripts/studio-later-changes.mjs: stripAvatarComp2 must be idempotent')
  })

  // ===========================================================================================
  // MUTANT SUITE (22 targeted contract, server, cookie, and client mutants)
  // ===========================================================================================

  await mutant('M01_flag_shell_gate_bypass', () => {
    const m = swapOnce(RAW_SOURCE, "target.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&\n    target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'", "true &&\n    target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'")
    assertFlagSuite(m)
  })

  await mutant('M02_flag_loose_truthiness', () => {
    const m = swapOnce(RAW_SOURCE, "target[AVATAR_PRIMARY_COMPANION_FLAG] === 'true'", "target[AVATAR_PRIMARY_COMPANION_FLAG] !== 'false'")
    assertFlagSuite(m)
  })

  await mutant('M03_build_time_flag_bypass', () => {
    const m = swapOnce(RAW_SOURCE, "process.env.NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED === 'true'", "process.env.NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED !== 'false'")
    assertFlagSuite(m)
  })

  await mutant('M04_default_primary_not_felix', () => {
    const m = swapOnce(RAW_SOURCE, "export const DEFAULT_PRIMARY_COMPANION_ID: StockCompanionId = 'felix'", "export const DEFAULT_PRIMARY_COMPANION_ID: StockCompanionId = 'bob'")
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M05_resolve_accepts_unavailable_primary', () => {
    const m = swapOnce(RAW_SOURCE, 'requestedPrimaryId.length > 0 &&\n    validIds.includes(requestedPrimaryId)', 'requestedPrimaryId.length > 0')
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M06_primary_not_index_zero', () => {
    const m = swapOnce(
      RAW_SOURCE,
      '  const companions: CatalogCompanion[] = [\n    { ...primaryEntry, isPrimary: true },\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n  ]',
      '  const companions: CatalogCompanion[] = [\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n    { ...primaryEntry, isPrimary: true },\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n  ]',
    )
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M07_two_primaries_marked', () => {
    const m = swapOnce(RAW_SOURCE, '...remainingStock.map((c) => ({ ...c, isPrimary: false })),', '...remainingStock.map((c) => ({ ...c, isPrimary: true })),')
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M08_zero_primaries_marked', () => {
    const m = swapOnce(RAW_SOURCE, '{ ...primaryEntry, isPrimary: true },', '{ ...primaryEntry, isPrimary: false },')
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M09_private_base_url_validation_removed', () => {
    const m = swapOnce(RAW_SOURCE, 'if (item.packBaseUrl !== expectedBaseUrl) continue', 'if (false && item.packBaseUrl !== expectedBaseUrl) continue')
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M10_private_dedup_removed', () => {
    const m = swapOnce(RAW_SOURCE, 'if (!isUserPackId(id) || seenPrivateIds.has(id)) continue', 'if (!isUserPackId(id)) continue')
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M11_parse_payload_accepts_arbitrary_string', () => {
    const m = swapOnce(RAW_SOURCE, 'if (!isValidCompanionId(id)) return null', "if (typeof id !== 'string') return null")
    assertPayloadAndAuthSuite(m)
  })

  await mutant('M12_can_set_primary_allows_foreign_private_pack', () => {
    const m = swapOnce(RAW_SOURCE, 'return ownedPrivateIds.includes(candidateId)', 'return true')
    assertPayloadAndAuthSuite(m)
  })

  await mutant('M13_narration_only_voice_marked_can_answer_aloud', () => {
    const m = swapOnce(
      RAW_SOURCE,
      "    heart: Object.freeze({\n      voiceId: 'heart',\n      voiceLabel: 'Female · calm · narration only',\n      canAnswerAloud: false,\n      firstAudioSeconds: 4.66,\n    }),",
      "    heart: Object.freeze({\n      voiceId: 'heart',\n      voiceLabel: 'Female · calm · narration only',\n      canAnswerAloud: true,\n      firstAudioSeconds: 4.66,\n    }),",
    )
    assertVoiceCatalogSuite(m)
  })

  await mutant('M14_stock_ordered_before_private_after_primary', () => {
    const m = swapOnce(
      RAW_SOURCE,
      '  const companions: CatalogCompanion[] = [\n    { ...primaryEntry, isPrimary: true },\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n  ]',
      '  const companions: CatalogCompanion[] = [\n    { ...primaryEntry, isPrimary: true },\n    ...remainingStock.map((c) => ({ ...c, isPrimary: false })),\n    ...remainingPrivate.map((c) => ({ ...c, isPrimary: false })),\n  ]',
    )
    assertResolveAndCatalogSuite(m)
  })

  await mutant('M15_access_primary_flag_always_on', async () => {
    const m = swapOnce(RAW_ACCESS, "const primaryOn = deps.env[PRIMARY_COMPANION_FLAG] === 'true'", 'const primaryOn = true')
    await assertServerAccessSuite(m)
  })

  await mutant('M16_access_primary_get_no_live_ownership_check', async () => {
    const m = swapOnce(
      RAW_ACCESS,
      'if (typeof storedPrimary === \'string\' && PACK_ID_PATTERN.test(storedPrimary) && ownedLive.some(entry => entry.id === storedPrimary)) {',
      'if (typeof storedPrimary === \'string\' && PACK_ID_PATTERN.test(storedPrimary)) {',
    )
    await assertServerAccessSuite(m)
  })

  await mutant('M17_access_primary_patch_skips_ownership', async () => {
    const m = swapOnce(
      RAW_ACCESS,
      'if (!ownedPrimary || ownedPrimary.erased || ownedPrimary.owner.userId !== userId) return refuse()',
      'if (!ownedPrimary || ownedPrimary.erased) return refuse()',
    )
    await assertServerAccessSuite(m)
  })

  await mutant('M18_access_primary_patch_skips_erased', async () => {
    const m = swapOnce(
      RAW_ACCESS,
      'if (!ownedPrimary || ownedPrimary.erased || ownedPrimary.owner.userId !== userId) return refuse()',
      'if (!ownedPrimary || ownedPrimary.owner.userId !== userId) return refuse()',
    )
    await assertServerAccessSuite(m)
  })

  await mutant('M19_access_primary_patch_drops_existing_profiles', async () => {
    const m = swapOnce(
      RAW_ACCESS,
      '? { default_profile: stored.default_profile, by_pack: { ...stored.by_pack }, primary_companion_id: candidate }',
      '? { default_profile: stored.default_profile, by_pack: {}, primary_companion_id: candidate }',
    )
    await assertServerAccessSuite(m)
  })

  await mutant('M20_access_fn1_patch_drops_primary', async () => {
    const m = swapOnce(
      RAW_ACCESS,
      'const nextState: StoredPresenterProfiles = stored.default_profile ? { default_profile: stored.default_profile, by_pack: nextByPack } : { by_pack: nextByPack }\n    if (stored.primary_companion_id) nextState.primary_companion_id = stored.primary_companion_id',
      'const nextState: StoredPresenterProfiles = stored.default_profile ? { default_profile: stored.default_profile, by_pack: nextByPack } : { by_pack: nextByPack }',
    )
    await assertServerAccessSuite(m)
  })

  await mutant('M21_route_cookie_omits_primary', async () => {
    const m = swapOnce(
      RAW_ROUTE,
      'if (clean.primary_companion_id) payload.c = clean.primary_companion_id',
      '',
    )
    await assertRouteCookieSuite(RAW_ACCESS, m)
  })

  await mutant('M22_client_save_primary_drops_credentials', async () => {
    const m = swapOnce(
      RAW_CLIENT,
      "    const response = await fetchFn(COMPANIONS_ROUTE, {\n      method: 'PATCH',\n      credentials: 'same-origin',\n      cache: 'no-store',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify({ primary_companion_id: primaryCompanionId }),\n    })",
      "    const response = await fetchFn(COMPANIONS_ROUTE, {\n      method: 'PATCH',\n      cache: 'no-store',\n      headers: { 'Content-Type': 'application/json' },\n      body: JSON.stringify({ primary_companion_id: primaryCompanionId }),\n    })",
    )
    await assertClientHelperSuite(m)
  })
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true })
}

console.log(
  `\nF-N5 SUMMARY: ${checksPassed} checks passed, ${checksFailed.length} failed | ${mutantsCaught} mutants caught, ${mutantsMissed.length} missed`,
)
if (checksFailed.length > 0 || mutantsMissed.length > 0) {
  process.exit(1)
}
