interface TranscriptMessage {
  message_id: string;
  session_id: string;
  type: string;
}

/** Restore a DB snapshot without losing newer messages from the same session.
 * Sources run oldest-to-newest; replayed action cards keep their exact IDs and
 * the in-memory card wins over an older persisted version of that ID.
 */
export function mergeDirectorChatHistory<T extends TranscriptMessage>(
  sessionId: string,
  ...sources: ReadonlyArray<readonly T[]>
): T[] {
  const messages = new Map<string, T>();
  for (const source of sources) {
    for (const message of source) {
      if (message.session_id !== sessionId || message.type === 'build_control_capability') continue;
      messages.set(message.message_id, message);
    }
  }
  return Array.from(messages.values());
}

/** Director's naive ISO history timestamps are UTC, as are explicit ISO zones. */
export function directorHistoryTimestamp(timestamp: unknown): number {
  if (typeof timestamp !== 'string' || timestamp.trim().length === 0) return NaN;
  const value = timestamp.trim();
  const normalized = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`;
  return Date.parse(normalized);
}

/** Match each local user turn to at most one Director replay. A different-ID
 * replay is an echo only when exact text and finite event timestamps agree.
 * Equal prose alone cannot identify an older or newer user turn.
 */
export function missingDirectorUserTurns<T extends TranscriptMessage & {
  role?: string;
  payload?: unknown;
  content?: string;
  timestamp?: string;
}>(sessionId: string, messages: readonly T[], local: readonly { id: string; text: string; timestamp?: number }[]): T[] {
  const replay = messages.filter(message => message.session_id === sessionId && message.role === 'user');
  const matchedLocal = new Set<number>();
  const matchedReplay = new Set<string>();
  // Reserve exact matches first; an earlier content match must not steal a
  // later turn whose ID already identifies its corresponding local record.
  for (const message of replay) {
    const index = local.findIndex((turn, i) => !matchedLocal.has(i) && turn.id === message.message_id);
    if (index >= 0) {
      matchedLocal.add(index);
      matchedReplay.add(message.message_id);
    }
  }
  return replay.filter(message => {
    if (matchedReplay.has(message.message_id)) return false;
    const text = (message.payload as { text?: string } | undefined)?.text || message.content || '';
    const timestamp = directorHistoryTimestamp(message.timestamp);
    if (!Number.isFinite(timestamp)) return true;
    const index = local.findIndex((turn, i) => !matchedLocal.has(i)
      && turn.text === text
      && Number.isFinite(turn.timestamp)
      && turn.timestamp === timestamp);
    if (index < 0) return true;
    matchedLocal.add(index);
    return false;
  });
}

export interface PersistedChatMessage {
  id: string;
  messageType: string;
  timestamp: string;
  payload: unknown;
  userText?: string;
}

export interface ChatSaveResult {
  saved: number;
  failed: number;
  total: number;
}

export interface ChatSaveSnapshot {
  ownerUserId: string;
  sessionId: string;
  messages: PersistedChatMessage[];
}

/** Pending saves retain the owner/session captured at enqueue time. */
export class DirectorChatSaveQueue {
  private pending = new Map<string, {
    ownerUserId: string;
    sessionId: string;
    message: PersistedChatMessage;
  }>();

  enqueue(ownerUserId: string, sessionId: string, message: PersistedChatMessage): void {
    this.pending.set(JSON.stringify([ownerUserId, sessionId, message.id]), { ownerUserId, sessionId, message });
  }

  snapshots(ownerUserId: string): ChatSaveSnapshot[] {
    const groups = new Map<string, ChatSaveSnapshot>();
    for (const item of this.pending.values()) {
      if (item.ownerUserId !== ownerUserId) continue;
      let group = groups.get(item.sessionId);
      if (!group) {
        group = { ownerUserId, sessionId: item.sessionId, messages: [] };
        groups.set(item.sessionId, group);
      }
      group.messages.push(item.message);
    }
    return Array.from(groups.values());
  }

  acknowledge(snapshot: ChatSaveSnapshot, result: ChatSaveResult | null): boolean {
    // The API returns counts, not successful IDs. A partial batch must remain
    // intact for its idempotent upsert retry; guessing which rows saved loses data.
    if (!result || result.failed !== 0 || result.saved !== snapshot.messages.length || result.total !== snapshot.messages.length) return false;
    for (const message of snapshot.messages) {
      const key = JSON.stringify([snapshot.ownerUserId, snapshot.sessionId, message.id]);
      // A new frame with the same ID may have updated an action while saving.
      if (this.pending.get(key)?.message === message) this.pending.delete(key);
    }
    return true;
  }

  size(ownerUserId: string): number {
    return this.snapshots(ownerUserId).reduce((total, batch) => total + batch.messages.length, 0);
  }
}
// CHAT-V2-FIX-R (PK-2012-P slice R, F4; used only with NEXT_PUBLIC_STUDIO_CHAT_V2 on): Director's history replays (ids msg_hist_…) paired with the live or saved rows they repeat.
// CHAT-V2-FIX-R  A replay is paired with a non-replay twin of the same role whose words match (trimmed, runs of white space as one space) and whose time is within the window;
// CHAT-V2-FIX-R  one-to-one, nearest time first, oldest replay first; a replay with no twin is kept. Pure: the callers pass the switch's decision, rows and the clock in.
export const HISTORY_REPLAY_PREFIX = 'msg_hist_' // CHAT-V2-FIX-R
export const REPLAY_PAIR_WINDOW_MS = 120_000 // CHAT-V2-FIX-R
export interface HistoryReplayRow { id: string; role: 'user' | 'assistant'; text: string; at: number } // CHAT-V2-FIX-R: at in ms, NaN when unknown
export const isHistoryReplayId = (id: unknown): id is string => typeof id === 'string' && id.startsWith(HISTORY_REPLAY_PREFIX) // CHAT-V2-FIX-R
const historyReplayWords = (text: unknown): string => typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '' // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  The pairs, replay id -> twin id. Pass the map you keep to add to it: a replay already in it stays paired, and its twin is not given to another replay.
export function pairHistoryReplays(rows: readonly (HistoryReplayRow | null | undefined)[], windowMs: number = REPLAY_PAIR_WINDOW_MS, paired: Map<string, string> = new Map()): Map<string, string> { // CHAT-V2-FIX-R
  const replays = new Map<string, { row: HistoryReplayRow; words: string }>() // CHAT-V2-FIX-R: one per id (a replay saved earlier and replayed again is one turn)
  const twins: { row: HistoryReplayRow; words: string; order: number }[] = [] // CHAT-V2-FIX-R
  rows.forEach((row, order) => { // CHAT-V2-FIX-R
    const words = row ? historyReplayWords(row.text) : '' // CHAT-V2-FIX-R
    if (!row || !words) return // CHAT-V2-FIX-R
    if (isHistoryReplayId(row.id)) { if (!replays.has(row.id)) replays.set(row.id, { row, words }) } // CHAT-V2-FIX-R
    else if (Number.isFinite(row.at)) twins.push({ row, words, order }) // CHAT-V2-FIX-R
  }) // CHAT-V2-FIX-R
  const used = new Set(paired.values()) // CHAT-V2-FIX-R
  const waiting = [...replays.values()].filter(r => !paired.has(r.row.id) && Number.isFinite(r.row.at)).sort((a, b) => a.row.at - b.row.at) // CHAT-V2-FIX-R: oldest replay first
  for (const { row, words } of waiting) { // CHAT-V2-FIX-R
    let best: (typeof twins)[number] | null = null // CHAT-V2-FIX-R
    for (const twin of twins) { // CHAT-V2-FIX-R
      if (used.has(twin.row.id) || twin.row.role !== row.role || twin.words !== words) continue // CHAT-V2-FIX-R
      const gap = Math.abs(twin.row.at - row.at) // CHAT-V2-FIX-R
      if (gap > windowMs) continue // CHAT-V2-FIX-R
      const bestGap = best ? Math.abs(best.row.at - row.at) : Infinity // CHAT-V2-FIX-R
      if (gap < bestGap || (best && gap === bestGap && (twin.row.at < best.row.at || (twin.row.at === best.row.at && twin.order < best.order)))) best = twin // CHAT-V2-FIX-R: nearest, then the earlier
    } // CHAT-V2-FIX-R
    if (best) { paired.set(row.id, best.row.id); used.add(best.row.id) } // CHAT-V2-FIX-R
  } // CHAT-V2-FIX-R
  return paired // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  The rows without the paired replays (every row with a paired replay's id). Rows `read` returns null for are kept, in order.
export function collapseHistoryReplays<T>(rows: readonly T[], read: (row: T) => HistoryReplayRow | null, windowMs: number = REPLAY_PAIR_WINDOW_MS): T[] { // CHAT-V2-FIX-R
  const seen = rows.map(read) // CHAT-V2-FIX-R
  const paired = pairHistoryReplays(seen, windowMs) // CHAT-V2-FIX-R
  return rows.filter((_, i) => { const row = seen[i]; return !(row && paired.has(row.id)) }) // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  Director's own time for a frame: payload.original_timestamp (the stored time of a replayed turn, ISO UTC; Director sends it once its companion train is live) when it reads as a time,
// CHAT-V2-FIX-R  else the frame's timestamp; NaN when neither does (the callers then use the browser's clock).
export function directorFrameTime(message: { timestamp?: unknown; payload?: unknown } | null | undefined): number { // CHAT-V2-FIX-R
  const original = directorHistoryTimestamp((message?.payload as { original_timestamp?: unknown } | null | undefined)?.original_timestamp) // CHAT-V2-FIX-R
  return Number.isFinite(original) ? original : directorHistoryTimestamp(message?.timestamp) // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  A Director chat frame as the pairing reads it (a live, saved or replayed chat_message; null for any other frame and for the thinking stream's passing lines).
// CHAT-V2-FIX-R  Its time is Director's own (directorFrameTime: the replay carries the turn's time, so like is compared with like), else the time the browser stamped on it.
export function directorFrameReplayRow(message: unknown): HistoryReplayRow | null { // CHAT-V2-FIX-R
  if (!message || typeof message !== 'object') return null // CHAT-V2-FIX-R
  const m = message as { message_id?: unknown; type?: unknown; role?: unknown; content?: unknown; timestamp?: unknown; clientTimestamp?: unknown; payload?: { text?: unknown; ephemeral?: unknown } | null } // CHAT-V2-FIX-R
  if (m.type !== 'chat_message' || typeof m.message_id !== 'string' || m.payload?.ephemeral === true) return null // CHAT-V2-FIX-R
  const text = (typeof m.payload?.text === 'string' && m.payload.text) || (typeof m.content === 'string' && m.content) || '' // CHAT-V2-FIX-R
  const director = directorFrameTime(m) // CHAT-V2-FIX-R
  const at = Number.isFinite(director) ? director : typeof m.clientTimestamp === 'number' && Number.isFinite(m.clientTimestamp) ? m.clientTimestamp : NaN // CHAT-V2-FIX-R
  return { id: m.message_id, role: m.role === 'user' ? 'user' : 'assistant', text, at } // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  A row of the thread's combined list (MessageList): your turns ({ messageType: 'user', id, text, timestamp }) and Director's frames.
export function transcriptReplayRow(entry: unknown): HistoryReplayRow | null { // CHAT-V2-FIX-R
  if (!entry || typeof entry !== 'object') return null // CHAT-V2-FIX-R
  const e = entry as { messageType?: unknown; id?: unknown; text?: unknown; timestamp?: unknown } // CHAT-V2-FIX-R
  if (e.messageType !== 'user') return directorFrameReplayRow(entry) // CHAT-V2-FIX-R
  return typeof e.id === 'string' ? { id: e.id, role: 'user', text: typeof e.text === 'string' ? e.text : '', at: typeof e.timestamp === 'number' ? e.timestamp : NaN } : null // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  The ids of the replays in this session's frames that have a twin among your turns or the frames (what must not be saved again).
export function pairedHistoryReplayIds(sessionId: string, messages: readonly unknown[], local: readonly { id: string; text: string; timestamp?: number }[], windowMs: number = REPLAY_PAIR_WINDOW_MS): Set<string> { // CHAT-V2-FIX-R
  const frames = messages.filter(m => !!m && typeof m === 'object' && (m as { session_id?: unknown }).session_id === sessionId) // CHAT-V2-FIX-R
  const rows = [...local.map(turn => transcriptReplayRow({ messageType: 'user', ...turn })), ...frames.map(directorFrameReplayRow)] // CHAT-V2-FIX-R
  return new Set(pairHistoryReplays(rows, windowMs).keys()) // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  missingDirectorUserTurns with the window: a replayed user turn (msg_hist_) is missing only when no turn of yours pairs with it; any other frame keeps the exact rule above.
export function missingDirectorUserTurnsPaired<T extends TranscriptMessage & { role?: string; payload?: unknown; content?: string; timestamp?: string }>(sessionId: string, messages: readonly T[], local: readonly { id: string; text: string; timestamp?: number }[]): T[] { // CHAT-V2-FIX-R
  const exact = new Set(missingDirectorUserTurns(sessionId, messages, local)) // CHAT-V2-FIX-R
  const localIds = new Set(local.map(turn => turn.id)) // CHAT-V2-FIX-R
  const paired = pairedHistoryReplayIds(sessionId, messages, local) // CHAT-V2-FIX-R
  return messages.filter(m => m.session_id === sessionId && m.role === 'user' && (isHistoryReplayId(m.message_id) ? !localIds.has(m.message_id) && !paired.has(m.message_id) : exact.has(m))) // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  The time the socket stamps on a frame: a replay gets the time Director says the turn was said (directorFrameTime); any other frame keeps the browser's clock (fallback).
export function historyReplayClientTimestamp(message: { message_id?: unknown; timestamp?: unknown; payload?: unknown } | null | undefined, fallback: number): number { // CHAT-V2-FIX-R
  if (!message || !isHistoryReplayId(message.message_id)) return fallback // CHAT-V2-FIX-R
  const at = directorFrameTime(message) // CHAT-V2-FIX-R: payload.original_timestamp, then the frame's timestamp, then the browser's clock
  return Number.isFinite(at) ? at : fallback // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
// CHAT-V2-FIX-R  The socket's check before it adds a frame: true when the frame is Director's replay of a Maya line already in the thread. `paired` is the socket's own map,
// CHAT-V2-FIX-R  kept for its life: a replay seen again stays paired, and a line is paired with one replay only (two equal lines a minute apart stay two).
export function isPairedAssistantReplay(message: unknown, thread: readonly unknown[], paired: Map<string, string>, windowMs: number = REPLAY_PAIR_WINDOW_MS): boolean { // CHAT-V2-FIX-R
  const row = directorFrameReplayRow(message) // CHAT-V2-FIX-R
  if (!row || row.role !== 'assistant' || !isHistoryReplayId(row.id)) return false // CHAT-V2-FIX-R
  if (paired.has(row.id)) return true // CHAT-V2-FIX-R
  const sid = (message as { session_id?: unknown }).session_id // CHAT-V2-FIX-R
  const twins = thread.filter(m => { const s = !!m && typeof m === 'object' ? (m as { session_id?: unknown }).session_id : undefined; return !sid || !s || s === sid }).map(directorFrameReplayRow) // CHAT-V2-FIX-R
  pairHistoryReplays([row, ...twins.filter(t => !!t && t.role === 'assistant' && !isHistoryReplayId(t.id))], windowMs, paired) // CHAT-V2-FIX-R: only this replay is offered
  return paired.has(row.id) // CHAT-V2-FIX-R
} // CHAT-V2-FIX-R
