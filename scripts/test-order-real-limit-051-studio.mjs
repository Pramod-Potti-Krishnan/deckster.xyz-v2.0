// Piece 051 First Half ("Stop new paid work at the actual limit" — E10-1, E15-2, E16-6, D-6)
// Studio offline proof suite (0 Chrome/Playwright, 0 next build, 0 live DB/network/paid calls, clean GIT_* env).
//
// Proves:
//   1. CA2-2427 OFF parity vs base ea77bf89 across ALL recorded UAT flags ON & all non-'true' switch spellings + bare-VM safety.
//   2. E10-1 uncached GET /api/wallet/precheck requiring 200 + checked===true + ok===true (fail closed on 405/404/402/403/409/500/unchecked/network error).
//   3. E15-2 & D-6 strict_month: fitsWithinCaps for 1 cent or positive reserve, monthlyAt, monthly_limit, next UTC month reset (no midnight daily reset),
//      Starter 2,000-credit terms preserved, shared isBuildBlockedByQuota across precheck/Builder/useQuota/ws-token claims, and monthly-only meters.
//   4. Live bq signing on paid Director REST POSTs (fresh per request, preserving 047 stale-session & 020 owner checks) + pre-send WS refresh + Stop always available.
//   5. Server-to-server turn receipts on /api/wallet/debit: separate SERVER_TURN_RECEIPTS_SECRET, meter-style raw-body HMAC + skew validation,
//      owner + session matching, wide msg_<32hex> message IDs, owner-locked plan-first idempotent debit, last_cent_race (2 concurrent workers),
//      detached turns, repeat receipts, browser refresh-only, and block on missing receipt.
//   6. Negative-control mutants & exact-once strip helper recovery of ea77bf89 byte-for-byte.

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import dns from 'node:dns'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE_COMMIT = 'ea77bf898c061427e976b52a723fca67541447d2'
const releaseNetwork = installHostNetworkGuard(net, dns)

const NON_TRUE_VALUES = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', 'on', ' true', 'true ']
const UAT_RECORDED_FLAGS = {
  WALLET_DEBIT_SOURCE: 'flat_strict',
  NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
  NEXT_PUBLIC_STUDIO_USAGE_PAGE: 'true',
  DECKSTER_WS_BQ_CLAIM_ENABLED: 'true',
  STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true',
  DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_P2_PROFILE_MENU: 'true',
  NEXT_PUBLIC_STUDIO_P2_ACCOUNT: 'true',
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD: 'true',
  NEXT_PUBLIC_STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: 'true',
}

const NEW_051_FLAGS = [
  'STUDIO_BUILD_QUOTA_STRICT_ENABLED',
  'NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED',
  'DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED',
  'SERVER_TURN_RECEIPTS_ENABLED',
  'NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED',
]

function cleanGitEnv() {
  const out = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) out[k] = v
  }
  return out
}

const baseCache = new Map()
function readBase(rel) {
  if (!baseCache.has(rel)) {
    baseCache.set(
      rel,
      execFileSync('/opt/homebrew/bin/git', ['show', `${BASE_COMMIT}:${rel}`], {
        cwd: ROOT,
        env: cleanGitEnv(),
        encoding: 'utf8',
        maxBuffer: 1 << 26,
      }),
    )
  }
  return baseCache.get(rel)
}

const readHead = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const plain = v => JSON.parse(JSON.stringify(v === undefined ? null : v))
const tick = () => new Promise(r => setImmediate(r))
const settle = async (n = 25) => { for (let i = 0; i < n; i++) await tick() }

const transpileCache = new Map()
function transpile(source, filename) {
  const key = `${filename}\0${source}`
  if (!transpileCache.has(key)) {
    transpileCache.set(
      key,
      ts.transpileModule(source, {
        fileName: filename,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.React,
          esModuleInterop: true,
        },
      }).outputText,
    )
  }
  return transpileCache.get(key)
}

function makeFixedDate(initialMs) {
  class FixedDate extends Date {
    constructor(...args) {
      if (args.length === 0) super(FixedDate.nowMs)
      else super(...args)
    }
    static now() {
      return FixedDate.nowMs
    }
  }
  FixedDate.nowMs = initialMs
  return FixedDate
}

class MockNextResponse {
  constructor(body, init = {}) {
    this._body = body
    this.status = init.status ?? 200
    const rawHeaders = init.headers ?? {}
    this._headers = new Map(Object.entries(rawHeaders).map(([k, v]) => [k.toLowerCase(), String(v)]))
    this.headers = {
      get: name => this._headers.get(String(name).toLowerCase()) ?? null,
      entries: () => this._headers.entries(),
      toObject: () => Object.fromEntries(this._headers.entries()),
    }
  }
  async json() {
    return plain(this._body)
  }
  async text() {
    return JSON.stringify(this._body)
  }
  static json(body, init) {
    return new MockNextResponse(body, init)
  }
}

function makeMockRequest({ method = 'POST', url = 'http://localhost/api/wallet/debit', headers = {}, body = null } = {}) {
  const hMap = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]))
  const rawStr = typeof body === 'string' ? body : body === null || body === undefined ? '' : JSON.stringify(body)
  const rawBuf = Buffer.from(rawStr, 'utf8')
  return {
    method,
    url,
    nextUrl: new URL(url),
    headers: {
      get: name => hMap.get(String(name).toLowerCase()) ?? null,
      has: name => hMap.has(String(name).toLowerCase()),
    },
    async json() {
      return JSON.parse(rawStr)
    },
    async text() {
      return rawStr
    },
    async arrayBuffer() {
      return rawBuf.buffer.slice(rawBuf.byteOffset, rawBuf.byteOffset + rawBuf.byteLength)
    },
  }
}

function signMeterStyle(secret, timestamp, rawBody) {
  const rawBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8')
  const hex = crypto.createHmac('sha256', secret).update(`${timestamp}.`).update(rawBuf).digest('hex')
  return `sha256=${hex}`
}

function verifyRestHeader(header, secret, expectedMethod) {
  assert.equal(typeof header, 'string', 'X-Deckster-Entitlement must be a string')
  const parts = header.split('.')
  assert.equal(parts.length, 2, 'payload.sig format')
  const [payloadB64, sigB64] = parts
  const want = crypto.createHmac('sha256', secret).update(`deckster-rest-v1.${payloadB64}`).digest('base64url')
  assert.equal(sigB64, want, 'HMAC signature matches deckster-rest-v1 domain')
  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  assert.equal(claims.v, 1)
  assert.equal(claims.typ, 'rest')
  assert.equal('sid' in claims, false, 'REST entitlement must never carry sid')
  assert.equal(claims.m, expectedMethod)
  assert.equal(claims.exp - claims.iat, 120)
  return claims
}

// -----------------------------------------------------------------------------
// In-memory transactional Prisma mock with true async owner-row locking!
// -----------------------------------------------------------------------------
function makeTransactionalDb({ users = [], sessions = [], transactions = [], dbThrows = false } = {}) {
  const P2002 = () => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' })
  const state = {
    users: new Map(users.map(u => [u.id, { approved: true, walletBalanceCents: 0, tier: 'starter', ...u }])),
    sessions: new Map(sessions.map(s => [s.id, { status: 'active', ...s }])),
    transactions: transactions.map((t, i) => ({
      id: t.id ?? `wt_init_${i + 1}`,
      createdAt: t.createdAt instanceof Date ? t.createdAt : new Date(t.createdAt ?? Date.UTC(2026, 10, 15, 12, 0, 0)),
      ...t,
    })),
    locks: 0,
    ownerLockActive: new Map(), // userId -> Promise queue
    queries: [],
    dbThrows,
  }

  async function acquireRowLock(userId, txLocks) {
    if (txLocks.has(userId)) return
    while (state.ownerLockActive.has(userId)) {
      await state.ownerLockActive.get(userId).promise
    }
    let release
    const promise = new Promise(resolve => { release = resolve })
    state.ownerLockActive.set(userId, { promise, release })
    txLocks.add(userId)
    state.locks += 1
  }

  function releaseRowLocks(txLocks) {
    for (const userId of txLocks) {
      const entry = state.ownerLockActive.get(userId)
      state.ownerLockActive.delete(userId)
      entry?.release()
    }
    txLocks.clear()
  }

  function matchUser(where) {
    for (const u of state.users.values()) {
      if (where.id !== undefined && u.id === where.id) return u
      if (where.email !== undefined && u.email === where.email) return u
    }
    return null
  }

  function buildClient(undo, txLocks, inTx) {
    const c = {
      user: {
        async findUnique({ where, select }) {
          state.queries.push(['user.findUnique', where, select])
          await tick()
          if (state.dbThrows) throw new Error('db down')
          const u = matchUser(where)
          if (!u) return null
          if (!select) return { ...u }
          const out = {}
          for (const k of Object.keys(select)) if (select[k]) out[k] = u[k]
          return out
        },
        async findUniqueOrThrow({ where, select }) {
          const u = await c.user.findUnique({ where, select })
          if (!u) throw Object.assign(new Error('Record not found'), { code: 'P2025' })
          return u
        },
        async update({ where, data, select }) {
          state.queries.push(['user.update', where, data])
          if (inTx && where.id) {
            await acquireRowLock(where.id, txLocks)
          }
          await tick()
          if (state.dbThrows) throw new Error('db down')
          const u = matchUser(where)
          if (!u) throw Object.assign(new Error('Record not found'), { code: 'P2025' })
          const before = { ...u }
          undo.push(() => { Object.assign(u, before) })
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === 'object' && 'increment' in v) u[k] = (u[k] ?? 0) + v.increment
            else u[k] = v
          }
          if (!select) return { ...u }
          const out = {}
          for (const k of Object.keys(select)) if (select[k]) out[k] = u[k]
          return out
        },
      },
      chatSession: {
        async findUnique({ where, select }) {
          state.queries.push(['chatSession.findUnique', where])
          await tick()
          if (state.dbThrows) throw new Error('db down')
          const s = state.sessions.get(where.id)
          if (!s) return null
          if (!select) return { ...s }
          const out = {}
          for (const k of Object.keys(select)) if (select[k]) out[k] = s[k]
          return out
        },
      },
      walletTransaction: {
        async findUnique({ where, select }) {
          state.queries.push(['walletTransaction.findUnique', where])
          await tick()
          if (state.dbThrows) throw new Error('db down')
          const row = state.transactions.find(r => (where.sourceRef !== undefined ? r.sourceRef === where.sourceRef : r.id === where.id))
          if (!row) return null
          if (!select) return { ...row }
          const out = {}
          for (const k of Object.keys(select)) if (select[k]) out[k] = row[k]
          return out
        },
        async aggregate({ where }) {
          state.queries.push(['walletTransaction.aggregate', where])
          await tick()
          if (state.dbThrows) throw new Error('db down')
          const gte = where?.createdAt?.gte ? new Date(where.createdAt.gte).getTime() : null
          const matching = state.transactions.filter(r => {
            if (where.userId && r.userId !== where.userId) return false
            if (where.reason && r.reason !== where.reason) return false
            if (gte !== null && r.createdAt.getTime() < gte) return false
            return true
          })
          const amountCents = matching.length ? matching.reduce((s, r) => s + (r.amountCents ?? 0), 0) : null
          const tokens = matching.length ? matching.reduce((s, r) => s + (r.tokens ?? 0), 0) : null
          return { _sum: { amountCents, tokens } }
        },
        async create({ data }) {
          state.queries.push(['walletTransaction.create', data])
          await tick()
          if (state.dbThrows) throw new Error('db down')
          if (data.sourceRef && state.transactions.some(r => r.sourceRef === data.sourceRef)) throw P2002()
          const row = {
            id: `wt_${state.transactions.length + 1}_${crypto.randomBytes(2).toString('hex')}`,
            createdAt: data.createdAt instanceof Date ? data.createdAt : new Date(Date.now()),
            ...data,
          }
          state.transactions.push(row)
          undo.push(() => {
            const idx = state.transactions.indexOf(row)
            if (idx >= 0) state.transactions.splice(idx, 1)
          })
          return { ...row }
        },
      },
    }
    return c
  }

  const rootClient = buildClient([], new Set(), false)
  const prisma = {
    ...rootClient,
    async $transaction(fn) {
      const undo = []
      const txLocks = new Set()
      const tx = buildClient(undo, txLocks, true)
      try {
        return await fn(tx)
      } catch (err) {
        for (const u of undo.reverse()) u()
        throw err
      } finally {
        releaseRowLocks(txLocks)
      }
    },
  }

  return { prisma, state }
}

function createWorld({
  env = {},
  sourceLoader = readHead,
  overrides = {},
  db = null,
  session = null,
  nowMs = Date.UTC(2026, 10, 15, 12, 0, 0), // 2026-11-15T12:00:00Z
  bareVm = false,
  externals = {},
  globals = {},
} = {}) {
  const FixedDate = makeFixedDate(nowMs)
  const cache = new Map()
  const logs = []
  const resolvedEnv = { ...env }

  function resolveSource(rel) {
    const candidates = [rel, `${rel}.ts`, `${rel}.tsx`]
    for (const c of candidates) {
      if (Object.prototype.hasOwnProperty.call(overrides, c)) return { rel: c, text: overrides[c] }
      const full = path.join(ROOT, c)
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return { rel: c, text: sourceLoader(c) }
    }
    throw new Error(`Cannot resolve module ${rel}`)
  }

  function load(rel) {
    const { rel: resolvedRel, text } = resolveSource(rel)
    if (cache.has(resolvedRel)) return cache.get(resolvedRel).exports
    const mod = { exports: {} }
    cache.set(resolvedRel, mod)
    const js = transpile(text, resolvedRel)
    const localRequire = spec => {
      if (Object.prototype.hasOwnProperty.call(externals, spec)) return externals[spec]
      if (spec === 'crypto' || spec === 'node:crypto') return crypto
      if (spec === 'next/server') return { NextResponse: MockNextResponse, NextRequest: class {} }
      if (spec === 'next-auth') return { getServerSession: async () => (typeof session === 'function' ? session() : session) }
      if (spec === '@/lib/auth-options') return { authOptions: {} }
      if (spec === '@/lib/prisma') {
        assert.ok(db, `prisma required by ${resolvedRel} without db`)
        return { prisma: db.prisma }
      }
      if (spec === '@/lib/stripe/stripe-utils') return { getUserSubscription: async () => null }
      if (spec.startsWith('@/')) return load(spec.slice(2))
      throw new Error(`Unexpected require(${JSON.stringify(spec)}) in ${resolvedRel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      Buffer,
      URL,
      URLSearchParams,
      Date: FixedDate,
      Math,
      JSON,
      Object,
      Array,
      Number,
      String,
      Boolean,
      RegExp,
      Map,
      Set,
      Promise,
      Error,
      TypeError,
      BigInt,
      encodeURIComponent,
      decodeURIComponent,
      setTimeout,
      clearTimeout,
      AbortController,
      AbortSignal,
      console: {
        log: (...a) => logs.push(['log', ...a]),
        warn: (...a) => logs.push(['warn', ...a]),
        error: (...a) => logs.push(['error', ...a]),
      },
      ...(bareVm ? {} : { process: { env: resolvedEnv } }),
      ...globals,
    }
    vm.runInNewContext(js, sandbox, { filename: resolvedRel })
    return mod.exports
  }

  return { load, logs, env: resolvedEnv, FixedDate }
}

const WIDE_ID_1 = 'msg_' + 'a'.repeat(32)
const WIDE_ID_2 = 'msg_' + 'b'.repeat(32)
const WIDE_ID_3 = 'msg_' + 'c'.repeat(32)
const WIDE_ID_4 = 'msg_' + 'd'.repeat(32)
const RECEIPT_SECRET = 'turn-receipt-secret-051-isolated-key'
const METER_SECRET = 'meter-webhook-secret-other-key-999'
const WS_SECRET = 'director-ws-auth-secret-other-key-888'
const USER_A = 'cm_user_051_a'
const USER_B = 'cm_user_051_b'
const SESSION_A = 'sess_051_a'
const SESSION_B = 'sess_051_b'

// -----------------------------------------------------------------------------
// Check 1: CA2-2427 OFF parity vs base ea77bf89 (with recorded UAT flags ON) + bare-VM safety
// -----------------------------------------------------------------------------
async function checkOffParity() {
  for (const val of NON_TRUE_VALUES) {
    const newFlagsEnv = {}
    for (const f of NEW_051_FLAGS) {
      if (val !== undefined) newFlagsEnv[f] = val
    }
    const env = {
      ...UAT_RECORDED_FLAGS,
      ...newFlagsEnv,
      DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
      METER_WEBHOOK_SECRET: METER_SECRET,
      SERVER_TURN_RECEIPTS_SECRET: RECEIPT_SECRET,
    }

    // 1a. walletPrecheckAllows + precheckAllows OFF parity (still POST, allows 405)
    const callsH = []
    const callsB = []
    const wUsageH = createWorld({ env, sourceLoader: readHead })
    const wUsageB = createWorld({ env, sourceLoader: readBase })
    const usageH = wUsageH.load('lib/studio-billing-usage')
    const usageB = wUsageB.load('lib/studio-billing-usage')
    const fakeFetch = log => async (url, init) => {
      log.push({ url, init })
      return { status: 405, ok: false, json: async () => ({ error: 'Method Not Allowed' }) }
    }
    const resPreH = await usageH.walletPrecheckAllows(fakeFetch(callsH))
    const resPreB = await usageB.walletPrecheckAllows(fakeFetch(callsB))
    assert.equal(resPreH, resPreB, `OFF (${String(val)}): walletPrecheckAllows matches ea77bf89`)
    assert.deepEqual(plain(callsH), plain(callsB), `OFF (${String(val)}): precheck fetch method/init matches ea77bf89`)
    assert.deepEqual(plain(usageH.precheckAllows(405, null)), plain(usageB.precheckAllows(405, null)))
    assert.deepEqual(plain(usageH.precheckAllows(500, null)), plain(usageB.precheckAllows(500, null)))

    // 1b. getQuotaStatus + buildQuotaClaimFromStatus + isBuildBlockedByQuota + GET /api/wallet/precheck OFF parity
    const dbSpec = {
      users: [{ id: USER_A, email: 'a@example.test', tier: 'starter', walletBalanceCents: 0 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 2000, tokens: 2_000_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    }
    const dbH = makeTransactionalDb(dbSpec)
    const dbB = makeTransactionalDb(dbSpec)
    const wQuotaH = createWorld({ env, sourceLoader: readHead, db: dbH, session: { user: { id: USER_A, email: 'a@example.test' } } })
    const wQuotaB = createWorld({ env, sourceLoader: readBase, db: dbB, session: { user: { id: USER_A, email: 'a@example.test' } } })

    const qH = await wQuotaH.load('lib/quota/quota').getQuotaStatus(USER_A, 'starter')
    const qB = await wQuotaB.load('lib/quota/quota').getQuotaStatus(USER_A, 'starter')
    assert.deepEqual(plain(qH), plain(qB), `OFF (${String(val)}): getQuotaStatus byte-equal to ea77bf89`)

    const bqH = wQuotaH.load('lib/quota/build-quota').buildQuotaClaimFromStatus(qH)
    const bqB = wQuotaB.load('lib/quota/build-quota').buildQuotaClaimFromStatus(qB)
    assert.deepEqual(plain(bqH), plain(bqB), `OFF (${String(val)}): buildQuotaClaimFromStatus equal to ea77bf89`)
    assert.equal(
      wQuotaH.load('lib/quota/build-quota').isBuildBlockedByQuota(qH),
      wQuotaB.load('lib/quota/build-quota').isBuildBlockedByQuota(qB),
      `OFF (${String(val)}): isBuildBlockedByQuota equal to ea77bf89`,
    )

    const pResH = await wQuotaH.load('app/api/wallet/precheck/route').GET()
    const pResB = await wQuotaB.load('app/api/wallet/precheck/route').GET()
    assert.equal(pResH.status, pResB.status, `OFF (${String(val)}): precheck status equal`)
    assert.deepEqual(await pResH.json(), await pResB.json(), `OFF (${String(val)}): precheck body equal`)
    assert.deepEqual(pResH.headers.toObject(), pResB.headers.toObject(), `OFF (${String(val)}): precheck headers equal`)

    // 1c. Profile menu & Billing meters OFF parity
    const now = new Date(Date.UTC(2026, 10, 15, 12, 0, 0))
    const pmH = wQuotaH.load('lib/studio-profile-menu').studioUsageMeters(qH, now)
    const pmB = wQuotaB.load('lib/studio-profile-menu').studioUsageMeters(qB, now)
    assert.deepEqual(plain(pmH), plain(pmB), `OFF (${String(val)}): studioUsageMeters equal to ea77bf89`)
    const bmH = wQuotaH.load('lib/studio-billing').studioBillingMeters(qH, now)
    const bmB = wQuotaB.load('lib/studio-billing').studioBillingMeters(qB, now)
    assert.deepEqual(plain(bmH), plain(bmB), `OFF (${String(val)}): studioBillingMeters equal to ea77bf89`)

    // 1d. Director REST signing OFF parity (no bq claim added, no quota aggregate queries)
    const signH = await wQuotaH.load('lib/studio-director-rest-sign').requireDirectorRestSignHeaders(USER_A, 'POST', { path: '/api/v1/slides/compose-one' })
    const signB = await wQuotaB.load('lib/studio-director-rest-sign').requireDirectorRestSignHeaders(USER_A, 'POST', { path: '/api/v1/slides/compose-one' })
    assert.equal(signH.ok, signB.ok)
    assert.deepEqual(plain(signH.headers), plain(signB.headers), `OFF (${String(val)}): REST sign header identical to ea77bf89 (no bq)`)

    // 1e. /api/wallet/debit OFF parity (browser debit works identically, receipt secret ignored)
    const debitReqH = makeMockRequest({ body: { messageId: WIDE_ID_2, tokens: 1000, actionType: 'build' } })
    const debitReqB = makeMockRequest({ body: { messageId: WIDE_ID_2, tokens: 1000, actionType: 'build' } })
    const dResH = await wQuotaH.load('app/api/wallet/debit/route').POST(debitReqH)
    const dResB = await wQuotaB.load('app/api/wallet/debit/route').POST(debitReqB)
    assert.equal(dResH.status, dResB.status, `OFF (${String(val)}): wallet/debit status equal`)
    assert.deepEqual(await dResH.json(), await dResB.json(), `OFF (${String(val)}): wallet/debit body equal`)
    assert.equal(dbH.state.transactions.length, dbB.state.transactions.length, `OFF (${String(val)}): wallet/debit side effects equal`)
  }

  // 1f. Bare-VM safety (no process global) for all client-imported helpers
  const bare = createWorld({ bareVm: true })
  assert.doesNotThrow(() => bare.load('lib/studio-billing-usage'))
  assert.doesNotThrow(() => bare.load('lib/quota/build-quota'))
  assert.doesNotThrow(() => bare.load('lib/studio-profile-menu'))
  assert.doesNotThrow(() => bare.load('lib/studio-billing'))
}

// -----------------------------------------------------------------------------
// Check 2: E10-1 Uncached GET precheck requiring 200 + checked===true + ok===true
// -----------------------------------------------------------------------------
async function checkStrictPrecheck() {
  const clientEnv = {
    NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
    NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
  }
  const events = []
  const fakeWindow = {
    dispatchEvent: ev => { events.push({ type: ev.type, detail: ev.detail }); return true },
  }
  class FakeCustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } }
  const wClient = createWorld({ env: clientEnv, globals: { window: fakeWindow, CustomEvent: FakeCustomEvent } })
  const usage = wClient.load('lib/studio-billing-usage')

  // Must send uncached GET (never POST!)
  const fetchLog = []
  const okAllowed = await usage.walletPrecheckAllows(async (url, init) => {
    fetchLog.push({ url, init })
    return { status: 200, ok: true, json: async () => ({ ok: true, checked: true }) }
  })
  assert.equal(okAllowed, true, '200 { ok: true, checked: true } is allowed')
  assert.equal(fetchLog.length, 1)
  assert.equal(fetchLog[0].url, '/api/wallet/precheck')
  assert.equal(fetchLog[0].init?.method, 'GET', 'precheck MUST use GET (fixes E10-1 POST-vs-GET 405 bug)')
  assert.equal(fetchLog[0].init?.cache, 'no-store', 'precheck MUST be uncached (cache: no-store)')

  // Fail closed on EVERY non-(200 + checked:true + ok:true) response!
  const failCases = [
    ['405 Method Not Allowed', { status: 405, ok: false, json: async () => ({ error: 'Method Not Allowed' }) }],
    ['404 Not Found', { status: 404, ok: false, json: async () => ({ error: 'Not Found' }) }],
    ['401 Unauthorized', { status: 401, ok: false, json: async () => ({ error: 'Unauthorized' }) }],
    ['500 Server Error', { status: 500, ok: false, json: async () => ({ error: 'Internal server error' }) }],
    ['503 Unavailable', { status: 503, ok: false, json: async () => ({ error: 'unavailable' }) }],
    ['402 wallet_capped', { status: 402, ok: false, json: async () => ({ code: 'wallet_capped', ok: false, checked: true }) }],
    ['403 PLAN_REQUIRED', { status: 403, ok: false, json: async () => ({ code: 'PLAN_REQUIRED', ok: false, checked: true }) }],
    ['409 missing_turn_receipt', { status: 409, ok: false, json: async () => ({ code: 'missing_turn_receipt', ok: false, checked: true }) }],
    ['200 checked:false', { status: 200, ok: true, json: async () => ({ ok: true, checked: false }) }],
    ['200 ok:false', { status: 200, ok: true, json: async () => ({ ok: false, checked: true }) }],
    ['200 missing checked', { status: 200, ok: true, json: async () => ({ ok: true }) }],
    ['200 non-JSON body', { status: 200, ok: true, json: async () => { throw new Error('bad json') } }],
  ]
  for (const [label, resp] of failCases) {
    const allowed = await usage.walletPrecheckAllows(async () => resp)
    assert.equal(allowed, false, `strict precheck MUST fail closed on ${label}`)
  }
  const netAllowed = await usage.walletPrecheckAllows(async () => { throw new Error('ECONNREFUSED') })
  assert.equal(netAllowed, false, 'strict precheck MUST fail closed on network error')
  assert.ok(events.some(e => e.detail?.code === 'wallet_capped'), '402 wallet_capped announces refusal')
  assert.ok(events.some(e => e.detail?.code === 'PLAN_REQUIRED'), '403 PLAN_REQUIRED announces refusal')

  // Works even when NEXT_PUBLIC_STUDIO_QUOTA_SCREENS is OFF if strict flag is ON
  const wStrictOnly = createWorld({ env: { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true' } })
  const strictOnlyAllowed = await wStrictOnly.load('lib/studio-billing-usage').walletPrecheckAllows(async () => ({
    status: 402, ok: false, json: async () => ({ code: 'wallet_capped' }),
  }))
  assert.equal(strictOnlyAllowed, false, 'strict precheck enforces even if QUOTA_SCREENS is off')

  // Server GET /api/wallet/precheck with STUDIO_BUILD_QUOTA_STRICT_ENABLED=true & WALLET_DEBIT_SOURCE=flat_strict
  const serverEnv = { WALLET_DEBIT_SOURCE: 'flat_strict', STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true' }
  const runPrecheck = async ({ tier = 'starter', wallet = 0, spentCents = 0, session = { user: { id: USER_A } }, dbThrows = false } = {}) => {
    const db = makeTransactionalDb({
      users: [{ id: USER_A, tier, walletBalanceCents: wallet }],
      transactions: spentCents > 0 ? [{ userId: USER_A, reason: 'token_usage', amountCents: spentCents, tokens: spentCents * 1000, sourceRef: `token_usage:${WIDE_ID_1}` }] : [],
      dbThrows,
    })
    const w = createWorld({ env: serverEnv, db, session })
    const res = await w.load('app/api/wallet/precheck/route').GET(makeMockRequest({ method: 'GET', url: 'http://localhost/api/wallet/precheck' }))
    return { status: res.status, body: await res.json(), headers: res.headers.toObject() }
  }

  const rFit1Cent = await runPrecheck({ tier: 'starter', wallet: 0, spentCents: 1999 })
  assert.equal(rFit1Cent.status, 200, '1999/2000 fits 1 cent -> 200')
  assert.equal(rFit1Cent.body.ok, true)
  assert.equal(rFit1Cent.body.checked, true)
  assert.equal(rFit1Cent.headers['cache-control'], 'no-store')

  const rAtCap = await runPrecheck({ tier: 'starter', wallet: 0, spentCents: 2000 })
  assert.equal(rAtCap.status, 402, '2000/2000 with $0 reserve -> 402 wallet_capped')
  assert.equal(rAtCap.body.code, 'wallet_capped')
  assert.equal(rAtCap.body.quota.flags.monthlyAt, true)
  assert.equal(rAtCap.body.quota.resetAt.monthly, '2026-12-01T00:00:00.000Z')
  assert.equal(rAtCap.headers['cache-control'], 'no-store')

  const rPositiveReserve = await runPrecheck({ tier: 'starter', wallet: 1, spentCents: 2000 })
  assert.equal(rPositiveReserve.status, 200, '2000/2000 with 1 cent positive reserve -> 200')
  assert.equal(rPositiveReserve.body.ok, true)
  assert.equal(rPositiveReserve.body.checked, true)

  const rNegativeReserve = await runPrecheck({ tier: 'starter', wallet: -5, spentCents: 2000 })
  assert.equal(rNegativeReserve.status, 402, '2000/2000 with negative reserve -> 402')

  const rFreeEmpty = await runPrecheck({ tier: 'free', wallet: 0, spentCents: 0 })
  assert.equal(rFreeEmpty.status, 402, 'free tier with $0 reserve -> 402')

  const rUnauth = await runPrecheck({ session: null })
  assert.equal(rUnauth.status, 401)
  assert.equal(rUnauth.headers['cache-control'], 'no-store')

  const rErr = await runPrecheck({ dbThrows: true })
  assert.equal(rErr.status, 500)
  assert.equal(rErr.headers['cache-control'], 'no-store')
}

// -----------------------------------------------------------------------------
// Check 3: strict_month (E15-2, D-6, shared isBuildBlockedByQuota, ws-token bq claim, monthly-only meters)
// -----------------------------------------------------------------------------
async function checkStrictMonth() {
  const serverEnv = {
    WALLET_DEBIT_SOURCE: 'flat_strict',
    STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
    DECKSTER_WS_BQ_CLAIM_ENABLED: 'true',
    DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
  }
  const clientEnv = {
    NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
  }

  // 3a. Preserve Starter 2,000-credit monthly terms + UTC month boundary + NO midnight daily reset
  const beforeMidnight = Date.UTC(2026, 10, 15, 23, 59, 59) // Nov 15 23:59:59Z
  const afterMidnightSameMonth = Date.UTC(2026, 10, 16, 0, 0, 1) // Nov 16 00:00:01Z
  const nextUtcMonth = Date.UTC(2026, 11, 1, 0, 0, 0) // Dec 1 00:00:00Z
  const decYearRollover = Date.UTC(2026, 11, 31, 23, 59, 59) // Dec 31 23:59:59Z

  const db = makeTransactionalDb({
    users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 0 }],
    sessions: [{ id: SESSION_A, userId: USER_A }],
    transactions: [
      { userId: USER_A, reason: 'token_usage', amountCents: 2000, tokens: 2_000_000, sourceRef: `token_usage:${WIDE_ID_1}`, createdAt: new Date(Date.UTC(2026, 10, 10, 10, 0, 0)) },
    ],
  })

  const wNov15 = createWorld({ env: serverEnv, db, nowMs: beforeMidnight, session: { user: { id: USER_A } } })
  const quotaMod = wNov15.load('lib/quota/quota')
  const bqMod = wNov15.load('lib/quota/build-quota')
  assert.equal(quotaMod.TIER_MONTHLY_CAP_CENTS.starter, 2000, 'Starter 2,000-credit monthly term preserved')

  const stNov15 = await quotaMod.getQuotaStatus(USER_A, 'starter')
  assert.equal(stNov15.caps.monthlyCents, 2000)
  assert.equal(stNov15.spent.monthlyCents, 2000)
  assert.equal(stNov15.remainingPct.monthly, 0, '0% monthly left at 2000/2000 (not fake 100%)')
  assert.equal(stNov15.flags.dailyAt, false, 'flat_strict: no daily cap')
  assert.equal(stNov15.flags.weeklyAt, false, 'flat_strict: no weekly cap')
  assert.equal(stNov15.flags.monthlyAt, true, 'flat_strict: monthlyAt true when 1 cent does not fit')
  assert.equal(stNov15.resetAt.monthly, '2026-12-01T00:00:00.000Z', 'next UTC calendar month reset')
  assert.equal(bqMod.isBuildBlockedByQuota(stNov15), true, 'shared isBuildBlockedByQuota blocks at 0% + $0 reserve')
  assert.deepEqual(plain(bqMod.buildQuotaClaimFromStatus(stNov15)), {
    v: 1, ok: false, r: 'monthly_limit', tier: 'starter', reset: '2026-12-01T00:00:00.000Z',
  })

  // Crossing midnight within same month MUST NOT reset!
  const wNov16 = createWorld({ env: serverEnv, db, nowMs: afterMidnightSameMonth, session: { user: { id: USER_A } } })
  const stNov16 = await wNov16.load('lib/quota/quota').getQuotaStatus(USER_A, 'starter')
  assert.equal(stNov16.flags.monthlyAt, true, 'NO midnight daily reset — still blocked on Nov 16 UTC')
  assert.equal(stNov16.resetAt.monthly, '2026-12-01T00:00:00.000Z')
  assert.equal(wNov16.load('lib/quota/build-quota').isBuildBlockedByQuota(stNov16), true)

  // Crossing UTC month end (Dec 1 00:00:00Z) resets cleanly!
  const wDec1 = createWorld({ env: serverEnv, db, nowMs: nextUtcMonth, session: { user: { id: USER_A } } })
  const stDec1 = await wDec1.load('lib/quota/quota').getQuotaStatus(USER_A, 'starter')
  assert.equal(stDec1.spent.monthlyCents, 0, 'Nov usage outside Dec UTC month')
  assert.equal(stDec1.flags.monthlyAt, false)
  assert.equal(stDec1.remainingPct.monthly, 1)
  assert.equal(stDec1.resetAt.monthly, '2027-01-01T00:00:00.000Z', 'next UTC month is Jan 1 2027')
  assert.equal(wDec1.load('lib/quota/build-quota').isBuildBlockedByQuota(stDec1), false)

  // Year rollover Dec 31 -> Jan 1 next year
  const wDec31 = createWorld({ env: serverEnv, db, nowMs: decYearRollover, session: { user: { id: USER_A } } })
  const stDec31 = await wDec31.load('lib/quota/quota').getQuotaStatus(USER_A, 'starter')
  assert.equal(stDec31.resetAt.monthly, '2027-01-01T00:00:00.000Z')

  // 3b. Daily/weekly exceeded does NOT block in flat_strict when monthly still has room (e.g. Starter 500/2000)
  const dbMid = makeTransactionalDb({
    users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 0 }],
    sessions: [{ id: SESSION_A, userId: USER_A }],
    transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 500, tokens: 500_000, sourceRef: `token_usage:${WIDE_ID_1}`, createdAt: new Date(beforeMidnight) }],
  })
  const wMid = createWorld({ env: serverEnv, db: dbMid, nowMs: beforeMidnight, session: { user: { id: USER_A } } })
  const stMid = await wMid.load('lib/quota/quota').getQuotaStatus(USER_A, 'starter')
  assert.equal(stMid.flags.monthlyAt, false, '500/2000 fits in monthly cap even though > 250 daily & 500 weekly')
  assert.equal(wMid.load('lib/quota/build-quota').isBuildBlockedByQuota(stMid), false)
  assert.deepEqual(plain(wMid.load('lib/quota/build-quota').buildQuotaClaimFromStatus(stMid)), {
    v: 1, ok: true, r: null, tier: 'starter', reset: null,
  })

  // 3c. Positive 1-cent reserve overrides monthly exhaustion; negative reserve does NOT
  const stWithReserve = { ...stNov15, walletBalanceCents: 1 }
  assert.equal(bqMod.isBuildBlockedByQuota(stWithReserve), false, '1 cent positive reserve allows build')
  assert.deepEqual(plain(bqMod.buildQuotaClaimFromStatus(stWithReserve)), { v: 1, ok: true, r: null, tier: 'starter', reset: null })
  const stNegReserve = { ...stNov15, walletBalanceCents: -10 }
  assert.equal(bqMod.isBuildBlockedByQuota(stNegReserve), true, 'negative reserve does not cover exhaustion')

  // 3d. ws-token route mints real signed monthly_limit bq claim (ignoring forged session JWT & coercing junk tier to free)
  const wWsToken = createWorld({
    env: serverEnv,
    db,
    nowMs: beforeMidnight,
    session: { user: { id: USER_A, tier: 'premium', walletBalanceCents: 999999 } },
  })
  const wsResp = await wWsToken.load('app/api/director/ws-token/route').GET(
    makeMockRequest({ method: 'GET', url: `http://localhost/api/director/ws-token?session_id=${SESSION_A}` }),
  )
  assert.equal(wsResp.status, 200)
  const wsBody = await wsResp.json()
  assert.equal(wsBody.bq_claim, true)
  const [tokPayloadB64, tokSig] = wsBody.auth_token.split('.')
  assert.equal(crypto.createHmac('sha256', WS_SECRET).update(tokPayloadB64).digest('base64url'), tokSig)
  const tokClaims = JSON.parse(Buffer.from(tokPayloadB64, 'base64url').toString('utf8'))
  assert.deepEqual(tokClaims.bq, { v: 1, ok: false, r: 'monthly_limit', tier: 'starter', reset: '2026-12-01T00:00:00.000Z' })

  // Junk stored tier -> free + plan_required
  const dbJunk = makeTransactionalDb({
    users: [{ id: USER_A, tier: 'PREMIUM_BOGUS', walletBalanceCents: 0 }],
    sessions: [{ id: SESSION_A, userId: USER_A }],
  })
  const wJunk = createWorld({ env: serverEnv, db: dbJunk, nowMs: beforeMidnight, session: { user: { id: USER_A } } })
  const wsJunkBody = await (await wJunk.load('app/api/director/ws-token/route').GET(
    makeMockRequest({ method: 'GET', url: `http://localhost/api/director/ws-token?session_id=${SESSION_A}` }),
  )).json()
  const junkClaims = JSON.parse(Buffer.from(wsJunkBody.auth_token.split('.')[0], 'base64url').toString('utf8'))
  assert.deepEqual(junkClaims.bq, { v: 1, ok: false, r: 'plan_required', tier: 'free', reset: null })

  // 3e. Profile menu & Billing show ONLY the monthly meter (no daily/weekly 100% meters)
  const wUi = createWorld({ env: clientEnv })
  const pmMeters = wUi.load('lib/studio-profile-menu').studioUsageMeters(stNov15, new Date(beforeMidnight))
  assert.equal(pmMeters.length, 1, 'profile menu shows ONLY the monthly meter in strict flat_strict')
  assert.equal(pmMeters[0].id, 'monthly')
  assert.equal(pmMeters[0].label, 'Monthly')
  assert.equal(pmMeters[0].percent, 0)
  assert.equal(pmMeters[0].reset, 'Resets Dec 1', 'profile menu shows UTC next month reset')

  const bmMeters = wUi.load('lib/studio-billing').studioBillingMeters(stNov15, new Date(beforeMidnight))
  assert.equal(bmMeters.length, 1, 'billing shows ONLY the monthly meter in strict flat_strict')
  assert.equal(bmMeters[0].id, 'monthly')
  assert.equal(bmMeters[0].label, 'Monthly')
  assert.equal(bmMeters[0].percent, 0)
  assert.equal(bmMeters[0].reset, 'Resets Dec 1', 'billing shows UTC next month reset')

  // Partial spend (500/2000 = 75% left)
  const pmMid = wUi.load('lib/studio-profile-menu').studioUsageMeters(stMid, new Date(beforeMidnight))
  assert.equal(pmMid.length, 1)
  assert.equal(pmMid[0].percent, 75)

  // 3f. Builder page.tsx uses shared isBuildBlockedByQuota in preflightDirectorTurn (real AST execution!)
  const pageSrc = readHead('app/builder/page.tsx')
  assert.match(pageSrc, /import\s*\{[^}]*isBuildBlockedByQuota[^}]*\}\s*from\s*['"]@\/lib\/quota\/build-quota['"]/, 'page.tsx imports shared isBuildBlockedByQuota')
  const pageAst = ts.createSourceFile('page.tsx', pageSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let preflightDecl = null
  const walkPage = n => {
    if (preflightDecl) return
    if (ts.isVariableDeclaration(n) && n.name.getText(pageAst) === 'preflightDirectorTurn') { preflightDecl = n; return }
    ts.forEachChild(n, walkPage)
  }
  walkPage(pageAst)
  assert.ok(preflightDecl, 'preflightDirectorTurn exists in app/builder/page.tsx')
  const preflightJs = transpile(`globalThis.preflightDirectorTurn = ${preflightDecl.initializer.arguments[0].getText(pageAst)};`, 'preflight.ts')
  const runPreflight = ({ env, quotaObj }) => {
    const toasts = []
    let topUpOpen = false
    let topUpReason = null
    const bqLib = createWorld({ env }).load('lib/quota/build-quota')
    const ctx = {
      process: { env },
      Date,
      Boolean,
      user: { id: USER_A },
      oneLiveTabSuperseded: false,
      SUPERSEDED_NOTICE_TITLE: 'Paused',
      SUPERSEDED_NOTICE_DETAIL: 'Paused',
      session: { isLoadingSession: false },
      awaitingDirectorReply: false,
      isExecutingSendRef: { current: false },
      questionSubmissionPendingRef: { current: false },
      activeTemplate: null,
      isGeneratingFinal: false,
      uploadedFiles: [],
      quota: quotaObj,
      isBuildBlockedByQuota: bqLib.isBuildBlockedByQuota,
      setTopUpReason: v => { topUpReason = v },
      setTopUpOpen: v => { topUpOpen = v },
      toast: t => { toasts.push(t) },
      STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: false,
      setBlockedSendNotice: () => {},
      nextBlockedSendNotice: (_p, c) => c,
      quotaBlockedSendNotice: c => c,
      uploadBlockedSendNotice: c => c,
      templateBlockedSendNotice: c => c,
      isTemplateGenerationReady: () => true,
      templateGenerationUnavailableReason: () => '',
      console: { warn: () => {}, log: () => {}, error: () => {} },
    }
    vm.runInNewContext(preflightJs, ctx)
    const allowed = ctx.preflightDirectorTurn('typed')
    return { allowed, toasts, topUpOpen, topUpReason }
  }
  // OFF: flat_strict monthly exhaustion (dailyAt=false, weeklyAt=false) NOT blocked (CA2-2427 parity)
  assert.equal(runPreflight({ env: {}, quotaObj: { status: stNov15, missingReceipt: false } }).allowed, true, 'preflightDirectorTurn OFF parity')
  // ON: 2000/2000 monthly + $0 reserve -> BLOCKED with Monthly limit reached + UTC reset date!
  const pfBlocked = runPreflight({ env: clientEnv, quotaObj: { status: stNov15, missingReceipt: false } })
  assert.equal(pfBlocked.allowed, false, 'preflightDirectorTurn ON blocks monthly exhaustion')
  assert.equal(pfBlocked.topUpOpen, true)
  assert.equal(pfBlocked.toasts[0]?.title, 'Monthly limit reached')
  assert.match(pfBlocked.toasts[0]?.description ?? '', /Dec 1, 2026 \(UTC\)/, 'toast shows next UTC month reset')
  // ON: 1999/2000 (1 cent fits) -> ALLOWED!
  const st1999 = { ...stNov15, spent: { ...stNov15.spent, monthlyCents: 1999 }, flags: { ...stNov15.flags, monthlyAt: false } }
  assert.equal(runPreflight({ env: clientEnv, quotaObj: { status: st1999, missingReceipt: false } }).allowed, true, 'preflightDirectorTurn ON allows 1999/2000')
  // ON: 2000/2000 + 1-cent positive reserve -> ALLOWED!
  assert.equal(runPreflight({ env: clientEnv, quotaObj: { status: stWithReserve, missingReceipt: false } }).allowed, true, 'preflightDirectorTurn ON allows 1c reserve')
  // ON (server turn receipts): missingReceipt=true -> BLOCKED!
  const pfMissing = runPreflight({ env: { ...clientEnv, NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' }, quotaObj: { status: st1999, missingReceipt: true } })
  assert.equal(pfMissing.allowed, false, 'preflightDirectorTurn blocks when missingReceipt=true')
  assert.equal(pfMissing.toasts[0]?.title, 'Usage unavailable')

  // Non-flat_strict (daily/weekly caps active): dailyAt=true still blocks even if flags.monthlyAt=false!
  const flatDailyAt = {
    tier: 'starter',
    caps: { dailyCents: 250, weeklyCents: 500, monthlyCents: 2000 },
    spent: { dailyCents: 250, weeklyCents: 250, monthlyCents: 250 },
    flags: { dailyNear: false, dailyAt: true, weeklyNear: false, weeklyAt: false, monthlyAt: false },
    walletBalanceCents: 0,
    resetAt: { daily: '2026-11-16T05:00:00.000Z', weekly: '2026-11-23T05:00:00.000Z' },
  }
  const wFlatStrict = createWorld({ env: { WALLET_DEBIT_SOURCE: 'flat', STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true' } })
  const bqFlat = wFlatStrict.load('lib/quota/build-quota')
  assert.equal(bqFlat.isBuildBlockedByQuota(flatDailyAt, { strict: true }), true, 'dailyAt=true still blocks in non-flat_strict mode')
  assert.equal(bqFlat.buildQuotaClaimFromStatus(flatDailyAt).r, 'daily_limit', 'daily_limit wins when daily cap hit first')
}

// -----------------------------------------------------------------------------
// Check 4: Paid Director REST POST live bq signing + pre-send WS refresh + Stop available
// -----------------------------------------------------------------------------
async function checkLiveBqRestAndWsRefresh() {
  const restEnv = {
    WALLET_DEBIT_SOURCE: 'flat_strict',
    STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
    STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true',
    DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
  }

  // 4a. Paid Director REST POSTs carry LIVE bq (not stale across 30s user-id cache!)
  const db = makeTransactionalDb({
    users: [{ id: USER_A, email: 'a@example.test', tier: 'starter', walletBalanceCents: 0 }],
    sessions: [{ id: SESSION_A, userId: USER_A }],
    transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 1999, tokens: 1_999_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
  })
  const wRest = createWorld({ env: restEnv, db, session: { user: { id: USER_A, email: 'a@example.test' } } })
  const signer = wRest.load('lib/studio-director-rest-sign')
  signer.clearDirectorRestSignCache()

  const paidPaths = [
    '/api/v1/slides/compose-one',
    '/api/v1/slides/refine-one',
    `/api/users/${USER_A}/templates/tpl_1/enrich`,
    `/api/sessions/${SESSION_A}/handoff`,
  ]
  for (const p of paidPaths) {
    const res1 = await signer.requireDirectorRestSignHeaders(USER_A, 'POST', { path: p })
    assert.equal(res1.ok, true, `paid POST ${p} signed`)
    const c1 = verifyRestHeader(res1.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
    assert.equal(c1.path, p)
    assert.deepEqual(c1.bq, { v: 1, ok: true, r: null, tier: 'starter', reset: null }, `paid POST ${p} gets live bq.ok=true at 1999/2000`)
  }

  // Spend the last cent WITHOUT clearing the 30s user-id cache: next paid POST MUST see live bq.ok=false!
  db.state.transactions.push({
    id: 'wt_last_cent',
    userId: USER_A,
    reason: 'token_usage',
    amountCents: 1,
    tokens: 1000,
    sourceRef: `token_usage:${WIDE_ID_2}`,
    createdAt: new Date(Date.UTC(2026, 10, 15, 12, 0, 0)),
  })
  for (const p of paidPaths) {
    const res2 = await signer.requireDirectorRestSignHeaders(USER_A, 'POST', { path: p })
    assert.equal(res2.ok, true, `paid POST ${p} still signs exhaustion claim for Director`)
    const c2 = verifyRestHeader(res2.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
    assert.deepEqual(c2.bq, {
      v: 1, ok: false, r: 'monthly_limit', tier: 'starter', reset: '2026-12-01T00:00:00.000Z',
    }, `paid POST ${p} reflects LIVE exhaustion (not cached!)`)
  }

  // Non-paid GET route MUST NOT carry bq
  const getRes = await signer.requireDirectorRestSignHeaders(USER_A, 'GET', { path: `/api/users/${USER_A}/templates` })
  assert.equal(getRes.ok, true)
  const getClaims = verifyRestHeader(getRes.headers['X-Deckster-Entitlement'], WS_SECRET, 'GET')
  assert.equal(getClaims.bq, undefined, 'GET routes omit bq')

  // Stale session (047) STILL refused locally with 401!
  signer.clearDirectorRestSignCache()
  const staleRes = await signer.requireDirectorRestSignHeaders('other_user', 'POST', { path: '/api/v1/slides/compose-one' })
  assert.equal(staleRes.ok, false)
  assert.equal(staleRes.status, 401, '047 stale-session 401 preserved')

  // Also works under DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED alone!
  const wRestFlagOnly = createWorld({
    env: { WALLET_DEBIT_SOURCE: 'flat_strict', DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true', DIRECTOR_WS_AUTH_SECRET: WS_SECRET },
    db,
    session: { user: { id: USER_A, email: 'a@example.test' } },
  })
  const flagOnlyRes = await wRestFlagOnly.load('lib/studio-director-rest-sign').requireDirectorRestSignHeaders(USER_A, 'POST', { path: '/api/v1/slides/compose-one' })
  assert.equal(flagOnlyRes.ok, true)
  const flagOnlyClaims = verifyRestHeader(flagOnlyRes.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
  assert.equal(flagOnlyClaims.bq.ok, false)
  assert.equal(flagOnlyClaims.bq.r, 'monthly_limit')

  // 4b. WS hook pre-send precheck + auth_refresh before paid sends, while Stop & cancels stay available!
  const hookSrc = readHead('hooks/use-deckster-websocket-v2.ts')
  assert.match(hookSrc, /NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED/, 'WS hook gates strict pre-send refresh')
  assert.equal(hookSrc.includes('studio-director-rest-sign'), false, 'WS hook never imports server rest signer')
  assert.equal(hookSrc.includes('director-rest-entitlement'), false, 'WS hook never imports server entitlement helper')

  // Execute the real sendMessageWhenConnected, sendControlMessage, and sendBuildControl functions from the hook AST!
  const hookAst = ts.createSourceFile('hook.ts', hookSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const findDecl = name => {
    let found = null
    const walk = n => {
      if (found) return
      if (ts.isVariableDeclaration(n) && n.name.getText(hookAst) === name) { found = n; return }
      if (ts.isFunctionDeclaration(n) && n.name?.getText(hookAst) === name) { found = n; return }
      ts.forEachChild(n, walk)
    }
    walk(hookAst)
    return found
  }
  const strictHelperDecl = findDecl('isStudioBuildQuotaStrictClientOn')
  const receiptHelperDecl = findDecl('isStudioServerTurnReceiptsClientOn')
  const sendWhenDecl = findDecl('sendMessageWhenConnected')
  const sendCtrlDecl = findDecl('sendControlMessage')
  const sendBuildCtrlDecl = findDecl('sendBuildControl')
  assert.ok(strictHelperDecl, 'WS hook defines isStudioBuildQuotaStrictClientOn')
  assert.ok(sendWhenDecl && sendCtrlDecl && sendBuildCtrlDecl)

  const scriptSrc = [
    strictHelperDecl.getText(hookAst),
    receiptHelperDecl ? receiptHelperDecl.getText(hookAst) : 'function isStudioServerTurnReceiptsClientOn() { return false }',
    'function isStudioStopCapabilityEnabled() { return process.env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === "true"; }',
    `globalThis.sendMessageWhenConnected = ${sendWhenDecl.initializer.arguments[0].getText(hookAst)};`,
    `globalThis.sendControlMessage = ${sendCtrlDecl.initializer.arguments[0].getText(hookAst)};`,
    `globalThis.sendBuildControl = ${sendBuildCtrlDecl.initializer.arguments[0].getText(hookAst)};`,
  ].join('\n')
  const compiled = transpile(scriptSrc, 'hook-exec.ts')

  async function runHookHarness({ strictOn = true, receiptsOn = false, precheckResp, wsTokenResp, lastReceiptId = null } = {}) {
    const sentFrames = []
    const fetchCalls = []
    const socket = { readyState: 1, send: raw => sentFrames.push(JSON.parse(raw)) }
    const env = {
      NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
      ...(strictOn ? { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true' } : {}),
      ...(receiptsOn ? { NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' } : {}),
    }
    const usageWorld = createWorld({ env })
    const usage = usageWorld.load('lib/studio-billing-usage')
    const mockFetch = async (url, init) => {
      fetchCalls.push({ url, init })
      if (String(url).startsWith('/api/wallet/precheck')) return typeof precheckResp === 'function' ? precheckResp(url, init) : precheckResp
      if (String(url).startsWith('/api/director/ws-token')) return typeof wsTokenResp === 'function' ? wsTokenResp(url, init) : wsTokenResp
      return { ok: true, status: 200, json: async () => ({ status: 'ok' }) }
    }
    const ctx = {
      process: { env },
      fetch: mockFetch,
      WebSocket: { OPEN: 1 },
      AbortController,
      setTimeout,
      clearTimeout,
      encodeURIComponent,
      Date,
      JSON,
      Promise,
      console: { log: () => {}, warn: () => {}, error: () => {} },
      debugLog: () => {},
      isStudioQuotaScreensOn: usage.isStudioQuotaScreensOn,
      walletPrecheckAllows: (f = mockFetch, opts) => usage.walletPrecheckAllows(f, opts),
      STUDIO_KNOWLEDGE_SEARCH_ON: false,
      STUDIO_RESEARCHER_OWNER_PROOF: false,
      STUDIO_ONE_LIVE_TAB_ENABLED: false,
      RESEARCHER_PROOF_TIMEOUT_MS: 4000,
      SEND_RECONNECT_TIMEOUT_MS: 1000,
      wsRef: { current: socket },
      socketSessionRef: { current: SESSION_A },
      sessionIdRef: { current: SESSION_A },
      userIdRef: { current: USER_A },
      connectionAttemptGenerationRef: { current: 1 },
      turnSubmissionLifecycleRef: { current: { active: true, generation: 1, sessionId: SESSION_A, userId: USER_A } },
      reconnectStatusRef: { current: 'idle' },
      lastTokenUsageMessageIdRef: { current: lastReceiptId },
      buildControlTokenRef: { current: 'ctrl-tok-1' },
      stopCapabilityRef: { current: { phase: 'building', canResume: false } },
      wsUrlRef: { current: 'wss://director.test/ws' },
      ensureConnected: () => {},
      takeFlowInstructions: () => undefined,
      createBuildControlRequestId: () => 'req-stop-1',
      getDirectorWsUrl: () => 'wss://director.test/ws',
      ServiceUrlConfigError: class ServiceUrlConfigError extends Error {},
      reportConfigurationError: () => {},
      BUILD_CONTROL_HTTP_TIMEOUT_MS: 4000,
      buildControlEndpointFromWsUrl: () => null,
      isCurrentBuildControlTransportSnapshot: () => true,
      researcherProofField: () => ({}),
      sendMessage: (text) => { socket.send(JSON.stringify({ type: 'user_message', data: { text } })); return true },
    }
    vm.runInNewContext(compiled, ctx)
    return { ctx, sentFrames, fetchCalls }
  }

  // Allowed paid send -> uncached GET precheck -> uncached ws-token -> auth_refresh -> user_message
  {
    const h = await runHookHarness({
      precheckResp: { status: 200, ok: true, json: async () => ({ ok: true, checked: true }) },
      wsTokenResp: { status: 200, ok: true, json: async () => ({ auth_enabled: true, auth_token: 'fresh-tok-1', bq_claim: true }) },
    })
    const ok = await h.ctx.sendMessageWhenConnected('Build deck')
    assert.equal(ok, true)
    assert.equal(h.fetchCalls[0].url, '/api/wallet/precheck')
    assert.equal(h.fetchCalls[0].init.method, 'GET')
    assert.equal(h.fetchCalls[0].init.cache, 'no-store')
    assert.equal(h.fetchCalls[1].url, `/api/director/ws-token?session_id=${SESSION_A}`)
    assert.equal(h.fetchCalls[1].init.cache, 'no-store')
    assert.deepEqual(h.sentFrames.map(f => f.type), ['auth_refresh', 'user_message'], 'auth_refresh lands BEFORE user_message')
    assert.equal(h.sentFrames[0].payload.token, 'fresh-tok-1')
  }

  // Blocked by precheck (402) -> 0 ws-token fetches, 0 user_message sent, BUT Stop & cancels still succeed!
  {
    const h = await runHookHarness({
      precheckResp: { status: 402, ok: false, json: async () => ({ code: 'wallet_capped', ok: false, checked: true }) },
      wsTokenResp: { status: 200, ok: true, json: async () => ({ auth_enabled: true, auth_token: 'should-not-run' }) },
    })
    const ok = await h.ctx.sendMessageWhenConnected('Build deck when exhausted')
    assert.equal(ok, false, '402 blocks paid user_message')
    assert.equal(h.sentFrames.length, 0, 'zero WS frames sent when blocked')

    // Paid job_retry is ALSO blocked when exhausted!
    h.ctx.sendControlMessage('job_retry', { job_id: 'job-1' })
    await settle()
    assert.equal(h.sentFrames.some(f => f.type === 'job_retry'), false, 'job_retry refused when quota exhausted')

    // Stop MUST still work when quota is exhausted!
    const stopId = h.ctx.sendBuildControl('stop', 'build-1')
    assert.equal(stopId, 'req-stop-1', 'Stop succeeds even when quota is at 0% + $0 reserve')
    assert.equal(h.sentFrames.some(f => f.type === 'build_control' && f.data?.action === 'stop'), true, 'Stop WS frame sent immediately')

    // Non-paid cancels also remain available!
    assert.equal(h.ctx.sendControlMessage('cancel_template_reuse'), true)
    assert.equal(h.sentFrames.some(f => f.type === 'cancel_template_reuse'), true)
    assert.equal(h.ctx.sendControlMessage('template_ingest_cancel', { job_id: 'ing-1' }), true)
    assert.equal(h.sentFrames.some(f => f.type === 'template_ingest_cancel'), true)
  }

  // ws-token refresh fails (503) -> fail closed, NO user_message sent!
  {
    const h = await runHookHarness({
      precheckResp: { status: 200, ok: true, json: async () => ({ ok: true, checked: true }) },
      wsTokenResp: { status: 503, ok: false, json: async () => ({ error: 'unavailable' }) },
    })
    const ok = await h.ctx.sendMessageWhenConnected('Build deck when ws-token 503')
    assert.equal(ok, false, 'failed pre-send bq refresh fails closed')
    assert.equal(h.sentFrames.length, 0)
  }

  // Paid job_retry when allowed -> precheck + auth_refresh BEFORE job_retry!
  {
    const h = await runHookHarness({
      precheckResp: { status: 200, ok: true, json: async () => ({ ok: true, checked: true }) },
      wsTokenResp: { status: 200, ok: true, json: async () => ({ auth_enabled: true, auth_token: 'retry-tok-1', bq_claim: true }) },
    })
    h.ctx.sendControlMessage('job_retry', { job_id: 'job-2' })
    await settle()
    assert.deepEqual(h.sentFrames.map(f => f.type), ['auth_refresh', 'job_retry'], 'job_retry refreshes bq before sending')
  }
}

// -----------------------------------------------------------------------------
// Check 5: Server-to-server turn receipts, owner lock, last_cent_race, browser refresh-only, missing receipt block
// -----------------------------------------------------------------------------
async function checkServerTurnReceiptsAndRace() {
  const nowSec = Math.floor(Date.UTC(2026, 10, 15, 12, 0, 0) / 1000)
  const receiptEnv = {
    WALLET_DEBIT_SOURCE: 'flat_strict',
    STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
    SERVER_TURN_RECEIPTS_ENABLED: 'true',
    SERVER_TURN_RECEIPTS_SECRET: RECEIPT_SECRET,
    METER_WEBHOOK_SECRET: METER_SECRET,
    DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
  }

  function makeSignedReceiptReq(payload, { secret = RECEIPT_SECRET, tsSec = nowSec, headerMode = 'receipt', tamperBody = null } = {}) {
    const raw = JSON.stringify(payload)
    const sig = signMeterStyle(secret, String(tsSec), raw)
    const headers = headerMode === 'meter'
      ? { 'content-type': 'application/json', 'x-mr-timestamp': String(tsSec), 'x-mr-signature': sig }
      : { 'content-type': 'application/json', 'x-turn-receipt-timestamp': String(tsSec), 'x-turn-receipt-signature': sig }
    return makeMockRequest({ headers, body: tamperBody ?? raw })
  }

  // 5a. Separate credentials & signature validation fail-closed checks
  {
    const db = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 0 }, { id: USER_B, tier: 'starter', walletBalanceCents: 0 }],
      sessions: [{ id: SESSION_A, userId: USER_A }, { id: SESSION_B, userId: USER_B }],
    })
    // Unconfigured secret -> 503
    const wNoSec = createWorld({ env: { ...receiptEnv, SERVER_TURN_RECEIPTS_SECRET: '' }, db })
    const rNoSec = await wNoSec.load('app/api/wallet/debit/route').POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000 }))
    assert.equal(rNoSec.status, 503, 'unset SERVER_TURN_RECEIPTS_SECRET fails closed 503')

    const w = createWorld({ env: receiptEnv, db })
    const debitRoute = w.load('app/api/wallet/debit/route')

    // Signed with METER_WEBHOOK_SECRET or DIRECTOR_WS_AUTH_SECRET -> 401!
    for (const wrongSec of [METER_SECRET, WS_SECRET, 'totally-wrong-secret']) {
      const rBad = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000 }, { secret: wrongSec }))
      assert.equal(rBad.status, 401, 'wrong/unrelated secret rejected 401')
    }

    // Tampered body -> 401
    const rTamper = await debitRoute.POST(makeSignedReceiptReq(
      { userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000 },
      { tamperBody: JSON.stringify({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1 }) },
    ))
    assert.equal(rTamper.status, 401, 'tampered raw bytes rejected 401')

    // Stale timestamp (> 300s skew) -> 401
    const rSkew = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000 }, { tsSec: nowSec - 301 }))
    assert.equal(rSkew.status, 401, 'stale timestamp rejected 401')

    // Legacy 8-hex messageId -> 400 (wide 32-hex ID required!)
    const rShort = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: 'msg_1234abcd', tokens: 1000 }))
    assert.equal(rShort.status, 400, 'legacy 8-hex messageId rejected; wide 32-hex required')

    // Session owned by USER_B while receipt claims USER_A -> 403
    const rMismatch = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_B, messageId: WIDE_ID_1, tokens: 1000 }))
    assert.equal(rMismatch.status, 403, 'owner/session mismatch rejected 403')

    // Nonexistent session -> 404
    const rNoSess = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: 'sess_missing', messageId: WIDE_ID_1, tokens: 1000 }))
    assert.equal(rNoSess.status, 404, 'missing session rejected 404')
    assert.equal(db.state.transactions.length, 0, 'zero ledger writes from rejected receipts')
  }

  // 5b. Detached turn + plan-first + repeat wide-ID idempotency + cross-owner collision refusal
  {
    const db = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 100 }, { id: USER_B, tier: 'starter', walletBalanceCents: 100 }],
      sessions: [{ id: SESSION_A, userId: USER_A }, { id: SESSION_B, userId: USER_B }],
    })
    const w = createWorld({ env: receiptEnv, db })
    const debitRoute = w.load('app/api/wallet/debit/route')

    // First delivery (detached turn, 1000 tokens = 1 cent -> fits Starter 2000 plan cap -> plan-first, wallet stays 100!)
    const r1 = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000, actionType: 'build', detached: true }))
    assert.equal(r1.status, 200)
    const b1 = await r1.json()
    assert.equal(b1.source, 'plan')
    assert.equal(b1.deducted, false)
    assert.equal(b1.duplicate, false)
    assert.equal(b1.balanceCents, 100, 'plan-first leaves prepaid wallet untouched')
    assert.equal(db.state.transactions.length, 1)

    // Repeat delivery of exact same wide messageId (also works with meter header names) -> idempotent no-op!
    const rDup = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000, actionType: 'build', detached: true }, { headerMode: 'meter' }))
    assert.equal(rDup.status, 200)
    const bDup = await rDup.json()
    assert.equal(bDup.duplicate, true, 'repeat wide messageId is an idempotent no-op')
    assert.equal(db.state.transactions.length, 1, 'ZERO duplicate ledger rows')
    assert.equal(db.state.users.get(USER_A).walletBalanceCents, 100)

    // Cross-owner attempt with same wide messageId -> 409!
    const rCross = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_B, sessionId: SESSION_B, messageId: WIDE_ID_1, tokens: 1000 }))
    assert.equal(rCross.status, 409, 'cross-owner reuse of wide messageId rejected 409')
    assert.equal(db.state.transactions.length, 1)
  }

  // 5c. last_cent_race — TWO concurrent workers racing final 1 cent of plan allowance & final 1 cent of wallet reserve!
  {
    // Race A: 1999/2000 plan spent, $0 wallet reserve; 2 concurrent 1-cent receipts!
    const dbPlanRace = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 0 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 1999, tokens: 1_999_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    })
    const wPlanRace = createWorld({ env: receiptEnv, db: dbPlanRace })
    const routeA = wPlanRace.load('app/api/wallet/debit/route')
    const [p1, p2] = await Promise.all([
      routeA.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_2, tokens: 1000 })),
      routeA.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_3, tokens: 1000 })),
    ])
    assert.equal(p1.status, 200)
    assert.equal(p2.status, 200)
    const [bp1, bp2] = [await p1.json(), await p2.json()]
    const uncappedCount = [bp1, bp2].filter(b => b.capped === false).length
    const cappedCount = [bp1, bp2].filter(b => b.capped === true).length
    assert.equal(uncappedCount, 1, 'last_cent_race (plan): strictly 1 worker wins final plan cent')
    assert.equal(cappedCount, 1, 'last_cent_race (plan): strictly 1 worker sees capped=true')
    assert.ok(dbPlanRace.state.locks >= 2, 'owner row lock acquired by both workers')

    // Race B: 2000/2000 plan spent, 1 cent wallet reserve; 2 concurrent 1-cent receipts!
    const dbWalletRace = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 1 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 2000, tokens: 2_000_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    })
    const wWalletRace = createWorld({ env: receiptEnv, db: dbWalletRace })
    const routeB = wWalletRace.load('app/api/wallet/debit/route')
    const [w1, w2] = await Promise.all([
      routeB.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_2, tokens: 1000 })),
      routeB.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_3, tokens: 1000 })),
    ])
    const [bw1, bw2] = [await w1.json(), await w2.json()]
    assert.equal([bw1, bw2].filter(b => b.deducted === true && b.source === 'topup').length, 1, 'last_cent_race (wallet): strictly 1 topup debit succeeds')
    assert.equal([bw1, bw2].filter(b => b.deducted === false && b.capped === true).length, 1, 'last_cent_race (wallet): 2nd worker recorded capped without negative balance')
    assert.equal(dbWalletRace.state.users.get(USER_A).walletBalanceCents, 0, 'last_cent_race (wallet): final reserve is 0 (ZERO double-spend!)')

    // Race C: 2 concurrent workers deliver the SAME wide messageId!
    const dbDupRace = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 50 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 2000, tokens: 2_000_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    })
    const wDupRace = createWorld({ env: receiptEnv, db: dbDupRace })
    const routeC = wDupRace.load('app/api/wallet/debit/route')
    const [d1, d2] = await Promise.all([
      routeC.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_4, tokens: 10_000 })),
      routeC.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_4, tokens: 10_000 })),
    ])
    const [bd1, bd2] = [await d1.json(), await d2.json()]
    assert.equal([bd1, bd2].filter(b => b.duplicate === false).length, 1)
    assert.equal([bd1, bd2].filter(b => b.duplicate === true).length, 1)
    assert.equal(dbDupRace.state.transactions.filter(t => t.sourceRef === `token_usage:${WIDE_ID_4}`).length, 1, 'strictly 1 ledger row for concurrent duplicate wide ID')
    assert.equal(dbDupRace.state.users.get(USER_A).walletBalanceCents, 40, 'strictly 1 debit of 10 cents (50 -> 40)')
  }

  // 5d. Browser refresh-only + block on missing receipt (debit route, precheck route, useQuota hook!)
  {
    const db = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 100 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
    })
    const w = createWorld({ env: receiptEnv, db, session: { user: { id: USER_A } } })
    const debitRoute = w.load('app/api/wallet/debit/route')
    const precheckRoute = w.load('app/api/wallet/precheck/route')

    // Browser POSTs without server receipt present -> 409 missing_turn_receipt, ZERO debit written!
    const rMissing = await debitRoute.POST(makeMockRequest({ body: { messageId: WIDE_ID_1, tokens: 50_000, actionType: 'build' } }))
    assert.equal(rMissing.status, 409, 'browser POST with missing server receipt returns 409')
    const bMissing = await rMissing.json()
    assert.equal(bMissing.code, 'missing_turn_receipt')
    assert.equal(bMissing.receiptFound, false)
    assert.equal(bMissing.blocked, true)
    assert.equal(db.state.transactions.length, 0, 'browser CANNOT debit wallet under SERVER_TURN_RECEIPTS_ENABLED=true')
    assert.equal(db.state.users.get(USER_A).walletBalanceCents, 100)

    // Browser POSTs non-wide messageId -> 409 missing_turn_receipt without ledger write!
    const rBadId = await debitRoute.POST(makeMockRequest({ body: { messageId: 'short-client-id', refreshOnly: true } }))
    assert.equal(rBadId.status, 409, 'non-wide browser messageId rejected 409')

    // Precheck with missing receipt messageId (including plain Request without nextUrl & whitespace-only param) -> 409!
    const pMissing = await precheckRoute.GET(makeMockRequest({ method: 'GET', url: `http://localhost/api/wallet/precheck?messageId=${WIDE_ID_1}` }))
    assert.equal(pMissing.status, 409, 'precheck blocks on missing server receipt')
    assert.equal((await pMissing.json()).code, 'missing_turn_receipt')
    const pBlank = await precheckRoute.GET({ url: 'http://localhost/api/wallet/precheck?messageId=%20%20' })
    assert.equal(pBlank.status, 409, 'precheck blocks on whitespace-only messageId on plain Request')
    assert.equal((await pBlank.json()).code, 'missing_turn_receipt')

    // Now Director posts the signed server receipt -> 200!
    const rServer = await debitRoute.POST(makeSignedReceiptReq({ userId: USER_A, sessionId: SESSION_A, messageId: WIDE_ID_1, tokens: 1000 }))
    assert.equal(rServer.status, 200)

    // Browser refresh-only call now succeeds (200, receiptFound: true, ZERO extra debit)!
    const rRefresh = await debitRoute.POST(makeMockRequest({ body: { messageId: WIDE_ID_1, refreshOnly: true } }))
    assert.equal(rRefresh.status, 200)
    const bRefresh = await rRefresh.json()
    assert.equal(bRefresh.refreshOnly, true)
    assert.equal(bRefresh.receiptFound, true)
    assert.equal(bRefresh.blocked, false)
    assert.equal(db.state.transactions.length, 1, 'browser refresh writes zero extra rows')

    // Precheck with landed receipt -> 200 { ok: true, checked: true }!
    const pLanded = await precheckRoute.GET(makeMockRequest({ method: 'GET', url: `http://localhost/api/wallet/precheck?messageId=${WIDE_ID_1}` }))
    assert.equal(pLanded.status, 200)
    assert.deepEqual(await pLanded.json(), { ok: true, checked: true })

    // Verify hooks/use-quota.ts behavior in server-receipt mode (refresh-only, NO tokens sent, blocks on missing receipt)
    const hookFetchCalls = []
    let hookState = { status: null, isLoading: true, lastCostCents: null, overflow: false, capped: false, missingReceipt: false }
    const makeReactHarness = () => {
      const slots = []
      const effects = []
      let cursor = 0
      return {
        reset: () => { cursor = 0 },
        flush: async () => { while (effects.length) { effects.shift()(); await settle(5) } },
        api: {
          useState(init) {
            const i = cursor++
            if (!(i in slots)) slots[i] = { val: typeof init === 'function' ? init() : init }
            return [slots[i].val, next => { slots[i].val = typeof next === 'function' ? next(slots[i].val) : next }]
          },
          useRef(init) { const i = cursor++; return slots[i] ||= { current: init } },
          useCallback: fn => fn,
          useEffect(fn, deps) {
            const i = cursor++
            const prev = slots[i]
            if (!prev || !deps || deps.some((d, idx) => d !== prev.deps[idx])) {
              slots[i] = { deps }
              effects.push(fn)
            }
          },
        },
      }
    }
    const reactH = makeReactHarness()
    let debitResponse = { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', receiptFound: false, blocked: true }) }
    const quotaSnapshot = {
      tier: 'starter', tierLabel: 'Starter',
      caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 1 },
      remainingPct: { daily: 0.9995, weekly: 0.9995, monthly: 0.9995 },
      flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: false },
      walletBalanceCents: 100,
      resetAt: { daily: '2026-12-01T00:00:00.000Z', weekly: '2026-12-01T00:00:00.000Z', monthly: '2026-12-01T00:00:00.000Z' },
      totals: { monthTokens: 1000, monthSpendCents: 1, lifetimeTokens: 1000, lifetimeSpendCents: 1 },
    }
    const wUseQuota = createWorld({
      env: {
        NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true',
      },
      externals: {
        react: reactH.api,
        'next-auth/react': { useSession: () => ({ data: { user: { id: USER_A } } }) },
      },
      globals: {
        fetch: async (url, init) => {
          hookFetchCalls.push({ url, init })
          if (url === '/api/usage/quota') return { ok: true, status: 200, json: async () => quotaSnapshot }
          if (url === '/api/wallet/debit') return debitResponse
          throw new Error(`unexpected fetch ${url}`)
        },
      },
    })
    const { useQuota } = wUseQuota.load('hooks/use-quota')
    const usagePayload = { turn: { total_tokens: 1000, tokens_in: 500, tokens_out: 500, cached_tokens_in: 0, reasoning_tokens: 0, per_stage: [] }, session: { total_tokens: 1000, tokens_in: 500, tokens_out: 500, cached_tokens_in: 0, reasoning_tokens: 0, per_stage: [] }, coverage: 'full', action_type: 'build' }

    // Render 1: missing receipt -> sends refreshOnly: true (NO tokens!), sets missingReceipt=true & capped=true!
    reactH.reset()
    hookState = useQuota(usagePayload, WIDE_ID_1)
    await reactH.flush()
    reactH.reset()
    hookState = useQuota(usagePayload, WIDE_ID_1)
    const debitCall = hookFetchCalls.find(c => c.url === '/api/wallet/debit')
    assert.ok(debitCall, 'useQuota calls /api/wallet/debit in refresh-only mode')
    const sentBody = JSON.parse(debitCall.init.body)
    assert.equal(sentBody.refreshOnly, true, 'browser sends refreshOnly: true')
    assert.equal(sentBody.tokens, undefined, 'browser NEVER sends client tokens under server receipts')
    assert.equal(hookState.missingReceipt, true, 'useQuota sets missingReceipt=true when receipt is missing')
    assert.equal(hookState.capped, true, 'useQuota blocks (capped=true) when receipt is missing')

    // Render 2: receipt lands on server -> refresh succeeds and clears missingReceipt!
    debitResponse = { ok: true, status: 200, json: async () => ({ receiptFound: true, refreshOnly: true, blocked: false, costCents: 1, deducted: false, capped: false, quota: quotaSnapshot }) }
    reactH.reset()
    hookState = useQuota({ ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2000 } }, WIDE_ID_2)
    await reactH.flush()
    reactH.reset()
    hookState = useQuota({ ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2000 } }, WIDE_ID_2)
    assert.equal(hookState.missingReceipt, false, 'useQuota clears missingReceipt once receipt lands')
    assert.equal(hookState.capped, false)
  }
}

// -----------------------------------------------------------------------------
// Check 6: Exact-once strip helper & negative-control mutants (active once Commit 2 lands)
// -----------------------------------------------------------------------------
async function checkStripAndMutants() {
  const stripPath = path.join(ROOT, 'scripts/studio-051-real-limit-strip.mjs')
  assert.ok(fs.existsSync(stripPath), 'scripts/studio-051-real-limit-strip.mjs exists')
  const mod = await import('./studio-051-real-limit-strip.mjs')
  const registry = await import('./studio-later-changes.mjs')
  const mod076 = fs.existsSync(path.join(ROOT, 'scripts/studio-076-spendable-credits-strip.mjs'))
    ? await import('./studio-076-spendable-credits-strip.mjs')
    : null

  assert.equal(mod.REAL_LIMIT_051_BASE_COMMIT, BASE_COMMIT)
  assert.equal(mod.stripRealLimit051Later.stripFirst, true, 'stripRealLimit051Later has stripFirst=true')
  assert.ok(registry.LATER_STRIPS.includes(mod.stripRealLimit051Later), 'registered in LATER_STRIPS')

  for (const rel of mod.REAL_LIMIT_051_FILES) {
    const headRaw = readHead(rel)
    const head = mod076 ? mod076.stripSpendableCredits076Later(rel, headRaw) : headRaw
    const base = readBase(rel)
    assert.notEqual(head, base, `${rel} is actually modified`)
    const restored = mod.stripRealLimit051(rel, head)
    assert.equal(restored, base, `${rel}: stripRealLimit051 restores ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(mod.stripRealLimit051Later(rel, base), base, `${rel}: stripRealLimit051Later is idempotent on base`)
    assert.throws(() => mod.stripRealLimit051(rel, base), /expected exact 1 match/, `${rel}: strict strip fails closed on missing hunk`)
  }

  // Negative-control mutants: ensure our behavioral checks catch planted regressions!
  const usageSrc = readHead('lib/studio-billing-usage.ts')
  const mutPost = usageSrc.replace('method: "GET", cache: "no-store"', 'method: "POST"')
  assert.notEqual(mutPost, usageSrc, 'mutant 1 applies')
  {
    const w = createWorld({ env: { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true' }, overrides: { 'lib/studio-billing-usage.ts': mutPost } })
    let sawMethod = null
    await w.load('lib/studio-billing-usage').walletPrecheckAllows(async (_u, init) => { sawMethod = init?.method; return { status: 200, ok: true, json: async () => ({ ok: true, checked: true }) } })
    assert.notEqual(sawMethod, 'GET', 'mutant 1 caught: reverted GET back to POST')
  }

  const bqSrc = readHead('lib/quota/build-quota.ts')
  const mutDropMonthly = bqSrc.replace('!fitsWithinStrictCaps(', 'false && !fitsWithinStrictCaps(')
  assert.notEqual(mutDropMonthly, bqSrc, 'mutant 2 applies')
  {
    const w = createWorld({ env: { STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', WALLET_DEBIT_SOURCE: 'flat_strict' }, overrides: { 'lib/quota/build-quota.ts': mutDropMonthly } })
    const blocked = w.load('lib/quota/build-quota').isBuildBlockedByQuota({
      tier: 'starter',
      caps: { monthlyCents: 2000 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 2000 },
      flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyAt: true },
      walletBalanceCents: 0,
      resetAt: { daily: '2026-12-01T00:00:00.000Z', weekly: '2026-12-01T00:00:00.000Z', monthly: '2026-12-01T00:00:00.000Z' },
    })
    assert.equal(blocked, false, 'mutant 2 caught: dropping fitsWithinStrictCaps fails open')
  }

  // Ensure lib/director-rest-entitlement.ts remains untouched (PR #312 blob preserved!)
  assert.equal(readHead('lib/director-rest-entitlement.ts'), readBase('lib/director-rest-entitlement.ts'), 'lib/director-rest-entitlement.ts blob preserved untouched')
}

async function main() {
  let passed = 0
  const run = async (label, fn) => {
    await fn()
    passed += 1
    console.log(`PASS [${passed}] ${label}`)
  }
  try {
    await run('1. CA2-2427 OFF parity vs ea77bf89 (all recorded UAT flags ON, all non-true spellings, bare-VM safety)', checkOffParity)
    await run('2. E10-1 uncached GET /api/wallet/precheck requiring 200 + checked===true + ok===true (fail-closed)', checkStrictPrecheck)
    await run('3. E15-2 & D-6 strict_month (fitsWithinCaps 1c/reserve, monthlyAt, monthly_limit, next UTC month reset, shared isBuildBlockedByQuota, monthly-only meters)', checkStrictMonth)
    await run('4. Live bq signing on paid Director REST POSTs (047/020 preserved) + pre-send WS refresh + Stop always available', checkLiveBqRestAndWsRefresh)
    await run('5. Server-to-server turn receipts (separate secret, owner+session match, wide ID, owner-lock last_cent_race, detached turns, repeat receipts, browser refresh-only & missing receipt block)', checkServerTurnReceiptsAndRace)
    await run('6. Exact-once strip helper recovery of ea77bf89 + negative-control mutants + PR #312 preservation', checkStripAndMutants)
    console.log(`\nPASS — ${passed}/${passed} Piece 051 Studio checks passed`)
  } finally {
    releaseNetwork()
  }
}

await main()
