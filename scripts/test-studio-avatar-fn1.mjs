// F-N1 (CA2-228): Proof of presenter profile on the companion record.
// Tests all four source files offline (no network, no paid call) + mutant suite:
//   A. lib/avatar-presenter-profile.ts (pure, import-free, zero console.*, zero face/image/name inference)
//   B. lib/server/avatar-pack-access.ts (flag-off 404/byte-identity, registry baseline, priority order, PATCH ownership & validation)
//   C. app/api/avatar/companions/route.ts (real HMAC-SHA256 HttpOnly owner-bound cookie store, reload persistence, replay & tamper rejection)
//   D. lib/studio-my-companions.ts (presenter_profile parsing without undefined keys, saveCompanionPresenterProfile helper)
//   E. Mutants across all four files (every single edit must fail an assertion).
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-fn1-'))
const plain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

let checks = 0
const ok = (c, m) => { checks++; assert.ok(c, m) }
const eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m) }

globalThis.fetch = () => { throw new Error('network is not allowed in this proof') }

const PROFILE_REL = 'lib/avatar-presenter-profile.ts'
const ACCESS_REL = 'lib/server/avatar-pack-access.ts'
const ROUTE_REL = 'app/api/avatar/companions/route.ts'
const CLIENT_REL = 'lib/studio-my-companions.ts'

const SRC = {
  profile: read(PROFILE_REL),
  access: read(ACCESS_REL),
  route: read(ROUTE_REL),
  client: read(CLIENT_REL),
}

const SHELL = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
const MINE = 'NEXT_PUBLIC_STUDIO_MY_COMPANIONS'
const FN1 = 'NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED'

const ID = c => 'u-' + c.repeat(26)
const PACK_A = ID('a') // registry baseline: man / andrew
const PACK_A2 = ID('c') // no registry baseline (falls back to owner default -> neutral)
const PACK_B = ID('b') // owned by USER_B
const PACK_E = ID('e') // erased pack owned by USER_A
const PACK_X = ID('x') // unknown pack
const USER_A = 'user-a'
const USER_B = 'user-b'
const USER_C = 'user-c'
const BASE = id => `/api/avatar/pack/${id}`
const NOT_FOUND = JSON.stringify([404, [['cache-control', 'private, no-store'], ['content-type', 'application/json']], '{"error":"Not found"}'])
const TEST_SIGN_KEY = 'fn1-test-signing-key-not-real-0001'

const REGISTRY = JSON.stringify([
  { id: PACK_A, displayName: 'PK', owner: { userId: USER_A }, presenter_profile: { label: 'man', voice_id: 'andrew' } },
  { id: PACK_A2, displayName: 'Second', owner: { userId: USER_A } },
  { id: PACK_B, displayName: 'Other', owner: { userId: USER_B }, presenter_profile: { label: 'woman', voice_id: 'ava' } },
  { id: PACK_E, displayName: 'Gone', owner: { userId: USER_A }, erased: true },
])

const ENV_OFF = { [SHELL]: 'true', [MINE]: 'true', AVATAR_COMPANIONS_REGISTRY: REGISTRY }
const ENV_ON = { ...ENV_OFF, [FN1]: 'true' }

const sig = async res => JSON.stringify([res.status, [...res.headers].sort((a, b) => (a[0] < b[0] ? -1 : 1)), await res.text()])
const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

let modCount = 0
function compileCjs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, isolatedModules: true },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw new Error(`${fileName}: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  return out.outputText
}

function loadBare(source, fileName, env = {}) {
  const mod = { exports: {} }
  vm.runInNewContext(compileCjs(source, fileName), { module: mod, exports: mod.exports, process: { env: { ...env } } }, { filename: fileName })
  return mod.exports
}

async function loadEsm(source, replace = {}) {
  const out = ts.transpileModule(source, {
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw new Error(`ESM transpile error: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  let js = out.outputText
  for (const [from, to] of Object.entries(replace)) {
    js = js.split(`'${from}'`).join(`'${to}'`).split(`"${from}"`).join(`"${to}"`)
  }
  const file = path.join(tmp, `m${modCount++}.mjs`)
  fs.writeFileSync(file, js)
  const url = pathToFileURL(file).href
  return { m: await import(url), url }
}

function stubFile(name, body) {
  const file = path.join(tmp, `${modCount++}-${name}`)
  fs.writeFileSync(file, body)
  return pathToFileURL(file).href
}

function makeMemoryStore() {
  const byUser = new Map()
  return {
    byUser,
    reads: [],
    writes: [],
    async read(userId) {
      this.reads.push(userId)
      return byUser.has(userId) ? plain(byUser.get(userId)) : null
    },
    async write(userId, state) {
      this.writes.push({ userId, state: plain(state) })
      byUser.set(userId, plain(state))
      return null
    },
  }
}

function extractCookiePair(setCookieHeader) {
  if (typeof setCookieHeader !== 'string') return ''
  return setCookieHeader.split(';')[0].trim()
}

// ============================================================================
// A. lib/avatar-presenter-profile.ts
// ============================================================================
function sectionA(src) {
  const P = loadBare(src.profile, PROFILE_REL, { [SHELL]: 'true', [MINE]: 'true', [FN1]: 'true' })
  eq(P.AVATAR_PRESENTER_PROFILE_FLAG, FN1, 'A flag constant')
  eq(P.AVATAR_PRESENTER_PROFILE_ENABLED, true, 'A build-time flag on when all 3 are "true"')
  const spellings = [undefined, '', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true ', 'true']
  for (const val of spellings) {
    const on = val === 'true'
    const envFlag = val === undefined ? {} : { [FN1]: val }
    eq(P.avatarPresenterProfileOn({ [SHELL]: 'true', [MINE]: 'true', ...envFlag }), on, `A flag ${JSON.stringify(val)}`)
    eq(loadBare(src.profile, PROFILE_REL, { [SHELL]: 'true', [MINE]: 'true', ...envFlag }).AVATAR_PRESENTER_PROFILE_ENABLED, on, `A build-time flag ${JSON.stringify(val)}`)
    eq(P.avatarPresenterProfileOn({ [SHELL]: val ?? '', [MINE]: 'true', [FN1]: 'true' }), on, `A shell ${JSON.stringify(val)}`)
  }
  eq(P.avatarPresenterProfileOn({}), false, 'A default off')
  eq(loadBare(src.profile, PROFILE_REL, {}).AVATAR_PRESENTER_PROFILE_ENABLED, false, 'A build-time default off')

  eq(plain(P.PRESENTER_PROFILE_LABELS), ['man', 'woman', 'boy', 'girl', 'neutral'], 'A labels')
  eq(plain(P.PRESENTER_STOCK_VOICES), ['andrew', 'ava', 'alloy'], 'A stock voices')
  eq(plain(P.DEFAULT_PRESENTER_PROFILE), { voice_id: 'alloy', label: 'neutral' }, 'A neutral fallback')

  eq(P.defaultVoiceForLabel('man'), 'andrew', 'A man -> andrew')
  eq(P.defaultVoiceForLabel('boy'), 'andrew', 'A boy -> andrew')
  eq(P.defaultVoiceForLabel('woman'), 'ava', 'A woman -> ava')
  eq(P.defaultVoiceForLabel('girl'), 'ava', 'A girl -> ava')
  eq(P.defaultVoiceForLabel('neutral'), 'alloy', 'A neutral -> alloy')

  // parsePresenterProfile valid cases
  for (const [label, voice] of [['man', 'andrew'], ['boy', 'andrew'], ['woman', 'ava'], ['girl', 'ava'], ['neutral', 'alloy']]) {
    eq(plain(P.parsePresenterProfile({ label })), { voice_id: voice, label }, `A parse label-only ${label}`)
    eq(plain(P.parsePresenterProfile({ label, voice_id: undefined })), { voice_id: voice, label }, `A parse undefined voice ${label}`)
  }
  // Cross-pairings allowed (user may pair any valid label with any valid stock voice)
  eq(plain(P.parsePresenterProfile({ label: 'man', voice_id: 'ava' })), { voice_id: 'ava', label: 'man' }, 'A cross-pair man/ava')
  eq(plain(P.parsePresenterProfile({ label: 'woman', voice_id: 'andrew' })), { voice_id: 'andrew', label: 'woman' }, 'A cross-pair woman/andrew')
  eq(plain(P.parsePresenterProfile({ label: 'neutral', voice_id: 'andrew' })), { voice_id: 'andrew', label: 'neutral' }, 'A cross-pair neutral/andrew')
  const stripped = plain(P.parsePresenterProfile({ label: 'man', voice_id: 'andrew', extra: 'drop', owner: 'user-a' }))
  eq(Object.keys(stripped).sort(), ['label', 'voice_id'], 'A extra keys stripped')

  // parsePresenterProfile hostile / invalid inputs
  const badProfiles = [
    null, undefined, '', 'man', 5, true, [], ['man'], {},
    { voice_id: 'andrew' }, // missing label
    { label: 'male' }, { label: 'female' }, { label: 'MAN' }, { label: ' man' }, { label: '' }, { label: null }, { label: 1 },
    { label: 'man', voice_id: '' }, { label: 'man', voice_id: 'ANDREW' }, { label: 'man', voice_id: 'en-US-AndrewNeural' },
    { label: 'man', voice_id: 'custom' }, { label: 'man', voice_id: null }, { label: 'man', voice_id: 7 },
    Object.create({ label: 'man' }),
    Object.assign(Object.create({ voice_id: 'ava' }), { label: 'man' }), // inherited voice_id must NOT be used -> fills default 'andrew'
  ]
  for (const bad of badProfiles.slice(0, -1)) {
    eq(P.parsePresenterProfile(bad), null, `A reject invalid profile ${JSON.stringify(bad)}`)
  }
  eq(plain(P.parsePresenterProfile(badProfiles[badProfiles.length - 1])), { voice_id: 'andrew', label: 'man' }, 'A inherited voice_id ignored')

  // resolvePresenterProfile
  eq(plain(P.resolvePresenterProfile(null, undefined)), { voice_id: 'alloy', label: 'neutral' }, 'A resolve fallback')
  eq(plain(P.resolvePresenterProfile(null, { label: 'man', voice_id: 'andrew' }, { label: 'woman', voice_id: 'ava' })), { voice_id: 'andrew', label: 'man' }, 'A resolve first valid')

  // Hygiene: import-free, zero console, zero face/image/pixel/name inference
  const cleaned = stripComments(src.profile)
  ok(!/^\s*import\s|^\s*export\s+.*\s+from\s|require\(/.test(cleaned), 'A import-free')
  ok(!/\bconsole\b/.test(cleaned), 'A zero console')
  ok(!/\b(?:canvas|ImageData|getImageData|face|vision|detectGender|inferGender|guessVoice|portrait|pixel|displayName)\b/i.test(cleaned), 'A zero face/image/pixel/name inference')
}

// ============================================================================
// B. lib/server/avatar-pack-access.ts
// ============================================================================
async function sectionB(access, src) {
  const X = access
  // Import-free check via bare VM
  loadBare(src.access, ACCESS_REL, {})
  const cleaned = stripComments(src.access)
  ok(!/^\s*import\s|^\s*export\s+.*\s+from\s|\bconsole\b/.test(cleaned), 'B access import-free and zero console')

  // Registry parsing with presenter_profile
  const reg = X.parseRegistry([
    { id: PACK_A, displayName: 'PK', owner: { userId: USER_A }, presenter_profile: { label: 'man' } },
    { id: PACK_A2, displayName: 'BadProfileKept', owner: { userId: USER_A }, presenter_profile: { label: 'robot', voice_id: 'laser' } },
    { id: PACK_B, displayName: 'NoProfile', owner: { userId: USER_B } },
  ])
  eq(reg.length, 3, 'B registry: bad optional presenter_profile does not drop valid entry')
  eq(reg[0].presenter_profile, { voice_id: 'andrew', label: 'man' }, 'B registry: valid label-only profile fills voice_id')
  ok(!('presenter_profile' in reg[1]), 'B registry: bad optional presenter_profile ignored without key')
  ok(!('presenter_profile' in reg[2]), 'B registry: absent presenter_profile leaves no undefined key')

  // Flag OFF: GET is baseline 3-field shape, PATCH is exact 404, store never called
  for (const env of [
    ENV_OFF,
    { ...ENV_OFF, [FN1]: 'false' },
    { ...ENV_OFF, [FN1]: 'TRUE' },
    { ...ENV_OFF, [FN1]: '1' },
    { ...ENV_ON, [MINE]: 'false' },
    { ...ENV_ON, [SHELL]: 'false' },
  ]) {
    const store = makeMemoryStore()
    const getRes = await X.handleCompanions(new Request('http://studio.test/api/avatar/companions'), {
      env,
      userId: async () => USER_A,
      profileStore: store,
    })
    if (env[SHELL] === 'true' && env[MINE] === 'true') {
      eq(getRes.status, 200, 'B flag-off GET stays 200 when MY_COMPANIONS is on')
      const body = await getRes.json()
      eq(body, {
        companions: [
          { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A) },
          { id: PACK_A2, displayName: 'Second', packBaseUrl: BASE(PACK_A2) },
        ],
      }, 'B flag-off GET returns exact baseline shape without presenter_profile')
    } else {
      eq(await sig(getRes), NOT_FOUND, 'B base flag off GET -> exact 404')
    }
    const patchRes = await X.handleCompanions(
      new Request('http://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: PACK_A, presenter_profile: { label: 'woman' } }),
      }),
      { env, userId: async () => USER_A, profileStore: store },
    )
    eq(await sig(patchRes), NOT_FOUND, `B flag-off PATCH (${env[FN1] ?? 'unset'}) -> exact 404`)
    eq([store.reads.length, store.writes.length], [0, 0], 'B flag-off never touches profileStore')
  }

  // Flag ON: resolution priority order + persistence
  const store = makeMemoryStore()
  const getAs = (uid, env = ENV_ON) =>
    X.handleCompanions(new Request('http://studio.test/api/avatar/companions'), { env, userId: async () => uid, profileStore: store })
  const patchAs = (uid, payload, env = ENV_ON, rawText) =>
    X.handleCompanions(
      new Request('http://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: rawText !== undefined ? rawText : JSON.stringify(payload),
      }),
      { env, userId: async () => uid, profileStore: store },
    )

  // Step 1: initial GET — PACK_A gets registry baseline (man/andrew), PACK_A2 gets neutral fallback (neutral/alloy)
  const r1 = await getAs(USER_A)
  eq([r1.status, r1.headers.get('cache-control')], [200, 'private, no-store'], 'B GET headers')
  const j1 = await r1.json()
  eq(j1, {
    companions: [
      { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'andrew', label: 'man' } },
      { id: PACK_A2, displayName: 'Second', packBaseUrl: BASE(PACK_A2), presenter_profile: { voice_id: 'alloy', label: 'neutral' } },
    ],
    default_presenter_profile: { voice_id: 'alloy', label: 'neutral' },
  }, 'B initial GET: registry baseline + neutral fallback')
  ok(!/owner|userId|user-a|user-b|erased|Gone|Other/.test(JSON.stringify(j1)), 'B GET never leaks owner or other users')

  // Step 2: PATCH owner default -> applies to PACK_A2 (no override/no registry baseline), does NOT override PACK_A registry baseline
  const pDef = await patchAs(USER_A, { default_presenter_profile: { label: 'woman' } })
  eq([pDef.status, pDef.headers.get('cache-control')], [200, 'private, no-store'], 'B PATCH default 200')
  eq(await pDef.json(), { default_presenter_profile: { voice_id: 'ava', label: 'woman' } }, 'B PATCH default response')

  const r2 = await getAs(USER_A)
  eq(await r2.json(), {
    companions: [
      { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'andrew', label: 'man' } },
      { id: PACK_A2, displayName: 'Second', packBaseUrl: BASE(PACK_A2), presenter_profile: { voice_id: 'ava', label: 'woman' } },
    ],
    default_presenter_profile: { voice_id: 'ava', label: 'woman' },
  }, 'B priority: registry baseline beats owner default; owner default beats neutral fallback')

  // Step 3: PATCH companion override on PACK_A -> beats registry baseline and survives reload
  const pPack = await patchAs(USER_A, { id: PACK_A, presenter_profile: { label: 'girl', voice_id: 'ava' } })
  eq(pPack.status, 200, 'B PATCH companion override 200')
  eq(await pPack.json(), {
    companion: { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'ava', label: 'girl' } },
    presenter_profile: { voice_id: 'ava', label: 'girl' },
    default_presenter_profile: { voice_id: 'ava', label: 'woman' },
  }, 'B PATCH companion override response')

  const r3 = await getAs(USER_A)
  eq(await r3.json(), {
    companions: [
      { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'ava', label: 'girl' } },
      { id: PACK_A2, displayName: 'Second', packBaseUrl: BASE(PACK_A2), presenter_profile: { voice_id: 'ava', label: 'woman' } },
    ],
    default_presenter_profile: { voice_id: 'ava', label: 'woman' },
  }, 'B priority: owner override beats registry baseline across reload')

  // Cross-account isolation
  const bGet = await getAs(USER_C)
  eq(await bGet.json(), { companions: [], default_presenter_profile: { voice_id: 'alloy', label: 'neutral' } }, 'B non-owner C sees 0 private companions')
  const writesBefore = store.writes.length
  for (const [label, uid, id] of [
    ['Account B patching Account A pack', USER_B, PACK_A],
    ['Account C patching Account A pack', USER_C, PACK_A],
    ['Account A patching Account B pack', USER_A, PACK_B],
    ['Account A patching erased pack', USER_A, PACK_E],
    ['Account A patching unknown pack', USER_A, PACK_X],
    ['Account A patching cast name', USER_A, 'felix'],
    ['Account A patching traversal id', USER_A, '../maya'],
  ]) {
    const res = await patchAs(uid, { id, presenter_profile: { label: 'man' } })
    eq(await sig(res), NOT_FOUND, `B PATCH refused (${label}) -> exact 404`)
  }
  eq(store.writes.length, writesBefore, 'B refused PATCHes never write to store')

  // Defense-in-depth: malformed pack id on PATCH refuses before reading AVATAR_COMPANIONS_REGISTRY
  const watchedReads = []
  const watchedEnv = new Proxy({ ...ENV_ON }, { get: (t, k) => { watchedReads.push(String(k)); return t[k] } })
  const badIdRes = await X.handleCompanions(
    new Request('http://studio.test/api/avatar/companions', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: '../maya', presenter_profile: { label: 'man' } }),
    }),
    { env: watchedEnv, userId: async () => USER_A, profileStore: store },
  )
  eq(await sig(badIdRes), NOT_FOUND, 'B malformed id on PATCH -> exact 404')
  ok(!watchedReads.includes('AVATAR_COMPANIONS_REGISTRY'), 'B malformed id refuses before reading registry')

  // Signed-out GET and PATCH -> exact 404
  for (const who of [async () => null, async () => '', async () => { throw new Error('down') }]) {
    const g = await X.handleCompanions(new Request('http://studio.test/api/avatar/companions'), { env: ENV_ON, userId: who, profileStore: store })
    const p = await X.handleCompanions(
      new Request('http://studio.test/api/avatar/companions', { method: 'PATCH', body: JSON.stringify({ default_presenter_profile: { label: 'man' } }) }),
      { env: ENV_ON, userId: who, profileStore: store },
    )
    eq([await sig(g), await sig(p)], [NOT_FOUND, NOT_FOUND], 'B signed-out GET/PATCH -> exact 404')
  }

  // Invalid PATCH payloads -> 400
  const badBodies = [
    ['empty body', ''],
    ['invalid JSON', '{not json'],
    ['array body', '[]'],
    ['empty object', '{}'],
    ['oversized body', JSON.stringify({ default_presenter_profile: { label: 'man', pad: 'x'.repeat(5000) } })],
    ['missing presenter_profile', JSON.stringify({ id: PACK_A })],
    ['missing id', JSON.stringify({ presenter_profile: { label: 'man' } })],
    ['both id and default', JSON.stringify({ id: PACK_A, presenter_profile: { label: 'man' }, default_presenter_profile: { label: 'woman' } })],
    ['bad label in companion patch', JSON.stringify({ id: PACK_A, presenter_profile: { label: 'robot' } })],
    ['bad voice in companion patch', JSON.stringify({ id: PACK_A, presenter_profile: { label: 'man', voice_id: 'unknown' } })],
    ['bad label in default patch', JSON.stringify({ default_presenter_profile: { label: 'robot' } })],
    ['bad voice in default patch', JSON.stringify({ default_presenter_profile: { label: 'woman', voice_id: 'bad' } })],
  ]
  for (const [label, rawText] of badBodies) {
    const res = await patchAs(USER_A, null, ENV_ON, rawText)
    eq([res.status, res.headers.get('cache-control'), await res.json()], [400, 'private, no-store', { error: 'Invalid presenter profile' }], `B invalid PATCH (${label}) -> 400`)
  }

  // Disallowed HTTP methods -> exact 404; HEAD -> 200
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    const res = await X.handleCompanions(new Request('http://studio.test/api/avatar/companions', { method }), { env: ENV_ON, userId: async () => USER_A, profileStore: store })
    eq(await sig(res), NOT_FOUND, `B ${method} -> exact 404`)
  }
  const headRes = await X.handleCompanions(new Request('http://studio.test/api/avatar/companions', { method: 'HEAD' }), { env: ENV_ON, userId: async () => USER_A, profileStore: store })
  eq([headRes.status, headRes.headers.get('cache-control')], [200, 'private, no-store'], 'B HEAD -> 200')

  // Store failure handling: read failure falls back safely; write failure returns 500
  const failingStore = {
    async read() { throw new Error('corrupt') },
    async write() { throw new Error('disk full') },
  }
  const getFallback = await X.handleCompanions(new Request('http://studio.test/api/avatar/companions'), { env: ENV_ON, userId: async () => USER_A, profileStore: failingStore })
  eq(getFallback.status, 200, 'B read failure falls back cleanly')
  const patchFail = await X.handleCompanions(
    new Request('http://studio.test/api/avatar/companions', { method: 'PATCH', body: JSON.stringify({ default_presenter_profile: { label: 'man' } }) }),
    { env: ENV_ON, userId: async () => USER_A, profileStore: failingStore },
  )
  eq([patchFail.status, patchFail.headers.get('cache-control')], [500, 'private, no-store'], 'B write failure returns 500')
}

// ============================================================================
// C. app/api/avatar/companions/route.ts (real HMAC-SHA256 HttpOnly cookie store)
// ============================================================================
async function sectionC(src, accessUrl) {
  const saved = { ...process.env }
  const g = globalThis
  const setEnv = extra => {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
    for (const k of [SHELL, MINE, FN1, 'AVATAR_COMPANIONS_REGISTRY', 'NEXTAUTH_SECRET']) delete process.env[k]
    Object.assign(process.env, { ...ENV_ON, NODE_ENV: 'test', NEXTAUTH_SECRET: TEST_SIGN_KEY, ...extra })
    for (const [k, v] of Object.entries(extra)) if (v === undefined) delete process.env[k]
  }

  try {
    const nextAuth = stubFile('next-auth.mjs', 'export async function getServerSession() { return globalThis.__fn1Session ?? null }')
    const authOptions = stubFile('auth-options.mjs', 'export const authOptions = {}')
    const spawnProxy = stubFile('avatar-spawn-proxy.mjs', 'export async function listGeneratedSpawnPacks() { return null }')
    const { m: route } = await loadEsm(src.route, {
      'next-auth': nextAuth,
      '@/lib/auth-options': authOptions,
      '@/lib/server/avatar-pack-access': accessUrl,
      '@/lib/server/avatar-spawn-proxy': spawnProxy,
    })

    // Flag OFF: PATCH -> exact 404, GET -> baseline with no Set-Cookie
    setEnv({ [FN1]: undefined })
    g.__fn1Session = { user: { id: USER_A } }
    const offPatch = await route.PATCH(new Request('http://studio.test/api/avatar/companions', { method: 'PATCH', body: JSON.stringify({ default_presenter_profile: { label: 'man' } }) }))
    eq(await sig(offPatch), NOT_FOUND, 'C route flag-off PATCH -> exact 404')
    const offGet = await route.GET(new Request('http://studio.test/api/avatar/companions'))
    eq([offGet.status, offGet.headers.get('set-cookie')], [200, null], 'C route flag-off GET has no Set-Cookie')
    eq((await offGet.json()).default_presenter_profile, undefined, 'C route flag-off GET has no default_presenter_profile')

    // Flag ON: PATCH emits signed HttpOnly cookie; reload GET reads it back
    setEnv({})
    g.__fn1Session = { user: { id: USER_A } }
    const p1 = await route.PATCH(
      new Request('http://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ default_presenter_profile: { label: 'woman' } }),
      }),
    )
    eq(p1.status, 200, 'C PATCH default 200')
    const sc1 = p1.headers.get('set-cookie') ?? ''
    ok(sc1.startsWith('deckster_avatar_profiles='), 'C cookie name deckster_avatar_profiles')
    ok(sc1.includes('; HttpOnly'), 'C cookie is HttpOnly')
    ok(sc1.includes('; SameSite=Lax'), 'C cookie is SameSite=Lax')
    ok(sc1.includes('; Path=/api/avatar'), 'C cookie Path=/api/avatar')
    ok(sc1.includes('; Max-Age=31536000'), 'C cookie Max-Age=31536000')
    ok(!sc1.includes('; Secure'), 'C cookie omits Secure on local http in non-prod')

    // Secure attribute added on https:// or NODE_ENV=production
    const pHttps = await route.PATCH(
      new Request('https://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: extractCookiePair(sc1) },
        body: JSON.stringify({ id: PACK_A, presenter_profile: { label: 'neutral', voice_id: 'alloy' } }),
      }),
    )
    eq(pHttps.status, 200, 'C PATCH pack override 200')
    const sc2 = pHttps.headers.get('set-cookie') ?? ''
    ok(sc2.includes('; Secure'), 'C cookie has Secure on https:// URL')

    setEnv({ NODE_ENV: 'production' })
    const pProd = await route.PATCH(
      new Request('http://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: extractCookiePair(sc2) },
        body: JSON.stringify({ id: PACK_A, presenter_profile: { label: 'boy' } }),
      }),
    )
    const scProd = pProd.headers.get('set-cookie') ?? ''
    ok(scProd.includes('; Secure'), 'C cookie has Secure when NODE_ENV=production')
    setEnv({})

    // Reload persistence: GET with scProd cookie sees BOTH default (woman/ava) AND PACK_A override (boy/andrew)
    const cookieA = extractCookiePair(scProd)
    const reloadA = await route.GET(new Request('http://studio.test/api/avatar/companions', { headers: { Cookie: `other=1; ${cookieA}; theme=dark` } }))
    eq(await reloadA.json(), {
      companions: [
        { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'andrew', label: 'boy' } },
        { id: PACK_A2, displayName: 'Second', packBaseUrl: BASE(PACK_A2), presenter_profile: { voice_id: 'ava', label: 'woman' } },
      ],
      default_presenter_profile: { voice_id: 'ava', label: 'woman' },
    }, 'C reload GET preserves both owner default and companion override from signed cookie')

    // Cross-account cookie replay: Account B sending Account A's valid signed cookie MUST NOT read Account A's profiles!
    g.__fn1Session = { user: { id: USER_B } }
    const replayB = await route.GET(new Request('http://studio.test/api/avatar/companions', { headers: { Cookie: cookieA } }))
    eq(await replayB.json(), {
      companions: [
        { id: PACK_B, displayName: 'Other', packBaseUrl: BASE(PACK_B), presenter_profile: { voice_id: 'ava', label: 'woman' } },
      ],
      default_presenter_profile: { voice_id: 'alloy', label: 'neutral' },
    }, 'C cross-account cookie replay rejected for USER_B (sees own baseline and neutral default, never USER_A data)')

    g.__fn1Session = { user: { id: USER_C } }
    const replayC = await route.GET(new Request('http://studio.test/api/avatar/companions', { headers: { Cookie: cookieA } }))
    eq(await replayC.json(), {
      companions: [],
      default_presenter_profile: { voice_id: 'alloy', label: 'neutral' },
    }, 'C cross-account cookie replay rejected for USER_C')

    // Account B PATCH with Account A's pack id -> exact 404, no Set-Cookie
    g.__fn1Session = { user: { id: USER_B } }
    const crossPatch = await route.PATCH(
      new Request('http://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ id: PACK_A, presenter_profile: { label: 'man' } }),
      }),
    )
    eq([await sig(crossPatch), crossPatch.headers.get('set-cookie')], [NOT_FOUND, null], 'C cross-account PATCH -> exact 404, no Set-Cookie')

    // Tampered cookies rejected cleanly
    g.__fn1Session = { user: { id: USER_A } }
    const rawVal = cookieA.slice('deckster_avatar_profiles='.length)
    const [payloadPart, sigPart] = rawVal.split('.')
    const flip = s => (s[0] === 'A' ? 'B' : 'A') + s.slice(1)
    const wrongKeySig = crypto.createHmac('sha256', 'wrong-key').update('deckster-avatar-profiles-v1:').update(payloadPart).digest('base64url')
    const forgedPayload = Buffer.from(JSON.stringify({ v: 1, uid: USER_A, d: { label: 'man', voice_id: 'andrew' } }), 'utf8').toString('base64url')
    const tampered = [
      ['flipped sig char', `${payloadPart}.${flip(sigPart)}`],
      ['flipped payload char', `${flip(payloadPart)}.${sigPart}`],
      ['truncated sig', `${payloadPart}.${sigPart.slice(0, -4)}`],
      ['missing dot', payloadPart],
      ['wrong secret', `${payloadPart}.${wrongKeySig}`],
      ['forged payload with old sig', `${forgedPayload}.${sigPart}`],
      ['oversized token', `${'a'.repeat(4000)}.${sigPart}`],
      ['garbage chars', `${payloadPart}.bad!sig`],
    ]
    for (const [label, tok] of tampered) {
      const res = await route.GET(new Request('http://studio.test/api/avatar/companions', { headers: { Cookie: `deckster_avatar_profiles=${tok}` } }))
      const body = await res.json()
      eq(body.default_presenter_profile, { voice_id: 'alloy', label: 'neutral' }, `C tampered cookie (${label}) rejected -> neutral default`)
      eq(body.companions[0].presenter_profile, { voice_id: 'andrew', label: 'man' }, `C tampered cookie (${label}) rejected -> registry baseline`)
    }

    // Missing NEXTAUTH_SECRET: fails closed on PATCH (500, no Set-Cookie), GET ignores cookie safely
    setEnv({ NEXTAUTH_SECRET: undefined })
    g.__fn1Session = { user: { id: USER_A } }
    const noSecretPatch = await route.PATCH(
      new Request('http://studio.test/api/avatar/companions', { method: 'PATCH', body: JSON.stringify({ default_presenter_profile: { label: 'man' } }) }),
    )
    eq([noSecretPatch.status, noSecretPatch.headers.get('set-cookie')], [500, null], 'C missing NEXTAUTH_SECRET PATCH fails closed with 500 and no Set-Cookie')
    const noSecretGet = await route.GET(new Request('http://studio.test/api/avatar/companions', { headers: { Cookie: cookieA } }))
    eq((await noSecretGet.json()).default_presenter_profile, { voice_id: 'alloy', label: 'neutral' }, 'C missing NEXTAUTH_SECRET GET ignores cookie safely')

    // Signed-out PATCH with valid cookie -> exact 404, no Set-Cookie
    setEnv({})
    g.__fn1Session = null
    const signedOutPatch = await route.PATCH(
      new Request('http://studio.test/api/avatar/companions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookieA },
        body: JSON.stringify({ default_presenter_profile: { label: 'man' } }),
      }),
    )
    eq([await sig(signedOutPatch), signedOutPatch.headers.get('set-cookie')], [NOT_FOUND, null], 'C signed-out PATCH -> exact 404, no Set-Cookie')

    // Hygiene
    ok(!/\bconsole\b/.test(stripComments(src.route)), 'C route zero console.*')
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
    Object.assign(process.env, saved)
    if (saved.NODE_ENV === undefined) delete process.env.NODE_ENV
    delete g.__fn1Session
  }
}

// ============================================================================
// D. lib/studio-my-companions.ts
// ============================================================================
async function sectionD(src) {
  const L = loadBare(src.client, CLIENT_REL, { [SHELL]: 'true', [MINE]: 'true' })
  const cleaned = stripComments(src.client)
  ok(!/^\s*import\s|^\s*export\s+.*\s+from\s|\bconsole\b|\bfetch\(/.test(cleaned), 'D client import-free, zero console, zero direct fetch')

  // parseMyCompanions preserves valid presenter_profile and omits key when absent/invalid
  const parsed = plain(L.parseMyCompanions({
    companions: [
      { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'andrew', label: 'man' } },
      { id: PACK_A2, displayName: 'Plain', packBaseUrl: BASE(PACK_A2) },
      { id: PACK_B, displayName: 'BadProfile', packBaseUrl: BASE(PACK_B), presenter_profile: { voice_id: 'bogus', label: 'man' } },
    ],
  }))
  eq(parsed, [
    { id: PACK_A, displayName: 'PK', packBaseUrl: BASE(PACK_A), presenter_profile: { voice_id: 'andrew', label: 'man' } },
    { id: PACK_A2, displayName: 'Plain', packBaseUrl: BASE(PACK_A2) },
    { id: PACK_B, displayName: 'BadProfile', packBaseUrl: BASE(PACK_B) },
  ], 'D parseMyCompanions preserves valid profile and omits absent/invalid profile')
  eq(Object.keys(parsed[1]).sort(), ['displayName', 'id', 'packBaseUrl'], 'D absent profile produces no extra key')
  eq(Object.keys(parsed[2]).sort(), ['displayName', 'id', 'packBaseUrl'], 'D invalid profile produces no extra key')

  // saveCompanionPresenterProfile: companion override
  const calls = []
  const fakeFetch = answer => async (url, init) => {
    calls.push({ url, init: plain(init) })
    if (answer instanceof Error) throw answer
    return answer
  }
  const okCompanion = await L.saveCompanionPresenterProfile(
    fakeFetch({
      status: 200,
      json: async () => ({
        presenter_profile: { voice_id: 'andrew', label: 'man' },
        default_presenter_profile: { voice_id: 'alloy', label: 'neutral' },
      }),
    }),
    { id: PACK_A, presenter_profile: { label: 'man' } },
  )
  eq(plain(okCompanion), {
    ok: true,
    status: 200,
    presenter_profile: { voice_id: 'andrew', label: 'man' },
    default_presenter_profile: { voice_id: 'alloy', label: 'neutral' },
  }, 'D saveCompanionPresenterProfile companion 200')
  eq(calls, [{
    url: '/api/avatar/companions',
    init: {
      method: 'PATCH',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: PACK_A, presenter_profile: { voice_id: 'andrew', label: 'man' } }),
    },
  }], 'D PATCH request shape')

  // saveCompanionPresenterProfile: owner default
  calls.length = 0
  const okDefault = await L.saveCompanionPresenterProfile(
    fakeFetch({ status: 200, json: async () => ({ default_presenter_profile: { voice_id: 'ava', label: 'woman' } }) }),
    { default_presenter_profile: { label: 'woman' } },
  )
  eq(plain(okDefault), { ok: true, status: 200, default_presenter_profile: { voice_id: 'ava', label: 'woman' } }, 'D saveCompanionPresenterProfile default 200')
  eq(calls[0].init.body, JSON.stringify({ default_presenter_profile: { voice_id: 'ava', label: 'woman' } }), 'D default PATCH body')

  // Invalid inputs never invoke fetchFn and never throw
  calls.length = 0
  for (const bad of [
    null, undefined, {},
    { id: 'felix', presenter_profile: { label: 'man' } },
    { id: PACK_A, presenter_profile: { label: 'robot' } },
    { id: PACK_A, presenter_profile: { label: 'man', voice_id: 'bad' } },
    { default_presenter_profile: { label: 'robot' } },
    { id: PACK_A, presenter_profile: { label: 'man' }, default_presenter_profile: { label: 'woman' } },
  ]) {
    const res = await L.saveCompanionPresenterProfile(fakeFetch({ status: 200, json: async () => ({}) }), bad)
    eq(plain(res), { ok: false, status: 0 }, `D invalid input rejected locally: ${JSON.stringify(bad)}`)
  }
  eq(calls.length, 0, 'D invalid inputs make zero network calls')

  // Error responses / exceptions never throw
  for (const [label, fn, wantStatus] of [
    ['404', fakeFetch({ status: 404, json: async () => ({ error: 'Not found' }) }), 404],
    ['400', fakeFetch({ status: 400, json: async () => ({ error: 'Invalid' }) }), 400],
    ['500', fakeFetch({ status: 500, json: async () => ({ error: 'Fail' }) }), 500],
    ['200 bad shape', fakeFetch({ status: 200, json: async () => ({ ok: true }) }), 200],
    ['200 json throws', fakeFetch({ status: 200, json: async () => { throw new SyntaxError('html') } }), 0],
    ['network reject', fakeFetch(new TypeError('offline')), 0],
    ['sync throw', () => { throw new Error('sync') }, 0],
    ['null fetch', null, 0],
  ]) {
    const res = await L.saveCompanionPresenterProfile(fn, { default_presenter_profile: { label: 'man' } })
    eq(plain(res), { ok: false, status: wantStatus }, `D failure (${label}) returns ok:false without throwing`)
  }
}

async function runAll(src) {
  sectionA(src)
  const { m: access, url: accessUrl } = await loadEsm(src.access)
  await sectionB(access, src)
  await sectionC(src, accessUrl)
  await sectionD(src)
}

try {
  await runAll(SRC)
  const baseChecks = checks

  // ============================================================================
  // E. Mutants
  // ============================================================================
  const MUTANTS = [
    // profile lib
    ['profile', "env[AVATAR_PRESENTER_PROFILE_FLAG] === 'true'", "env[AVATAR_PRESENTER_PROFILE_FLAG] !== 'false'"],
    ['profile', "env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&", 'true &&'],
    ['profile', "case 'man':\n    case 'boy':\n      return 'andrew'", "case 'man':\n    case 'boy':\n      return 'alloy'"],
    ['profile', "case 'woman':\n    case 'girl':\n      return 'ava'", "case 'woman':\n    case 'girl':\n      return 'alloy'"],
    ['profile', "voice_id: 'alloy',\n  label: 'neutral'", "voice_id: 'andrew',\n  label: 'man'"],
    ['profile', "if (!hasOwn(raw, 'label')) return null", "if (!('label' in raw)) return null"],
    ['profile', "if (!isPresenterVoiceId(voiceId)) return null", ''],
    // access server lib
    ['access', "const profileOn = deps.env[PRESENTER_PROFILE_FLAG] === 'true'", 'const profileOn = true'],
    ['access', "if (!isReadMethod(request) && method !== 'PATCH') return refuse()", 'if (false) return refuse()'],
    ['access', "ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile()", "entry.presenter_profile ?? ownPackProfile(stored.by_pack, entry.id) ?? stored.default_profile ?? neutralProfile()"],
    ['access', "ownPackProfile(stored.by_pack, entry.id) ?? entry.presenter_profile ?? stored.default_profile ?? neutralProfile()", "ownPackProfile(stored.by_pack, entry.id) ?? stored.default_profile ?? entry.presenter_profile ?? neutralProfile()"],
    ['access', "if (!owned || owned.erased || owned.owner.userId !== userId) return refuse()", "if (!owned || owned.owner.userId !== userId) return refuse()"],
    ['access', "if (!owned || owned.erased || owned.owner.userId !== userId) return refuse()", "if (!owned || owned.erased) return refuse()"],
    ['access', "if (typeof body.id !== 'string' || !PACK_ID_PATTERN.test(body.id)) return refuse()", "if (typeof body.id !== 'string') return refuse()"],
    ['access', "if ((hasId || hasProfile) && hasDefault) return badProfile()", ''],
    ['access', "new TextEncoder().encode(rawText).byteLength > PROFILE_BODY_MAX", 'false'],
    // route cookie store
    ['route', "if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) return null", 'if (false) return null'],
    ['route', "if (record.v !== 1 || typeof record.uid !== 'string' || record.uid !== userId) return null", "if (record.v !== 1 || typeof record.uid !== 'string') return null"],
    ['route', "; HttpOnly; SameSite=Lax; Path=/api/avatar; Max-Age=${COOKIE_MAX_AGE}", "; SameSite=Lax; Path=/api/avatar; Max-Age=${COOKIE_MAX_AGE}"],
    ['route', "; HttpOnly; SameSite=Lax; Path=/api/avatar; Max-Age=${COOKIE_MAX_AGE}", "; HttpOnly; Path=/api/avatar; Max-Age=${COOKIE_MAX_AGE}"],
    ['route', "; HttpOnly; SameSite=Lax; Path=/api/avatar; Max-Age=${COOKIE_MAX_AGE}", "; HttpOnly; SameSite=Lax; Path=/; Max-Age=${COOKIE_MAX_AGE}"],
    ['route', "return secure ? `${attrs}; Secure` : attrs", 'return attrs'],
    ['route', "const key = process.env.NEXTAUTH_SECRET\n      if (typeof key !== 'string' || key.length === 0) throw new Error('Signing key unavailable')", "const key = process.env.NEXTAUTH_SECRET || 'fallback'"],
    // client lib
    ['client', "if (profile !== null) out.push({ id, displayName: name, packBaseUrl, presenter_profile: profile })", "out.push({ id, displayName: name, packBaseUrl, presenter_profile: profile ?? undefined })"],
    ['client', "credentials: 'same-origin',\n      cache: 'no-store',\n      headers: { 'Content-Type': 'application/json' },", "cache: 'no-store',\n      headers: { 'Content-Type': 'application/json' },"],
    ['client', "credentials: 'same-origin',\n      cache: 'no-store',\n      headers: { 'Content-Type': 'application/json' },", "credentials: 'same-origin',\n      headers: { 'Content-Type': 'application/json' },"],
    ['client', "if (!('id' in input) || !isUserPackId(input.id)) return { ok: false, status: 0 }", "if (!('id' in input)) return { ok: false, status: 0 }"],
  ]

  let caught = 0
  for (const [target, from, to] of MUTANTS) {
    if (!SRC[target].includes(from)) throw new Error(`mutant anchor missing in ${target}: ${from}`)
    let died = false
    try {
      await runAll({ ...SRC, [target]: SRC[target].replace(from, () => to) })
    } catch (error) {
      if (error?.name === 'SyntaxError') throw new Error(`mutant syntax error in ${target}: ${from} (${error.message})`)
      died = true
    }
    if (!died) throw new Error(`mutant survived (${target}): ${from}`)
    caught++
  }

  console.log(`${baseChecks} checks passed, 0 failed; mutants ${caught} caught, ${MUTANTS.length - caught} missed`)
  console.log('OK studio avatar fn1')
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
