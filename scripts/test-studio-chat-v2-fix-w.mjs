#!/usr/bin/env node
// PK-2012-P slice W (DECK-1, 22 Dec 2026; PK-2012-R truth trace, CHIEF CA2-574): Web search is OFF by default in the new Studio chat's Advanced options, behind its OWN build flag NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF
// (exact "true", default off; it counts only where PK-2012-K's switch counts: NEXT_PUBLIC_STUDIO_CHAT_V2 with NEXT_PUBLIC_STUDIO_V4_SHELL). Keyless, offline: no network, no model call; react-dom/server and a small hook runner only.
//   1. switch-off identity: the message box (slice K's file) is its base byte for byte once this change's marked lines come out (three pure insertions); registry, package.json, the older strip and proof this change teaches; the older strips read it as the base
//   2. the lib: the flag (exact "true", only with chat v2), the words, the defaults, the new storage key; every wrapper returns exactly what the base function returns with the flag off; with it on, the v2 entry and Web search off
//   3. the box drawn: the Advanced footnote, flag on and off (and the flag on without chat v2: K's own words)
//   4. the box run (a hook runner clicks it, the page's own handlers are the fakes): flag off the L2 default is untouched (Web search turned on, prefs.v1); flag on a new chat leaves Web search off, writes prefs.v2 only and ignores a v1 record
//      that holds web:true; a person who turns Web search on gets it, and it is remembered; the wire field the page would send (data.web_search) is false with the flag on and a fresh storage, true with it off
//   5. the source: literal env read, nothing sent or fetched, nothing logged
//   6. mutants: each load-bearing line, changed, is caught
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
// The base: uat 33b713a2 (PK-2012-K, the L slices and the PK-2012-P slices R, M, V, K and K2 merged). Set STUDIO_CHAT_V2_FIX_W_BASE for another one. Other PK-2012-P slices' lines (registry, package.json, the message box) are put aside on BOTH sides
// (dropOtherP), so a base that already has them, or one that gets them later (merged beside this change), does not matter.
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_W_BASE || '33b713a2'
const read = rel => stripChatV2FixF(rel, stripAppText(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-F (PK-2012-P slice F): files are read without slice F's lines (its registry and package.json lines, and its lines in the older proofs it taught, slice K2's among them) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const baseCache = new Map()
function baseSource(rel) {
  if (baseCache.has(rel)) return baseCache.get(rel)
  let text = null
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); text = git(['show', `${BASE_COMMIT}:${rel}`]) } catch { text = null }
  baseCache.set(rel, text)
  return text
}
const haveBase = baseSource('lib/studio-chat-v2.ts') !== null

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const KLIB = 'lib/studio-chat-v2.ts'
const LIB = 'lib/studio-chat-v2-fix-w.ts'
const BOX = 'components/builder/chat-v2/studio-chat-v2-box.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'
const K2_STRIP = 'scripts/studio-chat-v2-fix-k2-strip.mjs'
const K2_TEST = 'scripts/test-studio-chat-v2-fix-k2.mjs'
const HOOK = 'hooks/use-deckster-websocket-v2.ts'

const strip = await import('./studio-chat-v2-fix-w-strip.mjs')
const { stripChatV2FixW, CHAT_V2_FIX_W_MARKER_RE, CHAT_V2_FIX_W_PIN_LINE_RE, CHAT_V2_FIX_W_FILES, CHAT_V2_FIX_W_REWRITES, CHAT_V2_FIX_W_PIN_FILES, CHAT_V2_FIX_W_NEW_FILES, CHAT_V2_FIX_W_SCOPE_FILES } = strip
const { CHAT_V2_MARKER_RE, stripChatV2 } = await import('./studio-chat-v2-strip.mjs')
const { stripChatV2MidC } = await import('./studio-chat-v2-mid-c-strip.mjs')
const { stripChatV2FixK2 } = await import('./studio-chat-v2-fix-k2-strip.mjs')
const { CHAT_V2_MID_A_MARKER_RE } = await import('./studio-chat-v2-mid-a-strip.mjs')
const { CHAT_V2_MID_B_MARKER_RE } = await import('./studio-chat-v2-mid-b-strip.mjs')
const { CHAT_V2_MID_C_MARKER_RE } = await import('./studio-chat-v2-mid-c-strip.mjs')
const { CHAT_V2_MID_D_MARKER_RE } = await import('./studio-chat-v2-mid-d-strip.mjs')
const { CHAT_V2_FIX_K_MARKER_RE } = await import('./studio-chat-v2-fix-k-strip.mjs')
const { CHAT_V2_FIX_K2_MARKER_RE } = await import('./studio-chat-v2-fix-k2-strip.mjs')
const { CHAT_V2_FIX_M_MARKER_RE } = await import('./studio-chat-v2-fix-m-strip.mjs')
const { CHAT_V2_FIX_R_MARKER_RE } = await import('./studio-chat-v2-fix-r-strip.mjs')
const { CHAT_V2_FIX_V_MARKER_RE } = await import('./studio-chat-v2-fix-v-strip.mjs')
const { LATER_CHANGE_FILES, LATER_STRIPS } = await import('./studio-later-changes.mjs')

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

const storedV2 = (storage, account) => JSON.parse(storage.getItem(`deckster.studio-chat-v2.prefs.v2.${account}`) || 'null')
const V1 = account => `deckster.studio-chat-v2.prefs.v1.${account}`
const V2 = account => `deckster.studio-chat-v2.prefs.v2.${account}`
const WEBOFF = { ...LEVELS, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }
const FOOTNOTE_OLD = 'Web search is on by default. Changes apply to this deck; we remember them for next time.'
const FOOTNOTE_NEW = "Web search is off by default so your brief's own figures are used. Turn it on to add research. Changes apply to this deck; we remember them for next time."
/** What the page puts on the wire for the three switches (hooks/use-deckster-websocket-v2.ts buildUserMessage: web_search = (webSearch ?? false) || deepResearch). */
const wire = st => ({ web_search: Boolean(st.web) || Boolean(st.deep), deep_research: Boolean(st.deep), use_knowledge_graph: Boolean(st.knowledge) })

// ================================================================ 1. switch-off identity
// The PK-2012-P slices are built apart and merged one after another: once another slice's lines are in a file, they are not this change's and not the base's, so they are put aside first on both sides.
const OTHER_P_MARK = /(?<![\w-])CHAT-V2-FIX-(?!W(?![\w-]))[A-Z][A-Z0-9]*(?![\w-])/
function dropOtherP(rel, text) {
  if (rel === REGISTRY) return text.replace(/^.*import\('\.\/studio-chat-v2-fix-(?!w-)[a-z0-9]+-strip\.mjs'\).*\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice (?!W\b)[A-Z][A-Z0-9]*\b.*\n/gm, '')
  if (rel === PACKAGE) return text.replace(/^ {4}"test:studio-chat-v2-fix-(?!w")[a-z0-9]+": "node scripts\/test-studio-chat-v2-fix-(?!w\.)[a-z0-9]+\.mjs",\n/gm, '')
  if (rel === BOX) return text.split('\n').filter(line => !OTHER_P_MARK.test(line)).join('\n')
  // CHAT-V2-FIX-S (PK-2012-P slice S): slice S composes its strip into slice K2's proof's `read` line; put this change's own line back, then drop S's marked lines (its import) like any other slice's
  if (rel === K2_TEST) return text.replace(/^const read = rel => stripChatV2FixS\(rel, stripChatV2FixW\(rel, (fs\.readFileSync\(path\.join\(repoRoot, rel\), 'utf8'\))\)\) \/\/ CHAT-V2-FIX-W \(PK-2012-P slice W\): files are read without slice W's lines \/\/ CHAT-V2-FIX-S.*$/m, (_, r) => `const read = rel => stripChatV2FixW(rel, ${r}) // CHAT-V2-FIX-W (PK-2012-P slice W): files are read without slice W's lines (its registry, package.json and message box lines)`).split('\n').filter(line => !OTHER_P_MARK.test(line)).join('\n')
  return text
}
function identitySuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  deepEq(CHAT_V2_FIX_W_FILES, [BOX], 'one existing app file with marked lines: the message box')
  deepEq(CHAT_V2_FIX_W_PIN_FILES, [K2_STRIP, K2_TEST], "two older files taught: slice K2's strip (every older proof reads through it) and slice K2's own proof")
  deepEq(CHAT_V2_FIX_W_NEW_FILES, [LIB, 'scripts/studio-chat-v2-fix-w-strip.mjs', 'scripts/test-studio-chat-v2-fix-w.mjs'], 'three new files')
  deepEq(Object.keys(CHAT_V2_FIX_W_REWRITES), [K2_TEST], "one rewritten line, in slice K2's proof (its `read`)")
  for (const rel of [...CHAT_V2_FIX_W_FILES, ...CHAT_V2_FIX_W_PIN_FILES, REGISTRY, PACKAGE]) {
    const now = dropOtherP(rel, text(rel)), base0 = baseSource(rel)
    if (base0 === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    const base = dropOtherP(rel, base0)
    const pin = CHAT_V2_FIX_W_PIN_FILES.includes(rel), marked = pin ? CHAT_V2_FIX_W_PIN_LINE_RE : CHAT_V2_FIX_W_MARKER_RE
    nomatch(base, marked, `the base ${rel} has no CHAT-V2-FIX-W marker${pin ? ' comment' : ''}`)
    eq(stripChatV2FixW(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    eq(stripChatV2FixW(rel, stripChatV2FixW(rel, now)), base, `${rel}: the strip is idempotent`)
    // pure insertions (a taught line put back first): every line not in the base is marked, and the base lines are all there in order
    let unwrapped = now
    for (const [has, was] of CHAT_V2_FIX_W_REWRITES[rel] || []) { ok(now.includes(has), `${rel}: the rewritten line is there`); match(has, CHAT_V2_FIX_W_PIN_LINE_RE, 'and marked'); nomatch(was, CHAT_V2_FIX_W_PIN_LINE_RE, 'its old text is unmarked'); unwrapped = unwrapped.replace(has, () => was) }
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order`)
    for (const line of added) ok(marked.test(line) || /PK-2012-P slice W\b|test-studio-chat-v2-fix-w\.mjs/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)
    ok(added.length > 0 || (CHAT_V2_FIX_W_REWRITES[rel] || []).length > 0, `${rel} is changed`)
    if (rel === BOX) eq(added.length, 3, 'the box: three marked lines (an import and two statements), all pure insertions')
    // the older strips read this change as they read the base (K's and slice C's strips take every PK-2012-P slice's registry and package.json lines out)
    const alike = (name, f) => eq(f(rel, now), f(rel, base), `${name} reads ${rel} as it reads the base`)
    if (rel === REGISTRY) alike("K's strip", stripChatV2)
    if (rel === REGISTRY || rel === PACKAGE) alike("slice C's strip", stripChatV2MidC)
  }
  // slice K2's strip, which every older proof reads through, takes this change's lines out first: the registry, package.json and the box read as the base
  for (const rel of [REGISTRY, PACKAGE, BOX]) {
    const base0 = baseSource(rel)
    if (base0 === null) continue
    const through = stripChatV2FixK2(rel, dropOtherP(rel, text(rel))), base = stripChatV2FixK2(rel, dropOtherP(rel, base0))
    nomatch(through, /fix-w-strip|test:studio-chat-v2-fix-w|CHAT-V2-FIX-W/, `slice K2's strip leaves nothing of this change in ${rel}`)
    eq(through, base, `through slice K2's strip, ${rel} reads as the base reads`)
  }
  const k2 = text(K2_STRIP)
  match(k2, /^import \{ stripChatV2FixW \} from '\.\/studio-chat-v2-fix-w-strip\.mjs' \/\/ CHAT-V2-FIX-W/m, "slice K2's strip imports this change's (a marked line)")
  match(k2, /^  text = stripChatV2FixW\(rel, text\) \/\/ CHAT-V2-FIX-W/m, '... and calls it first (a marked line)')
  match(dropOtherP(K2_TEST, text(K2_TEST)), /^const read = rel => stripChatV2FixW\(rel, fs\.readFileSync\(path\.join\(repoRoot, rel\), 'utf8'\)\) \/\/ CHAT-V2-FIX-W/m, "slice K2's proof reads through this change's strip")
  eq(stripChatV2('scripts/studio-later-changes.mjs', "a\n  ...(await import('./studio-chat-v2-fix-w-strip.mjs')).X, // LATER-CHANGE: DECK-1, PK-2012-P slice W words (NEXT_PUBLIC_STUDIO_CHAT_V2)\nb\n"), 'a\nb\n', "K's strip takes this change's registry line out (the one-letter PK-2012-P rule)")
  for (const rel of CHAT_V2_FIX_W_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (haveBase) eq(baseSource(rel), null, `${rel} is new`) }
  for (const rel of [...CHAT_V2_FIX_W_FILES, ...CHAT_V2_FIX_W_NEW_FILES, ...CHAT_V2_FIX_W_PIN_FILES, REGISTRY, PACKAGE]) { ok(CHAT_V2_FIX_W_SCOPE_FILES.has(rel), `scope: ${rel}`); ok(LATER_CHANGE_FILES.has(rel), `registered scope: ${rel}`) }
  eq(CHAT_V2_FIX_W_SCOPE_FILES.size, CHAT_V2_FIX_W_FILES.length + CHAT_V2_FIX_W_NEW_FILES.length + CHAT_V2_FIX_W_PIN_FILES.length + 2, 'the scope is exactly those files')
  ok(LATER_STRIPS.includes(stripChatV2FixW), 'the strip is registered for the older pins')
  eq(stripChatV2FixW('lib/other.ts', 'x // CHAT-V2-FIX-W'), 'x // CHAT-V2-FIX-W', 'another file is left alone'); eq(stripChatV2FixW(BOX, null), null, 'a missing text is returned as it is')
  nomatch('// CHAT-V2-FIX-WX', CHAT_V2_FIX_W_MARKER_RE, 'the marker is a whole token'); nomatch('// CHAT-V2-FIX-W-2', CHAT_V2_FIX_W_MARKER_RE, '... with no dash after it')
  for (const m of ['CHAT-V2', 'CHAT-V2-MID-A', 'CHAT-V2-MID-C', 'CHAT-V2-FIX-R', 'CHAT-V2-FIX-M', 'CHAT-V2-FIX-K', 'CHAT-V2-FIX-K2', 'CHAT-V2-FIX-V']) nomatch(`x // ${m}`, CHAT_V2_FIX_W_MARKER_RE, `${m} is not this change's`)
  for (const other of [CHAT_V2_MARKER_RE, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE, CHAT_V2_FIX_K_MARKER_RE, CHAT_V2_FIX_K2_MARKER_RE, CHAT_V2_FIX_M_MARKER_RE, CHAT_V2_FIX_R_MARKER_RE, CHAT_V2_FIX_V_MARKER_RE]) nomatch('x // CHAT-V2-FIX-W', other, "this change's marker is no other change's")
  // registered after slice K2: two registry lines and one package script
  const registry = text(REGISTRY)
  const TAIL = ' // LATER-CHANGE: DECK-1, PK-2012-P slice W Studio chat Advanced options: Web search off by default, behind NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF (NEXT_PUBLIC_STUDIO_CHAT_V2)'
  deepEq(registry.split('\n').filter(line => line.includes("import('./studio-chat-v2-fix-w-strip.mjs')")), [
    "  ...(await import('./studio-chat-v2-fix-w-strip.mjs')).CHAT_V2_FIX_W_SCOPE_FILES," + TAIL,
    "  (await import('./studio-chat-v2-fix-w-strip.mjs')).stripChatV2FixW," + TAIL,
  ], 'the two registry lines')
  const regLines = registry.split('\n')
  const scopeAt = regLines.findIndex(line => line.includes('CHAT_V2_FIX_W_SCOPE_FILES')), stripAt = regLines.findIndex(line => line.includes('stripChatV2FixW'))
  const closing = regLines.map((line, i) => (line.includes('one line per later change, above this comment') ? i : -1)).filter(i => i >= 0)
  ok(scopeAt > regLines.findIndex(line => line.includes('CHAT_V2_FIX_K_SCOPE_FILES')), 'the scope line comes after slice K')
  ok(closing.find(i => i > scopeAt) - scopeAt < 20, '... and in the same list (above its closing comment)')
  ok(stripAt > regLines.findIndex(line => line.includes('stripChatV2FixK,')), 'the strip line comes after slice K')
  ok(closing.find(i => i > stripAt) - stripAt < 20, '... and in the same list (above its closing comment)')
  const pkg = text(PACKAGE)
  ok(pkg.split('\n').includes('    "test:studio-chat-v2-fix-w": "node scripts/test-studio-chat-v2-fix-w.mjs",'), 'the package script line')
  eq(JSON.parse(pkg).scripts['test:studio-chat-v2-fix-w'], 'node scripts/test-studio-chat-v2-fix-w.mjs', 'it parses')
}

// ================================================================ 2. the lib
/** A storage that remembers every write (map) and every read. */
function spyStorage(seed = {}) {
  const map = new Map(Object.entries(seed)), reads = [], writes = []
  return { map, reads, writes, getItem: key => { reads.push(key); return map.has(key) ? map.get(key) : null }, setItem: (key, value) => { writes.push(key); map.set(key, String(value)) } }
}
const V1_WEB_ON = JSON.stringify({ last: { speed: 'high-ish', web: true, deep: false, knowledge: false }, decks: { 'deck-1': { speed: 'fast', web: true, deep: false, knowledge: false } }, order: ['deck-1'] })
function libSuite(o = {}) {
  const src = LIB in o ? o[LIB] : read(LIB)
  const lib = env => ssrLoad(LIB, env, o), K = env => ssrLoad(KLIB, env, o)
  match(src, /export const STUDIO_CHAT_V2_WEB_OFF = process\.env\.NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF === 'true'/, 'a literal exact-"true" env read, so Next inlines it')
  match(src, /export const studioChatV2WebOff = \(\): boolean => STUDIO_CHAT_V2_WEB_OFF && studioChatV2On\(\)/, 'it also asks chat v2 itself (studioChatV2On)')
  deepEq([...src.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]), ['@/lib/studio-chat-v2'], "the lib imports slice K's lib only")
  nomatch(src, /\bfetch\(|new WebSocket|XMLHttpRequest|console\.|localStorage\.|window\./, 'nothing sent, fetched or logged, no storage of its own (the storage is handed in)')
  // the flag
  eq(lib(WEBOFF).studioChatV2WebOff(), true, 'on: the flag with chat v2 and the shell')
  eq(lib(WEBOFF).STUDIO_CHAT_V2_WEB_OFF, true, '... the raw flag too')
  for (const [label, env] of [['default', {}], ['chat v2 only', ON], ['flag only', { NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }], ['flag, shell, no chat v2', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }], ['flag, chat v2, no shell', { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }],
    ['chat v2 "false"', { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false', NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }], ['flag "false"', { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'false' }], ['flag "TRUE"', { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'TRUE' }],
    ['flag "1"', { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: '1' }], ['flag "yes"', { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'yes' }], ['flag empty', { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: '' }], ['flag " true"', { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: ' true' }]])
    eq(lib(env).studioChatV2WebOff(), false, `off: ${label}`)
  // the constants
  const W = lib(WEBOFF)
  eq(W.CHAT_V2_FIX_W_FOOTNOTE, FOOTNOTE_NEW, 'the footnote, word for word')
  deepEq(W.CHAT_V2_FIX_W_DEFAULT_PREFS, { speed: 'auto', web: false, deep: false, knowledge: false }, 'the defaults with the flag on: Web search off, Deep research and Your knowledge off, the speed left to Deckster')
  eq(Object.isFrozen(W.CHAT_V2_FIX_W_DEFAULT_PREFS), true, '... frozen')
  eq(W.chatV2FixWPrefsKey('a1'), 'deckster.studio-chat-v2.prefs.v2.a1', 'the new key')
  eq(W.chatV2FixWPrefsKey('a1') !== W.chatV2FixWPrefsKey('a2'), true, '... one per account')
  eq(W.chatV2FixWPrefsKey('a1') !== K(WEBOFF).chatV2PrefsKey('a1'), true, "... not slice K's key")
  deepEq(K(ON).CHAT_V2_DEFAULT_PREFS, { speed: 'auto', web: true, deep: false, knowledge: false }, "slice K's own defaults are not touched (Web search on: PK-2012-L2)")
  eq(K(ON).CHAT_V2_WORDS.footnote, FOOTNOTE_OLD, "slice K's own footnote is not touched")
  // the words
  deepEq(W.chatV2FixWWords(), { footnote: FOOTNOTE_NEW }, 'flag on: the footnote is taken over')
  for (const env of [ON, {}, SHELL, { NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }, { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'false' }]) deepEq(lib(env).chatV2FixWWords(), {}, `flag off (${JSON.stringify(env)}): no word is taken over`)
  // flag OFF: every wrapper is the base function (same answers, same writes, same keys)
  const cases = [
    [{}, 'a1', 'd1'], [{ [V1('a1')]: V1_WEB_ON }, 'a1', 'd1'], [{ [V1('a1')]: V1_WEB_ON }, 'a1', 'd9'], [{ [V1('a1')]: V1_WEB_ON }, 'a2', 'd1'], [{ [V1('a1')]: V1_WEB_ON }, null, 'd1'], [{ [V1('a1')]: 'not json' }, 'a1', 'd1'],
    [{ [V1('a1')]: '[]' }, 'a1', 'd1'], [{ [V1('a1')]: JSON.stringify({ last: { speed: 'zzz', web: false, deep: true, knowledge: true } }) }, 'a1', null], [{ [V2('a1')]: V1_WEB_ON }, 'a1', 'd1'],
  ]
  for (const env of [ON, {}, { ...ON, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'false' }, { NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true' }]) {
    const L = lib(env), Kb = K(env)
    for (const [seed, account, deck] of cases) {
      const a = spyStorage(seed), b = spyStorage(seed)
      deepEq(L.chatV2FixWReadPrefs(a, account, deck), Kb.chatV2ReadPrefs(b, account, deck), `flag off ${JSON.stringify(env)}: read ${account}/${deck} is the base's`)
      deepEq(a.reads, b.reads, '... through the same keys')
    }
    deepEq(L.chatV2FixWReadPrefs(null, 'a1', 'd1'), Kb.chatV2ReadPrefs(null, 'a1', 'd1'), 'flag off: no storage, the base default (Web search on)')
    for (const [seed, account, deck] of cases.slice(0, 5)) {
      const a = spyStorage(seed), b = spyStorage(seed), p = { speed: 'fast', web: false, deep: false, knowledge: true }
      L.chatV2FixWWritePrefs(a, account, deck, p); Kb.chatV2WritePrefs(b, account, deck, p)
      deepEq([...a.map.entries()], [...b.map.entries()], `flag off: write ${account}/${deck} leaves the storage as the base leaves it`); deepEq(a.writes, b.writes, '... through the same keys')
    }
  }
  // flag ON
  const L = W, off = lib(ON)
  deepEq(L.chatV2FixWReadPrefs(spyStorage(), 'a1', 'd1'), { prefs: { speed: 'auto', web: false, deep: false, knowledge: false }, from: 'default' }, 'flag on, nothing stored: Web search off')
  deepEq(L.chatV2FixWReadPrefs(spyStorage(), null, 'd1'), { prefs: { speed: 'auto', web: false, deep: false, knowledge: false }, from: 'default' }, 'signed out: the same defaults, nothing read')
  deepEq(L.chatV2FixWReadPrefs(null, 'a1', 'd1'), { prefs: { speed: 'auto', web: false, deep: false, knowledge: false }, from: 'default' }, 'no storage: the same defaults')
  eq(off.chatV2FixWReadPrefs(spyStorage(), 'a1', 'd1').prefs.web, true, 'the same call with the flag off: Web search on (slice K\'s default)')
  const dflt = L.chatV2FixWReadPrefs(spyStorage(), 'a1', 'd1').prefs; dflt.web = true
  eq(L.chatV2FixWReadPrefs(spyStorage(), 'a1', 'd1').prefs.web, false, 'the default handed out is a copy (a caller changing it changes nothing)')
  const old = spyStorage({ [V1('a1')]: V1_WEB_ON })
  deepEq(L.chatV2FixWReadPrefs(old, 'a1', 'd1'), { prefs: { speed: 'auto', web: false, deep: false, knowledge: false }, from: 'default' }, 'a v1 record that holds web:true (this deck and the last choice) is ignored')
  deepEq(L.chatV2FixWReadPrefs(old, 'a1', 'd9'), { prefs: { speed: 'auto', web: false, deep: false, knowledge: false }, from: 'default' }, '... for another deck too')
  deepEq(old.reads, [V2('a1'), V2('a1')], '... only the v2 entry is read, never the v1 one')
  eq(off.chatV2FixWReadPrefs(spyStorage({ [V1('a1')]: V1_WEB_ON }), 'a1', 'd1').prefs.web, true, 'with the flag off the same v1 record is honoured as before')
  // writes land in v2 only; the v1 record is left untouched; reads come back from v2
  const st = spyStorage({ [V1('a1')]: V1_WEB_ON })
  L.chatV2FixWWritePrefs(st, 'a1', 'd1', { speed: 'fast', web: false, deep: false, knowledge: false })
  deepEq(st.writes, [V2('a1')], 'a write goes to the v2 entry')
  eq(st.map.get(V1('a1')), V1_WEB_ON, '... and the v1 record is left exactly as it was')
  deepEq(L.chatV2FixWReadPrefs(st, 'a1', 'd1'), { prefs: { speed: 'fast', web: false, deep: false, knowledge: false }, from: 'deck' }, 'the deck gets its own record back')
  deepEq(L.chatV2FixWReadPrefs(st, 'a1', 'd2'), { prefs: { speed: 'fast', web: false, deep: false, knowledge: false }, from: 'last' }, 'a new deck gets the last choice')
  eq(L.chatV2FixWReadPrefs(st, 'a2', 'd1').from, 'default', 'another account on the same browser: its own (none)')
  L.chatV2FixWWritePrefs(st, 'a1', 'd1', { speed: 'fast', web: true, deep: false, knowledge: false })
  deepEq(L.chatV2FixWReadPrefs(st, 'a1', 'd1').prefs, { speed: 'fast', web: true, deep: false, knowledge: false }, 'a person who turned Web search on: it is remembered for the deck')
  deepEq(L.chatV2FixWReadPrefs(st, 'a1', 'd7').prefs, { speed: 'fast', web: true, deep: false, knowledge: false }, '... and for the next deck (the last choice)')
  L.chatV2FixWWritePrefs(st, 'a1', 'd1', { speed: 'auto', web: false, deep: true, knowledge: false })
  deepEq(L.chatV2FixWReadPrefs(st, 'a1', 'd1').prefs, { speed: 'auto', web: true, deep: true, knowledge: false }, 'deep research includes web search (slice K\'s rule is kept)')
  for (let i = 0; i < K(ON).CHAT_V2_MAX_DECKS + 5; i++) L.chatV2FixWWritePrefs(st, 'a1', `x${i}`, { speed: 'fast', web: true, deep: false, knowledge: false })
  eq(Object.keys(JSON.parse(st.map.get(V2('a1'))).decks).length, K(ON).CHAT_V2_MAX_DECKS, "the deck records are capped as slice K caps them")
  const broken = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') } }
  deepEq(L.chatV2FixWReadPrefs(broken, 'a1', 'd1'), { prefs: { speed: 'auto', web: false, deep: false, knowledge: false }, from: 'default' }, 'an unreadable storage: the defaults')
  L.chatV2FixWWritePrefs(broken, 'a1', 'd1', L.CHAT_V2_FIX_W_DEFAULT_PREFS) // a storage that throws is ignored (no throw here)
  L.chatV2FixWWritePrefs(null, 'a1', 'd1', L.CHAT_V2_FIX_W_DEFAULT_PREFS); L.chatV2FixWWritePrefs(st, null, 'd1', L.CHAT_V2_FIX_W_DEFAULT_PREFS)
  eq(st.writes.length, 3 + K(ON).CHAT_V2_MAX_DECKS + 5 - 0, 'no storage or no account: nothing written')
  // the wire the page builds from the three switches
  deepEq(wire({ web: false, deep: false, knowledge: false }), { web_search: false, deep_research: false, use_knowledge_graph: false }, 'the wire model: Web off, nothing sent as research')
  deepEq(wire({ web: false, deep: true, knowledge: false }).web_search, true, 'the wire model: Deep research always carries web search')
  match(read(HOOK), /const webSearch = \(options\?\.webSearch \?\? false\) \|\| deepResearch/, "the wire model is the hook's own line")
}

// ================================================================ 3.-4. the box
function boxSuite(o = {}) {
  const Box = env => ssrLoad(BOX, env, o).StudioChatV2Box
  const html = (env, extra) => renderToStaticMarkup(React.createElement(Box(env), boxProps(extra)))
  // the footnote, drawn (Advanced open)
  const noteOf = markup => { const m = markup.match(/<p data-studio-chat-v2-footnote="true">([^<]*)<\/p>/); return m ? m[1].replace(/&#x27;/g, "'") : null }
  eq(noteOf(html(LEVELS, { sourcesOpen: true })), FOOTNOTE_OLD, 'flag off: slice K\'s footnote, as before')
  eq(noteOf(html(WEBOFF, { sourcesOpen: true })), FOOTNOTE_NEW, 'flag on: the new footnote, in the same place and element')
  eq(noteOf(html({ ...LEVELS, NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'false' }, { sourcesOpen: true })), FOOTNOTE_OLD, 'flag "false": slice K\'s footnote')
  eq(noteOf(html({ ...WEBOFF, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, { sourcesOpen: true })), FOOTNOTE_OLD, 'flag on without chat v2: nothing changes')
  eq(noteOf(html({ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF: 'true', NEXT_PUBLIC_STUDIO_THINKING_LEVELS: 'true', NEXT_PUBLIC_AGENT_MODE: 'true' }, { sourcesOpen: true })), FOOTNOTE_OLD, 'flag on in the shell without chat v2: nothing changes')
  // the closed box and the open menu are the base's markup with the flag off and, apart from the footnote words, with it on
  eq(html(LEVELS), html(WEBOFF), 'the closed box is the same markup with the flag on (nothing visible changes until Advanced is opened)')
  eq(html(LEVELS, { sourcesOpen: true }).replace(FOOTNOTE_OLD, '@@'), html(WEBOFF, { sourcesOpen: true }).replace(FOOTNOTE_NEW.replace(/'/g, '&#x27;'), '@@'), 'the open Advanced menu differs by the footnote words only')
  eq(html(LEVELS, { sourcesOpen: true, sources: { ...boxProps().sources, web: false, deep: false } }).includes('aria-checked="false" aria-label="Web search"'), true, 'a switch shows what the page says (Web search off drawn off)')

  // run: the page model (its handlers behave as the page's: deep on turns web on, web off turns deep off)
  const run = (env, o2 = o) => mountLoad(BOX, env, o2).StudioChatV2Box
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
  const NONE = { speed: 'auto', web: false, deep: false, knowledge: false }
  // (a) flag OFF: the L2 default is untouched: a fresh account gets Web search on, through the page's own handler, remembered under prefs.v1
  {
    const storage = memoryStorage(), p = pageState()
    mount(run(LEVELS), p.props, storage)
    deepEq(p.calls, [['web', true]], 'flag off, a new chat: the box turns Web search on (PK-2012-L2), as before')
    deepEq(wire(p), { web_search: true, deep_research: false, use_knowledge_graph: false }, 'flag off: the message goes out with web_search true')
    deepEq(storedFor(storage, 'acct-1').decks['deck-1'], { speed: 'auto', web: true, deep: false, knowledge: false }, 'flag off: the deck choice is kept under prefs.v1')
    eq(storage.map.has(V2('acct-1')), false, '... and nothing is written under prefs.v2')
  }
  // (b) flag ON: a new chat leaves Web search off and writes prefs.v2 only
  {
    const storage = memoryStorage(), p = pageState()
    const m = mount(run(WEBOFF), p.props, storage)
    deepEq(p.calls, [], 'flag on, a new chat: the box turns nothing on')
    deepEq(wire(p), { web_search: false, deep_research: false, use_knowledge_graph: false }, 'flag on: the message goes out with web_search false, as the old chat sent it')
    deepEq(storedV2(storage, 'acct-1').decks['deck-1'], NONE, 'flag on: the deck choice is kept under prefs.v2')
    deepEq(storedV2(storage, 'acct-1').last, NONE, '... and as the last choice')
    eq(storage.map.has(V1('acct-1')), false, '... and nothing is written under prefs.v1')
    // the Advanced menu: Web search drawn off, the dot says one is off
    m.click(m.attr('data-studio-chat-v2-button', 'speed'))
    m.click(m.attr('data-studio-chat-v2-row', 'advanced'))
    eq(m.attr('data-studio-chat-v2-source-switch', 'web').props['aria-checked'], false, 'the Web search switch is off in Advanced')
    eq(textOf(m.attr('data-studio-chat-v2-footnote', 'true')), FOOTNOTE_NEW, 'and the footnote says why')
    // (d) a person turns Web search on: they get it, and it is remembered
    m.click(m.attr('data-studio-chat-v2-source-switch', 'web'))
    deepEq(p.calls.at(-1), ['web', true], 'a person turns Web search on: the page\'s own handler is called')
    deepEq(wire(p), { web_search: true, deep_research: false, use_knowledge_graph: false }, '... and the message goes out with web_search true')
    deepEq(storedV2(storage, 'acct-1').decks['deck-1'], { ...NONE, web: true }, '... it is remembered for the deck under prefs.v2')
    deepEq(storedV2(storage, 'acct-1').last, { ...NONE, web: true }, '... and as the last choice')
    eq(storage.map.has(V1('acct-1')), false, '... still nothing under prefs.v1')
    // the same deck after a reload (a new page: Web search starts off again): the box brings it back to what the person chose
    const p2 = pageState()
    mount(run(WEBOFF), p2.props, storage)
    deepEq([p2.web, p2.calls], [true, [['web', true]]], 'after a reload the deck gets the Web search choice back')
    // a new chat starts from the last choice, which the person made: Web search on
    const p3 = pageState({ deck: 'deck-2' })
    mount(run(WEBOFF), p3.props, storage)
    deepEq([p3.web, p3.calls], [true, [['web', true]]], 'a new chat starts from the last choice (the person\'s own: Web search on)')
    // and turning it back off is remembered too
    const p4 = pageState({ deck: 'deck-3' }), m4 = mount(run(WEBOFF), p4.props, storage)
    m4.click(m4.attr('data-studio-chat-v2-button', 'speed')); m4.click(m4.attr('data-studio-chat-v2-row', 'advanced')); m4.click(m4.attr('data-studio-chat-v2-source-switch', 'web'))
    deepEq([p4.web, storedV2(storage, 'acct-1').last.web], [false, false], 'turned off again: off, and remembered as the last choice')
  }
  // (c) flag ON with a browser that already opened a chat under the L2 default (prefs.v1 holds web:true): ignored, never migrated, never rewritten
  {
    const storage = memoryStorage({ [V1('acct-1')]: V1_WEB_ON }), p = pageState()
    mount(run(WEBOFF), p.props, storage)
    deepEq(p.calls, [], 'flag on, a browser with web:true under prefs.v1: the box turns nothing on')
    deepEq(wire(p), { web_search: false, deep_research: false, use_knowledge_graph: false }, '... and the message goes out with web_search false')
    eq(p.level, 'auto', 'the old record\'s speed is not carried over (the speed is left to Deckster again)')
    eq(storage.map.get(V1('acct-1')), V1_WEB_ON, 'the old record is left exactly as it was (never migrated, never rewritten)')
    deepEq(storedV2(storage, 'acct-1').decks['deck-1'], NONE, 'the new record starts from the new defaults')
    // the same browser with the flag off again: the old record is honoured as before (switching the flag off restores today's behaviour)
    const back = pageState()
    mount(run(LEVELS), back.props, storage)
    deepEq([back.web, back.level], [true, 'fast'], 'the flag switched back off: the old record is read again, exactly as before')
  }
  // other states
  {
    const out = pageState({ account: null, ready: false }), s1 = memoryStorage()
    mount(run(WEBOFF), out.props, s1)
    deepEq([out.calls, s1.map.size], [[], 0], 'flag on, signed out or still loading: nothing applied, nothing stored')
    const locked = pageState({ locked: true }), s2 = memoryStorage()
    mount(run(WEBOFF), locked.props, s2)
    deepEq([locked.calls.filter(c => c[0] !== 'level'), s2.map.size], [[], 0], 'flag on, a deck whose outline exists: its research settings are not touched, nor recorded')
    // a page whose own default already turned Web search on (the page's research-default flags): the box brings it to the default it holds, as it did with Web on
    const pageOn = pageState({ web: true }), s3 = memoryStorage()
    mount(run(WEBOFF), pageOn.props, s3)
    deepEq([pageOn.web, pageOn.calls], [false, [['web', false]]], 'flag on, a page that already has Web search on and nothing remembered: the box brings it to the default (off), one step')
    const deepOn = pageState(), s4 = memoryStorage()
    const m = mount(run(WEBOFF), deepOn.props, s4)
    m.click(m.attr('data-studio-chat-v2-button', 'speed')); m.click(m.attr('data-studio-chat-v2-row', 'advanced')); m.click(m.attr('data-studio-chat-v2-source-switch', 'deep'))
    deepEq([deepOn.web, deepOn.deep, storedV2(s4, 'acct-1').decks['deck-1'].web, storedV2(s4, 'acct-1').decks['deck-1'].deep], [true, true, true, true], 'Deep research on turns Web search on, and both are remembered under prefs.v2')
    const knowledge = pageState(), s5 = memoryStorage()
    const mk = mount(run(WEBOFF), knowledge.props, s5)
    mk.click(mk.attr('data-studio-chat-v2-button', 'speed')); mk.click(mk.attr('data-studio-chat-v2-row', 'advanced')); mk.click(mk.attr('data-studio-chat-v2-source-switch', 'knowledge'))
    deepEq([knowledge.knowledge, knowledge.web, storedV2(s5, 'acct-1').decks['deck-1'].knowledge], [true, false, true], 'Your knowledge is its own switch: on, Web search stays off, remembered')
    // a speed chosen is remembered under prefs.v2 too
    const speed = pageState(), s6 = memoryStorage()
    const ms = mount(run(WEBOFF), speed.props, s6)
    ms.click(ms.attr('data-studio-chat-v2-button', 'speed')); ms.click(ms.attr('data-studio-chat-v2-row', 'light'))
    deepEq([speed.level, storedV2(s6, 'acct-1').last.speed, s6.map.has(V1('acct-1'))], ['fast', 'fast', false], 'a speed chosen is remembered under prefs.v2')
  }
}

// ================================================================ 5. the source
function sourceSuite(o = {}) {
  const box = BOX in o ? o[BOX] : read(BOX)
  const lines = box.split('\n').filter(line => CHAT_V2_FIX_W_MARKER_RE.test(line))
  eq(lines.length, 3, 'three marked lines in the box')
  match(lines[0], /^import \{ chatV2FixWReadPrefs, chatV2FixWWords, chatV2FixWWritePrefs \} from "@\/lib\/studio-chat-v2-fix-w" \/\/ CHAT-V2-FIX-W/, 'the import')
  match(lines[1], /^ {2}const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs \/\/ CHAT-V2-FIX-W/, 'the memory hook reads and writes through slice W\'s (shadowing the imports in the hook only)')
  match(lines[2], /^ {2}Object\.assign\(CHAT_V2_WORDS, chatV2FixWWords\(\)\) \/\/ CHAT-V2-FIX-W/, 'the footnote words are taken over on slice K\'s local copy of the words')
  const at = (needle) => box.split('\n').findIndex(line => line.includes(needle))
  ok(at('const chatV2ReadPrefs = chatV2FixWReadPrefs') === at('function useChatV2Memory(') + 1, 'the shadow is the hook\'s first line (before any read or write)')
  ok(at('Object.assign(CHAT_V2_WORDS, chatV2FixWWords())') === at('const CHAT_V2_WORDS = { ...CHAT_V2_MAYA_WORDS') + 1, 'the words are taken over right after the local copy is made, before it is drawn')
  nomatch(box, /\bchatV2FixW\w*\(\)?[^\n]*\bfetch\(/, 'nothing sent')
  const page = read('app/builder/page.tsx')
  nomatch(page, /CHAT_V2_WEB_OFF|chatV2FixW|studioChatV2WebOff/, 'the Builder page does not know this change')
  nomatch(read(HOOK), /CHAT_V2_WEB_OFF|chatV2FixW|studioChatV2WebOff/, 'the socket hook (the wire) does not know this change')
  nomatch(read(KLIB), /CHAT_V2_WEB_OFF|chatV2FixW|studioChatV2WebOff/, "slice K's lib is not touched")
}

// ================================================================ run
identitySuite()
libSuite()
boxSuite()
sourceSuite()

// ================================================================ 6. mutants
let killed = 0
const killedBy = (suite, overrides) => { counting = false; try { suite(overrides); return false } catch { return true } finally { counting = true } }
const mutants = [
  [LIB, "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF === 'true'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF !== 'false'", 'the flag read loosely (on by default)', libSuite],
  [LIB, "STUDIO_CHAT_V2_WEB_OFF && studioChatV2On()", "STUDIO_CHAT_V2_WEB_OFF", 'the flag counts without chat v2', libSuite],
  [LIB, "{ speed: 'auto', web: false, deep: false, knowledge: false }", "{ speed: 'auto', web: true, deep: false, knowledge: false }", 'the default is still Web search on with the flag on', libSuite],
  [LIB, "`deckster.studio-chat-v2.prefs.v2.${account}`", "`deckster.studio-chat-v2.prefs.v1.${account}`", 'the storage key is not bumped', libSuite],
  [LIB, "const read = chatV2ReadPrefs(underV2Key(storage, account), account, deck)", "const read = chatV2ReadPrefs(storage, account, deck)", 'the old v1 value is honoured', libSuite],
  [LIB, "chatV2WritePrefs(underV2Key(storage, account), account, deck, prefs)\n}", "chatV2WritePrefs(storage, account, deck, prefs)\n}", 'a write goes to the old key', libSuite],
  [LIB, "if (!studioChatV2WebOff()) return chatV2ReadPrefs(storage, account, deck)\n", "", 'the flag off still takes the new read path', libSuite],
  [LIB, "if (!studioChatV2WebOff()) return chatV2WritePrefs(storage, account, deck, prefs)\n", "", 'the flag off still writes to the new key', libSuite],
  [LIB, "return read.from === 'default' ? { prefs: { ...CHAT_V2_FIX_W_DEFAULT_PREFS }, from: 'default' } : read", "return read", "slice K's default (Web search on) leaks through with the flag on", libSuite],
  [LIB, "return studioChatV2WebOff() ? { footnote: CHAT_V2_FIX_W_FOOTNOTE } : {}", "return { footnote: CHAT_V2_FIX_W_FOOTNOTE }", 'the footnote taken over with the flag off', libSuite],
  [LIB, "return studioChatV2WebOff() ? { footnote: CHAT_V2_FIX_W_FOOTNOTE } : {}", "return {}", 'the footnote never taken over', libSuite],
  [LIB, "Web search is off by default so your brief's own figures are used. Turn it on to add research.", "Web search is off by default.", 'the footnote words changed', libSuite],
  [LIB, "{ prefs: { ...CHAT_V2_FIX_W_DEFAULT_PREFS }, from: 'default' } : read", "{ prefs: CHAT_V2_FIX_W_DEFAULT_PREFS as ChatV2Prefs, from: 'default' } : read", 'the default handed out is the shared object', libSuite],
  [LIB, "key === v1 ? v2 : key", "key", 'the key is not mapped at all', libSuite],
  [LIB, "const v1 = chatV2PrefsKey(account), v2 = chatV2FixWPrefsKey(account)", "const v1 = chatV2PrefsKey(account), v2 = chatV2PrefsKey(account)", 'v2 is v1', libSuite],
  [BOX, 'import { chatV2FixWReadPrefs, chatV2FixWWords, chatV2FixWWritePrefs } from "@/lib/studio-chat-v2-fix-w"', 'import { chatV2FixWReadPrefs, chatV2FixWWords, chatV2FixWWritePrefs } from "@/lib/studio-chat-v2-fix-wx"', 'the import points elsewhere', boxSuite],
  [BOX, "  const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs // CHAT-V2-FIX-W", "  const chatV2ReadPrefs = chatV2FixWReadPrefs // CHAT-V2-FIX-W", 'the memory writes through slice K\'s own function', boxSuite],
  [BOX, "  const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs // CHAT-V2-FIX-W", "  const chatV2WritePrefs = chatV2FixWWritePrefs // CHAT-V2-FIX-W", 'the memory reads through slice K\'s own function', boxSuite],
  [BOX, "  const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs // CHAT-V2-FIX-W", "  // CHAT-V2-FIX-W", 'the shadow removed: the box is slice K\'s own', boxSuite],
  [BOX, "  Object.assign(CHAT_V2_WORDS, chatV2FixWWords()) // CHAT-V2-FIX-W", "  // CHAT-V2-FIX-W", 'the footnote words not taken over', boxSuite],
  [BOX, "  Object.assign(CHAT_V2_WORDS, chatV2FixWWords()) // CHAT-V2-FIX-W", "  Object.assign(CHAT_V2_WORDS, { footnote: 'x' }) // CHAT-V2-FIX-W", 'other footnote words', boxSuite],
  [BOX, "  const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs // CHAT-V2-FIX-W", "  const chatV2ReadPrefs = chatV2FixWReadPrefs, chatV2WritePrefs = chatV2FixWWritePrefs", 'the shadow line unmarked', sourceSuite],
  [BOX, '  const [version, setVersion] = useState(0)\n', '  const [version, setVersion] = useState(1)\n', 'a base line of the box edited', identitySuite],
  [BOX, '// CHAT-V2-FIX-W (PK-2012-P slice W; NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF, default off)', '// (PK-2012-P slice W; NEXT_PUBLIC_STUDIO_CHAT_V2_WEB_OFF, default off)', 'the import line unmarked', identitySuite],
  [BOX, '  Object.assign(CHAT_V2_WORDS, chatV2FixWWords())', '  Object.assign(CHAT_V2_WORDS, chatV2FixWWords()); void 0', 'a marked line edited beyond the marker (not the box any more)', sourceSuite],
  [REGISTRY, "  (await import('./studio-chat-v2-fix-w-strip.mjs')).stripChatV2FixW, // LATER-CHANGE: DECK-1, PK-2012-P slice W", "  // (await import('./studio-chat-v2-fix-w-strip.mjs')).stripChatV2FixW, // LATER-CHANGE: DECK-1, PK-2012-P slice W", 'the strip not registered', identitySuite],
  [REGISTRY, "  ...(await import('./studio-chat-v2-fix-w-strip.mjs')).CHAT_V2_FIX_W_SCOPE_FILES,", "  // ...(await import('./studio-chat-v2-fix-w-strip.mjs')).CHAT_V2_FIX_W_SCOPE_FILES,", 'the scope not registered', identitySuite],
  [PACKAGE, '    "test:studio-chat-v2-fix-w": "node scripts/test-studio-chat-v2-fix-w.mjs",\n', '', 'no package script', identitySuite],
  [K2_STRIP, "  text = stripChatV2FixW(rel, text) // CHAT-V2-FIX-W", "  // CHAT-V2-FIX-W", "slice K2's strip no longer takes this change's lines out", identitySuite],
  [K2_STRIP, "import { stripChatV2FixW } from './studio-chat-v2-fix-w-strip.mjs' // CHAT-V2-FIX-W", "import { stripChatV2FixW } from './studio-chat-v2-fix-w-strip.mjs'", "slice K2's strip import unmarked", identitySuite],
  [K2_TEST, "stripChatV2FixW(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))", "fs.readFileSync(path.join(repoRoot, rel), 'utf8')", "slice K2's proof reads the files as they are", identitySuite],
]
for (const [file, from, to, name, suite] of mutants) {
  if (suite === identitySuite && !haveBase) { console.log(`(no base commit in this clone: the mutant "${name}" is skipped)`); continue }
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
// the strip itself
{
  const strip0 = read('scripts/studio-chat-v2-fix-w-strip.mjs')
  const dyn = async source => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`) // this strip is import-free: a changed text is run as it is
  const sample = (rel, text) => [rel, text]
  const probes = [
    [sample(REGISTRY, "a\n  (await import('./studio-chat-v2-fix-w-strip.mjs')).stripChatV2FixW, // LATER-CHANGE: DECK-1, PK-2012-P slice W words\nb\n"), 'a\nb\n'],
    [sample(PACKAGE, 'a\n    "test:studio-chat-v2-fix-w": "node scripts/test-studio-chat-v2-fix-w.mjs",\nb\n'), 'a\nb\n'],
    [sample(BOX, 'a\nb // CHAT-V2-FIX-W\nc // CHAT-V2-FIX-K\nd\n'), 'a\nc // CHAT-V2-FIX-K\nd\n'],
    [sample(K2_STRIP, 'a\nb // CHAT-V2-FIX-W\nc // CHAT-V2-FIX-K2\nconst re = /CHAT-V2-FIX-W/\n'), 'a\nc // CHAT-V2-FIX-K2\nconst re = /CHAT-V2-FIX-W/\n'], // in a strip or a proof only a COMMENT line is this change's: the marker also appears in their code
    [sample('lib/other.ts', 'a // CHAT-V2-FIX-W\n'), 'a // CHAT-V2-FIX-W\n'],
  ]
  const strips = async source => { const m = await dyn(source); return probes.every(([[rel, text], want]) => m.stripChatV2FixW(rel, text) === want) }
  eq(await strips(strip0), true, 'the strip: the registry line, the package line, the box and the strip lines come out; another file is left alone; other slices\' lines stay')
  for (const [from, to, name] of [
    ["slice W\\b.*\\n/gm, '')", "slice X\\b.*\\n/gm, '')", 'the strip leaves the registry lines'],
    ['"test:studio-chat-v2-fix-w"', '"test:studio-chat-v2-fix-x"', 'the strip leaves the package line'],
    ["/(?<![\\w-])CHAT-V2-FIX-W(?![\\w-])/", "/CHAT-V2-FIX-/", 'the marker is not a whole token and takes other slices\' lines'],
    ["const marked = CHAT_V2_FIX_W_PIN_FILES.includes(rel) ? CHAT_V2_FIX_W_PIN_LINE_RE : CHAT_V2_FIX_W_MARKER_RE", "const marked = CHAT_V2_FIX_W_MARKER_RE", 'the strips are read by the same rule as the box'],
    ["if (!CHAT_V2_FIX_W_FILES.includes(rel) && !CHAT_V2_FIX_W_PIN_FILES.includes(rel)) return text\n", "", 'any file is stripped'],
  ]) { ok(strip0.includes(from), `strip mutant "${name}": the text exists`); ok(!(await strips(strip0.replace(from, () => to))), `strip mutant "${name}" is caught`); killed++ }
}

console.log(`studio chat v2 fix W: ok (${checks} checks, ${killed} mutants caught)`)
