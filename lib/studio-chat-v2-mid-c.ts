/**
 * PK-2012-L slice C (DECK-1): the held build, the live lines and the page's own lines of the Studio chat, in the approved design (Studio Chat · The Middle:
 * U4, U5, U8, U9, U17, U22, U23). Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time; counts only with
 * NEXT_PUBLIC_STUDIO_V4_SHELL). Pure: words and decisions only; nothing here sends, stores or times anything.
 */
import { studioChatV2On } from '@/lib/studio-chat-v2'
import { isStudioQuotaScreensOn, refusalKind } from '@/lib/studio-billing-usage'

export { studioChatV2On }

export const CHAT_V2_MID_C_WORDS = {
  /** U4: under the bubble of a message that could not go (the speed echo's own words). */
  notSent: 'Not sent. Your message is still in the box.',
  /** U17 (the slide words under each picture, "original artwork kept as image — same-subject reuse only", stay as they are). */
  importedTitle: 'Imported slides · match with the original',
  templateSaved: "Your template is saved; it's in your Template library",
  /** U22. */
  openingNewChat: 'Opening a new chat…',
} as const

/** How long "Opening a new chat…" may show at most, when the new chat's connection is slow to say it is open. */
export const CHAT_V2_OPENING_MAX_MS = 15000

// ---- U5: the Director error notice while the out-of-credits window shows ------------------------------------------------------------------------------------------
/**
 * The refusal that opens the out-of-credits / higher-plan window also sets Director's error notice above the thread. With the switch on, that notice is dropped:
 * the window is its one answer. Only a Director `error` whose code is a billing refusal, and only when the window is drawn at all (NEXT_PUBLIC_STUDIO_QUOTA_SCREENS).
 */
export function chatV2HideQuotaNotice(notice: { type?: unknown; code?: unknown } | null | undefined, on: boolean = studioChatV2On(), screens: boolean = isStudioQuotaScreensOn()): boolean {
  if (!on || !screens || !notice || notice.type !== 'error') return false
  return refusalKind(notice.code) !== null
}

// ---- U4: the in-thread "Not sent" line instead of the not-connected toast -----------------------------------------------------------------------------------------
export interface ChatV2NotSent {
  /** The words the person tried to send (trimmed) and the session they were in. */
  text: string
  scopeKey: string | null
  attachments: readonly unknown[]
  /** A counter, so the same words not sent twice draw the line again. */
  token: number
}

/** The line shows while the person is still in that session and the box still holds those words; editing or sending them, or leaving, ends it. */
export function chatV2NotSentShows(notSent: ChatV2NotSent | null, context: { scopeKey: string | null | undefined; draft: string | null | undefined }): boolean {
  if (!notSent || !notSent.text) return false
  if ((context.scopeKey ?? null) !== notSent.scopeKey) return false
  return (typeof context.draft === 'string' ? context.draft.trim() : '') === notSent.text
}

// ---- U22: "Opening a new chat…" -----------------------------------------------------------------------------------------------------------------------------------
export interface ChatV2Opening {
  /** The new chat's session id, read right after the page opened it. */
  sessionId: string | null
  at: number
}

/** In the new chat, until its connection is open (the socket's session is the new one and ready), for at most CHAT_V2_OPENING_MAX_MS. */
export function chatV2OpeningShows(opening: ChatV2Opening | null, context: { scopeKey: string | null | undefined; ready: boolean; socketSessionId: string | null | undefined; now: number }): boolean {
  if (!opening || !opening.sessionId) return false
  if ((context.scopeKey ?? null) !== opening.sessionId) return false
  if (context.ready && (context.socketSessionId ?? null) === opening.sessionId) return false
  return context.now - opening.at < CHAT_V2_OPENING_MAX_MS
}

// ---- U17: the review card ------------------------------------------------------------------------------------------------------------------------------------------
/** "96% match" from a 0–1 score (0–100 tolerated, as the card always did); null when there is no score. */
export function chatV2MatchWords(score: number | null | undefined): string | null {
  if (typeof score !== 'number' || !Number.isFinite(score)) return null
  const pct = Math.round(score <= 1 ? score * 100 : score)
  return `${pct}% match`
}
