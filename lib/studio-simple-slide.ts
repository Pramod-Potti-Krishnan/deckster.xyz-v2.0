// DECK-1 (26 Dec 2026; CHIEF CA2-1309.6, CA2-1312.4, CA2-1314.3; PK's "Yes, build both" is a yes to building only): Studio tells the person that a slide came out simpler than planned and lets them rebuild it once.
// Switch: NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED, on only for the exact string "true", default off, build-time. Off, nothing here is reached: every caller asks STUDIO_SIMPLE_SLIDE_ENABLED first, so the store is
// never fed, nothing is sent and nothing is drawn.
//
// The other half is Director's (H, streams/factory-v2/handovers/EXCHANGE-SLIDE-CONTRACT-1226.md, switch DIRECTOR_EXCHANGE_SLIDE_ENABLED):
//   the list   `simple_slides: [{n, slide_id, tried}]` in the payload of the build's closing frame (presentation_url) and of the answer on reconnect (sync_response). n counts from 1. A field that is absent changes
//              nothing; a list replaces what was shown; an entry that is not exactly { n: whole number >= 1, slide_id: text, tried: true | false } is left out.
//   the button `{ type: 'rebuild_simple_slide', data: { presentation_id, slide_id } }`, and after Director's `edited` and the person's yes the same with `person_said_yes: true` (the contract's name).
//   the answer `{ type: 'rebuild_simple_slide_result', payload: { outcome, slide_id, n } }` (the contract says "Director answers with the same table" and names no frame: this name is Studio's proposal, one
//              constant below). outcome: exchanged | not_better | failed | edited | gone | unclear. For `exchanged`, slide_id is the NEW slide's id.
// What the person sees: one card where the deck is reported ready ("Slide 6 is simpler than planned." and "Rebuild this slide"; several slides: one card, one row and one button each), and a small "Simpler" mark
// on the slide in the slide strip until it is rebuilt. Rebuilding: the button turns busy. Rebuilt: the mark goes, the row says so, the new slide_id is kept. not_better: "The new one wasn't better, so your slide
// stays." failed: "This slide couldn't be rebuilt. Your slide stays as it was." and the button stays (a failed try does not use up the free try). unclear: "This takes longer than usual. Your slide stays as it
// was." edited: "You have changed this slide. Rebuild it anyway?" and only the person's yes sends again. gone: the mark and the row leave quietly. One free try per slide: Director counts it (`tried`), Studio then
// shows no button. (The three sentences are the design reviewer's, word for word, DECK-1 26 Dec.)
// IMPORT-FREE BY DESIGN: the socket hook, the chat thread and the slide strip import it, and scripts/test-studio-simple-slide.mjs runs it in a bare function scope. Nothing here fetches, logs or stores in the browser.

export const STUDIO_SIMPLE_SLIDE_ENABLED = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED === 'true'

/** The wire names (one place). `answer` is Studio's proposal until Director's half names its frame. */
export const SIMPLE_SLIDE_WIRE = Object.freeze({
  request: 'rebuild_simple_slide',
  answer: 'rebuild_simple_slide_result',
  list: 'simple_slides',
  yes: 'person_said_yes',
})

/** Director's outcomes (the contract's table). */
export const SIMPLE_SLIDE_OUTCOMES = Object.freeze(['exchanged', 'not_better', 'failed', 'edited', 'gone', 'unclear'] as const)
export type SimpleSlideOutcome = typeof SIMPLE_SLIDE_OUTCOMES[number]

/** "3", "3 and 6", "2, 3 and 6". */
export function simpleSlideNumbers(numbers: readonly number[]): string {
  if (numbers.length <= 1) return numbers.map(String).join('')
  return `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`
}

/** The words (one place, short plain English). */
export const SIMPLE_SLIDE_WORDS = Object.freeze({
  one: (n: number): string => `Slide ${n} is simpler than planned.`,
  several: (numbers: readonly number[]): string => `Slides ${simpleSlideNumbers(numbers)} are simpler than planned.`,
  row: (n: number): string => `Slide ${n}`,
  rebuild: 'Rebuild this slide',
  rebuildLabel: (n: number): string => `Rebuild slide ${n}`,
  rebuilding: 'Rebuilding…',
  rebuilt: 'Rebuilt.',
  notBetter: "The new one wasn't better, so your slide stays.",
  failed: "This slide couldn't be rebuilt. Your slide stays as it was.",
  unclear: 'This takes longer than usual. Your slide stays as it was.',
  editedAsk: 'You have changed this slide. Rebuild it anyway?',
  editedYes: 'Rebuild anyway',
  editedNo: 'Keep my slide',
  notSent: 'Not sent. Try again.',
  mark: 'Simpler',
  markLabel: (n: number): string => `Slide ${n} is simpler than planned.`,
  list: 'Slides that are simpler than planned',
})

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const wholeFromOne = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10000
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' && value.length <= 200 ? value : null)

export interface SimpleSlideItem { n: number; slideId: string; tried: boolean }

/** Director's list, or null when the field is absent or is not a list (then nothing changes). Broken entries are left out; a slide id or a place named twice keeps its first entry; at most 200, by place. */
export function simpleSlidesOf(value: unknown): SimpleSlideItem[] | null {
  if (!Array.isArray(value)) return null
  const out: SimpleSlideItem[] = []
  const ids = new Set<string>(), places = new Set<number>()
  for (const entry of value.slice(0, 200)) {
    if (!isRecord(entry)) continue
    const slideId = text(entry.slide_id)
    if (!wholeFromOne(entry.n) || !slideId || typeof entry.tried !== 'boolean') continue
    if (ids.has(slideId) || places.has(entry.n)) continue
    ids.add(slideId); places.add(entry.n)
    out.push({ n: entry.n, slideId, tried: entry.tried })
  }
  return out.sort((a, b) => a.n - b.n)
}

/** The frame the button sends. */
export function rebuildSimpleSlideFrame(data: { presentation_id: string; slide_id: string; person_said_yes?: true }): { type: string; data: Record<string, unknown> } {
  const out: Record<string, unknown> = { presentation_id: data.presentation_id, slide_id: data.slide_id }
  if (data.person_said_yes === true) out[SIMPLE_SLIDE_WIRE.yes] = true
  return { type: SIMPLE_SLIDE_WIRE.request, data: out }
}

// ---- the per-tab store ----------------------------------------------------------------------------------------------------------------------------------------------------
/** idle: listed (a button unless tried). rebuilding: sent, waiting for Director. rebuilt: exchanged (no mark). ask: edited, the person is asked. */
export type SimpleSlideState = 'idle' | 'rebuilding' | 'rebuilt' | 'ask'
/** The last answer that left the old slide in place, said under the row until the next press. */
export type SimpleSlideNote = 'not_better' | 'failed' | 'unclear'
export interface SimpleSlideRow { readonly n: number; readonly slideId: string; readonly tried: boolean; readonly state: SimpleSlideState; readonly note: SimpleSlideNote | null; readonly unsent: boolean }

/** The words for a note. */
export function simpleSlideNoteWords(note: SimpleSlideNote): string {
  return note === 'not_better' ? SIMPLE_SLIDE_WORDS.notBetter : note === 'failed' ? SIMPLE_SLIDE_WORDS.failed : SIMPLE_SLIDE_WORDS.unclear
}
export interface SimpleSlideEntry {
  readonly presentationId: string | null
  /** The message_id of the closing frame that brought the list (the card stands there); null after a reconnect. */
  readonly anchorId: string | null
  readonly rows: readonly SimpleSlideRow[]
}
export type SimpleSlideSend = (sessionId: string, data: { presentation_id: string; slide_id: string; person_said_yes?: true }) => boolean

/** The row shows "Rebuild this slide". */
export const simpleSlideCanRebuild = (row: SimpleSlideRow): boolean => row.state === 'idle' && !row.tried
/** The slide strip marks the slide. */
export const simpleSlideMarked = (row: SimpleSlideRow): boolean => row.state !== 'rebuilt'

export function createSimpleSlideStore() {
  const entries = new Map<string, SimpleSlideEntry>()
  const listeners = new Set<() => void>()
  const bus: { send: SimpleSlideSend | null } = { send: null }
  const emit = () => { for (const listener of [...listeners]) listener() }
  const put = (sessionId: string, entry: SimpleSlideEntry | null) => {
    if (entry && entry.rows.length > 0) entries.set(sessionId, Object.freeze({ ...entry, rows: Object.freeze([...entry.rows].sort((a, b) => a.n - b.n)) }))
    else entries.delete(sessionId)
    emit()
  }
  const setRow = (sessionId: string, slideId: string, change: (row: SimpleSlideRow) => SimpleSlideRow | null) => {
    const entry = entries.get(sessionId)
    if (!entry) return
    const rows: SimpleSlideRow[] = []
    for (const row of entry.rows) {
      if (row.slideId !== slideId) { rows.push(row); continue }
      const next = change(row)
      if (next) rows.push(Object.freeze(next))
    }
    put(sessionId, { ...entry, rows })
  }
  const send = (sessionId: string, slideId: string, yes: boolean): boolean => {
    const entry = entries.get(sessionId)
    const row = entry?.rows.find(item => item.slideId === slideId)
    if (!entry || !row || !entry.presentationId) return false
    if (entry.rows.some(item => item.state === 'rebuilding')) return false // one exchange per deck at a time
    if (yes ? row.state !== 'ask' : !simpleSlideCanRebuild(row)) return false
    let sent = false
    try { sent = typeof bus.send === 'function' && bus.send(sessionId, { presentation_id: entry.presentationId, slide_id: row.slideId, ...(yes ? { person_said_yes: true as const } : {}) }) === true } catch { sent = false }
    setRow(sessionId, slideId, item => (sent ? { ...item, state: 'rebuilding', note: null, unsent: false } : { ...item, unsent: true }))
    return sent
  }
  return {
    bus,
    /** A frame that may carry the list: the build's closing frame ('closing', its message_id is where the card stands) or the answer on reconnect ('reconnect'). */
    listed(sessionId: string, kind: 'closing' | 'reconnect', payload: unknown, messageId?: unknown): void {
      if (typeof sessionId !== 'string' || !sessionId) return
      const p = isRecord(payload) ? payload : {}
      const deck = text(p.presentation_id)
      const before = entries.get(sessionId) ?? null
      const sameDeck = !before || !deck || !before.presentationId || before.presentationId === deck
      const list = simpleSlidesOf(p[SIMPLE_SLIDE_WIRE.list])
      if (list === null) { if (before && !sameDeck) put(sessionId, null); return } // no list: nothing changes, unless the frame is about another deck
      const was = new Map((sameDeck ? before?.rows ?? [] : []).map(row => [row.slideId, row]))
      const rows: SimpleSlideRow[] = list.map(item => {
        const old = was.get(item.slideId)
        let state: SimpleSlideState = old?.state ?? 'idle'
        if (state === 'rebuilt' || (kind === 'reconnect' && state === 'rebuilding')) state = 'idle' // after a reconnect Director's list is the truth; its answer, if it comes, still lands
        return { n: item.n, slideId: item.slideId, tried: item.tried, state, note: old?.note ?? null, unsent: false }
      })
      for (const row of sameDeck ? before?.rows ?? [] : []) { // a slide rebuilt here keeps its line until the page is left
        if (row.state === 'rebuilt' && !rows.some(item => item.slideId === row.slideId || item.n === row.n)) rows.push(row)
      }
      const anchorId = kind === 'closing' ? text(messageId) : sameDeck ? before?.anchorId ?? null : null
      put(sessionId, { presentationId: deck ?? (sameDeck ? before?.presentationId ?? null : null), anchorId, rows })
    },
    /** Director's answer to the button (or to "Rebuild slide 6" typed in the chat). */
    answered(sessionId: string, payload: unknown): void {
      const entry = typeof sessionId === 'string' ? entries.get(sessionId) : undefined
      const p = isRecord(payload) ? payload : {}
      const outcome = (SIMPLE_SLIDE_OUTCOMES as readonly unknown[]).includes(p.outcome) ? (p.outcome as SimpleSlideOutcome) : null
      if (!entry || !outcome) return
      const deck = text(p.presentation_id)
      if (deck && entry.presentationId && deck !== entry.presentationId) return
      const slideId = text(p.slide_id), n = wholeFromOne(p.n) ? p.n : null
      const row = (slideId ? entry.rows.find(item => item.slideId === slideId) : undefined) // its own id (every outcome but exchanged)
        ?? entry.rows.find(item => item.state === 'rebuilding') // the one exchange running for this deck (exchanged names the new slide)
        ?? (n ? entry.rows.find(item => item.n === n && item.state !== 'rebuilt') : undefined) // a rebuild asked for in the chat
      if (!row) return
      setRow(sessionId, row.slideId, item => {
        if (outcome === 'gone') return null
        if (outcome === 'edited') return { ...item, state: 'ask', note: null, unsent: false }
        if (outcome === 'exchanged') return { ...item, slideId: slideId ?? item.slideId, n: n ?? item.n, tried: true, state: 'rebuilt', note: null, unsent: false }
        if (outcome === 'failed') return { ...item, state: 'idle', note: 'failed', unsent: false } // a failed try does not use up the free try: the button stays
        return { ...item, tried: true, state: 'idle', note: outcome, unsent: false } // not_better, unclear: the try is used (Director's next list is the truth)
      })
    },
    /** "Rebuild this slide". */
    press(sessionId: string, slideId: string): boolean { return send(sessionId, slideId, false) },
    /** The answer to "Rebuild it anyway?": yes sends again with the person's yes; no leaves the slide as it is. */
    confirm(sessionId: string, slideId: string, yes: boolean): boolean {
      if (yes) return send(sessionId, slideId, true)
      setRow(sessionId, slideId, item => (item.state === 'ask' ? { ...item, state: 'idle', unsent: false } : item))
      return false
    },
    get(sessionId: string | null | undefined): SimpleSlideEntry | null {
      return typeof sessionId === 'string' && sessionId ? entries.get(sessionId) ?? null : null
    },
    /** The slide strip: is this slide (by its id) simpler than planned and not rebuilt? */
    marked(slideId: string | null | undefined): boolean {
      if (typeof slideId !== 'string' || !slideId) return false
      for (const entry of entries.values()) if (entry.rows.some(row => row.slideId === slideId && simpleSlideMarked(row))) return true
      return false
    },
    subscribe(listener: () => void): () => void { listeners.add(listener); return () => { listeners.delete(listener) } },
    /** Tests. */
    reset(): void { entries.clear(); bus.send = null; emit() },
  }
}
export type SimpleSlideStore = ReturnType<typeof createSimpleSlideStore>

/** This tab's one store. */
export const studioSimpleSlides = createSimpleSlideStore()

/** The socket hook's one call for this socket's session (switch on only): the answer stops here ('consumed'); the closing frame and the reconnect answer are read and carry on as before ('carry'). */
export function simpleSlideFrame(store: SimpleSlideStore, sessionId: string, frame: { type?: unknown; payload?: unknown; message_id?: unknown }): 'consumed' | 'carry' {
  if (frame.type === SIMPLE_SLIDE_WIRE.answer) { store.answered(sessionId, frame.payload); return 'consumed' }
  if (frame.type === 'presentation_url') store.listed(sessionId, 'closing', frame.payload, frame.message_id)
  else if (frame.type === 'sync_response') store.listed(sessionId, 'reconnect', frame.payload)
  return 'carry'
}

// ---- where the card stands in the chat thread -------------------------------------------------------------------------------------------------------------------------------
export interface SimpleSlideThreadRow { user: boolean; ready: boolean; anchor: boolean; drawn: boolean }

/** A thread row (MessageList's) as the card's place sees it: a deck-ready row (a presentation_url, alone or in the outline's combined row), the very frame that brought the list. */
export function simpleSlideThreadRow(row: unknown, drawn: boolean, anchorId: string | null): SimpleSlideThreadRow {
  const r = isRecord(row) ? row : {}
  const url = r.type === 'presentation_url' ? r : r.type === 'combined_strawman' && isRecord(r.presentationUrl) ? r.presentationUrl : null
  return { user: r.messageType === 'user', ready: url !== null, anchor: url !== null && anchorId !== null && url.message_id === anchorId, drawn }
}

/** The index the card is drawn after: the end of Maya's reply that holds the frame that brought the list (else the last deck-ready row), before the person's next message. With no deck-ready row in the thread
 *  (a reload whose rows hold none): Maya's last drawn row. -1 only when no row of hers is drawn (then the slide strip's mark is all there is). */
export function simpleSlideCardAt(rows: readonly SimpleSlideThreadRow[]): number {
  let at = -1
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].anchor) { at = i; break }
  if (at === -1) for (let i = rows.length - 1; i >= 0; i--) if (rows[i].ready) { at = i; break }
  if (at === -1) { for (let i = rows.length - 1; i >= 0; i--) if (!rows[i].user && rows[i].drawn) return i; return -1 }
  let end = at
  for (let i = at + 1; i < rows.length; i++) { if (rows[i].user) break; if (rows[i].drawn) end = i }
  return end
}
