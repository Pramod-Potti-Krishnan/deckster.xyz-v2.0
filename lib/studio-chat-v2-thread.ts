// PK-2012-L slice A (21 Dec 2026, PK approved PROGRAM-HEART's design "Studio Chat · The Middle"): the thread between the chat panel's new top bar and new message box (PK-2012-K).
// Same switch as K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, build-time), counted only inside the Studio v4 shell (lib/studio-chat-v2.ts studioChatV2On()). Off, MessageList never reaches the
// new thread and the Builder page is byte for byte what it was (every line slice A adds to an existing file carries the marker CHAT-V2-MID-A; scripts/studio-chat-v2-mid-a-strip.mjs takes them out).
//
// What the thread draws (the design's Message style, R5, R14, U1, U6, U7, U8, U10, U19, U20, U21, U24):
//   - your words in a right-hand mint bubble with the time under it; your own @[Slide N: Title] tokens as slide tags (U19, by number, as today);
//   - Maya's replies as plain text, with her photo, name and time once at the start of each turn: rows in a row from Maya share one header (cards and follow-up lines too);
//   - a divider at the start of each day ("Today", "Yesterday", else the date);
//   - an answered ask shrunk to one line (U6): the choice named only when your reply matches a choice exactly, else "in your own words"; an outline gate the build moved past without your answer folds to
//     "Build started on its own" (U8);
//   - one waiting line while Maya works (U7): Director's status words, else "Working on it…", and the time so far (no range, no step words of our own);
//   - long answers fold with Show all, and long answers, tables and code carry Copy (U20);
//   - after a reload, one line where live-only things were (U24), from a per-browser marker that keeps kinds and times only (no text), and a New messages button when you have scrolled up.
// Pure: nothing here sends, fetches or reads the clock or storage by itself; the component passes them in.
import { ANSWERS_PREFIX, ANSWERS_SEPARATOR, choiceFromReply, suggestionKey } from '@/lib/studio-chat-answered-choice'
import { CHAT_V2_MAYA_PHOTO, CHAT_V2_WORDS, studioChatV2On } from '@/lib/studio-chat-v2'

export { studioChatV2On, CHAT_V2_MAYA_PHOTO }

export const CHAT_V2_THREAD_WORDS = {
  maya: CHAT_V2_WORDS.companion,
  you: 'You',
  today: 'Today',
  yesterday: 'Yesterday',
  loading: 'Loading your conversation…',
  historyFailedTitle: "The conversation didn't load",
  historyFailedBody: 'Your slides are safe and still open. Only the chat history is missing for now.',
  tryAgain: 'Try again',
  working: 'Working on it…',
  answered: 'Answered',
  answeredOwn: 'Answered in your own words, shown in your reply below',
  earlier: 'Earlier step',
  autoStarted: 'Build started on its own',
  autoStartedStop: 'Stop to give new directions',
  showAll: 'Show all',
  copy: 'Copy',
  copied: 'Copied',
  copyFailed: "Couldn't copy",
  newMessages: 'New messages',
  codeBlock: 'Code block',
  table: 'Table',
  gapKept: 'Your slides were.',
} as const

// ---- row times, clock and day words ------------------------------------------------------------------------------------------------------------------------------
/** A row's time in ms, by the rules the thread already sorts by: a user turn's number, a Director frame's client time, else its timestamp string (UTC when it names no zone); NaN when unknown. */
export function chatV2RowTime(item: unknown): number {
  if (!item || typeof item !== 'object') return Number.NaN
  const row = item as { messageType?: unknown; type?: unknown; timestamp?: unknown; clientTimestamp?: unknown; slideUpdate?: unknown; messages?: unknown }
  if (row.messageType === 'user') return typeof row.timestamp === 'number' && Number.isFinite(row.timestamp) ? row.timestamp : Number.NaN
  if (typeof row.clientTimestamp === 'number' && Number.isFinite(row.clientTimestamp)) return row.clientTimestamp
  if (row.type === 'combined_strawman') return chatV2RowTime(row.slideUpdate)
  if (row.type === 'thinking_stream' && Array.isArray(row.messages) && row.messages.length > 0) return chatV2RowTime(row.messages[0])
  if (typeof row.timestamp === 'string' && row.timestamp.trim()) {
    const text = row.timestamp.trim()
    return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(text) ? text : `${text}Z`)
  }
  return Number.NaN
}

const dayStart = (ms: number): number => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime() }
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** The local calendar day a time falls on (ms at local midnight), NaN for an unknown time. */
export const chatV2Day = (ms: number): number => Number.isFinite(ms) ? dayStart(ms) : Number.NaN
/** "Today", "Yesterday", else "Mon 14 Dec" (with the year when it is not this year's). In local time. */
export function chatV2DayLabel(ms: number, now: number): string {
  const day = chatV2Day(ms), today = chatV2Day(now)
  if (!Number.isFinite(day)) return ''
  if (day === today) return CHAT_V2_THREAD_WORDS.today
  const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1)
  if (day === yesterday.getTime()) return CHAT_V2_THREAD_WORDS.yesterday
  const d = new Date(day)
  const year = d.getFullYear() === new Date(now).getFullYear() ? '' : ` ${d.getFullYear()}`
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${year}`
}
/** The time under a bubble and beside Maya's name, in the person's own clock style (the browser's locale); empty for an unknown time. */
export function chatV2Clock(ms: number, format?: (ms: number) => string): string {
  if (!Number.isFinite(ms)) return ''
  if (format) return format(ms)
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(ms))
}
/** Elapsed time as "m:ss" (the quiet line's own arithmetic); null without a usable start. */
export function chatV2Elapsed(startedAt: number | null | undefined, now: number): string | null {
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || !Number.isFinite(now)) return null
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

// ---- turns -------------------------------------------------------------------------------------------------------------------------------------------------------
export type ChatV2Speaker = 'user' | 'maya'
export interface ChatV2LayoutRow {
  /** Who the row is drawn as; null when the row draws nothing (it then neither starts nor breaks a turn). */
  speaker: ChatV2Speaker | null
  time: number
  /** Something is drawn just before / just after this row that is not a message (a note of the held build): the turn breaks there. */
  breakBefore?: boolean
  breakAfter?: boolean
}
export type ChatV2LayoutItem =
  | { kind: 'day'; label: string; at: number }
  | { kind: 'before'; at: number }
  | { kind: 'turn'; speaker: ChatV2Speaker; rows: number[]; time: number }
  | { kind: 'after'; at: number }

/**
 * The thread in reading order: a day divider when a row falls on a new day (the first row included), the notes drawn before / after a row, and turns. A turn is the rows in a row from one speaker;
 * Maya's photo, name and time are drawn once, at its first row (R5). A day change, a note or the other speaker starts a new turn. Rows that draw nothing are skipped.
 */
export function chatV2Layout(rows: readonly ChatV2LayoutRow[], now: number): ChatV2LayoutItem[] {
  const out: ChatV2LayoutItem[] = []
  let turn: Extract<ChatV2LayoutItem, { kind: 'turn' }> | null = null
  let lastDay = Number.NaN
  rows.forEach((row, at) => {
    if (row.speaker === null) {
      if (row.breakBefore) { out.push({ kind: 'before', at }); turn = null }
      if (row.breakAfter) { out.push({ kind: 'after', at }); turn = null }
      return
    }
    const day = chatV2Day(row.time)
    if (Number.isFinite(day) && day !== lastDay) {
      out.push({ kind: 'day', label: chatV2DayLabel(row.time, now), at })
      lastDay = day
      turn = null
    }
    if (row.breakBefore) { out.push({ kind: 'before', at }); turn = null }
    if (turn && turn.speaker === row.speaker) turn.rows.push(at)
    else { turn = { kind: 'turn', speaker: row.speaker, rows: [at], time: row.time }; out.push(turn) }
    if (row.breakAfter) { out.push({ kind: 'after', at }); turn = null }
  })
  return out
}

// ---- answered asks (U6) and the outline gate the build moved past (U8) ----------------------------------------------------------------------------------------------------
interface AskLike {
  message_id?: string
  payload?: {
    prompt_text?: string
    actions?: readonly { label?: string }[]
    question_set?: { questions?: readonly { id: string; suggestions?: readonly { label: string }[] }[] } | null
  }
}
interface ItemLike { messageType?: string; type?: string; text?: unknown; actionRequest?: unknown }
export type ChatV2AskLine =
  | { kind: 'exact'; parts: string[] }
  | { kind: 'own' }
  | { kind: 'answered' }
  | { kind: 'earlier' }
  | { kind: 'auto'; building: boolean }

const isAsk = (item: ItemLike) => item.messageType !== 'user' && (item.type === 'action_request' || (item.type === 'combined_strawman' && Boolean(item.actionRequest)))
/** The next user turn after rows[index] that answers it (no other ask between them), or null. */
export function chatV2ReplyAfter(rows: readonly ItemLike[], index: number): string | null {
  for (let i = index + 1; i < rows.length; i++) {
    const row = rows[i]
    if (row.messageType === 'user') return typeof row.text === 'string' ? row.text.trim() : ''
    if (isAsk(row)) return null
  }
  return null
}
/**
 * The one line an old ask shrinks to. Answered: the choices named only when the whole reply is choices (one button's label, or "Answers: A · B" where every part is a suggestion of exactly one
 * question); a reply with any typed part says "in your own words"; no reply found says "Answered". Not answered: an outline gate that was still open when the build locked it says the build started
 * on its own (with "Stop to give new directions" only while the build runs); any other is an earlier step.
 */
export function chatV2AskLine(rows: readonly ItemLike[], index: number, ask: AskLike, status: 'answered' | 'earlier', opts: { autoStarted: boolean; building: boolean }): ChatV2AskLine {
  if (status !== 'answered') return opts.autoStarted ? { kind: 'auto', building: opts.building } : { kind: 'earlier' }
  const reply = chatV2ReplyAfter(rows, index)
  if (reply === null || reply === '') return { kind: 'answered' }
  const chosen = choiceFromReply(reply, ask)
  if (!chosen) return { kind: 'own' }
  const actions = ask.payload?.actions ?? []
  if (chosen.actionIndex !== null && typeof actions[chosen.actionIndex]?.label === 'string') return { kind: 'exact', parts: [String(actions[chosen.actionIndex].label).trim()] }
  // the suggestions were placed from an "Answers: A · B" reply (choiceFromReply reads nothing else)
  const parts = reply.slice(ANSWERS_PREFIX.length).split(ANSWERS_SEPARATOR).map(part => part.trim()).filter(Boolean)
  if (parts.length === 0) return { kind: 'own' }
  // every part placed: name them in the order they were said; one part that is not a choice makes it your own words
  const questions = ask.payload?.question_set?.questions ?? []
  const placed = new Set(chosen.suggestions)
  const named = parts.filter(part => questions.some(question => (question.suggestions ?? []).some(s => s.label.trim() === part && placed.has(suggestionKey(question.id, s.label)))))
  return named.length === parts.length ? { kind: 'exact', parts } : { kind: 'own' }
}
/** The ids of outline gates the build moved past without an answer: open before the build lock (the policy's own active list), an earlier step after it. */
export function chatV2AutoStarted(activeBeforeLock: ReadonlySet<string> | null | undefined, statuses: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>()
  if (!activeBeforeLock) return out
  for (const id of activeBeforeLock) if (statuses.get(id) === 'earlier') out.add(id)
  return out
}

// ---- your own slide tags (U19) -----------------------------------------------------------------------------------------------------------------------------------
export type ChatV2TextPart = { kind: 'text'; text: string } | { kind: 'slide'; number: number; title: string; token: string }
const MENTION_RE = /@\[Slide (\d{1,3})(?::\s*([^\]]*))?\]/g // the token lib/mdc-mentions.ts writes: @[Slide N: Title]
/** Your words with each @[Slide N: Title] token as a tag part (by number, as the message holds it today). */
export function chatV2SplitMentions(text: string): ChatV2TextPart[] {
  const out: ChatV2TextPart[] = []
  if (typeof text !== 'string' || text === '') return out
  let last = 0
  for (const match of text.matchAll(MENTION_RE)) {
    const at = match.index ?? 0
    if (at > last) out.push({ kind: 'text', text: text.slice(last, at) })
    out.push({ kind: 'slide', number: parseInt(match[1], 10), title: (match[2] ?? '').trim(), token: match[0] })
    last = at + match[0].length
  }
  if (last < text.length) out.push({ kind: 'text', text: text.slice(last) })
  return out
}
/** A tag's words: "Slide 3 · Three drivers", or "Slide 3". */
export const chatV2SlideTag = (part: { number: number; title: string }): string => part.title ? `Slide ${part.number} · ${part.title}` : `Slide ${part.number}`

// ---- long answers, tables and code (U20) ---------------------------------------------------------------------------------------------------------------------------
/** Answers longer than this many lines fold; a folded answer shows CHAT_V2_FOLD_TO lines. */
export const CHAT_V2_FOLD_OVER = 14
export const CHAT_V2_FOLD_TO = 8
const TABLE_RE = /^\s*\|.*\|\s*$\n^\s*\|?\s*:?-{3,}/m
const FENCE_RE = /^\s*(```|~~~)/m
const INDENTED_RE = /(^|\n)\n( {4}|\t)\S/
/** The answer holds a table or a block of code (a fenced or an indented block). */
export function chatV2HasTableOrCode(text: string): { table: boolean; code: boolean } {
  const value = typeof text === 'string' ? text : ''
  return { table: TABLE_RE.test(value), code: FENCE_RE.test(value) || INDENTED_RE.test(value) }
}
/** Fold when the drawn answer is taller than CHAT_V2_FOLD_OVER lines (heights in px, from the browser). */
export function chatV2ShouldFold(contentHeight: number, lineHeight: number): boolean {
  if (!Number.isFinite(contentHeight) || !Number.isFinite(lineHeight) || lineHeight <= 0) return false
  return contentHeight > lineHeight * CHAT_V2_FOLD_OVER + 1
}
/** Copy is offered under long answers, tables and code (always visible, never on hover). */
export const chatV2OffersCopy = (text: string, long: boolean): boolean => { const found = chatV2HasTableOrCode(text); return long || found.table || found.code }

// ---- the waiting line (U7) -----------------------------------------------------------------------------------------------------------------------------------------
/** The waiting line's words: Director's own status words when it sends them, else "Working on it…". Null when there is nothing to wait for. */
export function chatV2WaitingWords(waiting: boolean, statusText: string | null | undefined): string | null {
  if (!waiting) return null
  return typeof statusText === 'string' && statusText.trim() ? statusText.trim() : CHAT_V2_THREAD_WORDS.working
}

// ---- after a reload: what was not kept (U24, R11) -------------------------------------------------------------------------------------------------------------------
/** Live-only things this browser saw in a session: the kind and the time only (no words of the message, no ids from the deck). */
export type ChatV2GapKind = 'stop' | 'pause' | 'directions' | 'agent'
export interface ChatV2GapEntry { kind: ChatV2GapKind; at: number }
export interface ChatV2GapStorage { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }
export const CHAT_V2_GAP_KEY = 'deckster.studio-chat-v2.gaps.v1'
export const CHAT_V2_GAP_MAX_SESSIONS = 40
export const CHAT_V2_GAP_MAX_ENTRIES = 60
const GAP_KINDS: readonly ChatV2GapKind[] = ['stop', 'pause', 'directions', 'agent']
interface GapStored { sessions?: Record<string, ChatV2GapEntry[]>; order?: string[] }
const cleanEntry = (raw: unknown): ChatV2GapEntry | null => {
  if (!raw || typeof raw !== 'object') return null
  const { kind, at } = raw as { kind?: unknown; at?: unknown }
  return typeof kind === 'string' && (GAP_KINDS as readonly string[]).includes(kind) && typeof at === 'number' && Number.isFinite(at) ? { kind: kind as ChatV2GapKind, at } : null
}
function readGaps(storage: ChatV2GapStorage | null | undefined): GapStored {
  if (!storage) return {}
  try {
    const parsed = JSON.parse(storage.getItem(CHAT_V2_GAP_KEY) || '{}') as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as GapStored : {}
  } catch { return {} }
}
/** This session's entries, oldest first. */
export function chatV2GapRead(storage: ChatV2GapStorage | null | undefined, session: string | null | undefined): ChatV2GapEntry[] {
  if (!session) return []
  const list = readGaps(storage).sessions?.[session]
  return Array.isArray(list) ? list.map(cleanEntry).filter((e): e is ChatV2GapEntry => e !== null).sort((a, b) => a.at - b.at) : []
}
/** Adds entries for a session (an entry already there, same kind and time, is not added twice); keeps the newest sessions and entries. A storage that throws is ignored. */
export function chatV2GapRecord(storage: ChatV2GapStorage | null | undefined, session: string | null | undefined, entries: readonly ChatV2GapEntry[]): void {
  if (!storage || !session || entries.length === 0) return
  const stored = readGaps(storage)
  const sessions: Record<string, ChatV2GapEntry[]> = stored.sessions && typeof stored.sessions === 'object' ? { ...stored.sessions } : {}
  const have = chatV2GapRead(storage, session)
  const fresh = entries.map(cleanEntry).filter((e): e is ChatV2GapEntry => e !== null && !have.some(h => h.kind === e.kind && h.at === e.at))
  if (fresh.length === 0) return
  sessions[session] = [...have, ...fresh].sort((a, b) => a.at - b.at).slice(-CHAT_V2_GAP_MAX_ENTRIES)
  let order = Array.isArray(stored.order) ? stored.order.filter(id => typeof id === 'string' && id in sessions && id !== session) : []
  order = [...order, session]
  while (order.length > CHAT_V2_GAP_MAX_SESSIONS) delete sessions[order.shift() as string]
  try { storage.setItem(CHAT_V2_GAP_KEY, JSON.stringify({ sessions, order })) } catch { /* storage full or blocked: the line is a courtesy */ }
}
const GAP_PART: Record<ChatV2GapKind, string> = { stop: 'the stop', pause: 'the pause', directions: 'your directions', agent: "the agent build's card" }
/** "The stop, your directions and the agent build's card were not kept. Your slides were." (each kind once, in the order first seen). */
export function chatV2GapWords(kinds: readonly ChatV2GapKind[]): string | null {
  const seen: ChatV2GapKind[] = []
  for (const kind of kinds) if (GAP_KINDS.includes(kind) && !seen.includes(kind)) seen.push(kind)
  if (seen.length === 0) return null
  const parts = seen.map(kind => GAP_PART[kind])
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  const verb = parts.length === 1 && seen[0] !== 'directions' ? 'was' : 'were'
  return `${list.charAt(0).toUpperCase()}${list.slice(1)} ${verb} not kept. ${CHAT_V2_THREAD_WORDS.gapKept}`
}
/** Where the gap lines go: each entry after the last drawn row at or before its time (-1: before the first row), entries at one place in one line. */
export function chatV2GapPlaces(entries: readonly ChatV2GapEntry[], rowTimes: readonly number[]): Map<number, ChatV2GapKind[]> {
  const out = new Map<number, ChatV2GapKind[]>()
  for (const entry of entries) {
    let place = -1
    rowTimes.forEach((time, i) => { if (Number.isFinite(time) && time <= entry.at) place = i })
    const list = out.get(place) ?? []
    list.push(entry.kind)
    out.set(place, list)
  }
  return out
}
/** The thread's held-build notes as gap entries (stopped, paused and your directions are the live-only ones the page keeps in memory only). */
export function chatV2NoteEntries(notes: readonly { kind?: unknown; at?: unknown }[] | null | undefined): ChatV2GapEntry[] {
  const out: ChatV2GapEntry[] = []
  for (const note of notes ?? []) {
    const kind = note.kind === 'stopped' ? 'stop' : note.kind === 'paused' ? 'pause' : note.kind === 'directions' ? 'directions' : null
    if (kind && typeof note.at === 'number' && Number.isFinite(note.at)) out.push({ kind, at: note.at })
  }
  return out
}
/** A held build shown now (its card and the composer say Stopped / Paused for themselves): the stop and the pause need no line. */
export function chatV2HeldNow(narration: { phase?: unknown; control?: unknown } | null | undefined): boolean {
  if (!narration) return false
  return narration.control === 'stopped' || narration.control === 'paused' || narration.phase === 'stopped' || narration.phase === 'paused'
}
