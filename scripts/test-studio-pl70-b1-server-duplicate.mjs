// PL-70 Step B Slice B1 offline proof + mutation suite (0 live DB/UAT calls, 0 installs, plain node).
// Run: node scripts/test-studio-pl70-b1-server-duplicate.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  PL70_B1_BASE_COMMIT,
  PL70_B1_ENV_BLOCK,
  PL70_B1_REGISTRY_LINES,
  PL70_B1_SCOPE_FILES,
  stripPl70B1,
} from './studio-pl70-stepb-b1-strip.mjs'
import { LATER_CHANGE_FILES, stripLaterEnvBlocks } from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const plain = (value) => JSON.parse(JSON.stringify(value))
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })

const SERVER_LIB = 'lib/studio-duplicate-deck-server.ts'
const CLIENT_LIB = 'lib/studio-duplicate-deck.ts'
const ROUTE_FILE = 'app/api/presentations/[id]/duplicate/route.ts'

function loadTs(rel, env = {}, overrides = {}, sourceOverride = null) {
  const src = sourceOverride ?? read(rel)
  const compiled = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    reportDiagnostics: true,
  })
  assert.equal(compiled.diagnostics.length, 0, `TS diagnostics in ${rel}`)
  const mod = { exports: {} }
  const cache = new Map()
  const reqFn = (id) => {
    if (id in overrides) return overrides[id]
    if (id === 'node:crypto' || id === 'crypto') return crypto
    if (id === '@/lib/studio-duplicate-deck') {
      if (!cache.has(id)) cache.set(id, loadTs(CLIENT_LIB, env, overrides))
      return cache.get(id)
    }
    if (id === '@/lib/studio-duplicate-deck-server') {
      if (!cache.has(id)) cache.set(id, loadTs(SERVER_LIB, env, overrides))
      return cache.get(id)
    }
    throw new Error(`Unexpected import ${id} in ${rel}`)
  }
  vm.runInNewContext(compiled.outputText, {
    module: mod,
    exports: mod.exports,
    require: reqFn,
    process: { env },
    Buffer,
    console,
    Date,
    Set,
    Map,
    Array,
    encodeURIComponent,
    decodeURIComponent,
    URL,
  })
  return mod.exports
}

const USER_A = 'cm1useraaaaaaaaaaaaaaaaaaa'
const USER_B = 'cm1userbbbbbbbbbbbbbbbbbbb'
const SRC_SESSION = 'src-session-1111-4000-8000-000000000001'
const SRC_PRES = '11111111-1111-4111-8111-111111111111'
const OTHER_PRES = '22222222-2222-4222-8222-222222222222'
const COPY_PRES = '33333333-3333-4333-8333-333333333333'
const NEW_SESSION = '44444444-4444-4444-8444-444444444444'
const OP_ID = '55555555-5555-4555-8555-555555555555'
const LAYOUT_URL = 'https://layout.example.invalid'
const DIRECTOR_URL = 'https://director.example.invalid'
const LAYOUT_TOKEN = 'test-layout-service-token-redacted'
const ENTITLEMENT_VAL = 'deckster-rest-v1.test-entitlement'
const NOW = new Date('2026-11-29T02:00:00.000Z')

const jsonResp = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

function makeSourceSession(over = {}) {
  return {
    id: SRC_SESSION,
    userId: USER_A,
    status: 'active',
    title: 'Board Deck Q4',
    currentStage: 6,
    slideCount: 7,
    finalPresentationId: SRC_PRES,
    finalPresentationUrl: `${LAYOUT_URL}/p/${SRC_PRES}`,
    strawmanPresentationId: null,
    strawmanPreviewUrl: null,
    blankPresentationId: null,
    blankPresentationUrl: null,
    ...over,
  }
}

function makeServerDeps(over = {}) {
  const calls = {
    findSource: [],
    hasForeignOwner: [],
    createCopy: [],
    finalizeCopy: [],
    softDelete: [],
    fetch: [],
    logs: [],
  }
  let idSeq = 0
  const deps = {
    verifyUserId: async () => USER_A,
    findSourceSession: async (sessionId) => {
      calls.findSource.push(sessionId)
      return makeSourceSession()
    },
    hasForeignOwner: async (presentationId, userId) => {
      calls.hasForeignOwner.push({ presentationId, userId })
      return false
    },
    createCopySession: async (input) => {
      calls.createCopy.push(input)
      return { id: input.sessionId, title: input.title, status: 'active', currentStage: 1 }
    },
    finalizeCopySession: async (input) => {
      calls.finalizeCopy.push(input)
      return {
        id: input.sessionId,
        title: 'Board Deck Q4 (copy)',
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        currentStage: input.currentStage,
        slideCount: input.slideCount,
        finalPresentationId: input.slot === 'final' ? input.presentationId : null,
        finalPresentationUrl: input.slot === 'final' ? input.presentationUrl : null,
        strawmanPresentationId: input.slot === 'strawman' ? input.presentationId : null,
        strawmanPreviewUrl: input.slot === 'strawman' ? input.presentationUrl : null,
      }
    },
    softDeleteSession: async (sessionId, userId) => {
      calls.softDelete.push({ sessionId, userId })
      return true
    },
    layoutServiceToken: () => LAYOUT_TOKEN,
    layoutBaseUrl: () => LAYOUT_URL,
    directorBaseUrl: () => null,
    directorEntitlementHeader: () => ENTITLEMENT_VAL,
    fetch: async (url, init = {}) => {
      const parsedBody = typeof init.body === 'string' ? JSON.parse(init.body) : null
      calls.fetch.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: parsedBody })
      if (String(url).includes('/adopt-duplicate')) {
        return jsonResp(200, { adopted: true })
      }
      return jsonResp(200, {
        success: true,
        id: COPY_PRES,
        presentation_id: COPY_PRES,
        url: `/p/${COPY_PRES}`,
        presentation_url: `/p/${COPY_PRES}`,
        slide_count: 7,
        reused: false,
      })
    },
    newId: () => (++idSeq === 1 ? NEW_SESSION : OP_ID),
    now: () => NOW,
    log: (event, reason) => calls.logs.push({ event, reason }),
    ...over,
  }
  return { deps, calls }
}

let passed = 0
const failed = []
async function check(name, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${name}`)
  } catch (err) {
    failed.push(name)
    console.error(`FAIL ${name}: ${err?.message ?? err}`)
  }
}

// 1. Flag-OFF behavior (server & client)
await check('1. server flag defaults off and rejects non-exact truthy values with 404 before DB or Layout', async () => {
  for (const val of [undefined, '', 'false', '1', 'TRUE', 'yes']) {
    const env = val === undefined ? {} : { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: val }
    const srv = loadTs(SERVER_LIB, env)
    assert.equal(srv.isStudioServerDuplicateDeckEnabled(), false)
    const { deps, calls } = makeServerDeps()
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION },
      deps,
    })
    assert.equal(res.status, 404)
    assert.deepEqual(plain(res.body), { error: 'not_enabled' })
    assert.equal(calls.findSource.length, 0)
    assert.equal(calls.fetch.length, 0)
  }
})

await check('2. client flag off keeps exact legacy 3-step browser flow unchanged', async () => {
  for (const val of [undefined, 'false', '1', 'TRUE']) {
    const env = val === undefined ? {} : { NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: val }
    const cli = loadTs(CLIENT_LIB, env)
    const seen = []
    let seq = 0
    const res = await cli.runDuplicateDeck({
      source: { sessionId: SRC_SESSION, shownTitle: 'Board Deck Q4', currentStage: 6, slideCount: 7 },
      target: { ok: true, slot: 'final', presentationId: SRC_PRES, url: `${LAYOUT_URL}/p/${SRC_PRES}` },
      deps: {
        fetch: async (url, init = {}) => {
          seen.push(`${init.method ?? 'GET'} ${url}`)
          if (String(url).includes('/duplicate')) {
            return jsonResp(200, { success: true, presentation_id: COPY_PRES, url: `/p/${COPY_PRES}`, slide_count: 7, reused: false })
          }
          if (init.method === 'POST') return jsonResp(201, { session: { id: NEW_SESSION } })
          return jsonResp(200, { session: { id: NEW_SESSION } })
        },
        layoutBaseUrl: () => LAYOUT_URL,
        newId: () => (++seq === 1 ? OP_ID : NEW_SESSION),
        now: () => NOW,
        sleep: async () => {},
      },
    })
    assert.equal(res.ok, true)
    assert.deepEqual(seen, [
      `POST ${LAYOUT_URL}/api/presentations/${SRC_PRES}/duplicate`,
      'POST /api/sessions',
      `PATCH /api/sessions/${NEW_SESSION}`,
    ])
  }
})

// 2. Auth and input validation
await check('3. invalid presentationId or malformed body returns uniform 400 with zero DB/Layout calls', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const badInputs = [
    ['../escape', { sourceSessionId: SRC_SESSION }],
    ['', { sourceSessionId: SRC_SESSION }],
    [SRC_PRES, null],
    [SRC_PRES, []],
    [SRC_PRES, {}],
    [SRC_PRES, { sourceSessionId: '../bad' }],
    [SRC_PRES, { sourceSessionId: SRC_SESSION, slot: 'admin' }],
    [SRC_PRES, { sourceSessionId: SRC_SESSION, operationId: 'bad id with spaces' }],
  ]
  for (const [presentationId, rawBody] of badInputs) {
    const { deps, calls } = makeServerDeps()
    const res = await srv.executeServerDuplicateDeck({ presentationId, rawBody, deps })
    assert.equal(res.status, 400)
    assert.deepEqual(plain(res.body), { error: 'invalid_request' })
    assert.equal(calls.findSource.length, 0)
    assert.equal(calls.fetch.length, 0)
  }
})

await check('4. unauthenticated user gets 401 and identity lookup error gets 503 before DB or Layout', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  {
    const { deps, calls } = makeServerDeps({ verifyUserId: async () => null })
    const res = await srv.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION }, deps })
    assert.equal(res.status, 401)
    assert.equal(calls.findSource.length, 0)
    assert.equal(calls.fetch.length, 0)
  }
  {
    const { deps, calls } = makeServerDeps({ verifyUserId: async () => { throw new Error('db down') } })
    const res = await srv.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION }, deps })
    assert.equal(res.status, 503)
    assert.equal(calls.findSource.length, 0)
    assert.equal(calls.fetch.length, 0)
  }
})

// 3. Mandatory Layout owner_propagation.py:59 guard
await check('5. cross-user, missing, deleted, and mismatched-[id] requests get uniform anti-oracle 404 BEFORE any Layout call', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const scenarios = [
    { label: 'missing session', findSourceSession: async () => null, pid: SRC_PRES, body: { sourceSessionId: SRC_SESSION } },
    { label: 'deleted session', findSourceSession: async () => makeSourceSession({ status: 'deleted' }), pid: SRC_PRES, body: { sourceSessionId: SRC_SESSION } },
    { label: 'cross-user session', findSourceSession: async () => makeSourceSession({ userId: USER_B }), pid: SRC_PRES, body: { sourceSessionId: SRC_SESSION } },
    { label: 'mismatched presentationId', findSourceSession: async () => makeSourceSession(), pid: OTHER_PRES, body: { sourceSessionId: SRC_SESSION } },
    { label: 'wrong requested slot', findSourceSession: async () => makeSourceSession(), pid: SRC_PRES, body: { sourceSessionId: SRC_SESSION, slot: 'strawman' } },
    {
      label: 'stored id overrides stale URL',
      findSourceSession: async () => makeSourceSession({ finalPresentationId: OTHER_PRES, finalPresentationUrl: `${LAYOUT_URL}/p/${SRC_PRES}` }),
      pid: SRC_PRES,
      body: { sourceSessionId: SRC_SESSION },
    },
  ]
  for (const sc of scenarios) {
    const { deps, calls } = makeServerDeps({ findSourceSession: sc.findSourceSession })
    const res = await srv.executeServerDuplicateDeck({ presentationId: sc.pid, rawBody: sc.body, deps })
    assert.equal(res.status, 404, sc.label)
    assert.deepEqual(plain(res.body), { error: 'duplicate_not_allowed' }, sc.label)
    assert.equal(calls.fetch.length, 0, `${sc.label}: Layout MUST NOT be called`)
    assert.equal(calls.createCopy.length, 0, `${sc.label}: DB create MUST NOT run`)
    // CA-78 log hygiene: no raw IDs or tokens
    for (const entry of calls.logs) {
      const text = `${entry.event} ${entry.reason}`
      for (const secret of [USER_A, USER_B, SRC_SESSION, SRC_PRES, OTHER_PRES, LAYOUT_TOKEN, ENTITLEMENT_VAL]) {
        assert.ok(!text.includes(secret), `log leaked sensitive value in ${sc.label}`)
      }
    }
  }
})

// 4. Happy path (service headers, server-side ChatSession + stateCache, optional Director adopt)
await check('6. happy path sends Layout service headers, persists session server-side, and optionally adopts in Director', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const { deps, calls } = makeServerDeps({ directorBaseUrl: () => DIRECTOR_URL })
  const res = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps,
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.sessionId, NEW_SESSION)
  assert.equal(res.body.presentationId, COPY_PRES)
  assert.equal(res.body.presentationUrl, `${LAYOUT_URL}/p/${COPY_PRES}`)
  assert.equal(res.body.slot, 'final')
  assert.equal(res.body.directorAdopted, true)

  // Verify exact Layout service call headers and body
  assert.equal(calls.fetch.length, 2)
  assert.equal(calls.fetch[0].url, `${LAYOUT_URL}/api/presentations/${SRC_PRES}/duplicate`)
  assert.equal(calls.fetch[0].headers['X-Layout-Service-Token'], LAYOUT_TOKEN)
  assert.equal(calls.fetch[0].headers['X-Deckster-User-Id'], USER_A)
  assert.deepEqual(calls.fetch[0].body, { operation_id: OP_ID, title: 'Board Deck Q4 (copy)' })

  // Verify server-side DB creation & finalization
  assert.equal(calls.createCopy.length, 1)
  assert.deepEqual(plain(calls.createCopy[0]), { sessionId: NEW_SESSION, userId: USER_A, title: 'Board Deck Q4 (copy)' })
  assert.equal(calls.finalizeCopy.length, 1)
  assert.equal(calls.finalizeCopy[0].presentationId, COPY_PRES)
  assert.equal(calls.finalizeCopy[0].presentationUrl, `${LAYOUT_URL}/p/${COPY_PRES}`)
  assert.deepEqual(plain(calls.finalizeCopy[0].copiedFrom), { sessionId: SRC_SESSION, title: 'Board Deck Q4' })

  // Verify exact 2-key Director adopt-duplicate call
  assert.equal(calls.fetch[1].url, `${DIRECTOR_URL}/api/sessions/${NEW_SESSION}/adopt-duplicate`)
  assert.equal(calls.fetch[1].headers['X-Deckster-Entitlement'], ENTITLEMENT_VAL)
  assert.deepEqual(Object.keys(calls.fetch[1].body).sort(), ['presentation_id', 'user_id'])
  assert.deepEqual(plain(calls.fetch[1].body), { user_id: USER_A, presentation_id: COPY_PRES })
})

await check('7. Director 404 (adopt flag off) or unconfigured Director leaves copy successful with directorAdopted=false', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const { deps, calls } = makeServerDeps({
    directorBaseUrl: () => DIRECTOR_URL,
    fetch: async (url) => {
      calls.fetch.push({ url: String(url) })
      if (String(url).includes('/adopt-duplicate')) return jsonResp(404, { detail: 'Not Found' })
      return jsonResp(200, { success: true, presentation_id: COPY_PRES, url: `/p/${COPY_PRES}`, slide_count: 7, reused: false })
    },
  })
  const res = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
    deps,
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.directorAdopted, false)
})

// 5. Partial-failure rollback
await check('8. finalizeCopySession failure triggers softDeleteSession rollback and reports strayLayoutPresentationId', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  {
    const { deps, calls } = makeServerDeps({
      finalizeCopySession: async () => { throw new Error('prisma write error') },
    })
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
      deps,
    })
    assert.equal(res.status, 500)
    assert.equal(res.body.ok, false)
    assert.equal(res.body.step, 'session')
    assert.equal(res.body.strayLayoutPresentationId, COPY_PRES)
    assert.equal(res.body.sessionCleanup, 'removed')
    assert.deepEqual(calls.softDelete, [{ sessionId: NEW_SESSION, userId: USER_A }])
  }
  {
    const { deps } = makeServerDeps({
      finalizeCopySession: async () => { throw new Error('prisma write error') },
      softDeleteSession: async () => false,
    })
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
      deps,
    })
    assert.equal(res.status, 500)
    assert.equal(res.body.sessionCleanup, 'failed')
    assert.ok(String(res.body.message).includes('unfinished copy session'))
  }
})

// 6. Client gated branch when NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED === 'true'
await check('9. client flag ON calls ONLY POST /api/presentations/[id]/duplicate and maps success + failures', async () => {
  const cli = loadTs(CLIENT_LIB, { NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const calls = []
  const okRes = await cli.runDuplicateDeck({
    source: { sessionId: SRC_SESSION, shownTitle: 'Board Deck Q4', currentStage: 6, slideCount: 7 },
    target: { ok: true, slot: 'final', presentationId: SRC_PRES, url: `${LAYOUT_URL}/p/${SRC_PRES}` },
    deps: {
      fetch: async (url, init = {}) => {
        calls.push({ url: String(url), method: init.method, body: JSON.parse(init.body) })
        return jsonResp(200, {
          ok: true,
          sessionId: NEW_SESSION,
          title: 'Board Deck Q4 (copy)',
          slot: 'final',
          presentationId: COPY_PRES,
          presentationUrl: `${LAYOUT_URL}/p/${COPY_PRES}`,
          slideCount: 7,
          currentStage: 6,
          reused: false,
          session: { id: NEW_SESSION, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() },
        })
      },
      layoutBaseUrl: () => { throw new Error('browser must not read layoutBaseUrl when server duplicate is ON') },
      newId: () => OP_ID,
      now: () => NOW,
      sleep: async () => {},
    },
  })
  assert.equal(okRes.ok, true)
  assert.equal(okRes.sessionId, NEW_SESSION)
  assert.equal(okRes.presentationId, COPY_PRES)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `/api/presentations/${SRC_PRES}/duplicate`)
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(calls[0].body, {
    sourceSessionId: SRC_SESSION,
    slot: 'final',
    operationId: OP_ID,
    shownTitle: 'Board Deck Q4',
  })

  // Rollback error propagation
  const failRes = await cli.runDuplicateDeck({
    source: { sessionId: SRC_SESSION, shownTitle: 'Board Deck Q4', currentStage: 6, slideCount: 7 },
    target: { ok: true, slot: 'final', presentationId: SRC_PRES, url: `${LAYOUT_URL}/p/${SRC_PRES}` },
    deps: {
      fetch: async () => jsonResp(500, { ok: false, step: 'session', message: 'unfinished', strayLayoutPresentationId: COPY_PRES, sessionCleanup: 'removed' }),
      layoutBaseUrl: () => { throw new Error('unused') },
      newId: () => OP_ID,
      now: () => NOW,
      sleep: async () => {},
    },
  })
  assert.equal(failRes.ok, false)
  assert.equal(failRes.step, 'session')
  assert.equal(failRes.strayLayoutPresentationId, COPY_PRES)
})

// 7. Route wiring, strip byte-identity, scope lock, and untouched files
await check('10. strip restores lib/studio-duplicate-deck.ts, registry, and .env.example byte-for-byte; builder/dashboard/prisma untouched', () => {
  const baseClient = git('show', `${PL70_B1_BASE_COMMIT}:${CLIENT_LIB}`)
  const strippedClient = stripPl70B1(CLIENT_LIB, read(CLIENT_LIB))
  assert.equal(strippedClient, baseClient)
  assert.equal(stripPl70B1(CLIENT_LIB, strippedClient), baseClient)

  const baseReg = git('show', `${PL70_B1_BASE_COMMIT}:scripts/studio-later-changes.mjs`)
  const strippedReg = stripPl70B1('scripts/studio-later-changes.mjs', read('scripts/studio-later-changes.mjs'))
  assert.equal(strippedReg, baseReg)

  const baseEnv = git('show', `${PL70_B1_BASE_COMMIT}:.env.example`)
  assert.equal(stripLaterEnvBlocks('.env.example', read('.env.example')), stripLaterEnvBlocks('.env.example', baseEnv))
  assert.equal(read('.env.example').replace(`\n\n${PL70_B1_ENV_BLOCK.trimEnd()}`, ''), baseEnv)
  assert.match(read('.env.example'), /^STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"$/m)
  assert.match(read('.env.example'), /^NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"$/m)
  assert.ok(PL70_B1_ENV_BLOCK.includes('STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"'))
  assert.equal(PL70_B1_REGISTRY_LINES.length, 3)

  // Verify forbidden files are untouched vs base
  for (const untouched of ['app/builder/page.tsx', 'app/(app)/dashboard/page.tsx', 'prisma/schema.prisma']) {
    assert.equal(read(untouched), git('show', `${PL70_B1_BASE_COMMIT}:${untouched}`), `${untouched} MUST NOT be touched in Slice B1`)
  }
  // Verify route file wires dbVerifiedSessionUserId + no-store + flag check before req.json()
  const routeSrc = read(ROUTE_FILE)
  assert.ok(routeSrc.includes('isStudioServerDuplicateDeckEnabled()'))
  assert.ok(routeSrc.indexOf('isStudioServerDuplicateDeckEnabled()') < routeSrc.indexOf('req.json()'))
  assert.ok(routeSrc.includes('dbVerifiedSessionUserId()'))
  assert.ok(routeSrc.includes("'Cache-Control': 'no-store'"))
  for (const rel of PL70_B1_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
  }
})

// 7b. P1 foreign-owner existence guard + P2 decoupled Director entitlement minting
await check('11. foreign-owner conflict returns uniform anti-oracle 404 (0 Layout calls) and lookup throw fails closed 503', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  {
    const { deps, calls } = makeServerDeps({
      hasForeignOwner: async (pid, uid) => {
        calls.hasForeignOwner.push({ pid, uid })
        return true
      },
    })
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
      deps,
    })
    assert.equal(res.status, 404)
    assert.deepEqual(plain(res.body), { error: 'duplicate_not_allowed' })
    assert.equal(calls.hasForeignOwner.length, 1)
    assert.equal(calls.fetch.length, 0, 'Layout MUST NOT be called when another user owns presentationId')
    assert.equal(calls.createCopy.length, 0)
    assert.ok(calls.logs.some((l) => l.event === 'refused' && l.reason === 'foreign_owner_conflict'))
    for (const entry of calls.logs) {
      for (const secret of [USER_A, SRC_SESSION, SRC_PRES, LAYOUT_TOKEN]) {
        assert.ok(!`${entry.event} ${entry.reason}`.includes(secret))
      }
    }
  }
  {
    const { deps, calls } = makeServerDeps({
      hasForeignOwner: async () => { throw new Error('db connection lost') },
    })
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
      deps,
    })
    assert.equal(res.status, 503)
    assert.deepEqual(plain(res.body), { error: 'session_lookup_failed' })
    assert.equal(calls.fetch.length, 0)
    assert.equal(calls.createCopy.length, 0)
  }
})

await check('12. mintDuplicateAdoptEntitlement matches lib/director-rest-entitlement byte-for-byte with STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED off', () => {
  const testSecret = ['test', 'adopt', 'secret', '0123456789abcdef'].join('-')
  const adoptPath = `/api/sessions/${NEW_SESSION}/adopt-duplicate`
  const fixedNow = 1795917600
  const envOn = { DIRECTOR_WS_AUTH_SECRET: testSecret, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'false' }
  const srv = loadTs(SERVER_LIB, envOn)
  const ref = loadTs('lib/director-rest-entitlement.ts', envOn)
  const actual = srv.mintDuplicateAdoptEntitlement({ sub: USER_A, path: adoptPath, nowSeconds: fixedNow })
  const expected = ref.mintRestEntitlement({ sub: USER_A, method: 'POST', path: adoptPath, nowSeconds: fixedNow })
  assert.ok(typeof actual === 'string' && actual.includes('.'))
  assert.equal(actual, expected, 'adopt entitlement token must match lib/director-rest-entitlement byte-for-byte')

  // Unset secret returns null cleanly
  const srvNoSecret = loadTs(SERVER_LIB, {})
  assert.equal(srvNoSecret.mintDuplicateAdoptEntitlement({ sub: USER_A, path: adoptPath, nowSeconds: fixedNow }), null)

  // Verify route.ts wires #658-pattern foreign-owner query and direct adopt minter (not directorRestSignHeaders)
  const routeSrc = read(ROUTE_FILE)
  assert.ok(routeSrc.includes('hasForeignOwner:'))
  assert.ok(routeSrc.includes('userId: { not: userId }'))
  assert.ok(routeSrc.includes('mintDuplicateAdoptEntitlement('))
  assert.ok(!routeSrc.includes('directorRestSignHeaders'))
})

// 8. In-memory mutants (each MUST be caught by an assertion!)
const MUTANTS = [
  {
    name: 'server flag read as truthy instead of === "true"',
    file: SERVER_LIB,
    from: "process.env.STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED === 'true'",
    to: 'Boolean(process.env.STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED)',
    test: async (mod) => {
      const { deps } = makeServerDeps()
      const res = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION }, deps })
      assert.equal(res.status, 404)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'false' },
  },
  {
    name: 'cross-user sourceSession ownership guard removed',
    file: SERVER_LIB,
    from: "if (!sourceSession || sourceSession.status === 'deleted' || sourceSession.userId !== userId)",
    to: "if (!sourceSession || sourceSession.status === 'deleted')",
    test: async (mod) => {
      const { deps, calls } = makeServerDeps({ findSourceSession: async () => makeSourceSession({ userId: USER_B }) })
      const res = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION }, deps })
      assert.equal(res.status, 404)
      assert.equal(calls.fetch.length, 0)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'source slot [id] match guard bypassed',
    file: SERVER_LIB,
    from: 'if (!resolvedSlot) {',
    to: 'if (false) {',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      const res = await mod.executeServerDuplicateDeck({ presentationId: OTHER_PRES, rawBody: { sourceSessionId: SRC_SESSION }, deps })
      assert.equal(res.status, 404)
      assert.equal(calls.fetch.length, 0)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'X-Layout-Service-Token header dropped',
    file: SERVER_LIB,
    from: "'X-Layout-Service-Token': layoutToken,",
    to: '',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(calls.fetch[0].headers['X-Layout-Service-Token'], LAYOUT_TOKEN)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'X-Deckster-User-Id header dropped',
    file: SERVER_LIB,
    from: "'X-Deckster-User-Id': userId,",
    to: '',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(calls.fetch[0].headers['X-Deckster-User-Id'], USER_A)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'partial-failure softDeleteSession rollback skipped',
    file: SERVER_LIB,
    from: 'const cleaned = await deps.softDeleteSession(newSessionId, userId)',
    to: 'const cleaned = true',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps({ finalizeCopySession: async () => { throw new Error('boom') } })
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(calls.softDelete.length, 1)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'Director adopt-duplicate sends extra forbidden key',
    file: SERVER_LIB,
    from: 'body: JSON.stringify({ user_id: userId, presentation_id: copyId }),',
    to: 'body: JSON.stringify({ user_id: userId, presentation_id: copyId, title: copyTitle }),',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps({ directorBaseUrl: () => DIRECTOR_URL })
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.deepEqual(Object.keys(calls.fetch[1].body).sort(), ['presentation_id', 'user_id'])
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'client flag read as truthy instead of === "true"',
    file: CLIENT_LIB,
    from: "process.env.NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED === 'true'",
    to: 'Boolean(process.env.NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED)',
    test: async (mod) => {
      const urls = []
      let seq = 0
      await mod.runDuplicateDeck({
        source: { sessionId: SRC_SESSION, shownTitle: 'Board Deck Q4', currentStage: 6, slideCount: 7 },
        target: { ok: true, slot: 'final', presentationId: SRC_PRES, url: `${LAYOUT_URL}/p/${SRC_PRES}` },
        deps: {
          fetch: async (url, init = {}) => {
            urls.push(String(url))
            if (String(url).includes('/duplicate')) return jsonResp(200, { success: true, presentation_id: COPY_PRES, url: `/p/${COPY_PRES}`, slide_count: 7, reused: false })
            return jsonResp(200, { session: { id: NEW_SESSION } })
          },
          layoutBaseUrl: () => LAYOUT_URL,
          newId: () => (++seq === 1 ? OP_ID : NEW_SESSION),
          now: () => NOW,
          sleep: async () => {},
        },
      })
      assert.ok(urls[0].startsWith(LAYOUT_URL))
    },
    env: { NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'false' },
  },
  {
    name: 'foreign-owner conflict check bypassed',
    file: SERVER_LIB,
    from: 'if (foreignOwned) {',
    to: 'if (false) {',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps({ hasForeignOwner: async () => true })
      const res = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION }, deps })
      assert.equal(res.status, 404)
      assert.equal(calls.fetch.length, 0)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'adopt entitlement signing domain corrupted',
    file: SERVER_LIB,
    from: "const ADOPT_ENTITLEMENT_DOMAIN = 'deckster-rest-v1.'",
    to: "const ADOPT_ENTITLEMENT_DOMAIN = 'deckster-ws-v1.'",
    test: async (mod) => {
      const testSecret = ['test', 'adopt', 'secret', '0123456789abcdef'].join('-')
      const adoptPath = `/api/sessions/${NEW_SESSION}/adopt-duplicate`
      const fixedNow = 1795917600
      const ref = loadTs('lib/director-rest-entitlement.ts', { DIRECTOR_WS_AUTH_SECRET: testSecret })
      const actual = mod.mintDuplicateAdoptEntitlement({ sub: USER_A, path: adoptPath, nowSeconds: fixedNow })
      const expected = ref.mintRestEntitlement({ sub: USER_A, method: 'POST', path: adoptPath, nowSeconds: fixedNow })
      assert.equal(actual, expected)
    },
    env: { DIRECTOR_WS_AUTH_SECRET: ['test', 'adopt', 'secret', '0123456789abcdef'].join('-') },
  },
]

let caught = 0
const missed = []
for (const m of MUTANTS) {
  const orig = read(m.file)
  assert.equal(orig.split(m.from).length, 2, `mutant anchor must match once: ${m.name}`)
  const mutatedSrc = orig.replace(m.from, m.to)
  const mod = loadTs(m.file, m.env, {}, mutatedSrc)
  let failedAsExpected = false
  try {
    await m.test(mod)
  } catch (err) {
    if (err?.code === 'ERR_ASSERTION') failedAsExpected = true
    else throw err
  }
  if (failedAsExpected) {
    caught++
    console.log(`CAUGHT mutant: ${m.name}`)
  } else {
    missed.push(m.name)
    console.error(`MISSED mutant: ${m.name}`)
  }
}

console.log(`SUMMARY: ${passed} checks passed, ${failed.length} failed; ${caught}/${MUTANTS.length} mutants caught (${missed.length} missed)`)
if (failed.length > 0 || missed.length > 0) process.exit(1)
