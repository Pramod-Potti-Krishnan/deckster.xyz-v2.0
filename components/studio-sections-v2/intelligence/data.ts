// Intelligence, revised page (sections-v2 design "Intelligence: today's page, with a live list", FROZEN 17 Dec 2026).
// Pure data and words: no request, no environment read. The model table is the design's own list (names, dates and list prices from OpenRouter's public list, read 16 Dec 2026);
// which models have PASSED is not here: the page reads that from the model catalogue (lib/studio-model-catalog.ts) when that route is on.

export type JobKey = "plan" | "write" | "find" | "draw" | "speak"
export type IconName = "plan" | "pen" | "find" | "img" | "mic" | "ok" | "warn" | "lock" | "ch" | "re" | "play" | "pause" | "x"

export const ICON_PATHS: Record<IconName, string> = {
  plan: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z",
  pen: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  find: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5",
  img: "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01",
  mic: "M5 10v4M9 6v12M13 8v8M17 5v14M21 10v4",
  ok: "M5 12l5 5 9-10",
  warn: "M12 4l9 16H3zM12 10v4M12 17h.01",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  ch: "M9 6l6 6-6 6",
  re: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
  play: "M8 5l11 7-11 7z",
  pause: "M9 5v14M15 5v14",
  x: "M6 6l12 12M18 6L6 18",
}

/** id -> [name, maker, came out, price per million words-pieces written (0 = no per-word price), size or what it is, being tested in the design's example]. */
export type ModelRow = readonly [name: string, maker: string, came: string, price: number, size: string, testingInDesign?: boolean]
export const M: Record<string, ModelRow> = {
  f38: ["Gemini 3.8 Flash", "Google", "Sep 2026", 4.125, "Small and quick"],
  h4: ["Gemini 4 Hydrogen", "Google", "Nov 2026", 7.5, "Middle size", true],
  ne: ["Gemini 4 Neon", "Google", "Nov 2026", 15, "Large", true],
  ca: ["Gemini 4 Carbon", "Google", "Nov 2026", 20, "Google's largest", true],
  lu: ["GPT-6 Luna", "OpenAI", "Sep 2026", 0.5, "Small and quick"],
  te: ["GPT-6.1 Terra", "OpenAI", "Oct 2026", 5, "Middle size", true],
  s1: ["GPT-6.1 Sol", "OpenAI", "Sep 2026", 10, "Large"],
  so: ["GPT-6.2 Sol", "OpenAI", "Nov 2026", 10, "Large", true],
  as: ["GPT-6.3 Astra", "OpenAI", "Dec 2026", 40, "OpenAI's largest", true],
  ha: ["Claude Haiku 5.5", "Anthropic", "Oct 2026", 0.5, "Small and quick", true],
  sn: ["Claude Sonnet 5.5", "Anthropic", "Sep 2026", 10, "Middle size"],
  op: ["Claude Opus 5.5", "Anthropic", "Sep 2026", 20, "Large"],
  fa: ["Claude Fable 5.2", "Anthropic", "Nov 2026", 40, "Anthropic's largest", true],
  i25: ["Gemini 2.5 Flash Image", "Google", "Oct 2025", 0, "Draws pictures and backgrounds"],
  i31: ["Gemini 3.1 Flash Image", "Google", "Jun 2026", 0, "A newer picture model", true],
  i3p: ["Gemini 3 Pro Image", "Google", "Jun 2026", 0, "Google's larger picture model", true],
  gi: ["GPT-5.4 Image 2", "OpenAI", "Apr 2026", 0, "OpenAI's picture model", true],
  fish: ["Alloy", "Fish Audio", "", 0, "One clear, even voice"],
  mai: ["Ava and Andrew", "Microsoft", "", 0, "Two voices", true],
  tts: ["Zephyr, Puck and three more", "Google", "", 0, "Five voices", true],
}

export const TX: readonly string[] = ["f38", "h4", "ne", "ca", "lu", "te", "s1", "so", "as", "ha", "sn", "op", "fa"]

export type Job = { icon: IconName; label: string; blurb: string; about: string; models: readonly string[]; text: boolean; task: "planning_strategy" | "content_writing" | "research_analysis" | "imagery" | "voice_narration" }
export const JOBS: Record<JobKey, Job> = {
  plan: { icon: "plan", label: "Planning & Strategy", blurb: "Deck planning, story structure, narrative", about: "Turns your brief into a clear story and outline.", models: TX, text: true, task: "planning_strategy" },
  write: { icon: "pen", label: "Content Writing", blurb: "Slide text, speaker notes, rewriting", about: "Writes the text on the slides and the notes.", models: TX, text: true, task: "content_writing" },
  find: { icon: "find", label: "Research & Analysis", blurb: "Research planning, sources, analysis", about: "Looks things up, reads the sources and checks the figures.", models: TX, text: true, task: "research_analysis" },
  draw: { icon: "img", label: "Imagery", blurb: "Slide pictures and illustrations", about: "Draws the pictures and backgrounds.", models: ["i25", "i31", "i3p", "gi"], text: false, task: "imagery" },
  speak: { icon: "mic", label: "Voice & Narration", blurb: "Presentation narration", about: "Reads your speaker notes aloud.", models: ["fish", "mai", "tts"], text: false, task: "voice_narration" },
}
export const JOB_KEYS = Object.keys(JOBS) as JobKey[]
export const TEXT_JOBS = JOB_KEYS.filter(j => JOBS[j].text)
export const REC: Record<JobKey, string> = { plan: "f38", write: "s1", find: "s1", draw: "i25", speak: "fish" }
/** The voice sample (the narration picker's own clip route) a "Hear it" plays for each voice entry: the first voice named. */
export const VOICE_SAMPLE: Record<string, string> = { fish: "alloy", mai: "ava", tts: "zephyr" }

export const MANAGED: readonly (readonly [string, string])[] = [
  ["Layout", "Places everything on the slide"],
  ["Checking", "Looks at each finished slide for mistakes"],
  ["Search in your sources", "Finds the right page"],
  ["Small tasks", "Short summaries and titles"],
]

/** Date the model table was read; the page says so while no daily list feed exists. */
export const LIST_READ_ON = "16 December"

const FR: Record<number, string> = { 2: "half", 4: "a quarter", 8: "an eighth", 20: "a twentieth" }

/** The table a page draws from: the design's own (static, below) or the live list (live.ts builds one). Pictures and voices are always the design's. */
export type Table = {
  M: Record<string, ModelRow>
  /** Per task: the model ids it offers, in the order shown. */
  models: Record<JobKey, readonly string[]>
  /** Per task: the recommended model's id. */
  rec: Record<JobKey, string>
  /** Every text model, in the order "All models" lists them. */
  tx: readonly string[]
}
export const STATIC_TABLE: Table = {
  M,
  models: { plan: JOBS.plan.models, write: JOBS.write.models, find: JOBS.find.models, draw: JOBS.draw.models, speak: JOBS.speak.models },
  rec: REC,
  tx: TX,
}

/** Cost of `k` beside the recommendation `b`, in the design's words. `table` is the model table the ids belong to. */
export const costWith = (table: Record<string, ModelRow>, k: string, b: string): string => {
  if (!table[k][3]) return table[k][1] === "Fish Audio" || JOBS.speak.models.includes(k) ? "Paid per minute" : JOBS.draw.models.includes(k) ? "Paid per picture" : "Cost not given"
  if (!table[b][3]) return "Cost not given"
  const r = table[k][3] / table[b][3]
  if (k === b || Math.abs(r - 1) < 0.06) return "Same cost"
  if (r > 0.6 && r < 0.8) return "About three quarters of the cost"
  if (r >= 0.8 && r < 1.26) return "About the same cost"
  if (r < 1) { const d = Math.round(1 / r); return `About ${FR[d] || "1/" + d} of the cost` }
  return `About ${r < 1.75 ? 1.5 : Math.round(r)} times the cost`
}
export const briefWith = (table: Record<string, ModelRow>, k: string, b: string): string =>
  costWith(table, k, b).replace(/ (of )?the cost$/, "").replace("About the same cost", "About the same").replace(/^About (an?) /, (_m, a: string) => a[0].toUpperCase() + a.slice(1) + " ")
export const makersWith = (table: Record<string, ModelRow>, l: readonly string[]): string[] => [...new Set(l.map(k => table[k][1]))]

export const cost = (k: string, b: string): string => costWith(M, k, b)
export const brief = (k: string, b: string): string => briefWith(M, k, b)
export const makers = (l: readonly string[]): string[] => makersWith(M, l)

/** A "when" in the design's words: "today, 6:00 am", "yesterday, 6:00 pm", or "16 Dec, 6:00 pm". */
export function whenWords(at: number, now: number): string {
  const d = new Date(at), n = new Date(now)
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }).replace(/ /g, " ").toLowerCase()
  const day = (x: Date) => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())
  const diff = Math.round((day(n) - day(d)) / 86400000)
  if (diff <= 0) return `today, ${time}`
  if (diff === 1) return `yesterday, ${time}`
  return `${d.getDate()} ${d.toLocaleString("en-US", { month: "short" })}, ${time}`
}

/** Every screen of the design (SC list, in order): id, title, tag, note, and the state it opens in. `fixture` is only for the picture harness and the checks. */
export type ScreenState = {
  job?: JobKey; menu?: JobKey; look?: string; pick?: Partial<Record<JobKey, string>>; more?: boolean; dlg?: "all"; q?: string
  /** Service states the design shows, which a fixture can force. */
  live?: boolean; old?: boolean; gone?: boolean; err?: boolean; fail?: boolean
}
export const SCREENS: readonly { id: string; title: string; state: ScreenState }[] = [
  { id: "IN2-1", title: "The page, with a live list", state: {} },
  { id: "IN2-2", title: "A menu opened", state: { menu: "plan" } },
  { id: "IN2-3", title: "Comparing with a Claude model", state: { look: "sn" } },
  { id: "IN2-4", title: "Comparing with a GPT model", state: { look: "s1" } },
  { id: "IN2-5", title: "Chosen, with your own mix", state: { pick: { write: "sn", find: "op" } } },
  { id: "IN2-6", title: "A new model, still being tested", state: { look: "ne" } },
  { id: "IN2-7", title: "Imagery", state: { job: "draw" } },
  { id: "IN2-8", title: "Imagery, the menu", state: { job: "draw", menu: "draw" } },
  { id: "IN2-9", title: "Voice & Narration", state: { job: "speak" } },
  { id: "IN2-10", title: "Managed by Deckster, opened", state: { more: true } },
  { id: "IN2-11", title: "All models", state: { dlg: "all" } },
  { id: "IN2-12", title: "All models, one maker", state: { dlg: "all", q: "Anthropic" } },
  { id: "IN2-13", title: "A model is retired by its maker", state: { gone: true, job: "write" } },
  { id: "IN2-14", title: "The list could not be refreshed", state: { old: true } },
  { id: "IN2-15", title: "A choice could not be saved", state: { err: true, look: "op" } },
  { id: "IN2-16", title: "The first step: a live list, before choosing opens", state: { live: false } },
  { id: "IN2-17", title: "The page could not load", state: { fail: true } },
]
/** The screens the design also shows in the dark, and in a narrow window (390 px). */
export const DARK_SCREENS = ["IN2-1", "IN2-2", "IN2-5"] as const
export const NARROW_SCREENS = ["IN2-1", "IN2-2", "IN2-3", "IN2-5"] as const
