// W6 P4-20 voice call: the browser's side of the controller's environment (lib/studio-voice-call-controller.ts): the microphone, the recorder, the speaker, the clock. Loaded only with the flag on, and only
// when a call starts does anything here touch the microphone: openMic is called by the call button and nothing else. No provider is contacted from here; speech in and out is the same-origin router port.
import { pickRecorderMime, rmsByteTimeDomain } from '@/lib/studio/voice'
import { createVoiceRouterPort, type VoiceRouterPort } from '@/lib/studio-voice-call-router'
import { VOICE_WAV_RATE, encodeWavPcm16, mixToMono, resampleLinear } from '@/lib/studio-voice-call-ui'
import type { VoiceCallEnv, VoiceMic, VoicePlayer, VoiceRecording } from '@/lib/studio-voice-call-controller'
import { DEFAULT_TIMING_SAMPLE_INTERVAL_MS, STUDIO_VOICE_TIMING_SIGNAL_ENABLED, createUtteranceTimingSignal, extractAmplitudeEnvelope, mixChannelsToMono, publishUtteranceTimingSignal, type UtteranceTimingSignal } from '@/lib/studio-voice-timing' // VOICE-TIMING-SIGNAL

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
function createPlayer(): VoicePlayer {
  let audio: HTMLAudioElement | null = null
  let audioContext: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let bytes: Uint8Array | null = null
  let url: string | null = null
  let timingSignalState: UtteranceTimingSignal | null = null // VOICE-TIMING-SIGNAL
  let timingActive = false // VOICE-TIMING-SIGNAL
  let timingPlayToken = 0 // VOICE-TIMING-SIGNAL
  let timingUtteranceSeq = 0 // VOICE-TIMING-SIGNAL
  const readLevel = () => { if (!analyser || !bytes) return 0; analyser.getByteTimeDomainData(bytes as Uint8Array<ArrayBuffer>); return rmsByteTimeDomain(bytes) } // VOICE-TIMING-SIGNAL
  const clearTimingSignal = () => { if (!STUDIO_VOICE_TIMING_SIGNAL_ENABLED) return; timingPlayToken++; timingActive = false; if (timingSignalState) { timingSignalState = null; publishUtteranceTimingSignal(null) } } // VOICE-TIMING-SIGNAL
  const startTimingSignal = (blob: Blob, el: HTMLAudioElement) => { // VOICE-TIMING-SIGNAL
    if (!STUDIO_VOICE_TIMING_SIGNAL_ENABLED) return // VOICE-TIMING-SIGNAL
    const token = ++timingPlayToken // VOICE-TIMING-SIGNAL
    const utteranceId = `utt-${++timingUtteranceSeq}` // VOICE-TIMING-SIGNAL
    timingActive = false // VOICE-TIMING-SIGNAL
    const readAudioTimeMs = () => (Number.isFinite(el.currentTime) && el.currentTime >= 0 ? el.currentTime * 1000 : 0) // VOICE-TIMING-SIGNAL
    const isSignalActive = () => timingActive && timingPlayToken === token // VOICE-TIMING-SIGNAL
    timingSignalState = createUtteranceTimingSignal({ utteranceId, frames: [], durationMs: 0, sampleIntervalMs: DEFAULT_TIMING_SAMPLE_INTERVAL_MS, getAudioTimeMs: readAudioTimeMs, fallbackLevel: readLevel, isActive: isSignalActive }) // VOICE-TIMING-SIGNAL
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
        timingSignalState = createUtteranceTimingSignal({ utteranceId, frames: env.frames, durationMs: env.durationMs, sampleIntervalMs: env.sampleIntervalMs, getAudioTimeMs: readAudioTimeMs, fallbackLevel: readLevel, isActive: isSignalActive }) // VOICE-TIMING-SIGNAL
        if (timingActive) publishUtteranceTimingSignal(timingSignalState) // VOICE-TIMING-SIGNAL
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
    },
    play(blob, hooks) {
      const el = element()
      release()
      url = URL.createObjectURL(blob)
      startTimingSignal(blob, el) // VOICE-TIMING-SIGNAL
      const done = (fn: () => void) => () => { el.onplaying = el.onended = el.onerror = null; clearTimingSignal(); release(); fn() } // VOICE-TIMING-SIGNAL
      el.onplaying = () => { el.onplaying = null; if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED) { timingActive = true; if (timingSignalState) publishUtteranceTimingSignal(timingSignalState) }; hooks.onStart() } // VOICE-TIMING-SIGNAL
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
      return STUDIO_VOICE_TIMING_SIGNAL_ENABLED ? timingSignalState : null // VOICE-TIMING-SIGNAL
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
