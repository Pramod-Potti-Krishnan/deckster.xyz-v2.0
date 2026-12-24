// W6 P4-20 voice call: the browser's side of the controller's environment (lib/studio-voice-call-controller.ts): the microphone, the recorder, the speaker, the clock. Loaded only with the flag on, and only
// when a call starts does anything here touch the microphone: openMic is called by the call button and nothing else. No provider is contacted from here; speech in and out is the same-origin router port.
import { pickRecorderMime, rmsByteTimeDomain } from '@/lib/studio/voice'
import { createVoiceRouterPort, type VoiceRouterPort } from '@/lib/studio-voice-call-router'
import { VOICE_WAV_RATE, encodeWavPcm16, mixToMono, resampleLinear } from '@/lib/studio-voice-call-ui'
import type { VoiceCallEnv, VoiceMic, VoicePlayer, VoiceRecording } from '@/lib/studio-voice-call-controller'
import type { ArticulationPlanV2 } from './avatar-speech-shapes'
import { DEFAULT_TIMING_SAMPLE_INTERVAL_MS, STUDIO_VOICE_TIMING_SIGNAL_ENABLED, createUtteranceTimingSignal, extractAmplitudeEnvelope, silenceDetector, mixChannelsToMono, publishUtteranceTimingSignal, type UtteranceTimingEnvelope, type UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL

import { createStreamCompiler, StreamOutput } from './avatar-stream/player'

type AudioContextCtor = typeof AudioContext
type HumanArticulation = ReturnType<typeof import('./studio-human-articulation').createHumanArticulationClient>

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext ?? null
}

/**
 * The capture layer's conversion (ROUTER-1: hearing takes base64 WAV): whatever the recorder produced (webm/opus, mp4/aac ...) is decoded by the browser, mixed to one channel, brought to 16 kHz and written as 16-bit WAV.
 * The decoding uses the microphone's own audio context when it has one.
 */
async function toWav(recorded: Blob, context: AudioContext | null): Promise<Blob> {
  const Ctx = audioContextCtor()
  const decoder = context ?? (Ctx ? new Ctx() : null)
  if (!decoder) throw new Error('This browser cannot decode a recording')
  try {
    const decoded = await decoder.decodeAudioData(await recorded.arrayBuffer())
    const channels: Float32Array[] = []
    for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i))
    const wav = encodeWavPcm16(resampleLinear(mixToMono(channels), decoded.sampleRate, VOICE_WAV_RATE), VOICE_WAV_RATE)
    return new Blob([wav as BlobPart], { type: 'audio/wav' })
  } finally {
    if (!context) void decoder.close().catch(() => {})
  }
}

/** The same-origin router port, over the page's own fetch. */
export function browserVoicePort(): VoiceRouterPort {
  return createVoiceRouterPort((input, init) => fetch(input, init as RequestInit), FormData as unknown as new () => { append(name: string, value: unknown, filename?: string): void })
}

function openMic(): Promise<VoiceMic> {
  return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }).then(stream => {
    const Ctx = audioContextCtor()
    let context: AudioContext | null = null
    let analyser: AnalyserNode | null = null
    if (Ctx) {
      try {
        context = new Ctx()
        analyser = context.createAnalyser()
        analyser.fftSize = 1024
        context.createMediaStreamSource(stream).connect(analyser)
      } catch { context = null; analyser = null }
    }
    const mime = pickRecorderMime(type => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type))
    const levelBytes = new Uint8Array(analyser ? analyser.fftSize : 0)
    const mic: VoiceMic = {
      level() {
        if (!analyser) return 0
        analyser.getByteTimeDomainData(levelBytes)
        return rmsByteTimeDomain(levelBytes)
      },
      setMuted(muted: boolean) {
        for (const track of stream.getAudioTracks()) track.enabled = !muted
      },
      record(): VoiceRecording {
        const chunks: Blob[] = []
        const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
        const startedAt = performance.now()
        let peak = 0
        let cancelled = false
        const bytes = new Uint8Array(analyser ? analyser.fftSize : 0)
        const meter = window.setInterval(() => {
          if (!analyser) return
          analyser.getByteTimeDomainData(bytes)
          peak = Math.max(peak, rmsByteTimeDomain(bytes))
        }, 40)
        recorder.addEventListener('dataavailable', event => { if (event.data && event.data.size > 0) chunks.push(event.data) })
        const stopped = new Promise<void>(resolve => recorder.addEventListener('stop', () => resolve(), { once: true }))
        if (context?.state === 'suspended') void context.resume()
        recorder.start()
        return {
          async stop() {
            window.clearInterval(meter)
            if (recorder.state !== 'inactive') recorder.stop()
            await stopped
            if (cancelled) throw new Error('cancelled')
            const durationMs = performance.now() - startedAt
            const heard = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' })
            return { blob: await toWav(heard, context), durationMs, peak }
          },
          cancel() {
            cancelled = true
            window.clearInterval(meter)
            if (recorder.state !== 'inactive') recorder.stop()
          },
        }
      },
      close() {
        for (const track of stream.getTracks()) track.stop()
        void context?.close().catch(() => {})
      },
    }
    return mic
  })
}

/** One audio element, started on demand (so a flag-on page that never makes a call creates no audio graph), with an analyser on it for the mouth. */
type VoicePace = 'slow' | 'normal' | 'brisk'

function createPlayer(getPace?: () => VoicePace): VoicePlayer {
  let audio: HTMLAudioElement | null = null
  let audioContext: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let bytes: Uint8Array | null = null
  let url: string | null = null
  let timingSignalState: UtteranceTimingSignal | null = null // VOICE-TIMING-SIGNAL
  let timingActive = false // VOICE-TIMING-SIGNAL
  let stream: StreamOutput | undefined
  let targetMs = 80
  let pendingCompiler: Worker | undefined
  let playToken = 0
  let timingUtteranceSeq = 0
  let articulation: Promise<HumanArticulation | null> | undefined
  const loadArticulation = () => articulation ??= import('./studio-human-articulation')
    .then(module => module.createHumanArticulationClient()).catch(() => null)
  let humanPreparations = new WeakMap<Blob, {
    readonly text: string
    readonly envelope: Promise<UtteranceTimingEnvelope | null>
    readonly plan: Promise<ArticulationPlanV2 | null>
  }>()
  let humanPlaybackAbort: AbortController | undefined
  let alignmentTimer: number | undefined
  const readLevel = () => { if (!analyser || !bytes) return 0; analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>); return rmsByteTimeDomain(bytes) }

  async function readPcm(blob: Blob) {
    const Ctx = audioContextCtor()
    const ownContext = !audioContext && Ctx ? new Ctx() : null
    const decoder = audioContext ?? ownContext
    if (!decoder) return null
    try {
      const decoded = await decoder.decodeAudioData(await blob.arrayBuffer())
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index))
      return { pcm: mixChannelsToMono(channels), sampleRate: decoded.sampleRate }
    } catch {
      return null
    } finally {
      if (ownContext) void ownContext.close().catch(() => {})
    }
  }

  function prepareHumanSpeech(blob: Blob, text: string, signal: AbortSignal) {
    if (signal.aborted || humanPreparations.get(blob)?.text === text) return
    const compiler = loadArticulation()
    const decoded = readPcm(blob).catch(() => null)
    const envelope = decoded.then(result => result && !signal.aborted
      ? {
          ...extractAmplitudeEnvelope(result.pcm, result.sampleRate, DEFAULT_TIMING_SAMPLE_INTERVAL_MS),
          isSilentAt: silenceDetector(result.pcm, result.sampleRate),
        } : null)
    const plan = envelope.then(async result => {
      if (!result || signal.aborted) return null
      const input = await decoded
      const client = await compiler
      return input && client && compiler === articulation ? client.plan(text, input.pcm, input.sampleRate, signal) : null
    }).catch(() => null)
    humanPreparations.set(blob, { text, envelope, plan })
  }

  function clearTimingSignal() {
    timingActive = false
    if (!timingSignalState) return
    timingSignalState = null
    if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED) publishUtteranceTimingSignal(null)
  }

  function startTimingSignal(el: HTMLAudioElement, token: number, envelope: Promise<UtteranceTimingEnvelope | null>, maya: boolean, plan: ArticulationPlanV2 | null) {
    if (!maya && !STUDIO_VOICE_TIMING_SIGNAL_ENABLED) return
    const utteranceId = `utt-${++timingUtteranceSeq}`
    const readAudioTimeMs = () => {
      const seconds = el.currentTime
      return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : 0
    }
    const isSignalActive = () => timingActive && playToken === token && (!maya || (!el.paused && !el.ended))
    const signalFor = (decoded?: UtteranceTimingEnvelope) => {
      const signal = createUtteranceTimingSignal({
        utteranceId, frames: decoded?.frames ?? [], durationMs: decoded?.durationMs ?? 0,
        sampleIntervalMs: decoded?.sampleIntervalMs, getAudioTimeMs: readAudioTimeMs,
        isSilentAt: decoded?.isSilentAt,
        fallbackLevel: readLevel, isActive: isSignalActive,
      })
      if (!maya) return signal
      return {
        ...signal,
        get active() { return isSignalActive() },
        get durationMs() {
          if (plan) return plan.durationMs
          return Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 : decoded?.durationMs ?? 0
        },
        mediaTimeSec: () => readAudioTimeMs() / 1000,
        speechMode: plan ? 'aligned' as const : 'level' as const,
        ...(plan ? { articulationPlan: plan } : {}),
      }
    }
    timingSignalState = signalFor()
    void envelope.then(decoded => {
      if (!decoded || token !== playToken) return
      timingSignalState = signalFor(decoded)
      if (timingActive && STUDIO_VOICE_TIMING_SIGNAL_ENABLED) publishUtteranceTimingSignal(timingSignalState)
    }).catch(() => {})
  }
  const release = () => { if (url) { URL.revokeObjectURL(url); url = null } }
  const element = (): HTMLAudioElement => {
    if (audio) return audio
    audio = new Audio()
    audio.preload = 'auto'
    const Ctx = audioContextCtor()
    if (Ctx) {
      try {
        const context = new Ctx()
        audioContext = context
        analyser = context.createAnalyser()
        analyser.fftSize = 1024
        bytes = new Uint8Array(analyser.fftSize)
        const source = context.createMediaElementSource(audio)
        source.connect(analyser)
        analyser.connect(context.destination)
        audio.addEventListener('play', () => { if (context.state === 'suspended') void context.resume() })
      } catch { analyser = null; bytes = null }
    }
    return audio
  }
  return {
    prime() {
      element()
      if (audioContext?.state === 'suspended') void audioContext.resume().catch(() => {})
    },
    warmStream() {
      if (pendingCompiler || stream || typeof Worker === 'undefined') return
      try {
        const compiler = createStreamCompiler()
        pendingCompiler = compiler
        compiler.onerror = () => {
          if (pendingCompiler !== compiler) return
          compiler.terminate()
          pendingCompiler = undefined
        }
      } catch { pendingCompiler = undefined }
    },
    warmHumanSpeech() {
      const compiler = loadArticulation()
      void compiler.then(client => { if (compiler === articulation) client?.warm() })
    },
    prepareHumanSpeech,
    play(blob, hooks) {
      const el = element()
      const token = ++playToken
      release()
      clearTimingSignal()
      if (hooks.stream) {
        if (!audioContext) { hooks.onError(); return }
        const finish = (callback: () => void) => () => {
          if (token !== playToken) return
          ++playToken
          stream = undefined
          clearTimingSignal()
          callback()
        }
        const output = new StreamOutput(audioContext, {
          ...hooks,
          compiler: pendingCompiler,
          onStart() {
            if (token !== playToken) return
            timingSignalState = output.signal
            if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED) publishUtteranceTimingSignal(output.signal)
            hooks.onStart()
          },
          onEnd: finish(hooks.onEnd),
          onError: finish(hooks.onError),
        }, token, targetMs, value => { targetMs = value })
        pendingCompiler = undefined
        stream = output
        void output.play(blob)
        return
      }
      const maya = hooks.alignHumanSpeech === true && Boolean(hooks.text)
      // Decode and buffer the media while V2 runs. This never arms playback,
      // and stop() revokes the URL even if the worker misses the deadline.
      if (hooks.readyPlayback && maya) {
        try {
          url = URL.createObjectURL(blob)
          el.src = url
          el.load()
        } catch {
          release()
          hooks.onError()
          return
        }
      }
      const start = (plan: ArticulationPlanV2 | null, envelope: Promise<UtteranceTimingEnvelope | null>) => {
        if (token !== playToken) return
        if (maya) hooks.measure?.(plan ? 'aligned' : 'fallback')
        url ??= URL.createObjectURL(blob)
        startTimingSignal(el, token, envelope, maya, plan)
        const done = (fn: () => void) => () => {
          if (token !== playToken) return
          ++playToken
          el.onplaying = el.onended = el.onerror = null
          humanPlaybackAbort?.abort()
          humanPlaybackAbort = undefined
          clearTimingSignal()
          release()
          fn()
        }
        el.onplaying = () => {
          if (token !== playToken) return
          el.onplaying = null
          timingActive = true
          if (timingSignalState && STUDIO_VOICE_TIMING_SIGNAL_ENABLED) publishUtteranceTimingSignal(timingSignalState)
          hooks.onStart()
        }
        el.onended = done(hooks.onEnd)
        el.onerror = done(hooks.onError)
        if (el.src !== url) el.src = url
        // Sampling keeps using the element's media time. Set this per item
        // since a source change resets the playback rate on some devices.
        const pace = getPace?.()
        el.playbackRate = pace === 'slow' ? 130 / 150 : pace === 'brisk' ? 170 / 150 : 1
        void el.play().catch(done(hooks.onError))
      }
      if (!maya || !hooks.text) {
        const envelope = STUDIO_VOICE_TIMING_SIGNAL_ENABLED ? readPcm(blob).then(input =>
          input && extractAmplitudeEnvelope(input.pcm, input.sampleRate, DEFAULT_TIMING_SAMPLE_INTERVAL_MS),
        ).catch(() => null) : Promise.resolve(null)
        start(null, envelope)
        return
      }

      let prepared = humanPreparations.get(blob)
      if (prepared?.text !== hooks.text) {
        humanPlaybackAbort = new AbortController()
        prepareHumanSpeech(blob, hooks.text, humanPlaybackAbort.signal)
        prepared = humanPreparations.get(blob)
      }
      if (!prepared) { start(null, Promise.resolve(null)); return }
      const { plan, envelope } = prepared
      humanPreparations.delete(blob)
      let awaitingPlan = true
      const startOnce = (ready: ArticulationPlanV2 | null) => {
        if (!awaitingPlan || token !== playToken) return
        awaitingPlan = false
        window.clearTimeout(alignmentTimer)
        alignmentTimer = undefined
        start(ready, envelope)
      }
      // Late alignment must never change mouth modes mid-utterance.
      alignmentTimer = window.setTimeout(() => startOnce(null), 550)
      void plan.then(startOnce)
    },
    stop() {
      ++playToken
      stream?.stop()
      stream = undefined
      pendingCompiler?.terminate()
      pendingCompiler = undefined
      if (alignmentTimer !== undefined) window.clearTimeout(alignmentTimer)
      alignmentTimer = undefined
      humanPlaybackAbort?.abort()
      humanPlaybackAbort = undefined
      humanPreparations = new WeakMap()
      const compiler = articulation
      articulation = undefined
      void compiler?.then(client => client?.stop())
      clearTimingSignal()
      if (!audio) return
      audio.onplaying = audio.onended = audio.onerror = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      release()
    },
    level() {
      if (stream) return stream.signal.getAmplitudeAt(stream.signal.getAudioTimeMs())
      if (!analyser || !bytes) return 0
      analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>)
      return rmsByteTimeDomain(bytes)
    },
    timingSignal() { // VOICE-TIMING-SIGNAL
      return timingSignalState // VOICE-TIMING-SIGNAL
    }, // VOICE-TIMING-SIGNAL
  }
}

export function browserVoiceEnv(getPace?: () => VoicePace): VoiceCallEnv {
  return {
    secureContext: () => typeof window !== 'undefined' && window.isSecureContext === true,
    hasMic: () => typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined',
    openMic,
    createPlayer: () => createPlayer(getPace),
    now: () => performance.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: handle => window.clearTimeout(handle as number),
    reducedMotion: () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    macApp: () => false,
    mac: () => typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || ''),
  }
}
