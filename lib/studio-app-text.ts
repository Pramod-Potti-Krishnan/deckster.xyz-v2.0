/**
 * NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (exact "true", default off, build-time): when Studio itself put ready-made words in the message box, the
 * message it sends says so, so that Director does not count those words as typed by the person (web-guard contract, addition A:
 * kn/contract/web-guard-contract.md, CHIEF CA2-651).
 *
 * THE RULE THAT SHAPES EVERYTHING: words Studio placed but did not name in data.app_text count as TYPED at Director, and typed words may go into a web
 * search. So every doubt ends as "not typed": a string is listed when it might be in the message, and a list Director cannot match makes the whole turn
 * not count as typed (the cost is a search the person did not get, never a search made of words the person did not write).
 *
 * THE WIRE: user_message.data.app_text, a list of the exact strings Studio placed in the box for this message. Present only when the flag is on AND
 * there is something to list; otherwise the message is the base's, byte for byte. Studio never judges what Director does with a string: with the person's
 * edits around or inside it the string is still listed (Director cuts what it finds exactly, and does not count a turn whose string it cannot find).
 * Strings are NEVER cut or trimmed. There is no cap on the wire list: Director takes at most 50 and counts a turn with more as malformed (not typed),
 * so a box keeps up to 51 and sends all of them; more than 50 ends as "not counted", never as "typed".
 *
 * WHAT STUDIO PLACES (each is one call in the page, the composer or the hand-over hook): Director's session_directive.prefill_prompt (put in the box, or
 * auto-sent), a brief staged from a saved template or a workflow starter, a starter the welcome offers, a "/" command's pre-filled words, and the fixed
 * line of the template ingest. A "replace" placement leaves the box holding exactly that text; an "append" placement adds to what the box holds.
 * The person's own typing, a spoken turn, a mention token and a button's label are not placed text.
 *
 * THE MEMORY is two lists, kept in this module and in sessionStorage (one key, versioned, best effort, never throws), so a reload or a hop to another
 * session finds it again:
 *   current[session]  the strings placed in that session's box since it was last emptied or sent. ALWAYS listed for a message that is that box's text,
 *                     found in it or not (an edited string then makes Director not count the turn).
 *   past              every string that left a box (emptied, sent, replaced by a newer placement, over the 51 a box keeps). Never forgotten while the page or
 *                     tab lives (the newest 50 are kept). Listed ONLY when the exact string stands in the message being sent.
 * appTextForSend(message, isBoxText) = (the box's current, when the message is the box's text) + every string of past and of every session's current
 * that stands exactly in the message, each once. That one rule covers an undo of the emptied box, the flow-control amend that puts a sent line back, a
 * manual-deck hand-over and a spoken turn.
 * A session change drops nothing (the strings stay under their session, as the composer draft stays under its session); a box that goes with the person
 * to another session (no draft restored over it) takes its strings with it. A box that goes from empty to words holding a past string takes the string
 * back (an undo, an amend restore), so that editing it afterwards still leaves it listed. Emptying a box moves its strings to the past; it never happens
 * at mount, nor in the commit where the session changes.
 * EDITED placed text that leaves the box and comes back (sent, emptied, taken by Resume, then an undo or a put-back; Resume cuts at 1000 characters): the strings no
 * longer stand in the edited words, so (a) a box that held strings hands its own last text to the past too, when it has 2 words or more and is not one of the
 * strings (a single short word would be cut out of the middle of other words); (b) words that ARRIVE in a box at once (it was empty, or the text grew by
 * APP_TEXT_ARRIVAL_CHARS or more in one commit, same session) take back every past string that stands in them or shares a run of 3 words in a row with them
 * (letter case and white space ignored) that the box did not have before. The same goes for a string still held in ANOTHER session's box (copied, that box
 * keeps its own). Typing one key at a time never arrives at once, so words typed by hand after a starter's first words stay typed; a paste that shares a run is
 * listed (the safe side). Both live in the stored lists, so a reload keeps them.
 * Storage that cannot be read, or is not whole, marks the memory UNSURE for the tab: every composer draft restored after that is listed whole, as one string.
 * So does a first use (no record of ours) with a composer draft already stored in the tab: nobody can prove the person typed those words.
 * A string is FOUND in a message with \r\n and \r read as \n and both ends trimmed (the message sent is trimmed; an amend restore gives trimmed text); the string LISTED is
 * always the original.
 *
 * IMPORT-FREE BY DESIGN (the proof loads this file into a bare function scope). Flag off: every function below returns at once, reads and writes no
 * storage, and holds nothing.
 */

export const STUDIO_APP_TEXT_MARK_ENABLED = process.env.NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED === 'true'

/** A box keeps up to this many strings and sends all of them: Director takes 50, and more makes the turn not count as typed. */
export const APP_TEXT_KEEP_PER_BOX = 51
/** The strings that have left a box, newest kept. */
export const APP_TEXT_PAST_KEPT = 50
/** The sessions whose box strings are kept (past that, the oldest session's strings go to the past). */
export const APP_TEXT_SESSIONS_KEPT = 100
/** The one sessionStorage key (versioned). */
export const APP_TEXT_STORAGE_KEY = 'deckster_studio_app_text_v1'
/** Words that arrive in the box at once (a paste, an undo, a put-back line, a dictation), not typed key by key: the box was empty, or its text grew by this many characters or more in one commit. */
export const APP_TEXT_ARRIVAL_CHARS = 12
/** Words in a row that the arrived text and a past string must share for the string to come back into the box. */
const SHARED_RUN = 3
/** The start of the keys the composer draft keeps its stored words under (lib/studio-composer-draft.ts). A draft stored before this memory existed has words nobody can prove were typed. */
export const APP_TEXT_DRAFT_KEY_PREFIX = 'deckster_composer_draft_v1_'
/** The key of a box with no session id yet. */
const NO_SESSION = '*'

export interface AppTextStore {
  /** Per session (see appTextKey): the strings placed in that box since it was last emptied or sent. */
  readonly current: ReadonlyMap<string, readonly string[]>
  /** Strings that left a box, oldest first. */
  readonly past: readonly string[]
}

export const EMPTY_APP_TEXT: AppTextStore = { current: new Map(), past: [] }

const isUsable = (text: unknown): text is string => typeof text === 'string' && text.trim().length > 0
/** How a string is compared with a message: \r\n and \r read as \n (a textarea turns them into \n), the ends trimmed (the message that is sent is trimmed). Only for finding a string; the string that is LISTED is always the original. */
const compared = (text: string): string => text.replace(/\r\n?/g, '\n').trim()
/** The string `item` stands in `message` (both already put through `compared`). */
const stands = (message: string, item: string): boolean => isUsable(item) && message.includes(compared(item))

/** The words of a text, for comparing: line breaks and any white space alike, letter case ignored. */
const wordsOf = (text: string): string[] => compared(text).toLowerCase().split(/\s+/).filter(Boolean)
/** Every run of SHARED_RUN words in a row of a text. */
function runsOf(text: string): Set<string> {
  const words = wordsOf(text)
  const runs = new Set<string>()
  for (let at = 0; at + SHARED_RUN <= words.length; at++) runs.add(words.slice(at, at + SHARED_RUN).join(' '))
  return runs
}
/**
 * The box's own last text, when a box that held placed strings leaves (sent, emptied, taken by Resume): a person may have edited the placed words, so the strings
 * no longer stand in the text, and an undo or a put-back brings the EDITED text back. Kept in the past (whole, never cut) so that it is found then.
 * Only a text of 2 words or more that is not one of the strings (a single short word listed would be cut out of the middle of other words).
 */
function boxTextLeaving(had: readonly string[], boxText: unknown): string[] {
  if (had.length === 0 || !isUsable(boxText) || wordsOf(boxText).length < 2) return []
  const same = compared(boxText)
  return had.some(item => compared(item) === same) ? [] : [boxText]
}

/** The key of a session: its id, or one shared key for a box with no id yet ('new' is no id). */
export const appTextKey = (session: string | null | undefined): string => (typeof session === 'string' && session && session !== 'new' ? session : NO_SESSION)

/** A list of strings as the wire holds it: only non-blank strings, each once (the first), in order, none cut or trimmed, no cap. Empty when there is nothing. */
export function appTextList(strings: unknown): string[] {
  if (!Array.isArray(strings)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of strings) if (isUsable(item) && !seen.has(item)) { seen.add(item); out.push(item) }
  return out
}

/** The past with `add` as its newest strings (each string once), the newest APP_TEXT_PAST_KEPT kept. */
function pastWith(past: readonly string[], add: readonly string[]): string[] {
  const more = appTextList(add)
  return appTextList([...past.filter(item => !more.includes(item)), ...more]).slice(-APP_TEXT_PAST_KEPT)
}

const boxOf = (store: AppTextStore, key: string): readonly string[] => store.current.get(key) ?? []

/** The store with `key`'s box set to `list` (over 51: the oldest go to the past) and `gone` added to the past. An empty box is no entry. */
function withBox(store: AppTextStore, key: string, list: readonly string[], gone: readonly string[] = []): AppTextStore {
  const all = appTextList(list)
  const kept = all.slice(Math.max(0, all.length - APP_TEXT_KEEP_PER_BOX))
  const over = all.slice(0, all.length - kept.length)
  const current = new Map(store.current)
  current.delete(key)
  if (kept.length > 0) current.set(key, kept)
  let past = pastWith(store.past, [...gone, ...over])
  while (current.size > APP_TEXT_SESSIONS_KEPT) {
    const oldest = current.keys().next().value as string
    past = pastWith(past, current.get(oldest) ?? [])
    current.delete(oldest)
  }
  return { current, past }
}

/** After Studio placed `text`. `mode` 'replace': the box now holds exactly `text` (the older strings go to the past). 'append': `text` was added to what the box holds. A blank text places nothing. */
export function appTextPlaced(store: AppTextStore, text: unknown, mode: 'replace' | 'append', session: string | null): AppTextStore {
  if (!isUsable(text)) return store
  const key = appTextKey(session)
  const had = boxOf(store, key)
  return mode === 'append' ? withBox(store, key, [...had, text]) : withBox(store, key, [text], had.filter(item => item !== text))
}

/** After the box of `session` was emptied: everything it held has left it (to the past), and so has the box's own last text `boxText` (see boxTextLeaving). */
export function appTextEmptied(store: AppTextStore, session: string | null, boxText?: string): AppTextStore {
  const key = appTextKey(session)
  if (!store.current.has(key)) return store
  const had = boxOf(store, key)
  return withBox(store, key, [], [...had, ...boxTextLeaving(had, boxText)])
}

/** After a successful send of `sent` from the box of `session`: the strings that went are spent (to the past, with the box's own last text `boxText`: see boxTextLeaving); one placed since stays. */
export function appTextSpent(store: AppTextStore, sent: readonly string[] | undefined, session: string | null, boxText?: string): AppTextStore {
  if (!sent || sent.length === 0) return store
  const key = appTextKey(session)
  const had = boxOf(store, key)
  const spent = had.filter(item => sent.includes(item))
  return spent.length === 0 ? store : withBox(store, key, had.filter(item => !sent.includes(item)), [...spent, ...boxTextLeaving(had, boxText)])
}

/**
 * Words arrived in the box of `session` at once (`before`: what the box held, '' when it was empty): every past string that stands in the new text, or that shares a
 * run of 3 words in a row with it that the box did not have before, is back in the box (an undo, an amend put-back, a Resume put-back cut at 1000 characters), so that
 * editing it later still leaves it listed. The same two tests look at every OTHER session's box: a string found there is copied into this box (a part of the words
 * still sitting unsent in another session, pasted here) and that box keeps its own; this session's own strings are not touched. Typing key by key never comes here with a run of 3 words, so words typed after a starter's first words stay typed.
 */
export function appTextRefilled(store: AppTextStore, text: string, session: string | null, before: string = ''): AppTextStore {
  const words = compared(text)
  const had = runsOf(before)
  const arrived = new Set([...runsOf(text)].filter(run => !had.has(run)))
  const shares = (item: string): boolean => { if (arrived.size === 0) return false; for (const run of runsOf(item)) if (arrived.has(run)) return true; return false }
  const found = (item: string): boolean => isUsable(item) && (stands(words, item) || shares(item))
  const key = appTextKey(session)
  const back = store.past.filter(found)
  // A part of what another session's box still holds, pasted here: those strings are COPIED into this box (that box keeps its own).
  const copied: string[] = []
  for (const [other, box] of store.current) if (other !== key) for (const item of box) if (found(item)) copied.push(item)
  if (back.length === 0 && copied.length === 0) return store
  const next = withBox(store, key, [...boxOf(store, key), ...back, ...copied])
  const inBox = new Set(boxOf(next, key))
  return { current: next.current, past: next.past.filter(item => !(back.includes(item) && inBox.has(item))) }
}

/** The box (words in it) went with the person from session `from` to session `to`: the strings go with it. */
export function appTextCarried(store: AppTextStore, from: string | null, to: string | null): AppTextStore {
  const [a, b] = [appTextKey(from), appTextKey(to)]
  if (a === b || !store.current.has(a)) return store
  const without = withBox(store, a, [])
  return withBox({ current: without.current, past: store.past }, b, [...boxOf(store, b), ...boxOf(store, a)])
}

/** A copy of `from`'s box in `to` (a manual deck's message moves to a new session; the source keeps its box). */
export function appTextCopied(store: AppTextStore, from: string | null, to: string | null): AppTextStore {
  const [a, b] = [appTextKey(from), appTextKey(to)]
  if (a === b || !store.current.has(a)) return store
  return withBox(store, b, [...boxOf(store, b), ...boxOf(store, a)])
}

/**
 * The strings that go on a message. `isBoxText`: the message is the words of the box of `session` (then everything placed in that box is listed, found in
 * the message or not). Whatever the message is, every string of the past and of every session's box that stands exactly in it is listed too.
 */
export function appTextFor(store: AppTextStore, message: unknown, isBoxText: boolean, session: string | null): string[] {
  const out: string[] = isBoxText ? [...boxOf(store, appTextKey(session))] : []
  if (typeof message === 'string' && message.length > 0) {
    const words = compared(message)
    for (const item of store.past) if (stands(words, item)) out.push(item)
    for (const box of store.current.values()) for (const item of box) if (stands(words, item)) out.push(item)
  }
  return appTextList(out)
}

/** What the socket hook adds to a built user_message.data, in place: `app_text` when the options carry any string, nothing otherwise. */
export function addAppTextField(data: Record<string, unknown>, appText: unknown): Record<string, unknown> {
  const list = appTextList(appText)
  if (list.length > 0) data.app_text = list
  return data
}

// ---- the stored form --------------------------------------------------------------------------------------------------------------------------

/** The stored text of a store: {"v":1,"u":1?,"current":[[session,[strings]]],"past":[strings]}. `unsure`: the memory of some composer drafts of this tab was lost. */
export function appTextSerialized(store: AppTextStore, unsure: boolean): string {
  return JSON.stringify({ v: 1, ...(unsure ? { u: 1 } : {}), current: [...store.current], past: store.past })
}

/** The store a stored text holds (and whether it says unsure), or null when it is not a whole version-1 record. */
export function appTextParsed(raw: unknown): { store: AppTextStore; unsure: boolean } | null {
  if (typeof raw !== 'string') return null
  try {
    const data = JSON.parse(raw) as { v?: unknown; u?: unknown; current?: unknown; past?: unknown }
    if (!data || typeof data !== 'object' || data.v !== 1 || !Array.isArray(data.current) || !Array.isArray(data.past)) return null
    const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')
    if (!strings(data.past)) return null
    const current = new Map<string, readonly string[]>()
    for (const entry of data.current) {
      if (!Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== 'string' || !strings(entry[1])) return null
      const list = appTextList(entry[1])
      if (list.length > 0) current.set(entry[0], list.slice(Math.max(0, list.length - APP_TEXT_KEEP_PER_BOX)))
    }
    return { store: { current, past: appTextList(data.past).slice(-APP_TEXT_PAST_KEPT) }, unsure: data.u === 1 }
  } catch {
    return null
  }
}

// ---- the page's memory (one per page; the flag is read first in every function) -----------------------------------------------------------------

let store: AppTextStore | null = null
let unsure = false
let pageKey = NO_SESSION
/** The session whose box Studio's own code just set (a placement, a restored draft): a hop to it takes no box along. */
let boxSetFor: string | null = null
/** The words of the box of a session as the last box send took them (appTextForSend with the box's own text): what leaves with the box when that send goes. */
let lastBoxText: { key: string; text: string } | null = null

function storageOrNull(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage } catch { return null }
}

function save(): void {
  const storage = storageOrNull()
  if (!storage || !store) return
  try {
    storage.setItem(APP_TEXT_STORAGE_KEY, appTextSerialized(store, unsure))
  } catch {
    // Not saved: after a reload the drafts of this tab have a memory that is not whole. Say so here, and (a tiny record replaces the big one) in the storage.
    unsure = true
    try { storage.setItem(APP_TEXT_STORAGE_KEY, appTextSerialized(EMPTY_APP_TEXT, true)) } catch { /* nothing more can be done */ }
  }
}

/** Whether the storage holds a composer draft (or cannot be asked): then, with no record of ours, those words may be Studio's and nobody can prove otherwise. */
function draftStored(storage: Storage): boolean {
  try {
    if (typeof storage.length !== 'number' || typeof storage.key !== 'function') return true
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index)
      if (typeof key === 'string' && key.startsWith(APP_TEXT_DRAFT_KEY_PREFIX)) return true
    }
    return false
  } catch { return true }
}

/** The memory, read back from sessionStorage the first time anything asks (before any effect can change it). */
function held(): AppTextStore {
  if (store) return store
  store = EMPTY_APP_TEXT
  const storage = storageOrNull()
  if (!storage) return store
  let raw: string | null
  try { raw = storage.getItem(APP_TEXT_STORAGE_KEY) } catch { unsure = true; return store }
  if (raw === null) { unsure = draftStored(storage); save(); return store }
  const parsed = appTextParsed(raw)
  if (!parsed) { unsure = true; save(); return store }
  store = parsed.store
  unsure = parsed.unsure
  return store
}

function change(next: AppTextStore): void {
  if (next === store) return
  store = next
  save()
}

/** Studio put `text` in the box and the box now holds exactly that (a prefill, a starter, a staged brief). `session` only when the page has not moved to it yet (a new session's prefill). */
export function placeAppText(text: string, session?: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  const key = session === undefined ? pageKey : appTextKey(session)
  change(appTextPlaced(held(), text, 'replace', key))
  boxSetFor = key
}

/** Studio added `text` to what the box already holds (a "/" command's pre-filled words). */
export function appendAppText(text: string): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  change(appTextPlaced(held(), text, 'append', pageKey))
}

/** The strings to send with `message`; `isBoxText`: it is the words of the box of the page's session (or of `session`). Empty with the flag off. */
export function appTextForSend(message: string, isBoxText: boolean, session?: string | null): string[] {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return []
  const key = appTextKey(session === undefined ? pageKey : session)
  if (isBoxText) lastBoxText = { key, text: message }
  return appTextFor(held(), message, isBoxText, key)
}

/** The words the box of `key` held when its last box send was built (and forget them), for what leaves with the box. */
function takeBoxText(key: string): string | undefined {
  const text = lastBoxText && lastBoxText.key === key ? lastBoxText.text : undefined
  lastBoxText = null
  return text
}

/** The message with these strings went out from the box of the page's session (or of `session`): they are spent. */
export function appTextSent(sent: readonly string[] | undefined, session?: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  const key = appTextKey(session === undefined ? pageKey : session)
  change(appTextSpent(held(), sent, key, takeBoxText(key)))
}

/** The box of `session` (default: the page's) is empty: what it held has left it. */
export function clearAppText(session?: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  const key = appTextKey(session === undefined ? pageKey : session)
  change(appTextEmptied(held(), key, takeBoxText(key)))
}

/** A manual deck's message goes to a new session: the new session's box holds what the source's did. */
export function appTextHandoff(from: string | null, to: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  change(appTextCopied(held(), from, to))
}

/** The composer draft put the stored text of `session` back in the box. With a memory that is not whole, the whole text is one string (unsure = not typed). */
export function appTextRestored(session: string | null, text: string): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  const current = held()
  boxSetFor = appTextKey(session)
  if (unsure && isUsable(text)) change(appTextPlaced(current, text, 'replace', session))
}

/** The page's hook, at mount: the page is on `session` (nothing is cleared). */
export function appTextMounted(session: string | null): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  held()
  pageKey = appTextKey(session)
}

/** The page's hook: the page moved to `session`. `boxHasText`: the box holds words in this commit (it goes along, unless Studio's own code set it for `session`). */
export function appTextMovedTo(session: string | null, boxHasText: boolean): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  const current = held()
  const from = pageKey
  pageKey = appTextKey(session)
  const set = boxSetFor === pageKey
  boxSetFor = null
  if (from !== pageKey && boxHasText && !set) change(appTextCarried(current, from, pageKey))
}

/** The page's hook: the box of `session` went from words (`text`: the words it held) to empty (never at mount, never in the commit where the session changes). */
export function appTextEmptiedBox(session: string | null, text?: string): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  change(appTextEmptied(held(), session, text))
}

/** The page's hook: words arrived in the box of `session` at once: it was empty, or `text` grew by APP_TEXT_ARRIVAL_CHARS or more (`before`: the words it held). */
export function appTextFilledBox(session: string | null, text: string, before?: string): void {
  if (!STUDIO_APP_TEXT_MARK_ENABLED) return
  change(appTextRefilled(held(), text, session, before))
}

/** What the page's memory holds, for the proof. */
export const appTextMemory = (): { current: Record<string, string[]>; past: string[]; unsure: boolean; session: string } => {
  const now = STUDIO_APP_TEXT_MARK_ENABLED ? held() : EMPTY_APP_TEXT
  return { current: Object.fromEntries([...now.current].map(([key, list]) => [key, [...list]])), past: [...now.past], unsure, session: pageKey }
}

/** The send option for a message Studio wrote whole (an auto-sent prefill, the template ingest's fixed line): the text itself is app text. Nothing with the flag off. */
export const appTextOnly = (text: string): { appText?: string[] } => (STUDIO_APP_TEXT_MARK_ENABLED ? { appText: appTextList([text]) } : {})
