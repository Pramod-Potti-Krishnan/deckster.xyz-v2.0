import { createHumanArticulationClient } from './studio-human-articulation'
import { createUtteranceTimingSignal, extractAmplitudeEnvelope, type UtteranceTimingSignal } from './studio-voice-timing'
import { bindAvatarBehavior, readAvatarBehaviorCues } from './studio-avatar-behavior-cues'
import type { HumanBehaviorPlaybackSample } from './avatar-human-behavior'

/** Prepared deck narration uses the decoded local recording and the call's V2 worker. */
export async function prepareDeckRecording(
  media: HTMLMediaElement, recording: Blob, text: string, turn: number, signal: AbortSignal,
) {
  const client = createHumanArticulationClient()
  const decoder = new AudioContext({ sampleRate: 24000 })
  try {
    client.warm()
    const data = await decoder.decodeAudioData(await recording.arrayBuffer())
    signal.throwIfAborted()
    const pcm = data.getChannelData(0)
    const envelope = extractAmplitudeEnvelope(pcm, data.sampleRate)
    const plan = await client.plan(text, pcm, data.sampleRate, signal)
    signal.throwIfAborted()
    const timeMs = () => media.currentTime * 1000
    const timing = createUtteranceTimingSignal({
      ...envelope, utteranceId:'deck-' + turn, getAudioTimeMs:timeMs,
      isActive:()=>!signal.aborted && !media.paused && !media.ended && !media.seeking && media.readyState >= 2,
    })
    timing.mediaTimeSec = () => media.currentTime
    timing.speechMode = plan ? 'aligned' : 'level'
    if (plan) timing.articulationPlan = plan
    const cue = readAvatarBehaviorCues({
      role:'assistant', type:'chat_message', payload:{spoken:text},
    }, [text]).get(0)
    return { timing, cue }
  } finally {
    client.stop()
    if (decoder.state !== 'closed') void decoder.close()
  }
}

export interface DeckMediaTrack {
  playing: boolean
  toggle: () => void
  getTimingSignal: () => UtteranceTimingSignal | null
  getHumanCallBehavior: () => HumanBehaviorPlaybackSample | null
}

export function deckGestures(recording: Awaited<ReturnType<typeof prepareDeckRecording>>, sequence: number) {
  const { timing, cue } = recording
  const bound = cue && bindAvatarBehavior({ cue, sequence }, 'speech', Math.floor(timing.durationMs))
  return (): HumanBehaviorPlaybackSample | null => {
    if (!bound || !timing.active) return null
    return {
      ...bound,
      clock:{ phase:'speech',positionMs:Math.floor(timing.getAudioTimeMs()) },
    }
  }
}
