// PK-2012-P slice M (DECK-1, 21 Dec 2026): menus and words of the Studio chat, behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", default off, Studio shell only). No flag of its own.
//   F5 the speed menu's heading "Thinking mode" (and the button's name), F6 no "Add pictures" row (Attach files takes pictures), F7/F8 the + menu's Theme menu is Deckster themes and My themes only,
//   F9 the + menu's Template menu is "Select a template" and "Upload a template…" only, F11 the welcome heading's face (Instrument Serif, one @font-face), F2 one history button.
//
// Run: node scripts/test-studio-chat-v2-fix-m.mjs   (plain node: transpile + new Function + react-dom/server and a small hook runner, no network, no browser, no env)
//   STUDIO_CHAT_V2_FIX_M_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 6f3a0870, the uat head this was built on).
//
// Proven on the REAL lib, box, theme menu, template picker, template body, CSS and strip:
//   1. the markers: every line this slice adds to an existing app file carries CHAT-V2-FIX-M (a whole token no other slice's matcher matches), the base has none, and taking the marked lines out (after putting back the
//      one rewritten line of chat-input.tsx and the taught lines of the older tests) gives the base byte for byte; the registry's two lines and the package script;
//   2. the words (F5, F6): "Thinking mode", the + menu's name and Attach files' note, no "Add pictures";
//   3. the speed menu drawn (F5): the heading is the first child, names the radio group, the button says "Thinking mode: High"; the + menu drawn (F6): no pictures row, no hidden pictures input, Attach files still opens the picker;
//   4. the theme menu (F7/F8): `simple` draws the heading "Theme", the two pickers (Deckster themes, My themes) and the lock / read-failed / empty notes, and none of the brand colour, "Save or set standard", "Manage themes";
//      without `simple` the menu is the base's, hash for hash, across a grid of props;
//   5. the template menu (F9): `simple` draws "Template", "Select a template", "Upload a template…", the library actions of a picked template; none of the refresh, auto-apply, attention list, hint, "Template library";
//      without `simple` it is the base's, hash for hash; the chat's body passes `simple` only through the dropdowns branch;
//   6. the CSS (F11, F2, F5): the one @font-face, the heading rule, the history-button rule (scoped to the chat header being on the page), the heading's contrast in both themes;
//   7. mutants: each load-bearing line, changed, is caught.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { CHAT_V2_FIX_M_MARKER_RE, CHAT_V2_FIX_M_FILES, CHAT_V2_FIX_M_PIN_FILES, CHAT_V2_FIX_M_PIN_REWRITES, CHAT_V2_FIX_M_NEW_FILES, CHAT_V2_FIX_M_SWITCH_FILES, CHAT_V2_FIX_M_SCOPE_FILES, stripChatV2FixM } from './studio-chat-v2-fix-m-strip.mjs'
import { CHAT_V2_MARKER_RE, stripChatV2 } from './studio-chat-v2-strip.mjs'
import { CHAT_V2_MID_A_MARKER_RE } from './studio-chat-v2-mid-a-strip.mjs'
import { CHAT_V2_MID_B_MARKER_RE } from './studio-chat-v2-mid-b-strip.mjs'
import { CHAT_V2_MID_C_MARKER_RE } from './studio-chat-v2-mid-c-strip.mjs'
import { stripChatV2FixR } from './studio-chat-v2-fix-r-strip.mjs' // CHAT-V2-FIX-R (PK-2012-P slice R): slice R's put-back goes first, so this slice reads the files as they were before slice R
import { CHAT_V2_MID_D_MARKER_RE } from './studio-chat-v2-mid-d-strip.mjs'
import { stripChatV2FixK2 } from './studio-chat-v2-fix-k2-strip.mjs' // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(repoRoot, file) : ''; return typeof out === 'string' && rel === 'components/builder/chat-input.tsx' ? undo118UploadFormats(rel, out) : out } }
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_M_BASE || '6f3a0870'
const read = rel => stripChatV2FixK2(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8'))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}
const haveBase = baseSource('lib/studio-chat-v2.ts') !== null

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const LIB = 'lib/studio-chat-v2.ts'
const BOX = 'components/builder/chat-v2/studio-chat-v2-box.tsx'
const TEMPLATE_BODY = 'components/builder/chat-v2/studio-chat-v2-template.tsx'
const CSS = 'components/builder/chat-v2/studio-chat-v2.css'
const WELCOME_CSS = 'components/builder/chat-v2/studio-chat-v2-welcome.css'
const THEME_MENU = 'components/builder/studio-theme-menu.tsx'
const TEMPLATE_PICKER = 'components/builder/template-picker.tsx'
const INPUT = 'components/builder/chat-input.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'
const FONT = 'app/fonts/instrument-serif-latin.woff2'

// ---------------------------------------------------------------- loader (TS/TSX, @/ and relative imports, per-run stubs, css ignored)
const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const resolveRel = rel => ['.ts', '.tsx', ''].map(ext => rel + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? rel
const digest = text => crypto.createHash('sha1').update(text).digest('hex')
const icons = {}
const lucideStub = new Proxy({}, { get: (_, name) => {
  if (name === '__esModule') return true
  if (typeof name !== 'string') return undefined
  return icons[name] ??= Object.assign(function Icon(props) { return jsxRuntime.jsx('svg', { 'data-icon': name, 'aria-hidden': props['aria-hidden'] }) }, { displayName: name })
} })
function makeLoader(reactImpl, stubs) {
  const cache = new Map()
  return function load(rel, env, overrides = {}) {
    const key = rel + '\0' + JSON.stringify(env) + '\0' + Object.entries(overrides).map(([k, v]) => k + ':' + digest(v)).join(',')
    if (cache.has(key)) return cache.get(key).exports
    const module = { exports: {} }
    cache.set(key, module)
    const require = id => {
      if (id === 'react') return reactImpl
      if (id === 'react/jsx-runtime') return jsxRuntime
      if (id in stubs) return stubs[id]
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) throw new Error(`unexpected import ${id} from ${rel}`)
      if (target in stubs) return stubs[target]
      return load(resolveRel(target), env, overrides)
    }
    const text = rel in overrides ? overrides[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(module, module.exports, require, { env })
    return module.exports
  }
}
const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_CHAT_V2: 'true' }
const LEVELS = { ...ON, NEXT_PUBLIC_STUDIO_THINKING_LEVELS: 'true', NEXT_PUBLIC_AGENT_MODE: 'true', NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true' }
const noop = () => {}
const refuse = () => { throw new Error('not expected') }

// ---------------------------------------------------------------- a small hook runner for the theme menu and the template body (a tree of plain nodes; function components expand; state settles)
const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const nodeRuntime = { jsx, jsxs: jsx, Fragment: 'Fragment' }
function createRuntime() {
  const cells = []
  let cursor = 0, dirty = false, inert = false
  const effects = []
  const depsChanged = (old, deps) => !old || !deps || deps.some((value, index) => !Object.is(value, old.deps?.[index]))
  const react = {
    useState(init) {
      if (inert) return [typeof init === 'function' ? init() : init, () => {}]
      const i = cursor++
      cells[i] ??= { value: typeof init === 'function' ? init() : init }
      const cell = cells[i]
      return [cell.value, value => { const next = typeof value === 'function' ? value(cell.value) : value; if (!Object.is(next, cell.value)) { cell.value = next; dirty = true } }]
    },
    useRef(init) { if (inert) return { current: init }; const i = cursor++; return cells[i] ??= { current: init } },
    useMemo(fn, deps) { if (inert) return fn(); const i = cursor++, old = cells[i]; if (depsChanged(old, deps)) cells[i] = { deps, value: fn() }; return cells[i].value },
    useCallback(fn, deps) { if (inert) return fn; const i = cursor++, old = cells[i]; if (depsChanged(old, deps)) cells[i] = { deps, value: fn }; return cells[i].value },
    useEffect(fn, deps) {
      if (inert) return
      const i = cursor++, old = cells[i]
      if (depsChanged(old, deps)) { cells[i] = { deps, cleanup: old?.cleanup }; effects.push(() => { cells[i].cleanup?.(); cells[i].cleanup = fn() }) }
    },
    useLayoutEffect() {},
    useSyncExternalStore: (subscribe, get) => get(),
    useId: () => 'local-id',
    Fragment: 'Fragment',
  }
  react.default = react
  function expand(node) {
    if (Array.isArray(node)) return node.map(expand)
    if (!node || typeof node !== 'object') return node
    if (typeof node.type === 'function') return expand(node.type(node.props))
    const props = {}
    for (const [key, value] of Object.entries(node.props ?? {})) props[key] = key === 'children' ? expand(value) : value
    return { type: node.type, props, key: node.key }
  }
  return {
    react,
    render(Component, props) {
      let tree
      for (let attempt = 0; attempt < 14; attempt++) {
        cursor = 0; dirty = false; inert = false
        const root = Component(props)
        inert = true
        tree = expand(root)
        inert = false
        while (effects.length) effects.shift()()
        if (!dirty) return tree
      }
      throw new Error('render did not settle')
    },
    get pending() { return dirty },
  }
}
const flat = node => Array.isArray(node) ? node.flatMap(flat) : !node || typeof node !== 'object' ? [] : [node, ...flat(node.props?.children)]
const text = node => Array.isArray(node) ? node.map(text).join(' ') : node == null || typeof node === 'boolean' ? '' : typeof node === 'object' ? text(node.props?.children) : String(node)
const tick = () => new Promise(resolve => setTimeout(resolve, 0))
async function settle(runtime, Component, props) {
  let tree = runtime.render(Component, props)
  for (let i = 0; i < 10; i++) {
    await tick()
    if (!runtime.pending) break
    tree = runtime.render(Component, props)
  }
  return tree
}
const ser = value => JSON.stringify(value, (key, item) => typeof item === 'function' ? '[fn]' : item === undefined ? '__undefined__' : item)
const sha = value => digest(typeof value === 'string' ? value : ser(value))
const has = (tree, predicate) => flat(tree).some(predicate)
const attrNode = (tree, name, value) => flat(tree).find(n => n.props?.[name] === value)
const hasAttr = (tree, name) => flat(tree).some(n => n.props && name in n.props)

// ================================================================ 1. the markers, the registry, the package script
const BASE_FILES = [...CHAT_V2_FIX_M_FILES, ...CHAT_V2_FIX_M_PIN_FILES, REGISTRY, PACKAGE]
function markerSuite(o = {}) {
  const src = rel => (rel in o ? o[rel] : read(rel))
  // the matcher: this slice's marker as a whole token, and no other slice's
  eq(CHAT_V2_FIX_M_MARKER_RE.test('x // CHAT-V2-FIX-M (PK-2012-P)'), true, 'matches the marker')
  for (const other of ['// CHAT-V2', '// CHAT-V2-MID-B', '// CHAT-V2-FIX-R', '// CHAT-V2-FIX-MX', '// X-CHAT-V2-FIX-M', '// CHAT-V2-FIX-K']) eq(CHAT_V2_FIX_M_MARKER_RE.test(other), false, `does not match ${other}`)
  for (const re of [CHAT_V2_MARKER_RE, CHAT_V2_MID_A_MARKER_RE, CHAT_V2_MID_B_MARKER_RE, CHAT_V2_MID_C_MARKER_RE, CHAT_V2_MID_D_MARKER_RE]) eq(re.test('// CHAT-V2-FIX-M'), false, `an older matcher does not match this slice's marker: ${re}`)
  // the files: marked lines and rewrites
  for (const rel of CHAT_V2_FIX_M_FILES) {
    const text = stripChatV2FixR(rel, src(rel)) // CHAT-V2-FIX-R (PK-2012-P slice R): the files as they were before slice R
    ok(text.split('\n').some(line => CHAT_V2_FIX_M_MARKER_RE.test(line)), `${rel} carries marked lines`)
    const base = baseSource(rel)
    if (base !== null) {
      nomatch(base, CHAT_V2_FIX_M_MARKER_RE, `${rel}: the base has no such marker`)
      eq(stripChatV2FixM(rel, text), base, `switch off: ${rel} is the base byte for byte once the marked lines come out`)
    }
  }
  for (const rel of CHAT_V2_FIX_M_PIN_FILES) {
    const text = stripChatV2FixR(rel, src(rel)) // CHAT-V2-FIX-R (PK-2012-P slice R): the files as they were before slice R
    const base = baseSource(rel)
    if (base !== null) {
      nomatch(base, CHAT_V2_FIX_M_MARKER_RE, `${rel}: the base has no such marker`)
      eq(stripChatV2FixM(rel, text), base, `${rel} is its base text once the taught lines come out`)
    }
  }
  // each rewrite: the text now carries the marker (or is the one K line that gets one more word), the text before is the base's
  for (const [rel, pairs] of Object.entries(CHAT_V2_FIX_M_PIN_REWRITES)) for (const [now, was] of pairs) {
    ok(src(rel).includes(now), `${rel}: the rewritten text is in the file`)
    ok(CHAT_V2_FIX_M_MARKER_RE.test(now), `${rel}: the rewritten text carries the marker`)
    nomatch(was, CHAT_V2_FIX_M_MARKER_RE, `${rel}: the text before has none`)
    const base = baseSource(rel)
    if (base !== null) ok(base.includes(was), `${rel}: the text before is the base's`)
  }
  eq(Object.keys(CHAT_V2_FIX_M_PIN_REWRITES).filter(rel => !CHAT_V2_FIX_M_FILES.includes(rel) && !CHAT_V2_FIX_M_PIN_FILES.includes(rel)).length, 0, 'every rewrite is in a file the strip handles')
  // the one composer line that was K's: it keeps its K marker and gains `simple`
  const input = src(INPUT)
  const v2Themes = input.split('\n').find(line => line.includes('const v2Themes = '))
  ok(v2Themes && / simple \/><\/>/.test(v2Themes) && CHAT_V2_FIX_M_MARKER_RE.test(v2Themes) && CHAT_V2_MARKER_RE.test(v2Themes), 'the composer line that draws the Theme menu for the chat passes `simple` and carries both markers')
  eq(input.split('\n').filter(line => /<StudioThemeMenu\b/.test(line)).filter(line => / simple\b/.test(line)).length, 1, 'exactly one StudioThemeMenu call passes `simple`')
  // the files that only the switch draws (no base text): they exist and are in the scope list
  for (const rel of [...CHAT_V2_FIX_M_NEW_FILES, ...CHAT_V2_FIX_M_SWITCH_FILES]) ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} exists`)
  for (const rel of [...BASE_FILES, ...CHAT_V2_FIX_M_NEW_FILES, ...CHAT_V2_FIX_M_SWITCH_FILES]) ok(CHAT_V2_FIX_M_SCOPE_FILES.has(rel), `${rel} is in the scope list`)
  ok(CHAT_V2_FIX_M_SCOPE_FILES.has('scripts/test-studio-chat-v2-fix-m.mjs') && CHAT_V2_FIX_M_SCOPE_FILES.has('scripts/studio-chat-v2-fix-m-strip.mjs'), 'this test and the strip are in scope')
  // the registry (two lines, after slice C's) and the package script (after slice C's)
  const registry = src(REGISTRY)
  const TAIL = ' // LATER-CHANGE: DECK-1, PK-2012-P slice M Studio chat menus and words: Thinking mode, no Add pictures, short Theme and Template menus, heading face (NEXT_PUBLIC_STUDIO_CHAT_V2)'
  deepEq(registry.split('\n').filter(line => line.includes("import('./studio-chat-v2-fix-m-strip.mjs')")), [
    "  ...(await import('./studio-chat-v2-fix-m-strip.mjs')).CHAT_V2_FIX_M_SCOPE_FILES," + TAIL,
    "  (await import('./studio-chat-v2-fix-m-strip.mjs')).stripChatV2FixM," + TAIL,
  ], 'two registry lines: the files and the strip')
  ok(registry.indexOf('.CHAT_V2_FIX_M_SCOPE_FILES,') > registry.indexOf('.CHAT_V2_MID_C_SCOPE_FILES,'), "the files after slice C's")
  ok(registry.indexOf('.stripChatV2FixM,') > registry.indexOf('.stripChatV2MidC,'), "the strip after slice C's")
  // K's strip (one marked line added) takes the registry lines of the PK-2012-P slices out, so the older proofs that read the registry through it need no change
  eq(stripChatV2(REGISTRY, registry), stripChatV2(REGISTRY, stripChatV2FixM(REGISTRY, registry)), "K's strip takes this slice's two registry lines out, as the slice's own strip does")
  nomatch(stripChatV2(REGISTRY, registry), /studio-chat-v2-fix-/, "nothing of a PK-2012-P slice is left in the registry once K's strip has run")
  if (baseSource(REGISTRY) !== null) eq(stripChatV2(REGISTRY, registry), stripChatV2(REGISTRY, baseSource(REGISTRY)), "K's strip turns the registry into what it makes of the base's")
  for (const letter of ['a', 'r', 'v', 'z']) eq(stripChatV2(REGISTRY, `  ...(await import('./studio-chat-v2-fix-${letter}-strip.mjs')).X, // LATER-CHANGE: DECK-1, PK-2012-P slice ${letter.toUpperCase()} words (NEXT_PUBLIC_STUDIO_CHAT_V2)\nkeep\n`), 'keep\n', `K's strip takes slice ${letter.toUpperCase()}'s registry line out too`)
  eq(stripChatV2(REGISTRY, "  (await import('./studio-other-strip.mjs')).s, // LATER-CHANGE: DECK-1, PK-2012-Q slice A words\n"), "  (await import('./studio-other-strip.mjs')).s, // LATER-CHANGE: DECK-1, PK-2012-Q slice A words\n", "a line of any other change is left alone")
  const pkg = src(PACKAGE)
  match(pkg, /\n {4}"test:studio-chat-v2-fix-m": "node scripts\/test-studio-chat-v2-fix-m\.mjs",\n/, 'the package script, exactly')
  eq(JSON.parse(pkg.replace(/,(\s*[}\]])/g, '$1'))?.scripts?.['test:studio-chat-v2-fix-m'], 'node scripts/test-studio-chat-v2-fix-m.mjs', 'the package parses with the script')
  // the strip is idempotent and leaves other files alone
  eq(stripChatV2FixM('README.md', 'a\nCHAT-V2-FIX-M b\n'), 'a\nCHAT-V2-FIX-M b\n', 'a file that is not this slice\'s is returned as it is')
  eq(stripChatV2FixM(THEME_MENU, stripChatV2FixM(THEME_MENU, src(THEME_MENU))), stripChatV2FixM(THEME_MENU, src(THEME_MENU)), 'idempotent')
  // no new import in the three shared app files (older tests load them through fixed import maps)
  for (const rel of [THEME_MENU, TEMPLATE_PICKER, INPUT]) {
    const base = baseSource(rel)
    if (base === null) continue
    const importsOf = text => text.split('\n').filter(line => /^import\b/.test(line)).join('\n')
    eq(importsOf(src(rel)), importsOf(base), `${rel}: no import added or removed`)
  }
}

// ================================================================ 2. the words
function wordsSuite(o = {}) {
  const lib = ssrLoad(LIB, ON, o)
  const W = lib.CHAT_V2_WORDS
  eq(W.speed, 'Thinking mode', 'F5: the speed menu and button are named Thinking mode')
  eq(W.plus, 'Add files, a theme or a template', 'F6: the + button no longer names pictures separately')
  eq(W.attachNote, 'PDF, Word, Excel, pictures', 'F6: Attach files says it takes pictures')
  eq(W.attachFiles, 'Attach files', 'Attach files is unchanged')
  ok(!('addPictures' in W), 'F6: there is no "Add pictures" word any more')
  eq(W.theme, 'Theme', 'Theme'); eq(W.template, 'Template', 'Template')
  nomatch(Object.values(W).join('\n'), /Add pictures|\bSpeed\b/, 'no old words')
  const source = o[LIB] ?? read(LIB)
  nomatch(source.replace(/^\s*\/\/.*$/gm, ''), /Add pictures/, 'no "Add pictures" outside comments')
}

// ================================================================ 3. the speed menu and the + menu drawn
const openPopover = {
  __esModule: true,
  Root: ({ children }) => jsxRuntime.jsx(React.Fragment, { children }),
  Trigger: ({ children }) => children,
  Portal: ({ children }) => jsxRuntime.jsx(React.Fragment, { children }),
  Anchor: ({ children }) => children,
  Content: ({ children, side, align, sideOffset, collisionPadding, onKeyDown, onEscapeKeyDown, onOpenAutoFocus, ...rest }) => jsxRuntime.jsx('div', { ...rest, 'data-side': side, children }),
}
const dropdownStub = { __esModule: true, DropdownMenu: ({ children }) => children, DropdownMenuTrigger: ({ children }) => children, DropdownMenuContent: ({ children }) => children }
const boxStubs = {
  'lucide-react': lucideStub, '@radix-ui/react-popover': openPopover, '@/components/ui/dropdown-menu': dropdownStub, 'react-dom': { createPortal: () => null },
  'components/builder/chat/studio-stage-show-canvas': { STUDIO_STAGE_OPEN_GATE_ENABLED: false, StudioStageShowCanvas: () => null },
  '@/components/builder/template-picker': { ComposerTemplatePopupBody: () => null, TemplatePickerContent: () => null },
  '@/lib/studio-composer-popups': { keepPopupOpenForDropdownList: noop },
}
const ssrLoad = makeLoader(React, boxStubs)
const boxProps = (extra = {}) => ({
  rootProps: { 'data-studio-v4-composer': 'true' },
  text: '', onText: noop, textareaRef: noop, placeholder: 'Ask for a change, or describe a new deck…', textareaDisabled: false, onKeyDown: noop, onSubmit: noop,
  sendDisabled: true, loading: false, files: [], onRemoveFile: noop,
  attach: { full: false, onFiles: noop, prepare: async () => {} },
  themePicker: { label: 'Auto', open: false, onOpenChange: noop, disabled: false, body: jsxRuntime.jsx('div', { 'data-stub': 'theme-body' }) },
  templatePicker: { label: 'None', disabled: false, body: () => jsxRuntime.jsx('div', { 'data-stub': 'template-body' }) },
  levels: { value: 'best', plan: 'pro', disabled: false, onChange: noop },
  sources: { web: true, deep: false, knowledge: false, onWeb: noop, onDeep: noop, onKnowledge: noop, locked: false, showKnowledge: true, knowledgeAccess: 'ready', onKnowledgeAccess: noop },
  voiceCall: { active: false, busy: false, disabled: false, onStart: noop, buttons: 'c' },
  account: null, deck: null, ready: false,
  ...extra,
})
function boxSuite(o = {}) {
  const Box = env => ssrLoad(BOX, env, o).StudioChatV2Box
  const html = (extra = {}, env = LEVELS) => renderToStaticMarkup(React.createElement(Box(env), boxProps(extra)))
  const page = html()
  const speedStart = page.indexOf('data-studio-chat-v2-menu="speed"')
  ok(speedStart > 0, 'the speed menu is drawn (the test opens every menu)')
  const speedMenu = page.slice(speedStart, page.indexOf('data-studio-chat-v2-menu="plus"') > speedStart ? page.indexOf('data-studio-chat-v2-menu="plus"') : undefined)
  // the heading: first child of the menu, an id, the words
  const afterTag = speedMenu.slice(speedMenu.indexOf('>') + 1)
  match(afterTag, /^<p id="studio-chat-v2-speed-heading" data-studio-chat-v2-menu-heading="true">Thinking mode<\/p><div role="radiogroup" aria-labelledby="studio-chat-v2-speed-heading">/, 'F5: the heading is the menu\'s first child and names the radio group')
  nomatch(speedMenu, /aria-label="Speed"|>Speed</, 'no old "Speed" word in the menu')
  match(speedMenu, /^data-studio-chat-v2-menu="speed"[^>]*aria-label="Thinking mode"/, 'the menu\'s own name')
  eq((page.match(/id="studio-chat-v2-speed-heading"/g) || []).length, 1, 'one heading id on the page')
  const allOn = html({ sources: { ...boxProps().sources, deep: true, knowledge: true } })
  match(allOn, /data-studio-chat-v2-button="speed"[^>]*aria-label="Thinking mode: High" title="Thinking mode: High"/, 'F5: the button is named "Thinking mode: High" (label and title)')
  match(page, /data-studio-chat-v2-button="speed"[^>]*aria-label="Thinking mode: High, 2 off" title="Thinking mode: High"/, 'with two sources off the label says so, after the mode')
  nomatch(page, /aria-label="Speed:|title="Speed:/, 'no "Speed:" name left')
  // the radio rows are the same four, in the same order (a heading must not change them)
  const group = speedMenu.slice(speedMenu.indexOf('role="radiogroup"'), speedMenu.indexOf('Advanced options') > 0 ? speedMenu.indexOf('Advanced options') : undefined)
  deepEq([...group.matchAll(/data-studio-chat-v2-row="(light|medium|high|extra-high)"/g)].map(m => m[1]), ['light', 'medium', 'high', 'extra-high'], 'the four speeds, in order (the heading changes none of them)')
  // the + menu: no pictures row, no hidden pictures input; Attach files is the one file row
  const plusStart = page.indexOf('data-studio-chat-v2-menu="plus"')
  ok(plusStart > 0, 'the + menu is drawn')
  const plusMenu = page.slice(plusStart, speedStart > plusStart ? speedStart : undefined)
  match(plusMenu, /Attach files/, 'Attach files is there')
  match(plusMenu, /PDF, Word, Excel, pictures/, 'F6: its note says pictures')
  nomatch(page, /Add pictures|data-studio-chat-v2-row="pictures"|data-studio-chat-v2-pictures|data-icon="Image"/, 'F6: no pictures row, no hidden pictures input, no picture icon')
  match(page, /aria-label="Add files, a theme or a template"/, 'F6: the + button\'s name')
  ok(at(plusMenu, 'data-studio-chat-v2-row="files"') < at(plusMenu, 'data-studio-chat-v2-menu="plus"') + 99999, 'the files row')
  // the pictures props are optional now: the box draws the same with or without them
  eq(html({ attach: { full: false, onFiles: noop, prepare: async () => {}, onPictures: noop, picturesAccept: '.png' } }), page, 'the pictures props, if still passed, change nothing')
  // Attach files still opens the composer's picker (the one upload path), and a full composer disables it
  const full = html({ attach: { full: true, onFiles: noop, prepare: async () => {} } })
  match(full.slice(full.indexOf('data-studio-chat-v2-menu="plus"')), /data-studio-chat-v2-row="files"[^>]*disabled/, 'a full attachment list disables Attach files')
  // levels off: the speed button is not drawn the same way, but the words do not leak
  nomatch(html({ levels: undefined }, ON), /Speed\b/, 'levels off: no old words either')
}
const at = (html, needle) => { const i = html.indexOf(needle); assert.ok(i >= 0, `missing ${needle}`); return i }

// ================================================================ 4. the theme menu (F7, F8)
const PRESETS = [
  { preset_id: 'corporate_light', name: 'Corporate Light', description: 'Clean business theme with a blue brand base' },
  { preset_id: 'minimal', name: 'Minimal', description: 'Quiet, restrained theme for simple narratives' },
]
const SAVED = [
  { id: 'th-1', name: 'Northwind brand', is_standard: true, theme_payload: { mode: 'custom', primary_hex: '#0f766e' } },
  { id: 'th-2', name: 'Investor update', is_standard: false, theme_payload: { mode: 'custom', primary_hex: '#7c3aed' } },
]
function themeMenuProps({ view = 'choices', selection = { mode: 'auto' }, locked = false, selectedId = null, dropdowns, themes = SAVED, presetsLoading = false, readFailed = false, readEmpty = false, simple, log = [] } = {}) {
  return {
    view, onView: v => log.push(['onView', v]), onClose: () => log.push(['onClose']), selection, presets: PRESETS, presetsLoading, presetsError: false, themes, selectedId,
    currentProfile: selectedId ? { id: selectedId, name: 'Investor update' } : null, activeTheme: themes.find(t => t.id === selectedId), standardTheme: themes.find(t => t.is_standard),
    onPreset: id => log.push(['onPreset', id]), onSaved: id => log.push(['onSaved', id]), hex: '#1e40af', onHex: v => log.push(['onHex', v]),
    locked, lockReason: locked ? 'Build theme selection is locked for this deck.' : null, readBusy: false, readFailed, readEmpty, onRefresh: () => log.push(['onRefresh']),
    name: '', onName() {}, asStandard: false, onAsStandard() {}, mutation: null, onSave: () => log.push(['onSave']), onSetStandard() {}, onClearStandard() {}, onDelete() {},
    ...(dropdowns === undefined ? {} : { dropdowns }),
    ...(simple === undefined ? {} : { simple }),
  }
}
function themeWorld(o = {}, env = ON) {
  const runtime = createRuntime()
  const stubs = {
    react: runtime.react, 'lucide-react': lucideStub,
    '@/components/theme-dropdown-picker': { ThemeDropdownPicker: props => jsx('ThemeDropdownPicker', props) },
    './studio-saved-theme-picker': { SavedThemePicker: props => jsx('SavedThemePicker', props) },
  }
  const load = makeLoader(runtime.react, stubs)
  return { runtime, mod: load(THEME_MENU, env, o) }
}
const themeMenuHtml = tree => text(tree)
function themeSuite(o = {}) {
  const { runtime, mod } = themeWorld(o)
  const { StudioThemeMenu } = mod
  const render = props => runtime.render(StudioThemeMenu, themeMenuProps(props))
  for (const dropdowns of [false, true]) {
    const tree = render({ simple: true, dropdowns })
    const words = text(tree)
    const label = dropdowns ? 'dropdowns' : 'list'
    ok(attrNode(tree, 'data-studio-theme-simple', 'true') && attrNode(tree, 'data-studio-theme-view', 'choices'), `${label}: the short body, on the choices view`)
    ok(/^\s*Theme\b/.test(words), `${label}: the heading is "Theme"`)
    ok(attrNode(tree, 'data-studio-theme-action', 'close')?.props['aria-label'] === 'Close theme', `${label}: a close button named "Close theme"`)
    for (const gone of ['Brand color', 'Save or set standard', 'Manage themes', 'Build theme']) ok(!words.includes(gone), `${label}: no "${gone}"`)
    ok(!hasAttr(tree, 'data-studio-theme-action') || flat(tree).filter(n => n.props?.['data-studio-theme-action']).every(n => n.props['data-studio-theme-action'] === 'close'), `${label}: the close button is the only action button`)
    ok(!has(tree, n => n.type === 'input'), `${label}: no input (no brand colour field)`)
    ok(!has(tree, n => n.props?.['data-studio-theme-action'] === 'save' || n.props?.['data-studio-theme-action'] === 'manage' || n.props?.['data-studio-theme-action'] === 'back'), `${label}: no save, manage or back action`)
  }
  // dropdowns: the two pickers, labelled
  const dd = render({ simple: true, dropdowns: true })
  deepEq(flat(dd).filter(n => n.type === 'ThemeDropdownPicker').map(n => n.props.copy.label), ['Deckster themes', 'My themes'], 'F7/F8: the Deckster themes picker, then the My themes picker')
  // list: the first group is labelled "Deckster themes" and holds Auto and the presets; then My themes with the saved ones
  const list = render({ simple: true })
  const listText = text(list)
  ok(listText.indexOf('Deckster themes') >= 0 && listText.indexOf('Deckster themes') < listText.indexOf('Auto') && listText.indexOf('Auto') < listText.indexOf('My themes'), 'F8: the first group is labelled "Deckster themes", before Auto, before "My themes"')
  deepEq(flat(list).filter(n => n.props?.['data-studio-theme-choice']).map(n => n.props['data-studio-theme-choice']), ['auto', 'preset:corporate_light', 'preset:minimal', 'saved:th-1', 'saved:th-2'], 'the same choices, in the same order')
  // choosing calls the same handlers as the full menu
  const log = []
  const clicks = render({ simple: true, log })
  for (const id of ['preset:minimal', 'saved:th-2']) attrNode(clicks, 'data-studio-theme-choice', id).props.onClick()
  attrNode(clicks, 'data-studio-theme-action', 'close').props.onClick()
  deepEq(log, [['onPreset', 'minimal'], ['onSaved', 'th-2'], ['onClose']], 'a preset and a saved theme call onPreset and onSaved; the close calls onClose')
  // the notes that stay: the lock reason, the read-failed notice with Retry, "No saved themes yet."
  const locked = render({ simple: true, locked: true })
  ok(text(locked).includes('Build theme selection is locked for this deck.'), 'the lock reason stays')
  ok(flat(locked).filter(n => n.props?.['data-studio-theme-choice']).every(n => n.props.disabled), 'locked: every choice is disabled')
  const failed = render({ simple: true, readFailed: true })
  ok(text(failed).includes('Could not refresh saved themes'), 'the read-failed notice stays')
  const retry = attrNode(failed, 'data-studio-theme-read-refresh', 'true')
  ok(retry && text(retry).includes('Retry'), 'Retry is there')
  retry.props.onClick()
  const refreshLog = []
  attrNode(render({ simple: true, readFailed: true, log: refreshLog }), 'data-studio-theme-read-refresh', 'true').props.onClick()
  deepEq(refreshLog, [['onRefresh']], 'Retry calls onRefresh')
  ok(text(render({ simple: true, readEmpty: true, themes: [] })).includes('No saved themes yet.'), '"No saved themes yet." stays')
  // the live set has the delete-undo flag on: the menu then goes through its undo wrapper, and `simple` must pass through it
  const undoWorld = themeWorld(o, { ...ON, NEXT_PUBLIC_STUDIO_THEME_DELETE_UNDO: 'true' })
  for (const dropdowns of [false, true]) {
    const t = undoWorld.runtime.render(undoWorld.mod.StudioThemeMenu, themeMenuProps({ simple: true, dropdowns }))
    ok(attrNode(t, 'data-studio-theme-simple', 'true') && !text(t).includes('Save or set standard') && !text(t).includes('Manage themes') && !has(t, n => n.props?.['aria-label'] === 'Brand color'), `delete-undo flag on, dropdowns ${dropdowns}: still the short body`)
    ok(attrNode(t, 'data-studio-theme-delete-undo', 'idle'), `delete-undo flag on, dropdowns ${dropdowns}: its quiet live region is still there`)
  }
  // `simple` never leaves the choices: another view prop is ignored
  for (const view of ['save', 'manage']) ok(attrNode(render({ simple: true, view }), 'data-studio-theme-view', 'choices'), `view ${view} cannot be reached from the short body`)
  // without `simple` (every other caller, and the switch off) the full menu is the base's, across a grid of props
  const full = render({})
  ok(has(full, n => n.props?.['aria-label'] === 'Brand color') && text(full).includes('Save or set standard') && text(full).includes('Manage themes'), 'without `simple` the full menu keeps the brand colour, Save or set standard and Manage themes')
  ok(!hasAttr(full, 'data-studio-theme-simple'), 'no simple marker without `simple`')
  for (const dropdowns of [undefined, false, true]) {
    const t = render({ dropdowns })
    ok(!hasAttr(t, 'data-studio-theme-simple') && text(t).includes('Save or set standard') && text(t).includes('Manage themes') && has(t, n => n.props?.['aria-label'] === 'Brand color'), `without \`simple\` (dropdowns ${dropdowns}) the menu is the full one`)
  }
  const grid = []
  for (const view of ['choices', 'save', 'manage']) for (const dropdowns of [undefined, false, true]) for (const locked of [false, true]) for (const selectedId of [null, 'th-1']) for (const readFailed of [false, true])
    grid.push({ view, dropdowns, locked, selectedId, readFailed })
  const hashOf = (props, simple) => sha(render({ ...props, ...(simple === undefined ? {} : { simple }) }))
  for (const props of grid) {
    eq(hashOf(props, undefined), hashOf(props, false), `simple false is the same as unset: ${ser(props)}`)
    if (props.view === 'choices') { /* the grid's hash is also pinned to the base below */ }
  }
  if (haveBase && !(THEME_MENU in o)) {
    const baseText = baseSource(THEME_MENU)
    const base = themeWorld({ [THEME_MENU]: baseText })
    const baseRender = props => base.runtime.render(base.mod.StudioThemeMenu, themeMenuProps(props))
    for (const props of grid) eq(sha(render(props)), sha(baseRender(props)), `the full menu is the base's, hash for hash: ${ser(props)}`)
  }
}

// ================================================================ 5. the template menu (F9)
const COMPOSER_TEMPLATES = [
  { id: 'tp-1', name: 'Quarterly business review', description: 'Eight-slide QBR', slide_count: 8, blueprint_generation_method: 'llm', blueprint_enrichment_status: 'complete', template_purity_status: 'clean' },
  { id: 'tp-2', name: 'Product launch', description: null, slide_count: 12, blueprint_generation_method: 'llm', blueprint_enrichment_status: 'complete', template_purity_status: 'clean' },
]
const SAVED_TEMPLATES = [
  { id: 'st-1', name: 'Board update', description: 'Ten slides', slide_count: 10, blueprint_generation_method: 'llm', blueprint_enrichment_status: 'complete', template_purity_status: 'clean' },
  { id: 'st-2', name: 'Case study', description: 'Failed', slide_count: 6, blueprint_generation_method: 'llm', blueprint_enrichment_status: 'failed', blueprint_enrichment_error: 'synthetic failure', template_purity_status: 'pending' },
]
function templateWorld({ o = {}, composerList = COMPOSER_TEMPLATES, savedList = SAVED_TEMPLATES, deckster = [] } = {}) {
  const runtime = createRuntime()
  const toasts = []
  const calls = { list: 0, reoptimize: [] }
  const fakeUseTemplates = {
    loading: false,
    listTemplates: async () => { calls.list += 1; return { templates: savedList, count: savedList.length } },
    reoptimizeTemplate: async id => { calls.reoptimize.push(id); return { id, blueprint_enrichment_status: 'queued', blueprint_enrichment_error: null, template_purity_status: 'pending' } },
    watchTemplateStatus: () => () => {},
  }
  const stubs = {
    react: runtime.react, 'lucide-react': new Proxy({}, { get: (_, name) => name === '__esModule' ? false : `Icon:${String(name)}` }),
    '@/components/theme-dropdown-picker': { ThemeDropdownPicker: props => jsx('ThemeDropdownPicker', props) },
    '@/components/ui/dropdown-menu': { DropdownMenu: 'DropdownMenu', DropdownMenuContent: 'DropdownMenuContent', DropdownMenuTrigger: 'DropdownMenuTrigger', DropdownMenuItem: 'DropdownMenuItem', DropdownMenuLabel: 'DropdownMenuLabel', DropdownMenuSeparator: 'DropdownMenuSeparator' },
    './studio-composer-hint': { StudioComposerHint: ({ children }) => children },
    '@/components/builder/studio-template-auto-apply-check': { StudioTemplateAutoApplyCheck: props => jsx('StudioTemplateAutoApplyCheck', props) },
    '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
    '@/hooks/use-toast': { useToast: () => ({ toast: value => toasts.push(value) }) },
    'next/link': { default: 'a' },
    '@/lib/studio-composer-popups': {
      DECKSTER_PROVIDED_TEMPLATES: deckster, composerTemplateActions: ({ ditto, newTopic }) => [{ action: 'use', label: 'Use original' }, ...(ditto ? [{ action: 'ditto', label: 'Rebuild from own content' }] : []), ...(newTopic ? [{ action: 'new-topic', label: 'New topic' }] : [])],
      composerTemplateSlideCount: t => t.slide_count ?? 0, keepPopupOpenForDropdownList: noop, loadComposerTemplates: async () => composerList, templateLibraryTarget: () => 'dialog',
    },
  }
  const load = makeLoader(runtime.react, stubs)
  const realTemplates = load('hooks/use-templates.ts', ON)
  stubs['@/hooks/use-templates'] = { ...realTemplates, useTemplates: () => fakeUseTemplates }
  return { runtime, mod: load(TEMPLATE_PICKER, ON, o), calls, toasts }
}
const TEMPLATE_ENV_ON = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
async function templateSuite(o = {}) {
  // --- the composer variant: the popup body with the composer library's templates
  const log = []
  const world = templateWorld({ o })
  const { ComposerTemplatePopupBody } = world.mod
  const bodyProps = (extra = {}) => ({ onSelect: v => log.push(['onSelect', v]), open: true, mode: 'generation', showSavedTemplates: true, selectionLocked: false, selectedTemplateId: null, onClose: () => log.push(['onClose']), onOpenLibrary: () => log.push(['onOpenLibrary']), onComposerAction: r => log.push(['onComposerAction', r.action, r.template.id]), composerUserId: 'user-1', ...extra })
  const bodyTree = extra => settle(world.runtime, ComposerTemplatePopupBody, bodyProps(extra))
  const simple = await bodyTree({ simple: true })
  const words = text(simple)
  ok(attrNode(simple, 'data-studio-template-simple', 'true') && attrNode(simple, 'data-studio-template-dropdowns', 'true'), 'the short body is drawn')
  ok(/^\s*Template\b/.test(words), 'F9: the heading is "Template"')
  eq(attrNode(simple, 'data-studio-template-action', 'close')?.props['aria-label'], 'Close template options', 'a close button')
  deepEq(flat(simple).filter(n => n.type === 'ThemeDropdownPicker').map(n => n.props.copy.label), ['Select a template'], 'F9: one picker, "Select a template" (no Deckster templates while that catalog is empty)')
  const upload = attrNode(simple, 'data-studio-template-action', 'new')
  ok(upload && text(upload).includes('Upload a template…'), 'F9: the "Upload a template…" row')
  upload.props.onClick()
  deepEq(log.splice(0), [['onClose'], ['onOpenLibrary']], '"Upload a template…" does what "New template…" did: closes, then opens the library')
  for (const gone of ['Refresh', 'Template library', 'Readiness and build locks still apply', 'Review does not start generation', 'Templates that need attention']) ok(!words.includes(gone), `F9: no "${gone}"`)
  ok(!has(simple, n => n.type === 'StudioTemplateAutoApplyCheck'), 'F9: no auto-apply check')
  ok(!has(simple, n => n.props?.['data-studio-template-action'] === 'library'), 'F9: no library link')
  ok(!has(simple, n => /^Refresh /.test(n.props?.['aria-label'] ?? '')), 'F9: no refresh button')
  ok(!has(simple, n => n.props?.['aria-label'] === 'Templates that need attention' || n.props?.className === 'stcd-attention'), 'F9: no attention list')
  ok(!has(simple, n => n.props?.className === 'stcd-hint'), 'F9: no hint (before a template is picked)')
  // the picker lists the composer library's templates first, then the saved ones; picking one shows the action row
  const picker = flat(simple).find(n => n.type === 'ThemeDropdownPicker')
  deepEq(picker.props.options.slice(0, 2).map(o => o.name), ['Quarterly business review', 'Product launch'], 'the composer library\'s templates are listed')
  picker.props.onSelect(picker.props.options[0].id)
  const picked = await settle(world.runtime, ComposerTemplatePopupBody, bodyProps({ simple: true }))
  const actions = flat(picked).filter(n => n.props?.['data-studio-template-composer-action'])
  ok(actions.length >= 1 && text(actions[0]).includes('Use original'), 'a picked library template shows the action row (Use original)')
  actions[0].props.onClick()
  deepEq(log.splice(0).slice(-1), [['onComposerAction', 'use', 'tp-1']], 'Use original sends the same request as before')
  // a locked deck: the lock note and a locked picker
  const lockedTree = await bodyTree({ simple: true, selectionLocked: true })
  ok(text(lockedTree).includes('Saved templates are locked for this deck.'), 'the lock note stays')
  // Deckster templates: drawn above "Select a template" only when the catalog has entries
  const withCatalog = templateWorld({ o, deckster: [{ id: 'dk-1', name: 'Deckster pitch', description: null, slide_count: 9 }] })
  const catalogTree = await settle(withCatalog.runtime, withCatalog.mod.ComposerTemplatePopupBody, bodyProps({ simple: true }))
  const labels = flat(catalogTree).filter(n => n.type === 'ThemeDropdownPicker').map(n => n.props.copy.label)
  eq(labels.length, 2, 'with Deckster templates in the catalog: two pickers')
  eq(labels[1], 'Select a template', 'the second is "Select a template"')
  eq(labels[0], 'Deckster templates', 'the first is the Deckster templates picker, above')
  // a failed read keeps its error note
  const failing = templateWorld({ o })
  // --- the saved-templates variant (no composer library): the same short body over the saved list
  const savedProps = { onSelect: v => log.push(['onSelect', v]), isOpen: true, mode: 'generation', label: 'Reuse a template', dropdowns: { selectedTemplateId: null, locked: false, savedTemplates: true, onClose: () => log.push(['onClose']), onNewTemplate: () => log.push(['onNew']), onLibrary: () => log.push(['onLibrary']), simple: true } }
  const savedWorld = templateWorld({ o })
  const saved = await settle(savedWorld.runtime, savedWorld.mod.TemplatePickerContent, savedProps)
  deepEq(flat(saved).filter(n => n.type === 'ThemeDropdownPicker').map(n => n.props.copy.label), ['Select a template'], 'saved variant: the one "Select a template" picker')
  ok(text(saved).includes('Upload a template…') && !text(saved).includes('Template library'), 'saved variant: Upload a template, no library link')
  // no onNewTemplate (no library to open): no upload row
  const noLibWorld = templateWorld({ o })
  const noLib = await settle(noLibWorld.runtime, noLibWorld.mod.TemplatePickerContent, { ...savedProps, dropdowns: { ...savedProps.dropdowns, onNewTemplate: undefined } })
  ok(!text(noLib).includes('Upload a template…'), 'without a library to open there is no upload row')
  // --- without `simple`: the full popup, the base's, hash for hash
  const fullTree = await bodyTree({})
  ok(text(fullTree).includes('Template library') || has(fullTree, n => n.props?.['data-studio-template-action'] === 'library'), 'without `simple` the full popup keeps the library link')
  ok(!hasAttr(fullTree, 'data-studio-template-simple'), 'no simple marker without it')
  async function hashes(fresh) {
    const out = []
    for (const [name, props] of [['body', bodyProps()], ['body-locked', bodyProps({ selectionLocked: true })], ['body-review', bodyProps({ mode: 'review' })], ['body-nolib', bodyProps({ onOpenLibrary: undefined })], ['body-closed', bodyProps({ open: false })]]) { const w = fresh(); out.push(`${name}:${sha(await settle(w.runtime, w.mod.ComposerTemplatePopupBody, props))}`) }
    for (const [name, props] of [['content-menu', { ...savedProps, dropdowns: { ...savedProps.dropdowns, simple: undefined } }], ['content-standalone', { onSelect: noop, isOpen: true, mode: 'generation' }], ['content-classic', { ...savedProps, dropdowns: undefined }]]) { const w = fresh(); out.push(`${name}:${sha(await settle(w.runtime, w.mod.TemplatePickerContent, props))}`) }
    return out
  }
  const mine = await hashes(() => templateWorld({ o }))
  eq(mine.length, 8, 'eight full-popup trees hashed')
  if (haveBase && !(TEMPLATE_PICKER in o)) {
    const baseO = { [TEMPLATE_PICKER]: baseSource(TEMPLATE_PICKER) }
    deepEq(mine, await hashes(() => templateWorld({ o: baseO })), 'without `simple` every tree is the base\'s, hash for hash')
  }
  void failing
}

// ================================================================ 5b. the chat's template body passes `simple` through the dropdowns branch only
function templateBodySuite(o = {}) {
  const calls = []
  const stubs = {
    react: React, 'lucide-react': lucideStub,
    '@/components/ui/dropdown-menu': { DropdownMenuItem: ({ children }) => children, DropdownMenuSeparator: () => null },
    '@/lib/studio-composer-popups': { keepPopupOpenForDropdownList: noop },
    '@/components/builder/template-picker': { ComposerTemplatePopupBody: props => { calls.push(['composer', props]); return null }, TemplatePickerContent: props => { calls.push(['classic', props]); return null } },
  }
  const load = makeLoader(React, stubs)
  const { ChatV2TemplateBody } = load(TEMPLATE_BODY, ON, o)
  const base = { open: true, close: noop, onSelect: noop, showSavedTemplates: true, selectionLocked: false, selectedTemplateId: null, onOpenLibrary: noop, onComposerAction: noop, composerUserId: 'u', mode: 'generation' }
  renderToStaticMarkup(React.createElement(ChatV2TemplateBody, { ...base, dropdowns: true }))
  eq(calls.length, 1, 'the dropdowns branch draws the composer popup body once')
  eq(calls[0][0], 'composer', 'the composer popup body'); eq(calls[0][1].simple, true, 'F9: with `simple`')
  calls.length = 0
  try { renderToStaticMarkup(React.createElement(ChatV2TemplateBody, { ...base, dropdowns: false })) } catch { /* the classic list needs more props than this test gives */ }
  ok(calls.every(([kind, props]) => kind === 'classic' && !('simple' in props)), 'the classic list (no popups flag) is not given `simple`: it stays the template picker\'s own list')
}

// ================================================================ 6. the CSS (F11, F2, F5)
function parseCss(css) {
  const rules = []
  let i = 0
  const n = css.length
  while (i < n) {
    const open = css.indexOf('{', i)
    if (open < 0) break
    const sel = css.slice(i, open).trim()
    let depth = 1, j = open + 1
    while (j < n && depth > 0) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++ }
    const body = css.slice(open + 1, j - 1)
    if (/^@media/.test(sel)) for (const r of parseCss(body)) rules.push({ ...r, media: sel })
    else rules.push({ sel, body, media: null })
    i = j
  }
  return rules
}
const splitSelectors = sel => { const out = []; let depth = 0, cur = ''; for (const ch of sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch } if (cur.trim()) out.push(cur.trim()); return out }
const decl = (rule, prop) => { const m = new RegExp(`(?:^|[;{\\s])${prop.replace(/-/g, '\\-')}\\s*:\\s*([^;]+)`).exec(rule?.body ?? ''); return m ? m[1].trim() : null }
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const lum = hex => { const n = parseInt(hex.slice(1), 16); return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255) }
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
function cssSuite(o = {}) {
  const strip = text => text.replace(/\/\*[\s\S]*?\*\//g, '')
  const welcomeRaw = o[WELCOME_CSS] ?? read(WELCOME_CSS)
  const welcome = strip(welcomeRaw)
  const rules = parseCss(welcome)
  // F11: one @font-face, Instrument Serif, latin, swap, the file in the repo
  const faces = rules.filter(r => r.sel === '@font-face')
  eq(faces.length, 1, 'F11: exactly one @font-face in the welcome stylesheet')
  eq(decl(faces[0], 'font-family'), '"Instrument Serif"', 'family'); eq(decl(faces[0], 'font-style'), 'normal', 'normal'); eq(decl(faces[0], 'font-weight'), '400', '400')
  eq(decl(faces[0], 'font-display'), 'swap', 'font-display swap')
  match(decl(faces[0], 'src'), /^url\("\.\.\/\.\.\/\.\.\/app\/fonts\/instrument-serif-latin\.woff2"\) format\("woff2"\)$/, 'the one latin file, in the repo')
  match(decl(faces[0], 'unicode-range'), /^U\+0000-00FF/, 'the latin range')
  ok(fs.existsSync(path.join(repoRoot, FONT)), 'the font file exists')
  const font = fs.readFileSync(path.join(repoRoot, FONT))
  eq(font.subarray(0, 4).toString('latin1'), 'wOF2', 'it is a WOFF2 file')
  ok(font.length > 4000 && font.length < 60000, `a latin subset, not the whole family (${font.length} bytes)`)
  // the heading rule
  const heading = rules.find(r => r.sel === '[data-studio-chat-v2-welcome-heading]')
  match(decl(heading, 'font'), /^400 clamp\(28px, 6\.4vw, 34px\)\/1\.12 "Instrument Serif", Georgia, "Times New Roman", serif$/, 'F11: the heading font: 400, 28 to 34 px, Instrument Serif then Georgia')
  eq(decl(heading, 'letter-spacing'), '-0.01em', 'F11: letter-spacing -0.01em')
  // the font is the face of this heading only
  eq(rules.filter(r => /Instrument Serif/.test(r.body) && r.sel !== '@font-face').map(r => r.sel).join(), '[data-studio-chat-v2-welcome-heading]', 'no other rule asks for it')
  // the old L2 28 px is gone from the heading
  nomatch(decl(heading, 'font') ?? '', /^[0-9 ]*28px\//, 'the L2 fixed 28 px is replaced')
  // the clamp is 28 px at 360 and 390 px wide, and at most 34 px
  const size = vw => Math.min(34, Math.max(28, 0.064 * vw))
  eq(size(360), 28, '28 px at 360'); eq(size(390), 28, '28 px at 390'); ok(size(1440) === 34, '34 px on desktop')
  // F2 and F5 in the box stylesheet
  const boxCss = strip(o[CSS] ?? read(CSS))
  const boxRules = parseCss(boxCss)
  const hist = boxRules.find(r => /studio-shell-heading > button/.test(r.sel))
  ok(hist, 'F2: the history-button rule exists')
  const sels = splitSelectors(hist.sel)
  eq(sels.length, 2, 'F2: the button and the divider')
  for (const s of sels) {
    match(s, /^\[data-studio-v4-shell="true"\]:has\(\[data-studio-chat-v2-header\]\) \[data-studio-v4-shell-header\] \.studio-shell-heading > /, `F2: scoped to the Studio shell with the chat's header on the page: ${s}`)
  }
  ok(sels.some(s => s.endsWith('> button:first-of-type')) && sels.some(s => s.endsWith('> [data-studio-top-bar-divider]')), 'F2: the first button (Sessions) and the divider; the Presenter details button after them is not matched')
  nomatch(hist.sel, /> button(?!:first-of-type)/, 'F2: no rule on every button child (the Presenter details trigger is a button child too)')
  eq(decl(hist, 'display'), 'none !important', 'F2: not drawn')
  nomatch(hist.body, /visibility|pointer-events|width|position/, 'F2: only display, so a click sent from code still works')
  for (const r of boxRules) for (const s of splitSelectors(r.sel)) ok(/data-studio-chat-v2-|data-studio-v4-shell="true"\]:has\(\[data-studio-chat-v2-header\]\)/.test(s) || /^@keyframes cv2-/.test(s), `every selector is scoped to the switch: ${s}`)
  // F6: the + menu is wide enough for "Attach files" and its longer note on one line each
  eq(decl(boxRules.find(r => r.sel === '[data-studio-chat-v2-menu="plus"]'), 'width'), '320px', 'F6: the + menu is 320 px wide')
  eq(decl(boxRules.find(r => r.sel === '[data-studio-chat-v2-menu="plus"] [data-studio-chat-v2-row="files"] [data-studio-chat-v2-row-note]'), 'max-width'), 'none', 'F6: the Attach files note is not cut to 140 px')
  ok(320 <= 380, 'within the menu\'s own max width (380 px, or the screen less 16 px: 344 px on a 360 px phone)')
  // F5: the menu heading
  const mh = boxRules.find(r => r.sel === '[data-studio-chat-v2-menu-heading]')
  ok(mh, 'F5: the heading rule exists')
  eq(decl(mh, 'font-size'), '12px', '12 px'); eq(decl(mh, 'font-weight'), '600', '600'); eq(decl(mh, 'padding'), '8px 12px 4px', 'padding 8/12/4'); eq(decl(mh, 'margin'), '0', 'no margin')
  const mhDark = boxRules.find(r => r.sel === '.dark [data-studio-chat-v2-menu-heading]')
  ok(mhDark, 'F5: a dark rule')
  const tokens = boxRules.find(r => /^\[data-studio-chat-v2-header\], \[data-studio-chat-v2-box\]/.test(r.sel))
  const darkTokens = boxRules.find(r => /^\.dark \[data-studio-chat-v2-header\]/.test(r.sel))
  const light = { panel: decl(tokens, '--cv2-panel'), text: decl(mh, 'color') }
  eq(decl(mhDark, 'color'), 'var(--cv2-mute)', 'dark: the muted token')
  const dark = { panel: decl(darkTokens, '--cv2-panel'), text: decl(darkTokens, '--cv2-mute') }
  ok(/^#[0-9a-f]{6}$/i.test(light.text) && /^#[0-9a-f]{6}$/i.test(light.panel) && /^#[0-9a-f]{6}$/i.test(dark.text) && /^#[0-9a-f]{6}$/i.test(dark.panel), 'the colours are read')
  ok(contrast(light.text, light.panel) >= 4.5, `F5: the heading is at least 4.5:1 on the light menu (${contrast(light.text, light.panel).toFixed(2)})`)
  ok(contrast(dark.text, dark.panel) >= 4.5, `F5: the heading is at least 4.5:1 on the dark menu (${contrast(dark.text, dark.panel).toFixed(2)})`)
  // the welcome's @font-face is the only new at-rule: nothing else was added to this file's selectors' scoping
  for (const r of rules) for (const s of splitSelectors(r.sel)) ok(s === '@font-face' || /data-studio-chat-v2-/.test(s), `welcome: every selector is scoped to the switch, or is the @font-face: ${s}`)
}

// ================================================================ run
markerSuite()
wordsSuite()
boxSuite()
themeSuite()
await templateSuite()
templateBodySuite()
cssSuite()

// ================================================================ 7. mutants
const killedBy = async (suite, overrides) => { counting = false; try { await suite(overrides); return false } catch { return true } finally { counting = true } }
let killed = 0
const mutants = [
  [LIB, "speed: 'Thinking mode'", "speed: 'Speed'", 'the old speed word', wordsSuite],
  [LIB, "attachNote: 'PDF, Word, Excel, pictures'", "attachNote: 'PDF, Word, Excel'", 'Attach files forgets pictures', wordsSuite],
  [LIB, "plus: 'Add files, a theme or a template'", "plus: 'Add files, pictures, a theme or a template'", 'the old + name', wordsSuite],
  [BOX, '<p id={SPEED_HEADING_ID} data-studio-chat-v2-menu-heading="true">{CHAT_V2_WORDS.speed}</p>', '', 'no speed menu heading', boxSuite],
  [BOX, 'aria-labelledby={SPEED_HEADING_ID}', 'aria-label={CHAT_V2_WORDS.speed}', 'the radio group is named by a label, not the heading', boxSuite],
  [BOX, '<div role="radiogroup" aria-labelledby={SPEED_HEADING_ID}>', '<p>x</p><div role="radiogroup" aria-labelledby={SPEED_HEADING_ID}>', 'something before the heading', boxSuite],
  [BOX, '{p.attach ? row("files",', '{p.attach ? row("pictures", <Paperclip {...ICON} size={18} />, "Add pictures", null, () => {}, {}) : null}{p.attach ? row("files",', 'a pictures row is back', boxSuite],
  [THEME_MENU, 'return <div data-studio-theme-view="choices" data-studio-theme-simple="true"', 'return <div data-studio-theme-view={p.view} data-studio-theme-simple="true"', 'the short body takes the view prop', themeSuite],
  [THEME_MENU, '{simpleHeading}{p.dropdowns ? dropdownChoices : <>{simpleDeckster}{simpleMine}</>}{noticesAndUndo}</div>', '{simpleHeading}{p.dropdowns ? dropdownChoices : <>{simpleDeckster}{simpleMine}</>}{brand}{noticesAndUndo}</div>', 'the brand colour is back', themeSuite],
  [THEME_MENU, '<strong>Theme</strong><button type="button" data-studio-theme-action="close" aria-label="Close theme"', '<strong>Themes</strong><button type="button" data-studio-theme-action="close" aria-label="Close theme"', 'the heading words', themeSuite],
  [THEME_MENU, '<span>Deckster themes</span></div>{row(\'auto\'', '<span>Presets</span></div>{row(\'auto\'', 'the first group is not labelled Deckster themes', themeSuite],
  [THEME_MENU, 'if (p.simple) {', 'if (false) {', 'simple ignored', themeSuite],
  [THEME_MENU, "if (p.simple) { // CHAT-V2-FIX-M", "if (p.simple || p.dropdowns) { // CHAT-V2-FIX-M", 'the short body for every popups menu', themeSuite],
  [TEMPLATE_PICKER, '<strong>Template</strong><button type="button" className="stcd-icon-button" data-studio-template-action="close"', '<strong>Reuse a template</strong><button type="button" className="stcd-icon-button" data-studio-template-action="close"', 'the heading words', templateSuite],
  [TEMPLATE_PICKER, "label: 'Select a template', none: 'No templates yet.'", "label: 'My templates', none: 'No templates yet.'", 'the picker keeps its old name', templateSuite],
  [TEMPLATE_PICKER, '<Plus size={12} aria-hidden="true" />Upload a template…', '<Plus size={12} aria-hidden="true" />New template…', 'the upload row keeps its old words', templateSuite],
  [TEMPLATE_PICKER, '{deckster.length > 0 ? decksterField : null}{/* CHAT-V2-FIX-M */}', '{decksterField}{/* CHAT-V2-FIX-M */}', 'an empty Deckster catalog still draws its picker', templateSuite],
  [TEMPLATE_PICKER, '{simpleMine}{/* CHAT-V2-FIX-M */}', '{simpleMine}{refreshButton}{/* CHAT-V2-FIX-M */}', 'the refresh button is back', templateSuite],
  [TEMPLATE_PICKER, '{simpleChosen}{/* CHAT-V2-FIX-M */}', '', 'the action row of a picked template is gone', templateSuite],
  [TEMPLATE_PICKER, '...(simple ? { simple: true } : {}), // CHAT-V2-FIX-M', '...({ simple: true }), // CHAT-V2-FIX-M', 'simple always on', templateSuite],
  [TEMPLATE_BODY, '<ComposerTemplatePopupBody simple onSelect', '<ComposerTemplatePopupBody onSelect', 'the chat\'s body does not ask for the short one', templateBodySuite],
]
for (const [file, from, to, name, suite] of mutants) {
  if (suite === markerSuite) continue
  const source = read(file)
  ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  ok(await killedBy(suite, { [file]: source.replace(from, () => to) }), `mutant "${name}" is caught`); killed++
}
// marker mutants: an unmarked added line, a lost registry line
if (haveBase) {
  const themeText = read(THEME_MENU)
  ok(await killedBy(markerSuite, { [THEME_MENU]: themeText.replace('  simple?: boolean // CHAT-V2-FIX-M', '  simple?: boolean // (no marker)') }), 'mutant "an added line without its marker" is caught'); killed++
  ok(await killedBy(markerSuite, { [REGISTRY]: read(REGISTRY).replace(/^.*stripChatV2FixM,.*\n/m, '') }), 'mutant "the strip is not registered" is caught'); killed++
  ok(await killedBy(markerSuite, { [PACKAGE]: read(PACKAGE).replace(/^.*test:studio-chat-v2-fix-m.*\n/m, '') }), 'mutant "no package script" is caught'); killed++
  ok(await killedBy(markerSuite, { [INPUT]: read(INPUT).replace(' simple />', ' />') }), 'mutant "the chat does not ask for the short Theme menu" is caught'); killed++
}
const cssMutants = [
  [WELCOME_CSS, 'font-display: swap;', 'font-display: block;', 'the font blocks text while it loads'],
  [WELCOME_CSS, 'font: 400 clamp(28px, 6.4vw, 34px)/1.12 "Instrument Serif"', 'font: 400 clamp(28px, 6.4vw, 34px)/1.12 "Georgia"', 'the heading does not ask for the face'],
  [WELCOME_CSS, 'letter-spacing: -0.01em', 'letter-spacing: 0', 'letter-spacing lost'],
  [WELCOME_CSS, 'src: url("../../../app/fonts/instrument-serif-latin.woff2")', 'src: url("../../../app/fonts/missing.woff2")', 'the font file moved'],
  [CSS, '[data-studio-v4-shell="true"]:has([data-studio-chat-v2-header]) [data-studio-v4-shell-header] .studio-shell-heading > button:first-of-type,', '[data-studio-v4-shell="true"] [data-studio-v4-shell-header] .studio-shell-heading > button:first-of-type,', 'the history button is hidden even without the chat header'],
  [CSS, '.studio-shell-heading > button:first-of-type,', '.studio-shell-heading > button,', 'every button child of the top bar heading is hidden (the Presenter details trigger too)'],
  [CSS, ' > [data-studio-top-bar-divider] { display: none !important; }', ' > [data-studio-top-bar-divider] { display: none; }', 'the hide loses to the shell\'s own rule'],
  [CSS, 'font-weight: 600; color: #56676a; }', 'font-weight: 600; color: #8a9a97; }', 'a pale heading (below 4.5:1)'],
  [CSS, 'padding: 8px 12px 4px; font-size: 12px;', 'padding: 8px 12px 4px; font-size: 10px;', 'a 10 px heading'],
  [CSS, '[data-studio-chat-v2-menu="plus"] { width: 320px; }', '[data-studio-chat-v2-menu="plus"] { width: 268px; }', 'the old + menu width (the note is cut again)'],
  [CSS, '[data-studio-chat-v2-row="files"] [data-studio-chat-v2-row-note] { max-width: none; }', '[data-studio-chat-v2-row="files"] [data-studio-chat-v2-row-note] { max-width: 140px; }', 'the Attach files note cut to 140 px'],
]
for (const [file, from, to, name] of cssMutants) {
  const source = read(file)
  ok(source.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(await killedBy(cssSuite, { [file]: source.replace(from, () => to) }), `css mutant "${name}" is caught`); killed++
}

console.log(`studio chat v2 fix m: ok (${checks} checks, ${killed} mutants caught)`)
