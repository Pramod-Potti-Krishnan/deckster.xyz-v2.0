// Studio sections v2, Intelligence on live data (WP-I4): the comparison list read from Studio's catalogue route (?view=intelligence) and drawn in place of the design's table. Plain node: no network, no browser, no services.
// Run: node scripts/test-studio-sv2-intelligence-live.mjs
//   P. parser   lib/studio-model-catalog.ts parseIntelligenceList: the wire shape, every field checked, anything else is null
//   Q. route    the query the route forwards (view=intelligence, once, last); Director's answer for it passes through; every older rule is as it was
//   L. table    live.ts buildLiveRead: names, makers, sizes, dates, costs, test states, retired models, the list's age, the cases that keep the design's table
//   F. flow     live.ts readListFlow with a mocked route, one case per screen: a new model, a retired model, a size not given, an old list, a catalogue without the new shape, an error, a refused view
//   S. static   with nothing live, the page's words and the plain read are the base's byte for byte (hashed against the base commit)
//   C. source   the component asks the Studio route only, reads no new environment name, and keeps the design's states
import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { execFileSync } from "node:child_process"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const read = f => fs.readFileSync(path.join(root, f), "utf8")
let failed = 0, total = 0
const ok = (name, cond, extra) => { total++; if (!cond) { failed++; console.log("FAIL " + name + (extra ? " :: " + extra : "")) } else console.log("ok   " + name) }
const same = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} vs ${JSON.stringify(b)}`)
const sha = x => crypto.createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex").slice(0, 16)

const DIR = "components/studio-sections-v2/intelligence"
const LIB = "lib/studio-model-catalog.ts"
const ROUTE = "app/api/models/catalogue/route.ts"
const BASE = "642b7866"

function loader(files = {}) {
  const cache = new Map()
  const resolveFile = (from, spec) => {
    const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const ext of ["", ".ts", ".tsx", "/index.ts"]) if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext
    return null
  }
  const load = file => {
    if (cache.has(file)) return cache.get(file).exports
    const out = ts.transpileModule(files[file] ?? fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file }).outputText
    const mod = { exports: {} }
    cache.set(file, mod)
    const req = spec => {
      if (spec.startsWith("@/") || spec.startsWith(".")) { const f = resolveFile(file, spec); if (f) return load(f) }
      return require(spec)
    }
    vm.runInThisContext(`(function(exports,require,module,__filename,__dirname){${out}\n})`, { filename: file })(mod.exports, req, mod, file, path.dirname(file))
    return mod.exports
  }
  return load
}
const load = loader()
const C = load(path.join(root, LIB)), D = load(path.join(root, DIR, "data.ts")), L = load(path.join(root, DIR, "live.ts")), K = load(path.join(root, "lib/studio-model-choice.ts"))

// ---- a mocked comparison list, in the wire shape (cost_per_m is the blend (3 x in + out) / 4, a string with 2 decimals)
const TASKS = ["planning_strategy", "content_writing", "research_analysis"]
const row = (maker, name, size, released, status, cost, tested) => ({ maker, name, size_class: size, released_at: released, status, cost_per_m: cost, tested })
const all = state => Object.fromEntries(TASKS.map(t => [t, state]))
const PASSED = all("passed")
const MODELS = () => ({
  "google/gemini-3.8-flash": row("Google", "Gemini 3.8 Flash", "small", "2026-09-10", "passed", "4.13", PASSED),
  "google/gemini-4-hydrogen": row("Google", "Gemini 4 Hydrogen", "middle", "2026-11-03", "testing", "7.50", all("testing")),
  "google/gemini-4-neon": row("Google", "Gemini 4 Neon", "large", "2026-11-12", "new", "15.00", all("testing")),
  "google/gemini-4-carbon": row("Google", "Gemini 4 Carbon", "largest", "2026-11-20", "new", "20.00", all("testing")),
  "openai/gpt-6-luna": row("OpenAI", "GPT-6 Luna", "small", "2026-09-02", "passed", "0.50", PASSED),
  "openai/gpt-6.1-terra": row("OpenAI", "GPT-6.1 Terra", "middle", "2026-10-14", "testing", "5.00", all("testing")),
  "openai/gpt-6.1-sol": row("OpenAI", "GPT-6.1 Sol", "large", "2026-09-21", "passed", "10.00", PASSED),
  "openai/gpt-6.2-sol": row("OpenAI", "GPT-6.2 Sol", "large", "2026-11-05", "testing", "10.00", all("testing")),
  "openai/gpt-6.3-astra": row("OpenAI", "GPT-6.3 Astra", "largest", "2026-12-01", "new", "40.00", all("testing")),
  "anthropic/claude-haiku-5.5": row("Anthropic", "Claude Haiku 5.5", "small", "2026-10-02", "testing", "0.50", all("testing")),
  "anthropic/claude-sonnet-5.5": row("Anthropic", "Claude Sonnet 5.5", "middle", "2026-09-18", "passed", "10.00", PASSED),
  "anthropic/claude-opus-5.5": row("Anthropic", "Claude Opus 5.5", "large", "2026-09-18", "passed", "20.00", PASSED),
  "anthropic/claude-fable-5.2": row("Anthropic", "Claude Fable 5.2", "largest", "2026-11-17", "new", "40.00", all("testing")),
})
const NOW = new Date(2026, 11, 21, 12, 0).getTime()
const FRESH = new Date(2026, 11, 21, 11, 0).toISOString()
const OLD = new Date(2026, 11, 19, 18, 0).toISOString()
const body = (over = {}, models = MODELS(), at = FRESH) => ({ list_refreshed_at: at, models: { ...models, ...over } })

// ---------------------------------------------------------------------------------------------------------------- P. parser
{
  const p = C.parseIntelligenceList(body())
  ok("P1 the wire shape reads: 13 models and the refresh time", p && p.models.length === 13 && p.refreshedAt === Date.parse(FRESH))
  const neon = p.models.find(m => m.slug === "google/gemini-4-neon")
  same("P2 one model, every field", neon, { slug: "google/gemini-4-neon", maker: "Google", name: "Gemini 4 Neon", sizeClass: "large", releasedAt: "2026-11-12", status: "new", costPerM: 15, tested: { planning_strategy: "testing", content_writing: "testing", research_analysis: "testing" } })
  ok("P3 a refresh time of null is read (the page decides what it means)", C.parseIntelligenceList(body({}, MODELS(), null))?.refreshedAt === null)
  ok("P4 no list_refreshed_at key: not this shape", C.parseIntelligenceList({ models: MODELS() }) === null)
  ok("P5 a refresh time that is not a time: not this shape", C.parseIntelligenceList(body({}, MODELS(), "yesterday")) === null && C.parseIntelligenceList(body({}, MODELS(), 17)) === null && C.parseIntelligenceList(body({}, MODELS(), "2026-12-21")) === null)
  ok("P6 not an object, no models object, an empty models object: not this shape", [null, [], "x", 7, {}, { list_refreshed_at: FRESH }, { list_refreshed_at: FRESH, models: [] }, { list_refreshed_at: FRESH, models: {} }].every(b => C.parseIntelligenceList(b) === null))
  const odd = C.parseIntelligenceList(body({
    "google/no-maker": { name: "No maker", tested: PASSED }, "google/no-name": { maker: "Google", tested: PASSED }, "google/no-tested": { maker: "Google", name: "No tested" },
    "google/odd": row("Google", "Odd", "huge", "12 Nov 2026", "great", "1.5", { planning_strategy: "maybe", content_writing: "passed" }),
    "google/month13": row("Google", "Month 13", "small", "2026-13-01", "new", "10", {}),
  }))
  const o = odd.models.find(m => m.slug === "google/odd")
  ok("P7 a model without a maker, a name or a tested object is dropped", !odd.models.some(m => ["google/no-maker", "google/no-name", "google/no-tested"].includes(m.slug)))
  same("P8 a value that does not fit becomes null; a test state that is not one of the four words is dropped", [o.sizeClass, o.releasedAt, o.status, o.costPerM, o.tested], [null, null, null, null, { content_writing: "passed" }])
  ok("P9 a month that is not a month is not a date", odd.models.find(m => m.slug === "google/month13").releasedAt === null)
  ok("P10 a cost of 0.00 is not a price (shown as not given)", C.parseIntelligenceList(body({ "google/free": row("Google", "Free", "small", "2026-11-01", "new", "0.00", PASSED) })).models.find(m => m.slug === "google/free").costPerM === null)
  ok("P11 a slug that is an object-prototype name stays a plain model", (() => { const m = MODELS(); const b = JSON.parse(JSON.stringify(body())); b.models["__proto__x"] = row("Google", "Proto", "small", "2026-11-01", "new", "1.00", PASSED); const r = C.parseIntelligenceList(b); return r.models.some(x => x.slug === "__proto__x") && ({}).polluted === undefined })())
  ok("P12 the Studio route address is the catalogue route with the view", C.MODEL_CATALOG_INTELLIGENCE_URL === "/api/models/catalogue?view=intelligence")
}

// ---------------------------------------------------------------------------------------------------------------- Q. route
{
  const q = (...pairs) => C.parseCatalogueQuery(pairs)
  same("Q1 view=intelligence alone", q(["view", "intelligence"]), { ok: true, search: "?view=intelligence" })
  same("Q2 view=intelligence is added last, after the others, which are rebuilt in their fixed order as before", q(["view", "intelligence"], ["offset", "10"], ["limit", "10"], ["include_available", "true"]), { ok: true, search: "?include_available=true&limit=10&offset=10&view=intelligence" })
  for (const [name, pairs] of [["another view", [["view", "plain"]]], ["an empty view", [["view", ""]]], ["a cased view", [["view", "Intelligence"]]], ["a repeated view", [["view", "intelligence"], ["view", "intelligence"]]], ["a view with a tail", [["view", "intelligence&x=1"]]]]) {
    const r = q(...pairs)
    ok(`Q3 ${name} is refused and nothing is forwarded`, r.ok === false && r.code === "invalid_query" && !("search" in r))
  }
  ok("Q4 a bad older parameter beside a good view is still refused", q(["view", "intelligence"], ["limit", "0"]).ok === false && q(["view", "intelligence"], ["group", "x"]).ok === false)
  same("Q5 without a view, every older query is as it was", [q(), q(["limit", "7"]), q(["include_available", "false"])].map(r => r.search ?? r.error), ["", "?limit=7", "?include_available=false"])
  ok("Q6 an unsupported parameter still gets Director's own sentence", q(["group", "x"]).error === "Unsupported query parameter. Allowed: include_available, limit, offset.")
  const map = (s, b) => C.mapDirectorCatalogueResponse(s, b)
  same("Q7 Director's answer to the view (a refresh time and models, no groups) passes through untouched", map(200, body()), { status: 200, body: body() })
  same("Q8 so does one whose refresh time is null", map(200, body({}, MODELS(), null)), { status: 200, body: body({}, MODELS(), null) })
  for (const garbage of [{ list_refreshed_at: 5, models: {} }, { list_refreshed_at: "x" }, { models: {} }, { list_refreshed_at: null, models: [] }, null, []]) same(`Q9 a 200 that is neither shape is still a 502 (${JSON.stringify(garbage)})`, map(200, garbage).status, 502)
  same("Q10 Director's refusal of a view (its switch is off: 400) is a 502 in Studio's words", map(400, { error: "Unsupported query parameter.", code: "invalid_query" }), { status: 502, body: { error: "The model catalog could not be loaded right now.", code: "invalid_query" } })
  const route = read(ROUTE)
  ok("Q11 the route still forwards the validated search only, and still maps every answer", route.includes("/api/v1/models/catalogue${query.search}") && route.includes("mapDirectorCatalogueResponse(response.status, body)") && !route.includes("new URL(req.url).search}"))
}

// ---------------------------------------------------------------------------------------------------------------- L. table
{
  const list = C.parseIntelligenceList(body())
  const r = L.buildLiveRead(list, NOW)
  ok("L1 a fresh list builds, is not old, and draws 13 text models", r && !r.old && r.table.tx.length === 13 && r.refreshedAt === Date.parse(FRESH))
  const T = r.table
  same("L2 a row, in the design's words: name, maker, came out, size", [T.M["google/gemini-4-neon"][0], T.M["google/gemini-4-neon"][1], T.M["google/gemini-4-neon"][2], T.M["google/gemini-4-neon"][4]], ["Gemini 4 Neon", "Google", "Nov 2026", "Large"])
  same("L3 the size words of all four classes", [L.sizeWords("small", "Google"), L.sizeWords("middle", "Google"), L.sizeWords("large", "Google"), L.sizeWords("largest", "OpenAI"), L.sizeWords("largest", "Anthropic")], ["Small and quick", "Middle size", "Large", "OpenAI's largest", "Anthropic's largest"])
  ok("L4 no size class: Size not given", L.sizeWords(null, "Google") === "Size not given")
  same("L5 the order: Google, OpenAI, Anthropic, each small to largest", T.tx.map(s => T.M[s][0]), ["Gemini 3.8 Flash", "Gemini 4 Hydrogen", "Gemini 4 Neon", "Gemini 4 Carbon", "GPT-6 Luna", "GPT-6.1 Terra", "GPT-6.1 Sol", "GPT-6.2 Sol", "GPT-6.3 Astra", "Claude Haiku 5.5", "Claude Sonnet 5.5", "Claude Opus 5.5", "Claude Fable 5.2"])
  same("L6 the recommendations are the design's models (by name): Gemini 3.8 Flash for planning, GPT-6.1 Sol for writing and research; pictures and voices stay the design's", [T.rec.plan, T.rec.write, T.rec.find, T.rec.draw, T.rec.speak], ["google/gemini-3.8-flash", "openai/gpt-6.1-sol", "openai/gpt-6.1-sol", "i25", "fish"])
  same("L7 pictures and voices keep the design's ids and rows", [T.models.draw, T.models.speak], [D.JOBS.draw.models, D.JOBS.speak.models])
  const cw = (k, b) => D.costWith(T.M, k, b)
  same("L8 cost is a ratio to the recommendation, in the design's words", [cw("google/gemini-4-neon", T.rec.plan), cw("openai/gpt-6-luna", T.rec.plan), cw("openai/gpt-6.1-terra", T.rec.find), cw("anthropic/claude-opus-5.5", T.rec.find), cw("openai/gpt-6.2-sol", T.rec.find), cw(T.rec.plan, T.rec.plan)], ["About 4 times the cost", "About an eighth of the cost", "About half of the cost", "About 2 times the cost", "Same cost", "Same cost"])
  same("L9 passed is read from each task's own test state; a model that passed one task only is open for that task only", (() => {
    const m = MODELS(); m["google/gemini-4-neon"].tested = { planning_strategy: "passed", content_writing: "testing", research_analysis: "failed" }
    const x = L.buildLiveRead(C.parseIntelligenceList(body({}, m)), NOW)
    return [Object.keys(x.passed.plan).includes("google/gemini-4-neon"), Object.keys(x.passed.write).includes("google/gemini-4-neon"), x.states.find["google/gemini-4-neon"], x.states.write["google/gemini-4-neon"]]
  })(), [true, false, "failed", "testing"])
  same("L10 the open models of a task are exactly those that passed it", [Object.keys(r.passed.plan).sort(), r.offered.write.slice().sort()], [["anthropic/claude-opus-5.5", "anthropic/claude-sonnet-5.5", "google/gemini-3.8-flash", "openai/gpt-6-luna", "openai/gpt-6.1-sol"], ["anthropic/claude-opus-5.5", "anthropic/claude-sonnet-5.5", "google/gemini-3.8-flash", "openai/gpt-6-luna", "openai/gpt-6.1-sol"]])
  ok("L11 a new model reads as being tested (not open)", r.states.plan["google/gemini-4-neon"] === "testing" && !("google/gemini-4-neon" in r.passed.plan))
  ok("L12 a model that is not in a task's tests is not offered by that task", (() => { const m = MODELS(); m["google/gemini-4-neon"].tested = { planning_strategy: "testing" }; const x = L.buildLiveRead(C.parseIntelligenceList(body({}, m)), NOW); return x.table.models.plan.includes("google/gemini-4-neon") && !x.table.models.write.includes("google/gemini-4-neon") && !x.table.models.find.includes("google/gemini-4-neon") && x.table.tx.includes("google/gemini-4-neon") })())
  // retired
  const ret = L.buildLiveRead(C.parseIntelligenceList(body({ "openai/gpt-6-luna": row("OpenAI", "GPT-6 Luna", "small", "2026-09-02", "retired", "0.50", PASSED) })), NOW)
  ok("L13 a retired model is in no menu and no list, and is named for the notice", ret && !ret.table.tx.includes("openai/gpt-6-luna") && ret.table.models.write.every(k => k !== "openai/gpt-6-luna") && !("openai/gpt-6-luna" in ret.passed.write) && ret.retired["openai/gpt-6-luna"].name === "GPT-6 Luna" && ret.retired["openai/gpt-6-luna"].maker === "OpenAI")
  const choices = { ...K.modelChoiceDefaults(), content_writing: "model:openai/gpt-6-luna", planning_strategy: "model:anthropic/claude-opus-5.5" }
  same("L14 a kept choice of a retired model gives the notice, for that task only", L.goneLive(choices, ret.offered, ret.retired), [{ job: "write", name: "GPT-6 Luna", maker: "OpenAI" }])
  same("L15 and the retired model is no longer the task's pick: the recommendation shows again", L.picksFromChoices(choices, ret.passed), { plan: "anthropic/claude-opus-5.5" })
  same("L16 a kept choice that is only not open now is told without a name; one still open says nothing", L.goneLive({ ...K.modelChoiceDefaults(), content_writing: "model:google/gemini-4-neon", research_analysis: "model:openai/gpt-6.1-sol" }, r.offered, r.retired), [{ job: "write", name: null, maker: null }])
  ok("L17 a retired slug that is an object-prototype name does not break the notice", L.goneLive({ ...K.modelChoiceDefaults(), content_writing: "model:constructor" }, r.offered, r.retired).length === 1)
  // names with the maker in front
  ok("L18 a name that carries its maker in front is shown without it", L.liveTitle({ name: "Google: Gemini 4 Neon", maker: "Google" }) === "Gemini 4 Neon" && L.liveTitle({ name: "SpaceXAI: Grok", maker: "Google" }) === "SpaceXAI: Grok")
  const prefixed = JSON.parse(JSON.stringify(body())); for (const m of Object.values(prefixed.models)) m.name = `${m.maker}: ${m.name}`
  ok("L19 a list whose names carry the maker still finds the recommended models", L.buildLiveRead(C.parseIntelligenceList(prefixed), NOW)?.table.rec.plan === "google/gemini-3.8-flash")
  // dates and sizes not given
  const nogiven = L.buildLiveRead(C.parseIntelligenceList(body({ "google/gemini-4-neon": row("Google", "Gemini 4 Neon", null, null, "new", null, all("testing")) })), NOW)
  same("L20 no size, no date, no cost: Size not given, Not given, Cost not given", [nogiven.table.M["google/gemini-4-neon"][4], nogiven.table.M["google/gemini-4-neon"][2], D.costWith(nogiven.table.M, "google/gemini-4-neon", nogiven.table.rec.plan)], ["Size not given", "Not given", "Cost not given"])
  // age
  ok("L21 a list from the evening before is old by the next afternoon only after 36 hours; 35 hours is not old, 37 is", [35, 37].map(h => L.buildLiveRead(list, Date.parse(FRESH) + h * 3600000).old).join() === "false,true")
  ok("L22 a list refreshed two days ago is old", L.buildLiveRead(C.parseIntelligenceList(body({}, MODELS(), OLD)), NOW).old === true)
  // the cases that keep the design's table
  ok("L23 a refresh time of null keeps the design's table", L.buildLiveRead(C.parseIntelligenceList(body({}, MODELS(), null)), NOW) === null)
  ok("L24 a list without the design's recommended model of a task keeps the design's table", (() => { const m = MODELS(); delete m["openai/gpt-6.1-sol"]; return L.buildLiveRead(C.parseIntelligenceList(body({}, m)), NOW) === null })())
  ok("L25 a recommended model that the list marks retired keeps the design's table", (() => L.buildLiveRead(C.parseIntelligenceList(body({ "openai/gpt-6.1-sol": row("OpenAI", "GPT-6.1 Sol", "large", "2026-09-21", "retired", "10.00", PASSED) })), NOW) === null)())
  ok("L26 a list of other makers only, or of pictures only, keeps the design's table", L.buildLiveRead(C.parseIntelligenceList({ list_refreshed_at: FRESH, models: { "x/y": row("Mistral", "Y", "small", "2026-01-01", "new", "1.00", PASSED), "google/img": row("Google", "Img", null, null, "new", "1.00", { imagery: "passed" }) } }), NOW) === null)
  ok("L27 a maker the page does not show is left out of the table", !L.buildLiveRead(C.parseIntelligenceList(body({ "mistral/large": row("Mistral", "Mistral Large", "large", "2026-01-01", "new", "2.00", PASSED) })), NOW).table.tx.includes("mistral/large"))
  ok("L28 when it came out, in the design's words", L.cameWords("2026-09-02") === "Sep 2026" && L.cameWords("2026-12-31") === "Dec 2026" && L.cameWords(null) === "Not given")
}

// ---------------------------------------------------------------------------------------------------------------- F. flow
const plainFixture = JSON.parse(read("scripts/fixtures/studio-model-choice/catalogue-live-shape.json"))
const makeDeps = (answers, over = {}) => {
  const calls = [], kept = { text: over.kept ?? null }
  const deps = {
    routeOn: true, urls: { plain: C.MODEL_CATALOG_ENDPOINT, intelligence: C.MODEL_CATALOG_INTELLIGENCE_URL },
    ask: async url => { calls.push(url); const a = answers[url]; if (a === "throw") throw new Error("down"); return a ?? { status: 502, body: { error: "x", code: "director_error" } } },
    now: () => NOW, keep: { read: () => kept.text, write: text => { kept.text = text } }, ...over.deps,
  }
  return { deps, calls, kept }
}
const IU = C.MODEL_CATALOG_INTELLIGENCE_URL, PU = C.MODEL_CATALOG_ENDPOINT
{
  // the page of today: the plain catalogue read, the way the page has always read it (the expected value is built from the unchanged pieces)
  const today = () => { const cat = K.withPresets(C.parseCatalogue(plainFixture), plainFixture), rd = L.readCatalogue(cat); return { ...L.baseList(), ...rd, catalogue: cat, live: L.anyPassed(rd.passed), when: D.whenWords(NOW, NOW) } }

  let m = makeDeps({ [IU]: { status: 200, body: body() } })
  let out = await L.readListFlow(m.deps)
  ok("F1 a live answer: the live list, fresh, asked once, nothing kept on the device", out.outcome === "ready" && out.next.source === "live" && !out.next.old && out.next.live === true && m.calls.length === 1 && m.calls[0] === IU && m.kept.text === null)
  ok("F2 its age words: List updated today, 11:00 am", out.next.when === D.whenWords(Date.parse(FRESH), NOW) && /^today, /.test(out.next.when))

  // IN2-6 a new model, still being tested
  const neon = out.next
  ok("F3 IN2-6 a new model: in the menus and the list, not open, being tested", neon.table.models.plan.includes("google/gemini-4-neon") && neon.states.plan["google/gemini-4-neon"] === "testing" && !("google/gemini-4-neon" in neon.passed.plan))

  // IN2-13 a retired model
  m = makeDeps({ [IU]: { status: 200, body: body({ "openai/gpt-6-luna": row("OpenAI", "GPT-6 Luna", "small", "2026-09-02", "retired", "0.50", PASSED) }) } })
  out = await L.readListFlow(m.deps)
  same("F4 IN2-13 a retired model: named, in no list", [out.next.retired["openai/gpt-6-luna"], out.next.table.tx.includes("openai/gpt-6-luna")], [{ name: "GPT-6 Luna", maker: "OpenAI" }, false])

  // a size not given
  m = makeDeps({ [IU]: { status: 200, body: body({ "google/gemini-4-neon": row("Google", "Gemini 4 Neon", null, "2026-11-12", "new", "15.00", all("testing")) }) } })
  out = await L.readListFlow(m.deps)
  ok("F5 a size not given", out.next.table.M["google/gemini-4-neon"][4] === "Size not given")

  // IN2-14 an old list
  m = makeDeps({ [IU]: { status: 200, body: body({}, MODELS(), OLD) } })
  out = await L.readListFlow(m.deps)
  ok("F6 IN2-14 an old list: old, stale, and its own age in words, never today's", out.outcome === "stale" && out.next.old === true && out.next.source === "live" && out.next.when === D.whenWords(Date.parse(OLD), NOW) && /^19 Dec, /.test(out.next.when) && !/^today/.test(out.next.when), out.next.when)

  // IN2-16 live list, nothing has passed
  const none = MODELS(); for (const v of Object.values(none)) v.tested = all("testing")
  m = makeDeps({ [IU]: { status: 200, body: body({}, none) } })
  out = await L.readListFlow(m.deps)
  ok("F7 IN2-16 a live list before choosing opens: live source, no model open, not live (the page says choosing opens when the tests are done)", out.next.source === "live" && out.next.live === false && Object.values(out.next.passed).every(p => Object.keys(p).length === 0))

  // a catalogue without the new shape: Director's answer is the plain catalogue (its view is off or the list is not on)
  m = makeDeps({ [IU]: { status: 200, body: plainFixture } })
  out = await L.readListFlow(m.deps)
  same("F8 a catalogue without the new shape: the design's table, read exactly as the plain catalogue always was, asked once", [out.next.source, JSON.stringify(out.next) === JSON.stringify(today()), m.calls.length, out.outcome], ["static", true, 1, "ready"])
  ok("F9 and the last good read is kept on the device as before", L.parseList(m.kept.text)?.at === NOW)

  // Director refuses the view (its switch is off): a 502 through the route; the plain catalogue is asked once more
  m = makeDeps({ [IU]: { status: 502, body: { error: "x", code: "invalid_query" } }, [PU]: { status: 200, body: plainFixture } })
  out = await L.readListFlow(m.deps)
  same("F10 a refused view: the plain catalogue is asked next, and the page is today's", [m.calls, JSON.stringify(out.next) === JSON.stringify(today())], [[IU, PU], true])

  // a live-looking answer the page cannot use (no refresh time): the design's table, the plain catalogue is asked
  m = makeDeps({ [IU]: { status: 200, body: body({}, MODELS(), null) }, [PU]: { status: 200, body: plainFixture } })
  out = await L.readListFlow(m.deps)
  same("F11 a list that names no refresh time is not used: the plain catalogue is read", [out.next.source, m.calls], ["static", [IU, PU]])

  // an error
  m = makeDeps({ [IU]: "throw", [PU]: "throw" })
  out = await L.readListFlow(m.deps)
  same("F12 an error: the design's table, old, no list time (nothing was ever read)", [out.outcome, out.next.source, out.next.old, out.next.when], ["failed", "static", true, null])
  const kept = L.serializeList(L.readCatalogue(K.withPresets(C.parseCatalogue(plainFixture), plainFixture)), Date.parse(OLD))
  m = makeDeps({ [IU]: "throw", [PU]: "throw" }, { kept })
  out = await L.readListFlow(m.deps)
  same("F13 an error after an earlier good read: the design's table, that read, its own age in words", [out.next.source, out.next.old, out.next.when, out.next.live], ["static", true, D.whenWords(Date.parse(OLD), NOW), true])
  m = makeDeps({ [IU]: { status: 502, body: { code: "director_error" } }, [PU]: { status: 502, body: { code: "director_error" } } })
  out = await L.readListFlow(m.deps)
  ok("F14 a 502 on both: old, the design's table", out.outcome === "failed" && out.next.source === "static" && out.next.old)

  // not set up yet / signed out: no second ask
  for (const [name, a, expect] of [["not set up yet (503)", { status: 503, body: { error: "x", code: "router_not_configured", service_unavailable: true } }, "off"], ["signed out (401)", { status: 401, body: { error: "Unauthorized" } }, "failed"]]) {
    m = makeDeps({ [IU]: a })
    out = await L.readListFlow(m.deps)
    same(`F15 ${name}: asked once; ${expect}`, [m.calls.length, out.outcome, out.next.source], [1, expect, "static"])
  }

  // the flag off: nothing is asked
  m = makeDeps({}, { deps: { routeOn: false } })
  out = await L.readListFlow(m.deps)
  same("F16 NEXT_PUBLIC_STUDIO_MODEL_CATALOG off: nothing asked, the first step", [m.calls.length, out.outcome, out.next.source, out.next.live], [0, "off", "static", false])

}
{
  const mm = makeDeps({ [IU]: { status: 200, body: body() } }, { kept: "KEEP" })
  await L.readListFlow(mm.deps)
  ok("F18 the device's last good read is untouched by a live read", mm.kept.text === "KEEP")
}

// ---------------------------------------------------------------------------------------------------------------- S. static
{
  let baseData = null
  try { baseData = execFileSync("git", ["show", `${BASE}:${DIR}/data.ts`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }) } catch { baseData = null }
  if (!baseData) console.log("skip S: the base commit is not in this clone")
  else {
    const B = loader({ [path.join(root, DIR, "__base_data.ts")]: baseData })(path.join(root, DIR, "__base_data.ts"))
    // every pair the page can ask for: a model of a task against any model of the same task (the recommendation is one of them)
    const pairs = []
    for (const j of ["plan", "write", "find", "draw", "speak"]) for (const k of D.JOBS[j].models) for (const b of D.JOBS[j].models) pairs.push([k, b])
    const baseWords = pairs.map(([k, b]) => [B.cost(k, b), B.brief(k, b)]), nowWords = pairs.map(([k, b]) => [D.cost(k, b), D.brief(k, b)])
    ok(`S1 the design's cost and brief words, every pair a task can ask for (${pairs.length}), hash the same as the base's (${sha(baseWords)})`, sha(baseWords) === sha(nowWords))
    ok("S2 the makers of every task's list are the base's", ["plan", "write", "find", "draw", "speak"].every(j => JSON.stringify(D.makers(D.JOBS[j].models)) === JSON.stringify(B.makers(B.JOBS[j].models))))
    ok("S3 the design's table, its jobs, recommendations and screens are untouched", sha([D.M, D.TX, D.REC, D.SCREENS, D.MANAGED, D.VOICE_SAMPLE]) === sha([B.M, B.TX, B.REC, B.SCREENS, B.MANAGED, B.VOICE_SAMPLE]))
    ok("S4 the static table object is the design's table", D.STATIC_TABLE.M === D.M && D.STATIC_TABLE.rec === D.REC && D.STATIC_TABLE.tx === D.TX)
    ok("S5 a pair of ids only a live table holds: the words come from the table given", D.costWith({ a: ["A", "Google", "x", 8, ""], b: ["B", "Google", "x", 4, ""] }, "a", "b") === "About 2 times the cost")
  }
}

// ---------------------------------------------------------------------------------------------------------------- C. source
{
  const comp = read(`${DIR}/intelligence-v2.tsx`), live = read(`${DIR}/live.ts`), data = read(`${DIR}/data.ts`)
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map(l => l.replace(/(^|\s)\/\/.*$/, "")).join("\n")
  ok("C1 the component reads the list through readListFlow, with the Studio route's two addresses from the library", comp.includes("readListFlow") && comp.includes("MODEL_CATALOG_INTELLIGENCE_URL") && comp.includes("MODEL_CATALOG_ENDPOINT"))
  ok("C2 no URL is written out beside the narration sample route; no new environment name; no router, Director or user id in the page", !/https?:\/\//.test(strip(comp + live + data)) && [...strip(comp + live + data).matchAll(/process\.env\.([A-Z0-9_]+)/g)].map(x => x[1]).sort().join() === "NEXT_PUBLIC_STUDIO_MODEL_CATALOG,NEXT_PUBLIC_STUDIO_MODEL_CHOICE" && !/director|router|userId|user_id/i.test(strip(comp)))
  ok("C3 choosing stays closed for a model that has not passed, and for pictures and voices", /if \(busy \|\| !JOBS\[j\]\.text \|\| test\(j, c\)\) return/.test(comp) && comp.includes("disabled={busy || !text}"))
  ok("C4 a model that is not yet in tests reads Not open yet, a model in tests reads Being tested", comp.includes('live && !closedTo(j, c) ? "Being tested" : "Not open yet"') && comp.includes('"not_yet"') && comp.includes('"failed"'))
  ok("C5 the daily-list notice shows only on the design's table", comp.includes('list.source === "live" ? null :') && comp.includes("Sv2ComingSoon"))
  ok("C6 the retired notice and the list age use the design's words", comp.includes("has retired") && comp.includes("The list could not be refreshed.") && comp.includes("You see the one from"))
  ok("C7 no emoji and no dash used as a pause in the words", !/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(comp + data + live) && !/[–—]/.test(comp + data + live))
  ok("C8 the old-list try again does not say the list is up to date while it is still old", comp.includes('read.outcome === "ready") say("The list is up to date")'))
}

console.log(`\n${total - failed} of ${total} checks passed`)
process.exit(failed ? 1 : 0)
