import type { HumanBehaviorPlaybackSample } from './avatar-human-behavior'
import { actionsFromFrame } from './studio-voice-call-ui'

type AuthoredCue = {
  head: unknown
  hands: unknown
  brows: unknown
  presentsOptions?: true
}

export type QueuedAvatarBehavior = {
  cue: AuthoredCue
  sequence: number
  preRollUntil?: number
}

/** An optional Director extension. Only intact, ordered cues for the exact speech chunks are admitted. */
export function readAvatarBehaviorCues(frame: unknown, chunks: readonly string[]): ReadonlyMap<number, AuthoredCue> {
  const cues = new Map<number, AuthoredCue>()
  if (!record(frame) || frame.role !== 'assistant'
    || (frame.type !== 'chat_message' && frame.type !== 'action_request') || !record(frame.payload)) return cues
  const extension = frame.payload.avatar_behavior
  if (extension === undefined) {
    // The assistant is presenting a real choice card. Its structured options, not its prose, supply the gesture intent.
    if (frame.type === 'action_request' && chunks.length
      && typeof frame.payload.prompt_text === 'string' && frame.payload.prompt_text.trim()
      && frame.payload.question_set === undefined) {
      const choices = actionsFromFrame(frame)?.filter(action => !action.requires_input) ?? []
      if (new Set(choices.map(action => action.value.trim()).filter(Boolean)).size >= 2) {
        cues.set(0, { head: null, hands: [], brows: [], presentsOptions: true })
      }
    }
    return cues
  }
  if (!record(extension) || extension.schema !== 1 || !Array.isArray(extension.items)
    || extension.items.length > chunks.length) return cues

  let previous = -1
  for (const item of extension.items) {
    if (!record(item) || typeof item.index !== 'number' || !Number.isSafeInteger(item.index)
      || item.index <= previous || item.index >= chunks.length || item.text !== chunks[item.index]) return new Map()
    previous = item.index
    cues.set(item.index, {
      head: item.index === 0 ? item.head : null,
      hands: item.hands,
      brows: item.brows,
    })
  }
  return cues
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function bindAvatarBehavior(
  item: QueuedAvatarBehavior,
  phase: 'pre-speech' | 'speech',
  durationMs: number,
  preRollMs = 0,
): Omit<HumanBehaviorPlaybackSample, 'clock'> {
  const identity = {
    turnId: `reply-${item.sequence}`,
    epoch: item.sequence * 2 + (phase === 'speech' ? 1 : 0),
    durationMs,
  }
  const plan = {
    schema: 1,
    ...identity,
    preRollMs,
    head: phase === 'pre-speech' ? item.cue.head : null,
    hands: phase === 'speech' ? handCues(item.cue, durationMs) : [],
    brows: phase === 'speech' ? item.cue.brows : [],
  }
  return { identity, plan }
}

function handCues(cue: AuthoredCue, durationMs: number) {
  if (!cue.presentsOptions) return cue.hands
  // Fit one desk-to-desk beat inside the first spoken chunk and leave its end at rest.
  const startMs = 160
  const endMs = Math.min(1060, durationMs - 120)
  if (endMs - startMs < 520) return []
  return [{ id: 'offer-options', kind: 'present', startMs, peakMs: Math.round((startMs + endMs) / 2), endMs }]
}
