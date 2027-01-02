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
import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'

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
function readAtCommit(ref, rel) {
  const key = `${ref}:${rel}`
  if (!baseCache.has(key)) {
    baseCache.set(
      key,
      execFileSync('/opt/homebrew/bin/git', ['show', `${ref}:${rel}`], {
        cwd: ROOT,
        env: cleanGitEnv(),
        encoding: 'utf8',
        maxBuffer: 1 << 26,
      }),
    )
  }
  return baseCache.get(key)
}
function readBase(rel) {
  return readAtCommit(BASE_COMMIT, rel)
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
  let streamConsumed = false
  return {
    method,
    url,
    nextUrl: new URL(url),
    headers: {
      get: name => hMap.get(String(name).toLowerCase()) ?? null,
      has: name => hMap.has(String(name).toLowerCase()),
    },
    body: {
      getReader() {
        return {
          async read() {
            if (streamConsumed) return { done: true, value: undefined }
            streamConsumed = true
            return { done: false, value: new Uint8Array(rawBuf) }
          },
          async cancel() {
            streamConsumed = true
          },
        }
      },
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
        async findFirst({ where, select }) {
          state.queries.push(['chatSession.findFirst', where])
          await tick()
          if (state.dbThrows) throw new Error('db down')
          for (const s of state.sessions.values()) {
            if (where.id !== undefined && s.id !== where.id) continue
            if (where.userId !== undefined && s.userId !== where.userId) continue
            if (where.status?.not !== undefined && s.status === where.status.not) continue
            if (!select) return { ...s }
            const out = {}
            for (const k of Object.keys(select)) if (select[k]) out[k] = s[k]
            return out
          }
          return null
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
      if (spec.startsWith('./') || spec.startsWith('../')) {
        return load(path.posix.normalize(path.posix.join(path.posix.dirname(resolvedRel), spec)))
      }
      throw new Error(`Unexpected require(${JSON.stringify(spec)}) in ${resolvedRel}`)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      Buffer,
      Uint8Array,
      TextEncoder,
      TextDecoder,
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
      announceQuotaRefusal: usage.announceQuotaRefusal,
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

    // Browser POSTs non-wide (old short) messageId -> goes by quota alone (200, NO 409, ZERO ledger write!) (CA2-2525 §D.3)
    const rBadId = await debitRoute.POST(makeMockRequest({ body: { messageId: 'short-client-id', refreshOnly: true } }))
    assert.equal(rBadId.status, 200, 'old short non-wide browser messageId goes by quota alone (no 409)')
    const bBadId = await rBadId.json()
    assert.equal(bBadId.blocked, false)
    assert.equal(bBadId.receiptRequired, false)
    assert.equal(db.state.transactions.length, 0, 'non-wide browser refresh writes zero ledger rows')

    // Precheck with missing wide receipt messageId (including plain Request without nextUrl) -> 409!
    const pMissing = await precheckRoute.GET(makeMockRequest({ method: 'GET', url: `http://localhost/api/wallet/precheck?messageId=${WIDE_ID_1}` }))
    assert.equal(pMissing.status, 409, 'precheck blocks on missing server receipt for wide ID')
    assert.equal((await pMissing.json()).code, 'missing_turn_receipt')
    const pPlainMissing = await precheckRoute.GET({ url: `http://localhost/api/wallet/precheck?messageId=${WIDE_ID_1}` })
    assert.equal(pPlainMissing.status, 409, 'precheck blocks on missing wide receipt on plain Request without nextUrl')
    assert.equal((await pPlainMissing.json()).code, 'missing_turn_receipt')
    // Blank / non-wide messageId -> goes by quota alone (200, NO 409!) (CA2-2525 §D.3)
    const pBlank = await precheckRoute.GET({ url: 'http://localhost/api/wallet/precheck?messageId=%20%20' })
    assert.equal(pBlank.status, 200, 'precheck goes by quota alone on blank/non-wide messageId')
    assert.deepEqual(await pBlank.json(), { ok: true, checked: true })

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

    // Render 2: a DIFFERENT turn (WIDE_ID_2) landing MUST NOT clear unresolved WIDE_ID_1 (REPAIR-GEMINI-C L42-49 wide-ID set)!
    debitResponse = { ok: true, status: 200, json: async () => ({ receiptFound: true, refreshOnly: true, blocked: false, costCents: 1, deducted: false, capped: false, quota: quotaSnapshot }) }
    reactH.reset()
    hookState = useQuota({ ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2000 } }, WIDE_ID_2)
    await reactH.flush()
    reactH.reset()
    hookState = useQuota({ ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2000 } }, WIDE_ID_2)
    assert.equal(hookState.missingReceipt, true, 'confirming WIDE_ID_2 keeps unresolved WIDE_ID_1 blocked')
    assert.equal(hookState.capped, true)

    // Render 3: exact WIDE_ID_1 receipt lands on server -> refresh succeeds and clears missingReceipt!
    reactH.reset()
    hookState = useQuota({ ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2001 } }, WIDE_ID_1)
    await reactH.flush()
    reactH.reset()
    hookState = useQuota({ ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2001 } }, WIDE_ID_1)
    assert.equal(hookState.missingReceipt, false, 'useQuota clears missingReceipt once exact unresolved receipt lands')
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
  const mod058 = fs.existsSync(path.join(ROOT, 'scripts/studio-058-close-deck-strip.mjs'))
    ? await import('./studio-058-close-deck-strip.mjs')
    : null
  const mod063 = fs.existsSync(path.join(ROOT, 'scripts/studio-063-safe-slide-menu-strip.mjs'))
    ? await import('./studio-063-safe-slide-menu-strip.mjs')
    : null
  const mod065 = fs.existsSync(path.join(ROOT, 'scripts/studio-065-stop-export-strip.mjs'))
    ? await import('./studio-065-stop-export-strip.mjs')
    : null
  const mod068 = fs.existsSync(path.join(ROOT, 'scripts/studio-068-refine-status-strip.mjs'))
    ? await import('./studio-068-refine-status-strip.mjs')
    : null
  const mod069 = fs.existsSync(path.join(ROOT, 'scripts/studio-069-job-end-strip.mjs'))
    ? await import('./studio-069-job-end-strip.mjs')
    : null
  const mod072 = fs.existsSync(path.join(ROOT, 'scripts/studio-072-outline-detail-strip.mjs'))
    ? await import('./studio-072-outline-detail-strip.mjs')
    : null
  const mod077 = fs.existsSync(path.join(ROOT, 'scripts/studio-077-no-checkout-strip.mjs'))
    ? await import('./studio-077-no-checkout-strip.mjs')
    : null
  const mod078 = fs.existsSync(path.join(ROOT, 'scripts/studio-078-draft-while-busy-strip.mjs'))
    ? await import('./studio-078-draft-while-busy-strip.mjs')
    : null
  const mod079 = fs.existsSync(path.join(ROOT, 'scripts/studio-079-error-page-strip.mjs'))
    ? await import('./studio-079-error-page-strip.mjs')
    : null
  const mod080 = fs.existsSync(path.join(ROOT, 'scripts/studio-080-cost-alerts-strip.mjs'))
    ? await import('./studio-080-cost-alerts-strip.mjs')
    : null

  assert.equal(mod.REAL_LIMIT_051_BASE_COMMIT, BASE_COMMIT)
  assert.equal(mod.stripRealLimit051Later.stripFirst, true, 'stripRealLimit051Later has stripFirst=true')
  assert.ok(registry.LATER_STRIPS.includes(mod.stripRealLimit051Later), 'registered in LATER_STRIPS')

  const { stripStopCapability057, STOP_CAPABILITY_057_BASE_COMMIT } = await import('./studio-057-stop-capability-strip.mjs')
  for (const rel of mod.REAL_LIMIT_051_PRODUCT_FILES) {
    let head = readHead(rel)
    if (mod080) head = mod080.stripCostAlerts080Later(rel, head)
    if (mod079) head = mod079.stripErrorPage079Later(rel, head)
    if (mod078) head = mod078.stripDraftWhileBusy078Later(rel, head)
    if (mod077) head = mod077.stripNoCheckout077Later(rel, head)
    if (mod072) head = mod072.stripOutlineDetail072Later(rel, head)
    if (mod069) head = mod069.stripJobEnd069Later(rel, head)
    if (mod068) head = mod068.stripRefineStatus068Later(rel, head)
    if (mod065) head = mod065.stripStopExport065Later(rel, head)
    if (mod063) head = mod063.stripSafeSlideMenu063Later(rel, head)
    if (mod058) head = mod058.stripCloseDeck058Later(rel, head)
    if (mod076) head = mod076.stripSpendableCredits076Later(rel, head)
    head = stripManualGeometry111R2Later(rel, head)
    const base = readBase(rel)
    assert.notEqual(head, base, `${rel} is actually modified`)
    const restored = mod.stripRealLimit051(rel, head)
    if (rel === 'app/builder/page.tsx' || rel === 'hooks/use-deckster-websocket-v2.ts') {
      assert.equal(
        stripStopCapability057(rel, restored),
        readAtCommit(STOP_CAPABILITY_057_BASE_COMMIT, rel),
        `${rel}: stripRealLimit051 + stripStopCapability057 restores ${STOP_CAPABILITY_057_BASE_COMMIT.slice(0, 8)} byte-for-byte`,
      )
    } else {
      assert.equal(restored, base, `${rel}: stripRealLimit051 restores ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    }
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

// -----------------------------------------------------------------------------
// Check 7: CHIEF CA2-2525 §D Studio fixes (§D.1–§D.5)
// -----------------------------------------------------------------------------
async function checkChiefCa22525SectionD() {
  const failures = []
  const sub = async (id, fn) => {
    try {
      await fn()
    } catch (err) {
      failures.push(`${id}: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  // §D.1 — 0-token turns must not lock the chat (remember token_usage message ID ONLY if turn > 0 tokens)
  await sub('§D.1', async () => {
    const hookSrc = readHead('hooks/use-deckster-websocket-v2.ts')
    const hookAst = ts.createSourceFile('hook.ts', hookSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const findNode = pred => {
      let found = null
      const walk = n => {
        if (found) return
        if (pred(n)) { found = n; return }
        ts.forEachChild(n, walk)
      }
      walk(hookAst)
      return found
    }
    const receiptHelper = findNode(n => ts.isFunctionDeclaration(n) && n.name?.getText(hookAst) === 'isStudioServerTurnReceiptsClientOn')
    const trackedHelper = findNode(n => ts.isFunctionDeclaration(n) && n.name?.getText(hookAst) === 'trackedTurnReceiptMessageId')
    const wideReDecl = findNode(n => ts.isVariableStatement(n) && n.getText(hookAst).includes('WIDE_TOKEN_USAGE_MESSAGE_ID_RE'))
    const tokenUsageCase = findNode(n => ts.isCaseClause(n) && n.expression.getText(hookAst) === "'token_usage'")
    assert.ok(receiptHelper && tokenUsageCase, 'WS hook has token_usage handler and receipts flag helper')

    const caseBodySrc = tokenUsageCase.statements.map(s => s.getText(hookAst)).join('\n')
    const runnerSrc = [
      wideReDecl ? wideReDecl.getText(hookAst) : '',
      receiptHelper.getText(hookAst),
      trackedHelper ? trackedHelper.getText(hookAst) : '',
      `globalThis.handleTokenUsage = function(message) {`,
      `  const newState = {};`,
      `  switch ('token_usage') { case 'token_usage': ${caseBodySrc} }`,
      `  return { newState, tracked: lastTokenUsageMessageIdRef.current };`,
      `};`,
    ].join('\n')
    const compiled = transpile(runnerSrc, 'd1-token-usage.ts')
    const lastTokenUsageMessageIdRef = { current: null }
    const ctx = {
      process: { env: { NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' } },
      lastTokenUsageMessageIdRef,
      Number,
      RegExp,
      debugLog: () => {},
    }
    vm.runInNewContext(compiled, ctx)

    // 0-token turn MUST NOT be remembered!
    ctx.handleTokenUsage({
      message_id: WIDE_ID_1,
      payload: { turn: { total_tokens: 0 }, session: { total_tokens: 0 }, coverage: 'full', action_type: 'clarify' },
    })
    assert.equal(lastTokenUsageMessageIdRef.current, null, '0-token turn must NOT be remembered in lastTokenUsageMessageIdRef')

    // Missing/negative/NaN turn tokens MUST NOT be remembered!
    ctx.handleTokenUsage({
      message_id: WIDE_ID_1,
      payload: { turn: { total_tokens: -5 }, session: { total_tokens: 0 }, coverage: 'full', action_type: null },
    })
    assert.equal(lastTokenUsageMessageIdRef.current, null, 'negative-token turn must NOT be remembered')
    ctx.handleTokenUsage({
      message_id: WIDE_ID_1,
      payload: { turn: {}, session: { total_tokens: 0 }, coverage: 'full', action_type: null },
    })
    assert.equal(lastTokenUsageMessageIdRef.current, null, 'missing total_tokens turn must NOT be remembered')

    // Paid turn (> 0 tokens, wide ID) IS remembered!
    ctx.handleTokenUsage({
      message_id: WIDE_ID_2,
      payload: { turn: { total_tokens: 1500 }, session: { total_tokens: 1500 }, coverage: 'full', action_type: 'build' },
    })
    assert.equal(lastTokenUsageMessageIdRef.current, WIDE_ID_2, '>0-token wide turn IS remembered')

    // Subsequent 0-token turn MUST NOT overwrite previously landed paid turn ID!
    ctx.handleTokenUsage({
      message_id: WIDE_ID_3,
      payload: { turn: { total_tokens: 0 }, session: { total_tokens: 1500 }, coverage: 'full', action_type: 'status' },
    })
    assert.equal(lastTokenUsageMessageIdRef.current, WIDE_ID_2, 'subsequent 0-token turn must NOT overwrite tracked wide ID')

    // Old short non-wide ID even with > 0 tokens MUST NOT be remembered (§D.3)!
    lastTokenUsageMessageIdRef.current = null
    ctx.handleTokenUsage({
      message_id: 'msg_1234abcd',
      payload: { turn: { total_tokens: 1200 }, session: { total_tokens: 2700 }, coverage: 'full', action_type: 'build' },
    })
    assert.equal(lastTokenUsageMessageIdRef.current, null, 'old short non-wide ID must NOT be remembered in lastTokenUsageMessageIdRef')

    // restoreMessages must NOT restore a 0-token or old short ID into lastTokenUsageMessageIdRef!
    assert.equal(
      hookSrc.includes('lastTokenUsageMessageIdRef.current = (sessionState as any).tokenUsageMessageId || null'),
      false,
      'restoreMessages must gate restored tokenUsageMessageId on >0 tokens & wide ID',
    )
  })

  // §D.2 — Missing receipt escape (re-ask precheck/quota on next send BEFORE blocking, clear if landed, still block if missing)
  await sub('§D.2', async () => {
    const quotaSnapshot = {
      tier: 'starter', tierLabel: 'Starter',
      caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 10 },
      remainingPct: { daily: 0.995, weekly: 0.995, monthly: 0.995 },
      flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: false },
      walletBalanceCents: 100,
      resetAt: { daily: '2026-12-01T00:00:00.000Z', weekly: '2026-12-01T00:00:00.000Z', monthly: '2026-12-01T00:00:00.000Z' },
      totals: { monthTokens: 10_000, monthSpendCents: 10, lifetimeTokens: 10_000, lifetimeSpendCents: 10 },
    }
    const cappedSnapshot = {
      ...quotaSnapshot,
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 2000 },
      remainingPct: { daily: 0, weekly: 0, monthly: 0 },
      flags: { ...quotaSnapshot.flags, monthlyAt: true },
      walletBalanceCents: 0,
    }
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

    const fetchLog = []
    let precheckReply = { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', ok: false, checked: true, blocked: true }) }
    let debitReply = { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', receiptFound: false, blocked: true }) }
    const reactH = makeReactHarness()
    const envOn = {
      NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
      NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true',
    }
    const wQuota = createWorld({
      env: envOn,
      externals: {
        react: reactH.api,
        'next-auth/react': { useSession: () => ({ data: { user: { id: USER_A } } }) },
      },
      globals: {
        fetch: async (url, init) => {
          fetchLog.push({ url, init })
          if (String(url).startsWith('/api/usage/quota')) return { ok: true, status: 200, json: async () => quotaSnapshot }
          if (String(url).startsWith('/api/wallet/debit')) return debitReply
          if (String(url).startsWith('/api/wallet/precheck')) return precheckReply
          throw new Error(`unexpected fetch ${url}`)
        },
      },
    })
    const { useQuota } = wQuota.load('hooks/use-quota')
    const usagePayload = {
      turn: { total_tokens: 1000, tokens_in: 500, tokens_out: 500, cached_tokens_in: 0, reasoning_tokens: 0, per_stage: [] },
      session: { total_tokens: 1000, tokens_in: 500, tokens_out: 500, cached_tokens_in: 0, reasoning_tokens: 0, per_stage: [] },
      coverage: 'full',
      action_type: 'build',
    }

    // Step 1: initial refresh fails 409 -> missingReceipt=true & capped=true
    reactH.reset()
    let qState = useQuota(usagePayload, WIDE_ID_1)
    await reactH.flush()
    reactH.reset()
    qState = useQuota(usagePayload, WIDE_ID_1)
    assert.equal(qState.missingReceipt, true, 'initial 409 sets missingReceipt=true')
    assert.equal(qState.capped, true)
    assert.equal(typeof qState.recheckMissingReceipt, 'function', 'useQuota exposes recheckMissingReceipt escape hatch when receipts flag ON')

    // Execute REAL handleSendMessage + preflightDirectorTurn from app/builder/page.tsx AST!
    const pageSrc = readHead('app/builder/page.tsx')
    const pageAst = ts.createSourceFile('page.tsx', pageSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const findPageVar = name => {
      let found = null
      const walk = n => {
        if (found) return
        if (ts.isVariableDeclaration(n) && n.name.getText(pageAst) === name) { found = n; return }
        ts.forEachChild(n, walk)
      }
      walk(pageAst)
      return found
    }
    const pfDecl = findPageVar('preflightDirectorTurn')
    const sendDecl = findPageVar('handleSendMessage')
    assert.ok(pfDecl && sendDecl, 'page.tsx defines preflightDirectorTurn & handleSendMessage')
    const pageExecJs = transpile(
      `globalThis.preflightDirectorTurn = ${pfDecl.initializer.arguments[0].getText(pageAst)};\n` +
      `globalThis.handleSendMessage = ${sendDecl.initializer.arguments[0].getText(pageAst)};`,
      'd2-page-send.ts',
    )

    const runPageSend = async ({ quotaObj, draft = 'Refine slide 2', transport = async () => true, env = envOn }) => {
      const toasts = []
      const announced = []
      const sentTexts = []
      let currentDraft = draft
      const listeners = new Map()
      const fakeWindow = {
        addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
        removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
        dispatchEvent(ev) {
          announced.push({ type: ev.type, detail: ev.detail })
          for (const fn of listeners.get(ev.type) ?? []) fn(ev)
          return true
        },
      }
      class FakeCustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } }
      const usageW = createWorld({ env, globals: { window: fakeWindow, CustomEvent: FakeCustomEvent } })
      const usageMod = usageW.load('lib/studio-billing-usage')
      const bqMod = createWorld({ env }).load('lib/quota/build-quota')
      const ctx = {
        process: { env },
        window: fakeWindow,
        CustomEvent: FakeCustomEvent,
        Date,
        Boolean,
        Promise,
        setTimeout,
        clearTimeout,
        crypto: { randomUUID: () => 'uuid-test-1' },
        console: { log: () => {}, warn: () => {}, error: () => {} },
        user: { id: USER_A },
        oneLiveTabSuperseded: false,
        SUPERSEDED_NOTICE_TITLE: 'Paused',
        SUPERSEDED_NOTICE_DETAIL: 'Paused',
        session: {
          isLoadingSession: false,
          isResumedSession: false,
          setIsResumedSession: () => {},
          markStudioUserIntent: () => {},
          userMessageIdsRef: { current: new Set() },
          setUserMessages: () => {},
          hasTitleFromUserMessageRef: { current: true },
          hasTitleFromPresentationRef: { current: true },
        },
        awaitingDirectorReply: false,
        isExecutingSendRef: { current: false },
        questionSubmissionPendingRef: { current: false },
        pendingActionInput: null,
        pendingActionIntentRef: { current: { action: null, revision: 0 } },
        setPendingActionInput: () => {},
        questionSubmissionScopeRef: { current: { active: true, generation: 1, sessionId: SESSION_A, userId: USER_A } },
        currentSessionId: SESSION_A,
        wsSessionId: SESSION_A,
        inputMessage: currentDraft,
        setInputMessage: next => { currentDraft = typeof next === 'function' ? next(currentDraft) : next },
        uploadedFiles: [],
        isAttachedUpload: () => false,
        snapshotAttachedUploads: () => [],
        removeFile: () => {},
        STUDIO_AGENT_MODE_ENABLED: false,
        voiceOriginatedSend: () => false,
        agentVoiceModeRef: { current: null },
        agentBuildModeRef: { current: null },
        thinkingLevelRef: { current: null },
        gdriveLinkedIdsRef: { current: null },
        STUDIO_APP_TEXT_MARK_ENABLED: false,
        appTextForSend: () => undefined,
        appTextSent: () => {},
        activeTemplate: null,
        isGeneratingFinal: false,
        setIsGeneratingFinal: () => {},
        setTemplateReuseAwaitingInput: () => {},
        isTemplateGenerationReady: () => true,
        templateGenerationUnavailableReason: () => '',
        quota: quotaObj,
        isBuildBlockedByQuota: bqMod.isBuildBlockedByQuota,
        announceQuotaRefusal: usageMod.announceQuotaRefusal,
        QUOTA_REFUSAL_EVENT: usageMod.QUOTA_REFUSAL_EVENT,
        setTopUpReason: () => {},
        setTopUpOpen: () => {},
        toast: t => { toasts.push(t) },
        STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: false,
        setBlockedSendNotice: () => {},
        nextBlockedSendNotice: (_p, c) => c,
        quotaBlockedSendNotice: c => c,
        uploadBlockedSendNotice: c => c,
        templateBlockedSendNotice: c => c,
        blankPresentationId: null,
        presentationId: null,
        effectivePresentationId: null,
        effectivePresentationUrl: null,
        templateModeOn: false,
        directorWorkflowState: 'strawman',
        isBlankPresentation: false,
        activeVersion: 'strawman',
        shouldInspectManualDeckBeforeBuild: () => false,
        pendingManualDeckBuild: null,
        manualDeckInspectionInFlightRef: { current: false },
        isReady: true,
        connecting: false,
        connect: () => {},
        studioChatV2On: () => false,
        chatV2MidC: { notSent: () => {} },
        isUnsavedSession: false,
        persistence: null,
        researchEnabled: false,
        webSearchEnabled: false,
        extendedGenerationEnabled: false,
        canUseKnowledgeGraph: false,
        knowledgeGraphEnabled: false,
        sessionStoreName: null,
        buildSendOptions: {},
        sendMessageWhenConnected: async (text, ...rest) => {
          sentTexts.push(text)
          return transport(text, usageMod, ...rest)
        },
      }
      vm.runInNewContext(pageExecJs, ctx)
      await ctx.handleSendMessage()
      return { toasts, announced, sentTexts, currentDraft }
    }

    // Step 2: Next send while receipt STILL genuinely missing -> re-asks precheck, stays blocked, shows existing sentence, keeps draft!
    fetchLog.length = 0
    const blockedSend = await runPageSend({ quotaObj: qState, draft: 'Refine slide 2' })
    assert.ok(
      fetchLog.some(c => c.url === `/api/wallet/precheck?messageId=${WIDE_ID_1}` && c.init?.method === 'GET' && c.init?.cache === 'no-store'),
      'next send re-asks uncached GET /api/wallet/precheck?messageId=<wide> BEFORE blocking',
    )
    assert.equal(blockedSend.sentTexts.length, 0, 'still blocks send when receipt is genuinely missing')
    assert.equal(blockedSend.currentDraft, 'Refine slide 2', 'keeps user typed text in composer when blocked')
    assert.ok(
      blockedSend.toasts.some(t => t.description === 'We could not read your usage just now.'),
      'uses exact existing sentence on missing_turn_receipt',
    )
    reactH.reset()
    qState = useQuota(usagePayload, WIDE_ID_1)
    assert.equal(qState.missingReceipt, true, 'missingReceipt remains true while still missing')

    // Step 3: Receipt has since arrived -> precheck now returns 200 { ok: true, checked: true } -> clears missingReceipt & sends!
    fetchLog.length = 0
    precheckReply = { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
    const unblockedSend = await runPageSend({ quotaObj: qState, draft: 'Refine slide 2' })
    assert.ok(
      fetchLog.some(c => c.url === `/api/wallet/precheck?messageId=${WIDE_ID_1}`),
      'next send re-asks precheck before blocking',
    )
    assert.deepEqual(unblockedSend.sentTexts, ['Refine slide 2'], 'send proceeds once receipt arrived and precheck succeeds')
    assert.equal(unblockedSend.currentDraft, '', 'composer clears only after successful send')
    reactH.reset()
    qState = useQuota(usagePayload, WIDE_ID_1)
    assert.equal(qState.missingReceipt, false, 'missingReceipt CLEARED once receipt arrived and precheck succeeded')
    assert.equal(qState.capped, false, 'capped CLEARED once receipt arrived and quota allows')

    // Step 4: Receipt arrived AND user is now over cap (402 wallet_capped) -> clears missingReceipt, blocks on cap, keeps draft!
    reactH.reset()
    const usage2 = { ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 2000 } }
    qState = useQuota(usage2, WIDE_ID_2)
    await reactH.flush()
    reactH.reset()
    qState = useQuota(usage2, WIDE_ID_2)
    assert.equal(qState.missingReceipt, true)
    precheckReply = { ok: false, status: 402, json: async () => ({ code: 'wallet_capped', ok: false, checked: true, capped: true, quota: cappedSnapshot }) }
    const cappedSend = await runPageSend({ quotaObj: qState, draft: 'Keep my draft' })
    assert.equal(cappedSend.sentTexts.length, 0, '402 wallet_capped blocks send')
    assert.equal(cappedSend.currentDraft, 'Keep my draft', 'keeps typed text on 402 wallet_capped')
    assert.ok(cappedSend.announced.some(e => e.detail?.code === 'wallet_capped'), 'announces wallet_capped')
    reactH.reset()
    qState = useQuota(usage2, WIDE_ID_2)
    assert.equal(qState.missingReceipt, false, '402 clears missingReceipt since receipt was found')
    assert.equal(qState.capped, true, 'capped remains true on 402')

    // Step 5 (REPAIR-GEMINI-C L59): A missing -> Builder send starts Retry A (deferred) -> B goes missing ->
    //   resolve A with 200 checked+ok -> send MUST stay blocked (missing_turn_receipt, draft kept) until B also resolves;
    //   separately resolving A with 503 quota reload clears old status & blocks send!
    {
      const WIDE_A = 'msg_11111111111111111111111111111111'
      const WIDE_B = 'msg_22222222222222222222222222222222'
      let resolveA
      const deferA = new Promise(r => { resolveA = r })
      let resolveBMode = '409'
      let quota503 = false
      const sendFetchLog = []
      const hSet = makeReactHarness()
      const wSet = createWorld({
        env: envOn,
        globals: {
          fetch: async (url, init = {}) => {
            const s = String(url)
            sendFetchLog.push({ url: s, init })
            if (s === '/api/usage/quota') {
              if (quota503) return { ok: false, status: 503, json: async () => ({ error: 'down' }) }
              return { ok: true, status: 200, json: async () => quotaSnapshot }
            }
            if (s === '/api/wallet/debit') {
              return { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true, quota: quotaSnapshot }) }
            }
            if (s === `/api/wallet/precheck?messageId=${WIDE_A}`) return deferA
            if (s === `/api/wallet/precheck?messageId=${WIDE_B}`) {
              if (resolveBMode === '409') return { ok: false, status: 409, json: async () => ({ ok: false, checked: true, code: 'missing_turn_receipt' }) }
              return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
            }
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          },
        },
        externals: {
          react: hSet.api,
          'next-auth/react': { useSession: () => ({ data: { user: { id: USER_A } } }) },
        },
      })
      const { useQuota: useQuotaSet } = wSet.load('hooks/use-quota')
      const payA = { ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 1100 } }
      const payB = { ...usagePayload, turn: { ...usagePayload.turn, total_tokens: 1200 } }
      hSet.reset()
      let qs = useQuotaSet(payA, WIDE_A)
      await hSet.flush()
      hSet.reset()
      qs = useQuotaSet(payA, WIDE_A)
      assert.equal(qs.missingReceipt, true, '§D.2-set: A starts missing')

      // Start Builder send (calls recheckMissingReceipt -> checks A, deferred!)
      const send1Promise = runPageSend({ quotaObj: qs, draft: 'Keep while B missing' })
      await new Promise(r => setTimeout(r, 15))
      // While A's precheck is in flight, deliver B missing!
      hSet.reset()
      qs = useQuotaSet(payB, WIDE_B)
      await hSet.flush()
      // Now resolve A with 200 checked+ok!
      resolveA({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
      const send1Res = await send1Promise
      await hSet.flush()
      hSet.reset()
      qs = useQuotaSet(payB, WIDE_B)
      assert.equal(send1Res.sentTexts.length, 0, '§D.2-set: resolving A alone MUST NOT allow send while B is missing')
      assert.equal(send1Res.currentDraft, 'Keep while B missing', '§D.2-set: keeps draft when B remains unresolved')
      assert.equal(qs.missingReceipt, true, '§D.2-set: missingReceipt remains true for B')

      // Next send checks B (409 -> still blocked), then confirm B -> sends!
      const send2Res = await runPageSend({ quotaObj: qs, draft: 'Keep while B missing' })
      assert.equal(send2Res.sentTexts.length, 0, '§D.2-set: 409 on B keeps send blocked')
      assert.ok(sendFetchLog.some(c => c.url === `/api/wallet/precheck?messageId=${WIDE_B}`), '§D.2-set: retries exact B ID')
      resolveBMode = '200'
      const send3Res = await runPageSend({ quotaObj: qs, draft: 'Keep while B missing' })
      assert.deepEqual(send3Res.sentTexts, ['Keep while B missing'], '§D.2-set: send succeeds once B confirms too')

      // Separately: 503 quota reload after A confirms -> clears status, keeps receipt resolved, does NOT allow send!
      const h503 = makeReactHarness()
      const w503 = createWorld({
        env: envOn,
        globals: {
          fetch: async (url) => {
            const s = String(url)
            if (s === '/api/usage/quota') {
              return quota503
                ? { ok: false, status: 503, json: async () => ({ error: 'down' }) }
                : { ok: true, status: 200, json: async () => quotaSnapshot }
            }
            if (s === '/api/wallet/debit') {
              return { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', refreshOnly: true, receiptFound: false, blocked: true, quota: quotaSnapshot }) }
            }
            if (s === `/api/wallet/precheck?messageId=${WIDE_A}`) {
              return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
            }
            return { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }
          },
        },
        externals: {
          react: h503.api,
          'next-auth/react': { useSession: () => ({ data: { user: { id: USER_A } } }) },
        },
      })
      const { useQuota: useQuota503 } = w503.load('hooks/use-quota')
      h503.reset()
      let q503 = useQuota503(payA, WIDE_A)
      await h503.flush()
      h503.reset()
      q503 = useQuota503(payA, WIDE_A)
      assert.equal(q503.missingReceipt, true)
      quota503 = true
      const send503Res = await runPageSend({ quotaObj: q503, draft: 'Keep on 503 reload' })
      await h503.flush()
      h503.reset()
      q503 = useQuota503(payA, WIDE_A)
      assert.equal(send503Res.sentTexts.length, 0, '§D.2-503: 503 quota reload after receipt confirm blocks send')
      assert.equal(send503Res.currentDraft, 'Keep on 503 reload', '§D.2-503: preserves draft on 503 reload')
      assert.equal(q503.missingReceipt, false, '§D.2-503: keeps receipt resolved')
      assert.equal(q503.status, null, '§D.2-503: clears old cached quota status on 503')
    }
  })

  // §D.3 — Old short non-wide numbers (go by quota alone; NO 409 on old short IDs; require wide form for missing_turn_receipt)
  await sub('§D.3', async () => {
    const serverEnv = {
      WALLET_DEBIT_SOURCE: 'flat_strict',
      STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
      SERVER_TURN_RECEIPTS_ENABLED: 'true',
      SERVER_TURN_RECEIPTS_SECRET: RECEIPT_SECRET,
    }
    // Within quota (1999/2000): old short ID -> 200 (NO 409!)
    const dbOk = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 0 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 1999, tokens: 1_999_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    })
    const wOk = createWorld({ env: serverEnv, db: dbOk, session: { user: { id: USER_A } } })
    const pShortOk = await wOk.load('app/api/wallet/precheck/route').GET(
      makeMockRequest({ method: 'GET', url: 'http://localhost/api/wallet/precheck?messageId=msg_1234abcd' }),
    )
    assert.equal(pShortOk.status, 200, 'old short ID within quota returns 200 (NO 409!)')
    assert.deepEqual(await pShortOk.json(), { ok: true, checked: true })

    // Over quota (2000/2000, $0 reserve): old short ID -> 402 wallet_capped (goes by quota alone, NO 409!)
    const dbCap = makeTransactionalDb({
      users: [{ id: USER_A, tier: 'starter', walletBalanceCents: 0 }],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 2000, tokens: 2_000_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    })
    const wCap = createWorld({ env: serverEnv, db: dbCap, session: { user: { id: USER_A } } })
    const pShortCap = await wCap.load('app/api/wallet/precheck/route').GET(
      makeMockRequest({ method: 'GET', url: 'http://localhost/api/wallet/precheck?messageId=msg_1234abcd' }),
    )
    assert.equal(pShortCap.status, 402, 'old short ID over quota returns 402 wallet_capped (goes by quota alone)')
    assert.equal((await pShortCap.json()).code, 'wallet_capped')

    // Browser POST /api/wallet/debit with old short ID -> 200 (NO 409, zero ledger write!)
    const dShortOk = await wOk.load('app/api/wallet/debit/route').POST(
      makeMockRequest({ body: { messageId: 'msg_1234abcd', refreshOnly: true } }),
    )
    assert.equal(dShortOk.status, 200, 'browser refresh-only with old short ID returns 200 (NO 409!)')
    const dShortBody = await dShortOk.json()
    assert.equal(dShortBody.blocked, false)
    assert.equal(dShortBody.capped, false)
    assert.equal(dbOk.state.transactions.length, 1, 'no extra ledger write')

    const dShortCap = await wCap.load('app/api/wallet/debit/route').POST(
      makeMockRequest({ body: { messageId: 'msg_1234abcd', refreshOnly: true } }),
    )
    assert.equal(dShortCap.status, 200, 'browser refresh-only with old short ID over cap returns 200 with capped=true')
    assert.equal((await dShortCap.json()).capped, true)

    // Wide ID without receipt STILL enforces 409 missing_turn_receipt!
    const pWideMissing = await wOk.load('app/api/wallet/precheck/route').GET(
      makeMockRequest({ method: 'GET', url: `http://localhost/api/wallet/precheck?messageId=${WIDE_ID_2}` }),
    )
    assert.equal(pWideMissing.status, 409, 'wide ID without receipt still returns 409 missing_turn_receipt')
    assert.equal((await pWideMissing.json()).code, 'missing_turn_receipt')

    // Client walletPrecheckAllows strips old short ID (does NOT send ?messageId=msg_1234abcd)
    const seenUrls = []
    const wCli = createWorld({ env: { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' } })
    const allowed = await wCli.load('lib/studio-billing-usage').walletPrecheckAllows(
      async url => { seenUrls.push(url); return { status: 200, ok: true, json: async () => ({ ok: true, checked: true }) } },
      { receiptMessageId: 'msg_1234abcd' },
    )
    assert.equal(allowed, true)
    assert.equal(seenUrls[0], '/api/wallet/precheck', 'client walletPrecheckAllows omits non-wide short messageId')

    // Client useQuota with old short ID goes by quota alone (never sets missingReceipt=true, never hits 409)
    const qCalls = []
    const slots = [], effects = []
    let cursor = 0
    const reactApi = {
      useState(init) { const i = cursor++; if (!(i in slots)) slots[i] = { val: typeof init === 'function' ? init() : init }; return [slots[i].val, n => { slots[i].val = typeof n === 'function' ? n(slots[i].val) : n }] },
      useRef(init) { const i = cursor++; return slots[i] ||= { current: init } },
      useCallback: fn => fn,
      useEffect(fn, deps) { const i = cursor++; const prev = slots[i]; if (!prev || !deps || deps.some((d, idx) => d !== prev.deps[idx])) { slots[i] = { deps }; effects.push(fn) } },
    }
    const wUseQ = createWorld({
      env: { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' },
      externals: { react: reactApi, 'next-auth/react': { useSession: () => ({ data: { user: { id: USER_A } } }) } },
      globals: {
        fetch: async (url, init) => {
          qCalls.push({ url, init })
          if (url === '/api/usage/quota') {
            return {
              ok: true, status: 200, json: async () => ({
                tier: 'starter', tierLabel: 'Starter',
                caps: { monthlyCents: 2000, weeklyCents: 500, dailyCents: 250 },
                spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 10 },
                remainingPct: { daily: 0.995, weekly: 0.995, monthly: 0.995 },
                flags: { dailyNear: false, dailyAt: false, weeklyNear: false, weeklyAt: false, monthlyNear: false, monthlyAt: false },
                walletBalanceCents: 0,
                resetAt: { daily: '2026-12-01T00:00:00.000Z', weekly: '2026-12-01T00:00:00.000Z', monthly: '2026-12-01T00:00:00.000Z' },
                totals: { monthTokens: 1000, monthSpendCents: 1, lifetimeTokens: 1000, lifetimeSpendCents: 1 },
              }),
            }
          }
          throw new Error(`unexpected short-id fetch ${url}`)
        },
      },
    })
    const { useQuota: useQuotaShort } = wUseQ.load('hooks/use-quota')
    const shortPayload = {
      turn: { total_tokens: 1000, tokens_in: 500, tokens_out: 500, cached_tokens_in: 0, reasoning_tokens: 0, per_stage: [] },
      session: { total_tokens: 1000, tokens_in: 500, tokens_out: 500, cached_tokens_in: 0, reasoning_tokens: 0, per_stage: [] },
      coverage: 'full', action_type: 'build',
    }
    cursor = 0
    useQuotaShort(shortPayload, 'msg_1234abcd')
    while (effects.length) { effects.shift()(); await settle(5) }
    cursor = 0
    const stShort = useQuotaShort(shortPayload, 'msg_1234abcd')
    assert.equal(stShort.missingReceipt, false, 'old short ID must NOT set missingReceipt=true')
    assert.equal(stShort.capped, false, 'old short ID within quota must NOT cap')
    assert.equal(qCalls.some(c => c.url === '/api/wallet/debit'), false, 'old short ID refreshes /api/usage/quota directly')
  })

  // §D.4 — Refusal notice & kept typed text ("We could not read your usage just now." for missing_turn_receipt AND strict 500/network error + keep composer text)
  await sub('§D.4', async () => {
    const EXISTING_SENTENCE = 'We could not read your usage just now.'
    const makeWindow = () => {
      const events = []
      const listeners = new Map()
      return {
        events,
        window: {
          addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
          removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
          dispatchEvent(ev) {
            events.push({ type: ev.type, detail: ev.detail })
            for (const fn of listeners.get(ev.type) ?? []) fn(ev)
            return true
          },
        },
        CustomEvent: class FakeCustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail } },
      }
    }

    // OFF parity: missing_turn_receipt & usage_unavailable are unknown when 051 flags are OFF!
    {
      const wOff = makeWindow()
      const modOff = createWorld({
        env: { NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true' },
        globals: { window: wOff.window, CustomEvent: wOff.CustomEvent },
      }).load('lib/studio-billing-usage')
      assert.equal(modOff.refusalKind('missing_turn_receipt'), null, 'OFF parity: missing_turn_receipt unknown')
      assert.equal(modOff.announceQuotaRefusal('missing_turn_receipt'), false, 'OFF parity: announceQuotaRefusal false')
    }

    // ON (strict + quota screens, AND strict-only without quota screens):
    for (const env of [
      { NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true', NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' },
      { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true' },
    ]) {
      const win = makeWindow()
      const mod = createWorld({ env, globals: { window: win.window, CustomEvent: win.CustomEvent } }).load('lib/studio-billing-usage')

      // announceQuotaRefusal knows missing_turn_receipt
      const kindMissing = mod.refusalKind('missing_turn_receipt')
      assert.ok(kindMissing, 'refusalKind recognizes missing_turn_receipt when ON')
      assert.equal(mod.refusalCopy(kindMissing).body, EXISTING_SENTENCE, 'missing_turn_receipt uses exact existing sentence')
      assert.equal(mod.announceQuotaRefusal('missing_turn_receipt'), true, 'announceQuotaRefusal dispatches missing_turn_receipt')

      // 409 missing_turn_receipt via walletPrecheckAllows
      win.events.length = 0
      const ok409 = await mod.walletPrecheckAllows(async () => ({
        status: 409, ok: false, json: async () => ({ code: 'missing_turn_receipt', ok: false, checked: true, blocked: true }),
      }))
      assert.equal(ok409, false)
      assert.equal(win.events.length, 1, '409 missing_turn_receipt announces refusal')
      assert.equal(mod.refusalCopy(mod.refusalKind(win.events[0].detail.code)).body, EXISTING_SENTENCE)

      // 500 Internal Server Error via walletPrecheckAllows -> MUST NOT refuse silently!
      win.events.length = 0
      const ok500 = await mod.walletPrecheckAllows(async () => ({
        status: 500, ok: false, json: async () => ({ error: 'Internal server error' }),
      }))
      assert.equal(ok500, false)
      assert.equal(win.events.length, 1, 'strict 500 announces refusal (never silent!)')
      assert.equal(mod.refusalCopy(mod.refusalKind(win.events[0].detail.code)).body, EXISTING_SENTENCE)

      // Network error via walletPrecheckAllows -> MUST NOT refuse silently!
      win.events.length = 0
      const okNet = await mod.walletPrecheckAllows(async () => { throw new Error('ECONNREFUSED') })
      assert.equal(okNet, false)
      assert.equal(win.events.length, 1, 'strict network error announces refusal (never silent!)')
      assert.equal(mod.refusalCopy(mod.refusalKind(win.events[0].detail.code)).body, EXISTING_SENTENCE)
    }

    // Builder handleSendMessage keeps typed text & shows existing sentence (not "Couldn't reach the Director") on 409, 500, and network error!
    const pageSrc = readHead('app/builder/page.tsx')
    const pageAst = ts.createSourceFile('page.tsx', pageSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    const findPageVar = name => {
      let found = null
      const walk = n => { if (found) return; if (ts.isVariableDeclaration(n) && n.name.getText(pageAst) === name) { found = n; return } ts.forEachChild(n, walk) }
      walk(pageAst)
      return found
    }
    const pageJs = transpile(
      `globalThis.preflightDirectorTurn = ${findPageVar('preflightDirectorTurn').initializer.arguments[0].getText(pageAst)};\n` +
      `globalThis.handleSendMessage = ${findPageVar('handleSendMessage').initializer.arguments[0].getText(pageAst)};`,
      'd4-page-send.ts',
    )
    for (const [label, precheckFetch] of [
      ['409 missing_turn_receipt', async () => ({ status: 409, ok: false, json: async () => ({ code: 'missing_turn_receipt', ok: false, checked: true }) })],
      ['500 error', async () => ({ status: 500, ok: false, json: async () => ({ error: 'Internal server error' }) })],
      ['network error', async () => { throw new Error('lost connection') }],
    ]) {
      const env = { NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true', NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' }
      const win = makeWindow()
      const usageMod = createWorld({ env, globals: { window: win.window, CustomEvent: win.CustomEvent } }).load('lib/studio-billing-usage')
      const bqMod = createWorld({ env }).load('lib/quota/build-quota')
      const toasts = []
      let draft = 'Keep my exact typed text please'
      const ctx = {
        process: { env },
        window: win.window,
        CustomEvent: win.CustomEvent,
        Date, Boolean, Promise, setTimeout, clearTimeout,
        crypto: { randomUUID: () => 'uuid-d4' },
        console: { log: () => {}, warn: () => {}, error: () => {} },
        user: { id: USER_A },
        oneLiveTabSuperseded: false,
        SUPERSEDED_NOTICE_TITLE: 'Paused', SUPERSEDED_NOTICE_DETAIL: 'Paused',
        session: { isLoadingSession: false, isResumedSession: false, setIsResumedSession: () => {}, markStudioUserIntent: () => {}, userMessageIdsRef: { current: new Set() }, setUserMessages: () => {}, hasTitleFromUserMessageRef: { current: true }, hasTitleFromPresentationRef: { current: true } },
        awaitingDirectorReply: false,
        isExecutingSendRef: { current: false },
        questionSubmissionPendingRef: { current: false },
        pendingActionInput: null, pendingActionIntentRef: { current: { action: null, revision: 0 } }, setPendingActionInput: () => {},
        questionSubmissionScopeRef: { current: { active: true, generation: 1, sessionId: SESSION_A, userId: USER_A } },
        currentSessionId: SESSION_A, wsSessionId: SESSION_A,
        inputMessage: draft,
        setInputMessage: next => { draft = typeof next === 'function' ? next(draft) : next },
        uploadedFiles: [], isAttachedUpload: () => false, snapshotAttachedUploads: () => [], removeFile: () => {},
        STUDIO_AGENT_MODE_ENABLED: false, voiceOriginatedSend: () => false, agentVoiceModeRef: { current: null }, agentBuildModeRef: { current: null }, thinkingLevelRef: { current: null }, gdriveLinkedIdsRef: { current: null },
        STUDIO_APP_TEXT_MARK_ENABLED: false, appTextForSend: () => undefined, appTextSent: () => {},
        activeTemplate: null, isGeneratingFinal: false, setIsGeneratingFinal: () => {}, setTemplateReuseAwaitingInput: () => {}, isTemplateGenerationReady: () => true, templateGenerationUnavailableReason: () => '',
        quota: { status: null, missingReceipt: false },
        isBuildBlockedByQuota: bqMod.isBuildBlockedByQuota,
        announceQuotaRefusal: usageMod.announceQuotaRefusal,
        QUOTA_REFUSAL_EVENT: usageMod.QUOTA_REFUSAL_EVENT,
        setTopUpReason: () => {}, setTopUpOpen: () => {},
        toast: t => { toasts.push(t) },
        STUDIO_BLOCKED_SEND_FEEDBACK_ENABLED: false, setBlockedSendNotice: () => {}, nextBlockedSendNotice: (_p, c) => c, quotaBlockedSendNotice: c => c, uploadBlockedSendNotice: c => c, templateBlockedSendNotice: c => c,
        blankPresentationId: null, presentationId: null, effectivePresentationId: null, effectivePresentationUrl: null, templateModeOn: false, directorWorkflowState: 'strawman', isBlankPresentation: false, activeVersion: 'strawman',
        shouldInspectManualDeckBeforeBuild: () => false, pendingManualDeckBuild: null, manualDeckInspectionInFlightRef: { current: false },
        isReady: true, connecting: false, connect: () => {}, studioChatV2On: () => false, chatV2MidC: { notSent: () => {} }, isUnsavedSession: false, persistence: null,
        researchEnabled: false, webSearchEnabled: false, extendedGenerationEnabled: false, canUseKnowledgeGraph: false, knowledgeGraphEnabled: false, sessionStoreName: null, buildSendOptions: {},
        sendMessageWhenConnected: async () => await usageMod.walletPrecheckAllows(precheckFetch),
      }
      vm.runInNewContext(pageJs, ctx)
      await ctx.handleSendMessage()
      assert.equal(draft, 'Keep my exact typed text please', `§D.4 (${label}): typed text MUST stay in composer`)
      assert.ok(toasts.some(t => t.description === EXISTING_SENTENCE), `§D.4 (${label}): toast uses existing sentence`)
      assert.equal(toasts.some(t => t.title === "Couldn't reach the Director"), false, `§D.4 (${label}): does NOT show misleading connection-dropped toast`)
    }
  })

  // §D.5 — app/api/studio-deck-import/route.ts passes live bq when DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED==='true'
  await sub('§D.5', async () => {
    const validImportBody = {
      session_id: SESSION_A,
      researcher_session_id: SESSION_A,
      storage_path: `${SESSION_A}/1_Deck.pptx`,
      file_name: 'Deck.pptx',
      kind: 'pptx',
    }
    const baseImportEnv = {
      NEXT_PUBLIC_STUDIO_DECK_IMPORT: 'true',
      COMPOSER_DIRECTOR_URL: 'https://directorv40-uat.up.railway.app',
      COMPOSER_FRONTDOOR_TOKEN: 'frontdoor-tok-051',
      DIRECTOR_WS_AUTH_SECRET: WS_SECRET,
      WALLET_DEBIT_SOURCE: 'flat_strict',
    }
    const invokeImport = async ({ env, db, session = { user: { id: USER_A, email: 'a@example.test' } } }) => {
      const fetches = []
      const w = createWorld({
        env,
        db,
        session,
        globals: {
          fetch: async (url, init) => {
            fetches.push({ url: String(url), init })
            return { status: 202, ok: true, json: async () => ({ job_id: 'job-imp-1', status: 'queued' }) }
          },
        },
      })
      const req = makeMockRequest({
        method: 'POST',
        url: 'http://localhost/api/studio-deck-import',
        headers: { 'content-type': 'application/json' },
        body: validImportBody,
      })
      const res = await w.load('app/api/studio-deck-import/route').POST(req)
      return { status: res.status, body: await res.json(), fetches }
    }

    // 5a. OFF parity: STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED=true, DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED OFF -> NO bq, NO quota queries!
    for (const offVal of [undefined, 'false', '1', 'TRUE']) {
      const dbOff = makeTransactionalDb({
        users: [{ id: USER_A, email: 'a@example.test', tier: 'starter', walletBalanceCents: 0 }],
        sessions: [{ id: SESSION_A, userId: USER_A }],
        transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 2000, tokens: 2_000_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
      })
      const rOff = await invokeImport({
        env: {
          ...baseImportEnv,
          STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true',
          ...(offVal === undefined ? {} : { DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: offVal }),
        },
        db: dbOff,
      })
      assert.equal(rOff.status, 202, `import OFF (${String(offVal)}) succeeds`)
      assert.equal(rOff.fetches.length, 1)
      const cOff = verifyRestHeader(rOff.fetches[0].init.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
      assert.equal(cOff.path, '/api/template-ingest/stage/import-reference')
      assert.equal(cOff.bq, undefined, `import OFF (${String(offVal)}) MUST omit bq (CA2-2427 parity)`)
      assert.equal(dbOff.state.queries.some(q => q[0] === 'walletTransaction.aggregate'), false, 'import OFF makes zero quota aggregate queries')
    }

    // 5b. ON: DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED==='true' passes LIVE bq (ok:true at 1999/2000, ok:false monthly_limit at 2000/2000)!
    const dbLive = makeTransactionalDb({
      users: [
        { id: USER_A, email: 'a@example.test', tier: 'starter', walletBalanceCents: 0 },
        { id: USER_B, email: 'b@example.test', tier: 'starter', walletBalanceCents: 0 },
      ],
      sessions: [{ id: SESSION_A, userId: USER_A }],
      transactions: [{ userId: USER_A, reason: 'token_usage', amountCents: 1999, tokens: 1_999_000, sourceRef: `token_usage:${WIDE_ID_1}` }],
    })
    const rOk = await invokeImport({
      env: { ...baseImportEnv, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true', DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true' },
      db: dbLive,
    })
    assert.equal(rOk.status, 202)
    assert.equal(rOk.fetches.length, 1)
    const cOk = verifyRestHeader(rOk.fetches[0].init.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
    assert.equal(cOk.path, '/api/template-ingest/stage/import-reference')
    assert.deepEqual(cOk.bq, { v: 1, ok: true, r: null, tier: 'starter', reset: null }, 'import-reference carries live bq.ok=true at 1999/2000')

    // Spend last cent -> next import-reference MUST carry live bq.ok=false monthly_limit!
    dbLive.state.transactions.push({
      id: 'wt_imp_cap', userId: USER_A, reason: 'token_usage', amountCents: 1, tokens: 1000,
      sourceRef: `token_usage:${WIDE_ID_2}`, createdAt: new Date(Date.UTC(2026, 10, 15, 12, 0, 0)),
    })
    const rCap = await invokeImport({
      env: { ...baseImportEnv, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true', DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true' },
      db: dbLive,
    })
    assert.equal(rCap.status, 202)
    const cCap = verifyRestHeader(rCap.fetches[0].init.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
    assert.deepEqual(cCap.bq, {
      v: 1, ok: false, r: 'monthly_limit', tier: 'starter', reset: '2026-12-01T00:00:00.000Z',
    }, 'import-reference carries live bq.ok=false monthly_limit once exhausted')

    // Also works when ONLY DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED==='true' (SIGN_ALL off)!
    const rEnforceOnly = await invokeImport({
      env: { ...baseImportEnv, DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true' },
      db: dbLive,
    })
    assert.equal(rEnforceOnly.status, 202)
    const cEnforceOnly = verifyRestHeader(rEnforceOnly.fetches[0].init.headers['X-Deckster-Entitlement'], WS_SECRET, 'POST')
    assert.equal(cEnforceOnly.bq.ok, false)
    assert.equal(cEnforceOnly.bq.r, 'monthly_limit')

    // 047 stale-session refusal (401, ZERO Director calls) preserved under BOTH SIGN_ALL and DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED!
    for (const staleEnv of [
      { ...baseImportEnv, STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true', DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true' },
      { ...baseImportEnv, DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true' },
    ]) {
      const rStale = await invokeImport({
        env: staleEnv,
        db: dbLive,
        session: { user: { id: USER_B, email: 'a@example.test' } },
      })
      assert.equal(rStale.status, 401, 'stale session.user.id refused 401')
      assert.equal(rStale.fetches.length, 0, 'zero Director calls on stale session')
    }

    // Missing signing secret -> fail closed 503 locally, ZERO Director calls!
    const rNoSec = await invokeImport({
      env: { ...baseImportEnv, DIRECTOR_WS_AUTH_SECRET: '', DIRECTOR_REST_BUILD_QUOTA_ENFORCED_ENABLED: 'true' },
      db: dbLive,
    })
    assert.equal(rNoSec.status, 503, 'unset secret fails closed 503')
    assert.equal(rNoSec.fetches.length, 0, 'zero Director calls when signing unavailable')
  })

  if (failures.length > 0) {
    assert.fail(`CA2-2525 §D failures (${failures.length}/5):\n  - ${failures.join('\n  - ')}`)
  }
}

// -----------------------------------------------------------------------------
// Check 8: CHIEF CA2-2529 §A.2 — Continue/Resume refreshes bq via auth_refresh + waits for auth_refreshed on SAME socket
// -----------------------------------------------------------------------------
async function checkChiefCa22529SectionA2() {
  const nowSec = Math.floor(Date.now() / 1000)
  const makeSignedWsToken = ({
    sub = USER_A,
    sid = SESSION_A,
    iat = nowSec,
    exp = nowSec + 900,
    bq = { v: 1, ok: true, r: null, tier: 'starter', reset: null },
    omitBq = false,
  } = {}) => {
    const payloadObj = { sub, sid, iat, exp, kg_entitled: false, ...(omitBq ? {} : { bq }) }
    const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url')
    const sig = crypto.createHmac('sha256', WS_SECRET).update(payload).digest('base64url')
    return `${payload}.${sig}`
  }

  // Mount the REAL hooks/use-deckster-websocket-v2.ts hook in a lightweight VM with mock WebSocket, fetch, and window events
  async function mountRealWsHook({
    env = {},
    directorWsUrl = 'wss://director.test/ws',
    httpBuildControlResponder = async () => ({ ok: true, status: 200, json: async () => ({ status: 'accepted' }) }),
    precheckResponder = async () => ({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }),
    wsTokenResponder = async () => ({
      ok: true,
      status: 200,
      json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }),
    }),
    onBuildControlResumeDispatched,
    autoConnect = true,
    disableHttpBuildControlEndpoint = false,
  } = {}) {
    const slots = []
    const effects = []
    let cursor = 0
    const reactStub = {
      useState(init) {
        const i = cursor++
        if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init }
        return [slots[i].value, v => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v }]
      },
      useRef(init) {
        const i = cursor++
        return (slots[i] ||= { current: init })
      },
      useCallback: fn => fn,
      useMemo: fn => fn(),
      useEffect(fn, deps) {
        const i = cursor++
        const prev = slots[i]
        if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
          slots[i] = { deps }
          effects.push(fn)
        }
      },
      useLayoutEffect(fn, deps) {
        const i = cursor++
        const prev = slots[i]
        if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
          slots[i] = { deps }
          effects.push(fn)
        }
      },
    }

    const sockets = []
    class MockWebSocket {
      static CONNECTING = 0
      static OPEN = 1
      static CLOSING = 2
      static CLOSED = 3
      constructor(url) {
        this.url = url
        this.readyState = MockWebSocket.CONNECTING
        this.sent = []
        this.onopen = null
        this.onmessage = null
        this.onerror = null
        this.onclose = null
        sockets.push(this)
      }
      send(raw) {
        if (this.readyState !== MockWebSocket.OPEN) throw new Error('socket not open')
        this.sent.push(JSON.parse(raw))
      }
      open() {
        this.readyState = MockWebSocket.OPEN
        this.onopen?.({})
      }
      deliver(obj) {
        this.onmessage?.({ data: JSON.stringify(obj) })
      }
      close(code = 1000, reason = '') {
        if (this.readyState === MockWebSocket.CLOSED) return
        this.readyState = MockWebSocket.CLOSED
        this.onclose?.({ code, reason, wasClean: code === 1000 })
      }
    }

    const fetchCalls = []
    const announcedCodes = []
    const mockFetch = async (url, init = {}) => {
      const s = String(url)
      fetchCalls.push({ url: s, init })
      if (s.startsWith('/api/wallet/precheck')) return precheckResponder(s, init)
      if (s.startsWith('/api/director/ws-token')) return wsTokenResponder(s, init)
      if (s.includes('/api/v1/build-control')) return httpBuildControlResponder(s, init)
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }

    const customWindow = {
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent(ev) {
        if (ev?.type === 'studio-quota-refusal') announcedCodes.push(ev.detail?.code)
      },
      navigator: { onLine: true },
    }
    const CustomEventImpl = class CustomEvent {
      constructor(type, init = {}) {
        this.type = type
        this.detail = init.detail
      }
    }

    const fullEnv = {
      NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
      ...env,
    }
    const wUsage = createWorld({ env: fullEnv, globals: { window: customWindow, CustomEvent: CustomEventImpl } })
    const usageMod = wUsage.load('lib/studio-billing-usage')
    const buildControlHelpersMod = wUsage.load('lib/build-control-helpers')
    const reconnectPolicyMod = wUsage.load('lib/director-reconnect-policy')
    const layoutPolicyMod = wUsage.load('lib/layout-viewer-url-policy')

    const hookSrc = readHead('hooks/use-deckster-websocket-v2.ts')
    const compiledHook = transpile(hookSrc, 'hooks/use-deckster-websocket-v2.ts')
    const mod = { exports: {} }
    class ServiceUrlConfigError extends Error {}

    const noopProxy = new Proxy({}, {
      get(_t, prop) {
        if (prop === '__esModule') return true
        if (typeof prop === 'string' && prop.endsWith('ENABLED')) return false
        return () => false
      },
    })

    const req = spec => {
      if (spec === 'react') return reactStub
      if (spec === '@/lib/studio-billing-usage') return usageMod
      if (spec === '@/lib/build-control-helpers') {
        return disableHttpBuildControlEndpoint
          ? { ...buildControlHelpersMod, buildControlEndpointFromWsUrl: () => null }
          : buildControlHelpersMod
      }
      if (spec === '@/lib/director-reconnect-policy') return reconnectPolicyMod
      if (spec === '@/lib/layout-viewer-url-policy') return layoutPolicyMod
      if (spec === '@/lib/layout-service-client') return { LAYOUT_VIEWER_URL_POLICY: layoutPolicyMod.createLayoutViewerUrlPolicy('https://layout.test') }
      if (spec === '@/lib/service-url') return { requireServiceUrl: () => directorWsUrl, ServiceUrlConfigError }
      if (spec === './use-auth') return { useAuth: () => ({ user: { id: USER_A, email: 'a@example.test' }, isLoading: false }) }
      if (spec === './use-session-cache') {
        return { useSessionCache: () => ({ getCachedState: () => null, isCacheValid: () => false, setCachedState: () => {}, clearCache: () => {} }) }
      }
      if (spec === '@/lib/debug-log') return { debugLog: () => {} }
      if (spec === '@/lib/mdc-flags') return { CHAT_DIRECTIVES: false, CHAT_MENTIONS: false }
      if (spec === '@/lib/mdc-mentions') return { parseSlideMentions: () => [] }
      if (spec === '@/lib/composer-theme-policy') return { composerThemeFromSync: () => null, composerThemeSyncBlocked: () => false, readComposerAdoption: () => null }
      if (spec === '@/lib/studio-chat-parity') return { CHAT_PARITY_CAPS: {}, CHAT_PARITY_NOTES_FIELDS_EVENT: 'x', STUDIO_CHAT_PARITY_ANY_ENABLED: false, addChatParityCaps: x => x, chatParityBus: {}, chatParityNotesFields: () => ({}), chatParityRequestId: () => null, chatParityResultFrame: x => x, isChatParityRequestFrame: () => false }
      if (spec === '@/lib/studio-flow-control') return { STUDIO_FLOW_AMEND_ENABLED: false, STUDIO_FLOW_FOCUS_ENABLED: false, flowBus: {}, isFlowFocusFrameType: () => false, isFlowSettledPhase: () => false, takeFlowInstructions: () => undefined }
      if (spec === '@/lib/studio-voice-call-ui') return { STUDIO_VOICE_CALL_UI_ENABLED: false, addVoiceCallFields: x => x, isVoiceCallFrameType: () => false, voiceCallBus: {} }
      if (spec === '@/lib/studio-bulk-edit-store') return { bulkEditUndoContext: () => null, routeStudioBulkEditUndoFrame: () => false }
      if (spec === '@/lib/studio-companion') return { studioCompanionOn: () => false, studioCompanionStore: { get: () => null, set: () => {} } }
      if (spec === '@/lib/studio-chat-v2') return { studioChatV2On: () => false }
      if (spec === '@/lib/studio-chat-v2-trail') return { studioChatV2Trail: { record: () => {}, read: () => null } }
      if (spec === '@/lib/director-layout-url-ingress') return { guardDirectorLayoutUrlMessage: m => ({ message: m, ingress: { status: 'allowed' } }) }
      if (spec === '@/lib/director-sync-recovery') return { applyFinalSyncRecovery: s => s }
      if (spec === '@/lib/director-chat-history') return { mergeDirectorChatHistory: (_a, b) => b, historyReplayClientTimestamp: () => '', isPairedAssistantReplay: () => false }
      if (spec === '@/lib/director-history-presentation') return { projectVerifiedOutlineReplay: x => x }
      if (spec === '@/lib/studio-voice-transcript-provenance') return { createStudioVoiceTranscriptProvenance: () => ({}), admitStudioVoiceTranscriptFrame: () => ({ accept: false }), completeStudioVoiceTranscriptRestore: () => ({}) }
      if (spec === '@/lib/slide-compose-async') return { buildSlideComposeProgressStatus: () => null, markSlideStateFrameProcessed: () => true, normalizeSlideComposeSocketFrame: x => x }
      if (spec === '@/lib/studio-one-live-tab') return { STUDIO_ONE_LIVE_TAB_ENABLED: false, isDirectorSupersededClose: () => false }
      if (spec === '@/lib/studio-agent-mode') return { STUDIO_AGENT_MODE_ENABLED: false, agentAnswerFrame: x => x, agentAnswerSendable: () => false, isAgentFrameType: () => false }
      if (spec === '@/lib/studio-thinking-levels') return { STUDIO_THINKING_LEVELS_ENABLED: false }
      if (spec === '@/lib/studio-research-switch') return { STUDIO_RESEARCH_SWITCH_ENABLED: false, researchOnWire: () => false }
      if (spec === '@/lib/studio-knowledge-search') return { STUDIO_KNOWLEDGE_SEARCH_ON: false, knowledgeMessageFields: () => ({}), knowledgeSearchFrame: () => null, knowledgeSearchSession: () => null }
      if (spec === '@/lib/connectors-gdrive-session-links') return { linkedItemIdsField: () => ({}) }
      if (spec === '@/lib/studio-app-text') return { STUDIO_APP_TEXT_MARK_ENABLED: false, addAppTextField: x => x }
      if (spec === '@/lib/studio-job-ledger') return { STUDIO_JOB_LEDGER_ENABLED: false, JOB_UPDATE_TYPE: 'job_update', jobLedgerRow: () => null, jobLedgerRows: () => [] }
      if (spec === '@/lib/studio-template-match') return { STUDIO_TEMPLATE_MATCH_ENABLED: false, isTemplateMatchMessage: () => false }
      if (spec === '@/lib/studio-template-match-wire') return { addTemplateMatchCap: x => x, templateMatchBaseCaps: () => ({}) }
      if (spec === '@/hooks/use-studio-template-match') return { templateMatchFrameReceived: () => {}, templateMatchSocketOpened: () => {} }
      if (spec === '@/lib/studio-chat-caps') return { STUDIO_CHAT_CAPS_META_ENABLED: false, chatCapsSyncReceived: () => {} }
      if (spec === '@/lib/studio-voice-interactive') return { STUDIO_VOICE_INTERACTIVE_ENABLED: false }
      if (spec === '@/lib/chat-element-refine-wire') return { CHAT_ELEMENT_REFINE_ENABLED: false, ELEMENT_REFINE_DIRECTIVE_TYPE: 'x', addChatElementRefineFields: x => x, elementRefineDirectiveId: () => null }
      if (spec === '@/lib/chat-element-edit-wire') return { CHAT_ELEMENT_EDIT_ENABLED: false, addChatElementEditCaps: x => x, elementEditResultFrame: x => x, routeElementEditFrame: () => false, routeNotesUpdatedFrame: () => false }
      if (spec === '@/lib/chat-theme-export-wire') return { CHAT_THEME_EXPORT_CAPS: {}, chatThemeExportDirectiveKind: () => null, themeExportDirectiveId: () => null }
      if (spec === '@/lib/studio-bulk-edit-wire') return { STUDIO_BULK_EDIT_UNDO_ENABLED: false, STUDIO_CHAT_UNDO_ENABLED: false, BULK_EDIT_UNDO_CLIENT_CAPS: {}, addBulkEditUndoCaps: x => x, normaliseDeckRestored: x => x }
      if (spec === '@/lib/studio-chat-commands-wire') return { STUDIO_CHAT_COMMANDS_ENABLED: false, addChatCommandsFields: x => x, chatCommandsSent: () => {} }
      return noopProxy
    }

    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env: fullEnv },
      fetch: mockFetch,
      WebSocket: MockWebSocket,
      window: customWindow,
      CustomEvent: CustomEventImpl,
      navigator: { onLine: true },
      AbortController,
      URL,
      URLSearchParams,
      Buffer,
      atob: b64 => Buffer.from(b64, 'base64').toString('binary'),
      TextDecoder,
      crypto: { randomUUID: () => `req-uuid-${Math.random().toString(36).slice(2, 10)}` },
      setTimeout: (fn, ms, ...a) => { const id = setTimeout(fn, ms, ...a); id.unref?.(); return id },
      clearTimeout,
      setInterval: (fn, ms, ...a) => { const id = setInterval(fn, ms, ...a); id.unref?.(); return id },
      clearInterval,
      console: { log: () => {}, warn: () => {}, error: () => {} },
    }
    vm.runInNewContext(compiledHook, sandbox, { filename: 'hooks/use-deckster-websocket-v2.ts' })
    const { useDecksterWebSocketV2 } = mod.exports

    let api
    const render = () => {
      cursor = 0
      api = useDecksterWebSocketV2({
        existingSessionId: SESSION_A,
        autoConnect,
        ...(onBuildControlResumeDispatched ? { onBuildControlResumeDispatched } : {}),
      })
      return api
    }
    const flushEffects = async () => {
      for (let i = 0; i < 6; i++) {
        while (effects.length) {
          const fn = effects.shift()
          fn()
        }
        await new Promise(r => setTimeout(r, 15))
      }
      render()
    }
    render()
    await flushEffects()
    if (autoConnect && sockets.length > 0) {
      sockets[0].open()
      await flushEffects()
      sockets[0].deliver({
        message_id: 'cap-1',
        session_id: SESSION_A,
        timestamp: '2026-11-15T12:00:00Z',
        type: 'build_control_capability',
        payload: { control_token: 'ctrl-tok-live' },
      })
      sockets[0].deliver({
        message_id: 'bp-stopped-1',
        session_id: SESSION_A,
        timestamp: '2026-11-15T12:00:01Z',
        type: 'build_phase',
        payload: { build_id: 'build-1', phase: 'stopped', label: 'Stopped', canResume: true },
      })
      await flushEffects()
    }
    const clearLogs = () => {
      fetchCalls.length = 0
      announcedCodes.length = 0
      for (const s of sockets) s.sent.length = 0
    }
    return { get api() { return api }, sockets, fetchCalls, announcedCodes, render, flushEffects, clearLogs }
  }

  const ON_ENV = {
    NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true',
  }

  // 8a. HTTP path: Continue/Resume sends auth_refresh, WAITS for auth_refreshed on SAME socket, THEN POSTs /api/v1/build-control!
  {
    const dispatched = []
    const h = await mountRealWsHook({
      env: ON_ENV,
      onBuildControlResumeDispatched: (buildId, requestId) => dispatched.push({ buildId, requestId }),
    })
    h.clearLogs()
    const syncRet = h.api.sendBuildControl('resume', 'build-1')
    assert.equal(syncRet, 'checking', '8a: strict Resume returns distinct checking marker while quota/auth_refreshed check is in flight')
    await new Promise(r => setTimeout(r, 30))

    // Before auth_refreshed arrives: auth_refresh MUST have been sent on socket[0], and ZERO build-control HTTP/WS calls yet!
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 1, '8a: runs uncached GET precheck')
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/director/ws-token')).length, 1, '8a: fetches fresh ws-token')
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 1, '8a: sends auth_refresh on open socket')
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '8a: ZERO HTTP build-control BEFORE auth_refreshed')
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'build_control').length, 0, '8a: ZERO WS build_control BEFORE auth_refreshed')
    assert.equal(dispatched.length, 0, '8a: attempt stays stopped BEFORE auth_refreshed')

    // Deliver auth_refreshed on the SAME socket -> NOW HTTP /api/v1/build-control dispatches!
    const rid8a = h.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900, ...(rid8a ? { refresh_id: rid8a } : {}) } })
    await new Promise(r => setTimeout(r, 30))
    const httpResumeCalls = h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control'))
    assert.equal(httpResumeCalls.length, 1, '8a: HTTP /api/v1/build-control dispatches AFTER auth_refreshed')
    const sentBody = JSON.parse(httpResumeCalls[0].init.body)
    assert.equal(sentBody.action, 'resume')
    assert.equal(sentBody.build_id, 'build-1')
    assert.equal(sentBody.control_token, 'ctrl-tok-live')
    assert.equal(dispatched.length, 1, '8a: onBuildControlResumeDispatched fires once dispatched')
    assert.equal(dispatched[0].requestId, sentBody.request_id)
  }

  // 8b. WebSocket path (when HTTP endpoint unavailable AND when HTTP fails & falls back to WS): waits for auth_refreshed on SAME socket!
  {
    const dispatched = []
    const hWs = await mountRealWsHook({
      env: ON_ENV,
      disableHttpBuildControlEndpoint: true,
      onBuildControlResumeDispatched: (buildId, requestId) => dispatched.push({ buildId, requestId }),
    })
    hWs.clearLogs()
    hWs.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(hWs.sockets[0].sent.map(f => f.type).join(','), 'auth_refresh', '8b WS: sends auth_refresh first, waits before WS resume')
    assert.equal(dispatched.length, 0, '8b WS: attempt stays stopped before auth_refreshed')
    const rid8bWs = hWs.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    hWs.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900, ...(rid8bWs ? { refresh_id: rid8bWs } : {}) } })
    await new Promise(r => setTimeout(r, 30))
    assert.deepEqual(hWs.sockets[0].sent.map(f => f.type), ['auth_refresh', 'build_control'], '8b WS: dispatches WS build_control ONLY after auth_refreshed')
    assert.equal(hWs.sockets[0].sent[1].data.action, 'resume')
    assert.equal(dispatched.length, 1)

    // HTTP 500 fallback -> still waits for auth_refreshed first, then HTTP fails and falls back to WS on same socket
    const hFallback = await mountRealWsHook({
      env: ON_ENV,
      httpBuildControlResponder: async () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }) }),
    })
    hFallback.clearLogs()
    hFallback.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(hFallback.sockets[0].sent.filter(f => f.type === 'build_control').length, 0, '8b fallback: 0 WS resume before auth_refreshed')
    const rid8bFb = hFallback.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    hFallback.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900, ...(rid8bFb ? { refresh_id: rid8bFb } : {}) } })
    await new Promise(r => setTimeout(r, 30))
    assert.deepEqual(hFallback.sockets[0].sent.map(f => f.type), ['auth_refresh', 'build_control'], '8b fallback: WS fallback fires on same refreshed socket after HTTP 500')
  }

  // 8c. Failed refresh (auth_refresh_failed, ws-token 503) -> 0 Resume calls, stays stopped, existing refusal shown, subsequent retry allowed!
  {
    let mode = 'REFRESH_FAILED'
    const dispatched = []
    const h = await mountRealWsHook({
      env: ON_ENV,
      wsTokenResponder: async () => {
        if (mode === 'TOKEN_503') return { ok: false, status: 503, json: async () => ({ error: 'down' }) }
        return { ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }) }
      },
      onBuildControlResumeDispatched: (buildId, requestId) => dispatched.push({ buildId, requestId }),
    })
    h.clearLogs()
    h.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 1)
    const rid8cFail = h.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    h.sockets[0].deliver({ type: 'auth_refresh_failed', payload: { code: 'WS_AUTH_REFRESH_REJECTED', message: 'Rejected', ...(rid8cFail ? { refresh_id: rid8cFail } : {}) } })
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '8c: auth_refresh_failed -> 0 HTTP resume calls')
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'build_control').length, 0, '8c: auth_refresh_failed -> 0 WS resume calls')
    assert.equal(dispatched.length, 0, '8c: auth_refresh_failed keeps attempt stopped')
    assert.ok(h.announcedCodes.includes('usage_unavailable'), '8c: auth_refresh_failed shows existing usage_unavailable refusal')

    // ws-token 503 -> 0 auth_refresh, 0 resume, announces usage_unavailable
    h.clearLogs()
    mode = 'TOKEN_503'
    h.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.sockets[0].sent.length, 0, '8c: ws-token 503 -> 0 WS frames')
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '8c: ws-token 503 -> 0 HTTP resume')
    assert.ok(h.announcedCodes.includes('usage_unavailable'), '8c: ws-token 503 announces usage_unavailable')

    // Subsequent allowed retry works cleanly!
    h.clearLogs()
    mode = 'OK'
    h.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    const rid8cRetry = h.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900, ...(rid8cRetry ? { refresh_id: rid8cRetry } : {}) } })
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 1, '8c: allowed retry after prior failure succeeds')
  }

  // 8d. Missing / unverified / stale / exhausted bq claim & exhausted precheck & missing receipt -> 0 Resume calls, stays stopped!
  for (const [label, opts] of [
    ['missing bq_claim flag', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ omitBq: true }), expires_in: 900 }, expectCode: 'usage_unavailable' }],
    ['tokenless auth_enabled=false', { wsTokenBody: { auth_enabled: false, auth_token: null }, expectCode: 'usage_unavailable' }],
    ['unverified bq ok=null', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ bq: { v: 1, ok: null, r: 'unverified', tier: 'starter', reset: null } }), bq_claim: true }, expectCode: 'usage_unavailable' }],
    ['stale iat claim', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ iat: nowSec - 300, exp: nowSec + 600 }), bq_claim: true }, expectCode: 'usage_unavailable' }],
    ['expired exp claim', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ iat: nowSec - 10, exp: nowSec - 1 }), bq_claim: true }, expectCode: 'usage_unavailable' }],
    ['wrong session sid claim', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ sid: SESSION_B }), bq_claim: true }, expectCode: 'usage_unavailable' }],
    ['exhausted monthly_limit in bq', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ bq: { v: 1, ok: false, r: 'monthly_limit', tier: 'starter', reset: '2026-12-01T00:00:00.000Z' } }), bq_claim: true }, expectCode: 'QUOTA_EXCEEDED' }],
    ['plan_required in bq', { wsTokenBody: { auth_enabled: true, auth_token: makeSignedWsToken({ bq: { v: 1, ok: false, r: 'plan_required', tier: 'free', reset: null } }), bq_claim: true }, expectCode: 'PLAN_REQUIRED' }],
    ['precheck 402 wallet_capped', { precheckResp: { ok: false, status: 402, json: async () => ({ code: 'wallet_capped', ok: false, checked: true }) }, expectCode: 'wallet_capped' }],
    ['precheck 409 missing_turn_receipt', { extraEnv: { NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' }, precheckResp: { ok: false, status: 409, json: async () => ({ code: 'missing_turn_receipt', ok: false, checked: true, blocked: true }) }, expectCode: 'missing_turn_receipt' }],
  ]) {
    const dispatched = []
    let tokenFetches = 0
    const h = await mountRealWsHook({
      env: { ...ON_ENV, ...(opts.extraEnv || {}) },
      precheckResponder: async () => opts.precheckResp ?? { ok: true, status: 200, json: async () => ({ ok: true, checked: true }) },
      wsTokenResponder: async () => {
        tokenFetches += 1
        // First ws-token call is during initial autoConnect handshake; subsequent call is Resume's refresh!
        if (tokenFetches === 1) {
          return { ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }) }
        }
        return { ok: true, status: 200, json: async () => opts.wsTokenBody }
      },
      onBuildControlResumeDispatched: (buildId, requestId) => dispatched.push({ buildId, requestId }),
    })
    h.clearLogs()
    h.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.sockets[0].sent.length, 0, `8d (${label}): 0 auth_refresh & 0 WS resume frames`)
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, `8d (${label}): 0 HTTP resume calls`)
    assert.equal(dispatched.length, 0, `8d (${label}): attempt stays stopped`)
    assert.ok(h.announcedCodes.includes(opts.expectCode), `8d (${label}): announces existing refusal ${opts.expectCode} (got ${h.announcedCodes.join(',')})`)
  }

  // 8e. Changed / closed socket before auth_refreshed -> 0 Resume calls (even if stale/new socket receives auth_refreshed!)
  {
    const dispatched = []
    const h = await mountRealWsHook({
      env: ON_ENV,
      onBuildControlResumeDispatched: (buildId, requestId) => dispatched.push({ buildId, requestId }),
    })
    h.clearLogs()
    h.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 1, '8e: sent auth_refresh on socket[0]')

    // Close socket[0] and open replacement socket[1] BEFORE auth_refreshed arrives!
    const oldSocket = h.sockets[0]
    oldSocket.close(1006, 'network drop')
    h.api.connect()
    await h.flushEffects()
    if (h.sockets.length > 1) {
      h.sockets[1].open()
      await h.flushEffects()
    }
    // Deliver auth_refreshed on old socket AND on new socket -> NEITHER may trigger Resume for the old click!
    oldSocket.deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900 } })
    h.sockets[1]?.deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900 } })
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '8e: changed/closed socket -> 0 HTTP resume calls')
    assert.equal(h.sockets.flatMap(s => s.sent).filter(f => f.type === 'build_control').length, 0, '8e: changed/closed socket -> 0 WS resume calls')
    assert.equal(dispatched.length, 0, '8e: changed/closed socket keeps attempt stopped')

    // Resume on an already-closed socket -> 0 ws-token, 0 HTTP resume, 0 WS resume
    h.sockets.at(-1)?.close(1000, 'closed')
    await h.flushEffects()
    h.clearLogs()
    assert.equal(h.api.sendBuildControl('resume', 'build-1'), null, '8e: closed socket refuses Resume synchronously')
    await new Promise(r => setTimeout(r, 20))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '8e: closed socket -> 0 HTTP resume')
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/director/ws-token')).length, 0, '8e: closed socket -> 0 ws-token')
    assert.ok(h.announcedCodes.includes('usage_unavailable'), '8e: closed socket announces usage_unavailable')
  }

  // 8f. Pause and Stop MUST NEVER wait for auth_refresh or quota, AND Stop cancels any in-flight Resume refresh!
  {
    const h = await mountRealWsHook({
      env: { ...ON_ENV, NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' },
      precheckResponder: async () => ({ ok: false, status: 402, json: async () => ({ code: 'wallet_capped', ok: false, checked: true }) }),
      wsTokenResponder: async () => ({ ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }) }),
    })
    h.clearLogs()
    const stopId = h.api.sendBuildControl('stop', 'build-1')
    const pauseId = h.api.sendBuildControl('pause', 'build-1')
    assert.ok(stopId, '8f: Stop returns requestId immediately even when quota exhausted')
    assert.ok(pauseId, '8f: Pause returns requestId immediately even when quota exhausted')
    await new Promise(r => setTimeout(r, 20))
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 0, '8f: Stop & Pause NEVER call precheck')
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/director/ws-token')).length, 0, '8f: Stop & Pause NEVER fetch ws-token')
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 0, '8f: Stop & Pause NEVER send auth_refresh')
    const ctrlActions = h.fetchCalls
      .filter(c => c.url.includes('/api/v1/build-control'))
      .map(c => JSON.parse(c.init.body).action)
    assert.deepEqual(ctrlActions, ['stop', 'pause'], '8f: Stop & Pause both dispatch immediately')

    // Stop clicked while a Resume auth_refresh is waiting for auth_refreshed cancels the pending Resume!
    const hRace = await mountRealWsHook({ env: ON_ENV })
    hRace.clearLogs()
    hRace.api.sendBuildControl('resume', 'build-1')
    await new Promise(r => setTimeout(r, 30))
    assert.equal(hRace.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 1, '8f race: resume auth_refresh in flight')
    const raceStopId = hRace.api.sendBuildControl('stop', 'build-1')
    assert.ok(raceStopId, '8f race: Stop dispatches immediately while Resume refresh waits')
    hRace.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900 } })
    await new Promise(r => setTimeout(r, 30))
    const raceActions = hRace.fetchCalls
      .filter(c => c.url.includes('/api/v1/build-control'))
      .map(c => JSON.parse(c.init.body).action)
    assert.deepEqual(raceActions, ['stop'], '8f race: Stop cancelled pending Resume (strictly 0 Resume dispatches)')
  }

  // 8g. CA2-2427 OFF parity: with 051 switches OFF (even with UAT flags ON), Resume dispatches immediately with 0 precheck / 0 auth_refresh!
  for (const offVal of [undefined, 'false', '1', 'TRUE']) {
    const offEnv = {
      ...UAT_RECORDED_FLAGS,
      ...(offVal !== undefined ? { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: offVal, NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: offVal } : {}),
    }
    const hOff = await mountRealWsHook({ env: offEnv })
    hOff.clearLogs()
    const offReqId = hOff.api.sendBuildControl('resume', 'build-1')
    assert.ok(offReqId, `8g OFF (${String(offVal)}): Resume returns requestId synchronously`)
    await new Promise(r => setTimeout(r, 20))
    assert.equal(hOff.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 0, `8g OFF (${String(offVal)}): 0 precheck calls`)
    assert.equal(hOff.fetchCalls.filter(c => c.url.startsWith('/api/director/ws-token')).length, 0, `8g OFF (${String(offVal)}): 0 ws-token calls`)
    assert.equal(hOff.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 0, `8g OFF (${String(offVal)}): 0 auth_refresh frames`)
    assert.equal(hOff.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 1, `8g OFF (${String(offVal)}): immediate HTTP build-control resume`)
  }
}

// -----------------------------------------------------------------------------
// Check 9: CHIEF CA2-2563 §B.2 — Agent card Resume checking marker + locked button
// -----------------------------------------------------------------------------
async function checkChiefCa22563SectionB2() {
  const nowSec = Math.floor(Date.now() / 1000)
  const makeSignedWsToken = ({
    sub = USER_A,
    sid = SESSION_A,
    iat = nowSec,
    exp = nowSec + 900,
    bq = { v: 1, ok: true, r: null, tier: 'starter', reset: null },
  } = {}) => {
    const payloadObj = { sub, sid, iat, exp, kg_entitled: false, bq }
    const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url')
    const sig = crypto.createHmac('sha256', WS_SECRET).update(payload).digest('base64url')
    return `${payload}.${sig}`
  }

  // 9.0: Zero new imports in hooks/use-deckster-websocket-v2.ts vs ea77bf89
  const importLinesOf = src => src.split('\n').filter(l => /^import\s/.test(l))
  assert.deepEqual(
    importLinesOf(readHead('hooks/use-deckster-websocket-v2.ts')),
    importLinesOf(readBase('hooks/use-deckster-websocket-v2.ts')),
    '9.0: hooks/use-deckster-websocket-v2.ts keeps zero new imports vs ea77bf89',
  )

  // Extract the REAL AgentRunCards JSX line from app/builder/page.tsx (around line 8638)!
  const pageSrc = readHead('app/builder/page.tsx')
  const agentCardsLine = pageSrc.split('\n').find(l => l.includes('<AgentRunCards '))
  assert.ok(agentCardsLine, '9: app/builder/page.tsx renders <AgentRunCards ... />')
  const onControlMatch = agentCardsLine.match(/onControl=\{(action => \{[\s\S]+?\})\}\s*\/>/)
  assert.ok(onControlMatch, '9: extracted real onControl handler from app/builder/page.tsx')
  const realOnControlSrc = onControlMatch[1]

  // Helper: load real React + AgentRunCards (v1 or v2) and mount real useDecksterWebSocketV2 + real page.tsx onControl handler
  const React = await import('react')
  const reactMod = React.default ?? React
  const jsxRuntime = await import('react/jsx-runtime')
  const iconStub = new Proxy({}, {
    get: (_t, name) => (name === '__esModule' ? true : (props) => reactMod.createElement('svg', { 'data-icon': String(name), ...props })),
  })

  function loadAgentCardsUi(env) {
    const uiReact = {
      ...reactMod,
      useId: () => 'cv2-test-id',
      useState: init => [typeof init === 'function' ? init() : init, () => {}],
      useRef: init => ({ current: init }),
      useEffect: () => {},
      useSyncExternalStore: (_sub, getSnap) => getSnap(),
    }
    const cache = new Map()
    const runFile = rel => {
      if (cache.has(rel)) return cache.get(rel).exports
      const mod = { exports: {} }
      cache.set(rel, mod)
      const req = spec => {
        if (spec === 'react') return uiReact
        if (spec === 'react/jsx-runtime') return jsxRuntime
        if (spec === 'react-dom') return { createPortal: children => children }
        if (spec === 'lucide-react') return iconStub
        if (spec === '@/components/ui/button') {
          return { Button: ({ variant, size, ...p }) => reactMod.createElement('button', p) }
        }
        if (spec === '@/lib/studio-bulk-edit-wire') return { isBulkEditConfirmFrame: () => false }
        const target = spec.startsWith('@/')
          ? spec.slice(2)
          : spec.startsWith('./')
            ? path.posix.join(path.posix.dirname(rel), spec.slice(2))
            : null
        if (target) {
          for (const ext of ['', '.ts', '.tsx']) {
            const full = path.join(ROOT, target + ext)
            if (fs.existsSync(full) && fs.statSync(full).isFile()) return runFile(target + ext)
          }
        }
        throw new Error(`Unexpected import ${spec} from ${rel}`)
      }
      const res = ts.transpileModule(readHead(rel), {
        fileName: rel,
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      })
      vm.runInNewContext(res.outputText, {
        module: mod,
        exports: mod.exports,
        require: req,
        process: { env: { ...env } },
        setTimeout,
        clearTimeout,
      }, { filename: rel })
      return mod.exports
    }
    return {
      AgentRunCards: runFile('components/builder/agent-mode/agent-run-cards.tsx').AgentRunCards,
      AGENT_WIRE_COPY: runFile('lib/studio-agent-mode-wire.ts').AGENT_WIRE_COPY,
      AGENT_WIRE_CONTROL_MARK: runFile('lib/studio-agent-mode-wire.ts').AGENT_WIRE_CONTROL_MARK,
    }
  }

  function findResumeButton(node) {
    if (!node) return null
    if (Array.isArray(node)) {
      for (const n of node) {
        const hit = findResumeButton(n)
        if (hit) return hit
      }
      return null
    }
    if (!reactMod.isValidElement(node)) return null
    if (node.type === 'button' && node.props?.['data-agent-control'] === 'resume') return node
    const next = typeof node.type === 'function' ? node.type(node.props) : node.props?.children
    return findResumeButton(next)
  }

  async function mountAgentResumeHarness({
    env,
    precheckResponder,
    wsTokenResponder,
    autoConnect = true,
  }) {
    const slots = []
    const effects = []
    let cursor = 0
    const reactStub = {
      useState(init) {
        const i = cursor++
        if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init }
        return [slots[i].value, v => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v }]
      },
      useRef(init) {
        const i = cursor++
        return (slots[i] ||= { current: init })
      },
      useCallback: fn => fn,
      useMemo: fn => fn(),
      useEffect(fn, deps) {
        const i = cursor++
        const prev = slots[i]
        if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
          slots[i] = { deps }
          effects.push(fn)
        }
      },
      useLayoutEffect(fn, deps) {
        const i = cursor++
        const prev = slots[i]
        if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
          slots[i] = { deps }
          effects.push(fn)
        }
      },
    }
    const sockets = []
    class MockWebSocket {
      static CONNECTING = 0
      static OPEN = 1
      static CLOSING = 2
      static CLOSED = 3
      constructor(url) {
        this.url = url
        this.readyState = MockWebSocket.CONNECTING
        this.sent = []
        this.onopen = null
        this.onmessage = null
        this.onerror = null
        this.onclose = null
        sockets.push(this)
      }
      send(raw) {
        if (this.readyState !== MockWebSocket.OPEN) throw new Error('socket not open')
        this.sent.push(JSON.parse(raw))
      }
      open() { this.readyState = MockWebSocket.OPEN; this.onopen?.({}) }
      deliver(obj) { this.onmessage?.({ data: JSON.stringify(obj) }) }
      close(code = 1000, reason = '') {
        if (this.readyState === MockWebSocket.CLOSED) return
        this.readyState = MockWebSocket.CLOSED
        this.onclose?.({ code, reason, wasClean: code === 1000 })
      }
    }

    const fetchCalls = []
    const announcedCodes = []
    const listeners = new Map()
    const customWindow = {
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
      dispatchEvent(ev) {
        if (ev?.type === 'studio-quota-refusal') announcedCodes.push(ev.detail?.code)
        for (const fn of listeners.get(ev?.type) ?? []) fn(ev)
        return true
      },
      navigator: { onLine: true },
    }
    class CustomEventImpl {
      constructor(type, init = {}) { this.type = type; this.detail = init.detail }
    }
    const mockFetch = async (url, init = {}) => {
      const s = String(url)
      fetchCalls.push({ url: s, init })
      if (s.startsWith('/api/wallet/precheck')) return precheckResponder(s, init)
      if (s.startsWith('/api/director/ws-token')) return wsTokenResponder(s, init)
      if (s.includes('/api/v1/build-control')) return { ok: true, status: 200, json: async () => ({ status: 'accepted' }) }
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }

    const wUsage = createWorld({ env, globals: { window: customWindow, CustomEvent: CustomEventImpl } })
    const usageMod = wUsage.load('lib/studio-billing-usage')
    const buildControlHelpersMod = wUsage.load('lib/build-control-helpers')
    const reconnectPolicyMod = wUsage.load('lib/director-reconnect-policy')
    const layoutPolicyMod = wUsage.load('lib/layout-viewer-url-policy')

    const hookSrc = readHead('hooks/use-deckster-websocket-v2.ts')
    const compiledHook = transpile(hookSrc, 'hooks/use-deckster-websocket-v2.ts')
    const mod = { exports: {} }
    class ServiceUrlConfigError extends Error {}
    const noopProxy = new Proxy({}, {
      get(_t, prop) {
        if (prop === '__esModule') return true
        if (typeof prop === 'string' && prop.endsWith('ENABLED')) return false
        return () => false
      },
    })
    const req = spec => {
      if (spec === 'react') return reactStub
      if (spec === '@/lib/studio-billing-usage') return usageMod
      if (spec === '@/lib/build-control-helpers') return buildControlHelpersMod
      if (spec === '@/lib/director-reconnect-policy') return reconnectPolicyMod
      if (spec === '@/lib/layout-viewer-url-policy') return layoutPolicyMod
      if (spec === '@/lib/layout-service-client') return { LAYOUT_VIEWER_URL_POLICY: layoutPolicyMod.createLayoutViewerUrlPolicy('https://layout.test') }
      if (spec === '@/lib/service-url') return { requireServiceUrl: () => 'wss://director.test/ws', ServiceUrlConfigError }
      if (spec === './use-auth') return { useAuth: () => ({ user: { id: USER_A, email: 'a@example.test' }, isLoading: false }) }
      if (spec === './use-session-cache') return { useSessionCache: () => ({ getCachedState: () => null, isCacheValid: () => false, setCachedState: () => {}, clearCache: () => {} }) }
      if (spec === '@/lib/debug-log') return { debugLog: () => {} }
      if (spec === '@/lib/mdc-flags') return { CHAT_DIRECTIVES: false, CHAT_MENTIONS: false }
      if (spec === '@/lib/mdc-mentions') return { parseSlideMentions: () => [] }
      if (spec === '@/lib/composer-theme-policy') return { composerThemeFromSync: () => null, composerThemeSyncBlocked: () => false, readComposerAdoption: () => null }
      if (spec === '@/lib/studio-chat-parity') return { CHAT_PARITY_CAPS: {}, CHAT_PARITY_NOTES_FIELDS_EVENT: 'x', STUDIO_CHAT_PARITY_ANY_ENABLED: false, addChatParityCaps: x => x, chatParityBus: {}, chatParityNotesFields: () => ({}), chatParityRequestId: () => null, chatParityResultFrame: x => x, isChatParityRequestFrame: () => false }
      if (spec === '@/lib/studio-flow-control') return { STUDIO_FLOW_AMEND_ENABLED: false, STUDIO_FLOW_FOCUS_ENABLED: false, flowBus: {}, isFlowFocusFrameType: () => false, isFlowSettledPhase: () => false, takeFlowInstructions: () => undefined }
      if (spec === '@/lib/studio-voice-call-ui') return { STUDIO_VOICE_CALL_UI_ENABLED: false, addVoiceCallFields: x => x, isVoiceCallFrameType: () => false, voiceCallBus: {} }
      if (spec === '@/lib/studio-bulk-edit-store') return { bulkEditUndoContext: () => null, routeStudioBulkEditUndoFrame: () => false }
      if (spec === '@/lib/studio-companion') return { studioCompanionOn: () => false, studioCompanionStore: { get: () => null, set: () => {} } }
      if (spec === '@/lib/studio-chat-v2') return { studioChatV2On: () => false }
      if (spec === '@/lib/studio-chat-v2-trail') return { studioChatV2Trail: { record: () => {}, read: () => null } }
      if (spec === '@/lib/director-layout-url-ingress') return { guardDirectorLayoutUrlMessage: m => ({ message: m, ingress: { status: 'allowed' } }) }
      if (spec === '@/lib/director-sync-recovery') return { applyFinalSyncRecovery: s => s }
      if (spec === '@/lib/director-chat-history') return { mergeDirectorChatHistory: (_a, b) => b, historyReplayClientTimestamp: () => '', isPairedAssistantReplay: () => false }
      if (spec === '@/lib/director-history-presentation') return { projectVerifiedOutlineReplay: x => x }
      if (spec === '@/lib/studio-voice-transcript-provenance') return { createStudioVoiceTranscriptProvenance: () => ({}), admitStudioVoiceTranscriptFrame: () => ({ accept: false }), completeStudioVoiceTranscriptRestore: () => ({}) }
      if (spec === '@/lib/slide-compose-async') return { buildSlideComposeProgressStatus: () => null, markSlideStateFrameProcessed: () => true, normalizeSlideComposeSocketFrame: x => x }
      if (spec === '@/lib/studio-one-live-tab') return { STUDIO_ONE_LIVE_TAB_ENABLED: false, isDirectorSupersededClose: () => false }
      if (spec === '@/lib/studio-agent-mode') return { STUDIO_AGENT_MODE_ENABLED: false, agentAnswerFrame: x => x, agentAnswerSendable: () => false, isAgentFrameType: () => false }
      if (spec === '@/lib/studio-thinking-levels') return { STUDIO_THINKING_LEVELS_ENABLED: false }
      if (spec === '@/lib/studio-research-switch') return { STUDIO_RESEARCH_SWITCH_ENABLED: false, researchOnWire: () => false }
      if (spec === '@/lib/studio-knowledge-search') return { STUDIO_KNOWLEDGE_SEARCH_ON: false, knowledgeMessageFields: () => ({}), knowledgeSearchFrame: () => null, knowledgeSearchSession: () => null }
      if (spec === '@/lib/connectors-gdrive-session-links') return { linkedItemIdsField: () => ({}) }
      if (spec === '@/lib/studio-app-text') return { STUDIO_APP_TEXT_MARK_ENABLED: false, addAppTextField: x => x }
      if (spec === '@/lib/studio-job-ledger') return { STUDIO_JOB_LEDGER_ENABLED: false, JOB_UPDATE_TYPE: 'job_update', jobLedgerRow: () => null, jobLedgerRows: () => [] }
      if (spec === '@/lib/studio-template-match') return { STUDIO_TEMPLATE_MATCH_ENABLED: false, isTemplateMatchMessage: () => false }
      if (spec === '@/lib/studio-template-match-wire') return { addTemplateMatchCap: x => x, templateMatchBaseCaps: () => ({}) }
      if (spec === '@/hooks/use-studio-template-match') return { templateMatchFrameReceived: () => {}, templateMatchSocketOpened: () => {} }
      if (spec === '@/lib/studio-chat-caps') return { STUDIO_CHAT_CAPS_META_ENABLED: false, chatCapsSyncReceived: () => {} }
      if (spec === '@/lib/studio-voice-interactive') return { STUDIO_VOICE_INTERACTIVE_ENABLED: false }
      if (spec === '@/lib/chat-element-refine-wire') return { CHAT_ELEMENT_REFINE_ENABLED: false, ELEMENT_REFINE_DIRECTIVE_TYPE: 'x', addChatElementRefineFields: x => x, elementRefineDirectiveId: () => null }
      if (spec === '@/lib/chat-element-edit-wire') return { CHAT_ELEMENT_EDIT_ENABLED: false, addChatElementEditCaps: x => x, elementEditResultFrame: x => x, routeElementEditFrame: () => false, routeNotesUpdatedFrame: () => false }
      if (spec === '@/lib/chat-theme-export-wire') return { CHAT_THEME_EXPORT_CAPS: {}, chatThemeExportDirectiveKind: () => null, themeExportDirectiveId: () => null }
      if (spec === '@/lib/studio-bulk-edit-wire') return { STUDIO_BULK_EDIT_UNDO_ENABLED: false, STUDIO_CHAT_UNDO_ENABLED: false, BULK_EDIT_UNDO_CLIENT_CAPS: {}, addBulkEditUndoCaps: x => x, normaliseDeckRestored: x => x }
      if (spec === '@/lib/studio-chat-commands-wire') return { STUDIO_CHAT_COMMANDS_ENABLED: false, addChatCommandsFields: x => x, chatCommandsSent: () => {} }
      return noopProxy
    }

    vm.runInNewContext(compiledHook, {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env: { ...env } },
      fetch: mockFetch,
      WebSocket: MockWebSocket,
      window: customWindow,
      CustomEvent: CustomEventImpl,
      navigator: { onLine: true },
      AbortController,
      URL,
      URLSearchParams,
      Buffer,
      atob: b64 => Buffer.from(b64, 'base64').toString('binary'),
      TextDecoder,
      crypto: { randomUUID: () => `req-uuid-${Math.random().toString(36).slice(2, 10)}` },
      setTimeout: (fn, ms, ...a) => { const id = setTimeout(fn, ms, ...a); id.unref?.(); return id },
      clearTimeout,
      setInterval: (fn, ms, ...a) => { const id = setInterval(fn, ms, ...a); id.unref?.(); return id },
      clearInterval,
      console: { log: () => {}, warn: () => {}, error: () => {} },
    }, { filename: 'hooks/use-deckster-websocket-v2.ts' })

    const { useDecksterWebSocketV2, BUILD_CONTROL_CHECKING } = mod.exports
    const ui = loadAgentCardsUi(env)
    const toasts = []
    const markedControls = []
    const checkingHistory = []
    let resumeCheckPending = false
    const strictOn =
      env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' ||
      env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true'

    let api
    const renderHook = () => {
      cursor = 0
      api = useDecksterWebSocketV2({
        existingSessionId: SESSION_A,
        autoConnect,
        ...(strictOn ? {
          onBuildControlResumeCheckingChange: checking => {
            resumeCheckPending = checking
            checkingHistory.push(checking)
          },
          onBuildControlResumeDispatched: (buildId, requestId) => {
            markedControls.push({ mark: 'resume_requested', buildId, requestId })
          },
          onBuildControlResumeRefused: code => {
            if (usageMod.isStudioQuotaScreensOn()) return
            const kind = usageMod.refusalKind(code) ?? 'usage_unavailable'
            const copy = usageMod.refusalCopy(kind)
            toasts.push({ title: copy.title, description: copy.body, variant: 'destructive' })
          },
        } : {}),
      })
      return api
    }
    const flushEffects = async () => {
      for (let i = 0; i < 6; i++) {
        while (effects.length) effects.shift()()
        await new Promise(r => setTimeout(r, 10))
      }
      renderHook()
    }
    renderHook()
    await flushEffects()
    if (autoConnect && sockets.length > 0) {
      sockets[0].open()
      await flushEffects()
      sockets[0].deliver({
        message_id: 'cap-1',
        session_id: SESSION_A,
        timestamp: '2026-11-15T12:00:00Z',
        type: 'build_control_capability',
        payload: { control_token: 'ctrl-tok-agent' },
      })
      await flushEffects()
    }

    const pausedAgentState = {
      runId: 'agr_test_051',
      status: 'paused',
      estimate: null,
      capCredits: 600,
      usedCredits: 120,
      steps: [{ n: 1, label: 'Building slides', stepState: 'running' }],
      pending: null,
      failure: null,
      doneSlides: null,
    }

    // Execute the REAL onControl handler extracted from app/builder/page.tsx:8638!
    const compiledOnControl = transpile(`globalThis.runOnControl = ${realOnControlSrc};`, 'page-agent-oncontrol.ts')
    const makeOnControl = () => {
      const ctx = {
        studioStopCapabilityOn: env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true',
        stopAgentTerminal: false,
        agentRun: pausedAgentState,
        buildNarration: { buildId: 'build-agent-1', phase: 'paused', control: 'paused' },
        effectiveStopCanResume: true,
        get resumeCheckPending() { return resumeCheckPending },
        BUILD_CONTROL_CHECKING,
        sendBuildControl: (...a) => api.sendBuildControl(...a),
        markNarrationControl: (mark, buildId, requestId) => markedControls.push({ mark, buildId, requestId }),
        AGENT_WIRE_CONTROL_MARK: ui.AGENT_WIRE_CONTROL_MARK,
        AGENT_WIRE_COPY: ui.AGENT_WIRE_COPY,
        toast: t => toasts.push(t),
      }
      vm.runInNewContext(compiledOnControl, ctx)
      return ctx.runOnControl
    }

    const renderAgentCard = () => {
      const props = {
        state: pausedAgentState,
        ...(resumeCheckPending ? { resumeDisabled: true } : {}),
        onControl: makeOnControl(),
      }
      return ui.AgentRunCards(props)
    }

    const clearLogs = () => {
      fetchCalls.length = 0
      announcedCodes.length = 0
      toasts.length = 0
      markedControls.length = 0
      checkingHistory.length = 0
      for (const s of sockets) s.sent.length = 0
    }

    return {
      get api() { return api },
      get resumeCheckPending() { return resumeCheckPending },
      BUILD_CONTROL_CHECKING,
      sockets,
      fetchCalls,
      announcedCodes,
      toasts,
      markedControls,
      checkingHistory,
      renderAgentCard,
      findResumeButton: () => findResumeButton(renderAgentCard()),
      clearLogs,
    }
  }

  // 9a. Switch ON (both v1 AgentRunCard AND v2 ChatV2AgentRunCards):
  //     Click Agent card Resume -> checking marker returned, button LOCKED, ZERO error toast before refusal,
  //     rapid 2nd click ALSO produces 0 error toast & 0 duplicate precheck, allowed check resumes with 0 false errors & unlocks!
  for (const chatV2 of ['false', 'true']) {
    let resolvePrecheck
    const precheckDeferred = new Promise(r => { resolvePrecheck = r })
    const h = await mountAgentResumeHarness({
      env: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_AGENT_MODE: 'true',
        NEXT_PUBLIC_STUDIO_CHAT_V2: chatV2,
        NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'false',
        NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true',
      },
      precheckResponder: () => precheckDeferred,
      wsTokenResponder: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }),
      }),
    })
    assert.equal(h.BUILD_CONTROL_CHECKING, 'checking', `9a (chatV2=${chatV2}): exports distinct BUILD_CONTROL_CHECKING marker`)
    h.clearLogs()

    const btnBefore = h.findResumeButton()
    assert.ok(btnBefore, `9a (chatV2=${chatV2}): Agent card renders Resume button`)
    assert.equal(Boolean(btnBefore.props.disabled), false, `9a (chatV2=${chatV2}): Resume starts unlocked`)

    // Click Resume on the Agent card!
    btnBefore.props.onClick()
    assert.equal(h.resumeCheckPending, true, `9a (chatV2=${chatV2}): check enters pending state immediately`)
    assert.equal(h.toasts.length, 0, `9a (chatV2=${chatV2}): ZERO error toast while checking (no "Couldn't resume the build" flash!)`)
    assert.equal(h.announcedCodes.length, 0, `9a (chatV2=${chatV2}): zero refusal announced while checking`)
    assert.equal(h.markedControls.length, 0, `9a (chatV2=${chatV2}): does NOT mark resume_requested before auth_refreshed`)

    const btnWhileChecking = h.findResumeButton()
    assert.equal(btnWhileChecking.props.disabled, true, `9a (chatV2=${chatV2}): Agent card Resume button MUST stay locked (disabled=true) while checking`)

    // Direct 2nd call to sendBuildControl('resume') while checking also returns checking marker & zero toast!
    assert.equal(h.api.sendBuildControl('resume', 'build-agent-1'), 'checking', `9a (chatV2=${chatV2}): concurrent resume call returns checking marker`)
    assert.equal(h.toasts.length, 0, `9a (chatV2=${chatV2}): zero false error on concurrent click while checking`)
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 1, `9a (chatV2=${chatV2}): strictly 1 precheck in flight`)

    // Resolve precheck 200 -> still awaiting auth_refreshed -> STILL locked, STILL 0 error toasts!
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.resumeCheckPending, true, `9a (chatV2=${chatV2}): still locked while awaiting auth_refreshed`)
    assert.equal(h.findResumeButton().props.disabled, true, `9a (chatV2=${chatV2}): Resume button still locked while awaiting auth_refreshed`)
    assert.equal(h.toasts.length, 0, `9a (chatV2=${chatV2}): still ZERO error toasts before auth_refreshed`)
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'auth_refresh').length, 1)

    // Deliver auth_refreshed -> build resumes cleanly, lock clears, ZERO error toasts ever shown!
    const rid9a = h.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900, ...(rid9a ? { refresh_id: rid9a } : {}) } })
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 1, `9a (chatV2=${chatV2}): Resume dispatched after auth_refreshed`)
    assert.equal(h.markedControls.length, 1, `9a (chatV2=${chatV2}): resume_requested marked once after dispatch`)
    assert.equal(h.resumeCheckPending, false, `9a (chatV2=${chatV2}): checking lock clears after dispatch`)
    assert.equal(h.findResumeButton().props.disabled ?? false, false, `9a (chatV2=${chatV2}): button unlocks cleanly after settle`)
    assert.equal(h.toasts.length, 0, `9a (chatV2=${chatV2}): ZERO error messages across entire allowed Resume flow`)
  }

  // 9b. Quota refusal on Agent card Resume (precheck 402 wallet_capped & bq QUOTA_EXCEEDED):
  //     NO message before refusal, locked while checking, shows ONLY quota refusal (NEVER "Couldn't resume the build"), unlocks cleanly!
  {
    let resolvePrecheck
    const precheckDeferred = new Promise(r => { resolvePrecheck = r })
    const h = await mountAgentResumeHarness({
      env: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_AGENT_MODE: 'true',
        NEXT_PUBLIC_STUDIO_CHAT_V2: 'false',
        NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'false',
        NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true',
      },
      precheckResponder: () => precheckDeferred,
      wsTokenResponder: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }),
      }),
    })
    h.clearLogs()
    h.findResumeButton().props.onClick()
    // Before refusal settles: ZERO messages & button locked!
    assert.equal(h.toasts.length, 0, '9b: ZERO message before refusal settles')
    assert.equal(h.announcedCodes.length, 0, '9b: ZERO refusal event before precheck settles')
    assert.equal(h.findResumeButton().props.disabled, true, '9b: Resume button locked until refusal settles')

    // Refusal settles (402 wallet_capped):
    resolvePrecheck({ ok: false, status: 402, json: async () => ({ code: 'wallet_capped', ok: false, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '9b: 0 Resume calls on refusal')
    assert.deepEqual(h.announcedCodes, ['wallet_capped'], '9b: announces ONLY quota refusal')
    assert.equal(h.toasts.length, 1, '9b: shows ONLY the quota refusal toast (no false Director toast)')
    assert.equal(h.toasts.some(t => /Director did not take|Couldn't resume/i.test(`${t.title} ${t.description}`)), false, '9b: NEVER shows "Couldn\'t resume the build / Director did not take the request."')
    assert.equal(h.resumeCheckPending, false, '9b: checking lock clears after refusal')
    assert.equal(Boolean(h.findResumeButton().props.disabled), false, '9b: Resume button unlocks cleanly after refusal')
  }

  // 9c. Stop clicked while Agent card Resume check is in flight -> cancels check, unlocks button, 0 bogus toasts
  {
    const h = await mountAgentResumeHarness({
      env: {
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_AGENT_MODE: 'true',
        NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true',
        NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true',
      },
      precheckResponder: () => new Promise(() => {}),
      wsTokenResponder: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }),
      }),
    })
    h.clearLogs()
    h.findResumeButton().props.onClick()
    assert.equal(h.findResumeButton().props.disabled, true, '9c: locked while Resume checking')
    const stopId = h.api.sendBuildControl('stop', 'build-agent-1')
    assert.ok(stopId && stopId !== 'checking', '9c: Stop dispatches immediately while Resume checks')
    assert.equal(h.resumeCheckPending, false, '9c: Stop clears Resume checking lock immediately')
    assert.equal(Boolean(h.findResumeButton().props.disabled), false, '9c: Resume button unlocked after Stop cancellation')
    assert.equal(h.toasts.length, 0, '9c: 0 bogus toasts')
  }

  // 9d. CA2-2427 OFF parity: switches OFF -> Resume dispatches synchronously, never locks button, closed socket still shows controlNotSent
  {
    const hOff = await mountAgentResumeHarness({
      env: {
        ...UAT_RECORDED_FLAGS,
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_AGENT_MODE: 'true',
        NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'false',
        NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'false',
      },
      precheckResponder: async () => { throw new Error('must not call precheck when OFF') },
      wsTokenResponder: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }),
      }),
    })
    hOff.clearLogs()
    hOff.findResumeButton().props.onClick()
    assert.equal(hOff.resumeCheckPending, false, '9d OFF: never enters checking state')
    assert.equal(Boolean(hOff.findResumeButton().props.disabled), false, '9d OFF: Resume button never disabled')
    assert.equal(hOff.markedControls.length, 1, '9d OFF: marks resume_requested synchronously')
    assert.equal(hOff.toasts.length, 0, '9d OFF: zero error toast on open socket')
  }
}

// -----------------------------------------------------------------------------
// 10. REPAIR-GEMINI-C L44-50: Pending Resume draft paths (chatCleanSendDirections & useStudioFlowControl)
// -----------------------------------------------------------------------------
async function checkRepairGeminiCDraftPaths() {
  const nowSec = Math.floor(Date.now() / 1000)
  const makeSignedWsToken = () => {
    const payloadObj = { sub: USER_A, sid: SESSION_A, iat: nowSec, exp: nowSec + 900, kg_entitled: false, bq: { v: 1, ok: true, r: null, tier: 'starter', reset: null } }
    const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url')
    const sig = crypto.createHmac('sha256', WS_SECRET).update(payload).digest('base64url')
    return `${payload}.${sig}`
  }

  // Shared real WS hook + flowBus harness for testing BOTH chatCleanSendDirections (from real page.tsx) AND real hooks/use-studio-flow-control.ts
  async function mountDraftPathHarness({ env, precheckResponder }) {
    const wsSlots = []
    const wsEffects = []
    let wsCursor = 0
    const makeReactStub = (slots, effects) => {
      let c = 0
      return {
        reset() { c = 0 },
        api: {
          useState(init) {
            const i = c++
            if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init }
            return [slots[i].value, v => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v }]
          },
          useRef(init) {
            const i = c++
            return (slots[i] ||= { current: init })
          },
          useCallback: fn => fn,
          useMemo: fn => fn(),
          useEffect(fn, deps) {
            const i = c++
            const prev = slots[i]
            if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
              slots[i] = { deps }
              effects.push(fn)
            }
          },
          useLayoutEffect(fn, deps) {
            const i = c++
            const prev = slots[i]
            if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) {
              slots[i] = { deps }
              effects.push(fn)
            }
          },
          createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
        },
      }
    }
    const wsReact = makeReactStub(wsSlots, wsEffects)
    const sockets = []
    class MockWebSocket {
      static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3
      constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null; sockets.push(this) }
      send(raw) { if (this.readyState !== 1) throw new Error('socket not open'); this.sent.push(JSON.parse(raw)) }
      open() { this.readyState = 1; this.onopen?.({}) }
      deliver(obj) { this.onmessage?.({ data: JSON.stringify(obj) }) }
      close(code = 1000, reason = '') { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code, reason, wasClean: code === 1000 }) }
    }
    const fetchCalls = []
    const announcedCodes = []
    const listeners = new Map()
    const customWindow = {
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
      dispatchEvent(ev) { if (ev?.type === 'studio-quota-refusal') announcedCodes.push(ev.detail?.code); for (const fn of listeners.get(ev?.type) ?? []) fn(ev); return true },
      navigator: { onLine: true },
    }
    class CustomEventImpl { constructor(type, init = {}) { this.type = type; this.detail = init.detail } }
    const mockFetch = async (url, init = {}) => {
      const s = String(url)
      fetchCalls.push({ url: s, init })
      if (s.startsWith('/api/wallet/precheck')) return precheckResponder(s, init)
      if (s.startsWith('/api/director/ws-token')) return { ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }) }
      if (s.includes('/api/v1/build-control')) return { ok: true, status: 200, json: async () => ({ status: 'accepted' }) }
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }

    const wShared = createWorld({ env, globals: { window: customWindow, CustomEvent: CustomEventImpl } })
    const usageMod = wShared.load('lib/studio-billing-usage')
    const flowLibMod = wShared.load('lib/studio-flow-control')
    const chatCleanLibMod = wShared.load('lib/studio-chat-clean')
    const buildControlHelpersMod = wShared.load('lib/build-control-helpers')
    const reconnectPolicyMod = wShared.load('lib/director-reconnect-policy')
    const layoutPolicyMod = wShared.load('lib/layout-viewer-url-policy')

    const noopProxy = new Proxy({}, { get(_t, prop) { if (prop === '__esModule') return true; if (typeof prop === 'string' && prop.endsWith('ENABLED')) return false; return () => false } })
    class ServiceUrlConfigError extends Error {}
    const wsMod = { exports: {} }
    vm.runInNewContext(transpile(readHead('hooks/use-deckster-websocket-v2.ts'), 'hooks/use-deckster-websocket-v2.ts'), {
      module: wsMod, exports: wsMod.exports, process: { env: { ...env } }, fetch: mockFetch, WebSocket: MockWebSocket,
      window: customWindow, CustomEvent: CustomEventImpl, navigator: { onLine: true }, AbortController, URL, URLSearchParams,
      Buffer, atob: b64 => Buffer.from(b64, 'base64').toString('binary'), TextDecoder,
      crypto: { randomUUID: () => `req-draft-${Math.random().toString(36).slice(2, 10)}` },
      setTimeout: (fn, ms, ...a) => { const id = setTimeout(fn, ms, ...a); id.unref?.(); return id }, clearTimeout,
      setInterval: (fn, ms, ...a) => { const id = setInterval(fn, ms, ...a); id.unref?.(); return id }, clearInterval,
      console: { log: () => {}, warn: () => {}, error: () => {} },
      require: spec => {
        if (spec === 'react') return wsReact.api
        if (spec === '@/lib/studio-billing-usage') return usageMod
        if (spec === '@/lib/studio-flow-control') return flowLibMod
        if (spec === '@/lib/build-control-helpers') return buildControlHelpersMod
        if (spec === '@/lib/director-reconnect-policy') return reconnectPolicyMod
        if (spec === '@/lib/layout-viewer-url-policy') return layoutPolicyMod
        if (spec === '@/lib/layout-service-client') return { LAYOUT_VIEWER_URL_POLICY: layoutPolicyMod.createLayoutViewerUrlPolicy('https://layout.test') }
        if (spec === '@/lib/service-url') return { requireServiceUrl: () => 'wss://director.test/ws', ServiceUrlConfigError }
        if (spec === './use-auth') return { useAuth: () => ({ user: { id: USER_A, email: 'a@example.test' }, isLoading: false }) }
        if (spec === './use-session-cache') return { useSessionCache: () => ({ getCachedState: () => null, isCacheValid: () => false, setCachedState: () => {}, clearCache: () => {} }) }
        if (spec === '@/lib/debug-log') return { debugLog: () => {} }
        if (spec === '@/lib/mdc-flags') return { CHAT_DIRECTIVES: false, CHAT_MENTIONS: false }
        if (spec === '@/lib/mdc-mentions') return { parseSlideMentions: () => [] }
        if (spec === '@/lib/composer-theme-policy') return { composerThemeFromSync: () => null, composerThemeSyncBlocked: () => false, readComposerAdoption: () => null }
        if (spec === '@/lib/studio-chat-parity') return { CHAT_PARITY_CAPS: {}, CHAT_PARITY_NOTES_FIELDS_EVENT: 'x', STUDIO_CHAT_PARITY_ANY_ENABLED: false, addChatParityCaps: x => x, chatParityBus: {}, chatParityNotesFields: () => ({}), chatParityRequestId: () => null, chatParityResultFrame: x => x, isChatParityRequestFrame: () => false }
        if (spec === '@/lib/studio-voice-call-ui') return { STUDIO_VOICE_CALL_UI_ENABLED: false, addVoiceCallFields: x => x, isVoiceCallFrameType: () => false, voiceCallBus: {} }
        if (spec === '@/lib/studio-bulk-edit-store') return { bulkEditUndoContext: () => null, routeStudioBulkEditUndoFrame: () => false }
        if (spec === '@/lib/studio-companion') return { studioCompanionOn: () => false, studioCompanionStore: { get: () => null, set: () => {} } }
        if (spec === '@/lib/studio-chat-v2') return { studioChatV2On: () => false }
        if (spec === '@/lib/studio-chat-v2-trail') return { studioChatV2Trail: { record: () => {}, read: () => null } }
        if (spec === '@/lib/director-layout-url-ingress') return { guardDirectorLayoutUrlMessage: m => ({ message: m, ingress: { status: 'allowed' } }) }
        if (spec === '@/lib/director-sync-recovery') return { applyFinalSyncRecovery: s => s }
        if (spec === '@/lib/director-chat-history') return { mergeDirectorChatHistory: (_a, b) => b, historyReplayClientTimestamp: () => '', isPairedAssistantReplay: () => false }
        if (spec === '@/lib/director-history-presentation') return { projectVerifiedOutlineReplay: x => x }
        if (spec === '@/lib/studio-voice-transcript-provenance') return { createStudioVoiceTranscriptProvenance: () => ({}), admitStudioVoiceTranscriptFrame: () => ({ accept: false }), completeStudioVoiceTranscriptRestore: () => ({}) }
        if (spec === '@/lib/slide-compose-async') return { buildSlideComposeProgressStatus: () => null, markSlideStateFrameProcessed: () => true, normalizeSlideComposeSocketFrame: x => x }
        if (spec === '@/lib/studio-one-live-tab') return { STUDIO_ONE_LIVE_TAB_ENABLED: false, isDirectorSupersededClose: () => false }
        if (spec === '@/lib/studio-agent-mode') return { STUDIO_AGENT_MODE_ENABLED: false, agentAnswerFrame: x => x, agentAnswerSendable: () => false, isAgentFrameType: () => false }
        if (spec === '@/lib/studio-thinking-levels') return { STUDIO_THINKING_LEVELS_ENABLED: false }
        if (spec === '@/lib/studio-research-switch') return { STUDIO_RESEARCH_SWITCH_ENABLED: false, researchOnWire: () => false }
        if (spec === '@/lib/studio-knowledge-search') return { STUDIO_KNOWLEDGE_SEARCH_ON: false, knowledgeMessageFields: () => ({}), knowledgeSearchFrame: () => null, knowledgeSearchSession: () => null }
        if (spec === '@/lib/connectors-gdrive-session-links') return { linkedItemIdsField: () => ({}) }
        if (spec === '@/lib/studio-app-text') return { STUDIO_APP_TEXT_MARK_ENABLED: false, addAppTextField: x => x }
        if (spec === '@/lib/studio-job-ledger') return { STUDIO_JOB_LEDGER_ENABLED: false, JOB_UPDATE_TYPE: 'job_update', jobLedgerRow: () => null, jobLedgerRows: () => [] }
        if (spec === '@/lib/studio-template-match') return { STUDIO_TEMPLATE_MATCH_ENABLED: false, isTemplateMatchMessage: () => false }
        if (spec === '@/lib/studio-template-match-wire') return { addTemplateMatchCap: x => x, templateMatchBaseCaps: () => ({}) }
        if (spec === '@/hooks/use-studio-template-match') return { templateMatchFrameReceived: () => {}, templateMatchSocketOpened: () => {} }
        if (spec === '@/lib/studio-chat-caps') return { STUDIO_CHAT_CAPS_META_ENABLED: false, chatCapsSyncReceived: () => {} }
        if (spec === '@/lib/studio-voice-interactive') return { STUDIO_VOICE_INTERACTIVE_ENABLED: false }
        if (spec === '@/lib/chat-element-refine-wire') return { CHAT_ELEMENT_REFINE_ENABLED: false, ELEMENT_REFINE_DIRECTIVE_TYPE: 'x', addChatElementRefineFields: x => x, elementRefineDirectiveId: () => null }
        if (spec === '@/lib/chat-element-edit-wire') return { CHAT_ELEMENT_EDIT_ENABLED: false, addChatElementEditCaps: x => x, elementEditResultFrame: x => x, routeElementEditFrame: () => false, routeNotesUpdatedFrame: () => false }
        if (spec === '@/lib/chat-theme-export-wire') return { CHAT_THEME_EXPORT_CAPS: {}, chatThemeExportDirectiveKind: () => null, themeExportDirectiveId: () => null }
        if (spec === '@/lib/studio-bulk-edit-wire') return { STUDIO_BULK_EDIT_UNDO_ENABLED: false, STUDIO_CHAT_UNDO_ENABLED: false, BULK_EDIT_UNDO_CLIENT_CAPS: {}, addBulkEditUndoCaps: x => x, normaliseDeckRestored: x => x }
        if (spec === '@/lib/studio-chat-commands-wire') return { STUDIO_CHAT_COMMANDS_ENABLED: false, addChatCommandsFields: x => x, chatCommandsSent: () => {} }
        return noopProxy
      },
    }, { filename: 'hooks/use-deckster-websocket-v2.ts' })

    const flowSlots = []
    const flowEffects = []
    const flowReact = makeReactStub(flowSlots, flowEffects)
    const flowMod = { exports: {} }
    vm.runInNewContext(transpile(readHead('hooks/use-studio-flow-control.ts'), 'hooks/use-studio-flow-control.ts'), {
      module: flowMod, exports: flowMod.exports, process: { env: { ...env } },
      setTimeout: (fn, ms, ...a) => { const id = setTimeout(fn, ms, ...a); id.unref?.(); return id }, clearTimeout,
      console: { log: () => {}, warn: () => {}, error: () => {} },
      require: spec => {
        if (spec === 'react') return flowReact.api
        if (spec === '@/lib/studio-flow-control') return flowLibMod
        if (spec === '@/components/build-narration/flow-amend-bar') return { FlowAmendBar: () => null }
        throw new Error(`unexpected flow import ${spec}`)
      },
    }, { filename: 'hooks/use-studio-flow-control.ts' })

    const { useDecksterWebSocketV2 } = wsMod.exports
    const { useStudioFlowControl } = flowMod.exports

    const toasts = []
    const markedControls = []
    const addedDirections = []
    let resumeCheckPending = false
    let pendingMeta = null
    let inputMessage = ''
    const setInputMessage = next => { inputMessage = typeof next === 'function' ? next(inputMessage) : next }
    const pendingChatCleanRef = { current: null }
    let latestFlow = null
    let wsApi = null

    const strictOrReceipts = env.NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED === 'true' || env.NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED === 'true'
    const renderAll = () => {
      wsReact.reset()
      wsApi = useDecksterWebSocketV2({
        existingSessionId: SESSION_A,
        autoConnect: true,
        ...(strictOrReceipts ? {
          onBuildControlResumeCheckingChange: (checking, meta) => {
            resumeCheckPending = checking
            pendingMeta = checking ? (meta ?? null) : null
            if (!checking) {
              pendingChatCleanRef.current = null
            }
          },
          onBuildControlResumeDispatched: (buildId, requestId) => {
            markedControls.push({ mark: 'resume_requested', buildId, requestId })
            const pendingCC = pendingChatCleanRef.current
            if (pendingCC && pendingCC.requestId === requestId && pendingCC.sessionId === SESSION_A && pendingCC.buildId === (buildId ?? null)) {
              pendingChatCleanRef.current = null
              addedDirections.push(pendingCC.instructions)
              setInputMessage(cur => (cur === pendingCC.capturedDraft ? '' : cur))
            }
            latestFlow?.onResumeDispatched?.(buildId, requestId)
          },
          onBuildControlResumeRefused: code => {
            pendingChatCleanRef.current = null
            latestFlow?.clearPendingResume?.()
            if (usageMod.isStudioQuotaScreensOn()) return
            const kind = usageMod.refusalKind(code) ?? 'usage_unavailable'
            const copy = usageMod.refusalCopy(kind)
            toasts.push({ title: copy.title, description: copy.body, variant: 'destructive' })
          },
        } : {}),
      })
      flowReact.reset()
      latestFlow = useStudioFlowControl({
        studioShell: true,
        overlay: false,
        revealStage: () => {},
        displayedPresentationId: 'pres-1',
        buildPresentationId: 'pres-1',
        goToSlide: async () => {},
        viewerSafety: { presentationId: 'pres-1', ready: true, busy: false, error: false },
        narrationEnabled: true,
        narration: { active: true, buildId: 'build-draft-1', control: 'paused', phase: 'paused' },
        draft: inputMessage,
        setDraft: setInputMessage,
        sendBuildControl: (...a) => wsApi.sendBuildControl(...a),
        markControl: (control, buildId, requestId) => markedControls.push({ mark: control, buildId, requestId }),
        sendDraft: () => {},
        awaitingReply: false,
        stopAwaiting: () => {},
        sessionKey: SESSION_A,
        onStopFailed: () => toasts.push({ title: "Couldn't stop the build" }),
        resumeChecking: resumeCheckPending,
        getPendingResume: () => pendingMeta,
      })
    }

    const flushEffects = async () => {
      for (let i = 0; i < 6; i++) {
        while (wsEffects.length) wsEffects.shift()()
        while (flowEffects.length) flowEffects.shift()()
        await new Promise(r => setTimeout(r, 10))
      }
      renderAll()
    }
    renderAll()
    await flushEffects()
    sockets[0].open()
    await flushEffects()
    sockets[0].deliver({ message_id: 'cap-1', session_id: SESSION_A, timestamp: '2026-11-15T12:00:00Z', type: 'build_control_capability', payload: { control_token: 'ctrl-tok-draft' } })
    await flushEffects()

    // Extract REAL chatCleanSendDirections from app/builder/page.tsx!
    const pageSrc = readHead('app/builder/page.tsx')
    const ccLine = pageSrc.split('\n').find(l => l.includes('const chatCleanSendDirections = () =>'))
    assert.ok(ccLine, '10: found real chatCleanSendDirections in app/builder/page.tsx')
    const runChatCleanSendDirections = () => {
      const ctx = {
        studioStopCapabilityOn: env.NEXT_PUBLIC_STUDIO_STOP_CAPABILITY === 'true',
        get inputMessage() { return inputMessage },
        setInputMessage,
        chatCleanInstructions: chatCleanLibMod.chatCleanInstructions,
        chatCleanComposer: { sendMode: 'instructions' },
        flowBus: flowLibMod.flowBus,
        sendBuildControl: (...a) => wsApi.sendBuildControl(...a),
        buildNarration: { buildId: 'build-draft-1', phase: 'paused', control: 'paused' },
        currentSessionId: SESSION_A,
        wsSessionId: SESSION_A,
        get resumeCheckPending() { return resumeCheckPending },
        pendingResumeMetaRef: { get current() { return pendingMeta }, set current(v) { pendingMeta = v } },
        pendingResumeDraftRef: pendingChatCleanRef,
        markNarrationControl: (mark, buildId, requestId) => markedControls.push({ mark, buildId, requestId }),
        chatCleanNotes: { addDirections: text => addedDirections.push(text) },
        toast: t => toasts.push(t),
      }
      vm.runInNewContext(transpile(`${ccLine}\nchatCleanSendDirections();`, 'cc-send.ts'), ctx)
      renderAll()
    }

    const deliverMatchingAuthRefreshed = () => {
      const lastRefresh = [...sockets[0].sent].reverse().find(f => f.type === 'auth_refresh')
      assert.ok(lastRefresh, '10: auth_refresh sent')
      sockets[0].deliver({
        type: 'auth_refreshed',
        payload: {
          expires_at: nowSec + 900,
          ...(lastRefresh.payload?.refresh_id ? { refresh_id: lastRefresh.payload.refresh_id } : {}),
        },
      })
    }

    const clearLogs = () => {
      fetchCalls.length = 0; announcedCodes.length = 0; toasts.length = 0; markedControls.length = 0; addedDirections.length = 0
      for (const s of sockets) s.sent.length = 0
    }
    return {
      get wsApi() { return wsApi },
      get flow() { renderAll(); return latestFlow },
      get inputMessage() { return inputMessage },
      setDraft: v => { inputMessage = v; renderAll() },
      get resumeCheckPending() { return resumeCheckPending },
      get pendingMeta() { return pendingMeta },
      runChatCleanSendDirections,
      deliverMatchingAuthRefreshed,
      flowBus: flowLibMod.flowBus,
      sockets, fetchCalls, announcedCodes, toasts, markedControls, addedDirections, clearLogs, renderAll, flushEffects,
    }
  }

  const RECORDED_DRAFT_ENV = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_BUILD_NARRATION: 'true',
    NEXT_PUBLIC_BUILD_CONTROL: 'true',
    NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true',
    NEXT_PUBLIC_STUDIO_FLOW_AMEND: 'true',
    NEXT_PUBLIC_STUDIO_FLOW_AMEND_INSTRUCTIONS: 'true',
    NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'false',
    NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'false',
  }

  // 10a. chatCleanSendDirections: delayed reply + duplicate click + edit-during-wait -> 1 dispatch with OLD text, 0 failure toast, NEW text preserved!
  {
    let resolvePrecheck
    const h = await mountDraftPathHarness({
      env: RECORDED_DRAFT_ENV,
      precheckResponder: () => new Promise(r => { resolvePrecheck = r }),
    })
    h.clearLogs()
    h.setDraft('Use sharper charts')
    h.runChatCleanSendDirections()
    assert.equal(h.resumeCheckPending, true, '10a: enters pending checking state')
    assert.ok(h.pendingMeta?.requestId, '10a: retains pending requestId in memory')
    assert.equal(h.toasts.length, 0, '10a: ZERO failure toast while pending')
    assert.equal(h.markedControls.length, 0, '10a: does NOT mark resume_requested while pending')
    assert.equal(h.addedDirections.length, 0, '10a: does NOT add directions while pending')
    assert.equal(h.inputMessage, 'Use sharper charts', '10a: draft remains editable while pending')

    // Duplicate click while pending -> blocked, 0 duplicate prechecks, 0 failure toast!
    h.runChatCleanSendDirections()
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 1, '10a: duplicate click blocked')
    assert.equal(h.toasts.length, 0, '10a: duplicate click shows zero failure toast')

    // Edit the draft while pending AND click a second time during checking -> MUST NOT overwrite original captured text!
    h.setDraft('Actually keep bullet list')
    h.runChatCleanSendDirections()
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 1, '10a: second click after edit still blocked')
    assert.equal(h.toasts.length, 0, '10a: second click after edit shows zero failure toast')
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    h.deliverMatchingAuthRefreshed()
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()

    const httpCalls = h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control'))
    assert.equal(httpCalls.length, 1, '10a: strictly 1 Resume dispatch')
    assert.equal(JSON.parse(httpCalls[0].init.body).instructions, 'Use sharper charts', '10a: dispatched with OLD captured text')
    assert.equal(h.markedControls.length, 1, '10a: resume_requested marked once via onBuildControlResumeDispatched')
    assert.deepEqual(h.addedDirections, ['Use sharper charts'], '10a: Chat clean recorded captured directions once')
    assert.equal(h.inputMessage, 'Actually keep bullet list', '10a: edited NEW draft preserved!')
    assert.equal(h.toasts.length, 0, '10a: zero failure toasts')

    // 10b. Repeat WITHOUT editing -> clears input on dispatch!
    h.clearLogs()
    h.setDraft('Make slide 2 concise')
    h.runChatCleanSendDirections()
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    h.deliverMatchingAuthRefreshed()
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    assert.deepEqual(h.addedDirections, ['Make slide 2 concise'], '10b: unedited directions recorded once')
    assert.equal(h.inputMessage, '', '10b: unedited draft cleared on dispatch')

    // 10c. Refusal -> discards pending, keeps draft, shows refusal!
    h.clearLogs()
    h.setDraft('Keep on refusal')
    h.runChatCleanSendDirections()
    resolvePrecheck({ ok: false, status: 402, json: async () => ({ ok: false, checked: true, code: 'wallet_capped' }) })
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, '10c: 0 dispatches on refusal')
    assert.equal(h.addedDirections.length, 0, '10c: 0 directions recorded on refusal')
    assert.equal(h.inputMessage, 'Keep on refusal', '10c: draft kept on refusal')
    assert.equal(h.resumeCheckPending, false, '10c: pending cleared on refusal')

    // 10d. Stop while pending -> Stop dispatches immediately, discards pending, keeps draft, zero refusal toast!
    h.clearLogs()
    h.setDraft('Keep on Stop')
    h.runChatCleanSendDirections()
    const stopId = h.wsApi.sendBuildControl('stop', 'build-draft-1')
    assert.ok(stopId && stopId !== 'checking', '10d: Stop dispatches immediately while Resume pending')
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control') && JSON.parse(c.init.body).action === 'resume').length, 0, '10d: cancelled Resume never dispatches')
    assert.equal(h.inputMessage, 'Keep on Stop', '10d: draft kept after Stop')
    assert.equal(h.toasts.length, 0, '10d: zero refusal toast on Stop')
  }

  // 10e. useStudioFlowControl: delayed reply + duplicate click + edit-during-wait, unedited clear + resumedWithRef restore, refusal, Stop!
  {
    let resolvePrecheck
    const h = await mountDraftPathHarness({
      env: RECORDED_DRAFT_ENV,
      precheckResponder: () => new Promise(r => { resolvePrecheck = r }),
    })
    h.clearLogs()
    h.setDraft('Focus slide 3 on revenue')
    h.flow.resume()
    assert.equal(h.resumeCheckPending, true, '10e Flow: enters pending checking state')
    assert.equal(h.markedControls.length, 0, '10e Flow: does NOT mark resume_requested while pending')
    assert.equal(h.inputMessage, 'Focus slide 3 on revenue', '10e Flow: draft stays editable while pending')
    // Duplicate click while pending -> blocked!
    h.flow.resume()
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 1, '10e Flow: duplicate click blocked')
    // Edit draft during wait AND click Resume a second time -> MUST NOT replace original captured text!
    h.setDraft('Add Q4 appendix')
    h.flow.resume()
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 1, '10e Flow: second click after edit blocked')
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    h.deliverMatchingAuthRefreshed()
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    const httpCalls = h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control'))
    assert.equal(httpCalls.length, 1, '10e Flow: strictly 1 Resume dispatch')
    assert.equal(JSON.parse(httpCalls[0].init.body).instructions, 'Focus slide 3 on revenue', '10e Flow: dispatches OLD captured draft')
    assert.equal(h.markedControls.length, 1, '10e Flow: marks resume_requested once')
    assert.equal(h.inputMessage, 'Add Q4 appendix', '10e Flow: edited NEW draft preserved!')

    // Unedited Flow resume -> clears input AND populates resumedWithRef (proved by applied_to: [] putting text back!)
    h.clearLogs()
    h.setDraft('Tighten headline')
    h.flow.resume()
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    h.deliverMatchingAuthRefreshed()
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    assert.equal(h.inputMessage, '', '10e Flow unedited: clears draft on dispatch')
    h.flowBus.phase?.({ phase: 'building', applied_to: [] })
    h.renderAll()
    await h.flushEffects()
    h.renderAll()
    assert.equal(h.inputMessage, 'Tighten headline', '10e Flow unedited: resumedWithRef remembered sent text and restored on applied_to: []')

    // Refusal + Stop keep draft
    h.clearLogs()
    h.setDraft('Keep flow draft')
    h.flow.resume()
    resolvePrecheck({ ok: false, status: 402, json: async () => ({ ok: false, checked: true, code: 'wallet_capped' }) })
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    assert.equal(h.inputMessage, 'Keep flow draft', '10e Flow refusal: keeps draft')

    h.clearLogs()
    h.setDraft('Keep flow Stop')
    h.flow.resume()
    const stopId = h.wsApi.sendBuildControl('stop', 'build-draft-1')
    assert.ok(stopId && stopId !== 'checking', '10e Flow Stop: Stop dispatches immediately')
    resolvePrecheck({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setTimeout(r, 30))
    h.renderAll()
    assert.equal(h.inputMessage, 'Keep flow Stop', '10e Flow Stop: keeps draft')
  }

  // 10f. 057 ON prohibition preserved + both quota switches OFF keeps synchronous requestId path!
  {
    const h057 = await mountDraftPathHarness({
      env: { ...RECORDED_DRAFT_ENV, NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true' },
      precheckResponder: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }),
    })
    h057.clearLogs()
    h057.setDraft('Must not send with 057 ON')
    h057.runChatCleanSendDirections()
    assert.equal(h057.fetchCalls.length, 0, '10f: 057 ON still forbids chatCleanSendDirections')

    const hOff = await mountDraftPathHarness({
      env: { ...RECORDED_DRAFT_ENV, NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'false', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'false' },
      precheckResponder: async () => { throw new Error('must not precheck when both OFF') },
    })
    hOff.clearLogs()
    hOff.setDraft('Sync directions')
    hOff.runChatCleanSendDirections()
    assert.equal(hOff.markedControls.length, 1, '10f OFF: chatCleanSendDirections stays synchronous')
    assert.deepEqual(hOff.addedDirections, ['Sync directions'])
    assert.equal(hOff.inputMessage, '')
    hOff.clearLogs()
    hOff.setDraft('Sync flow')
    hOff.flow.resume()
    assert.equal(hOff.markedControls.length, 1, '10f OFF: flow.resume stays synchronous')
    assert.equal(hOff.inputMessage, '')
  }
}

// -----------------------------------------------------------------------------
// 11. REPAIR-GEMINI-C L61-68: refresh_id correlation & abortable strict walletPrecheckAllows
// -----------------------------------------------------------------------------
async function checkRepairGeminiCRefreshIdAndAbortablePrecheck() {
  const nowSec = Math.floor(Date.now() / 1000)
  const makeSignedWsToken = () => {
    const payloadObj = { sub: USER_A, sid: SESSION_A, iat: nowSec, exp: nowSec + 900, kg_entitled: false, bq: { v: 1, ok: true, r: null, tier: 'starter', reset: null } }
    const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url')
    const sig = crypto.createHmac('sha256', WS_SECRET).update(payload).digest('base64url')
    return `${payload}.${sig}`
  }

  // Helper with controllable fake timers so >3s timeout tests run deterministically in <50ms!
  async function mountTimedWsHook({
    env,
    precheckResponder,
    httpBuildControlResponder = async () => ({ ok: true, status: 200, json: async () => ({ status: 'accepted' }) }),
    disableHttpBuildControlEndpoint = false,
  }) {
    const slots = []
    const effects = []
    let cursor = 0
    const reactStub = {
      useState(init) { const i = cursor++; if (!(i in slots)) slots[i] = { value: typeof init === 'function' ? init() : init }; return [slots[i].value, v => { slots[i].value = typeof v === 'function' ? v(slots[i].value) : v }] },
      useRef(init) { const i = cursor++; return (slots[i] ||= { current: init }) },
      useCallback: fn => fn,
      useMemo: fn => fn(),
      useEffect(fn, deps) { const i = cursor++; const prev = slots[i]; if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) { slots[i] = { deps }; effects.push(fn) } },
      useLayoutEffect(fn, deps) { const i = cursor++; const prev = slots[i]; if (!prev || !deps || deps.some((x, idx) => !Object.is(x, prev.deps?.[idx]))) { slots[i] = { deps }; effects.push(fn) } },
    }
    const timers = new Map()
    let nextTimerId = 1
    let virtualNow = 0
    const fakeSetTimeout = (fn, ms = 0, ...args) => {
      const id = nextTimerId++
      timers.set(id, { fn, args, due: virtualNow + Number(ms || 0), ms: Number(ms || 0) })
      return id
    }
    const fakeClearTimeout = id => { timers.delete(id) }
    const advanceTimers = async ms => {
      virtualNow += ms
      let fired = true
      while (fired) {
        fired = false
        for (const [id, t] of Array.from(timers.entries())) {
          if (t.due <= virtualNow) {
            timers.delete(id)
            t.fn(...t.args)
            fired = true
          }
        }
        await new Promise(r => setImmediate(r))
      }
    }

    const sockets = []
    class MockWebSocket {
      static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3
      constructor(url) { this.url = url; this.readyState = 0; this.sent = []; this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null; sockets.push(this) }
      send(raw) { if (this.readyState !== 1) throw new Error('socket not open'); this.sent.push(JSON.parse(raw)) }
      open() { this.readyState = 1; this.onopen?.({}) }
      deliver(obj) { this.onmessage?.({ data: JSON.stringify(obj) }) }
      close(code = 1000, reason = '') { if (this.readyState === 3) return; this.readyState = 3; this.onclose?.({ code, reason, wasClean: code === 1000 }) }
    }

    const fetchCalls = []
    const announcedCodes = []
    const refusedCallbacks = []
    const dispatched = []
    const checkingEvents = []
    let checkingState = false
    const listeners = new Map()
    const customWindow = {
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn) },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn) },
      dispatchEvent(ev) { if (ev?.type === 'studio-quota-refusal') announcedCodes.push(ev.detail?.code); for (const fn of listeners.get(ev?.type) ?? []) fn(ev); return true },
      navigator: { onLine: true },
    }
    class CustomEventImpl { constructor(type, init = {}) { this.type = type; this.detail = init.detail } }
    const mockFetch = async (url, init = {}) => {
      const s = String(url)
      fetchCalls.push({ url: s, init })
      if (s.startsWith('/api/wallet/precheck')) return precheckResponder(s, init)
      if (s.startsWith('/api/director/ws-token')) return { ok: true, status: 200, json: async () => ({ auth_enabled: true, auth_token: makeSignedWsToken(), bq_claim: true, expires_in: 900 }) }
      if (s.includes('/api/v1/build-control')) return httpBuildControlResponder(s, init)
      return { ok: true, status: 200, json: async () => ({ ok: true }) }
    }

    const wUsage = createWorld({ env, globals: { window: customWindow, CustomEvent: CustomEventImpl } })
    const usageMod = wUsage.load('lib/studio-billing-usage')
    const buildControlHelpersMod = wUsage.load('lib/build-control-helpers')
    const reconnectPolicyMod = wUsage.load('lib/director-reconnect-policy')
    const layoutPolicyMod = wUsage.load('lib/layout-viewer-url-policy')
    const noopProxy = new Proxy({}, { get(_t, prop) { if (prop === '__esModule') return true; if (typeof prop === 'string' && prop.endsWith('ENABLED')) return false; return () => false } })
    class ServiceUrlConfigError extends Error {}
    let reqSeq = 0
    const mod = { exports: {} }
    vm.runInNewContext(transpile(readHead('hooks/use-deckster-websocket-v2.ts'), 'hooks/use-deckster-websocket-v2.ts'), {
      module: mod, exports: mod.exports, process: { env: { ...env } }, fetch: mockFetch, WebSocket: MockWebSocket,
      window: customWindow, CustomEvent: CustomEventImpl, navigator: { onLine: true }, AbortController, URL, URLSearchParams,
      Buffer, atob: b64 => Buffer.from(b64, 'base64').toString('binary'), TextDecoder,
      crypto: { randomUUID: () => `req-corr-${++reqSeq}` },
      setTimeout: fakeSetTimeout, clearTimeout: fakeClearTimeout,
      setInterval: () => 99999, clearInterval: () => {},
      console: { log: () => {}, warn: () => {}, error: () => {} },
      require: spec => {
        if (spec === 'react') return reactStub
        if (spec === '@/lib/studio-billing-usage') return usageMod
        if (spec === '@/lib/build-control-helpers') return disableHttpBuildControlEndpoint ? { ...buildControlHelpersMod, buildControlEndpointFromWsUrl: () => null } : buildControlHelpersMod
        if (spec === '@/lib/director-reconnect-policy') return reconnectPolicyMod
        if (spec === '@/lib/layout-viewer-url-policy') return layoutPolicyMod
        if (spec === '@/lib/layout-service-client') return { LAYOUT_VIEWER_URL_POLICY: layoutPolicyMod.createLayoutViewerUrlPolicy('https://layout.test') }
        if (spec === '@/lib/service-url') return { requireServiceUrl: () => 'wss://director.test/ws', ServiceUrlConfigError }
        if (spec === './use-auth') return { useAuth: () => ({ user: { id: USER_A, email: 'a@example.test' }, isLoading: false }) }
        if (spec === './use-session-cache') return { useSessionCache: () => ({ getCachedState: () => null, isCacheValid: () => false, setCachedState: () => {}, clearCache: () => {} }) }
        if (spec === '@/lib/debug-log') return { debugLog: () => {} }
        if (spec === '@/lib/mdc-flags') return { CHAT_DIRECTIVES: false, CHAT_MENTIONS: false }
        if (spec === '@/lib/mdc-mentions') return { parseSlideMentions: () => [] }
        if (spec === '@/lib/composer-theme-policy') return { composerThemeFromSync: () => null, composerThemeSyncBlocked: () => false, readComposerAdoption: () => null }
        if (spec === '@/lib/studio-chat-parity') return { CHAT_PARITY_CAPS: {}, CHAT_PARITY_NOTES_FIELDS_EVENT: 'x', STUDIO_CHAT_PARITY_ANY_ENABLED: false, addChatParityCaps: x => x, chatParityBus: {}, chatParityNotesFields: () => ({}), chatParityRequestId: () => null, chatParityResultFrame: x => x, isChatParityRequestFrame: () => false }
        if (spec === '@/lib/studio-flow-control') return { STUDIO_FLOW_AMEND_ENABLED: false, STUDIO_FLOW_FOCUS_ENABLED: false, flowBus: {}, isFlowFocusFrameType: () => false, isFlowSettledPhase: () => false, takeFlowInstructions: () => undefined }
        if (spec === '@/lib/studio-voice-call-ui') return { STUDIO_VOICE_CALL_UI_ENABLED: false, addVoiceCallFields: x => x, isVoiceCallFrameType: () => false, voiceCallBus: {} }
        if (spec === '@/lib/studio-bulk-edit-store') return { bulkEditUndoContext: () => null, routeStudioBulkEditUndoFrame: () => false }
        if (spec === '@/lib/studio-companion') return { studioCompanionOn: () => false, studioCompanionStore: { get: () => null, set: () => {} } }
        if (spec === '@/lib/studio-chat-v2') return { studioChatV2On: () => false }
        if (spec === '@/lib/studio-chat-v2-trail') return { studioChatV2Trail: { record: () => {}, read: () => null } }
        if (spec === '@/lib/director-layout-url-ingress') return { guardDirectorLayoutUrlMessage: m => ({ message: m, ingress: { status: 'allowed' } }) }
        if (spec === '@/lib/director-sync-recovery') return { applyFinalSyncRecovery: s => s }
        if (spec === '@/lib/director-chat-history') return { mergeDirectorChatHistory: (_a, b) => b, historyReplayClientTimestamp: () => '', isPairedAssistantReplay: () => false }
        if (spec === '@/lib/director-history-presentation') return { projectVerifiedOutlineReplay: x => x }
        if (spec === '@/lib/studio-voice-transcript-provenance') return { createStudioVoiceTranscriptProvenance: () => ({}), admitStudioVoiceTranscriptFrame: () => ({ accept: false }), completeStudioVoiceTranscriptRestore: () => ({}) }
        if (spec === '@/lib/slide-compose-async') return { buildSlideComposeProgressStatus: () => null, markSlideStateFrameProcessed: () => true, normalizeSlideComposeSocketFrame: x => x }
        if (spec === '@/lib/studio-one-live-tab') return { STUDIO_ONE_LIVE_TAB_ENABLED: false, isDirectorSupersededClose: () => false }
        if (spec === '@/lib/studio-agent-mode') return { STUDIO_AGENT_MODE_ENABLED: false, agentAnswerFrame: x => x, agentAnswerSendable: () => false, isAgentFrameType: () => false }
        if (spec === '@/lib/studio-thinking-levels') return { STUDIO_THINKING_LEVELS_ENABLED: false }
        if (spec === '@/lib/studio-research-switch') return { STUDIO_RESEARCH_SWITCH_ENABLED: false, researchOnWire: () => false }
        if (spec === '@/lib/studio-knowledge-search') return { STUDIO_KNOWLEDGE_SEARCH_ON: false, knowledgeMessageFields: () => ({}), knowledgeSearchFrame: () => null, knowledgeSearchSession: () => null }
        if (spec === '@/lib/connectors-gdrive-session-links') return { linkedItemIdsField: () => ({}) }
        if (spec === '@/lib/studio-app-text') return { STUDIO_APP_TEXT_MARK_ENABLED: false, addAppTextField: x => x }
        if (spec === '@/lib/studio-job-ledger') return { STUDIO_JOB_LEDGER_ENABLED: false, JOB_UPDATE_TYPE: 'job_update', jobLedgerRow: () => null, jobLedgerRows: () => [] }
        if (spec === '@/lib/studio-template-match') return { STUDIO_TEMPLATE_MATCH_ENABLED: false, isTemplateMatchMessage: () => false }
        if (spec === '@/lib/studio-template-match-wire') return { addTemplateMatchCap: x => x, templateMatchBaseCaps: () => ({}) }
        if (spec === '@/hooks/use-studio-template-match') return { templateMatchFrameReceived: () => {}, templateMatchSocketOpened: () => {} }
        if (spec === '@/lib/studio-chat-caps') return { STUDIO_CHAT_CAPS_META_ENABLED: false, chatCapsSyncReceived: () => {} }
        if (spec === '@/lib/studio-voice-interactive') return { STUDIO_VOICE_INTERACTIVE_ENABLED: false }
        if (spec === '@/lib/chat-element-refine-wire') return { CHAT_ELEMENT_REFINE_ENABLED: false, ELEMENT_REFINE_DIRECTIVE_TYPE: 'x', addChatElementRefineFields: x => x, elementRefineDirectiveId: () => null }
        if (spec === '@/lib/chat-element-edit-wire') return { CHAT_ELEMENT_EDIT_ENABLED: false, addChatElementEditCaps: x => x, elementEditResultFrame: x => x, routeElementEditFrame: () => false, routeNotesUpdatedFrame: () => false }
        if (spec === '@/lib/chat-theme-export-wire') return { CHAT_THEME_EXPORT_CAPS: {}, chatThemeExportDirectiveKind: () => null, themeExportDirectiveId: () => null }
        if (spec === '@/lib/studio-bulk-edit-wire') return { STUDIO_BULK_EDIT_UNDO_ENABLED: false, STUDIO_CHAT_UNDO_ENABLED: false, BULK_EDIT_UNDO_CLIENT_CAPS: {}, addBulkEditUndoCaps: x => x, normaliseDeckRestored: x => x }
        if (spec === '@/lib/studio-chat-commands-wire') return { STUDIO_CHAT_COMMANDS_ENABLED: false, addChatCommandsFields: x => x, chatCommandsSent: () => {} }
        return noopProxy
      },
    }, { filename: 'hooks/use-deckster-websocket-v2.ts' })

    const { useDecksterWebSocketV2 } = mod.exports
    let api
    const render = () => {
      cursor = 0
      api = useDecksterWebSocketV2({
        existingSessionId: SESSION_A,
        autoConnect: true,
        onBuildControlResumeCheckingChange: checking => { checkingState = checking; checkingEvents.push(checking) },
        onBuildControlResumeDispatched: (buildId, requestId) => dispatched.push({ buildId, requestId }),
        onBuildControlResumeRefused: code => refusedCallbacks.push(code),
      })
    }
    const flush = async () => {
      for (let i = 0; i < 6; i++) {
        while (effects.length) effects.shift()()
        await new Promise(r => setImmediate(r))
      }
      render()
    }
    render()
    await flush()
    sockets[0].open()
    await flush()
    sockets[0].deliver({ message_id: 'cap-1', session_id: SESSION_A, timestamp: '2026-11-15T12:00:00Z', type: 'build_control_capability', payload: { control_token: 'ctrl-tok-corr' } })
    sockets[0].deliver({ message_id: 'bp-1', session_id: SESSION_A, timestamp: '2026-11-15T12:00:01Z', type: 'build_phase', payload: { build_id: 'build-corr', phase: 'stopped', label: 'Stopped', canResume: true } })
    await flush()
    const clearLogs = () => { fetchCalls.length = 0; announcedCodes.length = 0; refusedCallbacks.length = 0; dispatched.length = 0; checkingEvents.length = 0; for (const s of sockets) s.sent.length = 0 }
    return { get api() { return api }, get checkingState() { return checkingState }, checkingEvents, sockets, fetchCalls, announcedCodes, refusedCallbacks, dispatched, listeners, advanceTimers, clearLogs, usageMod }
  }

  const ON_ENV = { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true' }

  // 11a. refresh_id correlation across ALL 3 transports (HTTP, direct WS, HTTP 500 -> WS fallback):
  //      Time out A -> retry B -> deliver A's success -> deliver B's failure -> 0 controls & still stopped!
  //      Repeat with untagged background success (identical expires_at) then B's success -> 1 dispatch!
  const transports = [
    ['HTTP', { disableHttpBuildControlEndpoint: false, httpBuildControlResponder: async () => ({ ok: true, status: 200, json: async () => ({ status: 'accepted' }) }) }],
    ['WS', { disableHttpBuildControlEndpoint: true }],
    ['HTTP-500-fallback', { disableHttpBuildControlEndpoint: false, httpBuildControlResponder: async () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }) }) }],
  ]
  for (const [label, opts] of transports) {
    const h = await mountTimedWsHook({
      env: ON_ENV,
      precheckResponder: async () => ({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) }),
      ...opts,
    })
    h.clearLogs()
    const identicalExp = nowSec + 900

    // Attempt A -> sends auth_refresh with refresh_id === requestIdA -> times out after 3000ms!
    assert.equal(h.api.sendBuildControl('resume', 'build-corr'), 'checking')
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    const refreshA = h.sockets[0].sent.find(f => f.type === 'auth_refresh')
    assert.ok(refreshA?.payload?.refresh_id, `11a (${label}): attempt A sends payload.refresh_id`)
    const refreshIdA = refreshA.payload.refresh_id
    await h.advanceTimers(3100)
    assert.equal(h.dispatched.length, 0, `11a (${label}): timed-out A does not dispatch`)
    assert.equal(h.checkingState, false, `11a (${label}): checking clears on timeout A`)

    // Retry B on SAME socket -> sends auth_refresh with distinct refresh_id B!
    assert.equal(h.api.sendBuildControl('resume', 'build-corr'), 'checking')
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    const refreshes = h.sockets[0].sent.filter(f => f.type === 'auth_refresh')
    assert.equal(refreshes.length, 2, `11a (${label}): retry B sends 2nd auth_refresh`)
    const refreshIdB = refreshes[1].payload?.refresh_id
    assert.ok(refreshIdB && refreshIdB !== refreshIdA, `11a (${label}): B has distinct refresh_id`)

    // Deliver A's late success + untagged background success (identical expires_at) -> BOTH MUST BE IGNORED for B!
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: identicalExp, refresh_id: refreshIdA } })
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: identicalExp } })
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, `11a (${label}): A's late success & untagged ack MUST NOT send HTTP control for B`)
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'build_control').length, 0, `11a (${label}): A's late success & untagged ack MUST NOT send WS control for B`)
    assert.equal(h.dispatched.length, 0, `11a (${label}): attempt stays stopped`)

    // Deliver B's failure -> 0 controls & still stopped!
    h.sockets[0].deliver({ type: 'auth_refresh_failed', payload: { code: 'WS_AUTH_REFRESH_REJECTED', message: 'Rejected', refresh_id: refreshIdB } })
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 0, `11a (${label}): B failure -> 0 HTTP controls`)
    assert.equal(h.sockets[0].sent.filter(f => f.type === 'build_control').length, 0, `11a (${label}): B failure -> 0 WS controls`)
    assert.equal(h.dispatched.length, 0, `11a (${label}): attempt still stopped after B failure`)
    assert.equal(h.checkingState, false, `11a (${label}): checking clears on refusal B`)

    // Now Attempt C: deliver untagged ack (ignored!), then C's matching refresh_id -> strictly 1 dispatch!
    h.clearLogs()
    assert.equal(h.api.sendBuildControl('resume', 'build-corr'), 'checking')
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    const refreshIdC = h.sockets[0].sent.find(f => f.type === 'auth_refresh')?.payload?.refresh_id
    assert.ok(refreshIdC, `11a (${label}): C sends refresh_id`)
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: identicalExp } })
    await new Promise(r => setImmediate(r))
    assert.equal(h.dispatched.length, 0, `11a (${label}): untagged background success ignored for C`)
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: identicalExp, refresh_id: refreshIdC } })
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    assert.equal(h.dispatched.length, 1, `11a (${label}): matching refresh_id dispatches strictly once`)
    assert.equal(h.dispatched[0].requestId, refreshIdC, `11a (${label}): auth_refresh.refresh_id matches Resume control request_id`)
    if (label === 'HTTP') {
      assert.equal(h.fetchCalls.filter(c => c.url.includes('/api/v1/build-control')).length, 1)
    } else {
      assert.equal(h.sockets[0].sent.filter(f => f.type === 'build_control').length, 1)
    }
  }

  // 11b. Stalled precheck >3s -> aborts GET signal, clears listener/guard, reports usage_unavailable ONCE, allows 2nd click -> 2 GETs, 1 final dispatch!
  {
    let precheckNum = 0
    let firstSignal = null
    let resolveStalledFirst
    const h = await mountTimedWsHook({
      env: ON_ENV,
      precheckResponder: (_url, init) => {
        precheckNum += 1
        if (precheckNum === 1) {
          firstSignal = init?.signal ?? null
          return new Promise(r => { resolveStalledFirst = r })
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
      },
    })
    h.clearLogs()
    assert.equal(h.api.sendBuildControl('resume', 'build-corr'), 'checking')
    await new Promise(r => setImmediate(r))
    assert.ok(firstSignal, '11b: walletPrecheckAllows MUST pass abort signal to GET /api/wallet/precheck')
    assert.equal(firstSignal.aborted, false, '11b: signal starts non-aborted')

    // Advance past 3s fetchTimeout -> signal aborted, listener/guard cleared, usage_unavailable reported ONCE!
    await h.advanceTimers(3100)
    assert.equal(firstSignal.aborted, true, '11b: >3s stalled precheck aborts signal')
    assert.equal(h.checkingState, false, '11b: checking clears on stalled precheck timeout')
    assert.equal(h.refusedCallbacks.filter(c => c === 'usage_unavailable').length, 1, '11b: reports usage_unavailable strictly ONCE on timeout')
    assert.equal(h.listeners.get('studio-quota-refusal')?.size ?? 0, 0, '11b: removes precheck refusal listener on timeout')

    // Late resolution of stalled #1 MUST be suppressed (no duplicate refusal, no dispatch)!
    resolveStalledFirst({ ok: true, status: 200, json: async () => ({ ok: true, checked: true }) })
    await new Promise(r => setImmediate(r))
    assert.equal(h.refusedCallbacks.length, 1, '11b: late resolution of timed-out precheck does not double-report')
    assert.equal(h.dispatched.length, 0, '11b: late resolution does not dispatch')

    // 2nd click now succeeds cleanly -> strictly 2 precheck GETs total & 1 final dispatch!
    assert.equal(h.api.sendBuildControl('resume', 'build-corr'), 'checking')
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    const refresh2 = h.sockets[0].sent.find(f => f.type === 'auth_refresh')
    assert.ok(refresh2?.payload?.refresh_id, '11b: 2nd click proceeds to auth_refresh')
    h.sockets[0].deliver({ type: 'auth_refreshed', payload: { expires_at: nowSec + 900, refresh_id: refresh2.payload.refresh_id } })
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    assert.equal(h.fetchCalls.filter(c => c.url.startsWith('/api/wallet/precheck')).length, 2, '11b: strictly 2 precheck GETs')
    assert.equal(h.dispatched.length, 1, '11b: strictly 1 final dispatch')
  }

  // 11c. Switch matrix for walletPrecheckAllows (strict alone, receipts alone, both ON, both OFF) x (500, unchecked 200, network failure)
  {
    const matrix = [
      ['strict-only', { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'false' }, false],
      ['receipts-only', { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'false', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' }, false],
      ['both-ON', { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true' }, false],
      ['both-OFF', { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'false', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'false', NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true' }, true],
    ]
    const responses = [
      ['500', async () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }) })],
      ['unchecked-200', async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) })],
      ['network-throw', async () => { throw new Error('offline') }],
    ]
    for (const [envLabel, env, expected] of matrix) {
      for (const [respLabel, fetcher] of responses) {
        const announced = []
        const win = { dispatchEvent: ev => { announced.push(ev.detail?.code); return true } }
        class CE { constructor(t, init = {}) { this.type = t; this.detail = init.detail } }
        const w = createWorld({ env, globals: { window: win, CustomEvent: CE } })
        const u = w.load('lib/studio-billing-usage')
        const allowed = await u.walletPrecheckAllows(fetcher)
        assert.equal(allowed, expected, `11c (${envLabel} + ${respLabel}): expected allowed=${expected}`)
        if (!expected) {
          assert.ok(announced.includes('usage_unavailable'), `11c (${envLabel} + ${respLabel}): announces usage_unavailable`)
        }
      }
    }
    // Under receipts alone, 500 MUST NOT request ws-token or dispatch Resume in the real hook!
    const hReceipts500 = await mountTimedWsHook({
      env: { NEXT_PUBLIC_STUDIO_BUILD_QUOTA_STRICT_ENABLED: 'false', NEXT_PUBLIC_STUDIO_SERVER_TURN_RECEIPTS_ENABLED: 'true', NEXT_PUBLIC_STUDIO_STOP_CAPABILITY: 'true' },
      precheckResponder: async () => ({ ok: false, status: 500, json: async () => ({ error: 'boom' }) }),
    })
    hReceipts500.clearLogs()
    hReceipts500.api.sendBuildControl('resume', 'build-corr')
    await new Promise(r => setImmediate(r))
    await new Promise(r => setImmediate(r))
    assert.equal(hReceipts500.fetchCalls.filter(c => c.url.startsWith('/api/director/ws-token')).length, 0, '11c receipts-only 500: ZERO ws-token requests')
    assert.equal(hReceipts500.dispatched.length, 0, '11c receipts-only 500: ZERO Resume dispatches')
    assert.equal(hReceipts500.checkingState, false, '11c receipts-only 500: checking clears on refusal')
  }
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
    await run('7. CHIEF CA2-2525 §D Studio fixes (§D.1 0-token turns, §D.2 missing receipt escape, §D.3 old short IDs, §D.4 refusal notice & kept text, §D.5 studio-deck-import bq)', checkChiefCa22525SectionD)
    await run('8. CHIEF CA2-2529 §A.2 Continue/Resume refreshes bq via auth_refresh + waits for auth_refreshed on SAME socket (HTTP & WS, fail-closed, Pause/Stop immediate, OFF parity)', checkChiefCa22529SectionA2)
    await run('9. CHIEF CA2-2563 §B.2 Agent card Resume checking marker + locked Resume button until settle (v1 & v2, 0 error before refusal, unlocks on refusal, OFF parity)', checkChiefCa22563SectionB2)
    await run('10. REPAIR-GEMINI-C L44-50: Pending Resume draft paths (chatCleanSendDirections & useStudioFlowControl)', checkRepairGeminiCDraftPaths)
    await run('11. REPAIR-GEMINI-C L61-68: refresh_id correlation & abortable strict walletPrecheckAllows', checkRepairGeminiCRefreshIdAndAbortablePrecheck)
    console.log(`\nPASS — ${passed}/${passed} Piece 051 Studio checks passed`)
  } finally {
    releaseNetwork()
  }
}

await main()
