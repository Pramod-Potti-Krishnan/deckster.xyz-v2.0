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
import { LATER_STRIPS } from './studio-later-changes.mjs' // PL-70 STEP B2
import { stripStudioRow5ServerAuth } from './studio-row5-server-auth-strip.mjs' // ROW5-SERVER-AUTH

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const plain = (value) => JSON.parse(JSON.stringify(value))
const read = (rel) => stripStudioRow5ServerAuth(rel, fs.readFileSync(path.join(root, rel), 'utf8')) // ROW5-SERVER-AUTH
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })

const SERVER_LIB = 'lib/studio-duplicate-deck-server.ts'
const CLIENT_LIB = 'lib/studio-duplicate-deck.ts'
const ROUTE_FILE = 'app/api/presentations/[id]/duplicate/route.ts'

function loadTs(rel, env = {}, overrides = {}, sourceOverride = null, globalsOverride = {}) {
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
    Uint8Array,
    console,
    Date,
    Set,
    Map,
    Array,
    encodeURIComponent,
    decodeURIComponent,
    URL,
    AbortSignal,
    ...globalsOverride,
  })
  return mod.exports
}

const USER_A = 'cm1useraaaaaaaaaaaaaaaaaaa'
const USER_B = 'cm1userbbbbbbbbbbbbbbbbbbb'
const SRC_SESSION = 'src-session-1111-4000-8000-000000000001'
const SRC_PRES = '11111111-1111-4111-8111-111111111111'
const OTHER_PRES = '22222222-2222-4222-8222-222222222222'
const COPY_PRES = '33333333-3333-4333-8333-333333333333'
const FRESH_SESSION = '44444444-4444-4444-8444-444444444444'
const OP_ID = '55555555-5555-4555-8555-555555555555'
const LAYOUT_URL = 'https://layout.example.invalid'
const DIRECTOR_URL = 'https://director.example.invalid'
const LAYOUT_TOKEN = 'fake-layout-tok'
const VIEWER_TICKET = 'test-edit-viewer-ticket-token'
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
  const sessions = new Map()
  const calls = {
    findSource: [],
    hasForeignOwner: [],
    findExistingCopy: [],
    createCopy: [],
    finalizeCopy: [],
    softDelete: [],
    fetch: [],
    logs: [],
  }
  let idSeq = 0
  let duplicateCalls = 0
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
    findExistingCopySession: async (sessionId, userId) => {
      calls.findExistingCopy.push({ sessionId, userId })
      const row = sessions.get(sessionId)
      if (!row || row.userId !== userId) return null
      return { ...row }
    },
    createCopySession: async (input) => {
      calls.createCopy.push(input)
      if (sessions.has(input.sessionId)) {
        const err = new Error('Unique constraint failed')
        err.code = 'P2002'
        throw err
      }
      const row = {
        id: input.sessionId,
        userId: input.userId,
        title: input.title,
        status: 'active',
        currentStage: 1,
        slideCount: 0,
        finalPresentationId: null,
        finalPresentationUrl: null,
        strawmanPresentationId: null,
        strawmanPreviewUrl: null,
        blankPresentationId: null,
        blankPresentationUrl: null,
      }
      sessions.set(input.sessionId, row)
      return { ...row }
    },
    finalizeCopySession: async (input) => {
      calls.finalizeCopy.push(input)
      const prev = sessions.get(input.sessionId)
      if (prev) {
        if (prev.userId !== input.userId) return null
        if (prev.finalPresentationId || prev.strawmanPresentationId || prev.blankPresentationId) return null
      }
      const baseRow = prev ?? { id: input.sessionId, userId: input.userId, title: 'Board Deck Q4 (copy)', status: 'active' }
      const updated = {
        ...baseRow,
        title: input.title ?? baseRow.title,
        status: 'active',
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
        currentStage: input.currentStage,
        slideCount: input.slideCount,
        finalPresentationId: input.slot === 'final' ? input.presentationId : null,
        finalPresentationUrl: input.slot === 'final' ? input.presentationUrl : null,
        strawmanPresentationId: input.slot === 'strawman' ? input.presentationId : null,
        strawmanPreviewUrl: input.slot === 'strawman' ? input.presentationUrl : null,
        blankPresentationId: input.slot === 'blank' ? input.presentationId : null,
        blankPresentationUrl: input.slot === 'blank' ? input.presentationUrl : null,
      }
      sessions.set(input.sessionId, updated)
      return { ...updated }
    },
    softDeleteSession: async (sessionId, userId) => {
      calls.softDelete.push({ sessionId, userId })
      const row = sessions.get(sessionId)
      if (
        row &&
        row.userId === userId &&
        row.status !== 'deleted' &&
        !row.finalPresentationId &&
        !row.strawmanPresentationId &&
        !row.blankPresentationId
      ) {
        row.status = 'deleted'
        return true
      }
      return false
    },
    layoutServiceToken: () => LAYOUT_TOKEN,
    layoutBaseUrl: () => LAYOUT_URL,
    directorBaseUrl: () => null,
    directorEntitlementHeader: () => ENTITLEMENT_VAL,
    fetch: async (url, init = {}) => {
      const parsedBody = typeof init.body === 'string' ? JSON.parse(init.body) : null
      calls.fetch.push({ url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: parsedBody })
      if (String(url).includes('/viewer-ticket')) {
        return jsonResp(200, { ticket: VIEWER_TICKET, expires_in: 600, url: `/p/${SRC_PRES}?t=${VIEWER_TICKET}` })
      }
      if (String(url).includes('/adopt-duplicate')) {
        return jsonResp(200, { adopted: true })
      }
      duplicateCalls += 1
      return jsonResp(200, {
        success: true,
        id: COPY_PRES,
        presentation_id: COPY_PRES,
        url: `/p/${COPY_PRES}`,
        presentation_url: `/p/${COPY_PRES}`,
        slide_count: 7,
        reused: duplicateCalls > 1,
      })
    },
    newId: () => (++idSeq === 1 ? FRESH_SESSION : OP_ID),
    now: () => NOW,
    log: (event, reason) => calls.logs.push({ event, reason }),
    ...over,
  }
  return { deps, calls, sessions }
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
          if (init.method === 'POST') return jsonResp(201, { session: { id: FRESH_SESSION } })
          return jsonResp(200, { session: { id: FRESH_SESSION } })
        },
        layoutBaseUrl: () => LAYOUT_URL,
        newId: () => (++seq === 1 ? OP_ID : FRESH_SESSION),
        now: () => NOW,
        sleep: async () => {},
      },
    })
    assert.equal(res.ok, true)
    assert.deepEqual(seen, [
      `POST ${LAYOUT_URL}/api/presentations/${SRC_PRES}/duplicate`,
      'POST /api/sessions',
      `PATCH /api/sessions/${FRESH_SESSION}`,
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

// 3. Studio source ownership + slot match guard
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
    for (const entry of calls.logs) {
      const text = `${entry.event} ${entry.reason}`
      for (const secret of [USER_A, USER_B, SRC_SESSION, SRC_PRES, OTHER_PRES, LAYOUT_TOKEN, VIEWER_TICKET, ENTITLEMENT_VAL]) {
        assert.ok(!text.includes(secret), `log leaked sensitive value in ${sc.label}`)
      }
    }
  }
})

// 4. Happy path: viewer-ticket?scope=edit -> /duplicate (X-Layout-Viewer-Ticket ONLY) -> DB -> Director adopt
await check('6. happy path mints edit ticket, calls /duplicate with X-Layout-Viewer-Ticket ONLY, persists session, adopts in Director', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const expectedSid = srv.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID)
  const { deps, calls } = makeServerDeps({ directorBaseUrl: () => DIRECTOR_URL })
  const res = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps,
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.sessionId, expectedSid)
  assert.match(expectedSid, /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(res.body.presentationId, COPY_PRES)
  assert.equal(res.body.presentationUrl, `${LAYOUT_URL}/p/${COPY_PRES}`)
  assert.equal(res.body.slot, 'final')
  assert.equal(res.body.directorAdopted, true)

  // Call 0: /viewer-ticket?scope=edit carries service token + verified user id
  assert.equal(calls.fetch.length, 3)
  assert.equal(calls.fetch[0].url, `${LAYOUT_URL}/api/presentations/${SRC_PRES}/viewer-ticket?scope=edit`)
  assert.equal(calls.fetch[0].headers['X-Layout-Service-Token'], LAYOUT_TOKEN)
  assert.equal(calls.fetch[0].headers['X-Deckster-User-Id'], USER_A)

  // Call 1: /duplicate carries X-Layout-Viewer-Ticket ONLY (NEVER X-Layout-Service-Token or X-Deckster-User-Id!)
  assert.equal(calls.fetch[1].url, `${LAYOUT_URL}/api/presentations/${SRC_PRES}/duplicate`)
  assert.equal(calls.fetch[1].headers['X-Layout-Viewer-Ticket'], VIEWER_TICKET)
  assert.equal(calls.fetch[1].headers['X-Layout-Service-Token'], undefined)
  assert.equal(calls.fetch[1].headers['X-Deckster-User-Id'], undefined)
  assert.deepEqual(calls.fetch[1].body, { operation_id: OP_ID, title: 'Board Deck Q4 (copy)' })

  // DB creation & finalization
  assert.equal(calls.createCopy.length, 1)
  assert.deepEqual(plain(calls.createCopy[0]), { sessionId: expectedSid, userId: USER_A, title: 'Board Deck Q4 (copy)' })
  assert.equal(calls.finalizeCopy.length, 1)
  assert.equal(calls.finalizeCopy[0].presentationId, COPY_PRES)
  assert.equal(calls.finalizeCopy[0].presentationUrl, `${LAYOUT_URL}/p/${COPY_PRES}`)
  assert.deepEqual(plain(calls.finalizeCopy[0].copiedFrom), { sessionId: SRC_SESSION, title: 'Board Deck Q4' })

  // Call 2: Director adopt-duplicate carries exact 2-key body + entitlement
  assert.equal(calls.fetch[2].url, `${DIRECTOR_URL}/api/sessions/${expectedSid}/adopt-duplicate`)
  assert.equal(calls.fetch[2].headers['X-Deckster-Entitlement'], ENTITLEMENT_VAL)
  assert.deepEqual(Object.keys(calls.fetch[2].body).sort(), ['presentation_id', 'user_id'])
  assert.deepEqual(plain(calls.fetch[2].body), { user_id: USER_A, presentation_id: COPY_PRES })
})

await check('7. Director 404 (adopt flag off) leaves copy successful with directorAdopted=false', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const { deps, calls } = makeServerDeps({
    directorBaseUrl: () => DIRECTOR_URL,
    fetch: async (url) => {
      calls.fetch.push({ url: String(url) })
      if (String(url).includes('/viewer-ticket')) return jsonResp(200, { ticket: VIEWER_TICKET })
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
  const expectedSid = srv.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID)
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
    assert.deepEqual(calls.softDelete, [{ sessionId: expectedSid, userId: USER_A }])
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

// 6. Client gated branch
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
          sessionId: FRESH_SESSION,
          title: 'Board Deck Q4 (copy)',
          slot: 'final',
          presentationId: COPY_PRES,
          presentationUrl: `${LAYOUT_URL}/p/${COPY_PRES}`,
          slideCount: 7,
          currentStage: 6,
          reused: false,
          session: { id: FRESH_SESSION, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() },
        })
      },
      layoutBaseUrl: () => { throw new Error('browser must not read layoutBaseUrl when server duplicate is ON') },
      newId: () => OP_ID,
      now: () => NOW,
      sleep: async () => {},
    },
  })
  assert.equal(okRes.ok, true)
  assert.equal(okRes.sessionId, FRESH_SESSION)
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

// 7. Strip byte-identity, scope lock, and untouched files
await check('10. strip restores lib/studio-duplicate-deck.ts, registry, and .env.example byte-for-byte; builder/dashboard/prisma untouched', () => {
  // Strip the newest registered changes first, leaving the B1 additions under test. // PL-70 STEP B2
  const stripPeers = (rel, text) => LATER_STRIPS.slice().reverse().filter(strip => strip !== stripPl70B1) // PL-70 STEP B2
    .reduce((out, strip) => strip(rel, out) ?? out, text) // PL-70 STEP B2
  const baseClient = git('show', `${PL70_B1_BASE_COMMIT}:${CLIENT_LIB}`)
  const strippedClient = stripPl70B1(CLIENT_LIB, read(CLIENT_LIB))
  assert.equal(strippedClient, baseClient)
  assert.equal(stripPl70B1(CLIENT_LIB, strippedClient), baseClient)

  for (const rel of ['scripts/test-studio-compose-entitlement.mjs', 'scripts/test-studio-pl61-dashboard-thumbnail.mjs']) {
    const prior = git('show', `${PL70_B1_BASE_COMMIT}:${rel}`)
    const current = read(rel)
    assert.ok(current !== prior, `${rel} contains its B1 proof adjustment`)
    assert.equal(stripPl70B1(rel, current), prior, `${rel} restores byte-for-byte`)
  }

  const baseReg = git('show', `${PL70_B1_BASE_COMMIT}:scripts/studio-later-changes.mjs`)
  const registry = 'scripts/studio-later-changes.mjs' // PL-70 STEP B2
  const strippedReg = stripPl70B1(registry, stripPeers(registry, read(registry)))
  assert.equal(strippedReg, stripPeers(registry, baseReg))

  const baseEnv = git('show', `${PL70_B1_BASE_COMMIT}:.env.example`)
  assert.equal(stripLaterEnvBlocks('.env.example', read('.env.example')), stripLaterEnvBlocks('.env.example', baseEnv))
  assert.equal(stripPeers('.env.example', read('.env.example')).replace(`\n\n${PL70_B1_ENV_BLOCK.trimEnd()}`, ''), stripPeers('.env.example', baseEnv))
  assert.match(read('.env.example'), /^STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"$/m)
  assert.match(read('.env.example'), /^NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"$/m)
  assert.ok(PL70_B1_ENV_BLOCK.includes('STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED="false"'))
  assert.equal(PL70_B1_REGISTRY_LINES.length, 3)

  const schema = 'prisma/schema.prisma' // PL-70 STEP B2
  assert.equal(stripPeers(schema, read(schema)), stripPeers(schema, git('show', `${PL70_B1_BASE_COMMIT}:${schema}`)), 'Prisma schema MUST NOT be touched in Slice B1') // PL-70 STEP B2
  for (const untouched of ['app/builder/page.tsx', 'app/(app)/dashboard/page.tsx']) {
    assert.equal(stripPeers(untouched, read(untouched)), stripPeers(untouched, git('show', `${PL70_B1_BASE_COMMIT}:${untouched}`)), `${untouched} MUST NOT be touched in Slice B1`) // ROW5-SERVER-AUTH
  }
  const routeSrc = read(ROUTE_FILE)
  assert.ok(routeSrc.includes('isStudioServerDuplicateDeckEnabled()'))
  assert.ok(routeSrc.indexOf('isStudioServerDuplicateDeckEnabled()') < routeSrc.indexOf('req.json()'))
  assert.ok(routeSrc.includes('dbVerifiedSessionUserId()'))
  assert.ok(routeSrc.includes("'Cache-Control': 'no-store'"))
  for (const rel of PL70_B1_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
  }
})

// 8. P1 foreign-owner existence guard + P2 decoupled Director entitlement minting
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
    assert.equal(calls.fetch.length, 0)
    assert.equal(calls.createCopy.length, 0)
    assert.ok(calls.logs.some((l) => l.event === 'refused' && l.reason === 'foreign_owner_conflict'))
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
  const adoptPath = `/api/sessions/${FRESH_SESSION}/adopt-duplicate`
  const fixedNow = 1795917600
  const envOn = { DIRECTOR_WS_AUTH_SECRET: testSecret, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'false' }
  const srv = loadTs(SERVER_LIB, envOn)
  const ref = loadTs('lib/director-rest-entitlement.ts', envOn)
  const actual = srv.mintDuplicateAdoptEntitlement({ sub: USER_A, path: adoptPath, nowSeconds: fixedNow })
  const expected = ref.mintRestEntitlement({ sub: USER_A, method: 'POST', path: adoptPath, nowSeconds: fixedNow })
  assert.ok(typeof actual === 'string' && actual.includes('.'))
  assert.equal(actual, expected)

  const srvNoSecret = loadTs(SERVER_LIB, {})
  assert.equal(srvNoSecret.mintDuplicateAdoptEntitlement({ sub: USER_A, path: adoptPath, nowSeconds: fixedNow }), null)

  const routeSrc = read(ROUTE_FILE)
  assert.ok(routeSrc.includes('hasForeignOwner:'))
  assert.ok(routeSrc.includes('findExistingCopySession:'))
  assert.ok(routeSrc.includes('where: { id: sessionId, userId }'))
  assert.ok(routeSrc.includes('userId: { not: userId }'))
  assert.ok(routeSrc.includes('mintDuplicateAdoptEntitlement('))
  assert.ok(!routeSrc.includes('directorRestSignHeaders'))
})

// 9. REVIEW-CX P2 #1: sequential retry & concurrent P2002 idempotency
await check('13. sequential retry with same operationId reuses exact Studio session (1 created row, reused=true, user-scoped id)', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const { deps, calls, sessions } = makeServerDeps()
  const first = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps,
  })
  const second = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps,
  })
  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  assert.equal(first.body.sessionId, second.body.sessionId)
  assert.equal(second.body.reused, true)
  assert.equal(calls.createCopy.length, 1, 'retry MUST NOT create a second Studio session')
  assert.equal(calls.finalizeCopy.length, 1, 'already-finalized session is reused without overwriting')
  assert.equal(sessions.size, 1)
  assert.equal(calls.softDelete.length, 0)

  // Deterministic session ID is scoped to userId (zero cross-user collision)
  assert.notEqual(
    srv.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID),
    srv.deriveCopySessionId(USER_B, SRC_SESSION, SRC_PRES, OP_ID),
  )
})

await check('14. concurrent P2002 race returns winning session without creating a 2nd row or soft-deleting the winner', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const expectedSid = srv.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID)
  const winnerRow = {
    id: expectedSid,
    userId: USER_A,
    title: 'Board Deck Q4 (copy)',
    status: 'active',
    currentStage: 6,
    slideCount: 7,
    finalPresentationId: COPY_PRES,
    finalPresentationUrl: `${LAYOUT_URL}/p/${COPY_PRES}`,
  }
  let findCalls = 0
  const { deps, calls } = makeServerDeps({
    findExistingCopySession: async (sessionId, userId) => {
      calls.findExistingCopy.push({ sessionId, userId })
      findCalls += 1
      // First read sees nothing (race window); post-P2002 re-read sees winner's committed session
      return findCalls === 1 ? null : { ...winnerRow }
    },
    createCopySession: async (input) => {
      calls.createCopy.push(input)
      const err = new Error('Unique constraint failed on the fields: (`id`)')
      err.code = 'P2002'
      throw err
    },
  })
  const res = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps,
  })
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.sessionId, expectedSid)
  assert.equal(res.body.reused, true)
  assert.equal(calls.softDelete.length, 0, 'concurrent P2002 loser MUST NEVER soft-delete the winner')
  assert.equal(calls.finalizeCopy.length, 0)
})

// 10. REVIEW-CX P2 #2: fail-closed Layout /viewer-ticket?scope=edit preflight
await check('15. Layout /viewer-ticket?scope=edit 403/404(auth-off)/503/missing-ticket fail closed with 0 /duplicate calls', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const cases = [
    { label: '403 owner mismatch', resp: jsonResp(403, { detail: 'Not the deck owner' }), wantStatus: 404, wantError: 'duplicate_not_allowed' },
    { label: '404 Layout auth off', resp: jsonResp(404, { detail: 'Not Found' }), wantStatus: 503, wantError: 'layout_owner_check_unavailable' },
    { label: '404 source missing', resp: jsonResp(404, { detail: 'Presentation not found' }), wantStatus: 404, wantError: 'source_missing' },
    { label: '503 Layout ticket error', resp: jsonResp(503, { detail: 'unavailable' }), wantStatus: 502, wantError: 'layout_owner_check_failed' },
    { label: '200 missing ticket', resp: jsonResp(200, { expires_in: 600 }), wantStatus: 502, wantError: 'layout_owner_check_failed' },
  ]
  for (const c of cases) {
    const { deps, calls } = makeServerDeps({
      fetch: async (url, init = {}) => {
        calls.fetch.push({ url: String(url), headers: init.headers ?? {} })
        if (String(url).includes('/viewer-ticket')) return c.resp
        throw new Error('/duplicate MUST NOT be called when viewer-ticket fails')
      },
    })
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
      deps,
    })
    assert.equal(res.status, c.wantStatus, c.label)
    assert.equal(res.body.error, c.wantError, c.label)
    assert.equal(calls.fetch.length, 1, `${c.label}: only viewer-ticket should be called`)
    assert.ok(calls.fetch[0].url.includes('/viewer-ticket?scope=edit'), c.label)
    assert.equal(calls.createCopy.length, 0, c.label)
  }

  // Also check /duplicate returning 403 maps to uniform anti-oracle 404
  {
    const { deps } = makeServerDeps({
      fetch: async (url) => {
        if (String(url).includes('/viewer-ticket')) return jsonResp(200, { ticket: VIEWER_TICKET })
        return jsonResp(403, { detail: 'Not the deck owner' })
      },
    })
    const res = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID },
      deps,
    })
    assert.equal(res.status, 404)
    assert.deepEqual(plain(res.body), { error: 'duplicate_not_allowed' })
  }
})

// 10b. REVIEW-CX remaining P2: transient finalization failure recovery & concurrent-completion preservation
await check('16. transient finalization failure soft-deletes incomplete row and retry recovers to 200 (never 409); user-deleted completed deck still refuses 409', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  let finalizeAttempt = 0
  const base = makeServerDeps()
  const origFinalize = base.deps.finalizeCopySession
  base.deps.finalizeCopySession = async (input) => {
    finalizeAttempt += 1
    if (finalizeAttempt === 1) throw new Error('transient db timeout')
    return await origFinalize(input)
  }

  // First attempt: creates row, fails finalization, soft-deletes incomplete row -> 500
  const first = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps: base.deps,
  })
  assert.equal(first.status, 500)
  assert.equal(first.body.error, 'session_unfinished')
  assert.equal(first.body.sessionCleanup, 'removed')
  const sid = srv.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID)
  assert.equal(base.sessions.get(sid)?.status, 'deleted')
  assert.equal(base.sessions.get(sid)?.finalPresentationId, null)

  // Retry with the same operationId: recovers soft-deleted incomplete row -> 200 (NEVER 409!)
  const second = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps: base.deps,
  })
  assert.equal(second.status, 200)
  assert.equal(second.body.ok, true)
  assert.equal(second.body.sessionId, sid)
  assert.equal(second.body.reused, true)
  assert.equal(base.sessions.size, 1)
  assert.equal(base.sessions.get(sid)?.status, 'active')
  assert.equal(base.sessions.get(sid)?.finalPresentationId, COPY_PRES)

  // User later deletes the completed copy deck -> retry with same operationId refuses 409 (never resurrects)
  base.sessions.get(sid).status = 'deleted'
  const third = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps: base.deps,
  })
  assert.equal(third.status, 409)
  assert.equal(third.body.error, 'duplicate_session_conflict')
})

await check('17. concurrent interleaving: creator failure after peer finalization preserves completed session (0 softDelete, returns 200) + route.ts atomic null-slot guard', async () => {
  const srv = loadTs(SERVER_LIB, { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' })
  const base = makeServerDeps()
  const origFinalize = base.deps.finalizeCopySession

  let releaseReq1Finalize
  const req1StartedFinalize = new Promise((resolve) => {
    let callNum = 0
    base.deps.finalizeCopySession = async (input) => {
      callNum += 1
      if (callNum === 1) {
        resolve()
        await new Promise((r) => { releaseReq1Finalize = r })
        throw new Error('creator finalization timed out after peer completed')
      }
      return await origFinalize(input)
    }
  })

  // Start Req 1 (creator): creates deterministic session and pauses in finalizeCopySession
  const p1 = srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps: base.deps,
  })
  await req1StartedFinalize

  // Start Req 2 (concurrent retry): finds incomplete row, finalizes it cleanly, returns 200
  const r2 = await srv.executeServerDuplicateDeck({
    presentationId: SRC_PRES,
    rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
    deps: base.deps,
  })
  assert.equal(r2.status, 200)
  assert.equal(r2.body.ok, true)

  // Now Req 1's finalizeCopySession fails: cleanup MUST NOT soft-delete the completed session!
  releaseReq1Finalize()
  const r1 = await p1
  assert.equal(r1.status, 200)
  assert.equal(r1.body.ok, true)
  assert.equal(r1.body.sessionId, r2.body.sessionId)
  assert.equal(r1.body.reused, true)
  assert.equal(base.calls.softDelete.length, 0, 'creator failure MUST NEVER soft-delete a completed shared session')
  const stored = base.sessions.get(r2.body.sessionId)
  assert.equal(stored?.status, 'active')
  assert.equal(stored?.finalPresentationId, COPY_PRES)

  // Also cover the tight commit window between pre-cleanup read and atomic softDeleteSession:
  // pre-cleanup findExistingCopySession sees incomplete, peer finalizes right before updateMany,
  // atomic softDeleteSession returns false (row untouched), post-softDelete re-read returns 200!
  {
    const tight = makeServerDeps()
    const origFind = tight.deps.findExistingCopySession
    const origSoftDelete = tight.deps.softDeleteSession
    let findCount = 0
    tight.deps.finalizeCopySession = async () => {
      throw new Error('creator timed out before peer committed')
    }
    tight.deps.findExistingCopySession = async (sessionId, userId) => {
      findCount += 1
      return await origFind(sessionId, userId)
    }
    tight.deps.softDeleteSession = async (sessionId, userId) => {
      // Peer commits right between pre-cleanup read and atomic updateMany!
      const row = tight.sessions.get(sessionId)
      row.finalPresentationId = COPY_PRES
      row.finalPresentationUrl = `${LAYOUT_URL}/p/${COPY_PRES}`
      row.status = 'active'
      return await origSoftDelete(sessionId, userId)
    }
    const tightRes = await srv.executeServerDuplicateDeck({
      presentationId: SRC_PRES,
      rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' },
      deps: tight.deps,
    })
    assert.equal(tightRes.status, 200)
    assert.equal(tightRes.body.ok, true)
    assert.equal(tightRes.body.reused, true)
    assert.equal(tight.calls.softDelete.length, 1)
    assert.equal(findCount, 3, 'initial read + pre-cleanup read + post-softDelete re-read')
    const tightRow = tight.sessions.get(tightRes.body.sessionId)
    assert.equal(tightRow?.status, 'active')
    assert.equal(tightRow?.finalPresentationId, COPY_PRES)
  }

  // Verify route.ts Prisma guards: lookup includes deleted, atomic incomplete-only finalize + sessionStateCache upsert, softDelete guards all 3 slots null
  const routeSrc = read(ROUTE_FILE)
  assert.ok(!routeSrc.includes("status: { not: 'deleted' },\n          },\n          select: COPY_SESSION_SELECT"))
  assert.ok(routeSrc.includes("title,\n              status: 'active',"))
  assert.ok(routeSrc.includes('finalPresentationId: null,'))
  assert.ok(routeSrc.includes('strawmanPresentationId: null,'))
  assert.ok(routeSrc.includes('blankPresentationId: null,'))
  assert.ok(routeSrc.includes('if (updated.count === 0) return null'))
  assert.ok(routeSrc.includes('tx.sessionStateCache.upsert('))
  assert.ok(routeSrc.includes('return updated.count > 0'))
})

// 10c. REVIEW-CX repin #3 P2: compiled route.ts + in-memory Prisma double atomic finalizeCopySession
function makeInMemoryRouteHarness(routeSourceOverride = null, hooks = {}) {
  const rows = new Map()
  const caches = new Map()
  const stats = { chatSessionWrites: 0, stateCacheWrites: 0, softDeleteMatches: 0 }
  rows.set(SRC_SESSION, {
    ...makeSourceSession(),
    createdAt: NOW,
    updatedAt: NOW,
  })

  const matchesWhere = (row, where = {}) => {
    for (const [k, cond] of Object.entries(where)) {
      if (k === 'OR') {
        if (!cond.some((sub) => matchesWhere(row, sub))) return false
        continue
      }
      const val = row[k] ?? null
      if (cond && typeof cond === 'object' && !Array.isArray(cond) && 'not' in cond) {
        if (val === cond.not) return false
      } else if (val !== cond) {
        return false
      }
    }
    return true
  }

  const pickSelect = (row, select) => {
    if (!select) return { ...row }
    const out = {}
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k] ?? null
    }
    return out
  }

  const txClient = {
    chatSession: {
      findUnique: async ({ where, select }) => {
        const row = rows.get(where.id)
        return row ? pickSelect(row, select) : null
      },
      findFirst: async ({ where, select }) => {
        for (const row of rows.values()) {
          if (matchesWhere(row, where)) return pickSelect(row, select)
        }
        return null
      },
      create: async ({ data, select }) => {
        if (rows.has(data.id)) {
          const e = new Error('Unique constraint failed')
          e.code = 'P2002'
          throw e
        }
        const row = {
          finalPresentationId: null,
          finalPresentationUrl: null,
          strawmanPresentationId: null,
          strawmanPreviewUrl: null,
          blankPresentationId: null,
          blankPresentationUrl: null,
          slideCount: 0,
          createdAt: NOW,
          updatedAt: NOW,
          ...data,
        }
        rows.set(row.id, row)
        stats.chatSessionWrites += 1
        return pickSelect(row, select)
      },
      updateMany: async ({ where, data }) => {
        if (hooks.beforeUpdateMany) await hooks.beforeUpdateMany({ where, data, rows })
        let count = 0
        for (const row of rows.values()) {
          if (matchesWhere(row, where)) {
            Object.assign(row, data)
            count += 1
            stats.chatSessionWrites += 1
            if (data.status === 'deleted') stats.softDeleteMatches += 1
          }
        }
        return { count }
      },
    },
    sessionStateCache: {
      upsert: async ({ where, create, update }) => {
        const prev = caches.get(where.sessionId)
        caches.set(where.sessionId, prev ? { ...prev, ...update } : { ...create })
        stats.stateCacheWrites += 1
        return caches.get(where.sessionId)
      },
    },
  }

  const prisma = {
    ...txClient,
    $transaction: async (fn) => fn(txClient),
  }

  const routeEnv = {
    STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true',
    LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN,
  }
  const approvalState = { approved: true }
  const routeMod = loadTs(
    ROUTE_FILE,
    routeEnv,
    {
      'next/server': {
        NextResponse: {
          json: (body, init = {}) => ({ status: init.status ?? 200, headers: init.headers ?? {}, body }),
        },
      },
      '@/lib/prisma': { prisma },
      '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_URL },
      '@/lib/studio-director-rest-sign': { dbVerifiedSessionUserId: async () => USER_A },
      '@/lib/api-hardening': {
        requireApprovedUser: async () =>
          approvalState.approved
            ? null
            : { status: 403, headers: { 'Cache-Control': 'no-store' }, body: { error: 'account_pending_approval' } },
      },
    },
    routeSourceOverride,
    {
      fetch: async (url) => {
        if (String(url).includes('/viewer-ticket')) {
          return jsonResp(200, { ticket: VIEWER_TICKET, expires_in: 600 })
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
    },
  )

  const post = (body) =>
    routeMod.POST(
      { json: async () => body },
      { params: Promise.resolve({ id: SRC_PRES }) },
    )

  return { post, rows, caches, stats, approvalState }
}

await check('18. compiled route.ts + in-memory Prisma double: delayed finalize NEVER resurrects owner-deleted completed deck (409, 0 writes) & handles competing active completion (200) + tombstone recovery + creator-error overlap', async () => {
  // Piece 002 (CA2-2359 §B.2): unapproved user is refused 403 before any Prisma or Layout work
  {
    const h = makeInMemoryRouteHarness()
    h.approvalState.approved = false
    const denied = await h.post({ sourceSessionId: SRC_SESSION, operationId: OP_ID })
    assert.equal(denied.status, 403)
    assert.equal(denied.body.error, 'account_pending_approval')
    assert.equal(h.stats.chatSessionWrites, 0)
  }
  // (i) Exact REVIEW-CX P2 probe: two requests poised at incomplete row -> req 1 finalizes (200)
  // -> owner deletes completed row (status='deleted') -> delayed req 2 -> 0 writes, stays deleted, 409!
  {
    let finalizeCalls = 0
    let releaseDelayed
    const delayedPoised = new Promise((resolve) => {
      const origResolve = resolve
      var hook = async ({ data }) => {
        if (data.status === 'active') {
          finalizeCalls += 1
          if (finalizeCalls === 1) {
            origResolve()
            await new Promise((r) => { releaseDelayed = r })
          }
        }
      }
      thisHook = hook
    })
    var thisHook
    const h = makeInMemoryRouteHarness(null, { beforeUpdateMany: (ctx) => thisHook(ctx) })
    const pDelayed = h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    await delayedPoised

    // Competing request completes the shared row -> 200
    const rWinner = await h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    assert.equal(rWinner.status, 200)
    assert.equal(rWinner.body.ok, true)
    const copySid = rWinner.body.sessionId
    assert.equal(h.rows.get(copySid).status, 'active')

    // Owner deliberately deletes the completed copy deck
    h.rows.get(copySid).status = 'deleted'
    const writesBeforeDelayed = h.stats.chatSessionWrites
    const cacheWritesBeforeDelayed = h.stats.stateCacheWrites

    // Delayed request's finalize now runs: MUST NOT write or resurrect; MUST return 409!
    releaseDelayed()
    const rDelayed = await pDelayed
    assert.equal(rDelayed.status, 409)
    assert.equal(rDelayed.body.error, 'duplicate_session_conflict')
    assert.equal(h.stats.chatSessionWrites, writesBeforeDelayed, 'delayed finalize MUST NOT write chatSession after owner delete')
    assert.equal(h.stats.stateCacheWrites, cacheWritesBeforeDelayed, 'delayed finalize MUST NOT write sessionStateCache after owner delete')
    assert.equal(h.rows.get(copySid).status, 'deleted', 'owner-deleted completed row MUST stay deleted')
  }

  // (ii) Delayed request after competing active completion (owner did NOT delete): 0 writes, 200 reused:true
  {
    let finalizeCalls = 0
    let releaseDelayed
    let hookFn
    const delayedPoised = new Promise((resolve) => {
      hookFn = async ({ data }) => {
        if (data.status === 'active') {
          finalizeCalls += 1
          if (finalizeCalls === 1) {
            resolve()
            await new Promise((r) => { releaseDelayed = r })
          }
        }
      }
    })
    const h = makeInMemoryRouteHarness(null, { beforeUpdateMany: (ctx) => hookFn(ctx) })
    const pDelayed = h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    await delayedPoised

    const rWinner = await h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    assert.equal(rWinner.status, 200)
    const writesBeforeDelayed = h.stats.chatSessionWrites
    const cacheWritesBeforeDelayed = h.stats.stateCacheWrites

    releaseDelayed()
    const rDelayed = await pDelayed
    assert.equal(rDelayed.status, 200)
    assert.equal(rDelayed.body.ok, true)
    assert.equal(rDelayed.body.reused, true)
    assert.equal(rDelayed.body.sessionId, rWinner.body.sessionId)
    assert.equal(h.stats.chatSessionWrites, writesBeforeDelayed, 'competing active completion MUST NOT perform extra chatSession writes')
    assert.equal(h.stats.stateCacheWrites, cacheWritesBeforeDelayed, 'competing active completion MUST NOT perform extra stateCache writes')
  }

  // (iii) Prior controls on compiled route.ts: incomplete tombstone recovery (500 -> 200) + creator-error overlap (0 cleanup writes, 200)
  {
    let failFirst = true
    const h = makeInMemoryRouteHarness(null, {
      beforeUpdateMany: async ({ data }) => {
        if (data.status === 'active' && failFirst) {
          failFirst = false
          throw new Error('transient finalize failure')
        }
      },
    })
    const rFail = await h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    assert.equal(rFail.status, 500)
    assert.equal(h.stats.softDeleteMatches, 1)
    const rRecover = await h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    assert.equal(rRecover.status, 200)
    assert.equal(rRecover.body.reused, true)
    assert.equal(h.rows.get(rRecover.body.sessionId).status, 'active')
  }
  {
    let finalizeCalls = 0
    let releaseCreator
    let hookFn
    const creatorPoised = new Promise((resolve) => {
      hookFn = async ({ data }) => {
        if (data.status === 'active') {
          finalizeCalls += 1
          if (finalizeCalls === 1) {
            resolve()
            await new Promise((r) => { releaseCreator = r })
            throw new Error('creator timed out after peer completed')
          }
        }
      }
    })
    const h = makeInMemoryRouteHarness(null, { beforeUpdateMany: (ctx) => hookFn(ctx) })
    const pCreator = h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    await creatorPoised
    const rPeer = await h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
    assert.equal(rPeer.status, 200)
    releaseCreator()
    const rCreator = await pCreator
    assert.equal(rCreator.status, 200)
    assert.equal(rCreator.body.reused, true)
    assert.equal(h.stats.softDeleteMatches, 0, 'creator error after peer completion MUST perform 0 cleanup writes')
    assert.equal(h.rows.get(rPeer.body.sessionId).status, 'active')
  }
})

// 11. In-memory mutants (ALL 14 MUST be caught by assertions!)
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
    name: 'X-Layout-Service-Token omitted on viewer-ticket call',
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
    name: 'X-Deckster-User-Id omitted on viewer-ticket call',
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
    name: 'X-Layout-Viewer-Ticket dropped from /duplicate call',
    file: SERVER_LIB,
    from: "'X-Layout-Viewer-Ticket': viewerTicket,",
    to: '',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(calls.fetch[1].headers['X-Layout-Viewer-Ticket'], VIEWER_TICKET)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'X-Layout-Service-Token leaked onto /duplicate call',
    file: SERVER_LIB,
    from: "'X-Layout-Viewer-Ticket': viewerTicket,",
    to: "'X-Layout-Viewer-Ticket': viewerTicket, 'X-Layout-Service-Token': layoutToken,",
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(calls.fetch[1].headers['X-Layout-Service-Token'], undefined)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'viewer-ticket 403 refusal ignored (falls through to /duplicate)',
    file: SERVER_LIB,
    from: 'if (ticketResponse.status === 403) {',
    to: 'if (false) {',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps({
        fetch: async (url) => {
          calls.fetch.push({ url: String(url) })
          if (String(url).includes('/viewer-ticket')) return jsonResp(403, { detail: 'Not the deck owner' })
          return jsonResp(200, { success: true, presentation_id: COPY_PRES, url: `/p/${COPY_PRES}`, slide_count: 7 })
        },
      })
      const res = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(res.status, 404)
      assert.equal(calls.fetch.length, 1)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'sequential idempotent reuse bypassed (overwrites finalized session)',
    file: SERVER_LIB,
    from: 'if (existing && isCompletedCopySession(existing, resolvedSlot, copyId)) {',
    to: 'if (false) {',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      const r1 = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      const r2 = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(r1.status, 200)
      assert.equal(r2.status, 200)
      assert.equal(calls.createCopy.length, 1)
      assert.equal(calls.finalizeCopy.length, 1)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'cleanup deletes completed shared session after concurrent peer finalized it',
    file: SERVER_LIB,
    from: 'if (current && isCompletedCopySession(current, resolvedSlot, copyId)) {',
    to: 'if (false) {',
    test: async (mod) => {
      const base = makeServerDeps()
      const origFinalize = base.deps.finalizeCopySession
      let n = 0
      base.deps.finalizeCopySession = async (input) => {
        n += 1
        if (n === 1) {
          // Simulate peer completing the session before creator's finalize throws
          await origFinalize(input)
          throw new Error('late creator timeout')
        }
        return await origFinalize(input)
      }
      const res = await mod.executeServerDuplicateDeck({
        presentationId: SRC_PRES,
        rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID },
        deps: base.deps,
      })
      assert.equal(res.status, 200)
      assert.equal(base.calls.softDelete.length, 0)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'tight-window post-softDelete re-read skipped after atomic softDelete returns false',
    file: SERVER_LIB,
    from: 'if (afterSoftDelete && isCompletedCopySession(afterSoftDelete, resolvedSlot, copyId)) {',
    to: 'if (false) {',
    test: async (mod) => {
      const tight = makeServerDeps()
      const origSoftDelete = tight.deps.softDeleteSession
      tight.deps.finalizeCopySession = async () => { throw new Error('creator timed out') }
      tight.deps.softDeleteSession = async (sessionId, userId) => {
        const row = tight.sessions.get(sessionId)
        row.finalPresentationId = COPY_PRES
        row.finalPresentationUrl = `${LAYOUT_URL}/p/${COPY_PRES}`
        row.status = 'active'
        return await origSoftDelete(sessionId, userId)
      }
      const res = await mod.executeServerDuplicateDeck({
        presentationId: SRC_PRES,
        rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID },
        deps: tight.deps,
      })
      assert.equal(res.status, 200)
      assert.equal(res.body.reused, true)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'atomic finalizeCopySession null-return branch ignores owner-deleted conflict (resurrects instead of 409)',
    file: SERVER_LIB,
    from: 'if (afterRace && isCompletedCopySession(afterRace, resolvedSlot, copyId)) {',
    to: 'if (afterRace) {',
    test: async (mod) => {
      const expectedSid = mod.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID)
      let findCalls = 0
      const { deps } = makeServerDeps({
        findExistingCopySession: async () => {
          findCalls += 1
          if (findCalls === 1) return { id: expectedSid, userId: USER_A, status: 'active', finalPresentationId: null }
          return { id: expectedSid, userId: USER_A, status: 'deleted', finalPresentationId: COPY_PRES }
        },
        finalizeCopySession: async () => null,
      })
      const res = await mod.executeServerDuplicateDeck({
        presentationId: SRC_PRES,
        rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID },
        deps,
      })
      assert.equal(res.status, 409)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'route.ts finalizeCopySession missing atomic null-slot guard (resurrects owner-deleted completed row)',
    file: ROUTE_FILE,
    from: 'if (updated.count === 0) return null',
    to: 'if (false) return null',
    customRun: async (mutatedSrc) => {
      let finalizeCalls = 0
      let releaseDelayed
      let hookFn
      const delayedPoised = new Promise((resolve) => {
        hookFn = async ({ data }) => {
          if (data.status === 'active') {
            finalizeCalls += 1
            if (finalizeCalls === 1) {
              resolve()
              await new Promise((r) => { releaseDelayed = r })
            }
          }
        }
      })
      const h = makeInMemoryRouteHarness(mutatedSrc, { beforeUpdateMany: (ctx) => hookFn(ctx) })
      const pDelayed = h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
      await delayedPoised
      const rWinner = await h.post({ sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID, shownTitle: 'Board Deck Q4' })
      h.rows.get(rWinner.body.sessionId).status = 'deleted'
      const cacheBefore = h.stats.stateCacheWrites
      releaseDelayed()
      const rDelayed = await pDelayed
      assert.equal(rDelayed.status, 409)
      assert.equal(h.stats.stateCacheWrites, cacheBefore)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'user-deleted completed copy session silently resurrected instead of 409',
    file: SERVER_LIB,
    from: 'if (existing && !isIncompleteCopySession(existing)) {',
    to: 'if (false) {',
    test: async (mod) => {
      const base = makeServerDeps()
      const r1 = await mod.executeServerDuplicateDeck({
        presentationId: SRC_PRES,
        rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID },
        deps: base.deps,
      })
      base.sessions.get(r1.body.sessionId).status = 'deleted'
      const r2 = await mod.executeServerDuplicateDeck({
        presentationId: SRC_PRES,
        rawBody: { sourceSessionId: SRC_SESSION, slot: 'final', operationId: OP_ID },
        deps: base.deps,
      })
      assert.equal(r2.status, 409)
      assert.equal(base.calls.finalizeCopy.length, 1, 'pre-write conflict check must reject before calling finalizeCopySession')
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'deterministic session id replaced by fresh random id on retry',
    file: SERVER_LIB,
    from: 'const newSessionId = parsed.operationId\n    ? deriveCopySessionId(userId, sourceSession.id, presentationId, parsed.operationId)\n    : deps.newId()',
    to: 'const newSessionId = deps.newId()',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps()
      const a = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      const b = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(a.body.sessionId, b.body.sessionId)
      assert.equal(calls.createCopy.length, 1)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'concurrent P2002 race soft-deletes unfinalized peer session',
    file: SERVER_LIB,
    from: 'if (!isUniqueConstraintError(createErr)) throw createErr',
    to: 'createdByThisCall = true; throw createErr',
    test: async (mod) => {
      const expectedSid = mod.deriveCopySessionId(USER_A, SRC_SESSION, SRC_PRES, OP_ID)
      let n = 0
      const { deps, calls } = makeServerDeps({
        findExistingCopySession: async () => (++n === 1 ? null : { id: expectedSid, userId: USER_A, status: 'active', finalPresentationId: null }),
        createCopySession: async () => { const e = new Error('dup'); e.code = 'P2002'; throw e },
      })
      const res = await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.equal(res.status, 200)
      assert.equal(calls.softDelete.length, 0)
    },
    env: { STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true' },
  },
  {
    name: 'partial-failure softDeleteSession rollback skipped',
    file: SERVER_LIB,
    from: 'cleaned = await deps.softDeleteSession(newSessionId, userId)',
    to: 'cleaned = true',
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
    to: 'body: JSON.stringify({ user_id: userId, presentation_id: copyId, extra: 1 }),',
    test: async (mod) => {
      const { deps, calls } = makeServerDeps({ directorBaseUrl: () => DIRECTOR_URL })
      await mod.executeServerDuplicateDeck({ presentationId: SRC_PRES, rawBody: { sourceSessionId: SRC_SESSION, operationId: OP_ID }, deps })
      assert.deepEqual(Object.keys(calls.fetch[2].body).sort(), ['presentation_id', 'user_id'])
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
      const adoptPath = `/api/sessions/${FRESH_SESSION}/adopt-duplicate`
      const fixedNow = 1795917600
      const ref = loadTs('lib/director-rest-entitlement.ts', { DIRECTOR_WS_AUTH_SECRET: testSecret })
      const actual = mod.mintDuplicateAdoptEntitlement({ sub: USER_A, path: adoptPath, nowSeconds: fixedNow })
      const expected = ref.mintRestEntitlement({ sub: USER_A, method: 'POST', path: adoptPath, nowSeconds: fixedNow })
      assert.equal(actual, expected)
    },
    env: { DIRECTOR_WS_AUTH_SECRET: ['test', 'adopt', 'secret', '0123456789abcdef'].join('-') },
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
          fetch: async (url) => {
            urls.push(String(url))
            if (String(url).includes('/duplicate')) return jsonResp(200, { success: true, presentation_id: COPY_PRES, url: `/p/${COPY_PRES}`, slide_count: 7, reused: false })
            return jsonResp(200, { session: { id: FRESH_SESSION } })
          },
          layoutBaseUrl: () => LAYOUT_URL,
          newId: () => (++seq === 1 ? OP_ID : FRESH_SESSION),
          now: () => NOW,
          sleep: async () => {},
        },
      })
      assert.ok(urls[0].startsWith(LAYOUT_URL))
    },
    env: { NEXT_PUBLIC_STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'false' },
  },
]

let caught = 0
const missed = []
for (const m of MUTANTS) {
  const orig = read(m.file)
  assert.equal(orig.split(m.from).length, 2, `mutant anchor must match once: ${m.name}`)
  const mutatedSrc = orig.replace(m.from, m.to)
  let failedAsExpected = false
  try {
    if (m.customRun) {
      await m.customRun(mutatedSrc)
    } else {
      const mod = loadTs(m.file, m.env, {}, mutatedSrc)
      await m.test(mod)
    }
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
