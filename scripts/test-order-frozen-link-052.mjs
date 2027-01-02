// Piece 052: Change access without publishing the draft (E05-4, E05-8).
// Plain node: transpile + vm, 0 network, 0 DB, 0 Chrome.
// Run: node scripts/test-order-frozen-link-052.mjs

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { PIECE_052_BASE_COMMIT, strip052FrozenLink } from './studio-052-frozen-link-strip.mjs'
import { strip088SilentPublish } from './studio-088-silent-publish-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))
const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const git = (...args) =>
  execFileSync('git', args, { cwd: root, env: cleanGitEnv(), encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })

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

function loadModule(rel, { env = {}, deps = {}, globals = {} } = {}) {
  const cache = new Map()
  const resolveRel = (spec, from) => {
    const target = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.join(root, path.dirname(from), spec)
    for (const suffix of ['', '.ts', '.tsx', '/index.ts']) {
      const full = target + suffix
      if (fs.existsSync(full) && fs.statSync(full).isFile()) return path.relative(root, full)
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
      process: { env: { ...env } },
      console: { log() {}, warn() {}, error() {}, info() {} },
      URL,
      URLSearchParams,
      Buffer,
      Headers,
      AbortSignal,
      setTimeout,
      clearTimeout,
      ...globals,
    }
    vm.runInNewContext(compileTs(read(fileRel), fileRel), sandbox, { filename: fileRel })
    return mod.exports
  }
  return run(rel)
}

const OWNER_A = 'user-alpha-052'
const OWNER_EMAIL = 'alpha052@example.test'
const LAYOUT_ORIGIN = 'https://layout.example.test'
const SVC_TOKEN = 'piece-052-layout-token'
const PUB_KEY = 'piece-052-publish-delete-key'
const NEXTAUTH_SECRET = 'piece-052-nextauth-secret-32-chars'
const TOO_LONG_ERR = 'Passcode must be 128 characters or fewer.'
const CLEANUP_ERR = 'Old access may still work. Retry removal.'

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

// ---------------------------------------------------------------------------
// Shared in-memory Prisma + real Studio routes harness
// ---------------------------------------------------------------------------
function makePublishHarness({
  env = {},
  initialDeck = null,
  initialSession = null,
  deleteOkFn = async () => ({ ok: true }),
  copyFn = null,
  snapshotFn = null,
  snapshotSlideCount = 4,
  hashSpy = null,
  raceOnUpdateMany = false,
  onCasRace = null,
} = {}) {
  const state = {
    session: initialSession ?? {
      id: 'sess-052',
      userId: OWNER_A,
      title: 'Frozen Deck Title',
      finalPresentationId: 'draft-live-v1',
      slideCount: 4,
    },
    deck: initialDeck ? { ...initialDeck, staleSnapshotIds: [...(initialDeck.staleSnapshotIds ?? [])] } : null,
    dbWrites: [],
    layoutCalls: [],
    hashCalls: [],
    afterQueue: [],
    nextSnap: 10,
    nextSlug: 1,
    casRaceInjected: false,
  }

  const realPasscode = loadModule('lib/publish/passcode.ts', {
    env: { NEXTAUTH_SECRET, ...env },
  })
  const realCore = loadModule('lib/api-hardening-core.ts', { env })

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

  const prisma = {
    user: {
      findUnique: async ({ where }) =>
        where?.email === OWNER_EMAIL || where?.id === OWNER_A ? { id: OWNER_A, email: OWNER_EMAIL, approved: true } : null,
    },
    chatSession: {
      findUnique: async ({ where }) => {
        state.layoutCalls.push(['db.chatSession.findUnique', where.id])
        return where?.id === state.session.id ? { ...state.session } : null
      },
    },
    publishedDeck: {
      findUnique: async ({ where }) => {
        if (!state.deck) return null
        if (where.slug && state.deck.slug !== where.slug) return null
        if (where.sessionId && state.deck.sessionId !== where.sessionId) return null
        if (where.id && state.deck.id !== where.id) return null
        return { ...state.deck, staleSnapshotIds: [...(state.deck.staleSnapshotIds ?? [])] }
      },
      create: async ({ data }) => {
        state.dbWrites.push(['publishedDeck.create', plain(data)])
        const now = new Date('2027-01-01T00:00:00Z')
        state.deck = {
          id: 'pub-052',
          viewCount: 0,
          publishedAt: now,
          republishedAt: null,
          revokedAt: null,
          staleSnapshotIds: [],
          version: 0,
          qaEnabled: false,
          qaAutoAnswer: false,
          qaCorpusStatus: 'none',
          qaCorpusVersion: null,
          qaDailyCap: 50,
          qaMonthlyCap: 500,
          qaVisitorBurstLimit: 10,
          qaVisitorDailyLimit: 40,
          qaTonePreset: 'professional',
          qaToneInstruction: null,
          qaCiteWebSources: false,
          narrationEnabled: false,
          narrationBudgetMinutes: null,
          qaReserveMinutes: null,
          allowPdf: true,
          allowPptx: true,
          ...data,
        }
        return { ...state.deck, staleSnapshotIds: [...state.deck.staleSnapshotIds] }
      },
      updateMany: async ({ where, data }) => {
        state.dbWrites.push(['publishedDeck.updateMany', plain(where), plain(data)])
        if (!state.deck || state.deck.id !== where.id) return { count: 0 }
        if ((raceOnUpdateMany || onCasRace) && !state.casRaceInjected) {
          state.casRaceInjected = true
          if (onCasRace) {
            onCasRace(state.deck)
          } else {
            // Simulate a concurrent republish bumping version + snapshotPresentationId
            state.deck.version += 1
            state.deck.snapshotPresentationId = 'snap-winner-republish'
          }
          return { count: 0 }
        }
        if (where.version !== undefined && state.deck.version !== where.version) return { count: 0 }
        applyUpdate(state.deck, data)
        return { count: 1 }
      },
      update: async ({ where, data }) => {
        state.dbWrites.push(['publishedDeck.update', plain(where), plain(data)])
        if (!state.deck || state.deck.id !== where.id) throw new Error('Not found')
        applyUpdate(state.deck, data)
        return { ...state.deck, staleSnapshotIds: [...state.deck.staleSnapshotIds] }
      },
    },
  }

  const layoutStub = {
    STUDIO_FROZEN_ROTATION_FLAG: 'STUDIO_FROZEN_ROTATION_ENABLED',
    isStudioFrozenRotationEnabled: () => env.STUDIO_FROZEN_ROTATION_ENABLED === 'true',
    getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN,
    copyPublishedSnapshot: async (snapId, owner) => {
      state.layoutCalls.push(['copyPublishedSnapshot', snapId, owner])
      if (copyFn) return copyFn(snapId, owner)
      return { snapshotId: `snap-frozen-${++state.nextSnap}`, sourceId: snapId }
    },
    snapshotPresentation: async (presId, owner) => {
      state.layoutCalls.push(['snapshotPresentation', presId, owner])
      if (snapshotFn) return snapshotFn(presId, owner)
      return { snapshotId: `snap-draft-${++state.nextSnap}`, sourceId: presId }
    },
    deletePresentationSnapshot: async (snapId, owner) => {
      state.layoutCalls.push(['deletePresentationSnapshot', snapId, owner])
      return deleteOkFn(snapId, owner)
    },
    retryDeleteStaleSnapshots: async (ids, ref, owner) => {
      state.layoutCalls.push(['retryDeleteStaleSnapshots', [...(ids ?? [])], ref, owner])
      const unique = Array.from(new Set(ids ?? []))
      const still = []
      for (const id of unique) {
        const { ok } = await deleteOkFn(id, owner)
        if (!ok) still.push(id)
      }
      return still
    },
    getPresentationUpdatedAtWithRetry: async (presId, _a, _d, owner) => {
      state.layoutCalls.push(['getPresentationUpdatedAtWithRetry', presId, owner])
      return '2027-01-01T01:00:00Z'
    },
    getPresentationUpdatedAt: async (presId, owner) => {
      state.layoutCalls.push(['getPresentationUpdatedAt', presId, owner])
      return '2027-01-01T01:00:00Z'
    },
    getSnapshotSlideCountWithRetry: async (snapId, _a, _d, owner) => {
      state.layoutCalls.push(['getSnapshotSlideCountWithRetry', snapId, owner])
      return snapshotSlideCount
    },
    getPresentationMeta: async (presId, owner) => {
      state.layoutCalls.push(['getPresentationMeta', presId, owner])
      return { updatedAt: '2027-01-01T02:00:00Z', slideCount: 5 }
    },
    resolveStalenessBaseline: (before, after) => before ?? after,
  }

  const commonDeps = {
    'next/server': {
      NextResponse: {
        json: (body, init = {}) => ({ status: init.status ?? 200, body, headers: init.headers ?? {} }),
      },
      after: (fn) => {
        state.afterQueue.push(fn)
      },
    },
    'next-auth': { getServerSession: async () => ({ user: { id: OWNER_A, email: OWNER_EMAIL } }) },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/api-hardening': {
      ...realCore,
      requireApprovedUser: async () => null,
    },
    '@/lib/api-hardening-core': realCore,
    '@/lib/prisma': { prisma },
    '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
    '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
    '@/lib/publish/slug': { generateSlug: () => `slug-rot-${state.nextSlug++}` },
    '@/lib/publish/passcode': {
      ...realPasscode,
      hashPasscode: (p) => {
        state.hashCalls.push(p)
        if (hashSpy) hashSpy(p)
        return realPasscode.hashPasscode(p)
      },
    },
    '@/lib/publish/layout': layoutStub,
    '@/lib/publish/qa-corpus': {
      refreshQaCorpus: async () => {},
      teardownQaCorpus: async () => {},
      isLegacyCorpusStatus: (s) => s === 'ready' || s === 'partial' || s === 'slides_ready',
    },
    '@/lib/publish/qa': { isQaBackendConfigured: () => true },
    '@/lib/studio-deck-bindings': {
      resolveAuthoritativeSlotPresentationId: async (_p, a) => {
        state.layoutCalls.push(['resolveAuthoritativeSlotPresentationId', a.route])
        return a.legacyPresentationId ?? null
      },
    },
  }

  const publishRoute = loadModule('app/api/publish/route.ts', { env, deps: commonDeps })
  const slugRoute = loadModule('app/api/publish/[slug]/route.ts', { env, deps: commonDeps })
  const rotateRoute = loadModule('app/api/publish/[slug]/rotate/route.ts', { env, deps: commonDeps })
  const bySessionRoute = loadModule('app/api/publish/by-session/[sessionId]/route.ts', { env, deps: commonDeps })

  const mkReq = (url, body) => ({
    url,
    nextUrl: new URL(url),
    headers: new Headers(),
    json: async () => body,
  })

  return {
    state,
    realPasscode,
    realCore,
    postPublish: (body) => publishRoute.POST(mkReq('https://studio.test/api/publish', body)),
    patchSlug: (slug, body) => slugRoute.PATCH(mkReq(`https://studio.test/api/publish/${slug}`, body), { params: Promise.resolve({ slug }) }),
    deleteSlug: (slug) => slugRoute.DELETE(mkReq(`https://studio.test/api/publish/${slug}`), { params: Promise.resolve({ slug }) }),
    postRotate: (slug) => rotateRoute.POST(mkReq(`https://studio.test/api/publish/${slug}/rotate`, {}), { params: Promise.resolve({ slug }) }),
    getBySession: (sessionId = 'sess-052', qs = '') =>
      bySessionRoute.GET(mkReq(`https://studio.test/api/publish/by-session/${sessionId}${qs}`), { params: Promise.resolve({ sessionId }) }),
  }
}

function makeExistingDeck(extra = {}) {
  return {
    id: 'pub-052',
    slug: 'slug-orig-1',
    userId: OWNER_A,
    sessionId: 'sess-052',
    sourcePresentationId: 'draft-live-v1',
    snapshotPresentationId: 'snap-orig-1',
    sourceUpdatedAt: '2027-01-01T00:00:00Z',
    title: 'Original Published Title',
    slideCount: 4,
    visibility: 'unlisted',
    passcodeHash: null,
    allowPdf: true,
    allowPptx: true,
    staleSnapshotIds: [],
    version: 3,
    viewCount: 12,
    publishedAt: new Date('2027-01-01T00:00:00Z'),
    republishedAt: null,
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
    narrationEnabled: false,
    narrationBudgetMinutes: null,
    qaReserveMinutes: null,
    ...extra,
  }
}

// ===========================================================================
// 1. Switch STUDIO_FROZEN_ROTATION_ENABLED strictly OFF when missing/loose/browser
// ===========================================================================
await check('1. STUDIO_FROZEN_ROTATION_ENABLED defaults strictly OFF (missing, empty, false, 1, TRUE, browser)', async () => {
  for (const val of [undefined, '', 'false', '0', '1', 'TRUE', ' true', 'true ', 'yes', 'on']) {
    const env = val === undefined ? {} : { STUDIO_FROZEN_ROTATION_ENABLED: val }
    const mod = loadModule('lib/publish/layout.ts', {
      env,
      deps: {
        './service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
        '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
      },
    })
    assert.equal(mod.isStudioFrozenRotationEnabled(), false, `expected OFF for ${JSON.stringify(val)}`)
  }
  const onMod = loadModule('lib/publish/layout.ts', {
    env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
    deps: {
      './service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
      '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
    },
  })
  assert.equal(onMod.isStudioFrozenRotationEnabled(), true)

  const browserMod = loadModule('lib/publish/layout.ts', {
    env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
    globals: { window: {} },
    deps: {
      './service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
      '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
    },
  })
  assert.equal(browserMod.isStudioFrozenRotationEnabled(), false)
})

// ===========================================================================
// 2. lib/publish/layout.ts copyPublishedSnapshot sends service auth + verified owner
// ===========================================================================
await check('2. lib/publish/layout.ts copyPublishedSnapshot calls POST /api/publish/copy with service token & verified owner and refuses invalid owners', async () => {
  const calls = []
  const mod = loadModule('lib/publish/layout.ts', {
    env: {
      STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true',
      LAYOUT_SERVICE_TOKEN: SVC_TOKEN,
    },
    deps: {
      './service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
      '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
    },
    globals: {
      fetch: async (url, init) => {
        calls.push({ url, init })
        return {
          ok: true,
          status: 200,
          json: async () => ({ snapshot_id: 'snap-copied-2', source_id: 'snap-orig-1' }),
          text: async () => '',
        }
      },
    },
  })

  const copied = await mod.copyPublishedSnapshot('snap-orig-1', OWNER_A)
  assert.deepEqual(plain(copied), { snapshotId: 'snap-copied-2', sourceId: 'snap-orig-1' })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `${LAYOUT_ORIGIN}/api/publish/copy`)
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(plain(calls[0].init.headers), {
    'Content-Type': 'application/json',
    'X-Deckster-User-Id': OWNER_A,
    'X-Layout-Service-Token': SVC_TOKEN,
  })
  assert.deepEqual(JSON.parse(calls[0].init.body), { snapshot_id: 'snap-orig-1' })

  // Invalid / missing owners refused fail-closed with ZERO fetch calls
  calls.length = 0
  for (const badOwner of [undefined, '', '   ', 'a,b', 'u\nx', 'café', 'x'.repeat(321)]) {
    const res = await mod.copyPublishedSnapshot('snap-orig-1', badOwner)
    assert.equal(res, null, `expected null for invalid owner ${JSON.stringify(badOwner)}`)
  }
  assert.equal(calls.length, 0)
})

// ===========================================================================
// 3. Passcode bounds at 128 and 129 in POST /api/publish & PATCH /api/publish/[slug]
//    (applies BOTH with STUDIO_FROZEN_ROTATION_ENABLED OFF and ON!)
// ===========================================================================
await check('3. Passcode bounds 128/129 enforced in publish POST and slug PATCH (both OFF & ON) with zero copy/hash/write on refusal', async () => {
  const p5 = 'a'.repeat(5)
  const p128 = 'p'.repeat(128)
  const p129 = 'q'.repeat(129)

  for (const flagState of ['false', 'true']) {
    const env = { STUDIO_FROZEN_ROTATION_ENABLED: flagState, NEXTAUTH_SECRET }

    // --- POST /api/publish at 129 -> 400 exact text, zero copy/hash/write, prior link unchanged ---
    {
      const prior = makeExistingDeck({ visibility: 'restricted', passcodeHash: 'scrypt:existing:hash' })
      const h = makePublishHarness({ env, initialDeck: prior })
      const r129 = await h.postPublish({ sessionId: 'sess-052', visibility: 'restricted', passcode: p129 })
      assert.equal(r129.status, 400, `POST 129 flag=${flagState}`)
      assert.equal(r129.body.error, TOO_LONG_ERR)
      assert.equal(h.state.layoutCalls.length, 0, 'zero layout/copy calls on POST 129 refusal')
      assert.equal(h.state.hashCalls.length, 0, 'zero hash calls on POST 129 refusal')
      assert.equal(h.state.dbWrites.length, 0, 'zero DB writes on POST 129 refusal')
      assert.equal(h.state.deck.slug, prior.slug)
      assert.equal(h.state.deck.snapshotPresentationId, prior.snapshotPresentationId)
      assert.equal(h.state.deck.passcodeHash, 'scrypt:existing:hash')
      assert.equal(h.state.deck.version, prior.version)

      // 5 chars -> 400 min length, zero writes/hashes
      const r5 = await h.postPublish({ sessionId: 'sess-052', visibility: 'restricted', passcode: p5 })
      assert.equal(r5.status, 400)
      assert.match(r5.body.error, /at least 6 characters/)
      assert.equal(h.state.hashCalls.length, 0)
      assert.equal(h.state.dbWrites.length, 0)
    }

    // --- POST /api/publish at 128 -> 200, NEVER truncated, unlocks with exact 128-char passcode ---
    {
      const h = makePublishHarness({ env })
      const r128 = await h.postPublish({ sessionId: 'sess-052', visibility: 'restricted', passcode: p128 })
      assert.equal(r128.status, 200, `POST 128 flag=${flagState}`)
      assert.deepEqual(h.state.hashCalls, [p128], 'stored passcode must be exact 128 chars (never truncated)')
      assert.equal(h.realCore.passcodeLengthPlausible(p128, h.realPasscode.MIN_PASSCODE_LENGTH), true)
      assert.equal(h.realPasscode.verifyPasscode(p128, h.state.deck.passcodeHash), true)
      assert.equal(h.realPasscode.verifyPasscode(p128.slice(0, 127), h.state.deck.passcodeHash), false)
    }

    // --- POST /api/publish preserves omitted & empty passcode semantics ---
    {
      const prior = makeExistingDeck({ visibility: 'restricted', passcodeHash: 'scrypt:keep:me' })
      const h = makePublishHarness({ env, initialDeck: prior })
      const rOmitted = await h.postPublish({ sessionId: 'sess-052' })
      assert.equal(rOmitted.status, 200)
      assert.equal(h.state.deck.passcodeHash, 'scrypt:keep:me', 'omitted passcode preserves existing hash')

      const rClear = await h.postPublish({ sessionId: 'sess-052', visibility: 'unlisted', passcode: '' })
      assert.equal(rClear.status, 200)
      assert.equal(h.state.deck.passcodeHash, null, 'empty string clears passcode')
    }

    // --- PATCH /api/publish/[slug] at 129 -> 400 exact text, zero copy/hash/write, prior link unchanged ---
    {
      const prior = makeExistingDeck({ visibility: 'restricted', passcodeHash: 'scrypt:existing:hash' })
      const h = makePublishHarness({ env, initialDeck: prior })
      const r129 = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: p129 })
      assert.equal(r129.status, 400, `PATCH 129 flag=${flagState}`)
      assert.equal(r129.body.error, TOO_LONG_ERR)
      assert.equal(h.state.layoutCalls.length, 0, 'zero copy calls on PATCH 129 refusal')
      assert.equal(h.state.hashCalls.length, 0, 'zero hash calls on PATCH 129 refusal')
      assert.equal(h.state.dbWrites.length, 0, 'zero DB writes on PATCH 129 refusal')
      assert.equal(h.state.deck.slug, prior.slug)
      assert.equal(h.state.deck.snapshotPresentationId, prior.snapshotPresentationId)
      assert.equal(h.state.deck.passcodeHash, 'scrypt:existing:hash')
      assert.equal(h.state.deck.version, prior.version)

      // 5 chars -> 400 min length, zero writes/hashes/copies
      const r5 = await h.patchSlug(prior.slug, { passcode: p5 })
      assert.equal(r5.status, 400)
      assert.match(r5.body.error, /at least 6 characters/)
      assert.equal(h.state.layoutCalls.length, 0)
      assert.equal(h.state.hashCalls.length, 0)
      assert.equal(h.state.dbWrites.length, 0)
    }

    // --- PATCH /api/publish/[slug] at 128 -> 200, NEVER truncated ---
    {
      const prior = makeExistingDeck({ visibility: 'unlisted', passcodeHash: null })
      const h = makePublishHarness({ env, initialDeck: prior })
      const r128 = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: p128 })
      assert.equal(r128.status, 200, `PATCH 128 flag=${flagState}`)
      assert.deepEqual(h.state.hashCalls, [p128], 'PATCH must hash full 128-char passcode without truncation')
      assert.equal(h.realPasscode.verifyPasscode(p128, h.state.deck.passcodeHash), true)
    }

    // --- PATCH /api/publish/[slug] preserves omitted & empty semantics ---
    {
      const prior = makeExistingDeck({ visibility: 'restricted', passcodeHash: 'scrypt:keep:patch' })
      const h = makePublishHarness({ env, initialDeck: prior })
      const rOmitted = await h.patchSlug(prior.slug, { allowPdf: false })
      assert.equal(rOmitted.status, 200)
      assert.equal(h.state.deck.passcodeHash, 'scrypt:keep:patch')

      // Clearing passcode on restricted -> 400, zero copy/write
      const rBadClear = await h.patchSlug(prior.slug, { passcode: '' })
      assert.equal(rBadClear.status, 400)
      assert.equal(h.state.layoutCalls.filter((c) => c[0] === 'copyPublishedSnapshot').length, 0)

      // Clearing passcode while moving to unlisted -> 200, passcodeHash null
      const rGoodClear = await h.patchSlug(prior.slug, { visibility: 'unlisted', passcode: '' })
      assert.equal(rGoodClear.status, 200)
      assert.equal(h.state.deck.passcodeHash, null)
    }
  }
})

// ===========================================================================
// 4. STUDIO_FROZEN_ROTATION_ENABLED OFF parity
// ===========================================================================
await check('4. STUDIO_FROZEN_ROTATION_ENABLED OFF keeps legacy rotate & PATCH behavior without calling copyPublishedSnapshot', async () => {
  const prior = makeExistingDeck()
  const h = makePublishHarness({ env: {}, initialDeck: prior })

  const rPatch = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: 'secret-off-1' })
  assert.equal(rPatch.status, 200)
  assert.equal(h.state.deck.snapshotPresentationId, 'snap-orig-1', 'OFF PATCH does not swap snapshot')
  assert.equal(h.state.layoutCalls.filter((c) => c[0] === 'copyPublishedSnapshot').length, 0)

  const rRot = await h.postRotate(prior.slug)
  assert.equal(rRot.status, 200)
  assert.equal(h.state.layoutCalls.some((c) => c[0] === 'snapshotPresentation'), true, 'OFF rotate still snapshots source')
  assert.equal(h.state.layoutCalls.some((c) => c[0] === 'copyPublishedSnapshot'), false, 'OFF rotate never calls copyPublishedSnapshot')
})

// ===========================================================================
// 5. rotate_frozen (ON): copies ONLY frozen snapshot, preserves title/source/baseline/count, changes slug, defers Q&A
// ===========================================================================
await check('5. rotate_frozen (ON): copies frozen snapshot only, never reads draft, preserves title/source/baseline/count, changes slug, defers Q&A', async () => {
  const prior = makeExistingDeck({
    title: 'Frozen Q4 Title',
    sourcePresentationId: 'draft-live-v1',
    snapshotPresentationId: 'snap-v1',
    sourceUpdatedAt: '2026-12-30T10:00:00Z',
    slideCount: 7,
    qaEnabled: true,
    qaAutoAnswer: true,
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
  })
  const h = makePublishHarness({
    env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
    initialDeck: prior,
    initialSession: {
      id: 'sess-052',
      userId: OWNER_A,
      title: 'EDITED-DRAFT-TITLE-MUST-NOT-LEAK',
      finalPresentationId: 'draft-live-edited-v2',
      slideCount: 15,
    },
  })

  const res = await h.postRotate(prior.slug)
  assert.equal(res.status, 200)
  assert.equal(res.body.snapshotDeleted, true)
  assert.equal(res.body.frozenCopy, true)
  assert.equal(res.body.pendingCleanupCount, 0)

  // Slug AND snapshotPresentationId changed
  assert.notEqual(h.state.deck.slug, prior.slug)
  assert.notEqual(h.state.deck.snapshotPresentationId, 'snap-v1')
  assert.ok(h.state.deck.snapshotPresentationId.startsWith('snap-frozen-'))

  // Title, source, baseline, and slideCount are strictly preserved
  assert.equal(h.state.deck.title, 'Frozen Q4 Title')
  assert.equal(h.state.deck.sourcePresentationId, 'draft-live-v1')
  assert.equal(h.state.deck.sourceUpdatedAt, '2026-12-30T10:00:00Z')
  assert.equal(h.state.deck.slideCount, 7)

  // Q&A deferred until refreshed against the new copy
  assert.equal(h.state.deck.qaCorpusStatus, 'needs_rebuild')
  assert.equal(h.state.deck.qaCorpusVersion, null)

  // ZERO draft reads: no chatSession read, no DeckBinding read, no snapshotPresentation, no updatedAt/slideCount read
  const callNames = h.state.layoutCalls.map((c) => c[0])
  assert.deepEqual(callNames, [
    'copyPublishedSnapshot',
    'retryDeleteStaleSnapshots',
    'deletePresentationSnapshot',
  ])
  assert.deepEqual(h.state.layoutCalls[0], ['copyPublishedSnapshot', 'snap-v1', OWNER_A])
  assert.deepEqual(h.state.layoutCalls[2], ['deletePresentationSnapshot', 'snap-v1', OWNER_A])
  assert.deepEqual(h.state.deck.staleSnapshotIds, [])

  // Legacy Q&A corpus pauses qaAutoAnswer on frozen rotate (004 preserved)
  const legacyDeck = makeExistingDeck({ qaCorpusStatus: 'ready', qaAutoAnswer: true })
  const hLegacy = makePublishHarness({ env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' }, initialDeck: legacyDeck })
  const rLegacy = await hLegacy.postRotate(legacyDeck.slug)
  assert.equal(rLegacy.status, 200)
  assert.equal(hLegacy.state.deck.qaAutoAnswer, false)
  assert.equal(hLegacy.state.deck.qaCorpusStatus, 'needs_rebuild')
})

// ===========================================================================
// 6. passcode_revoke (ON): PATCH passcode or visibility swaps frozen copy, keeps slug, defers Q&A, non-access PATCH does not copy
// ===========================================================================
await check('6. passcode_revoke (ON): PATCH passcode/visibility swaps frozen copy, preserves slug/title/source/baseline/count, defers Q&A; non-access PATCH skips copy', async () => {
  const prior = makeExistingDeck({
    slug: 'slug-stay-same',
    title: 'Board Deck',
    sourcePresentationId: 'draft-live-v1',
    snapshotPresentationId: 'snap-v1',
    sourceUpdatedAt: '2026-12-30T10:00:00Z',
    slideCount: 6,
    visibility: 'unlisted',
    passcodeHash: null,
    qaEnabled: true,
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
  })
  const h = makePublishHarness({ env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' }, initialDeck: prior })

  // 6a. Non-access change (allowPdf) does NOT copy snapshot or defer Q&A
  const rPdf = await h.patchSlug(prior.slug, { allowPdf: false })
  assert.equal(rPdf.status, 200)
  assert.equal(h.state.deck.snapshotPresentationId, 'snap-v1')
  assert.equal(h.state.deck.qaCorpusStatus, 'consent_ready')
  assert.equal(h.state.layoutCalls.length, 0)

  // 6b. Switch to restricted + passcode -> swaps frozen copy, KEEPS slug, preserves metadata, defers Q&A, deletes old copy
  const rRestrict = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: 'my-secret-pass' })
  assert.equal(rRestrict.status, 200)
  assert.equal(rRestrict.body.snapshotDeleted, true)
  const snap2 = h.state.deck.snapshotPresentationId
  assert.notEqual(snap2, 'snap-v1')
  assert.equal(h.state.deck.slug, 'slug-stay-same', 'slug MUST change ONLY on Rotate')
  assert.equal(h.state.deck.title, 'Board Deck')
  assert.equal(h.state.deck.sourcePresentationId, 'draft-live-v1')
  assert.equal(h.state.deck.sourceUpdatedAt, '2026-12-30T10:00:00Z')
  assert.equal(h.state.deck.slideCount, 6)
  assert.equal(h.state.deck.qaCorpusStatus, 'needs_rebuild')
  assert.equal(h.state.deck.qaCorpusVersion, null)
  assert.deepEqual(h.state.layoutCalls[0], ['copyPublishedSnapshot', 'snap-v1', OWNER_A])
  assert.deepEqual(h.state.layoutCalls[2], ['deletePresentationSnapshot', 'snap-v1', OWNER_A])

  // 6c. Change passcode again -> swaps snap2 -> snap3, keeps slug, deletes snap2
  h.state.layoutCalls.length = 0
  const rPass2 = await h.patchSlug(prior.slug, { passcode: 'second-secret-pass' })
  assert.equal(rPass2.status, 200)
  const snap3 = h.state.deck.snapshotPresentationId
  assert.notEqual(snap3, snap2)
  assert.equal(h.state.deck.slug, 'slug-stay-same')
  assert.deepEqual(h.state.layoutCalls[0], ['copyPublishedSnapshot', snap2, OWNER_A])
  assert.deepEqual(h.state.layoutCalls[2], ['deletePresentationSnapshot', snap2, OWNER_A])

  // 6d. Visibility change (restricted -> public) -> swaps snap3 -> snap4, keeps slug, deletes snap3
  h.state.layoutCalls.length = 0
  const rPub = await h.patchSlug(prior.slug, { visibility: 'public' })
  assert.equal(rPub.status, 200)
  assert.notEqual(h.state.deck.snapshotPresentationId, snap3)
  assert.equal(h.state.deck.slug, 'slug-stay-same')
  assert.deepEqual(h.state.layoutCalls[0], ['copyPublishedSnapshot', snap3, OWNER_A])
  assert.deepEqual(h.state.layoutCalls[2], ['deletePresentationSnapshot', snap3, OWNER_A])

  // 6e. Only Republish (POST /api/publish) reads draft finalPresentationId
  h.state.layoutCalls.length = 0
  const rRepub = await h.postPublish({ sessionId: 'sess-052' })
  assert.equal(rRepub.status, 200)
  assert.equal(h.state.layoutCalls.some((c) => c[0] === 'snapshotPresentation' && c[1] === 'draft-live-v1'), true)
})

// ===========================================================================
// 7. Concurrent republish race + losing copy reap (and park fallback if reap fails)
// ===========================================================================
await check('7. Concurrent republish race reaps losing frozen copy (and parks it on winner if reap fails) for both Rotate and PATCH', async () => {
  // 7a. Rotate loses CAS -> losing copy deleted immediately, returns 409
  {
    const prior = makeExistingDeck()
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      raceOnUpdateMany: true,
    })
    const res = await h.postRotate(prior.slug)
    assert.equal(res.status, 409)
    assert.equal(h.state.deck.snapshotPresentationId, 'snap-winner-republish')
    const delCalls = h.state.layoutCalls.filter((c) => c[0] === 'deletePresentationSnapshot')
    assert.equal(delCalls.length, 1)
    assert.ok(delCalls[0][1].startsWith('snap-frozen-'), 'losing frozen copy must be reaped')
    assert.deepEqual(h.state.deck.staleSnapshotIds, [])
  }

  // 7b. Rotate loses CAS AND reap fails -> losing copy parked in winner's staleSnapshotIds
  {
    const prior = makeExistingDeck()
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      raceOnUpdateMany: true,
      deleteOkFn: async () => ({ ok: false }),
    })
    const res = await h.postRotate(prior.slug)
    assert.equal(res.status, 409)
    assert.equal(h.state.deck.staleSnapshotIds.length, 1)
    assert.ok(h.state.deck.staleSnapshotIds[0].startsWith('snap-frozen-'))
  }

  // 7c. Access PATCH loses CAS -> losing copy deleted immediately, returns 409
  {
    const prior = makeExistingDeck()
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      raceOnUpdateMany: true,
    })
    const res = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: 'race-pass-123' })
    assert.equal(res.status, 409)
    const delCalls = h.state.layoutCalls.filter((c) => c[0] === 'deletePresentationSnapshot')
    assert.equal(delCalls.length, 1)
    assert.ok(delCalls[0][1].startsWith('snap-frozen-'))
  }

  // 7d. Access PATCH loses CAS AND reap fails -> losing copy parked in winner's staleSnapshotIds
  {
    const prior = makeExistingDeck()
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      raceOnUpdateMany: true,
      deleteOkFn: async () => ({ ok: false }),
    })
    const res = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: 'race-pass-123' })
    assert.equal(res.status, 409)
    assert.equal(h.state.deck.staleSnapshotIds.length, 1)
    assert.ok(h.state.deck.staleSnapshotIds[0].startsWith('snap-frozen-'))
  }
})

// ===========================================================================
// 8. stale_copy_retry: BOTH rotation OFF and ON across all 4 deletion outcomes
//    (fail older only, fail current only, fail both, fail neither) with real routes + real PublishDialog
// ===========================================================================
await check('8. stale_copy_retry: rotation OFF & ON across all 4 outcomes (older-only, current-only, both, neither) match stored list, dialog warning, Retry removal until zero, and zero extra rotate/copy', async () => {
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  let activeRuntime = null
  function createDialogRuntime() {
    const cells = []
    const effects = []
    let cursor = 0
    let dirty = false
    const changed = (old, deps) => !old || !deps || deps.some((v, i) => !Object.is(v, old.deps?.[i]))
    const api = {
      useState(init) {
        const i = cursor++
        cells[i] ??= { value: typeof init === 'function' ? init() : init }
        const cell = cells[i]
        return [
          cell.value,
          (v) => {
            const next = typeof v === 'function' ? v(cell.value) : v
            if (!Object.is(next, cell.value)) {
              cell.value = next
              dirty = true
            }
          },
        ]
      },
      useRef(init) {
        const i = cursor++
        return (cells[i] ??= { current: init })
      },
      useCallback(fn, deps) {
        const i = cursor++
        const old = cells[i]
        if (changed(old, deps)) cells[i] = { deps, value: fn }
        return cells[i].value
      },
      useMemo(fn, deps) {
        const i = cursor++
        const old = cells[i]
        if (changed(old, deps)) cells[i] = { deps, value: fn() }
        return cells[i].value
      },
      useEffect(fn, deps) {
        const i = cursor++
        const old = cells[i]
        if (changed(old, deps)) {
          cells[i] = { deps, cleanup: old?.cleanup }
          effects.push(() => {
            cells[i].cleanup?.()
            cells[i].cleanup = fn()
          })
        }
      },
    }
    return {
      api,
      render(Component, props) {
        const outer = activeRuntime
        activeRuntime = this
        try {
          for (let i = 0; i < 20; i++) {
            cursor = 0
            dirty = false
            const tree = Component(props)
            while (effects.length) effects.shift()()
            if (!dirty) return tree
          }
          throw new Error('render did not settle')
        } finally {
          activeRuntime = outer
        }
      },
    }
  }
  const reactStub = Object.fromEntries(
    ['useState', 'useRef', 'useCallback', 'useMemo', 'useEffect', 'useLayoutEffect'].map((name) => [
      name,
      (...a) => (name === 'useLayoutEffect' ? activeRuntime.api.useEffect(...a) : activeRuntime.api[name](...a)),
    ])
  )
  reactStub.default = reactStub
  const flat = (node) =>
    Array.isArray(node) ? node.flatMap(flat) : !node || typeof node !== 'object' ? [] : [node, ...flat(node.props?.children)]
  const textOf = (node) =>
    Array.isArray(node)
      ? node.map(textOf).join('')
      : node == null || typeof node === 'boolean'
        ? ''
        : typeof node === 'object'
          ? textOf(node.props?.children)
          : String(node)
  const iconProxy = new Proxy({}, { get: (_, n) => (n === '__esModule' ? false : `Icon:${String(n)}`) })
  const tick = async () => {
    for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0))
  }

  const outcomes = [
    { name: 'fail-only-older', initialFail: ['snap-older-0'] },
    { name: 'fail-only-current', initialFail: ['snap-orig-1'] },
    { name: 'fail-both', initialFail: ['snap-older-0', 'snap-orig-1'] },
    { name: 'fail-neither', initialFail: [] },
  ]

  for (const frozenOn of [false, true]) {
    const modeLabel = frozenOn ? 'ON' : 'OFF'
    for (const outcome of outcomes) {
      const label = `rotate=${modeLabel}/${outcome.name}`
      const failingIds = new Set(outcome.initialFail)
      const prior = makeExistingDeck({
        snapshotPresentationId: 'snap-orig-1',
        staleSnapshotIds: ['snap-older-0'],
        slideCount: 4,
        sourceUpdatedAt: '2027-01-01T00:00:00Z',
      })
      const h = makePublishHarness({
        env: { STUDIO_FROZEN_ROTATION_ENABLED: frozenOn ? 'true' : 'false' },
        initialDeck: prior,
        snapshotSlideCount: 9,
        deleteOkFn: async (id) => ({ ok: !failingIds.has(id) }),
      })

      const httpLog = []
      const toasts = []
      let lastRotateRes = null
      let lastRetryRes = null
      const routeFetch = async (url, init = {}) => {
        const u = String(url)
        const method = init.method ?? 'GET'
        const body = init.body ? JSON.parse(init.body) : null
        httpLog.push({ url: u, method, body })
        if (u.startsWith('/api/publish/by-session/')) {
          const qsIdx = u.indexOf('?')
          const qs = qsIdx >= 0 ? u.slice(qsIdx) : ''
          const sessionId = u.slice('/api/publish/by-session/'.length, qsIdx >= 0 ? qsIdx : undefined)
          const res = await h.getBySession(sessionId, qs)
          return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body }
        }
        if (u.endsWith('/rotate') && method === 'POST') {
          const slug = u.slice('/api/publish/'.length, -'/rotate'.length)
          const res = await h.postRotate(slug)
          lastRotateRes = res
          return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body }
        }
        if (u.startsWith('/api/publish/') && method === 'PATCH') {
          const slug = u.slice('/api/publish/'.length)
          const res = await h.patchSlug(slug, body)
          if (body?.retryCleanup) lastRetryRes = res
          return { ok: res.status >= 200 && res.status < 300, status: res.status, json: async () => res.body }
        }
        throw new Error(`${label}: unexpected dialog fetch ${method} ${u}`)
      }

      const dialogMod = loadModule('components/publish-dialog.tsx', {
        env: {},
        globals: { fetch: routeFetch },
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

      const rt = createDialogRuntime()
      const props = { open: true, onOpenChange: () => {}, sessionId: 'sess-052', deckTitle: 'Original Published Title', slideCount: 4 }
      rt.render(dialogMod.PublishDialog, props)
      await tick()
      let tree = rt.render(dialogMod.PublishDialog, props)

      // Before rotate: stale banner + slide delta (4 vs 5) + initial parked-cleanup warning visible
      assert.ok(textOf(tree).includes('This deck has changed since you published it'), `${label}: stale banner before rotate`)
      assert.ok(textOf(tree).includes('Published 4 slides · deck now has 5'), `${label}: slide delta before rotate`)
      assert.ok(textOf(tree).includes(CLEANUP_ERR), `${label}: initial pending cleanup notice visible`)

      // Arm & confirm Rotate through the real dialog -> real rotate route
      const armBtn = flat(tree).find((n) => n.type === 'Button' && n.props?.title?.includes('Mint a new link'))
      assert.ok(armBtn, `${label}: rotate arm button present`)
      armBtn.props.onClick()
      tree = rt.render(dialogMod.PublishDialog, props)
      const confirmBtn = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Mint new link'))
      assert.ok(confirmBtn, `${label}: rotate confirm button present`)
      toasts.length = 0
      confirmBtn.props.onClick()
      await tick()
      tree = rt.render(dialogMod.PublishDialog, props)

      // Verify exact rotate route response vs stored list
      assert.ok(lastRotateRes, `${label}: rotate route called`)
      assert.equal(lastRotateRes.status, 200, `${label}: rotate HTTP 200`)
      const newSlug = h.state.deck.slug
      const newSnap = h.state.deck.snapshotPresentationId
      assert.notEqual(newSlug, prior.slug, `${label}: new link minted and kept`)
      assert.equal(lastRotateRes.body.deck.slug, newSlug)
      assert.deepEqual(
        new Set(h.state.deck.staleSnapshotIds),
        new Set(outcome.initialFail),
        `${label}: stored staleSnapshotIds must match exact unacknowledged set`,
      )
      assert.equal(
        lastRotateRes.body.pendingCleanupCount,
        h.state.deck.staleSnapshotIds.length,
        `${label}: returned pendingCleanupCount must equal stored list length`,
      )
      assert.equal(
        lastRotateRes.body.snapshotDeleted,
        outcome.initialFail.length === 0,
        `${label}: snapshotDeleted must be false whenever any stale ID remains`,
      )
      if (outcome.initialFail.length > 0) {
        assert.equal(lastRotateRes.body.cleanupError, CLEANUP_ERR, `${label}: exact cleanupError returned`)
      } else {
        assert.equal('cleanupError' in lastRotateRes.body, false, `${label}: no cleanupError when all deleted`)
      }

      // OFF vs ON contract: frozenCopy flag, legacy slideCount & staleness baseline
      if (frozenOn) {
        assert.equal(lastRotateRes.body.frozenCopy, true, `${label}: ON returns frozenCopy: true`)
        assert.equal(h.state.deck.slideCount, 4, `${label}: ON preserves frozen slideCount`)
        assert.equal(h.state.deck.sourceUpdatedAt, '2027-01-01T00:00:00Z', `${label}: ON preserves staleness baseline`)
        assert.ok(textOf(tree).includes('This deck has changed since you published it'), `${label}: ON keeps stale banner`)
        assert.ok(textOf(tree).includes('Published 4 slides · deck now has 5'), `${label}: ON keeps slide delta`)
      } else {
        assert.equal('frozenCopy' in lastRotateRes.body, false, `${label}: OFF must NOT add frozenCopy: true`)
        assert.equal(h.state.deck.slideCount, 9, `${label}: OFF preserves legacy slideCount update (4 -> 9)`)
        assert.equal(h.state.deck.sourceUpdatedAt, '2027-01-01T01:00:00Z', `${label}: OFF preserves legacy staleness re-baseline`)
        assert.equal(textOf(tree).includes('This deck has changed since you published it'), false, `${label}: OFF clears stale banner`)
        assert.equal(textOf(tree).includes('deck now has'), false, `${label}: OFF clears stale slide delta`)
      }

      // Dialog warning, toast, and by-session parity immediately after rotate
      const rBySessAfterRot = await h.getBySession('sess-052')
      if (outcome.initialFail.length > 0) {
        assert.equal(rBySessAfterRot.body.pendingCleanupCount, outcome.initialFail.length, `${label}: by-session count matches stored list`)
        assert.ok(textOf(tree).includes(CLEANUP_ERR), `${label}: dialog warning shown`)
        assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')), `${label}: Retry removal visible`)
        assert.equal(toasts.some((t) => t.title === CLEANUP_ERR && t.variant === 'destructive'), true, `${label}: destructive cleanup toast shown`)
        assert.equal(toasts.some((t) => t.title === 'Link rotated'), false, `${label}: must NOT announce premature Link rotated`)
      } else {
        assert.equal('pendingCleanupCount' in rBySessAfterRot.body, false, `${label}: by-session omits count at zero`)
        assert.equal(textOf(tree).includes(CLEANUP_ERR), false, `${label}: dialog clears warning when neither fails`)
        assert.equal(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')), undefined, `${label}: Retry removal cleared`)
        assert.equal(toasts.some((t) => t.title === 'Link rotated'), true, `${label}: Link rotated toast shown when all removed`)
        assert.equal(toasts.some((t) => t.title === CLEANUP_ERR), false)
      }

      // Retry removal sequence until zero (confirming ZERO extra rotate/copy/snapshot and ONLY acknowledged IDs cleared)
      if (outcome.initialFail.length > 0) {
        const rotateCallsBefore = httpLog.filter((r) => r.url.endsWith('/rotate')).length
        const copyCallsBefore = h.state.layoutCalls.filter((c) => c[0] === 'copyPublishedSnapshot').length
        const snapCallsBefore = h.state.layoutCalls.filter((c) => c[0] === 'snapshotPresentation').length

        // R1: Retry while ALL failing IDs still fail -> clears nothing, warning stays
        toasts.length = 0
        const retryBtnFail = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal'))
        retryBtnFail.props.onClick()
        await tick()
        tree = rt.render(dialogMod.PublishDialog, props)
        assert.equal(lastRetryRes.status, 200)
        assert.equal(lastRetryRes.body.snapshotDeleted, false)
        assert.equal(lastRetryRes.body.pendingCleanupCount, outcome.initialFail.length)
        assert.equal(lastRetryRes.body.pendingCleanupCount, h.state.deck.staleSnapshotIds.length)
        assert.equal(lastRetryRes.body.cleanupError, CLEANUP_ERR)
        assert.deepEqual(new Set(h.state.deck.staleSnapshotIds), new Set(outcome.initialFail), `${label}: unacknowledged deletions stay parked`)
        assert.ok(textOf(tree).includes(CLEANUP_ERR), `${label}: warning persists after failed retry`)
        assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')))

        // R2 (fail-both only): Partial recovery — acknowledge ONLY snap-older-0, keep snap-orig-1 failing -> drops ONLY snap-older-0
        if (outcome.initialFail.length === 2) {
          failingIds.delete('snap-older-0')
          const retryBtnPartial = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal'))
          retryBtnPartial.props.onClick()
          await tick()
          tree = rt.render(dialogMod.PublishDialog, props)
          assert.equal(lastRetryRes.status, 200)
          assert.equal(lastRetryRes.body.snapshotDeleted, false)
          assert.equal(lastRetryRes.body.pendingCleanupCount, 1)
          assert.equal(lastRetryRes.body.pendingCleanupCount, h.state.deck.staleSnapshotIds.length)
          assert.equal(lastRetryRes.body.cleanupError, CLEANUP_ERR)
          assert.deepEqual(h.state.deck.staleSnapshotIds, ['snap-orig-1'], `${label}: partial retry clears ONLY acknowledged snap-older-0`)
          assert.ok(textOf(tree).includes(CLEANUP_ERR), `${label}: warning persists while 1 ID remains`)
          assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')))
        }

        // R3: Final recovery — acknowledge remaining failing IDs -> clears to zero, warning & button disappear
        failingIds.clear()
        toasts.length = 0
        const retryBtnClear = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal'))
        retryBtnClear.props.onClick()
        await tick()
        tree = rt.render(dialogMod.PublishDialog, props)
        assert.equal(lastRetryRes.status, 200)
        assert.equal(lastRetryRes.body.snapshotDeleted, true)
        assert.equal(lastRetryRes.body.pendingCleanupCount, 0)
        assert.equal('cleanupError' in lastRetryRes.body, false)
        assert.deepEqual(h.state.deck.staleSnapshotIds, [], `${label}: final retry clears all acknowledged IDs`)
        assert.equal(textOf(tree).includes(CLEANUP_ERR), false, `${label}: warning clears at zero`)
        assert.equal(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')), undefined, `${label}: Retry removal removed at zero`)
        assert.equal(toasts.some((t) => t.title === 'Previous copy removed'), true, `${label}: removal success toast shown`)

        // by-session omits pendingCleanupCount once zero; link & snapshot untouched; ZERO extra rotate/copy/snapshot
        const rBySessZero = await h.getBySession('sess-052')
        assert.equal('pendingCleanupCount' in rBySessZero.body, false, `${label}: by-session omits count after reaching zero`)
        assert.equal(h.state.deck.slug, newSlug, `${label}: retry keeps rotated slug`)
        assert.equal(h.state.deck.snapshotPresentationId, newSnap, `${label}: retry keeps rotated snapshot`)
        assert.equal(httpLog.filter((r) => r.url.endsWith('/rotate')).length, rotateCallsBefore, `${label}: zero extra rotate on retry`)
        assert.equal(h.state.layoutCalls.filter((c) => c[0] === 'copyPublishedSnapshot').length, copyCallsBefore, `${label}: zero extra copy on retry`)
        assert.equal(h.state.layoutCalls.filter((c) => c[0] === 'snapshotPresentation').length, snapCallsBefore, `${label}: zero extra snapshot on retry`)
      }

      // Confirm dialog's currentSlideCount reflects legacy update (9) when OFF vs preserved (5) when ON
      const repubBtn = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Republish'))
      repubBtn.props.onClick()
      tree = rt.render(dialogMod.PublishDialog, props)
      const wiz = flat(tree).find((n) => n.type === 'PublishWizard')
      assert.equal(wiz.props.slideCount, frozenOn ? 5 : 9, `${label}: dialog currentSlideCount matches ${frozenOn ? 'preserved 5' : 'legacy resnapshot 9'}`)
    }
  }

  // 8e. Rollback check (way back): pending cleanup parked under ON still clears after turning STUDIO_FROZEN_ROTATION_ENABLED OFF!
  const hRollbackOn = makePublishHarness({
    env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
    initialDeck: makeExistingDeck({ snapshotPresentationId: 'snap-orig-1', staleSnapshotIds: ['snap-older-0'] }),
    deleteOkFn: async () => ({ ok: false }),
  })
  const rRotParked = await hRollbackOn.postRotate('slug-orig-1')
  assert.equal(rRotParked.body.pendingCleanupCount, 2)
  const hRollbackOff = makePublishHarness({
    env: { STUDIO_FROZEN_ROTATION_ENABLED: 'false' },
    initialDeck: { ...hRollbackOn.state.deck },
    deleteOkFn: async () => ({ ok: true }),
  })
  const rClearOff = await hRollbackOff.patchSlug(hRollbackOff.state.deck.slug, { retryCleanup: true })
  assert.equal(rClearOff.status, 200)
  assert.equal(rClearOff.body.snapshotDeleted, true)
  assert.equal(rClearOff.body.pendingCleanupCount, 0)
  assert.deepEqual(hRollbackOff.state.deck.staleSnapshotIds, [])
  assert.equal('pendingCleanupCount' in (await hRollbackOff.getBySession('sess-052')).body, false)
})

// ===========================================================================
// 9. Q&A deferral after frozen copy swap (ask route defers with not_ready)
// ===========================================================================
await check('9. Q&A /ask defers with not_ready after frozen rotate/access swap until corpus is refreshed against new copy', async () => {
  const deck = makeExistingDeck({
    slug: 'slug-qa-052',
    qaEnabled: true,
    qaAutoAnswer: true,
    qaCorpusStatus: 'consent_ready',
    qaCorpusVersion: 3,
  })
  const h = makePublishHarness({ env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' }, initialDeck: deck })
  const rPatch = await h.patchSlug(deck.slug, { visibility: 'restricted', passcode: 'qa-secret-123' })
  assert.equal(rPatch.status, 200)
  assert.equal(h.state.deck.qaCorpusStatus, 'needs_rebuild')
  assert.equal(h.state.deck.qaCorpusVersion, null)

  // Verify real qa-corpus.isCorpusUsable rejects needs_rebuild AND real /ask route defers with not_ready
  const qaCorpusMod = loadModule('lib/publish/qa-corpus.ts', {
    deps: {
      '@/lib/prisma': { prisma: {} },
      '@/lib/publish/layout': {},
      '@/lib/publish/qa': {},
      '@/lib/publish/qa-owner': {},
    },
  })
  assert.equal(qaCorpusMod.isCorpusUsable(h.state.deck.qaCorpusStatus), false)
  assert.equal(qaCorpusMod.isCorpusUsable('consent_ready'), true)

  const realQaLimits = loadModule('lib/publish/qa-limits.ts', { env: { NEXTAUTH_SECRET } })
  const researcherCalls = []
  const questionUpdates = []
  const askCookie = h.realPasscode.unlockCookieValue(h.state.deck.slug, h.state.deck.passcodeHash)
  const askCookieName = h.realPasscode.unlockCookieName(h.state.deck.slug)
  const askRoute = loadModule('app/api/publish/[slug]/ask/route.ts', {
    env: { NEXTAUTH_SECRET, PUBLIC_QA_ENABLED: 'true', KNOWLEDGE_API_KEY: 'test-k' },
    deps: {
      'next/server': {
        NextResponse: {
          json: (body, init = {}) => ({ status: init.status ?? 200, body, headers: init.headers ?? {} }),
        },
      },
      'next/headers': {
        cookies: async () => ({
          get: (name) => (name === askCookieName ? { value: askCookie } : undefined),
        }),
      },
      'next-auth': { getServerSession: async () => null },
      '@prisma/client': { Prisma: { TransactionIsolationLevel: { Serializable: 'Serializable' } } },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
      '@/lib/publish/passcode': h.realPasscode,
      '@/lib/publish/layout': { getPresentationJson: async () => ({ metadata: { source: 'publish_snapshot', private_stripped: true } }) },
      '@/lib/publish/qa-citations': { citationsForViewer: () => ({ citations: [], provenanceLine: null }) },
      '@/lib/publish/qa': {
        isQaBackendConfigured: () => true,
        askResearcher: async (...a) => {
          researcherCalls.push(a)
          throw new Error('askResearcher must NOT be called when deferred')
        },
      },
      '@/lib/publish/qa-corpus': {
        expandDeniedSlideRefs: () => [],
        isCanonicalDocumentRef: () => false,
        isCorpusUsable: qaCorpusMod.isCorpusUsable,
        isSnapshotStripped: () => true,
      },
      '@/lib/publish/qa-limits': realQaLimits,
      '@/lib/quota/quota': { getQuotaStatus: async () => ({ tier: 'pro' }), fitsWithinCaps: () => true },
      '@/lib/pricing/tokens': { tokensToUsdCents: () => 0 },
      '@/lib/wallet': { debitWallet: async () => {}, recordPlanUsage: async () => {}, InsufficientFundsError: class extends Error {} },
      '@/lib/prisma': {
        prisma: {
          publishedDeck: {
            findUnique: async () => ({
              ...h.state.deck,
              user: { name: 'Deck Owner', email: OWNER_EMAIL },
            }),
          },
          deckQuestion: {
            update: async ({ where, data }) => {
              questionUpdates.push({ where, data })
              return { id: where.id, ...data }
            },
          },
          $transaction: async (fn) =>
            fn({
              deckQuestion: {
                findUnique: async () => null,
                count: async () => 0,
                create: async ({ data }) => ({ id: data.id, followUpTokenHash: data.followUpTokenHash }),
              },
            }),
        },
      },
    },
  })
  const askRes = await askRoute.POST(
    {
      url: `https://studio.test/api/publish/${h.state.deck.slug}/ask`,
      headers: new Headers({ 'x-forwarded-for': '203.0.113.5' }),
      json: async () => ({
        question: 'What was Q4 revenue?',
        requestId: '11111111-2222-4333-8444-555555555555',
      }),
    },
    { params: Promise.resolve({ slug: h.state.deck.slug }) }
  )
  assert.equal(askRes.status, 200)
  assert.equal(askRes.body.status, 'deferred')
  assert.equal(askRes.body.deferReason, 'not_ready')
  assert.equal(researcherCalls.length, 0, 'Researcher must NOT be called before corpus refresh')
  assert.equal(questionUpdates.at(-1)?.data?.gateReason, 'not_ready')
})

// ===========================================================================
// 10. PublishDialog UI: passcode 128/129 without truncating/submitting, stale preserved on rotation, Retry removal banner
// ===========================================================================
await check('10. PublishDialog shows 128-char error without truncating/submitting, preserves stale indicator on rotation, and shows Retry removal until cleanup completes', async () => {
  const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
  let activeRuntime = null
  function createRuntime() {
    const cells = []
    const effects = []
    let cursor = 0
    let dirty = false
    const changed = (old, deps) => !old || !deps || deps.some((v, i) => !Object.is(v, old.deps?.[i]))
    const api = {
      useState(init) {
        const i = cursor++
        cells[i] ??= { value: typeof init === 'function' ? init() : init }
        const cell = cells[i]
        return [
          cell.value,
          (v) => {
            const next = typeof v === 'function' ? v(cell.value) : v
            if (!Object.is(next, cell.value)) {
              cell.value = next
              dirty = true
            }
          },
        ]
      },
      useRef(init) {
        const i = cursor++
        return (cells[i] ??= { current: init })
      },
      useCallback(fn, deps) {
        const i = cursor++
        const old = cells[i]
        if (changed(old, deps)) cells[i] = { deps, value: fn }
        return cells[i].value
      },
      useMemo(fn, deps) {
        const i = cursor++
        const old = cells[i]
        if (changed(old, deps)) cells[i] = { deps, value: fn() }
        return cells[i].value
      },
      useEffect(fn, deps) {
        const i = cursor++
        const old = cells[i]
        if (changed(old, deps)) {
          cells[i] = { deps, cleanup: old?.cleanup }
          effects.push(() => {
            cells[i].cleanup?.()
            cells[i].cleanup = fn()
          })
        }
      },
    }
    return {
      api,
      render(Component, props) {
        const outer = activeRuntime
        activeRuntime = this
        try {
          for (let i = 0; i < 20; i++) {
            cursor = 0
            dirty = false
            const tree = Component(props)
            while (effects.length) effects.shift()()
            if (!dirty) return tree
          }
          throw new Error('render did not settle')
        } finally {
          activeRuntime = outer
        }
      },
    }
  }
  const reactStub = Object.fromEntries(
    ['useState', 'useRef', 'useCallback', 'useMemo', 'useEffect', 'useLayoutEffect'].map((name) => [
      name,
      (...a) => (name === 'useLayoutEffect' ? activeRuntime.api.useEffect(...a) : activeRuntime.api[name](...a)),
    ])
  )
  reactStub.default = reactStub
  const flat = (node) =>
    Array.isArray(node) ? node.flatMap(flat) : !node || typeof node !== 'object' ? [] : [node, ...flat(node.props?.children)]
  const textOf = (node) =>
    Array.isArray(node)
      ? node.map(textOf).join('')
      : node == null || typeof node === 'boolean'
        ? ''
        : typeof node === 'object'
          ? textOf(node.props?.children)
          : String(node)
  const iconProxy = new Proxy({}, { get: (_, n) => (n === '__esModule' ? false : `Icon:${String(n)}`) })
  const tick = async () => {
    for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0))
  }

  const fetches = []
  const toasts = []
  let retryShouldSucceed = false
  let rotateShouldFailCleanup = true

  const liveDeck = {
    id: 'pub-052',
    slug: 'slug-ui-1',
    sessionId: 'sess-ui-1',
    sourcePresentationId: 'draft-1',
    snapshotPresentationId: 'snap-1',
    title: 'UI Deck',
    slideCount: 4,
    visibility: 'restricted',
    hasPasscode: true,
    allowPdf: true,
    allowPptx: true,
    viewCount: 0,
    publishedAt: '2027-01-01T00:00:00.000Z',
    republishedAt: null,
    revokedAt: null,
    sourceUpdatedAt: '2027-01-01T00:00:00.000Z',
    publicUrl: 'https://deckster.xyz/p/slug-ui-1',
    qaEnabled: false,
    qaCorpusStatus: 'none',
    qaDailyCap: 50,
    qaMonthlyCap: 500,
    qaVisitorBurstLimit: 10,
    qaVisitorDailyLimit: 40,
    qaTonePreset: 'professional',
    qaToneInstruction: null,
    qaCiteWebSources: false,
    qaAutoAnswer: false,
    narrationEnabled: false,
    narrationBudgetMinutes: null,
    qaReserveMinutes: null,
    version: 1,
  }

  const fetchStub = async (url, init = {}) => {
    fetches.push({ url: String(url), method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body) : null })
    if (String(url).includes('?checkStale=1')) {
      return { ok: true, json: async () => ({ deck: liveDeck, staleness: 'stale', isStale: true, currentSlideCount: 7 }) }
    }
    if (String(url).includes('/by-session/')) {
      return { ok: true, json: async () => ({ deck: liveDeck }) }
    }
    if (String(url).endsWith('/rotate')) {
      const rotated = { ...liveDeck, slug: 'slug-ui-2', snapshotPresentationId: 'snap-2', version: 2 }
      return {
        ok: true,
        json: async () => ({
          deck: rotated,
          snapshotDeleted: !rotateShouldFailCleanup,
          frozenCopy: true,
          pendingCleanupCount: rotateShouldFailCleanup ? 1 : 0,
          ...(rotateShouldFailCleanup ? { cleanupError: CLEANUP_ERR } : {}),
        }),
      }
    }
    if (init.method === 'PATCH') {
      const body = JSON.parse(init.body)
      if (body.retryCleanup) {
        return {
          ok: true,
          json: async () => ({
            deck: { ...liveDeck, slug: 'slug-ui-2', snapshotPresentationId: 'snap-2', version: 3 },
            snapshotDeleted: retryShouldSucceed,
            pendingCleanupCount: retryShouldSucceed ? 0 : 1,
            ...(retryShouldSucceed ? {} : { cleanupError: CLEANUP_ERR }),
          }),
        }
      }
      return {
        ok: true,
        json: async () => ({ deck: { ...liveDeck, version: 2 }, snapshotDeleted: true }),
      }
    }
    return { ok: true, json: async () => ({}) }
  }

  const dialogMod = loadModule('components/publish-dialog.tsx', {
    env: {},
    globals: { fetch: fetchStub },
    deps: {
      react: reactStub,
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'lucide-react': iconProxy,
      '@/components/ui/dialog': {
        Dialog: 'Dialog',
        DialogContent: 'DialogContent',
        DialogDescription: 'DialogDescription',
        DialogFooter: 'DialogFooter',
        DialogHeader: 'DialogHeader',
        DialogTitle: 'DialogTitle',
      },
      '@/components/ui/select': {
        Select: 'Select',
        SelectContent: 'SelectContent',
        SelectItem: 'SelectItem',
        SelectTrigger: 'SelectTrigger',
        SelectValue: 'SelectValue',
      },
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

  const rt = createRuntime()
  const props = { open: true, onOpenChange: () => {}, sessionId: 'sess-ui-1', deckTitle: 'UI Deck', slideCount: 4 }
  rt.render(dialogMod.PublishDialog, props)
  await tick()
  let tree = rt.render(dialogMod.PublishDialog, props)

  // Confirm stale banner + slide delta loaded
  assert.ok(textOf(tree).includes('This deck has changed since you published it'), 'stale banner visible before rotate')
  assert.ok(textOf(tree).includes('Published 4 slides · deck now has 7'), 'slide delta visible before rotate')

  // 10a. Type 129-char passcode -> NOT truncated, shows exact error, disables button, zero PATCH sent
  const p129 = 'z'.repeat(129)
  const passInput = flat(tree).find((n) => n.props?.id === 'publish-passcode')
  assert.ok(passInput, 'passcode input rendered')
  assert.equal(passInput.props.maxLength, undefined, 'passcode input must never truncate via maxLength')
  passInput.props.onChange({ target: { value: p129 } })
  tree = rt.render(dialogMod.PublishDialog, props)
  const passInputAfter = flat(tree).find((n) => n.props?.id === 'publish-passcode')
  assert.equal(passInputAfter.props.value.length, 129, '129-char passcode must NOT be truncated')
  assert.ok(textOf(tree).includes(TOO_LONG_ERR), 'exact 128-char error must be shown')
  const updateBtn = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Update passcode'))
  assert.equal(updateBtn.props.disabled, true, 'Update passcode button must be disabled at 129 chars')
  const fetchCountBefore = fetches.length
  updateBtn.props.onClick()
  await tick()
  assert.equal(fetches.length, fetchCountBefore, 'clicking submit at 129 chars must NOT submit')

  // 10b. At 128 chars -> no error, button enabled, submits full 128-char passcode
  const p128 = 'y'.repeat(128)
  passInputAfter.props.onChange({ target: { value: p128 } })
  tree = rt.render(dialogMod.PublishDialog, props)
  assert.equal(textOf(tree).includes(TOO_LONG_ERR), false, '128-char passcode must not show error')
  const updateBtn128 = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Update passcode'))
  assert.equal(updateBtn128.props.disabled, false)
  updateBtn128.props.onClick()
  await tick()
  tree = rt.render(dialogMod.PublishDialog, props)
  const lastPatch = fetches.at(-1)
  assert.equal(lastPatch.method, 'PATCH')
  assert.equal(lastPatch.body.passcode, p128, 'full 128-char passcode submitted verbatim')

  // 10c. Arm & confirm Rotate while cleanup fails -> stale indicator PRESERVED, exact cleanup error + Retry removal shown, no premature success toast!
  const armRotateBtn = flat(tree).find((n) => n.type === 'Button' && n.props?.title?.includes('Mint a new link'))
  armRotateBtn.props.onClick()
  tree = rt.render(dialogMod.PublishDialog, props)
  const confirmRotateBtn = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Mint new link'))
  toasts.length = 0
  confirmRotateBtn.props.onClick()
  await tick()
  tree = rt.render(dialogMod.PublishDialog, props)

  assert.ok(textOf(tree).includes('This deck has changed since you published it'), 'stale banner MUST be preserved after rotation')
  assert.ok(textOf(tree).includes('Published 4 slides · deck now has 7'), 'slide delta MUST be preserved after rotation')
  assert.ok(textOf(tree).includes(CLEANUP_ERR), 'failed cleanup warning must show exact text')
  assert.equal(toasts.some((t) => t.title === 'Link rotated'), false, 'must NEVER report premature success toast when cleanup failed')
  assert.equal(toasts.some((t) => t.title === CLEANUP_ERR && t.variant === 'destructive'), true)

  // 10d. Click Retry removal while STILL failing -> warning + Retry removal remain visible
  const retryBtn1 = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal'))
  assert.ok(retryBtn1, 'Retry removal button must be visible')
  retryShouldSucceed = false
  retryBtn1.props.onClick()
  await tick()
  tree = rt.render(dialogMod.PublishDialog, props)
  assert.equal(fetches.at(-1).body.retryCleanup, true)
  assert.ok(textOf(tree).includes(CLEANUP_ERR), 'warning stays visible while cleanup still fails')
  assert.ok(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')))

  // 10e. Click Retry removal once cleanup succeeds -> warning + Retry removal clear!
  retryShouldSucceed = true
  const retryBtn2 = flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal'))
  retryBtn2.props.onClick()
  await tick()
  tree = rt.render(dialogMod.PublishDialog, props)
  assert.equal(textOf(tree).includes(CLEANUP_ERR), false, 'warning clears once cleanup succeeds')
  assert.equal(flat(tree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')), undefined)

  // 10f. Reopening dialog when by-session reports pendingCleanupCount > 0 immediately shows Retry removal!
  let reopenPending = true
  const reopenFetch = async (url) => {
    if (String(url).includes('?checkStale=1')) {
      return { ok: true, json: async () => ({ deck: liveDeck, staleness: 'current', isStale: false, currentSlideCount: 4 }) }
    }
    return { ok: true, json: async () => ({ deck: liveDeck, ...(reopenPending ? { pendingCleanupCount: 1 } : {}) }) }
  }
  const reopenMod = loadModule('components/publish-dialog.tsx', {
    env: {},
    globals: { fetch: reopenFetch },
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
      '@/hooks/use-toast': { useToast: () => ({ toast: () => {} }) },
      '@/hooks/use-copy-to-clipboard': { useCopyToClipboard: () => ({ copied: false, copy: async () => true }) },
    },
  })
  const rtReopen = createRuntime()
  rtReopen.render(reopenMod.PublishDialog, props)
  await tick()
  const reopenTree = rtReopen.render(reopenMod.PublishDialog, props)
  assert.ok(textOf(reopenTree).includes(CLEANUP_ERR), 'reopened dialog with pending cleanup must show warning')
  assert.ok(flat(reopenTree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal')))

  // 10g. PublishWizard onPublish (runWizard) with 129-char passcode shows exact error and makes ZERO POST /api/publish calls
  const wizFetches = []
  const wizMod = loadModule('components/publish-dialog.tsx', {
    env: {},
    globals: {
      fetch: async (url, init = {}) => {
        wizFetches.push({ url: String(url), method: init.method ?? 'GET' })
        return { ok: true, json: async () => ({ deck: null }) }
      },
    },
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
      '@/hooks/use-toast': { useToast: () => ({ toast: () => {} }) },
      '@/hooks/use-copy-to-clipboard': { useCopyToClipboard: () => ({ copied: false, copy: async () => true }) },
    },
  })
  const rtWiz = createRuntime()
  rtWiz.render(wizMod.PublishDialog, props)
  await tick()
  let wizTree = rtWiz.render(wizMod.PublishDialog, props)
  const wizNode = flat(wizTree).find((n) => n.type === 'PublishWizard')
  assert.ok(wizNode, 'PublishWizard mounted for unpublished deck')
  await wizNode.props.onPublish({
    visibility: 'restricted',
    passcode: 'w'.repeat(129),
    allowPdf: true,
    allowPptx: true,
    qaEnabled: false,
    qaAutoAnswer: false,
    narrationEnabled: false,
    narrationBudgetMinutes: null,
    qaReserveMinutes: null,
    writeScript: false,
    recordNarration: false,
  })
  wizTree = rtWiz.render(wizMod.PublishDialog, props)
  const wizAfter = flat(wizTree).find((n) => n.type === 'PublishWizard')
  assert.equal(wizAfter.props.progress?.[0]?.status, 'failed')
  assert.equal(wizAfter.props.progress?.[0]?.detail, TOO_LONG_ERR)
  assert.equal(wizFetches.some((f) => f.url === '/api/publish' && f.method === 'POST'), false, 'runWizard must not POST >128 passcode')

  // 10h, 10i, 10j, 10k (CA2-2438 §A #1 + REPAIR-GEMINI-C.md):
  // - Non-frozen rotate (frozenCopy absent or false): re-baselines staleness via
  //   stalenessAfterResnapshot(data.deck) AND updates currentSlideCount to data.deck.slideCount
  //   (uses DISTINCT pre-rotate count 6 vs published 4 vs post-rotate 9 so omitting
  //   setCurrentSlideCount fails red!), including when snapshotDeleted is false (cleanup warning preserved).
  // - Failed rotate (HTTP 500): leaves BOTH staleness AND prior currentSlideCount untouched.
  for (const scenario of [
    {
      name: 'frozenCopy absent with sourceUpdatedAt -> current & distinct slideCount 9 updated',
      rotateStatus: 200,
      rotateBody: {
        deck: { ...liveDeck, slug: 'slug-off-1', snapshotPresentationId: 'snap-off-1', slideCount: 9, sourceUpdatedAt: '2027-01-02T00:00:00.000Z', version: 2 },
        snapshotDeleted: true,
      },
      expectStale: false,
      expectUnknown: false,
      expectCleanupPending: false,
      expectSlideCount: 9,
      expectDeltaText: null,
      expectToastTitle: 'Link rotated',
    },
    {
      name: 'frozenCopy: false with sourceUpdatedAt: null -> unknown & distinct slideCount 9 updated',
      rotateStatus: 200,
      rotateBody: {
        deck: { ...liveDeck, slug: 'slug-off-2', snapshotPresentationId: 'snap-off-2', slideCount: 9, sourceUpdatedAt: null, version: 2 },
        snapshotDeleted: true,
        frozenCopy: false,
      },
      expectStale: false,
      expectUnknown: true,
      expectCleanupPending: false,
      expectSlideCount: 9,
      expectDeltaText: null,
      expectToastTitle: 'Link rotated',
    },
    {
      name: 'non-frozen rotate with snapshotDeleted: false -> re-baselines & preserves cleanup warning',
      rotateStatus: 200,
      rotateBody: {
        deck: { ...liveDeck, slug: 'slug-off-3', snapshotPresentationId: 'snap-off-3', slideCount: 9, sourceUpdatedAt: '2027-01-02T00:00:00.000Z', version: 2 },
        snapshotDeleted: false,
        pendingCleanupCount: 1,
        cleanupError: CLEANUP_ERR,
      },
      expectStale: false,
      expectUnknown: false,
      expectCleanupPending: true,
      expectSlideCount: 9,
      expectDeltaText: null,
      expectToastTitle: CLEANUP_ERR,
    },
    {
      name: 'failed rotation (HTTP 500) -> leaves staleness AND prior currentSlideCount (6) untouched',
      rotateStatus: 500,
      rotateBody: { error: 'Layout service unavailable' },
      expectStale: true,
      expectUnknown: false,
      expectCleanupPending: false,
      expectSlideCount: 6,
      expectDeltaText: 'Published 4 slides · deck now has 6',
      expectToastTitle: 'Failed to rotate link',
    },
  ]) {
    const scenarioToasts = []
    const offFetch = async (url, init = {}) => {
      if (String(url).includes('?checkStale=1')) {
        return { ok: true, json: async () => ({ deck: liveDeck, staleness: 'stale', isStale: true, currentSlideCount: 6 }) }
      }
      if (String(url).includes('/by-session/')) {
        return { ok: true, json: async () => ({ deck: liveDeck }) }
      }
      if (String(url).endsWith('/rotate') && init.method === 'POST') {
        return {
          ok: scenario.rotateStatus >= 200 && scenario.rotateStatus < 300,
          status: scenario.rotateStatus,
          json: async () => scenario.rotateBody,
        }
      }
      return { ok: true, json: async () => ({}) }
    }
    const offMod = loadModule('components/publish-dialog.tsx', {
      env: {},
      globals: { fetch: offFetch },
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
        '@/hooks/use-toast': { useToast: () => ({ toast: (t) => scenarioToasts.push(t) }) },
        '@/hooks/use-copy-to-clipboard': { useCopyToClipboard: () => ({ copied: false, copy: async () => true }) },
      },
    })
    const rtOff = createRuntime()
    rtOff.render(offMod.PublishDialog, props)
    await tick()
    let offTree = rtOff.render(offMod.PublishDialog, props)
    assert.ok(textOf(offTree).includes('This deck has changed since you published it'), `${scenario.name}: stale before rotate`)
    assert.ok(textOf(offTree).includes('Published 4 slides · deck now has 6'), `${scenario.name}: distinct pre-rotate slide delta (4 vs 6) visible`)

    const armBtn = flat(offTree).find((n) => n.type === 'Button' && n.props?.title?.includes('Mint a new link'))
    armBtn.props.onClick()
    offTree = rtOff.render(offMod.PublishDialog, props)
    const confirmBtn = flat(offTree).find((n) => n.type === 'Button' && textOf(n).includes('Mint new link'))
    confirmBtn.props.onClick()
    await tick()
    offTree = rtOff.render(offMod.PublishDialog, props)

    const renderedText = textOf(offTree)
    assert.equal(
      renderedText.includes('This deck has changed since you published it'),
      scenario.expectStale,
      `${scenario.name}: staleness state after rotate`,
    )
    assert.equal(
      renderedText.includes('verify whether the published copy is up to date'),
      scenario.expectUnknown,
      `${scenario.name}: unknown freshness verdict must match stalenessAfterResnapshot(data.deck)`,
    )
    if (scenario.expectDeltaText) {
      assert.ok(renderedText.includes(scenario.expectDeltaText), `${scenario.name}: expected slide delta kept`)
    } else {
      assert.equal(renderedText.includes('deck now has'), false, `${scenario.name}: no stale slide delta after count updated to 9`)
    }
    assert.equal(
      renderedText.includes(CLEANUP_ERR),
      scenario.expectCleanupPending,
      `${scenario.name}: cleanup warning banner state`,
    )
    assert.equal(
      Boolean(flat(offTree).find((n) => n.type === 'Button' && textOf(n).includes('Retry removal'))),
      scenario.expectCleanupPending,
      `${scenario.name}: Retry removal button state`,
    )
    assert.equal(
      scenarioToasts.some((t) => t.title === scenario.expectToastTitle),
      true,
      `${scenario.name}: expected toast "${scenario.expectToastTitle}"`,
    )
    if (scenario.expectCleanupPending) {
      assert.equal(
        scenarioToasts.some((t) => t.title === 'Link rotated'),
        false,
        `${scenario.name}: must not show premature Link rotated toast when cleanup failed`,
      )
    }

    // Open Republish wizard to confirm exact currentSlideCount (9 on non-frozen rotate, 6 preserved on failed rotate)
    const republishBtn = flat(offTree).find((n) => n.type === 'Button' && textOf(n).includes('Republish'))
    republishBtn.props.onClick()
    offTree = rtOff.render(offMod.PublishDialog, props)
    const offWiz = flat(offTree).find((n) => n.type === 'PublishWizard')
    assert.equal(
      offWiz.props.slideCount,
      scenario.expectSlideCount,
      `${scenario.name}: currentSlideCount must equal ${scenario.expectSlideCount}`,
    )
  }
})

// ===========================================================================
// 11. CAS retry loop refuses revoked-to-live Republish & concurrent access-PATCH races with 409
// ===========================================================================
await check('11. CAS retry loop refuses revoked-to-live Republish race and concurrent access-PATCH revert/clear races with 409 (benign non-access retry still succeeds)', async () => {
  // 11a. Revoked-to-live Republish race: deck starts revoked; PATCH { visibility: 'restricted', passcode }
  //      loses attempt 0 to concurrent POST /api/publish that revives deck -> attempt 1 MUST return 409
  //      with zero copy calls and zero mutation to the live snapshot or Q&A state.
  {
    const prior = makeExistingDeck({
      revokedAt: new Date('2027-01-01T00:05:00Z'),
      visibility: 'unlisted',
      passcodeHash: null,
      snapshotPresentationId: 'snap-revoked-0',
      qaEnabled: true,
      qaAutoAnswer: true,
      qaCorpusStatus: 'none',
      qaCorpusVersion: null,
      version: 3,
    })
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      onCasRace: (deck) => {
        deck.revokedAt = null
        deck.version += 1
        deck.snapshotPresentationId = 'snap-republished-live'
        deck.qaCorpusStatus = 'consent_ready'
        deck.qaCorpusVersion = 5
      },
    })
    const res = await h.patchSlug(prior.slug, { visibility: 'restricted', passcode: 'secret-pass-123' })
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'Publish state changed, please retry')
    assert.equal(h.state.layoutCalls.filter((c) => c[0] === 'copyPublishedSnapshot').length, 0)
    assert.equal(h.state.deck.visibility, 'unlisted')
    assert.equal(h.state.deck.passcodeHash, null)
    assert.equal(h.state.deck.snapshotPresentationId, 'snap-republished-live')
    assert.equal(h.state.deck.qaCorpusStatus, 'consent_ready')
    assert.equal(h.state.deck.qaCorpusVersion, 5)
    assert.equal(h.state.dbWrites.length, 1, 'attempt 1 must return 409 before issuing a second updateMany')
  }

  // 11b. Concurrent access-PATCH revert race: live unlisted deck receives PATCH { visibility: 'unlisted', allowPdf: false }
  //      while concurrent PATCH switches deck to restricted + snap-2-restricted -> attempt 1 MUST return 409
  //      without reverting visibility or bypassing frozen copy / Q&A deferral.
  {
    const prior = makeExistingDeck({
      visibility: 'unlisted',
      passcodeHash: null,
      allowPdf: true,
      snapshotPresentationId: 'snap-1-unlisted',
      qaEnabled: true,
      qaAutoAnswer: true,
      qaCorpusStatus: 'consent_ready',
      qaCorpusVersion: 4,
      version: 3,
    })
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      onCasRace: (deck) => {
        deck.version += 1
        deck.visibility = 'restricted'
        deck.passcodeHash = 'scrypt:salt:hash-restricted'
        deck.snapshotPresentationId = 'snap-2-restricted'
      },
    })
    const res = await h.patchSlug(prior.slug, { visibility: 'unlisted', allowPdf: false })
    assert.equal(res.status, 409)
    assert.equal(res.body.error, 'Publish state changed, please retry')
    assert.equal(h.state.layoutCalls.filter((c) => c[0] === 'copyPublishedSnapshot').length, 0)
    assert.equal(h.state.deck.visibility, 'restricted')
    assert.equal(h.state.deck.passcodeHash, 'scrypt:salt:hash-restricted')
    assert.equal(h.state.deck.allowPdf, true)
    assert.equal(h.state.deck.snapshotPresentationId, 'snap-2-restricted')
    assert.equal(h.state.deck.qaCorpusStatus, 'consent_ready')
    assert.equal(h.state.deck.qaCorpusVersion, 4)
    assert.equal(h.state.dbWrites.length, 1)
  }

  // 11c. Concurrent passcode-clear race: live unlisted deck with passcodeHash=null receives PATCH { passcode: '', allowPdf: false }
  //      while concurrent PATCH sets a passcode -> attempt 1 sees currentPasscodeChanged=true and returns 409.
  {
    const prior = makeExistingDeck({
      visibility: 'unlisted',
      passcodeHash: null,
      allowPdf: true,
      snapshotPresentationId: 'snap-1-unlisted',
      version: 3,
    })
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      onCasRace: (deck) => {
        deck.version += 1
        deck.passcodeHash = 'scrypt:salt:hash-concurrent'
        deck.snapshotPresentationId = 'snap-2-passcode'
      },
    })
    const res = await h.patchSlug(prior.slug, { passcode: '', allowPdf: false })
    assert.equal(res.status, 409)
    assert.equal(h.state.deck.passcodeHash, 'scrypt:salt:hash-concurrent')
    assert.equal(h.state.deck.allowPdf, true)
    assert.equal(h.state.dbWrites.length, 1)
  }

  // 11d. Benign non-access retry: PATCH { allowPdf: false } (no visibility/passcode) loses attempt 0 to concurrent
  //      access change -> attempt 1 succeeds (200), preserving concurrent visibility/passcode/snapshot.
  {
    const prior = makeExistingDeck({
      visibility: 'unlisted',
      passcodeHash: null,
      allowPdf: true,
      snapshotPresentationId: 'snap-1-unlisted',
      version: 3,
    })
    const h = makePublishHarness({
      env: { STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      initialDeck: prior,
      onCasRace: (deck) => {
        deck.version += 1
        deck.visibility = 'restricted'
        deck.passcodeHash = 'scrypt:salt:hash-restricted'
        deck.snapshotPresentationId = 'snap-2-restricted'
      },
    })
    const res = await h.patchSlug(prior.slug, { allowPdf: false })
    assert.equal(res.status, 200)
    assert.equal(h.state.deck.allowPdf, false)
    assert.equal(h.state.deck.visibility, 'restricted')
    assert.equal(h.state.deck.passcodeHash, 'scrypt:salt:hash-restricted')
    assert.equal(h.state.deck.snapshotPresentationId, 'snap-2-restricted')
  }
})

// ===========================================================================
// 12. Exact-once strip helper restores all 6 modified files byte-for-byte to Piece 020 HEAD
// ===========================================================================
await check('12. studio-052-frozen-link-strip.mjs restores ALL 6 modified Studio files byte-for-byte to repaired 020 (b326b86e) and is idempotent', async () => {
  const { stripCloseDeck058Later } = await import('./studio-058-delete-deck-strip.mjs')
  const { stripUnpublish165Later } = await import('./studio-165-unpublish-strip.mjs')
  for (const rel of [
    'lib/publish/layout.ts',
    'app/api/publish/route.ts',
    'app/api/publish/[slug]/route.ts',
    'app/api/publish/[slug]/rotate/route.ts',
    'app/api/publish/by-session/[sessionId]/route.ts',
    'components/publish-dialog.tsx',
  ]) {
    const cur = stripCloseDeck058Later(rel, stripUnpublish165Later(rel, read(rel)))
    const orig = git('show', `${PIECE_052_BASE_COMMIT}:${rel}`)
    const without088 = strip088SilentPublish(rel, cur)
    const stripped = strip052FrozenLink(rel, without088)
    assert.equal(stripped, orig, `${rel} strip mismatch against ${PIECE_052_BASE_COMMIT}`)
    assert.equal(strip052FrozenLink(rel, stripped), orig, `${rel} strip not idempotent`)
  }

  // Negative self-checks: a changed cleanup branch, extra edit, or missing expected hunk MUST fail.
  for (const rel of [
    'app/api/publish/route.ts',
    'app/api/publish/[slug]/route.ts',
    'components/publish-dialog.tsx',
  ]) {
    const cur = stripCloseDeck058Later(rel, stripUnpublish165Later(rel, read(rel)))
    const orig = git('show', `${PIECE_052_BASE_COMMIT}:${rel}`)
    const expectStripFails = (mutated, label) => {
      let failed = false
      try {
        const res = strip052FrozenLink(rel, strip088SilentPublish(rel, mutated))
        if (res !== orig) failed = true
      } catch {
        failed = true
      }
      assert.equal(failed, true, `${rel}: ${label} must fail historical comparison`)
    }

    // 1. Changed cleanup branch
    const cleanupTarget = 'Old access may still work. Retry removal.'
    assert.ok(cur.includes(cleanupTarget), `${rel}: expected cleanup text present`)
    expectStripFails(cur.replace(cleanupTarget, 'Mutated cleanup branch.'), 'changed cleanup branch')

    // 2. Extra unrelated edit
    expectStripFails(`${cur}\n// unexpected extra edit\n`, 'extra edit')

    // 3. Missing expected 088 hunk
    const missing088Target =
      rel === 'components/publish-dialog.tsx'
        ? "const STUDIO_SILENT_PUBLISH_ENABLED = (() => {"
        : 'function isStudioSilentPublishEnabled(): boolean {'
    assert.ok(cur.includes(missing088Target), `${rel}: expected 088 marker present`)
    assert.throws(
      () => strip088SilentPublish(rel, cur.replace(missing088Target, '// missing 088 hunk')),
      `${rel}: missing expected 088 hunk must throw`,
    )
  }

  // 4. Missing expected 081 hunk in publish-dialog.tsx must also throw
  const dialogCur = stripUnpublish165Later('components/publish-dialog.tsx', read('components/publish-dialog.tsx'))
  assert.throws(
    () =>
      strip088SilentPublish(
        'components/publish-dialog.tsx',
        dialogCur.replace(
          "const STUDIO_STOCK_ONLY_ENABLED = process.env.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === 'true'\n",
          '',
        ),
      ),
    'components/publish-dialog.tsx: missing expected 081 hunk must throw',
  )
})

console.log(`\nALL ${passed} PIECE 052 STUDIO CHECKS PASSED.`)
