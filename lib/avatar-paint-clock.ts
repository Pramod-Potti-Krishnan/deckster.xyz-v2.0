import type { UtteranceTimingSignal } from './studio-voice-timing'

/** Capture the audible media cursor exactly once for a paint, including during seeks. */
export function paintClock(source: UtteranceTimingSignal | null): UtteranceTimingSignal | null {
  if (!source?.active) return null
  const at = source.getAudioTimeMs()
  if (!Number.isFinite(at) || at < 0) return null
  const level = source.getAmplitudeAt(at)
  // Capture only values needed by the painter. Reading unrelated diagnostic getters
  // can update stream degradation counters and shouldn't happen at paint frequency.
  return {
    active: true, utteranceId: source.utteranceId, frames: source.frames,
    sampleIntervalMs: source.sampleIntervalMs, durationMs: source.durationMs,
    speechMode: source.speechMode, stream: source.stream, articulationPlan: source.articulationPlan,
    speechShapes: source.speechShapes, isSilentAt: source.isSilentAt,
    getAudioTimeMs: () => at, mediaTimeSec: source.mediaTimeSec ? () => at / 1000 : undefined,
    getAmplitudeAt: ms => ms === at ? level : source.getAmplitudeAt(ms),
  }
}

/** A quiet vowel should never hang open over a pause. Preserve the contact and
 * its audible release. Don't flash the rest image for a single internal dip. */
export function restAtSilence(signal: UtteranceTimingSignal, ms: number): boolean {
  if (!signal.isSilentAt?.(ms)) return false
  const events = signal.articulationPlan?.events
  if (events) {
    let low = 0, high = events.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (events[mid]!.atMs <= ms) low = mid + 1
      else high = mid
    }
    const cue = events[low - 1]
    if (cue?.kind === 'contact') {
      // M/B/P is already closed. Preserve an actual F/V contact but never carry
      // the lip pose indefinitely if the sentence ends before a release.
      if (ms <= cue.soundToMs && (cue.shape === 'mbp' || ms - cue.atMs < 42)) return false
    }
    if (cue?.kind === 'release' && ms < cue.soundToMs + 42 && signal.isSilentAt(cue.soundToMs) === false) return false
  }
  // An isolated sub-frame trough between two voiced neighbours is not a pause.
  return ms < 20 || ms + 20 >= signal.durationMs ||
    signal.isSilentAt(ms - 20) || signal.isSilentAt(ms + 20)
}
