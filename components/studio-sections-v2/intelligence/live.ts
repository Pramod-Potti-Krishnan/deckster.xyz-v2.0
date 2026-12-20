// Intelligence, revised page: what the page reads from the model catalogue and from the saved choices. Pure functions; every request is made by the component through Studio's own routes.
// Existing pieces only: /api/models/catalogue (lib/studio-model-catalog.ts), /api/model-choice/prefs and this device's store (lib/studio-model-choice.ts).
import { choiceGroup, offeredModels, type ChoiceCatalogue, type ModelChoices } from "@/lib/studio-model-choice"
import { modelTitle, providerLabel, providerOf } from "@/lib/studio-model-catalog"
import { JOBS, JOB_KEYS, M, TEXT_JOBS, type JobKey } from "./data"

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
