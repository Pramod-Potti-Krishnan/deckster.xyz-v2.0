// PK-2012-P slice K (DECK-1, 21 Dec 2026): F10 of "Studio Chat · Fix Plan", the frontend half. One companion for the Studio chat: chosen in Settings (default Maya, PK Q1), locked per conversation,
// the same in the header, the thread, the welcome, the notes, the message box and the call; its id and name go to Director on the socket handshake. Behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2
// (exact "true", default off, Studio shell only).
//
// Run: node scripts/test-studio-chat-v2-fix-k.mjs   (plain node: transpile + vm + react-dom/server, no network, no browser, no env)
//   STUDIO_CHAT_V2_FIX_K_BASE=<commit> overrides the base commit the switch-off identity is checked against (default c179b0d5, the uat head this was rebased on: slices M, R and V merged).
//
// Proven on the REAL lib, hook, header, thread, welcome, notes line, box, socket hook lines, call hook lines, server route logic, Settings default and CSS:
//   1. the markers: every line this change adds to an existing file carries CHAT-V2-FIX-K (a whole token, no other slice's), the rewritten lines are listed with their old text, and taking the marked lines
//      out gives the base byte for byte; the registry and package.json lines; the files it must not touch (the Builder page, slice D's held files, the call stage and menu) are the base's;
//   2. the lib: the switch, names, ids, photos, the account read, the order (Director's echo, this device's lock, Settings, Maya), the lock (kept, never replaced by Settings, newest 200), the wire, the words;
//   3. the store: a conversation is locked the first time its companion is settled, a Settings change reaches only new conversations, the echo wins, the handshake carries both params or neither;
//   4. the hook: nothing is read, written or asked for with the switch off; on, the account is asked for once when the code loads, and the page root carries the companion for the stylesheet;
//   5. the parts drawn: with the default (Maya) the markup is the base's except the header photo's one tooltip; with Felix (or the owner's own) every part names and shows that companion;
//   6. the socket and the call (source lines, guarded); 7. Settings' default (client and server): Maya with the switch on, Felix with it off, an explicit Felix kept; 8. the CSS;
//   9. the call: only the background can change, and the menu says "Call background"; 10. the new route GET /api/avatar/companion-choice (whether the account CHOSE: the companions GET answers Felix
//      also for an account that never chose), run with the REAL cookie the companions route writes; 11. mutants.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import {
  CHAT_V2_FIX_K_FILES, CHAT_V2_FIX_K_MARKER_RE, CHAT_V2_FIX_K_PIN_LINE_RE, CHAT_V2_FIX_K_NEW_FILES, CHAT_V2_FIX_K_PIN_FILES, CHAT_V2_FIX_K_REWRITES, CHAT_V2_FIX_K_SCOPE_FILES, stripChatV2FixK,
} from './studio-chat-v2-fix-k-strip.mjs'
import { CHAT_V2_MARKER_RE, stripChatV2 } from './studio-chat-v2-strip.mjs'
import { CHAT_V2_MID_A_MARKER_RE } from './studio-chat-v2-mid-a-strip.mjs'
import { CHAT_V2_MID_B_MARKER_RE } from './studio-chat-v2-mid-b-strip.mjs'
import { CHAT_V2_MID_C_MARKER_RE, stripChatV2MidC } from './studio-chat-v2-mid-c-strip.mjs'
import { CHAT_V2_MID_D_MARKER_RE } from './studio-chat-v2-mid-d-strip.mjs'
import { stripChatV2FixK2 } from './studio-chat-v2-fix-k2-strip.mjs' // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out of every file this proof reads
import { stripChatV2FixS } from './studio-chat-v2-fix-s-strip.mjs' // CHAT-V2-FIX-S (PK-2012-P slice S): slice S's lines come out of the files this proof reads (its registry and package.json lines, its thread lines, its lines in the older proofs it teaches)
import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripSimpleSlide } from './studio-simple-slide-strip.mjs' // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_K_BASE || 'c179b0d5'
const read = rel => stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))))))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-S (PK-2012-P slice S): and without slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}
const haveBase = baseSource('lib/studio-chat-v2.ts') !== null

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const LIB = 'lib/studio-companion.ts'
const HOOK = 'hooks/use-studio-companion.ts'
const CSS = 'components/builder/chat-v2/studio-chat-v2-companion.css'
const HEADER = 'components/builder/chat-v2/studio-chat-v2-header.tsx'
const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const WELCOME = 'components/builder/chat-v2/studio-chat-v2-welcome.tsx'
const NOTES = 'components/builder/chat-v2/studio-chat-v2-mid-c.tsx'
const BOX = 'components/builder/chat-v2/studio-chat-v2-box.tsx'
const WS = 'hooks/use-deckster-websocket-v2.ts'
const CALL = 'hooks/use-studio-voice-call.ts'
const SERVER = 'lib/server/avatar-pack-access.ts'
const PROFILE = 'lib/studio-profile-companions.ts'
const ROUTE = 'app/api/avatar/companion-choice/route.ts', COMPANIONS_ROUTE_FILE = 'app/api/avatar/companions/route.ts'
const VLIB = 'lib/studio-chat-v2-fix-v.ts', VCOMP = 'components/builder/chat-v2/studio-chat-v2-fix-v.tsx'
const KSTRIP = 'scripts/studio-chat-v2-strip.mjs'
const BTEST = 'scripts/test-studio-chat-v2-mid-b.mjs'
const CTEST = 'scripts/test-studio-chat-v2-mid-c.mjs'
const WP7B = 'scripts/test-studio-knowledge-wp7b.mjs'
const D16 = 'scripts/test-studio-researcher-owner-proof.mjs'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'
const PAGE = 'app/builder/page.tsx'
const UNTOUCHED = [PAGE, 'lib/studio-voice-call-ui.ts', 'components/builder/chat/studio-welcome.tsx', 'components/builder/message-list.tsx', 'lib/studio-chat-v2.ts', 'lib/studio-chat-v2-thread.ts',
  'lib/studio-chat-v2-mid-d.ts', 'components/builder/voice-call/voice-call-stage.tsx', 'lib/studio-my-companions.ts', 'lib/avatar-primary-companion.ts',
  'app/api/avatar/companions/route.ts', SERVER, 'components/settings/profile-companions-section.tsx', 'scripts/test-studio-chat-v2.mjs', 'scripts/test-studio-chat-v2-mid-a.mjs', 'scripts/test-studio-chat-v2-mid-d.mjs',
  KSTRIP, BTEST, CTEST, WP7B, D16, 'scripts/studio-chat-v2-mid-a-strip.mjs', 'scripts/studio-chat-v2-mid-c-strip.mjs', VCOMP, 'components/builder/chat-v2/studio-chat-v2-fix-v.css', 'scripts/studio-chat-v2-fix-v-strip.mjs']

const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const OFF_ENVS = [{}, SHELL, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'TRUE' }, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: '1' },
  { NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }, { NEXT_PUBLIC_STUDIO_V4_SHELL: 'True', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }]
const OWN = 'u-0123456789abcdefghijklmnop'
const OWN2 = 'u-zyxwvutsrqponmlkjihgfedcba'
const noop = () => {}

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports, stubs for Radix, lucide, react-dom and the stage button)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', ''].map(ext => rel + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size, 'data-stroke': props.strokeWidth, 'aria-hidden': props['aria-hidden'] }) }, { displayName: name })
} })
const passthrough = { __esModule: true }
for (const name of ['Root', 'Trigger', 'Content', 'Portal', 'Anchor']) passthrough[name] = function Part({ children }) { return name === 'Content' || name === 'Portal' ? null : (React.isValidElement(children) ? children : jsxRuntime.jsx(React.Fragment, { children })) }
const STUBS = {
  'lucide-react': lucideStub,
  '@radix-ui/react-popover': passthrough,
  '@/components/ui/dropdown-menu': { __esModule: true, DropdownMenu: ({ children }) => jsxRuntime.jsx(React.Fragment, { children }), DropdownMenuTrigger: ({ children }) => children, DropdownMenuContent: () => null, DropdownMenuItem: () => null, DropdownMenuSeparator: () => null },
  'react-dom': { createPortal: () => null },
  'components/builder/chat/studio-stage-show-canvas': { STUDIO_STAGE_OPEN_GATE_ENABLED: false, StudioStageShowCanvas: () => null },
  '@/components/builder/template-picker': { ComposerTemplatePopupBody: () => null, TemplatePickerContent: () => null },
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
      if (target === null) return nodeRequire(id)
      if (target in STUBS) return STUBS[target]
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(module, module.exports, require, { env })
    return module.exports
  }
}
const ssrLoad = makeLoader(React)

// ---------------------------------------------------------------- a small renderer with real hook semantics (state, refs, memo, effects): it expands the components into host elements, which
// react-dom/server then writes out; effects run after each pass and a changed state draws again (so a part that subscribed to the store shows what the store says)
const HC = { inst: null, effects: null, dirty: false, ids: 0 }
const slot = init => { const inst = HC.inst; const s = (inst.slots[inst.cursor] ??= init()); inst.cursor++; return s }
const fakeReact = {
  ...React,
  useState(initial) {
    const s = slot(() => ({ value: typeof initial === 'function' ? initial() : initial }))
    return [s.value, value => { const next = typeof value === 'function' ? value(s.value) : value; if (!Object.is(next, s.value)) { s.value = next; HC.dirty = true } }]
  },
  useReducer(reducer, initial) { const s = slot(() => ({ value: initial })); return [s.value, action => { const next = reducer(s.value, action); if (!Object.is(next, s.value)) { s.value = next; HC.dirty = true } }] },
  useRef(initial) { return slot(() => ({ current: initial })) },
  useMemo(fn, deps) { const s = slot(() => ({ deps: null, value: undefined })); if (!s.deps || !deps || deps.some((v, i) => !Object.is(v, s.deps[i]))) { s.value = fn(); s.deps = deps } return s.value },
  useCallback(fn, deps) { return fakeReact.useMemo(() => fn, deps) },
  useEffect(fn, deps) {
    const s = slot(() => ({ deps: null, cleanup: undefined, inst: HC.inst }))
    if (!s.deps || !deps || deps.some((v, i) => !Object.is(v, s.deps[i]))) { s.deps = deps; HC.effects?.push(() => { if (typeof s.cleanup === 'function') s.cleanup(); s.cleanup = fn() }) }
  },
  useLayoutEffect(fn, deps) { return fakeReact.useEffect(fn, deps) },
  useInsertionEffect() {},
  useImperativeHandle() {},
  useId() { const s = slot(() => ({ id: `:k${HC.ids++}:` })); return s.id },
  useSyncExternalStore(subscribe, get) { slot(() => ({})); return get() },
  useContext(context) { return context._currentValue },
  useTransition() { return [false, fn => fn()] },
  useDeferredValue(value) { return value },
}
const MEMO = Symbol.for('react.memo'), FORWARD = Symbol.for('react.forward_ref')
function mount(element, { effects = true } = {}) {
  const instances = new Map()
  function expand(node, key) {
    if (Array.isArray(node)) return node.map((child, index) => expand(child, `${key}/${child?.key ?? index}`))
    if (node === null || node === undefined || typeof node === 'boolean' || typeof node !== 'object') return node
    let type = node.type
    if (typeof type === 'object' && type !== null && type.$$typeof === MEMO) type = type.type
    if (typeof type === 'object' && type !== null && type.$$typeof === FORWARD) { const render = type.render; type = props => render(props, null) }
    if (typeof type === 'function') {
      const id = `${key}/${type.name || 'anon'}#${node.key ?? ''}`
      const inst = instances.get(id) ?? { slots: [], cursor: 0 }
      instances.set(id, inst); inst.cursor = 0
      const previous = HC.inst; HC.inst = inst
      try { return expand(type(node.props), id) } finally { HC.inst = previous }
    }
    const { children, ...props } = node.props || {}
    const kids = children === undefined ? [] : [expand(children, `${key}/c`)].flat(Infinity)
    return React.createElement(type, props, ...kids)
  }
  let html = ''
  const draw = () => {
    for (let round = 0; round < 10; round++) {
      HC.effects = effects ? [] : null; HC.dirty = false
      html = renderToStaticMarkup(expand(element, 'r')).replace(/<link rel="preload"[^>]*\/>/g, '')
      const run = HC.effects || []; HC.effects = null
      for (const effect of run) effect()
      if (!HC.dirty) return html
    }
    throw new Error('the tree never settles')
  }
  draw()
  return { html: () => html, draw, unmount() { for (const inst of instances.values()) for (const s of inst.slots) if (s && typeof s.cleanup === 'function') { s.cleanup(); s.cleanup = undefined } } }
}
const fakeLoad = makeLoader(fakeReact)

const memoryStorage = (init = {}) => { const map = new Map(Object.entries(init)); return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)) }, map } }
const throwingStorage = () => ({ getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
const json = (status, body) => ({ status, json: async () => body })
const CHOSE = id => ({ answered: true, id }) // the choice route's answer, read (readCompanionChoice): this id was chosen (null: nothing chosen)

// ================================================================ 1. the markers
function markerSuite(o = {}) {
  const text = rel => (rel in o ? o[rel] : read(rel))
  nomatch('// CHAT-V2-FIX-KX', CHAT_V2_FIX_K_MARKER_RE, 'the marker is a whole token'); nomatch('// CHAT-V2-FIX-M', CHAT_V2_FIX_K_MARKER_RE, "another PK-2012-P slice's marker is not this one")
  match('x // CHAT-V2-FIX-K: y', CHAT_V2_FIX_K_MARKER_RE)
  for (const other of [CHAT_V2_MARKER_RE, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE]) nomatch('// CHAT-V2-FIX-K', other, "no older slice's matcher takes this change's lines")
  deepEq(CHAT_V2_FIX_K_FILES, [HEADER, THREAD, WELCOME, NOTES, BOX, WS, CALL, PROFILE, MENU, VLIB], 'the ten existing app files with marked lines')
  deepEq(CHAT_V2_FIX_K_PIN_FILES, ['scripts/test-studio-chat-v2-fix-r.mjs', 'scripts/test-studio-avatar-pack-route.mjs', 'scripts/test-studio-chat-v2-fix-v.mjs'], 'three older proofs taught: slice R\'s, the pack-route proof (the choice route imports the access module) and slice V\'s (it reads the header and slice R\'s test through this strip); slices M and R taught K\'s strip, slices A and C and the Researcher owner proof already (they are on the untouched list)')
  deepEq(Object.keys(CHAT_V2_FIX_K_REWRITES).sort(), [HEADER, NOTES, WELCOME, PROFILE, MENU].sort(), 'six rewritten lines in five app files; everything else is inserted')
  eq(Object.values(CHAT_V2_FIX_K_REWRITES).flat().length, 6, '... six')
  ok(CHAT_V2_FIX_K_NEW_FILES.includes(ROUTE), 'the choice route is a new file of this change')
  for (const rel of [...CHAT_V2_FIX_K_FILES, ...CHAT_V2_FIX_K_PIN_FILES, REGISTRY, PACKAGE]) {
    const now = text(rel), base = baseSource(rel)
    for (const [has, was] of CHAT_V2_FIX_K_REWRITES[rel] || []) {
      ok(now.includes(has), `${rel}: the rewritten line is there`); match(has, CHAT_V2_FIX_K_MARKER_RE, `${rel}: and marked`); nomatch(was, CHAT_V2_FIX_K_MARKER_RE, `${rel}: its old text is unmarked`)
    }
    if (base === null) { console.log(`(base ${BASE_COMMIT} not in this clone: identity of ${rel} not checked)`); continue }
    nomatch(base, CHAT_V2_FIX_K_PIN_FILES.includes(rel) ? CHAT_V2_FIX_K_PIN_LINE_RE : CHAT_V2_FIX_K_MARKER_RE, `the base ${rel} has no CHAT-V2-FIX-K marker${CHAT_V2_FIX_K_PIN_FILES.includes(rel) ? ' comment' : ''}`)
    eq(stripChatV2FixK(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    let unwrapped = now
    for (const [has, was] of CHAT_V2_FIX_K_REWRITES[rel] || []) unwrapped = unwrapped.replace(has, () => was)
    const baseLines = base.split('\n'), nowLines = unwrapped.split('\n')
    let at = 0
    const added = []
    for (const line of nowLines) { if (at < baseLines.length && line === baseLines[at]) at++; else added.push(line) }
    eq(at, baseLines.length, `${rel}: every base line is kept, in order`)
    ok(now !== base, `${rel} is changed`)
    for (const line of added) {
      ok(CHAT_V2_FIX_K_MARKER_RE.test(line) || /LATER-CHANGE: DECK-1, PK-2012-P slice K\b|"test:studio-chat-v2-fix-k": "node scripts\/test-studio-chat-v2-fix-k\.mjs",/.test(line), `${rel}: an added line is marked: ${line.slice(0, 90)}`)
      for (const other of [CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE]) nomatch(line, other, `${rel}: an added line is not another slice's`)
      nomatch(line, CHAT_V2_MARKER_RE, `${rel}: an added line is not K's`)
    }
  }
  for (const rel of CHAT_V2_FIX_K_NEW_FILES) { ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`); if (haveBase) eq(baseSource(rel), null, `${rel} is new`) }
  for (const rel of [...CHAT_V2_FIX_K_FILES, ...CHAT_V2_FIX_K_PIN_FILES, ...CHAT_V2_FIX_K_NEW_FILES, REGISTRY, PACKAGE]) ok(CHAT_V2_FIX_K_SCOPE_FILES.has(rel), `scope: ${rel}`)
  if (haveBase) for (const rel of UNTOUCHED) eq(text(rel), baseSource(rel), `${rel} is not touched`)
  // the registry and the package script
  const registry = text(REGISTRY)
  eq((registry.match(/^ {2}\.\.\.\(await import\('\.\/studio-chat-v2-fix-k-strip\.mjs'\)\)\.CHAT_V2_FIX_K_SCOPE_FILES, \/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K [^\n]*\(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/gm) || []).length, 1, 'registered: the scope')
  eq((registry.match(/^ {2}\(await import\('\.\/studio-chat-v2-fix-k-strip\.mjs'\)\)\.stripChatV2FixK, \/\/ LATER-CHANGE: DECK-1, PK-2012-P slice K [^\n]*\(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/gm) || []).length, 1, 'registered: the strip')
  eq((text(PACKAGE).match(/^ {4}"test:studio-chat-v2-fix-k": "node scripts\/test-studio-chat-v2-fix-k\.mjs",$/gm) || []).length, 1, 'the package script')
  eq(stripChatV2(REGISTRY, registry), stripChatV2(REGISTRY, stripChatV2MidC(REGISTRY, registry)), "K's strip and slice C's agree on the registry (the PK-2012-P lines come out of both)")
  eq(stripChatV2MidC(REGISTRY, registry), stripChatV2MidC(REGISTRY, stripChatV2FixK(REGISTRY, registry)), "slice C's strip takes this change's two lines out")
  eq(stripChatV2FixK('lib/other.ts', 'x // CHAT-V2-FIX-K'), 'x // CHAT-V2-FIX-K', 'another file is left alone')
  // the new files' own rules
  const lib = text(LIB)
  nomatch(lib, /^import /m, 'the lib is import-free (the socket hook imports it; this proof runs it in a bare function scope)')
  match(lib, /process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process\.env\.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'/, 'the switch read with literal env reads (inlined at build time)')
  nomatch(lib, /console\.|localStorage\.(?!getItem|setItem)/, 'nothing logged')
  const hook = text(HOOK)
  deepEq([...hook.matchAll(/^import .* from "([^"]+)"/gm)].map(m => m[1]), ['react', '@/lib/studio-companion'], 'the hook imports React and the lib only')
  deepEq([...new Set([...hook.matchAll(/\b(use[A-Z]\w*)(?:<[^>()]*>)?\(/g)].map(m => m[1]).filter(name => !/^useStudioCompanion/.test(name)))].sort(), ['useEffect', 'useState'], 'and uses only useState and useEffect (the older proofs\' small hook runners have those two)')
  // words: user-visible companion names come from the lib only
  for (const rel of [HEADER, THREAD, WELCOME, NOTES, BOX, CALL, WS, VLIB]) {
    for (const line of text(rel).split('\n').filter(l => CHAT_V2_FIX_K_MARKER_RE.test(l))) nomatch(line.replace(/\/\/.*$|\{\/\*.*?\*\/\}/g, ''), /['"`>](?:Maya|Felix|Bob)\b|Talk to|Call [A-Z]|is online/, `${rel}: a marked line names no companion itself (the lib's words do): ${line.slice(0, 70)}`)
  }
}

// ================================================================ 2. the lib, pure
function libSuite(o = {}) {
  const L = env => ssrLoad(LIB, env, o)
  const on = L(ON), off = L({})
  eq(on.studioCompanionOn(), true, 'on with the shell and the switch, exact "true"')
  for (const env of OFF_ENVS) eq(L(env).studioCompanionOn(), false, `off: ${JSON.stringify(env)}`)
  eq(off.DEFAULT_COMPANION_ID, 'maya', 'the default companion is Maya')
  deepEq([...on.STUDIO_COMPANION_CAST], ['maya', 'felix', 'bob'], 'the cast')
  // names
  eq(on.cleanCompanionName('  Coach\u0000 \u0007Aria\n '), 'Coach Aria', 'control characters out, spaces collapsed, trimmed')
  eq(on.cleanCompanionName('a'.repeat(40)), 'a'.repeat(40), '40 characters kept'); eq(on.cleanCompanionName('a'.repeat(41)), null, '41 refused')
  for (const bad of ['', '   ', '\u0000', null, undefined, 7, {}]) eq(on.cleanCompanionName(bad), null, `no name: ${JSON.stringify(bad)}`)
  // ids
  deepEq(on.companionLockOf('felix', 'Somebody'), { id: 'felix', name: 'Felix' }, 'a cast member goes by the cast\'s name, whatever came with it')
  deepEq(on.companionLockOf('maya'), { id: 'maya', name: 'Maya' }, 'Maya')
  deepEq(on.companionLockOf(OWN, ' My  avatar '), { id: OWN, name: 'My avatar' }, 'an own companion with its (cleaned) name')
  for (const [id, name] of [[OWN, ''], [OWN, null], ['Maya', 'Maya'], ['felix ', 'Felix'], ['u-short', 'X'], ['u-0123456789ABCDEFGHIJKLMNOP', 'X'], ['u-0123456789abcdefghijklmnopq', 'X'], ['alice', 'Alice'], ['__proto__', 'x'], ['toString', 'x'], [null, 'x']]) eq(on.companionLockOf(id, name), null, `refused: ${JSON.stringify([id, name])}`)
  // photos
  eq(on.companionPhoto('maya'), '/companions/maya/icon-96.webp', 'Maya: the 96 px icon (the chat\'s own photo, as before)')
  eq(on.companionPhoto('felix'), '/companions/felix/icon-96.webp', 'Felix: his'); eq(on.companionPhoto('bob', true), '/companions/bob/icon-64.webp', 'small: the 64 px icon')
  eq(on.companionPhoto(OWN), `/api/avatar/pack/${OWN}/portrait-512.webp`, 'an own companion: its portrait through the pack route'); eq(on.companionPhoto(OWN, true), `/api/avatar/pack/${OWN}/portrait-512.webp`, '... small too')
  eq(on.companionPhoto('nobody'), '/companions/maya/icon-96.webp', 'anything else: Maya')
  // the account read
  const R = (status, body, choice) => on.readAccountCompanion(status, body, choice)
  deepEq(R(404, null), { settled: true, choice: null, owned: [] }, '404 (the My companions flags off, or signed out): an answer with no choice')
  for (const status of [0, 401, 500, 502, 'x', undefined]) eq(R(status, { companions: [] }).settled, false, `status ${status}: not an answer`)
  for (const body of [null, [], 'x', {}, { companions: {} }]) eq(R(200, body).settled, false, `a 200 with ${JSON.stringify(body)}: not an answer`)
  deepEq(R(200, { companions: [] }), { settled: true, choice: null, owned: [] }, 'no primary (the primary-companion flag off): no choice')
  deepEq(R(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('felix')), { settled: true, choice: { id: 'felix', name: 'Felix', voiceId: null }, owned: [] }, 'Felix chosen')
  // the gap closed: a primary in the answer counts only when the choice route says it was CHOSEN (the companions GET answers Felix also for an account that never chose)
  eq(R(200, { companions: [], primary_companion_id: 'felix' }).settled, false, 'a primary without the choice route\'s answer: not an answer (nothing is locked from it)')
  for (const unanswered of [{ answered: false, id: null }, { answered: false, id: 'felix' }]) eq(R(200, { companions: [], primary_companion_id: 'felix' }, unanswered).settled, false, `the choice route did not answer: not an answer (${JSON.stringify(unanswered)})`)
  deepEq(R(200, { companions: [], primary_companion_id: 'felix' }, CHOSE(null)), { settled: true, choice: null, owned: [] }, 'Felix in the answer, nothing CHOSEN: no choice (Maya)')
  deepEq(R(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('bob')).choice, { id: 'bob', name: 'Bob', voiceId: null }, 'the chosen id is the choice route\'s (names and packs from the companions list)')
  deepEq(R(200, { companions: [] }, CHOSE('bob')).choice, null, 'no primary in the answer (the primary-companion flag off): no choice, whatever else is said')
  deepEq(R(404, null, CHOSE('bob')), { settled: true, choice: null, owned: [] }, '404: no choice, whatever else is said')
  const C = (status, body) => on.readCompanionChoice(status, body)
  deepEq(C(200, { chosen: true, primary_companion_id: 'bob' }), { answered: true, id: 'bob' }, 'the choice route: chosen true, Bob')
  deepEq(C(200, { chosen: true, primary_companion_id: OWN }), { answered: true, id: OWN }, '... an own companion')
  for (const body of [{ chosen: false, primary_companion_id: 'felix' }, { primary_companion_id: 'felix' }, { chosen: 'true', primary_companion_id: 'felix' }, { chosen: 1, primary_companion_id: 'felix' }, { chosen: true, primary_companion_id: null }, { chosen: true, primary_companion_id: 'alice' }, { chosen: true }, {}])
    deepEq(C(200, body), { answered: true, id: null }, `chosen false, missing or not exactly true, or no usable id: nothing chosen (Maya): ${JSON.stringify(body)}`)
  deepEq(C(404, null), { answered: true, id: null }, 'a 404 (a flag off, or signed out): nothing chosen (Maya)')
  for (const [status, body] of [[500, {}], [401, {}], [0, null], [200, null], [200, []], [200, 'x']]) deepEq(C(status, body), { answered: false, id: null }, `not an answer: ${status} ${JSON.stringify(body)}`)
  eq(on.COMPANION_CHOICE_ROUTE, '/api/avatar/companion-choice', 'the route')
  const list = { companions: [{ id: OWN, displayName: ' Coach\tAria ', presenter_profile: { voice_id: 'ava', label: 'woman' } }, { id: OWN, displayName: 'Dup' }, { id: OWN2, displayName: 'Cam', presenter_profile: { voice_id: 'nope' } }, { id: 'bad', displayName: 'X' }, { id: 'u-aaaaaaaaaaaaaaaaaaaaaaaaab', displayName: '' }] }
  deepEq(R(200, { ...list, primary_companion_id: OWN }, CHOSE(OWN)), { settled: true, choice: { id: OWN, name: 'Coach Aria', voiceId: 'ava' }, owned: [OWN, OWN2] }, 'an own companion chosen: its listed name and voice; duplicates, bad ids and empty names left out')
  deepEq(R(200, { ...list, primary_companion_id: OWN2 }, CHOSE(OWN2)).choice, { id: OWN2, name: 'Cam', voiceId: null }, 'a voice not in the three: none')
  deepEq(R(200, { companions: [], primary_companion_id: OWN }, CHOSE(OWN)).choice, null, 'an own companion not listed: no choice')
  deepEq(R(200, { companions: [], primary_companion_id: 'alice' }, CHOSE('alice')).choice, null, 'an unknown id: no choice')
  // the order
  const acct = (choice, owned = []) => ({ settled: true, choice, owned })
  const F = { id: 'felix', name: 'Felix', voiceId: null }
  const pick = input => { const c = on.resolveCompanion(input); return [c.id, c.name, c.from] }
  deepEq(pick({ account: on.ACCOUNT_UNREAD }), ['maya', 'Maya', 'default'], 'nothing known: Maya')
  deepEq(pick({ account: acct(null) }), ['maya', 'Maya', 'default'], 'no choice in Settings: Maya')
  deepEq(pick({ account: acct(F) }), ['felix', 'Felix', 'settings'], 'Settings say Felix: Felix')
  deepEq(pick({ lock: { id: 'bob', name: 'Bob' }, account: acct(F) }), ['bob', 'Bob', 'lock'], 'a locked conversation keeps its companion when Settings change')
  deepEq(pick({ echo: { id: 'maya', name: 'Maya' }, lock: { id: 'bob', name: 'Bob' }, account: acct(F) }), ['maya', 'Maya', 'director'], "Director's echo wins over everything")
  deepEq(pick({ lock: { id: OWN, name: 'Aria' }, account: acct(null, []) }), ['maya', 'Maya', 'default'], 'an own companion the account no longer has: Maya is drawn (its pack cannot load)')
  deepEq(pick({ lock: { id: OWN, name: 'Aria' }, account: acct(null, [OWN]) }), [OWN, 'Aria', 'lock'], '... one it still has: drawn')
  deepEq(pick({ lock: { id: OWN, name: 'Aria' }, account: on.ACCOUNT_UNREAD }), [OWN, 'Aria', 'lock'], '... and before the account has answered: drawn')
  eq(on.resolveCompanion({ lock: { id: OWN, name: 'Aria' }, account: acct({ id: OWN, name: 'Aria', voiceId: 'andrew' }, [OWN]) }).voiceId, 'andrew', 'the companion\'s own voice from Settings')
  eq(on.resolveCompanion({ lock: { id: 'felix', name: 'Felix' }, account: acct({ id: OWN, name: 'Aria', voiceId: 'andrew' }, [OWN]) }).voiceId, null, '... only for that companion')
  const maya = on.resolveCompanion({ account: on.ACCOUNT_UNREAD })
  deepEq({ ...maya }, { id: 'maya', name: 'Maya', photo: '/companions/maya/icon-96.webp', photoSmall: '/companions/maya/icon-64.webp', voiceId: null, from: 'default' }, 'what a part gets')
  ok(Object.isFrozen(maya), 'frozen')
  // the lock
  const store = memoryStorage()
  eq(on.writeCompanionLock(store, 's-1', { id: 'felix', name: 'Felix' }), true, 'a conversation is locked'); deepEq(on.readCompanionLock(store, 's-1'), { id: 'felix', name: 'Felix' }, '... and read back')
  eq(on.writeCompanionLock(store, 's-1', { id: 'bob', name: 'Bob' }), false, 'a lock is never replaced (a Settings change reaches new conversations only)'); eq(on.readCompanionLock(store, 's-1').id, 'felix', '... still Felix')
  eq(on.writeCompanionLock(store, 's-1', { id: 'bob', name: 'Bob' }, true), true, "only Director's echo replaces it"); eq(on.readCompanionLock(store, 's-1').id, 'bob', '... now Bob')
  eq(on.writeCompanionLock(store, 's-1', { id: 'bob', name: 'Bob' }, true), false, 'the same echo again writes nothing')
  for (const session of ['new', '', null, undefined, 'a b', '../x', 'x'.repeat(129), '-x']) { eq(on.writeCompanionLock(store, session, { id: 'felix', name: 'Felix' }), false, `no lock for ${JSON.stringify(session)}`); eq(on.readCompanionLock(store, session), null) }
  eq(on.writeCompanionLock(store, 's-2', { id: 'alice', name: 'Alice' }), false, 'no lock to an unknown companion')
  eq(on.writeCompanionLock(null, 's-2', { id: 'felix', name: 'Felix' }), false, 'no storage: nothing'); eq(on.readCompanionLock(null, 's-2'), null)
  eq(on.writeCompanionLock(throwingStorage(), 's-2', { id: 'felix', name: 'Felix' }), false, 'a storage that throws: nothing, and no error'); eq(on.readCompanionLock(throwingStorage(), 's-2'), null)
  const many = memoryStorage()
  for (let i = 0; i < 205; i++) on.writeCompanionLock(many, `s${i}`, { id: 'bob', name: 'Bob' })
  const file = JSON.parse(many.getItem(on.COMPANION_LOCK_KEY))
  eq(file.order.length, 200, 'the newest 200 conversations are kept'); eq(Object.keys(file.by).length, 200); eq(on.readCompanionLock(many, 's4'), null, 'the oldest go'); eq(on.readCompanionLock(many, 's5').id, 'bob', 'the 200th newest stays')
  eq(on.COMPANION_LOCK_KEY, 'deckster.studio.companionBySession.v1', 'the key')
  const dirty = memoryStorage({ [on.COMPANION_LOCK_KEY]: JSON.stringify({ v: 1, by: { good: { id: 'felix', name: 'X' }, bad: { id: 'alice', name: 'A' }, 'a b': { id: 'bob', name: 'Bob' }, own: { id: OWN, name: '' } }, order: ['good', 'bad', 7, 'ghost'] }) })
  deepEq(on.readCompanionLock(dirty, 'good'), { id: 'felix', name: 'Felix' }, 'a stored lock is read strictly'); for (const s of ['bad', 'a b', 'own', 'ghost']) eq(on.readCompanionLock(dirty, s), null, `a bad stored entry is ignored: ${s}`)
  eq(on.readCompanionLock(memoryStorage({ [on.COMPANION_LOCK_KEY]: '{not json' }), 'good'), null, 'unreadable: nothing')
  // the wire
  deepEq(on.companionHandshake({ id: 'felix', name: 'whatever' }), { companion_id: 'felix', companion_name: 'Felix' }, 'both params')
  deepEq(on.companionHandshake({ id: OWN, name: ' My\navatar ' }), { companion_id: OWN, companion_name: 'My avatar' }, 'an own companion: its cleaned name')
  for (const bad of [null, undefined, { id: OWN, name: '' }, { id: 'alice', name: 'A' }, { id: OWN, name: 'x'.repeat(41) }]) eq(on.companionHandshake(bad), null, `neither: ${JSON.stringify(bad)}`)
  deepEq(on.companionFromEcho({ id: 'bob', name: 'Bob' }), { id: 'bob', name: 'Bob' }, 'the echo read'); deepEq(on.companionFromEcho({ id: OWN, name: 'Aria', extra: 1 }), { id: OWN, name: 'Aria' }, '... an own one')
  for (const bad of [null, 'maya', [], { id: 'alice', name: 'A' }, { name: 'Maya' }, { id: OWN }]) eq(on.companionFromEcho(bad), null, `no echo: ${JSON.stringify(bad)}`)
  // the words: Maya's are exactly the words the chat has today (K's and slice D's), so the default draws as before
  const K = ssrLoad('lib/studio-chat-v2.ts', ON).CHAT_V2_WORDS, D = ssrLoad('lib/studio-chat-v2-mid-d.ts', ON).MID_D_WORDS
  const mw = on.companionWords('Maya')
  for (const key of ['companion', 'withCompanion', 'headerLabel', 'online', 'offline', 'call', 'video', 'mic']) eq(mw[key], K[key], `Maya's "${key}" is K's word`)
  eq(mw.busyHint, D.busyHint, "Maya's busy line is slice D's")
  deepEq(on.companionWords('Felix'), { companion: 'Felix', withCompanion: 'with Felix', headerLabel: 'Chat with Felix', online: 'Felix is online', offline: 'Felix is offline', call: 'Call Felix', video: 'Video call with Felix', mic: 'Talk to Felix', busyHint: 'Felix is working. Starters will be available when this step finishes.', tip: 'Change your companion in Settings' }, "Felix's words")
  eq(on.companionLine('with Maya · 9 slides · saved', 'with Maya', 'Felix'), 'with Felix · 9 slides · saved', 'the header line'); eq(on.companionLine('Offline', 'with Maya', 'Felix'), 'Offline', 'a line without the name is kept')
}

// ================================================================ 3. the store
async function storeSuite(o = {}) {
  const on = ssrLoad(LIB, ON, o), S = on.studioCompanionStore
  const fresh = () => { S.reset(); const mem = memoryStorage(); S.useStorage(() => mem); return mem }
  let mem = fresh()
  eq(S.get(), on.MAYA, 'Maya to start')
  const seen = []; const off = S.subscribe(() => seen.push(S.get().id))
  S.setSession('s-1')
  eq(S.get().id, 'maya', 'a conversation before the account has answered: Maya shown'); eq(on.readCompanionLock(mem, 's-1'), null, '... and NOT locked (nothing is settled)')
  const params = new URLSearchParams(); S.handshake(params, 's-1'); eq(params.toString(), '', 'the handshake carries nothing while unsettled')
  S.setAccount(on.readAccountCompanion(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('felix')))
  eq(S.get().id, 'felix', 'the account answers Felix: Felix'); deepEq(on.readCompanionLock(mem, 's-1'), { id: 'felix', name: 'Felix' }, '... and the conversation is locked to Felix')
  deepEq(seen, ['felix'], 'listeners told once, on the change')
  const first = S.get(); S.setSession('s-1'); ok(S.get() === first, 'the same object while nothing changes'); deepEq(seen, ['felix'], '... and no news')
  S.setAccount(on.readAccountCompanion(200, { companions: [], primary_companion_id: 'bob' }, CHOSE('bob')))
  eq(S.get().id, 'felix', 'Settings change to Bob: the open conversation stays Felix')
  S.setSession('s-2'); eq(S.get().id, 'bob', 'a new conversation: Bob'); eq(on.readCompanionLock(mem, 's-2').id, 'bob', '... locked to Bob')
  S.setSession('s-1'); eq(S.get().id, 'felix', 'back to the first: Felix')
  const p1 = new URLSearchParams([['session_id', 's-1'], ['build_control_capability', '1']]); S.handshake(p1, 's-1')
  eq(p1.toString(), 'session_id=s-1&build_control_capability=1&companion_id=felix&companion_name=Felix', 'the handshake: both params, after the others')
  S.setSession('new'); eq(S.get().id, 'bob', 'the new-chat placeholder: shown as Settings say, never locked'); eq(on.readCompanionLock(mem, 'new'), null)
  const p3 = new URLSearchParams(); S.handshake(p3, 's-3'); eq(p3.get('companion_id'), 'bob', "a socket's conversation is locked at the handshake if it was not yet"); eq(on.readCompanionLock(mem, 's-3').id, 'bob')
  S.setSession('s-1'); S.echo('s-1', { id: 'maya', name: 'Maya' })
  eq(S.get().id, 'maya', "Director's echo wins"); eq(S.get().from, 'director'); eq(on.readCompanionLock(mem, 's-1').id, 'maya', '... and becomes this device\'s lock')
  S.echo('s-1', { id: 'alice' }); eq(S.get().id, 'maya', 'a bad echo is ignored')
  S.echo('s-2', { id: 'felix', name: 'Felix' }); eq(S.get().id, 'maya', "another conversation's echo does not change the one on screen"); eq(on.readCompanionLock(mem, 's-2').id, 'felix', '... it locks that one')
  off()
  // the account read
  mem = fresh()
  const calls = []
  let answer = json(200, { companions: [{ id: OWN, displayName: 'Aria' }], primary_companion_id: OWN }), chosen = json(200, { chosen: true, primary_companion_id: OWN })
  const fetchFn = async (url, init) => { calls.push([url, init]); if (url === '/api/avatar/companion-choice') { if (chosen instanceof Error) throw chosen; return chosen } return answer }
  const a = S.readAccount(fetchFn), b = S.readAccount(fetchFn)
  ok(a === b, 'one read at a time'); await a
  const INIT = { method: 'GET', credentials: 'same-origin', cache: 'no-store' }
  deepEq(calls, [['/api/avatar/companions', INIT], ['/api/avatar/companion-choice', INIT]], 'GET /api/avatar/companions, then (it names a primary) GET /api/avatar/companion-choice; same-origin, not cached')
  S.setSession('s-9'); eq(S.get().id, OWN, 'an own companion chosen in Settings'); eq(S.get().name, 'Aria'); eq(S.get().photo, `/api/avatar/pack/${OWN}/portrait-512.webp`)
  await S.readAccount(fetchFn); eq(calls.length, 2, 'answered: not asked again'); await S.readAccount(fetchFn, true); eq(calls.length, 2, '... a fresh read within 3 s is skipped too')
  mem = fresh(); calls.length = 0
  await S.readAccount(async () => { throw new Error('offline') }); S.setSession('s-5'); eq(S.get().id, 'maya', 'the read failed: Maya shown'); eq(on.readCompanionLock(mem, 's-5'), null, '... nothing locked')
  answer = json(500, {}); await S.readAccount(fetchFn); eq(on.readCompanionLock(mem, 's-5'), null, 'a 500: nothing locked')
  answer = json(404, null); await S.readAccount(fetchFn); eq(on.readCompanionLock(mem, 's-5').id, 'maya', 'a 404 is an answer: Maya, locked')
  // the gap closed: the primary-companion flag on, nothing chosen in Settings. The companions GET says Felix (its fallback); the choice route says nothing was chosen: Maya, locked, on the handshake
  const gap = async (choiceAnswer, session) => { mem = fresh(); calls.length = 0; answer = json(200, { companions: [{ id: OWN, displayName: 'PK' }], primary_companion_id: 'felix' }); chosen = choiceAnswer; await S.readAccount(fetchFn); S.setSession(session); const p = new URLSearchParams(); S.handshake(p, session); return [S.get().id, on.readCompanionLock(mem, session)?.id ?? null, p.get('companion_id'), p.get('companion_name'), calls.map(c => c[0])] }
  deepEq(await gap(json(200, { chosen: false, primary_companion_id: null }), 's-g1'), ['maya', 'maya', 'maya', 'Maya', ['/api/avatar/companions', '/api/avatar/companion-choice']], 'Felix in the companions GET, chosen false: Maya drawn, locked and sent (PK: Maya until they choose)')
  deepEq(await gap(json(200, { primary_companion_id: 'felix' }), 's-g2'), ['maya', 'maya', 'maya', 'Maya', ['/api/avatar/companions', '/api/avatar/companion-choice']], '... chosen missing: Maya')
  deepEq(await gap(json(404, null), 's-g3'), ['maya', 'maya', 'maya', 'Maya', ['/api/avatar/companions', '/api/avatar/companion-choice']], '... the choice route answers 404: Maya')
  deepEq(await gap(json(200, { chosen: true, primary_companion_id: 'felix' }), 's-g4'), ['felix', 'felix', 'felix', 'Felix', ['/api/avatar/companions', '/api/avatar/companion-choice']], '... Felix CHOSEN: Felix')
  deepEq(await gap(json(200, { chosen: true, primary_companion_id: OWN }), 's-g5'), [OWN, OWN, OWN, 'PK', ['/api/avatar/companions', '/api/avatar/companion-choice']], '... the own pack chosen: it, with its listed name')
  deepEq(await gap(json(500, {}), 's-g6'), ['maya', null, null, null, ['/api/avatar/companions', '/api/avatar/companion-choice']], '... the choice route fails: Maya shown, nothing locked or sent (asked again later)')
  deepEq(await gap(new Error('offline'), 's-g7'), ['maya', null, null, null, ['/api/avatar/companions', '/api/avatar/companion-choice']], '... the choice route unreachable: the same')
  mem = fresh(); calls.length = 0; answer = json(200, { companions: [] }); chosen = json(200, { chosen: true, primary_companion_id: 'bob' }); await S.readAccount(fetchFn); S.setSession('s-g8')
  deepEq([S.get().id, calls.map(c => c[0])], ['maya', ['/api/avatar/companions']], 'no primary in the companions GET (the primary-companion flag off): the choice route is not asked; Maya')
  answer = json(404, null); mem = fresh(); calls.length = 0; await S.readAccount(fetchFn); deepEq(calls.map(c => c[0]), ['/api/avatar/companions'], 'a 404 from the companions GET: not asked either')
  await S.readAccount(null); await S.readAccount(undefined); ok(true, 'no fetch: nothing, no error')
  S.reset()
}

// ================================================================ 4. the hook
async function hookSuite(o = {}) {
  const loadOn = env => fakeLoad(HOOK, env, o)
  // the switch off: nothing asked for, nothing written, no root mark; the call hook gets null
  for (const env of [{}, SHELL, { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }]) {
    const asked = []
    const root = fakeRoot()
    globalThis.window = { fetch: async (...a) => { asked.push(a); return json(404, null) }, localStorage: memoryStorage() }; globalThis.document = { documentElement: root }
    try {
      const H = fakeLoad(HOOK, env, o), offStore = fakeLoad(LIB, env, o).studioCompanionStore
      let got = 'unset'
      const Probe = () => { got = H.useStudioCompanionSession('s-1'); return React.createElement('i', { 'data-name': H.useStudioCompanion().name }) }
      const m = mount(React.createElement(Probe))
      eq(got, null, `switch off ${JSON.stringify(env)}: the call hook gets null`)
      eq(m.html(), '<i data-name="Maya"></i>', '... the parts get Maya')
      offStore.reset(); offStore.useStorage(() => memoryStorage()); offStore.setAccount(fakeLoad(LIB, env, o).readAccountCompanion(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('felix'))); offStore.setSession('s-1'); m.draw()
      eq(m.html(), '<i data-name="Maya"></i>', '... even if the store were fed, the parts do not follow it'); offStore.reset()
      await tick()
      deepEq(asked, [], '... nothing is asked for'); deepEq(root.attrs, {}, '... the page root is not marked'); deepEq(root.styles, {}, '... no photo variable')
      eq(globalThis.window.localStorage.map.size, 0, '... nothing stored')
      m.unmount()
    } finally { delete globalThis.window; delete globalThis.document }
  }
  // the switch on
  const asked = []
  const root = fakeRoot()
  const mem = memoryStorage()
  globalThis.window = { fetch: async (...a) => { asked.push(a); return a[0] === '/api/avatar/companion-choice' ? json(200, { chosen: true, primary_companion_id: 'felix' }) : json(200, { companions: [], primary_companion_id: 'felix' }) }, localStorage: mem }; globalThis.document = { documentElement: root }
  try {
    const H = loadOn(ON)
    const S = fakeLoad(LIB, ON, o).studioCompanionStore
    eq(asked.length, 1, 'on: the account is asked for once, when the code loads (before the socket connects)'); eq(asked[0][0], '/api/avatar/companions')
    await tick()
    let got = null
    const Probe = ({ session }) => { got = H.useStudioCompanionSession(session); return React.createElement('i', { 'data-name': H.useStudioCompanion().name }) }
    const m = mount(React.createElement(Probe, { session: 's-1' }))
    await tick(); m.draw()
    eq(got.id, 'felix', 'on: the call hook gets the conversation\'s companion'); eq(m.html(), '<i data-name="Felix"></i>', '... and so do the parts')
    eq(root.attrs['data-studio-chat-v2-companion'], 'felix', 'the page root carries it (the stylesheet reads it)'); eq(root.styles['--cv2-companion-photo'], 'url("/companions/felix/icon-64.webp")', '... and its 26 px photo')
    deepEq(JSON.parse(mem.getItem('deckster.studio.companionBySession.v1')).by['s-1'], { id: 'felix', name: 'Felix' }, 'the conversation is locked on this device')
    deepEq(asked.map(a => a[0]), ['/api/avatar/companions', '/api/avatar/companion-choice'], 'the load-time read asked both; the mount\'s fresh read is skipped: it answered under 3 s ago')
    S.echo('s-1', { id: 'bob', name: 'Bob' }); m.draw()
    eq(m.html(), '<i data-name="Bob"></i>', "Director's echo reaches a drawn part"); eq(root.attrs['data-studio-chat-v2-companion'], 'bob', '... and the root mark')
    m.unmount(); deepEq(root.attrs, {}, 'unmounted: the mark is taken off'); deepEq(root.styles, {})
    // a part drawn after the page is hydrated starts from the store at once
    const late = mount(React.createElement(() => React.createElement('i', { 'data-name': H.useStudioCompanion().name })), { effects: false })
    eq(late.html(), '<i data-name="Bob"></i>', 'a part drawn later shows the companion on its first draw')
  } finally { delete globalThis.window; delete globalThis.document }
  // server render: Maya (what the page hydrates to)
  const ssrHook = ssrLoad(HOOK, ON, o), ssrStore = ssrLoad(LIB, ON, o).studioCompanionStore
  ssrStore.reset(); const ssrMem = memoryStorage(); ssrStore.useStorage(() => ssrMem)
  ssrStore.setAccount(ssrLoad(LIB, ON, o).readAccountCompanion(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('felix'))); ssrStore.setSession('s-ssr')
  eq(ssrStore.get().id, 'felix', '(the store knows Felix)')
  eq(renderToStaticMarkup(React.createElement(() => React.createElement('i', { 'data-name': ssrHook.useStudioCompanion().name }))), '<i data-name="Maya"></i>', 'before the page is hydrated every part draws Maya, as the server did (no hydration mismatch); the companion follows in the first effect')
  ssrStore.reset()
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
function fakeRoot() {
  const root = { attrs: {}, styles: {} }
  root.setAttribute = (k, v) => { root.attrs[k] = String(v) }; root.removeAttribute = k => { delete root.attrs[k] }
  root.style = { setProperty: (k, v) => { root.styles[k] = v }, removeProperty: k => { delete root.styles[k] } }
  return root
}

// ================================================================ 5. the parts drawn
const T0 = Date.UTC(2026, 11, 21, 15, 0, 0)
const iso = ms => new Date(ms).toISOString()
const STARTER = [{ id: 'pitch', label: 'Pitch an idea', detail: 'Make the case', prompt: 'Pitch [idea]' }]
const headerProps = { connectionState: 'connected', reconnectStatus: 'idle', hasDeck: true, deckName: 'Q3 board pack', slideCount: 12, onHistory: noop, onNewChat: noop, voiceCall: { active: false, busy: false, disabled: false, onStart: noop, buttons: 'c' } }
const threadProps = () => ({
  rows: [{ messageType: 'user', id: 'u1', text: 'Make a deck', timestamp: T0 }, { message_id: 'm1', session_id: 's1', timestamp: iso(T0 + 60e3), type: 'chat_message', payload: { text: 'Here is a plan.' } }],
  sessionId: 's1', removedIds: new Set(), fadingIds: new Set(), historicalActions: new Map(), activeBeforeLock: new Set(), building: false, messagesEndRef: { current: null }, now: () => T0 + 120e3,
  formatClock: ms => String(ms), storage: memoryStorage(), renderAsk: () => null, renderOutline: () => null, renderBulk: () => undefined, renderUndo: () => null,
})
const boxProps = () => ({ // PK-2012-K's own fixture (scripts/test-studio-chat-v2.mjs)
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
})
function drawParts(load, env) {
  const H = load(HEADER, env), Th = load(THREAD, env), W = load(WELCOME, env), N = load(NOTES, env)
  const parts = {
    header: React.createElement(H.StudioChatV2Header, headerProps),
    thread: React.createElement(Th.StudioChatV2Thread, threadProps()),
    welcome: React.createElement(W.StudioChatV2Welcome, { onDraftPrompt: noop, starters: STARTER, continuationStarters: STARTER }),
    busy: React.createElement(W.StudioChatV2Welcome, { onDraftPrompt: noop, busy: true, starters: STARTER, continuationStarters: STARTER }),
    firstRun: React.createElement(W.StudioChatV2Welcome, { firstRun: true, starters: STARTER, continuationStarters: STARTER }),
    notes: React.createElement(N.ChatV2MidCLines, { view: { notSent: null, templateSavedAt: T0, opening: false }, studio: true }),
  }
  return parts
}
function partsSuite(o = {}) {
  // (a) the default, server-drawn: the base's markup (the base parts read with the same loader), except the header photo's tooltip
  if (haveBase) {
    const baseO = Object.fromEntries([HEADER, THREAD, WELCOME, NOTES, BOX].map(rel => [rel, baseSource(rel)]))
    const now = drawParts((rel, env) => ssrLoad(rel, env, o), ON), was = drawParts((rel, env) => ssrLoad(rel, env, baseO), ON)
    for (const name of Object.keys(now)) {
      const a = renderToStaticMarkup(now[name]).replace(/<link rel="preload"[^>]*\/>/g, ''), b = renderToStaticMarkup(was[name]).replace(/<link rel="preload"[^>]*\/>/g, '')
      if (name === 'header') eq(a, b.replace('<span data-studio-chat-v2-avatar="header" data-online="online">', '<span data-studio-chat-v2-avatar="header" data-online="online" title="Change your companion in Settings">'), 'the header with Maya: the base\'s, plus the photo\'s one tooltip')
      else eq(a, b, `${name} with Maya: the base's markup, byte for byte`)
    }
    const boxNow = renderToStaticMarkup(React.createElement(ssrLoad(BOX, ON, o).StudioChatV2Box, boxProps())), boxWas = renderToStaticMarkup(React.createElement(ssrLoad(BOX, ON, baseO).StudioChatV2Box, boxProps()))
    eq(boxNow, boxWas, 'the message box with Maya: the base\'s markup'); match(boxNow, /aria-label="Talk to Maya"/, '... the microphone talks to Maya')
  }
  // (b) another companion: every part names and shows it
  const S = fakeLoad(LIB, ON, o).studioCompanionStore
  const H = fakeLoad(HOOK, ON, o)
  S.reset(); const mem = memoryStorage(); S.useStorage(() => mem)
  mount(React.createElement(() => { H.useStudioCompanion(); return null })) // the page is hydrated (a first effect ran)
  for (const [account, id, name, photo, small] of [
    [{ companions: [], primary_companion_id: 'felix' }, 'felix', 'Felix', '/companions/felix/icon-96.webp', '/companions/felix/icon-64.webp'],
    [{ companions: [{ id: OWN, displayName: 'Coach Aria' }], primary_companion_id: OWN }, OWN, 'Coach Aria', `/api/avatar/pack/${OWN}/portrait-512.webp`, `/api/avatar/pack/${OWN}/portrait-512.webp`],
  ]) {
    S.setAccount(fakeLoad(LIB, ON, o).readAccountCompanion(200, account, CHOSE(id))); S.setSession(`s-${id}`)
    const parts = drawParts((rel, env) => fakeLoad(rel, env, o), ON)
    const html = Object.fromEntries(Object.entries(parts).map(([k, el]) => [k, mount(el, { effects: false }).html()]))
    const photoRe = new RegExp(`src="${photo.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"`)
    match(html.header, new RegExp(`^<header data-studio-chat-v2-header="true" role="group" aria-label="Chat with ${name}">`), `${name}: the header's label`)
    match(html.header, new RegExp(`<span data-studio-chat-v2-avatar="header" data-online="online" title="Change your companion in Settings"><img ${photoRe.source} alt="${name}" width="38" height="38"`), `${name}: the header photo, its name, the tooltip`)
    match(html.header, new RegExp(`aria-label="${name} is online"`), `${name}: online`)
    match(html.header, new RegExp(`role="status" aria-live="polite">with ${name} · 12 slides</span>`), `${name}: with ${name} · N slides`)
    match(html.header, new RegExp(`aria-label="Call ${name}"`), `${name}: Call`); match(html.header, new RegExp(`aria-label="Video call with ${name}"`), `${name}: Video call`)
    nomatch(html.header, /Maya/, `${name}: the header says Maya nowhere`)
    match(html.thread, new RegExp(`<p data-studio-chat-v2-who=""><span>${name}</span>`), `${name}: the thread's speaker`)
    match(html.thread, new RegExp(`<img data-studio-chat-v2-photo="" ${photoRe.source} alt="" width="24" height="24"/>`), `${name}: the thread's photo`)
    nomatch(html.thread, /Maya|\/companions\/maya\//, `${name}: the thread says and shows Maya nowhere`)
    match(html.welcome, new RegExp(`<span data-studio-chat-v2-welcome-photo="true" aria-hidden="true"><img ${photoRe.source} alt="" width="44" height="44" decoding="async"/></span>`), `${name}: the welcome photo`)
    match(html.firstRun, photoRe, `${name}: the first-run head's photo`)
    match(html.busy, new RegExp(`<p data-studio-chat-v2-welcome-hint="true" aria-live="polite">${name} is working\\. Starters will be available when this step finishes\\.</p>`), `${name}: the busy line, in the hint's own live region`)
    for (const k of ['welcome', 'busy', 'firstRun']) nomatch(html[k], /Maya|\/companions\/maya\//, `${name}: the ${k} welcome says and shows Maya nowhere`)
    match(html.notes, new RegExp(`<img data-cv2m-photo="" ${photoRe.source}`), `${name}: the notes line photo`); match(html.notes, new RegExp(`<p data-cv2m-who=""><span>${name}</span>`), `${name}: the notes line name`)
    nomatch(html.notes, /Maya/, `${name}: the notes line says Maya nowhere`)
    const box = mount(React.createElement(fakeLoad(BOX, ON, o).StudioChatV2Box, boxProps()), { effects: false }).html()
    match(box, new RegExp(`aria-label="Talk to ${name}"`), `${name}: the microphone`); nomatch(box, /Maya/, `${name}: the box says Maya nowhere`)
    eq(S.get().photoSmall, small, `${name}: the 26 px photo for older messages`)
  }
  S.reset()
}

// ================================================================ 6. the socket and the call (the lines, guarded)
function wireSuite(o = {}) {
  const ws = (WS in o ? o[WS] : read(WS)).split('\n')
  const marked = ws.filter(line => CHAT_V2_FIX_K_MARKER_RE.test(line))
  eq(marked.length, 3, 'the socket hook gains three lines: the import, the handshake, the echo')
  eq(marked[0], "import { studioCompanionOn, studioCompanionStore } from '@/lib/studio-companion'; // CHAT-V2-FIX-K (PK-2012-P slice K, F10; NEXT_PUBLIC_STUDIO_CHAT_V2 with the Studio shell, default off): the conversation's companion on the handshake, and Director's echo of it", 'the import')
  const hs = ws.findIndex(line => line.includes('studioCompanionStore.handshake('))
  eq(ws[hs - 1], "      handshakeUrl.searchParams.set('build_control_capability', '1');", 'the handshake line comes after the last param ...'); eq(ws[hs + 1], '      const wsUrl = handshakeUrl.toString();', '... and before the URL is made')
  match(ws[hs], /^ {6}if \(studioCompanionOn\(\)\) studioCompanionStore\.handshake\(handshakeUrl\.searchParams, socketSessionId\); \/\/ CHAT-V2-FIX-K/, 'guarded by the switch, for this socket\'s conversation')
  const echo = ws.findIndex(line => line.includes('studioCompanionStore.echo('))
  match(ws[echo], /^ {12}if \(studioCompanionOn\(\) && parsedMessage\.type === 'sync_response' && parsedMessage\.session_id === socketSessionId\) studioCompanionStore\.echo\(socketSessionId, \(parsedMessage\.payload as \{ companion\?: unknown \} \| null \| undefined\)\?\.companion\); \/\/ CHAT-V2-FIX-K/, "the echo: guarded, sync_response of this socket's conversation only, and the frame carries on (no return)")
  match(ws[echo - 1], /^ {12}\}$/, '... right after the job ledger\'s sync_response block'); match(ws[echo - 4], /STUDIO_JOB_LEDGER_ENABLED && parsedMessage\.type === 'sync_response'/)
  const call = (CALL in o ? o[CALL] : read(CALL)).split('\n')
  const cm = call.filter(line => CHAT_V2_FIX_K_MARKER_RE.test(line))
  eq(cm.length, 4, 'the call hook gains four lines')
  const at = call.findIndex(line => line.startsWith('  const chatV2Companion = useStudioCompanionSession(sessionKey)'))
  match(call[at - 1], /^ {2}const \[companion, setCompanion\] = useState<string>\(/, 'the conversation\'s companion is read right after the call\'s own pick')
  eq(call[at + 1].split(' // ')[0], '  if (chatV2Companion && companion !== chatV2Companion.id) setCompanion(chatV2Companion.id)', '... which it replaces whenever they differ (this device\'s pick, the call menu, the cycle button)')
  const stage = call.findIndex(line => line.includes('...(chatV2Companion ? {'))
  eq(call[stage].split(' // ')[0], '        ...(chatV2Companion ? { choices: [chatV2Companion.id], names: { ...names, [chatV2Companion.id]: chatV2Companion.name }, onChooseCompanion: () => {} } : {}),', 'the stage: one choice (no switch drawn), the companion\'s name, a cycle that does nothing')
  match(call[stage - 1], /^ {8}\.\.\.\(STUDIO_VOICE_CALL_CC_ENABLED \? \{ cc: /, '... spread last, after the call menu\'s props')
}

// ================================================================ 6b. slice V's "Back to Maya" pill names the conversation's companion (its one source, chatV2BackCompanion(), reads the store once a companion is
// known; until then slice V's own line, Maya); the pill drawn by slice V's real component
function pillSuite(o = {}) {
  const S = ssrLoad(LIB, ON, o).studioCompanionStore, V = ssrLoad(VLIB, ON, o), C = ssrLoad(VCOMP, ON, o)
  S.reset(); const mem = memoryStorage(); S.useStorage(() => mem)
  deepEq(V.chatV2BackCompanion(), { name: 'Maya', photo: '/companions/maya/icon-96.webp' }, 'nothing known yet: slice V\'s own line, Maya')
  V.chatV2PaneStore.publish({ on: true, overlay: true, chatVisible: false, inspectorVisible: false, stageSelected: true, openStage: noop, openChat: noop })
  const pill = () => renderToStaticMarkup(React.createElement(C.StudioChatV2Back))
  match(pill(), /aria-label="Back to the chat with Maya".*<img src="\/companions\/maya\/icon-96\.webp"[^>]*\/><span>Back to Maya<\/span>/, 'the pill: Back to Maya')
  S.setAccount(ssrLoad(LIB, ON, o).readAccountCompanion(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('felix'))); S.setSession('s-pill')
  deepEq(V.chatV2BackCompanion(), { name: 'Felix', photo: '/companions/felix/icon-96.webp' }, 'Felix chosen: Felix')
  match(pill(), /aria-label="Back to the chat with Felix".*<img src="\/companions\/felix\/icon-96\.webp"[^>]*\/><span>Back to Felix<\/span>/, 'the pill: Back to Felix, his photo'); nomatch(pill(), /Maya/)
  S.echo('s-pill', { id: OWN, name: 'Coach Aria' }); S.setAccount(ssrLoad(LIB, ON, o).readAccountCompanion(200, { companions: [{ id: OWN, displayName: 'Coach Aria' }], primary_companion_id: 'felix' }, CHOSE('felix')))
  match(pill(), new RegExp(`<img src="/api/avatar/pack/${OWN}/portrait-512\\.webp"[^>]*/><span>Back to Coach Aria</span>`), "Director's echo of an own companion: its name and portrait")
  V.chatV2PaneStore.reset(); S.reset()
  for (const env of OFF_ENVS) {
    const offStore = ssrLoad(LIB, env, o).studioCompanionStore
    offStore.reset(); offStore.useStorage(() => memoryStorage()); offStore.setAccount(ssrLoad(LIB, env, o).readAccountCompanion(200, { companions: [], primary_companion_id: 'felix' }, CHOSE('felix'))); offStore.setSession('s-off')
    deepEq(ssrLoad(VLIB, env, o).chatV2BackCompanion(), { name: 'Maya', photo: '/companions/maya/icon-96.webp' }, `switch off ${JSON.stringify(env)}: slice V's own line, even with the store fed`); offStore.reset()
  }
  const lines = (VLIB in o ? o[VLIB] : read(VLIB)).split('\n').filter(line => CHAT_V2_FIX_K_MARKER_RE.test(line))
  eq(lines.length, 2, 'two lines in slice V\'s lib: the import and the companion line'); ok(lines[1].includes("if (known.from !== 'default') return"), '... slice V\'s own line stays the source while nothing is known (its swap proof still holds)')
}

// ================================================================ 7. Settings' default
async function settingsSuite(o = {}) {
  for (const [env, want] of [[ON, 'maya'], ...OFF_ENVS.map(env => [env, 'felix'])]) eq(ssrLoad(PROFILE, env, o).DEFAULT_PRIMARY_COMPANION_ID, want, `Settings' default with ${JSON.stringify(env)}: ${want}`)
  // the server's own default is NOT changed here (its GET path lies inside older changes' strip blocks); with the primary-companion flag on it still answers Felix for an account that never chose
  const A = ssrLoad(SERVER, {}, o)
  const FLAGS = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true', NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
  const answer = await A.handleCompanions(new Request('http://studio.test/api/avatar/companions', { method: 'GET' }), { env: FLAGS, userId: async () => 'u1', profileStore: { async read() { return null }, async write() { return null } } })
  eq((await answer.json()).primary_companion_id, 'felix', 'the server, switch on, nothing chosen: Felix (unchanged)')
  // WHY THE CHOICE ROUTE: the companions GET cannot tell "chose Felix" from "chose nothing". The stored choice lives only in the HttpOnly profile cookie (Path=/api/avatar), and the GET answer for an
  // account that stored Felix is the same, byte for byte and header for header, as for an account that stored nothing (resolveLivePrimaryCompanion falls back to Felix). So the client asks
  // GET /api/avatar/companion-choice too (routeSuite runs it with the real cookie), and a primary in the companions answer counts only when that route says it was chosen.
  for (const profile of [{}, { NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED: 'true' }]) {
    const ask = stored => A.handleCompanions(new Request('http://studio.test/api/avatar/companions', { method: 'GET' }), { env: { ...FLAGS, ...profile }, userId: async () => 'u1', profileStore: { async read() { return stored }, async write() { return null } } })
    const [chose, none] = [await ask({ by_pack: {}, primary_companion_id: 'felix' }), await ask(null)]
    eq(chose.status, none.status, 'the same status'); eq([...chose.headers].join('|'), [...none.headers].join('|'), 'the same headers')
    eq(await chose.text(), await none.text(), `the same body (${Object.keys(profile).length ? 'presenter profiles on' : 'presenter profiles off'}): nothing says whether Felix was chosen`)
    const lib = ssrLoad(LIB, ON, o)
    const nothing = JSON.parse(await (await ask(null)).text())
    eq(lib.readAccountCompanion(200, nothing).settled, false, 'that answer alone is not taken (no lock, nothing drawn from it): the choice route decides')
    eq(lib.resolveCompanion({ echo: null, lock: null, account: lib.readAccountCompanion(200, nothing, lib.readCompanionChoice(200, { chosen: false, primary_companion_id: null })) }).id, 'maya', 'with the choice route\'s "nothing chosen": Maya (the gap closed)')
    eq(lib.resolveCompanion({ echo: null, lock: null, account: lib.readAccountCompanion(200, nothing, lib.readCompanionChoice(200, { chosen: true, primary_companion_id: 'felix' })) }).id, 'felix', '... with "Felix chosen": Felix')
  }
}

// ================================================================ 8. the CSS
function cssSuite(text = read(CSS)) {
  const rules = [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({ sel: m[1].trim(), body: m[2].trim() }))
  eq(rules.length, 2, 'two rules')
  for (const rule of rules) for (const sel of rule.sel.split(',').map(s => s.trim())) match(sel, /^\[data-studio-chat-v2-companion\] /, `every selector needs the page root's companion mark (the switch on): ${sel}`)
  const [photo, hide] = rules
  match(photo.sel, /\[data-studio-director-message="director"\] > \[data-studio-director-part="avatar"\]$/, 'the 26 px photo beside older Director messages')
  eq(photo.body, 'background-image: var(--cv2-companion-photo, url("/companions/maya/icon-64.webp")) !important;', '... is the companion\'s, Maya\'s until it is known')
  const hidden = hide.sel.split(',').map(s => s.trim().replace(/^\[data-studio-chat-v2-companion\] /, ''))
  deepEq(hidden, ['[data-studio-voice-character]', '[data-studio-voice-profile-select]', '.studio-voice-cc-companions', '.studio-voice-cc-section:has(> .studio-voice-cc-voices)'], 'no character switch during a call: the cycle button, the voice select, the menu\'s companions and voices')
  eq(hide.body, 'display: none !important;', '... not drawn')
  // the markers it reads exist where the call draws them
  match(read('components/builder/voice-call/voice-call-stage.tsx'), /data-studio-voice-character=\{pack\}/); match(read('components/builder/voice-call/voice-call-stage.tsx'), /data-studio-voice-profile-select/)
  const menu = read('components/builder/voice-call/companion-call-menu.tsx')
  match(menu, /className="studio-voice-cc-companions"/, 'the menu\'s companion list'); match(menu, /<div className="studio-voice-cc-section">\s*<p className="studio-voice-cc-section-label">Voice<\/p>\s*<div className="studio-voice-cc-voices"/, 'the menu\'s Voice section')
  match(read(HEADER), /^import "\.\/studio-chat-v2-companion\.css" \/\/ CHAT-V2-FIX-K/m, 'the header brings the stylesheet in')
  callBackgroundSuite({ [CSS]: text })
}

// ================================================================ 9. the call: only the background can change (PK, 21 Dec: "Companion and voice only in Settings, locked per chat; in the
// call only the background can change"). The REAL call menu is drawn into host elements; this change's hiding rules (parsed from the stylesheet) are applied to that tree: the background's four
// buttons, its label, the close button and the footer stay drawn and a background press still reaches onSelectRoom; every companion button and voice card is hidden. The menu's opener (the pill)
// matches no hiding rule. The call hook's own background wiring (cc.room, onSelectRoom, the saved room) is the base's: this change's Stage props add only choices, names and onChooseCompanion.
const MENU = 'components/builder/voice-call/companion-call-menu.tsx', STAGE = 'components/builder/voice-call/voice-call-stage.tsx'
function hostTree(element) {
  const instances = new Map()
  function expand(node, key) {
    if (Array.isArray(node)) return node.map((child, index) => expand(child, `${key}/${child?.key ?? index}`))
    if (node === null || node === undefined || typeof node === 'boolean' || typeof node !== 'object') return node
    let type = node.type
    if (typeof type === 'object' && type !== null && type.$$typeof === MEMO) type = type.type
    if (typeof type === 'object' && type !== null && type.$$typeof === FORWARD) { const render = type.render; type = props => render(props, null) }
    if (typeof type === 'function') { const id = `${key}/${type.name || 'anon'}`; const inst = instances.get(id) ?? { slots: [], cursor: 0 }; instances.set(id, inst); inst.cursor = 0; const previous = HC.inst; HC.inst = inst; try { return expand(type(node.props), id) } finally { HC.inst = previous } }
    const { children, ...props } = node.props || {}
    return { type, props, children: children === undefined ? [] : [expand(children, `${key}/c`)].flat(Infinity).filter(child => child !== null && child !== undefined && child !== false && child !== '') }
  }
  HC.effects = null
  return expand(element, 'r')
}
const classesOf = el => (typeof el?.props?.className === 'string' ? el.props.className.split(/\s+/) : [])
function hidingRules(cssText) {
  const rules = [...cssText.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m => /display:\s*none/.test(m[2]))
  return rules.flatMap(m => m[1].split(',').map(sel => sel.trim().replace(/^\[data-studio-chat-v2-companion\] /, ''))).map(sel => {
    let m
    if ((m = /^\[([\w-]+)\]$/.exec(sel))) { const attr = m[1]; return el => typeof el === 'object' && el !== null && attr in (el.props || {}) }
    if ((m = /^\.([\w-]+):has\(> \.([\w-]+)\)$/.exec(sel))) { const [cls, child] = [m[1], m[2]]; return el => classesOf(el).includes(cls) && (el.children || []).some(kid => classesOf(kid).includes(child)) }
    if ((m = /^\.([\w-]+)$/.exec(sel))) { const cls = m[1]; return el => classesOf(el).includes(cls) }
    throw new Error(`a hiding selector this proof cannot read: ${sel}`)
  })
}
function hiddenMap(tree, rules) {
  const out = []
  const walk = (el, hidden) => { if (typeof el !== 'object' || el === null) return; const here = hidden || rules.some(rule => rule(el)); out.push([el, here]); for (const kid of el.children || []) walk(kid, here) }
  walk(tree, false)
  return out
}
function callBackgroundSuite(o = {}) {
  const cssText = CSS in o ? o[CSS] : read(CSS), callText = CALL in o ? o[CALL] : read(CALL)
  const { CompanionCallMenu } = fakeLoad(MENU, ON, o)
  const picked = []
  const tree = hostTree(React.createElement(CompanionCallMenu, { open: true, pack: 'felix', choices: ['felix'], names: { felix: 'Felix' }, voiceId: 'ava', room: 'studio', darkTheme: false,
    onSelectCompanion: () => { throw new Error('a companion was picked in the call') }, onSelectVoice: () => { throw new Error('a voice was picked in the call') }, onSelectRoom: room => picked.push(room), onClose: () => {} }))
  const all = hiddenMap(tree, hidingRules(cssText))
  const find = test => all.filter(([el]) => test(el))
  const rooms = find(el => 'data-studio-voice-cc-room' in (el.props || {}))
  deepEq(rooms.map(([el]) => el.props['data-studio-voice-cc-room']), ['studio', 'library', 'city', 'plain'], 'the call menu draws the four backgrounds')
  for (const [el, hidden] of rooms) eq(hidden, false, `the background ${el.props['data-studio-voice-cc-room']} stays drawn with the switch on`)
  eq(find(el => el.type === 'p' && el.children.join('') === 'Background').map(([, hidden]) => hidden).join(), 'false', 'its label too')
  eq(find(el => classesOf(el).includes('studio-voice-cc-rooms'))[0]?.[1], false, 'and its group')
  for (const room of ['city', 'plain', 'studio']) { rooms.find(([el]) => el.props['data-studio-voice-cc-room'] === room)[0].props.onClick(); eq(picked.at(-1), room, `a press on ${room} reaches onSelectRoom (the call saves it as before)`) }
  eq(find(el => el.props?.['data-studio-voice-cc-room'] === 'studio')[0][0].props['aria-pressed'], true, 'the saved background shows as chosen')
  const companions = find(el => 'data-studio-voice-cc-companion' in (el.props || {})), voices = find(el => 'data-studio-voice-cc-voice' in (el.props || {}) || 'data-studio-voice-cc-preview' in (el.props || {}))
  ok(companions.length >= 1 && voices.length >= 3, 'the menu has companion buttons and voice cards to hide')
  for (const [el, hidden] of [...companions, ...voices]) eq(hidden, true, `no companion or voice choice in the call: ${Object.keys(el.props).find(k => k.startsWith('data-studio-voice-cc-'))}`)
  eq(find(el => el.type === 'p' && el.children.join('') === 'Voice')[0][1], true, 'the Voice label goes with its cards')
  for (const [el, hidden] of find(el => classesOf(el).includes('studio-voice-cc-close') || classesOf(el).includes('studio-voice-cc-footer'))) eq(hidden, false, `${classesOf(el)[0]} stays`)
  // the title says what can change (PK's rule); the dialog's name too. Off: as before, and the menu's markup is the base's byte for byte
  eq(find(el => classesOf(el).includes('studio-voice-cc-sheet-title'))[0][0].children.join(''), 'Call background', 'the menu\'s title with the switch on: "Call background"')
  eq(find(el => el.props?.role === 'dialog')[0][0].props['aria-label'], 'Call background', '... and the dialog\'s name')
  const menuProps = { open: true, pack: 'maya', choices: ['maya', 'felix', 'bob'], names: {}, voiceId: 'ava', room: 'studio', darkTheme: false, onSelectCompanion: noop, onSelectVoice: noop, onSelectRoom: noop, onClose: noop }
  const baseMenu = haveBase ? baseSource(MENU) : null
  for (const env of OFF_ENVS) {
    const html = renderToStaticMarkup(React.createElement(ssrLoad(MENU, env, o).CompanionCallMenu, menuProps))
    match(html, /aria-label="Change companion"/, `off ${JSON.stringify(env)}: the dialog is "Change companion"`); match(html, /<h2 class="studio-voice-cc-sheet-title">Change companion<\/h2>/, '... its title too'); nomatch(html, /Call background/)
    if (baseMenu !== null) eq(html, renderToStaticMarkup(React.createElement(ssrLoad(MENU, env, { ...o, [MENU]: baseMenu }).CompanionCallMenu, menuProps)), '... the base\'s markup, byte for byte')
  }
  const pill = { type: 'button', props: { className: 'studio-voice-cc-pill', 'data-studio-voice-cc-pill': 'true', 'data-open': 'false' }, children: [] }
  eq(hidingRules(cssText).some(rule => rule(pill)), false, 'the pill that opens the menu matches no hiding rule')
  const stage = read(STAGE)
  match(stage, /\{ccActive && cc \? \(\s*<button\s+type="button"\s+className="studio-voice-cc-pill"/, 'the stage draws the pill whenever the call menu is on (not only with more than one companion)')
  match(stage, /\{!ccActive && choices\.length > 1 \? \(\s*<button type="button" className="studio-voice-pack" data-studio-voice-character=/, 'the cycle button is the menu-off path, and needs more than one companion')
  // the call hook: the background wiring is the base's; this change's Stage props add exactly choices, names and onChooseCompanion
  const base = haveBase ? baseSource(CALL) : null
  for (const pin of ["const onSelectRoom = (nextRoom: VoiceCallRoom) => { if (!STUDIO_VOICE_CALL_CC_ENABLED) return; writeVoiceCallRoom(deviceStorage(), nextRoom); setCcRoom(nextRoom) } // VOICE-CALL-CC",
    "const [ccRoom, setCcRoom] = useState<VoiceCallRoom>(() => (STUDIO_VOICE_CALL_CC_ENABLED ? readVoiceCallRoom(deviceStorage()) : 'studio')) // VOICE-CALL-CC"]) {
    ok(callText.includes(pin), `the call hook keeps: ${pin.slice(0, 60)}`); if (base !== null) ok(base.includes(pin), '... as the base has it')
  }
  const ccLine = callText.split('\n').find(line => line.includes('...(STUDIO_VOICE_CALL_CC_ENABLED ? { cc: { room: ccRoom, onSelectRoom,'))
  ok(ccLine, 'the call menu still gets the room and onSelectRoom'); if (base !== null) ok(base.split('\n').includes(ccLine), '... on the base\'s own line')
  const mine = callText.split('\n').filter(line => CHAT_V2_FIX_K_MARKER_RE.test(line) && line.includes('...(chatV2Companion ?'))
  eq(mine.length, 1, 'one Stage-props line of this change')
  const keys = [...mine[0].replace(/\/\/ CHAT-V2-FIX-K.*$/, '').matchAll(/[{,]\s*([A-Za-z_]\w*)\s*:/g)].map(m => m[1])
  deepEq([...new Set(keys)].filter(k => !['felix'].includes(k)), ['choices', 'names', 'onChooseCompanion'], 'it adds only choices, names and onChooseCompanion (nothing about the call menu or its background)')
}

// ================================================================ 10. the choice route: GET /api/avatar/companion-choice, run as Next runs it (its real file, the real lib/server/avatar-pack-access.ts), with the
// REAL signed cookie that the companions route's own PATCH writes (its file, loaded the same way). Only next-auth's session, the auth options and the spawn list are stand-ins. The signing key is a
// throw-away made for this run.
function routeLoad(rel, env, o, stubs) {
  const module = { exports: {} }
  const require = id => {
    if (id in stubs) return stubs[id]
    if (id === '@/lib/server/avatar-pack-access') return ssrLoad(SERVER, {}, o)
    if (id.startsWith('node:')) return nodeRequire(id)
    throw new Error(`the route imports something this proof does not stand in for: ${id}`)
  }
  new Function('module', 'exports', 'require', 'process', compile(rel in o ? o[rel] : read(rel), rel))(module, module.exports, require, { env })
  return module.exports
}
const fnText = (source, name) => { const at = source.indexOf(`\nfunction ${name}(`); return at === -1 ? null : source.slice(at + 1, source.indexOf('\n}\n', at) + 2) }
async function routeSuite(o = {}) {
  const KEY = crypto.randomBytes(32).toString('hex')
  const registry = list => JSON.stringify(list.map(([id, userId, erased]) => ({ id, displayName: 'PK', owner: { userId }, ...(erased ? { erased: true } : {}) })))
  const FULL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true', NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXTAUTH_SECRET: KEY,
    AVATAR_COMPANIONS_REGISTRY: registry([[OWN, 'u1'], [OWN2, 'u1']]) }
  const state = { user: 'u1', throws: false, generated: null }
  const stubs = {
    'next-auth': { getServerSession: async () => { if (state.throws) throw new Error('no session'); return state.user ? { user: { id: state.user } } : null } },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/server/avatar-spawn-proxy': { listGeneratedSpawnPacks: async () => state.generated },
  }
  const choiceRoute = env => routeLoad(ROUTE, env, o, stubs), companionsRoute = env => routeLoad(COMPANIONS_ROUTE_FILE, env, o, stubs)
  const source = rel => (rel in o ? o[rel] : read(rel))
  // the file: GET only, nothing written, nothing logged; the cookie code is the companions route's, verbatim
  const mod = choiceRoute(FULL)
  deepEq(Object.keys(mod).sort(), ['GET', 'dynamic', 'runtime'], 'the route exports GET only (and Next\'s dynamic and runtime)')
  eq(mod.dynamic, 'force-dynamic'); eq(mod.runtime, 'nodejs')
  const text = source(ROUTE)
  nomatch(text, /export (?:async )?function (?:HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/, 'no other method handler'); nomatch(text, /Set-Cookie|console\.|\.write\(userId/i, 'it sets no cookie and logs nothing')
  for (const name of ['readCookieValue', 'hmacDigest', 'verifyCookieToken']) { const mine = fnText(text, name); ok(mine && mine.length > 80, `${name} is in the route`); eq(mine, fnText(read(COMPANIONS_ROUTE_FILE), name), `${name} is the companions route's, verbatim (the same cookie, read and checked the same way)`) }
  for (const name of ['COOKIE_NAME', 'COOKIE_DOMAIN', 'COOKIE_MAX_CHARS', 'COOKIE_TOKEN_RE']) { const line = read(COMPANIONS_ROUTE_FILE).split('\n').find(l => l.startsWith(`const ${name} = `)); ok(line && text.split('\n').includes(line), `${name} is the companions route's: ${line}`) }
  match(text, /^import \{ authOptions \} from '@\/lib\/auth-options'$/m, 'the session as the companions route reads it')
  // a real cookie, from the companions route's own PATCH
  const save = async (id, env = FULL) => {
    const res = await companionsRoute(env).PATCH(new Request('http://studio.test/api/avatar/companions', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ primary_companion_id: id }) }))
    eq(res.status, 200, `Settings saves ${id} (the companions route's PATCH)`)
    const set = res.headers.get('set-cookie') || ''
    match(set, /^deckster_avatar_profiles=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+; HttpOnly; SameSite=Lax; Path=\/api\/avatar;/, '... in the HttpOnly cookie, Path=/api/avatar')
    return set.split(';')[0]
  }
  const ask = async ({ cookie = null, env = FULL, method = 'GET', route = choiceRoute } = {}) => {
    const headers = cookie ? { cookie: `theme=dark; ${cookie}; other=1` } : {}
    const res = await route(env).GET(new Request('http://studio.test/api/avatar/companion-choice', { method, headers }))
    return { status: res.status, headers: [...res.headers].map(h => h.join(': ')).join(' | '), body: await res.text() }
  }
  const ANSWER_HEADERS = 'cache-control: private, no-store | content-type: application/json'
  const chosen = id => JSON.stringify({ chosen: id !== null, primary_companion_id: id })
  const none = await ask()
  deepEq(none, { status: 200, headers: ANSWER_HEADERS, body: chosen(null) }, 'nothing saved: { chosen: false, primary_companion_id: null }')
  for (const id of ['bob', 'felix', 'maya', OWN]) {
    const cookie = await save(id)
    const got = await ask({ cookie })
    deepEq(got, { status: 200, headers: ANSWER_HEADERS, body: chosen(id) }, `${id} saved in Settings: { chosen: true, primary_companion_id: ${id} }`)
    ok(!got.body.includes(cookie.split('=')[1]) && !got.headers.includes(cookie.split('=')[1]) && !/set-cookie/i.test(got.headers), `${id}: the cookie is never echoed, no cookie is set`)
  }
  // the gap, through both real routes: Felix saved and nothing saved look the same to the companions GET, not to the choice route
  const felixCookie = await save('felix')
  const companionsGet = async cookie => (await companionsRoute(FULL).GET(new Request('http://studio.test/api/avatar/companions', { method: 'GET', headers: cookie ? { cookie } : {} }))).text()
  eq(await companionsGet(felixCookie), await companionsGet(null), 'the companions GET: Felix saved and nothing saved, the same body (the gap)')
  ok((await ask({ cookie: felixCookie })).body !== none.body, 'the choice route tells them apart')
  // an own companion counts only while the companions GET still resolves to it (the same check)
  const ownCookie = await save(OWN)
  for (const [label, reg] of [['erased', registry([[OWN, 'u1', true]])], ['no longer listed', registry([])], ["another owner's", registry([[OWN, 'u2']])]]) {
    eq((await ask({ cookie: ownCookie, env: { ...FULL, AVATAR_COMPANIONS_REGISTRY: reg } })).body, chosen(null), `the own companion ${label}: not chosen (the companions GET would fall back to Felix)`)
  }
  const ownTwoCookie = await save(OWN2)
  state.generated = { ids: [OWN2], complete: true }
  eq((await ask({ cookie: ownTwoCookie, env: { ...FULL, AVATAR_COMPANIONS_REGISTRY: registry([]) } })).body, chosen(OWN2), 'an own companion now among the generated packs: chosen (the companions GET resolves to it too)')
  state.generated = null
  // cookies that do not count
  const bobCookie = await save('bob')
  const sig = bobCookie.slice(-1) === 'A' ? 'B' : 'A'
  for (const [label, cookie, env] of [['tampered', bobCookie.slice(0, -1) + sig, FULL], ['not a token', 'deckster_avatar_profiles=x', FULL], ['signed with another key', bobCookie, { ...FULL, NEXTAUTH_SECRET: KEY + 'x' }], ['no signing key', bobCookie, { ...FULL, NEXTAUTH_SECRET: '' }]]) {
    eq((await ask({ cookie, env })).body, chosen(null), `a cookie ${label}: nothing chosen`)
  }
  state.user = 'u2'; eq((await ask({ cookie: bobCookie })).body, chosen(null), "another user's cookie: nothing chosen"); state.user = 'u1'
  // the one 404, as the companions route answers: flags off, signed out, not a read
  const REFUSE = { status: 404, headers: ANSWER_HEADERS, body: JSON.stringify({ error: 'Not found' }) }
  for (const [label, env] of [['Studio chat off', { ...FULL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'false' }], ['Studio chat unset', { ...FULL, NEXT_PUBLIC_STUDIO_CHAT_V2: undefined }], ['shell off', { ...FULL, NEXT_PUBLIC_STUDIO_V4_SHELL: 'TRUE' }],
    ['primary-companion flag off', { ...FULL, NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: undefined }], ['My companions off', { ...FULL, NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'false' }]]) {
    deepEq(await ask({ cookie: bobCookie, env }), REFUSE, `${label}: the one 404`)
  }
  state.user = null; deepEq(await ask({ cookie: bobCookie }), REFUSE, 'signed out: the one 404'); state.user = 'u1'
  state.throws = true; deepEq(await ask({ cookie: bobCookie }), REFUSE, 'a session that cannot be read: the one 404'); state.throws = false
  for (const method of ['POST', 'PATCH', 'DELETE']) deepEq(await ask({ cookie: bobCookie, method }), REFUSE, `${method}: the one 404 (GET only)`)
  // end to end: the chat's store, fed by both real routes through one fetch
  const lib = ssrLoad(LIB, ON, o), S = lib.studioCompanionStore
  for (const [cookie, want] of [[null, 'maya'], [felixCookie, 'felix'], [bobCookie, 'bob']]) {
    S.reset(); const mem = memoryStorage(); S.useStorage(() => mem)
    const fetchFn = async url => { const res = await (url === '/api/avatar/companion-choice' ? choiceRoute(FULL) : companionsRoute(FULL)).GET(new Request(`http://studio.test${url}`, { method: 'GET', headers: cookie ? { cookie } : {} })); return { status: res.status, json: () => res.json() } }
    await S.readAccount(fetchFn); S.setSession('s-e2e'); const p = new URLSearchParams(); S.handshake(p, 's-e2e')
    deepEq([S.get().id, p.get('companion_id')], [want, want], `the chat, Settings ${cookie ? 'saved ' + want : 'never chosen (the companions GET says Felix)'}: ${want}, drawn and sent`)
  }
  S.reset()
}

markerSuite()
libSuite()
await storeSuite()
await hookSuite()
partsSuite()
wireSuite()
pillSuite()
callBackgroundSuite()
await settingsSuite()
await routeSuite()
cssSuite()

// ================================================================ 9. mutants: each load-bearing line, changed, is caught
const killedBy = async (suite, overrides) => { counting = false; try { await suite(overrides); return false } catch { return true } finally { counting = true; delete globalThis.window; delete globalThis.document } }
let killed = 0
const mutants = [
  [LIB, "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 !== 'false'", 'the switch read loosely', libSuite],
  [LIB, "process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && ", '', 'the switch counts outside the Studio shell', libSuite],
  [LIB, 'name.length <= COMPANION_NAME_MAX', 'name.length <= 400', 'a 41-character name sent', libSuite],
  [LIB, "if (had && (!replace || (had.id === clean.id && had.name === clean.name))) return false", "if (had && had.id === clean.id && had.name === clean.name) return false", 'a Settings change rewrites an open conversation', libSuite],
  [LIB, 'while (file.order.length > COMPANION_LOCK_MAX)', 'while (file.order.length > 100000)', 'the locks grow without end', libSuite],
  [LIB, 'const locked = input.echo ? { lock: input.echo', 'const locked = input.lock ? { lock: input.lock, from: \'lock\' as const } : input.echo ? { lock: input.echo', "the device's lock wins over Director's", libSuite],
  [LIB, "if (status === 404) return { settled: true, choice: null, owned: [] }", 'if (status === 404) return ACCOUNT_UNREAD', 'a 404 never settles (no lock, no handshake)', libSuite],
  [LIB, "if (status === 404) return { settled: true, choice: null, owned: [] }", '', 'any status read as an answer', libSuite],
  [LIB, '!isOwnCompanion(lock.id) || !input.account.settled || input.account.owned.includes(lock.id)', 'true', "an own companion the account lost is still drawn", libSuite],
  [LIB, "params.set('companion_id', wire.companion_id); params.set('companion_name', wire.companion_name)", "params.set('companion_id', wire.companion_id)", 'the name not sent', storeSuite],
  [LIB, 'if (!account.settled) return null', '', 'a conversation locked before the account answers', storeSuite],
  [LIB, 'writeCompanionLock(storageOf(), id, lock, true)', 'writeCompanionLock(storageOf(), id, lock)', "Director's echo does not become the lock", storeSuite],
  [LIB, "{ method: 'GET', credentials: 'same-origin', cache: 'no-store' }", "{ method: 'GET' }", 'a cached read', storeSuite],
  [LIB, 'if (reading) return reading', '', 'two reads at once', storeSuite],
  [LIB, 'busyHint: `${name} is working.', 'busyHint: `Maya is working.', 'the busy line always says Maya', libSuite],
  [LIB, 'mic: `Talk to ${name}`', 'mic: `Talk to Maya`', 'the microphone always talks to Maya', partsSuite],
  [HOOK, 'if (typeof window !== "undefined" && studioCompanionOn()) void', 'if (typeof window !== "undefined") void', 'the account asked for with the switch off', hookSuite],
  [HOOK, '() => (hydrated && studioCompanionOn() ? studioCompanionStore.get() : MAYA)', '() => studioCompanionStore.get()', 'the first draw not the server\'s (hydration)', hookSuite],
  [HOOK, 'useEffect(() => { if (on) studioCompanionStore.setSession(sessionKey ?? null) }, [on, sessionKey])', 'useEffect(() => {}, [on, sessionKey])', 'the conversation never told to the store', hookSuite],
  [HOOK, 'root.setAttribute("data-studio-chat-v2-companion", companion.id)', 'root.setAttribute("data-studio-chat-v2-companion", "maya")', 'the root mark always Maya', hookSuite],
  [HOOK, 'return on ? companion : null', 'return companion', 'the call takes over with the switch off', hookSuite],
  [HOOK, 'if (!studioCompanionOn()) return\n', '', 'the parts follow the store with the switch off', hookSuite],
  [HEADER, 'const CHAT_V2_WORDS = { ...CHAT_V2_MAYA_WORDS, ...companionWords(companion.name) }, CHAT_V2_MAYA_PHOTO = companion.photo,', 'const CHAT_V2_WORDS = CHAT_V2_MAYA_WORDS, CHAT_V2_MAYA_PHOTO = companion.photo,', 'the header words stay Maya\'s', partsSuite],
  [HEADER, ', CHAT_V2_MAYA_PHOTO = companion.photo, chatV2Header', ', chatV2Header', 'the header photo stays Maya\'s', partsSuite],
  [HEADER, 'return { ...head, line: companionLine(head.line, CHAT_V2_MAYA_WORDS.withCompanion, companion.name) }', 'return head', 'the header line says "with Maya"', partsSuite],
  [HEADER, ' title={CHAT_V2_WORDS.tip}>', '>', 'no tooltip', partsSuite],
  [THREAD, "const W = { ...CHAT_V2_THREAD_WORDS, maya: useStudioCompanion().name }", 'const W = CHAT_V2_THREAD_WORDS', 'the thread\'s speaker stays Maya', partsSuite],
  [THREAD, 'const CHAT_V2_MAYA_PHOTO = useStudioCompanion().photo', "const CHAT_V2_MAYA_PHOTO = '/companions/maya/icon-96.webp'", 'the thread\'s photo stays Maya\'s', partsSuite],
  [WELCOME, '<img src={useStudioCompanion().photo} alt="" width={44}', '<img src={"/companions/maya/icon-96.webp"} alt="" width={44}', 'the welcome photo stays Maya\'s', partsSuite],
  [WELCOME, '  if (text === MID_D_WORDS.busyHint) return', '  if (false) return', 'the busy line stays Maya\'s', partsSuite],
  [WELCOME, '<p data-studio-chat-v2-welcome-hint="true" aria-live="polite"><ChatV2CompanionBusyHint /></p>', '<ChatV2CompanionBusyHint />', 'the busy line outside the hint\'s live region', partsSuite],
  [NOTES, '<span>{companion.name}</span>', '<span>Maya</span>', 'the notes line stays Maya', partsSuite],
  [NOTES, ', CHAT_V2_MAYA_PHOTO = companion.photo // CHAT-V2-FIX-K', ' // CHAT-V2-FIX-K', 'the notes photo stays Maya\'s', partsSuite],
  [BOX, '...companionWords(useStudioCompanion().name) }', '}', 'the microphone stays Maya\'s', partsSuite],
  [WS, 'if (studioCompanionOn()) studioCompanionStore.handshake(', 'studioCompanionStore.handshake(', 'the handshake carries the companion with the switch off', wireSuite],
  [WS, "if (studioCompanionOn() && parsedMessage.type === 'sync_response' && parsedMessage.session_id === socketSessionId) studioCompanionStore.echo(", "if (studioCompanionOn() && parsedMessage.type === 'sync_response') studioCompanionStore.echo(", "another conversation's echo taken", wireSuite],
  [CALL, 'if (chatV2Companion && companion !== chatV2Companion.id) setCompanion(chatV2Companion.id)', 'if (chatV2Companion && !companion) setCompanion(chatV2Companion.id)', "the call keeps this device's pick", wireSuite],
  [CALL, '{ choices: [chatV2Companion.id],', '{', 'the call offers the whole cast', wireSuite],
  [CALL, 'onChooseCompanion: () => {} } : {}),', 'onChooseCompanion: () => {}, cc: undefined } : {}),', 'the call menu (and its background) dropped under the switch', callBackgroundSuite],
  [PROFILE, "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya' : 'felix'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'felix' : 'felix'", "Settings' default stays Felix", settingsSuite],
  [PROFILE, "process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya'", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'maya'", 'Maya outside the Studio shell', settingsSuite],
  [HEADER, 'import "./studio-chat-v2-companion.css" // CHAT-V2-FIX-K', 'import "./studio-chat-v2-companion.css"', 'an unmarked line', markerSuite],
  [REGISTRY, "  (await import('./studio-chat-v2-fix-k-strip.mjs')).stripChatV2FixK,", "  // (await import('./studio-chat-v2-fix-k-strip.mjs')).stripChatV2FixK,", 'the strip not registered', markerSuite],
  [LIB, 'json.chosen === true && ', '', 'chosen not read (a Felix that was never chosen is drawn)', libSuite],
  [LIB, 'if (status === 404) return { answered: true, id: null }', 'if (status === 404) return { answered: false, id: null }', "the choice route's 404 never settles", libSuite],
  [LIB, 'const primary: unknown = named ? choice!.id : undefined', 'const primary: unknown = json.primary_companion_id', "the companions GET's Felix taken (the gap reopened)", libSuite],
  [LIB, "if (named && !choice?.answered) return ACCOUNT_UNREAD // CHAT-V2-FIX-K", "if (named && !choice) return ACCOUNT_UNREAD // CHAT-V2-FIX-K", 'a failed choice read taken as "nothing chosen" (Maya locked)', storeSuite],
  [LIB, "if (isRecord(body) && own(body, 'primary_companion_id')) {", 'if (false) {', 'the choice route never asked', storeSuite],
  [VLIB, 'return { name: known.name, photo: known.photo }', 'return { name: CHAT_V2_WORDS.companion, photo: CHAT_V2_MAYA_PHOTO }', 'the pill always says Maya', pillSuite],
  [VLIB, "if (studioCompanionOn()) { const known", "if (true) { const known", 'the pill follows the store with the switch off', pillSuite],
  [ROUTE, 'if (!studioChatV2On(process.env) || !primaryCompanionOn(process.env)) return refuse()', 'if (!primaryCompanionOn(process.env)) return refuse()', 'the route answers with the Studio chat off', routeSuite],
  [ROUTE, 'if (userId === null) return refuse()', '', 'the route answers a signed-out caller', routeSuite],
  [ROUTE, 'if (STOCK_COMPANION_IDS.includes(primary)) return choiceResponse(primary)', 'return choiceResponse(primary)', "an own companion counted without the companions GET's check", routeSuite],
  [ROUTE, "return choiceResponse(body?.primary_companion_id === primary ? primary : null)", 'return choiceResponse(primary)', 'an erased own companion counted', routeSuite],
  [ROUTE, "|| record.uid !== userId) return null", ') return null', "another user's cookie read", routeSuite],
  [ROUTE, 'chosen: chosen !== null', 'chosen: true', 'always "chosen"', routeSuite],
  [ROUTE, "if (method !== 'GET' && method !== 'HEAD') return refuse()", '', 'other methods answered', routeSuite],
  [MENU, "? 'Call background' : 'Change companion'", "? 'Change companion' : 'Change companion'", 'the menu still says "Change companion"', callBackgroundSuite],
  [MENU, "process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'Call", "process.env.NEXT_PUBLIC_STUDIO_CHAT_V2 === 'true' ? 'Call", '"Call background" outside the Studio shell', callBackgroundSuite],
  [KSTRIP, ".replace(/^.*import\\('\\.\\/studio-chat-v2-fix-[a-z]-strip\\.mjs'\\).*\\/\\/ LATER-CHANGE: DECK-1, PK-2012-P slice [A-Z]\\b.*\\n/gm, '')", '', "K's strip (slice M's line) leaves the PK-2012-P registry lines in", markerSuite],
]
for (const [file, from, to, name, suite] of mutants) {
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(await killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
const cssMutants = [
  ['[data-studio-chat-v2-companion] [data-studio-voice-character],', '[data-studio-voice-character],', 'an unscoped selector'],
  ['[data-studio-chat-v2-companion] .studio-voice-cc-companions,\n', '', 'the menu still lists the companions'],
  ['display: none !important;', 'opacity: .4;', 'the switch still drawn'],
  ['var(--cv2-companion-photo, url("/companions/maya/icon-64.webp"))', 'url("/companions/maya/icon-64.webp")', 'older messages keep Maya\'s photo'],
  ['.studio-voice-cc-section:has(> .studio-voice-cc-voices)', '.studio-voice-cc-section', 'the background section hidden with the voices'],
  ['.studio-voice-cc-companions,\n', '.studio-voice-cc-companions,\n[data-studio-chat-v2-companion] .studio-voice-cc-rooms,\n', 'the backgrounds hidden'],
]
const css = read(CSS)
for (const [from, to, name] of cssMutants) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(await killedBy(cssSuite, css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2 fix K: ok (${checks} checks, ${killed} mutants caught)`)
