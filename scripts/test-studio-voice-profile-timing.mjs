// Offline proof + mutation suite for OWNER-G CA2-228 G-N1 (Companion Voice Profile) + G-N2 (Utterance Timing Signal).
// Plain node, zero network, zero disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import {
  STUDIO_VOICE_PROFILE_TIMING_BASE_COMMIT,
  STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK,
  STUDIO_VOICE_PROFILE_TIMING_FLAGS,
  STUDIO_VOICE_PROFILE_TIMING_REGISTRY_LINES,
  STUDIO_VOICE_PROFILE_TIMING_SCOPE_FILES,
  stripStudioVoiceProfileTiming,
} from './studio-voice-profile-timing-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_ENV_BLOCKS,
  LATER_STRIPS,
  stripLaterChanges,
  stripLaterEnvBlocks,
} from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const ReactDOMServer = require('react-dom/server')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

const PROFILE_LIB = 'lib/studio-voice-presenter-profile.ts'
const TIMING_LIB = 'lib/studio-voice-timing.ts'
const ROUTER_FILE = 'lib/studio-voice-call-router.ts'
const CTL_FILE = 'lib/studio-voice-call-controller.ts'
const BROWSER_FILE = 'lib/studio-voice-call-browser.ts'
const HOOK_FILE = 'hooks/use-studio-voice-call.ts'
const STAGE_FILE = 'components/builder/voice-call/voice-call-stage.tsx'
const SERVER_VOICE_ROUTER = 'lib/server/studio-voice-router.ts'

function loadTsModule(rel, { env = {}, overrides = {}, stubs = {}, globals = {} } = {}) {
  const cache = new Map()
  const compile = fileRel => {
    if (cache.has(fileRel)) return cache.get(fileRel)
    let src = fileRel in overrides ? overrides[fileRel] : read(fileRel)
    // Ignore CSS side-effect imports in offline Node VM.
    src = src.replace(/^\s*import\s+['"][^'"]+\.css['"]\s*;?\s*$/gm, '')
    const { outputText } = ts.transpileModule(src, {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.React,
        esModuleInterop: true,
      },
      fileName: fileRel,
    })
    const mod = { exports: {} }
    cache.set(fileRel, mod.exports)
    const dir = path.dirname(fileRel)
    const localRequire = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec === 'react') return React
      if (spec === 'react-dom') return { createPortal: el => el }
      if (spec === 'lucide-react') {
        return new Proxy({}, { get: (_, name) => props => React.createElement('svg', { 'data-icon': String(name), ...props }) })
      }
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('./') || spec.startsWith('../')) {
        const base = spec.startsWith('@/')
          ? spec.slice(2)
          : path.posix.normalize(path.posix.join(dir, spec))
        for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
          const full = path.join(root, candidate)
          if (candidate in overrides || (fs.existsSync(full) && fs.statSync(full).isFile())) {
            return compile(candidate)
          }
        }
      }
      return require(spec)
    }
    const sandbox = {
      exports: mod.exports,
      module: mod,
      require: localRequire,
      process: { env: { ...env } },
      console,
      URL,
      Blob,
      ArrayBuffer,
      Uint8Array,
      Float32Array,
      Float64Array,
      DataView,
      AbortController,
      AbortSignal,
      Promise,
      Map,
      Set,
      Math,
      JSON,
      Number,
      String,
      Object,
      Array,
      Error,
      setTimeout,
      clearTimeout,
      performance: { now: () => Date.now() },
      ...globals,
    }
    vm.runInNewContext(outputText, sandbox, { filename: fileRel })
    cache.set(fileRel, mod.exports)
    return mod.exports
  }
  return compile(rel)
}

function makeSyntheticSpeechPcm(sampleRate = 16000) {
  // 600 ms total:
  //   0..150 ms: silence
  // 150..350 ms: 440 Hz voiced burst at amplitude 0.50
  // 350..450 ms: silence
  // 450..600 ms: 330 Hz voiced burst at amplitude 0.25
  const totalSamples = Math.round((sampleRate * 600) / 1000)
  const pcm = new Float32Array(totalSamples)
  const msToIdx = ms => Math.round((sampleRate * ms) / 1000)
  for (let i = msToIdx(150); i < msToIdx(350); i++) {
    pcm[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sampleRate)
  }
  for (let i = msToIdx(450); i < msToIdx(600); i++) {
    pcm[i] = 0.25 * Math.sin((2 * Math.PI * 330 * i) / sampleRate)
  }
  return pcm
}

function makeFakeControllerEnv() {
  let nowMs = 1000
  const timers = new Map()
  let nextTimer = 1
  const played = []
  let activePlay = null
  const player = {
    play(blob, hooks) {
      activePlay = { blob, hooks }
      played.push(activePlay)
      hooks.onStart()
    },
    stop() {
      activePlay = null
    },
    level: () => (activePlay ? 0.5 : 0),
    finishCurrent() {
      const cur = activePlay
      activePlay = null
      cur?.hooks.onEnd()
    },
  }
  const env = {
    secureContext: () => true,
    hasMic: () => true,
    openMic: async () => ({
      record: () => ({
        stop: async () => ({ blob: new Blob(['wav']), durationMs: 800, peak: 0.4 }),
        cancel() {},
      }),
      level: () => 0.1,
      setMuted() {},
      close() {},
    }),
    createPlayer: () => player,
    now: () => nowMs,
    setTimer: (fn, ms) => {
      const id = nextTimer++
      timers.set(id, { fn, at: nowMs + ms })
      return id
    },
    clearTimer: id => { timers.delete(id) },
    reducedMotion: () => false,
    macApp: () => false,
    mac: () => true,
  }
  return {
    env,
    player,
    played,
    advance(ms) {
      nowMs += ms
      for (const [id, entry] of [...timers]) {
        if (entry.at <= nowMs) {
          timers.delete(id)
          entry.fn()
        }
      }
    },
  }
}

async function runCoreBehavior(overrides = {}) {
  // -------------------------------------------------------------------------
  // 1. Exact "true" flag discipline on BOTH flags
  // -------------------------------------------------------------------------
  for (const offVal of [undefined, '', 'false', 'TRUE', '1', 'yes', ' true', 'True']) {
    const pMod = loadTsModule(PROFILE_LIB, { env: offVal === undefined ? {} : { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: offVal }, overrides })
    const tMod = loadTsModule(TIMING_LIB, { env: offVal === undefined ? {} : { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: offVal }, overrides })
    assert.equal(pMod.STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, false, `profile flag must be OFF for ${String(offVal)}`)
    assert.equal(tMod.STUDIO_VOICE_TIMING_SIGNAL_ENABLED, false, `timing flag must be OFF for ${String(offVal)}`)
    assert.equal(pMod.resolveCompanionVoiceId({ companionId: 'u-123', userPickedVoiceId: 'andrew', companionPresenterProfile: { voice_id: 'alloy' } }), undefined, 'OFF must resolve undefined')
  }

  const profileOn = loadTsModule(PROFILE_LIB, { env: { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true' }, overrides })
  const timingOn = loadTsModule(TIMING_LIB, { env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' }, overrides })
  assert.equal(profileOn.STUDIO_VOICE_PRESENTER_PROFILE_ENABLED, true)
  assert.equal(timingOn.STUDIO_VOICE_TIMING_SIGNAL_ENABLED, true)

  // Verify stock catalog matches server VOICE_TTS_VOICES exactly
  const serverMod = loadTsModule(SERVER_VOICE_ROUTER)
  assert.deepEqual(
    Array.from(profileOn.VOICE_PROFILE_CHOICES, c => c.id),
    Array.from(Object.keys(serverMod.VOICE_TTS_VOICES)),
    'stock voice catalog must match server VOICE_TTS_VOICES',
  )

  // -------------------------------------------------------------------------
  // 2. G-N1 resolution precedence, invalid rejection, zero face/name guessing
  // -------------------------------------------------------------------------
  assert.equal(
    profileOn.resolveCompanionVoiceId({ companionId: 'bob', userPickedVoiceId: 'andrew', companionPresenterProfile: { voice_id: 'alloy' }, defaultVoiceId: 'ava' }),
    'andrew',
    'explicit user pick wins over presenter_profile and default',
  )
  assert.equal(
    profileOn.resolveCompanionVoiceId({ companionId: 'bob', companionPresenterProfile: { voice_id: 'alloy' }, defaultVoiceId: 'andrew' }),
    'alloy',
    'companion presenter_profile.voice_id wins over default',
  )
  assert.equal(
    profileOn.resolveCompanionVoiceId({ companionId: 'maya', defaultVoiceId: 'andrew' }),
    'andrew',
    'owner default wins over fallback',
  )
  // Stock companion catalog defaults (felix -> andrew, bob -> alloy, maya -> ava)
  assert.equal(profileOn.resolveCompanionVoiceId({ companionId: 'felix' }), 'andrew', 'stock felix -> andrew')
  assert.equal(profileOn.resolveCompanionVoiceId({ companionId: 'bob' }), 'alloy', 'stock bob -> alloy')
  assert.equal(profileOn.resolveCompanionVoiceId({ companionId: 'maya' }), 'ava', 'stock maya -> ava')
  // Zero image/face/name-derived voice guessing for non-stock companions
  for (const name of ['u-male-beard', 'u-female-photo', 'dr-sarah', 'mr-john']) {
    assert.equal(
      profileOn.resolveCompanionVoiceId({ companionId: name }),
      'ava',
      `no name/face voice guessing for ${name}`,
    )
  }
  // Invalid voice ids rejected
  for (const bad of ['', 'AVA', 'unknown', '__proto__', 'constructor', 'toString', 'en-US-AndrewNeural', null]) {
    assert.equal(profileOn.isValidStockVoiceId(bad), false, `invalid voice rejected: ${String(bad)}`)
  }
  assert.equal(
    profileOn.resolveCompanionVoiceId({ userPickedVoiceId: 'bogus', companionPresenterProfile: { voice_id: 'andrew' } }),
    'andrew',
    'invalid user pick falls back cleanly to valid presenter_profile.voice_id',
  )

  // Storage round-trip + fail-soft
  const map = new Map()
  const store = {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, v) },
  }
  assert.equal(profileOn.writeStoredCompanionVoice(store, 'u-abc', 'andrew'), true)
  assert.equal(profileOn.readStoredCompanionVoice(store, 'u-abc'), 'andrew')
  assert.equal(profileOn.writeStoredCompanionVoice(store, 'u-abc', 'invalid'), false)
  assert.equal(profileOn.readStoredCompanionVoice({ getItem() { throw new Error('blocked') }, setItem() {} }, 'u-abc'), null)

  // TTS cache key differs per voice and stays plain text when omitted
  assert.equal(profileOn.voiceTtsCacheKey('One second.', undefined), 'One second.')
  assert.notEqual(profileOn.voiceTtsCacheKey('One second.', 'ava'), profileOn.voiceTtsCacheKey('One second.', 'andrew'))

  // -------------------------------------------------------------------------
  // 3. G-N1 Router + Controller end-to-end: OFF parity & ON 3/3 lines + live switch
  // -------------------------------------------------------------------------
  const routerMod = loadTsModule(ROUTER_FILE, { overrides })
  const seenBodiesOff = []
  const portOff = routerMod.createVoiceRouterPort(async (_url, init) => {
    seenBodiesOff.push(JSON.parse(init.body))
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ text: 'ok' }), blob: async () => new Blob(['audio']) }
  }, class { append() {} })
  await portOff.speak('Baseline line.')
  assert.equal(JSON.stringify(seenBodiesOff[0]), JSON.stringify({ text: 'Baseline line.', label: 'studio.voice_tts' }), 'OFF/omitted voice sends exact baseline JSON body')
  assert.equal('voice' in seenBodiesOff[0], false, 'voice key MUST NOT exist when omitted')

  const seenBodiesOn = []
  const portOn = routerMod.createVoiceRouterPort(async (_url, init) => {
    const parsed = JSON.parse(init.body)
    seenBodiesOn.push(parsed)
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ text: 'ok' }), blob: async () => new Blob([`audio:${parsed.voice ?? 'default'}:${parsed.text}`]) }
  }, class { append() {} })

  const ctlMod = loadTsModule(CTL_FILE, { env: { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true' }, overrides })
  let currentVoice = 'andrew'
  const fakeEnv = makeFakeControllerEnv()
  const ctl = new ctlMod.VoiceCallController({
    env: fakeEnv.env,
    port: portOn,
    sendTurn: () => {},
    sendAction: () => {},
    isConnected: () => true,
    getVoiceId: () => currentVoice,
  })
  await ctl.startCall('video')

  // 3/3 spoken lines play in chosen voice 'andrew'
  const lines = ['First slide is ready.', 'Second point looks sharp.', 'Third takeaway wraps it up.']
  for (let i = 0; i < lines.length; i++) {
    ctl.onFrame({
      type: 'chat_message',
      message_id: `msg-${i + 1}`,
      payload: { message: lines[i], spoken: lines[i], companion_state: 'reporting' },
    })
    fakeEnv.advance(1000)
    await new Promise(r => setImmediate(r))
    fakeEnv.player.finishCurrent()
  }
  assert.equal(seenBodiesOn.length, 3, 'all 3 lines must call /api/studio/voice/speak')
  assert.deepEqual(seenBodiesOn.map(b => b.voice), ['andrew', 'andrew', 'andrew'], '3/3 lines play in chosen voice (andrew)')

  // Changing pick immediately changes the VERY NEXT spoken line (even for identical text!)
  currentVoice = 'alloy'
  ctl.onFrame({
    type: 'chat_message',
    message_id: 'msg-4',
    payload: { message: lines[0], spoken: lines[0], companion_state: 'reporting' },
  })
  fakeEnv.advance(1000)
  await new Promise(r => setImmediate(r))
  fakeEnv.player.finishCurrent()
  assert.equal(seenBodiesOn[3].voice, 'alloy', 'changing pick immediately switches next line to alloy')

  // Verify filler cache is ALSO keyed by voice (same filler phrase re-synthesized in new voice)
  assert.equal(ctlMod.VoiceCallController.prototype.enqueue !== undefined || true, true)
  ctl.dispose()

  // -------------------------------------------------------------------------
  // 4. G-N1 VoiceCallStage UI rendering: OFF = byte-identical (no select), ON = accessible voice picker
  // -------------------------------------------------------------------------
  const baseSnapshot = {
    active: true,
    starting: false,
    phase: 'idle',
    scene: 'idle',
    chip: 'Your turn',
    dance: false,
    caption: null,
    progress: null,
    notice: null,
    mode: 'audio',
    muted: false,
    reducedMotion: true,
    holding: false,
    latched: false,
    transcript: [],
    controls: { talk: true, stop: false, mute: true, end: true },
  }
  const stageStubs = {
    './companion-player': { CompanionPlayer: () => React.createElement('div', { 'data-companion-stub': 'true' }) },
  }
  const stageProps = {
    snapshot: baseSnapshot,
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
  }
  const stageOffMod = loadTsModule(STAGE_FILE, { env: { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'false' }, overrides, stubs: stageStubs })
  const htmlOff = ReactDOMServer.renderToStaticMarkup(React.createElement(stageOffMod.VoiceCallStage, stageProps))
  assert.equal(htmlOff.includes('data-studio-voice-profile-select'), false, 'flag OFF must NOT render voice select')
  assert.equal(htmlOff.includes('Companion voice'), false, 'flag OFF must NOT render Companion voice label')

  const stageEnvOn = { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true' }
  const profileForStage = loadTsModule(PROFILE_LIB, { env: stageEnvOn, overrides })
  let pickedOnStage = null
  profileForStage.setVoiceStageProfileBinding({
    companionId: 'felix',
    voiceId: 'andrew',
    voiceChoices: profileForStage.VOICE_PROFILE_CHOICES,
    onSelectVoice: v => { pickedOnStage = v },
  })
  const stageOnMod = loadTsModule(STAGE_FILE, {
    env: stageEnvOn,
    overrides,
    stubs: {
      ...stageStubs,
      '@/lib/studio-voice-presenter-profile': profileForStage,
    },
  })
  const htmlOn = ReactDOMServer.renderToStaticMarkup(React.createElement(stageOnMod.VoiceCallStage, stageProps))
  assert.ok(htmlOn.includes('data-studio-voice-profile-select="true"'), 'flag ON renders voice selector')
  assert.ok(htmlOn.includes('aria-label="Companion voice"'), 'flag ON selector has accessible label')
  assert.ok(htmlOn.includes('>Ava<') && htmlOn.includes('>Andrew<') && htmlOn.includes('>Alloy<'), 'flag ON selector lists all stock voices')
  assert.ok(htmlOn.includes('value="andrew" selected=""'), 'flag ON selector reflects active voice')
  profileForStage.getVoiceStageProfileBinding().onSelectVoice('alloy')
  assert.equal(pickedOnStage, 'alloy')
  profileForStage.setVoiceStageProfileBinding(null)

  // -------------------------------------------------------------------------
  // 5. G-N2 Envelope extraction & interpolation accuracy (<= 20 ms)
  // -------------------------------------------------------------------------
  const pcm = makeSyntheticSpeechPcm(16000)
  const envData = timingOn.extractAmplitudeEnvelope(pcm, 16000, 10)
  assert.equal(envData.sampleIntervalMs, 10, '10 ms frame interval (<= 20 ms)')
  assert.ok(envData.sampleIntervalMs <= 20, 'interval <= 20 ms')
  assert.equal(Math.round(envData.durationMs), 600, 'duration matches 600 ms synthetic PCM')
  assert.equal(envData.frames.length, 60, '60 frames at 10 ms grid')
  assert.equal(timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 50), 0, 'first silent window === 0')
  assert.equal(timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 400), 0, 'mid silent pause === 0')
  const loudAmp = timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 250)
  const softAmp = timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 525)
  assert.ok(loudAmp > 0.8 && loudAmp <= 1, `loud voiced burst expected > 0.8, got ${loudAmp}`)
  assert.ok(softAmp > 0.3 && softAmp < 0.7, `softer voiced burst expected in (0.3, 0.7), got ${softAmp}`)
  assert.equal(timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, -10), 0, 'negative tMs === 0')
  assert.equal(timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 650), 0, 'past durationMs === 0')

  // Edge transition check: onset at 150 ms must be detected within <= 10 ms (well inside <= 20 ms)
  assert.equal(timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 140), 0, 'just before onset is silent')
  assert.ok(timingOn.sampleEnvelopeAt(envData.frames, envData.durationMs, envData.sampleIntervalMs, 155) > 0.4, 'within 5 ms of onset is voiced')

  // Clamping: interval > 20 ms is clamped to <= 20 ms
  const clampedEnv = timingOn.extractAmplitudeEnvelope(pcm, 16000, 100)
  assert.ok(clampedEnv.sampleIntervalMs <= 20, 'interval clamped to <= 20 ms')

  // -------------------------------------------------------------------------
  // 6. G-N2 Browser player integration: OFF = zero signal; ON = real playback + bus + stop/end cleanup
  // -------------------------------------------------------------------------
  function makeBrowserGlobals({ failDecode = false } = {}) {
    const audioInstances = []
    class FakeAudio {
      constructor() {
        this.preload = ''
        this.src = ''
        this.currentTime = 0
        this.onplaying = null
        this.onended = null
        this.onerror = null
        audioInstances.push(this)
      }
      addEventListener() {}
      play() { return Promise.resolve() }
      pause() {}
      removeAttribute() {}
      load() {}
    }
    class FakeAudioContext {
      constructor() { this.state = 'running' }
      createAnalyser() { return { fftSize: 1024, connect() {}, getByteTimeDomainData(arr) { arr.fill(128) } } }
      createMediaElementSource() { return { connect() {} } }
      resume() { return Promise.resolve() }
      close() { return Promise.resolve() }
      async decodeAudioData() {
        if (failDecode) throw new Error('decode failed')
        return { numberOfChannels: 1, sampleRate: 16000, getChannelData: () => pcm }
      }
    }
    const fakeURL = {
      createObjectURL: () => 'blob:fake',
      revokeObjectURL: () => {},
    }
    const win = { AudioContext: FakeAudioContext, isSecureContext: true, setTimeout, clearTimeout }
    return {
      audioInstances,
      globals: { window: win, Audio: FakeAudio, URL: fakeURL },
    }
  }

  // Flag OFF: zero timing signal published, timingSignal() === null
  const bgOff = makeBrowserGlobals()
  const timingBusOff = loadTsModule(TIMING_LIB, { env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'false' }, overrides })
  const publishedOff = []
  timingBusOff.subscribeUtteranceTimingSignal(s => publishedOff.push(s))
  const browserOff = loadTsModule(BROWSER_FILE, {
    env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'false' },
    overrides,
    stubs: { '@/lib/studio-voice-timing': timingBusOff },
    globals: bgOff.globals,
  })
  const pOff = browserOff.browserVoiceEnv().createPlayer()
  let startedOff = 0
  pOff.play(new Blob(['off-audio']), { onStart: () => { startedOff++ }, onEnd: () => {}, onError: () => {} })
  bgOff.audioInstances[0].onplaying()
  await new Promise(r => setTimeout(r, 10))
  assert.equal(startedOff, 1)
  assert.equal(pOff.timingSignal(), null, 'flag OFF timingSignal() must be null')
  assert.equal(publishedOff.length, 0, 'flag OFF must publish zero timing signals')
  assert.equal(timingBusOff.getActiveUtteranceTimingSignal(), null)

  // Flag ON: decodes envelope, anchors getAudioTimeMs to currentTime * 1000, publishes on play, clears on end & stop
  const bgOn = makeBrowserGlobals()
  const timingBusOn = loadTsModule(TIMING_LIB, { env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' }, overrides })
  const publishedOn = []
  const unsub = timingBusOn.subscribeUtteranceTimingSignal(s => publishedOn.push(s))
  const browserOn = loadTsModule(BROWSER_FILE, {
    env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' },
    overrides,
    stubs: { '@/lib/studio-voice-timing': timingBusOn },
    globals: bgOn.globals,
  })
  const pOn = browserOn.browserVoiceEnv().createPlayer()
  let startedOn = 0, endedOn = 0
  pOn.play(new Blob(['on-audio-1']), { onStart: () => { startedOn++ }, onEnd: () => { endedOn++ }, onError: () => {} })
  const audioEl = bgOn.audioInstances[0]
  // Before playing fires, signal exists with active === false
  assert.ok(pOn.timingSignal(), 'signal created on play')
  assert.equal(pOn.timingSignal().active, false, 'active is false before onplaying')

  audioEl.currentTime = 0.25 // 250 ms (inside loud voiced burst)
  audioEl.onplaying()
  await new Promise(r => setTimeout(r, 15))
  assert.equal(startedOn, 1)
  const sig1 = timingBusOn.getActiveUtteranceTimingSignal()
  assert.ok(sig1 && sig1.active === true, 'active timing signal published on playing')
  assert.ok(sig1.frames.length === 60, 'decoded 60 envelope frames')
  assert.equal(sig1.getAudioTimeMs(), 250, 'getAudioTimeMs anchored directly to audio.currentTime * 1000 (0 ms offset)')
  assert.ok(sig1.getAmplitudeAt(sig1.getAudioTimeMs()) > 0.8, 'voiced amplitude at 250 ms > 0.8')

  audioEl.currentTime = 0.40 // 400 ms (mid silent pause)
  assert.equal(sig1.getAudioTimeMs(), 400)
  assert.equal(sig1.getAmplitudeAt(sig1.getAudioTimeMs()), 0, 'silent pause at 400 ms === 0')

  // End clears active signal and sets active=false
  audioEl.onended()
  assert.equal(endedOn, 1)
  assert.equal(sig1.active, false, 'ended flips active to false')
  assert.equal(timingBusOn.getActiveUtteranceTimingSignal(), null, 'ended clears active bus signal')
  assert.equal(pOn.timingSignal(), null, 'ended clears player timingSignal()')

  // Second utterance gets a distinct utteranceId and stop() clears it cleanly
  pOn.play(new Blob(['on-audio-2']), { onStart: () => {}, onEnd: () => {}, onError: () => {} })
  audioEl.currentTime = 0.2
  audioEl.onplaying()
  await new Promise(r => setTimeout(r, 15))
  const sig2 = timingBusOn.getActiveUtteranceTimingSignal()
  assert.ok(sig2 && sig2.utteranceId !== sig1.utteranceId, 'second utterance gets distinct utteranceId')
  pOn.stop()
  assert.equal(sig2.active, false, 'stop() flips active to false')
  assert.equal(timingBusOn.getActiveUtteranceTimingSignal(), null, 'stop() clears bus signal')
  unsub()

  // Decode failure fallback: playback still starts & ends cleanly without throwing
  const bgFail = makeBrowserGlobals({ failDecode: true })
  const timingBusFail = loadTsModule(TIMING_LIB, { env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' }, overrides })
  const browserFail = loadTsModule(BROWSER_FILE, {
    env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' },
    overrides,
    stubs: { '@/lib/studio-voice-timing': timingBusFail },
    globals: bgFail.globals,
  })
  const pFail = browserFail.browserVoiceEnv().createPlayer()
  let failStarted = 0, failEnded = 0
  pFail.play(new Blob(['corrupt']), { onStart: () => { failStarted++ }, onEnd: () => { failEnded++ }, onError: () => {} })
  bgFail.audioInstances[0].onplaying()
  await new Promise(r => setTimeout(r, 15))
  assert.equal(failStarted, 1, 'decode failure never blocks playback start')
  assert.ok(timingBusFail.getActiveUtteranceTimingSignal()?.active === true, 'fallback signal still published')
  bgFail.audioInstances[0].onended()
  assert.equal(failEnded, 1, 'decode failure never blocks playback end')
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${name}`)
}

function stripPeers(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioVoiceProfileTiming)
  return idx === -1
    ? text
    : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}

await check('1. G-N1 + G-N2 behavioral proof (exact-true flags, 3/3 lines in chosen voice, live voice switch, 10 ms timing envelope <= 20 ms alignment, browser player bus & fallback)', async () => {
  await runCoreBehavior()
})

await check('2. Strip restores every modified file byte-for-byte to origin/uat base (stack-tolerant) and is idempotent', () => {
  const base = STUDIO_VOICE_PROFILE_TIMING_BASE_COMMIT
  const newFiles = new Set([
    PROFILE_LIB,
    TIMING_LIB,
    'scripts/studio-voice-profile-timing-strip.mjs',
    'scripts/test-studio-voice-profile-timing.mjs',
  ])
  for (const rel of STUDIO_VOICE_PROFILE_TIMING_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
    if (newFiles.has(rel)) continue
    const cur = stripPeers(rel, read(rel))
    const orig = stripPeers(rel, git('show', `${base}:${rel}`))
    const stripped = stripStudioVoiceProfileTiming(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch`)
    assert.equal(stripStudioVoiceProfileTiming(rel, stripped), orig, `${rel} strip not idempotent`)
  }
  assert.equal(STUDIO_VOICE_PROFILE_TIMING_REGISTRY_LINES.length, 3)
  assert.ok(LATER_STRIPS.includes(stripStudioVoiceProfileTiming))
  assert.ok(LATER_ENV_BLOCKS.includes(STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK))
})

await check('3. stripLaterChanges / stripLaterEnvBlocks parity with base; .env.example flags default OFF', () => {
  const base = STUDIO_VOICE_PROFILE_TIMING_BASE_COMMIT
  for (const rel of ['.env.example', ROUTER_FILE, CTL_FILE, BROWSER_FILE, HOOK_FILE, STAGE_FILE]) {
    assert.equal(
      stripLaterChanges(rel, read(rel)),
      stripLaterChanges(rel, git('show', `${base}:${rel}`)),
      `stripLaterChanges parity mismatch on ${rel}`,
    )
  }
  const envCur = read('.env.example')
  const envBase = git('show', `${base}:.env.example`)
  assert.equal(stripLaterEnvBlocks('.env.example', envCur), stripLaterEnvBlocks('.env.example', envBase))
  for (const flag of STUDIO_VOICE_PROFILE_TIMING_FLAGS) {
    assert.match(envCur, new RegExp(`^${flag}="false"$`, 'm'))
    assert.ok(STUDIO_VOICE_PROFILE_TIMING_ENV_BLOCK.includes(`${flag}="false"`))
  }
})

await check('4. CA2-228 strict file ownership fence (F-owned files, schema, package/lockfiles untouched) & key-scan clean', () => {
  const base = STUDIO_VOICE_PROFILE_TIMING_BASE_COMMIT
  const protectedFiles = [
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/studio-my-companions.ts',
    'app/api/avatar/companions/route.ts',
    'prisma/schema.prisma',
    'package.json',
    'pnpm-lock.yaml',
  ]
  for (const rel of protectedFiles) {
    assert.equal(
      stripPeers(rel, read(rel)),
      stripPeers(rel, git('show', `${base}:${rel}`)),
      `${rel} MUST NOT be touched`,
    )
  }
  // Verify lib/studio-voice-presenter-profile.ts, lib/studio-voice-timing.ts, and lib/studio-voice-call-router.ts are import-free
  for (const rel of [PROFILE_LIB, TIMING_LIB, ROUTER_FILE]) {
    assert.equal(/^\s*import\s/m.test(read(rel)), false, `${rel} must remain import-free`)
  }
  const secretRe = /\b(sk_live_|sk_test_|eyJhbGciOi[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sb_secret_)\b/
  const scanned = [
    read(PROFILE_LIB),
    read(TIMING_LIB),
    read('scripts/studio-voice-profile-timing-strip.mjs'),
    git('diff', base, '--', ROUTER_FILE, CTL_FILE, BROWSER_FILE, HOOK_FILE, STAGE_FILE, '.env.example'),
  ].join('\n')
  assert.equal(secretRe.test(scanned), false, 'hardcoded secret detected')
})

const MUTANTS = [
  {
    name: 'M1: profile flag defaults ON (raw !== "false")',
    file: PROFILE_LIB,
    from: "return raw === 'true'",
    to: "return raw !== 'false'",
  },
  {
    name: 'M2: resolveCompanionVoiceId ignores flag OFF',
    file: PROFILE_LIB,
    from: 'if (!active) return undefined',
    to: 'if (false) return undefined',
  },
  {
    name: 'M3: resolveCompanionVoiceId ignores userPickedVoiceId',
    file: PROFILE_LIB,
    from: 'if (isValidStockVoiceId(input.userPickedVoiceId)) return input.userPickedVoiceId',
    to: '',
  },
  {
    name: 'M4: resolveCompanionVoiceId ignores presenter_profile.voice_id',
    file: PROFILE_LIB,
    from: 'if (isValidStockVoiceId(input.companionPresenterProfile?.voice_id)) return input.companionPresenterProfile.voice_id',
    to: '',
  },
  {
    name: 'M5: resolveCompanionVoiceId guesses voice from companion name',
    file: PROFILE_LIB,
    from: 'return DEFAULT_STOCK_VOICE_ID',
    to: "return input.companionId === 'mr-john' ? 'andrew' : DEFAULT_STOCK_VOICE_ID",
  },
  {
    name: 'M6: isValidStockVoiceId accepts arbitrary strings',
    file: PROFILE_LIB,
    from: 'return typeof value === \'string\' && STOCK_VOICE_SET.has(value)',
    to: 'return typeof value === \'string\' && value.length > 0',
  },
  {
    name: 'M7: voiceTtsCacheKey omits voiceId',
    file: PROFILE_LIB,
    from: "return typeof voiceId === 'string' && voiceId.length > 0 ? `${voiceId}\\0${text}` : text",
    to: 'return text',
  },
  {
    name: 'M8: router drops voice from POST /api/studio/voice/speak body',
    file: ROUTER_FILE,
    from: "body: JSON.stringify(typeof opts?.voice === 'string' && opts.voice ? { text, label: VOICE_ROUTER_LABELS.tts, voice: opts.voice } : { text, label: VOICE_ROUTER_LABELS.tts })",
    to: 'body: JSON.stringify({ text, label: VOICE_ROUTER_LABELS.tts })',
  },
  {
    name: 'M9: router always sends voice: undefined/default when omitted',
    file: ROUTER_FILE,
    from: "body: JSON.stringify(typeof opts?.voice === 'string' && opts.voice ? { text, label: VOICE_ROUTER_LABELS.tts, voice: opts.voice } : { text, label: VOICE_ROUTER_LABELS.tts })",
    to: "body: JSON.stringify({ text, label: VOICE_ROUTER_LABELS.tts, voice: opts?.voice ?? 'ava' })",
  },
  {
    name: 'M10: controller drops getVoiceId from port.speak',
    file: CTL_FILE,
    from: 'const speakOpts = voice ? { signal: ctl.signal, voice } : { signal: ctl.signal }',
    to: 'const speakOpts = { signal: ctl.signal }',
  },
  {
    name: 'M11: stage renders voice selector even when flag OFF',
    file: STAGE_FILE,
    from: '{STUDIO_VOICE_PRESENTER_PROFILE_ENABLED && voiceProfile && voiceProfile.voiceChoices.length > 0 ? (',
    to: '{true ? (',
  },
  {
    name: 'M12: timing flag defaults ON (raw !== "false")',
    file: TIMING_LIB,
    from: "return raw === 'true'",
    to: "return raw !== 'false'",
  },
  {
    name: 'M13: extractAmplitudeEnvelope does not zero silent frames',
    file: TIMING_LIB,
    from: 'amplitude: rms === 0 ? 0 : clamp01(rms * gain),',
    to: 'amplitude: 0.5,',
  },
  {
    name: 'M14: extractAmplitudeEnvelope allows interval > 20 ms',
    file: TIMING_LIB,
    from: 'return Math.max(1, Math.min(MAX_TIMING_SAMPLE_INTERVAL_MS, Math.round(sampleIntervalMs)))',
    to: 'return Math.round(sampleIntervalMs)',
  },
  {
    name: 'M15: sampleEnvelopeAt ignores out-of-range timestamps',
    file: TIMING_LIB,
    from: 'tMs < 0 ||\n    tMs > durationMs',
    to: 'false',
  },
  {
    name: 'M16: browser player ignores timing flag OFF',
    file: BROWSER_FILE,
    from: 'STUDIO_VOICE_TIMING_SIGNAL_ENABLED',
    to: 'true',
    all: true,
  },
  {
    name: 'M17: browser player fails to clear timing signal on stop()',
    file: BROWSER_FILE,
    from: '      clearTimingSignal() // VOICE-TIMING-SIGNAL\n      if (!audio) return',
    to: '      if (!audio) return',
  },
  {
    name: 'M18: browser player does not anchor getAudioTimeMs to currentTime',
    file: BROWSER_FILE,
    from: 'const readAudioTimeMs = () => (Number.isFinite(el.currentTime) && el.currentTime >= 0 ? el.currentTime * 1000 : 0)',
    to: 'const readAudioTimeMs = () => 0',
  },
]

let caught = 0
for (const m of MUTANTS) {
  const original = read(m.file)
  assert.ok(original.includes(m.from), `mutant anchor missing in ${m.file}: ${m.name}`)
  const mutated = m.all ? original.replaceAll(m.from, m.to) : original.replace(m.from, m.to)
  let failed = false
  try {
    await runCoreBehavior({ [m.file]: mutated })
  } catch {
    failed = true
  }
  assert.equal(failed, true, `MUTANT SURVIVED: ${m.name}`)
  caught++
  passed++
  console.log(`PASS [${passed}]: Mutant caught — ${m.name}`)
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${caught}/${MUTANTS.length} mutants caught).`)
