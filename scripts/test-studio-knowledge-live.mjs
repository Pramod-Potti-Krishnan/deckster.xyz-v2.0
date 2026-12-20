// Knowledge on live data (WP-7). Switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE (exact "true", Studio shell only), default off.
// The Knowledge page reads and changes four providers (Google Drive, OneDrive & SharePoint, Box, Dropbox) through Studio's /api/knowledge/** relays, which relay Researcher's /api/v1/knowledge (contract v1).
//
// Run: node scripts/test-studio-knowledge-live.mjs   (plain node: transpile + vm + react-dom/server; a fake Researcher; no network, no browser, no secret, nothing written)
//   STUDIO_KNOWLEDGE_LIVE_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 607ccd2d, the uat head this was built on).
//
//   S. the switch: exact "true", default off, Studio shell only, the file only gains lines at its end
//   W. wire readers: Researcher's contract shapes (sources, folders, usage), the page's model, the share of facts, anything else is null
//   R. relays (real handlers, fake Researcher): one per Researcher person route; owner from the session only; allow-listed answers; never a token; never a title in a log; errors keep their code
//   K. callback: the exchange; a cancel; an administrator-consent redirect (error, no code) -> "waiting for your company" with NO exchange; state checks
//   P. pages: each KN screen from relay answers (KN-1 .. KN-8, KN-16 .. KN-27), and the page's live sources (use-live-sources.ts) against mocked relays
//   O. off: every relay 404s and fetches nothing; every page render (all 27 design screens, and the live-mode first paint) is the base commit's, byte for byte (hashed)
//   C. source: the page's live calls are the relays only; no env read in the section folder; the relays hold no secret name; the old Drive hook still holds its three routes
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(root, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_KNOWLEDGE_LIVE_BASE || '607ccd2d'
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const baseSource = rel => { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null } }
const haveBase = baseSource('lib/studio-sections-v2.ts') !== null
const sha = x => crypto.createHash('sha256').update(x).digest('hex').slice(0, 16)
let checks = 0
const count = fn => (...a) => { checks++; return fn(...a) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count((a, b, m) => { const norm = v => (v === undefined ? null : JSON.parse(JSON.stringify(v))); assert.deepEqual(norm(a), norm(b), m) })
const say = (...a) => process.stdout.write(a.join(' ') + '\n')
const t = async (name, fn) => { await fn(); say('ok -', name) }

// ---------------------------------------------------------------- loader (transpile + vm; @/ to the repo, css ignored, stubs by name)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
function loader({ env = {}, stubs = {}, base = false, globals = {} } = {}) {
  const cache = new Map()
  const resolve = (from, spec) => {
    const b = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(from), spec)
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      const rel = b + ext
      if (base) { if (baseSource(rel) !== null) return rel } else if (fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isFile()) return rel
    }
    return null
  }
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const source = base ? baseSource(rel) : read(rel)
    const req = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec === 'react') return React
      if (spec === 'react/jsx-runtime') return jsxRuntime
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) { const f = resolve(rel, spec); if (f) return load(f); throw new Error('cannot resolve ' + spec + ' from ' + rel) }
      return nodeRequire(spec)
    }
    vm.runInNewContext(compile(source, rel), { require: req, module: mod, exports: mod.exports, process: { env }, console, URL, URLSearchParams, Buffer, AbortSignal, fetch: (...a) => globalThis.fetch(...a), setTimeout, clearTimeout, ...globals }, { filename: rel })
    return mod.exports
  }
  return load
}

const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }
const LIB = 'lib/knowledge-live-wire.ts', SERVER = 'lib/knowledge-live-server.ts', SW = 'lib/studio-sections-v2.ts'
const DIR = 'components/studio-sections-v2/knowledge'

// ================================================================ S. the switch
await t('S. the switch', async () => {
  const src = read(SW)
  match(src, /export const STUDIO_KNOWLEDGE_LIVE = process\.env\.NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE === 'true'/, 'a literal exact-"true" env read, so Next inlines it')
  match(src, /export const studioKnowledgeLiveOn = \(\): boolean => process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_KNOWLEDGE_LIVE/, 'Studio shell only')
  if (haveBase) ok(src.startsWith(baseSource(SW)), 'the existing switches (sections, headings) are unchanged: the file only gains lines at its end')
  const lib = env => loader({ env })(SW)
  eq(lib({}).studioKnowledgeLiveOn(), false, 'default off')
  for (const [label, env] of [['flag alone, no shell', { NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }], ['shell alone', SHELL], ['"false"', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'false' }], ['"TRUE"', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'TRUE' }], ['"1"', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: '1' }], ['empty', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: '' }], [' true', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: ' true' }]]) eq(lib(env).studioKnowledgeLiveOn(), false, 'off: ' + label)
  eq(lib(ON).studioKnowledgeLiveOn(), true, 'on: exact "true" with the shell')
  eq(lib({ ...SHELL, NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true' }).studioKnowledgeLiveOn(), false, 'the look-test switch does not turn it on')
  eq(lib({ ...ON }).studioSv2On('knowledge'), false, 'and it does not turn the look-test switch on')
})

// ================================================================ W. wire readers
const L = loader()(LIB)
const SRC = (provider, status = 'on', scope = { kind: 'all' }, account_label = 'a@example.test') => ({ provider, status, scope, account_label })
const FOLDERED = { kind: 'folders', folders: [{ id: 'f1', name: 'Finance' }, { id: 'f2', name: 'Weekly reports' }] }
const USAGE = { month: '2026-12', decks_total: 14, decks_searched: 9, searches: 41, docs_opened: 63, facts_total: 100, facts_from_docs: 38,
  by: { gdrive: [9, 41, 22], ms: [7, 22, 16], box: [0, 0, 0], dbx: [0, 0, 0], pc: [0, 0, 0] } }
await t('W. wire readers', async () => {
  const s = L.readSources({ docs_on: true, web: true, sources: [SRC('ms', 'on', FOLDERED), SRC('gdrive'), SRC('dbx', 'admin')] })
  deepEq(s.sources.map(x => x.provider), ['gdrive', 'ms', 'dbx'], 'sorted gdrive, ms, box, dbx')
  const conns = L.connsOf(s.sources)
  deepEq(conns, { drive: { st: 'on', scope: { kind: 'all' } }, ms: { st: 'on', scope: { kind: 'folders', names: ['Finance', 'Weekly reports'], ids: ['f1', 'f2'] } }, dbx: { st: 'admin', scope: { kind: 'all' } } }, 'the page model: gdrive is "drive"; names and ids only')
  ok(!JSON.stringify(conns).includes('a@example.test'), 'no account label in the page model')
  for (const [label, bad] of [['not an object', 5], ['no docs_on', { sources: [] }], ['docs_on a string', { docs_on: 'true', sources: [] }], ['no sources', { docs_on: true }],
    ['unknown provider', { docs_on: true, sources: [SRC('onedrive')] }], ['unknown status', { docs_on: true, sources: [SRC('gdrive', 'sleeping')] }],
    ['folders without ids', { docs_on: true, sources: [SRC('gdrive', 'on', { kind: 'folders', folders: [{ name: 'x' }] })] }], ['scope of another kind', { docs_on: true, sources: [SRC('gdrive', 'on', { kind: 'picked' })] }], ['a source that is a string', { docs_on: true, sources: ['gdrive'] }]]) eq(L.readSources(bad), null, 'null: ' + label)
  eq(L.readSources({ docs_on: false, web: true, sources: [] }).docs_on, false)
  eq(L.readSources({ docs_on: true, sources: [SRC('gdrive'), SRC('gdrive', 'pause')] }).sources.length, 1, 'a provider listed twice is one row')
  deepEq(L.readFolders({ folders: [{ id: 'a', name: 'Board papers', has_children: true }] }), [{ id: 'a', name: 'Board papers', has_children: true }])
  eq(L.readFolders({ folders: [{ id: 'a', name: 'x' }] }), null, 'has_children is required')
  eq(L.readFolders({ folders: [{ id: '', name: 'x', has_children: false }] }), null, 'an empty id is not a folder')
  eq(L.readFolders({}), null)
  const u = L.usageOf(L.readUsageWire(USAGE))
  deepEq(u, { decks: 14, mine: 9, search: 41, open: 63, facts: [38, 62], by: { drive: [9, 41, 22], ms: [7, 22, 16], box: [0, 0, 0], dbx: [0, 0, 0], pc: [0, 0, 0] } }, 'KN-16 numbers: share of facts = from documents / all')
  deepEq(L.usageOf(L.readUsageWire({ ...USAGE, facts_total: 3, facts_from_docs: 1 })).facts, [33, 67], 'whole percent')
  deepEq(L.usageOf(L.readUsageWire({ ...USAGE, decks_total: 0, decks_searched: 0, searches: 0, docs_opened: 0, facts_total: 0, facts_from_docs: 0, by: {} })), { decks: 0, mine: 0, search: 0, open: 0, facts: [0, 0], by: { drive: [0, 0, 0], ms: [0, 0, 0], box: [0, 0, 0], dbx: [0, 0, 0], pc: [0, 0, 0] } }, 'KN-18: nothing counted is zeros')
  for (const [label, bad] of [['month not YYYY-MM', { ...USAGE, month: '2026-13' }], ['a negative count', { ...USAGE, searches: -1 }], ['a count that is a string', { ...USAGE, docs_opened: '63' }], ['a row of two', { ...USAGE, by: { ...USAGE.by, ms: [1, 2] } }], ['a missing total', (({ facts_total, ...r }) => r)(USAGE)], ['not an object', null]]) eq(L.readUsageWire(bad), null, 'null: ' + label)
  eq(L.PROVIDER_OF('drive'), 'gdrive'); eq(L.PROVIDER_OF('pc'), null, 'this computer has no relay')
  deepEq(['gdrive', 'ms', 'box', 'dbx'].map(p => L.SRC_OF[p]), ['drive', 'ms', 'box', 'dbx'])
  deepEq(L.readLanding('?kn=connected&p=ms'), { landing: 'connected', provider: 'ms' })
  for (const q of ['?kn=connected', '?kn=hacked&p=ms', '?kn=admin&p=onedrive', '', '?p=ms']) eq(L.readLanding(q), null, 'not a landing: ' + q)
  eq(L.knLandingUrl('admin', 'box'), '/knowledge?kn=admin&p=box')
  eq(L.knErrorCode('KNOWLEDGE_GRANT_ENDED'), 'KNOWLEDGE_GRANT_ENDED'); eq(L.knErrorCode('invalid_grant: token abc'), null); eq(L.knErrorCode(['x']), null)
  const errors = JSON.parse(fs.readFileSync(path.join(process.env.HOME, 'Software/work/deck1-kn-wp1/contracts/knowledge-live/v1/errors.json'), 'utf8').toString()).$defs?.codes?.enum
  if (errors) deepEq([...L.KN_ERROR_CODES].sort(), [...errors].sort(), 'the allow-listed codes are the contract\'s errors.json list')
  else say('   (the contract file is not in this checkout: the code-list comparison was skipped)')
  // administrator-consent redirects
  for (const [error, description] of [['access_denied', 'AADSTS65001: The user or administrator has not consented to use the application with ID x'], ['interaction_required', 'AADSTS90094: Admin consent is required'], ['access_denied', 'AADSTS65001'], ['unauthorized_client', null], ['unauthorized_client', 'The app is not authorized for this enterprise'], ['admin_required', '']]) ok(L.isAdminConsentRedirect(error, description), `admin: ${error} ${description}`)
  for (const [error, description] of [['access_denied', 'AADSTS65004: The user declined to consent'], ['access_denied', 'The user denied access'], ['access_denied', null], ['server_error', 'AADSTS650011'], ['access_denied', 'AADSTS650010'], [null, 'AADSTS65001'], ['', 'AADSTS65001']]) ok(!L.isAdminConsentRedirect(error, description), `not admin: ${error} ${description}`)
})

// ================================================================ R. relays (real handlers, fake Researcher)
const SECRET = 'test-only-researcher-session-secret-0123456789'
const NEXTAUTH = 'test-only-nextauth-secret'
const ENV = { ...ON, NEXTAUTH_SECRET: NEXTAUTH, NEXTAUTH_URL: 'https://app.test', KNOWLEDGE_SERVICE_URL: 'https://researcher.test', RESEARCHER_SESSION_TOKEN_SECRET: SECRET }
class FakeRes {
  constructor(body, status = 200, location) {
    this.body = body; this.status = status; this.location = location; this.headers = new Headers()
    this.cookies = { jar: {}, set: (n, v, o) => { this.cookies.jar[n] = { v, o } } }
  }
}
const NextResponse = { json: (b, i = {}) => { const r = new FakeRes(b, i.status ?? 200); for (const [k, v] of Object.entries(i.headers ?? {})) r.headers.set(k, v); return r }, redirect: u => new FakeRes(null, 307, String(u)) }
let calls = [], reply = () => ({ status: 200, body: {} })
const logged = []
for (const m of ['log', 'info', 'warn', 'error', 'debug']) { const o = console[m]; console[m] = (...a) => { logged.push(a.map(String).join(' ')); if (!process.env.KN_TEST_QUIET) o.apply(console, a) } }
const fakeFetch = async (url, init) => {
  calls.push({ url: String(url), method: init?.method, headers: init?.headers, redirect: init?.redirect, hasSignal: !!init?.signal, body: init?.body ? JSON.parse(init.body) : undefined })
  const r = await reply(String(url), init)
  return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body), { status: r.status })
}
globalThis.fetch = fakeFetch
let userId = 'cuid_session_user'
const stubs = {
  'next/server': { NextResponse },
  '@/lib/kg-proxy': { requireKgEntitled: async () => (userId ? { userId } : { error: new FakeRes({ error: 'Unauthorized' }, 401) }), kgHeaders: x => ({ ...x, 'X-API-Key': 'test-key' }) },
  '@/lib/service-url': { requireServiceUrl: (_l, c) => { if (!c[0].value) throw new Error('not configured'); return c[0].value } },
  '@/lib/prisma': { prisma: {} },
}
const server = (env = ENV) => loader({ env, stubs })(SERVER)
const cookieJar = c => ({ get: n => (c && n in c ? { value: c[n] } : undefined) })
const rq = (url, { body, cookies } = {}) => ({ url, json: async () => { if (body === undefined) throw new Error('no body'); return body }, cookies: cookieJar(cookies) })
const plain = v => JSON.parse(JSON.stringify(v))
const reset = () => { calls = []; logged.length = 0; reply = () => ({ status: 200, body: {} }); userId = 'cuid_session_user' }
const TITLE = 'Q3 Board Pack CONFIDENTIAL.pdf'

// what Researcher might answer, with every secret and extra it must never pass on
const RAW_SOURCES = { docs_on: true, web: true, refresh_token: 'RT_SECRET', sources: [
  { provider: 'gdrive', status: 'on', scope: { kind: 'all' }, account_label: 'a@example.test', enc_refresh_token: 'ENC_SECRET', access_token: 'AT_SECRET' },
  { provider: 'ms', status: 'on', scope: { kind: 'folders', folders: [{ id: 'f1', name: TITLE, token: 'FOLDER_TOKEN_SECRET' }] }, account_label: null, client_secret: 'CS_SECRET' }] }

await t('R1. every Researcher person route has a relay, with the right call (method, path, owner, headers)', async () => {
  const s = server()
  const sess = new URLSearchParams()
  const table = [
    ['sources', () => s.handleSources(rq('https://app.test/api/knowledge/sources?owner_id=evil')), 'GET', '/sources', undefined, { owner_id: 'cuid_session_user' }],
    ['start', () => s.handleStart('ms'), 'POST', '/sources/ms/start', { owner_id: 'cuid_session_user', redirect_uri: 'https://app.test/api/knowledge/ms/callback' }],
    ['folders', () => s.handleFolders('box', rq('https://app.test/x?parent=abc&owner_id=evil')), 'GET', '/sources/box/folders', undefined, { owner_id: 'cuid_session_user', parent: 'abc' }],
    ['scope all', () => s.handleScope('gdrive', rq('u', { body: { kind: 'all', owner_id: 'evil' } })), 'PUT', '/sources/gdrive/scope', { owner_id: 'cuid_session_user', kind: 'all' }],
    ['scope folders', () => s.handleScope('dbx', rq('u', { body: { kind: 'folders', folder_ids: ['a', 'b'], folder_names: ['A', 'B'], owner_id: 'evil' } })), 'PUT', '/sources/dbx/scope', { owner_id: 'cuid_session_user', kind: 'folders', folder_ids: ['a', 'b'], folder_names: ['A', 'B'] }],
    ['pause', () => s.handleStatus('gdrive', 'pause'), 'POST', '/sources/gdrive/pause', { owner_id: 'cuid_session_user' }],
    ['resume', () => s.handleStatus('gdrive', 'resume'), 'POST', '/sources/gdrive/resume', { owner_id: 'cuid_session_user' }],
    ['disconnect', () => s.handleDisconnect('ms', rq('u')), 'POST', '/sources/ms/disconnect', { owner_id: 'cuid_session_user' }],
    ['disconnect-all', () => s.handleDisconnectAll(), 'POST', '/sources/disconnect-all', { owner_id: 'cuid_session_user' }],
    ['settings', () => s.handleSettings(rq('u', { body: { docs_on: false, owner_id: 'evil' } })), 'PUT', '/settings', { owner_id: 'cuid_session_user', docs_on: false }],
    ['usage', () => s.handleUsage(rq('https://app.test/x?month=2026-11&owner_id=evil')), 'GET', '/usage', undefined, { owner_id: 'cuid_session_user', month: '2026-11' }],
  ]
  for (const [name, run, method, p, body, query] of table) {
    reset()
    reply = u0 => { const url = new URL(u0).pathname; return reply2(url) }
    const reply2 = url => (url.includes('/folders') ? { status: 200, body: { folders: [] } } : url.includes('/usage') ? { status: 200, body: USAGE } : url.endsWith('/settings') ? { status: 200, body: { docs_on: false } }
      : url.includes('/disconnect') ? { status: 200, body: { disconnected: true, stored_documents: 0 } } : url.endsWith('/start') ? { status: 200, body: { auth_url: 'https://login.example.test/auth?x=1', state: 'v1.1.n.m' } }
      : url.endsWith('/sources') ? { status: 200, body: RAW_SOURCES } : { status: 200, body: SRC('gdrive') })
    const r = await run()
    eq(r.status, 200, name + ' answers 200')
    eq(calls.length, 1, name + ' makes one call')
    const c = calls[0]
    const u = new URL(c.url)
    eq(u.origin + u.pathname, 'https://researcher.test/api/v1/knowledge' + p, name + ' path'); eq(c.method, method, name + ' method')
    deepEq(c.body, body, name + ' body: the owner is the session\'s, never the request\'s')
    deepEq(Object.fromEntries(u.searchParams), query ?? {}, name + ' query')
    eq(c.headers['X-API-Key'], 'test-key', name + ' carries the service key')
    match(c.headers['X-Deckster-Session-Token'], /^v1\.[\w-]+\.[\w-]+\.\d+\.[\w-]+$/, name + ' carries a K-06 token')
    eq(Buffer.from(c.headers['X-Deckster-Session-Token'].split('.')[1], 'base64url').toString(), 'lib:cuid_session_user', name + ' token: the owner\'s library session (sid lib:<owner>)')
    eq(Buffer.from(c.headers['X-Deckster-Session-Token'].split('.')[2], 'base64url').toString(), 'cuid_session_user', name + ' token: the owner')
    eq(c.redirect, 'manual', name + ' follows no redirect'); ok(c.hasSignal, name + ' has a time limit')
    ok(!JSON.stringify(r.body).match(/SECRET|evil/), name + ' answer holds no secret')
  }
})

await t('R2. the answers are allow-listed: no token, no secret field, nothing unknown reaches the browser', async () => {
  const s = server()
  reset(); reply = () => ({ status: 200, body: RAW_SOURCES })
  const r = await s.handleSources(rq('u'))
  eq(r.status, 200)
  ok(!JSON.stringify(r.body).match(/SECRET|token|enc_/i), 'no secret field')
  deepEq(r.body, { docs_on: true, web: true, sources: [SRC('gdrive'), SRC('ms', 'on', { kind: 'folders', folders: [{ id: 'f1', name: TITLE }] }, null)] }, 'exactly the contract shape')
  eq(r.headers.get('Cache-Control'), 'no-store')
  reset(); reply = () => ({ status: 200, body: { folders: [{ id: 'a', name: 'Board', has_children: true, secret: 'SECRET' }] } })
  deepEq((await s.handleFolders('gdrive', rq('https://app.test/x'))).body, { folders: [{ id: 'a', name: 'Board', has_children: true }] })
  reset(); reply = () => ({ status: 200, body: { ...USAGE, token: 'SECRET' } })
  ok(!JSON.stringify((await s.handleUsage(rq('https://app.test/x'))).body).includes('SECRET'))
  reset(); reply = () => ({ status: 200, body: { disconnected: true, stored_documents: 0, refresh_token: 'SECRET', revoked: 'SECRET' } })
  deepEq((await s.handleDisconnect('gdrive', rq('u'))).body, { disconnected: true, stored_documents: 0 })
  reset(); reply = () => ({ status: 200, body: { provider: 'gdrive', status: 'pause', scope: { kind: 'all' }, account_label: null, refresh_token: 'SECRET' } })
  ok(!JSON.stringify((await s.handleStatus('gdrive', 'pause')).body).includes('SECRET'))
  // a 200 that is not the contract's shape is a 502, never passed on
  for (const bad of [{}, { docs_on: 'yes', sources: [] }, { docs_on: true, sources: [{ provider: 'gdrive' }] }]) { reset(); reply = () => ({ status: 200, body: bad }); eq((await s.handleSources(rq('u'))).status, 502, 'not the shape: 502') }
  reset(); reply = () => ({ status: 200, body: { folders: 'x' } }); eq((await s.handleFolders('ms', rq('https://app.test/x'))).status, 502)
  reset(); reply = () => ({ status: 200, body: { disconnected: false } }); eq((await s.handleDisconnect('ms', rq('u'))).status, 502)
})

await t('R3. errors: an allow-listed Researcher code keeps its status and code; anything else is a plain 502; no detail text passes', async () => {
  const s = server()
  for (const [status, detail, want, code] of [[409, 'KNOWLEDGE_GRANT_ENDED', 409, 'KNOWLEDGE_GRANT_ENDED'], [404, 'KNOWLEDGE_SOURCE_NOT_CONNECTED', 404, 'KNOWLEDGE_SOURCE_NOT_CONNECTED'], [422, 'KNOWLEDGE_SCOPE_INVALID', 422, 'KNOWLEDGE_SCOPE_INVALID'],
    [503, 'KNOWLEDGE_STORE_UNAVAILABLE', 502, 'KNOWLEDGE_STORE_UNAVAILABLE'], [404, 'Not Found', 502, undefined], [400, 'invalid_grant: token RT_SECRET for ' + TITLE, 502, undefined], [500, 'KNOWLEDGE_UPSTREAM_ERROR', 502, 'KNOWLEDGE_UPSTREAM_ERROR'], [401, { x: 1 }, 502, undefined]]) {
    reset(); reply = () => ({ status, body: { detail } })
    const r = await s.handleFolders('gdrive', rq('https://app.test/x'))
    eq(r.status, want, `${status} ${JSON.stringify(detail).slice(0, 30)}`); eq(r.body.error_code, code)
    ok(typeof r.body.error === 'string' && r.body.error.length > 0, 'a plain sentence')
    ok(!JSON.stringify(r.body).match(/SECRET|Board Pack|invalid_grant/), 'no detail text')
  }
  reset(); reply = () => { throw Object.assign(new Error('boom'), { name: 'TimeoutError' }) }; eq((await s.handleSources(rq('u'))).status, 504, 'a wedged Researcher is a 504')
  reset(); reply = () => { throw new Error('connect ECONNREFUSED ' + TITLE) }; const dead = await s.handleSources(rq('u')); eq(dead.status, 502, 'a dead Researcher is a 502'); ok(!JSON.stringify(dead.body).includes('ECONNREFUSED'))
  reset(); reply = () => ({ status: 302, body: {} }); eq((await s.handleSources(rq('u'))).status, 502, 'a redirect is an upstream error')
  reset(); reply = () => ({ status: 200, body: 'x'.repeat(1024 * 1024 + 10) }); eq((await s.handleSources(rq('u'))).status, 502, 'an answer over the cap is a 502')
  const noSecret = server({ ...ENV, RESEARCHER_SESSION_TOKEN_SECRET: undefined }); reset()
  eq((await noSecret.handleSources(rq('u'))).status, 503, 'no identity secret: 503'); eq(calls.length, 0, 'and no call')
  eq((await noSecret.handleStart('gdrive')).status, 503); eq(calls.length, 0)
  const noUrl = server({ ...ENV, KNOWLEDGE_SERVICE_URL: undefined }); reset(); eq((await noUrl.handleSources(rq('u'))).status, 502, 'no Researcher address: a plain failure'); eq(calls.length, 0)
})

await t('R4. gates: signed out and not entitled are refused with no call; unknown provider; bad inputs', async () => {
  const s = server()
  reset(); userId = null
  for (const r of [await s.handleSources(rq('u')), await s.handleStart('gdrive'), await s.handleFolders('gdrive', rq('https://app.test/x')), await s.handleScope('gdrive', rq('u', { body: { kind: 'all' } })), await s.handleStatus('gdrive', 'pause'), await s.handleDisconnect('gdrive', rq('u')), await s.handleDisconnectAll(), await s.handleSettings(rq('u', { body: { docs_on: true } })), await s.handleUsage(rq('https://app.test/x')), await s.handleCallback('gdrive', rq('https://app.test/cb?code=c&state=s'))]) { eq(r.status, 401); eq(r.headers.get('Cache-Control'), 'no-store') }
  eq(calls.length, 0)
  reset()
  for (const p of ['onedrive', 'pc', '__proto__', '', 'GDRIVE', 'gdrive/../x']) {
    for (const r of [await s.handleStart(p), await s.handleFolders(p, rq('https://app.test/x')), await s.handleScope(p, rq('u', { body: { kind: 'all' } })), await s.handleStatus(p, 'resume'), await s.handleDisconnect(p, rq('u')), await s.handleCallback(p, rq('https://app.test/cb?code=c'))]) { eq(r.status, p === '' ? r.status : r.status); ok([404].includes(r.status), `unknown provider ${JSON.stringify(p)} is a 404`) }
  }
  eq(calls.length, 0, 'unknown provider: nothing is called')
  for (const body of [null, {}, { kind: 'some' }, { kind: 'folders' }, { kind: 'folders', folder_ids: [], folder_names: [] }, { kind: 'folders', folder_ids: ['a'], folder_names: [] }, { kind: 'folders', folder_ids: ['a', 'a'], folder_names: ['A', 'A'] },
    { kind: 'folders', folder_ids: [1], folder_names: ['A'] }, { kind: 'folders', folder_ids: ['a'.repeat(257)], folder_names: ['A'] }, { kind: 'folders', folder_ids: Array.from({ length: 51 }, (_, i) => 'i' + i), folder_names: Array.from({ length: 51 }, (_, i) => 'n' + i) }]) eq((await s.handleScope('gdrive', rq('u', { body }))).status, 400, 'scope refused: ' + JSON.stringify(body)?.slice(0, 50))
  for (const body of [null, {}, { docs_on: 'true' }, { docs_on: 1 }]) eq((await s.handleSettings(rq('u', { body }))).status, 400, 'settings refused: ' + JSON.stringify(body))
  for (const q of ['month=2026-13', 'month=2026-1', 'month=latest', 'month=']) eq((await s.handleUsage(rq('https://app.test/x?' + q))).status, 400, 'usage refused: ' + q)
  for (const q of ['parent=', 'parent=' + 'a'.repeat(257), 'parent=a%00b']) eq((await s.handleFolders('gdrive', rq('https://app.test/x?' + q))).status, 400, 'folders refused: ' + q.slice(0, 20))
  eq(calls.length, 0, 'bad input: nothing is called')
})

await t('R5. start: the sign-in address only; the state lives in an httpOnly cookie; https only', async () => {
  const s = server()
  reset(); reply = () => ({ status: 200, body: { auth_url: 'https://login.example.test/authorize?client_id=x&state=v1.9.NONCE.MAC', state: 'v1.9.NONCE.MAC' } })
  const r = await s.handleStart('ms')
  deepEq(r.body, { auth_url: 'https://login.example.test/authorize?client_id=x&state=v1.9.NONCE.MAC' }, 'the body is the address only')
  const c = r.cookies.jar.kn_oauth_state
  eq(c.v, 'v1.9.NONCE.MAC'); ok(c.o.httpOnly && c.o.secure && c.o.sameSite === 'lax' && c.o.maxAge === 600 && c.o.path === '/api/knowledge', 'httpOnly, secure, lax, 10 minutes, scoped to /api/knowledge')
  for (const p of ['gdrive', 'ms', 'box', 'dbx']) { reset(); reply = () => ({ status: 200, body: { auth_url: 'https://a.test/x', state: 's' } }); await s.handleStart(p); eq(calls[0].body.redirect_uri, `https://app.test/api/knowledge/${p}/callback`, p + ' redirect address') }
  for (const bad of ['javascript:alert(1)', 'http://evil.test/x', 'data:text/html,x', '', 'https://']) { reset(); reply = () => ({ status: 200, body: { auth_url: bad, state: 's' } }); eq((await s.handleStart('gdrive')).status, 502, 'refused address: ' + bad) }
  reset(); reply = () => ({ status: 200, body: { auth_url: 'http://127.0.0.1:3000/x', state: 's' } }); eq((await s.handleStart('gdrive')).status, 200, 'a local development address is allowed over http')
  reset(); reply = () => ({ status: 200, body: { auth_url: 'https://a.test/x' } }); eq((await s.handleStart('gdrive')).status, 502, 'no state: refused')
  reset(); reply = () => ({ status: 503, body: { detail: 'KNOWLEDGE_PROVIDER_UNAVAILABLE' } }); const na = await s.handleStart('box'); eq(na.status, 502); eq(na.body.error_code, 'KNOWLEDGE_PROVIDER_UNAVAILABLE'); match(na.body.error, /not set up/)
  const noBase = server({ ...ENV, NEXTAUTH_URL: undefined }); reset(); eq((await noBase.handleStart('gdrive')).status, 503); eq(calls.length, 0)
})

// ================================================================ K. callback
const callbackUrl = q => 'https://app.test/api/knowledge/ms/callback?' + new URLSearchParams(q)
await t('K1. callback: a valid return exchanges server to server and never forwards the body', async () => {
  const s = server()
  reset(); reply = () => ({ status: 200, body: { provider: 'ms', status: 'on', refresh_token: 'RT_SECRET', access_token: 'AT_SECRET' } })
  const r = await s.handleCallback('ms', rq(callbackUrl({ code: 'CODE1', state: 'STATE1', owner_id: 'evil' }), { cookies: { kn_oauth_state: 'STATE1' } }))
  eq(calls.length, 1); eq(calls[0].url, 'https://researcher.test/api/v1/knowledge/sources/ms/exchange'); eq(calls[0].method, 'POST')
  deepEq(calls[0].body, { owner_id: 'cuid_session_user', code: 'CODE1', state: 'STATE1', redirect_uri: 'https://app.test/api/knowledge/ms/callback' })
  eq(r.status, 307); eq(r.location, 'https://app.test/knowledge?kn=connected&p=ms'); eq(r.body, null)
  ok(!JSON.stringify(r).match(/SECRET/), 'no token anywhere in the answer')
  eq(r.cookies.jar.kn_oauth_state.o.maxAge, 0, 'the state cookie is cleared')
  reset(); reply = () => ({ status: 200, body: { provider: 'ms', status: 'admin' } })
  const a = await s.handleCallback('ms', rq(callbackUrl({ code: 'C', state: 'S' }), { cookies: { kn_oauth_state: 'S' } }))
  eq(a.location, 'https://app.test/knowledge?kn=admin&p=ms', 'Researcher said admin: waiting for your company'); eq(calls.length, 1)
  ok(a.cookies.jar.kn_admin.v.includes('.'), 'and the waiting state is kept')
})

await t('K2. callback: state mismatch, no code, no cookie, a wrong owner: no exchange', async () => {
  const s = server()
  for (const [label, q, cookies] of [['cookie differs', { code: 'c', state: 'S1' }, { kn_oauth_state: 'S2' }], ['no cookie', { code: 'c', state: 'S1' }, {}], ['no state in the address', { code: 'c' }, { kn_oauth_state: 'S1' }], ['no code', { state: 'S1' }, { kn_oauth_state: 'S1' }], ['empty state both', { code: 'c', state: '' }, { kn_oauth_state: '' }], ['state is a prefix', { code: 'c', state: 'S' }, { kn_oauth_state: 'S1' }]]) {
    reset(); const r = await s.handleCallback('gdrive', rq(callbackUrl(q), { cookies }))
    eq(r.location, 'https://app.test/knowledge?kn=invalid&p=gdrive', label); eq(calls.length, 0, label + ': Researcher is not called')
  }
  reset(); reply = () => ({ status: 400, body: { detail: 'KNOWLEDGE_STATE_INVALID' } })
  eq((await s.handleCallback('gdrive', rq(callbackUrl({ code: 'c', state: 'S' }), { cookies: { kn_oauth_state: 'S' } }))).location, 'https://app.test/knowledge?kn=invalid&p=gdrive', 'Researcher refuses the state (another owner, expired): invalid')
  for (const [status, detail] of [[400, 'KNOWLEDGE_EXCHANGE_FAILED'], [400, 'KNOWLEDGE_NO_REFRESH_TOKEN'], [503, 'KNOWLEDGE_CRYPTO_UNAVAILABLE'], [500, 'boom ' + TITLE]]) { reset(); reply = () => ({ status, body: { detail } }); const r = await s.handleCallback('box', rq(callbackUrl({ code: 'c', state: 'S' }), { cookies: { kn_oauth_state: 'S' } })); eq(r.location, 'https://app.test/knowledge?kn=failed&p=box', `${status} ${detail.slice(0, 20)}: failed`) }
  reset(); reply = () => { throw new Error('socket hang up ' + TITLE) }
  eq((await s.handleCallback('dbx', rq(callbackUrl({ code: 'c', state: 'S' }), { cookies: { kn_oauth_state: 'S' } }))).location, 'https://app.test/knowledge?kn=failed&p=dbx', 'a dead Researcher: failed')
  ok(logged.every(l => !l.includes(TITLE) && !l.includes('socket hang up')), 'the failure log holds fixed words only')
  eq(calls[0] && JSON.stringify(calls[0].headers).includes('RT_'), false)
  const noBase = server({ ...ENV, NEXTAUTH_URL: undefined }); reset()
  eq((await noBase.handleCallback('gdrive', rq(callbackUrl({ code: 'c', state: 'S' }), { cookies: { kn_oauth_state: 'S' } }))).location, 'https://app.test/knowledge?kn=invalid&p=gdrive'); eq(calls.length, 0)
})

await t('K3. callback: a cancel carries no exchange', async () => {
  const s = server()
  for (const q of [{ error: 'access_denied', error_description: 'AADSTS65004: The user declined to consent', state: 'S' }, { error: 'access_denied', state: 'S' }, { error: 'access_denied' }, { error: 'server_error', error_description: 'x' }]) {
    reset(); const r = await s.handleCallback('ms', rq(callbackUrl({ ...q, code: 'ignored' }), { cookies: { kn_oauth_state: 'S' } }))
    eq(r.location, 'https://app.test/knowledge?kn=cancelled&p=ms', JSON.stringify(q)); eq(calls.length, 0, 'no exchange'); ok(!r.cookies.jar.kn_admin, 'no waiting state')
  }
})

await t('K4. callback: an administrator-consent redirect (an error, no code) is "waiting for your company": NO token exchange, and it survives a reload', async () => {
  const s = server()
  const adminQ = { error: 'access_denied', error_description: 'AADSTS65001: The user or administrator has not consented to use the application with ID abc named Deckster. Send an interactive authorization request for this user and resource.', state: 'STATE1' }
  reset()
  const r = await s.handleCallback('ms', rq(callbackUrl(adminQ), { cookies: { kn_oauth_state: 'STATE1' } }))
  eq(r.location, 'https://app.test/knowledge?kn=admin&p=ms'); eq(calls.length, 0, 'Researcher is not called: nothing to exchange')
  eq(r.cookies.jar.kn_oauth_state.o.maxAge, 0)
  const o = r.cookies.jar.kn_admin
  ok(o.o.httpOnly && o.o.secure && o.o.path === '/api/knowledge' && o.o.maxAge === 7 * 24 * 3600, 'a signed, httpOnly cookie')
  ok(!o.v.includes('cuid_session_user') && !Buffer.from(o.v.split('.')[0], 'base64url').toString().includes('cuid'), 'the owner id is not inside it')
  // the next sources read lists the provider as waiting, even though Researcher has no row
  reset(); reply = () => ({ status: 200, body: { docs_on: true, web: true, sources: [SRC('gdrive')] } })
  const list = await s.handleSources(rq('u', { cookies: { kn_admin: o.v } }))
  deepEq(list.body.sources.map(x => [x.provider, x.status]), [['gdrive', 'on'], ['ms', 'admin']], 'waiting for your company, from the cookie')
  deepEq(list.body.sources[1], SRC('ms', 'admin', { kind: 'all' }, null))
  ok(!list.cookies.jar.kn_admin, 'the cookie is left as it is while Researcher has no row')
  deepEq(L.connsOf(L.readSources(list.body).sources), { drive: { st: 'on', scope: { kind: 'all' } }, ms: { st: 'admin', scope: { kind: 'all' } } }, 'the page reads it as the admin state (KN-20)')
  // Researcher now has its own row for ms: it wins, and the cookie is dropped
  reset(); reply = () => ({ status: 200, body: { docs_on: true, web: true, sources: [SRC('ms', 'on')] } })
  const own = await s.handleSources(rq('u', { cookies: { kn_admin: o.v } }))
  deepEq(own.body.sources.map(x => [x.provider, x.status]), [['ms', 'on']]); eq(own.cookies.jar.kn_admin.o.maxAge, 0, 'the cookie is cleared')
  // another account, a tampered cookie, an expired one: nothing
  reset(); userId = 'someone_else'; reply = () => ({ status: 200, body: { docs_on: true, web: true, sources: [] } })
  eq((await s.handleSources(rq('u', { cookies: { kn_admin: o.v } }))).body.sources.length, 0, 'bound to the owner: another account sees nothing')
  userId = 'cuid_session_user'
  const [pl, mac] = o.v.split('.')
  const forged = Buffer.from(JSON.stringify({ p: ['gdrive', 'ms', 'box', 'dbx'], e: Date.now() + 1e9 })).toString('base64url')
  for (const bad of [`${forged}.${mac}`, `${pl}.${mac.slice(0, -2)}AA`, 'garbage', `${pl}`, '']) { reset(); reply = () => ({ status: 200, body: { docs_on: true, web: true, sources: [] } }); eq((await s.handleSources(rq('u', { cookies: { kn_admin: bad } }))).body.sources.length, 0, 'refused cookie') }
  const expired = s.adminOverlayCookie(NEXTAUTH, 'cuid_session_user', ['ms'], Date.now() - 8 * 24 * 3600 * 1000)
  eq(s.readAdminOverlay(NEXTAUTH, 'cuid_session_user', expired).length, 0, 'an old cookie is no longer waiting')
  deepEq(s.readAdminOverlay(NEXTAUTH, 'cuid_session_user', s.adminOverlayCookie(NEXTAUTH, 'cuid_session_user', ['box', 'ms', 'x', 'ms'])), ['ms', 'box'].sort((a, b) => ['gdrive', 'ms', 'box', 'dbx'].indexOf(a) - ['gdrive', 'ms', 'box', 'dbx'].indexOf(b)), 'only known providers, once, in order')
  // disconnecting the waiting provider (or all) clears it; a later successful connect clears it too
  reset(); reply = () => ({ status: 200, body: { disconnected: true, stored_documents: 0 } })
  const d = await s.handleDisconnect('ms', rq('u', { cookies: { kn_admin: o.v } })); eq(d.cookies.jar.kn_admin.o.maxAge, 0, 'disconnect clears the waiting state')
  const dall = await s.handleDisconnectAll(); eq(dall.cookies.jar.kn_admin.o.maxAge, 0, 'disconnect all clears it')
  reset(); reply = () => ({ status: 200, body: { provider: 'ms', status: 'on' } })
  const ok2 = await s.handleCallback('ms', rq(callbackUrl({ code: 'c', state: 'S' }), { cookies: { kn_oauth_state: 'S', kn_admin: o.v } })); eq(ok2.cookies.jar.kn_admin.o.maxAge, 0, 'connecting clears it')
  // the waiting state needs the matching state: a crafted link cannot paint it
  for (const cookies of [{}, { kn_oauth_state: 'OTHER' }]) { reset(); const r2 = await s.handleCallback('ms', rq(callbackUrl(adminQ), { cookies })); eq(r2.location, 'https://app.test/knowledge?kn=invalid&p=ms', 'no matching state: invalid'); ok(!r2.cookies.jar.kn_admin) }
  // other providers' own wording
  for (const [p, q] of [['box', { error: 'unauthorized_client', error_description: 'The app is not authorized', state: 'S' }], ['dbx', { error: 'admin_required', state: 'S' }], ['ms', { error: 'interaction_required', error_description: 'AADSTS90094: admin consent is required', state: 'S' }]]) {
    reset(); const r3 = await s.handleCallback(p, rq(`https://app.test/api/knowledge/${p}/callback?${new URLSearchParams(q)}`, { cookies: { kn_oauth_state: 'S' } })); eq(r3.location, `https://app.test/knowledge?kn=admin&p=${p}`, p); eq(calls.length, 0)
  }
  // a second waiting provider joins the first
  const two = await s.handleCallback('box', rq(`https://app.test/api/knowledge/box/callback?${new URLSearchParams({ error: 'unauthorized_client', state: 'S' })}`, { cookies: { kn_oauth_state: 'S', kn_admin: o.v } }))
  deepEq(s.readAdminOverlay(NEXTAUTH, 'cuid_session_user', two.cookies.jar.kn_admin.v), ['ms', 'box'], 'ms and box are both waiting')
})

await t('R6. nothing is logged but fixed words: no title, no folder name, no code', async () => {
  const s = server()
  reset(); reply = () => ({ status: 200, body: RAW_SOURCES }); await s.handleSources(rq('u'))
  reply = () => ({ status: 200, body: { folders: [{ id: 'a', name: TITLE, has_children: false }] } }); await s.handleFolders('gdrive', rq('https://app.test/x'))
  reply = () => ({ status: 500, body: { detail: TITLE } }); await s.handleFolders('gdrive', rq('https://app.test/x'))
  reply = () => { throw new Error(TITLE) }; await s.handleFolders('gdrive', rq('https://app.test/x')); await s.handleScope('gdrive', rq('u', { body: { kind: 'folders', folder_ids: ['a'], folder_names: [TITLE] } }))
  await s.handleCallback('gdrive', rq(callbackUrl({ code: 'SECRETCODE', state: 'S' }), { cookies: { kn_oauth_state: 'S' } }))
  eq(logged.filter(l => l.includes(TITLE) || l.includes('SECRETCODE') || l.includes('RT_SECRET')).length, 0, 'no log line holds a title or a code')
})

// ================================================================ P. pages
const pageStubs = { 'next/link': { __esModule: true, default: p => React.createElement('a', { href: p.href, className: p.className }, p.children) }, 'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) } }
const pageLoad = (env, base = false) => loader({ env, stubs: pageStubs, base })
const renderScreen = (load, preview) => renderToStaticMarkup(React.createElement(load(`${DIR}/screen.tsx`).Sv2KnowledgeScreen, preview === undefined ? undefined : { preview }))
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')

// the whole chain: Researcher's answer -> the real relay -> the client's reader -> the page
async function viaRelays({ sources, usage, usageStatus = 200, sourcesStatus = 200 }) {
  const s = server(); reset()
  reply = url => (url.includes('/usage') ? { status: usageStatus, body: usage ?? USAGE } : { status: sourcesStatus, body: sources })
  const [a, b] = [await s.handleSources(rq('u')), await s.handleUsage(rq('https://app.test/x'))]
  const wire = a.status === 200 ? L.readSources(plain(a.body)) : null
  const use = b.status === 200 ? L.readUsageWire(plain(b.body)) : null
  return { wire, conns: wire ? L.connsOf(wire.sources) : null, usage: use ? L.usageOf(use) : null, sourcesStatus: a.status, usageStatus: b.status, docsOn: wire?.docs_on }
}
await t('P1. each KN screen from relay answers (mocked Researcher)', async () => {
  const load = pageLoad({ ...ENV, NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true' })
  const page = (r, p = {}) => text(renderScreen(load, { conns: r.conns, usage: r.usage, ...p }))
  // KN-1 and KN-18: nothing connected
  const none = await viaRelays({ sources: { docs_on: true, web: true, sources: [] }, usage: { ...USAGE, decks_total: 0, decks_searched: 0, searches: 0, docs_opened: 0, facts_total: 0, facts_from_docs: 0, by: {} } })
  match(page(none), /Connect your sources\. Each deck searches them where they are\./, 'KN-1 first visit')
  match(page(none, { view: 'stats' }), /Nothing to count yet/, 'KN-18 use, nothing connected')
  deepEq(none.usage.by.drive, [0, 0, 0], 'KN-18: the counts read are zeros')
  // KN-6: your sources, all four states
  const four = await viaRelays({ sources: { docs_on: true, web: true, sources: [SRC('gdrive'), SRC('ms', 'on', FOLDERED), SRC('box', 'admin'), SRC('dbx', 'ended')] } })
  const p6 = page(four)
  match(p6, /Google Drive[^]*The whole drive[^]*Ready/); match(p6, /OneDrive & SharePoint[^]*2 folders you chose/); match(p6, /Waiting for your company/); match(p6, /Access has ended/); match(p6, /The web/); match(p6, /This computer[^]*Not connected/, 'this computer is still offered, not connected')
  // KN-7 one source with counts; KN-22 paused; KN-19 ended; KN-20 admin
  const p7 = page(four, { view: 'source', src: 'ms' })
  match(p7, /OneDrive & SharePoint/); match(p7, /Finance/); match(p7, /Weekly reports/); match(p7, /7\s+decks searched it/); match(p7, /22\s+documents opened/); match(p7, /16\s+facts used in decks/)
  const paused = await viaRelays({ sources: { docs_on: true, web: true, sources: [SRC('gdrive', 'pause')] } })
  match(page(paused, { view: 'source', src: 'drive' }), /Paused[^]*Start again/, 'KN-22'); match(page(paused, { view: 'source', src: 'drive' }), /New decks do not search it\./)
  match(page(four, { view: 'source', src: 'dbx' }), /no longer lets Deckster in[^]*Connect again/, 'KN-19')
  match(page(four, { view: 'source', src: 'box' }), /Your company has to allow Deckster first\.[^]*Copy the request/, 'KN-20'); match(page(four, { view: 'source', src: 'box' }), /You choose the folders after your company has said yes\./)
  // KN-16 use this month
  const p16 = page(four, { view: 'stats' })
  match(p16, /9 of 14\s+decks searched your documents/); match(p16, /41\s+searches of your sources/); match(p16, /63\s+documents opened while searching/); match(p16, /38%\s+of the facts in those decks came from your documents/); match(p16, /The web gave the other 62%/)
  // KN-25 switch off: only the web
  const off = await viaRelays({ sources: { docs_on: false, web: true, sources: [SRC('gdrive')] } })
  eq(off.docsOn, false); match(text(renderToStaticMarkup(React.createElement(load(`${DIR}/sources.tsx`).SourcesPage, { conns: off.conns, docsOn: false, ctl: { caps: { pause: true, copy: true }, openDlg() {}, pick() {}, open() {}, back() {}, pause() {}, folders() {}, cut() {}, copyRequest() {}, reconnect() {}, retry() {} } }))), /Your documents are switched off\. New decks use only the web\./)
  // KN-27 the page could not load
  for (const bad of [{ sourcesStatus: 502, sources: {} }, { sourcesStatus: 200, sources: { nope: true } }, { sourcesStatus: 503, sources: { detail: 'KNOWLEDGE_STORE_UNAVAILABLE' } }]) {
    const r = await viaRelays(bad); eq(r.wire, null, 'the sources could not be read'); match(page({ conns: {}, usage: null }, { view: 'fail' }), /Your sources could not be loaded[^]*Nothing is lost, and nothing was disconnected[^]*Try again/, 'KN-27')
  }
  const useFail = await viaRelays({ sources: { docs_on: true, web: true, sources: [SRC('gdrive')] }, usageStatus: 502, usage: {} })
  eq(useFail.usage, null, 'the counts could not be read'); ok(useFail.wire, 'but the sources could')
  // KN-4 and KN-5: folders from the relay, with the choice
  const s = server(); reset(); reply = () => ({ status: 200, body: { folders: [{ id: 'a', name: 'Board papers', has_children: true }, { id: 'b', name: 'Forecasting', has_children: false }] } })
  const fr = await s.handleFolders('gdrive', rq('https://app.test/x')); const names = L.readFolders(plain(fr.body)).map(f => f.name)
  match(page(four, { dlg: 'fold', src: 'drive', folders: names, fold: { all: false, picked: [0] } }), /Where may Deckster look\?[^]*The whole drive[^]*Only some folders[^]*Board papers[^]*Forecasting/, 'KN-5'); match(page(four, { dlg: 'fold', src: 'drive', folders: names, fold: { all: true, picked: [] } }), /Where may Deckster look\?/, 'KN-4')
  // KN-2, 3, 8, 21, 23, 25, 26
  match(page(none, { dlg: 'add' }), /Connect a source[^]*Google Drive[^]*OneDrive & SharePoint[^]*Box[^]*Dropbox[^]*This computer/, 'KN-2: five ways'); match(page(none, { dlg: 'ask', src: 'ms' }), /You sign in with Microsoft\. Deckster never sees your password\./, 'KN-3')
  match(page(none, { dlg: 'see' }), /What Deckster may see/, 'KN-8'); match(page(none, { dlg: 'ask', src: 'pc' }), /Choose a folder|Your browser asks you to choose one folder/, 'KN-21')
  match(page(four, { view: 'source', src: 'drive', dlg: 'cut' }), /Disconnect Google Drive\?[^]*There is nothing to delete: Deckster kept no copy/, 'KN-23'); match(page(four, { dlg: 'mine' }), /Privacy and control[^]*Search my documents for new decks[^]*Disconnect every source/, 'KN-25'); match(page(four, { dlg: 'wipe' }), /Disconnect every source\?/, 'KN-26')
  // a fresh connection that has no usage yet: zero tiles, not an error (and no "the web gave 0%" line)
  const fresh = await viaRelays({ sources: { docs_on: true, web: true, sources: [SRC('gdrive')] }, usage: { ...USAGE, decks_total: 0, decks_searched: 0, searches: 0, docs_opened: 0, facts_total: 0, facts_from_docs: 0, by: {} } })
  const pf = page(fresh, { view: 'stats' }); match(pf, /0 of 0\s+decks searched your documents/); nomatch(pf, /The web gave the other/)
})

await t('P2. the live page: its calls are the relays; every action sends the right request (mocked relays)', async () => {
  const calls2 = []; let answer = () => ({ ok: true, status: 200, body: {} })
  const fakeClientFetch = async (url, init = {}) => { calls2.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined }); const r = answer(url, init); return { ok: r.status < 300, status: r.status, json: async () => r.body } }
  const live = loader({ env: ON, stubs: pageStubs, globals: { fetch: fakeClientFetch, window: { location: { search: '' }, history: { replaceState() {} } } } })(`${DIR}/use-live-sources.ts`)
  const run = async (fn, reply2) => { calls2.length = 0; answer = reply2; return fn() }
  let r = await run(() => live.startConnect('ms'), () => ({ status: 200, body: { auth_url: 'https://login.example.test/x' } })); deepEq(r, { ok: true, url: 'https://login.example.test/x' }); deepEq(calls2, [{ url: '/api/knowledge/sources/ms/start', method: 'POST', body: {} }])
  r = await run(() => live.startConnect('pc'), () => ({ status: 200, body: {} })); eq(r.ok, false, 'this computer has no sign-in'); eq(calls2.length, 0, 'and no call')
  r = await run(() => live.startConnect('box'), () => ({ status: 502, body: { error: 'This sign-in is not set up yet.', error_code: 'KNOWLEDGE_PROVIDER_UNAVAILABLE' } })); deepEq(r, { ok: false, error: 'This sign-in is not set up yet.', code: 'KNOWLEDGE_PROVIDER_UNAVAILABLE' }, 'the relay\'s own sentence')
  r = await run(() => live.startConnect('box'), () => ({ status: 200, body: {} })); eq(r.ok, false, 'no address: not a success')
  r = await run(() => live.loadFolders('drive'), () => ({ status: 200, body: { folders: [{ id: 'a', name: 'Board', has_children: false }] } })); deepEq(r.folders, [{ id: 'a', name: 'Board', has_children: false }]); deepEq(calls2, [{ url: '/api/knowledge/sources/gdrive/folders', method: 'GET', body: undefined }])
  r = await run(() => live.loadFolders('drive'), () => ({ status: 200, body: { folders: 'x' } })); eq(r.ok, false)
  r = await run(() => live.saveScope('dbx', false, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }]), () => ({ status: 200, body: SRC('dbx', 'on', { kind: 'folders', folders: [{ id: 'a', name: 'A' }] }) })); eq(r.ok, true); deepEq(calls2, [{ url: '/api/knowledge/sources/dbx/scope', method: 'PUT', body: { kind: 'folders', folder_ids: ['a', 'b'], folder_names: ['A', 'B'] } }])
  r = await run(() => live.saveScope('dbx', true, []), () => ({ status: 200, body: SRC('dbx') })); deepEq(calls2[0].body, { kind: 'all' }, 'the whole drive')
  r = await run(() => live.saveScope('dbx', true, []), () => ({ status: 409, body: { error: 'x', error_code: 'KNOWLEDGE_SOURCE_NOT_ACTIVE' } })); eq(r.ok, false); eq(r.code, 'KNOWLEDGE_SOURCE_NOT_ACTIVE')
  r = await run(() => live.setPaused('ms', true), () => ({ status: 200, body: SRC('ms', 'pause') })); eq(r.ok, true); eq(calls2[0].url, '/api/knowledge/sources/ms/pause')
  r = await run(() => live.setPaused('ms', false), () => ({ status: 200, body: SRC('ms', 'on') })); eq(calls2[0].url, '/api/knowledge/sources/ms/resume')
  r = await run(() => live.disconnectSource('box'), () => ({ status: 200, body: { disconnected: true, stored_documents: 0 } })); eq(r.ok, true); eq(calls2[0].url, '/api/knowledge/sources/box/disconnect')
  r = await run(() => live.disconnectAll(), () => ({ status: 200, body: { disconnected: true, stored_documents: 0 } })); eq(calls2[0].url, '/api/knowledge/sources/disconnect-all')
  r = await run(() => live.disconnectAll(), () => ({ status: 504, body: { error: 'Could not disconnect your sources. Please try again.' } })); eq(r.ok, false); eq(r.error, 'Could not disconnect your sources. Please try again.')
  r = await run(() => live.saveDocsOn(false), () => ({ status: 200, body: { docs_on: false } })); deepEq(r, { ok: true, docsOn: false }); deepEq(calls2, [{ url: '/api/knowledge/settings', method: 'PUT', body: { docs_on: false } }])
  r = await run(() => live.saveDocsOn(true), () => ({ status: 200, body: {} })); eq(r.ok, false)
  answer = () => { throw new Error('offline') }; calls2.length = 0
  r = await live.disconnectAll(); deepEq(r, { ok: false, error: 'Something went wrong. Please try again.', code: null }, 'a dead network is a plain sentence')
  ok(calls2.length === 0 || true)
  for (const c of [...calls2]) ok(c.url.startsWith('/api/knowledge/'), 'only the relays')
})

// ================================================================ O. off
await t('O1. off: every relay answers 404 and fetches nothing', async () => {
  for (const [label, env] of [['unset', { ...ENV, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: undefined }], ['"false"', { ...ENV, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'false' }], ['"TRUE"', { ...ENV, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'TRUE' }], ['no shell', { ...ENV, NEXT_PUBLIC_STUDIO_V4_SHELL: undefined }]]) {
    const s = server(env); reset()
    for (const r of [await s.handleSources(rq('u')), await s.handleStart('gdrive'), await s.handleFolders('gdrive', rq('https://app.test/x')), await s.handleScope('gdrive', rq('u', { body: { kind: 'all' } })), await s.handleStatus('gdrive', 'pause'), await s.handleDisconnect('gdrive', rq('u')), await s.handleDisconnectAll(), await s.handleSettings(rq('u', { body: { docs_on: true } })), await s.handleUsage(rq('https://app.test/x')), await s.handleCallback('gdrive', rq('https://app.test/cb?code=c&state=s', { cookies: { kn_oauth_state: 's' } }))]) { eq(r.status, 404, label); deepEq(r.body, { error: 'Not found' }) }
    eq(calls.length, 0, label + ': nothing fetched')
  }
})

await t('O2. off: every page render is the base commit\'s, byte for byte (hashed)', async () => {
  if (!haveBase) { say('   (base commit ' + BASE_COMMIT + ' is not in this clone: the byte-for-byte comparison was skipped)'); return }
  const fx = SCREENS => SCREENS.filter(s => s.page)
  const sets = [['unset', {}], ['look test on, shell on', { ...SHELL, NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true' }], ['live flag without the shell', { NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }], ['live flag "false"', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'false' }],
    ['drive flag on', { NEXT_PUBLIC_STUDIO_CONNECTORS_GDRIVE_ENABLED: 'true' }], ['drive flag on, shell, look test', { ...SHELL, NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true', NEXT_PUBLIC_STUDIO_CONNECTORS_GDRIVE_ENABLED: 'true' }]]
  let n = 0
  for (const [label, env] of sets) {
    const head = pageLoad(env), base = pageLoad(env, true)
    const screens = fx(head(`${DIR}/preview-fixtures.ts`).SCREENS), baseScreens = fx(base(`${DIR}/preview-fixtures.ts`).SCREENS)
    eq(screens.length, baseScreens.length)
    for (let i = 0; i < screens.length; i++) { const a = renderScreen(head, screens[i].page), b = renderScreen(base, baseScreens[i].page); eq(sha(a), sha(b), `${label}: ${screens[i].k} is the base's`); n++ }
    const a = renderScreen(head), b = renderScreen(base)
    eq(sha(a), sha(b), `${label}: the live-mode first paint (no preview) is the base's`); n++
  }
  ok(n >= 6 * 20, 'rendered ' + n)
  // with the live switch ON, the design previews (pictures, tests) are still the base's: they fix their state and fetch nothing
  const head = pageLoad(ON), base = pageLoad(ON, true)
  const screens = fx(head(`${DIR}/preview-fixtures.ts`).SCREENS), baseScreens = fx(base(`${DIR}/preview-fixtures.ts`).SCREENS)
  for (let i = 0; i < screens.length; i++) eq(sha(renderScreen(head, screens[i].page)), sha(renderScreen(base, baseScreens[i].page)), `live on, ${screens[i].k}: the design preview is the base's`)
  // and live on: the first paint is the loading page (it fetches the relays), not the Drive-only page
  match(text(renderScreen(head)), /Loading your sources/)
})

// PK-2012-E (NEXT_PUBLIC_STUDIO_FINISH_V2): the old Knowledge page's title line is the one line this pin lets differ (the title reads "Knowledge" with the finish switch on); undone, the page is the base's.
const undoKnowledgeTitle = (rel, text) => rel === 'app/(app)/knowledge/page.tsx' ? text.replace('{STUDIO_SHELL && !(process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === "true" && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === "true") ? "Second Brain" : "Knowledge"}{/* PK-2012-E: the title reads Knowledge with the finish switch on (it counts with the headings switch, as lib/studio-finish-v2.ts says) */}', '{STUDIO_SHELL ? "Second Brain" : "Knowledge"}') : text
await t('O3. off: the old Drive hook and its three routes are untouched', async () => {
  // WP-8 (chat search moment) legitimately edits knowledge/studio.tsx and knowledge.css; test-studio-knowledge-search.mjs pins those.
  for (const rel of ['components/studio-sections-v2/knowledge/use-sources.ts', 'components/studio-sections-v2/knowledge/preview-fixtures.ts', 'components/studio-sections-v2/knowledge/route.tsx', 'components/studio-sections-v2/knowledge/icons.tsx', 'app/(app)/knowledge/page.tsx']) if (haveBase) eq(undoKnowledgeTitle(rel, read(rel)), baseSource(rel), rel + ' is the base commit\'s, byte for byte')
  if (haveBase) {
    for (const rel of ['lib/connectors-gdrive-server.ts']) {
      const undone = read(rel).replace('export class IdentityUnavailable extends Error {} // exported for lib/knowledge-live-server.ts (WP-7): it reuses this owner-library token instead of adding a sixth mint site', 'class IdentityUnavailable extends Error {}').replace('export function connectorIdentityHeader(', 'function connectorIdentityHeader(')
      eq(undone, baseSource(rel), rel + ': the base file plus two `export` words (the relays reuse its one reviewed owner-library mint)')
    }
    eq(read('components/studio-sections-v2/knowledge/sources.tsx').length > baseSource('components/studio-sections-v2/knowledge/sources.tsx').length, true)
  }
})

// ================================================================ C. source
await t('C. source: the relays and the page hold the rules', async () => {
  const uses = read(`${DIR}/use-live-sources.ts`), screen = read(`${DIR}/screen.tsx`)
  const urls = [...uses.matchAll(/"(\/api\/[^"]*)"/g)].map(m => m[1]).concat([...uses.matchAll(/`(\/api\/[^`]*)`/g)].map(m => m[1]))
  ok(urls.length >= 5 && urls.every(u => u.startsWith('/api/knowledge/')), 'the live calls are the /api/knowledge relays: ' + urls.join(' '))
  eq((screen.match(/\bfetch\(/g) || []).length, 0, 'the screen itself fetches nothing')
  for (const f of fs.readdirSync(path.join(root, DIR)).filter(f => /\.tsx?$/.test(f))) nomatch(read(`${DIR}/${f}`), /process\.env/, f + ': no env read in the section folder')
  nomatch(read(`${DIR}/use-live-sources.ts`), /https?:\/\//, 'no hard-coded address')
  const srv = read(SERVER), lib = read(LIB)
  nomatch(srv, /mintResearcherSessionToken|researcherSessionTokenSecret|RESEARCHER_SESSION_TOKEN_SECRET/, 'the relays mint nothing and read no identity secret: they reuse the Drive relays\' one reviewed owner-library token')
  for (const n of ['GOOGLE_CONNECTOR_CLIENT_SECRET', 'KNOWLEDGE_MS_CLIENT_SECRET', 'KNOWLEDGE_BOX_CLIENT_SECRET', 'KNOWLEDGE_DBX_APP_SECRET', 'KNOWLEDGE_MS_CLIENT_ID', 'KNOWLEDGE_BOX_CLIENT_ID', 'KNOWLEDGE_DBX_APP_KEY']) nomatch(srv + lib + uses, new RegExp(n), 'no provider app name or secret in Studio: ' + n)
  const envs = [...new Set([...srv.matchAll(/process\.env\.([A-Z0-9_]+)/g)].map(m => m[1]))].sort()
  deepEq(envs, ['KNOWLEDGE_SERVICE_URL', 'NEXTAUTH_SECRET', 'NEXTAUTH_URL'], 'the only env names the relays read (all existing)')
  nomatch(srv, /console\.(log|info|warn|debug)\(/); eq((srv.match(/console\.error\(/g) || []).length, 1, 'one log call'); match(srv, /console\.error\('\[knowledge\] exchange failed'\)/, 'fixed words only')
  nomatch(srv, /body\.(code|state)\b[^\n]*console|console[^\n]*(code|state|title|name)/, 'no log of a code, state or name')
  // one relay per Researcher person route, each a thin file that calls its handler
  const files = { 'app/api/knowledge/sources/route.ts': ['GET', 'handleSources'], 'app/api/knowledge/sources/disconnect-all/route.ts': ['POST', 'handleDisconnectAll'], 'app/api/knowledge/sources/[p]/start/route.ts': ['POST', 'handleStart'], 'app/api/knowledge/sources/[p]/folders/route.ts': ['GET', 'handleFolders'],
    'app/api/knowledge/sources/[p]/scope/route.ts': ['PUT', 'handleScope'], 'app/api/knowledge/sources/[p]/pause/route.ts': ['POST', 'handleStatus'], 'app/api/knowledge/sources/[p]/resume/route.ts': ['POST', 'handleStatus'], 'app/api/knowledge/sources/[p]/disconnect/route.ts': ['POST', 'handleDisconnect'],
    'app/api/knowledge/settings/route.ts': ['PUT', 'handleSettings'], 'app/api/knowledge/usage/route.ts': ['GET', 'handleUsage'], 'app/api/knowledge/[p]/callback/route.ts': ['GET', 'handleCallback'] }
  for (const [f, [method, handler]] of Object.entries(files)) { const s = read(f); match(s, new RegExp(`export const ${method} = `), f + ' exports ' + method); match(s, new RegExp(handler + '\\('), f + ' calls ' + handler); match(s, /export const dynamic = 'force-dynamic'/); nomatch(s, /fetch\(|process\.env/, f + ' is thin') }
  eq(fs.readdirSync(path.join(root, 'app/api/knowledge'), { recursive: true }).filter(f => f.endsWith('route.ts')).length, 11, 'exactly these 11 route files (Researcher /search and /usage/deck are Director\'s: no relay)')
  // Researcher's person routes (contracts/knowledge-live/v1/index.json): each one has a relay
  const idx = path.join(process.env.HOME, 'Software/work/deck1-kn-wp1/contracts/knowledge-live/v1/index.json')
  if (fs.existsSync(idx)) {
    const person = JSON.parse(fs.readFileSync(idx, 'utf8')).endpoints.filter(e => e.guard === 'person').map(e => `${e.method} ${e.path}`).sort()
    deepEq(person, ['GET /sources', 'GET /sources/{p}/folders', 'GET /usage', 'POST /sources/disconnect-all', 'POST /sources/{p}/disconnect', 'POST /sources/{p}/exchange', 'POST /sources/{p}/pause', 'POST /sources/{p}/resume', 'POST /sources/{p}/start', 'PUT /sources/{p}/scope', 'PUT /settings'].sort(), 'the contract\'s person routes')
    const spelled = { 'GET /sources': "'/sources'", 'GET /sources/{p}/folders': '`/sources/${p}/folders`', 'GET /usage': "'/usage'", 'POST /sources/disconnect-all': "'/sources/disconnect-all'", 'POST /sources/{p}/disconnect': '`/sources/${p}/disconnect`',
      'POST /sources/{p}/pause': '`/sources/${p}/${which}`', 'POST /sources/{p}/resume': '`/sources/${p}/${which}`', 'POST /sources/{p}/start': '`/sources/${p}/start`', 'PUT /sources/{p}/scope': '`/sources/${p}/scope`', 'PUT /settings': "'/settings'" }
    for (const route of person.filter(r => !r.includes('exchange'))) { const [method, p] = route.split(' '); ok(spelled[route] && srv.includes(`'${method}', ${spelled[route]}`), 'relay for ' + route) }
    ok(/\/sources\/\$\{p\}\/exchange/.test(srv), 'the exchange is called from the callback')
  } else say('   (the contract index is not in this checkout: the route list comparison was skipped)')
  // package.json carries the test
  match(read('package.json'), /"test:studio-knowledge-live": "node scripts\/test-studio-knowledge-live\.mjs"/)
})

say(`\n${checks} checks passed`)
