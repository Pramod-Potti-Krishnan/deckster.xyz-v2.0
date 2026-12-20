// Knowledge search moment in the Studio chat (WP-8, NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH, default off, build-time: a literal env read so Next inlines it).
// On, and only inside the Studio v4 shell: Director's `knowledge_search` frames are read (never shown as chat messages), the person's two choices (leave a fact
// out, keep the older of two numbers) ride on the plan's accept message as `knowledge: {leave_out, keep_older}`, the browser's own folder ("this computer", lib/knowledge-local.ts)
// rides on a typed message as `local_docs`, and the chat's Google Drive picker is hidden (the old copy path goes off in the same release). Off, nothing here runs and nothing is sent.
// Import-free (types and words only), so a plain-node test can load it. State lives in this tab's memory only: no storage, no cookie, no request.

export const STUDIO_KNOWLEDGE_SEARCH = process.env.NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH === 'true'
/** The switch counts only inside the Studio v4 shell, like the other Studio switches. */
export const studioKnowledgeSearchOn = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_KNOWLEDGE_SEARCH
export const STUDIO_KNOWLEDGE_SEARCH_ON = studioKnowledgeSearchOn()

export const KNOWLEDGE_FRAME_TYPE = 'knowledge_search'
export const ACCEPT_PLAN_VALUE = 'accept_plan'
export const MAX_LOCAL_DOCS = 3
export const MAX_LOCAL_CHARS = 40000

export type KnowledgeSrc = 'web' | 'drive' | 'ms' | 'box' | 'dbx' | 'pc'
const SRC: readonly string[] = ['web', 'drive', 'ms', 'box', 'dbx', 'pc']
export type KnowledgePhase = 'searching' | 'found' | 'none'

/** A lane as Director sends it: `state` is "searching" (web, while it runs) or Researcher's "ok" | "timeout" | "error" | "ended" | "none". */
export interface KnowledgeLane { source: KnowledgeSrc; label: string; state: string; pct: number; line: string }
export interface KnowledgeOld { name: string; was: string; now: string; wasSrc: string; nowSrc: string; line: string; wasCite: string }
export interface KnowledgeFact { id: string; s: string; src: KnowledgeSrc; doc: string; why: string; big: string; cap: string; old?: KnowledgeOld }
export interface KnowledgeFrame { phase: KnowledgePhase; lanes: KnowledgeLane[]; facts: KnowledgeFact[]; missing: KnowledgeSrc[]; failed: boolean }

/** One file of the browser's folder as it goes to Director (lib/knowledge-local.ts makes them). */
export interface LocalDoc { name: string; modified_at: string; text: string }

const str = (v: unknown, max = 600): string => (typeof v === 'string' ? v.slice(0, max) : '')
const isSrc = (v: unknown): v is KnowledgeSrc => typeof v === 'string' && SRC.includes(v)

function readOld(raw: unknown): KnowledgeOld | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const old = { name: str(o.name), was: str(o.was, 80), now: str(o.now, 80), wasSrc: str(o.wasSrc), nowSrc: str(o.nowSrc), line: str(o.line), wasCite: str(o.wasCite) }
  return old.was && old.now ? old : undefined
}

/** The frame as the page may use it, or null when it is not a usable `knowledge_search` frame. A lane or fact that does not fit is dropped, never repaired. */
export function readKnowledgeFrame(raw: unknown): KnowledgeFrame | null {
  if (!raw || typeof raw !== 'object') return null
  const f = raw as Record<string, unknown>
  if (f.type !== KNOWLEDGE_FRAME_TYPE) return null
  if (f.phase !== 'searching' && f.phase !== 'found' && f.phase !== 'none') return null
  const lanes: KnowledgeLane[] = []
  for (const l of Array.isArray(f.lanes) ? f.lanes.slice(0, 8) : []) {
    if (!l || typeof l !== 'object') continue
    const o = l as Record<string, unknown>
    if (!isSrc(o.source)) continue
    const pct = typeof o.pct === 'number' && Number.isFinite(o.pct) ? Math.max(0, Math.min(100, Math.round(o.pct))) : 0
    lanes.push({ source: o.source, label: str(o.label, 80), state: str(o.state, 20), pct, line: str(o.line, 200) })
  }
  const facts: KnowledgeFact[] = []
  const seen = new Set<string>()
  for (const x of Array.isArray(f.facts) ? f.facts.slice(0, 40) : []) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const id = str(o.id, 128).trim()
    if (!id || seen.has(id) || !isSrc(o.src) || !str(o.s).trim()) continue
    seen.add(id)
    const old = readOld(o.old)
    facts.push({ id, s: str(o.s), src: o.src, doc: str(o.doc), why: str(o.why), big: str(o.big, 80), cap: str(o.cap), ...(old ? { old } : {}) })
  }
  const missing = (Array.isArray(f.missing) ? f.missing : []).filter(isSrc).filter((s, i, a) => a.indexOf(s) === i).slice(0, 5)
  return { phase: f.phase, lanes, facts, missing, failed: f.failed === true }
}

// ---------------------------------------------------------------------------------------------------------------- this tab's state (memory only)

export interface KnowledgeSearchState {
  sessionId: string
  frame: KnowledgeFrame
  /** Ids of facts the person unticked (left out). */
  off: readonly string[]
  /** Ids of listed facts whose older number the person chose to keep. */
  keepOlder: readonly string[]
  /** This turn's message carried the browser's folder, so a "this computer" lane is on its way. */
  localSent: boolean
}

let current: KnowledgeSearchState | null = null
let localSentFor: string | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(fn => fn())
const set = (next: KnowledgeSearchState | null) => { current = next; emit() }

export function subscribeKnowledgeSearch(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn) } }
export const getKnowledgeSearch = (): KnowledgeSearchState | null => current
/** Forget everything (tests, and a clean slate). */
export function resetKnowledgeSearch(): void { localSentFor = null; set(null) }

/**
 * The hook's one case: take a `knowledge_search` frame of THIS socket's session. A `searching` frame is a new search (the choices start over); `found` keeps
 * the choices that still name a listed fact. Returns whether the frame was taken. Off: nothing is taken.
 */
export function knowledgeSearchFrame(raw: unknown, socketSessionId: string | null | undefined): boolean {
  if (!STUDIO_KNOWLEDGE_SEARCH_ON) return false
  const frame = readKnowledgeFrame(raw)
  const sid = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).session_id : undefined
  if (!frame || typeof sid !== 'string' || !sid || sid !== socketSessionId) return false
  const sameSession = current?.sessionId === sid
  const listed = new Set(frame.facts.map(f => f.id))
  const keep = (ids: readonly string[]) => (sameSession && frame.phase !== 'searching' ? ids.filter(id => listed.has(id)) : [])
  set({ sessionId: sid, frame, off: keep(current?.off ?? []), keepOlder: keep(current?.keepOlder ?? []), localSent: localSentFor === sid })
  return true
}

/** Tick or untick a listed fact (unticked = left out of the deck). */
export function setKnowledgeFactOn(id: string, on: boolean): void {
  if (!current || !current.frame.facts.some(f => f.id === id)) return
  const off = current.off.filter(x => x !== id)
  set({ ...current, off: on ? off : [...off, id] })
}

/** Choose the older or the newest number of a listed fact that carries two. */
export function setKnowledgeKeepOlder(id: string, keep: boolean): void {
  if (!current || !current.frame.facts.some(f => f.id === id && f.old)) return
  const rest = current.keepOlder.filter(x => x !== id)
  set({ ...current, keepOlder: keep ? [...rest, id] : rest })
}

/** What the person chose, as the accept message carries it. */
export function knowledgeChoices(state: KnowledgeSearchState | null = current): { leave_out: string[]; keep_older: string[] } {
  if (!state) return { leave_out: [], keep_older: [] }
  const listed = new Set(state.frame.facts.map(f => f.id))
  return { leave_out: state.off.filter(id => listed.has(id)).slice(0, 50), keep_older: state.keepOlder.filter(id => listed.has(id)).slice(0, 50) }
}

/** The chat this tab shows changed: a search card of another chat is forgotten. */
export function knowledgeSearchSession(sessionId: string | null | undefined): void {
  if (localSentFor && localSentFor !== sessionId) localSentFor = null
  if (current && current.sessionId !== sessionId) set(null)
}

/** A typed message went out for this session: say whether it carried the browser's folder (so the "this computer" lane shows while Director searches). */
export function noteKnowledgeLocalSent(sessionId: string | null | undefined, sent: boolean): void {
  localSentFor = sent && sessionId ? sessionId : null
}

// ---------------------------------------------------------------------------------------------------------------- the message

export interface KnowledgeSendOptions { actionValue?: string; localDocs?: LocalDoc[] }
export interface KnowledgeMessageFields { local_docs?: LocalDoc[]; knowledge?: { leave_out: string[]; keep_older: string[] } }

/** Clean `local_docs` as Director takes them: at most 3 files, text up to 40,000 characters, nothing but the three string fields. */
export function cleanLocalDocs(docs: unknown): LocalDoc[] {
  if (!Array.isArray(docs)) return []
  const out: LocalDoc[] = []
  for (const d of docs) {
    if (!d || typeof d !== 'object') continue
    const o = d as Record<string, unknown>
    const text = typeof o.text === 'string' ? o.text.slice(0, MAX_LOCAL_CHARS) : ''
    if (!text.trim()) continue
    out.push({ name: str(o.name, 300), modified_at: str(o.modified_at, 64), text })
    if (out.length >= MAX_LOCAL_DOCS) break
  }
  return out
}

/**
 * Spread into user_message.data. Off: {} (no key at all). On: `local_docs` on a typed message that was given the folder's top files (an empty list clears the session's),
 * and `knowledge` on the plan's accept when a search is listed for this session and the person chose something.
 */
export function knowledgeMessageFields(options: KnowledgeSendOptions | undefined, sessionId: string | null | undefined, enabled: boolean = STUDIO_KNOWLEDGE_SEARCH_ON): KnowledgeMessageFields {
  if (!enabled || !options) return {}
  const out: KnowledgeMessageFields = {}
  if (!options.actionValue && options.localDocs) out.local_docs = cleanLocalDocs(options.localDocs)
  if (options.actionValue === ACCEPT_PLAN_VALUE && current && sessionId && current.sessionId === sessionId && current.frame.phase === 'found') {
    const choices = knowledgeChoices(current)
    if (choices.leave_out.length || choices.keep_older.length) out.knowledge = choices
  }
  return out
}
