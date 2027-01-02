// DECK-1 (web-guard contract addition A, CHIEF CA2-651): proof of NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (the string "true", default off, build-time).
// When Studio itself put ready-made words in the message box, the message it sends carries them as data.app_text, so that Director does not count them as typed by the person.
//   lib/studio-app-text.ts (the pure rules and the page's memory), hooks/use-studio-app-text.ts (keeps the memory in step with the box), marked lines in app/builder/page.tsx,
//   components/builder/chat/studio-chat-commands.tsx and hooks/use-deckster-websocket-v2.ts, and the .env.example block.
//
//   A. The module, function by function: the flag, the list (blank, repeat, no cap, no string ever cut, a long one whole), place (replace / append), emptied, spent, refilled, carried, copied, what a message carries,
//      the limits (51 in a box, 50 past, 100 sessions), the stored form, the memory in a page with a sessionStorage (written at once, read back by another page load, "unsure" when it cannot be read), flag off.
//   B. The hook with real effects: nothing cleared at mount, nothing in the commit where the session changes, a box emptied (to the past), a box refilled (an undo), a box that goes with the person, the first id of a new session.
//   C. The REAL socket hook, base and this tree: flag off puts the same bytes on the socket as uat for the same sends (appText in the options or not); flag on adds data.app_text only when something was listed, whole, never cut.
//   D. The REAL page code (taken out of app/builder/page.tsx by its syntax tree, run with the real module): Director's prefill (put in the box, auto-sent two ways), the staged brief, a starter, the template ingest line, the
//      typed send (the box's own words carry the box's strings; any message carries the string that stands in it; spent only by the box's own message that went), the manual deck's hand-over effect.
//   H. The REAL hand-over hook: a brief put back in the box after a failed send is held again.
//   E. The REAL composer: a "/" command's pre-filled words are appended to the memory.
//   S. THE PERSON'S SIDE (the real composer-draft hook, this change's hook and module, the page's own typed send / starter / hand-over effect, a fake sessionStorage that survives a reload): a session hop, a reload, an undo,
//      a flow-control put-back, a manual deck's hand-over, more than ten strings, a spoken turn; the person's own words kept; a starter sent and typed again; a memory that cannot be read; the flag off.
//      APP_TEXT_CASES=1 prints one line per case (to see which cases a different tree fails).
//   F. The sources: every site where Studio puts text in the box is accounted for, every marked line is an insertion that carries the marker, stripping gives uat's files byte for byte, the gates,
//      .env.example, the registry, the scope, no secrets.
//   G. MUTANTS: every one of them must be caught.
//
//   node scripts/test-studio-app-text.mjs
//
// Offline: no socket, fetch or timer of its own (the harness's host network guard is installed; the hook runs on the harness's fake socket and clock). git is read for the base's files only.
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
import * as extract from './studio-chat-harness/page-extract.mjs'
import * as strip from './studio-app-text-strip.mjs'
import { stripMaiVoice21 } from './studio-mai-voice-21-strip.mjs' // MAI-VOICE-21: this change's lines come out of every file this proof reads, first
import { undo118UploadFormats } from './studio-118-upload-formats-strip.mjs' // JOIN3-STRIP: peel Piece 118 lines from taught chat-v2/knowledge proofs before APP-TEXT-MARK checks
import { stripJoinStudio3 } from './studio-join3-strip.mjs' // JOIN3-STRIP: peel Join-3 hunks (054/028/etc.) from page/hook/registry before APP-TEXT-MARK checks
import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs' // JOIN3-STRIP: peel Piece 046 lines from app/builder/page.tsx before APP-TEXT-MARK checks
import { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs' // JOIN3-STRIP
import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs' // JOIN3-STRIP
import { stripSpendableCredits076Later } from './studio-076-spendable-credits-strip.mjs' // JOIN3-STRIP
import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs' // JOIN3-STRIP
import { stripStopCapability057Later } from './studio-057-stop-capability-strip.mjs' // JOIN3-STRIP

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const release = installHostNetworkGuard(net, dns)
let checks = 0
const ok = (condition, message) => { checks++; assert.ok(condition, message) }
const eq = (actual, expected, message) => { checks++; assert.deepEqual(actual, expected, message) }
let announce = true // false while the mutants run
const overlay = {} // the mutants of the sources suite put a changed text here
const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : stripMaiVoice21(rel, stripJoinStudio3(rel, undo046BrandOwner(rel, stripStopCapability057Later(rel, stripRealLimit051Later(rel, stripSpendableCredits076Later(rel, stripManualGeometry111R2Later(rel, stripCloseDeck058Later(rel, undo118UploadFormats(rel, fs.readFileSync(path.join(root, rel), 'utf8'))))))))))) // MAI-VOICE-21
// React and the offline host are loaded AFTER NODE_ENV is set above.
const React = require('react')
const { createModuleLoader } = await import('./studio-chat-harness/module-loader.mjs')
const { Root } = await import('./studio-chat-harness/mini-react.mjs')
const { mountComposer } = await import('./studio-chat-harness/composer-mount.mjs')
const registry = await import('./studio-later-changes.mjs')
const macrotask = () => new Promise(resolve => setImmediate(resolve))
const plain = value => JSON.parse(JSON.stringify(value === undefined ? null : value))

const LIB = 'lib/studio-app-text.ts'
const HOOK_FILE = 'hooks/use-studio-app-text.ts'
const WS = 'hooks/use-deckster-websocket-v2.ts'
const PAGE = 'app/builder/page.tsx'
const COMMANDS = 'components/builder/chat/studio-chat-commands.tsx'
const HANDOFF_HOOK = 'hooks/use-studio-new-deck-handoff-send.ts'
const ENV_EXAMPLE = '.env.example'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const FLAG = 'NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED'
const ON = { [FLAG]: 'true' }
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] })
const hasBase = (() => { try { git('cat-file', '-e', `${strip.APP_TEXT_BASE_COMMIT}^{commit}`); return true } catch { return false } })()
const baseFile = rel => git('show', `${strip.APP_TEXT_BASE_COMMIT}:${rel}`)
const SPELLINGS = [['unset', {}], ['false', { [FLAG]: 'false' }], ['TRUE', { [FLAG]: 'TRUE' }], ['1', { [FLAG]: '1' }], [' true', { [FLAG]: ' true' }], ['yes', { [FLAG]: 'yes' }], ['empty', { [FLAG]: '' }]]

function compile(text, fileName) {
  const out = ts.transpileModule(text, { fileName, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, isolatedModules: true } })
  const errors = (out.diagnostics ?? []).filter(item => item.category === ts.DiagnosticCategory.Error)
  if (errors.length) throw new Error(`${fileName} does not transpile: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
  return out.outputText
}
// The module is import-free: a bare function scope, a fake process, nothing to require.
function loadLib(env = ON, text = read(LIB), win = undefined) {
  const module = { exports: {} }
  new Function('module', 'exports', 'require', 'process', 'window', compile(text, LIB))(module, module.exports, () => { throw new Error('the module must stay import-free') }, { env }, win)
  return module.exports
}
// Read one repo file as `text` while `fn` runs (the loader reads files through fs).
function withFileText(overrides, fn) {
  const original = fs.readFileSync
  fs.readFileSync = function (file, ...rest) {
    const rel = typeof file === 'string' ? path.relative(root, file) : ''
    return Object.prototype.hasOwnProperty.call(overrides, rel) && overrides[rel] !== null ? overrides[rel] : original.call(this, file, ...rest)
  }
  try { return fn() } finally { fs.readFileSync = original }
}
const LONG = 'L'.repeat(25000)

// ============================================================================================================================================
// A. The module
// ============================================================================================================================================
const KEY = 'deckster_studio_app_text_v1'
const snap = store => ({ current: Object.fromEntries([...store.current].map(([key, list]) => [key, [...list]])), past: [...store.past] })
function memStorage(options = {}) {
  const map = new Map(), log = []
  return {
    map, log,
    getItem(key) { log.push(['get', key]); if (options.throwGet) throw new Error('blocked'); return map.has(key) ? map.get(key) : null },
    setItem(key, value) { log.push(['set', key]); if (options.throwSet && options.throwSet(String(value))) throw new Error('quota'); map.set(key, String(value)) },
    removeItem(key) { log.push(['remove', key]); map.delete(key) },
    key(index) { return [...map.keys()][index] ?? null },
    get length() { return map.size },
  }
}
const DRAFT_PREFIX = 'deckster_composer_draft_v1_'
const record = (current = [], past = [], unsure = false) => JSON.stringify({ v: 1, ...(unsure ? { u: 1 } : {}), current, past })
function libSuite(libText = read(LIB)) {
  for (const [name, env] of SPELLINGS) eq(loadLib(env, libText).STUDIO_APP_TEXT_MARK_ENABLED, false, `flag off: ${name}`)
  const L = loadLib(ON, libText)
  eq(L.STUDIO_APP_TEXT_MARK_ENABLED, true, 'flag on: the string "true"')
  eq([L.APP_TEXT_KEEP_PER_BOX, L.APP_TEXT_PAST_KEPT, L.APP_TEXT_SESSIONS_KEPT, L.APP_TEXT_STORAGE_KEY], [51, 50, 100, KEY], 'a box keeps 51 (Director takes 50: more is "not typed"), the past 50, 100 sessions, one versioned key')
  eq([L.appTextKey('s1'), L.appTextKey(null), L.appTextKey(undefined), L.appTextKey('new'), L.appTextKey('')], ['s1', '*', '*', '*', '*'], 'a session\'s key is its id; no id (or "new") is one shared key')

  // -- the list ---------------------------------------------------------------------------------------------------------------------------
  eq(plain(L.appTextList(['a', 'b'])), ['a', 'b'], 'a list keeps its order')
  eq(plain(L.appTextList(['a', '', '  ', null, 7, undefined, {}, 'b', 'a'])), ['a', 'b'], 'blank and non-string entries go, a repeat is kept once (the first)')
  eq([plain(L.appTextList(null)), plain(L.appTextList('abc')), plain(L.appTextList({ 0: 'a' })), plain(L.appTextList(undefined))], [[], [], [], []], 'anything that is not a list is nothing')
  eq(plain(L.appTextList(['  padded  ', 'tail '])), ['  padded  ', 'tail '], 'a string is exact: its spaces are its own (a cut or a trim would not be found in the text)')
  const sixty = Array.from({ length: 60 }, (_, i) => `s${i + 1}`)
  eq(plain(L.appTextList(sixty)), sixty, 'no cap on the list: sixty strings are sixty (Director counts a turn with more than 50 as not typed)')
  eq(L.appTextList([LONG])[0], LONG, 'a string longer than 20,000 characters goes whole, never cut')
  eq(L.appTextList([LONG, 'x'])[0].length, 25000, 'and stays whole beside others')
  const before = ['a', 'a', 'b']; L.appTextList(before); eq(before, ['a', 'a', 'b'], 'the list given is not changed')

  // -- placed: replace and append ---------------------------------------------------------------------------------------------------------
  const S0 = L.EMPTY_APP_TEXT
  eq(snap(L.appTextPlaced(S0, 'Hello', 'replace', 's1')), { current: { s1: ['Hello'] }, past: [] }, 'a placement is kept under its session')
  const replaced = L.appTextPlaced(L.appTextPlaced(S0, 'A', 'replace', 's1'), 'B', 'replace', 's1')
  eq(snap(replaced), { current: { s1: ['B'] }, past: ['A'] }, 'replace: the box holds exactly the new text; the older string goes to the past, not away')
  eq(snap(L.appTextPlaced(replaced, 'B', 'replace', 's1')), snap(replaced), 'replace with the same text: nothing moves')
  const appended = L.appTextPlaced(L.appTextPlaced(S0, 'A', 'append', 's1'), 'B', 'append', 's1')
  eq(snap(appended), { current: { s1: ['A', 'B'] }, past: [] }, 'append: the box\'s list grows')
  eq(snap(L.appTextPlaced(appended, 'A', 'append', 's1')).current.s1, ['A', 'B'], 'the same string twice is one entry')
  eq(snap(L.appTextPlaced(L.appTextPlaced(S0, 'A', 'append', 's1'), 'B', 'append', 's2')), { current: { s1: ['A'], s2: ['B'] }, past: [] }, 'another session has its own box')
  eq(L.appTextPlaced(appended, '   ', 'replace', 's1') === appended && L.appTextPlaced(appended, null, 'append', 's1') === appended && L.appTextPlaced(appended, 7, 'append', 's1') === appended, true, 'a blank or non-string text places nothing (the same store comes back)')
  eq(snap(L.appTextPlaced(S0, 'A', 'append', null)), { current: { '*': ['A'] }, past: [] }, 'a placement before any session id is kept under the no-id key')
  const many = Array.from({ length: 12 }, (_, i) => `p${i + 1}`).reduce((store, text) => L.appTextPlaced(store, text, 'append', 's1'), S0)
  eq(snap(many).current.s1.length, 12, 'twelve appends: all twelve (no cap of ten)')
  const over = Array.from({ length: 53 }, (_, i) => `p${i + 1}`).reduce((store, text) => L.appTextPlaced(store, text, 'append', 's1'), S0)
  eq([snap(over).current.s1.length, snap(over).current.s1[0], snap(over).current.s1.at(-1), snap(over).past], [51, 'p3', 'p53', ['p1', 'p2']], '53 appends: the box keeps the newest 51 and the two oldest are in the past (a list of 51 is sent whole: Director counts it as not typed)')
  eq(L.appTextPlaced(S0, LONG, 'replace', 's1').current.get('s1')[0], LONG, 'a long string is placed whole')

  // -- emptied, spent, refilled -----------------------------------------------------------------------------------------------------------
  eq(snap(L.appTextEmptied(appended, 's1')), { current: {}, past: ['A', 'B'] }, 'emptied: what the box held has left it, to the past, in order')
  ok(L.appTextEmptied(appended, 's2') === appended && L.appTextEmptied(S0, 's1') === S0, 'emptied: a box that holds nothing changes nothing')
  eq(snap(L.appTextSpent(appended, ['A'], 's1')), { current: { s1: ['B'] }, past: ['A'] }, 'spent: only the strings that went leave the box (to the past); one placed since stays')
  ok(L.appTextSpent(appended, [], 's1') === appended && L.appTextSpent(appended, undefined, 's1') === appended && L.appTextSpent(appended, ['zzz'], 's1') === appended && L.appTextSpent(appended, ['A'], 's2') === appended, 'spent with nothing, with a string not held, or from another session: the same store')
  eq(snap(L.appTextSpent(appended, ['A', 'B'], 's1')), { current: {}, past: ['A', 'B'] }, 'spent: all of them')
  const gone = { current: new Map([['s1', ['B']]]), past: ['Q', 'A', 'Z'] }
  eq(snap(L.appTextRefilled(gone, 'my A is here', 's1')), { current: { s1: ['B', 'A'] }, past: ['Q', 'Z'] }, 'refilled: a past string that stands in the new words is back in the box (an undo)')
  ok(L.appTextRefilled(gone, 'nothing of it', 's1') === gone, 'refilled with no past string in the words: the same store')
  ok(L.appTextRefilled({ current: new Map(), past: ['  '] }, '   x', 's1').current.size === 0, 'a blank past string is never taken back')

  // -- carried, copied --------------------------------------------------------------------------------------------------------------------
  const two = { current: new Map([['a', ['A']], ['b', ['B']]]), past: ['P'] }
  eq(snap(L.appTextCarried(two, 'a', 'b')), { current: { b: ['B', 'A'] }, past: ['P'] }, 'carried: the box went with the person: a\'s strings join b\'s, a has none left, the past is as it was')
  ok(L.appTextCarried(two, 'a', 'a') === two && L.appTextCarried(two, 'z', 'b') === two, 'carried: the same session, or a box with nothing: the same store')
  eq(snap(L.appTextCarried({ current: new Map([['*', ['A']]]), past: [] }, null, 's5')), { current: { s5: ['A'] }, past: [] }, 'the first id of a new session takes the no-id box along')
  eq(snap(L.appTextCopied(two, 'a', 'c')), { current: { a: ['A'], b: ['B'], c: ['A'] }, past: ['P'] }, 'copied: the source keeps its box, the new session holds a copy')
  ok(L.appTextCopied(two, 'z', 'c') === two && L.appTextCopied(two, 'a', 'a') === two, 'copied: nothing to copy, the same store')

  // -- what a message carries -------------------------------------------------------------------------------------------------------------
  const st = { current: new Map([['s1', ['Box A', 'Box B ']], ['s2', ['Other session']]]), past: ['Old past', '  ', 'Box A'] }
  eq(plain(L.appTextFor(st, 'whatever the person typed', true, 's1')), ['Box A', 'Box B '], 'the box\'s own text carries every string placed in it, found in the text or not')
  eq(plain(L.appTextFor(st, 'whatever the person typed', false, 's1')), [], 'any other message (a spoken turn) carries none that is not standing in it')
  eq(plain(L.appTextFor(st, 'a spoken Old past and Other session now', false, 's1')), ['Old past', 'Other session'], 'a string of the past or of another session\'s box that stands exactly in the message is listed')
  eq(plain(L.appTextFor(st, 'Box A and old past', true, 's1')), ['Box A', 'Box B '], 'a string in the box and in the past is listed once')
  eq(plain(L.appTextFor(st, 'old past', true, 's1')), ['Box A', 'Box B '], 'standing in the message is exact: the case matters')
  eq(plain(L.appTextFor(st, 'Other session', true, 's9')), ['Other session'], 'a box with no strings of its own: only what stands in the message')
  eq([plain(L.appTextFor(st, '', true, 's2')), plain(L.appTextFor(st, undefined, true, 's2')), plain(L.appTextFor(L.EMPTY_APP_TEXT, 'x', true, 's1'))], [['Other session'], ['Other session'], []], 'no message text: the box\'s strings only; nothing held: nothing')

  // -- the limits of the memory -----------------------------------------------------------------------------------------------------------
  const sixtyPast = sixty.reduce((store, text) => L.appTextEmptied(L.appTextPlaced(store, text, 'replace', 's1'), 's1'), S0)
  eq([snap(sixtyPast).past.length, snap(sixtyPast).past[0], snap(sixtyPast).past.at(-1)], [50, 's11', 's60'], 'the past keeps the newest 50')
  const sessions = Array.from({ length: 101 }, (_, i) => `x${i + 1}`).reduce((store, id) => L.appTextPlaced(store, `text of ${id}`, 'replace', id), S0)
  eq([sessions.current.size, sessions.current.has('x1'), sessions.current.has('x101'), sessions.past], [100, false, true, ['text of x1']], '101 sessions: the oldest session\'s strings go to the past (still listed when they stand in a message)')

  // -- the stored form --------------------------------------------------------------------------------------------------------------------
  eq(L.appTextSerialized(L.EMPTY_APP_TEXT, false), record(), 'the empty record')
  eq(L.appTextSerialized(two, true), record([['a', ['A']], ['b', ['B']]], ['P'], true), 'the record names sessions, strings and "unsure"')
  const parsed = L.appTextParsed(L.appTextSerialized(two, true))
  eq([snap(parsed.store), parsed.unsure], [snap(two), true], 'a stored record reads back whole')
  eq(L.appTextParsed(record([['a', ['A', 'A', ' ']], ['b', []]], ['P'])).store.current.get('a').length, 1, 'a stored list is cleaned the same way (a repeat, a blank) and an empty box is no entry')
  for (const [what, raw] of [['nothing', null], ['not text', 7], ['not JSON', '{nope'], ['a bare word', 'x'], ['an empty object', '{}'], ['another version', '{"v":2,"current":[],"past":[]}'], ['current as an object', '{"v":1,"current":{},"past":[]}'],
    ['a pair of one', '{"v":1,"current":[["s"]],"past":[]}'], ['a number in a box', '{"v":1,"current":[["s",[1]]],"past":[]}'], ['a number in the past', '{"v":1,"current":[],"past":[1]}'], ['a box that is not a list', '{"v":1,"current":[["s","x"]],"past":[]}'], ['null', 'null']]) {
    eq(L.appTextParsed(raw), null, `a stored record that is not whole is refused: ${what}`)
  }

  // -- the wire field ---------------------------------------------------------------------------------------------------------------------
  const data = { text: 'hi' }
  ok(L.addAppTextField(data, ['A', 'B']) === data, 'the field is added in place')
  eq(plain(data), { text: 'hi', app_text: ['A', 'B'] }, 'data.app_text: the exact strings')
  for (const none of [undefined, null, [], [''], ['  '], 'abc', [1, null], {}]) eq(plain(L.addAppTextField({ text: 'hi' }, none)), { text: 'hi' }, `no field for ${JSON.stringify(none)}`)
  eq(L.addAppTextField({}, [LONG]).app_text[0].length, 25000, 'a long string goes on the wire whole')
  eq(plain(L.addAppTextField({}, sixty).app_text), sixty, 'sixty strings on the wire: all sixty, never cut to fit (Director then counts the turn as not typed)')
  eq(plain(L.appTextOnly('Make a deck')), { appText: ['Make a deck'] }, 'a message Studio wrote whole: the text is the one string')
  eq(plain(L.appTextOnly('  ')), { appText: [] }, 'a blank one lists nothing')
  for (const [name, env] of SPELLINGS) eq(plain(loadLib(env, libText).appTextOnly('Make a deck')), {}, `appTextOnly with the flag off (${name}): nothing`)

  // -- the page's memory, flag on, with the storage ----------------------------------------------------------------------------------------
  {
    const storage = memStorage()
    const on = loadLib(ON, libText, { sessionStorage: storage })
    const forSend = (text, box = true) => plain(on.appTextForSend(text, box))
    eq(storage.log.length, 0, 'nothing touches the storage before the page asks')
    on.appTextMounted('s1')
    eq([storage.map.get(KEY), storage.log.map(item => item[0])], [record(), ['get', 'set']], 'the first look reads the key and, finding none, writes the empty record (a key that is missing later means the memory was lost)')
    eq(forSend('x'), [], 'nothing placed: nothing to send')
    on.placeAppText('Prefill A'); eq(forSend('Prefill A and mine'), ['Prefill A'], 'placed in the page\'s session')
    eq(storage.map.get(KEY), record([['s1', ['Prefill A']]]), 'and stored at once')
    on.placeAppText('Starter B'); eq([forSend('Starter B'), plain(on.appTextMemory().past)], [['Starter B'], ['Prefill A']], 'a second placement replaces the box: the older string is in the past')
    eq(forSend('typed over it'), ['Starter B'], 'the box\'s own words list the string even when it is no longer in them')
    eq(forSend('a spoken Prefill A now', false), ['Prefill A'], 'a past string standing in a spoken message is listed')
    on.appendAppText('Add a slide after slide 3 about '); eq(forSend('x'), ['Starter B', 'Add a slide after slide 3 about '], 'a command\'s words are appended')
    on.appTextSent(['Starter B']); eq(forSend('x'), ['Add a slide after slide 3 about '], 'the strings that went are spent: they leave the box')
    eq(plain(on.appTextMemory().past).includes('Starter B'), true, 'to the past')
    on.appTextMovedTo('s2', false); eq([forSend('x'), plain(on.appTextMemory().current)], [[], { s1: ['Add a slide after slide 3 about '] }], 'another session: its own box is empty, the first box is kept under its session')
    on.appTextMovedTo('s1', false); eq(forSend('x'), ['Add a slide after slide 3 about '], 'back: the strings are there')
    on.placeAppText('For the new one', 's3'); on.appTextMovedTo('s3', true)
    eq([forSend('x'), plain(on.appTextMemory().current.s1)], [['For the new one'], ['Add a slide after slide 3 about ']], 'a placement for a session the page has not moved to yet, then the move to it with the box set by Studio: nothing is carried along')
    on.clearAppText(); eq([forSend('x'), plain(on.appTextMemory().past).includes('For the new one')], [[], true], 'cleared: to the past')
    on.placeAppText('   '); eq(Object.keys(on.appTextMemory().current).includes('s3'), false, 'a blank placement is nothing')
    // another page load: the same storage, the same memory
    const again = loadLib(ON, libText, { sessionStorage: storage })
    again.appTextMounted('s1')
    eq(plain(again.appTextMemory().current), plain(on.appTextMemory().current), 'a reload reads the same memory back')
    eq(plain(again.appTextMemory().past), plain(on.appTextMemory().past), 'and the same past')
    // hop with the box: the strings go with it
    again.placeAppText('Carry me'); again.appTextMovedTo('s7', true)
    eq(plain(again.appTextForSend('x', true)), ['Carry me'], 'a box with words that goes to another session (nothing set it there) takes its strings along')
    again.appTextMovedTo('s8', false); again.appTextMovedTo('s7', false)
    eq(plain(again.appTextForSend('x', true)), ['Carry me'], 'and a box that was emptied by the move leaves them in place')
    // a note that is used up: it stops one hop only
    const q = loadLib(ON, libText, { sessionStorage: memStorage() })
    q.appTextMounted('p0'); q.placeAppText('In p0'); q.placeAppText('For x1', 'x1'); q.appTextMovedTo('y1', true); q.appTextMovedTo('x1', true)
    eq(plain(q.appTextMemory().current), { x1: ['For x1', 'In p0'] }, 'a note that Studio set the box for x1 stops the carry of that hop only: the next hop to x1 with words takes the box along')
    // the restored draft
    again.appTextRestored('s9', 'A restored draft'); again.appTextMovedTo('s9', true)
    eq([plain(again.appTextForSend('A restored draft', true)), plain(again.appTextMemory().current.s7)], [[], ['Carry me']], 'a draft restored over the box (memory sure) lists nothing of its own and takes nothing along')
    // the handoff
    again.appTextHandoff('s7', 's20'); eq([plain(again.appTextForSend('x', true, 's20')), plain(again.appTextForSend('x', true, 's7'))], [['Carry me'], ['Carry me']], 'a hand-over copies the source\'s box to the new session')
    again.appTextHandoff('s7', 's20'); eq(plain(again.appTextForSend('x', true, 's20')), ['Carry me'], 'twice is the same')
    again.appTextSent(['Carry me'], 's20'); eq([plain(again.appTextForSend('x', true, 's20')), plain(again.appTextForSend('x', true, 's7'))], [[], ['Carry me']], 'sent from the new session: it leaves that box only')
    again.clearAppText('s7'); eq(plain(again.appTextForSend('x', true, 's7')), [], 'cleared for a named session')
  }

  // -- found in a message: line breaks and the ends do not hide a string ---------------------------------------------------------------------
  {
    const on = loadLib(ON, libText, { sessionStorage: memStorage() })
    on.appTextMounted('s1')
    const forms = [['an end space', 'Make a deck about '], ['an end line break', 'Draft a board update\n'], ['an end \\r\\n', 'Intro\r\nSecond line\r\n'], ['a line break inside', 'Line one\r\nline two'], ['a lone \\r', 'Old\rMac']]
    for (const [what, string] of forms) {
      const trimmed = string.replace(/\r\n?/g, '\n').trim()
      for (const [how, store] of [['in the box of another session', () => { on.appTextMovedTo('s2', false); on.placeAppText(string, 's2'); on.appTextMovedTo('s1', false) }], ['in the past', () => { on.placeAppText(string); on.clearAppText() }]]) {
        store()
        eq(plain(on.appTextForSend(trimmed, false)), [string], `${what}, ${how}: the trimmed message is found (the ORIGINAL string is listed)`)
        eq(plain(on.appTextForSend(`${string.replace(/\r\n?/g, '\n')}`, false)), [string], `${what}, ${how}: the textarea's own form (\\r\\n read as \\n) is found`)
        eq(plain(on.appTextForSend(`please ${trimmed}`, false)), [string], `${what}, ${how}: with words before it`)
        eq(plain(on.appTextForSend(trimmed.replace(/\n/g, '\r\n'), false)), [string], `${what}, ${how}: a message with \\r\\n for its line breaks is found too`)
        on.clearAppText('s2'); on.clearAppText('s1')
      }
    }
    // the sites that compare: refilled (a box that goes from empty to words takes the past strings back)
    for (const [what, string] of forms) {
      const store = L.appTextPlaced(L.EMPTY_APP_TEXT, string, 'replace', 'a')
      const emptied = L.appTextEmptied(store, 'a')
      const trimmed = string.replace(/\r\n?/g, '\n').trim()
      eq(plain(L.appTextRefilled(emptied, trimmed, 'a').current.get('a')), [string], `${what}: a box refilled with the trimmed or normalised words takes the string back`)
      eq(plain(L.appTextRefilled(emptied, `${trimmed} more`, 'a').past), [], `${what}: and it leaves the past`)
      eq(plain(L.appTextRefilled(emptied, trimmed.replace(/\n/g, '\r\n'), 'a').current.get('a')), [string], `${what}: a box refilled with \\r\\n line breaks takes the string back`)
    }
    eq(plain(L.appTextFor(L.appTextPlaced(L.EMPTY_APP_TEXT, 'Make a deck about ', 'replace', 'a'), 'Make a deck', false, 'b')), [], 'a string whose words are not all in the message is not listed')
    eq(plain(L.appTextFor(L.EMPTY_APP_TEXT, 'x', true, 'a')), [], 'an empty memory lists nothing')
  }

  // -- what leaves with the box (its own last words), and what arrives at once (strings come back) ------------------------------------------------
  {
    const P = 'Draft a board update for the team', T = 'Draft a short update for the team'
    const placed = L.appTextPlaced(L.EMPTY_APP_TEXT, P, 'replace', 'a')
    const past = store => plain(store.past), cur = (store, key = 'a') => plain(store.current.get(key) ?? [])
    eq(L.APP_TEXT_ARRIVAL_CHARS, 12, 'words arrive at once from 12 characters of growth in one commit')
    eq(past(L.appTextEmptied(placed, 'a', T)), [P, T], 'emptied: the strings and the words the box held go to the past (the edited text is found again by an undo)')
    eq(past(L.appTextEmptied(placed, 'a', 'Draft')), [P], 'one word: left out (a single short word listed would be cut out of the middle of other words)')
    eq(past(L.appTextEmptied(placed, 'a', 'Two words')), [P, 'Two words'], 'two words: kept')
    eq(past(L.appTextEmptied(placed, 'a', `  ${P}\r\n`)), [P], 'the words that are the string itself (compared form): not added again')
    eq(past(L.appTextEmptied(placed, 'a', '   ')), [P], 'blank words: nothing added')
    eq(past(L.appTextEmptied(placed, 'a')), [P], 'no words given: the strings only')
    eq(past(L.appTextEmptied(L.EMPTY_APP_TEXT, 'a', T)), [], 'a box that held no strings: nothing is kept (typed words are not remembered)')
    eq(past(L.appTextSpent(placed, [P], 'a', T)), [P, T], 'a send that went: the same')
    eq(past(L.appTextSpent(placed, ['Other'], 'a', T)), [], 'a send that carried none of the strings of the box: nothing')
    eq(past(L.appTextSpent(placed, [P], 'a')), [P], 'a send with no words given: the strings only')
    const emptied = L.appTextEmptied(placed, 'a', T)
    eq([cur(L.appTextRefilled(emptied, T, 'a')), past(L.appTextRefilled(emptied, T, 'a'))], [[P, T], []], 'the edited words come back (an undo): the box holds the string and the words')
    eq(cur(L.appTextRefilled(emptied, 'Draft a plan', 'a')), [], 'two words in a row in common ("draft a"), no run of 3: nothing comes back')
    eq(cur(L.appTextRefilled(emptied, 'Draft a short update', 'a')), [T], 'a run of 3 shared with the edited words: they come back (the string does not share it)')
    eq(cur(L.appTextRefilled(emptied, 'We need a board update', 'a')), [P], 'exactly 3 words in a row shared with the string: the string comes back, not the edited words')
    eq(cur(L.appTextRefilled(emptied, 'Draft a plan, then a board of the team', 'a')), [], 'words shared but never 3 in a row: nothing comes back')
    eq(cur(L.appTextRefilled(emptied, 'A  BOARD\r\nUPDATE now', 'a')), [P], 'letter case and any white space (a line break too) are alike')
    eq(cur(L.appTextRefilled(emptied, 'We need a board update now', 'a', 'We need a board update')), [], 'a run the box already had before is not new: nothing comes back')
    eq(cur(L.appTextRefilled(emptied, 'We need a board update now', 'a', 'We need')), [P], 'a run the box did not have before is new')
    eq(cur(L.appTextRefilled(L.appTextEmptied(L.appTextPlaced(L.EMPTY_APP_TEXT, 'Two words', 'replace', 'a'), 'a'), 'oops, Two words', 'a')), ['Two words'], 'a past string of two words comes back by standing in the new text, as before')
    const long = Array.from({ length: 200 }, (_, i) => `Section ${i + 1} covers topic ${i + 1} in depth.`).join(' ')
    const cutLong = long.slice(0, 1000).trim()
    const longPast = L.appTextEmptied(L.appTextPlaced(L.EMPTY_APP_TEXT, long, 'replace', 'a'), 'a', long)
    eq([past(longPast).length, cur(L.appTextRefilled(longPast, cutLong, 'a')).length], [1, 1], 'a placed text of over 1000 characters, cut at 1000 by Resume and put back: the string comes back (the cut text does not hold it, but shares runs with it)')
    // a part of the words still held in another session's box, arriving here
    const SEVEN = 'Make a deck about growth in Europe'
    const holdA = L.appTextPlaced(L.EMPTY_APP_TEXT, SEVEN, 'replace', 'a')
    const copiedTo = L.appTextRefilled(holdA, 'a deck about growth', 'b')
    eq([cur(copiedTo, 'b'), cur(copiedTo, 'a'), past(copiedTo)], [[SEVEN], [SEVEN], []], 'a part (4 of 7 words) of what another session\'s box holds arrives here: the string is copied into this box, the other box keeps its own')
    eq(cur(L.appTextRefilled(holdA, 'a deck', 'b'), 'b'), [], 'two words of it: nothing')
    eq(cur(L.appTextRefilled(holdA, 'a deck about growth', 'a'), 'a'), [SEVEN], 'the same session: its own strings are as they were')
    eq(cur(L.appTextRefilled(holdA, 'a deck about growth now', 'b', 'a deck about growth'), 'b'), [], 'runs the box already had: nothing')
    eq(cur(L.appTextRefilled(holdA, `${SEVEN.toUpperCase()}!`, 'b'), 'b'), [SEVEN], 'the whole string (letter case alike) arriving in another session: copied too')
    {
      const S1 = 'Alpha beta gamma delta', S2 = 'Unrelated own string here', S3 = 'Epsilon zeta eta theta'
      let mixed = L.appTextPlaced(L.EMPTY_APP_TEXT, S1, 'replace', 'a')
      mixed = L.appTextPlaced(mixed, S3, 'replace', 'c'); mixed = L.appTextEmptied(mixed, 'c')
      mixed = L.appTextPlaced(mixed, S2, 'replace', 'b')
      const got = L.appTextRefilled(mixed, 'alpha beta gamma and epsilon zeta eta', 'b')
      eq([cur(got, 'b'), cur(got, 'a'), past(got)], [[S2, S3, S1], [S1], []], 'this session\'s own strings first, then the past strings (they leave the past), then the copies of the others\' (those keep theirs)')
    }
    // the bus remembers the words of the box send
    const bus = loadLib(ON, libText, { sessionStorage: memStorage() }); bus.appTextMounted('s1')
    bus.placeAppText(P); eq(plain(bus.appTextForSend(T, true)), [P], 'the edited box sends the string')
    bus.appTextSent([P]); eq(plain(bus.appTextMemory().past), [P, T], 'it went: the strings and the words of the box go to the past')
    bus.appTextSent([P]); eq(plain(bus.appTextMemory().past), [P, T], 'a second spend with nothing left changes nothing')
    bus.placeAppText('Another placed string'); bus.appTextSent(['Another placed string']); eq(plain(bus.appTextMemory().past), [P, T, 'Another placed string'], 'the words of a box send are used once: a later spend adds none')
    const other = loadLib(ON, libText, { sessionStorage: memStorage() }); other.appTextMounted('s1')
    other.placeAppText(P); other.appTextForSend(`please ${T}`, false); other.appTextSent([P]); eq(plain(other.appTextMemory().past), [P], 'a message that is not the box\'s own words leaves no words of the box in the past')
    const stale = loadLib(ON, libText, { sessionStorage: memStorage() }); stale.appTextMounted('s1')
    stale.placeAppText(P); stale.appTextForSend(T, true, 's2'); stale.appTextSent([P], 's1'); eq(plain(stale.appTextMemory().past), [P], 'the words are those of the box named: another session\'s box send is not used for this one')
    const named = loadLib(ON, libText, { sessionStorage: memStorage() }); named.appTextMounted('s1')
    named.placeAppText(P, 's2'); named.appTextForSend(T, true, 's2'); named.appTextSent([P], 's2'); eq(plain(named.appTextMemory().past), [P, T], 'and the words of that session\'s box when it is the one named')
    const gone = loadLib(ON, libText, { sessionStorage: memStorage() }); gone.appTextMounted('s1')
    gone.placeAppText(P, 'n1'); gone.appTextForSend(T, true, 'n1'); gone.clearAppText('n1'); eq(plain(gone.appTextMemory().past), [P, T], 'a hand-over send cleared from the new session\'s box: the strings and the words of that box')
    const mid = loadLib(ON, libText, { sessionStorage: memStorage() }); mid.appTextMounted('s1')
    mid.placeAppText(P); mid.appTextEmptiedBox('s1', T); eq(plain(mid.appTextMemory().past), [P, T], 'the hook\'s emptied box with its words: the strings and the words')
    mid.appTextFilledBox('s1', 'We need a board update now', 'We need a board update'); eq(plain(mid.appTextMemory().current), {}, 'words that arrive with a run the box already had: nothing comes back')
    mid.appTextFilledBox('s1', T, ''); eq(plain(mid.appTextMemory().current), { s1: [P, T] }, 'and the arrival of the words: both back in the box')
  }

  // -- a first use with a composer draft already stored: the memory is not sure ----------------------------------------------------------------
  {
    const firstLoad = (setup, text = 'A draft nobody can prove was typed') => {
      const storage = memStorage(); setup(storage)
      const U = loadLib(ON, libText, { sessionStorage: storage }); U.appTextRestored('s1', text); U.appTextMounted('s1')
      return { U, storage }
    }
    let r = firstLoad(s => s.map.set(`${DRAFT_PREFIX}u1_s1`, 'A draft nobody can prove was typed'))
    eq([r.U.appTextMemory().unsure, plain(r.U.appTextForSend('A draft nobody can prove was typed, edited', true)), r.storage.map.get(KEY)], [true, ['A draft nobody can prove was typed'], record([['s1', ['A draft nobody can prove was typed']]], [], true)], 'no record and a draft stored: unsure, the restored draft is listed whole, and the record says so')
    r = firstLoad(s => s.map.set(`${DRAFT_PREFIX}u1_other-session`, 'x'))
    eq(r.U.appTextMemory().unsure, true, 'a draft of ANY session counts')
    r = firstLoad(s => { s.map.set('deckster_session_v2_x', '{}'); s.map.set('some_other_key', 'y') })
    eq([r.U.appTextMemory().unsure, plain(r.U.appTextForSend('A draft nobody can prove was typed', true)), r.storage.map.get(KEY)], [false, [], record()], 'no record and no draft (other keys only): sure and empty, as before; a typed draft lists nothing')
    r = firstLoad(s => { s.map.set(KEY, record()); s.map.set(`${DRAFT_PREFIX}u1_s1`, 'Typed words after the record') })
    eq([r.U.appTextMemory().unsure, plain(r.U.appTextForSend('Typed words after the record', true))], [false, []], 'a record that is whole and a draft stored: sure (the draft was written after the record)')
    r = firstLoad(s => s.map.set(`${DRAFT_PREFIX}u1_s1`, 'x'))
    const second = loadLib(ON, libText, { sessionStorage: r.storage }); second.appTextMounted('s1')
    eq(second.appTextMemory().unsure, true, 'and the next page load keeps it unsure (stored in the record)')
    for (const [what, make] of [['a storage with no key() and length', () => { const s = memStorage(); return { getItem: k => s.getItem(k), setItem: (k, v) => s.setItem(k, v), removeItem: k => s.removeItem(k) } }], ['a storage whose key() throws', () => { const s = memStorage(); return { getItem: k => s.getItem(k), setItem: (k, v) => s.setItem(k, v), removeItem: k => s.removeItem(k), length: 1, key() { throw new Error('blocked') } } }], ['a storage whose length throws', () => { const s = memStorage(); return { getItem: k => s.getItem(k), setItem: (k, v) => s.setItem(k, v), removeItem: k => s.removeItem(k), get length() { throw new Error('blocked') }, key: () => null } }]]) {
      const U = loadLib(ON, libText, { sessionStorage: make() }); U.appTextMounted('s1')
      eq(U.appTextMemory().unsure, true, `${what}: nobody can prove there is no draft: unsure`)
    }
  }

  // -- the memory is not sure ---------------------------------------------------------------------------------------------------------------
  for (const [what, make] of [
    ['a record that is not JSON', () => { const s = memStorage(); s.map.set(KEY, '{broken'); return s }],
    ['a record of another version', () => { const s = memStorage(); s.map.set(KEY, '{"v":9}'); return s }],
    ['a storage that refuses to be read', () => memStorage({ throwGet: true })],
    ['a storage that refuses the first write', () => memStorage({ throwSet: () => true })],
    ['a record that says so', () => { const s = memStorage(); s.map.set(KEY, record([], [], true)); return s }],
  ]) {
    const storage = make()
    const U = loadLib(ON, libText, { sessionStorage: storage })
    U.appTextMounted('s1')
    eq(U.appTextMemory().unsure, true, `${what}: the memory is not sure`)
    U.appTextRestored('s1', 'The draft that came back')
    eq(plain(U.appTextForSend('The draft that came back edited', true)), ['The draft that came back'], `${what}: a restored draft is listed whole, as one string`)
    U.appTextRestored('s1', '   ')
    eq(plain(U.appTextForSend('x', true)), ['The draft that came back'], `${what}: a blank restore changes nothing`)
  }
  {
    const storage = memStorage({ throwSet: value => value.length > 80 })
    const U = loadLib(ON, libText, { sessionStorage: storage })
    U.appTextMounted('s1')
    eq(U.appTextMemory().unsure, false, 'a storage that takes small records is sure at first')
    U.placeAppText('A string long enough that the stored record no longer fits in the storage at all')
    eq([U.appTextMemory().unsure, storage.map.get(KEY)], [true, record([], [], true)], 'a write that does not fit: unsure, and a tiny record that says so replaces the old one')
    eq(plain(U.appTextForSend('x', true)), ['A string long enough that the stored record no longer fits in the storage at all'], 'the memory in the page is still whole')
    const next = loadLib(ON, libText, { sessionStorage: storage }); next.appTextMounted('s1')
    eq(next.appTextMemory().unsure, true, 'and the next page load reads "unsure" from it')
    storage.map.set(KEY, record([['s1', ['Kept']]]))
    const sure = loadLib(ON, libText, { sessionStorage: storage }); sure.appTextMounted('s1'); sure.appTextRestored('s1', 'A typed draft')
    eq([sure.appTextMemory().unsure, plain(sure.appTextForSend('A typed draft', true))], [false, ['Kept']], 'a sure memory with no strings for a draft: the typed draft is not listed')
  }
  {
    const none = loadLib(ON, libText)
    none.appTextMounted('s1'); none.placeAppText('No storage at all')
    eq([plain(none.appTextForSend('x', true)), none.appTextMemory().unsure], [['No storage at all'], false], 'no storage (a server, a blocked window): the memory lives in the page and is not "unsure" (the composer draft cannot be restored either)')
  }

  // -- flag off: nothing is held, nothing is sent, the storage is never touched ----------------------------------------------------------------
  for (const [name, env] of SPELLINGS) {
    const storage = memStorage({ throwGet: true, throwSet: () => true })
    const off = loadLib(env, libText, { sessionStorage: storage })
    off.appTextMounted('s1'); off.placeAppText('A'); off.appendAppText('B'); off.appTextSent(['A']); off.clearAppText(); off.appTextHandoff('s1', 's2'); off.appTextRestored('s1', 'x'); off.appTextMovedTo('s2', true); off.appTextEmptiedBox('s2', 'x y'); off.appTextFilledBox('s2', 'x', ''); off.appTextEmptiedBox('s2'); off.appTextFilledBox('s2', 'x')
    eq([plain(off.appTextForSend('A', true)), plain(off.appTextMemory().current), storage.log.length], [[], {}, 0], `flag off (${name}): every call holds nothing, sends nothing and never touches the storage`)
  }
}

// ============================================================================================================================================
// B. The hook (real effects on the offline React host)
// ============================================================================================================================================
async function hookSuite(texts = {}) {
  const make = (env, preload) => {
    const world = createEnvironment({ processEnv: { ...BASE_ENV, ...env } })
    if (preload) world.sessionStorage.setItem(KEY, preload)
    const loader = createModuleLoader({ root, globals: world.globals, stubs: { react: React } })
    return { world, ...withFileText({ [LIB]: texts[LIB] ?? null, [HOOK_FILE]: texts[HOOK_FILE] ?? null }, () => ({ lib: loader.load(LIB), hook: loader.load(HOOK_FILE) })) }
  }
  async function mount(env, preload, initial = { draft: '', session: null }) {
    const { world, lib, hook } = make(env, preload)
    let setProps
    function Probe() { const [props, set] = React.useState(initial); setProps = set; hook.useStudioAppText(props.draft, props.session); return null }
    const rootNode = new Root(); rootNode.setElement(React.createElement(Probe))
    const settle = async () => { for (let quiet = 0, rounds = 0; quiet < 2; rounds++) { if (rounds > 80) throw new Error('did not settle'); await macrotask(); quiet = rootNode.flush() ? 0 : quiet + 1 } }
    await settle()
    const memory = () => plain(lib.appTextMemory())
    return { world, lib, set: async props => { setProps(previous => ({ ...previous, ...props })); await settle() }, current: () => memory().current, past: () => memory().past, unmount: () => rootNode.unmount() }
  }
  { // flag on
    const h = await mount(ON, record([['s1', ['Kept brief']]], ['An older one']), { draft: '', session: 's1' })
    eq([h.current(), h.past()], [{ s1: ['Kept brief'] }, ['An older one']], 'at mount the memory is read back and an empty box clears nothing (a reload starts with an empty box that the composer draft is about to fill)')
    await h.set({ draft: 'Kept brief' }); eq(h.current(), { s1: ['Kept brief'] }, 'the box is filled with words (the draft put back): the memory is as it was')
    await h.set({ draft: 'Kept brief and my own words' }); eq(h.current(), { s1: ['Kept brief'] }, 'the person types around it: still held')
    await h.set({ draft: '' }); eq([h.current(), h.past()], [{}, ['An older one', 'Kept brief', 'Kept brief and my own words']], 'the box is emptied (same session): what it held goes to the past, not away, with the words the box held (2 words or more, not the string)')
    await h.set({ draft: 'oops, Kept brief' }); eq([h.current(), h.past()], [{ s1: ['Kept brief'] }, ['An older one', 'Kept brief and my own words']], 'an undo: words that hold a past string put it back in the box, whatever the person does to it next')
    await h.set({ draft: '   ' }); eq([h.current(), h.past()], [{}, ['An older one', 'Kept brief and my own words', 'Kept brief', 'oops, Kept brief']], 'a box of spaces is empty: what it held goes to the past, with the words it held')
    await h.set({ draft: 'typed from nothing' }); eq([h.current(), h.past()], [{}, ['An older one', 'Kept brief and my own words', 'Kept brief', 'oops, Kept brief']], 'words typed into an empty box hold no past string: nothing comes back')
    h.lib.placeAppText('Brief C'); await h.set({ draft: 'Brief C' }); eq(h.current(), { s1: ['Brief C'] }, 'placed together with the box taking it: held')
    await h.set({ session: 's2', draft: '' }); eq(h.current(), { s1: ['Brief C'] }, 'the session changes with the box emptied in the same commit: nothing is cleared (the strings stay under their session, as the composer draft stays under it)')
    await h.set({ session: 's1', draft: 'Brief C' }); eq(h.current(), { s1: ['Brief C'] }, 'back, the draft restored: the strings are there')
    await h.set({ session: 's3' }); eq(h.current(), { s3: ['Brief C'] }, 'a box with words that goes to another session (no draft restored over it) takes its strings along')
    h.lib.placeAppText('Brief D', 's4'); await h.set({ draft: 'Brief D', session: 's4' }); eq(h.current(), { s3: ['Brief C'], s4: ['Brief D'] }, 'a prefill placed for the new session, then the move to it: held there, nothing carried from the old one')
    h.lib.appTextRestored('s5', 'Restored draft'); await h.set({ draft: 'Restored draft', session: 's5' }); eq(h.current(), { s3: ['Brief C'], s4: ['Brief D'] }, 'a draft restored over the box in the move: nothing carried either')
    await h.set({ session: null, draft: 'Restored draft' }); await h.set({ draft: 'Restored draft' })
    h.lib.appendAppText('Typed in a new chat after: '); await h.set({ draft: 'Restored draft Typed in a new chat after: ' }); await h.set({ session: 's6' })
    eq(h.current()['s6'], ['Typed in a new chat after: '], 'the first id of a new session (no id, then one) takes the box along')
    h.unmount(); eq(h.current()['s6'], ['Typed in a new chat after: '], 'the page going away forgets nothing')
    eq(JSON.parse(h.world.sessionStorage.getItem(KEY)).current.length >= 3, true, 'and it is in the storage')
  }
  { // words that arrive at once, and typing key by key
    const P = 'Draft a board update for the team', T = 'Draft a short update for the team'
    const h = await mount(ON, record([['s1', [P]]]), { draft: '', session: 's1' })
    await h.set({ draft: P }); await h.set({ draft: T }); await h.set({ draft: '' })
    eq([h.current(), h.past()], [{}, [P, T]], 'edited, then emptied: the strings and the edited words are in the past')
    for (let at = 1; at <= T.length; at++) await h.set({ draft: T.slice(0, at) })
    eq(h.current(), {}, 'the same words typed key by key: nothing comes back (typed words stay typed)')
    await h.set({ draft: '' }); await h.set({ draft: T }); eq(h.current(), { s1: [P, T] }, 'the same words arriving from an empty box (an undo): the string and the words come back')
    await h.set({ draft: '' }); await h.set({ draft: 'Draft ' }); eq(h.current(), {}, 'a few words typed into the empty box: nothing')
    await h.set({ draft: 'Draft a short update for the team' }); eq(h.current(), { s1: [P, T] }, 'then 28 characters arrive in one commit (a paste): they come back')
    await h.set({ draft: '' }); await h.set({ draft: 'update for the' }); eq(h.current(), { s1: [P, T] }, 'a run of 3 words that arrives from an empty box in one commit: the strings that share it are back')
    h.unmount()
  }
  { // growth: 11 characters in one commit is typing, 12 is arriving
    for (const [pad, comes] of [[5, false], [6, true]]) { // the added text is `pad` characters, a space and "a b c": 11 and 12 characters
      const h = await mount(ON, record([], ['a b c d']), { draft: '', session: 's1' })
      await h.set({ draft: 'x ' }); eq(h.current(), {}, 'a box with a little text: nothing')
      await h.set({ draft: `x ${'#'.repeat(pad)} a b c` }); eq(h.current(), comes ? { s1: ['a b c d'] } : {}, `${pad + 6} characters in one commit with a run of 3 words shared with a past string: ${comes ? 'it arrived at once: the string is back' : 'typing: nothing'}`)
      h.unmount()
    }
    const typedFirst = await mount(ON, record([], ['a b c d']), { draft: '', session: 's1' })
    for (const draft of ['a', 'a ', 'a b', 'a b ', 'a b c']) await typedFirst.set({ draft })
    await typedFirst.set({ draft: `a b c ${'#'.repeat(11)}` }); eq(typedFirst.current(), {}, 'words typed key by key that hold the run, then 12 characters arriving at once: the run is not new, nothing comes back')
    typedFirst.unmount()
    const same = await mount(ON, record([], ['a b c d']), { draft: '', session: 's1' })
    await same.set({ draft: 'x ' }); await same.set({ draft: 'x ###### a b c', session: 's2' }); eq(same.current(), {}, 'a commit where the session changes: not an arrival')
    same.unmount()
  }
  { // never at mount, even for a box that is empty
    const h = await mount(ON, record([['s1', ['Reloaded']]]), { draft: '', session: 's1' })
    await h.set({ draft: '' })
    eq(h.current(), { s1: ['Reloaded'] }, 'a reload (empty box, then the draft put back): the strings are not cleared by the empty box at mount')
    await h.set({ draft: 'Reloaded' }); await h.set({ draft: 'Reloaded, changed' }); eq(h.current(), { s1: ['Reloaded'] }, 'and the draft put back and edited: still listed')
    h.unmount()
  }
  for (const [name, env] of SPELLINGS) { // flag off
    const h = await mount(env)
    h.world.sessionStorage.getItem = () => { throw new Error('the storage must not be read with the flag off') }
    h.world.sessionStorage.setItem = () => { throw new Error('the storage must not be written with the flag off') }
    await h.set({ draft: 'x', session: 's1' }); h.lib.placeAppText('Brief A'); await h.set({ draft: '' }); await h.set({ session: 's2', draft: 'y' }); await h.set({ draft: '' })
    eq([h.current(), plain(h.lib.appTextForSend('Brief A', true))], [{}, []], `flag off (${name}): the effect does nothing, nothing is held, the storage is not touched`)
    h.unmount()
  }
}

// ============================================================================================================================================
// C. The REAL socket hook, base and this tree
// ============================================================================================================================================
const SESSION = 'sess-appt-1'
async function mountSocketHook({ env = {}, hookText = null, libText = null } = {}) {
  const world = createEnvironment({ processEnv: { ...BASE_ENV, NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_CHAT_DIRECTIVES: 'true', ...env } })
  const user = { id: 'synthetic-user', email: 'synthetic-user@example.invalid' }
  const loader = createModuleLoader({ root, globals: world.globals, stubs: { react: React }, fileStubs: { 'hooks/use-auth': { useAuth: () => ({ user, isLoading: false }) } } })
  const hookModule = withFileText({ [WS]: hookText, [LIB]: libText }, () => loader.load(WS))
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
  const sent = () => world.outbound.filter(item => item.data !== 'ping').map(item => item.data)
  return {
    probe, lib: loader.load(LIB), sent,
    async send(...args) { const accepted = probe.api.sendMessage(...args); await world.clock.advance(0, settle); return accepted },
    frames: () => sent().map(raw => JSON.parse(raw)).filter(frame => frame.type === 'user_message'),
    unmount: () => rootNode.unmount(),
  }
}
const SENDS = [
  ['hello'],
  ['Add a slide after slide 3 about growth', undefined, undefined, { appText: ['Add a slide after slide 3 about '] }],
  ['Use my notes', 'store-1', 2, { deepResearch: true, appText: ['Use my notes', 'second'] }],
  ['@[Slide 2: Market size] shorter', null, 0, { theme: { mode: 'preset', preset_id: 'corporate_light' } }],
  ['Make a deck about growth', undefined, undefined, { actionValue: 'make_changes', actionLabel: 'Make changes', appText: [LONG] }],
]
async function socketSuite({ ws = read(WS), lib = null } = {}) {
  const baseHook = hasBase ? baseFile(WS) : null
  // -- flag off (every way of being off): the same bytes as uat, with strings in the options and the page's memory loaded -----------------------
  if (baseHook) for (const [name, env] of SPELLINGS) {
    const base = await mountSocketHook({ env, hookText: baseHook }), head = await mountSocketHook({ env, hookText: ws, libText: lib })
    head.lib.appTextMounted(null); head.lib.placeAppText('Held in the page')
    for (const args of SENDS) { await base.send(...args); await head.send(...args) }
    eq(head.sent(), base.sent(), `flag off (${name}): the head hook puts the same bytes on the socket as uat for ${SENDS.length} sends, strings or not`)
    if (name === 'unset') { const hash = frames => crypto.createHash('sha256').update(frames.join('\n')).digest('hex'); eq(hash(head.sent()), hash(base.sent()), 'flag off: the sha256 of every frame sent is uat\'s'); if (announce) console.log(`flag off: ${head.sent().length} frames on the socket, sha256 ${hash(head.sent()).slice(0, 16)} for both the head hook and uat's`) }
    ok(head.frames().length === SENDS.length && head.frames().every(frame => !('app_text' in frame.data)), `flag off (${name}): no app_text`)
    eq(plain(head.lib.appTextForSend('Held in the page', true)), [], `flag off (${name}): the page's memory holds nothing`)
    base.unmount(); head.unmount()
  }
  // -- flag on ------------------------------------------------------------------------------------------------------------------------------
  const head = await mountSocketHook({ env: ON, hookText: ws, libText: lib })
  const offBase = baseHook ? await mountSocketHook({ env: ON, hookText: baseHook }) : null
  for (const args of SENDS) { await head.send(...args); if (offBase) await offBase.send(...args) }
  const frames = head.frames()
  eq(frames.map(frame => frame.data.app_text ?? null), [null, ['Add a slide after slide 3 about '], ['Use my notes', 'second'], null, [LONG]], 'flag on: app_text only on the sends that carry strings, exactly those strings (a 25,000-character one whole)')
  if (offBase) {
    const stripField = frame => { const copy = JSON.parse(JSON.stringify(frame)); delete copy.data.app_text; return copy }
    eq(frames.map(stripField), offBase.frames(), 'flag on: everything else in every frame is uat\'s')
    eq(frames.filter(frame => 'app_text' in frame.data).map(frame => Object.keys(frame.data).at(-1)), ['app_text', 'app_text', 'app_text'], 'the field is the last key of the data')
    eq(head.sent()[0], offBase.sent()[0], 'a send with nothing placed is uat\'s bytes even with the flag on')
  }
  for (const [what, appText, expected] of [['an empty list', [], undefined], ['blank strings', ['', '  '], undefined], ['not a list', 'abc', undefined], ['wrong kinds', [1, null, {}], undefined],
    ['a repeat', ['a', 'a', 'b'], ['a', 'b']], ['twelve (no cap of ten)', Array.from({ length: 12 }, (_, i) => `s${i + 1}`), Array.from({ length: 12 }, (_, i) => `s${i + 1}`)],
    ['sixty (never cut to fit: Director counts more than 50 as not typed)', Array.from({ length: 60 }, (_, i) => `s${i + 1}`), Array.from({ length: 60 }, (_, i) => `s${i + 1}`)]]) {
    await head.send('probe', undefined, undefined, { appText })
    eq(head.frames().at(-1).data.app_text, expected, `flag on: ${what}`)
  }
  // -- through sendMessageWhenConnected (the page's own sends) ------------------------------------------------------------------------------
  if (typeof head.probe.api.sendMessageWhenConnected === 'function') {
    const before = head.frames().length
    const accepted = await head.probe.api.sendMessageWhenConnected('through when-connected', undefined, undefined, { appText: ['Studio wrote this'] }).catch(() => false)
    await macrotask()
    if (accepted === true) eq(head.frames().slice(before).map(frame => frame.data.app_text), [['Studio wrote this']], 'sendMessageWhenConnected hands the strings to the same message')
  }
  head.unmount(); offBase?.unmount()
}

// ============================================================================================================================================
// D. The REAL page code
// ============================================================================================================================================
const parsePage = text => ts.createSourceFile(PAGE, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
function walkFind(node, predicate) { let found = null; const visit = n => { if (found) return; if (predicate(n)) { found = n; return } ts.forEachChild(n, visit) }; visit(node); return found }
const callNamed = (source, name, test = () => true) => { const calls = extract.findCalls(source, name).filter(test); if (!calls.length) throw new Error(`page: no ${name}(...) call matches`); return calls }
const arrow = (source, node, label) => extract.compile(node, source, label)
// The page's effect that sends a manual deck's stored request once the new session is open: its code, and the names it reads.
const handoffEffect = page => arrow(page, callNamed(page, 'useEffect', call => /sendMessage\(pending\.text/.test(call.arguments[0].getText(page)))[0].arguments[0], 'handoff effect')
function handoffScope(lib, id, text, sent, extra = {}) {
  const pending = { new_session_id: id, idempotency_key: 'key-1', text, file_count: 0, attachments: [], store_name: null, deep_research: false, web_search: false, extended_generation: false, use_knowledge_graph: false, theme: null, template_mode: false, template_id: null }
  const noop = Object.fromEntries(['setSessionStoreName', 'setResearchEnabled', 'setWebSearchEnabled', 'setExtendedGenerationEnabled', 'setKnowledgeGraphEnabled', 'clearAllFiles', 'setInputMessage'].map(name => [name, () => {}]))
  return scopeOf(lib, { isReady: true, currentSessionId: id, window: { sessionStorage: {} }, studioShell: false, readPendingHandoff: () => pending, handoffSubmissionInFlightRef: { current: new Set() }, pendingHandoffMemoryRef: { current: null },
    clearPendingHandoff() {}, sendMessage: (...args) => { sent.push(args); return true }, deckIdentity: null, Date, attachmentsFromPayload: () => [], STUDIO_RESEARCH_DEFAULT_BY_LEVEL: false,
    session: { userMessageIdsRef: { current: new Set() }, userMessageContentMapRef: { current: new Map() }, setUserMessages() {}, hasTitleFromUserMessageRef: { current: false } },
    fetch: () => Promise.resolve({ ok: true, json: async () => ({}) }), ...noop, ...extra })
}
async function pageSuite(pageText = read(PAGE), libText = read(LIB)) {
  const page = parsePage(pageText)
  const libOn = () => loadLib(ON, libText)
  const withScope = scopeOf

  // -- the typed send ---------------------------------------------------------------------------------------------------------------------
  const makeTyped = arrow(page, extract.findVariableInitializer(page, 'sendTypedTurn'), 'sendTypedTurn')
  async function typed({ lib, draft, text, sends = true, options = { deepResearch: false }, throws = false, current = true }) {
    const calls = { sent: [], toasts: 0 }
    const scope = withScope(lib, {
      gdriveLinkedIdsRef: { current: null }, submittedDraft: draft, messageText: text, fileCount: 0,
      sendMessageWhenConnected: async (...args) => { calls.sent.push(args); if (throws) throw new Error('socket'); return sends },
      mayDispatchSubmission: () => true, isCurrentSubmission: () => current, isCurrentActionIntent: () => true, toast: () => { calls.toasts++ }, console: { error() {}, warn() {}, log() {} },
    })
    const result = await makeTyped(scope)(options)
    return { result, calls }
  }
  const L = lib => plain(lib.appTextForSend('', true))
  {
    const lib = libOn(); lib.appTextMounted('s1'); lib.placeAppText('Prefill A')
    const got = await typed({ lib, draft: 'Prefill A and mine', text: 'Prefill A and mine' })
    eq([got.result, plain(got.calls.sent[0][3])], [true, { deepResearch: false, appText: ['Prefill A'] }], 'the box\'s own words go with the strings placed in it, the other options as they were')
    eq([L(lib), plain(lib.appTextMemory().past)], [[], ['Prefill A', 'Prefill A and mine']], 'and once the bytes went, those strings are spent: they leave the box and are in the past, with the words the box held (it held 2 words or more and was not the string)')
    const second = await typed({ lib, draft: 'next', text: 'next' })
    eq(plain(second.calls.sent[0][3]), { deepResearch: false, appText: [] }, 'the next message carries none')
    const again = await typed({ lib, draft: 'again: Prefill A', text: 'again: Prefill A' })
    eq(plain(again.calls.sent[0][3].appText), ['Prefill A'], 'but the same words typed again are listed: the exact string stands in the message (unsure = not typed)')
  }
  {
    const lib = libOn(); lib.appTextMounted('s1'); lib.placeAppText('Prefill A')
    const got = await typed({ lib, draft: '  Prefill A  ', text: 'Prefill A' })
    eq(plain(got.calls.sent[0][3].appText), ['Prefill A'], 'the draft is the box\'s words when it is the message trimmed (a handed-over request sent again)')
    lib.placeAppText('Prefill A'); lib.placeAppText('Starter B')
    const voice = await typed({ lib, draft: 'something typed', text: 'a spoken turn' })
    eq([plain(voice.calls.sent[0][3]), L(lib)], [{ deepResearch: false, appText: [] }, ['Starter B']], 'a message that is not the box\'s words (a voice turn) and holds no placed string carries none and spends none')
    const spoken = await typed({ lib, draft: 'something typed', text: 'a spoken Prefill A now' })
    eq([plain(spoken.calls.sent[0][3].appText), L(lib)], [['Prefill A'], ['Starter B']], 'one that holds a placed string (now in the past) lists it; the box\'s strings stay in the box (it is not the box\'s message, so nothing is spent)')
    const inBox = await typed({ lib, draft: 'Starter B edited', text: 'Starter B edited' })
    eq([plain(inBox.calls.sent[0][3].appText), L(lib)], [['Starter B', 'Prefill A'].filter(item => item === 'Starter B'), []], 'the box\'s own message lists the box\'s strings')
    lib.placeAppText('Prefill A')
    const failed = await typed({ lib, draft: 'Prefill A', text: 'Prefill A', sends: false })
    eq([failed.result, failed.calls.toasts, plain(failed.calls.sent[0][3].appText), L(lib)], [false, 1, ['Prefill A'], ['Prefill A']], 'a send that did not go keeps them (the draft is still in the box)')
    const thrown = await typed({ lib, draft: 'Prefill A', text: 'Prefill A', throws: true })
    eq([thrown.result, L(lib)], [false, ['Prefill A']], 'a send that threw keeps them too')
    const stale = await typed({ lib, draft: 'Prefill A', text: 'Prefill A', current: false })
    eq([stale.result, L(lib)], [false, []], 'bytes that went out are spent even when the page has moved on')
  }
  {
    const lib = loadLib({}, libText); lib.appTextMounted('s1'); lib.placeAppText('Prefill A')
    const counted = { forSend: 0, sent: 0 }
    const scope = withScope(lib, { appTextForSend: () => { counted.forSend++; return ['x'] }, appTextSent: () => { counted.sent++ }, gdriveLinkedIdsRef: { current: null }, submittedDraft: 'Prefill A', messageText: 'Prefill A', fileCount: 0,
      sendMessageWhenConnected: async (...args) => { counted.args = args; return true }, mayDispatchSubmission: () => true, isCurrentSubmission: () => true, isCurrentActionIntent: () => true, toast() {} })
    const options = { deepResearch: false }
    eq([await arrow(page, extract.findVariableInitializer(page, 'sendTypedTurn'), 'sendTypedTurn')(scope)(options), counted.forSend, counted.sent, plain(counted.args[3])], [true, 0, 0, { deepResearch: false }], 'flag off: the typed send touches nothing and passes its options as they were')
  }

  // -- Director's prefill ---------------------------------------------------------------------------------------------------------------------
  const makeDirective = arrow(page, extract.hookOptionProperty(page, 'useDecksterWebSocketV2', 'onSessionDirective'), 'onSessionDirective')
  function directive({ lib, payload, handoff = true, identity = null }) {
    const calls = { arm: [], sends: [], input: [], new: 0, bubbles: [] }
    const scope = withScope(lib, {
      handleNewChatWrappedRef: { current: () => { calls.new++ } }, session: { setUserMessages: fn => calls.bubbles.push(fn([])), currentSessionIdRef: { current: 'new-sess' } },
      STUDIO_NEW_DECK_HANDOFF_SEND_ENABLED: handoff, armNewDeckHandoffSend: arg => calls.arm.push(arg), deckIdentityRef: { current: identity },
      sendMessageWhenConnected: (...args) => { calls.sends.push(args); return Promise.resolve(true) }, setInputMessage: text => calls.input.push(text), Date,
    })
    makeDirective(scope)(payload)
    return calls
  }
  for (const handoff of [true, false]) {
    const lib = libOn(); lib.appTextMounted('old')
    const calls = directive({ lib, handoff, payload: { directive: 'new_session', prefill_prompt: '  Make a deck about growth  ', auto_send: true }, identity: { company: 'Acme' } })
    const options = handoff ? calls.arm[0].options : calls.sends[0][3]
    eq(plain(options), { deckIdentity: { company: 'Acme' }, appText: ['Make a deck about growth'] }, `an auto-sent prefill (${handoff ? 'sent on the new session\'s socket' : 'sent at once'}) is Studio's whole message: the (trimmed) text is app text, the identity as before`)
    eq([handoff ? calls.arm[0].text : calls.sends[0][0], calls.input, plain(lib.appTextForSend('', true))], ['Make a deck about growth', [], []], 'the text is the one sent, nothing is put in the box, nothing is held')
    const bare = directive({ lib, handoff, payload: { directive: 'new_session', prefill_prompt: 'Make a deck', auto_send: true } })
    eq(plain(handoff ? bare.arm[0].options : bare.sends[0][3]), { appText: ['Make a deck'] }, 'without an identity the options are the strings alone')
    const other = directive({ lib, handoff, payload: { directive: 'something_else', prefill_prompt: 'x', auto_send: true } })
    eq([other.new, other.arm.length, other.sends.length], [0, 0, 0], 'another directive does nothing')
  }
  {
    const lib = libOn(); lib.appTextMounted('old'); lib.placeAppText('Stale from the old session')
    const calls = directive({ lib, payload: { directive: 'new_session', prefill_prompt: 'Brief for the new deck' } })
    eq([calls.input, calls.new, calls.arm.length, calls.sends.length], [['Brief for the new deck'], 1, 0, 0], 'a prefill without auto_send goes in the box, nothing is sent')
    eq([plain(lib.appTextMemory().current), plain(lib.appTextForSend('', true))], [{ old: ['Stale from the old session'], 'new-sess': ['Brief for the new deck'] }, ['Stale from the old session']], 'it is held for the NEW session (the page is not on it yet, so the page\'s own box still lists its own string); the old session keeps its own')
    lib.appTextMovedTo('new-sess', true); eq(plain(lib.appTextForSend('', true)), ['Brief for the new deck'], 'and held once the page has moved to it (the box was set by Studio: nothing from the old box comes along)')
  }
  for (const handoff of [true, false]) {
    const lib = loadLib({}, libText); lib.appTextMounted('old')
    const calls = directive({ lib, handoff, payload: { directive: 'new_session', prefill_prompt: 'Make a deck', auto_send: true }, identity: { company: 'Acme' } })
    eq(plain(handoff ? calls.arm[0].options : calls.sends[0][3]), { deckIdentity: { company: 'Acme' } }, `flag off: the auto-sent options are uat's (${handoff ? 'handoff' : 'direct'})`)
    const box = directive({ lib, payload: { directive: 'new_session', prefill_prompt: 'Brief' } })
    eq([box.input, plain(lib.appTextMemory().current)], [['Brief'], {}], 'flag off: the box is filled and nothing is held')
  }

  // -- the staged brief --------------------------------------------------------------------------------------------------------------------------
  {
    const make = arrow(page, extract.findVariableInitializer(page, 'resolveWorkflowBrief'), 'resolveWorkflowBrief')
    const run = (lib, useBrief, workflowBrief) => {
      const calls = { input: [], removed: 0, brief: [] }
      make(withScope(lib, { workflowBrief, setInputMessage: text => calls.input.push(text), setShowChat() {}, selectWorkspacePane() {}, requestAnimationFrame: fn => fn(), textareaRef: { current: { focus() {} } },
        window: { sessionStorage: { removeItem: () => { calls.removed++ } } }, draftKey: id => id, authScopeUserId: 'u1', setWorkflowBrief: value => calls.brief.push(value) }))(useBrief)
      return calls
    }
    const lib = libOn(); lib.appTextMounted('s1')
    const used = run(lib, true, 'A saved template brief')
    eq([used.input, plain(lib.appTextForSend('', true)), used.brief], [['A saved template brief'], ['A saved template brief'], [null]], 'a staged brief used: in the box, held as app text')
    const kept = run(libOn(), false, 'Another brief'); eq([kept.input, kept.brief], [[], [null]], 'a brief kept out is not placed')
    const lib2 = libOn(); lib2.appTextMounted('s1'); run(lib2, false, 'Another brief'); eq(plain(lib2.appTextForSend('', true)), [], 'and holds nothing')
    const lib3 = libOn(); lib3.appTextMounted('s1'); run(lib3, true, null); eq(plain(lib3.appTextForSend('', true)), [], 'no staged brief: nothing')
    const offLib = loadLib({}, libText); const off = run(offLib, true, 'A saved template brief'); eq([off.input, plain(offLib.appTextMemory().current)], [['A saved template brief'], {}], 'flag off: the box is filled and nothing is held')
  }

  // -- a starter ---------------------------------------------------------------------------------------------------------------------------------
  {
    const attributes = extract.jsxAttributes(page, 'MessageList')
    const make = arrow(page, attributes.onDraftPrompt.node, 'onDraftPrompt')
    const run = (lib, inputMessage) => {
      const calls = { input: [], brief: [] }
      make(withScope(lib, { inputMessage, setWorkflowBrief: text => calls.brief.push(text), setInputMessage: text => calls.input.push(text), requestAnimationFrame: fn => fn(), textareaRef: { current: { focus() {} } } }))('Draft a board update')
      return calls
    }
    const lib = libOn(); lib.appTextMounted('s1')
    const empty = run(lib, '   '); eq([empty.input, empty.brief, plain(lib.appTextForSend('', true))], [['Draft a board update'], [], ['Draft a board update']], 'a starter into an empty box: in the box, held')
    const lib2 = libOn(); lib2.appTextMounted('s1')
    const busy = run(lib2, 'my own words'); eq([busy.input, busy.brief, plain(lib2.appTextForSend('', true))], [[], ['Draft a board update'], []], 'a starter while the box has words waits as the brief card: nothing placed yet, nothing held')
    const offLib = loadLib({}, libText); const off = run(offLib, ''); eq([off.input, plain(offLib.appTextMemory().current)], [['Draft a board update'], {}], 'flag off: the box is filled and nothing is held')
  }

  // -- the template ingest line ---------------------------------------------------------------------------------------------------------------------
  {
    const sendCall = callNamed(page, 'sendMessage', call => call.arguments[0]?.getText(page) === 'messageText' && /templateIngest/.test(call.arguments[3]?.getText(page) ?? ''))[0]
    const make = arrow(page, sendCall.arguments[3], 'template ingest options')
    const line = 'Convert my uploaded presentation into a template'
    ok(page.getFullText().includes(`const messageText = '${line}'`), 'the ingest line is the fixed words the options name')
    eq(plain(make(withScope(libOn(), { ingestUploadRef: { storage_path: 'p' }, messageText: line }))), { templateIngest: true, ingestUploadRef: { storage_path: 'p' }, appText: [line] }, 'the template ingest message is Studio\'s whole text')
    eq(plain(make(withScope(loadLib({}, libText), { ingestUploadRef: { storage_path: 'p' }, messageText: line }))), { templateIngest: true, ingestUploadRef: { storage_path: 'p' } }, 'flag off: the options are uat\'s')
  }
  // -- the hand-over effect (a manual deck's request sent in the new session) -------------------------------------------------------------------
  {
    const make = handoffEffect(page)
    const run = (lib, id, text) => { const sent = []; make(handoffScope(lib, id, text, sent))(); return sent }
    const lib = libOn(); lib.appTextMounted('A'); lib.placeAppText('Brief in the source box'); lib.appTextHandoff('A', 'B'); lib.placeAppText('Placed in the source after the copy')
    const sent = run(lib, 'B', 'edited words')
    eq([plain(sent[0][3].appText), plain(lib.appTextMemory().current)], [['Brief in the source box'], { A: ['Placed in the source after the copy'] }], 'the request goes with the strings of the NEW session\'s box (copied from the source), and that box is spent after it went')
    const off = loadLib({}, libText); off.appTextMounted('A'); off.placeAppText('Brief'); off.appTextHandoff('A', 'B')
    const offSent = run(off, 'B', 'Brief')
    eq([Object.keys(offSent[0][3]).includes('appText'), plain(off.appTextMemory().current)], [false, {}], 'flag off: the options carry no appText key and nothing is held')
    ok(callNamed(page, 'appTextHandoff').length === 1 && /pendingHandoffMemoryRef\.current = pendingSubmission\n\s*appTextHandoff\(sourceSessionId, newSessionId\) \/\/ APP-TEXT-MARK/.test(pageText), 'the page copies the source box when the pending submission is made, right after it is stored')
  }
  // -- the hook's mount and the other sends -------------------------------------------------------------------------------------------------------
  eq(callNamed(page, 'useStudioAppText').map(call => call.arguments.map(arg => arg.getText(page))), [['inputMessage', 'currentSessionId']], 'the page mounts the hook once, with the box and the session')
  const named = callNamed(page, 'sendMessageWhenConnected').filter(call => /appText/.test(call.arguments[3]?.getText(page) ?? '')).map(call => call.arguments[0].getText(page))
  eq(named, ['prefill'], 'the one direct send that names its own strings is the auto-sent prefill (the typed send adds them in its own line; the action, voice and answer sends carry none)')
}

// ============================================================================================================================================
// H. The REAL hand-over hook: a brief put back in the box after a send that did not go is held again
// ============================================================================================================================================
async function handoffSuite(texts = {}) {
  async function run(env, { sessionId, currentSessionId }) {
    const world = createEnvironment({ processEnv: { ...BASE_ENV, NEXT_PUBLIC_STUDIO_NEW_DECK_HANDOFF_SEND: 'true', ...env } })
    const loader = createModuleLoader({ root, globals: world.globals, stubs: { react: React } })
    const { lib, hook } = withFileText({ [LIB]: texts[LIB] ?? null, [HANDOFF_HOOK]: texts[HANDOFF_HOOK] ?? null }, () => ({ lib: loader.load(LIB), hook: loader.load(HANDOFF_HOOK) }))
    lib.appTextMounted(currentSessionId)
    const put = [], toasts = []
    let arm
    function Probe() {
      arm = hook.useStudioNewDeckHandoffSend({ currentSessionId, wsSessionId: currentSessionId, socketSessionId: currentSessionId, connected: true, connectionGeneration: 1, sendMessageWhenConnected: async () => true,
        setInputMessage: text => put.push(text), setUserMessages: () => {}, toast: notice => toasts.push(notice.title) })
      return null
    }
    const rootNode = new Root(); rootNode.setElement(React.createElement(Probe))
    for (let quiet = 0, rounds = 0; quiet < 2; rounds++) { if (rounds > 40) throw new Error('did not settle'); await macrotask(); quiet = rootNode.flush() ? 0 : quiet + 1 }
    arm({ sessionId, text: 'The brief that did not go', bubbleId: 'b1', options: {} })
    await macrotask()
    const held = plain(lib.appTextMemory().current[currentSessionId] ?? [])
    rootNode.unmount()
    return { put, toasts, held }
  }
  // the hand-over for the session the page is still on is refused at once: the brief goes back in the box with the typed turn's notice
  const on = await run(ON, { sessionId: 's1', currentSessionId: 's1' })
  eq([on.put, on.toasts, on.held], [['The brief that did not go'], ["Couldn't reach the Director"], ['The brief that did not go']], 'a brief put back in the box after a refused hand-over is held again, once, as Studio\'s words')
  const none = await run(ON, { sessionId: null, currentSessionId: 's1' })
  eq([none.put, none.held], [['The brief that did not go'], ['The brief that did not go']], 'and when there is no session to hand it to')
  for (const [name, env] of SPELLINGS) {
    const off = await run(env, { sessionId: 's1', currentSessionId: 's1' })
    eq([off.put, off.toasts, off.held], [['The brief that did not go'], ["Couldn't reach the Director"], []], `flag off (${name}): the hook does what uat's does and holds nothing`)
  }
}

// ============================================================================================================================================
// E. The REAL composer
// ============================================================================================================================================
async function composerSuite(read = null) {
  for (const flag of ['true', undefined]) {
    const c = await mountComposer({ root, env: { [FLAG]: flag }, read })
    const lib = c.loader.load(LIB)
    lib.appTextMounted(null)
    if (flag) lib.placeAppText('Earlier placement')
    await c.type('/add')
    ok(c.labels().length > 0, 'the "/" menu lists commands')
    await c.key('Enter')
    const text = c.text()
    ok(/^Add a slide after slide \d+ about $/.test(text), `the add-slide command pre-fills its words (${JSON.stringify(text)})`)
    eq(plain(lib.appTextMemory().current['*'] ?? []), flag ? ['Earlier placement', text] : [], flag ? 'flag on: the command\'s exact words are appended to what is held' : 'flag off: nothing is held')
    c.unmount()
  }
}

// ============================================================================================================================================
// S. The person's side: the real composer-draft hook, this change's hook and module, the page's own typed send / starter / hand-over effect, and a real
//    (fake) sessionStorage that survives a reload. Each case is something a person does; what goes on the wire as data.app_text is what is asserted.
// ============================================================================================================================================
const DRAFT_HOOK = 'hooks/use-studio-composer-draft.ts'
const scopeOf = (lib, extra) => ({ ...lib, console, ...extra })
const DRAFT_KEY = session => `deckster_composer_draft_v1_u1_${session}`
let personOver = {} // the changed texts of the mutant being run
async function makePerson({ env = ON, draftOn = true, preload = {}, session = 'A' } = {}) {
  const texts = personOver.texts ?? {}, pageText = personOver.page ?? read(PAGE)
  const world = createEnvironment({ processEnv: { ...BASE_ENV, ...env } })
  for (const [key, value] of Object.entries(preload)) world.sessionStorage.setItem(key, value)
  const page = parsePage(pageText)
  const makeTyped = arrow(page, extract.findVariableInitializer(page, 'sendTypedTurn'), 'sendTypedTurn')
  const makeClear = arrow(page, extract.findVariableInitializer(page, 'clearSubmittedComposer'), 'clearSubmittedComposer')
  const makeStarter = arrow(page, extract.jsxAttributes(page, 'MessageList').onDraftPrompt.node, 'onDraftPrompt')
  const makeEffect = handoffEffect(page)
  const me = { world, box: '', session, lib: null, setBox: null, setSession: null }
  let rootNode
  const settle = async () => { for (let quiet = 0, rounds = 0; quiet < 2; rounds++) { if (rounds > 80) throw new Error('did not settle'); await macrotask(); quiet = rootNode.flush() ? 0 : quiet + 1 } }
  async function boot() {
    const loader = createModuleLoader({ root, globals: world.globals, stubs: { react: React } })
    const loaded = withFileText(texts, () => ({ lib: loader.load(LIB), appHook: loader.load(HOOK_FILE), draftHook: loader.load(DRAFT_HOOK), flow: loader.load('lib/studio-flow-control.ts') }))
    me.lib = loaded.lib; me.flow = loaded.flow
    function Page() { // the page's own order: the composer draft first, then this change's hook
      const [box, setBox] = React.useState('')
      const [current, setCurrent] = React.useState(me.session)
      me.box = box; me.session = current; me.setBox = setBox; me.setSession = setCurrent
      loaded.draftHook.useStudioComposerDraft({ enabled: draftOn, owner: 'u1', sessionId: current, value: box, setValue: setBox })
      loaded.appHook.useStudioAppText(box, current)
      return null
    }
    rootNode = new Root(); rootNode.setElement(React.createElement(Page))
    await settle()
  }
  const wire = list => { const out = me.lib.addAppTextField({}, list).app_text; return out === undefined ? null : plain(out) }
  me.settle = settle
  me.type = async text => { me.setBox(text); await settle() }
  me.typeKeys = async text => { for (let at = 1; at <= text.length; at++) { me.setBox(text.slice(0, at)); await settle() } } // one key at a time: every commit grows the box by one character
  me.resume = async () => { // use-studio-flow-control.ts resume(): Resume carries the box's text (trimmed, cut at 1000) and empties the box
    const draft = me.box, instructions = me.flow.flowResumeInstructions({ instructionsEnabled: true, draft })
    me.setBox(value => (value === draft ? '' : value)); await settle(); return instructions
  }
  me.putBack = async text => { me.setBox(value => (value.trim() ? value : text)); await settle() } // ...and its put-back when Director applied the changes to no slide
  me.go = async next => { me.setSession(next); await settle() }
  me.starter = async text => { makeStarter(scopeOf(me.lib, { inputMessage: me.box, setWorkflowBrief() {}, setInputMessage: me.setBox, requestAnimationFrame: fn => fn(), textareaRef: { current: { focus() {} } } }))(text); await settle() }
  me.slash = async text => { me.lib.appendAppText(text); me.setBox(me.box + text); await settle() }
  me.prefillNewSession = async (id, text) => { // the page's directive: a new chat (no session id, an empty box), then Director's prefill in the box of the NEW session, then its id
    me.setBox(''); me.setSession(null); await settle(); me.setBox(text); me.lib.placeAppText(text, id); me.setSession(id); await settle()
  }
  me.reload = async () => { rootNode.unmount(); me.box = ''; await boot() } // a new page load: new modules, a box that starts empty, the same sessionStorage and URL
  me.send = async (override = null, { ok = true } = {}) => { // the page's handleSendMessage: the real typed send, then the real clearing of the box
    const submittedDraft = me.box, messageText = (override ?? me.box).trim(), sent = []
    const scope = scopeOf(me.lib, { gdriveLinkedIdsRef: { current: null }, submittedDraft, messageText, fileCount: 0,
      sendMessageWhenConnected: async (...args) => { sent.push(args); return ok }, mayDispatchSubmission: () => true, isCurrentSubmission: () => true, isCurrentActionIntent: () => true, toast() {} })
    const result = await makeTyped(scope)({ deepResearch: false })
    if (result) makeClear(scopeOf(me.lib, { submittedDraft, messageText, setInputMessage: me.setBox, submittedAction: null, isCurrentActionIntent: () => true, setPendingActionInput() {}, attachedFiles: [], removeFile() {} }))()
    await settle()
    return wire(sent[0][3].appText)
  }
  me.startHandoff = async id => { me.lib.appTextHandoff?.(me.session, id); me.setBox(''); me.setSession(id); await settle() } // handleStartHandoffSession: the pending submission, then the new session with an empty box
  me.handoffSend = (text, id) => { // the page's effect that sends the stored request in the new session
    const sent = []
    makeEffect(handoffScope(me.lib, id, text, sent, { setInputMessage: me.setBox }))()
    return wire(sent[0][3].appText)
  }
  me.memory = () => plain(me.lib.appTextMemory())
  me.unmount = () => rootNode.unmount()
  await boot()
  return me
}

const STARTER = 'Draft a board update'
const PLACED = 'Draft a board update for the team', EDITED = 'Draft a short update for the team'
const textareaForm = text => text.replace(/\r\n?/g, '\n') // what a textarea holds
// A placed string that ends in a space or a line break, or holds \r\n: the message that is sent is trimmed, the box holds \n. Each way the words come back must still find the ORIGINAL string.
async function formThroughUndoAmendHop(string) {
  const trimmed = textareaForm(string).trim()
  const paths = {
    async undo() { // the textarea gives the text back as it holds it (\r\n as \n), sent as it is, then edited
      const p = await makePerson(); await p.starter(string); await p.type(''); await p.type(textareaForm(string))
      eq(await p.send(), [string], 'undo, sent as it is: the original string is listed')
      await p.starter(string); await p.type(''); await p.type(textareaForm(string)); await p.type(`Please. ${trimmed}`)
      eq(await p.send(), [string], 'undo, then edited (words in front of it): listed'); p.unmount()
    },
    async amend() { // the line sent is put back in the emptied box by use-studio-flow-control (trimmed text), as it is, then edited
      const p = await makePerson(); await p.starter(string); eq(await p.send(), [string], 'sent')
      p.setBox(value => (value.trim() ? value : trimmed)); await p.settle(); eq(p.box, trimmed, 'put back, trimmed')
      eq(await p.send(), [string], 'amend put-back, sent as it is: the original string is listed')
      await p.starter(string); eq(await p.send(), [string], 'sent again')
      p.setBox(value => (value.trim() ? value : trimmed)); await p.settle(); await p.type(`Please. ${trimmed}`)
      eq(await p.send(), [string], 'amend put-back, then edited: listed'); p.unmount()
    },
    async hop() { // the words are in the other session's box, and the person sends the trimmed form there
      const p = await makePerson(); await p.starter(string); await p.go('B'); eq(p.box, '', 'B is empty'); await p.type(trimmed)
      eq(await p.send(), [string], 'in B, the trimmed words stand in the message: the string held under A is listed'); p.unmount()
    },
  }
  const failed = []
  for (const [name, run] of Object.entries(paths)) { try { await run() } catch (error) { failed.push(`${name} (${String(error.message).split('\n')[0].slice(0, 90)})`) } }
  if (failed.length) throw new Error(`failed paths: ${failed.join('; ')}`)
}
const PERSON_CASES = [
  // ---- the seven gaps -----------------------------------------------------------------------------------------------------------------------
  ['1 CHANGE OF SESSION (hop): a starter in A, B opened, back in A, the words edited', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.go('B'); eq(p.box, '', 'B has its own (empty) box'); const inB = p.memory(); await p.go('A'); eq(p.box, STARTER, 'A\'s draft is restored')
    await p.type('Draft a team update'); eq(await p.send(), [STARTER], 'the placed words were edited: the string is still listed (Director then does not count the turn as typed)')
    eq([inB.current, inB.past], [{ A: [STARTER] }, []], 'while B was open: A\'s strings stayed under A; nothing went to B or to the past'); p.unmount()
  }],
  ['2 RELOAD: a starter, the page reloaded, the draft restored, the words edited', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.reload(); eq(p.box, STARTER, 'the draft is restored after the reload')
    await p.type('Draft a team update'); eq(await p.send(), [STARTER], 'listed from the stored memory'); p.unmount()
  }],
  ['3 UNDO: the box emptied, then Cmd+Z, then (a) sent as it is, (b) edited', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.type(''); await p.type(STARTER); eq(await p.send(), [STARTER], 'undone and sent as it was: listed')
    await p.starter(STARTER); await p.type(''); await p.type(STARTER); await p.type('Draft a team update'); eq(await p.send(), [STARTER], 'undone, then edited: still listed'); p.unmount()
  }],
  ['4 flow-control amend: the sent line put back in the emptied box, then edited', async () => {
    const p = await makePerson(); await p.starter(STARTER); eq(await p.send(), [STARTER], 'sent')
    eq(p.box, '', 'the box is empty'); p.setBox(value => (value.trim() ? value : STARTER)); await p.settle() // use-studio-flow-control.ts: setDraft(value => (value.trim() ? value : text))
    eq(p.box, STARTER, 'put back'); await p.type('Draft a team update'); eq(await p.send(), [STARTER], 'edited after the put-back: listed'); p.unmount()
  }],
  ['5 manual deck hand-over to a new session (the message is the box, edited since a string was placed)', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.type('Draft a team update')
    await p.startHandoff('B'); eq(p.box, '', 'the new session opens with an empty box')
    eq(p.handoffSend('Draft a team update', 'B'), [STARTER], 'the stored request goes out with the strings of the source box'); eq(p.memory().current.B ?? [], [], 'and the new box is spent')
    const q = await makePerson(); await q.starter(STARTER); await q.startHandoff('B'); eq(q.handoffSend(STARTER, 'B'), [STARTER], 'unedited: listed'); p.unmount(); q.unmount()
  }],
  ['6 more than ten strings', async () => {
    const p = await makePerson(); const texts = Array.from({ length: 12 }, (_, i) => `Command ${i + 1} about `)
    for (const text of texts) await p.slash(text)
    eq(await p.send(), texts, 'twelve strings: all twelve (no cap of ten)')
    for (let i = 0; i < 60; i++) await p.slash(`Part ${i + 1} `)
    const list = await p.send(); eq([list.length, list.slice(0, 51)[0], list[50]], [60, 'Part 10 ', 'Part 60 '], 'sixty strings in the box: the 51 it keeps and the nine that stand in the message (they left the box, they are in the past): 60, more than Director takes (50), so the turn is "not counted", never "typed"')
    p.unmount()
  }],
  ['7 a message that is not the box\'s text but holds a placed string (a spoken turn)', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.slash('Another command ')
    eq(await p.send(`please ${STARTER} now`), [STARTER], 'only the string that stands in the message is listed (the other, not in it, is not)')
    await p.type('my words, after the spoken turn'); eq(await p.send(), [STARTER, 'Another command '], 'the box still holds both (the spoken turn spent nothing of it): its own message lists both'); p.unmount()
  }],
  // ---- what must stay as it was ---------------------------------------------------------------------------------------------------------------
  ['8 the person\'s own words are not taken away: typed in A, B opened, back, sent', async () => {
    const p = await makePerson(); await p.type('my own words about the market'); await p.go('B'); await p.go('A'); eq(p.box, 'my own words about the market', 'restored')
    eq(await p.send(), null, 'no app_text'); p.unmount()
  }],
  ['9 the same message typed after a starter was sent and never used: only listed when the exact string stands in it', async () => {
    const p = await makePerson(); await p.starter(STARTER); eq(await p.send(), [STARTER], 'the starter sent')
    await p.typeKeys('Write a board update'); eq(await p.send(), null, 'other words, typed key by key: nothing listed')
    await p.typeKeys('Draft a board updat'); eq(await p.send(), null, 'one letter short: nothing listed')
    await p.typeKeys(STARTER); eq(await p.send(), [STARTER], 'the exact words typed again: listed (unsure = not typed)')
    await p.typeKeys(`please ${STARTER}, and add a chart`); eq(await p.send(), [STARTER], 'the exact string inside longer words: listed')
    p.unmount()
  }],
  ['10 a new session opened with Director\'s prefill: only its own string, nothing from the old box', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.prefillNewSession('B', 'Make a deck about growth'); eq(p.box, 'Make a deck about growth', 'the prefill is in the new box')
    await p.type('Make a deck about growth, short'); eq(await p.send(), ['Make a deck about growth'], 'listed once, and the old session\'s starter is not carried over'); p.unmount()
  }],
  ['11 the box goes with the person when no draft is restored (composer draft off)', async () => {
    const p = await makePerson({ draftOn: false }); await p.starter(STARTER); await p.go('B'); eq(p.box, STARTER, 'the box was not replaced')
    await p.type('Draft a team update'); eq(await p.send(), [STARTER], 'the strings went with it'); p.unmount()
  }],
  ['12 a box emptied and typed again does not list what is gone', async () => {
    const p = await makePerson(); await p.starter(STARTER); await p.type(''); await p.type('my own words'); eq(await p.send(), null, 'nothing listed'); p.unmount()
  }],
  ['13 a failed send keeps the strings; the one that goes spends them', async () => {
    const p = await makePerson(); await p.starter(STARTER); eq(await p.send(null, { ok: false }), [STARTER], 'listed on the failed try'); eq(p.box, STARTER, 'the draft is still in the box')
    eq(await p.send(), [STARTER], 'and on the next'); await p.type('and then my own words'); eq(await p.send(), null, 'spent: the next message lists none'); p.unmount()
  }],
  // ---- the memory is not sure -------------------------------------------------------------------------------------------------------------------
  ['14 a memory that cannot be read: the restored draft is listed whole', async () => {
    for (const bad of ['{broken', '{"v":7}', record([], [], true)]) {
      const p = await makePerson({ preload: { [KEY]: bad, [DRAFT_KEY('A')]: 'Words that came back from the draft' } })
      eq(p.box, 'Words that came back from the draft', 'the draft is restored'); await p.type('Words that came back from the draft, edited'); eq(await p.send(), ['Words that came back from the draft'], `unsure (${bad.slice(0, 12)}): the whole restored draft is one string`); p.unmount()
    }
  }],
  ['15 a memory that is whole and holds nothing for the draft: the typed draft is not listed', async () => {
    for (const good of [record(), record([['Z', ['Elsewhere']]], ['Gone'])]) {
      const p = await makePerson({ preload: { [KEY]: good, [DRAFT_KEY('A')]: 'Words I typed before the reload' } })
      eq(p.box, 'Words I typed before the reload', 'the draft is restored'); eq(await p.send(), null, 'typed words are not listed'); p.unmount()
    }
  }],
  // ---- a string with an end space, an end line break or \r\n: the sent message is trimmed, a textarea turns \r\n into \n -------------------------------------------------------
  ['17 a placed string with an end space: undo, amend restore and a hop each find it', () => formThroughUndoAmendHop('Make a deck about ')],
  ['18 a placed string with an end line break: undo, amend restore and a hop each find it', () => formThroughUndoAmendHop('Draft a board update\n')],
  ['19 a placed string with \\r\\n (inside and at the end): undo, amend restore and a hop each find it', () => formThroughUndoAmendHop('Intro line\r\nSecond line\r\n')],
  // ---- no record in the storage (a first use) ----------------------------------------------------------------------------------------------------
  ['20 a composer draft stored before the record exists: the whole draft is listed (and again after a reload)', async () => {
    const p = await makePerson({ preload: { [DRAFT_KEY('A')]: 'Make a deck about growth' } })
    eq([p.box, p.memory().unsure], ['Make a deck about growth', true], 'the draft is restored and the memory is not sure')
    await p.type('Make a deck about growth and risk'); eq(await p.send(), ['Make a deck about growth'], 'edited: the whole restored draft is one string')
    await p.type('Another thing I typed'); await p.reload(); eq([p.box, p.memory().unsure], ['Another thing I typed', true], 'after a reload: the record says unsure')
    eq(await p.send(), ['Another thing I typed'], 'so the restored draft is listed whole again (not provably typed)'); p.unmount()
    const q = await makePerson({ preload: { [DRAFT_KEY('A')]: 'Draft in A', [DRAFT_KEY('B')]: 'Draft in B words' } })
    await q.go('B'); eq(q.box, 'Draft in B words', 'B\'s draft is restored'); eq(await q.send(), ['Draft in B words'], 'a draft of another session: listed whole too'); q.unmount()
  }],
  ['21 no draft and no record: a typed message carries no app_text (typed words are not taken away)', async () => {
    const p = await makePerson(); eq(p.memory().unsure, false, 'sure and empty')
    await p.type('my own words'); eq(await p.send(), null, 'no app_text')
    await p.type('more of my own words'); await p.go('B'); await p.go('A'); eq(await p.send(), null, 'after a hop: none')
    await p.type('and these'); await p.reload(); eq([p.box, p.memory().unsure], ['and these', false], 'after a reload: still sure'); eq(await p.send(), null, 'none'); p.unmount()
  }],
  // ---- placed text that the person EDITED, that left the box and came back -------------------------------------------------------------------------
  ['22 EDIT + SEND + UNDO: the edited words come back after the send', async () => {
    const p = await makePerson(); await p.starter(PLACED); await p.type(EDITED); eq(await p.send(), [PLACED], 'sent edited: the string is listed')
    eq(p.box, '', 'the box is empty'); await p.type(EDITED); eq(await p.send(), [PLACED, EDITED], 'undo (the edited words back in the box), sent: the string and the edited words are listed')
    await p.type(EDITED); await p.type(`${EDITED} and a chart`); eq(await p.send(), [PLACED, EDITED], 'undo, then edited again: listed'); p.unmount()
  }],
  ['23 EDIT + EMPTY + UNDO: the edited words come back after the box was emptied', async () => {
    const p = await makePerson(); await p.starter(PLACED); await p.type(EDITED); await p.type(''); await p.type(EDITED)
    eq(await p.send(), [PLACED, EDITED], 'emptied, then undone, sent: the string and the edited words are listed'); p.unmount()
  }],
  ['24 EDIT + RESUME + PUT-BACK: Resume takes the edited words, Director applies them to no slide, they are put back', async () => {
    const p = await makePerson(); await p.starter(PLACED); await p.type(EDITED)
    const instructions = await p.resume(); eq([instructions, p.box], [EDITED, ''], 'Resume carried the words and emptied the box')
    await p.putBack(instructions); eq(p.box, EDITED, 'put back')
    eq(await p.send(), [PLACED, EDITED], 'the string and the put-back words are listed'); p.unmount()
  }],
  ['25 OVER 1000 CHARACTERS + RESUME + PUT-BACK: the cut text does not hold the string, the string comes back', async () => {
    const long = Array.from({ length: 80 }, (_, i) => `Section ${i + 1} covers topic ${i + 1} in depth.`).join(' ')
    const p = await makePerson(); await p.starter(long); eq(long.length > 1000, true, 'a placed text over 1000 characters')
    const instructions = await p.resume(); eq([instructions.length, long.startsWith(instructions)], [1000, true], 'Resume carries the first 1000 characters')
    await p.putBack(instructions); await p.type(`${instructions} and a closing slide`)
    eq(await p.send(), [long], 'the whole placed text is listed (Director cannot find it in the cut words: the turn is not counted)'); p.unmount()
  }],
  ['26 EDITED THEN UNDONE AFTER A RELOAD: the memory of the edited words is in the storage', async () => {
    const p = await makePerson(); await p.starter(PLACED); await p.type(EDITED); eq(await p.send(), [PLACED], 'sent edited')
    await p.reload(); eq([p.box, p.memory().past], ['', [PLACED, EDITED]], 'reloaded: the box is empty, the past is read back')
    await p.type(EDITED); eq(await p.send(), [PLACED, EDITED], 'the edited words back: the string and the words are listed')
    await p.starter(PLACED); await p.type(EDITED); await p.type(''); await p.reload(); await p.type(EDITED); eq(await p.send(), [PLACED, EDITED], 'the same with the box emptied, a reload, then back'); p.unmount()
  }],
  ['27 TYPING THE SAME FIRST WORDS BY HAND AFTER A STARTER STILL COUNTS AS TYPED (key by key, never arrives at once)', async () => {
    const p = await makePerson(); await p.starter(PLACED); eq(await p.send(), [PLACED], 'the starter sent')
    await p.typeKeys('Draft a board of my own thoughts'); eq(await p.send(), null, 'the first words typed key by key (a run of 3 words shared with the starter): nothing listed')
    await p.starter(PLACED); await p.type(EDITED); await p.type(''); await p.typeKeys(EDITED.slice(0, 20)); eq(await p.send(), null, 'after an edited, emptied box: words typed key by key stay typed too')
    await p.typeKeys('Draft a board'); await p.typeKeys('Draft a board update'); eq(await p.send(), null, 'and a third time: typed')
    p.unmount()
  }],
  ['28 the same first words PASTED after a starter (they arrive at once): listed, the safe side', async () => {
    const p = await makePerson(); await p.starter(PLACED); eq(await p.send(), [PLACED], 'the starter sent')
    await p.type('Draft a board of my own thoughts'); eq(await p.send(), [PLACED], 'pasted words that share a run of 3 words with the starter: the starter is listed (not counted as typed)'); p.unmount()
  }],
  // ---- placed text still unsent in one session, a PART of it arriving in another ------------------------------------------------------------------------
  ['29 PLACED IN A, HOP TO B, A PART (4 of its 7 words) PASTED IN B: not counted as typed; A keeps its own', async () => {
    const SEVEN = 'Make a deck about growth in Europe'
    const p = await makePerson(); await p.starter(SEVEN); await p.go('B'); eq(p.box, '', 'B is empty')
    await p.type('a deck about growth'); eq(await p.send(), [SEVEN], 'the part pasted in B (from an empty box): the string is listed (Director cannot find it: the turn is not counted as typed)')
    await p.go('A'); eq(p.box, SEVEN, 'back in A: its draft'); eq(await p.send(), [SEVEN, 'a deck about growth'], 'A\'s own message afterwards still lists its string (and the pasted words that left B\'s box stand inside it: Director then cannot count the turn, a lost search and never a leak)')
    const q = await makePerson(); await q.starter(SEVEN); await q.go('B'); await q.typeKeys('notes: '); await q.type('notes: a deck about growth')
    eq(await q.send(), [SEVEN], 'the same pasted into a box that holds some words (it grew by 19 characters at once): listed'); p.unmount(); q.unmount()
  }],
  ['30 PLACED IN A, HOP TO B, THE SAME WORDS TYPED BY HAND IN B (key by key): still counts as typed', async () => {
    const p = await makePerson(); await p.starter('Make a deck about growth in Europe'); await p.go('B')
    await p.typeKeys('a deck about growth'); eq(await p.send(), null, 'typed key by key: nothing listed')
    await p.typeKeys('notes: '); await p.typeKeys('notes: a deck about growth'); eq(await p.send(), null, 'with words in front, key by key: nothing listed'); p.unmount()
  }],
  // ---- the flag off -----------------------------------------------------------------------------------------------------------------------------
  ['31 flag off: no storage key, nothing listed, the storage is never read for it', async () => {
    const p = await makePerson({ env: {} }); const gets = []
    const original = p.world.sessionStorage.getItem; p.world.sessionStorage.getItem = key => { gets.push(key); return original(key) }
    await p.starter(STARTER); await p.go('B'); await p.go('A'); await p.type('Draft a team update'); eq(await p.send(), null, 'no app_text')
    await p.type(''); await p.type(STARTER); await p.slash('x '); await p.reload(); await p.send()
    eq([Object.keys(p.world.sessionStorage.dump()).filter(key => /app_text/.test(key)), gets.filter(key => /app_text/.test(key))], [[], []], 'no key written, none read'); p.unmount()
  }],
]
async function personSuite(over = {}) {
  personOver = { texts: Object.fromEntries([LIB, HOOK_FILE, DRAFT_HOOK].filter(rel => typeof over[rel] === 'string').map(rel => [rel, over[rel]])), page: over[PAGE] }
  const each = process.env.APP_TEXT_CASES === '1'
  const failures = []
  try {
    for (const [name, run] of PERSON_CASES) {
      try { await run(); if (each) console.log(`CASE PASS ${name}`) } catch (error) { if (!each) throw error; failures.push(name); console.log(`CASE FAIL ${name}: ${String(error.message).split('\n').slice(0, 4).join(' | ').slice(0, 300)}`) }
    }
  } finally { personOver = {} }
  if (failures.length) throw new Error(`${failures.length} of ${PERSON_CASES.length} cases failed`)
}

// ============================================================================================================================================
// F. The sources
// ============================================================================================================================================
function sourceSuite() {
  const lib = read(LIB), hookFile = read(HOOK_FILE), ws = read(WS), page = read(PAGE), commands = read(COMMANDS), draftHook = read(DRAFT_HOOK)
  ok(!/^\s*import\s/m.test(lib), 'the module is import-free')
  ok(lib.includes(`process.env.${FLAG} === 'true'`), 'the flag is read statically, exact "true"')
  ok(hookFile.includes("from '@/lib/studio-app-text'") && /useEffect\(/.test(hookFile), 'the hook is a thin file over the module')
  const markers = text => text.split('\n').filter(line => strip.APP_TEXT_MARKER_RE.test(line))
  eq([markers(ws).length, markers(commands).length], [4, 2], 'the socket hook has four marked lines (import, two types, the field), the composer two (import, the command)')
  eq(markers(page).length, 14, 'the page has fourteen marked lines (two imports, the hook, the hand-over line, the direct prefill, the prefill placed, the brief, the starter, the ingest line, the two of the typed send, the three of the manual hand-over)')
  eq(markers(read(HANDOFF_HOOK)).length, 2, 'the hand-over hook has two (the import and the call after the brief is put back)')
  eq(markers(draftHook).length, 2, 'the composer draft hook has two (the import and the note that a draft was put back)')
  // every use of the module's names outside the module itself is a marked line
  const names = /\b(placeAppText|appendAppText|appTextForSend|appTextSent|appTextOnly|useStudioAppText|STUDIO_APP_TEXT_MARK_ENABLED|addAppTextField|appTextHandoff|clearAppText|appTextRestored)\b/
  for (const [rel, text] of [[PAGE, page], [WS, ws], [COMMANDS, commands], [HANDOFF_HOOK, read(HANDOFF_HOOK)], [DRAFT_HOOK, draftHook]]) {
    const loose = text.split('\n').filter(line => names.test(line) && !strip.APP_TEXT_MARKER_RE.test(line))
    eq(loose, [], `${rel}: every line that uses the module is marked`)
  }
  // every site that puts words in the box is accounted for
  const setCalls = page.split('\n').map((line, i) => ({ line, i })).filter(({ line }) => /\bsetInputMessage\(/.test(line)).map(({ line }) => line.trim())
  const placing = setCalls.filter(line => !/setInputMessage\((''|""|current =>|e\.target)/.test(line) && !/setInputMessage\(\s*\)/.test(line))
  eq(placing.length, 3, `the page puts text in the box in three places (the prefill, the staged brief, a starter): ${placing.join(' | ')}`)
  const around = (text, needle, forward, back) => { const lines = text.split('\n'); const at = lines.findIndex(line => line.includes(needle)); return at < 0 ? '' : lines.slice(Math.max(0, at - back), at + forward + 1).join('\n') }
  ok(/setInputMessage\(handoff\.text\)\n.*placeAppText\(handoff\.text\) \/\/ APP-TEXT-MARK/.test(around(read(HANDOFF_HOOK), 'setInputMessage(handoff.text)', 1, 0)), 'the hand-over hook places the brief it puts back, right after')
  ok(/setInputMessage\(prefill\)\n.*placeAppText\(prefill, session\.currentSessionIdRef\.current\) \/\/ APP-TEXT-MARK/.test(around(page, 'setInputMessage(prefill)', 1, 0)), 'the prefill in the box is placed right after, for the new session')
  ok(/setInputMessage\(workflowBrief\)\n.*placeAppText\(workflowBrief\) \/\/ APP-TEXT-MARK/.test(around(page, 'setInputMessage(workflowBrief)', 1, 0)), 'the staged brief is placed right after')
  ok(/placeAppText\(text\) \/\/ APP-TEXT-MARK/.test(around(page, 'else { setInputMessage(text); requestAnimationFrame', 0, 3)), 'the starter is placed on the same branch that fills the box')
  ok(/const plan = planComposerDraftRestore\([^\n]*\)\n.*if \(plan\.set && sessionId\) appTextRestored\(sessionId, plan\.text\) \/\/ APP-TEXT-MARK/.test(draftHook), 'the composer draft hook notes a restored draft right after it plans it (the one place a stored draft goes back in the box)')
  ok(/latestRef\.current\.setDraft\(value => \(value\.trim\(\) \? value : text\)\)/.test(read('hooks/use-studio-flow-control.ts')), 'the flow-control put-back of a sent line is still the one the refill of an emptied box covers')
  const commandSets = commands.split('\n').filter(line => /input\.setText\(/.test(line)).map(line => line.trim())
  eq(commandSets.filter(line => /resolution\.text/.test(line)).length, 1, 'the composer fills the box with a command\'s words in one place')
  ok(/input\.setText\(`\$\{before\}\$\{resolution\.text\}`\)\n.*appendAppText\(resolution\.text\) \/\/ APP-TEXT-MARK/.test(around(commands, 'resolution.text}`)', 1, 0)), 'and appends exactly those words')
  // stripping gives uat's files byte for byte
  if (hasBase) {
    for (const rel of [...strip.APP_TEXT_FILES, ...strip.APP_TEXT_PIN_FILES, 'package.json', ENV_EXAMPLE, REGISTRY]) {
      eq(strip.stripAppText(rel, read(rel)) === baseFile(rel), true, `${rel}: without this change's lines it is uat's file, byte for byte`)
    }
  }
  eq(strip.stripAppText('lib/other.ts', 'x'), 'x', 'any other file is returned as it is')
  for (const rel of strip.APP_TEXT_FILES) ok(strip.stripAppText(rel, read(rel)) !== read(rel), `${rel}: the strip takes something out`)
  // no line of an app file is rewritten: against uat (with Join-3 exact hunks peeled) the diff holds only added lines
  if (hasBase) for (const rel of strip.APP_TEXT_FILES) {
    const baseLines = baseFile(rel).split('\n')
    const curCounts = new Map()
    for (const line of read(rel).split('\n')) curCounts.set(line, (curCounts.get(line) ?? 0) + 1)
    const removed = []
    for (const line of baseLines) {
      const n = curCounts.get(line) ?? 0
      if (n > 0) curCounts.set(line, n - 1)
      else removed.push(`-${line}`)
    }
    eq(removed, [], `${rel}: no line of uat's file is changed or removed (pure insertions)`)
  }
  // the older proofs this change teaches: one marked import, the read line wrapped INNERMOST, its old text put back by the strip
  eq(strip.APP_TEXT_PIN_FILES.length, 15, 'fifteen older proofs are taught')
  eq(strip.APP_TEXT_FILES.length, 5, 'five existing app files carry marked lines')
  eq(Object.keys(strip.APP_TEXT_REWRITES).sort(), [...strip.APP_TEXT_PIN_FILES].sort(), 'each taught proof has its put-back lines, and nothing else does')
  for (const rel of strip.APP_TEXT_PIN_FILES) {
    const text = read(rel), lines = text.split('\n')
    eq(lines.filter(line => /^import \{ stripAppText \} from '\.\/studio-app-text-strip\.mjs' \/\/ APP-TEXT-MARK/.test(line)).length, 1, `${rel}: one marked import`)
    for (const [has, was] of strip.APP_TEXT_REWRITES[rel]) {
      eq(lines.filter(line => line === has).length, 1, `${rel}: the rewritten read line is there once`)
      ok(strip.APP_TEXT_MARKER_RE.test(has) && !strip.APP_TEXT_MARKER_RE.test(was) && !was.includes('stripAppText'), `${rel}: the new line is marked, the old one is not`)
      ok(/stripAppText\((rel|file), (fs\.)?readFileSync\(/.test(has), `${rel}: this change's strip wraps the raw read (innermost: it runs first)`)
      ok(has.startsWith(was.replace(/ \/\/ .*$/, '').replace(/(fs\.)?readFileSync\(.*$/, '').replace(/stripAppText\(.*$/, '')), `${rel}: the line only wraps the read (same start)`)
    }
  }
  // the gates
  ok(/if \(STUDIO_APP_TEXT_MARK_ENABLED\) addAppTextField\(/.test(ws), 'the socket hook gates the field on the flag')
  ok(/if \(STUDIO_APP_TEXT_MARK_ENABLED\) options = \{ \.\.\.options, appText: appTextForSend\(messageText, submittedDraft\.trim\(\) === messageText\) \}/.test(page) && /STUDIO_APP_TEXT_MARK_ENABLED && success === true && submittedDraft\.trim\(\) === messageText\) appTextSent\(/.test(page), 'the typed send gates both lines on the flag; the box\'s own message gets the box\'s strings, and spends them only when it went')
  ok(/appText: appTextForSend\(pending\.text, true, pending\.new_session_id\)/.test(page) && /\n    clearAppText\(pending\.new_session_id\) \/\/ APP-TEXT-MARK/.test(page), 'the manual deck\'s request is the new session\'s box text, and that box is spent once it went')
  // .env.example, the registry, package.json, scope
  const env = read(ENV_EXAMPLE)
  ok(env.includes(strip.APP_TEXT_ENV_BLOCK) && env.split(`${FLAG}="false"`).length === 2, '.env.example carries the block, once, default "false"')
  ok(registry.LATER_ENV_BLOCKS.includes(strip.APP_TEXT_ENV_BLOCK) && registry.LATER_STRIPS.includes(strip.stripAppText), 'the registry names the block and the strip')
  for (const rel of strip.APP_TEXT_SCOPE_FILES) ok(registry.LATER_CHANGE_FILES.has(rel), `${rel} is in the registry's scope list`)
  eq(read(REGISTRY).split('\n').filter(line => /studio-app-text-strip\.mjs/.test(line) && /LATER-CHANGE: DECK-1, Studio app text mark/.test(line)).length, 3, 'three registry lines, each marked')
  ok(JSON.parse(read('package.json')).scripts['test:studio-app-text'] === 'node scripts/test-studio-app-text.mjs', 'package.json has the test script')
  if (hasBase) {
    // The COMMITTED diff only (BASE..HEAD, as the older pins read it): the working tree is not read, because other proofs running beside this one leave their own receipts in it.
    const changed = git('diff', '--name-only', `${strip.APP_TEXT_BASE_COMMIT}`, 'HEAD').split('\n').filter(Boolean)
    const allowed = new Set([...strip.APP_TEXT_SCOPE_FILES])
    eq(changed.filter(file => !allowed.has(file) && !registry.LATER_CHANGE_FILES.has(file)), [], 'the committed diff against uat holds this change\'s files and registered later ones only') // MAI-VOICE-21
    if (changed.length > 0) eq([...allowed].filter(file => !changed.includes(file)), [], 'and every file of this change is in it')
  }
  // no credential-shaped text in what this change adds
  const added = [lib, hookFile, ...markers(page), ...markers(ws), ...markers(commands), ...markers(draftHook), ...markers(read(HANDOFF_HOOK)), strip.APP_TEXT_ENV_BLOCK].join('\n')
  const SECRET_SHAPES = [['s', 'k-[A-Za-z0-9]{16,}'], ['AKIA[0-9A-Z]{16}'], ['-----BEGIN [A-Z ]*PRIVATE KEY'], ['eyJ[A-Za-z0-9_-]{20,}\\.[A-Za-z0-9_-]{20,}']].map(parts => new RegExp(parts.join('')))
  ok(SECRET_SHAPES.every(shape => !shape.test(added)), 'no credential-shaped literal in what this change adds')
}

// ============================================================================================================================================
// run A-F, S
// ============================================================================================================================================
const ROUTES = { [LIB]: ['lib', 'hook', 'page', 'handoff', 'person'], [HOOK_FILE]: ['hook', 'person'], [DRAFT_HOOK]: ['person'], [WS]: ['socket'], [PAGE]: ['page', 'person'], [COMMANDS]: ['composer'], [HANDOFF_HOOK]: ['handoff'] }
async function all(over = {}, which = ['lib', 'hook', 'socket', 'page', 'handoff', 'composer', 'person']) {
  if (which.includes('lib')) libSuite(over[LIB])
  if (which.includes('hook')) await hookSuite({ [LIB]: over[LIB] ?? null, [HOOK_FILE]: over[HOOK_FILE] ?? null })
  if (which.includes('socket')) await socketSuite({ ws: over[WS] ?? read(WS), lib: over[LIB] ?? null })
  if (which.includes('page')) await pageSuite(over[PAGE] ?? read(PAGE), over[LIB] ?? read(LIB))
  if (which.includes('handoff')) await handoffSuite({ [LIB]: over[LIB] ?? null, [HANDOFF_HOOK]: over[HANDOFF_HOOK] ?? null })
  if (which.includes('composer')) await composerSuite(over[COMMANDS] ? (rel, text) => (rel === COMMANDS ? over[COMMANDS] : text) : null)
  if (which.includes('person')) await personSuite(over)
}
const results = []
async function attempt(label, fn) { try { await fn(); results.push([label, null]); console.log(`PASS ${label}`) } catch (error) { results.push([label, error]); console.log(`FAIL ${label}: ${String(error.message).split('\n').slice(0, 6).join(' | ')}`) } }

if (process.env.APP_TEXT_CASES === '1') { // only the person's side, one line per case (to see which cases fail on another tree)
  await attempt('S. the person\'s side', () => personSuite())
  release(); process.exit(results.some(([, error]) => error) ? 1 : 0)
}
await attempt('A. the module', () => libSuite())
await attempt('B. the hook', () => hookSuite())
await attempt('C. the real socket hook', () => socketSuite())
await attempt('D. the real page code', () => pageSuite())
await attempt('H. the real hand-over hook', () => handoffSuite())
await attempt('E. the real composer', () => composerSuite())
await attempt('S. the person\'s side', () => personSuite())
await attempt('F. the sources', () => sourceSuite())

// ============================================================================================================================================
// G. MUTANTS
// ============================================================================================================================================
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`mutant anchor not found: ${from.slice(0, 60)}`); return text.replace(from, () => to) }
const MUTANTS = [
  // ---- the module ------------------------------------------------------------------------------------------------------------------------------
  ['the flag counts for any value', LIB, t => swap(t, "=== 'true'", "!== 'false'")],
  ['a string is trimmed', LIB, t => swap(t, 'out.push(item)', 'out.push(item.trim())')],
  ['a repeat is kept twice', LIB, t => swap(t, '!seen.has(item)', 'true')],
  ['the list is cut to ten again', LIB, t => swap(t, 'out.push(item) }\n  return out\n}', 'out.push(item) }\n  return out.slice(-10)\n}')],
  ['a box keeps 50, not 51', LIB, t => swap(t, 'APP_TEXT_KEEP_PER_BOX = 51', 'APP_TEXT_KEEP_PER_BOX = 50')],
  ['the strings over the box limit are forgotten', LIB, t => swap(t, 'pastWith(store.past, [...gone, ...over])', 'pastWith(store.past, [...gone])')],
  ['a replaced string is forgotten, not put in the past', LIB, t => swap(t, "withBox(store, key, [text], had.filter(item => item !== text))", 'withBox(store, key, [text], [])')],
  ['append starts again', LIB, t => swap(t, "mode === 'append' ? withBox(store, key, [...had, text])", "mode === 'append' ? withBox(store, key, [text])")],
  ['an emptied box forgets its strings', LIB, t => swap(t, 'withBox(store, key, [], [...had, ...boxTextLeaving(had, boxText)])', 'withBox(store, key, [], [])')],
  ['a spent string is forgotten, not put in the past', LIB, t => swap(t, '[...spent, ...boxTextLeaving(had, boxText)])', '[])')],
  ['a send spends every string of the box', LIB, t => swap(t, 'had.filter(item => !sent.includes(item)), [...spent', '[], [...spent')],
  ['a refilled box takes nothing back', LIB, t => swap(t, 'const back = store.past.filter(found)', 'const back: string[] = []')],
  ['a refilled box leaves the string in the past too', LIB, t => swap(t, 'next.past.filter(item => !(back.includes(item) && inBox.has(item)))', 'next.past')],
  ['a carried box is copied, not moved', LIB, t => swap(t, 'const without = withBox(store, a, [])', 'const without = store')],
  ['a carried box loses the strings of the box it joins', LIB, t => swap(t, 'return withBox({ current: without.current, past: store.past }, b, [...boxOf(store, b), ...boxOf(store, a)])', 'return withBox({ current: without.current, past: store.past }, b, [...boxOf(store, a)])')],
  ['the box\'s strings are listed for any message', LIB, t => swap(t, 'const out: string[] = isBoxText ? [...boxOf(store, appTextKey(session))] : []', 'const out: string[] = [...boxOf(store, appTextKey(session))]')],
  ['the box\'s strings are never listed', LIB, t => swap(t, 'const out: string[] = isBoxText ? [...boxOf(store, appTextKey(session))] : []', 'const out: string[] = []')],
  ['the past is not read', LIB, t => swap(t, 'for (const item of store.past) if (stands(words, item)) out.push(item)', 'void 0')],
  ['another session\'s box is not read', LIB, t => swap(t, 'for (const box of store.current.values()) for (const item of box) if (stands(words, item)) out.push(item)', 'void 0')],
  ['every past string is listed', LIB, t => swap(t, 'for (const item of store.past) if (stands(words, item))', 'for (const item of store.past) if (isUsable(item))')],
  ['standing in the message ignores the case', LIB, t => swap(t, 'message.includes(compared(item))', 'message.toLowerCase().includes(compared(item).toLowerCase())')],
  ['a string is not found when the message is trimmed', LIB, t => swap(t, "text.replace(/\\r\\n?/g, '\\n').trim()", "text.replace(/\\r\\n?/g, '\\n')")],
  ['a string is not found when \\r\\n is read as \\n', LIB, t => swap(t, "text.replace(/\\r\\n?/g, '\\n').trim()", "text.trim()")],
  ['a lone \\r is not read as a line break', LIB, t => swap(t, "text.replace(/\\r\\n?/g, '\\n').trim()", "text.replace(/\\r\\n/g, '\\n').trim()")],
  ['the string is found only exactly in a message (past and boxes)', LIB, t => swap(t, 'isUsable(item) && message.includes(compared(item))', 'isUsable(item) && message.includes(item)')],
  ['a refilled box finds a string only by standing in the words', LIB, t => swap(t, 'isUsable(item) && (stands(words, item) || shares(item))', 'isUsable(item) && (stands(words, item))')],
  ['the message is not put through the comparison form', LIB, t => swap(t, 'const words = compared(message)', 'const words = message')],
  ['the text of a refilled box is not put through the comparison form', LIB, t => swap(t, 'const words = compared(text)', 'const words = text')],
  ['the original string is not what is listed', LIB, t => swap(t, 'for (const item of store.past) if (stands(words, item)) out.push(item)', 'for (const item of store.past) if (stands(words, item)) out.push(compared(item))')],
  ['a first use with a draft stored is sure', LIB, t => swap(t, 'unsure = draftStored(storage); save()', 'unsure = false; save()')],
  ['a first use with a draft stored is unsure even with a record', LIB, t => swap(t, 'unsure = parsed.unsure\n', 'unsure = parsed.unsure || draftStored(storage)\n')],
  ['a draft of the page\'s session only', LIB, t => swap(t, 'key.startsWith(APP_TEXT_DRAFT_KEY_PREFIX)', "key.startsWith(APP_TEXT_DRAFT_KEY_PREFIX + 'u1_A')")],
  ['the draft key prefix is wrong', LIB, t => swap(t, "'deckster_composer_draft_v1_'", "'deckster_composer_draft_v2_'")],
  ['a storage that cannot say its keys is sure', LIB, t => swap(t, "typeof storage.key !== 'function') return true", "typeof storage.key !== 'function') return false")],
  ['a storage that fails when asked for its keys is sure', LIB, t => swap(t, '} catch { return true }\n}', '} catch { return false }\n}')],
  ['the words of an emptied box are not kept', LIB, t => swap(t, 'withBox(store, key, [], [...had, ...boxTextLeaving(had, boxText)])', 'withBox(store, key, [], [...had])')],
  ['the words of a box that was sent are not kept', LIB, t => swap(t, '[...spent, ...boxTextLeaving(had, boxText)])', '[...spent])')],
  ['a single word is kept as the box\'s words', LIB, t => swap(t, 'wordsOf(boxText).length < 2', 'wordsOf(boxText).length < 1')],
  ['two words are not enough to keep the box\'s words', LIB, t => swap(t, 'wordsOf(boxText).length < 2', 'wordsOf(boxText).length < 3')],
  ['the box\'s words are kept even when they are the string', LIB, t => swap(t, 'had.some(item => compared(item) === same) ? [] : [boxText]', '[boxText]')],
  ['a run is 2 words', LIB, t => swap(t, 'const SHARED_RUN = 3', 'const SHARED_RUN = 2')],
  ['a run is 4 words', LIB, t => swap(t, 'const SHARED_RUN = 3', 'const SHARED_RUN = 4')],
  ['a run the box had before counts as arrived', LIB, t => swap(t, '.filter(run => !had.has(run))', '.filter(() => true)')],
  ['letter case matters in a run', LIB, t => swap(t, 'compared(text).toLowerCase().split', 'compared(text).split')],
  ['only a space separates words in a run', LIB, t => swap(t, '.split(/\\s+/)', '.split(\' \')')],
  ['an arrival is 13 characters', LIB, t => swap(t, 'APP_TEXT_ARRIVAL_CHARS = 12', 'APP_TEXT_ARRIVAL_CHARS = 13')],
  ['the words of the box send are not remembered', LIB, t => swap(t, 'if (isBoxText) lastBoxText = { key, text: message }', 'void 0')],
  ['every send is remembered as the box\'s words', LIB, t => swap(t, 'if (isBoxText) lastBoxText = { key, text: message }', 'lastBoxText = { key, text: message }')],
  ['the remembered words of another session are used', LIB, t => swap(t, 'lastBoxText && lastBoxText.key === key ? ', 'lastBoxText ? ')],
  ['the remembered words are used again', LIB, t => swap(t, 'lastBoxText = null\n  return text', 'return text')],
  ['a send spends without the box\'s words', LIB, t => swap(t, 'appTextSpent(held(), sent, key, takeBoxText(key))', 'appTextSpent(held(), sent, key)')],
  ['a clear takes no words of the box', LIB, t => swap(t, 'appTextEmptied(held(), key, takeBoxText(key))', 'appTextEmptied(held(), key)')],
  ['the hook\'s emptied box takes no words', LIB, t => swap(t, 'change(appTextEmptied(held(), session, text))', 'change(appTextEmptied(held(), session))')],
  ['the hook\'s arrival forgets what the box held', LIB, t => swap(t, 'appTextRefilled(held(), text, session, before)', 'appTextRefilled(held(), text, session)')],
  ['the strings held in another session are not looked at', LIB, t => swap(t, 'for (const [other, box] of store.current) if (other !== key) for (const item of box) if (found(item)) copied.push(item)', 'void 0')],
  ['the strings of another session must stand exactly', LIB, t => swap(t, 'for (const item of box) if (found(item)) copied.push(item)', 'for (const item of box) if (isUsable(item) && stands(words, item)) copied.push(item)')],
  ['the strings of another session are found but not copied', LIB, t => swap(t, '...back, ...copied])', '...back])')],
  ['the record forgets "unsure"', LIB, t => swap(t, '...(unsure ? { u: 1 } : {}), ', '')],
  ['another version of the record is accepted', LIB, t => swap(t, 'data.v !== 1', 'false')],
  ['a record with a number in its past is accepted', LIB, t => swap(t, 'if (!strings(data.past)) return null', 'void 0')],
  ['a record that is not whole counts as sure', LIB, t => swap(t, 'if (!parsed) { unsure = true; save(); return store }', 'if (!parsed) { save(); return store }')],
  ['a storage that cannot be read counts as sure', LIB, t => swap(t, 'catch { unsure = true; return store }', 'catch { return store }')],
  ['a write that failed counts as sure', LIB, t => swap(t, 'unsure = true\n    try { storage.setItem', 'try { storage.setItem')],
  ['a missing key is not written', LIB, t => swap(t, 'if (raw === null) { unsure = draftStored(storage); save(); return store }', 'if (raw === null) { unsure = draftStored(storage); return store }')],
  ['an unsure restore lists nothing', LIB, t => swap(t, 'if (unsure && isUsable(text)) change(', 'if (false) change(')],
  ['a sure restore lists the whole draft', LIB, t => swap(t, 'if (unsure && isUsable(text)) change(', 'if (isUsable(text)) change(')],
  ['a restored draft is not noted', LIB, t => swap(t, 'boxSetFor = appTextKey(session)\n  if (unsure', 'if (unsure')],
  ['a placement is not noted', LIB, t => swap(t, "change(appTextPlaced(held(), text, 'replace', key))\n  boxSetFor = key", "change(appTextPlaced(held(), text, 'replace', key))")],
  ['the note is never used up', LIB, t => swap(t, 'boxSetFor = null\n  if (from !== pageKey', 'if (from !== pageKey')],
  ['a box with words is not carried', LIB, t => swap(t, 'if (from !== pageKey && boxHasText && !set) change(appTextCarried(current, from, pageKey))', 'void 0')],
  ['a box set by Studio is carried too', LIB, t => swap(t, 'boxHasText && !set)', 'boxHasText)')],
  ['an empty box is carried too', LIB, t => swap(t, 'boxHasText && !set)', '!set)')],
  ['mount clears the box', LIB, t => swap(t, 'held()\n  pageKey = appTextKey(session)\n}', 'change(appTextEmptied(held(), session))\n  pageKey = appTextKey(session)\n}')],
  ['a move to another session clears the old box', LIB, t => swap(t, 'const from = pageKey\n  pageKey = appTextKey(session)', 'const from = pageKey\n  change(appTextEmptied(current, from))\n  pageKey = appTextKey(session)')],
  ['the hand-over copies nothing', LIB, t => swap(t, 'change(appTextCopied(held(), from, to))', 'void 0')],
  ['the send takes the page\'s session, not the one named', LIB, t => swap(t, 'const key = appTextKey(session === undefined ? pageKey : session)\n  if (isBoxText)', 'const key = pageKey\n  if (isBoxText)')],
  ['the past is not capped', LIB, t => swap(t, '...more]).slice(-APP_TEXT_PAST_KEPT)', '...more])')],
  ['the past keeps the oldest', LIB, t => swap(t, '...more]).slice(-APP_TEXT_PAST_KEPT)', '...more]).slice(0, APP_TEXT_PAST_KEPT)')],
  ['sessions are not capped', LIB, t => swap(t, 'while (current.size > APP_TEXT_SESSIONS_KEPT)', 'while (false)')],
  ['the field is added when empty', LIB, t => swap(t, 'if (list.length > 0) data.app_text = list', 'data.app_text = list')],
  ['the page\'s placement ignores the flag', LIB, t => swap(t, 'export function placeAppText(text: string, session?: string | null): void {\n  if (!STUDIO_APP_TEXT_MARK_ENABLED) return', 'export function placeAppText(text: string, session?: string | null): void {\n  if (false) return')],
  ['appTextOnly ignores the flag', LIB, t => swap(t, '(STUDIO_APP_TEXT_MARK_ENABLED ? { appText: appTextList([text]) } : {})', '({ appText: appTextList([text]) })')],
  // ---- the hook ------------------------------------------------------------------------------------------------------------------------------
  ['mount clears an empty box', HOOK_FILE, t => swap(t, 'if (!before) { appTextMounted(session); return }', 'if (!before) { appTextMounted(session); appTextEmptiedBox(session); return }')],
  ['mount does not tell the module the session', HOOK_FILE, t => swap(t, 'if (!before) { appTextMounted(session); return }', 'if (!before) return')],
  ['the commit where the session changes clears the old box', HOOK_FILE, t => swap(t, 'appTextMovedTo(session, hasText); return', 'appTextMovedTo(session, hasText); if (!hasText) appTextEmptiedBox(before.session); return')],
  ['a session change is treated as the same session', HOOK_FILE, t => swap(t, 'if (before.session !== session) { appTextMovedTo(session, hasText); return }', '')],
  ['the box emptied is not noticed', HOOK_FILE, t => swap(t, 'if (hadText && !hasText) appTextEmptiedBox(session, before.draft)', 'if (false) void 0')],
  ['the box refilled is not noticed', HOOK_FILE, t => swap(t, 'else if (hasText && (!hadText || draft.length - before.draft.length >= APP_TEXT_ARRIVAL_CHARS)) appTextFilledBox(session, draft, before.draft)', 'void 0')],
  ['a box of spaces counts as words', HOOK_FILE, t => swap(t, 'const hasText = draft.trim().length > 0', 'const hasText = draft.length > 0')],
  ['the hook hands no words when the box is emptied', HOOK_FILE, t => swap(t, 'appTextEmptiedBox(session, before.draft)', 'appTextEmptiedBox(session)')],
  ['the hook hands no earlier words with an arrival', HOOK_FILE, t => swap(t, 'appTextFilledBox(session, draft, before.draft)', 'appTextFilledBox(session, draft)')],
  ['growth is never an arrival', HOOK_FILE, t => swap(t, 'hasText && (!hadText || draft.length - before.draft.length >= APP_TEXT_ARRIVAL_CHARS)', '!hadText && hasText')],
  ['any growth is an arrival', HOOK_FILE, t => swap(t, 'draft.length - before.draft.length >= APP_TEXT_ARRIVAL_CHARS', 'draft.length - before.draft.length > 0')],
  ['an arrival needs 13 characters in the hook', HOOK_FILE, t => swap(t, 'draft.length - before.draft.length >= APP_TEXT_ARRIVAL_CHARS', 'draft.length - before.draft.length > APP_TEXT_ARRIVAL_CHARS')],
  ['the effect does not run for the box', HOOK_FILE, t => swap(t, '}, [session, draft])', '}, [session])')],
  // ---- the composer draft hook -------------------------------------------------------------------------------------------------------------
  ['a restored draft is not noted', DRAFT_HOOK, t => swap(t, 'if (plan.set && sessionId) appTextRestored(sessionId, plan.text) // APP-TEXT-MARK', 'void 0 // APP-TEXT-MARK')],
  ['a restored draft is noted for no session', DRAFT_HOOK, t => swap(t, 'appTextRestored(sessionId, plan.text)', 'appTextRestored(null, plan.text)')],
  // ---- the socket hook -----------------------------------------------------------------------------------------------------------------------
  ['the field goes out with the flag off', WS, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED) addAppTextField', 'if (true) addAppTextField')],
  ['the field takes the wrong option', WS, t => swap(t, 'options?.appText); // APP-TEXT-MARK: data.app_text', 'options?.appTexts); // APP-TEXT-MARK: data.app_text')],
  ['the field is never added', WS, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED) addAppTextField(message.data as unknown as Record<string, unknown>, options?.appText);', 'void 0;')],
  // ---- the page ------------------------------------------------------------------------------------------------------------------------------
  ['every message is taken for the box\'s own', PAGE, t => swap(t, 'appTextForSend(messageText, submittedDraft.trim() === messageText) }', 'appTextForSend(messageText, true) }')],
  ['no message is taken for the box\'s own', PAGE, t => swap(t, 'appTextForSend(messageText, submittedDraft.trim() === messageText) }', 'appTextForSend(messageText, false) }')],
  ['the typed send never attaches', PAGE, t => swap(t, 'options = { ...options, appText: appTextForSend(messageText, submittedDraft.trim() === messageText) }', 'void 0')],
  ['the typed send attaches with the flag off', PAGE, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED) options = {', 'if (true) options = {')],
  ['the typed send never spends', PAGE, t => swap(t, 'appTextSent(options?.appText)', 'void 0')],
  ['a message that is not the box\'s spends the box\'s strings', PAGE, t => swap(t, 'success === true && submittedDraft.trim() === messageText) appTextSent', 'success === true) appTextSent')],
  ['the typed send spends before it knows', PAGE, t => swap(t, 'STUDIO_APP_TEXT_MARK_ENABLED && success === true && submittedDraft.trim() === messageText) appTextSent', 'STUDIO_APP_TEXT_MARK_ENABLED && submittedDraft.trim() === messageText) appTextSent')],
  ['the prefill in the box is not placed', PAGE, t => swap(t, 'placeAppText(prefill, session.currentSessionIdRef.current)', 'void 0')],
  ['the prefill is placed for the old session', PAGE, t => swap(t, 'placeAppText(prefill, session.currentSessionIdRef.current)', 'placeAppText(prefill)')],
  ['the handoff send does not name the text', PAGE, t => swap(t, '...appTextOnly(prefill) } }); return } // APP-TEXT-MARK', ' } }); return } // APP-TEXT-MARK')],
  ['the handoff line names the wrong text', PAGE, t => swap(t, '...appTextOnly(prefill) } }); return } // APP-TEXT-MARK', '...appTextOnly(`${prefill}!`) } }); return } // APP-TEXT-MARK')],
  ['the direct send does not name the text', PAGE, t => swap(t, '...appTextOnly(prefill), // APP-TEXT-MARK: Director wrote', '// APP-TEXT-MARK: Director wrote')],
  ['the staged brief is not placed', PAGE, t => swap(t, 'placeAppText(workflowBrief)', 'void 0')],
  ['a starter is placed while it waits as a card', PAGE, t => swap(t, 'if (!inputMessage.trim()) placeAppText(text)', 'placeAppText(text)')],
  ['a starter is not placed', PAGE, t => swap(t, 'if (!inputMessage.trim()) placeAppText(text)', 'void 0')],
  ['the template ingest line does not name itself', PAGE, t => swap(t, '...appTextOnly(messageText), // APP-TEXT-MARK: Studio wrote', '// APP-TEXT-MARK: Studio wrote')],
  ['the hook is not mounted', PAGE, t => swap(t, 'useStudioAppText(inputMessage, currentSessionId)', 'void 0')],
  ['the manual deck does not copy the source box', PAGE, t => swap(t, 'appTextHandoff(sourceSessionId, newSessionId) // APP-TEXT-MARK', 'void 0 // APP-TEXT-MARK')],
  ['the manual deck copies the wrong way', PAGE, t => swap(t, 'appTextHandoff(sourceSessionId, newSessionId)', 'appTextHandoff(newSessionId, sourceSessionId)')],
  ['the hand-over send names no strings', PAGE, t => swap(t, '...(STUDIO_APP_TEXT_MARK_ENABLED ? { appText: appTextForSend(pending.text, true, pending.new_session_id) } : {}),', '')],
  ['the hand-over send is not the box\'s text', PAGE, t => swap(t, 'appTextForSend(pending.text, true, pending.new_session_id)', 'appTextForSend(pending.text, false, pending.new_session_id)')],
  ['the hand-over send reads the page\'s box, not the new session\'s', PAGE, t => swap(t, 'appTextForSend(pending.text, true, pending.new_session_id)', 'appTextForSend(pending.text, true)')],
  ['the hand-over send ignores the flag', PAGE, t => swap(t, '...(STUDIO_APP_TEXT_MARK_ENABLED ? { appText: appTextForSend(pending.text, true, pending.new_session_id) } : {}),', '...{ appText: appTextForSend(pending.text, true, pending.new_session_id) },')],
  ['the new session\'s box is not spent', PAGE, t => swap(t, 'clearAppText(pending.new_session_id) // APP-TEXT-MARK', 'void 0 // APP-TEXT-MARK')],
  ['the page\'s box is spent, not the new session\'s', PAGE, t => swap(t, 'clearAppText(pending.new_session_id) // APP-TEXT-MARK', 'clearAppText() // APP-TEXT-MARK')],
  // ---- the hand-over hook and the composer ----------------------------------------------------------------------------------------------------
  ['the brief put back is not held', HANDOFF_HOOK, t => swap(t, 'placeAppText(handoff.text) // APP-TEXT-MARK', 'void 0 // APP-TEXT-MARK')],
  ['the brief put back is held with the wrong text', HANDOFF_HOOK, t => swap(t, 'placeAppText(handoff.text) // APP-TEXT-MARK', 'placeAppText(handoff.text.trim() + "!") // APP-TEXT-MARK')],
  ['a command\'s words are not held', COMMANDS, t => swap(t, 'appendAppText(resolution.text)', 'void 0')],
]
announce = false
const cleanFailed = results.some(([, error]) => error)
for (const [name, rel, mutate] of MUTANTS) {
  if (cleanFailed) { console.log(`SKIPPED mutant (the clean run failed first): ${name}`); continue }
  let caught = false, why = '', mutated = null
  try { mutated = mutate(read(rel)) } catch (error) { results.push([`mutant anchor: ${name}`, error]); console.log(`BROKEN mutant (its anchor is gone): ${name}`); continue }
  try { await all({ [rel]: mutated }, ROUTES[rel]) } catch (error) { caught = true; why = String(error.message).split('\n')[0].slice(0, 110) }
  checks++
  console.log(`${caught ? 'CAUGHT' : 'SURVIVED'} mutant: ${name}${process.env.APP_TEXT_WHY ? `  <- ${why}` : ''}`)
  if (!caught) results.push([`mutant survived: ${name}`, new Error('survived')])
}
// the sources suite catches the structural ones on its own: each of these changes one source text and sourceSuite must refuse it
const TAUGHT = 'scripts/test-studio-chat-v2-fix-s.mjs'
const SOURCE_MUTANTS = [
  ['a marked line without its marker', PAGE, text => swap(text, 'placeAppText(workflowBrief) // APP-TEXT-MARK', 'placeAppText(workflowBrief)')],
  ['a taught proof\'s import loses its marker', TAUGHT, text => swap(text, "from './studio-app-text-strip.mjs' // APP-TEXT-MARK", "from './studio-app-text-strip.mjs' //")],
  ['a taught proof reads through this change\'s strip last, not first', TAUGHT, text => swap(text, 'stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), \'utf8\')))', 'stripAppText(rel, stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), \'utf8\')))')],
  ['a taught proof carries a stray edit', TAUGHT, text => `${text}\n// a stray edit\n`],
  ['a taught proof is not taught', 'scripts/test-studio-chat-v2-mid-d.mjs', text => text.split('\n').filter(line => !/stripAppText/.test(line)).join('\n')],
  ['the registry line goes', REGISTRY, text => text.split('\n').filter(line => !/studio-app-text-strip\.mjs'\)\)\.stripAppText/.test(line)).join('\n')],
  ['the page gains a stray line', PAGE, text => text.replace('useStudioAppText(inputMessage, currentSessionId) // APP-TEXT-MARK', 'useStudioAppText(inputMessage, currentSessionId) // APP-TEXT-MARK\n  void 0')],
  ['the composer draft hook gains a stray line', DRAFT_HOOK, text => `${text}\nvoid 0\n`],
  ['the flow-control put-back changes', 'hooks/use-studio-flow-control.ts', text => swap(text, 'setDraft(value => (value.trim() ? value : text))', 'setDraft(value => text)')],
]
for (const [name, rel, edit] of SOURCE_MUTANTS) {
  let caught = false, why = ''
  overlay[rel] = edit(fs.readFileSync(path.join(root, rel), 'utf8'))
  try { sourceSuite() } catch (error) { caught = true; why = String(error.message).split('\n')[0].slice(0, 110) } finally { delete overlay[rel] }
  checks++
  console.log(`${caught ? 'CAUGHT' : 'SURVIVED'} mutant: ${name}${process.env.APP_TEXT_WHY ? `  <- ${why}` : ''}`)
  if (!caught) results.push([`mutant survived: ${name}`, new Error('survived')])
}

release()
const failed = results.filter(([, error]) => error)
if (failed.length) {
  for (const [label, error] of failed) console.error(`\n${label}\n${error.stack ?? error.message}`)
  console.error(`\nstudio app text: ${failed.length} FAILED`)
  process.exit(1)
}
console.log(`\nstudio app text: ${checks} checks, all mutants caught`)
