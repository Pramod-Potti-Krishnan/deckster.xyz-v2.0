// DECK-1 (25 Dec 2026): proof of STUDIO_MAI_VOICE_21_ENABLED (exact "true", default off). microsoft/mai-voice-2-flash ends on 31 Dec 2026; Ava and Andrew go on under the same names on 2.1.
//   A. Off, unset or any other value: every call of all four paths (narration direct, narration router only, live call, live call's adapter) is the base commit's call byte for byte, for every voice.
//   B. On: only the model of Ava's and Andrew's calls changes; every other voice and every other field is the base's. No call names the old model.
//   C. On or off, the key every stored recording, sample and spoken answer is found by is the base's (three keys are pinned as the literal text uat 9b1380b5 makes).
//   D. The picker's list, the default voice and every row of the table are the base's.
//   E. Without this change's marked lines each changed file is the base's file byte for byte; the three copies of the one line are the same line.
//   F. Mutants: a changed table row, a loose switch value and a missing send point are each caught.
//   node scripts/test-studio-mai-voice-21.mjs        Offline: every fetch is a fake.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { MAI_VOICE_21_BASE_COMMIT, MAI_VOICE_21_ENV_BLOCK, MAI_VOICE_21_FLAG as FLAG, MAI_VOICE_21_REWRITES, stripMaiVoice21 } from './studio-mai-voice-21-strip.mjs'
import { stripLaterChanges } from './studio-later-changes.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), nodeRequire = createRequire(import.meta.url)
const OLD = 'microsoft/mai-voice-2-flash', NEW = 'microsoft/mai-voice-2.1-flash'
const now = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const base = rel => execFileSync('git', ['show', `${MAI_VOICE_21_BASE_COMMIT}:${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
const TTS = 'lib/narration/tts.ts', VOICES = 'lib/narration/voices.ts', SEGMENTS = 'lib/narration/segments.ts', STORE = 'lib/narration/media-store.ts'
const CALL = 'lib/server/studio-voice-router.ts', ADAPTER = 'lib/server/studio-voice-provider-adapter.ts'
let checks = 0
const ok = (c, m) => { checks++; assert.ok(c, m) }, eq = (a, b, m) => { checks++; assert.deepEqual(a, b, m) }

const compiled = new Map()
const compile = text => compiled.get(text) ?? compiled.set(text, ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText).get(text)
/** One loaded copy of Studio's files: `read` gives a file's text, every request is recorded, nothing reaches the network. */
function studio(read, env) {
  const calls = [], cache = new Map()
  const answer = async (url, init) => { calls.push({ url: String(url), method: init.method, headers: { ...init.headers }, body: init.body }); return new Response(new Uint8Array(900), { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'x-generation-id': 'gen-1' } }) }
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const need = id => {
      if (id === '@/lib/prisma') return { prisma: {} }
      if (id.startsWith('.')) return load(`${path.posix.normalize(`${path.posix.dirname(rel)}/${id}`)}.ts`)
      if (id.startsWith('@/')) return load(`${id.slice(2)}.ts`)
      if (id.startsWith('node:')) return nodeRequire(id)
      return new Proxy({}, { get: () => () => ({}) })          // an outside package these calls never use
    }
    vm.runInNewContext(compile(read(rel)), { module, exports: module.exports, require: need, process: { env }, fetch: answer, console: { log() {}, info() {}, warn() {}, error() {} }, Buffer, URL, Response, Request, Headers, AbortSignal, AbortController, setTimeout, clearTimeout, TextEncoder, TextDecoder, crypto: globalThis.crypto, Uint8Array, DataView, Error, TypeError })
    return module.exports
  }
  return { calls, load, answer }
}
const ROUTER = { MODEL_ROUTER_URL: 'https://router.test', MODEL_ROUTER_STUDIO_KEY: 'test-key', MODEL_ROUTER_NARRATION_KEY: 'test-key' }
const PATHS = {
  'narration, direct': { env: { OPENROUTER_API_KEY: 'test-key' }, ids: s => s.load(VOICES).NARRATION_VOICES.map(v => v.id), run: (s, id) => s.load(TTS).synthesize('Hello there.', id) },
  'live call': { env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', ...ROUTER }, ids: s => Object.keys(s.load(CALL).VOICE_TTS_VOICES), run: speak },
  'live call, adapter': { env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: 'true', ...ROUTER }, ids: s => Object.keys(s.load(CALL).VOICE_TTS_VOICES), run: speak },
}
async function speak(s, voice, env) {
  const response = await s.load(CALL).handleSpeak(new Request('http://studio.test/api/studio/voice/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'Hello there.', voice }) }),
    { env, fetch: s.answer, userId: async () => 'user_1', traceId: () => 'trc_abc123abc123', log: () => {}, approveUser: async () => null })
  assert.equal(response.status, 200, `speak ${voice}: ${response.status}`)
}
async function sent(read, name, extra) {
  const env = { ...PATHS[name].env, ...extra }, s = studio(read, env), out = {}
  for (const id of PATHS[name].ids(s)) { const from = s.calls.length; await PATHS[name].run(s, id, env); out[id] = s.calls.slice(from); assert.equal(out[id].length, 1, `${name} ${id}: one call`) }
  return out
}
/** The fourth path, narration through the router only, hands the finished body to its adapter: read there. */
async function routerOnly(read, extra) {
  const env = { ...ROUTER, NARRATION_VIA_ROUTER: 'true', ...extra }, s = studio(read, env), out = {}
  const bodies = [], text = read(TTS)
  const at = text.indexOf('async function synthesizeRouterOnly'); assert.ok(at > 0, 'the router-only path is where it was')
  const only = studio(rel => rel === TTS ? `${text}\nexport { synthesizeRouterOnly }` : rel === 'lib/narration/provider-adapter.ts' ? 'export const seen: string[] = []; export function getNarrationProviderAdapter() { return { async synthesizeSpeech(body: string) { seen.push(body); return { response: new Response(new Uint8Array(900), { status: 200 }), servedBy: "router" } } } }' : read(rel), env)
  for (const voice of s.load(VOICES).NARRATION_VOICES) { await only.load(TTS).synthesizeRouterOnly('Hello there.', voice); bodies.push(voice.id); out[voice.id] = only.load('lib/narration/provider-adapter.ts').seen.at(-1) }
  return out
}
function keys(read, extra) {
  const s = studio(read, { ...extra }), seg = s.load(SEGMENTS), store = s.load(STORE)
  return Object.fromEntries(s.load(VOICES).NARRATION_VOICES.map(v => [v.id, [seg.renderSpecHash(v), store.contentKey({ text: 'Hello there.', model: v.model, providerVoice: v.providerVoice })]]))
}

/** Keys as uat 9b1380b5 makes them: a recording made before this change must still be found. */
const BEFORE = JSON.parse(fs.readFileSync(path.join(root, 'scripts/fixtures/studio-mai-voice-21-keys.json'), 'utf8'))

async function proof(read) {
  for (const value of [undefined, 'false', 'TRUE', '1', ' true']) {
    const extra = value === undefined ? {} : { [FLAG]: value }
    for (const name of Object.keys(PATHS)) eq(await sent(read, name, extra), await sent(base, name, {}), `A off (${value}): ${name} calls what the base calls`)
    eq(await routerOnly(read, extra), await routerOnly(base, {}), `A off (${value}): narration, router only`)
  }
  const on = { [FLAG]: 'true' }
  const renamed = body => { const b = JSON.parse(body); return JSON.stringify({ ...b, model: b.model === OLD ? NEW : b.model }) }
  for (const name of Object.keys(PATHS)) {
    const was = await sent(base, name, {}), is = await sent(read, name, on)
    for (const id of Object.keys(was)) eq(is[id][0], { ...was[id][0], body: renamed(was[id][0].body) }, `B on: ${name} ${id} differs in the model's name only`)
    for (const id of ['ava', 'andrew']) ok(JSON.parse(is[id][0].body).model === NEW && JSON.parse(was[id][0].body).model === OLD, `B on: ${name} ${id} names the new model, the base the old one`)
    ok(!JSON.stringify(is).includes(`${OLD}\\"`), `B on: ${name} never names the old model`)
  }
  const was = await routerOnly(base, {}), is = await routerOnly(read, on)
  for (const id of Object.keys(was)) eq(is[id], renamed(was[id]), `B on: narration, router only, ${id}`)
  ok(JSON.parse(is.ava).model === NEW && JSON.parse(is.andrew).model === NEW, 'B on: router only, both voices')
  for (const extra of [{}, on]) {
    const made = keys(read, extra)
    eq(made, keys(base, {}), 'C every key is the base key, on and off')
    for (const id of Object.keys(BEFORE)) eq(made[id], BEFORE[id], `C the stored key of ${id} from before is still made`)
    const table = s => JSON.stringify([s.load(VOICES).NARRATION_VOICES, s.load(VOICES).DEFAULT_VOICE_ID, s.load(CALL).VOICE_TTS_VOICES, s.load(CALL).VOICE_TTS_DEFAULT])
    eq(table(studio(read, extra)), table(studio(base, {})), 'D the voices, their order and the defaults are the base')
  }
}

eq(Object.keys(BEFORE), ['ava', 'andrew', 'alloy'], 'the pinned keys are there')
await proof(now)
for (const rel of [...Object.keys(MAI_VOICE_21_REWRITES), 'package.json', '.env.example', 'scripts/studio-later-changes.mjs']) {
  ok(now(rel) !== base(rel), `E ${rel} is changed`)
  ok(stripMaiVoice21(rel, now(rel)) === base(rel) || stripLaterChanges(rel, now(rel)) === stripLaterChanges(rel, base(rel)), `E ${rel} without this change's lines is the base's file`)
}
const line = rel => now(rel).split('\n').filter(l => l.startsWith('export const servedSpeechModel = '))
ok(line(TTS).length === 1 && line(TTS)[0] === line(CALL)[0] && line(TTS)[0] === line(ADAPTER)[0], 'E the three copies are one and the same line')
ok(now('.env.example').includes(MAI_VOICE_21_ENV_BLOCK) && MAI_VOICE_21_ENV_BLOCK.includes(`${FLAG}="false"`), 'E the switch is in .env.example, off')

const mutants = {
  'the table row renamed (every Ava recording would go silent)': [VOICES, `    model: '${OLD}',`, `    model: '${NEW}',`],
  'narration not covered': [TTS, '        model: servedSpeechModel(voice.model, process.env),', '        model: voice.model,'],
  'router-only narration not covered': [TTS, '\n      model: servedSpeechModel(voice.model, process.env),', '\n      model: voice.model,'],
  'live call not covered': [CALL, 'buildSpeakBody(text, voice, deps.env)', 'buildSpeakBody(text, voice)'],
  'adapter not covered': [ADAPTER, 'servedSpeechModel(voice.model, deps.env)', 'voice.model'],
  'any value switches it on': [TTS, "env.STUDIO_MAI_VOICE_21_ENABLED === 'true'", 'env.STUDIO_MAI_VOICE_21_ENABLED'],
}
for (const [name, [rel, has, was]] of Object.entries(mutants)) {
  ok(now(rel).includes(has), `F mutant can be made: ${name}`)
  let caught = false
  try { await proof(r => r === rel ? now(r).replace(has, () => was) : now(r)) } catch (error) { caught = error?.code === 'ERR_ASSERTION' || /ASSERTION/.test(String(error?.code)); if (!caught) throw error }
  ok(caught, `F mutant is caught: ${name}`)
}
console.log(`studio-mai-voice-21: ${checks} checks passed, ${Object.keys(mutants).length} mutants caught`)
