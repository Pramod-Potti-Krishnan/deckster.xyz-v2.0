// COMP-1 Companion Call Menu (CC-2), In-Call Clickable QuestionCard (CC-3), and /settings/account link (Rule 5).
// Strictly gated behind NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED (default OFF).
// Pure module with zero runtime imports so it can be loaded in any offline unit test or browser context.

import type { QuestionSet } from '@/types/mdc'

export const STUDIO_VOICE_CALL_CC_FLAG = 'NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED' as const

export function isStudioVoiceCallCcEnabled(raw: unknown = process.env.NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED): boolean {
  return raw === 'true'
}

export const STUDIO_VOICE_CALL_CC_ENABLED = isStudioVoiceCallCcEnabled()

export type VoiceCallRoom = 'studio' | 'library' | 'city' | 'plain'

export const DEFAULT_VOICE_CALL_ROOM: VoiceCallRoom = 'studio'

export const VOICE_CALL_ROOM_STORAGE_KEY = 'deckster.voiceCall.background.v1' as const

export const VOICE_CALL_ROOMS: readonly { readonly id: VoiceCallRoom; readonly label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'library', label: 'Library' },
  { id: 'city', label: 'City' },
  { id: 'plain', label: 'Plain' },
]

export interface VoiceCallMenuVoice {
  readonly id: 'ava' | 'andrew' | 'alloy'
  readonly name: string
  readonly trait: string
}

export const VOICE_CALL_MENU_VOICES: readonly VoiceCallMenuVoice[] = [
  { id: 'ava', name: 'Ava', trait: 'Bright' },
  { id: 'andrew', name: 'Andrew', trait: 'Lower' },
  { id: 'alloy', name: 'Alloy', trait: 'Warm' },
]

export function isVoiceCallRoom(raw: unknown): raw is VoiceCallRoom {
  return raw === 'studio' || raw === 'library' || raw === 'city' || raw === 'plain'
}

export function readVoiceCallRoom(storage?: Pick<Storage, 'getItem'> | null): VoiceCallRoom {
  try {
    const raw = storage?.getItem(VOICE_CALL_ROOM_STORAGE_KEY)
    return isVoiceCallRoom(raw) ? raw : DEFAULT_VOICE_CALL_ROOM
  } catch {
    return DEFAULT_VOICE_CALL_ROOM
  }
}

export function writeVoiceCallRoom(
  storage: Pick<Storage, 'setItem'> | null | undefined,
  room: VoiceCallRoom,
): void {
  if (!isVoiceCallRoom(room)) return
  try {
    storage?.setItem(VOICE_CALL_ROOM_STORAGE_KEY, room)
  } catch {
    /* ignore blocked storage */
  }
}

// ---------------------------------------------------------------------------
// CC-3: In-call clickable QuestionCard helpers
// ---------------------------------------------------------------------------

export const QUESTION_CARD_SHORT_PROMPT = 'Please answer the questions below.'

export interface CallQuestionAction {
  label: string
  value: string
  primary: boolean
  requires_input: boolean
}

export interface ActiveCallQuestion {
  messageId: string
  timestamp: unknown
  answerKey: string
  promptText: string
  questionSet: QuestionSet
  actions: CallQuestionAction[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function extractQuestionSetFromFrame(
  frame: unknown,
  answerKeyFn?: (args: { message_id: string; timestamp?: unknown }) => string,
): ActiveCallQuestion | null {
  if (!isRecord(frame) || frame.type !== 'action_request') return null
  const messageId = typeof frame.message_id === 'string' && frame.message_id.trim() ? frame.message_id.trim() : null
  if (!messageId) return null
  const payload = isRecord(frame.payload) ? frame.payload : null
  if (!payload) return null
  const rawSet = isRecord(payload.question_set) ? payload.question_set : null
  if (!rawSet || !Array.isArray(rawSet.questions) || rawSet.questions.length === 0) return null

  const questions: QuestionSet['questions'] = []
  for (const item of rawSet.questions) {
    if (!isRecord(item)) continue
    const qid = typeof item.id === 'string' && item.id.trim() ? item.id.trim() : null
    const qtext = typeof item.text === 'string' && item.text.trim() ? item.text.trim() : null
    if (!qid || !qtext) continue
    const suggestions: { label: string; recommended?: boolean }[] = []
    if (Array.isArray(item.suggestions)) {
      for (const s of item.suggestions) {
        if (!isRecord(s) || typeof s.label !== 'string' || !s.label.trim()) continue
        suggestions.push(s.recommended ? { label: s.label.trim(), recommended: true } : { label: s.label.trim() })
      }
    }
    questions.push({
      id: qid,
      text: qtext,
      suggestions,
      allow_free_text: item.allow_free_text !== false,
    })
  }
  if (questions.length === 0) return null

  const actions: CallQuestionAction[] = []
  if (Array.isArray(payload.actions)) {
    for (const a of payload.actions) {
      if (!isRecord(a) || typeof a.label !== 'string' || typeof a.value !== 'string') continue
      actions.push({
        label: a.label,
        value: a.value,
        primary: Boolean(a.primary),
        requires_input: Boolean(a.requires_input),
      })
    }
  }

  const promptText =
    typeof payload.prompt_text === 'string' && payload.prompt_text.trim()
      ? payload.prompt_text.trim()
      : typeof rawSet.intro === 'string' && rawSet.intro.trim()
        ? rawSet.intro.trim()
        : QUESTION_CARD_SHORT_PROMPT

  const questionSet: QuestionSet = {
    id: typeof rawSet.id === 'string' && rawSet.id.trim() ? rawSet.id.trim() : messageId,
    intro: typeof rawSet.intro === 'string' ? rawSet.intro : null,
    questions,
  }

  const timestamp = frame.timestamp
  const answerKey = answerKeyFn ? answerKeyFn({ message_id: messageId, timestamp }) : messageId

  return {
    messageId,
    timestamp,
    answerKey,
    promptText,
    questionSet,
    actions,
  }
}

export function formatQuestionSetForSpeech(questionSet: QuestionSet): string {
  if (!questionSet || !Array.isArray(questionSet.questions) || questionSet.questions.length === 0) return ''
  const parts: string[] = []
  questionSet.questions.forEach((q, idx) => {
    const cleanQ = q.text.trim().replace(/\s+/g, ' ')
    if (!cleanQ) return
    const qLine = questionSet.questions.length > 1 ? `Question ${idx + 1}: ${cleanQ}` : cleanQ
    const opts = (q.suggestions ?? []).map(s => s.label.trim()).filter(Boolean)
    if (opts.length > 0) {
      const ending = /[.?!]$/.test(qLine) ? qLine : `${qLine}.`
      parts.push(`${ending} Options: ${opts.join(', ')}.`)
    } else {
      parts.push(/[.?!]$/.test(qLine) ? qLine : `${qLine}.`)
    }
  })
  return parts.join(' ')
}

const READ_ALOUD_CORE_PHRASES = new Set([
  'read them',
  'read them aloud',
  'read them out',
  'read them out loud',
  'read the questions',
  'read the questions aloud',
  'read the questions out',
  'read the questions out loud',
  'read questions',
  'read questions aloud',
  'read aloud',
  'read it aloud',
  'read it out loud',
  'read those',
  'read those aloud',
  'read those out',
  'read those out loud',
  'what are the questions',
])

export function isReadQuestionsAloudCommand(text: string): boolean {
  if (typeof text !== 'string') return false
  let norm = text
    .toLowerCase()
    .replace(/[?.!,;:'"“”‘’()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!norm) return false
  // Strip optional polite prefixes/suffixes without matching general sentences about reading.
  norm = norm
    .replace(/^(please|can you please|could you please|would you please|can you|could you|would you)\s+/, '')
    .replace(/\s+(please|for me|to me)$/, '')
    .replace(/\s+(please|for me|to me)$/, '')
    .trim()
  return READ_ALOUD_CORE_PHRASES.has(norm)
}

// ---------------------------------------------------------------------------
// Bridge between Builder's answer-submission handler and useStudioVoiceCall
// (avoids modifying the // VOICE-CALL hook call line in app/builder/page.tsx).
// ---------------------------------------------------------------------------

export type VoiceCallAnswerSubmitter = (
  text: string,
  displayText?: string,
  answerKey?: string,
) => Promise<boolean> | boolean | Promise<void> | void

let currentAnswerSubmitter: VoiceCallAnswerSubmitter | null = null

export function setVoiceCallAnswerSubmitter(fn: VoiceCallAnswerSubmitter | null): void {
  currentAnswerSubmitter = fn
}

export function getVoiceCallAnswerSubmitter(): VoiceCallAnswerSubmitter | null {
  return currentAnswerSubmitter
}
