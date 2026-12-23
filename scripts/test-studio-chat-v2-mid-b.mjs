// PK-2012-L slice B (DECK-1, 21 Dec 2026): the cards in the Studio chat thread, behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, Studio shell only).
//
// Run: node scripts/test-studio-chat-v2-mid-b.mjs   (plain node: transpile + vm + react-dom/server and a small hook runner, no network, no browser, no env)
//   STUDIO_CHAT_V2_MID_B_BASE=<commit> overrides the commit the switch-off identity is checked against (default acadd540, the uat head this is rebased on).
//
// Proven on the REAL files:
//   1. switch off: every existing file is its base text byte for byte once the marked lines come out; every added line is marked; the base has no marker; K's marker and this one never match each other;
//   2. switch off (unset, "false", "TRUE") or outside the shell: the seven existing cards render the same markup as their base source, prop set by prop set;
//   3. the pure rules: main first, three then More, the agent heading (Medium; High / Extra High only while live, else "Medium build"; else "Agent build"), the recovery line, the icons, the voice rule;
//   4. the speed facts: latched at send, handed to the next run, kept after the level goes back to Auto, nothing after a reload;
//   5. switch on, drawn and clicked: the ask card (pills, Recommended as a star icon and the word, free text, Send answers n/m, questions one at a time, the main action first, three then More,
//      the call's sheet untouched), the agent cards (estimate with Stop only, run card, amber spending check, research offer with Stop here, red failure with Keep what is built first), Undo's five
//      states, the whole-deck change, the job cards, the recovery card, "Message not sent"; every handler is the one handed in;
//   6. the page line, the voice line (R10) and the registry;
//   7. the CSS: every selector scoped to the switch's markers, light and dark tokens, text at 4.5:1, 32 px buttons with a 44 px touch area, no hover-only content, reduced motion;
//   8. mutants: each load-bearing line, changed, is caught.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripChatV2L2 } from './studio-chat-v2-l2-strip.mjs' // PK-2012-L2: the lines PK's rulings changed in slice D's test come back first
import { stripChatV2FixM } from './studio-chat-v2-fix-m-strip.mjs' // CHAT-V2-FIX-M (PK-2012-P slice M): the lines slice M changed in slice D's test come back first too
import { stripChatV2FixK2 } from './studio-chat-v2-fix-k2-strip.mjs' // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_MID_B_BASE || 'acadd540'
const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null } }

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const LIB = 'lib/studio-chat-v2-cards.ts'
const PARTS = 'components/builder/chat-v2/studio-chat-v2-card-parts.tsx'
const FACTS = 'components/builder/chat-v2/studio-chat-v2-card-facts.tsx'
const ASK = 'components/builder/chat-v2/studio-chat-v2-question-card.tsx'
const AGENT = 'components/builder/chat-v2/studio-chat-v2-agent-cards.tsx'
const CARDS = 'components/builder/chat-v2/studio-chat-v2-cards.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2-cards.css'
const HOST = 'components/builder/chat-v2/studio-chat-v2-card-host.tsx'
const QC = 'components/builder/chat/question-card.tsx'
const ARC = 'components/builder/agent-mode/agent-run-cards.tsx'
const UNDO = 'components/builder/chat/studio-undo-chip.tsx'
const BULK = 'components/builder/chat/studio-bulk-edit-card.tsx'
const JOBS = 'components/builder/chat/studio-job-ledger-card.tsx'
const RECOVERY = 'components/builder/chat/studio-recovery-card.tsx'
const BLOCKED = 'components/builder/studio-blocked-send-notice.tsx'
const VOICE = 'lib/studio-voice-call-controller.ts'
const PAGE = 'app/builder/page.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

const strip = await import('./studio-chat-v2-mid-b-strip.mjs')
const { stripChatV2MidB, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_B_FILES, CHAT_V2_MID_B_PIN_FILES, CHAT_V2_MID_B_PIN_REWRITES, CHAT_V2_MID_B_NEW_FILES } = strip
const { CHAT_V2_MARKER_RE } = await import('./studio-chat-v2-strip.mjs')
const { stripChatV2MidC } = await import('./studio-chat-v2-mid-c-strip.mjs') // CHAT-V2-MID-C (PK-2012-L slice C): slice C adds marked lines to the Builder page, two registry lines and one package.json line

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports; lucide and react-dom stubbed; env, document and window handed in)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', ''].map(ext => rel + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? rel
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size, 'data-stroke': props.strokeWidth, 'aria-hidden': props['aria-hidden'] ? 'true' : undefined, 'data-cv2-spin': props['data-cv2-spin'] }) }, { displayName: name })
} })
const PORTAL = Symbol('portal')
const fakeDocument = { addEventListener() {}, removeEventListener() {}, body: {} }
const fakeWindow = { innerHeight: 900, innerWidth: 1440, phone: false, matchMedia: () => ({ matches: fakeWindow.phone }) }
const fakeElement = () => ({ getBoundingClientRect: () => ({ left: 120, right: 200, top: 400, bottom: 432, width: 80, height: 32 }), focus() {}, scrollIntoView() {}, contains: () => false, querySelector: () => null })
const raf = fn => { fn(); return 1 }
function makeLoader(reactImpl, browser = false) {
  const cache = new Map()
  return function load(rel, env = {}, overrides = {}) {
    const key = rel + '\0' + JSON.stringify(env) + '\0' + Object.entries(overrides).map(([k, v]) => k + ':' + v.length + ':' + v.slice(-80)).join(',')
    if (cache.has(key)) return cache.get(key).exports
    const module = { exports: {} }
    cache.set(key, module)
    const require = id => {
      if (id === 'react') return reactImpl
      if (id === 'react/jsx-runtime') return jsxRuntime
      if (id === 'lucide-react') return lucideStub
      if (id === 'react-dom') return { createPortal: children => jsxRuntime.jsx(PORTAL, { children }) }
      if (id === '@/components/ui/button') return { Button: ({ variant, size, ...props }) => jsxRuntime.jsx('button', props) }
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) throw new Error(`unexpected import ${id} from ${rel}`)
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', 'document', 'window', 'requestAnimationFrame', 'cancelAnimationFrame', compile(text, rel))(module, module.exports, require, { env }, browser ? fakeDocument : undefined, browser ? fakeWindow : undefined, raf, () => {})
    return module.exports
  }
}
const ssrLoad = makeLoader(React)
const ON = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_AGENT_MODE: 'true' }
const OFF_ENVS = [
  { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_AGENT_MODE: 'true' },
  { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'false', NEXT_PUBLIC_AGENT_MODE: 'true' },
  { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE', NEXT_PUBLIC_AGENT_MODE: 'true' },
  { NEXT_PUBLIC_STUDIO_V4_SHELL: 'false', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_AGENT_MODE: 'true' },
]

// ---------------------------------------------------------------- a small hook runner: expands a tree with real hook semantics, so the test can click it
const H = { inst: null, effects: [], dirty: false, store: new Map() }
const fakeReact = {
  ...React,
  useState(initial) {
    const inst = H.inst, slot = (inst.slots[inst.cursor] ??= { value: typeof initial === 'function' ? initial() : initial }); inst.cursor++
    return [slot.value, value => { const next = typeof value === 'function' ? value(slot.value) : value; if (!Object.is(next, slot.value)) { slot.value = next; H.dirty = true } }]
  },
  useRef(initial) { const inst = H.inst, slot = (inst.slots[inst.cursor] ??= { current: initial }); inst.cursor++; return slot },
  useMemo(fn, deps) {
    const inst = H.inst, slot = (inst.slots[inst.cursor] ??= { deps: null, value: undefined }); inst.cursor++
    if (!slot.deps || deps.some((v, i) => !Object.is(v, slot.deps[i]))) { slot.value = fn(); slot.deps = deps }
    return slot.value
  },
  useCallback(fn, deps) { return fakeReact.useMemo(() => fn, deps) },
  useId() { const inst = H.inst, slot = (inst.slots[inst.cursor] ??= { id: `id-${H.store.size}-${inst.cursor}` }); inst.cursor++; return slot.id },
  useEffect(fn, deps) {
    const inst = H.inst, slot = (inst.slots[inst.cursor] ??= { deps: null, cleanup: undefined }); inst.cursor++
    if (!slot.deps || !deps || deps.some((v, i) => !Object.is(v, slot.deps[i]))) { slot.deps = deps; H.effects.push(() => { if (typeof slot.cleanup === 'function') slot.cleanup(); slot.cleanup = fn() }) }
  },
  useSyncExternalStore(subscribe, get) {
    const inst = H.inst, slot = (inst.slots[inst.cursor] ??= { unsub: subscribe(() => { H.dirty = true }) }); inst.cursor++
    void slot
    return get()
  },
}
const browserLoad = makeLoader(fakeReact, true)
function expand(node, pathKey) {
  if (node === null || node === undefined || typeof node === 'boolean') return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map((child, i) => expand(child, `${pathKey}.${child?.key ?? i}`))
  const { type, props } = node
  if (typeof type === 'function') {
    const key = `${pathKey}/${type.name}`
    const inst = H.store.get(key) ?? { slots: [] }
    H.store.set(key, inst)
    const outer = H.inst
    H.inst = inst; inst.cursor = 0
    const out = type(props)
    H.inst = outer
    return expand(out, key)
  }
  if (props.ref && typeof props.ref === 'object' && props.ref.current == null) props.ref.current = fakeElement()
  const children = expand(props.children, `${pathKey}>${typeof type === 'string' ? type : 'f'}`)
  if (type === React.Fragment || type === PORTAL) return { type: type === PORTAL ? 'portal' : 'fragment', props: {}, children }
  return { type, props, children }
}
function mount(element) {
  H.store = new Map()
  const app = { tree: null }
  app.render = () => {
    for (let round = 0; round < 20; round++) {
      H.dirty = false; H.effects = []
      app.tree = expand(element, 'root')
      const effects = H.effects; H.effects = []
      effects.forEach(run => run())
      if (!H.dirty) return app
    }
    throw new Error('render loop')
  }
  app.rerender = next => { if (next) element = next; return app.render() }
  return app.render()
}
const flat = tree => (tree === null ? [] : typeof tree === 'string' ? [] : Array.isArray(tree) ? tree.flatMap(flat) : [tree, ...flat(tree.children)])
const textOf = tree => (tree === null ? '' : typeof tree === 'string' ? tree : Array.isArray(tree) ? tree.map(textOf).join('') : textOf(tree.children))
const all = (app, pred) => flat(app.tree).filter(pred)
const one = (app, pred, what) => { const found = all(app, pred); if (found.length !== 1) throw new Error(`expected one ${what}, found ${found.length}`); return found[0] }
const byAttr = (name, value) => node => node.props && (value === undefined ? node.props[name] !== undefined : node.props[name] === value)
const click = (app, node) => { node.props.onClick(); return app.rerender() }
const buttons = app => all(app, node => node.type === 'button')
const labels = app => buttons(app).map(button => textOf(button).trim())

// ---------------------------------------------------------------- fixtures
const A = (label, value, primary = false, requires_input = false) => ({ label, value, primary, requires_input })
const QSET = { id: 'qs', intro: 'A few quick questions:', questions: [
  { id: 'q1', text: 'Who is it for?', allow_free_text: true, suggestions: [{ label: 'Store managers', recommended: true }, { label: 'Regional leads', recommended: false }] },
  { id: 'q2', text: 'How long?', allow_free_text: false, suggestions: [{ label: '10 minutes', recommended: true }, { label: '20 minutes', recommended: false }] },
] }
const ASK_PROPS = {
  outline: { promptText: 'Does this structure work for you?', actions: [A('Make some changes', 'request_refinement'), A('Looks perfect!', 'accept_strawman', true)], messageId: 'm-outline', studio: true },
  plan: { promptText: 'Shall I build it?', actions: [A("I'd like to make changes", 'reject_plan'), A("Yes, let's build it!", 'accept_plan', true)], messageId: 'm-plan', studio: true },
  many: { promptText: 'What next?', actions: [A('One', 'v1'), A('Two', 'v2'), A('Three', 'v3', true), A('Four', 'v4'), A('Five', 'v5', false, true)], messageId: 'm-many', studio: true },
  questions: { promptText: 'x', actions: [A('Skip — use sensible defaults', 'skip_questions')], messageId: 'm-q', studio: true, questionSet: QSET, structuredEnabled: true },
  classic: { promptText: 'Classic?', actions: [A('Yes', 'yes', true), A('No', 'no')], messageId: 'm-classic', studio: false },
  none: { promptText: 'Only words', actions: [], messageId: 'm-none', studio: true },
}
const RUN = 'run-1'
const AGENT_STATES = {
  estimate: { runId: RUN, status: 'estimate', estimate: { credits: 470, expiresAt: null, answered: null }, capCredits: 600, usedCredits: 0, steps: [], pending: null, failure: null, doneSlides: null },
  running: { runId: RUN, status: 'running', estimate: null, capCredits: 600, usedCredits: 340, steps: [{ n: 1, label: 'Read your files', stepState: 'done' }, { n: 2, label: 'Writing slide 4', stepState: 'running' }], pending: null, failure: null, doneSlides: null },
  paused: { runId: RUN, status: 'paused', estimate: null, capCredits: 600, usedCredits: 340, steps: [], pending: null, failure: null, doneSlides: null },
  stopped: { runId: RUN, status: 'stopped', estimate: null, capCredits: 600, usedCredits: 340, steps: [], pending: null, failure: null, doneSlides: null },
  checkpoint: { runId: RUN, status: 'running', estimate: null, capCredits: 600, usedCredits: 490, steps: [], pending: { kind: 'checkpoint', usedCredits: 490, moreCredits: 110, capCredits: 600, answered: null }, failure: null, doneSlides: null },
  research: { runId: RUN, status: 'running', estimate: null, capCredits: 600, usedCredits: 200, steps: [], pending: { kind: 'research_offer', slides: [4, 7], estCredits: 40, answered: null }, failure: null, doneSlides: null },
  failed: { runId: RUN, status: 'failed', estimate: null, capCredits: 600, usedCredits: 520, steps: [], pending: null, failure: { step: 7, reason: 'Something went wrong.', chargedCredits: 520, creditedBackCredits: 80, slidesKept: 6, fallbackCredits: 80, answered: null }, doneSlides: null },
  failedNoOffer: { runId: RUN, status: 'failed', estimate: null, capCredits: 600, usedCredits: 520, steps: [], pending: null, failure: { step: null, reason: 'Something went wrong.', chargedCredits: 0, creditedBackCredits: 0, slidesKept: null, fallbackCredits: null, answered: null }, doneSlides: null },
  done: { runId: RUN, status: 'done', estimate: null, capCredits: 600, usedCredits: 560, steps: [{ n: 1, label: 'Done', stepState: 'done' }], pending: null, failure: null, doneSlides: 8 },
  idle: { runId: null, status: 'idle', estimate: null, capCredits: null, usedCredits: 0, steps: [], pending: null, failure: null, doneSlides: null },
}
const CHANGE = { changeId: 'ch-1', label: 'Shorter titles' }
const UNDO_STATES = { idle: { phase: 'idle' }, pending: { phase: 'pending' }, restored: { phase: 'restored' }, failed: { phase: 'failed', reason: 'busy' }, superseded: { phase: 'superseded' } }
const undoStore = phase => ({ changeFor: () => ({ change: CHANGE, state: UNDO_STATES[phase] }), expirePending() {}, subscribe: () => () => {}, version: () => 1, bulk: () => null })
const BULK_MODEL = { bulkId: 'b-1', instruction: 'Make every title shorter', slideIndexes: [0, 1, 2], slideIds: ['s1', 's2', 's3'], slideCount: 3, estimateLabel: 'about 30 credits', estimateUsd: 0.4, confirm: { label: 'Change 3 slides', value: 'confirm_bulk_edit:b-1' }, cancel: { label: 'Cancel', value: 'cancel_bulk_edit:b-1' } }
const bulkStore = withReceipts => ({
  changeFor: () => null, expirePending() {}, subscribe: () => () => {}, version: () => 1,
  bulk: () => (withReceipts ? { receipts: { 0: { status: 'done', slideId: 's1', reason: null }, 1: { status: 'failed', slideId: 's2', reason: 'refine_failed' }, 2: { status: 'skipped', slideId: 's3', reason: null } }, summary: { done: 1, failed: 1, skipped: 1, total: 3 }, titles: ['Why summer', 'Pilot', 'Forecast'] } : null),
})
const JOB_CARDS = [
  { jobId: 'j1', kind: 'slide_compose', state: 'timed_out', title: 'Slide 4 ran out of time', body: 'It may still have gone through. Check slide 4 before you try again.', retry: 'ready', directiveId: null },
  { jobId: 'j2', kind: 'export', state: 'failed', title: 'The download didn\'t finish', body: '', retry: 'waiting', directiveId: null },
  { jobId: 'j3', kind: 'theme', state: 'failed', title: 'The theme change didn\'t finish', body: 'Something it relies on had a problem.', retry: 'none', directiveId: null },
]
const jobStore = (cards, log) => ({ version: () => 1, subscribe: () => () => {}, ledger: () => ({ cards }), retry: (s, id) => log.push(['retry', s, id]), dismiss: (s, id) => log.push(['dismiss', s, id]) })
const RECOVERY_CARDS = { resend: { kind: 'resend', title: "Your last message didn't go through", body: 'Your slides are safe. Send it again from the message box when Director is connected.' }, offline: { kind: 'offline', title: "You're offline", body: 'Your slides are safe. Director reconnects on its own when your internet is back.' }, lost: { kind: 'lost', title: "Director couldn't reconnect", body: 'Your slides are safe. Send a message from the message box to reconnect.' }, error: { kind: 'error', title: 'Something interrupted Director', body: 'Your slides are safe. Try again from the message box, or ask for something different.' } }
const NOTICES = { upload_pending: { id: 3, kind: 'upload_pending', title: 'Message not sent', text: "Your message wasn't sent because q3.pdf is still uploading. Your text is still in the box. Send again when the upload finishes." }, quota: { id: 4, kind: 'quota', title: 'Message not sent', text: 'This account has no build quota left on its plan.' }, upload_failed: { id: 5, kind: 'upload_failed', title: 'Answers not sent', text: "Your answers weren't sent because q3.pdf couldn't be uploaded." } }

// ================================================================ 1. switch-off identity of every existing file
function identitySuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  for (const rel of [...CHAT_V2_MID_B_FILES, ...CHAT_V2_MID_B_PIN_FILES, REGISTRY, 'package.json']) {
    const now = stripChatV2MidC(rel, text(rel)), base = baseSource(rel) // CHAT-V2-MID-C (PK-2012-L slice C): slice C's page, registry and package.json lines come out first
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_MID_B_MARKER_RE, `the base ${rel} has no CHAT-V2-MID-B marker`)
    eq(stripChatV2MidB(rel, stripChatV2L2(rel, stripChatV2FixM(rel, now))), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`) // CHAT-V2-FIX-M (PK-2012-P slice M)
    // pure insertions: every line not in the base is marked (or one of the registry / package.json lines), and the base lines are all there in order
    let unwrapped = stripChatV2L2(rel, stripChatV2FixM(rel, now)) // CHAT-V2-FIX-M (PK-2012-P slice M)
    for (const [has, was] of CHAT_V2_MID_B_PIN_REWRITES[rel] || []) { ok(now.includes(has), `${rel}: the wrapped call is there, marked`); ok(CHAT_V2_MID_B_MARKER_RE.test(has)); unwrapped = unwrapped.replace(has, () => was) }
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order (a wrapped call put back)`)
    for (const line of added) ok(CHAT_V2_MID_B_MARKER_RE.test(line) || /PK-2012-L slice [AB]|test-studio-chat-v2-mid-[ab]/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)
    ok(added.length > 0, `${rel} is changed`)
  }
  for (const rel of CHAT_V2_MID_B_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (baseSource('package.json') !== null) eq(baseSource(rel), null, `${rel} is new`) }
  eq(stripChatV2MidB('lib/other.ts', 'x // CHAT-V2-MID-B'), 'x // CHAT-V2-MID-B', 'another file is left alone')
  // the two markers never match each other
  for (const rel of CHAT_V2_MID_B_FILES) for (const line of text(rel).split('\n').filter(l => CHAT_V2_MID_B_MARKER_RE.test(l))) nomatch(line, CHAT_V2_MARKER_RE, `${rel}: a slice B line is not a K line`)
  for (const line of text(PAGE).split('\n').filter(l => CHAT_V2_MARKER_RE.test(l))) nomatch(line, CHAT_V2_MID_B_MARKER_RE, 'a K line is not a slice B line')
  nomatch('// CHAT-V2-MID-BX', CHAT_V2_MID_B_MARKER_RE, 'the marker is a whole token')
}

// ================================================================ 2. switch off: the existing cards draw their base markup
function baseOverrides() {
  const out = {}
  for (const rel of [QC, ARC, UNDO, BULK, JOBS, RECOVERY, BLOCKED]) { const base = baseSource(rel); if (base !== null) out[rel] = base }
  return out
}
function offRenders(env, o = {}) {
  const load = rel => ssrLoad(rel, env, o)
  const out = []
  const { QuestionCard } = load(QC)
  for (const [name, props] of Object.entries(ASK_PROPS)) out.push([`ask:${name}`, renderToStaticMarkup(React.createElement(QuestionCard, { onActionClick() {}, onSubmitAnswers() {}, ...props }))])
  const { AgentRunCards } = load(ARC)
  for (const [name, state] of Object.entries(AGENT_STATES)) out.push([`agent:${name}`, renderToStaticMarkup(React.createElement(AgentRunCards, { state, onAnswer() {}, onControl() {} }))])
  const { StudioUndoChip } = load(UNDO)
  for (const phase of Object.keys(UNDO_STATES)) out.push([`undo:${phase}`, renderToStaticMarkup(React.createElement(StudioUndoChip, { sessionId: 's', messageId: 'm', undo: async () => true, store: undoStore(phase) }))])
  const { StudioBulkEditRow } = load(BULK)
  for (const [name, extra] of Object.entries({ ask: {}, answered: { status: 'answered', chosenValue: BULK_MODEL.confirm.value }, earlier: { status: 'earlier' } })) for (const receipts of [false, true]) {
    out.push([`bulk:${name}:${receipts}`, renderToStaticMarkup(React.createElement(StudioBulkEditRow, { ask: { message_id: 'mb' }, model: BULK_MODEL, sessionId: 's', choose: async () => true, store: bulkStore(receipts), ...extra }))])
  }
  const { StudioJobLedgerCards } = load(JOBS)
  out.push(['jobs', renderToStaticMarkup(React.createElement(StudioJobLedgerCards, { sessionId: 's', sendJobRetry: () => true, store: jobStoreFor(load) }))])
  const { StudioRecoveryCard } = load(RECOVERY)
  for (const card of Object.values(RECOVERY_CARDS)) out.push([`recovery:${card.kind}`, renderToStaticMarkup(React.createElement(StudioRecoveryCard, { card }))])
  const { StudioBlockedSendNotice } = load(BLOCKED)
  for (const notice of Object.values(NOTICES)) for (const dismiss of [false, true]) out.push([`blocked:${notice.kind}:${dismiss}`, renderToStaticMarkup(React.createElement(StudioBlockedSendNotice, { notice, onDismiss: dismiss ? () => {} : undefined }))])
  return out
}
// a real job ledger with three cards (the card reads the store's own ledger through jobLedgerCards)
function jobStoreFor(load) {
  const lib = load('lib/studio-job-ledger.ts')
  const store = lib.createJobLedgerStore(() => Date.parse('2026-12-21T10:05:00Z'))
  const row = (id, kind, state, code, slide, seq) => ({ job_id: id, kind, state, seq, started_at: '2026-12-21T10:00:00Z', updated_at: `2026-12-21T10:0${seq}:00Z`, deadline_at: '2026-12-21T10:03:00Z', presentation_id: 'p1', slide_index: slide, failure: code ? { code, retryable: true } : null, retry: { via: 'frame', job_id: id }, retry_of: null })
  store.onJobsSync([row('j1', 'slide_compose', 'timed_out', 'deadline_exceeded', 3, 1), row('j2', 'theme', 'failed', 'dependency_failed', null, 2)], { sessionId: 's' })
  return store
}
function offSuite(o = {}) {
  const baseO = baseOverrides()
  if (Object.keys(baseO).length === 0) { console.log('(no base commit: switch-off renders not compared)'); return }
  for (const env of OFF_ENVS) {
    const head = offRenders(env, o), base = offRenders(env, { ...baseO, ...Object.fromEntries(Object.entries(o).filter(([k]) => !(k in baseO))) })
    eq(head.length, base.length)
    head.forEach(([name, html], i) => { eq(html, base[i][1], `switch ${JSON.stringify(env.NEXT_PUBLIC_STUDIO_CHAT_V2)} shell ${env.NEXT_PUBLIC_STUDIO_V4_SHELL}: ${name} is the base markup`); nomatch(html, /data-cv2-/, `${name}: no v2 marker`) })
  }
  // switch on: each existing card hands over (a v2 marker drawn), except the classic (non-Studio) ask
  const on = Object.fromEntries(offRenders(ON, o))
  for (const [name, html] of Object.entries(on)) {
    if (name === 'ask:classic' || name === 'agent:idle') continue
    match(html, /data-cv2-/, `switch on: ${name} is the v2 card`)
  }
  nomatch(on['ask:classic'], /data-cv2-/, 'outside the Studio chat the ask keeps its card')
}

// ================================================================ 3. the pure rules
function libSuite(o = {}) {
  const lib = ssrLoad(LIB, ON, o)
  const W = lib.CHAT_V2_CARD_WORDS
  deepEq(lib.chatV2MainFirst([A('a', 'a'), A('b', 'b', true), A('c', 'c'), A('d', 'd', true)]).map(a => a.value), ['b', 'd', 'a', 'c'], 'R2: main first, each group in the order sent')
  deepEq(lib.chatV2SplitActions([1, 2, 3]), { shown: [1, 2, 3], more: [] }, 'U10: three, no More')
  deepEq(lib.chatV2SplitActions([1, 2, 3, 4, 5]), { shown: [1, 2, 3], more: [4, 5] }, 'U10: three, then More')
  const flags = (direct, bestLive, maxLive) => ({ levels: true, direct, bestLive, maxLive })
  eq(lib.chatV2AgentHeading('balanced', flags(false)), 'Medium build')
  eq(lib.chatV2AgentHeading('best', flags(true, false)), 'Medium build', 'High that ran as Medium is named Medium')
  eq(lib.chatV2AgentHeading('best', flags(true, true)), 'High build', 'High while live')
  eq(lib.chatV2AgentHeading('max', flags(true, true, false)), 'Medium build', 'Extra High that ran as Medium is named Medium')
  eq(lib.chatV2AgentHeading('max', flags(true, true, true)), 'Extra High build', 'Extra High while live')
  eq(lib.chatV2AgentHeading('max', flags(false, false, true)), 'Medium build', 'Extra High is not live without High live')
  for (const level of ['fast', 'auto', null, undefined]) eq(lib.chatV2AgentHeading(level, flags(true, true, true)), 'Agent build', `no agent speed (${level}): Agent build`)
  eq(lib.chatV2AgentHeading('balanced'), 'Medium build', 'with the build flags as they are')
  eq(lib.chatV2RecoveryBody(RECOVERY_CARDS.error, { held: true, building: true }), W.interruptedHeld, 'interrupted while held: Resume from the bar')
  eq(lib.chatV2RecoveryBody(RECOVERY_CARDS.error, { held: false, building: true }), W.interruptedBuilding, 'interrupted while building: may not have finished, no Resume')
  eq(lib.chatV2RecoveryBody(RECOVERY_CARDS.error, { held: false, building: false }), RECOVERY_CARDS.error.body, 'interrupted with no build: its own words')
  for (const card of [RECOVERY_CARDS.offline, RECOVERY_CARDS.lost, RECOVERY_CARDS.resend]) eq(lib.chatV2RecoveryBody(card, { held: true, building: true }), card.body, `${card.kind}: its own words`)
  match(W.interruptedHeld, /may not have finished/); match(W.interruptedHeld, /Resume/); nomatch(W.interruptedBuilding, /Resume/)
  deepEq(['offline', 'lost', 'error', 'resend'].map(lib.chatV2RecoveryIcon), ['offline', 'alert', 'alert', 'info'])
  deepEq(['timed_out', 'failed', 'cancelled'].map(lib.chatV2JobIcon), ['clock', 'alert', 'alert'])
  deepEq(['upload_pending', 'upload_failed', 'quota', 'no_allowance', 'template_locked'].map(lib.chatV2BlockedIcon), ['clock', 'alert', 'credits', 'credits', 'alert'])
  const bulkFrame = { type: 'action_request', payload: { kind: 'bulk_edit_confirm', actions: [{ label: 'Change 3 slides', value: 'confirm_bulk_edit:b', primary: true }] } }
  eq(lib.chatV2VoiceMayAnswer(bulkFrame), false, 'R10: the whole-deck change (an estimate) never answers to a spoken yes')
  eq(lib.chatV2VoiceMayAnswer({ type: 'action_request', payload: { actions: [A('Looks perfect!', 'accept_strawman', true)] } }), true, 'an approval as before')
  eq(lib.chatV2VoiceMayAnswer({ type: 'chat_message', payload: {} }), true)
  eq(lib.chatV2VoiceMayAnswer(null), true)
  for (const words of [W.sendAnswers(1, 3), W.sendAnswers(0, 3), W.answeredCount(1, 3)]) nomatch(words, /[★✅📊]/)
  eq(W.sendAnswers(1, 3), 'Send answers (1/3)'); eq(W.sendAnswers(0, 3), 'Send answers')
  nomatch(Object.values(W).filter(v => typeof v === 'string').join(' '), /\bMaya\b|download/i, 'no new Maya or download words in the cards')
}

// ================================================================ 4. the speed facts
function factsSuite(o = {}) {
  const F = ssrLoad(FACTS, ON, o)
  const step = (prev, was, now) => F.nextChatV2CardFacts(prev, was, { held: false, building: false, runId: null, level: null, sending: false, ...now })
  let f = { pendingLevel: null, runId: null, runLevel: null, held: false, building: false }
  f = step(f, false, { level: 'balanced', sending: true })
  eq(f.pendingLevel, 'balanced', 'latched at send')
  eq(F.chatV2RunLevel(f, RUN), 'balanced', 'before the facts take the run, the card reads the latched level')
  f = step(f, true, { level: 'balanced', sending: true, runId: RUN })
  deepEq([f.runId, f.runLevel, f.pendingLevel], [RUN, 'balanced', null], 'the run takes it')
  f = step(f, true, { level: 'auto', sending: false, runId: RUN })
  eq(F.chatV2RunLevel(f, RUN), 'balanced', 'kept after the level goes back to Auto')
  f = step(f, false, { level: 'best', sending: true, runId: RUN })
  f = step(f, true, { level: 'auto', sending: true, runId: 'run-2' })
  deepEq([f.runId, f.runLevel], ['run-2', 'best'], 'the next run takes the level of its own send, not the level showing now')
  f = step(f, true, { level: 'max', sending: true, runId: 'run-3' })
  eq(f.runLevel, 'max', 'with nothing latched, the level showing when the run appears')
  const fresh = step({ pendingLevel: null, runId: null, runLevel: null, held: false, building: false }, false, { runId: RUN })
  eq(F.chatV2RunLevel(fresh, RUN), null, 'after a reload nothing is known: Agent build')
  deepEq([step(f, false, { held: true, building: true }).held, step(f, false, { held: true, building: true }).building], [true, true], 'held and building pass through')
  const store = F.createChatV2CardFactsStore()
  let heard = 0
  store.subscribe(() => heard++)
  store.set({ ...store.get(), held: true }); store.set({ ...store.get(), held: true })
  eq(heard, 1, 'the store tells only on a change')
  // the page's component publishes through its effect
  const app = mount(React.createElement(browserLoad(FACTS, ON, o).ChatV2CardFacts, { level: 'balanced', sending: true, runId: null, held: false, building: true, store }))
  eq(store.get().pendingLevel, 'balanced'); eq(store.get().building, true)
  eq(app.tree, null, 'it draws nothing')
}

// ================================================================ 5. switch on, drawn and clicked
function askSuite(o = {}) {
  const { QuestionCard } = browserLoad(QC, ON, o)
  const clicks = [], answers = []
  const props = extra => ({ onActionClick: (action, id) => clicks.push([action.value, id]), onSubmitAnswers: (text, shown) => answers.push([text, shown]), ...extra })
  // questions
  const q = mount(React.createElement(QuestionCard, props(ASK_PROPS.questions)))
  const host = one(q, byAttr('data-cv2-ask-host'), 'host')
  deepEq([host.props['data-director-action-id'], host.props['data-studio-director-ask'], host.props.style?.display], ['m-q', 'questions', 'contents'], 'the call and the page still find the open ask; the host draws nothing')
  match(textOf(q.tree), /Quick questions/); match(textOf(q.tree), /0 of 2 answered/)
  eq(all(q, byAttr('data-cv2-question')).length, 1, 'one question at a time')
  const recommended = all(q, byAttr('data-cv2-recommended'))
  eq(recommended.length, 1); eq(textOf(recommended[0]), 'Recommended', 'Recommended: the word'); ok(flat(recommended[0]).some(n => n.props?.['data-icon'] === 'Star'), '... and a line star icon')
  nomatch(textOf(q.tree), /★|✅|📊|Change\b/, 'no glyphs, no Change link')
  const send = one(q, byAttr('data-cv2-send-answers'), 'send')
  eq(send.props.disabled, true); eq(send.props['data-cv2-button'], 'main', 'Send answers is the main button')
  click(q, all(q, byAttr('data-cv2-pill')).find(p => textOf(p).startsWith('Store managers')))
  match(textOf(q.tree), /Send answers \(1\/2\)/)
  eq(all(q, byAttr('data-cv2-question')).length, 2, 'the next question shows once the first is answered')
  ok(all(q, byAttr('data-cv2-pill', 'selected')).length === 1, 'the chosen pill is selected')
  const own = one(q, byAttr('data-cv2-own-answer'), 'own answer')
  eq(own.props.placeholder, 'Or type your own…')
  own.props.onChange({ target: { value: 'Store teams' } }); q.rerender()
  click(q, all(q, byAttr('data-cv2-pill')).find(p => textOf(p).startsWith('10 minutes')))
  click(q, one(q, byAttr('data-cv2-send-answers'), 'send'))
  deepEq(answers.pop(), ['Who is it for: Store teams\nHow long: 10 minutes', 'Answers: Store teams · 10 minutes'], 'the same reply the old card composes (typed words win)')
  match(textOf(q.tree), /Or choose an action/)
  click(q, buttons(q).find(b => textOf(b) === 'Skip — use sensible defaults'))
  deepEq(clicks.pop(), ['skip_questions', 'm-q'], 'an action calls onActionClick')
  // the outline gate: main first
  const outline = mount(React.createElement(QuestionCard, props(ASK_PROPS.outline)))
  deepEq(labels(outline), ['Looks perfect!', 'Make some changes'], 'R2: the main action first')
  eq(buttons(outline)[0].props['data-cv2-button'], 'main')
  match(textOf(outline.tree), /Review your outline/)
  click(outline, buttons(outline)[0]); deepEq(clicks.pop(), ['accept_strawman', 'm-outline'])
  // five actions: three, then More
  const many = mount(React.createElement(QuestionCard, props(ASK_PROPS.many)))
  deepEq(labels(many), ['Three', 'One', 'Two', 'More'], 'U10: three (the main one first), then More')
  const more = one(many, byAttr('data-cv2-more'), 'More')
  eq(more.props['aria-expanded'], false)
  click(many, more)
  eq(one(many, byAttr('data-cv2-more'), 'More').props['aria-expanded'], true)
  const rows = all(many, byAttr('data-cv2-more-row'))
  deepEq(rows.map(r => textOf(r)), ['Four', 'Five'], 'the rest in the list')
  const list = one(many, byAttr('data-cv2-more-list'), 'list')
  deepEq([list.props['data-cv2-more-list'], list.props.role, list.props.style.left, list.props.style.top], ['list', 'menu', 120, 438], 'a list beside the button (below it)')
  ok(flat(rows[1]).some(n => n.props?.['data-icon'] === 'PenLine'), 'a type-in action keeps its pen icon')
  click(many, rows[1])
  deepEq(clicks.pop(), ['v5', 'm-many'], 'a row calls onActionClick'); eq(all(many, byAttr('data-cv2-more-row')).length, 0, 'and closes the list')
  fakeWindow.phone = true
  const phone = mount(React.createElement(QuestionCard, props(ASK_PROPS.many)))
  click(phone, one(phone, byAttr('data-cv2-more'), 'More'))
  eq(one(phone, byAttr('data-cv2-more-list'), 'sheet').props['data-cv2-more-list'], 'sheet', 'a sheet from the bottom on a phone')
  deepEq(all(phone, byAttr('data-cv2-more-row')).map(r => textOf(r)), ['Four', 'Five', 'Close'])
  click(phone, one(phone, byAttr('data-cv2-more-backdrop'), 'backdrop')); eq(all(phone, byAttr('data-cv2-more-list')).length, 0, 'a tap outside closes it')
  fakeWindow.phone = false
  // the plan gate (its own flag) and the approval hint (its own flag)
  const plan = mount(React.createElement(browserLoad(QC, { ...ON, NEXT_PUBLIC_STUDIO_CHAT_ASK: 'true', NEXT_PUBLIC_STUDIO_APPROVAL_HINT: 'true' }, o).QuestionCard, props(ASK_PROPS.plan)))
  match(textOf(plan.tree), /Approval needed/); match(textOf(plan.tree), /About 3–5 minutes\. You can stop anytime\./)
  nomatch(textOf(mount(React.createElement(QuestionCard, props(ASK_PROPS.plan))).tree), /Approval needed|About 3–5/, 'each only with its own flag')
  // the call's question sheet keeps the old card; outside the Studio chat too
  for (const extra of [{ hidePrompt: true }, { hideAlternatives: true }, { hintText: 'x' }, { onInteract() {} }, { headerRight: 'x' }, { secondaryAction: 'x' }, { studio: false }]) {
    const html = renderToStaticMarkup(React.createElement(ssrLoad(QC, ON, o).QuestionCard, { ...props(ASK_PROPS.questions), ...extra }))
    nomatch(html, /data-cv2-/, `${Object.keys(extra)[0]}: the old card`)
  }
  eq(all(mount(React.createElement(QuestionCard, props(ASK_PROPS.none))), byAttr('data-cv2-card-actions')).length, 0, 'no actions: no row')
}
function agentSuite(o = {}) {
  const { AgentRunCards } = browserLoad(ARC, ON, o)
  const F = browserLoad(FACTS, ON, o)
  const answers = [], controls = []
  const draw = state => mount(React.createElement(AgentRunCards, { state, onAnswer: a => answers.push(a), onControl: c => controls.push(c) }))
  F.chatV2CardFacts.reset()
  F.chatV2CardFacts.set({ pendingLevel: null, runId: RUN, runLevel: 'balanced', held: false, building: true })
  const est = draw(AGENT_STATES.estimate)
  match(textOf(est.tree), /^Medium build/, 'U13: the speed sent with the message')
  match(textOf(est.tree), /Estimated cost: About 470 credits · cap 600 credits · Running/)
  match(textOf(est.tree), /For your information: the build started when you pressed Send\./)
  deepEq(labels(est), ['Stop'], 'estimate: Stop only (no Start)')
  nomatch(textOf(est.tree), /\bStart\b|expir|balance/)
  click(est, buttons(est)[0]); deepEq(answers.pop(), { runId: RUN, card: 'A1', choice: 'cancel' })
  const run = draw(AGENT_STATES.running)
  ok(one(run, node => node.props?.role === 'progressbar', 'meter').props['aria-valuenow'] === 340)
  eq(one(run, byAttr('data-cv2-meter-fill'), 'fill').props.style.width, '57%')
  match(textOf(run.tree), /340 of 600 credits/); match(textOf(run.tree), /Read your files/); match(textOf(run.tree), /Working/)
  deepEq(labels(run), ['Pause', 'Stop'])
  click(run, buttons(run)[0]); click(run, buttons(run)[1]); deepEq(controls.splice(0), ['pause', 'stop'])
  const paused = draw(AGENT_STATES.paused)
  deepEq(labels(paused), ['Resume', 'Stop'], 'paused: Resume (main) first'); eq(buttons(paused)[0].props['data-cv2-button'], 'main')
  deepEq(labels(draw(AGENT_STATES.stopped)), ['Resume'])
  match(textOf(draw(AGENT_STATES.stopped).tree), /Stopped\. Your slides are kept\./)
  const cp = draw(AGENT_STATES.checkpoint)
  const amber = one(cp, byAttr('data-cv2-agent', 'checkpoint'), 'checkpoint')
  eq(amber.props['data-cv2-tone'], 'amber', 'the spending check is amber'); match(textOf(amber), /^Spending check/)
  match(textOf(amber), /490 of 600 credits used\. Continue with up to 110 more credits, or stop now\?/)
  click(cp, buttons(cp).find(b => textOf(b) === 'Continue')); deepEq(answers.pop(), { runId: RUN, card: 'A3', choice: 'continue' })
  const rs = draw(AGENT_STATES.research)
  match(textOf(rs.tree), /Deeper research on slides 4, 7 adds about 40 credits\. Add it\?/)
  const rsButtons = buttons(rs).filter(b => b.props['data-agent-choice'])
  deepEq(rsButtons.map(b => textOf(b)), ['Add research', 'Stop here'])
  click(rs, rsButtons[1]); deepEq(answers.pop(), { runId: RUN, card: 'A4', choice: 'skip' }, '"Stop here" sends the stop (skip) answer')
  const fail = draw(AGENT_STATES.failed)
  const red = one(fail, byAttr('data-cv2-agent', 'failed'), 'failed')
  eq(red.props['data-cv2-tone'], 'red'); match(textOf(red), /^Medium build stopped/)
  match(textOf(red), /The agent stopped at step 7\. Something went wrong\./); deepEq(all(fail, n => n.type === 'li').map(textOf), ['Charged 520 credits.', '80 credits credited back.', '6 slides are kept.'], 'charged / credited back / kept, one line each')
  match(textOf(red), /Build the rest with the standard build, about 80 credits\?/)
  deepEq(labels(fail), ['Keep what is built', 'Build the rest'], 'R2: Keep what is built (main) first (PK default 5)')
  deepEq(buttons(fail).map(b => b.props['data-cv2-button']), ['main', 'plain'], '... and it is the main button')
  click(fail, buttons(fail)[1]); deepEq(answers.pop(), { runId: RUN, card: 'A6', choice: 'fallback' })
  deepEq(labels(draw(AGENT_STATES.failedNoOffer)), ['OK'])
  match(textOf(draw(AGENT_STATES.failedNoOffer).tree), /Nothing was charged\./)
  match(textOf(draw(AGENT_STATES.done).tree), /Done/)
  eq(draw(AGENT_STATES.idle).tree, null)
  for (const state of Object.values(AGENT_STATES)) for (const node of flat(draw(state).tree)) { eq(node.props['data-director-action-id'], undefined, 'R10: no agent card is voice-answerable'); eq(node.props['data-studio-director-ask'], undefined) }
  // heading: High that ran as Medium; unknown speed
  F.chatV2CardFacts.set({ pendingLevel: null, runId: RUN, runLevel: 'best', held: false, building: true })
  match(textOf(draw(AGENT_STATES.running).tree), /^Medium build/, 'High that ran as Medium')
  F.chatV2CardFacts.set({ pendingLevel: null, runId: 'other', runLevel: 'balanced', held: false, building: true })
  match(textOf(draw(AGENT_STATES.running).tree), /^Agent build/, 'unknown speed: Agent build')
  F.chatV2CardFacts.reset()
}
function cardsSuite(o = {}) {
  // U11
  const { StudioUndoChip } = browserLoad(UNDO, ON, o)
  const undos = []
  const chip = phase => mount(React.createElement(StudioUndoChip, { sessionId: 's', messageId: 'm', undo: async (id, m) => { undos.push([id, m]); return true }, store: undoStore(phase) }))
  const idle = chip('idle')
  deepEq(labels(idle), ['Undo']); eq(buttons(idle)[0].props['aria-label'], 'Undo: Shorter titles')
  click(idle, buttons(idle)[0]); deepEq(undos.pop(), ['ch-1', 'm'])
  const pending = chip('pending'); eq(buttons(pending)[0].props.disabled, true); match(textOf(pending.tree), /Undoing…/)
  const restored = chip('restored'); match(textOf(restored.tree), /^Undone$/); eq(buttons(restored).length, 0); eq(one(restored, byAttr('data-cv2-status'), 's').props['data-cv2-status'], 'green')
  match(textOf(chip('failed').tree), /Couldn't undo: Director was busy with another change/)
  const sup = chip('superseded'); match(textOf(sup.tree), /A later change replaced this/); eq(buttons(sup).length, 0, 'only the latest change can be undone')
  // U12
  const { StudioBulkEditRow } = browserLoad(BULK, ON, o)
  const chosen = []
  const bulk = (extra, receipts) => mount(React.createElement(StudioBulkEditRow, { ask: { message_id: 'mb' }, model: BULK_MODEL, sessionId: 's', choose: async (action, id) => { chosen.push([action.value, action.primary, id]); return true }, store: bulkStore(receipts), ...extra }))
  const ask = bulk({}, false)
  const card = one(ask, byAttr('data-cv2-bulk'), 'bulk')
  eq(card.props['data-cv2-tone'], 'neutral', 'neutral, not amber'); eq(card.props['data-director-action-id'], 'mb'); eq(card.props['data-studio-director-ask'], undefined)
  match(textOf(card), /^Whole-deck change3 slides/); match(textOf(card), /Estimate: about 30 credits/)
  deepEq(labels(ask), ['Change 3 slides', 'Cancel']); eq(buttons(ask)[0].props['data-cv2-button'], 'main')
  click(ask, buttons(ask)[0]); deepEq(chosen.pop(), ['confirm_bulk_edit:b-1', true, 'mb'], 'the confirm goes through the page\'s own answer path')
  const done = bulk({ status: 'answered', chosenValue: BULK_MODEL.confirm.value }, true)
  match(textOf(done.tree), /You chose: Change 3 slides/)
  deepEq(all(done, byAttr('data-cv2-slide-chip')).map(c => c.props['data-cv2-slide-chip']), ['done', 'failed', 'skipped'])
  deepEq(all(done, byAttr('data-cv2-slide-chip')).map(c => flat(c).find(n => n.props?.['data-icon'])?.props['data-icon']), ['Check', 'X', 'Minus'], 'a tick, a cross, a dash')
  match(textOf(done.tree), /1 of 3 changed · 1 failed · 1 skipped/)
  match(textOf(done.tree), /Slide 2 · Pilot: Couldn't change — the new version didn't come out cleanly/)
  eq(buttons(done).length, 0, 'answered: no buttons')
  match(textOf(bulk({ status: 'earlier' }, false).tree), /No longer available/)
  // U14
  const { ChatV2JobLedgerCards } = browserLoad(CARDS, ON, o)
  const log = []
  const jobs = mount(React.createElement(ChatV2JobLedgerCards, { cards: JOB_CARDS, sessionId: 's', store: jobStore(JOB_CARDS, log), sendJobRetry: () => true }))
  const cards = all(jobs, byAttr('data-cv2-job'))
  deepEq(cards.map(c => c.props['data-cv2-tone']), ['red', 'red', 'red'])
  deepEq(cards.map(c => flat(c).find(n => n.props?.['data-icon'])?.props['data-icon']), ['Clock', 'AlertCircle', 'AlertCircle'], 'a clock for a timeout')
  match(textOf(cards[0]), /It may still have gone through\. Check slide 4 before you try again\./)
  deepEq(cards.map(c => flat(c).filter(n => n.type === 'button').map(b => textOf(b))), [['Retry', 'Dismiss'], ['Retrying…', 'Dismiss'], ['Dismiss']], 'Retry (plain, no cost), Retrying… while waiting, Dismiss; never Skip slide')
  nomatch(textOf(jobs.tree), /Skip slide|credit/i)
  click(jobs, flat(cards[0]).find(n => n.type === 'button')); click(jobs, flat(cards[2]).find(n => n.type === 'button'))
  deepEq(log, [['retry', 's', 'j1'], ['dismiss', 's', 'j3']])
  // the real card hands its own cards, store and retry over
  const real = renderToStaticMarkup(React.createElement(ssrLoad(JOBS, ON, o).StudioJobLedgerCards, { sessionId: 's', sendJobRetry: () => true, store: jobStoreFor(l => ssrLoad(l, ON, o)) }))
  match(real, /data-cv2-job="timed_out"/, 'the real job card hands its own cards over'); match(real, /data-cv2-job="failed"/); nomatch(real, /data-studio-job-ledger/)
  match(real, /It may still have gone through\. Check slide 4 before you try again\./, 'the existing timeout words')
  // U15
  const { StudioRecoveryCard } = browserLoad(RECOVERY, ON, o)
  const F = browserLoad(FACTS, ON, o)
  const recovery = (card, held, building) => { F.chatV2CardFacts.set({ pendingLevel: null, runId: null, runLevel: null, held, building }); return mount(React.createElement(StudioRecoveryCard, { card })) }
  match(textOf(recovery(RECOVERY_CARDS.error, true, true).tree), /may not have finished\. Resume it from the bar below/)
  const building = textOf(recovery(RECOVERY_CARDS.error, false, true).tree)
  match(building, /may not have finished\. Ask again in the message box\./); nomatch(building, /Resume/)
  match(textOf(recovery(RECOVERY_CARDS.error, false, false).tree), /Try again from the message box/)
  const offline = recovery(RECOVERY_CARDS.offline, false, false)
  ok(flat(offline.tree).some(n => n.props?.['data-icon'] === 'WifiOff')); eq(buttons(offline).length, 0, 'words only, no button')
  eq(one(offline, byAttr('data-cv2-recovery'), 'card').props.role, 'note')
  F.chatV2CardFacts.reset()
  // U4 / U5
  const { StudioBlockedSendNotice } = browserLoad(BLOCKED, ON, o)
  let dismissed = 0
  const notice = mount(React.createElement(StudioBlockedSendNotice, { notice: NOTICES.upload_pending, onDismiss: () => dismissed++ }))
  const alert = one(notice, byAttr('data-cv2-blocked'), 'notice')
  deepEq([alert.props.role, alert.props['aria-atomic'], alert.props.style.display], ['alert', 'true', 'contents'], 'announced as before')
  match(textOf(notice.tree), /^Message not sent/); ok(flat(notice.tree).some(n => n.props?.['data-icon'] === 'Clock'))
  deepEq(labels(notice), ['Dismiss']); click(notice, buttons(notice)[0]); eq(dismissed, 1)
  eq(buttons(mount(React.createElement(StudioBlockedSendNotice, { notice: NOTICES.quota }))).length, 0, 'Dismiss only when handed a handler')
  ok(flat(mount(React.createElement(StudioBlockedSendNotice, { notice: NOTICES.quota })).tree).some(n => n.props?.['data-icon'] === 'Coins'))
  match(textOf(mount(React.createElement(StudioBlockedSendNotice, { notice: NOTICES.upload_failed })).tree), /^Answers not sent/)
  eq(StudioBlockedSendNotice({ notice: null }), null)
}

// ================================================================ 6. the page line, the voice line, the registry
async function wiringSuite(o = {}) {
  const page = PAGE in o ? o[PAGE] : read(PAGE)
  const lines = page.split('\n')
  const marked = lines.filter(line => CHAT_V2_MID_B_MARKER_RE.test(line))
  eq(marked.length, 2, 'two page lines: the facts and its import')
  eq((page.match(/^import \{ ChatV2CardFacts \} from '@\/components\/builder\/chat-v2\/studio-chat-v2-card-host' \/\/ CHAT-V2-MID-B/gm) || []).length, 1)
  // the stylesheet comes in only through the page's host module: the cards themselves import only .ts/.tsx, so the older tests that load the agent and ask cards in a vm (agent-mode-shell, agent-mode-wire) still load them
  const textOfFile = rel => (rel in o ? o[rel] : read(rel))
  match(textOfFile(HOST), /^import "\.\/studio-chat-v2-cards\.css"$/m, 'the host imports the stylesheet'); match(textOfFile(HOST), /^export \{ ChatV2CardFacts \} from "\.\/studio-chat-v2-card-facts"$/m)
  for (const rel of CHAT_V2_MID_B_NEW_FILES.filter(f => /\.tsx?$/.test(f) && f !== HOST)) nomatch(textOfFile(rel), /^import ["'][^"']+\.css["']/m, `${rel} imports no stylesheet`)
  const at = lines.findIndex(line => line.includes('<ChatV2CardFacts '))
  match(lines[at], /^ {22}\{studioShell && studioChatV2On\(\) \? <ChatV2CardFacts /, 'only in the Studio shell with the switch on')
  match(lines[at], /level=\{STUDIO_THINKING_LEVELS_ENABLED \? shownThinkingLevel : null\}/, 'the level the page sends (thinkingLevelRef is the same value)')
  match(lines[at], /sending=\{awaitingDirectorReply\} runId=\{agentRun\.runId\}/, 'a send, and the run')
  match(lines[at], /held=\{chatCleanComposer\.mode === 'held' \|\| \(flowControl\.amend\.visible && flowControl\.amend\.showResume\)\} building=\{buildNarration\.active\}/, 'held and building')
  eq(lines[at - 1].trim(), ')}', 'right after the blocked-send notice')
  ok(lines[at - 3].includes('<StudioBlockedSendNotice'))
  ok(page.indexOf('<StudioJobLedgerCards') < page.indexOf('<ChatV2CardFacts'), 'after the job cards, so the job-ledger pins keep their distances')
  const voice = VOICE in o ? o[VOICE] : read(VOICE)
  const v = voice.split('\n')
  const set = v.findIndex(line => line.includes("if (buttons && typeof id === 'string' && id) this.openAction = {"))
  match(v[set + 1], /^ {4}if \(studioChatV2On\(\) && !chatV2VoiceMayAnswer\(frame\)\) this\.openAction = null \/\/ CHAT-V2-MID-B/, 'R10: right after the card opens, only with the switch on')
  eq((voice.match(/CHAT-V2-MID-B/g) || []).length, 3, 'the voice call: two imports and one line')
  for (const [rel, call] of [[QC, /^ {2}if \(studio && studioChatV2On\(\) && !onInteract && !headerRight && !secondaryAction && !hidePrompt && !hideAlternatives && hintText === undefined\) return <ChatV2QuestionCard /], [ARC, /^ {2}if \(studioChatV2On\(\)\) return <ChatV2AgentRunCards state=\{state\} onAnswer=\{onAnswer\} onControl=\{onControl\} \/>/], [UNDO, /^ {2}if \(studioChatV2On\(\)\) return <ChatV2UndoChip record=\{record\} messageId=\{messageId\} undo=\{undo\} \/>/], [BULK, /^ {2}if \(studioChatV2On\(\)\) return <ChatV2BulkEditRow ask=\{ask\} model=\{model\}/], [JOBS, /^ {2}if \(studioChatV2On\(\)\) return <ChatV2JobLedgerCards cards=\{cards\} sessionId=\{sessionId\} store=\{store\} sendJobRetry=\{sendJobRetry\} \/>/], [RECOVERY, /^ {2}if \(studioChatV2On\(\)\) return <ChatV2RecoveryCard card=\{card\} \/>/], [BLOCKED, /^ {2}if \(studioChatV2On\(\)\) return <ChatV2BlockedSendNotice notice=\{notice\} onDismiss=\{onDismiss\} \/>/]]) {
    const text = rel in o ? o[rel] : read(rel)
    const hits = text.split('\n').filter(line => call.test(line))
    eq(hits.length, 1, `${rel}: one hand-over line`)
    ok(CHAT_V2_MID_B_MARKER_RE.test(hits[0]), `${rel}: marked`)
    eq(text.split('\n').filter(line => CHAT_V2_MID_B_MARKER_RE.test(line)).length, 3, `${rel}: two imports and one line`)
  }
  // the hand-over comes after every hook in the files that have hooks
  for (const [rel, last] of [[QC, 'const submit = () => {'], [UNDO, 'useEffect(() => {'], [BULK, 'const [sending, setSending] = useState'], [JOBS, 'useEffect(() => {']]) {
    const text = rel in o ? o[rel] : read(rel)
    ok(text.lastIndexOf(last) < text.indexOf('if (studioChatV2On()') || rel === QC && text.lastIndexOf(last) < text.indexOf('if (studio && studioChatV2On()'), `${rel}: after every hook`)
  }
  const registry = REGISTRY in o ? o[REGISTRY] : read(REGISTRY)
  eq((registry.match(/^ {2}\.\.\.\(await import\('\.\/studio-chat-v2-mid-b-strip\.mjs'\)\)\.CHAT_V2_MID_B_SCOPE_FILES, \/\/ LATER-CHANGE: DECK-1, PK-2012-L slice B/gm) || []).length, 1, 'registered: the files')
  eq((registry.match(/^ {2}\(await import\('\.\/studio-chat-v2-mid-b-strip\.mjs'\)\)\.stripChatV2MidB, \/\/ LATER-CHANGE: DECK-1, PK-2012-L slice B/gm) || []).length, 1, 'registered: the strip')
  ok(registry.indexOf('stripChatV2MidB') > registry.indexOf('.stripChatV2,'), 'after K')
  if (!(REGISTRY in o)) {
    const { stripLaterChanges, LATER_STRIPS } = await import('./studio-later-changes.mjs')
    ok(LATER_STRIPS.includes(stripChatV2MidB))
    for (const rel of [QC, ARC, UNDO, BULK, JOBS, RECOVERY, BLOCKED, VOICE]) nomatch(stripLaterChanges(rel, read(rel)), CHAT_V2_MID_B_MARKER_RE, `${rel}: the registry read takes the lines out`)
  }
  const pkg = 'package.json' in o ? o['package.json'] : read('package.json')
  eq((pkg.match(/"test:studio-chat-v2-mid-b": "node scripts\/test-studio-chat-v2-mid-b\.mjs"/g) || []).length, 1)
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
const hex = h => { const n = h.replace('#', ''); const f = n.length === 3 ? n.split('').map(c => c + c).join('') : n; return [0, 2, 4].map(k => parseInt(f.slice(k, k + 2), 16) / 255) }
const lum = h => { const [r, g, b] = hex(h).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
function cssSuite(css = read(CSS)) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseCss(clean)
  ok(rules.length > 40)
  const splitTop = text => { const parts = []; let depth = 0, last = 0; for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '(' || c === '[') depth++; else if (c === ')' || c === ']') depth--; else if (c === ',' && depth === 0) { parts.push(text.slice(last, i)); last = i + 1 } } parts.push(text.slice(last)); return parts.map(p => p.trim()) }
  for (const { sel } of rules) for (const part of splitTop(sel)) match(part, /^(?:\.dark |:is\()?\[data-cv2-[a-z-]+/, `scoped to the switch's markers: ${part}`)
  const tokens = selector => { const rule = rules.find(r => r.sel.startsWith(selector)); return Object.fromEntries([...(rule?.body ?? '').matchAll(/--cv2c-([a-z0-9-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].trim()])) }
  const light = tokens('[data-cv2-card], [data-cv2-undo-slot], [data-cv2-more-layer]'), dark = tokens('.dark [data-cv2-card], .dark [data-cv2-undo-slot], .dark [data-cv2-more-layer]')
  deepEq(Object.keys(dark).sort(), Object.keys(light).sort(), 'a dark value for every token')
  eq(light.main, '#1d3236', 'the main button: the design\'s deep teal'); eq(dark.main, '#7cc3c5')
  eq(light.mute, '#56676a'); eq(light.amber, '#7a4f00'); eq(light.red, '#9c3329')
  for (const t of [light, dark]) {
    for (const [fg, bg] of [['ink', 'card'], ['mute', 'card'], ['mute', 'soft'], ['teal', 'card'], ['green', 'card'], ['amber', 'amber-bg'], ['red', 'red-bg'], ['on-main', 'main'], ['ink', 'amber-bg'], ['ink', 'red-bg'], ['mute', 'amber-bg'], ['mute', 'red-bg'], ['teal', 'sage'], ['ink', 'sage']]) {
      ok(contrast(t[fg], t[bg]) >= 4.5, `${fg} on ${bg}: ${contrast(t[fg], t[bg]).toFixed(2)}:1`)
    }
  }
  const body = sel => rules.filter(r => r.sel === sel).map(r => r.body).join(';')
  match(body('[data-cv2-button]'), /min-height: 32px/, '32 px buttons'); match(body('[data-cv2-button]::after'), /inset: -6px -4px/, '... with a 44 px touch area')
  match(body('[data-cv2-pill]'), /min-height: 32px/); match(body('[data-cv2-pill]::after'), /inset: -6px -4px/)
  match(body('[data-cv2-more-row]'), /min-height: 44px/, 'More rows 44 px')
  match(body('[data-cv2-card]'), /border-radius: 12px/); match(body('[data-cv2-card]'), /font-size: 13\.5px/); match(body('[data-cv2-card-heading]'), /font-size: 13px/)
  match(body('[data-cv2-card][data-cv2-tone="amber"]'), /var\(--cv2c-amber-bg\)/); match(body('[data-cv2-card][data-cv2-tone="red"]'), /var\(--cv2c-red-bg\)/)
  match(body('[data-cv2-card-actions]'), /flex-wrap: wrap/, 'buttons wrap at 360 px')
  for (const r of rules.filter(r => /:hover/.test(r.sel))) nomatch(r.body, /display|visibility|opacity: 0[;\s]|content/, `nothing shown only on hover: ${r.sel}`)
  ok(rules.some(r => /prefers-reduced-motion/.test(r.media ?? '') && /animation: none/.test(r.body)), 'reduced motion: no spin')
  ok(rules.some(r => r.media === '@media (max-width: 640px)'), 'a phone block')
  match(body('[data-cv2-more-list="sheet"]'), /bottom: 0/, 'a sheet from the bottom on a phone')
  match(clean, /:is\(\[data-cv2-card\], \[data-cv2-undo-slot\], \[data-cv2-more-layer\]\) :is\(button, input\):focus-visible \{ outline: 2px solid var\(--cv2c-ring\)/, 'a visible focus ring')
  nomatch(clean, /#000\b|#000000|rgb\(0, 0, 0\)\s*;|grey|gray/, 'no black or grey')
}

// ================================================================ run
identitySuite()
offSuite()
libSuite()
factsSuite()
askSuite()
agentSuite()
cardsSuite()
await wiringSuite()
cssSuite()

// ================================================================ 8. mutants
const killedBy = async (suite, overrides) => { counting = false; try { await suite(overrides); return false } catch { return true } finally { counting = true } }
let killed = 0
const mutants = [
  [QC, 'if (studio && studioChatV2On() && !onInteract', 'if (studioChatV2On() && !onInteract', 'the classic ask hands over too', offSuite],
  [QC, '&& !hidePrompt && !hideAlternatives', '&& !hideAlternatives', 'the call sheet hands over', askSuite],
  [QC, 'outline={isOutlineApproval}', 'outline={false}', 'the outline gate is not passed', askSuite],
  [ASK, 'chatV2MainFirst(actions).map', 'actions.map', 'R2: the order as sent', askSuite],
  [ASK, '<span>{CHAT_V2_CARD_WORDS.recommended}</span>', '<span>★</span>', 'Recommended as a glyph', askSuite],
  [ASK, 'data-director-action-id={messageId} data-studio-director-ask={kind}', 'data-studio-director-ask={kind}', 'the call cannot find the ask', askSuite],
  [ASK, 'const visible = set ? (firstOpen === -1 ? set.questions.length : firstOpen + 1) : 0', 'const visible = set ? set.questions.length : 0', 'all questions at once', askSuite],
  [ASK, 'return answer ? `${q.text.replace(/\\?+$/, "")}: ${answer}` : null', 'return answer ? `${q.text}: ${answer}` : null', 'a different reply', askSuite],
  [PARTS, 'chatV2SplitActions(items, max)', 'chatV2SplitActions(items, 99)', 'no More', askSuite],
  [PARTS, 'onClick={() => { close(); item.onSelect() }}', 'onClick={() => { close() }}', 'a More row does nothing', askSuite],
  [LIB, '{ shown: items.slice(0, max), more: items.slice(max) }', '{ shown: items.slice(0, max - 1), more: items.slice(max - 1) }', 'two shown before More', libSuite],
  [LIB, "if (level === 'best') return bestIsLive(flags) ? 'best' : 'balanced'", "if (level === 'best') return 'best'", 'High named although it ran as Medium', libSuite],
  [LIB, "if (level === 'max') return maxIsLive(flags) ? 'max' : 'balanced'", "if (level === 'max') return bestIsLive(flags) ? 'max' : 'balanced'", 'Extra High live with only High live', libSuite],
  [LIB, '  if (facts.held) return CHAT_V2_CARD_WORDS.interruptedHeld\n', '', 'Resume never pointed to', libSuite],
  [LIB, '  if (facts.building) return CHAT_V2_CARD_WORDS.interruptedBuilding\n', '  if (facts.building) return CHAT_V2_CARD_WORDS.interruptedHeld\n', 'Resume pointed to with nothing held', libSuite],
  [LIB, 'export const chatV2VoiceMayAnswer = (frame: unknown): boolean => !isBulkEditConfirmFrame(frame)', 'export const chatV2VoiceMayAnswer = (frame: unknown): boolean => true', 'R10: a spoken yes spends credits', libSuite],
  [FACTS, 'if (now.sending && !wasSending) pendingLevel = now.level', 'pendingLevel = now.level', 'the level latched on every render', factsSuite],
  [FACTS, 'runLevel = pendingLevel ?? now.level', 'runLevel = now.level', 'the run takes the level showing now', factsSuite],
  [FACTS, 'runId !== null && facts.runId === runId ? facts.runLevel : facts.pendingLevel', 'facts.runLevel', 'another run\'s speed', agentSuite],
  [AGENT, '{ key: "stop", label: offered ? AGENT_COPY.failedStop : AGENT_COPY.failedOk, main: true,', '{ key: "stop", label: offered ? AGENT_COPY.failedStop : AGENT_COPY.failedOk, main: false,', 'Keep what is built not the main button', agentSuite],
  [AGENT, 'tone="amber" icon={<AlertTriangle {...CV2_ICON} />} heading={CHAT_V2_CARD_WORDS.spendingCheck}', 'icon={<AlertTriangle {...CV2_ICON} />} heading={CHAT_V2_CARD_WORDS.spendingCheck}', 'the spending check not amber', agentSuite],
  [AGENT, 'onSelect: () => onAnswer?.({ runId, card: "A4", choice: "skip" })', 'onSelect: () => onAnswer?.({ runId, card: "A4", choice: "add" })', 'Stop here does not stop', agentSuite],
  [AGENT, '<ChatV2Text part="muted">{CHAT_V2_CARD_WORDS.estimateNote}</ChatV2Text>', '<ChatV2ActionRow items={[{ key: "start", label: "Start", onSelect() {} }]} />', 'a Start on the estimate', agentSuite],
  [AGENT, 'attrs={{ "data-cv2-agent": "run", "data-cv2-agent-status": state.status }}', 'attrs={{ "data-cv2-agent": "run", "data-cv2-agent-status": state.status, "data-director-action-id": runId }}', 'R10: the run card voice-answerable', agentSuite],
  [ARC, '  if (studioChatV2On()) return <ChatV2AgentRunCards', '  if (true) return <ChatV2AgentRunCards', 'agent cards hand over with the switch off', offSuite],
  [CARDS, 'chip = <span role="status" data-cv2-status="muted"', 'chip = <button type="button" onClick={() => { void undo(change.changeId, messageId) }} data-cv2-status="muted"', 'a replaced change can be undone', cardsSuite],
  [CARDS, 'const Icon = chatV2JobIcon(card.state) === "clock" ? Clock : AlertCircle', 'const Icon = AlertCircle', 'no clock for a timeout', cardsSuite],
  [CARDS, '{ key: "dismiss", label: CHAT_V2_CARD_WORDS.dismiss, attrs: { "data-cv2-job-part": "dismiss", "data-cv2-button": "quiet" }, onSelect: () => store.dismiss(sessionId, card.jobId) }', '{ key: "dismiss", label: CHAT_V2_CARD_WORDS.dismiss, attrs: { "data-cv2-job-part": "dismiss", "data-cv2-button": "quiet" }, onSelect: () => store.retry(sessionId, card.jobId, sendJobRetry) }', 'Dismiss retries', cardsSuite],
  [CARDS, '<ChatV2Text>{chatV2RecoveryBody(card, facts)}</ChatV2Text>', '<ChatV2Text>{card.body}</ChatV2Text>', 'the recovery card ignores the build', cardsSuite],
  [CARDS, '{state === "answered" || state === "earlier" ? null : (', '{false ? null : (', 'an answered whole-deck change keeps its buttons', cardsSuite],
  [CARDS, 'role="alert" aria-atomic="true" data-cv2-blocked={notice.kind}', 'data-cv2-blocked={notice.kind}', 'Message not sent not announced', cardsSuite],
  [PAGE, 'held={chatCleanComposer.mode === \'held\' || (flowControl.amend.visible && flowControl.amend.showResume)}', 'held={false}', 'the page never says held', wiringSuite],
  [PARTS, 'import { CHAT_V2_CARD_WORDS, chatV2SplitActions } from "@/lib/studio-chat-v2-cards"\n', 'import { CHAT_V2_CARD_WORDS, chatV2SplitActions } from "@/lib/studio-chat-v2-cards"\nimport "./studio-chat-v2-cards.css"\n', 'the cards import the stylesheet (older vm tests cannot load them)', wiringSuite],
  [HOST, 'import "./studio-chat-v2-cards.css"\n', '', 'the page never loads the stylesheet', wiringSuite],
  [PAGE, '(flowControl.amend.visible && flowControl.amend.showResume)}', 'Boolean(flowControl.bar)}', 'held read from the bar element (always there with the amend flag on)', wiringSuite],
  [PAGE, '{studioShell && studioChatV2On() ? <ChatV2CardFacts', '{studioChatV2On() ? <ChatV2CardFacts', 'the facts outside the shell', wiringSuite],
  [VOICE, "    if (studioChatV2On() && !chatV2VoiceMayAnswer(frame)) this.openAction = null", "    if (!chatV2VoiceMayAnswer(frame)) this.openAction = null", 'R10 without the switch', wiringSuite],
  [UNDO, 'import { ChatV2UndoChip } from "@/components/builder/chat-v2/studio-chat-v2-cards" // CHAT-V2-MID-B: the v2 Undo states', 'import { ChatV2UndoChip } from "@/components/builder/chat-v2/studio-chat-v2-cards"', 'an unmarked line', identitySuite],
  [RECOVERY, '  return (\n    <div data-studio-chat-recovery', '  return (\n    <div data-studio-chat-recovery-v="1" data-studio-chat-recovery', 'a base line edited', identitySuite],
  [REGISTRY, "  (await import('./studio-chat-v2-mid-b-strip.mjs')).stripChatV2MidB, // LATER-CHANGE: DECK-1, PK-2012-L slice B Studio chat cards (NEXT_PUBLIC_STUDIO_CHAT_V2)\n", '', 'the strip not registered', wiringSuite],
]
for (const [file, from, to, name, suite] of mutants) {
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(await killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
const cssMutants = [
  ['[data-cv2-card][data-cv2-tone="amber"] {', '[data-studio-agent-card] {', 'a rule not scoped to the switch'],
  ['--cv2c-mute: #56676a;', '--cv2c-mute: #8a9a97;', 'muted text under 4.5:1'],
  ['[data-cv2-button]::after { content: ""; position: absolute; inset: -6px -4px; }', '[data-cv2-button]::after { content: ""; position: absolute; inset: 0; }', 'no 44 px touch area'],
  ['  [data-cv2-spin] { animation: none; }\n', '', 'spin with reduced motion'],
  ['--cv2c-red-line: #4d2c28;', '', 'a dark token missing'],
]
for (const [from, to, name] of cssMutants) {
  const css = read(CSS)
  ok(css.includes(from), `css mutant "${name}": the text exists`)
  ok(await killedBy(cssSuite, css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}
console.log(`studio chat v2 slice B: ok (${checks} checks, ${killed} mutants caught)`)
