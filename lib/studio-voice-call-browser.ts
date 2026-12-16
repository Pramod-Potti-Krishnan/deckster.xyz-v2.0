// W6 P4-20 voice call: the browser's side of the controller's environment (lib/studio-voice-call-controller.ts): the microphone, the recorder, the speaker, the clock. Loaded only with the flag on, and only
// when a call starts does anything here touch the microphone: openMic is called by the call button and nothing else. No provider is contacted from here; speech in and out is the same-origin router port.
import { pickRecorderMime, rmsByteTimeDomain } from '@/lib/studio/voice'
import { createVoiceRouterPort, type VoiceRouterPort } from '@/lib/studio-voice-call-router'
import { VOICE_WAV_RATE, encodeWavPcm16, mixToMono, resampleLinear } from '@/lib/studio-voice-call-ui'
import type { VoiceCallEnv, VoiceMic, VoicePlayer, VoiceRecording } from '@/lib/studio-voice-call-controller'
import { DEFAULT_TIMING_SAMPLE_INTERVAL_MS, STUDIO_VOICE_TIMING_SIGNAL_ENABLED, createUtteranceTimingSignal, extractAmplitudeEnvelope, getActiveUtteranceTimingSignal, mixChannelsToMono, publishUtteranceTimingSignal, type UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
import { AVATAR_SPEECH_SHAPES_ENABLED, CMUDICT_COMPACT_URL, buildSpeechShapesTimeline, parseCompactCmuDict, type CompactCmuDict, type SpeechShapesTimeline } from '@/lib/avatar-speech-shapes' // AVATAR-SPEECH-SHAPES

interface PreparedSpeechShapes { // AVATAR-SPEECH-SHAPES
  ready: boolean // AVATAR-SPEECH-SHAPES
  timeline: SpeechShapesTimeline | null // AVATAR-SPEECH-SHAPES
  fallback: boolean // AVATAR-SPEECH-SHAPES
  frames: readonly { readonly tMs: number; readonly amplitude: number }[] // AVATAR-SPEECH-SHAPES
  durationMs: number // AVATAR-SPEECH-SHAPES
  promise: Promise<SpeechShapesTimeline | null> // AVATAR-SPEECH-SHAPES
} // AVATAR-SPEECH-SHAPES

let speechShapesDict: CompactCmuDict | null = null // AVATAR-SPEECH-SHAPES
let speechShapesDictLoad: Promise<CompactCmuDict | null> | null = null // AVATAR-SPEECH-SHAPES
const preparedSpeechCache = new WeakMap<Blob, PreparedSpeechShapes>() // AVATAR-SPEECH-SHAPES

/** Asynchronously loads the compact CMU Pronouncing Dictionary once when a call starts (falls back to letter rules while loading or on failure). */ // AVATAR-SPEECH-SHAPES
export function preloadSpeechShapesDict(fetchFn?: (url: string, init?: RequestInit) => Promise<{ ok: boolean; text(): Promise<string> }>): Promise<CompactCmuDict | null> { // AVATAR-SPEECH-SHAPES
  if (!AVATAR_SPEECH_SHAPES_ENABLED) return Promise.resolve(null) // AVATAR-SPEECH-SHAPES
  if (speechShapesDict) return Promise.resolve(speechShapesDict) // AVATAR-SPEECH-SHAPES
  if (speechShapesDictLoad) return speechShapesDictLoad // AVATAR-SPEECH-SHAPES
  const doFetch = fetchFn ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null) // AVATAR-SPEECH-SHAPES
  if (!doFetch) return Promise.resolve(null) // AVATAR-SPEECH-SHAPES
  speechShapesDictLoad = doFetch(CMUDICT_COMPACT_URL, { credentials: 'same-origin' }) // AVATAR-SPEECH-SHAPES
    .then(res => (res && res.ok ? res.text() : '')) // AVATAR-SPEECH-SHAPES
    .then(text => { if (text) speechShapesDict = parseCompactCmuDict(text); return speechShapesDict }) // AVATAR-SPEECH-SHAPES
    .catch(() => null) // AVATAR-SPEECH-SHAPES
  return speechShapesDictLoad // AVATAR-SPEECH-SHAPES
} // AVATAR-SPEECH-SHAPES

/** Pre-decodes a speech Blob into PCM + COMP-1 calm cues before playback starts (DESIGN.md §2C). */ // AVATAR-SPEECH-SHAPES
export function prepareSpeechForBlob(blob: Blob, text: string, context?: AudioContext | null): Promise<SpeechShapesTimeline | null> { // AVATAR-SPEECH-SHAPES
  if (!AVATAR_SPEECH_SHAPES_ENABLED) return Promise.resolve(null) // AVATAR-SPEECH-SHAPES
  const existing = preparedSpeechCache.get(blob) // AVATAR-SPEECH-SHAPES
  if (existing) return existing.promise // AVATAR-SPEECH-SHAPES
  const record: PreparedSpeechShapes = { ready: false, timeline: null, fallback: true, frames: [], durationMs: 0, promise: Promise.resolve(null) } // AVATAR-SPEECH-SHAPES
  const task = (async (): Promise<SpeechShapesTimeline | null> => { // AVATAR-SPEECH-SHAPES
    const Ctx = audioContextCtor() // AVATAR-SPEECH-SHAPES
    const decoder = context ?? (Ctx ? new Ctx() : null) // AVATAR-SPEECH-SHAPES
    if (!decoder || typeof blob.arrayBuffer !== 'function') { record.ready = true; return null } // AVATAR-SPEECH-SHAPES
    try { // AVATAR-SPEECH-SHAPES
      const ab = await blob.arrayBuffer() // AVATAR-SPEECH-SHAPES
      const decoded = await decoder.decodeAudioData(ab.slice(0)) // AVATAR-SPEECH-SHAPES
      const channels: Float32Array[] = [] // AVATAR-SPEECH-SHAPES
      for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i)) // AVATAR-SPEECH-SHAPES
      const mono = mixChannelsToMono(channels) // AVATAR-SPEECH-SHAPES
      const env = extractAmplitudeEnvelope(mono, decoded.sampleRate, DEFAULT_TIMING_SAMPLE_INTERVAL_MS) // AVATAR-SPEECH-SHAPES
      const timeline = buildSpeechShapesTimeline(text, mono, decoded.sampleRate, speechShapesDict) // AVATAR-SPEECH-SHAPES
      record.frames = env.frames // AVATAR-SPEECH-SHAPES
      record.durationMs = env.durationMs // AVATAR-SPEECH-SHAPES
      record.timeline = timeline.fallback ? null : timeline // AVATAR-SPEECH-SHAPES
      record.fallback = timeline.fallback // AVATAR-SPEECH-SHAPES
      record.ready = true // AVATAR-SPEECH-SHAPES
      return record.timeline // AVATAR-SPEECH-SHAPES
    } catch { // AVATAR-SPEECH-SHAPES
      record.timeline = null // AVATAR-SPEECH-SHAPES
      record.fallback = true // AVATAR-SPEECH-SHAPES
      record.ready = true // AVATAR-SPEECH-SHAPES
      return null // AVATAR-SPEECH-SHAPES
    } finally { // AVATAR-SPEECH-SHAPES
      if (!context) void decoder.close().catch(() => {}) // AVATAR-SPEECH-SHAPES
    } // AVATAR-SPEECH-SHAPES
  })() // AVATAR-SPEECH-SHAPES
  record.promise = task // AVATAR-SPEECH-SHAPES
  preparedSpeechCache.set(blob, record) // AVATAR-SPEECH-SHAPES
  return task // AVATAR-SPEECH-SHAPES
} // AVATAR-SPEECH-SHAPES

type SpeechShapesTimingSignal = UtteranceTimingSignal & { speechTimeline?: SpeechShapesTimeline | null; speechShapesFallback?: boolean } // AVATAR-SPEECH-SHAPES

type AudioContextCtor = typeof AudioContext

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
  const port = createVoiceRouterPort((input, init) => fetch(input, init as RequestInit), FormData as unknown as new () => { append(name: string, value: unknown, filename?: string): void }) // AVATAR-SPEECH-SHAPES
  if (!AVATAR_SPEECH_SHAPES_ENABLED) return port // AVATAR-SPEECH-SHAPES
  return { // AVATAR-SPEECH-SHAPES
    ...port, // AVATAR-SPEECH-SHAPES
    speak: async (text, opts) => { // AVATAR-SPEECH-SHAPES
      const res = await port.speak(text, opts) // AVATAR-SPEECH-SHAPES
      void prepareSpeechForBlob(res.audio, text) // AVATAR-SPEECH-SHAPES
      return res // AVATAR-SPEECH-SHAPES
    }, // AVATAR-SPEECH-SHAPES
  } // AVATAR-SPEECH-SHAPES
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
function createPlayer(): VoicePlayer {
  let audio: HTMLAudioElement | null = null
  let audioContext: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let bytes: Uint8Array | null = null
  let url: string | null = null
  let timingSignalState: SpeechShapesTimingSignal | null = null // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
  let timingActive = false // VOICE-TIMING-SIGNAL
  let timingPlayToken = 0 // VOICE-TIMING-SIGNAL
  let timingUtteranceSeq = 0 // VOICE-TIMING-SIGNAL
  const timingBusActive = STUDIO_VOICE_TIMING_SIGNAL_ENABLED || AVATAR_SPEECH_SHAPES_ENABLED // AVATAR-SPEECH-SHAPES
  const publishSignal = (sig: SpeechShapesTimingSignal | null) => { // AVATAR-SPEECH-SHAPES
    publishUtteranceTimingSignal(sig) // AVATAR-SPEECH-SHAPES
    if (AVATAR_SPEECH_SHAPES_ENABLED && typeof globalThis !== 'undefined') { // AVATAR-SPEECH-SHAPES
      ;(globalThis as unknown as { __decksterGetUtteranceTimingSignal?: () => UtteranceTimingSignal | null }).__decksterGetUtteranceTimingSignal = getActiveUtteranceTimingSignal // AVATAR-SPEECH-SHAPES
    } // AVATAR-SPEECH-SHAPES
  } // AVATAR-SPEECH-SHAPES
  const readLevel = () => { if (!analyser || !bytes) return 0; analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>); return rmsByteTimeDomain(bytes) } // VOICE-TIMING-SIGNAL
  const clearTimingSignal = () => { if (!timingBusActive) return; timingPlayToken++; timingActive = false; if (timingSignalState) { timingSignalState = null; publishSignal(null) } } // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
  const startTimingSignal = (blob: Blob, el: HTMLAudioElement, text?: string) => { // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
    if (!timingBusActive) return // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
    const token = ++timingPlayToken // VOICE-TIMING-SIGNAL
    const utteranceId = `utt-${++timingUtteranceSeq}` // VOICE-TIMING-SIGNAL
    timingActive = false // VOICE-TIMING-SIGNAL
    const readAudioTimeMs = () => (Number.isFinite(el.currentTime) && el.currentTime >= 0 ? el.currentTime * 1000 : 0) // VOICE-TIMING-SIGNAL
    const isSignalActive = () => timingActive && timingPlayToken === token // VOICE-TIMING-SIGNAL
    if (AVATAR_SPEECH_SHAPES_ENABLED && typeof text === 'string' && text.trim() && !preparedSpeechCache.has(blob)) { // AVATAR-SPEECH-SHAPES
      void prepareSpeechForBlob(blob, text, audioContext) // AVATAR-SPEECH-SHAPES
    } // AVATAR-SPEECH-SHAPES
    const pre = AVATAR_SPEECH_SHAPES_ENABLED ? preparedSpeechCache.get(blob) : undefined // AVATAR-SPEECH-SHAPES
    const baseSig: SpeechShapesTimingSignal = createUtteranceTimingSignal({ utteranceId, frames: pre?.ready ? pre.frames : [], durationMs: pre?.ready ? pre.durationMs : 0, sampleIntervalMs: DEFAULT_TIMING_SAMPLE_INTERVAL_MS, getAudioTimeMs: readAudioTimeMs, fallbackLevel: readLevel, isActive: isSignalActive }) // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
    if (AVATAR_SPEECH_SHAPES_ENABLED) { // AVATAR-SPEECH-SHAPES
      // Snapshot cue readiness at start; DESIGN.md §4: never swap cues mid-sentence once playback starts. // AVATAR-SPEECH-SHAPES
      baseSig.speechTimeline = pre?.ready && pre.timeline && !pre.fallback ? pre.timeline : null // AVATAR-SPEECH-SHAPES
      baseSig.speechShapesFallback = !(pre?.ready && pre.timeline && !pre.fallback) // AVATAR-SPEECH-SHAPES
    } // AVATAR-SPEECH-SHAPES
    timingSignalState = baseSig // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
    if (pre?.ready) return // AVATAR-SPEECH-SHAPES
    const decode = async () => { // VOICE-TIMING-SIGNAL
      const Ctx = audioContextCtor() // VOICE-TIMING-SIGNAL
      const decoder = audioContext ?? (Ctx ? new Ctx() : null) // VOICE-TIMING-SIGNAL
      if (!decoder || typeof blob.arrayBuffer !== 'function') return // VOICE-TIMING-SIGNAL
      try { // VOICE-TIMING-SIGNAL
        const ab = await blob.arrayBuffer() // VOICE-TIMING-SIGNAL
        if (token !== timingPlayToken) return // VOICE-TIMING-SIGNAL
        const decoded = await decoder.decodeAudioData(ab.slice(0)) // VOICE-TIMING-SIGNAL
        if (token !== timingPlayToken) return // VOICE-TIMING-SIGNAL
        const channels: Float32Array[] = [] // VOICE-TIMING-SIGNAL
        for (let i = 0; i < decoded.numberOfChannels; i++) channels.push(decoded.getChannelData(i)) // VOICE-TIMING-SIGNAL
        const env = extractAmplitudeEnvelope(mixChannelsToMono(channels), decoded.sampleRate, DEFAULT_TIMING_SAMPLE_INTERVAL_MS) // VOICE-TIMING-SIGNAL
        if (token !== timingPlayToken) return // VOICE-TIMING-SIGNAL
        const nextSig: SpeechShapesTimingSignal = createUtteranceTimingSignal({ utteranceId, frames: env.frames, durationMs: env.durationMs, sampleIntervalMs: env.sampleIntervalMs, getAudioTimeMs: readAudioTimeMs, fallbackLevel: readLevel, isActive: isSignalActive }) // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
        if (AVATAR_SPEECH_SHAPES_ENABLED) { // AVATAR-SPEECH-SHAPES
          // Preserve the start-of-sentence lock: never swap speechTimeline in mid-sentence (DESIGN.md §4). // AVATAR-SPEECH-SHAPES
          const lockedTimeline = timingActive ? (timingSignalState?.speechTimeline ?? null) : (preparedSpeechCache.get(blob)?.ready && !preparedSpeechCache.get(blob)?.fallback ? (preparedSpeechCache.get(blob)?.timeline ?? null) : null) // AVATAR-SPEECH-SHAPES
          nextSig.speechTimeline = lockedTimeline // AVATAR-SPEECH-SHAPES
          nextSig.speechShapesFallback = !lockedTimeline // AVATAR-SPEECH-SHAPES
        } // AVATAR-SPEECH-SHAPES
        timingSignalState = nextSig // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
        if (timingActive) publishSignal(timingSignalState) // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
      } catch { /* best-effort decode; fallbackLevel remains active without stalling playback */ } finally { // VOICE-TIMING-SIGNAL
        if (!audioContext) void decoder.close().catch(() => {}) // VOICE-TIMING-SIGNAL
      } // VOICE-TIMING-SIGNAL
    } // VOICE-TIMING-SIGNAL
    void decode() // VOICE-TIMING-SIGNAL
  } // VOICE-TIMING-SIGNAL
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
      if (AVATAR_SPEECH_SHAPES_ENABLED) void preloadSpeechShapesDict() // AVATAR-SPEECH-SHAPES
    },
    play(blob, hooks: { onStart(): void; onEnd(): void; onError(): void; text?: string }) { // AVATAR-SPEECH-SHAPES
      const el = element()
      release()
      url = URL.createObjectURL(blob)
      startTimingSignal(blob, el, hooks.text) // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
      const done = (fn: () => void) => () => { el.onplaying = el.onended = el.onerror = null; clearTimingSignal(); release(); fn() } // VOICE-TIMING-SIGNAL
      el.onplaying = () => { // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
        el.onplaying = null // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
        if (timingBusActive) { // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
          if (AVATAR_SPEECH_SHAPES_ENABLED && timingSignalState) { // AVATAR-SPEECH-SHAPES
            const readyRec = preparedSpeechCache.get(blob) // AVATAR-SPEECH-SHAPES
            const readyTl = readyRec?.ready && readyRec.timeline && !readyRec.fallback ? readyRec.timeline : null // AVATAR-SPEECH-SHAPES
            timingSignalState.speechTimeline = readyTl // AVATAR-SPEECH-SHAPES
            timingSignalState.speechShapesFallback = !readyTl // AVATAR-SPEECH-SHAPES
          } // AVATAR-SPEECH-SHAPES
          timingActive = true // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
          if (timingSignalState) publishSignal(timingSignalState) // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
        } // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
        hooks.onStart() // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
      } // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
      el.onended = done(hooks.onEnd)
      el.onerror = done(hooks.onError)
      el.src = url
      void el.play().catch(() => { el.onplaying = el.onended = el.onerror = null; clearTimingSignal(); release(); hooks.onError() }) // VOICE-TIMING-SIGNAL
    },
    stop() {
      clearTimingSignal() // VOICE-TIMING-SIGNAL
      if (!audio) return
      audio.onplaying = audio.onended = audio.onerror = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      release()
    },
    level() {
      if (!analyser || !bytes) return 0
      analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>)
      return rmsByteTimeDomain(bytes)
    },
    timingSignal() { // VOICE-TIMING-SIGNAL
      return timingBusActive ? timingSignalState : null // VOICE-TIMING-SIGNAL // AVATAR-SPEECH-SHAPES
    }, // VOICE-TIMING-SIGNAL
  }
}

export function browserVoiceEnv(): VoiceCallEnv {
  return {
    secureContext: () => typeof window !== 'undefined' && window.isSecureContext === true,
    hasMic: () => typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined',
    openMic,
    createPlayer,
    now: () => performance.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: handle => window.clearTimeout(handle as number),
    reducedMotion: () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    macApp: () => false,
    mac: () => typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || ''),
  }
}
