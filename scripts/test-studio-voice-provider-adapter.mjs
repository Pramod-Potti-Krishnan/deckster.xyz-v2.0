// CARD-VOICE-SPEECH-PROVIDER-SEAM: offline proof of the default-off voice provider adapter.
// Every fetch is injected. Nothing reaches the network.
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { stripVoiceSpeechProvider, ENV_BLOCK, REGISTRY_LINES } from './studio-voice-provider-adapter-strip.mjs'
import { stripLaterChanges } from './studio-later-changes.mjs'
import { stripMaiVoice21 } from './studio-mai-voice-21-strip.mjs' // MAI-VOICE-21: a later change on two of these files; its lines come out before this pin reads them
import { stripBlockA } from './studio-block-a-strip.mjs' // BLOCK-A-JOIN (CA2-2378 §B): exact Block A reverse-hunk strip innermost before older byte pins
import { stripCallLifetime086 } from './studio-086-call-lifetime-strip.mjs' // PIECE-086: exact reverse-hunk strip for studio-voice-router.ts before older byte pins
import { stripCostOwner048 } from './studio-048-cost-owner-strip.mjs' // PIECE-048: exact reverse-hunk strip for studio-voice-router.ts before older byte pins

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const ROUTER = read('lib/server/studio-voice-router.ts')
const ADAPTER = read('lib/server/studio-voice-provider-adapter.ts')
const PIN = 'b10dc79b01264affeff8b0fa99d91e8f52f6acad'
const ROUTER_KEY = 'rk-synthetic-router-key-not-a-secret'
const DIRECT_KEY = 'dk-synthetic-direct-key-not-a-secret'
let checks = 0
const ok = (c, m) => { checks++; assert.ok(c, m) }
const eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m) }

function wav() {
  const data = 1600 * 2
  const b = Buffer.alloc(44 + data)
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34)
  b.write('data', 36); b.writeUInt32LE(data, 40)
  return new Uint8Array(b)
}
const sttRequest = () => { const f = new FormData(); f.append('audio', new Blob([wav()], { type: 'audio/wav' }), 'turn.wav'); return new Request('http://studio.test/api/studio/voice/transcribe', { method: 'POST', body: f }) }
const ttsRequest = body => new Request('http://studio.test/api/studio/voice/speak', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } })
const routerJson = body => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json', 'X-MR-Cost-USD': '0.01' } })
const routerAudio = () => new Response(new Uint8Array([73, 68, 51, 1]), { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'x-generation-id': 'gen-1' } })

function fakeFetch(answer) {
  const calls = []
  const fn = async (url, init) => { calls.push({ url, init }); return typeof answer === 'function' ? answer(url, init) : answer.clone() }
  fn.calls = calls
  return fn
}
const baseEnv = {
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
  MODEL_ROUTER_URL: 'https://router.synthetic.invalid/v1/',
  MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY,
}
const deps = (over = {}) => ({ env: { ...baseEnv }, fetch: fakeFetch(routerJson({ choices: [{ message: { content: ' hello ' } }] })), userId: async () => 'user_1', traceId: () => 'trc_abc123abc123', timeoutMs: 200, log: () => {}, ...over })

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-provider-'))
let n = 0
async function load(routerSrc, adapterSrc = ADAPTER) {
  const js = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replaceAll("'./studio-voice-provider-adapter'", "'./studio-voice-provider-adapter.mjs'")
  const dir = path.join(tmp, String(n++))
  fs.mkdirSync(dir)
  fs.writeFileSync(path.join(dir, 'studio-voice-provider-adapter.mjs'), js(adapterSrc))
  fs.writeFileSync(path.join(dir, 'studio-voice-router.mjs'), js(routerSrc))
  return import(pathToFileURL(path.join(dir, 'studio-voice-router.mjs')).href)
}

function noSecret(value) {
  const text = JSON.stringify(value)
  ok(!text.includes(ROUTER_KEY) && !text.includes(DIRECT_KEY) && !text.includes('openrouter.ai'), 'no secret and no vendor host in the recorded value')
}

const flagOff = await load(ROUTER)
{
  let asked = 0
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: ' hello ' } }] }))
  const res = await flagOff.handleTranscribe(sttRequest(), deps({
    env: { ...baseEnv, STUDIO_VOICE_STT_MODEL: 'vendor/other-model', STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'false', OPENROUTER_API_KEY: DIRECT_KEY },
    fetch,
    approveUser: async () => { asked++; return new Response('no', { status: 403 }) },
  }))
  eq(res.status, 200, 'flag off: transcribe still answers')
  eq(asked, 0, 'flag off: approveUser is not called')
  const body = JSON.parse(fetch.calls[0].init.body)
  eq(body.model, 'google/gemini-3.5-flash-lite', 'flag off: STUDIO_VOICE_STT_MODEL is ignored')
  ok(String(fetch.calls[0].url).startsWith('https://router.synthetic.invalid/v1/chat/completions'), 'flag off: the existing router path')
  ok(!String(fetch.calls[0].url).includes('openrouter.ai'), 'flag off: no vendor host')
}

const flagOn = await load(ROUTER)
const on = extra => ({ ...baseEnv, STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true', ...extra })
{
  let asked = 0
  let users = 0
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const res = await flagOn.handleTranscribe(sttRequest(), deps({
    env: on({ NEXT_PUBLIC_STUDIO_VOICE_CALL: 'false' }),
    fetch,
    approveUser: async () => { asked++; return null },
    userId: async () => { users++; return 'user_1' },
  }))
  eq([res.status, asked, users, fetch.calls.length], [404, 0, 0, 0], 'flag on but voice call off: 404 before approveUser, userId, or fetch')
}
{
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const refuse = async () => new Response(JSON.stringify({ error: 'no' }), { status: 403 })
  const speak = await flagOn.handleSpeak(ttsRequest({ text: 'Hi.' }), deps({ env: on(), fetch, approveUser: refuse }))
  const hear = await flagOn.handleTranscribe(sttRequest(), deps({ env: on(), fetch, approveUser: refuse }))
  eq([speak.status, hear.status, fetch.calls.length], [403, 403, 0], 'approveUser 403 stops speak and transcribe with no router call')
}
{
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: ' hello ' } }] }))
  const res = await flagOn.handleTranscribe(sttRequest(), deps({ env: on({ STUDIO_VOICE_STT_MODEL: 'google/gemini-3.5-flash' }), fetch, traceId: () => 'trc_abc123abc123' }))
  eq(res.status, 200, 'flag on: transcribe answers')
  ok(res.headers.get('X-Deckster-Cost-Usd') === null, 'flag on: no cost header')
  const call = fetch.calls[0]
  const headers = call.init.headers
  eq(headers['X-MR-Service'], 'studio', 'X-MR-Service')
  eq(headers['X-MR-Task'], 'studio.voice_stt', 'X-MR-Task stt')
  eq(headers['X-MR-Signal'], 'headers', 'X-MR-Signal')
  eq(headers['X-MR-User-ID'], 'user_1', 'X-MR-User-ID')
  eq(headers['X-MR-Trace-ID'], 'trc_abc123abc123', 'caller trace is kept')
  eq(JSON.parse(call.init.body).model, 'google/gemini-3.5-flash', 'valid STUDIO_VOICE_STT_MODEL override')
  eq((await res.json()).text, 'hello', 'transcript trimmed')
  noSecret(call.url)
}
{
  const fetch = fakeFetch(routerAudio())
  const res = await flagOn.handleSpeak(ttsRequest({ text: 'Hi.', voice: 'ava' }), deps({ env: on(), fetch, traceId: undefined }))
  eq(res.status, 200, 'flag on: speak answers audio')
  ok(res.headers.get('X-Deckster-Cost-Usd') === null && res.headers.get('x-generation-id') === 'gen-1', 'audio, generation id, no cost header')
  const headers = fetch.calls[0].init.headers
  eq(headers['X-MR-Task'], 'studio.voice_tts', 'X-MR-Task tts')
  ok(/^trc_[0-9a-f]{12}$/.test(headers['X-MR-Trace-ID']), 'omitted trace is minted')
  noSecret(fetch.calls[0].url)
}
for (const bad of ['Bad Model', 'has space', 'a\nb', 'UPPER']) {
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const res = await flagOn.handleTranscribe(sttRequest(), deps({ env: on({ STUDIO_VOICE_STT_MODEL: bad }), fetch }))
  const body = await res.text()
  eq(res.status, 503, `malformed model ${JSON.stringify(bad)} -> 503`)
  eq(fetch.calls.length, 0, `malformed model ${JSON.stringify(bad)} makes no call`)
  ok(!body.includes(bad) && !body.includes(ROUTER_KEY), 'malformed model is not echoed')
}
{
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const res = await flagOn.handleTranscribe(sttRequest(), deps({
    env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true', OPENROUTER_API_KEY: DIRECT_KEY, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY },
    fetch,
  }))
  const body = await res.text()
  eq([res.status, fetch.calls.length], [503, 0], 'missing router is 503 with no fetch, even when a direct key is set')
  ok(!body.includes(ROUTER_KEY) && !body.includes(DIRECT_KEY) && !body.includes('openrouter.ai'), '503 leaks neither key nor a vendor host')
}
{
  let used = 0
  const fetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const provider = {
    isConfigured: () => true,
    transcribe: async () => { used++; return new Response(JSON.stringify({ text: 'swapped' }), { status: 200 }) },
    speak: async () => { used++; return new Response(new Uint8Array([1]), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }) },
  }
  const heard = await flagOn.handleTranscribe(sttRequest(), deps({ env: on(), fetch, provider }))
  const said = await flagOn.handleSpeak(ttsRequest({ text: 'Hi.' }), deps({ env: on(), fetch, provider }))
  eq([heard.status, said.status, used, fetch.calls.length], [200, 200, 2, 0], 'an injected provider replaces the router call')
}
{
  const fetch = fakeFetch(() => { const error = new Error('timed out'); error.name = 'TimeoutError'; throw error })
  const res = await flagOn.handleSpeak(ttsRequest({ text: 'Hi.' }), deps({ env: on(), fetch }))
  eq([res.status, fetch.calls.length], [504, 1], 'timeout is 504 after one router call')
  ok(!String(fetch.calls[0].url).includes('openrouter.ai'), 'timeout does not fall back to a vendor')
}

const MUTANTS = [
  ['lib/server/studio-voice-router.ts', "const refused = await deps.approveUser?.()\n    if (refused) return { error: refused }\n", '', 'bypassing approveUser when the flag is on'],
  ['lib/server/studio-voice-provider-adapter.ts', 'if (!STT_MODEL_SHAPE.test(raw)) return null', 'if (false) return null', 'accepting a malformed STUDIO_VOICE_STT_MODEL'],
  ['lib/server/studio-voice-router.ts', "if (!voiceSpeechOn(deps.env)) return { error: json(404, 'Not found') }\n  if (voiceProviderAdapterOn(deps.env)) {\n    const refused = await deps.approveUser?.()\n    if (refused) return { error: refused }\n  }", "if (voiceProviderAdapterOn(deps.env)) {\n    const refused = await deps.approveUser?.()\n    if (refused) return { error: refused }\n  }\n  if (!voiceSpeechOn(deps.env)) return { error: json(404, 'Not found') }", 'calling approveUser while the voice call flag is off'],
  ['lib/server/studio-voice-provider-adapter.ts', "headers['X-MR-Trace-ID'] = traceFor(traceId)", 'if (traceId) headers[\'X-MR-Trace-ID\'] = traceId', 'dropping X-MR-Trace-ID when the caller omits one'],
  ['lib/server/studio-voice-router.ts', "if (!adapter.isConfigured(deps.env)) return { error: json(503, 'Speech is not connected') }", "if (!adapter.isConfigured(deps.env)) { await deps.fetch('https://openrouter.ai/api/v1/chat/completions', { method: 'POST', headers: {}, body: '{}', signal: AbortSignal.timeout(1000) }); return { error: json(503, 'Speech is not connected') } }", 'falling back to a direct vendor host'],
  ['lib/server/studio-voice-router.ts', "if (!adapter.isConfigured(deps.env)) return { error: json(503, 'Speech is not connected') }", "if (!adapter.isConfigured(deps.env)) return { error: json(503, 'Speech is not connected ' + (deps.env.MODEL_ROUTER_STUDIO_KEY ?? '')) }", 'leaking MODEL_ROUTER_STUDIO_KEY in a 503'],
  ['lib/server/studio-voice-router.ts', "return env.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED === 'true'", "return env.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED !== 'false'", 'treating flag false as on'],
]

async function control(routerSrc, adapterSrc) {
  const m = await load(routerSrc, adapterSrc)
  let asked = 0
  const offFetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  await m.handleTranscribe(sttRequest(), deps({
    env: { ...baseEnv, STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'false' },
    fetch: offFetch,
    approveUser: async () => { asked++; return new Response('no', { status: 403 }) },
  }))
  if (asked !== 0) throw new Error('flag off called approveUser')
  let dark = 0
  const darkFetch = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const darkRes = await m.handleTranscribe(sttRequest(), deps({
    env: on({ NEXT_PUBLIC_STUDIO_VOICE_CALL: 'false' }),
    fetch: darkFetch,
    approveUser: async () => { dark++; return null },
  }))
  if (darkRes.status !== 404 || dark !== 0) throw new Error('voice-off called approveUser')
  const blocked = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const denied = await m.handleTranscribe(sttRequest(), deps({ env: on(), fetch: blocked, approveUser: async () => new Response('no', { status: 403 }) }))
  if (denied.status !== 403 || blocked.calls.length !== 0) throw new Error('approveUser did not stop the call')
  const bad = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const malformed = await m.handleTranscribe(sttRequest(), deps({ env: on({ STUDIO_VOICE_STT_MODEL: 'Bad Model' }), fetch: bad }))
  if (malformed.status !== 503 || bad.calls.length !== 0 || (await malformed.clone().text()).includes('Bad Model')) throw new Error('malformed model was accepted')
  const minted = fakeFetch(routerAudio())
  await m.handleSpeak(ttsRequest({ text: 'Hi.' }), deps({ env: on(), fetch: minted, traceId: undefined }))
  if (!/^trc_[0-9a-f]{12}$/.test(minted.calls[0]?.init.headers['X-MR-Trace-ID'] ?? '')) throw new Error('trace was not minted')
  const missing = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  const closed = await m.handleTranscribe(sttRequest(), deps({
    env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true', OPENROUTER_API_KEY: DIRECT_KEY, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY },
    fetch: missing,
  }))
  const closedText = await closed.text()
  if (closed.status !== 503 || missing.calls.some(call => String(call.url).includes('openrouter.ai')) || closedText.includes(ROUTER_KEY)) throw new Error('unconfigured router was not fail-closed')
  let late = 0
  const plain = fakeFetch(routerJson({ choices: [{ message: { content: 'x' } }] }))
  await m.handleTranscribe(sttRequest(), deps({
    env: { ...baseEnv, STUDIO_VOICE_STT_MODEL: 'google/gemini-3.5-flash' },
    fetch: plain,
    approveUser: async () => { late++; return null },
  }))
  if (late !== 0 || JSON.parse(plain.calls[0].init.body).model !== 'google/gemini-3.5-flash-lite') throw new Error('flag false took the adapter path')
}

await control(ROUTER, ADAPTER)
let caught = 0
for (const [rel, from, to, name] of MUTANTS) {
  const source = rel.endsWith('studio-voice-router.ts') ? ROUTER : ADAPTER
  if (!source.includes(from)) throw new Error(`mutant anchor missing: ${name}`)
  const routerSrc = rel.endsWith('studio-voice-router.ts') ? source.replace(from, to) : ROUTER
  const adapterSrc = rel.endsWith('studio-voice-provider-adapter.ts') ? source.replace(from, to) : ADAPTER
  let died = false
  try { await control(routerSrc, adapterSrc) } catch { died = true }
  if (!died) throw new Error(`mutant survived: ${name}`)
  caught++
}

{
  const read = rel => stripBlockA(rel, stripCallLifetime086(rel, stripCostOwner048(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))
for (const rel of ['lib/server/studio-voice-router.ts', 'app/api/studio/voice/speak/route.ts', 'app/api/studio/voice/transcribe/route.ts']) {
  const base = execSync(`git show ${PIN}:${rel}`, { cwd: root, encoding: 'utf8' })
  eq(stripVoiceSpeechProvider(rel, stripMaiVoice21(rel, read(rel))), base, `strip restores ${rel}`) // MAI-VOICE-21
}
}
for (const rel of ['.env.example', 'scripts/studio-later-changes.mjs']) {
  const base = execSync(`git show ${PIN}:${rel}`, { cwd: root, encoding: 'utf8' })
  const now = read(rel)
  eq(stripLaterChanges(rel, now), stripLaterChanges(rel, base), `peer strips agree on ${rel}`)
}
const envNow = read('.env.example')
ok(envNow.includes(ENV_BLOCK), 'env carries the flag block')
ok(!stripVoiceSpeechProvider('.env.example', envNow).includes(ENV_BLOCK), 'own strip removes the env block')
const regNow = read('scripts/studio-later-changes.mjs')
for (const line of REGISTRY_LINES) {
  ok(regNow.includes(line), 'registry carries the later-change line')
  ok(!stripVoiceSpeechProvider('scripts/studio-later-changes.mjs', regNow).includes(line), 'own strip removes the later-change line')
}
for (const rel of ['app/api/studio/voice/speak/route.ts', 'app/api/studio/voice/transcribe/route.ts']) {
  const text = read(rel)
  // Piece 002 (CA2-2359 §B.2): approval runs unconditionally after voiceSpeechOn 404 gate (lazy dynamic import).
  ok(
    text.includes('if (!voiceSpeechOn(process.env))') &&
      text.includes("await (await import('@/lib/api-hardening')).requireApprovedUser()") &&
      text.indexOf('if (!voiceSpeechOn(process.env))') < text.indexOf("import('@/lib/api-hardening')") &&
      text.includes("from '@/lib/server/studio-voice-router'"),
    `${rel} checks voiceSpeechOn before lazily loading requireApprovedUser`
  )
  const saved = { ...process.env }
  process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL = 'false'
  process.env.STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED = 'true'
  globalThis.__voiceHardeningLoads = 0
  globalThis.__voiceApproved = false
  const dir = path.join(tmp, `route-${rel.replace(/\W/g, '-')}`)
  fs.mkdirSync(dir, { recursive: true })
  const js = source => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
  fs.writeFileSync(path.join(dir, 'na.mjs'), 'export async function getServerSession() { return { user: { id: "u1", email: "a@b.c" } } }')
  fs.writeFileSync(path.join(dir, 'ao.mjs'), 'export const authOptions = {}')
  fs.writeFileSync(
    path.join(dir, 'hard.mjs'),
    'globalThis.__voiceHardeningLoads = (globalThis.__voiceHardeningLoads || 0) + 1\nexport async function requireApprovedUser() { return globalThis.__voiceApproved ? null : new Response(JSON.stringify({ error: "account_pending_approval" }), { status: 403, headers: { "Cache-Control": "no-store" } }) }\n'
  )
  const routerJs = js(read('lib/server/studio-voice-router.ts')).replaceAll("'./studio-voice-provider-adapter'", "'./studio-voice-provider-adapter.mjs'")
  fs.writeFileSync(path.join(dir, 'studio-voice-provider-adapter.mjs'), js(read('lib/server/studio-voice-provider-adapter.ts')))
  fs.writeFileSync(path.join(dir, 'studio-voice-router.mjs'), routerJs)
  const routeJs = js(text)
    .replaceAll("'next-auth'", "'./na.mjs'")
    .replaceAll("'@/lib/auth-options'", "'./ao.mjs'")
    .replaceAll("'@/lib/server/studio-voice-router'", "'./studio-voice-router.mjs'")
    .replaceAll("'@/lib/api-hardening'", "'./hard.mjs'")
  fs.writeFileSync(path.join(dir, 'route.mjs'), routeJs)
  const route = await import(pathToFileURL(path.join(dir, 'route.mjs')).href)
  const res = await route.POST(rel.includes('speak') ? ttsRequest({ text: 'Hi.' }) : sttRequest())
  eq(res.status, 404, `${rel} dark voice call is 404`)
  eq(globalThis.__voiceHardeningLoads, 0, `${rel} dark voice call does not load api-hardening`)
  // When voice call is ON, unapproved user is refused 403 via requireApprovedUser
  process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL = 'true'
  const denied = await route.POST(rel.includes('speak') ? ttsRequest({ text: 'Hi.' }) : sttRequest())
  eq(denied.status, 403, `${rel} unapproved user gets 403`)
  eq(globalThis.__voiceHardeningLoads, 1, `${rel} loads api-hardening once when voice call is ON`)
  for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]
  Object.assign(process.env, saved)
}
ok(!/^import /m.test(ROUTER) && !/^import /m.test(ADAPTER), 'both server modules stay import-free')
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`studio voice provider adapter: ${checks} checks, ${caught}/${MUTANTS.length} mutants caught: PASS`)
