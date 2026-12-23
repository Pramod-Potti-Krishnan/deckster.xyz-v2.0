// DECK-1 (web-guard contract addition A, CHIEF CA2-651): proof of NEXT_PUBLIC_STUDIO_APP_TEXT_MARK_ENABLED (the string "true", default off, build-time).
// When Studio itself put ready-made words in the message box, the message it sends carries them as data.app_text, so that Director does not count them as typed by the person.
//   lib/studio-app-text.ts (the pure rules and the page's memory), hooks/use-studio-app-text.ts (keeps the memory in step with the box), marked lines in app/builder/page.tsx,
//   components/builder/chat/studio-chat-commands.tsx and hooks/use-deckster-websocket-v2.ts, and the .env.example block.
//
//   A. The module, function by function: the flag, the list (blank, repeat, the newest ten, no string ever cut, a long one whole), place / append, the session, spent, the wire field, the memory with the flag on and off.
//   B. The hook with real React effects: the box emptied, the session changed, the first session assigned, the page going away, the flag off.
//   C. The REAL socket hook, base and this tree: flag off puts the same bytes on the socket as uat for the same sends (appText in the options or not); flag on adds data.app_text only when something was placed.
//   D. The REAL page code (taken out of app/builder/page.tsx by its syntax tree, run with the real module): Director's prefill (put in the box, auto-sent two ways), the staged brief, a starter, the template ingest line, the
//      brief handed over again after a failed send, and the typed send itself (the box's own words carry the strings; a voice turn or a draft that is not the box's carries none; a failed send keeps them).
//   E. The REAL composer: a "/" command's pre-filled words are appended to the memory.
//   F. The sources: every site where Studio puts text in the box is accounted for, every marked line is an insertion that carries the marker (two documented put-backs), stripping gives uat's files byte for byte, the gates,
//      .env.example, the registry, the scope, no secrets.
//   G. MUTANTS: every one of them must be caught by A-F.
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const release = installHostNetworkGuard(net, dns)
let checks = 0
const ok = (condition, message) => { checks++; assert.ok(condition, message) }
const eq = (actual, expected, message) => { checks++; assert.deepEqual(actual, expected, message) }
let announce = true // false while the mutants run
const overlay = {} // the mutants of the sources suite put a changed text here
const read = rel => (Object.prototype.hasOwnProperty.call(overlay, rel) ? overlay[rel] : fs.readFileSync(path.join(root, rel), 'utf8'))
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
function loadLib(env = ON, text = read(LIB)) {
  const module = { exports: {} }
  new Function('module', 'exports', 'require', 'process', compile(text, LIB))(module, module.exports, () => { throw new Error('the module must stay import-free') }, { env })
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
function libSuite(libText = read(LIB)) {
  for (const [name, env] of SPELLINGS) eq(loadLib(env, libText).STUDIO_APP_TEXT_MARK_ENABLED, false, `flag off: ${name}`)
  const L = loadLib(ON, libText)
  eq(L.STUDIO_APP_TEXT_MARK_ENABLED, true, 'flag on: the string "true"')
  eq([L.APP_TEXT_MAX_STRINGS, L.APP_TEXT_LONG_STRING], [10, 20000], 'ten strings, 20,000 characters named by the contract')

  // -- the list ---------------------------------------------------------------------------------------------------------------------------
  eq(plain(L.appTextList(['a', 'b'])), ['a', 'b'], 'a list keeps its order')
  eq(plain(L.appTextList(['a', '', '  ', null, 7, undefined, {}, 'b', 'a'])), ['a', 'b'], 'blank and non-string entries go, a repeat is kept once (the first)')
  eq([plain(L.appTextList(null)), plain(L.appTextList('abc')), plain(L.appTextList({ 0: 'a' })), plain(L.appTextList(undefined))], [[], [], [], []], 'anything that is not a list is nothing')
  eq(plain(L.appTextList(['  padded  ', 'tail '])), ['  padded  ', 'tail '], 'a string is exact: its spaces are its own (a cut or a trim would not be found in the text)')
  const twelve = Array.from({ length: 12 }, (_, i) => `s${i + 1}`)
  eq(plain(L.appTextList(twelve)), twelve.slice(2), 'more than ten: the newest ten')
  eq(L.appTextList([LONG])[0], LONG, 'a string longer than 20,000 characters goes whole, never cut')
  eq(L.appTextList([LONG, 'x'])[0].length, 25000, 'and stays whole beside others')
  const before = ['a', 'a', 'b']; L.appTextList(before); eq(before, ['a', 'a', 'b'], 'the list given is not changed')

  // -- placed, per session, spent ---------------------------------------------------------------------------------------------------------
  const m0 = L.EMPTY_APP_TEXT
  eq(plain(L.appTextPlaced(m0, 'Hello', 'replace', 's1')), { session: 's1', strings: ['Hello'] }, 'a placement is remembered with its session')
  eq(plain(L.appTextPlaced(L.appTextPlaced(m0, 'A', 'replace', 's1'), 'B', 'replace', 's1').strings), ['B'], 'replace: the box holds exactly the new text, the earlier one has left it')
  eq(plain(L.appTextPlaced(L.appTextPlaced(m0, 'A', 'append', 's1'), 'B', 'append', 's1').strings), ['A', 'B'], 'append: the memory grows')
  eq(plain(L.appTextPlaced(L.appTextPlaced(m0, 'A', 'append', 's1'), 'A', 'append', 's1').strings), ['A'], 'the same string twice is one entry')
  eq(plain(L.appTextPlaced(L.appTextPlaced(m0, 'A', 'append', 's1'), 'B', 'append', 's2')), { session: 's2', strings: ['B'] }, 'append in another session starts again')
  eq(L.appTextPlaced(L.appTextPlaced(m0, 'A', 'replace', 's1'), '   ', 'replace', 's1').strings.length, 1, 'a blank text places nothing')
  eq(L.appTextPlaced(m0, null, 'replace', 's1'), m0, 'a non-string places nothing (the same memory comes back)')
  eq(plain(L.appTextPlaced(m0, 'A', 'append', null)), { session: null, strings: ['A'] }, 'a placement before any session is known is kept')
  const eleven = Array.from({ length: 11 }, (_, i) => `p${i + 1}`).reduce((memory, text) => L.appTextPlaced(memory, text, 'append', 's1'), m0)
  eq(plain(eleven.strings), Array.from({ length: 10 }, (_, i) => `p${i + 2}`), 'eleven appends: the newest ten')
  eq(L.appTextPlaced(m0, LONG, 'replace', 's1').strings[0], LONG, 'a long string is placed whole')
  const one = L.appTextPlaced(m0, 'A', 'replace', 's1')
  eq([plain(L.appTextForSession(one, 's1')), plain(L.appTextForSession(one, 's2')), plain(L.appTextForSession(one, null))], [['A'], [], ['A']], 'a message carries only its own session\'s strings (an unknown session is not another one)')
  eq(plain(L.appTextForSession(L.appTextPlaced(m0, 'A', 'replace', null), 's9')), ['A'], 'strings placed before a session was known go with the first message of it')
  const two = L.appTextPlaced(L.appTextPlaced(m0, 'A', 'append', 's1'), 'B', 'append', 's1')
  eq(plain(L.appTextSpent(two, ['A']).strings), ['B'], 'spent: only the strings that went; one placed since stays')
  eq([L.appTextSpent(two, []), L.appTextSpent(two, undefined), L.appTextSpent(two, ['zzz'])], [two, two, two], 'spent with nothing, or with a string not held: the same memory')
  eq(plain(L.appTextSpent(two, ['A', 'B']).strings), [], 'spent: all of them')
  eq([L.appTextOnSession(two, 's1'), plain(L.appTextOnSession(two, 's2')), L.appTextOnSession(two, null)], [two, plain(L.EMPTY_APP_TEXT), two], 'session: the same keeps, another one forgets, an unknown one (null) is not a move')
  eq(plain(L.appTextOnSession(L.appTextPlaced(m0, 'A', 'replace', null), 's5')), { session: 's5', strings: ['A'] }, 'the first assignment (no session, then one) is not a move: the strings stay, now with that session')
  eq(plain(L.appTextOnSession(m0, 's5')), plain(m0), 'nothing held, nothing to forget')

  // -- the wire field ---------------------------------------------------------------------------------------------------------------------
  const data = { text: 'hi' }
  ok(L.addAppTextField(data, ['A', 'B']) === data, 'the field is added in place')
  eq(plain(data), { text: 'hi', app_text: ['A', 'B'] }, 'data.app_text: the exact strings')
  for (const none of [undefined, null, [], [''], ['  '], 'abc', [1, null], {}]) eq(plain(L.addAppTextField({ text: 'hi' }, none)), { text: 'hi' }, `no field for ${JSON.stringify(none)}`)
  eq(L.addAppTextField({}, [LONG]).app_text[0].length, 25000, 'a long string goes on the wire whole')
  eq(plain(L.addAppTextField({}, twelve).app_text), twelve.slice(2), 'twelve strings on the wire: the newest ten')
  eq(plain(L.appTextOnly('Make a deck')), { appText: ['Make a deck'] }, 'a message Studio wrote whole: the text is the one string')
  eq(plain(L.appTextOnly('  ')), { appText: [] }, 'a blank one lists nothing')
  for (const [name, env] of SPELLINGS) eq(plain(loadLib(env, libText).appTextOnly('Make a deck')), {}, `appTextOnly with the flag off (${name}): nothing`)

  // -- the page's memory, flag on ---------------------------------------------------------------------------------------------------------
  const on = loadLib(ON, libText)
  eq(plain(on.appTextForSend()), [], 'nothing placed: nothing to send')
  on.appTextSessionIs('s1')
  on.placeAppText('Prefill A'); eq(plain(on.appTextForSend()), ['Prefill A'], 'placed in the page\'s session')
  on.placeAppText('Starter B'); eq(plain(on.appTextForSend()), ['Starter B'], 'a second placement replaces the box: only the new text')
  on.appendAppText('Add a slide after slide 3 about '); eq(plain(on.appTextForSend()), ['Starter B', 'Add a slide after slide 3 about '], 'a command\'s words are appended')
  on.appTextSent(['Starter B']); eq(plain(on.appTextForSend()), ['Add a slide after slide 3 about '], 'the strings that went are spent')
  on.appTextSessionIs('s2'); eq(plain(on.appTextForSend()), [], 'another session: forgotten')
  on.placeAppText('For the new one', 's3'); on.appTextSessionIs('s3'); eq(plain(on.appTextForSend()), ['For the new one'], 'a placement for a session the page has not moved to yet survives the move to it')
  on.appTextSessionIs('s4'); eq(plain(on.appTextForSend()), [], 'and goes with the next move')
  on.placeAppText('Again'); on.clearAppText(); eq([plain(on.appTextForSend()), plain(on.appTextMemory().strings)], [[], []], 'cleared')
  on.placeAppText('   '); eq(plain(on.appTextMemory().strings), [], 'a blank placement is nothing')

  // -- flag off: nothing is held, nothing is sent -----------------------------------------------------------------------------------------
  for (const [name, env] of SPELLINGS) {
    const off = loadLib(env, libText)
    off.appTextSessionIs('s1'); off.placeAppText('A'); off.appendAppText('B'); off.appTextSent(['A'])
    eq([plain(off.appTextForSend()), plain(off.appTextMemory())], [[], plain(off.EMPTY_APP_TEXT)], `flag off (${name}): the page's calls hold nothing and send nothing`)
  }
}

// ============================================================================================================================================
// B. The hook (real effects on the offline React host)
// ============================================================================================================================================
async function hookSuite(texts = {}) {
  const make = env => {
    const world = createEnvironment({ processEnv: { ...BASE_ENV, ...env } })
    const loader = createModuleLoader({ root, globals: world.globals, stubs: { react: React } })
    return withFileText({ [LIB]: texts[LIB] ?? null, [HOOK_FILE]: texts[HOOK_FILE] ?? null }, () => ({ lib: loader.load(LIB), hook: loader.load(HOOK_FILE) }))
  }
  async function mount(env) {
    const { lib, hook } = make(env)
    let setProps
    function Probe() { const [props, set] = React.useState({ draft: '', session: null }); setProps = set; hook.useStudioAppText(props.draft, props.session); return null }
    const rootNode = new Root(); rootNode.setElement(React.createElement(Probe))
    const settle = async () => { for (let quiet = 0, rounds = 0; quiet < 2; rounds++) { if (rounds > 80) throw new Error('did not settle'); await macrotask(); quiet = rootNode.flush() ? 0 : quiet + 1 } }
    await settle()
    return { lib, set: async props => { setProps(previous => ({ ...previous, ...props })); await settle() }, held: () => plain(lib.appTextMemory().strings), unmount: () => rootNode.unmount() }
  }
  { // flag on
    const h = await mount(ON)
    await h.set({ draft: 'x', session: 's1' })
    h.lib.placeAppText('Brief A'); eq(h.held(), ['Brief A'], 'placed')
    await h.set({ draft: 'Brief A and my own words' }); eq(h.held(), ['Brief A'], 'the person types around it: still held')
    await h.set({ draft: '' }); eq(h.held(), [], 'the box is emptied: forgotten')
    h.lib.placeAppText('Brief B'); await h.set({ draft: 'Brief B' }); eq(h.held(), ['Brief B'], 'placed together with the box taking it: held')
    await h.set({ draft: '   ' }); eq(h.held(), [], 'a box of spaces is empty')
    h.lib.placeAppText('Brief C'); await h.set({ draft: 'Brief C' }); await h.set({ session: 's2' }); eq(h.held(), [], 'the session changes: forgotten')
    h.lib.placeAppText('Brief D', 's3'); await h.set({ draft: 'Brief D', session: 's3' }); eq(h.held(), ['Brief D'], 'a prefill placed for the new session, then the move to it: held')
    await h.set({ session: null }); eq(h.held(), ['Brief D'], 'no session for a moment is not a move')
    await h.set({ draft: 'Brief D plus', session: 's3' }); eq(h.held(), ['Brief D'], 'the same session again: held')
    h.unmount(); eq(h.held(), [], 'the page goes away: forgotten')
    const g = await mount(ON)
    g.lib.placeAppText('Before any session'); await g.set({ draft: 'Before any session' }); await g.set({ session: 's1' }); eq(g.held(), ['Before any session'], 'the first assignment (no session, then one) is not a move')
    await g.set({ session: 's2' }); eq(g.held(), [], 'but the next one is'); g.unmount()
  }
  for (const [name, env] of SPELLINGS) { // flag off
    const h = await mount(env)
    await h.set({ draft: 'x', session: 's1' }); h.lib.placeAppText('Brief A'); await h.set({ draft: '' }); await h.set({ session: 's2' })
    eq([h.held(), plain(h.lib.appTextForSend())], [[], []], `flag off (${name}): the effects do nothing and nothing is held`)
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
    head.lib.appTextSessionIs(null); head.lib.placeAppText('Held in the page')
    for (const args of SENDS) { await base.send(...args); await head.send(...args) }
    eq(head.sent(), base.sent(), `flag off (${name}): the head hook puts the same bytes on the socket as uat for ${SENDS.length} sends, strings or not`)
    if (name === 'unset') { const hash = frames => crypto.createHash('sha256').update(frames.join('\n')).digest('hex'); eq(hash(head.sent()), hash(base.sent()), 'flag off: the sha256 of every frame sent is uat\'s'); if (announce) console.log(`flag off: ${head.sent().length} frames on the socket, sha256 ${hash(head.sent()).slice(0, 16)} for both the head hook and uat's`) }
    ok(head.frames().length === SENDS.length && head.frames().every(frame => !('app_text' in frame.data)), `flag off (${name}): no app_text`)
    eq(plain(head.lib.appTextForSend()), [], `flag off (${name}): the page's memory holds nothing`)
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
    ['a repeat', ['a', 'a', 'b'], ['a', 'b']], ['twelve', Array.from({ length: 12 }, (_, i) => `s${i + 1}`), Array.from({ length: 10 }, (_, i) => `s${i + 3}`)]]) {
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
async function pageSuite(pageText = read(PAGE), libText = read(LIB)) {
  const page = parsePage(pageText)
  const libOn = () => loadLib(ON, libText)
  const withScope = (lib, extra) => ({ STUDIO_APP_TEXT_MARK_ENABLED: lib.STUDIO_APP_TEXT_MARK_ENABLED, appTextForSend: lib.appTextForSend, appTextSent: lib.appTextSent, placeAppText: lib.placeAppText, appendAppText: lib.appendAppText, appTextOnly: lib.appTextOnly, console, ...extra })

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
  {
    const lib = libOn(); lib.appTextSessionIs('s1'); lib.placeAppText('Prefill A')
    const got = await typed({ lib, draft: 'Prefill A and mine', text: 'Prefill A and mine' })
    eq([got.result, plain(got.calls.sent[0][3])], [true, { deepResearch: false, appText: ['Prefill A'] }], 'the box\'s own words go with the strings placed in it, the other options as they were')
    eq(plain(lib.appTextForSend()), [], 'and once the bytes went, those strings are spent')
    const second = await typed({ lib, draft: 'next', text: 'next' })
    eq(plain(second.calls.sent[0][3]), { deepResearch: false, appText: [] }, 'the next message carries none')
  }
  {
    const lib = libOn(); lib.appTextSessionIs('s1'); lib.placeAppText('Prefill A')
    const got = await typed({ lib, draft: '  Prefill A  ', text: 'Prefill A' })
    eq(plain(got.calls.sent[0][3].appText), ['Prefill A'], 'the draft is the box\'s words when it is the message trimmed (a handed-over request sent again)')
    lib.placeAppText('Prefill A')
    const voice = await typed({ lib, draft: 'something typed', text: 'a spoken turn' })
    eq([plain(voice.calls.sent[0][3]), plain(lib.appTextForSend())], [{ deepResearch: false }, ['Prefill A']], 'a message that is not the box\'s words (a voice turn) carries none and spends none')
    const failed = await typed({ lib, draft: 'Prefill A', text: 'Prefill A', sends: false })
    eq([failed.result, failed.calls.toasts, plain(failed.calls.sent[0][3].appText), plain(lib.appTextForSend())], [false, 1, ['Prefill A'], ['Prefill A']], 'a send that did not go keeps them (the draft is still in the box)')
    const thrown = await typed({ lib, draft: 'Prefill A', text: 'Prefill A', throws: true })
    eq([thrown.result, plain(lib.appTextForSend())], [false, ['Prefill A']], 'a send that threw keeps them too')
    const stale = await typed({ lib, draft: 'Prefill A', text: 'Prefill A', current: false })
    eq([stale.result, plain(lib.appTextForSend())], [false, []], 'bytes that went out are spent even when the page has moved on')
  }
  {
    const lib = loadLib({}, libText); lib.appTextSessionIs('s1'); lib.placeAppText('Prefill A')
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
    const lib = libOn(); lib.appTextSessionIs('old')
    const calls = directive({ lib, handoff, payload: { directive: 'new_session', prefill_prompt: '  Make a deck about growth  ', auto_send: true }, identity: { company: 'Acme' } })
    const options = handoff ? calls.arm[0].options : calls.sends[0][3]
    eq(plain(options), { deckIdentity: { company: 'Acme' }, appText: ['Make a deck about growth'] }, `an auto-sent prefill (${handoff ? 'sent on the new session\'s socket' : 'sent at once'}) is Studio's whole message: the (trimmed) text is app text, the identity as before`)
    eq([handoff ? calls.arm[0].text : calls.sends[0][0], calls.input, plain(lib.appTextForSend())], ['Make a deck about growth', [], []], 'the text is the one sent, nothing is put in the box, nothing is held')
    const bare = directive({ lib, handoff, payload: { directive: 'new_session', prefill_prompt: 'Make a deck', auto_send: true } })
    eq(plain(handoff ? bare.arm[0].options : bare.sends[0][3]), { appText: ['Make a deck'] }, 'without an identity the options are the strings alone')
    const other = directive({ lib, handoff, payload: { directive: 'something_else', prefill_prompt: 'x', auto_send: true } })
    eq([other.new, other.arm.length, other.sends.length], [0, 0, 0], 'another directive does nothing')
  }
  {
    const lib = libOn(); lib.appTextSessionIs('old'); lib.placeAppText('Stale from the old session')
    const calls = directive({ lib, payload: { directive: 'new_session', prefill_prompt: 'Brief for the new deck' } })
    eq([calls.input, calls.new, calls.arm.length, calls.sends.length], [['Brief for the new deck'], 1, 0, 0], 'a prefill without auto_send goes in the box, nothing is sent')
    eq([plain(lib.appTextMemory()), plain(lib.appTextForSend())], [{ session: 'new-sess', strings: ['Brief for the new deck'] }, []], 'it is held for the NEW session (the page is not on it yet)')
    lib.appTextSessionIs('new-sess'); eq(plain(lib.appTextForSend()), ['Brief for the new deck'], 'and still held once the page has moved to it (the stale string went with the old session)')
  }
  for (const handoff of [true, false]) {
    const lib = loadLib({}, libText); lib.appTextSessionIs('old')
    const calls = directive({ lib, handoff, payload: { directive: 'new_session', prefill_prompt: 'Make a deck', auto_send: true }, identity: { company: 'Acme' } })
    eq(plain(handoff ? calls.arm[0].options : calls.sends[0][3]), { deckIdentity: { company: 'Acme' } }, `flag off: the auto-sent options are uat's (${handoff ? 'handoff' : 'direct'})`)
    const box = directive({ lib, payload: { directive: 'new_session', prefill_prompt: 'Brief' } })
    eq([box.input, plain(lib.appTextMemory())], [['Brief'], plain(lib.EMPTY_APP_TEXT)], 'flag off: the box is filled and nothing is held')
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
    const lib = libOn(); lib.appTextSessionIs('s1')
    const used = run(lib, true, 'A saved template brief')
    eq([used.input, plain(lib.appTextForSend()), used.brief], [['A saved template brief'], ['A saved template brief'], [null]], 'a staged brief used: in the box, held as app text')
    const kept = run(libOn(), false, 'Another brief'); eq([kept.input, kept.brief], [[], [null]], 'a brief kept out is not placed')
    const lib2 = libOn(); lib2.appTextSessionIs('s1'); run(lib2, false, 'Another brief'); eq(plain(lib2.appTextForSend()), [], 'and holds nothing')
    const lib3 = libOn(); lib3.appTextSessionIs('s1'); run(lib3, true, null); eq(plain(lib3.appTextForSend()), [], 'no staged brief: nothing')
    const offLib = loadLib({}, libText); const off = run(offLib, true, 'A saved template brief'); eq([off.input, plain(offLib.appTextMemory())], [['A saved template brief'], plain(offLib.EMPTY_APP_TEXT)], 'flag off: the box is filled and nothing is held')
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
    const lib = libOn(); lib.appTextSessionIs('s1')
    const empty = run(lib, '   '); eq([empty.input, empty.brief, plain(lib.appTextForSend())], [['Draft a board update'], [], ['Draft a board update']], 'a starter into an empty box: in the box, held')
    const lib2 = libOn(); lib2.appTextSessionIs('s1')
    const busy = run(lib2, 'my own words'); eq([busy.input, busy.brief, plain(lib2.appTextForSend())], [[], ['Draft a board update'], []], 'a starter while the box has words waits as the brief card: nothing placed yet, nothing held')
    const offLib = loadLib({}, libText); const off = run(offLib, ''); eq([off.input, plain(offLib.appTextMemory())], [['Draft a board update'], plain(offLib.EMPTY_APP_TEXT)], 'flag off: the box is filled and nothing is held')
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
    lib.appTextSessionIs(currentSessionId)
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
    const held = plain(lib.appTextMemory().strings)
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
    lib.appTextSessionIs(null)
    if (flag) lib.placeAppText('Earlier placement')
    await c.type('/add')
    ok(c.labels().length > 0, 'the "/" menu lists commands')
    await c.key('Enter')
    const text = c.text()
    ok(/^Add a slide after slide \d+ about $/.test(text), `the add-slide command pre-fills its words (${JSON.stringify(text)})`)
    eq(plain(lib.appTextMemory().strings), flag ? ['Earlier placement', text] : [], flag ? 'flag on: the command\'s exact words are appended to what is held' : 'flag off: nothing is held')
    c.unmount()
  }
}

// ============================================================================================================================================
// F. The sources
// ============================================================================================================================================
function sourceSuite() {
  const lib = read(LIB), hookFile = read(HOOK_FILE), ws = read(WS), page = read(PAGE), commands = read(COMMANDS)
  ok(!/^\s*import\s/m.test(lib), 'the module is import-free')
  ok(lib.includes(`process.env.${FLAG} === 'true'`), 'the flag is read statically, exact "true"')
  ok(hookFile.includes("from '@/lib/studio-app-text'") && /useEffect\(/.test(hookFile), 'the hook is a thin file over the module')
  const markers = text => text.split('\n').filter(line => strip.APP_TEXT_MARKER_RE.test(line))
  eq([markers(ws).length, markers(commands).length], [4, 2], 'the socket hook has four marked lines (import, two types, the field), the composer two (import, the command)')
  eq(markers(page).length, 11, 'the page has eleven marked lines (two imports, the hook, the hand-over line, the direct prefill, the prefill placed, the brief, the starter, the ingest line, the two of the typed send)')
  eq(markers(read(HANDOFF_HOOK)).length, 2, 'the hand-over hook has two (the import and the call after the brief is put back)')
  // every use of the module's names outside the module itself is a marked line
  const names = /\b(placeAppText|appendAppText|appTextForSend|appTextSent|appTextOnly|useStudioAppText|STUDIO_APP_TEXT_MARK_ENABLED|addAppTextField)\b/
  for (const [rel, text] of [[PAGE, page], [WS, ws], [COMMANDS, commands], [HANDOFF_HOOK, read(HANDOFF_HOOK)]]) {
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
  // no line of an app file is rewritten: against uat the diff holds only added lines (the older proofs read diffs too)
  if (hasBase) for (const rel of strip.APP_TEXT_FILES) {
    const removed = git('diff', '--unified=0', strip.APP_TEXT_BASE_COMMIT, '--', rel).split('\n').filter(line => line.startsWith('-') && !line.startsWith('---'))
    eq(removed, [], `${rel}: no line of uat's file is changed or removed (pure insertions)`)
  }
  // the older proofs this change teaches: one marked import, the read line wrapped INNERMOST, its old text put back by the strip
  eq(strip.APP_TEXT_PIN_FILES.length, 15, 'fifteen older proofs are taught')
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
  ok(/STUDIO_APP_TEXT_MARK_ENABLED && submittedDraft\.trim\(\) === messageText\) options =/.test(page) && /STUDIO_APP_TEXT_MARK_ENABLED && success === true\) appTextSent\(/.test(page), 'the typed send gates both lines on the flag')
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
    eq(changed.filter(file => !allowed.has(file)), [], 'the committed diff against uat holds this change\'s files only')
    if (changed.length > 0) eq([...allowed].filter(file => !changed.includes(file)), [], 'and every file of this change is in it')
  }
  // no credential-shaped text in what this change adds
  const added = [lib, hookFile, ...markers(page), ...markers(ws), ...markers(commands), strip.APP_TEXT_ENV_BLOCK].join('\n')
  const SECRET_SHAPES = [['s', 'k-[A-Za-z0-9]{16,}'], ['AKIA[0-9A-Z]{16}'], ['-----BEGIN [A-Z ]*PRIVATE KEY'], ['eyJ[A-Za-z0-9_-]{20,}\\.[A-Za-z0-9_-]{20,}']].map(parts => new RegExp(parts.join('')))
  ok(SECRET_SHAPES.every(shape => !shape.test(added)), 'no credential-shaped literal in what this change adds')
}

// ============================================================================================================================================
// run A-F
// ============================================================================================================================================
const ROUTES = { [LIB]: ['lib', 'hook', 'page', 'handoff'], [HOOK_FILE]: ['hook'], [WS]: ['socket'], [PAGE]: ['page'], [COMMANDS]: ['composer'], [HANDOFF_HOOK]: ['handoff'] }
async function all(over = {}, which = ['lib', 'hook', 'socket', 'page', 'handoff', 'composer']) {
  if (which.includes('lib')) libSuite(over[LIB])
  if (which.includes('hook')) await hookSuite({ [LIB]: over[LIB] ?? null, [HOOK_FILE]: over[HOOK_FILE] ?? null })
  if (which.includes('socket')) await socketSuite({ ws: over[WS] ?? read(WS), lib: over[LIB] ?? null })
  if (which.includes('page')) await pageSuite(over[PAGE] ?? read(PAGE), over[LIB] ?? read(LIB))
  if (which.includes('handoff')) await handoffSuite({ [LIB]: over[LIB] ?? null, [HANDOFF_HOOK]: over[HANDOFF_HOOK] ?? null })
  if (which.includes('composer')) await composerSuite(over[COMMANDS] ? (rel, text) => (rel === COMMANDS ? over[COMMANDS] : text) : null)
}
const results = []
async function attempt(label, fn) { try { await fn(); results.push([label, null]); console.log(`PASS ${label}`) } catch (error) { results.push([label, error]); console.log(`FAIL ${label}: ${String(error.message).split('\n').slice(0, 6).join(' | ')}`) } }

await attempt('A. the module', () => libSuite())
await attempt('B. the hook', () => hookSuite())
await attempt('C. the real socket hook', () => socketSuite())
await attempt('D. the real page code', () => pageSuite())
await attempt('H. the real hand-over hook', () => handoffSuite())
await attempt('E. the real composer', () => composerSuite())
await attempt('F. the sources', () => sourceSuite())

// ============================================================================================================================================
// G. MUTANTS
// ============================================================================================================================================
const swap = (text, from, to) => { if (!text.includes(from)) throw new Error(`mutant anchor not found: ${from.slice(0, 60)}`); return text.replace(from, () => to) }
const MUTANTS = [
  ['the flag counts for any value', LIB, t => swap(t, "=== 'true'", "!== 'false'")],
  ['the oldest ten are kept, not the newest', LIB, t => swap(t, 'out.slice(-APP_TEXT_MAX_STRINGS)', 'out.slice(0, APP_TEXT_MAX_STRINGS)')],
  ['a long string is cut', LIB, t => swap(t, 'out.push(item)', 'out.push(item.slice(0, APP_TEXT_LONG_STRING))')],
  ['strings are trimmed', LIB, t => swap(t, 'out.push(item)', 'out.push(item.trim())')],
  ['a repeat is kept twice', LIB, t => swap(t, '!seen.has(item)', 'true')],
  ['append starts again', LIB, t => swap(t, "mode === 'append' && sameSession(memory.session, session) ? memory.strings : []", '[]')],
  ['replace keeps the older strings', LIB, t => swap(t, "mode === 'append' && sameSession", "sameSession")],
  ['another session\'s strings are sent', LIB, t => swap(t, 'return sameSession(memory.session, session) ? appTextList(memory.strings) : []', 'return appTextList(memory.strings)')],
  ['a send spends every string', LIB, t => swap(t, 'memory.strings.filter(item => !sent.includes(item))', '[]')],
  ['a move to another session keeps the strings', LIB, t => swap(t, 'return EMPTY_APP_TEXT\n}', 'return memory\n}')],
  ['the first assignment forgets', LIB, t => swap(t, 'if (memory.session === null) return', 'if (memory.session === null) return EMPTY_APP_TEXT || ')],
  ['the field is added when empty', LIB, t => swap(t, 'if (list.length > 0) data.app_text = list', 'data.app_text = list')],
  ['the page\'s placement ignores the flag', LIB, t => swap(t, 'export function placeAppText(text: string, session?: string | null): void {\n  if (!STUDIO_APP_TEXT_MARK_ENABLED) return', 'export function placeAppText(text: string, session?: string | null): void {\n  if (false) return')],
  ['appTextOnly ignores the flag', LIB, t => swap(t, '(STUDIO_APP_TEXT_MARK_ENABLED ? { appText: appTextList([text]) } : {})', '({ appText: appTextList([text]) })')],
  ['the box emptied is not noticed', HOOK_FILE, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED && !draft.trim()) clearAppText()', 'void 0')],
  ['the session is not told to the module', HOOK_FILE, t => swap(t, 'appTextSessionIs(session)', 'void session')],
  ['the page going away is not noticed', HOOK_FILE, t => swap(t, 'useEffect(() => () => clearAppText(), [])', 'void 0')],
  ['a box of spaces counts as words', HOOK_FILE, t => swap(t, '!draft.trim()', "draft === ''")],
  ['the field goes out with the flag off', WS, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED) addAppTextField', 'if (true) addAppTextField')],
  ['the field takes the wrong option', WS, t => swap(t, 'options?.appText); // APP-TEXT-MARK: data.app_text', 'options?.appTexts); // APP-TEXT-MARK: data.app_text')],
  ['the field is never added', WS, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED) addAppTextField(message.data as unknown as Record<string, unknown>, options?.appText);', 'void 0;')],
  ['the typed send attaches strings to every message', PAGE, t => swap(t, 'STUDIO_APP_TEXT_MARK_ENABLED && submittedDraft.trim() === messageText) options', 'STUDIO_APP_TEXT_MARK_ENABLED) options')],
  ['the typed send never spends', PAGE, t => swap(t, 'if (STUDIO_APP_TEXT_MARK_ENABLED && success === true) appTextSent(options?.appText)', 'void 0')],
  ['the typed send spends before it knows', PAGE, t => swap(t, 'STUDIO_APP_TEXT_MARK_ENABLED && success === true) appTextSent', 'STUDIO_APP_TEXT_MARK_ENABLED) appTextSent')],
  ['the typed send never attaches', PAGE, t => swap(t, 'options = { ...options, appText: appTextForSend() }', 'void 0')],
  ['the prefill in the box is not placed', PAGE, t => swap(t, 'placeAppText(prefill, session.currentSessionIdRef.current)', 'void 0')],
  ['the prefill is placed for the old session', PAGE, t => swap(t, 'placeAppText(prefill, session.currentSessionIdRef.current)', 'placeAppText(prefill)')],
  ['the handoff send does not name the text', PAGE, t => swap(t, '...appTextOnly(prefill) } }); return } // APP-TEXT-MARK', ' } }); return } // APP-TEXT-MARK')],
  ['the handoff line names the wrong text', PAGE, t => swap(t, '...appTextOnly(prefill) } }); return } // APP-TEXT-MARK', '...appTextOnly(`${prefill}!`) } }); return } // APP-TEXT-MARK')],
  ['the direct send does not name the text', PAGE, t => swap(t, '...appTextOnly(prefill), // APP-TEXT-MARK: Director wrote', '// APP-TEXT-MARK: Director wrote')],
  ['the brief put back is not held', HANDOFF_HOOK, t => swap(t, 'placeAppText(handoff.text) // APP-TEXT-MARK', 'void 0 // APP-TEXT-MARK')],
  ['the brief put back is held with the wrong text', HANDOFF_HOOK, t => swap(t, 'placeAppText(handoff.text) // APP-TEXT-MARK', 'placeAppText(handoff.text.trim() + "!") // APP-TEXT-MARK')],
  ['the staged brief is not placed', PAGE, t => swap(t, 'placeAppText(workflowBrief)', 'void 0')],
  ['a starter is placed while it waits as a card', PAGE, t => swap(t, 'if (!inputMessage.trim()) placeAppText(text)', 'placeAppText(text)')],
  ['a starter is not placed', PAGE, t => swap(t, 'if (!inputMessage.trim()) placeAppText(text)', 'void 0')],
  ['the template ingest line does not name itself', PAGE, t => swap(t, '...appTextOnly(messageText), // APP-TEXT-MARK: Studio wrote', '// APP-TEXT-MARK: Studio wrote')],
  ['the hook is not mounted', PAGE, t => swap(t, 'useStudioAppText(inputMessage, currentSessionId)', 'void 0')],
  ['a command\'s words replace what is held', COMMANDS, t => swap(t, 'appendAppText(resolution.text)', 'void 0')],
]
announce = false
const cleanFailed = results.some(([, error]) => error)
for (const [name, rel, mutate] of MUTANTS) {
  if (cleanFailed) { console.log(`SKIPPED mutant (the clean run failed first): ${name}`); continue }
  let caught = false, why = ''
  try { await all({ [rel]: mutate(read(rel)) }, ROUTES[rel]) } catch (error) { caught = true; why = String(error.message).split('\n')[0].slice(0, 110) }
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
