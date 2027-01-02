// Piece 086 ("Stop a private call") — Behavioral & CA2-2427 OFF-parity proof for NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED.
// Offline only: fake microphone, virtual timer Clock, fake local audio blobs, host network guard installed, zero live/DB/paid calls.
// Strips all GIT_* environment variables before any git subprocess (CA2-2460 §F).
//
// Usage: node scripts/test-order-call-lifetime-086.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import dns from 'node:dns'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const releaseNetworkGuard = installHostNetworkGuard(net, dns)
const React = (await import('react')).default
const { renderToStaticMarkup } = await import('react-dom/server')

const BASE_SHA = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
const SWITCH = 'NEXT_PUBLIC_STUDIO_CALL_LIFETIME_ENABLED'
const SERVER_ROUTER = 'lib/server/studio-voice-router.ts'
const SERVER_ADAPTER = 'lib/server/studio-voice-provider-adapter.ts'
const CONTROLLER = 'lib/studio-voice-call-controller.ts'
const UI = 'lib/studio-voice-call-ui.ts'
const CLIENT_ROUTER = 'lib/studio-voice-call-router.ts'
const STAGE = 'components/builder/voice-call/voice-call-stage.tsx'
const STAGE_CSS = 'components/builder/voice-call/voice-call.css'
const PRODUCT_FILES = [SERVER_ROUTER, SERVER_ADAPTER, CONTROLLER, UI, CLIENT_ROUTER, STAGE]

// CA2-2460 §F: clean git env stripping ALL GIT_* variables so poisoned env vars never leak.
function cleanGitEnv() {
  const env = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) env[k] = v
  }
  return env
}

function gitShowBase(rel) {
  return execFileSync('/opt/homebrew/bin/git', ['-C', root, 'show', `${BASE_SHA}:${rel}`], {
    encoding: 'utf8',
    env: cleanGitEnv(),
    maxBuffer: 1 << 26,
  })
}

const compiledCache = new Map()
function compileTs(source, fileName) {
  const key = `${fileName}\0${source}`
  if (compiledCache.has(key)) return compiledCache.get(key)
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  if (errors.length) {
    throw new Error(`${fileName} transpile failed: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  }
  compiledCache.set(key, out.outputText)
  return out.outputText
}

function makeHost({ env = {}, stubs = {}, over = {} } = {}) {
  const cache = new Map()
  const resolveFile = (from, spec) => {
    const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const c of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c
    }
    throw new Error(`cannot resolve ${spec} from ${path.relative(root, from)}`)
  }
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const rel = path.relative(root, abs)
    const text = rel in over ? over[rel] : fs.readFileSync(abs, 'utf8')
    const require_ = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveFile(abs, spec))
      return require(spec)
    }
    new Function('module', 'exports', 'require', 'process', compileTs(text, rel))(
      mod,
      mod.exports,
      require_,
      { env: { ...env } },
    )
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

const macro = () => new Promise(resolve => setImmediate(resolve))
const settle = async (rounds = 4) => {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve()
    await macro()
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

// Virtual timer helper (matches scripts/test-studio-voice-call.mjs Clock)
class Clock {
  constructor(startMs = 100_000) {
    this.t = startMs
    this.timers = new Map()
    this.nextId = 1
  }
  now() { return this.t }
  set(fn, ms) {
    const id = this.nextId++
    this.timers.set(id, { id, fn, at: this.t + ms })
    return id
  }
  clear(id) { this.timers.delete(id) }
  pending() { return this.timers.size }
  async advance(ms) {
    const target = this.t + ms
    for (;;) {
      const next = [...this.timers.values()]
        .filter(timer => timer.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0]
      if (!next) break
      this.timers.delete(next.id)
      this.t = Math.max(this.t, next.at)
      next.fn()
      await settle(2)
    }
    this.t = target
    await settle(2)
  }
}

let frameCounter = 0
const makeFrame = (type, payload = {}, id = null) => ({
  type,
  session_id: 's1',
  message_id: id ?? `${type}-${++frameCounter}`,
  payload,
})

function makeWav({ rate = 16000, channels = 1, bits = 16, format = 1, samples = 1600 } = {}) {
  const data = samples * channels * (bits / 8)
  const b = Buffer.alloc(44 + data)
  b.write('RIFF', 0); b.writeUInt32LE(36 + data, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16)
  b.writeUInt16LE(format, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * channels * bits / 8, 28); b.writeUInt16LE(channels * bits / 8, 32); b.writeUInt16LE(bits, 34)
  b.write('data', 36); b.writeUInt32LE(data, 40)
  return new Uint8Array(b)
}

function makeCallWorld({
  env = {},
  over = {},
  connected = true,
  transcripts = ['hello director'],
  speakImpl = null,
  transcribeImpl = null,
  sendTurnImpl = null,
  recordingSpec = {},
  deferRecordingStop = false,
  prepareSpeech = null,
  reducedMotion = false,
} = {}) {
  const fullEnv = { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', ...env }
  const host = makeHost({ env: fullEnv, over })
  const ctlMod = host.load(CONTROLLER)
  const uiMod = host.load(UI)
  const routerMod = host.load(CLIENT_ROUTER)
  const clock = new Clock()
  const log = {
    micOpened: 0,
    micClosed: 0,
    recordings: [],
    cancelled: 0,
    plays: [],
    stops: 0,
    transcribeCalls: [],
    speakCalls: [],
    sentTurns: [],
    sentActions: [],
    preparedSpeech: [],
  }
  const state = { connected }
  const transcriptQueue = [...transcripts]
  const spec = { durationMs: 1200, peak: 0.25, ...recordingSpec }

  const envImpl = {
    secureContext: () => true,
    hasMic: () => true,
    openMic: async () => {
      log.micOpened++
      return {
        level: () => 0.15,
        setMuted: () => {},
        record: () => {
          const stopDef = deferRecordingStop ? deferred() : null
          const rec = {
            stopped: false,
            cancelled: false,
            stopDef,
            stop: async () => {
              rec.stopped = true
              if (stopDef) await stopDef.promise
              return { blob: new Blob(['fake-wav'], { type: 'audio/wav' }), durationMs: spec.durationMs, peak: spec.peak }
            },
            cancel: () => {
              rec.cancelled = true
              log.cancelled++
            },
          }
          log.recordings.push(rec)
          return rec
        },
        close: () => { log.micClosed++ },
      }
    },
    createPlayer: () => ({
      play: (blob, hooks) => { log.plays.push({ blob, hooks }) },
      stop: () => { log.stops++ },
      level: () => 0.3,
      prime: () => {},
    }),
    now: () => clock.now(),
    setTimer: (fn, ms) => clock.set(fn, ms),
    clearTimer: id => clock.clear(id),
    reducedMotion: () => reducedMotion,
    macApp: () => false,
    mac: () => false,
    ...(prepareSpeech ? { prepareSpeech: (blob, text) => { log.preparedSpeech.push({ blob, text }); return prepareSpeech(blob, text) } } : {}),
  }

  let ctl = null
  const port = {
    transcribe: async (blob, opts) => {
      const entry = { blob, signal: opts?.signal, abortedAtCall: Boolean(opts?.signal?.aborted) }
      log.transcribeCalls.push(entry)
      if (transcribeImpl) return transcribeImpl(blob, opts, routerMod, entry)
      return { text: transcriptQueue.length ? transcriptQueue.shift() : 'follow up', costUsd: 0.001 }
    },
    speak: async (text, opts) => {
      const entry = { text, opts, signal: opts?.signal, abortedAtCall: Boolean(opts?.signal?.aborted) }
      log.speakCalls.push(entry)
      if (speakImpl) return speakImpl(text, opts, routerMod, entry)
      if (opts?.signal?.aborted) throw new routerMod.VoiceRouterError('aborted', 'aborted')
      return { audio: new Blob([`audio:${text}`], { type: 'audio/mpeg' }), costUsd: 0.001 }
    },
  }

  const sendTurn = async text => {
    if (sendTurnImpl) return sendTurnImpl(text, { uiMod, ctl, log })
    const data = { text, client_caps: ['mdc1'] }
    uiMod.addVoiceCallFields(data, text)
    log.sentTurns.push({ text, data })
    if (data.mode === 'voice') ctl.onSent(text)
  }
  const sendAction = async (action, messageId, answerKey) => {
    const data = { text: action.label, action_value: action.value, action_label: action.label, client_caps: ['mdc1'] }
    uiMod.addVoiceCallFields(data, action.label)
    log.sentActions.push({ action, messageId, answerKey, data })
    if (data.mode === 'voice') ctl.onSent(action.label)
  }

  ctl = new ctlMod.VoiceCallController({
    env: envImpl,
    port,
    sendTurn,
    sendAction,
    isConnected: () => state.connected,
  })

  return {
    ctl,
    uiMod,
    routerMod,
    clock,
    log,
    state,
    snap: () => ctl.getSnapshot(),
    start: async (mode = 'audio') => { await ctl.startCall(mode); await settle() },
    talk: async (ms = 1200) => { ctl.pttDown(); await settle(); await clock.advance(ms); await ctl.pttUp(); await settle() },
    frame: async (type, payload = {}, id = null) => { ctl.onFrame(makeFrame(type, payload, id)); await settle() },
    playStart: async idx => { log.plays[idx].hooks.onStart(); await settle() },
    playEnd: async idx => { log.plays[idx].hooks.onEnd(); await settle() },
  }
}

function renderStageHtml(snapshot, env = {}, over = {}) {
  const fakePlayer = ({ pack, scene }) => React.createElement('div', { 'data-fake-player': 'true', 'data-pack': pack, 'data-scene': scene })
  const stageMod = makeHost({
    env: { NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true', ...env },
    over,
    stubs: { './companion-player': { CompanionPlayer: fakePlayer } },
  }).load(STAGE)
  return renderToStaticMarkup(React.createElement(stageMod.VoiceCallStage, {
    snapshot,
    pack: 'felix',
    choices: ['felix', 'bob'],
    onChooseCompanion: () => {},
    getLevel: () => 0,
    onTalkPress: () => {},
    onTalkRelease: () => {},
    onStop: () => {},
    onMute: () => {},
    onEnd: () => {},
    onRetry: () => {},
    onDismissNotice: () => {},
  }))
}

// Track active abort listeners on a Request's own AbortSignal to verify zero listener leaks on every exit.
function trackSignal(sig) {
  const activeListeners = new Set()
  const origAdd = sig.addEventListener.bind(sig)
  const origRemove = sig.removeEventListener.bind(sig)
  sig.addEventListener = (type, listener, options) => {
    if (type === 'abort') {
      const wrapped = (...args) => {
        if (options && typeof options === 'object' && options.once) activeListeners.delete(wrapped)
        return typeof listener === 'function' ? listener(...args) : listener.handleEvent(...args)
      }
      wrapped._orig = listener
      activeListeners.add(wrapped)
      return origAdd(type, wrapped, options)
    }
    return origAdd(type, listener, options)
  }
  sig.removeEventListener = (type, listener, options) => {
    if (type === 'abort') {
      for (const wrapped of [...activeListeners]) {
        if (wrapped._orig === listener || wrapped === listener) {
          activeListeners.delete(wrapped)
          origRemove(type, wrapped, options)
        }
      }
      return
    }
    return origRemove(type, listener, options)
  }
  return { listenerCount: () => activeListeners.size }
}

// Track active setTimeout handles during a server handler call to prove zero timer leaks on every exit.
async function withTimerLeakCheck(label, fn) {
  const activeTimers = new Set()
  const origSet = globalThis.setTimeout
  const origClear = globalThis.clearTimeout
  globalThis.setTimeout = (cb, ms, ...args) => {
    let handle
    handle = origSet((...cbArgs) => {
      activeTimers.delete(handle)
      cb(...cbArgs)
    }, ms, ...args)
    activeTimers.add(handle)
    return handle
  }
  globalThis.clearTimeout = handle => {
    activeTimers.delete(handle)
    return origClear(handle)
  }
  try {
    return await fn()
  } finally {
    globalThis.setTimeout = origSet
    globalThis.clearTimeout = origClear
    const leaked = activeTimers.size
    for (const h of activeTimers) origClear(h)
    assert.equal(leaked, 0, `${label}: 0 leaked timers after exit (found ${leaked})`)
  }
}

const ON_ENV = { [SWITCH]: 'true' }
const failures = []
let passed = 0

async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS: ${name}`)
  } catch (err) {
    failures.push({ name, err })
    console.error(`FAIL: ${name}\n  ${err?.stack || err}`)
  }
}

// =================================================================================================
// 1. RED-FIRST CORE & LAZY TURN-TAGGED SPEECH QUEUE (ON)
// =================================================================================================

await test('1a. Red-first: 3 sentences queued, hold first response, Stop -> strictly 1 start, abort, 0 later audio, 0 second request', async () => {
  const firstHold = deferred()
  const w = makeCallWorld({
    env: ON_ENV,
    speakImpl: async (text, opts, routerMod) => {
      if (w.log.speakCalls.length === 1) {
        const blob = await firstHold.promise
        return { audio: blob, costUsd: 0.001 }
      }
      if (opts?.signal?.aborted) throw new routerMod.VoiceRouterError('aborted', 'aborted')
      return { audio: new Blob([text]), costUsd: 0.001 }
    },
  })
  await w.start()
  await w.talk()
  const threeSentences = 'First sentence about the slide. Second sentence about the chart. Third sentence about the layout.'
  await w.frame('chat_message', {
    text: threeSentences,
    spoken: threeSentences,
    ephemeral: false,
  })
  // Before REPLY_LEAD_MS (500ms), enqueue MUST NOT start any speech request before pump!
  assert.equal(w.log.speakCalls.length, 0, 'enqueue must not start speech before pump runs')

  // Advance past REPLY_LEAD_MS so pump starts ONLY the first sentence
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 1, 'pump starts strictly 1 speech request (sentence 1 only)')
  assert.equal(w.log.speakCalls[0].text, 'First sentence about the slide.')
  assert.equal(w.log.speakCalls[0].signal.aborted, false, 'first request signal active before Stop')

  // User presses Stop while sentence 1 response is held open
  w.ctl.stop()
  await settle()
  assert.equal(w.log.speakCalls[0].signal.aborted, true, 'Stop aborts the in-flight speech request')
  assert.ok(w.log.stops >= 1, 'Stop stops the audio player')
  assert.equal(w.snap().phase, 'idle', 'phase returns to idle on Stop')

  // Late completion of held first response MUST be ignored: no playback, no second request
  firstHold.resolve(new Blob(['late-audio']))
  await settle()
  await w.clock.advance(2000)
  assert.equal(w.log.plays.length, 0, 'late response after Stop must not play any audio')
  assert.equal(w.log.speakCalls.length, 1, 'no second speech request after Stop')
  w.ctl.dispose()
})

await test('1b. 1-sentence lookahead while playing: <=1 concurrent request, 0ms gap between sentences, Stop costs <=1 sentence', async () => {
  // Part A: 900ms voice, 3 sentences -> never >1 in-flight request, 0ms gap between sentences, NOT all 3 fetched eagerly
  let clockA
  let inFlightA = 0
  let maxInFlightA = 0
  const w = makeCallWorld({
    env: ON_ENV,
    speakImpl: (text, opts, routerMod) => {
      if (opts?.signal?.aborted) return Promise.reject(new routerMod.VoiceRouterError('aborted', 'aborted'))
      inFlightA++
      maxInFlightA = Math.max(maxInFlightA, inFlightA)
      return new Promise((resolve, reject) => {
        const timer = clockA.set(() => {
          inFlightA--
          resolve({ audio: new Blob([`a:${text}`]), costUsd: 0.001 })
        }, 900)
        opts?.signal?.addEventListener('abort', () => {
          clockA.clear(timer)
          inFlightA--
          reject(new routerMod.VoiceRouterError('aborted', 'aborted'))
        }, { once: true })
      })
    },
  })
  clockA = w.clock
  await w.start()
  await w.talk()
  const threeSentences = 'First sentence about the slide. Second sentence about the chart. Third sentence about the layout.'
  await w.frame('chat_message', {
    text: threeSentences,
    spoken: threeSentences,
    ephemeral: false,
  })
  assert.equal(w.log.speakCalls.length, 0, '0 speak requests before REPLY_LEAD_MS')

  // First tick at/after REPLY_LEAD_MS (500ms -> tick at +550ms): pump starts ONLY sentence 1 (still fetching -> sentence 2 NOT started yet!)
  await w.clock.advance(550)
  assert.equal(w.log.speakCalls.length, 1, 'pump starts strictly sentence 1 first')
  assert.equal(inFlightA, 1, '1 in-flight speak request while sentence 1 fetches')
  assert.equal(maxInFlightA, 1, 'max concurrent requests = 1')

  // 900ms later: sentence 1 arrives & enters player -> pump prefetches ONLY sentence 2 (NOT sentence 3!)
  await w.clock.advance(900)
  assert.equal(w.log.plays.length, 1, 'sentence 1 starts playing')
  assert.equal(w.log.speakCalls.length, 2, 'exact 1 lookahead: sentence 2 prefetched while sentence 1 plays')
  assert.equal(w.log.speakCalls[1].text, 'Second sentence about the chart.')
  assert.equal(inFlightA, 1, 'only sentence 2 in-flight after sentence 1 resolves')
  assert.equal(maxInFlightA, 1, 'never >1 concurrent speak request')

  // 900ms later: sentence 2 finishes prefetching; sentence 3 MUST STILL NOT be requested while sentence 1 plays
  await w.clock.advance(900)
  assert.equal(inFlightA, 0, 'sentence 2 ready before sentence 1 ends')
  assert.equal(w.log.speakCalls.length, 2, 'sentence 3 NOT eagerly prefetched while sentence 1 plays')

  // Sentence 1 plays and ends -> 0ms gap to sentence 2, chip/scene/stop stay steady, sentence 3 prefetched now
  await w.playStart(0)
  await w.clock.advance(2000)
  assert.equal(w.log.speakCalls.length, 2, 'still only 2 requests before sentence 1 ends')
  await w.playEnd(0)
  const snapAfterS1 = w.snap()
  assert.equal(w.log.plays.length, 2, '0ms gap: sentence 2 starts immediately when sentence 1 ends')
  assert.equal(snapAfterS1.chip, 'Speaking', 'chip stays Speaking across sentence boundary')
  assert.equal(snapAfterS1.scene, 'speaking', 'scene stays speaking across sentence boundary')
  assert.equal(snapAfterS1.controls.stop, true, 'Stop control stays active across sentence boundary')
  assert.equal(w.log.speakCalls.length, 3, 'sentence 3 prefetched once sentence 2 begins playing')
  assert.equal(maxInFlightA, 1, 'max concurrent requests remains 1')

  // Sentence 2 plays and ends -> 0ms gap to sentence 3
  await w.playStart(1)
  await w.clock.advance(2000)
  await w.playEnd(1)
  assert.equal(w.log.plays.length, 3, '0ms gap: sentence 3 starts immediately when sentence 2 ends')
  await w.playStart(2)
  await w.playEnd(2)
  assert.equal(w.snap().phase, 'idle', 'returns to idle after sentence 3 drains')
  assert.equal(maxInFlightA, 1, 'strictly <=1 concurrent speak request across entire 3-sentence reply')
  w.ctl.dispose()

  // Part B: Stop while sentence 1 plays & sentence 2 prefetches -> aborts sentence 2, NEVER requests sentence 3 (<=1 sentence cost)
  let clockB
  const wb = makeCallWorld({
    env: ON_ENV,
    speakImpl: (text, opts, routerMod) => new Promise((resolve, reject) => {
      if (opts?.signal?.aborted) { reject(new routerMod.VoiceRouterError('aborted', 'aborted')); return }
      const timer = clockB.set(() => resolve({ audio: new Blob([`b:${text}`]), costUsd: 0.001 }), 900)
      opts?.signal?.addEventListener('abort', () => {
        clockB.clear(timer)
        reject(new routerMod.VoiceRouterError('aborted', 'aborted'))
      }, { once: true })
    }),
  })
  clockB = wb.clock
  await wb.start()
  await wb.talk()
  await wb.frame('chat_message', { text: threeSentences, spoken: threeSentences, ephemeral: false })
  await wb.clock.advance(1500) // S1 ready & playing (at +1450ms), S2 prefetch in flight
  await wb.playStart(0)
  assert.equal(wb.log.speakCalls.length, 2, 'S1 played + S2 prefetching')
  assert.equal(wb.log.speakCalls[1].signal.aborted, false, 'S2 active before Stop')
  wb.ctl.stop()
  await settle()
  assert.equal(wb.log.speakCalls[1].signal.aborted, true, 'Stop immediately aborts prefetched S2')
  assert.equal(wb.snap().phase, 'idle', 'Stop returns to idle')
  await wb.clock.advance(3000)
  assert.equal(wb.log.plays.length, 1, 'S2 never plays after Stop')
  assert.equal(wb.log.speakCalls.length, 2, 'S3 never requested after Stop (costs <=1 sentence)')
  wb.ctl.dispose()

  // Part C: Sentence 1 ends BEFORE sentence 2 prefetch resolves -> reuses in-flight S2 request (no duplicate), maxInFlight === 1
  let clockC
  let inFlightC = 0
  let maxInFlightC = 0
  const wc = makeCallWorld({
    env: ON_ENV,
    speakImpl: (text, opts, routerMod) => {
      if (opts?.signal?.aborted) return Promise.reject(new routerMod.VoiceRouterError('aborted', 'aborted'))
      inFlightC++
      maxInFlightC = Math.max(maxInFlightC, inFlightC)
      return new Promise((resolve, reject) => {
        const timer = clockC.set(() => {
          inFlightC--
          resolve({ audio: new Blob([`c:${text}`]), costUsd: 0.001 })
        }, 900)
        opts?.signal?.addEventListener('abort', () => {
          clockC.clear(timer)
          inFlightC--
          reject(new routerMod.VoiceRouterError('aborted', 'aborted'))
        }, { once: true })
      })
    },
  })
  clockC = wc.clock
  await wc.start()
  await wc.talk()
  await wc.frame('chat_message', { text: threeSentences, spoken: threeSentences, ephemeral: false })
  await wc.clock.advance(1500) // S1 ready & playing (at +1450ms), S2 prefetch started (needs 900ms -> ready at +2350ms)
  await wc.playStart(0)
  await wc.clock.advance(300) // +1800ms: S2 still has 550ms left
  await wc.playEnd(0) // S1 ends while S2 is still in flight!
  assert.equal(wc.log.speakCalls.length, 2, 'reuses in-flight S2 request without duplicating')
  assert.equal(wc.log.plays.length, 1, 'waiting only for remaining time of S2')
  assert.equal(maxInFlightC, 1, 'S3 not started while S2 still fetching')
  await wc.clock.advance(600) // +2400ms: S2 finishes!
  assert.equal(wc.log.plays.length, 2, 'S2 starts playing as soon as its in-flight fetch finishes')
  assert.equal(wc.log.speakCalls.length, 3, 'S3 prefetches only after S2 finishes fetching')
  assert.equal(maxInFlightC, 1, 'max concurrent requests strictly 1 even on early S1 end')
  wc.ctl.dispose()
})

await test('1c. Interrupted call with a new turn: barge-in aborts speech & transcription, ignores late completions, new turn succeeds', async () => {
  const holdSpeak = deferred()
  let speakCount = 0
  const w = makeCallWorld({
    env: ON_ENV,
    transcripts: ['first question', 'second question'],
    speakImpl: async (text, opts) => {
      speakCount++
      if (speakCount === 1) {
        const blob = await holdSpeak.promise
        return { audio: blob, costUsd: 0.001 }
      }
      return { audio: new Blob([text]), costUsd: 0.001 }
    },
  })
  await w.start()
  await w.talk()
  const threeSentences = 'First sentence about the slide. Second sentence about the chart. Third sentence about the layout.'
  await w.frame('chat_message', { text: threeSentences, spoken: threeSentences, ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 1, 'turn 1 started sentence 1')

  // Interrupt by starting to talk (barge-in)
  w.ctl.pttDown()
  await settle()
  assert.equal(w.log.speakCalls[0].signal.aborted, true, 'barge-in aborts turn 1 speech')
  assert.equal(w.snap().phase, 'listening', 'barge-in enters listening')

  // Resolve stale turn 1 speech while user is talking
  holdSpeak.resolve(new Blob(['stale-turn-1']))
  await settle()
  assert.equal(w.log.plays.length, 0, 'stale turn 1 speech ignored during barge-in')
  assert.equal(w.log.speakCalls.length, 1, 'stale turn 1 does not advance to sentence 2')

  // Finish turn 2
  await w.clock.advance(1200)
  await w.ctl.pttUp()
  await settle()
  assert.deepEqual(w.log.sentTurns.map(t => t.text), ['first question', 'second question'], 'turn 2 sent cleanly')
  await w.frame('chat_message', { text: 'Fresh answer.', spoken: 'Fresh answer.', ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 2, 'turn 2 speaks normally')
  assert.equal(w.log.speakCalls[1].text, 'Fresh answer.')
  assert.equal(w.log.plays.length, 1, 'turn 2 audio plays')
  await w.playStart(0)
  await w.playEnd(0)
  assert.equal(w.snap().phase, 'idle')

  // Also test transcription abort on Stop / Hang up
  const holdStt = deferred()
  const w2 = makeCallWorld({
    env: ON_ENV,
    transcribeImpl: async (_blob, opts) => {
      const text = await holdStt.promise
      return { text, costUsd: 0.002 }
    },
  })
  await w2.start()
  await w2.talk()
  assert.equal(w2.log.transcribeCalls.length, 1)
  assert.equal(w2.log.transcribeCalls[0].signal.aborted, false)
  w2.ctl.stop()
  await settle()
  assert.equal(w2.log.transcribeCalls[0].signal.aborted, true, 'Stop aborts in-flight transcription')
  holdStt.resolve('late transcript after stop')
  await settle()
  assert.equal(w2.log.sentTurns.length, 0, 'late transcription completion ignored after Stop')
  assert.equal(w2.ctl.getCost().totalUsd, 0, 'late cancelled transcription does not pollute meter')
  w.ctl.dispose()
  w2.ctl.dispose()
})

await test('1d. Queued filler, progress, card reading, AND cached audio are lazy & turn/call tagged', async () => {
  // 1) Filler + cached filler tagged with call & turn
  const holdFiller = deferred()
  let fillerReqCount = 0
  const w = makeCallWorld({
    env: ON_ENV,
    transcripts: ['turn one', 'turn two', 'turn three'],
    speakImpl: async (text, opts, routerMod) => {
      fillerReqCount++
      if (fillerReqCount === 1) {
        return { audio: new Blob([`cached:${text}`]), costUsd: 0.001 }
      }
      if (opts?.signal?.aborted) throw new routerMod.VoiceRouterError('aborted', 'aborted')
      const blob = await holdFiller.promise
      return { audio: blob, costUsd: 0.001 }
    },
  })
  await w.start()
  await w.talk()
  await w.clock.advance(1400) // triggers filler 1 (uncached -> fetched & cached)
  assert.equal(w.log.speakCalls.length, 1, 'filler 1 fetched via pump')
  await w.playStart(0)
  await w.playEnd(0)
  await w.frame('chat_message', { text: 'Done.', spoken: '', ephemeral: false })

  // Turn 2: filler 2 is uncached (held open), Stop aborts it and late completion does NOT play
  await w.talk()
  await w.clock.advance(1400)
  assert.equal(w.log.speakCalls.length, 2, 'filler 2 started')
  w.ctl.stop()
  await settle()
  assert.equal(w.log.speakCalls[1].signal.aborted, true, 'Stop aborts in-flight filler')
  holdFiller.resolve(new Blob(['late-filler']))
  await settle()
  assert.equal(w.log.plays.length, 1, 'late filler does not play after Stop')

  // Turn 3: filler 1 is now CACHED; queue it while another item is playing or stop before playback resolves
  // Start turn 3, wait 1.4s -> cached filler queued and started by pump; immediately Stop synchronously
  // before microtask plays it!
  await w.talk()
  w.clock.t += 1400
  w.ctl.tick() // enqueues cached filler (turn 3) and calls pump() -> schedules microtask
  w.ctl.stop() // synchronously invalidates turn BEFORE microtask resolves!
  await settle()
  assert.equal(w.log.plays.length, 1, 'cached filler invalidated before playback must NOT play')
  assert.equal(w.log.speakCalls.length, 2, 'cached filler made 0 new network calls')

  // 2) Progress line with 2 sentences -> lazy, only 1 started, Stop cancels 2nd
  const holdProg = deferred()
  const wp = makeCallWorld({
    env: ON_ENV,
    speakImpl: async () => ({ audio: await holdProg.promise, costUsd: 0.001 }),
  })
  await wp.start()
  await wp.frame('build_phase', { phase: 'building', spoken: 'Building slide one. Checking layout two.' })
  await wp.clock.advance(4500)
  assert.equal(wp.log.speakCalls.length, 1, 'progress line starts strictly 1 sentence at a time')
  wp.ctl.stop()
  await settle()
  assert.equal(wp.log.speakCalls[0].signal.aborted, true, 'Stop aborts in-flight progress speech')
  holdProg.resolve(new Blob(['late-prog']))
  await settle()
  assert.equal(wp.log.plays.length, 0, 'late progress audio ignored')
  assert.equal(wp.log.speakCalls.length, 1, 'progress sentence 2 never requested')

  // 3) Card reading (VOICE-CALL-CC readQuestionSetAloud + action_request card) -> lazy, only 1 started
  const holdCard = deferred()
  const wc = makeCallWorld({
    env: { ...ON_ENV, NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true' },
    speakImpl: async (text) => {
      if (wc.log.speakCalls.length === 1) return { audio: new Blob([text]), costUsd: 0.001 }
      return { audio: await holdCard.promise, costUsd: 0.001 }
    },
  })
  await wc.start('video')
  await wc.frame('action_request', {
    prompt_text: 'Quick questions',
    spoken: 'Full question text',
    companion_state: 'waiting',
    question_set: {
      id: 'qs-1',
      questions: [
        { id: 'q1', text: 'Who is the audience?', suggestions: [{ label: 'Board' }, { label: 'Team' }] },
        { id: 'q2', text: 'How many slides?', suggestions: [{ label: '5' }, { label: '10' }] },
      ],
    },
    actions: [{ label: 'Skip', value: 'skip_questions', primary: false, requires_input: false }],
  }, 'card-1')
  await wc.clock.advance(750)
  assert.equal(wc.log.speakCalls.length, 1, 'short card prompt requested once')
  await wc.playStart(0)
  await wc.playEnd(0)
  wc.ctl.readQuestionSetAloud()
  await settle()
  assert.equal(wc.log.speakCalls.length, 2, 'card reading starts strictly chunk 1 only (not all question chunks)')
  wc.ctl.stopReadingQuestions()
  await settle()
  assert.equal(wc.log.speakCalls[1].signal.aborted, true, 'stopReadingQuestions aborts active card-reading fetch')
  holdCard.resolve(new Blob(['late-card']))
  await settle()
  assert.equal(wc.log.speakCalls.length, 2, 'remaining card-reading chunks never requested after stop')

  // 4) Hang up (endCall) isolates new call from late completions of previous call
  const holdOldCall = deferred()
  const wh = makeCallWorld({
    env: ON_ENV,
    speakImpl: async (text) => {
      if (wh.log.speakCalls.length === 1) return { audio: await holdOldCall.promise, costUsd: 0.001 }
      return { audio: new Blob([text]), costUsd: 0.001 }
    },
  })
  await wh.start()
  await wh.frame('chat_message', { text: 'Old call line one. Line two.', spoken: 'Old call line one. Line two.', ephemeral: false })
  await wh.clock.advance(750)
  assert.equal(wh.log.speakCalls.length, 1)
  wh.ctl.endCall()
  await settle()
  assert.equal(wh.log.speakCalls[0].signal.aborted, true, 'Hang up aborts speech')
  assert.equal(wh.log.micClosed, 1, 'Hang up releases mic')
  assert.equal(wh.clock.pending(), 0, 'Hang up clears timers')
  await wh.start()
  holdOldCall.resolve(new Blob(['from-old-call']))
  await settle()
  assert.equal(wh.log.plays.length, 0, 'late audio from ended call never plays in new call')
  assert.equal(wh.log.speakCalls.length, 1, 'no stale sentence 2 from old call')

  w.ctl.dispose(); wp.ctl.dispose(); wc.ctl.dispose(); wh.ctl.dispose()
})

await test('1e. Speech failure retains text, suppresses speech ONLY until next turn/call, no retry or refund promise', async () => {
  let failSpeech = true
  const w = makeCallWorld({
    env: ON_ENV,
    transcripts: ['first turn', 'second turn'],
    speakImpl: async (text, _opts, routerMod) => {
      if (failSpeech) throw new routerMod.VoiceRouterError('not_connected', 'speech down')
      return { audio: new Blob([text]), costUsd: 0.001 }
    },
  })
  await w.start()
  await w.talk()
  const reply1 = 'First sentence about the slide. Second sentence about the chart. Third sentence about the layout.'
  await w.frame('chat_message', { text: reply1, spoken: reply1, ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 1, 'speech failure stops immediately after 1 attempt (no retry for sentences 2 & 3)')
  assert.equal(w.snap().caption, reply1, 'caption text is retained on speech failure')
  assert.equal(w.snap().phase, 'idle', 'turn settles cleanly to idle')
  assert.ok(w.snap().notice && !/refund/i.test(JSON.stringify(w.snap().notice)), 'notice makes no refund promise')

  // Same turn (before next user turn): follow-up progress/card stays suppressed
  await w.frame('build_phase', { phase: 'building', spoken: 'Still same turn progress.' })
  await w.clock.advance(5000)
  assert.equal(w.log.speakCalls.length, 1, 'speech remains suppressed until next turn')

  // Next user turn: speechOff clears and Director speaks normally again!
  failSpeech = false
  await w.talk()
  await w.frame('chat_message', { text: 'Recovered reply.', spoken: 'Recovered reply.', ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 2, 'speech recovers on next user turn')
  assert.equal(w.log.speakCalls[1].text, 'Recovered reply.')
  assert.equal(w.log.plays.length, 1, 'recovered audio plays')
  await w.playStart(0)
  await w.playEnd(0)

  // Also verify speechOff clears on a new call even without another turn in call 1
  failSpeech = true
  await w.talk()
  await w.frame('chat_message', { text: 'Fail before hangup.', spoken: 'Fail before hangup.', ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 3)
  w.ctl.endCall()
  await settle()
  failSpeech = false
  await w.start()
  await w.frame('chat_message', { text: 'Fresh call reply.', spoken: 'Fresh call reply.', ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.speakCalls.length, 4, 'speechOff does not survive into a new call')
  assert.equal(w.log.plays.length, 2)
  w.ctl.dispose()
})

await test('1f. Late sendTurn and late recording.stop() rejection from ended call cannot clobber ended state or Call 2', async () => {
  // Probe 5C: Call 1 enters pending sendTurn -> Hang up -> Call 2 Turn 1 (reuses cs.turn === 1) -> Call 1 stale sendTurn settles
  const call1SendHold = deferred()
  const call2SendHold = deferred()
  let sendCount = 0
  const w1 = makeCallWorld({
    env: ON_ENV,
    transcripts: ['call one question', 'call two question'],
    sendTurnImpl: async (text, { uiMod, ctl, log }) => {
      sendCount++
      if (sendCount === 1) {
        await call1SendHold.promise
        return
      }
      await call2SendHold.promise
      const data = { text, client_caps: ['mdc1'] }
      uiMod.addVoiceCallFields(data, text)
      log.sentTurns.push({ text, data })
      if (data.mode === 'voice') ctl.onSent(text)
    },
  })
  await w1.start()
  await w1.talk() // Call 1 turn 1 awaits call1SendHold
  assert.equal(sendCount, 1, 'Call 1 entered sendTurn')
  w1.ctl.endCall()
  await settle()
  await w1.start()
  await w1.talk() // Call 2 turn 1 (also cs.turn === 1) awaits call2SendHold
  assert.equal(sendCount, 2, 'Call 2 entered sendTurn')
  assert.equal(w1.snap().phase, 'thinking', 'Call 2 is thinking while awaiting sendTurn')

  // Stale Call 1 sendTurn settles now -> MUST NOT disarm Call 2 voice turn or failTurn(1, "not_sent")!
  call1SendHold.resolve()
  await settle()
  assert.equal(w1.snap().phase, 'thinking', 'stale Call 1 sendTurn did NOT kill Call 2 active turn')
  assert.equal(w1.snap().notice, null, 'stale Call 1 sendTurn surfaced no spurious notice')

  // Now Call 2 sendTurn completes cleanly with its armed voice turn intact!
  call2SendHold.resolve()
  await settle()
  assert.equal(w1.log.sentTurns.length, 1, 'Call 2 sendTurn completed')
  assert.equal(w1.log.sentTurns[0].data.mode, 'voice', 'Call 2 armed voice turn was NOT wiped by Call 1')
  assert.equal(w1.snap().phase, 'thinking', 'Call 2 remains awaiting Director reply')
  assert.equal(w1.snap().notice, null, 'Call 2 has no failure notice')
  w1.ctl.dispose()

  // Probe 5D (a): recording.stop() rejects AFTER endCall() -> no spurious "Couldn't hear that" notice on ended call
  const w2 = makeCallWorld({ env: ON_ENV, deferRecordingStop: true })
  await w2.start()
  w2.ctl.pttDown()
  await settle()
  const ptt1 = w2.ctl.pttUp()
  await settle()
  w2.ctl.endCall()
  await settle()
  assert.equal(w2.snap().active, false)
  assert.equal(w2.snap().notice, null)
  w2.log.recordings[0].stopDef.reject(new Error('mic closed'))
  await ptt1
  await settle()
  assert.equal(w2.snap().active, false, 'ended call stays ended')
  assert.equal(w2.snap().notice, null, 'late recording.stop() rejection on ended call sets NO notice')

  // Probe 5D (b): Call 1 recording.stop() rejects AFTER Call 2 started & is actively listening -> Call 2 recording stays live!
  const w3 = makeCallWorld({ env: ON_ENV, deferRecordingStop: true })
  await w3.start()
  w3.ctl.pttDown()
  await settle()
  const staleStop = w3.ctl.pttUp()
  await settle()
  w3.ctl.endCall()
  await settle()
  await w3.start()
  w3.ctl.pttDown()
  await settle()
  assert.equal(w3.log.recordings.length, 2, 'Call 2 opened a fresh recording')
  assert.equal(w3.snap().phase, 'listening', 'Call 2 is actively listening')

  w3.log.recordings[0].stopDef.reject(new Error('stale recorder rejected'))
  await staleStop
  await settle()
  assert.equal(w3.snap().phase, 'listening', 'stale Call 1 recording.stop() rejection did NOT end Call 2 listening')
  assert.equal(w3.log.recordings[1].cancelled, false, 'Call 2 live recording was NOT cancelled')
  assert.equal(w3.snap().notice, null, 'stale Call 1 recording.stop() rejection surfaced NO notice')
  w2.ctl.dispose()
  w3.ctl.dispose()
})

await test('1g. Ended, failed, or dropped line ALWAYS frees the player even when turn changed (CHIEF CA2-2516 §C.1)', async () => {
  // Case A (CHIEF P1): filler playing -> silent reply ends turn -> two spoken messages arrive -> filler ends -> both play cleanly
  const w1 = makeCallWorld({ env: ON_ENV })
  await w1.start()
  await w1.talk()
  for (let i = 0; i < 40 && !w1.log.plays.length; i++) await w1.clock.advance(250)
  const fillerCount = w1.log.speakCalls.length
  assert.equal(fillerCount, 1, 'filler started')
  await w1.playStart(0)
  await w1.frame('chat_message', { text: 'In the chat only.', ephemeral: false })
  assert.equal(w1.snap().phase, 'idle', 'silent reply returns phase to idle')
  await w1.frame('chat_message', { text: 'Here is your outline.', spoken: 'Here is your outline.', ephemeral: false })
  await w1.clock.advance(1000)
  await w1.playEnd(0) // filler ends after turn already changed!
  await w1.clock.advance(5000)
  assert.equal(w1.log.plays.length, 2, 'filler end frees player so next spoken line plays')
  assert.equal(w1.snap().chip, 'Your turn', 'chip does not stay stuck on Speaking')
  await w1.frame('chat_message', { text: 'And one more.', spoken: 'And one more line.', ephemeral: false })
  await w1.clock.advance(5000)
  assert.deepEqual(
    w1.log.speakCalls.slice(fillerCount).map(c => c.text),
    ['Here is your outline.', 'And one more line.'],
    'both subsequent lines are requested cleanly',
  )
  await w1.playStart(1)
  await w1.playEnd(1)
  assert.equal(w1.log.plays.length, 3, 'second subsequent line plays after first ends')
  await w1.playStart(2)
  await w1.playEnd(2)
  assert.equal(w1.snap().phase, 'idle', 'drains back to idle')
  assert.equal(w1.snap().chip, 'Your turn', 'chip settles to Your turn')
  w1.ctl.dispose()

  // Case B: filler fails via onError after turn changed -> player still freed and next message plays
  const w2 = makeCallWorld({ env: ON_ENV })
  await w2.start()
  await w2.talk()
  for (let i = 0; i < 40 && !w2.log.plays.length; i++) await w2.clock.advance(250)
  await w2.playStart(0)
  await w2.frame('chat_message', { text: 'In the chat only.', ephemeral: false })
  await w2.frame('chat_message', { text: 'After error line.', spoken: 'After error line.', ephemeral: false })
  await w2.clock.advance(1000)
  w2.log.plays[0].hooks.onError()
  await settle()
  assert.equal(w2.log.plays.length, 2, 'onError after turn change frees player and plays queued line')
  await w2.playStart(1)
  await w2.playEnd(1)
  assert.equal(w2.snap().phase, 'idle')
  assert.equal(w2.snap().chip, 'Your turn')
  w2.ctl.dispose()

  // Case C: filler dropped while still FETCHING when turn changed -> stale blob dropped AND player freed for next line
  const holdFiller = deferred()
  let callsC = 0
  const w3 = makeCallWorld({
    env: ON_ENV,
    speakImpl: async text => {
      callsC++
      if (callsC === 1) return { audio: await holdFiller.promise, costUsd: 0.001 }
      return { audio: new Blob([`c:${text}`]), costUsd: 0.001 }
    },
  })
  await w3.start()
  await w3.talk()
  await w3.clock.advance(1400) // filler fetch started and held open
  assert.equal(w3.log.speakCalls.length, 1)
  assert.equal(w3.log.plays.length, 0)
  await w3.frame('chat_message', { text: 'In the chat only.', ephemeral: false })
  await w3.frame('chat_message', { text: 'After dropped filler.', spoken: 'After dropped filler.', ephemeral: false })
  await w3.clock.advance(1000)
  holdFiller.resolve(new Blob(['stale-filler']))
  await settle()
  await w3.clock.advance(1000)
  assert.equal(w3.log.plays.length, 1, 'dropped filler frees player so new line plays (stale filler skipped)')
  assert.equal(w3.log.speakCalls[1]?.text, 'After dropped filler.')
  await w3.playStart(0)
  await w3.playEnd(0)
  assert.equal(w3.snap().phase, 'idle')
  assert.equal(w3.snap().chip, 'Your turn')
  w3.ctl.dispose()

  // Case D: filler dropped at late onStart after turn changed -> player stopped & freed for next line
  const w4 = makeCallWorld({ env: ON_ENV })
  await w4.start()
  await w4.talk()
  for (let i = 0; i < 40 && !w4.log.plays.length; i++) await w4.clock.advance(250)
  await w4.frame('chat_message', { text: 'In the chat only.', ephemeral: false })
  await w4.frame('chat_message', { text: 'After late onStart.', spoken: 'After late onStart.', ephemeral: false })
  await w4.clock.advance(1000)
  await w4.playStart(0) // stale onStart fires after turn already changed!
  await w4.clock.advance(1000)
  assert.equal(w4.log.plays.length, 2, 'dropped late onStart frees player and advances to queued line')
  await w4.playStart(1)
  await w4.playEnd(1)
  assert.equal(w4.snap().phase, 'idle')
  assert.equal(w4.snap().chip, 'Your turn')
  w4.ctl.dispose()
})

// =================================================================================================
// 2. 30-SECOND RECORDING CAP & 25-SECOND COUNTDOWN IN BOTH PRESS MODES (ON)
// =================================================================================================

await test('2a. Hold-to-talk: countdown from 25s (5..1), auto-submit ONCE at 30s, release at deadline = 0 double-submit', async () => {
  // Case 1: tick hits 30s first (with deferred recording.stop), then user releases at deadline
  const w1 = makeCallWorld({ env: ON_ENV, deferRecordingStop: true })
  await w1.start()
  w1.ctl.talkPress()
  await settle()
  await w1.clock.advance(24_750)
  assert.equal(w1.snap().recordingSecondsLeft, null, 'no countdown before 25s')
  await w1.clock.advance(250) // 25,000 ms
  assert.equal(w1.snap().recordingSecondsLeft, 5, 'countdown starts at 5s at 25s')
  const stageCountdownHtml = renderStageHtml(w1.snap(), ON_ENV)
  assert.ok(stageCountdownHtml.includes('5s') || stageCountdownHtml.includes('5'), 'VoiceCallStage renders visible countdown')
  assert.ok(stageCountdownHtml.includes('data-studio-voice-countdown="5"'), 'VoiceCallStage marks countdown attribute')
  await w1.clock.advance(1000); assert.equal(w1.snap().recordingSecondsLeft, 4, '4s at 26s')
  await w1.clock.advance(1000); assert.equal(w1.snap().recordingSecondsLeft, 3, '3s at 27s')
  await w1.clock.advance(1000); assert.equal(w1.snap().recordingSecondsLeft, 2, '2s at 28s')
  await w1.clock.advance(1000); assert.equal(w1.snap().recordingSecondsLeft, 1, '1s at 29s')
  assert.equal(w1.log.transcribeCalls.length, 0, 'not submitted yet at 29s')

  await w1.clock.advance(1000) // 30,000 ms -> auto-submits ONCE
  assert.equal(w1.snap().holding, false, 'holding cleared at 30s')
  assert.equal(w1.snap().recordingSecondsLeft, null, 'countdown cleared at 30s')
  // User releases right at deadline while recording.stop() is still pending
  w1.ctl.talkRelease()
  await w1.ctl.pttUp()
  w1.log.recordings[0].stopDef.resolve()
  await settle()
  assert.equal(w1.log.transcribeCalls.length, 1, 'strictly 1 submit when tick hits 30s then user releases')
  assert.equal(w1.log.sentTurns.length, 1)

  // Case 2: user releases at exact 30,000ms BEFORE tick runs (deferred recording.stop) -> tick must NOT double-submit
  const w2 = makeCallWorld({ env: ON_ENV, deferRecordingStop: true })
  await w2.start()
  w2.ctl.talkPress()
  await settle()
  await w2.clock.advance(29_750)
  w2.clock.t += 250 // exact 30,000ms
  w2.ctl.talkRelease() // user releases BEFORE tick!
  w2.ctl.tick() // tick runs at exact 30,000ms while recording.stop() is pending!
  w2.log.recordings[0].stopDef.resolve()
  await settle()
  assert.equal(w2.log.transcribeCalls.length, 1, 'strictly 1 submit when user releases right before 30s tick')
  assert.equal(w2.log.sentTurns.length, 1)
  w1.ctl.dispose(); w2.ctl.dispose()
})

await test('2b. Tap-to-talk (latched): countdown from 25s, auto-submit ONCE at 30s, tap at deadline = 0 double-submit', async () => {
  const w = makeCallWorld({ env: ON_ENV, deferRecordingStop: true })
  await w.start()
  w.ctl.talkPress()
  await w.clock.advance(100)
  w.ctl.talkRelease() // < 300ms -> latched!
  await settle()
  assert.equal(w.snap().latched, true, 'tap latched microphone on')
  assert.equal(w.snap().holding, true)

  await w.clock.advance(24_650) // 24,750ms elapsed
  assert.equal(w.snap().recordingSecondsLeft, null, 'latched: no countdown before 25s')
  await w.clock.advance(250) // 25,000ms elapsed
  assert.equal(w.snap().recordingSecondsLeft, 5, 'latched: countdown starts at 5s at 25s')
  await w.clock.advance(4000) // 29,000ms elapsed
  assert.equal(w.snap().recordingSecondsLeft, 1, 'latched: 1s at 29s')
  assert.equal(w.log.transcribeCalls.length, 0)

  await w.clock.advance(1000) // 30,000ms elapsed -> auto-submit ONCE!
  assert.equal(w.snap().latched, false, 'latch cleared at 30s')
  assert.equal(w.snap().holding, false, 'holding cleared at 30s')
  // User taps at the exact deadline while stop() is still pending
  w.ctl.talkPress()
  w.ctl.talkRelease()
  w.log.recordings[0].stopDef.resolve()
  await settle()
  assert.equal(w.log.recordings.length, 1, 'tapping at 30s deadline does not start a second recording while submitting')
  assert.equal(w.log.transcribeCalls.length, 1, 'latched: strictly 1 submit at 30s')
  assert.equal(w.log.sentTurns.length, 1)
  w.ctl.dispose()
})

// =================================================================================================
// 3. 413 REFUSAL & RECONNECTING STATE (ON)
// =================================================================================================

await test('3a. 413 refusal maps to exact "Please speak for under 30 seconds." and renders in VoiceCallStage', async () => {
  const routerMod = makeHost({ env: ON_ENV }).load(CLIENT_ROUTER)
  assert.equal(routerMod.routerErrorKind(413), 'too_long', 'ON: HTTP 413 maps to too_long')
  class FakeForm { append() {} }
  const port = routerMod.createVoiceRouterPort(
    async () => ({ ok: false, status: 413, headers: { get: () => null }, json: async () => ({ error: 'too long' }), blob: async () => new Blob() }),
    FakeForm,
  )
  const err = await port.transcribe(new Blob(['big'])).catch(e => e)
  assert.equal(err.kind, 'too_long', 'port.transcribe 413 throws VoiceRouterError(too_long)')

  const w = makeCallWorld({
    env: ON_ENV,
    transcribeImpl: async (_blob, _opts, rm) => { throw new rm.VoiceRouterError('too_long', 'Transcription answered 413') },
  })
  await w.start()
  await w.talk()
  assert.equal(w.snap().notice?.title, 'Please speak for under 30 seconds.', 'exact 413 notice wording')
  assert.equal(w.snap().phase, 'idle')
  assert.equal(w.snap().active, true, 'call remains active after 413 refusal')
  assert.equal(w.log.sentTurns.length, 0, '413 sends 0 turns')
  const html = renderStageHtml(w.snap(), ON_ENV)
  assert.ok(html.includes('Please speak for under 30 seconds.'), 'VoiceCallStage renders exact 413 message')
  assert.ok(html.includes('Hold the button and try a shorter message.'), 'VoiceCallStage renders exact 413 step wording')
  assert.ok(html.includes('role="alert"'), '413 over-30s rejection keeps red error box role="alert"')
  assert.equal(html.includes('data-studio-voice-notice-tone="neutral"'), false, '413 over-30s rejection is NOT neutral')
  w.ctl.dispose()
})

await test('3b. Disconnected shows "Reconnecting", blocks new recordings and sends until reconnected', async () => {
  const w = makeCallWorld({ env: ON_ENV, transcripts: ['after reconnect'] })
  await w.start()
  assert.equal(w.snap().disconnected, false)
  assert.equal(w.snap().chip, 'Your turn')

  // Drop connection
  w.state.connected = false
  await w.clock.advance(250)
  assert.equal(w.snap().disconnected, true, 'snapshot reflects disconnected')
  assert.equal(w.snap().chip, 'Reconnecting', 'chip shows "Reconnecting"')
  assert.equal(w.snap().controls.talk, false, 'talk control disabled while disconnected')
  const discHtml = renderStageHtml(w.snap(), ON_ENV)
  assert.ok(discHtml.includes('Reconnecting'), 'VoiceCallStage shows "Reconnecting"')
  assert.ok(/aria-label="Hold to talk"[^>]*disabled|disabled=""[^>]*aria-label="Hold to talk"/.test(discHtml), 'talk button disabled in markup while disconnected')

  // Attempt recording while disconnected -> blocked (0 recordings)
  w.ctl.pttDown()
  w.ctl.talkPress()
  await settle()
  assert.equal(w.log.recordings.length, 0, 'new recordings blocked while disconnected')

  // Mid-recording disconnect -> release must NOT transcribe or send
  w.state.connected = true
  await w.clock.advance(250)
  assert.equal(w.snap().chip, 'Your turn', 'reconnected restores chip')
  w.ctl.pttDown()
  await settle()
  assert.equal(w.log.recordings.length, 1)
  w.state.connected = false
  await w.clock.advance(500)
  await w.ctl.pttUp()
  await settle()
  assert.equal(w.log.transcribeCalls.length, 0, 'disconnect during recording blocks transcribe')
  assert.equal(w.log.sentTurns.length, 0, 'disconnect during recording blocks send')
  assert.equal(w.snap().notice?.title, "That didn't reach the Director", 'disconnect during recording shows exact existing not_sent notice')

  // Mid-recording-stop disconnect (as recording ends) -> blocks transcribe/send AND shows exact existing notice
  const wStop = makeCallWorld({ env: ON_ENV, deferRecordingStop: true })
  await wStop.start()
  wStop.ctl.pttDown()
  await settle()
  const pttEnd = wStop.ctl.pttUp()
  await settle()
  wStop.state.connected = false
  wStop.log.recordings[0].stopDef.resolve()
  await pttEnd
  await settle()
  assert.equal(wStop.log.transcribeCalls.length, 0, 'disconnect as recording ends blocks transcribe')
  assert.equal(wStop.log.sentTurns.length, 0, 'disconnect as recording ends blocks send')
  assert.equal(wStop.snap().notice?.title, "That didn't reach the Director", 'disconnect as recording ends shows exact existing not_sent notice')

  // Mid-transcribe disconnect (CHIEF P3) -> sendTurn MUST be blocked AND show exact existing notice (retained after reconnect)
  const holdStt = deferred()
  const w2 = makeCallWorld({
    env: ON_ENV,
    transcribeImpl: async () => ({ text: await holdStt.promise, costUsd: 0.001 }),
  })
  await w2.start()
  await w2.talk()
  assert.equal(w2.log.transcribeCalls.length, 1)
  w2.state.connected = false
  await w2.clock.advance(250)
  holdStt.resolve('make slide four shorter')
  await settle()
  await w2.clock.advance(250)
  assert.equal(w2.log.sentTurns.length, 0, 'disconnect during transcribe blocks sendTurn')
  assert.equal(w2.snap().phase, 'idle')
  assert.deepEqual(w2.snap().transcript, [], 'lost turn is not falsely appended to transcript')
  assert.equal(w2.snap().notice?.title, "That didn't reach the Director", 'disconnect during transcribe shows exact existing not_sent notice')
  w2.state.connected = true
  await w2.clock.advance(500)
  assert.equal(w2.snap().notice?.title, "That didn't reach the Director", 'notice remains visible after reconnect until user acts')

  // Reconnect -> new recording and send succeed cleanly (and clears prior turn notice)
  w.state.connected = true
  await w.clock.advance(250)
  assert.equal(w.snap().disconnected, false)
  assert.equal(w.snap().controls.talk, true)
  await w.talk()
  assert.equal(w.snap().notice, null, 'starting a new turn clears prior turn notice')
  assert.equal(w.log.sentTurns.length, 1)
  assert.equal(w.log.sentTurns[0].text, 'after reconnect')
  w.ctl.dispose(); wStop.ctl.dispose(); w2.ctl.dispose()
})

// =================================================================================================
// 4. 5-MINUTE INACTIVITY AUTO-END (ON)
// =================================================================================================

await test('4. 5-minute inactivity ends call & releases mic; incoming audio does NOT reset inactivity', async () => {
  const w = makeCallWorld({ env: ON_ENV })
  await w.start()

  // Incoming audio at 2 min and 4 min MUST NOT reset inactivity!
  await w.clock.advance(120_000)
  await w.frame('chat_message', { text: 'Status update.', spoken: 'Status update.', ephemeral: false })
  await w.clock.advance(750)
  assert.equal(w.log.plays.length, 1)
  await w.playStart(0)
  await w.clock.advance(2000)
  await w.playEnd(0)

  await w.clock.advance(117_400) // total 240,000ms (4 min)
  await w.frame('build_phase', { phase: 'building', spoken: 'Still building.' })
  await w.clock.advance(4500)
  assert.equal(w.log.plays.length, 2)
  await w.playStart(1)
  await w.clock.advance(1500)
  await w.playEnd(1)

  // At 299,750ms total -> still active
  await w.clock.advance(53_750) // total 299,750ms
  assert.equal(w.snap().active, true, 'call still active just before 5 minutes')
  assert.equal(w.log.micClosed, 0)

  // At 300,000ms total -> ends call, releases mic, clears timers, shows ended notice
  await w.clock.advance(250)
  assert.equal(w.snap().active, false, 'call ended at 5 minutes without user input')
  assert.equal(w.log.micClosed, 1, 'microphone released on inactivity end')
  assert.equal(w.clock.pending(), 0, 'zero timers remain after inactivity end')
  assert.ok(w.snap().notice && /5 minutes|inactivity/i.test(w.snap().notice.title), 'ended state notice populated')
  const endedHtml = renderStageHtml(w.snap(), ON_ENV)
  assert.ok(endedHtml.includes('data-studio-voice-call="notice"'), 'VoiceCallStage renders docked ended notice above composer')

  // Verify user input DOES reset the 5-minute clock
  const w2 = makeCallWorld({ env: ON_ENV })
  await w2.start()
  await w2.clock.advance(240_000) // 4 min
  await w2.talk(1000) // user input at 4 min 1s!
  await w2.clock.advance(120_000) // now 6 min 1s total, but only 2 min since user input
  assert.equal(w2.snap().active, true, 'user input resets 5-min inactivity timer')
  assert.equal(w2.log.micClosed, 0)
  await w2.clock.advance(180_000) // now 5 min since user input
  assert.equal(w2.snap().active, false, 'ends 5 min after last user input')
  assert.equal(w2.log.micClosed, 1)
  w.ctl.dispose(); w2.ctl.dispose()
})

await test('4b. Normal inactivity end renders neutral info box while real errors keep red error box (CHIEF CA2-2547 §C.3)', async () => {
  // 1) Normal inactivity end (ON): neutral tone, role="status", aria-live="polite", exact unchanged wording, NO role="alert" or red styling
  const w = makeCallWorld({ env: ON_ENV })
  await w.start()
  await w.clock.advance(300_000)
  assert.equal(w.snap().active, false)
  assert.deepEqual(w.snap().notice, {
    kind: 'turn',
    title: 'Call ended after 5 minutes of inactivity',
    steps: ['The microphone has been released. You can start a new call anytime.'],
    retry: true,
    tone: 'neutral',
  }, 'inactivity end sets neutral tone with exact existing wording')
  const neutralHtml = renderStageHtml(w.snap(), ON_ENV)
  assert.ok(neutralHtml.includes('data-studio-voice-call="notice"'), 'inactivity notice docks above composer')
  assert.ok(neutralHtml.includes('data-studio-voice-notice-tone="neutral"'), 'inactivity notice carries neutral tone marker')
  assert.ok(neutralHtml.includes('role="status"'), 'inactivity notice uses role="status"')
  assert.ok(neutralHtml.includes('aria-live="polite"'), 'inactivity notice uses aria-live="polite"')
  assert.equal(neutralHtml.includes('role="alert"'), false, 'inactivity notice must NOT use role="alert"')
  assert.equal(/(?:bg|text|border)-red-|destructive/.test(neutralHtml), false, 'inactivity notice must NOT carry red/destructive utility classes')
  assert.ok(neutralHtml.includes('Call ended after 5 minutes of inactivity'), 'exact title preserved')
  assert.ok(neutralHtml.includes('The microphone has been released. You can start a new call anytime.'), 'exact step preserved')
  w.ctl.dispose()

  // 2) CSS check: neutral tone overrides red #b3261e border & background using neutral --ss-* surface/line tokens while keeping default error box red
  const css = fs.readFileSync(path.join(root, STAGE_CSS), 'utf8')
  const neutralCssLines = css.split('\n').filter(line => line.includes('[data-studio-voice-notice-tone="neutral"]'))
  assert.ok(neutralCssLines.length >= 1, 'voice-call.css defines neutral notice override rule')
  const neutralBoxRule = neutralCssLines.find(line => line.includes('border-color:') && line.includes('background:'))
  assert.ok(neutralBoxRule, 'neutral notice rule overrides both border-color and background')
  assert.ok(neutralBoxRule.includes('[data-studio-voice-call="notice"] .studio-voice-notice[data-studio-voice-notice-tone="neutral"]'), 'neutral CSS styles docked notice')
  assert.ok(neutralBoxRule.includes('[data-studio-voice-call="stage"] .studio-voice-notice[data-studio-voice-notice-tone="neutral"]'), 'neutral CSS styles stage notice')
  assert.ok(neutralBoxRule.includes('var(--ss-line') && neutralBoxRule.includes('var(--ss-surface'), 'neutral CSS uses neutral Studio tokens')
  assert.equal(/#b3261e|red/i.test(neutralBoxRule), false, 'neutral CSS rule must contain zero red styling')
  assert.ok(css.includes('border: 1px solid color-mix(in srgb, #b3261e 35%, var(--ss-line))'), 'default error notice keeps red border')
  assert.ok(css.includes('background: color-mix(in srgb, #b3261e 7%, var(--ss-panel))'), 'default error notice keeps red-tinted background')
  const endCallFitIdx = css.indexOf('/* VOICE-BAR-END-CALL-FIT:')
  if (endCallFitIdx >= 0) {
    assert.ok(css.indexOf('[data-studio-voice-notice-tone="neutral"]') < endCallFitIdx, 'neutral CSS rule stays before VOICE-BAR-END-CALL-FIT block')
  }

  // 3) Real errors when ON ALL keep the red error box (role="alert", NO neutral tone, NO role="status", NO aria-live="polite")
  const uiMod = makeHost({ env: ON_ENV }).load(UI)
  const ctlMod = makeHost({ env: ON_ENV }).load(CONTROLLER)

  // (a) Mic denied error (docked, active=false)
  const micDenied = makeCallWorld({ env: ON_ENV })
  const deniedCtl = new ctlMod.VoiceCallController({
    env: {
      secureContext: () => true,
      hasMic: () => true,
      openMic: async () => { const e = new Error('denied'); e.name = 'NotAllowedError'; throw e },
      createPlayer: () => ({ play: () => {}, stop: () => {}, level: () => 0, prime: () => {} }),
      now: () => 1000,
      setTimer: () => 1,
      clearTimer: () => {},
      reducedMotion: () => false,
      macApp: () => false,
      mac: () => false,
    },
    port: { transcribe: async () => ({ text: '', costUsd: 0 }), speak: async () => ({ audio: new Blob(), costUsd: 0 }) },
    sendTurn: () => {},
    sendAction: () => {},
    isConnected: () => true,
  })
  await deniedCtl.startCall('audio')
  await settle()
  assert.equal(deniedCtl.getSnapshot().notice?.kind, 'mic')
  assert.equal(deniedCtl.getSnapshot().notice?.tone, undefined, 'mic denied has no neutral tone')
  const micDeniedHtml = renderStageHtml(deniedCtl.getSnapshot(), ON_ENV)
  assert.ok(micDeniedHtml.includes('role="alert"'), 'mic denied keeps role="alert"')
  assert.equal(micDeniedHtml.includes('data-studio-voice-notice-tone="neutral"'), false, 'mic denied is NOT neutral')
  assert.equal(micDeniedHtml.includes('role="status"'), false, 'mic denied does NOT use role="status"')
  assert.equal(micDeniedHtml.includes('aria-live="polite"'), false, 'mic denied does NOT use aria-live="polite"')
  deniedCtl.dispose()
  micDenied.ctl.dispose()

  // (b) Every real SpeechProblem error (too_long, not_sent, failed, not_connected, limit, too_short, no_words, no_answer) keeps red alert box
  const baseSnap = makeCallWorld({ env: ON_ENV }).snap()
  for (const problem of ['too_long', 'not_sent', 'failed', 'not_connected', 'limit', 'too_short', 'no_words', 'no_answer']) {
    const words = uiMod.describeSpeechProblem(problem)
    assert.equal(words.tone, undefined, `real error ${problem} must not have neutral tone`)
    const errHtml = renderStageHtml({ ...baseSnap, active: false, notice: { kind: 'turn', ...words, retry: false } }, ON_ENV)
    assert.ok(errHtml.includes('role="alert"'), `real error ${problem} keeps role="alert"`)
    assert.equal(errHtml.includes('data-studio-voice-notice-tone="neutral"'), false, `real error ${problem} is NOT neutral`)
    assert.equal(errHtml.includes('role="status"'), false, `real error ${problem} does NOT use role="status"`)
    assert.equal(errHtml.includes('aria-live="polite"'), false, `real error ${problem} does NOT use aria-live="polite"`)
  }
})

function raceTimeout(promise, ms, label) {
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new assert.AssertionError({ message: `${label}: hung > ${ms}ms without aborting` })), ms)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

// =================================================================================================
// 5. SERVER-SIDE SIGNAL PROPAGATION THROUGH BOTH TRANSPORTS (ON)
// =================================================================================================

for (const [transportName, adapterFlag] of [
  ['direct router transport (STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED=false)', 'false'],
  ['provider adapter transport (STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED=true)', 'true'],
]) {
  await test(`5. Server signal propagation, body-read abort/timeout, cleanup & preservation — ${transportName}`, async () => {
    const host = makeHost({ env: {} })
    const serverRouter = host.load(SERVER_ROUTER)
    const serverEnv = (extra = {}) => ({
      NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
      [SWITCH]: 'true',
      STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: adapterFlag,
      MODEL_ROUTER_URL: 'https://router.synthetic.test/v1/',
      MODEL_ROUTER_STUDIO_KEY: 'sk-synthetic-test-key',
      ...extra,
    })
    const makeSttReq = signal => {
      const f = new FormData()
      f.append('audio', new Blob([makeWav()], { type: 'audio/wav' }), 'turn.wav')
      return new Request('http://studio.test/api/studio/voice/transcribe', { method: 'POST', body: f, signal })
    }
    const makeTtsReq = (body, signal) => new Request('http://studio.test/api/studio/voice/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    })

    for (const [kind, handler, mkReq, makeOkStreamResp] of [
      [
        'handleTranscribe',
        serverRouter.handleTranscribe,
        sig => makeSttReq(sig),
        (bodyStream) => new Response(bodyStream, {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'X-MR-Cost-USD': '0.0005', 'X-MR-Model-Served': 'google/gemini-3.5-flash-lite' },
        }),
      ],
      [
        'handleSpeak',
        serverRouter.handleSpeak,
        sig => makeTtsReq({ text: 'Hello world.', voice: 'andrew' }, sig),
        (bodyStream) => new Response(bodyStream, {
          status: 200,
          headers: { 'Content-Type': 'audio/mpeg', 'x-generation-id': 'gen-99', 'X-MR-Cost-USD': '0.0007', 'X-MR-Model-Served': 'microsoft/mai-voice-2.1-flash' },
        }),
      ],
    ]) {
      // (i) Already cancelled request -> 0 fetch calls, 0 listeners, 0 timers
      await withTimerLeakCheck(`${kind} already-cancelled (${transportName})`, async () => {
        const ac = new AbortController()
        ac.abort()
        const req = mkReq(ac.signal)
        const { listenerCount } = trackSignal(req.signal)
        let fetchCount = 0
        const res = await handler(req, {
          env: serverEnv(),
          fetch: async () => { fetchCount++; return new Response('no', { status: 500 }) },
          userId: async () => 'user_42',
          traceId: () => 'trc_111111111111',
          approveUser: async () => null,
          log: () => {},
          timeoutMs: 500,
        })
        assert.equal(fetchCount, 0, `${kind} (${transportName}): already cancelled request must not call fetch`)
        assert.equal(res.status, 499, `${kind} (${transportName}): already cancelled returns 499`)
        assert.equal(listenerCount(), 0, `${kind} (${transportName}): 0 listeners on already cancelled`)
      })

      // (ii) Abort DURING fetch -> upstream signal aborted, 0 listeners, 0 timers left
      await withTimerLeakCheck(`${kind} abort-during-fetch (${transportName})`, async () => {
        const ac = new AbortController()
        const req = mkReq(ac.signal)
        const { listenerCount } = trackSignal(req.signal)
        let upstreamSignal = null
        const fetchEntered = deferred()
        const p = handler(req, {
          env: serverEnv(),
          fetch: (_url, init) => {
            upstreamSignal = init.signal
            fetchEntered.resolve()
            return new Promise((_res, rej) => {
              init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true })
            })
          },
          userId: async () => 'user_42',
          traceId: () => 'trc_222222222222',
          approveUser: async () => null,
          log: () => {},
          timeoutMs: 5000,
        })
        await fetchEntered.promise
        ac.abort()
        const res = await raceTimeout(p, 250, `${kind} abort during fetch`)
        assert.equal(upstreamSignal.aborted, true, `${kind}: abort during fetch aborts upstream signal`)
        assert.equal(res.status, 499, `${kind}: abort during fetch returns 499`)
        assert.equal(listenerCount(), 0, `${kind}: 0 listeners left after fetch abort`)
      })

      // (iii) Stop DURING body read -> upstream signal aborted, stream cancelled, 0 listeners, 0 timers left
      await withTimerLeakCheck(`${kind} abort-during-body (${transportName})`, async () => {
        const ac = new AbortController()
        const req = mkReq(ac.signal)
        const { listenerCount } = trackSignal(req.signal)
        let upstreamSignal = null
        let streamCancelled = false
        const firstChunkSent = deferred()
        const p = handler(req, {
          env: serverEnv(),
          fetch: async (_url, init) => {
            upstreamSignal = init.signal
            const stream = new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode(kind === 'handleTranscribe' ? '{"choices":[{"message":' : 'ID3'))
                firstChunkSent.resolve()
              },
              cancel() { streamCancelled = true },
            })
            return makeOkStreamResp(stream)
          },
          userId: async () => 'user_42',
          traceId: () => 'trc_333333333333',
          approveUser: async () => null,
          log: () => {},
          timeoutMs: 5000,
        })
        await firstChunkSent.promise
        await settle(2)
        ac.abort()
        const res = await raceTimeout(p, 250, `${kind} abort during body read`)
        assert.equal(upstreamSignal.aborted, true, `${kind}: abort during body read aborts upstream signal`)
        assert.equal(streamCancelled, true, `${kind}: abort during body read cancels upstream stream`)
        assert.equal(res.status, 499, `${kind}: abort during body read returns 499`)
        assert.equal(listenerCount(), 0, `${kind}: 0 listeners left after body-read abort`)
      })

      // (iv) Timeout DURING body read -> upstream signal aborted, stream cancelled, 504, 0 listeners, 0 timers left
      await withTimerLeakCheck(`${kind} timeout-during-body (${transportName})`, async () => {
        const ac = new AbortController()
        const req = mkReq(ac.signal)
        const { listenerCount } = trackSignal(req.signal)
        let upstreamSignal = null
        let streamCancelled = false
        const res = await raceTimeout(handler(req, {
          env: serverEnv(),
          fetch: async (_url, init) => {
            upstreamSignal = init.signal
            const stream = new ReadableStream({
              start(controller) {
                controller.enqueue(new TextEncoder().encode('partial'))
              },
              cancel() { streamCancelled = true },
            })
            return makeOkStreamResp(stream)
          },
          userId: async () => 'user_42',
          traceId: () => 'trc_444444444444',
          approveUser: async () => null,
          log: () => {},
          timeoutMs: 30,
        }), 300, `${kind} timeout during body read`)
        assert.equal(upstreamSignal.aborted, true, `${kind}: timeout during body read aborts upstream signal`)
        assert.equal(streamCancelled, true, `${kind}: timeout during body read cancels upstream stream`)
        assert.equal(res.status, 504, `${kind}: timeout during body read returns 504`)
        assert.equal(listenerCount(), 0, `${kind}: 0 listeners left after body-read timeout`)
      })

      // (v) Success preserves user, accounting (internal log, no cost header), model (incl. MAI-VOICE-21), voice, and cleans up listeners & timers
      await withTimerLeakCheck(`${kind} normal-exit (${transportName})`, async () => {
        const ac = new AbortController()
        const req = mkReq(ac.signal)
        const { listenerCount } = trackSignal(req.signal)
        const logs = []
        const calls = []
        const res = await handler(req, {
          env: serverEnv({ STUDIO_MAI_VOICE_21_ENABLED: 'true' }),
          fetch: async (url, init) => {
            calls.push({ url, init })
            const bytes = kind === 'handleTranscribe'
              ? new TextEncoder().encode(JSON.stringify({ choices: [{ message: { content: ' kept transcript ' } }], usage: { cost: 0.0005 } }))
              : new Uint8Array([73, 68, 51, 9, 8, 7])
            const stream = new ReadableStream({
              start(c) { c.enqueue(bytes); c.close() },
            })
            return makeOkStreamResp(stream)
          },
          userId: async () => 'user_42',
          traceId: () => 'trc_555555555555',
          approveUser: async () => null,
          log: line => logs.push(line),
          timeoutMs: 500,
        })
        assert.equal(res.status, 200, `${kind}: normal completion 200`)
        assert.equal(listenerCount(), 0, `${kind}: 0 listeners left after normal exit`)
        assert.equal(calls[0].init.headers['X-MR-User-ID'], 'user_42', `${kind}: preserves user header`)
        assert.equal(calls[0].init.headers['X-MR-Trace-ID'], 'trc_555555555555', `${kind}: preserves trace header`)
        assert.equal(calls[0].init.headers['X-MR-Signal'], 'headers', `${kind}: preserves accounting signal header`)
        assert.equal(res.headers.get('X-Deckster-Cost-Usd'), null, `${kind}: never leaks cost header to browser`)
        assert.equal(logs.length, 1, `${kind}: logs internal accounting signal`)
        if (kind === 'handleTranscribe') {
          assert.deepEqual(await res.json(), { text: 'kept transcript' })
        } else {
          const sentBody = JSON.parse(calls[0].init.body)
          assert.equal(sentBody.model, 'microsoft/mai-voice-2.1-flash', 'preserves STUDIO_MAI_VOICE_21_ENABLED=true model')
          assert.equal(sentBody.voice, 'en-US-AndrewNeural', 'preserves selected voice')
          assert.equal(res.headers.get('x-generation-id'), 'gen-99', 'preserves x-generation-id')
          assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [73, 68, 51, 9, 8, 7])
        }
      })
    }
  })
}

// =================================================================================================
// 6. SWITCH STRICTNESS & CA2-2427 OFF PARITY AGAINST EXACT BASE e3b918cf (UAT FLAGS ON)
// =================================================================================================

await test('6. Switch strictness & CA2-2427 OFF parity vs exact base e3b918cf with UAT flags ON', async () => {
  const baseSources = Object.fromEntries(PRODUCT_FILES.map(rel => [rel, gitShowBase(rel)]))

  // Recorded UAT Studio flags ON, new switch OFF across all non-'true' values
  const UAT_FLAGS = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
    STUDIO_MAI_VOICE_21_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
    NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_ASK_CARD_IDENTITY_ENABLED: 'true',
  }

  for (const [label, val] of [
    ['undefined', undefined],
    ['empty', ''],
    ['false', 'false'],
    ['1', '1'],
    ['TRUE', 'TRUE'],
    ['True', 'True'],
    ['leading-space', ' true'],
    ['trailing-space', 'true '],
    ['yes', 'yes'],
  ]) {
    const offEnv = val === undefined ? { ...UAT_FLAGS } : { ...UAT_FLAGS, [SWITCH]: val }

    // 1) Client router: 413 stays 'failed' when OFF
    const headRouter = makeHost({ env: offEnv }).load(CLIENT_ROUTER)
    const baseRouter = makeHost({ env: offEnv, over: baseSources }).load(CLIENT_ROUTER)
    assert.equal(headRouter.routerErrorKind(413), baseRouter.routerErrorKind(413), `OFF (${label}): 413 mapping matches base`)
    assert.equal(headRouter.routerErrorKind(413), 'failed', `OFF (${label}): 413 stays failed`)

    // 2) Controller: identical eager dispatch, identical snapshot keys, identical 60s latch & no 5-min auto-end, identical speechOff persistence
    const runCtlTrace = async over => {
      const w = makeCallWorld({ env: offEnv, over, transcripts: ['one', 'two'] })
      await w.start()
      const initKeys = Object.keys(w.snap()).sort()
      const initTimers = w.clock.pending()
      const threeSentences = 'First sentence about the slide. Second sentence about the chart. Third sentence about the layout.'
      await w.frame('chat_message', { text: threeSentences, spoken: threeSentences, ephemeral: false })
      const eagerSpeaks = w.log.speakCalls.length
      // Advance 6 minutes -> OFF must NOT auto-end at 5 min
      await w.clock.advance(360_000)
      const activeAt6Min = w.snap().active
      // Disconnect -> OFF keeps original chip ('Your turn') and no 'disconnected' key
      w.state.connected = false
      await w.clock.advance(250)
      const discChip = w.snap().chip
      const discStageHtml = renderStageHtml(w.snap(), offEnv, over)
      // Latched at 31s -> OFF keeps latched until 60s (LATCH_MAX_MS)
      w.state.connected = true
      await w.clock.advance(250)
      w.ctl.talkPress()
      await w.clock.advance(100)
      w.ctl.talkRelease()
      await w.clock.advance(31_000)
      const latchedAt31s = w.snap().latched
      w.ctl.dispose()
      return { initKeys, initTimers, eagerSpeaks, activeAt6Min, discChip, discStageHtml, latchedAt31s }
    }

    const headTrace = await runCtlTrace({})
    const baseTrace = await runCtlTrace(baseSources)
    assert.deepEqual(headTrace, baseTrace, `OFF (${label}): controller & stage trace matches exact e3b918cf base`)

    // 2b) Stage notice rendering OFF parity: even with a notice carrying tone:'neutral', OFF renders exact base role="alert" markup
    const sampleNoticeSnap = {
      active: false, starting: false, phase: 'idle', scene: 'idle', chip: 'Your turn', dance: false,
      caption: null, progress: null, mode: 'audio', muted: false, reducedMotion: false, holding: false, latched: false,
      transcript: [], controls: { talk: false, stop: false, mute: false, end: false },
      notice: { kind: 'turn', title: 'Call ended after 5 minutes of inactivity', steps: ['The microphone has been released. You can start a new call anytime.'], retry: true, tone: 'neutral' },
    }
    const headNoticeHtml = renderStageHtml(sampleNoticeSnap, offEnv, {})
    const baseNoticeHtml = renderStageHtml(sampleNoticeSnap, offEnv, baseSources)
    assert.equal(headNoticeHtml, baseNoticeHtml, `OFF (${label}): VoiceCallStage notice markup matches exact e3b918cf base`)
    assert.ok(headNoticeHtml.includes('role="alert"'), `OFF (${label}): keeps role="alert"`)
    assert.equal(headNoticeHtml.includes('data-studio-voice-notice-tone'), false, `OFF (${label}): emits no neutral tone attribute`)
    assert.equal(headTrace.eagerSpeaks, 3, `OFF (${label}): keeps eager 3-sentence dispatch`)
    assert.equal(headTrace.activeAt6Min, true, `OFF (${label}): no 5-min auto-end`)
    assert.equal(headTrace.latchedAt31s, true, `OFF (${label}): keeps 60s latch`)
    assert.equal(headTrace.discChip, 'Your turn', `OFF (${label}): keeps original chip`)
    assert.equal(headTrace.initKeys.includes('recordingSecondsLeft'), false, `OFF (${label}): no extra snapshot keys`)
    assert.equal(headTrace.initKeys.includes('disconnected'), false, `OFF (${label}): no disconnected snapshot key`)
  }

  // 3) Server routes OFF parity (both transports, with STUDIO_MAI_VOICE_21_ENABLED=true)
  for (const adapterFlag of ['false', 'true']) {
    const offServerEnv = {
      ...UAT_FLAGS,
      STUDIO_VOICE_PROVIDER_ADAPTER_V1_ENABLED: adapterFlag,
      MODEL_ROUTER_URL: 'https://router.synthetic.test/v1/',
      MODEL_ROUTER_STUDIO_KEY: 'sk-synthetic-test-key',
    }
    const runServer = async over => {
      const mod = makeHost({ env: offServerEnv, over }).load(SERVER_ROUTER)
      const calls = []
      const ac = new AbortController()
      ac.abort() // When OFF, base does NOT short-circuit on request.signal.aborted
      const req = new Request('http://studio.test/api/studio/voice/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Hi.', voice: 'ava' }),
        signal: ac.signal,
      })
      const res = await mod.handleSpeak(req, {
        env: offServerEnv,
        fetch: async (url, init) => {
          calls.push({ url, body: init.body, signalAborted: init.signal.aborted })
          return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'Content-Type': 'audio/mpeg', 'x-generation-id': 'g1' } })
        },
        userId: async () => 'u1',
        traceId: () => 'trc_123456789012',
        approveUser: async () => null,
        log: () => {},
        timeoutMs: 200,
      })
      return { status: res.status, calls, bytes: [...new Uint8Array(await res.arrayBuffer())] }
    }
    assert.deepEqual(
      await runServer({}),
      await runServer(baseSources),
      `OFF server parity (adapter=${adapterFlag}) matches e3b918cf`,
    )
  }

  // 4) Strip helper byte-identity & idempotency check (when present in Commit 2)
  const stripPath = path.join(root, 'scripts/studio-086-call-lifetime-strip.mjs')
  if (fs.existsSync(stripPath)) {
    const { stripCallLifetime086 } = await import(pathToFileURL(stripPath).href)
    let currentSrc = fs.readFileSync(path.join(root, SERVER_ROUTER), 'utf8')
    const strip048Path = path.join(root, 'scripts/studio-048-cost-owner-strip.mjs')
    if (fs.existsSync(strip048Path)) {
      const { stripCostOwner048 } = await import(pathToFileURL(strip048Path).href)
      currentSrc = stripCostOwner048(SERVER_ROUTER, currentSrc)
    }
    const stripped = stripCallLifetime086(SERVER_ROUTER, currentSrc)
    assert.equal(stripped, baseSources[SERVER_ROUTER], `stripCallLifetime086 restores exact e3b918cf ${SERVER_ROUTER}`)
    assert.equal(stripCallLifetime086(SERVER_ROUTER, stripped), stripped, `stripCallLifetime086 is idempotent on base ${SERVER_ROUTER}`)
  }
})

releaseNetworkGuard()

if (failures.length > 0) {
  console.error(`\nPiece 086 test suite FAILED: ${passed} passed, ${failures.length} failed`)
  process.exit(1)
}
console.log(`\nPiece 086 test suite PASS: ${passed}/${passed} checks passed`)
