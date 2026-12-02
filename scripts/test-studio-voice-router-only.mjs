// LEAD-VOICE-GROK: NARRATION_ROUTER_ONLY_ENABLED (exact "true", default off). Offline. Injected fetch only. $0.
// Run: node scripts/test-studio-voice-router-only.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { createRequire } from 'node:module'

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const nodeRequire = createRequire(import.meta.url)
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const ADAPTER = 'lib/narration/provider-adapter.ts'
const LIB = 'lib/narration/model-router.ts'
const TTS = 'lib/narration/tts.ts'
const DRAFT = 'lib/narration/draft.ts'
const VOICES = 'lib/narration/voices.ts'
const BUDGET = 'lib/narration/budget.ts'
const ROUTER_URL = 'https://router.synthetic.invalid'
const ROUTER_KEY = 'rk-synthetic-router-key-not-a-secret'
const DIRECT_KEY = 'dk-synthetic-direct-key-not-a-secret'
const SLIDE = { index: 0, title: 'Revenue', bodyText: 'Revenue grew 12 percent.', speakerNotes: 'Keep the figure.' }

const compileCache = new Map()
const compile = text => {
  if (!compileCache.has(text)) {
    compileCache.set(text, new vm.Script(ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText))
  }
  return compileCache.get(text)
}

function runtime(sources, env, steps) {
  const calls = []
  const queue = [...steps]
  const cache = new Map()
  const fetchStub = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? 'GET', headers: init?.headers ? { ...init.headers } : {}, body: init?.body ?? null })
    const next = queue.shift()
    if (!next) throw new Error(`unexpected fetch ${url}`)
    return next()
  }
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel)
    const text = sources[rel]
    if (text == null) throw new Error(`no source ${rel}`)
    const module = { exports: {} }
    cache.set(rel, module.exports)
    const localRequire = id => id.startsWith('./') ? load(`${path.posix.dirname(rel)}/${id.slice(2).replace(/\.js$/, '')}.ts`) : nodeRequire(id)
    compile(text).runInNewContext({
      module, exports: module.exports, require: localRequire, process: { env: { ...env } }, fetch: fetchStub, console,
      AbortSignal, URL, Buffer, Response, Error, TypeError, DOMException, Promise,
    })
    cache.set(rel, module.exports)
    return module.exports
  }
  return { calls, load }
}

const json = (status, value, headers = {}) => () => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', ...headers } })
const audio = () => () => new Response(new Uint8Array(4096).fill(7), { status: 200, headers: { 'content-type': 'audio/mpeg', 'x-generation-id': 'gen-1' } })
const status = code => () => new Response('proxy down', { status: code, headers: { 'content-type': 'text/plain' } })
const socket = code => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error('socket'), { code }) })
const chatOk = json(200, { choices: [{ message: { content: JSON.stringify({ full: 'Revenue grew 12 percent.', compressed: 'Revenue grew 12 percent.' }) } }] })

function sourcesFrom(over = {}) {
  return {
    [ADAPTER]: over[ADAPTER] ?? read(ADAPTER),
    [LIB]: over[LIB] ?? read(LIB),
    [TTS]: over[TTS] ?? read(TTS),
    [DRAFT]: over[DRAFT] ?? read(DRAFT),
    [VOICES]: read(VOICES),
    [BUDGET]: read(BUDGET),
  }
}

function header(headers, name) {
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name.toLowerCase())
  return found ? found[1] : undefined
}

function assertNoDirect(calls, label) {
  for (const call of calls) assert.ok(!call.url.includes('openrouter.ai'), `${label}: ${call.url}`)
}

function assertNoSecret(text) {
  assert.ok(!String(text).includes(ROUTER_KEY) && !String(text).includes(DIRECT_KEY) && !/Bearer\s/.test(String(text)), String(text))
}

async function suite(sources) {
  const off = runtime(sources, { OPENROUTER_API_KEY: DIRECT_KEY, NARRATION_ROUTER_ONLY_ENABLED: 'false', MODEL_ROUTER_URL: ROUTER_URL, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY }, [chatOk])
  assert.equal(off.load(TTS).isNarrationConfigured(), true, 'flag false stays configured from the direct key')
  assert.equal(off.load(LIB).narrationCallContext({ userId: 'user1' }), undefined, 'flag false does not mint a trace')
  const drafted = await off.load(DRAFT).draftSlideScript(SLIDE, 40, 20)
  assert.equal(drafted.full.includes('12'), true)
  assert.ok(off.calls[0].url.startsWith('https://openrouter.ai/'), 'flag false still calls OpenRouter')

  const bare = runtime(sources, { OPENROUTER_API_KEY: DIRECT_KEY, MODEL_ROUTER_URL: ROUTER_URL, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY }, [audio()])
  const spoken = await bare.load(TTS).synthesize('Revenue grew 12 percent.', 'alloy')
  assert.equal(spoken.servedBy, undefined)
  assert.ok(bare.calls[0].url.includes('openrouter.ai'))

  const missing = runtime(sources, { OPENROUTER_API_KEY: DIRECT_KEY, NARRATION_ROUTER_ONLY_ENABLED: 'true', MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY }, [])
  assert.equal(missing.load(TTS).isNarrationConfigured(), false, 'flag on ignores the direct key when the router is missing')
  assert.equal(missing.load(ADAPTER).getNarrationProviderAdapter().isConfigured(), false, 'the adapter ignores the direct key too')
  await assert.rejects(() => missing.load(ADAPTER).getNarrationProviderAdapter().draftScript('{}'), error => {
    assert.equal(error.reason, 'router_unconfigured')
    assertNoSecret(error.message)
    return true
  })
  await assert.rejects(() => missing.load(DRAFT).draftSlideScript(SLIDE, 40, 20), error => {
    assert.equal(error.message, 'router_unconfigured')
    assertNoSecret(error.message)
    return true
  })
  await assert.rejects(() => missing.load(TTS).synthesize('Revenue grew 12 percent.', 'alloy'), error => {
    assert.equal(error.message, 'router_unconfigured')
    assertNoSecret(error.message)
    return true
  })
  assert.equal(missing.calls.length, 0)

  const ctx = { userId: 'user1', sessionId: 'sess1', presentationId: 'deck1' }
  const on = runtime(sources, { OPENROUTER_API_KEY: DIRECT_KEY, NARRATION_ROUTER_ONLY_ENABLED: 'true', MODEL_ROUTER_URL: `${ROUTER_URL}/v1`, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY }, [chatOk, audio(), json(200, { data: { total_cost: 0.02 } })])
  const context = on.load(LIB).narrationCallContext(ctx)
  assert.match(context.traceId, /^trc_[0-9a-f]{12}$/, 'router-only mints a trace while NARRATION_VIA_ROUTER is unset')
  const script = await on.load(DRAFT).draftSlideScript(SLIDE, 40, 20, context)
  assert.equal(script.full.includes('12'), true)
  const speech = await on.load(TTS).synthesize('Revenue grew 12 percent.', 'alloy', context)
  assert.equal(speech.servedBy, 'router')
  const cost = await on.load(TTS).billedCostUsd('gen-1', 'router')
  assert.equal(cost, 0.02)
  assert.deepEqual(on.calls.map(call => call.url), [
    `${ROUTER_URL}/v1/chat/completions`,
    `${ROUTER_URL}/v1/audio/speech`,
    `${ROUTER_URL}/v1/generation?id=gen-1`,
  ])
  for (const call of on.calls) {
    assert.equal(header(call.headers, 'X-MR-Service'), 'studio')
    assert.equal(header(call.headers, 'Authorization'), `Bearer ${ROUTER_KEY}`)
    assert.ok(header(call.headers, 'X-MR-Trace-ID'))
  }
  assert.equal(header(on.calls[0].headers, 'X-MR-Trace-ID'), context.traceId, 'a caller trace is kept')
  assert.equal(header(on.calls[0].headers, 'X-MR-Task'), 'studio.narration_draft')
  assert.equal(header(on.calls[0].headers, 'X-MR-User-ID'), 'user1')
  assert.equal(header(on.calls[1].headers, 'X-MR-Task'), 'studio.narration_tts')
  assert.equal(header(on.calls[2].headers, 'X-MR-Task'), 'studio.narration_tts')
  assertNoDirect(on.calls, 'configured')

  const failures = [
    ['connect', () => { throw socket('ECONNREFUSED') }, 'router_connect_failed'],
    ['tls', () => { throw socket('UNABLE_TO_VERIFY_LEAF_SIGNATURE') }, 'router_connect_failed'],
    ['timeout', () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError') }, 'router_connect_failed'],
    ['proxy', status(502), 'router_upstream_error'],
    ['proxy503', status(503), 'router_upstream_error'],
  ]
  const omitted = runtime(sources, { OPENROUTER_API_KEY: DIRECT_KEY, NARRATION_ROUTER_ONLY_ENABLED: 'true', MODEL_ROUTER_URL: ROUTER_URL, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY }, [chatOk, audio()])
  await omitted.load(DRAFT).draftSlideScript(SLIDE, 40, 20)
  await omitted.load(TTS).synthesize('Revenue grew 12 percent.', 'alloy', { userId: 'user1' })
  for (const call of omitted.calls) assert.match(header(call.headers, 'X-MR-Trace-ID') ?? '', /^trc_[0-9a-f]{12}$/, 'draft and speech mint a trace when the caller omits one')
  assert.equal(header(omitted.calls[1].headers, 'X-MR-User-ID'), 'user1')
  assertNoDirect(omitted.calls, 'omitted trace')

  for (const [name, step, reason] of failures) {
    const rt = runtime(sources, { OPENROUTER_API_KEY: DIRECT_KEY, NARRATION_ROUTER_ONLY_ENABLED: 'true', MODEL_ROUTER_URL: ROUTER_URL, MODEL_ROUTER_STUDIO_KEY: ROUTER_KEY }, [step, step])
    await assert.rejects(() => rt.load(DRAFT).draftSlideScript(SLIDE, 40, 20, context), error => error.message === reason, name)
    await assert.rejects(() => rt.load(TTS).synthesize('Revenue grew 12 percent.', 'alloy', context), error => error.message === reason, name)
    assertNoDirect(rt.calls, name)
    assert.equal(rt.calls.length, 2, name)
    for (const call of rt.calls) assert.ok(!call.url.includes(ROUTER_KEY), name)
  }
}

const mutants = [
  ['fallback to openrouter.ai on connect error', ADAPTER, "throw new NarrationRouterOnlyError(isConnectFailure(error) || isTimeout(error) ? 'router_connect_failed' : 'router_upstream_error')", "return { response: await fetch('https://openrouter.ai/api/v1/chat/completions', init), servedBy: 'direct' }"],
  ['isConfigured true from the direct key when the flag is on', TTS, 'return requireRouterSettings() !== null', "return Boolean(process.env.OPENROUTER_API_KEY) || requireRouterSettings() !== null"],
  ['adapter isConfigured true from the direct key', ADAPTER, 'return requireRouterSettings() !== null', "return Boolean(process.env.OPENROUTER_API_KEY) || requireRouterSettings() !== null"],
  ['drop X-MR-Service and X-MR-Task', LIB, "  headers['X-MR-Service'] = 'studio'\n  if (task) headers['X-MR-Task'] = task\n", ''],
  ['leak the router key in the error', ADAPTER, 'super(reason)', 'super(`${reason} ${process.env.MODEL_ROUTER_STUDIO_KEY}`)'],
  ['treat flag false as on', LIB, "return process.env.NARRATION_ROUTER_ONLY_ENABLED === 'true'", "return process.env.NARRATION_ROUTER_ONLY_ENABLED !== 'false'"],
  ['skip the trace when NARRATION_VIA_ROUTER is off', LIB, "  if (!narrationViaRouterOn() && isNarrationRouterOnlyEnabled()) {\n    return { ...ids, traceId: mintNarrationTraceId() }\n  }\n", ''],
  ['skip minting a trace when the caller omits one', ADAPTER, 'if (context?.traceId) return context\n  return { ...context, traceId: mintNarrationTraceId() }', 'return (context ?? {}) as NarrationCallContext'],
]

let failed = 0
try {
  await suite(sourcesFrom())
  console.log('PASS control')
} catch (error) {
  failed += 1
  console.error('FAIL control', error)
}

let caught = 0
for (const [name, rel, from, to] of mutants) {
  const text = read(rel)
  assert.ok(text.includes(from), `mutant source missing: ${name}`)
  const next = text.replace(from, to)
  assert.notEqual(next, text, name)
  try {
    await suite(sourcesFrom({ [rel]: next }))
    failed += 1
    console.error('SURVIVED', name)
  } catch {
    caught += 1
    console.log('CAUGHT', name)
  }
}

assert.equal(failed, 0)
assert.equal(caught, mutants.length)
console.log(`PASS test-studio-voice-router-only (${caught} mutants)`)
