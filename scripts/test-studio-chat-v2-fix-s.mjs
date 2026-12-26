// PK-2012-P slice S (DECK-1, 21 Dec 2026): the scroll regression PK found on UAT. A chat opened from Past chats (an in-app switch) was drawn in a thin strip under the header, white below, and did not scroll.
// Cause (measured live and in the mock harness): the thread's end anchor was scrolled with the NATIVE scrollIntoView (useStickToBottom passes the page's "scroll to the end" to it), which scrolls every scroll
// container up the chain, the overflow-hidden ScrollArea root too; that root has a scroll range of its own (the thread's sr-only "You:" spans are laid out against it), and the page's call has no block
// ("start"), so the root moved up by hundreds of pixels and stayed there. Fix (no new flag; the thread is drawn only with NEXT_PUBLIC_STUDIO_CHAT_V2, exact "true", in the Studio shell): the thread scrolls its
// viewport only (components/builder/chat-v2/studio-chat-v2-fix-s.ts) and keeps the root at 0.
//
// Run: node scripts/test-studio-chat-v2-fix-s.mjs   (plain node: transpile + a small hook runner + a small DOM scroll model, no network, no browser, no env)
//   STUDIO_CHAT_V2_FIX_S_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 33b713a2, the uat head this was built on: slices R, M, V, K and K2 merged).
//   STUDIO_CHAT_V2_FIX_S_VERBOSE=1 prints the first failure each mutant meets.
//
// Proven on the REAL helper file and the REAL thread (components/builder/chat-v2/studio-chat-v2-thread.tsx), mounted with its root and end anchor attached to a model of the panel's DOM (the ScrollArea root,
// overflow hidden, with a scroll range of its own; the Radix viewport in it; the thread in that). The model's native scrollIntoView scrolls every scroll container up the chain, as the browser does:
//   1. the markers: every line this change adds to an existing file carries CHAT-V2-FIX-S (a whole token, no other slice's), all pure insertions, taking them out gives the base byte for byte; the
//      registry and package.json lines; the older strips take this change's registry and package lines out; the files it must not touch are the base's;
//   2. the pure geometry: where scrollIntoView(arg) puts ONE scroller (start, end, center, nearest; true/false; clamped), the behavior and the block taken from the argument;
//   3. the DOM helpers: only the viewport scrolls, to the same place the native call puts the viewport; the root is put back at once and on every scroll; nothing happens to an element that is not a Radix viewport;
//   4. the thread: the base thread (the regression) leaves the root scrolled after the page's call; this one leaves it at 0 with the viewport where it was; a card's own { block: "nearest" } call is put back;
//      "New messages" scrolls the viewport only; while you read higher up nothing moves (as before); unmounting removes the listener and the anchor's own scrollIntoView;
//   5. the switch: MessageList draws the thread only with the switch on (unchanged), the helper file has no side effects at import; 6. mutants.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import {
  CHAT_V2_FIX_S_FILES, CHAT_V2_FIX_S_MARKER_RE, CHAT_V2_FIX_S_PIN_FILES, CHAT_V2_FIX_S_PIN_LINE_RE, CHAT_V2_FIX_S_NEW_FILES, CHAT_V2_FIX_S_REWRITES, CHAT_V2_FIX_S_SCOPE_FILES, stripChatV2FixS,
} from './studio-chat-v2-fix-s-strip.mjs'
import { CHAT_V2_FIX_K_MARKER_RE } from './studio-chat-v2-fix-k-strip.mjs'
import { CHAT_V2_FIX_K2_MARKER_RE } from './studio-chat-v2-fix-k2-strip.mjs'
import { CHAT_V2_MARKER_RE, stripChatV2 } from './studio-chat-v2-strip.mjs'
import { CHAT_V2_MID_A_MARKER_RE } from './studio-chat-v2-mid-a-strip.mjs'
import { CHAT_V2_MID_B_MARKER_RE } from './studio-chat-v2-mid-b-strip.mjs'
import { CHAT_V2_MID_C_MARKER_RE, stripChatV2MidC } from './studio-chat-v2-mid-c-strip.mjs'
import { CHAT_V2_MID_D_MARKER_RE } from './studio-chat-v2-mid-d-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS } from './studio-later-changes.mjs'
import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripSimpleSlide } from './studio-simple-slide-strip.mjs' // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_S_BASE || '8abc0719'
const read = rel => stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, its thread lines, and its lines in the older proofs it taught) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}
const haveBase = baseSource('lib/studio-chat-v2.ts') !== null

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepStrictEqual)

const FIXS = 'components/builder/chat-v2/studio-chat-v2-fix-s.ts'
const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const LIST = 'components/builder/message-list.tsx'
const PAGE = 'app/builder/page.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs', PACKAGE = 'package.json'
/** Files this change must not touch: the other callers of the end anchor and the other scrollIntoView calls, the ScrollArea, the switch. */
const UNTOUCHED = [LIST, PAGE, 'components/ui/scroll-area.tsx', 'components/builder/chat-v2/studio-chat-v2-question-card.tsx', 'components/builder/chat-v2/studio-chat-v2-mid-c.tsx',
  'components/builder/chat/question-card.tsx', 'components/builder/chat/studio-chat-commands.tsx', 'components/builder/chat-v2/studio-chat-v2-thread.css', 'lib/studio-chat-v2.ts', 'lib/studio-chat-v2-thread.ts']

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports; lucide drawn as plain svgs; every other package is the real one)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map(ext => rel + ext).find(c => fs.existsSync(path.join(repoRoot, c)) && fs.statSync(path.join(repoRoot, c)).isFile()) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const lucideStub = new Proxy({}, { get: (_, name) => (name === '__esModule' ? true : typeof name !== 'string' ? undefined : function Icon() { return jsxRuntime.jsx('svg', { 'data-icon': name }) }) })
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
      if (id === 'lucide-react') return lucideStub
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) return nodeRequire(id)
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    const refuse = what => () => { throw new Error(`the thread must not ${what}`) }
    new Function('module', 'exports', 'require', 'process', 'fetch', 'WebSocket', compile(text, rel))(module, module.exports, require, { env }, refuse('fetch'), refuse('open a socket'))
    return module.exports
  }
}

// ---------------------------------------------------------------- a small hook runner (state, refs, memo, effects with cleanups, id) that attaches the thread's two refs to the DOM model and can unmount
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
    const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { deps: null, cleanup: undefined, effect: true }); inst.cursor++
    if (!slot.deps || !deps || deps.some((v, i) => !Object.is(v, slot.deps[i]))) { slot.deps = deps; H.effects.push(() => { if (typeof slot.cleanup === 'function') slot.cleanup(); slot.cleanup = fn() }) }
  },
  useLayoutEffect(fn, deps) { return fakeReact.useEffect(fn, deps) },
  useId() { const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { id: `id${Math.random().toString(36).slice(2, 8)}` }); inst.cursor++; return slot.id },
}
function mount(Component, getProps, attach) {
  const instances = new Map(), effects = []
  let tree = []
  function expand(node, key) {
    if (Array.isArray(node)) return node.flatMap((child, index) => expand(child, `${key}/${child?.key ?? index}`))
    if (node === null || node === undefined || typeof node === 'boolean') return []
    if (typeof node !== 'object') return [String(node)]
    if (typeof node.type === 'function') {
      const id = `${key}/${node.type.name || 'anon'}#${node.key ?? ''}`
      const inst = instances.get(id) ?? { slots: [], cursor: 0 }
      instances.set(id, inst); inst.cursor = 0
      const previous = H.ctx; H.ctx = inst
      try { return expand(node.type(node.props), id) } finally { H.ctx = previous }
    }
    if (typeof node.type === 'symbol') return expand(node.props.children, key)
    return [{ type: node.type, props: node.props, children: expand(node.props.children, `${key}/${node.type}`) }]
  }
  const all = nodes => nodes.flatMap(node => typeof node === 'string' ? [] : [node, ...all(node.children)])
  const api = {
    settle() {
      for (let round = 0; round < 60; round++) {
        H.dirty = false; H.effects = effects
        tree = expand(React.createElement(Component, getProps()), 'root')
        for (const node of all(tree)) { const ref = node.props?.ref; if (ref && typeof ref === 'object' && 'current' in ref) ref.current = attach(node) ?? null } // React attaches refs before effects run
        let guard = 0
        while (effects.length && guard++ < 200) effects.shift()()
        if (!H.dirty) return api
      }
      throw new Error('the component did not settle')
    },
    unmount() { for (const inst of instances.values()) for (const slot of inst.slots) if (slot?.effect && typeof slot.cleanup === 'function') { slot.cleanup(); slot.cleanup = undefined } },
    find: predicate => all(tree).find(predicate),
    click(node) { assert.ok(node, 'a node to click'); node.props.onClick?.({ preventDefault() {}, stopPropagation() {} }); return api.settle() },
  }
  return api.settle()
}

// ---------------------------------------------------------------- a model of the chat panel's DOM: the ScrollArea root (overflow hidden, scrollable by script and by scroll-into-view), the Radix viewport, the thread
// Screen y of the root's top is fixed; the viewport sits at the root's content top (so it moves up when the root is scrolled); an element in the thread sits at its content y in the viewport.
// Scroll events are queued and fired on flush() (the browser fires them in the next frame's scroll steps, before paint).
const ROOT_Y = 100
const W = { queue: new Set(), native: 0, log: [] }
const flush = () => { for (let round = 0; round < 10 && W.queue.size; round++) { const due = [...W.queue]; W.queue.clear(); for (const el of due) el.dispatch('scroll') } }
class FakeNode {
  constructor(name, attrs = {}, geo = {}) {
    Object.assign(this, { name, attrs: { ...attrs }, parentElement: null, listeners: {}, _top: 0, _left: 0, clientTop: 0, scroller: false, y: 0, height: 0, clientHeight: 0, contentHeight: 0, clientWidth: 400, contentWidth: 400 }, geo)
  }
  hasAttribute(name) { return name in this.attrs }
  closest(selector) { const m = /^\[([\w-]+)\]$/.exec(selector); for (let e = this; e; e = e.parentElement) if (m && e.hasAttribute(m[1])) return e; return null }
  querySelector() { return null }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn) }
  removeEventListener(type, fn) { this.listeners[type] = (this.listeners[type] || []).filter(f => f !== fn) }
  dispatch(type) { for (const fn of [...(this.listeners[type] || [])]) fn({ type, target: this }) }
  get scrollHeight() { return this.scroller ? Math.max(this.clientHeight, this.contentHeight) : this.height }
  get scrollWidth() { return Math.max(this.clientWidth, this.contentWidth) }
  get scrollTop() { return this._top }
  set scrollTop(v) { const n = Math.min(Math.max(0, this.scrollHeight - this.clientHeight), Math.max(0, Number(v) || 0)); if (n !== this._top) { this._top = n; W.queue.add(this) } }
  get scrollLeft() { return this._left }
  set scrollLeft(v) { const n = Math.min(Math.max(0, this.scrollWidth - this.clientWidth), Math.max(0, Number(v) || 0)); if (n !== this._left) { this._left = n; W.queue.add(this) } }
  scrollTo(options) { W.log.push({ scrollTo: this.name, top: options.top, behavior: options.behavior }); this.scrollTop = options.top }
  screenY() { // where the box's top is on screen
    if (!this.parentElement) return ROOT_Y
    const parent = this.parentElement
    return parent.screenY() - (parent.scroller ? parent.scrollTop : 0) + this.y
  }
  getBoundingClientRect() { const top = this.screenY(), height = this.scroller ? this.clientHeight : this.height; return { top, bottom: top + height, height, left: 0, right: 400, width: 400 } }
}
/** The browser's scrollIntoView, block axis (CSSOM View): EVERY scroll container up the chain, innermost first, an overflow-hidden one too. Written here on its own (not the helper's code). */
function nativeScrollIntoView(arg) {
  W.native++
  const block = typeof arg === 'boolean' ? (arg ? 'start' : 'end') : (arg?.block ?? 'start')
  for (let box = this.parentElement; box; box = box.parentElement) {
    if (!box.scroller) continue
    const view = box.getBoundingClientRect(), el = this.getBoundingClientRect()
    const a = el.top - view.top, b = el.bottom - view.top, h = el.bottom - el.top, v = box.clientHeight
    let d = 0
    if (block === 'start') d = a
    else if (block === 'end') d = b - v
    else if (block === 'center') d = (a + b - v) / 2
    else if (a < 0 && b > v) d = 0
    else if ((a < 0 && h < v) || (b > v && h > v)) d = a
    else if ((a < 0 && h > v) || (b > v && h < v)) d = b - v
    box.scrollTop = box.scrollTop + d
  }
}
FakeNode.prototype.scrollIntoView = nativeScrollIntoView
globalThis.HTMLElement = FakeNode // the thread reads HTMLElement.prototype.scrollIntoView (the native one) when its effect runs

/** The panel as measured live: the root 600 px tall with a scroll range of its own (rootRange: the lowest sr-only span), the viewport filling it, the thread `contentHeight` tall, its end anchor last. */
function panel({ contentHeight = 2400, rootRange = 1500 } = {}) {
  W.queue.clear(); W.native = 0; W.log = []
  const root = new FakeNode('root', { class: 'relative overflow-hidden flex-1', dir: 'ltr' }, { scroller: true, clientHeight: 600, contentHeight: rootRange, contentWidth: 440 })
  const viewport = new FakeNode('viewport', { 'data-radix-scroll-area-viewport': '' }, { scroller: true, clientHeight: 600, height: 600, contentHeight })
  const thread = new FakeNode('thread', { 'data-studio-chat-v2-thread': 'true' }, { y: 16, height: contentHeight - 32 })
  const end = new FakeNode('end', {}, { y: contentHeight - 16, height: 0 })
  const card = new FakeNode('card', { 'data-studio-chat-v2-card': '' }, { y: contentHeight - 1000, height: 900 }) // a tall card near the end (a question card on a phone)
  const low = new FakeNode('low', { 'data-cv2m-line': '' }, { y: contentHeight - 300, height: 200 }) // a line near the end: the viewport cannot bring it to its top, so a native { block: 'start' } call reaches the root
  for (const child of [thread, end, card, low]) child.parentElement = viewport
  viewport.parentElement = root
  return { root, viewport, thread, end, card, low }
}

// ---------------------------------------------------------------- shared inputs
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const NOW = new Date(2026, 11, 21, 18, 10, 0).getTime()
const at = m => new Date(2026, 11, 21, 18, m, 0).getTime()
const iso = ms => new Date(ms).toISOString()
const user = (id, ms, text) => ({ messageType: 'user', id, text, timestamp: ms })
const maya = (id, ms, text) => ({ message_id: id, session_id: 's-b', timestamp: iso(ms), type: 'chat_message', payload: { text } })
const ROWS = [
  user('u1', at(0), 'Make a 6-slide deck for the board on our Q4 operations review.'), maya('m1', at(1), 'Here is my plan for the deck.'),
  user('u2', at(2), 'Change slide 3 so it leads with cost per order.'), maya('m2', at(3), 'Here is the revised plan.'),
  user('u3', at(4), 'Looks perfect!'), maya('m3', at(5), 'Plan accepted.'),
]
function threadProps(endRef, rows = ROWS) {
  const memory = new Map()
  return {
    rows, sessionId: 's-b', removedIds: new Set(), fadingIds: new Set(), historicalActions: new Map(), messagesEndRef: endRef, now: () => NOW,
    storage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, String(v)) } },
    renderAsk: () => null, renderOutline: () => null,
  }
}
/** The REAL thread (or a variant) mounted on the panel model: its root div is the model's thread, its end div the model's end anchor. */
function mountThread(o = {}, dom = panel(), rowsRef = { rows: ROWS }) {
  const T = makeLoader(fakeReact)(THREAD, ON, o)
  const endRef = { current: null }
  const props = threadProps(endRef, rowsRef.rows)
  const view = mount(T.StudioChatV2Thread, () => (props.rows === rowsRef.rows ? props : Object.assign(props, { rows: rowsRef.rows })), node => (node.props['data-studio-chat-v2-thread'] ? dom.thread : node.props.ref === endRef ? dom.end : null))
  return { view, dom, endRef, rowsRef }
}

// ================================================================ 1. the markers and the switch-off identity
function markerSuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  nomatch('// CHAT-V2-FIX-SX', CHAT_V2_FIX_S_MARKER_RE, 'the marker is a whole token'); nomatch('// CHAT-V2-FIX-K', CHAT_V2_FIX_S_MARKER_RE, "another PK-2012-P slice's marker is not this one")
  match('x // CHAT-V2-FIX-S: y', CHAT_V2_FIX_S_MARKER_RE)
  for (const other of [CHAT_V2_MARKER_RE, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE, CHAT_V2_FIX_K_MARKER_RE, CHAT_V2_FIX_K2_MARKER_RE]) nomatch('// CHAT-V2-FIX-S', other, "no older slice's matcher takes this change's lines")
  deepEq(CHAT_V2_FIX_S_FILES, [THREAD], 'one existing app file with marked lines: the thread')
  const PINS = ['scripts/test-studio-chat-v2-fix-k.mjs', 'scripts/test-studio-chat-v2-fix-k2.mjs', 'scripts/test-studio-chat-v2-fix-r.mjs', 'scripts/test-studio-chat-v2-fix-v.mjs']
  deepEq(CHAT_V2_FIX_S_PIN_FILES, PINS, "four older proofs taught (slice K's holds the thread to its base, R's and K2's the registry and package.json, V's holds R's proof)")
  deepEq(Object.keys(CHAT_V2_FIX_S_REWRITES).sort(), [...PINS].sort(), 'one rewritten `read` line in each, none in the app')
  eq(Object.values(CHAT_V2_FIX_S_REWRITES).flat().length, 4, '... four')
  deepEq(CHAT_V2_FIX_S_NEW_FILES, [FIXS, 'scripts/studio-chat-v2-fix-s-strip.mjs', 'scripts/test-studio-chat-v2-fix-s.mjs'], 'the new files')
  for (const rel of [...CHAT_V2_FIX_S_FILES, ...CHAT_V2_FIX_S_PIN_FILES, REGISTRY, PACKAGE]) {
    const now = text(rel), base = baseSource(rel), pin = CHAT_V2_FIX_S_PIN_FILES.includes(rel)
    for (const [has, was] of CHAT_V2_FIX_S_REWRITES[rel] || []) {
      ok(now.includes(has), `${rel}: the rewritten line is there`); match(has, CHAT_V2_FIX_S_PIN_LINE_RE, `${rel}: and marked as a comment`); nomatch(was, CHAT_V2_FIX_S_MARKER_RE, `${rel}: its old text is unmarked`)
      ok(rel === 'scripts/test-studio-chat-v2-fix-k2.mjs' || has.startsWith(was.replace(/ \/\/ .*$/, '').replace(/fs\.readFileSync\(.*$/, '')), `${rel}: the rewrite only wraps the read (same start)`)
    }
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, pin ? CHAT_V2_FIX_S_PIN_LINE_RE : CHAT_V2_FIX_S_MARKER_RE, `the base ${rel} has no CHAT-V2-FIX-S marker`)
    eq(stripChatV2FixS(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    let unwrapped = now
    for (const [has, was] of CHAT_V2_FIX_S_REWRITES[rel] || []) unwrapped = unwrapped.replace(has, () => was)
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order (pure insertions)`)
    ok(added.length > 0, `${rel} is changed`)
    for (const line of added) {
      ok((pin ? CHAT_V2_FIX_S_PIN_LINE_RE : CHAT_V2_FIX_S_MARKER_RE).test(line) || /LATER-CHANGE: DECK-1, PK-2012-P slice S\b|"test:studio-chat-v2-fix-s": "node scripts\/test-studio-chat-v2-fix-s\.mjs",/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)
      for (const other of [CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE, CHAT_V2_FIX_K_MARKER_RE, CHAT_V2_FIX_K2_MARKER_RE, CHAT_V2_MARKER_RE]) nomatch(line, other, `${rel}: an added line is not another slice's`)
    }
    if (rel === THREAD) eq(added.length, 6, 'the thread: six inserted lines (the import, the viewport-only anchor, the root kept at 0 and its cleanup, "New messages" two lines)')
    if (pin) eq(added.length, 1, `${rel}: one inserted line (the import) besides the rewritten read`)
  }
  for (const rel of CHAT_V2_FIX_S_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (haveBase) eq(baseSource(rel), null, `${rel} is new`) }
  for (const rel of [...CHAT_V2_FIX_S_FILES, ...CHAT_V2_FIX_S_PIN_FILES, ...CHAT_V2_FIX_S_NEW_FILES, REGISTRY, PACKAGE]) ok(CHAT_V2_FIX_S_SCOPE_FILES.has(rel), `scope: ${rel}`)
  if (haveBase) for (const rel of UNTOUCHED) eq(text(rel), baseSource(rel), `${rel} is not touched`)
  // the registry and the package script
  const registry = text(REGISTRY)
  eq((registry.match(/^ {2}\.\.\.\(await import\('\.\/studio-chat-v2-fix-s-strip\.mjs'\)\)\.CHAT_V2_FIX_S_SCOPE_FILES, \/\/ LATER-CHANGE: DECK-1, PK-2012-P slice S [^\n]*\(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/gm) || []).length, 1, 'registered: the scope')
  eq((registry.match(/^ {2}\(await import\('\.\/studio-chat-v2-fix-s-strip\.mjs'\)\)\.stripChatV2FixS, \/\/ LATER-CHANGE: DECK-1, PK-2012-P slice S [^\n]*\(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/gm) || []).length, 1, 'registered: the strip')
  eq((text(PACKAGE).match(/^ {4}"test:studio-chat-v2-fix-s": "node scripts\/test-studio-chat-v2-fix-s\.mjs",$/gm) || []).length, 1, 'the package script')
  ok(LATER_STRIPS.includes(stripChatV2FixS), 'the live registry lists the strip')
  for (const rel of [THREAD, FIXS]) ok(LATER_CHANGE_FILES.has(rel), `the live registry scopes ${rel}`)
  eq(stripChatV2MidC(REGISTRY, registry), stripChatV2MidC(REGISTRY, stripChatV2FixS(REGISTRY, registry)), "slice C's strip takes this change's two registry lines out")
  eq(stripChatV2(REGISTRY, registry), stripChatV2(REGISTRY, stripChatV2FixS(REGISTRY, registry)), "K's (PK-2012-K) strip takes them out too")
  eq(stripChatV2MidC(PACKAGE, text(PACKAGE)), stripChatV2MidC(PACKAGE, stripChatV2FixS(PACKAGE, text(PACKAGE))), "slice C's strip takes the package line out")
  eq(stripChatV2FixS('lib/other.ts', 'x // CHAT-V2-FIX-S'), 'x // CHAT-V2-FIX-S', 'another file is left alone')
  // the thread is drawn only with the switch on (MessageList, untouched): one draw, inside the switch's branch
  const list = text(LIST)
  eq((list.match(/<StudioChatV2Thread\b/g) || []).length, 1, 'MessageList draws the thread in one place')
  ok(list.indexOf('if (studioChatV2On()) { // CHAT-V2-MID-A') < list.indexOf('<StudioChatV2Thread') && list.indexOf('if (studioChatV2On()) { // CHAT-V2-MID-A') > 0, '... inside the switch-on branch (off, MessageList draws its own rows and the thread never runs)')
  // the helper file has no side effects when it is imported (MessageList imports the thread module with the switch off too): only exports of functions and types at the top level
  const top = text(FIXS).split('\n').filter(line => line && !/^\s/.test(line) && !line.startsWith('//') && !line.startsWith('/**') && !/^}/.test(line))
  ok(top.length >= 6 && top.every(line => /^export (function|interface) /.test(line)), 'the helper file declares functions and types only')
  nomatch(text(FIXS), /\bfetch\(|WebSocket|localStorage|sessionStorage|document\.|window\./, 'it reads, stores and sends nothing')
}

// ================================================================ 2. the pure geometry
function geometrySuite(o = {}) {
  const S = makeLoader(React)(FIXS, ON, o)
  const box = { scrollTop: 300, clientHeight: 600, scrollHeight: 2400, viewTop: 100 }
  eq(S.chatV2ScrollBlock(), 'start', 'nothing: start'); eq(S.chatV2ScrollBlock(true), 'start', 'true: start'); eq(S.chatV2ScrollBlock(false), 'end', 'false: end')
  eq(S.chatV2ScrollBlock({ behavior: 'smooth' }), 'start', "the page's call ({ behavior: 'smooth' }): start"); eq(S.chatV2ScrollBlock({ block: 'end' }), 'end', 'its own block')
  eq(S.chatV2ScrollBehavior(), 'auto', 'behavior: auto by default'); eq(S.chatV2ScrollBehavior(true), 'auto', '... for a boolean'); eq(S.chatV2ScrollBehavior({ behavior: 'smooth', block: 'end' }), 'smooth', '... else its own')
  // start / end / center: the element's top / bottom / middle to the scroller's top / bottom / middle
  eq(S.chatV2ViewportTop(box, { top: 500, bottom: 560 }), 700, 'start: its top to the top')
  eq(S.chatV2ViewportTop(box, { top: 500, bottom: 560 }, { block: 'end' }), 160, 'end: its bottom to the bottom')
  eq(S.chatV2ViewportTop(box, { top: 500, bottom: 560 }, { block: 'center' }), 430, 'center: its middle to the middle')
  // nearest: nothing when it is in view or covers the view; the near edge otherwise (CSSOM's four cases)
  eq(S.chatV2ViewportTop(box, { top: 200, bottom: 300 }, { block: 'nearest' }), 300, 'nearest, in view: nothing')
  eq(S.chatV2ViewportTop(box, { top: 50, bottom: 800 }, { block: 'nearest' }), 300, 'nearest, covering the view: nothing')
  eq(S.chatV2ViewportTop(box, { top: 40, bottom: 140 }, { block: 'nearest' }), 240, 'nearest, above and short: its top to the top')
  eq(S.chatV2ViewportTop(box, { top: 650, bottom: 750 }, { block: 'nearest' }), 350, 'nearest, below and short: its bottom to the bottom')
  eq(S.chatV2ViewportTop(box, { top: 500, bottom: 1400 }, { block: 'nearest' }), 700, 'nearest, below and taller than the view: its top to the top')
  eq(S.chatV2ViewportTop({ ...box, scrollTop: 1500 }, { top: -900, bottom: 200 }, { block: 'nearest' }), 1000, '... above and taller than the view, its bottom in view: its bottom to the bottom')
  // clamped to the scroll range
  eq(S.chatV2ViewportTop(box, { top: 4000, bottom: 4000 }), 1800, 'never past the end (scrollHeight - clientHeight)')
  eq(S.chatV2ViewportTop(box, { top: -900, bottom: -880 }), 0, 'never above the top')
  eq(S.chatV2ViewportTop({ ...box, scrollHeight: 300 }, { top: 900, bottom: 900 }), 0, 'no range: 0')
  // the end anchor (the last thing in the thread, 16 px above the content's end): the page's call (start) lands at the very end; "New messages" (end) puts the anchor at the bottom edge, as the native call did
  for (const arg of [undefined, { behavior: 'smooth' }, true]) eq(S.chatV2ViewportTop(box, { top: 100 - 300 + 2384, bottom: 100 - 300 + 2384 }, arg), 1800, `the end anchor, ${JSON.stringify(arg ?? null)}: the very end`)
  for (const arg of [{ behavior: 'smooth', block: 'end' }, false]) eq(S.chatV2ViewportTop(box, { top: 100 - 300 + 2384, bottom: 100 - 300 + 2384 }, arg), 1784, `the end anchor, ${JSON.stringify(arg)}: its bottom at the bottom`)
}

// ================================================================ 3. the DOM helpers on the panel model
function domSuite(o = {}) {
  const S = makeLoader(React)(FIXS, ON, o)
  // only the viewport scrolls, to exactly where the native call puts the viewport; the root does not move
  for (const arg of [undefined, { behavior: 'smooth' }, { behavior: 'smooth', block: 'end' }, { block: 'center' }, { block: 'nearest' }, true, false]) {
    for (const [which, start] of [['card', 0], ['card', 700], ['low', 0], ['end', 700]]) {
      const a = panel(), b = panel()
      a.viewport.scrollTop = start; b.viewport.scrollTop = start; flush()
      a[which].scrollIntoView(arg); const nativeViewport = a.viewport.scrollTop
      S.scrollViewportToEnd(b.viewport, b[which], arg)
      eq(b.viewport.scrollTop, nativeViewport, `${which}, ${JSON.stringify(arg ?? null)} from ${start}: the viewport lands where the native call puts it (${nativeViewport})`)
      eq(b.root.scrollTop, 0, '... and the root does not move')
      eq(W.native, 1, '... without the native call (the one counted is the comparison\'s own)')
      deepEq(W.log.map(e => e.scrollTo), ['viewport'], '... one scrollTo, on the viewport')
      eq(W.log[0].behavior, typeof arg === 'object' && arg.behavior ? arg.behavior : 'auto', '... with the call\'s own behavior')
    }
  }
  // the regression itself, in the model: the native call on the end anchor with the page's argument moves the root
  const n = panel()
  n.end.scrollIntoView({ behavior: 'smooth' })
  ok(n.root.scrollTop > 0, `the model reproduces it: the native call scrolls the overflow-hidden root (${n.root.scrollTop} px)`)
  eq(n.viewport.scrollTop, 1800, '... while the viewport is at its end')
  // the helper on the same call: the same viewport end, the root at 0
  const f = panel()
  S.scrollViewportToEnd(f.viewport, f.end, { behavior: 'smooth' })
  eq(f.viewport.scrollTop, 1800, 'the helper: the viewport at its end'); eq(f.root.scrollTop, 0, '... the root at 0')
  // and a root something else had scrolled is put back by the helper at once
  const g = panel()
  g.root.scrollTop = 345; g.root.scrollLeft = 20
  S.scrollViewportToEnd(g.viewport, g.end, { behavior: 'smooth' })
  eq(g.root.scrollTop, 0, 'a root left scrolled is put back at once'); eq(g.root.scrollLeft, 0, '... both ways')
  // keepRootUnscrolled: at once, on every scroll of the root, and not after its cleanup
  const k = panel()
  k.root.scrollTop = 200; flush()
  const stop = S.keepRootUnscrolled(k.viewport)
  eq(k.root.scrollTop, 0, 'kept: put back at once')
  k.low.scrollIntoView({ block: 'start' })
  ok(W.native > 0 && k.root.scrollTop > 0, `a native call that reaches the root (a line near the end, block start) still runs and moves it (${k.root.scrollTop} px)`)
  flush()
  eq(k.root.scrollTop, 0, '... and the root is put back on its scroll event (before the frame is painted)')
  eq(k.viewport.scrollTop, 1800, "... while the viewport keeps the call's own scroll")
  k.card.scrollIntoView({ block: 'nearest' }); flush()
  eq(k.root.scrollTop, 0, "a card's own { block: 'nearest' } call (the question cards, slice C's lines): the root at 0")
  k.root.scrollLeft = 30; flush(); eq(k.root.scrollLeft, 0, 'a sideways scroll is put back too')
  eq((k.root.listeners.scroll || []).length, 1, 'one passive listener on the root')
  stop()
  eq((k.root.listeners.scroll || []).length, 0, 'the cleanup removes it')
  k.root.scrollTop = 120; flush(); eq(k.root.scrollTop, 120, '... and the root is no longer watched')
  // nothing happens to an element that is not a Radix viewport (or has no parent)
  const plain = new FakeNode('plain'), parent = new FakeNode('parent', {}, { scroller: true, clientHeight: 100, contentHeight: 500 })
  plain.parentElement = parent; parent.scrollTop = 50
  const noop = S.keepRootUnscrolled(plain)
  eq(parent.scrollTop, 50, 'not a Radix viewport: its parent is left alone'); eq((parent.listeners.scroll || []).length, 0, '... and not watched'); noop()
  eq(S.chatV2ScrollRoot(new FakeNode('lonely', { 'data-radix-scroll-area-viewport': '' })), null, 'a viewport with no parent: no root')
  const lone = new FakeNode('lone', { 'data-radix-scroll-area-viewport': '' })
  S.unscrollChatV2Root(lone); eq(lone.scrollTop, 0, '... and nothing to put back')
}

// ================================================================ 4. the thread, on the panel model
function threadSuite(o = {}) {
  // the page's "scroll to the end when messages arrive" (app/builder/page.tsx: messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })) and the list's ({ behavior: "smooth" }) both call the anchor's own scrollIntoView
  const { view, dom, endRef } = mountThread(o)
  eq(endRef.current, dom.end, 'the end anchor is the model\'s')
  ok(Object.prototype.hasOwnProperty.call(dom.end, 'scrollIntoView'), 'the thread put its own scrollIntoView on the end anchor')
  dom.end.scrollIntoView({ behavior: 'smooth' })
  eq(dom.viewport.scrollTop, 1800, "the page's call: the viewport at its end (where the native call put it)")
  eq(dom.root.scrollTop, 0, '... and the ScrollArea root at 0 (the regression: it was scrolled up hundreds of pixels)')
  flush(); eq(dom.root.scrollTop, 0, '... still at 0 a frame later')
  eq(W.native, 0, '... without the native scrollIntoView')
  deepEq(W.log.map(e => [e.scrollTo, e.behavior]), [['viewport', 'smooth']], '... one smooth scroll, of the viewport')
  // the content grows for a moment (an in-app switch: the old rows go, the new ones arrive), the root's own range with it, and the page calls again
  dom.viewport.contentHeight = 3600; dom.root.contentHeight = 2600; dom.end.y = 3584
  dom.end.scrollIntoView({ behavior: 'smooth' })
  eq(dom.viewport.scrollTop, 3000, 'taller for a moment: the viewport at its new end')
  eq(dom.root.scrollTop, 0, '... the root still at 0')
  dom.viewport.contentHeight = 2400; dom.root.contentHeight = 1500; dom.end.y = 2384; dom.viewport.scrollTop = dom.viewport.scrollTop; flush()
  // a card's own native { block: "nearest" } call (the question cards, slice C's lines; their files are untouched) is put back on the root's scroll event
  dom.viewport.scrollTop = 0; flush()
  dom.card.scrollIntoView({ block: 'nearest' }); flush()
  eq(dom.root.scrollTop, 0, "a card's own { block: 'nearest' } call: the root at 0")
  eq(dom.viewport.scrollTop, 1400, '... the viewport keeps its scroll to the card')
  dom.low.scrollIntoView({ block: 'start' })
  ok(dom.root.scrollTop > 0, `any other native call that reaches the root moves it (${dom.root.scrollTop} px) ...`)
  flush()
  eq(dom.root.scrollTop, 0, '... and the thread puts it back on its scroll event')
  dom.root.scrollTop = 250; flush()
  eq(dom.root.scrollTop, 0, 'whatever moved it (focus, the browser): put back')
  // while you read higher up, a new message does not move you (unchanged): "New messages" is offered; pressing it scrolls the viewport only
  dom.viewport.scrollTop = 0; flush()
  dom.root.dispatch('wheel'); dom.viewport.scrollTop = 200; flush()
  W.log = []
  dom.end.scrollIntoView({ behavior: 'smooth' })
  eq(dom.viewport.scrollTop, 200, 'reading higher up: the page\'s call does not move you')
  deepEq(W.log, [], '... nothing is scrolled')
  view.settle()
  const button = view.find(node => node.props?.['data-studio-chat-v2-new-messages'] === '')
  ok(button, '... "New messages" is offered')
  const saved = { native: W.native, log: W.log, queue: new Set(W.queue) }
  const twin = panel(); twin.viewport.scrollTop = 200; twin.end.scrollIntoView({ behavior: 'smooth', block: 'end' }); const nativeEnd = twin.viewport.scrollTop // the native call's place, on a twin panel
  Object.assign(W, { native: saved.native, log: saved.log, queue: saved.queue })
  const nativeBefore = W.native
  view.click(button)
  eq(dom.viewport.scrollTop, nativeEnd, `"New messages": the viewport where the native call put it (the anchor at its bottom edge, ${nativeEnd})`)
  eq(dom.root.scrollTop, 0, '... the root at 0')
  eq(W.native, nativeBefore, '... without the native call')
  deepEq(W.log.map(e => [e.scrollTo, e.behavior]), [['viewport', 'smooth']], '... one smooth scroll of the viewport')
  ok(!view.find(node => node.props?.['data-studio-chat-v2-new-messages'] === ''), '... and the offer goes')
  // unmount: the listener and the anchor's own scrollIntoView go
  view.unmount()
  eq((dom.root.listeners.scroll || []).length, 0, 'unmounted: the root is no longer watched')
  ok(!Object.prototype.hasOwnProperty.call(dom.end, 'scrollIntoView'), "... and the anchor's own scrollIntoView is gone")
}

// The base thread (the regression), on the same model: the page's call leaves the root scrolled; a card's call too.
function baseSuite() {
  const base = baseSource(THREAD)
  if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: the base thread run is skipped)`); return }
  const { view, dom } = mountThread({ [THREAD]: base })
  dom.end.scrollIntoView({ behavior: 'smooth' }); flush()
  ok(dom.root.scrollTop > 300, `the base thread: the root is left scrolled by ${dom.root.scrollTop} px (the regression, reproduced)`)
  eq(dom.viewport.scrollTop, 1800, '... with the viewport at its end')
  dom.root.scrollTop = 0; dom.viewport.scrollTop = 0; flush()
  dom.low.scrollIntoView({ block: 'start' }); flush()
  ok(dom.root.scrollTop > 0, "the base thread: another native call that reaches the root leaves it scrolled too")
  view.unmount()
}

// ================================================================ 6. mutants: each load-bearing line, changed, is caught
const IMPORT_LINE = 'import { keepRootUnscrolled, scrollViewportToEnd } from "@/components/builder/chat-v2/studio-chat-v2-fix-s"'
const MUTANTS = [
  [THREAD, 'if (stuck.current) scrollViewportToEnd(viewport, end, arg); else setShow(true)', 'if (stuck.current) native.call(end, arg); else setShow(true)', 'the native call back in (the regression)', threadSuite],
  [THREAD, 'const unpinRoot = keepRootUnscrolled(viewport)', 'const unpinRoot = () => {}', 'no root reset', threadSuite],
  [THREAD, '      unpinRoot() // CHAT-V2-FIX-S', '', 'the listener left behind on unmount', threadSuite],
  [THREAD, 'if (end && viewport) { scrollViewportToEnd(viewport, end, { behavior: "smooth", block: "end" }); return }', 'if (false) { return }', '"New messages" through the native call', threadSuite],
  [THREAD, 'scrollViewportToEnd(viewport, end, { behavior: "smooth", block: "end" })', 'scrollViewportToEnd(viewport, end, { block: "end" })', '"New messages" not smooth', threadSuite],
  [FIXS, '  viewport.scrollTo({ top, behavior: chatV2ScrollBehavior(arg) })', '  const wrong = viewport.parentElement ?? viewport; wrong.scrollTo({ top, behavior: chatV2ScrollBehavior(arg) })', 'the wrong element scrolled (the root)', domSuite],
  [FIXS, '  viewport.scrollTo({ top, behavior: chatV2ScrollBehavior(arg) })\n  unscrollChatV2Root(viewport)', '  viewport.scrollTo({ top, behavior: chatV2ScrollBehavior(arg) })', 'no reset after the scroll', domSuite],
  [FIXS, '  root.addEventListener("scroll", reset, { passive: true })', '', 'the root reset only once, not watched', domSuite],
  [FIXS, '  if (root.scrollLeft !== 0) root.scrollLeft = 0', '', 'a sideways scroll left', domSuite],
  [FIXS, '  if (!viewport.hasAttribute("data-radix-scroll-area-viewport")) return null', '', 'any element taken for a viewport', domSuite],
  [FIXS, '  return arg?.block ?? "start"', '  return arg?.block ?? "end"', 'the default block "end"', geometrySuite],
  [FIXS, '    case "start": delta = top; break', '    case "start": delta = bottom - view; break', 'start aligned as end', geometrySuite],
  [FIXS, '    case "center": delta = (top + bottom) / 2 - view / 2; break', '    case "center": delta = top; break', 'center aligned as start', geometrySuite],
  [FIXS, '      if (aOut && bOut) delta = 0', '      if (aOut && bOut) delta = top', 'nearest moves a covering element', geometrySuite],
  [FIXS, '      else if ((aOut && height < view) || (bOut && height > view)) delta = top', '      else if (aOut) delta = top', 'nearest: a tall element below aligned by its bottom', geometrySuite],
  [FIXS, '  return Math.min(max, Math.max(0, box.scrollTop + delta))', '  return box.scrollTop + delta', 'not clamped', geometrySuite],
  [FIXS, '  return typeof arg === "object" && arg !== null && arg.behavior ? arg.behavior : "auto"', '  return "auto"', 'the behavior dropped', geometrySuite],
  [THREAD, IMPORT_LINE + ' // CHAT-V2-FIX-S', IMPORT_LINE, 'an added line unmarked', markerSuite],
  ['scripts/test-studio-chat-v2-fix-k2.mjs', "const read = rel => stripChatV2FixS(rel, stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))", "const read = rel => stripChatV2FixS(rel, stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'latin1')))", 'a taught read changed beyond the wrap', markerSuite],
  [REGISTRY, "  (await import('./studio-chat-v2-fix-s-strip.mjs')).stripChatV2FixS,", "  // (await import('./studio-chat-v2-fix-s-strip.mjs')).stripChatV2FixS,", 'the strip not registered', markerSuite],
  [LIST, 'if (studioChatV2On()) { // CHAT-V2-MID-A', 'if (true) { // CHAT-V2-MID-A', 'the thread drawn with the switch off', markerSuite],
  [FIXS, 'export function chatV2ScrollBlock(', 'globalThis.x = 1\nexport function chatV2ScrollBlock(', 'a side effect at import', markerSuite],
]
async function mutantSuite() {
  counting = false
  let caught = 0
  try {
    for (const [rel, from, to, label, suite] of MUTANTS) {
      const original = read(rel)
      assert.ok(original.includes(from), `mutant "${label}": its line is in ${rel}`)
      const changed = original.replace(from, () => to)
      assert.notEqual(changed, original, `mutant "${label}" changes ${rel}`)
      let failed = false
      try { await suite({ [rel]: changed }) } catch (error) { failed = true; if (process.env.STUDIO_CHAT_V2_FIX_S_VERBOSE) console.log(`  mutant "${label}": ${String(error?.message ?? error).split('\n')[0].slice(0, 160)}`) }
      assert.ok(failed, `mutant "${label}" is caught`)
      caught++
    }
  } finally { counting = true }
  eq(caught, MUTANTS.length, `${MUTANTS.length} mutants, all caught`)
}

// ================================================================ run
const suites = [['markers', markerSuite], ['geometry', geometrySuite], ['dom', domSuite], ['thread', threadSuite], ['base thread', baseSuite], ['mutants', mutantSuite]]
for (const [name, suite] of suites) {
  const before = checks
  await suite()
  console.log(`ok ${name} (${checks - before} checks)`)
}
console.log(`PASS test-studio-chat-v2-fix-s: ${checks} checks, ${MUTANTS.length} mutants`)
