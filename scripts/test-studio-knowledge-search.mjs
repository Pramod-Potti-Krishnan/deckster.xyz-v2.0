// Knowledge WP-8: the Studio chat search moment (KN-9 to KN-15, KN-17) and "this computer" (KN-21), behind NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH (exact "true", default off, Studio v4 shell).
// Run: node scripts/test-studio-knowledge-search.mjs   (plain node, offline: the REAL sources transpiled and run with stubs; no browser, no service, no network, no writes; git is read for the base)
//  1 the switch   2 frame reading   3 the tab's store and the two choices   4 what goes on the wire   5 frame-driven render of the moment   6 the local folder (ranker, docx, a fake folder)
//  7 the Drive picker gate   8 flag-off identity (marked lines, rendered markup against the base)   9 the hook's, the composer's and the page's wiring (source level)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(root, 'package.json'))
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = v => JSON.parse(JSON.stringify(v))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] })
const BASE = process.env.KN_WP8_BASE || '607ccd2df1caf8c69f6ca6e93f3c84081bff4d26' // origin/uat when this was cut (sections v2 + headings v2 merged)
const MARK = 'KNOWLEDGE-SEARCH'
const SUBJECT = 'Knowledge search moment'
const haveBase = (() => { try { git('cat-file', '-e', `${BASE}^{commit}`); return true } catch { return false } })()
const ownHead = (() => { if (!haveBase) return null; try { return git('log', '--format=%H', `--grep=^${SUBJECT}`, `${BASE}..HEAD`).split('\n').filter(Boolean)[0] ?? null } catch { return null } })()
/** The file as this change leaves it: its own newest commit (so later merges do not count), else the working tree. */
const headText = rel => (ownHead ? git('show', `${ownHead}:${rel}`) : read(rel))
const baseText = rel => git('show', `${BASE}:${rel}`)

let passed = 0
const t = async (name, fn) => { await fn(); passed++; console.log('ok -', name) }
const skip = what => console.log(`  SKIP ${what}: ${BASE.slice(0, 8)} is not in this clone`)

// ---- loader: transpile-on-require, explicit stubs, an env of our own, optional text overrides
function compile(rel, source) {
  const out = ts.transpileModule(source, { fileName: rel, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${rel} does not transpile: ${errors.map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join('; ')}`)
  return out.outputText
}
function createWorld({ env = {}, stubs = {}, globals = {}, overrides = {} } = {}) {
  const cache = new Map(), names = Object.keys(globals)
  const resolve = (spec, fromRel) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['', '.ts', '.tsx']) if (fs.existsSync(path.join(root, base + ext)) && fs.statSync(path.join(root, base + ext)).isFile() && /\.tsx?$/.test(base + ext)) return base + ext
    throw new Error(`unresolved ${spec} from ${fromRel}`)
  }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }; cache.set(rel, module)
    const require = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(spec, rel))
      return nodeRequire(spec)
    }
    new Function('module', 'exports', 'require', 'process', 'console', ...names, compile(rel, overrides[rel] ?? read(rel)))(module, module.exports, require, { env }, console, ...names.map(n => globals[n]))
    return module.exports
  }
  return { load }
}
const ON = { NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
const LIB = 'lib/studio-knowledge-search.ts'
const themeStub = { 'next-themes': { useTheme: () => ({ resolvedTheme: 'light' }) } }

// ================================================ 1. the switch
await t('switch: exact "true" AND the Studio shell; default off; one literal env read each', () => {
  for (const [sw, shell, want] of [['true', 'true', true], ['true', undefined, false], [undefined, 'true', false], [undefined, undefined, false], ['TRUE', 'true', false], ['1', 'true', false], ['false', 'true', false], [' true', 'true', false], ['true', 'false', false]]) {
    const lib = createWorld({ env: { NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: sw, NEXT_PUBLIC_STUDIO_V4_SHELL: shell } }).load(LIB)
    assert.equal(lib.STUDIO_KNOWLEDGE_SEARCH_ON, want, JSON.stringify([sw, shell])); assert.equal(lib.studioKnowledgeSearchOn(), want)
  }
  const src = read(LIB)
  assert.equal((src.match(/process\.env\.NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH\b/g) || []).length, 1)
  assert.equal((src.match(/process\.env\.NEXT_PUBLIC_STUDIO_V4_SHELL\b/g) || []).length, 1)
  assert.deepEqual([...src.matchAll(/process\.env\.(\w+)/g)].map(m => m[1]).sort(), ['NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH', 'NEXT_PUBLIC_STUDIO_V4_SHELL'])
})

// ================================================ 2. reading a frame
const frame = (over = {}) => ({ type: 'knowledge_search', session_id: 'S1', phase: 'found', lanes: [], facts: [], missing: [], ...over })
const F1 = { id: 'f1', s: 'Weekly forecast error fell from 24% to 15% in the pilot.', src: 'drive', doc: 'Forecast pilot results.pdf, page 4', why: 'The main result of the pilot', big: '15%', cap: 'Weekly forecast error, down from 24%' }
const F2 = { id: 'f2', s: 'Fresh waste is 6.1% of fresh sales.', src: 'ms', doc: 'Weekly waste report.xlsx, sheet 1', why: 'Newer than the 7.2% in your last deck', big: '6.1%', cap: 'Fresh waste, as a share of fresh sales',
  old: { name: 'Fresh waste', was: '7.2%', now: '6.1%', wasSrc: 'Fresh range review.pptx, slide 8, 18 Nov', nowSrc: 'Weekly waste report.xlsx, today', line: 'Fresh waste was 7.2% in your last deck. The latest report says 6.1%.', wasCite: 'Fresh range review, slide 8' } }
const F3 = { id: 'f3', s: 'The board decides on the rollout in January.', src: 'drive', doc: 'Board pack.pptx, page 11', why: 'The decision this deck asks for', big: 'January', cap: 'The board decides on the rollout' }
const F4 = { id: 'f4', s: 'Fresh range margin is 31%.', src: 'ms', doc: 'Margin report.xlsx, sheet 2', why: 'A second changed number', big: '31%', cap: 'Fresh range margin',
  old: { name: 'Fresh margin', was: '29%', now: '31%', wasSrc: 'Old margin.pptx, slide 2', nowSrc: 'Margin report.xlsx, today', line: 'Fresh margin was 29%.', wasCite: 'Old margin, slide 2' } }
const LANE_WEB = { source: 'web', label: 'The web', state: 'ok', pct: 100, line: '' }
const LANE_DRIVE = { source: 'drive', label: 'Google Drive', state: 'ok', pct: 100, line: '12 files found, 3 opened' }
const LANE_MS = { source: 'ms', label: 'OneDrive & SharePoint', state: 'timeout', pct: 100, line: 'Did not answer in time' }

await t('readKnowledgeFrame: the contract shape in, cleaned; anything else out', () => {
  const lib = createWorld({ env: ON }).load(LIB)
  const ok = lib.readKnowledgeFrame(frame({ lanes: [LANE_WEB, LANE_DRIVE], facts: [F1, F2], missing: ['ms'] }))
  assert.equal(ok.phase, 'found'); assert.equal(ok.lanes.length, 2); assert.equal(ok.facts.length, 2); assert.deepEqual(plain(ok.missing), ['ms']); assert.equal(ok.failed, false)
  assert.equal(ok.facts[1].old.was, '7.2%'); assert.equal(ok.facts[0].old, undefined)
  for (const bad of [null, 'x', 7, {}, frame({ type: 'chat_message' }), frame({ phase: 'building' }), frame({ phase: undefined })]) assert.equal(lib.readKnowledgeFrame(bad), null, JSON.stringify(bad)?.slice(0, 60))
  // a lane or fact that does not fit is dropped, never repaired
  const mixed = lib.readKnowledgeFrame(frame({ lanes: [{ ...LANE_DRIVE, source: 'gdrive' }, LANE_DRIVE, 'x', null], facts: [F1, { ...F1 }, { ...F2, id: '' }, { ...F2, src: 'icloud' }, { ...F2, s: '  ' }, F3, 5], missing: ['ms', 'ms', 'icloud', 'drive'] }))
  assert.deepEqual(plain(mixed.lanes.map(l => l.source)), ['drive']); assert.deepEqual(plain(mixed.facts.map(f => f.id)), ['f1', 'f3'], 'duplicate id, empty id, unknown source and empty sentence are dropped'); assert.deepEqual(plain(mixed.missing), ['ms', 'drive'])
  assert.equal(lib.readKnowledgeFrame(frame({ facts: [{ ...F2, old: { ...F2.old, was: '' } }] })).facts[0].old, undefined, 'a conflict with no older number is not a conflict')
  assert.equal(lib.readKnowledgeFrame(frame({ phase: 'none', failed: true })).failed, true)
  const long = lib.readKnowledgeFrame(frame({ facts: [{ ...F1, s: 'x'.repeat(5000) }], lanes: [{ ...LANE_DRIVE, pct: 900 }] }))
  assert.equal(long.facts[0].s.length, 600); assert.equal(long.lanes[0].pct, 100)
  assert.equal(lib.readKnowledgeFrame(frame({ facts: Array.from({ length: 80 }, (_, i) => ({ ...F1, id: `a${i}` })) })).facts.length, 40)
})

// ================================================ 3. the tab's store and the two choices
await t('store: a frame of this socket\'s session is taken; another session, a bad frame and the switch off are not', () => {
  const lib = createWorld({ env: ON }).load(LIB)
  assert.equal(lib.getKnowledgeSearch(), null)
  assert.equal(lib.knowledgeSearchFrame(frame({ session_id: 'S2' }), 'S1'), false); assert.equal(lib.knowledgeSearchFrame(frame({ type: 'x' }), 'S1'), false); assert.equal(lib.knowledgeSearchFrame(frame({ session_id: undefined }), undefined), false)
  assert.equal(lib.getKnowledgeSearch(), null)
  assert.equal(lib.knowledgeSearchFrame(frame({ facts: [F1] }), 'S1'), true); assert.equal(lib.getKnowledgeSearch().sessionId, 'S1')
  const off = createWorld({ env: {} }).load(LIB)
  assert.equal(off.knowledgeSearchFrame(frame({ facts: [F1] }), 'S1'), false); assert.equal(off.getKnowledgeSearch(), null, 'off: nothing is kept')
  const noShell = createWorld({ env: { NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' } }).load(LIB)
  assert.equal(noShell.knowledgeSearchFrame(frame({ facts: [F1] }), 'S1'), false, 'the switch alone does nothing outside the shell')
})
await t('store: choices stay across frames of one search, start over on a new search, and follow the listed ids; a changed chat is forgotten', () => {
  const lib = createWorld({ env: ON }).load(LIB)
  let ticks = 0; const stop = lib.subscribeKnowledgeSearch(() => { ticks++ })
  lib.knowledgeSearchFrame(frame({ phase: 'searching' }), 'S1')
  lib.knowledgeSearchFrame(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [F1, F2, F3] }), 'S1')
  lib.setKnowledgeFactOn('f1', false); lib.setKnowledgeKeepOlder('f2', true); lib.setKnowledgeKeepOlder('f1', true); lib.setKnowledgeFactOn('nope', false)
  assert.deepEqual(plain(lib.knowledgeChoices()), { leave_out: ['f1'], keep_older: ['f2'] }, 'keep-older only on a fact that carries two numbers; an unknown id is ignored')
  lib.setKnowledgeFactOn('f1', true); assert.deepEqual(plain(lib.knowledgeChoices()), { leave_out: [], keep_older: ['f2'] })
  lib.setKnowledgeFactOn('f3', false)
  lib.knowledgeSearchFrame(frame({ phase: 'found', facts: [F2, F3] }), 'S1') // the same search, again: the choices that still name a fact stay
  assert.deepEqual(plain(lib.knowledgeChoices()), { leave_out: ['f3'], keep_older: ['f2'] })
  lib.knowledgeSearchFrame(frame({ phase: 'found', facts: [F2] }), 'S1')
  assert.deepEqual(plain(lib.knowledgeChoices()), { leave_out: [], keep_older: ['f2'] }, 'a choice that names a fact no longer listed is dropped')
  lib.knowledgeSearchFrame(frame({ phase: 'searching' }), 'S1')
  assert.deepEqual(plain(lib.knowledgeChoices()), { leave_out: [], keep_older: [] }, 'a new search starts over')
  assert.ok(ticks >= 8, 'every change tells the subscribers'); const before = ticks; stop(); lib.setKnowledgeFactOn('f1', false); assert.equal(ticks, before, 'unsubscribed')
  lib.knowledgeSearchFrame(frame({ phase: 'found', facts: [F1] }), 'S1'); lib.knowledgeSearchSession('S1'); assert.ok(lib.getKnowledgeSearch(), 'the same chat keeps its card')
  lib.knowledgeSearchSession('S9'); assert.equal(lib.getKnowledgeSearch(), null, 'another chat: forgotten')
  assert.deepEqual(plain(lib.knowledgeChoices(null)), { leave_out: [], keep_older: [] })
})

// ================================================ 4. what goes on the wire
await t('wire: off = no key at all; on = local_docs on a typed message, knowledge only on the accept and only when something was chosen', () => {
  const off = createWorld({ env: {} }).load(LIB)
  assert.deepEqual(plain(off.knowledgeMessageFields({ actionValue: 'accept_plan', localDocs: [{ name: 'a', modified_at: '', text: 'x' }] }, 'S1')), {})
  const lib = createWorld({ env: ON }).load(LIB)
  assert.deepEqual(plain(lib.knowledgeMessageFields(undefined, 'S1')), {}); assert.deepEqual(plain(lib.knowledgeMessageFields({}, 'S1')), {})
  const doc = n => ({ name: `f${n}.md`, modified_at: '2026-12-01T10:00:00.000Z', text: `text ${n}` })
  assert.deepEqual(plain(lib.knowledgeMessageFields({ localDocs: [doc(1), doc(2)] }, 'S1')), { local_docs: [doc(1), doc(2)] })
  assert.deepEqual(plain(lib.knowledgeMessageFields({ localDocs: [] }, 'S1')), { local_docs: [] }, 'a folder with no match: an empty list clears the session\'s files')
  assert.deepEqual(plain(lib.knowledgeMessageFields({ actionValue: 'accept_plan', localDocs: [doc(1)] }, 'S1')), {}, 'a button never carries the folder')
  assert.equal(lib.knowledgeMessageFields({ localDocs: [doc(1), doc(2), doc(3), doc(4), { name: 'e', text: '  ' }, 7] }, 'S1').local_docs.length, 3, 'three files at most')
  assert.equal(lib.knowledgeMessageFields({ localDocs: [{ name: 'big', modified_at: '', text: 'y'.repeat(60000) }] }, 'S1').local_docs[0].text.length, 40000)
  // knowledge on the accept
  lib.knowledgeSearchFrame(frame({ phase: 'found', facts: [F1, F2, F3] }), 'S1')
  assert.deepEqual(plain(lib.knowledgeMessageFields({ actionValue: 'accept_plan' }, 'S1')), {}, 'nothing chosen: nothing added')
  lib.setKnowledgeFactOn('f3', false); lib.setKnowledgeKeepOlder('f2', true)
  assert.deepEqual(plain(lib.knowledgeMessageFields({ actionValue: 'accept_plan' }, 'S1')), { knowledge: { leave_out: ['f3'], keep_older: ['f2'] } })
  assert.deepEqual(plain(lib.knowledgeMessageFields({ actionValue: 'accept_strawman' }, 'S1')), {}, 'only the plan\'s accept')
  assert.deepEqual(plain(lib.knowledgeMessageFields({ actionValue: 'accept_plan' }, 'S2')), {}, 'another chat: nothing')
  assert.deepEqual(plain(lib.knowledgeMessageFields({}, 'S1')), {}, 'a typed message carries no choices')
  lib.knowledgeSearchFrame(frame({ phase: 'none', lanes: [LANE_DRIVE] }), 'S1')
  assert.deepEqual(plain(lib.knowledgeMessageFields({ actionValue: 'accept_plan' }, 'S1')), {}, 'no listed facts: nothing')
})

// ================================================ 5. frame-driven render of the moment
const host = createWorld({ env: ON, stubs: themeStub })
const hostMod = host.load('components/builder/studio-knowledge-search.tsx')
const studioMod = host.load('components/studio-sections-v2/knowledge/studio.tsx')
const store = host.load(LIB)
const html = el => renderToStaticMarkup(el)
const moment = () => hostMod.knowledgeMoment(store.getKnowledgeSearch())
const draw = () => { const p = moment(); return p ? html(React.createElement(studioMod.Sv2StudioMoment, p)) : '' }
const send = f => store.knowledgeSearchFrame(f, 'S1')
const text = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()

await t('KN-9: searching: lanes with progress once a document source is part of the search; the web alone shows nothing', () => {
  store.resetKnowledgeSearch()
  send(frame({ phase: 'searching', lanes: [{ source: 'web', label: 'The web', state: 'searching', pct: 0, line: '' }] }))
  assert.equal(moment(), null); assert.equal(draw(), '', 'nothing connected: the chat looks as it does today')
  send(frame({ phase: 'searching', lanes: [{ source: 'web', label: 'The web', state: 'ok', pct: 100, line: '' }, LANE_DRIVE, { ...LANE_MS, state: 'searching', pct: 40, line: '' }] }))
  const h = draw(), tx = text(h)
  assert.match(tx, /Searching the web and your documents/); assert.match(tx, /Searching now/); assert.match(tx, /The web/); assert.match(tx, /Google Drive 12 files found, 3 opened/); assert.match(tx, /OneDrive & SharePoint Reading titles and contents/)
  assert.match(h, /style="width:40%"/); assert.equal((h.match(/class="ln3"/g) || []).length, 3)
  assert.ok(!h.includes('Ask for a change') && !h.includes('class="me"'), 'in the chat column there is no second chat bubble and no input'); assert.match(h, /class="stu stk"/)
  // this computer: the browser's folder was sent, so the lane is on its way before the answer lists it
  store.resetKnowledgeSearch(); store.noteKnowledgeLocalSent('S1', true)
  send(frame({ phase: 'searching', lanes: [{ source: 'web', label: 'The web', state: 'searching', pct: 0, line: '' }] }))
  assert.match(text(draw()), /Searching the web and your documents|Searching the web/); assert.notEqual(draw(), '')
  store.resetKnowledgeSearch()
  send(frame({ phase: 'searching', lanes: [LANE_DRIVE] })); assert.match(text(draw()), /Searching your documents/, 'web research off: the heading does not claim the web')
  send(frame({ phase: 'searching', lanes: [{ source: 'web', label: 'The web', state: 'searching', pct: 30, line: '' }, { source: 'pc', label: 'This computer', state: 'ok', pct: 100, line: '1 file read in your browser' }] })); assert.match(text(draw()), /Searching the web and your documents/, 'a This computer lane is a document lane')
})
await t('KN-10 / KN-12: found: the facts with source, document and locator, two groups, a tick for each, and "how did you choose" with every reason', () => {
  store.resetKnowledgeSearch()
  send(frame({ phase: 'found', lanes: [LANE_WEB, LANE_DRIVE], facts: [F1, F3, { id: 'w1', s: 'Better forecasts are linked with lower grocery waste.', src: 'web', doc: 'Grocery waste benchmarks, trade body', why: 'Fits the sector', big: 'Less waste', cap: 'Follows better forecasts' }] }))
  const h = draw(), tx = text(h)
  assert.match(tx, /I found 3 facts that fit\./); assert.match(tx, /2 from your documents, 1 from the web\./); assert.match(tx, /From your documents 2/); assert.match(tx, /From the web 1/)
  assert.match(tx, /Weekly forecast error fell from 24% to 15% in the pilot\. Forecast pilot results\.pdf, page 4/); assert.equal((h.match(/type="checkbox"/g) || []).length, 3)
  assert.ok(!h.includes('type="checkbox" disabled'), 'every tick works'); assert.ok(!h.includes('Build the deck'), 'the plan card below builds: no second build button'); assert.match(tx, /The plan below builds with all of them\. Untick any you do not want\./)
  assert.match(tx, /How did you choose\?/); assert.match(tx, /Before you share it/)
  const why = html(React.createElement(studioMod.Sv2StudioMoment, { ...moment(), dlg: 'why' }))
  for (const w of ['The main result of the pilot', 'The decision this deck asks for', 'Fits the sector']) assert.ok(why.includes(w), w)
  assert.match(text(why), /It must be about what your brief asks for\./)
})
await t('ticking a fact leaves it out (and back in); the card shows it', () => {
  const p = moment(); p.on.toggle(0, false)
  assert.deepEqual(plain(moment().off), { 0: true }); assert.match(draw(), /class="pf no"/); assert.match(text(draw()), /The plan below builds with these 2\./)
  moment().on.toggle(0, true); assert.deepEqual(plain(moment().off), {}); assert.deepEqual(plain(store.knowledgeChoices()), { leave_out: [], keep_older: [] })
  moment().on.toggle(7, false); moment().on.toggle(-1, false); assert.deepEqual(plain(store.knowledgeChoices()), { leave_out: [], keep_older: [] }, 'an index with no fact changes nothing')
})
await t('KN-11: two numbers: newest shown, "Changed", both numbers in the dialog, keep-older recorded for that fact only (two conflicts, two dialogs)', () => {
  store.resetKnowledgeSearch()
  send(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [F1, F2] }))
  const h = draw(), tx = text(h)
  assert.match(tx, /I found 2 facts that fit, and one number has changed\./); assert.match(tx, /Fresh waste was 7\.2% in your last deck\. The latest report says 6\.1%\./); assert.match(tx, /Changed/); assert.match(tx, /See both numbers/)
  const dlg = html(React.createElement(studioMod.Sv2StudioMoment, { ...moment(), dlg: 'num' })), dt = text(dlg)
  assert.match(dt, /Fresh waste has two numbers/); assert.match(dt, /6\.1% Newest Weekly waste report\.xlsx, today/); assert.match(dt, /7\.2% Older Fresh range review\.pptx, slide 8, 18 Nov/); assert.match(dt, /The newest number is used unless you say otherwise\./)
  assert.match(dlg, /aria-pressed="true"[^>]*><big>6\.1%/); assert.match(dt, /Use 6\.1%/)
  assert.ok(!/<button[^>]*disabled[^>]*><big>/.test(dlg), 'both choices are live')
  moment().on.keepOld(true, 1)
  assert.deepEqual(plain(store.knowledgeChoices()), { leave_out: [], keep_older: ['f2'] }); assert.deepEqual(plain(moment().keepOlder), { 1: true })
  assert.match(text(draw()), /Old number/); assert.match(text(draw()), /Fresh waste is 7\.2% of fresh sales|7\.2%/, 'the older number shows in the row')
  const dlg2 = html(React.createElement(studioMod.Sv2StudioMoment, { ...moment(), dlg: 'num' })); assert.match(dlg2, /aria-pressed="true"[^>]*><big>7\.2%/); assert.match(text(dlg2), /Use 7\.2%/)
  moment().on.keepOld(false, 1); assert.deepEqual(plain(store.knowledgeChoices()), { leave_out: [], keep_older: [] })
  moment().on.keepOld(true, 0); assert.deepEqual(plain(store.knowledgeChoices()), { leave_out: [], keep_older: [] }, 'a fact with one number has no older number to keep')
  store.resetKnowledgeSearch(); send(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [F2, F4] }))
  const two = text(draw()); assert.match(two, /See both numbers for Fresh waste/); assert.match(two, /See both numbers for Fresh margin/)
  const second = html(React.createElement(studioMod.Sv2StudioMoment, { ...moment(), keepOlder: { 1: true }, dlg: 'num' }))
  assert.match(text(second), /Fresh waste has two numbers/, 'the dialog opens on the first conflict by default'); moment().on.keepOld(true, 1); assert.deepEqual(plain(store.knowledgeChoices()), { leave_out: [], keep_older: ['f4'] }, 'the choice names the fact the dialog was opened for')
})
await t('KN-14: a source that did not answer: named, the deck goes on, no "search again" (there is no way to ask it)', () => {
  store.resetKnowledgeSearch()
  send(frame({ phase: 'found', lanes: [LANE_WEB, LANE_DRIVE, LANE_MS], facts: [F1], missing: ['ms'] }))
  const h = draw(), tx = text(h)
  assert.match(tx, /OneDrive & SharePoint did not answer\./); assert.match(tx, /I carried on without it, so something may be missing\./); assert.ok(!tx.includes('Search it again'))
  assert.equal(hostMod.knowledgeMoment(store.getKnowledgeSearch()).missing, 'OneDrive & SharePoint')
  send(frame({ phase: 'found', lanes: [LANE_DRIVE, LANE_MS, { source: 'box', label: 'Box', state: 'error', pct: 100, line: 'Could not be searched' }], facts: [F1], missing: ['ms', 'box'] }))
  assert.match(text(draw()), /OneDrive & SharePoint and Box did not answer\./)
  send(frame({ phase: 'searching', lanes: [LANE_DRIVE, LANE_MS] })); const lanes = hostMod.knowledgeMoment(store.getKnowledgeSearch()).lanes
  assert.deepEqual(plain(lanes.map(l => [l.title, l.done, l.pct])), [['Google Drive', true, 100], ['OneDrive & SharePoint', false, 0]], 'a lane that timed out is not ticked and its bar is not full')
})
await t('KN-15: nothing in your documents: says what was searched, never fills the gap; a search that could not be made shows nothing', () => {
  store.resetKnowledgeSearch()
  send(frame({ phase: 'none', lanes: [LANE_WEB, LANE_DRIVE, { source: 'ms', label: 'OneDrive & SharePoint', state: 'none', pct: 100, line: 'Nothing found' }] }))
  const tx = text(draw())
  assert.match(tx, /Your documents say nothing about this brief\./); assert.match(tx, /I searched Google Drive and OneDrive & SharePoint\. The plan below goes on without them\./); assert.match(tx, /It never fills the gap with a guess\./)
  assert.ok(!tx.includes('Shall I use those') && !tx.includes('Use the web'), 'no button, so no question')
  send(frame({ phase: 'none', lanes: [LANE_WEB, LANE_MS], missing: ['ms'] }))
  const gone = text(draw()); assert.match(gone, /OneDrive & SharePoint did not answer\./); assert.ok(!gone.includes('say nothing about'), 'a source that did not answer was not searched: no "nothing found"')
  send(frame({ phase: 'none', lanes: [LANE_WEB] })); assert.equal(draw(), '', 'no document source: nothing')
  send(frame({ phase: 'none', lanes: [], failed: true })); assert.equal(draw(), '', 'the search could not be made: the chat looks as it does today')
  send(frame({ phase: 'none', lanes: [LANE_DRIVE], failed: true })); assert.equal(draw(), '')
})
await t('KN-17: "Before you share it" is offered with document facts only; the names switch is a Coming-soon notice until a deck setting exists', () => {
  store.resetKnowledgeSearch()
  send(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [F1] }))
  const dlg = html(React.createElement(studioMod.Sv2StudioMoment, { ...moment(), dlg: 'pub' })), tx = text(dlg)
  assert.match(tx, /This deck uses 1 fact from your own documents\. Readers see the facts\. They cannot open the documents\./); assert.match(tx, /Show the names of my documents/); assert.match(tx, /Coming soon/); assert.match(tx, /Readers see "Company document"\./)
  send(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [{ ...F1, src: 'web' }] })); assert.ok(!text(draw()).includes('Before you share it'), 'a web-only deck has nothing to hide')
})
await t('the host: wrapped in the section scope, dark follows the app, one aria-live region; the Studio props never carry a handler that does nothing', () => {
  store.resetKnowledgeSearch(); assert.equal(html(React.createElement(hostMod.default)), '', 'nothing to show: nothing drawn')
  send(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [F1] }))
  const out = html(React.createElement(hostMod.default))
  assert.match(out, /^<div class="sv2 sv2-knowledge kn-live" data-sv2="knowledge" data-knowledge-search="found" aria-live="polite">/)
  const dark = createWorld({ env: ON, stubs: { 'next-themes': { useTheme: () => ({ resolvedTheme: 'dark' }) } } }); dark.load(LIB).knowledgeSearchFrame(frame({ phase: 'found', lanes: [LANE_DRIVE], facts: [F1] }), 'S1')
  assert.match(html(React.createElement(dark.load('components/builder/studio-knowledge-search.tsx').default)), /class="sv2 sv2-knowledge kn-live sv2-dk"/)
  assert.deepEqual(Object.keys(moment().on).sort(), ['keepOld', 'toggle'])
})

// ================================================ 6. this computer
const L = createWorld({ env: ON }).load('lib/knowledge-local.ts')
const wordsOf = x => plain(L.briefWords(x))
await t('local ranker: the brief\'s words, without filler or repeats; names count most, then the words the text holds, then how often; ties newest first; top three', () => {
  assert.deepEqual(wordsOf('A board update on the forecasting pilot, 8 slides. Please use the pilot results!'), ['board', 'update', 'forecasting', 'pilot', 'results'])
  assert.deepEqual(wordsOf(''), []); assert.deepEqual(wordsOf('the and of to'), []); assert.ok(wordsOf('x '.repeat(100) + Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')).length <= 24)
  assert.deepEqual(wordsOf('Café Müller prices'), ['café', 'müller', 'prices'], 'letters of any language')
  const w = ['forecasting', 'pilot']
  assert.equal(L.scoreFile(w, 'notes.txt', 'nothing here'), 0)
  assert.ok(L.scoreFile(w, 'Forecasting pilot.md', '') > L.scoreFile(w, 'notes.md', 'forecasting pilot forecasting pilot'), 'a name that matches beats a body that matches')
  assert.ok(L.scoreFile(w, 'a.md', 'forecasting pilot') > L.scoreFile(w, 'a.md', 'forecasting forecasting forecasting'), 'two words beat one word three times')
  assert.ok(L.scoreFile(w, 'a.md', 'pilot pilot pilot') > L.scoreFile(w, 'a.md', 'pilot'), 'more hits, higher')
  const f = (name, text, at = '2026-12-01T00:00:00.000Z') => ({ name, modified_at: at, text })
  const ranked = plain(L.rankLocalDocs(w, [f('old.md', 'forecasting pilot', '2026-01-01T00:00:00.000Z'), f('new.md', 'forecasting pilot', '2026-12-01T00:00:00.000Z'), f('none.md', 'weather'), f('Forecasting pilot.md', ''), f('c.md', 'pilot'), f('d.md', 'forecasting')]))
  assert.deepEqual(ranked.map(d => d.name), ['Forecasting pilot.md', 'new.md', 'old.md'], 'best first, three at most, no file with no match')
  assert.equal(L.rankLocalDocs(w, [f('big.md', 'pilot '.repeat(20000))])[0].text.length, 40000); assert.deepEqual(plain(L.rankLocalDocs(w, [])), [])
  assert.deepEqual(Object.keys(ranked[0]).sort(), ['modified_at', 'name', 'text'])
})

function zip(name, content) { // one stored-or-deflated entry, just enough zip for docxText
  const data = zlib.deflateRawSync(Buffer.from(content, 'utf8')), nm = Buffer.from(name)
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(content.length, 22); local.writeUInt16LE(nm.length, 26)
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(content.length, 24); central.writeUInt16LE(nm.length, 28); central.writeUInt32LE(0, 42)
  const eocd = Buffer.alloc(22); eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(1, 8); eocd.writeUInt16LE(1, 10); eocd.writeUInt32LE(46 + nm.length, 12); eocd.writeUInt32LE(30 + nm.length + data.length, 16)
  const buf = Buffer.concat([local, nm, data, central, nm, eocd]); return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)
}
const XML = '<?xml version="1.0"?><w:document><w:body><w:p><w:r><w:t>Forecast pilot results</w:t></w:r></w:p><w:p><w:r><w:t>Error fell from 24% to 15% &amp; stock-outs dropped</w:t></w:r><w:tab/><w:r><w:t xml:space="preserve">by 18%</w:t></w:r></w:p></w:body></w:document>'
await t('docx: the text of word/document.xml, paragraphs on lines; not a docx = an error (the file is skipped)', async () => {
  assert.equal(await L.docxText(zip('word/document.xml', XML)), 'Forecast pilot results\nError fell from 24% to 15% & stock-outs dropped\tby 18%')
  await assert.rejects(L.docxText(zip('word/other.xml', XML))); await assert.rejects(L.docxText(new TextEncoder().encode('plain text, not a zip at all, padding padding padding').buffer))
})

const file = (name, content, modified) => { const buf = typeof content === 'string' ? Buffer.from(content) : Buffer.from(content); return { kind: 'file', name, getFile: async () => ({ size: buf.length, lastModified: modified, text: async () => buf.toString('utf8'), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) }) } }
const dir = (name, kids) => ({ kind: 'directory', name, values: async function* () { for (const k of kids) yield k } })
await t('a folder (fake handle): txt, md, csv and docx are read and ranked; pdf, images, hidden files and big files are not; subfolders are walked; the top three go out with the date', async () => {
  const day = d => Date.UTC(2026, 11, d)
  const tree = dir('Work', [
    file('Forecast pilot results.md', 'The pilot cut forecasting error from 24% to 15%.', day(10)),
    file('notes.txt', 'lunch menu and parking', day(11)), file('Q3 forecasting pilot.csv', 'week,error\n1,24\n2,15', day(12)),
    file('board.docx', Buffer.from(zip('word/document.xml', XML)), day(9)), file('pilot.pdf', 'pilot forecasting', day(13)), file('photo.png', 'pilot', day(13)), file('.hidden.md', 'pilot forecasting', day(13)),
    file('huge.txt', 'pilot '.repeat(1_000_000), day(14)),
    dir('Archive', [file('pilot forecasting 2025.md', 'pilot forecasting old', day(1)), dir('Deep', [dir('Deeper', [dir('Deepest', [dir('TooDeep', [file('pilot-too-deep.md', 'pilot forecasting', day(2))])])])])]),
  ])
  const docs = plain(await L.readFolder(tree, 'A board update on the forecasting pilot'))
  assert.equal(docs.length, 3); assert.ok(docs.every(d => d.name && d.modified_at.endsWith('Z') && d.text), 'name, date, text')
  const names = docs.map(d => d.name)
  for (const bad of ['pilot.pdf', 'photo.png', '.hidden.md', 'huge.txt', 'notes.txt', 'pilot-too-deep.md']) assert.ok(!names.includes(bad), `${bad} is not sent`)
  assert.ok(names.includes('Forecast pilot results.md') && names.includes('Q3 forecasting pilot.csv'))
  assert.ok(docs.find(d => d.name === 'Forecast pilot results.md').text.startsWith('The pilot cut'))
  const w = plain(await L.readFolder(dir('W', [file('board.docx', Buffer.from(zip('word/document.xml', XML)), day(9))]), 'forecast pilot results')); assert.match(w[0].text, /Error fell from 24% to 15% & stock-outs dropped/, 'a docx is read')
  assert.deepEqual(plain(await L.readFolder(tree, 'the and of')), [], 'no usable word: nothing is sent'); assert.deepEqual(plain(await L.readFolder(dir('E', []), 'forecasting pilot')), []); assert.deepEqual(plain(await L.readFolder(dir('U', [file('x.md', 'weather', day(1))]), 'forecasting pilot')), [])
  const broken = { kind: 'file', name: 'forecast.docx', getFile: async () => { throw new Error('denied') } }
  assert.deepEqual(plain(await L.readFolder(dir('B', [broken, file('forecast.md', 'forecast pilot', day(1))]), 'forecast pilot')).map(d => d.name), ['forecast.md'], 'an unreadable file is skipped')
})
await t('the send step: a button\'s send and a missing folder leave the options untouched; the brief is kept for later typed messages; nothing throws', async () => {
  const w = createWorld({ env: ON }); const local = w.load('lib/knowledge-local.ts'), lib = w.load(LIB) // no window here: no folder
  const opts = { webSearch: true }
  assert.equal(await local.withKnowledgeLocalDocs('a brief', opts, 'S1'), opts, 'no folder: the very same options')
  assert.equal(await local.withKnowledgeLocalDocs('Yes, build it', { actionValue: 'accept_plan' }, 'S1').then(o => o.localDocs), undefined)
  assert.equal(await local.withKnowledgeLocalDocs('   ', opts, 'S1'), opts); assert.equal(await local.withKnowledgeLocalDocs('x', opts, null), opts); assert.equal(await local.withKnowledgeLocalDocs('x', undefined, 'S1'), undefined)
  assert.equal(local.localFolderSupported(), false); assert.equal(await local.getLocalFolder(), null); assert.equal(await local.chooseLocalFolder(), null); assert.equal(await local.topLocalDocs('forecast pilot'), null)
  await local.setLocalFolderPaused(true); await local.forgetLocalFolder() // no folder: nothing to do, nothing thrown
  assert.deepEqual(plain(lib.knowledgeMessageFields(opts, 'S1')), {})
})
await t('nothing leaves the browser from here but the message: no network, no storage but the folder handle, no log, no process.env', () => {
  const src = ts.transpileModule(read('lib/knowledge-local.ts'), { compilerOptions: { removeComments: true, target: ts.ScriptTarget.ESNext } }).outputText
  for (const bad of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /localStorage/, /sessionStorage/, /document\.cookie/, /console\./, /process\.env/, /\.createWritable|getFileHandle|getDirectoryHandle|removeEntry|\.write\(/]) assert.doesNotMatch(src, bad, String(bad))
  assert.equal((src.match(/indexedDB\.open/g) || []).length, 1, 'one database')
  assert.match(src, /mode: 'read'/); assert.doesNotMatch(src, /mode: 'readwrite'/)
})

// ================================================ 7. the Drive picker gate
const passthrough = ({ children }) => React.createElement(React.Fragment, null, children)
const uiStubs = {
  '@/components/ui/dropdown-menu': { DropdownMenu: passthrough, DropdownMenuTrigger: passthrough, DropdownMenuContent: ({ children, ...p }) => React.createElement('div', { role: 'menu', 'data-gdrive-menu': p['data-gdrive-menu'] }, children), DropdownMenuItem: ({ children, onSelect, ...p }) => React.createElement('div', { role: 'menuitem', ...p }, children) },
  '@/components/ui/dialog': { Dialog: ({ open, children }) => (open ? React.createElement('div', { 'data-dialog': 'open' }, children) : null), DialogContent: ({ children }) => React.createElement('section', null, children), DialogDescription: passthrough, DialogFooter: passthrough, DialogHeader: passthrough, DialogTitle: passthrough },
  './studio-composer-hint': { StudioComposerHint: passthrough },
}
const composer = env => createWorld({ env, stubs: uiStubs }).load('components/builder/gdrive-composer.tsx')
const gApi = (over = {}) => ({ chips: [], notices: [], busy: false, connectOpen: false, startHref: '/x', addFromDrive() {}, connect() {}, cancelConnect() {}, removeChip() {}, dismissNotice() {}, ...over })
const menuProps = (over = {}) => ({ studio: true, uploadEnabled: true, uploadDisabled: false, busy: false, onUpload() {}, onAddFromDrive() {}, ...over })
await t('picker gate: on, the attach menu has Upload and no Drive item (no uploads: no menu at all) and the connect prompt never opens; off, both are there', () => {
  const on = composer(ON), off = composer({})
  const m = html(React.createElement(on.GdriveAttachMenu, menuProps()))
  assert.match(m, /data-gdrive-menu-item="upload"/); assert.ok(!m.includes('data-gdrive-menu-item="drive"') && !m.includes('Add from Google Drive'))
  assert.equal(html(React.createElement(on.GdriveAttachMenu, menuProps({ uploadEnabled: false }))), '')
  assert.ok(html(React.createElement(on.GdriveChipsBar, { gdrive: gApi({ connectOpen: true }) })) === '', 'the connect prompt does not open')
  const o = html(React.createElement(off.GdriveAttachMenu, menuProps())); assert.match(o, /data-gdrive-menu-item="drive"/); assert.match(o, /Add from Google Drive/)
  assert.match(html(React.createElement(off.GdriveChipsBar, { gdrive: gApi({ connectOpen: true }) })), /Connect Google Drive/)
  assert.match(html(React.createElement(composer({ NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH: 'true' }).GdriveAttachMenu, menuProps())), /Add from Google Drive/, 'the switch alone (no shell) hides nothing')
  // chips already linked in a chat stay visible and removable
  assert.match(html(React.createElement(on.GdriveChipsBar, { gdrive: gApi({ chips: [{ id: 'a', title: 'Q3 plan.gdoc', state: 'linked' }] }) })), /Q3 plan\.gdoc/)
})

// ================================================ 8. flag-off identity
const own = text => text.split('\n').filter(l => l.includes(MARK))
const unmark = text => text.split('\n').filter(l => !l.includes(MARK)).join('\n')
if (haveBase) {
  await t('pure insertions: strip the marked lines and the hook and the chat input are the base, byte for byte; no base line is rewritten', () => {
    for (const rel of ['hooks/use-deckster-websocket-v2.ts', 'components/builder/chat-input.tsx']) {
      assert.equal(unmark(headText(rel)), baseText(rel), rel)
      assert.ok(own(headText(rel)).length >= 3, rel)
    }
  })
  await t('gdrive composer: its four marked changes are the only differences from the base, and with the switch off it renders what the base renders', () => {
    const rel = 'components/builder/gdrive-composer.tsx'
    const head = headText(rel), base = baseText(rel)
    const gone = base.split('\n').filter(l => !head.split('\n').includes(l)), added = head.split('\n').filter(l => !base.split('\n').includes(l))
    assert.ok(added.every(l => l.includes(MARK) || /DropdownMenuItem|DriveIcon|^\s*\)\}$/.test(l)), `unmarked additions: ${added.filter(l => !l.includes(MARK)).join(' | ')}`)
    assert.equal(gone.length, 4, 'three lines of the Drive item (now wrapped) and the dialog\'s opening line'); assert.ok(gone.every(l => /DropdownMenuItem|DriveIcon|<Dialog open/.test(l)))
    const baseWorld = createWorld({ env: ON, stubs: uiStubs, overrides: { [rel]: base } }).load(rel), headOff = composer({})
    for (const props of [menuProps(), menuProps({ studio: false, uploadEnabled: false }), menuProps({ busy: true, uploadDisabled: true })]) assert.equal(html(React.createElement(headOff.GdriveAttachMenu, props)), html(React.createElement(baseWorld.GdriveAttachMenu, props)))
    for (const api of [gApi(), gApi({ connectOpen: true }), gApi({ chips: [{ id: 'a', title: 'Q3', state: 'linked' }, { id: 'b', title: 'Big', state: 'error', errorKind: 'too_large', message: 'too large' }], notices: [{ id: 'n', tone: 'warn', text: 'x', action: 'reconnect' }] })]) assert.equal(html(React.createElement(headOff.GdriveChipsBar, { gdrive: api })), html(React.createElement(baseWorld.GdriveChipsBar, { gdrive: api })))
  })
  await t('studio.tsx: every design screen (KN-9 to KN-17) renders the same markup as the base', () => {
    const rel = 'components/studio-sections-v2/knowledge/studio.tsx'
    const h = createWorld({ env: {} }), b = createWorld({ env: {}, overrides: { [rel]: baseText(rel) } })
    const fx = h.load('components/studio-sections-v2/knowledge/preview-fixtures.ts')
    const studio = fx.SCREENS.filter(s => s.studio); assert.equal(studio.length, 8, 'KN-9 to 15 and KN-17')
    for (const s of studio) for (const dark of [false, true]) {
      const hs = html(React.createElement(h.load(rel).Sv2StudioMomentFrame, { ...s.studio, dark })), bs = html(React.createElement(b.load(rel).Sv2StudioMomentFrame, { ...s.studio, dark }))
      assert.equal(hs, bs, `${s.k} dark=${dark}`)
    }
  })
  await t('the page\'s own files: nothing else changed (every changed file is on the list)', () => {
    const changed = git('diff', '--name-only', `${BASE}...${ownHead ?? 'HEAD'}`).split('\n').filter(Boolean)
    const allowed = new Set(['hooks/use-deckster-websocket-v2.ts', 'components/builder/chat-input.tsx', 'components/builder/gdrive-composer.tsx', 'components/builder/studio-knowledge-search.tsx', 'components/studio-sections-v2/knowledge/studio.tsx', 'components/studio-sections-v2/knowledge/knowledge.css',
      'lib/studio-knowledge-search.ts', 'lib/knowledge-local.ts', 'scripts/test-studio-knowledge-search.mjs', 'scripts/test-studio-sv2-knowledge.mjs', 'package.json',
      'scripts/studio-knowledge-search-strip.mjs', 'scripts/studio-later-changes.mjs', 'scripts/test-studio-connectors-gdrive-composer.mjs', 'scripts/test-studio-researcher-owner-proof.mjs', 'scripts/test-studio-call-painted-boxes.mjs'])
    assert.deepEqual(changed.filter(f => !allowed.has(f)), [])
  })
} else skip('flag-off identity against the base')

// ================================================ 9. wiring (source level)
await t('hook: one frame case ahead of the allowlist, one await before a typed send, one spread in the message, one session reset; every added line carries the marker and the flag', () => {
  const src = read('hooks/use-deckster-websocket-v2.ts'), lines = own(src)
  assert.equal(lines.length, 7, lines.map(l => l.slice(0, 70)).join('\n'))
  const caseAt = src.indexOf("(parsedMessage.type as unknown) === 'knowledge_search'"), allow = src.indexOf('if (!isKnownDirectorMessageType(parsedMessage.type))'), reducer = src.indexOf('setStateWithCache(prev =>')
  assert.ok(caseAt > 0 && caseAt < allow && allow < reducer, 'the frame goes to the store before the allowlist and the reducer')
  assert.match(src, /if \(STUDIO_KNOWLEDGE_SEARCH_ON && \(parsedMessage\.type as unknown\) === 'knowledge_search'\) \{ if \(isCurrentSocket\(\)\) knowledgeSearchFrame\(parsedMessage, socketSessionId\); return \}/)
  assert.match(src, /const sendMessageWhenConnected = useCallback\(async \([\s\S]{0,1400}?if \(!origin\.active \|\| !origin\.userId \|\| !isCurrentTurn\(\)\) return false;\n    if \(STUDIO_KNOWLEDGE_SEARCH_ON\) options = await \(await import\('@\/lib\/knowledge-local'\)\)\.withKnowledgeLocalDocs\(text, options, origin\.sessionId\);/)
  assert.match(src, /\.\.\.linkedItemIdsField\(options\?\.linkedItemIds\),\n\s+\.\.\.\(STUDIO_KNOWLEDGE_SEARCH_ON \? knowledgeMessageFields\(options, sessionIdRef\.current\) : \{\}\),/)
  assert.match(src, /sessionIdRef\.current = nextSessionId;\n    if \(STUDIO_KNOWLEDGE_SEARCH_ON\) knowledgeSearchSession\(nextSessionId\);/)
  for (const l of lines) assert.ok(/STUDIO_KNOWLEDGE_SEARCH_ON|LocalDoc/.test(l), l.slice(0, 80))
  assert.equal((src.match(/knowledge_search/g) || []).length, 1, 'the frame type is named once')
  assert.ok(!/process\.env\.NEXT_PUBLIC_STUDIO_KNOWLEDGE_SEARCH/.test(src), 'the hook reads the flag only through the lib')
})
await t('chat input: the card is loaded only with the switch on, and sits above the composer box', () => {
  const src = read('components/builder/chat-input.tsx')
  assert.match(src, /const StudioKnowledgeSearch = STUDIO_KNOWLEDGE_SEARCH_ON \? dynamic\(\(\) => import\('\.\/studio-knowledge-search'\), \{ ssr: false \}\) : null/)
  assert.ok(src.indexOf('<StudioKnowledgeSearch />') > 0 && src.indexOf('<StudioKnowledgeSearch />') < src.indexOf('<form onSubmit={guardedSubmit}>'))
  assert.equal((src.match(/studio-knowledge-search/g) || []).length, 2)
})
await t('the section\'s files: no env read, no URL, no request, no chat-library import of the moment', () => {
  for (const rel of ['components/studio-sections-v2/knowledge/studio.tsx', 'components/builder/studio-knowledge-search.tsx']) {
    const s = ts.transpileModule(read(rel), { compilerOptions: { removeComments: true, target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.Preserve } }).outputText
    assert.doesNotMatch(s, /https?:\/\//, rel); assert.doesNotMatch(s, /process\.env/, rel); assert.doesNotMatch(s, /\bfetch\s*\(/, rel)
  }
  assert.doesNotMatch(read('components/studio-sections-v2/knowledge/studio.tsx'), /studio-knowledge-search/, 'the section file does not import the lib')
  const css = read('components/studio-sections-v2/knowledge/knowledge.css'); for (const m of css.matchAll(/(?:^|\})\s*(\.sv2-knowledge\.kn-live[^{]*)\{/gm)) assert.ok(m[1].trim().startsWith('.sv2-knowledge'))
})
await t('package.json has the test entry', () => { assert.equal(JSON.parse(read('package.json')).scripts['test:studio-knowledge-search'], 'node scripts/test-studio-knowledge-search.mjs') })

console.log(`\n${passed} checks passed`)
