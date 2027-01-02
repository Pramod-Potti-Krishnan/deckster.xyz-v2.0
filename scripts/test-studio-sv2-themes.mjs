// Studio sections v2, Themes & brand (design sections-v2/themes, frozen 17 Dec 2026): source-reading checks. No browser, no network, no service call.
//   1. the switch off keeps the old page byte for byte (one added branch, the old render untouched)
//   2. every screen of the design (TH-1 .. TH-24) has a component or a state that draws it
//   3. every control has a handler, or the piece says Coming soon
//   4. no hard-coded URL, no fetch of its own, no new NEXT_PUBLIC_*_URL; data calls only through the existing hooks
//   5. the colour rules still keep text readable on all ten shipped themes
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import ts from 'typescript'
import { stripThemeActions135, THEME_ACTIONS_135_APP } from './studio-135-theme-actions-strip.mjs'

const root = new URL('../', import.meta.url)
const read = name => fs.readFileSync(new URL(name, root), 'utf8')
const dir = 'components/studio-sections-v2/themes/'
const files = fs.readdirSync(new URL(dir, root)).filter(f => /\.(tsx?|css)$/.test(f))
const code = files.filter(f => /\.tsx?$/.test(f))
const src = Object.fromEntries(files.map(f => [f, read(dir + f)]))
const all = code.map(f => src[f]).join('\n')
let n = 0
const ok = (name, fn) => { fn(); n++; console.log('ok', name) }

// ---------------------------------------------------------------- 1. the switch off keeps the old page
ok('template: one branch on studioSv2On("themes"); page.tsx and layout.tsx are the old files untouched', () => {
  const tpl = read('app/(app)/studio/themes/template.tsx')
  assert.equal((tpl.match(/studioSv2On\(/g) || []).length, 1, 'one call')
  assert.ok(tpl.includes("if (studioSv2On('themes')) { requireStudioLibraryAccess(); return <Sv2ThemesGate /> }\n  return <>{children}</>"))
  assert.ok(!/process\.env|fetch\(|use client/.test(tpl))
  const layout = read('app/(app)/studio/themes/layout.tsx')
  assert.ok(!/sections-v2|studioSv2On/.test(layout))
  const page = read('app/(app)/studio/themes/page.tsx')
  assert.equal(page, `import { requireStudioLibraryAccess } from '@/components/studio-libraries/access'
import { StudioLibraryAccountBoundary } from '@/components/studio-libraries/library-account-boundary'
import { ThemesWorkspace } from '@/components/studio-libraries/themes-workspace'

export default async function StudioThemesPage() {
  requireStudioLibraryAccess()
  return <StudioLibraryAccountBoundary><ThemesWorkspace /></StudioLibraryAccountBoundary>
}
`)
  assert.ok(!/studio-sections-v2/.test(page))
})
ok('the old workspace is not edited here', () => { assert.ok(!/studio-sections-v2/.test(read('components/studio-libraries/themes-workspace.tsx'))) })
ok('the switch is the frame\'s (default off), not a new flag', () => {
  const sw = read('lib/studio-sections-v2.ts')
  assert.match(sw, /STUDIO_SV2_THEMES = process\.env\.NEXT_PUBLIC_STUDIO_SV2_THEMES === 'true'/)
  assert.ok(!/NEXT_PUBLIC_STUDIO_SV2/.test(all), 'the section reads its switch only through studioSv2On in the template')
})

// ---------------------------------------------------------------- 2. every screen has a component
const SCREENS = [
  ['TH-1 First visit', 'None yet'],
  ['TH-2 Library with saved themes', 'themeFromProfile'],
  ['TH-3 Library, default on its card', 'Your default'],
  ['TH-4 Search with nothing found', 'No theme has that name'],
  ['TH-5 A theme opened (five slides, parts)', 'Select a part to see it marked on the slide.'],
  ['TH-6 The same theme on a chart', 'aria-label="Slides"'],
  ['TH-7 One part marked on the slide', 'm-${part}'],
  ['TH-8 Its dark slides', 'This theme is dark only'],
  ['TH-9 A slide, larger', 'slide, ${i + 1} of 5'],
  ['TH-10 Make a theme 1 Start from', 'Pick the one closest to what you want.'],
  ['TH-11 Make a theme 2 Colours', 'Worked out from your three.'],
  ['TH-12 Make a theme 3 Fonts', 'THEME_FONT_FAMILIES.map'],
  ['TH-13 Make a theme 4 Logo and footer', 'Footer text'],
  ['TH-14 Make a theme 5 Name and save', 'Use it for all my new decks'],
  ['TH-15 Name already used', 'You already have a theme called'],
  ['TH-16 Saving', 'Saving your theme'],
  ['TH-17 Saved', 'is saved'],
  ['TH-18 It could not be saved', 'It could not be saved. Your theme is still here.'],
  ['TH-19 Leave without saving', 'Leave this theme unfinished?'],
  ['TH-20 Use in a deck', 'Start a new presentation'],
  ['TH-21 Set as my default, with Undo', 'New decks now start with'],
  ['TH-22 Delete asks first', 'Delete this theme?'],
  ['TH-23 Deleted, with Undo', ' deleted`, () =>'],
  ['TH-24 The page could not load', 'Your themes could not be loaded'],
]
ok('every screen of the design has the words and the component that draw it', () => {
  for (const [name, needle] of SCREENS) assert.ok(all.includes(needle), `${name}: missing «${needle}»`)
  assert.equal(SCREENS.length, 24)
})
ok('five steps, in the design\'s order', () => {
  assert.match(src['model.ts'], /STEPS = \['Start from', 'Colours', 'Fonts', 'Logo and footer', 'Name and save'\] as const/)
  assert.match(src['model.ts'], /KD: \[SlideKind, string\]\[\] = \[\['title', 'Title'\], \['text', 'Text'\], \['chart', 'Chart'\], \['table', 'Table'\], \['picture', 'Picture'\]\]/)
})
ok('the ten themes are all there, with the design\'s names', () => {
  const sandbox = { exports: {} }
  vm.runInNewContext(ts.transpileModule(src['ship-themes.ts'], { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox)
  const names = Array.from(sandbox.exports.SHIP.map(t => t.name))
  assert.deepEqual(names, ['Corporate Light', 'Minimal', 'Executive', 'Vibrant', 'Pastel', 'Concrete Acid', 'Espresso Editorial', 'Corporate Dark', 'Gilded Noir', 'Mission Amber'])
  assert.deepEqual(Array.from(sandbox.exports.SHIP.filter(t => t.dk).map(t => t.id)), ['corporate_dark', 'gilded_noir', 'mission_amber'])
})
ok('dark and narrow variants exist (tokens from the frame, container query at 700 px)', () => {
  assert.match(src['app.tsx'], /<Sv2Page section="themes" dark=\{dark\}>/)
  assert.match(src['themes-v2.css'], /@container \(max-width:700px\)/)
  assert.match(src['themes-v2.css'], /\.sv2-themes \.t2\{container-type:inline-size/)
  assert.match(src['screen.tsx'], /resolvedTheme === 'dark'/)
})
ok('CSS is scoped under .sv2-themes', () => {
  const css = src['themes-v2.css'].replace(/\/\*[\s\S]*?\*\//g, '')
  const bare = css.split('}').flatMap(r => r.includes('{') ? [r.slice(0, r.indexOf('{')).trim()] : []).filter(s => s && !s.startsWith('@') && !s.startsWith('.sv2')).filter(s => !/^(\d|from|to)/.test(s))
  assert.deepEqual(bare, [], 'rules outside .sv2-themes: ' + bare.join(' | '))
})

// ---------------------------------------------------------------- 3. every control has a handler or says Coming soon
const jsxProblems = []
const pending = []
for (const f of code.filter(f => f.endsWith('.tsx'))) {
  const sf = ts.createSourceFile(f, src[f], ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX)
  const visit = node => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sf)
      const attrs = Object.fromEntries(node.attributes.properties.filter(ts.isJsxAttribute).map(a => [a.name.getText(sf), a.initializer ? a.initializer.getText(sf) : 'true']))
      const where = `${f}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1} <${tag}>`
      if (tag === 'button' && !attrs.onClick && !attrs.disabled) jsxProblems.push(where + ' has no onClick')
      if (tag === 'button' && attrs.type !== '"button"') jsxProblems.push(where + ' has no type="button"')
      if ((tag === 'input' || tag === 'select') && !attrs.onChange && !attrs.readOnly) jsxProblems.push(where + ' has no onChange')
      if (tag === 'a' || tag === 'form') jsxProblems.push(where + ' is a link or a form')
      if (attrs.onClick === '{() => undefined}' || attrs.onClick === '{() => {}}') jsxProblems.push(where + ' has an empty handler')
      if (tag === 'button' || tag === 'input' || tag === 'select') pending.push(where)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}
ok(`every button, input and select has a handler (${pending.length} controls)`, () => { assert.deepEqual(jsxProblems, []); assert.ok(pending.length > 40) })
ok('what the existing calls cannot do says Coming soon', () => {
  const soon = [...all.matchAll(/<Sv2ComingSoon what="([^"]+)"/g)].map(m => m[1])
  for (const what of ['Setting one of Deckster\'s own themes as your default', 'Choosing a theme for a deck you have not built yet', 'Taking your colours from a logo', 'Choosing fonts for a theme', 'Adding a logo, footer text and a notice to a theme'])
    assert.ok(soon.includes(what), 'no notice for: ' + what)
  assert.match(src['create.tsx'], /features\.brandKit \?/)
  assert.match(src['create.tsx'], /features\.fonts \?/)
})
ok('the not-yet-possible "deck not built yet" row is not a button', () => {
  assert.match(src['dialogs.tsx'], /<div className="pk off" aria-disabled="true">/)
})
ok('delete waits out its undo window before anything is sent; leaving the page sends nothing', () => {
  const app = src['app.tsx']
  assert.match(app, /DELETE_UNDO_MS = 8000/)
  assert.match(app, /pending\.current = \{ id, name, timer: setTimeout\(\(\) => \{ void commitDelete\(id, name\) \}, DELETE_UNDO_MS\) \}/)
  assert.match(app, /return \(\) => \{ mounted\.current = false; if \(pending\.current\) clearTimeout\(pending\.current\.timer\) \}/)
})
ok('every save, default, rename and delete goes through the existing proxy calls', () => {
  const s = src['screen.tsx']
  for (const call of ['listThemes', 'saveTheme', 'setStandardTheme', 'clearStandardTheme', 'renameTheme', 'deleteTheme']) assert.match(s, new RegExp(call), call)
  assert.match(s, /from '@\/hooks\/use-theme-profiles'/)
  assert.match(s, /getBrandKit/)
  assert.match(s, /getStudioWorkflowHref\('theme', sessionId, savedThemeId\)/)
  assert.match(src['app.tsx'], /kit\.saveAfterTheme\(/)
  assert.match(src['app.tsx'], /api\.canStart\(\)/, 'nothing starts before the account is confirmed')
})

// ---------------------------------------------------------------- 4. no URL of its own
ok('no hard-coded URL, no fetch, no new URL setting', () => {
  for (const f of code) {
    const text = src[f].replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const m of text.matchAll(/https?:\/\/[^\s'"`)]*/g)) assert.ok(/example\.com/.test(m[0]) || /w3\.org/.test(m[0]), `${f}: ${m[0]}`)
    assert.ok(!/\bfetch\(/.test(text), f + ' calls fetch itself')
    assert.ok(!/NEXT_PUBLIC_[A-Z_]*URL/.test(text), f + ' reads a URL setting')
    assert.ok(!/localhost|127\.0\.0\.1/.test(text), f + ' names a host')
  }
  assert.match(src['slide.tsx'], /PICTURE_SRC = '\/sv2\/themes\/photo\.jpg'/)
  assert.ok(fs.existsSync(new URL('public/sv2/themes/photo.jpg', root)))
})
ok('only the files this section owns are changed', () => {
  assert.ok(!/studio-rail/.test(all))
  for (const f of ['primitives.tsx', 'sv2-frame.css']) assert.ok(!files.includes(f), 'the frame file ' + f + ' is not copied')
})

// ---------------------------------------------------------------- 5. the colour rules
ok('the colour rules keep text readable on all ten themes', () => {
  const load = f => { const sandbox = { exports: {}, require: undefined }; vm.runInNewContext(ts.transpileModule(src[f], { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, sandbox); return sandbox.exports }
  const c = load('colour.ts'), ship = load('ship-themes.ts').SHIP
  for (const t of ship) for (const bg of [t.p.bg, t.p.sf]) {
    const text = c.fit(t.p.pr, bg)
    assert.ok(c.con(text, bg) >= 4.5 || c.con(text, bg) >= c.con(t.p.pr, bg), `${t.name}: ${text} on ${bg}`)
  }
  assert.ok(c.con('#ffffff', '#000000') > 20)
  assert.equal(c.on('#0f0f0d'), '#ffffff')
  assert.equal(c.on('#d6f221'), '#14181f')
  assert.equal(Array.from(c.keep(['#ff0000', '#fe0000', '#00ff00'])).length, 2)
})

// ---------------------------------------------------------------- 6. Piece 135 behavioral tests (NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED)
const FLAG_135 = 'NEXT_PUBLIC_STUDIO_THEME_ACTIONS_V1_ENABLED'
const BASE_135 = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const cleanGitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const gitShow = (commit, rel) => {
  try {
    execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: repoRoot, env: cleanGitEnv, stdio: ['ignore', 'ignore', 'ignore'] })
    return execFileSync('git', ['show', `${commit}:${rel}`], { cwd: repoRoot, env: cleanGitEnv, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    return null
  }
}

const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const jsxRuntime = { jsx, jsxs: jsx, Fragment: 'Fragment' }
const flat = node => Array.isArray(node) ? node.flatMap(flat) : !node || typeof node !== 'object' ? [] : [node, ...flat(node.props?.children)]
const textOf = node => Array.isArray(node) ? node.map(textOf).join('') : node == null || typeof node === 'boolean' ? '' : typeof node === 'object' ? textOf(node.props?.children) : String(node)
const ser = value => JSON.stringify(value, (_k, v) => typeof v === 'function' ? '[fn]' : v === undefined ? '__undefined__' : v)
const deferred = () => { let resolve, reject; const promise = new Promise((res, rej) => { resolve = res; reject = rej }); return { promise, resolve, reject } }
const nextTurn = () => new Promise(resolve => setImmediate(resolve))

function createClock() {
  let now = 0, nextId = 0
  const timers = new Map()
  const created = []
  return {
    setTimeout(fn, ms) {
      const id = ++nextId
      const entry = { id, fn, ms: Math.max(0, ms ?? 0), at: now + Math.max(0, ms ?? 0), cleared: false }
      timers.set(id, entry)
      created.push(entry)
      return id
    },
    clearTimeout(id) {
      const e = timers.get(id)
      if (e) { e.cleared = true; timers.delete(id) }
    },
    get pending() { return timers.size },
    get pendingEntries() { return [...timers.values()] },
    get created() { return created.slice() },
    async advance(ms, after) {
      const end = now + ms
      for (;;) {
        let next = null
        for (const [id, entry] of timers) if (entry.at <= end && (!next || entry.at < next[1].at)) next = [id, entry]
        if (!next) break
        now = next[1].at
        timers.delete(next[0])
        next[1].fn()
        await after?.()
      }
      now = end
      await after?.()
    },
  }
}

function createHost() {
  const instances = new Map()
  let current = null, cursor = 0, dirty = false, seen = new Set(), tree = null, Root = null, rootProps = null
  const queue = []
  let lateWrites = 0
  const same = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
  const react = {
    useState(init) {
      const inst = current, i = cursor++
      if (!inst.cells[i]) inst.cells[i] = { value: typeof init === 'function' ? init() : init }
      const cell = inst.cells[i]
      return [cell.value, val => {
        if (inst.unmounted) { lateWrites += 1; return }
        const next = typeof val === 'function' ? val(cell.value) : val
        if (!Object.is(next, cell.value)) { cell.value = next; dirty = true }
      }]
    },
    useRef(init) {
      const inst = current, i = cursor++
      return inst.cells[i] ??= { current: init }
    },
    useMemo(fn, deps) {
      const inst = current, i = cursor++, old = inst.cells[i]
      if (!old || !deps || !same(old.deps, deps)) inst.cells[i] = { deps, value: fn() }
      return inst.cells[i].value
    },
    useCallback(fn, deps) { return react.useMemo(() => fn, deps) },
    useEffect(fn, deps) {
      const inst = current, i = cursor++, old = inst.cells[i]
      if (!old || !deps || !same(old.deps, deps)) {
        const cell = { deps, cleanup: old?.cleanup }
        inst.cells[i] = cell
        queue.push(() => {
          if (inst.unmounted) return
          cell.cleanup?.()
          cell.cleanup = fn() ?? undefined
        })
      }
    },
    Fragment: 'Fragment',
  }
  react.default = react
  const cleanupInst = inst => {
    inst.unmounted = true
    for (const cell of inst.cells) {
      try { cell?.cleanup?.() } catch {}
      if (cell) cell.cleanup = undefined
    }
  }
  function expand(node, at) {
    if (Array.isArray(node)) return node.map((item, idx) => expand(item, `${at}.${idx}`))
    if (!node || typeof node !== 'object') return node
    if (node.type === 'Fragment') return expand(node.props?.children, at)
    if (typeof node.type === 'function') {
      const keyPart = node.key != null ? `#${node.key}` : ''
      const id = `${at}/${node.type.name || 'anon'}${keyPart}`
      let inst = instances.get(id)
      if (!inst) instances.set(id, inst = { cells: [], unmounted: false })
      seen.add(id)
      const prevInst = current, prevCursor = cursor
      current = inst; cursor = 0
      const rendered = node.type(node.props ?? {})
      current = prevInst; cursor = prevCursor
      return expand(rendered, id)
    }
    const props = {}
    for (const [k, v] of Object.entries(node.props ?? {})) {
      props[k] = k === 'children' ? expand(v, `${at}>${String(node.type)}`) : v
    }
    return { type: node.type, props, key: node.key }
  }
  const host = {
    react,
    mount(Component, props) { Root = Component; rootProps = { ...props }; return host.render() },
    setProps(next) { rootProps = { ...rootProps, ...next }; return host.render() },
    render() {
      if (!Root) return null
      for (let attempt = 0; attempt < 30; attempt++) {
        dirty = false; seen = new Set()
        tree = expand(jsx(Root, rootProps), 'r')
        for (const [id, inst] of [...instances]) if (!seen.has(id)) { cleanupInst(inst); instances.delete(id) }
        while (queue.length) queue.shift()()
        if (!dirty) return tree
      }
      throw new Error('render did not settle')
    },
    async settle(ticks = 6) {
      if (Root) host.render()
      for (let i = 0; i < ticks; i++) {
        await nextTurn()
        if (dirty && Root) host.render()
      }
      return tree
    },
    unmount() {
      for (const [, inst] of [...instances]) cleanupInst(inst)
      instances.clear(); tree = null; Root = null
    },
    get tree() { return tree },
    get lateWrites() { return lateWrites },
  }
  return host
}

const transpileCache = new Map()
function createThemesWorld({
  env = {},
  baseCommit = null,
  savedInitial = null,
  user = { id: 'user-1', email: 'user1@synthetic.invalid' },
  ready = true,
  isReadyFn = null,
  localStorageMap = {},
  removeImpl = null,
  renameImpl = null,
} = {}) {
  const host = createHost()
  const clock = createClock()
  const pushed = []
  const storage = new Map(Object.entries(localStorageMap))
  const storageReads = []
  const fakeDoc = {
    activeElement: null,
    head: { appendChild() {} },
    getElementById: () => null,
    createElement: () => ({}),
    addEventListener() {},
    removeEventListener() {},
  }
  const fakeWindow = {
    addEventListener() {},
    removeEventListener() {},
    localStorage: {
      getItem(k) { storageReads.push(k); return storage.has(k) ? storage.get(k) : null },
      setItem(k, v) { storage.set(k, String(v)) },
      removeItem(k) { storage.delete(k) },
    },
  }
  let serverSaved = (savedInitial ?? [
    { id: 'th-1', name: 'Northwind Brand', description: 'Primary brand theme', is_standard: true, theme_payload: { mode: 'custom', preset_id: 'corporate_light', primary_hex: '#1F6B4A', secondary_hex: '#334455', color_overrides: { accent: '#D97706' } } },
    { id: 'th-2', name: 'Boardroom Slate', description: 'Secondary board theme', is_standard: false, theme_payload: { mode: 'custom', preset_id: 'executive', primary_hex: '#1D5B3C', secondary_hex: '#223344', color_overrides: { accent: '#C0392B' } } },
  ]).map(x => ({ ...x }))

  const calls = { list: 0, remove: [], rename: [], setStandard: [], clearStandard: [] }
  const kitStub = {
    state: { extract: { phase: 'idle' }, save: { phase: 'idle' } },
    blocksSave: false,
    reset() {},
    setForm() {},
    saveAfterTheme: async () => undefined,
    retry: async () => undefined,
    pick() {},
    agree() {},
    extract: async () => undefined,
    cancel() {},
    markColoursUsed() {},
  }
  const profilesHook = {
    loading: false,
    error: null,
    listThemes: async () => { calls.list += 1; return { themes: serverSaved.map(x => ({ ...x })), count: serverSaved.length } },
    saveTheme: async () => null,
    setStandardTheme: async id => { calls.setStandard.push(id); return null },
    clearStandardTheme: async () => { calls.clearStandard.push(true); return true },
    renameTheme: async (id, name) => {
      calls.rename.push([id, name])
      if (renameImpl) return renameImpl(id, name)
      const hit = serverSaved.find(x => x.id === id)
      if (!hit) return null
      hit.name = name
      return { ...hit }
    },
    deleteTheme: async id => {
      calls.remove.push(id)
      if (removeImpl) return removeImpl(id)
      serverSaved = serverSaved.filter(x => x.id !== id)
      return true
    },
  }

  const stubs = {
    react: host.react,
    'react/jsx-runtime': jsxRuntime,
    'next/navigation': { useRouter: () => ({ push: href => pushed.push(href) }) },
    'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) },
    '@/hooks/use-auth': { useAuth: () => ({ user, isLoading: false, isAuthenticated: true }) },
    '@/hooks/use-theme-profiles': { useThemeProfiles: () => profilesHook },
    '@/hooks/use-brand-kit': { getBrandKit: async () => ({ ok: true, value: null }) },
    '@/components/studio-libraries/brand-kit-panel': { BRAND_KIT_ENABLED: false, useBrandKitDraft: () => kitStub },
  }

  const modCache = new Map()
  const BASE_OVERRIDABLE = new Set([
    'components/studio-sections-v2/themes/app.tsx',
    'components/studio-sections-v2/themes/screen.tsx',
    'components/studio-sections-v2/themes/dialogs.tsx',
  ])
  function resolveRel(spec, fromRel) {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['', '.ts', '.tsx']) {
      const candidate = base + ext
      if (fs.existsSync(path.join(repoRoot, candidate)) && fs.statSync(path.join(repoRoot, candidate)).isFile()) return candidate
    }
    throw new Error(`Unresolved import ${spec} from ${fromRel}`)
  }
  function load(rel) {
    if (modCache.has(rel)) return modCache.get(rel).exports
    const mod = { exports: {} }
    modCache.set(rel, mod)
    let source = null
    if (baseCommit && BASE_OVERRIDABLE.has(rel)) {
      source = gitShow(baseCommit, rel)
      assert.ok(source !== null, `expected ${rel} at base ${baseCommit}`)
    } else {
      source = read(rel)
    }
    const cacheKey = `${rel}\0${source}`
    if (!transpileCache.has(cacheKey)) {
      const out = ts.transpileModule(source, {
        fileName: rel,
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
      })
      transpileCache.set(cacheKey, out.outputText)
    }
    const req = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveRel(spec, rel))
      throw new Error(`Unexpected import ${spec} in ${rel}`)
    }
    vm.runInNewContext(
      transpileCache.get(cacheKey),
      {
        module: mod,
        exports: mod.exports,
        require: req,
        process: { env },
        console,
        Promise,
        URL,
        URLSearchParams,
        Set,
        Map,
        Date,
        Math,
        Object,
        Array,
        Error,
        JSON,
        document: fakeDoc,
        window: fakeWindow,
        setTimeout: clock.setTimeout,
        clearTimeout: clock.clearTimeout,
        fetch: () => { throw new Error('network forbidden in offline test') },
      },
      { filename: rel },
    )
    return mod.exports
  }

  const screenMod = load('components/studio-sections-v2/themes/screen.tsx')
  const appMod = load('components/studio-sections-v2/themes/app.tsx')
  const dialogsMod = load('components/studio-sections-v2/themes/dialogs.tsx')
  const liveReady = { fn: isReadyFn ?? (() => ready) }

  return {
    host,
    clock,
    pushed,
    storage,
    storageReads,
    calls,
    kitStub,
    profilesHook,
    screenMod,
    appMod,
    dialogsMod,
    get serverSaved() { return serverSaved },
    set serverSaved(v) { serverSaved = v },
    setReadyFn(fn) { liveReady.fn = fn },
    async mountScreen() {
      host.mount(screenMod.Sv2ThemesScreen, { ready, isReady: () => liveReady.fn() })
      await host.settle()
    },
    async mountApp(extraProps = {}) {
      const api = extraProps.api ?? {
        canStart: () => liveReady.fn(),
        list: async () => (await profilesHook.listThemes())?.themes ?? null,
        save: async () => null,
        setStandard: async id => profilesHook.setStandardTheme(id),
        clearStandard: async () => profilesHook.clearStandardTheme(),
        rename: async (id, name) => profilesHook.renameTheme(id, name),
        remove: async id => profilesHook.deleteTheme(id),
        brandOf: async () => null,
      }
      host.mount(appMod.Sv2ThemesApp, {
        api,
        kit: kitStub,
        features: { brandKit: false, fonts: false },
        openInStudio: id => pushed.push(id ?? '__preset__'),
        ...extraProps,
      })
      await host.settle()
      return api
    },
    cards() {
      return flat(host.tree).filter(el => el.type === 'button' && el.props.className === 'cd')
    },
    cardByName(name) {
      return flat(host.tree).find(el => el.type === 'button' && el.props.className === 'cd' && textOf(el).includes(name))
    },
    buttonByText(needle) {
      return flat(host.tree).find(el => el.type === 'button' && textOf(el).trim() === needle)
    },
    buttonContaining(needle) {
      return flat(host.tree).find(el => el.type === 'button' && textOf(el).includes(needle))
    },
    buttonByAria(label) {
      return flat(host.tree).find(el => el.type === 'button' && el.props['aria-label'] === label)
    },
    dialog() {
      return flat(host.tree).find(el => el.props?.role === 'dialog')
    },
    toast() {
      return flat(host.tree).find(el => el.type === 'div' && el.props.className === 'toast')
    },
    alerts() {
      return flat(host.tree).filter(el => el.props?.role === 'alert')
    },
    statuses() {
      return flat(host.tree).filter(el => el.props?.role === 'status')
    },
  }
}

const failures = []
const okAsync = async (name, fn) => {
  try {
    await fn()
    n++
    console.log('ok', name)
  } catch (err) {
    failures.push({ name, err })
    console.error('FAIL', name, '->', err?.message || err)
  }
}

// 6.1 RED-FIRST #1 & ON happy path: confirmed deletion awaits real server true, keeps waiting card, removes & announces "Deleted" only on true, persists across reload
await okAsync('135 ON: confirm Delete dispatches immediately (no timer/Undo), keeps waiting card until true, then removes & announces "Deleted" and stays gone on reload', async () => {
  const gate = deferred()
  let serverRemoved = false
  const w = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    removeImpl: async id => {
      const res = await gate.promise
      if (res === true) {
        serverRemoved = true
        w.serverSaved = w.serverSaved.filter(x => x.id !== id)
      }
      return res
    },
  })
  await w.mountScreen()
  assert.ok(w.cardByName('Northwind Brand'), 'initial saved theme card is visible')

  // Open theme -> More -> Delete -> confirm Delete (hold remove promise open, advance NO timer!)
  w.cardByName('Northwind Brand').props.onClick()
  await w.host.settle()
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  w.buttonContaining('Delete').props.onClick()
  await w.host.settle()
  assert.ok(w.dialog() && textOf(w.dialog()).includes('Delete this theme?'), 'delete confirmation dialog opens')
  assert.ok(textOf(w.dialog()).includes('It is your default, so new decks will start with Corporate Light.'), 'standard theme confirmation copy preserved')

  const confirmBtn = flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete')
  assert.ok(confirmBtn, 'Delete confirm button present')
  confirmBtn.props.onClick()
  await w.host.settle()

  // Advance NO timer: remove must ALREADY be dispatched, card must NOT vanish, NO "Deleted" / Undo toast!
  assert.deepEqual(
    {
      removeCalls: w.calls.remove,
      cardVisible: Boolean(w.cardByName('Northwind Brand')),
      toast: w.toast() ? textOf(w.toast()) : null,
      deleteTimers: w.clock.pendingEntries.filter(t => t.ms === 8000).length,
    },
    {
      removeCalls: ['th-1'],
      cardVisible: true,
      toast: null,
      deleteTimers: 0,
    },
    'confirm Delete must dispatch immediately, keep card visible, show no premature success toast, and schedule 0 delete timers',
  )
  const waitingCard = w.cardByName('Northwind Brand')
  assert.ok(textOf(waitingCard).includes('Deleting…'), 'waiting card shows waiting state')
  assert.ok(w.statuses().some(s => textOf(s).includes('Deleting') && textOf(s).includes('Northwind Brand')), 'status notice announces deleting state')
  assert.equal(serverRemoved, false, 'server has not completed yet')

  // Re-opening waiting card -> More / Delete disables repeat confirmation; DeleteDialog also disables repeat confirmation directly
  waitingCard.props.onClick()
  await w.host.settle()
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  const moreDeleteBtn = flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Deleting'))
  assert.ok(moreDeleteBtn && moreDeleteBtn.props.disabled === true, 'repeat Delete disabled in MoreDialog while request is running')
  const directDelDialog = w.dialogsMod.DeleteDialog({
    t: { id: 'th-1', savedId: 'th-1', name: 'Northwind Brand', desc: '', own: true, dk: false, df: 'Inter', hf: 'Inter', bf: 'Inter', p: { bg: '#fff', sf: '#fff', bd: '#ccc', ink: '#111', mu: '#555', hb: '#111', hi: '#fff', hs: '#ddd', pr: '#111', ac: '#222', sc: '#333', ch: ['#111'] } },
    isDefault: true,
    deleting: true,
    onKeep() {},
    onDelete() {},
    onClose() {},
  })
  const directDelBtn = flat(directDelDialog.props.footer).find(el => el.props?.c === 'b d')
  assert.ok(directDelBtn && directDelBtn.props.disabled === true && textOf(directDelBtn).trim() === 'Deleting…', 'DeleteDialog disables repeat confirmation button while deleting')

  // Resolve remove promise with true -> card disappears now, "Deleted" announced with NO Undo
  gate.resolve(true)
  await w.host.settle()
  assert.equal(w.cardByName('Northwind Brand'), undefined, 'card is removed only after true response')
  assert.ok(w.cardByName('Boardroom Slate'), 'other saved theme stays intact')
  assert.ok(textOf(w.host.tree).includes('New decks start with Corporate Light.'), 'standard theme falls back to Corporate Light only after confirmed removal')
  assert.ok(w.toast(), 'success toast appears after true')
  assert.equal(textOf(w.toast()), 'Deleted', 'toast announces exact "Deleted" with no Undo button')
  assert.equal(flat(w.toast()).filter(el => el.type === 'button').length, 0, 'no Undo button on deletion')

  // Reload synthetic list after success -> theme stays gone
  w.host.unmount()
  await w.mountScreen()
  assert.equal(w.cardByName('Northwind Brand'), undefined, 'reloaded synthetic list confirms theme is gone')
  assert.ok(w.cardByName('Boardroom Slate'), 'reloaded synthetic list keeps remaining theme')
})

// 6.2 ON: double click gives strictly 1 request; Cancel gives 0 requests
await okAsync('135 ON: double click Delete sends strictly 1 request; Cancel / Keep it sends 0 requests', async () => {
  const gate = deferred()
  const w = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    removeImpl: async () => gate.promise,
  })
  await w.mountScreen()

  // Cancel via Keep it -> 0 requests
  w.cardByName('Boardroom Slate').props.onClick()
  await w.host.settle()
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  w.buttonContaining('Delete').props.onClick()
  await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Keep it').props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.remove, [], 'Keep it sends 0 delete requests')

  // Cancel via Close (x) -> 0 requests
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  w.buttonContaining('Delete').props.onClick()
  await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && el.props['aria-label'] === 'Close').props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.remove, [], 'Close button sends 0 delete requests')

  // Synchronous double click on Delete before re-render -> strictly 1 request
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  w.buttonContaining('Delete').props.onClick()
  await w.host.settle()
  const confirmBtn = flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete')
  confirmBtn.props.onClick()
  confirmBtn.props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.remove, ['th-2'], 'synchronous double click dispatches strictly 1 remove request')
  assert.equal(w.clock.pendingEntries.filter(t => t.ms === 8000).length, 0, 'double click schedules 0 delayed delete timers')

  gate.resolve(true)
  await w.host.settle()
  await w.clock.advance(10000, () => w.host.settle())
  assert.deepEqual(w.calls.remove, ['th-2'], 'still strictly 1 request even after 10s')
})

// 6.3 ON: refusal (false & non-true truthy), failed/thrown request, unavailable API keep card visible and allow Retry
await okAsync('135 ON: refusal, non-true return, thrown error, and unavailable API keep card visible and allow Retry', async () => {
  // (a) Refusal (false), then non-true truthy ('ok'), then thrown error, then Retry succeeds (true)
  let step = 0
  const retryGate = deferred()
  const w = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    removeImpl: async id => {
      step += 1
      if (step === 1) return false
      if (step === 2) return 'ok'
      if (step === 3) throw new Error('network failed')
      const res = await retryGate.promise
      if (res === true) w.serverSaved = w.serverSaved.filter(x => x.id !== id)
      return res
    },
  })
  await w.mountScreen()
  w.cardByName('Boardroom Slate').props.onClick()
  await w.host.settle()
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  w.buttonContaining('Delete').props.onClick()
  await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await w.host.settle()

  // Step 1: false refusal
  assert.ok(w.cardByName('Boardroom Slate'), 'refusal keeps card visible')
  assert.equal(w.toast(), undefined, 'refusal shows no Deleted toast')
  assert.ok(w.alerts().some(a => textOf(a).includes('was not deleted')), 'refusal shows error alert')
  let retryBtn = w.buttonByText('Retry')
  assert.ok(retryBtn, 'refusal offers Retry button')

  // Step 2: Retry returns non-boolean truthy ('ok') -> must STILL fail because only strict true succeeds!
  retryBtn.props.onClick()
  await w.host.settle()
  assert.ok(w.cardByName('Boardroom Slate'), 'non-true truthy response keeps card visible')
  assert.equal(w.toast(), undefined, 'non-true truthy response announces no Deleted toast')
  retryBtn = w.buttonByText('Retry')
  assert.ok(retryBtn, 'non-true truthy response still offers Retry')

  // Step 3: Retry throws -> caught cleanly, keeps card visible + offers Retry
  retryBtn.props.onClick()
  await w.host.settle()
  assert.ok(w.cardByName('Boardroom Slate'), 'thrown error keeps card visible')
  assert.equal(w.toast(), undefined, 'thrown error announces no Deleted toast')
  retryBtn = w.buttonByText('Retry')
  assert.ok(retryBtn, 'thrown error offers Retry')

  // Step 4: Double-click Retry while promise pending -> strictly 1 call, then resolve true -> removes card & says "Deleted"
  retryBtn.props.onClick()
  retryBtn.props.onClick()
  await w.host.settle()
  assert.equal(w.calls.remove.length, 4, 'double-clicking Retry sends strictly 1 additional request')
  assert.ok(w.cardByName('Boardroom Slate'), 'card stays visible while retry is pending')
  retryGate.resolve(true)
  await w.host.settle()
  assert.equal(w.cardByName('Boardroom Slate'), undefined, 'card removed once Retry returns true')
  assert.equal(textOf(w.toast()), 'Deleted', 'Deleted announced once Retry returns true')

  // (b) Unavailable API (canStart() === false at delete click) keeps card & offers Retry, succeeds once API becomes available
  let available = true
  const w2 = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    isReadyFn: () => available,
  })
  await w2.mountScreen()
  w2.cardByName('Northwind Brand').props.onClick()
  await w2.host.settle()
  w2.buttonByAria('More').props.onClick()
  await w2.host.settle()
  w2.buttonContaining('Delete').props.onClick()
  await w2.host.settle()
  available = false
  flat(w2.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await w2.host.settle()
  assert.deepEqual(w2.calls.remove, [], 'unavailable API does not call remove')
  assert.ok(w2.cardByName('Northwind Brand'), 'unavailable API keeps card visible')
  assert.ok(textOf(w2.cardByName('Northwind Brand')).includes('Your default'), 'failed deletion of standard theme preserves its default badge')
  assert.equal(w2.toast(), undefined, 'unavailable API shows no Deleted toast')
  const retryUnavail = w2.buttonByText('Retry')
  assert.ok(retryUnavail, 'unavailable API offers Retry')
  available = true
  retryUnavail.props.onClick()
  await w2.host.settle()
  assert.deepEqual(w2.calls.remove, ['th-1'], 'Retry dispatches remove once API is available')
  assert.equal(w2.cardByName('Northwind Brand'), undefined, 'card removed after Retry succeeds')
  assert.equal(textOf(w2.toast()), 'Deleted', 'Deleted announced after Retry succeeds')

  // (c) Unavailable API (remove method missing) keeps card visible & offers Retry without crashing
  const w3 = createThemesWorld({ env: { [FLAG_135]: 'true' } })
  const badApi = {
    canStart: () => true,
    list: async () => w3.serverSaved.slice(),
    save: async () => null,
    setStandard: async () => null,
    clearStandard: async () => true,
    rename: async () => null,
    remove: undefined,
    brandOf: async () => null,
  }
  await w3.mountApp({ api: badApi, fixture: { saved: w3.serverSaved.slice() } })
  w3.cardByName('Boardroom Slate').props.onClick(); await w3.host.settle()
  w3.buttonByAria('More').props.onClick(); await w3.host.settle()
  w3.buttonContaining('Delete').props.onClick(); await w3.host.settle()
  flat(w3.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await w3.host.settle()
  assert.ok(w3.cardByName('Boardroom Slate'), 'missing remove method keeps card visible')
  assert.ok(w3.buttonByText('Retry'), 'missing remove method allows Retry')
  assert.equal(w3.toast(), undefined, 'missing remove method announces no Deleted toast')
  badApi.remove = async id => { w3.calls.remove.push(id); return true }
  w3.buttonByText('Retry').props.onClick()
  await w3.host.settle()
  assert.deepEqual(w3.calls.remove, ['th-2'], 'Retry succeeds once remove API is restored')
  assert.equal(w3.cardByName('Boardroom Slate'), undefined, 'card removed once restored API returns true')
  assert.equal(textOf(w3.toast()), 'Deleted', 'Deleted announced once restored API returns true')
})

// 6.4 ON: Rename Undo preserved untouched
await okAsync('135 ON: Rename keeps its Undo action untouched', async () => {
  const w = createThemesWorld({ env: { [FLAG_135]: 'true' } })
  await w.mountScreen()
  w.cardByName('Boardroom Slate').props.onClick()
  await w.host.settle()
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Rename')).props.onClick()
  await w.host.settle()
  const input = flat(w.dialog()).find(el => el.type === 'input')
  input.props.onChange({ target: { value: 'Boardroom Ocean' } })
  await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Save name').props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.rename, [['th-2', 'Boardroom Ocean']], 'rename request sent')
  const toast = w.toast()
  assert.ok(toast && textOf(toast).includes('Renamed to Boardroom Ocean'), 'rename toast shown')
  const undoBtn = flat(toast).find(el => el.type === 'button' && textOf(el).trim() === 'Undo')
  assert.ok(undoBtn, 'Rename Undo button preserved when switch is ON')
  undoBtn.props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.rename, [['th-2', 'Boardroom Ocean'], ['th-2', 'Boardroom Slate']], 'Rename Undo restores old name')
  assert.ok(textOf(w.toast()).includes('Back as it was'), 'Rename Undo announces restoration')
})

// 6.5 ON: late reply NEVER changes another user's list (unmount, owner change)
await okAsync('135 ON: late delete reply never mutates another user list (unmount, owner switch)', async () => {
  // (a) Unmount User A, mount User B with same theme ID -> resolving User A promise touches neither
  const gateA = deferred()
  const wA = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    user: { id: 'user-a' },
    savedInitial: [{ id: 'th-shared', name: 'User A Theme', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'minimal' } }],
    removeImpl: async () => gateA.promise,
  })
  await wA.mountScreen()
  wA.cardByName('User A Theme').props.onClick(); await wA.host.settle()
  wA.buttonByAria('More').props.onClick(); await wA.host.settle()
  wA.buttonContaining('Delete').props.onClick(); await wA.host.settle()
  flat(wA.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await wA.host.settle()
  wA.host.unmount()

  const wB = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    user: { id: 'user-b' },
    savedInitial: [{ id: 'th-shared', name: 'User B Theme', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'pastel' } }],
  })
  await wB.mountScreen()
  gateA.resolve(true)
  await nextTurn(); await nextTurn()
  await wB.host.settle()
  assert.equal(wA.host.lateWrites, 0, 'unmounted User A instance performs 0 state writes on late reply')
  assert.ok(wB.cardByName('User B Theme'), 'User B list is untouched by User A late reply')
  assert.equal(wB.toast(), undefined, 'User B gets no spurious Deleted toast')

  // (b) Same mounted Sv2ThemesApp instance: owner prop changes from user-a to user-b -> late reply ignored AND never clobbers User B's pending lock (Probe e)
  const gateOwnerA = deferred()
  const gateOwnerB = deferred()
  let ownerCalls = 0
  const wD = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    savedInitial: [{ id: 'th-shared', name: 'Shared ID Theme', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'minimal' } }],
    removeImpl: async () => (++ownerCalls === 1 ? gateOwnerA.promise : gateOwnerB.promise),
  })
  await wD.mountApp({
    owner: 'user-a',
    fixture: { saved: [{ id: 'th-shared', name: 'Shared ID Theme', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'minimal' } }] },
  })
  wD.cardByName('Shared ID Theme').props.onClick(); await wD.host.settle()
  wD.buttonByAria('More').props.onClick(); await wD.host.settle()
  wD.buttonContaining('Delete').props.onClick(); await wD.host.settle()
  flat(wD.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await wD.host.settle()
  assert.equal(wD.calls.remove.length, 1, 'User A dispatched request #1')
  // Switch to User B -> User B starts deleting same ID 'th-shared' (request #2 pending)
  wD.host.setProps({ owner: 'user-b' })
  await wD.host.settle()
  wD.cardByName('Shared ID Theme').props.onClick(); await wD.host.settle()
  wD.buttonByAria('More').props.onClick(); await wD.host.settle()
  wD.buttonContaining('Delete').props.onClick(); await wD.host.settle()
  const userBConfirm = flat(wD.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete')
  userBConfirm.props.onClick()
  await wD.host.settle()
  assert.equal(wD.calls.remove.length, 2, 'User B dispatched request #2')
  // User A's late promise settles -> must NOT mutate User B's list AND must NOT release User B's pending lock!
  gateOwnerA.resolve(true)
  await wD.host.settle()
  assert.ok(wD.cardByName('Shared ID Theme'), 'owner-switched late reply does not remove card from User B view')
  assert.ok(textOf(wD.cardByName('Shared ID Theme')).includes('Deleting…'), 'User B card stays in Deleting… state after User A late reply')
  assert.equal(wD.toast(), undefined, 'owner-switched late reply emits no Deleted toast')
  // Synchronous repeat confirm click by User B while request #2 is still open -> lock intact, strictly 2 calls total (no #3!)
  userBConfirm.props.onClick()
  await wD.host.settle()
  assert.equal(wD.calls.remove.length, 2, 'User A late reply must not release User B pending lock (no duplicate #3)')
  gateOwnerB.resolve(true)
  await wD.host.settle()
  assert.equal(wD.cardByName('Shared ID Theme'), undefined, 'User B own true reply removes card')
  assert.equal(textOf(wD.toast()), 'Deleted', 'User B own true reply announces Deleted')
})

// 6.5b ON (CA2-2509 §G): true delete answer arriving while canStart() is false ONLY during arrival still removes card and announces "Deleted"
await okAsync('135 ON (CA2-2509 §G): true answer with canStart false only while answer arrives removes card and announces "Deleted"', async () => {
  const gate = deferred()
  let canStartNow = true
  const w = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    isReadyFn: () => canStartNow,
    removeImpl: async id => {
      const res = await gate.promise
      if (res === true) w.serverSaved = w.serverSaved.filter(x => x.id !== id)
      return res
    },
  })
  await w.mountScreen()
  w.cardByName('Northwind Brand').props.onClick(); await w.host.settle()
  w.buttonByAria('More').props.onClick(); await w.host.settle()
  w.buttonContaining('Delete').props.onClick(); await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.remove, ['th-1'], 'delete request dispatched while canStart is true')
  assert.ok(textOf(w.cardByName('Northwind Brand')).includes('Deleting…'), 'card shows Deleting… while in flight')

  // Flip canStart false ONLY while the true answer arrives (same mounted user/owner/epoch)
  canStartNow = false
  w.host.setProps({ ready: false })
  await w.host.settle()
  gate.resolve(true)
  await w.host.settle()

  assert.equal(w.cardByName('Northwind Brand'), undefined, 'true answer arriving while canStart is false must remove card')
  assert.ok(w.cardByName('Boardroom Slate'), 'other saved theme stays intact')
  assert.equal(w.statuses().some(s => textOf(s).includes('Deleting')), false, 'Deleting status banner clears on true answer')
  assert.equal(w.alerts().length, 0, 'no error alert after true answer')
  assert.ok(w.toast() && textOf(w.toast()) === 'Deleted', 'true answer arriving while canStart is false must announce exact "Deleted"')
  assert.equal(flat(w.toast()).filter(el => el.type === 'button').length, 0, 'no Undo button on deletion')
  assert.ok(textOf(w.host.tree).includes('New decks start with Corporate Light.'), 'default falls back to Corporate Light after confirmed removal')

  // canStart returns to true right after arrival -> remaining library stays healthy
  canStartNow = true
  w.host.setProps({ ready: true })
  await w.host.settle()
  assert.equal(w.cardByName('Northwind Brand'), undefined, 'deleted card remains gone once canStart returns to true')
  assert.ok(w.cardByName('Boardroom Slate'), 'remaining saved theme stays visible once canStart returns to true')
  assert.deepEqual(w.calls.remove, ['th-1'], 'no duplicate remove requests sent')
})

// 6.5c ON (CA2-2509 §G): false delete answer arriving while canStart() is false ONLY during arrival keeps card with Retry
await okAsync('135 ON (CA2-2509 §G): false answer with canStart false only while answer arrives keeps card and shows Retry', async () => {
  const gateFail = deferred()
  let attempt = 0
  let canStartNow = true
  const w = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    isReadyFn: () => canStartNow,
    removeImpl: async id => {
      attempt += 1
      if (attempt === 1) return gateFail.promise
      w.serverSaved = w.serverSaved.filter(x => x.id !== id)
      return true
    },
  })
  await w.mountScreen()
  w.cardByName('Northwind Brand').props.onClick(); await w.host.settle()
  w.buttonByAria('More').props.onClick(); await w.host.settle()
  w.buttonContaining('Delete').props.onClick(); await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.remove, ['th-1'], 'delete request dispatched while canStart is true')
  assert.ok(textOf(w.cardByName('Northwind Brand')).includes('Deleting…'), 'card shows Deleting… while in flight')

  // Flip canStart false ONLY while the false answer arrives (same mounted user/owner/epoch)
  canStartNow = false
  w.host.setProps({ ready: false })
  await w.host.settle()
  gateFail.resolve(false)
  await w.host.settle()

  assert.ok(w.cardByName('Northwind Brand'), 'false answer arriving while canStart is false must keep card visible')
  assert.equal(textOf(w.cardByName('Northwind Brand')).includes('Deleting…'), false, 'Deleting… subtitle clears on false answer')
  assert.ok(textOf(w.cardByName('Northwind Brand')).includes('Your default'), 'default badge preserved when deletion fails')
  assert.equal(w.statuses().some(s => textOf(s).includes('Deleting')), false, 'Deleting status banner clears on false answer')
  assert.equal(w.toast(), undefined, 'false answer announces no Deleted toast')
  assert.ok(w.alerts().some(a => textOf(a).includes('was not deleted')), 'false answer arriving while canStart is false must show failure alert')
  const retryBtn = w.buttonByText('Retry')
  assert.ok(retryBtn, 'false answer arriving while canStart is false must show Retry button')

  // canStart returns to true right after arrival -> Retry succeeds and removes the card
  canStartNow = true
  w.host.setProps({ ready: true })
  await w.host.settle()
  w.buttonByText('Retry').props.onClick()
  await w.host.settle()
  assert.deepEqual(w.calls.remove, ['th-1', 'th-1'], 'Retry dispatches second remove request once canStart is true again')
  assert.equal(w.cardByName('Northwind Brand'), undefined, 'card removed once Retry returns true')
  assert.equal(w.alerts().length, 0, 'failure alert clears once Retry succeeds')
  assert.ok(w.toast() && textOf(w.toast()) === 'Deleted', 'Retry true announces exact "Deleted"')
})

// 6.5d ON (REPAIR-GEMINI-C): two concurrent pending deletes keep independent failure alerts & Retry buttons per saved ID
await okAsync('135 ON (REPAIR-GEMINI-C): two concurrent failed deletions keep independent named alerts and Retry per ID (fail B then A, reversed, simultaneous, and owner switch)', async () => {
  const confirmDelete = async (w, name) => {
    w.cardByName(name).props.onClick(); await w.host.settle()
    w.buttonByAria('More').props.onClick(); await w.host.settle()
    w.buttonContaining('Delete').props.onClick(); await w.host.settle()
    flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick()
    await w.host.settle()
  }
  const alertFor = (w, name) => w.alerts().find(a => textOf(a).includes(name))
  const retryButtonIn = alertEl => flat(alertEl).find(el => el.type === 'button' && textOf(el).trim() === 'Retry')

  // Case 1: Confirm A then B (both unresolved), fail B then A without advancing clock -> 2 cards, 2 named alerts, 0 success;
  // click B's Retry twice in 1 tick -> calls A, B, B; B returns true -> only B & B's alert disappear; retry A -> succeeds.
  {
    const queues = { 'th-1': [], 'th-2': [] }
    const w = createThemesWorld({
      env: { [FLAG_135]: 'true' },
      removeImpl: async id => {
        const g = deferred()
        queues[id].push(g)
        const res = await g.promise
        if (res === true) w.serverSaved = w.serverSaved.filter(x => x.id !== id)
        return res
      },
    })
    await w.mountScreen()
    await confirmDelete(w, 'Northwind Brand')
    await confirmDelete(w, 'Boardroom Slate')
    assert.deepEqual(w.calls.remove, ['th-1', 'th-2'], 'Case 1: both A and B dispatched immediately')
    assert.equal(w.clock.pendingEntries.length, 0, 'Case 1: no delete timer scheduled')

    // Fail B then A without advancing the clock
    queues['th-2'][0].resolve(false)
    await w.host.settle()
    queues['th-1'][0].resolve(false)
    await w.host.settle()

    assert.ok(w.cardByName('Northwind Brand'), 'Case 1: card A stays visible')
    assert.ok(w.cardByName('Boardroom Slate'), 'Case 1: card B stays visible')
    assert.equal(w.alerts().length, 2, 'Case 1: two distinct named failure alerts stay visible')
    const alertA = alertFor(w, 'Northwind Brand')
    const alertB = alertFor(w, 'Boardroom Slate')
    assert.ok(alertA && retryButtonIn(alertA), 'Case 1: alert for A with Retry present')
    assert.ok(alertB && retryButtonIn(alertB), 'Case 1: alert for B with Retry present')
    assert.equal(w.toast(), undefined, 'Case 1: zero success toast after refusals')

    // Click B's Retry twice in one tick -> synchronous duplicate guard keeps calls strictly [A, B, B]
    const retryB = retryButtonIn(alertB)
    retryB.props.onClick()
    retryB.props.onClick()
    await w.host.settle()
    assert.deepEqual(w.calls.remove, ['th-1', 'th-2', 'th-2'], 'Case 1: double-clicking B Retry in 1 tick calls strictly A, B, B')
    assert.ok(alertFor(w, 'Northwind Brand'), 'Case 1: dispatching B Retry keeps A alert intact')
    assert.equal(alertFor(w, 'Boardroom Slate'), undefined, 'Case 1: dispatching B Retry clears only B alert while B is pending')

    // Return true for B -> only B and its alert disappear; A and its alert stay
    queues['th-2'][1].resolve(true)
    await w.host.settle()
    assert.equal(w.cardByName('Boardroom Slate'), undefined, 'Case 1: B card disappears on true')
    assert.ok(w.cardByName('Northwind Brand'), 'Case 1: A card remains visible after B succeeds')
    assert.equal(w.alerts().length, 1, 'Case 1: strictly 1 alert remains after B succeeds')
    assert.ok(alertFor(w, 'Northwind Brand'), 'Case 1: A alert remains intact after B succeeds')
    assert.equal(textOf(w.toast()), 'Deleted', 'Case 1: B success announces Deleted')

    // Retry A -> succeeds cleanly
    const retryA = retryButtonIn(alertFor(w, 'Northwind Brand'))
    retryA.props.onClick()
    await w.host.settle()
    assert.deepEqual(w.calls.remove, ['th-1', 'th-2', 'th-2', 'th-1'], 'Case 1: Retry A dispatches A')
    queues['th-1'][1].resolve(true)
    await w.host.settle()
    assert.equal(w.cardByName('Northwind Brand'), undefined, 'Case 1: A card disappears on Retry success')
    assert.equal(w.alerts().length, 0, 'Case 1: all alerts cleared once A succeeds')
    assert.equal(textOf(w.toast()), 'Deleted', 'Case 1: A success announces Deleted')
  }

  // Case 2: Reversed responses (fail A then B -> 2 alerts -> retry A twice in 1 tick -> calls A, B, A -> A succeeds, B stays -> retry B succeeds)
  {
    const queues = { 'th-1': [], 'th-2': [] }
    const w = createThemesWorld({
      env: { [FLAG_135]: 'true' },
      removeImpl: async id => {
        const g = deferred()
        queues[id].push(g)
        const res = await g.promise
        if (res === true) w.serverSaved = w.serverSaved.filter(x => x.id !== id)
        return res
      },
    })
    await w.mountScreen()
    await confirmDelete(w, 'Northwind Brand')
    await confirmDelete(w, 'Boardroom Slate')

    queues['th-1'][0].resolve(false)
    await w.host.settle()
    queues['th-2'][0].resolve(false)
    await w.host.settle()

    assert.ok(w.cardByName('Northwind Brand') && w.cardByName('Boardroom Slate'), 'Case 2: both cards visible')
    assert.equal(w.alerts().length, 2, 'Case 2: reversed responses retain both named alerts')
    assert.equal(w.toast(), undefined, 'Case 2: zero success toast')

    const retryA = retryButtonIn(alertFor(w, 'Northwind Brand'))
    retryA.props.onClick()
    retryA.props.onClick()
    await w.host.settle()
    assert.deepEqual(w.calls.remove, ['th-1', 'th-2', 'th-1'], 'Case 2: double-clicking A Retry in 1 tick calls A, B, A')
    queues['th-1'][1].resolve(true)
    await w.host.settle()
    assert.equal(w.cardByName('Northwind Brand'), undefined, 'Case 2: only A disappears')
    assert.ok(w.cardByName('Boardroom Slate'), 'Case 2: B stays visible')
    assert.equal(w.alerts().length, 1, 'Case 2: only B alert remains')
    assert.ok(alertFor(w, 'Boardroom Slate'), 'Case 2: B alert remains intact')

    retryButtonIn(alertFor(w, 'Boardroom Slate')).props.onClick()
    await w.host.settle()
    queues['th-2'][1].resolve(true)
    await w.host.settle()
    assert.equal(w.cardByName('Boardroom Slate'), undefined, 'Case 2: B disappears after Retry')
    assert.equal(w.alerts().length, 0, 'Case 2: all alerts cleared')
  }

  // Case 3: Simultaneous failures in ONE turn (both settle before flush: one refusal, one exception) + unavailable API replaces only its ID
  {
    const queues = { 'th-1': [], 'th-2': [] }
    let canStartNow = true
    const w = createThemesWorld({
      env: { [FLAG_135]: 'true' },
      isReadyFn: () => canStartNow,
      removeImpl: async id => {
        const g = deferred()
        queues[id].push(g)
        const res = await g.promise
        if (res === true) w.serverSaved = w.serverSaved.filter(x => x.id !== id)
        return res
      },
    })
    await w.mountScreen()
    await confirmDelete(w, 'Northwind Brand')
    await confirmDelete(w, 'Boardroom Slate')

    // Fail BOTH in the same turn (no settle in between — exercises functional updates!)
    queues['th-2'][0].reject(new Error('network fail'))
    queues['th-1'][0].resolve(false)
    await w.host.settle()

    assert.ok(w.cardByName('Northwind Brand') && w.cardByName('Boardroom Slate'), 'Case 3: both cards remain after simultaneous failures')
    assert.equal(w.alerts().length, 2, 'Case 3: simultaneous failures in 1 turn keep both alerts')
    assert.ok(alertFor(w, 'Northwind Brand') && alertFor(w, 'Boardroom Slate'), 'Case 3: both A and B named alerts present')
    assert.equal(w.toast(), undefined, 'Case 3: zero success toast')

    // Retrying B while API unavailable (canStart=false) replaces ONLY B's alert without clearing A's or duplicating B's
    canStartNow = false
    retryButtonIn(alertFor(w, 'Boardroom Slate')).props.onClick()
    await w.host.settle()
    assert.deepEqual(w.calls.remove, ['th-1', 'th-2'], 'Case 3: unavailable API dispatches no remove call')
    assert.equal(w.alerts().length, 2, 'Case 3: unavailable API keeps strictly 2 alerts (no duplicate, no wipe of A)')
    assert.ok(alertFor(w, 'Northwind Brand') && alertFor(w, 'Boardroom Slate'), 'Case 3: both alerts intact after unavailable Retry')
  }

  // Case 4: Owner switch before answers settle -> resets errors & ignores stale answers from prior owner
  {
    const queues = { 'th-1': [], 'th-2': [] }
    const twoThemes = [
      { id: 'th-1', name: 'Northwind Brand', is_standard: true, theme_payload: { mode: 'preset', preset_id: 'modern' } },
      { id: 'th-2', name: 'Boardroom Slate', is_standard: false, theme_payload: { mode: 'preset', preset_id: 'corporate_light' } },
    ]
    const w = createThemesWorld({
      env: { [FLAG_135]: 'true' },
      savedInitial: twoThemes,
      removeImpl: async id => {
        const g = deferred()
        queues[id].push(g)
        const res = await g.promise
        if (res === true) w.serverSaved = w.serverSaved.filter(x => x.id !== id)
        return res
      },
    })
    await w.mountApp({ owner: 'user-a', fixture: { saved: twoThemes } })
    await confirmDelete(w, 'Northwind Brand')
    await confirmDelete(w, 'Boardroom Slate')
    assert.deepEqual(w.calls.remove, ['th-1', 'th-2'], 'Case 4: user-a dispatched A and B')

    // Switch owner BEFORE either answer arrives -> resets pending & errors
    w.host.setProps({ owner: 'user-b' })
    await w.host.settle()
    assert.equal(w.alerts().length, 0, 'Case 4: owner switch resets delete errors')

    // Late answers from user-a arrive -> ignored completely by user-b
    queues['th-2'][0].resolve(false)
    queues['th-1'][0].resolve(true)
    await w.host.settle()
    assert.ok(w.cardByName('Northwind Brand') && w.cardByName('Boardroom Slate'), 'Case 4: user-a late answers do not remove user-b cards')
    assert.equal(w.alerts().length, 0, 'Case 4: user-a late refusal emits no alert on user-b')
    assert.equal(w.toast(), undefined, 'Case 4: user-a late true emits no Deleted toast on user-b')

    // Also verify existing multi-error alerts clear immediately on account change
    await confirmDelete(w, 'Northwind Brand')
    await confirmDelete(w, 'Boardroom Slate')
    queues['th-2'][1].resolve(false)
    queues['th-1'][1].resolve(false)
    await w.host.settle()
    assert.equal(w.alerts().length, 2, 'Case 4b: user-b has 2 active failure alerts')
    w.host.setProps({ owner: 'user-c' })
    await w.host.settle()
    assert.equal(w.alerts().length, 0, 'Case 4b: account switch resets all delete errors')
  }
})

// 6.6 RED-FIRST #2 & ON: openInStudio never reads last session, preserves savedThemeId, presets open picker
await okAsync('135 ON: openInStudio omits lastBuilderSessionKey (0 localStorage reads), preserves saved ID, and presets open picker', async () => {
  const w = createThemesWorld({
    env: { [FLAG_135]: 'true' },
    user: { id: 'user-1', email: 'user1@synthetic.invalid' },
    localStorageMap: { 'deckster:last_session_id:user-1': 'prev-session-99' },
  })
  await w.mountScreen()

  // Saved theme -> Use in a deck -> Start a new presentation -> fresh builder WITH studio_item, NO session_id, ZERO localStorage reads
  w.cardByName('Northwind Brand').props.onClick()
  await w.host.settle()
  w.buttonByText('Use in a deck').props.onClick()
  await w.host.settle()
  assert.ok(textOf(w.dialog()).includes('Studio opens with this theme chosen'), 'UseDialog for saved theme describes theme chosen')
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Start a new presentation')).props.onClick()
  await w.host.settle()
  assert.deepEqual(w.pushed, ['/builder?studio_action=theme&studio_item=th-1'], 'saved theme opens fresh builder with saved ID and NO session_id')
  assert.deepEqual(w.storageReads, [], 'openInStudio NEVER reads localStorage in ON path')

  // Shipped preset -> Use in a deck -> indicates picker & opens /builder?studio_action=theme (NO session_id, NO studio_item)
  w.buttonContaining('All themes').props.onClick()
  await w.host.settle()
  w.cardByName('Corporate Light').props.onClick()
  await w.host.settle()
  w.buttonByText('Use in a deck').props.onClick()
  await w.host.settle()
  assert.ok(textOf(w.dialog()).includes('Studio opens its theme picker, where you choose Corporate Light'), 'UseDialog for preset indicates picker')
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Start a new presentation')).props.onClick()
  await w.host.settle()
  assert.deepEqual(w.pushed, ['/builder?studio_action=theme&studio_item=th-1', '/builder?studio_action=theme'], 'preset opens fresh builder picker with NO session_id')
  assert.deepEqual(w.storageReads, [], 'preset openInStudio NEVER reads localStorage in ON path')

  // Guarded by isReady() === false
  w.setReadyFn(() => false)
  w.buttonByText('Use in a deck').props.onClick()
  await w.host.settle()
  flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Start a new presentation')).props.onClick()
  await w.host.settle()
  assert.equal(w.pushed.length, 2, 'openInStudio does nothing when isReady() is false')
})

// 6.6b ON: saved theme uses "Copy and edit" in Detail and MoreDialog without overwriting original theme
await okAsync('135 ON: saved theme uses "Copy and edit" in Detail and MoreDialog without overwriting original', async () => {
  const w = createThemesWorld({ env: { [FLAG_135]: 'true' } })
  await w.mountScreen()
  w.cardByName('Northwind Brand').props.onClick()
  await w.host.settle()
  assert.ok(w.buttonContaining('Copy and edit'), 'Detail uses "Copy and edit" for a saved theme')
  w.buttonByAria('More').props.onClick()
  await w.host.settle()
  const moreCopyBtn = flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Copy and edit'))
  assert.ok(moreCopyBtn, 'MoreDialog uses "Copy and edit" for a saved theme')
  moreCopyBtn.props.onClick()
  await w.host.settle()
  assert.ok(textOf(w.host.tree).includes('Worked out from your three.'), 'Copy and edit opens a fresh copy draft without overwriting saved theme')
})

// 6.7 Strict literal 'true' switch parsing & CA2-2427 OFF parity vs exact base e3b918cf with recorded UAT flags ON
await okAsync('135 OFF (CA2-2427): unset/false/1/TRUE/whitespace all match exact base e3b918cf with UAT flags ON (timer, Undo, old destination, zero extra work)', async () => {
  const UAT_ON_STUDIO = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_SV2_THEMES: 'true',
    NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true',
    NEXT_PUBLIC_STUDIO_FINISH_V2: 'true',
    NEXT_PUBLIC_STUDIO_BRAND_KIT: 'true',
    NEXT_PUBLIC_THEME_FONT_SELECTION_ENABLED: 'true',
    NEXT_PUBLIC_THEME_DARK_MODE_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_THEME_LIBRARY_MANAGE: 'true',
    NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
  }
  async function runOffTrace({ env, baseCommit }) {
    const w = createThemesWorld({
      env,
      baseCommit,
      localStorageMap: { 'deckster:last_session_id:user-1': 'prev-session-99' },
    })
    await w.mountScreen()
    const libTree = ser(w.host.tree)

    // Saved theme: Detail, MoreDialog, DeleteDialog (default), UseDialog -> openInStudio
    w.cardByName('Northwind Brand').props.onClick(); await w.host.settle()
    const detailTree = ser(w.host.tree)
    w.buttonByAria('More').props.onClick(); await w.host.settle()
    const moreTree = ser(w.host.tree)
    w.buttonContaining('Delete').props.onClick(); await w.host.settle()
    const deleteDialogTree = ser(w.host.tree)
    flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Keep it').props.onClick(); await w.host.settle()

    w.buttonByText('Use in a deck').props.onClick(); await w.host.settle()
    const useSavedTree = ser(w.host.tree)
    flat(w.dialog()).find(el => el.type === 'button' && textOf(el).includes('Start a new presentation')).props.onClick(); await w.host.settle()

    // Confirm Delete -> hidden immediately + 8s timer + Undo restores with 0 requests
    w.buttonByAria('More').props.onClick(); await w.host.settle()
    w.buttonContaining('Delete').props.onClick(); await w.host.settle()
    flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick(); await w.host.settle()
    const afterDeleteImmediate = {
      cardVisible: Boolean(w.cardByName('Northwind Brand')),
      toastText: textOf(w.toast()),
      hasUndo: Boolean(flat(w.toast()).find(el => el.type === 'button' && textOf(el).trim() === 'Undo')),
      removeCalls: w.calls.remove.slice(),
      pendingTimers: w.clock.pendingEntries.map(t => t.ms),
    }
    flat(w.toast()).find(el => el.type === 'button' && textOf(el).trim() === 'Undo').props.onClick(); await w.host.settle()
    await w.clock.advance(10000, () => w.host.settle())
    const afterUndo = {
      cardVisible: Boolean(w.cardByName('Northwind Brand')),
      removeCalls: w.calls.remove.slice(),
    }

    // Second Delete -> advance 7999ms (0 calls), +1ms (1 call)
    w.cardByName('Northwind Brand').props.onClick(); await w.host.settle()
    w.buttonByAria('More').props.onClick(); await w.host.settle()
    w.buttonContaining('Delete').props.onClick(); await w.host.settle()
    flat(w.dialog()).find(el => el.type === 'button' && textOf(el).trim() === 'Delete').props.onClick(); await w.host.settle()
    await w.clock.advance(7999, () => w.host.settle())
    const at7999 = w.calls.remove.slice()
    await w.clock.advance(1, () => w.host.settle())
    const at8000 = w.calls.remove.slice()

    return {
      libTree,
      detailTree,
      moreTree,
      deleteDialogTree,
      useSavedTree,
      pushed: w.pushed.slice(),
      storageReads: w.storageReads.slice(),
      afterDeleteImmediate,
      afterUndo,
      at7999,
      at8000,
      storedSavedIds: w.serverSaved.map(x => x.id),
      localStorageFinal: Object.fromEntries(w.storage),
    }
  }

  for (const canonVal of [undefined, 'true']) {
    const baseEnv = { ...UAT_ON_STUDIO, ...(canonVal ? { NEXT_PUBLIC_THEME_PICKER_CANON_ENABLED: canonVal } : {}) }
    const expected = await runOffTrace({ env: baseEnv, baseCommit: BASE_135 })
    assert.deepEqual(expected.pushed, ['/builder?studio_action=theme&session_id=prev-session-99&studio_item=th-1'], 'base OFF carries previous session')
    assert.equal(expected.afterDeleteImmediate.cardVisible, false, 'base OFF hides card before timer')
    assert.equal(expected.afterDeleteImmediate.hasUndo, true, 'base OFF offers Undo on delete')
    assert.deepEqual(expected.afterDeleteImmediate.removeCalls, [], 'base OFF sends 0 calls before 8s')
    assert.deepEqual(expected.at7999, [], 'base OFF sends 0 calls at 7999ms')
    assert.deepEqual(expected.at8000, ['th-1'], 'base OFF sends 1 call at 8000ms')

    for (const [label, offVal] of [
      ['unset', undefined],
      ['empty', ''],
      ['false', 'false'],
      ['1', '1'],
      ['TRUE', 'TRUE'],
      ['True', 'True'],
      ['leading space', ' true'],
      ['trailing space', 'true '],
      ['yes', 'yes'],
    ]) {
      const env = { ...baseEnv, ...(offVal !== undefined ? { [FLAG_135]: offVal } : {}) }
      const actual = await runOffTrace({ env, baseCommit: null })
      assert.deepEqual(actual, expected, `OFF parity (${label}, canon=${canonVal ?? 'unset'}) must match base ${BASE_135} exactly`)
    }
  }
})

// 6.8 Strip helper self-test (exact-once reversal, idempotence, drift detection)
await okAsync('135 strip helper: reverses themes/app.tsx to base byte-for-byte, is idempotent, and rejects drift', async () => {
  const live = read(THEME_ACTIONS_135_APP)
  const baseApp = gitShow(BASE_135, THEME_ACTIONS_135_APP)
  assert.ok(baseApp !== null, 'base app.tsx readable from git')
  const stripped = stripThemeActions135(THEME_ACTIONS_135_APP, live)
  assert.equal(stripped, baseApp, 'stripThemeActions135 restores exact base themes/app.tsx')
  assert.equal(stripThemeActions135(THEME_ACTIONS_135_APP, stripped), baseApp, 'stripThemeActions135 is idempotent on base')
  assert.equal(stripThemeActions135('other/file.tsx', 'unchanged'), 'unchanged', 'non-135 files pass through untouched')
  assert.throws(
    () => stripThemeActions135(THEME_ACTIONS_135_APP, live.replace('deletingIdsRef.current.has(id)', 'deletingIdsRef.current.has(id) /* drifted */')),
    /partial match|drifted|expected exact 1/,
    'drifted hunk throws RED',
  )
})

if (failures.length) {
  console.error(`${failures.length} check(s) FAILED (${n} passed)`)
  process.exit(1)
}
console.log(`${n} checks passed`)
