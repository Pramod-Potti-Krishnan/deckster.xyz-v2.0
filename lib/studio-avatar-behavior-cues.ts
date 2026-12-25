import { actionsFromFrame } from './studio-voice-call-ui'
import { contextualCue, type AuthoredCue } from './avatar-sdk/cues'
export * from './avatar-sdk/cues'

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
          contextualHands: { kind: 'present', id: 'offer-options', spanMs: 900 },
        })
      }
    }
    if (frame.type === 'chat_message' && frame.payload.ephemeral !== true) {
      for (const [index, chunk] of chunks.entries()) {
        const cue = contextualCue(chunk.trim(), index)
        if (!cue) continue
        cues.set(index, cue)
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
