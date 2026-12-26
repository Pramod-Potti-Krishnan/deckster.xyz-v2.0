#!/usr/bin/env node
// PK-2012-P slice V (DECK-1, 21 Dec 2026; PK: "all 11 fixes"): F1, one "Show canvas" in the Maya header, one "Back to Maya" pill on the canvas and no "Slides | Director" strip under the new chat, behind
// PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", with NEXT_PUBLIC_STUDIO_V4_SHELL; default off, build-time). No new flag.
//   1. switch-off identity: every existing file is its base byte for byte once this change's marked lines come out (pure insertions, the header's two replaced lines put back); registry, package.json, strips
//   2. the words, the decisions and the one companion source; the store the page, the header and the canvas share
//   3. the markup: off, nothing; on, the one "Show canvas" and the one "Back to Maya", in the narrow window and the wide one
//   4. clicks and focus: the header's click asks the gate, then the page; the pill's click goes back to the chat; focus follows
//   5. the hook the page calls: nothing with the switch off; the latest handlers; the panes it publishes
//   6. the Builder page: each marked line where it belongs, behind the switch; the two old strips are the base's, wrapped
//   7. the CSS: scoped to the pill's own marker, the palette at 4.5:1, a 44 px touch target, a focus ring
//   8. names: this change's attribute names are its own
//   9. mutants: each rule above is shown to catch a wrong change
// Keyless, offline: no network, no model call; react-dom/server and a small hook runner only.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripChatV2FixK2 } from './studio-chat-v2-fix-k2-strip.mjs' // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out of every file this proof reads
import { stripChatV2FixS } from './studio-chat-v2-fix-s-strip.mjs' // CHAT-V2-FIX-S (PK-2012-P slice S): slice S's lines come out of the files this proof reads (its registry and package.json lines, its thread lines, its lines in the older proofs it teaches)
import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
// The base: uat with PK-2012-K, the L slices, the PK-2012-P prep and PK-2012-P slices M and R merged (PR 738, 1cd22fa4). Set STUDIO_CHAT_V2_FIX_V_BASE for another one. Other PK-2012-P slices' lines (registry, package.json, page, header) are put aside on BOTH sides (dropOtherP), so a base that already has them, or one that has not, reads the same.
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_V_BASE || '1cd22fa4'
const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const baseCache = new Map()
function baseSource(rel) {
  if (baseCache.has(rel)) return baseCache.get(rel)
  let text = null
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); text = dropOtherP(rel, git(['show', `${BASE_COMMIT}:${rel}`])) } catch { text = null }
  baseCache.set(rel, text)
  return text
}
const haveBase = (() => { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return true } catch { return false } })()

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const PAGE = 'app/builder/page.tsx'
const HEADER = 'components/builder/chat-v2/studio-chat-v2-header.tsx'
const LIB = 'lib/studio-chat-v2-fix-v.ts'
const COMP = 'components/builder/chat-v2/studio-chat-v2-fix-v.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2-fix-v.css'
const GATE = 'lib/studio-stage-open-gate.ts'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'
const C_STRIP = 'scripts/studio-chat-v2-mid-c-strip.mjs'
const P3D_TEST = 'scripts/test-studio-pass3-polish-d.mjs'
const R_TEST = 'scripts/test-studio-chat-v2-fix-r.mjs'

const strip = await import('./studio-chat-v2-fix-v-strip.mjs')
const { stripChatV2FixV, CHAT_V2_FIX_V_MARKER_RE, CHAT_V2_FIX_V_FILES, CHAT_V2_FIX_V_REWRITES, CHAT_V2_FIX_V_PIN_FILES, CHAT_V2_FIX_V_STRIP_FILES, CHAT_V2_FIX_V_NEW_FILES, CHAT_V2_FIX_V_SCOPE_FILES } = strip
const { CHAT_V2_MARKER_RE, stripChatV2 } = await import('./studio-chat-v2-strip.mjs')
const { stripChatV2MidC } = await import('./studio-chat-v2-mid-c-strip.mjs')
const { stripChatV2FixK } = await import('./studio-chat-v2-fix-k-strip.mjs') // CHAT-V2-FIX-K (PK-2012-P slice K, after this change): slice K rewrites header lines as well as adding them, so its own strip puts them back (below)
const { CHAT_V2_MID_A_MARKER_RE } = await import('./studio-chat-v2-mid-a-strip.mjs')
const { CHAT_V2_MID_B_MARKER_RE } = await import('./studio-chat-v2-mid-b-strip.mjs')
const { CHAT_V2_MID_C_MARKER_RE } = await import('./studio-chat-v2-mid-c-strip.mjs')
const { CHAT_V2_MID_D_MARKER_RE } = await import('./studio-chat-v2-mid-d-strip.mjs')

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports; lucide drawn as marked svgs)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map(ext => rel + ext).find(c => fs.existsSync(path.join(repoRoot, c)) && fs.statSync(path.join(repoRoot, c)).isFile()) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const refused = []
function makeLoader(reactImpl) {
  const cache = new Map()
  return function load(rel, env, overrides = {}) {
    const key = rel + '\0' + JSON.stringify(env) + '\0' + Object.entries(overrides).map(([k, v]) => k + ':' + digest(v)).join(',')
    if (cache.has(key)) return cache.get(key).exports
    const module = { exports: {} }
    cache.set(key, module)
    const require = id => {
      if (id === 'react') return reactImpl
      if (id === 'react/jsx-runtime') return jsxRuntime
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) return nodeRequire(id)
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    const refuse = what => () => { refused.push(what); throw new Error(`slice V must not ${what}`) }
    new Function('module', 'exports', 'require', 'process', 'fetch', 'WebSocket', compile(text, rel))(module, module.exports, require, { env }, refuse('fetch'), refuse('open a socket'))
    return module.exports
  }
}
const ssrLoad = makeLoader(React)

// ---------------------------------------------------------------- a small hook runner (refs, effects, external stores), so the test can call the hooks and the components
const H = { ctx: null, effects: null }
const fakeReact = {
  ...React,
  useEffect(fn, deps) {
    const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { deps: null, cleanup: undefined }); inst.cursor++
    if (!slot.deps || !deps || deps.some((v, i) => !Object.is(v, slot.deps[i]))) { slot.deps = deps; H.effects.push(() => { if (typeof slot.cleanup === 'function') slot.cleanup(); slot.cleanup = fn() }) }
  },
  useLayoutEffect(fn, deps) { return fakeReact.useEffect(fn, deps) },
  useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot() },
}
const hookLoad = makeLoader(fakeReact)
/** Runs a hook or a component as React would: `call()` renders it with the current input, then the effects run. */
function runHook(useHook, getInput) {
  const inst = { slots: [], cursor: 0 }
  let result
  const api = {
    settle() {
      H.effects = []
      inst.cursor = 0; H.ctx = inst
      try { result = useHook(getInput()) } finally { H.ctx = null }
      while (H.effects.length) H.effects.shift()()
      return api
    },
    get value() { return result },
    unmount() { for (const slot of inst.slots) if (slot && typeof slot.cleanup === 'function') { slot.cleanup(); slot.cleanup = undefined } },
  }
  return api.settle()
}
/** A window with a frame queue and a document that remembers what was focused. */
function withDom(fn) {
  const frames = [], focused = []
  const saved = { window: globalThis.window, document: globalThis.document }
  globalThis.window = { requestAnimationFrame: cb => { frames.push(cb); return frames.length } }
  globalThis.document = { querySelector: selector => ({ focus: () => focused.push(selector) }) }
  try { return fn({ frames, focused, flush: () => { while (frames.length) frames.shift()() } }) } finally { globalThis.window = saved.window; globalThis.document = saved.document }
}

// ---------------------------------------------------------------- shared inputs
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_STUDIO_STAGE_OPEN_GATE: 'true' }
const OFFS = [{}, SHELL, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }, { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }]
const markup = el => renderToStaticMarkup(el).replace(/<link rel="preload"[^>]*\/>/g, '') // React hoists an image preload link in front of the markup; it is not part of the element
const PHOTO = '/companions/maya/icon-96.webp'
const NARROW_CHAT = { on: true, overlay: true, chatVisible: true, inspectorVisible: false, stageSelected: false }
const NARROW_STAGE = { on: true, overlay: true, chatVisible: false, inspectorVisible: false, stageSelected: true }
const WIDE = { on: true, overlay: false, chatVisible: true, inspectorVisible: false, stageSelected: false }
const noop = () => {}
/** Loads the lib, the components and the gate's store as one set (one module instance each, as the page has). */
function world(o = {}, env = ON) {
  const lib = ssrLoad(LIB, env, o), comp = ssrLoad(COMP, env, o), gate = ssrLoad(GATE, env, o)
  lib.chatV2PaneStore.reset(); gate.studioStageGateStore.publish(null, false)
  return { lib, comp, gate }
}
function hookWorld(o = {}, env = ON, fresh = '') {
  if (fresh) o = { ...o, [`fresh:${fresh}`]: fresh } // a name nobody loads: only makes the module cache key new, so the gate's store (it keeps a click) starts empty
  const lib = hookLoad(LIB, env, o), comp = hookLoad(COMP, env, o), gate = hookLoad(GATE, env, o)
  lib.chatV2PaneStore.reset(); gate.studioStageGateStore.publish(null, false)
  return { lib, comp, gate }
}
const showCanvasHtml = (w, input, gateClosed) => { w.lib.chatV2PaneStore.publish({ ...input, openStage: noop, openChat: noop }); w.gate.studioStageGateStore.publish('s1', gateClosed); return markup(React.createElement(w.comp.StudioChatV2ShowCanvas)) }
const backHtml = (w, input) => { w.lib.chatV2PaneStore.publish({ ...input, openStage: noop, openChat: noop }); return markup(React.createElement(w.comp.StudioChatV2Back)) }

// ================================================================ 1. switch-off identity
// The PK-2012-P slices (R, M, V, K) are built apart and merged one after another: once another slice's lines are in a file, they are not this change's and not the base's, so they are put aside first
// (marked lines in the page and the header; its registry and package.json lines). With nothing merged beside it, this takes out nothing.
const OTHER_P_MARK = /(?<![\w-])CHAT-V2-FIX-(?!V(?![\w-]))[A-Z](?![\w-])/
function dropOtherP(rel, text) {
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-(?!v-)[a-z]-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice (?!V\b)[A-Z]\b.*\n/gm, '')
  if (rel === PACKAGE) return text.replace(/^ {4}"test:studio-chat-v2-fix-(?!v")[a-z]": "node scripts\/test-studio-chat-v2-fix-(?!v\.)[a-z]\.mjs",\n/gm, '')
  if (rel === HEADER || rel === R_TEST) text = stripChatV2FixK(rel, text) // CHAT-V2-FIX-K: slice K's lines out of the header and slice R's test, its rewritten header lines put back (dropping them would lose the base line)
  if (rel !== PAGE && rel !== HEADER) return text // the strips and tests only name the markers in comments
  return text.split('\n').filter(line => !OTHER_P_MARK.test(line)).join('\n')
}
function identitySuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  deepEq(CHAT_V2_FIX_V_FILES, [PAGE, HEADER], 'two existing app files with marked lines')
  deepEq(CHAT_V2_FIX_V_PIN_FILES, [P3D_TEST, R_TEST], "two older proofs widened: PASS3-POLISH-D's page pin (two lines) and slice R's test (an import and one line), each put back by this strip; slice C's check and slice M's test need nothing from this change")
  deepEq(CHAT_V2_FIX_V_STRIP_FILES, [C_STRIP], "one older strip widened: slice C's (the page lines); K's registry rule is slice M's one marked line, relied on and not repeated")
  for (const rel of [...CHAT_V2_FIX_V_FILES, REGISTRY, PACKAGE, P3D_TEST, R_TEST]) {
    const now = dropOtherP(rel, text(rel)), base = baseSource(rel)
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_FIX_V_MARKER_RE, `the base ${rel} has no CHAT-V2-FIX-V marker`)
    eq(stripChatV2FixV(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    // pure insertions (the header's replaced lines put back first): every line not in the base is marked, and the base lines are all there in order
    let unwrapped = now
    for (const [has, was] of CHAT_V2_FIX_V_REWRITES[rel] || []) { ok(now.includes(has), `${rel}: the replaced line is there`); ok(CHAT_V2_FIX_V_MARKER_RE.test(has), 'and marked'); unwrapped = unwrapped.replace(has, () => was) }
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order (a replaced line put back)`)
    for (const line of added) ok(CHAT_V2_FIX_V_MARKER_RE.test(line) || /PK-2012-P slice V\b|test-studio-chat-v2-fix-v\.mjs/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)
    ok(added.length > 0 || (CHAT_V2_FIX_V_REWRITES[rel] || []).length > 0, `${rel} is changed`)
    // the older strips read this change as they read the base (K's and slice C's strips take every PK-2012-P slice's lines out)
    const alike = (name, f) => eq(f(rel, now), f(rel, base), `${name} reads ${rel} as it reads the base`)
    if (rel === PAGE || rel === REGISTRY) alike("K's strip", stripChatV2)
    if (rel === PAGE || rel === REGISTRY || rel === PACKAGE) alike("slice C's strip", stripChatV2MidC)
    if (rel === PAGE) ok(!now.split('\n').some(line => CHAT_V2_FIX_V_MARKER_RE.test(line) && !/(?<![\w-])CHAT-V2-FIX-[A-Z](?![\w-])/.test(line)), 'every marked line is one the older strips know by its shape (CHAT-V2-FIX-<letter>)')
  }
  // K's strip takes the PK-2012-P slices' registry lines out (slice M's one marked line in it; this change carries none and relies on it: K's own proof and every older proof read the registry through it)
  eq(stripChatV2('scripts/studio-later-changes.mjs', "a\n  ...(await import('./studio-chat-v2-fix-q-strip.mjs')).X, // LATER-CHANGE: DECK-1, PK-2012-P slice Q words (NEXT_PUBLIC_STUDIO_CHAT_V2)\nb\n"), 'a\nb\n', "K's strip takes any PK-2012-P slice's registry line out")
  for (const rel of CHAT_V2_FIX_V_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (haveBase) eq(baseSource(rel), null, `${rel} is new`) }
  for (const rel of [...CHAT_V2_FIX_V_FILES, ...CHAT_V2_FIX_V_NEW_FILES, ...CHAT_V2_FIX_V_PIN_FILES, ...CHAT_V2_FIX_V_STRIP_FILES, REGISTRY, PACKAGE]) ok(CHAT_V2_FIX_V_SCOPE_FILES.has(rel), `scope: ${rel}`)
  eq(CHAT_V2_FIX_V_SCOPE_FILES.size, CHAT_V2_FIX_V_FILES.length + CHAT_V2_FIX_V_NEW_FILES.length + CHAT_V2_FIX_V_PIN_FILES.length + CHAT_V2_FIX_V_STRIP_FILES.length + 2, 'the scope is exactly those files')
  eq(stripChatV2FixV('lib/other.ts', 'x // CHAT-V2-FIX-V'), 'x // CHAT-V2-FIX-V', 'another file is left alone')
  nomatch('// CHAT-V2-FIX-VX', CHAT_V2_FIX_V_MARKER_RE, 'the marker is a whole token')
  nomatch('// CHAT-V2-FIX-V-2', CHAT_V2_FIX_V_MARKER_RE, '... with no dash after it')
  for (const m of ['CHAT-V2', 'CHAT-V2-MID-A', 'CHAT-V2-MID-C', 'CHAT-V2-FIX-R', 'CHAT-V2-FIX-M', 'CHAT-V2-FIX-K']) nomatch(`x // ${m}`, CHAT_V2_FIX_V_MARKER_RE, `${m} is not this change's`)
  for (const other of [CHAT_V2_MARKER_RE, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE]) nomatch('x // CHAT-V2-FIX-V', other, "this change's marker is no other change's")
  // registered after slice C: two registry lines and one package script
  const registry = text(REGISTRY)
  const TAIL = ' // LATER-CHANGE: DECK-1, PK-2012-P slice V Studio chat one Show canvas and Back to Maya (NEXT_PUBLIC_STUDIO_CHAT_V2)'
  deepEq(registry.split('\n').filter(line => line.includes("import('./studio-chat-v2-fix-v-strip.mjs')")), [
    "  ...(await import('./studio-chat-v2-fix-v-strip.mjs')).CHAT_V2_FIX_V_SCOPE_FILES," + TAIL,
    "  (await import('./studio-chat-v2-fix-v-strip.mjs')).stripChatV2FixV," + TAIL,
  ], 'the two registry lines')
  const regLines = registry.split('\n')
  const scopeAt = regLines.findIndex(line => line.includes('CHAT_V2_FIX_V_SCOPE_FILES')), stripAt = regLines.findIndex(line => line.includes('stripChatV2FixV'))
  const closing = regLines.map((line, i) => (line.includes('one line per later change, above this comment') ? i : -1)).filter(i => i >= 0)
  ok(scopeAt > regLines.findIndex(line => line.includes('CHAT_V2_MID_C_SCOPE_FILES')), 'the scope line comes after slice C')
  ok(closing.find(i => i > scopeAt) - scopeAt < 20, '... and in the same list (above its closing comment)')
  ok(stripAt > regLines.findIndex(line => line.includes('stripChatV2MidC')), 'the strip line comes after slice C')
  ok(closing.find(i => i > stripAt) - stripAt < 20, '... and in the same list (above its closing comment)')
  const pkg = text(PACKAGE)
  ok(pkg.split('\n').includes('    "test:studio-chat-v2-fix-v": "node scripts/test-studio-chat-v2-fix-v.mjs",'), 'the package script line')
  eq(JSON.parse(pkg).scripts['test:studio-chat-v2-fix-v'], 'node scripts/test-studio-chat-v2-fix-v.mjs', 'it parses')
}

// ================================================================ 2. the words, the decisions, the one companion source and the store
function libSuite(o = {}) {
  const w = world(o), lib = w.lib
  deepEq({ ...lib.CHAT_V2_FIX_V_WORDS, back: lib.CHAT_V2_FIX_V_WORDS.back('Maya'), backGroup: lib.CHAT_V2_FIX_V_WORDS.backGroup('Maya') }, { showCanvas: 'Show canvas', back: 'Back to Maya', backGroup: 'Back to the chat with Maya' }, 'the words')
  eq(lib.CHAT_V2_FIX_V_WORDS.back('Ada'), 'Back to Ada', 'the name is an argument')
  eq(lib.CHAT_V2_FIX_V_WORDS.backGroup('Ada'), 'Back to the chat with Ada', '... in the group label too')
  deepEq(lib.chatV2BackCompanion(), { name: 'Maya', photo: PHOTO }, 'the companion: Maya, for now, from K\'s own words and photo')
  // the stage is the pane on show: only in a narrow window
  const stage = lib.chatV2StageShowing
  const F = (over = {}) => ({ overlay: true, chatVisible: true, inspectorVisible: false, stageSelected: false, ...over })
  eq(stage(F()), false, 'narrow, chat on show: not the stage')
  eq(stage(F({ stageSelected: true })), true, 'narrow, Slides picked: the stage')
  eq(stage(F({ chatVisible: false })), true, 'narrow, no chat and no inspector: the stage')
  eq(stage(F({ chatVisible: false, inspectorVisible: true })), false, 'narrow, the inspector on show: not the stage')
  eq(stage(F({ chatVisible: false, inspectorVisible: true, stageSelected: true })), true, 'narrow, picked after all: the stage')
  for (const over of [{}, { stageSelected: true }, { chatVisible: false }, { chatVisible: false, stageSelected: true }]) eq(stage(F({ overlay: false, ...over })), false, `wide or middle: never the stage on show ${JSON.stringify(over)}`)
  // the header's button
  const btn = lib.chatV2ShowCanvasButton
  const B = (over = {}) => ({ on: true, gateClosed: false, overlay: false, chatVisible: true, ...over })
  eq(btn(B()), false, 'wide, gate open: no button (the stage is beside the chat)')
  eq(btn(B({ gateClosed: true })), true, 'the gate holds the stage back: the button, as before')
  eq(btn(B({ gateClosed: true, overlay: true })), true, '... in a narrow window too')
  eq(btn(B({ overlay: true })), true, 'narrow, chat on show: the button (the strip\'s Slides, now here)')
  eq(btn(B({ overlay: true, chatVisible: false })), false, 'narrow, the chat is not on show: no button')
  eq(btn(B({ on: false, gateClosed: true, overlay: true })), false, 'switch off: never')
  eq(btn(B({ on: 'true', overlay: true })), false, 'only a real true counts')
  // the pill
  eq(lib.chatV2BackPill({ on: true, stageShowing: true }), true, 'the pill: the stage on show')
  eq(lib.chatV2BackPill({ on: true, stageShowing: false }), false, 'no pill with the chat on show')
  eq(lib.chatV2BackPill({ on: false, stageShowing: true }), false, 'no pill with the switch off')
  // the store
  const store = lib.createChatV2PaneStore()
  deepEq(store.getSnapshot(), { on: false, overlay: false, chatVisible: false, stageShowing: false }, 'the store starts as nothing')
  eq(Object.isFrozen(store.getSnapshot()), true, '... frozen')
  const seen = []
  const off = store.subscribe(() => seen.push(store.getSnapshot()))
  const log = []
  store.publish({ ...NARROW_CHAT, openStage: () => log.push('stage'), openChat: () => log.push('chat') })
  deepEq(store.getSnapshot(), { on: true, overlay: true, chatVisible: true, stageShowing: false }, 'published: the chat on show')
  eq(seen.length, 1, 'one change, one notice')
  store.publish({ ...NARROW_CHAT, openStage: () => log.push('stage2'), openChat: () => log.push('chat2') })
  eq(seen.length, 1, 'the same panes again: nobody is told')
  store.showStage(); store.showChat()
  deepEq(log, ['stage2', 'chat2'], 'the latest handlers are the ones that run (and are kept without telling anyone)')
  store.publish({ ...NARROW_STAGE, openStage: noop, openChat: noop })
  deepEq(store.getSnapshot(), { on: true, overlay: true, chatVisible: false, stageShowing: true }, 'the stage on show')
  eq(seen.length, 2, 'a change of panes is told')
  store.publish({ ...WIDE, openStage: noop, openChat: noop })
  deepEq(store.getSnapshot(), { on: true, overlay: false, chatVisible: true, stageShowing: false }, 'wide: no stage on show')
  store.publish({ ...WIDE, on: false, overlay: true, stageSelected: true, openStage: noop, openChat: noop })
  eq(store.getSnapshot().stageShowing, false, 'switch off: never on show, whatever the panes say')
  store.publish({ ...NARROW_STAGE, openStage: undefined, openChat: null })
  store.showStage(); store.showChat()
  ok(true, 'a missing handler is a no-op')
  store.reset()
  deepEq(store.getSnapshot(), { on: false, overlay: false, chatVisible: false, stageShowing: false }, 'reset: nothing')
  const before = seen.length
  store.reset()
  eq(seen.length, before, 'reset twice: told once')
  off(); store.publish({ ...NARROW_STAGE, openStage: noop, openChat: noop })
  eq(seen.length, before, 'unsubscribed: not told')
  // the click
  const order = []
  const fake = { showStage: () => order.push('page') }
  lib.chatV2ShowCanvasClick(() => order.push('gate'), fake)
  deepEq(order, ['gate', 'page'], 'the click: the gate\'s ask first, then the page\'s own open')
  order.length = 0
  lib.chatV2ShowCanvasClick(null, fake)
  deepEq(order, ['page'], 'no gate: the page only')
  lib.chatV2ShowCanvasClick(undefined, fake)
  deepEq(order, ['page', 'page'], 'an undefined gate: the page only')
  // nothing here names the companion, sends or stores
  const src = o[LIB] ?? read(LIB)
  const code = src.split('\n').filter(line => !line.trim().startsWith('//') && !line.trim().startsWith('*') && !line.trim().startsWith('/**')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s\/\/.*$/gm, '')
  nomatch(code, /Maya/, 'the lib never types the companion\'s name: it comes from K\'s words')
  nomatch(code, /\bfetch\(|WebSocket|localStorage|sessionStorage|sendMessage|\.send\(/, 'nothing sent or stored')
  match(code, /return useSyncExternalStore\(chatV2PaneStore\.subscribe, chatV2PaneStore\.getSnapshot, chatV2PaneStore\.getSnapshot\)/, 'the snapshot is read from the store (the server render sees the same one)')
}

// ================================================================ 3. the markup
function markupSuite(o = {}) {
  const w = world(o)
  // the header's button
  const BTN = '<button type="button" data-studio-chat-v2-text-button="true" data-studio-chat-v2-show-canvas="true">Show canvas</button>'
  eq(showCanvasHtml(w, NARROW_CHAT, true), BTN, 'narrow, gate closed: the one button')
  eq(showCanvasHtml(w, WIDE, true), BTN, 'wide, gate closed: the one button (as the gate\'s own was)')
  eq(showCanvasHtml(w, NARROW_CHAT, false), BTN, 'narrow, gate open, chat on show: the one button')
  eq(showCanvasHtml(w, WIDE, false), '', 'wide, gate open: nothing (the stage is beside the chat)')
  eq(showCanvasHtml(w, NARROW_STAGE, false), '', 'narrow, the stage on show: nothing')
  eq(showCanvasHtml(w, { ...NARROW_CHAT, on: false }, true), '', 'switch off in the store: nothing')
  w.lib.chatV2PaneStore.reset(); w.gate.studioStageGateStore.publish('s1', true)
  eq(markup(React.createElement(w.comp.StudioChatV2ShowCanvas)), '', 'nothing published by the page: nothing, even with the gate closed')
  // the gate flag off: the gate never holds the stage back, so only the narrow window draws it
  const noGate = world(o, { ...ON, NEXT_PUBLIC_STUDIO_STAGE_OPEN_GATE: 'false' })
  eq(showCanvasHtml(noGate, WIDE, true), '', 'the gate flag off, wide: nothing')
  eq(showCanvasHtml(noGate, NARROW_CHAT, true), BTN, 'the gate flag off, narrow: still the one button')
  // the canvas's pill
  const PILL = `<div data-studio-workspace-switch="true" data-studio-chat-v2-pane="back" role="group" aria-label="Back to the chat with Maya"><button type="button" data-studio-chat-v2-back-pill="true"><img src="${PHOTO}" alt="" width="20" height="20" draggable="false"/><span>Back to Maya</span></button></div>`
  eq(backHtml(w, NARROW_STAGE), PILL, 'narrow, the stage on show: the one pill')
  const HIDDEN = '<span data-studio-chat-v2-pane="none" hidden=""></span>'
  eq(backHtml(w, NARROW_CHAT), HIDDEN, 'narrow, the chat on show: the hidden marker')
  eq(backHtml(w, WIDE), HIDDEN, 'wide: the hidden marker (no pill, no strip)')
  eq(backHtml(w, { ...NARROW_STAGE, on: false }), HIDDEN, 'switch off in the store: the hidden marker')
  nomatch(HIDDEN, /<button|Back to/, 'the marker has no button and no words')
  match(PILL, /^<div data-studio-workspace-switch="true"/, 'the pill sits in the strip\'s own marker (the phone rules that hid the strip hide it)')
  // one pane at a time: never the button and the pill together
  for (const input of [NARROW_CHAT, NARROW_STAGE, WIDE, { ...NARROW_STAGE, chatVisible: false, inspectorVisible: true, stageSelected: false }, { ...WIDE, inspectorVisible: true }])
    for (const closed of [true, false]) {
      if (closed && input === NARROW_STAGE) continue // the gate opens and latches in the same click that picks the stage: never drawn together
      const both = showCanvasHtml(w, input, closed).includes('<button') && backHtml(w, input).includes('<button')
      eq(both, false, `never both: ${JSON.stringify(input)} gate closed ${closed}`)
    }
  // the companion's name is from the one source (swap it: the pill, its label and nothing else follow)
  const swapped = { [LIB]: (o[LIB] ?? read(LIB)).replace("return { name: CHAT_V2_WORDS.companion, photo: CHAT_V2_MAYA_PHOTO }", "return { name: 'Ada', photo: '/c/ada.webp' }") }
  const w2 = world({ ...o, ...swapped })
  ok(swapped[LIB].includes("name: 'Ada'"), 'the swap took (K swaps this one function)')
  const swappedPill = backHtml(w2, NARROW_STAGE)
  match(swappedPill, /aria-label="Back to the chat with Ada"/, 'swapped: the group label')
  match(swappedPill, /<span>Back to Ada<\/span>/, 'swapped: the pill')
  match(swappedPill, /src="\/c\/ada\.webp"/, 'swapped: the photo')
  nomatch(swappedPill, /Maya/, 'swapped: no Maya left')
  eq(showCanvasHtml(w2, NARROW_CHAT, true), BTN, 'swapped: the header button has no name in it')
  // the component's own code
  const src = o[COMP] ?? read(COMP)
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s\/\/.*$/gm, '')
  nomatch(code, /Maya/, 'the component never types the companion\'s name')
  nomatch(code, /\bfetch\(|WebSocket|localStorage|sessionStorage|sendMessage|\.send\(/, 'nothing sent or stored')
  match(code, /import "\.\/studio-chat-v2-fix-v\.css"/, 'its own stylesheet')
  match(src, /^"use client"/, 'a client component')
  nomatch(code, /useEffect|useState|useRef/, 'no state of its own: the store is the one source')
}

// ================================================================ 4. clicks and focus
function clickSuite(o = {}) {
  const w = hookWorld(o)
  const log = []
  const publish = (input, gateClosed = false) => { w.lib.chatV2PaneStore.publish({ ...input, openStage: () => log.push('page: open the stage'), openChat: () => log.push('page: open the chat') }); w.gate.studioStageGateStore.publish('s1', gateClosed) }
  // the header's button, gate closed: the gate's own ask first (it latches), then the page
  publish(NARROW_CHAT, true)
  let button = runHook(() => w.comp.StudioChatV2ShowCanvas(), () => null).value
  eq(button.type, 'button', 'a button')
  eq(button.props['data-studio-chat-v2-show-canvas'], 'true', 'its own name')
  withDom(dom => {
    button.props.onClick()
    deepEq(log, ['page: open the stage'], 'narrow, gate closed: the page opens the stage')
    eq(w.gate.studioStageGateStore.getSnapshot().ask !== null, true, '... and the gate was asked first (its latch)')
    deepEq(dom.frames.length, 1, 'focus is handed on in a frame')
    dom.frames.shift()()
    deepEq(dom.focused, [], '... not in the first (the page has not drawn the pill yet)')
    dom.flush()
    deepEq(dom.focused, ['[data-studio-chat-v2-back-pill]'], '... to the pill, in the second')
  })
  log.length = 0
  // the gate open: no ask, the page only (a new gate store: the first one keeps its click for the session)
  const w2 = hookWorld(o, ON, 'open')
  const publish2 = input => { w2.lib.chatV2PaneStore.publish({ ...input, openStage: () => log.push('page: open the stage'), openChat: () => log.push('page: open the chat') }); w2.gate.studioStageGateStore.publish('s1', false) }
  publish2(NARROW_CHAT)
  button = runHook(() => w2.comp.StudioChatV2ShowCanvas(), () => null).value
  withDom(dom => {
    button.props.onClick()
    deepEq(log, ['page: open the stage'], 'narrow, gate open: the page opens the stage')
    eq(w2.gate.studioStageGateStore.getSnapshot().ask, null, '... no ask of the gate (it is not holding anything)')
    dom.flush()
    deepEq(dom.focused, ['[data-studio-chat-v2-back-pill]'], '... and focus goes to the pill')
  })
  log.length = 0
  // the pill
  publish(NARROW_STAGE, false)
  const pill = runHook(() => w.comp.StudioChatV2Back(), () => null).value
  eq(pill.props['data-studio-chat-v2-pane'], 'back', 'the pill\'s band')
  const pillButton = [].concat(pill.props.children).find(child => child && child.type === 'button')
  ok(pillButton, 'the pill\'s button')
  withDom(dom => {
    pillButton.props.onClick()
    deepEq(log, ['page: open the chat'], 'the pill: the page opens the chat (the strip\'s old Director handler)')
    dom.flush()
    deepEq(dom.focused, ['[data-studio-chat-v2-show-canvas]'], '... and focus goes to Show canvas')
  })
  // a missing twin (a wide window): nothing is focused, nothing breaks
  withDom(dom => { dom.frames.length = 0; globalThis.document.querySelector = () => null; pillButton.props.onClick(); dom.flush(); deepEq(dom.focused, [], 'no twin to focus: nothing') })
  // no window (server): no frame
  const saved = { window: globalThis.window }
  globalThis.window = undefined
  try { pillButton.props.onClick(); ok(true, 'no window: no frame, no error') } finally { globalThis.window = saved.window }
  // the click calls only the page's own handlers
  const src = o[COMP] ?? read(COMP)
  eq((src.match(/handFocusTo\("/g) || []).length, 2, 'two hand-offs, one each way')
  match(src, /showChat\(\); handFocusTo\("\[data-studio-chat-v2-show-canvas\]"\)/, 'the pill hands focus to Show canvas')
  match(src, /chatV2ShowCanvasClick\(askGate, chatV2PaneStore\); handFocusTo\("\[data-studio-chat-v2-back-pill\]"\)/, 'Show canvas hands focus to the pill')
}

// ================================================================ 5. the hook the page calls
function hookSuite(o = {}) {
  const w = hookWorld(o), lib = w.lib
  const log = []
  const input = (over = {}) => ({ ...NARROW_CHAT, openStage: () => log.push('stage'), openChat: () => log.push('chat'), ...over })
  // switch off: nothing is published, nothing changes
  let cur = input({ on: false, overlay: true, stageSelected: true })
  const off = runHook(lib.useChatV2PanePublish, () => cur)
  deepEq(lib.chatV2PaneStore.getSnapshot(), { on: false, overlay: false, chatVisible: false, stageShowing: false }, 'switch off: the store is still nothing')
  lib.chatV2PaneStore.showStage(); lib.chatV2PaneStore.showChat()
  deepEq(log, [], '... and no handler is kept')
  cur = input({ on: false, overlay: true, chatVisible: false, stageSelected: true }); off.settle()
  deepEq(lib.chatV2PaneStore.getSnapshot().on, false, 'switch off, panes change: still nothing')
  // switch on: published after the render, the latest handlers kept
  lib.chatV2PaneStore.reset()
  cur = input()
  const on = runHook(lib.useChatV2PanePublish, () => cur)
  deepEq(lib.chatV2PaneStore.getSnapshot(), { on: true, overlay: true, chatVisible: true, stageShowing: false }, 'switch on: published')
  lib.chatV2PaneStore.showStage(); lib.chatV2PaneStore.showChat()
  deepEq(log, ['stage', 'chat'], 'the handlers are the page\'s')
  log.length = 0
  cur = input({ chatVisible: false, stageSelected: true, openStage: () => log.push('stage2') }); on.settle()
  deepEq(lib.chatV2PaneStore.getSnapshot(), { on: true, overlay: true, chatVisible: false, stageShowing: true }, 'the page changes panes: published again')
  lib.chatV2PaneStore.showStage()
  deepEq(log, ['stage2'], 'the newest handler runs')
  cur = input({ overlay: false, chatVisible: true }); on.settle()
  deepEq(lib.chatV2PaneStore.getSnapshot(), { on: true, overlay: false, chatVisible: true, stageShowing: false }, 'the window widens: no stage on show')
  // the page goes: back to nothing
  on.unmount()
  deepEq(lib.chatV2PaneStore.getSnapshot(), { on: false, overlay: false, chatVisible: false, stageShowing: false }, 'the page goes: nothing')
  // the hook source: layout effects (before paint), a reset on unmount, no state
  const src = o[LIB] ?? read(LIB)
  const hook = src.slice(src.indexOf('export function useChatV2PanePublish'))
  match(hook, /useLayoutEffect\(\(\) => \{ if \(input\.on\) chatV2PaneStore\.publish\(input\) \}\)/, 'published after the render, before paint, only with the switch on')
  match(hook, /useLayoutEffect\(\(\) => \(\) => \{ chatV2PaneStore\.reset\(\) \}, \[\]\)/, 'cleared when the page goes')
  nomatch(hook, /useState|useEffect\(/, 'no state')
}

// ================================================================ 6. the Builder page
function pageSuite(o = {}) {
  const page = PAGE in o ? o[PAGE] : read(PAGE)
  const lines = page.split('\n')
  const mine = lines.filter(line => CHAT_V2_FIX_V_MARKER_RE.test(line))
  eq(mine.length, 5, 'five marked lines')
  const at = anchor => { const i = lines.findIndex(line => line === anchor); ok(i >= 0, `anchor: ${anchor.trim().slice(0, 80)}`); return i }
  // the hook: right after the page's canvas-covered fact; its inputs are the page's own
  const covered = lines.findIndex(line => line.startsWith('  const studioCanvasCovered = '))
  ok(covered > 0, 'the canvas-covered line')
  eq(lines[covered + 1], "  useChatV2PanePublish({ on: studioChatV2On(), overlay: studioOverlayWorkspace, chatVisible: workspaceLayout.chatVisible, inspectorVisible: workspaceLayout.inspectorVisible, stageSelected: studioStageSelected, openStage: revealStudioStage, openChat: () => { selectWorkspacePane('chat'); if (!showChat) setShowChat(true) } }) // CHAT-V2-FIX-V (PK-2012-P slice V, F1): after the render, the panes the Maya header's \"Show canvas\" and the canvas's \"Back to Maya\" read; the two handlers are the page's own (revealStudioStage, and the old strip's Director handler); nothing with the switch off", 'the hook, once, right after the canvas-covered fact')
  eq((page.match(/useChatV2PanePublish\(/g) || []).length, 1, 'one hook call')
  // every value it reads is declared above it
  for (const decl of ['  const [studioStageSelected, setStudioStageSelected] = useState(false)', '  const studioOverlayWorkspace = studioShell && workspaceWidth <= 880', '  const workspaceLayout = allocateStudioWorkspace({', '  const revealStudioStage = useCallback(() => {', '  const selectWorkspacePane = useCallback(', '  const [showChat, setShowChat] = useState(true)']) {
    const i = lines.findIndex(line => line.startsWith(decl))
    ok(i >= 0 && i < covered, `declared before the hook: ${decl.trim().slice(0, 60)}`)
  }
  // the hook's two handlers are what the old strip's two buttons called
  const oldDirector = "onDirector={() => { selectWorkspacePane('chat'); if (!showChat) setShowChat(true) }}"
  ok(page.includes(oldDirector), 'the old strip\'s Director handler is still there')
  ok(lines[covered + 1].includes(oldDirector.slice('onDirector={() => '.length, -1)), '... and the hook\'s openChat is the same call')
  match(page, /const revealStudioStage = useCallback\(\(\) => \{\n {4}if \(studioShell && workspaceWidth <= 880\) \{ retireStudioVoiceOwner\(\); setStudioStageSelected\(true\) \}/, 'the page\'s open-the-stage is what the old Slides button did, in a narrow window only')
  // the wrapper: the one pill with the switch on, the base's two strips with it off
  const start = at("          {studioChatV2On() ? <StudioChatV2Back /> : <>{/* CHAT-V2-FIX-V (PK-2012-P slice V, F1): with the switch on, neither pane strip below is drawn (Slides | Director | Edit, Stage | Chat | Inspector); the canvas gets the one \"Back to Maya\" pill instead, and the Maya header the one \"Show canvas\" */}")
  const end = at('          </>}{/* CHAT-V2-FIX-V (PK-2012-P slice V): the end of the two pane strips above */}')
  eq(lines[start + 1], '          {studioPopupsV2 && !workspaceLayout.dualPane && (', 'the popups strip follows the wrapper')
  eq(lines[end + 1], '          {studioShell && showStudioInspectorTabs && (', '... the inspector tabs follow it')
  eq(lines[start - 1].trim().startsWith('{STUDIO_PASS3_POLISH_D_ENABLED'), true, 'the wrapper is where the strips were')
  const between = lines.slice(start + 1, end).join('\n')
  eq((between.match(/data-studio-workspace-switch="true"|<StudioWorkspaceSwitchV2/g) || []).length, 2, 'the two old strips are inside it')
  nomatch(between, CHAT_V2_FIX_V_MARKER_RE, 'nothing marked inside')
  eq(lines.slice(start + 1, end).filter(line => /^ {10}\{(studioPopupsV2|studioShell)/.test(line)).length, 2, 'two top-level strips')
  const base = baseSource(PAGE)
  if (base !== null) {
    const baseLines = base.split('\n')
    const from = baseLines.findIndex(line => line === '          {studioPopupsV2 && !workspaceLayout.dualPane && (')
    const to = baseLines.findIndex(line => line === '          {studioShell && showStudioInspectorTabs && (')
    eq(between, baseLines.slice(from, to).join('\n'), 'the two strips are the base\'s, byte for byte (not edited, only wrapped)')
    eq(baseLines[from - 1], lines[start - 1], 'the line above is the base\'s')
    const cut = (text, a, b) => { const i = text.indexOf(a); return text.slice(i, text.indexOf(b, i)) }
    for (const [a, b] of [['  const revealStudioStage = useCallback(() => {', '  const [preferredInspector, setPreferredInspector]'], ['  const selectWorkspacePane = useCallback(', '  const revealStudioStage = useCallback(() => {']])
      eq(cut(page, a, b), cut(base, a, b), `untouched: ${a.trim().slice(0, 60)}`)
  }
  // the imports, with K's own, before slice C's
  const kImport = at("import { studioChatV2On } from '@/lib/studio-chat-v2' // CHAT-V2")
  const myImport = at("import { StudioChatV2Back } from '@/components/builder/chat-v2/studio-chat-v2-fix-v' // CHAT-V2-FIX-V (PK-2012-P slice V, NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the canvas's one \"Back to Maya\" pill, in place of the Slides | Director strip")
  eq(lines[myImport + 1], "import { useChatV2PanePublish } from '@/lib/studio-chat-v2-fix-v' // CHAT-V2-FIX-V (PK-2012-P slice V)", 'two imports, one after the other')
  ok(myImport > kImport, '... after K\'s own')
  ok(lines.slice(myImport + 2).every(line => !line.startsWith('const ') && !line.startsWith('export ')), '... in the block of imports at the end of the page (before slice C\'s two)')
  // every line behind the switch; nothing sends, stores or calls a model
  for (const line of mine.filter(l => !l.startsWith('import '))) ok(/studioChatV2On\(\)/.test(line) || /the end of the two pane strips/.test(line), `behind the switch: ${line.trim().slice(0, 80)}`)
  for (const line of mine) nomatch(line, /sendMessage|sendControlMessage|\.send\(|fetch\(|WebSocket|persistence\.|localStorage|sessionStorage|setInputMessage/, `nothing sent or stored: ${line.trim().slice(0, 80)}`)
  // the header: one line replaced, one import replaced; the old button is no longer in K's header
  const header = HEADER in o ? o[HEADER] : read(HEADER)
  const hl = header.split('\n')
  eq(hl.filter(line => CHAT_V2_FIX_V_MARKER_RE.test(line)).length, 2, 'the header: two marked lines')
  nomatch(header, /STUDIO_STAGE_OPEN_GATE_ENABLED|StudioStageShowCanvas/, 'the header: the gate\'s own button is not drawn there any more')
  const reconnectAt = hl.findIndex(line => line.includes('data-studio-chat-reconnect="true"'))
  ok(reconnectAt > 0, 'the header: the reconnect button')
  match(hl[reconnectAt + 1], /^ {8}<StudioChatV2ShowCanvas \/>\{\/\* CHAT-V2-FIX-V /, 'the header: the one button, right after Reconnect (left of Call)')
  eq(hl[reconnectAt + 2].trim(), '{actions}', 'the header: the page\'s own actions follow')
  match(hl[reconnectAt + 3], /^ {8}\{voiceCall \? <>/, 'the header: Call follows (the button is left of it)')
  nomatch(hl[reconnectAt + 1], /\/> \{\/\*/, 'no stray space before the comment (it would be a text node in the header)')
}

// ================================================================ 7. the CSS
function parseCss(src, media = null, out = []) {
  let i = 0
  while (i < src.length) {
    const open = src.indexOf('{', i); if (open < 0) break
    const sel = src.slice(i, open).trim()
    let depth = 1, j = open + 1
    while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++ }
    const body = src.slice(open + 1, j - 1)
    if (sel.startsWith('@media')) parseCss(body, sel, out)
    else out.push({ sel, body, media })
    i = j
  }
  return out
}
const splitSelectors = sel => { const out = []; let depth = 0, cur = ''; for (const ch of sel) { if (ch === '(' || ch === '[') depth++; if (ch === ')' || ch === ']') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch } if (cur.trim()) out.push(cur.trim()); return out }
const decl = (rule, prop) => { const m = new RegExp(`(?:^|[;{\\s])${prop.replace(/-/g, '\\-')}\\s*:\\s*([^;]+)`).exec(rule?.body ?? ''); return m ? m[1].trim() : null }
const lum = hex => { const v = hex.replace('#', ''); const c = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
function cssSuite(text, kCss = read('components/builder/chat-v2/studio-chat-v2.css')) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseCss(css)
  const rule = (sel, media = null) => rules.find(r => r.sel === sel && r.media === media)
  ok(rules.length >= 12, 'the stylesheet parsed')
  // every selector hangs off the marker only the page's switch-on line draws
  const HDR = '[data-studio-chat-v2-header]:has([data-studio-chat-v2-show-canvas])'
  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(s.includes('[data-studio-chat-v2-pane') || s.startsWith(HDR), `scoped to the switch's marker or to the header that draws this change's button: ${s.slice(0, 100)}`)
  nomatch(css, /\b(gray|grey|black)\b|#000\b|#000000|purple|violet|slate-/i, 'no grey or black, no old purple')
  // K's tokens, light and dark, as K declares them
  const light = rule('[data-studio-chat-v2-pane="back"]'), dark = rule('.dark [data-studio-chat-v2-pane="back"]')
  const L = prop => decl(light, prop), D = prop => decl(dark, prop)
  const kToken = (prop, dark) => { const blocks = kCss.split(/\n(?=\.dark |\[data-studio)/); const b = blocks.find(x => dark ? x.startsWith('.dark') : !x.startsWith('.dark') && x.includes('--cv2-ink')); return new RegExp(`${prop}:\\s*(#[0-9a-f]{6})`).exec(b || '')?.[1] ?? null }
  for (const v of ['--cv2-teal', '--cv2-teal2', '--cv2-sage', '--cv2-line', '--cv2-panel', '--cv2-ring']) {
    eq(L(v), kToken(v, false), `light ${v} is K's`)
    eq(D(v), kToken(v, true), `dark ${v} is K's`)
  }
  for (const [name, get] of [['light', L], ['dark', D]]) {
    ok(contrast(get('--cv2-teal'), get('--cv2-panel')) >= 4.5, `${name}: the pill's words on the pill ${contrast(get('--cv2-teal'), get('--cv2-panel')).toFixed(2)}:1 are at least 4.5:1`)
    ok(contrast(get('--cv2-teal'), get('--cv2-sage')) >= 4.5, `${name}: the words on the hover ${contrast(get('--cv2-teal'), get('--cv2-sage')).toFixed(2)}:1 are at least 4.5:1`)
    ok(contrast(get('--cv2-teal2'), get('--cv2-panel')) >= 3, `${name}: the focus ring ${contrast(get('--cv2-teal2'), get('--cv2-panel')).toFixed(2)}:1 is at least 3:1`)
    ok(contrast(get('--cv2-line'), get('--cv2-panel')) >= 1.05, `${name}: the border is not the fill`)
  }
  // colours only from the tokens
  for (const r of rules.filter(r => r !== light && r !== dark)) nomatch(r.body, /#[0-9a-f]{3,8}\b|rgb\(/i, `no colour outside the tokens: ${r.sel.slice(0, 90)}`)
  // the pill: 32 px, 44 px to touch, the strip's own band at 44 px
  const P = '[data-studio-v4-shell="true"] [data-studio-chat-v2-pane="back"] > [data-studio-chat-v2-back-pill]'
  const pill = rule(P)
  eq(decl(pill, 'height'), '32px', 'the pill is 32 px')
  eq(decl(pill, 'border-radius'), '999px', 'a pill')
  eq(decl(pill, 'background'), 'var(--cv2-panel)', 'on the panel colour')
  eq(decl(pill, 'color'), 'var(--cv2-teal)', 'in teal words')
  eq(decl(pill, 'border'), '1px solid var(--cv2-line)', 'with K\'s line')
  eq(decl(pill, 'white-space'), 'nowrap', 'one line')
  eq(decl(pill, 'cursor'), 'pointer', 'a pointer')
  eq(decl(rule(`${P}::after`), 'left'), '-6px', 'touch area: 6 px each side ...')
  eq(decl(rule(`${P}::after`), 'top'), '-6px', '... 44 px tall')
  eq(decl(rule(`${P}::after`), 'content'), '""', '... an empty box')
  eq(decl(rule('[data-studio-v4-shell="true"] [data-studio-workspace-switch][data-studio-chat-v2-pane="back"]'), 'height'), '44px', 'the band is 44 px')
  eq(decl(rule(`${P}:hover`), 'background'), 'var(--cv2-sage)', 'hover: the sage fill')
  eq(decl(rule(`${P}:focus-visible`), 'outline'), '2px solid var(--cv2-teal2)', 'a focus ring')
  eq(decl(rule(`${P}:focus-visible`), 'outline-offset'), '2px', '... off the edge')
  const img = rule(`${P} > img`)
  eq(decl(img, 'width'), '20px', 'the photo 20 px'); eq(decl(img, 'height'), '20px', '... square'); eq(decl(img, 'border-radius'), '999px', '... round')
  ok(rules.some(r => r.media === '@media (forced-colors: active)' && decl(r, 'color') === 'ButtonText'), 'forced colours: the system colours')
  for (const r of rules) { const v = decl(r, 'font-size'); if (v) ok(parseFloat(v) >= 12, `text 12 px or more: ${r.sel.slice(-60)} ${v}`) }
  eq(decl(pill, 'font-size'), '13px', 'the pill\'s words 13 px')
  // the band: away from the chat view, 44 px above the stage in a narrow window, the phone rules keep their own 0
  const SINGLE = '[data-studio-v4-shell="true"] [data-studio-v4-shell-workspace][data-studio-workspace-mode="single"]'
  eq(decl(rule(`${SINGLE}:has(> [data-studio-chat-v2-pane])`), '--studio-pane-toolbar-height'), '0px', 'the strip\'s 36 px band is taken away while the switch is on')
  const NOT_PHONE = 'html:not([data-studio-phone-fullscreen="fallback"]):not([data-studio-phone-landscape="stage"]) '
  eq(decl(rule(`${NOT_PHONE}${SINGLE}:has(> [data-studio-chat-v2-pane="back"])`), '--studio-pane-toolbar-height'), '44px', '44 px only above the stage, and not in the phone full screen or the sideways stage (they hide the band)')
  eq(decl(rule('[data-studio-v4-shell="true"] [data-studio-workspace-mode="single"]:has(> [data-studio-chat-v2-pane]) [data-studio-inspector-switch]'), 'top'), 'var(--studio-pane-toolbar-height, 0px)', 'the inspector tabs follow the band')
  eq(decl(rule('[data-studio-v4-shell="true"] [data-studio-v4-shell-workspace]:has(> [data-studio-chat-v2-pane="back"]) [data-studio-drawer-handle="director"]'), 'display'), 'none', 'the Director edge tab is not drawn beside the pill')
  // the header: the one Show canvas must not squeeze the title; the buttons drop to a second line when the title would get less than 7.5rem
  const head = rule(HDR), heading = rule(`${HDR} > [data-studio-chat-v2-heading]`), actions = rule(`${HDR} > [data-studio-chat-v2-actions]`)
  eq(decl(head, 'flex-wrap'), 'wrap', 'the header may wrap its buttons onto a second line')
  eq(decl(head, 'row-gap'), '2px', '... 2 px under the title')
  eq(decl(heading, 'flex'), '1 1 7.5rem', 'the heading wants 7.5rem and takes the rest of its line')
  eq(decl(heading, 'min-width'), '7.5rem', '7.5rem (120 px, about fifteen letters of a title) is the least the title gets')
  eq(decl(actions, 'margin-left'), 'auto', 'the buttons stay at the right end, on whichever line')
  ok(rules.filter(r => r.sel.startsWith(HDR)).length === 3, 'three header rules, no more')
  for (const r of rules.filter(r => r.sel.startsWith(HDR))) eq(r.media, null, `the header rules need no window width: ${r.sel.slice(-50)}`)
  // what they lean on in K's stylesheet: a flex header, a heading that may shrink to nothing, buttons that never shrink
  const kRule = sel => { const at = kCss.indexOf(sel + ' {'); return at < 0 ? '' : kCss.slice(at, kCss.indexOf('}', at)) }
  match(kRule('[data-studio-chat-v2-header]'), /display: flex;/, 'K: the header is a flex row')
  match(kRule('[data-studio-chat-v2-heading]'), /min-width: 0; flex: 1 1 auto;/, 'K: the heading may shrink (this change gives it a floor)')
  match(kRule('[data-studio-chat-v2-actions]'), /flex: none;/, 'K: the buttons never shrink (so a squeezed title is what the floor prevents)')
  // at a phone's width the buttons need more than the line holds beside a 7.5rem title, so they wrap: K's own sizes, added up
  const px = (rule, prop) => parseFloat(/(\d+(?:\.\d+)?)px/.exec(decl(rule, prop) ?? '')?.[1] ?? 'NaN')
  const kIcon = px({ body: kRule('[data-studio-chat-v2-icon-button]') }, 'width'), kPhone = /\[data-studio-chat-v2-header\] \{ gap: (\d+)px; padding: (\d+)px (\d+)px (\d+)px (\d+)px; \}/.exec(kCss)
  ok(kIcon === 32 && kPhone, `K: 32 px icon buttons and a phone header gap and padding, as measured below (${kIcon}, ${kPhone?.[0]})`)
  const [gap, padRight, padLeft] = [Number(kPhone?.[1]), Number(kPhone?.[4]), Number(kPhone?.[5])]
  const inset = 2 * 11, avatar = 38, showCanvas = 99, floorPx = 7.5 * 16   // the chat's inset in the phone shell (11 px a side) and the button as measured, with its 4 px margin
  const fixed = inset + padLeft + padRight + avatar + 2 * gap + 4 * kIcon + showCanvas
  for (const width of [390, 360]) ok(width - fixed < floorPx, `at ${width} px one line would leave the title ${width - fixed} px, under 7.5rem, so the buttons wrap (one line holds them from ${Math.ceil(fixed + floorPx)} px)`)
  nomatch(css, /:hover\s*\{[^}]*(display|visibility|opacity)\s*:/, 'nothing shown only on hover')
  nomatch(css, /!important/, 'no !important')
}

// ================================================================ 8. names
function namesSuite(o = {}) {
  const OWN = ['data-studio-chat-v2-back-pill', 'data-studio-chat-v2-pane', 'data-studio-chat-v2-show-canvas']
  const tokens = text => [...new Set(text.match(/data-studio-chat-v2-[a-z0-9-]+/g) || [])].sort()
  const get = rel => (rel in o ? o[rel] : read(rel))
  deepEq(tokens(get(COMP)), [...OWN, 'data-studio-chat-v2-text-button'].sort(), 'the component\'s names: this change\'s three, and the header\'s own text-button look')
  deepEq(tokens(get(CSS)), ['data-studio-chat-v2-actions', 'data-studio-chat-v2-back-pill', 'data-studio-chat-v2-header', 'data-studio-chat-v2-heading', 'data-studio-chat-v2-pane', 'data-studio-chat-v2-show-canvas'], 'the stylesheet\'s names: the pill and its band, this change\'s header button, and K\'s header parts it lays out (the button\'s look is K\'s own text-button rule)')
  deepEq(tokens(get(LIB)), [], 'the lib has no attribute names')
  const dir = 'components/builder/chat-v2'
  for (const f of fs.readdirSync(path.join(repoRoot, dir)).filter(f => !f.startsWith('studio-chat-v2-fix-v.'))) {
    const rel = `${dir}/${f}`, text = get(rel)
    deepEq(OWN.filter(n => new RegExp(n + '(?![a-z0-9-])').test(text)), [], `${rel} uses none of this change's names`)
  }
  nomatch(get(PAGE), /data-studio-chat-v2-(?:pane|back-pill|show-canvas)(?![a-z0-9-])/, 'the page names none of them itself (the component does)')
  // the one name it takes from K on purpose (the header's text button look) and the one it takes from the strip on purpose
  match(get(COMP), /data-studio-chat-v2-text-button="true"/, 'the button wears the header\'s own text-button look')
  match(get(COMP), /data-studio-workspace-switch="true"/, 'the pill wears the strip\'s own marker (phone rules, build-follow, shortcuts)')
  // not another slice's names
  for (const rel of [COMP, CSS, LIB]) nomatch(get(rel), /data-cv2m-|data-cv2-|data-chat-v2-mid-/, `${rel}: none of slices B, C or D's names`)
}

// ================================================================ secrets in the added lines
function secretSuite() {
  const added = []
  for (const rel of CHAT_V2_FIX_V_NEW_FILES) added.push(...read(rel).split('\n'))
  for (const rel of CHAT_V2_FIX_V_FILES) added.push(...read(rel).split('\n').filter(line => CHAT_V2_FIX_V_MARKER_RE.test(line)))
  ok(added.length > 200, 'the added lines were read')
  const shapes = [/\bsk-[A-Za-z0-9]{16,}/, /AKIA[0-9A-Z]{16}/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, /-{5}BEGIN [A-Z ]*PRIVATE KEY/, /\b(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"\s]{12,}/i, /https?:\/\/[^\s'"]*(railway\.app|supabase\.co)/]
  for (const line of added) for (const shape of shapes) nomatch(line, shape, 'no secret-shaped text')
}

// ================================================================ the switch off: nothing is mounted
function offSuite(o = {}) {
  for (const env of OFFS) {
    const w = world(o, env)
    // the page mounts the pill and the header only behind studioChatV2On(); with the store empty (nobody publishes) both draw nothing
    eq(markup(React.createElement(w.comp.StudioChatV2ShowCanvas)), '', `empty store, no button: ${JSON.stringify(env)}`)
    ok(!markup(React.createElement(w.comp.StudioChatV2Back)).includes('<button'), `empty store, no pill: ${JSON.stringify(env)}`)
    const hw = hookWorld(o, env)
    const input = { ...NARROW_STAGE, on: false, openStage: noop, openChat: noop }
    runHook(hw.lib.useChatV2PanePublish, () => input)
    deepEq(hw.lib.chatV2PaneStore.getSnapshot(), { on: false, overlay: false, chatVisible: false, stageShowing: false }, `the page's hook with the switch off publishes nothing: ${JSON.stringify(env)}`)
  }
  const sw = ssrLoad('lib/studio-chat-v2.ts', ON)
  eq(sw.studioChatV2On(), true, 'the switch reads on with both flags')
  for (const env of OFFS) eq(ssrLoad('lib/studio-chat-v2.ts', env).studioChatV2On(), false, `the switch reads off: ${JSON.stringify(env)}`)
}

// ================================================================ run
identitySuite()
libSuite()
markupSuite()
clickSuite()
hookSuite()
pageSuite()
cssSuite(read(CSS))
namesSuite()
secretSuite()
offSuite()
deepEq(refused, [], 'nothing fetched, no socket opened')

// ================================================================ 9. mutants
const killedBy = (suite, overrides) => { counting = false; try { const r = suite(overrides); if (r && typeof r.then === 'function') throw new Error('async suite'); return false } catch { return true } finally { counting = true } }
let killed = 0
const cssFrom = (from, to) => [CSS, from, to]
const mutants = [
  // the decisions
  [LIB, 'return f.overlay && (f.stageSelected || (!f.chatVisible && !f.inspectorVisible))', 'return f.stageSelected || (!f.chatVisible && !f.inspectorVisible)', 'a stage on show in a wide window', libSuite],
  [LIB, 'return f.overlay && (f.stageSelected || (!f.chatVisible && !f.inspectorVisible))', 'return f.overlay && (f.stageSelected || !f.chatVisible)', 'the inspector counted as the stage', libSuite],
  [LIB, 'return f.overlay && (f.stageSelected || (!f.chatVisible && !f.inspectorVisible))', 'return f.overlay && !f.chatVisible && !f.inspectorVisible', 'a picked stage not counted', libSuite],
  [LIB, 'input.on === true && (input.gateClosed === true || (input.overlay === true && input.chatVisible === true))', 'input.on === true && (input.gateClosed === true || input.overlay === true)', 'a button with the chat not on show', libSuite],
  [LIB, 'input.on === true && (input.gateClosed === true || (input.overlay === true && input.chatVisible === true))', 'input.on === true && input.overlay === true && input.chatVisible === true', 'the gate\'s own button lost', libSuite],
  [LIB, 'input.on === true && (input.gateClosed === true || (input.overlay === true && input.chatVisible === true))', 'input.gateClosed === true || (input.overlay === true && input.chatVisible === true)', 'a button with the switch off', libSuite],
  [LIB, 'return input.on === true && input.stageShowing === true', 'return input.stageShowing === true', 'a pill with the switch off', libSuite],
  [LIB, "return { name: CHAT_V2_WORDS.companion, photo: CHAT_V2_MAYA_PHOTO }", "return { name: 'Maya', photo: CHAT_V2_MAYA_PHOTO }", 'the companion typed in', libSuite],
  [LIB, 'back: (name: string) => `Back to ${name}`', 'back: (name: string) => `Back to chat with ${name}`', 'the pill\'s words', libSuite],
  [LIB, "showCanvas: 'Show canvas'", "showCanvas: 'Show the canvas'", 'the button\'s words', libSuite],
  [LIB, 'if (same(next, snapshot)) return', '', 'a notice for nothing', libSuite],
  [LIB, 'stageShowing: input.on === true && chatV2StageShowing(input)', 'stageShowing: chatV2StageShowing(input)', 'a stage on show with the switch off', libSuite],
  [LIB, 'reset() { openStage = nothing; openChat = nothing; set(OFF) }', 'reset() { openStage = nothing; openChat = nothing }', 'a page that goes and leaves its panes', libSuite],
  [LIB, "if (typeof askGate === 'function') askGate()\n  store.showStage()", "store.showStage()\n  if (typeof askGate === 'function') askGate()", 'the gate asked after the page', libSuite],
  [LIB, "if (typeof askGate === 'function') askGate()\n", '', 'the gate never asked', libSuite],
  [LIB, 'useLayoutEffect(() => { if (input.on) chatV2PaneStore.publish(input) })', 'useLayoutEffect(() => { chatV2PaneStore.publish(input) })', 'the hook publishing with the switch off', hookSuite],
  [LIB, 'useLayoutEffect(() => () => { chatV2PaneStore.reset() }, [])', 'useLayoutEffect(() => () => {}, [])', 'the hook not clearing', hookSuite],
  [LIB, 'return useSyncExternalStore(chatV2PaneStore.subscribe, chatV2PaneStore.getSnapshot, chatV2PaneStore.getSnapshot)', 'return chatV2PaneStore.getSnapshot()', 'a snapshot read without the store', libSuite],
  // the markup
  [COMP, "  if (!chatV2ShowCanvasButton({ on: pane.on, gateClosed: askGate !== null, overlay: pane.overlay, chatVisible: pane.chatVisible })) return null", '', 'the button always drawn', markupSuite],
  [COMP, 'gateClosed: askGate !== null', 'gateClosed: false', 'the gate\'s hold ignored', markupSuite],
  [COMP, 'data-studio-chat-v2-text-button="true" ', '', 'the header\'s own look lost', markupSuite],
  [COMP, 'if (!chatV2BackPill({ on: pane.on, stageShowing: pane.stageShowing })) return <span data-studio-chat-v2-pane="none" hidden />', 'if (!chatV2BackPill({ on: pane.on, stageShowing: pane.stageShowing })) return null', 'the hidden marker lost (the band would stay for the chat view)', markupSuite],
  [COMP, '<div data-studio-workspace-switch="true" data-studio-chat-v2-pane="back"', '<div data-studio-chat-v2-pane="back"', 'the strip\'s marker lost (the phone rules would show the pill on the sideways stage)', markupSuite],
  [COMP, 'aria-label={CHAT_V2_FIX_V_WORDS.backGroup(companion.name)}', 'aria-label="Back to the chat with Maya"', 'the group label typed in', markupSuite],
  [COMP, '<span>{CHAT_V2_FIX_V_WORDS.back(companion.name)}</span>', '<span>Back to Maya</span>', 'the pill\'s name typed in', markupSuite],
  [COMP, 'const companion = chatV2BackCompanion()', "const companion = { name: 'Maya', photo: '/companions/maya/icon-96.webp' }", 'a companion not from the one source', markupSuite],
  [COMP, '<img src={companion.photo} alt="" width={20} height={20} draggable={false} />', '<img src={companion.photo} alt="Maya" width={20} height={20} draggable={false} />', 'a photo named twice for a screen reader', markupSuite],
  [COMP, '<button type="button" data-studio-chat-v2-back-pill="true"', '<button data-studio-chat-v2-back-pill="true"', 'a pill that submits', markupSuite],
  // clicks
  [COMP, 'chatV2ShowCanvasClick(askGate, chatV2PaneStore); handFocusTo("[data-studio-chat-v2-back-pill]")', 'chatV2ShowCanvasClick(askGate, chatV2PaneStore)', 'focus lost with the button', clickSuite],
  [COMP, 'chatV2PaneStore.showChat(); handFocusTo("[data-studio-chat-v2-show-canvas]")', 'chatV2PaneStore.showChat()', 'focus lost with the pill', clickSuite],
  [COMP, 'chatV2PaneStore.showChat();', 'chatV2PaneStore.showStage();', 'the pill opens the stage', clickSuite],
  [COMP, 'chatV2ShowCanvasClick(askGate, chatV2PaneStore);', 'chatV2PaneStore.showStage();', 'the button never asks the gate', clickSuite],
  [COMP, 'window.requestAnimationFrame(() => { window.requestAnimationFrame(() => {', 'window.requestAnimationFrame(() => { (() => {', 'focus before the page has drawn', clickSuite],
  // the page
  [PAGE, '  useChatV2PanePublish({ on: studioChatV2On(), overlay: studioOverlayWorkspace,', '  useChatV2PanePublish({ on: true, overlay: studioOverlayWorkspace,', 'the page publishing with the switch off', pageSuite],
  [PAGE, 'inspectorVisible: workspaceLayout.inspectorVisible, stageSelected: studioStageSelected, openStage: revealStudioStage', 'inspectorVisible: workspaceLayout.inspectorVisible, stageSelected: studioStageSelected, openStage: () => {}', 'the page\'s own open-the-stage ignored', pageSuite],
  [PAGE, "{studioChatV2On() ? <StudioChatV2Back /> : <>", "{true ? <StudioChatV2Back /> : <>", 'the strips gone with the switch off', pageSuite],
  [PAGE, "{studioChatV2On() ? <StudioChatV2Back /> : <>", "{false ? <StudioChatV2Back /> : <>", 'the strips kept with the switch on', pageSuite],
  [PAGE, '          {studioPopupsV2 && !workspaceLayout.dualPane && (\n            <StudioWorkspaceSwitchV2', '          {studioPopupsV2 && workspaceLayout.dualPane && (\n            <StudioWorkspaceSwitchV2', 'an old strip edited', pageSuite],
  [PAGE, "import { useChatV2PanePublish } from '@/lib/studio-chat-v2-fix-v' // CHAT-V2-FIX-V (PK-2012-P slice V)\n", '', 'the hook\'s import lost', pageSuite],
  [HEADER, '<StudioChatV2ShowCanvas />{/* CHAT-V2-FIX-V', '<StudioChatV2ShowCanvas /> {/* CHAT-V2-FIX-V', 'a stray space in the header', pageSuite],
  [HEADER, 'import { StudioChatV2ShowCanvas } from "./studio-chat-v2-fix-v" // CHAT-V2-FIX-V', 'import { STUDIO_STAGE_OPEN_GATE_ENABLED, StudioStageShowCanvas } from "../chat/studio-stage-show-canvas"\nimport { StudioChatV2ShowCanvas } from "./studio-chat-v2-fix-v" // CHAT-V2-FIX-V', 'the gate\'s own button back in the header', pageSuite],
  // the identity
  [PAGE, '  useChatV2PanePublish({ on:', '  const x = 1\n  useChatV2PanePublish({ on:', 'an unmarked line in the page', identitySuite],
  [HEADER, '  const callBlocked = !voiceCall', '  const callBlocked2 = 1\n  const callBlocked = !voiceCall', 'an unmarked line in the header', identitySuite],
  [R_TEST, 'now = stripChatV2FixV(rel, read(rel)) // CHAT-V2-FIX-V', 'now = read(rel) // CHAT-V2-FIX-V', "slice R's test no longer putting this change's registry lines aside (an edit beyond the taught line)", identitySuite],
  [P3D_TEST, "a('and right before the base children')) // CHAT-V2-FIX-V", "a('and before the base children')) // CHAT-V2-FIX-V", "PASS3-POLISH-D's pin edited beyond the taught line", identitySuite],
  [REGISTRY, "  // one line per later change, above this comment\n])", "  // one line per later change, above this comment\n  ...(await import('./other.mjs')).X,\n])", 'a stray registry line', identitySuite],
  // the CSS
  [CSS, 'border: 1px solid var(--cv2-line); border-radius: 999px; background: var(--cv2-panel); color: var(--cv2-teal);', 'border: 1px solid var(--cv2-line); border-radius: 999px; background: var(--cv2-panel); color: var(--cv2-teal2);', 'the pill\'s words in the ring colour', cssSuite],
  [CSS, 'height: 32px; padding: 0 14px 0 6px;', 'height: 28px; padding: 0 14px 0 6px;', 'a 28 px pill', cssSuite],
  [CSS, 'left: -6px; right: -6px; top: -6px; bottom: -6px;', 'left: -2px; right: -2px; top: -2px; bottom: -2px;', 'a touch area under 44 px', cssSuite],
  [CSS, 'outline: 2px solid var(--cv2-teal2); outline-offset: 2px;', 'outline: none;', 'no focus ring', cssSuite],
  [CSS, '.dark [data-studio-chat-v2-pane="back"] {\n  --cv2-teal: #83c4bd;', '.dark [data-studio-chat-v2-pane="back"] {\n  --cv2-teal: #2f6f72;', 'dark words in the light teal', cssSuite],
  [CSS, '--cv2-sage: #e8f0ed;', '--cv2-sage: #e8f0ee;', 'a token that is not K\'s', cssSuite],
  [CSS, '[data-studio-v4-shell="true"] [data-studio-workspace-switch][data-studio-chat-v2-pane="back"] { height: 44px;', '[data-studio-v4-shell="true"] [data-studio-workspace-switch][data-studio-chat-v2-pane="back"] { height: 36px;', 'a band under the touch target', cssSuite],
  [CSS, '[data-studio-v4-shell="true"] [data-studio-v4-shell-workspace][data-studio-workspace-mode="single"]:has(> [data-studio-chat-v2-pane]) { --studio-pane-toolbar-height: 0px; }', '[data-studio-v4-shell="true"] [data-studio-v4-shell-workspace][data-studio-workspace-mode="single"]:has(> [data-studio-chat-v2-pane]) { --studio-pane-toolbar-height: 36px; }', 'the strip\'s band kept', cssSuite],
  [CSS, 'html:not([data-studio-phone-fullscreen="fallback"]):not([data-studio-phone-landscape="stage"]) [data-studio-v4-shell="true"]', '[data-studio-v4-shell="true"]', 'the 44 px band in the phone full screen', cssSuite],
  [CSS, '[data-studio-drawer-handle="director"] { display: none; }', '[data-studio-drawer-handle="director"] { display: block; }', 'the Director edge tab beside the pill', cssSuite],
  [CSS, '\n[data-studio-chat-v2-pane="back"] {\n  --cv2-teal', '\n[data-studio-workspace-switch] {\n  --cv2-teal', 'a rule that matches the old strip (switch off)', cssSuite],
  [CSS, 'font-size: 13px; font-weight: 600;', 'font-size: 11px; font-weight: 600;', 'text under 12 px', cssSuite],
  [CSS, 'box-shadow: 0 0 0 1px var(--cv2-ring), 0 0 0 2px var(--cv2-teal2);', 'box-shadow: 0 0 0 1px #ffffff;', 'a colour outside the tokens', cssSuite],
  // the names
  [CSS, '[data-studio-chat-v2-pane="back"] > [data-studio-chat-v2-back-pill]::after', '[data-studio-chat-v2-pane="back"] > [data-studio-chat-v2-back-pill-x]::after', 'a name that is not this change\'s three', namesSuite],
  [CSS, '{ flex-wrap: wrap; row-gap: 2px; }', '{ row-gap: 2px; }', 'the header no longer wraps (the title is squeezed again)', cssSuite],
  [CSS, '{ flex: 1 1 7.5rem; min-width: 7.5rem; }', '{ flex: 1 1 auto; min-width: 0; }', 'the title has no floor', cssSuite],
  [CSS, '{ flex: 1 1 7.5rem; min-width: 7.5rem; }', '{ flex: 1 1 4rem; min-width: 4rem; }', 'a floor of 4rem (a squeezed title)', cssSuite],
  [CSS, '{ margin-left: auto; }', '{ margin-left: 0; }', 'the wrapped buttons at the left', cssSuite],
  [CSS, '[data-studio-chat-v2-header]:has([data-studio-chat-v2-show-canvas]) { flex-wrap', '[data-studio-chat-v2-header] { flex-wrap', 'the wrap on every header (the one without this change\'s button too)', cssSuite],
  [CSS, '[data-studio-chat-v2-header]:has([data-studio-chat-v2-show-canvas]) > [data-studio-chat-v2-heading]', '[data-studio-chat-v2-header]:has([data-studio-chat-v2-show-canvas]) [data-studio-chat-v2-heading]', 'the heading rule reaching further than the header\'s child', cssSuite],
  [HEADER, '<StudioChatV2ShowCanvas />{/* CHAT-V2-FIX-V', '<button data-studio-chat-v2-show-canvas="true">x</button>{/* CHAT-V2-FIX-V', 'the header drawing its own button', namesSuite],
]
void cssFrom
for (const [rel, from, to, what, suite] of mutants) {
  const source = read(rel)
  ok(source.includes(from), `mutant anchor present: ${what}`)
  ok(killedBy(suite === cssSuite ? (o => cssSuite(o[rel])) : suite, { [rel]: source.replace(from, () => to) }), `mutant caught: ${what}`)
  killed++
}
eq(fs.existsSync(path.join(repoRoot, 'scripts/test-studio-chat-v2-fix-v.mjs')), true, 'this file')
console.log(`studio chat v2 fix v: ok (${checks} checks, ${killed} mutants caught)`)
