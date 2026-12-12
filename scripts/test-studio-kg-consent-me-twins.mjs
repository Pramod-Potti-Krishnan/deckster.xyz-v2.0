/**
 * Offline unit, CA-29 strip parity, H2 log-hygiene, TRUTH-2 Carry 3 / !307 erase-scope,
 * and 7-mutant suite for CARD-KG-STUDIO-CALLER-AND-CONSENT-UI (L7 Card 2 Part 2, Rev 1.1).
 *
 * Strictly $0 offline, 0 skips, 0 network calls, 0 secrets.
 */

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import vm from 'node:vm'
import {
  KG_CONSENT_ME_TWINS_BASE_COMMIT,
  KG_CONSENT_ME_TWINS_CLIENT_FLAG,
  KG_CONSENT_ME_TWINS_ENV_BLOCK,
  KG_CONSENT_ME_TWINS_REVERSE_HUNKS,
  KG_CONSENT_ME_TWINS_SCOPE_FILES,
  KG_CONSENT_ME_TWINS_SERVER_FLAG,
  stripKgConsentMeTwins,
} from './studio-kg-consent-me-twins-strip.mjs'
import { LATER_STRIPS, stripLaterChanges } from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const BASE = KG_CONSENT_ME_TWINS_BASE_COMMIT
const SHARED_FILES_BASE = '0240c515daef8b14fcfadd45b96c91ba798054f8'
const SERVER_FLAG = KG_CONSENT_ME_TWINS_SERVER_FLAG
const CLIENT_FLAG = KG_CONSENT_ME_TWINS_CLIENT_FLAG
const TOKEN_HEADER = 'X-Deckster-Session-Token'
const SECRET_ENV = ['RESEARCHER_SESSION', 'TOKEN_SECRET'].join('_')
const FIXTURE_SECRET = Buffer.alloc(40, 65).toString()
const USER_ID = 'c' + 'k'.repeat(24)
const BACKEND = 'https://researcher.invalid'
const SENTINEL_BODY = 'UPSTREAM_RAW_BODY_SENTINEL_PII_987654'
const SENTINEL_ERR = 'UPSTREAM_NETWORK_ERR_SENTINEL_123456'
const CURRENT_VERSION = '2026-12-02-v2'
const STALE_VERSION = '2026-05-28-v1'
const FIXTURE_NOW = Math.floor(Date.now() / 1000)

class FixtureDate extends Date {
  static now() { return FIXTURE_NOW * 1000 }
}

function git(...args) {
  return execFileSync('git', args, { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
}

function readRel(rel) {
  return readFileSync(new URL('../' + rel, import.meta.url), 'utf8')
}

function world({
  serverFlag = 'true',
  clientFlag = 'true',
  headerUidFlag = 'false',
  kgAskFlag = 'true',
  secretValue = FIXTURE_SECRET,
  userId = USER_ID,
  revision,
  mutate,
  upstreamStatus = 200,
  upstreamJson = null,
  throwFetch = false,
} = {}) {
  const calls = []
  const logs = []
  const modules = new Map()
  const env = {
    [SERVER_FLAG]: serverFlag,
    [CLIENT_FLAG]: clientFlag,
    STUDIO_RESEARCHER_HEADER_UID_ROUTES_ENABLED: headerUidFlag,
    NEXT_PUBLIC_STUDIO_KG_ASK: kgAskFlag,
    [SECRET_ENV]: secretValue,
    KNOWLEDGE_SERVICE_URL: BACKEND,
  }
  const stubs = {
    'next/server': { NextResponse: { json: (body, init) => Response.json(body, init) } },
    'next-auth': { getServerSession: async () => (userId ? { user: { id: userId } } : null) },
    '@/lib/auth-options': {},
    '@/lib/api-hardening': { requireApprovedUser: async () => null },
    '@/lib/prisma': {
      prisma: {
        chatSession: {
          findMany: async () => [{ id: 'sess-owned-1', geminiStoreId: 'store-owned-1' }],
        },
      },
    },
    '@/lib/kg-proxy': {
      getKgBaseUrl: () => BACKEND,
      kgHeaders: (extra) => ({ ...extra, 'X-API-Key': 'fixture-key' }),
      requireKgEntitled: async () =>
        userId ? { userId } : { error: Response.json({ error: 'Unauthorized' }, { status: 401 }) },
    },
    '@/lib/service-url': {
      ServiceUrlConfigError: class ServiceUrlConfigError extends Error {
        constructor(message) { super(message); this.code = 'SERVICE_URL_MISSING' }
      },
    },
  }

  function load(rel) {
    if (modules.has(rel)) return modules.get(rel)
    const original = revision ? git('show', `${revision}:${rel}`) : readRel(rel)
    const source = mutate?.(rel, original) ?? original
    const mod = { exports: {} }
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    vm.runInNewContext(outputText, {
      exports: mod.exports,
      module: mod,
      process: { env },
      URL,
      URLSearchParams,
      Buffer,
      AbortSignal,
      Date: FixtureDate,
      console: {
        error: (...args) => logs.push(args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ')),
        warn: (...args) => logs.push(args.map((a) => String(a)).join(' ')),
      },
      require: (spec) => stubs[spec] ?? (spec.startsWith('@/') ? load(spec.slice(2) + '.ts') : require(spec)),
      fetch: async (url, { signal, ...init } = {}) => {
        if (throwFetch) throw new Error(SENTINEL_ERR)
        calls.push(JSON.parse(JSON.stringify({ url, ...init })))
        if (upstreamStatus !== 200) {
          return new Response(SENTINEL_BODY, { status: upstreamStatus, headers: { 'Content-Type': 'text/plain' } })
        }
        return Response.json(
          upstreamJson ?? {
            user_id: userId,
            subscribed: true,
            cross_session_enabled: true,
            consent_version: CURRENT_VERSION,
            graph_consulted: true,
            sessions_processed: 2,
            sessions_completed: 2,
            sessions_skipped: 0,
            backfill_complete: true,
            results: [],
          },
        )
      },
    }, { filename: rel })
    modules.set(rel, mod.exports)
    return mod.exports
  }

  return { calls, logs, load, env }
}

function verifyK06Token(value) {
  assert.equal(typeof value, 'string', 'X-Deckster-Session-Token present')
  const [version, rawSid, rawUid, expiry, mac] = value.split('.')
  const decode = (v) => Buffer.from(v, 'base64url').toString('utf8')
  assert.equal(version, 'v1')
  assert.equal(decode(rawSid), `kg:${USER_ID}`)
  assert.equal(decode(rawUid), USER_ID)
  assert.equal(Number(expiry) - FIXTURE_NOW, 300)
  const expected = createHmac('sha256', FIXTURE_SECRET)
    .update([decode(rawSid), decode(rawUid), expiry].join('|'))
    .digest('base64url')
  assert.equal(mac, expected, 'valid K-06 HMAC signature')
}

function makeJsonReq(body, url = 'https://studio.invalid/api/knowledge-graph/test') {
  return { url, json: async () => body }
}

// =============================================================================
// 1. Flag-OFF parity & CA-29 strip parity (peer-tolerant)
// =============================================================================

test('flag-OFF calls and responses match base d078fcaa byte for byte across all 5 routes', async () => {
  const routes = [
    ['subscribe', (w) => w.load('app/api/knowledge-graph/subscribe/route.ts').POST()],
    ['unsubscribe', (w) => w.load('app/api/knowledge-graph/unsubscribe/route.ts').POST()],
    ['query', (w) => w.load('app/api/knowledge-graph/query/route.ts').POST(makeJsonReq({ query: 'revenue' }))],
    ['backfill', (w) => w.load('app/api/knowledge-graph/backfill/route.ts').POST(makeJsonReq({}, 'https://studio.invalid/api/knowledge-graph/backfill?cursor=0'))],
    ['purge', (w) => w.load('app/api/knowledge-graph/purge/route.ts').DELETE()],
  ]
  for (const serverFlag of ['', 'false', 'TRUE', '1', ' true']) {
    for (const [name, call] of routes) {
      const actual = world({ serverFlag, headerUidFlag: 'false' })
      const reference = world({ serverFlag, headerUidFlag: 'false', revision: BASE })
      const resA = await call(actual)
      const resB = await call(reference)
      assert.equal(resA.status, resB.status, `${name} (${serverFlag}) status`)
      assert.equal(await resA.text(), await resB.text(), `${name} (${serverFlag}) body`)
      assert.deepEqual(actual.calls, reference.calls, `${name} (${serverFlag}) outbound calls`)
    }
  }
})

test('CA-29 strip restores every edited file byte-for-byte, ENV_BLOCK ends with newline, and stripLaterChanges is peer-tolerant', () => {
  assert.ok(KG_CONSENT_ME_TWINS_ENV_BLOCK.endsWith('\n'), 'ENV_BLOCK ends with trailing newline')
  assert.ok(KG_CONSENT_ME_TWINS_SCOPE_FILES.size === 16, 'exact 16-file amended fence')

  // The shared files also contain the already-landed UAT wallet settings and strip registration.
  const peelLaterPeers = (rel, text) => {
    const at = LATER_STRIPS.indexOf(stripKgConsentMeTwins)
    const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
    return later.reduce((out, strip) => {
      const next = typeof strip === 'function' ? strip(rel, out) : out
      return typeof next === 'string' ? next : out
    }, text)
  }
  const fileBases = Object.keys(KG_CONSENT_ME_TWINS_REVERSE_HUNKS).map(rel => [rel, BASE])
  fileBases.push(['.env.example', SHARED_FILES_BASE], ['scripts/studio-later-changes.mjs', SHARED_FILES_BASE])
  for (const [rel, base] of fileBases) {
    const baseText = git('show', `${base}:${rel}`)
    const stripped = stripKgConsentMeTwins(rel, peelLaterPeers(rel, readRel(rel)))
    assert.equal(stripped, baseText, `own strip restores ${rel} to ${base}`)
  }

  // Peer-tolerant stripLaterChanges check: removing our block leaves zero stray lines in .env.example
  const strippedEnv = stripLaterChanges('.env.example', readRel('.env.example'))
  assert.ok(!strippedEnv.includes(SERVER_FLAG), 'stripLaterChanges removes server flag from .env.example')
  assert.ok(!strippedEnv.includes(CLIENT_FLAG), 'stripLaterChanges removes client flag from .env.example')
  assert.ok(!strippedEnv.endsWith('\n\n'), 'stripLaterChanges leaves no extra trailing blank line in .env.example')
})

// =============================================================================
// 2. Server /me write/query callers & 422 consent_version pre-check
// =============================================================================

test('server flag ON routes subscribe/unsubscribe/query/backfill to /me/* with K-06 token and zero body user_id', async () => {
  const cases = [
    [
      'subscribe',
      (w) => w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: CURRENT_VERSION, user_id: 'spoofed' })),
      '/api/v1/kg/me/subscribe',
      { cross_session_enabled: true, consent_version: CURRENT_VERSION },
    ],
    [
      'unsubscribe',
      (w) => w.load('app/api/knowledge-graph/unsubscribe/route.ts').POST(),
      '/api/v1/kg/me/unsubscribe',
      {},
    ],
    [
      'query',
      (w) => w.load('app/api/knowledge-graph/query/route.ts').POST(makeJsonReq({ query: 'Q3 revenue' })),
      '/api/v1/kg/me/query',
      { query_text: 'Q3 revenue', max_nodes: 8, hops: 1, min_similarity: 0.6 },
    ],
    [
      'backfill',
      (w) => w.load('app/api/knowledge-graph/backfill/route.ts').POST(makeJsonReq({}, 'https://studio.invalid/api/knowledge-graph/backfill?cursor=0')),
      '/api/v1/kg/me/backfill',
      { session_ids: ['sess-owned-1', 'store-owned-1'] },
    ],
  ]

  for (const [name, call, expectedPath, expectedBody] of cases) {
    const w = world({ serverFlag: 'true' })
    const res = await call(w)
    assert.equal(res.status, 200, name)
    assert.equal(w.calls.length, 1, `${name} makes 1 upstream call`)
    const sent = w.calls[0]
    assert.equal(sent.url, BACKEND + expectedPath, `${name} URL`)
    assert.equal(sent.redirect, 'manual', `${name} redirect manual`)
    assert.equal(sent.cache, 'no-store', `${name} cache no-store`)
    assert.equal(sent.headers['X-API-Key'], 'fixture-key', `${name} X-API-Key`)
    verifyK06Token(sent.headers[TOKEN_HEADER])
    const parsedBody = JSON.parse(sent.body)
    assert.equal('user_id' in parsedBody, false, `${name} omits body user_id`)
    assert.deepEqual(parsedBody, expectedBody, `${name} body`)
  }
})

test('subscribe with missing, blank, or stale consent_version returns 422 with 0 upstream fetch calls', async () => {
  for (const [reqBody, expectedCode] of [
    [{}, 'KG_CONSENT_VERSION_REQUIRED'],
    [{ consent_version: '   ' }, 'KG_CONSENT_VERSION_REQUIRED'],
    [{ consent_version: STALE_VERSION }, 'KG_CONSENT_VERSION_MISMATCH'],
  ]) {
    const w = world({ serverFlag: 'true' })
    const res = await w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq(reqBody))
    assert.equal(res.status, 422, expectedCode)
    const body = await res.json()
    assert.equal(body.error_code, expectedCode)
    assert.equal(body.required_consent_version, CURRENT_VERSION)
    assert.equal(w.calls.length, 0, `${expectedCode} makes 0 upstream calls`)
  }
})

test('missing RESEARCHER_SESSION_TOKEN_SECRET fails closed 503 with 0 upstream calls', async () => {
  for (const [name, call] of [
    ['subscribe', (w) => w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: CURRENT_VERSION }))],
    ['unsubscribe', (w) => w.load('app/api/knowledge-graph/unsubscribe/route.ts').POST()],
    ['query', (w) => w.load('app/api/knowledge-graph/query/route.ts').POST(makeJsonReq({ query: 'hello' }))],
    ['backfill', (w) => w.load('app/api/knowledge-graph/backfill/route.ts').POST(makeJsonReq({}, 'https://studio.invalid/api/knowledge-graph/backfill?cursor=0'))],
  ]) {
    const w = world({ serverFlag: 'true', secretValue: '' })
    const res = await call(w)
    assert.equal(res.status, 503, `${name} 503`)
    assert.equal(res.headers.get('cache-control'), 'no-store', `${name} no-store`)
    assert.equal(w.calls.length, 0, `${name} 0 upstream calls`)
  }
})

// =============================================================================
// 3. H2 raw-body and raw-error log hygiene across all 5 routes
// =============================================================================

test('H2 log hygiene: raw upstream body and thrown error messages never leak to console.error when server flag ON', async () => {
  const routes = [
    ['subscribe', (w) => w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: CURRENT_VERSION }))],
    ['unsubscribe', (w) => w.load('app/api/knowledge-graph/unsubscribe/route.ts').POST()],
    ['query', (w) => w.load('app/api/knowledge-graph/query/route.ts').POST(makeJsonReq({ query: 'q' }))],
    ['backfill', (w) => w.load('app/api/knowledge-graph/backfill/route.ts').POST(makeJsonReq({}, 'https://studio.invalid/api/knowledge-graph/backfill?cursor=0'))],
    ['purge', (w) => w.load('app/api/knowledge-graph/purge/route.ts').DELETE()],
  ]
  for (const [name, call] of routes) {
    const wStatus = world({ serverFlag: 'true', headerUidFlag: 'false', upstreamStatus: 500 })
    const resStatus = await call(wStatus)
    assert.equal(resStatus.status, 500, `${name} 500`)
    assert.ok(!wStatus.logs.join('\n').includes(SENTINEL_BODY), `${name} never logs raw upstream body`)

    const wNet = world({ serverFlag: 'true', headerUidFlag: 'false', throwFetch: true })
    const resNet = await call(wNet)
    assert.equal(resNet.status, 503, `${name} network 503`)
    assert.ok(!wNet.logs.join('\n').includes(SENTINEL_ERR), `${name} never logs raw network error`)
  }
})

// =============================================================================
// 4. TRUTH-2 Carry 3 versioned consent policy, !307 erase scope & partial backfill
// =============================================================================

function assertPolicyAndDisclosures(policyMod) {
  const policy = policyMod.getCurrentKgConsentPolicy()
  assert.equal(policy.version, CURRENT_VERSION)
  assert.throws(() => policyMod.getKgConsentPolicy('2099-01-01-v99'), /No Knowledge Graph consent policy/)

  const allText = [policy.title, policy.summary, ...policy.disclosures, policy.eraseScopeNotice, policy.retainedUnusedNotice].join('\n').toLowerCase()
  assert.ok(!allText.includes('all your data'), 'policy never promises "all your data"')
  assert.ok(allText.includes('owner_aliases'), 'policy names owner_aliases known-identifiers scope')
  assert.ok(allText.includes('uploaded files') && allText.includes('presentations'), 'policy excludes uploaded files & presentations')
  assert.ok(allText.includes('kept unused') && allText.includes('not erased'), 'policy states retained graph is kept unused, not erased')

  const staleEval = JSON.parse(JSON.stringify(policyMod.evaluateKgConsentState({
    subscribed: true,
    cross_session_enabled: true,
    consent_version: STALE_VERSION,
  })))
  assert.deepEqual(staleEval, {
    isSubscribed: true,
    isVersionCurrent: false,
    reconsentRequired: true,
    canConsultGraph: false,
  })

  const currentEval = JSON.parse(JSON.stringify(policyMod.evaluateKgConsentState({
    subscribed: true,
    cross_session_enabled: true,
    consent_version: CURRENT_VERSION,
  })))
  assert.deepEqual(currentEval, {
    isSubscribed: true,
    isVersionCurrent: true,
    reconsentRequired: false,
    canConsultGraph: true,
  })

  const receiptWithNote = policyMod.formatPurgeReceiptMessage({
    nodes_deleted: 2,
    edges_deleted: 1,
    evidence_deleted: 3,
    settings_deleted: true,
    limit_note: 'Erased Knowledge Graph records stored under 2 identifier(s) known in owner_aliases.',
  })
  assert.ok(receiptWithNote.includes('stored under 2 identifier(s) known in owner_aliases.'))
  assert.ok(!receiptWithNote.toLowerCase().includes('all your data'))

  const partial = policyMod.summarizeBackfillOutcome({
    sessions_processed: 2,
    sessions_completed: 1,
    sessions_skipped: 1,
    sessions_retryable: 0,
    backfill_complete: false,
    results: [
      { session_id: 's1', completed: true, retryable: false, failure_reason: null },
      { session_id: 's2', completed: false, retryable: false, failure_reason: 'session_not_owned' },
    ],
  })
  assert.equal(partial.complete, false)
  assert.equal(partial.partial, true)
  assert.equal(partial.skipped, 1)
  assert.ok(partial.text.includes('1 completed, 1 skipped'))
  assert.ok(partial.text.includes('session_not_owned'))
  assert.ok(!/import complete/i.test(partial.text) && !partial.text.startsWith('Imported '))
}

test('TRUTH-2 Carry 3 policy registry, forced re-consent, !307 erase scope, and UI source checks', () => {
  const w = world()
  const policyMod = w.load('lib/kg-consent-policy.ts')
  assertPolicyAndDisclosures(policyMod)

  const settingsSrc = readRel('app/(app)/settings/knowledge-graph/page.tsx')
  const knowledgeSrc = readRel('app/(app)/knowledge/page.tsx')
  const policySrc = readRel('lib/kg-consent-policy.ts')

  for (const [name, src] of [
    ['lib/kg-consent-policy.ts', policySrc],
    ['settings/knowledge-graph/page.tsx', settingsSrc],
    ['knowledge/page.tsx', knowledgeSrc],
  ]) {
    assert.ok(!/all your data/i.test(src), `${name} never contains "all your data"`)
  }
  assert.ok(settingsSrc.includes('data-studio-knowledge-settings-reconsent="true"'), 'settings renders re-consent notice')
  assert.ok(settingsSrc.includes('data-studio-knowledge-settings-policy="true"'), 'settings renders versioned policy text')
  assert.ok(settingsSrc.includes('formatPurgeReceiptMessage(result)'), 'settings surfaces !307 limit_note')
  assert.ok(settingsSrc.includes('Pause instead'), 'settings keeps pause open during reconsentRequired')
  assert.ok(knowledgeSrc.includes('kind="reconsent"'), 'knowledge page renders reconsent gate')
  assert.ok(knowledgeSrc.includes('KG_RECONSENT_REQUIRED'), 'knowledge page detects 403 KG_RECONSENT_REQUIRED')
  assert.ok(knowledgeSrc.includes('summarizeBackfillOutcome'), 'knowledge page uses summarizeBackfillOutcome')
})

// =============================================================================
// 5. Seven in-memory mutants (ALL must be caught!)
// =============================================================================

async function expectMutantCaught(label, fn) {
  let caught = false
  try {
    await fn()
  } catch {
    caught = true
  }
  assert.equal(caught, true, `MUTANT SURVIVED: ${label}`)
}

test('all 7 required in-memory mutants are caught', async () => {
  // Mutant 1: sending stale '2026-05-28-v1' when server flag ON
  await expectMutantCaught('M1: subscribe sends stale version when flag ON', async () => {
    const w = world({
      serverFlag: 'true',
      mutate: (rel, src) =>
        rel === 'app/api/knowledge-graph/subscribe/route.ts'
          ? src.replace('cross_session_enabled: true, consent_version: CURRENT_KG_CONSENT_VERSION', `cross_session_enabled: true, consent_version: '${STALE_VERSION}'`)
          : src,
    })
    const res = await w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: CURRENT_VERSION }))
    assert.equal(res.status, 200)
    assert.equal(JSON.parse(w.calls[0].body).consent_version, CURRENT_VERSION)
  })

  // Mutant 2: skipping 422 pre-check on stale version
  await expectMutantCaught('M2: subscribe skips 422 pre-check on stale version', async () => {
    const w = world({
      serverFlag: 'true',
      mutate: (rel, src) =>
        rel === 'app/api/knowledge-graph/subscribe/route.ts'
          ? src.replace('if (version !== CURRENT_KG_CONSENT_VERSION)', 'if (false)')
          : src,
    })
    const res = await w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: STALE_VERSION }))
    assert.equal(res.status, 422)
    assert.equal(w.calls.length, 0)
  })

  // Mutant 3: logging raw upstream body in subscribe/backfill/purge
  await expectMutantCaught('M3: raw upstream body logged in subscribe', async () => {
    const w = world({
      serverFlag: 'true',
      upstreamStatus: 500,
      mutate: (rel, src) =>
        rel === 'app/api/knowledge-graph/subscribe/route.ts'
          ? src.replace("const body = meTwins ? 'upstream_failure' : await resp.text()", 'const body = await resp.text()')
          : src,
    })
    await w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: CURRENT_VERSION }))
    assert.ok(!w.logs.join('\n').includes(SENTINEL_BODY))
  })

  // Mutant 4: treating stale consent_version as reconsentRequired: false
  await expectMutantCaught('M4: stale consent treated as reconsentRequired=false', async () => {
    const w = world({
      mutate: (rel, src) =>
        rel === 'lib/kg-consent-policy.ts'
          ? src.replace('settings?.reconsent_required === true || (isSubscribed && !isVersionCurrent)', 'false')
          : src,
    })
    assertPolicyAndDisclosures(w.load('lib/kg-consent-policy.ts'))
  })

  // Mutant 5: omitting X-Deckster-Session-Token on /me/subscribe
  await expectMutantCaught('M5: omitting X-Deckster-Session-Token on /me/subscribe', async () => {
    const w = world({
      serverFlag: 'true',
      mutate: (rel, src) =>
        rel === 'lib/researcher-header-uid-routes.ts'
          ? src.replace('[RESEARCHER_SESSION_TOKEN_HEADER]: minted.token', '')
          : src,
    })
    await w.load('app/api/knowledge-graph/subscribe/route.ts').POST(makeJsonReq({ consent_version: CURRENT_VERSION }))
    verifyK06Token(w.calls[0].headers[TOKEN_HEADER])
  })

  // Mutant 6: labeling a partial backfill as complete
  await expectMutantCaught('M6: partial backfill labeled complete', async () => {
    const w = world({
      mutate: (rel, src) =>
        rel === 'lib/kg-consent-policy.ts'
          ? src.replace('result.backfill_complete === false', 'false && result.backfill_complete === false').replace('skipped === 0 && retryable === 0 && !moreBatchesRemain && completed === processed', 'true')
          : src,
    })
    assertPolicyAndDisclosures(w.load('lib/kg-consent-policy.ts'))
  })

  // Mutant 7: inserting "delete all your data" or dropping known-identifiers / uploads-out-of-scope wording
  await expectMutantCaught('M7: inserting "delete all your data" in KG_CONSENT_POLICIES', async () => {
    const w = world({
      mutate: (rel, src) =>
        rel === 'lib/kg-consent-policy.ts'
          ? src.replace('explicit deletion removes Knowledge Graph records', 'explicit deletion will delete all your data')
          : src,
    })
    assertPolicyAndDisclosures(w.load('lib/kg-consent-policy.ts'))
  })
})
