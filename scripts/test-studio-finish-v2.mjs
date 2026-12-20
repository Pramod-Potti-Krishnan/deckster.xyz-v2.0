// Studio sub-pages, finish and consistency (PK-2012-D, 20 Dec 2026). Switch NEXT_PUBLIC_STUDIO_FINISH_V2 (exact "true"), default off; it counts only in the Studio shell with the headings switch on
// (the headings frame carries its rules). The six pages (Your decks, Templates, Themes & brand, Knowledge, Intelligence, Your details) read as one website: one content width, one left edge, one type
// scale, one tab style, one primary-button style and place, the duplicate lines gone, and the left menu's "Second brain" named "Knowledge".
//
// Run: node scripts/test-studio-finish-v2.mjs   (plain node: transpile + vm + react-dom/server, no network, no browser, no env)
//   STUDIO_FINISH_V2_BASE=<commit> overrides the base commit the switch-off identity is checked against (default 128ff4e8, the uat head this was built on).
// PK-2012-E (20 Dec, same switch): card titles, body and captions on one scale on old and revised pages (type size only; the drawn specimens stay), "Knowledge" in the left menu whatever the plain-label switch says and as the old Knowledge page's title,
// old Intelligence's own Back to Studio gone, the old Create | Library and Current workflows | Design preview switchers as the same underline tabs, and the see-through page wrappers kept (they show the workspace's own background).
// The measured table (left x of heading, subtitle, tabs, content; content width; type sizes) is scripts/studio-finish-measure.py: a manual check with a browser, not part of this suite.
//
// Proven on the REAL frame, templates, helpers, nav labels and CSS:
//   1. the switch: exact "true", default off, Studio shell AND headings switch; independent of the four section switches;
//   2. switch off: the frame renders byte for byte what the base frame rendered (every page x every section switch x headings on), the route templates and every page/layout file are the base's,
//      and the nav labels are the base's;
//   3. switch on: the frame carries the marker on the six pages only; with the headings switch off nothing is drawn; the nav label reads Knowledge (only the plain-label word changes);
//   4. the CSS: every rule is scoped to the marker; one width token and one gutter token reach all six pages (old and revised), one title/subtitle token set, one tab rule for the three tab styles,
//      one primary-button rule; the duplicate lines are hidden by selectors that exist in the sources; every selector it uses exists in the page sources it targets;
//   5. mutants: each of the load-bearing lines, changed, is caught.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const BASE_COMMIT = process.env.STUDIO_FINISH_V2_BASE || '128ff4e8'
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
// Loads a source (TS/TSX; `overrides` replaces a repo file's text, used for the base frame and the mutants) with @/ imports resolved to the repo, css ignored, next/navigation stubbed.
function load(rel, env, overrides = {}) {
  const key = rel + JSON.stringify(env) + JSON.stringify(Object.keys(overrides)) + Object.values(overrides).map(v => v.length).join(',')
  if (cache.has(key)) return cache.get(key)
  const module = { exports: {} }
  cache.set(key, module.exports)
  const require = id => {
    if (id === 'react') return React
    if (id === 'react/jsx-runtime') return jsxRuntime
    if (id === 'next/navigation') return { usePathname: () => pathnameRef.value }
    if (id.endsWith('.css')) return {}
    if (id.startsWith('@/')) return load(id.slice(2) + (fs.existsSync(path.join(repoRoot, id.slice(2) + '.ts')) ? '.ts' : '.tsx'), env, overrides)
    throw new Error('unexpected import ' + id + ' from ' + rel)
  }
  const text = rel in overrides ? overrides[rel] : read(rel)
  new Function('module', 'exports', 'require', 'process', compile(text, rel))(module, module.exports, require, { env })
  cache.set(key, module.exports)
  return module.exports
}

const SHELL = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const HEAD = { ...SHELL, NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true' }
const ON = { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }
const SV2_ALL = { NEXT_PUBLIC_STUDIO_SV2_THEMES: 'true', NEXT_PUBLIC_STUDIO_SV2_TEMPLATES: 'true', NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE: 'true', NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: 'true' }

// ---------------------------------------------------------------- 1. the switch
const SWITCH_FILE = 'lib/studio-finish-v2.ts'
const switchSource = read(SWITCH_FILE)
match(switchSource, /export const STUDIO_FINISH_V2 = process\.env\.NEXT_PUBLIC_STUDIO_FINISH_V2 === 'true'/, 'a literal exact-"true" env read, so Next inlines it')
match(switchSource, /process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process\.env\.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === 'true' && STUDIO_FINISH_V2/, 'the Studio shell and the headings switch')
const fin = env => load(SWITCH_FILE, env)
eq(fin({}).studioFinishV2On(), false, 'default off')
for (const [label, env] of [
  ['flag alone, no shell', { NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }], ['flag and headings, no shell', { NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true', NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }],
  ['shell and flag, no headings', { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }], ['shell and headings only', HEAD],
  ['"false"', { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'false' }], ['"TRUE"', { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'TRUE' }], ['"1"', { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: '1' }], ['empty', { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: '' }],
]) eq(fin(env).studioFinishV2On(), false, 'off: ' + label)
eq(fin(ON).studioFinishV2On(), true, 'on: exact "true" with the shell and the headings switch')
eq(fin({ ...ON, ...SV2_ALL }).studioFinishV2On(), true, 'the section switches do not turn it off')
eq(fin({ ...SHELL, ...SV2_ALL }).studioFinishV2On(), false, 'and do not turn it on')
const sectionsBase = baseSource('lib/studio-sections-v2.ts')
if (sectionsBase) eq(read('lib/studio-sections-v2.ts'), sectionsBase, 'lib/studio-sections-v2.ts (the section and headings switches) is the base file, byte for byte')

// ---------------------------------------------------------------- 2. switch off: byte for byte
const FRAME = 'components/studio-headings-v2/frame.tsx'
const TEMPLATES = ['app/(app)/studio/template.tsx', 'app/(app)/knowledge/template.tsx', 'app/(app)/dashboard/template.tsx']
const ROUTES = ['/dashboard', '/studio/templates', '/studio/themes', '/knowledge', '/studio/intelligence', '/studio/details', '/studio/companions', '/builder', '/settings']
const kid = React.createElement('main', { 'data-kid': 'page' }, React.createElement('h1', null, 'The page'), React.createElement('p', null, 'its own line'))
const renderTemplate = (rel, env, route, overrides) => {
  pathnameRef.value = route
  return renderToStaticMarkup(React.createElement(load(rel, env, overrides).default, null, kid))
}
const templateFor = route => route === '/knowledge' ? TEMPLATES[1] : route === '/dashboard' ? TEMPLATES[2] : TEMPLATES[0]
const frameBase = baseSource(FRAME)
if (frameBase) {
  const baseOverride = { [FRAME]: frameBase }
  // the base frame imports no finish file, so its own copy of the rest of the tree is the current one; only the frame itself is the base's
  for (const sv2 of [{}, SV2_ALL]) {
    for (const [label, env] of [['headings on, finish unset', { ...HEAD, ...sv2 }], ['headings on, finish "false"', { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'false', ...sv2 }],
      ['finish without headings', { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true', ...sv2 }], ['finish without the shell', { NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true', NEXT_PUBLIC_STUDIO_FINISH_V2: 'true', ...sv2 }],
      ['nothing set', { ...sv2 }]]) {
      for (const route of ROUTES) {
        const now = renderTemplate(templateFor(route), env, route)
        eq(now, renderTemplate(templateFor(route), env, route, baseOverride), `off (${label}, ${Object.keys(sv2).length ? 'section switches on' : 'section switches off'}) on ${route}: the base frame's markup exactly`)
        nomatch(now, /data-studio-finish-v2/, `off (${label}) on ${route}: no marker`)
      }
    }
  }
} else console.log('note: base commit ' + BASE_COMMIT + ' is not in this clone; the byte-for-byte base comparisons were skipped')
// the route templates, pages and layouts are the base's
const HELD = [...TEMPLATES, 'app/(app)/studio/themes/template.tsx', 'app/(app)/dashboard/page.tsx', 'app/(app)/dashboard/layout.tsx', 'app/(app)/studio/details/page.tsx', 'app/(app)/studio/intelligence/page.tsx',
  'app/(app)/studio/intelligence/layout.tsx', 'app/(app)/studio/templates/page.tsx', 'app/(app)/studio/templates/layout.tsx', 'app/(app)/studio/themes/page.tsx', 'app/(app)/studio/themes/layout.tsx', 'app/(app)/layout.tsx',
  'components/layout/app-header.tsx', 'components/layout/studio-rail.tsx', 'components/layout/studio-phone-tab-bar.tsx', 'components/studio-headings-v2/studio-headings-v2.css', 'lib/studio-headings-v2.ts',
  'components/studio-libraries/templates-workspace.tsx', 'components/studio-libraries/themes-workspace.tsx', 'components/studio-personal/details-workspace.tsx', 'components/studio-personal/intelligence-workspace.tsx',
  'components/studio-sections-v2/frame/sv2-frame.css', 'components/studio-sections-v2/templates/sv2-templates.css', 'components/studio-sections-v2/themes/themes-v2.css', 'components/studio-sections-v2/knowledge/knowledge.css',
  'components/studio-sections-v2/intelligence/intelligence-v2.css', 'components/studio-personal/studio-p2-details.css', 'components/builder/studio-decks.css', 'components/knowledge/studio-knowledge.css', 'components/studio-libraries/libraries.css']
if (sectionsBase) for (const rel of HELD) eq(read(rel), baseSource(rel), rel + ' is the base commit\'s, byte for byte (the finish is the new files, the frame marker and the nav-label function only)')
// PK-2012-E: the one line of a held page that differs from the base is the old Knowledge page's title ("Knowledge" with the finish switch on); with it undone the page is the base's, byte for byte.
const KN_PAGE = 'app/(app)/knowledge/page.tsx'
const KN_TITLE_NEW = '{STUDIO_SHELL && !(process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === "true" && process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === "true") ? "Second Brain" : "Knowledge"}{/* PK-2012-E: the title reads Knowledge with the finish switch on (it counts with the headings switch, as lib/studio-finish-v2.ts says) */}'
const KN_TITLE_OLD = '{STUDIO_SHELL ? "Second Brain" : "Knowledge"}'
if (sectionsBase) { ok(read(KN_PAGE).includes(KN_TITLE_NEW), 'the old Knowledge page\'s title line is the finish switch\'s'); eq(read(KN_PAGE).replace(KN_TITLE_NEW, KN_TITLE_OLD), baseSource(KN_PAGE), KN_PAGE + ' is the base commit\'s, byte for byte, but for that title line') }
// nav labels: off, the base's labels for both settings of the plain-label switch
const NAV = 'lib/studio-nav-labels.ts'
const labelsOf = (env, plain, overrides) => load(NAV, env, overrides).studioNavLabels(plain)
const navBase = baseSource(NAV)
if (navBase) {
  for (const env of [{}, SHELL, HEAD, { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, { NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'false' }])
    for (const plain of [true, false, undefined]) deepEq(labelsOf(env, plain), labelsOf(env, plain, { [NAV]: navBase }), `nav labels off (${JSON.stringify(env)}, plain ${plain}): the base's`)
  ok(read(NAV).startsWith(navBase.split('\nexport function studioNavLabels')[0].replace(/\n$/, '')) || read(NAV).includes("const PLAIN: StudioNavLabels = { decks: 'Your decks', knowledge: 'Second brain' }"), 'the label words are still in the file')
}

// ---------------------------------------------------------------- 3. switch on
const frameSource = read(FRAME)
match(frameSource, /import \{ studioFinishV2On \} from "@\/lib\/studio-finish-v2"/, 'the frame reads the finish switch from its own helper')
match(frameSource, /data-studio-finish-v2=\{finish \? "true" : undefined\}/, 'the marker is only there with the switch on')
const marked = (route, env) => renderTemplate(templateFor(route), env, route)
const SIX = [['/dashboard', 'decks'], ['/studio/templates', 'templates'], ['/studio/themes', 'themes'], ['/knowledge', 'knowledge'], ['/studio/intelligence', 'intelligence'], ['/studio/details', 'details']]
for (const sv2 of [{}, SV2_ALL]) {
  for (const [route, pg] of SIX) {
    const m = marked(route, { ...ON, ...sv2 })
    match(m, new RegExp(`<div data-studio-headings-v2="${pg}" data-studio-finish-v2="true" class="sh2-frame">`), `${route}: the frame carries the marker (${Object.keys(sv2).length ? 'revised' : 'old'} pages)`)
    ok(m.includes(renderToStaticMarkup(kid)), `${route}: the page is inside it, unchanged`)
    eq(m.replace(' data-studio-finish-v2="true"', ''), marked(route, { ...HEAD, ...sv2 }), `${route}: with the marker removed, the markup is the headings frame's`)
  }
}
for (const route of ['/studio/companions', '/studio/companions/create', '/builder', '/settings', '/studio']) eq(marked(route, ON), renderToStaticMarkup(kid), route + ': not one of the six: its children exactly')
// the headings switch off: nothing drawn, even with the finish switch on
for (const [route] of SIX) eq(marked(route, { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }), renderToStaticMarkup(kid), route + ': headings off: its children exactly')
// the left menu: Knowledge, in place of Second brain (only the plain-label word changes; the Decks label and every off value stay)
deepEq(labelsOf(ON, true), { decks: 'Your decks', knowledge: 'Knowledge' }, 'on, plain labels on: Your decks / Knowledge')
deepEq(labelsOf(ON, false), { decks: 'Decks', knowledge: 'Knowledge' }, 'on, plain labels off: Decks / Knowledge (as before)')
// PK-2012-E: Knowledge whatever the plain-label switch says (also when it is unset or not a boolean), and only with the finish switch on
deepEq(labelsOf(ON, undefined), { decks: 'Decks', knowledge: 'Knowledge' }, 'on, plain labels unset: Decks / Knowledge')
for (const plain of [true, false, undefined]) eq(labelsOf(ON, plain).knowledge, 'Knowledge', `on, plain ${plain}: the Knowledge word is Knowledge, never Second brain`)
for (const env of [SHELL, HEAD, { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, { NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }]) eq(labelsOf(env, true).knowledge, 'Second brain', `finish off (${Object.keys(env).join('+')}): the plain label word is still Second brain`)
deepEq(labelsOf({}, true), { decks: 'Your decks', knowledge: 'Second brain' }, 'off, plain labels on: Second brain (as before)')
// the rail, the top bar and the phone tab bar read their label from that one function
for (const rel of ['components/layout/studio-rail.tsx', 'components/layout/app-header.tsx', 'components/layout/studio-phone-tab-bar.tsx']) match(read(rel), /navLabels = studioNavLabels\(process\.env\.NEXT_PUBLIC_STUDIO_PLAIN_NAV_LABELS === (['"])true\1\)/, rel + ' takes its labels from studioNavLabels')

// ---------------------------------------------------------------- 4. the CSS
const CSS_FILE = 'components/studio-headings-v2/studio-finish-v2.css'
const css = read(CSS_FILE)
const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
// rules: [selector, body] (media blocks flattened, their query kept)
function rules(text) {
  const out = []
  let i = 0
  const walk = (src, media) => {
    let pos = 0
    while (pos < src.length) {
      const open = src.indexOf('{', pos); if (open < 0) break
      const head = src.slice(pos, open).trim()
      let depth = 1, j = open + 1
      while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++ }
      const body = src.slice(open + 1, j - 1)
      if (head.startsWith('@media')) walk(body, head); else out.push({ sel: head, body: body.trim(), media })
      pos = j
    }
  }
  walk(text, ''); return out
}
const all = rules(stripped)
const SCOPE = '.sh2-frame[data-studio-finish-v2]'
const selectors = r => { const out = []; let depth = 0, cur = ''; for (const ch of r.sel) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { out.push(cur.trim()); cur = '' } else cur += ch } out.push(cur.trim()); return out } // splits at top-level commas only (commas inside :is(...) and :not(...) stay)
for (const r of all) for (const s of selectors(r)) ok(s.startsWith(SCOPE) || s.startsWith('[data-studio-v4-shell="true"] ' + SCOPE), 'scoped to the marker: ' + s.slice(0, 90))
ok(all.length >= 25, 'the finish has its rules (' + all.length + ')')
const rule = (needle, media = '') => { const hit = all.filter(r => r.sel.includes(needle) && (media ? r.media.includes(media) : !r.media)); assert.ok(hit.length, 'a rule for ' + needle); return hit }
const decl = (r, prop) => (r.body.match(new RegExp('(?:^|;|\\s)' + prop.replace(/[-]/g, '\\-') + '\\s*:\\s*([^;]+)')) || [])[1]?.trim()
checks++

// one width, one gutter, one left edge: ONE rule gives all six pages (old and revised) the same box
const widthRule = all.find(r => r.sel.includes('main[data-studio-decks]') && decl(r, 'max-width') === 'var(--sf2-max)')
ok(widthRule, 'one rule sets the shared max-width token')
for (const target of ['main[data-studio-decks]', 'main.studio-library', 'main[data-studio-knowledge]', 'main.sp-workspace', '.sv2-templates', '.sv2-themes', '.sv2-knowledge', '.sv2-intelligence .iv2', '.sh2-title'])
  ok(widthRule.sel.includes(target), 'the width rule reaches ' + target)
eq(decl(widthRule, 'padding-left'), 'var(--sf2-gutter)', 'the left gutter is the token'); eq(decl(widthRule, 'padding-right'), 'var(--sf2-gutter)', 'the right gutter is the token')
eq(decl(widthRule, 'margin-left'), 'auto', 'centred'); eq(decl(widthRule, 'margin-right'), 'auto', 'centred (right)'); eq(decl(widthRule, 'width'), '100%', 'full width up to the max')
const tokens = all.find(r => r.sel === SCOPE && r.body.includes('--sf2-max'))
ok(tokens, 'the tokens are declared on the marker')
eq(decl(tokens, '--sf2-max'), '1320px', 'the width is Knowledge\'s box: 1320px'); eq(decl(tokens, '--sf2-gutter'), '28px', 'with its 28px gutters (1264px of content)')
const knowledgeCss = read('components/studio-sections-v2/frame/sv2-frame.css')
match(knowledgeCss, /max-width:1320px;margin:0 auto;padding:18px 28px 28px/, 'and that box is the revised sections\' own (.sv2: 1320px, 28px gutters), which Knowledge uses')
const narrow = all.find(r => r.media.includes('max-width: 760px') && r.sel === SCOPE)
ok(narrow && decl(narrow, '--sf2-gutter') === '14px', 'the same collapse on narrow screens: 14px gutters at 760px and narrower (the revised sections\' own breakpoint and value)')
// the revised sections' inner column that sat apart from the page's edge takes the edge
const tp = all.find(r => r.sel.includes('.sv2-templates .tp'))
ok(tp && decl(tp, 'max-width') === 'none' && decl(tp, 'margin-left') === '0', 'Templates (revised): its centred 1060px column takes the page edge')
// every page-container selector exists in the page's source
const SRC = {
  'main[data-studio-decks]': ['app/(app)/dashboard/page.tsx', 'data-studio-decks'], 'main.studio-library': ['components/studio-libraries/templates-workspace.tsx', 'studio-library'],
  'main[data-studio-knowledge]': ['app/(app)/knowledge/page.tsx', 'data-studio-knowledge="true"'], 'main.sp-workspace': ['components/studio-personal/details-workspace.tsx', 'sp-workspace'],
  // the revised sections are drawn by Sv2Page, which gives the root the class "sv2 sv2-<section>"
  '.sv2-templates': ['components/studio-sections-v2/templates/sv2-templates.tsx', 'section="templates"'], '.sv2-themes': ['components/studio-sections-v2/themes/app.tsx', 'section="themes"'],
  '.sv2-knowledge': ['components/studio-sections-v2/knowledge/screen.tsx', 'section="knowledge"'], '.sv2-intelligence': ['components/studio-sections-v2/intelligence/intelligence-v2.tsx', 'section="intelligence"'],
  '.iv2': ['components/studio-sections-v2/intelligence/intelligence-v2.tsx', 'iv2'],
}
match(read('components/studio-sections-v2/frame/primitives.tsx'), /sv2 sv2-\$\{section\}/, 'Sv2Page names its root "sv2 sv2-<section>"')
for (const [sel, [file, needle]] of Object.entries(SRC)) { ok(read(file).includes(needle), `${sel}: "${needle}" is in ${file}`); ok(css.includes(sel), `${sel} is used by the finish`) }

// one title, one subtitle: the shared tokens reach every page's own heading
const titleRule = all.find(r => r.sel.includes('.sh2-title h1') && decl(r, 'font-size') === 'var(--sf2-title-size)')
ok(titleRule, 'one rule sets the title size from the token')
for (const target of ['.studio-library[data-studio-library] .sl-heading h1', '.sp-workspace .sp-heading h1', 'h1[data-studio-knowledge-role="title"]', '.sv2-intelligence .iv2 .ih h2']) ok(titleRule.sel.includes(target), 'the title rule reaches ' + target)
for (const prop of ['line-height', 'font-weight', 'letter-spacing']) ok(decl(titleRule, prop)?.startsWith('var(--sf2-title-'), 'title ' + prop + ' is a token')
const subRule = all.find(r => r.sel.includes('.sh2-title p') && decl(r, 'font-size') === 'var(--sf2-sub-size)')
ok(subRule, 'one rule sets the subtitle size from the token')
for (const target of ['.sl-heading p:not(.sl-eyebrow)', '.sp-heading > div > p:not(.sp-eyebrow)', '.sk-page-subtitle', '.sv2-intelligence .iv2 .ih p.mu']) ok(subRule.sel.includes(target), 'the subtitle rule reaches ' + target)
eq(decl(subRule, 'color'), 'var(--sf2-sub-color)', 'the subtitle colour is the token')
// the tokens are the "Your decks" heading's values (components/builder/studio-decks.css via the headings css)
const headingsCss = read('components/studio-headings-v2/studio-headings-v2.css')
for (const [token, value] of [['--sf2-sub-size', '13px'], ['--sf2-sub-lh', '20px']]) {
  eq(decl(tokens, token), value, token + ' is ' + value)
  ok(headingsCss.includes(value), token + ' value ' + value + ' is the headings css\' own')
}
// PK-2012-F: the title is 28px/600 on all six pages (it was the headings css' 24px): UX-09's own heading style (components/studio-page-headings/studio-page-headings.css), which five pages already show on UAT
const ux09Css = read('components/studio-page-headings/studio-page-headings.css')
for (const [token, value, ux] of [['--sf2-title-size', '28px', 'font-size: 28px !important'], ['--sf2-title-lh', '1.25', 'line-height: 1.25 !important'], ['--sf2-title-weight', '600', 'font-weight: 600 !important'], ['--sf2-title-ls', '-.02em', 'letter-spacing: -0.02em !important']]) {
  eq(decl(tokens, token), value, token + ' is ' + value)
  ok(ux09Css.includes(ux), token + ' ' + value + ' is the UX-09 heading style (' + ux + ')')
}
eq(decl(tokens, '--sf2-sub-color'), 'var(--ss-muted)', 'the subtitle colour is the shell\'s muted colour (the headings css\' own)')
for (const target of ['.studio-library .sl-side-heading h2', '.studio-library .sl-preview-heading h2', '[data-studio-knowledge="true"] h2', '.sp-intelligence h2', '.sp-details-form h2', '.sv2-themes .sec h3']) {
  const r = all.find(x => x.sel.includes(target) && decl(x, 'font-size') === 'var(--sf2-section-size)')
  ok(r, 'section title token on ' + target)
}
for (const [sel, file, needle] of [['.sl-side-heading', 'components/studio-libraries/templates-workspace.tsx', 'sl-side-heading'], ['.sl-preview-heading', 'components/studio-libraries/templates-workspace.tsx', 'sl-preview-heading'],
  ['.sp-intelligence', 'components/studio-personal/intelligence-workspace.tsx', 'sp-intelligence'], ['.sp-details-form', 'components/studio-personal/details-workspace.tsx', 'sp-details-form'], ['.sec', 'components/studio-sections-v2/themes/views.tsx', 'sec']]) ok(read(file).includes(needle), `${sel} exists in ${file}`)
// narrow title size
const titleNarrow = all.find(r => r.media.includes('max-width: 640px') && r.sel === SCOPE)
ok(titleNarrow && decl(titleNarrow, '--sf2-title-size') === '24px' && !/--sf2-title-lh/.test(titleNarrow.body), 'the title is 24px at 640px and narrower (UX-09\'s own narrow size), the line height staying 1.25 times it')
match(ux09Css, /max-width: 640px[^]*font-size: 24px !important/, 'which is UX-09\'s narrow size')

// one tab style: the revised sections' tabs, Your details' tabs and Your decks' tabs share the rules
const tabRow = all.find(r => r.sel.includes('.sv2 .tabs') && r.sel.includes('.sp-p2-tabs') && r.sel.includes('[data-studio-decks] [role="tablist"]') && decl(r, 'border-bottom') === '1px solid var(--ss-line)')
ok(tabRow, 'one rule for the tab row of all three tab styles')
const tabBtn = all.find(r => r.sel.includes('.sv2 .tabs button') && r.sel.includes('.sp-p2-tabs button') && r.sel.includes('[data-studio-decks] [role="tab"]') && decl(r, 'padding') === 'var(--sf2-tab-pad)')
ok(tabBtn, 'one rule for the tabs themselves'); eq(decl(tabBtn, 'background'), 'none', 'no box'); eq(decl(tabBtn, 'border-radius'), '0', 'no rounding'); eq(decl(tabBtn, 'font-size'), 'var(--sf2-tab-size)', 'one tab size')
const tabOn = all.find(r => r.sel.includes('.sp-p2-tabs [aria-selected="true"]') && r.sel.includes('[role="tab"][data-state="active"]') && r.sel.includes('.sv2 .tabs [aria-current]') && !r.sel.includes('::after'))
ok(tabOn, 'one rule for the selected tab'); ok(all.find(r => r.sel.includes('::after') && r.sel.includes('[aria-selected="true"]') && decl(r, 'height') === '3px'), 'and one underline for it')
ok(all.find(r => r.sel.includes('.sp-p2-tabs button svg') && decl(r, 'display') === 'none'), 'Your details\' tab icons go')
for (const [needle, file, what] of [['sp-p2-tabs', 'components/studio-personal/studio-p2-details.css', 'Your details\' tab row'], ['role="tablist"', 'components/ui/tabs.tsx', 'the Radix tab list'], ['className="tabs"', 'components/studio-sections-v2/frame/primitives.tsx', 'the revised sections\' tabs']]) {
  let found = false
  try { found = read(file).includes(needle) || read(file).includes(needle.replace(/"/g, "'")) || /TabsList/.test(read(file)) } catch {}
  ok(found, what + ' exists in ' + file)
}

// one primary button: the "Your decks" one (the shell's ink on its panel colour), on the revised sections' .b.pr, the old pages' .sl-primary and .sp-button-primary
const prim = all.find(r => r.sel.includes('.sv2 .b.pr') && r.sel.includes('.studio-library .sl-primary') && decl(r, 'background') === 'var(--sf2-primary-bg)' && !r.sel.includes(':hover'))
ok(prim, 'one rule for the primary buttons'); eq(decl(tokens, '--sf2-primary-bg'), 'var(--ss-text)', 'ink'); eq(decl(tokens, '--sf2-primary-ink'), 'var(--ss-panel)', 'on the panel colour')
const decksCss = read('components/builder/studio-decks.css')
match(decksCss, /\[data-studio-deck-primary\] \{\s*background: var\(--ss-text\);\s*color: var\(--ss-panel\);/, 'which is Your decks\' own primary button')
// the place: Templates' button at the right end of the heading row
const place = all.find(r => r.sel.includes('.sv2-templates .tl > button.b.pr'))
ok(place && decl(place, 'position') === 'absolute' && decl(place, 'top') === 'calc(var(--sf2-top) + 10px)' && /right:\s*max\(var\(--sf2-gutter\)/.test(place.body), 'Templates (revised): the primary button sits at the right end of the heading row, on the page\'s right edge')
ok(all.find(r => r.sel.includes(':has(> .sv2-templates)') && decl(r, 'position') === 'relative'), 'and its frame is the anchor')
ok(/<button type="button" className="b pr onlyw" onClick=\{\(\) => go\('upload'\)\}>Upload a deck<\/button>/.test(read('components/studio-sections-v2/templates/sv2-templates.tsx')), 'the revised Templates button has the classes the rule targets')

// the duplicates
const dupBack = all.find(r => r.sel.includes('.sv2-knowledge .kn-top') && decl(r, 'display') === 'none')
ok(dupBack, 'Knowledge (revised): the second "Back to Studio" row is hidden'); ok(read('components/studio-sections-v2/knowledge/screen.tsx').includes('className="kn-back" href="/builder"'), 'and it is the row that holds that link')
ok(/className="kn-top"/.test(read('components/studio-sections-v2/knowledge/screen.tsx')), 'in the revised Knowledge screen')
const dupLine = all.find(r => r.sel.includes('.sp-details .sp-context-bar > span:first-child') && decl(r, 'display') === 'none')
ok(dupLine, 'Your details: the "Account name & photo" line is hidden'); ok(/sp-context-bar[^]*?<span[^>]*>[^]*?Account name &amp; photo|Account name & photo/.test(read('components/studio-personal/details-workspace.tsx')), 'and it is the first span of the context bar in the page')
const detailsSrc = read('components/studio-personal/details-workspace.tsx')
ok(/<div className="sp-context-bar"><span>/.test(detailsSrc) || /sp-context-bar[^>]*>\s*<span/.test(detailsSrc), 'the line is the bar\'s first span')
ok(/Account settings/.test(detailsSrc), 'while the "Account settings" link stays')


// ---------------------------------------------------------------- 4b. PK-2012-E: the five open items
// (1) one size for card titles, body and captions on the old pages and the revised ones; the section designs' freeze is lifted for type size only
for (const [token, value] of [['--sf2-card-size', '15px'], ['--sf2-card-lh', '22px'], ['--sf2-card-weight', '700'], ['--sf2-body-size', '15px'], ['--sf2-body-lh', '22px'], ['--sf2-caption-size', '13.5px'], ['--sf2-caption-lh', '20px']]) eq(decl(tokens, token), value, token + ' is ' + value)
// ...which are the revised pages' own values (sv2-frame.css: body 15px, .sm captions 13.5px; the row names are <b> at 15px/700 in the sources)
match(knowledgeCss, /font-size:15px;line-height:1\.45/, 'the revised pages\' body is 15px'); match(knowledgeCss, /\.sv2 \.sm\{font-size:13\.5px\}/, 'their captions are 13.5px')
const OLD_ROOTS = ['main[data-studio-decks]', 'main.studio-library', 'main[data-studio-knowledge]', 'main.sp-workspace']
const SPECIMENS = ['.sl-stage-space', '.sl-slide-strip', '.sl-mini-blueprint', '.sl-theme-slide', '.sl-blueprint-slide', '.sl-chart', '.sl-theme-art', 'svg']
const cardRule = all.find(r => decl(r, 'font-size') === 'var(--sf2-card-size)' && r.sel.includes('strong, h3, h4'))
const bodyRule = all.find(r => decl(r, 'font-size') === 'var(--sf2-body-size)' && r.sel.includes(':is(p, li)'))
const capRule = all.find(r => decl(r, 'font-size') === 'var(--sf2-caption-size)' && r.sel.includes('small, label'))
ok(cardRule && bodyRule && capRule, 'one rule each for card titles, body and captions')
for (const r of [cardRule, bodyRule, capRule]) { for (const root of OLD_ROOTS) ok(r.sel.includes(root), 'the type rule reaches ' + root); for (const sp of SPECIMENS) ok(r.sel.includes(sp), 'the type rule leaves the specimen ' + sp + ' as it is') }
eq(decl(cardRule, 'line-height'), 'var(--sf2-card-lh)', 'card line height is the token'); eq(decl(cardRule, 'font-weight'), 'var(--sf2-card-weight)', 'card weight is the token')
eq(decl(bodyRule, 'line-height'), 'var(--sf2-body-lh)', 'body line height is the token'); ok(!/font-weight/.test(bodyRule.body), 'body keeps each element\'s own weight')
eq(decl(capRule, 'line-height'), 'var(--sf2-caption-lh)', 'caption line height is the token'); ok(!/font-weight/.test(capRule.body), 'captions keep each element\'s own weight')
ok(bodyRule.sel.includes('[class*="uppercase"]') && bodyRule.sel.includes('[class*="text-2xl"]') && bodyRule.sel.includes('.sk-page-subtitle') && bodyRule.sel.includes('[data-studio-deck-welcome] p'), 'capital-letter labels, big figures and the subtitles are not body text')
ok(all.find(r => r.sel.includes('.sv2 b:not(.p-cover *)') && decl(r, 'font-size') === 'var(--sf2-card-size)'), 'revised pages: the card titles take the same token')
// the specimens and the classes the rules name exist in the sources
for (const [cls, file] of [['sl-stage-space', 'components/studio-libraries/library-controls.tsx'], ['sl-slide-strip', 'components/studio-libraries/templates-workspace.tsx'], ['sl-blueprint-slide', 'components/studio-libraries/templates-workspace.tsx'], ['sl-theme-slide', 'components/studio-libraries/theme-preview.tsx'], ['sk-page-subtitle', 'app/(app)/knowledge/page.tsx'], ['sp-later-note', 'components/studio-personal/details-workspace.tsx']]) ok(read(file).includes(cls), `${cls} exists in ${file}`)
// (2) Knowledge everywhere without the plain-label switch: the old Knowledge page's own title (the rail, top bar and phone bar read studioNavLabels, tested above)
ok(/process\.env\.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === "true" && process\.env\.NEXT_PUBLIC_STUDIO_FINISH_V2 === "true"\) \? "Second Brain" : "Knowledge"/.test(read(KN_PAGE)), 'the old Knowledge page: "Second Brain" only without the finish switch (and the headings switch it counts with)')
// ...and the old word is gone from the places the finish switch reaches: the rail's and top bar's labels
eq(labelsOf(ON, true).knowledge.toLowerCase().includes('second'), false, 'no "second" in the Knowledge label with the finish switch on')
// (3) old Intelligence: its own Back to Studio goes; the top bar keeps its one
const backRule = all.find(r => r.sel.includes('.sp-intelligence .sp-workflow-actions > button:not(.sp-button)') && decl(r, 'display') === 'none')
ok(backRule, 'old Intelligence: the in-page Back to Studio is hidden')
const intelSrc = read('components/studio-personal/intelligence-workspace.tsx')
ok(/<div className="sp-actions-row sp-workflow-actions"><StudioWorkflowAction[^]*?className="sp-button sp-button-save"[^]*?<\/StudioWorkflowAction><BackToBuilderButton \/><\/div>/.test(intelSrc), 'and it is the BackToBuilderButton beside the sp-button "Review brief in Studio"')
match(read('components/layout/app-header.tsx'), /data-studio-library-back="true"><BackToBuilderButton label="Back to Studio" \/>/, 'the top bar keeps its own Back to Studio')
// (4) the old switchers are the same underline tabs (markup, aria-pressed, keyboard and handlers are the pages' own: the pages are held at the base, below)
const SW = ['.studio-library[data-studio-library] .sl-mode', '.sp-intelligence .sp-preview-switcher']
const swRow = all.find(r => SW.every(x => r.sel.includes(x)) && decl(r, 'border-bottom') === '1px solid var(--ss-line)')
ok(swRow, 'one rule for the switcher row: the tab row\'s own underline line'); eq(decl(swRow, 'background'), 'none', 'no box'); eq(decl(swRow, 'border-radius'), '0', 'no rounding')
const swBtn = all.find(r => SW.every(x => r.sel.includes(x)) && decl(r, 'padding') === 'var(--sf2-tab-pad)' && !r.sel.includes('[aria-pressed'))
ok(swBtn, 'one rule for the switcher buttons: the tab padding token'); eq(decl(swBtn, 'font-size'), 'var(--sf2-tab-size)', 'the tab size token'); eq(decl(swBtn, 'font-weight'), '600', 'the tab weight'); eq(decl(swBtn, 'background'), 'none', 'no box on a button'); eq(decl(swBtn, 'border-radius'), '0', 'no rounding on a button')
ok(all.find(r => SW.every(x => r.sel.includes(x)) && r.sel.includes('[aria-pressed="true"]::after') && decl(r, 'height') === '3px' && decl(r, 'background') === 'var(--ss-teal)'), 'the pressed one has the tabs\' 3px teal underline')
ok(all.find(r => SW.every(x => r.sel.includes(x)) && r.sel.includes('[aria-pressed="true"]') && !r.sel.includes('::after') && decl(r, 'color') === 'var(--ss-text)'), 'and the ink colour')
ok(all.find(r => SW.every(x => r.sel.includes(x)) && r.sel.includes('button > svg') && decl(r, 'display') === 'none'), 'their icons go, as on the other tabs'); ok(all.find(r => r.sel.includes('.sl-mode button::before') && decl(r, 'display') === 'none'), 'and the Templates fidelity icon drawn on the second button')
const ctl = read('components/studio-libraries/library-controls.tsx')
ok(/className="sl-mode"[^]*?aria-pressed=\{mode === 'create'\}[^]*?aria-pressed=\{mode === 'library'\}/.test(ctl), 'Create | Library: buttons with aria-pressed in a .sl-mode group (Templates and Themes share it)')
ok(/className="sp-preview-switcher" role="group" aria-label="Intelligence view"><button type="button" aria-pressed=\{view === "current"\}[^]*?aria-pressed=\{view === "design"\}/.test(intelSrc), 'Current workflows | Design preview: buttons with aria-pressed in a .sp-preview-switcher group')
// the switcher markup is the base's: only the CSS changes (the two pages and the controls are held; see HELD above)
if (sectionsBase) for (const rel of ['components/studio-libraries/library-controls.tsx', 'components/studio-personal/intelligence-workspace.tsx']) eq(read(rel), baseSource(rel), rel + ' is the base commit\'s, byte for byte')
// (5) page backgrounds: the see-through wrappers show the Studio workspace's own background, the same as Your decks and Your details (measured in the browser: scripts/studio-finish-measure.py; the CSS keeps them transparent)
for (const sel of ['.sv2-templates, .sv2-themes, .sv2-knowledge) { padding-top: 14px; background: transparent', '.sv2-intelligence .iv2 { padding-top: var(--sf2-top); background: transparent', 'main.studio-library { background: transparent']) ok(css.includes(sel), 'the wrapper stays see-through: ' + sel.slice(0, 50))
for (const r of all) { const bg = decl(r, 'background'); if (bg && /(main\.studio-library|:is\(\.sv2-templates, \.sv2-themes, \.sv2-knowledge\)|\.sv2-intelligence \.iv2)$/.test(r.sel)) ok(bg === 'transparent', 'no page wrapper gets a colour of its own: ' + r.sel.slice(-40)) }


// ---------------------------------------------------------------- 4c. PK-2012-F: the UX-09 switch (NEXT_PUBLIC_STUDIO_PAGE_HEADINGS) is on in UAT and its !important rules must not beat the finish's box and heading
// (UAT measured: the heading block 88px inside the tabs, Your decks and Your details at the 1152px box). The cascade is checked with a small specificity calculator on the real rules of both files.
const specOf = sel => {
  // :is(a, b) and :not(a, b) count as their most specific argument; the rest is counted as ids, classes/attributes/pseudo-classes, elements
  let ids = 0, cls = 0, el = 0
  const body = sel.replace(/:(is|not|where)\(((?:[^()]|\([^()]*\))*)\)/g, (m, kind, args) => {
    if (kind === 'where') return ''
    let best = [0, 0, 0]
    for (const a of args.split(/,(?![^()]*\))/)) { const v = specOf(a.trim()); if (v[0] > best[0] || (v[0] === best[0] && (v[1] > best[1] || (v[1] === best[1] && v[2] > best[2])))) best = v }
    ids += best[0]; cls += best[1]; el += best[2]; return ''
  })
  ids += (body.match(/#[\w-]+/g) || []).length
  cls += (body.match(/\.[\w-]+|\[[^\]]*\]|:(?!:)[\w-]+/g) || []).length
  el += (body.replace(/\[[^\]]*\]/g, '').match(/(^|[\s>+~])[a-z][\w-]*/gi) || []).length
  return [ids, cls, el]
}
const higher = (a, b) => a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2]
const ux09 = rules(ux09Css.replace(/\/\*[\s\S]*?\*\//g, ''))
const ux09Box = ux09.find(r => r.sel.includes('[data-studio-page-container="outer"]') && !r.media), ux09Flat = ux09.find(r => r.sel.includes('[data-studio-page-container="inner"]') && !r.media), ux09Head = ux09.find(r => r.sel.includes('h1[data-studio-page-heading="true"]') && !r.media)
ok(ux09Box && ux09Flat && ux09Head, 'UX-09 still marks its boxes and heading with these attributes (the rules the finish answers exist)')
ok(/max-width: 1152px !important/.test(ux09Box.body) && /padding-left: 32px !important/.test(ux09Box.body), 'and the outer box is its 1152px with 32px gutters, !important')
const BOX_TARGETS = ['main[data-studio-decks]', 'main.studio-library', 'main[data-studio-knowledge]', 'main.sp-workspace', '.sv2-templates', '.sv2-themes', '.sv2-knowledge', '.sv2-intelligence .iv2', '.sh2-title', '.sh2-loading']
const fixBox = all.find(r => r.sel.includes('[data-studio-page-container]') && decl(r, 'max-width') === 'var(--sf2-max) !important')
const fixHead = all.find(r => r.sel.includes('h1[data-studio-page-heading="true"]') && decl(r, 'font-size') === 'var(--sf2-title-size) !important')
ok(fixBox && fixHead, 'the finish answers UX-09: one rule for the marked boxes, one for the marked heading')
for (const t of BOX_TARGETS) ok(fixBox.sel.includes(t), 'the box rule reaches ' + t + ' (the same boxes as the width rule)')
for (const [prop, val] of [['margin-left', 'auto'], ['margin-right', 'auto'], ['padding-left', 'var(--sf2-gutter)'], ['padding-right', 'var(--sf2-gutter)']]) eq(decl(fixBox, prop), val + ' !important', 'marked box: ' + prop + ' is the token, !important')
for (const [prop, val] of [['line-height', 'var(--sf2-title-lh)'], ['font-weight', 'var(--sf2-title-weight)'], ['letter-spacing', 'var(--sf2-title-ls)']]) eq(decl(fixHead, prop), val + ' !important', 'marked heading: ' + prop + ' is the token, !important')
const boxSpec = specOf(selectors(fixBox)[0].replace(/:is\(([^()]|\([^()]*\))*\)\[data-studio-page-container\]/, ':is(.sv2-intelligence .iv2)[data-studio-page-container]'))
ok(higher(boxSpec, specOf(selectors(ux09Box)[0])), 'the box rule is more specific than UX-09\'s outer rule (' + boxSpec + ' > ' + specOf(selectors(ux09Box)[0]) + ')')
ok(higher(boxSpec, specOf(selectors(ux09Flat)[0])), 'and than its flattening rule, which would remove a box\'s gutter')
ok(higher(specOf(selectors(fixHead)[0]), specOf(selectors(ux09Head)[0])), 'the heading rule is more specific than UX-09\'s heading rule (' + specOf(selectors(fixHead)[0]) + ' > ' + specOf(selectors(ux09Head)[0]) + ')')

// the title rule beats the headings css' own 24px / 21px title rules and the old Templates page's 24px rule (UAT showed that a rule of lower specificity only "worked" while the sizes were equal)
{
  const hRules = rules(headingsCss.replace(/\/\*[\s\S]*?\*\//g, ''))
  const titleFix = all.find(r => decl(r, 'font-size') === 'var(--sf2-title-size)' && r.sel.includes('.sh2-title h1'))
  const worst = (r, pred) => r.flatMap(x => selectors(x).filter(pred).map(specOf)).reduce((a, b) => higher(a, b) ? a : b, [0, 0, 0])
  const fixSpec = selectors(titleFix).map(sl => specOf(sl.replace(/:is\(([^()]|\([^()]*\))*\)/, ':is(.studio-library[data-studio-library] .sl-heading h1)')))[0]
  const headTitleRules = hRules.filter(r => /font-size: (24px|21px)/.test(r.body) && /h1|h2/.test(r.sel))
  ok(headTitleRules.length >= 2, 'the headings css has its 24px and 21px title rules (' + headTitleRules.length + ')')
  for (const r of headTitleRules) for (const sl of selectors(r)) ok(higher(fixSpec, specOf(sl)), 'the finish title rule is more specific than the headings css\' ' + sl.slice(0, 80))
  ok(higher(fixSpec, specOf('.studio-library[data-studio-library="templates"]:has(> [data-studio-templates-fidelity="true"]) .sl-heading h1')), 'and than the old Templates page\'s own 24px title rule')
  ok(titleFix.sel.includes('[data-studio-v4-shell="true"]') && titleFix.sel.includes('[data-studio-headings-v2]'), 'by the shell attribute and the headings attribute in front')
}
// Your decks' own title: the same tokens, no margin, more specific than studio-decks.css' own 24px rules
{
  const decksCss = read('components/builder/studio-decks.css')
  const dr = all.find(r => r.sel.includes('[data-studio-deck-heading] h1') && decl(r, 'font-size') === 'var(--sf2-title-size)')
  ok(dr, 'Your decks\' title has a rule on the tokens')
  for (const [prop, val] of [['line-height', 'var(--sf2-title-lh)'], ['font-weight', 'var(--sf2-title-weight)'], ['letter-spacing', 'var(--sf2-title-ls)']]) eq(decl(dr, prop), val, 'decks title ' + prop + ' is the token')
  ok(!/margin/.test(dr.body), 'and it changes no margin (the title stays where it was)')
  const own = rules(decksCss.replace(/\/\*[\s\S]*?\*\//g, '')).filter(r => r.sel.includes('[data-studio-deck-heading] h1') && /font-size/.test(r.body))
  ok(own.length >= 2, 'studio-decks.css has its 24px and 21px title rules (' + own.length + ')')
  for (const r of own) ok(higher(specOf(selectors(dr)[0]), specOf(selectors(r)[0])), 'the decks title rule is more specific than studio-decks.css\' ' + r.sel.slice(0, 70))
}
// ...and UX-09's narrow heading rule (24px !important at 640px and narrower) is the finish's own narrow size, so the two agree there
ok(ux09.some(r => r.media.includes('max-width: 640px') && /h1\[data-studio-page-heading="true"\][^]*font-size: 24px !important/.test(r.sel + '{' + r.body + '}')) && decl(narrow, '--sf2-gutter') === '14px', 'UX-09\'s narrow heading size is the finish\'s narrow size')
// the markers the rules need: the frame carries both attributes (drawn on the six pages with the finish switch on, tested above)
match(frameSource, /data-studio-headings-v2=\{page\} data-studio-finish-v2=\{finish \? "true" : undefined\}/, 'the frame carries data-studio-headings-v2 and data-studio-finish-v2')
match(read('lib/studio-page-headings.ts'), /export const STUDIO_PAGE_CONTAINER_ATTR = 'data-studio-page-container'/, 'the container attribute is the one UX-09 sets')
match(read('lib/studio-page-headings.ts'), /export const STUDIO_PAGE_HEADING_ATTR = 'data-studio-page-heading'/, 'the heading attribute is the one UX-09 sets')
// UX-09 itself is untouched by this change (its files are the base commit's)
if (sectionsBase) for (const rel of ['components/studio-page-headings/studio-page-headings.css', 'components/studio-page-headings/studio-page-headings-mount.tsx', 'lib/studio-page-headings.ts']) eq(read(rel), execFileSync('git', ['show', 'HEAD:' + rel], { cwd: repoRoot, encoding: 'utf8' }), rel + ' is unchanged')

// ---------------------------------------------------------------- 5. mutants
const mutants = [
  [SWITCH_FILE, "=== 'true' && STUDIO_FINISH_V2", "=== 'true' && true", 'the finish counts without its own switch'],
  [SWITCH_FILE, "process.env.NEXT_PUBLIC_STUDIO_HEADINGS_V2 === 'true' && STUDIO_FINISH_V2", 'STUDIO_FINISH_V2', 'the finish counts without the shell and the headings switch'],
  [SWITCH_FILE, "process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 === 'true'", "process.env.NEXT_PUBLIC_STUDIO_FINISH_V2 !== 'false'", 'the finish switch read loosely'],
  [FRAME, 'data-studio-finish-v2={finish ? "true" : undefined}', 'data-studio-finish-v2="true"', 'the marker always there'],
  [FRAME, 'const finish = studioFinishV2On()', 'const finish = false', 'the marker never there'],
  [NAV, "return finish ? { ...labels, knowledge: 'Knowledge' } : labels", "return finish ? labels : labels", 'the label not renamed'],
  [NAV, "return finish ? { ...labels, knowledge: 'Knowledge' } : labels", "return labels === PLAIN ? { ...labels, knowledge: 'Knowledge' } : labels", 'the label renamed with the switch off (or only under the plain-label switch)'],
]
let killed = 0
const frameMutantRun = (file, mutated) => {
  try {
    if (file === SWITCH_FILE) {
      const f = env => load(SWITCH_FILE, env, { [SWITCH_FILE]: mutated }).studioFinishV2On()
      const good = f(ON) === true && [{}, { NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, HEAD, { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'false' }, { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'TRUE' }, { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: '1' }, { NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true', NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }].every(e => f(e) === false)
      return good ? 'survived' : 'killed'
    }
    if (file === FRAME) {
      const overrides = { [file]: mutated }
      const env = ON
      const on = renderTemplate(TEMPLATES[2], env, '/dashboard', overrides), off = renderTemplate(TEMPLATES[2], { ...HEAD }, '/dashboard', overrides), headOff = renderTemplate(TEMPLATES[2], { ...SHELL, NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, '/dashboard', overrides), loose = renderTemplate(TEMPLATES[2], { ...HEAD, NEXT_PUBLIC_STUDIO_FINISH_V2: 'false' }, '/dashboard', overrides), noShell = renderTemplate(TEMPLATES[2], { NEXT_PUBLIC_STUDIO_HEADINGS_V2: 'true', NEXT_PUBLIC_STUDIO_FINISH_V2: 'true' }, '/dashboard', overrides)
      const good = /data-studio-finish-v2="true"/.test(on) && !/finish/.test(off) && !/finish/.test(headOff) && !/finish/.test(loose) && !/finish/.test(noShell)
      return good ? 'survived' : 'killed'
    }
    const o = { [file]: mutated }
    const a = labelsOf(ON, true, o), b = labelsOf({}, true, o)
    const c = labelsOf(HEAD, true, o)
    return a.knowledge === 'Knowledge' && b.knowledge === 'Second brain' && c.knowledge === 'Second brain' && labelsOf(ON, false, o).knowledge === 'Knowledge' ? 'survived' : 'killed'
  } catch { return 'killed' }
}
for (const [file, from, to, name] of mutants) {
  const source = read(file); ok(source.includes(from), `mutant "${name}": the text it replaces exists in ${file}`)
  const verdict = frameMutantRun(file, source.replace(from, () => to))
  eq(verdict, 'killed', `mutant "${name}" is caught`); killed++
}
// CSS mutants: each token or selector changed must break a check above (re-run the CSS asserts on the mutated text)
const cssChecks = text => {
  const rs = rules(text.replace(/\/\*[\s\S]*?\*\//g, ''))
  const d = (r, p) => (r.body.match(new RegExp('(?:^|;|\\s)' + p.replace(/-/g, '\\-') + '\\s*:\\s*([^;]+)')) || [])[1]?.trim()
  const t = rs.find(r => r.sel === SCOPE && r.body.includes('--sf2-max'))
  const w = rs.find(r => r.sel.includes('main[data-studio-decks]') && d(r, 'max-width') === 'var(--sf2-max)')
  return Boolean(t && w && d(t, '--sf2-max') === '1320px' && d(t, '--sf2-gutter') === '28px' && ['main.studio-library', 'main[data-studio-knowledge]', 'main.sp-workspace', '.sv2-templates', '.sv2-themes', '.sv2-knowledge', '.sv2-intelligence .iv2'].every(s => w.sel.includes(s)) &&
    rs.every(r => selectors(r).every(s => s.startsWith(SCOPE) || s.startsWith('[data-studio-v4-shell="true"] ' + SCOPE))) && rs.find(r => r.sel.includes('.sv2 .b.pr') && d(r, 'background') === 'var(--sf2-primary-bg)') && rs.find(r => r.sel.includes('.sv2-knowledge .kn-top') && d(r, 'display') === 'none') &&
    rs.find(r => r.sel.includes('.sp-details .sp-context-bar > span:first-child') && d(r, 'display') === 'none') && rs.find(r => r.sel.includes('.sv2 .tabs button') && r.sel.includes('.sp-p2-tabs button') && r.sel.includes('[data-studio-decks] [role="tab"]') && d(r, 'padding') === 'var(--sf2-tab-pad)'))
}
ok(cssChecks(css), 'the CSS mutant check passes on the real file')
for (const [from, to, name] of [
  ['--sf2-max: 1320px;', '--sf2-max: 1184px;', 'width token changed'], ['--sf2-gutter: 28px;', '--sf2-gutter: 32px;', 'gutter changed'], ['main.studio-library, main[data-studio-knowledge]', 'main[data-studio-knowledge]', 'old Templates/Themes dropped from the width'],
  ['.sv2-templates, .sv2-themes, .sv2-knowledge, .sv2-intelligence .iv2', '.sv2-templates, .sv2-themes, .sv2-knowledge', 'revised Intelligence dropped from the width'], ['.sh2-frame[data-studio-finish-v2] .sv2-knowledge .kn-top { display: none; }', '', 'second Back to Studio kept'],
  ['.sh2-frame[data-studio-finish-v2] .sp-details .sp-context-bar > span:first-child { display: none; }', '', 'extra line kept'], ['.sh2-frame[data-studio-finish-v2] :is(.sv2 .b.pr,', '.sv2 :is(.sv2 .b.pr,', 'a rule escaping the marker'],
  ['.sp-p2-tabs button, [data-studio-decks] [role="tab"]) {\n  position: relative', '.sp-p2-tabs button) {\n  position: relative', 'Your decks\' tabs dropped from the tab style'],
]) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(!cssChecks(css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

// PK-2012-E CSS mutants: each of the new rules, changed, must break a check
const cssChecksE = text => {
  const rs = rules(text.replace(/\/\*[\s\S]*?\*\//g, ''))
  const d = (r, p) => (r.body.match(new RegExp('(?:^|;|\\s)' + p.replace(/-/g, '\\-') + '\\s*:\\s*([^;]+)')) || [])[1]?.trim()
  const t = rs.find(r => r.sel === SCOPE && r.body.includes('--sf2-max'))
  const card = rs.find(r => d(r, 'font-size') === 'var(--sf2-card-size)' && r.sel.includes('strong, h3, h4')), body = rs.find(r => d(r, 'font-size') === 'var(--sf2-body-size)' && r.sel.includes(':is(p, li)')), cap = rs.find(r => d(r, 'font-size') === 'var(--sf2-caption-size)' && r.sel.includes('small, label'))
  const sw = rs.find(r => SW.every(x => r.sel.includes(x)) && d(r, 'border-bottom') === '1px solid var(--ss-line)')
  return Boolean(t && d(t, '--sf2-card-size') === '15px' && d(t, '--sf2-card-weight') === '700' && d(t, '--sf2-body-size') === '15px' && d(t, '--sf2-caption-size') === '13.5px' && card && body && cap &&
    [card, body, cap].every(r => OLD_ROOTS.every(x => r.sel.includes(x)) && SPECIMENS.every(x => r.sel.includes(x))) && d(card, 'font-weight') === 'var(--sf2-card-weight)' && body.sel.includes('[class*="uppercase"]') && body.sel.includes('[data-studio-deck-welcome] p') &&
    rs.find(r => r.sel.includes('.sp-intelligence .sp-workflow-actions > button:not(.sp-button)') && d(r, 'display') === 'none') && sw && d(sw, 'border-radius') === '0' &&
    rs.find(r => SW.every(x => r.sel.includes(x)) && r.sel.includes('[aria-pressed="true"]::after') && d(r, 'height') === '3px') && rs.find(r => r.sel.includes('.sl-mode button::before') && d(r, 'display') === 'none') &&
    rs.every(r => selectors(r).every(s => s.startsWith(SCOPE) || s.startsWith('[data-studio-v4-shell="true"] ' + SCOPE))))
}
ok(cssChecksE(css), 'the PK-2012-E CSS mutant check passes on the real file')
for (const [from, to, name] of [
  ['--sf2-card-size: 15px;', '--sf2-card-size: 14px;', 'card size token changed'], ['--sf2-card-weight: 700;', '--sf2-card-weight: 600;', 'card weight token changed'], ['--sf2-body-size: 15px;', '--sf2-body-size: 13px;', 'body size token changed'],
  ['--sf2-caption-size: 13.5px;', '--sf2-caption-size: 12px;', 'caption size token changed'], [':is(strong, h3, h4):not(', ':is(strong, h3):not(', 'h4 dropped from the card rule'],
  ['main.sp-workspace) :is(small, label', ') :is(small, label', 'old Intelligence and Your details dropped from the caption rule'], ['.sl-stage-space, .sl-slide-strip, .sl-mini-blueprint, .sl-theme-slide, .sl-blueprint-slide, .sl-chart, .sl-theme-art, svg) *) {\n  font-size: var(--sf2-card-size)', '.sl-chart, .sl-theme-art, svg) *) {\n  font-size: var(--sf2-card-size)', 'the specimens drawn in a preview are resized'],
  ['[class*="uppercase"], .sl-eyebrow', '.sl-eyebrow', 'capital-letter labels are resized as body text'], ['.sp-heading p, [data-studio-deck-welcome] p,', '.sp-heading p,', 'the Your decks subtitle is resized as body text'], ['.sp-intelligence .sp-workflow-actions > button:not(.sp-button) { display: none; }', '', 'old Intelligence keeps its own Back to Studio'],
  [':is(.studio-library[data-studio-library] .sl-mode, .sp-intelligence .sp-preview-switcher) {\n  display: flex', ':is(.sp-intelligence .sp-preview-switcher) {\n  display: flex', 'Create | Library not turned into tabs'],
  ['button[aria-pressed="true"]::after {\n  content: ""; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 3px', 'button[aria-pressed="true"]::after {\n  content: ""; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 1px', 'the pressed switcher tab loses its underline'],
  ['.sh2-frame[data-studio-finish-v2] .studio-library[data-studio-library] .sl-mode button::before { display: none; }', '', 'the Templates fidelity icon stays on the tab'],
]) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(!cssChecksE(css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}


// PK-2012-F CSS mutants
const cssChecksF = text => {
  const rs = rules(text.replace(/\/\*[\s\S]*?\*\//g, ''))
  const d = (r, p) => (r.body.match(new RegExp('(?:^|;|\\s)' + p.replace(/-/g, '\\-') + '\\s*:\\s*([^;]+)')) || [])[1]?.trim()
  const box = rs.find(r => r.sel.includes('[data-studio-page-container]') && d(r, 'max-width') === 'var(--sf2-max) !important')
  const head = rs.find(r => r.sel.includes('h1[data-studio-page-heading="true"]') && d(r, 'font-size') === 'var(--sf2-title-size) !important')
  const t = rs.find(r => r.sel === SCOPE && r.body.includes('--sf2-max'))
  const tr = rs.find(r => d(r, 'font-size') === 'var(--sf2-title-size)' && r.sel.includes('.sh2-title h1'))
  if (!tr) return false
  const trSpec = specOf(selectors(tr)[0].replace(/:is\(([^()]|\([^()]*\))*\)/, ':is(.studio-library[data-studio-library] .sl-heading h1)'))
  const hr = rules(headingsCss.replace(/\/\*[\s\S]*?\*\//g, '')).filter(r => /font-size: (24px|21px)/.test(r.body) && /h1|h2/.test(r.sel))
  if (!hr.every(r => selectors(r).every(sl => higher(trSpec, specOf(sl))))) return false
  if (!rs.some(r => r.sel.includes('main[data-studio-decks] [data-studio-deck-heading] h1') && d(r, 'font-size') === 'var(--sf2-title-size)' && !/margin/.test(r.body))) return false
  if (!(box && head && t)) return false
  const bs = specOf(selectors(box)[0].replace(/:is\(([^()]|\([^()]*\))*\)\[data-studio-page-container\]/, ':is(.sv2-intelligence .iv2)[data-studio-page-container]')), hs = specOf(selectors(head)[0])
  return Boolean(BOX_TARGETS.every(x => box.sel.includes(x)) && higher(bs, specOf(selectors(ux09Box)[0])) && higher(bs, specOf(selectors(ux09Flat)[0])) && higher(hs, specOf(selectors(ux09Head)[0])) &&
    ['margin-left', 'margin-right', 'padding-left', 'padding-right'].every(p => /!important$/.test(d(box, p) || '')) && ['line-height', 'font-weight', 'letter-spacing'].every(p => /!important$/.test(d(head, p) || '')) &&
    d(t, '--sf2-title-size') === '28px' && d(t, '--sf2-title-ls') === '-.02em' && d(t, '--sf2-title-lh') === '1.25')
}
ok(cssChecksF(css), 'the PK-2012-F CSS mutant check passes on the real file')
for (const [from, to, name] of [
  ['max-width: var(--sf2-max) !important; margin-left: auto !important;', 'max-width: var(--sf2-max); margin-left: auto !important;', 'UX-09 wins the width again (no !important)'],
  ['padding-left: var(--sf2-gutter) !important; padding-right: var(--sf2-gutter) !important;\n}', 'padding-left: var(--sf2-gutter); padding-right: var(--sf2-gutter) !important;\n}', 'UX-09 wins the gutter again'],
  ['.sh2-frame[data-studio-finish-v2][data-studio-headings-v2] :is(main[data-studio-decks], main.studio-library, main[data-studio-knowledge], main.sp-workspace, .sv2-templates, .sv2-themes, .sv2-knowledge, .sv2-intelligence .iv2, .sh2-title, .sh2-loading)[data-studio-page-container]', '.sh2-frame[data-studio-finish-v2][data-studio-headings-v2] :is(main[data-studio-decks], main.studio-library, main[data-studio-knowledge], main.sp-workspace, .sv2-templates, .sv2-themes, .sv2-knowledge, .sv2-intelligence .iv2, .sh2-title, .sh2-loading)', 'the box rule matches every box, not the ones UX-09 marked (it would also win where UX-09 never touched)'],
  ['.sh2-frame[data-studio-finish-v2][data-studio-headings-v2] h1[data-studio-page-heading="true"]', '.sh2-frame[data-studio-finish-v2] h1[data-studio-page-heading="true"]', 'the heading rule loses the specificity that beats UX-09'],
  ['.sv2-intelligence .iv2, .sh2-title, .sh2-loading)[data-studio-page-container]', '.sv2-intelligence .iv2, .sh2-loading)[data-studio-page-container]', 'the drawn heading block is left to UX-09 (the live fault)'],
  ['font-size: var(--sf2-title-size) !important; line-height', 'font-size: var(--sf2-title-size); line-height', 'UX-09 wins the heading size'],
  ['[data-studio-v4-shell="true"] .sh2-frame[data-studio-finish-v2][data-studio-headings-v2] :is(.sh2-title h1', '.sh2-frame[data-studio-finish-v2] :is(.sh2-title h1', 'the title rule loses to the headings css\' own 24px rule (the old Templates and Intelligence fault)'],
  ['main[data-studio-decks] [data-studio-deck-heading] h1 {\n  font-size: var(--sf2-title-size);', 'main[data-studio-decks] [data-studio-deck-heading] h1 {\n  font-size: 24px;', 'Your decks\' title is left at its own 24px'],
  ['--sf2-title-size: 28px;', '--sf2-title-size: 24px;', 'the title is 24px again'],
  ['--sf2-title-lh: 1.25;', '--sf2-title-lh: 32px;', 'the title line height differs from UX-09\'s'],
]) {
  ok(css.includes(from), `css mutant "${name}": the text it replaces exists`)
  ok(!cssChecksF(css.replace(from, () => to)), `css mutant "${name}" is caught`); killed++
}

console.log(`studio finish v2: ok (${checks} checks, ${killed} mutants caught)`)
