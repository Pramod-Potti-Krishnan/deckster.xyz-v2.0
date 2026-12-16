// F-N2: Natural Lip Movement (CA2-228, OWNER-F, consuming OWNER-G's G-N2 UtteranceTimingSignal contract).
// Pure, import-free, zero DOM/React, zero console.*: safe to run in a bare vm or any browser animation frame.
// Flag NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: exact "true", default OFF.

export const AVATAR_LIP_SYNC_FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED'
/** Read as a literal so Next.js can inline it into client bundles; safe when `process` is absent. */
export const AVATAR_LIP_SYNC_ENABLED =
  typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED === 'true'

/** Strict flag check: exact string "true" only (never "TRUE", "1", "yes", " true", or unset). */
export function avatarLipSyncOn(env: Readonly<Record<string, string | undefined>> | null | undefined): boolean {
  return Boolean(env && env[AVATAR_LIP_SYNC_FLAG] === 'true')
}

// ---------------------------------------------------------------------------
// OWNER-G G-N2 timing signal contract (pinned 06:18:10Z)
// ---------------------------------------------------------------------------

export interface UtteranceTimingFrame {
  tMs: number
  amplitude: number
}

export interface UtteranceTimingSignal {
  utteranceId: string
  durationMs: number
  sampleIntervalMs: number
  frames: readonly UtteranceTimingFrame[]
  active: boolean
  getAudioTimeMs(): number
  getAmplitudeAt(tMs: number): number
  /** Optional COMP-1 speech-shapes timeline attached when NEXT_PUBLIC_STUDIO_AVATAR_SPEECH_SHAPES_ENABLED is on. */ // AVATAR-SPEECH-SHAPES
  speechTimeline?: { readonly cues: readonly { readonly tSec: number; readonly mouth: NaturalFaceMouth }[]; readonly durationSec: number; readonly confidence: number; readonly fallback: boolean } | null // AVATAR-SPEECH-SHAPES
  /** Optional COMP-1 fallback flag (true -> closed/slight-only loudness fallback, never swapped mid-sentence). */ // AVATAR-SPEECH-SHAPES
  speechShapesFallback?: boolean // AVATAR-SPEECH-SHAPES
}

// ---------------------------------------------------------------------------
// Mouth model & tuning constants
// ---------------------------------------------------------------------------

export type NaturalFaceMouth = 'closed' | 'slight' | 'ah' | 'ee' | 'oh' | 'oo' | 'fv' | 'mbp'

export interface NaturalLipSample {
  mouth: NaturalFaceMouth
  previousMouth: NaturalFaceMouth
  mouthMix: number
}

export interface NaturalLipMemory {
  mouth: NaturalFaceMouth
  previousMouth: NaturalFaceMouth
  changedAtMs: number
  openedAtMs: number | null
  quietSinceMs: number | null
  syllableCount: number
  amplitudeBand: number
  lastAmp: number
  peakAmp: number
  peakArmed: boolean
  lastAudioTimeMs: number | null
  utteranceId: string | null
}

/** Anticipates audio onset cleanly within the <= 80 ms audio-to-lip alignment budget. */
export const LIP_LOOKAHEAD_MS = 30
/** Hysteresis open threshold: prevents silence/noise floor from opening the mouth. */
export const LIP_OPEN_THRESHOLD = 0.045
/** Hysteresis close threshold: lower than open threshold to avoid threshold chatter. */
export const LIP_CLOSE_THRESHOLD = 0.030
/** Closes quickly in speech pauses so >= 95% of silent frames stay strictly "closed". */
export const LIP_SILENCE_CLOSE_MS = 35
/** Minimum hold for open-to-open transitions -> <= 5.0/s mean, <= 6 in any 1.0 s window (AV-G2.2). */
export const LIP_MIN_HOLD_MS = 175
/** Smooth crossfade window between mouth patches (ms). */
export const LIP_FADE_MS = 75
/** Tiny anti-chatter guard from open before silence-closing (ms). */
const LIP_MIN_OPEN_MS = 40

/** Frozen initial rest state. */
export const NATURAL_LIP_REST: Readonly<NaturalLipMemory> = Object.freeze({
  mouth: 'closed',
  previousMouth: 'closed',
  changedAtMs: 0,
  openedAtMs: null,
  quietSinceMs: null,
  syllableCount: 0,
  amplitudeBand: 0,
  lastAmp: 0,
  peakAmp: 0,
  peakArmed: false,
  lastAudioTimeMs: null,
  utteranceId: null,
})

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  if (value <= 0) return 0
  if (value >= 1) return 1
  return value
}

function sanitizeTimeMs(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0
}

function amplitudeBandFor(amp: number): number {
  if (amp < LIP_CLOSE_THRESHOLD) return 0
  if (amp < 0.125) return 1
  if (amp < 0.23) return 2
  if (amp < 0.36) return 3
  return 4
}

/**
 * Selects an amplitude-appropriate open mouth shape driven strictly by amplitude band
 * and syllableCount (incremented on speech onset / syllable peak) — never wall-clock modulo.
 */
function selectOpenMouth(band: number, syllableCount: number): NaturalFaceMouth {
  const parity = Math.abs(syllableCount) % 2
  if (band <= 1) return 'slight'
  if (band === 2) return parity === 1 ? 'ee' : 'oo'
  if (band === 3) return parity === 1 ? 'oh' : 'ee'
  return 'ah'
}

function safeAmplitudeAt(signal: UtteranceTimingSignal, tMs: number): number {
  try {
    return clamp01(signal.getAmplitudeAt(tMs))
  } catch {
    return 0
  }
}

function safeAudioTimeMs(signal: UtteranceTimingSignal): number {
  try {
    return sanitizeTimeMs(signal.getAudioTimeMs())
  } catch {
    return 0
  }
}

function closedResult(
  prevMouth: NaturalFaceMouth,
  audioTimeMs: number,
  utteranceId: string | null,
  lastAudioTimeMs: number | null,
): { sample: NaturalLipSample; memory: NaturalLipMemory; changed: boolean } {
  const memory: NaturalLipMemory = {
    mouth: 'closed',
    previousMouth: 'closed',
    changedAtMs: audioTimeMs,
    openedAtMs: null,
    quietSinceMs: null,
    syllableCount: 0,
    amplitudeBand: 0,
    lastAmp: 0,
    peakAmp: 0,
    peakArmed: false,
    lastAudioTimeMs,
    utteranceId,
  }
  return {
    sample: { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 },
    memory,
    changed: prevMouth !== 'closed',
  }
}

export interface NaturalLipStepInput {
  speaking: boolean
  reduced?: boolean
  nowMs: number
  level: number
  signal?: UtteranceTimingSignal | null
}

export interface NaturalLipStepResult {
  sample: NaturalLipSample
  memory: NaturalLipMemory
  changed: boolean
}

/**
 * Advances the natural lip-sync state by one render frame.
 * - Zero fixed 20 Hz clock loop; never opens during silence.
 * - Consumes OWNER-G's G-N2 UtteranceTimingSignal when active, with clean fallback to `input.level`.
 */
export function stepNaturalLipSync(
  input: NaturalLipStepInput,
  memory: NaturalLipMemory = NATURAL_LIP_REST,
): NaturalLipStepResult {
  const signal = input.signal ?? null
  const hasActiveSignal = Boolean(signal && signal.active)

  // Hard silence gates: not speaking, reduced motion, or an inactive G-N2 signal -> immediate "closed".
  if (!input.speaking || input.reduced || (signal !== null && !signal.active)) {
    const tMs = sanitizeTimeMs(input.nowMs)
    return closedResult(memory.mouth, tMs, signal ? signal.utteranceId : null, null)
  }

  const audioTimeMs = hasActiveSignal ? safeAudioTimeMs(signal!) : sanitizeTimeMs(input.nowMs)
  const utteranceId = hasActiveSignal ? signal!.utteranceId : null

  // Reset cleanly whenever utteranceId changes or the audio clock seeks backward.
  const utteranceChanged =
    hasActiveSignal && memory.utteranceId !== null && memory.utteranceId !== utteranceId
  const clockWentBackward =
    memory.lastAudioTimeMs !== null && audioTimeMs + 1e-6 < memory.lastAudioTimeMs
  if (utteranceChanged || clockWentBackward) {
    return closedResult(memory.mouth, audioTimeMs, utteranceId, audioTimeMs)
  }

  // Compute amplitude from G-N2 timing signal (short lookahead window) or direct level fallback.
  let amp: number
  let onsetReady: boolean
  let closeSignalAmp: number
  let confirmedLookaheadSilenceMs = 0

  if (hasActiveSignal) {
    const pastDuration =
      Number.isFinite(signal!.durationMs) && signal!.durationMs > 0 && audioTimeMs >= signal!.durationMs
    if (pastDuration) {
      amp = 0
      onsetReady = false
      closeSignalAmp = 0
      confirmedLookaheadSilenceMs = 45
    } else {
      const currentAmp = safeAmplitudeAt(signal!, audioTimeMs)
      const nearAmp = safeAmplitudeAt(signal!, audioTimeMs + 10)
      const aheadAmp = safeAmplitudeAt(signal!, audioTimeMs + LIP_LOOKAHEAD_MS)
      const farAmp = safeAmplitudeAt(signal!, audioTimeMs + 45)
      amp = clamp01((nearAmp + aheadAmp + farAmp) / 3)
      // Require energy at present or within 10 ms to open so pre-speech silence stays closed
      // while onset aligns within <= 20 ms of the audible burst.
      onsetReady = currentAmp >= LIP_CLOSE_THRESHOLD * 0.5 || nearAmp >= LIP_OPEN_THRESHOLD
      // Lookahead pause detector: stays open across brief (< 35 ms) intra-word dips,
      // and closes cleanly within ~0-20 ms of an actual pause onset.
      closeSignalAmp = clamp01((aheadAmp + farAmp) / 2)
      if (
        currentAmp < LIP_CLOSE_THRESHOLD &&
        nearAmp < LIP_CLOSE_THRESHOLD &&
        aheadAmp < LIP_CLOSE_THRESHOLD &&
        farAmp < LIP_CLOSE_THRESHOLD
      ) {
        // The entire [audioTimeMs, audioTimeMs + 45 ms] window is confirmed silent.
        confirmedLookaheadSilenceMs = 45
      }
    }
  } else {
    const rawLevel = clamp01(input.level)
    amp = rawLevel < LIP_CLOSE_THRESHOLD ? rawLevel : clamp01(rawLevel * 1.65)
    onsetReady = true
    closeSignalAmp = rawLevel
  }

  let nextMouth: NaturalFaceMouth = memory.mouth
  let nextPreviousMouth: NaturalFaceMouth = memory.previousMouth
  let nextChangedAtMs: number = memory.changedAtMs
  let nextOpenedAtMs: number | null = memory.openedAtMs
  let nextQuietSinceMs: number | null = memory.quietSinceMs
  let nextSyllableCount: number = memory.syllableCount
  let nextBand: number = memory.amplitudeBand
  let nextPeakAmp: number = memory.peakAmp
  let nextPeakArmed: boolean = memory.peakArmed

  if (memory.mouth === 'closed') {
    if (amp >= LIP_OPEN_THRESHOLD && onsetReady) {
      nextSyllableCount = memory.syllableCount + 1
      nextBand = Math.max(1, amplitudeBandFor(amp))
      nextPreviousMouth = 'closed'
      nextMouth = selectOpenMouth(nextBand, nextSyllableCount)
      nextChangedAtMs = audioTimeMs
      nextOpenedAtMs = audioTimeMs
      nextQuietSinceMs = null
      nextPeakAmp = amp
      nextPeakArmed = false
    } else {
      nextQuietSinceMs = null
      nextOpenedAtMs = null
      nextBand = 0
      nextPeakAmp = 0
      nextPeakArmed = false
    }
  } else {
    // Currently open.
    const isQuiet = closeSignalAmp < LIP_CLOSE_THRESHOLD
    if (isQuiet) {
      let quietStart = memory.quietSinceMs
      if (quietStart === null) {
        if (
          memory.lastAudioTimeMs !== null &&
          audioTimeMs > memory.lastAudioTimeMs &&
          memory.lastAmp >= LIP_CLOSE_THRESHOLD
        ) {
          const denom = memory.lastAmp - closeSignalAmp
          const frac = denom > 1e-6 ? clamp01((memory.lastAmp - LIP_CLOSE_THRESHOLD) / denom) : 1
          quietStart = memory.lastAudioTimeMs + frac * (audioTimeMs - memory.lastAudioTimeMs)
        } else {
          quietStart = audioTimeMs
        }
      }
      nextQuietSinceMs = quietStart
      const quietDurationMs = Math.max(audioTimeMs - quietStart, confirmedLookaheadSilenceMs)
      const openDurationMs = audioTimeMs - (memory.openedAtMs ?? memory.changedAtMs)
      // Adaptive-knee release: deep silence (< 35% of close threshold) releases at 0.5 * LIP_SILENCE_CLOSE_MS
      // so level-only fallback still closes within 1-2 frames, while near-threshold tails hold the full 35 ms.
      const requiredQuietMs =
        closeSignalAmp < LIP_CLOSE_THRESHOLD * 0.35 ? LIP_SILENCE_CLOSE_MS * 0.5 : LIP_SILENCE_CLOSE_MS
      if (quietDurationMs >= requiredQuietMs && openDurationMs >= LIP_MIN_OPEN_MS) {
        nextPreviousMouth = memory.mouth
        nextMouth = 'closed'
        nextChangedAtMs = audioTimeMs
        nextOpenedAtMs = null
        nextQuietSinceMs = null
        nextBand = 0
        nextPeakAmp = 0
        nextPeakArmed = false
      }
    } else {
      // Audible speech continues: clear silence timer and detect syllable peaks / band shifts.
      nextQuietSinceMs = null
      if (amp > nextPeakAmp) {
        nextPeakAmp = amp
      }
      if (amp < nextPeakAmp - 0.08) {
        nextPeakArmed = true
      }
      let syllablePeak = false
      if (nextPeakArmed && amp > memory.lastAmp + 0.035 && amp >= 0.14) {
        syllablePeak = true
        nextSyllableCount = memory.syllableCount + 1
        nextPeakAmp = amp
        nextPeakArmed = false
      }

      const candidateBand = Math.max(1, amplitudeBandFor(amp))
      const bandChanged = candidateBand !== memory.amplitudeBand
      const holdElapsedMs = audioTimeMs - memory.changedAtMs

      if (holdElapsedMs >= LIP_MIN_HOLD_MS && (bandChanged || syllablePeak)) {
        const candidateMouth = selectOpenMouth(candidateBand, nextSyllableCount)
        nextBand = candidateBand
        if (candidateMouth !== memory.mouth) {
          nextPreviousMouth = memory.mouth
          nextMouth = candidateMouth
          nextChangedAtMs = audioTimeMs
        }
      }
    }
  }

  const nextMemory: NaturalLipMemory = {
    mouth: nextMouth,
    previousMouth: nextPreviousMouth,
    changedAtMs: nextChangedAtMs,
    openedAtMs: nextOpenedAtMs,
    quietSinceMs: nextQuietSinceMs,
    syllableCount: nextSyllableCount,
    amplitudeBand: nextBand,
    lastAmp: amp,
    peakAmp: nextPeakAmp,
    peakArmed: nextPeakArmed,
    lastAudioTimeMs: audioTimeMs,
    utteranceId,
  }

  const mouthMix =
    nextMemory.previousMouth === nextMemory.mouth
      ? 1
      : clamp01((audioTimeMs - nextMemory.changedAtMs) / LIP_FADE_MS)

  return {
    sample: {
      mouth: nextMemory.mouth,
      previousMouth: nextMemory.previousMouth,
      mouthMix,
    },
    memory: nextMemory,
    changed: nextMemory.mouth !== memory.mouth,
  }
}

/**
 * Maps a NaturalLipSample to a talk-clip frame index for v1/compat packs:
 * - Standard 8+/9-viseme bird layout ['closed','slight','ah','ee','oh','oo','fv','mbp','smile']:
 *   maps every mouth shape directly to its true viseme index (never mapping 'ah' to index 8 'smile').
 * - Shorter clips (< 8 frames): 'closed' -> 0, 'slight'/'fv'/'mbp' -> 1, 'ee'/'oh'/'oo' -> mid, 'ah' -> open.
 */
export function naturalTalkFrameIndex(sample: NaturalLipSample, frameCount: number): number {
  if (!Number.isFinite(frameCount) || frameCount <= 1) return 0
  const count = Math.floor(frameCount)
  const maxIndex = count - 1
  if (count >= 8) {
    switch (sample.mouth) {
      case 'closed':
        return 0
      case 'slight':
        return 1
      case 'ah':
        return 2
      case 'ee':
        return 3
      case 'oh':
        return 4
      case 'oo':
        return 5
      case 'fv':
        return 6
      case 'mbp':
        return 7
      default:
        return 0
    }
  }
  switch (sample.mouth) {
    case 'closed':
      return 0
    case 'slight':
    case 'fv':
    case 'mbp':
      return Math.min(1, maxIndex)
    case 'ee':
    case 'oh':
    case 'oo':
      return Math.min(maxIndex, Math.max(1, Math.floor(count / 2)))
    case 'ah':
      return maxIndex
    default:
      return 0
  }
}
