// Piece 036 (E07-9): Offer common themes only.
// Offline verification (no browser, no network, no build) executing the real transpiled Studio modules:
//   - lib/theme-builder.ts (picker's CANONICAL_THEME_PRESET_IDS switch, default OFF -> 6, ON -> 10)
//   - components/theme-panel.tsx (builder picker offered preset list)
//   - components/studio-sections-v2/themes/{ship-themes.ts,colour.ts,model.ts,views.tsx,create.tsx}
//
// Proves:
//   1. Switch OFF (6 presets) & Switch ON (10 presets): Builder picker, Themes Library ("From Deckster"),
//      and Make a theme Step 1 starting row (".starts") offer the EXACT SAME set of preset IDs.
//   2. Lookup preservation: SHIP and allThemes() keep ALL 10 presets even when the switch is OFF, so saved
//      custom themes derived from any of the 4 hidden canon-only presets resolve to their real base preset
//      (palette, dark flag, cover font, rootPreset, Detail "Made from ...", Create reset label, default banner)
//      and NEVER fall back to Corporate Light.
//   3. Zero colour, font, or switch-default changes.
//   4. Negative controls (4 in-memory mutants) prove regressions fail RED.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const root = new URL('../', import.meta.url)
const read = rel => fs.readFileSync(new URL(rel, root), 'utf8')
const plain = v => JSON.parse(JSON.stringify(v))
const sorted = arr => [...arr].sort()

const FLAG = 'NEXT_PUBLIC_THEME_PICKER_CANON_ENABLED'
const SIX = ['corporate_light', 'corporate_dark', 'minimal', 'vibrant', 'executive', 'pastel']
const FOUR = ['concrete_acid', 'espresso_editorial', 'gilded_noir', 'mission_amber']
const ALL_TEN = [...SIX, ...FOUR]

const THEMES_DIR = 'components/studio-sections-v2/themes/'

function loadTs(rel, { env = {}, imports = {}, sourceOverride, noProcess = false } = {}) {
  const source = sourceOverride ?? read(rel)
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const mod = { exports: {} }
  const ctx = {
    module: mod,
    exports: mod.exports,
    fetch: () => { throw new Error('network refused') },
    require: name => {
      assert.ok(name in imports, `unexpected import ${name} in ${rel}`)
      return imports[name]
    },
  }
  if (!noProcess) ctx.process = { env }
  vm.runInNewContext(outputText, ctx)
  return mod.exports
}

const jsx = (type, props) => ({ type, props: props || {} })
const jsxRuntime = { jsx, jsxs: jsx, Fragment: 'Fragment' }

function expand(node) {
  if (Array.isArray(node)) return node.map(expand)
  if (!node || typeof node !== 'object') return node
  if (typeof node.type === 'function') return expand(node.type(node.props))
  const props = {}
  for (const [k, v] of Object.entries(node.props || {})) {
    props[k] = k === 'children' ? expand(v) : v
  }
  return { type: node.type, props }
}

function findNodes(node, pred, out = []) {
  if (Array.isArray(node)) {
    for (const child of node) findNodes(child, pred, out)
  } else if (node && typeof node === 'object') {
    if (pred(node)) out.push(node)
    findNodes(node.props?.children, pred, out)
  }
  return out
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object') return textOf(node.props?.children)
  return ''
}

function loadThemesBundle({ env = {}, overrides = {}, noProcess = false } = {}) {
  const themeBuilder = loadTs('lib/theme-builder.ts', { env, noProcess })
  const colour = loadTs(`${THEMES_DIR}colour.ts`, { env, noProcess })
  const shipThemes = loadTs(`${THEMES_DIR}ship-themes.ts`, { env, noProcess })
  const model = loadTs(`${THEMES_DIR}model.ts`, {
    env,
    noProcess,
    sourceOverride: overrides.model,
    imports: {
      './colour': colour,
      './ship-themes': shipThemes,
      '@/lib/theme-builder': themeBuilder,
    },
  })
  const slideStub = { Sv2Slide: props => jsx('Sv2Slide', props) }
  const iconsStub = { Ic: props => jsx('Ic', props) }
  const primStub = { Sv2ComingSoon: props => jsx('Sv2ComingSoon', props) }
  const views = loadTs(`${THEMES_DIR}views.tsx`, {
    env,
    noProcess,
    sourceOverride: overrides.views,
    imports: {
      'react/jsx-runtime': jsxRuntime,
      './icons': iconsStub,
      './colour': colour,
      './model': model,
      './slide': slideStub,
      './ship-themes': shipThemes,
      '../frame/primitives': primStub,
    },
  })
  const themeFonts = loadTs('lib/theme-fonts.ts', { env, noProcess })
  const brandKitStub = { brandFormProblems: () => ({}) }
  const create = loadTs(`${THEMES_DIR}create.tsx`, {
    env,
    noProcess,
    sourceOverride: overrides.create,
    imports: {
      'react/jsx-runtime': jsxRuntime,
      './icons': iconsStub,
      './views': views,
      './slide': slideStub,
      './model': model,
      './ship-themes': shipThemes,
      '../frame/primitives': primStub,
      '@/lib/theme-fonts': themeFonts,
      '@/lib/studio-brand-kit': brandKitStub,
    },
  })
  return { themeBuilder, colour, shipThemes, model, views, create }
}

function offeredPickerPresetIds(env) {
  const react = {
    useState: init => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useMemo: fn => fn(),
  }
  const icons = new Proxy({}, { get: (_, name) => `Icon:${String(name)}` })
  const builder = loadTs('lib/theme-builder.ts', { env })
  const darkToggle = loadTs('lib/studio-theme-dark-toggle.ts', { env })
  const swatches = loadTs('lib/theme-preset-swatches.ts', { env })
  const panel = loadTs('components/theme-panel.tsx', {
    env,
    imports: {
      './studio-editor-dialogs.css': {},
      './studio-theme-panel.css': {},
      './theme-dropdown-picker': {},
      './theme-deck-mode-control': {},
      '@/lib/studio-theme-dark-toggle': darkToggle,
      '@/lib/studio-theme-auto-pill': loadTs('lib/studio-theme-auto-pill.ts', { env }),
      '@/lib/studio-theme-plain-words': loadTs('lib/studio-theme-plain-words.ts', { env }),
      react,
      'react/jsx-runtime': jsxRuntime,
      'lucide-react': icons,
      'next/link': { default: 'Link' },
      '@/components/ui/button': { Button: 'Button' },
      '@/lib/config': { getThemeBuilderUrl: () => 'http://127.0.0.1:9' },
      '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
      '@/lib/theme-builder': builder,
      '@/lib/theme-preset-swatches': swatches,
    },
  })
  const tree = expand(panel.ThemePanel({
    isOpen: true,
    onClose() {},
    presentationId: 'deck-036',
    buildThemeSelection: { mode: 'auto' },
    themeSync: { status: 'idle', requestId: null, presentationId: null, themeFingerprint: null, error: null },
    onBuildThemeChange() {},
  }))
  const cards = findNodes(tree, n => n.type === 'button' && /relative rounded-lg border-2 p-2/.test(n.props.className || ''))
  const nameToId = Object.fromEntries(builder.FALLBACK_THEME_PRESETS.map(p => [p.name, p.preset_id]))
  return cards.map(card => {
    const label = textOf(card)
    const hit = Object.entries(nameToId).find(([name]) => label.includes(name))
    assert.ok(hit, `unrecognized picker card label: ${label}`)
    return hit[1]
  })
}

function libraryFromDecksterIds(views, { mine = [], def = '', q = '', filt = 'All' } = {}) {
  const opened = []
  const tree = expand(views.Library({
    mine,
    def,
    q,
    filt,
    onQ() {},
    onFilt() {},
    onOpen(id) { opened.push(id) },
    onMake() {},
    onClear() {},
  }))
  const sections = findNodes(tree, n => n.type === 'div' && n.props.className === 'sec')
  const cardGroups = findNodes(tree, n => n.type === 'div' && n.props.className === 'cards')
  const decksterIdx = sections.findIndex(s => textOf(s).includes('From Deckster'))
  if (decksterIdx === -1) return { ids: [], countBadge: null, tree }
  const badgeText = textOf(findNodes(sections[decksterIdx], n => n.type === 'span')[0])
  const buttons = findNodes(cardGroups[decksterIdx], n => n.type === 'button' && n.props.className === 'cd')
  const before = opened.length
  for (const btn of buttons) btn.props.onClick()
  return { ids: opened.slice(before), countBadge: Number(badgeText), tree }
}

function createStartsIds(create, model, { mine = [], from = 'corporate_light' } = {}) {
  const picked = []
  const tree = expand(create.Create({
    d: model.freshDraft(from, mine),
    mine,
    step: 1,
    kind: 'title',
    form: 'light',
    err: '',
    features: { brandKit: true, fonts: true },
    busy: false,
    onStep() {},
    onField() {},
    onFrom(id) { picked.push(id) },
    onReset() {},
    onKind() {},
    onForm() {},
    onBig() {},
    onLeave() {},
    onSave() {},
    onTake() {},
  }))
  const starts = findNodes(tree, n => n.type === 'div' && n.props.className === 'starts')
  assert.equal(starts.length, 1, 'step 1 renders one .starts container')
  const buttons = findNodes(starts[0], n => n.type === 'button')
  for (const btn of buttons) btn.props.onClick()
  return { ids: picked, tree }
}

let passed = 0
function test(name, fn) {
  fn()
  passed++
  console.log(`ok ${passed} - ${name}`)
}

// ------------------------------------------------------------------ 1. Switch OFF (6 themes)
test('switch OFF (unset / false / 1 / no-process): OFFERED_SHIP, Library, Create .starts, and Picker offer the exact same 6 IDs', () => {
  for (const [label, opts] of [
    ['unset', { env: {} }],
    ['false', { env: { [FLAG]: 'false' } }],
    ['non-true string "1"', { env: { [FLAG]: '1' } }],
    ['no process global', { noProcess: true }],
  ]) {
    const { themeBuilder, shipThemes, model, views, create } = loadThemesBundle(opts)
    assert.equal(themeBuilder.THEME_PICKER_CANON_ENABLED, false, `${label}: switch must default OFF`)
    const pickerCanonical = plain(themeBuilder.CANONICAL_THEME_PRESET_IDS)
    assert.deepEqual(pickerCanonical, SIX, `${label}: CANONICAL_THEME_PRESET_IDS`)

    const offeredIds = plain(model.OFFERED_SHIP.map(t => t.id))
    assert.equal(offeredIds.length, 6, `${label}: OFFERED_SHIP count`)
    assert.deepEqual(sorted(offeredIds), sorted(SIX), `${label}: OFFERED_SHIP set matches picker`)
    for (const hidden of FOUR) assert.ok(!offeredIds.includes(hidden), `${label}: hidden preset ${hidden} omitted from OFFERED_SHIP`)

    // SHIP and allThemes keep all 10 for lookups!
    assert.equal(shipThemes.SHIP.length, 10, `${label}: SHIP preserves all 10`)
    assert.equal(model.allThemes([]).length, 10, `${label}: allThemes preserves all 10`)

    // Themes Library "From Deckster"
    const lib = libraryFromDecksterIds(views)
    assert.equal(lib.countBadge, 6, `${label}: From Deckster badge is 6`)
    assert.deepEqual(lib.ids, offeredIds, `${label}: Library offers OFFERED_SHIP`)
    assert.deepEqual(sorted(lib.ids), sorted(pickerCanonical), `${label}: Library matches picker IDs`)

    // Make a theme Step 1 ".starts"
    const starts = createStartsIds(create, model)
    assert.deepEqual(starts.ids, offeredIds, `${label}: Create .starts offers OFFERED_SHIP`)
    assert.deepEqual(sorted(starts.ids), sorted(pickerCanonical), `${label}: Create .starts matches picker IDs`)

    // Builder ThemePanel actual rendered cards (when process exists)
    if (!opts.noProcess) {
      const panelIds = offeredPickerPresetIds(opts.env)
      assert.deepEqual(sorted(panelIds), sorted(lib.ids), `${label}: ThemePanel matches Library`)
      assert.deepEqual(sorted(panelIds), sorted(starts.ids), `${label}: ThemePanel matches Create .starts`)
    }
  }
})

// ------------------------------------------------------------------ 2. Switch OFF filter chips & search
test('switch OFF: Library Light/Dark filter chips and search never leak the 4 hidden presets', () => {
  const { views } = loadThemesBundle({ env: {} })
  const light = libraryFromDecksterIds(views, { filt: 'Light and dark' })
  assert.equal(light.countBadge, 5)
  assert.deepEqual(sorted(light.ids), sorted(['corporate_light', 'minimal', 'executive', 'vibrant', 'pastel']))

  const dark = libraryFromDecksterIds(views, { filt: 'Dark only' })
  assert.equal(dark.countBadge, 1)
  assert.deepEqual(dark.ids, ['corporate_dark'])

  for (const hiddenName of ['Concrete Acid', 'Espresso Editorial', 'Gilded Noir', 'Mission Amber']) {
    const search = libraryFromDecksterIds(views, { q: hiddenName })
    assert.deepEqual(search.ids, [], `searching "${hiddenName}" when OFF must not show hidden preset`)
    assert.ok(textOf(search.tree).includes('No theme has that name'), `searching "${hiddenName}" shows empty state`)
  }
})

// ------------------------------------------------------------------ 3. Switch ON (10 themes)
test('switch ON (true): OFFERED_SHIP, Library, Create .starts, and Picker offer the exact same 10 IDs', () => {
  const env = { [FLAG]: 'true' }
  const { themeBuilder, shipThemes, model, views, create } = loadThemesBundle({ env })
  assert.equal(themeBuilder.THEME_PICKER_CANON_ENABLED, true)
  const pickerCanonical = plain(themeBuilder.CANONICAL_THEME_PRESET_IDS)
  assert.deepEqual(pickerCanonical, ALL_TEN)

  const offeredIds = plain(model.OFFERED_SHIP.map(t => t.id))
  assert.equal(offeredIds.length, 10)
  assert.deepEqual(offeredIds, plain(shipThemes.SHIP.map(t => t.id)), 'ON: OFFERED_SHIP preserves full SHIP order')
  assert.deepEqual(sorted(offeredIds), sorted(ALL_TEN))

  const lib = libraryFromDecksterIds(views)
  assert.equal(lib.countBadge, 10)
  assert.deepEqual(lib.ids, offeredIds)
  assert.deepEqual(sorted(lib.ids), sorted(pickerCanonical))

  const light = libraryFromDecksterIds(views, { filt: 'Light and dark' })
  assert.equal(light.countBadge, 7)
  const dark = libraryFromDecksterIds(views, { filt: 'Dark only' })
  assert.equal(dark.countBadge, 3)
  assert.deepEqual(sorted(dark.ids), sorted(['corporate_dark', 'gilded_noir', 'mission_amber']))

  const starts = createStartsIds(create, model)
  assert.deepEqual(starts.ids, offeredIds)
  assert.deepEqual(sorted(starts.ids), sorted(pickerCanonical))

  const panelIds = offeredPickerPresetIds(env)
  assert.equal(panelIds.length, 10)
  assert.deepEqual(sorted(panelIds), sorted(lib.ids))
  assert.deepEqual(sorted(panelIds), sorted(starts.ids))
})

// ------------------------------------------------------------------ 4. Critical lookup preservation (all 10, esp. 4 hidden when OFF)
test('switch OFF: all 10 presets (including the 4 hidden) resolve in model.ts — saved custom themes NEVER fall back to Corporate Light', () => {
  const { shipThemes, model } = loadThemesBundle({ env: {} })
  const corpLight = shipThemes.SHIP.find(t => t.id === 'corporate_light')
  assert.ok(corpLight)

  const savedFromAllTen = []
  for (const preset of shipThemes.SHIP) {
    // 4a. Saved custom theme derived from this preset
    const customProfile = {
      id: `saved-custom-${preset.id}`,
      name: `My ${preset.name} Copy`,
      description: `Derived from ${preset.id}`,
      is_standard: false,
      theme_payload: {
        mode: 'custom',
        preset_id: preset.id,
        primary_hex: '#1F6B4A',
        secondary_hex: '#334455',
        color_overrides: { accent: '#D97706' },
      },
    }
    const resolved = model.themeFromProfile(customProfile)
    assert.equal(resolved.from, preset.id, `themeFromProfile(${preset.id}): from preserved`)
    assert.equal(resolved.dk, preset.dk, `themeFromProfile(${preset.id}): dk preserved`)
    assert.equal(resolved.p.bg, preset.p.bg, `themeFromProfile(${preset.id}): bg preserved (not Corporate Light)`)
    assert.equal(resolved.p.sf, preset.p.sf, `themeFromProfile(${preset.id}): sf preserved`)
    assert.equal(resolved.p.ink, preset.p.ink, `themeFromProfile(${preset.id}): ink preserved`)
    assert.equal(resolved.df, preset.df, `themeFromProfile(${preset.id}): display font preserved`)
    if (preset.id !== 'corporate_light') {
      assert.notEqual(resolved.from, 'corporate_light', `${preset.id} must NOT coerce to corporate_light`)
      assert.notEqual(resolved.p.bg, corpLight.p.bg, `${preset.id} ground must NOT become Corporate Light`)
    }

    // 4b. Saved preset-mode profile derived from this preset
    const presetProfile = {
      id: `saved-preset-${preset.id}`,
      name: `Saved ${preset.name}`,
      is_standard: false,
      theme_payload: { mode: 'preset', preset_id: preset.id },
    }
    const resolvedPreset = model.themeFromProfile(presetProfile)
    assert.equal(resolvedPreset.from, preset.id)
    assert.equal(resolvedPreset.p.pr, preset.p.pr)
    assert.equal(resolvedPreset.p.bg, preset.p.bg)
    assert.equal(resolvedPreset.dk, preset.dk)

    savedFromAllTen.push(resolved)
  }

  // Verify direct lookup, rootPreset, freshDraft, customTheme, selectionFromDraft, and nameTaken for the 4 hidden presets
  for (const hiddenId of FOUR) {
    const preset = shipThemes.SHIP.find(t => t.id === hiddenId)
    const saved = savedFromAllTen.find(t => t.from === hiddenId)
    assert.ok(preset && saved)

    assert.equal(model.rootPreset(savedFromAllTen, hiddenId), hiddenId, `rootPreset(${hiddenId})`)
    assert.equal(model.rootPreset(savedFromAllTen, saved.id), hiddenId, `rootPreset(${saved.id}) keeps ${hiddenId}`)

    const directDraft = model.freshDraft(hiddenId, savedFromAllTen)
    assert.equal(directDraft.from, hiddenId)
    assert.equal(directDraft.main, preset.p.pr)
    assert.equal(directDraft.hf, preset.hf)

    const copyDraft = model.freshDraft(saved.id, savedFromAllTen)
    assert.equal(copyDraft.from, saved.id)
    assert.equal(copyDraft.main, '#1F6B4A')

    const builtFromDirect = model.customTheme(directDraft, savedFromAllTen)
    assert.equal(builtFromDirect.from, hiddenId)
    assert.equal(builtFromDirect.dk, preset.dk)
    assert.equal(builtFromDirect.p.bg, preset.p.bg)

    const builtFromCopy = model.customTheme({ ...copyDraft, name: 'Second copy' }, savedFromAllTen)
    assert.equal(builtFromCopy.from, saved.id)
    assert.equal(builtFromCopy.dk, preset.dk)
    assert.equal(builtFromCopy.p.bg, preset.p.bg)

    const sel = model.selectionFromDraft({ ...copyDraft, name: 'Second copy' }, savedFromAllTen, {
      fontsOn: true,
      paletteMode: () => (preset.dk ? 'dark' : 'light'),
    })
    assert.equal(sel.preset_id, hiddenId, `selectionFromDraft keeps root ${hiddenId}, never corporate_light`)

    assert.equal(model.nameTaken(savedFromAllTen, preset.name), true, `nameTaken still guards hidden shipped name ${preset.name}`)
  }
})

// ------------------------------------------------------------------ 5. UI preservation for saved hidden-base themes (Yours, default, Detail, Create)
test('switch OFF: p.mine, default banner, Detail "Made from ...", and Create step 1/2 preserve saved themes made from hidden presets', () => {
  const { model, views, create } = loadThemesBundle({ env: {} })
  const savedGilded = model.themeFromProfile({
    id: 'usr-gilded-1',
    name: 'Boardroom Gold',
    description: 'Custom gold dark deck',
    is_standard: true,
    theme_payload: { mode: 'custom', preset_id: 'gilded_noir', primary_hex: '#D4AF37', secondary_hex: '#8A6F2E' },
  })
  const mine = [savedGilded]

  // Library: Yours shows Boardroom Gold, default banner names Boardroom Gold, From Deckster shows only 6
  const lib = libraryFromDecksterIds(views, { mine, def: savedGilded.id })
  assert.equal(lib.countBadge, 6)
  assert.deepEqual(sorted(lib.ids), sorted(SIX))
  const libText = textOf(lib.tree)
  assert.ok(libText.includes('New decks start with Boardroom Gold, unless you pick another.'), 'default lookup preserves saved hidden-base theme')
  assert.ok(libText.includes('Boardroom GoldYour default'), 'Yours card preserves saved hidden-base theme')

  // Detail: "Made from Gilded Noir." still resolves against all 10 SHIP
  const detailTree = expand(views.Detail({
    t: savedGilded,
    def: true,
    kind: 'title',
    form: 'dark',
    part: '',
    busy: false,
    onBack() {}, onUse() {}, onCopy() {}, onDef() {}, onUndef() {}, onMore() {},
    onKind() {}, onForm() {}, onPart() {}, onBig() {},
  }))
  assert.ok(textOf(detailTree).includes('Made from Gilded Noir.'), 'Detail preserves base preset lineage for hidden preset')

  // Create Step 1: offers the 6 OFFERED_SHIP presets + p.mine (Boardroom Gold), never the 4 hidden SHIP presets
  const starts = createStartsIds(create, model, { mine, from: savedGilded.id })
  assert.equal(starts.ids.length, 7)
  assert.deepEqual(sorted(starts.ids.slice(0, 6)), sorted(SIX))
  assert.equal(starts.ids[6], savedGilded.id)
  for (const hidden of FOUR) assert.ok(!starts.ids.includes(hidden))

  // Create Step 2: reset button resolves base name from allThemes(p.mine) (both for saved copy & direct hidden preset)
  for (const [fromId, expectedLabel] of [
    [savedGilded.id, 'Back to Boardroom Gold colours'],
    ['gilded_noir', 'Back to Gilded Noir colours'],
  ]) {
    const step2Tree = expand(create.Create({
      d: model.freshDraft(fromId, mine),
      mine,
      step: 2,
      kind: 'text',
      form: 'dark',
      err: '',
      features: { brandKit: true, fonts: true },
      busy: false,
      onStep() {}, onField() {}, onFrom() {}, onReset() {}, onKind() {}, onForm() {},
      onBig() {}, onLeave() {}, onSave() {}, onTake() {},
    }))
    assert.ok(textOf(step2Tree).includes(expectedLabel), `Step 2 reset label preserves ${expectedLabel}`)
  }
})

// ------------------------------------------------------------------ 6. Zero colour, font, or switch-default edits
test('no colour, font, or switch-default changes in shipped themes or theme-builder', () => {
  const { themeBuilder, shipThemes } = loadThemesBundle({ env: {} })
  assert.equal(themeBuilder.THEME_PICKER_CANON_ENABLED, false, 'switch default stays OFF')
  assert.deepEqual(
    plain(shipThemes.SHIP.map(t => [t.id, t.df, t.hf, t.bf, t.dk, t.p.bg, t.p.pr, t.p.ac])),
    [
      ['corporate_light', 'Inter', 'Inter', 'Inter', false, '#F1F4F9', '#16203A', '#D62A3C'],
      ['minimal', 'Inter', 'Inter', 'Inter', false, '#FFFFFF', '#E3241D', '#E3241D'],
      ['executive', 'Playfair Display', 'Inter', 'Inter', false, '#FFFFFF', '#1D5B3C', '#1D5B3C'],
      ['vibrant', 'Lora', 'Inter', 'Inter', false, '#F2EFE5', '#C0392B', '#C0392B'],
      ['pastel', 'Playfair Display', 'Inter', 'Inter', false, '#F1EEE5', '#2E3B20', '#C06A38'],
      ['concrete_acid', 'Inter', 'Inter', 'Inter', false, '#E6E4DE', '#0F0F0D', '#D6F221'],
      ['espresso_editorial', 'Playfair Display', 'Inter', 'Inter', false, '#F4F0E7', '#A9682F', '#A9682F'],
      ['corporate_dark', 'Inter', 'Inter', 'Inter', true, '#0A0C12', '#00E0FF', '#00E0FF'],
      ['gilded_noir', 'Playfair Display', 'Inter', 'Inter', true, '#0F0D09', '#C9A227', '#C9A227'],
      ['mission_amber', 'Playfair Display', 'Inter', 'Inter', true, '#171008', '#E8622C', '#E8622C'],
    ],
  )
  // Verify model.ts, views.tsx, create.tsx import CANONICAL_THEME_PRESET_IDS / OFFERED_SHIP cleanly and introduce no new env switches
  assert.doesNotMatch(read(`${THEMES_DIR}model.ts`), /NEXT_PUBLIC_/, 'model.ts does not read env flags directly')
  assert.doesNotMatch(read(`${THEMES_DIR}views.tsx`), /NEXT_PUBLIC_/, 'views.tsx does not read env flags directly')
  assert.doesNotMatch(read(`${THEMES_DIR}create.tsx`), /NEXT_PUBLIC_/, 'create.tsx does not read env flags directly')
})

// ------------------------------------------------------------------ 7. Negative controls (mutants must fail RED)
test('negative controls: unfiltered Library, unfiltered Create .starts, filtered allThemes lookup, and filtered Detail lineage all fail RED', () => {
  const modelSrc = read(`${THEMES_DIR}model.ts`)
  const viewsSrc = read(`${THEMES_DIR}views.tsx`)
  const createSrc = read(`${THEMES_DIR}create.tsx`)

  // Mutant 1: Library uses SHIP.filter(m) instead of OFFERED_SHIP.filter(m)
  assert.ok(viewsSrc.includes('b = OFFERED_SHIP.filter(m)'))
  const m1 = loadThemesBundle({ env: {}, overrides: { views: viewsSrc.replace('b = OFFERED_SHIP.filter(m)', 'b = SHIP.filter(m)') } })
  const m1Lib = libraryFromDecksterIds(m1.views)
  assert.equal(m1Lib.ids.length, 10)
  assert.throws(() => assert.deepEqual(sorted(m1Lib.ids), sorted(SIX)))

  // Mutant 2: Create .starts uses [...SHIP, ...p.mine] instead of [...OFFERED_SHIP, ...p.mine]
  assert.ok(createSrc.includes('[...OFFERED_SHIP, ...p.mine]'))
  const m2 = loadThemesBundle({ env: {}, overrides: { create: createSrc.replace('[...OFFERED_SHIP, ...p.mine]', '[...SHIP, ...p.mine]') } })
  const m2Starts = createStartsIds(m2.create, m2.model)
  assert.equal(m2Starts.ids.length, 10)
  assert.throws(() => assert.deepEqual(sorted(m2Starts.ids), sorted(SIX)))

  // Mutant 3: model.ts filters allThemes to OFFERED_SHIP (breaks lookup for hidden presets!)
  assert.ok(modelSrc.includes('allThemes = (mine: Sv2Theme[]): Sv2Theme[] => [...mine, ...SHIP]'))
  const m3 = loadThemesBundle({
    env: {},
    overrides: { model: modelSrc.replace('[...mine, ...SHIP]', '[...mine, ...OFFERED_SHIP]') },
  })
  const m3Saved = m3.model.themeFromProfile({
    id: 'usr-gilded-mutant',
    name: 'Mutant Gold',
    is_standard: false,
    theme_payload: { mode: 'custom', preset_id: 'gilded_noir', primary_hex: '#D4AF37', secondary_hex: '#8A6F2E' },
  })
  // When allThemes is wrongly filtered, customTheme inside themeFromProfile falls back to Corporate Light!
  assert.equal(m3Saved.from, 'corporate_light', 'mutant proves filtering allThemes breaks hidden preset into Corporate Light')
  assert.throws(() => assert.equal(m3Saved.from, 'gilded_noir'))

  // Mutant 4: Detail uses OFFERED_SHIP.find instead of SHIP.find (drops "Made from Gilded Noir.")
  assert.ok(viewsSrc.includes('SHIP.find(x => x.id === t.from)'))
  const m4 = loadThemesBundle({
    env: {},
    overrides: { views: viewsSrc.replace('SHIP.find(x => x.id === t.from)', 'OFFERED_SHIP.find(x => x.id === t.from)') },
  })
  const m4Saved = m4.model.themeFromProfile({
    id: 'usr-gilded-m4',
    name: 'Boardroom Gold',
    is_standard: false,
    theme_payload: { mode: 'custom', preset_id: 'gilded_noir', primary_hex: '#D4AF37', secondary_hex: '#8A6F2E' },
  })
  const m4Detail = expand(m4.views.Detail({
    t: m4Saved, def: false, kind: 'title', form: 'dark', part: '', busy: false,
    onBack() {}, onUse() {}, onCopy() {}, onDef() {}, onUndef() {}, onMore() {},
    onKind() {}, onForm() {}, onPart() {}, onBig() {},
  }))
  assert.ok(!textOf(m4Detail).includes('Made from Gilded Noir.'), 'mutant proves filtering Detail breaks hidden preset lineage')
})

console.log(`commonThemes: ${passed}/${passed} checks passed`)
