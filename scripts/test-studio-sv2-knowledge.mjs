// Knowledge, revised (sections-v2, KN-1 to KN-27). Source-reading checks, no browser and no service:
//  1. switch off keeps the old page   2. every design screen has a component   3. every control has a handler or is a Coming-soon notice
//  4. no hard-coded URL, no env read, no knowledge-graph import   5. all CSS scoped to .sv2-knowledge   6. the small pure model behaves
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'
import postcss from 'postcss'

const root = new URL('../', import.meta.url)
const dir = 'components/studio-sections-v2/knowledge'
const read = name => fs.readFileSync(new URL(name, root), 'utf8')
const files = fs.readdirSync(new URL(dir + '/', root)).filter(f => /\.(tsx?|css)$/.test(f))
const code = files.filter(f => /\.tsx?$/.test(f))
const shipped = code.filter(f => f !== 'preview-fixtures.ts') // the fixtures are for pictures and tests only
let passed = 0
const ok = (name, fn) => { fn(); passed++; console.log('ok -', name) }

const stripComments = src => ts.transpileModule(src, { compilerOptions: { removeComments: true, target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.Preserve, module: ts.ModuleKind.ESNext } }).outputText
const parse = f => ts.createSourceFile(f, read(`${dir}/${f}`), ts.ScriptTarget.ESNext, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)

// ---- 1. switch off keeps the old page
ok('page: one branch on studioSv2On("knowledge"), the old page is kept as KnowledgePageLegacy', () => {
  const page = read('app/(app)/knowledge/page.tsx')
  assert.equal(page.match(/studioSv2On\("knowledge"\)/g)?.length, 1)
  assert.match(page, /export default function KnowledgePage\(\) \{\n  if \(studioSv2On\("knowledge"\)\) return <Sv2KnowledgeRoute \/>\n  return <KnowledgePageLegacy \/>\n\}\n\nfunction KnowledgePageLegacy\(\) \{\n  const kg = useKnowledgeGraph\(\)/)
  // Undo the three edits; what is left must be the page as the frame commit has it (byte for byte).
  const undone = page
    .replace('import { studioSv2On } from "@/lib/studio-sections-v2"\nimport { Sv2KnowledgeRoute } from "@/components/studio-sections-v2/knowledge/route"\n', '')
    .replace(/\/\/ Sections v2 \(NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE[^\n]*\nexport default function KnowledgePage\(\) \{\n  if \(studioSv2On\("knowledge"\)\) return <Sv2KnowledgeRoute \/>\n  return <KnowledgePageLegacy \/>\n\}\n\nfunction KnowledgePageLegacy\(\) \{/, 'export default function KnowledgePage() {')
  let base = null
  for (const ref of ['deck1/studio-sv2-frame-1220', 'origin/uat']) {
    try { base = execFileSync('git', ['show', `${ref}:app/(app)/knowledge/page.tsx`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); break } catch { /* try the next ref */ }
  }
  if (base === null) console.log('   (no baseline ref found here: byte comparison skipped)')
  else assert.equal(undone, base)
})
ok('switch is the frame\'s, default off, needs the Studio shell', () => {
  const lib = read('lib/studio-sections-v2.ts')
  assert.match(lib, /STUDIO_SV2_KNOWLEDGE = process\.env\.NEXT_PUBLIC_STUDIO_SV2_KNOWLEDGE === 'true'/)
  assert.match(lib, /NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'/)
})
ok('route keeps the plan gate and account boundary of the old page', () => {
  const r = read(`${dir}/route.tsx`)
  assert.match(r, /isKgEntitled\(session\?\.user\?\.tier, subscription\)/)
  assert.match(r, /key=\{accountKey\}/)
  assert.match(r, /href="\/pricing"/)
})

// ---- 2. every design screen has a component
const fx = read(`${dir}/preview-fixtures.ts`)
const screenKeys = [...fx.matchAll(/\b[PS]\("(KN-\d+)"/g)].map(m => m[1])
ok('fixtures list KN-1 to KN-27, once each, in order', () => assert.deepEqual(screenKeys, Array.from({ length: 27 }, (_, i) => `KN-${i + 1}`)))
ok('dark (KN-7, 10, 11, 17) and narrow (KN-2, 7, 8, 11, 17) lists match the design', () => {
  assert.match(fx, /DARK = \[7, 10, 11, 17\]/); assert.match(fx, /NARROW = \[2, 7, 8, 11, 17\]/)
})
const exportsOf = f => { const out = []; ts.forEachChild(parse(f), n => { if ((ts.isFunctionDeclaration(n) || ts.isVariableStatement(n)) && n.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) out.push(ts.isFunctionDeclaration(n) ? n.name.text : n.declarationList.declarations[0].name.text) }); return out }
ok('every screen maps to an exported component', () => {
  const need = {
    'dialogs.tsx': ['SeeDialog', 'AddDialog', 'AskDialog', 'FoldDialog', 'CutDialog', 'MineDialog', 'WipeDialog'], // KN-8, 2, 3 and 21, 4 and 5, 23, 25, 26
    'sources.tsx': ['SourcesPage', 'SourcePage', 'UsePage', 'FailPage'], // KN-1 and 6 (and 24), 7 and 19 to 22, 16 and 18, 27
    'studio.tsx': ['Sv2StudioMoment', 'Sv2StudioMomentFrame'], // KN-9 to 15, 17
    'screen.tsx': ['Sv2KnowledgeScreen'], 'route.tsx': ['Sv2KnowledgeRoute'],
  }
  for (const [f, names] of Object.entries(need)) for (const n of names) assert.ok(exportsOf(f).includes(n), `${f} must export ${n}`)
  const studio = read(`${dir}/studio.tsx`)
  assert.ok(studio.includes('stage: "look" | "found" | "none" | "build"'))
  for (const stage of ['look', 'none', 'build']) assert.ok(studio.includes(`p.stage === "${stage}"`), stage)
  assert.ok(studio.includes('} else {\n    const row = ')) // "found" is the last branch
  for (const dlg of ['num', 'why', 'pub']) assert.match(studio, new RegExp(`dlg === "${dlg}"`))
  const sources = read(`${dir}/sources.tsx`), model = read(`${dir}/model.ts`)
  for (const s of ['Access has ended', 'Waiting for your company', 'Paused', 'Not connected', 'Nothing to count yet', 'Your sources could not be loaded', 'Connect your sources. Each deck searches them where they are.']) assert.ok((sources + model).includes(s), s)
})
ok('studio moment is not mounted anywhere (no Studio file is touched)', () => {
  for (const f of ['screen.tsx', 'route.tsx', 'sources.tsx', 'dialogs.tsx']) assert.doesNotMatch(read(`${dir}/${f}`), /from "\.\/studio"/)
})

// ---- 3. every control has a handler or is a Coming-soon notice
ok('every button, input and Btn has a handler; disabled-only controls say why', () => {
  let controls = 0
  for (const f of shipped.filter(f => f.endsWith('x'))) {
    const visit = n => {
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const tag = n.tagName.getText(), attrs = new Set(n.attributes.properties.map(a => a.name?.getText()))
        if (tag === 'button') { controls++; assert.ok(attrs.has('onClick') || attrs.has('disabled'), `${f}: <button> without onClick: ${n.getText().slice(0, 80)}`) }
        if (tag === 'Btn') { controls++; assert.ok(attrs.has('onClick'), `${f}: <Btn> without onClick`) }
        if (tag === 'input') { controls++; assert.ok(attrs.has('onChange') || attrs.has('readOnly'), `${f}: <input> without onChange`) }
        if (tag === 'Link') { assert.ok(attrs.has('href')) }
      }
      ts.forEachChild(n, visit)
    }
    visit(parse(f))
  }
  assert.ok(controls > 40, `controls scanned: ${controls}`)
})
ok('what has no service is a Coming-soon notice', () => {
  const all = shipped.map(f => read(`${dir}/${f}`)).join('\n')
  for (const what of ['Pausing a source', 'Choosing the whole drive, or only some folders', 'How often decks used this source this month', 'Counts of use', 'Choosing a folder on this computer']) assert.ok(all.includes(what), `Coming soon: ${what}`)
  assert.ok((all.match(/className="soon">Coming soon</g) || []).length >= 2) // the document-search switch and the names switch
  const screen = read(`${dir}/screen.tsx`)
  // WP-7 (NEXT_PUBLIC_STUDIO_KNOWLEDGE_LIVE, test-studio-knowledge-live.mjs): each pin below keeps its old meaning in the `!liveOn` arm (switch off); the live arm is what that switch adds.
  assert.match(screen, /caps: \{ pause: !live \|\| liveOn, copy: true, usageFail \}/) // live, switch off: no Pause button
  assert.match(screen, /canSignIn = \(k: SrcKey\) => !live \|\| \(liveOn \? k !== "pc" : k === "drive" && driveOn\)/) // switch off: only Google Drive can be connected
  assert.match(screen, /editable=\{!live \|\| liveOn\}/) // live, switch off: no fake folder choice
  assert.match(screen, /MineDialog searchOn=\{docsOn\} onToggleSearch=\{live \? \(liveOn \? \(\) => \{ void toggleDocs\(\) \} : undefined\)/) // live, switch off: no fake switch
})
ok('the only live calls are the three existing Google Drive routes, and they exist', () => {
  const src = read(`${dir}/use-sources.ts`)
  const urls = [...src.matchAll(/"(\/api\/[^"]+)"/g)].map(m => m[1])
  assert.deepEqual(urls, ['/api/connectors/gdrive/items', '/api/connectors/gdrive/start', '/api/connectors/gdrive/disconnect'])
  for (const u of urls) assert.ok(fs.existsSync(new URL(`app${u}/route.ts`, root)), u)
  assert.match(src, /method: "POST"/); assert.match(src, /isGdriveConnectorEnabled/)
  assert.equal((read(`${dir}/screen.tsx`).match(/\bfetch\(/g) || []).length, 0)
})

// ---- 4. no hard-coded URL, no env read, no knowledge graph
ok('no http(s) URL, no process.env, no knowledge-graph import in shipped code', () => {
  for (const f of shipped) {
    const src = stripComments(read(`${dir}/${f}`))
    assert.doesNotMatch(src, /https?:\/\//, `${f}: hard-coded URL`)
    assert.doesNotMatch(src, /process\.env/, `${f}: env read`)
    assert.doesNotMatch(read(`${dir}/${f}`), /knowledge-graph|use-knowledge-graph|components\/knowledge\/|kg-proxy|studio-knowledge-/, `${f}: knowledge-graph code`)
  }
})
ok('nothing outside the section folder, the page and this test is changed', () => {
  let changed = ''
  for (const ref of ['deck1/studio-sv2-frame-1220', 'origin/uat']) { try { changed = execFileSync('git', ['diff', '--name-only', `${ref}...HEAD`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); break } catch { /* next */ } }
  // WP-8 (Knowledge search moment, NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH): the files that change adds or touches outside the section folder; its own proof is scripts/test-studio-knowledge-search.mjs
  const WP8 = ['hooks/use-deckster-websocket-v2.ts', 'components/builder/chat-input.tsx', 'components/builder/gdrive-composer.tsx', 'components/builder/studio-knowledge-search.tsx', 'lib/studio-knowledge-search.ts', 'lib/knowledge-local.ts', 'scripts/test-studio-knowledge-search.mjs', 'package.json']
  // WP-7b ("This computer" entry, KN-17 hide-names toggle): the files it adds outside the section folder; its own proof is scripts/test-studio-knowledge-wp7b.mjs
  const WP7B = ['lib/knowledge-local-entry.ts', 'lib/studio-knowledge-hide-names.ts', 'lib/studio-knowledge-hide-names-server.ts', 'app/api/studio/knowledge-hide-names/route.ts', 'scripts/test-studio-knowledge-wp7b.mjs']
  const extra = changed.split('\n').filter(Boolean).filter(f => !f.startsWith(dir + '/') && f !== 'app/(app)/knowledge/page.tsx' && f !== 'scripts/test-studio-sv2-knowledge.mjs' && !WP8.includes(f) && !WP7B.includes(f))
  assert.deepEqual(extra, [])
})

// ---- 5. CSS scope
ok('every CSS rule is scoped under .sv2-knowledge', () => {
  const css = postcss.parse(read(`${dir}/knowledge.css`)); let rules = 0
  css.walkRules(r => { if (r.parent?.type === 'atrule' && /keyframes/.test(r.parent.name)) return; rules++; for (const s of r.selectors) assert.ok(s.trim().startsWith('.sv2-knowledge'), `unscoped: ${s}`) })
  assert.ok(rules > 80)
})

// ---- 6. the model
ok('model: scope and status words, plural', () => {
  const js = ts.transpileModule(read(`${dir}/model.ts`), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const m = { exports: {} }; vm.runInNewContext(js, { module: m, exports: m.exports, require: () => ({}) })
  const { scopeText, statusText, pl, connectedKeys } = m.exports
  assert.equal(scopeText({ st: 'on', scope: { kind: 'all' } }), 'The whole drive')
  assert.equal(scopeText({ st: 'on', scope: { kind: 'folders', names: ['a', 'b', 'c'] } }), '3 folders you chose')
  assert.equal(scopeText({ st: 'on', scope: { kind: 'folders', names: ['a'] } }), '1 folder you chose')
  assert.equal(scopeText({ st: 'admin', scope: { kind: 'all' } }), 'Nothing yet')
  assert.equal(scopeText({ st: 'on', scope: { kind: 'picked', n: 2 } }), '2 files you picked')
  assert.deepEqual(Array.from(statusText('ended')).slice(1), ['Access has ended', 'Connect again to search it'])
  assert.equal(pl(1, 'fact'), '1 fact'); assert.equal(pl(0, 'fact'), '0 facts')
  assert.deepEqual(Array.from(connectedKeys({ ms: {}, drive: {} })), ['drive', 'ms'])
})

console.log(`\n${passed} checks passed`)
