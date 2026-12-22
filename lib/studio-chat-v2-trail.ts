// PK-2012-P slice F (DECK-1, 21 Dec 2026): F3 of "Studio Chat · Fix Plan", an old deck reopened keeps its earlier conversation. Behind PK-2012-K's switch: NEXT_PUBLIC_STUDIO_CHAT_V2, exact "true",
// counted only inside NEXT_PUBLIC_STUDIO_V4_SHELL (exact "true"); default off, build-time, no flag of its own. Off, nothing here runs: every caller asks the switch first, so the store is never fed.
//
// What the saved rows of a reopened deck say (the restore, hooks/use-builder-session.ts), and what Director says when the socket opens (sync_response.payload.message_count: its own history), decide three things:
//   1. FORCED REPLAY: a deck whose saved rows hold none of Maya's lines connects with skip_history=false, whatever this tab's cache says, so Director replays its history. Slice R's pairing
//      (lib/director-chat-history.ts) keeps a replayed line that repeats a saved or live one from being drawn or saved twice; the rest are saved once (hooks/use-session-persistence.ts, the trail write).
//   2. NOT SAVED: when neither store has a trail (no line of yours or Maya's saved, Director's history empty) and something shows the deck came from a conversation (a saved ask, outline or deck-ready
//      row, or Director's outline flag), one quiet line at the top of the thread says so.
//   3. QUIET LINES FOR SAVED MILESTONES: a SAVED outline that the thread draws as nothing (NEXT_PUBLIC_STUDIO_STRAWMAN_CHAT on) and a SAVED deck-ready frame the thread never draws become one quiet line each,
//      "Outline · N slides" and "Deck ready". Saved rows only: live frames are drawn exactly as before.
// IMPORT-FREE BY DESIGN: the socket hook, the Builder session and the thread import it, and scripts/test-studio-chat-v2-fix-f.mjs runs it in a bare vm. Nothing here sends, fetches or logs.

/** The words (one place). None names the companion. */
export const CHAT_V2_TRAIL_WORDS = Object.freeze({
  notSaved: "The earlier conversation for this deck wasn't saved.",
  outline: 'Outline',
  slides: (count: number): string => `${count} ${count === 1 ? 'slide' : 'slides'}`,
  deckReady: 'Deck ready',
})

/** "Outline · 10 slides" (or "Outline" when the frame names no slides). */
export function chatV2TrailOutlineWords(slideCount: number | null | undefined): string {
  return typeof slideCount === 'number' && Number.isInteger(slideCount) && slideCount > 0 ? `${CHAT_V2_TRAIL_WORDS.outline} · ${CHAT_V2_TRAIL_WORDS.slides(slideCount)}` : CHAT_V2_TRAIL_WORDS.outline
}

/** What the saved rows of an opened session hold (GET /api/sessions/[id] messages: { id, messageType, payload, userText }). */
export interface ChatV2TrailRestore {
  /** The session has a built deck (an outline preview or a final deck). */
  hasDeck: boolean
  /** Your saved lines (rows with user text). */
  userRows: number
  /** Maya's saved lines (chat_message rows without user text; the thinking stream's passing lines are not counted). */
  mayaRows: number
  /** Other saved rows of the conversation: asks, outlines (not the blank deck's), deck-ready frames. */
  directorRows: number
  /** The ids of every saved row that is not yours: what "saved" means for the quiet lines. */
  restoredIds: readonly string[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The restore's facts, from the saved rows as the session route returns them and whether the session has a deck. */
export function chatV2TrailFromRows(rows: unknown, hasDeck: boolean): ChatV2TrailRestore {
  let userRows = 0, mayaRows = 0, directorRows = 0
  const restoredIds: string[] = []
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isRecord(row)) continue
    if (typeof row.userText === 'string' && row.userText) { userRows++; continue }
    if (typeof row.id === 'string' && row.id) restoredIds.push(row.id)
    const payload = isRecord(row.payload) ? row.payload : {}
    if (row.messageType === 'chat_message') { if (payload.ephemeral !== true && typeof payload.text === 'string' && payload.text.trim()) mayaRows++; continue }
    if (row.messageType === 'slide_update' && payload.is_blank === true) continue
    if (row.messageType === 'action_request' || row.messageType === 'slide_update' || row.messageType === 'presentation_url') directorRows++
  }
  return { hasDeck: hasDeck === true, userRows, mayaRows, directorRows, restoredIds }
}

/** 1. The socket asks Director for its history (skip_history=false): a deck whose saved rows hold none of Maya's lines. */
export function chatV2TrailForceHistory(restore: ChatV2TrailRestore | null | undefined): boolean {
  return !!restore && restore.hasDeck && restore.mayaRows === 0
}

/** What Director's sync_response says about its own history. */
export interface ChatV2TrailSync { action: string | null; messageCount: number | null; hasStrawman: boolean }
export function chatV2TrailSyncOf(payload: unknown): ChatV2TrailSync {
  const p = isRecord(payload) ? payload : {}
  const count = typeof p.message_count === 'number' && Number.isInteger(p.message_count) && p.message_count >= 0 ? p.message_count : null
  return { action: typeof p.action === 'string' ? p.action : null, messageCount: count, hasStrawman: p.has_strawman === true }
}

/** 2. Neither store has a trail, for a deck that came from a conversation. */
export function chatV2TrailNotSaved(restore: ChatV2TrailRestore | null | undefined, sync: ChatV2TrailSync | null | undefined): boolean {
  if (!restore || !sync || !restore.hasDeck || restore.userRows > 0 || restore.mayaRows > 0) return false
  if (sync.messageCount !== 0) return false
  return restore.directorRows > 0 || sync.hasStrawman
}

/** The session row has a built deck: an outline preview or a final deck (the blank deck every new chat gets does not count). */
export function chatV2TrailHasDeck(session: unknown): boolean {
  if (!isRecord(session)) return false
  return [session.finalPresentationUrl, session.finalPresentationId, session.strawmanPreviewUrl, session.strawmanPresentationId].some(value => typeof value === 'string' && value.trim() !== '')
}

/** The number of slides a saved outline frame names (payload.slides), or null. */
export function chatV2TrailSlideCount(update: unknown): number | null {
  const payload = isRecord(update) && isRecord(update.payload) ? update.payload : null
  return payload && Array.isArray(payload.slides) && payload.slides.length > 0 ? payload.slides.length : null
}

// ---- the per-tab store ----------------------------------------------------------------------------------------------------------------------------------------------------
export interface ChatV2TrailEntry {
  readonly restore: ChatV2TrailRestore | null
  readonly restoredIds: ReadonlySet<string>
  readonly sync: ChatV2TrailSync | null
  readonly forceHistory: boolean
  readonly notSaved: boolean
}

export function createChatV2TrailStore() {
  const entries = new Map<string, ChatV2TrailEntry>()
  const listeners = new Set<() => void>()
  const put = (sessionId: string, next: Omit<ChatV2TrailEntry, 'notSaved'>) => {
    const entry: ChatV2TrailEntry = Object.freeze({ ...next, notSaved: chatV2TrailNotSaved(next.restore, next.sync) })
    entries.set(sessionId, entry)
    for (const listener of [...listeners]) listener()
  }
  return {
    /** The restore of an opened session (replaces what an earlier restore of it said; Director's answer is asked for again). */
    restored(sessionId: string, restore: ChatV2TrailRestore): void {
      if (typeof sessionId !== 'string' || !sessionId) return
      put(sessionId, { restore, restoredIds: new Set(restore.restoredIds), sync: null, forceHistory: chatV2TrailForceHistory(restore) })
    },
    /** The handshake: true after a restore that needs Director's history, until Director's sync for that session answers (a socket that never opened asks again; later reconnects do as before). */
    wantsHistory(sessionId: string): boolean {
      return entries.get(sessionId)?.forceHistory === true
    },
    /** Director's sync_response for a session this tab restored: the history was asked for, and Director says how much it has. */
    synced(sessionId: string, payload: unknown): void {
      const entry = entries.get(sessionId)
      if (!entry || !entry.restore) return
      put(sessionId, { ...entry, sync: chatV2TrailSyncOf(payload), forceHistory: false })
    },
    get(sessionId: string | null | undefined): ChatV2TrailEntry | null {
      return typeof sessionId === 'string' && sessionId ? entries.get(sessionId) ?? null : null
    },
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    /** Tests. */
    reset(): void { entries.clear(); for (const listener of [...listeners]) listener() },
  }
}

/** This tab's one store. */
export const studioChatV2Trail = createChatV2TrailStore()
