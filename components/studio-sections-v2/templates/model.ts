// Templates, revised section (sections-v2/templates, FROZEN 17 Dec 2026). Pure helpers: no React, no network.
// What the screens say about a template is read from answers the repo's services already give (Director's template list and read, Composer's
// job read with `template_progress`, the admission report). Nothing here makes up a figure: where an answer has no value, the helper returns null
// and the screen shows nothing or a "Coming soon" notice.
import { templateGenerationStatus, type SavedTemplate, type TemplateBlueprintElement, type TemplateSnapshot } from '@/hooks/use-templates'
import { parseAdmissionReport, type AdmissionReport } from '@/lib/studio-template-admission-report'
import type { TemplateProgressJob, TemplateProgressView } from '@/lib/studio-template-progress'
import { templateTitle } from '@/lib/studio-template-title' // NEXT_PUBLIC_STUDIO_HEADINGS_V2 (default off): the clean title; off, the name exactly as stored
import { studioTemplatesLiveOn } from '@/lib/studio-templates-live' // NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE (default off): the record's own `title`; off, nothing here changes
import type { Choice, LibraryInfo, LiveBox, LiveSrc, PreviewStatus } from './live'

/** The six kinds of place of the design (t text, g table, c chart, i infographic, p picture, x not measured). */
export type Kind = 't' | 'g' | 'c' | 'i' | 'p' | 'x'

/** KN of the design: the name of a kind, its icon and the one sentence about it. */
export const KN: Record<Kind, [string, string, string]> = {
  t: ['Text', 'pen', 'New words are written to fit'],
  g: ['Table', 'list', 'New labels and figures, same columns'],
  c: ['Chart', 'plan', 'Keeps its place and waits for new figures'],
  i: ['Infographic', 'map', 'Same shape, new words'],
  p: ['Picture', 'img', 'Stays, or a new one takes its place'],
  x: ['Not measured', 'warn', 'No new words can go here'],
}

// ---- the list --------------------------------------------------------------------------------------------------------------------------

export type Readiness = 'ready' | 'prepared' | 'failed'

export interface Tpl {
  id: string
  name: string
  slides: number | null
  /** "14 Dec", or null when the list gave no date. */
  date: string | null
  /** A Composer template: an uploaded deck, saved as it is. Otherwise a Studio deck saved by Director's template builder. */
  composer: boolean
  readiness: Readiness
  raw: SavedTemplate
  /** Live only (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): the first slide's picture while it is fresh, and the state of the previews; both undefined with the switch off. */
  cover?: LiveSrc | null
  preview?: PreviewStatus | null
}

export function shortDate(iso: string | null | undefined): string | null {
  if (!iso) return null
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return null
  return at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

export function isComposerRow(row: SavedTemplate): boolean {
  return 'stage_template_summary' in row
}

/** What the page calls a template: with the live switch on, the record's own `title` (Director's clean title), else exactly what it was (today's cleaned name, or the stored name). */
function recordTitle(row: SavedTemplate): string {
  if (studioTemplatesLiveOn()) {
    const title = (row as { title?: unknown }).title
    if (typeof title === 'string' && title.trim()) return title.trim()
  }
  return templateTitle(row.name)
}

export function toTpl(row: SavedTemplate): Tpl {
  const composer = isComposerRow(row)
  const summary = (row as { stage_template_summary?: { slide_count?: number } }).stage_template_summary
  const status = composer ? 'ready' : templateGenerationStatus(row)
  return {
    id: row.id,
    name: recordTitle(row),
    slides: summary?.slide_count ?? row.slide_count ?? null,
    date: shortDate(row.created_at),
    composer,
    readiness: status === 'ready' ? 'ready' : status === 'optimizing' ? 'prepared' : 'failed',
    raw: row,
  }
}

/** Live only: a template with its first-slide picture and the state of its previews (Director's library read). A Composer template whose previews are being drawn is "prepared, not checked yet" (TP2-18), one whose drawing failed is TP2-19. */
export function withLive(t: Tpl, info: LibraryInfo | undefined): Tpl {
  if (!t.composer) return { ...t, cover: null, preview: null }
  const preview = info?.status ?? null
  return { ...t, cover: info?.cover ?? null, preview, readiness: preview === 'drawing' ? 'prepared' : preview === 'failed' ? 'failed' : t.readiness }
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function cardSub(t: Tpl): string {
  return [t.slides === null ? null : plural(t.slides, 'slide'), t.date].filter(Boolean).join(', ')
}

/** "Q3-board_update.pptx" -> "Q3 board update": the name shown until the server names the template. */
export function nameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  return base || 'Uploaded deck'
}

// ---- a file the page cannot use --------------------------------------------------------------------------------------------------------

export const MAX_FILE_BYTES = 100 * 1024 * 1024

/** The reason, in plain words, why a chosen file cannot become a template; null when it can. */
export function fileProblem(file: Pick<File, 'name' | 'size'>): { what: string; why: string } | null {
  const lower = file.name.toLowerCase()
  const what = file.name
  if (lower.endsWith('.key')) return { what, why: 'This is a Keynote file. Export it as PowerPoint (.pptx), then upload it again.' }
  if (lower.endsWith('.pptm')) return { what, why: 'This file has macros (.pptm). Save it as a plain PowerPoint file (.pptx), then upload it again.' }
  if (lower.endsWith('.ppt')) return { what, why: 'This is an older PowerPoint file (.ppt). Save it as .pptx in PowerPoint, then upload it again.' }
  if (lower.endsWith('.potx')) return { what, why: 'This is a PowerPoint template file (.potx). Save a deck made from it as .pptx, then upload that.' }
  if (lower.endsWith('.pdf')) return { what, why: 'A PDF holds pictures of pages, so there are no places to read. Upload the PowerPoint (.pptx) it came from.' }
  if (lower.endsWith('.odp')) return { what, why: 'This is an OpenDocument file. Save it as PowerPoint (.pptx), then upload it again.' }
  if (!lower.endsWith('.pptx')) return { what, why: 'This is not a PowerPoint file. Upload a .pptx.' }
  if (!file.size) return { what, why: 'This file is empty. Choose the saved .pptx.' }
  if (file.size > MAX_FILE_BYTES) return { what, why: 'This file is larger than 100 MB. Compress its pictures in PowerPoint, then upload it again.' }
  return null
}

// ---- slides and places -----------------------------------------------------------------------------------------------------------------

export interface Place {
  kind: Kind
  name: string
  /** "What fits here", from the blueprint's own words. */
  fits: string[]
  /** What the person must give (a chart's data), from the blueprint. */
  gives: string[]
  /** The place keeps its content on every deck (constant, or locked exactly). */
  stays: boolean
  /** A chart that Deckster holds as media: in the file it is only a picture. */
  asPicture: boolean
  /** Live only: Director's own place (its id, the box on the slide in a 1920 x 1080 canvas, whether it was measured, the stored stay / leave choice). Absent with the switch off. */
  id?: string
  box?: LiveBox | null
  measured?: boolean
  choice?: Choice | null
}

export interface SlideInfo {
  n: number
  title: string
  places: Place[] | null
  /** One row of the admission report (counts), when there is one. */
  counts: { editable: number; picture: number; dropped: number; textListed: number; floor: boolean } | null
  partly: boolean
  /** The kinds the slide has, in words ("Title, Text"), from its places; empty when unknown. */
  kinds: string[]
}

const ATOM: Record<string, Kind> = { text: 't', metric: 't', table: 'g', chart: 'c', diagram: 'i', infographic: 'i', kanban: 'i', image: 'p', unknown: 'x' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function placeFor(el: TemplateBlueprintElement): Place {
  const kind: Kind = ATOM[el.atom_contract?.kind ?? ''] ?? 'x'
  const name = cap((el.semantic_role || el.purpose || 'Place').replace(/[_-]+/g, ' ').trim())
  const lines = [el.content_intent, el.required_input, el.population_rule].filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
  const gives = (el.atom_contract?.required_data ?? []).filter(x => typeof x === 'string' && x.trim())
  const stays = el.fixedness !== 'variable' || el.lock_policy === 'lock_exact'
  return { kind, name, fits: lines, gives, stays, asPicture: kind === 'c' && el.fixedness === 'locked_media' }
}

const rowCounts = (report: AdmissionReport | null, n: number) => {
  const row = report?.slides?.find(r => r.slide === n)
  return row ? { editable: row.editable, picture: row.picture, dropped: row.dropped, textListed: row.textListed, floor: row.floor } : null
}

/** The slides of a template, from its blueprint (Director's read) and, when there is one, the admission report. [] when neither knows. */
export function slidesOf(snapshot: TemplateSnapshot | null, rawReport: unknown, total: number | null): SlideInfo[] {
  const report = parseAdmissionReport(rawReport)
  const blueprint = snapshot?.template_blueprint?.slides ?? []
  const out: SlideInfo[] = []
  if (blueprint.length) {
    blueprint.forEach((s, i) => {
      const n = i + 1
      const places = s.elements.map(placeFor)
      const counts = rowCounts(report, n)
      const partly = places.some(p => p.kind === 'x') || !!counts && (counts.dropped > 0 || counts.textListed > 0 || counts.floor)
      out.push({ n, title: s.slide_title || s.title_intent || `Slide ${n}`, places, counts, partly, kinds: [...new Set(places.map(p => KN[p.kind][0]))] })
    })
    return out
  }
  if (report?.slides?.length) {
    for (const row of [...report.slides].sort((a, b) => a.slide - b.slide)) {
      const counts = rowCounts(report, row.slide)!
      out.push({ n: row.slide, title: `Slide ${row.slide}`, places: null, counts, partly: counts.dropped > 0 || counts.textListed > 0 || counts.floor, kinds: [] })
    }
    return out
  }
  const count = total ?? report?.slideCount ?? 0
  for (let n = 1; n <= count; n++) out.push({ n, title: `Slide ${n}`, places: null, counts: null, partly: false, kinds: [] })
  return out
}

export interface Unread { slide: number | null; place: number | null; name: string; note: string }

/** The places that could not be read: places of a kind that cannot be measured, and what the admission report says was left out. */
export function unreadOf(slides: SlideInfo[], rawReport: unknown): Unread[] {
  const out: Unread[] = []
  for (const s of slides) s.places?.forEach((p, i) => { if (p.kind === 'x') out.push({ slide: s.n, place: i, name: p.name, note: p.choice === 'leave' ? 'Left out' : 'Stays as in your file' }) })
  const report = parseAdmissionReport(rawReport)
  for (const c of report?.changes ?? []) {
    if (c.outcome === 'dropped' || c.outcome === 'text_left_out') out.push({ slide: c.slides[0] ?? null, place: null, name: c.text, note: c.slides.length ? `Slide ${c.slides.join(', ')}. Left out` : 'Left out' })
  }
  return out
}

/** "9 slides. 7 read fully, 2 partly." */
export function readHeadline(slides: SlideInfo[]): string {
  const partly = slides.filter(s => s.partly).length
  const full = slides.length - partly
  return `${plural(slides.length, 'slide')}. ${partly ? `${full} read fully, ${partly} partly.` : 'All read fully.'}`
}

// ---- the time it takes (PK 17 Dec adjustment) ------------------------------------------------------------------------------------------

export const mm = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`)

/** The design's `about`: "about 2 minutes", "about a minute", "less than a minute". */
export const about = (s: number) => (s >= 90 ? `about ${Math.round(s / 60)} minutes` : s >= 45 ? 'about a minute' : 'less than a minute')

/** The design's four steps, the same four Composer reports: converting, placing, checking, locking. */
export const STAGES = [
  { icon: 'up', title: 'Reading the file', note: 'Checks it and takes out every slide' },
  { icon: 'img', title: 'Drawing each slide', note: 'So you see exactly what you will get' },
  { icon: 'grid', title: 'Finding the places', note: 'Every text box, table, chart and picture, and how much fits' },
  { icon: 'pen', title: 'Learning what each place is for', note: 'Slide by slide. This is the long part' },
] as const

/** The design's bar: a little for each early step, then the share of slides done. */
export const barWidth = (stage: number, elapsedS: number | null, done: number | null, total: number | null) =>
  stage < 3 ? 8 + stage * 12 + Math.min(10, (elapsedS ?? 0) / 6) : total ? 44 + (56 * (done ?? 0)) / total : 44

/** Seconds after which a quiet job is called "taking longer than usual" (the design: no news for a minute). */
export const LATE_AFTER_S = 60

export interface ProgressModel {
  /** Locking stopped before the end (paused or failed), or the whole job failed. */
  end: boolean
  /** The whole job failed: there is no template to use. */
  lost: boolean
  stage: number
  elapsedS: number | null
  /** Seconds since the last sign of life, or null when Director sent no heartbeat time. */
  heartbeatS: number | null
  late: boolean
  done: number | null
  total: number | null
  etaS: number | null
  /** One entry per slide: done or not. Empty when Director sent no slide list. */
  dots: boolean[]
  asIs: boolean
  /** Director's own words about a paused or failed last step. */
  note: string | null
  detailed: boolean
}

const STAGE_INDEX: Record<string, number> = { converting: 0, placing: 1, checking: 2, locking: 3, ready: 3, failed: 3 }
const secondsSince = (iso: unknown, now: number): number | null => {
  const at = typeof iso === 'string' ? Date.parse(iso) : NaN
  return Number.isFinite(at) ? Math.max(0, Math.round((now - at) / 1000)) : null
}

export function progressModel(job: TemplateProgressJob | null, view: TemplateProgressView | null, now: number, startedAt: number): ProgressModel {
  const progress = (job?.template_progress ?? null) as null | { heartbeat_at?: unknown; eta_s?: unknown; locking?: { state?: string | null } | null }
  const created = (job as { created_at?: unknown } | null)?.created_at
  const elapsedS = secondsSince(created, now) ?? Math.max(0, Math.round((now - startedAt) / 1000))
  const heartbeatS = secondsSince(progress?.heartbeat_at, now)
  const lockingState = progress?.locking?.state ?? null
  const lost = !!view?.failed && !view.asIsReady
  const end = !!view && view.terminal && (view.failed || lockingState === 'paused' || lockingState === 'failed')
  const eta = typeof progress?.eta_s === 'number' && Number.isFinite(progress.eta_s) && progress.eta_s > 0 ? Math.round(progress.eta_s) : null
  return {
    end, lost,
    stage: STAGE_INDEX[view?.stage ?? ''] ?? 0,
    elapsedS,
    heartbeatS,
    late: !end && !!view && (view.stalled || (heartbeatS !== null && heartbeatS >= LATE_AFTER_S)),
    done: view?.slidesDone ?? null,
    total: view?.slideCount ?? null,
    etaS: view && !view.terminal ? eta : null,
    dots: (view?.dots ?? []).map(d => d.kind === 'locked' || d.kind === 'kept'),
    asIs: !!view?.asIsReady,
    note: view?.lockingNote ?? null,
    detailed: !!view?.detailed,
  }
}
