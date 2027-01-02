// Piece 058 ("End publication and active work before confirming deletion", E05-3, E12-11).
// Offline proof suite (zero network, zero DB, zero Chrome, stripped GIT_* env vars per CA2-2460 §F).
// Run: node scripts/test-order-close-deck-058.mjs

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import net from 'node:net'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE_COMMIT = 'ea77bf898c061427e976b52a723fca67541447d2'
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))

const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', env: cleanGitEnv(), maxBuffer: 64 * 1024 * 1024 })

const CONFIRM_ONE = {
  title: 'Delete this deck?',
  description:
    "You can't get it back here. If it has a public link, that link stops working too. Files you've already downloaded stay.",
  action: 'Delete deck',
}
const CONFIRM_THREE = {
  title: 'Delete 3 decks?',
  description:
    "You can't get them back here. Their public links stop working too. Files you've already downloaded stay.",
  action: 'Delete decks',
}
const CONFIRM_COPY = CONFIRM_ONE.description
const WITHDRAWN_CONFIRM_COPY = 'Delete this deck? If it has a public link, the link stops working too.'
const OWNER_A = 'user-alpha-058'
const OWNER_EMAIL = 'alpha058@example.test'
const OTHER_USER = 'user-other-058'
const DIRECTOR_URL = 'https://director.example.test'
const DIRECTOR_WS = 'wss://director.example.test/ws'
const LAYOUT_URL = 'https://layout.example.test'
const RESEARCHER_URL = 'https://researcher.example.test'
const WS_SECRET = 'studio-058-test-only-director-secret'
const NEXTAUTH_SECRET = 'studio-058-test-only-nextauth-secret-32'

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

function compileTs(src, rel) {
  const isTsx = rel.endsWith('.tsx')
  const res = ts.transpileModule(src, {
    fileName: rel,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      ...(isTsx ? { jsx: ts.JsxEmit.ReactJSX } : {}),
    },
    reportDiagnostics: true,
  })
  const errs = (res.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `TS diagnostics in ${rel}: ${errs.map((e) => e.messageText).join('; ')}`)
  return res.outputText
}

function loadModule(rel, { env = {}, deps = {}, globals = {}, bareVm = false } = {}) {
  const cache = new Map()
  const resolveRel = (spec, from) => {
    const target = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : path.join(ROOT, path.dirname(from), spec)
    for (const suffix of ['', '.ts', '.tsx', '/index.ts']) {
      const full = target + suffix
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return path.relative(ROOT, full)
    }
    throw new Error(`Unresolved import ${spec} from ${from}`)
  }
  function run(fileRel) {
    if (cache.has(fileRel)) return cache.get(fileRel).exports
    const mod = { exports: {} }
    cache.set(fileRel, mod)
    const reqFn = (id) => {
      if (id in deps) return deps[id]
      if (id === 'node:crypto' || id === 'crypto') return { ...crypto, default: crypto }
      if (id === 'node:net' || id === 'net') return { ...net, default: net }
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
      ...(bareVm ? {} : { process: { env: { ...env } } }),
      ...globals,
    }
    vm.runInNewContext(compileTs(read(fileRel), fileRel), sandbox, { filename: fileRel })
    return mod.exports
  }
  return run(rel)
}

function verifyRestEntitlementHeader(headerValue, secret, expectedMethod, expectedSub, expectedPath) {
  assert.equal(typeof headerValue, 'string', 'X-Deckster-Entitlement must be present')
  const [payloadB64, sigB64] = headerValue.split('.')
  assert.ok(payloadB64 && sigB64, 'entitlement must be payload.sig')
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update('deckster-rest-v1.' + payloadB64)
    .digest('base64url')
  assert.equal(sigB64, expectedSig, 'HMAC-SHA256 must match deckster-rest-v1')
  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  assert.equal(claims.v, 1)
  assert.equal(claims.typ, 'rest')
  assert.equal(claims.sub, expectedSub)
  assert.equal(claims.m, expectedMethod)
  assert.equal(claims.sid, undefined)
  if (expectedPath) assert.equal(claims.path, expectedPath)
  return claims
}

// ---------------------------------------------------------------------------
// Offline World: Prisma (with REAL serialized per-row FOR UPDATE lock!),
// Layout snapshot store, Researcher Q&A store, Director close stub.
// ---------------------------------------------------------------------------
function makeServerWorld({
  env = {},
  sessions = [],
  decks = [],
  layoutSnapshots = {},
  authorDecks = {},
  qaCorpora = {},
  directorHandler = null,
  qaDeleteHandler = null,
  layoutDeleteFailIds = new Set(),
  qaDeleteFailIds = new Set(),
} = {}) {
  const sessionMap = new Map(sessions.map((s) => [s.id, { ...s }]))
  const deckMap = new Map(
    decks.map((d) => [
      d.id,
      {
        viewCount: 0,
        publishedAt: new Date('2027-01-01T00:00:00Z'),
        republishedAt: null,
        revokedAt: null,
        passcodeHash: null,
        allowPdf: true,
        allowPptx: true,
        sourceUpdatedAt: null,
        qaEnabled: false,
        qaCorpusStatus: 'none',
        qaCorpusVersion: null,
        qaDailyCap: 50,
        qaMonthlyCap: 500,
        qaVisitorBurstLimit: 5,
        qaVisitorDailyLimit: 20,
        qaTonePreset: 'balanced',
        qaToneInstruction: null,
        qaCiteWebSources: false,
        qaAutoAnswer: false,
        narrationEnabled: false,
        narrationBudgetMinutes: null,
        qaReserveMinutes: null,
        version: 0,
        ...d,
        staleSnapshotIds: [...(d.staleSnapshotIds ?? [])],
      },
    ]),
  )
  const snapshots = new Map(Object.entries(layoutSnapshots))
  const authors = new Map(Object.entries(authorDecks))
  const corpora = new Map(Object.entries(qaCorpora))
  const events = []
  const afterQueue = []
  const rowLockTails = new Map()
  let nextSnap = 100
  let nextSlug = 1

  const acquireRowLock = async (sessionId) => {
    const prev = rowLockTails.get(sessionId) ?? Promise.resolve()
    let release
    const next = new Promise((resolve) => {
      release = resolve
    })
    rowLockTails.set(sessionId, prev.then(() => next))
    await prev
    events.push(['rowLock.acquire', sessionId])
    return () => {
      events.push(['rowLock.release', sessionId])
      release()
    }
  }

  const applyUpdate = (row, data) => {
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

  const findDeck = (where) => {
    for (const d of deckMap.values()) {
      if (where.id && d.id !== where.id) continue
      if (where.slug && d.slug !== where.slug) continue
      if (where.sessionId && d.sessionId !== where.sessionId) continue
      return d
    }
    return null
  }

  const matchesSessionWhere = (row, where) => {
    if (!where || typeof where !== 'object') return true
    for (const [k, cond] of Object.entries(where)) {
      if (k === 'AND') {
        const list = Array.isArray(cond) ? cond : [cond]
        if (!list.every((sub) => matchesSessionWhere(row, sub))) return false
        continue
      }
      if (k === 'OR') {
        const list = Array.isArray(cond) ? cond : [cond]
        if (!list.some((sub) => matchesSessionWhere(row, sub))) return false
        continue
      }
      if (k === 'NOT') {
        const list = Array.isArray(cond) ? cond : [cond]
        if (list.some((sub) => matchesSessionWhere(row, sub))) return false
        continue
      }
      const val = row[k]
      if (cond === null) {
        if (val !== null && val !== undefined) return false
        continue
      }
      if (cond && typeof cond === 'object' && Object.prototype.toString.call(cond) !== '[object Date]') {
        if (Array.isArray(cond.in) && !cond.in.includes(val)) return false
        if (Array.isArray(cond.notIn) && cond.notIn.includes(val)) return false
        if (Object.prototype.hasOwnProperty.call(cond, 'not') && val === cond.not) return false
        if (Object.prototype.hasOwnProperty.call(cond, 'lt')) {
          const leftMs = val ? new Date(val).getTime() : Number.NaN
          const rightMs = new Date(cond.lt).getTime()
          if (!(leftMs < rightMs)) return false
        }
        continue
      }
      if (val !== cond) return false
    }
    return true
  }

  const makeClient = (heldLocks) => ({
    user: {
      findUnique: async ({ where }) =>
        where?.email === OWNER_EMAIL || where?.id === OWNER_A
          ? { id: OWNER_A, email: OWNER_EMAIL, name: 'Owner Alpha', approved: true }
          : null,
    },
    chatSession: {
      findUnique: async ({ where }) => {
        const s = sessionMap.get(where.id)
        return s ? { ...s, messages: [...(s.messages ?? [])] } : null
      },
      findFirst: async ({ where }) => {
        for (const s of sessionMap.values()) {
          if (where.id && s.id !== where.id) continue
          if (where.userId && typeof where.userId === 'string' && s.userId !== where.userId) continue
          if (where.userId?.not && s.userId === where.userId.not) continue
          return { ...s }
        }
        return null
      },
      findMany: async ({ where }) => {
        const out = []
        for (const s of sessionMap.values()) {
          if (!matchesSessionWhere(s, where)) continue
          out.push({ ...s, messages: [...(s.messages ?? [])] })
        }
        return out
      },
      count: async ({ where }) => {
        let n = 0
        for (const s of sessionMap.values()) {
          if (where?.userId && s.userId !== where.userId) continue
          if (where?.status) {
            if (typeof where.status === 'string' && s.status !== where.status) continue
            if (Array.isArray(where.status?.in) && !where.status.in.includes(s.status)) continue
          }
          n += 1
        }
        return n
      },
      create: async ({ data }) => {
        const row = {
          id: data.id,
          userId: data.userId,
          title: data.title ?? null,
          currentStage: data.currentStage ?? 1,
          status: data.status ?? 'active',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          lastMessageAt: null,
          isFavorite: false,
          slideCount: null,
          blankPresentationUrl: null,
          strawmanPreviewUrl: null,
          finalPresentationUrl: null,
          blankPresentationId: null,
          strawmanPresentationId: null,
          finalPresentationId: null,
          messages: [],
        }
        sessionMap.set(row.id, row)
        events.push(['chatSession.create', row.id, row.status])
        return { ...row }
      },
      update: async ({ where, data }) => {
        const s = sessionMap.get(where.id)
        if (!s) throw new Error(`chatSession ${where.id} not found`)
        applyUpdate(s, data)
        events.push(['chatSession.update', s.id, s.status])
        return { ...s }
      },
      updateMany: async ({ where, data }) => {
        let count = 0
        for (const s of sessionMap.values()) {
          if (where.id && s.id !== where.id) continue
          if (where.userId && s.userId !== where.userId) continue
          if (where.status) {
            if (typeof where.status === 'string' && s.status !== where.status) continue
            if (where.status?.notIn && where.status.notIn.includes(s.status)) continue
          }
          applyUpdate(s, data)
          events.push(['chatSession.updateMany', s.id, s.status])
          count += 1
        }
        return { count }
      },
    },
    publishedDeck: {
      findUnique: async ({ where }) => {
        const d = findDeck(where)
        return d ? { ...d, staleSnapshotIds: [...d.staleSnapshotIds], user: { name: 'Owner Alpha' } } : null
      },
      create: async ({ data }) => {
        for (const existing of deckMap.values()) {
          if (existing.sessionId === data.sessionId) {
            const err = new Error('Unique constraint')
            err.code = 'P2002'
            throw err
          }
        }
        const row = {
          id: `pub-${deckMap.size + 1}`,
          viewCount: 0,
          publishedAt: new Date(),
          republishedAt: null,
          revokedAt: null,
          staleSnapshotIds: [],
          version: 0,
          qaEnabled: false,
          qaAutoAnswer: false,
          qaCorpusStatus: 'none',
          qaCorpusVersion: null,
          allowPdf: true,
          allowPptx: true,
          ...data,
          staleSnapshotIds: [...(data.staleSnapshotIds ?? [])],
        }
        deckMap.set(row.id, row)
        events.push(['publishedDeck.create', row.sessionId, row.snapshotPresentationId])
        return { ...row, staleSnapshotIds: [...row.staleSnapshotIds] }
      },
      updateMany: async ({ where, data }) => {
        const d = findDeck(where)
        if (!d) return { count: 0 }
        if (where.version !== undefined && d.version !== where.version) return { count: 0 }
        applyUpdate(d, data)
        events.push(['publishedDeck.updateMany', d.id, { revoked: Boolean(d.revokedAt), stale: [...d.staleSnapshotIds], version: d.version }])
        return { count: 1 }
      },
      update: async ({ where, data }) => {
        const d = findDeck(where)
        if (!d) throw new Error('PublishedDeck not found')
        applyUpdate(d, data)
        events.push(['publishedDeck.update', d.id, { revoked: Boolean(d.revokedAt), stale: [...d.staleSnapshotIds], version: d.version }])
        return { ...d, staleSnapshotIds: [...d.staleSnapshotIds] }
      },
    },
    deckFaqItem: { findMany: async () => [] },
    $queryRaw: async (strings, ...values) => {
      const sql = Array.isArray(strings) ? strings.join('?') : String(strings)
      if (/FOR\s+UPDATE/i.test(sql) && /fe_chat_sessions/i.test(sql)) {
        const sid = values[0]
        const release = await acquireRowLock(sid)
        heldLocks.push(release)
        const s = sessionMap.get(sid)
        return s ? [{ id: s.id, user_id: s.userId, status: s.status }] : []
      }
      throw new Error(`Unexpected $queryRaw: ${sql}`)
    },
  })

  const prisma = {
    ...makeClient([]),
    $transaction: async (fn) => {
      const heldLocks = []
      const tx = makeClient(heldLocks)
      try {
        return await fn(tx)
      } finally {
        while (heldLocks.length > 0) heldLocks.pop()()
      }
    },
  }

  const fetchImpl = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    events.push(['fetch', method, u])
    if (u.startsWith(DIRECTOR_URL)) {
      if (directorHandler) return directorHandler(u, init)
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'closing', closing: true, already_closing: false }),
        text: async () => JSON.stringify({ status: 'closing', closing: true }),
      }
    }
    if (u.startsWith(LAYOUT_URL)) {
      const m = /\/api\/presentations\/([^/?]+)(\/snapshot)?$/.exec(u)
      if (m) {
        const pid = decodeURIComponent(m[1])
        if (m[2] === '/snapshot' && method === 'POST') {
          const snapId = `snap-new-${++nextSnap}`
          snapshots.set(snapId, { id: snapId, sourceId: pid, slides: [{ id: 's1' }, { id: 's2' }], updated_at: '2027-01-01T00:00:00Z' })
          return { ok: true, status: 200, json: async () => ({ snapshot_id: snapId, source_id: pid }), text: async () => '' }
        }
        if (method === 'GET') {
          const doc = snapshots.get(pid) ?? authors.get(pid)
          if (!doc) return { ok: false, status: 404, json: async () => ({ error: 'Not found' }), text: async () => 'Not found' }
          return { ok: true, status: 200, json: async () => doc, text: async () => JSON.stringify(doc) }
        }
        if (method === 'DELETE') {
          if (authors.has(pid)) throw new Error(`MUST NOT delete author presentation ${pid}!`)
          if (layoutDeleteFailIds.has(pid)) {
            return { ok: false, status: 500, json: async () => ({ error: 'layout down' }), text: async () => 'layout down' }
          }
          const existed = snapshots.delete(pid)
          return { ok: existed, status: existed ? 200 : 404, json: async () => ({ deleted: existed }), text: async () => '' }
        }
      }
    }
    if (u.startsWith(RESEARCHER_URL)) {
      const m = /\/api\/v1\/qa\/corpus\/([^/?]+)$/.exec(u)
      if (m && method === 'DELETE') {
        const cid = decodeURIComponent(m[1])
        if (qaDeleteHandler) return qaDeleteHandler(cid, u, init)
        if (qaDeleteFailIds.has(cid)) {
          return { ok: false, status: 500, json: async () => ({ error: 'qa down' }), text: async () => 'qa down' }
        }
        corpora.delete(cid)
        return { ok: true, status: 200, json: async () => ({ deleted: true }), text: async () => '' }
      }
    }
    throw new Error(`Unexpected fetch ${method} ${u}`)
  }

  const fullEnv = {
    DIRECTOR_API_URL: DIRECTOR_URL,
    DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
    LAYOUT_SERVICE_URL: LAYOUT_URL,
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_URL,
    LAYOUT_PUBLISH_KEY: 'pub-del-key-058',
    LAYOUT_SERVICE_TOKEN: 'layout-svc-tok-058',
    PUBLIC_QA_ENABLED: 'true',
    RESEARCHER_SERVICE_URL: RESEARCHER_URL,
    KNOWLEDGE_API_KEY: 'qa-key-058',
    NEXTAUTH_SECRET,
    ...env,
  }

  const makeNextResponse = () => {
    class MockNextResponse {
      constructor(body, init = {}) {
        this.status = init.status ?? 200
        this.body = typeof body === 'string' ? JSON.parse(body) : body
        this.headers = new Headers(init.headers || {})
      }
      static json(body, init = {}) {
        return new MockNextResponse(body, init)
      }
    }
    return MockNextResponse
  }

  const NextResponse = makeNextResponse()
  const commonDeps = {
    'next/server': {
      NextResponse,
      after: (fn) => afterQueue.push(fn),
    },
    'next/headers': { cookies: async () => ({ get: () => undefined }) },
    'next/navigation': {
      notFound: () => {
        const err = new Error('NEXT_NOT_FOUND')
        err.status = 404
        throw err
      },
    },
    'next-auth': { getServerSession: async () => ({ user: { id: OWNER_A, email: OWNER_EMAIL, name: 'Owner Alpha' } }) },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': { prisma },
    '@/lib/publish/slug': { generateSlug: () => `slug-058-${++nextSlug}` },
    '@/lib/studio-p2-publish': {
      linkOriginOf: () => 'https://studio.example.test',
      publicBaseUrl: () => 'https://studio.example.test',
      STUDIO_P2_PUBLISH_ORIGIN_ENABLED: false,
    },
    '@/lib/studio-deck-bindings': {
      isStudioDeckBindingsWriteEnabled: () => false,
      applyDeckBindingsToSessionList: async (_p, _u, rows) => rows,
      resolveAuthoritativeSlotPresentationId: async (_p, a) => a.legacyPresentationId,
      resolveDeckBindings: async () => ({}),
      deriveViewerUrlsFromBindings: () => ({}),
    },
    '@/lib/api-hardening': {
      requireApprovedUser: async () => null,
      passcodeLengthPlausible: (p, min) => typeof p === 'string' && p.length >= min && p.length <= 128,
    },
    '@/lib/publish/service-urls': {
      getLayoutServiceBaseUrl: () => LAYOUT_URL,
      getPublicLayoutBaseUrl: () => LAYOUT_URL,
      getDownloadServiceUrl: () => 'https://downloads.example.test',
      getResearcherBaseUrl: () => RESEARCHER_URL,
    },
  }

  const loadRoute = (rel, extraDeps = {}, extraGlobals = {}) =>
    loadModule(rel, {
      env: fullEnv,
      deps: { ...commonDeps, ...extraDeps },
      globals: { fetch: fetchImpl, ...extraGlobals },
    })

  return {
    prisma,
    sessionMap,
    deckMap,
    snapshots,
    authors,
    corpora,
    events,
    afterQueue,
    fetchImpl,
    loadRoute,
    fullEnv,
  }
}

// ===========================================================================
// 1. Switch strictness & CA2-2427 OFF parity vs ea77bf89
// ===========================================================================
await check('1. Switch strictness (exact "true", bare-VM safe) and CA2-2427 OFF parity vs ea77bf89', async () => {
  const baseSessionsId = git('show', `${BASE_COMMIT}:app/api/sessions/[id]/route.ts`)
  assert.equal(baseSessionsId.includes('STUDIO_CLOSE_DECK_ENABLED'), false)

  // Bare-VM check: hooks/use-chat-sessions.ts must never throw if `process` is undefined
  const bareHookMod = loadModule('hooks/use-chat-sessions.ts', {
    bareVm: true,
    deps: {
      react: { useState: (v) => [v, () => {}], useCallback: (fn) => fn },
      '@/lib/studio-session-hygiene': { sessionLoadKindForStatus: () => 'error' },
      '@/lib/studio-blank-start-new-session': {
        STUDIO_BLANK_START_NEW_SESSION_ENABLED: false,
        browserBlankStartStorage: () => null,
        forgetBlankStartEverywhere: () => {},
      },
    },
  })
  assert.equal(bareHookMod.isCloseDeckUiEnabled(), false)
  assert.equal(bareHookMod.CLOSE_DECK_CONFIRM_COPY, CONFIRM_ONE.description)
  assert.equal(typeof bareHookMod.getCloseDeckConfirmContent, 'function', 'must export shared count-based confirm helper')
  assert.deepEqual(plain(bareHookMod.getCloseDeckConfirmContent(1)), CONFIRM_ONE)
  assert.deepEqual(plain(bareHookMod.getCloseDeckConfirmContent(3)), CONFIRM_THREE)
  assert.deepEqual(plain(bareHookMod.getCloseDeckConfirmContent(2)), {
    title: 'Delete 2 decks?',
    description: CONFIRM_THREE.description,
    action: 'Delete decks',
  })
  assert.deepEqual(plain(bareHookMod.getCloseDeckConfirmContent(0)), CONFIRM_ONE)

  for (const raw of [undefined, '', 'false', '1', 'TRUE', ' true ']) {
    const w = makeServerWorld({
      env: {
        STUDIO_FROZEN_ROTATION_ENABLED: 'true',
        STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true',
        ...(raw !== undefined ? { STUDIO_CLOSE_DECK_ENABLED: raw } : {}),
      },
      sessions: [{ id: 'sess-off', userId: OWNER_A, title: 'Off Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-1' }],
      decks: [{ id: 'pub-off', slug: 'slug-off', userId: OWNER_A, sessionId: 'sess-off', sourcePresentationId: 'author-1', snapshotPresentationId: 'snap-off', title: 'Off Deck', slideCount: 2, visibility: 'public', version: 0, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 1 }],
      layoutSnapshots: { 'snap-off': { id: 'snap-off', slides: [{}, {}] } },
      authorDecks: { 'author-1': { id: 'author-1', slides: [{}, {}] } },
      qaCorpora: { 'pub-off': { ready: true } },
    })
    const sessionsIdRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const delRes = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-off' }) })
    assert.equal(delRes.status, 200)
    assert.equal(delRes.body.session.status, 'deleted')
    // Zero Director, Layout, or Q&A calls when OFF!
    assert.equal(w.events.filter((e) => e[0] === 'fetch').length, 0, `OFF (${raw}) must not call Director/Layout/Q&A`)
    assert.equal(w.deckMap.get('pub-off').revokedAt, null, `OFF (${raw}) must not revoke`)
    assert.equal(w.snapshots.has('snap-off'), true)
  }
})

// ===========================================================================
// 2. Extracted lib/publish/revoke.ts preserves Unpublish (DELETE /api/publish/[slug])
// ===========================================================================
await check('2. Extracted lib/publish/revoke.ts handles Unpublish with 052 version CAS, parking, reaping, and Q&A teardown', async () => {
  assert.ok(fs.existsSync(path.join(ROOT, 'lib/publish/revoke.ts')), 'lib/publish/revoke.ts must exist')
  const w = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [{ id: 'sess-unpub', userId: OWNER_A, title: 'Live Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-u' }],
    decks: [{ id: 'pub-u', slug: 'slug-u', userId: OWNER_A, sessionId: 'sess-unpub', sourcePresentationId: 'author-u', snapshotPresentationId: 'snap-u', title: 'Live Deck', slideCount: 2, visibility: 'public', version: 3, revokedAt: null, staleSnapshotIds: ['snap-old'], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 3 }],
    layoutSnapshots: { 'snap-u': { id: 'snap-u', slides: [{}, {}] }, 'snap-old': { id: 'snap-old', slides: [{}, {}] } },
    authorDecks: { 'author-u': { id: 'author-u', slides: [{}, {}] } },
    qaCorpora: { 'pub-u': { ready: true } },
  })
  const slugRoute = w.loadRoute('app/api/publish/[slug]/route.ts')
  const res = await slugRoute.DELETE({ headers: new Headers() }, { params: Promise.resolve({ slug: 'slug-u' }) })
  assert.equal(res.status, 200)
  assert.equal(res.body.snapshotDeleted, true)
  assert.ok(w.deckMap.get('pub-u').revokedAt)
  assert.deepEqual(w.deckMap.get('pub-u').staleSnapshotIds, [])
  assert.equal(w.snapshots.has('snap-u'), false)
  assert.equal(w.snapshots.has('snap-old'), false)
  assert.equal(w.afterQueue.length, 1)
  await w.afterQueue[0]()
  assert.equal(w.corpora.has('pub-u'), false)
  assert.equal(w.authors.has('author-u'), true)
})

// ===========================================================================
// 3. delete_live: signed Director close -> closing -> revoke -> reap -> Q&A -> deleted -> all 404s
// ===========================================================================
await check('3. delete_live: signed Director check, status closing before revoke, snapshot & Q&A 404, old link & download 404, preserves author & sibling', async () => {
  const directorCalls = []
  const w = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [
      { id: 'sess-live', userId: OWNER_A, title: 'Live Published', status: 'active', currentStage: 6, finalPresentationId: 'author-live', finalPresentationUrl: `${LAYOUT_URL}/p/author-live` },
      { id: 'sess-sibling', userId: OWNER_A, title: 'Sibling', status: 'active', currentStage: 6, finalPresentationId: 'author-sib' },
    ],
    decks: [
      { id: 'pub-live', slug: 'slug-live', userId: OWNER_A, sessionId: 'sess-live', sourcePresentationId: 'author-live', snapshotPresentationId: 'snap-live', title: 'Live Published', slideCount: 3, visibility: 'public', allowPdf: true, allowPptx: true, version: 2, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 2 },
      { id: 'pub-sib', slug: 'slug-sib', userId: OWNER_A, sessionId: 'sess-sibling', sourcePresentationId: 'author-sib', snapshotPresentationId: 'snap-sib', title: 'Sibling', slideCount: 2, visibility: 'public', allowPdf: true, allowPptx: true, version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null },
    ],
    layoutSnapshots: {
      'snap-live': { id: 'snap-live', metadata: { source: 'publish_snapshot' }, slides: [{}, {}, {}] },
      'snap-sib': { id: 'snap-sib', metadata: { source: 'publish_snapshot' }, slides: [{}, {}] },
    },
    authorDecks: {
      'author-live': { id: 'author-live', slides: [{}, {}, {}] },
      'author-sib': { id: 'author-sib', slides: [{}, {}] },
    },
    qaCorpora: { 'pub-live': { ready: true } },
    directorHandler: async (url, init) => {
      directorCalls.push({ url, init })
      verifyRestEntitlementHeader(
        init.headers['X-Deckster-Entitlement'],
        WS_SECRET,
        'POST',
        OWNER_A,
        '/api/sessions/sess-live/close',
      )
      assert.deepEqual(JSON.parse(init.body), { user_id: OWNER_A })
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: 'closing', closing: true, already_closing: false }),
        text: async () => '',
      }
    },
  })

  const sessionsIdRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
  const delRes = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-live' }) })
  assert.equal(delRes.status, 200)
  assert.equal(delRes.body.deleted, true)
  assert.equal(delRes.body.session.status, 'deleted')
  assert.equal(directorCalls.length, 1)

  // Verify ordering: status='closing' persisted BEFORE revocation, status='deleted' AFTER cleanup!
  const closingIdx = w.events.findIndex((e) => (e[0] === 'chatSession.update' || e[0] === 'chatSession.updateMany') && e[2] === 'closing')
  const revokeIdx = w.events.findIndex((e) => e[0] === 'publishedDeck.updateMany' && e[2]?.revoked === true)
  const snapDelIdx = w.events.findIndex((e) => e[0] === 'fetch' && e[1] === 'DELETE' && e[2].includes('/snap-live'))
  const qaDelIdx = w.events.findIndex((e) => e[0] === 'fetch' && e[1] === 'DELETE' && e[2].includes('/qa/corpus/pub-live'))
  const deletedIdx = w.events.findIndex((e) => (e[0] === 'chatSession.update' || e[0] === 'chatSession.updateMany') && e[2] === 'deleted')
  assert.ok(closingIdx >= 0 && revokeIdx > closingIdx, 'must mark closing BEFORE revoking')
  assert.ok(snapDelIdx > revokeIdx, 'must reap snapshot AFTER parking in revoke CAS')
  assert.ok(qaDelIdx > revokeIdx, 'must tear down Q&A corpus before deleted')
  assert.ok(deletedIdx > snapDelIdx && deletedIdx > qaDelIdx, 'must mark deleted ONLY AFTER cleanup succeeds')

  // Verify ALL FOUR 404 surfaces:
  // 1) Direct snapshot -> 404
  const directSnap = await w.fetchImpl(`${LAYOUT_URL}/api/presentations/snap-live`, { method: 'GET' })
  assert.equal(directSnap.status, 404, 'direct snapshot must be 404')
  // 2) Old public link -> 404 (notFound())
  const publicPage = w.loadRoute('app/p/[slug]/page.tsx', {
    'react/jsx-runtime': { jsx: (t, p) => ({ t, p }), jsxs: (t, p) => ({ t, p }) },
    '@/components/published-viewer': { PublishedViewer: 'PublishedViewer' },
    '@/components/publish-passcode-gate': { PublishPasscodeGate: 'PublishPasscodeGate' },
    '@/lib/publish/qa-serialize': { serializeFaqForViewer: (r) => r },
  })
  await assert.rejects(
    () => publicPage.default({ params: Promise.resolve({ slug: 'slug-live' }) }),
    (err) => err?.status === 404,
    'old public link /p/[slug] must 404',
  )
  // 3) Download (pdf & pptx) -> 404
  const downloadRoute = w.loadRoute('app/api/publish/[slug]/download/[format]/route.ts', {
    '@/lib/export-view-only': { withExportViewOnly: (p) => p },
    '@/lib/downloads-access-token': { mintSupabaseAccessToken: () => null },
  })
  for (const format of ['pdf', 'pptx']) {
    const dl = await downloadRoute.GET({ headers: new Headers() }, { params: Promise.resolve({ slug: 'slug-live', format }) })
    assert.equal(dl.status, 404, `download ${format} must 404`)
  }
  // 4) Q&A -> 404 (corpus deleted AND /ask returns 404)
  assert.equal(w.corpora.has('pub-live'), false, 'Q&A corpus must be torn down')
  const askRoute = w.loadRoute('app/api/publish/[slug]/ask/route.ts', {
    '@prisma/client': { Prisma: { TransactionIsolationLevel: { Serializable: 'Serializable' } } },
    '@/lib/quota/quota': { getQuotaStatus: async () => ({}), fitsWithinCaps: () => true },
    '@/lib/pricing/tokens': { tokensToUsdCents: () => 0 },
    '@/lib/wallet': { debitWallet: async () => {}, recordPlanUsage: async () => {}, InsufficientFundsError: class extends Error {} },
  })
  const askRes = await askRoute.POST(
    { headers: new Headers(), json: async () => ({ question: 'What is on slide 1?' }) },
    { params: Promise.resolve({ slug: 'slug-live' }) },
  )
  assert.equal(askRes.status, 404, 'Q&A /ask must 404')

  // Author slide data & sibling session completely untouched!
  assert.equal(w.authors.has('author-live'), true, 'author deck must be preserved')
  assert.equal(w.sessionMap.get('sess-sibling').status, 'active')
  assert.equal(w.deckMap.get('pub-sib').revokedAt, null)
  assert.equal(w.snapshots.has('snap-sib'), true)
})

// ===========================================================================
// 4. delete_running (409) & failed lookup (503) leave deck & link intact
// ===========================================================================
await check('4. delete_running (409) and failed lookup (503) leave session active, link live, and card intact', async () => {
  for (const [label, directorStatus, directorBody, expectedStatus] of [
    ['delete_running 409', 409, { error: 'busy', code: 'SESSION_BUILD_ACTIVE', busy: true, build_id: 'b-active-1', phase: 'building' }, 409],
    ['failed lookup 503', 503, { error: 'unknown' }, 503],
    ['unpaired receiver 404 -> fail closed 503', 404, { detail: 'Not Found' }, 503],
  ]) {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [{ id: 'sess-run', userId: OWNER_A, title: 'Running', status: 'active', currentStage: 5, finalPresentationId: 'author-run' }],
      decks: [{ id: 'pub-run', slug: 'slug-run', userId: OWNER_A, sessionId: 'sess-run', sourcePresentationId: 'author-run', snapshotPresentationId: 'snap-run', title: 'Running', slideCount: 2, visibility: 'public', version: 0, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-run': { id: 'snap-run', slides: [{}, {}] } },
      authorDecks: { 'author-run': { id: 'author-run', slides: [{}, {}] } },
      directorHandler: async () => ({
        ok: false,
        status: directorStatus,
        json: async () => directorBody,
        text: async () => JSON.stringify(directorBody),
      }),
    })
    const sessionsIdRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-run' }) })
    assert.equal(res.status, expectedStatus, `${label}: expected ${expectedStatus}`)
    if (expectedStatus === 409) {
      assert.equal(res.body.code, 'ACTIVE_BUILD')
      assert.equal(res.body.buildId, 'b-active-1')
    }
    assert.equal(w.sessionMap.get('sess-run').status, 'active', `${label}: must stay active`)
    assert.equal(w.deckMap.get('pub-run').revokedAt, null, `${label}: link must stay live`)
    assert.equal(w.snapshots.has('snap-run'), true, `${label}: snapshot must stay live`)
  }
})

// ===========================================================================
// 5. delete_race: concurrent POST /api/publish vs DELETE /api/sessions/[id] under SAME row lock
// ===========================================================================
await check('5. delete_race: stale publish commit rejected & orphan snapshot reaped; new publish & PATCH refused while closing/deleted', async () => {
  // Race A: POST /api/publish snapshots while active; DELETE marks closing BEFORE publish commits -> publish MUST reject with 409 and reap orphan snapshot!
  let releasePublishAfterSnapshot
  const publishPaused = new Promise((r) => {
    releasePublishAfterSnapshot = r
  })
  let notifySnapshotTaken
  const snapshotTaken = new Promise((r) => {
    notifySnapshotTaken = r
  })

  const w = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [{ id: 'sess-race', userId: OWNER_A, title: 'Race Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-race' }],
    authorDecks: { 'author-race': { id: 'author-race', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
  })
  const origFetch = w.fetchImpl
  const racingFetch = async (url, init = {}) => {
    const res = await origFetch(url, init)
    if (String(url).endsWith('/snapshot') && (init.method || '').toUpperCase() === 'POST') {
      notifySnapshotTaken()
      await publishPaused
    }
    return res
  }
  const publishRoute = loadModule('app/api/publish/route.ts', {
    env: w.fullEnv,
    deps: {
      'next/server': { NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) }, after: (fn) => w.afterQueue.push(fn) },
      'next-auth': { getServerSession: async () => ({ user: { id: OWNER_A, email: OWNER_EMAIL } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': { requireApprovedUser: async () => null, passcodeLengthPlausible: () => true },
      '@/lib/prisma': { prisma: w.prisma },
      '@/lib/publish/slug': { generateSlug: () => 'slug-race-1' },
      '@/lib/studio-p2-publish': {
      linkOriginOf: () => 'https://studio.example.test',
      publicBaseUrl: () => 'https://studio.example.test',
      STUDIO_P2_PUBLISH_ORIGIN_ENABLED: false,
    },
      '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async (_p, a) => a.legacyPresentationId },
      '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_URL, getResearcherBaseUrl: () => RESEARCHER_URL },
    },
    globals: { fetch: racingFetch },
  })
  const sessionsIdRoute = w.loadRoute('app/api/sessions/[id]/route.ts')

  const publishPromise = publishRoute.POST({
    headers: new Headers(),
    json: async () => ({ sessionId: 'sess-race', visibility: 'public' }),
  })
  await snapshotTaken
  // DELETE runs to completion while publish is mid-flight!
  const delRes = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-race' }) })
  assert.equal(delRes.status, 200)
  assert.equal(w.sessionMap.get('sess-race').status, 'deleted')

  // Resume stale publish commit -> MUST be refused with 409 under the same row lock, commit revoked parked row BEFORE Layout DELETE, reap orphan snapshot, and clear its ID!
  releasePublishAfterSnapshot()
  const pubRes = await publishPromise
  assert.equal(pubRes.status, 409, 'stale publish commit must be rejected with 409')
  assert.equal(pubRes.body.deck, undefined, 'stale publish must NOT hand out a link')
  assert.equal(w.deckMap.size, 1, 'stale publish commits revoked parked PublishedDeck before external removal')
  const parkedRaceDeck = w.deckMap.values().next().value
  assert.ok(parkedRaceDeck.revokedAt, 'parked row must be revoked immediately')
  assert.equal(parkedRaceDeck.visibility, 'unlisted')
  assert.equal(parkedRaceDeck.passcodeHash, null)
  assert.equal(parkedRaceDeck.allowPdf, false)
  assert.equal(parkedRaceDeck.allowPptx, false)
  assert.equal(parkedRaceDeck.qaEnabled, false)
  assert.equal(parkedRaceDeck.qaAutoAnswer, false)
  assert.equal(parkedRaceDeck.qaCorpusStatus, 'none')
  assert.equal(parkedRaceDeck.qaCorpusVersion, null)
  assert.deepEqual(parkedRaceDeck.staleSnapshotIds, [], 'confirmed Layout removal clears parked ID')
  assert.equal(w.sessionMap.get('sess-race').status, 'deleted', 'confirmed removal leaves deleted session deleted')
  assert.equal(w.snapshots.size, 0, 'orphan snapshot from lost publish race must be reaped (404)')
  // Confirm BOTH routes used the SAME fe_chat_sessions FOR UPDATE row lock!
  assert.ok(w.events.filter((e) => e[0] === 'rowLock.acquire' && e[1] === 'sess-race').length >= 2)

  // New publish while closing or deleted -> rejected 409 BEFORE touching Layout!
  const w2 = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [{ id: 'sess-closing', userId: OWNER_A, title: 'Closing', status: 'closing', currentStage: 6, finalPresentationId: 'author-c' }],
    decks: [{ id: 'pub-c', slug: 'slug-c', userId: OWNER_A, sessionId: 'sess-closing', sourcePresentationId: 'author-c', snapshotPresentationId: 'snap-c', title: 'Closing', slideCount: 2, visibility: 'public', version: 1, revokedAt: new Date(), staleSnapshotIds: ['snap-c'], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
    authorDecks: { 'author-c': { id: 'author-c', slides: [{}, {}] } },
  })
  const pub2 = w2.loadRoute('app/api/publish/route.ts')
  const rPubClosing = await pub2.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-closing', visibility: 'public' }) })
  assert.equal(rPubClosing.status, 409)
  assert.equal(w2.events.filter((e) => e[0] === 'fetch').length, 0, 'new publish while closing must not call Layout')

  // PATCH /api/publish/[slug] mutation while closing -> rejected 409 (while retryCleanup stays allowed)
  const slug2 = w2.loadRoute('app/api/publish/[slug]/route.ts')
  const rPatchPub = await slug2.PATCH(
    { headers: new Headers(), json: async () => ({ visibility: 'unlisted' }) },
    { params: Promise.resolve({ slug: 'slug-c' }) },
  )
  assert.equal(rPatchPub.status, 409)

  // PATCH /api/sessions/[id] while closing or deleted -> rejected 409!
  const sid2 = w2.loadRoute('app/api/sessions/[id]/route.ts')
  const rPatchSess = await sid2.PATCH(
    { headers: new Headers(), json: async () => ({ title: 'Resurrected', status: 'active' }) },
    { params: Promise.resolve({ id: 'sess-closing' }) },
  )
  assert.equal(rPatchSess.status, 409)
  assert.equal(w2.sessionMap.get('sess-closing').status, 'closing')
})

// ===========================================================================
// 6. retry_cleanup: failed snapshot/Q&A cleanup stays closing in owner list (no access!), retry finishes -> deleted
// ===========================================================================
await check('6. retry_cleanup: failed cleanup stays closing in owner list without restoring access, retry completes and marks deleted', async () => {
  const layoutFail = new Set(['snap-retry'])
  const qaFail = new Set(['pub-retry'])
  const w = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [
      { id: 'sess-retry', userId: OWNER_A, title: 'Retry Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-r', finalPresentationUrl: `${LAYOUT_URL}/p/author-r`, strawmanPreviewUrl: `${LAYOUT_URL}/p/straw-r`, messages: [{ id: 'm1', userText: 'secret prompt' }] },
    ],
    decks: [
      { id: 'pub-retry', slug: 'slug-retry', userId: OWNER_A, sessionId: 'sess-retry', sourcePresentationId: 'author-r', snapshotPresentationId: 'snap-retry', title: 'Retry Deck', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 1 },
    ],
    layoutSnapshots: { 'snap-retry': { id: 'snap-retry', slides: [{}, {}] } },
    authorDecks: { 'author-r': { id: 'author-r', slides: [{}, {}] } },
    qaCorpora: { 'pub-retry': { ready: true } },
    layoutDeleteFailIds: layoutFail,
    qaDeleteFailIds: qaFail,
  })
  const sessionsIdRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
  const sessionsListRoute = w.loadRoute('app/api/sessions/route.ts')

  // Attempt 1: Layout snapshot delete fails -> status stays 'closing', deck IS revoked, returns 503 CLEANUP_INCOMPLETE
  const res1 = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-retry' }) })
  assert.equal(res1.status, 503)
  assert.equal(res1.body.code, 'CLEANUP_INCOMPLETE')
  assert.equal(res1.body.status, 'closing')
  assert.equal(w.sessionMap.get('sess-retry').status, 'closing', 'must NOT mark deleted before snapshot 404')
  assert.ok(w.deckMap.get('pub-retry').revokedAt, 'public link must already be revoked')
  assert.deepEqual(w.deckMap.get('pub-retry').staleSnapshotIds, ['snap-retry'])

  // Owner list GET /api/sessions includes closing row WITHOUT restoring access!
  const listRes = await sessionsListRoute.GET({ url: 'https://studio.example.test/api/sessions?status=active' })
  assert.equal(listRes.status, 200)
  assert.equal(listRes.body.sessions.length, 1)
  assert.equal(listRes.body.sessions[0].id, 'sess-retry')
  assert.equal(listRes.body.sessions[0].status, 'closing')
  assert.equal(listRes.body.sessions[0].finalPresentationUrl, null, 'closing list item must not restore viewer URL')
  assert.equal(listRes.body.sessions[0].strawmanPreviewUrl, null, 'closing list item must not restore preview URL')

  // Direct access to closing session is refused (GET -> 410, POST /api/sessions re-adopt -> 409)
  const getRes = await sessionsIdRoute.GET({}, { params: Promise.resolve({ id: 'sess-retry' }) })
  assert.equal(getRes.status, 410)
  const adoptRes = await sessionsListRoute.POST({ json: async () => ({ sessionId: 'sess-retry' }) })
  assert.equal(adoptRes.status, 409)

  // Attempt 2: Layout succeeds now, but Q&A teardown still fails -> STILL closing!
  layoutFail.clear()
  const res2 = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-retry' }) })
  assert.equal(res2.status, 503)
  assert.equal(res2.body.code, 'CLEANUP_INCOMPLETE')
  assert.equal(res2.body.qaTornDown, false)
  assert.equal(res2.body.error, "We couldn't remove the saved questions yet. Try again.")
  assert.equal(w.snapshots.has('snap-retry'), false, 'snapshot is now 404')
  assert.deepEqual(w.deckMap.get('pub-retry').staleSnapshotIds, [])
  assert.equal(w.deckMap.get('pub-retry').qaCorpusStatus, 'consent_ready', 'pending corpus evidence must be retained until teardown succeeds')
  assert.equal(w.deckMap.get('pub-retry').qaCorpusVersion, 1)
  assert.equal(w.sessionMap.get('sess-retry').status, 'closing', 'must NOT mark deleted until Q&A teardown succeeds')

  // Attempt 3: Q&A teardown succeeds -> NOW marks deleted!
  qaFail.clear()
  const res3 = await sessionsIdRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-retry' }) })
  assert.equal(res3.status, 200)
  assert.equal(res3.body.deleted, true)
  assert.equal(w.sessionMap.get('sess-retry').status, 'deleted')
  assert.equal(w.corpora.has('pub-retry'), false)
})

// ===========================================================================
// 7. UI Unified Flow: Dashboard, Sidebar single, AND Sidebar bulk deletion + Stop from another tab
// ===========================================================================
await check('7. UI unified confirmation, live-build Open deck + Stop, Stop from another tab, card disappears ONLY after terminal + 404s', async () => {
  // Test stopActiveBuildAndAwaitTerminal + closeSession in hooks/use-chat-sessions.ts
  const sentHttp = []
  const wsInstances = []
  let deleteAttempt = 0
  class FakeWebSocket {
    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      this.readyState = 1
      this.sent = []
      this.closed = false
      this.listeners = new Map()
      wsInstances.push(this)
      queueMicrotask(() => {
        this._emit('open', {})
        this._emit('message', {
          data: JSON.stringify({
            type: 'build_control_capability',
            payload: { control_token: 'cap-tab2-058' },
          }),
        })
        this._emit('message', {
          data: JSON.stringify({
            type: 'sync_response',
            payload: { build_state: { build_id: 'b-tab1-live', phase: 'building' } },
          }),
        })
      })
    }
    addEventListener(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, [])
      this.listeners.get(ev).push(fn)
    }
    removeEventListener(ev, fn) {
      const arr = this.listeners.get(ev) || []
      this.listeners.set(ev, arr.filter((f) => f !== fn))
    }
    _emit(ev, payload) {
      for (const fn of this.listeners.get(ev) || []) fn(payload)
    }
    send(msg) {
      this.sent.push(JSON.parse(msg))
    }
    close() {
      this.closed = true
    }
  }
  FakeWebSocket.OPEN = 1

  const fetchMock = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    if (u.startsWith('/api/director/ws-token')) {
      return { ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: 'signed-ws-tok-058' }), text: async () => '' }
    }
    if (u.endsWith('/api/v1/build-control') && method === 'POST') {
      const payload = JSON.parse(init.body)
      sentHttp.push(payload)
      // Simulate Director emitting terminal stopped frame on the authenticated socket!
      const ws = wsInstances[wsInstances.length - 1]
      queueMicrotask(() => {
        ws._emit('message', {
          data: JSON.stringify({
            type: 'build_phase',
            payload: {
              build_id: payload.build_id,
              phase: 'stopped',
              control_request_id: payload.request_id,
              settled: true,
            },
          }),
        })
      })
      return { ok: true, status: 200, json: async () => ({ status: 'ok', state: 'stopped', canResume: false }), text: async () => '' }
    }
    if (u === '/api/sessions/sess-ui-1' && method === 'DELETE') {
      deleteAttempt += 1
      if (deleteAttempt === 1) {
        return {
          ok: false,
          status: 409,
          statusText: 'Conflict',
          json: async () => ({ error: 'Stop any active build first.', code: 'ACTIVE_BUILD', busy: true, buildId: 'b-tab1-live', phase: 'building' }),
          text: async () => '',
        }
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ deleted: true, session: { id: 'sess-ui-1', status: 'deleted' }, snapshotDeleted: true, qaTornDown: true }),
        text: async () => '',
      }
    }
    throw new Error(`Unexpected UI fetch ${method} ${u}`)
  }

  const hookMod = loadModule('hooks/use-chat-sessions.ts', {
    env: { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true', NEXT_PUBLIC_WS_URL: DIRECTOR_WS },
    deps: {
      react: { useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useCallback: (fn) => fn },
      '@/lib/studio-session-hygiene': { sessionLoadKindForStatus: () => 'error' },
      '@/lib/studio-blank-start-new-session': {
        STUDIO_BLANK_START_NEW_SESSION_ENABLED: false,
        browserBlankStartStorage: () => null,
        forgetBlankStartEverywhere: () => {},
      },
    },
    globals: { fetch: fetchMock, WebSocket: FakeWebSocket },
  })
  const hook = hookMod.useChatSessions()

  // First close attempt hits 409 active build
  const first = await hook.closeSession('sess-ui-1')
  assert.equal(first.kind, 'active_build')
  assert.equal(first.buildId, 'b-tab1-live')

  // User clicks Stop from another tab -> authenticated ws-token + subprotocol + build-control stop + terminal ack + delete!
  const stoppedAndClosed = await hook.stopAndCloseSession('sess-ui-1', { buildId: 'b-tab1-live', userId: OWNER_A })
  assert.equal(stoppedAndClosed.kind, 'deleted')
  assert.equal(wsInstances.length, 1)
  assert.deepEqual(plain(wsInstances[0].protocols), ['deckster.v1', 'deckster-auth.signed-ws-tok-058'])
  assert.equal(sentHttp.length, 1)
  assert.equal(sentHttp[0].action, 'stop')
  assert.equal(sentHttp[0].control_token, 'cap-tab2-058')
  assert.equal(sentHttp[0].build_id, 'b-tab1-live')
  assert.equal(wsInstances[0].closed, true)

  // Verify Dashboard, Sidebar single delete, AND Sidebar bulk delete ALL render CONFIRM_COPY and Open deck + Stop!
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) => (Array.isArray(v) ? v.flatMap(nodes) : !v || typeof v !== 'object' ? [] : [v, ...nodes(v.props?.children)])
  const textOf = (v) => (Array.isArray(v) ? v.map(textOf).join('') : v === null || v === undefined || typeof v === 'boolean' ? '' : typeof v === 'object' ? textOf(v.props?.children) : String(v))

  // --- Sidebar test (single AND bulk) ---
  const sidebarSrc = read('components/chat-history-sidebar.tsx')
  const sidebarStateNames = [...sidebarSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
  const sbState = {}
  let sbCursor = 0
  const sbCloseQueue = [
    { kind: 'active_build', buildId: 'b-sb-1', phase: 'building', message: 'Stop any active build first.' },
    { kind: 'deleted', session: { id: 'sb-idle', status: 'deleted' } },
  ]
  const sbStopCalls = []
  const sbMod = loadModule('components/chat-history-sidebar.tsx', {
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
    deps: {
      react: {
        useState(initial) {
          const name = sidebarStateNames[sbCursor++]
          if (!(name in sbState)) sbState[name] = typeof initial === 'function' ? initial() : initial
          return [sbState[name], (v) => { sbState[name] = typeof v === 'function' ? v(sbState[name]) : v }]
        },
        useEffect() {},
      },
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'lucide-react': Object.fromEntries(['X', 'Plus', 'Search', 'CheckSquare', 'Trash2', 'Check', 'Loader2', 'MessageSquare'].map((n) => [n, n])),
      '@/hooks/use-chat-sessions': {
        CLOSE_DECK_CONFIRM_COPY: CONFIRM_COPY,
        getCloseDeckConfirmContent: hookMod.getCloseDeckConfirmContent,
        isCloseDeckUiEnabled: () => true,
        useChatSessions: () => ({
          loading: false,
          loadSessions: async () => null,
          deleteSession: async () => false,
          closeSession: async () => sbCloseQueue.shift(),
          stopAndCloseSession: async (id, opts) => {
            sbStopCalls.push({ id, opts })
            return { kind: 'deleted', session: { id, status: 'deleted' } }
          },
        }),
      },
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A } }) },
      '@/hooks/use-toast': { useToast: () => ({ toast() {} }) },
      '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
      './session-list-item': { SessionListItem: 'SessionListItem' },
      './ui/button': { Button: 'Button' },
      './ui/input': { Input: 'Input' },
      './ui/checkbox': { Checkbox: 'Checkbox' },
      './delete-confirm-modal': { DeleteConfirmModal: 'DeleteConfirmModal' },
      '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
      './ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogCancel', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, n])),
      './studio-session-history.css': {},
    },
    globals: { sessionStorage: { removeItem() {} } },
  })
  const sbProps = { isOpen: true, currentSessionId: 'other', onClose() {}, onSessionSelect() {}, onNewChat() {} }
  const renderSb = (overrides) => {
    if (overrides) Object.assign(sbState, overrides)
    sbCursor = 0
    return sbMod.ChatHistorySidebar(sbProps)
  }
  const sbSessions = [
    { id: 'sb-run', title: 'Running Deck', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 5, status: 'active', isFavorite: false, messages: [] },
    { id: 'sb-idle', title: 'Idle Deck', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'active', isFavorite: false, messages: [] },
    { id: 'sb-closing', title: 'Closing Deck', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'closing', isFavorite: false, messages: [] },
  ]
  // Bulk delete (2 selected) opens unified confirmation with EXACT plural CA2-2569 §A copy
  let sbTree = renderSb({ sessions: sbSessions, totalSessionCount: 3, isSelectionMode: true, selectedIds: new Set(['sb-run', 'sb-idle']) })
  nodes(sbTree).find((n) => n.type === 'Button' && textOf(n).includes('Delete Selected')).props.onClick()
  sbTree = renderSb()
  assert.ok(textOf(sbTree).includes('Delete 2 decks?'), 'Sidebar bulk delete must display count-based plural title')
  assert.ok(textOf(sbTree).includes(CONFIRM_THREE.description), 'Sidebar bulk delete must display exact CA2-2569 §A plural description')
  const sbConfirmBtn = nodes(sbTree).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true')
  assert.ok(sbConfirmBtn, 'Sidebar unified confirm button must exist')
  assert.equal(textOf(sbConfirmBtn), 'Delete decks', 'Sidebar bulk confirm button must say Delete decks')
  await sbConfirmBtn.props.onClick({ preventDefault() {} })
  sbTree = renderSb()
  // sb-idle disappeared (terminal + deleted); sb-run STAYED with Open deck and Stop!
  assert.deepEqual(plain(sbState.sessions.map((s) => s.id)), ['sb-run', 'sb-closing'])
  const liveBar = nodes(sbTree).find((n) => n.props?.['data-studio-session-live-build'] === 'true')
  assert.ok(liveBar, 'Sidebar must show live-build controls on 409')
  assert.ok(textOf(liveBar).includes('Open deck'))
  assert.ok(textOf(liveBar).includes('Stop'))
  // Clicking Stop completes stopAndCloseSession -> THEN card disappears!
  const sbStopBtn = nodes(sbTree).find((n) => n.props?.['data-studio-session-stop'] === 'true')
  await sbStopBtn.props.onClick({ stopPropagation() {} })
  sbTree = renderSb()
  assert.equal(sbStopCalls.length, 1)
  assert.deepEqual(plain(sbState.sessions.map((s) => s.id)), ['sb-closing'], 'Card disappears ONLY after terminal Stop + delete')

  // Verify Dashboard & Sidebar source use shared getCloseDeckConfirmContent & CA2-2569 §A fallback copy when ON and preserve OFF text when OFF
  const dashSrc = read('app/(app)/dashboard/page.tsx')
  assert.ok(dashSrc.includes('getCloseDeckConfirmContent'), 'Dashboard must use getCloseDeckConfirmContent')
  assert.ok(sidebarSrc.includes('getCloseDeckConfirmContent'), 'Sidebar must use getCloseDeckConfirmContent')
  assert.ok(dashSrc.includes(CONFIRM_ONE.description), 'Dashboard fallback copy must match CHIEF CA2-2569 §A description')
  assert.ok(sidebarSrc.includes(CONFIRM_ONE.description), 'Sidebar singular fallback copy must match CHIEF CA2-2569 §A description')
  assert.ok(sidebarSrc.includes(CONFIRM_THREE.description), 'Sidebar plural fallback copy must match CHIEF CA2-2569 §A description')
  assert.equal(dashSrc.includes(WITHDRAWN_CONFIRM_COPY), false, 'Dashboard must not keep withdrawn CA2-2566 §C copy')
  assert.equal(sidebarSrc.includes(WITHDRAWN_CONFIRM_COPY), false, 'Sidebar must not keep withdrawn CA2-2566 §C copy')
  assert.ok(
    dashSrc.includes('This removes the session and its presentation from your Decks library and session history.'),
    'Dashboard OFF copy must remain preserved when NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED is OFF',
  )
  assert.ok(dashSrc.includes('data-studio-deck-live-build'), 'Dashboard must render live-build card bar')
  assert.ok(dashSrc.includes('Open deck'), 'Dashboard must offer Open deck on live build')
  assert.ok(dashSrc.includes('data-studio-deck-stop'), 'Dashboard must offer Stop button on live build')

  // Verify Sidebar with NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED OFF never renders 058 CA2-2569 §A copy
  const sbOffState = {}
  let sbOffCursor = 0
  const sbOffMod = loadModule('components/chat-history-sidebar.tsx', {
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'false' },
    deps: {
      react: {
        useState(initial) {
          const name = sidebarStateNames[sbOffCursor++]
          if (!(name in sbOffState)) sbOffState[name] = typeof initial === 'function' ? initial() : initial
          return [sbOffState[name], (v) => { sbOffState[name] = typeof v === 'function' ? v(sbOffState[name]) : v }]
        },
        useEffect() {},
      },
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'lucide-react': Object.fromEntries(['X', 'Plus', 'Search', 'CheckSquare', 'Trash2', 'Check', 'Loader2', 'MessageSquare'].map((n) => [n, n])),
      '@/hooks/use-chat-sessions': {
        CLOSE_DECK_CONFIRM_COPY: CONFIRM_COPY,
        getCloseDeckConfirmContent: hookMod.getCloseDeckConfirmContent,
        isCloseDeckUiEnabled: () => false,
        useChatSessions: () => ({
          loading: false,
          loadSessions: async () => null,
          deleteSession: async () => true,
          closeSession: async () => { throw new Error('closeSession must not run OFF') },
          stopAndCloseSession: async () => { throw new Error('stopAndCloseSession must not run OFF') },
        }),
      },
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A } }) },
      '@/hooks/use-toast': { useToast: () => ({ toast() {} }) },
      '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
      './session-list-item': { SessionListItem: 'SessionListItem' },
      './ui/button': { Button: 'Button' },
      './ui/input': { Input: 'Input' },
      './ui/checkbox': { Checkbox: 'Checkbox' },
      './delete-confirm-modal': { DeleteConfirmModal: 'DeleteConfirmModal' },
      '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
      './ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogCancel', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, n])),
      './studio-session-history.css': {},
    },
    globals: { sessionStorage: { removeItem() {} } },
  })
  sbOffCursor = 0
  Object.assign(sbOffState, { sessions: sbSessions, totalSessionCount: 3, isSelectionMode: true, selectedIds: new Set(['sb-idle']), showBulkDeleteModal: true })
  const sbOffTree = sbOffMod.ChatHistorySidebar(sbProps)
  assert.equal(textOf(sbOffTree).includes(CONFIRM_ONE.description), false, 'Sidebar OFF must NOT show 058 singular description')
  assert.equal(textOf(sbOffTree).includes(CONFIRM_THREE.description), false, 'Sidebar OFF must NOT show 058 plural description')
  assert.ok(nodes(sbOffTree).some((n) => n.type === 'DeleteConfirmModal'), 'Sidebar OFF keeps original DeleteConfirmModal')
})

// ===========================================================================
// 8. Way back: turning switches OFF preserves revoked state and pending cleanup
// ===========================================================================
await check('8. Way back: with switches OFF, already-revoked deck & pending staleSnapshotIds stay enforced and retryable', async () => {
  const w = makeServerWorld({
    env: {}, // STUDIO_CLOSE_DECK_ENABLED OFF
    sessions: [{ id: 'sess-wb', userId: OWNER_A, title: 'WayBack', status: 'closing', currentStage: 6, finalPresentationId: 'author-wb' }],
    decks: [{ id: 'pub-wb', slug: 'slug-wb', userId: OWNER_A, sessionId: 'sess-wb', sourcePresentationId: 'author-wb', snapshotPresentationId: 'snap-wb', title: 'WayBack', slideCount: 2, visibility: 'public', version: 2, revokedAt: new Date(), staleSnapshotIds: ['snap-wb'], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
    layoutSnapshots: { 'snap-wb': { id: 'snap-wb', slides: [{}, {}] } },
  })
  // Download stays 404 for revoked deck even with 058 switch OFF
  const downloadRoute = w.loadRoute('app/api/publish/[slug]/download/[format]/route.ts', {
    '@/lib/export-view-only': { withExportViewOnly: (p) => p },
    '@/lib/downloads-access-token': { mintSupabaseAccessToken: () => null },
  })
  const dl = await downloadRoute.GET({ headers: new Headers() }, { params: Promise.resolve({ slug: 'slug-wb', format: 'pdf' }) })
  assert.equal(dl.status, 404)

  // Pending cleanup stays retryable via 052 PATCH retryCleanup even with 058 OFF!
  const slugRoute = w.loadRoute('app/api/publish/[slug]/route.ts')
  const retry = await slugRoute.PATCH(
    { headers: new Headers(), json: async () => ({ retryCleanup: true }) },
    { params: Promise.resolve({ slug: 'slug-wb' }) },
  )
  assert.equal(retry.status, 200)
  assert.equal(retry.body.snapshotDeleted, true)
  assert.equal(w.snapshots.has('snap-wb'), false)
})

// ===========================================================================
// 9. delete_race ordering 2 + Piece 047 stale-session 401 + Sidebar single delete + Dashboard runtime
// ===========================================================================
await check('9. delete_race ordering 2 (publish wins first -> delete revokes & reaps), stale session 401 before signing, Sidebar single delete & Dashboard runtime', async () => {
  // 9a. Race ordering 2: publish acquires row lock first & commits snapshot; delete acquires lock next, marks closing, revokes & reaps that newly-committed snapshot!
  const wRace2 = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [{ id: 'sess-race2', userId: OWNER_A, title: 'Race 2', status: 'active', currentStage: 6, finalPresentationId: 'author-r2' }],
    authorDecks: { 'author-r2': { id: 'author-r2', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
  })
  const pubRoute2 = wRace2.loadRoute('app/api/publish/route.ts')
  const sidRoute2 = wRace2.loadRoute('app/api/sessions/[id]/route.ts')
  const pRes = await pubRoute2.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-race2', visibility: 'public' }) })
  assert.equal(pRes.status, 200)
  const committedSnapId = pRes.body.deck.snapshotPresentationId
  assert.equal(wRace2.snapshots.has(committedSnapId), true)
  const dRes = await sidRoute2.DELETE({}, { params: Promise.resolve({ id: 'sess-race2' }) })
  assert.equal(dRes.status, 200)
  assert.equal(dRes.body.deleted, true)
  assert.equal(wRace2.sessionMap.get('sess-race2').status, 'deleted')
  assert.equal(wRace2.snapshots.has(committedSnapId), false, 'newly-committed snapshot MUST be reaped (404)')
  assert.ok(wRace2.deckMap.values().next().value.revokedAt, 'newly-committed PublishedDeck MUST be revoked')
  assert.equal(wRace2.authors.has('author-r2'), true, 'author deck preserved')

  // 9b. Piece 047 stale-session check: NextAuth session.user.id !== DB user.id returns 401 BEFORE minting Director REST entitlement or calling Director!
  const wStale = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [{ id: 'sess-stale', userId: OWNER_A, title: 'Stale', status: 'active', currentStage: 6 }],
  })
  const sidStale = wStale.loadRoute('app/api/sessions/[id]/route.ts', {
    'next-auth': { getServerSession: async () => ({ user: { id: 'stale-old-id', email: OWNER_EMAIL } }) },
  })
  const staleRes = await sidStale.DELETE({}, { params: Promise.resolve({ id: 'sess-stale' }) })
  assert.equal(staleRes.status, 401)
  assert.equal(wStale.events.filter((e) => e[0] === 'fetch').length, 0, 'stale session must not call Director')

  // 9c. Sidebar SINGLE-ROW delete routes through unified confirm dialog with exact CONFIRM_COPY!
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) => (Array.isArray(v) ? v.flatMap(nodes) : !v || typeof v !== 'object' ? [] : [v, ...nodes(v.props?.children)])
  const textOf = (v) => (Array.isArray(v) ? v.map(textOf).join('') : v === null || v === undefined || typeof v === 'boolean' ? '' : typeof v === 'object' ? textOf(v.props?.children) : String(v))
  const sbSrc = read('components/chat-history-sidebar.tsx')
  const sbNames = [...sbSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
  const sState = {}
  let sCur = 0
  const closedIds = []
  const sbSingleMod = loadModule('components/chat-history-sidebar.tsx', {
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
    deps: {
      react: {
        useState(initial) {
          const name = sbNames[sCur++]
          if (!(name in sState)) sState[name] = typeof initial === 'function' ? initial() : initial
          return [sState[name], (v) => { sState[name] = typeof v === 'function' ? v(sState[name]) : v }]
        },
        useEffect() {},
      },
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'lucide-react': Object.fromEntries(['X', 'Plus', 'Search', 'CheckSquare', 'Trash2', 'Check', 'Loader2', 'MessageSquare'].map((n) => [n, n])),
      '@/hooks/use-chat-sessions': {
        CLOSE_DECK_CONFIRM_COPY: CONFIRM_COPY,
        useChatSessions: () => ({
          loading: false,
          loadSessions: async () => null,
          deleteSession: async () => { throw new Error('legacy deleteSession must not be called when 058 UI is ON') },
          closeSession: async (id) => { closedIds.push(id); return { kind: 'deleted', session: { id, status: 'deleted' } } },
          stopAndCloseSession: async () => ({ kind: 'deleted' }),
        }),
      },
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A } }) },
      '@/hooks/use-toast': { useToast: () => ({ toast() {} }) },
      '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
      './session-list-item': { SessionListItem: 'SessionListItem' },
      './ui/button': { Button: 'Button' },
      './ui/input': { Input: 'Input' },
      './ui/checkbox': { Checkbox: 'Checkbox' },
      './delete-confirm-modal': { DeleteConfirmModal: 'DeleteConfirmModal' },
      '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
      './ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, n])),
      './studio-session-history.css': {},
    },
    globals: { sessionStorage: { removeItem() {} } },
  })
  const renderSingle = (ov) => {
    if (ov) Object.assign(sState, ov)
    sCur = 0
    return sbSingleMod.ChatHistorySidebar({ isOpen: true, currentSessionId: 'other', onClose() {}, onSessionSelect() {}, onNewChat() {} })
  }
  let sTree = renderSingle({
    sessions: [{ id: 'sb-one', title: 'Single Row', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'active', isFavorite: false, messages: [] }],
    totalSessionCount: 1,
  })
  const rowItem = nodes(sTree).find((n) => n.type === 'SessionListItem')
  assert.equal(rowItem.props.onDelete, undefined, 'Sidebar single delete must suppress legacy SessionListItem modal when 058 UI is ON')
  const rowTrigger = nodes(sTree).find((n) => n.props?.['data-studio-close-deck-trigger'] === 'true')
  assert.ok(rowTrigger, 'Sidebar single delete must render unified close-deck trigger button')
  rowTrigger.props.onClick({ stopPropagation() {} })
  sTree = renderSingle()
  assert.equal(textOf(nodes(sTree).find((n) => n.type === 'AlertDialogTitle')), CONFIRM_ONE.title)
  assert.equal(
    textOf(nodes(sTree).find((n) => n.props?.['data-studio-close-deck-description'] === 'true')),
    CONFIRM_ONE.description,
  )
  const confirmOne = nodes(sTree).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true')
  assert.equal(textOf(confirmOne), CONFIRM_ONE.action)
  await confirmOne.props.onClick({ preventDefault() {} })
  assert.deepEqual(closedIds, ['sb-one'])
  assert.deepEqual(plain(sState.sessions), [])
})

// ===========================================================================
// 10. Exact-once strip helper recovers ea77bf89 byte-for-byte & is registered
// ===========================================================================
await check('10. studio-058-delete-deck-strip.mjs restores ALL 17 modified files byte-for-byte to ea77bf89, idempotent, drift/dup throw ERR_ASSERTION, registry wired', async () => {
  const {
    CLOSE_DECK_058_BASE_COMMIT,
    CLOSE_DECK_058_FILES,
    CLOSE_DECK_058_PAIRS,
    CLOSE_DECK_058_PRODUCT_FILES,
    CLOSE_DECK_058_SCOPE_FILES,
    stripCloseDeck058,
    stripCloseDeck058Later,
  } = await import('./studio-058-delete-deck-strip.mjs')
  const { LATER_CHANGE_FILES, LATER_STRIPS } = await import('./studio-later-changes.mjs')
  const { strip088SilentPublish } = await import('./studio-088-silent-publish-strip.mjs')
  const { stripUnpublish165Later } = await import('./studio-165-unpublish-strip.mjs')
  const { stripAccountGuards167Later } = await import('./studio-167-account-guards-strip.mjs')

  assert.equal(CLOSE_DECK_058_BASE_COMMIT, BASE_COMMIT)
  assert.equal(stripCloseDeck058Later.stripFirst, true)
  for (const rel of CLOSE_DECK_058_PRODUCT_FILES) {
    assert.ok(CLOSE_DECK_058_SCOPE_FILES.has(rel), `scope includes ${rel}`)
  }
  for (const rel of CLOSE_DECK_058_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `LATER_CHANGE_FILES includes ${rel}`)
  }
  assert.ok(LATER_STRIPS.includes(stripCloseDeck058Later), 'LATER_STRIPS includes stripCloseDeck058Later')

  for (const rel of CLOSE_DECK_058_PRODUCT_FILES) {
    const cur = stripUnpublish165Later(rel, stripAccountGuards167Later(rel, read(rel)))
    const isPub = rel === 'app/api/publish/route.ts' || rel === 'app/api/publish/[slug]/route.ts'
    const base = git('show', `${BASE_COMMIT}:${rel}`)
    const peeled = stripCloseDeck058(rel, cur)
    const expectedAfter058 = isPub ? git('show', `9814f110:${rel}`) : base
    assert.equal(peeled, expectedAfter058, `${rel}: stripCloseDeck058 must recover ${isPub ? '9814f110 (088)' : BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    if (isPub) {
      assert.equal(strip088SilentPublish(rel, peeled), base, `${rel}: strip088SilentPublish(stripCloseDeck058(cur)) recovers ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    }
    assert.equal(stripCloseDeck058Later(rel, cur), expectedAfter058, `${rel}: stripCloseDeck058Later(cur) === expected`)
    assert.equal(stripCloseDeck058Later(rel, expectedAfter058), expectedAfter058, `${rel}: stripCloseDeck058Later(base) is no-op`)
    assert.equal(stripCloseDeck058Later(rel, peeled), peeled, `${rel}: idempotent`)
    assert.throws(() => stripCloseDeck058(rel, peeled), { code: 'ERR_ASSERTION' }, `${rel}: 2nd strict strip throws`)
    assert.equal(stripCloseDeck058(rel, `${cur}\n// sentinel-058\n`), `${expectedAfter058}\n// sentinel-058\n`)
    for (const [after, _before, label] of CLOSE_DECK_058_PAIRS[rel]) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const drifted = cur.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)
      assert.throws(() => stripCloseDeck058(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} drift`)
      assert.throws(() => stripCloseDeck058(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} duplicate`)
      assert.throws(() => stripCloseDeck058Later(rel, `${cur}\n${after}`), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} later duplicate`)
    }
  }
  assert.equal(stripCloseDeck058('lib/unrelated.ts', 'hello'), 'hello')
})

// ===========================================================================
// 11. S5 regression: null build_state in sync_response still dispatches Stop; HTTP 200 { status: 'ignored' } falls back to WS
// ===========================================================================
await check('11. S5: stopActiveBuildAndAwaitTerminal does not shortcut on null build_state when buildId is set, and falls back to WS on HTTP 200 ignored', async () => {
  const wsInstances = []
  let httpCalls = 0
  class FakeWsS5 {
    constructor(url, protocols) {
      this.url = url
      this.protocols = protocols
      this.readyState = 1
      this.sent = []
      this.closed = false
      this.listeners = new Map()
      wsInstances.push(this)
      queueMicrotask(() => {
        this._emit('open', {})
        // 5a: Director sends sync_response with build_state: null BEFORE build_control_capability!
        this._emit('message', {
          data: JSON.stringify({ type: 'sync_response', payload: { build_state: null } }),
        })
        queueMicrotask(() => {
          this._emit('message', {
            data: JSON.stringify({ type: 'build_control_capability', payload: { control_token: 'cap-s5' } }),
          })
        })
      })
    }
    addEventListener(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, [])
      this.listeners.get(ev).push(fn)
    }
    _emit(ev, payload) {
      for (const fn of this.listeners.get(ev) || []) fn(payload)
    }
    send(raw) {
      const parsed = JSON.parse(raw)
      this.sent.push(parsed)
      // Once WS fallback stop arrives, emit terminal build_phase stopped!
      if (parsed.type === 'build_control' && parsed.data?.action === 'stop') {
        queueMicrotask(() => {
          this._emit('message', {
            data: JSON.stringify({
              type: 'build_phase',
              payload: {
                build_id: parsed.data.build_id,
                phase: 'stopped',
                control_request_id: parsed.data.request_id,
              },
            }),
          })
        })
      }
    }
    close() {
      this.closed = true
    }
  }
  FakeWsS5.OPEN = 1

  const fetchS5 = async (url, init = {}) => {
    const u = String(url)
    if (u.startsWith('/api/director/ws-token')) {
      return { ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: 'tok-s5' }), text: async () => '' }
    }
    if (u.endsWith('/api/v1/build-control') && (init.method || '').toUpperCase() === 'POST') {
      httpCalls += 1
      // 5b: Director returns HTTP 200 { status: 'ignored', reason: 'no live websocket' } -> MUST trigger WS fallback!
      return { ok: true, status: 200, json: async () => ({ status: 'ignored', reason: 'no live websocket' }), text: async () => '' }
    }
    throw new Error(`Unexpected fetch ${u}`)
  }

  const hookMod = loadModule('hooks/use-chat-sessions.ts', {
    env: { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true', NEXT_PUBLIC_WS_URL: DIRECTOR_WS },
    deps: {
      react: { useState: (v) => [v, () => {}], useCallback: (fn) => fn },
      '@/lib/studio-session-hygiene': { sessionLoadKindForStatus: () => 'error' },
      '@/lib/studio-blank-start-new-session': {
        STUDIO_BLANK_START_NEW_SESSION_ENABLED: false,
        browserBlankStartStorage: () => null,
        forgetBlankStartEverywhere: () => {},
      },
    },
    globals: { fetch: fetchS5, WebSocket: FakeWsS5 },
  })
  const res = await hookMod.stopActiveBuildAndAwaitTerminal('sess-s5', { buildId: 'b-s5-agent', userId: OWNER_A, timeoutMs: 2000 })
  assert.equal(res.ok, true)
  assert.equal(res.terminalPhase, 'stopped')
  assert.equal(httpCalls, 1, 'must NOT shortcut before capability & HTTP stop')
  assert.equal(wsInstances.length, 1)
  assert.equal(wsInstances[0].sent.length, 1, 'HTTP 200 { status: ignored } MUST fall back to WS build_control stop')
  assert.equal(wsInstances[0].sent[0].type, 'build_control')
  assert.equal(wsInstances[0].sent[0].data.action, 'stop')
  assert.equal(wsInstances[0].sent[0].data.control_token, 'cap-s5')
  assert.equal(wsInstances[0].closed, true)
})

// ===========================================================================
// 12. S6 regression: delete_race orphan snapshot parked after Layout 500 stops DELETE Step 4 from marking deleted
// ===========================================================================
await check('12. S6: delete_race orphan snapshot whose Layout DELETE fails stays parked and blocks DELETE Step 4 from marking deleted until reaped', async () => {
  const layoutFail = new Set()
  let notifySnapshotTaken
  const snapshotTaken = new Promise((r) => { notifySnapshotTaken = r })
  let releasePublishCommit
  const publishPaused = new Promise((r) => { releasePublishCommit = r })
  let releaseDeleteAfterRevoke
  const deletePaused = new Promise((r) => { releaseDeleteAfterRevoke = r })
  let notifyDeleteRevoked
  const deleteRevoked = new Promise((r) => { notifyDeleteRevoked = r })

  const w = makeServerWorld({
    env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
    sessions: [{ id: 'sess-s6', userId: OWNER_A, title: 'Orphan Race', status: 'active', currentStage: 6, finalPresentationId: 'author-s6' }],
    decks: [{ id: 'pub-s6', slug: 'slug-s6', userId: OWNER_A, sessionId: 'sess-s6', sourcePresentationId: 'author-s6', snapshotPresentationId: 'snap-1', title: 'Orphan Race', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
    layoutSnapshots: { 'snap-1': { id: 'snap-1', slides: [{}, {}] } },
    authorDecks: { 'author-s6': { id: 'author-s6', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
    layoutDeleteFailIds: layoutFail,
  })
  const origFetch = w.fetchImpl
  let createdOrphanId = null
  const raceFetch = async (url, init = {}) => {
    const u = String(url)
    const method = (init.method || 'GET').toUpperCase()
    const res = await origFetch(url, init)
    if (u.endsWith('/snapshot') && method === 'POST') {
      const data = await res.json()
      createdOrphanId = data.snapshot_id
      // Layout DELETE of this orphan will fail 500!
      layoutFail.add(createdOrphanId)
      notifySnapshotTaken()
      await publishPaused
      return { ok: true, status: 200, json: async () => data, text: async () => '' }
    }
    if (u.endsWith('/api/presentations/snap-1') && method === 'DELETE') {
      // Pause DELETE right after snap-1 is reaped (before DELETE Step 4 final row lock!)
      notifyDeleteRevoked()
      await deletePaused
    }
    return res
  }

  const pubRoute = loadModule('app/api/publish/route.ts', {
    env: w.fullEnv,
    deps: {
      'next/server': { NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) }, after: (fn) => w.afterQueue.push(fn) },
      'next-auth': { getServerSession: async () => ({ user: { id: OWNER_A, email: OWNER_EMAIL } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': { requireApprovedUser: async () => null, passcodeLengthPlausible: () => true },
      '@/lib/prisma': { prisma: w.prisma },
      '@/lib/publish/slug': { generateSlug: () => 'slug-s6-new' },
      '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example.test', publicBaseUrl: () => 'https://studio.example.test', STUDIO_P2_PUBLISH_ORIGIN_ENABLED: false },
      '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async (_p, a) => a.legacyPresentationId },
      '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_URL, getResearcherBaseUrl: () => RESEARCHER_URL },
    },
    globals: { fetch: raceFetch },
  })
  const sidRoute = loadModule('app/api/sessions/[id]/route.ts', {
    env: w.fullEnv,
    deps: {
      'next/server': { NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) }, after: (fn) => w.afterQueue.push(fn) },
      'next-auth': { getServerSession: async () => ({ user: { id: OWNER_A, email: OWNER_EMAIL } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': { prisma: w.prisma },
      '@/lib/studio-deck-bindings': { isStudioDeckBindingsWriteEnabled: () => false, resolveDeckBindings: async () => ({}), deriveViewerUrlsFromBindings: () => ({}) },
      '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_URL, getResearcherBaseUrl: () => RESEARCHER_URL },
    },
    globals: { fetch: raceFetch },
  })

  // 1. Start republish -> creates orphan snap-2 and pauses before row lock
  const pubPromise = pubRoute.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-s6', visibility: 'public' }) })
  await snapshotTaken
  assert.ok(createdOrphanId)

  // 2. Start DELETE -> sets closing, revokes pub-s6, reaps snap-1, pauses before Step 4
  const delPromise = sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-s6' }) })
  await deleteRevoked

  // 3. Resume republish -> hits closing under row lock -> parks orphan snap-2 -> Layout DELETE 500 leaves snap-2 parked!
  releasePublishCommit()
  const pubRes = await pubPromise
  assert.equal(pubRes.status, 409)
  assert.ok(w.deckMap.get('pub-s6').staleSnapshotIds.includes(createdOrphanId), 'orphan snap-2 must be parked in staleSnapshotIds')
  assert.equal(w.snapshots.has(createdOrphanId), true, 'snap-2 is still live on Layout')

  // 4. Resume DELETE Step 4 -> MUST see parked orphan snap-2 under final row lock, stay closing, and return 503 CLEANUP_INCOMPLETE!
  releaseDeleteAfterRevoke()
  const delRes1 = await delPromise
  assert.equal(delRes1.status, 503, 'DELETE Step 4 must NOT mark deleted while orphan snapshot is parked')
  assert.equal(delRes1.body.code, 'CLEANUP_INCOMPLETE')
  assert.equal(w.sessionMap.get('sess-s6').status, 'closing')

  // 5. Layout recovers -> retry DELETE reaps parked orphan snap-2 and marks deleted!
  layoutFail.clear()
  const delRes2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-s6' }) })
  assert.equal(delRes2.status, 200)
  assert.equal(delRes2.body.deleted, true)
  assert.equal(w.sessionMap.get('sess-s6').status, 'deleted')
  assert.equal(w.snapshots.has(createdOrphanId), false)
  assert.deepEqual(w.deckMap.get('pub-s6').staleSnapshotIds, [])
})

// ===========================================================================
// 13. S7 regression: Dashboard inline Retry deletion surfaces 503 visibly & stage-<6 closing deck appears in only ONE tab
// ===========================================================================
await check('13. S7: Dashboard inline Retry deletion surfaces 503 visibly (toast + inline card error) and stage-<6 closing deck never duplicates across tabs', async () => {
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) => (Array.isArray(v) ? v.flatMap(nodes) : !v || typeof v !== 'object' ? [] : [v, ...nodes(v.props?.children)])
  const textOf = (v) => (Array.isArray(v) ? v.map(textOf).join('') : v === null || v === undefined || typeof v === 'boolean' ? '' : typeof v === 'object' ? textOf(v.props?.children) : String(v))
  const dashSrc = read('app/(app)/dashboard/page.tsx')
  const stateNames = [...dashSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
  const dState = {}
  const dRefs = {}
  let sCursor = 0
  let rCursor = 0
  const toasts = []
  const closeOutcomes = [
    { kind: 'cleanup_incomplete', message: 'Old access may still work. Retry removal.', pendingCleanupCount: 1 },
    { kind: 'error', status: 503, message: 'Could not verify deck status. Please try again.' },
  ]
  const stubComp = (name) => name
  const dashMod = loadModule('app/(app)/dashboard/page.tsx', {
    env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
    deps: {
      react: {
        useState(initial) {
          const name = stateNames[sCursor++]
          if (!(name in dState)) dState[name] = typeof initial === 'function' ? initial() : initial
          return [dState[name], (v) => { dState[name] = typeof v === 'function' ? v(dState[name]) : v }]
        },
        useEffect() {},
        useCallback: (fn) => fn,
        useRef(initial) {
          const idx = rCursor++
          if (!(idx in dRefs)) dRefs[idx] = { current: initial }
          return dRefs[idx]
        },
      },
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A, email: OWNER_EMAIL, name: 'Alpha', tier: 'pro' }, isLoading: false }) },
      '@/hooks/use-chat-sessions': {
        CLOSE_DECK_CONFIRM_COPY: CONFIRM_COPY,
        useChatSessions: () => ({
          loadSessions: async () => null,
          deleteSession: async () => false,
          closeSession: async () => closeOutcomes.shift(),
          stopAndCloseSession: async () => ({ kind: 'deleted' }),
        }),
      },
      '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
      '@/lib/last-builder-session': { lastBuilderSessionKey: (o) => `last:${o}` },
      '@/components/ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogCancel', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, stubComp(n)])),
      '@/components/ui/button': { Button: 'Button' },
      '@/components/ui/card': Object.fromEntries(['Card', 'CardContent', 'CardDescription', 'CardHeader', 'CardTitle'].map((n) => [n, stubComp(n)])),
      '@/components/ui/badge': { Badge: 'Badge' },
      '@/components/ui/input': { Input: 'Input' },
      '@/components/ui/dropdown-menu': Object.fromEntries(['DropdownMenu', 'DropdownMenuContent', 'DropdownMenuItem', 'DropdownMenuTrigger'].map((n) => [n, stubComp(n)])),
      '@/components/ui/tabs': Object.fromEntries(['Tabs', 'TabsList', 'TabsTrigger', 'TabsContent'].map((n) => [n, stubComp(n)])),
      'lucide-react': Object.fromEntries(['Plus', 'Search', 'Filter', 'MoreVertical', 'Sparkles', 'Calendar', 'Users', 'Crown', 'Folder', 'Tag', 'X', 'ChevronDown', 'LayoutGrid', 'List', 'Loader2', 'RefreshCw'].map((n) => [n, stubComp(n)])),
      'next/link': { default: 'Link' },
      '@/components/studio-intro-replay': { StudioIntroReplay: 'StudioIntroReplay' },
      'next/navigation': { useRouter: () => ({ push() {} }) },
      '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {}, getLayoutServiceUrl: () => LAYOUT_URL },
      '@/lib/layout-viewer-url-policy': { evaluateLayoutViewerUrl: () => ({ status: 'allowed', url: `${LAYOUT_URL}/p/x` }) },
      '@/lib/present-view-only': { viewOnlyIfEnabled: (u) => u },
      '@/lib/studio-deck-cards': { deckCardDescription: (_t, d) => d, deckCardStatusLabel: (p) => p.status },
      '@/lib/studio-deck-card-count': { studioDeckCardCountLabel: (c) => `${c} slides`, studioDeckCardPreviewUrl: (p) => p.finalPresentationUrl },
      '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
      '@/lib/studio-deck-title': { studioDeckShownTitle: (t) => t, studioDeckTitleProps: () => ({}) },
      '@/lib/studio-template-display-name': { studioTemplateDisplayName: (t) => t },
      '@/hooks/use-toast': { toast: (t) => toasts.push(t) },
      '@/lib/studio-duplicate-deck': { duplicateTargetFor: () => ({ ok: false, reason: 'off' }), runDuplicateDeck: async () => null },
      '@/lib/studio-layout-viewer-ticket': { isStudioLayoutTicketEnabled: () => false },
      '@/hooks/use-studio-deck-card-thumbnail': { useStudioDeckCardThumbnail: () => null },
      '@/lib/studio-deck-tabs-honest': { STUDIO_DECK_TABS_HONEST_ENABLED: false, deckBuiltTabLabel: () => 'Completed' },
      '@/hooks/use-studio-deck-card-rehome': { useStudioDeckCardRehome: () => ({ url: null, pending: false, boxRef: null }), useStudioDeckRehomeVersion: () => 0, studioDeckRehomeDecision: () => ({ status: 'allowed' }) },
    },
    globals: { sessionStorage: { removeItem() {} }, localStorage: { getItem: () => null, removeItem() {} } },
  })
  const renderDash = (overrides) => {
    if (overrides) Object.assign(dState, overrides)
    sCursor = 0
    rCursor = 0
    const rootEl = dashMod.default()
    // Render inner DashboardForAccount function component
    return rootEl.type(rootEl.props)
  }

  // Stage-5 deck that ALSO has a finalPresentationUrl (reproduces S7b tab-duplication bug!)
  const stage5Deck = {
    id: 'deck-stage5',
    title: 'Stage 5 Deck',
    description: 'Draft in refining',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
    slideCount: 4,
    status: 'in-progress',
    thumbnail: '/placeholder.svg',
    folder: 'general',
    tags: [],
    strawmanPreviewUrl: `${LAYOUT_URL}/p/straw-5`,
    finalPresentationUrl: `${LAYOUT_URL}/p/final-5`,
    currentStage: 5,
    sessionStatus: 'active',
  }
  let tree = renderDash({
    presentations: [stage5Deck],
    isLoadingSessions: false,
    loadedOwner: OWNER_A,
    activeTab: 'completed',
    deleteTarget: { presentation: stage5Deck, owner: OWNER_A },
  })
  // Trigger confirmDelete -> cleanup_incomplete -> scrubs finalPresentationUrl/strawmanPreviewUrl & marks sessionStatus='closing'
  const confirmBtn = nodes(tree).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true')
  assert.ok(confirmBtn)
  await confirmBtn.props.onClick({ preventDefault() {} })
  // Wait one microtask tick for void confirmDelete() promise
  await new Promise((r) => setTimeout(r, 10))
  tree = renderDash({ activeTab: 'strawman' })
  // S7b: Stage-5 closing deck must appear ONLY in Strawman Previews (1), NEVER in Completed Presentations (0)!
  const tabTriggers = nodes(tree).filter((n) => n.type === 'TabsTrigger').map((n) => textOf(n))
  assert.ok(tabTriggers.some((t) => t.includes('Completed Presentations (0)')), `Expected Completed (0), got ${JSON.stringify(tabTriggers)}`)
  assert.ok(tabTriggers.some((t) => t.includes('Strawman Previews (1)')), `Expected Strawman (1), got ${JSON.stringify(tabTriggers)}`)
  assert.equal(dState.presentations[0].finalPresentationUrl, null, 'cleanup_incomplete must scrub finalPresentationUrl')
  assert.equal(dState.presentations[0].strawmanPreviewUrl, null, 'cleanup_incomplete must scrub strawmanPreviewUrl')
  assert.equal(dState.deleteTarget, null, 'modal closed after cleanup_incomplete')

  // S7a: Click inline Retry deletion on the card (deleteTarget === null!) -> 503 error MUST surface visibly via toast AND on card!
  const cardEl = nodes(tree).find((n) => typeof n.type === 'function' && n.props?.presentation?.id === 'deck-stage5')
  assert.ok(cardEl, 'closing card must render in strawman tab')
  const cardRendered = cardEl.type(cardEl.props)
  const retryBtn = nodes(cardRendered).find((n) => n.props?.['data-studio-deck-retry-delete'] === 'true')
  assert.ok(retryBtn, 'inline Retry deletion button must render on closing card')
  const toastCountBefore = toasts.length
  retryBtn.props.onClick()
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(toasts.length, toastCountBefore + 1, 'inline Retry 503 MUST trigger visible toast')
  assert.ok(toasts[toasts.length - 1].description.includes('Could not verify deck status'))
  tree = renderDash({ activeTab: 'strawman' })
  const cardEl2 = nodes(tree).find((n) => typeof n.type === 'function' && n.props?.presentation?.id === 'deck-stage5')
  const cardRendered2 = cardEl2.type(cardEl2.props)
  const errSpan = nodes(cardRendered2).find((n) => n.props?.['data-studio-deck-closing-error'] === 'true')
  assert.ok(errSpan && textOf(errSpan).includes('Could not verify deck status'), 'inline Retry 503 MUST also render visibly on the card')
})

// ===========================================================================
// 14. CA2-2539 §D.2: First publish races Delete (both lock orders, failed removal -> closing -> retry,
//     second tab, healthy first publish, late failure report after successful retry must NOT resurrect)
// ===========================================================================
await check('14. CA2-2539 §D.2: first publish racing Delete parks revoked row, restores closing on failed removal, handles second tab, both lock orders, and never resurrects after late failure', async () => {
  const loadPublishWithFetch = (w, fetchFn, slugFn) =>
    loadModule('app/api/publish/route.ts', {
      env: w.fullEnv,
      deps: {
        'next/server': { NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) }, after: (fn) => w.afterQueue.push(fn) },
        'next-auth': { getServerSession: async () => ({ user: { id: OWNER_A, email: OWNER_EMAIL } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => null, passcodeLengthPlausible: () => true },
        '@/lib/prisma': { prisma: w.prisma },
        '@/lib/publish/slug': { generateSlug: slugFn ?? (() => `slug-d2-${Math.random().toString(36).slice(2, 8)}`) },
        '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example.test', publicBaseUrl: () => 'https://studio.example.test', STUDIO_P2_PUBLISH_ORIGIN_ENABLED: false },
        '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async (_p, a) => a.legacyPresentationId },
        '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_URL, getResearcherBaseUrl: () => RESEARCHER_URL },
      },
      globals: { fetch: fetchFn },
    })

  // --- 14a. Lock order 1a: DELETE finishes (200 deleted) while first publish pauses after snapshot,
  //          Layout removal fails -> parked row created (unlisted/revoked/no passcode/no downloads/no Q&A),
  //          session restored to closing, repeat DELETE returns 503 while failing then 200 on recovery! ---
  {
    const layoutFail = new Set()
    let releasePub
    const pubPaused = new Promise((r) => { releasePub = r })
    let notifySnap
    const snapTaken = new Promise((r) => { notifySnap = r })
    let firstSnapId = null
    let slugSeq = 0

    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [{ id: 'sess-d2-a', userId: OWNER_A, title: 'First Publish Race', status: 'active', currentStage: 6, finalPresentationId: 'author-d2-a' }],
      authorDecks: { 'author-d2-a': { id: 'author-d2-a', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
      layoutDeleteFailIds: layoutFail,
    })
    const origFetch = w.fetchImpl
    const raceFetch = async (url, init = {}) => {
      const res = await origFetch(url, init)
      if (String(url).endsWith('/snapshot') && (init.method || '').toUpperCase() === 'POST') {
        const data = await res.json()
        firstSnapId = data.snapshot_id
        layoutFail.add(firstSnapId)
        notifySnap()
        await pubPaused
        return { ok: true, status: 200, json: async () => data, text: async () => '' }
      }
      return res
    }
    const pubRoute = loadPublishWithFetch(w, raceFetch, () => `slug-d2-a-${++slugSeq}`)
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const listRoute = w.loadRoute('app/api/sessions/route.ts')

    const pubPromise = pubRoute.POST({
      headers: new Headers(),
      json: async () => ({ sessionId: 'sess-d2-a', visibility: 'restricted', passcode: 'my-secret-pass', allowPdf: true, allowPptx: true }),
    })
    await snapTaken
    assert.ok(firstSnapId)

    // DELETE finishes first -> 200 deleted
    const del1 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-a' }) })
    assert.equal(del1.status, 200)
    assert.equal(del1.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-d2-a').status, 'deleted')

    // Resume first publish -> Layout removal fails -> must commit parked row BEFORE Layout DELETE, return 409 with NO link, and restore session to closing!
    releasePub()
    const pubRes = await pubPromise
    assert.equal(pubRes.status, 409)
    assert.equal(pubRes.body.code, 'SESSION_CLOSING')
    assert.equal(pubRes.body.deck, undefined, 'refused publish must give out NO link')
    assert.equal(pubRes.body.publicUrl, undefined)
    assert.equal(pubRes.body.url, undefined)
    assert.equal(pubRes.body.slug, undefined)

    const createIdx = w.events.findIndex((e) => e[0] === 'publishedDeck.create' && e[1] === 'sess-d2-a')
    const delSnapIdx = w.events.findIndex((e) => e[0] === 'fetch' && e[1] === 'DELETE' && e[2].includes(`/${firstSnapId}`))
    assert.ok(createIdx >= 0 && delSnapIdx > createIdx, 'must commit parked row BEFORE attempting external Layout removal')

    assert.equal(w.deckMap.size, 1, 'parked PublishedDeck row must exist')
    const parked = w.deckMap.values().next().value
    assert.equal(parked.sessionId, 'sess-d2-a')
    assert.equal(parked.userId, OWNER_A)
    assert.equal(parked.sourcePresentationId, 'author-d2-a')
    assert.equal(parked.snapshotPresentationId, firstSnapId)
    assert.equal(parked.title, 'First Publish Race')
    assert.equal(parked.slideCount, 2)
    assert.ok(
      Object.prototype.toString.call(parked.revokedAt) === '[object Date]' && !Number.isNaN(parked.revokedAt.getTime()),
      'parked row must have revokedAt set now',
    )
    assert.ok(typeof parked.slug === 'string' && parked.slug.startsWith('slug-d2-a-'), 'parked row must have fresh slug')
    assert.equal(parked.visibility, 'unlisted', 'parked row must force visibility unlisted')
    assert.equal(parked.passcodeHash, null, 'parked row must have no passcode')
    assert.equal(parked.allowPdf, false, 'parked row must disable PDF download')
    assert.equal(parked.allowPptx, false, 'parked row must disable PPTX download')
    assert.equal(parked.qaEnabled, false, 'parked row must disable Q&A')
    assert.equal(parked.qaAutoAnswer, false, 'parked row must disable Q&A auto-answer')
    assert.equal(parked.qaCorpusStatus, 'none', 'parked row must have no corpus')
    assert.equal(parked.qaCorpusVersion, null)
    assert.deepEqual(parked.staleSnapshotIds, [firstSnapId], 'parked row must hold failed snapshot ID')
    assert.equal(w.sessionMap.get('sess-d2-a').status, 'closing', 'failed removal must restore deleted session to closing for Retry deletion')

    // Owner list now shows the closing row for Retry deletion (redacted)
    const listRes = await listRoute.GET({ url: 'https://studio.example.test/api/sessions?status=active' })
    assert.equal(listRes.body.sessions.length, 1)
    assert.equal(listRes.body.sessions[0].status, 'closing')

    // Repeat DELETE while Layout is still down -> 503 CLEANUP_INCOMPLETE, stays closing!
    const del2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-a' }) })
    assert.equal(del2.status, 503)
    assert.equal(del2.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(w.sessionMap.get('sess-d2-a').status, 'closing')
    assert.equal(w.snapshots.has(firstSnapId), true)

    // Layout recovers -> repeat DELETE reaps snapshot and marks deleted!
    layoutFail.clear()
    const del3 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-a' }) })
    assert.equal(del3.status, 200)
    assert.equal(del3.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-d2-a').status, 'deleted')
    assert.equal(w.snapshots.has(firstSnapId), false)
    assert.deepEqual(parked.staleSnapshotIds, [])
    assert.equal(w.authors.has('author-d2-a'), true, 'author deck preserved')
  }

  // --- 14b. Lock order 1b: DELETE marks closing & pauses before Step 4 -> publish parks & fails removal ->
  //          leaves closing as is -> DELETE Step 4 refuses 503 -> retry succeeds ---
  {
    const layoutFail = new Set()
    let releasePub
    const pubPaused = new Promise((r) => { releasePub = r })
    let notifySnap
    const snapTaken = new Promise((r) => { notifySnap = r })
    let snapId = null
    let releaseDelStep4
    const delPausedBeforeStep4 = new Promise((r) => { releaseDelStep4 = r })
    let notifyDelClosing
    const delMarkedClosing = new Promise((r) => { notifyDelClosing = r })

    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [{ id: 'sess-d2-b', userId: OWNER_A, title: 'Closing Midflight', status: 'active', currentStage: 6, finalPresentationId: 'author-d2-b' }],
      authorDecks: { 'author-d2-b': { id: 'author-d2-b', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
      layoutDeleteFailIds: layoutFail,
    })
    // Intercept publishedDeck.findUnique in DELETE Step 3 (outside tx) to pause DELETE between Step 2 (closing) and Step 4!
    const origFindDeck = w.prisma.publishedDeck.findUnique
    let pausedOnce = false
    w.prisma.publishedDeck.findUnique = async (args) => {
      const res = await origFindDeck(args)
      if (!pausedOnce && args?.where?.sessionId === 'sess-d2-b' && w.sessionMap.get('sess-d2-b')?.status === 'closing') {
        pausedOnce = true
        notifyDelClosing()
        await delPausedBeforeStep4
      }
      return res
    }
    const origFetch = w.fetchImpl
    const raceFetch = async (url, init = {}) => {
      const res = await origFetch(url, init)
      if (String(url).endsWith('/snapshot') && (init.method || '').toUpperCase() === 'POST') {
        const data = await res.json()
        snapId = data.snapshot_id
        layoutFail.add(snapId)
        notifySnap()
        await pubPaused
        return { ok: true, status: 200, json: async () => data, text: async () => '' }
      }
      return res
    }
    const pubRoute = loadPublishWithFetch(w, raceFetch)
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')

    const pubPromise = pubRoute.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-d2-b', visibility: 'public' }) })
    await snapTaken
    const delPromise = sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-b' }) })
    await delMarkedClosing

    // Publish hits status === 'closing', parks row, fails removal -> leaves closing as is (no redundant status write)!
    const updatesBeforePubResume = w.events.filter((e) => e[0] === 'chatSession.update' && e[1] === 'sess-d2-b').length
    releasePub()
    const pubRes = await pubPromise
    assert.equal(pubRes.status, 409)
    assert.equal(w.sessionMap.get('sess-d2-b').status, 'closing')
    const updatesAfterPubResume = w.events.filter((e) => e[0] === 'chatSession.update' && e[1] === 'sess-d2-b').length
    assert.equal(updatesAfterPubResume, updatesBeforePubResume, 'must leave closing as it is without unnecessary session write')

    // Resume DELETE Step 4 -> sees parked pending ID -> refuses 503 CLEANUP_INCOMPLETE!
    releaseDelStep4()
    const delRes1 = await delPromise
    assert.equal(delRes1.status, 503)
    assert.equal(delRes1.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(w.sessionMap.get('sess-d2-b').status, 'closing')

    // Layout recovers -> retry DELETE succeeds!
    layoutFail.clear()
    const delRes2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-b' }) })
    assert.equal(delRes2.status, 200)
    assert.equal(delRes2.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-d2-b').status, 'deleted')
    assert.equal(w.snapshots.has(snapId), false)
  }

  // --- 14c. Lock order 2 & Healthy first publish control ---
  {
    const layoutFail = new Set()
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [{ id: 'sess-d2-c', userId: OWNER_A, title: 'Healthy First', status: 'active', currentStage: 6, finalPresentationId: 'author-d2-c' }],
      authorDecks: { 'author-d2-c': { id: 'author-d2-c', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
      layoutDeleteFailIds: layoutFail,
    })
    const pubRoute = w.loadRoute('app/api/publish/route.ts')
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    // Publish locks first -> healthy live publish!
    const pubRes = await pubRoute.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-d2-c', visibility: 'public', allowPdf: true, allowPptx: true }) })
    assert.equal(pubRes.status, 200)
    assert.ok(pubRes.body.deck?.publicUrl, 'healthy first publish returns public link')
    assert.equal(w.sessionMap.get('sess-d2-c').status, 'active')
    const liveSnap = pubRes.body.deck.snapshotPresentationId
    assert.equal(w.deckMap.values().next().value.revokedAt, null)
    assert.equal(w.snapshots.has(liveSnap), true)

    // Delete locks second -> fails Layout -> stays closing -> retry succeeds!
    layoutFail.add(liveSnap)
    const del1 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-c' }) })
    assert.equal(del1.status, 503)
    assert.equal(w.sessionMap.get('sess-d2-c').status, 'closing')
    assert.ok(w.deckMap.values().next().value.revokedAt)
    layoutFail.clear()
    const del2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-c' }) })
    assert.equal(del2.status, 200)
    assert.equal(del2.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-d2-c').status, 'deleted')
    assert.equal(w.snapshots.has(liveSnap), false)
  }

  // --- 14d. Second tab racing Delete: Tab 1 creates parked row, Tab 2 keeps Tab 1's contents and appends its ID ONCE under version check,
  //          Tab 1 removal succeeds clearing ONLY Tab 1's ID, Tab 2 removal fails restoring closing -> retry cleans up Tab 2's ID! ---
  {
    const layoutFail = new Set()
    const snaps = []
    let releaseTab1Snap, releaseTab2Snap, releaseTab1Delete
    const tab1SnapPaused = new Promise((r) => { releaseTab1Snap = r })
    const tab2SnapPaused = new Promise((r) => { releaseTab2Snap = r })
    const tab1DeletePaused = new Promise((r) => { releaseTab1Delete = r })
    let notifyBothSnaps, notifyTab1DeleteStarted
    const bothSnapsTaken = new Promise((r) => { notifyBothSnaps = r })
    const tab1DeleteStarted = new Promise((r) => { notifyTab1DeleteStarted = r })
    let slugSeq = 0

    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [{ id: 'sess-d2-2tab', userId: OWNER_A, title: 'Two Tab Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-2tab' }],
      authorDecks: { 'author-2tab': { id: 'author-2tab', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
      layoutDeleteFailIds: layoutFail,
    })
    const origFetch = w.fetchImpl
    const twoTabFetch = async (url, init = {}) => {
      const u = String(url)
      const method = (init.method || 'GET').toUpperCase()
      if (u.endsWith('/snapshot') && method === 'POST') {
        const res = await origFetch(url, init)
        const data = await res.json()
        const idx = snaps.push(data.snapshot_id)
        if (idx === 2) notifyBothSnaps()
        if (idx === 1) await tab1SnapPaused
        else await tab2SnapPaused
        return { ok: true, status: 200, json: async () => data, text: async () => '' }
      }
      if (method === 'DELETE' && snaps[0] && u.endsWith(`/${snaps[0]}`)) {
        notifyTab1DeleteStarted()
        await tab1DeletePaused
      }
      return origFetch(url, init)
    }
    const pubRoute = loadPublishWithFetch(w, twoTabFetch, () => `slug-2tab-${++slugSeq}`)
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')

    const p1 = pubRoute.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-d2-2tab', visibility: 'public' }) })
    const p2 = pubRoute.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-d2-2tab', visibility: 'public' }) })
    await bothSnapsTaken
    const [snap1, snap2] = snaps
    layoutFail.add(snap2)

    // DELETE completes first (200 deleted)
    const del1 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-2tab' }) })
    assert.equal(del1.status, 200)
    assert.equal(w.sessionMap.get('sess-d2-2tab').status, 'deleted')

    // Tab 1 commits parked row with [snap1] and starts its Layout DELETE (held)
    releaseTab1Snap()
    await tab1DeleteStarted
    assert.equal(w.deckMap.size, 1)
    const parked = w.deckMap.values().next().value
    const tab1Slug = parked.slug
    const tab1RevokedAt = parked.revokedAt
    const tab1VersionBeforeTab2 = parked.version
    assert.deepEqual(parked.staleSnapshotIds, [snap1])

    // Tab 2 resumes -> sees existing parked row -> keeps Tab 1's contents & appends snap2 ONCE under version check!
    releaseTab2Snap()
    const res2 = await p2
    assert.equal(res2.status, 409)
    assert.equal(parked.slug, tab1Slug, 'Tab 2 must preserve existing row slug')
    assert.equal(parked.revokedAt, tab1RevokedAt, 'Tab 2 must preserve existing revokedAt')
    assert.equal(parked.snapshotPresentationId, snap1, 'Tab 2 must preserve existing snapshotPresentationId')
    assert.ok(parked.version > tab1VersionBeforeTab2, 'Tab 2 must append under version check')
    assert.deepEqual(parked.staleSnapshotIds, [snap1, snap2])
    assert.equal(w.sessionMap.get('sess-d2-2tab').status, 'closing', 'Tab 2 failed removal restores closing')

    // Now release Tab 1's confirmed removal -> clears ONLY snap1 under version check, keeping snap2!
    releaseTab1Delete()
    const res1 = await p1
    assert.equal(res1.status, 409)
    assert.equal(w.snapshots.has(snap1), false)
    assert.equal(w.snapshots.has(snap2), true)
    assert.deepEqual(parked.staleSnapshotIds, [snap2], 'confirmed removal of snap1 must clear ONLY snap1')
    assert.equal(w.sessionMap.get('sess-d2-2tab').status, 'closing')

    // Retry DELETE after Layout recovers -> reaps snap2 and marks deleted!
    layoutFail.clear()
    const del2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-2tab' }) })
    assert.equal(del2.status, 200)
    assert.equal(del2.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-d2-2tab').status, 'deleted')
    assert.equal(w.snapshots.has(snap2), false)
    assert.deepEqual(parked.staleSnapshotIds, [])
  }

  // --- 14e. Late failure report after successful retry MUST NOT resurrect the card! ---
  {
    let releaseSnap, releaseLateFail
    const snapPaused = new Promise((r) => { releaseSnap = r })
    const lateFailPaused = new Promise((r) => { releaseLateFail = r })
    let notifySnap, notifyLateDeleteStarted
    const snapTaken = new Promise((r) => { notifySnap = r })
    const lateDeleteStarted = new Promise((r) => { notifyLateDeleteStarted = r })
    let snapId = null
    let deleteCallCount = 0

    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [{ id: 'sess-d2-late', userId: OWNER_A, title: 'Late Failure Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-late' }],
      authorDecks: { 'author-late': { id: 'author-late', slides: [{}, {}], updated_at: '2027-01-01T00:00:00Z' } },
    })
    const origFetch = w.fetchImpl
    const lateFetch = async (url, init = {}) => {
      const u = String(url)
      const method = (init.method || 'GET').toUpperCase()
      if (u.endsWith('/snapshot') && method === 'POST') {
        const res = await origFetch(url, init)
        const data = await res.json()
        snapId = data.snapshot_id
        notifySnap()
        await snapPaused
        return { ok: true, status: 200, json: async () => data, text: async () => '' }
      }
      if (method === 'DELETE' && snapId && u.endsWith(`/${snapId}`)) {
        deleteCallCount += 1
        if (deleteCallCount === 1) {
          // Publisher's Layout DELETE hangs and will report failure AFTER retry succeeds!
          notifyLateDeleteStarted()
          await lateFailPaused
          return { ok: false, status: 500, json: async () => ({ error: 'late timeout' }), text: async () => 'late timeout' }
        }
      }
      return origFetch(url, init)
    }
    const pubRoute = loadPublishWithFetch(w, lateFetch)
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')

    const pubPromise = pubRoute.POST({ headers: new Headers(), json: async () => ({ sessionId: 'sess-d2-late', visibility: 'public' }) })
    await snapTaken

    // DELETE #1 completes -> 200 deleted
    const del1 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-late' }) })
    assert.equal(del1.status, 200)
    assert.equal(w.sessionMap.get('sess-d2-late').status, 'deleted')

    // Publisher parks snapId and enters hanging Layout DELETE
    releaseSnap()
    await lateDeleteStarted
    const parked = w.deckMap.values().next().value
    assert.deepEqual(parked.staleSnapshotIds, [snapId])

    // Meanwhile a retry DELETE #2 succeeds, reaps snapId, clears staleSnapshotIds, and marks deleted!
    const del2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d2-late' }) })
    assert.equal(del2.status, 200)
    assert.equal(del2.body.deleted, true)
    assert.equal(w.snapshots.has(snapId), false)
    assert.deepEqual(parked.staleSnapshotIds, [])
    assert.equal(w.sessionMap.get('sess-d2-late').status, 'deleted')

    // NOW publisher's hanging Layout DELETE resolves as a late failure -> MUST NOT resurrect card to closing!
    releaseLateFail()
    const pubRes = await pubPromise
    assert.equal(pubRes.status, 409)
    assert.equal(w.sessionMap.get('sess-d2-late').status, 'deleted', 'late failure report after successful retry must NOT resurrect closing card')
  }
})

// ===========================================================================
// 15. CA2-2539 §D.3 & CA2-2538 §C.4: Q&A Off still tears down old corpus, retains pending evidence
//     until confirmed, uses CHIEF's plainer copy on route & UI retry card, 0 calls for never-indexed
// ===========================================================================
await check('15. CA2-2539 §D.3 & CA2-2538 §C.4: Q&A teardown ignores PUBLIC_QA_ENABLED, retains pending corpus evidence, fails closed on missing config/save failure, 0 calls for never-indexed, and shows exact CHIEF copy', async () => {
  const QA_RETRY_COPY = "We couldn't remove the saved questions yet. Try again."

  // Old wording must not appear anywhere in product code
  for (const rel of [
    'app/api/sessions/[id]/route.ts',
    'hooks/use-chat-sessions.ts',
    'app/(app)/dashboard/page.tsx',
    'components/chat-history-sidebar.tsx',
    'lib/publish/revoke.ts',
  ]) {
    assert.equal(read(rel).includes('Could not finish tearing down deck Q&A'), false, `${rel} must not contain old Q&A copy`)
  }
  assert.equal(read('lib/publish/revoke.ts').includes('isQaBackendConfigured'), false, 'lib/publish/revoke.ts must not use isQaBackendConfigured')

  // --- 15a. Case 6 with PUBLIC_QA_ENABLED='false', stored consent_ready corpus, healthy Layout -> deletes corpus & marks deleted ---
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-qa-off', userId: OWNER_A, title: 'QA Off Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-qa-off' }],
      decks: [{ id: 'pub-qa-off', slug: 'slug-qa-off', userId: OWNER_A, sessionId: 'sess-qa-off', sourcePresentationId: 'author-qa-off', snapshotPresentationId: 'snap-qa-off', title: 'QA Off Deck', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 1 }],
      layoutSnapshots: { 'snap-qa-off': { id: 'snap-qa-off', slides: [{}, {}] } },
      authorDecks: { 'author-qa-off': { id: 'author-qa-off', slides: [{}, {}] } },
      qaCorpora: { 'pub-qa-off': { ready: true } },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-qa-off' }) })
    assert.equal(res.status, 200)
    assert.equal(res.body.deleted, true)
    assert.equal(res.body.qaTornDown, true)
    assert.equal(w.sessionMap.get('sess-qa-off').status, 'deleted')
    assert.equal(w.snapshots.has('snap-qa-off'), false)
    assert.equal(w.corpora.has('pub-qa-off'), false, 'corpus MUST be deleted even when PUBLIC_QA_ENABLED=false')
    const deck = w.deckMap.get('pub-qa-off')
    assert.equal(deck.qaCorpusStatus, 'none')
    assert.equal(deck.qaCorpusVersion, null)
    assert.equal(deck.qaEnabled, false)
    // Only DELETE /api/v1/qa/corpus/... called — zero answer/freeze/rebuild calls!
    const researcherCalls = w.events.filter((e) => e[0] === 'fetch' && e[2].startsWith(RESEARCHER_URL))
    assert.equal(researcherCalls.length, 1)
    assert.equal(researcherCalls[0][1], 'DELETE')
  }

  // --- 15b. PUBLIC_QA_ENABLED='false', failed Q&A teardown -> 503 CLEANUP_INCOMPLETE, exact CHIEF copy, pending evidence retained -> retry succeeds ---
  {
    const qaFail = new Set(['pub-qa-fail'])
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-qa-fail', userId: OWNER_A, title: 'QA Fail Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-qa-fail' }],
      decks: [{ id: 'pub-qa-fail', slug: 'slug-qa-fail', userId: OWNER_A, sessionId: 'sess-qa-fail', sourcePresentationId: 'author-qa-fail', snapshotPresentationId: 'snap-qa-fail', title: 'QA Fail Deck', slideCount: 2, visibility: 'public', version: 2, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 2 }],
      layoutSnapshots: { 'snap-qa-fail': { id: 'snap-qa-fail', slides: [{}, {}] } },
      authorDecks: { 'author-qa-fail': { id: 'author-qa-fail', slides: [{}, {}] } },
      qaCorpora: { 'pub-qa-fail': { ready: true } },
      qaDeleteFailIds: qaFail,
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res1 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-qa-fail' }) })
    assert.equal(res1.status, 503)
    assert.equal(res1.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res1.body.qaTornDown, false)
    assert.equal(res1.body.snapshotDeleted, true)
    assert.equal(res1.body.status, 'closing')
    assert.equal(res1.body.error, QA_RETRY_COPY, 'route response must use CHIEF exact plainer copy')
    assert.equal(w.sessionMap.get('sess-qa-fail').status, 'closing')
    assert.equal(w.snapshots.has('snap-qa-fail'), false, 'snapshot is already reaped')
    assert.equal(w.corpora.has('pub-qa-fail'), true, 'corpus still exists on Researcher')
    const deckAfterFail = w.deckMap.get('pub-qa-fail')
    assert.ok(deckAfterFail.revokedAt, 'deck must be revoked immediately')
    assert.equal(deckAfterFail.qaCorpusStatus, 'consent_ready', 'must retain pending corpus status until cleanup succeeds')
    assert.equal(deckAfterFail.qaCorpusVersion, 2, 'must retain pending corpus version until cleanup succeeds')

    // Retry while PUBLIC_QA_ENABLED is STILL false -> now Researcher succeeds -> clears status/version & marks deleted!
    qaFail.clear()
    const res2 = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-qa-fail' }) })
    assert.equal(res2.status, 200)
    assert.equal(res2.body.deleted, true)
    assert.equal(res2.body.qaTornDown, true)
    assert.equal(w.sessionMap.get('sess-qa-fail').status, 'deleted')
    assert.equal(w.corpora.has('pub-qa-fail'), false)
    assert.equal(w.deckMap.get('pub-qa-fail').qaCorpusStatus, 'none')
    assert.equal(w.deckMap.get('pub-qa-fail').qaCorpusVersion, null)
    assert.equal(w.deckMap.get('pub-qa-fail').qaEnabled, false)
  }

  // --- 15c. Missing Researcher service config -> qaTornDown=false, 503 CLEANUP_INCOMPLETE, keeps retry card ---
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false', RESEARCHER_SERVICE_URL: '', KNOWLEDGE_SERVICE_URL: '' },
      sessions: [{ id: 'sess-qa-nocfg', userId: OWNER_A, title: 'QA NoCfg', status: 'active', currentStage: 6, finalPresentationId: 'author-qa-nocfg' }],
      decks: [{ id: 'pub-qa-nocfg', slug: 'slug-qa-nocfg', userId: OWNER_A, sessionId: 'sess-qa-nocfg', sourcePresentationId: 'author-qa-nocfg', snapshotPresentationId: 'snap-qa-nocfg', title: 'QA NoCfg', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 1 }],
      layoutSnapshots: { 'snap-qa-nocfg': { id: 'snap-qa-nocfg', slides: [{}, {}] } },
      qaCorpora: { 'pub-qa-nocfg': { ready: true } },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts', {
      '@/lib/publish/service-urls': {
        getLayoutServiceBaseUrl: () => LAYOUT_URL,
        getPublicLayoutBaseUrl: () => LAYOUT_URL,
        getDownloadServiceUrl: () => 'https://downloads.example.test',
        getResearcherBaseUrl: () => { throw new Error('RESEARCHER_SERVICE_URL missing') },
      },
    })
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-qa-nocfg' }) })
    assert.equal(res.status, 503)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.qaTornDown, false)
    assert.equal(res.body.error, QA_RETRY_COPY)
    assert.equal(w.sessionMap.get('sess-qa-nocfg').status, 'closing')
    assert.equal(w.deckMap.get('pub-qa-nocfg').qaCorpusStatus, 'consent_ready')
    assert.equal(w.deckMap.get('pub-qa-nocfg').qaCorpusVersion, 1)
  }

  // --- 15d. Failure to save completion after deleteQaCorpus succeeds -> qaTornDown=false, 503 CLEANUP_INCOMPLETE ---
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-qa-savefail', userId: OWNER_A, title: 'QA SaveFail', status: 'active', currentStage: 6, finalPresentationId: 'author-qa-sf' }],
      decks: [{ id: 'pub-qa-sf', slug: 'slug-qa-sf', userId: OWNER_A, sessionId: 'sess-qa-savefail', sourcePresentationId: 'author-qa-sf', snapshotPresentationId: 'snap-qa-sf', title: 'QA SaveFail', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 1 }],
      layoutSnapshots: { 'snap-qa-sf': { id: 'snap-qa-sf', slides: [{}, {}] } },
      qaCorpora: { 'pub-qa-sf': { ready: true } },
    })
    const origUpdateMany = w.prisma.publishedDeck.updateMany
    w.prisma.publishedDeck.updateMany = async (args) => {
      if (args?.data?.qaCorpusStatus === 'none') {
        throw new Error('simulated DB failure saving Q&A teardown completion')
      }
      return origUpdateMany(args)
    }
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-qa-savefail' }) })
    assert.equal(res.status, 503)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.qaTornDown, false)
    assert.equal(res.body.error, QA_RETRY_COPY)
    assert.equal(w.sessionMap.get('sess-qa-savefail').status, 'closing')
    assert.equal(w.deckMap.get('pub-qa-sf').qaCorpusStatus, 'consent_ready')
    assert.equal(w.deckMap.get('pub-qa-sf').qaCorpusVersion, 1)
  }

  // --- 15e. Session with NO PublishedDeck row at all -> 0 Q&A calls, 200 deleted ---
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-qa-never', userId: OWNER_A, title: 'No Published Row', status: 'active', currentStage: 6, finalPresentationId: 'author-qa-never' }],
      decks: [],
    })
    let researcherConfigRead = 0
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts', {
      '@/lib/publish/service-urls': {
        getLayoutServiceBaseUrl: () => LAYOUT_URL,
        getPublicLayoutBaseUrl: () => LAYOUT_URL,
        getDownloadServiceUrl: () => 'https://downloads.example.test',
        getResearcherBaseUrl: () => { researcherConfigRead += 1; throw new Error('must not be called') },
      },
    })
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-qa-never' }) })
    assert.equal(res.status, 200)
    assert.equal(res.body.deleted, true)
    assert.equal(res.body.qaTornDown, true)
    assert.equal(w.sessionMap.get('sess-qa-never').status, 'deleted')
    assert.equal(researcherConfigRead, 0, 'session with no PublishedDeck row must make 0 Q&A calls')
    assert.equal(w.events.filter((e) => e[0] === 'fetch' && e[2].includes('/qa/corpus/')).length, 0)
  }

  // --- 15f. Displayed retry message in hook, Dashboard, AND Sidebar keeps the card with exact CHIEF copy ---
  {
    const hookMod = loadModule('hooks/use-chat-sessions.ts', {
      env: { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
      deps: {
        react: { useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useCallback: (fn) => fn },
        '@/lib/studio-session-hygiene': { sessionLoadKindForStatus: () => 'error' },
        '@/lib/studio-blank-start-new-session': { STUDIO_BLANK_START_NEW_SESSION_ENABLED: false, browserBlankStartStorage: () => null, forgetBlankStartEverywhere: () => {} },
      },
      globals: {
        fetch: async () => ({
          ok: false,
          status: 503,
          statusText: 'Service Unavailable',
          json: async () => ({ error: QA_RETRY_COPY, code: 'CLEANUP_INCOMPLETE', status: 'closing', snapshotDeleted: true, qaTornDown: false, pendingCleanupCount: 0, retryCleanup: true }),
          text: async () => '',
        }),
      },
    })
    const outcome = await hookMod.useChatSessions().closeSession('sess-qa-ui')
    assert.equal(outcome.kind, 'cleanup_incomplete')
    assert.equal(outcome.message, QA_RETRY_COPY)

    // Sidebar displays exact CHIEF copy on the kept closing row!
    const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
    const nodes = (v) => (Array.isArray(v) ? v.flatMap(nodes) : !v || typeof v !== 'object' ? [] : [v, ...nodes(v.props?.children)])
    const textOf = (v) => (Array.isArray(v) ? v.map(textOf).join('') : v === null || v === undefined || typeof v === 'boolean' ? '' : typeof v === 'object' ? textOf(v.props?.children) : String(v))
    const sbSrc = read('components/chat-history-sidebar.tsx')
    const sbNames = [...sbSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
    const sState = {}
    let sCur = 0
    const sbToasts = []
    const sbMod = loadModule('components/chat-history-sidebar.tsx', {
      env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
      deps: {
        react: {
          useState(initial) {
            const name = sbNames[sCur++]
            if (!(name in sState)) sState[name] = typeof initial === 'function' ? initial() : initial
            return [sState[name], (v) => { sState[name] = typeof v === 'function' ? v(sState[name]) : v }]
          },
          useEffect() {},
        },
        'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
        'lucide-react': Object.fromEntries(['X', 'Plus', 'Search', 'CheckSquare', 'Trash2', 'Check', 'Loader2', 'MessageSquare'].map((n) => [n, n])),
        '@/hooks/use-chat-sessions': {
          CLOSE_DECK_CONFIRM_COPY: CONFIRM_COPY,
          useChatSessions: () => ({
            loading: false,
            loadSessions: async () => null,
            deleteSession: async () => false,
            closeSession: async () => ({ kind: 'cleanup_incomplete', status: 'closing', pendingCleanupCount: 0, message: QA_RETRY_COPY }),
            stopAndCloseSession: async () => ({ kind: 'deleted' }),
          }),
        },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A } }) },
        '@/hooks/use-toast': { useToast: () => ({ toast: (t) => sbToasts.push(t) }) },
        '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
        './session-list-item': { SessionListItem: 'SessionListItem' },
        './ui/button': { Button: 'Button' },
        './ui/input': { Input: 'Input' },
        './ui/checkbox': { Checkbox: 'Checkbox' },
        './delete-confirm-modal': { DeleteConfirmModal: 'DeleteConfirmModal' },
        '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
        './ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, n])),
        './studio-session-history.css': {},
      },
      globals: { sessionStorage: { removeItem() {} } },
    })
    const renderSb = (ov) => {
      if (ov) Object.assign(sState, ov)
      sCur = 0
      return sbMod.ChatHistorySidebar({ isOpen: true, currentSessionId: 'other', onClose() {}, onSessionSelect() {}, onNewChat() {} })
    }
    let sTree = renderSb({
      sessions: [{ id: 'sb-qa', title: 'QA Deck', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'active', isFavorite: false, messages: [] }],
      totalSessionCount: 1,
    })
    nodes(sTree).find((n) => n.props?.['data-studio-close-deck-trigger'] === 'true').props.onClick({ stopPropagation() {} })
    sTree = renderSb()
    await nodes(sTree).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true').props.onClick({ preventDefault() {} })
    sTree = renderSb()
    assert.equal(sState.sessions.length, 1, 'Sidebar must keep card on Q&A cleanup failure')
    assert.equal(sState.sessions[0].status, 'closing')
    const sbErr = nodes(sTree).find((n) => n.props?.['data-studio-session-closing-error'] === 'true')
    assert.ok(sbErr && textOf(sbErr) === QA_RETRY_COPY, 'Sidebar must display exact CHIEF copy on closing retry row')
    assert.ok(sbToasts.some((t) => t.description === QA_RETRY_COPY), 'Sidebar toast must include exact CHIEF copy')

    // Dashboard displays exact CHIEF copy on the kept closing card!
    const dashSrc = read('app/(app)/dashboard/page.tsx')
    const dNames = [...dashSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
    const dState = {}
    const dRefs = {}
    let dCur = 0
    let drCur = 0
    const dToasts = []
    const stubComp = (name) => name
    const dashMod = loadModule('app/(app)/dashboard/page.tsx', {
      env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
      deps: {
        react: {
          useState(initial) {
            const name = dNames[dCur++]
            if (!(name in dState)) dState[name] = typeof initial === 'function' ? initial() : initial
            return [dState[name], (v) => { dState[name] = typeof v === 'function' ? v(dState[name]) : v }]
          },
          useEffect() {},
          useCallback: (fn) => fn,
          useRef(initial) {
            const idx = drCur++
            if (!(idx in dRefs)) dRefs[idx] = { current: initial }
            return dRefs[idx]
          },
        },
        'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A, email: OWNER_EMAIL, name: 'Alpha', tier: 'pro' }, isLoading: false }) },
        '@/hooks/use-chat-sessions': {
          CLOSE_DECK_CONFIRM_COPY: CONFIRM_COPY,
          useChatSessions: () => ({
            loadSessions: async () => null,
            deleteSession: async () => false,
            closeSession: async () => ({ kind: 'cleanup_incomplete', status: 'closing', pendingCleanupCount: 0, message: QA_RETRY_COPY }),
            stopAndCloseSession: async () => ({ kind: 'deleted' }),
          }),
        },
        '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
        '@/lib/last-builder-session': { lastBuilderSessionKey: (o) => `last:${o}` },
        '@/components/ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogCancel', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, stubComp(n)])),
        '@/components/ui/button': { Button: 'Button' },
        '@/components/ui/card': Object.fromEntries(['Card', 'CardContent', 'CardDescription', 'CardHeader', 'CardTitle'].map((n) => [n, stubComp(n)])),
        '@/components/ui/badge': { Badge: 'Badge' },
        '@/components/ui/input': { Input: 'Input' },
        '@/components/ui/dropdown-menu': Object.fromEntries(['DropdownMenu', 'DropdownMenuContent', 'DropdownMenuItem', 'DropdownMenuTrigger'].map((n) => [n, stubComp(n)])),
        '@/components/ui/tabs': Object.fromEntries(['Tabs', 'TabsList', 'TabsTrigger', 'TabsContent'].map((n) => [n, stubComp(n)])),
        'lucide-react': Object.fromEntries(['Plus', 'Search', 'Filter', 'MoreVertical', 'Sparkles', 'Calendar', 'Users', 'Crown', 'Folder', 'Tag', 'X', 'ChevronDown', 'LayoutGrid', 'List', 'Loader2', 'RefreshCw'].map((n) => [n, stubComp(n)])),
        'next/link': { default: 'Link' },
        '@/components/studio-intro-replay': { StudioIntroReplay: 'StudioIntroReplay' },
        'next/navigation': { useRouter: () => ({ push() {} }) },
        '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {}, getLayoutServiceUrl: () => LAYOUT_URL },
        '@/lib/layout-viewer-url-policy': { evaluateLayoutViewerUrl: () => ({ status: 'allowed', url: `${LAYOUT_URL}/p/x` }) },
        '@/lib/present-view-only': { viewOnlyIfEnabled: (u) => u },
        '@/lib/studio-deck-cards': { deckCardDescription: (_t, d) => d, deckCardStatusLabel: (p) => p.status },
        '@/lib/studio-deck-card-count': { studioDeckCardCountLabel: (c) => `${c} slides`, studioDeckCardPreviewUrl: (p) => p.finalPresentationUrl },
        '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
        '@/lib/studio-deck-title': { studioDeckShownTitle: (t) => t, studioDeckTitleProps: () => ({}) },
        '@/lib/studio-template-display-name': { studioTemplateDisplayName: (t) => t },
        '@/hooks/use-toast': { toast: (t) => dToasts.push(t) },
        '@/lib/studio-duplicate-deck': { duplicateTargetFor: () => ({ ok: false, reason: 'off' }), runDuplicateDeck: async () => null },
        '@/lib/studio-layout-viewer-ticket': { isStudioLayoutTicketEnabled: () => false },
        '@/hooks/use-studio-deck-card-thumbnail': { useStudioDeckCardThumbnail: () => null },
        '@/lib/studio-deck-tabs-honest': { STUDIO_DECK_TABS_HONEST_ENABLED: false, deckBuiltTabLabel: () => 'Completed' },
        '@/hooks/use-studio-deck-card-rehome': { useStudioDeckCardRehome: () => ({ url: null, pending: false, boxRef: null }), useStudioDeckRehomeVersion: () => 0, studioDeckRehomeDecision: () => ({ status: 'allowed' }) },
      },
      globals: { sessionStorage: { removeItem() {} }, localStorage: { getItem: () => null, removeItem() {} } },
    })
    const renderDash = (ov) => {
      if (ov) Object.assign(dState, ov)
      dCur = 0
      drCur = 0
      const rootEl = dashMod.default()
      return rootEl.type(rootEl.props)
    }
    const qaDeck = {
      id: 'deck-qa-ui',
      title: 'QA UI Deck',
      description: 'Has saved questions',
      createdAt: '2027-01-01T00:00:00Z',
      updatedAt: '2027-01-01T00:00:00Z',
      slideCount: 3,
      status: 'completed',
      thumbnail: '/placeholder.svg',
      folder: 'general',
      tags: [],
      strawmanPreviewUrl: null,
      finalPresentationUrl: `${LAYOUT_URL}/p/final-qa`,
      currentStage: 6,
      sessionStatus: 'active',
    }
    let dTree = renderDash({
      presentations: [qaDeck],
      isLoadingSessions: false,
      loadedOwner: OWNER_A,
      activeTab: 'completed',
      deleteTarget: { presentation: qaDeck, owner: OWNER_A },
    })
    await nodes(dTree).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true').props.onClick({ preventDefault() {} })
    await new Promise((r) => setTimeout(r, 10))
    dTree = renderDash({ activeTab: 'completed' })
    assert.equal(dState.presentations.length, 1, 'Dashboard must keep card on Q&A cleanup failure')
    assert.equal(dState.presentations[0].sessionStatus, 'closing')
    const cardEl = nodes(dTree).find((n) => typeof n.type === 'function' && n.props?.presentation?.id === 'deck-qa-ui')
    assert.ok(cardEl)
    const cardRendered = cardEl.type(cardEl.props)
    const dashErr = nodes(cardRendered).find((n) => n.props?.['data-studio-deck-closing-error'] === 'true')
    assert.ok(dashErr && textOf(dashErr) === QA_RETRY_COPY, 'Dashboard must display exact CHIEF copy on kept retry card')
    assert.ok(nodes(cardRendered).find((n) => n.props?.['data-studio-deck-retry-delete'] === 'true'), 'Dashboard keeps Retry deletion button')
    assert.ok(dToasts.some((t) => t.description === QA_RETRY_COPY), 'Dashboard toast must include exact CHIEF copy')
  }
})

// ===========================================================================
// 16. CA2-2539 §D.4: Mixed versions (X-Studio-Close-Deck: 1 header, explicit deleted:true,
//     OFF refuses marked & preserves unmarked legacy, ON guards both, >7d empty closing retained,
//     explicit ?status=closing redacted identically to default list)
// ===========================================================================
await check('16. CA2-2539 §D.4: mixed versions header & deleted:true contract, OFF refusal of marked requests, ON guards both, >7d empty closing retained, explicit closing list redacted identically', async () => {
  // --- 16a & 16b. Server OFF: marked request refused BEFORE legacy deletion; unmarked legacy unchanged ---
  for (const raw of [undefined, '', 'false', '1', 'TRUE', ' true ']) {
    const w = makeServerWorld({
      env: raw !== undefined ? { STUDIO_CLOSE_DECK_ENABLED: raw } : {},
      sessions: [
        { id: 'sess-mv-marked', userId: OWNER_A, title: 'Marked Off', status: 'active', currentStage: 6, finalPresentationId: 'author-m' },
        { id: 'sess-mv-legacy', userId: OWNER_A, title: 'Legacy Off', status: 'active', currentStage: 6, finalPresentationId: 'author-l' },
      ],
      decks: [
        { id: 'pub-mv-m', slug: 'slug-mv-m', userId: OWNER_A, sessionId: 'sess-mv-marked', sourcePresentationId: 'author-m', snapshotPresentationId: 'snap-mv-m', title: 'Marked Off', slideCount: 2, visibility: 'public', version: 0, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null },
      ],
      layoutSnapshots: { 'snap-mv-m': { id: 'snap-mv-m', slides: [{}, {}] } },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')

    // Marked request (both canonical & lowercase header) refused BEFORE legacy deletion!
    for (const hdrName of ['X-Studio-Close-Deck', 'x-studio-close-deck']) {
      const markedRes = await sidRoute.DELETE(
        { headers: new Headers({ [hdrName]: '1' }) },
        { params: Promise.resolve({ id: 'sess-mv-marked' }) },
      )
      assert.equal(markedRes.status, 503, `OFF (${raw}, ${hdrName}) must refuse marked close-deck request`)
      assert.equal(markedRes.body.code, 'CLOSE_DECK_UNAVAILABLE')
      assert.equal(markedRes.body.error, 'Could not confirm deletion. Please try again.')
      assert.equal(w.sessionMap.get('sess-mv-marked').status, 'active', 'marked refusal must NOT legacy-delete session')
      assert.equal(w.deckMap.get('pub-mv-m').revokedAt, null)
      assert.equal(w.snapshots.has('snap-mv-m'), true)
      assert.equal(w.events.filter((e) => e[0] === 'chatSession.update' && e[1] === 'sess-mv-marked').length, 0)
      assert.equal(w.events.filter((e) => e[0] === 'fetch').length, 0)
    }

    // Unmarked legacy request against OFF server stays 100% unchanged!
    const legacyRes = await sidRoute.DELETE(
      { headers: new Headers() },
      { params: Promise.resolve({ id: 'sess-mv-legacy' }) },
    )
    assert.equal(legacyRes.status, 200)
    assert.equal(legacyRes.body.session.status, 'deleted')
    assert.equal(legacyRes.body.deleted, undefined, 'OFF unmarked legacy response must not change shape')
    assert.equal(w.sessionMap.get('sess-mv-legacy').status, 'deleted')
    assert.equal(w.events.filter((e) => e[0] === 'fetch').length, 0)
  }

  // --- 16c. Server ON: BOTH unmarked (old client) and marked (new client) use guarded deletion ---
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [
        { id: 'sess-on-old', userId: OWNER_A, title: 'Old Client', status: 'active', currentStage: 6, finalPresentationId: 'author-oo' },
        { id: 'sess-on-new', userId: OWNER_A, title: 'New Client', status: 'active', currentStage: 6, finalPresentationId: 'author-on' },
      ],
      decks: [
        { id: 'pub-oo', slug: 'slug-oo', userId: OWNER_A, sessionId: 'sess-on-old', sourcePresentationId: 'author-oo', snapshotPresentationId: 'snap-oo', title: 'Old Client', slideCount: 2, visibility: 'public', version: 0, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null },
        { id: 'pub-on', slug: 'slug-on', userId: OWNER_A, sessionId: 'sess-on-new', sourcePresentationId: 'author-on', snapshotPresentationId: 'snap-on', title: 'New Client', slideCount: 2, visibility: 'public', version: 0, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null },
      ],
      layoutSnapshots: {
        'snap-oo': { id: 'snap-oo', slides: [{}, {}] },
        'snap-on': { id: 'snap-on', slides: [{}, {}] },
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')

    const resOld = await sidRoute.DELETE({ headers: new Headers() }, { params: Promise.resolve({ id: 'sess-on-old' }) })
    assert.equal(resOld.status, 200)
    assert.equal(resOld.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-on-old').status, 'deleted')
    assert.ok(w.deckMap.get('pub-oo').revokedAt, 'ON server must guard unmarked old client')
    assert.equal(w.snapshots.has('snap-oo'), false)

    const resNew = await sidRoute.DELETE({ headers: new Headers({ 'X-Studio-Close-Deck': '1' }) }, { params: Promise.resolve({ id: 'sess-on-new' }) })
    assert.equal(resNew.status, 200)
    assert.equal(resNew.body.deleted, true)
    assert.equal(w.sessionMap.get('sess-on-new').status, 'deleted')
    assert.ok(w.deckMap.get('pub-on').revokedAt, 'ON server must guard marked new client')
    assert.equal(w.snapshots.has('snap-on'), false)
  }

  // --- 16d. closeSession sends X-Studio-Close-Deck: 1 & requires explicit deleted:true (rejects legacy 200); deleteSession stays unmarked ---
  {
    const seenRequests = []
    const responses = [
      { ok: true, status: 200, statusText: 'OK', json: async () => ({ session: { id: 's-mv', status: 'deleted' } }) }, // old server missing deleted:true
      { ok: true, status: 200, statusText: 'OK', json: async () => ({ deleted: 'true', session: { id: 's-mv', status: 'deleted' } }) }, // non-boolean deleted
      { ok: true, status: 200, statusText: 'OK', json: async () => ({}) }, // empty 200
      { ok: true, status: 200, statusText: 'OK', json: async () => ({ deleted: true, session: { id: 's-mv', status: 'deleted' } }) }, // paired server
      { ok: false, status: 503, statusText: 'Service Unavailable', json: async () => ({ error: 'Could not confirm deletion. Please try again.', code: 'CLOSE_DECK_UNAVAILABLE' }) }, // OFF server refusal
      { ok: true, status: 200, statusText: 'OK', json: async () => ({ session: { id: 's-leg', status: 'deleted' } }) }, // legacy deleteSession
    ]
    const makeHook = (uiEnabled) =>
      loadModule('hooks/use-chat-sessions.ts', {
        env: uiEnabled ? { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' } : {},
        deps: {
          react: { useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useCallback: (fn) => fn },
          '@/lib/studio-session-hygiene': { sessionLoadKindForStatus: () => 'error' },
          '@/lib/studio-blank-start-new-session': { STUDIO_BLANK_START_NEW_SESSION_ENABLED: false, browserBlankStartStorage: () => null, forgetBlankStartEverywhere: () => {} },
        },
        globals: {
          fetch: async (url, init = {}) => {
            seenRequests.push({ url, init })
            return responses.shift()
          },
        },
      }).useChatSessions()

    // Even when NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED is unset, closeSession MUST still require deleted:true and send header!
    const hookOff = makeHook(false)
    const rMissingDeleted = await hookOff.closeSession('s-mv')
    assert.equal(rMissingDeleted.kind, 'error', 'closeSession must reject 200 missing deleted:true even if UI flag is unset')
    assert.equal(seenRequests[0].init?.headers?.['X-Studio-Close-Deck'], '1', 'closeSession must send X-Studio-Close-Deck: 1')

    const hookOn = makeHook(true)
    const rStringDeleted = await hookOn.closeSession('s-mv')
    assert.equal(rStringDeleted.kind, 'error', 'closeSession must reject non-boolean deleted: "true"')
    const rEmpty = await hookOn.closeSession('s-mv')
    assert.equal(rEmpty.kind, 'error', 'closeSession must reject empty 200')
    const rConfirmed = await hookOn.closeSession('s-mv')
    assert.equal(rConfirmed.kind, 'deleted', 'closeSession accepts explicit deleted:true')
    const rOffRefused = await hookOn.closeSession('s-mv')
    assert.equal(rOffRefused.kind, 'error')
    assert.equal(rOffRefused.status, 503)
    assert.equal(rOffRefused.message, 'Could not confirm deletion. Please try again.')

    // Legacy deleteSession must remain unmarked (no X-Studio-Close-Deck header)
    const legOk = await hookOff.deleteSession('s-leg')
    assert.equal(legOk, true)
    const legReq = seenRequests[seenRequests.length - 1]
    assert.equal(legReq.init?.headers?.['X-Studio-Close-Deck'], undefined, 'legacy deleteSession must stay unmarked')
  }

  // --- 16e & 16f. >7-day empty closing row retained outside 7-day ghost filter, AND explicit ?status=closing
  //                redacted identically to default list (with zero DeckBinding hydration on closing rows)! ---
  {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    const nowDate = new Date()
    const bindingInputIds = []
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true' },
      sessions: [
        {
          id: 'sess-old-closing',
          userId: OWNER_A,
          title: 'Old Empty Closing',
          status: 'closing',
          currentStage: 6,
          createdAt: thirtyDaysAgo,
          updatedAt: thirtyDaysAgo,
          lastMessageAt: null,
          blankPresentationUrl: `${LAYOUT_URL}/p/blank-old`,
          strawmanPreviewUrl: `${LAYOUT_URL}/p/straw-old`,
          finalPresentationUrl: `${LAYOUT_URL}/p/final-old`,
          blankPresentationId: 'blank-old',
          strawmanPresentationId: 'straw-old',
          finalPresentationId: 'final-old',
          messages: [{ id: 'm-secret', userText: 'private brief text' }],
        },
        {
          id: 'sess-old-ghost',
          userId: OWNER_A,
          title: 'Old Empty Ghost',
          status: 'active',
          currentStage: 1,
          createdAt: thirtyDaysAgo,
          updatedAt: thirtyDaysAgo,
          lastMessageAt: null,
          messages: [],
        },
        {
          id: 'sess-live-active',
          userId: OWNER_A,
          title: 'Recent Active',
          status: 'active',
          currentStage: 6,
          createdAt: nowDate,
          updatedAt: nowDate,
          lastMessageAt: nowDate,
          finalPresentationUrl: `${LAYOUT_URL}/p/final-live`,
          messages: [{ id: 'm-live', userText: 'hello' }],
        },
      ],
    })
    const sessionsListRoute = w.loadRoute('app/api/sessions/route.ts', {
      '@/lib/studio-deck-bindings': {
        isStudioDeckBindingsWriteEnabled: () => true,
        applyDeckBindingsToSessionList: async (_p, _u, rows) => {
          bindingInputIds.push(rows.map((r) => r.id))
          // Simulate DeckBinding injecting viewer URLs on anything passed to it!
          return rows.map((r) => ({ ...r, finalPresentationUrl: `${LAYOUT_URL}/p/bound-${r.id}` }))
        },
        resolveAuthoritativeSlotPresentationId: async (_p, a) => a.legacyPresentationId,
        resolveDeckBindings: async () => ({}),
        deriveViewerUrlsFromBindings: () => ({}),
      },
    })

    // Default list (no status param -> active + closing)
    const defaultRes = await sessionsListRoute.GET({ url: 'https://studio.example.test/api/sessions' })
    assert.equal(defaultRes.status, 200)
    const defaultIds = defaultRes.body.sessions.map((s) => s.id)
    assert.ok(defaultIds.includes('sess-old-closing'), '>7d empty closing row must be retained outside 7-day ghost filter in default list')
    assert.ok(defaultIds.includes('sess-live-active'), 'recent active session stays in default list')
    assert.equal(defaultIds.includes('sess-old-ghost'), false, '>7d empty active ghost session must still be filtered out')
    const closingFromDefault = defaultRes.body.sessions.find((s) => s.id === 'sess-old-closing')

    // Explicit closing list (?status=closing)
    const explicitClosingRes = await sessionsListRoute.GET({ url: 'https://studio.example.test/api/sessions?status=closing' })
    assert.equal(explicitClosingRes.status, 200)
    assert.deepEqual(explicitClosingRes.body.sessions.map((s) => s.id), ['sess-old-closing'], '>7d empty closing row must be retained in explicit ?status=closing list')
    const closingFromExplicit = explicitClosingRes.body.sessions[0]

    // Exact same redaction between default list and explicit closing list!
    assert.deepEqual(plain(closingFromExplicit), plain(closingFromDefault), 'explicit closing list must redact identically to default list')
    assert.equal(closingFromExplicit.blankPresentationUrl, null)
    assert.equal(closingFromExplicit.strawmanPreviewUrl, null)
    assert.equal(closingFromExplicit.finalPresentationUrl, null)
    assert.equal(closingFromExplicit.blankPresentationId, null)
    assert.equal(closingFromExplicit.strawmanPresentationId, null)
    assert.equal(closingFromExplicit.finalPresentationId, null)
    assert.deepEqual(plain(closingFromExplicit.messages), [])
    // Neither call passed any closing row into applyDeckBindingsToSessionList!
    assert.deepEqual(plain(bindingInputIds), [['sess-live-active'], []])
  }
})

// ===========================================================================
// 17. CA2-2552 §B: Strict deleted === true on close path, unconditional Q&A
//     removal call for any PublishedDeck row (404 allowed ONLY without Q&A signs),
//     0 Q&A calls when no PublishedDeck row exists, and plain OFF refusal copy
// ===========================================================================
await check('17. CA2-2552 §B: close path requires deleted === true (rejects 200 false/{}/non-JSON), always calls Q&A removal for any PublishedDeck row (404 OK only with no Q&A signs), 0 calls without PublishedDeck, plain OFF copy', async () => {
  const QA_RETRY_COPY = "We couldn't remove the saved questions yet. Try again."
  const OFF_REFUSAL_COPY = 'Could not confirm deletion. Please try again.'

  // B.3: old technical sentence must not appear anywhere in product code
  for (const rel of [
    'app/api/sessions/[id]/route.ts',
    'hooks/use-chat-sessions.ts',
    'app/(app)/dashboard/page.tsx',
    'components/chat-history-sidebar.tsx',
    'lib/publish/revoke.ts',
  ]) {
    assert.equal(read(rel).includes('Deck deletion requires an updated server'), false, `${rel} must not contain old technical server copy`)
  }
  assert.equal(read('app/api/sessions/[id]/route.ts').includes(OFF_REFUSAL_COPY), true, 'sessions/[id] must use plain OFF refusal copy')

  // --- 17a. PublishedDeck WITH Q&A signs: 200 {deleted:false}, 200 {}, 200 {deleted:'true'}, 200 non-JSON, AND 404 ALL fail closed! ---
  const badResponsesWithSigns = [
    ['200 {deleted: false}', () => ({ ok: true, status: 200, json: async () => ({ deleted: false }), text: async () => '{"deleted":false}' })],
    ['200 {} (missing deleted)', () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' })],
    ['200 {deleted: "true"} (non-boolean)', () => ({ ok: true, status: 200, json: async () => ({ deleted: 'true' }), text: async () => '{"deleted":"true"}' })],
    ['200 non-JSON body', () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token n in JSON') }, text: async () => 'not-json' })],
    ['404 with Q&A signs present', () => ({ ok: false, status: 404, json: async () => ({ detail: 'Not Found' }), text: async () => 'Not Found' })],
    ['500 {deleted: true}', () => ({ ok: false, status: 500, json: async () => ({ deleted: true }), text: async () => '{"deleted":true}' })],
  ]

  for (const [label, responder] of badResponsesWithSigns) {
    let mode = 'bad'
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-b1', userId: OWNER_A, title: 'QA Signs Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-b1' }],
      decks: [{ id: 'pub-b1', slug: 'slug-b1', userId: OWNER_A, sessionId: 'sess-b1', sourcePresentationId: 'author-b1', snapshotPresentationId: 'snap-b1', title: 'QA Signs Deck', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 3 }],
      layoutSnapshots: { 'snap-b1': { id: 'snap-b1', slides: [{}, {}] } },
      qaCorpora: { 'pub-b1': { ready: true } },
      qaDeleteHandler: async (cid) => {
        if (mode === 'bad') return responder()
        w.corpora.delete(cid)
        return { ok: true, status: 200, json: async () => ({ deleted: true }), text: async () => '{"deleted":true}' }
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const failRes = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b1' }) })
    assert.equal(failRes.status, 503, `${label}: must fail closed with 503`)
    assert.equal(failRes.body.code, 'CLEANUP_INCOMPLETE', `${label}: code CLEANUP_INCOMPLETE`)
    assert.equal(failRes.body.qaTornDown, false, `${label}: qaTornDown=false`)
    assert.equal(failRes.body.snapshotDeleted, true, `${label}: snapshot reaped`)
    assert.equal(failRes.body.retryCleanup, true, `${label}: retry card kept`)
    assert.equal(failRes.body.error, QA_RETRY_COPY, `${label}: exact CHIEF retry copy`)
    assert.equal(w.sessionMap.get('sess-b1').status, 'closing', `${label}: session stays closing`)
    assert.equal(w.corpora.has('pub-b1'), true, `${label}: corpus not lost`)
    assert.equal(w.deckMap.get('pub-b1').qaCorpusStatus, 'consent_ready', `${label}: pending Q&A evidence retained`)
    assert.equal(w.deckMap.get('pub-b1').qaCorpusVersion, 3, `${label}: pending Q&A version retained`)

    // Retry once Researcher confirms deleted === true -> clears pending evidence and marks deleted!
    mode = 'ok'
    const okRes = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b1' }) })
    assert.equal(okRes.status, 200, `${label}: retry with deleted:true succeeds`)
    assert.equal(okRes.body.deleted, true)
    assert.equal(okRes.body.qaTornDown, true)
    assert.equal(w.sessionMap.get('sess-b1').status, 'deleted')
    assert.equal(w.corpora.has('pub-b1'), false)
    assert.equal(w.deckMap.get('pub-b1').qaCorpusStatus, 'none')
    assert.equal(w.deckMap.get('pub-b1').qaCorpusVersion, null)
    assert.equal(w.deckMap.get('pub-b1').qaEnabled, false)
  }

  // --- 17b. PublishedDeck with NO Q&A signs (incl. after PATCH qaEnabled=false): ALWAYS makes 1 Q&A call! ---
  // 17b-1: Real PATCH qaEnabled=false cleared row signs while corpus stayed on Researcher -> DELETE still calls Researcher & removes it!
  {
    let qaCalls = 0
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-b2-patch', userId: OWNER_A, title: 'QA Turned Off Earlier', status: 'active', currentStage: 6, finalPresentationId: 'author-b2p' }],
      decks: [{ id: 'pub-b2p', slug: 'slug-b2p', userId: OWNER_A, sessionId: 'sess-b2-patch', sourcePresentationId: 'author-b2p', snapshotPresentationId: 'snap-b2p', title: 'QA Turned Off Earlier', slideCount: 2, visibility: 'public', version: 2, revokedAt: null, staleSnapshotIds: [], qaEnabled: true, qaAutoAnswer: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 2 }],
      layoutSnapshots: { 'snap-b2p': { id: 'snap-b2p', slides: [{}, {}] } },
      qaCorpora: { 'pub-b2p': { ready: true } },
      qaDeleteHandler: async (cid) => {
        qaCalls += 1
        w.corpora.delete(cid)
        return { ok: true, status: 200, json: async () => ({ deleted: true }), text: async () => '{"deleted":true}' }
      },
    })
    const slugRoute = w.loadRoute('app/api/publish/[slug]/route.ts')
    const patchRes = await slugRoute.PATCH(
      { headers: new Headers(), json: async () => ({ qaEnabled: false }) },
      { params: Promise.resolve({ slug: 'slug-b2p' }) },
    )
    assert.equal(patchRes.status, 200)
    const rowAfterPatch = w.deckMap.get('pub-b2p')
    assert.equal(rowAfterPatch.qaEnabled, false)
    assert.equal(rowAfterPatch.qaCorpusStatus, 'none')
    assert.equal(rowAfterPatch.qaCorpusVersion, null)
    assert.equal(w.corpora.has('pub-b2p'), true, 'PATCH qaEnabled=false left old corpus on Researcher')

    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const delRes = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b2-patch' }) })
    assert.equal(delRes.status, 200)
    assert.equal(delRes.body.deleted, true)
    assert.equal(delRes.body.qaTornDown, true)
    assert.equal(qaCalls, 1, 'close path MUST still make the 1 Q&A removal call after PATCH qaEnabled=false')
    assert.equal(w.corpora.has('pub-b2p'), false, 'old corpus removed on close')
    assert.equal(w.sessionMap.get('sess-b2-patch').status, 'deleted')
  }

  // 17b-2: PublishedDeck with NO Q&A signs: 404 counts as "nothing there" (OK) AND 200 {deleted: true} counts as OK!
  for (const [label, status, body] of [
    ['404 (service without Q&A route)', 404, { detail: 'Not Found' }],
    ['200 {deleted: true}', 200, { deleted: true }],
  ]) {
    let qaCalls = 0
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-b2-ok', userId: OWNER_A, title: 'No QA Signs', status: 'active', currentStage: 6, finalPresentationId: 'author-b2ok' }],
      decks: [{ id: 'pub-b2ok', slug: 'slug-b2ok', userId: OWNER_A, sessionId: 'sess-b2-ok', sourcePresentationId: 'author-b2ok', snapshotPresentationId: 'snap-b2ok', title: 'No QA Signs', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-b2ok': { id: 'snap-b2ok', slides: [{}, {}] } },
      qaDeleteHandler: async () => {
        qaCalls += 1
        return { ok: status === 200, status, json: async () => body, text: async () => JSON.stringify(body) }
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b2-ok' }) })
    assert.equal(res.status, 200, `${label}: no-signs PublishedDeck succeeds`)
    assert.equal(res.body.deleted, true)
    assert.equal(res.body.qaTornDown, true)
    assert.equal(qaCalls, 1, `${label}: always makes exactly 1 Q&A removal call`)
    assert.equal(w.sessionMap.get('sess-b2-ok').status, 'deleted')
  }

  // 17b-3: PublishedDeck with NO Q&A signs: every other failure (500, 503, network, 200 {deleted:false}, 200 {}, 200 non-JSON, missing config) -> 503 CLEANUP_INCOMPLETE + retry card kept!
  const noSignFailures = [
    ['500 error', () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }), text: async () => 'boom' })],
    ['503 error', () => ({ ok: false, status: 503, json: async () => ({ error: 'unavailable' }), text: async () => 'unavailable' })],
    ['network error', () => { throw new Error('ECONNREFUSED') }],
    ['200 {deleted: false}', () => ({ ok: true, status: 200, json: async () => ({ deleted: false }), text: async () => '{"deleted":false}' })],
    ['200 {} (missing deleted)', () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' })],
    ['200 non-JSON', () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad json') }, text: async () => 'not-json' })],
  ]
  for (const [label, responder] of noSignFailures) {
    let qaCalls = 0
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-b2-fail', userId: OWNER_A, title: 'No Signs Fail', status: 'active', currentStage: 6, finalPresentationId: 'author-b2f' }],
      decks: [{ id: 'pub-b2f', slug: 'slug-b2f', userId: OWNER_A, sessionId: 'sess-b2-fail', sourcePresentationId: 'author-b2f', snapshotPresentationId: 'snap-b2f', title: 'No Signs Fail', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-b2f': { id: 'snap-b2f', slides: [{}, {}] } },
      qaDeleteHandler: async () => {
        qaCalls += 1
        return responder()
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b2-fail' }) })
    assert.equal(res.status, 503, `no-signs ${label}: must fail closed with 503`)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.qaTornDown, false)
    assert.equal(res.body.retryCleanup, true)
    assert.equal(res.body.error, QA_RETRY_COPY)
    assert.equal(qaCalls, 1, `no-signs ${label}: attempted 1 Q&A call`)
    assert.equal(w.sessionMap.get('sess-b2-fail').status, 'closing', `no-signs ${label}: retry card kept`)
  }

  // Missing Researcher config on PublishedDeck with NO Q&A signs -> 503 CLEANUP_INCOMPLETE, retry card kept!
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false', RESEARCHER_SERVICE_URL: '', KNOWLEDGE_SERVICE_URL: '' },
      sessions: [{ id: 'sess-b2-nocfg', userId: OWNER_A, title: 'No Signs NoCfg', status: 'active', currentStage: 6, finalPresentationId: 'author-b2nc' }],
      decks: [{ id: 'pub-b2nc', slug: 'slug-b2nc', userId: OWNER_A, sessionId: 'sess-b2-nocfg', sourcePresentationId: 'author-b2nc', snapshotPresentationId: 'snap-b2nc', title: 'No Signs NoCfg', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-b2nc': { id: 'snap-b2nc', slides: [{}, {}] } },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts', {
      '@/lib/publish/service-urls': {
        getLayoutServiceBaseUrl: () => LAYOUT_URL,
        getPublicLayoutBaseUrl: () => LAYOUT_URL,
        getDownloadServiceUrl: () => 'https://downloads.example.test',
        getResearcherBaseUrl: () => { throw new Error('RESEARCHER_SERVICE_URL missing') },
      },
    })
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b2-nocfg' }) })
    assert.equal(res.status, 503, 'no-signs missing Researcher config must fail closed with 503')
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.qaTornDown, false)
    assert.equal(res.body.retryCleanup, true)
    assert.equal(res.body.error, QA_RETRY_COPY)
    assert.equal(w.sessionMap.get('sess-b2-nocfg').status, 'closing')
  }

  // --- 17c. Session with NO PublishedDeck row at all STILL makes 0 Q&A calls even with Researcher config missing ---
  {
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-no-pub', userId: OWNER_A, title: 'Unpublished Deck', status: 'active', currentStage: 6, finalPresentationId: 'author-np' }],
      decks: [],
    })
    let researcherRead = 0
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts', {
      '@/lib/publish/service-urls': {
        getLayoutServiceBaseUrl: () => LAYOUT_URL,
        getPublicLayoutBaseUrl: () => LAYOUT_URL,
        getDownloadServiceUrl: () => 'https://downloads.example.test',
        getResearcherBaseUrl: () => { researcherRead += 1; throw new Error('must not be called') },
      },
    })
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-no-pub' }) })
    assert.equal(res.status, 200)
    assert.equal(res.body.deleted, true)
    assert.equal(res.body.qaTornDown, true)
    assert.equal(researcherRead, 0, 'session without PublishedDeck row makes 0 Q&A calls')
    assert.equal(w.events.filter((e) => e[0] === 'fetch' && e[2].includes('/qa/corpus/')).length, 0)
  }
})

// ===========================================================================
// 18. D1 regression: legacy PublishedDeck with PostgreSQL @default(true)
//     qaAutoAnswer:true and no real Q&A signs (qaEnabled:false, status:'none',
//     version:null) accepts 404 -> 200 deleted, still fails closed on 500/false
// ===========================================================================
await check('18. D1 regression: legacy PublishedDeck {qaEnabled:false, qaAutoAnswer:true, qaCorpusStatus:"none", qaCorpusVersion:null} treats 404 as nothing there (200 deleted) while 500 and 200 {deleted:false} fail closed (503 CLEANUP_INCOMPLETE)', async () => {
  const QA_RETRY_COPY = "We couldn't remove the saved questions yet. Try again."

  for (const [label, status, body] of [
    ['404 (service without Q&A route)', 404, { detail: 'Not Found' }],
    ['200 {deleted: true}', 200, { deleted: true }],
  ]) {
    let qaCalls = 0
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-d1-ok', userId: OWNER_A, title: 'Legacy AutoAnswer Default', status: 'active', currentStage: 6, finalPresentationId: 'author-d1ok' }],
      decks: [{ id: 'pub-d1ok', slug: 'slug-d1ok', userId: OWNER_A, sessionId: 'sess-d1-ok', sourcePresentationId: 'author-d1ok', snapshotPresentationId: 'snap-d1ok', title: 'Legacy AutoAnswer Default', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaAutoAnswer: true, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-d1ok': { id: 'snap-d1ok', slides: [{}, {}] } },
      qaDeleteHandler: async () => {
        qaCalls += 1
        return { ok: status === 200, status, json: async () => body, text: async () => JSON.stringify(body) }
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d1-ok' }) })
    assert.equal(res.status, 200, `legacy qaAutoAnswer:true + ${label} must succeed with 200`)
    assert.equal(res.body.deleted, true)
    assert.equal(res.body.qaTornDown, true)
    assert.equal(qaCalls, 1, `legacy qaAutoAnswer:true + ${label} still makes 1 Q&A removal call`)
    assert.equal(w.sessionMap.get('sess-d1-ok').status, 'deleted')
  }

  for (const [label, responder] of [
    ['500 error', () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }), text: async () => 'boom' })],
    ['200 {deleted: false}', () => ({ ok: true, status: 200, json: async () => ({ deleted: false }), text: async () => '{"deleted":false}' })],
  ]) {
    let qaCalls = 0
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-d1-fail', userId: OWNER_A, title: 'Legacy AutoAnswer Fail', status: 'active', currentStage: 6, finalPresentationId: 'author-d1f' }],
      decks: [{ id: 'pub-d1f', slug: 'slug-d1f', userId: OWNER_A, sessionId: 'sess-d1-fail', sourcePresentationId: 'author-d1f', snapshotPresentationId: 'snap-d1f', title: 'Legacy AutoAnswer Fail', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaAutoAnswer: true, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-d1f': { id: 'snap-d1f', slides: [{}, {}] } },
      qaDeleteHandler: async () => {
        qaCalls += 1
        return responder()
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts')
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-d1-fail' }) })
    assert.equal(res.status, 503, `legacy qaAutoAnswer:true + ${label} must fail closed with 503`)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.qaTornDown, false)
    assert.equal(res.body.retryCleanup, true)
    assert.equal(res.body.error, QA_RETRY_COPY)
    assert.equal(qaCalls, 1)
    assert.equal(w.sessionMap.get('sess-d1-fail').status, 'closing')
  }
})

// ===========================================================================
// 19. CA2-2563 §B.1: 10-second timeout (10_000 ms) on Researcher Q&A corpus
//     DELETE in deleteQaCorpusForClose (aborts hanging fetch, cleans up timer,
//     returns 503 CLEANUP_INCOMPLETE + exact retry copy + retry card kept)
// ===========================================================================
await check('19. CA2-2563 §B.1: deleteQaCorpusForClose aborts hanging Researcher DELETE at 10_000 ms, cleans timer, returns 503 CLEANUP_INCOMPLETE with retry card & exact copy', async () => {
  const QA_RETRY_COPY = "We couldn't remove the saved questions yet. Try again."

  function makeFakeClock() {
    let now = 0
    let nextId = 1
    const timers = new Map()
    const scheduled = []
    return {
      setTimeout(fn, delay = 0, ...args) {
        const id = nextId++
        const ms = Number(delay) || 0
        const entry = { id, fn, args, delay: ms, fireAt: now + ms, cleared: false }
        timers.set(id, entry)
        scheduled.push(entry)
        return id
      },
      clearTimeout(id) {
        const entry = timers.get(id)
        if (entry) {
          entry.cleared = true
          timers.delete(id)
        }
      },
      advance(ms) {
        now += ms
        while (true) {
          const due = [...timers.values()]
            .filter((t) => !t.cleared && t.fireAt <= now)
            .sort((a, b) => a.fireAt - b.fireAt || a.id - b.id)
          if (due.length === 0) break
          const t = due[0]
          timers.delete(t.id)
          t.fn(...t.args)
        }
      },
      activeTimers() {
        return timers.size
      },
      scheduled,
    }
  }

  const flushMicrotasks = async () => {
    for (let i = 0; i < 10; i += 1) {
      await new Promise((resolve) => setImmediate(resolve))
    }
  }

  // 19a & 19b: Hanging Researcher DELETE for BOTH a PublishedDeck WITH Q&A signs AND a legacy PublishedDeck WITHOUT Q&A signs
  for (const scenario of [
    {
      label: 'with Q&A signs',
      sessionId: 'sess-b1-to-qa',
      deckId: 'pub-b1-to-qa',
      slug: 'slug-b1-to-qa',
      snapId: 'snap-b1-to-qa',
      authorId: 'author-b1-to-qa',
      deckFields: { qaEnabled: true, qaAutoAnswer: true, qaCorpusStatus: 'consent_ready', qaCorpusVersion: 4 },
      retryReply: { ok: true, status: 200, json: async () => ({ deleted: true }), text: async () => '{"deleted":true}' },
    },
    {
      label: 'without Q&A signs (legacy qaAutoAnswer:true)',
      sessionId: 'sess-b1-to-noqa',
      deckId: 'pub-b1-to-noqa',
      slug: 'slug-b1-to-noqa',
      snapId: 'snap-b1-to-noqa',
      authorId: 'author-b1-to-noqa',
      deckFields: { qaEnabled: false, qaAutoAnswer: true, qaCorpusStatus: 'none', qaCorpusVersion: null },
      retryReply: { ok: false, status: 404, json: async () => ({ detail: 'Not Found' }), text: async () => 'Not Found' },
    },
  ]) {
    const clock = makeFakeClock()
    let mode = 'hang'
    let capturedSignal = null
    let qaCalls = 0
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: scenario.sessionId, userId: OWNER_A, title: `Timeout ${scenario.label}`, status: 'active', currentStage: 6, finalPresentationId: scenario.authorId }],
      decks: [{ id: scenario.deckId, slug: scenario.slug, userId: OWNER_A, sessionId: scenario.sessionId, sourcePresentationId: scenario.authorId, snapshotPresentationId: scenario.snapId, title: `Timeout ${scenario.label}`, slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], ...scenario.deckFields }],
      layoutSnapshots: { [scenario.snapId]: { id: scenario.snapId, slides: [{}, {}] } },
      qaCorpora: scenario.deckFields.qaEnabled ? { [scenario.deckId]: { ready: true } } : {},
      qaDeleteHandler: (_cid, _u, init) => {
        qaCalls += 1
        capturedSignal = init?.signal ?? null
        if (mode === 'hang') {
          return new Promise((_resolve, reject) => {
            if (!init?.signal) return
            const onAbort = () => {
              const err = new Error('The operation was aborted')
              err.name = 'AbortError'
              reject(err)
            }
            if (init.signal.aborted) {
              onAbort()
              return
            }
            init.signal.addEventListener('abort', onAbort, { once: true })
          })
        }
        w.corpora.delete(scenario.deckId)
        return Promise.resolve(scenario.retryReply)
      },
    })
    const sidRoute = w.loadRoute('app/api/sessions/[id]/route.ts', {}, {
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
    })

    let settled = false
    const delPromise = sidRoute.DELETE({}, { params: Promise.resolve({ id: scenario.sessionId }) }).then((res) => {
      settled = true
      return res
    })
    await flushMicrotasks()

    assert.equal(qaCalls, 1, `${scenario.label}: Researcher DELETE called once`)
    assert.ok(capturedSignal && typeof capturedSignal.addEventListener === 'function', `${scenario.label}: Researcher DELETE fetch MUST receive an AbortSignal`)
    assert.equal(capturedSignal.aborted, false, `${scenario.label}: signal not aborted before timeout`)
    assert.ok(
      clock.scheduled.some((t) => t.delay === 10_000),
      `${scenario.label}: MUST schedule exact 10_000 ms timeout (saw delays: ${clock.scheduled.map((t) => t.delay).join(',')})`,
    )

    // At 9_999 ms: still waiting, NOT aborted yet
    clock.advance(9_999)
    await flushMicrotasks()
    assert.equal(settled, false, `${scenario.label}: must not abort before 10_000 ms`)
    assert.equal(capturedSignal.aborted, false, `${scenario.label}: signal still active at 9_999 ms`)

    // At 10_000 ms: aborts fetch and fails closed identically to any other Q&A failure!
    clock.advance(1)
    await flushMicrotasks()
    const failRes = await delPromise
    assert.equal(settled, true)
    assert.equal(capturedSignal.aborted, true, `${scenario.label}: fetch signal aborted at 10_000 ms`)
    assert.equal(failRes.status, 503, `${scenario.label}: timeout returns 503`)
    assert.equal(failRes.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(failRes.body.qaTornDown, false)
    assert.equal(failRes.body.snapshotDeleted, true)
    assert.equal(failRes.body.retryCleanup, true)
    assert.equal(failRes.body.error, QA_RETRY_COPY)
    assert.equal(w.sessionMap.get(scenario.sessionId).status, 'closing', `${scenario.label}: session stays closing (retry card kept)`)
    assert.equal(clock.activeTimers(), 0, `${scenario.label}: timeout timer cleared in finally`)
    if (scenario.deckFields.qaEnabled) {
      assert.equal(w.deckMap.get(scenario.deckId).qaCorpusStatus, 'consent_ready', 'pending Q&A status preserved on timeout')
      assert.equal(w.deckMap.get(scenario.deckId).qaCorpusVersion, 4, 'pending Q&A version preserved on timeout')
      assert.equal(w.deckMap.get(scenario.deckId).qaEnabled, true, 'qaEnabled preserved on timeout')
    }

    // Retry once Researcher responds promptly -> succeeds & clears timer in finally!
    mode = 'ok'
    const okRes = await sidRoute.DELETE({}, { params: Promise.resolve({ id: scenario.sessionId }) })
    assert.equal(okRes.status, 200, `${scenario.label}: retry succeeds once Researcher responds`)
    assert.equal(okRes.body.deleted, true)
    assert.equal(okRes.body.qaTornDown, true)
    assert.equal(w.sessionMap.get(scenario.sessionId).status, 'deleted')
    assert.equal(clock.activeTimers(), 0, `${scenario.label}: timer cleared in finally on fast success`)
  }

  // 19c: Missing Researcher config throws before fetch -> timer still cleaned up, 0 leaked timers, 503 CLEANUP_INCOMPLETE
  {
    const clock = makeFakeClock()
    const w = makeServerWorld({
      env: { STUDIO_CLOSE_DECK_ENABLED: 'true', PUBLIC_QA_ENABLED: 'false' },
      sessions: [{ id: 'sess-b1-nocfg', userId: OWNER_A, title: 'Timeout NoCfg', status: 'active', currentStage: 6, finalPresentationId: 'author-b1nc' }],
      decks: [{ id: 'pub-b1nc', slug: 'slug-b1nc', userId: OWNER_A, sessionId: 'sess-b1-nocfg', sourcePresentationId: 'author-b1nc', snapshotPresentationId: 'snap-b1nc', title: 'Timeout NoCfg', slideCount: 2, visibility: 'public', version: 1, revokedAt: null, staleSnapshotIds: [], qaEnabled: false, qaCorpusStatus: 'none', qaCorpusVersion: null }],
      layoutSnapshots: { 'snap-b1nc': { id: 'snap-b1nc', slides: [{}, {}] } },
    })
    const sidRoute = w.loadRoute(
      'app/api/sessions/[id]/route.ts',
      {
        '@/lib/publish/service-urls': {
          getLayoutServiceBaseUrl: () => LAYOUT_URL,
          getPublicLayoutBaseUrl: () => LAYOUT_URL,
          getDownloadServiceUrl: () => 'https://downloads.example.test',
          getResearcherBaseUrl: () => { throw new Error('RESEARCHER_SERVICE_URL missing') },
        },
      },
      { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout },
    )
    const res = await sidRoute.DELETE({}, { params: Promise.resolve({ id: 'sess-b1-nocfg' }) })
    assert.equal(res.status, 503)
    assert.equal(res.body.code, 'CLEANUP_INCOMPLETE')
    assert.equal(res.body.error, QA_RETRY_COPY)
    assert.equal(clock.activeTimers(), 0, 'missing Researcher config leaks 0 timers')
  }
})

// ===========================================================================
// 20. CA2-2569 §A (REPAIR-GEMINI-C.md L22-31): count-based delete dialog
//     (1 & 3 in Sidebar, 1 on Dashboard, BOTH fallbacks, exact OFF controls,
//      Cancel = 0 requests, pending lock, Confirm once per selected deck)
// ===========================================================================
await check('20. CA2-2569 §A: count-based delete dialog (Sidebar 1 & 3, Dashboard 1, fallbacks, exact OFF controls, Cancel = 0 requests, pending lock, Confirm once per selected deck)', async () => {
  // Obsolete CA2-2566 §C & original copy must not appear in any of the 3 UI files
  for (const rel of ['hooks/use-chat-sessions.ts', 'components/chat-history-sidebar.tsx', 'app/(app)/dashboard/page.tsx']) {
    const src = read(rel)
    assert.equal(src.includes(WITHDRAWN_CONFIRM_COPY), false, `${rel} must not contain withdrawn CA2-2566 §C wording`)
    assert.equal(
      src.includes('Delete this deck and end its public link? Stop any active build first.'),
      false,
      `${rel} must not contain obsolete pre-CA2-2566 wording`,
    )
  }

  const realHookMod = loadModule('hooks/use-chat-sessions.ts', {
    env: { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: 'true' },
    deps: {
      react: { useState: (v) => [typeof v === 'function' ? v() : v, () => {}], useCallback: (fn) => fn },
      '@/lib/studio-session-hygiene': { sessionLoadKindForStatus: () => 'error' },
      '@/lib/studio-blank-start-new-session': {
        STUDIO_BLANK_START_NEW_SESSION_ENABLED: false,
        browserBlankStartStorage: () => null,
        forgetBlankStartEverywhere: () => {},
      },
    },
  })
  assert.deepEqual(plain(realHookMod.getCloseDeckConfirmContent(1)), CONFIRM_ONE)
  assert.deepEqual(plain(realHookMod.getCloseDeckConfirmContent(3)), CONFIRM_THREE)

  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  const nodes = (v) => (Array.isArray(v) ? v.flatMap(nodes) : !v || typeof v !== 'object' ? [] : [v, ...nodes(v.props?.children)])
  const textOf = (v) => (Array.isArray(v) ? v.map(textOf).join('') : v === null || v === undefined || typeof v === 'boolean' ? '' : typeof v === 'object' ? textOf(v.props?.children) : String(v))

  const sidebarSrc = read('components/chat-history-sidebar.tsx')
  const sidebarStateNames = [...sidebarSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
  const dashSrc = read('app/(app)/dashboard/page.tsx')
  const dashStateNames = [...dashSrc.matchAll(/const \[(\w+),\s*\w+\]\s*=\s*useState/g)].map((m) => m[1])
  const stubComp = (name) => name

  const mountSidebar = ({ flagValue, omitHelper = false }) => {
    const state = {}
    let cur = 0
    const closeCalls = []
    const deleteCalls = []
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', ...(flagValue !== undefined ? { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: flagValue } : {}) }
    const mod = loadModule('components/chat-history-sidebar.tsx', {
      env,
      deps: {
        react: {
          useState(initial) {
            const name = sidebarStateNames[cur++]
            if (!(name in state)) state[name] = typeof initial === 'function' ? initial() : initial
            return [state[name], (v) => { state[name] = typeof v === 'function' ? v(state[name]) : v }]
          },
          useEffect() {},
        },
        'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
        'lucide-react': Object.fromEntries(['X', 'Plus', 'Search', 'CheckSquare', 'Trash2', 'Check', 'Loader2', 'MessageSquare'].map((n) => [n, n])),
        '@/hooks/use-chat-sessions': {
          ...(omitHelper
            ? {}
            : {
                CLOSE_DECK_CONFIRM_COPY: realHookMod.CLOSE_DECK_CONFIRM_COPY,
                getCloseDeckConfirmContent: realHookMod.getCloseDeckConfirmContent,
              }),
          useChatSessions: () => ({
            loading: false,
            loadSessions: async () => null,
            deleteSession: async (id) => {
              deleteCalls.push(id)
              return true
            },
            closeSession: async (id) => {
              closeCalls.push(id)
              return { kind: 'deleted', session: { id, status: 'deleted' } }
            },
            stopAndCloseSession: async () => ({ kind: 'deleted' }),
          }),
        },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A } }) },
        '@/hooks/use-toast': { useToast: () => ({ toast() {} }) },
        '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
        './session-list-item': { SessionListItem: 'SessionListItem' },
        './ui/button': { Button: 'Button' },
        './ui/input': { Input: 'Input' },
        './ui/checkbox': { Checkbox: 'Checkbox' },
        './delete-confirm-modal': { DeleteConfirmModal: 'DeleteConfirmModal' },
        '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
        './ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogCancel', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, n])),
        './studio-session-history.css': {},
      },
      globals: { sessionStorage: { removeItem() {} } },
    })
    const render = (overrides) => {
      if (overrides) Object.assign(state, overrides)
      cur = 0
      return mod.ChatHistorySidebar({ isOpen: true, currentSessionId: 'other', onClose() {}, onSessionSelect() {}, onNewChat() {} })
    }
    return { state, closeCalls, deleteCalls, render }
  }

  const mountDashboard = ({ flagValue, omitHelper = false }) => {
    const state = {}
    const refs = {}
    let sCur = 0
    let rCur = 0
    const closeCalls = []
    const deleteCalls = []
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', ...(flagValue !== undefined ? { NEXT_PUBLIC_STUDIO_CLOSE_DECK_ENABLED: flagValue } : {}) }
    const mod = loadModule('app/(app)/dashboard/page.tsx', {
      env,
      deps: {
        react: {
          useState(initial) {
            const name = dashStateNames[sCur++]
            if (!(name in state)) state[name] = typeof initial === 'function' ? initial() : initial
            return [state[name], (v) => { state[name] = typeof v === 'function' ? v(state[name]) : v }]
          },
          useEffect() {},
          useCallback: (fn) => fn,
          useRef(initial) {
            const idx = rCur++
            if (!(idx in refs)) refs[idx] = { current: initial }
            return refs[idx]
          },
        },
        'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: OWNER_A, email: OWNER_EMAIL, name: 'Alpha', tier: 'pro' }, isLoading: false }) },
        '@/hooks/use-chat-sessions': {
          ...(omitHelper
            ? {}
            : {
                CLOSE_DECK_CONFIRM_COPY: realHookMod.CLOSE_DECK_CONFIRM_COPY,
                getCloseDeckConfirmContent: realHookMod.getCloseDeckConfirmContent,
              }),
          useChatSessions: () => ({
            loadSessions: async () => null,
            deleteSession: async (id) => {
              deleteCalls.push(id)
              return true
            },
            closeSession: async (id) => {
              closeCalls.push(id)
              return { kind: 'deleted', session: { id, status: 'deleted' } }
            },
            stopAndCloseSession: async () => ({ kind: 'deleted' }),
          }),
        },
        '@/hooks/use-session-cache': { sessionCacheKey: (o, i) => `${o}:${i}`, sessionMetadataCacheKey: (o, i) => `${o}:m:${i}` },
        '@/lib/last-builder-session': { lastBuilderSessionKey: (o) => `last:${o}` },
        '@/components/ui/alert-dialog': Object.fromEntries(['AlertDialog', 'AlertDialogAction', 'AlertDialogCancel', 'AlertDialogContent', 'AlertDialogDescription', 'AlertDialogFooter', 'AlertDialogHeader', 'AlertDialogTitle'].map((n) => [n, stubComp(n)])),
        '@/components/ui/button': { Button: 'Button' },
        '@/components/ui/card': Object.fromEntries(['Card', 'CardContent', 'CardDescription', 'CardHeader', 'CardTitle'].map((n) => [n, stubComp(n)])),
        '@/components/ui/badge': { Badge: 'Badge' },
        '@/components/ui/input': { Input: 'Input' },
        '@/components/ui/dropdown-menu': Object.fromEntries(['DropdownMenu', 'DropdownMenuContent', 'DropdownMenuItem', 'DropdownMenuTrigger'].map((n) => [n, stubComp(n)])),
        '@/components/ui/tabs': Object.fromEntries(['Tabs', 'TabsList', 'TabsTrigger', 'TabsContent'].map((n) => [n, stubComp(n)])),
        'lucide-react': Object.fromEntries(['Plus', 'Search', 'Filter', 'MoreVertical', 'Sparkles', 'Calendar', 'Users', 'Crown', 'Folder', 'Tag', 'X', 'ChevronDown', 'LayoutGrid', 'List', 'Loader2', 'RefreshCw'].map((n) => [n, stubComp(n)])),
        'next/link': { default: 'Link' },
        '@/components/studio-intro-replay': { StudioIntroReplay: 'StudioIntroReplay' },
        'next/navigation': { useRouter: () => ({ push() {} }) },
        '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: {}, getLayoutServiceUrl: () => LAYOUT_URL },
        '@/lib/layout-viewer-url-policy': { evaluateLayoutViewerUrl: () => ({ status: 'allowed', url: `${LAYOUT_URL}/p/x` }) },
        '@/lib/present-view-only': { viewOnlyIfEnabled: (u) => u },
        '@/lib/studio-deck-cards': { deckCardDescription: (_t, d) => d, deckCardStatusLabel: (p) => p.status },
        '@/lib/studio-deck-card-count': { studioDeckCardCountLabel: (c) => `${c} slides`, studioDeckCardPreviewUrl: (p) => p.finalPresentationUrl },
        '@/lib/studio-create-word': { studioCreateLabel: (_u, o) => o },
        '@/lib/studio-deck-title': { studioDeckShownTitle: (t) => t, studioDeckTitleProps: () => ({}) },
        '@/lib/studio-template-display-name': { studioTemplateDisplayName: (t) => t },
        '@/hooks/use-toast': { toast() {} },
        '@/lib/studio-duplicate-deck': { duplicateTargetFor: () => ({ ok: false, reason: 'off' }), runDuplicateDeck: async () => null },
        '@/lib/studio-layout-viewer-ticket': { isStudioLayoutTicketEnabled: () => false },
        '@/hooks/use-studio-deck-card-thumbnail': { useStudioDeckCardThumbnail: () => null },
        '@/lib/studio-deck-tabs-honest': { STUDIO_DECK_TABS_HONEST_ENABLED: false, deckBuiltTabLabel: () => 'Completed' },
        '@/hooks/use-studio-deck-card-rehome': { useStudioDeckCardRehome: () => ({ url: null, pending: false, boxRef: null }), useStudioDeckRehomeVersion: () => 0, studioDeckRehomeDecision: () => ({ status: 'allowed' }) },
      },
      globals: { sessionStorage: { removeItem() {} }, localStorage: { getItem: () => null, removeItem() {} } },
    })
    const render = (overrides) => {
      if (overrides) Object.assign(state, overrides)
      sCur = 0
      rCur = 0
      const rootEl = mod.default()
      return rootEl.type(rootEl.props)
    }
    return { state, refs, closeCalls, deleteCalls, render }
  }

  const threeSessions = [
    { id: 's-1', title: 'Deck 1', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'active', isFavorite: false, messages: [] },
    { id: 's-2', title: 'Deck 2', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'active', isFavorite: false, messages: [] },
    { id: 's-3', title: 'Deck 3', createdAt: '2027-01-01T00:00:00Z', updatedAt: '2027-01-01T00:00:00Z', lastMessageAt: null, currentStage: 6, status: 'active', isFavorite: false, messages: [] },
  ]

  // --- 20a. Sidebar ON (both real shared helper & fallback) for count 1 and count 3 ---
  for (const omitHelper of [false, true]) {
    const mode = omitHelper ? 'fallback' : 'shared'
    const sb = mountSidebar({ flagValue: 'true', omitHelper })

    // Count 1 (single-row delete)
    let tree = sb.render({ sessions: threeSessions.map((s) => ({ ...s })), totalSessionCount: 3 })
    const triggers = nodes(tree).filter((n) => n.props?.['data-studio-close-deck-trigger'] === 'true')
    assert.equal(triggers.length, 3, `Sidebar (${mode}): 3 row delete triggers`)
    triggers[0].props.onClick({ stopPropagation() {} })
    tree = sb.render()

    const dlg = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.ok(dlg, `Sidebar count=1 (${mode}): dialog open`)
    assert.equal(textOf(nodes(dlg).find((n) => n.type === 'AlertDialogTitle')), CONFIRM_ONE.title, `Sidebar count=1 (${mode}) title`)
    assert.equal(
      textOf(nodes(dlg).find((n) => n.props?.['data-studio-close-deck-description'] === 'true')),
      CONFIRM_ONE.description,
      `Sidebar count=1 (${mode}) description`,
    )
    const confirmBtn1 = nodes(dlg).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true')
    const cancelBtn1 = nodes(dlg).find((n) => n.type === 'Button' && textOf(n) === 'Cancel')
    assert.equal(textOf(confirmBtn1), CONFIRM_ONE.action, `Sidebar count=1 (${mode}) action`)
    assert.ok(cancelBtn1, `Sidebar count=1 (${mode}) Cancel button`)

    // Cancel makes 0 requests and closes dialog
    cancelBtn1.props.onClick()
    assert.equal(sb.state.closeConfirmIds, null, `Sidebar count=1 (${mode}) Cancel closes dialog`)
    assert.equal(sb.closeCalls.length, 0, `Sidebar count=1 (${mode}) Cancel makes 0 close requests`)
    assert.equal(sb.deleteCalls.length, 0, `Sidebar count=1 (${mode}) Cancel makes 0 legacy delete requests`)

    // Re-open count=1 -> pending lock disables Cancel & Confirm and shows Deleting…
    tree = sb.render({ closeConfirmIds: ['s-1'], isClosingConfirm: true, deletionProgress: { current: 1, total: 1 } })
    const dlgPending1 = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.equal(nodes(dlgPending1).find((n) => n.type === 'Button' && textOf(n) === 'Cancel').props.disabled, true, `Sidebar count=1 (${mode}) pending locks Cancel`)
    const confirmPending1 = nodes(dlgPending1).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true')
    assert.equal(confirmPending1.props.disabled, true, `Sidebar count=1 (${mode}) pending locks Confirm`)
    assert.equal(textOf(confirmPending1), 'Deleting…', `Sidebar count=1 (${mode}) pending label`)
    dlgPending1.props.onOpenChange(false)
    assert.deepEqual(plain(sb.state.closeConfirmIds), ['s-1'], `Sidebar count=1 (${mode}) pending blocks dismiss`)

    // Confirm once for count=1 -> exactly 1 closeSession call
    tree = sb.render({ closeConfirmIds: ['s-1'], isClosingConfirm: false })
    await nodes(tree).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true').props.onClick({ preventDefault() {} })
    assert.deepEqual(sb.closeCalls, ['s-1'], `Sidebar count=1 (${mode}) Confirm calls closeSession once`)
    assert.equal(sb.deleteCalls.length, 0)

    // Count 3 (bulk selection)
    const sb3 = mountSidebar({ flagValue: 'true', omitHelper })
    tree = sb3.render({
      sessions: threeSessions.map((s) => ({ ...s })),
      totalSessionCount: 3,
      isSelectionMode: true,
      selectedIds: new Set(['s-1', 's-2', 's-3']),
    })
    nodes(tree).find((n) => n.type === 'Button' && textOf(n).includes('Delete Selected')).props.onClick()
    tree = sb3.render()

    const dlg3 = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.ok(dlg3, `Sidebar count=3 (${mode}): dialog open`)
    assert.equal(textOf(nodes(dlg3).find((n) => n.type === 'AlertDialogTitle')), CONFIRM_THREE.title, `Sidebar count=3 (${mode}) title`)
    assert.equal(
      textOf(nodes(dlg3).find((n) => n.props?.['data-studio-close-deck-description'] === 'true')),
      CONFIRM_THREE.description,
      `Sidebar count=3 (${mode}) description`,
    )
    const confirmBtn3 = nodes(dlg3).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true')
    const cancelBtn3 = nodes(dlg3).find((n) => n.type === 'Button' && textOf(n) === 'Cancel')
    assert.equal(textOf(confirmBtn3), CONFIRM_THREE.action, `Sidebar count=3 (${mode}) action`)
    assert.ok(cancelBtn3, `Sidebar count=3 (${mode}) Cancel button`)

    // Cancel makes 0 requests
    cancelBtn3.props.onClick()
    assert.equal(sb3.state.closeConfirmIds, null)
    assert.equal(sb3.closeCalls.length, 0, `Sidebar count=3 (${mode}) Cancel makes 0 requests`)
    assert.equal(sb3.deleteCalls.length, 0)

    // Pending lock on count=3
    tree = sb3.render({ closeConfirmIds: ['s-1', 's-2', 's-3'], isClosingConfirm: true, deletionProgress: { current: 2, total: 3 } })
    const dlgPending3 = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.equal(nodes(dlgPending3).find((n) => n.type === 'Button' && textOf(n) === 'Cancel').props.disabled, true)
    const confirmPending3 = nodes(dlgPending3).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true')
    assert.equal(confirmPending3.props.disabled, true)
    assert.equal(textOf(confirmPending3), 'Deleting 2/3…')

    // Confirm once per selected deck -> exact 3 closeSession calls
    tree = sb3.render({ closeConfirmIds: ['s-1', 's-2', 's-3'], isClosingConfirm: false })
    await nodes(tree).find((n) => n.props?.['data-studio-close-deck-confirm'] === 'true').props.onClick({ preventDefault() {} })
    assert.deepEqual(sb3.closeCalls, ['s-1', 's-2', 's-3'], `Sidebar count=3 (${mode}) Confirm calls closeSession once per deck`)
    assert.equal(sb3.deleteCalls.length, 0)
  }

  // --- 20b. Sidebar OFF (exact OFF controls preserved for undefined / false / nonliteral values) ---
  for (const raw of [undefined, '', 'false', '1', 'TRUE', ' true ']) {
    const sbOff = mountSidebar({ flagValue: raw })
    const tree = sbOff.render({
      sessions: threeSessions.map((s) => ({ ...s })),
      totalSessionCount: 3,
      isSelectionMode: true,
      selectedIds: new Set(['s-1', 's-2', 's-3']),
      showBulkDeleteModal: true,
    })
    assert.ok(nodes(tree).some((n) => n.type === 'DeleteConfirmModal'), `Sidebar OFF (${raw}) keeps DeleteConfirmModal`)
    assert.equal(nodes(tree).some((n) => n.props?.['data-studio-close-deck-description'] === 'true'), false, `Sidebar OFF (${raw}) never renders 058 dialog`)
    assert.equal(textOf(tree).includes(CONFIRM_ONE.description), false)
    assert.equal(textOf(tree).includes(CONFIRM_THREE.description), false)
    assert.equal(textOf(tree).includes('Delete deck'), false)
  }

  const dashDeck = {
    id: 'dash-1',
    title: 'Q4 Deck',
    description: 'Board presentation',
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
    slideCount: 5,
    status: 'completed',
    thumbnail: '/placeholder.svg',
    folder: 'general',
    tags: [],
    strawmanPreviewUrl: null,
    finalPresentationUrl: `${LAYOUT_URL}/p/dash-1`,
    currentStage: 6,
    sessionStatus: 'active',
  }

  // --- 20c. Dashboard ON (both real shared helper & fallback) for count 1 ---
  for (const omitHelper of [false, true]) {
    const mode = omitHelper ? 'fallback' : 'shared'
    const db = mountDashboard({ flagValue: 'true', omitHelper })
    let tree = db.render({
      presentations: [{ ...dashDeck }],
      isLoadingSessions: false,
      loadedOwner: OWNER_A,
      activeTab: 'completed',
      deleteTarget: { presentation: { ...dashDeck }, owner: OWNER_A },
    })
    const dlg = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.ok(dlg, `Dashboard ON (${mode}): dialog open`)
    assert.equal(textOf(nodes(dlg).find((n) => n.type === 'AlertDialogTitle')), CONFIRM_ONE.title, `Dashboard ON (${mode}) title`)
    assert.equal(
      textOf(nodes(dlg).find((n) => n.props?.['data-studio-deck-delete-description'] === 'true')),
      CONFIRM_ONE.description,
      `Dashboard ON (${mode}) description`,
    )
    const cancelBtn = nodes(dlg).find((n) => n.type === 'AlertDialogCancel')
    const confirmBtn = nodes(dlg).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true')
    assert.equal(textOf(cancelBtn), 'Cancel', `Dashboard ON (${mode}) Cancel label`)
    assert.equal(textOf(confirmBtn), CONFIRM_ONE.action, `Dashboard ON (${mode}) action`)

    // Cancel makes 0 requests and closes dialog
    dlg.props.onOpenChange(false)
    assert.equal(db.state.deleteTarget, null, `Dashboard ON (${mode}) Cancel closes dialog`)
    assert.equal(db.closeCalls.length, 0, `Dashboard ON (${mode}) Cancel makes 0 close requests`)
    assert.equal(db.deleteCalls.length, 0, `Dashboard ON (${mode}) Cancel makes 0 legacy delete requests`)

    // Pending lock disables Cancel & Confirm and shows Deleting…
    tree = db.render({ deleteTarget: { presentation: { ...dashDeck }, owner: OWNER_A }, isDeletingSession: true })
    const dlgPending = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.equal(nodes(dlgPending).find((n) => n.type === 'AlertDialogCancel').props.disabled, true, `Dashboard ON (${mode}) pending locks Cancel`)
    const confirmPending = nodes(dlgPending).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true')
    assert.equal(confirmPending.props.disabled, true, `Dashboard ON (${mode}) pending locks Confirm`)
    assert.ok(textOf(confirmPending).includes('Deleting…'), `Dashboard ON (${mode}) pending label`)

    // Error state preserves Retry deletion label
    tree = db.render({ isDeletingSession: false, deleteError: 'Temporary failure' })
    assert.equal(textOf(nodes(tree).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true')), 'Retry deletion')

    // Confirm calls closeSession once (0 legacy delete calls)
    tree = db.render({ deleteError: '', isDeletingSession: false })
    await nodes(tree).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true').props.onClick({ preventDefault() {} })
    await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(db.closeCalls, ['dash-1'], `Dashboard ON (${mode}) Confirm calls closeSession once`)
    assert.equal(db.deleteCalls.length, 0)
  }

  // --- 20d. Dashboard OFF (exact OFF text, actions, Cancel, pending lock, legacy deleteSession) ---
  const OFF_DASH_DESCRIPTION =
    'This removes the session and its presentation from your Decks library and session history. There is no restore option here. Exported files and shared presentation links are not deleted.'
  for (const raw of [undefined, '', 'false', '1', 'TRUE', ' true ']) {
    const dbOff = mountDashboard({ flagValue: raw })
    let tree = dbOff.render({
      presentations: [{ ...dashDeck }],
      isLoadingSessions: false,
      loadedOwner: OWNER_A,
      activeTab: 'completed',
      deleteTarget: { presentation: { ...dashDeck }, owner: OWNER_A },
    })
    const dlg = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.ok(dlg, `Dashboard OFF (${raw}): dialog open`)
    assert.equal(textOf(nodes(dlg).find((n) => n.type === 'AlertDialogTitle')), 'Delete this session?', `Dashboard OFF (${raw}) title`)
    assert.equal(
      textOf(nodes(dlg).find((n) => n.props?.['data-studio-deck-delete-description'] === 'true')),
      OFF_DASH_DESCRIPTION,
      `Dashboard OFF (${raw}) description`,
    )
    assert.equal(textOf(nodes(dlg).find((n) => n.type === 'AlertDialogCancel')), 'Cancel', `Dashboard OFF (${raw}) Cancel`)
    assert.equal(
      textOf(nodes(dlg).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true')),
      'Delete session',
      `Dashboard OFF (${raw}) action`,
    )

    // Cancel = 0 requests
    dlg.props.onOpenChange(false)
    assert.equal(dbOff.state.deleteTarget, null)
    assert.equal(dbOff.closeCalls.length, 0)
    assert.equal(dbOff.deleteCalls.length, 0)

    // Pending lock OFF
    tree = dbOff.render({ deleteTarget: { presentation: { ...dashDeck }, owner: OWNER_A }, isDeletingSession: true })
    const dlgPending = nodes(tree).find((n) => n.type === 'AlertDialog' && n.props?.open === true)
    assert.equal(nodes(dlgPending).find((n) => n.type === 'AlertDialogCancel').props.disabled, true)
    assert.equal(nodes(dlgPending).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true').props.disabled, true)

    // Confirm OFF -> legacy deleteSession once, 0 closeSession
    tree = dbOff.render({ isDeletingSession: false })
    await nodes(tree).find((n) => n.props?.['data-studio-deck-delete-confirm'] === 'true').props.onClick({ preventDefault() {} })
    await new Promise((r) => setTimeout(r, 10))
    assert.deepEqual(dbOff.deleteCalls, ['dash-1'], `Dashboard OFF (${raw}) uses legacy deleteSession once`)
    assert.equal(dbOff.closeCalls.length, 0, `Dashboard OFF (${raw}) never calls closeSession`)
  }
})

console.log(`\nALL ${passed} PIECE 058 STUDIO CHECKS PASSED!`)
