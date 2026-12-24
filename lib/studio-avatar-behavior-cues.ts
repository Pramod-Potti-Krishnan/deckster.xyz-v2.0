import type { HumanBehaviorPlaybackSample, HumanHandKind } from './avatar-human-behavior'
import { actionsFromFrame } from './studio-voice-call-ui'

type AuthoredCue = {
  head: unknown
  hands: unknown
  brows: unknown
  contextualHands?: { kind: HumanHandKind; id: string; spanMs: number; emphasis?: true }
}

export type QueuedAvatarBehavior = {
  cue: AuthoredCue
  sequence: number
  preRollUntil?: number
  /** Set once by the playback owner when the semantic prefix is supported. */
  streamedStartMs?: number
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
  /\b(?:one option|one way|another option|another approach|another way) (?:is|would be|could be|would)\b/iu,
  /\b(?:you (?:might|could|can)|i(?: would|['’]d)) (?:open|lead|begin|start|show|compare|try|use|focus)\b/iu,
]
const greeting = /^(?:(?:hello|hi|hey)(?:[,.!]| everyone\b| there\b)|welcome (?:back|everyone|to)\b|good (?:morning|afternoon|evening)\b)/iu
const asksForInput = /(?:^|[,;:]\s*)(?:what (?:would you like|is your|are you)|which (?:would you|of (?:these|the)|\p{L}+ would you)|who (?:is|will be) (?:your|the) audience|would you (?:like|prefer)|could you (?:tell|share|choose))\b.*\?$/iu

function contextualCue(text: string, index: number): AuthoredCue | null {
  if (index === 0 && greeting.test(text)) {
    return {
      head: { kind: 'greeting', startMs: 10, endMs: 370 }, hands: [], brows: [],
      contextualHands: { kind: 'welcome', id: 'reply-welcome', spanMs: 950 },
    }
  }
  const emphasis = !presentationOpeners.some(pattern => pattern.test(text)) && !asksForInput.test(text)
  if (emphasis && (text.endsWith('?') || text.length < 72 || text.split(/\s+/u).length < 13)) return null
  return {
    head: null, hands: [], brows: [],
    // The authored ease holds the rest cel for ~20–26% of a hand cue. At the
    // existing 1.4s ceiling a complete beat gives about 1.05s of visible motion.
    contextualHands: { kind: 'present', id: `reply-present-${index}`, spanMs: 1400, ...(emphasis ? { emphasis: true } : {}) },
  }
}

/** The call hands the floor to the user when it introduces or reads a question set. */
export function questionHandoffCues(chunks: readonly string[]): ReadonlyMap<number, AuthoredCue> {
  return new Map(chunks.length ? [[0, {
    head: null, hands: [], brows: [],
    contextualHands: { kind: 'present', id: 'offer-questions', spanMs: 900 },
  }]] : [])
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
    hands: phase === 'speech' ? handCues(item.cue, durationMs, item.streamedStartMs) : [],
    brows: phase === 'speech' ? item.cue.brows : [],
  }
  return { identity, plan }
}

function handCues(cue: AuthoredCue, durationMs: number, streamedStartMs?: number) {
  if (!cue.contextualHands) return cue.hands
  const { kind, id, spanMs, emphasis } = cue.contextualHands
  const spokenEnd = durationMs - 120
  // Put an explanation beat inside the line. Invitations and explicit options start earlier.
  const startMs = streamedStartMs ?? (emphasis ? Math.max(160, Math.min(Math.round(durationMs * .25), spokenEnd - spanMs)) : 160)
  const endMs = Math.min(startMs + spanMs, spokenEnd)
  if (endMs - startMs < (streamedStartMs === undefined ? 520 : 800)) return []
  return [{ id, kind, startMs, peakMs: Math.round((startMs + endMs) / 2), endMs }]
}


/** One-shot admission on an arrived, still matching phrase. Future words and
 * estimated part duration must not trigger a gesture on their own. */
export function bindStreamingBeat(
  queued: QueuedAvatarBehavior, sentence: string, received: string, positionMs: number, bufferedThroughMs: number, complete = true,
) {
  const prefix = received.trim()
  if (!prefix || !sentence.startsWith(prefix)) return
  if (queued.cue.contextualHands) {
    const { id } = queued.cue.contextualHands
    if (id.startsWith('reply-') && !contextualCue(prefix, 0)) {
      // A confirmed explanation is often longer than the streaming lookahead.
      // Keep the queued sentence-level classification, but demand an actual
      // matching, complete phrase before triggering an emphasis beat.
      const words = prefix.split(/\s+/u)
      const supported = queued.cue.contextualHands.emphasis && words.length >= 6
        && !prefix.endsWith('?') && (/[,:;.]$/u.test(prefix) || words.length >= 8)
      if (!supported) return
    }
    if (id.startsWith('offer-') && prefix.split(/\s+/u).length < 3) return
    const startMs = Math.max(160, positionMs + 20)
    // Confirm the whole rise before admission. An unfinished part can carry
    // the easing tail into its next packet. Only heard samples advance it.
    if (bufferedThroughMs - startMs < 920) return
    const end = startMs + queued.cue.contextualHands.spanMs + 120
    return bindAvatarBehavior({ ...queued, streamedStartMs: startMs }, 'speech', complete ? Math.min(bufferedThroughMs, end) : end)
  }
  // Authored tracks require an exact matching phrase and audio support.
  if (prefix !== sentence.trim() || !Array.isArray(queued.cue.hands)) return
  if (queued.cue.hands.some(beat => !record(beat) || typeof beat.startMs !== 'number' || beat.startMs < positionMs
    || typeof beat.endMs !== 'number' || beat.endMs > bufferedThroughMs)) return
  return bindAvatarBehavior(queued, 'speech', bufferedThroughMs)
}
