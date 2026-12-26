// Knowledge WP-7b: "This computer" as a real source on the Knowledge page (KN-2, KN-3, KN-7, KN-21) and the KN-17 "show the names of my documents" toggle saved to the deck.
//   1. This computer: under NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE AND NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH (no new switch). Nothing is uploaded: the page only calls lib/knowledge-local.ts (the browser's picker and its IndexedDB handle).
//   2. KN-17: NEW switch NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES (lib/studio-knowledge-hide-names.ts), exact "true", Studio v4 shell only, default off. A Studio relay (app/api/studio/knowledge-hide-names)
//      sets and reads Layout's hide_doc_names with the Duplicate-Deck auth pattern (owner-checked edit ticket); the chat card's toggle uses it; a save Layout ignored says so.
// Run: node scripts/test-studio-knowledge-wp7b.mjs   (plain node, offline: the REAL sources transpiled and run with stubs and a tiny hook runner; a fake Layout; no browser, no network, no secret, nothing written)
//   STUDIO_KN_WP7B_BASE=<commit> overrides the base commit the switch-off identity is checked against (default e62e5a0d, the uat head this was built on).
//   S switch   H the relay's handler against a fake Layout   C the client's two calls   U the dialogs and the card   L the local-folder hook   O off: every render is the base's, byte for byte (hashed)   P source-level rules
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { stripChatV2 } from './studio-chat-v2-strip.mjs' // CHAT-V2 (PK-2012-K, after this package): the Studio chat panel's bottom box marks lines in the composer; this pin reads the composer without them
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(root, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_KN_WP7B_BASE || 'e62e5a0d'
const read = rel => stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(root, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const baseSource = rel => { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null } }
const haveBase = baseSource('lib/studio-sections-v2.ts') !== null
const sha = x => crypto.createHash('sha256').update(x).digest('hex').slice(0, 16)
let checks = 0
const count = fn => (...a) => { checks++; return fn(...a) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch)
const deepEq = count((a, b, m) => { const norm = v => (v === undefined ? null : JSON.parse(JSON.stringify(v))); assert.deepEqual(norm(a), norm(b), m) })
const say = (...a) => process.stdout.write(a.join(' ') + '\n')
const t = async (name, fn) => { await fn(); say('ok -', name) }
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------- loader (transpile + vm; @/ to the repo, css ignored, stubs by name)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
function loader({ env = {}, stubs = {}, base = false, globals = {}, react = React } = {}) {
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
      if (spec === 'react') return react
      if (spec === 'react/jsx-runtime') return jsxRuntime
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) { const f = resolve(rel, spec); if (f) return load(f); throw new Error('cannot resolve ' + spec + ' from ' + rel) }
      return nodeRequire(spec)
    }
    vm.runInNewContext(compile(source, rel), { require: req, module: mod, exports: mod.exports, process: { env }, console, URL, URLSearchParams, Buffer, AbortSignal, Response, Headers, fetch: (...a) => globalThis.fetch(...a), setTimeout, clearTimeout, ...globals }, { filename: rel })
    return mod.exports
  }
  return load
}

// ---------------------------------------------------------------- a tiny hook runner (no DOM in this repo's test tooling): enough for useState / useEffect / useRef / useCallback / useMemo / useSyncExternalStore
function hookRunner() {
  const slots = []; let i = 0, dirty = false; const effects = []
  const same = (a, b) => a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]))
  const api = {
    ...React,
    useState: init => { const k = i++; if (!(k in slots)) slots[k] = { v: typeof init === 'function' ? init() : init }; const s = slots[k]; return [s.v, nv => { const v = typeof nv === 'function' ? nv(s.v) : nv; if (!Object.is(v, s.v)) { s.v = v; dirty = true } }] },
    useRef: init => { const k = i++; if (!(k in slots)) slots[k] = { current: init }; return slots[k] },
    useMemo: (fn, deps) => { const k = i++; if (!(k in slots) || !same(slots[k].deps, deps)) slots[k] = { v: fn(), deps }; return slots[k].v },
    useCallback: (fn, deps) => api.useMemo(() => fn, deps),
    useEffect: (fn, deps) => { const k = i++; if (!(k in slots) || !same(slots[k].deps, deps)) { const prev = slots[k]; slots[k] = { deps, cleanup: prev?.cleanup }; effects.push(() => { slots[k].cleanup?.(); const c = fn(); slots[k].cleanup = typeof c === 'function' ? c : undefined }) } },
    useSyncExternalStore: (sub, get) => get(),
  }
  return {
    api,
    /** Render until nothing changes (effects run between renders, promises settle). Returns the last element. */
    async settle(Component, props) {
      let el
      for (let n = 0; n < 20; n++) {
        i = 0; dirty = false; el = Component(props)
        const todo = effects.splice(0); todo.forEach(f => f())
        await new Promise(r => setTimeout(r, 5))
        if (!dirty && !effects.length) { i = 0; el = Component(props); break }
      }
      return el
    },
  }
}

const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const HIDE = 'NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES'
const ON = { ...SHELL, [HIDE]: 'true' }
const HN = 'lib/studio-knowledge-hide-names.ts', HNS = 'lib/studio-knowledge-hide-names-server.ts', ROUTE = 'app/api/studio/knowledge-hide-names/route.ts'
const DIR = 'components/studio-sections-v2/knowledge'

// ================================================================ S. the switch
await t('S. the switch: exact "true", Studio shell only, default off, nobody else\'s switch turns it on', async () => {
  const src = read(HN)
  match(src, /export const STUDIO_KNOWLEDGE_HIDE_NAMES = process\.env\.NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES === 'true'/, 'a literal exact-"true" env read, so Next inlines it')
  match(src, /export const studioKnowledgeHideNamesOn = \(\): boolean => process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_KNOWLEDGE_HIDE_NAMES/)
  const on = env => loader({ env })(HN).studioKnowledgeHideNamesOn()
  eq(on({}), false, 'default off')
  for (const [label, env] of [['flag alone, no shell', { [HIDE]: 'true' }], ['shell alone', SHELL], ['"false"', { ...SHELL, [HIDE]: 'false' }], ['"TRUE"', { ...SHELL, [HIDE]: 'TRUE' }], ['"1"', { ...SHELL, [HIDE]: '1' }], ['empty', { ...SHELL, [HIDE]: '' }], [' true', { ...SHELL, [HIDE]: ' true' }],
    ['the live switch alone', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }], ['the search switch alone', { ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' }]]) eq(on(env), false, label)
  eq(on(ON), true, 'on: exact "true" with the shell')
  eq(on({ ...ON, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }), true, 'the live switch does not change it')
  // "This computer" has NO new switch: it is the live switch AND the search switch, both existing
  const sw = env => loader({ env })('lib/knowledge-local-entry.ts').knowledgeLocalEntryOn()
  eq(sw({ ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true', NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' }), true)
  eq(sw({ ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }), false); eq(sw({ ...SHELL, NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' }), false)
  if (haveBase) ok(read('lib/studio-sections-v2.ts') === baseSource('lib/studio-sections-v2.ts'), 'the existing switch file is not touched')
  if (haveBase) ok(read('lib/knowledge-local.ts') === baseSource('lib/knowledge-local.ts') && read('lib/studio-knowledge-search.ts') === baseSource('lib/studio-knowledge-search.ts'), 'WP-8\'s two libraries are not touched')
})

// ================================================================ H. the relay's handler against a fake Layout
const TOKEN = 'lst-test-service-token', TICKET = 'tkt-test-viewer-ticket-abc'
const SECRETS = [TOKEN, TICKET]
const SESSION = { userId: 'u1', status: 'active', finalPresentationId: 'deckF', strawmanPresentationId: 'deckS', blankPresentationId: null }
function fakeLayout({ switchOn = true, ticketStatus = 200, putStatus, getStatus = 200, throwOn, decks = {}, bodyOf } = {}) {
  const calls = []
  const store = { ...decks }
  const fetchFn = async (url, init = {}) => {
    const u = String(url), method = init.method || 'GET', headers = init.headers || {}
    calls.push({ url: u, method, headers, body: init.body ? JSON.parse(init.body) : undefined })
    if (throwOn && throwOn(u, method)) throw new Error('socket hang up ' + TICKET)
    const id = decodeURIComponent(u.split('/api/presentations/')[1].split(/[/?]/)[0])
    if (u.includes('/viewer-ticket')) return new Response(JSON.stringify(ticketStatus === 200 ? { ticket: TICKET, expires_in: 600, url: 'https://layout.test/p/' + id } : { detail: 'no' }), { status: ticketStatus })
    if (method === 'PUT') {
      if (putStatus) return new Response('{}', { status: putStatus })
      if (!switchOn) return new Response(JSON.stringify({ detail: 'No fields to update' }), { status: 400 }) // Layout with its own switch off: the field is dropped, nothing is left to update
      store[id] = { ...(store[id] || {}), metadata: { ...((store[id] || {}).metadata || {}), hide_doc_names: JSON.parse(init.body).hide_doc_names } }
      return new Response(JSON.stringify({ success: true }), { status: 200 })
    }
    if (getStatus !== 200) return new Response('{}', { status: getStatus })
    return new Response(JSON.stringify(bodyOf ? bodyOf(id, store) : { id, title: 'Q3 Board Pack CONFIDENTIAL', ...(store[id] || {}), metadata: store[id]?.metadata ?? {}, slides: [] }), { status: 200 })
  }
  return { calls, store, fetchFn }
}
const loggedLines = []
for (const m of ['log', 'info', 'warn', 'error', 'debug']) console[m] = (...a) => { loggedLines.push(a.map(String).join(' ')) }
const hnsLoad = (env = ON) => loader({ env })(HNS)
const mkDeps = (layout, over = {}) => ({ verifyUserId: async () => 'u1', findSession: async () => SESSION, layoutServiceToken: () => TOKEN, layoutBaseUrl: () => 'https://layout.test/', fetch: layout.fetchFn, ...over })
const noSecrets = (v, label) => { const s = JSON.stringify(v); for (const x of SECRETS) ok(!s.includes(x), label + ': no ticket or service token') }

await t('H1. off: 404 before anything is read or fetched', async () => {
  for (const env of [{}, { [HIDE]: 'true' }, { ...SHELL, [HIDE]: 'false' }, { ...SHELL, [HIDE]: 'TRUE' }]) {
    const L = fakeLayout(); let touched = 0
    const deps = mkDeps(L, { verifyUserId: async () => { touched++; return 'u1' }, findSession: async () => { touched++; return SESSION } })
    for (const [m, input] of [['GET', { sessionId: 's1' }], ['PUT', { sessionId: 's1', hide: true }]]) { const r = await hnsLoad(env).handleHideNames(m, input, deps); eq(r.status, 404, JSON.stringify(env)); deepEq(r.body, { error: 'Not found' }) }
    eq(L.calls.length + touched, 0, 'nothing fetched, nothing looked up')
  }
})

await t('H2. requests that cannot be read, a stranger, a deleted chat, a chat with no deck: refused before Layout is called', async () => {
  const H = hnsLoad()
  for (const [label, m, input] of [['no session', 'GET', {}], ['not a string', 'GET', { sessionId: 5 }], ['bad characters', 'GET', { sessionId: '../x' }], ['empty', 'GET', { sessionId: '' }], ['too long', 'GET', { sessionId: 'a'.repeat(300) }],
    ['PUT without hide', 'PUT', { sessionId: 's1' }], ['PUT hide a string', 'PUT', { sessionId: 's1', hide: 'true' }], ['PUT hide 1', 'PUT', { sessionId: 's1', hide: 1 }]]) {
    const L = fakeLayout(); const r = await H.handleHideNames(m, input, mkDeps(L)); eq(r.status, 400, label); eq(L.calls.length, 0, label)
  }
  let L = fakeLayout(); let r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { verifyUserId: async () => null })); eq(r.status, 401); eq(L.calls.length, 0)
  L = fakeLayout(); r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { verifyUserId: async () => { throw new Error('db') } })); eq(r.status, 503)
  L = fakeLayout(); r = await H.handleHideNames('PUT', { sessionId: 's1', hide: true }, mkDeps(L, { findSession: async () => ({ ...SESSION, userId: 'someone-else' }) })); eq(r.status, 404, 'not the owner of the chat'); deepEq(r.body, { error: 'Not found' }); eq(L.calls.length, 0)
  L = fakeLayout(); r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { findSession: async () => null })); eq(r.status, 404); eq(L.calls.length, 0)
  L = fakeLayout(); r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { findSession: async () => ({ ...SESSION, status: 'deleted' }) })); eq(r.status, 404); eq(L.calls.length, 0)
  L = fakeLayout(); r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { findSession: async () => { throw new Error('db') } })); eq(r.status, 503)
  L = fakeLayout(); r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { findSession: async () => ({ userId: 'u1', finalPresentationId: null, strawmanPresentationId: '', blankPresentationId: null }) })); eq(r.status, 404); eq(r.body.error_code, 'NO_DECK'); eq(L.calls.length, 0)
  for (const over of [{ layoutServiceToken: () => null }, { layoutBaseUrl: () => null }, { layoutBaseUrl: () => { throw new Error('no url') } }]) { L = fakeLayout(); r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, over)); eq(r.status, 503, 'not configured'); eq(L.calls.length, 0) }
})

await t('H3. GET: Layout\'s own owner ticket (service token + user id), then the deck read with the ticket ONLY; the answer is { hide } and nothing else', async () => {
  const H = hnsLoad()
  for (const [stored, want] of [[{ metadata: { hide_doc_names: true } }, true], [{ metadata: { hide_doc_names: false } }, false], [{ metadata: {} }, false], [{ metadata: { hide_doc_names: 'true' } }, true], [{ hide_doc_names: true }, true], [{ metadata: { hide_doc_names: 'yes' } }, false], [{ metadata: { hide_doc_names: 1 } }, false]]) {
    const L = fakeLayout({ decks: { deckF: stored } }); const r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L))
    eq(r.status, 200); deepEq(r.body, { hide: want }, JSON.stringify(stored)); noSecrets(r, 'answer')
    eq(L.calls.length, 2); deepEq(L.calls[0], { url: 'https://layout.test/api/presentations/deckF/viewer-ticket?scope=edit', method: 'POST', headers: { 'X-Layout-Service-Token': TOKEN, 'X-Deckster-User-Id': 'u1' }, body: undefined }, 'the ticket call is the Duplicate-Deck one')
    deepEq(L.calls[1], { url: 'https://layout.test/api/presentations/deckF', method: 'GET', headers: { 'X-Layout-Viewer-Ticket': TICKET }, body: undefined }, 'the deck read carries the ticket only')
  }
  // the first deck the chat holds is the one read: final, else strawman, else blank, else the id inside a stored viewer address
  const pick = async session => { const L = fakeLayout(); await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(L, { findSession: async () => session })); return L.calls[0]?.url.split('/api/presentations/')[1].split('/')[0] }
  eq(await pick({ userId: 'u1', finalPresentationId: 'F', strawmanPresentationId: 'S' }), 'F'); eq(await pick({ userId: 'u1', strawmanPresentationId: 'S', blankPresentationId: 'B' }), 'S'); eq(await pick({ userId: 'u1', blankPresentationId: 'B' }), 'B')
  eq(await pick({ userId: 'u1', finalPresentationUrl: 'https://layout.test/p/fromUrl?x=1' }), 'fromUrl', 'an id kept only as a viewer address')
  deepEq(H.sessionDeckIds({ userId: 'u1', finalPresentationId: 'A', strawmanPresentationId: 'A', blankPresentationId: 'B' }), ['A', 'B'], 'no repeats')
  deepEq(H.sessionDeckIds({ userId: 'u1', finalPresentationId: 'bad id!', strawmanPresentationId: 'ok' }), ['ok'], 'an id Layout would not accept is dropped')
})

await t('H4. PUT: sets the field on every deck the chat holds, reads back, and says saved only when the read-back is what was asked', async () => {
  const H = hnsLoad()
  let L = fakeLayout(); let r = await H.handleHideNames('PUT', { sessionId: 's1', hide: true }, mkDeps(L))
  deepEq(r, { status: 200, body: { hide: true, saved: true } }); noSecrets(r, 'answer')
  deepEq(Object.keys(L.store).sort(), ['deckF', 'deckS'], 'both decks of the chat'); eq(L.store.deckF.metadata.hide_doc_names, true); eq(L.store.deckS.metadata.hide_doc_names, true)
  const puts = L.calls.filter(c => c.method === 'PUT'); eq(puts.length, 2)
  for (const p of puts) { deepEq(p.body, { hide_doc_names: true }, 'the body is exactly the field'); deepEq(p.headers, { 'Content-Type': 'application/json', 'X-Layout-Viewer-Ticket': TICKET }, 'ticket only: no service token on a deck call') }
  r = await H.handleHideNames('PUT', { sessionId: 's1', hide: false }, mkDeps(L)); deepEq(r.body, { hide: false, saved: true }, 'and back again')
  // Layout with its own switch off drops the field: the PUT is refused with "No fields to update", the read-back is what it was: NOT saved
  L = fakeLayout({ switchOn: false, decks: { deckF: { metadata: {} }, deckS: { metadata: {} } } }); r = await H.handleHideNames('PUT', { sessionId: 's1', hide: true }, mkDeps(L)); deepEq(r, { status: 200, body: { hide: false, saved: false } }, 'Layout ignored it: read-back false, saved false')
  r = await H.handleHideNames('PUT', { sessionId: 's1', hide: false }, mkDeps(L)); deepEq(r.body, { hide: false, saved: false }, 'asking for what is already there still says it was not saved when Layout refused the write')
  // a read-back that disagrees (a write that did not stick) is not saved either, even when the PUT said 200
  L = fakeLayout({ bodyOf: () => ({ metadata: {} }) }); r = await H.handleHideNames('PUT', { sessionId: 's1', hide: true }, mkDeps(L)); deepEq(r.body, { hide: false, saved: false })
  // the second deck failing to take it is not saved (the first one is the one reported)
  L = fakeLayout(); const ticket2 = L.fetchFn; r = await H.handleHideNames('PUT', { sessionId: 's1', hide: true }, mkDeps(L, { fetch: async (u, i) => (String(u).includes('/deckS/viewer-ticket') ? new Response('{}', { status: 403 }) : ticket2(u, i)) })); deepEq(r.body, { hide: true, saved: false }, 'deckS refused the ticket')
  // one deck only
  L = fakeLayout(); r = await H.handleHideNames('PUT', { sessionId: 's1', hide: true }, mkDeps(L, { findSession: async () => ({ userId: 'u1', blankPresentationId: 'only' }) })); deepEq(r.body, { hide: true, saved: true }); deepEq(Object.keys(L.store), ['only'])
})

await t('H5. Layout trouble: not the owner, down, a server error: a plain sentence, no secret, never a log line with a title or a ticket', async () => {
  const H = hnsLoad()
  loggedLines.length = 0
  for (const [label, opts, m, input, status] of [['ticket refused (not the owner)', { ticketStatus: 403 }, 'GET', { sessionId: 's1' }, 404], ['ticket missing deck', { ticketStatus: 404 }, 'PUT', { sessionId: 's1', hide: true }, 404],
    ['Layout down (ticket)', { throwOn: u => u.includes('viewer-ticket') }, 'GET', { sessionId: 's1' }, 502], ['Layout down (read)', { throwOn: (u, m) => m === 'GET' && !u.includes('viewer-ticket') }, 'GET', { sessionId: 's1' }, 502],
    ['read 500', { getStatus: 500 }, 'GET', { sessionId: 's1' }, 502], ['put 500', { putStatus: 500 }, 'PUT', { sessionId: 's1', hide: true }, 502], ['put 502', { putStatus: 502 }, 'PUT', { sessionId: 's1', hide: true }, 502],
    ['deck answer is not JSON', { bodyOf: () => '<html>' }, 'GET', { sessionId: 's1' }, 502]]) {
    const L = fakeLayout(opts); const r = await H.handleHideNames(m, input, mkDeps(L))
    eq(r.status, status, label); ok(typeof r.body.error === 'string' && r.body.error.length > 0 && r.body.error.length < 120, label + ': a plain sentence'); noSecrets(r, label); ok(!JSON.stringify(r).includes('CONFIDENTIAL') && !JSON.stringify(r).includes('hang up'), label + ': nothing from Layout passes through')
  }
  eq(loggedLines.length, 0, 'nothing is logged at all')
  // an answer that is too large is unusable, not read
  const big = fakeLayout({ bodyOf: () => ({ metadata: {}, pad: 'x'.repeat(100) }) }); const f = big.fetchFn
  const r = await H.handleHideNames('GET', { sessionId: 's1' }, mkDeps(big, { fetch: async (u, i) => { const res = await f(u, i); return String(u).includes('viewer-ticket') ? res : new Response(res.body, { status: 200, headers: { 'content-length': String(40 * 1024 * 1024) } }) } })); eq(r.status, 502, 'a 40 MB deck answer is refused')
})

// ================================================================ C. the client's two calls
await t('C. the client: reads and saves through the relay only; anything unreadable is "no" (the card keeps its Coming-soon tag)', async () => {
  const calls = []; let answer = () => ({ status: 200, body: { hide: true } })
  const fakeFetch = async (url, init = {}) => { calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : undefined }); const r = answer(); return { ok: r.status < 300, status: r.status, json: async () => { if (r.bad) throw new Error('not json'); return r.body } } }
  const C = loader({ env: ON })(HN)
  deepEq(await C.readHideNames('s 1/x', fakeFetch), { ok: true, hide: true }); deepEq(calls, [{ url: '/api/studio/knowledge-hide-names?session=s%201%2Fx', method: 'GET', body: undefined }], 'the session id is encoded')
  for (const [label, a] of [['500', { status: 500, body: { hide: true } }], ['no hide', { status: 200, body: {} }], ['hide a string', { status: 200, body: { hide: 'true' } }], ['an array', { status: 200, body: [true] }], ['not json', { status: 200, bad: true }]]) { answer = () => a; deepEq(await C.readHideNames('s1', fakeFetch), { ok: false }, 'read: ' + label) }
  answer = () => { throw new Error('offline') }; deepEq(await C.readHideNames('s1', fakeFetch), { ok: false }, 'offline')
  calls.length = 0; answer = () => ({ status: 200, body: { hide: true, saved: true } }); deepEq(await C.saveHideNames('s1', true, fakeFetch), { ok: true, hide: true, saved: true }); deepEq(calls, [{ url: '/api/studio/knowledge-hide-names', method: 'PUT', body: { session_id: 's1', hide: true } }])
  answer = () => ({ status: 200, body: { hide: false, saved: false } }); deepEq(await C.saveHideNames('s1', true, fakeFetch), { ok: true, hide: false, saved: false }, 'Layout ignored it')
  answer = () => ({ status: 200, body: { hide: false, saved: true } }); deepEq(await C.saveHideNames('s1', true, fakeFetch), { ok: true, hide: false, saved: false }, 'a "saved" that does not match what was asked is not saved')
  for (const a of [{ status: 502, body: { error: 'x' } }, { status: 200, body: { hide: true } }, { status: 200, body: { saved: true } }]) { answer = () => a; eq((await C.saveHideNames('s1', true, fakeFetch)).ok, false) }
  answer = () => { throw new Error('offline') }; eq((await C.saveHideNames('s1', true, fakeFetch)).ok, false)
  for (const c of calls) ok(c.url.startsWith('/api/studio/knowledge-hide-names'), 'only the relay')
})

// ================================================================ U. the dialogs and the card
const pageStubs = { 'next/link': { __esModule: true, default: p => React.createElement('a', { href: p.href, className: p.className }, p.children) }, 'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) } }
const FACT = (id, src = 'drive') => ({ id, s: `Fact ${id}.`, src, doc: `Doc ${id}.pdf, page 1`, why: 'Fits', big: '1', cap: 'cap' })
const FOUND = s => ({ type: 'knowledge_search', session_id: s, phase: 'found', lanes: [{ source: 'drive', label: 'Google Drive', state: 'ok', pct: 100, line: '' }], facts: [FACT('f1'), FACT('f2', 'web')], missing: [], failed: false })

await t('U1. the "Before you share it" dialog: the note shows under the switch only when given; without it the markup is the base\'s', async () => {
  const load = loader({ env: {}, stubs: pageStubs })
  const Studio = load(`${DIR}/studio.tsx`)
  const props = { stage: 'found', brief: 'b', facts: [FACT('f1'), FACT('f2', 'web')], share: true, dlg: 'pub' }
  const draw = p => renderToStaticMarkup(React.createElement(Studio.Sv2StudioMoment, p))
  match(text(draw(props)), /Show the names of my documents[^]*Coming soon/, 'no handler: the Coming-soon tag, as today')
  const withSwitch = draw({ ...props, showNames: true, on: { names: () => undefined } })
  match(withSwitch, /role="switch" aria-checked="true"/); nomatch(text(withSwitch), /Could not be saved/)
  const off = draw({ ...props, showNames: false, on: { names: () => undefined }, namesNote: 'Could not be saved. Readers will still see the names of your documents.' })
  match(off, /role="switch" aria-checked="false"/); match(off, /<p class="mu sm" role="alert"[^>]*>Could not be saved\. Readers will still see the names of your documents\.<\/p>/); match(text(off), /Readers see "Company document"\./)
  // a note with no switch handler is still only a line, and an absent note adds nothing
  eq(draw({ ...props, showNames: true, on: { names: () => undefined }, namesNote: undefined }), withSwitch)
  if (haveBase) {
    const base = loader({ env: {}, stubs: pageStubs, base: true })(`${DIR}/studio.tsx`)
    const fx = load(`${DIR}/preview-fixtures.ts`).SCREENS.filter(s => s.studio)
    eq(fx.length, 8)
    for (const s of fx) for (const dark of [false, true]) eq(sha(renderToStaticMarkup(React.createElement(Studio.Sv2StudioMomentFrame, { ...s.studio, dark }))), sha(renderToStaticMarkup(React.createElement(base.Sv2StudioMomentFrame, { ...s.studio, dark }))), `${s.k} dark=${dark}: the base's markup`)
    for (const p of [props, { ...props, showNames: true, on: { names: () => undefined } }, { ...props, dlg: 'pub', showNames: false, on: { names: () => undefined } }]) eq(sha(draw(p)), sha(renderToStaticMarkup(React.createElement(base.Sv2StudioMoment, p))), 'the pub dialog without a note is the base\'s')
  }
})

await t('U2. the AskDialog for this computer: the plain no-picker line only when asked; otherwise today\'s Coming-soon notice', async () => {
  const D = loader({ env: {}, stubs: pageStubs })(`${DIR}/dialogs.tsx`)
  const draw = p => renderToStaticMarkup(React.createElement(D.AskDialog, { src: 'pc', canContinue: false, onContinue() {}, onClose() {}, ...p }))
  match(text(draw({})), /Coming soon[^]*Choosing a folder on this computer/); nomatch(draw({}), /cannot choose a folder/)
  match(text(draw({ noPicker: true })), /This browser cannot choose a folder\. Open Deckster in Chrome or Edge to connect this computer\./); nomatch(draw({ noPicker: true }), /Coming soon/)
  match(text(draw({ canContinue: true, noPicker: true })), /Choose a folder/, 'with a picker the button shows and the line does not'); nomatch(draw({ canContinue: true }), /cannot choose a folder/)
  nomatch(text(draw({ src: 'ms', noPicker: true })), /cannot choose a folder/, 'another source: unchanged'); match(text(draw({ src: 'ms', noPicker: true })), /Coming soon/)
  if (haveBase) { const B = loader({ env: {}, stubs: pageStubs, base: true })(`${DIR}/dialogs.tsx`); for (const p of [{}, { src: 'ms' }, { canContinue: true }, { src: 'drive', canContinue: true }]) eq(sha(draw(p)), sha(renderToStaticMarkup(React.createElement(B.AskDialog, { src: 'pc', canContinue: false, onContinue() {}, onClose() {}, ...p }))), 'base markup ' + JSON.stringify(p)) }
})

await t('U3. the chat card (host): off, the props are today\'s and nothing is fetched; on, the toggle reads, saves, and says when it could not', async () => {
  let fetches = []; let layoutState = { hide: false }; let ignore = false
  globalThis.fetch = async (url, init = {}) => {
    fetches.push({ url: String(url), method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined })
    if ((init.method || 'GET') === 'PUT') { const b = JSON.parse(init.body); if (!ignore) layoutState = { hide: b.hide }; return { ok: true, status: 200, json: async () => ({ hide: layoutState.hide, saved: !ignore }) } }
    return { ok: true, status: 200, json: async () => ({ hide: layoutState.hide }) }
  }
  const run = async env => {
    const runner = hookRunner()
    const stubs = { ...pageStubs, 'react': runner.api, '@/components/studio-sections-v2/knowledge/studio': { Sv2StudioMoment: () => null } }
    const w = loader({ env: { ...env, NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' }, stubs, react: runner.api })
    const Host = w('components/builder/studio-knowledge-search.tsx').default, store = w('lib/studio-knowledge-search.ts')
    return { runner, Host, store, render: async () => { const el = await runner.settle(Host, {}); return { el, props: el ? el.props.children.props : undefined } } }
  }
  // off: today's props exactly, and no request
  const off = await run({ ...SHELL }); off.store.knowledgeSearchFrame(FOUND('s1'), 's1')
  let o = await off.render(); ok(o.props, 'the found card shows'); eq(fetches.length, 0, 'off: nothing is requested'); eq(o.props.showNames, undefined); eq(o.props.namesNote, undefined); eq(o.props.on.names, undefined, 'off: no names handler, so the Coming-soon tag stays')
  ok(Object.keys(o.props.on).sort().join() === 'keepOld,toggle', 'off: the handlers are WP-8\'s two')
  // on
  const on = await run(ON); on.store.knowledgeSearchFrame(FOUND('s1'), 's1')
  let r = await on.render(); eq(fetches.length, 1); deepEq(fetches[0], { url: '/api/studio/knowledge-hide-names?session=s1', method: 'GET', body: undefined }, 'one read when the found facts show')
  eq(r.props.showNames, true, 'hide is false in Layout: the names are shown'); eq(typeof r.props.on.names, 'function'); eq(r.props.namesNote, undefined)
  r.props.on.names(); await new Promise(res => setTimeout(res, 20)); r = await on.render()
  deepEq(fetches[1], { url: '/api/studio/knowledge-hide-names', method: 'PUT', body: { session_id: 's1', hide: true } }, 'the toggle asks to hide'); eq(r.props.showNames, false, 'saved: the switch reads off'); eq(r.props.namesNote, undefined)
  r.props.on.names(); await new Promise(res => setTimeout(res, 20)); r = await on.render(); deepEq(fetches[2].body, { session_id: 's1', hide: false }); eq(r.props.showNames, true)
  // Layout ignores the write (its own switch off): the read-back is unchanged and the card says so
  ignore = true; r.props.on.names(); await new Promise(res => setTimeout(res, 20)); r = await on.render()
  eq(r.props.showNames, true, 'unchanged'); eq(r.props.namesNote, 'Could not be saved. Readers will still see the names of your documents.')
  // a read that fails leaves today's card
  fetches = []; globalThis.fetch = async () => { throw new Error('offline') }
  const dead = await run(ON); dead.store.knowledgeSearchFrame(FOUND('s2'), 's2'); const d = await dead.render(); eq(d.props.on.names, undefined, 'a failed read: Coming soon as today'); eq(d.props.showNames, undefined)
  // another chat: the held value is not carried over
  globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => ({ hide: true }) })
  const two = await run(ON); two.store.knowledgeSearchFrame(FOUND('s3'), 's3'); r = await two.render(); eq(r.props.showNames, false, 's3: hidden')
  two.store.knowledgeSearchSession('other'); two.store.knowledgeSearchFrame(FOUND('s4'), 's4'); globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ hide: false }) }); r = await two.render(); eq(r.props.showNames, true, 's4: its own value, not s3\'s')
  // a search without a document source shows no card at all, and asks nothing
  fetches = []; globalThis.fetch = async (u, i) => { fetches.push(String(u)); return { ok: true, status: 200, json: async () => ({ hide: false }) } }
  const none = await run(ON); none.store.knowledgeSearchFrame({ ...FOUND('s5'), lanes: [{ source: 'web', label: 'The web', state: 'ok', pct: 100, line: '' }], facts: [FACT('w', 'web')] }, 's5'); const n = await none.render(); eq(n.props, undefined); eq(fetches.length, 0)
  // a searching card (not the found one) does not read yet
  const look = await run(ON); look.store.knowledgeSearchFrame({ ...FOUND('s6'), phase: 'searching', facts: [] }, 's6'); await look.render(); eq(fetches.length, 0, 'only the found stage reads')
})

// ================================================================ L. the local-folder hook (the browser's own folder; nothing sent anywhere)
await t('L. useLocalFolder: reads the handle, chooses with the picker, pauses, forgets; disabled, it touches nothing', async () => {
  const calls = []; let folder = null, supported = true
  const knowledgeLocal = {
    getLocalFolder: async () => { calls.push('get'); return folder }, localFolderSupported: () => supported,
    chooseLocalFolder: async () => { calls.push('choose'); if (!supported) return null; folder = { name: 'Stores', paused: false }; return { name: 'Stores' } },
    setLocalFolderPaused: async p => { calls.push('pause:' + p); if (folder) folder = { ...folder, paused: p } }, forgetLocalFolder: async () => { calls.push('forget'); folder = null },
  }
  const make = async enabled => { const runner = hookRunner(); const w = loader({ env: {}, stubs: { '@/lib/knowledge-local': knowledgeLocal }, react: runner.api }); const hook = w(`${DIR}/use-local-folder.ts`).useLocalFolder; let cur; const C = () => { cur = hook(enabled); return null }; await runner.settle(C, {}); return { get: () => cur, again: () => runner.settle(C, {}) } }
  let h = await make(true)
  deepEq({ supported: h.get().supported, folder: h.get().folder }, { supported: true, folder: null }); deepEq(calls, ['get'], 'one read of the handle, nothing else')
  eq(await h.get().choose(), true); await h.again(); deepEq(h.get().folder, { name: 'Stores', paused: false }); eq(calls.includes('choose'), true)
  await h.get().pause(true); await h.again(); deepEq(h.get().folder, { name: 'Stores', paused: true })
  await h.get().pause(false); await h.again(); eq(h.get().folder.paused, false)
  await h.get().forget(); await h.again(); eq(h.get().folder, null)
  supported = false; calls.length = 0; h = await make(true); eq(h.get().supported, false, 'no picker in this browser'); eq(await h.get().choose(), false)
  supported = true; calls.length = 0; folder = { name: 'X', paused: false }; h = await make(false)
  deepEq(calls, [], 'disabled: the handle is not even read'); eq(h.get().folder, null); eq(h.get().supported, false)
})

// ================================================================ O. off: every render is the base's, byte for byte (hashed)
const pageLoad = (env, base = false) => loader({ env, stubs: pageStubs, base })
const renderScreen = (load, preview) => renderToStaticMarkup(React.createElement(load(`${DIR}/screen.tsx`).Sv2KnowledgeScreen, preview === undefined ? undefined : { preview }))
await t('O. off (and on, at first paint): the Knowledge page renders what the base commit renders, for every design screen and the live first paint (hashed)', async () => {
  if (!haveBase) { say('   (base commit ' + BASE_COMMIT + ' is not in this clone: the byte-for-byte comparison was skipped)'); return }
  const LIVE = { NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true' }, SEARCH = { NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' }
  const sets = [['unset', {}], ['shell only', SHELL], ['hide-names on, no shell', { [HIDE]: 'true' }], ['hide-names on', ON], ['live', { ...SHELL, ...LIVE }], ['live + search', { ...SHELL, ...LIVE, ...SEARCH }], ['live + search + hide-names', { ...ON, ...LIVE, ...SEARCH }],
    ['look test + live + search', { ...SHELL, ...LIVE, ...SEARCH, NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true' }], ['drive flag', { ...SHELL, NEXT_PUBLIC_STUDIO_CONNECTORS_GDRIVE_ENABLED: 'true' }]]
  let n = 0
  for (const [label, env] of sets) {
    const head = pageLoad(env), base = pageLoad(env, true)
    const screens = head(`${DIR}/preview-fixtures.ts`).SCREENS.filter(s => s.page), baseScreens = base(`${DIR}/preview-fixtures.ts`).SCREENS.filter(s => s.page)
    eq(screens.length, baseScreens.length); ok(screens.length >= 15, "screens " + screens.length)
    for (let i = 0; i < screens.length; i++) { eq(sha(renderScreen(head, screens[i].page)), sha(renderScreen(base, baseScreens[i].page)), `${label}: ${screens[i].k} is the base's`); n++ }
    eq(sha(renderScreen(head)), sha(renderScreen(base)), `${label}: the live first paint is the base's`); n++
  }
  ok(n >= 9 * 15, 'rendered ' + n)
  // the sources page itself, with a connected folder shown the way the screen builds it, is a page the base can draw too (nothing new in the markup vocabulary)
  const H = pageLoad({ ...SHELL, ...LIVE, ...SEARCH }), B = pageLoad({ ...SHELL, ...LIVE, ...SEARCH }, true)
  const pc = { sources: { view: 'sources', conns: { drive: { st: 'on', scope: { kind: 'all' } }, pc: { st: 'on', scope: { kind: 'folders', names: ['Stores'] } } } }, source: { view: 'source', src: 'pc', conns: { pc: { st: 'pause', scope: { kind: 'folders', names: ['Stores'] } } } } }
  for (const [k, p] of Object.entries(pc)) { const a = renderScreen(H, p), b = renderScreen(B, p); eq(sha(a), sha(b), 'a connected folder is drawn by the base\'s own components: ' + k) }
  match(text(renderScreen(H, pc.sources)), /This computer[^]*1 folder you chose[^]*Ready/); match(text(renderScreen(H, pc.source)), /This computer[^]*Paused[^]*Start again[^]*Stores/)
})

// ================================================================ P. source-level rules
await t('P. source: what the new code may and may not do', async () => {
  const screen = read(`${DIR}/screen.tsx`), hook = read(`${DIR}/use-local-folder.ts`), host = read('components/builder/studio-knowledge-search.tsx'), hn = read(HN), hns = read(HNS), route = read(ROUTE)
  // this computer: no new switch, no new env name, no upload, nothing sent
  match(screen, /const localOn = knowledgeLocalEntryOn\(\)/); match(read('lib/knowledge-local-entry.ts'), /studioKnowledgeLiveOn\(\) && studioKnowledgeSearchOn\(\)/, 'the live switch AND the search switch, both existing')
  nomatch(hook + screen, /process\.env/, 'no env read in the section folder'); nomatch(hook, /\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|FormData/, 'the folder hook sends nothing anywhere')
  match(hook, /from "@\/lib\/knowledge-local"/); ok(!/showDirectoryPicker/.test(hook + screen), 'the picker is only reached through the WP-8 library')
  match(screen, /const chosen = await local\.choose\(\)/); match(screen, /const connect = async \(k: SrcKey\) => \{\n    if \(!live\) return\n    if \(!liveOn\) \{ if \(k === "drive"\) start\(\); return \}\n    if \(k === "pc" && localOn\) \{ await chooseFolder\(\); return \}/, 'the picker is called before any other await in the click')
  // KN-17: the card file and the relay
  nomatch(host, /process\.env|\bfetch\s*\(|https?:\/\//, 'the card file reads no env and fetches nothing itself'); match(host, /from "@\/lib\/studio-knowledge-hide-names"/)
  nomatch(hn, /\bimport\b/, 'the client library is import-free')
  const envs = [...new Set([...(hn + hns + route).matchAll(/process\.env\.([A-Z0-9_]+)/g)].map(m => m[1]))].sort()
  deepEq(envs, ['LAYOUT_SERVICE_TOKEN', 'NEXT_PUBLIC_STUDIO_KNOWLEDGE_HIDE_NAMES', 'NEXT_PUBLIC_STUDIO_V4_SHELL'], 'the only env names (the first is the one Duplicate Deck and the ticket route read; the others are the shell and this switch)')
  nomatch(hns + route, /console\./, 'the relay logs nothing'); nomatch(hns + route, /mintResearcherSessionToken|researcherSessionTokenSecret|createHmac|jsonwebtoken|\bsign\(/, 'no token is minted here: Layout\'s own ticket is asked for, as Duplicate Deck does')
  match(hns, /viewer-ticket\?scope=edit/); match(hns, /'X-Layout-Service-Token': token, 'X-Deckster-User-Id'/); match(hns, /'X-Layout-Viewer-Ticket': ticket/)
  deepEq([...hns.matchAll(/status: 200, body: (\{[^}]*\})/g)].map(m => m[1]), ['{ hide: await readBack(ids[0], ticket) }', '{ hide: primary, saved: allOk && primary === want }'], 'the only two answers the relay gives: hide, and hide with saved')
  match(route, /export async function GET/); match(route, /export async function PUT/); match(route, /export const dynamic = 'force-dynamic'/); match(route, /dbVerifiedSessionUserId/, 'the identity is the DB-verified session user, as Duplicate Deck')
  eq(fs.readdirSync(path.join(root, 'app/api/knowledge'), { recursive: true }).filter(f => f.endsWith('route.ts')).length, 11, 'the WP-7 relays are still exactly the 11 files: this route lives elsewhere')
  // the mint-sites test's five sites are untouched
  nomatch(hn + hns + route + hook + host, /mintResearcherSessionToken/)
// PK-2012-E (NEXT_PUBLIC_STUDIO_FINISH_V2): the old Knowledge page's title line is the one line this pin lets differ (the title reads "Knowledge" with the finish switch on); undone, the page is the base's.
const undoKnowledgeTitle = (rel, text) => rel === 'app/(app)/knowledge/page.tsx' ? text.replace('{STUDIO_SHELL && !(process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === "true" && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === "true") ? "Second Brain" : "Knowledge"}{/* PK-2012-E: the title reads Knowledge with the finish switch on (it counts with the headings switch, as lib/studio-finish-v2.ts says) */}', '{STUDIO_SHELL ? "Second Brain" : "Knowledge"}') : text
  // the files this package must not touch
  if (haveBase) for (const rel of ['lib/studio-sections-v2.ts', 'lib/knowledge-local.ts', 'lib/studio-knowledge-search.ts', 'lib/knowledge-live-server.ts', 'hooks/use-deckster-websocket-v2.ts', 'components/builder/chat-input.tsx', 'components/studio-sections-v2/knowledge/use-live-sources.ts', 'components/studio-sections-v2/knowledge/sources.tsx', 'components/studio-sections-v2/knowledge/knowledge.css', 'app/(app)/knowledge/page.tsx']) eq(undoKnowledgeTitle(rel, stripChatV2(rel, read(rel))), baseSource(rel), rel + ' is the base\'s')
  match(read('package.json'), /"test:studio-knowledge-wp7b": "node scripts\/test-studio-knowledge-wp7b\.mjs"/)
})

say(`\n${checks} checks passed`)
