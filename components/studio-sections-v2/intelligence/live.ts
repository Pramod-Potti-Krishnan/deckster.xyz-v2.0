// Intelligence, revised page: what the page reads from the model catalogue and from the saved choices. Pure functions; every request is made by the component through Studio's own routes.
// Existing pieces only: /api/models/catalogue (lib/studio-model-catalog.ts), /api/model-choice/prefs and this device's store (lib/studio-model-choice.ts).
import { choiceGroup, offeredModels, withPresets, type ChoiceCatalogue, type ModelChoices } from "@/lib/studio-model-choice"
import { classifyCatalogueResponse, modelTitle, parseIntelligenceList, providerLabel, providerOf, type IntelligenceList, type IntelligenceModel, type IntelligenceSize, type TestedState } from "@/lib/studio-model-catalog"
import { JOBS, JOB_KEYS, M, STATIC_TABLE, TEXT_JOBS, whenWords, type JobKey, type ModelRow, type Table } from "./data"

const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "")

/** Per text task: the page's model id -> the catalogue slug, for every model that task's group has certified (the models that have PASSED). */
export type PassedMap = Record<JobKey, Record<string, string>>
/** Per text task: every slug the group offers now (to tell a kept choice that is no longer open). */
export type OfferedMap = Record<JobKey, string[]>
export type ListRead = { passed: PassedMap; offered: OfferedMap }

export const emptyPassed = (): PassedMap => ({ plan: {}, write: {}, find: {}, draw: {}, speak: {} })
export const emptyOffered = (): OfferedMap => ({ plan: [], write: [], find: [], draw: [], speak: [] })

/** The design's models the catalogue has certified, task by task. A catalogue model the design's table does not hold is not shown (it has no date or price to show). */
export function readCatalogue(catalogue: ChoiceCatalogue | null): ListRead {
  const passed = emptyPassed(), offered = emptyOffered()
  if (!catalogue) return { passed, offered }
  for (const job of TEXT_JOBS) {
    const group = choiceGroup(catalogue, JOBS[job].task)
    if (!group) continue
    for (const slug of offeredModels(catalogue, group)) {
      offered[job].push(slug)
      const title = squash(modelTitle(slug, catalogue.models[slug]))
      const key = JOBS[job].models.find(k => squash(M[k][0]) === title)
      if (key && !(key in passed[job])) passed[job][key] = slug
    }
  }
  return { passed, offered }
}

/** True when at least one text task has a model that has passed: the page is "live" (choosing is open). */
export const anyPassed = (passed: PassedMap) => TEXT_JOBS.some(j => Object.keys(passed[j]).length > 0)

/** The kept choice of each text task as one of the page's models, or undefined (the recommendation, or a preset or model the page cannot show). */
export function picksFromChoices(choices: ModelChoices, passed: PassedMap): Partial<Record<JobKey, string>> {
  const pick: Partial<Record<JobKey, string>> = {}
  for (const job of TEXT_JOBS) {
    const value = choices[JOBS[job].task]
    if (!value.startsWith("model:")) continue
    const slug = value.slice(6)
    const key = Object.keys(passed[job]).find(k => passed[job][k] === slug)
    if (key) pick[job] = key
  }
  return pick
}

/** Kept model choices a live catalogue no longer offers: the task follows the recommendation again, and the person is told. */
export function goneChoices(choices: ModelChoices, offered: OfferedMap, catalogue: ChoiceCatalogue | null): { job: JobKey; slug: string; name: string | null; maker: string | null }[] {
  const out: { job: JobKey; slug: string; name: string | null; maker: string | null }[] = []
  for (const job of TEXT_JOBS) {
    const value = choices[JOBS[job].task]
    if (!value.startsWith("model:") || offered[job].length === 0) continue
    const slug = value.slice(6)
    if (offered[job].includes(slug)) continue
    const model = catalogue?.models[slug]
    out.push({ job, slug, name: model?.name ? modelTitle(slug, model) : null, maker: (() => { const v = providerOf(slug, model); return v ? providerLabel(v) : null })() })
  }
  return out
}

/** The choices to keep after `pick`: each touched text task is its model (as model:<slug>) or the recommendation; every other kept value (a preset, imagery, narration) stays as it was. */
export function choicesFor(before: ModelChoices, pick: Partial<Record<JobKey, string>>, passed: PassedMap, touched: readonly JobKey[], recommendation: string): ModelChoices {
  const next = { ...before }
  for (const job of touched) {
    const key = pick[job]
    const slug = key ? passed[job][key] : undefined
    next[JOBS[job].task] = slug ? `model:${slug}` : recommendation
  }
  return next
}

// ---- the last good read, kept on this device so "The list could not be refreshed" can say how old the list is
export const LIST_CACHE_KEY = "deckster-sv2-intelligence-list-v1"
export type ListCache = { v: 1; at: number; passed: PassedMap; offered: OfferedMap }
export const serializeList = (read: ListRead, at: number): string => JSON.stringify({ v: 1, at, passed: read.passed, offered: read.offered } satisfies ListCache)
export function parseList(raw: string | null): { read: ListRead; at: number } | null {
  if (!raw) return null
  let saved: unknown
  try { saved = JSON.parse(raw) } catch { return null }
  const s = saved as Partial<ListCache> | null
  if (!s || s.v !== 1 || typeof s.at !== "number" || !s.passed || !s.offered) return null
  const passed = emptyPassed(), offered = emptyOffered()
  for (const j of JOB_KEYS) {
    const p = (s.passed as Record<string, unknown>)[j], o = (s.offered as Record<string, unknown>)[j]
    if (p && typeof p === "object") for (const [k, v] of Object.entries(p)) if (k in M && typeof v === "string") passed[j][k] = v
    if (Array.isArray(o)) offered[j] = o.filter((x): x is string => typeof x === "string")
  }
  return { read: { passed, offered }, at: s.at }
}

// ---- the live list (WP-I4): the comparison list Director sends with ?view=intelligence, drawn in place of the design's own table
/** The makers the page shows. */
export const LIVE_MAKERS: readonly string[] = ["Google", "OpenAI", "Anthropic"]
/** The list is read every morning; one that is more than a day and a half old is shown as old, with its age. */
export const LIST_STALE_AFTER_MS = 36 * 60 * 60 * 1000
export type StateMap = Record<JobKey, Record<string, TestedState>>
export const emptyStates = (): StateMap => ({ plan: {}, write: {}, find: {}, draw: {}, speak: {} })
/** Models the maker has retired, by slug: the name and maker the notice says. */
export type RetiredMap = Record<string, { name: string; maker: string }>
export type LiveRead = { table: Table; passed: PassedMap; offered: OfferedMap; states: StateMap; retired: RetiredMap; refreshedAt: number; old: boolean }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
/** "2026-11-12" as the design writes it: "Nov 2026". Nothing known: "Not given". */
export function cameWords(releasedAt: string | null): string {
  const found = releasedAt ? /^([0-9]{4})-([0-9]{2})-/.exec(releasedAt) : null
  return found ? `${MONTHS[Number(found[2]) - 1]} ${found[1]}` : "Not given"
}
/** The size row, in the design's words. No class: "Size not given". */
export function sizeWords(size: IntelligenceSize | null, maker: string): string {
  if (size === "small") return "Small and quick"
  if (size === "middle") return "Middle size"
  if (size === "large") return "Large"
  if (size === "largest") return `${maker}'s largest`
  return "Size not given"
}
/** The model's name beside its maker: a leading "Maker: " is dropped ("Google: Gemini 4 Neon" is "Gemini 4 Neon"). */
export function liveTitle(model: Pick<IntelligenceModel, "name" | "maker">): string {
  const prefixed = /^([^:/]{1,40}):\s+(\S.*)$/.exec(model.name)
  return prefixed && squash(prefixed[1]) === squash(model.maker) ? prefixed[2] : model.name
}

const SIZE_RANK: Record<string, number> = { small: 0, middle: 1, large: 2, largest: 3 }
const rankOf = (m: IntelligenceModel) => (m.sizeClass ? SIZE_RANK[m.sizeClass] : 4)
const byMakerThenSize = (a: IntelligenceModel, b: IntelligenceModel) =>
  LIVE_MAKERS.indexOf(a.maker) - LIVE_MAKERS.indexOf(b.maker) || rankOf(a) - rankOf(b) || (a.releasedAt ?? "").localeCompare(b.releasedAt ?? "") || a.name.localeCompare(b.name)

/**
 * The page's table and its three reads (who has passed, what is offered, where each test stands) from the comparison list. Null, so the page keeps the design's own table, when the list names no time
 * it was refreshed, holds no text model of the three makers, or does not hold the design's recommended model of a text task (the cost words need it). A model is offered by a task when the list has a
 * test state for that task's group; one the maker retired is in no menu and no list, only in `retired`. Pictures and voices stay the design's.
 */
export function buildLiveRead(list: IntelligenceList, now: number): LiveRead | null {
  if (list.refreshedAt === null) return null
  const retired: RetiredMap = {}
  const open: IntelligenceModel[] = []
  for (const model of list.models) {
    if (!LIVE_MAKERS.includes(model.maker)) continue
    if (model.status === "retired") retired[model.slug] = { name: liveTitle(model), maker: model.maker }
    else open.push(model)
  }
  const text = open.filter(m => TEXT_JOBS.some(j => JOBS[j].task in m.tested)).sort(byMakerThenSize)
  if (!text.length) return null
  const rows: Record<string, ModelRow> = { ...M }
  for (const k of Object.keys(rows)) if (!JOBS.draw.models.includes(k) && !JOBS.speak.models.includes(k)) delete rows[k]
  for (const m of text) rows[m.slug] = [liveTitle(m), m.maker, cameWords(m.releasedAt), m.costPerM ?? 0, sizeWords(m.sizeClass, m.maker)]
  const passed = emptyPassed(), offered = emptyOffered(), states = emptyStates()
  const models: Record<JobKey, readonly string[]> = { ...STATIC_TABLE.models }
  const rec: Record<JobKey, string> = { ...STATIC_TABLE.rec }
  for (const j of TEXT_JOBS) {
    const task = JOBS[j].task
    const here = text.filter(m => task in m.tested)
    models[j] = here.map(m => m.slug)
    const want = M[STATIC_TABLE.rec[j]]
    const found = here.find(m => squash(liveTitle(m)) === squash(want[0]) && m.maker === want[1])
    if (!found) return null
    rec[j] = found.slug
    for (const m of here) {
      states[j][m.slug] = m.tested[task]
      if (m.tested[task] === "passed") { passed[j][m.slug] = m.slug; offered[j].push(m.slug) }
    }
  }
  const table: Table = { M: rows, models, rec, tx: text.map(m => m.slug) }
  return { table, passed, offered, states, retired, refreshedAt: list.refreshedAt, old: now - list.refreshedAt > LIST_STALE_AFTER_MS }
}

/** Kept model choices the live list no longer opens. A model its maker retired is named; one that is only not open now (no longer passed) is told without a name. A text task with no model open at all says nothing (nothing is chosen yet). */
export function goneLive(choices: ModelChoices, offered: OfferedMap, retired: RetiredMap): { job: JobKey; name: string | null; maker: string | null }[] {
  const out: { job: JobKey; name: string | null; maker: string | null }[] = []
  for (const job of TEXT_JOBS) {
    const value = choices[JOBS[job].task]
    if (!value.startsWith("model:")) continue
    const slug = value.slice(6)
    const gone = Object.prototype.hasOwnProperty.call(retired, slug) ? retired[slug] : null
    if (gone) out.push({ job, name: gone.name, maker: gone.maker })
    else if (offered[job].length > 0 && !offered[job].includes(slug)) out.push({ job, name: null, maker: null })
  }
  return out
}

// ---- reading the list: the comparison list first, the plain catalogue as it always was when that does not answer
export type ListState = {
  phase: "loading" | "ready"
  passed: PassedMap
  offered: OfferedMap
  catalogue: ChoiceCatalogue | null
  /** The kept choices are the page's own: live when at least one text task has a model that has passed. */
  live: boolean
  old: boolean
  /** The list was read at this time (words), or null when no catalogue has been read. */
  when: string | null
  /** The models the page draws: the design's table, or the live list's. */
  table: Table
  /** "live": the table is the live list's. Otherwise the design's own. */
  source: "static" | "live"
  /** Live only: where each model's testing stands, task by task. */
  states: StateMap
  /** Live only: models their maker has retired. */
  retired: RetiredMap
}
export const baseList = (): ListState => ({ phase: "ready", passed: emptyPassed(), offered: emptyOffered(), catalogue: null, live: false, old: false, when: null, table: STATIC_TABLE, source: "static", states: emptyStates(), retired: {} })
export type ListOutcome = "ready" | "stale" | "failed" | "off"
export type ListDeps = {
  /** NEXT_PUBLIC_STUDIO_MODEL_CATALOG: without it nothing is asked. */
  routeOn: boolean
  urls: { plain: string; intelligence: string }
  /** One GET of a Studio route: its status and JSON body (null when it has none). May throw (the network failed). */
  ask: (url: string) => Promise<{ status: number; body: unknown }>
  now: () => number
  /** The last good plain read, kept on this device so a failed read can say how old the list is. */
  keep: { read: () => string | null; write: (text: string) => void }
}
/**
 * The comparison list is asked for first. Only an answer that carries it (a refresh time and, per model, its fields, with the design's recommended models among them) draws the live list; it is old when
 * it was refreshed more than a day and a half ago. Any other answer is read exactly as the plain catalogue always was: a plain body that came back in its place is used as it is; a refusal or an error
 * asks the plain catalogue once more (not after a sign-out or a "not set up yet"). So a service that has not turned the list on changes nothing on the page.
 */
export async function readListFlow(deps: ListDeps): Promise<{ outcome: ListOutcome; next: ListState }> {
  const base = baseList()
  if (!deps.routeOn) return { outcome: "off", next: base }
  const ask = async (url: string) => {
    try {
      const answer = await deps.ask(url)
      return { ...answer, result: classifyCatalogueResponse(answer.status, answer.body) }
    } catch { return { status: 0, body: null as unknown, result: { kind: "error", reason: "unreachable" } as ReturnType<typeof classifyCatalogueResponse> } }
  }
  let answer = await ask(deps.urls.intelligence)
  if (answer.status === 200) {
    const list = parseIntelligenceList(answer.body)
    const live = list ? buildLiveRead(list, deps.now()) : null
    if (live) {
      const { table, passed, offered, states, retired, refreshedAt, old } = live
      return { outcome: old ? "stale" : "ready", next: { ...base, passed, offered, live: anyPassed(passed), old, when: whenWords(refreshedAt, deps.now()), table, source: "live", states, retired } }
    }
  }
  if (answer.result.kind !== "ready" && answer.status !== 401 && answer.status !== 503) answer = await ask(deps.urls.plain)
  const { result, body } = answer
  if (result.kind === "ready") {
    const catalogue = withPresets(result.catalogue, body)
    const read = readCatalogue(catalogue), at = deps.now()
    deps.keep.write(serializeList(read, at))
    return { outcome: "ready", next: { ...base, ...read, catalogue, live: anyPassed(read.passed), when: whenWords(at, at) } }
  }
  if (result.kind === "not-available") return { outcome: "off", next: base }
  const kept = parseList(deps.keep.read())
  return { outcome: "failed", next: kept ? { ...base, ...kept.read, live: anyPassed(kept.read.passed), old: true, when: whenWords(kept.at, deps.now()) } : { ...base, old: true } }
}
