// PK-2012-K (DECK-1, 21 Dec 2026): the Studio chat panel's new top bar and new bottom box. Switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true"), default off; it counts only in the Studio shell.
//
// Run: node scripts/test-studio-chat-v2.mjs   (plain node: transpile + vm + react-dom/server and a small hook runner, no network, no browser, no env)
//   STUDIO_CHAT_V2_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 02183b26, the uat head this was built on).
//
// Proven on the REAL lib, box, header, template body, composer branch, page line and CSS:
//   1. the switch: exact "true", default off, Studio shell only;
//   2. switch off: the composer, the page and the registry are the base's byte for byte once the marked lines come out; every added line is marked and the base has no such marker;
//   3. the pure rules: the header words, the connection words, the four speeds over the existing levels and gate (Light, Medium, High, Extra High; High and Extra High "Soon" while the gate hides L3/L4), the dot, the per-deck memory, the one-step reconcile;
//   4. the box drawn: one rounded box, + left, speed / microphone / Send right, Stop in Send's place, chips inside, both menus, the advanced switches, the knowledge remedy, none of the removed pieces;
//   5. the box run (a hook runner clicks it): a speed chosen and a switch changed call the page's own handlers and are kept per deck and as the last choice; a new deck gets the last choice, a fresh account
//      gets Web search on and the other two off, a locked deck is left alone, "Your knowledge" waits for its access, a change made elsewhere is followed; + menu rows, side pickers, chips, Stop, microphone;
//   6. the header drawn and run: photo, dot, title, line, Call / Video / History / New chat in that order and wired to the page's handlers;
//   7. the composer branch and the page line pass the composer's and the page's own state and handlers (no new wire field), and draw none of the removed pieces;
//   8. the CSS: every selector scoped to the switch's markers, the design's palette and sizes (32 px bottom buttons, 18 px box radius, the meter, 16 px menus, the switch), a dark block, no grey or black;
//   9. mutants: each load-bearing line, changed, is caught.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_BASE || '02183b26'
const read = rel => stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const LIB = 'lib/studio-chat-v2.ts'
const BOX = 'components/builder/chat-v2/studio-chat-v2-box.tsx'
const HEADER = 'components/builder/chat-v2/studio-chat-v2-header.tsx'
const TEMPLATE = 'components/builder/chat-v2/studio-chat-v2-template.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2.css'
const INPUT = 'components/builder/chat-input.tsx'
const PAGE = 'app/builder/page.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports, stubs for Radix, lucide, react-dom and the stage button)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', ''].map(ext => rel + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')

function menuStub(names) {
  const S = { __esModule: true }
  const mark = (children, open, setOpen) => React.Children.map(children, child => {
    if (!React.isValidElement(child)) return child
    if (child.type === S[names.Trigger] || child.type === S[names.Content] || (names.Anchor && child.type === S[names.Anchor])) return React.cloneElement(child, { __open: open, __setOpen: setOpen })
    if (names.Portal && child.type === S[names.Portal]) return React.cloneElement(child, { children: mark(child.props.children, open, setOpen) })
    return child
  })
  S[names.Root] = function MenuRoot({ open, onOpenChange, children }) { return jsxRuntime.jsx(React.Fragment, { children: mark(children, Boolean(open), onOpenChange) }) }
  S[names.Trigger] = function MenuTrigger({ children, __open, __setOpen }) {
    return React.cloneElement(children, { 'data-state': __open ? 'open' : 'closed', onClick: event => { children.props.onClick?.(event); if (!children.props.disabled) __setOpen?.(!__open) } })
  }
  S[names.Content] = function MenuContent({ __open, __setOpen, children, side, align, sideOffset, collisionPadding, onEscapeKeyDown, onOpenAutoFocus, ...rest }) {
    return __open ? jsxRuntime.jsx('div', { ...rest, 'data-side': side, 'data-align': align, children }) : null
  }
  if (names.Portal) S[names.Portal] = function MenuPortal({ children }) { return jsxRuntime.jsx(React.Fragment, { children }) }
  if (names.Anchor) S[names.Anchor] = function MenuAnchor({ children }) { return children }
  return S
}
const popoverStub = menuStub({ Root: 'Root', Trigger: 'Trigger', Content: 'Content', Portal: 'Portal', Anchor: 'Anchor' })
const dropdownStub = Object.assign(menuStub({ Root: 'DropdownMenu', Trigger: 'DropdownMenuTrigger', Content: 'DropdownMenuContent' }), {
  DropdownMenuItem: ({ children, onSelect, disabled }) => jsxRuntime.jsx('div', { role: 'menuitem', 'aria-disabled': disabled ? 'true' : undefined, 'data-stub': 'item', onClick: onSelect, children }),
  DropdownMenuSeparator: () => jsxRuntime.jsx('hr', { 'data-stub': 'separator' }),
})
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size, 'data-stroke': props.strokeWidth }) }, { displayName: name })
} })
const templateCalls = []
const STUBS = {
  'lucide-react': lucideStub,
  '@radix-ui/react-popover': popoverStub,
  '@/components/ui/dropdown-menu': dropdownStub,
  'react-dom': { createPortal: () => null },
  'components/builder/chat/studio-stage-show-canvas': { STUDIO_STAGE_OPEN_GATE_ENABLED: false, StudioStageShowCanvas: () => null },
  '@/components/builder/template-picker': {
    ComposerTemplatePopupBody: props => { templateCalls.push(['composer', props]); return jsxRuntime.jsx('div', { 'data-stub': 'composer-template-body', 'data-open': String(props.open) }) },
    TemplatePickerContent: props => { templateCalls.push(['classic', props]); return jsxRuntime.jsx('div', { 'data-stub': 'classic-template-content', 'data-open': String(props.isOpen) }) },
  },
  '@/lib/studio-composer-popups': { keepPopupOpenForDropdownList: () => {} },
}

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
      if (target === null) throw new Error(`unexpected import ${id} from ${rel}`)
      if (target in STUBS) return STUBS[target]
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(module, module.exports, require, { env })
    return module.exports
  }
}
const ssrLoad = makeLoader(React)

// ---------------------------------------------------------------- a small hook runner: renders a component tree with real hooks semantics (state, refs, memo, effects), so the test can click it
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
  useSyncExternalStore(subscribe, get) { H.ctx.cursor++; return get() },
}
const mountLoad = makeLoader(fakeReact)
const textOf = node => typeof node === 'string' ? node : node.children.map(textOf).join('')
function mount(Component, getProps, storage = null) {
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
      const hadWindow = 'window' in globalThis, before = globalThis.window
      globalThis.window = storage ? { localStorage: storage } : undefined
      try {
        for (let round = 0; round < 60; round++) {
          H.dirty = false; H.effects = effects
          tree = expand(React.createElement(Component, getProps()), 'root')
          let guard = 0
          while (effects.length && guard++ < 200) effects.shift()()
          if (!H.dirty) return api
        }
        throw new Error('the component did not settle')
      } finally { if (hadWindow) globalThis.window = before; else delete globalThis.window }
    },
    nodes: () => all(tree),
    find: predicate => api.nodes().find(predicate),
    findAll: predicate => api.nodes().filter(predicate),
    attr: (name, value) => api.find(node => node.props?.[name] === value),
    click(node) { assert.ok(node, 'a node to click'); node.props.onClick?.({ preventDefault() {}, stopPropagation() {}, target: {}, currentTarget: {} }); return api.settle() },
    text: () => tree.map(textOf).join(''),
  }
  return api.settle()
}
function memoryStorage(seed = {}) {
  const map = new Map(Object.entries(seed))
  return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)) }, map }
}
const storedFor = (storage, account) => JSON.parse(storage.getItem(`deckster.studio-chat-v2.prefs.v1.${account}`) || 'null')

// ---------------------------------------------------------------- shared inputs
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const LEVELS = { ...ON, NEXT_PUBLIC_STUDIO_THINKING_LEVELS: 'true', NEXT_PUBLIC_AGENT_MODE: 'true', NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true' }
const PREVIEW = { ...LEVELS, NEXT_PUBLIC_STUDIO_THINKING_LEVELS_DIRECT_PREVIEW: 'true' }
const noop = () => {}
const boxProps = (extra = {}) => ({
  rootProps: { 'data-studio-v4-composer': 'true' },
  text: '', onText: noop, textareaRef: noop, placeholder: 'Ask for a change, or describe a new deck…', textareaDisabled: false, onKeyDown: noop, onSubmit: noop,
  sendDisabled: true, loading: false, files: [], onRemoveFile: noop,
  attach: { full: false, onFiles: noop, prepare: async () => {}, onPictures: noop, picturesAccept: '.png,.jpg' },
  themePicker: { label: 'Auto', open: false, onOpenChange: noop, disabled: false, body: jsxRuntime.jsx('div', { 'data-stub': 'theme-body' }) },
  templatePicker: { label: 'None', disabled: false, body: ({ open }) => jsxRuntime.jsx('div', { 'data-stub': 'template-body', 'data-open': String(open) }) },
  levels: { value: 'balanced', plan: 'pro', disabled: false, onChange: noop },
  sources: { web: true, deep: true, knowledge: true, onWeb: noop, onDeep: noop, onKnowledge: noop, locked: false, showKnowledge: true, knowledgeAccess: 'ready', onKnowledgeAccess: noop },
  voiceCall: { active: false, busy: false, disabled: false, onStart: noop, buttons: 'c' },
  account: null, deck: null, ready: false,
  ...extra,
})
const at = (html, needle) => { const i = html.indexOf(needle); assert.ok(i >= 0, `missing ${needle}`); return i }

// ================================================================ 1. the switch + 3. the pure rules
const env0 = () => ON
function libSuite(o = {}) {
  const src = LIB in o ? o[LIB] : read(LIB)
  match(src, /export const STUDIO_CHAT_V2 = process\.env\.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'/, 'a literal exact-"true" env read, so Next inlines it')
  const lib = env => ssrLoad(LIB, env, o)
  eq(lib(ON).studioChatV2On(), true, 'on: shell and switch')
  for (const [label, env] of [['default', {}], ['shell only', SHELL], ['switch, no shell', { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }], ['"false"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }],
    ['"TRUE"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }], ['"1"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '1' }], ['empty', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '' }],
    ['shell "TRUE"', { NEXT_PUBLIC_STUDIO_V4_SHELL: 'TRUE', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }]]) eq(lib(env).studioChatV2On(), false, 'off: ' + label)
  const L = lib(ON)
  // the header words
  deepEq(L.chatV2Header({ hasDeck: false, deckName: 'Q3 plan', slideCount: 9, saveState: 'saved' }), { title: 'New deck', line: 'with Maya' }, 'before a deck: New deck, with Maya')
  deepEq(L.chatV2Header({ hasDeck: true, deckName: '  Q3 plan ', slideCount: 9, saveState: 'saved' }), { title: 'Q3 plan', line: 'with Maya · 9 slides · saved' }, 'a deck: its name, with Maya · N slides · saved')
  eq(L.chatV2Header({ hasDeck: true, deckName: 'D', slideCount: 1, saveState: 'saved' }).line, 'with Maya · 1 slide · saved', 'one slide')
  eq(L.chatV2Header({ hasDeck: true, deckName: 'D', slideCount: 4, saveState: 'saved', sessionUnsaved: true }).line, 'with Maya · 4 slides', 'no history row yet: saved is not said')
  eq(L.chatV2Header({ hasDeck: true, deckName: 'D', slideCount: 4, saveState: 'saving' }).line, 'with Maya · 4 slides · saving…', 'saving')
  eq(L.chatV2Header({ hasDeck: true, deckName: 'D', slideCount: 4, saveState: null }).line, 'with Maya · 4 slides', 'nothing reported: no claim')
  eq(L.chatV2Header({ hasDeck: true, deckName: 'D', slideCount: 0, saveState: 'error' }).line, 'with Maya', 'no slides, a save error: no claim')
  eq(L.chatV2Header({ hasDeck: true, deckName: '', slideCount: 3 }).title, 'Untitled deck', 'a deck without a name')
  // the connection words
  deepEq(L.chatV2Connection('connected', 'idle', false), { dot: 'online', words: null }, 'connected: green dot, no words')
  deepEq(L.chatV2Connection('connecting', 'idle', true), { dot: 'waiting', words: null }, 'loading')
  eq(L.chatV2Connection('disconnected', 'exhausted', false).words, "Couldn't reconnect", 'retries used up')
  eq(L.chatV2Connection('disconnected', 'superseded', false).words, 'Open in another tab', 'another tab')
  eq(L.chatV2Connection('connecting', 'idle', false).words, 'Connecting…', 'connecting')
  eq(L.chatV2Connection('error', 'idle', false).dot, 'offline', 'error: offline dot')
  // the four speeds over the existing levels and gate
  deepEq(L.CHAT_V2_SPEED_ROWS.map(r => [r.id, r.level, r.name, r.bars]), [['light', 'fast', 'Light', 1], ['medium', 'balanced', 'Medium', 2], ['high', 'best', 'High', 3], ['extra-high', 'max', 'Extra High', 4]], 'Light L1 (fast), Medium L2 (balanced), High L3 (best), Extra High L4 (max): the stored and sent values stay the level ids')
  nomatch(L.CHAT_V2_SPEED_ROWS.map(r => r.name).join(' '), /Fast|Balanced|Ultra|\bMax\b/, 'none of the old speed names (the plan names Pro and Max are not speeds)')
  deepEq(L.CHAT_V2_SPEED_ROWS.map(r => r.line), ['Quick draft from your words and files.', 'Best everyday choice.', 'Digs deeper and checks every figure.', 'Our strongest model end to end.'], 'one line each')
  nomatch(src, /\b\d+\s*(s|sec|seconds|min|minutes)\b/, 'no time estimate is shown (none was measured)')
  const hidden = L.chatV2SpeedRows('balanced', 'premium', { levels: true, direct: false })
  deepEq(hidden.map(r => r.state), ['selectable', 'selectable', 'soon', 'soon'], 'L3/L4 hidden by the gate: High and Extra High greyed and marked Soon')
  deepEq(hidden.map(r => r.note), [null, null, 'Soon', 'Soon'], 'the Soon mark')
  deepEq(hidden.map(r => r.selected), [false, true, false, false], 'the shown level is the checked row')
  const shown = L.chatV2SpeedRows('best', 'premium', { levels: true, direct: true })
  ok(shown.slice(2).every(r => r.state !== 'soon'), 'the gate shows L3/L4: High and Extra High are on the scale')
  deepEq(shown.slice(2).map(r => r.line), ['Coming soon: runs as Medium for now.', 'Coming soon: runs as Medium for now.'], 'on the scale without a live route: runs as Medium (said in the new name)')
  eq(shown[2].selected, true, 'High (best) checked')
  const levelsLib = ssrLoad('lib/studio-thinking-levels.ts', env0(o), o)
  const free = L.chatV2SpeedRows('auto', 'free', { levels: true, direct: true })
  const refused = free.filter(r => r.state === 'refused')
  ok(refused.length > 0 && refused.every(r => r.line === levelsLib.levelRefusal(r.level, 'free', { levels: true, direct: true })), 'a row the plan refuses says why, in the existing refusal words')
  deepEq(L.chatV2SpeedButton('auto'), { name: 'Auto', bars: 0 }, 'nothing chosen yet: Auto, an empty meter')
  deepEq(L.chatV2SpeedButton('max'), { name: 'Extra High', bars: 4 }, 'Extra High shows four bars')
  deepEq(L.chatV2SpeedButton('balanced'), { name: 'Medium', bars: 2 }, 'Medium, two bars')
  // the dot
  deepEq(L.chatV2Advanced({ web: true, deep: true, knowledge: true }, true), { off: 0, label: 'All sources on', dot: false }, 'all on: no dot')
  deepEq(L.chatV2Advanced({ web: false, deep: true, knowledge: true }, true), { off: 1, label: '1 off', dot: true }, 'one off: the dot')
  deepEq(L.chatV2Advanced({ web: true, deep: true, knowledge: false }, false), { off: 0, label: 'All sources on', dot: false }, 'Your knowledge not usable yet: it does not count')
  eq(L.chatV2Advanced({ web: false, deep: false, knowledge: false }, true).label, '3 off', 'N off')
  deepEq(L.CHAT_V2_SWITCHES.map(s => [s.id, s.title, s.caption]), [['web', 'Web search', 'Live facts and figures from the web'], ['deep', 'Deep research', 'Longer research on the topic'], ['knowledge', 'Your knowledge', 'Your connected drives and documents']], 'the three switches')
  eq(L.CHAT_V2_WORDS.footnote, 'Web search is on by default. Changes apply to this deck; we remember them for next time.', 'the footnote')
  eq(L.CHAT_V2_WORDS.placeholder, 'Ask for a change, or describe a new deck…', 'the placeholder')
  // kept per deck, remembered for next time
  deepEq(L.CHAT_V2_DEFAULT_PREFS, { speed: 'auto', web: true, deep: false, knowledge: false }, 'defaults: Web search on, Deep research and Your knowledge off, the speed left to Deckster (PK-2012-L2)')
  const st = memoryStorage()
  deepEq(L.chatV2ReadPrefs(st, 'a1', 'd1'), { prefs: { speed: 'auto', web: true, deep: false, knowledge: false }, from: 'default' }, 'nothing stored: defaults')
  L.chatV2WritePrefs(st, 'a1', 'd1', { speed: 'fast', web: false, deep: false, knowledge: true })
  deepEq(L.chatV2ReadPrefs(st, 'a1', 'd1'), { prefs: { speed: 'fast', web: false, deep: false, knowledge: true }, from: 'deck' }, 'the deck\'s own record')
  deepEq(L.chatV2ReadPrefs(st, 'a1', 'd2'), { prefs: { speed: 'fast', web: false, deep: false, knowledge: true }, from: 'last' }, 'another deck: the last choice')
  eq(L.chatV2ReadPrefs(st, 'a2', 'd1').from, 'default', 'another account on the same browser: its own (none)')
  eq(L.chatV2ReadPrefs(st, null, 'd1').from, 'default', 'signed out: defaults, nothing read')
  L.chatV2WritePrefs(st, 'a1', null, { speed: 'balanced', web: true, deep: true, knowledge: true })
  eq(L.chatV2ReadPrefs(st, 'a1', 'd1').prefs.speed, 'fast', 'a choice before the deck has an id is the last choice only')
  eq(L.chatV2ReadPrefs(st, 'a1', 'd9').prefs.speed, 'balanced', '... which a new deck gets')
  for (let i = 0; i < L.CHAT_V2_MAX_DECKS + 5; i++) L.chatV2WritePrefs(st, 'a1', `x${i}`, { speed: 'fast', web: true, deep: false, knowledge: true })
  const kept = JSON.parse(st.getItem(L.chatV2PrefsKey('a1')))
  eq(Object.keys(kept.decks).length, L.CHAT_V2_MAX_DECKS, 'only the newest decks are kept')
  ok(!('d1' in kept.decks) && 'x44' in kept.decks, 'the oldest go first')
  deepEq(L.chatV2Normalise({ speed: 'nonsense', web: false, deep: true, knowledge: false }), { speed: 'auto', web: true, deep: true, knowledge: false }, 'deep research includes web search; an unknown speed reads Auto')
  eq(L.chatV2Normalise({ web: 'yes', deep: true, knowledge: true }), null, 'a broken record is ignored')
  const broken = { getItem: () => '{not json', setItem: () => { throw new Error('full') } }
  eq(L.chatV2ReadPrefs(broken, 'a1', 'd1').from, 'default', 'unreadable storage: defaults')
  L.chatV2WritePrefs(broken, 'a1', 'd1', L.CHAT_V2_DEFAULT_PREFS) // a storage that throws is ignored (no throw here)
  ok(L.chatV2PrefsKey('a1') !== L.chatV2PrefsKey('a2'), 'one storage entry per account')
  // the one-step reconcile through the page's own handlers
  const page = (have, want, opts) => {
    const s = { ...have }, steps = []
    for (let i = 0; i < 8; i++) {
      const step = L.chatV2NextSourceStep(want, s, opts)
      if (!step) break
      steps.push(`${step.id}:${step.on}`)
      if (step.id === 'web') { s.web = step.on; if (!step.on) s.deep = false } else if (step.id === 'deep') { s.deep = step.on; if (step.on) s.web = true } else s.knowledge = step.on
    }
    return { s, steps }
  }
  deepEq(page({ web: false, deep: false, knowledge: false }, { web: true, deep: true, knowledge: true }, { locked: false, knowledgeReady: true }), { s: { web: true, deep: true, knowledge: true }, steps: ['deep:true', 'knowledge:true'] }, 'all off to all on: deep (which turns web on), then knowledge')
  deepEq(page({ web: true, deep: true, knowledge: true }, { web: false, deep: false, knowledge: true }, { locked: false, knowledgeReady: true }).s, { web: false, deep: false, knowledge: true }, 'all on to web and deep off')
  deepEq(page({ web: true, deep: true, knowledge: true }, { web: true, deep: false, knowledge: false }, { locked: false, knowledgeReady: true }).s, { web: true, deep: false, knowledge: false }, 'deep off, web kept')
  deepEq(page({ web: false, deep: false, knowledge: false }, { web: true, deep: true, knowledge: true }, { locked: true, knowledgeReady: true }).steps, [], 'locked by Director: nothing is changed')
  deepEq(page({ web: false, deep: false, knowledge: false }, { web: true, deep: true, knowledge: true }, { locked: false, knowledgeReady: false }).s, { web: true, deep: true, knowledge: false }, 'Your knowledge waits for its access')
  // the theme chip's swatch
  eq(L.chatV2ThemeColor({ mode: 'custom', primary_hex: '#1E40AF' }), '#1E40AF', 'a brand colour')
  eq(L.chatV2ThemeColor({ mode: 'preset', preset_id: 'x' }, { mode: 'preset', color_overrides: { primary: '#123456' } }), '#123456', 'a saved theme\'s primary')
  eq(L.chatV2ThemeColor({ mode: 'preset', preset_id: 'x' }), undefined, 'a preset: no swatch (the menu shows none either)')
  eq(L.chatV2ThemeColor({ mode: 'custom', primary_hex: 'red' }), undefined, 'not a hex: none')
}

// ================================================================ 4.-5. the box
function boxSuite(o = {}) {
  const Box = env => ssrLoad(BOX, env, o).StudioChatV2Box
  const html = (extra, env = LEVELS) => renderToStaticMarkup(React.createElement(Box(env), boxProps(extra))) // the level picker's props exist only with its flags on
  // drawn closed
  const closed = html()
  match(closed, /^<div data-studio-v4-composer="true" data-studio-chat-v2-box="true">/, 'the composer root keeps its own marker (layout rules, the /model lookup) and carries the switch\'s')
  match(closed, /placeholder="Ask for a change, or describe a new deck…"/, 'the placeholder')
  match(closed, /aria-label="Message Director"/, 'the text box keeps its name')
  match(closed, /<textarea[^>]*rows="1"/, 'one line to start; it grows to about six')
  ok(at(closed, 'data-studio-chat-v2-text') < at(closed, 'data-studio-chat-v2-bar'), 'the text above the row of buttons, inside the box')
  const order = ['data-studio-chat-v2-button="plus"', 'data-studio-chat-v2-spacer', 'data-studio-chat-v2-button="speed"', 'data-studio-chat-v2-button="mic"', 'data-studio-chat-v2-button="send"'].map(n => at(closed, n))
  deepEq([...order].sort((a, b) => a - b), order, 'left the round +; right the speed button, the microphone, Send')
  match(closed, /data-studio-chat-v2-button="speed" data-mpick="gauge"/, 'the speed button answers the /model command\'s lookup')
  match(closed, /data-mpick="gauge" data-level-picker="gauge"/, 'with the level picker\'s props it stands in for the gauge, so the Standard / Agent chips step aside as they do today (level-picker.css)')
  nomatch(html({ levels: undefined }), /data-level-picker=/, 'without them (levels off) the chips stay: they are then the only way to choose the build')
  match(closed, /<span data-studio-chat-v2-meter="2"[^>]*><i data-on="true"><\/i><i data-on="true"><\/i><i data-on="false"><\/i><i data-on="false"><\/i><\/span><span data-studio-chat-v2-speed-name="true">Medium<\/span>/, 'the four-bar meter, then the speed\'s name')
  nomatch(closed, /data-studio-chat-v2-dot-mark/, 'all sources on: no dot')
  match(closed, /type="submit" data-studio-chat-v2-button="send"[^>]*disabled=""/, 'Send is the form\'s submit, disabled while there is nothing to send')
  for (const removed of [/Enter sends/, /Research options/, /Applied/, /data-studio-voice-call/, /data-icon="SlidersHorizontal"/, /data-icon="Globe"/, /Paperclip/])
    nomatch(closed, removed, 'removed from the bottom: ' + removed)
  nomatch(closed, /data-studio-chat-v2-menu/, 'menus closed')
  ok((closed.match(/data-stroke="1.8"/g) || []).length >= 3 && !/data-stroke="(?!1\.8|2")/.test(closed), 'one icon line weight (1.8; the Send arrow 2)')
  // Stop, the gate, the dot, chips
  const stopOn = html({ stop: { label: 'Stop', enabled: true, onStop: noop } })
  match(stopOn, /data-studio-chat-v2-button="stop" aria-label="Stop"/, 'Stop in Send\'s place while Maya builds')
  nomatch(stopOn, /data-studio-chat-v2-button="send"/, 'no Send beside Stop')
  nomatch(html({ sendGate: { disabled: false, 'aria-disabled': false } }), /data-studio-chat-v2-button="send"[^>]*disabled=""/, 'chat clean\'s gate frees Send while the build is held (spread after the base\'s disabled)')
  const dot = html({ sources: { ...boxProps().sources, web: false } })
  match(dot, /data-dot="true" aria-label="Thinking mode: Medium, 1 off"/, 'a switch off: the dot, said in the name (the speed menu is "Thinking mode": PK-2012-P F5)') // CHAT-V2-FIX-M
  match(dot, /data-studio-chat-v2-dot-mark="true"/, 'the dot drawn')
  nomatch(html({ sources: { ...boxProps().sources, knowledge: false, knowledgeAccess: 'locked' } }), /data-studio-chat-v2-dot-mark/, 'Your knowledge not usable: no dot for it')
  const chips = html({ theme: { label: 'Ocean', color: '#123456', locked: false, sync: 'applied', onClear: noop }, template: { name: 'Board pack', ready: true, locked: true, onClear: noop },
    files: [{ id: 'f1', name: 'q3.pdf', size: 1, type: 'application/pdf', status: 'ready', uploadProgress: 100 }, { id: 'f2', name: 'big.xlsx', size: 1, type: 'x', status: 'uploading', uploadProgress: 40 }] })
  ok(at(chips, 'data-studio-chat-v2-chips') > at(chips, 'data-studio-chat-v2-field') && at(chips, 'data-studio-chat-v2-chips') < at(chips, 'data-studio-chat-v2-text'), 'chips inside the box, above the text')
  match(chips, /data-studio-chat-v2-chip="theme"[^>]*><i data-studio-chat-v2-swatch="true" style="background:#123456"/, 'the theme chip with its swatch')
  match(chips, /aria-label="Clear theme"/, 'the theme chip can be removed')
  nomatch(chips, /aria-label="Clear template"/, 'a locked template cannot')
  match(chips, /q3\.pdf<\/span><button type="button" aria-label="Remove q3\.pdf"/, 'a file chip, removable')
  match(chips, /big\.xlsx · 40%/, 'an uploading file shows its progress')
  nomatch(chips, /Applied|Theme locked/, 'no green Theme locked · Applied block')
  // the speed menu open (the /research command asks for it with Advanced open)
  const speed = html({ sourcesOpen: true })
  match(speed, /data-studio-chat-v2-menu="speed"[^>]*data-side="top" data-align="end"/, 'the speed menu opens above, right-aligned')
  const rowsAt = ['light', 'medium', 'high', 'extra-high'].map(id => at(speed, `data-studio-chat-v2-row="${id}"`))
  deepEq([...rowsAt].sort((a, b) => a - b), rowsAt, 'Light, Medium, High, Extra High')
  match(speed, /role="radio" aria-checked="true" data-studio-chat-v2-row="medium"/, 'the shown speed is checked')
  match(speed, /data-studio-chat-v2-row="high" data-speed-state="soon" data-selected="false" aria-disabled="true" disabled=""/, 'High greyed while L3 is hidden')
  match(speed, /data-studio-chat-v2-row="extra-high" data-speed-state="soon"[^>]*>.*?<em data-studio-chat-v2-soon="true">Soon<\/em>/, 'Extra High marked Soon')
  match(speed, /data-studio-chat-v2-row-title="true">Extra High<small>Our strongest model end to end\.<\/small><\/span>/, 'its name and its line')
  nomatch(speed, /Fast|Balanced|Ultra/, 'no old speed name in the menu')
  match(speed, /Digs deeper and checks every figure\./, 'each row has its line')
  match(speed, /data-studio-chat-v2-row="advanced"[^>]*aria-expanded="true"/, 'Advanced options, opened')
  const switchesAt = ['web', 'deep', 'knowledge'].map(id => at(speed, `data-studio-chat-v2-source="${id}"`))
  deepEq([...switchesAt].sort((a, b) => a - b), switchesAt, 'Web search, Deep research, Your knowledge')
  match(speed, /role="switch" aria-checked="true" aria-label="Web search"/, 'a switch, on')
  match(speed, /Web search is on by default\. Changes apply to this deck; we remember them for next time\./, 'the footnote')
  match(html({ sourcesOpen: true, sources: { ...boxProps().sources, knowledgeAccess: 'locked' } }), /data-studio-chat-v2-remedy="knowledge">Pro<\/button>/, 'Your knowledge not on this plan: the existing remedy button')
  match(html({ sourcesOpen: true, sources: { ...boxProps().sources, locked: true } }), /Locked for this deck: its outline is already written\.[\s\S]*role="switch"[^>]*disabled=""/, 'locked by Director: said, switches disabled')
  nomatch(html({ sourcesOpen: true, sources: { ...boxProps().sources, showKnowledge: false } }), /data-studio-chat-v2-source="knowledge"/, 'no knowledge feature: no row')
  const preview = renderToStaticMarkup(React.createElement(Box(PREVIEW), boxProps({ sourcesOpen: true, levels: { value: 'balanced', plan: 'premium', disabled: false, onChange: noop } })))
  nomatch(preview, /data-speed-state="soon"/, 'the gate shows L3/L4: no Soon')
  // the + menu open (forced open while a side picker is open)
  const plus = html({ themePicker: { ...boxProps().themePicker, open: true, label: 'Ocean' } })
  match(plus, /data-studio-chat-v2-menu="plus"[^>]*data-side="top" data-align="start"/, 'the + menu opens above, left-aligned')
  const plusAt = ['files', 'theme', 'template'].map(id => at(plus, `data-studio-chat-v2-row="${id}"`)) // CHAT-V2-FIX-M
  deepEq([...plusAt].sort((a, b) => a - b), plusAt, 'Attach files, Theme, Template (no separate Add pictures row: PK-2012-P F6)') // CHAT-V2-FIX-M
  match(plus, /Attach files<\/span><span data-studio-chat-v2-row-note="true">PDF, Word, Excel, pictures/, 'Attach files says what it takes, pictures too') // CHAT-V2-FIX-M
  ok(at(plus, 'data-studio-chat-v2-rule') < at(plus, 'data-studio-chat-v2-row="theme"'), 'a divider before Theme and Template')
  match(plus, /Theme<\/span><span data-studio-chat-v2-row-note="true">Ocean<svg data-icon="ChevronRight"/, 'Theme shows the current name ›')
  match(plus, /Template<\/span><span data-studio-chat-v2-row-note="true">None<svg/, 'Template: None ›')
  match(plus, /data-studio-chat-v2-side="theme" data-side="right" data-align="end"><div data-stub="theme-body">/, 'Theme opens its picker to the side')
  nomatch(plus, /data-studio-chat-v2-row="drive"/, 'no Drive row without Drive')
  match(html({ themePicker: { ...boxProps().themePicker, open: true }, drive: { busy: false, onAdd: noop } }), /data-studio-chat-v2-row="drive"/, 'the Drive row with Drive')
  nomatch(html({ themePicker: { ...boxProps().themePicker, open: true }, attach: null }), /data-studio-chat-v2-row="files"/, 'uploads off: no file rows')

  // run: the page model (its handlers behave as the page's: deep on turns web on, web off turns deep off)
  const BoxRun = mountLoad(BOX, LEVELS, o).StudioChatV2Box
  const pageState = init => {
    const st = { web: false, deep: false, knowledge: false, level: 'auto', locked: false, access: 'ready', showKnowledge: true, plan: 'pro', account: 'acct-1', deck: 'deck-1', ready: true, calls: [], extra: {}, ...init }
    st.props = () => boxProps({
      account: st.account, deck: st.deck, ready: st.ready, ...st.extra,
      levels: { value: st.level, plan: st.plan, disabled: false, onChange: level => { st.calls.push(['level', level]); st.level = level; H.dirty = true } },
      sources: { web: st.web, deep: st.deep, knowledge: st.knowledge, locked: st.locked, showKnowledge: st.showKnowledge, knowledgeAccess: st.access,
        onWeb: on => { st.calls.push(['web', on]); st.web = on; if (!on) st.deep = false; H.dirty = true },
        onDeep: on => { st.calls.push(['deep', on]); st.deep = on; if (on) st.web = true; H.dirty = true },
        onKnowledge: on => { st.calls.push(['knowledge', on]); st.knowledge = on; H.dirty = true }, onKnowledgeAccess: () => st.calls.push(['access']) },
    })
    return st
  }
  const storage = memoryStorage()
  const p1 = pageState()
  const m1 = mount(BoxRun, p1.props, storage)
  deepEq([p1.web, p1.deep, p1.knowledge], [true, false, false], 'a fresh account: Web search on, the other two off by default, through the page\'s own handlers')
  deepEq(p1.calls, [['web', true]], 'one step at a time')
  eq(p1.level, 'auto', 'the speed is left to Deckster until chosen')
  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'auto', web: true, deep: false, knowledge: false }, 'the deck\'s choice is kept')
  m1.click(m1.attr('data-studio-chat-v2-button', 'speed'))
  ok(m1.attr('data-studio-chat-v2-menu', 'speed'), 'the speed button opens its menu')
  m1.click(m1.attr('data-studio-chat-v2-row', 'high'))
  eq(p1.level, 'auto', 'a Soon row does nothing')
  m1.click(m1.attr('data-studio-chat-v2-row', 'light'))
  deepEq(p1.calls.at(-1), ['level', 'fast'], 'a speed chosen calls the level picker\'s own handler')
  ok(!m1.attr('data-studio-chat-v2-menu', 'speed'), 'and closes the menu')
  eq(storedFor(storage, 'acct-1').decks['deck-1'].speed, 'fast', 'kept for the deck')
  eq(storedFor(storage, 'acct-1').last.speed, 'fast', 'remembered for next time')
  eq(textOf(m1.attr('data-studio-chat-v2-speed-name', 'true')), 'Light', 'the button shows it')
  m1.click(m1.attr('data-studio-chat-v2-button', 'speed'))
  m1.click(m1.attr('data-studio-chat-v2-row', 'advanced'))
  m1.click(m1.attr('data-studio-chat-v2-source-switch', 'web'))
  deepEq(p1.calls.at(-1), ['web', false], 'a switch calls the research option\'s own handler')
  deepEq([p1.web, p1.deep], [false, false], 'web off takes deep research with it (the page\'s rule)')
  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'fast', web: false, deep: false, knowledge: false }, 'kept for the deck')
  eq(m1.attr('data-studio-chat-v2-button', 'speed').props['data-dot'], 'true', 'the dot on the speed button')
  // a new deck: the last choice
  const p2 = pageState({ deck: 'deck-2' })
  mount(BoxRun, p2.props, storage)
  deepEq([p2.web, p2.deep, p2.knowledge, p2.level], [false, false, false, 'fast'], 'a new deck starts from the last choice (switches and speed)')
  // the first deck again, after the last choice moved on
  const p3 = pageState({ deck: 'deck-1', web: true, deep: true, knowledge: true })
  const m3 = mount(BoxRun, p3.props, storage)
  deepEq([p3.web, p3.deep, p3.knowledge], [false, false, false], 'a deck gets its own choice back')
  // a change made elsewhere (a chat command) is followed
  p3.web = true; p3.deep = true; m3.settle()
  deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'fast', web: true, deep: true, knowledge: false }, 'a change made outside the menu is this deck\'s choice too')
  deepEq([p3.web, p3.deep, p3.calls.filter(c => c[0] !== 'level').length], [true, true, 2], 'and is not undone (the two calls were the deck\'s own choice coming back)')
  // locked by Director
  const lockedStore = memoryStorage()
  const p4 = pageState({ locked: true })
  mount(BoxRun, p4.props, lockedStore)
  deepEq(p4.calls.filter(c => c[0] !== 'level'), [], 'a deck whose outline exists: its research settings are not touched')
  eq(storedFor(lockedStore, 'acct-1'), null, 'nor recorded')
  // Your knowledge waits for its access
  const store5 = memoryStorage() // a deck that kept Your knowledge on (the default is off since PK-2012-L2)
  store5.setItem('deckster.studio-chat-v2.prefs.v1.acct-1', JSON.stringify({ decks: { 'deck-1': { speed: 'auto', web: true, deep: true, knowledge: true } }, order: ['deck-1'] }))
  const p5 = pageState({ access: 'loading' })
  const m5 = mount(BoxRun, p5.props, store5)
  deepEq([p5.web, p5.deep, p5.knowledge], [true, true, false], 'access not ready: knowledge left off')
  p5.access = 'ready'; m5.settle()
  eq(p5.knowledge, true, 'access ready: turned on')
  // signed out or still loading: nothing happens
  const p6 = pageState({ ready: false })
  mount(BoxRun, p6.props, memoryStorage())
  deepEq(p6.calls, [], 'not ready: nothing applied')
  // + menu, side pickers, chips, Stop, microphone, pictures
  const seen = []
  const p7 = pageState({ extra: {
    attach: { full: false, onFiles: () => seen.push('files'), prepare: async () => { seen.push('prepare') }, onPictures: noop, picturesAccept: '.png' },
    themePicker: { label: 'Auto', open: false, onOpenChange: open => seen.push(`theme:${open}`), disabled: false, body: 'theme body' },
    voiceCall: { active: false, busy: false, disabled: false, onStart: mode => seen.push(`call:${mode}`), buttons: 'c' },
    theme: { label: 'Ocean', locked: false, sync: 'idle', onClear: () => seen.push('clear-theme') },
    files: [{ id: 'f9', name: 'a.pdf', size: 1, type: 'x', status: 'ready', uploadProgress: 100 }], onRemoveFile: id => seen.push(`remove:${id}`),
  } })
  const m7 = mount(BoxRun, p7.props, memoryStorage())
  m7.click(m7.attr('data-studio-chat-v2-button', 'plus'))
  ok(m7.attr('data-studio-chat-v2-menu', 'plus'), 'the + opens its menu')
  m7.click(m7.attr('data-studio-chat-v2-row', 'files'))
  deepEq(seen.slice(-1), ['files'], 'Attach files runs the composer\'s own attach path')
  ok(!m7.attr('data-studio-chat-v2-menu', 'plus'), 'and closes the menu')
  m7.click(m7.attr('data-studio-chat-v2-button', 'plus'))
  m7.click(m7.attr('data-studio-chat-v2-row', 'theme'))
  deepEq(seen.slice(-1), ['theme:true'], 'Theme opens the composer\'s theme picker (its own open state)')
  m7.click(m7.attr('data-studio-chat-v2-row', 'template'))
  eq(m7.attr('data-stub', 'template-body')?.props['data-open'], 'true', 'Template opens its picker to the side (the box keeps the open state when the composer does not)')
  m7.click(m7.find(n => n.props?.['aria-label'] === 'Clear theme'))
  m7.click(m7.find(n => n.props?.['aria-label'] === 'Remove a.pdf'))
  m7.click(m7.attr('data-studio-chat-v2-button', 'mic'))
  deepEq(seen.slice(-3), ['clear-theme', 'remove:f9', 'call:audio'], 'chips remove through the composer\'s handlers; the microphone starts the call (audio)')
  let stopped = 0
  const p8 = pageState({ extra: { stop: { label: 'Stop', enabled: true, onStop: () => { stopped++ } } } })
  const m8 = mount(BoxRun, p8.props, memoryStorage())
  m8.click(m8.attr('data-studio-chat-v2-button', 'stop'))
  eq(stopped, 1, 'Stop stops the build (chat clean\'s handler)')
  // a theme chosen in the side picker closes the + menu; Esc only steps back
  const themeAt = (open, label) => ({ themePicker: { label, open, onOpenChange: noop, disabled: false, body: 'b' }, ...(label === 'Auto' ? {} : { theme: { label, locked: false, sync: 'idle', onClear: noop } }) })
  const p9 = pageState({ extra: themeAt(false, 'Auto') })
  const m9 = mount(BoxRun, p9.props, memoryStorage())
  m9.click(m9.attr('data-studio-chat-v2-button', 'plus'))
  p9.extra = themeAt(true, 'Auto'); m9.settle()
  p9.extra = themeAt(false, 'Auto'); m9.settle()
  ok(m9.attr('data-studio-chat-v2-menu', 'plus'), 'Esc in the theme picker (nothing chosen): back to the + menu')
  p9.extra = themeAt(true, 'Auto'); m9.settle()
  p9.extra = themeAt(false, 'Ocean'); m9.settle()
  ok(!m9.attr('data-studio-chat-v2-menu', 'plus'), 'a theme chosen: the + menu closes too (its chip is in the box)')
  ok(m9.attr('data-studio-chat-v2-chip', 'theme'), 'the chip')
}

// ================================================================ 6. the header
function headerSuite(o = {}) {
  const Header = ssrLoad(HEADER, ON, o).StudioChatV2Header
  const base = { connectionState: 'connected', reconnectStatus: 'idle', hasDeck: true, deckName: 'Q3 board pack', slideCount: 12, onHistory: noop, onNewChat: noop, voiceCall: { active: false, busy: false, disabled: false, onStart: noop, buttons: 'c' } }
  const html = extra => renderToStaticMarkup(React.createElement(Header, { ...base, ...extra })).replace(/^<link rel="preload"[^>]*\/>/, '') // React's own image preload hint, not the header's
  const h = html()
  match(h, /^<header data-studio-chat-v2-header="true" role="group" aria-label="Chat with Maya">/, 'the top bar')
  match(h, /<img src="\/companions\/maya\/icon-96\.webp" alt="Maya" width="38" height="38"/, 'Maya\'s photo, 38 px')
  match(h, /data-studio-chat-v2-dot="online" role="img" aria-label="Maya is online"/, 'the green online dot')
  match(h, /data-studio-chat-v2-title="true" title="Q3 board pack">Q3 board pack<\/strong>/, 'the title is the deck\'s name')
  match(h, /data-studio-chat-v2-line="true" role="status" aria-live="polite">with Maya · 12 slides<\/span>/, 'with Maya · N slides (saved only when the viewer says so)')
  const icons = ['call', 'video', 'history', 'new'].map(id => at(h, `data-studio-chat-v2-icon-button="${id}"`))
  deepEq([...icons].sort((a, b) => a - b), icons, 'right, in order: Call, Video, History, New chat')
  match(h, /data-studio-chat-v2-icon-button="history" aria-label="Past chats"[^>]*><svg data-icon="PanelLeftOpen" width="18" data-stroke="1.8"/, 'History: the panel-with-arrow icon, 18 px')
  match(h, /data-studio-chat-v2-icon-button="new" aria-label="New chat"/, 'New chat')
  const none = html({ hasDeck: false })
  match(none, />New deck<\/strong><span[^>]*>with Maya<\/span>/, 'before a deck: New deck · with Maya')
  nomatch(html({ voiceCall: null }), /icon-button="(call|video)"/, 'no call feature: no Call or Video')
  match(html({ voiceCall: { ...base.voiceCall, busy: true } }), /icon-button="call"[^>]*disabled=""/, 'the microphone being asked for: Call disabled')
  const off = html({ connectionState: 'disconnected', reconnectStatus: 'exhausted', onReconnect: noop })
  match(off, /data-studio-chat-v2-dot="offline"/, 'offline dot')
  match(off, />with Maya · Couldn&#x27;t reconnect<\/span>/, 'the connection words take the place of the deck facts')
  match(off, /data-studio-chat-reconnect="true"[^>]*>Reconnect<\/button>/, 'Reconnect once the retries are used up')
  nomatch(html({ connectionState: 'disconnected', reconnectStatus: 'scheduled', onReconnect: noop }), /Reconnect<\/button>/, 'no Reconnect while it retries')
  // run
  const HeaderRun = mountLoad(HEADER, ON, o).StudioChatV2Header
  const seen = []
  const m = mount(HeaderRun, () => ({ ...base, onHistory: () => seen.push('history'), onNewChat: () => seen.push('new'), voiceCall: { ...base.voiceCall, onStart: mode => seen.push(mode) } }))
  for (const id of ['call', 'video', 'history', 'new']) m.click(m.attr('data-studio-chat-v2-icon-button', id))
  deepEq(seen, ['audio', 'video', 'history', 'new'], 'Call and Video start the call, History opens past chats, New chat starts one (the page\'s handlers)')
}

// ================================================================ the template body (the template picker's own bodies)
function templateSuite(o = {}) {
  const T = ssrLoad(TEMPLATE, ON, o)
  templateCalls.length = 0
  const props = { onSelect: noop, selectionLocked: false, showSavedTemplates: true, selectedTemplateId: 't1', onOpenLibrary: noop, onComposerAction: noop, composerUserId: 'u1', open: true, close: noop }
  match(renderToStaticMarkup(React.createElement(T.ChatV2TemplateBody, { ...props, dropdowns: true })), /data-stub="composer-template-body" data-open="true"/, 'popups flag: the composer popup body')
  eq(templateCalls.at(-1)[1].selectedTemplateId, 't1', '... with the composer\'s selection')
  const classic = renderToStaticMarkup(React.createElement(T.ChatV2TemplateBody, { ...props, dropdowns: false }))
  match(classic, /Template library[\s\S]*data-stub="separator"[\s\S]*data-stub="classic-template-content"/, 'else the classic list, as TemplatePicker draws it')
  match(renderToStaticMarkup(React.createElement(T.ChatV2TemplateBody, { ...props, dropdowns: false, selectionLocked: true })), /Template selection is locked for this deck/, 'locked: said')
  eq(T.chatV2TemplateContentProps(true).className, 'studio-template-popover', 'the popup\'s own class')
  eq(T.chatV2TemplateContentProps(false).className, 'w-64', 'the classic dropdown\'s width')
}

// ================================================================ 2. + 7. the composer branch, the page line, the registry, switch-off identity
const { stripChatV2, CHAT_V2_MARKER_RE, CHAT_V2_SCOPE_FILES, CHAT_V2_FILES, CHAT_V2_PIN_FILES, CHAT_V2_PIN_REWRITES } = await import('./studio-chat-v2-strip.mjs')
function wiringSuite(o = {}) {
  const input = INPUT in o ? o[INPUT] : read(INPUT), page = PAGE in o ? o[PAGE] : read(PAGE)
  const marked = text => text.split('\n').filter(line => CHAT_V2_MARKER_RE.test(line)).join('\n')
  const v2 = marked(input)
  const lines = input.split('\n')
  const callReturn = lines.findIndex(line => line.startsWith('  if (voiceCall?.active) return null // VOICE-CALL'))
  ok(callReturn > 0 && lines[callReturn + 1].startsWith('  if (studioChatV2On()) { // CHAT-V2'), 'the branch sits right after the call\'s return, after every hook')
  const close = lines.findIndex((line, i) => i > callReturn && line === '  } // CHAT-V2')
  eq(lines[close + 1], '  return (', 'and right before the base\'s own return')
  ok(lines.slice(callReturn + 1, close + 1).every(line => CHAT_V2_MARKER_RE.test(line)), 'every line of it marked')
  match(v2, /onWeb: onWebSearchEnabledChange, onDeep: onResearchEnabledChange, onKnowledge: onKnowledgeGraphEnabledChange/, 'the three switches are the research options\' own handlers (data.web_search, deep_research, use_knowledge_graph)')
  match(v2, /web: webSearchEnabled, deep: researchEnabled, knowledge: knowledgeGraphEnabled/, '... and values')
  match(v2, /locked: researchSettingsLocked, showKnowledge: showKnowledgeGraphToggle, knowledgeAccess: knowledgeGraphAccess, onKnowledgeAccess: \(\) => onKnowledgeGraphAccessClick\?\.\(\)/, '... lock, availability and remedy')
  match(v2, /\{\.\.\.\(studioThinkingLevels \? \{ levels: studioThinkingLevels \} : \{\}\)\}/, 'the speed is the level picker\'s value, plan and handler')
  match(v2, /sourcesOpen=\{researchOpen\} onSourcesOpenChange=\{setResearchOpen\}/, '/research opens the advanced options')
  match(v2, /onSubmit=\{guardedSubmit\} sendDisabled=\{isSubmitDisabled\} sendGate=\{chatCleanSendGate\}/, 'Send is the composer\'s guarded submit and gates')
  // the text box's keys, run: the handler's own lines with a fake composer around them
  const keyStart = lines.findIndex(line => line.startsWith('    const v2KeyDown = ')), keyEnd = lines.findIndex((line, i) => i > keyStart && line === '    } // CHAT-V2')
  ok(keyStart > 0 && keyEnd > keyStart, 'the key handler is found')
  const keySource = compile('const v2KeyDown = ' + lines.slice(keyStart, keyEnd + 1).join('\n').replace(/^\s*const v2KeyDown = /, '') + '\nmodule.exports = v2KeyDown', 'keys.ts')
  const keys = (scope, key, shiftKey = false) => {
    const calls = [], mod = { exports: null }, e = { key, shiftKey, preventDefault: () => calls.push('prevent') }
    const names = ['module', 'chatCommands', 'v2Mention', 'mentionSlides', 'filterMentionSlides', 'mentionToken', 'onInputChange', 'inputMessage', 'guardedSubmit', 'awaitingReply', 'onStopAwaiting', 'pendingActionInput', 'onCancelAction']
    const all = { chatCommands: { onKeyDown: () => false }, v2Mention: null, mentionSlides: null, filterMentionSlides: () => [], mentionToken: s => `@${s}`, onInputChange: v => calls.push(['text', v]), inputMessage: '',
      guardedSubmit: () => calls.push('send'), awaitingReply: false, onStopAwaiting: () => calls.push('stopAwaiting'), pendingActionInput: null, onCancelAction: () => calls.push('cancelAction'), ...scope }
    new Function(...names, keySource)(mod, ...names.slice(1).map(n => all[n]))
    mod.exports(e)
    return calls
  }
  deepEq(keys({}, 'Enter'), ['prevent', 'send'], 'Enter sends (the guarded submit)')
  deepEq(keys({}, 'Enter', true), [], 'Shift+Enter adds a line (nothing stopped)')
  deepEq(keys({ chatCommands: { onKeyDown: () => true } }, 'Enter'), [], 'the "/" and "@" menus take their keys first')
  deepEq(keys({ v2Mention: Object.assign(['@Ma', 'Ma'], { index: 4 }), mentionSlides: [1], filterMentionSlides: () => ['Market'], inputMessage: 'see @Ma' }, 'Tab'), ['prevent', ['text', 'see @Market ']], 'Tab or Enter picks the first slide mention')
  deepEq(keys({ awaitingReply: true, pendingActionInput: 'x' }, 'Escape'), ['prevent', 'stopAwaiting'], 'Esc while Maya replies: type anyway')
  deepEq(keys({ pendingActionInput: 'x' }, 'Escape'), ['prevent', 'cancelAction'], 'Esc on a pending action: cancel it')
  deepEq(keys({}, 'Escape'), [], 'Esc otherwise: nothing')
  match(v2, /chatClean\?\.composer\.showStop \? \{ label: CHAT_V2_WORDS\.stop, enabled: chatClean\.composer\.stopEnabled, onStop: chatClean\.onStop \}/, 'Stop is chat clean\'s stop')
  match(v2, /isTemplateReuseRunning \? \{ label: CHAT_V2_WORDS\.stopTemplate, enabled: true, onStop: \(\) => onCancelTemplateReuse\?\.\(\) \}/, '... or the template reuse stop')
  match(v2, /onFiles: \(\) => void gdriveUpload\(\), prepare: \(\) => onRequestSession\(\), onPictures: onFilesSelected/, 'Attach files is the Paperclip\'s path; pictures go to the same upload')
  match(v2, /open: themeOpen, onOpenChange: \(open\) => \{ setThemeOpen\(open\); if \(open\) void refreshSavedThemes\(\) \}/, 'Theme is the theme dropdown\'s own open state and saved-themes read')
  match(v2, /<StudioThemeMenu view=\{studioThemeView\}[^\n]*onPreset=\{handlePresetChange\} onSaved=\{handleSavedThemeChange\}[^\n]*onHex=\{handleBrandHexChange\}/, 'the theme menu with the composer\'s handlers')
  match(v2, /popupsV2 \? \{ open: composerPopup === 'template', onOpenChange: popupSetter\('template'\) \} : chatCommands\.templatePicker\.open !== undefined/, 'Template: the composer\'s popup state, or /template\'s')
  match(v2, /onSelect=\{onSelectTemplate \|\| \(\(\) => \{\}\)\}/, 'a template chosen goes to the composer\'s handler')
  match(v2, /onClear: \(\) => \{ onActiveBuildThemeProfileChange\?\.\(null\); onBuildThemeChange\(\{ mode: 'auto' \}\) \}/, 'the theme chip clears as the old clear button did')
  match(v2, /onClear: \(\) => onClearTemplate\?\.\(\)/, 'the template chip clears as before')
  match(v2, /files=\{features\.enableFileUploads \? uploadedFiles : \[\]\} onRemoveFile=\{onRemoveFile\}/, 'file chips are the uploads')
  match(v2, /const usable = studio && STUDIO_UPLOAD_ACCEPT \? files\.filter\(file => acceptsUploadFile\(file\.name\)\) : files; if \(usable\.length > 0\) onRequestSession\(\)\.then\(\(\) => onFilesSelected\(usable\)\)/, 'a drop anywhere on the chat goes the base drop\'s way')
  match(v2, /'data-studio-v4-composer': 'true'/, 'the composer root\'s marker kept')
  match(v2, /\{\.\.\.\(voiceCall \? \{ voiceCall \} : \{\}\)\}/, 'the call\'s own start handler')
  match(v2, /account=\{user \? String\(user\.id \|\| user\.email \|\| ''\) \|\| null : null\} deck=\{currentSessionId && currentSessionId !== 'new' \? currentSessionId : null\} ready=\{!!user && !isLoadingSession\}/, 'kept per account and deck, applied once signed in and loaded')
  for (const gone of [/VoiceCallButtons/, /StudioChatCleanSendSide/, /composerHint/, /Enter sends/, /CheckCircle2/, /SlidersHorizontal/, /data-studio-chat-clean-toggle/])
    nomatch(v2, gone, 'the branch draws none of the removed pieces: ' + gone)
  nomatch(v2, /fetch\(|WebSocket|sendMessage|send\(\{|deepResearch|webSearch:|useKnowledgeGraph/, 'no new wire field or send')
  // the page line
  const pageLines = page.split('\n')
  const old = pageLines.findIndex(line => line.includes('actions={STUDIO_VOICE_INTERACTIVE_ENABLED ? <DirectorCallEntry call={studioDirectorCall.call} disabled={!studioDirectorCall.eligible} /> : undefined} />}') && !CHAT_V2_MARKER_RE.test(line))
  const head = pageLines[old + 1] || ''
  match(head, /^ {18}\{studioShell && studioChatV2On\(\) && <StudioChatV2Header /, 'the new top bar right after the old header, only with the switch')
  match(head, /onHistory=\{\(\) => setShowChatHistory\(prev => !prev\)\} historyOpen=\{showChatHistory\} onNewChat=\{handleNewChatWrapped\}/, 'History and New chat are the page\'s own handlers')
  match(head, /voiceCall=\{voiceCall\.composerProps\}/, 'Call and Video: the call\'s start handler')
  match(head, /deckName=\{slideStructure\?\.metadata\?\.main_title \?\? null\} slideCount=\{effectiveSlideCount\}/, 'the deck\'s name and slide count as the page holds them')
  match(head, /sessionUnsaved=\{STUDIO_SESSION_HYGIENE_ENABLED && isUnsavedSession\}/, '"saved" follows the top bar\'s rule')
  ok(CHAT_V2_MARKER_RE.test(head), 'the page line is marked')
  // switch-off identity: the marked lines out, the base byte for byte; the marker new to the base
  for (const rel of [INPUT, PAGE, REGISTRY]) {
    const base = baseSource(rel)
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_MARKER_RE, `the base ${rel} has no CHAT-V2 marker`)
    eq(stripChatV2(rel, rel === INPUT ? input : rel === PAGE ? page : read(rel)), base, `switch off: ${rel} is the base byte for byte once the marked lines come out (pure insertions)`)
  }
  deepEq(CHAT_V2_FILES, [PAGE, INPUT], 'the two existing files with marked lines')
  // the three older proofs taught: a marked line each (an import or the composer's stub line), one call wrapped in two; put back and the marked lines out, each is its base text
  for (const rel of CHAT_V2_PIN_FILES) {
    const text = rel in o ? o[rel] : read(rel)
    ok(CHAT_V2_MARKER_RE.test(text), `${rel}: the taught line is marked`)
    for (const [has] of CHAT_V2_PIN_REWRITES[rel] || []) ok(text.includes(has), `${rel}: the wrapped call is there`)
    const base = baseSource(rel)
    if (base === null) continue
    eq(stripChatV2(rel, text), base, `${rel} is its base text once the taught lines come out`)
  }
  match(read('scripts/test-studio-connectors-gdrive-composer.mjs'), /'@\/lib\/studio-chat-v2': \{ CHAT_V2_WORDS: \{\}, chatV2ThemeColor: refuse, studioChatV2On: \(\) => false \}, \/\/ CHAT-V2/, 'the composer fixture keeps the switch off')
}

// ================================================================ 8. the CSS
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
const splitSelectors = sel => { const out = []; let depth = 0, cur = ''; for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch } if (cur.trim()) out.push(cur.trim()); return out }
const decl = (rule, prop) => { const m = new RegExp(`(?:^|[;{\\s])${prop.replace(/-/g, '\\-')}\\s*:\\s*([^;]+)`).exec(rule.body); return m ? m[1].trim() : null }
function cssSuite(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules = parseCss(css)
  const rule = (sel, media = null) => rules.find(r => r.sel === sel && r.media === media)
  ok(rules.length > 40, 'the stylesheet parsed')
  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(/data-studio-chat-v2-/.test(s), `scoped to the switch's markers: ${s}`)
  nomatch(css, /\b(gray|grey|black)\b|#000\b|#000000|#808080|slate-|purple|violet/i, 'no grey or black, no old purple')
  const light = rules.find(r => r.sel.startsWith('[data-studio-chat-v2-header], [data-studio-chat-v2-box]'))
  for (const [v, value] of [['--cv2-ink', '#1d3236'], ['--cv2-teal', '#2f6f72'], ['--cv2-teal2', '#418587'], ['--cv2-sage', '#e8f0ed'], ['--cv2-mint', '#eaf2f0'], ['--cv2-line', '#dbe4e1'], ['--cv2-mute', '#6b7c79'], ['--cv2-green', '#3e9a6e'], ['--cv2-box-line', '#c9d6d2'], ['--cv2-placeholder', '#8a9a97'], ['--cv2-send', 'var(--ss-action, #223a3f)']])
    eq(decl(light, v), value, `the Deckster palette: ${v}`)
  const dark = rules.find(r => r.sel.startsWith('.dark [data-studio-chat-v2-header], .dark [data-studio-chat-v2-box]'))
  ok(dark && splitSelectors(dark.sel).every(s => s.startsWith('.dark ')), 'a dark block')
  for (const [v, value] of [['--cv2-panel', '#1b2426'], ['--cv2-field', '#222d30'], ['--cv2-line', '#334245'], ['--cv2-ink', '#e2ebe8'], ['--cv2-mute', '#a0b1ad'], ['--cv2-teal', '#83c4bd'], ['--cv2-sage', '#243034'], ['--cv2-mint', '#1d3634']])
    eq(decl(dark, v), value, `dark: the Studio shell's dark token for ${v}`)
  eq(decl(rule('[data-studio-workspace-content]:has(> [data-studio-chat-v2-header]) > [data-studio-director-header]'), 'display'), 'none !important', 'the old header is not drawn while the new one is there')
  const header = rule('[data-studio-chat-v2-header]')
  eq(decl(header, 'gap'), '12px', 'header gap 12'); eq(decl(header, 'padding'), '12px 14px', 'header padding 12/14'); eq(decl(header, 'border-bottom'), '1px solid var(--cv2-head-line)', 'header rule')
  eq(decl(rule('[data-studio-chat-v2-avatar="header"] > img'), 'width'), '38px', 'the photo 38 px')
  match(decl(rule('[data-studio-chat-v2-avatar="header"] > img'), 'box-shadow'), /0 0 0 2px var\(--cv2-ring\), 0 0 0 3px var\(--cv2-teal2\)/, 'a white ring, then a teal ring')
  eq(decl(rule('[data-studio-chat-v2-dot]'), 'width'), '11px', 'the dot 11 px'); eq(decl(rule('[data-studio-chat-v2-dot]'), 'background'), 'var(--cv2-green)', 'green')
  eq(decl(rule('[data-studio-chat-v2-title]'), 'font-size'), '15px', 'title 15 px'); eq(decl(rule('[data-studio-chat-v2-title]'), 'font-weight'), '600', 'title 600'); eq(decl(rule('[data-studio-chat-v2-title]'), 'text-overflow'), 'ellipsis', 'one line')
  eq(decl(rule('[data-studio-chat-v2-line]'), 'font-size'), '12.5px', 'the line 12.5 px')
  const iconButton = rule('[data-studio-chat-v2-icon-button]')
  eq(decl(iconButton, 'width'), '32px', 'header buttons 32 px'); eq(decl(iconButton, 'height'), '32px', 'header buttons 32 px'); eq(decl(iconButton, 'border-radius'), '9px', 'radius 9')
  ok(!rules.some(r => r.sel.includes('icon-button="history"')), 'History is not tinted')
  const avatar = rules.find(r => r.sel.includes('[data-studio-director-part="avatar"]') && !r.sel.endsWith('> *'))
  match(decl(avatar, 'width'), /^26px/, 'Maya\'s photo beside her messages, 26 px'); match(avatar.body, /url\("\/companions\/maya\/icon-64\.webp"\)/, 'her photo')
  eq(decl(rule('[data-studio-v4-shell="true"] [data-studio-workspace-content] [data-studio-chat-v2-box][data-studio-v4-composer]'), 'padding'), '10px 14px 14px', 'the wrapper 10/14/14, beating chat clean\'s composer padding')
  const field = rule('[data-studio-chat-v2-field]')
  eq(decl(field, 'border'), '1px solid var(--cv2-box-line)', 'one rounded box'); eq(decl(field, 'border-radius'), '18px', 'radius 18'); eq(decl(field, 'padding'), '10px 10px 9px 14px', 'padding 10/10/9/14')
  eq(decl(field, 'box-shadow'), 'var(--cv2-shadow)', 'a soft shadow')
  eq(decl(light, '--cv2-shadow'), '0 1px 2px rgba(29, 50, 54, .05), 0 8px 22px rgba(29, 50, 54, .06)', 'the design\'s shadow')
  const focus = rule('[data-studio-chat-v2-field]:focus-within')
  eq(decl(focus, 'border-color'), 'var(--cv2-teal2)', 'teal outline while typing'); match(decl(focus, 'box-shadow'), /^0 0 0 3px var\(--cv2-focus\)/, 'with a soft teal ring')
  const area = rule('[data-studio-v4-shell="true"] [data-studio-chat-v2-prompt] > textarea[data-studio-chat-v2-text]')
  eq(decl(area, 'font-size'), '15px', 'text 15 px'); eq(decl(area, 'line-height'), '22px', 'line 22 px (six lines ≈ 132 px)')
  eq(decl(area, 'max-height'), '133px', 'the box grows to six lines and no further, whatever the composer\'s own resize sets')
  eq(decl(rule('[data-studio-v4-shell="true"] [data-studio-chat-v2-prompt] > textarea[data-studio-chat-v2-text]::placeholder'), 'color'), 'var(--cv2-placeholder)', 'placeholder colour')
  const button = rule('[data-studio-chat-v2-button]')
  eq(decl(button, 'width'), '32px', 'every bottom button 32 px'); eq(decl(button, 'height'), '32px', 'every bottom button 32 px'); eq(decl(button, 'border-radius'), '999px', 'round')
  eq(decl(rule('[data-studio-chat-v2-button="plus"]'), 'border'), '1px solid var(--cv2-line)', 'the + has a fine outline')
  eq(decl(rule('[data-studio-chat-v2-button="send"], [data-studio-chat-v2-button="stop"]'), 'background'), 'var(--cv2-send)', 'Send (and Stop) deep teal')
  const pill = rule('[data-studio-chat-v2-button="speed"]')
  eq(decl(pill, 'width'), 'auto', 'the speed pill is as wide as its words'); eq(decl(pill, 'padding'), '0 11px 0 9px', 'pill padding'); eq(decl(pill, 'background'), 'var(--cv2-sage)', 'sage')
  eq(decl(pill, 'font-size'), '13px', '13 px'); eq(decl(pill, 'font-weight'), '600', '600'); ok(decl(pill, 'height') === null, 'the pill keeps the 32 px height')
  eq(decl(rule('[data-studio-chat-v2-meter] > i'), 'width'), '3px', 'bars 3 px wide')
  deepEq([1, 2, 3, 4].map(n => decl(rule(`[data-studio-chat-v2-meter] > i:nth-child(${n})`), 'height')), ['5px', '8px', '11px', '14px'], 'bars 5 / 8 / 11 / 14 px')
  eq(decl(rule('[data-studio-chat-v2-meter] > i[data-on="true"]'), 'background'), 'var(--cv2-teal)', 'filled bars teal'); eq(decl(rule('[data-studio-chat-v2-meter] > i'), 'background'), 'var(--cv2-off)', 'others pale')
  const chip = rule('[data-studio-chat-v2-chip]')
  eq(decl(chip, 'font-size'), '12px', 'chips 12 px'); eq(decl(chip, 'background'), 'var(--cv2-mint)', 'mint'); eq(decl(chip, 'border-radius'), '8px', 'radius 8')
  eq(decl(rule('[data-studio-chat-v2-swatch]'), 'width'), '10px', 'the swatch 10 px')
  const menu = rule('[data-studio-chat-v2-menu]')
  eq(decl(menu, 'border-radius'), '16px', 'menus radius 16'); eq(decl(menu, 'padding'), '6px', 'padding 6'); match(decl(menu, 'max-width'), /380px/, 'at most 380 wide')
  eq(decl(light, '--cv2-menu-shadow'), '0 16px 38px rgba(29, 50, 54, .16)', 'the menu shadow')
  eq(decl(rule('[data-studio-chat-v2-row]'), 'grid-template-columns'), '28px minmax(0, 1fr) auto', 'rows: 28 px icon, title, note')
  eq(decl(rule('[data-studio-chat-v2-row][data-selected="true"]'), 'background'), 'var(--cv2-mint)', 'the chosen row mint')
  eq(decl(rule('[data-studio-chat-v2-row-title]'), 'font-size'), '14px', 'row title 14 px')
  const sw = rule('[data-studio-chat-v2-switch]')
  eq(decl(sw, 'width'), '34px', 'switch 34 px'); eq(decl(sw, 'height'), '20px', 'switch 20 px'); eq(decl(sw, 'background'), 'var(--cv2-switch-off)', 'off pale')
  eq(decl(rule('[data-studio-chat-v2-switch="on"]'), 'background'), 'var(--cv2-teal)', 'on teal')
  eq(decl(rule('[data-studio-chat-v2-footnote]'), 'font-size'), '11.5px', 'footnote 11.5 px')
  eq(decl(rule('[data-studio-chat-v2-chevron="open"]'), 'transform'), 'rotate(180deg)', 'the Advanced chevron turns')
  ok(rule('[data-studio-chat-v2-drop]'), 'files dragged over the chat: the drop overlay')
}

// ================================================================ run
libSuite()
boxSuite()
headerSuite()
templateSuite()
wiringSuite()
cssSuite(read(CSS))
// the registry and the package script
{
  const registry = await import('./studio-later-changes.mjs')
  ok(registry.LATER_STRIPS.includes(stripChatV2), 'the strip is registered for the older pins')
  for (const rel of CHAT_V2_SCOPE_FILES) ok(registry.LATER_CHANGE_FILES.has(rel), `the registry names ${rel}`)
  match(read('package.json'), /"test:studio-chat-v2": "node scripts\/test-studio-chat-v2\.mjs"/, 'the package script')
  for (const rel of [LIB, BOX, HEADER, TEMPLATE]) nomatch(read(rel), /\bfetch\(|new WebSocket|XMLHttpRequest/, `${rel} sends nothing`)
}

// ================================================================ 9. mutants
let killed = 0
const killedBy = (suite, overrides) => { counting = false; try { suite(overrides); return false } catch { return true } finally { counting = true } }
const mutants = [
  [LIB, "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 !== 'false'", 'the switch read loosely', libSuite],
  [LIB, "process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_CHAT_V2", 'STUDIO_CHAT_V2', 'the switch counts outside the Studio shell', libSuite],
  [LIB, "{ id: 'high', level: 'best'", "{ id: 'high', level: 'max'", 'High is not level 3', libSuite],
  [LIB, "name: 'Medium', bars: 2", "name: 'Balanced', bars: 2", 'the old name Balanced back', libSuite],
  [LIB, "line: stop.comingSoon ? CHAT_V2_WORDS.previewSoon : spec.line", "line: stop.comingSoon ? LEVEL_COPY.comingSoon : spec.line", 'the preview line says Balanced', libSuite],
  [LIB, "if (!stop) return { ...spec, state: 'soon' as const", "if (!stop) return { ...spec, state: 'selectable' as const", 'hidden levels drawn selectable', libSuite],
  [LIB, '(knowledgeReady && !sources.knowledge ? 1 : 0)', '(!sources.knowledge ? 1 : 0)', 'an unusable knowledge switch counts as off', libSuite],
  [LIB, "if (input.saveState === 'saved' && !input.sessionUnsaved)", "if (input.saveState === 'saved')", 'saved said without a history row', libSuite],
  [LIB, 'while (order.length > CHAT_V2_MAX_DECKS)', 'while (false)', 'the deck records grow without end', libSuite],
  [LIB, 'web: raw.web || raw.deep', 'web: raw.web', 'deep research without web search', libSuite],
  [LIB, 'if (opts.locked) return null', 'if (false) return null', 'Director\'s lock ignored', libSuite],
  [LIB, "`deckster.studio-chat-v2.prefs.v1.${account}`", "'deckster.studio-chat-v2.prefs.v1'", 'one account\'s choices shown to another', libSuite],
  [LIB, "speed: 'auto', web: true, deep: false, knowledge: false", "speed: 'auto', web: true, deep: true, knowledge: true", 'all three on by default (PK-2012-L2 ruled only Web search on)', libSuite],
  [BOX, 'data-mpick="gauge"', 'data-mpick="speed"', 'the /model lookup misses the speed button', boxSuite],
  [BOX, 'data-level-picker={p.levels ? "gauge" : undefined}', '', 'the Standard / Agent chips stay beside the speed button', boxSuite],
  [BOX, 'data-level-picker={p.levels ? "gauge" : undefined}', 'data-level-picker="gauge"', 'the chips hidden even when the speed drives nothing', boxSuite],
  [BOX, '{advanced.dot ? <i data-studio-chat-v2-dot-mark', '{true ? <i data-studio-chat-v2-dot-mark', 'the dot always drawn', boxSuite],
  [BOX, '{stop ? (', '{false ? (', 'no Stop while Maya builds', boxSuite],
  [BOX, 'disabled={r.state === "soon"}', 'disabled={false}', 'Soon rows clickable', boxSuite],
  [BOX, 'const remedy = s.id === "knowledge" && p.sources.knowledgeAccess !== "ready"', 'const remedy = false', 'no remedy for knowledge without access', boxSuite],
  [BOX, '{...p.sendGate}', '', 'chat clean\'s gate lost', boxSuite],
  [BOX, 'if (step) { r.sourceSteps += 1; apply(step.id, step.on); return }', 'if (step) { r.sourceSteps += 1; return }', 'the remembered choice never applied', boxSuite],
  [BOX, 'if (sources.locked || !deck) return', 'if (!deck) return', 'a locked deck recorded', boxSuite],
  [BOX, 'knowledge: knowledgeReady ? have.knowledge : stored.prefs.knowledge', 'knowledge: have.knowledge', 'knowledge forced off by a missing access is remembered', boxSuite],
  [BOX, 'if (levels.value !== want) remember({ ...stored.prefs, speed: levels.value })', '', 'a chosen speed not kept', boxSuite],
  [BOX, "if (choiceAtOpen.current !== null && choiceAtOpen.current !== choiceNow) setPlusOpen(false)", '', 'the + menu stays open after a choice', boxSuite],
  [BOX, 'onClick={() => p.voiceCall?.onStart("audio")}', 'onClick={() => p.voiceCall?.onStart("video")}', 'the microphone starts a video call', boxSuite],
  [HEADER, 'onClick={() => voiceCall.onStart("audio")}', 'onClick={() => voiceCall.onStart("video")}', 'Call starts a video call', headerSuite],
  [HEADER, 'onClick={() => onHistory()}', 'onClick={() => onNewChat()}', 'History starts a new chat', headerSuite],
  [HEADER, 'const line = link.words ? `${CHAT_V2_WORDS.withCompanion} · ${link.words}` : head.line', 'const line = head.line', 'a lost connection not said', headerSuite],
  [TEMPLATE, 'if (p.dropdowns) {', 'if (!p.dropdowns) {', 'the wrong template body', templateSuite],
  [INPUT, 'onWeb: onWebSearchEnabledChange, onDeep: onResearchEnabledChange', 'onWeb: onResearchEnabledChange, onDeep: onWebSearchEnabledChange', 'the switches crossed', wiringSuite],
  [INPUT, 'onSubmit={guardedSubmit}', 'onSubmit={onSubmit}', 'Send skips the upload guard', wiringSuite],
  ['scripts/test-studio-knowledge-wp7b.mjs', 'eq(undoKnowledgeTitle(rel, stripChatV2(rel, read(rel))), baseSource(rel), rel +', 'eq(undoKnowledgeTitle(rel, stripChatV2(rel, read(rel).trim())), baseSource(rel), rel +', 'a taught call edited beyond the wrap', wiringSuite],
  [INPUT, "if (plain && key === 'Enter')", "if (key === 'Enter')", 'Shift+Enter sends', wiringSuite],
  [INPUT, "if (awaitingReply) { e.preventDefault(); onStopAwaiting?.() }", "if (awaitingReply) { e.preventDefault() }", 'Esc no longer stops the wait', wiringSuite],
  [INPUT, "if (chatCommands.onKeyDown(e) === true) return", "chatCommands.onKeyDown(e)", 'the menus lose their keys', wiringSuite],
  [INPUT, "  if (studioChatV2On()) { // CHAT-V2 (NEXT_PUBLIC_STUDIO_CHAT_V2", "  if (studioChatV2On() || true) { // CHAT-V2 (NEXT_PUBLIC_STUDIO_CHAT_V2", 'the branch runs with the switch off', wiringSuite],
  [INPUT, "  if (voiceCall?.active) return null // VOICE-CALL", "  if (voiceCall?.active) return null // VOICE-CALL edited", 'a base line edited', wiringSuite],
  [PAGE, 'onNewChat={handleNewChatWrapped}', 'onNewChat={handleNewChat}', 'New chat skips the page\'s wrapper', wiringSuite],
  [PAGE, '{studioShell && studioChatV2On() && <StudioChatV2Header', '{<StudioChatV2Header', 'the top bar drawn with the switch off', wiringSuite],
]
const haveBase = baseSource(INPUT) !== null
for (const [file, from, to, name, suite] of mutants) {
  if ((name === 'a base line edited' || name === 'a taught call edited beyond the wrap') && !haveBase) { console.log(`(no base commit in this clone: the mutant "${name}" is skipped)`); continue }
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
const cssMutants = [
  ['--cv2-teal: #2f6f72;', '--cv2-teal: #3b82f6;', 'off-palette teal'],
  ['min-height: 23px; max-height: 133px;', 'min-height: 23px;', 'no six-line cap'],
  ['width: 32px; height: 32px;\n  padding: 0; border: 0; border-radius: 999px;', 'width: 28px; height: 28px;\n  padding: 0; border: 0; border-radius: 999px;', 'bottom buttons 28 px'],
  ['border: 1px solid var(--cv2-box-line); border-radius: 18px;', 'border: 1px solid var(--cv2-box-line); border-radius: 12px;', 'box radius 12'],
  ['[data-studio-chat-v2-field]:focus-within {', '[data-studio-chat-v2-field]:hover {', 'no teal outline while typing'],
  ['[data-studio-chat-v2-meter] > i:nth-child(4) { height: 14px; }', '[data-studio-chat-v2-meter] > i:nth-child(4) { height: 12px; }', 'meter bar 4 too short'],
  ['[data-studio-chat-v2-meter] > i { display: block;', 'i { display: block;', 'an unscoped selector'],
  ['> [data-studio-director-header] { display: none !important; }', '> [data-studio-director-header] { opacity: .5; }', 'the old header still drawn'],
  ['--cv2-panel: #1b2426;', '--cv2-panel: #111111;', 'dark panel off the shell\'s token'],
  ['  border: 1px solid var(--cv2-line); border-radius: 16px; background: var(--cv2-panel);', '  border: 1px solid var(--cv2-line); border-radius: 8px; background: var(--cv2-panel);', 'menus radius 8'],
  ['[data-studio-chat-v2-switch="on"] { background: var(--cv2-teal); }', '[data-studio-chat-v2-switch="on"] { background: #808080; }', 'a grey switch'],
]
const css = read(CSS)
for (const [from, to, name] of cssMutants) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(killedBy(cssSuite, css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2: ok (${checks} checks, ${killed} mutants caught)`)
