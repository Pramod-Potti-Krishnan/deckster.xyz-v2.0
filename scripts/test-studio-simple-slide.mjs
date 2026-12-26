// DECK-1 (26 Dec 2026; CHIEF CA2-1309.6, CA2-1312.4, CA2-1314.3): proof of NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED (the string "true", default off, build-time).
// Studio tells the person that a slide came out simpler than planned and lets them rebuild it once:
//   lib/studio-simple-slide.ts (the wire names, the words, Director's list, the per-tab store, where the card stands), components/builder/chat-v2/studio-simple-slide-card.tsx (the card),
//   components/studio-simple-slide-mark.tsx + components/studio-simple-slide.css (the strip's mark), marked lines in hooks/use-deckster-websocket-v2.ts, components/builder/chat-v2/studio-chat-v2-thread.tsx
//   and components/slide-thumbnail-strip.tsx, the .env.example block.
//
//   A. The module: the switch (every spelling but "true" is off), the wire names, the words (the design reviewer's three sentences word for word), Director's list (broken entries left out), the frame.
//   B. The store, outcome by outcome: rebuilding, exchanged (the new slide_id, the mark goes), not_better, failed (the button stays), unclear, edited (asked; only a yes sends again, with person_said_yes),
//      gone (quietly), one exchange at a time, one free try (tried), a send that could not go, another deck. CHIEF CA2-1328: (a) 180 s with no answer, (b) a reconnect keeps
//      "rebuilding", (c) an answer lands by old_slide_id alone, (d) the strip's live numbers and the heading once rebuilt, the answer's own list; request_id on every send.
//   C. The REAL socket hook (base and this tree, on the harness's fake socket): off, every spelling: the same bytes on the socket and the same state as uat with the list, the answer and a reconnect sent
//      by Director, the store never fed, nothing to send with. On: the list is read and the frames carry on (state as uat's), the answer stops at the hook, the button's frame byte for byte, only on the
//      card's own session's live socket.
//   D. The REAL chat thread: off (store fed or not) and on with no list: the base's markup byte for byte. On: one card, after Maya's reply that reported the deck ready (the frame that brought the list,
//      else the last deck-ready row, else her last row), before the person's next message; nothing else moves.
//   E. The card, state by state, and its buttons pressed in the harness's React host; (e) the question read out (role alert) and keyboard focus with a stand-in document.
//   F. The REAL slide strip: off and on with nothing listed: the base's markup; on: the mark on that slide only, its label for screen readers, gone once rebuilt; none without the Studio shell or a slide id.
//   G. The sources: every marked line is an insertion that carries the marker, stripping gives uat's files byte for byte, .env.example, the registry, the stylesheet, no address or key.
//   H. MUTANTS: every one must be caught.
//
//   node scripts/test-studio-simple-slide.mjs        Offline: no network, no browser, no server; git is read for the base's files only.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import dns from 'node:dns'
import path from 'node:path'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { installHostNetworkGuard, createEnvironment } from './studio-chat-harness/fake-env.mjs'
import { BASE_ENV } from './studio-chat-harness/profiles.mjs'
import * as strip from './studio-simple-slide-strip.mjs'
// Joined with Studio high levels light only (DECK-1): its lines (and its registry, package.json and .env.example lines) come out of every file this proof reads, so each check below sees the file as this change left it. Absent when this change stands alone.
const HIGH_STRIP = await import('./studio-high-light-only-strip.mjs').catch(() => null)
const peelHigh = (rel, text) => (HIGH_STRIP ? HIGH_STRIP.stripHighLightOnlyOwn(rel, text) : text)

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(root, 'package.json'))
installHostNetworkGuard(net, dns)
let checks = 0
let announce = true // false while the mutants run
const ok = (condition, message) => { checks++; assert.ok(condition, message) }
const eq = (actual, expected, message) => { checks++; assert.deepEqual(actual, expected, message) }
const overlay = {} // the mutants put a changed text here
const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : peelHigh(rel, fs.readFileSync(path.join(root, rel), 'utf8')))
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const { createModuleLoader } = await import('./studio-chat-harness/module-loader.mjs')
const { Root, hostNodes, toElements } = await import('./studio-chat-harness/mini-react.mjs')
const plain = value => JSON.parse(JSON.stringify(value === undefined ? null : value))

const LIB = 'lib/studio-simple-slide.ts'
const CARD = 'components/builder/chat-v2/studio-simple-slide-card.tsx'
const MARK = 'components/studio-simple-slide-mark.tsx'
const CSS = 'components/studio-simple-slide.css'
const WS = 'hooks/use-deckster-websocket-v2.ts'
const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const STRIP = 'components/slide-thumbnail-strip.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const FLAG = 'NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED'
const ON = { [FLAG]: 'true' }
const SPELLINGS = [['unset', {}], ['false', { [FLAG]: 'false' }], ['TRUE', { [FLAG]: 'TRUE' }], ['1', { [FLAG]: '1' }], [' true', { [FLAG]: ' true' }], ['yes', { [FLAG]: 'yes' }], ['empty', { [FLAG]: '' }]]
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
const hasBase = (() => { try { git('cat-file', '-e', `${strip.SIMPLE_SLIDE_BASE_COMMIT}^{commit}`); return true } catch { return false } })()
const baseFile = rel => git('show', `${strip.SIMPLE_SLIDE_BASE_COMMIT}:${rel}`)
if (!hasBase && announce) console.log(`SKIP the base comparisons: ${strip.SIMPLE_SLIDE_BASE_COMMIT} is not in this clone`)

function compile(text, fileName) {
  const out = ts.transpileModule(text, { fileName, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } })
  const errors = (out.diagnostics ?? []).filter(item => item.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw new Error(`${fileName} does not transpile: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  return out.outputText
}
// The module is import-free: a bare function scope, a fake process, nothing to require.
function loadLib(env = ON, text = read(LIB)) {
  const module = { exports: {} }
  new Function('module', 'exports', 'require', 'process', compile(text, LIB))(module, module.exports, () => { throw new Error('the module must stay import-free') }, { env })
  return module.exports
}
// App files with their real imports, transpiled on require (repo files from disk or `texts`, packages from node_modules), the given env as process.env.
function createWorld({ env = {}, texts = {}, stubs = {} } = {}) {
  const cache = new Map()
  const exists = rel => rel in texts || (fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isFile())
  const resolve = (spec, fromRel) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) if (exists(base + ext) && /\.tsx?$/.test(base + ext)) return base + ext
    throw new Error(`unresolved ${spec} from ${fromRel}`)
  }
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const require = spec => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(spec, rel))
      return nodeRequire(spec)
    }
    new Function('module', 'exports', 'require', 'process', compile(rel in texts ? texts[rel] : read(rel), rel))(module, module.exports, require, { env })
    return module.exports
  }
  return { load }
}

// ============================================================================================================================================
// A. The module
// ============================================================================================================================================
const WORDS = {
  notBetter: "The new one wasn't better, so your slide stays.",
  failed: "This slide couldn't be rebuilt. Your slide stays as it was.",
  unclear: 'This takes longer than usual. Your slide stays as it was.',
}
function moduleSuite(text = read(LIB)) {
  for (const [name, env] of SPELLINGS) eq(loadLib(env, text).STUDIO_SIMPLE_SLIDE_ENABLED, false, `switch off: ${name}`)
  const L = loadLib(ON, text)
  eq(L.STUDIO_SIMPLE_SLIDE_ENABLED, true, 'switch on: the string "true"')
  eq(plain(L.SIMPLE_SLIDE_WIRE), { request: 'rebuild_simple_slide', answer: 'rebuild_simple_slide_result', list: 'simple_slides', yes: 'person_said_yes', requestId: 'request_id', oldSlideId: 'old_slide_id' }, "the wire names (the contract's, CHIEF CA2-1328)")
  eq([...L.SIMPLE_SLIDE_OUTCOMES], ['exchanged', 'not_better', 'failed', 'edited', 'gone', 'unclear'], "Director's outcomes, the contract's table")
  const W = L.SIMPLE_SLIDE_WORDS
  eq([W.one(6), W.several([3, 6]), W.several([2, 3, 6]), W.row(3), W.rebuild, W.rebuildLabel(6), W.rebuilding, W.rebuilt, W.editedAsk, W.editedYes, W.editedNo, W.notSent, W.mark, W.markLabel(6)],
    ['Slide 6 is simpler than planned.', 'Slides 3 and 6 are simpler than planned.', 'Slides 2, 3 and 6 are simpler than planned.', 'Slide 3', 'Rebuild this slide', 'Rebuild slide 6', 'Rebuilding…', 'Rebuilt.',
      'You have changed this slide. Rebuild it anyway?', 'Rebuild anyway', 'Keep my slide', 'Not sent. Try again.', 'Simpler', 'Slide 6 is simpler than planned.'], 'the words')
  eq([W.notBetter, W.failed, W.unclear], [WORDS.notBetter, WORDS.failed, WORDS.unclear], "the design reviewer's three sentences, word for word")
  eq([W.rebuiltOne(6), W.rebuiltSeveral([3, 6])], ['Slide 6 was rebuilt.', 'Slides 3 and 6 were rebuilt.'], 'the heading once rebuilt')
  eq([L.simpleSlideNoteWords('not_better'), L.simpleSlideNoteWords('failed'), L.simpleSlideNoteWords('unclear')], [WORDS.notBetter, WORDS.failed, WORDS.unclear], 'each note its own sentence')
  ok(!WORDS.failed.includes("wasn't better") && !WORDS.unclear.includes("wasn't better"), "only not_better says the new one wasn't better")
  // Director's list
  for (const absent of [undefined, null, 'x', 3, {}, { 0: { n: 1, slide_id: 'a', tried: false } }]) eq(L.simpleSlidesOf(absent), null, `no list: ${JSON.stringify(absent)} (nothing changes)`)
  eq(plain(L.simpleSlidesOf([])), [], 'an empty list is a list')
  const broken = [null, 1, 'x', [], { n: 0, slide_id: 'a', tried: false }, { n: 1.5, slide_id: 'a', tried: false }, { n: '3', slide_id: 'a', tried: false }, { n: -2, slide_id: 'a', tried: false },
    { n: 2, tried: false }, { n: 2, slide_id: '', tried: false }, { n: 2, slide_id: '   ', tried: false }, { n: 2, slide_id: 7, tried: false }, { n: 2, slide_id: 'a' }, { n: 2, slide_id: 'a', tried: 'no' },
    { n: 2, slide_id: 'a', tried: 0 }, { n: 2, slide_id: 'x'.repeat(201), tried: false }]
  eq(plain(L.simpleSlidesOf([...broken, { n: 6, slide_id: 's6', tried: false, extra: 1 }])), [{ n: 6, slideId: 's6', tried: false }], 'broken entries are left out, a good one kept (an extra field ignored)')
  eq(plain(L.simpleSlidesOf([{ n: 6, slide_id: 's6', tried: true }, { n: 3, slide_id: 's3', tried: false }, { n: 9, slide_id: 's3', tried: false }, { n: 6, slide_id: 's-other', tried: false }])),
    [{ n: 3, slideId: 's3', tried: false }, { n: 6, slideId: 's6', tried: true }], 'by place; an id or a place named twice keeps its first entry')
  eq(L.simpleSlidesOf(Array.from({ length: 250 }, (_, i) => ({ n: i + 1, slide_id: `s${i + 1}`, tried: false }))).length, 200, 'at most 200 entries are read')
  eq(plain(L.rebuildSimpleSlideFrame({ presentation_id: 'p1', slide_id: 's6', request_id: 'r1' })), { type: 'rebuild_simple_slide', data: { presentation_id: 'p1', slide_id: 's6', request_id: 'r1' } }, 'the button frame')
  eq(plain(L.rebuildSimpleSlideFrame({ presentation_id: 'p1', slide_id: 's6', request_id: 'r2', person_said_yes: true })), { type: 'rebuild_simple_slide', data: { presentation_id: 'p1', slide_id: 's6', request_id: 'r2', person_said_yes: true } }, 'the frame after the person\'s yes')
  eq(JSON.stringify(L.rebuildSimpleSlideFrame({ presentation_id: 'p1', slide_id: 's6', request_id: 'r1' })), '{"type":"rebuild_simple_slide","data":{"presentation_id":"p1","slide_id":"s6","request_id":"r1"}}', 'the frame byte for byte')
  // the heading (from the live rows) and where keyboard focus goes
  const at = (n, state) => ({ n, slideId: `s${n}`, tried: false, state, note: null, unsent: false })
  eq(L.simpleSlideHeading([at(6, 'idle')]), 'Slide 6 is simpler than planned.', 'heading: one slide')
  eq(L.simpleSlideHeading([at(6, 'rebuilding')]), 'Slide 6 is simpler than planned.', 'heading: rebuilding, still simpler')
  eq(L.simpleSlideHeading([at(6, 'rebuilt')]), 'Slide 6 was rebuilt.', 'heading: rebuilt, "simpler than planned" goes (CHIEF CA2-1328.2d)')
  eq(L.simpleSlideHeading([at(3, 'idle'), at(6, 'ask')]), 'Slides 3 and 6 are simpler than planned.', 'heading: two slides')
  eq(L.simpleSlideHeading([at(3, 'rebuilt'), at(6, 'idle')]), 'Slide 6 is simpler than planned.', 'heading: one of two rebuilt: only the other is named')
  eq(L.simpleSlideHeading([at(3, 'rebuilt'), at(6, 'rebuilt')]), 'Slides 3 and 6 were rebuilt.', 'heading: all rebuilt')
  const states = ['idle', 'rebuilding', 'rebuilt', 'ask']
  eq(states.flatMap(was => states.map(now => [was, now, L.simpleSlideFocusTo(was, now)])).filter(([, , to]) => to !== null), [['idle', 'ask', 'no'], ['rebuilding', 'ask', 'no'], ['rebuilt', 'ask', 'no'], ['ask', 'idle', 'rebuild']],
    'focus: to "Keep my slide" when asked, back to the button after it; nowhere else (CHIEF CA2-1328.2e)')
  // where the card stands
  const r = (user, ready, drawn, anchor = false) => ({ user, ready, drawn, anchor })
  eq(L.simpleSlideCardAt([]), -1, 'an empty thread: nowhere')
  eq(L.simpleSlideCardAt([r(true, false, true)]), -1, 'only the person\'s rows: nowhere (the mark is all there is)')
  eq(L.simpleSlideCardAt([r(true, false, true), r(false, true, false), r(false, false, true), r(false, false, true), r(true, false, true), r(false, false, true)]), 3, 'after Maya\'s reply that holds the deck-ready row, before the person\'s next message')
  eq(L.simpleSlideCardAt([r(false, true, false), r(false, false, false)]), 0, 'a deck-ready row drawn as nothing, nothing after: at that row')
  eq(L.simpleSlideCardAt([r(false, true, true, true), r(false, false, true), r(true, false, true), r(false, true, true)]), 1, 'the frame that brought the list wins over a later deck-ready row')
  eq(L.simpleSlideCardAt([r(false, true, true), r(true, false, true), r(false, true, true), r(false, false, false)]), 2, 'no anchor: the last deck-ready row')
  eq(L.simpleSlideCardAt([r(true, false, true), r(false, false, true), r(false, false, false), r(true, false, true)]), 1, 'no deck-ready row: Maya\'s last drawn row')
  eq(plain(L.simpleSlideThreadRow({ type: 'presentation_url', message_id: 'm1' }, true, 'm1')), { user: false, ready: true, anchor: true, drawn: true }, 'a deck-ready frame, the anchor')
  eq(plain(L.simpleSlideThreadRow({ type: 'combined_strawman', message_id: 'combined_x', presentationUrl: { message_id: 'm1' } }, false, 'm1')), { user: false, ready: true, anchor: true, drawn: false }, 'the outline\'s combined row carries its deck-ready frame')
  eq(plain(L.simpleSlideThreadRow({ type: 'combined_strawman', message_id: 'combined_x' }, true, null)), { user: false, ready: false, anchor: false, drawn: true }, 'a combined row with no deck-ready frame')
  eq(plain(L.simpleSlideThreadRow({ messageType: 'user', id: 'u' }, true, 'm1')), { user: true, ready: false, anchor: false, drawn: true }, 'the person\'s row')
  eq(plain(L.simpleSlideThreadRow(null, false, null)), { user: false, ready: false, anchor: false, drawn: false }, 'not a row')
}

// ============================================================================================================================================
// B. The store
// ============================================================================================================================================
const SID = 'sess-simple-1'
const LIST = [{ n: 6, slide_id: 's6', tried: false }]
const LIST2 = [{ n: 3, slide_id: 's3', tried: false }, { n: 6, slide_id: 's6', tried: false }]
const closing = (list, extra = {}) => ({ url: 'https://layout.example.invalid/p/p1', presentation_id: 'p1', slide_count: 8, message: 'Your presentation is ready!', simple_slides: list, ...extra })
/** A clock for the store's 180-second watch (the store takes its timers as options). */
function fakeTimers() {
  let now = 0, next = 1
  const pending = new Map()
  return {
    set: (run, ms) => { const id = next++; pending.set(id, { at: now + ms, run }); return id },
    clear: id => { pending.delete(id) },
    advance(ms) { now += ms; for (const [id, timer] of [...pending].sort((a, b) => a[1].at - b[1].at)) if (timer.at <= now && pending.has(id)) { pending.delete(id); timer.run() } },
    count: () => pending.size,
  }
}
function storeWith(L, list = LIST, sends = [], timers = fakeTimers()) {
  let requests = 0
  const store = L.createSimpleSlideStore({ setTimer: timers.set, clearTimer: timers.clear, newRequestId: () => `req-${++requests}` })
  store.bus.send = (sessionId, data) => { sends.push([sessionId, plain(data)]); return true }
  store.listed(SID, 'closing', closing(list), 'msg_ready')
  return store
}
/** Director's answer: old_slide_id in every one (the contract, CHIEF CA2-1328). */
const answer = (outcome, oldId, extra = {}) => ({ presentation_id: 'p1', outcome, old_slide_id: oldId, slide_id: oldId, request_id: 'req-x', message: 'Words Studio does not show.', ...extra })
const rowsOf = store => plain(store.get(SID)?.rows ?? null)
function storeSuite(text = read(LIB)) {
  const L = loadLib(ON, text)
  // the list
  let store = storeWith(L)
  eq(plain(store.get(SID)), { presentationId: 'p1', anchorId: 'msg_ready', rows: [{ n: 6, slideId: 's6', tried: false, state: 'idle', note: null, unsent: false }] }, 'the closing frame: the deck, where the card stands, the row')
  ok(store.marked('s6') && !store.marked('s3') && !store.marked('') && !store.marked(null), 'the strip: slide s6 is marked, no other')
  ok(L.simpleSlideCanRebuild(store.get(SID).rows[0]), 'a listed slide not tried: the button')
  store.listed(SID, 'closing', { presentation_id: 'p1', url: 'x' }, 'msg_later')
  eq(store.get(SID).anchorId, 'msg_ready', 'a frame with no list changes nothing')
  store.listed(SID, 'closing', { presentation_id: 'p1', simple_slides: 'broken' }, 'msg_later')
  eq(store.get(SID).rows.length, 1, 'a list that is not a list changes nothing')
  store.listed(SID, 'closing', { presentation_id: 'p2' }, 'msg_other_deck')
  eq(store.get(SID), null, 'a frame about another deck with no list: what was shown for the old deck goes')
  store = storeWith(L, LIST2)
  store.listed(SID, 'closing', closing([]), 'msg_ready2')
  eq(store.get(SID), null, 'an empty list: nothing shown')
  store = storeWith(L, LIST2)
  store.listed('', 'closing', closing(LIST), 'm'); store.listed(null, 'closing', closing(LIST), 'm')
  eq(store.get(''), null, 'no session: nothing kept')
  eq(store.get('another'), null, 'another session: nothing')
  let emitted = 0; const off = store.subscribe(() => emitted++)
  store.listed(SID, 'reconnect', { presentation_id: 'p1', simple_slides: LIST2 })
  ok(emitted === 1, 'listeners hear a change'); off()
  // press
  const sends = []
  store = storeWith(L, LIST2, sends)
  ok(store.press(SID, 's6') === true, 'the button sends')
  eq(sends, [[SID, { presentation_id: 'p1', slide_id: 's6', request_id: 'req-1' }]], 'with the deck, the slide id and its own request_id, nothing else')
  eq(rowsOf(store).map(row => row.state), ['idle', 'rebuilding'], 'that row is rebuilding')
  ok(store.press(SID, 's3') === false && sends.length === 1, 'one exchange per deck at a time: no second send while one runs')
  ok(store.press(SID, 's6') === false && sends.length === 1, 'no second send for the slide being rebuilt')
  ok(store.marked('s6'), 'the mark stays while rebuilding')
  // exchanged
  store.answered(SID, answer('exchanged', 's6', { slide_id: 's6-new', n: 6 }))
  eq(rowsOf(store)[1], { n: 6, slideId: 's6-new', tried: true, state: 'rebuilt', note: null, unsent: false }, 'exchanged: rebuilt, the new slide_id is kept')
  ok(!store.marked('s6') && !store.marked('s6-new'), 'exchanged: the mark goes (old and new id)')
  ok(store.press(SID, 's6-new') === false, 'a rebuilt slide has no button')
  ok(store.press(SID, 's3') === true && sends.at(-1)[1].slide_id === 's3' && sends.at(-1)[1].request_id === 'req-2', 'the other slide can go now, with a request_id of its own')
  // not_better
  store.answered(SID, answer('not_better', 's3', { n: 3 }))
  eq(rowsOf(store)[0], { n: 3, slideId: 's3', tried: true, state: 'idle', note: 'not_better', unsent: false }, 'not_better: the old slide stays, its note, the try used')
  ok(store.marked('s3') && !L.simpleSlideCanRebuild(store.get(SID).rows[0]), 'not_better: still marked, no button')
  // failed: the button stays
  store = storeWith(L, LIST, sends)
  store.press(SID, 's6')
  store.answered(SID, answer('failed', 's6', { n: 6 }))
  eq(rowsOf(store)[0], { n: 6, slideId: 's6', tried: false, state: 'idle', note: 'failed', unsent: false }, 'failed: the old slide stays, its own note, the free try NOT used')
  ok(L.simpleSlideCanRebuild(store.get(SID).rows[0]) && store.marked('s6'), 'failed: the button stays, the mark too')
  ok(store.press(SID, 's6') === true && rowsOf(store)[0].note === null && rowsOf(store)[0].state === 'rebuilding', 'failed, pressed again: sent, the note goes')
  // unclear
  store.answered(SID, answer('unclear', 's6', { n: 6 }))
  eq(rowsOf(store)[0], { n: 6, slideId: 's6', tried: true, state: 'idle', note: 'unclear', unsent: false }, 'unclear: the old slide stays, its own note, no button (Director may still finish)')
  store.answered(SID, answer('exchanged', 's6', { slide_id: 's6-late', n: 6 }))
  eq(rowsOf(store)[0].state, 'rebuilt', 'after unclear, a later exchanged answer still lands (by old_slide_id)')
  // edited: asked, only a yes sends again
  sends.length = 0
  store = storeWith(L, LIST, sends)
  store.press(SID, 's6')
  store.answered(SID, answer('edited', 's6', { n: 6 }))
  eq(rowsOf(store)[0].state, 'ask', 'edited: the person is asked')
  ok(store.press(SID, 's6') === false && sends.length === 1, 'edited: the plain button does not send again')
  eq(store.confirm(SID, 's6', false), false, 'no: nothing is sent')
  eq([rowsOf(store)[0].state, sends.length], ['idle', 1], 'no: the slide stays as it is, the button comes back')
  store.press(SID, 's6'); store.answered(SID, answer('edited', 's6', { n: 6 }))
  ok(store.confirm(SID, 's6', true) === true, 'yes: sent again')
  eq(sends.at(-1), [SID, { presentation_id: 'p1', slide_id: 's6', request_id: 'req-3', person_said_yes: true }], "yes: the same frame with the person's yes and a new request_id")
  eq(rowsOf(store)[0].state, 'rebuilding', 'yes: rebuilding')
  ok(store.confirm(SID, 's6', true) === false, 'a yes without a question sends nothing')
  // gone
  store = storeWith(L, LIST2, sends)
  store.answered(SID, answer('gone', 's3', { n: 3 }))
  eq(rowsOf(store).map(row => row.slideId), ['s6'], 'gone: the row leaves quietly')
  ok(!store.marked('s3'), 'gone: the mark too')
  store.answered(SID, answer('gone', 's6', { n: 6 }))
  eq(store.get(SID), null, 'the last one gone: no card')
  // what an answer must be to land
  store = storeWith(L, LIST2, sends)
  for (const bad of [null, {}, { outcome: 'done', old_slide_id: 's3' }, { outcome: 'EXCHANGED', old_slide_id: 's3' }, { outcome: 'not_better', old_slide_id: 'nope', n: 3 }, { outcome: 'not_better', old_slide_id: 's3', presentation_id: 'p-other' },
    { outcome: 'not_better', slide_id: 's3', n: 3 }, { outcome: 'not_better', n: 3 }, { outcome: 'not_better', old_slide_id: '', slide_id: 's3' }, { outcome: 'not_better', old_slide_id: 3 }]) store.answered(SID, bad)
  store.answered('another', answer('gone', 's3'))
  eq(rowsOf(store).map(row => [row.state, row.note]), [['idle', null], ['idle', null]], 'an unknown outcome, an unknown old_slide_id, another deck, another session, no old_slide_id (never by slide_id or place): nothing changes')
  store.answered(SID, answer('not_better', 's3'))
  eq(rowsOf(store)[0].note, 'not_better', 'a rebuild typed in the chat ("Rebuild slide 3"): Director names old_slide_id, it lands')
  // by old_slide_id alone, never by the try that runs here (CHIEF CA2-1328.2c)
  store = storeWith(L, LIST2, sends)
  store.press(SID, 's3')
  store.answered(SID, { outcome: 'exchanged', old_slide_id: 's6', slide_id: 's6-new', n: 6 })
  eq(rowsOf(store).map(row => [row.slideId, row.state]), [['s3', 'rebuilding'], ['s6-new', 'rebuilt']], 'an exchanged for slide 6 while slide 3 runs here: slide 6 is rebuilt, slide 3 still runs')
  store.answered(SID, { outcome: 'exchanged', slide_id: 's3-new', n: 3 })
  store.answered(SID, { outcome: 'exchanged', old_slide_id: 'unknown', slide_id: 's3-new', n: 3 })
  eq(rowsOf(store)[0].state, 'rebuilding', 'an exchanged with no or an unknown old_slide_id is not given to the running one, nor by place')
  // the fresh list an answer carries
  store = storeWith(L, LIST2, sends)
  store.press(SID, 's3')
  store.answered(SID, answer('failed', 's3', { n: 4, simple_slides: [{ n: 4, slide_id: 's3', tried: true }, { n: 7, slide_id: 's6', tried: false }] }))
  eq(rowsOf(store).map(row => [row.slideId, row.n, row.tried, row.state, row.note]), [['s3', 4, true, 'idle', 'failed'], ['s6', 7, false, 'idle', null]], "the answer's own list: places read fresh, tried (a third failed try is the end) wins")
  ok(!L.simpleSlideCanRebuild(store.get(SID).rows[0]), "... so after Director's last failed try: no button")
  store.press(SID, 's6')
  store.answered(SID, answer('exchanged', 's6', { slide_id: 's6-new', n: 7, simple_slides: [{ n: 4, slide_id: 's3', tried: true }] }))
  eq(rowsOf(store).map(row => [row.slideId, row.state]), [['s3', 'idle'], ['s6-new', 'rebuilt']], 'exchanged with a list that no longer names it: the "Rebuilt." line stays')
  store.answered(SID, { presentation_id: 'p1', simple_slides: [] })
  eq(rowsOf(store).map(row => row.slideId), ['s6-new'], 'an answer with an empty list and no outcome: the list is still read (a rebuilt line stays)')
  // 180 seconds with no answer (CHIEF CA2-1328.2a)
  eq(L.SIMPLE_SLIDE_WAIT_MS, 180000, 'the wait: 180 seconds')
  let timers = fakeTimers()
  store = storeWith(L, LIST2, sends, timers)
  store.press(SID, 's6')
  timers.advance(179999)
  eq(rowsOf(store)[1].state, 'rebuilding', 'no answer for 179.999 s: still rebuilding')
  ok(store.press(SID, 's3') === false, '... and the other buttons wait')
  timers.advance(1)
  eq(rowsOf(store)[1], { n: 6, slideId: 's6', tried: true, state: 'idle', note: 'unclear', unsent: false }, '180 s with no answer: "This takes longer than usual.", no button for that slide (Director may still finish)')
  ok(L.simpleSlideCanRebuild(store.get(SID).rows[0]) && store.press(SID, 's3') === true, '180 s: the other buttons are free again')
  store.answered(SID, answer('exchanged', 's6', { slide_id: 's6-late', n: 6 }))
  eq(rowsOf(store).map(row => [row.slideId, row.state]), [['s3', 'rebuilding'], ['s6-late', 'rebuilt']], 'the late answer still lands, by old_slide_id; the slide running now is untouched')
  timers.advance(180000)
  eq(rowsOf(store)[0].note, 'unclear', 'slide 3 has its own 180 s')
  timers = fakeTimers(); store = storeWith(L, LIST, sends, timers)
  store.press(SID, 's6'); store.answered(SID, answer('failed', 's6'))
  eq(timers.count(), 0, 'an answer in time: the watch stops')
  timers.advance(400000); eq(rowsOf(store)[0].note, 'failed', '... and never says "longer than usual"')
  timers = fakeTimers(); store = storeWith(L, LIST2, sends, timers)
  store.press(SID, 's6'); store.answered(SID, answer('edited', 's6'))
  eq(timers.count(), 0, 'edited: the try ended, the watch stops')
  store.confirm(SID, 's6', true); eq(timers.count(), 1, "the person's yes: a new try, a new watch")
  store.listed(SID, 'closing', { presentation_id: 'p9', simple_slides: [{ n: 2, slide_id: 'x2', tried: false }] }, 'msg_new_deck')
  eq(timers.count(), 0, 'another deck: the watch stops')
  timers = fakeTimers(); store = storeWith(L, LIST2, sends, timers)
  store.press(SID, 's6'); store.answered(SID, answer('gone', 's6')); eq(timers.count(), 0, 'gone: the watch stops')
  store.press(SID, 's3'); store.reset(); eq(timers.count(), 0, 'reset: no watch left')
  // a reconnect while a try runs: rebuilding until Director answers (CHIEF CA2-1328.2b)
  store = storeWith(L, LIST2, sends)
  store.press(SID, 's6')
  store.listed(SID, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 3, slide_id: 's3', tried: false }, { n: 6, slide_id: 's6', tried: false }] })
  eq(rowsOf(store).map(row => [row.slideId, row.state, row.tried]), [['s3', 'idle', false], ['s6', 'rebuilding', false]], 'reconnect while a try runs: still rebuilding, even when the list says not tried')
  const sentBefore = sends.length
  ok(store.press(SID, 's6') === false && store.press(SID, 's3') === false && sends.length === sentBefore, '... no second try goes out, the others wait')
  store.listed(SID, 'closing', closing(LIST2), 'msg_ready')
  eq(rowsOf(store)[1].state, 'rebuilding', 'the closing frame again: still rebuilding')
  eq(store.get(SID).anchorId, 'msg_ready', 'reconnect: the card keeps its place')
  store.answered(SID, answer('exchanged', 's6', { slide_id: 's6-new', n: 6 }))
  eq(rowsOf(store)[1].state, 'rebuilt', 'the answer after the reconnect lands')
  store.listed(SID, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 3, slide_id: 's3', tried: false }] })
  eq(rowsOf(store).map(row => [row.slideId, row.state]), [['s3', 'idle'], ['s6-new', 'rebuilt']], 'a rebuilt slide keeps its "Rebuilt." line while the page is open')
  store.press(SID, 's3'); store.answered(SID, answer('edited', 's3'))
  store.listed(SID, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 3, slide_id: 's3', tried: true }] })
  eq(rowsOf(store)[0].state, 'ask', 'a question stays across a reconnect')
  store.confirm(SID, 's3', false)
  store.answered(SID, answer('not_better', 's3'))
  store.listed(SID, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 3, slide_id: 's3', tried: true }] })
  eq(rowsOf(store)[0].note, 'not_better', 'a note stays across a reconnect')
  store.listed(SID, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 6, slide_id: 's6-new', tried: true }] })
  eq(rowsOf(store).map(row => [row.slideId, row.state]), [['s6-new', 'idle']], 'the rebuilt slide listed again by Director: its list decides; a slide no longer listed leaves')
  store.listed(SID, 'closing', { presentation_id: 'p9', simple_slides: [{ n: 2, slide_id: 'x2', tried: false }] }, 'msg_new_deck')
  eq(plain(store.get(SID)), { presentationId: 'p9', anchorId: 'msg_new_deck', rows: [{ n: 2, slideId: 'x2', tried: false, state: 'idle', note: null, unsent: false }] }, 'a new deck in the session: its own list only')
  // tried: no button
  store = storeWith(L, [{ n: 4, slide_id: 's4', tried: true }], sends)
  ok(!L.simpleSlideCanRebuild(store.get(SID).rows[0]) && store.press(SID, 's4') === false, 'tried: Director counted the free try, no button, nothing sent')
  ok(store.marked('s4'), 'tried: still marked until rebuilt')
  // a send that could not go
  for (const [what, send] of [['no socket', null], ['refused', () => false], ['throws', () => { throw new Error('closed') }], ['not a boolean', () => 'yes']]) {
    timers = fakeTimers(); store = storeWith(L, LIST, [], timers); store.bus.send = send
    ok(store.press(SID, 's6') === false, `${what}: not sent`)
    eq([rowsOf(store)[0].state, rowsOf(store)[0].unsent, timers.count()], ['idle', true, 0], `${what}: the button stays, "Not sent. Try again.", no watch`)
  }
  store.bus.send = () => true
  ok(store.press(SID, 's6') === true && rowsOf(store)[0].unsent === false, 'pressed again with a live socket: sent, the line goes')
  // no deck id: no send
  store = L.createSimpleSlideStore(); store.bus.send = () => true
  store.listed(SID, 'reconnect', { simple_slides: LIST })
  ok(store.press(SID, 's6') === false && store.get(SID).presentationId === null, 'a list without the deck id: nothing can be sent')
  // the default request_id: its own each time
  store = L.createSimpleSlideStore({ setTimer: () => 0, clearTimer: () => {} }); const seen = []; store.bus.send = (_, data) => { seen.push(data.request_id); return true }
  store.listed(SID, 'closing', closing(LIST2), 'm'); store.press(SID, 's3'); store.answered(SID, answer('failed', 's3')); store.press(SID, 's3')
  ok(seen.length === 2 && seen.every(id => typeof id === 'string' && id.length >= 8) && seen[0] !== seen[1], 'the default request_id: text, a new one per send')
  // the strip's live numbers (CHIEF CA2-1328.2d)
  store = storeWith(L, LIST2, sends)
  const markA = {}, markB = {}, markC = {}
  let heard = 0; const stop = store.subscribe(() => heard++)
  store.place(markC, 's1', 1)
  eq(heard, 0, 'a place for a slide not listed: nobody is woken')
  store.place(markA, 's6', 2); store.place(markB, 's3', 5)
  eq(rowsOf(store).map(row => [row.slideId, row.n]), [['s6', 2], ['s3', 5]], "the strip's live numbers, in that order (slide 6 moved up, a slide was added before slide 3)")
  eq(heard, 2, 'each listed slide that moves wakes the card')
  ok(store.get(SID) === store.get(SID), 'the same view while nothing moves')
  store.place(markB, 's3', 5); eq(heard, 2, 'the same place again: nothing')
  store.place(markA, null, null)
  eq(rowsOf(store).map(row => [row.slideId, row.n]), [['s3', 5], ['s6', 6]], "a mark gone: Director's n again")
  store.press(SID, 's3'); store.answered(SID, answer('exchanged', 's3', { slide_id: 's3-new', n: 3 }))
  store.place(markB, 's3-new', 4)
  eq(rowsOf(store).map(row => [row.slideId, row.n, row.state]), [['s3-new', 4, 'rebuilt'], ['s6', 6, 'idle']], 'the rebuilt slide is counted live too (its new id)')
  stop()
  // the hook's call
  store = L.createSimpleSlideStore()
  eq(L.simpleSlideFrame(store, SID, { type: 'presentation_url', message_id: 'm-close', payload: closing(LIST) }), 'carry', 'the closing frame carries on')
  eq(store.get(SID).anchorId, 'm-close', '... and was read')
  eq(L.simpleSlideFrame(store, SID, { type: 'sync_response', payload: { presentation_id: 'p1', simple_slides: LIST2 } }), 'carry', 'the reconnect answer carries on')
  eq(store.get(SID).rows.length, 2, '... and was read')
  eq(L.simpleSlideFrame(store, SID, { type: 'rebuild_simple_slide_result', payload: answer('gone', 's3') }), 'consumed', 'the answer stops at the hook')
  eq(store.get(SID).rows.length, 1, '... and was applied')
  for (const type of ['chat_message', 'slide_update', 'build_event', 'action_request', undefined]) eq(L.simpleSlideFrame(store, SID, { type, payload: { simple_slides: [] } }), 'carry', `${type}: carries on, not read`)
  eq(store.get(SID).rows.length, 1, 'no other frame is read')
  // the tab's one store
  ok(typeof L.studioSimpleSlides.listed === 'function' && L.studioSimpleSlides.bus.send === null, 'the tab\'s one store starts empty, with nothing to send with')
}

// ============================================================================================================================================
// C. The REAL socket hook
// ============================================================================================================================================
const SESSION = 'sess-simple-ws'
async function mountSocketHook({ env = {}, hookText = null, libText = null } = {}) {
  const world = createEnvironment({ processEnv: { ...BASE_ENV, NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_CHAT_DIRECTIVES: 'true', ...env } })
  const user = { id: 'synthetic-user', email: 'synthetic-user@example.invalid' }
  const loader = createModuleLoader({ root, globals: world.globals, stubs: { react: React }, fileStubs: { 'hooks/use-auth': { useAuth: () => ({ user, isLoading: false }) } } })
  const original = fs.readFileSync
  const texts = { [WS]: hookText, [LIB]: libText ?? (Object.prototype.hasOwnProperty.call(overlay, LIB) ? overlay[LIB] : null) }
  fs.readFileSync = function (file, ...rest) { const rel = typeof file === 'string' ? path.relative(root, file) : ''; return Object.prototype.hasOwnProperty.call(texts, rel) && texts[rel] !== null ? texts[rel] : original.call(this, file, ...rest) }
  let hookModule, lib
  try { hookModule = loader.load(WS); lib = loader.load(LIB) } finally { fs.readFileSync = original }
  const probe = { api: null }
  function Probe() { probe.api = hookModule.useDecksterWebSocketV2({ autoConnect: false, existingSessionId: SESSION, onMessage() {} }); return null }
  const rootNode = new Root()
  const settle = async () => { for (let quiet = 0, rounds = 0; quiet < 2; rounds++) { if (rounds > 80) throw new Error('hook did not settle'); await world.macrotask(); quiet = rootNode.flush() ? 0 : quiet + 1 } }
  rootNode.setElement(React.createElement(Probe))
  await settle()
  probe.api.ensureConnected()
  await world.clock.advance(0, settle)
  world.sockets[0].serverOpen()
  await world.clock.advance(0, settle)
  return {
    world, lib, probe,
    sent: () => world.outbound.filter(item => item.data !== 'ping').map(item => item.data),
    async send(text) { const accepted = probe.api.sendMessage(text); await world.clock.advance(0, settle); return accepted },
    async server(frame, socket = 0) { world.sockets[socket].serverMessage(JSON.stringify(frame)); await world.clock.advance(0, settle) },
    async settle() { await world.clock.advance(0, settle) },
    async wait(ms) { await world.clock.advance(ms, settle) },
    state: () => JSON.stringify(Object.fromEntries(Object.entries(probe.api).filter(([, value]) => typeof value !== 'function')), (_, value) => value instanceof Set || value instanceof Map ? [...value] : value),
    unmount: () => rootNode.unmount(),
  }
}
const T = '2026-12-26T04:00:00.000Z'
const FRAMES = [
  { message_id: 'msg_hello', session_id: SESSION, timestamp: T, type: 'chat_message', payload: { text: 'Building your deck.', sub_title: null, list_items: null } },
  { message_id: 'msg_event', session_id: SESSION, timestamp: T, type: 'build_event', payload: { scope: 'slide', stage: 'degraded', status: 'done', text: 'Slide 6 was simplified.', slide_index: 5 } },
  { message_id: 'msg_ready', session_id: SESSION, timestamp: T, type: 'presentation_url', payload: closing([{ n: 6, slide_id: 's6', tried: false }, { n: 3, slide_id: 's3', tried: false }, { n: 0, slide_id: 'bad', tried: false }]) },
  { message_id: 'msg_done', session_id: SESSION, timestamp: T, type: 'chat_message', payload: { text: 'Your presentation is ready!', sub_title: null, list_items: null } },
  { message_id: 'msg_answer', session_id: SESSION, timestamp: T, type: 'rebuild_simple_slide_result', payload: { presentation_id: 'p1', outcome: 'not_better', slide_id: 's3', old_slide_id: 's3', n: 3, message: 'Kept slide 3.', request_id: 'r-1' } },
  { message_id: 'msg_answer_other', session_id: 'another-session', timestamp: T, type: 'rebuild_simple_slide_result', payload: { outcome: 'gone', slide_id: 's6', old_slide_id: 's6', n: 6 } },
  { message_id: 'msg_sync', session_id: SESSION, timestamp: T, type: 'sync_response', role: 'assistant', payload: { action: 'skip_history', message_count: 4, current_state: 'complete', has_strawman: true, presentation_url: 'https://layout.example.invalid/p/p1', presentation_id: 'p1', slide_count: 8, simple_slides: [{ n: 3, slide_id: 's3', tried: true }, { n: 6, slide_id: 's6', tried: false }] } },
]
async function socketSuite({ ws = read(WS), lib = null, quick = false } = {}) {
  const baseHook = hasBase ? baseFile(WS) : null
  const run = async mount => { await mount.send('A deck about clean water'); for (const frame of FRAMES) await mount.server(frame); await mount.send('Rebuild slide 6'); return { sent: mount.sent(), state: mount.state() } }
  // -- off (every way of being off): uat's bytes and state, the store never fed, nothing to send with ------------------------------------------
  for (const [name, env] of quick ? SPELLINGS.slice(0, 1) : SPELLINGS) {
    const head = await mountSocketHook({ env, hookText: ws, libText: lib })
    const now = await run(head)
    eq(head.lib.studioSimpleSlides.get(SESSION), null, `off (${name}): the store is never fed`)
    eq(head.lib.studioSimpleSlides.bus.send, null, `off (${name}): nothing to send with`)
    ok(!now.sent.some(raw => raw.includes('rebuild_simple_slide')), `off (${name}): no rebuild frame on the socket`)
    if (baseHook) {
      const base = await mountSocketHook({ env, hookText: baseHook })
      const was = await run(base)
      eq(now.sent, was.sent, `off (${name}): the same bytes on the socket as uat`)
      eq(now.state, was.state, `off (${name}): the same state as uat after the list, the answer and the reconnect`)
      ok(now.sent.length >= 2, `off (${name}): the person's two messages are on the socket (the comparison sees real bytes)`)
      if (name === 'unset' && announce) { const hash = list => crypto.createHash('sha256').update(list.join('\n')).digest('hex').slice(0, 16); console.log(`off: ${now.sent.length} frames on the socket, sha256 ${hash(now.sent)} for both this tree's hook and uat's; state sha256 ${crypto.createHash('sha256').update(now.state).digest('hex').slice(0, 16)} for both`) }
      base.unmount()
    }
    head.unmount()
  }
  // -- on -------------------------------------------------------------------------------------------------------------------------------------
  const head = await mountSocketHook({ env: ON, hookText: ws, libText: lib })
  const store = head.lib.studioSimpleSlides
  for (const frame of FRAMES.slice(0, 4)) await head.server(frame)
  eq(plain(store.get(SESSION)), { presentationId: 'p1', anchorId: 'msg_ready', rows: [{ n: 3, slideId: 's3', tried: false, state: 'idle', note: null, unsent: false }, { n: 6, slideId: 's6', tried: false, state: 'idle', note: null, unsent: false }] },
    'on: the closing frame\'s list is read (the broken entry left out), the card\'s place is that frame')
  const before = head.sent().length
  ok(store.press(SESSION, 's3') === true, 'on: the button sends on the live socket')
  await head.settle()
  const pressed = head.sent().slice(before)
  const requestId = (pressed[0] ?? '').match(/"request_id":"([^"]+)"/)?.[1] ?? ''
  ok(requestId.length >= 8, 'on: the frame carries a request_id of its own')
  eq(pressed, [`{"type":"rebuild_simple_slide","data":{"presentation_id":"p1","slide_id":"s3","request_id":"${requestId}"}}`], 'on: the frame on the socket, byte for byte')
  ok(store.press(SESSION, 's6') === false, 'on: no second exchange while one runs')
  for (const frame of FRAMES.slice(4)) await head.server(frame)
  eq(plain(store.get(SESSION).rows.map(row => [row.slideId, row.state, row.note, row.tried])), [['s3', 'idle', 'not_better', true], ['s6', 'idle', null, false]], 'on: the answer landed; another session\'s answer did not; the reconnect list kept the note')
  store.listed('another-session', 'closing', { presentation_id: 'p-other', simple_slides: [{ n: 2, slide_id: 'x2', tried: false }] }, 'm-other')
  const sentOther = head.sent().length
  ok(store.press('another-session', 'x2') === false && head.sent().length === sentOther, 'on: a card of another session sends nothing on this session\'s socket')
  eq(store.get('another-session').rows[0].unsent, true, '... and says "Not sent. Try again."')
  if (baseHook) {
    const base = await mountSocketHook({ env: ON, hookText: baseHook })
    const was = await run(base)
    const again = await mountSocketHook({ env: ON, hookText: ws, libText: lib })
    const now = await run(again)
    eq(now.state, was.state, 'on: the frames that carry the list carry on; with no button pressed the state is uat\'s')
    eq(now.sent, was.sent, 'on: nothing on the socket until a button is pressed')
    base.unmount(); again.unmount()
  }
  // a reconnect while a try runs (CHIEF CA2-1328.2b), then 180 s with no answer on the harness's own clock (2a)
  store.listed(SESSION, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 3, slide_id: 's3', tried: true }, { n: 6, slide_id: 's6', tried: false }] })
  ok(store.press(SESSION, 's6') === true, 'on: slide 6 sent')
  await head.settle()
  const sentWhileRunning = head.sent().length
  await head.server(FRAMES.find(frame => frame.type === 'sync_response'))
  eq(plain(store.get(SESSION).rows.map(row => row.state)), ['idle', 'rebuilding'], 'on, the real hook: the answer on reconnect while the try runs: still rebuilding')
  ok(store.press(SESSION, 's6') === false && head.sent().length === sentWhileRunning, 'on, the real hook: no second try goes out')
  await head.wait(179000)
  eq(store.get(SESSION).rows[1].state, 'rebuilding', 'on, the real hook: 179 s: still rebuilding')
  await head.wait(1000)
  eq(plain(store.get(SESSION).rows[1]), { n: 6, slideId: 's6', tried: true, state: 'idle', note: 'unclear', unsent: false }, 'on, the real hook: 180 s with no answer: "This takes longer than usual."')
  // the socket of another session, a closed socket
  head.probe.api.disconnect?.()
  await head.settle()
  const sentBefore = head.sent().length
  store.listed(SESSION, 'reconnect', { presentation_id: 'p1', simple_slides: [{ n: 6, slide_id: 's6', tried: false }] })
  ok(store.press(SESSION, 's6') === false && head.sent().length === sentBefore, 'on: a closed socket: nothing sent')
  eq(store.get(SESSION).rows[0].unsent, true, 'on: a closed socket: "Not sent. Try again."')
  head.unmount()
}

// ============================================================================================================================================
// D. The chat thread
// ============================================================================================================================================
const T0 = Date.UTC(2026, 11, 26, 4, 0, 0)
const iso = ms => new Date(ms).toISOString()
const READY = { message_id: 'msg_ready', session_id: SID, timestamp: iso(T0 + 60e3), type: 'presentation_url', payload: { url: 'https://layout.example.invalid/p/p1', presentation_id: 'p1', slide_count: 8, message: 'Your presentation is ready!' } }
const DONE = { message_id: 'msg_done', session_id: SID, timestamp: iso(T0 + 61e3), type: 'chat_message', payload: { text: 'Your presentation is ready!', sub_title: null, list_items: null } }
const ACTIONS = { message_id: 'msg_actions', session_id: SID, timestamp: iso(T0 + 62e3), type: 'action_request', payload: { prompt_text: 'What next?', actions: [{ label: 'Download', value: 'download', primary: true, requires_input: false }] } }
const USER1 = { messageType: 'user', id: 'u1', text: 'A deck about clean water', timestamp: T0 }
const USER2 = { messageType: 'user', id: 'u2', text: 'Thanks', timestamp: T0 + 120e3 }
const LATER = { message_id: 'msg_later', session_id: SID, timestamp: iso(T0 + 130e3), type: 'chat_message', payload: { text: 'Glad to help.', sub_title: null, list_items: null } }
const OUTLINE = { message_id: 'msg_outline', session_id: SID, timestamp: iso(T0 + 30e3), type: 'slide_update', payload: { operation: 'full_update', metadata: {}, slides: [{ slide_id: 'o1', slide_number: 1, title: 'One' }] } }
const PREVIEW = { message_id: 'msg_preview', session_id: SID, timestamp: iso(T0 + 31e3), type: 'presentation_url', payload: { url: 'https://layout.example.invalid/p/pre', presentation_id: 'pre', slide_count: 1, message: '' } }
const THREAD_ROWS = {
  live: [USER1, READY, DONE, ACTIONS, USER2, LATER],
  combined: [USER1, { type: 'combined_strawman', message_id: 'combined_msg_outline', slideUpdate: OUTLINE, presentationUrl: PREVIEW }, READY, DONE, USER2],
  noReady: [USER1, DONE, USER2, LATER],
  onlyYou: [USER1, USER2],
}
const threadProps = rows => ({
  rows, sessionId: SID, removedIds: new Set(), fadingIds: new Set(), historicalActions: new Map(), activeBeforeLock: new Set(), building: false, strawmanChat: false, messagesEndRef: { current: null }, now: () => T0 + 600e3,
  formatClock: ms => String(ms), renderAsk: ask => React.createElement('div', { 'data-stub-ask': ask.message_id }), renderOutline: update => React.createElement('div', { 'data-stub-outline': update.message_id }), renderBulk: () => undefined, renderUndo: () => null,
  welcome: React.createElement('div', { 'data-stub-welcome': '' }),
})
const threadWorld = (env, texts = {}) => createWorld({ env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', ...env }, texts })
const drawThread = (world, rows) => renderToStaticMarkup(React.createElement(world.load(THREAD).StudioChatV2Thread, threadProps(rows))).replace(/<link rel="preload"[^>]*\/>/g, '')
const sameIds = (a, b) => a.replace(/_R_[0-9A-Za-z]+_/g, '_R_id_') === b.replace(/_R_[0-9A-Za-z]+_/g, '_R_id_')
const CARD_RE = /<div data-cv2-card="" data-cv2-tone="neutral" role="group" aria-label="[^"]*" data-cv2-simple-slides="\d+">[\s\S]*?<\/ul><\/div>|<div data-cv2-card="" data-cv2-tone="neutral" role="group" aria-label="[^"]*" data-cv2-simple-slides="1">[\s\S]*?<\/div>(?:<\/div>)?(?=<\/div>|<p |<div data-studio-chat-v2)/
function feedThread(world, list = LIST2, anchor = 'msg_ready') { const store = world.load(LIB).studioSimpleSlides; store.reset(); if (list) store.listed(SID, 'closing', closing(list), anchor); return store }
function threadSuite(texts = {}, quick = false) {
  const base = hasBase ? threadWorld({}, { [THREAD]: baseFile(THREAD) }) : null
  if (base) {
    for (const [name, env] of quick ? SPELLINGS.slice(0, 1) : SPELLINGS) {
      const head = threadWorld(env, texts)
      for (const [scene, rows] of Object.entries(THREAD_ROWS)) {
        feedThread(head)
        eq(drawThread(head, rows), drawThread(base, rows), `thread off (${name}), ${scene}, the store fed: the base's markup byte for byte`)
      }
    }
    const head = threadWorld(ON, texts)
    for (const [scene, rows] of Object.entries(THREAD_ROWS)) { feedThread(head, null); eq(drawThread(head, rows), drawThread(base, rows), `thread on, ${scene}, nothing listed: the base's markup byte for byte`) }
    feedThread(head, LIST, 'some-other-frame'); feedThread(head, null)
  }
  const head = threadWorld(ON, texts)
  // live: after the ready reply (ready frame, Maya's words, her actions), before the person's next message
  feedThread(head)
  let html = drawThread(head, THREAD_ROWS.live)
  eq((html.match(/data-cv2-simple-slides="2"/g) || []).length, 1, 'on: one card')
  ok(html.includes('Slides 3 and 6 are simpler than planned.') && (html.match(/>Rebuild this slide</g) || []).length === 2, 'on: the sentence, one button per slide')
  const at = html.indexOf('data-cv2-simple-slides'), actions = html.indexOf('data-stub-ask="msg_actions"'), next = html.indexOf('A deck about clean water') === -1 ? -1 : html.indexOf('Thanks')
  ok(actions > -1 && at > actions && next > at, 'on: after Maya\'s ready reply and its actions, before the person\'s next message')
  ok(html.indexOf('Glad to help.') > at, 'on: later rows after the card')
  if (base) {
    const cut = html.replace(/<div data-cv2-card=""[^>]*data-cv2-simple-slides="2">[\s\S]*?<\/ul><\/div>/, '')
    ok(cut !== html && sameIds(cut, drawThread(base, THREAD_ROWS.live)), 'on: without the card the thread is the base\'s (React\'s generated ids aside)')
  }
  // the anchor: the frame that brought the list, not the outline's preview
  feedThread(head, LIST2, 'msg_ready')
  html = drawThread(head, THREAD_ROWS.combined)
  ok(html.indexOf('data-cv2-simple-slides') > html.indexOf('Your presentation is ready!') && html.indexOf('data-cv2-simple-slides') < html.indexOf('Thanks') && html.indexOf('data-cv2-simple-slides') > html.indexOf('data-stub-outline'), 'on: at the final deck\'s reply, not at the outline\'s preview')
  feedThread(head, LIST2, null)
  ok(drawThread(head, THREAD_ROWS.combined).indexOf('data-cv2-simple-slides') > drawThread(head, THREAD_ROWS.combined).indexOf('Your presentation is ready!'), 'on, after a reload (no anchor): the last deck-ready row')
  feedThread(head)
  html = drawThread(head, THREAD_ROWS.noReady)
  ok(html.includes('data-cv2-simple-slides') && html.indexOf('data-cv2-simple-slides') > html.indexOf('Glad to help.'), 'on, no deck-ready row in the thread: after Maya\'s last row')
  ok(!drawThread(head, THREAD_ROWS.onlyYou).includes('data-cv2-simple-slides'), 'on, no row of Maya\'s drawn: no card (the strip\'s mark is all there is)')
  // another session's list
  const store = feedThread(head, null); store.listed('another-session', 'closing', closing(LIST2), 'msg_ready')
  ok(!drawThread(head, THREAD_ROWS.live).includes('data-cv2-simple-slides'), 'on: another session\'s list draws nothing here')
}

// ============================================================================================================================================
// E. The card
// ============================================================================================================================================
const cardWorld = (env = ON, texts = {}) => createWorld({ env, texts })
const drawCard = world => renderToStaticMarkup(React.createElement(world.load(CARD).StudioSimpleSlideCard, { sessionId: SID }))
const esc = text => text.replace(/'/g, '&#x27;')
function cardSuite(texts = {}, quick = false) {
  for (const [name, env] of quick ? SPELLINGS.slice(0, 1) : SPELLINGS) { const world = cardWorld(env, texts); feedThread(world); eq(drawCard(world), '', `card off (${name}): nothing, the store fed`) }
  const world = cardWorld(ON, texts), lib = world.load(LIB), store = lib.studioSimpleSlides
  const sends = []
  const requestIds = []
  const reset = list => { store.reset(); store.bus.send = (sessionId, data) => { const { request_id: requestId, ...rest } = plain(data); requestIds.push(requestId); sends.push(rest); return true }; if (list) store.listed(SID, 'closing', closing(list), 'msg_ready') }
  reset(null); eq(drawCard(world), '', 'nothing listed: nothing')
  reset(LIST)
  let html = drawCard(world)
  ok(html.startsWith('<div data-cv2-card="" data-cv2-tone="neutral" role="group" aria-label="Slide 6 is simpler than planned." data-cv2-simple-slides="1"><div data-cv2-card-head=""><svg'), 'one slide: the v2 card frame, neutral, its sentence as its label')
  ok(html.includes('<span data-cv2-card-heading="">Slide 6 is simpler than planned.</span>'), 'one slide: "Slide 6 is simpler than planned."')
  ok(html.includes('data-cv2-button="plain"') && html.includes('aria-label="Rebuild slide 6"') && html.includes('<span>Rebuild this slide</span>'), 'one slide: "Rebuild this slide", named for a screen reader')
  ok(!html.includes('<ul'), 'one slide: no list')
  reset(LIST2)
  html = drawCard(world)
  ok(html.includes('Slides 3 and 6 are simpler than planned.') && html.includes('<ul data-cv2-list="" aria-label="Slides that are simpler than planned">'), 'several: one card, one list')
  ok(html.includes('<span data-cv2-simple-slide-name="">Slide 3</span>') && html.includes('<span data-cv2-simple-slide-name="">Slide 6</span>') && html.includes('aria-label="Rebuild slide 3"') && html.includes('aria-label="Rebuild slide 6"'), 'several: one row and one button each')
  // states
  store.press(SID, 's3'); html = drawCard(world)
  ok(html.includes('aria-busy="true"') && html.includes('<span>Rebuilding…</span>') && html.includes('data-cv2-spin'), 'rebuilding: the busy button')
  ok(/data-cv2-simple-slide-part="rebuild" aria-label="Rebuild slide 6"[^>]*>|disabled=""[^>]*data-cv2-simple-slide-part="rebuild"/.test(html) && /<button type="button" data-cv2-button="plain" disabled=""[^>]*data-cv2-simple-slide-part="rebuild"/.test(html), 'rebuilding: the other button is off (one at a time)')
  store.answered(SID, { outcome: 'exchanged', old_slide_id: 's3', slide_id: 's3-new', n: 3 }); html = drawCard(world)
  ok(html.includes('data-cv2-status="green"') && html.includes('<span>Rebuilt.</span>'), 'exchanged: "Rebuilt." in green')
  ok(html.includes('<span data-cv2-card-heading="">Slide 6 is simpler than planned.</span>') && html.includes('aria-label="Slide 6 is simpler than planned."'), 'one of two rebuilt: the heading names only the other')
  ok(!/disabled=""[^>]*data-cv2-simple-slide-part="rebuild"/.test(html), 'exchanged: the other button is on again')
  store.press(SID, 's6'); store.answered(SID, { outcome: 'not_better', old_slide_id: 's6', slide_id: 's6' }); html = drawCard(world)
  ok(html.includes(esc(WORDS.notBetter)) && !html.includes('aria-label="Rebuild slide 6"'), 'not_better: its sentence, no button')
  reset(LIST); store.press(SID, 's6'); store.answered(SID, { outcome: 'failed', old_slide_id: 's6', slide_id: 's6' }); html = drawCard(world)
  ok(html.includes(esc(WORDS.failed)) && html.includes('aria-label="Rebuild slide 6"') && !html.includes("wasn&#x27;t better"), 'failed: its own sentence, the button stays')
  reset(LIST); store.press(SID, 's6'); store.answered(SID, { outcome: 'unclear', old_slide_id: 's6', slide_id: 's6' }); html = drawCard(world)
  ok(html.includes(esc(WORDS.unclear)) && !html.includes('aria-label="Rebuild slide 6"') && !html.includes("wasn&#x27;t better"), 'unclear: its own sentence, no button')
  reset(LIST); store.press(SID, 's6'); store.answered(SID, { outcome: 'edited', old_slide_id: 's6', slide_id: 's6' }); html = drawCard(world)
  ok(html.includes('You have changed this slide. Rebuild it anyway?') && html.includes('data-cv2-button="main"') && html.includes('<span>Rebuild anyway</span>') && html.includes('<span>Keep my slide</span>'), 'edited: the question, "Rebuild anyway" first, "Keep my slide"')
  ok(!html.includes('aria-label="Rebuild slide 6"'), 'edited: the plain button is not there')
  ok(html.includes('<p data-cv2-card-text="body" role="alert" data-cv2-simple-slide-part="ask">You have changed this slide. Rebuild it anyway?</p>'), "edited: the question is read out by a screen reader (role alert), in the card text's own look (CHIEF CA2-1328.2e)")
  ok(/data-cv2-simple-slide-part="no" data-cv2-simple-slide-row="s6"/.test(html) && /data-cv2-simple-slide-part="yes" data-cv2-simple-slide-row="s6"/.test(html), 'edited: both answers name their row (where focus goes)')
  reset(LIST); store.press(SID, 's6'); store.answered(SID, { outcome: 'exchanged', old_slide_id: 's6', slide_id: 's6-new', n: 6 }); html = drawCard(world)
  ok(html.includes('aria-label="Slide 6 was rebuilt."') && html.includes('<span data-cv2-card-heading="">Slide 6 was rebuilt.</span>') && !html.includes('simpler than planned'), 'one slide rebuilt: the heading says so, no "simpler than planned" is left (CHIEF CA2-1328.2d)')
  reset(LIST2); store.place({}, 's6', 2); html = drawCard(world)
  ok(html.includes('<span data-cv2-card-heading="">Slides 2 and 3 are simpler than planned.</span>') && html.indexOf('aria-label="Rebuild slide 2"') > 0 && html.indexOf('aria-label="Rebuild slide 2"') < html.indexOf('aria-label="Rebuild slide 3"'), "live numbers: slide 6 now stands second in the strip: the card says 2, as the strip does, in the strip's order")
  reset(LIST2); store.place({}, 's3', 4); store.place({}, 's6', 7); html = drawCard(world)
  ok(html.includes('Slides 4 and 7 are simpler than planned.') && html.includes('<span data-cv2-simple-slide-name="">Slide 4</span>') && html.includes('<span data-cv2-simple-slide-name="">Slide 7</span>'), 'live numbers: a slide added before both: 4 and 7')
  reset(LIST); store.answered(SID, { outcome: 'gone', old_slide_id: 's6', slide_id: 's6' }); eq(drawCard(world), '', 'gone, the last one: no card')
  reset([{ n: 4, slide_id: 's4', tried: true }]); html = drawCard(world)
  ok(html.includes('Slide 4 is simpler than planned.') && !html.includes('<button'), 'tried: the sentence, no button')
  reset(LIST); store.bus.send = () => false; store.press(SID, 's6'); html = drawCard(world)
  ok(html.includes('Not sent. Try again.') && html.includes('aria-label="Rebuild slide 6"'), 'not sent: the line, the button stays')
  const noDeck = () => { store.reset(); store.listed(SID, 'reconnect', { simple_slides: LIST }) }
  noDeck(); ok(!drawCard(world).includes('<button'), 'no deck id: no button (nothing could be sent)')
  // pressed in the harness's React host
  reset(LIST2); sends.length = 0
  const host = new Root()
  host.setElement(React.createElement(world.load(CARD).StudioSimpleSlideCard, { sessionId: SID })); host.flush()
  const part = name => hostNodes(host.tree).filter(node => node.props?.['data-cv2-simple-slide-part'] === name)
  const markup = () => renderToStaticMarkup(toElements(host.tree))
  eq(part('rebuild').length, 2, 'host: two buttons')
  part('rebuild').find(node => node.props['aria-label'] === 'Rebuild slide 6').props.onClick(); host.flush()
  eq(sends, [{ presentation_id: 'p1', slide_id: 's6' }], 'host: pressing slide 6 sends slide 6')
  ok(typeof requestIds.at(-1) === 'string' && requestIds.at(-1).length >= 8, 'host: ... with a request_id of its own')
  ok(part('rebuilding').length === 1 && markup().includes('Rebuilding…'), 'host: the card follows the store: rebuilding')
  store.answered(SID, { outcome: 'edited', old_slide_id: 's6', slide_id: 's6' }); host.flush()
  ok(markup().includes('Rebuild it anyway?'), 'host: edited: asked')
  part('no')[0].props.onClick(); host.flush()
  eq(sends.length, 1, 'host: "Keep my slide" sends nothing')
  part('rebuild').find(node => node.props['aria-label'] === 'Rebuild slide 6').props.onClick(); host.flush()
  store.answered(SID, { outcome: 'edited', old_slide_id: 's6', slide_id: 's6' }); host.flush()
  part('yes')[0].props.onClick(); host.flush()
  eq(sends.at(-1), { presentation_id: 'p1', slide_id: 's6', person_said_yes: true }, 'host: "Rebuild anyway" sends again with the person\'s yes')
  ok(new Set(requestIds).size === requestIds.length, 'host: every send has its own request_id')
  store.answered(SID, { outcome: 'exchanged', old_slide_id: 's6', slide_id: 's6-new', n: 6 }); host.flush()
  ok(markup().includes('Rebuilt.') && part('rebuild').length === 1, 'host: rebuilt; slide 3 keeps its button')
  host.unmount()
  // keyboard focus (CHIEF CA2-1328.2e), with a stand-in document: the card asks it for the focused element and the row's controls
  const focused = []
  const body = { closest: () => null }
  const elsewhere = { closest: () => null }
  const inCard = { closest: selector => (selector === '[data-cv2-simple-slides]' ? {} : null) }
  let active = body, focusHost = null
  const stand = { get body() { return body }, get activeElement() { return active },
    querySelectorAll(selector) { const want = selector.match(/^\[data-cv2-simple-slide-part="([a-z]+)"\]$/)?.[1]; return hostNodes(focusHost.tree).filter(node => want && node.props?.['data-cv2-simple-slide-part'] === want).map(node => ({ getAttribute: name => node.props[name] ?? null, focus: () => focused.push(`${want}:${node.props['data-cv2-simple-slide-row']}`) })) } }
  const hadDocument = Object.prototype.hasOwnProperty.call(globalThis, 'document'), oldDocument = globalThis.document
  globalThis.document = stand
  try {
    reset(LIST2)
    focusHost = new Root()
    const fpart = name => hostNodes(focusHost.tree).filter(node => node.props?.['data-cv2-simple-slide-part'] === name)
    focusHost.setElement(React.createElement(world.load(CARD).StudioSimpleSlideCard, { sessionId: SID })); focusHost.flush()
    fpart('rebuild').find(node => node.props['data-cv2-simple-slide-row'] === 's6').props.onClick(); focusHost.flush()
    store.answered(SID, { outcome: 'edited', old_slide_id: 's6', slide_id: 's6' }); focusHost.flush()
    eq(focused, ['no:s6'], 'focus: the question came while focus was lost with the busy button: it goes to "Keep my slide" of that slide')
    fpart('no')[0].props.onClick(); focusHost.flush()
    eq(focused, ['no:s6', 'rebuild:s6'], 'focus: after "Keep my slide": back to that slide\'s "Rebuild this slide"')
    active = elsewhere
    store.press(SID, 's6'); store.answered(SID, { outcome: 'edited', old_slide_id: 's6', slide_id: 's6' }); focusHost.flush()
    eq(focused.length, 2, 'focus: the person is typing elsewhere (the chat box): the focus stays there')
    active = inCard
    store.confirm(SID, 's6', false); focusHost.flush()
    store.press(SID, 's6'); store.answered(SID, { outcome: 'edited', old_slide_id: 's6', slide_id: 's6' }); focusHost.flush()
    eq(focused, ['no:s6', 'rebuild:s6', 'rebuild:s6', 'no:s6'], 'focus: in the card: it follows the question there too')
    focusHost.unmount()
  } finally { if (hadDocument) globalThis.document = oldDocument; else delete globalThis.document }
  ok(store.listed && (store.subscribe(() => {}), true), 'unmounted: no error')
}

// ============================================================================================================================================
// F. The slide strip
// ============================================================================================================================================
const STRIP_ROWS = [
  { slideNumber: 1, slideId: 's1', title: 'Water today', thumbnailUrl: 'https://proj.example.invalid/1.png', thumbnailStatus: 'fresh' },
  { slideNumber: 2, slideId: 's3', title: 'Three sources', thumbnailStatus: 'none' },
  { slideNumber: 3, slideId: 's6', title: 'Six costs', thumbnailUrl: 'https://proj.example.invalid/6.png', thumbnailStatus: 'fresh', thumbnailLag: 'content' },
  { slideNumber: 4, title: 'No id', thumbnailStatus: 'none' },
]
function stripWorld(env, texts = {}) {
  const policyWorld = createWorld()
  const policy = policyWorld.load('lib/layout-viewer-url-policy.ts').createLayoutViewerUrlPolicy('https://layout.uat.test', '')
  return createWorld({ env, texts, stubs: { '@/lib/layout-service-client': { LAYOUT_VIEWER_URL_POLICY: policy }, './rail-live-preview': { RailLivePreview: () => React.createElement('i', { 'data-stub-live': 'true' }) } } })
}
const noop = () => {}
const STRIP_CASES = [['plain', {}], ['selected, crud, refine', { currentSlide: 3, selectedSlides: [1, 2], onDuplicateSlide: async () => {}, onDeleteSlide: noop, onDeleteSlides: noop, onChangeLayout: async () => {}, onReorderSlides: async () => {}, enableDragDrop: true, onRefineSlide: noop, keyBySlideId: true }], ['horizontal', { orientation: 'horizontal' }]]
const drawStrip = (world, extra = {}, rows = STRIP_ROWS) => renderToStaticMarkup(React.createElement(world.load(STRIP).SlideThumbnailStrip, { slides: rows, currentSlide: 1, onSlideClick: noop, orientation: 'vertical', totalSlides: rows.length, ...extra }))
const STRIP_ENVS = [['studio', { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }], ['studio + rail v2 + last good', { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_SLIDE_RAIL_V2: 'true', NEXT_PUBLIC_STUDIO_THUMBNAIL_LAST_GOOD: 'true' }], ['classic', {}]]
const markOf = html => (html.match(/<span class="studio-thumbnail-lag-cue" data-studio-simple-slide-mark="true"[^>]*>/g) || [])
function stripSuite(texts = {}, quick = false) {
  const feed = world => { const store = world.load(LIB).studioSimpleSlides; store.reset(); store.listed(SID, 'closing', closing([{ n: 3, slide_id: 's6', tried: false }, { n: 2, slide_id: 's3', tried: true }]), 'm'); return store }
  const baseText = hasBase ? baseFile(STRIP) : null
  for (const [envName, env] of STRIP_ENVS) {
    const Base = baseText ? stripWorld(env, { [STRIP]: baseText }) : null
    for (const [name, flag] of [...(quick ? SPELLINGS.slice(0, 1) : SPELLINGS), ['on, nothing listed', ON]]) {
      const world = stripWorld({ ...env, ...flag }, texts)
      if (name !== 'on, nothing listed') feed(world); else world.load(LIB).studioSimpleSlides.reset()
      for (const [caseName, extra] of STRIP_CASES) {
        const html = drawStrip(world, extra)
        eq(markOf(html).length, 0, `strip ${envName}, ${name}, ${caseName}: no mark`)
        if (Base) { const was = drawStrip(Base, extra); if (html !== was && process.env.SIMPLE_DEBUG) { let i = 0; while (html[i] === was[i]) i++; console.log(`DIFF ${envName} / ${name} / ${caseName} at ${i}:\n now: ${html.slice(i - 200, i + 200)}\n was: ${was.slice(i - 200, i + 200)}`) } eq(html, was, `strip ${envName}, ${name}, ${caseName}: the base's markup byte for byte`) }
      }
    }
  }
  for (const [envName, env] of STRIP_ENVS) {
    const world = stripWorld({ ...env, ...ON }, texts), store = feed(world)
    const html = drawStrip(world)
    if (envName === 'classic') { eq(markOf(html).length, 0, 'strip on, no Studio shell: no mark (its look needs the rail\'s tokens)'); continue }
    eq(markOf(html), ['<span class="studio-thumbnail-lag-cue" data-studio-simple-slide-mark="true" role="img" aria-label="Slide 2 is simpler than planned.">', '<span class="studio-thumbnail-lag-cue" data-studio-simple-slide-mark="true" role="img" aria-label="Slide 3 is simpler than planned.">'],
      `strip on, ${envName}: the two listed slides (one tried, one not), named by the number the strip shows; no other slide, none without a slide id`)
    ok(html.includes('<span aria-hidden="true">Simpler</span>'), `strip on, ${envName}: "Simpler", hidden from a screen reader that reads the label`)
    const cards = html.split('data-studio-thumbnail-card="true"').slice(1)
    ok(markOf(cards[1]).length === 1 && markOf(cards[2]).length === 1 && markOf(cards[0]).length === 0 && markOf(cards[3]).length === 0, `strip on, ${envName}: on the right cards`)
    const caption = cards[2].slice(cards[2].indexOf('data-studio-thumbnail-caption'))
    ok(caption.indexOf('data-studio-simple-slide-mark') > 0 && caption.indexOf('data-studio-simple-slide-mark') < caption.indexOf('</button>'), `strip on, ${envName}: inside the caption's title button (outside the card's main button, whose own label stays)`)
    ok(caption.indexOf('data-studio-simple-slide-mark') > caption.indexOf('tabular-nums') && caption.indexOf('data-studio-simple-slide-mark') < caption.indexOf('min-w-0 text-[10px]'), `strip on, ${envName}: between the number and the title (the rail's :first-child and :last-child rules keep their spans)`)
    ok(!cards[2].slice(0, cards[2].indexOf('data-studio-thumbnail-caption')).includes('data-studio-simple-slide-mark'), `strip on, ${envName}: not in the main button`)
    if (envName !== 'studio') ok(cards[2].includes('data-studio-thumbnail-lag='), `strip on, ${envName}: this card also shows the "May lag" cue (the stylesheet puts the mark under it)`)
    store.press(SID, 's6'); store.bus.send = () => true; store.press(SID, 's6')
    store.answered(SID, { outcome: 'exchanged', old_slide_id: 's6', slide_id: 's6-new', n: 3 })
    eq(markOf(drawStrip(world)).length, 1, `strip on, ${envName}: rebuilt, its mark is gone; the other stays`)
    const swapped = STRIP_ROWS.map(row => (row.slideId === 's6' ? { ...row, slideId: 's6-new' } : row))
    eq(markOf(drawStrip(world, {}, swapped)), ['<span class="studio-thumbnail-lag-cue" data-studio-simple-slide-mark="true" role="img" aria-label="Slide 2 is simpler than planned.">'], `strip on, ${envName}: the new slide in its place (the new slide_id) has no mark; the other keeps its own`)
    store.answered(SID, { outcome: 'gone', old_slide_id: 's3', slide_id: 's3' })
    eq(markOf(drawStrip(world)).length, 0, `strip on, ${envName}: gone, its mark is gone`)
  }
  // the mark follows the store (host)
  const world = stripWorld({ NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', ...ON }, texts), store = world.load(LIB).studioSimpleSlides
  store.reset()
  const host = new Root()
  host.setElement(React.createElement(world.load(MARK).StudioSimpleSlideMark, { slideId: 's6', slideNumber: 3 })); host.flush()
  eq(host.tree && renderToStaticMarkup(toElements(host.tree)), '', 'host: not listed: no mark')
  store.listed(SID, 'closing', closing([{ n: 3, slide_id: 's6', tried: false }]), 'm'); host.flush()
  ok(renderToStaticMarkup(toElements(host.tree)).includes('aria-label="Slide 3 is simpler than planned."'), 'host: listed: the mark comes')
  eq(store.get(SID).rows[0].n, 3, 'host: the mark told the store its number')
  host.setElement(React.createElement(world.load(MARK).StudioSimpleSlideMark, { slideId: 's6', slideNumber: 5 })); host.flush()
  ok(renderToStaticMarkup(toElements(host.tree)).includes('aria-label="Slide 5 is simpler than planned."') && store.get(SID).rows[0].n === 5, 'host: the slide moved to 5 in the strip: the mark and the card both say 5 (CHIEF CA2-1328.2d)')
  store.answered(SID, { outcome: 'gone', old_slide_id: 's6', slide_id: 's6' }); host.flush()
  eq(renderToStaticMarkup(toElements(host.tree)), '', 'host: gone: the mark goes')
  host.unmount()
}

// ============================================================================================================================================
// G. The sources
// ============================================================================================================================================
function sourcesSuite() {
  for (const rel of [...strip.SIMPLE_SLIDE_FILES, ...strip.SIMPLE_SLIDE_PIN_FILES, REGISTRY, 'package.json', '.env.example']) {
    const now = read(rel)
    ok(now !== (hasBase ? baseFile(rel) : ''), `${rel}: changed`)
    if (hasBase) eq(strip.stripSimpleSlide(rel, now), baseFile(rel), `${rel}: without this change's lines it is uat's file byte for byte`)
  }
  for (const rel of strip.SIMPLE_SLIDE_FILES) {
    if (!hasBase) break
    const baseLines = baseFile(rel).split('\n'), nowLines = read(rel).split('\n')
    const added = nowLines.filter(line => strip.SIMPLE_SLIDE_MARKER_RE.test(line))
    eq(nowLines.length - baseLines.length, added.length, `${rel}: every added line carries the marker (pure insertions)`)
    ok(!baseLines.some(line => strip.SIMPLE_SLIDE_MARKER_RE.test(line)), `${rel}: the marker is new to the file`)
    for (const line of added) ok(/STUDIO_SIMPLE_SLIDE_ENABLED|simpleSlides|simpleSlideAt|^import /.test(line.trim()) || line.includes('useStudioSimpleSlides'), `${rel}: a marked line is gated or an import: ${line.trim().slice(0, 80)}`)
  }
  // the older proofs this change teaches: one marked import, each rewritten line there once, marked, wrapping only (same start), put back by the strip
  eq(Object.keys(strip.SIMPLE_SLIDE_REWRITES).sort(), [...strip.SIMPLE_SLIDE_PIN_FILES].sort(), 'each taught proof has its put-back lines, and nothing else does')
  for (const rel of strip.SIMPLE_SLIDE_PIN_FILES) {
    const lines = read(rel).split('\n')
    const importsStrip = strip.SIMPLE_SLIDE_REWRITES[rel].some(([has]) => /\b(stripSimpleSlide|SIMPLE_SLIDE_SCOPE_FILES)\b/.test(has))
    eq(lines.filter(line => /^import \{[^}]*\bstripSimpleSlide\b[^}]*\} from '\.\/studio-simple-slide-strip\.mjs' \/\/ STUDIO-SIMPLE-SLIDE/.test(line)).length, importsStrip ? 1 : 0, `${rel}: one marked import where a line uses the strip, else none`)
    for (const [has, was] of strip.SIMPLE_SLIDE_REWRITES[rel]) {
      eq(lines.filter(line => line === has).length, 1, `${rel}: the rewritten line is there once`)
      ok(strip.SIMPLE_SLIDE_MARKER_RE.test(has) && !strip.SIMPLE_SLIDE_MARKER_RE.test(was), `${rel}: the new line is marked, the old one is not`)
      const added = (() => { let at = 0; for (const ch of has) if (ch === was[at]) at++; return at === was.length })()
      ok(added && has.length > was.length, `${rel}: the old line is the new one with characters only added (nothing of it is lost)`)
    }
    if (hasBase) ok(git('diff', '--unified=0', strip.SIMPLE_SLIDE_BASE_COMMIT, '--', rel).split('\n').filter(line => line.startsWith('-') && !line.startsWith('---')).length === strip.SIMPLE_SLIDE_REWRITES[rel].length, `${rel}: only the rewritten lines are changed`)
  }
  eq(read(WS).split('\n').filter(line => strip.SIMPLE_SLIDE_MARKER_RE.test(line)).filter(line => !/^import /.test(line)).every(line => line.trimStart().startsWith('if (STUDIO_SIMPLE_SLIDE_ENABLED')), true, 'the socket hook: every marked line but the import starts with the switch')
  const env = read('.env.example')
  eq(env.split(strip.SIMPLE_SLIDE_ENV_BLOCK).length - 1, 1, '.env.example: the block, once')
  ok(env.endsWith(`\n\n${strip.SIMPLE_SLIDE_ENV_BLOCK}`) && /^NEXT_PUBLIC_STUDIO_SIMPLE_SLIDE_ENABLED="false"$/m.test(env), '.env.example: at the end, off by default')
  const registry = read(REGISTRY)
  eq((registry.match(/import\('\.\/studio-simple-slide-strip\.mjs'\)\)?\.(SIMPLE_SLIDE_SCOPE_FILES|SIMPLE_SLIDE_ENV_BLOCK|stripSimpleSlide), \/\/ LATER-CHANGE: DECK-1, Studio simple slide/g) || []).length, 3, 'the registry: files, block and strip, one line each')
  ok(/"test:studio-simple-slide": "node scripts\/test-studio-simple-slide\.mjs"/.test(read('package.json')), 'package.json: the test')
  for (const rel of strip.SIMPLE_SLIDE_NEW_FILES) ok(fs.existsSync(path.join(root, rel)), `${rel} exists`)
  ok(!/^\s*import\s/m.test(read(LIB)), 'the module stays import-free')
  ok(!/className=/.test(read(LIB)) && !/className=/.test(read(CARD)), 'no class name in the module or the card (data attributes only; Tailwind does not scan lib/)')
  const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '').trim()
  const rules = css.split('}').map(rule => rule.trim()).filter(Boolean)
  ok(rules.length === 3 && rules.every(rule => rule.split('{')[0].includes('[data-studio-simple-slide-mark]')), 'the stylesheet: three rules, each keyed to the mark (inert with the switch off)')
  ok(rules.every(rule => /^[^{]+\{\s*(top:\s*\d+px|color:\s*var\(--st-muted\));\s*$/.test(rule)), 'the stylesheet: only the corner and the cue\'s own muted colour back, no colour or size of its own')
  for (const rel of [...strip.SIMPLE_SLIDE_NEW_FILES.filter(rel => rel !== 'scripts/test-studio-simple-slide.mjs'), ...strip.SIMPLE_SLIDE_FILES]) {
    const added = rel.startsWith('scripts/') || strip.SIMPLE_SLIDE_NEW_FILES.includes(rel) ? read(rel) : read(rel).split('\n').filter(line => strip.SIMPLE_SLIDE_MARKER_RE.test(line)).join('\n')
    ok(!/https?:\/\//.test(added), `${rel}: no address in the added text`)
    ok(!/\b(sk-[A-Za-z0-9]{8}|sk_live_|AKIA[0-9A-Z]{12}|ghp_[A-Za-z0-9]{20}|glpat-[A-Za-z0-9_-]{12}|xox[bp]-|eyJ[A-Za-z0-9_-]{20}\.)|-----BEGIN /.test(added), `${rel}: no key or token`)
  }
}

// ============================================================================================================================================
// run
// ============================================================================================================================================
const attempt = async (name, fn) => { const before = checks, started = Date.now(); await fn(); if (announce) console.log(`ok  ${name} (${checks - before} checks, ${((Date.now() - started) / 1000).toFixed(1)} s)`) }
await attempt('A. the module', () => moduleSuite())
await attempt('B. the store', () => storeSuite())
await attempt('C. the real socket hook', () => socketSuite())
await attempt('D. the chat thread', () => threadSuite())
await attempt('E. the card', () => cardSuite())
await attempt('F. the slide strip', () => stripSuite())
await attempt('G. the sources', () => sourcesSuite())

// ============================================================================================================================================
// H. Mutants: each must make a suite fail
// ============================================================================================================================================
const swap = (text, from, to) => { const count = text.split(from).length - 1; if (count !== 1) throw new Error(`mutant: "${from.slice(0, 60)}" found ${count} times, not once`); return text.replace(from, () => to) }
const MUTANTS = [
  ['the switch reads any value', LIB, t => swap(t, "=== 'true'", "!== undefined"), () => moduleSuite(overlay[LIB])],
  ['a failed try uses up the free try', LIB, t => swap(t, "{ ...item, state: 'idle', note: 'failed', unsent: false }", "{ ...item, tried: true, state: 'idle', note: 'failed', unsent: false }"), () => storeSuite(overlay[LIB])],
  ['not_better worded as before', LIB, t => swap(t, `  notBetter: "The new one wasn't better, so your slide stays.",`, `  notBetter: "The new one wasn't better. Your slide stays.",`), () => moduleSuite(overlay[LIB])],
  ['failed says the new one was not better', LIB, t => swap(t, `  failed: "This slide couldn't be rebuilt. Your slide stays as it was.",`, `  failed: "The new one wasn't better, so your slide stays.",`), () => moduleSuite(overlay[LIB])],
  ['an entry without tried is kept', LIB, t => swap(t, " || typeof entry.tried !== 'boolean'", ''), () => moduleSuite(overlay[LIB])],
  ['a new list drops the spinner (a reconnect)', LIB, t => swap(t, "const state: SimpleSlideState = !old || old.state === 'rebuilt' ? 'idle' : old.state", "const state: SimpleSlideState = !old || old.state === 'rebuilt' || old.state === 'rebuilding' ? 'idle' : old.state"), () => storeSuite(overlay[LIB])],
  ['no 180-second watch', LIB, t => swap(t, 'running.set(k, { requestId, handle: setTimer(() => waited(sessionId, slideId, requestId), waitMs) })', 'running.set(k, { requestId, handle: null })'), () => storeSuite(overlay[LIB])],
  ['the wait is 60 seconds', LIB, t => swap(t, 'export const SIMPLE_SLIDE_WAIT_MS = 180_000', 'export const SIMPLE_SLIDE_WAIT_MS = 60_000'), () => storeSuite(overlay[LIB])],
  ['the wait keeps the other buttons blocked', LIB, t => swap(t, "(item.state === 'rebuilding' ? { ...item, tried: true, state: 'idle', note: 'unclear', unsent: false } : item)", "(item.state === 'rebuilding' ? { ...item, note: 'unclear', unsent: false } : item)"), () => storeSuite(overlay[LIB])],
  ['an answer is given to the try that runs', LIB, t => swap(t, 'const row = outcome && oldId ? entry.rows.find(item => item.slideId === oldId) : undefined', "const row = (outcome && oldId ? entry.rows.find(item => item.slideId === oldId) : undefined) ?? entry.rows.find(item => item.state === 'rebuilding')"), () => storeSuite(overlay[LIB])],
  ['an answer is matched by its slide_id', LIB, t => swap(t, 'const oldId = text(p[SIMPLE_SLIDE_WIRE.oldSlideId])', 'const oldId = text(p[SIMPLE_SLIDE_WIRE.oldSlideId]) ?? text(p.slide_id)'), () => storeSuite(overlay[LIB])],
  ["the answer's list is not read", LIB, t => swap(t, "if (entries.has(sessionId)) merge(sessionId, 'answer', p)", ''), () => storeSuite(overlay[LIB])],
  ['no request_id on the wire', LIB, t => swap(t, ', [SIMPLE_SLIDE_WIRE.requestId]: data.request_id', ''), () => moduleSuite(overlay[LIB])],
  ['the heading says simpler after a rebuild', LIB, t => swap(t, "const open = rows.filter(row => row.state !== 'rebuilt').map(row => row.n)", 'const open = rows.map(row => row.n)'), () => moduleSuite(overlay[LIB])],
  ["the card keeps Director's numbers", LIB, t => swap(t, 'const live = placeOf(row.slideId);', "const live = placeOf('');"), () => storeSuite(overlay[LIB])],
  ['the mark does not tell its number', MARK, t => swap(t, 'store.place(token, slideId, slideNumber)', 'store.place(token, slideId, 3)'), () => stripSuite({ [MARK]: overlay[MARK] }, true)],
  ['the question is not read out', CARD, t => swap(t, 'role="alert" data-cv2-simple-slide-part="ask"', 'data-cv2-simple-slide-part="ask"'), () => cardSuite({ [CARD]: overlay[CARD] }, true)],
  ['focus is not moved', CARD, t => swap(t, '?.focus()', ''), () => cardSuite({ [CARD]: overlay[CARD] }, true)],
  ['focus is taken from the chat box', CARD, t => swap(t, 'if (active && active !== document.body && !active.closest?.("[data-cv2-simple-slides]")) return', ''), () => cardSuite({ [CARD]: overlay[CARD] }, true)],
  ['two exchanges at once', LIB, t => swap(t, "if (entry.rows.some(item => item.state === 'rebuilding')) return false", ''), () => storeSuite(overlay[LIB])],
  ['exchanged keeps the old id', LIB, t => swap(t, 'slideId: newId ?? item.slideId, n: n ?? item.n', 'n: n ?? item.n'), () => storeSuite(overlay[LIB])],
  ['the yes is not sent', LIB, t => swap(t, 'if (data.person_said_yes === true) out[SIMPLE_SLIDE_WIRE.yes] = true', ''), () => moduleSuite(overlay[LIB])],
  ['gone keeps the row', LIB, t => swap(t, "if (outcome === 'gone') return null", "if (outcome === 'gone') return item"), () => storeSuite(overlay[LIB])],
  ['the hook reads the frames with the switch off', WS, t => swap(t, 'if (STUDIO_SIMPLE_SLIDE_ENABLED && parsedMessage.session_id === socketSessionId', 'if (parsedMessage.session_id === socketSessionId'), () => socketSuite({ ws: overlay[WS], quick: true })],
  ['the hook sets the send with the switch off', WS, t => swap(t, 'if (STUDIO_SIMPLE_SLIDE_ENABLED) studioSimpleSlides.bus.send', 'if (true) studioSimpleSlides.bus.send'), () => socketSuite({ ws: overlay[WS], quick: true })],
  ['the answer carries on into the messages', LIB, t => swap(t, "store.answered(sessionId, frame.payload); return 'consumed'", "store.answered(sessionId, frame.payload); return 'carry'"), () => storeSuite(overlay[LIB])],
  ['the button sends on another session\'s socket', WS, t => swap(t, " || sessionIdRef.current !== sessionId) return false; try { socket.send(JSON.stringify(rebuildSimpleSlideFrame", ") return false; try { socket.send(JSON.stringify(rebuildSimpleSlideFrame"), () => socketSuite({ ws: overlay[WS], quick: true })],
  ['the card ignores the switch', CARD, t => swap(t, 'return STUDIO_SIMPLE_SLIDE_ENABLED ? entry : null', 'return entry').replace('useState<SimpleSlideEntry | null>(() => (STUDIO_SIMPLE_SLIDE_ENABLED ? store.get(sessionId) : null))', 'useState<SimpleSlideEntry | null>(() => store.get(sessionId))'), () => threadSuite({ [CARD]: overlay[CARD] }, true)],
  ['failed hides the button', CARD, t => swap(t, 'if (!simpleSlideCanRebuild(row) || !canSend) return null // tried', 'if (!simpleSlideCanRebuild(row) || !canSend || row.note) return null // tried'), () => cardSuite({ [CARD]: overlay[CARD] }, true)],
  ['the card at the outline', LIB, t => swap(t, 'if (rows[i].anchor) { at = i; break }', 'if (rows[i].ready) { at = i; break }'), () => moduleSuite(overlay[LIB])],
  ['the mark without the Studio shell', STRIP, t => swap(t, '{STUDIO_SIMPLE_SLIDE_ENABLED && STUDIO_THUMBNAILS && slide.slideId ?', '{STUDIO_SIMPLE_SLIDE_ENABLED && slide.slideId ?'), () => stripSuite({ [STRIP]: overlay[STRIP] }, true)],
  ['the mark stays after a rebuild', LIB, t => swap(t, "export const simpleSlideMarked = (row: SimpleSlideRow): boolean => row.state !== 'rebuilt'", 'export const simpleSlideMarked = (row: SimpleSlideRow): boolean => true'), () => stripSuite({ [LIB]: overlay[LIB] }, true)],
  ['a marked line that is not marked', THREAD, t => swap(t, ' // STUDIO-SIMPLE-SLIDE: the card closes that reply', ''), () => sourcesSuite()],
]
announce = false
const caught = []
for (const [name, rel, mutate, suite] of MUTANTS) {
  for (const key of Object.keys(overlay)) delete overlay[key]
  overlay[rel] = mutate(fs.readFileSync(path.join(root, rel), 'utf8'))
  let failed = false
  const started = Date.now()
  try { await suite() } catch { failed = true }
  if (process.env.SIMPLE_DEBUG) console.log(`  mutant "${name}": ${failed ? 'caught' : 'NOT caught'} in ${((Date.now() - started) / 1000).toFixed(1)} s`)
  delete overlay[rel]
  if (!failed) throw new Error(`MUTANT NOT CAUGHT: ${name}`)
  caught.push(name)
}
announce = true
checks += caught.length
console.log(`ok  H. mutants (${caught.length} of ${MUTANTS.length} caught)`)
console.log(`\nstudio simple slide: ${checks} checks passed`)
