/**
 * NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (exact "true", default off, build-time): when Studio itself put ready-made words in the message box, the
 * message it sends says so, so that Director does not count those words as typed by the person (web-guard contract, addition A:
 * kn/contract/web-guard-contract.md, CHIEF CA2-651).
 *
 * THE WIRE: user_message.data.app_text, a list of the exact strings Studio placed in the box for this message. Present only when the flag is on AND
 * Studio placed something; otherwise the message is the base's, byte for byte. Studio never judges what Director does with it: with the person's edits
 * around or inside a placed string the string is still listed (Director cuts what it finds exactly, and does not count a turn whose string it cannot find).
 *
 * WHAT STUDIO PLACES (each is one call in the page or the composer): Director's session_directive.prefill_prompt (put in the box, or auto-sent), a brief
 * staged from a saved template or a workflow starter, a starter the welcome offers, a "/" command's pre-filled words, and the fixed line of the template
 * ingest. A "replace" placement leaves the box holding exactly that text (older strings have left it, so the memory is that one string); an "append" placement
 * adds to what the box holds (the memory grows). The person's own typing, a spoken turn, a mention token and a button's label are not placed text.
 *
 * THE MEMORY lives here, per page, in this module (the composer is deep in the tree, like the chat-commands bus). It is kept until the message is sent
 * (exactly the strings that went), the box is emptied, or the session changes. A send that fails keeps it (the draft is still in the box).
 *
 * LIMITS: at most APP_TEXT_MAX_STRINGS strings (the newest are kept); a string is NEVER cut. One longer than APP_TEXT_LONG_STRING characters goes whole (a cut
 * string would leave its tail looking typed).
 *
 * IMPORT-FREE BY DESIGN (the proof loads this file into a bare function scope). Flag off: every function below returns at once and holds nothing.
 */

export const STUDIO_APP_TEXT_MARK_ENABLED = process.env.NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED === 'true'

/** At most this many strings on one message (the newest). */
export const APP_TEXT_MAX_STRINGS = 10
/** The size the contract names for one string. Longer ones are not cut: they go whole. */
export const APP_TEXT_LONG_STRING = 20000

export interface AppTextMemory {
  /** The session the strings were placed in (null: not known yet). */
  session: string | null
  strings: readonly string[]
}

export const EMPTY_APP_TEXT: AppTextMemory = { session: null, strings: [] }

const isUsable = (text: unknown): text is string => typeof text === 'string' && text.trim().length > 0
const sameSession = (a: string | null, b: string | null) => a === null || b === null || a === b

/** A list of strings as the wire holds it: only non-blank strings, each once (the first), the newest APP_TEXT_MAX_STRINGS, none cut. Empty when there is nothing. */
export function appTextList(strings: unknown): string[] {
  if (!Array.isArray(strings)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of strings) if (isUsable(item) && !seen.has(item)) { seen.add(item); out.push(item) }
  return out.slice(-APP_TEXT_MAX_STRINGS)
}

/** The memory after Studio placed `text`. `mode` 'replace': the box now holds exactly `text`. 'append': `text` was added to what the box held. A blank text places nothing. */
export function appTextPlaced(memory: AppTextMemory, text: unknown, mode: 'replace' | 'append', session: string | null): AppTextMemory {
  if (!isUsable(text)) return memory
  const kept = mode === 'append' && sameSession(memory.session, session) ? memory.strings : []
  return { session: session ?? memory.session, strings: appTextList([...kept, text]) }
}

/** The strings that belong on a message sent from `session` (none from another session). */
export function appTextForSession(memory: AppTextMemory, session: string | null): string[] {
  return sameSession(memory.session, session) ? appTextList(memory.strings) : []
}

/** The memory after a successful send of `sent`: those strings are spent, anything placed since stays. */
export function appTextSpent(memory: AppTextMemory, sent: readonly string[] | undefined): AppTextMemory {
  if (!sent || sent.length === 0) return memory
  const strings = memory.strings.filter(item => !sent.includes(item))
  return strings.length === memory.strings.length ? memory : { session: memory.session, strings }
}

/** The memory when the page is on `session` now: another session's strings are gone (the first assignment, from no session to one, is not a move). */
export function appTextOnSession(memory: AppTextMemory, session: string | null): AppTextMemory {
  if (session === null || memory.session === session) return memory
  if (memory.session === null) return memory.strings.length === 0 ? memory : { session, strings: memory.strings }
  return EMPTY_APP_TEXT
}

/** What the socket hook adds to a built user_message.data, in place: `app_text` when the options carry any string, nothing otherwise. */
export function addAppTextField(data: Record<string, unknown>, appText: unknown): Record<string, unknown> {
  const list = appTextList(appText)
  if (list.length > 0) data.app_text = list
  return data
}

// ---- the page's memory (one per page; the flag is read first in every function) -----------------------------------------------------------------

let memory: AppTextMemory = EMPTY_APP_TEXT
let pageSession: string | null = null

/** Studio put `text` in the box and the box now holds exactly that (a prefill, a starter, a staged brief). `session` only when the page has not moved to it yet (a new session's prefill). */
export function placeAppText(text: string, session?: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  memory = appTextPlaced(memory, text, 'replace', session === undefined ? pageSession : session)
}

/** Studio added `text` to what the box already holds (a "/" command's pre-filled words). */
export function appendAppText(text: string): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  memory = appTextPlaced(memory, text, 'append', pageSession)
}

/** The strings to send with the message the box holds (empty with the flag off). */
export function appTextForSend(): string[] {
  return STUDIO_APP_TEXT_MARK_ENABLED ? appTextForSession(memory, pageSession) : []
}

/** The message with these strings went out: they are spent. */
export function appTextSent(sent: readonly string[] | undefined): void {
  if (STUDIO_APP_TEXT_MARK_ENABLED) memory = appTextSpent(memory, sent)
}

/** The box is empty (or the page is going away): nothing is remembered. */
export function clearAppText(): void {
  memory = EMPTY_APP_TEXT
}

/** The page tells the module which session it is on (the hook below); another session's strings are dropped. */
export function appTextSessionIs(session: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  memory = appTextOnSession(memory, session)
  pageSession = session
}

/** What the memory holds, for the proof. */
export const appTextMemory = (): AppTextMemory => memory

/** The send option for a message Studio wrote whole (an auto-sent prefill, the template ingest's fixed line): the text itself is app text. Nothing with the flag off. */
export const appTextOnly = (text: string): { appText?: string[] } => (STUDIO_APP_TEXT_MARK_ENABLED ? { appText: appTextList([text]) } : {})
