// HIGH-LIGHT-ONLY (DECK-1, CHIEF CA2-1092, 26 Dec 2026): at the speeds High and Extra High the Studio offers light themes only, for now
// (flag NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED, exact "true", default off).
//
// Offline and self-contained: no network, no browser. It runs the REAL sources (lib/studio-high-light-only.ts, components/theme-panel.tsx with its deck mode control and dropdown picker, the level picker, the speed rows,
// the composer's theme menu) transpiled and evaluated in a vm with a small hooks runtime, as test-studio-theme-dark-toggle.mjs does.
//   A  the helper: the flag, what is dark (presets, dark-only presets, custom and brand colours, Auto, saved themes), the four levels, which option is held, the sentence, the read-only mirror.
//   B  flag off is uat: the panel's whole rendered tree (plain, tiles, dropdown; Deck mode control on and off; open and locked), the level picker's props and the theme menu's tree are hashed from the BASE sources
//      (git 9b1380b5) and from these sources with the flag off AND with High and a dark theme published: equal. A control proves the hash can see a change: flag on, the same inputs differ.
//   C  the theme choice before a build, High / Extra High chosen: dark-only presets are held (disabled, the sentence as title, greyed), the Dark choice is held, the other presets, Light, Auto and custom stay; Light and Medium
//      hold nothing; every variant of the panel (plain, tiles, dropdown) and the composer's menu (list, dropdown, saved themes).
//   D  the level choice with a dark theme chosen (dark-only preset, palette_mode dark on a preset, custom, brand colour, Auto, a saved theme): High and Extra High are held in the level picker and the speed menu, Light and
//      Medium are not; both directions; a held position cannot be chosen.
//   E  a finished deck's theme panel: "Rebuild in dark" is held for a deck at High or Extra High, "Rebuild in light" is not; nothing is staged or sent.
//   F  both chosen before (a dark theme and High): both stay chosen, nothing is switched, the sentence is shown, the person decides.
//   G  nothing is switched by itself: no handler is called by a render, a publish or a held click; no state is written; the helper holds no handler, storage or network.
//   H  the sources: every marked line, the strip gives each touched file its base back byte for byte, the flag has one literal and is listed, the wording.
//   I  mutants: each is one edit of the real sources and must be caught.
//
// Run: node scripts/test-studio-high-light-only.mjs        (CHECK_ONLY=<text> runs the checks whose label has the text)
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { HIGH_LIGHT_ONLY_BASE_COMMIT, HIGH_LIGHT_ONLY_ENV_BLOCK, HIGH_LIGHT_ONLY_FILES, HIGH_LIGHT_ONLY_MARKER_RE, stripHighLightOnly } from './studio-high-light-only-strip.mjs'
// Joined with the Studio simple slide (DECK-1): that change also edited some of the proofs this one taught, and its strip comes after this one's, so a file is uat's again after both. Absent when this change stands alone.
const OTHER_STRIP = await import('./studio-simple-slide-strip.mjs').catch(() => null)
const peelBoth = (rel, text) => (OTHER_STRIP ? OTHER_STRIP.stripSimpleSlide(rel, stripHighLightOnly(rel, text)) : stripHighLightOnly(rel, text))

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], timeout: 60_000 })
const baseCache = new Map()
const baseText = rel => { if (!baseCache.has(rel)) baseCache.set(rel, git('show', `${HIGH_LIGHT_ONLY_BASE_COMMIT}:${rel}`)); return baseCache.get(rel) }
const FLAG = 'NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED'
const DARKFLAG = 'NEXT_PUBLIC_THEME_DARK_MODE_ENABLED'
const SHELL = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
const PICKER = 'NEXT_PUBLIC_STUDIO_THEME_PICKER_V2'
const DROPDOWN = 'NEXT_PUBLIC_STUDIO_THEME_DROPDOWN'
const REASON = 'High and Extra High come in light themes for now.'
const F = {
  lib: 'lib/studio-high-light-only.ts',
  panel: 'components/theme-panel.tsx',
  control: 'components/theme-deck-mode-control.tsx',
  dropdown: 'components/theme-dropdown-picker.tsx',
  menu: 'components/builder/studio-theme-menu.tsx',
  levelPicker: 'components/builder/thinking-levels/level-picker.tsx',
  box: 'components/builder/chat-v2/studio-chat-v2-box.tsx',
  input: 'components/builder/chat-input.tsx',
  levels: 'lib/studio-thinking-levels.ts',
  chatV2: 'lib/studio-chat-v2.ts',
  toggle: 'lib/studio-theme-dark-toggle.ts',
}
const sha = text => crypto.createHash('sha256').update(text).digest('hex')
const ser = value => JSON.stringify(value, (key, item) => typeof item === 'function' ? '[fn]' : item === undefined ? '__undefined__' : item)
const deepEqual = (actual, expected, message) => assert.deepStrictEqual(JSON.parse(JSON.stringify(actual ?? null)), JSON.parse(JSON.stringify(expected ?? null)), message)

let passed = 0
const failed = []
async function check(label, fn) {
  if (process.env.CHECK_ONLY && !label.includes(process.env.CHECK_ONLY)) return
  try { await fn(); passed++ } catch (error) { failed.push(label); console.error(`FAIL ${label}: ${String(error?.message ?? error).split('\n').slice(0, 10).join(' | ').slice(0, 600)}`) }
}
let caught = 0
const missed = []
class SwapError extends Error {}
async function mutant(label, run) {
  if (process.env.CHECK_ONLY) return
  try { await run(); missed.push(label); console.error(`MISSED mutant ${label}`) } catch (error) {
    if (error instanceof SwapError || error?.code !== 'ERR_ASSERTION') { missed.push(label); console.error(`MISSED mutant ${label}: it did not fail an assertion (${String(error?.message ?? error).slice(0, 160)})`) } else caught++
  }
}
const swap = (text, from, to) => { if (text.split(from).length !== 2) throw new SwapError(`exactly one ${JSON.stringify(from.slice(0, 80))} (found ${text.split(from).length - 1})`); return text.replace(from, () => to) }

// ---------------------------------------------------------------- loader: transpile repo files, evaluate in a vm
const transpiled = new Map()
function compile(rel, source) {
  const key = `${rel}\0${source}`
  if (!transpiled.has(key)) {
    const out = ts.transpileModule(source, { fileName: rel, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } })
    const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errors.length, 0, `${rel} does not transpile: ${errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join('; ')}`)
    transpiled.set(key, out.outputText)
  }
  return transpiled.get(key)
}
/** `overrides`: repo-relative path -> source text (the base, or a mutant); `stubs`: import specifier as written -> module object. Any other bare import is an error. */
function createWorld({ env = {}, stubs = {}, overrides = {}, globals = {} } = {}) {
  const cache = new Map()
  const exists = rel => rel in overrides || (fs.existsSync(path.join(repoRoot, rel)) && fs.statSync(path.join(repoRoot, rel)).isFile())
  const resolve = (spec, fromRel) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['.ts', '.tsx']) if (exists(base + ext)) return base + ext
    throw new Error(`unresolved import ${spec} in ${fromRel}`)
  }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const source = rel in overrides ? overrides[rel] : read(rel)
    const require = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(spec, rel))
      throw new Error(`unexpected import ${spec} in ${rel}`)
    }
    vm.runInNewContext(compile(rel, source), { module, exports: module.exports, process: { env }, console, require, ...globals })
    return module.exports
  }
  return { load }
}

// ---------------------------------------------------------------- a small hooks runtime: stateful root component, inert children
const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const jsxRuntime = { jsx, jsxs: jsx, Fragment: 'Fragment' }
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
    useId: () => 'local-id',
    useSyncExternalStore(subscribe, getSnapshot) { return getSnapshot() },
  }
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
      for (let attempt = 0; attempt < 12; attempt++) {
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
    /** One call of a component, hooks live, children NOT expanded: the element it returns (its props are what it hands down). */
    call(Component, props) { cursor = 0; dirty = false; inert = false; return Component(props) },
  }
}
const flat = node => Array.isArray(node) ? node.flatMap(flat) : !node || typeof node !== 'object' ? [] : [node, ...flat(node.props?.children)]
const text = node => Array.isArray(node) ? node.map(text).join('') : node == null || typeof node === 'boolean' ? '' : typeof node === 'object' ? text(node.props?.children) : String(node)
const icons = new Proxy({}, { get: (_, name) => `Icon:${String(name)}` })
const cn = (...values) => values.flat(Infinity).filter(Boolean).join(' ')

const EDITED = HIGH_LIGHT_ONLY_FILES.filter(file => file.endsWith('.tsx') || file.endsWith('.ts'))
const BASE_OVERRIDES = Object.fromEntries(EDITED.map(file => [file, baseText(file)]))

function mountPanel(env, overrides = {}) {
  const runtime = createRuntime()
  const captured = []
  const stubs = {
    react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, 'next/link': { default: 'Link' },
    '@/components/ui/button': { Button: 'Button' }, '@/lib/config': { getThemeBuilderUrl: () => 'http://127.0.0.1:9' }, '@/lib/utils': { cn },
  }
  const world = createWorld({ env, stubs, overrides, globals: { fetch: async () => ({ ok: false, json: async () => ({}) }) } })
  const { ThemePanel } = world.load(F.panel)
  const mirror = () => world.load(F.lib).studioHighLightOnly
  return {
    runtime, world,
    /** Publish what the composer publishes (the level the speed shows, the theme chosen for the build). */
    publish(level, theme) { mirror().publish(level, theme) },
    async render(props) { return runtime.render(ThemePanel, props) },
  }
}

const SYNC = { idle: { status: 'idle', requestId: null, presentationId: null, themeFingerprint: null, error: null } }
const baseProps = (over = {}) => ({ isOpen: true, onClose() {}, presentationId: 'deck-1', buildThemeSelection: { mode: 'auto' }, themeSync: SYNC.idle, selectionLocked: false, onBuildThemeChange() {}, ...over })
const CANON = 'NEXT_PUBLIC_THEME_PICKER_CANON_ENABLED' // on: the picker offers all ten presets, so gilded_noir and mission_amber are drawn too
const ENVS = {
  'plain panel': { [SHELL]: 'true', [CANON]: 'true' },
  'tiles': { [SHELL]: 'true', [PICKER]: 'true', [CANON]: 'true' },
  'dropdown': { [SHELL]: 'true', [PICKER]: 'true', [DROPDOWN]: 'true', [CANON]: 'true' },
}
const withDark = env => ({ ...env, [DARKFLAG]: 'true' })
const withFlag = env => ({ ...env, [FLAG]: 'true' })
const DARK_ONLY = ['corporate_dark', 'gilded_noir', 'mission_amber']
const LIGHT_PRESETS = ['corporate_light', 'minimal', 'vibrant', 'executive', 'pastel']
const LEVELS = { light: 'fast', medium: 'balanced', high: 'best', extra_high: 'max', auto: 'auto' }
const HIGHS = ['best', 'max'], NOT_HIGH = ['auto', 'fast', 'balanced']

// the themes the app can hold, and whether it knows each is dark: palette_mode 'dark', or a dark-only preset
const THEMES = {
  'Auto': [{ mode: 'auto' }, false],
  'Auto, palette dark': [{ mode: 'auto', palette_mode: 'dark' }, true],
  'light preset': [{ mode: 'preset', preset_id: 'minimal' }, false],
  'light preset, palette light': [{ mode: 'preset', preset_id: 'minimal', palette_mode: 'light' }, false],
  'light preset, palette both': [{ mode: 'preset', preset_id: 'minimal', palette_mode: 'both' }, false],
  'light preset, palette dark': [{ mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }, true],
  'corporate_dark': [{ mode: 'preset', preset_id: 'corporate_dark' }, true],
  'gilded_noir': [{ mode: 'preset', preset_id: 'gilded_noir' }, true],
  'mission_amber': [{ mode: 'preset', preset_id: 'mission_amber' }, true],
  'dark-mode alias': [{ mode: 'preset', preset_id: 'dark-mode' }, true],
  'dark-only preset, palette light': [{ mode: 'preset', preset_id: 'gilded_noir', palette_mode: 'light' }, true],
  'custom colours': [{ mode: 'custom', primary_hex: '#1e40af' }, false],
  'custom colours, both': [{ mode: 'custom', primary_hex: '#1e40af', palette_mode: 'both' }, false],
  'custom colours, dark': [{ mode: 'custom', primary_hex: '#0a7d4f', palette_mode: 'dark' }, true],
  'brand colour, dark': [{ mode: 'custom', primary_hex: '#ff6600', palette_mode: 'dark', harmony_preference: 'auto' }, true],
  'custom seeded from a dark-only preset': [{ mode: 'custom', preset_id: 'corporate_dark', primary_hex: '#1e40af', palette_mode: 'dark' }, true],
  'custom, dark-only preset id, no palette_mode': [{ mode: 'custom', preset_id: 'corporate_dark', primary_hex: '#1e40af' }, false],
  'nothing': [null, false],
}

// ================================================================ A. the helper
async function helperSuite() {
  const world = createWorld({ stubs: { react: createRuntime().react }, env: { [FLAG]: 'true' } })
  const lib = world.load(F.lib)
  const off = createWorld({ stubs: { react: createRuntime().react }, env: {} }).load(F.lib)

  // the flag: exact "true" only (read from the one literal), default off
  for (const [raw, expected] of [[undefined, false], ['', false], ['false', false], ['1', false], ['TRUE', false], ['True', false], [' true', false], ['true ', false], ['yes', false], ['on', false], ['true', true]]) {
    const env = raw === undefined ? {} : { [FLAG]: raw }
    await check(`flag ${JSON.stringify(raw)}`, () => assert.equal(createWorld({ stubs: { react: createRuntime().react }, env }).load(F.lib).HIGH_LIGHT_ONLY_ENABLED, expected))
  }
  await check('a sandbox with no process reads the flag as off', () => {
    const w = createWorld({ stubs: { react: createRuntime().react } })
    const code = compile(F.lib, read(F.lib))
    const module = { exports: {} }
    vm.runInNewContext(code, { module, exports: module.exports, console, require: spec => spec === 'react' ? createRuntime().react : w.load('lib/studio-theme-dark-toggle.ts') })
    assert.equal(module.exports.HIGH_LIGHT_ONLY_ENABLED, false)
  })
  await check('the sentence is CHIEF\'s, word for word', () => assert.equal(lib.HIGH_LIGHT_ONLY_REASON, REASON))

  // which levels are High: the ids best (High) and max (Extra High), and nothing else
  for (const level of HIGHS) await check(`${level} is a high level`, () => assert.equal(lib.isHighLevel(level), true))
  for (const level of [...NOT_HIGH, undefined, null, '', 'Best', 'MAX', 7, 'high', 'extra-high']) await check(`${String(level)} is not a high level`, () => assert.equal(lib.isHighLevel(level), false))

  // what is dark
  for (const [name, [theme, dark]] of Object.entries(THEMES)) await check(`themeIsDark: ${name}`, () => assert.equal(lib.themeIsDark(theme), dark))
  for (const junk of [undefined, 7, 'dark', [], { palette_mode: 'DARK' }, { palette_mode: 'Dark' }]) await check(`themeIsDark: junk ${ser(junk)}`, () => assert.equal(lib.themeIsDark(junk), false))
  for (const id of DARK_ONLY) await check(`presetOptionIsDark: ${id}`, () => assert.equal(lib.presetOptionIsDark(id), true))
  for (const id of LIGHT_PRESETS) await check(`presetOptionIsDark: ${id} is not`, () => assert.equal(lib.presetOptionIsDark(id), false))

  // a dark choice is held: High / Extra High, dark, and not the choice already made
  for (const level of [...HIGHS, ...NOT_HIGH]) {
    for (const [dark, current] of [[true, false], [true, true], [false, false], [false, true]]) {
      const expected = HIGHS.includes(level) && dark && !current
      await check(`darkChoiceHeld(${level}, dark=${dark}, current=${current})`, () => assert.equal(lib.darkChoiceHeld(true, level, dark, current), expected))
      await check(`darkChoiceHeld off (${level}, dark=${dark}, current=${current})`, () => assert.equal(lib.darkChoiceHeld(false, level, dark, current), false))
    }
  }
  // presets, saved themes
  for (const level of [...HIGHS, ...NOT_HIGH]) {
    for (const id of [...DARK_ONLY, ...LIGHT_PRESETS]) {
      await check(`presetHeld(${level}, ${id}, not chosen)`, () => assert.equal(lib.presetHeld(true, level, id, false), HIGHS.includes(level) && DARK_ONLY.includes(id)))
      await check(`presetHeld(${level}, ${id}, chosen) never`, () => assert.equal(lib.presetHeld(true, level, id, true), false))
    }
    await check(`savedThemeHeld(${level}) dark saved theme`, () => assert.equal(lib.savedThemeHeld(true, level, { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }, false), HIGHS.includes(level)))
    await check(`savedThemeHeld(${level}) light saved theme`, () => assert.equal(lib.savedThemeHeld(true, level, { mode: 'preset', preset_id: 'minimal' }, false), false))
    await check(`savedThemeHeld(${level}) dark saved theme already chosen`, () => assert.equal(lib.savedThemeHeld(true, level, { mode: 'custom', primary_hex: '#0a7d4f', palette_mode: 'dark' }, true), false))
  }
  // a level is held: the option is High / Extra High, a dark theme is chosen, the option is not the level already chosen
  for (const [name, [theme, dark]] of Object.entries(THEMES)) {
    for (const option of [...HIGHS, ...NOT_HIGH]) {
      await check(`levelHeld(${option}) on ${name}`, () => assert.equal(lib.levelHeld(true, option, theme, 'auto'), HIGHS.includes(option) && dark))
      await check(`levelHeld(${option}) on ${name}: the level already chosen is never held`, () => assert.equal(lib.levelHeld(true, option, theme, option), false))
      await check(`levelHeld off (${option}) on ${name}`, () => assert.equal(lib.levelHeld(false, option, theme, 'auto'), false))
    }
  }
  for (const [theme, level, expected] of [[{ mode: 'preset', preset_id: 'corporate_dark' }, 'best', true], [{ mode: 'preset', preset_id: 'corporate_dark' }, 'max', true], [{ mode: 'preset', preset_id: 'corporate_dark' }, 'balanced', false], [{ mode: 'preset', preset_id: 'minimal' }, 'best', false]])
    await check(`bothChosen(${level}, ${theme.preset_id})`, () => assert.equal(lib.bothChosen(true, level, theme), expected))
  await check('bothChosen off', () => assert.equal(lib.bothChosen(false, 'best', { palette_mode: 'dark' }), false))
  await check('deckModeNote: the sentence at High and Extra High only, and only with the flag on', () => {
    for (const level of HIGHS) { assert.equal(lib.deckModeNote(true, level), REASON); assert.equal(lib.deckModeNote(false, level), null) }
    for (const level of NOT_HIGH) assert.equal(lib.deckModeNote(true, level), null)
  })

  // the speed menu's rows and the picker's stops, from the REAL level libs
  const levelsLib = createWorld({ stubs: { react: createRuntime().react } }).load(F.levels)
  const chatLib = createWorld({ stubs: { react: createRuntime().react } }).load(F.chatV2)
  const flagsDirect = { levels: true, direct: true, bestLive: true, maxLive: true }
  const ids = rows => rows.map(r => `${r.id}:${r.state}${r.selected ? '*' : ''}`).join(' ')
  for (const [name, [theme, dark]] of Object.entries(THEMES)) {
    for (const level of ['auto', 'fast', 'balanced', 'best', 'max']) {
      const rows = chatLib.chatV2SpeedRows(level, 'premium', flagsDirect)
      const shown = lib.speedRowsWithLightOnly(rows, theme, level, true)
      await check(`speed rows (${level}) on ${name}`, () => {
        if (!dark) { assert.equal(shown, rows, 'nothing held: the very same array'); return }
        for (const row of shown) {
          const was = rows.find(r => r.id === row.id)
          if (!HIGHS.includes(row.level)) { assert.equal(row, was, `${row.id} is untouched`); continue }
          if (row.level === level) { assert.equal(row.state, was.state, 'the chosen row keeps its state'); assert.equal(row.line, REASON, 'and says the sentence'); assert.equal(row.selected, true) } else {
            assert.equal(row.state, 'refused', `${row.id} is held (refused, aria-disabled)`); assert.equal(row.line, REASON)
          }
        }
        assert.equal(shown.length, 4)
      })
      await check(`speed rows off (${level}) on ${name}`, () => assert.equal(lib.speedRowsWithLightOnly(rows, theme, level, false), rows))
    }
  }
  for (const [name, [theme, dark]] of Object.entries(THEMES)) {
    for (const level of ['auto', 'fast', 'balanced', 'best', 'max']) {
      const view = levelsLib.thinkingView(level, 'premium', flagsDirect)
      const shown = lib.viewWithLightOnly(view, level, theme, true)
      await check(`level view (${level}) on ${name}`, () => {
        if (!dark) { assert.equal(shown, view); return }
        for (const stop of shown.stops) {
          const was = view.stops.find(s => s.id === stop.id)
          if (!HIGHS.includes(stop.id)) { assert.equal(stop, was); continue }
          if (stop.id === level) assert.equal(stop.disabled, was.disabled, 'the chosen stop is not held'); else { assert.equal(stop.disabled, true); assert.equal(stop.reason, REASON) }
        }
        if (HIGHS.includes(level)) { assert.equal(shown.line, REASON); assert.equal(shown.valueText, `${view.title}. ${REASON}`) } else { assert.equal(shown.line, view.line); assert.equal(shown.valueText, view.valueText) }
        assert.equal(shown.index, view.index); assert.equal(shown.thumb, view.thumb)
      })
      await check(`level view off (${level}) on ${name}`, () => assert.equal(lib.viewWithLightOnly(view, level, theme, false), view))
    }
  }

  // a High / Extra High the plan already refuses keeps the plan's own words (the plan is the harder reason); only a selectable row is held for the dark theme
  await check('a row or stop the plan already refuses keeps its own words', () => {
    const dark = { mode: 'preset', preset_id: 'corporate_dark' }
    const rows = chatLib.chatV2SpeedRows('balanced', 'pro', flagsDirect)
    const xh = rows.find(r => r.level === 'max'), high = rows.find(r => r.level === 'best')
    assert.equal(xh.state, 'refused'); assert.notEqual(xh.line, REASON); assert.equal(high.state, 'selectable')
    const shown = lib.speedRowsWithLightOnly(rows, dark, 'balanced', true)
    assert.equal(shown.find(r => r.level === 'max'), xh, 'Extra High is the very same row, with the plan\'s words')
    assert.equal(shown.find(r => r.level === 'best').state, 'refused'); assert.equal(shown.find(r => r.level === 'best').line, REASON)
    const view = levelsLib.thinkingView('balanced', 'pro', flagsDirect)
    const vshown = lib.viewWithLightOnly(view, 'balanced', dark, true)
    const stopXh = vshown.stops.find(s => s.id === 'max'), stopHigh = vshown.stops.find(s => s.id === 'best')
    assert.equal(stopXh, view.stops.find(s => s.id === 'max'), 'the stop is the same object'); assert.equal(stopXh.reason, undefined)
    assert.equal(stopHigh.disabled, true); assert.equal(stopHigh.reason, REASON)
  })
  // the dropdown's options
  const options = [{ id: 'auto' }, { id: 'minimal' }, { id: 'corporate_dark' }]
  await check('optionsWithLightOnly: held ones get `blocked`, the others are the same objects', () => {
    const out = lib.optionsWithLightOnly(options, id => id === 'corporate_dark')
    assert.equal(out[0], options[0]); assert.equal(out[1], options[1]); assert.equal(out[2].blocked, REASON); assert.equal(out[2].id, 'corporate_dark')
    assert.equal('blocked' in options[2], false, 'the input is not mutated')
  })
  await check('optionsWithLightOnly: nothing held, the very same array', () => assert.equal(lib.optionsWithLightOnly(options, () => false), options))

  // the read-only mirror
  await check('the mirror starts at Auto and no theme, keeps only what is read, and tells nobody about a repeat', () => {
    const w = createWorld({ stubs: { react: createRuntime().react } }).load(F.lib)
    const store = w.studioHighLightOnly
    assert.equal(store.get().level, 'auto'); assert.equal(store.get().theme, null)
    let calls = 0
    const stop = store.subscribe(() => { calls++ })
    store.publish('best', { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark', color_overrides: { accent: '#123456' }, font_family: 'Lato' })
    assert.equal(calls, 1); deepEqual(store.get(), { level: 'best', theme: { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' } })
    store.publish('best', { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark', color_overrides: { accent: '#999999' } })
    assert.equal(calls, 1, 'a repeat (only an unread key differs) notifies nobody')
    store.publish('max', { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }); assert.equal(calls, 2)
    store.publish(7, undefined); assert.equal(store.get().level, 'auto'); assert.equal(store.get().theme, null)
    stop(); store.publish('best', null); assert.equal(calls, 3, 'an unsubscribed listener is not called')
    store.reset(); assert.equal(store.get().level, 'auto')
  })
  // an old-fashioned call: the helper never calls a handler (it has none to call)
  void off
}

// ================================================================ the panel
const buttons = tree => flat(tree).filter(node => node.type === 'button' || node.type === 'Button')
const presetNode = (tree, id) => flat(tree).find(node => node.props?.['data-studio-theme-preset'] === id)
const paletteButton = (tree, value) => flat(tree).find(node => node.type === 'button' && node.props['data-studio-theme-palette'] === value)
const rebuildButton = tree => flat(tree).find(node => node.type === 'button' && node.props['data-studio-theme-palette-rebuild'] !== undefined)
const controlRoot = tree => flat(tree).find(node => node.props?.['data-studio-theme-part'] === 'palette-mode')
const noteNodes = tree => flat(tree).filter(node => node.props?.['data-studio-theme-high-light-only'] === 'true')
const plainText = (tree, what) => text(tree).includes(what)

/** The dropdown's options as the panel hands them to ThemeDropdownPicker (the real picker is replaced by a spy for this one look). */
async function dropdownOptions(env, level, theme, over = {}) {
  const runtime = createRuntime()
  const seen = []
  const stubs = {
    react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, 'next/link': { default: 'Link' },
    '@/components/ui/button': { Button: 'Button' }, '@/lib/config': { getThemeBuilderUrl: () => 'http://127.0.0.1:9' }, '@/lib/utils': { cn },
  }
  const world = createWorld({ env, stubs, overrides: over, globals: { fetch: async () => ({ ok: false, json: async () => ({}) }) } })
  stubs['./theme-dropdown-picker'] = new Proxy({}, { get: (_, key) => key === 'ThemeDropdownPicker' ? props => { seen.push(props); return null } : world.load(F.dropdown)[key] })
  world.load(F.lib).studioHighLightOnly.publish(level, theme)
  const { ThemePanel } = world.load(F.panel)
  runtime.render(ThemePanel, baseProps({ buildThemeSelection: theme ?? { mode: 'auto' } }))
  return seen[seen.length - 1]
}

async function panelSuite() {
  const flat1 = Object.entries(ENVS)
  for (const [name, env0] of flat1) {
    for (const darkControl of [false, true]) {
      const env = darkControl ? withDark(env0) : env0
      const label = `${name}${darkControl ? ' + deck mode control' : ''}`
      // C. the theme choice before a build: High and Extra High chosen
      for (const level of [...HIGHS, ...NOT_HIGH]) {
        const high = HIGHS.includes(level)
        // a light theme is chosen: dark things are held at High / Extra High only
        const panel = mountPanel(withFlag(env))
        panel.publish(level, { mode: 'preset', preset_id: 'minimal' })
        const tree = await panel.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal' } }))
        if (name !== 'dropdown') {
          for (const id of DARK_ONLY) {
            await check(`${label}: ${id} at ${level}`, () => {
              const node = presetNode(tree, id)
              assert.ok(node, `${id} is drawn`)
              if (high) {
                assert.equal(node.props.disabled, true, 'held: disabled')
                assert.equal(node.props.title, REASON, 'the sentence is its title')
                if (name === 'tiles') { assert.equal(node.props['data-studio-theme-held'], 'true'); assert.match(text(node), new RegExp(REASON.replace(/\./g, '\\.')), 'and is in its text for a screen reader') }
                if (name === 'plain panel') assert.match(String(node.props.className), /disabled:cursor-not-allowed disabled:opacity-60/, 'it has the panel\'s own greyed class')
              } else {
                assert.equal(node.props.disabled, false, 'not held')
                assert.notEqual(node.props.title, REASON)
              }
            })
          }
          for (const id of [...LIGHT_PRESETS, 'auto']) await check(`${label}: ${id} at ${level} is never held`, () => { const node = presetNode(tree, id); assert.ok(node); assert.equal(node.props.disabled, false); assert.notEqual(node.props.title, REASON) })
        } else {
          const picker = await dropdownOptions(withFlag(env), level, { mode: 'preset', preset_id: 'minimal' })
          for (const option of picker.options) {
            await check(`${label}: option ${option.id} at ${level}`, () => assert.equal(option.blocked, high && DARK_ONLY.includes(option.id) ? REASON : undefined))
          }
        }
        // the sentence: with the deck mode control it is in the control's note; without it, once in a status note (not locked); at Light and Medium nowhere
        await check(`${label}: the sentence at ${level}`, () => {
          const mentions = text(tree).split(REASON).length - 1
          const sr = flat(tree).filter(node => node.type === 'span' && node.props.className === 'sr-only').map(node => text(node)).join('').split(REASON).length - 1
          if (!high) { assert.equal(mentions, 0, 'no sentence at Light or Medium'); return }
          assert.ok(mentions - sr >= 1, 'the sentence is on screen at High and Extra High')
          if (darkControl) assert.equal(noteNodes(tree).length, 0, 'the control carries it, no second note')
          else assert.equal(noteNodes(tree).length, 1, 'one status note')
        })
        // the Deck mode control
        if (darkControl) {
          await check(`${label}: Dark at ${level}`, () => {
            const dark = paletteButton(tree, 'dark'), light = paletteButton(tree, 'light')
            assert.ok(dark && light)
            assert.equal(dark.props.disabled, high, 'Dark is held at High / Extra High only')
            assert.equal(dark.props.title, high ? REASON : undefined)
            assert.equal(light.props.disabled, false, 'Light is never held')
            if (high) assert.match(String(dark.props.className), /cursor-not-allowed/, 'the dark toggle\'s own greyed look')
            assert.equal(light.props['aria-pressed'], true)
          })
        }
        // a click on a held thing changes nothing
        if (high && name !== 'dropdown') {
          await check(`${label}: a click on a held dark preset at ${level} changes nothing`, async () => {
            const p = mountPanel(withFlag(env)); p.publish(level, { mode: 'preset', preset_id: 'minimal' })
            const sent = []
            const props = baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal' }, onBuildThemeChange: next => sent.push(next) })
            const before = ser(await p.render(props))
            presetNode(await p.render(props), 'corporate_dark').props.onClick()
            assert.equal(ser(await p.render(props)), before, 'the drawn panel is the same')
            assert.equal(sent.length, 0, 'nothing is applied')
          })
        }
      }
      // switch on at Light / Medium / no level: the tree is the flag-off tree
      for (const level of [...NOT_HIGH]) {
        await check(`${label}: at ${level} the panel is the flag-off panel`, async () => {
          const on = mountPanel(withFlag(env)); on.publish(level, { mode: 'preset', preset_id: 'minimal' })
          const offPanel = mountPanel(env)
          for (const selection of [{ mode: 'auto' }, { mode: 'preset', preset_id: 'minimal' }, { mode: 'preset', preset_id: 'corporate_dark' }, { mode: 'custom', primary_hex: '#1e40af' }])
            for (const locked of [false, true])
              assert.equal(ser(await on.render(baseProps({ buildThemeSelection: selection, selectionLocked: locked }))), ser(await offPanel.render(baseProps({ buildThemeSelection: selection, selectionLocked: locked }))))
        })
      }
    }
  }
}

// ================================================================ the other direction on the panel + F, G
async function bothDirectionsSuite() {
  for (const [name, env0] of Object.entries(ENVS)) {
    const env = withFlag(withDark(env0))
    // F. both chosen before: a dark preset / dark deck mode with High: both stay chosen, nothing held that is chosen, the sentence shown, Light can be picked
    for (const level of HIGHS) {
      for (const theme of [{ mode: 'preset', preset_id: 'corporate_dark' }, { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }, { mode: 'custom', primary_hex: '#0a7d4f', palette_mode: 'dark' }]) {
        const label = `${name}: ${level} with ${ser(theme)}`
        await check(`both chosen before: ${label}`, async () => {
          const sent = []
          const p = mountPanel(env); p.publish(level, theme)
          const props = baseProps({ buildThemeSelection: theme, onBuildThemeChange: next => sent.push(next) })
          const tree = await p.render(props)
          assert.equal(sent.length, 0, 'rendering applies nothing')
          assert.ok(plainText(tree, REASON), 'the sentence is shown')
          const dark = paletteButton(tree, 'dark')
          assert.equal(dark.props['aria-pressed'], true, 'Dark stays chosen')
          assert.equal(dark.props.disabled, false, 'and is not greyed (it is the choice made)')
          assert.equal(paletteButton(tree, 'light').props.disabled, theme.preset_id === 'corporate_dark', 'Light can be picked (not for a dark-only preset, which has no light form)')
          if (theme.mode === 'preset' && theme.preset_id === 'corporate_dark' && name !== 'dropdown') {
            const node = presetNode(tree, 'corporate_dark'); assert.equal(node.props.disabled, false, 'the chosen dark preset is not greyed'); assert.equal(node.props['aria-pressed'], true)
            const other = presetNode(tree, 'gilded_noir'); assert.equal(other.props.disabled, true, 'another dark preset is held')
          }
          // Apply with no change sends nothing; the draft is what was chosen
          assert.equal(sent.length, 0)
        })
      }
      // the person decides: Light is picked, then Dark is held (a new dark choice at High)
      await check(`the person decides: ${name}, ${level}: Light, then Dark is held`, async () => {
        const sent = []
        const theme = { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }
        const p = mountPanel(env); p.publish(level, theme)
        const props = baseProps({ buildThemeSelection: theme, onBuildThemeChange: next => sent.push(next) })
        let tree = await p.render(props)
        paletteButton(tree, 'light').props.onClick()
        tree = await p.render(props)
        assert.equal(paletteButton(tree, 'light').props['aria-pressed'], true, 'Light is chosen')
        assert.equal(paletteButton(tree, 'dark').props.disabled, true, 'Dark is now a new dark choice: held')
        assert.equal(sent.length, 0, 'still nothing applied until Apply')
      })
    }
    // a dark deck mode picked at Medium, then High: the level picker holds High (D) - the panel itself shows nothing at Medium
    // E. a finished deck (locked panel)
    for (const level of [...HIGHS, ...NOT_HIGH]) {
      for (const built of ['light', 'dark']) {
        await check(`finished deck: ${name}, level ${level}, built ${built}`, async () => {
          const high = HIGHS.includes(level)
          const theme = built === 'dark' ? { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' } : { mode: 'preset', preset_id: 'minimal', palette_mode: 'light' }
          const p = mountPanel(env); p.publish(level, theme)
          const tree = await p.render(baseProps({ buildThemeSelection: theme, selectionLocked: true, presentationId: 'deck-1' }))
          const action = rebuildButton(tree)
          assert.ok(action, 'the existing-deck action is drawn')
          if (built === 'light') {
            assert.equal(action.props['data-studio-theme-palette-rebuild'], 'dark')
            assert.equal(action.props.disabled, high, '"Rebuild in dark" is greyed at High / Extra High only')
            assert.equal(action.props.title, high ? REASON : undefined)
            if (high) assert.match(String(action.props.className), /cursor-not-allowed/)
            // a held button is a disabled button: the browser sends it no click. Not held: the click stages, as before.
            if (!high) {
              action.props.onClick()
              const after = rebuildButton(await p.render(baseProps({ buildThemeSelection: theme, selectionLocked: true, presentationId: 'deck-1' })))
              assert.equal(after.props['aria-pressed'], true, 'staged at Light / Medium (as before)')
            }
          } else {
            assert.equal(action.props['data-studio-theme-palette-rebuild'], 'light')
            assert.equal(action.props.disabled, false, '"Rebuild in light" is never greyed')
          }
          assert.equal(plainText(tree, REASON), high, 'the sentence shows at High / Extra High only')
          assert.ok(plainText(tree, 'Nothing is rebuilt or sent now.'), 'the existing note stays')
        })
      }
    }
    // a finished deck, switch off or no deck mode control: nothing is greyed
    await check(`finished deck, switch off: ${name}`, async () => {
      const p = mountPanel(withDark(env0)); p.publish('best', { mode: 'preset', preset_id: 'minimal', palette_mode: 'light' })
      const tree = await p.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal', palette_mode: 'light' }, selectionLocked: true }))
      assert.equal(rebuildButton(tree).props.disabled, false); assert.equal(plainText(tree, REASON), false)
    })
  }
  await check('a finished deck, no deck mode control: no sentence, nothing to grey', async () => {
    for (const [, env0] of Object.entries(ENVS)) {
      const p = mountPanel(withFlag(env0)); p.publish('best', { mode: 'preset', preset_id: 'minimal' })
      const tree = await p.render(baseProps({ selectionLocked: true }))
      assert.equal(plainText(tree, REASON), false)
    }
  })
}

// ================================================================ B. flag off is uat
async function flagOffSuite() {
  const SELECTIONS = [
    { mode: 'auto' }, { mode: 'preset', preset_id: 'corporate_light' }, { mode: 'preset', preset_id: 'corporate_dark' }, { mode: 'preset', preset_id: 'gilded_noir', palette_mode: 'light' },
    { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }, { mode: 'custom', primary_hex: '#1e40af', secondary_hex: '#f59e0b' }, { mode: 'custom', primary_hex: '#0a7d4f', palette_mode: 'dark' },
  ]
  const hashOf = async (env, overrides, publish) => {
    const out = []
    for (const selection of SELECTIONS) for (const locked of [false, true]) {
      const p = mountPanel(env, overrides)
      if (publish) p.publish(...publish)
      out.push(sha(ser(await p.render(baseProps({ buildThemeSelection: selection, selectionLocked: locked })))))
    }
    return sha(out.join('\n'))
  }
  const BAD_PUBLISH = ['best', { mode: 'preset', preset_id: 'corporate_dark', palette_mode: 'dark' }]
  const flagValues = [undefined, 'false', '1', 'TRUE', 'true ', '']
  for (const [name, env0] of Object.entries(ENVS)) {
    for (const darkControl of [false, true]) {
      const env = darkControl ? withDark(env0) : env0
      const baseHash = await hashOf(env, BASE_OVERRIDES, null)
      for (const value of flagValues) {
        const e = value === undefined ? env : { ...env, [FLAG]: value }
        await check(`flag off ${JSON.stringify(value)} == uat, whole rendered tree (${name}${darkControl ? ' + deck mode control' : ''}), High and a dark theme published`, async () => assert.equal(await hashOf(e, {}, BAD_PUBLISH), baseHash))
      }
      await check(`control: flag on differs from uat on the same inputs (${name}${darkControl ? ' + deck mode control' : ''})`, async () => assert.notEqual(await hashOf(withFlag(env), {}, BAD_PUBLISH), baseHash))
      // the same hash with the flag on but nothing held (Medium) is the base too
      await check(`flag on at Medium == uat (${name}${darkControl ? ' + deck mode control' : ''})`, async () => assert.equal(await hashOf(withFlag(env), {}, ['balanced', { mode: 'preset', preset_id: 'corporate_dark' }]), baseHash))
    }
  }
  // the level picker's props, and the composer menu
  for (const value of [undefined, 'false', 'TRUE']) {
    const e = value === undefined ? { } : { [FLAG]: value }
    for (const level of ['auto', 'fast', 'balanced', 'best', 'max']) {
      await check(`flag off ${JSON.stringify(value)}: the level picker is uat's (${level})`, async () => assert.equal(await pickerHash(e, {}, level, true), await pickerHash({}, BASE_OVERRIDES, level, false)))
    }
  }
  await check('control: flag on, High on a dark theme: the level picker differs', async () => assert.notEqual(await pickerHash({ [FLAG]: 'true' }, {}, 'fast', true), await pickerHash({}, BASE_OVERRIDES, 'fast', false)))
  for (const value of [undefined, 'false']) {
    const e = value === undefined ? {} : { [FLAG]: value }
    await check(`flag off ${JSON.stringify(value)}: the composer theme menu is uat's`, async () => assert.equal(await menuHash(e, {}, true), await menuHash({}, BASE_OVERRIDES, false)))
  }
  await check('control: flag on, High: the composer theme menu differs', async () => assert.notEqual(await menuHash({ [FLAG]: 'true' }, {}, true), await menuHash({}, BASE_OVERRIDES, false)))
}

// ---------------------------------------------------------------- the level picker and the composer menu
const radix = new Proxy({}, { get: (_, name) => new Proxy({}, { get: (_t, part) => `${String(name)}.${String(part)}` }) })
function mountPicker(env, overrides = {}) {
  const runtime = createRuntime()
  const stubs = { react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, '@radix-ui/react-dialog': radix.dialog, '@radix-ui/react-popover': radix.popover, '@radix-ui/react-slider': radix.slider }
  const world = createWorld({ env, stubs, overrides, globals: { setTimeout: () => 0 } })
  return { runtime, world, mod: world.load(F.levelPicker), publish: (level, theme) => world.load(F.lib).studioHighLightOnly.publish(level, theme) }
}
const PICKER_ENV = { ...{}, [SHELL]: 'true', NEXT_PUBLIC_AGENT_MODE: 'true', NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true', NEXT_PUBLIC_STUDIO_THINKING_LEVELS: 'true', NEXT_PUBLIC_STUDIO_THINKING_LEVELS_DIRECT_PREVIEW: 'true', NEXT_PUBLIC_STUDIO_THINKING_LEVELS_DIRECT_LIVE: 'true', NEXT_PUBLIC_STUDIO_THINKING_LEVELS_MAX_LIVE: 'true' }
async function pickerHash(env, overrides, level, publish) {
  const m = mountPicker({ ...PICKER_ENV, ...env }, overrides)
  if (publish) m.publish('best', { mode: 'preset', preset_id: 'corporate_dark', palette_mode: 'dark' })
  const calls = []
  const el = m.runtime.call(m.mod.LevelPicker, { value: level, plan: 'premium', onChange: l => calls.push(l) })
  const props = el.props
  props.onCommit(3); props.onCommit(0)
  return sha(ser({ props, calls }))
}
function mountMenu(env, overrides = {}) {
  const runtime = createRuntime()
  const stubs = {
    react: { ...runtime.react, useSyncExternalStore: runtime.react.useSyncExternalStore }, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons,
    '@/lib/studio-theme-delete-undo': { STUDIO_THEME_DELETE_UNDO_ENABLED: false, STUDIO_THEME_DELETE_UNDO_MS: 8000, themeDeleteUndo: {} },
    '@/hooks/use-theme-profiles': {}, '@/hooks/use-toast': {}, '@/components/ui/toast': {},
  }
  const world = createWorld({ env, stubs, overrides })
  return { runtime, world, mod: world.load(F.menu), publish: (level, theme) => world.load(F.lib).studioHighLightOnly.publish(level, theme) }
}
const MENU_PRESETS = [...DARK_ONLY, ...LIGHT_PRESETS].map(id => ({ preset_id: id, name: id.replace(/_/g, ' '), description: `${id} description` }))
const SAVED = [
  { id: 's-light', name: 'Saved light', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'minimal' } },
  { id: 's-dark', name: 'Saved dark', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' } },
  { id: 's-brand-dark', name: 'Saved brand dark', is_standard: false, theme_payload: { mode: 'custom', primary_hex: '#ff6600', palette_mode: 'dark' } },
]
const menuProps = (over = {}) => ({
  view: 'choices', onView() {}, onClose() {}, selection: { mode: 'preset', preset_id: 'minimal' }, presets: MENU_PRESETS, presetsLoading: false, presetsError: false, themes: SAVED, selectedId: null,
  onPreset() {}, onSaved() {}, hex: '#1e40af', onHex() {}, locked: false, lockReason: null, readBusy: false, readFailed: false, readEmpty: false, onRefresh() {}, name: '', onName() {}, asStandard: false,
  onAsStandard() {}, mutation: null, onSave() {}, onSetStandard() {}, onClearStandard() {}, onDelete() {}, ...over,
})
async function menuHash(env, overrides, publish) {
  const m = mountMenu(env, overrides)
  if (publish) m.publish('best', { mode: 'preset', preset_id: 'minimal' })
  const out = []
  for (const extra of [{}, { simple: true }, { dropdowns: true }, { simple: true, dropdowns: true }]) {
    const rendered = ser(m.runtime.render(m.mod.StudioThemeMenu, menuProps(extra)))
    out.push(sha(rendered))
  }
  return sha(out.join('\n'))
}

async function levelPickerSuite() {
  for (const [name, [theme, dark]] of Object.entries(THEMES)) {
    for (const current of ['auto', 'fast', 'balanced', 'best', 'max']) {
      await check(`level picker on ${name}, level ${current}`, async () => {
        const m = mountPicker({ ...PICKER_ENV, [FLAG]: 'true' })
        m.publish(current, theme)
        const calls = []
        const props = m.runtime.call(m.mod.LevelPicker, { value: current, plan: 'premium', onChange: l => calls.push(l) }).props
        const stops = Object.fromEntries(props.view.stops.map(stop => [stop.id, stop]))
        assert.deepEqual(Object.keys(stops), ['fast', 'balanced', 'best', 'max'])
        for (const id of ['fast', 'balanced']) assert.equal(stops[id].disabled, false, `${id} is never held`)
        for (const id of HIGHS) {
          const held = dark && current !== id
          assert.equal(stops[id].disabled, held, `${id} held=${held}`)
          assert.equal(stops[id].reason, held ? REASON : undefined)
        }
        // choosing: the stops are fast, balanced, best, max = 0..3. A held stop calls nothing; the others call onChange with their level.
        for (const [index, id] of ['fast', 'balanced', 'best', 'max'].entries()) {
          calls.length = 0
          props.onCommit(index)
          const held = HIGHS.includes(id) && dark && current !== id
          assert.deepEqual(calls, held || id === current ? [] : [id], `choose ${id}: ${held ? 'held, nothing is called' : id === current ? 'already chosen, nothing is called' : 'called'}`)
        }
        // the sentence: when High / Extra High is chosen with a dark theme the line says it
        assert.equal(props.view.line === REASON, dark && HIGHS.includes(current), 'the line says the sentence in the both-chosen state only')
        // reset to Auto is never held
        calls.length = 0
        props.onReset()
        assert.deepEqual(calls, current === 'auto' ? [] : ['auto'])
        // render itself switched nothing
        assert.deepEqual(calls.filter(l => l !== 'auto'), [])
      })
    }
  }
  await check('level picker: dragging onto a held stop shows the sentence', async () => {
    const m = mountPicker({ ...PICKER_ENV, [FLAG]: 'true' })
    m.publish('fast', { mode: 'preset', preset_id: 'corporate_dark' })
    const rt = m.runtime
    let props = rt.call(m.mod.LevelPicker, { value: 'fast', plan: 'premium', onChange() {} }).props
    props.onDraft(3)
    props = rt.call(m.mod.LevelPicker, { value: 'fast', plan: 'premium', onChange() {} }).props
    assert.equal(props.draft, 3)
    assert.equal(props.view.line, REASON)
    assert.match(props.view.valueText, new RegExp(REASON.replace(/\./g, '\\.')))
    assert.equal(props.view.title, 'Max')
  })
  await check('level picker: a light theme holds nothing, at every level', async () => {
    for (const theme of [{ mode: 'preset', preset_id: 'minimal' }, { mode: 'auto' }, { mode: 'custom', primary_hex: '#1e40af', palette_mode: 'both' }]) for (const current of ['auto', 'fast', 'balanced', 'best', 'max']) {
      const m = mountPicker({ ...PICKER_ENV, [FLAG]: 'true' }); m.publish(current, theme)
      const props = m.runtime.call(m.mod.LevelPicker, { value: current, plan: 'premium', onChange() {} }).props
      assert.ok(props.view.stops.every(stop => stop.disabled === false && stop.reason === undefined))
    }
  })
}

async function menuSuite() {
  for (const variant of [{ name: 'list', extra: { simple: true } }, { name: 'full list', extra: {} }]) {
    for (const level of ['auto', 'fast', 'balanced', 'best', 'max']) {
      for (const selection of [{ mode: 'preset', preset_id: 'minimal' }, { mode: 'preset', preset_id: 'corporate_dark' }]) {
        await check(`composer menu (${variant.name}), level ${level}, ${selection.preset_id} chosen`, () => {
          const m = mountMenu({ [FLAG]: 'true' }); m.publish(level, selection)
          const tree = m.runtime.render(m.mod.StudioThemeMenu, menuProps({ ...variant.extra, selection }))
          const choice = id => flat(tree).find(node => node.props?.['data-studio-theme-choice'] === id)
          const high = HIGHS.includes(level)
          for (const id of DARK_ONLY) {
            const node = choice(`preset:${id}`)
            const held = high && !(selection.preset_id === id)
            assert.equal(node.props.disabled, held, `${id} held=${held}`)
            assert.equal(node.props.title === REASON, held)
          }
          for (const id of LIGHT_PRESETS) assert.equal(choice(`preset:${id}`).props.disabled, false)
          assert.equal(choice('auto').props.disabled, false)
          assert.equal(choice('saved:s-light').props.disabled, false)
          assert.equal(choice('saved:s-dark').props.disabled, high, 'a saved dark theme is held')
          assert.equal(choice('saved:s-brand-dark').props.disabled, high, 'a saved dark brand theme is held')
          assert.equal(noteNodes(tree).length, high ? 1 : 0, 'one status note at High / Extra High')
        })
      }
    }
  }
  await check('composer menu: a saved dark theme that is chosen is not held; held clicks reach no handler', () => {
    const m = mountMenu({ [FLAG]: 'true' }); m.publish('best', { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' })
    const calls = []
    const tree = m.runtime.render(m.mod.StudioThemeMenu, menuProps({ selectedId: 's-dark', selection: { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' }, onPreset: id => calls.push(['preset', id]), onSaved: id => calls.push(['saved', id]) }))
    const choice = id => flat(tree).find(node => node.props?.['data-studio-theme-choice'] === id)
    assert.equal(choice('saved:s-dark').props.disabled, false)
    assert.equal(choice('saved:s-brand-dark').props.disabled, true)
    assert.equal(choice('preset:corporate_dark').props.disabled, true)
    assert.equal(calls.length, 0)
  })
  for (const level of ['fast', 'best']) {
    await check(`composer menu (dropdowns), level ${level}: the options carry blocked`, () => {
      const m = mountMenu({ [FLAG]: 'true' }); m.publish(level, { mode: 'preset', preset_id: 'minimal' })
      // the real dropdown picker is replaced by a spy: the options are what the menu hands it
      const seen = []
      const runtime = createRuntime()
      const stubs = { react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, '@/lib/studio-theme-delete-undo': { STUDIO_THEME_DELETE_UNDO_ENABLED: false, STUDIO_THEME_DELETE_UNDO_MS: 8000, themeDeleteUndo: {} }, '@/hooks/use-theme-profiles': {}, '@/hooks/use-toast': {}, '@/components/ui/toast': {} }
      const world = createWorld({ env: { [FLAG]: 'true' }, stubs })
      stubs['@/components/theme-dropdown-picker'] = { ThemeDropdownPicker: props => { seen.push(props); return null } }
      world.load(F.lib).studioHighLightOnly.publish(level, { mode: 'preset', preset_id: 'minimal' })
      const { StudioThemeMenu } = world.load(F.menu)
      runtime.render(StudioThemeMenu, menuProps({ dropdowns: true, simple: true }))
      const [deckster, mine] = seen
      const high = level === 'best'
      for (const option of deckster.options) assert.equal(option.blocked, high && DARK_ONLY.includes(option.id) ? REASON : undefined, `deckster option ${option.id}`)
      for (const option of mine.options) assert.equal(option.blocked, high && option.id !== 's-light' ? REASON : undefined, `my theme ${option.id}`)
      void m
    })
  }
}

// ---------------------------------------------------------------- the dropdown picker itself
async function dropdownPickerSuite() {
  const mount = () => {
    const runtime = createRuntime()
    const stubs = { react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, '@/lib/utils': { cn } }
    const world = createWorld({ stubs })
    return { runtime, mod: world.load(F.dropdown) }
  }
  const options = [
    { id: 'auto', name: 'Auto', hint: 'Director picks for you', swatches: [], current: false },
    { id: 'minimal', name: 'Minimal', hint: 'Minimal light', swatches: ['#111111'], current: false },
    { id: 'corporate_dark', name: 'Corporate Dark', hint: 'Dark', swatches: ['#000000'], current: false, blocked: REASON },
  ]
  await check('dropdown picker: a blocked option is aria-disabled, carries the sentence as its title, and a click or Enter on it chooses nothing', () => {
    const { runtime, mod } = mount()
    const chosen = []
    const props = { options, selectedId: 'minimal', locked: false, onSelect: id => chosen.push(id), preview: { kind: 'auto' } }
    let tree = runtime.render(mod.ThemeDropdownPicker, props)
    flat(tree).find(node => node.props?.role === 'combobox').props.onClick({ currentTarget: { select() {} } })
    tree = runtime.render(mod.ThemeDropdownPicker, props)
    const option = id => flat(tree).find(node => node.props?.role === 'option' && node.props['data-studio-theme-preset'] === id)
    assert.equal(option('corporate_dark').props['aria-disabled'], true)
    assert.equal(option('corporate_dark').props.title, REASON)
    assert.equal(option('corporate_dark').props['data-blocked'], 'true')
    assert.equal(option('minimal').props['aria-disabled'], undefined)
    assert.equal(option('minimal').props.title, 'Minimal light')
    option('corporate_dark').props.onClick()
    assert.deepEqual(chosen, [], 'nothing is chosen')
    option('minimal').props.onClick()
    assert.deepEqual(chosen, ['minimal'])
  })
  await check('dropdown picker: options without `blocked` are drawn as before (the base picker\'s tree)', () => {
    const plain = options.map(({ blocked, ...rest }) => rest)
    const a = mount(), b = (() => { const runtime = createRuntime(); const world = createWorld({ stubs: { react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, '@/lib/utils': { cn } }, overrides: BASE_OVERRIDES }); return { runtime, mod: world.load(F.dropdown) } })()
    const props = { options: plain, selectedId: 'minimal', locked: false, onSelect() {}, preview: { kind: 'auto' } }
    const open = ({ runtime, mod }) => { runtime.render(mod.ThemeDropdownPicker, props); flat(runtime.render(mod.ThemeDropdownPicker, props)).find(node => node.props?.role === 'combobox').props.onClick({ currentTarget: { select() {} } }); return ser(runtime.render(mod.ThemeDropdownPicker, props)) }
    assert.equal(open(a), open(b))
  })
}

// ================================================================ G. nothing is switched by itself; H. sources
async function sourcesSuite() {
  const lib = read(F.lib)
  const code = lib.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  await check('the helper holds no handler, storage, network or timer: it only answers and mirrors', () => {
    assert.doesNotMatch(code, /\bonChange\b|\bonBuildThemeChange\b|\bonStage\b|\bonPreset\b|\bonSaved\b|\blocalStorage\b|\bsessionStorage\b|\bfetch\s*\(|\bsetTimeout\b|\bsetInterval\b|\bWebSocket\b|\bdocument\b|\bwindow\b/)
    assert.equal((code.match(/^import\b.*$/gm) ?? []).length, 2, 'two imports: react, the dark toggle')
    assert.match(code, /from 'react'/); assert.match(code, /from '@\/lib\/studio-theme-dark-toggle'/)
  })
  await check('the flag has one literal and is read in one function', () => {
    assert.equal(code.split('process.env.NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED').length - 1, 1)
    assert.match(code, /=== 'true'/)
  })
  await check('the sentence is CHIEF\'s and appears once in the app code', () => {
    assert.equal(code.split(REASON).length - 1, 1)
    for (const rel of EDITED) assert.equal(read(rel).includes(REASON), false, `${rel} takes it from the helper`)
  })
  for (const rel of HIGH_LIGHT_ONLY_FILES) {
    await check(`${rel}: taking the marked lines out gives uat's file back byte for byte`, () => {
      const now = read(rel)
      assert.ok(HIGH_LIGHT_ONLY_MARKER_RE.test(now), 'has marked lines')
      assert.equal(peelBoth(rel, now), baseText(rel))
    })
    await check(`${rel}: no marked line is lost by the strip of a file it does not own`, () => assert.equal(stripHighLightOnly('app/builder/page.tsx', 'x // HIGH-LIGHT-ONLY\ny'), 'x // HIGH-LIGHT-ONLY\ny'))
  }
  await check('the .env.example block is the exact text, with the flag default "false"', () => {
    assert.match(HIGH_LIGHT_ONLY_ENV_BLOCK, /^NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED="false"$/m)
    const env = read('.env.example')
    if (env.includes('NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED')) assert.ok(env.includes(HIGH_LIGHT_ONLY_ENV_BLOCK), 'when listed, the exact block')
  })
  await check('the strip also takes the registry line, the package.json line and the env block out', () => {
    const registry = "  ...(await import('./studio-high-light-only-strip.mjs')).HIGH_LIGHT_ONLY_SCOPE_FILES, // LATER-CHANGE: DECK-1, Studio high levels light only (NEXT_PUBLIC_STUDIO_HIGH_LEVELS_LIGHT_ONLY_ENABLED)\n  // one line per later change, above this comment\n"
    assert.equal(stripHighLightOnly('scripts/studio-later-changes.mjs', registry), '  // one line per later change, above this comment\n')
    assert.equal(stripHighLightOnly('package.json', '    "a": "b",\n    "test:studio-high-light-only": "node scripts/test-studio-high-light-only.mjs",\n    "c": "d"\n'), '    "a": "b",\n    "c": "d"\n')
    assert.equal(stripHighLightOnly('.env.example', `X="1"\n\n${HIGH_LIGHT_ONLY_ENV_BLOCK}`), 'X="1"\n')
    assert.equal(stripHighLightOnly('.env.example', `X="1"\n\n${HIGH_LIGHT_ONLY_ENV_BLOCK}\n# next\nY="2"\n`), 'X="1"\n\n# next\nY="2"\n', 'in the middle of the file')
  })
  // the wiring (pins on the real sources): where each part reads the mirror, where it is published, and what is gated
  const pin = (rel, re, why) => check(`wiring: ${why}`, () => assert.match(read(rel), re))
  await pin(F.input, /if \(HIGH_LIGHT_ONLY_ENABLED\) useLayoutEffect\(\(\) => \{ studioHighLightOnly\.publish\(studioThinkingLevels\?\.value, buildTheme\) \}\)/, 'the composer publishes the speed and the build theme, only with the flag on, in a layout effect (before any child effect)')
  await pin(F.panel, /const lightOnly = HIGH_LIGHT_ONLY_ENABLED \? useHighLightOnlyFacts\(\) : null/, 'the theme panel reads the mirror only with the flag on')
  await pin(F.levelPicker, /const lightOnly = HIGH_LIGHT_ONLY_ENABLED \? useHighLightOnlyFacts\(\) : null/, 'the level picker reads the mirror only with the flag on')
  await pin(F.box, /const lightOnly = HIGH_LIGHT_ONLY_ENABLED \? useHighLightOnlyFacts\(\) : null/, 'the speed menu reads the mirror only with the flag on')
  await pin(F.menu, /const lightOnly = HIGH_LIGHT_ONLY_ENABLED \? useHighLightOnlyFacts\(\) : null/, 'the composer theme menu reads the mirror only with the flag on')
  await pin(F.box, /levelHeld\(true, want, lightOnly\.theme, levels\.value\)\) \{ r\.speedSteps = 12; return \}/, 'a remembered High or Extra High is not put back on a dark theme')
  await pin(F.levelPicker, /if \(lightOnly && levelHeld\(true, level, lightOnly\.theme, value\)\) return/, 'a held level is not chosen')
  await check('nothing is switched by itself: only the composer publishes (read-only mirror), and no edited file passes a new handler call to a theme or a level', () => {
    const walk = dir => fs.readdirSync(path.join(repoRoot, dir), { withFileTypes: true }).flatMap(entry => entry.name === 'node_modules' || entry.name === '.next' || entry.name.startsWith('.') ? [] : entry.isDirectory() ? walk(path.posix.join(dir, entry.name)) : /\.(tsx?|mjs)$/.test(entry.name) ? [path.posix.join(dir, entry.name)] : [])
    const callers = ['components', 'app', 'hooks', 'lib'].flatMap(walk).filter(rel => rel !== F.lib && /studioHighLightOnly\s*\.\s*publish\s*\(/.test(read(rel)))
    assert.deepEqual(callers, [F.input], 'the mirror is written from the composer only')
    // every added line of the edited components, with the marker: none calls a handler that changes the theme or the level
    for (const rel of EDITED.filter(file => file !== F.lib)) {
      const added = read(rel).split('\n').filter(line => HIGH_LIGHT_ONLY_MARKER_RE.test(line)).join('\n')
      assert.doesNotMatch(added, /\bonBuildThemeChange\s*\(|\bonChange\s*\(|\bpickThinkingLevel\b|\bsetBuildTheme\b|\bonPreset\s*\(|\bonSaved\s*\(|\bonSelect\s*\(|\bchooseSpeed\b/, `${rel}: an added line calls a choosing handler`)
    }
  })
  await check('no file outside the list is touched by this change (the set of changed files against uat)', () => {
    const listed = new Set([...HIGH_LIGHT_ONLY_FILES, 'lib/studio-high-light-only.ts', 'scripts/studio-high-light-only-strip.mjs', 'scripts/test-studio-high-light-only.mjs'])
    let changed = []
    try { changed = git('diff', '--name-only', `${HIGH_LIGHT_ONLY_BASE_COMMIT}..HEAD`).split('\n').filter(Boolean) } catch { return }
    const others = OTHER_STRIP ? OTHER_STRIP.SIMPLE_SLIDE_SCOPE_FILES : new Set() // the joined change's own files are its, not this one's
    for (const rel of changed) assert.ok(listed.has(rel) || others.has(rel) || ['scripts/studio-later-changes.mjs', 'package.json', '.env.example'].includes(rel), `unexpected file ${rel}`)
  })
}

// ================================================================ mutants
async function mutantSuite() {
  const run = async (label, edits, suites) => mutant(label, async () => {
    const overrides = {}
    for (const [rel, from, to] of edits) overrides[rel] = swap(overrides[rel] ?? read(rel), from, to)
    await suites(overrides)
  })
  const MUTANT_SUITE = async overrides => {
    // a compact run of the checks that read behaviour: panel, deck mode control, finished deck, level picker, speed rows, menu
    const e = withFlag(withDark({ [SHELL]: 'true', [PICKER]: 'true', [CANON]: 'true' }))
    const plain = withFlag(withDark({ [SHELL]: 'true', [CANON]: 'true' }))
    const p = mountPanel(e, overrides); p.publish('best', { mode: 'preset', preset_id: 'minimal' })
    let tree = await p.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal' } }))
    assert.equal(presetNode(tree, 'corporate_dark').props.disabled, true, 'dark preset held (tiles)')
    assert.equal(presetNode(tree, 'minimal').props.disabled, false)
    assert.equal(paletteButton(tree, 'dark').props.disabled, true, 'Dark held')
    assert.equal(paletteButton(tree, 'dark').props.title, REASON, 'Dark says why')
    assert.equal(paletteButton(tree, 'light').props.disabled, false)
    assert.ok(plainText(tree, REASON))
    const pp = mountPanel(plain, overrides); pp.publish('max', { mode: 'preset', preset_id: 'minimal' })
    tree = await pp.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal' } }))
    assert.equal(presetNode(tree, 'gilded_noir').props.disabled, true, 'dark preset held (plain)')
    assert.equal(presetNode(tree, 'gilded_noir').props.title, REASON)
    const lo = mountPanel(e, overrides); lo.publish('balanced', { mode: 'preset', preset_id: 'minimal' })
    tree = await lo.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal' } }))
    assert.equal(presetNode(tree, 'corporate_dark').props.disabled, false, 'Medium holds nothing')
    assert.equal(paletteButton(tree, 'dark').props.disabled, false)
    const fin = mountPanel(e, overrides); fin.publish('best', { mode: 'preset', preset_id: 'minimal', palette_mode: 'light' })
    tree = await fin.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal', palette_mode: 'light' }, selectionLocked: true }))
    assert.equal(rebuildButton(tree).props.disabled, true, 'finished deck: Rebuild in dark held')
    const both = mountPanel(e, overrides); both.publish('best', { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' })
    tree = await both.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal', palette_mode: 'dark' } }))
    assert.equal(paletteButton(tree, 'dark').props.disabled, false, 'both chosen: Dark is the choice made, not held')
    assert.equal(paletteButton(tree, 'dark').props['aria-pressed'], true)
    const lp = mountPicker({ ...PICKER_ENV, [FLAG]: 'true' }, overrides); lp.publish('fast', { mode: 'preset', preset_id: 'corporate_dark' })
    const calls = []
    const lprops = lp.runtime.call(lp.mod.LevelPicker, { value: 'fast', plan: 'premium', onChange: l => calls.push(l) }).props
    assert.equal(lprops.view.stops.find(s => s.id === 'best').disabled, true, 'level picker: High held')
    lprops.onCommit(2)
    assert.deepEqual(calls, [], 'a held level is not chosen')
    const lp2 = mountPicker({ ...PICKER_ENV, [FLAG]: 'true' }, overrides); lp2.publish('best', { mode: 'preset', preset_id: 'corporate_dark' })
    const props2 = lp2.runtime.call(lp2.mod.LevelPicker, { value: 'best', plan: 'premium', onChange() {} }).props
    assert.equal(props2.view.stops.find(s => s.id === 'best').disabled, false, 'both chosen: the level already chosen is not held')
    assert.equal(props2.view.stops.find(s => s.id === 'max').disabled, true, 'but the other high level is')
    const lib = createWorld({ stubs: { react: createRuntime().react }, env: { [FLAG]: 'true' }, overrides }).load(F.lib)
    assert.equal(lib.themeIsDark({ mode: 'custom', palette_mode: 'dark' }), true, 'a custom dark theme is dark')
    assert.equal(lib.themeIsDark({ mode: 'preset', preset_id: 'mission_amber' }), true)
    assert.equal(lib.themeIsDark({ mode: 'preset', preset_id: 'minimal', palette_mode: 'both' }), false)
    assert.equal(lib.isHighLevel('max'), true); assert.equal(lib.isHighLevel('balanced'), false)
    const rows = lib.speedRowsWithLightOnly([{ level: 'best', state: 'selectable', selected: false, line: 'x' }, { level: 'balanced', state: 'selectable', selected: false, line: 'y' }], { palette_mode: 'dark' }, 'auto', true)
    assert.equal(rows[0].state, 'refused'); assert.equal(rows[1].state, 'selectable')
    const mm = mountMenu({ [FLAG]: 'true' }, overrides); mm.publish('best', { mode: 'preset', preset_id: 'minimal' })
    const mt = mm.runtime.render(mm.mod.StudioThemeMenu, menuProps({ simple: true }))
    assert.equal(flat(mt).find(node => node.props?.['data-studio-theme-choice'] === 'preset:corporate_dark').props.disabled, true, 'menu: dark preset held')
    const off = mountPanel(withDark({ [SHELL]: 'true', [PICKER]: 'true', [CANON]: 'true' }), overrides); off.publish('best', { mode: 'preset', preset_id: 'corporate_dark' })
    tree = await off.render(baseProps({ buildThemeSelection: { mode: 'preset', preset_id: 'minimal' } }))
    assert.equal(presetNode(tree, 'corporate_dark').props.disabled, false, 'flag off: nothing held')
  }
  await check('the mutant checks pass on the real sources', () => MUTANT_SUITE({}))
  await run('the helper holds nothing (darkChoiceHeld false)', [[F.lib, 'return on && isHighLevel(level) && choiceIsDark && !choiceIsCurrent', 'return false']], MUTANT_SUITE)
  await run('High is not a high level', [[F.lib, "level === 'best' || level === 'max'", "level === 'max'"]], MUTANT_SUITE)
  await run('Extra High is not a high level', [[F.lib, "level === 'best' || level === 'max'", "level === 'best'"]], MUTANT_SUITE)
  await run('a custom dark theme is not dark', [[F.lib, "theme.palette_mode === 'dark' || isDarkOnlyPreset(theme)", 'isDarkOnlyPreset(theme)']], MUTANT_SUITE)
  await run('a dark-only preset is not dark', [[F.lib, "theme.palette_mode === 'dark' || isDarkOnlyPreset(theme)", "theme.palette_mode === 'dark'"]], MUTANT_SUITE)
  await run('both counts as dark', [[F.lib, "theme.palette_mode === 'dark' ||", "theme.palette_mode === 'dark' || theme.palette_mode === 'both' ||"]], MUTANT_SUITE)
  await run('the chosen level is held too', [[F.lib, 'optionLevel !== currentLevel', 'true']], MUTANT_SUITE)
  await run('the flag is read as on', [[F.lib, "=== 'true'\n  } catch", "!== 'x'\n  } catch"]], MUTANT_SUITE)
  await run('a plan-refused row is overwritten with the sentence', [[F.lib, "row.state === 'selectable' && levelHeld(on, row.level, theme, currentLevel)", 'levelHeld(on, row.level, theme, currentLevel)']], async overrides => {
    const lib = createWorld({ stubs: { react: createRuntime().react }, env: { [FLAG]: 'true' }, overrides }).load(F.lib)
    const shown = lib.speedRowsWithLightOnly([{ level: 'max', state: 'refused', selected: false, line: 'Max is on the Max plan.' }], { palette_mode: 'dark' }, 'balanced', true)
    assert.equal(shown[0].line, 'Max is on the Max plan.')
  })
  await run('a plan-refused stop is overwritten with the sentence', [[F.lib, 'if (stop.disabled || !levelHeld(on, stop.id, theme, currentLevel)) return stop', 'if (!levelHeld(on, stop.id, theme, currentLevel)) return stop']], async overrides => {
    const lib = createWorld({ stubs: { react: createRuntime().react }, env: { [FLAG]: 'true' }, overrides }).load(F.lib)
    const stops = lib.stopsWithLightOnly([{ id: 'max', disabled: true }, { id: 'best', disabled: false }], { palette_mode: 'dark' }, 'balanced', true)
    assert.equal(stops[0].reason, undefined); assert.equal(stops[1].reason, REASON)
  })
  await run('the speed rows hold nothing', [[F.lib, "return { ...row, state: 'refused', line: HIGH_LIGHT_ONLY_REASON }", 'return row']], MUTANT_SUITE)
  await run('the level view holds nothing', [[F.lib, "return { ...stop, disabled: true, reason: HIGH_LIGHT_ONLY_REASON }", 'return stop']], MUTANT_SUITE)
  await run('the panel does not hold the tiles', [[F.panel, 'disabled={locked || Boolean(card.held)}', 'disabled={locked}']], MUTANT_SUITE)
  await run('the panel does not hold the plain buttons', [[F.panel, 'disabled={selectionLocked || Boolean(held)}', 'disabled={selectionLocked}']], MUTANT_SUITE)
  await run('the panel hands no highNote to the control', [[F.panel, '{...(highNote ? { highNote } : {})}', '']], MUTANT_SUITE)
  await run('the control does not hold Dark (draft)', [[F.control, "const blocked = (lightDisabled && value === 'light') || (darkHeld && value === 'dark')", "const blocked = lightDisabled && value === 'light'"]], MUTANT_SUITE)
  await run('the control does not hold Rebuild in dark', [[F.control, "const rebuildBlocked = (lightDisabled && otherPaletteMode(mode) === 'light') || darkHeld", "const rebuildBlocked = lightDisabled && otherPaletteMode(mode) === 'light'"]], MUTANT_SUITE)
  await run('the control holds the dark mode even when it is the choice made', [[F.control, "const darkHeld = Boolean(highNote) && mode !== 'dark'", 'const darkHeld = Boolean(highNote)']], MUTANT_SUITE)
  await run('the control has no reason as title', [[F.control, "title={blocked ? (darkHeld && value === 'dark' ? HIGH_LIGHT_ONLY_REASON : DARK_ONLY_REASON) : undefined}", 'title={blocked ? DARK_ONLY_REASON : undefined}']], MUTANT_SUITE)
  await run('the level picker lets a held level through', [[F.levelPicker, 'if (lightOnly && levelHeld(true, level, lightOnly.theme, value)) return', '']], MUTANT_SUITE)
  await run('the level picker shows no held stops', [[F.levelPicker, 'const view = lightOnly ? viewWithLightOnly(thinkingView(value, plan), value, lightOnly.theme) : thinkingView(value, plan)', 'const view = thinkingView(value, plan)']], MUTANT_SUITE)
  await run('the menu holds no rows', [[F.menu, 'disabled={disabled || Boolean(heldRow(id))}', 'disabled={disabled}']], MUTANT_SUITE)
  await run('the dropdown picker lets a blocked option through', [[F.dropdown, "if (options.some(option => option.id === id && option.blocked)) return", '']], async overrides => {
    const runtime = createRuntime()
    const world = createWorld({ stubs: { react: runtime.react, 'react/jsx-runtime': jsxRuntime, 'lucide-react': icons, '@/lib/utils': { cn } }, overrides })
    const mod = world.load(F.dropdown)
    const chosen = []
    const props = { options: [{ id: 'a', name: 'A', hint: '', swatches: [], current: false }, { id: 'b', name: 'B', hint: '', swatches: [], current: false, blocked: REASON }], selectedId: 'a', locked: false, onSelect: id => chosen.push(id), preview: { kind: 'auto' } }
    let tree = runtime.render(mod.ThemeDropdownPicker, props)
    flat(tree).find(node => node.props?.role === 'combobox').props.onClick({ currentTarget: { select() {} } })
    tree = runtime.render(mod.ThemeDropdownPicker, props)
    flat(tree).find(node => node.props?.role === 'option' && node.props['data-studio-theme-preset'] === 'b').props.onClick()
    assert.deepEqual(chosen, [])
  })
  await run('the strip leaves a marked line', [[F.panel, "  const lightOnly = HIGH_LIGHT_ONLY_ENABLED ? useHighLightOnlyFacts() : null // HIGH-LIGHT-ONLY\n", "  const lightOnly = HIGH_LIGHT_ONLY_ENABLED ? useHighLightOnlyFacts() : null\n"]], async overrides => {
    assert.equal(stripHighLightOnly(F.panel, overrides[F.panel]), baseText(F.panel))
  })
}

// ================================================================ run
await helperSuite()
await panelSuite()
await bothDirectionsSuite()
await flagOffSuite()
await levelPickerSuite()
await menuSuite()
await dropdownPickerSuite()
await sourcesSuite()
await mutantSuite()

console.log(`${passed} checks passed, ${failed.length} failed; ${caught} mutants caught, ${missed.length} missed`)
if (failed.length || missed.length) { for (const label of [...failed, ...missed]) console.error(`  ${label}`); process.exit(1) }
