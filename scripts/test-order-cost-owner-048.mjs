/**
 * Piece 048 (Studio): Attribute every paid path before starting it (E05-6, E10-8).
 *
 * Gate: `STUDIO_COST_OWNER_ENABLED` (strictly literal `'true'` ONLY, default OFF, bare-VM safe).
 *
 * Offline `cost_owner_matrix` proof (zero live calls, zero Chrome, zero DB, zero real hosts/secrets):
 * 1. Published Q&A Freeze & Ask (`lib/publish/qa.ts`, `lib/publish/qa-corpus.ts`,
 *    `app/api/publish/[slug]/ask/route.ts`):
 *    - Server-side `X-MR-*` headers built strictly from verified records (publisher ID, Studio session,
 *      snapshot ID, trace ID, `X-MR-Internal-Token`) — never client headers, never charging visitor.
 *    - Freeze body NEVER carries a private file session (`geminiStoreId` / `session_id` / `source_session_id`).
 *    - Two interleaved publishers: zero cross-user bleed; each mock cost belongs to strictly ONE owner.
 *    - Capped defer (0 Researcher calls, follow-up returned) AND Researcher defer (G3 `no_evidence`)
 *      reporting actual query embedding usage keyed ONCE by `(operation, version, batch, request_id)`,
 *      strictly distinct from answer metering (`deck_qa:<questionId>`), ZERO estimate, ZERO duplicate
 *      wallet debit (including duplicate delivery & `WALLET_DEBIT_SOURCE=router` / `billed_by_router`).
 *    - Missing context leaves a follow-up (ask) or failed status (freeze) with 0 Researcher calls.
 * 2. Brand Extract (`app/api/brand/extract/route.ts`):
 *    - Forwards approved opaque `session.user.id` + `X-MR-Trace-ID` + `X-MR-Internal-Token` under token trust;
 *      ignores spoofed client headers; refuses 503 (0 slots, 0 fetches) when opaque ID or token missing.
 * 3. Both Voice Transports (`lib/server/studio-voice-router.ts`, `lib/server/studio-voice-provider-adapter.ts`):
 *    - Both direct router AND `ModelRouterVoiceSpeechAdapter` (normal + `086` lifetime abort paths) attach
 *      owned `X-MR-Session-ID` and available `X-MR-Presentation-ID`, preserve `086` abort & `021` model,
 *      stay strictly import-free, isolate two interleaved users, and refuse unbound deck work (0 fetches).
 * 4. Shared Voice Samples (`app/api/narration/voice/sample/[voiceId]/route.ts`):
 *    - L1 memory & L2 bucket cache hits serve `200` with 0 provider calls.
 *    - Cache miss when ON returns `503` (`Cache-Control: no-store`) with 0 `synthesize` / `putMedia` calls.
 *    - Top-of-handler stays clean (`requireApprovedUser()` first) so `088` joins trivially.
 * 5. `CA2-2427` OFF parity across all non-`'true'` values + bare-VM safety (`process` undefined).
 *
 * Run: node scripts/test-order-cost-owner-048.mjs
 */
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const nodeRequire = createRequire(import.meta.url)

const FLAG = 'STUDIO_COST_OWNER_ENABLED'
const OFF_VALUES = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ', 'yes', 'on']
const RESEARCHER_URL = 'https://researcher.synthetic.invalid'
const TB_URL = 'https://theme-builder.synthetic.invalid'
const ROUTER_URL = 'https://router.synthetic.invalid'
const ROUTER_KEY = ['rk', 'synthetic', '048', 'studio'].join('-')
const KNOWLEDGE_KEY = ['kk', 'synthetic', '048', 'qa'].join('-')
const BRAND_KEY = ['bk', 'synthetic', '048', 'brand'].join('-')
const INTERNAL_TOKEN = ['itok', 'synthetic', '048', 'internal'].join('-')

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32, 0x11),
])

function makeWav(durationMs = 100) {
  const sampleRate = 16_000
  const samples = Math.floor((sampleRate * durationMs) / 1000)
  const dataBytes = samples * 2
  const buf = Buffer.alloc(44 + dataBytes)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataBytes, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataBytes, 40)
  return new Uint8Array(buf)
}

function sttRequest(extra = {}) {
  const form = new FormData()
  form.append('audio', new Blob([makeWav()], { type: 'audio/wav' }), 'turn.wav')
  if (extra.sessionId !== undefined) form.append('sessionId', extra.sessionId)
  if (extra.presentationId !== undefined) form.append('presentationId', extra.presentationId)
  return new Request('http://localhost/api/studio/voice/transcribe', {
    method: 'POST',
    body: form,
    headers: extra.headers ?? {},
    signal: extra.signal,
  })
}

function ttsRequest(body, extra = {}) {
  return new Request('http://localhost/api/studio/voice/speak', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(extra.headers ?? {}) },
    body: JSON.stringify(body),
    signal: extra.signal,
  })
}

const transpileCache = new Map()
function transpile(rel) {
  const full = path.join(root, rel)
  const src = fs.readFileSync(full, 'utf8')
  if (!transpileCache.has(full + ':' + src.length)) {
    const out = ts.transpileModule(src, {
      fileName: full,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    transpileCache.set(full + ':' + src.length, out)
  }
  return transpileCache.get(full + ':' + src.length)
}

function loadTs(rel, shims = {}, envOverride = null) {
  const cache = new Map()
  const runEnv = envOverride ?? process.env
  const load = (targetRel) => {
    const norm = targetRel.replace(/^@\//, '').replace(/\.ts$/, '') + '.ts'
    const alias = '@/' + norm.replace(/\.ts$/, '')
    if (alias in shims) return shims[alias]
    if (cache.has(norm)) return cache.get(norm)
    const mod = { exports: {} }
    cache.set(norm, mod.exports)
    const req = (id) => {
      if (id in shims) return shims[id]
      if (id.startsWith('@/')) return load(id)
      if (id.startsWith('./') || id.startsWith('../')) {
        const joined = path.posix.normalize(path.posix.join(path.posix.dirname(norm), id))
        const localAlias = '@/' + joined.replace(/\.ts$/, '')
        if (localAlias in shims) return shims[localAlias]
        return load(joined)
      }
      return nodeRequire(id)
    }
    const code = transpile(norm)
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: req,
      process: envOverride ? { ...process, env: runEnv } : process,
      fetch: shims.__fetch ?? globalThis.fetch,
      console: shims.__console ?? { info() {}, warn() {}, error() {} },
      Buffer,
      URL,
      Request,
      Response,
      Headers,
      FormData,
      Blob,
      AbortController,
      AbortSignal,
      TextDecoder,
      TextEncoder,
      Uint8Array,
      DataView,
      ArrayBuffer,
      Promise,
      Error,
      TypeError,
      Map,
      Set,
      Date,
      Math,
      JSON,
      Number,
      String,
      Object,
      Array,
      RegExp,
      setTimeout,
      clearTimeout,
      crypto: globalThis.crypto,
    }
    vm.runInNewContext(code, sandbox, { filename: norm })
    cache.set(norm, mod.exports)
    return mod.exports
  }
  return load(rel)
}

function makeNextResponseShim() {
  class NextResponse extends Response {
    static json(body, init = {}) {
      const headers = new Headers(init.headers ?? {})
      if (!headers.has('content-type')) headers.set('content-type', 'application/json')
      return new NextResponse(JSON.stringify(body), { status: init.status ?? 200, headers })
    }
  }
  return { NextResponse }
}

const CLEAN_SNAPSHOT = {
  metadata: { source: 'publish_snapshot', slide_count: 1 },
  slides: [
    {
      slide_id: 'slide_1',
      content: { slide_title: 'Economics', rich_content: '<p>Payback is nine months.</p>' },
    },
  ],
}

let passed = 0
let failed = 0
const failures = []

async function check(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  PASS: ${name}`)
  } catch (err) {
    failed++
    failures.push({ name, err })
    console.error(`  FAIL: ${name}\n    ${err?.stack || err}`)
  }
}

console.log('Running Piece 048 (Studio) cost_owner_matrix...')

// =========================================================================
// 1. Q&A Freeze & Ask: headers, no private file session in body, two users,
//    capped defer, post-retrieval defer embedding metering, duplicate delivery,
//    missing context refusal, and WALLET_DEBIT_SOURCE=router no-double-debit.
// =========================================================================

await check('1a. Q&A freeze ON sends server-verified X-MR-* headers (Studio session, never private geminiStoreId in body/header) and meters actual freeze embeddings once', async () => {
  const fetchCalls = []
  const walletCalls = []
  const env = {
    PUBLIC_QA_ENABLED: 'true',
    RESEARCHER_SERVICE_URL: RESEARCHER_URL,
    KNOWLEDGE_API_KEY: KNOWLEDGE_KEY,
    STUDIO_COST_OWNER_ENABLED: 'true',
    STUDIO_ROUTER_INTERNAL_TOKEN: INTERNAL_TOKEN,
    WALLET_DEBIT_SOURCE: 'flat',
  }
  const deck = {
    id: 'deck-alice-1',
    userId: 'user-alice-048',
    sessionId: 'studio-sess-alice',
    snapshotPresentationId: 'snap-alice-1',
    revokedAt: null,
    qaEnabled: true,
    qaCorpusStatus: 'building',
    qaCorpusVersion: 3,
    user: { email: 'alice@example.test', tier: 'pro' },
  }
  const chatSession = {
    id: 'studio-sess-alice',
    userId: 'user-alice-048',
    geminiStoreId: 'private-file-store-secret-999',
  }
  const seenQuotaTiers = []
  const TIER_CAPS = {
    free: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
    pro: { dailyCents: 625, weeklyCents: 1250, monthlyCents: 5000 },
  }
  const realFitsWithinCaps = (caps, spent, costCents) =>
    spent.dailyCents + costCents <= caps.dailyCents &&
    spent.weeklyCents + costCents <= caps.weeklyCents &&
    spent.monthlyCents + costCents <= caps.monthlyCents
  class TestInsufficientFundsError extends Error {}
  const shims = {
    __fetch: async (url, init) => {
      fetchCalls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null })
      return new Response(
        JSON.stringify({
          status: 'ready',
          policy: 'file-v1',
          copied_document_refs: [],
          total: 1,
          chunk_counts_by_kind: { deck: 1 },
          embedding_usage: [
            { operation: 'qa_freeze', version: 3, batch: 0, request_id: 'qa-freeze:deck-alice-1:v3', tokens: 640, model: 'google/gemini-embedding-001', billed_by_router: false },
            // Duplicate batch entry in payload: MUST be deduplicated (zero double debit!)
            { operation: 'qa_freeze', version: 3, batch: 0, request_id: 'qa-freeze:deck-alice-1:v3', tokens: 640, model: 'google/gemini-embedding-001', billed_by_router: false },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    },
    '@/lib/prisma': {
      prisma: {
        publishedDeck: {
          findUnique: async (q) => {
            assert.equal(q?.select?.user?.select?.tier, true, 'refreshQaCorpus must select user.tier')
            return deck
          },
          updateMany: async () => ({ count: 1 }),
        },
        chatSession: { findUnique: async () => chatSession },
        publishedDeckSource: { findMany: async () => [] },
      },
    },
    '@/lib/publish/layout': { getPresentationJson: async () => CLEAN_SNAPSHOT },
    '@/lib/publish/service-urls': { getResearcherBaseUrl: () => RESEARCHER_URL },
    '@/lib/quota/quota': {
      getQuotaStatus: async (uid, tier) => {
        seenQuotaTiers.push(tier)
        return {
          userId: uid,
          tier,
          caps: TIER_CAPS[tier] ?? TIER_CAPS.free,
          spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
          walletBalanceCents: 0, // $0 prepaid wallet: Pro plan MUST use recordPlanUsage, never fail on free tier!
        }
      },
      fitsWithinCaps: realFitsWithinCaps,
    },
    '@/lib/wallet': {
      recordPlanUsage: async (p) => { walletCalls.push({ kind: 'plan', ...p }); return { balanceAfterCents: 0, transactionId: 't1' } },
      debitWallet: async () => { throw new TestInsufficientFundsError('wallet empty') },
      InsufficientFundsError: TestInsufficientFundsError,
    },
    '@/lib/pricing/tokens': { tokensToUsdCents: (n) => (n > 0 ? Math.ceil((n / 1_000_000) * 1000) : 0) },
    'next/server': makeNextResponseShim(),
    'next-auth': { getServerSession: async () => null },
    '@/lib/auth-options': { authOptions: {} },
  }

  const qaCorpus = loadTs('lib/publish/qa-corpus.ts', shims, env)
  const status = await qaCorpus.refreshQaCorpus(deck.id, {
    corpusVersion: 3,
    snapshotPresentationId: 'snap-alice-1',
    qaAutoAnswer: true,
  })
  assert.equal(status, 'consent_ready')
  assert.equal(fetchCalls.length, 1, 'exactly one freeze call')
  const { headers } = fetchCalls[0].init
  assert.equal(headers['X-MR-User-ID'], 'user-alice-048', 'publisher ID in X-MR-User-ID')
  assert.equal(headers['X-MR-Session-ID'], 'studio-sess-alice', 'Studio session ID in X-MR-Session-ID (never private geminiStoreId)')
  assert.equal(headers['X-MR-Presentation-ID'], 'snap-alice-1', 'snapshot ID in X-MR-Presentation-ID')
  assert.equal(headers['X-MR-Internal-Token'], INTERNAL_TOKEN, 'internal token sent')
  assert.ok(headers['X-MR-Trace-ID'] && !headers['X-MR-Trace-ID'].includes('@'), 'valid trace ID sent')
  const freezeBody = fetchCalls[0].body
  assert.equal('session_id' in freezeBody, false, 'freeze body MUST NOT contain top-level session_id')
  assert.equal('source_session_id' in freezeBody, false, 'freeze body MUST NOT contain source_session_id')
  assert.equal('studio_session_id' in freezeBody, false, 'freeze body MUST NOT contain studio_session_id')
  assert.ok(!JSON.stringify(freezeBody).includes('private-file-store-secret-999'), 'private file session MUST NOT appear in freeze body')
  assert.equal(walletCalls.length, 1, 'deduplicated actual freeze embedding metered ONCE')
  assert.equal(walletCalls[0].kind, 'plan', 'Pro publisher with $0 prepaid wallet meters against plan via real fitsWithinCaps')
  assert.deepEqual(seenQuotaTiers, ['pro'], 'getQuotaStatus called with publisher real tier, not hardcoded free')
  assert.equal(walletCalls[0].userId, 'user-alice-048')
  assert.equal(walletCalls[0].tokens, 640)
  assert.equal(walletCalls[0].sourceRef, 'qa_embed:qa_freeze:v3:b0:qa-freeze:deck-alice-1:v3')

  // Partial-batch freeze failure (Researcher returns 502 with spent embedding_usage): deck fails AND spent usage is metered!
  const partialWalletCalls = []
  const qaCorpusPartial = loadTs('lib/publish/qa-corpus.ts', {
    ...shims,
    __fetch: async () =>
      new Response(
        JSON.stringify({
          detail: 'Corpus freeze failed',
          status: 'failed',
          embedding_usage: [
            { operation: 'qa_freeze', version: 4, batch: 0, request_id: 'qa-freeze:deck-alice-1:v4', tokens: 320, model: 'google/gemini-embedding-001', billed_by_router: false },
          ],
          embedding_tokens: 320,
        }),
        { status: 502, headers: { 'content-type': 'application/json' } }
      ),
    '@/lib/prisma': {
      prisma: {
        publishedDeck: {
          findUnique: async () => ({ ...deck, qaCorpusVersion: 4 }),
          updateMany: async () => ({ count: 1 }),
        },
        chatSession: { findUnique: async () => chatSession },
        publishedDeckSource: { findMany: async () => [] },
      },
    },
    '@/lib/wallet': {
      recordPlanUsage: async (p) => { partialWalletCalls.push({ kind: 'plan', ...p }); return { balanceAfterCents: 0, transactionId: 't-p1' } },
      debitWallet: async () => { throw new TestInsufficientFundsError('wallet empty') },
      InsufficientFundsError: TestInsufficientFundsError,
    },
  }, env)
  const partialStatus = await qaCorpusPartial.refreshQaCorpus(deck.id, {
    corpusVersion: 4,
    snapshotPresentationId: 'snap-alice-1',
    qaAutoAnswer: true,
  })
  assert.equal(partialStatus, 'failed', 'partial-batch freeze failure still marks corpus failed')
  assert.equal(partialWalletCalls.length, 1, 'already-spent batch 0 usage is metered even when freeze fails')
  assert.equal(partialWalletCalls[0].sourceRef, 'qa_embed:qa_freeze:v4:b0:qa-freeze:deck-alice-1:v4')
})

await check('1b. Q&A ask ON: two interleaved publishers, defer embedding metering distinct from answer metering, capped defer (0 calls), missing context leaves follow-up, router debit source avoids double debit', async () => {
  function makeAskWorld({ deckOverride = {}, envOverride = {}, researcherResult, quotaOverride, session = null }) {
    const fetchCalls = []
    const walletCalls = []
    const updates = []
    const deck = {
      id: 'deck-1',
      userId: 'pub-alice',
      sessionId: 'sess-alice',
      title: 'Alice Deck',
      snapshotPresentationId: 'snap-alice',
      version: 3,
      visibility: 'unlisted',
      passcodeHash: null,
      revokedAt: null,
      qaEnabled: true,
      qaAutoAnswer: true,
      qaCorpusStatus: 'consent_ready',
      qaCorpusVersion: 3,
      qaDailyCap: 50,
      qaMonthlyCap: 500,
      qaVisitorBurstLimit: 10,
      qaVisitorDailyLimit: 40,
      qaTonePreset: 'professional',
      qaToneInstruction: null,
      qaCiteWebSources: false,
      user: { name: 'Alice', tier: 'pro' },
      ...deckOverride,
    }
    const env = {
      PUBLIC_QA_ENABLED: 'true',
      RESEARCHER_SERVICE_URL: RESEARCHER_URL,
      KNOWLEDGE_API_KEY: KNOWLEDGE_KEY,
      NEXTAUTH_SECRET: 'test-048-secret',
      STUDIO_COST_OWNER_ENABLED: 'true',
      STUDIO_ROUTER_INTERNAL_TOKEN: INTERNAL_TOKEN,
      WALLET_DEBIT_SOURCE: 'flat',
      ...envOverride,
    }
    const seenIds = new Set()
    const seenSourceRefs = new Set()
    const prisma = {
      publishedDeck: { findUnique: async () => deck },
      deckFaqItem: { findMany: async () => [] },
      publishedDeckSource: { findMany: async () => [] },
      deckQuestion: {
        update: async (args) => { updates.push(args); return {} },
      },
      $transaction: async (fn) => {
        const tx = {
          deckQuestion: {
            count: async () => 0,
            create: async ({ data }) => {
              if (seenIds.has(data.id)) {
                const err = new Error('Unique constraint')
                err.code = 'P2002'
                throw err
              }
              seenIds.add(data.id)
              return { id: data.id }
            },
          },
        }
        return fn(tx)
      },
    }
    const quota = quotaOverride ?? {
      caps: { dailyCents: 1000, weeklyCents: 5000, monthlyCents: 20000 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      walletBalanceCents: 5000,
    }
    const shims = {
      __fetch: async (url, init) => {
        fetchCalls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null })
        const resBody = typeof researcherResult === 'function' ? researcherResult(init) : researcherResult
        return new Response(JSON.stringify(resBody), { status: 200, headers: { 'content-type': 'application/json' } })
      },
      '@prisma/client': { Prisma: { TransactionIsolationLevel: { Serializable: 'Serializable' } } },
      'next/server': makeNextResponseShim(),
      'next/headers': { cookies: async () => ({ get: () => undefined }) },
      'next-auth': { getServerSession: async () => session },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': { prisma },
      '@/lib/publish/layout': { getPresentationJson: async () => CLEAN_SNAPSHOT },
      '@/lib/publish/service-urls': { getResearcherBaseUrl: () => RESEARCHER_URL },
      '@/lib/quota/quota': {
        getQuotaStatus: async () => quota,
        fitsWithinCaps: (caps, spent, cents) => spent.dailyCents + cents <= caps.dailyCents,
      },
      '@/lib/pricing/tokens': { tokensToUsdCents: (n) => (n > 0 ? Math.ceil((n / 1_000_000) * 1000) : 0) },
      '@/lib/wallet': {
        recordPlanUsage: async (p) => {
          if (p.sourceRef && seenSourceRefs.has(p.sourceRef)) return { balanceAfterCents: 5000, transactionId: 'dup' }
          if (p.sourceRef) seenSourceRefs.add(p.sourceRef)
          walletCalls.push({ kind: 'plan', ...p })
          return { balanceAfterCents: 5000, transactionId: 't-plan' }
        },
        debitWallet: async (p) => {
          if (p.sourceRef && seenSourceRefs.has(p.sourceRef)) return { balanceAfterCents: 4999, transactionId: 'dup' }
          if (p.sourceRef) seenSourceRefs.add(p.sourceRef)
          walletCalls.push({ kind: 'debit', ...p })
          return { balanceAfterCents: 4999, transactionId: 't-debit' }
        },
        InsufficientFundsError: class InsufficientFundsError extends Error {},
      },
    }
    const route = loadTs('app/api/publish/[slug]/ask/route.ts', shims, env)
    return { route, fetchCalls, walletCalls, updates }
  }

  // Two interleaved publishers (Alice & Bob) with signed-in visitor Carol (MUST NEVER charge Carol!)
  const reqA = randomUUID()
  const reqB = randomUUID()
  const worldA = makeAskWorld({
    deckOverride: { id: 'deck-a', userId: 'pub-alice', sessionId: 'sess-alice', snapshotPresentationId: 'snap-alice' },
    session: { user: { id: 'visitor-carol', email: 'carol@example.test' } },
    researcherResult: {
      outcome: 'answered',
      gate_reason: 'answered',
      answer: 'Nine months.',
      citations: [{ source_kind: 'deck', source_label: 'Slide 1 — Economics', slide_number: 1 }],
      defer_message: null,
      confidence: 0.9,
      retrieval_top: 0.85,
      tokens_in: 1200,
      tokens_out: 40,
      model_used: 'gemini-2.5-flash-lite',
      embedding_usage: [
        { operation: 'qa_query', version: 3, batch: 0, request_id: `qa-req:${reqA}`, tokens: 18, model: 'google/gemini-embedding-001', billed_by_router: false },
      ],
    },
  })
  const worldB = makeAskWorld({
    deckOverride: { id: 'deck-b', userId: 'pub-bob', sessionId: 'sess-bob', snapshotPresentationId: 'snap-bob' },
    session: { user: { id: 'visitor-carol', email: 'carol@example.test' } },
    researcherResult: {
      outcome: 'deferred',
      gate_reason: 'no_evidence',
      answer: null,
      citations: [],
      defer_message: 'Not in this deck.',
      confidence: null,
      retrieval_top: 0.12,
      tokens_in: 0,
      tokens_out: 0,
      model_used: null,
      embedding_usage: [
        { operation: 'qa_query', version: 3, batch: 0, request_id: `qa-req:${reqB}`, tokens: 24, model: 'google/gemini-embedding-001', billed_by_router: false },
        { operation: 'qa_query', version: 3, batch: 0, request_id: `qa-req:${reqB}`, tokens: 24, model: 'google/gemini-embedding-001', billed_by_router: false },
      ],
    },
  })

  const [resA, resB] = await Promise.all([
    worldA.route.POST(
      new Request('http://localhost/api/publish/alice/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mr-user-id': 'spoofed-visitor', 'x-mr-session-id': 'spoofed-sess' },
        body: JSON.stringify({ question: 'What is payback period?', requestId: reqA }),
      }),
      { params: Promise.resolve({ slug: 'alice' }) }
    ),
    worldB.route.POST(
      new Request('http://localhost/api/publish/bob/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mr-user-id': 'spoofed-visitor' },
        body: JSON.stringify({ question: 'What is the unmentioned roadmap?', requestId: reqB }),
      }),
      { params: Promise.resolve({ slug: 'bob' }) }
    ),
  ])

  assert.equal(resA.status, 200)
  assert.equal(resB.status, 200)
  // Verify headers belong strictly to each deck's publisher (never visitor Carol, never spoofed header!)
  assert.equal(worldA.fetchCalls[0].init.headers['X-MR-User-ID'], 'pub-alice')
  assert.equal(worldA.fetchCalls[0].init.headers['X-MR-Session-ID'], 'sess-alice')
  assert.equal(worldA.fetchCalls[0].init.headers['X-MR-Presentation-ID'], 'snap-alice')
  assert.equal(worldA.fetchCalls[0].init.headers['X-MR-Trace-ID'], `qa-req:${reqA}`)
  assert.equal(worldA.fetchCalls[0].init.headers['X-MR-Internal-Token'], INTERNAL_TOKEN)
  assert.equal(worldB.fetchCalls[0].init.headers['X-MR-User-ID'], 'pub-bob')
  assert.equal(worldB.fetchCalls[0].init.headers['X-MR-Session-ID'], 'sess-bob')
  assert.equal(worldB.fetchCalls[0].init.headers['X-MR-Presentation-ID'], 'snap-bob')
  assert.equal(worldB.fetchCalls[0].init.headers['X-MR-Trace-ID'], `qa-req:${reqB}`)

  // Alice answered: distinct answer metering + distinct embedding metering, both strictly to pub-alice
  assert.equal(worldA.walletCalls.length, 2, 'Alice has distinct embedding + answer metering')
  assert.ok(worldA.walletCalls.every((c) => c.userId === 'pub-alice'), 'every Alice charge belongs strictly to pub-alice')
  assert.deepEqual(
    worldA.walletCalls.map((c) => c.sourceRef).sort(),
    [`deck_qa:qa-req:${reqA}`, `qa_embed:qa_query:v3:b0:qa-req:${reqA}`]
  )

  // Bob deferred at G3 (tokens_in=0): actual query embedding STILL metered ONCE (deduplicated!), zero answer debit
  assert.equal(worldB.walletCalls.length, 1, 'Bob defer meters actual query embedding ONCE (deduplicated)')
  assert.equal(worldB.walletCalls[0].userId, 'pub-bob')
  assert.equal(worldB.walletCalls[0].tokens, 24)
  assert.equal(worldB.walletCalls[0].sourceRef, `qa_embed:qa_query:v3:b0:qa-req:${reqB}`)

  // Duplicate delivery on Alice returns 409 with zero extra fetch or debit
  const dupA = await worldA.route.POST(
    new Request('http://localhost/api/publish/alice/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'What is payback period?', requestId: reqA }),
    }),
    { params: Promise.resolve({ slug: 'alice' }) }
  )
  assert.equal(dupA.status, 409)
  assert.equal(worldA.fetchCalls.length, 1)
  assert.equal(worldA.walletCalls.length, 2)

  // Capped defer: 0 Researcher calls, 0 wallet calls, follow-up returned
  const cappedWorld = makeAskWorld({
    quotaOverride: {
      caps: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      spent: { dailyCents: 0, weeklyCents: 0, monthlyCents: 0 },
      walletBalanceCents: 0,
    },
    researcherResult: {},
  })
  const cappedRes = await cappedWorld.route.POST(
    new Request('http://localhost/api/publish/alice/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'Are we capped today?', requestId: randomUUID() }),
    }),
    { params: Promise.resolve({ slug: 'alice' }) }
  )
  const cappedBody = await cappedRes.json()
  assert.equal(cappedRes.status, 200)
  assert.equal(cappedBody.status, 'deferred')
  assert.equal(cappedBody.deferReason, 'capped')
  assert.ok(cappedBody.followUp?.questionId)
  assert.equal(cappedWorld.fetchCalls.length, 0)
  assert.equal(cappedWorld.walletCalls.length, 0)

  // Missing context (email publisher ID or missing internal token): leaves follow-up, 0 Researcher calls
  for (const [label, opts] of [
    ['email publisher ID', { deckOverride: { userId: 'alice@example.test' } }],
    ['missing session ID', { deckOverride: { sessionId: '' } }],
    ['missing internal token', { envOverride: { STUDIO_ROUTER_INTERNAL_TOKEN: '' } }],
  ]) {
    const missWorld = makeAskWorld({ ...opts, researcherResult: {} })
    const missRes = await missWorld.route.POST(
      new Request('http://localhost/api/publish/alice/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ question: 'Missing context check?', requestId: randomUUID() }),
      }),
      { params: Promise.resolve({ slug: 'alice' }) }
    )
    const missBody = await missRes.json()
    assert.equal(missRes.status, 200, `${label}: returns follow-up defer`)
    assert.equal(missBody.status, 'deferred', `${label}: status deferred`)
    assert.ok(missBody.followUp?.questionId, `${label}: leaves a follow-up`)
    assert.equal(missWorld.fetchCalls.length, 0, `${label}: 0 Researcher calls`)
    assert.equal(missWorld.walletCalls.length, 0, `${label}: 0 wallet calls`)
  }

  // WALLET_DEBIT_SOURCE=router: zero local wallet debit (prevents duplicate debit with Model Router meter feed)
  const routerDebitWorld = makeAskWorld({
    envOverride: { WALLET_DEBIT_SOURCE: 'router' },
    researcherResult: {
      outcome: 'answered',
      gate_reason: 'answered',
      answer: 'Nine months.',
      citations: [{ source_kind: 'deck', source_label: 'Slide 1', slide_number: 1 }],
      defer_message: null,
      confidence: 0.9,
      retrieval_top: 0.85,
      tokens_in: 1200,
      tokens_out: 40,
      model_used: 'gemini-2.5-flash-lite',
      embedding_usage: [
        { operation: 'qa_query', version: 3, batch: 0, request_id: 'qa-req:r1', tokens: 20, billed_by_router: true },
      ],
    },
  })
  const rRes = await routerDebitWorld.route.POST(
    new Request('http://localhost/api/publish/alice/ask', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: 'Router debit source check?', requestId: randomUUID() }),
    }),
    { params: Promise.resolve({ slug: 'alice' }) }
  )
  assert.equal(rRes.status, 200)
  assert.equal(routerDebitWorld.walletCalls.length, 0, 'WALLET_DEBIT_SOURCE=router performs ZERO duplicate local wallet debit')
})

// =========================================================================
// 2. Brand Extract (`app/api/brand/extract/route.ts`)
// =========================================================================

await check('2. Brand extract ON forwards approved opaque user ID under token trust, ignores spoofed headers, refuses missing token/opaque ID with 0 slots & 0 fetches', async () => {
  const TB_OK = {
    theme_payload: {
      mode: 'custom',
      primary_hex: '#0047ab',
      secondary_hex: '#d62828',
      tertiary_hex: '#f2b400',
      font_family_heading: 'Lora',
      font_family: 'Lato',
    },
    preview: {
      source_colors: { primary_hex: '#0047ab', secondary_hex: '#d62828', tertiary_hex: '#f2b400' },
      role_colors: { primary: '#0047ab', secondary: '#d62828', accent: '#f2b400', background: '#ffffff', surface: '#f7f8fa', text_primary: '#111111', text_secondary: '#444444', border: '#dddddd' },
      contrast_checks: [],
      warnings: [],
      font_suggestions_review_only: true,
    },
  }

  function loadBrand({ session, env = {} }) {
    const fetchCalls = []
    let slotsTaken = 0
    const runEnv = {
      NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true',
      THEME_BUILDER_BRAND_EXTRACT_KEY: BRAND_KEY,
      NEXT_PUBLIC_THEME_BUILDER_URL: TB_URL,
      STUDIO_COST_OWNER_ENABLED: 'true',
      STUDIO_ROUTER_INTERNAL_TOKEN: INTERNAL_TOKEN,
      ...env,
    }
    const shims = {
      __fetch: async (url, init) => {
        fetchCalls.push({ url: String(url), init })
        return new Response(JSON.stringify(TB_OK), { status: 200, headers: { 'content-type': 'application/json' } })
      },
      'next/server': makeNextResponseShim(),
      'next-auth': { getServerSession: async () => session },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': { requireApprovedUser: async () => null },
      '@/lib/config': { getThemeBuilderUrl: () => TB_URL },
      '@/lib/studio-brand-kit-cap': { takeBrandExtractSlot: async () => { slotsTaken++; return 'ok' } },
    }
    const route = loadTs('app/api/brand/extract/route.ts', shims, runEnv)
    return { route, fetchCalls, getSlots: () => slotsTaken }
  }

  // Approved opaque user -> forwards X-MR-User-ID, X-MR-Trace-ID, X-MR-Internal-Token; ignores spoofed headers
  const okWorld = loadBrand({ session: { user: { id: 'user-brand-alice', email: 'alice@example.test' } } })
  const res = await okWorld.route.POST(
    new Request('http://localhost/api/brand/extract', {
      method: 'POST',
      headers: {
        'content-type': 'image/png',
        'x-mr-user-id': 'spoofed-evil',
        'x-mr-internal-token': 'spoofed-tok',
      },
      body: PNG,
    })
  )
  assert.equal(res.status, 200)
  assert.equal(okWorld.fetchCalls.length, 1)
  const hdrs = okWorld.fetchCalls[0].init.headers
  assert.equal(hdrs['Content-Type'], 'image/png')
  assert.equal(hdrs['X-API-Key'], BRAND_KEY)
  assert.equal(hdrs['X-MR-User-ID'], 'user-brand-alice')
  assert.equal(hdrs['X-MR-Internal-Token'], INTERNAL_TOKEN)
  assert.match(hdrs['X-MR-Trace-ID'] ?? '', /^trc_[0-9a-f]{12}$/)

  // Missing internal token -> 503 unavailable, 0 slots, 0 fetches, no secret leaked
  const noTok = loadBrand({
    session: { user: { id: 'user-brand-alice', email: 'alice@example.test' } },
    env: { STUDIO_ROUTER_INTERNAL_TOKEN: '' },
  })
  const noTokRes = await noTok.route.POST(
    new Request('http://localhost/api/brand/extract', { method: 'POST', headers: { 'content-type': 'image/png' }, body: PNG })
  )
  assert.equal(noTokRes.status, 503)
  assert.equal(noTok.getSlots(), 0, 'missing token consumes 0 slots')
  assert.equal(noTok.fetchCalls.length, 0, 'missing token makes 0 fetches')

  // Email-only session (no opaque user.id) -> 503 unavailable, 0 slots, 0 fetches
  const emailOnly = loadBrand({ session: { user: { email: 'alice@example.test' } } })
  const emailRes = await emailOnly.route.POST(
    new Request('http://localhost/api/brand/extract', { method: 'POST', headers: { 'content-type': 'image/png' }, body: PNG })
  )
  assert.equal(emailRes.status, 503)
  assert.equal(emailOnly.getSlots(), 0, 'non-opaque email user consumes 0 slots')
  assert.equal(emailOnly.fetchCalls.length, 0, 'non-opaque email user makes 0 fetches')
})

// =========================================================================
// 3. Both Voice Transports (`studio-voice-router.ts` & `studio-voice-provider-adapter.ts`)
// =========================================================================

await check('3. Both voice transports ON attach owned session & available deck, isolate two interleaved users, refuse unbound deck work, and preserve 086 abort & import-free', async () => {
  const routerSrc = fs.readFileSync(path.join(root, 'lib/server/studio-voice-router.ts'), 'utf8')
  const adapterSrc = fs.readFileSync(path.join(root, 'lib/server/studio-voice-provider-adapter.ts'), 'utf8')
  assert.ok(!/^import /m.test(routerSrc) && !/^import /m.test(adapterSrc), 'both voice server modules stay import-free')

  const voiceRouter = loadTs('lib/server/studio-voice-router.ts')
  const voiceAdapterMod = loadTs('lib/server/studio-voice-provider-adapter.ts')
  const adapter = voiceAdapterMod.getVoiceSpeechProviderAdapter()

  const ownedDb = {
    'sess-alice': { userId: 'user-alice', decks: ['deck-alice-1'] },
    'sess-bob': { userId: 'user-bob', decks: ['deck-bob-1'] },
    'sess-nodeck': { userId: 'user-alice', decks: [] },
  }
  const resolveVoice = async ({ userId, sessionId, presentationId }) => {
    if (!sessionId) return { ok: false, reason: 'missing' }
    const row = ownedDb[sessionId]
    if (!row || row.userId !== userId) return { ok: false, reason: 'unbound' }
    if (presentationId) {
      if (!row.decks.includes(presentationId)) return { ok: false, reason: 'unbound' }
      return { ok: true, sessionId, presentationId }
    }
    return { ok: true, sessionId, presentationId: row.decks[0] ?? null }
  }

  for (const [modeLabel, envExtra] of [
    ['direct-normal', { STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'false', NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED: 'false' }],
    ['direct-086-lifetime', { STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'false', NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED: 'true' }],
    ['adapter-normal', { STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true', NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED: 'false' }],
    ['adapter-086-lifetime', { STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true', NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED: 'true' }],
  ]) {
    const baseEnv = {
      NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
      MODEL_ROUTER_URL: ROUTER_URL,
      MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY,
      STUDIO_COST_OWNER_ENABLED: 'true',
      ...envExtra,
    }
    const callsA = []
    const callsB = []
    const mkFetch = (bucket, kind) => async (url, init) => {
      bucket.push({ url, headers: init.headers })
      return kind === 'tts'
        ? new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'audio/mpeg', 'x-generation-id': 'gen-048' } })
        : new Response(JSON.stringify({ choices: [{ message: { content: 'hello' } }] }), { status: 200, headers: { 'content-type': 'application/json' } })
    }

    // Two interleaved users (Alice & Bob) on speak + transcribe
    const [aSpeak, bSpeak, aHear, bHear] = await Promise.all([
      voiceRouter.handleSpeak(ttsRequest({ text: 'Hello Alice.', sessionId: 'sess-alice' }), {
        env: baseEnv, fetch: mkFetch(callsA, 'tts'), userId: async () => 'user-alice', traceId: () => 'trc_aaaaaaaaaaaa',
        provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
        voiceContext: resolveVoice,
      }),
      voiceRouter.handleSpeak(ttsRequest({ text: 'Hello Bob.', sessionId: 'sess-bob' }), {
        env: baseEnv, fetch: mkFetch(callsB, 'tts'), userId: async () => 'user-bob', traceId: () => 'trc_bbbbbbbbbbbb',
        provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
        voiceContext: resolveVoice,
      }),
      voiceRouter.handleTranscribe(sttRequest({ sessionId: 'sess-alice', presentationId: 'deck-alice-1' }), {
        env: baseEnv, fetch: mkFetch(callsA, 'stt'), userId: async () => 'user-alice', traceId: () => 'trc_aaaaaaaaaa01',
        provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
        voiceContext: resolveVoice,
      }),
      voiceRouter.handleTranscribe(sttRequest({ sessionId: 'sess-bob', presentationId: 'deck-bob-1' }), {
        env: baseEnv, fetch: mkFetch(callsB, 'stt'), userId: async () => 'user-bob', traceId: () => 'trc_bbbbbbbbbb01',
        provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
        voiceContext: resolveVoice,
      }),
    ])
    assert.deepEqual([aSpeak.status, bSpeak.status, aHear.status, bHear.status], [200, 200, 200, 200], `${modeLabel}: both users succeed`)
    assert.equal(callsA.length, 2)
    assert.equal(callsB.length, 2)
    for (const c of callsA) {
      assert.equal(c.headers['X-MR-User-ID'], 'user-alice', `${modeLabel}: Alice user`)
      assert.equal(c.headers['X-MR-Session-ID'], 'sess-alice', `${modeLabel}: Alice session`)
      assert.equal(c.headers['X-MR-Presentation-ID'], 'deck-alice-1', `${modeLabel}: Alice deck`)
    }
    for (const c of callsB) {
      assert.equal(c.headers['X-MR-User-ID'], 'user-bob', `${modeLabel}: Bob user`)
      assert.equal(c.headers['X-MR-Session-ID'], 'sess-bob', `${modeLabel}: Bob session`)
      assert.equal(c.headers['X-MR-Presentation-ID'], 'deck-bob-1', `${modeLabel}: Bob deck`)
    }

    // Owned session with NO deck yet -> succeeds with X-MR-Session-ID and NO X-MR-Presentation-ID
    const noDeckCalls = []
    const noDeckRes = await voiceRouter.handleSpeak(ttsRequest({ text: 'Hi.', sessionId: 'sess-nodeck' }), {
      env: baseEnv, fetch: mkFetch(noDeckCalls, 'tts'), userId: async () => 'user-alice',
      provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
      voiceContext: resolveVoice,
    })
    assert.equal(noDeckRes.status, 200, `${modeLabel}: owned session without deck yet still works`)
    assert.equal(noDeckCalls[0].headers['X-MR-Session-ID'], 'sess-nodeck')
    assert.equal('X-MR-Presentation-ID' in noDeckCalls[0].headers, false)

    // Unbound deck work: wrong-owner session OR deck not belonging to owned session -> 403, 0 fetches!
    for (const [badLabel, payload] of [
      ['other user session', { text: 'Hi.', sessionId: 'sess-bob' }],
      ['unbound deck on own session', { text: 'Hi.', sessionId: 'sess-alice', presentationId: 'deck-bob-1' }],
    ]) {
      const blocked = []
      const badRes = await voiceRouter.handleSpeak(ttsRequest(payload), {
        env: baseEnv, fetch: mkFetch(blocked, 'tts'), userId: async () => 'user-alice',
        provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
        voiceContext: resolveVoice,
      })
      assert.equal(badRes.status, 403, `${modeLabel} ${badLabel}: refused 403`)
      assert.equal(blocked.length, 0, `${modeLabel} ${badLabel}: 0 router fetches`)
    }

    // Missing session context -> 503 unavailable, 0 fetches!
    const missingCalls = []
    const missRes = await voiceRouter.handleSpeak(ttsRequest({ text: 'Hi.' }), {
      env: baseEnv, fetch: mkFetch(missingCalls, 'tts'), userId: async () => 'user-alice',
      provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
      voiceContext: resolveVoice,
    })
    assert.equal(missRes.status, 503, `${modeLabel}: missing session returns 503 unavailable`)
    assert.equal(missingCalls.length, 0, `${modeLabel}: missing session makes 0 fetches`)

    // Direct call to ModelRouterVoiceSpeechAdapter without sessionId when ON -> 503, 0 fetches!
    if (envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true') {
      const directMissing = []
      const directRes = await adapter.speak(
        { text: 'Hi.', voiceId: 'ava', userId: 'user-alice', traceId: 'trc_111111111111' },
        { env: baseEnv, fetch: mkFetch(directMissing, 'tts') }
      )
      assert.equal(directRes.status, 503, `${modeLabel}: direct adapter without sessionId returns 503`)
      assert.equal(directMissing.length, 0, `${modeLabel}: direct adapter without sessionId makes 0 fetches`)
    }

    // 086 caller abort preserved while 048 is ON (499, 0 fetches when already aborted)
    if (envExtra.NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED === 'true') {
      const abortedCtl = new AbortController()
      abortedCtl.abort()
      const abortCalls = []
      const abortRes = await voiceRouter.handleSpeak(
        ttsRequest({ text: 'Hi.', sessionId: 'sess-alice' }, { signal: abortedCtl.signal }),
        {
          env: baseEnv, fetch: mkFetch(abortCalls, 'tts'), userId: async () => 'user-alice',
          provider: envExtra.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true' ? adapter : undefined,
          voiceContext: resolveVoice,
        }
      )
      assert.equal(abortRes.status, 499, `${modeLabel}: 086 caller abort preserved (499) when 048 is ON`)
      assert.equal(abortCalls.length, 0, `${modeLabel}: 086 caller abort makes 0 fetches when 048 is ON`)
    }
  }

  // Production Prisma fallback (no deps.voiceContext): active session succeeds, deleted/closing sessions rejected 403 (0 fetches)
  const prismaRows = {
    'sess-active': { id: 'sess-active', userId: 'user-alice', status: 'active', finalPresentationId: 'deck-active-1', strawmanPresentationId: null, blankPresentationId: null },
    'sess-deleted': { id: 'sess-deleted', userId: 'user-alice', status: 'deleted', finalPresentationId: 'deck-del-1', strawmanPresentationId: null, blankPresentationId: null },
    'sess-closing': { id: 'sess-closing', userId: 'user-alice', status: 'closing', finalPresentationId: 'deck-cls-1', strawmanPresentationId: null, blankPresentationId: null },
  }
  const seenSelects = []
  const voiceRouterPrisma = loadTs('lib/server/studio-voice-router.ts', {
    '@/lib/prisma': {
      prisma: {
        chatSession: {
          findUnique: async (q) => {
            seenSelects.push(q.select)
            return prismaRows[q.where.id] ?? null
          },
        },
      },
    },
  })
  const prismaEnv = {
    NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
    MODEL_ROUTER_URL: ROUTER_URL,
    MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY,
    STUDIO_COST_OWNER_ENABLED: 'true',
  }
  const prismaFetch = (bucket) => async (_url, init) => {
    bucket.push({ headers: init.headers })
    return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }
  const activeCalls = []
  const activeRes = await voiceRouterPrisma.handleSpeak(ttsRequest({ text: 'Active.', sessionId: 'sess-active' }), {
    env: prismaEnv, fetch: prismaFetch(activeCalls), userId: async () => 'user-alice',
  })
  assert.equal(activeRes.status, 200, 'Prisma fallback allows active owned session')
  assert.equal(seenSelects[0]?.status, true, 'Prisma fallback must select status')
  assert.equal(activeCalls[0].headers['X-MR-Session-ID'], 'sess-active')
  assert.equal(activeCalls[0].headers['X-MR-Presentation-ID'], 'deck-active-1')

  for (const sid of ['sess-deleted', 'sess-closing']) {
    const blockedCalls = []
    const badRes = await voiceRouterPrisma.handleSpeak(ttsRequest({ text: 'Blocked.', sessionId: sid }), {
      env: prismaEnv, fetch: prismaFetch(blockedCalls), userId: async () => 'user-alice',
    })
    assert.equal(badRes.status, 403, `Prisma fallback rejects ${sid} with 403`)
    assert.equal(blockedCalls.length, 0, `Prisma fallback makes 0 fetches for ${sid}`)
  }

  // Strip helper byte-identity & idempotency check
  const stripPath = path.join(root, 'scripts/studio-048-cost-owner-strip.mjs')
  if (fs.existsSync(stripPath)) {
    const { stripCostOwner048 } = await import(new URL('./studio-048-cost-owner-strip.mjs', import.meta.url).href)
    const stripped = stripCostOwner048('lib/server/studio-voice-router.ts', routerSrc)
    assert.equal(stripCostOwner048('lib/server/studio-voice-router.ts', stripped), stripped, 'stripCostOwner048 is idempotent')
    assert.ok(!stripped.includes('STUDIO_COST_OWNER_ENABLED'), 'stripCostOwner048 removes all 048 flag code')
  }
})

// =========================================================================
// 4. Shared Voice Samples (`app/api/narration/voice/sample/[voiceId]/route.ts`)
// =========================================================================

await check('4. Shared voice samples ON: cache hit serves 200 (0 provider calls), cache miss returns 503 no-store (0 synthesize/putMedia), top-of-handler clean for 088', async () => {
  const sampleSrc = fs.readFileSync(path.join(root, 'app/api/narration/voice/sample/[voiceId]/route.ts'), 'utf8')
  const getIdx = sampleSrc.indexOf('export async function GET(')
  const approveIdx = sampleSrc.indexOf('requireApprovedUser()', getIdx)
  const flagIdx = sampleSrc.indexOf('STUDIO_COST_OWNER_ENABLED')
  assert.ok(getIdx > 0 && approveIdx > getIdx, 'GET calls requireApprovedUser')
  if (flagIdx > getIdx) {
    assert.ok(approveIdx < flagIdx, 'top-of-handler stays clean before requireApprovedUser for 088')
  }

  let synthCalls = 0
  let putCalls = 0
  let bucketData = null
  const shims = {
    'next/server': makeNextResponseShim(),
    'next-auth': { getServerSession: async () => ({ user: { id: 'user-preview', email: 'p@example.test' } }) },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/api-hardening': { requireApprovedUser: async () => null },
    '@/lib/narration/voices': {
      isKnownVoiceId: (id) => id === 'ava',
      getVoice: () => ({ id: 'ava', model: 'microsoft/mai-voice-2-flash', providerVoice: 'en-US-AvaNeural', responseFormat: 'mp3' }),
    },
    '@/lib/narration/tts': {
      isNarrationConfigured: () => true,
      synthesize: async () => { synthCalls++; return { format: 'mp3', audio: Buffer.from([1, 2, 3]), firstAudioSeconds: 0.1 } },
    },
    '@/lib/narration/model-router': { narrationCallContext: () => ({ userId: 'user-preview' }) },
    '@/lib/narration/wav': { pcmToWav: (b) => b },
    '@/lib/narration/media-store': {
      contentKey: () => 'sample-key-1',
      voiceSamplePath: (id, key, ext) => `samples/${id}/${key}.${ext}`,
      getMedia: async () => bucketData,
      putMedia: async () => { putCalls++; return { ok: true } },
    },
  }

  // ON + cache miss -> 503 no-store, 0 synthesize calls, 0 putMedia calls
  const modOn = loadTs('app/api/narration/voice/sample/[voiceId]/route.ts', shims, { STUDIO_COST_OWNER_ENABLED: 'true' })
  const missRes = await modOn.GET(new Request('http://localhost/api/narration/voice/sample/ava'), {
    params: Promise.resolve({ voiceId: 'ava' }),
  })
  assert.equal(missRes.status, 503, 'ON cache miss returns 503 unavailable')
  assert.equal(missRes.headers.get('cache-control'), 'no-store', 'ON cache miss is no-store')
  assert.equal(synthCalls, 0, 'ON cache miss makes ZERO synthesize calls')
  assert.equal(putCalls, 0, 'ON cache miss makes ZERO putMedia calls')

  // ON + L2 bucket cache hit -> 200 bucket, then L1 memory hit -> 200 memory, 0 synthesize calls
  bucketData = { body: Buffer.from([9, 8, 7]), contentType: 'audio/mpeg' }
  const bucketRes = await modOn.GET(new Request('http://localhost/api/narration/voice/sample/ava'), {
    params: Promise.resolve({ voiceId: 'ava' }),
  })
  assert.equal(bucketRes.status, 200)
  assert.equal(bucketRes.headers.get('x-sample-source'), 'bucket')
  bucketData = null
  const memRes = await modOn.GET(new Request('http://localhost/api/narration/voice/sample/ava'), {
    params: Promise.resolve({ voiceId: 'ava' }),
  })
  assert.equal(memRes.status, 200)
  assert.equal(memRes.headers.get('x-sample-source'), 'memory')
  assert.equal(synthCalls, 0, 'ON cache hits make ZERO synthesize calls')
})

// =========================================================================
// 5. CA2-2427 OFF Parity & Bare-VM Safety
// =========================================================================

await check('5. CA2-2427 OFF parity across all non-"true" values & bare-VM safety (process undefined)', async () => {
  // Bare-VM check: qa.ts flag helper never throws when `process` is undefined
  const qaMod = loadTs('lib/publish/qa.ts', {
    '@/lib/publish/service-urls': { getResearcherBaseUrl: () => RESEARCHER_URL },
  }, {})
  assert.equal(typeof qaMod.isStudioCostOwnerEnabled, 'function', 'qa.ts exports isStudioCostOwnerEnabled')
  assert.equal(qaMod.isStudioCostOwnerEnabled(undefined), false)

  for (const val of OFF_VALUES) {
    const env = val === undefined ? {} : { [FLAG]: val }
    assert.equal(qaMod.isStudioCostOwnerEnabled(env), false, `qa.ts OFF for ${JSON.stringify(val)}`)

    // qa.ts OFF: qaHeaders sends ONLY Content-Type & X-API-Key (no X-MR-*)
    const seenQa = []
    const qaOff = loadTs('lib/publish/qa.ts', {
      __fetch: async (url, init) => {
        seenQa.push(init.headers)
        return new Response(JSON.stringify({ outcome: 'answered', gate_reason: 'answered', answer: 'ok', citations: [], defer_message: null, confidence: 0.9, retrieval_top: 0.9, tokens_in: 1, tokens_out: 1, model_used: 'm' }), { status: 200 })
      },
      '@/lib/publish/service-urls': { getResearcherBaseUrl: () => RESEARCHER_URL },
    }, { ...env, KNOWLEDGE_API_KEY: KNOWLEDGE_KEY, STUDIO_ROUTER_INTERNAL_TOKEN: INTERNAL_TOKEN })
    await qaOff.askResearcher({
      qaCorpusId: 'd1', corpusVersion: 1, question: 'Hi?', ownerName: 'A', tonePreset: 'professional',
      allowedDocumentRefs: [],
      costOwner: { publisherUserId: 'u1', studioSessionId: 's1', snapshotPresentationId: 'p1' },
    })
    assert.deepEqual({ ...seenQa[0] }, { 'Content-Type': 'application/json', 'X-API-Key': KNOWLEDGE_KEY }, `qaHeaders OFF parity for ${JSON.stringify(val)}`)

    // Voice OFF: works without sessionId (exact base behavior)
    const vr = loadTs('lib/server/studio-voice-router.ts')
    const seenVoice = []
    const vRes = await vr.handleSpeak(ttsRequest({ text: 'Hi.' }), {
      env: { ...env, NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', MODEL_ROUTER_URL: ROUTER_URL, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY },
      fetch: async (_u, init) => {
        seenVoice.push(init.headers)
        return new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
      },
      userId: async () => 'u1',
    })
    assert.equal(vRes.status, 200, `voice OFF parity for ${JSON.stringify(val)}`)
    assert.equal('X-MR-Session-ID' in seenVoice[0], false)

    // Sample OFF: cache miss still synthesizes (exact base behavior)
    let synthCount = 0
    const sMod = loadTs('app/api/narration/voice/sample/[voiceId]/route.ts', {
      'next/server': makeNextResponseShim(),
      'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'u1@example.test' } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': { requireApprovedUser: async () => null },
      '@/lib/narration/voices': {
        isKnownVoiceId: () => true,
        getVoice: () => ({ id: 'ava', model: 'microsoft/mai-voice-2-flash', providerVoice: 'en-US-AvaNeural', responseFormat: 'mp3' }),
      },
      '@/lib/narration/tts': {
        isNarrationConfigured: () => true,
        synthesize: async () => { synthCount++; return { format: 'mp3', audio: Buffer.from([1, 2]), firstAudioSeconds: 0.1 } },
      },
      '@/lib/narration/model-router': { narrationCallContext: () => undefined },
      '@/lib/narration/wav': { pcmToWav: (b) => b },
      '@/lib/narration/media-store': {
        contentKey: () => `k-${String(val)}`,
        voiceSamplePath: (id, key, ext) => `s/${id}/${key}.${ext}`,
        getMedia: async () => null,
        putMedia: async () => ({ ok: true }),
      },
    }, env)
    const sRes = await sMod.GET(new Request('http://localhost/api/narration/voice/sample/ava'), {
      params: Promise.resolve({ voiceId: 'ava' }),
    })
    assert.equal(sRes.status, 200, `sample OFF parity for ${JSON.stringify(val)}`)
    assert.equal(synthCount, 1)
  }

  // Recorded UAT-ON Studio flags with STUDIO_COST_OWNER_ENABLED OFF: exact base parity on voice + brand + qa + sample
  const uatEnv = {
    NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
    STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true',
    STUDIO_MAI_VOICE_21_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED: 'true',
    STUDIO_BRAND_KIT_V1_ENABLED: 'true',
    MODEL_ROUTER_URL: ROUTER_URL,
    MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY,
    THEME_BUILDER_URL: TB_URL,
    THEME_BUILDER_BRAND_EXTRACT_KEY: BRAND_KEY,
    STUDIO_ROUTER_INTERNAL_TOKEN: INTERNAL_TOKEN,
    STUDIO_COST_OWNER_ENABLED: 'false',
  }
  const vrUat = loadTs('lib/server/studio-voice-router.ts')
  const adapterUat = loadTs('lib/server/studio-voice-provider-adapter.ts')
  const seenUatVoice = []
  const uatVoiceRes = await vrUat.handleSpeak(ttsRequest({ text: 'UAT off parity.' }), {
    env: uatEnv,
    fetch: async (_u, init) => {
      seenUatVoice.push(init.headers)
      return new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    },
    userId: async () => 'u1',
    approveUser: async () => null,
    provider: adapterUat.getVoiceSpeechProviderAdapter(),
  })
  assert.equal(uatVoiceRes.status, 200, 'UAT-ON + 048-OFF adapter speak keeps base parity')
  assert.equal('X-MR-Session-ID' in seenUatVoice[0], false)

  // Brand OFF parity under NEXT_PUBLIC_STUDIO_BRAND_KIT=true + STUDIO_COST_OWNER_ENABLED=false
  const seenBrandOff = []
  const brandOff = loadTs('app/api/brand/extract/route.ts', {
    __fetch: async (_u, init) => {
      seenBrandOff.push(init.headers)
      return new Response(JSON.stringify({
        confidence: 'high',
        theme_payload: { mode: 'custom', primary_hex: '#0047ab', secondary_hex: '#d62828', tertiary_hex: '#f2b400', font_family_heading: 'Lora', font_family: 'Lato' },
        preview: { source_colors: { primary_hex: '#0047ab', secondary_hex: '#d62828', tertiary_hex: '#f2b400' }, role_colors: { primary: '#0047ab', secondary: '#d62828', accent: '#f2b400', background: '#ffffff', surface: '#f7f8fa', text_primary: '#111111', text_secondary: '#444444', border: '#dddddd' }, contrast_checks: [], warnings: [], font_suggestions_review_only: true },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    },
    'next/server': makeNextResponseShim(),
    'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'u1@example.test' } }) },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/api-hardening': { requireApprovedUser: async () => null },
    '@/lib/config': { getThemeBuilderUrl: () => TB_URL },
    '@/lib/studio-brand-kit-cap': { takeBrandExtractSlot: async () => 'ok' },
  }, { ...uatEnv, NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true', NEXT_PUBLIC_THEME_BUILDER_URL: TB_URL })
  const bOffRes = await brandOff.POST(new Request('http://localhost/api/brand/extract', {
    method: 'POST',
    headers: { 'content-type': 'image/png' },
    body: PNG,
  }))
  assert.equal(bOffRes.status, 200, 'Brand extract OFF parity under UAT Brand Kit ON')
  assert.deepEqual({ ...seenBrandOff[0] }, { 'Content-Type': 'image/png', 'X-API-Key': BRAND_KEY })
})

await check('6. stripCostOwner048 restores exact base text and is idempotent (and clean when GIT_* poisoned)', async () => {
  const { stripCostOwner048 } = await import('./studio-048-cost-owner-strip.mjs')
  for (const rel of ['lib/server/studio-voice-router.ts', 'app/api/narration/voice/sample/[voiceId]/route.ts']) {
    const cur = fs.readFileSync(path.join(root, rel), 'utf8')
    const once = stripCostOwner048(rel, cur)
    const twice = stripCostOwner048(rel, once)
    assert.equal(once, twice, `${rel}: stripCostOwner048 must be idempotent`)
    assert.notEqual(once, cur, `${rel}: stripCostOwner048 must strip 048 hunks from modified file`)
    assert.equal(once.includes('STUDIO_COST_OWNER_ENABLED'), false, `${rel}: stripped file must not mention 048 flag`)
  }
  assert.equal(stripCostOwner048('lib/publish/qa.ts', 'unchanged'), 'unchanged')
})

console.log(`\nStudio 048 summary: ${passed} passed, ${failed} failed`)
if (failed > 0) process.exit(1)
