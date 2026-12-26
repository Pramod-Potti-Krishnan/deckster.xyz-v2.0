#!/usr/bin/env node
// PK-2012-L slice C (DECK-1, 21 Dec 2026): the held build, the live lines and the page's own lines of the Studio chat, in the approved design (Studio Chat · The Middle:
// U4, U5, U8, U9, U17, U22, U23), behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", with NEXT_PUBLIC_STUDIO_V4_SHELL; default off, build-time).
//   1. switch-off identity: every existing file is its base byte for byte once this change's marked lines come out (pure insertions); the registry, package.json and the taught proofs too
//   2. the chat clean words and decisions: off, exactly the base's; on, Resume, the held hint, the directions' slide
//   3. this change's lib: the quota notice, the "Not sent" line, "Opening a new chat…", the match words
//   4. the markup: off, the base's markup of the held notes, the bar, the notes between rows and the review card, byte for byte; on, the approved design's
//   5. the hooks, clicked and ticked: the page's lines (not sent, template saved, opening) and the directions' slide
//   6. the Builder page: each marked line where it belongs, behind the switch; the handlers the older proofs compile are untouched
//   7. the CSS: scoped to the switch, the palette at 4.5:1, 32 px buttons with a 44 px touch area, motion off when asked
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
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
// The base: uat with PK-2012-K, slices D, B and A and PK-2012-L2 merged (PR 734, 9236e586). Set STUDIO_CHAT_V2_MID_C_BASE for another one.
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_MID_C_BASE || '9236e586'
const read = rel => stripChatV2FixK2(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const baseCache = new Map()
function baseSource(rel) {
  if (baseCache.has(rel)) return baseCache.get(rel)
  let text = null
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); text = git(['show', `${BASE_COMMIT}:${rel}`]) } catch { text = null }
  baseCache.set(rel, text)
  return text
}
const haveBase = (() => { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return true } catch { return false } })()

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const PAGE = 'app/builder/page.tsx'
const CLEAN_LIB = 'lib/studio-chat-clean.ts'
const CLEAN = 'components/builder/chat/studio-chat-clean.tsx'
const ORDER = 'components/builder/chat/studio-chat-clean-order.tsx'
const REVIEW = 'components/template-ingest-review-cards.tsx'
const LIB = 'lib/studio-chat-v2-mid-c.ts'
const COMP = 'components/builder/chat-v2/studio-chat-v2-mid-c.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2-mid-c.css'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'

const strip = await import('./studio-chat-v2-mid-c-strip.mjs')
const { stripChatV2MidC, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_C_FILES, CHAT_V2_MID_C_PIN_FILES, CHAT_V2_MID_C_PIN_REWRITES, CHAT_V2_MID_C_NEW_FILES, CHAT_V2_MID_C_SCOPE_FILES } = strip
const { CHAT_V2_MARKER_RE, stripChatV2 } = await import('./studio-chat-v2-strip.mjs')
const { stripChatV2FixM } = await import('./studio-chat-v2-fix-m-strip.mjs') // CHAT-V2-FIX-M (PK-2012-P slice M): the lines slice M changed in the older proofs come back first
const { CHAT_V2_MID_A_MARKER_RE } = await import('./studio-chat-v2-mid-a-strip.mjs')
const { CHAT_V2_MID_B_MARKER_RE } = await import('./studio-chat-v2-mid-b-strip.mjs')
const { CHAT_V2_MID_D_MARKER_RE } = await import('./studio-chat-v2-mid-d-strip.mjs')

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports; lucide drawn as marked svgs; heavy leaves stubbed)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map(ext => rel + ext).find(c => fs.existsSync(path.join(repoRoot, c)) && fs.statSync(path.join(repoRoot, c)).isFile()) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size, 'data-stroke': props.strokeWidth, 'data-fill': props.fill, 'aria-hidden': props['aria-hidden'] }) }, { displayName: name })
} })
const leaf = name => function Leaf() { return jsxRuntime.jsx('i', { 'data-leaf': name }) }
const STUBS = {
  'lucide-react': lucideStub,
  '@/components/model-choice/model-picker': { ModelPicker: leaf('ModelPicker') },
  '@/components/builder/thinking-levels/level-picker': { LevelPicker: leaf('LevelPicker') },
  '@/components/file-chip': { FileChip: leaf('FileChip') },
}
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
      if (id in STUBS) return STUBS[id]
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) return nodeRequire(id)
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    const refuse = what => () => { refused.push(what); throw new Error(`slice C must not ${what}`) }
    new Function('module', 'exports', 'require', 'process', 'fetch', 'WebSocket', compile(text, rel))(module, module.exports, require, { env }, refuse('fetch'), refuse('open a socket'))
    return module.exports
  }
}
const ssrLoad = makeLoader(React)

// ---------------------------------------------------------------- a small hook runner (state, refs, memo, effects), so the test can call and tick the hooks
const H = { ctx: null, effects: null, dirty: false }
const fakeReact = {
  ...React,
  useState(initial) {
    const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { value: typeof initial === 'function' ? initial() : initial }); inst.cursor++
    return [slot.value, value => { const next = typeof value === 'function' ? value(slot.value) : value; if (!Object.is(next, slot.value)) { slot.value = next; H.dirty = true } }]
  },
  useRef(initial) { const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { current: initial }); inst.cursor++; return slot },
  useMemo(fn, deps) {
    const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { deps: null, value: undefined }); inst.cursor++
    if (!slot.deps || deps.some((v, i) => !Object.is(v, slot.deps[i]))) { slot.value = fn(); slot.deps = deps }
    return slot.value
  },
  useCallback(fn, deps) { return fakeReact.useMemo(() => fn, deps) },
  useEffect(fn, deps) {
    const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { deps: null, cleanup: undefined }); inst.cursor++
    if (!slot.deps || !deps || deps.some((v, i) => !Object.is(v, slot.deps[i]))) { slot.deps = deps; H.effects.push(() => { if (typeof slot.cleanup === 'function') slot.cleanup(); slot.cleanup = fn() }) }
  },
  useLayoutEffect(fn, deps) { return fakeReact.useEffect(fn, deps) },
}
const hookLoad = makeLoader(fakeReact)
/** Runs a hook as a component would: `call()` renders it with the current input, effects run until nothing changes. */
function runHook(useHook, getInput) {
  const inst = { slots: [], cursor: 0 }
  let result
  const api = {
    settle() {
      for (let round = 0; round < 60; round++) {
        H.dirty = false; H.effects = []
        inst.cursor = 0; H.ctx = inst
        try { result = useHook(getInput()) } finally { H.ctx = null }
        let guard = 0
        while (H.effects.length && guard++ < 200) H.effects.shift()()
        if (!H.dirty) return api
      }
      throw new Error('the hook did not settle')
    },
    get value() { return result },
  }
  return api.settle()
}
const timers = []
function withFakeTimers(fn) {
  const saved = { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval }
  globalThis.setTimeout = (cb, ms) => { timers.push({ cb, ms }); return timers.length }
  globalThis.clearTimeout = () => {}
  globalThis.setInterval = () => 0
  globalThis.clearInterval = () => {}
  try { return fn() } finally { Object.assign(globalThis, saved) }
}
function withNow(ms, fn) { const saved = Date.now; Date.now = () => ms; try { return fn() } finally { Date.now = saved } }

// ---------------------------------------------------------------- shared inputs
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const ON_Q = { ...ON, NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true' }
const OFFS = [{}, SHELL, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }, { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }, { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_STUDIO_QUOTA_SCREENS: 'true' }]
const AT = new Date(2026, 11, 21, 9, 31, 0).getTime()
const NOTES = [
  { id: 'n1', kind: 'paused', text: 'Paused at slide 5 · slides 1–4 kept', at: AT - 60000, buildId: 'b1' },
  { id: 'n2', kind: 'directions', text: 'Use the Q3 actuals from the new file on slides 5–8.', at: AT, buildId: 'b1', from: 5 },
  { id: 'n3', kind: 'resumed', text: 'Resumed', at: AT + 1000, buildId: 'b1' },
  { id: 'n4', kind: 'applied', text: 'Resumed · new directions applied to slides 5–8', at: AT + 2000, buildId: 'b1' },
  { id: 'n5', kind: 'directions', text: 'Make the closing slide two decisions, not three.', at: AT + 3000, buildId: 'b1', from: 10 },
  { id: 'n6', kind: 'not_applied', text: 'Nothing left to build — every remaining slide was already in progress, so these directions were not applied.', at: AT + 4000, buildId: 'b1' },
  { id: 'n7', kind: 'stopped', text: 'Stopped at slide 9 · slides 1–8 kept', at: AT + 5000, buildId: 'b1' },
]
const narration = (over = {}) => ({ active: true, buildId: 'b1', phase: 'building', control: 'running', slidesDone: 4, slideCount: 10, startedAt: AT - 120000, phaseLabel: 'Building slides', deckEvents: [], ...over })
const composerOf = (lib, over = {}) => lib.chatCleanComposerState({ enabled: true, active: true, phase: 'building', control: 'stopped', slidesDone: 4, slideCount: 10, controlEnabled: true, ackKey: null, ackLine: '', ...over })
const SLIDES = [
  { slide_index: 0, png_url: '/t/1.png', fidelity: 0.96 },
  { slide_index: 1, png_url: null, fidelity: 88 },
  { slide_index: 2, png_url: '/t/3.png', fidelity: 0.712, raster_locked: true },
  { slide_index: 3, png_url: '/t/4.png', fidelity: null, warnings: ['font substituted', '', 7, 'chart redrawn'] },
]
const markup = el => renderToStaticMarkup(el)

// ================================================================ 1. switch-off identity
function identitySuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  deepEq(CHAT_V2_MID_C_FILES, [PAGE, CLEAN_LIB, CLEAN, ORDER, REVIEW], 'the five existing app files with marked lines')
  deepEq(CHAT_V2_MID_C_PIN_FILES, ['scripts/test-studio-chat-v2-mid-a.mjs', 'scripts/test-studio-chat-v2-mid-b.mjs', 'scripts/test-studio-chat-v2-mid-d.mjs'], 'three older proofs taught: slices A, B and D')
  for (const rel of [...CHAT_V2_MID_C_FILES, ...CHAT_V2_MID_C_PIN_FILES, REGISTRY, PACKAGE]) {
    const now = text(rel), base = baseSource(rel)
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_MID_C_MARKER_RE, `the base ${rel} has no CHAT-V2-MID-C marker`)
    eq(stripChatV2MidC(rel, stripChatV2FixM(rel, now)), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`) // CHAT-V2-FIX-M (PK-2012-P slice M)
    let unwrapped = stripChatV2FixM(rel, now) // CHAT-V2-FIX-M (PK-2012-P slice M)
    for (const [has, was] of CHAT_V2_MID_C_PIN_REWRITES[rel] || []) { ok(now.includes(has), `${rel}: the wrapped line is there`); ok(CHAT_V2_MID_C_MARKER_RE.test(has), 'and marked'); unwrapped = unwrapped.replace(has, () => was) }
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order`)
    for (const line of added) ok(CHAT_V2_MID_C_MARKER_RE.test(line) || /PK-2012-L slice C\b|test-studio-chat-v2-mid-c\.mjs|PK-2012-P slice [A-Z]\b|test-studio-chat-v2-fix-[a-z]\.mjs/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`) // CHAT-V2-FIX-R (PK-2012-P slice R): the PK-2012-P slices' registry and package.json lines (slice C's strip already takes them out) count as registered, not as unmarked
    ok(added.length > 0, `${rel} is changed`)
    for (const line of added.filter(l => CHAT_V2_MID_C_MARKER_RE.test(l))) {
      nomatch(line, CHAT_V2_MARKER_RE, `${rel}: a slice C line is not a K line`)
      for (const other of [CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_D_MARKER_RE]) nomatch(line, other, `${rel}: a slice C line is not another slice's`)
    }
  }
  for (const rel of CHAT_V2_MID_C_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (haveBase) eq(baseSource(rel), null, `${rel} is new`) }
  for (const rel of [...CHAT_V2_MID_C_FILES, ...CHAT_V2_MID_C_NEW_FILES, ...CHAT_V2_MID_C_PIN_FILES, REGISTRY, PACKAGE]) ok(CHAT_V2_MID_C_SCOPE_FILES.has(rel), `scope: ${rel}`)
  eq(stripChatV2MidC('lib/other.ts', 'x // CHAT-V2-MID-C'), 'x // CHAT-V2-MID-C', 'another file is left alone')
  nomatch('// CHAT-V2-MID-CX', CHAT_V2_MID_C_MARKER_RE, 'the marker is a whole token')
  for (const m of ['CHAT-V2', 'CHAT-V2-MID-A', 'CHAT-V2-MID-B', 'CHAT-V2-MID-D']) nomatch(`x // ${m}`, CHAT_V2_MID_C_MARKER_RE, `${m} is not this change's`)
  // registered after slice A: two registry lines and one package script
  const registry = text(REGISTRY)
  const REG_TAIL = ' // LATER-CHANGE: DECK-1, PK-2012-L slice C Studio chat held build, live lines and page lines (NEXT_PUBLIC_STUDIO_CHAT_V2)'
  deepEq(registry.split('\n').filter(line => line.includes("import('./studio-chat-v2-mid-c-strip.mjs')")), [
    "  ...(await import('./studio-chat-v2-mid-c-strip.mjs')).CHAT_V2_MID_C_SCOPE_FILES," + REG_TAIL,
    "  (await import('./studio-chat-v2-mid-c-strip.mjs')).stripChatV2MidC," + REG_TAIL,
  ], 'two registry lines: the files and the strip, live')
  ok(registry.indexOf('.CHAT_V2_MID_C_SCOPE_FILES,') > registry.indexOf('.CHAT_V2_MID_A_SCOPE_FILES,'), 'the files after slice A\'s')
  ok(registry.indexOf('.stripChatV2MidC,') > registry.indexOf('.stripChatV2MidA,'), 'the strip after slice A\'s')
  eq(stripChatV2(REGISTRY, registry), stripChatV2(REGISTRY, stripChatV2MidC(REGISTRY, registry)), "K's strip takes this change's registry lines out (K's test is untouched)")
  nomatch(stripChatV2(PAGE, text(PAGE)), CHAT_V2_MID_C_MARKER_RE, "K's strip takes this change's page lines out")
  match(text(PACKAGE), /\n {4}"test:studio-chat-v2-mid-a": "node scripts\/test-studio-chat-v2-mid-a\.mjs",\n {4}"test:studio-chat-v2-mid-c": "node scripts\/test-studio-chat-v2-mid-c\.mjs",\n/, 'the package script, after slice A\'s')
}

// ================================================================ 2. the chat clean words and decisions
const HELD_INPUTS = []
for (const phase of ['building', 'qa', 'paused', 'stopped', 'complete', 'idle', 'planning'])
  for (const control of ['running', 'stopped', 'paused', 'stop_requested', 'resume_requested'])
    for (const [slidesDone, slideCount] of [[0, 0], [4, 10], [10, 10], [3, 0]])
      for (const controlEnabled of [true, false]) HELD_INPUTS.push({ enabled: true, active: true, phase, control, slidesDone, slideCount, controlEnabled, ackKey: null, ackLine: '' })
function cleanLibSuite(o = {}) {
  const base = baseSource(CLEAN_LIB)
  const head = env => ssrLoad(CLEAN_LIB, env, o)
  if (base !== null) for (const env of OFFS) {
    const now = head(env), was = ssrLoad(CLEAN_LIB, env, { ...o, [CLEAN_LIB]: base })
    deepEq({ ...now.CHAT_CLEAN_WORDS }, { ...was.CHAT_CLEAN_WORDS }, `switch off (${JSON.stringify(env)}): the base's words`)
    eq(digest(JSON.stringify(HELD_INPUTS.map(i => now.chatCleanComposerState(i)))), digest(JSON.stringify(HELD_INPUTS.map(i => was.chatCleanComposerState(i)))), `switch off (${JSON.stringify(env)}): the base's composer, ${HELD_INPUTS.length} inputs`)
    deepEq(now.chatCleanStampDirectionsFrom(NOTES.slice(0, 2).map(n => ({ ...n, from: undefined })).map(({ from, ...n }) => n), 5).map(n => 'from' in n), [false, false], 'off: nothing is stamped')
  }
  const lib = head(ON)
  eq(lib.CHAT_CLEAN_WORDS.continueLabel, 'Resume', 'on: Continue is Resume (PK)')
  eq(lib.CHAT_CLEAN_WORDS.hintRunning, 'Stop keeps the finished slides · then resume, or send new directions', 'on: the running hint says resume')
  ok(Object.isFrozen(lib.CHAT_CLEAN_WORDS), 'the words stay frozen')
  const off = head({})
  for (const key of Object.keys(off.CHAT_CLEAN_WORDS)) if (!['continueLabel', 'hintRunning'].includes(key)) eq(lib.CHAT_CLEAN_WORDS[key], off.CHAT_CLEAN_WORDS[key], `on: ${key} unchanged`)
  eq(off.CHAT_CLEAN_WORDS.nothingLeft, lib.CHAT_CLEAN_WORDS.nothingLeft, 'the not-applied words stay (no "Use Rebuild": no button)')
  const held = composerOf(lib)
  eq(held.hint, 'Enter sends these directions with Resume, from slide 5.', 'on: the held hint, the design\'s words')
  eq(held.placeholder, 'New directions from slide 5…', 'the placeholder stays')
  eq(composerOf(lib, { controlEnabled: false }).hint, composerOf(off, { controlEnabled: false }).hint, 'without build control the hint stays the base\'s')
  for (const input of HELD_INPUTS) {
    const a = lib.chatCleanComposerState(input), b = off.chatCleanComposerState(input)
    deepEq({ ...a, hint: null }, { ...b, hint: null }, `on: only the hint may differ (${input.phase}/${input.control}/${input.slidesDone}/${input.slideCount}/${input.controlEnabled})`)
    if (a.hint !== b.hint) ok((a.mode === 'held' && input.controlEnabled && a.hint === `Enter sends these directions with Resume, from slide ${a.directionsFrom}.`) || (a.mode === 'running' && a.hint === lib.CHAT_CLEAN_WORDS.hintRunning && b.hint === off.CHAT_CLEAN_WORDS.hintRunning), 'only the held hint (with control) and the running hint\'s "resume"')
  }
  const notes = lib.chatCleanDirectionsNote([NOTES[0]], 'Use the Q3 actuals', 'b1', AT)
  const stamped = lib.chatCleanStampDirectionsFrom(notes, 5)
  eq(stamped[1].from, 5, 'on: the newest directions keep their slide')
  eq(lib.chatCleanStampDirectionsFrom(stamped, 7), stamped, 'stamped once')
  eq(lib.chatCleanStampDirectionsFrom([NOTES[0]], 5)[0].from, undefined, 'only directions are stamped')
  eq(lib.chatCleanDirectionsLabel(stamped[1]), 'Directions from slide 5', 'the label')
  eq(lib.chatCleanDirectionsLabel(notes[1]), null, 'no slide, no label')
}

// ================================================================ 3. this change's lib
function libSuite(o = {}) {
  const lib = ssrLoad(LIB, ON_Q, o)
  const speed = ssrLoad('lib/studio-speed-perceived.ts', {}, o)
  eq(lib.CHAT_V2_MID_C_WORDS.notSent, speed.SPEED_ECHO_FAILED_LABEL, '"Not sent" is the speed echo\'s own words')
  eq(lib.CHAT_V2_MID_C_WORDS.importedTitle, 'Imported slides · match with the original', 'U17 heading')
  eq(lib.CHAT_V2_MID_C_WORDS.templateSaved, "Your template is saved; it's in your Template library", 'U17 Maya line')
  eq(lib.CHAT_V2_MID_C_WORDS.openingNewChat, 'Opening a new chat…', 'U22 line')
  // U5
  const refusal = { type: 'error', code: 'QUOTA_EXCEEDED', message: 'x' }
  eq(lib.chatV2HideQuotaNotice(refusal), true, 'on, quota screens on: the refusal\'s notice goes')
  for (const code of ['credits_exhausted', 'PLAN_REQUIRED', 'model_not_in_plan', 'image_cap_reached', 'wallet_capped']) eq(lib.chatV2HideQuotaNotice({ type: 'error', code }), true, `${code} too`)
  for (const notice of [null, undefined, { type: 'error', code: 'RATE_LIMITED' }, { type: 'auth_expired', code: 'QUOTA_EXCEEDED' }, { type: 'error' }]) eq(lib.chatV2HideQuotaNotice(notice), false, `any other notice stays: ${JSON.stringify(notice)}`)
  eq(lib.chatV2HideQuotaNotice(refusal, false, true), false, 'switch off: stays')
  eq(lib.chatV2HideQuotaNotice(refusal, true, false), false, 'no window drawn (quota screens off): stays')
  for (const env of [...OFFS, ON]) eq(ssrLoad(LIB, env, o).chatV2HideQuotaNotice(refusal), false, `env ${JSON.stringify(env)}: stays`)
  // U4
  const ns = { text: 'Use the new figures', scopeKey: 's1', attachments: [], token: 1 }
  eq(lib.chatV2NotSentShows(ns, { scopeKey: 's1', draft: '  Use the new figures ' }), true, 'shows while the box holds the words')
  eq(lib.chatV2NotSentShows(ns, { scopeKey: 's1', draft: 'Use the new figures!' }), false, 'an edit ends it')
  eq(lib.chatV2NotSentShows(ns, { scopeKey: 's1', draft: '' }), false, 'a send (the box empty) ends it')
  eq(lib.chatV2NotSentShows(ns, { scopeKey: 's2', draft: 'Use the new figures' }), false, 'another session ends it')
  eq(lib.chatV2NotSentShows(null, { scopeKey: 's1', draft: 'x' }), false, 'nothing to show')
  // U22
  const op = { sessionId: 'new', at: 1000 }
  eq(lib.chatV2OpeningShows(op, { scopeKey: 'new', ready: false, socketSessionId: 'old', now: 2000 }), true, 'the new chat, not connected yet: shows')
  eq(lib.chatV2OpeningShows(op, { scopeKey: 'new', ready: true, socketSessionId: 'old', now: 2000 }), true, 'the old socket still open: shows')
  eq(lib.chatV2OpeningShows(op, { scopeKey: 'new', ready: true, socketSessionId: 'new', now: 2000 }), false, 'connected: gone')
  eq(lib.chatV2OpeningShows(op, { scopeKey: 'old', ready: false, socketSessionId: 'old', now: 2000 }), false, 'another chat: gone')
  eq(lib.chatV2OpeningShows(op, { scopeKey: 'new', ready: false, socketSessionId: null, now: 1000 + lib.CHAT_V2_OPENING_MAX_MS }), false, 'at most 15 s')
  eq(lib.CHAT_V2_OPENING_MAX_MS, 15000, '15 s')
  eq(lib.chatV2OpeningShows({ sessionId: null, at: 1000 }, { scopeKey: null, ready: false, socketSessionId: null, now: 1000 }), false, 'no session id: nothing')
  // U17
  eq(lib.chatV2MatchWords(0.96), '96% match'); eq(lib.chatV2MatchWords(88), '88% match'); eq(lib.chatV2MatchWords(0.712), '71% match')
  for (const v of [null, undefined, NaN, '0.9']) eq(lib.chatV2MatchWords(v), null, `no score: ${String(v)}`)
}

// ================================================================ 4. the markup
function markupSuite(o = {}) {
  const base = rel => (rel in o ? null : baseSource(rel))
  // off: the base's markup, byte for byte
  for (const env of OFFS) {
    const lib = ssrLoad(CLEAN_LIB, env, o)
    const props = [
      { narration: narration({ phase: 'paused', control: 'paused' }), notes: NOTES, composer: composerOf(lib, { phase: 'paused', control: 'paused' }), currentStatus: null },
      { narration: narration(), notes: NOTES.slice(0, 3), composer: composerOf(lib, { control: 'running' }), currentStatus: null },
      { narration: narration({ active: false }), notes: NOTES, composer: composerOf(lib, { active: false }), currentStatus: { status: 'thinking', text: 'Thinking…' } },
    ]
    const head = ssrLoad(CLEAN, env, o), order = ssrLoad(ORDER, env, o), review = ssrLoad(REVIEW, env, o)
    const html = withNow(AT, () => props.map(p => markup(React.createElement(head.StudioChatCleanJob, p))).join('\n') + markup(React.createElement(head.StudioChatCleanBar, { composer: props[0].composer, onContinue: () => {} })) + markup(React.createElement(order.StudioChatCleanNotesAt, { notes: NOTES })) + markup(React.createElement(review.TemplateIngestReviewCards, { slides: SLIDES })))
    nomatch(html, /data-cv2m-/, `off (${JSON.stringify(env)}): none of this change's markup`)
    match(html, />Continue</, 'off: Continue')
    if (base(CLEAN) !== null && base(ORDER) !== null && base(REVIEW) !== null && base(CLEAN_LIB) !== null) {
      const bo = { ...o, [CLEAN]: base(CLEAN), [ORDER]: base(ORDER), [REVIEW]: base(REVIEW), [CLEAN_LIB]: base(CLEAN_LIB) }
      const bh = ssrLoad(CLEAN, env, bo), bord = ssrLoad(ORDER, env, bo), brev = ssrLoad(REVIEW, env, bo)
      const was = withNow(AT, () => props.map(p => markup(React.createElement(bh.StudioChatCleanJob, p))).join('\n') + markup(React.createElement(bh.StudioChatCleanBar, { composer: props[0].composer, onContinue: () => {} })) + markup(React.createElement(bord.StudioChatCleanNotesAt, { notes: NOTES })) + markup(React.createElement(brev.TemplateIngestReviewCards, { slides: SLIDES })))
      eq(html, was, `off (${JSON.stringify(env)}): the held notes, the job card, the bar, the notes between rows and the review card are the base's markup`)
    }
  }
  // on: the approved design
  const lib = ssrLoad(CLEAN_LIB, ON, o), clean = ssrLoad(CLEAN, ON, o), order = ssrLoad(ORDER, ON, o), review = ssrLoad(REVIEW, ON, o)
  const notesHtml = withNow(AT, () => markup(React.createElement(clean.ChatV2CleanNotes, { notes: NOTES })))
  match(notesHtml, /^<div data-cv2m-notes="">/, 'on: the notes block')
  match(notesHtml, /<div data-cv2m-directions=""><p data-cv2m-label="">Directions from slide 5<\/p><p data-cv2m-bubble="">Use the Q3 actuals from the new file on slides 5–8\.<\/p><time dateTime="[^"]+">[^<]+<\/time><\/div>/, 'your directions: the label, your bubble, the time')
  match(notesHtml, /Directions from slide 10/, 'each with its own slide')
  match(notesHtml, /<p data-cv2m-note="paused"><svg data-icon="Pause" width="13" data-stroke="1.8" aria-hidden="true"><\/svg><span><b>Paused at slide 5<\/b> · slides 1–4 kept<\/span><\/p>/, 'a held note: line icon, the first part bold')
  match(notesHtml, /<p data-cv2m-note="applied"><svg data-icon="Check"[^>]*><\/svg><span><b>Resumed<\/b> · new directions applied to slides 5–8<\/span><\/p>/, 'applied: a check')
  match(notesHtml, /<p data-cv2m-note="not_applied" role="note"><svg data-icon="AlertCircle" width="15" data-stroke="1.8" aria-hidden="true"><\/svg><span>Nothing left to build — [^<]+<\/span><\/p>/, 'not applied: amber, an alert icon and the words')
  nomatch(notesHtml, /<button|Rebuild|data-fill="currentColor"/, 'no button on the notes (PK: no button), no filled icons')
  const held = composerOf(lib, { phase: 'paused', control: 'paused' })
  const job = withNow(AT, () => markup(React.createElement(clean.StudioChatCleanJob, { narration: narration({ phase: 'paused', control: 'paused' }), notes: NOTES, composer: held, currentStatus: null })))
  ok(job.startsWith('<div data-cv2m-notes="">'), 'on: the job tail starts with the notes')
  nomatch(job, /data-studio-chat-clean-notes/, '... and not the old notes')
  match(job, /<section data-studio-chat-clean-job="held"/, '... then the job card as it was')
  ok(!job.includes('Stopped at slide 9'), 'the newest stop note stays out while the bar carries it')
  const plain = withNow(AT, () => markup(React.createElement(clean.StudioChatCleanJob, { narration: narration({ active: false }), notes: [], composer: composerOf(lib, { active: false }), currentStatus: { status: 'thinking', text: 'Thinking…' } })))
  const plainOff = withNow(AT, () => markup(React.createElement(ssrLoad(CLEAN, {}, o).StudioChatCleanJob, { narration: narration({ active: false }), notes: [], composer: composerOf(lib, { active: false }), currentStatus: { status: 'thinking', text: 'Thinking…' } })))
  eq(plain, plainOff, 'on, no notes: the tail is as it was')
  match(markup(React.createElement(clean.StudioChatCleanBar, { composer: held, onContinue: () => {} })), /data-studio-chat-clean-continue="true"><svg data-icon="Play"[^>]*><\/svg>Resume<\/button>/, 'on: the bar says Resume')
  eq(withNow(AT, () => markup(React.createElement(order.StudioChatCleanNotesAt, { notes: NOTES.slice(0, 2) }))), withNow(AT, () => markup(React.createElement(clean.ChatV2CleanNotes, { notes: NOTES.slice(0, 2) }))), 'on: the notes between rows are the same notes')
  eq(markup(React.createElement(order.StudioChatCleanNotesAt, { notes: [] })), '', 'no notes, nothing')
  // the review card
  const card = markup(React.createElement(review.TemplateIngestReviewCards, { slides: SLIDES }))
  match(card, /^<section data-cv2m-import="" aria-label="Imported slides · match with the original"><h3 data-cv2m-import-head=""><svg data-icon="LayoutTemplate" width="15" data-stroke="1.8" aria-hidden="true"><\/svg>Imported slides · match with the original<\/h3>/, 'U17: the heading with a line icon')
  match(card, /<img src="\/t\/1\.png" alt="Original slide 1" loading="lazy"\/><p data-cv2m-import-words=""><b>Slide 1<\/b><span>96% match<\/span><\/p>/, 'a slide: picture, name, match')
  match(card, /<span data-cv2m-import-blank="" aria-hidden="true">Slide 2<\/span><p data-cv2m-import-words=""><b>Slide 2<\/b><span>88% match<\/span>/, 'no picture: a blank with the name')
  match(card, /<p data-cv2m-import-note="raster"><svg data-icon="Lock"[^>]*><\/svg>original artwork kept as image — same-subject reuse only<\/p>/, 'a slide kept as a picture keeps its words and the lock')
  match(card, /<p data-cv2m-import-words=""><b>Slide 4<\/b><\/p><p data-cv2m-import-note="warning"><svg data-icon="AlertTriangle"[^>]*><\/svg>font substituted · chart redrawn<\/p>/, 'no score, no match words; warnings amber, empty ones dropped')
  nomatch(card, /emerald|amber-|red-600|text-slate|Ingested slides/, 'none of the old colours or words')
  eq(markup(React.createElement(review.TemplateIngestReviewCards, { slides: [] })), '', 'no slides, nothing')
  // the page's lines
  const comp = ssrLoad(COMP, ON, o)
  const lines = view => withNow(AT, () => markup(React.createElement(comp.ChatV2MidCLines, { view, studio: true })))
  eq(lines({ notSent: null, templateSavedAt: null, opening: false }), '', 'nothing to say, nothing drawn')
  const ns = lines({ notSent: { text: 'Use the new cell-cost figures on slide 4.', scopeKey: 's', attachments: [], token: 3 }, templateSavedAt: null, opening: false })
  match(ns, /data-studio-speed-echo="failed"[^>]*data-cv2m-not-sent=""/, 'U4: the speed echo\'s own bubble, failed')
  match(ns, /<p data-studio-speed-echo-part="status" role="alert" aria-live="assertive">Not sent\. Your message is still in the box\.<\/p>/, '... with "Not sent", said once to a screen reader')
  match(ns, /Use the new cell-cost figures on slide 4\./, '... and your words')
  const saved = lines({ notSent: null, templateSavedAt: AT, opening: false })
  match(saved, /^(<link rel="preload" as="image" href="\/companions\/maya\/icon-96\.webp"\/>)?<div data-cv2m-maya="" role="status"><img data-cv2m-photo="" src="\/companions\/maya\/icon-96\.webp" alt="" width="24" height="24"\/><div data-cv2m-maya-body=""><p data-cv2m-who=""><span>Maya<\/span><time dateTime="[^"]+">[^<]+<\/time><\/p><p data-cv2m-text="">Your template is saved; it&#x27;s in your Template library<\/p><\/div><\/div>$/, 'U17: Maya\'s line, photo, name and time')
  eq(lines({ notSent: null, templateSavedAt: null, opening: true }), '<p data-cv2m-line="opening" role="status" aria-live="polite"><svg data-icon="LoaderCircle" width="13" data-stroke="1.8" aria-hidden="true"></svg>Opening a new chat…</p>', 'U22: the line with a line spinner')
  eq(markup(React.createElement(comp.ChatV2CancelIcon)), '<svg data-icon="X" width="13" data-stroke="1.8" aria-hidden="true"></svg>', 'U17: the cancel icon')
}

// ================================================================ 5. the hooks, called and ticked
function hookSuite(o = {}) { return withFakeTimers(() => hookSuiteBody(o)) }
function hookSuiteBody(o) {
  timers.length = 0
  const comp = hookLoad(COMP, ON, o)
  // U4 / U17 / U22
  const input = { scopeKey: 's1', draft: '', ready: true, socketSessionId: 's1', readSessionId: () => 's2' }
  const h = runHook(comp.useChatV2MidC, () => input)
  deepEq(h.value.view, { notSent: null, templateSavedAt: null, opening: false }, 'nothing at first')
  input.draft = 'Use the new figures'
  h.value.notSent('  Use the new figures ', [])
  h.settle()
  eq(h.value.view.notSent?.text, 'Use the new figures', 'not sent: the line shows, the words trimmed')
  input.draft = 'Use the new figures, please'
  h.settle()
  eq(h.value.view.notSent, null, 'an edit ends it')
  input.draft = 'Use the new figures'
  h.settle()
  eq(h.value.view.notSent, null, '... for good (it does not come back)')
  h.value.notSent('Use the new figures', [])
  h.settle()
  const first = h.value.view.notSent?.token
  h.value.notSent('Use the new figures', [])
  h.settle()
  ok(h.value.view.notSent && h.value.view.notSent.token > first, 'not sent again: drawn again')
  h.value.notSent('   ', [])
  h.settle()
  ok(h.value.view.notSent, 'empty words change nothing')
  withNow(AT, () => h.value.templateSaved())
  h.settle()
  eq(h.value.view.templateSavedAt, AT, 'template saved: Maya\'s line')
  input.scopeKey = 's9'
  h.settle()
  deepEq(h.value.view, { notSent: null, templateSavedAt: null, opening: false }, 'another session: both go')
  input.scopeKey = 's1'
  h.settle()
  eq(h.value.view.templateSavedAt, null, '... and stay gone')
  // a new chat the page opens by itself
  let opened = 0
  const open = () => { opened++; input.scopeKey = 's2'; input.ready = false }
  const wrapped = h.value.wrapNewChat(open)
  withNow(AT, () => wrapped())
  eq(opened, 1, 'the page\'s own handler runs, once')
  withNow(AT + 1000, () => h.settle())
  eq(h.value.view.opening, true, 'the new chat says "Opening a new chat…"')
  input.ready = true
  withNow(AT + 2000, () => h.settle())
  eq(h.value.view.opening, true, 'the old socket still says ready: still opening')
  input.socketSessionId = 's2'
  withNow(AT + 3000, () => h.settle())
  eq(h.value.view.opening, false, 'connected to the new chat: gone')
  input.socketSessionId = 's1'; input.ready = false
  withNow(AT + 4000, () => h.settle())
  eq(h.value.view.opening, true, '(the socket drops again before 15 s)')
  const capTimer = timers.find(t => t.ms === 14000 + 50) // set at the first render after the new chat opened (1 s in): 14 s left, and a beat
  ok(capTimer, 'a timer for the 15 s cap')
  withNow(AT + 16000, () => { capTimer.cb(); h.settle() })
  eq(h.value.view.opening, false, 'never longer than 15 s')
  // the page's lines come into view when one appears (the thread scrolls by itself only for messages)
  const scrolled = [], hadDocument = 'document' in globalThis, savedDocument = globalThis.document
  globalThis.document = { querySelectorAll: selector => { scrolled.push(selector); return [{ scrollIntoView: () => scrolled.push('an older line') }, { scrollIntoView: options => scrolled.push(`the newest line, ${options?.block}`) }] } }
  try {
    const lv = { notSent: null, templateSavedAt: null, opening: false }
    const linesHook = runHook(comp.ChatV2MidCLines, () => ({ view: { ...lv }, studio: true }))
    deepEq(scrolled, [], 'no line drawn: nothing scrolled')
    lv.notSent = { text: 'Use the new figures', scopeKey: 's1', attachments: [], token: 4 }
    linesHook.settle()
    deepEq(scrolled, ['[data-cv2m-maya], [data-cv2m-not-sent], [data-cv2m-line]', 'the newest line, nearest'], 'not sent: the newest of the page\'s lines comes into view, only as far as needed')
    linesHook.settle()
    eq(scrolled.length, 2, '... once when it appears, not at every render')
    lv.opening = true
    linesHook.settle()
    eq(scrolled.length, 4, '"Opening a new chat…" comes into view too')
  } finally { if (hadDocument) globalThis.document = savedDocument; else delete globalThis.document }
  // U9: the directions keep their slide (the chat clean hook, with the switch on and off)
  for (const [env, stamped] of [[ON, 5], [{}, undefined], [SHELL, undefined]]) {
    const clean = hookLoad(CLEAN, env, o)
    const nIn = { enabled: true, sessionKey: 's1', narration: { active: true, buildId: 'b1', phase: 'paused', control: 'paused', slidesDone: 4, slideCount: 10 }, handlers: null }
    const notes = runHook(clean.useStudioChatCleanNotes, () => nIn)
    notes.value.addDirections('Use the Q3 actuals')
    notes.settle()
    const last = notes.value.notes[notes.value.notes.length - 1]
    eq(last.kind, 'directions', `env ${JSON.stringify(env)}: the directions are kept`)
    eq(last.from, stamped, `env ${JSON.stringify(env)}: their slide ${stamped ?? '(none: off)'}`)
  }
}

// ================================================================ 6. the Builder page
function pageSuite(o = {}) {
  const page = PAGE in o ? o[PAGE] : read(PAGE)
  const lines = page.split('\n')
  const mine = lines.filter(line => CHAT_V2_MID_C_MARKER_RE.test(line))
  eq(mine.length, 11, 'eleven marked lines')
  const after = (anchor, i = 0) => { const at = lines.findIndex(line => line === anchor); ok(at >= 0, `anchor: ${anchor.trim().slice(0, 80)}`); return lines[at + 1 + i] ?? '' }
  const before = anchor => { const at = lines.findIndex(line => line === anchor); ok(at > 0, `anchor: ${anchor.trim().slice(0, 80)}`); return lines[at - 1] }
  // the hook: once, right before handleSendMessage; its inputs are the page's own
  eq(before('  const handleSendMessage = useCallback(async ('), "  const chatV2MidC = useChatV2MidC({ scopeKey: currentSessionId || wsSessionId, draft: inputMessage, ready: isReady, socketSessionId: wsSessionId, readSessionId: () => session.currentSessionIdRef.current }) // CHAT-V2-MID-C: state only; its three handlers are reached only with the switch on", 'the hook, right before the send')
  eq((page.match(/useChatV2MidC\(/g) || []).length, 1, 'one hook call')
  // U4: in the not-connected branch, after connect(), before the toast; the toast stays for the switch off
  const notConnected = page.indexOf('      if (!isReady) {\n        if (!connecting) {\n          connect()\n        }\n')
  ok(notConnected > 0, 'the not-connected branch')
  const branch = page.slice(notConnected, page.indexOf('        return\n      }\n', notConnected))
  match(branch, /\n {8}if \(studioChatV2On\(\)\) \{ chatV2MidC\.notSent\(messageText, messageAttachments\); return \} \/\/ CHAT-V2-MID-C: U4[^\n]*\n {8}toast\(\{\n {10}title: connecting \? 'Director is reconnecting' : 'Reconnecting to Director',/, 'U4: the line instead of the toast, only with the switch')
  // U17: both "Template saved" toasts, only with the switch
  eq(after('    onTemplateIngestReady: () => {'), '      if (studioChatV2On()) { chatV2MidC.templateSaved(); return } // CHAT-V2-MID-C: U17, a Maya line in the thread instead of the toast', 'U17: the ingest-ready toast')
  eq(after('    onTemplateIngestReady: () => {', 1), '      toast({', '... before it')
  eq(before("              title: 'Template saved',"), '            toast({', 'the poll\'s toast')
  const poll = lines.findIndex(line => line === "              title: 'Template saved',")
  eq(lines[poll - 2], '            if (studioChatV2On()) { chatV2MidC.templateSaved(); return } // CHAT-V2-MID-C: U17, the Maya line instead of the toast', 'U17: the poll\'s toast')
  // U5: the notice
  eq(after('                    notice={staleErrorNotice ? null : transportNotice?.sessionId === (currentSessionId || wsSessionId) ? transportNotice : null}'), '                    {...((chatV2HideQuotaNotice(transportNotice) ? { notice: null } : {}) as { notice?: null })} // CHAT-V2-MID-C: U5, no "Director reported an error" for the refusal the out-of-credits window answers', 'U5: the notice dropped for the refusal, after the base expression')
  // the page's lines at the end of the thread, after slice B's card facts
  const facts = lines.findIndex(line => line.includes('<ChatV2CardFacts '))
  eq(lines[facts + 1], "                      {studioShell && studioChatV2On() ? <ChatV2MidCLines view={chatV2MidC.view} studio={studioShell} /> : null}{/* CHAT-V2-MID-C: the page's own lines at the end of the thread (U4 not sent, U17 template saved, U22 opening a new chat) */}", 'the lines right after the card facts, only with the switch')
  eq(lines[facts - 1].trim(), ')}', 'slice B\'s pins keep their distances')
  // U17: Cancel import
  const cancel = lines.findIndex(line => line === '                            onClick={handleCancelTemplateIngest}')
  eq(lines[cancel + 2], "                            {...((studioChatV2On() ? { className: undefined, 'data-cv2m-cancel-import': '' } : {}) as { className?: string })} // CHAT-V2-MID-C: U17, an outlined button", 'U17: Cancel import is an outlined button (its own class, only with the switch)')
  eq(lines[cancel + 4], '                            {studioChatV2On() ? <ChatV2CancelIcon /> : null}{/* CHAT-V2-MID-C */}', '... with its icon')
  eq(lines[cancel + 5], '                            Cancel import', '... and its words')
  // U22: the new-chat ref
  eq(after('  handleNewChatWrappedRef.current = handleNewChatWrapped'), '  if (studioChatV2On()) handleNewChatWrappedRef.current = chatV2MidC.wrapNewChat(handleNewChatWrapped) // CHAT-V2-MID-C: U22, a new chat the page opens by itself (Director\'s new_session, a blank start) says "Opening a new chat…" until it is connected', 'U22: the page\'s handler, wrapped, only with the switch')
  // the imports, at the end
  deepEq(lines.slice(-3, -1), [
    "import { ChatV2CancelIcon, ChatV2MidCLines, useChatV2MidC } from '@/components/builder/chat-v2/studio-chat-v2-mid-c' // CHAT-V2-MID-C (PK-2012-L slice C, NEXT_PUBLIC_STUDIO_CHAT_V2, default off): the page's own lines in the thread (not sent, template saved, opening a new chat)",
    "import { chatV2HideQuotaNotice } from '@/lib/studio-chat-v2-mid-c' // CHAT-V2-MID-C",
  ], 'two imports, at the end')
  // every line behind the switch; nothing sends, stores or calls a model
  for (const line of mine.filter(l => !l.startsWith('import ') && !l.includes('useChatV2MidC('))) ok(/studioChatV2On\(\)|chatV2HideQuotaNotice\(/.test(line), `behind the switch: ${line.trim().slice(0, 80)}`)
  for (const line of mine) nomatch(line, /sendMessage|sendControlMessage|\.send\(|fetch\(|WebSocket|persistence\.|localStorage|sessionStorage|setInputMessage/, `nothing sent or stored: ${line.trim().slice(0, 80)}`)
  // the handlers the older proofs compile from the raw page are the base's
  const base = baseSource(PAGE)
  if (base !== null) {
    const cut = (text, from, to) => { const a = text.indexOf(from); return text.slice(a, text.indexOf(to, a)) }
    for (const [from, to] of [['    onSessionDirective: (payload) => {', '    // NEXT_PUBLIC_CHAT_THEME_CHANGE'], ['  const handleNewChatWrapped = useCallback(() => {', '  handleNewChatWrappedRef.current = handleNewChatWrapped']])
      eq(cut(page, from, to), cut(base, from, to), `untouched: ${from.trim()}`)
  }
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
    else if (!sel.startsWith('@keyframes')) out.push({ sel, body, media })
    i = j
  }
  return out
}
const splitSelectors = sel => { const out = []; let depth = 0, cur = ''; for (const ch of sel) { if (ch === '(' || ch === '[') depth++; if (ch === ')' || ch === ']') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch } if (cur.trim()) out.push(cur.trim()); return out }
const decl = (rule, prop) => { const m = new RegExp(`(?:^|[;{\\s])${prop.replace(/-/g, '\\-')}\\s*:\\s*([^;]+)`).exec(rule?.body ?? ''); return m ? m[1].trim() : null }
const lum = hex => { const v = hex.replace('#', ''); const c = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const SCOPE = '[data-studio-workspace-content]:has(> [data-studio-chat-v2-header])'
function cssSuite(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseCss(css)
  const rule = (sel, media = null) => rules.find(r => r.sel === sel && r.media === media)
  ok(rules.length > 40, 'the stylesheet parsed')
  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(s.includes(SCOPE) || /^\[data-cv2m-[\w-]+(="[\w-]+")?\]/.test(s) || /^button\[data-cv2m-cancel-import\]/.test(s), `scoped to the switch: ${s}`)
  nomatch(css, /\b(gray|grey|black)\b(?!')|#000\b|#000000|purple|violet|slate-/i, 'no grey or black, no old purple')
  const light = rule(SCOPE), dark = rule(`.dark ${SCOPE}`)
  const L = prop => decl(light, prop), D = prop => decl(dark, prop)
  for (const [v, value] of [['--cv2m-ink', '#1d3236'], ['--cv2m-mute', '#56676a'], ['--cv2m-teal', '#2f6f72'], ['--cv2m-mint', '#eaf2f0'], ['--cv2m-line', '#dbe4e1'], ['--cv2m-soft', '#f6f8f7'], ['--cv2m-amber', '#7a4f00'], ['--cv2m-amber-bg', '#fbf3e4'], ['--cv2m-red', '#9c3329']])
    eq(L(v), value, `the design's palette: ${v}`)
  for (const [v, value] of [['--cv2m-ink', '#e2ebe8'], ['--cv2m-mute', '#a3b3b0'], ['--cv2m-mint', '#1d3634'], ['--cv2m-soft', '#212c2e'], ['--cv2m-card', '#222d30'], ['--cv2m-amber', '#f0c56a'], ['--cv2m-red', '#f2a49b']])
    eq(D(v), value, `dark: ${v} (slice A's thread palette)`)
  for (const [name, get] of [['light', L], ['dark', D]]) {
    const pairs = [['ink on card', '--cv2m-ink', '--cv2m-card'], ['ink on mint (your directions)', '--cv2m-ink', '--cv2m-mint'], ['ink on soft (the bars, the strip)', '--cv2m-ink', '--cv2m-soft'],
      ['muted on card (notes, times)', '--cv2m-mute', '--cv2m-card'], ['muted on soft (the bar\'s detail, the quiet line)', '--cv2m-mute', '--cv2m-soft'], ['muted on mint', '--cv2m-mute', '--cv2m-mint'],
      ['amber on amber (not applied, warnings)', '--cv2m-amber', '--cv2m-amber-bg'], ['red on card (not sent)', '--cv2m-red', '--cv2m-card']]
    for (const [what, fg, bg] of pairs) ok(contrast(get(fg), get(bg)) >= 4.5, `${name}: ${what} ${contrast(get(fg), get(bg)).toFixed(2)}:1 is at least 4.5:1`)
    ok(contrast(get('--cv2m-green'), get('--cv2m-card')) >= 3, `${name}: the green check at least 3:1 (an icon, always with words)`)
  }
  for (const main of ['#1d3236', '#223a3f']) ok(contrast(L('--cv2m-on-main'), main) >= 4.5, `Resume / Use brief words on the main colour ${main}`)
  ok(contrast(D('--cv2m-on-main'), D('--cv2m-main')) >= 4.5, 'dark: the main button\'s words')
  // colours only from the palette
  for (const r of rules.filter(r => r !== light && r !== dark)) nomatch(r.body, /#[0-9a-f]{3,8}\b|rgb\(/i, `no colour outside the palette: ${r.sel.slice(0, 80)}`)
  // 32 px buttons, 44 px to touch
  const P = `:root [data-studio-v4-shell="true"] ${SCOPE}`
  const resume = rule(`${P} [data-studio-chat-clean-bar] [data-studio-chat-clean-continue]`)
  eq(decl(resume, 'min-height'), '32px', 'Resume 32 px'); eq(decl(resume, 'background'), 'var(--cv2m-main)', 'Resume is the main button'); eq(decl(resume, 'border-radius'), '999px', 'a pill')
  eq(decl(rule(`${P} [data-studio-chat-clean-bar] [data-studio-chat-clean-continue]::after`), 'inset'), '-6px -2px', 'Resume: 44 px to touch')
  eq(decl(rule('button[data-cv2m-cancel-import]'), 'min-height'), '32px', 'Cancel import 32 px'); eq(decl(rule('button[data-cv2m-cancel-import]::after'), 'inset'), '-6px -2px', '... 44 px to touch')
  eq(decl(rule('button[data-cv2m-cancel-import]'), 'border'), '1px solid var(--cv2m-line2)', 'Cancel import outlined')
  eq(decl(rule(`${P} .studio-brief-handoff > button`), 'min-height'), '32px', 'brief buttons 32 px'); eq(decl(rule(`${P} .studio-brief-handoff > button::after`), 'inset'), '-6px -2px', '... 44 px to touch')
  eq(decl(rule(`${P} .studio-brief-handoff > button:first-of-type`), 'background'), 'var(--cv2m-main)', 'Use brief is the main button')
  eq(decl(rule(`${P} [data-studio-token-warning] button`), 'min-height'), '28px', 'Top up 28 px (the design\'s strip button)'); eq(decl(rule(`${P} [data-studio-token-warning] button::after`), 'inset'), '-8px -2px', '... 44 px to touch')
  eq(decl(rule(`${P} [data-studio-token-warning] button`), 'background'), 'var(--cv2m-card)', 'Top up outlined, not purple')
  // the design's shapes
  const dir = rule('[data-cv2m-directions] > [data-cv2m-bubble]')
  eq(decl(dir, 'border-radius'), '16px 16px 4px 16px', 'your directions: your bubble'); eq(decl(dir, 'background'), 'var(--cv2m-mint)', 'mint')
  eq(decl(rule('[data-cv2m-note="not_applied"]'), 'background'), 'var(--cv2m-amber-bg)', 'not applied: amber')
  eq(decl(rule(`${P} [data-studio-strawman-chat-line]`), 'padding'), '9px 14px', 'the quiet line: 9 px 14 px'); eq(decl(rule(`${P} [data-studio-strawman-chat-line]`), 'font-size'), '13px', '13 px')
  eq(decl(rule(`${P} [data-studio-strawman-chat-line] > span[aria-hidden="true"]:not([data-studio-strawman-chat-elapsed]):not(:first-child)`), 'display'), 'none', 'one spinner, not three dots')
  eq(decl(rule(`${P} [data-studio-chat-clean-bar]`), 'background'), 'var(--cv2m-soft)', 'the held bar: a soft band')
  eq(decl(rule(`${P} [data-studio-speed-echo] > div:first-child > p:nth-child(2)`), 'border-radius'), '16px 16px 4px 16px', 'your sending bubble')
  eq(decl(rule(`${P} [data-studio-speed-echo="failed"] [data-studio-speed-echo-part="status"]`), 'color'), 'var(--cv2m-red)', 'not sent: red words')
  eq(decl(rule(`${P} [data-studio-speed-echo] > div:first-child > p:first-child`), 'display'), 'none', 'no "You" label')
  eq(decl(rule('[data-cv2m-import-slides]'), 'grid-template-columns'), 'repeat(3, minmax(0, 1fr))', 'three slides a row'); eq(decl(rule('[data-cv2m-import-slides]', '@media (max-width: 480px)'), 'grid-template-columns'), 'repeat(2, minmax(0, 1fr))', 'two on a phone')
  eq(decl(rule(`${P} [data-studio-token-warning]`), 'background'), 'var(--cv2m-soft)', 'the limit strip: quiet')
  for (const r of rules) for (const prop of ['font-size']) { const v = decl(r, prop); if (v) ok(parseFloat(v) >= 12, `text 12 px or more: ${r.sel.slice(-60)} ${v}`) }
  // motion off when asked; focus visible
  const reduced = rules.filter(r => r.media === '@media (prefers-reduced-motion: reduce)')
  ok(reduced.some(r => r.sel === '[data-cv2m-spin]' && decl(r, 'animation') === 'none'), 'the spinner stops when motion is off')
  ok(reduced.some(r => r.sel.includes('[data-studio-strawman-chat-line]') && r.sel.includes('[data-studio-speed-echo-part="status"]::before') && decl(r, 'animation') === 'none'), 'the drawn spinners too')
  ok(rules.some(r => r.sel.includes(':focus-visible') && decl(r, 'outline') === '2px solid var(--cv2m-ring)'), 'a focus ring on every button')
  nomatch(css, /:hover\s*\{[^}]*(display|visibility|opacity)\s*:/, 'nothing shown only on hover')
}

// ================================================================ 8. names
function namesSuite(o = {}) {
  const NAME = /data-cv2m-[a-z0-9-]+/g
  const mine = new Set([COMP, CSS, CLEAN, PAGE].flatMap(rel => [...((rel in o ? o[rel] : read(rel)).matchAll(NAME))].map(m => m[0])))
  ok(mine.size > 20, 'this change\'s names were read')
  const dir = 'components/builder/chat-v2'
  for (const f of fs.readdirSync(path.join(repoRoot, dir)).filter(f => !f.startsWith('studio-chat-v2-mid-c.'))) {
    const rel = `${dir}/${f}`, text = rel in o ? o[rel] : read(rel)
    deepEq([...mine].filter(n => new RegExp(n + '(?![a-z0-9-])').test(text)), [], `${rel} uses none of this change's names`)
  }
  for (const rel of [COMP, CSS]) nomatch(rel in o ? o[rel] : read(rel), /data-studio-chat-v2-(?!header\])/, `${rel}: none of K's or slice A's names (K's top bar only as the scope)`)
  for (const rel of [COMP, CSS, CLEAN]) nomatch(rel in o ? o[rel] : read(rel), /data-cv2-|data-chat-v2-mid-/, `${rel}: none of slice B's or D's names`)
  for (const rel of [COMP, LIB]) nomatch(rel in o ? o[rel] : read(rel), /\bfetch\(|WebSocket|localStorage|sessionStorage|sendMessage|\.send\(/, `${rel}: nothing sent or stored`)
}

// ================================================================ secrets in the added lines
function secretSuite() {
  const added = []
  for (const rel of CHAT_V2_MID_C_NEW_FILES) added.push(...read(rel).split('\n'))
  for (const rel of [...CHAT_V2_MID_C_FILES, ...CHAT_V2_MID_C_PIN_FILES]) added.push(...read(rel).split('\n').filter(line => CHAT_V2_MID_C_MARKER_RE.test(line)))
  ok(added.length > 300, 'the added lines were read')
  const shapes = [/\bsk-[A-Za-z0-9]{16,}/, /AKIA[0-9A-Z]{16}/, /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/, /-{5}BEGIN [A-Z ]*PRIVATE KEY/, /\b(api[_-]?key|secret|password|token)\s*[:=]\s*['"][^'"\s]{12,}/i, /https?:\/\/[^\s'"]*(railway\.app|supabase\.co)/]
  for (const line of added) for (const shape of shapes) nomatch(line, shape, 'no secret-shaped text')
}

// ================================================================ run
identitySuite()
cleanLibSuite()
libSuite()
markupSuite()
hookSuite()
pageSuite()
cssSuite(read(CSS))
namesSuite()
secretSuite()
deepEq(refused, [], 'nothing fetched, no socket opened')

// ================================================================ 9. mutants
const killedBy = (suite, overrides) => { counting = false; try { const r = suite(overrides); if (r && typeof r.then === 'function') throw new Error('async suite'); return false } catch { return true } finally { counting = true } }
let killed = 0
const mutants = [
  [CLEAN_LIB, "...(CHAT_CLEAN_V2_ON ? { continueLabel: 'Resume',", "...(true ? { continueLabel: 'Resume',", 'Resume with the switch off', cleanLibSuite],
  [CLEAN_LIB, "{ continueLabel: 'Resume',", "{ continueLabel: 'Continue',", 'Continue with the switch on', cleanLibSuite],
  [CLEAN_LIB, 'hint: `Enter sends these directions with Resume, from slide ${from}.`', 'hint: `Enter sends these directions with Resume, from slide ${from + 1}.`', 'the hint names the wrong slide', cleanLibSuite],
  [CLEAN_LIB, '...(CHAT_CLEAN_V2_ON && input.controlEnabled ? { hint:', '...(CHAT_CLEAN_V2_ON ? { hint:', 'the Enter hint without build control', cleanLibSuite],
  [CLEAN_LIB, "process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' // CHAT-V2-MID-C\nexport const CHAT_CLEAN_WORDS", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' // CHAT-V2-MID-C\nexport const CHAT_CLEAN_WORDS", 'the switch without the Studio shell', cleanLibSuite],
  [CLEAN_LIB, "last.kind === 'directions' && !('from' in last)", "!('from' in last)", 'any note stamped', cleanLibSuite],
  [CLEAN_LIB, '`Directions from slide ${from}`', '`Directions from ${from}`', 'the label\'s words', cleanLibSuite],
  [LIB, "if (!on || !screens || !notice || notice.type !== 'error') return false", "if (!on || !notice) return false", 'the notice dropped without the window', libSuite],
  [LIB, 'return refusalKind(notice.code) !== null', 'return true', 'every error notice dropped', libSuite],
  [LIB, "if ((context.scopeKey ?? null) !== notSent.scopeKey) return false", '', 'not sent follows you to another chat', libSuite],
  [LIB, 'if (context.ready && (context.socketSessionId ?? null) === opening.sessionId) return false', 'if (context.ready) return false', 'the old socket ends "Opening"', libSuite],
  [LIB, 'return context.now - opening.at < CHAT_V2_OPENING_MAX_MS', 'return true', '"Opening" for ever', libSuite],
  [LIB, 'return `${pct}% match`', 'return `${pct}%`', 'no "match"', libSuite],
  [CLEAN, "  if (CHAT_CLEAN_V2_NOTES && shown.length > 0) return", "  if (shown.length > 0 && CHAT_CLEAN_V2_NOTES !== undefined) return", 'the new notes with the switch off', markupSuite],
  [CLEAN, "{label ? <p data-cv2m-label=\"\">{label}</p> : null}", '', 'no "Directions from slide N"', markupSuite],
  [CLEAN, "<p data-cv2m-note={note.kind} role={note.kind === 'not_applied' ? 'note' : undefined}><ChatV2NoteIcon kind={note.kind} />", "<p data-cv2m-note={note.kind} role={note.kind === 'not_applied' ? 'note' : undefined}><ChatV2NoteIcon kind={note.kind} />{note.kind === 'not_applied' ? <button type=\"button\">Rebuild with these directions</button> : null}", 'a Rebuild button on the note', markupSuite],
  [CLEAN, "  if (kind === 'stopped') return <Square {...props} />", "  if (kind === 'stopped') return <Square {...props} fill=\"currentColor\" />", 'a filled icon', markupSuite],
  [CLEAN, "{ const held = latestRef.current.narration, from = chatCleanDirectionsFrom(held.slidesDone, held.slideCount);", "{ const held = latestRef.current.narration, from = held.slidesDone;", 'the directions name a built slide', hookSuite],
  [ORDER, "  if (CHAT_CLEAN_V2_NOTES) return <ChatV2CleanNotes notes={notes} />", '', 'the old notes between rows with the switch on', markupSuite],
  [REVIEW, '  if (studioChatV2On()) return <ChatV2ImportedSlides slides={slides} />', '', 'the old review card with the switch on', markupSuite],
  [COMP, "{match ? <span>{match}</span> : null}", "<span>{match ?? '0% match'}</span>", 'a match without a score', markupSuite],
  [COMP, "warnings.filter(w => typeof w === \"string\" && w)", 'warnings', 'empty warnings drawn', markupSuite],
  [COMP, 'useEffect(() => { if (notSent && !notSentShows) setNotSent(null) }, [notSent, notSentShows])', '', '"Not sent" comes back with the words', hookSuite],
  [COMP, 'useEffect(() => { if (saved && !savedShows) setSaved(null) }, [saved, savedShows])', '', 'the saved line comes back to the chat', hookSuite],
  [COMP, '    open()\n', '', 'the page\'s new chat never opens', hookSuite],
  [COMP, '    lines[lines.length - 1]?.scrollIntoView({ block: "nearest" })\n', '', 'a new line left out of view', hookSuite],
  [COMP, '    lines[lines.length - 1]?.scrollIntoView({ block: "nearest" })', '    lines[0]?.scrollIntoView({ block: "nearest" })', 'an older line brought into view', hookSuite],
  [COMP, 'rootProps={{ "data-cv2m-not-sent": "" }}', 'rootProps={{}}', 'the not-sent bubble unmarked', markupSuite],
  [PAGE, "        if (studioChatV2On()) { chatV2MidC.notSent(messageText, messageAttachments); return }", "        chatV2MidC.notSent(messageText, messageAttachments)", 'the line with the switch off (and the toast too)', pageSuite],
  [PAGE, "      if (studioChatV2On()) { chatV2MidC.templateSaved(); return } // CHAT-V2-MID-C: U17, a Maya line in the thread instead of the toast\n", '', 'the ingest toast kept', pageSuite],
  [PAGE, "{...((chatV2HideQuotaNotice(transportNotice) ? { notice: null } : {}) as { notice?: null })}", "{...({ notice: null } as { notice?: null })}", 'every notice dropped', pageSuite],
  [PAGE, "  if (studioChatV2On()) handleNewChatWrappedRef.current = chatV2MidC.wrapNewChat(handleNewChatWrapped)", "  handleNewChatWrappedRef.current = chatV2MidC.wrapNewChat(handleNewChatWrapped)", 'the wrap with the switch off', pageSuite],
  [PAGE, '    onSessionDirective: (payload) => {\n      if (payload.directive !== \'new_session\') return\n', '    onSessionDirective: (payload) => {\n      if (payload.directive !== \'new_session\') return\n      if (studioChatV2On()) chatV2MidC.wrapNewChat(() => {})() // CHAT-V2-MID-C\n', 'the directive handler edited', pageSuite],
  [PAGE, "                      {studioShell && studioChatV2On() ? <ChatV2MidCLines", "                      {studioShell ? <ChatV2MidCLines", 'the lines with the switch off', pageSuite],
  [PAGE, "          title: connecting ? 'Director is reconnecting'", "          title: connecting ? 'Maya is reconnecting'", 'a base line edited', identitySuite],
  [REGISTRY, "  (await import('./studio-chat-v2-mid-c-strip.mjs')).stripChatV2MidC, // LATER-CHANGE: DECK-1, PK-2012-L slice C", "  // (await import('./studio-chat-v2-mid-c-strip.mjs')).stripChatV2MidC, // LATER-CHANGE: DECK-1, PK-2012-L slice C", 'the strip not registered', identitySuite],
  ['scripts/test-studio-chat-v2-mid-b.mjs', "    const now = stripChatV2MidC(rel, text(rel)), base = baseSource(rel) // CHAT-V2-MID-C", "    const now = stripChatV2MidC(rel, text(rel)).trim(), base = baseSource(rel) // CHAT-V2-MID-C", 'a taught line changed beyond its rewrite', identitySuite],
  [COMP, 'data-cv2m-import=""', 'data-cv2-card=""', "slice B's card name", namesSuite],
]
for (const [file, from, to, name, suite] of mutants) {
  if (['a base line edited', 'the strip not registered', 'a taught line changed beyond its rewrite', 'the new notes with the switch off', 'the old notes between rows with the switch on', 'the old review card with the switch on', 'the directive handler edited'].includes(name) && !haveBase) { console.log(`(no base commit in this clone: the mutant "${name}" is skipped)`); continue }
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
const cssMutants = [
  ['--cv2m-mute: #56676a;', '--cv2m-mute: #7b8b88;', 'muted text below 4.5:1'],
  ['--cv2m-amber: #f0c56a;', '--cv2m-amber: #7a4f00;', 'dark amber unreadable'],
  ['[data-cv2m-notes] { display: flex;', 'div { display: flex;', 'an unscoped selector'],
  ['  [data-cv2m-spin] { animation: none; }\n', '', 'spinning under reduced motion'],
  ['button[data-cv2m-cancel-import]::after { content: ""; position: absolute; inset: -6px -2px; }', '', 'no 44 px touch area'],
  ['background: var(--cv2m-card); color: var(--cv2m-ink);\n  font-size: 12.5px; line-height: 18px; font-weight: 600;', 'background: #7c3aed; color: var(--cv2m-ink);\n  font-size: 12.5px; line-height: 18px; font-weight: 600;', 'a purple Top up'],
  ['border-radius: 16px 16px 4px 16px; background: var(--cv2m-mint); color: var(--cv2m-ink);\n  font-size: 14px;', 'border-radius: 12px; background: var(--cv2m-mint); color: var(--cv2m-ink);\n  font-size: 14px;', 'a round directions bubble'],
  ['[data-studio-strawman-chat-line] > span[aria-hidden="true"]:not([data-studio-strawman-chat-elapsed]):not(:first-child) { display: none; }', '[data-studio-strawman-chat-line] > span[aria-hidden="true"]:not([data-studio-strawman-chat-elapsed]):not(:first-child) { display: inline; }', 'three dots and a spinner'],
  ['[data-cv2m-directions] > [data-cv2m-label], [data-cv2m-directions] > time { margin: 0; color: var(--cv2m-mute); font-size: 12px;', '[data-cv2m-directions] > [data-cv2m-label], [data-cv2m-directions] > time { margin: 0; color: var(--cv2m-mute); font-size: 10px;', 'a 10 px label'],
]
const css = read(CSS)
for (const [from, to, name] of cssMutants) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(killedBy(cssSuite, css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2 mid C: ok (${checks} checks, ${killed} mutants caught)`)
