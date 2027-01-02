#!/usr/bin/env node
/**
 * Piece 167 (CHECK-3: C3-01, C3-02, C3-03) offline proof suite.
 * Switch: STUDIO_ACCOUNT_GUARDS_ENABLED === "true" (server-only, default OFF; NO client flag).
 *
 * Covers:
 *   1. Switch hygiene (strict === "true", server-only, zero NEXT_PUBLIC_ switch, zero new UI copy).
 *   2. C3-03 Admin self-revoke lock (2 admins, both list shapes P2 paged & legacy, own row filtered & paged,
 *      isSelf: true ONLY on own row, Revoke omitted on own row in BOTH admin pages and never replaced with
 *      Approve, stale client POST approved:false -> 400 with 0 DB updates, revoking other user still works,
 *      non-admin still fails 403, missing actor ID fails 401).
 *   3. C3-02 Complete approval check across 5 route paths & 6 handlers
 *      (PATCH /api/publish/[slug], POST /api/publish/[slug]/rotate, GET & PATCH /api/narration/voice,
 *      POST /api/knowledge-graph/subscribe, GET /api/knowledge-graph/graph) + all 7 KG callers of
 *      requireKgEntitled: signed out 401, withdrawn 403 even with stale approved token, lookup failure 503,
 *      0 work beyond authorization; approved owner & eligible KG user pass; silent-publish 404 stays first
 *      on narration/voice; withdrawn owner's DELETE /api/publish/[slug] still works via 165 while another
 *      owner is refused 403.
 *   4. C3-01 Account export privacy: 2 synthetic sessions with distinct owners, messages carrying Layout
 *      URLs, chat text/sub_title/list_items/format, action_request prompt_text + action labels, status_update,
 *      unknown technical payload, user prose containing URL, and future extra column on session -> only own
 *      rows, Cache-Control: private, no-store, exact allowlisted session fields & sanitized payloads (zero
 *      geminiStoreName, geminiStoreId, Layout URLs, or future columns; user prose URL preserved).
 *   5. CA2-2427 OFF parity vs base commit 727fc5b2 on identical fixtures & fixed time +
 *      studio-167-account-guards-strip.mjs exact byte-for-byte recovery, idempotency, and drift/dup RED.
 *
 * Pure offline Node test: fake sessions, query spies, zero Chrome/Playwright/DB/network/paid calls.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

const FLAG = 'STUDIO_ACCOUNT_GUARDS_ENABLED'
const BASE_COMMIT = '727fc5b20848ba45508f29f54356c8bcd01da6da'
const NONLITERAL = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ', 'yes', 'on']
const cleanGitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v))
const same = (actual, expected, msg) => assert.deepStrictEqual(plain(actual), plain(expected), msg)

// Block real network calls
const origFetch = globalThis.fetch
globalThis.fetch = async () => {
  throw new Error('167 offline test: unexpected real fetch() call')
}

let passed = 0
let failed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(`       ${err?.stack || err}`)
  }
}

function readRepo(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8')
}

function gitShow(rev, rel) {
  return execFileSync('git', ['show', `${rev}:${rel}`], {
    cwd: repoRoot,
    env: cleanGitEnv,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

function compileTs(rel, source) {
  const out = ts.transpileModule(source, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  })
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `${rel} transpile error: ${errs.map((e) => e.messageText).join('; ')}`)
  return out.outputText
}

class FakeNextResponse {
  constructor(body, init = {}) {
    this._raw = body
    this.status = init.status ?? 200
    this.headers = new Headers(init.headers)
    this.cookies = { set: () => {} }
  }
  async text() {
    return typeof this._raw === 'string' ? this._raw : JSON.stringify(this._raw)
  }
  async json() {
    return typeof this._raw === 'string' ? JSON.parse(this._raw) : this._raw
  }
  static json(body, init = {}) {
    const headers = new Headers(init.headers)
    if (!headers.has('content-type')) headers.set('content-type', 'application/json')
    return new FakeNextResponse(JSON.stringify(body), { status: init.status ?? 200, headers })
  }
}

function makeLoader({ env = {}, stubs = {}, overrides = {}, globals = {} } = {}) {
  const cache = new Map()
  const exists = (rel) =>
    rel in overrides || (fs.existsSync(path.join(repoRoot, rel)) && fs.statSync(path.join(repoRoot, rel)).isFile())
  const resolveRel = (spec, fromRel) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      if (exists(base + ext) && /\.tsx?$/.test(base + ext)) return base + ext
    }
    throw new Error(`Cannot resolve ${spec} from ${fromRel}`)
  }
  const fakeProcess = { ...process, env: { ...env } }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const src = rel in overrides ? overrides[rel] : readRepo(rel)
    const code = compileTs(rel, src)
    const localRequire = (spec) => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveRel(spec, rel))
      return nodeRequire(spec)
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      process: fakeProcess,
      console,
      URL,
      URLSearchParams,
      Buffer,
      TextEncoder,
      TextDecoder,
      AbortController,
      AbortSignal,
      Headers,
      Request,
      Response,
      crypto: globalThis.crypto,
      setTimeout,
      clearTimeout,
      setInterval,
      clearInterval,
      Promise,
      Date,
      Math,
      JSON,
      Map,
      Set,
      RegExp,
      Error,
      TypeError,
      Object,
      Array,
      Number,
      String,
      Boolean,
      encodeURIComponent,
      decodeURIComponent,
      ...globals,
    }
    vm.runInNewContext(code, sandbox, { filename: rel })
    return mod.exports
  }
  return { load, env: fakeProcess.env }
}

const iconProxy = new Proxy({}, {
  get: (_t, prop) => {
    if (prop === '__esModule') return true
    return (props) => React.createElement('svg', { 'data-icon': String(prop), ...props })
  },
})

console.log('Piece 167 (CHECK-3: C3-01 / C3-02 / C3-03) Studio offline proof suite')

// ============================================================================
// 1. Switch hygiene (server-only, strict === "true", zero NEXT_PUBLIC_)
// ============================================================================
console.log('1. Server-only switch hygiene & lib/studio-account-guards.ts')

await check('lib/studio-account-guards.ts enforces strict === "true" OFF default and server-only flag (zero NEXT_PUBLIC_)', async () => {
  const src = readRepo('lib/studio-account-guards.ts')
  assert.equal(src.includes('NEXT_PUBLIC_'), false, 'Piece 167 must have NO public client switch')
  for (const val of NONLITERAL) {
    const { load } = makeLoader({ env: val === undefined ? {} : { [FLAG]: val } })
    const mod = load('lib/studio-account-guards.ts')
    assert.equal(mod.isStudioAccountGuardsEnabled(), false, `nonliteral ${String(val)} must be OFF`)
  }
  const { load } = makeLoader({ env: { [FLAG]: 'true' } })
  const mod = load('lib/studio-account-guards.ts')
  assert.equal(mod.isStudioAccountGuardsEnabled(), true, 'exact "true" must be ON')
})

// ============================================================================
// 2. C3-03 — Keep the administrator signed in (server + both admin pages)
// ============================================================================
console.log('2. C3-03 Admin self-revoke lock (approve route, both users list shapes, both admin pages)')

await check('C3-03: POST /api/admin/users/approve refuses self-revoke (400, 0 writes), rejects missing actor ID (401) & non-string userId (400), allows revoking another user, denies non-admin (403); OFF exact', async () => {
  const makeApproveRoute = ({ env, session, approvedVerdict = null }) => {
    const updates = []
    const { load } = makeLoader({
      env: { STUDIO_API_HARDENING_V1_ENABLED: 'true', ADMIN_EMAILS: 'admin1@deckster.test,admin2@deckster.test', ...env },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': { getServerSession: async () => session },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => approvedVerdict },
        '@/lib/prisma': {
          prisma: {
            user: {
              update: async (args) => {
                updates.push(args)
                return { id: args.where.id, email: 'other@deckster.test', approved: args.data.approved }
              },
            },
          },
        },
      },
    })
    const { POST } = load('app/api/admin/users/approve/route.ts')
    return { POST, updates }
  }

  const reqJson = (body) => ({ json: async () => body })

  // ON: stale client attempts self-revoke -> 400 Invalid request body, 0 DB writes
  const selfRevoke = makeApproveRoute({
    env: { [FLAG]: 'true' },
    session: { user: { id: 'admin-1', email: 'admin1@deckster.test' } },
  })
  const rSelf = await selfRevoke.POST(reqJson({ userId: 'admin-1', approved: false }))
  assert.equal(rSelf.status, 400, 'ON: self-revoke must return 400')
  same(await rSelf.json(), { error: 'Invalid request body' })
  assert.equal(selfRevoke.updates.length, 0, 'ON: self-revoke must write 0 rows')

  // ON: whitespace-padded self ID also refused with 0 DB writes
  const rSelfTrim = await selfRevoke.POST(reqJson({ userId: '  admin-1  ', approved: false }))
  assert.equal(rSelfTrim.status, 400, 'ON: padded self-revoke must return 400')
  assert.equal(selfRevoke.updates.length, 0)

  // ON: non-string / empty target userId rejected with 400 & 0 writes
  for (const badId of ['', '   ', 123, { id: 'x' }, null]) {
    const rBad = await selfRevoke.POST(reqJson({ userId: badId, approved: false }))
    assert.equal(rBad.status, 400, `ON: bad userId ${JSON.stringify(badId)} must return 400`)
  }
  assert.equal(selfRevoke.updates.length, 0)

  // ON: revoking ANOTHER admin/user still succeeds
  const rOther = await selfRevoke.POST(reqJson({ userId: 'admin-2', approved: false }))
  assert.equal(rOther.status, 200, 'ON: revoking another user must still succeed')
  assert.equal(selfRevoke.updates.length, 1)
  assert.equal(selfRevoke.updates[0].where.id, 'admin-2')
  assert.equal(selfRevoke.updates[0].data.approved, false)

  // ON: approving self (approved: true) is not blocked as self-revoke
  const rApproveSelf = await selfRevoke.POST(reqJson({ userId: 'admin-1', approved: true }))
  assert.equal(rApproveSelf.status, 200)

  // ON: missing actor ID rejected through existing authorization check (401, 0 writes)
  const noActorId = makeApproveRoute({
    env: { [FLAG]: 'true' },
    session: { user: { email: 'admin1@deckster.test' } },
  })
  const rNoId = await noActorId.POST(reqJson({ userId: 'admin-2', approved: false }))
  assert.equal(rNoId.status, 401, 'ON: missing actor session.user.id must fail 401')
  assert.equal(noActorId.updates.length, 0)

  // ON: non-admin still fails 403 with 0 writes
  const nonAdmin = makeApproveRoute({
    env: { [FLAG]: 'true' },
    session: { user: { id: 'user-9', email: 'regular@deckster.test' } },
  })
  const rNonAdmin = await nonAdmin.POST(reqJson({ userId: 'admin-2', approved: false }))
  assert.equal(rNonAdmin.status, 403, 'ON: non-admin must fail 403')
  assert.equal(nonAdmin.updates.length, 0)

  // OFF parity: matches parent route behavior identically
  const offRoute = makeApproveRoute({
    env: { [FLAG]: 'false' },
    session: { user: { id: 'admin-1', email: 'admin1@deckster.test' } },
  })
  const rOffSelf = await offRoute.POST(reqJson({ userId: 'admin-1', approved: false }))
  assert.equal(rOffSelf.status, 200, 'OFF: preserves base behavior')
})

await check('C3-03: GET /api/admin/users marks ONLY signed-in row isSelf: true in BOTH list shapes (P2 paged + legacy), keeps paging/counts/other rows intact; OFF omits isSelf', async () => {
  const allUsers = [
    { id: 'admin-1', email: 'admin1@deckster.test', name: 'Admin One', image: null, approved: true, approvedAt: '2026-01-01T00:00:00.000Z', approvedBy: 'admin1@deckster.test', createdAt: '2026-01-01T00:00:00.000Z', tier: 'pro' },
    { id: 'admin-2', email: 'admin2@deckster.test', name: 'Admin Two', image: null, approved: true, approvedAt: '2026-01-01T00:00:00.000Z', approvedBy: 'admin1@deckster.test', createdAt: '2026-01-02T00:00:00.000Z', tier: 'pro' },
    { id: 'user-3', email: 'pending@deckster.test', name: 'Pending User', image: null, approved: false, approvedAt: null, approvedBy: null, createdAt: '2026-01-03T00:00:00.000Z', tier: 'free' },
  ]
  const runGet = async ({ env, url = 'https://deckster.test/api/admin/users', session = { user: { id: 'admin-1', email: 'admin1@deckster.test' } } }) => {
    const { load } = makeLoader({
      env: { STUDIO_API_HARDENING_V1_ENABLED: 'true', ADMIN_EMAILS: 'admin1@deckster.test,admin2@deckster.test', ...env },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': { getServerSession: async () => session },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => null },
        '@/lib/prisma': {
          prisma: {
            user: {
              count: async ({ where } = {}) => {
                if (!where || Object.keys(where).length === 0) return allUsers.length
                if (where.approved === true) return allUsers.filter((u) => u.approved).length
                if (where.approved === false) return allUsers.filter((u) => !u.approved).length
                return allUsers.length
              },
              findMany: async ({ where = {}, skip = 0, take = allUsers.length } = {}) => {
                let rows = allUsers.slice()
                if (where.approved === true) rows = rows.filter((u) => u.approved)
                if (where.approved === false) rows = rows.filter((u) => !u.approved)
                return rows.slice(skip, skip + take)
              },
            },
          },
        },
      },
    })
    const { GET } = load('app/api/admin/users/route.ts')
    const parsedUrl = new URL(url)
    return GET({ nextUrl: parsedUrl, url })
  }

  // ON + P2 paged (filtered to approved, page 1, limit 1 -> own row is on page 1)
  const rP2Page1 = await runGet({
    env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_P2_ADMIN: 'true' },
    url: 'https://deckster.test/api/admin/users?filter=approved&page=1&limit=1',
  })
  assert.equal(rP2Page1.status, 200)
  const bP2Page1 = await rP2Page1.json()
  assert.equal(bP2Page1.users.length, 1)
  assert.equal(bP2Page1.users[0].id, 'admin-1')
  assert.equal(bP2Page1.users[0].isSelf, true, 'P2 paged: own row must carry isSelf: true')
  same(bP2Page1.counts, { total: 3, pending: 1, approved: 2 })
  assert.equal(bP2Page1.pageCount, 2)

  // ON + P2 paged page 2 -> other admin row must NOT have isSelf key
  const rP2Page2 = await runGet({
    env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_P2_ADMIN: 'true' },
    url: 'https://deckster.test/api/admin/users?filter=approved&page=2&limit=1',
  })
  const bP2Page2 = await rP2Page2.json()
  assert.equal(bP2Page2.users[0].id, 'admin-2')
  assert.equal('isSelf' in bP2Page2.users[0], false, 'P2 paged: other row must NOT carry isSelf')

  // ON + legacy full list -> ONLY admin-1 gets isSelf: true
  const rLegacyOn = await runGet({ env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_P2_ADMIN: 'false' } })
  const bLegacyOn = await rLegacyOn.json()
  assert.equal(bLegacyOn.users.find((u) => u.id === 'admin-1').isSelf, true)
  assert.equal('isSelf' in bLegacyOn.users.find((u) => u.id === 'admin-2'), false)
  assert.equal('isSelf' in bLegacyOn.users.find((u) => u.id === 'user-3'), false)

  // OFF + both shapes -> NO row gets isSelf
  const rP2Off = await runGet({ env: { [FLAG]: 'false', NEXT_PUBLIC_STUDIO_P2_ADMIN: 'true' }, url: 'https://deckster.test/api/admin/users?filter=approved&page=1&limit=10' })
  const bP2Off = await rP2Off.json()
  assert.equal(bP2Off.users.some((u) => 'isSelf' in u), false, 'OFF P2 must omit isSelf')

  const rLegacyOff = await runGet({ env: { [FLAG]: 'false', NEXT_PUBLIC_STUDIO_P2_ADMIN: 'false' } })
  const bLegacyOff = await rLegacyOff.json()
  assert.equal(bLegacyOff.users.some((u) => 'isSelf' in u), false, 'OFF legacy must omit isSelf')
})

await check('C3-03: BOTH admin pages (app/admin/users/page.tsx & components/admin/studio-p2-admin.tsx) omit Revoke on approved isSelf row, never replace with Approve, keep Revoke on other admin', async () => {
  // 1. Check legacy app/admin/users/page.tsx by rendering with pre-seeded state via React hooks override
  const rows = [
    { id: 'admin-1', email: 'admin1@deckster.test', name: 'Admin One', image: null, approved: true, approvedAt: '2026-01-01T00:00:00.000Z', approvedBy: 'admin1@deckster.test', createdAt: '2026-01-01T00:00:00.000Z', tier: 'pro', isSelf: true },
    { id: 'admin-2', email: 'admin2@deckster.test', name: 'Admin Two', image: null, approved: true, approvedAt: '2026-01-01T00:00:00.000Z', approvedBy: 'admin1@deckster.test', createdAt: '2026-01-02T00:00:00.000Z', tier: 'pro' },
  ]
  const legacyStates = [rows, rows, '', false, null, 'approved', true]
  let legacyStateIdx = 0
  const legacyReact = {
    ...React,
    useState: (init) => [legacyStateIdx < legacyStates.length ? legacyStates[legacyStateIdx++] : init, () => {}],
    useEffect: () => {},
  }
  const { load: loadLegacy } = makeLoader({
    stubs: {
      react: legacyReact,
      'next-auth/react': { useSession: () => ({ data: { user: { id: 'admin-1', email: 'admin1@deckster.test' } }, status: 'authenticated' }) },
      'next/navigation': { useRouter: () => ({ push() {} }) },
      'next/link': { __esModule: true, default: ({ href, children, ...p }) => React.createElement('a', { href, ...p }, children) },
      'lucide-react': iconProxy,
      'date-fns': { format: () => 'Jan 1, 2026' },
      '@/components/ui/card': {
        Card: ({ children }) => React.createElement('div', null, children),
        CardContent: ({ children }) => React.createElement('div', null, children),
        CardDescription: ({ children }) => React.createElement('p', null, children),
        CardHeader: ({ children }) => React.createElement('div', null, children),
        CardTitle: ({ children }) => React.createElement('h2', null, children),
      },
      '@/components/ui/button': { Button: ({ children, ...p }) => React.createElement('button', { type: 'button', ...p }, children) },
      '@/components/ui/badge': { Badge: ({ children }) => React.createElement('span', null, children) },
      '@/components/ui/input': { Input: (p) => React.createElement('input', p) },
    },
  })
  const LegacyPage = loadLegacy('app/admin/users/page.tsx').default
  const legacyHtml = renderToStaticMarkup(React.createElement(LegacyPage))
  assert.ok(legacyHtml.includes('admin1@deckster.test') && legacyHtml.includes('admin2@deckster.test'))
  const legacyRevokeCount = (legacyHtml.match(/>Revoke</g) ?? []).length
  const legacyApproveBtnCount = (legacyHtml.match(/>Approve</g) ?? []).length
  assert.equal(legacyRevokeCount, 1, 'Legacy admin page must render exactly 1 Revoke button (only for admin-2, omitted for isSelf admin-1)')
  assert.equal(legacyApproveBtnCount, 0, 'Legacy admin page must NOT replace self Revoke with Approve')
  // Ensure the Revoke button comes AFTER admin2@deckster.test, not inside admin1's row
  const idxAdmin1 = legacyHtml.indexOf('admin1@deckster.test')
  const idxAdmin2 = legacyHtml.indexOf('admin2@deckster.test')
  const idxRevoke = legacyHtml.indexOf('>Revoke<')
  assert.ok(idxAdmin1 < idxAdmin2 && idxRevoke > idxAdmin2, 'Legacy admin page Revoke button must belong to admin-2 only')

  // 2. Check Studio P2 admin page (components/admin/studio-p2-admin.tsx)
  const p2Reply = {
    info: { page: 1, limit: 25, total: 2, pageCount: 1, from: 1, to: 2 },
    extra: { total: 2, pending: 0, approved: 2 },
  }
  // useAdminList calls useState 7 times (load, rows, reply, ask, refreshing, moving, notice) + StudioP2AdminUsers calls useState 2 times (query, busyId)
  const p2States = ['ready', rows, p2Reply, { page: 1, filter: 'approved', q: '' }, false, false, null, '', null]
  let p2StateIdx = 0
  const p2React = {
    ...React,
    useState: (init) => [p2StateIdx < p2States.length ? p2States[p2StateIdx++] : init, () => {}],
    useEffect: () => {},
    useRef: (v) => ({ current: v }),
    useCallback: (fn) => fn,
  }
  const { load: loadP2 } = makeLoader({
    stubs: {
      react: p2React,
      'next-auth/react': { useSession: () => ({ status: 'authenticated' }) },
      'next/navigation': { useRouter: () => ({ push() {} }) },
      'next/link': { __esModule: true, default: ({ href, children, ...p }) => React.createElement('a', { href, ...p }, children) },
      'lucide-react': iconProxy,
    },
  })
  const { StudioP2AdminUsers } = loadP2('components/admin/studio-p2-admin.tsx')
  const p2Html = renderToStaticMarkup(React.createElement(StudioP2AdminUsers))
  assert.ok(p2Html.includes('admin1@deckster.test') && p2Html.includes('admin2@deckster.test'))
  assert.equal(p2Html.includes('Revoke Admin One'), false, 'P2 admin page must omit Revoke button for isSelf admin-1')
  assert.equal(p2Html.includes('Approve Admin One'), false, 'P2 admin page must NOT replace self Revoke with Approve')
  assert.equal(p2Html.includes('Revoke Admin Two'), true, 'P2 admin page must keep Revoke button for admin-2')
})

// ============================================================================
// 3. C3-02 — Complete the approval check (5 route paths, 6 handlers + all 7 KG callers + DELETE free)
// ============================================================================
console.log('3. C3-02 Approval check across 5 route paths / 6 handlers + all 7 KG callers + DELETE free')

await check('C3-02: PATCH publish/[slug], POST publish/[slug]/rotate, GET & PATCH narration/voice, POST kg/subscribe & GET kg/graph (+ all 7 KG callers) enforce live requireApprovedUser (401/403/503, 0 work beyond auth), keep silent 404 first, keep approved passing, leave DELETE free with 165', async () => {
  const buildApprovalStub = (mode) => async () => {
    if (mode === 'signed_out') return FakeNextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: { 'Cache-Control': 'no-store' } })
    if (mode === 'withdrawn') return FakeNextResponse.json({ error: 'Account pending approval' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
    if (mode === 'lookup_failed') return FakeNextResponse.json({ error: 'Could not verify account approval' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
    return null
  }

  // Test the 4 direct handlers: PATCH publish/[slug], POST publish/[slug]/rotate, GET narration/voice, PATCH narration/voice
  for (const mode of ['signed_out', 'withdrawn', 'lookup_failed']) {
    const expectedStatus = mode === 'signed_out' ? 401 : mode === 'withdrawn' ? 403 : 503
    let sideEffects = 0
    const tripwire = (name) => (..._args) => {
      sideEffects += 1
      throw new Error(`Unexpected work beyond approval check: ${name}`)
    }
    const commonStubs = {
      'next/server': { NextResponse: FakeNextResponse, after: tripwire('after') },
      'next-auth': { getServerSession: tripwire('getServerSession') },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': { requireApprovedUser: buildApprovalStub(mode) },
      '@/lib/api-hardening-core': { passcodeLengthPlausible: () => true },
      '@/lib/prisma': {
        prisma: {
          user: { findUnique: tripwire('prisma.user.findUnique') },
          publishedDeck: { findUnique: tripwire('prisma.publishedDeck.findUnique'), updateMany: tripwire('prisma.publishedDeck.updateMany') },
        },
      },
      '@/lib/narration/voice-store': {
        getSessionVoiceId: tripwire('getSessionVoiceId'),
        setSessionVoiceId: tripwire('setSessionVoiceId'),
      },
      '@/lib/narration/tts': { isNarrationConfigured: tripwire('isNarrationConfigured') },
      '@/lib/narration/media-store': { mediaStoreStatus: tripwire('mediaStoreStatus') },
      '@/lib/narration/voices': { NARRATION_VOICES: [], DEFAULT_VOICE_ID: 'ava', canSpeakLiveAnswers: () => false, isKnownVoiceId: () => true },
    }
    const { load } = makeLoader({ env: { [FLAG]: 'true' }, stubs: commonStubs })

    // 1) PATCH /api/publish/[slug] (R2: authenticates first, reads body once, inspects own keys before approval)
    const publishRoute = load('app/api/publish/[slug]/route.ts')
    if (mode === 'signed_out') {
      const signedOutPub = makeLoader({
        env: { [FLAG]: 'true' },
        stubs: { ...commonStubs, 'next-auth': { getServerSession: async () => null } },
      }).load('app/api/publish/[slug]/route.ts')
      const rPatch = await signedOutPub.PATCH(
        { json: tripwire('req.json') },
        { params: Promise.resolve({ slug: 'deck-slug' }) },
      )
      assert.equal(rPatch.status, 401, 'PATCH publish/[slug] signed_out must return 401 before req.json()')
    } else {
      let jsonReads = 0
      const authedPub = makeLoader({
        env: { [FLAG]: 'true' },
        stubs: { ...commonStubs, 'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'u1@deckster.test' } }) } },
      }).load('app/api/publish/[slug]/route.ts')
      const rPatch = await authedPub.PATCH(
        { json: async () => { jsonReads += 1; return { visibility: 'public' } } },
        { params: Promise.resolve({ slug: 'deck-slug' }) },
      )
      assert.equal(rPatch.status, expectedStatus, `PATCH publish/[slug] ${mode} must return ${expectedStatus}`)
      assert.equal(jsonReads, 1, `PATCH publish/[slug] ${mode} must read body once before approval check`)
    }

    // 2) POST /api/publish/[slug]/rotate
    const rotateRoute = load('app/api/publish/[slug]/rotate/route.ts')
    const rRotate = await rotateRoute.POST(
      { json: tripwire('req.json') },
      { params: Promise.resolve({ slug: 'deck-slug' }) },
    )
    assert.equal(rRotate.status, expectedStatus, `POST publish/[slug]/rotate ${mode} must return ${expectedStatus}`)

    // 3) GET /api/narration/voice
    const voiceRoute = load('app/api/narration/voice/route.ts')
    const rVoiceGet = await voiceRoute.GET({ url: 'https://deckster.test/api/narration/voice?sessionId=s1' })
    assert.equal(rVoiceGet.status, expectedStatus, `GET narration/voice ${mode} must return ${expectedStatus}`)

    // 4) PATCH /api/narration/voice
    const rVoicePatch = await voiceRoute.PATCH({ json: tripwire('voice.req.json') })
    assert.equal(rVoicePatch.status, expectedStatus, `PATCH narration/voice ${mode} must return ${expectedStatus}`)

    assert.equal(sideEffects, 0, `Zero work beyond approval check allowed on ${mode}`)
  }

  // Silent-publish 404 MUST remain first on GET & PATCH /api/narration/voice even when guard ON
  {
    let approvalCalled = 0
    const { load } = makeLoader({
      env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED: 'true' },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': { getServerSession: async () => null },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => { approvalCalled += 1; return FakeNextResponse.json({ error: 'x' }, { status: 403 }) } },
        '@/lib/prisma': { prisma: {} },
        '@/lib/narration/voice-store': { getSessionVoiceId: async () => ({ voiceId: null, persisted: true }), setSessionVoiceId: async () => ({ persisted: true, found: true }) },
        '@/lib/narration/tts': { isNarrationConfigured: () => false },
        '@/lib/narration/media-store': { mediaStoreStatus: async () => ({ ok: true }) },
        '@/lib/narration/voices': { NARRATION_VOICES: [], DEFAULT_VOICE_ID: 'ava', canSpeakLiveAnswers: () => false, isKnownVoiceId: () => true },
      },
    })
    const voiceRoute = load('app/api/narration/voice/route.ts')
    assert.equal((await voiceRoute.GET({ url: 'https://deckster.test/api/narration/voice?sessionId=s1' })).status, 404)
    assert.equal((await voiceRoute.PATCH({ json: async () => ({}) })).status, 404)
    assert.equal(approvalCalled, 0, 'Silent-publish 404 must run BEFORE requireApprovedUser')
  }

  // All 7 app/api/knowledge-graph/* routes go through requireKgEntitled (incl. POST subscribe & GET graph)
  const kgRoutes = [
    { rel: 'app/api/knowledge-graph/subscribe/route.ts', method: 'POST', call: (m) => m.POST() },
    { rel: 'app/api/knowledge-graph/graph/route.ts', method: 'GET', call: (m) => m.GET({ nextUrl: new URL('https://deckster.test/api/knowledge-graph/graph') }) },
    { rel: 'app/api/knowledge-graph/nodes/[nodeId]/route.ts', method: 'GET', call: (m) => m.GET({}, { params: Promise.resolve({ nodeId: 'n1' }) }) },
    { rel: 'app/api/knowledge-graph/search/route.ts', method: 'POST', call: (m) => m.POST({ json: async () => ({ query: 'x' }) }) },
    { rel: 'app/api/knowledge-graph/backfill/route.ts', method: 'POST', call: (m) => m.POST({ json: async () => ({}) }) },
    { rel: 'app/api/knowledge-graph/query/route.ts', method: 'POST', call: (m) => m.POST({ json: async () => ({ query: 'x' }) }) },
    { rel: 'app/api/knowledge-graph/stats/route.ts', method: 'GET', call: (m) => m.GET() },
  ]
  for (const mode of ['signed_out', 'withdrawn', 'lookup_failed']) {
    const expectedStatus = mode === 'signed_out' ? 401 : mode === 'withdrawn' ? 403 : 503
    let upstreamCalls = 0
    let tierReads = 0
    const { load } = makeLoader({
      env: { [FLAG]: 'true', KNOWLEDGE_SERVICE_URL: 'https://researcher.test' },
      globals: {
        fetch: async () => {
          upstreamCalls += 1
          return new Response('{}', { status: 200 })
        },
      },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': {
          getServerSession: async () =>
            mode === 'signed_out' ? null : { user: { id: 'u1', email: 'u1@test.example', approved: true } }, // stale approved JWT!
        },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: buildApprovalStub(mode) },
        '@/lib/prisma': {
          prisma: {
            user: {
              findUnique: async () => {
                tierReads += 1
                return { tier: 'pro' }
              },
            },
          },
        },
        '@/lib/stripe/stripe-utils': { getUserSubscription: async () => ({ status: 'active', tier: 'pro' }) },
      },
    })
    for (const r of kgRoutes) {
      const mod = load(r.rel)
      const res = await r.call(mod)
      assert.equal(res.status, expectedStatus, `${r.method} ${r.rel} ${mode} must return ${expectedStatus}`)
    }
    assert.equal(upstreamCalls, 0, `KG routes ${mode} must make 0 upstream calls`)
    assert.equal(tierReads, 0, `KG routes ${mode} must NOT query tier/subscription after approval fails`)
  }

  // Approved + KG-entitled user passes subscribe & graph
  {
    const fetchedUrls = []
    const { load } = makeLoader({
      env: { [FLAG]: 'true', KNOWLEDGE_SERVICE_URL: 'https://researcher.test' },
      globals: {
        fetch: async (url) => {
          fetchedUrls.push(String(url))
          return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        },
      },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': { getServerSession: async () => ({ user: { id: 'u-pro', email: 'pro@test.example' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => null },
        '@/lib/prisma': { prisma: { user: { findUnique: async () => ({ tier: 'pro' }) } } },
        '@/lib/stripe/stripe-utils': { getUserSubscription: async () => ({ status: 'active', tier: 'pro' }) },
      },
    })
    const subRes = await load('app/api/knowledge-graph/subscribe/route.ts').POST()
    assert.equal(subRes.status, 200, 'Approved Pro user passes POST /api/knowledge-graph/subscribe')
    const graphRes = await load('app/api/knowledge-graph/graph/route.ts').GET({ nextUrl: new URL('https://deckster.test/api/knowledge-graph/graph') })
    assert.equal(graphRes.status, 200, 'Approved Pro user passes GET /api/knowledge-graph/graph')
    assert.equal(fetchedUrls.length, 2)
  }

  // Approved owner passes GET /api/narration/voice
  {
    const { load } = makeLoader({
      env: { [FLAG]: 'true' },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'u1@test.example' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => null },
        '@/lib/prisma': { prisma: { user: { findUnique: async () => ({ id: 'u1', approved: true }) } } },
        '@/lib/narration/voice-store': { getSessionVoiceId: async () => ({ voiceId: 'ava', persisted: true }), setSessionVoiceId: async () => ({ persisted: true, found: true }) },
        '@/lib/narration/tts': { isNarrationConfigured: () => false },
        '@/lib/narration/media-store': { mediaStoreStatus: async () => ({ ok: true }) },
        '@/lib/narration/voices': { NARRATION_VOICES: [], DEFAULT_VOICE_ID: 'ava', canSpeakLiveAnswers: () => false, isKnownVoiceId: () => true },
      },
    })
    const res = await load('app/api/narration/voice/route.ts').GET({ url: 'https://deckster.test/api/narration/voice?sessionId=s1' })
    assert.equal(res.status, 200, 'Approved owner passes GET /api/narration/voice')
  }

  // CRITICAL: Withdrawn owner CAN STILL DELETE /api/publish/[slug] via 165, while ANOTHER owner is refused 403!
  {
    let approvalCallsOnDelete = 0
    let revokedCalls = 0
    const makeDeleteLoader = (callerEmail, callerId) => makeLoader({
      env: { [FLAG]: 'true', STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED: 'true' },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse, after: () => {} },
        'next-auth': { getServerSession: async () => ({ user: { id: callerId, email: callerEmail } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': {
          requireApprovedUser: async () => {
            approvalCallsOnDelete += 1
            return FakeNextResponse.json({ error: 'Account pending approval' }, { status: 403 })
          },
        },
        '@/lib/api-hardening-core': { passcodeLengthPlausible: () => true },
        '@/lib/prisma': {
          prisma: {
            user: { findUnique: async () => ({ id: callerId, email: callerEmail, approved: false }) },
            publishedDeck: {
              findUnique: async () => ({
                id: 'deck-1',
                slug: 'my-deck',
                userId: 'owner-withdrawn',
                snapshotPresentationId: 'snap-1',
                version: 1,
                revokedAt: null,
              }),
            },
          },
        },
        '@/lib/publish/revoke': {
          isStudioCloseDeckEnabled: () => false,
          parkClosingOrphanSnapshot: async () => {},
          settleClosingOrphanSnapshot: async () => {},
          withSessionRowLock: async (_id, fn) => fn(),
          revokePublishedDeck: async ({ deck }) => {
            revokedCalls += 1
            return {
              ok: true,
              deck: { ...deck, revokedAt: new Date(), visibility: 'public', allowPdf: false, allowPptx: false, qaEnabled: false, narrationEnabled: false, viewCount: 0, publishedAt: new Date(), updatedAt: new Date(), createdAt: new Date() },
              snapshotDeleted: true,
              remainingStale: 0,
            }
          },
        },
      },
    })
    const ownerDel = makeDeleteLoader('withdrawn@test.example', 'owner-withdrawn').load('app/api/publish/[slug]/route.ts')
    const rOwnerDel = await ownerDel.DELETE({}, { params: Promise.resolve({ slug: 'my-deck' }) })
    assert.equal(rOwnerDel.status, 200, 'Withdrawn owner MUST still be able to DELETE /api/publish/[slug]')
    assert.equal(revokedCalls, 1)
    assert.equal(approvalCallsOnDelete, 0, 'DELETE /api/publish/[slug] must NOT call requireApprovedUser')

    const otherDel = makeDeleteLoader('other@test.example', 'other-user').load('app/api/publish/[slug]/route.ts')
    const rOtherDel = await otherDel.DELETE({}, { params: Promise.resolve({ slug: 'my-deck' }) })
    assert.equal(rOtherDel.status, 403, 'Non-owner DELETE /api/publish/[slug] must still be refused 403')
  }
})

// ============================================================================
// 4. C3-01 — Account export privacy, allowlist, Cache-Control, and OFF parity
// ============================================================================
console.log('4. C3-01 Account export Cache-Control, allowlist projection, payload sanitizer, and OFF parity')

await check('C3-01: GET /api/account/export sets Cache-Control: private, no-store, drops geminiStoreName/Id, Layout URLs, and future columns, sanitizes message payloads, preserves user prose URLs; OFF matches base byte-for-byte', async () => {
  const fixedIso = '2027-01-02T12:00:00.000Z'
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedIso])) }
    static now() { return new Date(fixedIso).getTime() }
  }

  const syntheticSessions = [
    {
      id: 'sess-owner',
      userId: 'user-owner',
      title: 'Q4 Plan',
      createdAt: '2027-01-01T10:00:00.000Z',
      updatedAt: '2027-01-01T11:00:00.000Z',
      firstMessageAt: '2027-01-01T10:01:00.000Z',
      lastMessageAt: '2027-01-01T10:55:00.000Z',
      currentStage: 6,
      blankPresentationId: 'pres-blank-1',
      strawmanPresentationId: 'pres-straw-1',
      finalPresentationId: 'pres-final-1',
      blankPresentationUrl: 'https://layout.internal.example/p/pres-blank-1',
      strawmanPresentationUrl: 'https://layout.internal.example/p/pres-straw-1',
      finalPresentationUrl: 'https://layout.internal.example/p/pres-final-1',
      geminiStoreName: 'fileSearchStores/internal-store-abc',
      geminiStoreId: 'internal-store-id-123',
      futureSecretColumn: 'do-not-leak-future-column',
      slideCount: 8,
      status: 'active',
      isFavorite: true,
      messages: [
        {
          id: 'm1',
          messageType: 'chat_message',
          timestamp: '2027-01-01T10:01:00.000Z',
          userText: 'Build slides citing https://example.com/user-report',
          payload: {
            text: 'Here is your summary',
            sub_title: 'Key points',
            list_items: ['Point A', 'Point B', 42],
            format: 'markdown',
            internal_url: 'https://layout.internal.example/secret',
            raw_debug: { nested: 'secret' },
          },
        },
        {
          id: 'm2',
          messageType: 'action_request',
          timestamp: '2027-01-01T10:02:00.000Z',
          userText: null,
          payload: {
            prompt_text: 'Confirm outline?',
            actions: [
              { label: 'Approve', value: 'approve_outline', internalUrl: 'https://layout.internal.example/x' },
              { label: 'Edit', value: 'edit_outline' },
            ],
            code: 'INTERNAL_CODE',
          },
        },
        {
          id: 'm3',
          messageType: 'status_update',
          timestamp: '2027-01-01T10:03:00.000Z',
          userText: null,
          payload: {
            status: 'generating',
            text: 'Building slides',
            worker_host: 'internal-worker-7',
          },
        },
        {
          id: 'm4',
          messageType: 'presentation_url',
          timestamp: '2027-01-01T10:04:00.000Z',
          userText: null,
          payload: {
            url: 'https://layout.internal.example/p/pres-final-1',
            viewer_url: 'https://layout.internal.example/p/pres-final-1',
            message: 'Your deck is ready.',
            slide_count: 8,
            presentation_id: 'pres-final-1',
          },
        },
        {
          id: 'm5',
          messageType: 'slide_update',
          timestamp: '2027-01-01T10:05:00.000Z',
          userText: null,
          payload: {
            url: 'https://layout.internal.example/p/slide-1',
            metadata: { token: 'secret' },
          },
        },
      ],
    },
    {
      id: 'sess-other',
      userId: 'user-other',
      title: 'Other Owner Secret Deck',
      createdAt: '2027-01-01T10:00:00.000Z',
      updatedAt: '2027-01-01T11:00:00.000Z',
      firstMessageAt: null,
      lastMessageAt: null,
      currentStage: 1,
      blankPresentationId: null,
      strawmanPresentationId: null,
      finalPresentationId: null,
      blankPresentationUrl: 'https://layout.internal.example/p/other',
      strawmanPresentationUrl: null,
      finalPresentationUrl: null,
      geminiStoreName: 'fileSearchStores/other',
      geminiStoreId: 'other-store',
      futureSecretColumn: 'other-future',
      slideCount: 1,
      status: 'active',
      isFavorite: false,
      messages: [],
    },
  ]

  const projectRow = (row, query) => {
    if (query?.select) {
      const out = {}
      for (const [k, v] of Object.entries(query.select)) {
        if (!v) continue
        if (k === 'messages') {
          out.messages = row.messages.map((m) => ({
            id: m.id,
            messageType: m.messageType,
            timestamp: m.timestamp,
            userText: m.userText,
            payload: m.payload,
          }))
        } else if (k in row) {
          out[k] = row[k]
        }
      }
      return out
    }
    return { ...row }
  }

  const runExport = async ({ env, overrides = {} }) => {
    const capturedQueries = []
    const { load } = makeLoader({
      env,
      overrides,
      globals: { Date: FixedDate },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': { getServerSession: async () => ({ user: { id: 'user-owner', email: 'owner@deckster.test' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/firm-logo': { isFirmLogoUploadServerEnabled: () => false },
        '@/lib/firm-logo-db': { getUserFirmLogoUrl: async () => null },
        '@/lib/prisma': {
          prisma: {
            user: { findUnique: async () => ({ id: 'user-owner', name: 'Owner', email: 'owner@deckster.test', image: null, tier: 'pro', createdAt: fixedIso, updatedAt: fixedIso }) },
            chatSession: {
              findMany: async (query) => {
                capturedQueries.push(query)
                return syntheticSessions.filter((s) => s.userId === query.where.userId).map((s) => projectRow(s, query))
              },
            },
            uploadedFile: { findMany: async () => [] },
            subscription: { findMany: async () => [] },
            payment: { findMany: async () => [] },
          },
        },
      },
    })
    const { GET } = load('app/api/account/export/route.ts')
    const res = await GET()
    return { res, text: await res.text(), body: JSON.parse(await res.text()), capturedQueries }
  }

  // ON
  const on = await runExport({ env: { [FLAG]: 'true' } })
  assert.equal(on.res.status, 200)
  assert.equal(on.res.headers.get('cache-control'), 'private, no-store', 'ON: Cache-Control must be private, no-store')
  assert.equal(on.res.headers.get('content-disposition'), 'attachment; filename="deckster-export-2027-01-02.json"')
  assert.equal(Boolean(on.capturedQueries[0].select), true, 'ON: Prisma query must use explicit select, not include')
  assert.equal('include' in on.capturedQueries[0], false, 'ON: Prisma query must NOT use include')
  assert.equal(on.body.presentations.length, 1, 'ON: only signed-in user rows exported')
  assert.equal(on.body.presentations[0].id, 'sess-owner')

  // Assert zero leakage of internal fields, Layout URLs, or future column anywhere in JSON
  for (const forbidden of [
    'geminiStoreName',
    'geminiStoreId',
    'blankPresentationUrl',
    'strawmanPresentationUrl',
    'finalPresentationUrl',
    'layout.internal.example',
    'fileSearchStores/',
    'futureSecretColumn',
    'do-not-leak-future-column',
    'Other Owner Secret Deck',
    'internal-worker-7',
    'approve_outline',
  ]) {
    assert.equal(on.text.includes(forbidden), false, `ON export must NOT leak ${forbidden}`)
  }

  // Assert allowed session metadata & sanitized message payloads & preserved user prose URL
  const exportedMsgs = on.body.presentations[0].messages
  assert.equal(exportedMsgs[0].userText, 'Build slides citing https://example.com/user-report', 'User prose URL must be preserved')
  same(exportedMsgs[0].payload, { text: 'Here is your summary', sub_title: 'Key points', list_items: ['Point A', 'Point B'], format: 'markdown' })
  same(exportedMsgs[1].payload, { prompt_text: 'Confirm outline?', actions: ['Approve', 'Edit'] })
  same(exportedMsgs[2].payload, { status: 'generating', text: 'Building slides' })
  same(exportedMsgs[3].payload, { message: 'Your deck is ready.', slide_count: 8 })
  same(exportedMsgs[4].payload, {})

  // OFF parity: compare with parent commit 727fc5b2 byte-for-byte on identical fixtures & fixed time
  const offCur = await runExport({ env: { [FLAG]: 'false' } })
  const offBase = await runExport({
    env: { [FLAG]: 'false' },
    overrides: { 'app/api/account/export/route.ts': gitShow(BASE_COMMIT, 'app/api/account/export/route.ts') },
  })
  assert.equal(offCur.res.status, offBase.res.status)
  assert.equal(offCur.res.headers.get('cache-control'), offBase.res.headers.get('cache-control'))
  assert.equal(offCur.res.headers.get('content-disposition'), offBase.res.headers.get('content-disposition'))
  assert.equal(offCur.text, offBase.text, 'OFF export must match parent commit byte-for-byte')
})

// ============================================================================
// 5. Exact strip recovery to 727fc5b2 & drift/duplication RED
// ============================================================================
console.log('5. studio-167-account-guards-strip.mjs exact recovery & drift/duplication RED')

await check('studio-167-account-guards-strip.mjs recovers 727fc5b2 byte-for-byte, is idempotent, and catches drift/duplication RED', async () => {
  const strip167 = await import('./studio-167-account-guards-strip.mjs')
  assert.equal(typeof strip167.stripAccountGuards167Later, 'function')
  assert.equal(strip167.stripAccountGuards167Later.stripFirst, true)
  for (const rel of Object.keys(strip167.ACCOUNT_GUARDS_167_PAIRS)) {
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = readRepo(rel)
    const peeled = strip167.stripAccountGuards167Later(rel, cur)
    assert.equal(peeled, baseText, `stripAccountGuards167Later(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip167.stripAccountGuards167Later(rel, baseText), baseText, `idempotent on base for ${rel}`)
    const sentinel = '\n// unrelated-167-sentinel\n'
    assert.equal(strip167.stripAccountGuards167Later(rel, cur + sentinel), baseText + sentinel, `preserves unrelated edit on ${rel}`)
    const [firstAfter] = strip167.ACCOUNT_GUARDS_167_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT167*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip167.stripAccountGuards167Later(rel, drifted), { code: 'ERR_ASSERTION' }, `drift on ${rel} must throw`)
    assert.throws(() => strip167.stripAccountGuards167Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `duplicate on ${rel} must throw`)
  }
})

// ============================================================================
// 6. Before-ON R2 Repairs (CA2-2617 §B 1-3, REPAIR-GEMINI-C L9-11)
// ============================================================================
console.log('6. Before-ON R2 repairs (export slide_update/slide_context/attachments allowlists, PATCH retryCleanup, KG removal intent)')

await check('R2.1: Export allowlists preserve slide_update, slide_context (typed content + public citations only), and chat_message attachment names while dropping internal URLs/store names/paths/future fields and keeping {} for unknown kinds', async () => {
  const fixedIso = '2027-01-02T12:00:00.000Z'
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedIso])) }
    static now() { return new Date(fixedIso).getTime() }
  }
  const mixedMessages = [
    {
      id: 'att-1',
      messageType: 'chat_message',
      timestamp: fixedIso,
      userText: 'Use the attached board memo',
      payload: {
        text: 'Using your uploaded file',
        attachments: [
          {
            id: 'file-1',
            name: 'Q4-Board-Memo.pdf',
            size: 4096,
            type: 'application/pdf',
            storage_path: 'gs://internal-bucket/u1/Q4-Board-Memo.pdf',
            geminiStoreName: 'fileSearchStores/secret-att-store',
          },
          { id: '', name: 'malformed-missing-id.pdf', size: 100, type: 'application/pdf' },
        ],
        future_chat_field: 'drop-chat-future',
      },
    },
    {
      id: 'su-1',
      messageType: 'slide_update',
      timestamp: fixedIso,
      userText: null,
      payload: {
        operation: 'full_update',
        preview_url: 'https://layout.internal.example/p/straw-1',
        preview_presentation_id: 'pres-straw-1',
        metadata: {
          main_title: 'Q4 Board Review',
          overall_theme: 'corporate',
          preview_url: 'https://layout.internal.example/p/straw-meta',
          token: 'secret-token',
          future_meta: 'drop-meta-future',
        },
        slides: [
          {
            slide_id: 's-1',
            slide_number: 1,
            slide_index: 0,
            title: 'Revenue Growth',
            subtitle: 'Global Q4 Performance',
            narrative: 'Revenue expanded 24% YoY led by enterprise.',
            key_points: ['+24% YoY revenue', 'EMEA +31%', 999],
            speaker_notes: 'Emphasize enterprise retention.',
            key_message: 'Enterprise drove Q4 outperformance.',
            narrative_role: 'opening',
            analytics_needed: 'internal-hint',
            preview_url: 'https://layout.internal.example/slide/1',
            future_slide_field: 'drop-slide-future',
          },
        ],
      },
    },
    {
      id: 'sc-1',
      messageType: 'slide_context',
      timestamp: fixedIso,
      userText: null,
      payload: {
        operation: 'full_update',
        deck: {
          deck_arc: 'Situation -> Complication -> Resolution',
          presentation_brief: 'Board briefing on Q4 financial performance',
          deck_outline: [
            { slide_index: 0, slide_title: 'Revenue Growth', internal_id: 'drop-outline-id' },
          ],
          theme_session_id: 'theme-internal-sess-9',
          deck_tables: [{ store: 'fileSearchStores/table-secret' }],
          future_deck_field: 'drop-deck-future',
        },
        slides: [
          {
            slide_index: 0,
            slide_number: 1,
            title: 'Market Context',
            narrative_role: 'evidence',
            key_message: 'Cloud demand accelerated.',
            content_type: 'text',
            research_status: 'complete',
            content: {
              body_paragraphs: ['Global enterprise spend rose 18% in Q4.'],
              callout_quotes: ['Enterprise buyers prioritized consolidation.'],
              metric_anchors: [{ value: '18%', label: 'YoY spend', evidence_id: 'ev-secret-1' }],
              grounded_content_units: [{ text: 'Cloud budgets grew.', evidence_ids: ['ev-secret-1'], lineage: { store: 'fileSearchStores/x' } }],
              data_asset_id: 'asset-internal-1',
              lineage: { storage_path: 'gs://internal/lineage.json' },
              future_content_field: 'drop-content-future',
              source_citations: [
                {
                  kind: 'external',
                  source_kind: 'web',
                  label: 'SEC 10-Q Filing',
                  url: 'https://www.sec.gov/ixviewer/q4-report',
                  quoted_text: 'Revenue increased 18% year over year.',
                  published_date: '2026-12-15',
                  contributing_urls: ['https://reuters.com/tech/q4', 'http://127.0.0.1:8080/internal', 'https://researcher.railway.internal/doc'],
                  storage_path: 'gs://internal/cit-1',
                  evidence_id: 'ev-cit-1',
                },
                {
                  kind: 'internal',
                  source_kind: 'upload',
                  label: 'Uploaded Confidential Memo',
                  url: 'https://researcher.railway.internal/files/secret.pdf',
                  storage_path: 'fileSearchStores/secret-upload',
                },
                {
                  kind: 'external',
                  source_kind: 'gdrive',
                  label: 'Drive File',
                  url: 'https://drive.google.com/file/d/private-id',
                },
                {
                  kind: 'external',
                  source_kind: 'web',
                  label: 'Localhost SSRF',
                  url: 'http://localhost:8000/internal',
                },
              ],
            },
          },
          {
            slide_index: 1,
            narrative_role: 'chart',
            key_message: 'Quarterly revenue trajectory.',
            content: {
              title_recommendation: 'Quarterly Revenue ($M)',
              axis_labels: { x: 'Quarter', y: 'Revenue ($M)' },
              series: [{ name: 'Actual', points: [{ x: 'Q4', y: 142, annotation: 'Peak', evidence_id: 'drop-pt-ev' }] }],
              chart_data_asset_id: 'chart-asset-secret',
              point_evidence_map: { '0:0': ['ev-secret-2'] },
            },
          },
          {
            slide_index: 2,
            narrative_role: 'table',
            key_message: 'Regional breakdown.',
            content: {
              columns: [{ name: 'Region', unit: 'USD', internal_key: 'drop-col' }],
              rows: [['EMEA', 48, { secret: 'drop-obj-cell' }]],
              totals_row: ['Total', 142],
              table_references: ['tbl-internal-1'],
            },
          },
        ],
      },
    },
    {
      id: 'unk-1',
      messageType: 'future_internal_event',
      timestamp: fixedIso,
      userText: null,
      payload: { secret: 'must-become-empty-object', url: 'https://layout.internal.example/x' },
    },
  ]

  const { load } = makeLoader({
    env: { [FLAG]: 'true' },
    globals: { Date: FixedDate },
    stubs: {
      'next/server': { NextResponse: FakeNextResponse },
      'next-auth': { getServerSession: async () => ({ user: { id: 'u-1', email: 'u1@deckster.test' } }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/firm-logo': { isFirmLogoUploadServerEnabled: () => false },
      '@/lib/firm-logo-db': { getUserFirmLogoUrl: async () => null },
      '@/lib/prisma': {
        prisma: {
          user: { findUnique: async () => ({ id: 'u-1', name: 'U1', email: 'u1@deckster.test', image: null, tier: 'pro', createdAt: fixedIso, updatedAt: fixedIso }) },
          chatSession: {
            findMany: async () => [{
              id: 's-1', userId: 'u-1', title: 'Board Deck', createdAt: fixedIso, updatedAt: fixedIso,
              firstMessageAt: fixedIso, lastMessageAt: fixedIso, currentStage: 6,
              blankPresentationId: null, strawmanPresentationId: null, finalPresentationId: 'p-1',
              slideCount: 3, status: 'active', isFavorite: false, messages: mixedMessages,
            }],
          },
          uploadedFile: { findMany: async () => [] },
          subscription: { findMany: async () => [] },
          payment: { findMany: async () => [] },
        },
      },
    },
  })
  const res = await load('app/api/account/export/route.ts').GET()
  assert.equal(res.status, 200)
  const rawText = await res.text()
  const body = JSON.parse(rawText)
  const msgs = body.presentations[0].messages

  // Forbidden internal/future fields MUST be absent everywhere in JSON!
  for (const forbidden of [
    'gs://internal',
    'fileSearchStores/',
    'layout.internal.example',
    'researcher.railway.internal',
    'localhost:8000',
    '127.0.0.1:8080',
    'drive.google.com/file/d/private-id',
    'malformed-missing-id.pdf',
    'drop-chat-future',
    'drop-meta-future',
    'drop-slide-future',
    'drop-outline-id',
    'theme-internal-sess-9',
    'drop-deck-future',
    'ev-secret-1',
    'ev-secret-2',
    'asset-internal-1',
    'chart-asset-secret',
    'drop-content-future',
    'drop-pt-ev',
    'drop-col',
    'drop-obj-cell',
    'tbl-internal-1',
    'must-become-empty-object',
    'secret-token',
    'internal-hint',
  ]) {
    assert.equal(rawText.includes(forbidden), false, `Export R2 must NOT leak ${forbidden}`)
  }

  // chat_message attachment names ONLY (via lib/user-message-attachments.ts)
  same(msgs[0].payload, { text: 'Using your uploaded file', attachments: ['Q4-Board-Memo.pdf'] })

  // slide_update positive allowlist
  same(msgs[1].payload, {
    metadata: { main_title: 'Q4 Board Review' },
    slides: [{
      slide_number: 1,
      slide_index: 0,
      title: 'Revenue Growth',
      subtitle: 'Global Q4 Performance',
      narrative: 'Revenue expanded 24% YoY led by enterprise.',
      key_points: ['+24% YoY revenue', 'EMEA +31%'],
      speaker_notes: 'Emphasize enterprise retention.',
      key_message: 'Enterprise drove Q4 outperformance.',
      narrative_role: 'opening',
    }],
  })

  // slide_context positive allowlist (deck + typed content variants + public citation links ONLY)
  same(msgs[2].payload.deck, {
    deck_arc: 'Situation -> Complication -> Resolution',
    presentation_brief: 'Board briefing on Q4 financial performance',
    deck_outline: [{ slide_index: 0, slide_title: 'Revenue Growth' }],
  })
  same(msgs[2].payload.slides[0].content.source_citations, [{
    url: 'https://www.sec.gov/ixviewer/q4-report',
    label: 'SEC 10-Q Filing',
    quoted_text: 'Revenue increased 18% year over year.',
    published_date: '2026-12-15',
    contributing_urls: ['https://reuters.com/tech/q4'],
  }])
  same(msgs[2].payload.slides[0].content.grounded_content_units, [{ text: 'Cloud budgets grew.' }])
  same(msgs[2].payload.slides[1].content, {
    title_recommendation: 'Quarterly Revenue ($M)',
    axis_labels: { x: 'Quarter', y: 'Revenue ($M)' },
    series: [{ name: 'Actual', points: [{ x: 'Q4', y: 142, annotation: 'Peak' }] }],
  })
  same(msgs[2].payload.slides[2].content, {
    columns: [{ name: 'Region', unit: 'USD' }],
    rows: [['EMEA', 48]],
    totals_row: ['Total', 142],
  })

  // Unknown kind remains {}
  same(msgs[3].payload, {})
})

await check('R2.2: PATCH /api/publish/[slug] lets withdrawn owner finish exact { retryCleanup: true } after failed DELETE cleanup, rejects other users (403), rejects mixed/extra/false/invalid bodies (403 before DB), reads body once, keeps POST /rotate 403 and OFF order unchanged', async () => {
  const makePublishHarness = ({ env, callerEmail = 'withdrawn@deckster.test', callerId = 'owner-withdrawn', staleIds = ['snap-stale-1'], layoutDeleteSucceeds = true, session = undefined }) => {
    let approvalCalls = 0
    let dbCalls = 0
    let layoutDeleteCalls = 0
    const deckRecord = {
      id: 'deck-1',
      slug: 'my-deck',
      sessionId: 'sess-1',
      userId: 'owner-withdrawn',
      snapshotPresentationId: 'snap-1',
      staleSnapshotIds: staleIds.slice(),
      version: 2,
      revokedAt: new Date('2027-01-01T00:00:00.000Z'),
      visibility: 'public',
      passcodeHash: null,
      allowPdf: false,
      allowPptx: false,
      qaEnabled: false,
      narrationEnabled: false,
      viewCount: 0,
      publishedAt: new Date('2027-01-01T00:00:00.000Z'),
      updatedAt: new Date('2027-01-01T00:00:00.000Z'),
      createdAt: new Date('2027-01-01T00:00:00.000Z'),
    }
    const { load } = makeLoader({
      env: { STUDIO_UNPUBLISH_ALWAYS_CLOSES_ENABLED: 'true', ...env },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse, after: () => {} },
        'next-auth': {
          getServerSession: async () => (session !== undefined ? session : { user: { id: callerId, email: callerEmail } }),
        },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': {
          requireApprovedUser: async () => {
            approvalCalls += 1
            return FakeNextResponse.json({ error: 'Account pending approval', code: 'account_pending_approval' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
          },
        },
        '@/lib/api-hardening-core': { passcodeLengthPlausible: () => true },
        '@/lib/prisma': {
          prisma: {
            user: {
              findUnique: async () => {
                dbCalls += 1
                return { id: callerId, email: callerEmail, approved: false }
              },
            },
            publishedDeck: {
              findUnique: async () => {
                dbCalls += 1
                return { ...deckRecord }
              },
              updateMany: async ({ data }) => {
                dbCalls += 1
                if (Array.isArray(data?.staleSnapshotIds)) deckRecord.staleSnapshotIds = data.staleSnapshotIds
                deckRecord.version += 1
                return { count: 1 }
              },
            },
          },
        },
        '@/lib/publish/revoke': {
          isStudioCloseDeckEnabled: () => false,
          parkClosingOrphanSnapshot: async () => {},
          settleClosingOrphanSnapshot: async () => {},
          withSessionRowLock: async (_id, fn) => fn(),
          revokePublishedDeck: async ({ deck }) => ({
            ok: true,
            deck: { ...deck, revokedAt: new Date(), staleSnapshotIds: ['snap-stale-1'] },
            snapshotDeleted: false,
            remainingStale: 1,
          }),
        },
        '@/lib/publish/layout': {
          isStudioUnpublishAlwaysClosesEnabled: () => true,
          isStudioFrozenRotationEnabled: () => false,
          retryDeleteStaleSnapshots: async (ids) => {
            layoutDeleteCalls += 1
            return layoutDeleteSucceeds ? [] : ids
          },
          copyPublishedSnapshot: async () => null,
          getLayoutServiceBaseUrl: () => 'https://layout.test',
        },
        '@/lib/publish-utils': {
          hashPasscode: (p) => `hash:${p}`,
          isPublishVisibility: (v) => ['public', 'unlisted', 'restricted'].includes(v),
          MIN_PASSCODE_LENGTH: 4,
          serializePublishedDeck: (d) => ({ slug: d.slug, revokedAt: d.revokedAt, staleSnapshotIds: d.staleSnapshotIds }),
          linkOriginOf: () => 'https://deckster.test',
          isStudioFrozenRotationEnabled: () => false,
        },
      },
    })
    return {
      route: load('app/api/publish/[slug]/route.ts'),
      rotateRoute: load('app/api/publish/[slug]/rotate/route.ts'),
      counts: () => ({ approvalCalls, dbCalls, layoutDeleteCalls }),
    }
  }

  // 1. Withdrawn owner: DELETE leaves stale snapshot (simulated Layout failure), then PATCH { retryCleanup: true } succeeds!
  const hOwner = makePublishHarness({ env: { [FLAG]: 'true' } })
  const delRes = await hOwner.route.DELETE({ url: 'https://deckster.test/api/publish/my-deck' }, { params: Promise.resolve({ slug: 'my-deck' }) })
  assert.equal(delRes.status, 200)
  let jsonReads = 0
  const retryRes = await hOwner.route.PATCH(
    { url: 'https://deckster.test/api/publish/my-deck', json: async () => { jsonReads += 1; return { retryCleanup: true } } },
    { params: Promise.resolve({ slug: 'my-deck' }) },
  )
  assert.equal(retryRes.status, 200, 'Withdrawn owner exact { retryCleanup: true } MUST succeed')
  assert.equal(jsonReads, 1, 'PATCH must read req.json() exactly once')
  assert.equal(hOwner.counts().approvalCalls, 0, 'Exact { retryCleanup: true } must skip ONLY 167 approval')
  assert.equal(hOwner.counts().layoutDeleteCalls, 1)
  const retryBody = await retryRes.json()
  assert.equal(retryBody.snapshotDeleted, true)
  assert.equal(retryBody.pendingCleanupCount, 0)

  // 2. Second user (non-owner) sending { retryCleanup: true } -> 403 Forbidden (0 cleanup calls)
  const hOther = makePublishHarness({ env: { [FLAG]: 'true' }, callerEmail: 'other@deckster.test', callerId: 'other-user' })
  const otherRes = await hOther.route.PATCH(
    { url: 'https://deckster.test/api/publish/my-deck', json: async () => ({ retryCleanup: true }) },
    { params: Promise.resolve({ slug: 'my-deck' }) },
  )
  assert.equal(otherRes.status, 403)
  assert.equal((await otherRes.json()).error, 'Forbidden')
  assert.equal(hOther.counts().layoutDeleteCalls, 0)

  // 3. Mixed body, extra own key, retryCleanup: false, non-boolean, empty, array, invalid JSON -> ALL 403 account_pending_approval BEFORE DB!
  for (const badBody of [
    { retryCleanup: true, visibility: 'public' },
    { retryCleanup: true, allowPdf: true },
    { retryCleanup: true, extraUnknownKey: 1 },
    { retryCleanup: false },
    { retryCleanup: 'true' },
    {},
    ['retryCleanup'],
    null,
  ]) {
    const hBad = makePublishHarness({ env: { [FLAG]: 'true' } })
    let reads = 0
    const rBad = await hBad.route.PATCH(
      { url: 'https://deckster.test/api/publish/my-deck', json: async () => { reads += 1; return badBody } },
      { params: Promise.resolve({ slug: 'my-deck' }) },
    )
    assert.equal(rBad.status, 403, `Withdrawn PATCH ${JSON.stringify(badBody)} must fail 403`)
    assert.equal((await rBad.json()).code, 'account_pending_approval')
    assert.equal(reads, 1)
    assert.equal(hBad.counts().dbCalls, 0, `Withdrawn PATCH ${JSON.stringify(badBody)} must hit 0 DB calls`)
    assert.equal(hBad.counts().layoutDeleteCalls, 0)
  }

  // 4. Signed-out PATCH { retryCleanup: true } -> 401 BEFORE req.json()
  const hOut = makePublishHarness({ env: { [FLAG]: 'true' }, session: null })
  let outReads = 0
  const rOut = await hOut.route.PATCH(
    { url: 'https://deckster.test/api/publish/my-deck', json: async () => { outReads += 1; return { retryCleanup: true } } },
    { params: Promise.resolve({ slug: 'my-deck' }) },
  )
  assert.equal(rOut.status, 401)
  assert.equal(outReads, 0)
  assert.equal(hOut.counts().dbCalls, 0)

  // 5. POST /rotate by withdrawn user STILL 403
  const hRot = makePublishHarness({ env: { [FLAG]: 'true' } })
  const rRot = await hRot.rotateRoute.POST({ json: async () => ({}) }, { params: Promise.resolve({ slug: 'my-deck' }) })
  assert.equal(rRot.status, 403)
  assert.equal(hRot.counts().dbCalls, 0)

  // 6. OFF parity: original order preserved (0 approval calls)
  const hOff = makePublishHarness({ env: { [FLAG]: 'false' } })
  const rOff = await hOff.route.PATCH(
    { url: 'https://deckster.test/api/publish/my-deck', json: async () => ({ retryCleanup: true }) },
    { params: Promise.resolve({ slug: 'my-deck' }) },
  )
  assert.equal(rOff.status, 200)
  assert.equal(hOff.counts().approvalCalls, 0)
})

await check('R2.3: requireKgEntitled server-only removal intent lets withdrawn entitled users disconnect/remove/pause in gdrive & knowledge-live while keeping auth/entitlement/service checks and keeping resume/add/sync/start/graph gated even with forged body/query', async () => {
  const makeRemovalEnv = ({ mode = 'withdrawn', tier = 'pro' } = {}) => {
    let approvalCalls = 0
    let fetchCalls = 0
    const { load } = makeLoader({
      env: {
        [FLAG]: 'true',
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_STUDIO_CONNECTORS_GDRIVE_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE: 'true',
        KNOWLEDGE_SERVICE_URL: 'https://researcher.test',
        NEXTAUTH_URL: 'https://deckster.test',
        NEXTAUTH_SECRET: 'test-secret-32-chars-minimum-value!',
        GOOGLE_CONNECTOR_CLIENT_ID: 'client-id-1',
        RESEARCHER_SESSION_TOKEN_SECRET: 'tok-secret-32-chars-minimum-value!',
      },
      globals: {
        fetch: async (url) => {
          fetchCalls += 1
          const u = String(url)
          if (u.includes('/gdrive/disconnect')) {
            return new Response(JSON.stringify({ disconnected: true, provider_revoked: true, content_erased: true, items_marked: 2 }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
          if (u.includes('/gdrive/items')) {
            return new Response(JSON.stringify({ removed: ['item-1'], rejected: [], content_erased: true, items: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
          if (u.includes('/disconnect')) {
            return new Response(JSON.stringify({ disconnected: true, stored_documents: 0 }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
          if (u.includes('/pause') || u.includes('/resume')) {
            return new Response(JSON.stringify({ provider: 'gdrive', status: u.includes('/pause') ? 'pause' : 'on', scope: { kind: 'all' }, account_label: 'a@b.com' }), { status: 200, headers: { 'Content-Type': 'application/json' } })
          }
          return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } })
        },
      },
      stubs: {
        'next/server': { NextResponse: FakeNextResponse },
        'next-auth': {
          getServerSession: async () => (mode === 'signed_out' ? null : { user: { id: 'cuid_owner_1', email: 'owner@deckster.test' } }),
        },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': {
          requireApprovedUser: async () => {
            approvalCalls += 1
            if (mode === 'withdrawn') {
              return FakeNextResponse.json({ error: 'Account pending approval' }, { status: 403, headers: { 'Cache-Control': 'no-store' } })
            }
            return null
          },
        },
        '@/lib/prisma': {
          prisma: { user: { findUnique: async () => ({ tier }) } },
        },
        '@/lib/stripe/stripe-utils': {
          getUserSubscription: async () => (tier === 'pro' ? { status: 'active', tier: 'pro' } : null),
        },
      },
    })
    return {
      gdrive: load('lib/connectors-gdrive-server.ts'),
      knowledge: load('lib/knowledge-live-server.ts'),
      kg: load('lib/kg-proxy.ts'),
      counts: () => ({ approvalCalls, fetchCalls }),
    }
  }

  const fakeCookies = { get: () => undefined }
  const fakeReq = (body = {}, url = 'https://deckster.test/api/test?allowUnapprovedForRemoval=true') => ({
    url,
    cookies: fakeCookies,
    json: async () => ({ allowUnapprovedForRemoval: true, ...body }),
  })

  // 1. Withdrawn + entitled: ALL 5 removal/pause handlers succeed with 0 approval calls
  {
    const env = makeRemovalEnv({ mode: 'withdrawn', tier: 'pro' })
    assert.equal((await env.gdrive.handleDisconnect()).status, 200, 'withdrawn gdrive.handleDisconnect must pass')
    assert.equal((await env.gdrive.handleItemsDelete(fakeReq({ item_ids: ['item-1'] }))).status, 200, 'withdrawn gdrive.handleItemsDelete must pass')
    assert.equal((await env.knowledge.handleDisconnect('gdrive', fakeReq())).status, 200, 'withdrawn knowledge.handleDisconnect must pass')
    assert.equal((await env.knowledge.handleDisconnectAll()).status, 200, 'withdrawn knowledge.handleDisconnectAll must pass')
    assert.equal((await env.knowledge.handleStatus('gdrive', 'pause')).status, 200, 'withdrawn knowledge.handleStatus(pause) must pass')
    assert.equal(env.counts().approvalCalls, 0, 'Removal/pause handlers skip ONLY 167 approval check')
    assert.equal(env.counts().fetchCalls, 5)
  }

  // 2. Withdrawn + entitled: NON-removal handlers (resume, add, start, scope, settings, default requireKgEntitled) stay GATED (403, 0 upstream) even with forged body/query!
  {
    const env = makeRemovalEnv({ mode: 'withdrawn', tier: 'pro' })
    assert.equal((await env.knowledge.handleStatus('gdrive', 'resume')).status, 403, 'withdrawn knowledge.handleStatus(resume) MUST stay 403')
    assert.equal((await env.gdrive.handleItemsPost(fakeReq({ file_ids: ['f1'] }))).status, 403, 'withdrawn gdrive.handleItemsPost MUST stay 403')
    assert.equal((await env.gdrive.handleStart(fakeReq())).status, 403, 'withdrawn gdrive.handleStart MUST stay 403')
    assert.equal((await env.knowledge.handleStart('gdrive')).status, 403, 'withdrawn knowledge.handleStart MUST stay 403')
    assert.equal((await env.knowledge.handleScope('gdrive', fakeReq({ kind: 'all' }))).status, 403, 'withdrawn knowledge.handleScope MUST stay 403')
    assert.equal((await env.knowledge.handleSettings(fakeReq({ docs_on: true }))).status, 403, 'withdrawn knowledge.handleSettings MUST stay 403')
    const defaultKg = await env.kg.requireKgEntitled()
    assert.equal(defaultKg.error?.status, 403, 'default requireKgEntitled() MUST keep normal approval gate')
    assert.equal(env.counts().fetchCalls, 0, 'Gated handlers must make 0 upstream calls')
  }

  // 3. Signed-out & non-entitled STILL fail on ALL 5 removal/pause handlers (401 & 403, 0 upstream)!
  for (const [label, opts, expectedStatus] of [
    ['signed_out', { mode: 'signed_out', tier: 'pro' }, 401],
    ['non_entitled_free', { mode: 'withdrawn', tier: 'free' }, 403],
  ]) {
    const env = makeRemovalEnv(opts)
    assert.equal((await env.gdrive.handleDisconnect()).status, expectedStatus, `${label} gdrive.handleDisconnect -> ${expectedStatus}`)
    assert.equal((await env.gdrive.handleItemsDelete(fakeReq({ item_ids: ['item-1'] }))).status, expectedStatus, `${label} gdrive.handleItemsDelete -> ${expectedStatus}`)
    assert.equal((await env.knowledge.handleDisconnect('gdrive', fakeReq())).status, expectedStatus, `${label} knowledge.handleDisconnect -> ${expectedStatus}`)
    assert.equal((await env.knowledge.handleDisconnectAll()).status, expectedStatus, `${label} knowledge.handleDisconnectAll -> ${expectedStatus}`)
    assert.equal((await env.knowledge.handleStatus('gdrive', 'pause')).status, expectedStatus, `${label} knowledge.handleStatus(pause) -> ${expectedStatus}`)
    assert.equal(env.counts().fetchCalls, 0, `${label} removal handlers must make 0 upstream calls`)
  }

  // 4. Approved + entitled passes BOTH removal and non-removal handlers
  {
    const env = makeRemovalEnv({ mode: 'approved', tier: 'pro' })
    assert.equal((await env.knowledge.handleStatus('gdrive', 'resume')).status, 200, 'approved resume passes')
    assert.equal((await env.gdrive.handleItemsPost(fakeReq({ file_ids: ['file_123456'] }))).status, 200, 'approved add passes')
    assert.equal((await env.knowledge.handleDisconnect('gdrive', fakeReq())).status, 200, 'approved disconnect passes')
  }
})

globalThis.fetch = origFetch
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
