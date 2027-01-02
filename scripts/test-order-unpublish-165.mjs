// Piece 165 ("Confirm that Unpublish closed the link", E05-15 / LT-14 / CA2-2574 §D / CA2-2576).
// Dedicated server-only switch: STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED === 'true' (default OFF; NO client switch).
//
// Proves:
//   1. Switch gating (12 non-'true' spellings, browser window=false, bare-VM safe), zero client switch,
//      deferred public question/thread routes untouched, CA2-2427 OFF parity across all touched files.
//   2. lib/publish/layout.ts: 10s AbortController timeout & cancellation inside deletePresentationSnapshot
//      (for all 5 paths) + parallel leftover deletion in retryDeleteStaleSnapshots (3 hanging leftovers = 10s total).
//   3. Unpublish DB-first order with 1 & 3 hanging leftovers: 0 Layout calls before closing DB write;
//      set_config('lock_timeout','3000',true) + atomic revokedAt + union(current, leftovers) + Q&A + version+1;
//      pre-cleanup read-back; parallel cleanup; version-guarded removal of confirmed 2xx/404 IDs only.
//   4. Closing write retries (max 3 attempts, 1s pause, re-read between attempts): recover on attempt 2 & 3,
//      fail all 3 -> 503 LINK_STILL_OPEN; lost reply accepted when confirmed revoked; uncertain read-back never succeeds.
//   5. Concurrent republish / rotation / PATCH / owner change: returns 409, never revokes replacement,
//      never reports ok when republished during cleanup, never tears down a newly published corpus (including in after()).
//   6. All 5 paths bounded at 10s + Rotate 30s budget test (CA2-2576): 3 hanging leftovers + hanging old snapshot
//      finishes well under 30s with snapshotDeleted: false & cleanupError, never claims old link closed while open.
//   7. components/publish-dialog.tsx: no client switch; LINK_STILL_OPEN renders persistent
//      "The link is still open. Please try again." + "Try again"; retry refreshes authoritative state first;
//      never shows success from HTTP 200 alone; confirmed closure + pending copy removal stays separate.
//   8. 058 Delete-Deck compatibility (DELETE /api/sessions/[id]) with 165 OFF and ON: confirms closure first,
//      retains strict Layout cleanup & Q&A completion before status='deleted'.
//   9. REAL disposable local Postgres 17 + Prisma 6.19.0 proof (/tmp/p165_pg_<pid>, stopped & deleted in finally):
//      - Normal visit via real app/p/[slug]/page.tsx increments view_count by strictly 1 inside after() tx.
//      - SIGSTOP frozen visitor: OFF baseline blocks Unpublish until 5s statement_timeout (57014);
//        ON after() tx (idle_in_transaction_session_timeout=2000, lock_timeout=1000, ?pgbouncer=true&connection_limit=1)
//        auto-releases at 2s so real revokePublishedDeck commits cleanly; woken visitor completes 4/4 reads with 0 errors.
//      - CHIEF order.cjs + page_late.py scenario over 8ms TCP lag proxy: 0 FAQ/count races, 0 held rows after page out.
//      - Real Postgres lock_timeout=3000 on real revokePublishedDeck: recovers on attempt 2 after 3.5s lock;
//        returns LINK_STILL_OPEN after 3 attempts under sustained row lock.
//
// Run: node scripts/test-order-unpublish-165.mjs

import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const COMMIT_1_BASE = '02990d17f86fc50594be8e730687850910a78e90'
const FLAG = 'STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED'
const LINK_STILL_OPEN_CODE = 'LINK_STILL_OPEN'
const LINK_STILL_OPEN_MSG = 'The link is still open. Please try again.'
const CLEANUP_PENDING_MSG = 'Old access may still work. Retry removal.'

const OWNER_ID = 'user-owner-165'
const OWNER_EMAIL = 'owner165@example.test'
const OTHER_ID = 'user-other-165'
const LAYOUT_URL = 'https://layout.p165.test'
const RESEARCHER_URL = 'https://researcher.p165.test'
const DIRECTOR_URL = 'https://director.p165.test'
const WS_SECRET = 'studio-165-test-only-director-secret'

const OFF_VALUES = [
  undefined,
  '',
  'false',
  '0',
  '1',
  'TRUE',
  'True',
  ' true',
  'true ',
  ' true ',
  'yes',
  'on',
]

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))
const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const git = (...args) =>
  execFileSync('/opt/homebrew/bin/git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: cleanGitEnv(),
    maxBuffer: 64 * 1024 * 1024,
  })

let passed = 0
let failed = 0
const failures = []

async function section(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`PASS [${passed}]: ${name}`)
  } catch (err) {
    failed += 1
    const msg = err instanceof Error ? err.stack || err.message : String(err)
    failures.push({ name, msg })
    console.error(`FAIL [${failed}]: ${name}\n  ${msg.split('\n').slice(0, 6).join('\n  ')}`)
  }
}

// ---------------------------------------------------------------------------
// Module loader (ts.transpileModule + isolated vm)
// ---------------------------------------------------------------------------
const compiledCache = new Map()
function compileTs(rel, src) {
  const key = `${rel}:${src.length}:${src.slice(0, 64)}:${src.slice(-64)}`
  if (compiledCache.has(key)) return compiledCache.get(key)
  const isTsx = rel.endsWith('.tsx')
  const out = ts.transpileModule(src, {
    fileName: rel,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      ...(isTsx ? { jsx: ts.JsxEmit.ReactJSX } : {}),
      esModuleInterop: true,
    },
    reportDiagnostics: true,
  })
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `TS errors in ${rel}: ${errs.map((e) => e.messageText).join('; ')}`)
  compiledCache.set(key, out.outputText)
  return out.outputText
}

function loadModule(rel, { env = {}, deps = {}, globals = {}, bareVm = false } = {}) {
  const cache = new Map()
  const resolveRel = (spec, from) => {
    const target = spec.startsWith('@/')
      ? path.join(ROOT, spec.slice(2))
      : path.join(ROOT, path.dirname(from), spec)
    for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      const full = target + suffix
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return path.relative(ROOT, full)
    }
    throw new Error(`Unresolved import ${spec} from ${from}`)
  }
  const nodeReq = createRequire(path.join(ROOT, 'package.json'))
  function run(fileRel) {
    if (cache.has(fileRel)) return cache.get(fileRel).exports
    const mod = { exports: {} }
    cache.set(fileRel, mod)
    const reqFn = (id) => {
      if (id in deps) return deps[id]
      if (id === 'node:crypto' || id === 'crypto') return nodeReq('node:crypto')
      if (id === 'node:net' || id === 'net') return nodeReq('node:net')
      if (id.endsWith('.css')) return {}
      if (id.startsWith('@/') || id.startsWith('.')) return run(resolveRel(id, fileRel))
      throw new Error(`Unexpected import ${id} from ${fileRel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: reqFn,
      console: { log() {}, warn() {}, error() {}, info() {} },
      URL,
      URLSearchParams,
      Buffer,
      Headers,
      AbortController,
      AbortSignal,
      setTimeout,
      clearTimeout,
      Promise,
      Date,
      Error,
      Map,
      Set,
      Array,
      Object,
      JSON,
      Math,
      Number,
      String,
      Boolean,
      RegExp,
      ...(bareVm ? {} : { process: { env: { ...env } } }),
      ...globals,
    }
    vm.runInNewContext(compileTs(fileRel, read(fileRel)), sandbox, { filename: fileRel })
    return mod.exports
  }
  return run(rel)
}

// ---------------------------------------------------------------------------
// Deterministic fake clock for fast, exact timeout/retry-delay verification
// ---------------------------------------------------------------------------
function createFakeClock() {
  let now = 0
  let nextId = 1
  const timers = new Map()
  const scheduled = []
  const cleared = []

  const fakeSetTimeout = (fn, ms = 0, ...args) => {
    const delay = Math.max(0, Number(ms) || 0)
    const id = nextId++
    timers.set(id, { id, at: now + delay, delay, fn, args })
    scheduled.push({ id, delay, at: now + delay })
    return id
  }
  const fakeClearTimeout = (id) => {
    if (timers.delete(id)) cleared.push(id)
  }
  const flushMicrotasks = async (n = 8) => {
    for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r))
  }
  const advance = async (ms) => {
    const target = now + ms
    await flushMicrotasks()
    while (true) {
      let earliest = null
      for (const t of timers.values()) {
        if (t.at <= target && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t
        }
      }
      if (!earliest) break
      timers.delete(earliest.id)
      now = earliest.at
      earliest.fn(...earliest.args)
      await flushMicrotasks()
    }
    now = target
    await flushMicrotasks()
  }
  const drainUntilSettled = async (promise, maxAdvanceMs = 60_000, stepMs = 500) => {
    let settled = false
    let result
    let error
    let threw = false
    promise.then(
      (v) => {
        settled = true
        result = v
      },
      (e) => {
        settled = true
        threw = true
        error = e
      },
    )
    await flushMicrotasks()
    let elapsed = 0
    while (!settled && elapsed < maxAdvanceMs) {
      // Jump to next timer if sooner than stepMs
      let nextAt = Infinity
      for (const t of timers.values()) if (t.at < nextAt) nextAt = t.at
      const delta = Number.isFinite(nextAt) ? Math.max(1, Math.min(nextAt - now, maxAdvanceMs - elapsed)) : stepMs
      await advance(delta)
      elapsed += delta
    }
    if (!settled) throw new Error(`Promise did not settle within ${maxAdvanceMs}ms simulated time`)
    if (threw) throw error
    return result
  }

  return {
    get now() { return now },
    get activeCount() { return timers.size },
    scheduled,
    cleared,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    flushMicrotasks,
    advance,
    drainUntilSettled,
  }
}

// ---------------------------------------------------------------------------
// Offline Publish/Revoke/058 World
// ---------------------------------------------------------------------------
function makeDeckRow(overrides = {}) {
  return {
    id: 'deck-165',
    slug: 'slug-165',
    userId: OWNER_ID,
    sessionId: 'sess-165',
    sourcePresentationId: 'src-165',
    snapshotPresentationId: 'snap-live',
    sourceUpdatedAt: '2027-01-01T00:00:00Z',
    title: 'Board Review Deck',
    slideCount: 6,
    visibility: 'unlisted',
    passcodeHash: null,
    allowPdf: true,
    allowPptx: true,
    staleSnapshotIds: [],
    version: 3,
    viewCount: 10,
    publishedAt: new Date('2027-01-01T00:00:00Z'),
    republishedAt: null,
    revokedAt: null,
    qaEnabled: true,
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
    qaDailyCap: 50,
    qaMonthlyCap: 500,
    qaVisitorBurstLimit: 5,
    qaVisitorDailyLimit: 20,
    qaTonePreset: 'professional',
    qaToneInstruction: null,
    qaCiteWebSources: true,
    qaAutoAnswer: true,
    narrationEnabled: false,
    narrationBudgetMinutes: null,
    qaReserveMinutes: null,
    ...overrides,
  }
}

function makeOfflineWorld({
  env = {},
  deck = makeDeckRow(),
  session = {
    id: 'sess-165',
    userId: OWNER_ID,
    status: 'active',
    title: 'Board Review Deck',
    finalPresentationId: 'src-165',
    slideCount: 6,
  },
  authEmail = OWNER_EMAIL,
  clock = null,
  onLayoutDelete = null,
  onLayoutCopy = null,
  onLayoutSnapshot = null,
  onLayoutMeta = null,
  onQaDelete = null,
  onWriteAttempt = null,
  onFindUnique = null,
  onDirectorClose = null,
} = {}) {
  let deckRow = deck ? { ...deck, staleSnapshotIds: [...(deck.staleSnapshotIds ?? [])] } : null
  let sessionRow = session ? { ...session } : null
  const events = []
  const afterQueue = []
  const setConfigs = []
  let writeAttemptNum = 0
  let findUniqueNum = 0
  let nextSlugSeq = 1
  let nextSnapSeq = 1

  const applyData = (row, data) => {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, 'increment')) {
        row[k] = (row[k] ?? 0) + v.increment
      } else if (v && typeof v === 'object' && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, 'push')) {
        row[k] = [...(row[k] ?? []), v.push]
      } else if (Array.isArray(v)) {
        row[k] = [...v]
      } else {
        row[k] = v
      }
    }
  }

  const makeTxClient = (inTx) => ({
    user: {
      findUnique: async ({ where }) => {
        if (where?.email === OWNER_EMAIL || where?.id === OWNER_ID) {
          return { id: OWNER_ID, email: OWNER_EMAIL, name: 'Owner 165', approved: true }
        }
        if (where?.email === 'other@example.test' || where?.id === OTHER_ID) {
          return { id: OTHER_ID, email: 'other@example.test', name: 'Other', approved: true }
        }
        return null
      },
    },
    chatSession: {
      findUnique: async ({ where }) => (sessionRow && where.id === sessionRow.id ? { ...sessionRow } : null),
      update: async ({ where, data }) => {
        if (!sessionRow || where.id !== sessionRow.id) throw new Error('Session not found')
        applyData(sessionRow, data)
        events.push(['chatSession.update', sessionRow.id, sessionRow.status])
        return { ...sessionRow }
      },
    },
    publishedDeck: {
      findUnique: async ({ where }) => {
        findUniqueNum += 1
        events.push(['publishedDeck.findUnique', findUniqueNum, where])
        if (onFindUnique) {
          const override = await onFindUnique({ call: findUniqueNum, where, row: deckRow, setRow: (r) => { deckRow = r } })
          if (override !== undefined) return override
        }
        if (!deckRow) return null
        if (where.id && deckRow.id !== where.id) return null
        if (where.slug && deckRow.slug !== where.slug) return null
        if (where.sessionId && deckRow.sessionId !== where.sessionId) return null
        return { ...deckRow, staleSnapshotIds: [...deckRow.staleSnapshotIds], user: { name: 'Owner 165' } }
      },
      updateMany: async ({ where, data }) => {
        writeAttemptNum += 1
        events.push(['publishedDeck.updateMany', writeAttemptNum, { inTx, where, data }])
        if (onWriteAttempt) {
          const hookRes = await onWriteAttempt({
            attempt: writeAttemptNum,
            inTx,
            where,
            data,
            row: deckRow,
            apply: () => { if (deckRow) applyData(deckRow, data) },
            setRow: (r) => { deckRow = r },
          })
          if (hookRes !== undefined) return hookRes
        }
        if (!deckRow) return { count: 0 }
        if (where.id !== undefined && deckRow.id !== where.id) return { count: 0 }
        if (where.version !== undefined && deckRow.version !== where.version) return { count: 0 }
        if (where.userId !== undefined && deckRow.userId !== where.userId) return { count: 0 }
        if (where.slug !== undefined && deckRow.slug !== where.slug) return { count: 0 }
        if (where.snapshotPresentationId !== undefined && deckRow.snapshotPresentationId !== where.snapshotPresentationId) {
          return { count: 0 }
        }
        if (where.revokedAt && typeof where.revokedAt === 'object' && where.revokedAt.not === null && !deckRow.revokedAt) {
          return { count: 0 }
        }
        applyData(deckRow, data)
        return { count: 1 }
      },
      update: async ({ where, data }) => {
        events.push(['publishedDeck.update', where, data])
        if (!deckRow || (where.id && deckRow.id !== where.id)) throw new Error('Not found')
        applyData(deckRow, data)
        return { ...deckRow, staleSnapshotIds: [...deckRow.staleSnapshotIds] }
      },
    },
    deckFaqItem: {
      findMany: async () => {
        events.push(['deckFaqItem.findMany'])
        return []
      },
    },
    $executeRaw: async (strings, ...values) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings)
      events.push(['$executeRaw', inTx, sql, values])
      if (/set_config/i.test(sql)) {
        setConfigs.push({ inTx, sql, values })
        return 1
      }
      if (/update\s+fe_published_decks\s+set\s+view_count/i.test(sql)) {
        const id = values[0]
        if (deckRow && deckRow.id === id) deckRow.viewCount += 1
        return 1
      }
      return 1
    },
    $queryRaw: async (strings, ...values) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings)
      events.push(['$queryRaw', inTx, sql, values])
      if (/FOR\s+UPDATE/i.test(sql) && /fe_chat_sessions/i.test(sql)) {
        const sid = values[0]
        return sessionRow && sessionRow.id === sid
          ? [{ id: sessionRow.id, user_id: sessionRow.userId, status: sessionRow.status }]
          : []
      }
      if (/set_config/i.test(sql)) {
        setConfigs.push({ inTx, sql, values })
        return [{}]
      }
      throw new Error(`Unexpected $queryRaw: ${sql}`)
    },
  })

  const prisma = {
    ...makeTxClient(false),
    $transaction: async (fnOrOps) => {
      events.push(['$transaction.begin', typeof fnOrOps === 'function' ? 'interactive' : 'batch'])
      if (typeof fnOrOps === 'function') {
        const tx = makeTxClient(true)
        const res = await fnOrOps(tx)
        events.push(['$transaction.commit', 'interactive'])
        return res
      }
      if (Array.isArray(fnOrOps)) {
        const results = await Promise.all(fnOrOps)
        events.push(['$transaction.commit', 'batch'])
        return results
      }
      throw new Error('Invalid $transaction argument')
    },
  }

  const fetchImpl = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    events.push(['fetch', method, u, { hasSignal: Boolean(init.signal) }])

    if (u.startsWith(DIRECTOR_URL)) {
      if (onDirectorClose) return onDirectorClose(u, init)
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'closing', closing: true }),
        text: async () => '{"closing":true}',
      }
    }
    if (u.startsWith(RESEARCHER_URL)) {
      const m = /\/api\/v1\/qa\/corpus\/([^/?]+)$/.exec(u)
      if (method === 'DELETE' && m) {
        const corpusId = decodeURIComponent(m[1])
        events.push(['qa.delete', corpusId])
        if (onQaDelete) return onQaDelete(corpusId, init)
        return { ok: true, status: 200, json: async () => ({ deleted: true }), text: async () => '{"deleted":true}' }
      }
    }
    if (u.startsWith(LAYOUT_URL)) {
      if (method === 'POST' && u.endsWith('/api/publish/copy')) {
        if (onLayoutCopy) return onLayoutCopy(u, init)
        const id = `snap-copy-${nextSnapSeq++}`
        return { ok: true, status: 200, json: async () => ({ snapshot_id: id, source_id: 'snap-live' }) }
      }
      const snapMatch = /\/api\/presentations\/([^/?]+)\/snapshot$/.exec(u)
      if (method === 'POST' && snapMatch) {
        if (onLayoutSnapshot) return onLayoutSnapshot(snapMatch[1], init)
        const id = `snap-new-${nextSnapSeq++}`
        return { ok: true, status: 200, json: async () => ({ snapshot_id: id, source_id: snapMatch[1] }) }
      }
      const presMatch = /\/api\/presentations\/([^/?]+)$/.exec(u)
      if (method === 'DELETE' && presMatch) {
        const snapId = presMatch[1]
        events.push(['layout.delete', snapId, { hasSignal: Boolean(init.signal) }])
        if (onLayoutDelete) return onLayoutDelete(snapId, init)
        return { ok: true, status: 200, text: async () => '' }
      }
      if (method === 'GET' && presMatch) {
        if (onLayoutMeta) return onLayoutMeta(presMatch[1], init)
        return {
          ok: true,
          status: 200,
          json: async () => ({
            updated_at: '2027-01-01T00:00:00Z',
            slides: [{}, {}, {}, {}, {}, {}],
          }),
        }
      }
    }
    throw new Error(`Unexpected fetch ${method} ${u}`)
  }

  const baseEnv = {
    LAYOUT_SERVICE_URL: LAYOUT_URL,
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_URL,
    LAYOUT_PUBLISH_KEY: 'pub-del-key-165',
    RESEARCHER_SERVICE_URL: RESEARCHER_URL,
    PUBLIC_QA_ENABLED: 'true',
    DIRECTOR_API_URL: DIRECTOR_URL,
    DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
    NEXTAUTH_SECRET: 'nextauth-165-secret-32-chars-minimum',
    ...env,
  }

  const deps = {
    'next/server': {
      NextResponse: {
        json: (body, init = {}) => ({ status: init.status ?? 200, body, headers: new Headers(init.headers) }),
      },
      NextRequest: class {},
      after: (cb) => {
        events.push(['after.schedule'])
        afterQueue.push(cb)
      },
    },
    'next-auth': {
      getServerSession: async () =>
        authEmail ? { user: { email: authEmail, id: authEmail === OWNER_EMAIL ? OWNER_ID : OTHER_ID } } : null,
    },
    'next/headers': {
      cookies: async () => ({ get: () => undefined }),
    },
    'next/navigation': {
      notFound: () => { throw new Error('NEXT_NOT_FOUND') },
    },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': { prisma },
    '@/lib/api-hardening': {
      requireApprovedUser: async () => null,
      passcodeLengthPlausible: (p, min = 6) => typeof p === 'string' && p.length >= min && p.length <= 128,
    },
    '@/lib/publish/slug': { generateSlug: () => `rot-slug-${nextSlugSeq++}` },
    '@/lib/studio-deck-bindings': {
      resolveAuthoritativeSlotPresentationId: async (_p, opts) => opts.legacyPresentationId ?? null,
      deriveViewerUrlsFromBindings: () => ({}),
      isStudioDeckBindingsWriteEnabled: () => false,
      resolveDeckBindings: async () => ({}),
    },
    '@/lib/studio-session-patch-guard': {
      guardSessionPatch: async () => null,
      sessionPatchRefusal: () => ({ status: 400, body: { error: 'refused' } }),
    },
    '@/components/published-viewer': { PublishedViewer: 'PublishedViewer' },
    '@/components/publish-passcode-gate': { PublishPasscodeGate: 'PublishPasscodeGate' },
    'react/jsx-runtime': {
      jsx: (type, props) => ({ type, props }),
      jsxs: (type, props) => ({ type, props }),
      Fragment: 'Fragment',
    },
  }

  const globals = {
    fetch: fetchImpl,
    ...(clock ? { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout } : {}),
  }

  const load = (rel) => loadModule(rel, { env: baseEnv, deps, globals })

  const makeReq = (body = null, { rawThrow = false } = {}) => ({
    json: async () => {
      if (rawThrow) throw new SyntaxError('Unexpected end of JSON input')
      return body
    },
    headers: new Headers(body !== null && !rawThrow ? { 'Content-Type': 'application/json' } : {}),
    nextUrl: new URL('https://studio.p165.test/api/publish/slug-165'),
  })

  return {
    get deck() { return deckRow },
    set deck(v) { deckRow = v },
    get session() { return sessionRow },
    events,
    afterQueue,
    setConfigs,
    prisma,
    load,
    makeReq,
    async flushAfter() {
      while (afterQueue.length > 0) {
        const fn = afterQueue.shift()
        await fn()
      }
    },
  }
}

// Helper for hanging fetch that respects AbortSignal
function makeHangingFetch(record) {
  return (snapId, init) =>
    new Promise((_resolve, reject) => {
      const entry = { snapId, aborted: false, startedAt: record.clock ? record.clock.now : Date.now() }
      record.calls.push(entry)
      const onAbort = () => {
        entry.aborted = true
        entry.abortedAt = record.clock ? record.clock.now : Date.now()
        const err = new Error('The operation was aborted')
        err.name = 'AbortError'
        reject(err)
      }
      if (init?.signal?.aborted) {
        onAbort()
      } else {
        init?.signal?.addEventListener('abort', onAbort, { once: true })
      }
    })
}

// ===========================================================================
// SECTION 1: Switch contract, NO client switch, deferred routes untouched, OFF parity
// ===========================================================================
await section('1. Switch STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED strict "true", bare-VM, no client switch, OFF parity', async () => {
  // 1a. Verify exported switch helper in lib/publish/layout.ts
  const layoutMod = loadModule('lib/publish/layout.ts', { env: {} })
  assert.equal(layoutMod.STUDIO_UNPUBLISH_ALWAYS_CLOSES_FLAG, FLAG)
  assert.equal(typeof layoutMod.isStudioUnpublishAlwaysClosesEnabled, 'function')
  assert.equal(layoutMod.SNAPSHOT_DELETE_TIMEOUT_MS, 10_000)

  for (const val of OFF_VALUES) {
    const env = val === undefined ? {} : { [FLAG]: val }
    assert.equal(
      layoutMod.isStudioUnpublishAlwaysClosesEnabled(env),
      false,
      `OFF value ${JSON.stringify(val)} must evaluate to false`,
    )
  }
  assert.equal(layoutMod.isStudioUnpublishAlwaysClosesEnabled({ [FLAG]: 'true' }), true)

  // Bare-VM safety (process undefined)
  const bareMod = loadModule('lib/publish/layout.ts', { bareVm: true })
  assert.equal(bareMod.isStudioUnpublishAlwaysClosesEnabled(), false)

  // Browser window safety (always false even if env has 'true')
  const browserMod = loadModule('lib/publish/layout.ts', {
    env: { [FLAG]: 'true' },
    globals: { window: {} },
  })
  assert.equal(browserMod.isStudioUnpublishAlwaysClosesEnabled({ [FLAG]: 'true' }), false)

  // 1b. NO client switch in components/publish-dialog.tsx
  const dialogSrc = read('components/publish-dialog.tsx')
  assert.equal(dialogSrc.includes('STUDIO_UNPUBLISH_ALWAYS_CLOSES'), false, 'publish-dialog must NOT read any client switch')
  assert.ok(dialogSrc.includes(LINK_STILL_OPEN_CODE), 'publish-dialog must react to LINK_STILL_OPEN')
  assert.ok(dialogSrc.includes(LINK_STILL_OPEN_MSG), 'publish-dialog must contain PK proposed warning message')

  // 1c. Deferred public question & thread routes untouched vs Commit 1 base
  for (const rel of [
    'app/p/[slug]/q/[token]/page.tsx',
    'app/api/publish/[slug]/thread/[token]/route.ts',
  ]) {
    assert.equal(read(rel), git('show', `${COMMIT_1_BASE}:${rel}`), `${rel} must remain untouched (deferred post-release)`)
  }

  // 1d. OFF parity: page.tsx calls prisma.publishedDeck.update directly and NEVER schedules after()
  for (const val of [undefined, 'false', 'TRUE', '1']) {
    const w = makeOfflineWorld({ env: val === undefined ? {} : { [FLAG]: val } })
    const pageMod = w.load('app/p/[slug]/page.tsx')
    const tree = await pageMod.default({ params: Promise.resolve({ slug: 'slug-165' }) })
    assert.equal(tree.type, 'PublishedViewer')
    assert.equal(w.afterQueue.length, 0, `OFF (${val}): page.tsx must NOT call after()`)
    assert.equal(w.setConfigs.length, 0, `OFF (${val}): page.tsx must NOT call set_config`)
    assert.equal(w.deck.viewCount, 11, `OFF (${val}): legacy fire-and-forget update still increments viewCount`)
  }

  // 1e. OFF parity: deletePresentationSnapshot sends NO AbortSignal; revokePublishedDeck calls Layout BEFORE DB write;
  //     OFF ignores missing, malformed, or mismatched DELETE target body fields.
  for (const [label, reqArgs] of [
    ['missing body', [null, { rawThrow: true }]],
    ['mismatched target body', [{ deckId: 'wrong-deck', snapshotPresentationId: 'wrong-snap' }]],
  ]) {
    const wOff = makeOfflineWorld({
      env: { [FLAG]: 'false' },
      deck: makeDeckRow({ staleSnapshotIds: ['stale-1'] }),
    })
    const routeOff = wOff.load('app/api/publish/[slug]/route.ts')
    const resOff = await routeOff.DELETE(wOff.makeReq(...reqArgs), { params: Promise.resolve({ slug: 'slug-165' }) })
    assert.equal(resOff.status, 200, `OFF (${label}): must ignore target body fields and succeed`)
    const firstDelIdx = wOff.events.findIndex((e) => e[0] === 'layout.delete')
    const firstWriteIdx = wOff.events.findIndex((e) => e[0] === 'publishedDeck.updateMany')
    assert.ok(firstDelIdx !== -1 && firstDelIdx < firstWriteIdx, `OFF (${label}): preserves legacy Layout-before-DB order`)
    assert.equal(wOff.events[firstDelIdx][2].hasSignal, false, `OFF (${label}): deletePresentationSnapshot passes no AbortSignal`)
    assert.equal(wOff.setConfigs.length, 0, `OFF (${label}): revokePublishedDeck executes no lock_timeout set_config`)
  }
})

// ===========================================================================
// SECTION 2: lib/publish/layout.ts 10s AbortController timeout & parallel leftovers
// ===========================================================================
await section('2. lib/publish/layout.ts: 10s AbortController timeout in deletePresentationSnapshot + parallel retryDeleteStaleSnapshots', async () => {
  // 2a. Single hanging delete aborts at exact 10,000 ms, clears timer, returns { ok: false }
  const clock1 = createFakeClock()
  const hangRec1 = { clock: clock1, calls: [] }
  const layout1 = loadModule('lib/publish/layout.ts', {
    env: { [FLAG]: 'true', LAYOUT_SERVICE_URL: LAYOUT_URL, LAYOUT_PUBLISH_KEY: 'k' },
    globals: {
      fetch: (u, init) => makeHangingFetch(hangRec1)(String(u).split('/').pop(), init),
      setTimeout: clock1.setTimeout,
      clearTimeout: clock1.clearTimeout,
    },
  })
  const delRes = await clock1.drainUntilSettled(layout1.deletePresentationSnapshot('snap-hang', OWNER_ID))
  assert.deepEqual(plain(delRes), { ok: false })
  assert.equal(hangRec1.calls.length, 1)
  assert.equal(hangRec1.calls[0].aborted, true, 'hanging delete must be aborted via AbortController')
  assert.equal(hangRec1.calls[0].abortedAt - hangRec1.calls[0].startedAt, 10_000, 'timeout must be exact 10,000 ms')
  assert.equal(clock1.activeCount, 0, 'timer must be cleaned up in finally')

  // 2a-body. Headers arrive (200) then response body read hangs -> ALSO aborts at 10,000 ms and returns { ok: false }!
  const clockBody = createFakeClock()
  let bodyAborted = false
  const layoutBody = loadModule('lib/publish/layout.ts', {
    env: { [FLAG]: 'true', LAYOUT_SERVICE_URL: LAYOUT_URL, LAYOUT_PUBLISH_KEY: 'k' },
    globals: {
      fetch: async (_u, init) => ({
        ok: true,
        status: 200,
        text: () =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              bodyAborted = true
              const e = new Error('aborted body read')
              e.name = 'AbortError'
              reject(e)
            }, { once: true })
          }),
      }),
      setTimeout: clockBody.setTimeout,
      clearTimeout: clockBody.clearTimeout,
    },
  })
  const bodyRes = await clockBody.drainUntilSettled(layoutBody.deletePresentationSnapshot('snap-body-hang', OWNER_ID))
  assert.deepEqual(plain(bodyRes), { ok: false })
  assert.equal(bodyAborted, true, 'stalled response body read must be bounded by same AbortController')
  assert.equal(clockBody.now, 10_000)
  assert.equal(clockBody.activeCount, 0)

  // 2b. Fast 200 and 404 both return { ok: true } and clear timer in finally; 403/500 return { ok: false } and clear timer
  for (const [status, expectedOk] of [[200, true], [204, true], [404, true], [403, false], [500, false]]) {
    const c = createFakeClock()
    const mod = loadModule('lib/publish/layout.ts', {
      env: { [FLAG]: 'true', LAYOUT_SERVICE_URL: LAYOUT_URL, LAYOUT_PUBLISH_KEY: 'k' },
      globals: {
        fetch: async (_u, init) => {
          assert.ok(init?.signal, `status ${status}: AbortSignal must be attached when ON`)
          return { ok: status >= 200 && status < 300, status }
        },
        setTimeout: c.setTimeout,
        clearTimeout: c.clearTimeout,
      },
    })
    const res = await mod.deletePresentationSnapshot(`snap-${status}`, OWNER_ID)
    assert.deepEqual(plain(res), { ok: expectedOk })
    assert.equal(c.activeCount, 0, `status ${status}: timer cleared in finally`)
  }

  // 2c. 3 hanging leftovers in retryDeleteStaleSnapshots run IN PARALLEL -> 10,000 ms total (NOT 30,000 ms!)
  const clock3 = createFakeClock()
  const hangRec3 = { clock: clock3, calls: [] }
  const layout3 = loadModule('lib/publish/layout.ts', {
    env: { [FLAG]: 'true', LAYOUT_SERVICE_URL: LAYOUT_URL, LAYOUT_PUBLISH_KEY: 'k' },
    globals: {
      fetch: (u, init) => makeHangingFetch(hangRec3)(String(u).split('/').pop(), init),
      setTimeout: clock3.setTimeout,
      clearTimeout: clock3.clearTimeout,
    },
  })
  const stillStale = await clock3.drainUntilSettled(
    layout3.retryDeleteStaleSnapshots(['hang-1', 'hang-2', 'hang-3', 'hang-2'], 'deck-1', OWNER_ID),
  )
  assert.deepEqual(plain(stillStale), ['hang-1', 'hang-2', 'hang-3'], 'deduped hanging IDs all retained')
  assert.equal(hangRec3.calls.length, 3, 'all 3 unique leftovers issued')
  assert.ok(hangRec3.calls.every((c) => c.startedAt === 0), 'all 3 started simultaneously in parallel at t=0')
  assert.equal(clock3.now, 10_000, '3 hanging leftovers cost 10,000 ms total, NOT 30,000 ms')
  assert.equal(clock3.activeCount, 0, 'all 3 timers cleared')

  // 2d. Mixed batch: 200 + 404 + hanging -> only hanging retained
  const clockMix = createFakeClock()
  const hangMix = { clock: clockMix, calls: [] }
  const layoutMix = loadModule('lib/publish/layout.ts', {
    env: { [FLAG]: 'true', LAYOUT_SERVICE_URL: LAYOUT_URL, LAYOUT_PUBLISH_KEY: 'k' },
    globals: {
      fetch: (u, init) => {
        const id = String(u).split('/').pop()
        if (id === 'ok-200') return Promise.resolve({ ok: true, status: 200 })
        if (id === 'gone-404') return Promise.resolve({ ok: false, status: 404 })
        return makeHangingFetch(hangMix)(id, init)
      },
      setTimeout: clockMix.setTimeout,
      clearTimeout: clockMix.clearTimeout,
    },
  })
  const mixStill = await clockMix.drainUntilSettled(
    layoutMix.retryDeleteStaleSnapshots(['ok-200', 'hang-only', 'gone-404'], 'deck-mix', OWNER_ID),
  )
  assert.deepEqual(plain(mixStill), ['hang-only'])
  assert.equal(clockMix.now, 10_000)
})

// ===========================================================================
// SECTION 3: Unpublish DB-first with 1 & 3 hanging leftovers, partial cleanup, auth gates
// ===========================================================================
await section('3. Unpublish DB-first order with 1 and 3 hanging leftovers, parallel 10s bound, version-guarded cleanup & auth gates', async () => {
  for (const leftovers of [['left-1'], ['left-1', 'left-2', 'left-3']]) {
    const clock = createFakeClock()
    const hangRec = { clock, calls: [] }
    let writeSawPriorDeletes = null
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      deck: makeDeckRow({
        snapshotPresentationId: 'snap-live',
        staleSnapshotIds: leftovers,
        qaCorpusStatus: 'ready',
        qaAutoAnswer: true,
      }),
      onWriteAttempt: async ({ attempt, inTx, data, apply }) => {
        if (attempt === 1) {
          writeSawPriorDeletes = hangRec.calls.length
          assert.equal(inTx, true, 'closing write must run inside $transaction')
          assert.ok(data.revokedAt instanceof Date, 'revokedAt persisted in closing write')
          assert.deepEqual(
            new Set(data.staleSnapshotIds),
            new Set([...leftovers, 'snap-live']),
            'union of current + leftovers persisted BEFORE Layout call',
          )
          assert.equal(data.qaCorpusStatus, 'none', 'Q&A corpus cleared in closing write')
          assert.equal(data.qaCorpusVersion, null)
          assert.equal(data.qaAutoAnswer, false, 'legacy qaAutoAnswer cleared in closing write')
          assert.deepEqual(plain(data.version), { increment: 1 }, 'version incremented in closing write')
        }
        return undefined
      },
      onLayoutDelete: (snapId, init) => {
        // Confirm DB already has revokedAt BEFORE any Layout DELETE runs!
        assert.ok(w.deck.revokedAt, `DB must already be revoked before deleting ${snapId}`)
        if (snapId === 'snap-live') {
          return Promise.resolve({ ok: true, status: 200 })
        }
        return makeHangingFetch(hangRec)(snapId, init)
      },
    })

    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )

    assert.equal(writeSawPriorDeletes, 0, `${leftovers.length} leftovers: ZERO Layout calls before DB write`)
    assert.ok(
      w.setConfigs.some((c) => c.inTx && /lock_timeout/i.test(c.sql) && /3000/.test(c.sql + JSON.stringify(c.values))),
      'closing write sets lock_timeout=3000 inside transaction',
    )
    assert.equal(res.status, 200)
    assert.ok(res.body.deck.revokedAt, 'returned deck has revokedAt confirmed')
    assert.equal(res.body.snapshotDeleted, false, 'hanging leftovers keep snapshotDeleted=false')
    assert.equal(res.body.pendingCleanupCount, leftovers.length)
    assert.equal(res.body.cleanupError, CLEANUP_PENDING_MSG)
    // snap-live (confirmed 200) removed under version guard; hanging leftovers retained!
    assert.deepEqual(w.deck.staleSnapshotIds, leftovers, 'only confirmed-deleted snap-live removed; hanging leftovers retained')
    // All hanging leftovers ran in parallel -> 10s total!
    assert.equal(clock.now, 10_000, `${leftovers.length} hanging leftovers bounded at 10,000 ms total`)
    assert.equal(clock.activeCount, 0)
  }

  // Auth / owner / not-found checks run BEFORE target body check, DB write, or Layout call
  for (const [label, opts, expectedStatus] of [
    ['unauthenticated', { authEmail: null }, 401],
    ['missing deck', { deck: null }, 404],
    ['non-owner (changed account)', { authEmail: 'other@example.test' }, 403],
  ]) {
    const w = makeOfflineWorld({ env: { [FLAG]: 'true' }, ...opts })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await route.DELETE(w.makeReq(null, { rawThrow: true }), { params: Promise.resolve({ slug: 'slug-165' }) })
    assert.equal(res.status, expectedStatus, `${label} -> ${expectedStatus}`)
    assert.equal(w.events.filter((e) => e[0] === 'publishedDeck.updateMany').length, 0, `${label}: 0 DB writes`)
    assert.equal(w.events.filter((e) => e[0] === 'layout.delete').length, 0, `${label}: 0 Layout calls`)
    assert.equal(w.afterQueue.length, 0, `${label}: 0 after() callbacks`)
  }

  // 3b. 165 r3: route DELETE behind 165 requires exact { deckId, snapshotPresentationId } matching existing live record
  for (const [label, deckOverrides, reqArgs] of [
    ['stale old bundle without body (invalid/empty JSON)', {}, [null, { rawThrow: true }]],
    ['null body', {}, [null]],
    ['array body', {}, [['deck-165', 'snap-live']]],
    ['missing deckId', {}, [{ snapshotPresentationId: 'snap-live' }]],
    ['missing snapshotPresentationId', {}, [{ deckId: 'deck-165' }]],
    ['empty deckId', {}, [{ deckId: '', snapshotPresentationId: 'snap-live' }]],
    ['non-string snapshotPresentationId', {}, [{ deckId: 'deck-165', snapshotPresentationId: 42 }]],
    ['same slug republished before initial DELETE (stale snapshot)', { snapshotPresentationId: 'snap-repub-v7', version: 7 }, [{ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }]],
    ['mismatched deckId', {}, [{ deckId: 'deck-other', snapshotPresentationId: 'snap-live' }]],
    ['link already closed (revokedAt set)', { revokedAt: new Date('2027-01-02T10:00:00Z') }, [{ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }]],
  ]) {
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      deck: makeDeckRow(deckOverrides),
    })
    const initialRevokedAt = w.deck.revokedAt
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await route.DELETE(w.makeReq(...reqArgs), { params: Promise.resolve({ slug: 'slug-165' }) })
    assert.equal(res.status, 409, `3b (${label}): must return 409 publish-state-changed`)
    assert.equal(res.body.error, 'Publish state changed, please retry', `3b (${label}): existing 409 message`)
    assert.equal(w.events.filter((e) => e[0] === 'publishedDeck.updateMany').length, 0, `3b (${label}): 0 closing writes`)
    assert.equal(w.events.filter((e) => e[0] === 'layout.delete').length, 0, `3b (${label}): 0 cleanup calls`)
    assert.equal(w.afterQueue.length, 0, `3b (${label}): 0 after() callbacks`)
    assert.equal(w.deck.revokedAt, initialRevokedAt, `3b (${label}): deck revokedAt untouched`)
  }
})

// ===========================================================================
// SECTION 4: Closing write retry (attempt 2 & 3 recovery, 3x fail -> LINK_STILL_OPEN), lost reply, uncertain read-back
// ===========================================================================
await section('4. Closing write retries (attempt 2/3 recovery, 3x -> LINK_STILL_OPEN), lost reply, and uncertain read-back', async () => {
  // 4a. Fails once -> recovers on attempt 2 (1000ms pause)
  {
    const clock = createFakeClock()
    let closingWrites = 0
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx }) => {
        if (!inTx) return undefined
        closingWrites += 1
        if (closingWrites === 1) throw new Error('canceling statement due to lock timeout')
        return undefined
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 200)
    assert.equal(closingWrites, 2, 'recovered on attempt 2')
    assert.ok(res.body.deck.revokedAt)
    assert.equal(res.body.snapshotDeleted, true)
    assert.equal(clock.now, 1_000, '1s pause before attempt 2')
  }

  // 4b. Fails twice -> recovers on attempt 3 (two 1000ms pauses)
  {
    const clock = createFakeClock()
    let closingWrites = 0
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx }) => {
        if (!inTx) return undefined
        closingWrites += 1
        if (closingWrites <= 2) throw new Error('canceling statement due to lock timeout')
        return undefined
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 200)
    assert.equal(closingWrites, 3, 'recovered on attempt 3')
    assert.ok(res.body.deck.revokedAt)
    assert.equal(clock.now, 2_000, 'two 1s pauses before attempt 3')
  }

  // 4c. Fails all 3 attempts -> returns 503 LINK_STILL_OPEN, 0 Layout calls, link stays live
  {
    const clock = createFakeClock()
    let closingWrites = 0
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx }) => {
        if (!inTx) return undefined
        closingWrites += 1
        throw new Error('canceling statement due to lock timeout')
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(closingWrites, 3, 'strictly 3 attempts total')
    assert.equal(res.status, 503)
    assert.equal(res.body.code, LINK_STILL_OPEN_CODE)
    assert.equal(res.body.error, LINK_STILL_OPEN_MSG)
    assert.equal(w.deck.revokedAt, null, 'link still open in DB')
    assert.equal(w.events.filter((e) => e[0] === 'layout.delete').length, 0, '0 Layout deletes when closing failed')
    assert.equal(w.afterQueue.length, 0, '0 corpus teardown scheduled')
    assert.equal(clock.now, 2_000, '1s pauses between attempts 1->2 and 2->3')
  }

  // 4d. Lost reply after commit on attempt 1 -> re-read confirms matching revocation -> accepts & cleans up without 2nd write!
  {
    const clock = createFakeClock()
    let closingWrites = 0
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx, apply }) => {
        if (!inTx) return undefined
        closingWrites += 1
        apply() // DB committed!
        throw new Error('ECONNRESET: lost reply after commit')
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(closingWrites, 1, 'accepted confirmed revocation on re-read without duplicate closing write')
    assert.equal(res.status, 200)
    assert.ok(res.body.deck.revokedAt)
    assert.equal(res.body.snapshotDeleted, true)
    assert.deepEqual(w.deck.staleSnapshotIds, [])
  }

  // 4e. Uncertain read-back (pre-cleanup throw, pre-cleanup null, pre-cleanup unrevoked, post-cleanup throw) -> NEVER returns 200!
  for (const mode of ['pre-throw', 'pre-null', 'pre-unrevoked', 'post-throw']) {
    const clock = createFakeClock()
    let findCalls = 0
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onFindUnique: async ({ where, row }) => {
        if (where.slug) return undefined // initial route lookup succeeds
        findCalls += 1
        if (mode === 'pre-throw' && findCalls === 1) throw new Error('DB read timeout')
        if (mode === 'pre-null' && findCalls === 1) return null
        if (mode === 'pre-unrevoked' && findCalls === 1) return { ...row, revokedAt: null }
        if (mode === 'post-throw' && findCalls >= 2) throw new Error('DB post-cleanup read failed')
        return undefined
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 503, `${mode}: uncertain read-back must return 503 LINK_STILL_OPEN, never 200`)
    assert.equal(res.body.code, LINK_STILL_OPEN_CODE)
    assert.equal(w.afterQueue.length, 0, `${mode}: no corpus teardown on uncertain read-back`)
    if (mode.startsWith('pre-')) {
      assert.equal(w.events.filter((e) => e[0] === 'layout.delete').length, 0, `${mode}: 0 Layout calls before confirmed read-back`)
    }
  }
})

// ===========================================================================
// SECTION 5: Concurrent republish / changed publication (conflict, never revokes replacement, never tears down new corpus)
// ===========================================================================
await section('5. Concurrent republish/rotation/owner change -> 409, never revokes replacement, never tears down new corpus', async () => {
  // 5a. Concurrent republish / rotate / owner change -> 409; settings-only version bump (CA2-2602 §A.3) -> succeeds on attempt 2 with preserved fresh settings!
  for (const [label, mutate] of [
    ['republish (new snapshot + version)', (r) => { r.snapshotPresentationId = 'snap-replacement'; r.version += 1; r.revokedAt = null }],
    ['rotate (new slug + version)', (r) => { r.slug = 'slug-rotated'; r.version += 1; r.revokedAt = null }],
    ['owner changed', (r) => { r.userId = OTHER_ID; r.revokedAt = null }],
  ]) {
    const clock = createFakeClock()
    let closingWrites = 0
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx, row }) => {
        if (!inTx) return undefined
        closingWrites += 1
        mutate(row)
        return { count: 0 }
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 409, `${label}: must return 409 conflict`)
    assert.equal(closingWrites, 1, `${label}: must NOT retry or auto-revoke replacement`)
    assert.equal(w.deck.revokedAt, null, `${label}: replacement publication remains live`)
    assert.equal(w.events.filter((e) => e[0] === 'layout.delete').length, 0, `${label}: 0 Layout deletes`)
    assert.equal(w.afterQueue.length, 0, `${label}: 0 corpus teardown`)
  }

  // 5a-settings (CA2-2602 §A.3): settings-only PATCH before attempt 1 bumps version -> attempt 2 uses fresh version, succeeds 200, preserves fresh settings!
  {
    const clock = createFakeClock()
    let closingWrites = 0
    const seenVersions = []
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx, where, row }) => {
        if (!inTx) return undefined
        closingWrites += 1
        seenVersions.push(where.version)
        if (closingWrites === 1) {
          // Concurrent settings-only PATCH saved before attempt 1's guarded write
          row.allowPdf = false
          row.qaDailyCap = 17
          row.version += 1
          row.revokedAt = null
          return { count: 0 }
        }
        return undefined
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 200, 'settings-only PATCH (version bump): must succeed on attempt 2')
    assert.equal(closingWrites, 2, 'settings-only PATCH: strictly 2 guarded closing attempts')
    assert.deepEqual(seenVersions, [3, 4], 'settings-only PATCH: attempt 1 guarded version 3, attempt 2 guarded fresh version 4')
    assert.ok(res.body.deck.revokedAt, 'settings-only PATCH: link closed')
    assert.equal(res.body.deck.allowPdf, false, 'settings-only PATCH: fresh allowPdf=false preserved')
    assert.equal(res.body.deck.qaDailyCap, 17, 'settings-only PATCH: fresh qaDailyCap=17 preserved')
    assert.equal(w.deck.allowPdf, false)
    assert.equal(w.deck.qaDailyCap, 17)
    assert.equal(clock.now, 1_000, '1s wait before second guarded attempt')
  }

  // 5a-settings-during-wait (CA2-2602 §A.3): setting saved DURING the 1s wait after attempt 1 lock timeout -> attempt 2 uses fresh version and preserves fresh setting!
  {
    const clock = createFakeClock()
    let closingWrites = 0
    const seenVersions = []
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onWriteAttempt: async ({ inTx, where, row }) => {
        if (!inTx) return undefined
        closingWrites += 1
        seenVersions.push(where.version)
        if (closingWrites === 1) {
          // Schedule a settings-only PATCH 500ms into the 1s retry pause!
          clock.setTimeout(() => {
            row.allowPptx = false
            row.version += 1
          }, 500)
          throw new Error('canceling statement due to lock timeout')
        }
        return undefined
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 200, 'setting saved during 1s wait: must succeed on attempt 2')
    assert.equal(closingWrites, 2, 'setting saved during 1s wait: 2 guarded attempts')
    assert.deepEqual(seenVersions, [3, 4], 'setting saved during 1s wait: attempt 2 guarded with fresh version 4')
    assert.ok(res.body.deck.revokedAt)
    assert.equal(res.body.deck.allowPptx, false, 'setting saved during 1s wait: fresh allowPptx=false preserved')
    assert.equal(w.deck.allowPptx, false)
  }

  // 5b. Concurrent republish DURING Layout cleanup -> returns 409, NEVER reports ok, NEVER tears down new corpus!
  {
    const clock = createFakeClock()
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      onLayoutDelete: async () => {
        // Owner republishes while Layout DELETE is in flight!
        w.deck.snapshotPresentationId = 'snap-republished-v2'
        w.deck.revokedAt = null
        w.deck.version += 1
        w.deck.qaCorpusStatus = 'building'
        w.deck.qaCorpusVersion = w.deck.version
        return { ok: true, status: 200 }
      },
    })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 409, 'republish during cleanup must return 409, never 200 ok')
    assert.equal(w.deck.revokedAt, null, 'republished deck stays live')
    assert.equal(w.deck.snapshotPresentationId, 'snap-republished-v2')
    assert.equal(w.deck.qaCorpusStatus, 'building', 'new corpus status untouched')
    assert.equal(w.afterQueue.length, 0, 'must NOT schedule corpus teardown for republished deck')
    assert.equal(w.events.filter((e) => e[0] === 'qa.delete').length, 0)
  }

  // 5c. Concurrent republish AFTER HTTP 200 BEFORE after() runs -> after() skips teardown of newly published corpus!
  {
    const clock = createFakeClock()
    const w = makeOfflineWorld({ env: { [FLAG]: 'true' }, clock })
    const route = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      route.DELETE(
        w.makeReq({ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }),
        { params: Promise.resolve({ slug: 'slug-165' }) },
      ),
    )
    assert.equal(res.status, 200)
    assert.equal(w.afterQueue.length, 1, 'after() scheduled for revoked deck')
    // Now owner republishes BEFORE after() executes!
    w.deck.snapshotPresentationId = 'snap-brand-new'
    w.deck.revokedAt = null
    w.deck.version += 1
    w.deck.qaCorpusStatus = 'consent_ready'
    w.deck.qaCorpusVersion = w.deck.version
    await w.flushAfter()
    assert.equal(w.events.filter((e) => e[0] === 'qa.delete').length, 0, 'after() must NOT delete newly published corpus')
    assert.equal(w.deck.qaCorpusStatus, 'consent_ready', 'after() must NOT clear new corpus status')
  }
})

// ===========================================================================
// SECTION 6: Rotate 30s ceiling test (CA2-2576) + Republish & Changed Access bounded at 10s
// ===========================================================================
await section('6. Rotate 30s budget (CA2-2576) & Republish / Changed Access inherit 10s bound and keep order', async () => {
  for (const frozenRot of ['false', 'true']) {
    const clock = createFakeClock()
    const hangRec = { clock, calls: [] }
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true', STUDIO_FROZEN_ROTATION_ENABLED: frozenRot },
      clock,
      deck: makeDeckRow({
        snapshotPresentationId: 'snap-old-live',
        staleSnapshotIds: ['stale-a', 'stale-b', 'stale-c'],
      }),
      onLayoutDelete: makeHangingFetch(hangRec),
    })
    const rotateRoute = w.load('app/api/publish/[slug]/rotate/route.ts')
    const res = await clock.drainUntilSettled(
      rotateRoute.POST(w.makeReq(), { params: Promise.resolve({ slug: 'slug-165' }) }),
    )
    assert.equal(res.status, 200, `Rotate (frozen=${frozenRot}) returns clear answer`)
    assert.ok(clock.now <= 20_000 && clock.now < 30_000, `Rotate elapsed ${clock.now}ms must be well under 30s budget`)
    assert.equal(res.body.snapshotDeleted, false, 'NEVER claims old copy removed while Layout delete hung')
    assert.equal(res.body.pendingCleanupCount, 4, 'all 3 leftovers + old snapshot retained in pendingCleanupCount')
    assert.equal(res.body.cleanupError, CLEANUP_PENDING_MSG, 'surfaces cleanup warning')
    assert.deepEqual(
      new Set(w.deck.staleSnapshotIds),
      new Set(['stale-a', 'stale-b', 'stale-c', 'snap-old-live']),
      'all 4 un-deleted IDs preserved',
    )
    assert.notEqual(res.body.deck.slug, 'slug-165', 'new link minted')
    assert.equal(clock.activeCount, 0)
  }

  // Rotate 409 conflict with hanging orphan delete finishes at 10s (< 30s) and parks orphan
  {
    const clock = createFakeClock()
    const hangRec = { clock, calls: [] }
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true', STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      clock,
      deck: makeDeckRow({ staleSnapshotIds: [] }),
      onWriteAttempt: async () => ({ count: 0 }),
      onLayoutDelete: makeHangingFetch(hangRec),
    })
    const rotateRoute = w.load('app/api/publish/[slug]/rotate/route.ts')
    const res = await clock.drainUntilSettled(
      rotateRoute.POST(w.makeReq(), { params: Promise.resolve({ slug: 'slug-165' }) }),
    )
    assert.equal(res.status, 409)
    assert.equal(clock.now, 10_000, 'hanging orphan delete aborted at 10s')
    assert.equal(w.deck.staleSnapshotIds.length, 1, 'timed-out orphan parked in staleSnapshotIds')
  }

  // Republish (POST /api/publish) & Changed Access (PATCH with frozen rotation) also get 10s parallel bound
  {
    const clock = createFakeClock()
    const hangRec = { clock, calls: [] }
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true' },
      clock,
      deck: makeDeckRow({ staleSnapshotIds: ['rep-1', 'rep-2', 'rep-3'] }),
      onLayoutDelete: makeHangingFetch(hangRec),
    })
    const pubRoute = w.load('app/api/publish/route.ts')
    const res = await clock.drainUntilSettled(pubRoute.POST(w.makeReq({ sessionId: 'sess-165' })))
    assert.equal(res.status, 200)
    assert.equal(res.body.snapshotDeleted, false)
    assert.equal(res.body.pendingCleanupCount, 4)
    assert.ok(clock.now <= 25_000, `Republish bounded (${clock.now}ms)`)
  }
  {
    const clock = createFakeClock()
    const hangRec = { clock, calls: [] }
    const w = makeOfflineWorld({
      env: { [FLAG]: 'true', STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      clock,
      deck: makeDeckRow({ visibility: 'unlisted', staleSnapshotIds: ['acc-1', 'acc-2', 'acc-3'] }),
      onLayoutDelete: makeHangingFetch(hangRec),
    })
    const slugRoute = w.load('app/api/publish/[slug]/route.ts')
    const res = await clock.drainUntilSettled(
      slugRoute.PATCH(w.makeReq({ visibility: 'public' }), { params: Promise.resolve({ slug: 'slug-165' }) }),
    )
    assert.equal(res.status, 200)
    assert.equal(res.body.snapshotDeleted, false)
    assert.equal(res.body.pendingCleanupCount, 4)
    assert.equal(clock.now, 20_000, 'Changed access: 3 parallel leftovers (10s) + old snapshot (10s) = 20s')
  }
})

// ===========================================================================
// SECTION 7: components/publish-dialog.tsx (LINK_STILL_OPEN persistent warning, Try again refresh, never 200-alone success)
// ===========================================================================
await section('7. components/publish-dialog.tsx: LINK_STILL_OPEN persistent warning, Try again authoritative refresh, never 200-alone success', async () => {
  const jsx = (type, props) => ({ type, props: props || {} })
  const flat = (node) => {
    if (!node || typeof node !== 'object') return []
    if (Array.isArray(node)) return node.flatMap(flat)
    return [node, ...flat(node.props?.children)]
  }
  const textOf = (node) => {
    if (node == null || typeof node === 'boolean') return ''
    if (typeof node === 'string' || typeof node === 'number') return String(node)
    if (Array.isArray(node)) return node.map(textOf).join('')
    if (typeof node === 'object') return textOf(node.props?.children)
    return ''
  }
  const tick = async () => {
    for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r))
  }

  function mountDialog(fetchHandler, { env = {} } = {}) {
    const toasts = []
    let states = []
    let refs = []
    let memos = []
    let effects = []
    let cursor = 0
    let pendingEffects = []
    const depsChanged = (prev, next) =>
      !prev || !next || prev.length !== next.length || next.some((d, idx) => !Object.is(d, prev[idx]))

    const reactStub = {
      default: null,
      useState(init) {
        const i = cursor++
        if (!(i in states)) states[i] = typeof init === 'function' ? init() : init
        const set = (v) => {
          states[i] = typeof v === 'function' ? v(states[i]) : v
        }
        return [states[i], set]
      },
      useRef(init) {
        const i = cursor++
        if (!(i in refs)) refs[i] = { current: init }
        return refs[i]
      },
      useMemo(fn, deps) {
        const i = cursor++
        if (!memos[i] || depsChanged(memos[i].deps, deps)) {
          memos[i] = { deps, val: fn() }
        }
        return memos[i].val
      },
      useCallback(fn, deps) {
        const i = cursor++
        if (!memos[i] || depsChanged(memos[i].deps, deps)) {
          memos[i] = { deps, val: fn }
        }
        return memos[i].val
      },
      useEffect(fn, deps) {
        const i = cursor++
        const prev = effects[i]
        if (depsChanged(prev?.deps, deps)) {
          effects[i] = { deps, cleanup: prev?.cleanup }
          pendingEffects.push(() => {
            effects[i].cleanup?.()
            effects[i].cleanup = fn()
          })
        }
      },
    }
    reactStub.default = reactStub

    const iconProxy = new Proxy({}, { get: (_t, name) => `Icon_${String(name)}` })
    const mod = loadModule('components/publish-dialog.tsx', {
      env, // ZERO client switch for Piece 165!
      globals: { fetch: fetchHandler },
      deps: {
        react: reactStub,
        'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
        'lucide-react': iconProxy,
        '@/components/ui/dialog': { Dialog: 'Dialog', DialogContent: 'DialogContent', DialogDescription: 'DialogDescription', DialogFooter: 'DialogFooter', DialogHeader: 'DialogHeader', DialogTitle: 'DialogTitle' },
        '@/components/ui/select': { Select: 'Select', SelectContent: 'SelectContent', SelectItem: 'SelectItem', SelectTrigger: 'SelectTrigger', SelectValue: 'SelectValue' },
        '@/components/ui/button': { Button: 'Button' },
        '@/components/ui/input': { Input: 'Input' },
        '@/components/ui/label': { Label: 'Label' },
        '@/components/ui/switch': { Switch: 'Switch' },
        '@/components/ui/tabs': { Tabs: 'Tabs', TabsContent: 'TabsContent', TabsList: 'TabsList', TabsTrigger: 'TabsTrigger' },
        '@/components/publish-qa-settings': { PublishQaSettings: 'PublishQaSettings' },
        '@/components/publish-session-controls': { PublishSessionControls: 'PublishSessionControls' },
        '@/components/publish-wizard': { PublishWizard: 'PublishWizard' },
        '@/components/narration-voice-picker': { NarrationVoicePicker: 'NarrationVoicePicker' },
        '@/components/studio-publish-viewer-summary': { StudioPublishViewerSummary: 'StudioPublishViewerSummary' },
        '@/components/publish-p2': {
          PublishManageDock: ({ children }) => children,
          PublishPasscodeCounter: 'PublishPasscodeCounter',
          PublishPasscodeInput: 'PublishPasscodeInput',
          PublishQuestionsBadge: 'PublishQuestionsBadge',
          publishedLink: (r) => r.publicUrl,
          useP2ManageFacts: () => ({ questions: null, narration: null }),
        },
        '@/components/publish/floating-presenter-tile': { PublishCompanionOptInSwitches: 'PublishCompanionOptInSwitches' },
        '@/hooks/use-toast': { useToast: () => ({ toast: (t) => toasts.push(t) }) },
        '@/hooks/use-copy-to-clipboard': { useCopyToClipboard: () => ({ copied: false, copy: async () => true }) },
      },
    })

    const props = { open: true, onOpenChange: () => {}, sessionId: 'sess-165', deckTitle: 'Board Review Deck', slideCount: 6 }
    const render = (overrideProps = {}) => {
      Object.assign(props, overrideProps)
      cursor = 0
      const tree = mod.PublishDialog({ ...props })
      while (pendingEffects.length > 0) pendingEffects.shift()()
      return tree
    }
    const unmount = () => {
      for (const eff of effects) eff?.cleanup?.()
    }
    return { render, unmount, toasts }
  }

  const liveSerialized = {
    id: 'deck-165',
    slug: 'slug-165',
    sessionId: 'sess-165',
    sourcePresentationId: 'src-165',
    snapshotPresentationId: 'snap-live',
    title: 'Board Review Deck',
    slideCount: 6,
    visibility: 'unlisted',
    hasPasscode: false,
    allowPdf: true,
    allowPptx: true,
    viewCount: 3,
    publishedAt: '2027-01-01T00:00:00.000Z',
    republishedAt: null,
    revokedAt: null,
    sourceUpdatedAt: '2027-01-01T00:00:00Z',
    publicUrl: 'https://deckster.xyz/p/slug-165',
    qaEnabled: false,
    qaCorpusStatus: 'none',
    qaDailyCap: 50,
    qaMonthlyCap: 500,
    qaVisitorBurstLimit: 5,
    qaVisitorDailyLimit: 20,
    qaTonePreset: 'professional',
    qaToneInstruction: null,
    qaCiteWebSources: true,
    qaAutoAnswer: false,
    narrationEnabled: false,
    narrationBudgetMinutes: null,
    qaReserveMinutes: null,
    version: 3,
  }

  // 7a. LINK_STILL_OPEN shows persistent warning (no auto-dismiss toast) -> Try again refreshes authoritative state -> closes cleanly with pending removal separate!
  //     Both initial and Retry DELETE send Content-Type: application/json and exact { deckId, snapshotPresentationId }.
  {
    const calls = []
    const deletePayloads = []
    let deleteCount = 0
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current', currentSlideCount: 6 }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        deleteCount += 1
        deletePayloads.push({
          contentType: init.headers?.['Content-Type'] ?? init.headers?.['content-type'] ?? null,
          body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
        })
        if (deleteCount === 1) {
          return {
            ok: false,
            status: 503,
            json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }),
          }
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deck: { ...liveSerialized, revokedAt: '2027-01-02T16:00:00.000Z', version: 4 },
            snapshotDeleted: false,
            pendingCleanupCount: 1,
            cleanupError: CLEANUP_PENDING_MSG,
          }),
        }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })

    ui.render()
    await tick()
    let tree = ui.render()

    // Arm & confirm Unpublish
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    ui.toasts.length = 0
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick()
    tree = ui.render()

    assert.deepEqual(
      deletePayloads[0],
      { contentType: 'application/json', body: { deckId: 'deck-165', snapshotPresentationId: 'snap-live' } },
      'initial DELETE sends Content-Type: application/json and displayed { deckId, snapshotPresentationId }',
    )

    const alertNode = flat(tree).find((n) => n.props?.['data-publish-link-still-open'] === 'true')
    assert.ok(alertNode, 'persistent LINK_STILL_OPEN alert must render')
    assert.equal(alertNode.props.role, 'alert')
    assert.ok(textOf(alertNode).includes(LINK_STILL_OPEN_MSG), 'exact PK warning message')
    const tryAgainBtn = flat(alertNode).find((n) => n.type === 'Button' && textOf(n).includes('Try again'))
    assert.ok(tryAgainBtn, 'exact PK "Try again" button')
    assert.equal(ui.toasts.length, 0, 'LINK_STILL_OPEN must NOT use auto-dismissing toast')
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-cleanup-pending'] === 'true'), false, 'pending removal notice separate')

    // Click "Try again" -> must refresh /api/publish/by-session/sess-165 BEFORE DELETE!
    const beforeLen = calls.length
    tryAgainBtn.props.onClick()
    await tick()
    tree = ui.render()

    const retryCalls = calls.slice(beforeLen)
    assert.deepEqual(
      retryCalls,
      [
        ['GET', '/api/publish/by-session/sess-165'],
        ['DELETE', '/api/publish/slug-165'],
      ],
      'Try again refreshes authoritative state BEFORE retrying DELETE',
    )
    assert.deepEqual(
      deletePayloads[1],
      { contentType: 'application/json', body: { deckId: 'deck-165', snapshotPresentationId: 'snap-live' } },
      'Retry DELETE sends Content-Type: application/json and refreshed { deckId, snapshotPresentationId }',
    )
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false, 'LINK_STILL_OPEN cleared after confirmed close')
    assert.ok(flat(tree).some((n) => n.props?.['data-publish-cleanup-pending'] === 'true'), 'separate pending removal warning shown after confirmed close')
  }

  // 7b. Try again when authoritative refresh discovers link was ALREADY closed -> clears warning, ZERO duplicate DELETE!
  {
    const calls = []
    let bySessionNum = 0
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        bySessionNum += 1
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deck: bySessionNum === 1 ? liveSerialized : { ...liveSerialized, revokedAt: '2027-01-02T16:01:00.000Z' },
          }),
        }
      }
      if (m === 'DELETE') {
        return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    const beforeLen = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick()
    await tick(); tree = ui.render()
    assert.deepEqual(calls.slice(beforeLen), [['GET', '/api/publish/by-session/sess-165']], 'already closed: no duplicate DELETE')
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false)
  }

  // 7c. Try again when authoritative refresh discovers a REPLACEMENT live publication -> refreshes, ZERO DELETE on replacement!
  {
    const calls = []
    let bySessionNum = 0
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        bySessionNum += 1
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deck: bySessionNum === 1
              ? liveSerialized
              : { ...liveSerialized, slug: 'slug-new-replacement', snapshotPresentationId: 'snap-new-replacement', version: 5 },
          }),
        }
      }
      if (m === 'DELETE') {
        return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    const beforeLen = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick()
    await tick(); tree = ui.render()
    assert.deepEqual(calls.slice(beforeLen), [['GET', '/api/publish/by-session/sess-165']], 'replaced link: NEVER auto-deletes replacement')
  }

  // 7d. Never display success from HTTP 200 alone (revokedAt null / missing deck / mismatched slug)
  for (const [label, body] of [
    ['200 with revokedAt: null', { deck: { ...liveSerialized, revokedAt: null }, snapshotDeleted: true }],
    ['200 with missing deck', { ok: true, snapshotDeleted: true }],
    ['200 with mismatched slug', { deck: { ...liveSerialized, slug: 'other-slug', revokedAt: '2027-01-02T16:00:00Z' }, snapshotDeleted: true }],
    ['200 with mismatched snapshotPresentationId', { deck: { ...liveSerialized, snapshotPresentationId: 'snap-other', revokedAt: '2027-01-02T16:00:00Z' }, snapshotDeleted: true }],
  ]) {
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      if (String(url) === '/api/publish/by-session/sess-165') return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
      if (m === 'DELETE') return { ok: true, status: 200, json: async () => body }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    ui.toasts.length = 0
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    assert.equal(
      ui.toasts.some((t) => /Deck unpublished/i.test(t.title || '')),
      false,
      `${label}: MUST NOT show "Deck unpublished" from HTTP 200 alone`,
    )
    assert.ok(textOf(tree).includes('Deck published'), `${label}: dialog keeps live state`)
  }

  // 7e. Non-LINK_STILL_OPEN error (plain 500) must NOT trigger LINK_STILL_OPEN persistent warning
  {
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      if (String(url) === '/api/publish/by-session/sess-165') return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
      if (m === 'DELETE') return { ok: false, status: 500, json: async () => ({ error: 'Internal server error' }) }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false)
    assert.ok(ui.toasts.some((t) => t.title === 'Failed to unpublish'))
  }

  // 7f. D1 regression: In-dialog Republish after LINK_STILL_OPEN clears alert AND never lets Try again revoke the new republished snapshot!
  {
    const calls = []
    let currentDeck = { ...liveSerialized }
    const repubDeck = {
      ...liveSerialized,
      snapshotPresentationId: 'snap-repub-v2',
      republishedAt: '2027-01-02T17:00:00.000Z',
      version: 4,
      revokedAt: null,
    }
    const settledDeck = { ...repubDeck, version: 5 }
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current', currentSlideCount: 6 }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        if (currentDeck.snapshotPresentationId === 'snap-live') {
          return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
        }
        currentDeck = { ...currentDeck, revokedAt: '2027-01-02T17:05:00.000Z', version: currentDeck.version + 1 }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck, snapshotDeleted: true }) }
      }
      if (m === 'POST' && String(url) === '/api/publish') {
        currentDeck = { ...repubDeck }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck, snapshotDeleted: true }) }
      }
      if (m === 'PATCH' && String(url) === '/api/publish/slug-165') {
        currentDeck = { ...settledDeck }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck, snapshotDeleted: true }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })

    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()

    const alertBefore = flat(tree).find((n) => n.props?.['data-publish-link-still-open'] === 'true')
    assert.ok(alertBefore, '7f: LINK_STILL_OPEN alert renders on snap-live before Republish')
    const staleTryAgain = flat(alertBefore).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick

    // Open Republish wizard in the SAME open dialog and publish snap-repub-v2
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Republish')).props.onClick()
    tree = ui.render()
    const wizard = flat(tree).find((n) => n.type === 'PublishWizard')
    assert.ok(wizard, '7f: PublishWizard rendered for in-dialog Republish')
    await wizard.props.onPublish({
      visibility: 'unlisted',
      allowPdf: true,
      allowPptx: true,
      qaEnabled: false,
      qaAutoAnswer: false,
      narrationEnabled: false,
      writeScript: false,
      recordNarration: false,
    })
    await tick(); tree = ui.render()
    flat(tree).find((n) => n.type === 'PublishWizard').props.onCancel()
    tree = ui.render()

    assert.equal(
      flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'),
      false,
      '7f: stale LINK_STILL_OPEN alert MUST be cleared after in-dialog Republish to snap-repub-v2',
    )
    const beforeStaleClick = calls.length
    await staleTryAgain()
    await tick(); tree = ui.render()
    assert.deepEqual(
      calls.slice(beforeStaleClick),
      [],
      '7f: invoking stale Try again after in-dialog Republish MUST NOT send DELETE on snap-repub-v2',
    )
    assert.equal(currentDeck.revokedAt, null, '7f: newly republished snap-repub-v2 MUST remain live')
  }

  // 7g. D1 regression: In-dialog 052 access-change snapshot swap after LINK_STILL_OPEN clears alert & blocks stale Try again
  {
    const calls = []
    let currentDeck = { ...liveSerialized }
    const swappedDeck = {
      ...liveSerialized,
      visibility: 'public',
      snapshotPresentationId: 'snap-swapped-052',
      version: 4,
      revokedAt: null,
    }
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current', currentSlideCount: 6 }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        if (currentDeck.snapshotPresentationId === 'snap-live') {
          return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
        }
        currentDeck = { ...currentDeck, revokedAt: '2027-01-02T17:10:00.000Z', version: currentDeck.version + 1 }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck, snapshotDeleted: true }) }
      }
      if (m === 'PATCH' && String(url) === '/api/publish/slug-165') {
        currentDeck = { ...swappedDeck }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck, snapshotDeleted: true }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })

    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()

    const alertBefore = flat(tree).find((n) => n.props?.['data-publish-link-still-open'] === 'true')
    assert.ok(alertBefore, '7g: LINK_STILL_OPEN alert renders on snap-live before 052 visibility swap')
    const staleTryAgain = flat(alertBefore).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick

    const visSelect = flat(tree).find((n) => n.type === 'Select')
    assert.ok(visSelect, '7g: visibility Select rendered')
    visSelect.props.onValueChange('public')
    await tick(); tree = ui.render()

    assert.equal(
      flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'),
      false,
      '7g: stale LINK_STILL_OPEN alert MUST be cleared after in-dialog 052 snapshot swap',
    )
    const beforeStaleClick = calls.length
    await staleTryAgain()
    await tick(); tree = ui.render()
    assert.deepEqual(
      calls.slice(beforeStaleClick),
      [],
      '7g: stale Try again after 052 snapshot swap MUST NOT send DELETE on snap-swapped-052',
    )
    assert.equal(currentDeck.revokedAt, null, '7g: swapped snap-swapped-052 MUST remain live')
  }

  // 7h. D1 regression: sessionId switch while open={true} clears LINK_STILL_OPEN immediately (both on live load & loadError)
  {
    const calls = []
    const otherSerialized = {
      ...liveSerialized,
      id: 'deck-other',
      slug: 'slug-other',
      sessionId: 'sess-other',
      snapshotPresentationId: 'snap-other',
      publicUrl: 'https://deckster.xyz/p/slug-other',
      version: 1,
    }
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current', currentSlideCount: 6 }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
      }
      if (String(url) === '/api/publish/by-session/sess-other') {
        return { ok: true, status: 200, json: async () => ({ deck: otherSerialized }) }
      }
      if (String(url) === '/api/publish/by-session/sess-err') {
        return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })

    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()

    const alertBefore = flat(tree).find((n) => n.props?.['data-publish-link-still-open'] === 'true')
    assert.ok(alertBefore, '7h: LINK_STILL_OPEN renders on sess-165')
    const staleTryAgain = flat(alertBefore).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick

    // Switch sessionId while open={true} — zero flash even on transition render AND cleared after load!
    tree = ui.render({ sessionId: 'sess-other', deckTitle: 'Other Deck' })
    assert.equal(
      flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'),
      false,
      '7h: LINK_STILL_OPEN MUST NOT flash on transition render when sessionId switches while open={true}',
    )
    await tick(); tree = ui.render()
    assert.equal(
      flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'),
      false,
      '7h: LINK_STILL_OPEN MUST NOT leak onto sess-other after load completes',
    )
    const beforeStaleClick = calls.length
    await staleTryAgain()
    await tick(); tree = ui.render()
    assert.deepEqual(
      calls.slice(beforeStaleClick),
      [],
      '7h: stale Try again after sessionId switch MUST NOT send DELETE',
    )

    // Switch back to sess-165, trigger LINK_STILL_OPEN again, then switch to sess-err (load failure keeping previous record visible)
    ui.render({ sessionId: 'sess-165', deckTitle: 'Board Review Deck' })
    await tick(); tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    assert.ok(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'))
    ui.render({ sessionId: 'sess-err', deckTitle: 'Err Deck' })
    await tick(); tree = ui.render()
    assert.equal(
      flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'),
      false,
      '7h: LINK_STILL_OPEN MUST stay cleared at load start even when switched session load errors',
    )
  }

  // 7i. CA2-2602 §A.3: matchesLinkStillOpenTarget allows a newer version (settings-only bump) on Retry while rejecting an older version!
  {
    const calls = []
    const deletePayloads = []
    let bySessionNum = 0
    let deleteNum = 0
    const bumpedDeck = { ...liveSerialized, allowPdf: false, version: liveSerialized.version + 1 }
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) {
        return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      }
      if (String(url) === '/api/publish/by-session/sess-165') {
        bySessionNum += 1
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deck: bySessionNum === 1 ? liveSerialized : bumpedDeck,
          }),
        }
      }
      if (m === 'DELETE') {
        deleteNum += 1
        deletePayloads.push({
          contentType: init.headers?.['Content-Type'] ?? init.headers?.['content-type'] ?? null,
          body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
        })
        if (deleteNum === 1) {
          return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deck: { ...bumpedDeck, revokedAt: '2027-01-02T17:20:00.000Z', version: bumpedDeck.version + 1 },
            snapshotDeleted: true,
          }),
        }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    const beforeLen = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick()
    await tick(); tree = ui.render()
    assert.deepEqual(
      calls.slice(beforeLen),
      [
        ['GET', '/api/publish/by-session/sess-165'],
        ['DELETE', '/api/publish/slug-165'],
      ],
      '7i: newer version (settings-only) on Retry refresh MUST proceed with DELETE',
    )
    assert.deepEqual(
      deletePayloads[1],
      { contentType: 'application/json', body: { deckId: 'deck-165', snapshotPresentationId: 'snap-live' } },
      '7i: Retry DELETE sends refreshed matching record JSON body',
    )
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false)
  }

  // 7i-older: older version (< target.version) on Retry refresh is rejected with 0 DELETEs
  {
    const calls = []
    let bySessionNum = 0
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      if (String(url) === '/api/publish/by-session/sess-165') {
        bySessionNum += 1
        return {
          ok: true,
          status: 200,
          json: async () => ({
            deck: bySessionNum === 1 ? liveSerialized : { ...liveSerialized, version: liveSerialized.version - 1 },
          }),
        }
      }
      if (m === 'DELETE') {
        return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    const beforeLen = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick()
    await tick(); tree = ui.render()
    assert.deepEqual(calls.slice(beforeLen), [['GET', '/api/publish/by-session/sess-165']], '7i-older: older version sends 0 DELETEs')
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false)
  }

  // 7j. 165 r3: Same slug republished BEFORE initial DELETE -> 409 clears confirm, refreshes by session to new live record, 0 auto-DELETEs, requires fresh confirmation!
  {
    const calls = []
    const deleteBodies = []
    let currentDeck = { ...liveSerialized }
    const replacedDeck = { ...liveSerialized, snapshotPresentationId: 'snap-repub-v7', version: 7, slideCount: 9 }
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      if (String(url) === '/api/publish/by-session/sess-165') {
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        const body = typeof init.body === 'string' ? JSON.parse(init.body) : null
        deleteBodies.push(body)
        if (!body || body.deckId !== currentDeck.id || body.snapshotPresentationId !== currentDeck.snapshotPresentationId) {
          return { ok: false, status: 409, json: async () => ({ error: 'Publish state changed, please retry' }) }
        }
        currentDeck = { ...currentDeck, revokedAt: '2027-01-02T17:30:00.000Z', version: currentDeck.version + 1 }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck, snapshotDeleted: true }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    // Arm confirmation on snap-live
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')), '7j: confirmation armed')
    // Another tab republishes snap-repub-v7 on the SAME slug before user confirms!
    currentDeck = { ...replacedDeck }
    const beforeConfirm = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()

    assert.deepEqual(
      calls.slice(beforeConfirm),
      [
        ['DELETE', '/api/publish/slug-165'],
        ['GET', '/api/publish/by-session/sess-165'],
      ],
      '7j: 409 refreshes by session and NEVER automatically DELETEs again',
    )
    assert.deepEqual(deleteBodies, [{ deckId: 'deck-165', snapshotPresentationId: 'snap-live' }], '7j: initial DELETE targeted old snap-live')
    assert.equal(currentDeck.revokedAt, null, '7j: replaced snap-repub-v7 MUST remain live')
    assert.equal(flat(tree).some((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')), false, '7j: confirmation cleared after 409')
    assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish'), '7j: new live record requires its own Unpublish -> Confirm flow')
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false)

    // Owner now explicitly confirms unpublishing the new live record snap-repub-v7
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    assert.deepEqual(deleteBodies[1], { deckId: 'deck-165', snapshotPresentationId: 'snap-repub-v7' }, '7j: fresh confirmation targets new snap-repub-v7')
    assert.ok(currentDeck.revokedAt, '7j: fresh confirmation closes snap-repub-v7')
  }

  // 7k. 165 r3: Same slug republished BETWEEN Retry refresh and Retry DELETE -> 409 clears old warning & confirm, refreshes to new live record, 0 auto-DELETEs!
  {
    const calls = []
    let currentDeck = { ...liveSerialized }
    const replacedDeck = { ...liveSerialized, snapshotPresentationId: 'snap-repub-v8', version: 8 }
    let bySessionCount = 0
    let deleteCount = 0
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      if (String(url) === '/api/publish/by-session/sess-165') {
        bySessionCount += 1
        if (bySessionCount === 2) {
          // Retry refresh returns old snap-live, then BEFORE DELETE arrives another tab republishes snap-repub-v8!
          const snapshotBeforeRepub = { ...currentDeck }
          currentDeck = { ...replacedDeck }
          return { ok: true, status: 200, json: async () => ({ deck: snapshotBeforeRepub }) }
        }
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        deleteCount += 1
        if (deleteCount === 1) {
          return { ok: false, status: 503, json: async () => ({ error: LINK_STILL_OPEN_MSG, code: LINK_STILL_OPEN_CODE }) }
        }
        const body = typeof init.body === 'string' ? JSON.parse(init.body) : null
        if (!body || body.snapshotPresentationId !== currentDeck.snapshotPresentationId) {
          return { ok: false, status: 409, json: async () => ({ error: 'Publish state changed, please retry' }) }
        }
        throw new Error('Must not revoke replaced deck automatically')
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    assert.ok(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), '7k: LINK_STILL_OPEN warning visible')

    const beforeRetry = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Try again')).props.onClick()
    await tick(); tree = ui.render()

    assert.deepEqual(
      calls.slice(beforeRetry),
      [
        ['GET', '/api/publish/by-session/sess-165'],
        ['DELETE', '/api/publish/slug-165'],
        ['GET', '/api/publish/by-session/sess-165'],
      ],
      '7k: Retry refreshes -> DELETE gets 409 -> refreshes by session and NEVER auto-DELETEs again',
    )
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false, '7k: old warning cleared on 409')
    assert.equal(flat(tree).some((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')), false, '7k: confirm cleared on 409')
    assert.equal(currentDeck.revokedAt, null, '7k: replaced snap-repub-v8 remains live')
    assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish'), '7k: new live record needs fresh confirmation')
  }

  // 7l. 165 r3: Link already closed before initial DELETE -> 409 refreshes by session to revoked deck, 0 extra DELETEs
  {
    const calls = []
    let currentDeck = { ...liveSerialized }
    const ui = mountDialog(async (url, init = {}) => {
      const m = (init.method || 'GET').toUpperCase()
      calls.push([m, String(url)])
      if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
      if (String(url) === '/api/publish/by-session/sess-165') {
        return { ok: true, status: 200, json: async () => ({ deck: currentDeck }) }
      }
      if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
        return { ok: false, status: 409, json: async () => ({ error: 'Publish state changed, please retry' }) }
      }
      throw new Error(`Unexpected ${m} ${url}`)
    })
    ui.render(); await tick(); let tree = ui.render()
    flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
    tree = ui.render()
    currentDeck = { ...liveSerialized, revokedAt: '2027-01-02T17:40:00.000Z', version: 4 }
    const beforeConfirm = calls.length
    flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
    await tick(); tree = ui.render()
    assert.deepEqual(
      calls.slice(beforeConfirm),
      [
        ['DELETE', '/api/publish/slug-165'],
        ['GET', '/api/publish/by-session/sess-165'],
      ],
      '7l: already-closed 409 refreshes by session and sends 0 more DELETEs',
    )
    assert.equal(textOf(tree).includes('Deck published'), false, '7l: dialog transitioned to unpublished state')
    assert.equal(flat(tree).some((n) => n.props?.['data-publish-link-still-open'] === 'true'), false)
  }

  // 7m. 165 r3: Late 409 reply for departed session or replaced/closed/unmounted dialog MUST be ignored!
  {
    const otherSerialized = {
      ...liveSerialized,
      id: 'deck-other',
      slug: 'slug-other',
      sessionId: 'sess-other',
      snapshotPresentationId: 'snap-other',
      publicUrl: 'https://deckster.xyz/p/slug-other',
      version: 1,
    }
    // 7m-1: departed session while DELETE in flight
    {
      const calls = []
      let resolveDelete
      const ui = mountDialog(async (url, init = {}) => {
        const m = (init.method || 'GET').toUpperCase()
        calls.push([m, String(url)])
        if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
        if (String(url) === '/api/publish/by-session/sess-165') return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
        if (String(url) === '/api/publish/by-session/sess-other') return { ok: true, status: 200, json: async () => ({ deck: otherSerialized }) }
        if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
          return new Promise((resolve) => { resolveDelete = resolve })
        }
        throw new Error(`Unexpected ${m} ${url}`)
      })
      ui.render(); await tick(); let tree = ui.render()
      flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
      tree = ui.render()
      flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
      await tick()
      // Depart to sess-other BEFORE DELETE returns 409!
      ui.render({ sessionId: 'sess-other', deckTitle: 'Other Deck' })
      await tick(); tree = ui.render()
      const callsBeforeLate409 = calls.length
      ui.toasts.length = 0
      resolveDelete({ ok: false, status: 409, json: async () => ({ error: 'Publish state changed, please retry' }) })
      await tick(); tree = ui.render()
      assert.deepEqual(calls.slice(callsBeforeLate409), [], '7m-1: late 409 for departed session triggers 0 refresh calls')
      assert.equal(ui.toasts.length, 0, '7m-1: late 409 for departed session triggers 0 toasts')
      const linkInput = flat(tree).find((n) => n.type === 'Input' && n.props?.['aria-label'] === 'Published deck link')
      assert.equal(linkInput?.props?.value, 'https://deckster.xyz/p/slug-other', '7m-1: sess-other record stays intact')
    }

    // 7m-2: replaced dialog (closed & reopened while DELETE in flight)
    {
      const calls = []
      let resolveDelete
      const ui = mountDialog(async (url, init = {}) => {
        const m = (init.method || 'GET').toUpperCase()
        calls.push([m, String(url)])
        if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
        if (String(url) === '/api/publish/by-session/sess-165') return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
        if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
          return new Promise((resolve) => { resolveDelete = resolve })
        }
        throw new Error(`Unexpected ${m} ${url}`)
      })
      ui.render(); await tick(); let tree = ui.render()
      flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
      tree = ui.render()
      flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
      await tick()
      // Close and reopen dialog BEFORE DELETE resolves!
      ui.render({ open: false })
      ui.render({ open: true })
      await tick(); tree = ui.render()
      const callsBeforeLate409 = calls.length
      ui.toasts.length = 0
      resolveDelete({ ok: false, status: 409, json: async () => ({ error: 'Publish state changed, please retry' }) })
      await tick(); tree = ui.render()
      assert.deepEqual(calls.slice(callsBeforeLate409), [], '7m-2: late 409 for replaced/reopened dialog triggers 0 refresh calls')
      assert.equal(ui.toasts.length, 0, '7m-2: late 409 for replaced/reopened dialog triggers 0 toasts')
    }

    // 7m-3: unmounted dialog while DELETE in flight
    {
      const calls = []
      let resolveDelete
      const ui = mountDialog(async (url, init = {}) => {
        const m = (init.method || 'GET').toUpperCase()
        calls.push([m, String(url)])
        if (String(url).includes('checkStale=1')) return { ok: true, status: 200, json: async () => ({ staleness: 'current' }) }
        if (String(url) === '/api/publish/by-session/sess-165') return { ok: true, status: 200, json: async () => ({ deck: liveSerialized }) }
        if (m === 'DELETE' && String(url) === '/api/publish/slug-165') {
          return new Promise((resolve) => { resolveDelete = resolve })
        }
        throw new Error(`Unexpected ${m} ${url}`)
      })
      ui.render(); await tick(); let tree = ui.render()
      flat(tree).find((n) => n.type === 'Button' && textOf(n).trim() === 'Unpublish').props.onClick()
      tree = ui.render()
      flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Confirm unpublish')).props.onClick()
      await tick()
      ui.unmount()
      const callsBeforeLate409 = calls.length
      ui.toasts.length = 0
      resolveDelete({ ok: false, status: 409, json: async () => ({ error: 'Publish state changed, please retry' }) })
      await tick()
      assert.deepEqual(calls.slice(callsBeforeLate409), [], '7m-3: late 409 for unmounted dialog triggers 0 refresh calls')
      assert.equal(ui.toasts.length, 0, '7m-3: late 409 for unmounted dialog triggers 0 toasts')
    }
  }
})

// ===========================================================================
// SECTION 8: 058 Delete-Deck compatibility (OFF and ON)
// ===========================================================================
await section('8. 058 Delete-Deck (DELETE /api/sessions/[id]) with 165 ON: DB-first closure, strict cleanup & Q&A completion', async () => {
  // 8a. 058 + 165 ON with hanging Layout snapshot: DB closes FIRST, aborts at 10s, keeps status='closing' (NOT 'deleted')!
  {
    const clock = createFakeClock()
    const hangRec = { clock, calls: [] }
    const w = makeOfflineWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', [FLAG]: 'true' },
      clock,
      deck: makeDeckRow({ staleSnapshotIds: ['s-old-1', 's-old-2'] }),
      onLayoutDelete: (snapId, init) => {
        assert.ok(w.deck.revokedAt, '058 + 165 ON: DB revokedAt committed BEFORE Layout delete')
        return makeHangingFetch(hangRec)(snapId, init)
      },
    })
    const sessRoute = w.load('app/api/sessions/[id]/route.ts')
    const res = await clock.drainUntilSettled(
      sessRoute.DELETE(w.makeReq(), { params: Promise.resolve({ id: 'sess-165' }) }),
    )
    assert.equal(res.status, 503)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(w.session.status, 'closing', 'session stays closing while snapshot unremoved')
    assert.ok(w.deck.revokedAt, 'link IS closed even though Layout hung')
    assert.equal(clock.now, 10_000, 'all 3 hanging snapshots in 058 bounded at 10s total')
  }

  // 8b. 058 + 165 ON with Layout OK but Q&A teardown failing -> keeps status='closing'
  {
    const clock = createFakeClock()
    const w = makeOfflineWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', [FLAG]: 'true' },
      clock,
      onQaDelete: async () => ({ ok: false, status: 503, json: async () => ({ deleted: false }) }),
    })
    const sessRoute = w.load('app/api/sessions/[id]/route.ts')
    const res = await clock.drainUntilSettled(
      sessRoute.DELETE(w.makeReq(), { params: Promise.resolve({ id: 'sess-165' }) }),
    )
    assert.equal(res.status, 503)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.qaTornDown, false)
    assert.equal(w.session.status, 'closing', 'strict Q&A completion required before deleted')
  }

  // 8c. 058 + 165 ON with Layout OK + Q&A OK -> marks session status='deleted'
  {
    const clock = createFakeClock()
    const w = makeOfflineWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', [FLAG]: 'true' },
      clock,
    })
    const sessRoute = w.load('app/api/sessions/[id]/route.ts')
    const res = await clock.drainUntilSettled(
      sessRoute.DELETE(w.makeReq(), { params: Promise.resolve({ id: 'sess-165' }) }),
    )
    assert.equal(res.status, 200)
    assert.equal(res.body.deleted, true)
    assert.equal(res.body.snapshotDeleted, true)
    assert.equal(res.body.qaTornDown, true)
    assert.equal(w.session.status, 'deleted')
    assert.ok(w.deck.revokedAt)
    assert.deepEqual(w.deck.staleSnapshotIds, [])
  }
})

// ===========================================================================
// SECTION 9: REAL Disposable Local Postgres 17 + Prisma 6.19.0 Proof (LT-14-PROBE-CHIEF.md)
// ===========================================================================
async function getEphemeralPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => resolve(port))
    })
  })
}

if (process.env.STUDIO_165_SYNTHETIC_ONLY === '1') {
  console.log('SKIP [9]: real local Postgres 17 proof skipped (STUDIO_165_SYNTHETIC_ONLY=1)')
} else {
await section('9. REAL Disposable Local Postgres 17 + Prisma 6.19.0 Proof (normal visit, SIGSTOP freeze/recovery, order+page_late 8ms proxy, lock_timeout=3000 retries)', async () => {
  const PG_BIN = '/opt/homebrew/bin'
  const PSQL = fs.existsSync('/opt/homebrew/opt/postgresql@17/bin/psql')
    ? '/opt/homebrew/opt/postgresql@17/bin/psql'
    : `${PG_BIN}/psql`
  const INITDB = `${PG_BIN}/initdb`
  const PG_CTL = `${PG_BIN}/pg_ctl`
  const PG_DIR = `/tmp/p165_pg_${process.pid}`
  const port = await getEphemeralPort()
  const proxyPort = await getEphemeralPort()
  const nodeReq = createRequire(path.join(ROOT, 'package.json'))
  const { PrismaClient } = nodeReq('@prisma/client')
  const prismaClientPath = nodeReq.resolve('@prisma/client')

  const psql = (q, db = 'lt14') =>
    execFileSync(PSQL, ['-h', '127.0.0.1', '-p', String(port), '-U', 'lt14', '-d', db, '-Atc', q], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim()

  const activeClients = []
  const childProcs = []
  const lagSockets = new Set()
  let lagServer = null

  const killChild = (cp) => {
    if (!cp || cp.exitCode !== null) return
    try { process.kill(cp.pid, 'SIGCONT') } catch {}
    try { cp.kill('SIGKILL') } catch {}
  }

  const cleanup = async () => {
    for (const cp of childProcs) killChild(cp)
    for (const c of activeClients) {
      await c.$disconnect().catch(() => {})
    }
    activeClients.length = 0
    for (const sock of lagSockets) {
      try { sock.destroy() } catch {}
    }
    lagSockets.clear()
    if (lagServer) {
      await new Promise((r) => {
        const t = setTimeout(r, 2000)
        lagServer.close(() => { clearTimeout(t); r() })
      })
      lagServer = null
    }
    if (fs.existsSync(PG_DIR)) {
      try {
        execFileSync(PG_CTL, ['-D', PG_DIR, '-m', 'immediate', 'stop'], { stdio: 'ignore' })
      } catch {}
      fs.rmSync(PG_DIR, { recursive: true, force: true })
    }
  }

  const onSignal = () => {
    for (const cp of childProcs) killChild(cp)
    if (fs.existsSync(PG_DIR)) {
      try { execFileSync(PG_CTL, ['-D', PG_DIR, '-m', 'immediate', 'stop'], { stdio: 'ignore' }) } catch {}
      fs.rmSync(PG_DIR, { recursive: true, force: true })
    }
    process.exit(1)
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)

  try {
    fs.rmSync(PG_DIR, { recursive: true, force: true })
    execFileSync(INITDB, ['-D', PG_DIR, '-U', 'lt14', '--auth=trust', '--no-sync'], { stdio: 'pipe' })
    execFileSync(
      PG_CTL,
      ['-D', PG_DIR, '-o', `-h 127.0.0.1 -p ${port} -k ${PG_DIR} -F`, '-l', `${PG_DIR}/pg.log`, 'start'],
      { stdio: 'pipe' },
    )
    psql('CREATE DATABASE lt14', 'postgres')
    psql("ALTER ROLE lt14 SET statement_timeout = '5s'")

    // Exact schema tables from prisma/schema.prisma
    psql(`
      CREATE TABLE auth_users (
        id TEXT PRIMARY KEY,
        name TEXT,
        email TEXT UNIQUE,
        email_verified TIMESTAMP(3),
        image TEXT,
        tier TEXT NOT NULL DEFAULT 'free',
        approved BOOLEAN NOT NULL DEFAULT false,
        approved_at TIMESTAMP(3),
        approved_by TEXT,
        stripe_customer_id TEXT UNIQUE,
        stripe_subscription_id TEXT UNIQUE,
        stripe_price_id TEXT,
        stripe_current_period_end TIMESTAMP(3),
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        wallet_balance_cents INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE fe_chat_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        title TEXT,
        created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_message_at TIMESTAMP(3),
        first_message_at TIMESTAMP(3),
        current_stage INTEGER NOT NULL DEFAULT 1,
        blank_presentation_url TEXT,
        strawman_preview_url TEXT,
        final_presentation_url TEXT,
        blank_presentation_id TEXT,
        strawman_presentation_id TEXT,
        final_presentation_id TEXT,
        slide_count INTEGER,
        status TEXT NOT NULL DEFAULT 'draft',
        is_favorite BOOLEAN NOT NULL DEFAULT false,
        gemini_store_name TEXT,
        gemini_store_id TEXT
      );
      CREATE TABLE fe_published_decks (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
        session_id TEXT NOT NULL UNIQUE REFERENCES fe_chat_sessions(id) ON DELETE CASCADE,
        source_presentation_id TEXT NOT NULL,
        snapshot_presentation_id TEXT NOT NULL,
        source_updated_at TEXT,
        title TEXT NOT NULL,
        slide_count INTEGER NOT NULL,
        visibility TEXT NOT NULL DEFAULT 'unlisted',
        passcode_hash TEXT,
        allow_pdf BOOLEAN NOT NULL DEFAULT true,
        allow_pptx BOOLEAN NOT NULL DEFAULT true,
        stale_snapshot_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        version INTEGER NOT NULL DEFAULT 0,
        view_count INTEGER NOT NULL DEFAULT 0,
        published_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        republished_at TIMESTAMP(3),
        revoked_at TIMESTAMP(3),
        researcher_session_id TEXT,
        qa_enabled BOOLEAN NOT NULL DEFAULT false,
        qa_corpus_status TEXT NOT NULL DEFAULT 'none',
        qa_corpus_version INTEGER,
        qa_daily_cap INTEGER NOT NULL DEFAULT 50,
        qa_monthly_cap INTEGER NOT NULL DEFAULT 500,
        qa_visitor_burst_limit INTEGER NOT NULL DEFAULT 10,
        qa_visitor_daily_limit INTEGER NOT NULL DEFAULT 40,
        qa_tone_preset TEXT NOT NULL DEFAULT 'professional',
        qa_tone_instruction TEXT,
        qa_cite_web_sources BOOLEAN NOT NULL DEFAULT true,
        qa_auto_answer BOOLEAN NOT NULL DEFAULT true,
        narration_enabled BOOLEAN NOT NULL DEFAULT false,
        narration_budget_minutes INTEGER,
        qa_reserve_minutes INTEGER,
        narration_closing_script TEXT
      );
      CREATE TABLE fe_deck_faq_items (
        id TEXT PRIMARY KEY,
        published_deck_id TEXT NOT NULL REFERENCES fe_published_decks(id) ON DELETE CASCADE,
        source_question_id TEXT UNIQUE,
        question TEXT NOT NULL,
        answer TEXT NOT NULL,
        citations JSONB,
        sort_order INTEGER NOT NULL DEFAULT 0,
        published BOOLEAN NOT NULL DEFAULT true,
        approved_by_name TEXT NOT NULL,
        approved_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO auth_users (id, name, email, approved) VALUES ('u1', 'Owner One', 'u1@example.test', true);
      INSERT INTO fe_chat_sessions (id, user_id, title, status, final_presentation_id) VALUES ('sess1', 'u1', 'LT-14 Deck', 'active', 'src1');
      INSERT INTO fe_published_decks (id, slug, user_id, session_id, source_presentation_id, snapshot_presentation_id, title, slide_count)
      VALUES ('d1', 's1', 'u1', 'sess1', 'src1', 'snap1', 'LT-14 Deck', 5);
      INSERT INTO fe_deck_faq_items (id, published_deck_id, question, answer, approved_by_name)
      VALUES ('faq1', 'd1', 'Q?', 'A.', 'Owner One');
    `)

    const baseUrl = `postgresql://lt14@127.0.0.1:${port}/lt14`
    const poolUrl = `${baseUrl}?pgbouncer=true&connection_limit=1`
    const makePrisma = (url = poolUrl) => {
      const c = new PrismaClient({ log: [], datasources: { db: { url } } })
      activeClients.push(c)
      return c
    }

    // Helper to load real app/p/[slug]/page.tsx wired to real PrismaClient
    const loadRealPage = (prismaClient, flagVal) => {
      const afterCbs = []
      const mod = loadModule('app/p/[slug]/page.tsx', {
        env: {
          [FLAG]: flagVal,
          NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_URL,
          NEXTAUTH_SECRET: 'pg17-test-secret-32-chars-minimum',
        },
        deps: {
          'next/server': { after: (cb) => afterCbs.push(cb) },
          'next/headers': { cookies: async () => ({ get: () => undefined }) },
          'next/navigation': { notFound: () => { throw new Error('NEXT_NOT_FOUND') } },
          '@/lib/prisma': { prisma: prismaClient },
          '@/components/published-viewer': { PublishedViewer: 'PublishedViewer' },
          '@/components/publish-passcode-gate': { PublishPasscodeGate: 'PublishPasscodeGate' },
          'react/jsx-runtime': { jsx: (t, p) => ({ type: t, props: p }), jsxs: (t, p) => ({ type: t, props: p }), Fragment: 'Fragment' },
        },
      })
      return { mod, afterCbs }
    }

    // 9.1 Normal visit via real app/p/[slug]/page.tsx (ON): increments view_count by strictly 1 inside after()
    const pNormal = makePrisma()
    const { mod: pageOn, afterCbs } = loadRealPage(pNormal, 'true')
    const el1 = await pageOn.default({ params: Promise.resolve({ slug: 's1' }) })
    assert.equal(el1.type, 'PublishedViewer')
    assert.equal(afterCbs.length, 1, 'real page.tsx schedules strictly 1 after() callback per eligible visit')
    assert.equal(Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'")), 0, 'count has not run before after()')
    await afterCbs.shift()()
    assert.equal(Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'")), 1, 'visit 1 increments view_count by strictly 1')
    await pageOn.default({ params: Promise.resolve({ slug: 's1' }) })
    assert.equal(afterCbs.length, 1)
    await afterCbs.shift()()
    assert.equal(Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'")), 2, 'visit 2 increments view_count by strictly 1')

    // Revoked deck -> notFound, 0 after() callbacks, view_count unchanged
    psql("UPDATE fe_published_decks SET revoked_at = NOW() WHERE id='d1'")
    await assert.rejects(() => pageOn.default({ params: Promise.resolve({ slug: 's1' }) }), /NEXT_NOT_FOUND/)
    assert.equal(afterCbs.length, 0)
    assert.equal(Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'")), 2)
    psql("UPDATE fe_published_decks SET revoked_at = NULL WHERE id='d1'")

    // 9.2 Frozen (SIGSTOP) visitor helper (matching LT-14-PROBE-CHIEF.md freeze.py)
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
    const freezeVisitor = async (scriptCode, url) => {
      const scriptPath = path.join(PG_DIR, `vis_${Date.now()}_${Math.random().toString(16).slice(2)}.cjs`)
      fs.writeFileSync(scriptPath, scriptCode)
      const Q = "SELECT pid FROM pg_stat_activity WHERE backend_xid IS NOT NULL AND state LIKE 'idle in transaction%' AND query ILIKE '%fe_published_decks%'"
      for (let i = 0; i < 80; i++) {
        const cp = spawn(process.execPath, [scriptPath], {
          env: { ...process.env, CLIENT: prismaClientPath, U: url },
          stdio: 'ignore',
        })
        childProcs.push(cp)
        await sleep(250 + (i % 15) * 9)
        try { process.kill(cp.pid, 'SIGSTOP') } catch {}
        await sleep(100)
        const pid1 = psql(Q)
        if (pid1) {
          await sleep(150)
          const pid2 = psql(Q)
          if (pid2 === pid1) return { cp, tries: i + 1, pgPid: pid1 }
        }
        killChild(cp)
        await new Promise((r) => cp.once('exit', r))
      }
      throw new Error('Failed to freeze visitor mid-transaction within 80 attempts')
    }

    // 9.2a OFF baseline: unguarded visitor frozen mid-tx blocks Unpublish until 5s statement_timeout (57014)
    const offVisitorCode = `
      const { PrismaClient } = require(process.env.CLIENT);
      const p = new PrismaClient({ log: [], datasources: { db: { url: process.env.U } } });
      (async () => { for (;;) { await p.publishedDeck.update({ where: { id: 'd1' }, data: { viewCount: { increment: 1 } } }).catch(() => {}); } })();
    `
    const frozenOff = await freezeVisitor(offVisitorCode, poolUrl)
    const pUnpubOff = makePrisma()
    const tOffStart = Date.now()
    let offErr = null
    try {
      const cur = await pUnpubOff.publishedDeck.findUnique({ where: { id: 'd1' } })
      await pUnpubOff.publishedDeck.updateMany({
        where: { id: 'd1', version: cur.version },
        data: { revokedAt: new Date(), version: { increment: 1 } },
      })
    } catch (e) {
      offErr = String(e.message || e)
    }
    const offElapsed = Date.now() - tOffStart
    killChild(frozenOff.cp)
    await new Promise((r) => frozenOff.cp.once('exit', r))
    assert.ok(offErr && /statement timeout|57014/i.test(offErr), `OFF baseline must fail with 57014 statement timeout, got: ${offErr}`)
    assert.equal(psql("SELECT revoked_at IS NOT NULL FROM fe_published_decks WHERE id='d1'"), 'f', 'OFF baseline left link open')
    console.log(`  PG17 [9.2a OFF baseline]: frozen at try ${frozenOff.tries} -> Unpublish FAILED after ${offElapsed}ms (statement timeout 57014), link left OPEN`)

    // 9.2b ON fix: visitor running exact after() tx (idle_in_transaction_session_timeout=2000, lock_timeout=1000) frozen via SIGSTOP ->
    // Postgres releases lock at 2s -> real revokePublishedDeck (STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED='true') COMMITS CLEANLY!
    // Then wake frozen visitor -> completes 4/4 page reads without error!
    const wakeOutPath = path.join(PG_DIR, 'wake.out')
    const onVisitorCode = `
      const fs = require('fs');
      const { PrismaClient } = require(process.env.CLIENT);
      const p = new PrismaClient({ log: [], datasources: { db: { url: process.env.U } } });
      const once = () => p.$transaction([
        p.$executeRaw\`SELECT set_config('idle_in_transaction_session_timeout', '2000', true), set_config('lock_timeout', '1000', true)\`,
        p.$executeRaw\`UPDATE fe_published_decks SET view_count = view_count + 1 WHERE id = 'd1'\`,
      ]);
      let wake = false;
      process.on('SIGUSR2', () => { wake = true; });
      (async () => {
        while (!wake) { await once().catch(() => {}); }
        const out = [];
        for (let i = 0; i < 4; i++) {
          try { await p.publishedDeck.findUnique({ where: { slug: 's1' } }); out.push('ok'); }
          catch (e) { out.push('ERR:' + String(e.message).slice(0, 80)); }
        }
        fs.writeFileSync(${JSON.stringify(wakeOutPath)}, out.join(','));
        await p.$disconnect();
        process.exit(0);
      })();
    `
    const frozenOn = await freezeVisitor(onVisitorCode, poolUrl)
    const pUnpubOn = makePrisma()
    const revokeMod = loadModule('lib/publish/revoke.ts', {
      env: { [FLAG]: 'true', LAYOUT_SERVICE_URL: LAYOUT_URL, LAYOUT_PUBLISH_KEY: 'k' },
      deps: {
        '@/lib/prisma': { prisma: pUnpubOn },
        '@/lib/publish/qa-corpus': { isLegacyCorpusStatus: (s) => s === 'ready' || s === 'partial' || s === 'slides_ready' },
      },
      globals: { fetch: async () => ({ ok: true, status: 200, text: async () => '' }) },
    })
    const tOnStart = Date.now()
    const deckBeforeRevoke = await pUnpubOn.publishedDeck.findUnique({ where: { id: 'd1' } })
    const revOn = await revokeMod.revokePublishedDeck({
      prismaClient: pUnpubOn,
      deck: deckBeforeRevoke,
      ownerUserId: 'u1',
    })
    const onElapsed = Date.now() - tOnStart
    assert.equal(revOn.ok, true, `ON fix: revokePublishedDeck must succeed after 2s auto-release, got: ${JSON.stringify(revOn)}`)
    assert.ok(revOn.deck.revokedAt, 'ON fix: revokedAt confirmed')
    assert.equal(psql("SELECT revoked_at IS NOT NULL FROM fe_published_decks WHERE id='d1'"), 't', 'ON fix: DB row closed')
    // Wake the frozen visitor and prove 4/4 page reads recover cleanly!
    process.kill(frozenOn.cp.pid, 'SIGUSR2')
    process.kill(frozenOn.cp.pid, 'SIGCONT')
    await new Promise((r, rej) => {
      const t = setTimeout(() => rej(new Error('wake visitor timed out')), 15_000)
      frozenOn.cp.once('exit', () => { clearTimeout(t); r() })
    })
    const wakeOut = fs.readFileSync(wakeOutPath, 'utf8')
    assert.equal(wakeOut, 'ok,ok,ok,ok', `woken visitor must complete 4/4 reads cleanly, got: ${wakeOut}`)
    console.log(`  PG17 [9.2b ON fix]: frozen at try ${frozenOn.tries} -> real revokePublishedDeck COMMITTED in ${onElapsed}ms | wake reads: ${wakeOut}`)

    // Reset deck live for 9.3 & 9.4
    psql("UPDATE fe_published_decks SET revoked_at = NULL, stale_snapshot_ids = ARRAY[]::TEXT[] WHERE id='d1'")

    // 9.3 CHIEF order.cjs + page_late.py over 8ms TCP lag proxy against real app/p/[slug]/page.tsx (ON)
    lagServer = net.createServer((clientSock) => {
      const upstream = net.connect(port, '127.0.0.1')
      lagSockets.add(clientSock)
      lagSockets.add(upstream)
      clientSock.once('close', () => lagSockets.delete(clientSock))
      upstream.once('close', () => lagSockets.delete(upstream))
      const pipe = (a, b) => {
        a.on('data', (chunk) => setTimeout(() => { if (!b.destroyed) b.write(chunk) }, 8))
        a.on('close', () => setTimeout(() => b.destroy(), 8))
        a.on('error', () => {})
      }
      pipe(clientSock, upstream)
      pipe(upstream, clientSock)
    })
    await new Promise((r) => lagServer.listen(proxyPort, '127.0.0.1', r))
    const lagPoolUrl = `postgresql://lt14@127.0.0.1:${proxyPort}/lt14?pgbouncer=true&connection_limit=1`

    // Order check (20 visits over 8ms proxy): after() is NEVER launched before FAQ read finishes -> 0 races!
    const pOrder = makePrisma(lagPoolUrl)
    const { mod: lagPage, afterCbs: lagAfter } = loadRealPage(pOrder, 'true')
    let overtaken = 0
    for (let i = 0; i < 20; i++) {
      const beforeVc = Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'"))
      await lagPage.default({ params: Promise.resolve({ slug: 's1' }) })
      const duringVc = Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'"))
      if (duringVc !== beforeVc) overtaken += 1
      assert.equal(lagAfter.length, 1)
      await lagAfter.shift()()
      const afterVc = Number(psql("SELECT view_count FROM fe_published_decks WHERE id='d1'"))
      assert.equal(afterVc, beforeVc + 1, 'after() completes cleanly after page out')
    }
    assert.equal(overtaken, 0, '0 of 20 visits ran counter concurrently with FAQ read')
    const heldAfterLate = Number(psql("SELECT count(*) FROM pg_stat_activity WHERE backend_xid IS NOT NULL AND state LIKE 'idle in transaction%' AND usename='lt14'"))
    assert.equal(heldAfterLate, 0, '0 held rows after page_late sequence')
    console.log(`  PG17 [9.3 order+page_late 8ms proxy]: 20/20 visits sequential via after(), overtaken=0/20, held_rows=0`)

    // 9.4 Real Postgres lock_timeout=3000 on real revokePublishedDeck:
    // (a) Lock held 3.4s -> Attempt 1 hits real PG 55P03 lock_timeout at ~3s -> Attempt 2 commits cleanly!
    // (b) Lock held > 12s -> 3 attempts fail -> returns 503 LINK_STILL_OPEN!
    const holdRowLock = (holdMs) => {
      const cp = spawn(
        PSQL,
        ['-h', '127.0.0.1', '-p', String(port), '-U', 'lt14', '-d', 'lt14', '-c',
          `BEGIN; SET LOCAL statement_timeout = '0'; SELECT id FROM fe_published_decks WHERE id='d1' FOR UPDATE; SELECT pg_sleep(${(holdMs / 1000).toFixed(2)}); ROLLBACK;`],
        { stdio: 'ignore' },
      )
      childProcs.push(cp)
      return cp
    }
    const waitExit = (cp, timeoutMs = 15_000) => {
      if (!cp || cp.exitCode !== null) return Promise.resolve()
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('child exit wait timed out')), timeoutMs)
        cp.once('exit', () => { clearTimeout(t); resolve() })
      })
    }
    const waitLockHeld = async () => {
      for (let i = 0; i < 60; i++) {
        const cnt = Number(psql("SELECT count(*) FROM pg_locks l JOIN pg_class c ON l.relation=c.oid WHERE c.relname='fe_published_decks' AND l.mode IN ('RowShareLock', 'RowExclusiveLock') AND l.granted = true"))
        if (cnt > 0) return
        await sleep(50)
      }
      throw new Error('Row lock was not acquired in time')
    }

    // 9.4a: 3.4s lock -> attempt 1 lock_timeout (3s), pause 1s, attempt 2 commits!
    const holderA = holdRowLock(3400)
    await waitLockHeld()
    const tA = Date.now()
    const dA = await pUnpubOn.publishedDeck.findUnique({ where: { id: 'd1' } })
    const resA = await revokeMod.revokePublishedDeck({ prismaClient: pUnpubOn, deck: dA, ownerUserId: 'u1' })
    const elA = Date.now() - tA
    await waitExit(holderA)
    assert.equal(resA.ok, true, `9.4a must recover on attempt 2, got: ${JSON.stringify(resA)}`)
    assert.ok(elA >= 3500 && elA < 9000, `9.4a elapsed ${elA}ms reflects 3s lock_timeout + 1s retry -> attempt 2 success`)
    console.log(`  PG17 [9.4a real PG lock_timeout=3000 recovery]: recovered on attempt 2 in ${elA}ms`)

    // Reset live & test 9.4b: sustained 13s lock -> 3 attempts fail -> LINK_STILL_OPEN!
    psql("UPDATE fe_published_decks SET revoked_at = NULL, stale_snapshot_ids = ARRAY[]::TEXT[] WHERE id='d1'")
    const holderB = holdRowLock(13000)
    await waitLockHeld()
    const tB = Date.now()
    const dB = await pUnpubOn.publishedDeck.findUnique({ where: { id: 'd1' } })
    const resB = await revokeMod.revokePublishedDeck({ prismaClient: pUnpubOn, deck: dB, ownerUserId: 'u1' })
    const elB = Date.now() - tB
    killChild(holderB)
    await waitExit(holderB)
    assert.equal(resB.ok, false)
    assert.equal(resB.status, 503)
    assert.equal(resB.code, LINK_STILL_OPEN_CODE)
    assert.ok(elB >= 10_000, `9.4b elapsed ${elB}ms reflects 3x 3s lock_timeout + 2x 1s pauses (~11s)`)
    assert.equal(psql("SELECT revoked_at IS NOT NULL FROM fe_published_decks WHERE id='d1'"), 'f', 'link still open after 3x lock timeout')
    console.log(`  PG17 [9.4b real PG 3x lock_timeout -> LINK_STILL_OPEN]: returned 503 LINK_STILL_OPEN in ${elB}ms`)
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
    await cleanup()
  }
  assert.equal(fs.existsSync(PG_DIR), false, 'disposable Postgres dir must be deleted in finally')
})
}

// ===========================================================================
// SECTION 10: Exact-once strip helper recovers Commit 1 base byte-for-byte & fails closed on drift/duplicate
// ===========================================================================
await section('10. studio-165-unpublish-strip.mjs restores ALL 5 product files byte-for-byte to Commit 1 base, idempotent, fail-closed on drift/dup, registered', async () => {
  const {
    UNPUBLISH_165_BASE_COMMIT,
    UNPUBLISH_165_PAIRS,
    UNPUBLISH_165_PRODUCT_FILES,
    UNPUBLISH_165_SCOPE_FILES,
    stripUnpublish165,
    stripUnpublish165Later,
  } = await import('./studio-165-unpublish-strip.mjs')
  const { LATER_CHANGE_FILES, LATER_STRIPS } = await import('./studio-later-changes.mjs')
  const { stripAccountGuards167Later } = await import('./studio-167-account-guards-strip.mjs')

  assert.equal(UNPUBLISH_165_BASE_COMMIT, COMMIT_1_BASE)
  assert.equal(stripUnpublish165Later.stripFirst, true)
  for (const rel of UNPUBLISH_165_PRODUCT_FILES) {
    assert.ok(UNPUBLISH_165_SCOPE_FILES.has(rel), `scope includes ${rel}`)
  }
  for (const rel of UNPUBLISH_165_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `LATER_CHANGE_FILES includes ${rel}`)
  }
  assert.ok(LATER_STRIPS.includes(stripUnpublish165Later), 'LATER_STRIPS includes stripUnpublish165Later')

  for (const rel of UNPUBLISH_165_PRODUCT_FILES) {
    const cur = stripAccountGuards167Later(rel, read(rel))
    const base = git('show', `${COMMIT_1_BASE}:${rel}`)
    const peeled = stripUnpublish165(rel, cur)
    assert.equal(peeled, base, `${rel}: stripUnpublish165 recovers ${COMMIT_1_BASE.slice(0, 8)} byte-for-byte`)
    assert.equal(stripUnpublish165Later(rel, cur), base)
    assert.equal(stripUnpublish165Later(rel, base), base, `${rel}: idempotent on base`)
    assert.throws(() => stripUnpublish165(rel, peeled), { code: 'ERR_ASSERTION' }, `${rel}: 2nd strict strip throws`)
    for (const [after, _before, label] of UNPUBLISH_165_PAIRS[rel]) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const drifted = cur.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)
      assert.throws(() => stripUnpublish165(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} drift`)
      assert.throws(() => stripUnpublish165(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} duplicate`)
      assert.throws(() => stripUnpublish165Later(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} later duplicate`)
    }
  }
  assert.equal(stripUnpublish165('lib/unrelated.ts', 'hello'), 'hello')
})

if (failed > 0) {
  console.error(`\nRED: ${failed} section(s) failed, ${passed} passed.`)
  process.exitCode = 1
} else {
  console.log(`\nALL ${passed} PIECE 165 UNPUBLISH SECTIONS PASSED${process.env.STUDIO_165_SYNTHETIC_ONLY === '1' ? ' (synthetic mode, no DB)' : ' (including real local Postgres 17 proof)'}.`)
  process.exitCode = 0
}
