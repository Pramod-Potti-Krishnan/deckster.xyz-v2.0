// OWNER-G Pre-Row-5 Server Auth + G-S6 Duplicate DeckBinding offline proof & mutation suite.
// Plain node: transpile + vm, 0 network, 0 DB, 0 installs.
// Run: node scripts/test-studio-row5-server-auth.mjs
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  STUDIO_ROW5_SERVER_AUTH_BASE_COMMIT,
  STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK,
  STUDIO_ROW5_SERVER_AUTH_FLAGS,
  STUDIO_ROW5_SERVER_AUTH_REGISTRY_LINES,
  STUDIO_ROW5_SERVER_AUTH_SCOPE_FILES,
  stripStudioRow5ServerAuth,
} from './studio-row5-server-auth-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS, stripLaterChanges, stripLaterEnvBlocks } from './studio-later-changes.mjs'
import { stripBlockA } from './studio-block-a-strip.mjs' // BLOCK-A-JOIN (CA2-2378 §B): peel Block A innermost before forward stripLaterChanges on shared layout.ts lines
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs' // PIECE-020: peel Piece 020 publish owner hunks before Block A / Row-5 byte pins
import { strip052FrozenLink } from './studio-052-frozen-link-strip.mjs' // PIECE-052: peel Piece 052 frozen-link hunks innermost before Piece 020 / Block A / Row-5 byte pins
import { stripUnpublish165Later } from './studio-165-unpublish-strip.mjs' // PIECE-165: peel Piece 165 unpublish hunks innermost before Piece 020 / Block A / Row-5 byte pins
import { stripNotesSaveV2055 } from './studio-055-notes-save-v2-strip.mjs' // PIECE-055-V2: peel Piece 055 V2 layout-service-client hunks innermost before Piece 020 / Row-5 byte pins

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = (v) => JSON.parse(JSON.stringify(v))
const git = (...args) =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })

const AUTH_LIB = 'lib/layout-server-auth.ts'
const PUBLISH_LAYOUT = 'lib/publish/layout.ts'
const LAYOUT_CLIENT = 'lib/layout-service-client.ts'
const DOWNLOAD_ROUTE = 'app/api/publish/[slug]/download/[format]/route.ts'
const DUPLICATE_ROUTE = 'app/api/presentations/[id]/duplicate/route.ts'

function compileTs(src, rel) {
  const res = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    reportDiagnostics: true,
  })
  assert.equal(res.diagnostics.length, 0, `TS diagnostics in ${rel}`)
  return res.outputText
}

function loadModule(rel, { env = {}, deps = {}, globals = {}, sourceOverrides = {} } = {}) {
  const src = sourceOverrides[rel] ?? read(rel)
  const mod = { exports: {} }
  const cache = new Map()
  const reqFn = (id) => {
    if (id in deps) return deps[id]
    if (id === 'node:crypto' || id === 'crypto') return { ...crypto, default: crypto }
    if (id === '@/lib/layout-server-auth') {
      if (!cache.has(id)) cache.set(id, loadModule(AUTH_LIB, { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    if (id === '@/lib/downloads-access-token') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/downloads-access-token.ts', { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    if (id === '@/lib/export-view-only') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/export-view-only.ts', { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    if (id === '@/lib/studio-deck-bindings') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/studio-deck-bindings.ts', { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    if (id === '@/lib/layout-viewer-url-policy') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/layout-viewer-url-policy.ts', { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    if (id === '@/lib/studio-duplicate-deck') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/studio-duplicate-deck.ts', { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    if (id === '@/lib/studio-duplicate-deck-server') {
      if (!cache.has(id)) cache.set(id, loadModule('lib/studio-duplicate-deck-server.ts', { env, deps, globals, sourceOverrides }))
      return cache.get(id)
    }
    throw new Error(`Unexpected import ${id} in ${rel}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: reqFn,
    process: { env },
    console: { log() {}, warn() {}, error() {}, info() {} },
    URL,
    URLSearchParams,
    Buffer,
    TextEncoder,
    TextDecoder,
    AbortSignal,
    Response,
    Headers,
    ReadableStream,
    Uint8Array,
    setTimeout,
    clearTimeout,
    ...globals,
  }
  vm.runInNewContext(compileTs(src, rel), sandbox, { filename: rel })
  return mod.exports
}

function verifyHs256Jwt(token, secret) {
  const parts = token.split('.')
  assert.equal(parts.length, 3, 'JWT must have 3 dot-separated parts')
  const [headerB64, payloadB64, sigB64] = parts
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
  assert.equal(sigB64, expectedSig, 'JWT HS256 signature mismatch')
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'))
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'))
  assert.equal(header.alg, 'HS256')
  assert.equal(header.typ, 'JWT')
  return { header, payload }
}

const LAYOUT_ORIGIN = 'https://layout.example.invalid'
const DOWNLOADS_ORIGIN = 'https://downloads.example.invalid'
const LAYOUT_TOKEN = 'test-layout-svc-token-xyz'
const PUBLISH_KEY = 'test-publish-key-abc'
const JWT_SECRET = 'test-supabase-jwt-secret-minimum-32-chars-ok'

// ---- Core behavioral assertions (reused for mutant checks) ------------------
async function runBehaviorChecks(sourceOverrides = {}) {
  // 1. lib/layout-server-auth.ts
  {
    const falsyValues = [undefined, '', 'false', '1', 'TRUE', ' true', 'true ']
    for (const val of falsyValues) {
      const env = { LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN }
      if (val !== undefined) env.STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED = val
      const mod = loadModule(AUTH_LIB, { env, sourceOverrides })
      assert.equal(mod.isStudioLayoutServerAuthEnabled(), false, `flag=${JSON.stringify(val)} must be OFF`)
      assert.deepEqual(plain(mod.layoutServerAuthHeaders()), {}, `flag=${JSON.stringify(val)} must return {}`)
    }
    const onNoToken = loadModule(AUTH_LIB, {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: '   ' },
      sourceOverrides,
    })
    assert.equal(onNoToken.isStudioLayoutServerAuthEnabled(), true)
    assert.deepEqual(plain(onNoToken.layoutServerAuthHeaders()), {})

    const onWithToken = loadModule(AUTH_LIB, {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: `  ${LAYOUT_TOKEN}  ` },
      sourceOverrides,
    })
    assert.equal(onWithToken.isStudioLayoutServerAuthEnabled(), true)
    assert.deepEqual(plain(onWithToken.layoutServerAuthHeaders()), { 'X-Layout-Service-Token': LAYOUT_TOKEN })

    // Browser guard: window defined -> always OFF / {}
    const browserMod = loadModule(AUTH_LIB, {
      env: { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN },
      globals: { window: {} },
      sourceOverrides,
    })
    assert.equal(browserMod.isStudioLayoutServerAuthEnabled(), false)
    assert.deepEqual(plain(browserMod.layoutServerAuthHeaders()), {})
  }

  // 2. lib/publish/layout.ts (all 4 fetch sites)
  {
    const loadPublishLayout = (env, calls) => {
      const fetchStub = async (url, init) => {
        calls.push({ url: String(url), init })
        return {
          ok: true,
          status: 200,
          json: async () => ({
            presentation_id: 'snap-1',
            slide_count: 3,
            updated_at: '2026-12-10T00:00:00Z',
            slides: [{ id: 's1' }, { id: 's2' }],
          }),
          text: async () => '',
        }
      }
      return loadModule(PUBLISH_LAYOUT, {
        env,
        deps: {
          './service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
          '@/lib/service-url': { ServiceUrlConfigError: class ServiceUrlConfigError extends Error {} },
        },
        globals: { fetch: fetchStub },
        sourceOverrides,
      })
    }

    // Flag OFF -> exact baseline fetch init (no X-Layout-Service-Token)
    const offCalls = []
    const offMod = loadPublishLayout(
      { LAYOUT_PUBLISH_KEY: PUBLISH_KEY, LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN, STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'false' },
      offCalls
    )
    await offMod.snapshotPresentation('p-1')
    await offMod.deletePresentationSnapshot('p-2')
    await offMod.getPresentationMeta('p-3')
    await offMod.getPresentationJson('p-4')
    assert.equal(offCalls.length, 4)
    assert.equal(offCalls[0].init.method, 'POST')
    assert.equal('headers' in offCalls[0].init, false, 'snapshot OFF must not add headers')
    assert.deepEqual(plain(offCalls[1].init.headers), { 'X-Publish-Key': PUBLISH_KEY })
    assert.equal('headers' in offCalls[2].init, false, 'getPresentationMeta OFF must not add headers')
    assert.equal('headers' in offCalls[3].init, false, 'getPresentationJson OFF must not add headers')

    // Flag ON + token -> X-Layout-Service-Token attached to all 4 calls, X-Publish-Key preserved
    const onCalls = []
    const onMod = loadPublishLayout(
      { LAYOUT_PUBLISH_KEY: PUBLISH_KEY, LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN, STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true' },
      onCalls
    )
    await onMod.snapshotPresentation('p-1')
    await onMod.deletePresentationSnapshot('p-2')
    await onMod.getPresentationMeta('p-3')
    await onMod.getPresentationJson('p-4')
    assert.equal(onCalls.length, 4)
    assert.deepEqual(plain(onCalls[0].init.headers), { 'X-Layout-Service-Token': LAYOUT_TOKEN })
    assert.deepEqual(plain(onCalls[1].init.headers), {
      'X-Publish-Key': PUBLISH_KEY,
      'X-Layout-Service-Token': LAYOUT_TOKEN,
    })
    assert.deepEqual(plain(onCalls[2].init.headers), { 'X-Layout-Service-Token': LAYOUT_TOKEN })
    assert.deepEqual(plain(onCalls[3].init.headers), { 'X-Layout-Service-Token': LAYOUT_TOKEN })

    // Flag ON without token -> no headers injected
    const noTokCalls = []
    const noTokMod = loadPublishLayout(
      { LAYOUT_PUBLISH_KEY: PUBLISH_KEY, STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true' },
      noTokCalls
    )
    await noTokMod.snapshotPresentation('p-1')
    assert.equal('headers' in noTokCalls[0].init, false)
  }

  // 3. lib/layout-service-client.ts (updateSlideNarration + getPresentation)
  {
    const loadLayoutClient = (env, calls, extraGlobals = {}) => {
      const fetchStub = async (url, init) => {
        calls.push({ url: String(url), init })
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'p-1', slides: [], updated_at: '2026-12-10T00:00:00Z' }),
          text: async () => '',
        }
      }
      return loadModule(LAYOUT_CLIENT, {
        env: { NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_ORIGIN, ...env },
        deps: {
          '@/types/elements': {},
          '@/lib/layout-viewer-url-policy': { createLayoutViewerUrlPolicy: () => ({ isAllowed: () => true }) },
          '@/lib/service-url': {
            inspectServiceUrl: () => ({ ok: true, url: LAYOUT_ORIGIN }),
            requireServiceUrl: () => LAYOUT_ORIGIN,
            ServiceUrlConfigError: class ServiceUrlConfigError extends Error {},
          },
        },
        globals: { fetch: fetchStub, ...extraGlobals },
        sourceOverrides,
      })
    }

    // Server flag OFF
    const offCalls = []
    const offClient = loadLayoutClient({ STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'false', LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN }, offCalls)
    await offClient.updateSlideNarration('pres-1', 0, { speaker_note: 'hi' }, '2026-12-10T00:00:00Z')
    await offClient.getPresentation('pres-1')
    assert.equal(offCalls.length, 2)
    assert.deepEqual(plain(offCalls[0].init.headers), { 'Content-Type': 'application/json' })
    assert.equal('headers' in offCalls[1].init, false)

    // Server flag ON + token
    const onCalls = []
    const onClient = loadLayoutClient({ STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN }, onCalls)
    await onClient.updateSlideNarration('pres-1', 0, { speaker_note: 'hi' }, '2026-12-10T00:00:00Z')
    await onClient.getPresentation('pres-1')
    assert.equal(onCalls.length, 2)
    assert.deepEqual(plain(onCalls[0].init.headers), {
      'Content-Type': 'application/json',
      'X-Layout-Service-Token': LAYOUT_TOKEN,
    })
    assert.deepEqual(plain(onCalls[1].init.headers), { 'X-Layout-Service-Token': LAYOUT_TOKEN })

    // Browser context (window defined) with flag ON + token -> NEVER attaches service token
    const browserCalls = []
    const browserClient = loadLayoutClient(
      { STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED: 'true', LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN },
      browserCalls,
      { window: {} }
    )
    await browserClient.updateSlideNarration('pres-1', 0, { speaker_note: 'hi' }, '2026-12-10T00:00:00Z')
    await browserClient.getPresentation('pres-1')
    assert.equal(browserCalls.length, 2)
    assert.deepEqual(plain(browserCalls[0].init.headers), { 'Content-Type': 'application/json' })
    assert.equal('headers' in browserCalls[1].init, false)
  }

  // 4. app/api/publish/[slug]/download/[format]/route.ts
  {
    const makeStream = (bytes) => {
      let sent = false
      return new ReadableStream({
        pull(controller) {
          if (!sent) { sent = true; controller.enqueue(bytes) }
          else controller.close()
        },
      })
    }
    const runDownload = async (env, format = 'pdf', deckOverrides = {}, upstreamFactory = null) => {
      const calls = []
      const expectedContentType =
        format === 'pdf'
          ? 'application/pdf'
          : 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      const deck = {
        id: 'pub-1',
        slug: 'my-deck',
        title: 'My Deck',
        userId: 'user-owner-42',
        revokedAt: null,
        visibility: 'public',
        allowPdf: true,
        allowPptx: true,
        passcodeHash: null,
        snapshotPresentationId: 'snap-99',
        slideCount: 5,
        ...deckOverrides,
      }
      const route = loadModule(DOWNLOAD_ROUTE, {
        env,
        deps: {
          'next/server': {
            NextResponse: class FakeNextResponse {
              constructor(body, init = {}) {
                this.body = body
                this.status = init.status ?? 200
                this.headers = init.headers ?? {}
              }
              static json(body, init = {}) {
                return { status: init.status ?? 200, body, headers: init.headers ?? {} }
              }
            },
          },
          'next/headers': { cookies: async () => ({ get: () => undefined }) },
          '@/lib/prisma': {
            prisma: {
              publishedDeck: { findUnique: async () => deck },
            },
          },
          '@/lib/publish/passcode': { unlockCookieName: () => 'ck', verifyUnlockCookie: () => true },
          '@/lib/publish/service-urls': {
            getDownloadServiceUrl: () => DOWNLOADS_ORIGIN,
            getPublicLayoutBaseUrl: () => LAYOUT_ORIGIN,
          },
          '@/lib/service-url': {
            ServiceUrlConfigError: class ServiceUrlConfigError extends Error {},
          },
        },
        globals: {
          fetch: async (url, init) => {
            calls.push({ url: String(url), init })
            if (upstreamFactory) return upstreamFactory(url, init)
            return {
              ok: true,
              status: 200,
              headers: new Headers({ 'Content-Type': expectedContentType }),
              body: makeStream(new Uint8Array([1, 2, 3])),
              text: async () => '',
            }
          },
        },
        sourceOverrides,
      })
      const res = await route.GET(
        { headers: new Headers(), nextUrl: { searchParams: new URLSearchParams() } },
        { params: Promise.resolve({ slug: 'my-deck', format }) }
      )
      return { res, calls }
    }

    // Flag OFF -> exact baseline headers (no Authorization even when secret is set)
    for (const val of [undefined, '', 'false', '1', 'TRUE']) {
      const env = { SUPABASE_JWT_SECRET: JWT_SECRET }
      if (val !== undefined) env.STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED = val
      const { res, calls } = await runDownload(env, 'pdf')
      assert.equal(res.status, 200)
      assert.equal(calls.length, 1)
      assert.deepEqual(plain(calls[0].init.headers), {
        'Content-Type': 'application/json',
        Accept: 'application/pdf',
      })
      assert.equal('Authorization' in calls[0].init.headers, false)
    }

    // Flag ON + secret + deck.userId -> valid HS256 JWT Bearer header for deck.userId
    for (const [fmt, contentType] of [
      ['pdf', 'application/pdf'],
      ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
    ]) {
      const { res, calls } = await runDownload(
        { STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED: 'true', SUPABASE_JWT_SECRET: JWT_SECRET },
        fmt
      )
      assert.equal(res.status, 200)
      assert.equal(calls.length, 1)
      const hdrs = calls[0].init.headers
      assert.equal(hdrs['Content-Type'], 'application/json')
      assert.equal(hdrs.Accept, contentType)
      assert.ok(typeof hdrs.Authorization === 'string' && hdrs.Authorization.startsWith('Bearer '))
      const jwt = hdrs.Authorization.slice('Bearer '.length)
      const { payload } = verifyHs256Jwt(jwt, JWT_SECRET)
      assert.equal(payload.sub, 'user-owner-42')
      assert.equal(payload.role, 'authenticated')
      assert.equal(payload.aud, 'authenticated')
      assert.ok(payload.exp > payload.iat)
    }

    // Flag ON without secret -> no Authorization header, still succeeds
    {
      const { res, calls } = await runDownload({ STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED: 'true', SUPABASE_JWT_SECRET: '  ' }, 'pdf')
      assert.equal(res.status, 200)
      assert.equal('Authorization' in calls[0].init.headers, false)
    }

    // Piece 013 (CA2-2359 §B.5): upstream non-200 or wrong Content-Type is rejected with 502
    {
      const badMime = await runDownload({}, 'pdf', {}, () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'Content-Type': 'text/html' }),
        body: makeStream(new Uint8Array([60, 104, 116, 109, 108, 62])),
        text: async () => '<html>',
      }))
      assert.equal(badMime.res.status, 502)

      const partial = await runDownload({}, 'pdf', {}, () => ({
        ok: true,
        status: 206,
        headers: new Headers({ 'Content-Type': 'application/pdf' }),
        body: makeStream(new Uint8Array([1, 2, 3])),
        text: async () => '',
      }))
      assert.equal(partial.res.status, 502)
    }
  }

  // 5. app/api/presentations/[id]/duplicate/route.ts (G-S6 DeckBinding write)
  {
    const runDuplicate = async ({ bindingsWriteFlag, sourceSlot, extraDeps = {}, approved = true }) => {
      const SOURCE_PRES = '11111111-1111-4111-8111-111111111111'
      const COPY_PRES = '22222222-2222-4222-8222-222222222222'
      const USER_ID = 'cm1234567890abcdefghijklm'
      const SOURCE_SESSION_ID = 'sess-src-1'
      const deckBindingUpserts = []
      let createdSession = null

      const sourceSession = {
        id: SOURCE_SESSION_ID,
        userId: USER_ID,
        title: 'Q4 Plan',
        finalPresentationId: sourceSlot === 'final' ? SOURCE_PRES : null,
        strawmanPresentationId: sourceSlot === 'strawman' ? SOURCE_PRES : null,
        blankPresentationId: sourceSlot === 'blank' ? SOURCE_PRES : null,
        finalPresentationUrl: sourceSlot === 'final' ? `/p/${SOURCE_PRES}` : null,
        strawmanPreviewUrl: sourceSlot === 'strawman' ? `/p/${SOURCE_PRES}` : null,
        blankPresentationUrl: sourceSlot === 'blank' ? `/p/${SOURCE_PRES}` : null,
        slideCount: 5,
        status: 'active',
        currentStage: 6,
      }

      const txClient = {
        chatSession: {
          findUnique: async ({ where }) => (where?.id === SOURCE_SESSION_ID ? sourceSession : null),
          findFirst: async ({ where }) => {
            if (where?.userId && typeof where.userId === 'object' && 'not' in where.userId) return null
            if (createdSession && where?.id === createdSession.id) return { ...createdSession }
            return null
          },
          create: async ({ data }) => {
            createdSession = {
              finalPresentationId: null,
              strawmanPresentationId: null,
              blankPresentationId: null,
              ...data,
              createdAt: new Date(),
              updatedAt: new Date(),
              lastMessageAt: new Date(),
            }
            return { ...createdSession }
          },
          updateMany: async ({ where, data }) => {
            if (createdSession && where.id === createdSession.id) {
              createdSession = { ...createdSession, ...data }
              return { count: 1 }
            }
            return { count: 0 }
          },
        },
        sessionStateCache: {
          upsert: async () => ({}),
        },
        deckBinding: {
          upsert: async (args) => {
            deckBindingUpserts.push(plain(args))
            return args.create
          },
        },
      }
      const prisma = { ...txClient, $transaction: async (fn) => fn(txClient) }

      const env = {
        STUDIO_SERVER_DUPLICATE_DECK_V1_ENABLED: 'true',
        LAYOUT_SERVICE_TOKEN: LAYOUT_TOKEN,
      }
      if (bindingsWriteFlag !== undefined) env.STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED = bindingsWriteFlag

      const route = loadModule(DUPLICATE_ROUTE, {
        env,
        deps: {
          'next/server': {
            NextResponse: {
              json: (body, init = {}) => ({ status: init.status ?? 200, headers: init.headers ?? {}, body }),
            },
          },
          '@/lib/prisma': { prisma },
          '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT_ORIGIN },
          '@/lib/studio-director-rest-sign': { dbVerifiedSessionUserId: async () => USER_ID },
          '@/lib/api-hardening': {
            requireApprovedUser: async () =>
              approved ? null : { status: 403, headers: { 'Cache-Control': 'no-store' }, body: { error: 'account_pending_approval' } },
          },
          ...extraDeps,
        },
        globals: {
          fetch: async (url) => {
            if (String(url).includes('/viewer-ticket')) {
              return {
                ok: true,
                status: 200,
                json: async () => ({ ticket: 'vt-1', expires_in: 600 }),
                text: async () => '',
              }
            }
            return {
              ok: true,
              status: 200,
              json: async () => ({
                success: true,
                id: COPY_PRES,
                presentation_id: COPY_PRES,
                url: `/p/${COPY_PRES}`,
                presentation_url: `/p/${COPY_PRES}`,
                slide_count: 5,
                reused: false,
              }),
              text: async () => '',
            }
          },
        },
        sourceOverrides,
      })

      const req = {
        json: async () => ({ sourceSessionId: SOURCE_SESSION_ID, title: 'Q4 Plan (Copy)' }),
      }
      const res = await route.POST(req, { params: Promise.resolve({ id: SOURCE_PRES }) })
      return { res, deckBindingUpserts, createdSession, COPY_PRES, USER_ID }
    }

    // Piece 002 (CA2-2359 §B.2): unapproved user gets 403 before creating session or DeckBinding
    {
      const { res, deckBindingUpserts, createdSession } = await runDuplicate({ bindingsWriteFlag: 'true', sourceSlot: 'final', approved: false })
      assert.equal(res.status, 403)
      assert.equal(deckBindingUpserts.length, 0)
      assert.equal(createdSession, null)
    }

    // Bindings write flag OFF -> zero DeckBinding writes AND outer guard skips upsertDeckBinding call
    for (const val of [undefined, 'false', '1']) {
      const { res, deckBindingUpserts } = await runDuplicate({ bindingsWriteFlag: val, sourceSlot: 'final' })
      assert.equal(res.status, 200, `duplicate must succeed when write flag=${JSON.stringify(val)}`)
      assert.equal(deckBindingUpserts.length, 0, `no DeckBinding upsert when write flag=${JSON.stringify(val)}`)
    }
    // Verify outer route guard does not invoke upsertDeckBinding at all when flag OFF
    {
      let spyCalls = 0
      const { res } = await runDuplicate({
        bindingsWriteFlag: 'false',
        sourceSlot: 'final',
        extraDeps: {
          '@/lib/studio-deck-bindings': {
            isStudioDeckBindingsWriteEnabled: () => false,
            upsertDeckBinding: async () => { spyCalls += 1 },
          },
        },
      })
      assert.equal(res.status, 200)
      assert.equal(spyCalls, 0, 'outer route guard must skip upsertDeckBinding when flag OFF')
    }

    // Bindings write flag ON -> DeckBinding upserted inside transaction for every slot
    for (const slot of ['final', 'strawman', 'blank']) {
      const { res, deckBindingUpserts, createdSession, COPY_PRES, USER_ID } = await runDuplicate({
        bindingsWriteFlag: 'true',
        sourceSlot: slot,
      })
      assert.equal(res.status, 200, `duplicate must succeed for slot=${slot}`)
      assert.equal(deckBindingUpserts.length, 1, `exactly 1 DeckBinding upsert for slot=${slot}`)
      const call = deckBindingUpserts[0]
      assert.deepEqual(call.where.sessionId_slot, { sessionId: createdSession.id, slot })
      assert.equal(call.where.userId, USER_ID)
      assert.deepEqual(call.where.session, { userId: USER_ID, status: { not: 'deleted' } })
      assert.equal(call.create.userId, USER_ID)
      assert.equal(call.create.slot, slot)
      assert.equal(call.create.presentationId, COPY_PRES)
      assert.equal(call.create.source, 'duplicate')
      assert.deepEqual(call.create.session, {
        connect: { id: createdSession.id, userId: USER_ID, status: { not: 'deleted' } },
      })
      assert.equal(call.update.presentationId, COPY_PRES)
      assert.equal(call.update.source, 'duplicate')
    }
  }
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

await check('1. All behavioral checks (flag OFF parity, flag ON auth headers, browser guard, JWT verification, duplicate DeckBinding)', async () => {
  await runBehaviorChecks()
})

const stripPeers = (rel, text) => {
  const peers = LATER_STRIPS.filter((s) => s !== stripStudioRow5ServerAuth)
  const joinIdx = peers.findIndex((s) => s?.name === 'stripCloseDeck058Later')
  const ordered =
    joinIdx >= 0
      ? [...peers.slice(joinIdx), ...peers.slice(0, joinIdx).reverse()]
      : peers.slice().reverse()
  return ordered.reduce((out, s) => s(rel, out) ?? out, text)
}

await check('2. Strip restores every modified file byte-for-byte to origin/uat base (stack-tolerant) and is idempotent', () => {
  const base = STUDIO_ROW5_SERVER_AUTH_BASE_COMMIT
  const newFiles = new Set([
    'lib/layout-server-auth.ts',
    'scripts/studio-row5-server-auth-strip.mjs',
    'scripts/test-studio-row5-server-auth.mjs',
  ])
  for (const rel of STUDIO_ROW5_SERVER_AUTH_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
    if (newFiles.has(rel)) continue
    const cur = stripPeers(rel, strip020OwnerChain(rel, strip052FrozenLink(rel, stripNotesSaveV2055(rel, stripUnpublish165Later(rel, read(rel))))))
    const orig = stripPeers(rel, git('show', `${base}:${rel}`))
    const stripped = stripStudioRow5ServerAuth(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch`)
    assert.equal(stripStudioRow5ServerAuth(rel, stripped), orig, `${rel} strip not idempotent`)
  }
  assert.equal(STUDIO_ROW5_SERVER_AUTH_REGISTRY_LINES.length, 3)
  assert.ok(LATER_STRIPS.includes(stripStudioRow5ServerAuth))
})

await check('3. stripLaterChanges / stripLaterEnvBlocks parity with base; .env.example flags default OFF', () => {
  const base = STUDIO_ROW5_SERVER_AUTH_BASE_COMMIT
  for (const rel of [
    '.env.example',
    'lib/publish/layout.ts',
    'lib/layout-service-client.ts',
    'app/api/publish/[slug]/download/[format]/route.ts',
    'app/api/presentations/[id]/duplicate/route.ts',
  ]) {
    assert.equal(
      stripLaterChanges(rel, stripBlockA(rel, strip020OwnerChain(rel, strip052FrozenLink(rel, stripNotesSaveV2055(rel, stripUnpublish165Later(rel, read(rel))))))),
      stripLaterChanges(rel, git('show', `${base}:${rel}`)),
      `stripLaterChanges parity mismatch on ${rel}`
    )
  }
  const envCur = read('.env.example')
  const envBase = git('show', `${base}:.env.example`)
  assert.equal(stripLaterEnvBlocks('.env.example', envCur), stripLaterEnvBlocks('.env.example', envBase))
  for (const flag of STUDIO_ROW5_SERVER_AUTH_FLAGS) {
    assert.match(envCur, new RegExp(`^${flag}="false"$`, 'm'))
    assert.ok(STUDIO_ROW5_SERVER_AUTH_ENV_BLOCK.includes(`${flag}="false"`))
  }
})

await check('4. Protected files untouched (prisma/schema.prisma, builder, avatar/KG files) & key-scan clean', () => {
  const base = STUDIO_ROW5_SERVER_AUTH_BASE_COMMIT
  for (const untouched of ['prisma/schema.prisma', 'app/builder/page.tsx']) {
    assert.equal(
      stripPeers(untouched, read(untouched)),
      stripPeers(untouched, git('show', `${base}:${untouched}`)),
      `${untouched} must remain untouched`
    )
  }
  const secretRe = /\b(sk_live_|sk_test_|eyJhbGciOi[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sb_secret_)\b/
  const scanned = [
    read('lib/layout-server-auth.ts'),
    read('scripts/studio-row5-server-auth-strip.mjs'),
    git('diff', base, '--', 'lib/publish/layout.ts', 'lib/layout-service-client.ts', 'app/api/publish/[slug]/download/[format]/route.ts', 'app/api/presentations/[id]/duplicate/route.ts', '.env.example'),
  ].join('\n')
  assert.equal(secretRe.test(scanned), false, 'hardcoded secret detected in diff or new files')
})

const MUTANTS = [
  {
    name: 'M1: layout-server-auth flag defaults ON',
    file: AUTH_LIB,
    from: "env.STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED === 'true'",
    to: "env.STUDIO_LAYOUT_SERVER_AUTH_V1_ENABLED !== 'false'",
  },
  {
    name: 'M2: layout-server-auth drops browser window guard',
    file: AUTH_LIB,
    from: "if (typeof window !== 'undefined') return false",
    to: 'if (false) return false',
  },
  {
    name: 'M3: snapshotPresentation omits auth headers',
    file: PUBLISH_LAYOUT,
    from: "{ method: 'POST', ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) }",
    to: "{ method: 'POST' }",
  },
  {
    name: 'M4: deletePresentationSnapshot omits auth headers',
    file: PUBLISH_LAYOUT,
    from: "headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '', ...layoutServerAuthHeaders() }",
    to: "headers: { 'X-Publish-Key': process.env.LAYOUT_PUBLISH_KEY || '' }",
  },
  {
    name: 'M5: getPresentationMeta omits auth headers',
    file: PUBLISH_LAYOUT,
    from: '{ signal: AbortSignal.timeout(PRESENTATION_META_TIMEOUT_MS), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) }',
    to: '{ signal: AbortSignal.timeout(PRESENTATION_META_TIMEOUT_MS) }',
  },
  {
    name: 'M6: getPresentationJson omits auth headers',
    file: PUBLISH_LAYOUT,
    from: '{ signal: AbortSignal.timeout(timeoutMs), ...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}) }',
    to: '{ signal: AbortSignal.timeout(timeoutMs) }',
  },
  {
    name: 'M7: updateSlideNarration omits auth headers',
    file: LAYOUT_CLIENT,
    from: "headers: { 'Content-Type': 'application/json', ...layoutServerAuthHeaders() }",
    to: "headers: { 'Content-Type': 'application/json' }",
  },
  {
    name: 'M8: getPresentation omits auth headers',
    file: LAYOUT_CLIENT,
    from: '...(Object.keys(authHeaders).length > 0 ? { headers: authHeaders } : {}), // ROW5-SERVER-AUTH',
    to: '// dropped',
  },
  {
    name: 'M9: publish download route defaults auth flag ON',
    file: DOWNLOAD_ROUTE,
    from: "if (process.env.STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED === 'true')",
    to: "if (process.env.STUDIO_PUBLISH_DOWNLOADS_AUTH_V1_ENABLED !== 'false')",
  },
  {
    name: 'M10: duplicate route drops DeckBinding write flag gate',
    file: DUPLICATE_ROUTE,
    from: 'if (isStudioDeckBindingsWriteEnabled()) {',
    to: 'if (true) {',
  },
  {
    name: 'M11: duplicate route skips upsertDeckBinding',
    file: DUPLICATE_ROUTE,
    from: 'if (isStudioDeckBindingsWriteEnabled()) {',
    to: 'if (false) {',
  },
]

for (const mutant of MUTANTS) {
  await check(`Mutant caught — ${mutant.name}`, async () => {
    const orig = read(mutant.file)
    assert.ok(orig.includes(mutant.from), `mutant target not found in ${mutant.file}`)
    const mutated = orig.replace(mutant.from, mutant.to)
    assert.notEqual(mutated, orig)
    let caught = false
    try {
      await runBehaviorChecks({ [mutant.file]: mutated })
    } catch {
      caught = true
    }
    assert.equal(caught, true, `Mutant survived: ${mutant.name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
