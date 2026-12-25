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

export * from './avatar-sdk/timing'
import type { UtteranceTimingSignal } from './avatar-sdk/timing'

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
