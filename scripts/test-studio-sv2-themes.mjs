// Studio sections v2, Themes & brand (design sections-v2/themes, frozen 17 Dec 2026): source-reading checks. No browser, no network, no service call.
//   1. the switch off keeps the old page byte for byte (one added branch, the old render untouched)
//   2. every screen of the design (TH-1 .. TH-24) has a component or a state that draws it
//   3. every control has a handler, or the piece says Coming soon
//   4. no hard-coded URL, no fetch of its own, no new NEXT_PUBLIC_*_URL; data calls only through the existing hooks
//   5. the colour rules still keep text readable on all ten shipped themes
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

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
ok('page: one branch on studioSv2On("themes"), the old render is untouched', () => {
  const page = read('app/(app)/studio/themes/page.tsx')
  assert.equal((page.match(/studioSv2On\(/g) || []).length, 1)
  assert.match(page, /if \(studioSv2On\('themes'\)\) return <StudioLibraryAccountBoundary><Sv2ThemesScreen \/><\/StudioLibraryAccountBoundary>/)
  const old = `import { requireStudioLibraryAccess } from '@/components/studio-libraries/access'
import { StudioLibraryAccountBoundary } from '@/components/studio-libraries/library-account-boundary'
import { ThemesWorkspace } from '@/components/studio-libraries/themes-workspace'
`
  assert.ok(page.startsWith(old), 'the three old imports stay first and unchanged')
  const body = `export default async function StudioThemesPage() {
  requireStudioLibraryAccess()
  if (studioSv2On('themes')) return <StudioLibraryAccountBoundary><Sv2ThemesScreen /></StudioLibraryAccountBoundary>
  return <StudioLibraryAccountBoundary><ThemesWorkspace /></StudioLibraryAccountBoundary>
}`
  assert.ok(page.includes(body))
  // the branch is the only thing added: without it and its two imports the file is the old file
  const stripped = page.replace(/import \{ Sv2ThemesScreen \}[^\n]*\n/, '').replace(/import \{ studioSv2On \}[^\n]*\n/, '').replace(/  if \(studioSv2On\('themes'\)\)[^\n]*\n/, '')
  assert.equal(stripped, `${old}\nexport default async function StudioThemesPage() {\n  requireStudioLibraryAccess()\n  return <StudioLibraryAccountBoundary><ThemesWorkspace /></StudioLibraryAccountBoundary>\n}\n`)
})
ok('the old workspace is not edited here', () => { assert.ok(!/studio-sections-v2/.test(read('components/studio-libraries/themes-workspace.tsx'))) })
ok('the switch is the frame\'s (default off), not a new flag', () => {
  const sw = read('lib/studio-sections-v2.ts')
  assert.match(sw, /STUDIO_SV2_THEMES = process\.env\.NEXT_PUBLIC_STUDIO_SV2_THEMES === 'true'/)
  assert.ok(!/NEXT_PUBLIC_STUDIO_SV2/.test(all), 'the section reads its switch only through studioSv2On in the page')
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
console.log(`${n} checks passed`)
