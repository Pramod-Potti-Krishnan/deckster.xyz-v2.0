// Piece 020: Carry verified owner through Studio private publish reads and snapshot lifecycle.
// Plain node: transpile + vm, 0 network, 0 DB, 0 Chrome.
// Run: node scripts/test-order-owner-chain-020.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs'
import { strip052FrozenLink } from './studio-052-frozen-link-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })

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

await check('6. studio-020-owner-chain-strip.mjs restores ALL 4 modified Studio files byte-for-byte to pre/join-studio-2 (bd57f184) and is idempotent', () => {
  const base = 'bd57f1848d905888092839ace0a77f4b85b9231f'
  for (const rel of [
    'lib/publish/layout.ts',
    'app/api/publish/route.ts',
    'app/api/publish/by-session/[sessionId]/route.ts',
    'app/api/publish/[slug]/rotate/route.ts',
  ]) {
    const cur = strip052FrozenLink(rel, read(rel))
    const orig = git('show', `${base}:${rel}`)
    const stripped = strip020OwnerChain(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch against ${base}`)
    assert.equal(strip020OwnerChain(rel, stripped), orig, `${rel} strip not idempotent`)
  }
})

console.log(`\nALL ${passed} PIECE 020 STUDIO CHECKS PASSED.`)
