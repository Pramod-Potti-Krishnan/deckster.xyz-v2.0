// PK-2012-K (21 Dec 2026, PK approved PROGRAM-HEART's design): the Studio chat panel's new top bar and new bottom message box. Only the panel's top and bottom change; the thread between them stays.
// NEXT_PUBLIC_STUDIO_CHAT_V2, exact "true", default off, build-time (a literal env read, so Next inlines it). It counts only inside the Studio v4 shell (NEXT_PUBLIC_STUDIO_V4_SHELL, exact "true").
// Off, the Builder page and the composer are byte for byte what they were: every line this change adds to an existing file carries the marker CHAT-V2 (scripts/studio-chat-v2-strip.mjs takes them out).
//
// TOP (T3): Maya's photo (38 px, teal ring, a green dot while the Director socket is connected), the deck name, under it "with Maya · N slides · saved" (before a deck exists: "New deck", "with Maya"); right, in order:
// Call, Video (the call's own start handler), History (the page's past-chats panel), New chat (the page's new-chat handler).
// BOTTOM: one rounded box. Left a round "+" (Attach files, which takes pictures too, and Add from Google Drive; Theme and Template open the composer's existing pickers to the side). Right the speed button (four-bar meter + the speed's name),
// the microphone (starts the call, audio: the call stays the only thing in Studio that asks for the microphone) and Send (Stop while Maya builds). Chosen theme, template and files are chips inside the box.
// SPEED: Light (L1), Medium (L2), High (L3), Extra High (L4) are the thinking levels fast, balanced, best, max (lib/studio-thinking-levels.ts; the stored and sent values are those level ids, unchanged); High and
// Extra High are on the scale only where the existing gate puts them there
// (NEXT_PUBLIC_STUDIO_THINKING_LEVELS_DIRECT_PREVIEW); elsewhere they are drawn greyed and marked "Soon". ADVANCED: Web search, Deep research and Your knowledge are the composer's three existing research
// switches (data.web_search, data.deep_research, data.use_knowledge_graph on the wire, unchanged). The speed and the three switches are kept per deck and remembered for next time (this browser's storage).
// Pure: nothing here sends or fetches; the storage helpers take the storage they write to.
import { LEVEL_COPY, levelRefusal, thinkingStops, type ThinkingLevel, type ThinkingFlags } from '@/lib/studio-thinking-levels'
import type { AgentPlan } from '@/lib/studio-agent-mode'

export const STUDIO_CHAT_V2 = process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'

/** The switch: exact "true", and only inside the Studio shell. */
export const studioChatV2On = (): boolean => process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_CHAT_V2

/** Maya's photo: the stock companion pack already committed under public/companions/maya (its 96 px icon, crisp at 38 px on a 2x screen). */
export const CHAT_V2_MAYA_PHOTO = '/companions/maya/icon-96.webp'

export const CHAT_V2_WORDS = {
  companion: 'Maya',
  withCompanion: 'with Maya',
  newDeck: 'New deck',
  untitled: 'Untitled deck',
  saved: 'saved',
  saving: 'saving…',
  placeholder: 'Ask for a change, or describe a new deck…',
  headerLabel: 'Chat with Maya',
  online: 'Maya is online',
  offline: 'Maya is offline',
  call: 'Call Maya',
  video: 'Video call with Maya',
  history: 'Past chats',
  newChat: 'New chat',
  plus: 'Add files, a theme or a template',
  attachFiles: 'Attach files',
  attachNote: 'PDF, Word, Excel, pictures',
  addDrive: 'Add from Google Drive',
  theme: 'Theme',
  template: 'Template',
  none: 'None',
  speed: 'Thinking mode',
  advanced: 'Advanced options',
  allOn: 'All sources on',
  footnote: 'Web search is on by default. Changes apply to this deck; we remember them for next time.',
  soon: 'Soon',
  previewSoon: 'Coming soon: runs as Medium for now.',
  mic: 'Talk to Maya',
  send: 'Send message',
  stop: 'Stop',
  stopTemplate: 'Stop template reuse',
  remove: (name: string) => `Remove ${name}`,
  drop: 'Drop files to attach',
  lockedSources: 'Locked for this deck: its outline is already written.',
  slides: (n: number) => `${n} ${n === 1 ? 'slide' : 'slides'}`,
  off: (n: number) => `${n} off`,
} as const

export type ChatV2SwitchId = 'web' | 'deep' | 'knowledge'
export const CHAT_V2_SWITCHES: readonly { id: ChatV2SwitchId; title: string; caption: string }[] = [
  { id: 'web', title: 'Web search', caption: 'Live facts and figures from the web' },
  { id: 'deep', title: 'Deep research', caption: 'Longer research on the topic' },
  { id: 'knowledge', title: 'Your knowledge', caption: 'Your connected drives and documents' },
]

// ---- the header ---------------------------------------------------------------------------------------------------------------------------------------------
export interface ChatV2HeaderInput {
  /** A deck is open (the page's own test: a presentation, and not an untouched blank one). */
  hasDeck: boolean
  /** The deck's name (Director's main title), if any. */
  deckName?: string | null
  slideCount?: number | null
  /** The viewer's save state as the top bar already reads it (lib/studio-top-bar-v2.ts); null when nothing is reported. */
  saveState?: 'saved' | 'saving' | 'unsaved' | 'error' | null
  /** No history row yet (the hygiene flag's unsaved session): "saved" is then not said. */
  sessionUnsaved?: boolean
}
/** The title and the line under it. "saved" only when the viewer reports the deck saved and the session has its row; "saving…" while it saves; nothing otherwise. */
export function chatV2Header(input: ChatV2HeaderInput): { title: string; line: string } {
  if (!input.hasDeck) return { title: CHAT_V2_WORDS.newDeck, line: CHAT_V2_WORDS.withCompanion }
  const name = typeof input.deckName === 'string' && input.deckName.trim() ? input.deckName.trim() : CHAT_V2_WORDS.untitled
  const parts: string[] = [CHAT_V2_WORDS.withCompanion]
  if (typeof input.slideCount === 'number' && Number.isFinite(input.slideCount) && input.slideCount > 0) parts.push(CHAT_V2_WORDS.slides(Math.round(input.slideCount)))
  if (input.saveState === 'saved' && !input.sessionUnsaved) parts.push(CHAT_V2_WORDS.saved)
  else if (input.saveState === 'saving') parts.push(CHAT_V2_WORDS.saving)
  return { title: name, line: parts.join(' · ') }
}

/**
 * The online dot and, when the socket is not open, the words that take the place of "saved" in the line (the old header's own words: connection state and reconnect status as the Director hook reports them).
 * Connected: a green dot and no words. Loading the conversation: no words either (the box says so).
 */
export function chatV2Connection(state: 'connecting' | 'connected' | 'disconnected' | 'error', reconnect: string | undefined, loading: boolean): { dot: 'online' | 'waiting' | 'offline'; words: string | null } {
  if (state === 'connected') return { dot: 'online', words: null }
  if (loading) return { dot: 'waiting', words: null }
  if (reconnect === 'superseded') return { dot: 'offline', words: 'Open in another tab' }
  if (reconnect === 'scheduled') return { dot: 'waiting', words: 'Reconnecting…' }
  if (reconnect === 'paused_offline') return { dot: 'offline', words: 'Offline, will retry' }
  if (reconnect === 'exhausted') return { dot: 'offline', words: "Couldn't reconnect" }
  if (state === 'connecting') return { dot: 'waiting', words: 'Connecting…' }
  return { dot: 'offline', words: state === 'error' ? 'Connection error' : 'Disconnected' }
}

// ---- the theme chip's swatch ----------------------------------------------------------------------------------------------------------------------------------
const HEX = /^#[0-9a-fA-F]{6}$/ // the same test as isValidThemeHex (lib/theme-builder.ts)
/** The colour the theme menu itself shows for a choice: a saved theme's primary override or its custom colour, else the brand colour of a custom choice; none for Auto or a preset (the menu draws no swatch for those either). */
export function chatV2ThemeColor(selection: unknown, savedPayload?: unknown): string | undefined {
  const primary = (value: unknown): string | undefined => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
    const raw = value as { mode?: unknown; primary_hex?: unknown; color_overrides?: { primary?: unknown } | null }
    const override = raw.color_overrides && typeof raw.color_overrides === 'object' ? raw.color_overrides.primary : undefined
    if (typeof override === 'string' && HEX.test(override)) return override
    if (raw.mode === 'custom' && typeof raw.primary_hex === 'string' && HEX.test(raw.primary_hex)) return raw.primary_hex
    return undefined
  }
  return primary(savedPayload) ?? primary(selection)
}

// ---- the speed menu -----------------------------------------------------------------------------------------------------------------------------------------
export type ChatV2SpeedId = 'light' | 'medium' | 'high' | 'extra-high'
export interface ChatV2SpeedRowSpec { id: ChatV2SpeedId; level: Exclude<ThinkingLevel, 'auto'>; name: string; bars: 1 | 2 | 3 | 4; line: string }
/** The four rows, quickest first: the design's names over the existing levels (Light L1 "fast", Medium L2 "balanced", High L3 "best", Extra High L4 "max"). No time estimates: none has been measured. */
export const CHAT_V2_SPEED_ROWS: readonly ChatV2SpeedRowSpec[] = [
  { id: 'light', level: 'fast', name: 'Light', bars: 1, line: 'Quick draft from your words and files.' },
  { id: 'medium', level: 'balanced', name: 'Medium', bars: 2, line: 'Best everyday choice.' },
  { id: 'high', level: 'best', name: 'High', bars: 3, line: 'Digs deeper and checks every figure.' },
  { id: 'extra-high', level: 'max', name: 'Extra High', bars: 4, line: 'Our strongest model end to end.' },
]
export interface ChatV2SpeedRow extends ChatV2SpeedRowSpec {
  /** selectable: on the scale and usable on this plan; refused: on the scale, not on this plan (the line says why); soon: not on the scale (the L3/L4 gate keeps it hidden), greyed and marked Soon. */
  state: 'selectable' | 'refused' | 'soon'
  selected: boolean
  note: string | null
}
/** The rows for a plan and the level the page shows, from the existing gate (thinkingStops: Best and Max are on the scale only with the direct preview) and the existing refusals and words. */
export function chatV2SpeedRows(value: ThinkingLevel, plan: AgentPlan | null | undefined, flags?: ThinkingFlags): ChatV2SpeedRow[] {
  const stops = thinkingStops(plan, flags) // the existing gate (undefined flags: the build's own, as the level picker reads them)
  return CHAT_V2_SPEED_ROWS.map(spec => {
    const stop = stops.find(s => s.id === spec.level)
    if (!stop) return { ...spec, state: 'soon' as const, selected: false, note: CHAT_V2_WORDS.soon }
    if (stop.disabled) return { ...spec, state: 'refused' as const, selected: value === spec.level, note: null, line: levelRefusal(spec.level, plan, flags) ?? spec.line }
    return { ...spec, state: 'selectable' as const, selected: value === spec.level, note: null, line: stop.comingSoon ? CHAT_V2_WORDS.previewSoon : spec.line } // the preview without a live route: it runs as Medium (the existing words say "Balanced")
  })
}
/** What the speed button shows: the chosen row's name and bars; Auto (nothing chosen yet, Deckster picks) shows "Auto" and an empty meter. */
export function chatV2SpeedButton(value: ThinkingLevel): { name: string; bars: 0 | 1 | 2 | 3 | 4 } {
  const row = CHAT_V2_SPEED_ROWS.find(r => r.level === value)
  return row ? { name: row.name, bars: row.bars } : { name: LEVEL_COPY.label.auto, bars: 0 }
}

// ---- the advanced switches ----------------------------------------------------------------------------------------------------------------------------------
export interface ChatV2Sources { web: boolean; deep: boolean; knowledge: boolean }
/** How many of the switches a person can use are off ("Your knowledge" counts only once its access is ready), the closed row's words, and whether the speed button carries the dot. */
export function chatV2Advanced(sources: ChatV2Sources, knowledgeReady: boolean): { off: number; label: string; dot: boolean } {
  const off = (sources.web ? 0 : 1) + (sources.deep ? 0 : 1) + (knowledgeReady && !sources.knowledge ? 1 : 0)
  return { off, label: off === 0 ? CHAT_V2_WORDS.allOn : CHAT_V2_WORDS.off(off), dot: off > 0 }
}

// ---- kept per deck, remembered for next time ------------------------------------------------------------------------------------------------------------------
export interface ChatV2Prefs extends ChatV2Sources { speed: ThinkingLevel }
export const CHAT_V2_DEFAULT_PREFS: Readonly<ChatV2Prefs> = Object.freeze({ speed: 'auto', web: true, deep: false, knowledge: false })
export const CHAT_V2_MAX_DECKS = 40
const LEVELS: readonly string[] = ['auto', 'fast', 'balanced', 'best', 'max']
export interface ChatV2Storage { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void }
interface Stored { last?: ChatV2Prefs; decks?: Record<string, ChatV2Prefs>; order?: string[] }

/** One storage entry per signed-in account (an account's choices never show for another account on the same browser). */
export const chatV2PrefsKey = (account: string): string => `deckster.studio-chat-v2.prefs.v1.${account}`
/** Deep research includes web search: a record that says deep on and web off is read as both on (the page's own handlers keep the same rule). */
export function chatV2Normalise(input: unknown): ChatV2Prefs | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null
  const raw = input as Record<string, unknown>
  if (typeof raw.web !== 'boolean' || typeof raw.deep !== 'boolean' || typeof raw.knowledge !== 'boolean') return null
  const speed = typeof raw.speed === 'string' && LEVELS.includes(raw.speed) ? raw.speed as ThinkingLevel : 'auto'
  return { speed, web: raw.web || raw.deep, deep: raw.deep, knowledge: raw.knowledge }
}
function readStored(storage: ChatV2Storage | null | undefined, account: string): Stored {
  if (!storage || !account) return {}
  try {
    const parsed = JSON.parse(storage.getItem(chatV2PrefsKey(account)) || '{}') as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Stored : {}
  } catch { return {} }
}
/** This deck's own record, else the last choice made on any deck, else the defaults (Web search on, Deep research and Your knowledge off, speed left to Deckster: PK-2012-L2). */
export function chatV2ReadPrefs(storage: ChatV2Storage | null | undefined, account: string | null, deck: string | null): { prefs: ChatV2Prefs; from: 'deck' | 'last' | 'default' } {
  if (!account) return { prefs: { ...CHAT_V2_DEFAULT_PREFS }, from: 'default' }
  const stored = readStored(storage, account)
  const own = deck && stored.decks && Object.prototype.hasOwnProperty.call(stored.decks, deck) ? chatV2Normalise(stored.decks[deck]) : null
  if (own) return { prefs: own, from: 'deck' }
  const last = chatV2Normalise(stored.last)
  if (last) return { prefs: last, from: 'last' }
  return { prefs: { ...CHAT_V2_DEFAULT_PREFS }, from: 'default' }
}
/** Writes a choice for this deck (when it has an id) and as the last choice; keeps the newest CHAT_V2_MAX_DECKS decks. A storage that throws (private mode, full) is ignored. */
export function chatV2WritePrefs(storage: ChatV2Storage | null | undefined, account: string | null, deck: string | null, prefs: ChatV2Prefs): void {
  if (!storage || !account) return
  const clean = chatV2Normalise(prefs)
  if (!clean) return
  const stored = readStored(storage, account)
  const decks: Record<string, ChatV2Prefs> = stored.decks && typeof stored.decks === 'object' ? { ...stored.decks } : {}
  let order = Array.isArray(stored.order) ? stored.order.filter(id => typeof id === 'string' && id in decks) : []
  if (deck) {
    decks[deck] = clean
    order = [...order.filter(id => id !== deck), deck]
    while (order.length > CHAT_V2_MAX_DECKS) delete decks[order.shift() as string]
  }
  try { storage.setItem(chatV2PrefsKey(account), JSON.stringify({ last: clean, decks, order })) } catch { /* storage full or blocked: the choice still applies to this page */ }
}

/**
 * The one step that brings the page's three switches to the remembered choice, or null when nothing needs doing. Never while the research settings are locked (Director froze them with the outline), and
 * "Your knowledge" only once its access is ready (the page turns it off otherwise). Web first: turning web search off also turns deep research off, turning deep research on also turns web search on
 * (the page's own handlers), so one step at a time reaches the choice without a contradiction.
 */
export function chatV2NextSourceStep(want: ChatV2Sources, have: ChatV2Sources, opts: { locked: boolean; knowledgeReady: boolean }): { id: ChatV2SwitchId; on: boolean } | null {
  if (opts.locked) return null
  const target = { web: want.web || want.deep, deep: want.deep }
  if (target.deep && !have.deep) return { id: 'deep', on: true }
  if (target.web !== have.web) return { id: 'web', on: target.web }
  if (target.deep !== have.deep) return { id: 'deep', on: target.deep }
  if (opts.knowledgeReady && want.knowledge !== have.knowledge) return { id: 'knowledge', on: want.knowledge }
  return null
}
