// DECK-1 (25 Dec 2026): proof of NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED (the string "true", default off, build-time; the live-call speech routes read the same name from their environment).
// microsoft/mai-voice-2-flash ends on 31 Dec and the voices Ava and Andrew run on it. The architect's ruling: Ava and Andrew stay in the narration table only to PLAY what was recorded
// in them (their renderSpecHash must not move by a byte), no picker offers them, nothing new is recorded or spoken in them (the deck is told, and offered the successor for the whole
// deck), the live call speaks in the successors, one switch, and the pair is written in ONE place (lib/studio-voice-succession.ts).
//
//   A. The module: the switch (only the exact "true"), the table, the helpers, the provisional figures marked as not measured, no word on how a voice sounds.
//   B. The recordings: renderSpecHash of Ava and Andrew equals the literal computed from the base commit, with the switch off and on; their rows equal the base's rows; a recorded deck
//      is still found (findReadySegment, buildManifest, the render route's estimate and its nothing-left-to-record path).
//   C. The REAL narration routes, with fakes for the database, the bucket and the network: the voice list and PATCH, the sample clip, render and estimate, speak (announcement and answer).
//      With the switch on no request ever names mai-voice-2-flash or the old provider voices, in any path.
//   D. The REAL live-call speech module (router path and provider-adapter path): the default, Maya, Felix, a private companion's stored voice, a stale tab's old id, the successor's own id.
//      The call's lists show the successor's name for the old slot.
//   E. Flag off: the same scenarios on the base commit's files and on this tree give the same answers, the same requests and the same writes (unset, "false" and other spellings).
//   F. One place: the pair changed in lib/studio-voice-succession.ts only, and every path follows.
//   G. The sources: stripping gives the base's files byte for byte, every added line carries the marker, the gates, the picker's one button, .env.example, the registry, the scope, no secrets.
//   H. MUTANTS: every one must be caught.
//
//   node scripts/test-studio-voice-succession.mjs
//   VOICE_SUCCESSION_WHY=1 prints the check that caught each mutant.
//
// Offline: no network (the harness's host network guard is installed and every request goes to a recording fake), no database, no paid call. git is read for the base's files only.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import dns from 'node:dns'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import * as strip from './studio-voice-succession-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const release = installHostNetworkGuard(net, dns)
const guardedFetch = globalThis.fetch
let checks = 0
const ok = (condition, message) => { checks++; assert.ok(condition, message) }
const eq = (actual, expected, message) => { checks++; assert.deepEqual(actual, expected, message) }
const overlay = {} // the mutants put a changed text here
const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
const headSource = rel => (own(overlay, rel) ? overlay[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
const BASE = strip.VOICE_SUCCESSION_BASE_COMMIT
const hasBase = (() => { try { git('cat-file', '-e', `${BASE}^{commit}`); return true } catch { return false } })()
const baseCache = new Map()
const baseSource = rel => { if (!baseCache.has(rel)) baseCache.set(rel, git('show', `${BASE}:${rel}`)); return baseCache.get(rel) }
if (!hasBase) throw new Error(`the base commit ${BASE} is not in this clone; fetch it (this proof compares against it)`)

const FLAG = 'NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED'
const LIB = 'lib/studio-voice-succession.ts'
const ENV_EXAMPLE = '.env.example'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const OLD_MODEL = 'microsoft/mai-voice-2-flash'
const NEW_MODEL = 'microsoft/mai-voice-2.1-flash'
// Computed from the base commit's lib/narration/voices.ts and lib/narration/segments.ts (sha256 over id, model, providerVoice, format and RENDER_ENGINE_VERSION, NUL-joined, 32 hex).
const AVA_SPEC_HASH = '988e4e51b0f8728c22e2211f812ab0d4'
const ANDREW_SPEC_HASH = '1d1e9a132e68a4283218820cac09e43d'
const PAIR = { ava: { id: 'harper', name: 'Harper' }, andrew: { id: 'ethan', name: 'Ethan' } }
const providerVoiceOf = name => `en-US-${name}:MAI-Voice-2.1-Flash`
const SPELLINGS = [['unset', {}], ['false', { [FLAG]: 'false' }], ['TRUE', { [FLAG]: 'TRUE' }], ['1', { [FLAG]: '1' }], [' true', { [FLAG]: ' true' }], ['yes', { [FLAG]: 'yes' }], ['empty', { [FLAG]: '' }]]
const ON = { [FLAG]: 'true' }
// Placeholders, not keys: the code under test only checks that a value is there. Every request goes to the recording fake.
const NARRATION_ENV = { OPENROUTER_API_KEY: 'placeholder-not-a-key' }
const CALL_ENV = { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', MODEL_ROUTER_URL: 'https://router.invalid', MODEL_ROUTER_STUDIO_KEY: 'placeholder-not-a-key' }
const ADAPTER_ENV = { ...CALL_ENV, STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true' }

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// A loader: TypeScript transpiled to CommonJS, run with a fake process (its own env); '@/x' and relative ids resolve inside the repo; stubs stand in for the database, the bucket,
// auth and Next. `source(rel)` is this tree (with the mutants' overlay) or the base commit.
const compiled = new Map()
function compile(text, fileName) {
  const key = crypto.createHash('sha256').update(fileName).update('\0').update(text).digest('hex')
  if (compiled.has(key)) return compiled.get(key)
  const out = ts.transpileModule(text, { fileName, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, isolatedModules: true } })
  const errors = (out.diagnostics ?? []).filter(item => item.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw new Error(`${fileName} does not transpile: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  compiled.set(key, out.outputText)
  return out.outputText
}
const exists = rel => own(overlay, rel) || fs.existsSync(path.join(root, rel))
function makeLoader({ source, env, stubs = {} }) {
  const cache = new Map()
  const proc = { env: { ...env }, nextTick: process.nextTick, hrtime: process.hrtime, versions: process.versions, platform: process.platform, emitWarning: () => {} }
  const resolve = (from, id) => {
    let rel
    if (id.startsWith('@/')) rel = id.slice(2)
    else if (id.startsWith('./') || id.startsWith('../')) rel = path.posix.normalize(path.posix.join(path.posix.dirname(from), id))
    else return { bare: id }
    for (const ext of ['', '.ts', '.tsx', '/index.ts']) if (exists(rel + ext) && /\.[cm]?[jt]sx?$/.test(rel + ext)) return { rel: rel + ext, key: rel.replace(/\.(ts|tsx)$/, '') }
    return { rel: `${rel}.ts`, key: rel, missing: true }
  }
  const real = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const code = compile(source(rel), rel)
    new Function('require', 'module', 'exports', 'process', code)(id => requireFrom(rel, id), module, module.exports, proc)
    return module.exports
  }
  const stubbed = new Map()
  const fromStub = key => {
    if (!stubbed.has(key)) stubbed.set(key, typeof stubs[key] === 'function' ? stubs[key](real) : stubs[key])
    return stubbed.get(key)
  }
  function requireFrom(from, id) {
    if (own(stubs, id)) return fromStub(id)
    const where = resolve(from, id)
    if (where.bare) {
      if (id.startsWith('node:') || ['crypto', 'buffer', 'path'].includes(id)) return require(id)
      if (id === 'react' || id === 'react/jsx-runtime') return require(id)
      throw new Error(`${from} asks for ${id}, which this proof does not provide`)
    }
    if (own(stubs, where.key)) return fromStub(where.key)
    if (where.missing) throw new Error(`${from} asks for ${id}: no such file`)
    return real(where.rel)
  }
  return { load: real, env: proc.env }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// The fake world: one deck (slug deck-1, session s1, presentation p1, user u1), its stored voice, the ledger, the bucket, and every request that leaves the code.
const SLIDES = [
  { slide_id: 'a', script: 'Revenue grew by twelve percent this year.', script_compressed: 'Revenue grew twelve percent.' },
  { slide_id: 'b', script: 'Costs stayed flat while headcount rose.', script_compressed: 'Costs stayed flat.' },
]
const CLOSING = 'Thank you for listening.'
const ANSWER = 'The margin rose by four points in the third quarter, mostly from pricing.'
class NextResponse {
  constructor(body, init = {}) { this.status = init.status ?? 200; this.headers = new Headers(init.headers ?? {}); this.rawBody = body ?? null; this.jsonBody = undefined }
  static json(body, init = {}) { const response = new NextResponse(null, init); response.jsonBody = body === undefined ? null : JSON.parse(JSON.stringify(body)); return response }
}
function makeWorld(options = {}) {
  return {
    sessionVoice: options.sessionVoice ?? null,
    segments: (options.segments ?? []).map(row => ({ ...row })),
    media: new Map(options.media ?? []),
    requests: [],
    puts: [],
    upserts: [],
    debits: [],
  }
}
function fakeFetch(world) {
  return async (url, init = {}) => {
    const body = typeof init.body === 'string' ? init.body : null
    world.requests.push({ url: String(url), body })
    if (String(url).includes('/generation')) return new Response(JSON.stringify({ data: { total_cost: 0.0004 } }), { status: 200, headers: { 'content-type': 'application/json' } })
    return new Response(new Uint8Array(900).fill(7), { status: 200, headers: { 'content-type': 'audio/mpeg', 'x-generation-id': 'gen-test' } })
  }
}
function narrationStubs(world) {
  const matches = (row, where) => Object.entries(where).every(([key, value]) => row[key] === value)
  const prisma = {
    user: { findUnique: async () => ({ id: 'u1', email: 'someone@example.invalid' }) },
    publishedDeck: {
      findUnique: async () => ({
        id: 'd1', userId: 'u1', sessionId: 's1', narrationEnabled: true, narrationClosingScript: CLOSING, session: { finalPresentationId: 'p1' },
        revokedAt: null, visibility: 'public', passcodeHash: null, qaDailyCap: 100, qaMonthlyCap: 1000, qaVisitorBurstLimit: 10, qaVisitorDailyLimit: 50,
      }),
    },
    mediaSegment: {
      findFirst: async ({ where }) => world.segments.find(row => matches(row, where)) ?? null,
      findMany: async ({ where }) => world.segments.filter(row => matches(row, where)),
      upsert: async args => { world.upserts.push({ status: args.create?.status ?? args.update?.status ?? null, renderSpecHash: args.create?.renderSpecHash ?? null, assetPath: args.create?.assetPath ?? null }); return {} },
    },
    deckQuestion: { findFirst: async () => ({ aiAnswer: ANSWER, ownerAnswer: null, status: 'answered' }) },
    $queryRaw: async () => [{ narration_voice_id: world.sessionVoice }],
    $executeRaw: async (_strings, id) => { world.sessionVoice = id; return 1 },
  }
  class InsufficientFundsError extends Error {}
  class ServiceUrlConfigError extends Error {}
  return {
    'next/server': { NextResponse, NextRequest: class {} },
    'next/headers': { cookies: async () => ({ get: () => undefined }) },
    'next-auth': { getServerSession: async () => ({ user: { email: 'someone@example.invalid', id: 'u1' } }) },
    '@supabase/supabase-js': { createClient: () => { throw new Error('no database in this proof') } },
    'lib/auth-options': { authOptions: {} },
    'lib/prisma': { prisma },
    'lib/service-url': { ServiceUrlConfigError, inspectServiceUrl: () => ({ ok: false, reason: 'not used in this proof' }) },
    'lib/layout-service-client': { getLayoutServiceUrl: () => 'https://layout.invalid', getPresentation: async () => ({ slides: SLIDES }) },
    'lib/wallet': { InsufficientFundsError, debitWallet: async args => { world.debits.push({ amountCents: args.amountCents, reason: args.reason, voice: args.metadata?.voice ?? null }) } },
    'lib/studio-deck-bindings': { resolveAuthoritativeSlotPresentationId: async () => 'p1' },
    'lib/publish/passcode': { unlockCookieName: slug => `unlock-${slug}`, verifyUnlockCookie: () => true },
    'lib/publish/qa-limits': { clientIpFrom: () => '203.0.113.9', evaluateLimits: () => ({ allowed: true }), hashAskerIp: () => 'ip-hash', IP_BURST_WINDOW_MS: 60000, startOfUtcDay: d => d, startOfUtcMonth: d => d },
    'lib/api-hardening': real => ({ ...real('lib/api-hardening-core.ts'), requireApprovedUser: async () => null, countRateEvents: async () => 0, recordRateEvent: async () => {} }),
    'lib/narration/media-store': real => ({
      ...real('lib/narration/media-store.ts'),
      getMedia: async where => world.media.get(where) ?? null,
      putMedia: async (where, body, contentType) => { world.media.set(where, { body, contentType }); world.puts.push(where); return { ok: true } },
      mediaStoreStatus: async () => ({ ok: true }),
    }),
  }
}
async function quietly(fn) {
  const saved = { error: console.error, info: console.info, warn: console.warn, log: console.log }
  console.error = console.info = console.warn = console.log = () => {}
  try { return await fn() } finally { Object.assign(console, saved) }
}
async function withFetch(world, fn) {
  globalThis.fetch = fakeFetch(world)
  try { return await quietly(fn) } finally { globalThis.fetch = guardedFetch }
}
async function outcome(response) {
  const raw = response.rawBody
  return {
    status: response.status,
    json: response.jsonBody ?? null,
    audioBytes: raw ? Buffer.from(raw).byteLength : 0,
    contentType: response.headers.get('content-type'),
    source: response.headers.get('x-sample-source'),
  }
}
const recordOf = (world, result) => ({ ...result, requests: world.requests.map(r => ({ url: r.url, body: r.body })), puts: [...world.puts], upserts: world.upserts, debits: world.debits, sessionVoice: world.sessionVoice })

/** One narration scenario on `source` with `env`: returns what the route answered and everything it did. */
async function narration(source, env, world, run) {
  const loader = makeLoader({ source, env: { ...NARRATION_ENV, ...env }, stubs: narrationStubs(world) })
  const result = await withFetch(world, () => run(loader))
  return recordOf(world, result)
}
const voiceGet = loader => loader.load('app/api/narration/voice/route.ts').GET({ url: 'https://studio.invalid/api/narration/voice?sessionId=s1' }).then(outcome)
const voicePatch = voiceId => loader => loader.load('app/api/narration/voice/route.ts').PATCH({ json: async () => ({ sessionId: 's1', voiceId }) }).then(outcome)
const sample = voiceId => loader => loader.load('app/api/narration/voice/sample/[voiceId]/route.ts').GET({}, { params: Promise.resolve({ voiceId }) }).then(outcome)
const render = estimate => loader => loader.load('app/api/narration/render/route.ts').POST({ json: async () => ({ slug: 'deck-1', estimate }) }).then(outcome)
const speak = kind => loader => loader.load('app/api/narration/speak/route.ts').POST({ json: async () => ({ slug: 'deck-1', kind, questionId: 'q1' }), headers: new Headers() }).then(outcome)

/** What a recorded deck holds in the ledger and the bucket for `voiceId` (the same paths and hashes the real code computes). */
function recordedDeck(source, voiceId) {
  const loader = makeLoader({ source, env: NARRATION_ENV, stubs: narrationStubs(makeWorld()) })
  const { getVoice } = loader.load('lib/narration/voices.ts')
  const segments = loader.load('lib/narration/segments.ts')
  const voice = getVoice(voiceId)
  const rows = []
  for (const slide of SLIDES) for (const [variant, script] of [['full', slide.script], ['compressed', slide.script_compressed]]) {
    rows.push({ id: `${slide.slide_id}-${variant}`, presentationId: 'p1', slideId: slide.slide_id, variant, scriptHash: segments.scriptHash(script), renderSpecHash: segments.renderSpecHash(voice), kind: 'audio', status: 'ready', durationMs: 3000 })
  }
  rows.push({ id: 'closing', presentationId: 'p1', slideId: '__closing__', variant: 'closing', scriptHash: segments.scriptHash(CLOSING), renderSpecHash: segments.renderSpecHash(voice), kind: 'audio', status: 'ready', durationMs: 2000 })
  return rows
}
/** The bucket paths of a stored sample clip, a stored announcement and a stored spoken answer for `voiceId`. */
function storedPaths(source, voiceId) {
  const loader = makeLoader({ source, env: NARRATION_ENV, stubs: narrationStubs(makeWorld()) })
  const { getVoice } = loader.load('lib/narration/voices.ts')
  const store = loader.load('lib/narration/media-store.ts')
  const spoken = loader.load('lib/narration/spoken.ts')
  const core = loader.load('lib/api-hardening-core.ts')
  const sampleText = /const SAMPLE_TEXT =\n([\s\S]*?);\n/.exec(source('app/api/narration/voice/sample/[voiceId]/route.ts'))[1]
  const SAMPLE_TEXT = new Function(`return (${sampleText})`)()
  const voice = getVoice(voiceId)
  const key = text => store.contentKey({ text, model: voice.model, providerVoice: voice.providerVoice })
  return {
    sample: store.voiceSamplePath(voice.id, key(SAMPLE_TEXT), 'mp3'),
    announcement: `spoken/running-long/${voice.id}.${key(spoken.RUNNING_LONG_LINE)}.mp3`,
    answer: core.spokenAnswerCachePath(voice.id, key(spoken.spokenPrecis(ANSWER)), 'mp3'),
  }
}
const clip = () => ({ body: Buffer.alloc(1200, 3), contentType: 'audio/mpeg' })

/** The live call's speech route: the REAL module, its request, a recording fetch. `adapter` takes the provider-adapter path. */
async function liveSpeak(source, env, voice, adapter = false) {
  const full = { ...(adapter ? ADAPTER_ENV : CALL_ENV), ...env }
  const loader = makeLoader({ source, env: full })
  const router = loader.load('lib/server/studio-voice-router.ts')
  const world = makeWorld()
  const request = new Request('https://studio.invalid/api/studio/voice/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(voice === undefined ? { text: 'Hello there.' } : { text: 'Hello there.', voice }) })
  const response = await quietly(() => router.handleSpeak(request, { env: full, fetch: fakeFetch(world), userId: async () => 'u1', log: () => {} }))
  const sent = world.requests.map(r => JSON.parse(r.body))
  return { status: response.status, error: response.status === 200 ? null : await response.json(), sent: sent.map(b => ({ model: b.model, voice: b.voice, input: b.input })) }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// A. The module.
function loadLib(env = ON, source = headSource) { return makeLoader({ source, env }).load(LIB) }
function moduleSuite(pair) {
  for (const [name, env] of SPELLINGS) eq(loadLib(env).STUDIO_VOICE_SUCCESSION_ENABLED, false, `the switch is off when ${FLAG} is ${name}`)
  eq(loadLib(ON).STUDIO_VOICE_SUCCESSION_ENABLED, true, 'the switch is on for the exact "true"')
  const lib = loadLib(ON)
  for (const [name, env] of SPELLINGS) eq(lib.voiceSuccessionOn(env), false, `voiceSuccessionOn is off for ${name}`)
  eq(lib.voiceSuccessionOn(ON), true, 'voiceSuccessionOn is on for "true"')
  eq(lib.voiceSuccessionOn(null), false, 'voiceSuccessionOn of nothing is off')
  eq(lib.VOICE_SUCCESSION_FLAG, FLAG, 'the flag name')
  eq(lib.SUCCESSOR_MODEL, NEW_MODEL, 'the successors run on mai-voice-2.1-flash')
  eq(lib.VOICE_SUCCESSORS.map(s => [s.retiredId, s.id, s.name]), [['ava', pair.ava.id, pair.ava.name], ['andrew', pair.andrew.id, pair.andrew.name]], 'the table: old id -> new id')
  for (const s of lib.VOICE_SUCCESSORS) {
    ok(s.id !== s.retiredId, `${s.id}: a new voice has an id of its own`)
    eq(s.provisionalFigures.measured, false, `${s.id}: its figures are marked as not measured`)
    ok(/not measured/i.test(s.description), `${s.id}: the picker's words say the figures are not measured`)
    ok(!/\b(he|she|his|her|male|female|man|woman|masculine|feminine|similar|sounds like|like (ava|andrew))\b/i.test(`${s.description} ${s.short} ${s.trait}`), `${s.id}: no gender and no likeness is written as a fact`)
  }
  eq(lib.successorOf('ava'), pair.ava.id, 'successorOf ava'); eq(lib.successorOf('andrew'), pair.andrew.id, 'successorOf andrew')
  for (const other of ['alloy', 'heart', pair.ava.id, '', 'Ava', 'toString', '__proto__']) eq(lib.successorOf(other), other, `successorOf passes ${JSON.stringify(other)} through`)
  for (const other of [undefined, null, 7, {}]) eq(lib.successorOf(other), other, `successorOf passes a ${typeof other} through`)
  eq([lib.isRetiredVoice('ava'), lib.isRetiredVoice('andrew'), lib.isRetiredVoice('alloy'), lib.isRetiredVoice(pair.ava.id), lib.isRetiredVoice('constructor')], [true, true, false, false, false], 'isRetiredVoice')
  eq(lib.offeredVoices([{ id: 'alloy' }, { id: 'ava' }, { id: 'andrew' }, { id: pair.ava.id }]).map(v => v.id), ['alloy', pair.ava.id], 'offeredVoices keeps the order and drops the retired')
  eq(lib.successorNarrationVoices().map(v => [v.id, v.model, v.providerVoice, v.responseFormat]), [[pair.ava.id, NEW_MODEL, providerVoiceOf(pair.ava.name), 'mp3'], [pair.andrew.id, NEW_MODEL, providerVoiceOf(pair.andrew.name), 'mp3']], 'the narration rows of the successors')
  eq(lib.successorSpeechVoices(), { [pair.ava.id]: { model: NEW_MODEL, providerVoice: providerVoiceOf(pair.ava.name) }, [pair.andrew.id]: { model: NEW_MODEL, providerVoice: providerVoiceOf(pair.andrew.name) } }, 'the call speech entries of the successors')
  eq(lib.retiredVoiceReport('ava'), { id: 'ava', name: 'Ava', retired: true, successor: { id: pair.ava.id, name: pair.ava.name } }, 'the report for Ava')
  eq(lib.retiredVoiceReport('alloy'), null, 'no report for a voice that is not retired')
  ok(lib.retiredVoiceMessage('andrew', 'record').includes(pair.andrew.name) && lib.retiredVoiceMessage('andrew', 'record').includes('whole deck'), 'the record message names the successor and the whole deck')
  eq(lib.retiredVoiceMessage('alloy', 'record'), '', 'no message for a voice that is not retired')
  eq(lib.liveCallVoiceLabel('ava', 'Ava — Clear, bright'), `${pair.ava.name} — New voice`, 'liveCallVoiceLabel of an old slot')
  eq(lib.liveCallVoiceLabel('alloy', 'Alloy — Warm, even'), 'Alloy — Warm, even', 'liveCallVoiceLabel of another voice')
  eq(lib.successorSampleUrl('andrew'), `/api/narration/voice/sample/${pair.andrew.id}`, 'the successor sample url'); eq(lib.successorSampleUrl('alloy'), null, 'no successor sample for alloy')
  ok(!/^\s*import\s/m.test(headSource(LIB)) && !/\brequire\(/.test(headSource(LIB)), 'the module is import-free')
  ok(/process\.env\.NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED === 'true'/.test(headSource(LIB)), 'the switch is the literal process.env expression (put in the client build by Next)')
}

// B. The recordings.
async function recordingsSuite(env, label) {
  for (const [source, which] of [[headSource, 'this tree'], ...(label === 'off' ? [[baseSource, 'base']] : [])]) {
    const loader = makeLoader({ source, env: { ...NARRATION_ENV, ...env }, stubs: narrationStubs(makeWorld()) })
    const { getVoice, isKnownVoiceId } = loader.load('lib/narration/voices.ts')
    const { renderSpecHash } = loader.load('lib/narration/segments.ts')
    eq(renderSpecHash(getVoice('ava')), AVA_SPEC_HASH, `${which}, switch ${label}: Ava's renderSpecHash is the base's`)
    eq(renderSpecHash(getVoice('andrew')), ANDREW_SPEC_HASH, `${which}, switch ${label}: Andrew's renderSpecHash is the base's`)
    ok(isKnownVoiceId('ava') && isKnownVoiceId('andrew'), `${which}, switch ${label}: Ava and Andrew are still known (their recordings play)`)
  }
  const head = makeLoader({ source: headSource, env: { ...NARRATION_ENV, ...env }, stubs: narrationStubs(makeWorld()) }).load('lib/narration/voices.ts')
  const base = makeLoader({ source: baseSource, env: NARRATION_ENV, stubs: narrationStubs(makeWorld()) }).load('lib/narration/voices.ts')
  for (const id of ['ava', 'andrew']) eq(head.getVoice(id), base.getVoice(id), `switch ${label}: the ${id} row equals the base's, field for field`)
  eq(head.NARRATION_VOICES.slice(0, base.NARRATION_VOICES.length), base.NARRATION_VOICES, `switch ${label}: the base's rows come first, unchanged`)
  // A recorded deck is still found: the ledger rows the base wrote, read by this tree.
  const rows = recordedDeck(baseSource, 'ava')
  const world = makeWorld({ sessionVoice: 'ava', segments: rows })
  const loader = makeLoader({ source: headSource, env: { ...NARRATION_ENV, ...env }, stubs: narrationStubs(world) })
  const segments = loader.load('lib/narration/segments.ts')
  ok(await segments.findReadySegment({ presentationId: 'p1', slideId: 'a', variant: 'full', script: SLIDES[0].script, voiceId: 'ava' }), `switch ${label}: findReadySegment finds the base's Ava recording`)
  const manifest = await loader.load('lib/narration/manifest.ts').buildManifest('p1', SLIDES, 'ava')
  eq([manifest.voiceId, manifest.missing, manifest.closing !== null], ['ava', 0, true], `switch ${label}: buildManifest finds every recorded Ava segment and the closing`)
}

// C + D. The routes and the call, switch on.
async function onSuite(pair, source = headSource) {
  const sentOnTheWire = []
  const note = record => { for (const r of record.requests) sentOnTheWire.push(r.body ?? ''); return record }

  // The voice list and PATCH.
  let r = note(await narration(source, ON, makeWorld({ sessionVoice: 'ava' }), voiceGet))
  const ids = r.json.voices.map(v => v.id)
  ok(!ids.includes('ava') && !ids.includes('andrew'), 'GET: the picker is not offered Ava or Andrew')
  ok(ids.includes(pair.ava.id) && ids.includes(pair.andrew.id) && ids.includes('alloy'), 'GET: the successors are offered as voices of their own, with the others')
  eq([r.json.selectedVoiceId, r.json.effectiveVoiceId], ['ava', 'ava'], 'GET: a deck on Ava is reported as on Ava (nothing is rewritten)')
  eq(r.json.retiredVoice, { id: 'ava', name: 'Ava', retired: true, successor: { id: pair.ava.id, name: pair.ava.name } }, 'GET: the deck on a retired voice is told so, with its name and the successor')
  const offered = r.json.voices.find(v => v.id === pair.ava.id)
  eq(offered.sampleUrl, `/api/narration/voice/sample/${pair.ava.id}`, 'GET: the successor has its own sample')
  r = await narration(source, ON, makeWorld({ sessionVoice: 'alloy' }), voiceGet)
  eq(r.json.retiredVoice, null, 'GET: a deck on another voice has no retired note')
  r = await narration(source, ON, makeWorld({ sessionVoice: 'andrew' }), voicePatch('ava'))
  eq([r.status, r.json.code, r.json.successor, r.sessionVoice], [400, 'voice_retired', { id: pair.ava.id, name: pair.ava.name }, 'andrew'], 'PATCH: choosing a retired voice is refused with its successor, nothing written')
  ok(/no longer available/.test(r.json.error) && r.json.error.includes(pair.ava.name), 'PATCH: the refusal says so in plain words')
  r = await narration(source, ON, makeWorld({ sessionVoice: 'ava' }), voicePatch(pair.ava.id))
  eq([r.status, r.json.selectedVoiceId, r.sessionVoice], [200, pair.ava.id, pair.ava.id], 'PATCH: the whole deck moves to the successor in one write')

  // The sample clip.
  const avaPaths = storedPaths(source, 'ava')
  r = note(await narration(source, ON, makeWorld({ media: [[avaPaths.sample, clip()]] }), sample('ava')))
  eq([r.status, r.source, r.requests.length], [200, 'bucket', 0], 'sample: a stored Ava clip still plays, nothing is paid for')
  r = note(await narration(source, ON, makeWorld(), sample('andrew')))
  eq([r.status, r.json?.code, r.json?.successor?.id, r.requests.length, r.puts.length], [410, 'voice_retired', pair.andrew.id, 0, 0], 'sample: no new clip of a retired voice, the successor is named')
  r = note(await narration(source, ON, makeWorld(), sample(pair.ava.id)))
  eq([r.status, r.requests.length, JSON.parse(r.requests[0].body).model, JSON.parse(r.requests[0].body).voice], [200, 1, NEW_MODEL, providerVoiceOf(pair.ava.name)], 'sample: the successor renders on the new model with its provider voice')

  // Render and estimate.
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'ava' }), render(true)))
  eq([r.status, r.json.toRender, r.json.voiceRetired?.successor?.id, r.json.voiceRetired?.retired, r.requests.length], [200, 5, pair.ava.id, true, 0], 'estimate: free, and it says the deck voice is retired, with the successor')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'ava' }), render(false)))
  eq([r.status, r.json.code, r.json.successor, r.json.toRender], [409, 'voice_retired', { id: pair.ava.id, name: pair.ava.name }, 5], 'render: a retired voice with something to record is refused with status, code and successor')
  eq([r.requests.length, r.puts.length, r.upserts.length, r.debits.length], [0, 0, 0, 0], 'render: refused BEFORE any paid call: nothing requested, stored, written or charged')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'andrew', segments: recordedDeck(baseSource, 'andrew') }), render(false)))
  eq([r.status, r.json.rendered, r.json.reused, r.requests.length, r.debits.length], [200, 0, 5, 0, 0], 'render: a deck fully recorded in Andrew has nothing to record and goes on as before')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'andrew', segments: recordedDeck(baseSource, 'andrew') }), render(true)))
  eq([r.status, r.json.toRender, r.json.alreadyRendered], [200, 0, 5], 'estimate: a deck recorded in Andrew still finds all its recordings')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: pair.andrew.id }), render(false)))
  const bodies = r.requests.filter(x => x.body).map(x => JSON.parse(x.body))
  eq([r.status, r.json.rendered, bodies.length, [...new Set(bodies.map(b => b.model))], [...new Set(bodies.map(b => b.voice))]], [200, 5, 5, [NEW_MODEL], [providerVoiceOf(pair.andrew.name)]], 'render: the successor records the whole deck on the new model')
  ok(r.upserts.every(u => u.renderSpecHash && u.renderSpecHash !== ANDREW_SPEC_HASH && u.renderSpecHash !== AVA_SPEC_HASH), 'render: the successor writes recordings of its own (never under the old hash)')
  eq(r.debits.length, 1, 'render: the successor recording is charged once, as before')

  // Speak: the published deck's announcement and answers.
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'ava', media: [[avaPaths.announcement, clip()]] }), speak('announcement')))
  eq([r.status, r.audioBytes, r.requests.length], [200, 1200, 0], 'speak: a stored Ava announcement still plays')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'ava' }), speak('announcement')))
  eq([r.status, r.requests.length, r.puts.length], [502, 0, 0], 'speak: no stored Ava announcement: no call to the dead model (the viewer shows its notice, as for any failed line)')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'ava', media: [[avaPaths.answer, clip()]] }), speak('answer')))
  eq([r.status, r.audioBytes, r.requests.length], [200, 1200, 0], 'speak: a stored Ava answer still plays (read even with the hardening switch off)')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: 'andrew' }), speak('answer')))
  eq([r.status, r.json.error, r.json.code, r.requests.length], [409, 'This voice does not speak answers', 'voice_retired', 0], 'speak: no stored answer: the written answer stands, as for a voice that does not speak answers')
  r = note(await narration(source, ON, makeWorld({ sessionVoice: pair.ava.id }), speak('answer')))
  eq([r.status, JSON.parse(r.requests[0].body).model, JSON.parse(r.requests[0].body).voice], [200, NEW_MODEL, providerVoiceOf(pair.ava.name)], 'speak: a deck on the successor speaks its answers on the new model')
  // The synthesise guard itself (every paid narration call passes through it).
  const guardWorld = makeWorld()
  const guardLoader = makeLoader({ source, env: { ...NARRATION_ENV, ...ON }, stubs: narrationStubs(guardWorld) })
  const tts = guardLoader.load('lib/narration/tts.ts')
  let refused = null
  await withFetch(guardWorld, async () => { try { await tts.synthesize('Hello.', 'ava') } catch (error) { refused = error } })
  ok(refused && refused.name === 'SynthesisError' && guardWorld.requests.length === 0, 'synthesize: a retired voice is refused before any request')

  // D. The live call.
  const profile = makeLoader({ source, env: { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true' } }).load('lib/studio-voice-presenter-profile.ts')
  const storage = new Map()
  const fakeStorage = { getItem: k => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: k => storage.delete(k) }
  ok(profile.writeStoredCompanionVoice(fakeStorage, 'my-companion-7', 'andrew'), 'a private companion stored with Andrew (as an old tab wrote it)')
  const cases = [
    ['the call default (no voice sent)', undefined, pair.ava],
    ['Maya (stock, ava)', profile.resolveCompanionVoiceId({ enabled: true, companionId: 'maya' }), pair.ava],
    ['Felix (stock, andrew)', profile.resolveCompanionVoiceId({ enabled: true, companionId: 'felix' }), pair.andrew],
    ['a private companion whose stored voice is andrew', profile.resolveCompanionVoiceId({ enabled: true, companionId: 'my-companion-7', userPickedVoiceId: profile.readStoredCompanionVoice(fakeStorage, 'my-companion-7') }), pair.andrew],
    ['a private companion whose profile says ava', profile.resolveCompanionVoiceId({ enabled: true, companionId: 'my-companion-8', companionPresenterProfile: { voice_id: 'ava' } }), pair.ava],
    ['a stale tab sending ava', 'ava', pair.ava],
    ["the successor's own id", pair.andrew.id, pair.andrew],
  ]
  for (const adapter of [false, true]) {
    const via = adapter ? 'adapter' : 'router'
    for (const [name, voice, expected] of cases) {
      const said = await liveSpeak(source, ON, voice, adapter)
      for (const body of said.sent) sentOnTheWire.push(JSON.stringify(body))
      eq([said.status, said.sent], [200, [{ model: NEW_MODEL, voice: providerVoiceOf(expected.name), input: 'Hello there.' }]], `call (${via}): ${name} speaks as ${expected.name} on the new model`)
    }
    const alloy = await liveSpeak(source, ON, 'alloy', adapter)
    eq([alloy.status, alloy.sent.map(b => b.voice)], [200, ['alloy']], `call (${via}): Alloy is untouched`)
    const unknown = await liveSpeak(source, ON, 'nobody', adapter)
    eq([unknown.status, unknown.sent.length], [400, 0], `call (${via}): an unknown voice is still refused`)
  }
  // The provider adapter on its own (the route maps first; the adapter maps too, for any other caller).
  for (const [old, expected] of [['ava', pair.ava], ['andrew', pair.andrew]]) {
    const world = makeWorld()
    const adapterModule = makeLoader({ source, env: { ...ADAPTER_ENV, ...ON } }).load('lib/server/studio-voice-provider-adapter.ts')
    const response = await quietly(() => adapterModule.getVoiceSpeechProviderAdapter().speak({ text: 'Hello there.', voiceId: old, userId: 'u1', traceId: null }, { env: { ...ADAPTER_ENV, ...ON }, fetch: fakeFetch(world), log: () => {} }))
    const sent = world.requests.map(x => JSON.parse(x.body))
    for (const body of sent) sentOnTheWire.push(JSON.stringify(body))
    eq([response.status, sent.map(b => [b.model, b.voice])], [200, [[NEW_MODEL, providerVoiceOf(expected.name)]]], `call adapter called directly with ${old}: speaks as ${expected.name}`)
  }
  // The call's lists: the old slot is shown, and heard, as its successor.
  const lib = loadLib(ON, source)
  const cc = makeLoader({ source, env: {} }).load('lib/studio-voice-call-cc.ts')
  const companions = makeLoader({ source, env: {} }).load('lib/studio-profile-companions.ts')
  const shown = {
    stage: lib.liveCallVoiceEntries(profile.VOICE_PROFILE_CHOICES, s => ({ label: s.name, description: s.short })).map(c => [c.id, c.label]),
    menu: lib.liveCallVoiceEntries(cc.VOICE_CALL_MENU_VOICES, s => ({ name: s.name, trait: s.trait })).map(c => [c.id, c.name]),
    profile: lib.liveCallVoiceEntries(companions.PROFILE_VOICE_OPTIONS, s => ({ name: s.name, label: `${s.name} — ${s.short}` })).map(c => [c.id, c.label]),
  }
  eq(shown.stage, [['ava', pair.ava.name], ['andrew', pair.andrew.name], ['alloy', 'Alloy']], 'call stage menu: the old slots show the successors')
  eq(shown.menu, [['ava', pair.ava.name], ['andrew', pair.andrew.name], ['alloy', 'Alloy']], 'call companion menu: the old slots show the successors')
  eq(shown.profile, [['andrew', `${pair.andrew.name} — New voice`], ['ava', `${pair.ava.name} — New voice`], ['alloy', 'Alloy — Warm, even']], 'profile voice picker: the old slots show the successors')
  ok(!JSON.stringify(shown).match(/"(Ava|Andrew)\b/), 'no call list shows Ava or Andrew by name')

  // Across every path above: nothing named the retiring model or the old provider voices.
  ok(sentOnTheWire.length >= 20, `requests were really made in this suite (${sentOnTheWire.length})`)
  ok(sentOnTheWire.every(body => !body.includes('mai-voice-2-flash') && !body.includes('AvaNeural') && !body.includes('AndrewNeural')), 'switch on: no request in any path names mai-voice-2-flash or the old provider voices')
}

// E. Flag off: base and this tree answer the same, request the same and write the same.
function offScenarios() {
  const paths = voice => storedPaths(baseSource, voice)
  return [
    ['GET on ava', () => makeWorld({ sessionVoice: 'ava' }), voiceGet],
    ['GET on nothing', () => makeWorld(), voiceGet],
    ['PATCH ava', () => makeWorld({ sessionVoice: 'alloy' }), voicePatch('ava')],
    ['PATCH harper', () => makeWorld({ sessionVoice: 'alloy' }), voicePatch('harper')],
    ['sample ava, stored', () => makeWorld({ media: [[paths('ava').sample, clip()]] }), sample('ava')],
    ['sample ava, not stored', () => makeWorld(), sample('ava')],
    ['sample harper', () => makeWorld(), sample('harper')],
    ['estimate ava', () => makeWorld({ sessionVoice: 'ava' }), render(true)],
    ['render ava', () => makeWorld({ sessionVoice: 'ava' }), render(false)],
    ['render andrew, recorded', () => makeWorld({ sessionVoice: 'andrew', segments: recordedDeck(baseSource, 'andrew') }), render(false)],
    ['announcement ava, not stored', () => makeWorld({ sessionVoice: 'ava' }), speak('announcement')],
    ['announcement ava, stored', () => makeWorld({ sessionVoice: 'ava', media: [[paths('ava').announcement, clip()]] }), speak('announcement')],
    ['answer ava', () => makeWorld({ sessionVoice: 'ava' }), speak('answer')],
    ['answer andrew, stored', () => makeWorld({ sessionVoice: 'andrew', media: [[paths('andrew').answer, clip()]] }), speak('answer')],
  ]
}
async function offSuite(source = headSource, spellings = SPELLINGS) {
  let compared = 0
  for (const [spelling, env] of spellings) {
    for (const [name, world, run] of offScenarios()) {
      const base = await narration(baseSource, env, world(), run)
      const head = await narration(source, env, world(), run)
      eq(head, base, `switch ${spelling}: ${name}: this tree answers, requests and writes as the base`)
      compared++
    }
    for (const adapter of [false, true]) for (const voice of [undefined, 'ava', 'andrew', 'alloy', 'harper']) {
      eq(await liveSpeak(source, env, voice, adapter), await liveSpeak(baseSource, env, voice, adapter), `switch ${spelling}: call (${adapter ? 'adapter' : 'router'}) voice ${voice}: as the base`)
      compared++
    }
    if (spelling === 'unset') {
      const base = await narration(baseSource, env, makeWorld({ sessionVoice: 'ava' }), render(false))
      ok(base.requests.some(r => (r.body ?? '').includes(OLD_MODEL)), 'control: the base (and this tree, switch off) does call mai-voice-2-flash for Ava, so the switch-on proof is not vacuous')
    }
  }
  // The exported values of the touched modules, switch off.
  for (const [spelling, env] of spellings) {
    const pick = source2 => {
      const loader = makeLoader({ source: source2, env: { ...NARRATION_ENV, ...env }, stubs: narrationStubs(makeWorld()) })
      const voices = loader.load('lib/narration/voices.ts')
      const router = makeLoader({ source: source2, env: { ...CALL_ENV, ...env } }).load('lib/server/studio-voice-router.ts')
      return { voices: voices.NARRATION_VOICES, known: ['ava', 'andrew', 'alloy', 'harper', 'ethan', 'x'].map(voices.isKnownVoiceId), get: ['harper', 'x'].map(id => voices.getVoice(id).id), table: router.VOICE_TTS_VOICES, def: router.VOICE_TTS_DEFAULT, body: router.buildSpeakBody('Hi.', 'ava') }
    }
    eq(pick(source), pick(baseSource), `switch ${spelling}: the touched modules export the base's values`)
    compared++
  }
  return compared
}

// G. The sources.
function sourcesSuite() {
  const readHead = rel => headSource(rel)
  for (const rel of [...strip.VOICE_SUCCESSION_FILES, REGISTRY, 'package.json', ENV_EXAMPLE]) {
    eq(strip.stripVoiceSuccession(rel, readHead(rel)), baseSource(rel), `stripping gives the base's ${rel} byte for byte`)
  }
  for (const rel of strip.VOICE_SUCCESSION_FILES) {
    const before = baseSource(rel).split('\n'), after = readHead(rel).split('\n')
    const added = after.filter(line => !before.includes(line))
    ok(added.length > 0, `${rel}: has lines of this change`)
    ok(added.every(line => strip.VOICE_SUCCESSION_MARKER_RE.test(line)), `${rel}: every added line carries the marker`)
    const rewrites = strip.VOICE_SUCCESSION_REWRITES[rel] ?? []
    const removed = before.filter(line => !after.includes(line))
    eq(removed.sort(), rewrites.map(([, was]) => was).sort(), `${rel}: the only base lines gone are the rewrites the strip puts back`)
    // The gate: every marked line that is code reads the switch, or sits where only the switch can reach.
    const code = added.filter(line => !/^\s*(\/\/|\/\*|\*)/.test(line) && !/^\s*import\s/.test(line) && !/^\s*\} \/\/ VOICE-SUCCESSION$/.test(line))
    const reachedOnlyThroughTheSwitch = [
      'const [retiredVoice, setRetiredVoice] = useState<RetiredVoiceReport | null>(null)',
      '{retiredVoice && retiredNext ? <NarrationVoiceRetiredNote',
      'const spec = getVoice(voice); // VOICE-SUCCESSION',
      'const stored = await getMedia(spokenAnswerCachePath(spec.id',
      'if (stored) return new NextResponse(new Uint8Array(stored.body)',
      "return NextResponse.json({ error: 'This voice does not speak answers', code: 'voice_retired' }",
    ]
    for (const line of code) ok(/STUDIO_VOICE_SUCCESSION_ENABLED/.test(line) || reachedOnlyThroughTheSwitch.some(text => line.includes(text)), `${rel}: a marked line that is not behind the switch: ${line.trim().slice(0, 120)}`)
  }
  // The server's call module reads the switch from the environment it is handed, imports the table only when on, and stays import-free at the top.
  for (const rel of ['lib/server/studio-voice-router.ts', 'lib/server/studio-voice-provider-adapter.ts']) {
    const text = readHead(rel)
    ok(!/^import /m.test(text), `${rel}: still import-free at the top`)
    ok(text.split('\n').filter(l => strip.VOICE_SUCCESSION_MARKER_RE.test(l) && /await import/.test(l)).every(l => l.includes("deps.env.NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED === 'true'")), `${rel}: the table is imported only behind the switch`)
  }
  // The picker: one button, the picker's own voice change, nothing recorded by it, no new request.
  const picker = readHead('components/narration-voice-picker.tsx')
  const pickerMarked = picker.split('\n').filter(l => strip.VOICE_SUCCESSION_MARKER_RE.test(l)).join('\n')
  ok(pickerMarked.includes('onSwitch={() => void choose(retiredNext)}'), 'picker: the button changes the whole deck with the picker own choose()')
  ok(!/runRender\(|narrationFetch\(|fetch\(/.test(pickerMarked), 'picker: no recording and no new request in its lines')
  eq((picker.match(/await narrationFetch\(/g) ?? []).length, (baseSource('components/narration-voice-picker.tsx').match(/await narrationFetch\(/g) ?? []).length, 'picker: the same requests as the base')
  ok(pickerMarked.includes('estimateDeckCost(retiredNext, slides)'), 'picker: the note states the estimated cost of recording the deck again')
  const note = readHead('components/narration-voice-retired-note.tsx')
  ok(/recorded again/.test(note) && /whole deck/.test(note) && /keeps playing/.test(note), 'note: it says every slide is recorded again, for the whole deck, and that what is recorded keeps playing')
  // .env.example, registry, package.json.
  ok(readHead(ENV_EXAMPLE).includes(strip.VOICE_SUCCESSION_ENV_BLOCK), '.env.example carries the block')
  ok(strip.VOICE_SUCCESSION_ENV_BLOCK.trimEnd().endsWith(`${FLAG}="false"`), 'the block ends with the flag set to "false"')
  const registry = readHead(REGISTRY)
  eq((registry.match(/import\('\.\/studio-voice-succession-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, Studio voice succession\b/g) ?? []).length, 3, 'the registry names the scope, the block and the strip (three lines)')
  ok(/"test:studio-voice-succession": "node scripts\/test-studio-voice-succession\.mjs"/.test(readHead('package.json')), 'package.json carries the script')
  // Scope: the commits on top of the base touch only this change's files.
  const committed = git('diff', '--name-only', BASE, 'HEAD').split('\n').filter(Boolean)
  for (const rel of committed) ok(strip.VOICE_SUCCESSION_SCOPE_FILES.has(rel), `the commit touches only scope files: ${rel}`)
  // One place: no other file names the pair or the new model.
  const grep = (...args) => { try { return git('grep', '--untracked', '-l', '-i', ...args, '--', 'app', 'components', 'hooks', 'lib').split('\n').filter(Boolean) } catch { return [] } }
  const holders = [...new Set([...grep('-w', '-E', `${PAIR.ava.id}|${PAIR.andrew.id}`), ...grep('-F', 'mai-voice-2.1')])]
  eq(holders, [LIB], 'the pair and the new model are written in lib/studio-voice-succession.ts only (and there)')
  // No secrets in the new files or the marked lines.
  const credential = /(sk-[A-Za-z0-9]{12,}|eyJ[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY|Bearer [A-Za-z0-9._-]{20,})/
  for (const rel of strip.VOICE_SUCCESSION_NEW_FILES) ok(!credential.test(readHead(rel)), `${rel}: no credential-shaped literal`)
}

// The note, drawn for real.
function noteSuite() {
  const React = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const loader = makeLoader({ source: headSource, env: ON, stubs: {
    'lucide-react': { AlertTriangle: () => null, Loader2: () => null },
    'components/ui/button': { Button: ({ children, ...props }) => React.createElement('button', { 'data-switch': props['data-narration-voice-switch'], disabled: props.disabled }, children) },
  } })
  const { NarrationVoiceRetiredNote } = loader.load('components/narration-voice-retired-note.tsx')
  const html = renderToStaticMarkup(React.createElement(NarrationVoiceRetiredNote, { retiredName: 'Ava', successorName: PAIR.ava.name, cost: 'est. $0.42', saving: false, onSwitch: () => {} }))
  ok(html.includes(`Switch the deck to ${PAIR.ava.name}`) && html.includes('est. $0.42') && html.includes('recorded again') && html.includes('Ava is no longer available for new recordings'), 'note: its words, the cost and the one button')
  eq((html.match(/<button/g) ?? []).length, 1, 'note: exactly one button')
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
async function everything(pair = PAIR) {
  moduleSuite(pair)
  await recordingsSuite({}, 'off')
  await recordingsSuite(ON, 'on')
  await onSuite(pair)
  const compared = await offSuite()
  sourcesSuite()
  noteSuite()
  return compared
}

try {
  const compared = await everything()
  console.log(`  A-G: ${checks} checks passed (${compared} base-vs-this-tree comparisons with the switch off)`)

  // F. One place: change the pair in the module only; every path follows.
  {
    const was = headSource(LIB)
    const moved = was.replace("id: 'harper',\n    name: 'Harper',", "id: 'olivia',\n    name: 'Olivia',").replace("id: 'ethan',\n    name: 'Ethan',", "id: 'grant',\n    name: 'Grant',")
    ok(moved.includes("id: 'olivia',\n    name: 'Olivia',") && moved.includes("id: 'grant',\n    name: 'Grant',") && !moved.includes("id: 'harper'") && !moved.includes("id: 'ethan'"), 'one place: the pair is changed by editing two entries of VOICE_SUCCESSORS')
    overlay[LIB] = moved
    try {
      const other = { ava: { id: 'olivia', name: 'Olivia' }, andrew: { id: 'grant', name: 'Grant' } }
      moduleSuite(other)
      await onSuite(other)
      await offSuite(headSource, SPELLINGS.slice(0, 1))
    } finally { delete overlay[LIB] }
    console.log('  F: the pair changed in one place, and the narration table, the routes, the call and the call lists followed')
  }

  // H. Mutants.
  const MUTANTS = [
    ['Ava repointed in the narration table (her hash moves)', 'lib/narration/voices.ts', "providerVoice: 'en-US-AvaNeural'", "providerVoice: 'en-US-Ava:MAI-Voice-2.1-Flash'"],
    ['the synthesise guard taken out', 'lib/narration/tts.ts', 'if (STUDIO_VOICE_SUCCESSION_ENABLED && isRetiredVoice(getVoice(voiceId).id)) return Promise.reject', 'if (false) return Promise.reject'],
    ['render refused only past 999 segments', 'app/api/narration/render/route.ts', 'isRetiredVoice(voice.id) && pending.length > 0)', 'isRetiredVoice(voice.id) && pending.length > 999)'],
    ['the picker offered every voice', 'app/api/narration/voice/route.ts', 'voices: offeredVoices(catalogue())', 'voices: catalogue()'],
    ['PATCH takes a retired voice', 'app/api/narration/voice/route.ts', 'if (STUDIO_VOICE_SUCCESSION_ENABLED && isRetiredVoice(body.voiceId))', 'if (STUDIO_VOICE_SUCCESSION_ENABLED && isRetiredVoice(body.voiceId) && false)'],
    ['the sample refusal taken out', 'app/api/narration/voice/sample/[voiceId]/route.ts', 'if (STUDIO_VOICE_SUCCESSION_ENABLED && isRetiredVoice(voice.id)) return', 'if (false) return'],
    ['a stored answer no longer served', 'app/api/narration/speak/route.ts', 'if (stored) return new NextResponse(new Uint8Array(stored.body), { headers: { \'Content-Type\': stored.contentType, \'Cache-Control\': \'no-store\' } }); // VOICE-SUCCESSION', 'if (false) return null; // VOICE-SUCCESSION'],
    ['the call router speaks the old id', 'lib/server/studio-voice-router.ts', 'voice: succession.successorOf(body.voice', 'voice: (body.voice'],
    ['the call adapter speaks the old id', 'lib/server/studio-voice-provider-adapter.ts', 'voiceId: String(succession.successorOf(input.voiceId))', 'voiceId: String(input.voiceId)'],
    ['successorOf returns the id it was given', LIB, 'return successorFor(id)?.id ?? id', 'return id'],
    ['the switch read as anything but "false"', LIB, "process.env.NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED === 'true'", "process.env.NEXT_PUBLIC_STUDIO_VOICE_SUCCESSION_ENABLED !== 'false'"],
    ['the picker records on the switch button', 'components/narration-voice-picker.tsx', 'onSwitch={() => void choose(retiredNext)}', 'onSwitch={() => void runRender(true)}'],
    ['a line added without the marker', 'lib/narration/voices.ts', "if (STUDIO_VOICE_SUCCESSION_ENABLED) NARRATION_VOICES.push(...successorNarrationVoices()) // VOICE-SUCCESSION\n", "if (STUDIO_VOICE_SUCCESSION_ENABLED) NARRATION_VOICES.push(...successorNarrationVoices()) // VOICE-SUCCESSION\nconst unmarked = 1\n"],
    ['a gender written as a fact', LIB, "description: 'Takes over from Ava.", "description: 'She takes over from Ava."],
    ['the call menu shows the old name', 'components/builder/voice-call/companion-call-menu.tsx', 'liveCallVoiceEntries(VOICE_CALL_MENU_VOICES, successor => ({ name: successor.name, trait: successor.trait }))', 'VOICE_CALL_MENU_VOICES'],
  ]
  let caught = 0
  const passed = checks
  for (const [name, rel, from, to] of MUTANTS) {
    const text = headSource(rel)
    if (!text.includes(from)) throw new Error(`mutant "${name}" does not apply: its text is not in ${rel}`)
    overlay[rel] = text.replace(from, () => to)
    let died = false
    try { await everything() } catch (error) { died = true; if (process.env.VOICE_SUCCESSION_WHY === '1') console.log(`    ${name}: ${String(error?.message ?? error).split('\n')[0].slice(0, 160)}`) } finally { delete overlay[rel] }
    if (!died) throw new Error(`mutant survived: ${name}`)
    caught++
  }
  checks = passed // the count reported is the clean run's; the mutants' partial runs are not counted
  console.log(`  H: ${caught} of ${MUTANTS.length} mutants caught`)
  console.log(`PASS test-studio-voice-succession: ${checks} checks, ${compared} switch-off comparisons with the base, ${caught} mutants caught`)
} finally {
  release()
}
