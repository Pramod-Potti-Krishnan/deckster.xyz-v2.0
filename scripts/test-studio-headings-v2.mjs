// Studio sub-page headings, one format (PK, 20 Dec 2026). Switch NEXT_PUBLIC_STUDIO_HEADINGS_V2 (exact "true", Studio shell only), default off.
// The format is the "Your decks" heading (a large title, a small grey line below); it is applied to Templates, Themes & brand, Knowledge (the Second brain page and the revised Knowledge),
// Intelligence (old and revised) and Your details; the top bar's duplicate page name goes on those pages; Templates shows clean titles and a loading line.
//
// Run: node scripts/test-studio-headings-v2.mjs   (plain node: transpile + vm + react-dom/server, no network, no browser, no env)
//   STUDIO_HEADINGS_V2_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 135f9f94, the uat head this was built on).
//
// Proven on the REAL route templates, frame, helpers and CSS:
//   1. the switch: exact "true", default off, Studio shell only; independent of the four section switches (their lines are unchanged);
//   2. switch off: every route template returns its children byte for byte (rendered for every page x every section switch); every page and layout file is the base commit's, byte for byte;
//      the only edited pre-existing component source is the revised Templates list's name line (the old Templates page's source is held byte for byte by older pins and is not edited);
//   3. switch on: each listed page is marked; Templates / Themes & brand / Knowledge with their revised screens get the title and line drawn; every other route (builder, companions, ...) is untouched;
//   4. the CSS: the title and line values are the "Your decks" values read from components/builder/studio-decks.css; every page's own title, line and eyebrow is reached by a selector that exists in that page's source;
//      the top bar rule targets the span the top bar really renders (app-header.tsx is not edited);
//   5. Templates titles: several raw upload names, one without a suffix; the loading line.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripThemeActions135 } from './studio-135-theme-actions-strip.mjs'
import { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs'
import { strip088SilentPublishLater } from './studio-088-silent-publish-strip.mjs'
import { stripDialogFocus114Later } from './studio-114-dialog-focus-strip.mjs'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_HEADINGS_V2_BASE || '135f9f94'
const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
function baseSource(rel) {
  try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return git(['show', `${BASE_COMMIT}:${rel}`]) } catch { return null }
}
let checks = 0
const count = fn => (...args) => { checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), nomatch = count(assert.doesNotMatch), deepEq = count(assert.deepEqual)

const compile = (source, fileName) => ts.transpileModule(source, { fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
const pathnameRef = { value: '/studio/templates' }
const cache = new Map()
// Loads a repo source (TS/TSX) with its @/ imports resolved to the repo, css imports ignored, next/navigation stubbed; `env` is what process.env reads inside it.
function load(rel, env) {
  const key = rel + JSON.stringify(env)
  if (cache.has(key)) return cache.get(key)
  const module = { exports: {} }
  cache.set(key, module.exports)
  const require = id => {
    if (id === 'react') return React
    if (id === 'react/jsx-runtime') return jsxRuntime
    if (id === 'next/navigation') return { usePathname: () => pathnameRef.value }
    if (id.endsWith('.css')) return {}
    if (id.startsWith('@/')) return load(id.slice(2) + (fs.existsSync(path.join(repoRoot, id.slice(2) + '.ts')) ? '.ts' : '.tsx'), env)
    throw new Error('unexpected import ' + id + ' from ' + rel)
  }
  new Function('module', 'exports', 'require', 'process', compile(read(rel), rel))(module, module.exports, require, { env })
  cache.set(key, module.exports)
  return module.exports
}

const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const ON = { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true' }
const SV2_ALL = { NEXT_PUBLIC_STUDIO_SV2_THEMES: 'true', NEXT_PUBLIC_STUDIO_SV2_TEMPLATES: 'true', NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true', NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: 'true' }

// ---------------------------------------------------------------- 1. the switch
const switchSource = read('lib/studio-sections-v2.ts')
match(switchSource, /export const STUDIO_HEADINGS_V2 = process\.env\.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === 'true'/, 'a literal exact-"true" env read, so Next inlines it')
match(switchSource, /export const studioHeadingsV2On = \(\): boolean => process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && STUDIO_HEADINGS_V2/, 'Studio shell only')
const baseSwitch = baseSource('lib/studio-sections-v2.ts')
if (baseSwitch) ok(switchSource.startsWith(baseSwitch), 'the four section switches and studioSv2On are unchanged: the file only gains lines at its end')
const lib = env => load('lib/studio-sections-v2.ts', env)
eq(lib({}).studioHeadingsV2On(), false, 'default off')
for (const [label, env] of [['flag alone, no shell', { NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true' }], ['shell alone', SHELL], ['"false"', { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'false' }], ['"TRUE"', { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'TRUE' }], ['"1"', { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: '1' }], ['empty', { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: '' }]]) eq(lib(env).studioHeadingsV2On(), false, 'off: ' + label)
eq(lib(ON).studioHeadingsV2On(), true, 'on: exact "true" with the shell')
for (const section of ['themes', 'intelligence', 'templates', 'knowledge']) {
  eq(lib({ ...SHELL, ...SV2_ALL }).studioSv2On(section), true, 'section switch ' + section + ' is its own')
  eq(lib({ ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true' }).studioSv2On(section), false, 'the headings switch does not turn ' + section + ' on')
  eq(lib({ ...ON, ...SV2_ALL }).studioHeadingsV2On(), true, 'and the section switches do not turn headings on / off')
}

// ---------------------------------------------------------------- 2. switch off: byte for byte
const TEMPLATES = ['app/(app)/studio/template.tsx', 'app/(app)/knowledge/template.tsx', 'app/(app)/dashboard/template.tsx']
const ROUTES = ['/dashboard', '/studio/templates', '/studio/themes', '/knowledge', '/studio/intelligence', '/studio/details', '/studio/companions', '/studio/companions/create', '/builder', '/settings']
const kid = React.createElement('main', { 'data-kid': 'page' }, React.createElement('h1', null, 'The page'), React.createElement('p', null, 'its own line'))
const kidMarkup = renderToStaticMarkup(kid)
const renderTemplate = (rel, env, route) => {
  pathnameRef.value = route
  const mod = load(rel, env)
  return renderToStaticMarkup(React.createElement(mod.default, null, kid))
}
for (const rel of TEMPLATES) {
  for (const sv2 of [{}, SV2_ALL]) {
    for (const [label, env] of [['unset', { ...sv2 }], ['shell only', { ...SHELL, ...sv2 }], ['flag without the shell', { NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true', ...sv2 }], ['"false"', { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'false', ...sv2 }]]) {
      for (const route of ROUTES) eq(renderTemplate(rel, env, route), kidMarkup, `${rel} off (${label}, ${Object.keys(sv2).length ? 'section switches on' : 'section switches off'}) on ${route}: its children exactly`)
    }
  }
}
// every page, layout and section template file is the base commit's, byte for byte
const HELD = ['app/(app)/dashboard/page.tsx', 'app/(app)/dashboard/layout.tsx', 'app/(app)/studio/details/page.tsx', 'app/(app)/studio/intelligence/page.tsx', 'app/(app)/studio/intelligence/layout.tsx', 'app/(app)/studio/templates/page.tsx', 'app/(app)/studio/templates/layout.tsx',
  'app/(app)/studio/themes/page.tsx', 'app/(app)/studio/themes/layout.tsx', 'app/(app)/studio/themes/template.tsx', 'app/(app)/layout.tsx', 'components/layout/app-header.tsx', 'components/layout/studio-rail.tsx',
  'components/studio-libraries/templates-workspace.tsx', 'components/studio-personal/details-workspace.tsx', 'components/studio-personal/intelligence-workspace.tsx', 'components/studio-libraries/library-controls.tsx', 'components/studio-libraries/themes-workspace.tsx',
  'components/studio-sections-v2/intelligence/intelligence-v2.tsx', /* knowledge/screen.tsx left the base-identical list: Knowledge live data (WP-7, NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE) edits it; its heading line is still pinned below (the <h1>Knowledge</h1> checks) and test-studio-knowledge-live.mjs hashes its off-render against the base commit */ 'components/studio-sections-v2/themes/app.tsx', 'components/studio-sections-v2/templates/entry.tsx', 'components/studio-sections-v2/frame/primitives.tsx', 'components/studio-sections-v2/frame/sv2-frame.css']
// WP-T3 (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): components/studio-sections-v2/templates/sv2-templates.tsx is the one container that wires the live Templates parts, so it is no longer held here; scripts/test-studio-templates-live.mjs proves it is unchanged with that switch off.
if (baseSource('lib/studio-sections-v2.ts')) {
  for (const rel of HELD) eq(stripThemeActions135(rel, stripDialogFocus114Later(rel, strip088SilentPublishLater(rel, stripCloseDeck058Later(rel, read(rel))))), baseSource(rel), rel + ' is the base commit\'s, byte for byte')
  // the one edited component source differs from base by its Templates-name line only
  const withoutEdit = (rel, edits) => edits.reduce((text, [from, to]) => { ok(text.includes(from), rel + ': edit present: ' + from.slice(0, 40)); return text.replace(from, to) }, read(rel))
  // PK-2012-E (NEXT_PUBLIC_STUDIO_FINISH_V2): the old Knowledge page's own title reads "Knowledge" with the finish switch on. That one line is the only difference this pin allows: with it undone, the page is the base's, byte for byte.
  eq(withoutEdit('app/(app)/knowledge/page.tsx', [['{STUDIO_SHELL && !(process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === "true" && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === "true") ? "Second Brain" : "Knowledge"}{/* PK-2012-E: the title reads Knowledge with the finish switch on (it counts with the headings switch, as lib/studio-finish-v2.ts says) */}', '{STUDIO_SHELL ? "Second Brain" : "Knowledge"}']]), baseSource('app/(app)/knowledge/page.tsx'), 'app/(app)/knowledge/page.tsx is the base commit\'s, byte for byte, but for the finish switch\'s title line')
  // WP-T3 (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): model.ts also carries the live Templates additions (all inert with that switch off; scripts/test-studio-templates-live.mjs hashes the off behaviour against the base). They are listed here as edits to undo, so this pin still proves nothing else changed.
  eq(withoutEdit('components/studio-sections-v2/templates/model.ts', [
    ["import { studioTemplatesLiveOn } from '@/lib/studio-templates-live' // NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE (default off): the record's own `title`; off, nothing here changes\nimport type { Choice, LibraryInfo, LiveBox, LiveSrc, PreviewStatus } from './live'\n", ""],
    ["  /** Live only (NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE): the first slide's picture while it is fresh, and the state of the previews; both undefined with the switch off. */\n  cover?: LiveSrc | null\n  preview?: PreviewStatus | null\n", ""],
    ["/** What the page calls a template: with the live switch on, the record's own `title` (Director's clean title), else exactly what it was (today's cleaned name, or the stored name). */\nfunction recordTitle(row: SavedTemplate): string {\n  if (studioTemplatesLiveOn()) {\n    const title = (row as { title?: unknown }).title\n    if (typeof title === 'string' && title.trim()) return title.trim()\n  }\n  return templateTitle(row.name)\n}\n\n", ""],
    ["    name: recordTitle(row),\n", "    name: templateTitle(row.name),\n"],
    ["}\n\n/** Live only: a template with its first-slide picture and the state of its previews (Director's library read). A Composer template whose previews are being drawn is \"prepared, not checked yet\" (TP2-18), one whose drawing failed is TP2-19. */\nexport function withLive(t: Tpl, info: LibraryInfo | undefined): Tpl {\n  if (!t.composer) return { ...t, cover: null, preview: null }\n  const preview = info?.status ?? null\n  return { ...t, cover: info?.cover ?? null, preview, readiness: preview === 'drawing' ? 'prepared' : preview === 'failed' ? 'failed' : t.readiness }\n", ""],
    ["  /** Live only: Director's own place (its id, the box on the slide in a 1920 x 1080 canvas, whether it was measured, the stored stay / leave choice). Absent with the switch off. */\n  id?: string\n  box?: LiveBox | null\n  measured?: boolean\n  choice?: Choice | null\n", ""],
    ["  for (const s of slides) s.places?.forEach((p, i) => { if (p.kind === 'x') out.push({ slide: s.n, place: i, name: p.name, note: p.choice === 'leave' ? 'Left out' : 'Stays as in your file' }) })\n", "  for (const s of slides) s.places?.forEach((p, i) => { if (p.kind === 'x') out.push({ slide: s.n, place: i, name: p.name, note: 'Stays as in your file' }) })\n"],,
    ["import { templateTitle } from '@/lib/studio-template-title' // NEXT_PUBLIC_STUDIO_HEADINGS_V2 (default off): the clean title; off, the name exactly as stored\n", ''], ['name: templateTitle(row.name),', 'name: row.name,']
  ]), baseSource('components/studio-sections-v2/templates/model.ts'), 'templates/model.ts: the base file plus the title import and call, and the WP-T3 live additions')
} else console.log('note: base commit ' + BASE_COMMIT + ' is not in this clone; the byte-for-byte base comparisons were skipped')

// ---------------------------------------------------------------- 3. switch on
const frameSource = read('components/studio-headings-v2/frame.tsx')
match(frameSource, /^"use client"/, 'the frame is a client component (it reads the path)')
const words = load('lib/studio-headings-v2.ts', {}).STUDIO_HEADING_WORDS
const page = load('lib/studio-headings-v2.ts', {}).studioHeadingPage
deepEq(['/dashboard', '/studio/templates', '/studio/themes', '/knowledge', '/studio/intelligence', '/studio/details'].map(page), ['decks', 'templates', 'themes', 'knowledge', 'intelligence', 'details'], 'the six pages by path')
for (const other of ['/builder', '/studio', '/studio/companions', '/studio/companions/create', '/settings', '/billing', '/studio/templates/', '/knowledge/x', '', null, undefined]) eq(page(other), null, 'not a heading page: ' + String(other))
const titleMarkup = (title, line, pg) => `<div data-studio-page-title-v2="true" data-sh2-page="${pg}" class="sh2-title"><h1>${title.replace('&', '&amp;')}</h1><p>${line}</p></div>`
const marker = (pg, inner) => `<div data-studio-headings-v2="${pg}" class="sh2-frame">${inner}</div>`
const LOADING = '<p data-studio-templates-loading="true" class="sh2-loading" role="status">Loading your templates…</p>'
const rend = (env, route) => renderTemplate(route === '/knowledge' ? 'app/(app)/knowledge/template.tsx' : route === '/dashboard' ? 'app/(app)/dashboard/template.tsx' : 'app/(app)/studio/template.tsx', env, route)
// decks, intelligence, details: marked, no title drawn (the page's own title is restyled in place)
for (const [route, pg] of [['/dashboard', 'decks'], ['/studio/intelligence', 'intelligence'], ['/studio/details', 'details']]) {
  eq(rend({ ...ON }, route), marker(pg, kidMarkup), route + ': marked only')
  eq(rend({ ...ON, ...SV2_ALL }, route), marker(pg, kidMarkup), route + ': marked only, section switches on')
}
// Templates: old page: a title and a loading line until the page arrives; revised page: the title drawn
eq(rend({ ...ON }, '/studio/templates'), marker('templates', titleMarkup('Templates', words.templates.subtitle, 'templates').replace('class="sh2-title"', 'class="sh2-title sh2-pre"') + LOADING + kidMarkup), 'templates, old page: loading title and line, then the page')
eq(rend({ ...ON, NEXT_PUBLIC_STUDIO_SV2_TEMPLATES: 'true' }, '/studio/templates'), marker('templates', titleMarkup('Templates', words.templates.subtitle, 'templates') + LOADING + kidMarkup), 'templates, revised page: the title, the loading line, the page')
// Themes and Knowledge: the revised screens get the title drawn, the old pages their own
eq(rend({ ...ON }, '/studio/themes'), marker('themes', kidMarkup), 'themes, old page: marked only')
eq(rend({ ...ON, NEXT_PUBLIC_STUDIO_SV2_THEMES: 'true' }, '/studio/themes'), marker('themes', titleMarkup('Themes & brand', words.themes.subtitle, 'themes') + kidMarkup), 'themes, revised page: the title drawn')
eq(rend({ ...ON }, '/knowledge'), marker('knowledge', kidMarkup), 'knowledge, old page: marked only')
eq(rend({ ...ON, NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true' }, '/knowledge'), marker('knowledge', titleMarkup('Knowledge', words.knowledge.subtitle, 'knowledge') + kidMarkup), 'knowledge, revised page: the title drawn')
// the other switches are independent: one section's switch draws only its own title
eq(rend({ ...ON, NEXT_PUBLIC_STUDIO_SV2_THEMES: 'true' }, '/studio/templates').includes('<h1>Themes'), false, 'a section switch draws only its own page title')
// routes that are not listed are not touched even with everything on
for (const route of ['/builder', '/studio/companions', '/studio/companions/create', '/settings']) for (const rel of TEMPLATES) eq(renderTemplate(rel, { ...ON, ...SV2_ALL }, route), kidMarkup, rel + ' on ' + route + ': not a heading page, children exactly')
// the words: the pages' own (never invented)
eq(words.templates.subtitle, 'Reusable story structure, slide roles, and content slots.', 'Templates: the old page\'s own line')
ok(read('components/studio-libraries/templates-workspace.tsx').includes(words.templates.subtitle), 'Templates line is in the old page')
eq(words.themes.subtitle, 'A reusable visual identity. Your story structure stays separate.', 'Themes: the old page\'s own line')
ok(read('components/studio-libraries/themes-workspace.tsx').includes(words.themes.subtitle), 'Themes line is in the old page')
ok(read('components/studio-sections-v2/knowledge/route.tsx').includes('Connect the places where your documents live, and each deck searches them where they are.'), 'Knowledge line is the revised page\'s own sentence')
ok(read('components/studio-sections-v2/knowledge/screen.tsx').includes('<h1>Knowledge</h1>'), 'Knowledge title is the revised page\'s own word')

// ---------------------------------------------------------------- 4. the CSS
const css = read('components/studio-headings-v2/studio-headings-v2.css')
const decks = read('components/builder/studio-decks.css')
const decl = (source, selector) => { const at = source.indexOf(selector + ' {'); ok(at >= 0, 'rule: ' + selector); return source.slice(at + selector.length + 2, source.indexOf('}', at)).replace(/\s+/g, ' ').trim() }
const deckTitle = decl(decks, '[data-studio-v4-shell="true"] [data-studio-deck-heading] h1')
const deckLine = decl(decks, '[data-studio-v4-shell="true"] [data-studio-deck-welcome] p')
for (const [prop, value] of [['font-size', '24px'], ['line-height', '32px'], ['font-weight', '600'], ['letter-spacing', '-.025em']]) match(deckTitle, new RegExp(`${prop}: ${value.replace(/[.+-]/g, '\\$&')};`), 'Your decks title ' + prop)
for (const [prop, value] of [['font-size', '13px'], ['line-height', '20px'], ['color', 'var\\(--ss-muted\\)']]) match(deckLine, new RegExp(`${prop}: ${value};`), 'Your decks line ' + prop)
match(decks, /\[data-studio-deck-heading\] h1 \{ font-size: 21px; line-height: 28px; \}/, 'Your decks title on a phone')
const titleRule = css.slice(css.indexOf('[data-studio-v4-shell="true"] .sh2-title h1,'), css.indexOf('{', css.indexOf('.sv2-intelligence .iv2 .ih h2 {')) + 400)
match(titleRule, /margin: 0 0 8px; font-family: inherit; font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -\.025em; color: var\(--ss-text\);/, 'the title values are Your decks\'s (8px below it: its heading row\'s margin-bottom)')
match(decl(decks, '[data-studio-v4-shell="true"] [data-studio-deck-heading]'), /margin-bottom: 8px;/, 'Your decks 8px below the title')
match(css, /margin: 0; font-size: 13px; line-height: 20px; font-weight: 400; color: var\(--ss-muted\);/, 'the line values are Your decks\'s')
match(css, /@media \(max-width: 640px\) \{[^}]*font-size: 21px; line-height: 28px;/s, 'the phone title size is Your decks\'s')
// every rule is scoped: nothing matches without the frame (the marker is drawn only with the switch on)
const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(rule => rule.split('{')[0].replace(/@media[^{]*$/, '').trim()).filter(Boolean)
const topLevel = list => { const out = []; let depth = 0, at = 0; for (let i = 0; i < list.length; i++) { if (list[i] === '(' || list[i] === '[') depth++; else if (list[i] === ')' || list[i] === ']') depth--; else if (list[i] === ',' && depth === 0) { out.push(list.slice(at, i)); at = i + 1 } } out.push(list.slice(at)); return out.map(s => s.trim()).filter(Boolean) }
for (const selectorList of rules) for (const selector of topLevel(selectorList)) ok(/data-studio-headings-v2|\.sh2-/.test(selector), 'scoped to the frame: ' + selector)
// the top bar: the span the rule hides is the span the top bar draws for these pages, and the neighbours stay
const header = read('components/layout/app-header.tsx')
match(header, /<span className="text-sm font-semibold">\{pathname === "\/dashboard" \? navLabels\.decks : pathname === "\/knowledge" \? navLabels\.knowledge/, 'the top bar draws the page name in span.text-sm.font-semibold')
for (const name of ['"Your details"', '"Templates"', '"Themes & brand"', '"Intelligence"']) ok(header.includes(name), 'the top bar names ' + name + ' for the listed pages')
match(css, /\[data-studio-v4-shell-column\]:has\(\[data-studio-headings-v2\]\) > \[data-studio-v4-shell-header\] > div > span\.text-sm\.font-semibold \{ display: none; \}/, 'the rule hides the top bar name when a listed page is on screen')
match(read('app/(app)/layout.tsx'), /<div data-studio-v4-shell-column="true">\s*<AppHeader \/>\s*<div data-studio-v4-shell-workspace="true">\{children\}<\/div>/, 'the header and the workspace are siblings in the shell column')
nomatch(css, /data-studio-library-back|data-studio-p2-new-deck/, '"Back to Studio" and "+ Presentation" are not touched')
// the page's own title, line and eyebrow: the selectors reach elements that exist in each page
const exists = [
  ['components/studio-libraries/library-controls.tsx', ['className="sl-heading"', 'className="sl-eyebrow"', '<h1>{title}</h1>', '<p>{description}</p>']],
  ['components/studio-personal/details-workspace.tsx', ['<header className="sp-heading">', '<p className="sp-eyebrow">', '<h1>Your details</h1>']],
  ['components/studio-personal/intelligence-workspace.tsx', ['<header className="sp-heading">', '<p className="sp-eyebrow">', '<h1>Intelligence</h1>']],
  ['components/studio-personal/intelligence-p2.tsx', ['<header className="sp-heading">', '<h1>Intelligence</h1>']],
  ['app/(app)/knowledge/page.tsx', ['data-studio-knowledge="true"', 'data-studio-knowledge-role="caption"', 'data-studio-knowledge-role="title"', 'className="sk-page-subtitle"']],
  ['components/studio-sections-v2/intelligence/intelligence-v2.tsx', ['<div className="iv2">', '<div className="ih">', '<h2>Intelligence</h2><p className="mu">']],
  ['components/studio-sections-v2/knowledge/screen.tsx', ['<div className="kn-top"><h1>Knowledge</h1>']],
  ['components/studio-sections-v2/themes/app.tsx', ['<h1 className="sv2-sr">']],
]
for (const [rel, parts] of exists) for (const part of parts) ok(read(rel).includes(part), rel + ' has ' + part)
for (const selector of ['.studio-library[data-studio-library] .sl-heading h1', '.sp-workspace .sp-heading h1', '[data-studio-knowledge="true"] h1[data-studio-knowledge-role="title"]', '.sv2-intelligence .iv2 .ih h2', '.sv2-themes .sv2-sr', '.sv2-knowledge .kn-top h1', '.sk-page-subtitle', '.sv2-intelligence .iv2 .ih p.mu']) ok(css.includes(selector), 'css reaches ' + selector)
ok(read('components/studio-libraries/library-controls.tsx').includes('data-studio-library={workspaceId ?? title.toLowerCase()}'), 'LibraryWorkspace carries data-studio-library')
ok(/sp-workspace sp-intelligence/.test(read('components/studio-personal/intelligence-workspace.tsx')) && /sp-workspace sp-details/.test(read('components/studio-personal/details-workspace.tsx')), 'the personal pages are .sp-workspace')
ok(/Sv2Page section="intelligence"/.test(read('components/studio-sections-v2/intelligence/intelligence-v2.tsx')) && /Sv2Page section="themes"/.test(read('components/studio-sections-v2/themes/app.tsx')) && /Sv2Page section="knowledge"/.test(read('components/studio-sections-v2/knowledge/screen.tsx')), 'the revised sections are .sv2-<section>')

// ---------------------------------------------------------------- 5. Templates: clean titles and the loading line
const title = load('lib/studio-template-title.ts', ON)
const titleOff = load('lib/studio-template-title.ts', SHELL)
const RAW = [
  ['J1-rollout-40-stores.pptx — upload 2026-10-29 14:52 UTC [3f2a9c1e-7b44-4d0a-9f51-2b8e6a1c0d77]', 'J1-rollout-40-stores'],
  ['Q3 board update.PPTX — upload 2026-10-15 09:05 UTC [a1b2c3d4-0000-4000-8000-000000000002]', 'Q3 board update'],
  ['Rollout, 40 stores.pptx — upload 2026-10-29 14:52 UTC [3f2a9c1e-7b44-4d0a-9f51-2b8e6a1c0d77]', 'Rollout, 40 stores'],
  ['Board_pack_v2.pptx — upload 2026-11-02 08:00 UTC', 'Board_pack_v2'],
  ['Site plan.pptx - upload 2026-11-02 08:00 UTC [abcdef12-3456]', 'Site plan'],
  ['Operating model review', 'Operating model review'],
  ['Board update', 'Board update'],
  ['Summer plan.pptx', 'Summer plan'],
  ['My template [3f2a9c1e-7b44-4d0a-9f51-2b8e6a1c0d77]', 'My template'],
  ['Upload strategy — upload plan', 'Upload strategy — upload plan'],
  ['.pptx', '.pptx'], ['', ''], ['   ', '   '],
]
for (const [raw, clean] of RAW) {
  eq(title.cleanTemplateTitle(raw), clean, 'clean: ' + raw)
  eq(title.templateTitle(raw), clean, 'on shows the clean title: ' + raw)
  eq(titleOff.templateTitle(raw), raw, 'off shows the name exactly as stored: ' + raw)
  eq(title.cleanTemplateTitle(title.cleanTemplateTitle(raw)), title.cleanTemplateTitle(raw), 'idempotent: ' + raw)
}
const model = read('components/studio-sections-v2/templates/model.ts')
// WP-T3: the call now sits in recordTitle(row) (the record's own `title` first when NEXT_PUBLIC_STUDIO_TEMPLATES_LIVE is on, else this clean name)
match(model, /(name: |return )templateTitle\(row\.name\)/, 'the revised list shows the clean title')
match(model, /raw: row,/, 'and keeps the stored row as it was (nothing stored changes)')
nomatch(read('lib/studio-template-title.ts'), /fetch\(|renameTemplate|PATCH|PUT|localStorage/, 'display only: no request, no write')
// the loading line: Templates only, and it yields to the page, the account check or the revised screen's own status line
match(css, /\.sh2-frame\[data-studio-headings-v2\]:has\(\[data-sv2\], \.studio-library, \[role="status"\]:not\(\.sh2-loading\)\) \.sh2-loading,\s*\.sh2-frame\[data-studio-headings-v2\]:has\(\.studio-library\) \.sh2-pre \{ display: none; \}/, 'the loading line and the loading title give way to the page')
for (const route of ['/dashboard', '/studio/themes', '/knowledge', '/studio/intelligence', '/studio/details']) eq(rend({ ...ON, ...SV2_ALL }, route).includes('Loading your templates'), false, 'no loading line on ' + route)
eq(rend({ ...ON }, '/studio/templates').includes('Loading your templates…'), true, 'the loading line is on Templates')
match(read('components/studio-libraries/library-account-boundary.tsx'), /Verifying your account…/, 'the account check\'s own line, which the CSS styles as the loading line')

// ---------------------------------------------------------------- wiring
const pkg = JSON.parse(read('package.json'))
eq(pkg.scripts['test:studio-headings-v2'], 'node scripts/test-studio-headings-v2.mjs', 'package.json script')
console.log(`studio headings v2: ok (${checks} checks)`)
