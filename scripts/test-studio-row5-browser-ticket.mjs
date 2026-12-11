// OWNER-G (Row 5 / G-S4): proof of browser-side Layout REST API viewer-ticket auth (NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED, exact "true", default OFF).
// Run: node scripts/test-studio-row5-browser-ticket.mjs   (plain node, offline, zero network, zero writes)
//
// Proves:
//   1. Flag discipline (exact "true" only; import-free helper; literal env read in helper only).
//   2. Flag OFF exact parity: 0 ticket calls, 0 headers, init passed through untouched even on Layout 401.
//   3. Flag ON minting, TTL caching (0.75 fraction), in-flight deduplication, separate view vs edit scopes,
//      invalid id/scope refusal, and HeadersInit merging (undefined, plain object, tuple array, Headers).
//   4. Layout 401: invalidates cached ticket, mints fresh ticket, retries Layout ONCE (never loops; skips retry on abort or fresh-mint failure; generation guard against in-flight race).
//   5. Fail-soft: ticket endpoint 404 / 403 / 503 / network error / bad JSON -> `{}` and Layout fetch still proceeds.
//   6. Wiring across all browser-side Layout fetch sites (pure insertions in app/builder/page.tsx, view vs edit scopes on p2-details & image-pending-runtime), plus strip/registry/.env.example checks.
//   7. Mutants: 10 deliberate bugs must each be caught.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT,
  STUDIO_ROW5_BROWSER_TICKET_ENV_BLOCK,
  STUDIO_ROW5_BROWSER_TICKET_FLAGS,
  STUDIO_ROW5_BROWSER_TICKET_REGISTRY_LINES,
  STUDIO_ROW5_BROWSER_TICKET_REVERSE_HUNKS,
  STUDIO_ROW5_BROWSER_TICKET_SCOPE_FILES,
  stripStudioRow5BrowserTicket,
} from './studio-row5-browser-ticket-strip.mjs'
import * as registry from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

const LIB_REL = 'lib/studio-layout-api-ticket.ts'
const FLAG = 'NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED'
const HEADER = 'X-Layout-Viewer-Ticket'
const LAYOUT_URL = 'https://layout.example.test'

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${label}\n     ${String(err?.stack ?? err).split('\n').slice(0, 6).join('\n     ')}`)
  }
}

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile errors: ${errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`)
  return out.outputText
}

function loadTicketLib(source = read(LIB_REL), { env = {}, fetch: globalFetch = undefined, includeHeaders = true } = {}) {
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: id => { throw new Error(`${LIB_REL} must stay import-free, got require(${id})`) },
    process: { env: { ...env } },
    Date,
    Number,
    Math,
    Map,
    Set,
    Array,
    Object,
    String,
    Promise,
    Error,
    encodeURIComponent,
    ...(includeHeaders ? { Headers } : {}),
    ...(globalFetch ? { fetch: globalFetch } : {}),
  }
  vm.runInNewContext(compileTs(source, LIB_REL), sandbox, { filename: LIB_REL })
  return { lib: mod.exports, env: sandbox.process.env }
}

function fakeResponse(status, body = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      if (body instanceof Error) throw body
      return body
    },
  }
}

function readHeader(headers, name) {
  if (!headers) return undefined
  if (typeof Headers === 'function' && headers instanceof Headers) return headers.get(name) ?? undefined
  if (Array.isArray(headers)) {
    const pair = headers.find(([k]) => String(k).toLowerCase() === name.toLowerCase())
    return pair ? pair[1] : undefined
  }
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === name.toLowerCase()) return v
  }
  return undefined
}

async function runCoreSuite(libSource = read(LIB_REL)) {
  // 1. Flag rule
  {
    const { lib, env } = loadTicketLib(libSource)
    assert.equal(lib.isStudioLayoutApiTicketEnabled(), false, 'default OFF')
    for (const loose of ['', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true ', 'on']) {
      env[FLAG] = loose
      assert.equal(lib.isStudioLayoutApiTicketEnabled(), false, `loose value ${JSON.stringify(loose)} stays OFF`)
    }
    env[FLAG] = 'true'
    assert.equal(lib.isStudioLayoutApiTicketEnabled(), true, 'exact "true" turns ON')
  }

  // 2. Flag OFF exact parity (0 ticket calls, 0 headers, init object untouched even on 401)
  {
    for (const loose of [undefined, '', 'false', 'TRUE', '1', 'true ']) {
      const calls = []
      const mockFetch = async (url, init) => {
        calls.push({ url: String(url), init })
        return fakeResponse(401, { detail: 'Authentication required' })
      }
      const { lib } = loadTicketLib(libSource, {
        env: loose === undefined ? {} : { [FLAG]: loose },
        fetch: mockFetch,
      })
      const hdrs = await lib.getLayoutApiTicketHeaders('deck-1', 'view', { fetchImpl: mockFetch })
      assert.deepEqual(JSON.parse(JSON.stringify(hdrs)), {}, `flag=${JSON.stringify(loose)}: headers empty`)
      assert.equal(calls.length, 0, `flag=${JSON.stringify(loose)}: 0 ticket calls`)

      const init = { cache: 'no-store' }
      const res = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-1`, init, 'deck-1', 'view', { fetchImpl: mockFetch })
      assert.equal(res.status, 401, 'flag OFF: returns Layout status without retry')
      assert.equal(calls.length, 1, 'flag OFF: exactly 1 call (Layout only, no ticket mint, no retry)')
      assert.equal(calls[0].url, `${LAYOUT_URL}/api/presentations/deck-1`)
      assert.equal(calls[0].init, init, 'flag OFF: init object forwarded untouched')
      assert.equal(readHeader(calls[0].init?.headers, HEADER), undefined, 'flag OFF: zero ticket headers')

      const bound = lib.layoutApiFetchFor('deck-1', 'view', { fetchImpl: mockFetch })
      await bound(`${LAYOUT_URL}/api/presentations/deck-1/slides/inventory`, init)
      assert.equal(calls.length, 2, 'flag OFF layoutApiFetchFor: 1 direct call')
      assert.equal(calls[1].init, init, 'flag OFF layoutApiFetchFor: init untouched')
    }
  }

  // 3. Flag ON: minting, TTL caching, expiry refresh, view vs edit separate scopes, in-flight dedupe, invalid ids
  {
    let clock = 1_000_000
    let seq = 0
    const ticketCalls = []
    const ticketFetch = async (url, init) => {
      ticketCalls.push({ url: String(url), init })
      seq++
      const scope = String(url).includes('scope=edit') ? 'edit' : 'view'
      return fakeResponse(200, { ticket: `tk-${scope}-${seq}`, expires_in: 100 })
    }
    const { lib } = loadTicketLib(libSource, { env: { [FLAG]: 'true' } })

    // Invalid presentation ids & scopes -> 0 calls
    for (const badId of [null, undefined, '', ' bad', 'a/b', 'x'.repeat(260), 'a\nb']) {
      assert.deepEqual(JSON.parse(JSON.stringify(await lib.getLayoutApiTicketHeaders(badId, 'view', { fetchImpl: ticketFetch, now: () => clock }))), {})
    }
    assert.deepEqual(JSON.parse(JSON.stringify(await lib.getLayoutApiTicketHeaders('deck-1', 'admin', { fetchImpl: ticketFetch, now: () => clock }))), {})
    assert.equal(ticketCalls.length, 0, 'invalid id/scope triggers 0 calls')

    // First view mint
    const h1 = await lib.getLayoutApiTicketHeaders('deck-1', 'view', { fetchImpl: ticketFetch, now: () => clock })
    assert.equal(h1[HEADER], 'tk-view-1')
    assert.equal(ticketCalls.length, 1)
    assert.equal(ticketCalls[0].url, '/api/presentations/deck-1/viewer-ticket?scope=view')
    assert.equal(ticketCalls[0].init.method, 'POST')
    assert.equal(ticketCalls[0].init.cache, 'no-store')
    assert.equal(ticketCalls[0].init.credentials, 'same-origin')

    // Second view call within 75s TTL -> cached!
    clock += 74_000
    const h2 = await lib.getLayoutApiTicketHeaders('deck-1', 'view', { fetchImpl: ticketFetch, now: () => clock })
    assert.equal(h2[HEADER], 'tk-view-1')
    assert.equal(ticketCalls.length, 1, 'cached within TTL')

    // Edit scope for same deck -> separate mint with scope=edit!
    const hEdit = await lib.getLayoutApiTicketHeaders('deck-1', 'edit', { fetchImpl: ticketFetch, now: () => clock })
    assert.equal(hEdit[HEADER], 'tk-edit-2')
    assert.equal(ticketCalls.length, 2, 'edit scope mints separately from view')
    assert.equal(ticketCalls[1].url, '/api/presentations/deck-1/viewer-ticket?scope=edit')

    // View cache still returns view ticket, edit returns edit ticket
    assert.equal((await lib.getLayoutApiTicketHeaders('deck-1', 'view', { fetchImpl: ticketFetch, now: () => clock }))[HEADER], 'tk-view-1')
    assert.equal((await lib.getLayoutApiTicketHeaders('deck-1', 'edit', { fetchImpl: ticketFetch, now: () => clock }))[HEADER], 'tk-edit-2')
    assert.equal(ticketCalls.length, 2)

    // Advance past 75s TTL for view (started at 1_000_000 -> expires at 1_075_000)
    clock = 1_075_001
    const h3 = await lib.getLayoutApiTicketHeaders('deck-1', 'view', { fetchImpl: ticketFetch, now: () => clock })
    assert.equal(h3[HEADER], 'tk-view-3', 'expired view ticket re-mints')
    assert.equal(ticketCalls.length, 3)

    // In-flight deduplication: 5 concurrent requests for deck-2 -> exactly 1 mint!
    let releaseMint
    const gate = new Promise(resolve => { releaseMint = resolve })
    let dedupeMints = 0
    const slowTicketFetch = async () => {
      dedupeMints++
      await gate
      return fakeResponse(200, { ticket: 'tk-deduped', expires_in: 600 })
    }
    const batch = Promise.all([1, 2, 3, 4, 5].map(() => lib.getLayoutApiTicketHeaders('deck-2', 'view', { fetchImpl: slowTicketFetch, now: () => clock })))
    await Promise.resolve()
    releaseMint()
    const results = await batch
    assert.equal(dedupeMints, 1, '5 concurrent mints deduped into 1')
    for (const r of results) assert.equal(r[HEADER], 'tk-deduped')
  }

  // 4. HeadersInit merging across all 4 header shapes (including bare VM without global Headers)
  {
    const { lib } = loadTicketLib(libSource, { env: { [FLAG]: 'true' }, includeHeaders: false })
    const sent = []
    const mockFetch = async (url, init) => {
      const u = String(url)
      if (u.includes('/viewer-ticket')) return fakeResponse(200, { ticket: 'tk-hdr', expires_in: 600 })
      sent.push({ url: u, init })
      return fakeResponse(200, { ok: true })
    }
    await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/a`, undefined, 'deck-h', 'view', { fetchImpl: mockFetch })
    await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/b`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'x-layout-viewer-ticket': 'old' } }, 'deck-h', 'edit', { fetchImpl: mockFetch })
    await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/c`, { headers: [['X-Custom', '1'], ['x-layout-viewer-ticket', 'old']] }, 'deck-h', 'view', { fetchImpl: mockFetch })
    assert.equal(readHeader(sent[0].init.headers, HEADER), 'tk-hdr')
    assert.equal(readHeader(sent[1].init.headers, 'Content-Type'), 'application/json')
    assert.equal(readHeader(sent[1].init.headers, HEADER), 'tk-hdr')
    assert.equal(Object.keys(sent[1].init.headers).filter(k => k.toLowerCase() === HEADER.toLowerCase()).length, 1, 'no duplicate ticket header key')
    assert.equal(readHeader(sent[2].init.headers, 'X-Custom'), '1')
    assert.equal(readHeader(sent[2].init.headers, HEADER), 'tk-hdr')

    const { lib: libWithHeaders } = loadTicketLib(libSource, { env: { [FLAG]: 'true' }, includeHeaders: true })
    const sent2 = []
    const mockFetch2 = async (url, init) => {
      if (String(url).includes('/viewer-ticket')) return fakeResponse(200, { ticket: 'tk-hdr-2', expires_in: 600 })
      sent2.push({ url: String(url), init })
      return fakeResponse(200, { ok: true })
    }
    const hObj = new Headers({ 'Accept': 'application/json' })
    await libWithHeaders.fetchLayoutWithTicket(`${LAYOUT_URL}/d`, { headers: hObj }, 'deck-h2', 'view', { fetchImpl: mockFetch2 })
    assert.equal(sent2[0].init.headers.get('Accept'), 'application/json')
    assert.equal(sent2[0].init.headers.get(HEADER), 'tk-hdr-2')
    assert.equal(hObj.get(HEADER), null, 'caller Headers instance not mutated')
  }

  // 5. 401 invalidate-and-retry once (+ no loop on persistent 401 + no retry on abort + generation guard)
  {
    const { lib } = loadTicketLib(libSource, { env: { [FLAG]: 'true' } })
    let mintCount = 0
    const layoutSent = []
    const mockFetch = async (url, init) => {
      const u = String(url)
      if (u.includes('/viewer-ticket')) {
        mintCount++
        return fakeResponse(200, { ticket: `tk-${mintCount}`, expires_in: 600 })
      }
      const tk = readHeader(init?.headers, HEADER)
      layoutSent.push(tk)
      if (tk === 'tk-1') return fakeResponse(401, { detail: 'expired' })
      return fakeResponse(200, { slides: [] })
    }
    const res = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-r/slides/inventory`, { cache: 'no-store' }, 'deck-r', 'view', { fetchImpl: mockFetch })
    assert.equal(res.status, 200, '401 retried with fresh ticket and succeeded')
    assert.deepEqual(layoutSent, ['tk-1', 'tk-2'], 'sent stale ticket then fresh ticket')
    assert.equal(mintCount, 2, 'minted fresh ticket after 401 invalidation')

    // Subsequent call uses the newly cached tk-2 without re-minting
    const res2 = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-r/slides/inventory`, { cache: 'no-store' }, 'deck-r', 'view', { fetchImpl: mockFetch })
    assert.equal(res2.status, 200)
    assert.equal(mintCount, 2, 'fresh ticket cached after retry')
    assert.equal(layoutSent[2], 'tk-2')

    // Persistent 401 retries at most ONCE (no infinite loop)
    let always401Mints = 0
    let always401Layout = 0
    const persistent401Fetch = async (url) => {
      if (String(url).includes('/viewer-ticket')) {
        always401Mints++
        return fakeResponse(200, { ticket: `tk-p-${always401Mints}`, expires_in: 600 })
      }
      always401Layout++
      return fakeResponse(401, { detail: 'still unauthorized' })
    }
    const pRes = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-p`, { cache: 'no-store' }, 'deck-p', 'view', { fetchImpl: persistent401Fetch })
    assert.equal(pRes.status, 401)
    assert.equal(always401Mints, 2, 'persistent 401 mints twice (initial + 1 refresh)')
    assert.equal(always401Layout, 2, 'persistent 401 hits Layout twice (initial + 1 retry)')

    // Aborted signal on 401 does NOT retry
    const ac = new AbortController()
    let abortMints = 0
    let abortLayout = 0
    const abortFetch = async (url) => {
      if (String(url).includes('/viewer-ticket')) { abortMints++; return fakeResponse(200, { ticket: 'tk-ab', expires_in: 600 }) }
      abortLayout++
      ac.abort()
      return fakeResponse(401, {})
    }
    const aRes = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-ab`, { signal: ac.signal }, 'deck-ab', 'view', { fetchImpl: abortFetch })
    assert.equal(aRes.status, 401)
    assert.equal(abortMints, 1, 'aborted 401 does not re-mint')
    assert.equal(abortLayout, 1, 'aborted 401 does not retry')

    // Generation guard: invalidating while an older mint is in flight prevents stale cache write
    let releaseOld
    const oldGate = new Promise(r => { releaseOld = r })
    let raceSeq = 0
    const raceFetch = async () => {
      raceSeq++
      if (raceSeq === 1) { await oldGate; return fakeResponse(200, { ticket: 'tk-stale-inflight', expires_in: 600 }) }
      return fakeResponse(200, { ticket: 'tk-newer', expires_in: 600 })
    }
    const pOld = lib.getLayoutApiTicketHeaders('deck-race', 'view', { fetchImpl: raceFetch })
    await Promise.resolve()
    lib.invalidateLayoutApiTicket('deck-race', 'view')
    releaseOld()
    await pOld
    const afterRace = await lib.getLayoutApiTicketHeaders('deck-race', 'view', { fetchImpl: raceFetch })
    assert.equal(afterRace[HEADER], 'tk-newer', 'stale in-flight mint did not poison cache after invalidation')
  }

  // 6. Fail-soft when ticket endpoint returns 404 / 403 / 503 / throws / bad JSON
  {
    for (const [name, ticketResponder] of [
      ['404 not_enabled', () => fakeResponse(404, { error: 'not_enabled' })],
      ['403 forbidden', () => fakeResponse(403, { error: 'forbidden' })],
      ['503 unavailable', () => fakeResponse(503, { error: 'ticket_not_configured' })],
      ['network throw', () => { throw new Error('ECONNREFUSED') }],
      ['bad json', () => fakeResponse(200, new SyntaxError('bad json'))],
      ['empty ticket', () => fakeResponse(200, { ticket: '' })],
    ]) {
      const { lib } = loadTicketLib(libSource, { env: { [FLAG]: 'true' } })
      let layoutCalls = 0
      let layoutTicketHeader
      const mockFetch = async (url, init) => {
        if (String(url).includes('/viewer-ticket')) return ticketResponder()
        layoutCalls++
        layoutTicketHeader = readHeader(init?.headers, HEADER)
        return fakeResponse(200, { ok: true })
      }
      const res = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-fs`, { cache: 'no-store' }, 'deck-fs', 'view', { fetchImpl: mockFetch })
      assert.equal(res.status, 200, `fail-soft (${name}): Layout call still succeeds`)
      assert.equal(layoutCalls, 1, `fail-soft (${name}): exactly 1 Layout call`)
      assert.equal(layoutTicketHeader, undefined, `fail-soft (${name}): no ticket header attached`)
    }

    // Fail-soft when ticket endpoint 404s AND Layout also returns 401 -> no pointless second unauthenticated Layout call
    const { lib } = loadTicketLib(libSource, { env: { [FLAG]: 'true' } })
    let layoutCalls = 0
    const bothFail = async (url) => {
      if (String(url).includes('/viewer-ticket')) return fakeResponse(404, { error: 'not_enabled' })
      layoutCalls++
      return fakeResponse(401, { detail: 'auth required' })
    }
    const res = await lib.fetchLayoutWithTicket(`${LAYOUT_URL}/api/presentations/deck-fs401`, { cache: 'no-store' }, 'deck-fs401', 'view', { fetchImpl: bothFail })
    assert.equal(res.status, 401)
    assert.equal(layoutCalls, 1, 'no pointless unauthenticated retry when fresh ticket unavailable')
  }
}

await check('1-5. Core helper: flag discipline, OFF parity, ON TTL caching, view vs edit scopes, in-flight dedupe, header merging, 401 retry, fail-soft', () => runCoreSuite())

// 6. Wiring, pure libs untouched, strip, registry, .env.example, server fence
await check('6a. Wiring: all browser Layout fetch sites wired with right scopes; literal env read only in helper; pure libs untouched', () => {
  const libText = read(LIB_REL)
  assert.equal((libText.match(/process\.env\.NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED/g) || []).length, 1, 'helper reads literal env once')
  assert.deepEqual([...libText.matchAll(/^import\s+/gm)], [], 'helper is import-free')

  // Check view vs edit scopes in p2-details & studio-image-pending-runtime
  const p2 = read('components/studio-personal/studio-p2-details.tsx')
  assert.match(p2, /fetchLayoutWithTicket\([^\n]*\/derivative-elements`,\s*\{\s*signal: controller\.signal,\s*cache: "no-store"\s*\},\s*target\.presentationId,\s*"view"\)/, 'p2-details GET uses view scope')
  assert.match(p2, /fetchLayoutWithTicket\([^\n]*\/derivative-elements\?[^\n]*\n\s*method: "PUT",[^\n]*\n\s*\},\s*deck\.presentationId,\s*"edit"\)/, 'p2-details PUT uses edit scope')

  const imgRt = read('lib/studio-image-pending-runtime.ts')
  assert.match(imgRt, /fetchLayoutWithTicket\(url, init, presentationId, init\?\.method === 'PUT' \? 'edit' : 'view'\)/, 'image-pending-runtime uses edit on PUT, view on GET')

  // Check all other browser hooks/page wired
  for (const [rel, pattern] of [
    ['hooks/use-slide-rail-identity.ts', /fetchLayoutWithTicket\(input, init, presentationId, 'view'\)/],
    ['hooks/use-deck-changed-notice.ts', /fetchLayoutWithTicket\(input, init, presentationId, 'view'\)/],
    ['hooks/use-studio-publish-preview-inventory.ts', /const fetch = layoutApiFetchFor\(presentationId, 'view'\)/],
    ['hooks/use-studio-deck-card-thumbnail.tsx', /fetchLayoutWithTicket\(input, init, id, 'view'\)/],
    ['hooks/use-builder-session.ts', /fetchLayoutWithTicket\(\s*\/\/ ROW5-BROWSER-TICKET\n\s*`\$\{getLayoutServiceUrl\(\)\}\/api\/presentations\/\$\{encodeURIComponent\(presentationId\)\}`,\n\s*\{ cache: 'no-store' \},\n\s*presentationId,[\s\S]*?'view'/],
    ['hooks/use-studio-deck-card-rehome.ts', /fetchLayoutWithTicket\(input, init, id, 'view'\)/],
    ['hooks/use-studio-publish-preview-frame.ts', /fetchLayoutWithTicket\(input, init, presentationId, 'view'\)/],
    ['hooks/use-deck-theme-palette.ts', /fetchLayoutWithTicket\(`\$\{layoutServiceUrl\}\/api\/presentations\/\$\{encodeURIComponent\(presentationId\)\}\/theme\/css-variables`,[\s\S]*?presentationId, 'view'\)/],
  ]) {
    const text = read(rel)
    assert.match(text, pattern, `${rel} wired`)
    assert.ok(!text.includes(FLAG), `${rel} does not read env directly`)
  }

  // app/builder/page.tsx: 8 sites, 100% pure insertions
  const pageText = read('app/builder/page.tsx')
  assert.ok(!pageText.includes(FLAG), 'app/builder/page.tsx does not read env directly')
  assert.equal((pageText.match(/ROW5-BROWSER-TICKET/g) || []).length, 9, 'app/builder/page.tsx has 1 import + 8 pure-insertion wiring lines')
  const basePage = git('show', `${STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT}:app/builder/page.tsx`)
  let cursor = 0
  for (const line of basePage.split('\n')) {
    const idx = pageText.indexOf(line, cursor)
    assert.ok(idx >= 0, `app/builder/page.tsx preserves every base line in order (pure insertions only)`)
    cursor = idx + line.length
  }

  // Pure import-free libs remain byte-for-byte identical to base
  for (const pureLib of [
    'lib/slide-rail-identity.ts',
    'lib/studio-deck-card-thumbnail.ts',
    'lib/studio-inventory-fallback.ts',
    'lib/theme-sync.ts',
    'lib/studio-image-pending-write.ts',
  ]) {
    assert.equal(read(pureLib), git('show', `${STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT}:${pureLib}`), `${pureLib} stays byte-identical (import-free contract preserved)`)
  }
})

await check('6b. Strip, registry, .env.example, and server-side fence', () => {
  const stripPeers = (rel, text) => {
    const out = registry.LATER_STRIPS
      .filter((s) => s !== stripStudioRow5BrowserTicket)
      .reduce((acc, s) => s(rel, acc) ?? acc, text)
    if (rel === '.env.example') {
      // Remove all registered env blocks EXCEPT our own so peer PRs stacked after #677 (#681, #671, #678, ...) strip cleanly
      let envOut = out
      for (const regBlock of registry.LATER_ENV_BLOCKS) {
        if (regBlock === STUDIO_ROW5_BROWSER_TICKET_ENV_BLOCK) continue
        const block = String(regBlock).replace(/^\n+/, '').replace(/\n+$/, '')
        if (!block) continue
        const at = envOut.indexOf(block)
        if (at === -1) continue
        const before = envOut.slice(0, at), after = envOut.slice(at + block.length)
        if (/^\n*$/.test(after)) envOut = before.endsWith('\n\n') ? before.slice(0, -1) : before
        else if (after.startsWith('\n\n')) envOut = before + after.slice(2)
        else envOut = before + after.slice(1)
      }
      return envOut
    }
    return out
  }

  // Strip restores every modified file byte-for-byte to BASE_COMMIT (stack-tolerant across later peer PRs)
  for (const rel of Object.keys(STUDIO_ROW5_BROWSER_TICKET_REVERSE_HUNKS)) {
    const now = stripPeers(rel, read(rel))
    const stripped = stripStudioRow5BrowserTicket(rel, now)
    const base = stripPeers(rel, git('show', `${STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT}:${rel}`))
    assert.equal(stripped, base, `${rel}: strip restores base byte-for-byte`)
    assert.equal(stripStudioRow5BrowserTicket(rel, stripped), stripped, `${rel}: strip is idempotent`)
    assert.notEqual(now, base, `${rel}: file actually has changes to strip`)
  }
  assert.equal(stripStudioRow5BrowserTicket('lib/untouched.ts', 'hello'), 'hello')
  assert.equal(stripStudioRow5BrowserTicket('app/builder/page.tsx', null), null)

  // .env.example (stack-tolerant)
  const envNow = read('.env.example')
  const envPeersNow = stripPeers('.env.example', envNow)
  const envPeersBase = stripPeers('.env.example', git('show', `${STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT}:.env.example`))
  assert.equal(stripStudioRow5BrowserTicket('.env.example', envPeersNow), envPeersBase, '.env.example restores to base byte-for-byte')
  assert.equal((envNow.match(/^NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED="false"$/gm) || []).length, 1, '.env.example documents flag as "false" once')
  assert.deepEqual(STUDIO_ROW5_BROWSER_TICKET_FLAGS, [FLAG])

  // Registry (stack-tolerant)
  const regNow = read('scripts/studio-later-changes.mjs')
  const regPeersNow = stripPeers('scripts/studio-later-changes.mjs', regNow)
  const regPeersBase = stripPeers('scripts/studio-later-changes.mjs', git('show', `${STUDIO_ROW5_BROWSER_TICKET_BASE_COMMIT}:scripts/studio-later-changes.mjs`))
  assert.equal(stripStudioRow5BrowserTicket('scripts/studio-later-changes.mjs', regPeersNow), regPeersBase, 'registry restores to base byte-for-byte')
  assert.equal((regNow.match(/studio-row5-browser-ticket-strip\.mjs/g) || []).length, 3, 'registry has exactly 3 lines')
  assert.equal(STUDIO_ROW5_BROWSER_TICKET_REGISTRY_LINES.length, 3)
  assert.ok(registry.LATER_STRIPS.includes(stripStudioRow5BrowserTicket), 'strip registered in LATER_STRIPS')
  assert.ok(registry.LATER_ENV_BLOCKS.includes(STUDIO_ROW5_BROWSER_TICKET_ENV_BLOCK), 'env block registered in LATER_ENV_BLOCKS')
  for (const rel of STUDIO_ROW5_BROWSER_TICKET_SCOPE_FILES) {
    assert.ok(registry.LATER_CHANGE_FILES.has(rel), `${rel} in LATER_CHANGE_FILES`)
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists on disk`)
  }

  // Server-side fence: no publish or server-duplicate routes touched
  const changed = git('status', '--porcelain').split('\n').filter(Boolean).map(l => l.slice(3))
  for (const rel of changed) {
    assert.ok(!rel.startsWith('app/api/publish/'), `fence: must not touch ${rel}`)
    assert.ok(!rel.startsWith('app/api/presentations/') || !rel.includes('/duplicate'), `fence: must not touch ${rel}`)
  }
})

// 7. Mutants
const libSrc = read(LIB_REL)
const mutateOnce = (src, from, to, label) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${label}) must appear once`)
  return src.replace(from, to)
}

const LIB_MUTANTS = [
  ['flag accepts "1"', "return process.env.NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED === 'true'", "return process.env.NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED === 'true' || process.env.NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED === '1'"],
  ['flag always ON', "return process.env.NEXT_PUBLIC_STUDIO_LAYOUT_API_TICKET_ENABLED === 'true'", 'return true'],
  ['OFF still mints ticket headers', 'if (!isStudioLayoutApiTicketEnabled()) return {}', 'if (false) return {}'],
  ['cache ignores TTL expiry', 'if (cached.expiresAt > now()) {', 'if (true) {'],
  ['view and edit share cache key', 'return `${presentationId}\\0${scope}`', 'return presentationId'],
  ['no in-flight deduplication', 'const existing = inFlightMints.get(key)', 'const existing = undefined'],
  ['401 does not retry', 'if (response.status !== 401 || init?.signal?.aborted) {', 'if (true) {'],
  ['401 retries without invalidating cache', '  invalidateLayoutApiTicket(presentationId, scope)\n  const freshHeaders = await getLayoutApiTicketHeaders(presentationId, scope, {\n    forceRefresh: true,', '  const freshHeaders = await getLayoutApiTicketHeaders(presentationId, scope, {\n    forceRefresh: false,'],
  ['fail-soft throws on error instead of returning null', '  } catch {\n    return null\n  }', '  } catch (err) {\n    throw err\n  }'],
  ['fail-soft retries unauthenticated Layout call when 404', '  if (!freshTicket) {\n    return response\n  }', '  if (false) { return response }'],
  ['generation guard dropped', 'if ((cacheGeneration.get(key) ?? 0) === generation) {', 'if (true) {'],
]

for (const [name, from, to] of LIB_MUTANTS) {
  await check(`7. MUTANT caught: ${name}`, async () => {
    const mutated = mutateOnce(libSrc, from, to, name)
    let caught = false
    try {
      await runCoreSuite(mutated)
    } catch {
      caught = true
    }
    assert.ok(caught, `mutant "${name}" survived!`)
  })
}

console.log(`\nRow 5 browser Layout ticket proof: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
