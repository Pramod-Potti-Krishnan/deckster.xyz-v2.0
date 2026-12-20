// Templates, revised section, live (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE, lib/studio-templates-live.ts): the reads and writes behind the four "Coming soon" parts, as plain functions. No React in here.
// What Director answers (the card, section 4; Director's template_sections_router.py), through the relays under app/api/templates:
//   GET  /api/templates/{id}/previews        {status, slides: [{n, design: {t, l}, original?: {t, l}}]}   signed URLs, valid for one hour
//   POST /api/templates/{id}/previews        202 {status: "drawing"}
//   POST /api/templates/previews/draw-missing 202 {queued: n}
//   GET  /api/templates/{id}/places          {canvas: {w, h}, slides: [{n, places: [{id, kind, box, words, lines, columns, as_picture, measured, choice}]}]}
//   PUT  /api/templates/{id}/place-choices   {choices: {"<slide n>": {"<place id>": "stay" | "leave"}}}  (the whole map is replaced)
//   GET  /api/templates/typical-time?slides=N  {minutes_low, minutes_high, samples} or {samples: 0}
//   GET  /api/composer-library/templates     (the existing library read) rows carry preview_status and cover (a signed "t" URL of slide 1)
// Every read fails soft: an answer that is missing, malformed or refused is null, and the screen keeps today's "Coming soon" / "No preview yet". Nothing here invents a picture, a box or a time.
// A picture is never shown from a URL past its expiry: the signed URLs live one hour (SIGNED_TTL_MS); `expiresAt` is that, or sooner when the URL's own token says so, and the pages ask again
// EXPIRY_MARGIN_MS before it (and at once when the browser reports the picture did not load: a 403).
import { KN, type Kind, type Place, type SlideInfo } from './model'

export type PreviewStatus = 'none' | 'drawing' | 'ready' | 'failed'
export type Choice = 'stay' | 'leave'
export type Variant = 'design' | 'original'
export type Size = 't' | 'l'

export const SIGNED_TTL_MS = 60 * 60 * 1000
export const EXPIRY_MARGIN_MS = 2 * 60 * 1000
/** TR-D1: no typical time until this many timed uploads of the size are on record. The service already answers {samples: 0} below it; this is the page's own check. */
export const MIN_TYPICAL_SAMPLES = 5
/** The shortest wait between two asks for the same pictures after one failed to load (a bad link must not become a loop). */
export const REFETCH_FLOOR_MS = 15 * 1000

const STATUSES: PreviewStatus[] = ['none', 'drawing', 'ready', 'failed']
export const isStatus = (value: unknown): value is PreviewStatus => typeof value === 'string' && (STATUSES as string[]).includes(value)

/** A picture the page may show now: its address and the time (ms) after which it must not be shown. */
export interface LiveSrc { url: string; expiresAt: number }

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const wholeNumber = (value: unknown): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null)

/** An https address (or a local http one in development) and nothing else: never a data:, javascript: or relative link. */
export function safeUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value || value.length > 4000) return null
  try {
    const url = new URL(value)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return url.protocol === 'https:' || (url.protocol === 'http:' && local) ? value : null
  } catch { return null }
}

/** When a signed URL stops working: one hour after it was read, or at the `exp` of its own token when that is sooner (and still ahead of the read). */
export function urlExpiry(url: string, fetchedAt: number): number {
  const ceiling = fetchedAt + SIGNED_TTL_MS
  try {
    const token = new URL(url).searchParams.get('token')
    const middle = token?.split('.')[1]
    if (middle) {
      const json = JSON.parse(atob(middle.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(middle.length / 4) * 4, '=')))
      const exp = finite(json?.exp) ? json.exp * 1000 : NaN
      if (Number.isFinite(exp) && exp > fetchedAt && exp < ceiling) return exp
    }
  } catch { /* an opaque URL: the hour holds */ }
  return ceiling
}

// ---- previews ------------------------------------------------------------------------------------------------------------------------------

export interface PicUrls { t: string; l: string }
export interface PreviewSlide { n: number; design: PicUrls; original?: PicUrls }
export interface Previews { status: PreviewStatus; slides: PreviewSlide[]; fetchedAt: number; expiresAt: number }

const picUrls = (value: unknown): PicUrls | null => {
  if (!record(value)) return null
  const t = safeUrl(value.t), l = safeUrl(value.l)
  return t && l ? { t, l } : null
}

/** Director's previews answer, checked. A slide with no usable design pair is dropped; null when the answer is not the contract. */
export function parsePreviews(raw: unknown, fetchedAt: number): Previews | null {
  if (!record(raw) || !isStatus(raw.status) || !Array.isArray(raw.slides)) return null
  const seen = new Set<number>()
  const slides: PreviewSlide[] = []
  let expiresAt = fetchedAt + SIGNED_TTL_MS
  for (const row of raw.slides) {
    if (!record(row)) continue
    const n = wholeNumber(row.n)
    const design = picUrls(row.design)
    if (n === null || n < 1 || !design || seen.has(n)) continue
    seen.add(n)
    const original = picUrls(row.original)
    slides.push({ n, design, ...(original ? { original } : {}) })
    for (const url of [design.t, design.l, ...(original ? [original.t, original.l] : [])]) expiresAt = Math.min(expiresAt, urlExpiry(url, fetchedAt))
  }
  slides.sort((a, b) => a.n - b.n)
  return { status: raw.status, slides, fetchedAt, expiresAt }
}

/** True when the pictures must be asked for again: they are past their expiry less the margin. */
export const previewsStale = (p: Pick<Previews, 'expiresAt'> | null | undefined, now: number): boolean => !p || now >= p.expiresAt - EXPIRY_MARGIN_MS

/**
 * The picture of slide `n` at `size`. With `prefer: 'original'` the slide as uploaded is chosen when the template kept it, else the design picture (plain bars).
 * Null when there is none, or when it is past its expiry (never a stale URL).
 */
export function pictureOf(p: Previews | null | undefined, n: number, size: Size, now: number, prefer: Variant = 'design'): LiveSrc | null {
  if (!p || now >= p.expiresAt) return null
  const slide = p.slides.find(s => s.n === n)
  if (!slide) return null
  const urls = prefer === 'original' && slide.original ? slide.original : slide.design
  return { url: urls[size], expiresAt: p.expiresAt }
}

/** Does this template keep its original pictures too (so a "with the original" set exists)? */
export const keepsOriginal = (p: Previews | null | undefined): boolean => !!p && p.slides.some(s => !!s.original)

// ---- the library read: a cover and a preview state per template ---------------------------------------------------------------------------

export interface LibraryInfo { status: PreviewStatus | null; cover: LiveSrc | null }
export interface Library { rows: Map<string, LibraryInfo>; fetchedAt: number; expiresAt: number }

/** The stage library's rows ({templates: [...]}) reduced to what the cards need. Null when the answer is not a list. */
export function parseLibrary(raw: unknown, fetchedAt: number): Library | null {
  if (!record(raw) || !Array.isArray(raw.templates)) return null
  const rows = new Map<string, LibraryInfo>()
  let expiresAt = Infinity
  for (const row of raw.templates) {
    if (!record(row) || typeof row.id !== 'string') continue
    const url = safeUrl(row.cover)
    const exp = url ? urlExpiry(url, fetchedAt) : Infinity
    if (url) expiresAt = Math.min(expiresAt, exp)
    rows.set(row.id, { status: isStatus(row.preview_status) ? row.preview_status : null, cover: url ? { url, expiresAt: exp } : null })
  }
  return { rows, fetchedAt, expiresAt }
}

/** Library info as it should be shown now: a cover past its expiry is left out. */
export function infoNow(info: LibraryInfo | undefined, now: number): LibraryInfo | undefined {
  return info && info.cover && now >= info.cover.expiresAt ? { ...info, cover: null } : info
}

export const libraryStale = (lib: Library | null, now: number): boolean => !!lib && lib.expiresAt !== Infinity && now >= lib.expiresAt - EXPIRY_MARGIN_MS

// ---- places ----------------------------------------------------------------------------------------------------------------------------------

export interface LiveBox { x: number; y: number; w: number; h: number }
export interface LivePlace {
  id: string
  /** What Director measured: text, table, chart, picture, infographic, unknown. */
  kind: string
  box: LiveBox | null
  words: number | null
  lines: number | null
  columns: number | null
  asPicture: boolean
  measured: boolean
  choice: Choice | null
}
export interface LivePlaces { canvas: { w: number; h: number }; slides: Map<number, LivePlace[]> }

const KIND_OF: Record<string, Kind> = { text: 't', table: 'g', chart: 'c', picture: 'p', infographic: 'i', unknown: 'x' }
const LABEL_OF: Record<string, string> = { text: 'Text', table: 'Table', chart: 'Chart', picture: 'Picture', infographic: 'Infographic', unknown: 'Place' }

const boxOf = (value: unknown, canvas: { w: number; h: number }): LiveBox | null => {
  if (!record(value) || !finite(value.x) || !finite(value.y) || !finite(value.w) || !finite(value.h) || value.w <= 0 || value.h <= 0) return null
  const x = Math.min(Math.max(value.x, 0), canvas.w), y = Math.min(Math.max(value.y, 0), canvas.h)
  const w = Math.min(value.w, canvas.w - x), h = Math.min(value.h, canvas.h - y)
  return w > 0 && h > 0 ? { x, y, w, h } : null
}

/** Director's places answer, checked. Null when it is not the contract; a slide with no places keeps today's list (the caller leaves it alone). */
export function parsePlaces(raw: unknown): LivePlaces | null {
  if (!record(raw) || !Array.isArray(raw.slides)) return null
  const c = record(raw.canvas) ? raw.canvas : {}
  const canvas = { w: finite(c.w) && c.w > 0 ? c.w : 1920, h: finite(c.h) && c.h > 0 ? c.h : 1080 }
  const slides = new Map<number, LivePlace[]>()
  for (const row of raw.slides) {
    if (!record(row)) continue
    const n = wholeNumber(row.n)
    if (n === null || n < 1 || !Array.isArray(row.places) || slides.has(n)) continue
    const places: LivePlace[] = []
    for (const p of row.places) {
      if (!record(p) || typeof p.id !== 'string' || !p.id || typeof p.measured !== 'boolean') continue
      const kind = typeof p.kind === 'string' && p.kind in KIND_OF ? p.kind : 'unknown'
      places.push({
        id: p.id, kind, box: boxOf(p.box, canvas), words: wholeNumber(p.words), lines: wholeNumber(p.lines), columns: wholeNumber(p.columns),
        asPicture: p.as_picture === true, measured: p.measured,
        choice: p.measured ? null : p.choice === 'leave' ? 'leave' : 'stay',
      })
    }
    slides.set(n, places)
  }
  return { canvas, slides }
}

/** The answer is for this template only when it holds the template's own number of slides (a short or long answer is another numbering: left unused, so no box lands on the wrong slide). */
export const placesFit = (p: LivePlaces | null, slideCount: number | null): p is LivePlaces => !!p && (slideCount === null || p.slides.size === slideCount)

const fitsOf = (p: LivePlace): string[] => {
  if (p.kind === 'text' && p.measured && p.words) return [`Up to ${p.words} words${p.lines ? `, ${p.lines} ${p.lines === 1 ? 'line' : 'lines'}` : ''}`]
  if (p.kind === 'table' && p.columns) return [`${p.columns} columns`]
  return []
}

/** The slides with each place Director measured (box, room, choice) in place of the blueprint's list. A slide Director has no places for is left exactly as it was. */
export function applyPlaces(slides: SlideInfo[], live: LivePlaces | null): SlideInfo[] {
  if (!live) return slides
  return slides.map(s => {
    const lp = live.slides.get(s.n)
    if (!lp || !lp.length) return s
    const total: Record<string, number> = {}
    for (const p of lp) total[p.kind] = (total[p.kind] ?? 0) + 1
    const seen: Record<string, number> = {}
    const places: Place[] = lp.map(p => {
      seen[p.kind] = (seen[p.kind] ?? 0) + 1
      const base = LABEL_OF[p.kind] ?? 'Place'
      const kind: Kind = p.measured ? KIND_OF[p.kind] ?? 'x' : 'x'
      return {
        kind, name: total[p.kind] > 1 ? `${base} ${seen[p.kind]}` : base, fits: fitsOf(p), gives: [], stays: false,
        asPicture: p.kind === 'chart' && p.asPicture, id: p.id, box: p.box, measured: p.measured, choice: p.choice,
      }
    })
    const open = places.some(p => p.kind === 'x')
    return { ...s, places, partly: s.partly || open, kinds: [...new Set(places.map(p => KN[p.kind][0]))] }
  })
}

export interface ChoiceChange { n: number; id: string; choice: Choice }

/** The whole choices map as Director replaces it (a PUT holds every choice, not just the one that changed): each place that takes a choice, with its current answer and `change` applied. */
export function choicesBody(live: LivePlaces, change: ChoiceChange): { choices: Record<string, Record<string, Choice>> } {
  const choices: Record<string, Record<string, Choice>> = {}
  for (const [n, places] of live.slides) {
    for (const p of places) {
      if (p.measured) continue
      ;(choices[String(n)] ??= {})[p.id] = n === change.n && p.id === change.id ? change.choice : p.choice ?? 'stay'
    }
  }
  return { choices }
}

/** The places with one choice changed (shown at once, kept if Director takes it). */
export function withPlaceChoice(live: LivePlaces, change: ChoiceChange): LivePlaces {
  const slides = new Map(live.slides)
  const places = slides.get(change.n)
  if (places) slides.set(change.n, places.map(p => (p.id === change.id && !p.measured ? { ...p, choice: change.choice } : p)))
  return { ...live, slides }
}

// ---- typical time ------------------------------------------------------------------------------------------------------------------------------

/** The line for the reading card, or null (show nothing). Only with enough samples and a sensible pair of minutes (TR-D1). */
export function typicalLine(raw: unknown): string | null {
  if (!record(raw)) return null
  const low = wholeNumber(raw.minutes_low), high = wholeNumber(raw.minutes_high), samples = wholeNumber(raw.samples)
  if (low === null || high === null || samples === null || samples < MIN_TYPICAL_SAMPLES || low < 1 || high < low) return null
  return low === high ? `Typical time for a deck of this size: about ${low === 1 ? 'a minute' : `${low} minutes`}` : `Typical time for a deck of this size: ${low} to ${high} minutes`
}

// ---- the calls ---------------------------------------------------------------------------------------------------------------------------------

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>

export interface LiveApi {
  library(signal?: AbortSignal): Promise<Library | null>
  previews(id: string, signal?: AbortSignal): Promise<Previews | null>
  draw(id: string): Promise<boolean>
  drawMissing(): Promise<number | null>
  places(id: string, signal?: AbortSignal): Promise<LivePlaces | null>
  putChoices(id: string, body: { choices: Record<string, Record<string, Choice>> }): Promise<boolean>
  typical(slides: number, signal?: AbortSignal): Promise<string | null>
}

const json = async (response: Response): Promise<unknown> => { try { return await response.json() } catch { return null } }

/** The calls, over any fetch (the browser's, or a test's). None throws: a refusal, a bad answer or a network error is null or false. */
export function liveApi(fetcher: Fetcher = (input, init) => fetch(input, init), clock: () => number = Date.now): LiveApi {
  const get = async (path: string, signal?: AbortSignal): Promise<unknown> => {
    try {
      const response = await fetcher(path, { cache: 'no-store', signal })
      return response.ok ? await json(response) : null
    } catch { return null }
  }
  const send = async (method: 'POST' | 'PUT', path: string, body?: unknown): Promise<{ ok: boolean; data: unknown }> => {
    try {
      const response = await fetcher(path, { method, cache: 'no-store', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) })
      return { ok: response.ok, data: await json(response) }
    } catch { return { ok: false, data: null } }
  }
  const enc = encodeURIComponent
  return {
    library: async signal => { const at = clock(); return parseLibrary(await get('/api/composer-library/templates', signal), at) },
    previews: async (id, signal) => { const at = clock(); return parsePreviews(await get(`/api/templates/${enc(id)}/previews`, signal), at) },
    draw: async id => (await send('POST', `/api/templates/${enc(id)}/previews`)).ok,
    drawMissing: async () => {
      const answer = await send('POST', '/api/templates/previews/draw-missing')
      return answer.ok && record(answer.data) ? wholeNumber(answer.data.queued) : null
    },
    places: async (id, signal) => parsePlaces(await get(`/api/templates/${enc(id)}/places`, signal)),
    putChoices: async (id, body) => (await send('PUT', `/api/templates/${enc(id)}/place-choices`, body)).ok,
    typical: async (slides, signal) => (Number.isInteger(slides) && slides >= 1 ? typicalLine(await get(`/api/templates/typical-time?slides=${slides}`, signal)) : null),
  }
}
