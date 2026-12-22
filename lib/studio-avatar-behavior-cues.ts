import type { HumanBehaviorPlaybackSample, HumanHandKind } from './avatar-human-behavior'
import { actionsFromFrame } from './studio-voice-call-ui'

type AuthoredCue = {
  head: unknown
  hands: unknown
  brows: unknown
  contextualHands?: { kind: HumanHandKind; id: string; maxEndMs: number }
}

export type QueuedAvatarBehavior = {
  cue: AuthoredCue
  sequence: number
  preRollUntil?: number
}

const presentationOpeners = [
  // Explicit alternatives or a sequence of steps.
  /^(?:here are|(?:we|you) have|there are)\s+(?:two|three|four|[2-4]|several|some|a (?:few|couple of))\s+(?:\p{L}+\s+){0,2}(?:options|ways|approaches|choices|steps|alternatives)\b/iu,
  /^you can (?:either|choose between)\b/iu,
  /^(?:first|second|third|next|finally)[,:]\s+\p{L}/iu,
  /^(?:the )?(?:one|another|first|second|third|next|final) (?:option|approach|step|way|choice) (?:is|would be|could be)\b/iu,
  /^(?:option|step) (?:one|two|three|four|[1-4])(?:[,:]| (?:is|would be|could be)\b)/iu,
  // A specific recommendation, including a proposed way to start.
  /^(?:i(?: would|['’]d)? (?:suggest|recommend)|my recommendation is|the best next step is)\s+(?!against\b|nothing\b)\p{L}/iu,
  /^(?:i(?: would|['’]d)|you (?:can|could)|let['’]s) (?:start|begin) (?:by|with)\b/iu,
  /^(?:we could|maybe we should) (?:move|replace|start|begin|use|try|add|show|lead|focus|compare|test)\b/iu,
]
const greeting = /^(?:(?:hello|hi|hey)(?:[,.!]| everyone\b| there\b)|welcome (?:back|everyone|to)\b|good (?:morning|afternoon|evening)\b)/iu

function contextualHandKind(text: string, index: number): HumanHandKind | null {
  if (presentationOpeners.some(pattern => pattern.test(text))) return 'present'
  if (index === 0 && greeting.test(text)) return 'welcome'
  return null
}

/** Explicit Director cues keep precedence. Otherwise use structured choices or the intent of the words spoken aloud. */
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
        cues.set(0, {
          head: null, hands: [], brows: [],
          contextualHands: { kind: 'present', id: 'offer-options', maxEndMs: 1060 },
        })
      }
    }
    if (frame.type === 'chat_message' && frame.payload.ephemeral !== true) {
      for (const [index, chunk] of chunks.entries()) {
        const kind = contextualHandKind(chunk.trim(), index)
        if (!kind) continue
        cues.set(index, {
          head: null, hands: [], brows: [],
          contextualHands: { kind, id: `reply-${kind}-${index}`, maxEndMs: 1280 },
        })
        if (cues.size === 3) break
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
  if (!cue.contextualHands) return cue.hands
  const { kind, id, maxEndMs } = cue.contextualHands
  // Contextual cues belong to the opening phrase. Use the actual media duration and leave a rest tail.
  const startMs = 160
  const endMs = Math.min(maxEndMs, durationMs - 120)
  if (endMs - startMs < 520) return []
  return [{ id, kind, startMs, peakMs: Math.round((startMs + endMs) / 2), endMs }]
}
