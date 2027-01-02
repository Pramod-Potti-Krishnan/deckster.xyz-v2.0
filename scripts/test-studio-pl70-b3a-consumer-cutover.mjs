#!/usr/bin/env node
// PL-70 Step B Slice B3a proof (offline, $0): the nine server consumers (the session owner check, GET /api/sessions, POST /api/publish, rotate, by-session and the four narration routes) read the deck ids from DeckBinding,
// and PATCH /api/sessions/[id] refuses the six pointer fields, behind TWO server flags that default off (STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED, STUDIO_DECK_BINDINGS_V1_ENABLED; enforce needs the B2 WRITE flag too).
//   node scripts/test-studio-pl70-b3a-consumer-cutover.mjs      Plain node: the REAL routes and libs are transpiled and run on fakes (an in-memory prisma, a fixed session, a minimal NextResponse, a captured console, a fixed clock).
//   A. the flags and the mode: exact "true" only; enforce needs WRITE (else shadow, with one closed-reason line); every loose spelling is off;
//   B. the helpers: off reads nothing; shadow compares and logs a closed reason only (a failed read logs lookup_failed and is never a match); enforce answers with the binding or null; one batch read; owner scoping (not deleted);
//   C. PATCH: both off is Step A unchanged (nothing read); enforce refuses the six pointer keys (singly and mixed) with the uniform 400 and no write, Step A off or shadow keeps every other key exactly as today; shadow only notes;
//   D. the owner check (lib/api-hardening.ts): off nothing; shadow logs foreign_binding_only; enforce denies on EITHER lookup, a failed binding read is the 503;
//   E. the consumers (list, publish, rotate, by-session, manifest slug + owner, render, script, segment) in off, shadow and enforce; the cross-route proof: all 7 publish and narration routes answer with the SAME bound final id
//      and ignore a drifted ChatSession column; unbound, publish and the narration routes fail closed while rotate and by-session use the id the deck recorded;
//   F. flags off (unset, "false", "1" and loose spellings) every touched module answers byte for byte as the base commit (sha256 of the transcripts: responses, queries, writes and log lines);
//   G. no raw id, user, e-mail, slug or URL in any log line; H. the strip, the .env.example block and the registry lines (peer tolerant); I. the fence; J. mutants: each is one edit of the real text, fed to the same suites, and must be caught.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { stripStudioCard4FirmLogo } from './studio-card4-firm-logo-strip.mjs' // LATER-CHANGES: registry read (CARD4-FIRM-LOGO): this test reads .env.example and the registry through the strip of the change registered after it
import { stripNarrationExtra } from './studio-narration-extra-strip.mjs' // NARRATION-EXTRA: a later change on files this proof reads; its lines come out first
import { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs' // LATER-CHANGES: registry read (PIECE-058)

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const nodeRequire = createRequire(path.join(root, 'package.json'))
const ts = nodeRequire('typescript')
const read = (rel) => stripStudioCard4FirmLogo(rel, stripNarrationExtra(rel, stripCloseDeck058Later(rel, fs.readFileSync(path.join(root, rel), 'utf8')))) // LATER-CHANGES: registry read (CARD4-FIRM-LOGO) // NARRATION-EXTRA
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 })
const STRIP = await import('./studio-pl70-stepb-b3a-strip.mjs')
const REGISTRY = await import('./studio-later-changes.mjs')
const TOLERANCE = await import('./studio-registry-tolerance.mjs')
const BASE = STRIP.PL70_B3A_BASE_COMMIT
const baseTexts = new Map() // the base's text of a file never changes: one git call per file
const baseText = (rel) => { if (!baseTexts.has(rel)) baseTexts.set(rel, git('show', `${BASE}:${rel}`)); return baseTexts.get(rel) }
const STRIP_FILE = 'scripts/studio-pl70-stepb-b3a-strip.mjs', THIS_FILE = 'scripts/test-studio-pl70-b3a-consumer-cutover.mjs', REGISTRY_FILE = 'scripts/studio-later-changes.mjs', ENV_FILE = '.env.example'
const BINDINGS = 'lib/studio-deck-bindings.ts', ALLOW = 'lib/studio-session-patch-allowlist.ts', GUARD = 'lib/studio-session-patch-guard.ts', HARDENING = 'lib/api-hardening.ts'
const SESSIONS = 'app/api/sessions/route.ts', PUBLISH = 'app/api/publish/route.ts', ROTATE = 'app/api/publish/[slug]/rotate/route.ts', BYSESSION = 'app/api/publish/by-session/[sessionId]/route.ts'
const MANIFEST = 'app/api/narration/manifest/route.ts', RENDER = 'app/api/narration/render/route.ts', SCRIPT = 'app/api/narration/script/route.ts', SEGMENT = 'app/api/narration/segment/[segmentId]/route.ts'
const ID_ROUTE = 'app/api/sessions/[id]/route.ts' // read only: it already calls the guard
const SOURCES = [BINDINGS, ALLOW, GUARD, HARDENING, SESSIONS, PUBLISH, ROTATE, BYSESSION, MANIFEST, RENDER, SCRIPT, SEGMENT]
/** The three older proofs this change teaches (one read line each: they hold the routes to their own base text, so they read the routes through this change's strip, innermost). */
const TAUGHT = ['scripts/test-studio-narration-router.mjs', 'scripts/test-studio-p2-publish.mjs', 'scripts/test-studio-sessions-owner.mjs']
const STRIP_OWNED = [...SOURCES, ...TAUGHT]
const TAUGHT_MARKER_RE = /(?<![\w-])PL-70-STEPB-B3A(?![\w-])/
const FENCE = [...STRIP_OWNED, ENV_FILE, STRIP_FILE, REGISTRY_FILE, THIS_FILE].sort() // the card's sixteen files plus the three older proofs (the architect's written scope amendment: tests only)
const SH = 'STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED', V1 = 'STUDIO_DECK_BINDINGS_V1_ENABLED', WR = 'STUDIO_DECK_BINDINGS_WRITE_V1_ENABLED'

let checks = 0, caught = 0
const check = async (name, fn) => { checks++; await fn(); console.log(`PASS ${name}`) }

// ---- ids and rows -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
const LAYOUT = 'https://layout.example', NOW = Date.UTC(2026, 11, 2, 12, 0, 0)
const cuid = (c) => 'c' + c.repeat(24)
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const U1 = cuid('a'), U2 = cuid('b'), EMAIL1 = 'owner@mail.example', EMAIL2 = 'other@mail.example'
const BOUND = uuid(111), BLANK_B = uuid(121), STRAW_B = uuid(131), DRIFT = uuid(777), SOURCE = uuid(555), OTHER_DECK = uuid(999), LEGACY_BLANK = uuid(701), LEGACY_STRAW = uuid(702)
const SESS = 'sess-own-0001', SESS2 = 'sess-own-0002', SESS_S = 'sess-sentinel-0001', SESS_DEL = 'sess-own-deleted', SESS_X = 'sess-other-0001', SLUG = 'slugAbc123'
const CANARIES = [U1, U2, EMAIL1, EMAIL2, BOUND, BLANK_B, STRAW_B, DRIFT, SOURCE, OTHER_DECK, LEGACY_BLANK, LEGACY_STRAW, SESS, SESS2, SESS_DEL, SESS_X, SLUG, 'layout.example', 'studio.example', 'seg-1']
const sess = (id, userId, extra = {}) => ({ id, userId, title: 'Deck ' + id, status: 'active', currentStage: 3, slideCount: 5, isFavorite: false, lastMessageAt: new Date(NOW), createdAt: new Date(NOW - 1e6), updatedAt: new Date(NOW),
  blankPresentationId: null, blankPresentationUrl: null, strawmanPresentationId: null, strawmanPreviewUrl: null, finalPresentationId: null, finalPresentationUrl: null, ...extra })
const bind = (sessionId, userId, slot, presentationId) => ({ sessionId, userId, slot, presentationId, source: 'director_sync', boundAt: new Date(NOW) })
const deckRow = (extra = {}) => ({ id: 'deck-1', slug: SLUG, userId: U1, sessionId: SESS, sourcePresentationId: SOURCE, snapshotPresentationId: 'snap-0', title: 'Deck', slideCount: 5, visibility: 'unlisted', passcodeHash: null, allowPdf: true, allowPptx: true,
  staleSnapshotIds: [], version: 0, qaEnabled: false, narrationEnabled: true, narrationBudgetMinutes: 10, qaReserveMinutes: 2, narrationClosingScript: null, revokedAt: null, sourceUpdatedAt: 'u1', ...extra })
/** The standard deck world: SESS (owner U1) has the ChatSession column DRIFT and the binding BOUND; a published row, and one segment per id. `unbound` drops the binding. */
const driftWorld = ({ unbound = false } = {}) => ({
  sessions: [sess(SESS, U1, { finalPresentationId: DRIFT, finalPresentationUrl: `${LAYOUT}/p/${DRIFT}` }), sess(SESS_X, U2, { finalPresentationId: OTHER_DECK })],
  bindings: unbound ? [] : [bind(SESS, U1, 'final', BOUND)],
  decks: [deckRow()],
  segments: [{ id: 'seg-1', userId: U1, presentationId: BOUND, assetPath: 'a/1', status: 'ready', voiceId: 'v1' }, { id: 'seg-2', userId: U1, presentationId: DRIFT, assetPath: 'a/2', status: 'ready', voiceId: 'v1' }],
})
const E = { off: {}, shadow: { [SH]: 'true' }, enforce: { [V1]: 'true', [WR]: 'true' }, enforceNoWrite: { [V1]: 'true' } }
const STEP_A = { off: {}, shadow: { STUDIO_SESSION_PATCH_ALLOWLIST_SHADOW_V1_ENABLED: 'true' }, enforce: { STUDIO_SESSION_PATCH_ALLOWLIST_V1_ENABLED: 'true' } }
const HARD = { STUDIO_API_HARDENING_V1_ENABLED: 'true' }
const withLayout = (vars) => ({ NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT, ...vars })
/** Every spelling that is NOT the exact string "true": the flags are off for all of them. */
const OFF_ENVS = [{}, { [SH]: 'false', [V1]: 'false' }, { [SH]: '1', [V1]: '1', [WR]: 'true' }, { [SH]: 'TRUE', [V1]: ' true', [WR]: 'true' }, { [SH]: 'yes', [V1]: 'true ', [WR]: 'true' }, { [SH]: '', [V1]: 'on', [WR]: '1' }]

// ---- the fakes ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
class FakeResponse {
  constructor(body, init = {}) { this.body = body; this.status = init.status ?? 200; this.headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)])) }
  static json(value, init = {}) { return new FakeResponse(JSON.stringify(value), { status: init.status ?? 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } }) }
  async text() { return typeof this.body === 'string' ? this.body : `bytes:${this.body?.byteLength ?? 0}` }
  async json() { return JSON.parse(await this.text()) }
}
class FixedDate extends Date { constructor(...args) { if (args.length) super(...args); else super(NOW) } static now() { return NOW } }
class ServiceUrlConfigError extends Error { constructor(message) { super(message); this.code = 'service_url' } }
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))

function makeWorld({ sessions = [], bindings = [], decks = [], segments = [] } = {}) {
  const w = { users: [{ id: U1, email: EMAIL1, approved: true }, { id: U2, email: EMAIL2, approved: true }], sessions: new Map(sessions.map((s) => [s.id, { ...s }])), bindings: bindings.map((b) => ({ ...b })), decks: decks.map((d) => ({ ...d })),
    segments: segments.map((s) => ({ ...s })), calls: [], queries: [], writes: [], selects: {}, failBindingReads: false, failLegacy: false, failLegacyFindFirst: false, noBindingClient: false }
  const match = (row, where) => Object.entries(where ?? {}).every(([k, v]) => {
    if (k === 'OR') return v.some((clause) => match(row, clause))
    if (k === 'NOT') return true // the list's "ghost session" filter is not modelled
    if (k === 'session') { const s = w.sessions.get(row.sessionId); return !!s && match(s, v) }
    if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
      if ('not' in v) return row[k] !== v.not
      if ('in' in v) return v.in.includes(row[k])
      throw new Error('fake prisma: unmodelled operator ' + Object.keys(v))
    }
    return row[k] === v
  })
  const project = (row, select) => {
    if (!row) return null
    if (!select) return { ...row }
    const out = {}
    for (const [k, v] of Object.entries(select)) {
      if (!v) continue
      if (k === 'session') out.session = w.sessions.has(row.sessionId) ? project(w.sessions.get(row.sessionId), v.select) : null
      else if (k === 'messages') out.messages = []
      else out[k] = row[k] === undefined ? null : row[k]
    }
    return out
  }
  const call = (name, fn) => async (args) => { w.calls.push(name); return fn(args ?? {}) }
  const deckOf = (where) => w.decks.find((d) => (where.slug && d.slug === where.slug) || (where.sessionId && d.sessionId === where.sessionId) || (where.id && d.id === where.id)) ?? null
  const apply = (row, data) => { for (const [k, v] of Object.entries(data)) { if (v && typeof v === 'object' && 'increment' in v) row[k] = (row[k] ?? 0) + v.increment; else if (v && typeof v === 'object' && 'push' in v) row[k] = [...(row[k] ?? []), v.push]; else row[k] = v } }
  w.prisma = {
    user: { findUnique: call('user.findUnique', ({ where, select }) => project(w.users.find((u) => (where.email && u.email === where.email) || (where.id && u.id === where.id)) ?? null, select)) },
    chatSession: {
      findUnique: call('chatSession.findUnique', ({ where, select }) => { if (w.failLegacy) throw new Error('fixture legacy failure'); return project(w.sessions.get(where.id) ?? null, select) }),
      findFirst: call('chatSession.findFirst', ({ where, select }) => { if (w.failLegacyFindFirst) throw new Error('fixture legacy failure'); w.queries.push(['chatSession.findFirst', plain(where)]); return project([...w.sessions.values()].find((r) => match(r, where)) ?? null, select) }),
      findMany: call('chatSession.findMany', ({ where, take, skip, select }) => [...w.sessions.values()].filter((r) => match(r, where)).slice(skip ?? 0, (skip ?? 0) + (take ?? 1000)).map((r) => project(r, select))),
      count: call('chatSession.count', ({ where }) => [...w.sessions.values()].filter((r) => match(r, where)).length),
      update: call('chatSession.update', ({ where, data }) => { w.writes.push(['chatSession.update', where.id, plain(data)]); const row = w.sessions.get(where.id); for (const [k, v] of Object.entries(data)) if (k !== 'stateCache') row[k] = v; return { ...row } }),
    },
    deckBinding: w.noBindingClient ? undefined : {
      findFirst: call('deckBinding.findFirst', ({ where, select }) => { if (w.failBindingReads) throw new Error('fixture DB failure'); w.queries.push(['deckBinding.findFirst', plain(where), plain(select)]); return project(w.bindings.find((r) => match(r, where)) ?? null, select) }),
      findMany: call('deckBinding.findMany', ({ where, select }) => { if (w.failBindingReads) throw new Error('fixture DB failure'); w.queries.push(['deckBinding.findMany', plain(where), plain(select)]); return w.bindings.filter((r) => match(r, where)).map((r) => project(r, select)) }),
    },
    publishedDeck: {
      findUnique: call('publishedDeck.findUnique', ({ where, select }) => { w.selects.publishedDeck = select ? Object.keys(select) : null; return project(deckOf(where), select) }),
      create: call('publishedDeck.create', ({ data }) => { const row = { id: 'deck-new', version: 0, qaEnabled: false, staleSnapshotIds: [], ...data }; w.decks.push(row); w.writes.push(['publishedDeck.create', data.sourcePresentationId]); return { ...row } }),
      updateMany: call('publishedDeck.updateMany', ({ where, data }) => { const row = deckOf({ id: where.id }); if (!row || (where.version !== undefined && row.version !== where.version)) return { count: 0 }; apply(row, data); w.writes.push(['publishedDeck.updateMany', data.sourcePresentationId ?? null]); return { count: 1 } }),
      update: call('publishedDeck.update', ({ where, data }) => { const row = deckOf({ id: where.id }); apply(row, data); return { ...row } }),
    },
    mediaSegment: { findUnique: call('mediaSegment.findUnique', ({ where, select }) => project(w.segments.find((s) => s.id === where.id) ?? null, select)) },
  }
  return w
}

const policySource = (() => { const m = { exports: {} }; vm.runInNewContext(ts.transpileModule(read('lib/layout-viewer-url-policy.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module: m, exports: m.exports, URL }); return m.exports })()
const POLICY_OBJ = policySource.createLayoutViewerUrlPolicy(LAYOUT)
const compiled = new Map() // one transpile per distinct source text (a mutant is a distinct text)
const compile = (code, fileName) => { const key = fileName + '\0' + code; if (!compiled.has(key)) compiled.set(key, ts.transpileModule(code, { fileName, reportDiagnostics: false, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText); return compiled.get(key) }
const REAL = { '@/lib/studio-deck-bindings': BINDINGS, '@/lib/studio-session-patch-allowlist': ALLOW, '@/lib/studio-session-patch-guard': GUARD, '@/lib/api-hardening': HARDENING, '@/lib/api-hardening-core': 'lib/api-hardening-core.ts', '@/lib/layout-viewer-url-policy': 'lib/layout-viewer-url-policy.ts' }

/** One stack: the real modules from `sourceFor`, the fakes around them. `env` is the process.env every module reads; `logs` every console line. */
function makeStack(sourceFor = read) {
  const ctx = { env: {}, logs: [], reads: [], afters: 0, cookies: {}, session: { user: { email: EMAIL1 } }, world: makeWorld() }
  const line = (level) => (...parts) => { ctx.logs.push(level + ' ' + parts.map((p) => (p instanceof Error ? 'Error:' + p.message : typeof p === 'string' ? p : JSON.stringify(p))).join(' ')) }
  const sink = { log: line('log'), warn: line('warn'), error: line('error'), info: line('info'), debug: line('debug') }
  const seen = (kind, id) => { ctx.reads.push([kind, id]) }
  let slugs = 0, snaps = 0
  const stubs = {
    'next/server': { NextResponse: FakeResponse, NextRequest: class {}, after: () => { ctx.afters++ } },
    'next/headers': { cookies: async () => ({ get: (name) => (ctx.cookies[name] === undefined ? undefined : { value: ctx.cookies[name] }) }) },
    'next-auth': { getServerSession: async () => ctx.session },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/prisma': { prisma: new Proxy({}, { get: (_t, key) => ctx.world.prisma[key] }) },
    '@prisma/client': {},
    '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: POLICY_OBJ, getLayoutServiceUrl: () => LAYOUT, getPresentation: async (id) => { seen('presentation', id); return { slides: [], updated_at: 'u1' } }, updateSlideNarration: async () => ({ success: true }) },
    '@/lib/service-url': { ServiceUrlConfigError },
    '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => LAYOUT },
    '@/lib/publish/slug': { generateSlug: () => `slug-new-${++slugs}` },
    '@/lib/publish/passcode': { hashPasscode: (x) => 'h:' + x, MIN_PASSCODE_LENGTH: 4, unlockCookieName: (s) => 'unlock_' + s, verifyUnlockCookie: (slug, hash, value) => value === 'ok:' + slug },
    '@/lib/publish/layout': {
      deletePresentationSnapshot: async () => ({ ok: true }), getPresentationUpdatedAt: async (id) => { seen('updatedAt', id); return 'u1' }, getPresentationUpdatedAtWithRetry: async (id) => { seen('updatedAtRetry', id); return 'u1' },
      getSnapshotSlideCountWithRetry: async () => 3, resolveStalenessBaseline: (a, b) => a ?? b, retryDeleteStaleSnapshots: async (ids) => ids ?? [],
      snapshotPresentation: async (id) => { seen('snapshot', id); return { snapshotId: `snap-new-${++snaps}` } }, getPresentationMeta: async (id) => { seen('meta', id); return { updatedAt: 'u1', slideCount: 3 } },
    },
    '@/lib/publish/serialize': { isPublishVisibility: (v) => ['public', 'unlisted', 'restricted'].includes(v), serializePublishedDeck: (d) => ({ id: d.id, slug: d.slug, sourcePresentationId: d.sourcePresentationId }) },
    '@/lib/studio-p2-publish': { linkOriginOf: () => 'https://studio.example' },
    '@/lib/publish/qa-corpus': { refreshQaCorpus: async () => {} },
    '@/lib/narration/voice-store': { getSessionVoiceId: async () => ({ voiceId: null }) },
    '@/lib/narration/manifest': { buildManifest: async (id) => { seen('manifest', id); return { presentationId: id, segments: [] } } },
    '@/lib/narration/budget': { resolveBudget: () => ({ narrationMinutes: 10, qaReserveMinutes: 2 }), COMPRESSED_RATIO: 0.5 },
    '@/lib/narration/voices': { getVoice: () => ({ id: 'v1', name: 'Voice', costPerMinuteUsd: 0.05 }) },
    '@/lib/narration/tts': { synthesize: async () => ({ audio: new Uint8Array(1), format: 'mp3' }), isNarrationConfigured: () => true, billedCostUsd: async () => 0, PCM_SAMPLE_RATE: 24000, PCM_BYTES_PER_SAMPLE: 2 },
    '@/lib/narration/wav': { pcmToWav: (x) => x },
    '@/lib/narration/media-store': { putMedia: async () => ({ ok: true }), mediaStoreStatus: async () => ({ ok: true }), getMedia: async () => ({ body: new Uint8Array([1, 2, 3]), contentType: 'audio/mpeg' }) },
    '@/lib/narration/segments': { findReadySegment: async () => null, recordSegment: async () => {}, segmentPath: () => 'p', deckSegmentSummary: async () => ({}) },
    '@/lib/wallet': { debitWallet: async () => {}, InsufficientFundsError: class extends Error {} },
    '@/lib/narration/model-router': { narrationCallContext: () => undefined },
    '@/lib/narration/spoken': { DEFAULT_CLOSING_LINE: 'Thanks for listening.' },
    '@/lib/narration/allocate': { allocate: () => [], allocatedSeconds: () => 0 },
    '@/lib/narration/draft': { draftSlideScript: async () => ({ full: 'x', compressed: 'y' }), DraftError: class extends Error {} },
  }
  const cache = new Map()
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const require = (spec) => { if (Object.hasOwn(stubs, spec)) return stubs[spec]; if (Object.hasOwn(REAL, spec)) return load(REAL[spec]); throw new Error(`unexpected import "${spec}" in ${rel}`) }
    vm.runInNewContext(compile(sourceFor(rel), rel), { module, exports: module.exports, require, process: { env: ctx.env }, console: sink, URL, URLSearchParams, Date: FixedDate, JSON, Object, Array, Promise, Number, Boolean, String, Symbol, Map, Set, Error, TypeError }, { filename: rel }) // the same built-ins as the test's own, so a plain body made here is a plain object there
    return module.exports
  }
  return {
    ctx, load,
    env(vars) { for (const k of Object.keys(ctx.env)) delete ctx.env[k]; Object.assign(ctx.env, vars); ctx.logs.length = 0 },
    world(spec) { ctx.world = makeWorld(spec); ctx.logs.length = 0; ctx.reads.length = 0; return ctx.world },
    as(email) { ctx.session = email ? { user: { email } } : null },
  }
}
const fresh = (overrides = {}) => makeStack((rel) => overrides[rel] ?? read(rel))
const baseStack = () => makeStack((rel) => (SOURCES.includes(rel) ? baseText(rel) : read(rel)))

const request = (url, body) => ({ url, nextUrl: new URL(url), json: async () => body })
const ORIGIN = 'https://studio.example'
const R = {
  list: (S, qs = '') => S.load(SESSIONS).GET(request(`${ORIGIN}/api/sessions${qs}`)),
  publish: (S, body) => S.load(PUBLISH).POST(request(`${ORIGIN}/api/publish`, body)),
  rotate: (S, slug = SLUG) => S.load(ROTATE).POST(request(`${ORIGIN}/api/publish/${slug}/rotate`, {}), { params: Promise.resolve({ slug }) }),
  bySession: (S, sessionId = SESS, qs = '') => S.load(BYSESSION).GET(request(`${ORIGIN}/api/publish/by-session/${sessionId}${qs}`), { params: Promise.resolve({ sessionId }) }),
  manifest: (S, qs) => S.load(MANIFEST).GET(request(`${ORIGIN}/api/narration/manifest${qs}`)),
  render: (S, body) => S.load(RENDER).POST(request(`${ORIGIN}/api/narration/render`, body)),
  script: (S, body) => S.load(SCRIPT).POST(request(`${ORIGIN}/api/narration/script`, body)),
  segment: (S, segmentId, qs = `?slug=${SLUG}`) => S.load(SEGMENT).GET(request(`${ORIGIN}/api/narration/segment/${segmentId}${qs}`), { params: Promise.resolve({ segmentId }) }),
  patch: (S, id, body) => S.load(ID_ROUTE).PATCH(request(`${ORIGIN}/api/sessions/${id}`, body), { params: Promise.resolve({ id }) }),
  owner: (S, ...args) => S.load(HARDENING).requireSessionOwner(...args),
}
const sig = async (res) => (res === null || res === undefined ? 'null' : JSON.stringify([res.status, await res.text(), Object.entries(res.headers).sort()]))
const bindingCalls = (S) => S.ctx.world.calls.filter((c) => c.startsWith('deckBinding.'))
const REASONS = 'missing_binding|binding_mismatch|foreign_binding_only|pointer_server_owned|lookup_failed|enforce_requires_write_flag'
const ROUTES = 'sessions\\.get|sessions\\.patch|api_hardening|publish\\.create|publish\\.rotate|publish\\.by_session|narration\\.(?:manifest|render|script|segment)'
const CLOSED_LINE = new RegExp(`^warn \\[deck-bindings (shadow|enforce)\\] mode=\\1(?: route=(?:${ROUTES}))?(?: slot=(?:blank|strawman|final))?(?: reason=(?:${REASONS}))(?: n=\\d+)?(?: keys=[A-Za-z0-9,()]+)?$`)
/** G: every line this change writes is a closed line, and no line anywhere carries a raw id, user, e-mail, slug or URL. */
function assertCleanLogs(S, label) {
  for (const line of S.ctx.logs) {
    for (const canary of CANARIES) assert.ok(!line.includes(canary), `${label}: a log line carries a raw value (${canary}): ${line}`)
    if (line.includes('deck-bindings')) assert.match(line, CLOSED_LINE, `${label}: a deck-bindings line is not a closed line: ${line}`)
  }
}
const lines = (S, needle = 'deck-bindings') => S.ctx.logs.filter((l) => l.includes(needle))
const one = (S, reason, route, slot, n) => `warn [deck-bindings shadow] mode=shadow route=${route}${slot ? ` slot=${slot}` : ''} reason=${reason}${n === undefined ? '' : ` n=${n}`}`

// ================================================================================================ A. flags and mode
async function suiteModes(ov = {}) {
  const B = fresh(ov).load(BINDINGS)
  for (const v of [undefined, '', 'false', 'FALSE', 'TRUE', 'True', ' true', 'true ', '1', 'yes', 'on', 'enabled', true, 1]) {
    assert.equal(B.isStudioDeckBindingsShadowEnabled({ [SH]: v }), false, `the shadow flag accepts the loose spelling ${JSON.stringify(v)}: only the exact string "true" turns it on`)
    assert.equal(B.isStudioDeckBindingsEnforceEnabled({ [V1]: v }), false, `the enforce flag accepts the loose spelling ${JSON.stringify(v)}: only the exact string "true" turns it on`)
  }
  assert.equal(B.isStudioDeckBindingsShadowEnabled({ [SH]: 'true' }), true)
  assert.equal(B.isStudioDeckBindingsEnforceEnabled({ [V1]: 'true' }), true)
  for (const env of [null, undefined, {}]) { assert.equal(B.isStudioDeckBindingsShadowEnabled(env), false); assert.equal(B.isStudioDeckBindingsEnforceEnabled(env), false) }
  const mode = (env) => fresh(ov).load(BINDINGS).deckBindingsReadMode(env)
  assert.equal(mode({}), 'off'); assert.equal(mode(null), 'off')
  assert.equal(mode({ [SH]: 'true' }), 'shadow')
  assert.equal(mode({ [SH]: 'true', [WR]: 'true' }), 'shadow', 'WRITE alone never enables more than shadow')
  assert.equal(mode({ [V1]: 'true', [WR]: 'true' }), 'enforce')
  assert.equal(mode({ [V1]: 'true', [WR]: 'true', [SH]: 'true' }), 'enforce', 'enforce wins when both are on')
  for (const write of [undefined, 'false', '1', 'TRUE', '', 'yes']) assert.equal(mode({ [V1]: 'true', [WR]: write }), 'shadow', `enforce is honoured without the WRITE flag (WRITE=${JSON.stringify(write)}): it must degrade to shadow`)
  assert.equal(mode({ [V1]: 'true', [SH]: 'true' }), 'shadow')
  for (const v of ['1', 'TRUE', ' true', 'yes', 'false']) assert.equal(mode({ [V1]: v, [WR]: 'true' }), 'off', `a loose enforce spelling (${v}) is off`)
  // the one closed line: enforce without WRITE
  const S = fresh(ov), M = S.load(BINDINGS)
  assert.equal(M.deckBindingsReadMode({ [V1]: 'true' }), 'shadow'); assert.equal(M.deckBindingsReadMode({ [V1]: 'true', [WR]: 'false' }), 'shadow')
  assert.deepEqual(S.ctx.logs, ['warn [deck-bindings shadow] mode=shadow reason=enforce_requires_write_flag'], 'enforce without WRITE logs ONE closed line (reason enforce_requires_write_flag), once per process')
  assertCleanLogs(S, 'mode')
  const quiet = fresh(ov); const Q = quiet.load(BINDINGS)
  for (const env of [{}, { [SH]: 'true' }, { [V1]: 'true', [WR]: 'true' }, { [V1]: 'false' }]) Q.deckBindingsReadMode(env)
  assert.deepEqual(quiet.ctx.logs, [], 'no line unless enforce lacks WRITE')
  // the default reads process.env
  const D = fresh(ov); D.env({ [V1]: 'true', [WR]: 'true' }); assert.equal(D.load(BINDINGS).deckBindingsReadMode(), 'enforce'); D.env({}); assert.equal(D.load(BINDINGS).deckBindingsReadMode(), 'off')
}

// ================================================================================================ B. the helpers
async function suiteResolver(ov = {}) {
  const S = fresh(ov), B = S.load(BINDINGS)
  const resolve = (args) => B.resolveAuthoritativeSlotPresentationId(S.ctx.world.prisma, { sessionId: SESS, userId: U1, slot: 'final', legacyPresentationId: DRIFT, route: 'narration.manifest', ...args })
  const freshWorld = (spec = {}) => S.world({ sessions: [sess(SESS, U1)], bindings: [bind(SESS, U1, 'final', BOUND)], ...spec })
  // off: the legacy value, no read at all
  freshWorld()
  for (const legacy of [DRIFT, null, undefined, '']) assert.equal(await resolve({ legacyPresentationId: legacy, mode: 'off' }), legacy ?? null, 'off returns the legacy value')
  assert.equal(S.ctx.world.calls.length, 0, 'off makes no query at all'); assert.deepEqual(S.ctx.logs, [])
  // shadow: compare, log a closed reason, return the legacy value
  freshWorld()
  assert.equal(await resolve({ legacyPresentationId: BOUND, mode: 'shadow' }), BOUND); assert.deepEqual(S.ctx.logs, [], 'shadow: an agreeing binding logs nothing')
  assert.equal(await resolve({ legacyPresentationId: DRIFT, mode: 'shadow' }), DRIFT, 'shadow answers with the legacy value'); assert.deepEqual(S.ctx.logs, [one(S, 'binding_mismatch', 'narration.manifest', 'final')])
  S.ctx.logs.length = 0; assert.equal(await resolve({ legacyPresentationId: null, mode: 'shadow' }), null); assert.deepEqual(S.ctx.logs, [one(S, 'binding_mismatch', 'narration.manifest', 'final')], 'a binding with no legacy value is a mismatch')
  freshWorld({ bindings: [] }); assert.equal(await resolve({ mode: 'shadow' }), DRIFT); assert.deepEqual(S.ctx.logs, [one(S, 'missing_binding', 'narration.manifest', 'final')])
  S.ctx.logs.length = 0; assert.equal(await resolve({ legacyPresentationId: null, mode: 'shadow' }), null); assert.deepEqual(S.ctx.logs, [], 'no binding and no legacy value agree')
  freshWorld({ sessions: [sess(SESS, U1, { status: 'deleted' })] }); assert.equal(await resolve({ legacyPresentationId: BOUND, mode: 'shadow' }), BOUND); assert.deepEqual(S.ctx.logs, [one(S, 'missing_binding', 'narration.manifest', 'final')], 'shadow: a deleted session has no binding (the owner scoping excludes deleted sessions)')
  freshWorld({ bindings: [bind(SESS, U2, 'final', BOUND)] }); await resolve({ legacyPresentationId: BOUND, mode: 'shadow' }); assert.deepEqual(S.ctx.logs, [one(S, 'missing_binding', 'narration.manifest', 'final')], "shadow: another user's binding row is not this caller's")
  freshWorld(); await B.resolveAuthoritativeSlotPresentationId(S.ctx.world.prisma, { sessionId: SESS, userId: 'not-an-account-id', slot: 'final', legacyPresentationId: DRIFT, route: 'narration.manifest', mode: 'shadow' }); assert.equal(S.ctx.world.calls.length, 0, 'an id that is no account id has no binding and is not looked up')
  // the TRUTH bind: a swallowed failed read logs lookup_failed, is never a match, and the legacy answer stands
  freshWorld(); S.ctx.world.failBindingReads = true
  let answer
  try { answer = await resolve({ mode: 'shadow' }) } catch (error) { assert.fail('a failed shadow read must never fail the request: ' + error.message) }
  assert.equal(answer, DRIFT, 'a failed shadow read answers with the legacy value'); assert.deepEqual(S.ctx.logs, [one(S, 'lookup_failed', 'narration.manifest', 'final')], 'a failed shadow read logs lookup_failed (and nothing that could count as a match)')
  freshWorld(); S.ctx.world.noBindingClient = true; S.ctx.world.prisma.deckBinding = undefined; assert.equal(await resolve({ mode: 'shadow' }), DRIFT); assert.deepEqual(S.ctx.logs, [one(S, 'lookup_failed', 'narration.manifest', 'final')], 'a client with no deckBinding logs lookup_failed')
  assertCleanLogs(S, 'resolver shadow')
  // enforce: the binding or null; never the legacy column
  freshWorld()
  assert.equal(await resolve({ mode: 'enforce' }), BOUND, 'enforce answers with the bound id, not the legacy column')
  const q = S.ctx.world.queries.at(-1)
  assert.equal(q[0], 'deckBinding.findFirst'); assert.deepEqual(plain(q[1]), { sessionId: SESS, userId: U1, slot: 'final', session: { userId: U1, status: { not: 'deleted' } } }, 'the read is scoped to this user and an active session'); assert.deepEqual(q[2], { presentationId: true })
  for (const slot of ['blank', 'strawman', 'final']) { freshWorld({ bindings: [bind(SESS, U1, slot, uuid(300))] }); assert.equal(await resolve({ mode: 'enforce', slot }), uuid(300), `enforce: the ${slot} slot is read`); assert.equal(await resolve({ mode: 'enforce', slot: slot === 'final' ? 'blank' : 'final' }), null, 'enforce: an unbound slot is null (not the legacy column)') }
  freshWorld({ bindings: [] }); assert.equal(await resolve({ mode: 'enforce' }), null, 'enforce with no binding is null, NOT the untrusted legacy column')
  freshWorld({ sessions: [sess(SESS, U1, { status: 'deleted' })] }); assert.equal(await resolve({ mode: 'enforce' }), null, 'enforce: a deleted session has no bound deck (status not deleted)')
  freshWorld({ bindings: [bind(SESS, U2, 'final', BOUND)] }); assert.equal(await resolve({ mode: 'enforce' }), null, "enforce: another user's binding row is no binding")
  freshWorld({ sessions: [sess(SESS, U2)], bindings: [bind(SESS, U1, 'final', BOUND)] }); assert.equal(await resolve({ mode: 'enforce' }), null, "enforce: another user's session is not this caller's")
  freshWorld({ bindings: [bind(SESS, U1, 'final', '../bad')] }); assert.equal(await resolve({ mode: 'enforce' }), null, 'enforce: a malformed stored id is no binding')
  freshWorld(); assert.equal(await resolve({ mode: 'enforce', userId: 'not-an-account-id' }), null); assert.equal(S.ctx.world.calls.length, 0)
  freshWorld(); S.ctx.world.failBindingReads = true
  await assert.rejects(resolve({ mode: 'enforce' }), (error) => error.message === 'deck_binding_lookup_failed', 'enforce: a failed read is a failure (fail closed), not a pass and not the legacy value; the error is ONE fixed message (the database\'s own error can quote the query)')
  assert.deepEqual(S.ctx.logs, ['warn [deck-bindings enforce] mode=enforce route=narration.manifest slot=final reason=lookup_failed'], 'enforce: a failed read logs one closed line'); assertCleanLogs(S, 'resolver enforce failed')
  // the mode comes from the env when it is not given
  freshWorld(); S.env({}); assert.equal(await resolve({}), DRIFT); assert.equal(S.ctx.world.calls.length, 0); S.env(E.enforce); assert.equal(await resolve({}), BOUND); S.env(E.shadow); assert.equal(await resolve({}), DRIFT)
  // the batch: ONE query, owner scoped, no N+1
  S.env({}); S.world({ sessions: [sess('s-a', U1), sess('s-b', U1), sess('s-c', U1), sess('s-del', U1, { status: 'deleted' }), sess('s-x', U2)],
    bindings: [bind('s-a', U1, 'final', uuid(1)), bind('s-a', U1, 'blank', uuid(2)), bind('s-b', U1, 'strawman', uuid(3)), bind('s-del', U1, 'final', uuid(4)), bind('s-x', U2, 'final', uuid(5)), bind('s-c', U1, 'final', 'not-a-uuid')] })
  const map = await B.resolveDeckBindingsBatch(S.ctx.world.prisma, U1, ['s-a', 's-b', 's-c', 's-del', 's-x', '', 's-a'])
  assert.equal(S.ctx.world.calls.filter((c) => c === 'deckBinding.findMany').length, 1, 'ONE batch query for all the sessions (no N+1)'); assert.equal(S.ctx.world.calls.length, 1)
  assert.deepEqual(plain([...map].sort()), [['s-a', { final: uuid(1), blank: uuid(2) }], ['s-b', { strawman: uuid(3) }]], 'the map holds this user\'s active sessions with a well-formed binding and nothing else')
  assert.deepEqual(plain(S.ctx.world.queries.at(-1)[1]), { userId: U1, sessionId: { in: ['s-a', 's-b', 's-c', 's-del', 's-x'] }, session: { userId: U1, status: { not: 'deleted' } } }, 'the batch query is scoped to the user, the ids (deduplicated) and an active session')
  S.ctx.world.calls.length = 0; assert.equal((await B.resolveDeckBindingsBatch(S.ctx.world.prisma, U1, [])).size, 0); assert.equal((await B.resolveDeckBindingsBatch(S.ctx.world.prisma, 'nope', ['s-a'])).size, 0); assert.equal(S.ctx.world.calls.length, 0, 'no ids or no account id: no query')
  // the reverse lookup of the owner path
  S.world({ sessions: [sess(SESS, U1), sess(SESS_DEL, U1, { status: 'deleted' }), sess(SESS_X, U2)], bindings: [bind(SESS, U1, 'final', BOUND), bind(SESS, U1, 'blank', BLANK_B), bind(SESS_DEL, U1, 'final', uuid(42)), bind(SESS_X, U2, 'final', OTHER_DECK)] })
  const own = (userId, id) => B.findOwnedSessionByBoundFinalPresentation(S.ctx.world.prisma, userId, id)
  assert.equal(await own(U1, BOUND), SESS); assert.equal(await own(U1, BLANK_B), null, 'only the final slot'); assert.equal(await own(U1, OTHER_DECK), null, "another user's deck"); assert.equal(await own(U2, BOUND), null)
  assert.equal(await own(U1, uuid(42)), null, 'a deleted session is not found'); S.ctx.world.calls.length = 0; assert.equal(await own(U1, '../bad'), null); assert.equal(await own('nope', BOUND), null); assert.equal(S.ctx.world.calls.length, 0, 'a malformed id is not looked up')
  // the foreign owner lookup: an existence query, never a list
  const foreign = (userId, id) => B.hasForeignDeckBindingOwner(S.ctx.world.prisma, userId, id)
  S.ctx.world.calls.length = 0; S.ctx.world.queries.length = 0
  assert.equal(await foreign(U1, OTHER_DECK), true); assert.equal(await foreign(U1, BOUND), false, 'a deck only this user holds is not foreign'); assert.equal(await foreign(U2, BOUND), true); assert.equal(await foreign(U1, uuid(31)), false)
  assert.deepEqual([...new Set(S.ctx.world.calls)], ['deckBinding.findFirst'], 'an existence query (findFirst), never a list'); assert.deepEqual(S.ctx.world.queries.at(-1).slice(1), [{ presentationId: uuid(31), userId: { not: U1 } }, { sessionId: true }])
  S.ctx.world.calls.length = 0; assert.equal(await foreign(U1, 'not-a-deck-id'), false); assert.equal(S.ctx.world.calls.length, 0, 'an id that is no canonical deck id is in no binding')
}

async function suiteLogLine(ov = {}) {
  const B = fresh(ov).load(BINDINGS), line = (entry) => B.deckBindingLogLine(entry)
  const base = { route: 'sessions.get', slot: 'final', reason: 'binding_mismatch' }
  assert.equal(line({ ...base, n: 3 }), '[deck-bindings shadow] mode=shadow route=sessions.get slot=final reason=binding_mismatch n=3', 'a plain integer count is written after the reason')
  assert.equal(line(base), '[deck-bindings shadow] mode=shadow route=sessions.get slot=final reason=binding_mismatch', 'no n, no n=')
  for (const n of [0, 1, 7, 40, 100000, Number.MAX_SAFE_INTEGER]) assert.ok(line({ ...base, n }).endsWith(` reason=binding_mismatch n=${n}`), `n=${n} is a plain non-negative integer and is written`)
  for (const n of [-1, 1.5, NaN, Infinity, -Infinity, '3', '3 user=x', ' 3', '', null, undefined, true, false, {}, [], [3], 1e21, 2 ** 53, 3n, () => 3, 'n=5']) assert.equal(line({ ...base, n }), line(base), `a non-integer n (${typeof n === 'bigint' ? n + 'n' : JSON.stringify(n) ?? String(n)}) is dropped, never echoed`)
  assert.equal(line({ ...base, n: 2, keys: 'finalPresentationId,blankPresentationUrl' }), '[deck-bindings shadow] mode=shadow route=sessions.get slot=final reason=binding_mismatch n=2 keys=finalPresentationId,blankPresentationUrl', 'n comes before keys')
  for (const keys of ['a b', 'a=1', 'a;b', '', 'x'.repeat(401)]) assert.equal(line({ ...base, keys }), line(base), `a key label outside the closed charset is dropped (${keys.slice(0, 10)})`)
  assert.equal(line({ route: 'nope', slot: 'nope', reason: 'nope', n: 1 }), '[deck-bindings shadow] mode=shadow reason=lookup_failed n=1', 'an unknown route, slot or reason is never echoed')
  assert.equal(line({ mode: 'enforce', route: 'sessions.get', reason: 'lookup_failed' }), '[deck-bindings enforce] mode=enforce route=sessions.get reason=lookup_failed')
}

// ================================================================================================ C. PATCH
const POINTER_BODIES = [['blankPresentationId', uuid(11)], ['strawmanPresentationId', uuid(12)], ['finalPresentationId', uuid(13)], ['blankPresentationUrl', `${LAYOUT}/p/${uuid(11)}`], ['strawmanPreviewUrl', `${LAYOUT}/p/${uuid(12)}`], ['finalPresentationUrl', `${LAYOUT}/p/${uuid(13)}`]]
const UNIFORM = JSON.stringify([400, '{"error":"Invalid request"}', [['content-type', 'application/json']]])
const SCALAR_BODIES = [{ title: 'New title' }, { status: 'archived' }, { isFavorite: true }, { currentStage: 2, slideCount: 4, lastMessageAt: new Date(NOW - 5000).toISOString() }, { title: 'T', isFavorite: false, status: 'active' }, { stateCache: { activeVersion: 'final' } }]
const patchWorld = (S, extra = {}) => S.world({ sessions: [sess(SESS, U1, { finalPresentationId: uuid(5), ...extra }), sess(SESS_X, U2, { finalPresentationId: OTHER_DECK })], bindings: [bind(SESS_X, U2, 'final', OTHER_DECK)] })
const patchEnv = (stepA, bindings, extra = {}) => ({ ...STEP_A[stepA], ...E[bindings], ...extra })
async function suiteGuard(ov = {}) {
  const S = fresh(ov), guard = S.load(GUARD)
  // both off: nothing is read, not the body and not the database
  const trap = new Proxy({}, { get() { throw new Error('the body was read') }, ownKeys() { throw new Error('the body was read') }, getPrototypeOf() { throw new Error('the body was read') }, has() { throw new Error('the body was read') } })
  const deadDb = new Proxy({}, { get() { throw new Error('the database was read') } })
  for (const args of [{}, { mode: 'off', bindingsMode: 'off' }]) {
    assert.equal(await guard.guardSessionPatch({ ...args, prisma: deadDb, userId: U1, sessionId: SESS, existing: {}, body: trap }).catch((error) => 'threw: ' + error.message), null, 'both flags off: the guard returns null before it reads the body or the database')
  }
  for (const env of OFF_ENVS) { S.env(env); assert.equal(await guard.guardSessionPatch({ prisma: deadDb, userId: U1, sessionId: SESS, existing: {}, body: trap }).catch((error) => 'threw: ' + error.message), null, `off spellings ${JSON.stringify(env)}: nothing is read (not the body, not the database)`) }
  // an absent bindingsMode argument reads the live env (an explicit one wins over it)
  const direct = (extra) => guard.guardSessionPatch({ mode: 'off', prisma: S.ctx.world.prisma, userId: U1, sessionId: SESS, existing: {}, body: { finalPresentationId: uuid(13) }, ...extra })
  S.env(E.off); patchWorld(S); assert.equal(await sig(await direct({})), 'null', 'absent bindingsMode, flags off: nothing refused')
  S.env(E.enforce); patchWorld(S); assert.equal(await sig(await direct({})), UNIFORM, 'absent bindingsMode reads the env: enforce refuses the pointer key')
  assert.equal(await sig(await direct({ bindingsMode: 'off' })), 'null', 'an explicit bindingsMode wins over the env')
  S.env(E.shadow); patchWorld(S); assert.equal(await sig(await direct({})), 'null', 'absent bindingsMode reads the env: shadow does not refuse'); assert.deepEqual(lines(S), ['warn [deck-bindings shadow] mode=shadow route=sessions.patch reason=pointer_server_owned keys=finalPresentationId'], 'absent bindingsMode reads the env: shadow notes the pointer key')
  // enforce: the six pointer keys are refused, singly and mixed, for every Step A mode; zero write and zero extra read
  for (const stepA of ['off', 'shadow', 'enforce']) {
    for (const [key, value] of [...POINTER_BODIES, ['finalPresentationId', null], ['blankPresentationUrl', null]]) {
      for (const body of [{ [key]: value }, { title: 'x', [key]: value, isFavorite: true }]) {
        S.env(patchEnv(stepA, 'enforce')); const w = patchWorld(S)
        const res = await R.patch(S, SESS, body)
        assert.equal(await sig(res), UNIFORM, `${stepA}/enforce: ${key} is refused with the uniform 400`)
        assert.deepEqual(w.writes, [], `${stepA}/enforce: ${key}: nothing is written`); assert.deepEqual(w.calls, ['user.findUnique', 'chatSession.findUnique'], `${stepA}/enforce: ${key}: no read beyond the route's own (no write, no deckBinding)`)
        const refusal = lines(S, 'refused'); assert.equal(refusal.length, 1, 'one refusal line'); assert.match(refusal[0], new RegExp(`^warn \\[sessions PATCH enforce\\] refused reason=pointer_server_owned keys=[A-Za-z,]*${key}[A-Za-z,]*$`), 'the refusal log names the closed reason and the key names only')
        assertCleanLogs(S, `${stepA}/enforce ${key}`)
      }
    }
    // a body with several pointer keys at once
    S.env(patchEnv(stepA, 'enforce')); const w2 = patchWorld(S)
    assert.equal(await sig(await R.patch(S, SESS, Object.fromEntries(POINTER_BODIES))), UNIFORM); assert.deepEqual(w2.writes, [])
  }
  // enforce, Step A off or shadow: every other key goes on exactly as it does today (compared with the base commit, flags off)
  for (const stepA of ['off', 'shadow']) {
    for (const body of [...SCALAR_BODIES, { userId: 'someone-else' }, { geminiStoreName: 'store' }, { somethingElse: 1 }, { title: 'x', userId: 'y' }, { status: 'deleted' }, { currentStage: 99 }]) {
      const B0 = baseStack(); B0.env(STEP_A[stepA]); patchWorld(B0); const was = await sig(await R.patch(B0, SESS, body)), wasWrites = JSON.stringify(B0.ctx.world.writes), wasLogs = JSON.stringify(B0.ctx.logs)
      S.env(patchEnv(stepA, 'enforce')); const w = patchWorld(S); const now = await sig(await R.patch(S, SESS, body))
      if (SCALAR_BODIES.includes(body)) { assert.equal(JSON.parse(now)[0], 200, `${stepA}/enforce: a valid scalar body (${Object.keys(body)}) still succeeds`); assert.equal(w.writes.length, 1, `${stepA}/enforce: and is written once`) }
      assert.equal(now, was, `${stepA}/enforce: ${JSON.stringify(Object.keys(body))} answers exactly as the base does (the narrow refusal never newly refuses another key)`); assert.equal(JSON.stringify(w.writes), wasWrites, 'and writes exactly what the base writes'); assert.equal(JSON.stringify(S.ctx.logs), wasLogs, 'and logs exactly what the base logs')
    }
  }
  // enforce + Step A enforce: the full allowlist, pointers refused first; scalar keys written from the validated data
  for (const body of SCALAR_BODIES) {
    S.env(patchEnv('enforce', 'enforce')); const w = patchWorld(S); const now = await sig(await R.patch(S, SESS, body)), nowWrites = JSON.stringify(w.writes)
    S.env(patchEnv('enforce', 'off')); const w0 = patchWorld(S); assert.equal(await sig(await R.patch(S, SESS, body)), now, 'Step A enforce: the same answer with the bindings on or off'); assert.equal(JSON.stringify(w0.writes), nowWrites); assert.equal(w.writes.length, 1)
  }
  S.env(patchEnv('enforce', 'enforce')); patchWorld(S)
  assert.equal(await sig(await R.patch(S, SESS, { userId: 'x', finalPresentationId: uuid(5) })), UNIFORM); assert.match(lines(S, 'refused')[0], /reason=key_not_allowed keys=userId$/, 'a body with an unlisted key keeps its Step A reason')
  assert.equal(await sig(await R.patch(S, SESS, { status: 'deleted' })), UNIFORM); assert.match(lines(S, 'refused')[1], /reason=value_invalid/)
  // shadow: only noted, the write follows
  for (const stepA of ['off', 'enforce']) {
    S.env(patchEnv(stepA, 'shadow')); const w = patchWorld(S); const res = await R.patch(S, SESS, { title: 'x', finalPresentationId: uuid(13), finalPresentationUrl: `${LAYOUT}/p/${uuid(13)}` })
    assert.equal(res.status, 200, `${stepA}/shadow: the pointer write still happens (shadow never refuses)`); assert.equal(w.writes.length, 1); assert.equal(w.writes[0][2].finalPresentationId, uuid(13))
    assert.deepEqual(lines(S), ['warn [deck-bindings shadow] mode=shadow route=sessions.patch reason=pointer_server_owned keys=finalPresentationId,finalPresentationUrl'].concat(stepA === 'enforce' ? [] : []), `${stepA}/shadow: one closed line with key names only`)
    assertCleanLogs(S, `${stepA}/shadow`)
    S.env(patchEnv(stepA, 'shadow')); patchWorld(S); await R.patch(S, SESS, { title: 'plain' }); assert.deepEqual(lines(S), [], 'shadow: a body with no pointer key logs nothing')
  }
  // shadow, Step A on: a deck another user's BINDING holds (no ChatSession column does) is only noted (foreign_binding_only); a failed read logs lookup_failed; the write is never changed
  for (const stepA of ['shadow', 'enforce']) {
    S.env(patchEnv(stepA, 'shadow')); let w = patchWorld(S, { finalPresentationId: null }); w.bindings.push(bind('sess-y', U2, 'final', uuid(13))); w.sessions.get(SESS_X).finalPresentationId = null
    let res = await R.patch(S, SESS, { finalPresentationId: uuid(13) }); assert.equal(res.status, 200, `${stepA}: shadow never refuses`)
    assert.ok(lines(S).includes(one(S, 'foreign_binding_only', 'sessions.patch')), `${stepA}/shadow: a foreign binding is noted as foreign_binding_only`)
    assertCleanLogs(S, `${stepA}/foreign`)
    S.env(patchEnv(stepA, 'shadow')); w = patchWorld(S, { finalPresentationId: null }); w.failBindingReads = true
    res = await R.patch(S, SESS, { finalPresentationId: uuid(13) }); assert.equal(res.status, 200, `${stepA}: a failed shadow read never fails the request`); assert.ok(lines(S).includes(one(S, 'lookup_failed', 'sessions.patch')), `${stepA}/shadow: a failed read logs lookup_failed`); assert.equal(w.writes.length, stepA === 'enforce' ? 1 : 1)
    assertCleanLogs(S, `${stepA}/failed`)
    S.env(patchEnv(stepA, 'shadow')); w = patchWorld(S); w.sessions.get(SESS_X).finalPresentationId = uuid(13); await R.patch(S, SESS, { finalPresentationId: uuid(13) })
    assert.ok(!lines(S).some((l) => l.includes('foreign_binding_only')), `${stepA}: a deck the ChatSession columns already name is the legacy refusal's, not "foreign_binding_only"`)
  }
  // enforce never reaches the foreign-owner loop
  S.env(patchEnv('enforce', 'enforce')); const w3 = patchWorld(S); await R.patch(S, SESS, { finalPresentationId: OTHER_DECK }); assert.equal(w3.calls.filter((c) => c.startsWith('deckBinding.')).length, 0, 'enforce: the pointer is refused before any deckBinding read')
}

// ================================================================================================ D. the owner check
async function suiteHardening(ov = {}) {
  const S = fresh(ov)
  const world = (extra = {}) => S.world({ sessions: [sess(SESS, U1), sess(SESS2, U1, { finalPresentationId: BOUND }), sess(SESS_X, U2), sess(SESS_DEL, U1, { status: 'deleted' })], bindings: [bind(SESS_X, U2, 'final', OTHER_DECK), bind(SESS, U1, 'final', BOUND)], ...extra })
  const ask = async (...args) => sig(await R.owner(S, ...args))
  const OK = 'null', FORBIDDEN = JSON.stringify([403, '{"error":"Forbidden"}', [['content-type', 'application/json']]]), E503 = JSON.stringify([503, '{"error":"Could not verify session ownership"}', [['content-type', 'application/json']]])
  // hardening off: nothing is read whatever the binding flags say
  for (const env of [E.off, E.shadow, E.enforce]) { S.env(env); const w = world(); assert.equal(await ask(U1, SESS, OTHER_DECK), OK); assert.equal(w.calls.length, 0, 'hardening off: no read at all') }
  // hardening on, binding flags off (and every loose spelling): the legacy rule only, no binding read
  for (const env of OFF_ENVS) { S.env({ ...HARD, ...env }); const w = world(); assert.equal(await ask(U1, SESS, OTHER_DECK), OK, 'a deck only a binding names is not looked at while the flags are off'); assert.equal(bindingCallsOf(w), 0); assert.deepEqual(S.ctx.logs, []) }
  // shadow: the legacy verdict decides; a foreign binding the columns missed is only noted
  S.env({ ...HARD, ...E.shadow }); let w = world()
  assert.equal(await ask(U1, SESS, OTHER_DECK), OK, 'shadow does not deny'); assert.deepEqual(lines(S), [one(S, 'foreign_binding_only', 'api_hardening')], 'shadow: a foreign binding the ChatSession columns missed is logged as foreign_binding_only'); assertCleanLogs(S, 'hardening shadow')
  world(); S.ctx.world.sessions.get(SESS_X).finalPresentationId = OTHER_DECK; assert.equal(await ask(U1, SESS, OTHER_DECK), FORBIDDEN, 'shadow: the legacy lookup still denies'); assert.deepEqual(lines(S), [], 'no foreign_binding_only when the legacy lookup already found the owner')
  world(); assert.equal(await ask(U1, SESS, BOUND), OK); assert.equal(await ask(U1, SESS, uuid(31)), OK); assert.deepEqual(lines(S), [], 'no foreign owner, no line')
  w = world(); w.failBindingReads = true; assert.equal(await ask(U1, SESS, OTHER_DECK), OK, 'shadow: a failed binding read never changes the verdict'); assert.deepEqual(lines(S), [one(S, 'lookup_failed', 'api_hardening')]); assertCleanLogs(S, 'hardening shadow failed')
  w = world(); w.calls.length = 0; assert.equal(await ask(U1, SESS), OK); assert.equal(bindingCallsOf(w), 0, 'no presentation id: no binding read (the handoff shape)')
  // enforce: either lookup denies; a failed read is the 503
  S.env({ ...HARD, ...E.enforce }); w = world()
  assert.equal(await ask(U1, SESS, OTHER_DECK), FORBIDDEN, "enforce: another user's BINDING denies even though every ChatSession column is null"); assert.equal(await ask(U1, SESS, BOUND), OK, "enforce: the caller's own binding does not deny")
  assert.equal(await ask(U1, SESS, uuid(31)), OK); assert.equal(await ask(U1, SESS), OK); assert.equal(await ask(U1, SESS, '  '), OK)
  world(); S.ctx.world.sessions.get(SESS_X).finalPresentationId = uuid(61); assert.equal(await ask(U1, SESS, uuid(61)), FORBIDDEN, 'enforce: the legacy lookup still denies (EITHER lookup denies)')
  world(); assert.equal(await ask(U1, SESS_X, BOUND), FORBIDDEN, "enforce: another user's session is still a 403"); assert.equal(await ask(U1, SESS_DEL, BOUND), JSON.stringify([404, '{"error":"Session not found"}', [['content-type', 'application/json']]]), 'a deleted session is still a 404'); assert.equal(await ask(U1, '', BOUND), JSON.stringify([400, '{"error":"session_id is required"}', [['content-type', 'application/json']]]))
  assert.equal(await sig(await R.owner(S, null, SESS, BOUND)), JSON.stringify([401, '{"error":"Unauthorized"}', [['content-type', 'application/json']]]))
  w = world(); w.failBindingReads = true; assert.equal(await ask(U1, SESS, OTHER_DECK), E503, 'enforce: a failed binding read is the same 503 a failed legacy read answers'); assertCleanLogs(S, 'hardening enforce failed')
  assert.ok(S.ctx.logs.some((l) => l === 'warn [deck-bindings enforce] mode=enforce route=api_hardening reason=lookup_failed'), 'and it is logged as one closed line')
  w = world(); w.failLegacy = true; assert.equal(await ask(U1, SESS, OTHER_DECK), E503, 'a failed legacy read is the 503 as before')
  // the placeholder owner the verdict is fed for a foreign binding can never equal the caller's own id; it is never logged or returned
  for (const callerId of ['deck-binding-foreign-owner', 'deck-binding-foreign-owner#']) {
    S.env({ ...HARD, ...E.enforce }); S.world({ sessions: [sess(SESS_S, callerId), sess(SESS_X, U2)], bindings: [bind(SESS_X, U2, 'final', OTHER_DECK), bind(SESS_S, callerId, 'final', BOUND)] })
    assert.equal(await ask(callerId, SESS_S, OTHER_DECK), FORBIDDEN, `a caller whose id equals a placeholder owner (${callerId}) is still denied on a foreign binding`)
    assert.equal(await ask(callerId, SESS_S, BOUND), OK, "and its own binding still does not deny"); assert.equal(await ask(callerId, SESS_S, uuid(31)), OK)
    assert.ok(!S.ctx.logs.some((l) => l.includes('deck-binding-foreign-owner')), 'the placeholder is never logged')
  }
  // the four other callers reach the same function with these argument shapes (static)
  const callers = { 'app/api/director/sessions/[sourceSessionId]/handoff/route.ts': 'requireSessionOwner(sessionUser?.id, sourceSessionId)', 'app/api/slides/compose/route.ts': 'requireSessionOwner(sessionUser?.id, body.session_id, body.presentation_id)',
    'app/api/slides/refine/route.ts': 'requireSessionOwner(sessionUser?.id, body.session_id, body.presentation_id)', 'app/api/slides/jobs/[jobId]/route.ts': 'requireSessionOwner(sessionUser?.id, sessionId, presentationId)' }
  for (const [rel, call] of Object.entries(callers)) { const text = read(rel); assert.ok(text.includes(call) && text.includes("from '@/lib/api-hardening'"), `${rel} calls the shared owner check as expected`) }
  const all = execFileSync('grep', ['-rl', 'requireSessionOwner', 'app', 'lib', 'components', 'hooks'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean).sort()
  assert.deepEqual(all, [...Object.keys(callers), HARDENING].sort(), 'exactly the four other callers use the owner check')
}
const bindingCallsOf = (w) => w.calls.filter((c) => c.startsWith('deckBinding.')).length

// ================================================================================================ E. the consumers
const CALLS_FOR_PUBLISH = { sessionId: SESS }
async function suiteList(ov = {}) {
  const S = fresh(ov)
  const world = () => S.world({ sessions: [
    sess('s-a', U1, { blankPresentationId: LEGACY_BLANK, blankPresentationUrl: `${LAYOUT}/p/${LEGACY_BLANK}`, strawmanPreviewUrl: `${LAYOUT}/p/${LEGACY_STRAW}`, finalPresentationUrl: `${LAYOUT}/p/${DRIFT}?x=1#/0` }),
    sess('s-b', U1, { finalPresentationUrl: 'https://stale.example/p/' + DRIFT, blankPresentationId: DRIFT, blankPresentationUrl: `${LAYOUT}/p/${DRIFT}` }), sess('s-c', U1, { finalPresentationUrl: `${LAYOUT}/p/${BOUND}` }), sess('s-d', U1, { finalPresentationUrl: `${LAYOUT}/p/${DRIFT}`, blankPresentationId: DRIFT }), sess('s-e', U1, { finalPresentationUrl: `${LAYOUT}/p/${DRIFT}`, blankPresentationId: DRIFT }), sess('s-del', U1, { status: 'deleted' }), sess('s-x', U2, { finalPresentationUrl: `${LAYOUT}/p/${OTHER_DECK}` })],
    bindings: [bind('s-a', U1, 'final', BOUND), bind('s-a', U1, 'blank', BLANK_B), bind('s-c', U1, 'final', BOUND), bind('s-x', U2, 'final', OTHER_DECK), bind('s-b', U2, 'final', OTHER_DECK)] })
  const listed = async (qs = '') => { const res = await R.list(S, qs); return { status: res.status, body: await res.json(), text: await res.text() } }
  S.env(withLayout({})); world(); const legacy = await listed()
  assert.equal(legacy.status, 200); assert.equal(bindingCallsOf(S.ctx.world), 0, 'off: no binding read')
  assert.equal(JSON.stringify(legacy.body.sessions.map((s) => s.id)), '["s-a","s-b","s-c","s-d","s-e"]')
  // shadow: the same answer, ONE batch read, closed lines only
  S.env(withLayout(E.shadow)); world(); const sh = await listed()
  assert.equal(sh.text, legacy.text, 'shadow answers byte for byte as off'); assert.equal(S.ctx.world.calls.filter((c) => c === 'deckBinding.findMany').length, 1, 'shadow: one batch read for the whole page'); assert.equal(bindingCallsOf(S.ctx.world), 1)
  // ONE closed line per request per (slot, reason), with the count n: never a line per session
  assert.deepEqual(lines(S), [one(S, 'missing_binding', 'sessions.get', 'blank', 3), one(S, 'binding_mismatch', 'sessions.get', 'blank', 1), one(S, 'missing_binding', 'sessions.get', 'strawman', 1), one(S, 'missing_binding', 'sessions.get', 'final', 3), one(S, 'binding_mismatch', 'sessions.get', 'final', 1)],
    'shadow: one closed line per (slot, reason) with its count (a row that agrees logs nothing about itself)')
  assert.ok(!S.ctx.logs.some((l) => /s-[a-e]|Deck /.test(l)), 'no session id or title in a line'); assertCleanLogs(S, 'list shadow')
  const many = Array.from({ length: 40 }, (_, i) => sess(`s-m${i}`, U1, { blankPresentationId: DRIFT, finalPresentationUrl: `${LAYOUT}/p/${DRIFT}` }))
  S.env(withLayout(E.shadow)); S.world({ sessions: many, bindings: [] }); await listed('?limit=100')
  assert.deepEqual(lines(S), [one(S, 'missing_binding', 'sessions.get', 'blank', 40), one(S, 'missing_binding', 'sessions.get', 'final', 40)], 'a page of 40 differing rows is still ONE line per (slot, reason) (never 3N lines)')
  S.env(withLayout(E.shadow)); world(); S.ctx.world.failBindingReads = true; const shf = await listed(); assert.equal(shf.text, legacy.text, 'a failed shadow read changes nothing in the answer'); assert.deepEqual(lines(S), [one(S, 'lookup_failed', 'sessions.get')]); assertCleanLogs(S, 'list shadow failed')
  // enforce: the pointer fields come from the bindings and nothing else
  S.env(withLayout(E.enforce)); world(); const en = await listed(); const byId = Object.fromEntries(en.body.sessions.map((s) => [s.id, s]))
  assert.equal(S.ctx.world.calls.filter((c) => c === 'deckBinding.findMany').length, 1, 'enforce: ONE batch read for the page'); assert.equal(S.ctx.world.calls.filter((c) => c === 'chatSession.findFirst').length, 0)
  assert.equal(byId['s-a'].finalPresentationUrl, `${LAYOUT}/p/${BOUND}`, 'the final URL is derived from the binding'); assert.equal(byId['s-a'].blankPresentationId, BLANK_B); assert.equal(byId['s-a'].blankPresentationUrl, `${LAYOUT}/p/${BLANK_B}`); assert.equal(byId['s-a'].strawmanPreviewUrl, null, 'an unbound slot is null (the stale legacy URL is not sent)')
  assert.deepEqual([byId['s-b'].blankPresentationId, byId['s-b'].blankPresentationUrl, byId['s-b'].strawmanPreviewUrl, byId['s-b'].finalPresentationUrl], [null, null, null, null], "an unbound session, or one bound only by another user's row, sends no stale pointer"); assert.equal(byId['s-c'].finalPresentationUrl, `${LAYOUT}/p/${BOUND}`)
  assert.ok(!en.text.includes(DRIFT) && !en.text.includes(LEGACY_BLANK) && !en.text.includes(LEGACY_STRAW) && !en.text.includes(OTHER_DECK) && !en.text.includes('stale.example'), 'no stale or foreign pointer appears anywhere in the answer')
  assert.deepEqual(Object.keys(byId['s-a']), Object.keys(legacy.body.sessions[0]), 'the row keeps its shape and key order'); assert.equal(byId['s-a'].title, 'Deck s-a'); assert.deepEqual(en.body.pagination, legacy.body.pagination)
  S.env({ ...E.enforce }); world(); const noOrigin = await listed(); assert.equal(noOrigin.body.sessions[0].finalPresentationUrl, null, 'no configured Layout origin: no URL can be derived (fail closed)')
  S.env(withLayout(E.enforce)); world(); S.ctx.world.failBindingReads = true; const bad = await listed(); assert.equal(bad.status, 500, 'enforce: a failed read is the route\'s own 500 (fail closed)'); assert.ok(!bad.text.includes(DRIFT) && !bad.text.includes(BOUND), 'and no pointer leaks'); assert.ok(lines(S).includes('warn [deck-bindings enforce] mode=enforce route=sessions.get reason=lookup_failed'), 'enforce: one closed line'); assertCleanLogs(S, 'list enforce failed')
  S.env(withLayout(E.enforceNoWrite)); world(); const nw = await listed(); assert.equal(nw.text, legacy.text, 'enforce without WRITE is shadow: the legacy answer'); assert.equal(S.ctx.world.calls.filter((c) => c === 'deckBinding.findMany').length, 1)
}

async function suiteRoutes(ov = {}) {
  const S = fresh(ov)
  const mode = (name) => S.env(withLayout(E[name]))
  const jsonOf = async (res) => ({ status: res.status, body: await res.json() })
  // ---- publish: first publish, republish, no final deck
  for (const name of ['off', 'shadow', 'enforce']) {
    for (const [label, mutate] of [['republish', (s) => s], ['first publish', (s) => { s.decks = [] }]]) {
      mode(name); const spec = driftWorld(); mutate(spec); S.world(spec)
      const res = await jsonOf(await R.publish(S, CALLS_FOR_PUBLISH)); const want = name === 'enforce' ? BOUND : DRIFT
      assert.equal(res.status, 200, `${name}/${label}: published`); assert.equal(res.body.deck.sourcePresentationId, want, `${name}/${label}: the published source deck is ${name === 'enforce' ? 'the bound final id' : 'the legacy column'}`)
      assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'snapshot').map(([, id]) => id), [want], `${name}/${label}: the snapshot is taken of that deck`)
      assert.equal(bindingCallsOf(S.ctx.world), name === 'off' ? 0 : 1, `${name}: binding reads`); assertCleanLogs(S, `publish ${name}`)
    }
  }
  mode('enforce'); S.world(driftWorld({ unbound: true })); let r = await jsonOf(await R.publish(S, CALLS_FOR_PUBLISH)); assert.equal(r.status, 409, 'enforce: an unbound session has no final deck to publish (fail closed, never the column)'); assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'snapshot'), [])
  mode('shadow'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await R.publish(S, CALLS_FOR_PUBLISH)); assert.equal(r.status, 200, 'shadow: unbound still publishes the legacy deck'); assert.deepEqual(lines(S), [one(S, 'missing_binding', 'publish.create', 'final')])
  mode('shadow'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; r = await jsonOf(await R.publish(S, CALLS_FOR_PUBLISH)); assert.equal(r.status, 200, 'shadow: a failed binding read never fails the request (publish)'); assert.equal(r.body.deck.sourcePresentationId, DRIFT, 'shadow: the legacy deck is published'); assert.deepEqual(lines(S), [one(S, 'lookup_failed', 'publish.create', 'final')], 'shadow: a failed read logs lookup_failed (publish)')
  mode('enforce'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; r = await jsonOf(await R.publish(S, CALLS_FOR_PUBLISH)); assert.equal(r.status, 500, 'enforce: a failed binding read does not publish anything'); assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'snapshot'), []); assertCleanLogs(S, 'publish enforce failed'); assert.ok(S.ctx.logs.some((l) => l.includes('deck_binding_lookup_failed')), 'the route logs the fixed error only')
  mode('enforce'); S.world({ ...driftWorld(), sessions: [sess(SESS, U1, { finalPresentationId: DRIFT, status: 'deleted' })] }); r = await jsonOf(await R.publish(S, CALLS_FOR_PUBLISH)); assert.equal(r.status, 409, 'enforce: a deleted session has no bound deck')
  mode('enforce'); S.world(driftWorld()); r = await jsonOf(await R.publish(S, { sessionId: SESS_X })); assert.equal(r.status, 403, "another user's session is still a 403")
  // ---- rotate: bound ?? the recorded source, never the column
  for (const [name, want] of [['off', DRIFT], ['shadow', DRIFT], ['enforce', BOUND]]) {
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.rotate(S)); assert.equal(r.status, 200, `${name}: rotate answers`); assert.equal(r.body.deck.sourcePresentationId, want, `${name}: rotate re-snapshots ${want === BOUND ? 'the bound deck' : 'the column deck'}`)
    assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'snapshot').map(([, id]) => id), [want]); assertCleanLogs(S, `rotate ${name}`)
  }
  mode('enforce'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await R.rotate(S)); assert.equal(r.body.deck.sourcePresentationId, SOURCE, 'enforce, unbound: rotate uses the id the deck recorded (server-written), never the untrusted column')
  mode('shadow'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await R.rotate(S)); assert.equal(r.body.deck.sourcePresentationId, DRIFT, 'shadow, unbound: the legacy answer'); assert.deepEqual(lines(S), [one(S, 'missing_binding', 'publish.rotate', 'final')])
  mode('enforce'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; r = await jsonOf(await R.rotate(S)); assert.equal(r.status, 500, 'enforce: a failed binding read does not rotate'); assertCleanLogs(S, 'rotate enforce failed')
  // ---- by-session
  for (const [name, want] of [['off', DRIFT], ['shadow', DRIFT], ['enforce', BOUND]]) {
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.bySession(S, SESS, '?checkStale=1')); assert.equal(r.status, 200, `${name}: by-session answers`); assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'meta').map(([, id]) => id), [want], `${name}: staleness is read for ${want === BOUND ? 'the bound deck' : 'the column deck'}`); assertCleanLogs(S, `by-session ${name}`)
  }
  mode('enforce'); S.world(driftWorld({ unbound: true })); await R.bySession(S, SESS, '?checkStale=1'); assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'meta').map(([, id]) => id), [SOURCE], 'enforce, unbound: the recorded source, never the column')
  mode('enforce'); S.world(driftWorld()); r = await jsonOf(await R.bySession(S, SESS)); assert.equal(r.status, 200); assert.equal(S.ctx.reads.length, 0, 'without checkStale nothing is read from Layout (unchanged)')
  mode('shadow'); S.world(driftWorld({ unbound: true })); await R.bySession(S, SESS, '?checkStale=1'); assert.deepEqual(lines(S), [one(S, 'missing_binding', 'publish.by_session', 'final')])
  // ---- manifest: slug path and the owner's presentationId path
  for (const [name, want] of [['off', DRIFT], ['shadow', DRIFT], ['enforce', BOUND]]) {
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.manifest(S, `?slug=${SLUG}`)); assert.equal(r.status, 200, `${name}: the manifest answers`); assert.equal(r.body.presentationId, want, `${name}: the manifest is of ${want === BOUND ? 'the bound deck' : 'the column deck'}`); assertCleanLogs(S, `manifest ${name}`)
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.manifest(S, `?presentationId=${want}`)); assert.equal(r.status, 200, `${name}: the owner's preview of ${want} (owner path)`); assert.equal(r.body.presentationId, want, `${name}: owner path manifest`)
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.manifest(S, `?presentationId=${want === BOUND ? DRIFT : BOUND}`)); assert.equal(r.status, name === 'off' || name === 'shadow' ? (want === DRIFT ? 404 : 404) : 404, `${name}: the other id is not the owner's`)
  }
  mode('shadow'); S.world(driftWorld()); await R.manifest(S, `?presentationId=${DRIFT}`); assert.ok(lines(S).includes(one(S, 'missing_binding', 'narration.manifest', 'final')) || lines(S).includes(one(S, 'binding_mismatch', 'narration.manifest', 'final')), 'shadow owner path: the difference is logged'); assertCleanLogs(S, 'manifest shadow owner')
  mode('shadow'); S.world(driftWorld()); await R.manifest(S, `?presentationId=${BOUND}`); assert.ok(lines(S).length === 1, 'shadow owner path: the bound id the column does not name is a difference'); mode('shadow'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; r = await jsonOf(await R.manifest(S, `?presentationId=${DRIFT}`)); assert.equal(r.status, 200, 'shadow: a failed binding read never fails the request (manifest owner path)'); assert.ok(lines(S).includes(one(S, 'lookup_failed', 'narration.manifest', 'final')), 'shadow owner path: lookup_failed is logged')
  mode('enforce'); S.world(driftWorld()); await R.manifest(S, `?presentationId=${BOUND}`); assert.equal(S.ctx.world.calls.filter((c) => c === 'chatSession.findFirst').length, 0, 'enforce owner path: the ChatSession column is not asked')
  mode('enforce'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await R.manifest(S, `?slug=${SLUG}`)); assert.equal(r.status, 404, 'enforce, unbound: the slug path fails closed'); assert.equal(S.ctx.reads.length, 0)
  mode('enforce'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await R.manifest(S, `?presentationId=${DRIFT}`)); assert.equal(r.status, 404, 'enforce, unbound: the owner path fails closed')
  mode('enforce'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; r = await jsonOf(await R.manifest(S, `?slug=${SLUG}`)); assert.equal(r.status, 500, 'enforce: a failed read is the route\'s 500, not a manifest of another deck'); assert.equal(S.ctx.reads.length, 0); assertCleanLogs(S, 'manifest enforce failed')
  // ---- render and script: the deck read from Layout is the bound one
  for (const [name, want] of [['off', DRIFT], ['shadow', DRIFT], ['enforce', BOUND]]) {
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.render(S, { slug: SLUG, estimate: true })); assert.equal(r.status, 200, `${name}: render answers`); assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'presentation').map(([, id]) => id), [want], `${name}: render reads ${want === BOUND ? 'the bound deck' : 'the column deck'}`); assertCleanLogs(S, `render ${name}`)
    mode(name); S.world(driftWorld()); r = await jsonOf(await R.script(S, { slug: SLUG })); assert.equal(r.status, 400, `${name}: script answers`); assert.deepEqual(S.ctx.reads.filter(([k]) => k === 'presentation').map(([, id]) => id), [want], `${name}: script reads ${want === BOUND ? 'the bound deck' : 'the column deck'}`); assertCleanLogs(S, `script ${name}`)
  }
  for (const [label, call] of [['render', (s) => R.render(s, { slug: SLUG, estimate: true })], ['script', (s) => R.script(s, { slug: SLUG })]]) {
    mode('enforce'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await call(S)); assert.equal(r.status, 400, `enforce, unbound: ${label} fails closed`); assert.equal(r.body.error, 'This deck has no slides yet'); assert.equal(S.ctx.reads.length, 0, `${label} reads no deck`)
    mode('enforce'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; r = await jsonOf(await call(S)); assert.equal(r.status, 500, `enforce: a failed read fails ${label}`); assert.equal(S.ctx.reads.length, 0); assertCleanLogs(S, `${label} enforce failed`)
    mode('shadow'); S.world(driftWorld({ unbound: true })); r = await jsonOf(await call(S)); assert.deepEqual(lines(S), [one(S, 'missing_binding', `narration.${label}`, 'final')])
    mode('enforce'); S.world(driftWorld()); S.as(EMAIL2); r = await jsonOf(await call(S)); assert.equal(r.status, 404, `${label}: another user's deck is still a 404`); S.as(EMAIL1)
  }
  // ---- segment: the deck's final id must be the segment's, from the binding in enforce
  const audio = async (name, segmentId) => { mode(name); S.as(null); const status = (await R.segment(S, segmentId)).status; S.as(EMAIL1); return status } // a viewer: no session
  for (const [name, bound, drift] of [['off', 404, 200], ['shadow', 404, 200], ['enforce', 200, 404]]) {
    S.world(driftWorld()); assert.equal(await audio(name, 'seg-1'), bound, `${name}: the segment of the bound deck is ${bound === 200 ? 'served' : 'not served'}`); assert.equal(await audio(name, 'seg-2'), drift, `${name}: the segment of the column deck is ${drift === 200 ? 'served' : 'not served'}`); assertCleanLogs(S, `segment ${name}`)
  }
  S.world(driftWorld({ unbound: true })); assert.equal(await audio('enforce', 'seg-1'), 404); assert.equal(await audio('enforce', 'seg-2'), 404, 'enforce, unbound: no segment is served through the deck')
  S.world(driftWorld()); S.ctx.world.failBindingReads = true; assert.equal(await audio('enforce', 'seg-1'), 500, 'enforce: a failed read is a failure, not audio'); assertCleanLogs(S, 'segment enforce failed'); S.world(driftWorld()); S.ctx.world.failBindingReads = true; assert.equal(await audio('shadow', 'seg-2'), 200, 'shadow: a failed binding read never fails the request (segment)'); assert.deepEqual(lines(S), [one(S, 'lookup_failed', 'narration.segment', 'final')], 'shadow: lookup_failed (segment)')
  mode('enforce'); S.world(driftWorld()); S.as(EMAIL1); assert.equal((await R.segment(S, 'seg-2', '')).status, 200, "the creator's own segment is served by the creator gate whatever the binding says (unchanged)")
  S.world(driftWorld()); mode('enforce'); S.as(null); await R.segment(S, 'seg-1'); S.as(EMAIL1); assert.deepEqual(S.ctx.world.selects.publishedDeck.sort(), ['narrationEnabled', 'passcodeHash', 'revokedAt', 'session', 'sessionId', 'userId', 'visibility'], 'the deck select gains sessionId and userId only')
}

/** All seven publish and narration routes against one deck: the id each one resolved. */
async function sevenIds(S, { unbound = false, flags }) {
  const out = {}
  S.env(withLayout(flags))
  S.world(driftWorld({ unbound })); out.publish = (await (await R.publish(S, CALLS_FOR_PUBLISH)).json()).deck?.sourcePresentationId ?? null
  S.world(driftWorld({ unbound })); out.rotate = (await (await R.rotate(S)).json()).deck?.sourcePresentationId ?? null
  S.world(driftWorld({ unbound })); await R.bySession(S, SESS, '?checkStale=1'); out.bySession = S.ctx.reads.find(([k]) => k === 'meta')?.[1] ?? null
  S.world(driftWorld({ unbound })); out.manifestSlug = (await (await R.manifest(S, `?slug=${SLUG}`)).json()).presentationId ?? null
  S.world(driftWorld({ unbound })); await R.render(S, { slug: SLUG, estimate: true }); out.render = S.ctx.reads.find(([k]) => k === 'presentation')?.[1] ?? null
  S.world(driftWorld({ unbound })); await R.script(S, { slug: SLUG }); out.script = S.ctx.reads.find(([k]) => k === 'presentation')?.[1] ?? null
  out.segment = []; for (const id of ['seg-1', 'seg-2']) { S.world(driftWorld({ unbound })); S.as(null); out.segment.push((await R.segment(S, id)).status); S.as(EMAIL1) }
  return out
}
async function suiteCross(ov = {}) {
  const S = fresh(ov)
  // bound: ALL seven resolve the exact same bound final id and ignore the drifted ChatSession column
  const bound = await sevenIds(S, { flags: E.enforce })
  assert.deepEqual(bound, { publish: BOUND, rotate: BOUND, bySession: BOUND, manifestSlug: BOUND, render: BOUND, script: BOUND, segment: [200, 404] }, 'enforce, bound: every route resolves the one bound final id (the segment of that id is served, the drifted one is not)')
  const ids = [bound.publish, bound.rotate, bound.bySession, bound.manifestSlug, bound.render, bound.script]; assert.equal(new Set(ids).size, 1, 'one id across publish, rotate, by-session, manifest, render and script')
  // the owner's preview path resolves it too
  S.env(withLayout(E.enforce)); S.world(driftWorld()); assert.equal((await (await R.manifest(S, `?presentationId=${BOUND}`)).json()).presentationId, BOUND, 'enforce: the owner\'s preview path resolves the bound final id too'); S.world(driftWorld()); assert.equal((await R.manifest(S, `?presentationId=${DRIFT}`)).status, 404, 'enforce: the drifted column id is not the owner\'s deck (owner path)')
  // unbound: publish and the narration routes fail closed; rotate and by-session use what the deck recorded
  const unbound = await sevenIds(S, { unbound: true, flags: E.enforce })
  assert.deepEqual(unbound, { publish: null, rotate: SOURCE, bySession: SOURCE, manifestSlug: null, render: null, script: null, segment: [404, 404] }, 'enforce, unbound: publish and the four narration routes fail closed; rotate and by-session resolve strictly to the recorded source, never the column')
  // shadow and off: the legacy column everywhere (the drift is what the soak will count)
  for (const flags of [E.off, E.shadow, E.enforceNoWrite]) assert.deepEqual(await sevenIds(S, { flags }), { publish: DRIFT, rotate: DRIFT, bySession: DRIFT, manifestSlug: DRIFT, render: DRIFT, script: DRIFT, segment: [404, 200] }, `${JSON.stringify(flags)}: every route answers from the legacy column`)
}

// ================================================================================================ F. flags off: the base, byte for byte
/** The same requests against the same worlds, whatever the stack: the transcript is every answer, every query, every write and every log line. */
async function transcript(S, envVars) {
  const out = []
  const run = async (name, spec, fn, { email = EMAIL1, env = envVars } = {}) => { S.env(env); S.as(email); const w = S.world(spec); let answer; try { answer = await fn() } catch (error) { answer = 'threw:' + error.message } out.push([name, answer, w.calls, w.queries.map((q) => q[0]), w.writes, S.ctx.reads, S.ctx.logs.slice(), S.ctx.afters]); S.ctx.afters = 0 }
  const listSpec = { sessions: [sess('s-a', U1, { blankPresentationId: LEGACY_BLANK, finalPresentationUrl: `${LAYOUT}/p/${DRIFT}` }), sess('s-b', U1, { status: 'archived', finalPresentationId: DRIFT }), sess('s-x', U2)], bindings: [bind('s-a', U1, 'final', BOUND)] }
  await run('list', listSpec, async () => sig(await R.list(S))); await run('list archived', listSpec, async () => sig(await R.list(S, '?status=archived&limit=1')))
  await run('publish republish', driftWorld(), async () => sig(await R.publish(S, CALLS_FOR_PUBLISH))); await run('publish first', { ...driftWorld(), decks: [] }, async () => sig(await R.publish(S, { sessionId: SESS, visibility: 'public' })))
  await run('publish no final', { ...driftWorld(), sessions: [sess(SESS, U1)] }, async () => sig(await R.publish(S, CALLS_FOR_PUBLISH))); await run('publish foreign', driftWorld(), async () => sig(await R.publish(S, { sessionId: SESS_X }))); await run('publish missing', driftWorld(), async () => sig(await R.publish(S, { sessionId: 'nope' })))
  await run('rotate', driftWorld(), async () => sig(await R.rotate(S))); await run('rotate no column', { ...driftWorld(), sessions: [sess(SESS, U1)] }, async () => sig(await R.rotate(S)))
  await run('by-session', driftWorld(), async () => sig(await R.bySession(S))); await run('by-session stale', driftWorld(), async () => sig(await R.bySession(S, SESS, '?checkStale=1'))); await run('by-session none', { ...driftWorld(), decks: [] }, async () => sig(await R.bySession(S, SESS, '?checkStale=1')))
  await run('manifest slug', driftWorld(), async () => sig(await R.manifest(S, `?slug=${SLUG}`))); await run('manifest unknown', driftWorld(), async () => sig(await R.manifest(S, '?slug=nope')))
  await run('manifest owner', driftWorld(), async () => sig(await R.manifest(S, `?presentationId=${DRIFT}`))); await run('manifest owner none', driftWorld(), async () => sig(await R.manifest(S, `?presentationId=${BOUND}`)))
  await run('manifest restricted', { ...driftWorld(), decks: [deckRow({ visibility: 'restricted', passcodeHash: 'h' })] }, async () => sig(await R.manifest(S, `?slug=${SLUG}`)), { email: null })
  await run('render', driftWorld(), async () => sig(await R.render(S, { slug: SLUG, estimate: true }))); await run('render no slug', driftWorld(), async () => sig(await R.render(S, {}))); await run('render other user', driftWorld(), async () => sig(await R.render(S, { slug: SLUG, estimate: true })), { email: EMAIL2 })
  await run('render no column', { ...driftWorld(), sessions: [sess(SESS, U1)] }, async () => sig(await R.render(S, { slug: SLUG, estimate: true })))
  await run('script', driftWorld(), async () => sig(await R.script(S, { slug: SLUG }))); await run('script no column', { ...driftWorld(), sessions: [sess(SESS, U1)] }, async () => sig(await R.script(S, { slug: SLUG })))
  for (const id of ['seg-1', 'seg-2', 'seg-none']) await run('segment ' + id, driftWorld(), async () => sig(await R.segment(S, id)), { email: null })
  await run('segment creator', driftWorld(), async () => sig(await R.segment(S, 'seg-2', '')))
  await run('segment revoked', { ...driftWorld(), decks: [deckRow({ revokedAt: new Date(NOW) })] }, async () => sig(await R.segment(S, 'seg-2')), { email: null })
  const hard = { ...envVars, ...HARD }
  for (const [label, args] of [['no pid', [U1, SESS]], ['own pid', [U1, SESS, DRIFT]], ['foreign pid (column)', [U1, SESS, OTHER_DECK]], ['foreign pid (binding)', [U1, SESS, uuid(88)]], ['missing', [U1, 'nope', DRIFT]], ['foreign session', [U1, SESS_X]], ['deleted', [U1, SESS_DEL]], ['anonymous', [null, SESS]]]) {
    await run('owner ' + label, { ...driftWorld(), sessions: [...driftWorld().sessions, sess(SESS_DEL, U1, { status: 'deleted' })], bindings: [bind(SESS_X, U2, 'final', uuid(88))] }, async () => sig(await R.owner(S, ...args)), { env: hard })
  }
  await run('owner db error', driftWorld(), async () => { S.ctx.world.failLegacy = true; return sig(await R.owner(S, U1, SESS, OTHER_DECK)) }, { env: hard })
  await run('owner hardening off', driftWorld(), async () => sig(await R.owner(S, U1, SESS, OTHER_DECK)))
  return out
}
async function suiteOffIdentity(ov = {}) {
  const hashes = []
  for (const env of OFF_ENVS) {
    const head = fresh(ov), base = baseStack()
    const h = await transcript(head, env), b = await transcript(base, env)
    assert.equal(JSON.stringify(h), JSON.stringify(b), `flags off ${JSON.stringify(env)}: every answer, query, write and log line is the base's`)
    for (const [name, , calls, , , , logs] of h) { assert.ok(!calls.some((c) => c.startsWith('deckBinding.')), `${name}: no deckBinding access while the flags are off`); assert.ok(!logs.some((l) => l.includes('deck-bindings')), `${name}: no deck-bindings line while the flags are off`) }
    hashes.push(crypto.createHash('sha256').update(JSON.stringify(h)).digest('hex').slice(0, 12))
  }
  // Step A in every mode, the B3a flags off: the base's PATCH, byte for byte
  for (const stepA of ['off', 'shadow', 'enforce']) {
    for (const env of OFF_ENVS) {
      for (const body of [...SCALAR_BODIES, ...POINTER_BODIES.map(([k, v]) => ({ [k]: v })), { title: 'x', ...Object.fromEntries(POINTER_BODIES) }, { userId: 'x' }, { somethingElse: 1 }, [], null, 'text', { finalPresentationId: OTHER_DECK }]) {
        const run = async (S) => { S.env({ ...STEP_A[stepA], ...env }); const w = patchWorld(S); const res = await R.patch(S, SESS, body).catch((e) => 'threw:' + e.message); return JSON.stringify([typeof res === 'string' ? res : await sig(res), w.calls, w.queries.map((q) => q[0]), w.writes, S.ctx.logs]) }
        assert.equal(await run(fresh(ov)), await run(baseStack()), `Step A ${stepA}, flags off ${JSON.stringify(env)}, body ${JSON.stringify(body)?.slice(0, 60)}: the PATCH is the base's`)
      }
    }
  }
  return hashes
}

// ================================================================================================ H. the strip, the .env.example block and the registry
const lineDiff = (was, now) => { const count = new Map(); for (const l of was.split('\n')) count.set(l, (count.get(l) || 0) + 1); const added = []; for (const l of now.split('\n')) { const n = count.get(l) || 0; if (n > 0) count.set(l, n - 1); else added.push(l) } return added }
async function suiteStrip(ov = {}) {
  const M = ov[STRIP_FILE] ? await import('data:text/javascript;base64,' + Buffer.from(ov[STRIP_FILE]).toString('base64')) : STRIP
  // every edited file goes back to the base byte for byte, twice over changes nothing, a peer's line elsewhere in the file survives
  assert.deepEqual(Object.keys(M.PL70_B3A_REVERSE_HUNKS).sort(), [...STRIP_OWNED].sort(), 'the strip owns exactly the twelve source files this change edits and the three older proofs it teaches')
  for (const rel of STRIP_OWNED) {
    const now = read(rel), out = M.stripPl70StepBB3a(rel, now), was = baseText(rel)
    assert.notEqual(now, out, `${rel}: the change is there to strip`); assert.equal(out, was, `${rel}: without this change's edits the file is the base's, byte for byte`); assert.equal(M.stripPl70StepBB3a(rel, out), out, `${rel}: stripping twice changes nothing more`)
    for (const [has] of M.PL70_B3A_REVERSE_HUNKS[rel]) assert.equal(now.split(has).length - 1, 1, `${rel}: each hunk occurs exactly once`)
    assert.equal(M.stripPl70StepBB3a(rel, '// a peer line\n' + now), '// a peer line\n' + was, `${rel}: a peer's line elsewhere in the file is left alone`)
  }
  for (const rel of ['app/builder/page.tsx', 'lib/prisma.ts', 'app/api/sessions/[id]/route.ts', 'scripts/test-studio-api-hardening.mjs']) assert.equal(M.stripPl70StepBB3a(rel, 'x\nPL-70 B3a\n'), 'x\nPL-70 B3a\n', `${rel}: not owned, comes back as it is`)
  assert.equal(M.stripPl70StepBB3a(BINDINGS, undefined), undefined)
  // the .env.example block: ends with an empty element, comes out the way the audit-previews laterEnv takes it out, and the strip takes it out too
  const env = read(ENV_FILE), block = M.PL70_B3A_ENV_BLOCK
  assert.ok(block.endsWith('"false"\n') && !block.endsWith('\n\n'), 'the ENV_BLOCK ends with exactly one newline (its array ends with an empty element)')
  assert.equal(env.split('\n' + block).length - 1, 1, 'the block is in .env.example once, after a blank line'); assert.equal(env.replace('\n' + block, ''), baseText(ENV_FILE), 'a pin that takes the block out as "\\n" + block leaves the base, with no stray newline')
  assert.equal(M.stripPl70StepBB3a(ENV_FILE, env), baseText(ENV_FILE), 'the strip takes the env block out of .env.example'); assert.equal(M.stripPl70StepBB3a(ENV_FILE, baseText(ENV_FILE)), baseText(ENV_FILE), '.env.example: the strip is idempotent')
  assert.equal(M.stripPl70StepBB3a(ENV_FILE, env + '\n# a peer\nPEER_FLAG="false"\n'), baseText(ENV_FILE) + '\n# a peer\nPEER_FLAG="false"\n', "a peer's block after this one stays")
  for (const flag of M.PL70_B3A_FLAGS) { assert.equal(env.split(`${flag}="false"`).length - 1, 1, `${flag} is in .env.example once, "false"`) }
  assert.deepEqual(lineDiff(baseText(ENV_FILE), env).filter((l) => /^[A-Z0-9_]+=/.test(l)), M.PL70_B3A_FLAGS.map((f) => `${f}="false"`), 'the block adds exactly the two flags')
  // the registry: exactly this change's three lines come out, and a row in the registry's own form
  const reg = read(REGISTRY_FILE), regLines = reg.split('\n'), mine = regLines.filter((l) => l.includes('studio-pl70-stepb-b3a-strip.mjs'))
  assert.equal(mine.length, 3, "the registry carries exactly this change's three registration lines"); assert.deepEqual(mine.map((l) => M.PL70_B3A_REGISTRY_LINES.includes(l + '\n')), [true, true, true])
  assert.deepEqual(M.stripPl70StepBB3a(REGISTRY_FILE, reg).split('\n'), regLines.filter((l) => !mine.includes(l)), "the strip takes this change's three lines out of the registry, and nothing else (older pins strip every registered change out of it)")
  const mark = '  // one line per later change, above this comment\n', peer = "  (await import('./studio-a-peer-strip.mjs')).stripPeer, // LATER-CHANGE: a peer\n"
  assert.equal(M.stripPl70StepBB3a(REGISTRY_FILE, reg.split(mark).join(peer + mark)), reg.split(mark).join(peer + mark).split('\n').filter((l) => !mine.includes(l)).join('\n'), 'a peer registered after this change keeps its rows')
  for (const list of Object.values(TOLERANCE.REGISTRY_LISTS)) { const rows = TOLERANCE.listRows(reg, list).filter((row) => row.line.includes('studio-pl70-stepb-b3a-strip.mjs')); assert.ok(rows.length <= 1 && rows.every((row) => row.module === './studio-pl70-stepb-b3a-strip.mjs' && /^[A-Za-z0-9_]+$/.test(row.name)), `${list}: the row is in the registry's own form "(await import('./x.mjs')).NAME,"`) }
  assert.equal(TOLERANCE.listRows(reg, 'LATER_CHANGE_FILES').filter((row) => row.line.includes('b3a-strip')).length, 1); assert.equal(TOLERANCE.listRows(reg, 'LATER_ENV_BLOCKS').filter((row) => row.line.includes('b3a-strip')).length, 1); assert.equal(TOLERANCE.listRows(reg, 'LATER_STRIPS').filter((row) => row.line.includes('b3a-strip')).length, 1)
  for (const m of mine) assert.match(m, /^ {2}(?:\.\.\.)?\(await import\('\.\/studio-pl70-stepb-b3a-strip\.mjs'\)\)\.[A-Za-z0-9_]+, \/\/ LATER-CHANGE: /, 'the row is exactly "(await import(\'./x.mjs\')).NAME,"')
  assert.ok(M.PL70_B3A_COMMIT_SUBJECT.test('PL-70 B3a: x') && !M.PL70_B3A_COMMIT_SUBJECT.test('PL-70 B3: x') && !M.PL70_B3A_COMMIT_SUBJECT.test('PL-70 B2: x'))
}
async function suiteRegistryPeers() {
  // read through the registry, both sides: the base's text and this change's text come out the same whatever else is registered (a peer registered later is stripped from both)
  for (const rel of [...SOURCES, ENV_FILE, REGISTRY_FILE]) assert.equal(REGISTRY.stripLaterChanges(rel, read(rel)), REGISTRY.stripLaterChanges(rel, baseText(rel)), `${rel}: stripLaterChanges leaves the same text on both sides`)
  // the three taught proofs are read the way they read: this change's strip innermost, then the older strips that own their own lines (an older strip matches its own text, which this change's one read line sits inside)
  for (const rel of TAUGHT) assert.equal(REGISTRY.stripLaterChanges(rel, STRIP.stripPl70StepBB3a(rel, read(rel))), REGISTRY.stripLaterChanges(rel, baseText(rel)), `${rel}: this change's strip first, then the registry: the same text on both sides`)
  assert.ok(REGISTRY.LATER_STRIPS.includes(STRIP.stripPl70StepBB3a) && REGISTRY.LATER_ENV_BLOCKS.includes(STRIP.PL70_B3A_ENV_BLOCK)); for (const rel of STRIP.PL70_B3A_SCOPE_FILES) assert.ok(REGISTRY.LATER_CHANGE_FILES.has(rel), `${rel} is in the registry's scope`)
  assert.equal(REGISTRY.stripLaterChanges(ENV_FILE, read(ENV_FILE)).includes('STUDIO_DECK_BINDINGS_V1_ENABLED'), false, 'read through the registry, .env.example has no B3a flag')
}

// ================================================================================================ the checks
await check('A. the flags are the exact string "true"; enforce needs WRITE (else shadow, one closed line); every loose spelling is off', () => suiteModes())
await check('B. the helpers: off reads nothing; shadow compares, logs a closed reason, and a failed read is lookup_failed (never a match); enforce is the binding or null; one batch query; owner scoping', () => suiteResolver())
await check('B2. the log line: a count n is written only when it is a plain non-negative integer; a route, slot, reason or key label outside the closed lists is never echoed', () => suiteLogLine())
await check('C. PATCH: both off reads nothing; enforce refuses the six pointer keys singly and mixed (uniform 400, no write) and leaves every other key as today; shadow only notes', () => suiteGuard())
await check('D. the owner check: off nothing; shadow logs foreign_binding_only; enforce denies on EITHER lookup, a failed binding read is the 503; the four other callers', () => suiteHardening())
await check('E1. GET /api/sessions: off the same rows; shadow one batch read and closed lines; enforce the pointer fields from the bindings only, never a stale URL', () => suiteList())
await check('E2. publish, rotate, by-session, manifest (slug and owner), render, script, segment in off, shadow and enforce; unbound fails closed; rotate and by-session use the recorded source', () => suiteRoutes())
await check('E3. all 7 publish and narration routes resolve the SAME bound final id and ignore the drifted column; unbound they fail closed (publish, narration) or use the recorded source (rotate, by-session)', () => suiteCross())
let identityHashes = []
await check('F. flags off (unset, "false", "1", loose spellings): every answer, query, write and log line is the base commit\'s (sha256 of the transcripts); Step A in all three modes is the base\'s too', async () => { identityHashes = await suiteOffIdentity() })
console.log(`     transcript sha256 (12 hex) per off spelling: ${identityHashes.join(' ')}`)
await check('H1. the strip puts all fifteen files (twelve sources, three taught proofs) back byte for byte (idempotent), takes the env block and exactly its three registry lines out, ends the ENV_BLOCK with an empty element', () => suiteStrip())
await check('H2. peer tolerant: read through stripLaterChanges both sides are the same text, whatever else is registered', () => suiteRegistryPeers())
await check('H3. every line this change adds to an existing code file is marked PL-70 B3a (or inside a START/END block); no new env read outside the lib', () => {
  for (const rel of SOURCES) {
    const was = baseText(rel), now = read(rel), added = lineDiff(was, now).filter((l) => l.trim() !== '')
    let inside = false; const blockLines = new Set(); for (const l of now.split('\n')) { if (/PL-70 B3a START/.test(l)) { inside = true; blockLines.add(l); continue } if (/PL-70 B3a END/.test(l)) { inside = false; blockLines.add(l); continue } if (inside) blockLines.add(l) }
    const unmarked = added.filter((l) => !STRIP.PL70_B3A_MARKER_RE.test(l) && !blockLines.has(l)); assert.deepEqual(unmarked, [], `${rel}: unmarked added lines`)
    if (rel !== BINDINGS) assert.ok(!/process\.env\./.test(lineDiff(was, now).join('\n').replaceAll('process.env.NEXT_PUBLIC_LAYOUT_SERVICE_URL ?? \'\'', '')), `${rel}: reads no env itself but the Layout origin (as GET /api/sessions/[id] does); the flags are read in the lib`)
  }
  for (const rel of TAUGHT) {
    const added = lineDiff(baseText(rel), read(rel)).filter((l) => l.trim() !== ''); assert.ok(added.length >= 1 && added.length <= 3, `${rel}: one import and one changed read line (${added.length} added)`)
    assert.deepEqual(added.filter((l) => !TAUGHT_MARKER_RE.test(l)), [], `${rel}: every added line is tagged "LATER-CHANGES: registry read (PL-70-STEPB-B3A)"`)
    assert.ok(read(rel).includes("import { stripPl70StepBB3a } from './studio-pl70-stepb-b3a-strip.mjs'") && !/stripLaterChanges/.test(added.join('\n')), `${rel}: imports only stripPl70StepBB3a, never stripLaterChanges`)
  }
  assert.ok(read(BINDINGS).includes('PL-70 B3a START') && read(BINDINGS).includes('PL-70 B3a END'))
  assert.equal(git('diff', '--stat', BASE, '--', 'prisma/schema.prisma').trim(), '', 'zero schema change')
})
await check('I. the fence: the strip scope is exactly the nineteen files and this change touches no other file', () => {
  assert.deepEqual([...STRIP.PL70_B3A_SCOPE_FILES].sort(), FENCE, 'the scope is exactly the nineteen files'); assert.equal(FENCE.length, 19); for (const rel of FENCE) assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists`)
  const touched = new Set(); const own = git('log', `${BASE}..HEAD`, '--format=%H', '--grep=^PL-70 B3a:').split('\n').filter(Boolean)
  for (const sha of own) for (const f of git('diff-tree', '--no-commit-id', '--name-only', '-r', sha).split('\n').filter(Boolean)) touched.add(f)
  // before the first commit the working tree is the change; once committed, only the commits are read (another proof run in the same checkout may leave evidence files in the tree, and that is not this change)
  if (own.length === 0) { for (const f of git('diff', '--name-only', 'HEAD').split('\n').filter(Boolean)) touched.add(f); for (const f of git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean)) touched.add(f) }
  assert.deepEqual([...touched].filter((f) => !FENCE.includes(f)), [], 'no file outside the fence is touched'); assert.deepEqual([...touched].sort(), FENCE, 'and every fenced file is')
  for (const forbidden of [ID_ROUTE, 'prisma/schema.prisma', 'app/builder/page.tsx', 'lib/narration/model-router.ts', 'app/api/narration/speak/route.ts', 'components/studio-publish-preview-frame.tsx']) assert.ok(!touched.has(forbidden), `${forbidden} is untouched`)
})

// ================================================================================================ J. mutants (the sources change in memory only)
const once = (text, from) => { const at = text.indexOf(from); assert.ok(at >= 0 && text.indexOf(from, at + 1) === -1, `mutation anchor must occur exactly once: ${from.slice(0, 70)}`); return at }
const edit = (rel, from, to) => { const text = read(rel); const at = once(text, from); return { [rel]: text.slice(0, at) + (typeof to === 'function' ? to(from) : to) + text.slice(at + from.length) } }
const editRe = (rel, re, to) => { const text = read(rel); assert.ok(re.test(text), `mutation pattern must match: ${re}`); return { [rel]: text.replace(re, to) } }
const SUITES = { logline: suiteLogLine, modes: suiteModes, resolver: suiteResolver, guard: suiteGuard, hardening: suiteHardening, list: suiteList, routes: suiteRoutes, cross: suiteCross, identity: suiteOffIdentity, strip: suiteStrip }
const MUTANTS = [
  ['the flag "1" is accepted as truthy', edit(BINDINGS, "env[name] === 'true'", "(env[name] === 'true' || env[name] === '1')"), ['modes'], /loose spelling/],
  ['enforce is honoured without the WRITE flag', edit(BINDINGS, "if (flagIsTrue(env, DECK_BINDINGS_WRITE_FLAG)) return 'enforce'", "return 'enforce'"), ['modes'], /without the WRITE flag|enforce without WRITE|WRITE alone/],
  ['the enforce-without-WRITE degrade logs nothing', edit(BINDINGS, "noteDeckBindingShadow({ reason: 'enforce_requires_write_flag' })", ''), ['modes'], /ONE closed line/],
  ['a presentationId is leaked into a shadow log line', edit(BINDINGS, "if (reason) noteDeckBindingShadow({ route: args.route, slot: args.slot, reason })", "if (reason) console.warn('[deck-bindings shadow] mode=shadow route=' + args.route + ' slot=' + args.slot + ' reason=' + reason + ' id=' + legacy)"), ['resolver'], /raw value|closed line|deepEqual|Expected values/],
  ['a userId is leaked into a shadow log line', edit(BINDINGS, "noteDeckBindingShadow({ route: args.route, slot: args.slot, reason: 'lookup_failed' })", "console.warn('[deck-bindings shadow] mode=shadow reason=lookup_failed user=' + args.userId)"), ['resolver'], /raw value|closed line|Expected values|lookup_failed/],
  ['a shadow lookup failure is swallowed silently (it would count as a match)', edit(BINDINGS, "noteDeckBindingShadow({ route: args.route, slot: args.slot, reason: 'lookup_failed' })", ''), ['resolver', 'routes'], /lookup_failed|Expected values/],
  ['a shadow lookup failure is allowed to throw and fail the request', edit(BINDINGS, "} catch {\n      noteDeckBindingShadow({ route: args.route, slot: args.slot, reason: 'lookup_failed' })\n    }", '} catch (error) {\n      throw error\n    }'), ['resolver', 'routes'], /never fails? the request|fixture DB failure/],
  ['enforce falls back to the untrusted ChatSession column when the binding is absent', edit(BINDINGS, 'return await readBoundSlot(db, args.sessionId, args.userId, args.slot)\n  } catch (error) {', 'return (await readBoundSlot(db, args.sessionId, args.userId, args.slot)) ?? legacy\n  } catch (error) {'), ['resolver', 'cross'], /untrusted|legacy|fail closed|unbound/],
  ['the owner scoping omits status not-deleted (resolver)', edit(BINDINGS, "where: { sessionId, userId, slot, session: { userId, status: { not: 'deleted' } } },", 'where: { sessionId, userId, slot, session: { userId } },'), ['resolver'], /scoped|deleted/],
  ['the owner scoping omits status not-deleted (batch)', edit(BINDINGS, "where: { userId, sessionId: { in: ids }, session: { userId, status: { not: 'deleted' } } },", 'where: { userId, sessionId: { in: ids }, session: { userId } },'), ['resolver'], /map holds|batch query|scoped|deleted/],
  ['the owner scoping omits status not-deleted (reverse lookup)', edit(BINDINGS, "where: { userId, slot: 'final', presentationId, session: { userId, status: { not: 'deleted' } } },", "where: { userId, slot: 'final', presentationId, session: { userId } },"), ['resolver'], /deleted/],
  ['a failed read throws the database\'s own error (it can quote the ids)', edit(BINDINGS, "try { return await read() } catch { throw new Error('deck_binding_lookup_failed') }", 'return await read()'), ['resolver'], /ONE fixed message/],
  ['the foreign-owner lookup becomes a list', edit(BINDINGS, "const row = await bindingRead(() => db.deckBinding.findFirst({ where: { presentationId, userId: { not: userId } }, select: { sessionId: true } }))\n  return Boolean(row)", "const row = (await bindingRead(() => db.deckBinding.findMany({ where: { presentationId, userId: { not: userId } }, select: { sessionId: true } }))) as unknown[]\n  return row.length > 0"), ['resolver'], /existence query|findMany/],
  ['the batch asks once per session (N+1)', edit(BINDINGS, "for (const { sessionId, slot, presentationId } of rows) {", "for (const id of ids.slice(1)) await db.deckBinding.findMany({ where: { sessionId: id } as never })\n  for (const { sessionId, slot, presentationId } of rows) {"), ['resolver'], /ONE batch query|no N\+1/],
  ['the owner check skips hasForeignDeckBindingOwner in enforce', edit(HARDENING, 'foreignBinding = await hasForeignDeckBindingOwner(prisma, userId, pid)', 'foreignBinding = false'), ['hardening'], /foreign_binding_only|BINDING denies|every ChatSession column/],
  ['the owner check does not deny on a foreign binding in enforce', edit(HARDENING, "if (foreignBinding && bindingMode === 'enforce') presentationOwners.push({ userId: userId === FOREIGN_BINDING_OWNER ? FOREIGN_BINDING_OWNER + '#' : FOREIGN_BINDING_OWNER })", ''), ['hardening'], /BINDING denies|every ChatSession column/],
  ['a failed binding read in shadow answers the 503', edit(HARDENING, "if (bindingMode === 'enforce') return NextResponse.json({ error: 'Could not verify session ownership' }, { status: 503 })", "return NextResponse.json({ error: 'Could not verify session ownership' }, { status: 503 })"), ['hardening'], /never changes the verdict/],
  ['the owner check logs a raw deck id', edit(HARDENING, "noteDeckBindingShadow({ route: 'api_hardening', reason: 'foreign_binding_only' })", "console.warn('[deck-bindings shadow] mode=shadow route=api_hardening reason=foreign_binding_only id=' + pid)"), ['hardening'], /raw value|closed line|foreign_binding_only/],
  ['finalPresentationId is let through the narrow PATCH refusal in enforce', edit(GUARD, 'const pointerKeys = sessionPatchPointerKeys(args.body) // PL-70 B3a\n    if (pointerKeys.length > 0) { logRefusal', "const pointerKeys = sessionPatchPointerKeys(args.body).filter((key) => key !== 'finalPresentationId') // PL-70 B3a\n    if (pointerKeys.length > 0) { logRefusal"), ['guard'], /finalPresentationId is refused|absent bindingsMode reads the env: enforce refuses/],
  ['finalPresentationId is let through the allowlist under Step A enforce', edit(ALLOW, "return Object.keys(body).filter((key) => (SESSION_POINTER_ID_FIELDS", "return Object.keys(body).filter((key) => key !== 'finalPresentationId').filter((key) => (SESSION_POINTER_ID_FIELDS"), ['guard'], /finalPresentationId is refused|absent bindingsMode reads the env: enforce refuses/],
  ['the narrow PATCH refusal runs the full allowlist when Step A is not enforce', edit(GUARD, "if (pointerKeys.length > 0) { logRefusal('enforce', 'pointer_server_owned', pointerKeys); return sessionPatchRefusal() }", "if (pointerKeys.length > 0 || !decideSessionPatch(args.body, { row: args.existing as Record<string, string | null | undefined> | null, urlPolicy: LAYOUT_VIEWER_URL_POLICY }).ok) { logRefusal('enforce', 'pointer_server_owned', pointerKeys); return sessionPatchRefusal() }"), ['guard'], /newly refuses another key|answers exactly as the base/],
  ['the PATCH refusal logs the body', edit(GUARD, "if (pointerKeys.length > 0) { logRefusal('enforce', 'pointer_server_owned', pointerKeys); return sessionPatchRefusal() }", "if (pointerKeys.length > 0) { console.warn('refused ' + JSON.stringify(args.body)); return sessionPatchRefusal() }"), ['guard'], /refusal log names|refusal line|raw value|one refusal line/],
  ['Step A is broken when the B3a flags are off (pointer keys are refused with the bindings off)', edit(GUARD, "if (bindings === 'enforce' && mode !== 'enforce') {", "if (mode !== 'enforce') {"), ['identity', 'guard'], { identity: /base's|PATCH is the base/, guard: /shadow never refuses|base|absent bindingsMode reads the env: shadow does not refuse/ }],
  ['the guard reads the body even when both flags are off', edit(GUARD, "if (mode === 'off' && bindings === 'off') return null // PL-70 B3a: both off, nothing is read (not the body, not the database)", "if (mode === 'off' && bindings === 'off') { sessionPatchPointerKeys(args.body); return null }"), ['guard'], /before it reads the body|nothing is read/],
  ['the shadow foreign-binding check refuses (it changes the verdict)', edit(GUARD, "if (args.bindings === 'shadow') await shadowForeignBinding(args.prisma, args.userId, id)", "if (args.bindings === 'shadow') { await shadowForeignBinding(args.prisma, args.userId, id); if (args.prisma.deckBinding && (await hasForeignDeckBindingOwner({ deckBinding: args.prisma.deckBinding }, args.userId, id))) return { refused: true, reason: 'pointer_recorded_elsewhere', keys: [field] } }"), ['guard'], /shadow never refuses/],
  ['the sameDeck binding check is skipped on the segment route', editRe(SEGMENT, /const finalPresentationId = [^\n]*\n/, 'const finalPresentationId = deck?.session?.finalPresentationId; // MUTANT\n'), ['routes', 'cross'], /segment/],
  ['publish reads the untrusted ChatSession column', editRe(PUBLISH, /const finalPresentationId = await [^\n]*\n/, 'const finalPresentationId = chatSession.finalPresentationId; // MUTANT\n'), ['routes', 'cross'], /publish|bound|binding reads/],
  ['rotate falls back to the untrusted column in enforce', edit(ROTATE, 'boundFinalId || existing.sourcePresentationId', 'boundFinalId || chatSession?.finalPresentationId || existing.sourcePresentationId'), ['routes', 'cross'], /rotate|recorded|column/],
  ['by-session reads the untrusted column', editRe(BYSESSION, /const boundFinalId = await [^\n]*\n/, 'const boundFinalId = chatSession?.finalPresentationId; // MUTANT\n'), ['routes', 'cross'], /by-session|staleness|recorded|column|bound final id/],
  ['the manifest slug path reads the column', editRe(MANIFEST, /presentationId = await resolveAuthoritativeSlotPresentationId[^\n]*\n/, 'presentationId = deck.session?.finalPresentationId ?? null; // MUTANT\n'), ['routes', 'cross'], /manifest/],
  ['the manifest owner path still asks the ChatSession column in enforce', edit(MANIFEST, "bindingMode === 'enforce' ? (boundSessionId ? { id: boundSessionId } : null) : ", ''), ['routes', 'cross'], /owner path|manifest|drifted|preview path/],
  ['render reads the column', editRe(RENDER, /const presentationId = await [^\n]*\n/, 'const presentationId = deck.session?.finalPresentationId; // MUTANT\n'), ['routes', 'cross'], /render/],
  ['script reads the column', editRe(SCRIPT, /const presentationId = await [^\n]*\n/, 'const presentationId = deck.session?.finalPresentationId; // MUTANT\n'), ['routes', 'cross'], /script/],
  ['GET /api/sessions is not wired', edit(SESSIONS, 'sessions: listedSessions, // PL-70 B3a', 'sessions, // PL-70 B3a'), ['list'], /bound|derived|stale|batch/],
  ['the enforced list keeps a stale URL when the slot is unbound', edit(BINDINGS, 'blankPresentationUrl: urls.blankPresentationUrl,', 'blankPresentationUrl: urls.blankPresentationUrl ?? row.blankPresentationUrl,'), ['list'], /stale|unbound/],
  ['the enforced list reads the binding per session', edit(BINDINGS, "    bySession = await resolveDeckBindingsBatch(db, userId, rows.map(row => row.id))\n  } catch (error) {", "    bySession = new Map<string, DeckBindings>()\n    for (const row of rows) for (const [k, v] of await resolveDeckBindingsBatch(db, userId, [row.id])) bySession.set(k, v)\n  } catch (error) {"), ['list'], /ONE batch read/],
  ['the list logs a line per session again (3N lines)', edit(BINDINGS, "if (reason) counts.set(slot + '|' + reason, (counts.get(slot + '|' + reason) ?? 0) + 1)", "if (reason) { noteDeckBindingShadow({ route: 'sessions.get', slot, reason, n: 1 }); counts.set(slot + '|' + reason, (counts.get(slot + '|' + reason) ?? 0) + 1) }"), ['list'], /one closed line per \(slot, reason\)/],
  ['the list counts a difference twice', edit(BINDINGS, "(counts.get(slot + '|' + reason) ?? 0) + 1)", "(counts.get(slot + '|' + reason) ?? 0) + 2)"), ['list'], /one closed line per \(slot, reason\)/],
  ['the list drops the slot from the count key (slots are merged)', edit(BINDINGS, "if (reason) counts.set(slot + '|' + reason, (counts.get(slot + '|' + reason) ?? 0) + 1)", "if (reason) counts.set('final|' + reason, (counts.get('final|' + reason) ?? 0) + 1)"), ['list'], /one closed line per \(slot, reason\)/],
  ['a non-integer n is echoed into the line', edit(BINDINGS, "if (typeof entry.n === 'number' && Number.isSafeInteger(entry.n) && entry.n >= 0) parts.push('n=' + entry.n)", "if (entry.n !== undefined) parts.push('n=' + entry.n)"), ['logline'], /non-integer n/],
  ['a negative n is written', edit(BINDINGS, "Number.isSafeInteger(entry.n) && entry.n >= 0)", "Number.isSafeInteger(entry.n))"), ['logline'], /non-integer n/],
  ['a fractional n is written', edit(BINDINGS, "Number.isSafeInteger(entry.n) && entry.n >= 0)", "Number.isFinite(entry.n) && entry.n >= 0)"), ['logline'], /non-integer n/],
  ['the placeholder owner can equal the caller (no guard)', edit(HARDENING, "userId: userId === FOREIGN_BINDING_OWNER ? FOREIGN_BINDING_OWNER + '#' : FOREIGN_BINDING_OWNER }", "userId: FOREIGN_BINDING_OWNER }"), ['hardening'], /equals a placeholder owner/],
  ['the placeholder owner fallback is always the second value', edit(HARDENING, "userId: userId === FOREIGN_BINDING_OWNER ? FOREIGN_BINDING_OWNER + '#' : FOREIGN_BINDING_OWNER }", "userId: FOREIGN_BINDING_OWNER + '#' }"), ['hardening'], /equals a placeholder owner/],
  ['the placeholder owner is the caller itself', edit(HARDENING, "userId: userId === FOREIGN_BINDING_OWNER ? FOREIGN_BINDING_OWNER + '#' : FOREIGN_BINDING_OWNER }", "userId }"), ['hardening'], /BINDING denies|equals a placeholder owner/],
  ['an absent bindingsMode no longer reads the env', edit(GUARD, "const bindings = args.bindingsMode ?? deckBindingsReadMode() // PL-70 B3a", "const bindings = args.bindingsMode ?? 'off' // PL-70 B3a"), ['guard'], /absent bindingsMode/],
  ['the strip no longer removes its own registry lines', edit(STRIP_FILE, "if (rel === REGISTRY) return PL70_B3A_REGISTRY_LINES.reduce(takeOut, text)", ''), ['strip'], /three registration lines|registry/],
  ['the ENV_BLOCK has no trailing empty element', edit(STRIP_FILE, '  "",\n].join', '].join'), ['strip'], /ends with exactly one newline/],
  ['the strip leaves the env block in .env.example', edit(STRIP_FILE, "if (rel === '.env.example') return takeOut(text, '\\n' + PL70_B3A_ENV_BLOCK)", ''), ['strip'], /env block|ENV|\.env/],
]
assert.ok(MUTANTS.length >= 10, 'at least ten mutants')
const mutantReport = [], notCaught = []
for (const [name, overrides, suites, expect] of MUTANTS) {
  const run = () => check(`MUTANT is caught: ${name}`, async () => {
    for (const [rel, text] of Object.entries(overrides)) assert.notEqual(text, read(rel), `the mutation changed ${rel}`)
    for (const suite of suites) {
      let failure = null
      try { await SUITES[suite](overrides) } catch (error) { failure = error }
      assert.ok(failure, `${suite} did not fail on the mutant`)
      assert.ok(failure instanceof assert.AssertionError, `${suite} failed with a crash, not an assertion (the mutant may be invalid): ${failure?.message?.split('\n')[0]}`)
      assert.match(failure.message, expect instanceof RegExp ? expect : expect[suite], `${suite} failed, but not on the intended assertion: ${failure.message.split('\n')[0].slice(0, 200)}`)
      mutantReport.push(`     ${suite}: ${failure.message.split('\n')[0].slice(0, 130)}`); caught++
    }
  })
  if (process.env.B3A_KEEP_GOING === '1') { try { await run(); console.log(mutantReport.slice(-1)[0]) } catch (error) { notCaught.push(name); console.log(`FAIL mutant: ${name}\n     ${String(error.message).split('\n')[0].slice(0, 300)}`) } } else { await run(); console.log(mutantReport.slice(-1)[0]) }
}
if (notCaught.length) { console.log(`\n${notCaught.length} mutant(s) not caught on the intended assertion`); process.exit(1) }
console.log('\nPL-70 B3a: the nine server consumers read DeckBinding behind STUDIO_DECK_BINDINGS_SHADOW_V1_ENABLED / STUDIO_DECK_BINDINGS_V1_ENABLED (default off, enforce needs WRITE); flags off, every touched module is the base commit\'s, byte for byte.')
console.log(`PASS: ${checks} checks passed, 0 failed (${MUTANTS.length} mutants, ${caught} mutant-suite failures, every one caught)`)
