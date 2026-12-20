// Studio sections v2, Intelligence (revised page, design FROZEN 17 Dec 2026): source-reading checks plus the pure logic, run in plain node. No network, no browser, no services.
// Run: node scripts/test-studio-sv2-intelligence.mjs
//   A. off      the page keeps its old render byte for byte: one branch, after the shell check, before the old return; the element tree with the switch off hashes the same as the base page's
//   B. screens  every screen of the design (IN2-1 .. IN2-17, in order) has its state in data.ts and the component reads each state it uses; dark and narrow lists match the design
//   C. controls every button has a handler or is disabled; every select has onChange; no dead control
//   D. urls     no hard-coded URL; only Studio's own routes (the catalogue endpoint constant, the voice sample route); only the two existing flags are read, as literals
//   E. words    the design's words are in the component
//   F. logic    cost words, the catalogue read (who has passed), kept choices, retired choices, the saved form
//   G. css      every rule is scoped under .sv2-intelligence
import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const require = createRequire(import.meta.url)
const ts = require("typescript")
const read = f => fs.readFileSync(path.join(root, f), "utf8")
let failed = 0, total = 0
const ok = (name, cond, extra) => { total++; if (!cond) { failed++; console.log("FAIL " + name + (extra ? " :: " + extra : "")) } else console.log("ok   " + name) }

const DIR = "components/studio-sections-v2/intelligence"
const PAGE = "app/(app)/studio/intelligence/page.tsx"
const comp = read(`${DIR}/intelligence-v2.tsx`), data = read(`${DIR}/data.ts`), live = read(`${DIR}/live.ts`), css = read(`${DIR}/intelligence-v2.css`), page = read(PAGE)

// ---- the TypeScript, transpiled and run here (a tiny loader: "@/x" and "./x" resolve to the repo's files; React and the frame are stubs where a file needs them)
function loader(stubs = {}) {
  const cache = new Map()
  const resolveFile = (from, spec) => {
    const base = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(from), spec)
    for (const ext of ["", ".ts", ".tsx", "/index.ts"]) if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext
    return null
  }
  const load = file => {
    if (cache.has(file)) return cache.get(file).exports
    const out = ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file }).outputText
    const mod = { exports: {} }
    cache.set(file, mod)
    const req = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.startsWith("@/") || spec.startsWith(".")) { const f = resolveFile(file, spec); if (f) return load(f) }
      return require(spec)
    }
    vm.runInThisContext(`(function(exports,require,module,__filename,__dirname){${out}\n})`, { filename: file })(mod.exports, req, mod, file, path.dirname(file))
    return mod.exports
  }
  return load
}

// ---------------------------------------------------------------------------------------------------------------- A. off
const LAYOUT = "app/(app)/studio/intelligence/layout.tsx"
const layout = read(LAYOUT)
const BASE_LAYOUT = `import type { ReactNode } from "react"
import { IntelligenceModels } from "@/components/studio-personal/intelligence-models"

/**
 * NEXT_PUBLIC_STUDIO_MODEL_CATALOG (exact "true", default off; build-time), with the Studio shell (the page is a 404 without it). The Intelligence page itself (page.tsx, the workspace, the chooser)
 * is not touched: this layout adds the "Models" section below it. Off, it returns the page exactly as it was: no wrapper, no section, no request.
 */
export default function IntelligenceLayout({ children }: { children: ReactNode }) {
  if (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL !== "true" || process.env.NEXT_PUBLIC_STUDIO_MODEL_CATALOG !== "true") return <>{children}</>
  return <div className="sp-mc-frame" data-studio-model-catalog-frame="true">{children}<IntelligenceModels /></div>
}
`
{
  // The page file is NOT edited (four older pins hold it byte for byte); the switch lives in the layout, which wraps the page.
  ok("A0 page.tsx is not touched by this change", !read(PAGE).includes("studioSv2On") && !read(PAGE).includes("IntelligenceSv2"))
  const added = layout.split("\n").filter(l => !BASE_LAYOUT.split("\n").includes(l))
  ok("A1 layout: only the two imports, the comment and the one branch are new", added.length === 4 && added.filter(l => l.includes('studioSv2On("intelligence")')).length === 1 && added.some(l => l.includes("IntelligenceSv2 }")) && added.some(l => l.includes("studioSv2On } from")), JSON.stringify(added))
  const lines = layout.split("\n")
  const iFn = lines.findIndex(l => l.includes("export default function IntelligenceLayout"))
  const iBranch = lines.findIndex(l => l.includes('studioSv2On("intelligence")'))
  const iOld = lines.findIndex(l => l.includes("NEXT_PUBLIC_STUDIO_MODEL_CATALOG !== \"true\") return"))
  ok("A2 layout: the branch is the first statement, before the old early return", iFn > 0 && iBranch === iFn + 2 && iOld > iBranch)
  ok("A3 layout: every old line is still there, in order", (() => { let at = -1; for (const l of BASE_LAYOUT.split("\n")) { const k = lines.indexOf(l, at + 1); if (k < 0) return false; at = k } return true })())

  // What the layout returns, with the switch off, hashed against the base layout's; and with it on.
  const mkLayout = (source, env) => {
    Object.keys(process.env).filter(k => k.startsWith("NEXT_PUBLIC_STUDIO_")).forEach(k => delete process.env[k])
    Object.assign(process.env, env)
    const React = require("react")
    const stub = name => Object.assign(() => null, { displayName: name })
    const file = path.join(root, "app/(app)/studio/intelligence/__layout_under_test.tsx")
    const lib = fs.readFileSync(path.join(root, "lib/studio-sections-v2.ts"), "utf8")
    const libOut = ts.transpileModule(lib, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
    const libMod = { exports: {} }
    vm.runInThisContext(`(function(exports,require,module){${libOut}\n})`)(libMod.exports, require, libMod)
    const stubs = {
      react: React, "react/jsx-runtime": require("react/jsx-runtime"),
      "@/components/studio-personal/intelligence-models": { IntelligenceModels: stub("IntelligenceModels") },
      "@/components/studio-sections-v2/intelligence/intelligence-v2": { IntelligenceSv2: stub("IntelligenceSv2") },
      "@/lib/studio-sections-v2": libMod.exports,
    }
    const out = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React, esModuleInterop: true }, fileName: file }).outputText
    const mod = { exports: {} }
    vm.runInThisContext(`(function(exports,require,module,React){${out}\n})`)(mod.exports, q => (q in stubs ? stubs[q] : require(q)), mod, React)
    const el = mod.exports.default({ children: React.createElement("main", { id: "page" }, "PAGE") })
    const tree = e => (e && typeof e === "object" && "type" in e ? { type: typeof e.type === "string" ? e.type : (e.type.displayName ?? String(e.type)), props: Object.fromEntries(Object.entries(e.props ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.map(tree) : tree(v)])) } : e === undefined ? "undefined" : e)
    return JSON.stringify(tree(el))
  }
  const sha = x => crypto.createHash("sha256").update(x).digest("hex").slice(0, 16)
  const shell = { NEXT_PUBLIC_STUDIO_V4_SHELL: "true" }
  const catalog = { ...shell, NEXT_PUBLIC_STUDIO_MODEL_CATALOG: "true" }
  const offCases = [
    ["unset", shell], ["false", { ...shell, NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "false" }], ["1", { ...shell, NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "1" }], ["TRUE", { ...shell, NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "TRUE" }],
    ["catalog on", catalog], ["other sections on", { ...catalog, NEXT_PUBLIC_STUDIO_SV2_THEMES: "true", NEXT_PUBLIC_STUDIO_SV2_TEMPLATES: "true", NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: "true" }],
    ["no shell, switch on", { NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "true" }], ["no shell", {}],
  ]
  for (const [name, env] of offCases) {
    const a = mkLayout(layout, env), b = mkLayout(BASE_LAYOUT, env)
    ok(`A4 switch off (${name}): the layout's output hashes the same as the base layout's (${sha(a)})`, a === b, `${sha(a)} vs ${sha(b)}`)
  }
  const on = mkLayout(layout, { ...shell, NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "true" })
  ok("A5 switch on (with the shell): the layout returns the revised screen alone", on.includes('"type":"IntelligenceSv2"') && !on.includes("IntelligenceModels") && !on.includes("PAGE"), on)
  const onCat = mkLayout(layout, { ...catalog, NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "true" })
  ok("A5b switch on with the model catalogue on: no old Models bar under the revised page", onCat.includes('"type":"IntelligenceSv2"') && !onCat.includes("IntelligenceModels"), onCat)
  const onNoShell = mkLayout(layout, { NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: "true" })
  ok("A6 switch on without the shell: the layout leaves the page alone (the page itself is a 404 there)", onNoShell === mkLayout(BASE_LAYOUT, {}), onNoShell)
}

// ---------------------------------------------------------------------------------------------------------------- B. screens
const DESIGN_SC = ["IN2-1", "IN2-2", "IN2-3", "IN2-4", "IN2-5", "IN2-6", "IN2-7", "IN2-8", "IN2-9", "IN2-10", "IN2-11", "IN2-12", "IN2-13", "IN2-14", "IN2-15", "IN2-16", "IN2-17"]
const DESIGN_TITLES = ["The page, with a live list", "A menu opened", "Comparing with a Claude model", "Comparing with a GPT model", "Chosen, with your own mix", "A new model, still being tested", "Imagery", "Imagery, the menu", "Voice & Narration", "Managed by Deckster, opened", "All models", "All models, one maker", "A model is retired by its maker", "The list could not be refreshed", "A choice could not be saved", "The first step: a live list, before choosing opens", "The page could not load"]
{
  const D = loader()(path.join(root, DIR, "data.ts"))
  ok("B1 data: 17 screens, in the design's order, with the design's titles", JSON.stringify(D.SCREENS.map(s => s.id)) === JSON.stringify(DESIGN_SC) && JSON.stringify(D.SCREENS.map(s => s.title)) === JSON.stringify(DESIGN_TITLES))
  ok("B2 data: dark screens IN2-1, IN2-2, IN2-5; narrow IN2-1, IN2-2, IN2-3, IN2-5", JSON.stringify(D.DARK_SCREENS) === JSON.stringify(["IN2-1", "IN2-2", "IN2-5"]) && JSON.stringify(D.NARROW_SCREENS) === JSON.stringify(["IN2-1", "IN2-2", "IN2-3", "IN2-5"]))
  const usedKeys = new Set(D.SCREENS.flatMap(s => Object.keys(s.state)))
  const handled = { job: "fx?.job", menu: "fx?.menu", look: "fx?.look", pick: "fx?.pick", more: "fx?.more", dlg: 'fx?.dlg === "all"', q: "fx?.q", live: "fx.live", old: "fx.old", gone: "fx?.gone", err: "fx?.err", fail: "fx?.fail" }
  ok("B3 component: every state a screen sets is read by the component", [...usedKeys].every(k => k in handled && comp.includes(handled[k])), [...usedKeys].filter(k => !(k in handled && comp.includes(handled[k]))).join(","))
  ok("B4 component: the page, the menu, the comparison, Managed by Deckster, All models and the could-not-load screen all exist", ["renderMenu", "renderSide", "mgb", "All text models", "LoadFailed", "Guard"].every(w => comp.includes(w)))
  ok("B5 the five tasks are the router's five groups", ["planning_strategy", "content_writing", "research_analysis", "imagery", "voice_narration"].every(g => data.includes(`task: "${g}"`)))
  ok("B6 the design's model table: 13 text, 4 picture, 3 voice models", (() => { const keys = Object.keys(D.M); return D.TX.length === 13 && keys.length === 20 && D.JOBS.draw.models.length === 4 && D.JOBS.speak.models.length === 3 })())
}

// ---------------------------------------------------------------------------------------------------------------- C. controls
{
  // Every opening <button ...> and <select ...> in the component, read with brace depth so an arrow's ">" does not end a tag.
  const tags = []
  const re = /<(button|select)\b/g
  let m
  while ((m = re.exec(comp))) {
    let i = m.index + m[0].length, depth = 0, q = null
    for (; i < comp.length; i++) {
      const c = comp[i]
      if (q) { if (c === q) q = null; continue }
      if (c === '"' || c === "'" || c === "`") { q = c; continue }
      if (c === "{") depth++
      else if (c === "}") depth--
      else if (c === ">" && depth === 0) break
    }
    tags.push({ kind: m[1], text: comp.slice(m.index, i + 1) })
  }
  ok(`C1 controls: ${tags.length} buttons and selects found`, tags.length >= 15)
  const dead = tags.filter(t => (t.kind === "button" && !/onClick=|disabled(?![A-Za-z])/.test(t.text)) || (t.kind === "select" && !/onChange=/.test(t.text)))
  ok("C2 every button has onClick or is disabled; every select has onChange", dead.length === 0, dead.map(t => t.text.slice(0, 80)).join(" | "))
  ok("C3 every button states its type (never a form submit)", tags.filter(t => t.kind === "button").every(t => /type="button"/.test(t.text)))
  const handlers = ["openJob", "openMenu", "use()", "reset()", "refresh()", "hear(", "setMore", "setDlg", "setQ", "setLook", "setGone"]
  ok("C4 the handlers the controls call exist", handlers.every(h => comp.includes(h)))
  ok("C5 a dead control cannot save: choosing is refused for a model still being tested, and for imagery and narration", /if \(busy \|\| !JOBS\[j\]\.text \|\| test\(j, c\)\) return/.test(comp))
  ok("C6 a save that fails changes nothing on the page", /if \(!ok\) \{ setSaveFailed\(true\); return \}\n\s+setSaveFailed\(false\)\n\s+setPick\(next\)/.test(comp))
  ok("C7 a menu closes on Escape and on a press outside", comp.includes('e.key === "Escape") setMenu(null)') && comp.includes("pointerdown"))
  ok("C8 the retired-model message can be dismissed (Fine) and the old-list message can be retried (Try again)", comp.includes("Fine</button>") && comp.includes("void refresh()"))
}

// ---------------------------------------------------------------------------------------------------------------- D. urls
{
  const files = { "intelligence-v2.tsx": comp, "data.ts": data, "live.ts": live, "intelligence-v2.css": css }
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").split("\n").map(l => l.replace(/(^|\s)\/\/.*$/, "")).join("\n")
  for (const [name, src] of Object.entries(files)) ok(`D1 ${name}: no hard-coded URL`, !/https?:\/\//.test(strip(src)) && !/wss?:\/\//.test(strip(src)))
  const routes = [...strip(comp + live + data).matchAll(/["'`](\/api\/[^"'`$]*)/g)].map(x => x[1])
  ok("D2 only the narration sample route is written out; the catalogue route comes from lib/studio-model-catalog", JSON.stringify([...new Set(routes)]) === JSON.stringify(["/api/narration/voice/sample/"]) && comp.includes("MODEL_CATALOG_ENDPOINT"), JSON.stringify(routes))
  ok("D3 no new NEXT_PUBLIC_*_URL and no router or Director address is read here", !/NEXT_PUBLIC_[A-Z_]*URL|MODEL_ROUTER|DIRECTOR_API_URL/.test(strip(comp + data + live)))
  const envs = [...new Set([...strip(comp + live + data).matchAll(/process\.env\.([A-Z0-9_]+)/g)].map(x => x[1]))].sort()
  ok("D4 only the two existing flags are read, as literals", JSON.stringify(envs) === JSON.stringify(["NEXT_PUBLIC_STUDIO_MODEL_CATALOG", "NEXT_PUBLIC_STUDIO_MODEL_CHOICE"]), envs.join(","))
  ok("D5 the browser asks only Studio's routes: no Director or router client, no user id sent", !/director|router|userId|user_id/i.test(strip(comp)))
  ok("D6 the page file reads no new environment name but the switch", page.split("\n").filter(l => /process\.env/.test(l)).length === 2)
}

// ---------------------------------------------------------------------------------------------------------------- E. words
{
  const words = [
    "Choose the model behind each part of your story.", "Following recommendations", "Follow recommendations", "Five tasks, five choices", "Model comparison", "Your current choice", "Compare with",
    "Cost beside our recommended model", "Managed by Deckster", "4 supporting tasks", "See all models", "All text models", "All makers", "Tested by Deckster", "Hear it",
    "Your choices are used for every new deck. Finished decks do not change.", "Deckster picks the model for every job today. The list is the real one; choosing opens when the tests are done.",
    "You can use it as soon as it passes on real decks.", "Pictures and voices open after the three text jobs.", "Choosing opens when the tests are done.", "Being tested", "Not open yet",
    "The list could not be refreshed.", "Your choice could not be saved. Nothing has changed.", "follows our recommendation again.", "This page could not be loaded",
    "Your decks are not affected. Deckster keeps using the models you had.", "The list is up to date", "Following our recommendations", "Our starting point",
    "The list comes from the service that runs the models, every morning. A new model appears here on its first day, and opens when it has passed our tests.",
  ]
  const all = comp + data
  const missing = words.filter(w => !all.includes(w))
  ok("E1 the design's words are in the page", missing.length === 0, missing.join(" | "))
  ok("E2 the managed tasks are the design's four", ["Places everything on the slide", "Looks at each finished slide for mistakes", "Finds the right page", "Short summaries and titles"].every(w => data.includes(w)))
  ok("E3 where there is no service behind a piece, the page says so (Coming soon notice, not a dead button)", comp.includes("Sv2ComingSoon") && comp.includes("The daily list"))
  ok("E4 no emoji and no dash used as a pause in the page's own words", !/[\u{1F300}-\u{1FAFF}☀-➿]/u.test(comp + data) && !/[–—]/.test(comp + data))
}

// ---------------------------------------------------------------------------------------------------------------- F. logic
{
  const load = loader()
  const D = load(path.join(root, DIR, "data.ts")), L = load(path.join(root, DIR, "live.ts"))
  const C = load(path.join(root, "lib/studio-model-catalog.ts")), K = load(path.join(root, "lib/studio-model-choice.ts"))
  ok("F1 cost words as the design's menu shows them", D.cost("lu", "f38") === "About an eighth of the cost" && D.cost("h4", "f38") === "About 2 times the cost" && D.cost("te", "s1") === "About half of the cost" && D.cost("ne", "f38") === "About 4 times the cost" && D.cost("fa", "f38") === "About 10 times the cost" && D.cost("f38", "f38") === "Same cost" && D.cost("i31", "i25") === "Paid per picture" && D.cost("mai", "fish") === "Paid per minute")
  ok("F2 the menu's short cost words", D.brief("lu", "f38") === "An eighth" && D.brief("te", "s1") === "About half" && D.brief("h4", "f38") === "About 2 times" && D.brief("so", "s1") === "Same cost")
  const now = new Date(2026, 11, 20, 10, 0).getTime()
  ok("F3 when: today, yesterday, an older day", D.whenWords(new Date(2026, 11, 20, 6, 0).getTime(), now) === "today, 6:00 am" && D.whenWords(new Date(2026, 11, 19, 18, 0).getTime(), now) === "yesterday, 6:00 pm" && D.whenWords(new Date(2026, 11, 3, 18, 5).getTime(), now) === "3 Dec, 6:05 pm")

  const fixture = JSON.parse(fs.readFileSync(path.join(root, "scripts/fixtures/studio-model-choice/catalogue-live-shape.json"), "utf8"))
  const cat = K.withPresets(C.parseCatalogue(fixture), fixture)
  const read = L.readCatalogue(cat)
  ok("F4 the catalogue read: the models certified for planning are the design's Gemini 3.8 Flash, GPT-6 Luna, GPT-6.1 Sol and Claude Opus 5.5", JSON.stringify(Object.keys(read.passed.plan).sort()) === JSON.stringify(["f38", "lu", "op", "s1"]), JSON.stringify(read.passed.plan))
  ok("F5 the catalogue read: writing and research also pass Claude Sonnet 5.5; each key carries the catalogue slug", read.passed.write.sn === "anthropic/claude-sonnet-5.5" && read.passed.find.sn === "anthropic/claude-sonnet-5.5" && read.passed.plan.s1 === "openai/gpt-6.1-sol" && !("sn" in read.passed.plan))
  ok("F6 imagery and narration are never choosable: nothing is read for them", Object.keys(read.passed.draw).length === 0 && Object.keys(read.passed.speak).length === 0)
  ok("F7 a model the design's table does not hold is not shown (it has no date or price)", !Object.values(read.passed.plan).some(s => /kimi|grok|qwen|deepseek|nemotron/.test(s)))
  ok("F8 live means at least one text task has a model that has passed", L.anyPassed(read.passed) && !L.anyPassed(L.emptyPassed()))

  const defaults = K.modelChoiceDefaults()
  const wanted = L.choicesFor({ ...defaults, content_writing: "balanced" }, { plan: "op" }, read.passed, ["plan"], "default")
  ok("F9 saving one task changes that task only: a preset kept elsewhere stays", wanted.planning_strategy === "model:anthropic/claude-opus-5.5" && wanted.content_writing === "balanced" && wanted.research_analysis === "default" && wanted.imagery === "default")
  const back = L.choicesFor(wanted, {}, read.passed, ["plan"], "default")
  ok("F10 choosing the recommendation again clears the task (the router's default)", back.planning_strategy === "default")
  ok("F11 the wire form carries the slug: { model }, and the recommendation as null", (() => { const w = K.toWire(wanted).preferences; return JSON.stringify(w.planning_strategy) === JSON.stringify({ model: "anthropic/claude-opus-5.5" }) })() && K.toWire(back).preferences.planning_strategy === null)
  const picks = L.picksFromChoices(wanted, read.passed)
  ok("F12 kept choices read back as the page's models; a preset or an unknown model shows the recommendation", picks.plan === "op" && !("write" in picks) && !("find" in picks) && Object.keys(L.picksFromChoices({ ...defaults, planning_strategy: "model:vendor/unknown" }, read.passed)).length === 0)
  const gone = L.goneChoices({ ...defaults, content_writing: "model:openai/gpt-6-retired", planning_strategy: "model:openai/gpt-6-luna" }, read.offered, cat)
  ok("F13 a kept model the catalogue no longer offers is named, for that task only", gone.length === 1 && gone[0].job === "write" && gone[0].slug === "openai/gpt-6-retired")
  const raw = L.serializeList(read, 1000)
  const back2 = L.parseList(raw)
  ok("F14 the last good read round-trips; a wrong shape reads as none", back2 && back2.at === 1000 && JSON.stringify(back2.read.passed.plan) === JSON.stringify(read.passed.plan) && L.parseList("{}") === null && L.parseList("nope") === null && L.parseList(null) === null)
  ok("F15 a stored model id the table does not hold is dropped on read", (() => { const p = JSON.parse(raw); p.passed.plan["zzz"] = "x/y"; return !("zzz" in L.parseList(JSON.stringify(p)).read.passed.plan) })())
}

// ---------------------------------------------------------------------------------------------------------------- G. css
{
  const strip = css.replace(/\/\*[\s\S]*?\*\//g, "")
  const selectors = []
  let depth = 0, buf = "", atRule = false
  for (const c of strip) {
    if (c === "{") { if (depth === 0) atRule = buf.trim().startsWith("@"); if (!atRule || depth >= 1) selectors.push(buf.trim()); buf = ""; depth++ }
    else if (c === "}") { depth--; buf = "" }
    else if (c === ";" && depth > 0 && false) buf = ""
    else buf += c
  }
  const bad = selectors.filter(s => s && !s.startsWith("@")).flatMap(s => s.split(",").map(x => x.trim())).filter(s => s && !/^(\.sv2-intelligence|\.sv2\.sv2-intelligence)\b/.test(s))
  ok("G1 every css selector is scoped under .sv2-intelligence", bad.length === 0, bad.slice(0, 5).join(" | "))
  ok("G2 the page is a container so the narrow rules follow the window, not the screen", css.includes("container-type:inline-size") && css.includes("@container (max-width:700px)"))
  ok("G3 the dialog and the toast are outside the container (a container holds fixed boxes inside itself)", /<\/Guard>\s*\n\s*\{dlg \?/.test(comp) && /\{toast\}\s*\n\s*<\/Sv2Page>/.test(comp))
}

console.log(`\n${total - failed} of ${total} checks passed`)
process.exit(failed ? 1 : 0)
