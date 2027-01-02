// Piece 020: Carry verified owner through Studio private publish reads and snapshot lifecycle.
// Plain node: transpile + vm, 0 network, 0 DB, 0 Chrome.
// Run: node scripts/test-order-owner-chain-020.mjs

import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs'
import { strip052FrozenLink } from './studio-052-frozen-link-strip.mjs'
import { stripNotesSaveV2055 } from './studio-055-notes-save-v2-strip.mjs'
import { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs'
import { stripUnpublish165Later } from './studio-165-unpublish-strip.mjs'
import { strip088SilentPublishLater } from './studio-088-silent-publish-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cleanGitEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const read = (rel) => strip088SilentPublishLater(rel, stripCloseDeck058Later(rel, stripUnpublish165Later(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))
const plain = (v) => JSON.parse(JSON.stringify(v))
const git = (...args) => execFileSync('git', args, { cwd: root, env: cleanGitEnv(), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })

function compileTs(src, rel) {
  const res = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    reportDiagnostics: true,
  })
  assert.equal(res.diagnostics.length, 0, `TS diagnostics in ${rel}`)
  return res.outputText
}

function loadModule(rel, { env = {}, deps = {}, globals = {} } = {}) {
  const mod = { exports: {} }
  const cache = new Map()
  const reqFn = (id) => {
    if (id in deps) return deps[id]
    if (id === '@/lib/layout-server-auth') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/layout-server-auth.ts', { env, deps, globals }))
      return cache.get(id)
    }
    if (id === './service-urls' || id === '@/lib/publish/service-urls') {
      return { getLayoutServiceBaseUrl: () => 'https://layout.example.test' }
    }
    if (id === '@/lib/service-url') {
      return { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} }
    }
    throw new Error(`Unexpected import ${id} from ${rel}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: reqFn,
    process: { env: { ...env } },
    console: { log() {}, warn() {}, error() {} },
    URL,
    AbortSignal,
    setTimeout,
    clearTimeout,
    ...globals,
  }
  vm.runInNewContext(compileTs(read(rel), rel), sandbox, { filename: rel })
  return mod.exports
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

const OWNER_A = 'user-studio-alpha-020'
const SVC_TOKEN = 'studio-020-layout-token'
const PUB_KEY = 'studio-020-publish-delete-key'

await check('1. Byte-for-byte OFF proof: lib/publish/layout.ts sends zero owner/service headers when STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED is OFF', async () => {
  for (const flagVal of [undefined, '', 'false', '1', 'TRUE']) {
    const calls = []
    const fetchStub = async (url, init) => {
      calls.push({ url, init })
      return {
        ok: true,
        status: 200,
        json: async () => ({ snapshot_id: 'snap-1', source_id: 'src-1', updated_at: '2027-01-01T00:00:00Z', slides: [{ id: 's1' }] }),
        text: async () => '',
      }
    }
    const env = { LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: PUB_KEY }
    if (flagVal !== undefined) env.STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED = flagVal
    const mod = loadModule('lib/publish/layout.ts', { env, globals: { fetch: fetchStub } })

    await mod.snapshotPresentation('deck-1', OWNER_A)
    await mod.deletePresentationSnapshot('snap-1', OWNER_A)
    await mod.getPresentationMeta('deck-1', OWNER_A)
    await mod.getPresentationUpdatedAtWithRetry('deck-1', 1, 0, OWNER_A)
    await mod.getSnapshotSlideCountWithRetry('snap-1', 1, 0, OWNER_A)
    await mod.retryDeleteStaleSnapshots(['snap-old'], 'ref-1', OWNER_A)

    assert.equal(calls.length, 6)
    // snapshot, meta, updatedAt, slideCount must carry NO headers property at all when flag OFF
    for (const idx of [0, 2, 3, 4]) {
      assert.equal('headers' in calls[idx].init, false, `call ${idx} must omit headers when flag=${JSON.stringify(flagVal)}`)
    }
    // delete calls carry ONLY X-Publish-Key (exact baseline)
    for (const idx of [1, 5]) {
      assert.deepEqual(plain(calls[idx].init.headers), { 'X-Publish-Key': PUB_KEY })
    }
  }
})

await check('2. Flag ON: lib/publish/layout.ts forwards verified X-Deckster-User-Id alongside X-Layout-Service-Token and rejects invalid owner values', async () => {
  const calls = []
  const fetchStub = async (url, init) => {
    calls.push({ url, init })
    return {
      ok: true,
      status: 200,
      json: async () => ({ snapshot_id: 'snap-2', source_id: 'deck-2', updated_at: '2027-01-01T00:00:00Z', slides: [{ id: 's1' }, { id: 's2' }] }),
      text: async () => '',
    }
  }
  const mod = loadModule('lib/publish/layout.ts', {
    env: {
      STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true',
      LAYOUT_SERVICE_TOKEN: SVC_TOKEN,
      LAYOUT_PUBLISH_KEY: PUB_KEY,
    },
    globals: { fetch: fetchStub },
  })

  await mod.snapshotPresentation('deck-2', OWNER_A)
  await mod.deletePresentationSnapshot('snap-2', OWNER_A)
  await mod.getPresentationMeta('deck-2', OWNER_A)
  await mod.getPresentationSlideCount('deck-2', OWNER_A)
  await mod.getPresentationUpdatedAt('deck-2', OWNER_A)
  await mod.getPresentationUpdatedAtWithRetry('deck-2', 1, 0, OWNER_A)
  await mod.getSnapshotSlideCountWithRetry('snap-2', 1, 0, OWNER_A)
  await mod.retryDeleteStaleSnapshots(['snap-old'], 'ref-2', OWNER_A)

  assert.equal(calls.length, 8)
  for (const c of calls) {
    assert.equal(c.init.headers['X-Layout-Service-Token'], SVC_TOKEN)
    assert.equal(c.init.headers['X-Deckster-User-Id'], OWNER_A)
  }

  // Invalid / comma / non-ASCII / oversized owner values are NEVER attached
  calls.length = 0
  for (const badOwner of ['', '   ', 'a,b', 'u\nnewline', 'café', 'x'.repeat(321), undefined]) {
    await mod.getPresentationMeta('deck-2', badOwner)
  }
  assert.equal(calls.length, 7)
  for (const c of calls) {
    assert.deepEqual(plain(c.init.headers), { 'X-Layout-Service-Token': SVC_TOKEN })
    assert.equal('X-Deckster-User-Id' in c.init.headers, false)
  }

  // getPresentationJson (public/published snapshot read) keeps baseline service token only
  calls.length = 0
  await mod.getPresentationJson('snap-pub')
  assert.deepEqual(plain(calls[0].init.headers), { 'X-Layout-Service-Token': SVC_TOKEN })
})

await check('3. GET /api/publish/by-session/[sessionId] forwards verified user.id on private getPresentationMeta read', async () => {
  const seenOwner = []
  const mod = loadModule('app/api/publish/by-session/[sessionId]/route.ts', {
    deps: {
      'next/server': {
        NextResponse: {
          json: (body, init = {}) => ({ status: init.status ?? 200, body }),
        },
      },
      'next-auth': { getServerSession: async () => ({ user: { email: 'alpha@example.test' } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': {
        prisma: {
          user: { findUnique: async () => ({ id: OWNER_A }) },
          publishedDeck: {
            findUnique: async () => ({
              id: 'pub-1',
              slug: 'slug-1',
              sessionId: 'sess-1',
              userId: OWNER_A,
              sourcePresentationId: 'deck-a',
              snapshotPresentationId: 'snap-a',
              sourceUpdatedAt: '2027-01-01T00:00:00Z',
              slideCount: 2,
              revokedAt: null,
            }),
          },
          chatSession: { findUnique: async () => ({ finalPresentationId: 'deck-a' }) },
        },
      },
      '@/lib/publish/layout': {
        getPresentationMeta: async (presId, ownerUserId) => {
          seenOwner.push({ presId, ownerUserId })
          return { updatedAt: '2027-01-01T00:00:00Z', slideCount: 2 }
        },
      },
      '@/lib/publish/serialize': { serializePublishedDeck: (deck) => ({ id: deck.id, slug: deck.slug }) },
      '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example.test' },
      '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async () => 'deck-a' },
    },
  })

  const req = { url: 'https://studio.example.test/api/publish/by-session/sess-1?checkStale=1', nextUrl: new URL('https://studio.example.test/api/publish/by-session/sess-1?checkStale=1') }
  const res = await mod.GET(req, { params: Promise.resolve({ sessionId: 'sess-1' }) })
  assert.equal(res.status, 200)
  assert.deepEqual(plain(seenOwner), [{ presId: 'deck-a', ownerUserId: OWNER_A }])
})

await check('4. POST /api/publish forwards verified user.id on EVERY private Layout call and preserves 002 approval & 004 Q&A consent guards', async () => {
  const layoutCalls = []
  let approvalDenied = false
  const makeRoute = () =>
    loadModule('app/api/publish/route.ts', {
      deps: {
        'next/server': {
          NextResponse: {
            json: (body, init = {}) => ({ status: init.status ?? 200, body }),
          },
          after: () => {},
        },
        'next-auth': { getServerSession: async () => ({ user: { email: 'alpha@example.test' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': {
          requireApprovedUser: async () =>
            approvalDenied ? { status: 403, body: { error: 'account_pending_approval' } } : null,
        },
        '@/lib/prisma': {
          prisma: {
            user: { findUnique: async () => ({ id: OWNER_A }) },
            chatSession: {
              findFirst: async () => ({
                id: 'sess-1',
                userId: OWNER_A,
                title: 'Alpha Deck',
                finalPresentationId: 'deck-a',
                slideCount: 2,
              }),
              findUnique: async () => ({
                id: 'sess-1',
                userId: OWNER_A,
                title: 'Alpha Deck',
                finalPresentationId: 'deck-a',
                slideCount: 2,
              }),
            },
            publishedDeck: {
              findFirst: async () => null,
              findUnique: async () => null,
              create: async ({ data }) => ({ id: 'pub-new', ...data }),
            },
          },
        },
        '@/lib/publish/slug': { generateSlug: () => 'slug-020-a' },
        '@/lib/publish/passcode': { validatePasscode: () => null, hashPasscode: () => 'h', MIN_PASSCODE_LENGTH: 4 },
        '@/lib/publish/layout': {
          snapshotPresentation: async (id, owner) => {
            layoutCalls.push(['snapshotPresentation', id, owner])
            return { snapshotId: 'snap-new', sourceId: id }
          },
          deletePresentationSnapshot: async (id, owner) => {
            layoutCalls.push(['deletePresentationSnapshot', id, owner])
            return { ok: true }
          },
          retryDeleteStaleSnapshots: async (ids, ref, owner) => {
            layoutCalls.push(['retryDeleteStaleSnapshots', ids, ref, owner])
            return []
          },
          getPresentationUpdatedAt: async (id, owner) => {
            layoutCalls.push(['getPresentationUpdatedAt', id, owner])
            return '2027-01-01T00:00:00Z'
          },
          getPresentationUpdatedAtWithRetry: async (id, _a, _d, owner) => {
            layoutCalls.push(['getPresentationUpdatedAtWithRetry', id, owner])
            return '2027-01-01T00:00:00Z'
          },
          getSnapshotSlideCountWithRetry: async (id, _a, _d, owner) => {
            layoutCalls.push(['getSnapshotSlideCountWithRetry', id, owner])
            return 2
          },
          resolveStalenessBaseline: (before, after) => before ?? after,
        },
        '@/lib/publish/serialize': { isPublishVisibility: () => true, serializePublishedDeck: (d) => d },
        '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example.test' },
        '@/lib/publish/qa-corpus': {
          refreshQaCorpus: async () => {},
          isLegacyCorpusStatus: () => false,
        },
        '@/lib/publish/qa': { isQaBackendConfigured: () => false },
        '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
        '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async () => 'deck-a' },
      },
    })

  // Piece 002 approval guard still blocks unapproved user BEFORE any Layout call
  approvalDenied = true
  const denied = await makeRoute().POST({ url: 'https://studio.example.test/api/publish', headers: new Headers(), json: async () => ({ sessionId: 'sess-1' }) })
  assert.equal(denied.status, 403)
  assert.equal(layoutCalls.length, 0)

  // Approved user publishes; EVERY private Layout call carries verified user.id, and 004 defaults qaAutoAnswer=false
  approvalDenied = false
  const ok = await makeRoute().POST({ url: 'https://studio.example.test/api/publish', headers: new Headers(), json: async () => ({ sessionId: 'sess-1', visibility: 'unlisted' }) })
  assert.equal(ok.status, 200)
  assert.equal(ok.body.deck.qaEnabled, false)
  assert.equal(ok.body.deck.qaAutoAnswer, false)
  assert.deepEqual(plain(layoutCalls), [
    ['getPresentationUpdatedAtWithRetry', 'deck-a', OWNER_A],
    ['snapshotPresentation', 'deck-a', OWNER_A],
    ['getSnapshotSlideCountWithRetry', 'snap-new', OWNER_A],
    ['getPresentationUpdatedAt', 'deck-a', OWNER_A],
  ])
})

await check('5. POST /api/publish/[slug]/rotate forwards verified user.id on EVERY private Layout call and preserves 004 legacy consent guard', async () => {
  const layoutCalls = []
  let persistedUpdate = null
  const mod = loadModule('app/api/publish/[slug]/rotate/route.ts', {
    deps: {
      'next/server': {
        NextResponse: {
          json: (body, init = {}) => ({ status: init.status ?? 200, body }),
        },
        after: () => {},
      },
      'next-auth': { getServerSession: async () => ({ user: { email: 'alpha@example.test' } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': {
        prisma: {
          user: { findUnique: async () => ({ id: OWNER_A }) },
          publishedDeck: {
            findUnique: async () => ({
              id: 'pub-1',
              slug: 'slug-old',
              userId: OWNER_A,
              sessionId: 'sess-1',
              sourcePresentationId: 'deck-a',
              snapshotPresentationId: 'snap-old',
              staleSnapshotIds: ['snap-stale-1'],
              version: 1,
              revokedAt: null,
              qaEnabled: true,
              qaCorpusStatus: 'legacy',
              qaAutoAnswer: true,
            }),
            updateMany: async ({ data }) => {
              persistedUpdate = data
              return { count: 1 }
            },
            update: async () => ({}),
          },
          chatSession: {
            findFirst: async () => ({ finalPresentationId: 'deck-a' }),
            findUnique: async () => ({ finalPresentationId: 'deck-a' }),
          },
        },
      },
      '@/lib/publish/slug': { generateSlug: () => 'slug-new' },
      '@/lib/publish/layout': {
        snapshotPresentation: async (id, owner) => {
          layoutCalls.push(['snapshotPresentation', id, owner])
          return { snapshotId: 'snap-new', sourceId: id }
        },
        deletePresentationSnapshot: async (id, owner) => {
          layoutCalls.push(['deletePresentationSnapshot', id, owner])
          return { ok: true }
        },
        retryDeleteStaleSnapshots: async (ids, ref, owner) => {
          layoutCalls.push(['retryDeleteStaleSnapshots', ids, ref, owner])
          return []
        },
        getPresentationUpdatedAt: async (id, owner) => {
          layoutCalls.push(['getPresentationUpdatedAt', id, owner])
          return '2027-01-01T00:00:00Z'
        },
        getPresentationUpdatedAtWithRetry: async (id, _a, _d, owner) => {
          layoutCalls.push(['getPresentationUpdatedAtWithRetry', id, owner])
          return '2027-01-01T00:00:00Z'
        },
        getSnapshotSlideCountWithRetry: async (id, _a, _d, owner) => {
          layoutCalls.push(['getSnapshotSlideCountWithRetry', id, owner])
          return 3
        },
        resolveStalenessBaseline: (before, after) => before ?? after,
      },
      '@/lib/publish/serialize': { serializePublishedDeck: (d) => d },
      '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example.test' },
      '@/lib/publish/qa-corpus': {
        isLegacyCorpusStatus: (status) => status === 'legacy',
      },
      '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
      '@/lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async () => 'deck-a' },
    },
  })

  const res = await mod.POST({ url: 'https://studio.example.test/api/publish/slug-old/rotate', headers: new Headers() }, { params: Promise.resolve({ slug: 'slug-old' }) })
  assert.equal(res.status, 200)
  // 004 consent guard preserved: legacy corpus pauses automatic answers on rotate
  assert.equal(persistedUpdate.qaAutoAnswer, false)
  assert.deepEqual(plain(layoutCalls), [
    ['getPresentationUpdatedAtWithRetry', 'deck-a', OWNER_A],
    ['snapshotPresentation', 'deck-a', OWNER_A],
    ['getSnapshotSlideCountWithRetry', 'snap-new', OWNER_A],
    ['getPresentationUpdatedAt', 'deck-a', OWNER_A],
    ['retryDeleteStaleSnapshots', ['snap-stale-1'], 'pub-1', OWNER_A],
    ['deletePresentationSnapshot', 'snap-old', OWNER_A],
  ])
})

await check('6. studio-020-owner-chain-strip.mjs restores ALL 10 modified Studio product files (and pinned narration-router read) byte-for-byte to pre/join-studio-2 (bd57f184) and is idempotent', () => {
  const base = 'bd57f1848d905888092839ace0a77f4b85b9231f'
  const peelLaterNarrationRouterTest = (rel, text) => {
    if (rel !== 'scripts/test-studio-narration-router.mjs') return text
    return text
      .replace("import { stripCostOwner048 } from './studio-048-cost-owner-strip.mjs' // PIECE-048: peel Piece 048 cache-only sample hunks before historical base comparison\n", '')
      .replace("import { strip088SilentPublishLater } from './studio-088-silent-publish-strip.mjs' // PIECE-088: peel Piece 088 silent-publish hunks before historical base comparison\n", '')
      .replace(
        "strip020OwnerChain(rel, stripCostOwner048(rel, strip088SilentPublishLater(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))",
        "strip020OwnerChain(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))",
      )
      .replace(
        "strip020OwnerChain(rel, stripCostOwner048(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))",
        "strip020OwnerChain(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))",
      )
  }
  for (const rel of [
    'lib/publish/layout.ts',
    'app/api/publish/route.ts',
    'app/api/publish/by-session/[sessionId]/route.ts',
    'app/api/publish/[slug]/rotate/route.ts',
    'app/api/publish/[slug]/route.ts',
    'lib/textlabs-client.ts',
    'lib/layout-service-client.ts',
    'app/api/narration/script/route.ts',
    'app/api/narration/render/route.ts',
    'app/api/narration/manifest/route.ts',
    'scripts/test-studio-narration-router.mjs',
  ]) {
    const cur = peelLaterNarrationRouterTest(rel, strip052FrozenLink(rel, stripNotesSaveV2055(rel, read(rel))))
    const orig = git('show', `${base}:${rel}`)
    const stripped = strip020OwnerChain(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch against ${base}`)
    assert.equal(strip020OwnerChain(rel, stripped), orig, `${rel} strip not idempotent`)
  }
})

await check('7. lib/textlabs-client.ts createSession uses plain fetch when NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS is OFF and signed fetch when ON, preserving body and AbortSignal', async () => {
  const loadSignedFetch = (fetchImpl) => {
    const mod = { exports: {} }
    vm.runInNewContext(compileTs(read('lib/text-labs-signed-fetch.ts'), 'lib/text-labs-signed-fetch.ts'), {
      module: mod,
      exports: mod.exports,
      process: { env: { NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS: 'true' } },
      fetch: fetchImpl,
      setTimeout,
      clearTimeout,
      Date,
      Math,
      DOMException,
      Number,
      require: (id) => { throw new Error(`unexpected import ${id}`) },
    }, { filename: 'lib/text-labs-signed-fetch.ts' })
    return mod.exports
  }

  const loadTextLabsClient = (env, fetchImpl, signedModFactory) => {
    const mod = { exports: {} }
    const reqFn = (id) => {
      if (id === '@/lib/service-url') {
        return {
          inspectServiceUrl: () => ({ url: 'https://textlabs.example.test', error: null }),
          requireServiceUrl: () => 'https://textlabs.example.test',
        }
      }
      if (id === '@/types/textlabs') return { INSERTION_METHOD_MAP: {}, TEXT_LABS_ELEMENT_DEFAULTS: {} }
      if (id === '@/lib/element-semantic-type') return { semanticTypeForInsertion: (v) => v }
      if (id === '@/lib/textlabs-theme-metadata') return { resolveElementThemeMetadata: () => ({ themeVariantId: null, themeBindings: null }) }
      if (id === '@/lib/element-provenance') return { parseThemeVariantSource: () => null, responseStyleOwner: () => null }
      if (id === '@/lib/element-research-policy') return { isNonResearchVisualElement: () => false }
      if (id === '@/lib/text-labs-signed-fetch') {
        if (!signedModFactory) throw new Error('signed fetch must NOT be imported when flag is OFF')
        return signedModFactory()
      }
      throw new Error(`Unexpected import ${id} in lib/textlabs-client.ts`)
    }
    vm.runInNewContext(compileTs(read('lib/textlabs-client.ts'), 'lib/textlabs-client.ts'), {
      module: mod,
      exports: mod.exports,
      require: reqFn,
      process: { env: { NEXT_PUBLIC_ELEMENTOR_URL: 'https://textlabs.example.test', ...env } },
      fetch: fetchImpl,
      AbortController,
      AbortSignal,
      DOMException,
      FormData,
      Blob,
      console: { log() {}, warn() {}, error() {} },
    }, { filename: 'lib/textlabs-client.ts' })
    return mod.exports
  }

  const DECK_UUID = '11111111-2222-3333-4444-555555555555'

  // (a) OFF: exact baseline plain fetch, ZERO dynamic import of text-labs-signed-fetch, preserves body & AbortSignal
  for (const flagVal of [undefined, '', 'false', '1', 'TRUE']) {
    const calls = []
    const fetchStub = async (url, init) => {
      calls.push({ url, init })
      return { ok: true, status: 200, json: async () => ({ session_id: 'sess-off', message: 'Session created' }) }
    }
    const env = flagVal === undefined ? {} : { NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS: flagVal }
    const client = loadTextLabsClient(env, fetchStub, null)
    const ac = new AbortController()
    const res1 = await client.createSession(DECK_UUID, ac.signal)
    assert.equal(res1.session_id, 'sess-off')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://textlabs.example.test/api/canvas/session')
    assert.equal(calls[0].init.method, 'POST')
    assert.deepEqual(plain(calls[0].init.headers), { 'Content-Type': 'application/json' })
    assert.equal(calls[0].init.body, JSON.stringify({ presentation_id: DECK_UUID }))
    assert.equal(calls[0].init.signal, ac.signal)

    await client.createSession(undefined, ac.signal)
    assert.equal(calls[1].init.body, '{}')
    assert.equal(calls[1].init.signal, ac.signal)
  }

  // (b) ON: uses textLabsSignedFetch, attaches X-MR-Identity-Token, preserves body & AbortSignal, re-mints on 401
  const calls = []
  let mintCount = 0
  let sessionAttempts = 0
  const makeJsonRes = (status, body) => {
    const text = JSON.stringify(body)
    const build = () => ({ status, ok: status >= 200 && status < 300, json: async () => JSON.parse(text), clone: () => build() })
    return build()
  }
  const fetchOn = async (url, init = {}) => {
    calls.push({ url, init })
    if (url === '/api/identity/text-labs-token') {
      mintCount += 1
      return makeJsonRes(200, { token: `signed-tok-${mintCount}.sig`, expires_at: Math.floor(Date.now() / 1000) + 540 })
    }
    sessionAttempts += 1
    if (sessionAttempts === 1) {
      return makeJsonRes(401, { detail: { error_code: 'SIGNED_REQUEST_EXPIRED', message: 'expired' } })
    }
    return makeJsonRes(200, { session_id: 'sess-on', message: 'Session created' })
  }
  const signedLib = loadSignedFetch(fetchOn)
  const clientOn = loadTextLabsClient(
    { NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS: 'true' },
    fetchOn,
    () => signedLib,
  )
  const acOn = new AbortController()
  const created = await clientOn.createSession(DECK_UUID, acOn.signal)
  assert.equal(created.session_id, 'sess-on')
  const sessionCalls = calls.filter((c) => c.url === 'https://textlabs.example.test/api/canvas/session')
  assert.equal(sessionCalls.length, 2, 'expired token re-mints and resends once')
  assert.equal(sessionCalls[0].init.headers['X-MR-Identity-Token'], 'signed-tok-1.sig')
  assert.equal(sessionCalls[1].init.headers['X-MR-Identity-Token'], 'signed-tok-2.sig')
  assert.equal(sessionCalls[1].init.headers['Content-Type'], 'application/json')
  assert.equal(sessionCalls[1].init.body, JSON.stringify({ presentation_id: DECK_UUID }))
  assert.equal(sessionCalls[1].init.signal, acOn.signal)

  // (c) ON with pre-aborted AbortSignal: aborts cleanly without dispatching
  const callsBeforeAbort = calls.length
  const aborted = new AbortController()
  aborted.abort()
  await assert.rejects(
    clientOn.createSession(DECK_UUID, aborted.signal),
    (err) => err && err.name === 'AbortError',
  )
  assert.equal(calls.length, callsBeforeAbort, 'pre-aborted signal must not dispatch')
})

const OWNER_B = 'user-studio-beta-020'
const LAYOUT_ORIGIN = 'https://layout.example.test'
const LAYOUT_67E988DD = '67e988dd49f83f9020da4d002fa480e8068a49ce'

function loadLayoutClientMod({ env = {}, fetchImpl, extraGlobals = {} }) {
  return loadModule('lib/layout-service-client.ts', {
    env: { NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_ORIGIN, ...env },
    deps: {
      '@/types/elements': { SLIDE_LAYOUT_DEFAULTS: {} },
      '@/lib/layout-viewer-url-policy': { createLayoutViewerUrlPolicy: () => ({ isAllowed: () => true }) },
      '@/lib/service-url': loadModule('lib/service-url.ts', { env }),
    },
    globals: { fetch: fetchImpl, Headers, TextEncoder, ...extraGlobals },
  })
}

function makePublishSlugWithdrawHarness({
  deckRow,
  sessionUserEmail = 'alpha@example.test',
  dbUser = { id: OWNER_A },
  layoutMod,
}) {
  let stored = { ...deckRow, staleSnapshotIds: [...deckRow.staleSnapshotIds] }
  const afterCallbacks = []
  const teardownCalls = []
  const prisma = {
    user: {
      findUnique: async ({ where }) => (where?.email === sessionUserEmail ? dbUser : null),
    },
    publishedDeck: {
      findUnique: async ({ where }) => {
        if (where?.slug && where.slug === stored.slug) return { ...stored, staleSnapshotIds: [...stored.staleSnapshotIds] }
        if (where?.id && where.id === stored.id) return { ...stored, staleSnapshotIds: [...stored.staleSnapshotIds] }
        return null
      },
      updateMany: async ({ where, data }) => {
        if (where?.id !== stored.id || where?.version !== stored.version) return { count: 0 }
        const next = { ...stored }
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === 'object' && 'increment' in v) next[k] = (next[k] ?? 0) + v.increment
          else next[k] = Array.isArray(v) ? [...v] : v
        }
        stored = next
        return { count: 1 }
      },
    },
  }
  const route = loadModule('app/api/publish/[slug]/route.ts', {
    deps: {
      'next/server': {
        NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) },
        after: (fn) => afterCallbacks.push(fn),
      },
      'next-auth': { getServerSession: async () => (sessionUserEmail ? { user: { email: sessionUserEmail } } : null) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening-core': loadModule('lib/api-hardening-core.ts'),
      '@/lib/prisma': { prisma },
      '@/lib/publish/passcode': { hashPasscode: () => 'h', MIN_PASSCODE_LENGTH: 6 },
      '@/lib/publish/layout': layoutMod,
      '@/lib/publish/serialize': {
        isPublishVisibility: () => true,
        serializePublishedDeck: (d) => ({
          id: d.id,
          slug: d.slug,
          revokedAt: d.revokedAt,
          staleSnapshotIds: [...d.staleSnapshotIds],
          version: d.version,
        }),
      },
      '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example.test' },
      '@/lib/publish/qa-corpus': {
        isLegacyCorpusStatus: () => false,
        refreshQaCorpus: async () => {},
        teardownQaCorpus: async (id) => { teardownCalls.push(id) },
      },
      '@/lib/publish/qa-limits': { clampVisitorBurst: (v) => v, clampVisitorDaily: (v) => v },
      '@/lib/publish/qa': { isQaBackendConfigured: () => false },
    },
  })
  return {
    route,
    getStored: () => ({ ...stored, staleSnapshotIds: [...stored.staleSnapshotIds] }),
    afterCallbacks,
    teardownCalls,
  }
}

await check('8. DELETE /api/publish/[slug] forwards verified user.id to stale & current snapshot deletes, retains cleanup record on failure, and obeys auth OFF', async () => {
  // (a) Auth ON: forwards verified user.id (never browser header), clears stale + current on success
  {
    const fetchCalls = []
    const fetchOk = async (url, init) => {
      fetchCalls.push({ url: String(url), init })
      return { ok: true, status: 200, json: async () => ({}), text: async () => '' }
    }
    const layoutMod = loadModule('lib/publish/layout.ts', {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: PUB_KEY },
      globals: { fetch: fetchOk },
    })
    const harness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-w1',
        slug: 'slug-w1',
        userId: OWNER_A,
        snapshotPresentationId: 'snap-cur-1',
        staleSnapshotIds: ['snap-stale-1'],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      layoutMod,
    })
    const res = await harness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-w1', headers: new Headers({ 'x-deckster-user-id': OWNER_B }) },
      { params: Promise.resolve({ slug: 'slug-w1' }) },
    )
    assert.equal(res.status, 200)
    assert.equal(res.body.snapshotDeleted, true)
    assert.deepEqual(plain(harness.getStored().staleSnapshotIds), [])
    assert.equal(fetchCalls.length, 2)
    assert.equal(fetchCalls[0].url, 'https://layout.example.test/api/presentations/snap-stale-1')
    assert.equal(fetchCalls[1].url, 'https://layout.example.test/api/presentations/snap-cur-1')
    for (const c of fetchCalls) {
      assert.equal(c.init.method, 'DELETE')
      assert.equal(c.init.headers['X-Publish-Key'], PUB_KEY)
      assert.equal(c.init.headers['X-Layout-Service-Token'], SVC_TOKEN)
      assert.equal(c.init.headers['X-Deckster-User-Id'], OWNER_A)
    }
  }

  // (b) Deletion failure retains BOTH failed stale and current snapshot IDs in staleSnapshotIds
  {
    const fetchFail = async () => ({ ok: false, status: 403, json: async () => ({ detail: 'denied' }), text: async () => 'denied' })
    const layoutMod = loadModule('lib/publish/layout.ts', {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: PUB_KEY },
      globals: { fetch: fetchFail },
    })
    const harness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-w2',
        slug: 'slug-w2',
        userId: OWNER_A,
        snapshotPresentationId: 'snap-cur-fail',
        staleSnapshotIds: ['snap-stale-fail'],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      layoutMod,
    })
    const res = await harness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-w2', headers: new Headers() },
      { params: Promise.resolve({ slug: 'slug-w2' }) },
    )
    assert.equal(res.status, 200)
    assert.equal(res.body.snapshotDeleted, false)
    assert.deepEqual(plain(harness.getStored().staleSnapshotIds), ['snap-stale-fail', 'snap-cur-fail'])
  }

  // (c) Auth OFF: sends ONLY X-Publish-Key (zero X-Layout-Service-Token, zero X-Deckster-User-Id)
  {
    const fetchCalls = []
    const layoutMod = loadModule('lib/publish/layout.ts', {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'false', LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: PUB_KEY },
      globals: {
        fetch: async (url, init) => {
          fetchCalls.push({ url: String(url), init })
          return { ok: true, status: 200, json: async () => ({}), text: async () => '' }
        },
      },
    })
    const harness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-w3',
        slug: 'slug-w3',
        userId: OWNER_A,
        snapshotPresentationId: 'snap-cur-off',
        staleSnapshotIds: ['snap-stale-off'],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      layoutMod,
    })
    const res = await harness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-w3', headers: new Headers() },
      { params: Promise.resolve({ slug: 'slug-w3' }) },
    )
    assert.equal(res.status, 200)
    assert.equal(fetchCalls.length, 2)
    for (const c of fetchCalls) {
      assert.deepEqual(plain(c.init.headers), { 'X-Publish-Key': PUB_KEY })
    }
  }

  // (d) Mismatched user: 403 before any Layout call
  {
    let layoutCalls = 0
    const layoutMod = loadModule('lib/publish/layout.ts', {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: PUB_KEY },
      globals: {
        fetch: async () => {
          layoutCalls += 1
          return { ok: true, status: 200, json: async () => ({}), text: async () => '' }
        },
      },
    })
    const harness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-w4',
        slug: 'slug-w4',
        userId: OWNER_A,
        snapshotPresentationId: 'snap-cur-4',
        staleSnapshotIds: ['snap-stale-4'],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      sessionUserEmail: 'beta@example.test',
      dbUser: { id: OWNER_B },
      layoutMod,
    })
    const res = await harness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-w4', headers: new Headers() },
      { params: Promise.resolve({ slug: 'slug-w4' }) },
    )
    assert.equal(res.status, 403)
    assert.equal(layoutCalls, 0)
  }
})

await check('9. lib/layout-service-client.ts getPresentation (arg 3) & updateSlideNarration (arg 5 baseUrl, arg 6 ownerUserId) obey server-only, configured-origin, owner-validation, and auth-OFF rules', async () => {
  // (a) Auth OFF: zero service token & zero owner header
  for (const flagVal of [undefined, '', 'false', '1', 'TRUE']) {
    const calls = []
    const env = { LAYOUT_SERVICE_TOKEN: SVC_TOKEN }
    if (flagVal !== undefined) env.STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED = flagVal
    const client = loadLayoutClientMod({
      env,
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init })
        return { ok: true, status: 200, json: async () => ({ id: 'd1', slides: [], updated_at: 't1' }) }
      },
    })
    await client.getPresentation('d1', undefined, OWNER_A)
    await client.updateSlideNarration('d1', 's1', { script: 'hello' }, 't0', undefined, OWNER_A)
    assert.equal(calls.length, 2)
    assert.equal('headers' in calls[0].init, false, `getPresentation OFF must omit headers for flag=${JSON.stringify(flagVal)}`)
    assert.deepEqual(plain(calls[1].init.headers), { 'Content-Type': 'application/json' })
  }

  // (b) Auth ON (server, configured origin): attaches validated owner + token, preserves arg 5 baseUrl, version tokens, 409 handling
  {
    const calls = []
    let patchCount = 0
    const client = loadLayoutClientMod({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init })
        if (init.method === 'PATCH') {
          patchCount += 1
          if (patchCount === 1) {
            return { ok: false, status: 409, json: async () => ({ current_updated_at: 't-server-2' }) }
          }
          return { ok: true, status: 200, json: async () => ({ ok: true, updated_at: 't-server-3' }) }
        }
        return { ok: true, status: 200, json: async () => ({ id: 'd1', slides: [{ slide_id: 's1' }], updated_at: 't-server-1' }) }
      },
    })

    const pres = await client.getPresentation('d1', undefined, OWNER_A)
    assert.equal(pres.updated_at, 't-server-1')
    assert.deepEqual(plain(calls[0].init.headers), {
      'X-Layout-Service-Token': SVC_TOKEN,
      'X-Deckster-User-Id': OWNER_A,
    })

    // Existing 1-arg caller keeps service token only
    await client.getPresentation('d1')
    assert.deepEqual(plain(calls[1].init.headers), { 'X-Layout-Service-Token': SVC_TOKEN })

    // 409 conflict + retry with undefined arg 5 and ownerUserId arg 6
    const conflict = await client.updateSlideNarration('d1', 's/1', { script: 'v1' }, 't-server-1', undefined, OWNER_A)
    assert.equal(conflict.success, false)
    assert.equal(conflict.status, 409)
    assert.equal(conflict.currentUpdatedAt, 't-server-2')
    assert.equal(calls[2].url, `${LAYOUT_ORIGIN}/api/presentations/d1/slides/s%2F1/narration`)
    assert.deepEqual(plain(calls[2].init.headers), {
      'Content-Type': 'application/json',
      'X-Layout-Service-Token': SVC_TOKEN,
      'X-Deckster-User-Id': OWNER_A,
    })
    assert.equal(calls[2].init.body, JSON.stringify({ script: 'v1', expected_updated_at: 't-server-1' }))

    // Arg 5 as configured baseUrl with trailing slash
    const okWrite = await client.updateSlideNarration(
      'd1',
      's/1',
      { script: 'v1' },
      't-server-2',
      `${LAYOUT_ORIGIN}/`,
      OWNER_A,
    )
    assert.equal(okWrite.success, true)
    assert.equal(okWrite.updatedAt, 't-server-3')
    assert.deepEqual(plain(calls[3].init.headers), {
      'Content-Type': 'application/json',
      'X-Layout-Service-Token': SVC_TOKEN,
      'X-Deckster-User-Id': OWNER_A,
    })

    // Arg 5 as string baseUrl matching configured origin
    await client.updateSlideNarration('d1', 's1', { speaker_notes: 'n' }, 't-server-3', LAYOUT_ORIGIN, OWNER_A)
    assert.deepEqual(plain(calls[4].init.headers), {
      'Content-Type': 'application/json',
      'X-Layout-Service-Token': SVC_TOKEN,
      'X-Deckster-User-Id': OWNER_A,
    })

    // Invalid owner values are NEVER attached (same publish helper validation rule)
    calls.length = 0
    for (const badOwner of ['', '   ', 'a,b', 'a b', 'u\nnewline', 'café', 'x'.repeat(321), undefined]) {
      await client.getPresentation('d1', undefined, badOwner)
      await client.updateSlideNarration('d1', 's1', { script: 'x' }, 't3', undefined, badOwner)
    }
    for (const c of calls) {
      assert.equal(c.init.headers['X-Layout-Service-Token'], SVC_TOKEN)
      assert.equal('X-Deckster-User-Id' in c.init.headers, false)
    }

    // Non-configured origin: attaches NEITHER service token NOR owner header
    calls.length = 0
    for (const foreignUrl of ['https://evil.example.test', 'http://layout.example.test', 'https://layout.example.test:8443']) {
      await client.getPresentation('d1', foreignUrl, OWNER_A)
      await client.updateSlideNarration('d1', 's1', { script: 'x' }, 't3', foreignUrl, OWNER_A)
    }
    assert.equal(calls.length, 6)
    for (const c of calls) {
      assert.equal('X-Layout-Service-Token' in (c.init.headers ?? {}), false)
      assert.equal('X-Deckster-User-Id' in (c.init.headers ?? {}), false)
    }
  }

  // (c) Browser context (window defined): NEVER attaches service token or owner header even if flag ON & owner passed
  {
    const calls = []
    const browserClient = loadLayoutClientMod({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      fetchImpl: async (url, init) => {
        calls.push({ url: String(url), init })
        return { ok: true, status: 200, json: async () => ({ id: 'd1', slides: [], updated_at: 't1' }) }
      },
      extraGlobals: { window: {} },
    })
    await browserClient.getPresentation('d1', undefined, OWNER_A)
    await browserClient.updateSlideNarration('d1', 's1', { script: 'browser' }, 't1', undefined, OWNER_A)
    assert.equal(calls.length, 2)
    assert.equal('headers' in calls[0].init, false)
    assert.deepEqual(plain(calls[1].init.headers), { 'Content-Type': 'application/json' })
  }
})

await check('10. Narration routes (script, render, manifest): private owner forwarding, 409 retry, mismatched identity, old public link never escalates to live draft, and auth OFF parity (0 provider calls)', async () => {
  const buildNarrationRoutes = ({
    env,
    fetchImpl,
    sessionEmail = 'alpha@example.test',
    dbUser = { id: OWNER_A },
    publishedDeck = null,
    ownedSession = null,
    unlockCookieValid = false,
  }) => {
    const clientMod = loadLayoutClientMod({ env, fetchImpl })
    const providerCalls = { draft: 0, tts: 0 }
    const prisma = {
      user: {
        findUnique: async ({ where }) => (where?.email === sessionEmail ? dbUser : null),
      },
      publishedDeck: {
        findUnique: async ({ where }) => (publishedDeck && where?.slug === publishedDeck.slug ? publishedDeck : null),
        update: async () => ({}),
      },
      chatSession: {
        findFirst: async ({ where }) => {
          if (ownedSession && where?.userId === ownedSession.userId && where?.finalPresentationId === ownedSession.finalPresentationId) {
            return { id: ownedSession.id }
          }
          return null
        },
      },
    }
    const baseDeps = {
      'next/server': { NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) } },
      'next-auth': { getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null) },
      'next/headers': { cookies: async () => ({ get: () => (unlockCookieValid ? { value: 'valid-cookie' } : undefined) }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': { prisma },
      '@/lib/layout-service-client': clientMod,
      '@/lib/api-hardening': { requireApprovedUser: async () => null },
      '@/lib/studio-deck-bindings': {
        deckBindingsReadMode: () => 'off',
        findOwnedSessionByBoundFinalPresentation: async () => null,
        noteDeckBindingShadow: () => {},
        resolveAuthoritativeSlotPresentationId: async (_p, args) => args.legacyPresentationId ?? null,
      },
      '@/lib/narration/budget': { resolveBudget: () => ({ narrationMinutes: 10, qaReserveMinutes: 2 }), COMPRESSED_RATIO: 0.5 },
      '@/lib/narration/allocate': { allocate: (slides) => slides.map((s) => ({ slideId: s.slideId, words: 60, compressedWords: 30 })), allocatedSeconds: () => 60 },
      '@/lib/narration/draft': {
        DraftError: class DraftError extends Error {},
        draftSlideScript: async (slide) => {
          providerCalls.draft += 1
          return { full: `Synthetic full for ${slide.title || 'slide'}.`, compressed: 'Synthetic short.' }
        },
      },
      '@/lib/narration/model-router': { narrationCallContext: () => undefined },
      '@/lib/narration/voices': { getVoice: () => ({ id: 'alloy', name: 'Alloy', costPerMinuteUsd: 0.05 }) },
      '@/lib/narration/tts': {
        synthesize: async () => { providerCalls.tts += 1; throw new Error('TTS provider must not be called in synthetic test') },
        isNarrationConfigured: () => false,
        billedCostUsd: async () => null,
        PCM_SAMPLE_RATE: 24000,
        PCM_BYTES_PER_SAMPLE: 2,
      },
      '@/lib/narration/wav': { pcmToWav: (b) => b },
      '@/lib/narration/media-store': { putMedia: async () => ({ ok: false }), mediaStoreStatus: async () => ({ ok: false }) },
      '@/lib/narration/voice-store': { getSessionVoiceId: async () => ({ voiceId: 'alloy' }) },
      '@/lib/narration/segments': {
        findReadySegment: async () => null,
        recordSegment: async () => {},
        segmentPath: () => 'path',
        deckSegmentSummary: async () => ({}),
      },
      '@/lib/wallet': { debitWallet: async () => {}, InsufficientFundsError: class InsufficientFundsError extends Error {} },
      '@/lib/narration/spoken': { DEFAULT_CLOSING_LINE: 'Thank you.' },
      '@/lib/publish/passcode': { unlockCookieName: () => 'ck', verifyUnlockCookie: (_s, _h, v) => v === 'valid-cookie' },
      '@/lib/publish/qa': { isQaBackendConfigured: () => false },
      '@/lib/narration/manifest': {
        buildManifest: async (presentationId, slides, voiceId) => ({
          presentationId,
          voiceId,
          slideIds: slides.map((s) => s.slide_id),
        }),
      },
    }
    return {
      script: loadModule('app/api/narration/script/route.ts', { env, deps: baseDeps, globals: { URL } }),
      render: loadModule('app/api/narration/render/route.ts', { env, deps: baseDeps, globals: { URL } }),
      manifest: loadModule('app/api/narration/manifest/route.ts', { env, deps: baseDeps, globals: { URL } }),
      providerCalls,
    }
  }

  const ownedDeck = {
    slug: 'deck-slug-020',
    userId: OWNER_A,
    sessionId: 'sess-020',
    revokedAt: null,
    visibility: 'public',
    passcodeHash: null,
    narrationEnabled: true,
    narrationBudgetMinutes: 10,
    qaReserveMinutes: 2,
    qaEnabled: false,
    narrationClosingScript: 'Existing closing.',
    session: { finalPresentationId: 'live-deck-020' },
  }

  // (a) script route: Auth ON -> GET + initial PATCH (409) + retry PATCH (200) ALL carry verified OWNER_A
  {
    const fetchCalls = []
    let patchAttempt = 0
    const routes = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      publishedDeck: ownedDeck,
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url: String(url), init })
        if (init.method === 'GET') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 'live-deck-020',
              updated_at: 'v1',
              slides: [{ slide_id: 'slide-1', title: 'Intro', content: { body: 'Revenue grew.' } }],
            }),
          }
        }
        patchAttempt += 1
        if (patchAttempt === 1) {
          return { ok: false, status: 409, json: async () => ({ current_updated_at: 'v2' }) }
        }
        return { ok: true, status: 200, json: async () => ({ ok: true, updated_at: 'v3' }) }
      },
    })
    const res = await routes.script.POST({
      json: async () => ({ slug: 'deck-slug-020', userId: OWNER_B, ownerUserId: OWNER_B }),
      headers: new Headers({ 'x-deckster-user-id': OWNER_B }),
    })
    assert.equal(res.status, 200)
    assert.equal(res.body.written, 1)
    assert.equal(fetchCalls.length, 3, 'GET + initial 409 PATCH + retry 200 PATCH')
    assert.deepEqual(plain(fetchCalls[0].init.headers), {
      'X-Layout-Service-Token': SVC_TOKEN,
      'X-Deckster-User-Id': OWNER_A,
    })
    assert.equal(JSON.parse(fetchCalls[1].init.body).expected_updated_at, 'v1')
    assert.equal(JSON.parse(fetchCalls[2].init.body).expected_updated_at, 'v2')
    for (const idx of [1, 2]) {
      assert.deepEqual(plain(fetchCalls[idx].init.headers), {
        'Content-Type': 'application/json',
        'X-Layout-Service-Token': SVC_TOKEN,
        'X-Deckster-User-Id': OWNER_A,
      })
    }
    assert.equal(routes.providerCalls.tts, 0)
  }

  // (b) script route: Auth OFF -> GET + 409 PATCH + retry PATCH carry ZERO service token / owner header
  {
    const fetchCalls = []
    let patchAttempt = 0
    const routes = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'false', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      publishedDeck: ownedDeck,
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url: String(url), init })
        if (init.method === 'GET') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 'live-deck-020',
              updated_at: 'v1',
              slides: [{ slide_id: 'slide-1', title: 'Intro', content: { body: 'Revenue grew.' } }],
            }),
          }
        }
        patchAttempt += 1
        if (patchAttempt === 1) return { ok: false, status: 409, json: async () => ({ current_updated_at: 'v2' }) }
        return { ok: true, status: 200, json: async () => ({ ok: true, updated_at: 'v3' }) }
      },
    })
    const res = await routes.script.POST({ json: async () => ({ slug: 'deck-slug-020' }) })
    assert.equal(res.status, 200)
    assert.equal(res.body.written, 1)
    assert.equal('headers' in fetchCalls[0].init, false)
    assert.deepEqual(plain(fetchCalls[1].init.headers), { 'Content-Type': 'application/json' })
    assert.deepEqual(plain(fetchCalls[2].init.headers), { 'Content-Type': 'application/json' })
  }

  // (c) script & render routes: mismatched identity returns 404 before any Layout or provider call
  {
    let fetchCount = 0
    const routes = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      sessionEmail: 'beta@example.test',
      dbUser: { id: OWNER_B },
      publishedDeck: ownedDeck,
      fetchImpl: async () => { fetchCount += 1; throw new Error('must not call Layout') },
    })
    const rScript = await routes.script.POST({ json: async () => ({ slug: 'deck-slug-020' }) })
    const rRender = await routes.render.POST({ json: async () => ({ slug: 'deck-slug-020', estimate: true }) })
    assert.equal(rScript.status, 404)
    assert.equal(rRender.status, 404)
    assert.equal(fetchCount, 0)
    assert.equal(routes.providerCalls.draft, 0)
    assert.equal(routes.providerCalls.tts, 0)
  }

  // (d) render route (estimate: true, 0 TTS calls): Auth ON sends OWNER_A, Auth OFF omits headers
  for (const authOn of [true, false]) {
    const fetchCalls = []
    const routes = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: authOn ? 'true' : 'false', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      publishedDeck: ownedDeck,
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url: String(url), init })
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: 'live-deck-020',
            slides: [{ slide_id: 'slide-1', script: 'Hello world from slide one.' }],
          }),
        }
      },
    })
    const res = await routes.render.POST({ json: async () => ({ slug: 'deck-slug-020', estimate: true }) })
    assert.equal(res.status, 200)
    assert.equal(res.body.estimate, true)
    assert.equal(res.body.toRender, 2) // slide full + closing
    assert.equal(routes.providerCalls.tts, 0)
    assert.equal(fetchCalls.length, 1)
    if (authOn) {
      assert.deepEqual(plain(fetchCalls[0].init.headers), {
        'X-Layout-Service-Token': SVC_TOKEN,
        'X-Deckster-User-Id': OWNER_A,
      })
    } else {
      assert.equal('headers' in fetchCalls[0].init, false)
    }
  }

  // (e) manifest route: authorized private preview sends OWNER_A; mismatched identity returns 404; old public link / visitor slug NEVER sends X-Deckster-User-Id!
  {
    const fetchCalls = []
    const routesPriv = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      ownedSession: { id: 'sess-020', userId: OWNER_A, finalPresentationId: 'live-deck-020' },
      fetchImpl: async (url, init) => {
        fetchCalls.push({ url: String(url), init })
        return { ok: true, status: 200, json: async () => ({ id: 'live-deck-020', slides: [{ slide_id: 's1' }] }) }
      },
    })
    const okPriv = await routesPriv.manifest.GET({
      url: 'https://studio.example.test/api/narration/manifest?presentationId=live-deck-020&ownerUserId=spoof',
    })
    assert.equal(okPriv.status, 200)
    assert.deepEqual(plain(okPriv.body.slideIds), ['s1'])
    assert.deepEqual(plain(fetchCalls[0].init.headers), {
      'X-Layout-Service-Token': SVC_TOKEN,
      'X-Deckster-User-Id': OWNER_A,
    })

    // Mismatched identity on private preview -> 404, 0 Layout calls
    let foreignCalls = 0
    const routesForeign = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      sessionEmail: 'beta@example.test',
      dbUser: { id: OWNER_B },
      ownedSession: { id: 'sess-020', userId: OWNER_A, finalPresentationId: 'live-deck-020' },
      fetchImpl: async () => { foreignCalls += 1; throw new Error('must not call Layout') },
    })
    const deniedPriv = await routesForeign.manifest.GET({
      url: 'https://studio.example.test/api/narration/manifest?presentationId=live-deck-020',
    })
    assert.equal(deniedPriv.status, 404)
    assert.equal(foreignCalls, 0)

    // Old public link (visitor slug — anonymous, signed-in non-owner, restricted with unlock cookie, AND combined slug + unowned presentationId)
    // MUST NEVER send X-Deckster-User-Id (never turn a visitor slug into owner access to the live draft)!
    for (const scenario of [
      { label: 'anonymous public slug', sessionEmail: null, dbUser: null, visibility: 'public', unlockCookieValid: false, qs: '?slug=deck-slug-020' },
      { label: 'signed-in visitor public slug', sessionEmail: 'beta@example.test', dbUser: { id: OWNER_B }, visibility: 'public', unlockCookieValid: false, qs: '?slug=deck-slug-020' },
      { label: 'restricted slug with unlock cookie', sessionEmail: null, dbUser: null, visibility: 'restricted', unlockCookieValid: true, qs: '?slug=deck-slug-020' },
      { label: 'public slug + unowned presentationId', sessionEmail: 'beta@example.test', dbUser: { id: OWNER_B }, visibility: 'public', unlockCookieValid: false, qs: '?slug=deck-slug-020&presentationId=live-deck-020' },
      { label: 'owner via restricted slug without presentationId', sessionEmail: 'alpha@example.test', dbUser: { id: OWNER_A }, visibility: 'restricted', unlockCookieValid: false, qs: '?slug=deck-slug-020' },
    ]) {
      const slugCalls = []
      const routesSlug = buildNarrationRoutes({
        env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
        sessionEmail: scenario.sessionEmail,
        dbUser: scenario.dbUser,
        publishedDeck: { ...ownedDeck, visibility: scenario.visibility, passcodeHash: scenario.visibility === 'restricted' ? 'hash' : null },
        ownedSession: { id: 'sess-020', userId: OWNER_A, finalPresentationId: 'live-deck-020' },
        unlockCookieValid: scenario.unlockCookieValid,
        fetchImpl: async (url, init) => {
          slugCalls.push({ url: String(url), init })
          return { ok: false, status: 403, json: async () => ({ detail: 'Verified deck owner required' }) }
        },
      })
      const resSlug = await routesSlug.manifest.GET({
        url: `https://studio.example.test/api/narration/manifest${scenario.qs}`,
      })
      assert.equal(resSlug.status, 200, scenario.label)
      assert.equal(slugCalls.length, 1, scenario.label)
      assert.deepEqual(plain(slugCalls[0].init.headers), { 'X-Layout-Service-Token': SVC_TOKEN }, `${scenario.label}: must omit X-Deckster-User-Id`)
      assert.deepEqual(plain(resSlug.body.slideIds), [], `${scenario.label}: Layout 403 yields zero live-draft slides`)
    }

    // Auth OFF on private preview -> zero headers
    const offCalls = []
    const routesOff = buildNarrationRoutes({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'false', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      ownedSession: { id: 'sess-020', userId: OWNER_A, finalPresentationId: 'live-deck-020' },
      fetchImpl: async (url, init) => {
        offCalls.push({ url: String(url), init })
        return { ok: true, status: 200, json: async () => ({ id: 'live-deck-020', slides: [{ slide_id: 's1' }] }) }
      },
    })
    const resOff = await routesOff.manifest.GET({
      url: 'https://studio.example.test/api/narration/manifest?presentationId=live-deck-020',
    })
    assert.equal(resOff.status, 200)
    assert.equal('headers' in offCalls[0].init, false)
  }
})

function findOfflineLayoutAssets() {
  const repoCandidates = [
    process.env.LAYOUT_020_REPO,
    path.resolve(root, '../../../repos/layout'),
    path.resolve(root, '../layout'),
    '/Users/pramodkrishnan/Software/pre-release-build/repos/layout',
  ].filter(Boolean)
  const pyCandidates = [
    process.env.LAYOUT_020_PYTHON,
    path.resolve(root, '../../../.pyvenv/bin/python'),
    '/Users/pramodkrishnan/Software/pre-release-build/.pyvenv/bin/python',
  ].filter(Boolean)
  let layoutRepo = null
  for (const cand of repoCandidates) {
    try {
      execFileSync('git', ['-C', cand, 'cat-file', '-e', `${LAYOUT_67E988DD}^{commit}`], { env: cleanGitEnv(), stdio: 'ignore' })
      layoutRepo = cand
      break
    } catch {}
  }
  const pythonBin = pyCandidates.find((p) => fs.existsSync(p)) ?? null
  return { layoutRepo, pythonBin }
}

await check('11. Real offline Layout 67e988dd ASGI proof (LAYOUT_SERVICE_OWNER_CHECK_ENABLED=true): withdrawal removes stale+current copies & retains cleanup on failure, private narration reads+409 retry succeed, mismatched/public slug refused', async () => {
  const { layoutRepo, pythonBin } = findOfflineLayoutAssets()
  if (!layoutRepo || !pythonBin) {
    if (process.env.REQUIRE_LAYOUT_67E988DD === '1') {
      assert.fail(`Offline Layout ${LAYOUT_67E988DD} repo or Python venv not found`)
    }
    console.log(`  SKIP real offline Layout ${LAYOUT_67E988DD} cross-check (layout repo or venv not here)`)
    return
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-020-layout-67e988dd-'))
  const archiveDir = path.join(tmpDir, 'layout')
  const storageDir = path.join(tmpDir, 'presentations')
  fs.mkdirSync(archiveDir, { recursive: true })
  fs.mkdirSync(storageDir, { recursive: true })
  let child = null
  const cleanup = () => {
    try { if (child && !child.killed) child.kill('SIGTERM') } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch {}
  }
  process.on('exit', cleanup)

  try {
    const tarBuf = execFileSync('git', ['-C', layoutRepo, 'archive', LAYOUT_67E988DD], { env: cleanGitEnv(), maxBuffer: 64 * 1024 * 1024 })
    execFileSync('tar', ['-x', '-C', archiveDir], { input: tarBuf })

    const bridgePy = `
import asyncio, json, os, sys
real_stdout = sys.stdout
sys.stdout = sys.stderr
sys.path.insert(0, os.environ["ARCHIVE_DIR"])
import httpx
import config, server
from storage import FilesystemPresentationStorage

fs = FilesystemPresentationStorage(storage_dir=os.environ["STORAGE_DIR"])
fs.filesystem = fs
server.storage = fs
config._settings = None
server._DECK_OWNER_CACHE.clear()
server._PUBLISH_SNAPSHOT_CACHE.clear()

async def main():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(server.app), base_url="http://layout.local") as client:
        real_stdout.write(json.dumps({"ready": True}) + "\\n")
        real_stdout.flush()
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            req = json.loads(line)
            if req.get("quit"):
                break
            resp = await client.request(
                req["method"],
                req["path"],
                headers=req.get("headers") or {},
                content=(req.get("body") or "").encode("utf-8") if req.get("body") is not None else None,
            )
            real_stdout.write(json.dumps({
                "id": req["id"],
                "status": resp.status_code,
                "headers": dict(resp.headers),
                "body": resp.text,
            }) + "\\n")
            real_stdout.flush()

asyncio.run(main())
`
    child = spawn(pythonBin, ['-c', bridgePy], {
      cwd: archiveDir,
      env: {
        ...process.env,
        PYTHONDONTWRITEBYTECODE: '1',
        ARCHIVE_DIR: archiveDir,
        STORAGE_DIR: storageDir,
        LAYOUT_AUTH_REQUIRED_ENABLED: 'true',
        LAYOUT_OWNER_PROPAGATION_ENABLED: 'true',
        LAYOUT_SERVICE_OWNER_CHECK_ENABLED: 'true',
        LAYOUT_SERVICE_TOKEN: SVC_TOKEN,
        PUBLISH_DELETE_KEY: PUB_KEY,
        SUPABASE_JWT_SECRET: 'piece-020-offline-jwt-secret-min-32-bytes',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    })

    const rl = readline.createInterface({ input: child.stdout })
    const pending = new Map()
    let readyResolve
    const readyPromise = new Promise((resolve) => { readyResolve = resolve })
    let stderrBuf = ''
    child.stderr.on('data', (chunk) => { stderrBuf += chunk.toString('utf8') })
    child.on('exit', (code) => {
      for (const [, { reject }] of pending) reject(new Error(`Layout bridge exited (${code}): ${stderrBuf.slice(-500)}`))
      pending.clear()
    })
    rl.on('line', (line) => {
      const msg = JSON.parse(line)
      if (msg.ready) { readyResolve(); return }
      const entry = pending.get(msg.id)
      if (entry) { pending.delete(msg.id); entry.resolve(msg) }
    })
    await readyPromise

    let nextId = 1
    const layoutLog = []
    const bridgeFetch = async (url, init = {}) => {
      const u = new URL(String(url))
      assert.equal(u.origin, LAYOUT_ORIGIN, `Unexpected non-layout origin: ${u.origin}`)
      const id = nextId++
      const headers = {}
      if (init.headers) {
        for (const [k, v] of Object.entries(init.headers)) headers[k] = String(v)
      }
      const method = (init.method || 'GET').toUpperCase()
      const body = init.body !== undefined && init.body !== null ? String(init.body) : null
      const res = await new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject })
        child.stdin.write(JSON.stringify({ id, method, path: u.pathname + u.search, headers, body }) + '\n')
      })
      layoutLog.push({ method, path: u.pathname + u.search, headers, status: res.status })
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        headers: new Headers(res.headers),
        text: async () => res.body,
        json: async () => JSON.parse(res.body),
      }
    }

    // 1. Seed OWNER_A deck and OWNER_B deck directly in real offline Layout 67e988dd
    const createDeck = async (owner, title) => {
      const r = await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Layout-Service-Token': SVC_TOKEN,
          'X-Deckster-User-Id': owner,
        },
        body: JSON.stringify({
          title,
          slides: [
            {
              slide_id: 'slide_fixed_001',
              layout: 'L25',
              content: { slide_title: title, rich_content: '<p>Revenue rose 15% in Q4.</p>' },
            },
          ],
        }),
      })
      assert.equal(r.status, 200, `create deck failed: ${await r.text()}`)
      return (await r.json()).id
    }
    const deckA = await createDeck(OWNER_A, 'Alpha Deck')
    const deckB = await createDeck(OWNER_B, 'Beta Deck')

    const publishLayoutOn = loadModule('lib/publish/layout.ts', {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: PUB_KEY },
      globals: { fetch: bridgeFetch },
    })

    // 2. Create stale & current frozen copies for OWNER_A via real Studio snapshotPresentation
    const staleSnap = await publishLayoutOn.snapshotPresentation(deckA, OWNER_A)
    const curSnap = await publishLayoutOn.snapshotPresentation(deckA, OWNER_A)
    assert.ok(staleSnap?.snapshotId && curSnap?.snapshotId)
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${staleSnap.snapshotId}`)).status, 200)
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${curSnap.snapshotId}`)).status, 200)

    // 3. Withdraw via real DELETE /api/publish/[slug] -> BOTH stale and current frozen copies MUST disappear!
    const withdrawHarness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-real-1',
        slug: 'slug-real-1',
        userId: OWNER_A,
        snapshotPresentationId: curSnap.snapshotId,
        staleSnapshotIds: [staleSnap.snapshotId],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      layoutMod: publishLayoutOn,
    })
    const wRes = await withdrawHarness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-real-1', headers: new Headers() },
      { params: Promise.resolve({ slug: 'slug-real-1' }) },
    )
    assert.equal(wRes.status, 200)
    assert.equal(wRes.body.snapshotDeleted, true)
    assert.deepEqual(plain(withdrawHarness.getStored().staleSnapshotIds), [])
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${staleSnap.snapshotId}`)).status, 404, 'stale frozen copy must disappear from Layout 67e988dd')
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${curSnap.snapshotId}`)).status, 404, 'current frozen copy must disappear from Layout 67e988dd')
    // Live source deck remains intact and owner-protected
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${deckA}`, { headers: { 'X-Layout-Service-Token': SVC_TOKEN, 'X-Deckster-User-Id': OWNER_A } })).status, 200)
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${deckA}`, { headers: { 'X-Layout-Service-Token': SVC_TOKEN, 'X-Deckster-User-Id': OWNER_B } })).status, 403)

    // 4. Failure retention against real Layout 67e988dd:
    //    (a) Wrong publish key -> 403 -> cleanup record retained for BOTH stale & current snapshots
    const failStale = await publishLayoutOn.snapshotPresentation(deckA, OWNER_A)
    const failCur = await publishLayoutOn.snapshotPresentation(deckA, OWNER_A)
    const publishLayoutBadKey = loadModule('lib/publish/layout.ts', {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN, LAYOUT_PUBLISH_KEY: 'wrong-key' },
      globals: { fetch: bridgeFetch },
    })
    const badKeyHarness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-real-2',
        slug: 'slug-real-2',
        userId: OWNER_A,
        snapshotPresentationId: failCur.snapshotId,
        staleSnapshotIds: [failStale.snapshotId],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      layoutMod: publishLayoutBadKey,
    })
    const badKeyRes = await badKeyHarness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-real-2', headers: new Headers() },
      { params: Promise.resolve({ slug: 'slug-real-2' }) },
    )
    assert.equal(badKeyRes.status, 200)
    assert.equal(badKeyRes.body.snapshotDeleted, false)
    assert.deepEqual(plain(badKeyHarness.getStored().staleSnapshotIds), [failStale.snapshotId, failCur.snapshotId])
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${failStale.snapshotId}`)).status, 200)
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${failCur.snapshotId}`)).status, 200)

    //    (b) Mismatched foreign snapshot owner (OWNER_A tries to reap OWNER_B's snapshot with valid publish key)
    //        -> Layout 67e988dd refuses 403 because Studio sent verified X-Deckster-User-Id: OWNER_A!
    const snapB = await publishLayoutOn.snapshotPresentation(deckB, OWNER_B)
    const mismatchHarness = makePublishSlugWithdrawHarness({
      deckRow: {
        id: 'pub-real-3',
        slug: 'slug-real-3',
        userId: OWNER_A,
        snapshotPresentationId: snapB.snapshotId,
        staleSnapshotIds: [],
        version: 1,
        revokedAt: null,
        qaCorpusStatus: 'none',
      },
      layoutMod: publishLayoutOn,
    })
    const mismatchRes = await mismatchHarness.route.DELETE(
      { url: 'https://studio.example.test/api/publish/slug-real-3', headers: new Headers() },
      { params: Promise.resolve({ slug: 'slug-real-3' }) },
    )
    assert.equal(mismatchRes.status, 200)
    assert.equal(mismatchRes.body.snapshotDeleted, false)
    assert.deepEqual(plain(mismatchHarness.getStored().staleSnapshotIds), [snapB.snapshotId])
    assert.equal((await bridgeFetch(`${LAYOUT_ORIGIN}/api/presentations/${snapB.snapshotId}`)).status, 200, 'OWNER_B snapshot survives OWNER_A withdrawal attempt')

    // 5. Real offline Layout 67e988dd narration proof: script (with REAL 409 conflict & retry!), render estimate, private manifest, and public slug refusal
    const clientOn = loadLayoutClientMod({
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: SVC_TOKEN },
      fetchImpl: bridgeFetch,
    })
    const makeRealNarrationDeps = ({ sessionEmail = 'alpha@example.test', dbUser = { id: OWNER_A }, deckFinalId = deckA, ownedFinalId = deckA } = {}) => ({
      'next/server': { NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body }) } },
      'next-auth': { getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null) },
      'next/headers': { cookies: async () => ({ get: () => undefined }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/prisma': {
        prisma: {
          user: { findUnique: async ({ where }) => (where?.email === sessionEmail ? dbUser : null) },
          publishedDeck: {
            findUnique: async () => ({
              slug: 'real-slug-a',
              userId: OWNER_A,
              sessionId: 'sess-real-a',
              revokedAt: null,
              visibility: 'public',
              passcodeHash: null,
              narrationEnabled: true,
              narrationBudgetMinutes: 10,
              qaReserveMinutes: 2,
              qaEnabled: false,
              narrationClosingScript: 'Closing.',
              session: { finalPresentationId: deckFinalId },
            }),
            update: async () => ({}),
          },
          chatSession: {
            findFirst: async ({ where }) =>
              where?.userId === dbUser?.id && where?.finalPresentationId === ownedFinalId ? { id: 'sess-real-a' } : null,
          },
        },
      },
      '@/lib/layout-service-client': clientOn,
      '@/lib/api-hardening': { requireApprovedUser: async () => null },
      '@/lib/studio-deck-bindings': {
        deckBindingsReadMode: () => 'off',
        findOwnedSessionByBoundFinalPresentation: async () => null,
        noteDeckBindingShadow: () => {},
        resolveAuthoritativeSlotPresentationId: async (_p, args) => args.legacyPresentationId ?? null,
      },
      '@/lib/narration/budget': { resolveBudget: () => ({ narrationMinutes: 10, qaReserveMinutes: 2 }), COMPRESSED_RATIO: 0.5 },
      '@/lib/narration/allocate': { allocate: (slides) => slides.map((s) => ({ slideId: s.slideId, words: 60, compressedWords: 30 })), allocatedSeconds: () => 60 },
      '@/lib/narration/draft': {
        DraftError: class DraftError extends Error {},
        draftSlideScript: async () => {
          // Bump deckA updated_at concurrently via real Layout 67e988dd so the first PATCH hits a REAL 409!
          const cur = await clientOn.getPresentation(deckA, undefined, OWNER_A)
          const bump = await clientOn.updateSlideNarration(deckA, 'slide_fixed_001', { speaker_notes: 'concurrent note' }, cur.updated_at, undefined, OWNER_A)
          assert.equal(bump.success, true)
          return { full: 'Revenue rose 15% in Q4.', compressed: 'Revenue rose 15%.' }
        },
      },
      '@/lib/narration/model-router': { narrationCallContext: () => undefined },
      '@/lib/narration/voices': { getVoice: () => ({ id: 'alloy', name: 'Alloy', costPerMinuteUsd: 0.05 }) },
      '@/lib/narration/tts': {
        synthesize: async () => { throw new Error('0 provider calls allowed') },
        isNarrationConfigured: () => false,
        billedCostUsd: async () => null,
        PCM_SAMPLE_RATE: 24000,
        PCM_BYTES_PER_SAMPLE: 2,
      },
      '@/lib/narration/wav': { pcmToWav: (b) => b },
      '@/lib/narration/media-store': { putMedia: async () => ({ ok: false }), mediaStoreStatus: async () => ({ ok: false }) },
      '@/lib/narration/voice-store': { getSessionVoiceId: async () => ({ voiceId: 'alloy' }) },
      '@/lib/narration/segments': { findReadySegment: async () => null, recordSegment: async () => {}, segmentPath: () => 'p', deckSegmentSummary: async () => ({}) },
      '@/lib/wallet': { debitWallet: async () => {}, InsufficientFundsError: class InsufficientFundsError extends Error {} },
      '@/lib/narration/spoken': { DEFAULT_CLOSING_LINE: 'Closing.' },
      '@/lib/publish/passcode': { unlockCookieName: () => 'ck', verifyUnlockCookie: () => false },
      '@/lib/publish/qa': { isQaBackendConfigured: () => false },
      '@/lib/narration/manifest': {
        buildManifest: async (presentationId, slides) => ({
          presentationId,
          slideIds: slides.map((s) => s.slide_id),
        }),
      },
    })

    const scriptRoute = loadModule('app/api/narration/script/route.ts', { env: {}, deps: makeRealNarrationDeps(), globals: { URL } })
    const logStart = layoutLog.length
    const sRes = await scriptRoute.POST({ json: async () => ({ slug: 'real-slug-a' }) })
    assert.equal(sRes.status, 200)
    assert.equal(sRes.body.written, 1)
    const patchStatuses = layoutLog.slice(logStart).filter((e) => e.method === 'PATCH' && e.path.endsWith('/narration')).map((e) => e.status)
    assert.deepEqual(patchStatuses, [200, 409, 200], 'concurrent bump (200) -> initial script PATCH (409) -> retry PATCH (200) on real Layout 67e988dd')
    const persistedDeck = await clientOn.getPresentation(deckA, undefined, OWNER_A)
    assert.equal(persistedDeck.slides[0].script, 'Revenue rose 15% in Q4.')

    // render (estimate: true, 0 provider calls) reads persisted script from real Layout 67e988dd
    const renderRoute = loadModule('app/api/narration/render/route.ts', { env: {}, deps: makeRealNarrationDeps(), globals: { URL } })
    const rRes = await renderRoute.POST({ json: async () => ({ slug: 'real-slug-a', estimate: true }) })
    assert.equal(rRes.status, 200)
    assert.equal(rRes.body.toRender, 3) // full + compressed + closing

    // manifest private preview succeeds for OWNER_A on deckA
    const manifestPrivRoute = loadModule('app/api/narration/manifest/route.ts', { env: {}, deps: makeRealNarrationDeps(), globals: { URL } })
    const mPriv = await manifestPrivRoute.GET({ url: `https://studio.example.test/api/narration/manifest?presentationId=${deckA}` })
    assert.equal(mPriv.status, 200)
    assert.deepEqual(plain(mPriv.body.slideIds), ['slide_fixed_001'])

    // manifest private preview with mismatched durable owner on Layout (Studio claims deckB for OWNER_A, Layout enforces OWNER_B) -> Layout 403, 0 slides leaked
    const manifestMismatch = loadModule('app/api/narration/manifest/route.ts', { env: {}, deps: makeRealNarrationDeps({ ownedFinalId: deckB }), globals: { URL } })
    const mMis = await manifestMismatch.GET({ url: `https://studio.example.test/api/narration/manifest?presentationId=${deckB}` })
    assert.equal(mMis.status, 200)
    assert.deepEqual(plain(mMis.body.slideIds), [])

    // manifest old public link (?slug=real-slug-a) -> Studio omits X-Deckster-User-Id -> Layout 67e988dd refuses 403 -> 0 live-draft slides leaked!
    const manifestPub = loadModule('app/api/narration/manifest/route.ts', { env: {}, deps: makeRealNarrationDeps({ sessionEmail: null, dbUser: null }), globals: { URL } })
    const pubLogStart = layoutLog.length
    const mPub = await manifestPub.GET({ url: 'https://studio.example.test/api/narration/manifest?slug=real-slug-a' })
    assert.equal(mPub.status, 200)
    assert.deepEqual(plain(mPub.body.slideIds), [])
    const pubReq = layoutLog.slice(pubLogStart).find((e) => e.method === 'GET' && e.path === `/api/presentations/${deckA}`)
    assert.ok(pubReq, 'public slug attempted GET without owner header')
    assert.equal('X-Deckster-User-Id' in pubReq.headers, false)
    assert.equal(pubReq.status, 403)

    console.log(`  VERIFIED real offline Layout ${LAYOUT_67E988DD.slice(0, 8)} ASGI proof (withdrawal + failure retention + narration script/409-retry/render/manifest)`)
    child.stdin.write(JSON.stringify({ quit: true }) + '\n')
    child.stdin.end()
  } finally {
    cleanup()
  }
})

console.log(`\nALL ${passed} PIECE 020 STUDIO CHECKS PASSED.`)
