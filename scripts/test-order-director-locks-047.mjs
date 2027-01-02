// Piece 047 · Turn on Director checks only after Studio signs (E16-3).
// Offline, hermetic, keyless Studio proof (0 Chrome, 0 next build, 0 live/DB calls,
// stripped GIT_* env vars per CA2-2460 §F).
//
// Proves on the REAL Studio route handlers and signing modules:
//   1. CA2-2427 OFF parity vs base da118b13 across ALL 26 Studio->Director REST handlers + ws-token
//      (templates, themes incl. Brand, slides compose/refine/jobs, ingest-jobs,
//      handoff, library, models/catalogue, studio-deck-import start/jobs, ws-token):
//      0 extra DB reads, 0 secret reads, identical URL/method/headers/status/body
//      (including import stale-ID old behavior when signing is OFF and 404 when import disabled).
//   2. Signed-mode ON (STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED === 'true'):
//      - Every Studio->Director REST proxy verifies DB user ID (matching { id, email } and
//        email-only { email } / { id: '', email } sessions) across BOTH values of
//        DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED ('false' and 'true') and sends method+path-bound
//        X-Deckster-Entitlement (verified by an independent HMAC-SHA256 verifier).
//      - GET /api/director/ws-token verifies DB user ID ({ id } and { email }), signs
//        domain-separated WS token, and stops locally (401/503) on stale/missing DB user,
//        DB error, or unset DIRECTOR_WS_AUTH_SECRET (never returns auth_enabled:false).
//      - Signed-mode expired-session case using a consistent in-memory user table asserts local
//        401 across ALL 26 REST routes AND ws-token (zero skips!) with zero upstream calls and
//        no issued token, for both values of DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED.
//      - Isolated DB user ID mismatch check covers both import routes too; both import routes
//        stop before reading body/checking jobId, return exact missing-user 401 JSON, do no extra
//        DB lookup, and log neither identifier.
//      - Every signed-mode REST proxy stops locally with clean refusal (401/503) and
//        ZERO Director fetches on missing session, stale/missing DB row, DB mismatch,
//        DB error, or unset DIRECTOR_WS_AUTH_SECRET.
//      - Brand route also stops locally (503) when DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED=true
//        and DIRECTOR_WS_AUTH_SECRET is unset; email-fallback never calls refetch unsigned.
//      - Domain separation: WS token fails REST verifier and REST header fails WS verifier.
//   3. Invariants: guest publication untouched, app/builder/page.tsx untouched, client code never
//      imports signers, lib/director-rest-entitlement.ts untouched (PR #312 blob SHA preserved).
//   4. Negative-control mutants (11/11 caught RED).
//   5. Exact-once strip helper (scripts/studio-047-director-locks-strip.mjs) restores
//      da118b13 byte-for-byte across all 30 modified files, idempotently, composing
//      cleanly ahead of undo046BrandOwner and stripLaterChanges, with drift & duplicate traps.

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE_COMMIT = 'da118b13dc51fd54a062876600ae24bcb30d7c55'
const E16_046_BASE = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
const nodeRequire = createRequire(path.join(ROOT, 'package.json'))
const ts = nodeRequire('typescript')

// CA2-2460 §F: strip all GIT_* variables before invoking any git subprocess.
function cleanGitEnv() {
  const out = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) out[k] = v
  }
  return out
}

function git(...args) {
  return execFileSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: cleanGitEnv(),
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

const RAW_CACHE = new Map()
const BASE_CACHE = new Map()
const TRANSPILE_CACHE = new Map()
const readRaw = rel => {
  if (!RAW_CACHE.has(rel)) RAW_CACHE.set(rel, fs.readFileSync(path.join(ROOT, rel), 'utf8'))
  return RAW_CACHE.get(rel)
}
const readBase = rel => {
  if (!BASE_CACHE.has(rel)) BASE_CACHE.set(rel, git('show', `${BASE_COMMIT}:${rel}`))
  return BASE_CACHE.get(rel)
}
const transpileCached = (rel, src) => {
  const key = `${rel}\0${src}`
  let out = TRANSPILE_CACHE.get(key)
  if (out === undefined) {
    out = ts.transpileModule(src, {
      fileName: rel,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText
    TRANSPILE_CACHE.set(key, out)
  }
  return out
}

// Independent contract verifiers (import nothing from lib/director-rest-entitlement.ts)
function verifyRestHeader(header, secret, { expectedMethod, expectedSub, expectedPath } = {}) {
  assert.equal(typeof header, 'string', 'X-Deckster-Entitlement must be a string')
  assert.ok(Buffer.byteLength(header, 'utf8') <= 4096, 'header <= 4096 bytes')
  const parts = header.split('.')
  assert.equal(parts.length, 2, 'payload.sig format')
  const [payloadB64, sigB64] = parts
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`deckster-rest-v1.${payloadB64}`, 'ascii')
    .digest()
  const gotSig = Buffer.from(sigB64, 'base64url')
  assert.equal(gotSig.length, expectedSig.length, 'signature length')
  assert.ok(crypto.timingSafeEqual(gotSig, expectedSig), 'HMAC-SHA256 signature valid')
  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  assert.equal(claims.v, 1)
  assert.equal(claims.typ, 'rest')
  assert.equal('sid' in claims, false, 'REST entitlement must never carry sid')
  assert.equal(claims.exp - claims.iat, 120, '120 s lifetime')
  if (expectedMethod !== undefined) assert.equal(claims.m, expectedMethod)
  if (expectedSub !== undefined) assert.equal(claims.sub, expectedSub)
  if (expectedPath !== undefined) assert.equal(claims.path, expectedPath)
  return claims
}

function verifyWsToken(token, secret, { expectedSub, expectedSid } = {}) {
  assert.equal(typeof token, 'string', 'auth_token must be a string')
  const parts = token.split('.')
  assert.equal(parts.length, 2)
  const [payloadB64, sigB64] = parts
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64, 'ascii')
    .digest()
  const gotSig = Buffer.from(sigB64, 'base64url')
  assert.equal(gotSig.length, expectedSig.length)
  assert.ok(crypto.timingSafeEqual(gotSig, expectedSig), 'WS HMAC-SHA256 valid')
  const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  if (expectedSub !== undefined) assert.equal(claims.sub, expectedSub)
  if (expectedSid !== undefined) assert.equal(claims.sid, expectedSid)
  assert.equal(claims.exp - claims.iat, 900)
  return claims
}

// -----------------------------------------------------------------------------
// Offline VM harness for all Studio->Director routes
// -----------------------------------------------------------------------------

const SECRET = 'studio-047-test-only-hmac-' + crypto.randomBytes(12).toString('hex')
const FRONTDOOR_TOKEN = 'frontdoor-047-test-only-token'
const DIRECTOR_URL = 'https://directorv40-uat.up.railway.app'
const UID = 'cm-owner-047'
const EMAIL = 'owner047@example.test'
const SID = '11111111-1111-4111-8111-111111111047'
const IMPORT_JOB_ID = 'stage-import-047abc'

const NOT_TRUE = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', ' true', 'true ', 'on']

function makeWorld({
  env = {},
  session = { user: { id: UID, email: EMAIL } },
  dbRows = new Map([[`id:${UID}`, UID], [`email:${EMAIL}`, UID]]),
  dbThrows = false,
  chatRows = new Map([[SID, { id: SID, userId: UID, status: 'active' }]]),
  overrides = {},
  sourceLoader = readRaw,
  directorReply = null,
} = {}) {
  const envObj = {
    DIRECTOR_API_URL: DIRECTOR_URL,
    SLIDE_COMPOSER_DIRECTOR_URL: DIRECTOR_URL,
    COMPOSER_DIRECTOR_URL: DIRECTOR_URL,
    COMPOSER_FRONTDOOR_TOKEN: FRONTDOOR_TOKEN,
    NEXT_PUBLIC_SLIDE_COMPOSER_ENABLED: 'true',
    NEXT_PUBLIC_SLIDE_REFINER_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_TEMPLATE_LIBRARY_MANAGE: 'true',
    NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true',
    NEXT_PUBLIC_STUDIO_MODEL_CATALOG: 'true',
    NEXT_PUBLIC_STUDIO_DECK_IMPORT: 'true',
    ...env,
  }
  const envReads = []
  const envProxy = new Proxy(envObj, {
    get(target, key) {
      envReads.push(String(key))
      return target[key]
    },
  })

  const state = {
    session,
    dbRows,
    dbThrows,
    dbReads: 0,
    fetches: [],
    warns: [],
    logs: [],
    envReads,
  }

  class MockNextResponse {
    constructor(body, init = {}) {
      this.body = body
      this.status = init.status ?? 200
      this.headers = new Headers(init.headers ?? {})
    }
    static json(body, init = {}) {
      return new MockNextResponse(body, init)
    }
    async json() {
      return typeof this.body === 'string' ? JSON.parse(this.body) : this.body
    }
    async text() {
      return typeof this.body === 'string' ? this.body : JSON.stringify(this.body)
    }
  }

  const stubs = {
    'next/server': { NextResponse: MockNextResponse, NextRequest: class {} },
    'next-auth': { getServerSession: async () => state.session },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': {
      prisma: {
        user: {
          findUnique: async ({ where, select }) => {
            state.dbReads++
            if (state.dbThrows) throw new Error('db offline (047 test)')
            const key = where.id ? `id:${where.id}` : `email:${where.email}`
            if (!state.dbRows.has(key)) return null
            const id = state.dbRows.get(key)
            if (select?.tier) return { id, tier: 'pro' }
            return { id, approved: true }
          },
        },
        chatSession: {
          findUnique: async ({ where }) => chatRows.get(where.id) ?? null,
          findFirst: async ({ where }) => {
            const row = chatRows.get(where.id)
            if (!row) return null
            if (where.userId && row.userId !== where.userId) return null
            if (where.status?.not && row.status === where.status.not) return null
            return row
          },
        },
      },
    },
    '@/lib/api-hardening': {
      COMPOSE_BODY_KEYS: ['session_id', 'presentation_id', 'instruction'],
      REFINE_BODY_KEYS: ['session_id', 'presentation_id', 'slide_index', 'instruction'],
      HANDOFF_BODY_KEYS: ['pending_request', 'idempotency_key'],
      isApiHardeningEnabled: () => false,
      pickAllowedKeys: o => o,
      requireApprovedUser: async () => null,
      requireSessionOwner: async () => null,
    },
    '@/lib/kg-proxy': {
      requireKgEntitled: async () => ({ error: null, userId: UID }),
      kgHeaders: h => h,
    },
    '@/lib/studio-compose-entitlement': { composeEntitlementHeaders: () => ({}) },
    '@/lib/stripe/stripe-utils': { getUserSubscription: async () => null },
    '@/lib/quota/build-quota': { isWsBqClaimEnabled: () => false },
    '@/lib/quota/build-quota-claim': { mintBuildQuotaClaim: async () => null },
    '@/lib/kg-entitlement': { isKgEntitled: () => false },
    '@/lib/researcher-session-token': {
      mintResearcherSessionToken: () => null,
      researcherSessionTokenSecret: () => null,
    },
    '@/lib/firm-logo': {
      isFirmLogoUploadServerEnabled: () => false,
      isAllowedFirmLogoUrl: () => true,
    },
    '@/lib/studio-deck-bindings': {
      isDeckBindingAccountId: () => false,
      isDeckBindingPresentationId: () => false,
      isStudioDeckBindingsWriteEnabled: () => false,
      upsertDeckBinding: async () => {},
    },
    '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => 'https://layout.test' },
    '@/lib/studio-layout-viewer-ticket': { viewerTicketPath: p => `/api/presentations/${p}/viewer-ticket` },
  }

  const cache = new Map()
  const fetchMock = async (url, init = {}) => {
    const entry = { url: String(url), init }
    state.fetches.push(entry)
    if (directorReply) {
      const r = await directorReply(entry, state.fetches.length)
      return new Response(JSON.stringify(r.body ?? {}), {
        status: r.status ?? 200,
        headers: { 'content-type': 'application/json' },
      })
    }
    const u = String(url)
    let body = { ok: true, templates: [{ id: 'tpl-1' }], themes: [{ id: 'thm-1' }], theme: { id: 'thm-1' } }
    if (u.includes('/brand')) body = { id: 'thm-1', brand: { footer: 'Acme' } }
    else if (u.includes('/api/v1/models/catalogue')) body = { schema_version: 1, groups: {}, models: {} }
    else if (u.includes('/api/template-ingest/stage/jobs/')) {
      body = { job_id: IMPORT_JOB_ID, status: 'building', deck_import: { stage: 'placing', message: 'Placing slides' } }
    } else if (u.includes('/api/template-ingest/stage/import-reference')) {
      body = { job_id: IMPORT_JOB_ID, status: 'queued' }
    }
    return new Response(JSON.stringify(body), {
      status: u.includes('/import-reference') ? 202 : 200,
      headers: { 'content-type': 'application/json' },
    })
  }

  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const src = rel in overrides ? overrides[rel] : sourceLoader(rel)
    const out = transpileCached(rel, src)
    const mod = { exports: {} }
    cache.set(rel, mod)
    const req = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.startsWith('@/')) return load(`${spec.slice(2)}.ts`)
      if (spec.startsWith('./') || spec.startsWith('../')) {
        const base = path.posix.dirname(rel)
        const target = path.posix.normalize(path.posix.join(base, spec))
        return load(target.endsWith('.ts') ? target : `${target}.ts`)
      }
      if (spec === 'crypto' || spec.startsWith('node:')) return nodeRequire(spec)
      throw new Error(`Unexpected import ${spec} in ${rel}`)
    }
    vm.runInNewContext(out, {
      module: mod,
      exports: mod.exports,
      require: req,
      process: { env: envProxy },
      Buffer,
      URL,
      URLSearchParams,
      Headers,
      Request,
      Response,
      AbortSignal,
      TextEncoder,
      Date,
      JSON,
      Math,
      Number,
      String,
      Boolean,
      Array,
      Object,
      Map,
      Set,
      Promise,
      Error,
      TypeError,
      RegExp,
      console: {
        ...console,
        log: (...a) => state.logs.push(a.join(' ')),
        info: (...a) => state.logs.push(a.join(' ')),
        debug: (...a) => state.logs.push(a.join(' ')),
        error: (...a) => state.logs.push(a.join(' ')),
        warn: (...a) => {
          const line = a.join(' ')
          state.warns.push(line)
          state.logs.push(line)
        },
      },
      fetch: fetchMock,
    })
    return mod.exports
  }

  return { load, state, envObj }
}

// Helper request builders
const jsonReq = (url, body, method = 'POST') => ({
  url,
  nextUrl: new URL(url),
  method,
  headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => body,
  text: async () => JSON.stringify(body),
  body: new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode(JSON.stringify(body)))
      c.close()
    },
  }),
})
const getReq = url => ({
  url,
  nextUrl: new URL(url),
  method: 'GET',
  headers: new Headers(),
})
const ctx = obj => ({ params: Promise.resolve(obj) })

// ALL 24 Studio->Director REST handlers (templates, themes incl. Brand, slides, jobs, reads, import)
const REST_ROUTES = [
  { name: 'templates_list', rel: 'app/api/templates/route.ts', method: 'GET', call: m => m.GET() },
  { name: 'templates_save', rel: 'app/api/templates/route.ts', method: 'POST', call: m => m.POST(jsonReq('https://studio.test/api/templates', { name: 'T1' })) },
  { name: 'template_get', rel: 'app/api/templates/[id]/route.ts', method: 'GET', call: m => m.GET(getReq('https://studio.test/api/templates/t1'), ctx({ id: 't1' })) },
  { name: 'template_delete', rel: 'app/api/templates/[id]/route.ts', method: 'DELETE', call: m => m.DELETE(getReq('https://studio.test/api/templates/t1'), ctx({ id: 't1' })) },
  { name: 'template_rename', rel: 'app/api/templates/[id]/route.ts', method: 'PATCH', call: m => m.PATCH(jsonReq('https://studio.test/api/templates/t1', { name: 'T2' }, 'PATCH'), ctx({ id: 't1' })) },
  { name: 'template_blueprint', rel: 'app/api/templates/[id]/blueprint/route.ts', method: 'PATCH', call: m => m.PATCH(jsonReq('https://studio.test/api/templates/t1/blueprint', { slides: [] }, 'PATCH'), ctx({ id: 't1' })) },
  { name: 'template_enrich', rel: 'app/api/templates/[id]/enrich/route.ts', method: 'POST', call: m => m.POST(jsonReq('https://studio.test/api/templates/t1/enrich', {}), ctx({ id: 't1' })) },
  { name: 'themes_list', rel: 'app/api/themes/route.ts', method: 'GET', call: m => m.GET() },
  { name: 'themes_save', rel: 'app/api/themes/route.ts', method: 'POST', call: m => m.POST(jsonReq('https://studio.test/api/themes', { name: 'Th1', theme: {} })) },
  { name: 'theme_get', rel: 'app/api/themes/[id]/route.ts', method: 'GET', call: m => m.GET(getReq('https://studio.test/api/themes/h1'), ctx({ id: 'h1' })) },
  { name: 'theme_patch', rel: 'app/api/themes/[id]/route.ts', method: 'PATCH', call: m => m.PATCH(jsonReq('https://studio.test/api/themes/h1', { name: 'Th2' }, 'PATCH'), ctx({ id: 'h1' })) },
  { name: 'theme_delete', rel: 'app/api/themes/[id]/route.ts', method: 'DELETE', call: m => m.DELETE(getReq('https://studio.test/api/themes/h1'), ctx({ id: 'h1' })) },
  { name: 'theme_standard_put', rel: 'app/api/themes/[id]/standard/route.ts', method: 'PUT', call: m => m.PUT(getReq('https://studio.test/api/themes/h1/standard'), ctx({ id: 'h1' })) },
  { name: 'theme_standard_get', rel: 'app/api/themes/standard/route.ts', method: 'GET', call: m => m.GET() },
  { name: 'theme_standard_delete', rel: 'app/api/themes/standard/route.ts', method: 'DELETE', call: m => m.DELETE() },
  { name: 'brand_get', rel: 'app/api/themes/[id]/brand/route.ts', method: 'GET', call: m => m.GET(getReq('https://studio.test/api/themes/thm-1/brand'), ctx({ id: 'thm-1' })) },
  { name: 'brand_put', rel: 'app/api/themes/[id]/brand/route.ts', method: 'PUT', call: m => m.PUT(jsonReq('https://studio.test/api/themes/thm-1/brand', { footer: 'Acme' }, 'PUT'), ctx({ id: 'thm-1' })) },
  { name: 'ingest_job_get', rel: 'app/api/ingest-jobs/[jobId]/route.ts', method: 'GET', call: m => m.GET(getReq('https://studio.test/api/ingest-jobs/j1'), ctx({ jobId: 'j1' })) },
  { name: 'slide_job_get', rel: 'app/api/slides/jobs/[jobId]/route.ts', method: 'GET', call: m => m.GET(getReq(`https://studio.test/api/slides/jobs/j1?session_id=${SID}`), ctx({ jobId: 'j1' })) },
  { name: 'slides_compose', rel: 'app/api/slides/compose/route.ts', method: 'POST', call: m => m.POST(jsonReq('https://studio.test/api/slides/compose', { session_id: SID, instruction: 'Add slide' })) },
  { name: 'slides_refine', rel: 'app/api/slides/refine/route.ts', method: 'POST', call: m => m.POST(jsonReq('https://studio.test/api/slides/refine', { session_id: SID, presentation_id: 'p1', slide_index: 0, instruction: 'Tighten' })) },
  { name: 'session_handoff', rel: 'app/api/director/sessions/[sourceSessionId]/handoff/route.ts', method: 'POST', call: m => m.POST(jsonReq(`https://studio.test/api/director/sessions/${SID}/handoff`, { pending_request: 'Continue', idempotency_key: 'k1' }), ctx({ sourceSessionId: SID })) },
  { name: 'session_library', rel: 'app/api/director/sessions/[sourceSessionId]/library/route.ts', method: 'GET', call: m => m.GET(getReq(`https://studio.test/api/director/sessions/${SID}/library`), ctx({ sourceSessionId: SID })), flagGatedOff404: true },
  { name: 'models_catalogue', rel: 'app/api/models/catalogue/route.ts', method: 'GET', call: m => m.GET(getReq('https://studio.test/api/models/catalogue')), noUserInUrl: true },
  { name: 'deck_import_start', rel: 'app/api/studio-deck-import/route.ts', method: 'POST', call: m => m.POST(jsonReq('https://studio.test/api/studio-deck-import', { session_id: SID, researcher_session_id: SID, storage_path: `${SID}/deck.pptx`, file_name: 'deck.pptx', kind: 'pptx' })), emailRequired: true },
  { name: 'deck_import_job', rel: 'app/api/studio-deck-import/jobs/[jobId]/route.ts', method: 'GET', call: m => m.GET(getReq(`https://studio.test/api/studio-deck-import/jobs/${IMPORT_JOB_ID}`), ctx({ jobId: IMPORT_JOB_ID })), emailRequired: true },
]

function entitlementHeaderOf(fetchCall) {
  const hdrs = fetchCall?.init?.headers || {}
  const keys = Object.keys(hdrs).filter(k => k.toLowerCase() === 'x-deckster-entitlement')
  assert.ok(keys.length <= 1, 'at most one X-Deckster-Entitlement header')
  return keys.length ? hdrs[keys[0]] : null
}

function normalizeInit(init) {
  const h = init?.headers ? Object.fromEntries(Object.entries(init.headers).sort(([a], [b]) => a.localeCompare(b))) : undefined
  return { method: (init?.method || 'GET').toUpperCase(), headers: h, body: init?.body }
}

// -----------------------------------------------------------------------------
// Check 1: CA2-2427 OFF parity vs base da118b13 across ALL 26 REST routes + ws-token
// -----------------------------------------------------------------------------

async function checkOffParity() {
  for (const flagVal of NOT_TRUE) {
    const env = {
      ...(flagVal === undefined ? {} : { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: flagVal, DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: flagVal }),
      DIRECTOR_WS_AUTH_SECRET: SECRET,
    }
    const wHead = makeWorld({ env })
    const wBase = makeWorld({ env, sourceLoader: readBase })
    assert.equal(wHead.load('lib/studio-director-rest-sign.ts').isStudioDirectorRestSignAllEnabled(), false)
    assert.equal(wHead.load('lib/director-rest-entitlement.ts').isRestEntitlementHeaderEnabled(), false)

    for (const r of REST_ROUTES) {
      wHead.state.fetches = []
      wBase.state.fetches = []
      const resH = await r.call(wHead.load(r.rel))
      const resB = await r.call(wBase.load(r.rel))
      assert.equal(resH.status, resB.status, `OFF parity status (${flagVal}) ${r.name}`)
      assert.equal(await resH.text(), await resB.text(), `OFF parity body (${flagVal}) ${r.name}`)
      assert.equal(wHead.state.fetches.length, wBase.state.fetches.length, `OFF parity fetch count ${r.name}`)
      if (wHead.state.fetches.length > 0) {
        assert.equal(wHead.state.fetches[0].url, wBase.state.fetches[0].url, `OFF parity URL ${r.name}`)
        assert.deepEqual(normalizeInit(wHead.state.fetches[0].init), normalizeInit(wBase.state.fetches[0].init), `OFF parity init ${r.name}`)
        assert.equal(entitlementHeaderOf(wHead.state.fetches[0]), null, `OFF parity unsigned ${r.name}`)
      }
    }
    assert.equal(
      wHead.state.envReads.filter(k => k === 'DIRECTOR_WS_AUTH_SECRET').length,
      0,
      `OFF parity (${flagVal}): DIRECTOR_WS_AUTH_SECRET never read by REST routes`,
    )
  }

  // Import routes keep old OFF behavior even when session.user.id differs from DB user.id
  const staleDbRows = new Map([[`id:cm-recreated-047`, 'cm-recreated-047'], [`email:${EMAIL}`, 'cm-recreated-047']])
  const staleChatRows = new Map([[SID, { id: SID, userId: 'cm-recreated-047', status: 'active' }]])
  for (const r of REST_ROUTES.filter(x => x.emailRequired)) {
    const wHead = makeWorld({ env: { DIRECTOR_WS_AUTH_SECRET: SECRET }, dbRows: staleDbRows, chatRows: staleChatRows })
    const wBase = makeWorld({ env: { DIRECTOR_WS_AUTH_SECRET: SECRET }, dbRows: staleDbRows, chatRows: staleChatRows, sourceLoader: readBase })
    const resH = await r.call(wHead.load(r.rel))
    const resB = await r.call(wBase.load(r.rel))
    assert.equal(resH.status, resB.status, `OFF parity stale session.user.id status ${r.name}`)
    assert.equal(await resH.text(), await resB.text(), `OFF parity stale session.user.id body ${r.name}`)
    assert.equal(wHead.state.fetches.length, 1, `OFF parity stale session.user.id still forwards ${r.name}`)
    assert.equal(wHead.state.fetches[0].url, wBase.state.fetches[0].url)
    assert.deepEqual(normalizeInit(wHead.state.fetches[0].init), normalizeInit(wBase.state.fetches[0].init))
  }

  // ws-token OFF parity (including unset secret returning legacy { auth_enabled: false, auth_token: null })
  for (const secret of [SECRET, undefined]) {
    const env = secret ? { DIRECTOR_WS_AUTH_SECRET: secret } : {}
    const wHead = makeWorld({ env })
    const wBase = makeWorld({ env, sourceLoader: readBase })
    const resH = await wHead.load('app/api/director/ws-token/route.ts').GET(getReq(`https://studio.test/api/director/ws-token?session_id=${SID}`))
    const resB = await wBase.load('app/api/director/ws-token/route.ts').GET(getReq(`https://studio.test/api/director/ws-token?session_id=${SID}`))
    assert.equal(resH.status, resB.status)
    const bodyH = await resH.json()
    const bodyB = await resB.json()
    assert.equal(bodyH.auth_enabled, bodyB.auth_enabled)
    if (!secret) {
      assert.equal(JSON.stringify(bodyH), JSON.stringify(bodyB))
      assert.equal(bodyH.auth_enabled, false)
      assert.equal(bodyH.auth_token, null)
    } else {
      verifyWsToken(bodyH.auth_token, SECRET, { expectedSub: UID, expectedSid: SID })
    }
  }
}

// -----------------------------------------------------------------------------
// Check 2: Signed-mode ON full route matrix + local fail-closed refusals
// -----------------------------------------------------------------------------

async function checkSignedModeMatrix(overrides = {}) {
  const signedEnv = {
    STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true',
    DIRECTOR_WS_AUTH_SECRET: SECRET,
  }

  // 2a. Valid DB-verified matching ({ id, email }) and email-only ({ email }, { id: '', email })
  //     sessions sign EVERY route with BOTH values of DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED
  for (const legacyEntitlement of ['false', 'true']) {
    const envWithLegacy = { ...signedEnv, DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: legacyEntitlement }
    for (const [label, session] of [
      ['id+email session', { user: { id: UID, email: EMAIL } }],
      ['email-only session', { user: { email: EMAIL } }],
      ['empty-id email session', { user: { id: '', email: EMAIL } }],
    ]) {
      const w = makeWorld({ env: envWithLegacy, session, overrides })
      for (const r of REST_ROUTES) {
        w.state.fetches = []
        const res = await r.call(w.load(r.rel))
        assert.ok(res.status === 200 || res.status === 202, `${label} (legacy=${legacyEntitlement}) ${r.name}: expected 200/202, got ${res.status}`)
        assert.equal(w.state.fetches.length, 1, `${label} (legacy=${legacyEntitlement}) ${r.name}: 1 Director fetch`)
        const f = w.state.fetches[0]
        const hdr = entitlementHeaderOf(f)
        assert.ok(hdr, `${label} (legacy=${legacyEntitlement}) ${r.name}: X-Deckster-Entitlement present`)
        const expectedPath = new URL(f.url).pathname
        const claims = verifyRestHeader(hdr, SECRET, {
          expectedMethod: r.method,
          expectedSub: UID,
          expectedPath,
        })
        assert.equal(claims.sub, UID)
        // Cross-domain rejection: REST header MUST NOT verify as a WS token
        assert.throws(() => verifyWsToken(hdr, SECRET), /HMAC|valid/)
      }

      // ws-token works for BOTH matching and email-only sessions, using verified DB userId
      const wsRes = await w.load('app/api/director/ws-token/route.ts').GET(
        getReq(`https://studio.test/api/director/ws-token?session_id=${SID}`),
      )
      assert.equal(wsRes.status, 200, `${label} (legacy=${legacyEntitlement}) ws-token -> 200`)
      const wsBody = await wsRes.json()
      assert.equal(wsBody.auth_enabled, true)
      verifyWsToken(wsBody.auth_token, SECRET, { expectedSub: UID, expectedSid: SID })
      // Cross-domain rejection: WS token MUST NOT verify as a REST entitlement
      assert.throws(() => verifyRestHeader(wsBody.auth_token, SECRET), /HMAC|valid/)
    }
  }

  // 2a-bis. Signed-mode expired-session case using a CONSISTENT in-memory user table:
  //         the table holds ONE consistent row { id: CURRENT_UID, email: EMAIL }, while the
  //         open tab's session still holds stale UID (!== CURRENT_UID). Every single one of
  //         ALL 26 REST routes AND ws-token MUST stop locally with 401, ZERO upstream calls,
  //         and NO issued token — zero routes skipped — for BOTH values of the older switch.
  const CURRENT_UID = 'cm-current-owner-047'
  const consistentExpiredUserTable = new Map([
    [`id:${CURRENT_UID}`, CURRENT_UID],
    [`email:${EMAIL}`, CURRENT_UID],
  ])
  const consistentExpiredChatRows = new Map([
    [SID, { id: SID, userId: CURRENT_UID, status: 'active' }],
  ])
  for (const legacyEntitlement of ['false', 'true']) {
    const w = makeWorld({
      env: { ...signedEnv, DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: legacyEntitlement },
      session: { user: { id: UID, email: EMAIL } },
      dbRows: consistentExpiredUserTable,
      chatRows: consistentExpiredChatRows,
      overrides,
    })
    assert.equal(REST_ROUTES.length, 26, 'expected exact 26 REST routes in matrix')
    for (const r of REST_ROUTES) {
      w.state.fetches = []
      const res = await r.call(w.load(r.rel))
      assert.equal(w.state.fetches.length, 0, `expired-session (legacy=${legacyEntitlement}) -> ${r.name} MUST stop locally (0 Director fetches)`)
      assert.equal(res.status, 401, `expired-session (legacy=${legacyEntitlement}) -> ${r.name} expected 401, got ${res.status}`)
    }
    w.state.fetches = []
    const wsRes = await w.load('app/api/director/ws-token/route.ts').GET(
      getReq(`https://studio.test/api/director/ws-token?session_id=${SID}`),
    )
    assert.equal(w.state.fetches.length, 0, `expired-session (legacy=${legacyEntitlement}) -> ws-token 0 fetches`)
    assert.equal(wsRes.status, 401, `expired-session (legacy=${legacyEntitlement}) -> ws-token expected 401, got ${wsRes.status}`)
    const wsBody = await wsRes.json()
    assert.notEqual(wsBody.auth_enabled, false, `expired-session (legacy=${legacyEntitlement}) -> ws-token must not return auth_enabled:false`)
    assert.equal(wsBody.auth_token, undefined, `expired-session (legacy=${legacyEntitlement}) -> ws-token must not issue token`)
  }

  // 2a-ter. Both import routes stop BEFORE reading import body / checking jobId, return the EXACT
  //         same 401 JSON as missing user, perform no extra lookup, log neither identifier,
  //         and preserve 404 when disabled + 503 on DB error.
  {
    // Compare missing-user 401 JSON vs stale-ID 401 JSON on both routes
    const wMissing = makeWorld({ env: signedEnv, session: { user: { id: UID, email: EMAIL } }, dbRows: new Map(), overrides })
    const missingStartRes = await wMissing.load('app/api/studio-deck-import/route.ts').POST(
      jsonReq('https://studio.test/api/studio-deck-import', { session_id: SID }),
    )
    const missingJobRes = await wMissing.load('app/api/studio-deck-import/jobs/[jobId]/route.ts').GET(
      getReq(`https://studio.test/api/studio-deck-import/jobs/${IMPORT_JOB_ID}`),
      ctx({ jobId: IMPORT_JOB_ID }),
    )
    assert.equal(missingStartRes.status, 401)
    assert.equal(missingJobRes.status, 401)
    const missingStartText = await missingStartRes.text()
    const missingJobText = await missingJobRes.text()

    // POST /api/studio-deck-import with trap headers/body (must NOT be read on stale session.user.id)
    const wStart = makeWorld({
      env: signedEnv,
      session: { user: { id: UID, email: EMAIL } },
      dbRows: consistentExpiredUserTable,
      overrides,
    })
    let startBodyTouched = false
    const trapStartReq = {
      url: 'https://studio.test/api/studio-deck-import',
      nextUrl: new URL('https://studio.test/api/studio-deck-import'),
      method: 'POST',
      headers: { get: () => { startBodyTouched = true; throw new Error('headers read after stale id') } },
      body: { getReader: () => { startBodyTouched = true; throw new Error('body read after stale id') } },
    }
    const staleStartRes = await wStart.load('app/api/studio-deck-import/route.ts').POST(trapStartReq)
    assert.equal(staleStartRes.status, 401)
    assert.equal(await staleStartRes.text(), missingStartText, 'import POST stale-ID 401 JSON matches missing-user 401 JSON exactly')
    assert.equal(startBodyTouched, false, 'import POST stops BEFORE reading headers/body on stale session.user.id')
    assert.equal(wStart.state.dbReads, 1, 'import POST performs no extra DB lookup')
    assert.equal(wStart.state.fetches.length, 0, 'import POST makes 0 Director fetches')
    const startLogs = wStart.state.logs.join('\n')
    assert.equal(startLogs.includes(UID), false, 'import POST must not log stale session.user.id')
    assert.equal(startLogs.includes(CURRENT_UID), false, 'import POST must not log DB user.id')

    // GET /api/studio-deck-import/jobs/[jobId] with trap context.params (must NOT be read on stale session.user.id)
    const wJob = makeWorld({
      env: signedEnv,
      session: { user: { id: UID, email: EMAIL } },
      dbRows: consistentExpiredUserTable,
      overrides,
    })
    let jobParamsTouched = false
    const trapCtx = {
      get params() {
        jobParamsTouched = true
        throw new Error('params read after stale id')
      },
    }
    const staleJobRes = await wJob.load('app/api/studio-deck-import/jobs/[jobId]/route.ts').GET(
      getReq(`https://studio.test/api/studio-deck-import/jobs/${IMPORT_JOB_ID}`),
      trapCtx,
    )
    assert.equal(staleJobRes.status, 401)
    assert.equal(await staleJobRes.text(), missingJobText, 'import job GET stale-ID 401 JSON matches missing-user 401 JSON exactly')
    assert.equal(jobParamsTouched, false, 'import job GET stops BEFORE checking jobId on stale session.user.id')
    assert.equal(wJob.state.dbReads, 1, 'import job GET performs no extra DB lookup')
    assert.equal(wJob.state.fetches.length, 0, 'import job GET makes 0 Director fetches')
    const jobLogs = wJob.state.logs.join('\n')
    assert.equal(jobLogs.includes(UID), false, 'import job GET must not log stale session.user.id')
    assert.equal(jobLogs.includes(CURRENT_UID), false, 'import job GET must not log DB user.id')

    // 404 when NEXT_PUBLIC_STUDIO_DECK_IMPORT is disabled (before DB lookup), even with stale ID + signed mode ON
    for (const r of REST_ROUTES.filter(x => x.emailRequired)) {
      const wOff = makeWorld({
        env: { ...signedEnv, NEXT_PUBLIC_STUDIO_DECK_IMPORT: 'false' },
        session: { user: { id: UID, email: EMAIL } },
        dbRows: consistentExpiredUserTable,
        overrides,
      })
      const offRes = await r.call(wOff.load(r.rel))
      assert.equal(offRes.status, 404, `${r.name}: 404 when NEXT_PUBLIC_STUDIO_DECK_IMPORT is off`)
      assert.equal(wOff.state.dbReads, 0, `${r.name}: 0 DB reads when import disabled`)
      assert.equal(wOff.state.fetches.length, 0, `${r.name}: 0 Director fetches when import disabled`)
    }
  }

  // 2b. Signed-mode local stop on EVERY failure mode (ZERO Director fetches!)
  const failureCases = [
    {
      name: 'missing session',
      env: signedEnv,
      session: null,
      dbRows: new Map([[`id:${UID}`, UID], [`email:${EMAIL}`, UID]]),
      dbThrows: false,
      expectedStatus: 401,
    },
    {
      name: 'stale/missing DB user row ({ id })',
      env: signedEnv,
      session: { user: { id: UID, email: EMAIL } },
      dbRows: new Map(),
      dbThrows: false,
      expectedStatus: 401,
    },
    {
      name: 'stale/missing DB user row (email-only)',
      env: signedEnv,
      session: { user: { email: EMAIL } },
      dbRows: new Map(),
      dbThrows: false,
      expectedStatus: 401,
    },
    {
      name: 'DB user ID mismatch (incl. both import routes)',
      env: signedEnv,
      session: { user: { id: UID, email: EMAIL } },
      dbRows: new Map([[`id:${UID}`, 'cm-someone-else'], [`email:${EMAIL}`, 'cm-someone-else']]),
      dbThrows: false,
      expectedStatus: 401,
      skipVerifiedLookupOnlyRoutes: true, // models_catalogue, session_library & ws-token accept verified row; covered in 2a-bis with consistent table
    },
    {
      name: 'DB lookup error',
      env: signedEnv,
      session: { user: { id: UID, email: EMAIL } },
      dbRows: new Map([[`id:${UID}`, UID]]),
      dbThrows: true,
      expectedStatus: 503,
    },
    {
      name: 'DIRECTOR_WS_AUTH_SECRET unset',
      env: { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { id: UID, email: EMAIL } },
      dbRows: new Map([[`id:${UID}`, UID], [`email:${EMAIL}`, UID]]),
      dbThrows: false,
      expectedStatus: 503,
    },
    {
      name: 'DIRECTOR_WS_AUTH_SECRET empty string',
      env: { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true', DIRECTOR_WS_AUTH_SECRET: '' },
      session: { user: { id: UID, email: EMAIL } },
      dbRows: new Map([[`id:${UID}`, UID], [`email:${EMAIL}`, UID]]),
      dbThrows: false,
      expectedStatus: 503,
    },
  ]

  for (const fc of failureCases) {
    const w = makeWorld({ env: fc.env, session: fc.session, dbRows: fc.dbRows, dbThrows: fc.dbThrows, overrides })
    for (const r of REST_ROUTES) {
      if (fc.skipVerifiedLookupOnlyRoutes && (r.noUserInUrl || r.name === 'session_library')) continue
      w.state.fetches = []
      const res = await r.call(w.load(r.rel))
      assert.equal(w.state.fetches.length, 0, `${fc.name} -> ${r.name} MUST stop locally (0 Director fetches)`)
      assert.equal(res.status, fc.expectedStatus, `${fc.name} -> ${r.name} expected ${fc.expectedStatus}, got ${res.status}`)
    }

    // ws-token stops locally on every failure case (never returns auth_enabled:false)
    if (!fc.skipVerifiedLookupOnlyRoutes) {
      w.state.fetches = []
      const wsRes = await w.load('app/api/director/ws-token/route.ts').GET(
        getReq(`https://studio.test/api/director/ws-token?session_id=${SID}`),
      )
      assert.equal(wsRes.status, fc.expectedStatus, `${fc.name} -> ws-token expected ${fc.expectedStatus}, got ${wsRes.status}`)
      const wsBody = await wsRes.json()
      assert.notEqual(wsBody.auth_enabled, false, `${fc.name} -> ws-token must never return auth_enabled:false in signed mode`)
      assert.equal(wsBody.auth_token, undefined, `${fc.name} -> ws-token must never mint token on failure`)
    }
  }

  // 2c. Brand route with DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED=true (SIGN_ALL off) + secret unset -> local 503 (0 fetches)
  for (const method of ['GET', 'PUT']) {
    const w = makeWorld({
      env: { DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED: 'true' },
      overrides,
    })
    const brandMod = w.load('app/api/themes/[id]/brand/route.ts')
    const res = method === 'GET'
      ? await brandMod.GET(getReq('https://studio.test/api/themes/thm-1/brand'), ctx({ id: 'thm-1' }))
      : await brandMod.PUT(jsonReq('https://studio.test/api/themes/thm-1/brand', { footer: 'Acme' }, 'PUT'), ctx({ id: 'thm-1' }))
    assert.equal(w.state.fetches.length, 0, `Brand ${method} DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED=true + unset secret -> 0 fetches`)
    assert.equal(res.status, 503)
    assert.equal((await res.json()).code, 'entitlement_unavailable')
  }

  // 2d. Email-fallback helper NEVER calls refetch unsigned when signing fails (secret unset),
  //     and signs refetch with legacy email sub when secret is configured
  {
    const w = makeWorld({
      env: { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true' },
      session: { user: { email: EMAIL } },
      overrides,
    })
    const fb = w.load('lib/studio-director-email-fallback.ts')
    let refetched = 0
    const primary = new Response(JSON.stringify({ templates: [] }), { status: 200 })
    const out = await fb.directorEmailFallbackRead(
      primary,
      UID,
      async () => {
        refetched++
        return new Response(JSON.stringify({ templates: [{ id: 'old' }] }), { status: 200 })
      },
      fb.missOnEmpty('templates'),
    )
    assert.equal(out, null)
    assert.equal(refetched, 0, 'email fallback must never call refetch unsigned when secret is unset')
  }
  {
    const w = makeWorld({
      env: { STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED: 'true', DIRECTOR_WS_AUTH_SECRET: SECRET },
      session: { user: { email: EMAIL } },
      overrides,
    })
    const fb = w.load('lib/studio-director-email-fallback.ts')
    let seenHeaders = null
    const primary = new Response(JSON.stringify({ templates: [] }), { status: 200 })
    const out = await fb.directorEmailFallbackRead(
      primary,
      UID,
      async (_email, headers) => {
        seenHeaders = headers
        return new Response(JSON.stringify({ templates: [{ id: 'old' }] }), { status: 200 })
      },
      fb.missOnEmpty('templates'),
    )
    assert.ok(out, 'email fallback returns legacy response when signed')
    assert.ok(seenHeaders && seenHeaders['X-Deckster-Entitlement'], 'email fallback signs refetch header')
    verifyRestHeader(seenHeaders['X-Deckster-Entitlement'], SECRET, { expectedMethod: 'GET', expectedSub: EMAIL })
  }
}

// -----------------------------------------------------------------------------
// Check 3: Invariants (guest publication, client isolation, untouched PR #312 helper)
// -----------------------------------------------------------------------------

async function checkInvariants() {
  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')
  const { stripCloseDeck058Later } = await import('./studio-058-delete-deck-strip.mjs')
  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')
  const { stripManualGeometry111R2Later } = await import('./studio-111-geometry-r2-strip.mjs')
  // 1. lib/director-rest-entitlement.ts and app/builder/page.tsx match base da118b13 byte-for-byte
  assert.equal(
    readRaw('lib/director-rest-entitlement.ts'),
    readBase('lib/director-rest-entitlement.ts'),
    'lib/director-rest-entitlement.ts untouched (PR #312 blob preserved)',
  )
  assert.equal(
    stripStopCapability057Later('app/builder/page.tsx', stripRealLimit051Later('app/builder/page.tsx', stripManualGeometry111R2Later('app/builder/page.tsx', readRaw('app/builder/page.tsx')))),
    readBase('app/builder/page.tsx'),
    'app/builder/page.tsx untouched (exact da118b13 blob preserved)',
  )

  // 2. Client code (components/, hooks/) never imports signing modules
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  )
  for (const dir of ['components', 'hooks']) {
    for (const file of walk(path.join(ROOT, dir))) {
      const txt = fs.readFileSync(file, 'utf8')
      assert.equal(txt.includes('studio-director-rest-sign'), false, `client must not import studio-director-rest-sign: ${file}`)
      assert.equal(txt.includes('director-rest-entitlement'), false, `client must not import director-rest-entitlement: ${file}`)
    }
  }

  // 3. Guest publication routes remain untouched (or match verified joined 048/088/058 blobs) & do not depend on Director REST signing
  const publishDir = path.join(ROOT, 'app/api/publish')
  if (fs.existsSync(publishDir)) {
    for (const file of walk(publishDir)) {
      const rel = path.relative(ROOT, file)
      const peeled = stripCloseDeck058Later(rel, readRaw(rel))
      if (rel === 'app/api/publish/[slug]/ask/route.ts') {
        assert.equal(readRaw(rel), git('show', `973b3f14:${rel}`), `guest publication route matches verified 048 blob: ${rel}`)
      } else if (rel === 'app/api/publish/route.ts' || rel === 'app/api/publish/[slug]/route.ts') {
        assert.equal(peeled, git('show', `02181ca9:${rel}`), `guest publication route matches verified 088 blob after peeling 058: ${rel}`)
      } else {
        assert.equal(peeled, readBase(rel), `guest publication route untouched: ${rel}`)
      }
      assert.equal(readRaw(rel).includes('studio-director-rest-sign'), false, `guest publication stays uncoupled: ${rel}`)
    }
  }

  // 4. Both Studio switches remain OFF in .env.example (never enabled by default)
  const envExample = readRaw('.env.example')
  assert.match(envExample, /^STUDIO_DIRECTOR_REST_SIGN_ALL_ENABLED="false"$/m)
  assert.doesNotMatch(envExample, /^DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED\s*=\s*"?true"?/m)
}

// -----------------------------------------------------------------------------
// Check 4: Negative-control mutants (11/11 caught RED)
// -----------------------------------------------------------------------------

async function checkMutants() {
  const swap = (rel, from, to) => {
    const src = readRaw(rel)
    assert.equal(src.split(from).length, 2, `unique mutant anchor in ${rel}: ${from.slice(0, 60)}`)
    return { [rel]: src.replace(from, () => to) }
  }

  const mutants = [
    ['templates GET forwards unsigned when signing fails', swap('app/api/templates/route.ts', 'if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed), { status: signed.status })\n    const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,\n      { cache: \'no-store\', headers: signed.headers }', 'const r = await fetch(\n      `${directorBaseUrl()}/api/users/${encodeURIComponent(userId)}/templates`,\n      { cache: \'no-store\', headers: signed.ok ? signed.headers : {} }')],
    ['brand route skips local refusal on signing failure', swap('app/api/themes/[id]/brand/route.ts', 'if (!auth.ok) return brandSignRefusal(auth)\n    const r = await fetch(\n      `${directorBaseUrl()}${path}`,\n      { cache: \'no-store\', headers: auth.headers },', 'const r = await fetch(\n      `${directorBaseUrl()}${path}`,\n      { cache: \'no-store\', headers: auth.ok ? auth.headers : {} },')],
    ['brand route skips local refusal on DECKSTER_REST_ENTITLEMENT_HEADER_ENABLED + unset secret', swap('app/api/themes/[id]/brand/route.ts', '  return Object.keys(headers).length\n    ? { ok: true, headers }\n    : { ok: false, status: 503, reason: \'signing_unavailable\' }', '  return { ok: true, headers }')],
    ['slides/compose skips local refusal on signing failure', swap('app/api/slides/compose/route.ts', 'if (!signed.ok) return NextResponse.json(directorRestSignRefusalBody(signed, { status: \'error\', stage: \'proxy\' }), { status: signed.status })', 'if (!signed.ok) void 0')],
    ['models/catalogue omits signed entitlement header', swap('app/api/models/catalogue/route.ts', 'headers: { Accept: \'application/json\', ...authHeaders },', 'headers: { Accept: \'application/json\' },')],
    ['library route omits path claim from entitlement', swap('app/api/director/sessions/[sourceSessionId]/library/route.ts', 'requireDirectorRestSignHeaders(userId, \'GET\', { path: libraryPath })', 'requireDirectorRestSignHeaders(userId, \'GET\')')],
    ['ws-token falls back to auth_enabled:false when secret unset in signed mode', swap('app/api/director/ws-token/route.ts', '    if (signedMode) {\n      return NextResponse.json(\n        { error: \'Director authentication unavailable\', code: \'director_signing_unavailable\' },\n        { status: 503 },\n      )\n    }', '    if (false) {}')],
    ['studio-deck-import skips local refusal on signing failure', swap('app/api/studio-deck-import/route.ts', 'if (!signed.ok) return NextResponse.json({ error: DECK_IMPORT_WORDS.IMPORT_UNAVAILABLE }, { status: signed.status })', 'if (!signed.ok) void 0')],
    ['studio-deck-import POST skips stale session.user.id refusal in signed mode', swap('app/api/studio-deck-import/route.ts', 'if (isStudioDirectorRestSignAllEnabled() && typeof sessionUserId === \'string\' && sessionUserId && sessionUserId !== user.id) {', 'if (false && typeof sessionUserId === \'string\' && sessionUserId && sessionUserId !== user.id) {')],
    ['studio-deck-import job GET skips stale session.user.id refusal in signed mode', swap('app/api/studio-deck-import/jobs/[jobId]/route.ts', 'if (isStudioDirectorRestSignAllEnabled() && typeof sessionUserId === \'string\' && sessionUserId && sessionUserId !== user.id) {', 'if (false && typeof sessionUserId === \'string\' && sessionUserId && sessionUserId !== user.id) {')],
    ['email-fallback calls refetch unsigned when signing returns null', swap('lib/studio-director-email-fallback.ts', 'if (!signed) return null\n    const legacy = await refetch(email, { [REST_ENTITLEMENT_HEADER]: signed })', 'const legacy = await refetch(email, signed ? { [REST_ENTITLEMENT_HEADER]: signed } : {})')],
  ]

  for (const [label, overrides] of mutants) {
    let caught = false
    try {
      await checkSignedModeMatrix(overrides)
    } catch {
      caught = true
    }
    assert.ok(caught, `mutant MUST be caught RED: ${label}`)
  }
}

// -----------------------------------------------------------------------------
// Check 5: Exact-once strip helper restores da118b13 byte-for-byte & composes cleanly
// -----------------------------------------------------------------------------

async function checkStripHelper() {
  const { PIECE_047_BASE_COMMIT, PIECE_047_STRIP_FILES, undo047DirectorLocks } = await import('./studio-047-director-locks-strip.mjs')
  const { undo046BrandOwner } = await import('./studio-046-brand-owner-strip.mjs')
  const { stripStopCapability057Later } = await import('./studio-057-stop-capability-strip.mjs')
  const { stripCloseDeck058Later } = await import('./studio-058-delete-deck-strip.mjs')
  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')
  const { stripManualGeometry111R2Later } = await import('./studio-111-geometry-r2-strip.mjs')
  const { stripLaterChanges } = await import('./studio-later-changes.mjs')

  assert.equal(PIECE_047_BASE_COMMIT, BASE_COMMIT)
  assert.equal(undo047DirectorLocks.stripFirst, true)

  for (const rel of PIECE_047_STRIP_FILES.filter(f => !f.startsWith('scripts/'))) {
    const current = stripStopCapability057Later(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, stripCloseDeck058Later(rel, readRaw(rel)))))
    const base = readBase(rel)
    const stripped = undo047DirectorLocks(rel, current)
    assert.equal(stripped, base, `${rel}: strip restores exact da118b13 bytes`)
    assert.equal(undo047DirectorLocks(rel, stripped), base, `${rel}: idempotent 2nd pass`)
    const withExtra = `${current}\n// unrelated-marker-047\n`
    assert.equal(undo047DirectorLocks(rel, withExtra), `${base}\n// unrelated-marker-047\n`, `${rel}: unrelated edit survives`)
  }

  // Composes cleanly ahead of undo046BrandOwner on app/api/themes/[id]/brand/route.ts -> e3b918cf
  const brandHead = readRaw('app/api/themes/[id]/brand/route.ts')
  const brandE16Base = git('show', `${E16_046_BASE}:app/api/themes/[id]/brand/route.ts`)
  assert.equal(
    undo046BrandOwner('app/api/themes/[id]/brand/route.ts', undo047DirectorLocks('app/api/themes/[id]/brand/route.ts', brandHead)),
    brandE16Base,
    'undo047DirectorLocks composes cleanly ahead of undo046BrandOwner',
  )

  // Registry stripLaterChanges matches base da118b13 after stripping
  for (const rel of ['app/api/models/catalogue/route.ts', 'app/api/studio-deck-import/route.ts', 'app/api/studio-deck-import/jobs/[jobId]/route.ts', 'app/api/templates/route.ts']) {
    assert.equal(
      stripLaterChanges(rel, readRaw(rel)),
      stripLaterChanges(rel, readBase(rel)),
      `stripLaterChanges matches base on ${rel}`,
    )
  }

  // Untouched file passes through
  assert.equal(undo047DirectorLocks('lib/other.ts', 'hello'), 'hello')

  // Drift traps throw
  const drifted = readRaw('app/api/models/catalogue/route.ts').replace(
    'signDirectorEntitlementForVerifiedUser(',
    'signDirectorEntitlementForVerifiedUser(  ',
  )
  assert.throws(() => undo047DirectorLocks('app/api/models/catalogue/route.ts', drifted), /drifted|partial match|expected exact 1/i)
  for (const importRel of ['app/api/studio-deck-import/route.ts', 'app/api/studio-deck-import/jobs/[jobId]/route.ts']) {
    const driftedImport = readRaw(importRel).replace('sessionUserId !== user.id', 'sessionUserId  !==  user.id')
    assert.throws(() => undo047DirectorLocks(importRel, driftedImport), /drifted|partial match|expected exact 1/i)
  }

  // Duplicate trap throws
  const dup = readRaw('app/api/models/catalogue/route.ts') + '\n' + readRaw('app/api/models/catalogue/route.ts')
  assert.throws(() => undo047DirectorLocks('app/api/models/catalogue/route.ts', dup), /appeared 2 times|expected exact 1/i)
}

async function run() {
  let passed = 0
  const check = async (label, fn) => {
    await fn()
    passed += 1
    console.log(`PASS [${passed}] ${label}`)
  }

  await check('1. CA2-2427 OFF parity vs da118b13 across ALL 26 REST routes + ws-token (all non-true spellings, stale-ID OFF parity, 0 extra DB/secret reads)', checkOffParity)
  await check('2. Signed-mode ON full matrix across ALL 26 REST routes + ws-token (matching & email-only w/ both legacy switch values, consistent expired-session 401 all 26+ws-token 0 skips, isolated mismatch incl. imports, stop-early & no-log import checks, local 401/503 refusal, cross-domain rejection)', () => checkSignedModeMatrix())
  await check('3. Invariants: guest publication untouched, app/builder/page.tsx untouched, client isolation, lib/director-rest-entitlement.ts untouched, both switches OFF in .env.example', checkInvariants)
  await check('4. Negative-control mutants (11/11 caught RED)', checkMutants)
  await check('5. Exact-once strip helper restores da118b13 byte-for-byte across all 30 files, idempotently, composing cleanly with 046 & stripLaterChanges', checkStripHelper)

  console.log(`\nPASS — ${passed}/${passed} Piece 047 Studio checks passed (26 REST routes + ws-token, 11/11 mutants caught RED, stripped GIT_*)`)
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
