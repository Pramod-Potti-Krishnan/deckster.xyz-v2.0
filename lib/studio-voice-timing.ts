// CA2-228 G-N2: Utterance timing / amplitude envelope signal for lip-sync (OWNER-G, default-OFF).
// Pure, import-free module behind NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED (exact "true").
// Off: no envelope extraction or timing signal publication occurs; playback is 100% identical to baseline.
// On: produces a deterministic 10 ms amplitude envelope anchored to HTMLAudioElement.currentTime * 1000
// (<= 10 ms offset, well inside the 20 ms budget) and publishes it on a typed bus for F-N2 consumers.

export const VOICE_TIMING_SIGNAL_FLAG = 'NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED'

export function isStudioVoiceTimingSignalEnabled(
  raw: string | undefined = process.env.NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED,
): boolean {
  return raw === 'true'
}

export const STUDIO_VOICE_TIMING_SIGNAL_ENABLED = isStudioVoiceTimingSignalEnabled()

/** Default envelope window (10 ms -> linear interpolation error <= 5 ms, within <= 20 ms limit). */
export const DEFAULT_TIMING_SAMPLE_INTERVAL_MS = 10
export const MAX_TIMING_SAMPLE_INTERVAL_MS = 20
const SILENCE_RMS_FLOOR = 1e-4
const MAX_ENVELOPE_GAIN = 4

export interface UtteranceTimingFrame {
  readonly tMs: number
  readonly amplitude: number
}

export interface UtteranceTimingEnvelope {
  isSilentAt?: (ms: number) => boolean
  readonly durationMs: number
  readonly sampleIntervalMs: number
  readonly frames: readonly UtteranceTimingFrame[]
}

export type SpeechTimingMode = 'aligned' | 'level' | 'rest'
export type SpeechTimingFallbackReason = import('./avatar-speech-shapes').SpeechShapesFallbackReason | 'missing_cue' | 'late'
export type SpeechTimingFallbackCounts = Readonly<Record<SpeechTimingFallbackReason, number>>

export interface UtteranceTimingSignal {
  /** Centered raw-power silence independent of normalized motion level. */
  isSilentAt?: (ms: number) => boolean
  readonly stream?: boolean
  readonly streamComplete?: boolean
  readonly degradedMs?: number
  getHeardSamples?: () => number
  streamedText?: () => string
  readonly utteranceId: string
  readonly durationMs: number
  readonly sampleIntervalMs: number
  readonly frames: readonly UtteranceTimingFrame[]
  readonly active: boolean
  /** V2 prepared items keep their locked mode. Streams expose the locally
   * supported mode at the currently audible sample and meter all uncertainty. */
  speechMode?: SpeechTimingMode
  articulationPlan?: import('./avatar-speech-shapes').ArticulationPlanV2
  speechShapes?: import('./avatar-speech-shapes').SpeechShapesTimeline
  /** Numeric totals for the call at the moment this item started playing. */
  speechFallbackCounts?: SpeechTimingFallbackCounts
  mediaTimeSec?: () => number
  getAudioTimeMs: () => number
  getAmplitudeAt: (tMs: number) => number
}

const SILENT_POWER_45_DB = 10 ** (-45 / 10)

/** The center of the 40ms power measurement lies on the last completed
 * 10ms hop. Prepared PCM is dropped after extracting the one-bit decisions. */
export function silenceDetector(pcm: Float32Array, sampleRate: number) {
  const hop = Math.floor(sampleRate / 100)
  const half = Math.floor(.02 * sampleRate)
  if (!Number.isSafeInteger(hop) || hop <= 0 || !pcm.length) return undefined
  const flags = new Uint8Array(Math.ceil(pcm.length / hop))
  for (let frame = 0; frame < flags.length; frame++) {
    const center = frame * hop
    const start = Math.max(0, center - half)
    const end = Math.min(pcm.length, center + half)
    let power = 0
    for (let i = start; i < end; i++) power += pcm[i]! ** 2
    flags[frame] = Number(power < (end - start) * SILENT_POWER_45_DB)
  }
  return (ms: number) => Number.isFinite(ms) && ms >= 0 && flags[Math.floor(ms / 10)] === 1
}

/** Refuse a partial window near the network edge until the final block
 * verifies it. The rendered history is bounded and erased on interruption. */
export function quietInRing(pcm: Float32Array, received: number, ms: number, ended: boolean) {
  if (!Number.isFinite(ms) || ms < 0 || !pcm.length || !received) return false
  const center = Math.floor(ms / 10) * 240
  const start = Math.max(0, center - 480)
  const end = Math.min(received, center + 480)
  if (center >= received || start < received - pcm.length || (!ended && center + 480 > received)) return false
  let power = 0
  for (let i = start; i < end; i++) power += pcm[i % pcm.length]! ** 2
  return power < (end - start) * SILENT_POWER_45_DB
}

function clamp01(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value >= 1 ? 1 : value
}

function normalizeIntervalMs(sampleIntervalMs: number): number {
  if (!Number.isFinite(sampleIntervalMs) || sampleIntervalMs <= 0) return DEFAULT_TIMING_SAMPLE_INTERVAL_MS
  return Math.max(1, Math.min(MAX_TIMING_SAMPLE_INTERVAL_MS, Math.round(sampleIntervalMs)))
}

/** Mix one or more PCM channel buffers into a single mono Float32Array. */
export function mixChannelsToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0)
  if (channels.length === 1) return channels[0]!
  const length = channels[0]!.length
  const out = new Float32Array(length)
  const scale = 1 / channels.length
  for (let i = 0; i < length; i++) {
    let sum = 0
    for (let c = 0; c < channels.length; c++) sum += channels[c]![i] ?? 0
    out[i] = sum * scale
  }
  return out
}

/**
 * Extract a deterministic normalized RMS amplitude envelope (0..1) on a fixed time grid.
 * Silent windows (RMS < SILENCE_RMS_FLOOR) are exact 0; voiced windows normalize cleanly into (0, 1].
 */
export function extractAmplitudeEnvelope(
  samples: Float32Array,
  sampleRate: number,
  sampleIntervalMs: number = DEFAULT_TIMING_SAMPLE_INTERVAL_MS,
): UtteranceTimingEnvelope {
  const interval = normalizeIntervalMs(sampleIntervalMs)
  if (!samples || samples.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return { durationMs: 0, sampleIntervalMs: interval, frames: [] }
  }
  const durationMs = (samples.length / sampleRate) * 1000
  const samplesPerFrame = Math.max(1, Math.round((sampleRate * interval) / 1000))
  const frameCount = Math.ceil(samples.length / samplesPerFrame)
  const rawRms = new Float64Array(frameCount)
  let peakRms = 0

  for (let i = 0; i < frameCount; i++) {
    const start = i * samplesPerFrame
    const end = Math.min(samples.length, start + samplesPerFrame)
    let sumSq = 0
    for (let j = start; j < end; j++) {
      const sample = samples[j]!
      if (Number.isFinite(sample)) sumSq += sample * sample
    }
    const rms = end > start ? Math.sqrt(sumSq / (end - start)) : 0
    const clean = rms < SILENCE_RMS_FLOOR ? 0 : rms
    rawRms[i] = clean
    if (clean > peakRms) peakRms = clean
  }

  const gain = peakRms > 0 ? Math.min(MAX_ENVELOPE_GAIN, 1 / peakRms) : 0
  const frames: UtteranceTimingFrame[] = new Array(frameCount)
  for (let i = 0; i < frameCount; i++) {
    const rms = rawRms[i]!
    frames[i] = {
      tMs: i * interval,
      amplitude: rms === 0 ? 0 : clamp01(rms * gain),
    }
  }
  return { durationMs, sampleIntervalMs: interval, frames }
}

/**
 * Sample an amplitude envelope at an arbitrary audio timestamp (ms) via linear interpolation.
 * Returns exact 0 outside [0, durationMs] or when the envelope is empty.
 */
export function sampleEnvelopeAt(
  frames: readonly UtteranceTimingFrame[],
  durationMs: number,
  sampleIntervalMs: number,
  tMs: number,
): number {
  if (
    !frames ||
    frames.length === 0 ||
    !Number.isFinite(tMs) ||
    !Number.isFinite(durationMs) ||
    !Number.isFinite(sampleIntervalMs) ||
    durationMs <= 0 ||
    sampleIntervalMs <= 0 ||
    tMs < 0 ||
    tMs > durationMs
  ) {
    return 0
  }
  const pos = tMs / sampleIntervalMs
  const lo = Math.floor(pos)
  if (lo >= frames.length - 1) return clamp01(frames[frames.length - 1]!.amplitude)
  const hi = lo + 1
  const frac = pos - lo
  const a = frames[lo]!.amplitude
  const b = frames[hi]!.amplitude
  return clamp01(a * (1 - frac) + b * frac)
}

export interface CreateUtteranceTimingSignalInput {
  isSilentAt?: (ms: number) => boolean
  utteranceId: string
  frames: readonly UtteranceTimingFrame[]
  durationMs: number
  sampleIntervalMs?: number
  getAudioTimeMs: () => number
  fallbackLevel?: () => number
  isActive?: () => boolean
}

export function createUtteranceTimingSignal(input: CreateUtteranceTimingSignalInput): UtteranceTimingSignal {
  const interval = normalizeIntervalMs(input.sampleIntervalMs ?? DEFAULT_TIMING_SAMPLE_INTERVAL_MS)
  const frames = input.frames
  const durationMs = Number.isFinite(input.durationMs) && input.durationMs > 0 ? input.durationMs : 0
  const checkActive = () => (input.isActive ? Boolean(input.isActive()) : true)

  return {
    utteranceId: input.utteranceId,
    ...(input.isSilentAt ? { isSilentAt: input.isSilentAt } : {}),
    durationMs,
    sampleIntervalMs: interval,
    frames,
    get active() {
      return checkActive()
    },
    getAudioTimeMs() {
      const t = input.getAudioTimeMs()
      return Number.isFinite(t) && t >= 0 ? t : 0
    },
    getAmplitudeAt(tMs: number) {
      if (frames.length > 0 && durationMs > 0) {
        return sampleEnvelopeAt(frames, durationMs, interval, tMs)
      }
      if (!checkActive() || !input.fallbackLevel) return 0
      return clamp01(input.fallbackLevel())
    },
  }
}

export type UtteranceTimingListener = (signal: UtteranceTimingSignal | null) => void

let activeTimingSignal: UtteranceTimingSignal | null = null
const timingListeners = new Set<UtteranceTimingListener>()

export function publishUtteranceTimingSignal(signal: UtteranceTimingSignal | null): void {
  activeTimingSignal = signal
  if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED && typeof globalThis !== 'undefined') { // COMP12-VOICE-TIMING-WIRING
    ;(globalThis as unknown as { __decksterGetUtteranceTimingSignal?: () => UtteranceTimingSignal | null }).__decksterGetUtteranceTimingSignal = getActiveUtteranceTimingSignal // COMP12-VOICE-TIMING-WIRING
  } // COMP12-VOICE-TIMING-WIRING
  for (const listener of [...timingListeners]) listener(signal)
}

export function getActiveUtteranceTimingSignal(): UtteranceTimingSignal | null {
  return activeTimingSignal
}

export function subscribeUtteranceTimingSignal(listener: UtteranceTimingListener): () => void {
  timingListeners.add(listener)
  return () => {
    timingListeners.delete(listener)
  }
}
