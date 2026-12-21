// PK-2012-L slice B (DECK-1, 21 Dec 2026, PK approved PROGRAM-HEART's design page for the Studio chat middle): the cards in the chat thread. Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2
// (exact "true", default off, Studio shell only; lib/studio-chat-v2.ts studioChatV2On). Off, nothing here is reached: every existing card file returns its old markup before any line of this change runs.
// Every line this change adds to an EXISTING file carries the marker CHAT-V2-MID-B (scripts/studio-chat-v2-mid-b-strip.mjs takes them out).
//
// R1  one card frame: 1 px line, 12 px corners, a 13 px heading with a 15 px line icon, 13.5 px body; neutral, amber (a spending check) or red (something failed), each status with an icon AND a word.
// R2  the main button first (Director's primary action, then the rest in the order sent). On the agent's failure card that puts "Keep what is built" before "Build the rest" (PK default 5).
// R7  line icons only (no star, tick or chart glyphs in text).
// R10 voice safety: an agent card or a card that carries an estimate never answers to a spoken "yes" (chatV2VoiceMayAnswer).
// U6  open questions: pills, "Recommended" as a line star AND the word, free text, "Send answers (n/m)"; no "Change" link.   U10 three actions, then "More" (a list; a sheet on a phone).
// U11 Undo: Ready, Undoing…, Undone, Couldn't undo, "A later change replaced this" (only the latest change can be undone).   U12 the whole-deck change card: neutral, per-slide ticks / crosses / dashes, counts, reasons.
// U13 the agent cards: "<Speed> build" when the speed is known (captured when the message was sent), else "Agent build"; High or Extra High that ran as Medium is named "Medium build".
// U14 job failures: the existing words, a red card, a clock for a timeout, Retry (plain, no cost) and Dismiss.   U15 recovery: an interrupted build "may not have finished"; Resume is pointed to only while a build is held.
// U4/U5 "Message not sent" in the same frame, with Dismiss.
// Pure: nothing here sends, stores or fetches.
import { CHAT_V2_SPEED_ROWS } from '@/lib/studio-chat-v2'
import { STUDIO_THINKING_LEVELS_DIRECT_LIVE, STUDIO_THINKING_LEVELS_DIRECT_PREVIEW, STUDIO_THINKING_LEVELS_ENABLED, STUDIO_THINKING_LEVELS_MAX_LIVE, bestIsLive, maxIsLive, type ThinkingFlags, type ThinkingLevel } from '@/lib/studio-thinking-levels'
import { isBulkEditConfirmFrame } from '@/lib/studio-bulk-edit-wire'

// ---- the words (one place, so a proof can read every string the cards can add; the cards' other words are the existing ones, unchanged) ----------------------------------------------------
export const CHAT_V2_CARD_WORDS = {
  more: 'More',
  moreLabel: 'More choices',
  close: 'Close',
  recommended: 'Recommended',
  askHeading: { questions: 'Quick questions', approval: 'Review your outline', plan: 'Approval needed', choice: 'Your input' },
  answeredCount: (n: number, m: number) => `${n} of ${m} answered`,
  sendAnswers: (n: number, m: number) => `Send answers${n > 0 ? ` (${n}/${m})` : ''}`,
  ownAnswer: 'Or type your own…',
  ownAnswerLabel: (question: string) => `Your own answer: ${question}`,
  moreQuestions: 'More questions appear as you answer. You can send the answers you have.',
  orAction: 'Or choose an action',
  approvalHint: 'About 3–5 minutes. You can stop anytime.',
  agentBuild: 'Agent build',
  speedBuild: (speed: string) => `${speed} build`,
  buildStopped: (heading: string) => `${heading} stopped`,
  spendingCheck: 'Spending check',
  statusStopped: 'Stopped',
  estimateNote: 'For your information: the build started when you pressed Send.',
  interruptedHeld: 'Your slides are safe, but the build may not have finished. Resume it from the bar below, or ask again in the message box.',
  interruptedBuilding: 'Your slides are safe, but the build may not have finished. Ask again in the message box.',
  dismiss: 'Dismiss',
  retry: 'Retry',
  retrying: 'Retrying…',
  slides: (n: number) => `${n} slide${n === 1 ? '' : 's'}`,
} as const

// ---- R2 + U10: the main button first, then three, then More --------------------------------------------------------------------------------------------------------------------------------------
/** The main (primary) actions first, the rest after them, each group in the order Director sent it. A new array; the input is not touched. */
export function chatV2MainFirst<T extends { primary?: boolean }>(actions: readonly T[]): T[] {
  return [...actions.filter(action => action.primary === true), ...actions.filter(action => action.primary !== true)]
}
/** Three shown, the rest behind "More" (U10). Three or fewer: all shown, no More. */
export function chatV2SplitActions<T>(items: readonly T[], max = 3): { shown: T[]; more: T[] } {
  return items.length <= max ? { shown: [...items], more: [] } : { shown: items.slice(0, max), more: items.slice(max) }
}

// ---- U13: the agent card heading -----------------------------------------------------------------------------------------------------------------------------------------------------------------
const FLAGS_NOW: ThinkingFlags = { levels: STUDIO_THINKING_LEVELS_ENABLED, direct: STUDIO_THINKING_LEVELS_DIRECT_PREVIEW, bestLive: STUDIO_THINKING_LEVELS_DIRECT_LIVE, maxLive: STUDIO_THINKING_LEVELS_MAX_LIVE }
const speedName = (level: ThinkingLevel): string | null => CHAT_V2_SPEED_ROWS.find(row => row.level === level)?.name ?? null
/** The speed that RAN for a run sent at `level`: Medium for Medium; High only while High is live (else it runs as Medium); Extra High only while Extra High is live (else Medium). Light, Auto or unknown: null (no agent speed). */
export function chatV2RanLevel(level: ThinkingLevel | null | undefined, flags: ThinkingFlags = FLAGS_NOW): ThinkingLevel | null {
  if (level === 'balanced') return 'balanced'
  if (level === 'best') return bestIsLive(flags) ? 'best' : 'balanced'
  if (level === 'max') return maxIsLive(flags) ? 'max' : 'balanced'
  return null
}
/** "<Speed> build" when the speed is known, else "Agent build" (PK default 7). */
export function chatV2AgentHeading(level: ThinkingLevel | null | undefined, flags: ThinkingFlags = FLAGS_NOW): string {
  const ran = chatV2RanLevel(level, flags)
  const name = ran ? speedName(ran) : null
  return name ? CHAT_V2_CARD_WORDS.speedBuild(name) : CHAT_V2_CARD_WORDS.agentBuild
}

// ---- U15: the recovery card's line -----------------------------------------------------------------------------------------------------------------------------------------------------------------
/** The interrupted card ('error') says the build may not have finished only while one was running or is held; Resume is named only while a build is held (the bar below has it). Every other card, and an
 * interrupted card with no build, keeps its own words. */
export function chatV2RecoveryBody(card: { kind: string; body: string }, facts: { held: boolean; building: boolean }): string {
  if (card.kind !== 'error') return card.body
  if (facts.held) return CHAT_V2_CARD_WORDS.interruptedHeld
  if (facts.building) return CHAT_V2_CARD_WORDS.interruptedBuilding
  return card.body
}
export type ChatV2RecoveryIcon = 'offline' | 'alert' | 'info'
export const chatV2RecoveryIcon = (kind: string): ChatV2RecoveryIcon => (kind === 'offline' ? 'offline' : kind === 'resend' ? 'info' : 'alert')

// ---- U14 / U4-U5: which icon a card carries ------------------------------------------------------------------------------------------------------------------------------------------------------------
export const chatV2JobIcon = (state: string): 'clock' | 'alert' => (state === 'timed_out' ? 'clock' : 'alert')
export const chatV2BlockedIcon = (kind: string): 'clock' | 'alert' | 'credits' => (kind === 'upload_pending' ? 'clock' : kind === 'quota' || kind === 'no_allowance' ? 'credits' : 'alert')

// ---- R10: voice safety ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
/** A card a spoken "yes" may press. Not the whole-deck change's confirm (it carries Director's estimate: a "yes" would spend credits). The agent cards never reach the call (their frames are agent_*, not
 * action_request, so the call never opens them). Every other card is as before. */
export const chatV2VoiceMayAnswer = (frame: unknown): boolean => !isBulkEditConfirmFrame(frame)
