// PK-2012-L slice A (DECK-1, 21 Dec 2026): the Studio chat thread in the approved design (Studio Chat · The Middle). Same switch as PK-2012-K: NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true"), default off,
// counted only in the Studio shell.
//
// Run: node scripts/test-studio-chat-v2-mid-a.mjs   (plain node: transpile + vm + react-dom/server and a small hook runner, no network, no browser, no env)
//   STUDIO_CHAT_V2_MID_A_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 4fe28b0b, the uat head this is rebased on: K and slices D and B merged).
//
// Proven on the REAL lib, thread, MessageList branch and CSS:
//   1. the switch: exact "true", default off, Studio shell only;
//   2. switch off: MessageList, the change registry, package.json and the two taught older tests are the base's byte for byte once the marked lines come out; every added line is marked, the base has no such marker;
//      and the REAL MessageList with the switch off (unset, "false", "TRUE") renders exactly what the base MessageList renders for the same transcript;
//   3. the pure rules: row times, day words, the clock, elapsed time, turns (Maya's header once per run of her rows), answered asks as one line (exact choice / own words / earlier / started on its own),
//      slide tags for your own @[Slide N] tokens, tables and code, folding, the waiting words, the after-reload marker (kinds and times only) and its words;
//   4. the thread drawn: your words in a right-hand bubble with the time under it, Maya's photo/name/time once per turn, day dividers, old asks as one line, one waiting line, the loading rows, the
//      history card, the ready words without a result card, Copy, and every card through its slot (the question card, the outline, the whole-deck card, Undo, the notes, the tail, the recovery card);
//   5. the thread run (a hook runner): the after-reload line (written in one page load, drawn in the next, never in the same), Copy, the elapsed time ticking;
//   6. the REAL MessageList with the switch on draws the thread from the same rows and hands it the same handlers (a live ask is the real question card with its own action id);
//   7. the CSS: every selector scoped to the thread's markers, the design's palette, sizes and contrast (4.5:1 for every text), 32 px controls with a 44 px touch area, dark, reduced motion;
//   8. mutants: each load-bearing line, changed, is caught.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripSimpleSlide } from './studio-simple-slide-strip.mjs' // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_MID_A_BASE || '4fe28b0b'
const read = rel => stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const LIB = 'lib/studio-chat-v2-thread.ts'
const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2-thread.css'
const LIST = 'components/builder/message-list.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports; lucide drawn as marked svgs; every other package is the real one)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', '/index.ts', '/index.tsx', ''].map(ext => rel + ext).find(c => fs.existsSync(path.join(repoRoot, c)) && fs.statSync(path.join(repoRoot, c)).isFile()) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size, 'data-stroke': props.strokeWidth, 'aria-hidden': props['aria-hidden'] }) }, { displayName: name })
} })
const sent = []
const STUBS = { 'lucide-react': lucideStub }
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
    const refuse = what => () => { sent.push(what); throw new Error(`the thread must not ${what}`) }
    new Function('module', 'exports', 'require', 'process', 'fetch', 'WebSocket', compile(text, rel))(module, module.exports, require, { env }, refuse('fetch'), refuse('open a socket'))
    return module.exports
  }
}
const ssrLoad = makeLoader(React)

// ---------------------------------------------------------------- a small hook runner (state, refs, memo, effects, id), so the test can click and tick it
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
  useId() { const inst = H.ctx, slot = (inst.slots[inst.cursor] ??= { id: `id${Math.random().toString(36).slice(2, 8)}` }); inst.cursor++; return slot.id },
}
const textOf = node => typeof node === 'string' ? node : node.children.map(textOf).join('')
function mount(Component, getProps) {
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
        let guard = 0
        while (effects.length && guard++ < 200) effects.shift()()
        if (!H.dirty) return api
      }
      throw new Error('the component did not settle')
    },
    nodes: () => all(tree),
    find: predicate => api.nodes().find(predicate),
    findAll: predicate => api.nodes().filter(predicate),
    click(node) { assert.ok(node, 'a node to click'); node.props.onClick?.({ preventDefault() {}, stopPropagation() {}, target: {}, currentTarget: {} }); return api.settle() },
    text: () => tree.map(textOf).join(''),
  }
  return api.settle()
}
function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed))
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)) }, map }
}
const timers = []
function withFakeTimers(fn) {
  const saved = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, raf: globalThis.requestAnimationFrame }
  globalThis.setInterval = cb => { timers.push(cb); return timers.length }
  globalThis.clearInterval = () => {}
  globalThis.setTimeout = () => 0
  globalThis.clearTimeout = () => {}
  globalThis.requestAnimationFrame = () => 0
  try { return fn() } finally {
    globalThis.setInterval = saved.setInterval; globalThis.clearInterval = saved.clearInterval; globalThis.setTimeout = saved.setTimeout; globalThis.clearTimeout = saved.clearTimeout
    if (saved.raf) globalThis.requestAnimationFrame = saved.raf; else delete globalThis.requestAnimationFrame
  }
}

// ---------------------------------------------------------------- shared inputs (local times: the thread speaks the person's own day and clock)
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const NOW = new Date(2026, 11, 21, 15, 0, 0).getTime() // Monday 21 Dec 2026, 3 pm local
const at = (dayOffset, h, m) => new Date(2026, 11, 21 + dayOffset, h, m, 0).getTime()
const iso = ms => new Date(ms).toISOString()
const clock = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
const MENTION = 'Use @[Slide 3: Three drivers] as the opener'
const TABLE = 'Here are the numbers.\n\n| Region | Revenue |\n|---|---|\n| North | 12 |\n| South | 9 |'
const OUTLINE_ACTIONS = [{ label: 'Looks perfect', value: 'accept_strawman:x1', primary: true, requires_input: false }, { label: 'Make changes', value: 'request_changes', primary: false, requires_input: false }]
const QSET = { questions: [
  { id: 'aud', text: 'Who is it for?', suggestions: [{ label: 'Board of directors' }, { label: 'Investors' }] },
  { id: 'len', text: 'How long?', suggestions: [{ label: '15 minutes' }, { label: '30 minutes' }] },
] }
const dir = (id, type, ms, payload, extra = {}) => ({ message_id: id, session_id: 's1', timestamp: iso(ms), type, payload, ...extra })
const user = (id, ms, text, extra = {}) => ({ messageType: 'user', id, text, timestamp: ms, ...extra })
function fixtureRows() {
  return [
    user('u1', at(-1, 16, 0), MENTION, { attachments: [{ id: 'f1', name: 'q3-results.xlsx', size: 10, type: 'application/vnd.ms-excel' }] }),
    dir('m1', 'chat_message', at(-1, 16, 1), { text: 'Here is a plan for your board deck.' }),
    dir('m2', 'chat_message', at(-1, 16, 2), { text: 'It has eight slides.', sub_title: 'About 15 minutes', list_items: ['Opener', 'Three drivers'] }),
    dir('a1', 'action_request', at(-1, 16, 3), { prompt_text: 'Does this outline look good?', actions: OUTLINE_ACTIONS }),
    user('u2', at(-1, 16, 4), 'Looks perfect'),
    dir('q1', 'action_request', at(0, 10, 0), { prompt_text: 'Quick questions', actions: [{ label: 'Skip questions', value: 'skip', primary: false, requires_input: false }], question_set: QSET }),
    user('u3', at(0, 10, 1), 'Answers: Board of directors · 15 minutes'),
    dir('q2', 'action_request', at(0, 10, 2), { prompt_text: 'Pick a theme', actions: [{ label: 'Teal', value: 'teal', primary: true, requires_input: false }] }),
    dir('g1', 'action_request', at(0, 10, 3), { prompt_text: 'Does this outline look good?', actions: OUTLINE_ACTIONS }),
    { message_id: 'th1', type: 'thinking_stream', messages: [dir('t1', 'chat_message', at(0, 10, 4), { text: 'Reading your brief' }), dir('t2', 'chat_message', at(0, 10, 4), { text: 'Drafting slide 4' })] },
    { message_id: 'c1', type: 'combined_strawman', slideUpdate: dir('su1', 'slide_update', at(0, 10, 5), { metadata: { main_title: 'Board deck' }, slides: [] }), presentationUrl: dir('pu1', 'presentation_url', at(0, 10, 5), { url: 'https://example.test/p', message: 'Your deck is ready.', slide_count: 8 }), actionRequest: null },
    dir('sb', 'slide_update', at(0, 10, 5), { is_blank: true, slides: [] }),
    dir('m3', 'chat_message', at(0, 10, 6), { text: TABLE }),
    dir('L1', 'action_request', at(0, 10, 7), { prompt_text: 'Which chart?', actions: [{ label: 'Bar', value: 'bar', primary: true, requires_input: false }] }),
    dir('B1', 'action_request', at(0, 10, 8), { prompt_text: 'Apply to every slide?', actions: [] }),
    dir('Bh', 'action_request', at(0, 10, 8), { prompt_text: 'broken', actions: [] }),
    dir('pu2', 'presentation_url', at(0, 10, 9), { url: 'https://example.test/p' }),
  ]
}
const HISTORY = new Map([['a1', 'answered'], ['q1', 'answered'], ['q2', 'earlier'], ['g1', 'earlier']])
const el = (tag, attrs, ...children) => React.createElement(tag, attrs, ...children)
const slotCalls = { ask: [], outline: [], bulk: [], undo: [] }
function threadProps(extra = {}) {
  for (const k in slotCalls) slotCalls[k] = []
  return {
    rows: fixtureRows(), sessionId: 'session-ssr', removedIds: new Set(), fadingIds: new Set(), historicalActions: HISTORY, activeBeforeLock: new Set(['g1', 'L1']), building: true,
    messagesEndRef: { current: null }, now: () => NOW, formatClock: clock, storage: memoryStorage(),
    renderAsk: ask => { slotCalls.ask.push(ask.message_id); return el('div', { 'data-slot': 'ask', 'data-id': ask.message_id }) },
    renderOutline: update => { slotCalls.outline.push(update.message_id); return el('div', { 'data-slot': 'outline', 'data-id': update.message_id }) },
    renderBulk: (ask, index) => { slotCalls.bulk.push([ask.message_id, index]); return ask.message_id === 'B1' ? el('div', { 'data-slot': 'bulk' }) : ask.message_id === 'Bh' ? null : undefined },
    renderUndo: id => { slotCalls.undo.push(id); return id === 'm3' ? el('span', { 'data-slot': 'undo' }, 'Undo') : null },
    welcome: el('div', { 'data-slot': 'welcome' }), starters: el('div', { 'data-slot': 'starters' }), tail: el('div', { 'data-slot': 'tail' }), recovery: el('div', { 'data-slot': 'recovery' }),
    currentStatus: { status: 'thinking', text: 'Reading your brief' }, pulse: true, cleanNarrationActive: null,
    ...extra,
  }
}
const countOf = (html, re) => (html.match(new RegExp(re.source, 'g')) || []).length
const indexOf = (html, text) => { const i = html.indexOf(text); assert.ok(i >= 0, `"${text}" is drawn`); return i }

// ================================================================ 1. + 3. the switch and the pure rules
function libSuite(o = {}) {
  const L = ssrLoad(LIB, ON, o)
  eq(ssrLoad(LIB, ON, o).studioChatV2On(), true, 'the switch: exact "true" in the Studio shell')
  eq(ssrLoad(LIB, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }, o).studioChatV2On(), false, '"TRUE" is not "true"')
  eq(ssrLoad(LIB, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, o).studioChatV2On(), false, '"false" is off')
  eq(ssrLoad(LIB, SHELL, o).studioChatV2On(), false, 'unset is off')
  eq(ssrLoad(LIB, { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }, o).studioChatV2On(), false, 'outside the Studio shell it does not count')
  eq(L.CHAT_V2_MAYA_PHOTO, '/companions/maya/icon-96.webp', "Maya's photo is K's")
  eq(L.CHAT_V2_THREAD_WORDS.maya, 'Maya', 'her name')
  // row times
  eq(L.chatV2RowTime({ messageType: 'user', timestamp: 1234 }), 1234, 'a user turn: its number')
  eq(L.chatV2RowTime({ type: 'chat_message', clientTimestamp: 99, timestamp: '2026-12-21T10:00:00Z' }), 99, 'a Director frame: its client time first')
  eq(L.chatV2RowTime({ type: 'chat_message', timestamp: '2026-12-21T10:00:00' }), Date.parse('2026-12-21T10:00:00Z'), 'a timestamp naming no zone is UTC')
  eq(L.chatV2RowTime({ type: 'chat_message', timestamp: '2026-12-21T10:00:00+02:00' }), Date.parse('2026-12-21T08:00:00Z'), 'a timestamp with a zone keeps it')
  eq(L.chatV2RowTime({ type: 'combined_strawman', slideUpdate: { timestamp: '2026-12-21T10:00:00Z' } }), Date.parse('2026-12-21T10:00:00Z'), 'a combined row: its outline time')
  eq(L.chatV2RowTime({ type: 'thinking_stream', messages: [{ timestamp: '2026-12-21T09:00:00Z' }, { timestamp: '2026-12-21T09:05:00Z' }] }), Date.parse('2026-12-21T09:00:00Z'), 'a thought group: its first thought')
  ok(Number.isNaN(L.chatV2RowTime({ type: 'chat_message' })) && Number.isNaN(L.chatV2RowTime(null)), 'no time: NaN')
  // day words and the clock
  eq(L.chatV2DayLabel(at(0, 0, 1), NOW), 'Today', 'today')
  eq(L.chatV2DayLabel(at(-1, 23, 59), NOW), 'Yesterday', 'yesterday, up to the last minute')
  eq(L.chatV2DayLabel(at(-7, 12, 0), NOW), 'Mon 14 Dec', 'an older day this year: weekday, day, month')
  eq(L.chatV2DayLabel(new Date(2025, 11, 30, 12, 0).getTime(), NOW), 'Tue 30 Dec 2025', 'another year: with the year')
  eq(L.chatV2DayLabel(Number.NaN, NOW), '', 'no time: no words')
  eq(L.chatV2Clock(at(0, 9, 5), clock), '9:05', 'the clock in the given style')
  ok(L.chatV2Clock(at(0, 9, 5)).length > 0, "the person's own clock style by default (the browser's locale)")
  eq(L.chatV2Clock(Number.NaN), '', 'no time: no clock')
  eq(L.chatV2Elapsed(1000, 66000), '1:05', 'elapsed m:ss'); eq(L.chatV2Elapsed(5000, 1000), '0:00', 'never below zero'); eq(L.chatV2Elapsed(null, 1000), null, 'no start: none')
  // turns
  const row = (speaker, time, extra = {}) => ({ speaker, time, ...extra })
  const plan = L.chatV2Layout([row('user', at(-1, 9, 0)), row('maya', at(-1, 9, 1)), row('maya', at(-1, 9, 2)), row(null, at(-1, 9, 3)), row('maya', at(-1, 9, 4)), row('user', at(0, 9, 0)), row('user', at(0, 9, 1)), row('maya', at(0, 9, 2)), row('maya', at(0, 9, 3), { breakBefore: true }), row('maya', at(0, 9, 4), { breakAfter: true }), row('maya', at(0, 9, 5))], NOW)
  deepEq(plan.map(item => item.kind === 'turn' ? `${item.speaker}:${item.rows.join('+')}` : item.kind === 'day' ? `day:${item.label}` : `${item.kind}@${item.at}`),
    ['day:Yesterday', 'user:0', 'maya:1+2+4', 'day:Today', 'user:5+6', 'maya:7', 'before@8', 'maya:8+9', 'after@9', 'maya:10'],
    "a turn is a run of one speaker's rows; a row that draws nothing does not break it; a day, a note or the other speaker does")
  eq(plan.find(item => item.kind === 'turn' && item.speaker === 'maya').time, at(-1, 9, 1), "a turn's time is its first row's")
  deepEq(L.chatV2Layout([row('maya', Number.NaN), row('maya', Number.NaN)], NOW).map(i => i.kind), ['turn'], 'rows without a time still share a turn, with no day divider')
  // answered asks
  const rows = fixtureRows()
  const ask = id => rows.find(r => r.message_id === id)
  const index = id => rows.findIndex(r => r.message_id === id)
  deepEq(L.chatV2AskLine(rows, index('a1'), ask('a1'), 'answered', { autoStarted: false, building: false }), { kind: 'exact', parts: ['Looks perfect'] }, "a button's label echoed: the exact choice")
  deepEq(L.chatV2AskLine(rows, index('q1'), ask('q1'), 'answered', { autoStarted: false, building: false }), { kind: 'exact', parts: ['Board of directors', '15 minutes'] }, '"Answers: A · B" all offered: each choice, in order')
  const typed = [ask('q1'), user('x', 1, 'Answers: Board of directors · a short one')]
  deepEq(L.chatV2AskLine(typed, 0, ask('q1'), 'answered', { autoStarted: false, building: false }), { kind: 'own' }, 'one typed part: in your own words')
  deepEq(L.chatV2AskLine([ask('a1'), user('x', 1, 'yes but shorter')], 0, ask('a1'), 'answered', { autoStarted: false, building: false }), { kind: 'own' }, 'a typed reply: in your own words')
  deepEq(L.chatV2AskLine([ask('a1')], 0, ask('a1'), 'answered', { autoStarted: false, building: false }), { kind: 'answered' }, 'no reply in the thread: just answered')
  deepEq(L.chatV2AskLine([ask('a1'), ask('q2'), user('x', 1, 'Looks perfect')], 0, ask('a1'), 'answered', { autoStarted: false, building: false }), { kind: 'answered' }, 'another ask before the reply: the reply is not this ask\'s')
  deepEq(L.chatV2AskLine(rows, index('q2'), ask('q2'), 'earlier', { autoStarted: false, building: true }), { kind: 'earlier' }, 'an unanswered older ask: an earlier step')
  deepEq(L.chatV2AskLine(rows, index('g1'), ask('g1'), 'earlier', { autoStarted: true, building: true }), { kind: 'auto', building: true }, 'an outline gate the build moved past: started on its own, while building')
  deepEq(L.chatV2AskLine(rows, index('g1'), ask('g1'), 'earlier', { autoStarted: true, building: false }), { kind: 'auto', building: false }, '... and after it')
  deepEq([...L.chatV2AutoStarted(new Set(['g1', 'g2', 'L1']), new Map([['g1', 'earlier'], ['g2', 'answered'], ['g3', 'earlier']]))], ['g1'], 'started on its own: open before the lock, an earlier step after it')
  deepEq([...L.chatV2AutoStarted(null, new Map([['g1', 'earlier']]))], [], 'no list before the lock: none')
  // your slide tags
  deepEq(L.chatV2SplitMentions('Fix @[Slide 3: Three drivers] and @[Slide 12] please').map(p => p.kind === 'slide' ? `[${L.chatV2SlideTag(p)}]` : p.text), ['Fix ', '[Slide 3 · Three drivers]', ' and ', '[Slide 12]', ' please'], 'each @[Slide N: Title] token is a tag')
  deepEq(L.chatV2SplitMentions('see [Slide 3] and @[Slide x]').map(p => p.kind), ['text'], 'anything else stays your words')
  deepEq(L.chatV2SplitMentions(''), [], 'nothing: no parts')
  // tables, code, folding, Copy
  deepEq(L.chatV2HasTableOrCode(TABLE), { table: true, code: false }, 'a table')
  deepEq(L.chatV2HasTableOrCode('Try:\n\n```\nnpm run x\n```'), { table: false, code: true }, 'fenced code')
  deepEq(L.chatV2HasTableOrCode('Line one\n\n    indented code'), { table: false, code: true }, 'an indented block')
  deepEq(L.chatV2HasTableOrCode('Just words | with a bar'), { table: false, code: false }, 'plain words')
  eq(L.CHAT_V2_FOLD_OVER, 14, 'answers over 14 lines fold')
  eq(L.chatV2ShouldFold(14 * 20, 20), false, '14 lines: no fold'); eq(L.chatV2ShouldFold(15 * 20, 20), true, '15 lines: folds'); eq(L.chatV2ShouldFold(500, 0), false, 'no line height: no fold')
  eq(L.chatV2OffersCopy('short', false), false, 'a short plain answer: no Copy'); eq(L.chatV2OffersCopy('short', true), true, 'a long answer: Copy'); eq(L.chatV2OffersCopy(TABLE, false), true, 'a table: Copy')
  // waiting words
  eq(L.chatV2WaitingWords(false, 'x'), null, 'nothing to wait for: no line')
  eq(L.chatV2WaitingWords(true, '  Reading your brief  '), 'Reading your brief', "Director's own status words")
  eq(L.chatV2WaitingWords(true, ''), 'Working on it…', 'else "Working on it…" (no step words of our own)')
  // the after-reload marker
  const store = memoryStorage()
  L.chatV2GapRecord(store, 's1', [{ kind: 'directions', at: 20 }, { kind: 'stop', at: 10 }, { kind: 'bogus', at: 5 }, { kind: 'stop', at: Number.NaN }])
  L.chatV2GapRecord(store, 's1', [{ kind: 'stop', at: 10 }])
  deepEq(L.chatV2GapRead(store, 's1'), [{ kind: 'stop', at: 10 }, { kind: 'directions', at: 20 }], 'kinds and times, oldest first, once each; anything else is dropped')
  const saved = JSON.parse(store.getItem(L.CHAT_V2_GAP_KEY))
  deepEq(Object.keys(saved).sort(), ['order', 'sessions'], 'the stored marker holds sessions and their order only')
  ok(saved.sessions.s1.every(e => deepEq(Object.keys(e).sort(), ['at', 'kind']) === undefined), 'each entry: a kind and a time, no words')
  eq(L.CHAT_V2_GAP_KEY, 'deckster.studio-chat-v2.gaps.v1', 'one per-browser key')
  deepEq(L.chatV2GapRead(store, 'other'), [], 'another session: nothing'); deepEq(L.chatV2GapRead(null, 's1'), [], 'no storage: nothing')
  const broken = memoryStorage({ [L.CHAT_V2_GAP_KEY]: '{not json' })
  deepEq(L.chatV2GapRead(broken, 's1'), [], 'a broken marker reads as nothing')
  L.chatV2GapRecord(broken, 's1', [{ kind: 'agent', at: 1 }]); deepEq(L.chatV2GapRead(broken, 's1'), [{ kind: 'agent', at: 1 }], '... and is written over')
  L.chatV2GapRecord({ getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }, 's1', [{ kind: 'stop', at: 1 }])
  ok(true, 'a storage that throws is ignored')
  const many = memoryStorage()
  for (let i = 0; i < L.CHAT_V2_GAP_MAX_SESSIONS + 5; i++) L.chatV2GapRecord(many, `s${i}`, [{ kind: 'stop', at: i }])
  const kept = JSON.parse(many.getItem(L.CHAT_V2_GAP_KEY))
  eq(Object.keys(kept.sessions).length, 40, 'at most 40 sessions'); ok(!('s0' in kept.sessions) && 's44' in kept.sessions, 'the oldest go first')
  L.chatV2GapRecord(many, 's44', Array.from({ length: 70 }, (_, i) => ({ kind: 'directions', at: 1000 + i })))
  eq(L.chatV2GapRead(many, 's44').length, 60, 'at most 60 entries a session, the newest kept'); eq(L.chatV2GapRead(many, 's44')[59].at, 1069, '... the newest')
  eq(L.chatV2GapWords(['stop', 'directions', 'agent']), "The stop, your directions and the agent build's card were not kept. Your slides were.", "the design's words")
  eq(L.chatV2GapWords(['stop']), 'The stop was not kept. Your slides were.', 'one thing: was')
  eq(L.chatV2GapWords(['directions', 'directions']), 'Your directions were not kept. Your slides were.', 'each kind once')
  eq(L.chatV2HeldNow({ phase: 'stopped', control: 'running' }), true, 'a build stopped now is shown as held'); eq(L.chatV2HeldNow({ phase: 'building', control: 'stopped' }), true, '... by its control too')
  eq(L.chatV2HeldNow({ phase: 'paused', control: 'running' }), true, 'paused too'); eq(L.chatV2HeldNow({ phase: 'building', control: 'running' }), false, 'a running build is not'); eq(L.chatV2HeldNow(null), false, 'no build')
  eq(L.chatV2GapWords(['pause', 'stop']), 'The pause and the stop were not kept. Your slides were.', 'two things: and')
  eq(L.chatV2GapWords([]), null, 'nothing: no line')
  const places = L.chatV2GapPlaces([{ kind: 'stop', at: 15 }, { kind: 'directions', at: 16 }, { kind: 'agent', at: 5 }, { kind: 'pause', at: 99 }], [10, 20, Number.NaN, 30])
  deepEq([...places.entries()], [[0, ['stop', 'directions']], [-1, ['agent']], [3, ['pause']]], 'after the last drawn row at or before its time (rows that draw nothing skipped); one line per place')
  deepEq(L.chatV2NoteEntries([{ kind: 'stopped', at: 1 }, { kind: 'applied', at: 2 }, { kind: 'directions', at: 3 }, { kind: 'paused', at: 'x' }, { kind: 'paused', at: 4 }]), [{ kind: 'stop', at: 1 }, { kind: 'directions', at: 3 }, { kind: 'pause', at: 4 }], 'the live-only notes: stopped, paused, your directions')
}

// ================================================================ 4. the thread drawn
function threadSuite(o = {}) {
  const { StudioChatV2Thread, StudioChatV2HistoryFailed } = ssrLoad(THREAD, ON, o)
  const html = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps()))
  eq(countOf(html, /data-studio-chat-v2-thread="true"/), 1, 'one thread root')
  nomatch(html, /Director|Sparkles|purple|✅|📊|data-studio-director-message|data-studio-director-part/, 'no "Director" speaker, no purple Sparkles avatar, no emoji glyphs, none of the old row markers')
  // days and turns
  deepEq([...html.matchAll(/data-studio-chat-v2-day=""><span>([^<]+)</g)].map(m => m[1]), ['Yesterday', 'Today'], 'a divider at the start of each day')
  eq(countOf(html, /data-studio-chat-v2-who=""/), 3, "Maya's header once per turn: three turns of hers")
  eq(countOf(html, />Maya</), 3, 'her name with each header')
  eq(countOf(html, /data-studio-chat-v2-turn="user"/), 3, 'your turns')
  eq(countOf(html, /data-studio-chat-v2-photo="" src="\/companions\/maya\/icon-96\.webp"/), 4, 'her photo: three turns and the waiting line')
  match(html, /data-studio-chat-v2-who=""><span>Maya<\/span><time data-studio-chat-v2-time="" dateTime="[^"]+">16:01<\/time>/, 'her name and the time her turn began')
  ok(indexOf(html, 'Yesterday') < indexOf(html, 'Use ') && indexOf(html, 'Use ') < indexOf(html, 'Here is a plan') && indexOf(html, 'Here is a plan') < indexOf(html, 'It has eight') && indexOf(html, 'It has eight') < indexOf(html, 'Today'), 'in order')
  // your words
  match(html, /data-studio-chat-v2-me=""><div data-studio-chat-v2-bubble="">/, 'your words in a bubble')
  match(html, /<span data-studio-chat-v2-tag="" title="@\[Slide 3: Three drivers\]">Slide 3 · Three drivers<\/span>/, 'your own slide token as a tag')
  match(html, /data-studio-chat-v2-file=""><svg data-icon="Paperclip"[^>]*><\/svg><span>q3-results\.xlsx<\/span>/, 'your files in the bubble')
  match(html, /<\/div><time data-studio-chat-v2-time="" dateTime="[^"]+">16:00<\/time><\/div>/, 'the time under the bubble')
  // Maya's words
  match(html, /<p data-studio-chat-v2-subtitle="">About 15 minutes<\/p>/, 'her sub-title'); match(html, /<li>Three drivers<\/li>/, 'her list')
  match(html, /<p data-studio-chat-v2-ready="">Your deck is ready\.<\/p>/, 'the ready words as plain text')
  nomatch(html, /slide_count|8 slides|>Open</, 'no result card: no slide count, no Open button')
  eq(countOf(html, /data-studio-chat-v2-tool="copy"/), 1, 'Copy under the table answer only')
  nomatch(html, /data-studio-chat-v2-tool="show-all"/, 'Show all only once the answer is measured long (in the browser)')
  match(html, /data-studio-chat-v2-thinking="">.*?Drafting slide 4<\/p>/, 'a thought group as one quiet line: the newest thought')
  nomatch(html, /Reading your brief<\/p><p data-studio-chat-v2-thinking/, 'one line, not each thought')
  // asks
  match(html, /data-studio-chat-v2-answered="exact"><svg data-icon="Check"[^>]*><\/svg><span>Answered · <b>Looks perfect<\/b><\/span>/, 'an answered button ask: one line with the choice')
  match(html, /data-studio-chat-v2-answered="exact"><svg data-icon="Check"[^>]*><\/svg><span>Answered · <b>Board of directors<\/b> · <b>15 minutes<\/b><\/span>/, 'an answered question set: each choice')
  match(html, /data-studio-chat-v2-answered="earlier"><svg data-icon="Minus"[^>]*><\/svg><span>Earlier step · Pick a theme<\/span>/, 'an older open ask: an earlier step')
  match(html, /data-studio-chat-v2-answered="auto"><svg data-icon="Play"[^>]*><\/svg><span>Build started on its own · Stop to give new directions<\/span>/, 'the outline gate the build moved past (U8)')
  deepEq(slotCalls.ask, ['L1'], 'the live question card only for the open ask')
  deepEq(slotCalls.outline, ['su1'], 'the outline through its slot; a blank deck draws nothing')
  deepEq(slotCalls.bulk.map(([id]) => id), ['a1', 'q1', 'q2', 'g1', 'L1', 'B1', 'Bh'], 'every action row asks the whole-deck slot first')
  eq(countOf(html, /data-slot="bulk"/), 1, 'the whole-deck card in the turn'); nomatch(html, /broken/, 'a whole-deck ask that does not validate draws nothing')
  deepEq(slotCalls.undo, ['m1', 'm2', 'm3'], 'Undo is asked for under each of her lines'); match(html, /data-slot="undo">Undo<\/span>/, '... and drawn')
  ok(indexOf(html, 'data-slot="tail"') < indexOf(html, 'data-studio-chat-v2-waiting') && indexOf(html, 'data-studio-chat-v2-waiting') < indexOf(html, 'data-slot="recovery"'), 'the tail, then the waiting line, then the recovery card')
  ok(indexOf(html, 'data-slot="recovery"') < html.lastIndexOf('<div></div>'), 'the end anchor last')
  match(html, /data-slot="welcome"/, 'the welcome slot when not loading'); match(html, /data-slot="starters"/, 'the starters slot')
  // the waiting line
  match(html, /data-studio-chat-v2-waiting=""><img[^>]*\/><p role="status" aria-live="polite"><svg data-icon="Loader2"[^>]*><\/svg><span>Reading your brief<\/span><span data-studio-chat-v2-elapsed="" aria-hidden="true">0:00<\/span><\/p>/, "the waiting line: photo, Director's words, the time so far")
  nomatch(html, /usually|3–5 minutes|3-5 minutes/, 'no time range')
  const quiet = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ pulse: false })))
  nomatch(quiet, /data-studio-chat-v2-waiting/, 'nothing to wait for: no line')
  const generic = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ currentStatus: { status: 'generating', text: '' } })))
  match(generic, /<span>Working on it…<\/span>/, 'no status words: "Working on it…"')
  const narrating = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ cleanNarrationActive: true, pulse: false })))
  nomatch(narrating, /data-studio-chat-v2-waiting/, 'while the build narrates, its own card speaks: no waiting line')
  const cleanIdle = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ cleanNarrationActive: false, pulse: false })))
  match(cleanIdle, /<span>Reading your brief<\/span>/, "the held-build thread's status line is the waiting line")
  // notes break a turn
  const withNote = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ notesBefore: i => (i === 8 ? el('div', { 'data-slot': 'note' }) : null) })))
  eq(countOf(withNote, /data-studio-chat-v2-who=""/), 4, 'a note between her rows starts a new turn after it')
  ok(indexOf(withNote, 'Earlier step') < indexOf(withNote, 'data-slot="note"') && indexOf(withNote, 'data-slot="note"') < indexOf(withNote, 'Build started on its own'), 'the note where it happened')
  // outline frames under the outline-in-chat rule
  const rowsWithOutline = [...fixtureRows(), dir('su2', 'slide_update', at(0, 11, 0), { slides: [{ title: 'x' }] })]
  renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ rows: rowsWithOutline }))); deepEq(slotCalls.outline, ['su1', 'su2'], 'an outline frame draws its card')
  renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ rows: rowsWithOutline, strawmanChat: true }))); deepEq(slotCalls.outline, ['su1'], 'with the outline kept out of the chat (STRAWMAN-CHAT), a lone outline frame draws nothing')
  // fading, removed
  const faded = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ fadingIds: new Set(['m1']), removedIds: new Set(['m2', 't1', 't2']) })))
  match(faded, /data-studio-chat-v2-maya-text="" data-fading="true"/, 'a fading line fades'); nomatch(faded, /It has eight slides|Drafting slide 4/, 'removed lines are gone')
  // loading (U1)
  const loading = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ rows: [], restoring: true })))
  match(loading, /data-studio-chat-v2-history-loading=""><p role="status" aria-live="polite"><svg data-icon="Loader2"[^>]*><\/svg>Loading your conversation…<\/p><div data-studio-chat-v2-skeleton="" aria-hidden="true">/, 'loading: the words and grey rows')
  nomatch(loading, /data-slot="welcome"|data-slot="starters"/, 'no welcome while the history loads')
  const restored = renderToStaticMarkup(React.createElement(StudioChatV2Thread, threadProps({ restoring: true })))
  nomatch(restored, /data-studio-chat-v2-history-loading/, 'rows there: no loading rows')
  const failed = renderToStaticMarkup(React.createElement(StudioChatV2HistoryFailed, { onRetry() {} }))
  match(failed, /<section data-studio-chat-v2-card="history-failed" role="alert"><h3><svg data-icon="Info"[^>]*><\/svg>The conversation didn&#x27;t load<\/h3><p>Your slides are safe and still open\. Only the chat history is missing for now\.<\/p>/, "the history card's words")
  match(failed, /<button type="button" data-studio-chat-v2-main="">[^]*?<svg data-icon="RefreshCw"[^>]*><\/svg>Try again<\/button>/, '... and Try again')
  // icons: line icons, one weight
  for (const m of html.matchAll(/<svg data-icon="(\w+)"([^>]*)>/g)) match(m[2], /data-stroke="1\.8"/, `${m[1]}: stroke 1.8`)
}

// ================================================================ 5. the thread run
// U8: the gate the build moved past says so while it builds, and still after the deck is final (the policy no longer lists it as open then)
function autoSuite(o = {}) {
  const T = makeLoader(fakeReact)(THREAD, ON, o)
  const store = memoryStorage()
  let phase = { activeBeforeLock: new Set(['g1']), building: true }
  const view = withFakeTimers(() => mount(T.StudioChatV2Thread, () => threadProps({ sessionId: 'auto-1', storage: store, ...phase })))
  match(view.text(), /Build started on its own · Stop to give new directions/, 'while it builds: started on its own, Stop to give new directions')
  phase = { activeBeforeLock: new Set(), building: false }
  withFakeTimers(() => view.settle())
  match(view.text(), /Build started on its own/, 'after the build: still started on its own')
  nomatch(view.text(), /Stop to give new directions|Earlier step · Does this outline look good\?/, '... without the Stop words, and not an earlier step')
}
async function runSuite() {
  const rows = fixtureRows()
  const props = extra => () => threadProps({ storage: store, ...extra })
  let store = memoryStorage()
  // page load 1: the notes shown now are written, never drawn as missing
  let load1 = makeLoader(fakeReact)
  let T = load1(THREAD, ON)
  const notes = [{ kind: 'stopped', at: at(0, 10, 2) + 30e3, id: 'n1', text: 'Stopped' }, { kind: 'directions', at: at(0, 10, 2) + 40e3, id: 'n2', text: 'Make it shorter' }]
  let view = withFakeTimers(() => mount(T.StudioChatV2Thread, props({ sessionId: 'gap-1', liveNotes: notes })))
  nomatch(view.text(), /not kept/, 'the same page load: nothing is missing')
  const written = JSON.parse(store.getItem('deckster.studio-chat-v2.gaps.v1'))
  deepEq(written.sessions['gap-1'], [{ kind: 'stop', at: notes[0].at }, { kind: 'directions', at: notes[1].at }], 'the marker keeps the kinds and times only')
  nomatch(JSON.stringify(written), /Make it shorter|Stopped/, 'no words of the notes are stored')
  // page load 2 (a reload): the line is drawn where they were, and the turn breaks around it
  const load2 = makeLoader(fakeReact)
  T = load2(THREAD, ON)
  view = withFakeTimers(() => mount(T.StudioChatV2Thread, props({ sessionId: 'gap-1' })))
  const text = view.text()
  match(text, /The stop and your directions were not kept\. Your slides were\./, 'after a reload: one honest line')
  ok(text.indexOf('Earlier step · Pick a theme') < text.indexOf('not kept') && text.indexOf('not kept') < text.indexOf('Build started on its own'), '... where they happened')
  eq(view.findAll(n => n.props?.['data-studio-chat-v2-who'] === '').length, 4, '... and her turn starts again after it')
  view = withFakeTimers(() => mount(T.StudioChatV2Thread, props({ sessionId: 'gap-1', heldNarration: { phase: 'stopped', control: 'running' } })))
  match(view.text(), /Your directions were not kept\. Your slides were\./, 'a build shown as stopped now says so itself: only your directions are named')
  nomatch(view.text(), /The stop/, '... not the stop')
  view = withFakeTimers(() => mount(T.StudioChatV2Thread, props({ sessionId: 'gap-other' })))
  nomatch(view.text(), /not kept/, 'another deck: no line')
  // Copy
  const copied = []
  const savedNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: text => { copied.push(text); return Promise.resolve() } } } })
  try {
    view = withFakeTimers(() => mount(T.StudioChatV2Thread, props({ sessionId: 'copy-1', rows: [rows[12]] })))
    const copy = view.find(n => n.props?.['data-studio-chat-v2-tool'] === 'copy')
    ok(copy && copy.type === 'button', 'Copy is a button under the table answer')
    withFakeTimers(() => view.click(copy))
    await Promise.resolve(); await Promise.resolve()
    withFakeTimers(() => view.settle())
    deepEq(copied, [TABLE], 'Copy writes the whole answer')
    match(view.text(), /Copied/, 'and says so (an icon and a word, in a status)')
    ok(view.find(n => n.props?.['data-studio-chat-v2-copied'] === 'done' && n.props.role === 'status'), 'a status line')
  } finally { if (savedNavigator) Object.defineProperty(globalThis, 'navigator', savedNavigator); else delete globalThis.navigator }
  // the elapsed time ticks
  let clockNow = NOW
  timers.length = 0
  const tickStore = memoryStorage(), tickNow = () => clockNow
  view = withFakeTimers(() => mount(T.StudioChatV2Thread, () => threadProps({ sessionId: 'tick-1', rows: [], now: tickNow, storage: tickStore })))
  match(view.text(), /0:00/, 'the waiting line starts at 0:00')
  clockNow = NOW + 65000
  withFakeTimers(() => { timers.forEach(cb => cb()); view.settle() })
  match(view.text(), /1:05/, 'and counts up (m:ss), with no range')
}

// ================================================================ 2. + 6. the MessageList branch, the registry, switch-off identity
const { stripChatV2MidA, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_A_SCOPE_FILES, CHAT_V2_MID_A_FILES, CHAT_V2_MID_A_PIN_FILES, CHAT_V2_MID_A_PIN_REWRITES } = await import('./studio-chat-v2-mid-a-strip.mjs')
const DTEST = 'scripts/test-studio-chat-v2-mid-d.mjs'
const { CHAT_V2_MARKER_RE, stripChatV2 } = await import('./studio-chat-v2-strip.mjs')
const { stripChatV2MidC } = await import('./studio-chat-v2-mid-c-strip.mjs') // CHAT-V2-MID-C (PK-2012-L slice C): slice C adds two registry lines and one package.json line
function listProps(extra = {}) {
  const T0 = at(0, 9, 0)
  return {
    sessionId: 'list-1', userMessages: [{ id: 'u1', text: 'Make a deck @[Slide 2: Market]', timestamp: T0 }],
    messages: [
      { message_id: 'm1', session_id: 'list-1', timestamp: iso(T0 + 60e3), type: 'chat_message', payload: { text: 'Here is a plan.' } },
      { message_id: 'L1', session_id: 'list-1', timestamp: iso(T0 + 120e3), type: 'action_request', payload: { prompt_text: 'Which chart?', actions: [{ label: 'Bar', value: 'bar', primary: true, requires_input: false }] } },
    ],
    userMessageIdsRef: { current: new Set() }, userMessageContentMapRef: { current: new Map() }, hasSeenWelcomeRef: { current: false }, answeredActionsRef: { current: new Set() },
    messagesEndRef: { current: null }, onActionClick() {}, currentStatus: { status: 'thinking', text: 'Thinking it over' }, ...extra,
  }
}
function wiringSuite(o = {}) {
  const list = LIST in o ? o[LIST] : read(LIST)
  const lines = list.split('\n')
  const marked = lines.filter(line => CHAT_V2_MID_A_MARKER_RE.test(line))
  const v2 = marked.join('\n')
  // the import and the branch
  ok(lines.some(line => line.startsWith('import { StudioChatV2Thread, studioChatV2On } from "@/components/builder/chat-v2/studio-chat-v2-thread" // CHAT-V2-MID-A')), 'one marked import')
  const cleanLine = lines.findIndex(line => line.startsWith('  if (chatCleanOrder) studioChatClean = undefined // CHAT-CLEAN-ORDER'))
  ok(cleanLine > 0 && lines[cleanLine + 2] === '  if (studioChatV2On()) { // CHAT-V2-MID-A', 'the branch sits after every hook and value the rows need, right after the held-build tail is chosen')
  const close = lines.findIndex((line, i) => i > cleanLine && line === '  } // CHAT-V2-MID-A')
  eq(lines[close + 1], '', 'and right before the base\'s own return'); eq(lines[close + 2], '  return (', '...')
  ok(lines.slice(cleanLine + 1, close + 1).every(line => CHAT_V2_MID_A_MARKER_RE.test(line)), 'every line of it marked')
  eq(marked.length, 16, 'sixteen marked lines in all (the import and the branch)')
  match(v2, /rows=\{processedMessages\} sessionId=\{sessionId\} removedIds=\{removedIds\} fadingIds=\{fadingIds\} historicalActions=\{historicalActions\} building=\{isGeneratingFinal \|\| chatV2Clean\?\.narration\.active === true\} messagesEndRef=\{messagesEndRef\}/, 'the SAME rows, history, fade state and end anchor; building is the final build or the narrated build')
  match(v2, /activeBeforeLock=\{getDirectorActionPolicy\(messages, answeredActionsRef\.current, sessionId, userMessages\)\.activeActionIds\}/, 'the open asks before the build lock: the same policy, unlocked')
  match(v2, /restoring=\{studioRestoring === true\} strawmanChat=\{STUDIO_STRAWMAN_CHAT_ENABLED\}/, 'loading is the page\'s restoring state; the outline-in-chat rule kept')
  match(v2, /welcome=\{isEmptyStudioConversation \? <StudioWelcome onDraftPrompt=\{onDraftPrompt\} connectionState=\{connectionState\} presentationContext=\{presentationContext\} busy=\{welcomeBusy\} \{\.\.\.\(firstRunV2 \? \{ firstRun: true \} : \{\}\)\} \{\.\.\.\(studioWelcomeGreeting \? \{ greeting: studioWelcomeGreeting \} : \{\}\)\} \/> : null\}/, 'the welcome exactly as the base draws it')
  match(v2, /starters=\{isEmptyStudioConversation && firstRunV2 && !presentationContext \? <StudioFirstRunStarters onDraftPrompt=\{onDraftPrompt\} busy=\{welcomeBusy\}>\{studioFirstRunActions\}<\/StudioFirstRunStarters> : null\}/, 'the starters exactly as the base draws them')
  match(v2, /tail=\{chatCleanOrder \? <StudioChatCleanOrderTail \{\.\.\.chatCleanOrder\.thread\} notes=\{chatCleanOrder\.plan\.tail\} gate=\{chatCleanLastGateId\(messages\)\} currentStatus=\{null\} \/> : studioChatClean \? <StudioChatCleanJob \{\.\.\.studioChatClean\} currentStatus=\{null\} \/> : null\}/, 'the held-build tail as before, its status line left to the waiting line')
  match(v2, /recovery=\{recoveryCard \? <StudioRecoveryCard card=\{recoveryCard\} \/> : null\} currentStatus=\{currentStatus\} pulse=\{showWorkingPulse\} cleanNarrationActive=\{chatV2Clean \? chatV2Clean\.narration\.active : null\} liveNotes=\{chatV2Clean\?\.notes\} heldNarration=\{chatV2Clean\?\.narration \?\? null\}/, 'the recovery card, the status, the pulse rule, the narration, the notes and the held build now')
  match(v2, /const chatV2Clean = chatCleanOrder\?\.thread \?\? studioChatClean/, 'the held-build thread from either path')
  match(v2, /notesBefore=\{i => chatCleanOrder\?\.plan\.before\[i\]\?\.length \? <StudioChatCleanNotesAt notes=\{chatCleanOrder\.plan\.before\[i\]\} \/> : null\} notesAfter=\{i => chatCleanOrder\?\.plan\.after\[i\]\?\.length \? <StudioChatCleanNotesAt notes=\{chatCleanOrder\.plan\.after\[i\]\} \/> : null\}/, 'the notes where they happened, as the base places them')
  match(v2, /renderAsk=\{ask => <QuestionCard studio=\{studio\} promptText=\{ask\.payload\.prompt_text\} actions=\{ask\.payload\.actions\} messageId=\{ask\.message_id\} onActionClick=\{onCurrentActionClick\} questionSet=\{\(ask\.payload as \{ question_set\?: QuestionSet \}\)\.question_set \?\? null\} structuredEnabled=\{CHAT_QUESTIONS\} onSubmitAnswers=\{currentAnswerSubmit\(ask\.message_id\)\} \/>\}/, 'a live ask is the same question card with the same guarded handlers')
  match(v2, /const bulkAsk = STUDIO_BULK_EDIT_ENABLED \? bulkEditAskDecision\(ask as ActionRequest\) : null; return bulkAsk\?\.kind === 'hidden' \? null : bulkAsk\?\.kind === 'card' \? <StudioBulkEditRow ask=\{ask as ActionRequest\} model=\{bulkAsk\.model\} sessionId=\{sessionId\} status=\{historicalActions\.get\(ask\.message_id\)\} chosenValue=\{ask\.payload\.actions\[findAnsweredChoice\(processedMessages, index, ask as ActionRequest\)\?\.actionIndex \?\? -1\]\?\.value \?\? null\} choose=\{bulkEditChoose\} \/> : undefined/, 'the whole-deck card with its own decision and chooser')
  match(v2, /renderOutline=\{update => <StudioOutlineCard payload=\{update\.payload\} historyStatus=\{update\.clientOutlineHistoryStatus\} contextByIndex=\{slideContextByIndex\} renderEvidence=\{\(context\) => <EvidenceBadge context=\{context\} \/>\} \{\.\.\.outlineCanvasProps\(update as SlideUpdate\)\} \/>\}/, 'the outline card as the studio branch draws it')
  match(v2, /renderUndo=\{id => STUDIO_CHAT_UNDO_ENABLED \? <StudioUndoChip sessionId=\{sessionId\} messageId=\{id\} undo=\{undoChange\} \/> : null\}/, 'Undo with its own sender')
  nomatch(v2, /fetch\(|WebSocket|sendMessage|send\(\{/, 'no new send')
  for (const line of marked) nomatch(line, CHAT_V2_MARKER_RE, 'K\'s marker does not match this change\'s lines')
  // switch-off identity: the marked lines out, the base byte for byte
  const base = baseSource(LIST)
  if (base === null) console.log(`(base ${BASE_COMMIT} not in this clone: identity not checked)`)
  else {
    nomatch(base, CHAT_V2_MID_A_MARKER_RE, 'the base MessageList has no CHAT-V2-MID-A marker')
    eq(stripChatV2MidA(LIST, list), base, 'switch off: MessageList is the base byte for byte once the marked lines come out (pure insertions)')
  }
  deepEq(CHAT_V2_MID_A_FILES, [LIST], 'the one existing app file with marked lines')
}
function identitySuite(o = {}) {
  for (const rel of [REGISTRY, PACKAGE, ...CHAT_V2_MID_A_PIN_FILES]) {
    const base = baseSource(rel)
    if (base === null) continue
    const text = stripChatV2MidC(rel, rel in o ? o[rel] : read(rel)) // CHAT-V2-MID-C (PK-2012-L slice C): slice C's registry and package.json lines come out first
    if (rel === PACKAGE) eq(text.replace('    "test:studio-chat-v2-mid-a": "node scripts/test-studio-chat-v2-mid-a.mjs",\n', ''), base, 'package.json: one added script line')
    else eq(stripChatV2MidA(rel, text), base, `${rel} is its base text once this change's lines come out`)
  }
  deepEq(CHAT_V2_MID_A_PIN_FILES, ['scripts/test-studio-chat-gfm-and-format-ux.mjs', 'scripts/test-studio-chat-undo-v2.mjs'], 'two older proofs taught: they load MessageList with a fixed import list or strip chain')
  for (const rel of CHAT_V2_MID_A_PIN_FILES) ok(CHAT_V2_MID_A_MARKER_RE.test(rel in o ? o[rel] : read(rel)), `${rel}: the taught line is marked`)
  match(read('scripts/test-studio-chat-gfm-and-format-ux.mjs'), /'@\/components\/builder\/chat-v2\/studio-chat-v2-thread': \{ StudioChatV2Thread: leaf\('StudioChatV2Thread'\), studioChatV2On: \(\) => false \}, \/\/ CHAT-V2-MID-A/, 'the fixed import list keeps the switch off')
  match(read('scripts/test-studio-chat-undo-v2.mjs'), /orig\(rel, midA\.stripChatV2MidA\(rel, text\)\)\)\(welcomeTrimStrip\.stripWelcomeTrim, await import\('\.\/studio-chat-v2-mid-a-strip\.mjs'\)\) \/\/ CHAT-V2-MID-A/, 'the strip chain takes this change\'s lines out first')
  // K's own test holds the registry to its base through K's strip, which takes out every PK-2012-L slice's registry lines: this change's two are named so that it does
  const registry = REGISTRY in o ? o[REGISTRY] : read(REGISTRY)
  eq(stripChatV2(REGISTRY, registry), stripChatV2(REGISTRY, stripChatV2MidA(REGISTRY, registry)), "K's strip takes this change's registry lines out")
  eq(registry.split('\n').filter(line => line.includes("import('./studio-chat-v2-mid-a-strip.mjs')")).length, 2, 'two registry lines')
}
// The thread's own attribute names: none may also be used by the other chat-v2 files (PK-2012-K's box, header and template, slice D's welcome),
// or a rule of one would draw on the other (a shared "-loading" name once put K's absolute composer overlay on the loading rows).
function namesSuite(o = {}) {
  const NAME = /data-studio-chat-v2-[a-z0-9]+(?:-[a-z0-9]+)*/g
  const mine = new Set([...(THREAD in o ? o[THREAD] : read(THREAD)).matchAll(NAME), ...(CSS in o ? o[CSS] : read(CSS)).matchAll(NAME)].map(m => m[0]))
  ok(mine.size > 30, 'the thread\'s attribute names were read')
  const dir = 'components/builder/chat-v2'
  const others = fs.readdirSync(path.join(repoRoot, dir)).filter(f => !f.startsWith('studio-chat-v2-thread.')).map(f => `${dir}/${f}`)
  ok(others.length >= 6, "the other chat-v2 files were found")
  for (const rel of others) {
    const text = rel in o ? o[rel] : read(rel)
    const shared = [...mine].filter(n => new RegExp(n + '(?![a-z0-9-])').test(text))
    deepEq(shared, [], `${rel} uses none of the thread's attribute names`)
  }
}
function listSuite(o = {}) {
  // the REAL MessageList, switch on: the thread from the same rows; a live ask is the real question card
  const { MessageList } = ssrLoad(LIST, ON, o)
  const on = renderToStaticMarkup(React.createElement(MessageList, listProps()))
  match(on, /^<link rel="preload" as="image" href="\/companions\/maya\/icon-96\.webp"\/><div data-studio-chat-v2-thread="true">/, 'switch on: MessageList draws the thread')
  match(on, /<span data-studio-chat-v2-tag="" title="@\[Slide 2: Market\]">Slide 2 · Market<\/span>/, 'your words from the page\'s user turns')
  match(on, /<div data-director-action-id="L1" data-studio-director-ask="choice"/, 'a live ask is the real question card, with the action id the voice call reads')
  match(on, /data-studio-chat-v2-waiting=""[^]*?<span>Thinking it over<\/span>/, 'the waiting line with Director\'s words')
  nomatch(on, /data-studio-director-message|>Director</, 'no old rows')
  const answered = renderToStaticMarkup(React.createElement(MessageList, listProps({ userMessages: [...listProps().userMessages, { id: 'u2', text: 'Bar', timestamp: at(0, 9, 3) }], answeredActionsRef: { current: new Set(['L1']) } })))
  match(answered, /Answered · <b>Bar<\/b>/, 'the same answered rule as the page (the reply after the ask)')
  // switch off: the base MessageList's markup, byte for byte
  const base = baseSource(LIST)
  if (base === null) return
  for (const env of [SHELL, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }, { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }]) {
    const head = renderToStaticMarkup(React.createElement(ssrLoad(LIST, env, o).MessageList, listProps()))
    const was = renderToStaticMarkup(React.createElement(ssrLoad(LIST, env, { ...o, [LIST]: base }).MessageList, listProps()))
    eq(head, was, `switch off (${JSON.stringify(env)}): the base MessageList's markup, byte for byte`)
    nomatch(head, /data-studio-chat-v2-/, '... and none of the thread')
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
// [a selector's specificity as (ids, classes/attributes/pseudo-classes, types)]
const specificity = sel => { let s = sel.replace(/:has\(([^)]*)\)/g, ' $1 '); const a = (s.match(/\[[^\]]*\]/g) || []).length + (s.match(/(?<!:):[\w-]+/g) || []).length + (s.match(/\.[\w-]+/g) || []).length; return [0, a, 0] }
function cssSuite(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseCss(css)
  const rule = (sel, media = null) => rules.find(r => r.sel === sel && r.media === media)
  ok(rules.length > 40, 'the stylesheet parsed')
  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(/data-studio-chat-v2-/.test(s), `scoped to the switch's markers: ${s}`)
  nomatch(css, /\b(gray|grey|black)\b|#000\b|#000000|#808080|slate-|purple|violet/i, 'no grey or black, no old purple')
  const light = rule('[data-studio-chat-v2-thread]'), dark = rule('.dark [data-studio-chat-v2-thread]')
  const L = prop => decl(light, prop), D = prop => decl(dark, prop)
  for (const [v, value] of [['--cv2-ink', '#1d3236'], ['--cv2-teal', '#2f6f72'], ['--cv2-sage', '#e8f0ed'], ['--cv2-mint', '#eaf2f0'], ['--cv2-line', '#dbe4e1'], ['--cv2-line2', '#c9d6d2'], ['--cv2-mute', '#56676a'], ['--cv2-soft', '#f6f8f7'], ['--cv2-green', '#256b4b'], ['--cv2-skeleton', '#e6ecea']])
    eq(L(v), value, `the design's palette: ${v}`)
  for (const [v, value] of [['--cv2-ink', '#e2ebe8'], ['--cv2-teal', '#83c4bd'], ['--cv2-sage', '#243034'], ['--cv2-mint', '#1d3634'], ['--cv2-line', '#334245'], ['--cv2-panel', '#1b2426'], ['--cv2-mute', '#a3b3b0'], ['--cv2-green', '#8fd3ae']])
    eq(D(v), value, `dark: ${v} (K's shell tokens; muted text the design's)`)
  // every text 4.5:1 on what it sits on
  for (const [name, get] of [['light', L], ['dark', D]]) {
    const pairs = [['ink on panel', '--cv2-ink', '--cv2-panel'], ['ink on mint (your bubble)', '--cv2-ink', '--cv2-mint'], ['muted on panel (times, lines)', '--cv2-mute', '--cv2-panel'], ['muted on soft (the after-reload line)', '--cv2-mute', '--cv2-soft'],
      ['muted on card', '--cv2-mute', '--cv2-card'], ['teal on sage (slide tags)', '--cv2-teal', '--cv2-sage'], ['ink on card (buttons)', '--cv2-ink', '--cv2-card'], ['ink on soft (code, table heads)', '--cv2-ink', '--cv2-soft'], ['teal on panel (links)', '--cv2-teal', '--cv2-panel']]
    for (const [what, fg, bg] of pairs) ok(contrast(get(fg), get(bg)) >= 4.5, `${name}: ${what} ${contrast(get(fg), get(bg)).toFixed(2)}:1 is at least 4.5:1`)
    ok(contrast(get('--cv2-green'), get('--cv2-panel')) >= 3, `${name}: the green check is at least 3:1 (an icon, always with a word)`)
  }
  ok(contrast(decl(light, '--cv2-on-main'), '#1d3236') >= 4.5 && contrast(decl(dark, '--cv2-on-main'), D('--cv2-main')) >= 4.5, 'the main button\'s words 4.5:1')
  // sizes (R14) and the design's shapes
  eq(L('gap'), '16px', '16 px between turns'); eq(L('font-size'), '14px', 'messages 14 px'); eq(L('line-height'), '1.55', 'line 1.55')
  const maya = rule('[data-studio-chat-v2-turn="maya"]')
  eq(decl(maya, 'grid-template-columns'), '24px minmax(0, 1fr)', 'her photo column 24 px'); eq(decl(maya, 'gap'), '10px', '10 px to her words')
  eq(decl(rule('[data-studio-chat-v2-turn-body]'), 'gap'), '8px', '8 px inside a turn')
  eq(decl(rule('[data-studio-chat-v2-turn="user"]'), 'align-items'), 'flex-end', 'your turn on the right')
  eq(decl(rule('[data-studio-chat-v2-photo]'), 'width'), '24px', 'her photo 24 px'); eq(decl(rule('[data-studio-chat-v2-photo]'), 'border-radius'), '999px', 'round')
  const who = rule('[data-studio-chat-v2-who]')
  eq(decl(who, 'font-size'), '13px', 'her name 13 px'); eq(decl(who, 'font-weight'), '600', '600'); eq(decl(who, 'line-height'), '24px', 'on the photo\'s line')
  eq(decl(rule('[data-studio-chat-v2-time]'), 'font-size'), '12px', 'times 12 px'); eq(decl(rule('[data-studio-chat-v2-time]'), 'color'), 'var(--cv2-mute)', 'muted')
  const me = rule('[data-studio-chat-v2-me]')
  eq(decl(me, 'max-width'), '86%', 'your bubble at most 86% wide'); eq(decl(me, 'align-items'), 'flex-end', 'the time under it, on the right')
  const bubble = rule('[data-studio-chat-v2-bubble]')
  eq(decl(bubble, 'background'), 'var(--cv2-mint)', 'mint'); eq(decl(bubble, 'border-radius'), '16px 16px 4px 16px', 'the design\'s corner'); eq(decl(bubble, 'padding'), '8px 12px', 'padding 8/12')
  const tag = rule('[data-studio-chat-v2-tag]')
  eq(decl(tag, 'background'), 'var(--cv2-sage)', 'tags sage'); eq(decl(tag, 'color'), 'var(--cv2-teal)', 'teal words'); eq(decl(tag, 'font-size'), '12.5px', '12.5 px'); eq(decl(tag, 'font-weight'), '600', '600'); eq(decl(tag, 'line-height'), '20px', '20 px')
  const answered = rule('[data-studio-chat-v2-answered], [data-studio-chat-v2-thinking]')
  eq(decl(answered, 'font-size'), '13px', 'one-liners 13 px'); eq(decl(answered, 'color'), 'var(--cv2-mute)', 'muted')
  eq(decl(rule('[data-studio-chat-v2-answered] b'), 'color'), 'var(--cv2-ink)', 'the choice in ink')
  eq(decl(rule('[data-studio-chat-v2-answered="exact"] svg, [data-studio-chat-v2-answered="answered"] svg'), 'color'), 'var(--cv2-green)', 'a green check')
  const waiting = rule('[data-studio-chat-v2-waiting]')
  eq(decl(waiting, 'grid-template-columns'), '24px minmax(0, 1fr)', 'the waiting line under her photo column'); eq(decl(waiting, 'font-size'), '13.5px', '13.5 px'); eq(decl(waiting, 'color'), 'var(--cv2-mute)', 'muted')
  eq(decl(rule('[data-studio-chat-v2-skeleton] i'), 'height'), '11px', 'grey rows 11 px'); eq(decl(rule('[data-studio-chat-v2-skeleton] i'), 'background'), 'var(--cv2-skeleton)', 'the skeleton tint')
  const gap = rule('[data-studio-chat-v2-gap]')
  eq(decl(gap, 'font-size'), '12.5px', 'the after-reload line 12.5 px'); match(decl(gap, 'border'), /dashed/, 'dashed'); eq(decl(gap, 'background'), 'var(--cv2-soft)', 'soft')
  eq(decl(rule('[data-studio-chat-v2-day]'), 'font-size'), '12px', 'day words 12 px')
  const day = rule('[data-studio-chat-v2-day]::before, [data-studio-chat-v2-day]::after'); eq(decl(day, 'height'), '1px', 'a line each side')
  const table = rule('[data-studio-chat-v2-table]'); eq(decl(table, 'overflow-x'), 'auto', 'a wide table scrolls in its frame')
  eq(decl(rule('[data-studio-chat-v2-code]'), 'overflow-x'), 'auto', 'code scrolls too')
  match(decl(rule('[data-studio-chat-v2-body][data-folded="true"]'), 'max-height'), /var\(--cv2-fold-lines/, 'a folded answer shows a few lines'); eq(decl(rule('[data-studio-chat-v2-body][data-folded="true"]'), 'overflow'), 'hidden', '...')
  // controls 32 px, 44 px touch area, visible focus, nothing hover-only
  const control = rule('[data-studio-chat-v2-tool], [data-studio-chat-v2-main], [data-studio-chat-v2-new-messages]')
  eq(decl(control, 'min-height'), '32px', 'controls 32 px'); eq(decl(control, 'border-radius'), '999px', 'pills'); eq(decl(control, 'font-size'), '13px', '13 px'); eq(decl(control, 'font-weight'), '600', '600')
  eq(decl(rule('[data-studio-chat-v2-tool]::before, [data-studio-chat-v2-main]::before, [data-studio-chat-v2-new-messages]::before'), 'inset'), '-6px -2px', 'a 44 px touch area')
  match(decl(rule('[data-studio-chat-v2-thread] :is(button, a, [tabindex="0"]):focus-visible'), 'outline'), /^2px solid var\(--cv2-teal2\)/, 'a visible focus ring')
  ok(!rules.some(r => /:hover/.test(r.sel) && /display|visibility|opacity/.test(r.body)), 'nothing appears only on hover')
  const sticky = rule('[data-studio-chat-v2-new-messages]'); eq(decl(sticky, 'position'), 'sticky', 'New messages stays in view while you read higher up')
  // reduced motion, narrow
  eq(decl(rule('[data-studio-chat-v2-thread-spin]', '@media (prefers-reduced-motion: reduce)'), 'animation'), 'none', 'reduced motion: no spinning')
  eq(decl(rule('[data-studio-chat-v2-me]', '@media (max-width: 480px)'), 'max-width'), '92%', 'narrow: your bubble may use more of the width')
  // the cards drawn inside her turn: her photo and name are the turn's (K's photo rule and the old avatar are not drawn twice)
  const hide = rules.find(r => r.sel.includes('[data-studio-director-part="avatar"]'))
  eq(decl(hide, 'display'), 'none !important', 'the old avatar slot inside her turn is not drawn')
  const kSel = '[data-studio-v4-shell="true"] [data-studio-workspace-content]:has(> [data-studio-chat-v2-header]) [data-studio-director-message="director"] > [data-studio-director-part="avatar"]'
  const mine = splitSelectors(hide.sel).find(s => s.includes('avatar'))
  ok(specificity(mine)[1] > specificity(kSel)[1], `it outranks K's photo rule (${specificity(mine)[1]} > ${specificity(kSel)[1]})`)
  ok(splitSelectors(hide.sel).some(s => s.includes('[data-studio-director-part="speaker"]')), 'and the old "Director" speaker line inside her turn')
}

// ================================================================ run
libSuite()
threadSuite()
await runSuite()
autoSuite()
wiringSuite()
identitySuite()
listSuite()
namesSuite()
cssSuite(read(CSS))
{
  const registry = await import('./studio-later-changes.mjs')
  ok(registry.LATER_STRIPS.includes(stripChatV2MidA), 'the strip is registered for the older pins')
  for (const rel of CHAT_V2_MID_A_SCOPE_FILES) ok(registry.LATER_CHANGE_FILES.has(rel), `the registry names ${rel}`)
  eq(registry.stripLaterChanges(LIST, read(LIST)).includes('CHAT-V2-MID-A'), false, 'an older pin reading MessageList through the registry sees no line of this change')
  match(read(PACKAGE), /"test:studio-chat-v2-mid-a": "node scripts\/test-studio-chat-v2-mid-a\.mjs"/, 'the package script')
  for (const rel of [LIB, THREAD]) nomatch(read(rel), /\bfetch\(|new WebSocket|XMLHttpRequest|sendBeacon/, `${rel} sends nothing`)
  deepEq(sent, [], 'nothing was sent while the thread drew and ran')
}

// ================================================================ 8. mutants
let killed = 0
const killedBy = (suite, overrides) => { counting = false; try { const r = suite(overrides); if (r && typeof r.then === 'function') throw new Error('async suite'); return false } catch { return true } finally { counting = true } }
const mutants = [
  [LIB, "if (day === yesterday.getTime()) return CHAT_V2_THREAD_WORDS.yesterday", "if (day === yesterday.getTime() + 1) return CHAT_V2_THREAD_WORDS.yesterday", 'yesterday never named', libSuite],
  [LIB, "if (turn && turn.speaker === row.speaker) turn.rows.push(at)", "if (turn) turn.rows.push(at)", 'the other speaker joins the turn', libSuite],
  [LIB, "if (row.breakBefore) { out.push({ kind: 'before', at }); turn = null }\n    if (turn && turn.speaker", "if (row.breakBefore) { out.push({ kind: 'before', at }) }\n    if (turn && turn.speaker", 'a note does not break a turn', libSuite],
  [LIB, "if (status !== 'answered') return opts.autoStarted ? { kind: 'auto', building: opts.building } : { kind: 'earlier' }", "if (status !== 'answered') return { kind: 'earlier' }", 'the build that started on its own shown as an earlier step', libSuite],
  [LIB, "if (!chosen) return { kind: 'own' }", "if (!chosen) return { kind: 'exact', parts: [reply] }", 'a typed reply named as a choice', libSuite],
  [LIB, "return named.length === parts.length ? { kind: 'exact', parts } : { kind: 'own' }", "return { kind: 'exact', parts }", 'a half-typed answer named as choices', libSuite],
  [LIB, "if (isAsk(row)) return null", "if (isAsk(row)) continue", 'a reply to a later ask counted for this one', libSuite],
  [LIB, "const MENTION_RE = /@\\[Slide (\\d{1,3})(?::\\s*([^\\]]*))?\\]/g", "const MENTION_RE = /\\[Slide (\\d{1,3})(?::\\s*([^\\]]*))?\\]/g", 'a slide tag without your @', libSuite],
  [LIB, "return typeof statusText === 'string' && statusText.trim() ? statusText.trim() : CHAT_V2_THREAD_WORDS.working", "return CHAT_V2_THREAD_WORDS.working", "Director's own words dropped", libSuite],
  [LIB, "const verb = parts.length === 1 && seen[0] !== 'directions' ? 'was' : 'were'", "const verb = 'were'", '"The stop were not kept"', libSuite],
  [LIB, "while (order.length > CHAT_V2_GAP_MAX_SESSIONS) delete sessions[order.shift() as string]", "", 'the marker grows without end', libSuite],
  [LIB, "return contentHeight > lineHeight * CHAT_V2_FOLD_OVER + 1", "return contentHeight > lineHeight * 10", 'folds at 10 lines', libSuite],
  [LIB, "const kind = note.kind === 'stopped' ? 'stop' : note.kind === 'paused' ? 'pause'", "const kind = note.kind === 'stopped' ? 'stop' : note.kind === 'applied' ? 'pause'", 'an applied note counted as live-only', libSuite],
  [THREAD, '<p data-studio-chat-v2-who=""><span>{W.maya}</span>', '<p data-studio-chat-v2-who=""><span>Director</span>', 'the speaker called Director', threadSuite],
  [THREAD, "const showLoading = restoring && drawnCount === 0", "const showLoading = false", 'no loading rows', threadSuite],
  [LIB, "return narration.control === 'stopped' || narration.control === 'paused' || narration.phase === 'stopped' || narration.phase === 'paused'", "return narration.control === 'paused' || narration.phase === 'paused'", 'a stopped build shown now still gets a "not kept" line', libSuite],
  [THREAD, "chatV2AutoStarted(props.activeBeforeLock, historicalActions).forEach(id => autoSeen.current.add(id))", "autoSeen.current = chatV2AutoStarted(props.activeBeforeLock, historicalActions)", 'the gate forgets it started on its own once the deck is final', autoSuite],
  [THREAD, "if (!status) return renderAsk(ask)", "return renderAsk(ask)", 'old asks drawn as live cards', threadSuite],
  [THREAD, "const waitingWords = cleanWords ?? chatV2WaitingWords(Boolean(props.pulse), props.currentStatus?.text)", "const waitingWords = chatV2WaitingWords(true, props.currentStatus?.text)", 'a waiting line while the build narrates', threadSuite],
  [THREAD, "{ready ? <p data-studio-chat-v2-ready=\"\">{ready}</p> : null}", "{ready ? <p data-studio-chat-v2-ready=\"\">✅ {ready} ({row.presentationUrl.payload.slide_count} slides)</p> : null}", 'the result card back', threadSuite],
  [THREAD, "if (row.payload?.is_blank === true || strawmanChat) return null", "if (row.payload?.is_blank === true) return null", 'the outline drawn when kept out of the chat', threadSuite],
  [THREAD, "{elapsed && <span data-studio-chat-v2-elapsed=\"\" aria-hidden=\"true\">{elapsed}</span>}", "{elapsed && <span data-studio-chat-v2-elapsed=\"\" aria-hidden=\"true\">{elapsed} · usually 3–5 minutes</span>}", 'a time range', threadSuite],
  [THREAD, "{showLoading ? <LoadingRows /> : props.welcome}", "{showLoading ? <><LoadingRows />{props.welcome}</> : props.welcome}", 'the welcome while loading', threadSuite],
  [THREAD, "<Clock ms={chatV2RowTime(row)} format={format} />\n    </div>", "\n    </div>", 'no time under your bubble', threadSuite],
  [THREAD, "const ICON = { strokeWidth: 1.8,", "const ICON = { strokeWidth: 2.5,", 'icons of another weight', threadSuite],
  [LIST, '  if (studioChatV2On()) { // CHAT-V2-MID-A', '  if (studioChatV2On() || true) { // CHAT-V2-MID-A', 'the thread drawn with the switch off', listSuite],
  [LIST, "gate={chatCleanLastGateId(messages)} currentStatus={null} />", "gate={chatCleanLastGateId(messages)} currentStatus={currentStatus} />", 'two status lines', wiringSuite],
  [LIST, 'messageId={ask.message_id} onActionClick={onCurrentActionClick}', 'messageId={ask.message_id} onActionClick={onActionClick}', 'a live ask skips the guard (in the branch)', wiringSuite],
  [LIST, "  const welcomeBusy = isGeneratingFinal || currentStatus?.status === 'thinking'", "  const welcomeBusy = isGeneratingFinal || currentStatus?.status === 'generating'", 'a base line edited', wiringSuite],
  [REGISTRY, "  (await import('./studio-chat-v2-mid-a-strip.mjs')).stripChatV2MidA, // LATER-CHANGE: DECK-1, PK-2012-L slice A", "  (await import('./studio-chat-v2-mid-a-strip.mjs')).stripChatV2MidA, // LATER-CHANGE: DECK-1, PK-2012-L slice A\n  // a stray registry line", 'a stray registry edit', identitySuite],
  [THREAD, '<div data-studio-chat-v2-history-loading="">', '<div data-studio-chat-v2-loading="">', "the loading rows under the composer overlay's name (K's)", namesSuite],
]
const haveBase = baseSource(LIST) !== null
for (const [file, from, to, name, suite] of mutants) {
  if (['a base line edited', 'a stray registry edit', 'the thread drawn with the switch off'].includes(name) && !haveBase) { console.log(`(no base commit in this clone: the mutant "${name}" is skipped)`); continue }
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
const cssMutants = [
  ['--cv2-mute: #56676a;', '--cv2-mute: #6b7c79;', 'muted text below 4.5:1'],
  ['--cv2-mute: #a3b3b0;', '--cv2-mute: #6b7c79;', 'dark muted text below 4.5:1'],
  ['display: flex; flex-direction: column; gap: 16px; min-width: 0;', 'display: flex; flex-direction: column; gap: 12px; min-width: 0;', '12 px between turns'],
  ['border-radius: 16px 16px 4px 16px; padding: 8px 12px;', 'border-radius: 12px; padding: 8px 12px;', 'a round bubble'],
  ['[data-studio-chat-v2-turn-body] { display: flex;', 'div { display: flex;', 'an unscoped selector'],
  ['  [data-studio-chat-v2-thread-spin] { animation: none; }', '', 'spinning under reduced motion'],
  ['[data-studio-chat-v2-tool]::before, [data-studio-chat-v2-main]::before, [data-studio-chat-v2-new-messages]::before { content: ""; position: absolute; inset: -6px -2px; }', '', 'no 44 px touch area'],
  ['--cv2-teal: #2f6f72;', '--cv2-teal: #7c3aed;', 'a purple tag'],
  ['[data-studio-v4-shell="true"] [data-studio-workspace-content] [data-studio-chat-v2-thread] [data-studio-chat-v2-turn] [data-studio-director-message="director"] > [data-studio-director-part="avatar"],', '[data-studio-chat-v2-thread] [data-studio-director-message="director"] > [data-studio-director-part="avatar"],', "K's photo rule wins inside her turn"],
]
const css = read(CSS)
for (const [from, to, name] of cssMutants) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(killedBy(cssSuite, css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2 mid A: ok (${checks} checks, ${killed} mutants caught)`)
