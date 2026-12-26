#!/usr/bin/env node
// PK-2012-P slice F (DECK-1, 21 Dec 2026): F3 of "Studio Chat · Fix Plan", an old deck reopened keeps its earlier conversation. Behind PK-2012-K's switch NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", with
// NEXT_PUBLIC_STUDIO_V4_SHELL; default off, build-time). No new flag.
//   1. switch-off identity, by text: every existing file is its base byte for byte once this change's marked lines come out (pure insertions); the registry and package.json too; the base has no such
//      marker; every committed file is in a registered scope;
//   2. the wiring: each marked line where it belongs, each acting line behind studioChatV2On();
//   3. the rules (lib/studio-chat-v2-trail.ts, run in a bare vm), a fixture per branch: C1 (no line of Maya's saved: Director's history is asked for), the saved trail (nothing asked), neither store (the
//      quiet line, only with evidence the deck came from a conversation), C3 (a saved outline / deck-ready frame), no deck, the store (asked for until Director's sync answers; a second reopen of a
//      saved trail asks for nothing);
//   4. the REAL Director hook, MessageList and the v2 thread (scripts/studio-chat-harness), the store fed as the Builder's restore feeds it: switch off ("unset", "false", "TRUE", "true" without the Studio
//      shell), every recorded transcript and this change's reopens give the base's bytes; switch on, a deck whose saved rows hold none of Maya's lines connects with skip_history=false and draws your
//      lines and Maya's once each, in order; the second reopen (her lines now saved) asks for nothing and draws them once; neither store: the one quiet line at the top; a saved trail: the base's bytes;
//   5. the Builder session's two effects (FIX 9's recovery and the save of Director's frames), cut out by AST and run: off, the base's calls; on, a replay with no twin is saved once as a trail write,
//      a paired one is not saved;
//   6. the save queue (hooks/use-session-persistence.ts queueMessage, cut out by AST): off, the base's; on, a trail write is neither held nor ends an opened session's quiet period, every other write as before;
//   7. the thread drawn (the store's snapshot read as the client reads it): nothing restored, the base's markup; the quiet line; a saved outline under the strawman chat and a saved deck-ready frame as one
//      quiet line each; live frames as before;
//   8. mutants: each guard and each new line, broken, is caught.
// Keyless, offline: no network, no model call, no browser (the harness's fake socket, clock and storage).
// Run: node scripts/test-studio-chat-v2-fix-f.mjs   (STUDIO_CHAT_V2_FIX_F_BASE=<commit> for another base; default 176654f3, origin/uat when this was rebased: slices M, R, V, K, K2, W and S merged)
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's
import { stripSimpleSlide } from './studio-simple-slide-strip.mjs' // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): its lines come out of every file this proof reads, before any other change's
import { stripHighLightOnly } from './studio-high-light-only-strip.mjs' // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_F_BASE || '176654f3'
const read = rel => stripAppText(rel, stripSimpleSlide(rel, stripHighLightOnly(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above // STUDIO-SIMPLE-SLIDE (DECK-1, Studio simple slide): files are read without its lines first // HIGH-LIGHT-ONLY (DECK-1, Studio high levels light only): its lines come out of every file this proof reads, before any other change's
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const haveBase = (() => { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return true } catch { return false } })()
const baseCache = new Map()
const baseSource = rel => { if (!baseCache.has(rel)) { let text = null; try { text = haveBase ? git(['show', `${BASE_COMMIT}:${rel}`]) : null } catch { text = null } baseCache.set(rel, text) } return baseCache.get(rel) }

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), deepEq = count(assert.deepEqual)
const plain = value => JSON.parse(JSON.stringify(value))

const LIB = 'lib/studio-chat-v2-trail.ts'
const HISTORY = 'lib/director-chat-history.ts'
const HOOK = 'hooks/use-deckster-websocket-v2.ts'
const SESSION = 'hooks/use-builder-session.ts'
const SAVE = 'hooks/use-session-persistence.ts'
const THREAD = 'components/builder/chat-v2/studio-chat-v2-thread.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'
const FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'

const strip = await import('./studio-chat-v2-fix-f-strip.mjs')
const { stripChatV2FixF, CHAT_V2_FIX_F_FLAG, CHAT_V2_FIX_F_MARKER, CHAT_V2_FIX_F_MARKER_RE, CHAT_V2_FIX_F_FILES, CHAT_V2_FIX_F_NEW_FILES, CHAT_V2_FIX_F_SCOPE_FILES, CHAT_V2_FIX_F_PIN_FILES, CHAT_V2_FIX_F_PIN_LINE_RE, CHAT_V2_FIX_F_REWRITES } = strip
const { LATER_CHANGE_FILES, LATER_STRIPS } = await import('./studio-later-changes.mjs')
const { runTranscript } = await import('./studio-chat-harness/transcript.mjs')
const { PROFILES } = await import('./studio-chat-harness/profiles.mjs')
const { compareSnapshots } = await import('./studio-chat-harness/snapshot.mjs')
const extract = await import('./studio-chat-harness/page-extract.mjs')
const OTHER_MARKERS = await Promise.all([
  ['./studio-chat-v2-strip.mjs', 'CHAT_V2_MARKER_RE'], ['./studio-chat-v2-mid-a-strip.mjs', 'CHAT_V2_MID_A_MARKER_RE'], ['./studio-chat-v2-mid-b-strip.mjs', 'CHAT_V2_MID_B_MARKER_RE'],
  ['./studio-chat-v2-mid-c-strip.mjs', 'CHAT_V2_MID_C_MARKER_RE'], ['./studio-chat-v2-mid-d-strip.mjs', 'CHAT_V2_MID_D_MARKER_RE'], ['./studio-chat-v2-fix-m-strip.mjs', 'CHAT_V2_FIX_M_MARKER_RE'],
  ['./studio-chat-v2-fix-r-strip.mjs', 'CHAT_V2_FIX_R_MARKER_RE'], ['./studio-chat-v2-fix-v-strip.mjs', 'CHAT_V2_FIX_V_MARKER_RE'], ['./studio-chat-v2-fix-k-strip.mjs', 'CHAT_V2_FIX_K_MARKER_RE'],
  ['./studio-chat-v2-fix-k2-strip.mjs', 'CHAT_V2_FIX_K2_MARKER_RE'], ['./studio-chat-v2-fix-w-strip.mjs', 'CHAT_V2_FIX_W_MARKER_RE'], ['./studio-chat-v2-fix-s-strip.mjs', 'CHAT_V2_FIX_S_MARKER_RE'],
].map(async ([file, name]) => [name, (await import(file))[name]]))

const marked = text => text.split('\n').filter(line => CHAT_V2_FIX_F_MARKER_RE.test(line))
const NOW = Object.fromEntries([...CHAT_V2_FIX_F_FILES, LIB].map(rel => [rel, read(rel)]))

// ================================================================ 1. switch-off identity, by text
eq(CHAT_V2_FIX_F_FLAG, FLAG); eq(CHAT_V2_FIX_F_MARKER, 'CHAT-V2-FIX-F')
for (const [text, hit] of [['x // CHAT-V2-FIX-F', true], ['x // CHAT-V2-FIX-F: why', true], ['{/* CHAT-V2-FIX-F: why */}', true], ['x // CHAT-V2-FIX-FX', false], ['x // CHAT-V2-FIX-F-2', false], ['x // CHAT-V2', false],
  ['x // CHAT-V2-FIX-K', false], ['x // CHAT-V2-FIX-S', false], ['x // CHAT-V2-FIX-W', false], ['x // CHAT-V2-MID-A', false], ['x // XCHAT-V2-FIX-F', false]])
  eq(CHAT_V2_FIX_F_MARKER_RE.test(text), hit, `the marker as a whole token: ${text}`)
for (const [name, re] of OTHER_MARKERS) ok(re instanceof RegExp && !re.test('x // CHAT-V2-FIX-F: y'), `no older slice's matcher (${name}) takes this change's lines`)
ok(LATER_STRIPS.includes(stripChatV2FixF), 'the registry runs this change\'s strip')
for (const rel of CHAT_V2_FIX_F_SCOPE_FILES) ok(LATER_CHANGE_FILES.has(rel), `the registry names ${rel} as this change's`)
const registryLines = read(REGISTRY).split('\n').filter(line => line.includes("import('./studio-chat-v2-fix-f-strip.mjs')"))
eq(registryLines.length, 2, 'two registry lines')
for (const line of registryLines) match(line, /\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice F .+ \(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/, 'each tagged with the change and its switch')
eq(JSON.parse(read(PACKAGE)).scripts['test:studio-chat-v2-fix-f'], 'node scripts/test-studio-chat-v2-fix-f.mjs', 'package.json runs this test')
ok(read(PACKAGE).includes('\n    "test:studio-chat-v2-fix-f": "node scripts/test-studio-chat-v2-fix-f.mjs",\n'), '... on one line, as the strip takes it out')
for (const rel of CHAT_V2_FIX_F_NEW_FILES) ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} is there`)
eq(stripChatV2FixF('lib/other.ts', 'a // CHAT-V2-FIX-F\n'), 'a // CHAT-V2-FIX-F\n', 'any other file is returned as it is')
eq(stripChatV2FixF(HOOK, null), null, 'a missing text is returned as it is')
if (haveBase) {
  for (const rel of [...CHAT_V2_FIX_F_FILES, REGISTRY, PACKAGE]) {
    const base = baseSource(rel)
    ok(base !== null, `${rel} is in the base`)
    eq(stripChatV2FixF(rel, read(rel)), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    eq(marked(base).length, 0, `the base ${rel} has no ${CHAT_V2_FIX_F_MARKER} line`)
  }
  for (const rel of CHAT_V2_FIX_F_NEW_FILES) eq(baseSource(rel), null, `${rel} is new`)
  // the six older proofs taught (slices R, K, K2, V, S, W): one import and the rewritten `read` line(s), each marked as a comment; put back and taken out, the base byte for byte.
  // In R, K, K2 and V this change's strip is composed innermost (it runs first, so the later slices' strips see the files as they are without this change); S and W read through it alone.
  deepEq(CHAT_V2_FIX_F_PIN_FILES, ['scripts/test-studio-chat-v2-fix-r.mjs', 'scripts/test-studio-chat-v2-fix-k.mjs', 'scripts/test-studio-chat-v2-fix-k2.mjs', 'scripts/test-studio-chat-v2-fix-v.mjs', 'scripts/test-studio-chat-v2-fix-s.mjs', 'scripts/test-studio-chat-v2-fix-w.mjs'], 'six older proofs taught')
  deepEq(Object.keys(CHAT_V2_FIX_F_REWRITES).sort(), [...CHAT_V2_FIX_F_PIN_FILES].sort(), 'rewritten lines only in the taught proofs')
  for (const rel of CHAT_V2_FIX_F_PIN_FILES) {
    const now = read(rel), base = baseSource(rel)
    ok(base !== null, `${rel} is in the base`)
    eq(stripChatV2FixF(rel, now), base, `${rel} is the base byte for byte once this change's lines come out`)
    eq(stripChatV2FixF(rel, stripChatV2FixF(rel, now)), base, `${rel}: the strip is idempotent`)
    ok(!CHAT_V2_FIX_F_PIN_LINE_RE.test(base), `the base ${rel} has no ${CHAT_V2_FIX_F_MARKER} comment`)
    const rewrites = CHAT_V2_FIX_F_REWRITES[rel]
    eq(rewrites.length, rel.endsWith('fix-r.mjs') ? 2 : 1, `${rel}: its rewritten read line(s)`)
    for (const [has, was] of rewrites) { ok(now.includes(has + '\n') && base.includes(was + '\n'), `${rel}: the rewritten line is there, its old text is the base's`); match(has, CHAT_V2_FIX_F_PIN_LINE_RE); ok(has.startsWith(was.replace(/ \/\/ CHAT-V2-.*$/, '').replace(/fs\.readFileSync.*$/, '')) && has.includes('stripChatV2FixF(rel, fs.readFileSync(path.join(repoRoot, rel), \'utf8\'))') && !CHAT_V2_FIX_F_PIN_LINE_RE.test(was), `${rel}: the only change is that the file is read through this change's strip first`) }
    const added = now.split('\n').filter(line => !base.split('\n').includes(line))
    eq(added.length, rewrites.length + 1, `${rel}: one import line besides the rewritten ones`)
    ok(added.some(line => line === "import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads"), `${rel}: the import`)
  }
  const changed = git(['diff', '--name-only', `${BASE_COMMIT}`, 'HEAD']).split('\n').filter(Boolean)
  deepEq(changed.filter(rel => !CHAT_V2_FIX_F_SCOPE_FILES.has(rel) && !LATER_CHANGE_FILES.has(rel)), [], 'every committed file is in a registered scope')
} else console.log(`skip: base ${BASE_COMMIT} is not in this checkout (switch-off identity by text)`)
ok(!/^\s*import /m.test(NOW[LIB].replace(/^\s*\/\/.*$/gm, '')), 'the rules file imports nothing (the hook, the session and the thread load it; this test runs it in a bare vm)')
ok(!/console\.|fetch\(|localStorage|sessionStorage|WebSocket/.test(NOW[LIB].replace(/^\s*\/\/.*$/gm, '')), 'the rules file logs, fetches and stores nothing')

// ================================================================ 2. the wiring
function wiring(texts) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else if (counting) checks++ }
  const hm = marked(texts[HOOK]), sm = marked(texts[SESSION]), pm = marked(texts[SAVE]), tm = marked(texts[THREAD])
  expect(hm.length === 3 && sm.length === 6 && pm.length === 2 && tm.length === 20, `marked lines: hook ${hm.length}/3, session ${sm.length}/6, save ${pm.length}/2, thread ${tm.length}/20`)
  const hook = texts[HOOK].split('\n')
  const skipAt = hook.findIndex(line => line.trim() === "handshakeUrl.searchParams.set('skip_history', skipHistory);")
  expect(skipAt > 0 && hook[skipAt + 1].trim().startsWith("if (studioChatV2On() && studioChatV2Trail.wantsHistory(socketSessionId)) handshakeUrl.searchParams.set('skip_history', 'false'); // CHAT-V2-FIX-F"), 'the hook: the forced replay right after the cache\'s skip_history, behind the switch')
  const syncAt = hook.findIndex(line => line.includes('studioCompanionStore.echo(socketSessionId'))
  expect(syncAt > 0 && hook[syncAt + 1].trim().startsWith("if (studioChatV2On() && parsedMessage.type === 'sync_response' && parsedMessage.session_id === socketSessionId) studioChatV2Trail.synced(socketSessionId, parsedMessage.payload); // CHAT-V2-FIX-F"), 'the hook: Director\'s sync read right after slice K\'s, for this socket\'s session, behind the switch')
  const session = texts[SESSION].split('\n')
  const feedAt = session.findIndex(line => line.trim().startsWith('if (studioChatV2On()) studioChatV2Trail.restored(session.id, chatV2TrailFromRows(session.messages, chatV2TrailHasDeck(session))) // CHAT-V2-FIX-F'))
  expect(feedAt > 0 && /Existing session but no messages - will auto-connect/.test(session[feedAt - 2]) && session[feedAt - 1].trim() === '}' && /transcriptScopeRef\.current === transcriptScope/.test(session.slice(feedAt + 1, feedAt + 4).join('\n')), 'session: the store is fed after both restore branches (rows, or a deck and no rows), before the receipt, behind the switch')
  expect(sm.some(line => line.trim().startsWith('if (studioChatV2On() && isHistoryReplayId(m.message_id)) { persistence.queueMessage(') && line.includes('CHAT_V2_FIX_F_TRAIL_WRITE); return }')), 'session: FIX 9 saves a replayed turn of yours as a trail write, behind the switch')
  expect(sm.some(line => line.trim().startsWith("if (studioChatV2On() && isHistoryReplayId(msg.message_id) && msg.type === 'chat_message'") && line.includes('CHAT_V2_FIX_F_TRAIL_WRITE); continue }')), 'session: the save effect saves an unpaired replay as a trail write, behind the switch')
  const saveAt = session.findIndex(line => line.trim().startsWith("if (studioChatV2On() && isHistoryReplayId(msg.message_id) && msg.type === 'chat_message'"))
  expect(saveAt > 0 && /CHAT-V2-FIX-R/.test(session[saveAt - 1]) && /chatV2FixRPaired\?\.has\(msg\.message_id\)/.test(session[saveAt - 1]), 'session: ... right after slice R\'s paired-replay skip (a paired replay never reaches it)')
  expect(sm.some(line => line.startsWith('const CHAT_V2_FIX_F_TRAIL_WRITE = { passive: true, trail: true } as const // CHAT-V2-FIX-F')), 'session: the trail write is a passive write too (any reader that does not know it holds it as before)')
  const save = texts[SAVE].split('\n')
  const gateAt = save.findIndex(line => line.trim().startsWith('if (options?.trail !== true) // CHAT-V2-FIX-F'))
  expect(gateAt > 0 && save[gateAt - 1].trim() === 'sessionCache.appendMessage(message, userText);' && save[gateAt + 1].trim().startsWith('if (STUDIO_SESSION_OPEN_READ_ONLY_ENABLED && openQuietRef.current && isOpenQuiet('), 'save: a trail write passes the quiet period\'s hold and release (one guard before the existing block)')
  expect(pm.some(line => line.trim().startsWith("trail?: boolean; // CHAT-V2-FIX-F (PK-2012-P slice F, F3; NEXT_PUBLIC_STUDIO_CHAT_V2, default off)")), 'save: the option')
  expect(!/^\s*import /m.test(pm.join('\n')), 'save: no new import (older proofs load the hook with a fixed import list)')
  // the save queue does not read the switch: a trail write is made only with the switch on (the session's two marked writes), so off nothing sets it
  const trailUses = texts[SESSION].split('\n').filter(line => line.includes('CHAT_V2_FIX_F_TRAIL_WRITE') && !line.startsWith('const CHAT_V2_FIX_F_TRAIL_WRITE'))
  expect(trailUses.length === 2 && trailUses.every(line => /^\s*if \(studioChatV2On\(\) && isHistoryReplayId\(/.test(line)), 'session: the trail write is made in two places, each behind the switch')
  expect(!/trail: true/.test(texts[SESSION].split('\n').filter(line => !line.startsWith('const CHAT_V2_FIX_F_TRAIL_WRITE')).join('\n')) && !/trail: true/.test(texts[HOOK]) && !/trail: true/.test(texts[THREAD]), 'nothing else sets a trail write')
  for (const line of [...hm, ...sm].filter(line => !/^\s*import /.test(line) && !/^const CHAT_V2_FIX_F_TRAIL_WRITE/.test(line)))
    expect(/studioChatV2On\(\)/.test(line), `every acting line reads the switch: ${line.trim().slice(0, 70)}`)
  expect(tm.filter(line => /^import /.test(line)).length === 1 && !/useSyncExternalStore/.test(texts[THREAD]), 'the thread: one import (the rules); only useState and useEffect read the store (the older proofs\' small hook runners have those two, as slice K\'s hook)')
  expect(tm.some(line => line.trim().startsWith('const chatV2FixF = useChatV2FixFTrail(sessionId) // CHAT-V2-FIX-F')), 'the thread: the store, read per session')
  expect(tm.some(line => line.trim() === 'const [entry, setEntry] = useState<ChatV2TrailEntry | null>(() => studioChatV2Trail.get(sessionId)) // CHAT-V2-FIX-F') && tm.some(line => line.trim() === 'useEffect(() => { const sync = () => setEntry(studioChatV2Trail.get(sessionId)); sync(); return studioChatV2Trail.subscribe(sync) }, [sessionId]) // CHAT-V2-FIX-F'), 'the thread: first value from the store, then kept in step with it')
  // the store is fed only inside the session hook's client effect (after the session's fetch): the server never feeds it, and the page has hydrated by then
  const effectAt = session.slice(0, feedAt).map((line, i) => /^  useEffect\(\(\) => \{/.test(line) ? i : -1).filter(i => i >= 0).pop() ?? -1
  expect(effectAt > 0 && !session.slice(effectAt + 1, feedAt).some(line => /^  \}/.test(line)), 'session: the store is fed inside a client effect')
  expect([HOOK, SAVE, THREAD].every(rel => !texts[rel].includes('studioChatV2Trail.restored(')) && texts[SESSION].split('studioChatV2Trail.restored(').length === 2, 'session: the one place that feeds the store')
  return failures
}
assert.deepEqual(wiring(NOW), [])

// ================================================================ 3. the rules, in a bare vm
const loadLib = text => { const module = { exports: {} }; vm.runInNewContext(ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module, exports: module.exports, require: id => { throw new Error(`unexpected import ${id}`) } }); return module.exports }
const L = loadLib(NOW[LIB])
const SID = 'synthetic-session-fix-f'
const iso = t => `2026-10-02T${t}` // three days before the harness's clock (2026-10-05T12:00Z): an old deck
const TRAIL = [['user', '15:04:05', 'Make a Q3 board update from my notes'], ['assistant', '15:04:45', 'Happy to. Who will see it, and how long should it be?'], ['user', '15:05:25', 'The board, about 10 slides'],
  ['assistant', '15:06:05', 'Here is a plan: results, pipeline, risks and asks, in 10 slides.'], ['user', '15:06:45', 'Looks good, build it'], ['assistant', '15:07:25', 'Building your deck now. It will be ready in a minute.']]
const youRow = ([, t, text], i) => ({ id: `synthetic-you-${i}`, sessionId: SID, messageType: 'chat_message', timestamp: iso(t) + '.000Z', payload: { text }, userText: text })
const mayaRow = ([, t, text], i) => ({ id: `msg_synthetic_maya_${i}`, sessionId: SID, messageType: 'chat_message', timestamp: iso(t) + '.000Z', payload: { text, sub_title: null, list_items: null, format: 'markdown' }, userText: null })
const PLAN = { id: `msg_plan_confirm_${SID}`, sessionId: SID, messageType: 'action_request', timestamp: iso('15:06:10.000Z'), payload: { prompt_text: 'Plan accepted.', actions: [] }, userText: null }
const SLIDES = ['Q3 at a glance', 'Revenue', 'Margin', 'Pipeline', 'Customers', 'Hiring', 'Risks', 'Product', 'Asks', 'Next quarter'].map((title, i) => ({ slide_id: `s${i + 1}`, slide_number: i + 1, title, layout: 'L25', narrative: '', key_points: [] }))
const OUTLINE = { id: 'msg_synthetic_outline', sessionId: SID, messageType: 'slide_update', timestamp: iso('15:07:30.000Z'), payload: { operation: 'full_update', metadata: { main_title: 'Q3 board update', overall_theme: 'clear', design_suggestions: '', target_audience: 'Board', presentation_duration: 20 }, slides: SLIDES, is_blank: false }, userText: null }
const READY = { id: 'msg_synthetic_ready', sessionId: SID, messageType: 'presentation_url', timestamp: iso('15:08:40.000Z'), payload: { url: 'https://layout.synthetic.invalid/p/synthetic-final', presentation_id: 'synthetic-final', slide_count: 10, message: 'Your presentation is ready!' }, userText: null }
const BLANK = { ...OUTLINE, id: 'msg_synthetic_blank', payload: { ...OUTLINE.payload, slides: [], is_blank: true } }
const sortRows = rows => [...rows].sort((a, b) => a.timestamp.localeCompare(b.timestamp))
const yours = TRAIL.map((turn, i) => [turn, i]).filter(([turn]) => turn[0] === 'user').map(([turn, i]) => youRow(turn, i))
const hers = TRAIL.map((turn, i) => [turn, i]).filter(([turn]) => turn[0] === 'assistant').map(([turn, i]) => mayaRow(turn, i))
// Director's own copy of the trail and its replays (msg_hist_<12 hex>, Director's time: your turn 0.4 s after you sent it, microseconds, no zone)
const REPLAYS = TRAIL.map(([role, t, text], i) => ({ message_id: `msg_hist_${(0xf3f000 + i).toString(16).padStart(12, '0')}`, session_id: SID, timestamp: iso(t + (role === 'user' ? '.400000' : '.000000')), type: 'chat_message', role, payload: { text, sub_title: null, list_items: null, format: 'markdown' } }))
// the rows the trail write saves (POST /messages, as the route stores them): your replays with their words as user text, Maya's without
const savedReplay = frame => ({ id: frame.message_id, sessionId: SID, messageType: 'chat_message', timestamp: new Date(frame.timestamp + 'Z').toISOString(), payload: frame.payload, userText: frame.role === 'user' ? frame.payload.text : null })
const SCENES = {
  A: { what: 'saved trail: your 3 lines, Maya\'s 3 and the plan card', rows: sortRows([...yours, ...hers, PLAN]), hasDeck: true },
  B: { what: 'plan only: the plan card, nothing else saved (Director has the 6 turns)', rows: [PLAN], hasDeck: true },
  B2: { what: 'yours only: your 3 lines and the plan card, none of Maya\'s (C1)', rows: sortRows([...yours, PLAN]), hasDeck: true },
  B2again: { what: 'B2 reopened after the replays were saved once', rows: sortRows([...yours, PLAN, ...REPLAYS.filter(f => f.role === 'assistant').map(savedReplay)]), hasDeck: true },
  Bagain: { what: 'B reopened after the replays were saved once', rows: sortRows([PLAN, ...REPLAYS.map(savedReplay)]), hasDeck: true },
  C: { what: 'neither store: the plan card only, Director\'s history empty', rows: [PLAN], hasDeck: true },
  D: { what: 'C3: your 2 lines, an outline (10 slides) and a deck-ready frame, none of Maya\'s', rows: sortRows([yours[0], yours[1], OUTLINE, READY]), hasDeck: true },
  blank: { what: 'a new chat: the blank deck only, no deck built', rows: [BLANK], hasDeck: false },
  template: { what: 'a deck with no conversation at all (nothing saved)', rows: [], hasDeck: true },
}
const sync = (count, strawman = true) => L.chatV2TrailSyncOf({ action: 'send_history', message_count: count, current_state: 'COMPLETE', has_strawman: strawman })
function rulesSuite(lib) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else if (counting) checks++ }
  const of = name => lib.chatV2TrailFromRows(plain(SCENES[name].rows), SCENES[name].hasDeck)
  const facts = Object.fromEntries(Object.keys(SCENES).map(name => [name, of(name)]))
  expect(JSON.stringify([facts.A.userRows, facts.A.mayaRows, facts.A.directorRows]) === '[3,3,1]', `A: 3 of yours, 3 of Maya's, 1 ask (${JSON.stringify(facts.A)})`)
  expect(JSON.stringify(facts.A.restoredIds) === JSON.stringify(sortRows([...hers, PLAN]).map(r => r.id)), 'A: the saved ids are the rows that are not yours')
  const force = Object.fromEntries(Object.keys(SCENES).map(name => [name, lib.chatV2TrailForceHistory(facts[name])]))
  expect(JSON.stringify(force) === JSON.stringify({ A: false, B: true, B2: true, B2again: false, Bagain: false, C: true, D: true, blank: false, template: true }), `Director's history is asked for when no line of Maya's is saved for a deck (${JSON.stringify(force)})`)
  expect(lib.chatV2TrailForceHistory(null) === false && lib.chatV2TrailForceHistory(undefined) === false, 'no restore: nothing asked')
  const note = (name, s) => lib.chatV2TrailNotSaved(facts[name], s)
  expect(note('C', sync(0)) && note('B', sync(0)), 'neither store (nothing of yours or Maya\'s saved, Director\'s history empty): the quiet line')
  expect(!note('B', sync(6)) && !note('B2', sync(0)) && !note('A', sync(0)) && !note('D', sync(0)), 'a trail in either store: no quiet line')
  expect(!note('template', sync(0, false)) && note('template', sync(0, true)), 'nothing saved at all: the line only when Director says the deck came from an outline (a deck made without a conversation gets none)')
  expect(!note('blank', sync(0)), 'no deck: no line')
  expect(!note('C', null) && !note('C', lib.chatV2TrailSyncOf({ action: 'skip_history' })) && !note('C', lib.chatV2TrailSyncOf(null)), 'no count from Director: no line')
  expect(!lib.chatV2TrailNotSaved(null, sync(0)), 'no restore: no line')
  const ephemeral = lib.chatV2TrailFromRows([PLAN, { ...mayaRow(TRAIL[1], 1), payload: { text: 'Thinking…', ephemeral: true } }, { ...mayaRow(TRAIL[1], 2), payload: { text: '  ' } }], true)
  expect(ephemeral.mayaRows === 0, 'a passing thought or an empty line is not a line of Maya\'s')
  expect(of('blank').directorRows === 0 && of('D').directorRows === 2, 'the blank deck is not a milestone; an outline and a deck-ready frame are')
  expect(lib.chatV2TrailFromRows(null, true).restoredIds.length === 0 && lib.chatV2TrailFromRows([null, 7, 'x'], false).userRows === 0, 'odd input: nothing')
  const deck = lib.chatV2TrailHasDeck
  expect(!deck({ blankPresentationUrl: 'https://layout.synthetic.invalid/p/blank', blankPresentationId: 'b' }) && deck({ finalPresentationUrl: 'https://layout.synthetic.invalid/p/f' }) && deck({ strawmanPresentationId: 's' }) && !deck({ finalPresentationUrl: '  ' }) && !deck(null), 'a deck: an outline preview or a final deck, never the blank one')
  expect(lib.CHAT_V2_TRAIL_WORDS.notSaved === "The earlier conversation for this deck wasn't saved.", 'the words of the quiet line, exactly')
  expect(lib.chatV2TrailOutlineWords(10) === 'Outline · 10 slides' && lib.chatV2TrailOutlineWords(1) === 'Outline · 1 slide' && lib.chatV2TrailOutlineWords(null) === 'Outline' && lib.chatV2TrailOutlineWords(0) === 'Outline', 'the outline line\'s words')
  expect(lib.CHAT_V2_TRAIL_WORDS.deckReady === 'Deck ready', 'the deck-ready line\'s words')
  expect(lib.chatV2TrailSlideCount({ payload: { slides: SLIDES } }) === 10 && lib.chatV2TrailSlideCount({ payload: {} }) === null, 'the slides an outline names')
  const companionWords = JSON.stringify(Object.values(lib.CHAT_V2_TRAIL_WORDS).map(w => typeof w === 'function' ? w(2) : w))
  expect(!/Maya|Felix|Bob/.test(companionWords), 'no word names the companion (its name comes from one place)')
  // the store
  const store = lib.createChatV2TrailStore()
  let heard = 0
  const off = store.subscribe(() => { heard++ })
  expect(store.get(SID) === null && store.get(null) === null && !store.wantsHistory(SID), 'nothing restored: nothing asked, nothing drawn')
  store.synced(SID, { message_count: 0 })
  expect(store.get(SID) === null && heard === 0, 'a sync for a session this tab did not restore is ignored')
  store.restored(SID, facts.B2)
  const first = store.get(SID)
  expect(store.wantsHistory(SID) && store.wantsHistory(SID) && first === store.get(SID) && heard === 1, 'restored with no line of Maya\'s: asked for (again on a socket that never opened), the same snapshot until something changes')
  expect(first.restoredIds.has(PLAN.id) && !first.restoredIds.has(yours[0].id) && Object.isFrozen(first), 'the saved ids, frozen')
  store.synced(SID, { action: 'send_history', message_count: 6, has_strawman: true })
  expect(!store.wantsHistory(SID) && store.get(SID) !== first && !store.get(SID).notSaved && heard === 2, 'Director answered: no longer asked; it has a history, so no line')
  store.restored(SID, facts.C)
  expect(store.wantsHistory(SID) && store.get(SID).sync === null && !store.get(SID).notSaved, 'a new restore asks again and forgets the earlier answer')
  store.synced(SID, { action: 'send_history', message_count: 0, has_strawman: true })
  expect(store.get(SID).notSaved, 'neither store: the line')
  store.restored('other', facts.A)
  expect(!store.wantsHistory('other') && store.get(SID).notSaved, 'sessions apart')
  off(); store.restored(SID, facts.A)
  expect(heard === 5, 'an unsubscribed listener hears nothing more')
  store.reset()
  expect(store.get(SID) === null, 'reset')
  expect(lib.studioChatV2Trail && typeof lib.studioChatV2Trail.restored === 'function', 'one store for the tab')
  return failures
}
const rulesFailures = rulesSuite(L)
assert.deepEqual(rulesFailures, [], rulesFailures.join('\n'))

// ================================================================ 4. the REAL hook, MessageList and thread, through the harness
/** Serve `texts` (rel -> text) in place of the files while `fn` runs: the harness reads the repo's files from disk. */
async function withTexts(texts, fn) {
  const targets = new Map(Object.entries(texts).filter(([, text]) => typeof text === 'string').map(([rel, text]) => [path.join(repoRoot, rel), text]))
  const original = fs.readFileSync
  fs.readFileSync = function (file, ...rest) { const hit = targets.get(path.resolve(String(file))); return hit !== undefined ? hit : original.call(this, file, ...rest) }
  try { return await fn() } finally { fs.readFileSync = original }
}
/** The store as the Builder's restore feeds it (hooks/use-builder-session.ts, the marked line after both restore branches; the harness runs only the rows' split): the rules file with one seeding line. */
const seeded = (libText, scene) => scene ? `${libText}\nstudioChatV2Trail.restored(${JSON.stringify(SID)}, chatV2TrailFromRows(${JSON.stringify(SCENES[scene].rows)}, ${SCENES[scene].hasDeck}))\n` : libText
const RECORDED_DIR = path.join(repoRoot, 'scripts/fixtures/director-chat')
const restoreShape = JSON.parse(fs.readFileSync(path.join(RECORDED_DIR, 'history-reload.json'), 'utf8')).steps.find(step => step.op === 'restore').session
const RECORDED = fs.readdirSync(RECORDED_DIR).filter(name => name.endsWith('.json')).sort().map(name => JSON.parse(fs.readFileSync(path.join(RECORDED_DIR, name), 'utf8')))
ok(RECORDED.length >= 9, 'the recorded transcripts are there')
const syncFrame = (count, skip) => ({ message_id: 'msg_sync_synthetic', session_id: SID, timestamp: '2026-10-05T12:00:01.000000', type: 'sync_response', role: 'assistant', payload: { action: skip ? 'skip_history' : 'send_history', message_count: count, current_state: 'COMPLETE', has_strawman: true } })
const planFrame = { message_id: PLAN.id, session_id: SID, timestamp: '2026-10-05T12:00:02.000000', type: 'action_request', role: 'assistant', payload: { prompt_text: 'Plan accepted.', actions: [] } }
/** A fresh-tab reopen of `scene`: the restore, the socket (its handshake), Director's sync, its replays when asked for (history = 6 turns or none), the plan card it re-sends. */
const reopen = (scene, { history = 6, replay = true } = {}) => ({
  name: `reopen-${scene}`, description: SCENES[scene].what, session: { id: SID, userId: 'synthetic-user-01' }, scene,
  steps: [
    { op: 'restore', session: { ...restoreShape, id: SID, title: 'Q3 board update (synthetic)', strawmanPreviewUrl: null, strawmanPresentationId: null, finalPresentationUrl: null, finalPresentationId: null, slideCount: 0, currentStage: 1,
      stateCache: { activeVersion: null, slideStructure: null }, messages: plain(SCENES[scene].rows) } },
    { op: 'checkpoint', label: 'restored' }, { op: 'ensureConnected' }, { op: 'open' },
    { op: 'frame', frame: syncFrame(history, !replay) }, ...(replay ? REPLAYS.slice(0, history) : []).map(frame => ({ op: 'frame', frame })), { op: 'frame', frame: planFrame },
    { op: 'checkpoint', label: 'after the sync' },
  ],
})
const run = (texts, fixture, profile, extra = {}) => withTexts({ ...texts, [LIB]: seeded(texts[LIB] ?? NOW[LIB], fixture.scene) }, async () => {
  try { return await runTranscript({ root: repoRoot, fixture, profile, processEnv: { ...PROFILES[profile], ...(fixture.env || {}), ...extra }, includeMarkup: true }) } catch (error) { return { error: String(error.message).split('\n')[0], files: {} } }
})
const BASE_TEXTS = Object.fromEntries(CHAT_V2_FIX_F_FILES.map(rel => [rel, stripChatV2FixF(rel, NOW[rel])])) // = the base's (section 1)
const differ = (a, b) => (a.error || b.error) ? (a.error === b.error ? [] : [`error: ${a.error ?? 'none'} vs ${b.error ?? 'none'}`]) : compareSnapshots(a.files, b.files, { skip: name => name === 'env.json' }).map(d => typeof d === 'string' ? d : d.name ?? JSON.stringify(d))
const handshakes = files => (files['outbound.ndjson'] || '').split('\n').filter(Boolean).map(line => JSON.parse(line)).filter(entry => entry.kind === 'handshake').map(entry => (String(entry.url).match(/skip_history=(true|false)/) || [])[1])
const WORDS = TRAIL.map(([, , text]) => text)
const threadOf = files => {
  const html = files['markup/02-after-the-sync.chat.html'] || ''
  return {
    html,
    words: html.replace(/<[^>]+>/g, '\n').split('\n').map(s => s.trim()).filter(s => WORDS.includes(s)),
    turns: html.split('data-studio-chat-v2-turn="').slice(1).filter(chunk => WORDS.some(w => chunk.includes(`>${w}<`))).map(chunk => chunk.slice(0, chunk.indexOf('"'))), // the turns that hold a line of the trail
    notes: [...html.matchAll(/data-studio-chat-v2-not-saved=""/g)].length,
  }
}
const SYNTHETIC = [reopen('A', { replay: false }), reopen('B'), reopen('B2'), reopen('B2again', { replay: false }), reopen('C', { history: 0 }), reopen('D', { history: 0 })]

// switch-off identity, by behaviour
async function offIdentity(texts, { fixtures = [...RECORDED, ...SYNTHETIC], profiles = Object.keys(PROFILES), quick = false } = {}) {
  const failures = []
  for (const fixture of fixtures) for (const profile of profiles) {
    const base = await run(BASE_TEXTS, fixture, profile)
    const variants = quick ? [['unset', {}]] : [['unset', {}], ['"false"', { [FLAG]: 'false' }], ['"TRUE"', { [FLAG]: 'TRUE' }], ...(profile === 'classic' ? [['"true" without the Studio shell', { [FLAG]: 'true' }]] : [])]
    for (const [label, extra] of variants) {
      const head = await run(texts, fixture, profile, extra)
      const diffs = differ(base, head)
      if (base.error) failures.push(`${fixture.name}/${profile}: the base run fails (${base.error})`)
      if (diffs.length) failures.push(`${fixture.name}/${profile} switch ${label}: ${diffs.slice(0, 3).join(', ')}`)
      else if (!quick && counting) checks++
    }
  }
  return failures
}
// switch on
const sameError = []
async function onChecks(texts, { recorded = true } = {}) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else if (counting) checks++ }
  const ON = { [FLAG]: 'true' }
  for (const profile of ['studio', 'studio-plain']) {
    // B2 (C1): your lines saved, none of Maya's: Director's history is asked for; each line once, in order
    const b2 = await run(texts, reopen('B2'), profile, ON), b2base = await run(BASE_TEXTS, reopen('B2'), profile, ON)
    expect(JSON.stringify(handshakes(b2.files)) === '["false"]', `B2/${profile} on: the socket asks for Director's history (skip_history ${handshakes(b2.files)})`)
    expect(JSON.stringify(handshakes(b2base.files)) === '["true"]', `B2/${profile}: without this change's lines it does not (the fault: skip_history ${handshakes(b2base.files)})`)
    const t2 = threadOf(b2.files)
    expect(JSON.stringify(t2.words) === JSON.stringify(WORDS), `B2/${profile} on: your 3 lines and Maya's 3, once each, in order (${JSON.stringify(t2.words).slice(0, 200)})`)
    expect(JSON.stringify(t2.turns) === JSON.stringify(['user', 'maya', 'user', 'maya', 'user', 'maya']), `B2/${profile} on: the turns alternate (${t2.turns.join(',')})`)
    expect(t2.notes === 0, `B2/${profile} on: no quiet line`)
    // B2 reopened (Maya's lines now saved): nothing asked, each line once
    const again = await run(texts, reopen('B2again', { replay: false }), profile, ON), tAgain = threadOf(again.files)
    expect(JSON.stringify(handshakes(again.files)) === '["true"]', `B2 second reopen/${profile} on: nothing asked (skip_history ${handshakes(again.files)})`)
    expect(JSON.stringify(tAgain.words) === JSON.stringify(WORDS) && tAgain.notes === 0, `B2 second reopen/${profile} on: not doubled (${JSON.stringify(tAgain.words).slice(0, 200)})`)
    // B2 reopened with Director replaying anyway (an older socket that sent skip_history=false): still once each (slice R's pairing)
    const forced = await run(texts, reopen('B2again'), profile, ON), tForced = threadOf(forced.files)
    expect(JSON.stringify(tForced.words) === JSON.stringify(WORDS), `B2 second reopen, replayed anyway/${profile} on: not doubled (${JSON.stringify(tForced.words).slice(0, 200)})`)
    // B: the plan card only, Director has the turns: asked for (the base asks too: no line of yours in this tab), the trail drawn
    const b = await run(texts, reopen('B'), profile, ON), tb = threadOf(b.files)
    expect(JSON.stringify(handshakes(b.files)) === '["false"]' && JSON.stringify(tb.words) === JSON.stringify(WORDS) && tb.notes === 0, `B/${profile} on: Director's history drawn once each (${JSON.stringify(tb.words).slice(0, 200)})`)
    // C: neither store: the one quiet line, at the top of the thread
    const c = await run(texts, reopen('C', { history: 0 }), profile, ON), tc = threadOf(c.files)
    expect(tc.notes === 1 && tc.html.includes("The earlier conversation for this deck wasn&#x27;t saved."), `C/${profile} on: the quiet line, once (${tc.notes})`)
    const threadAt = tc.html.indexOf('data-studio-chat-v2-thread='), noteAt = tc.html.indexOf('data-studio-chat-v2-not-saved'), firstTurn = tc.html.indexOf('data-studio-chat-v2-turn=')
    expect(threadAt >= 0 && noteAt > threadAt && (firstTurn === -1 || noteAt < firstTurn), `C/${profile} on: at the top of the thread, above the plan card`)
    const cbase = threadOf((await run(BASE_TEXTS, reopen('C', { history: 0 }), profile, ON)).files)
    expect(cbase.notes === 0, `C/${profile}: without this change's lines, nothing says so (the fault)`)
    // A: a saved trail: exactly what the switch-on tree without this change's lines gives
    const a = await run(texts, reopen('A', { replay: false }), profile, ON), abase = await run(BASE_TEXTS, reopen('A', { replay: false }), profile, ON)
    const ad = differ(abase, a)
    expect(ad.length === 0, `A/${profile} on: a saved trail is drawn as before (${ad.slice(0, 3).join(', ')})`)
    expect(JSON.stringify(threadOf(a.files).words) === JSON.stringify(WORDS), `A/${profile} on: the 6 lines`)
  }
  if (recorded) for (const fixture of RECORDED) for (const profile of ['studio', 'studio-plain']) {
    const a = await run(BASE_TEXTS, fixture, profile, ON), b = await run(texts, fixture, profile, ON)
    const diffs = differ(a, b)
    if (a.error && counting) sameError.push(`${fixture.name}/${profile}`)
    expect(diffs.length === 0, `${fixture.name}/${profile} on: a live session (nothing restored through this change), nothing changed (${diffs.slice(0, 3).join(', ')})`)
  }
  return failures
}

// ================================================================ 5. the Builder session's two effects, cut out and run
const H = loadLib(read(HISTORY))
const AT = loadLib(read('lib/user-message-attachments.ts'))
function sessionEffects(text) {
  const source = ts.createSourceFile(SESSION, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const effects = extract.findCalls(source, 'useEffect')
  const fix9 = effects.filter(call => call.arguments[0].getText(source).includes('missingDirectorUserTurns(currentSessionId, messages, userMessages)'))
  const save = effects.filter(call => call.arguments[0].getText(source).includes('Persisting bot chat_message (welcome/initial)'))
  assert.equal(fix9.length, 1, 'one FIX 9 effect'); assert.equal(save.length, 1, 'one save effect')
  return { fix9: extract.compile(fix9[0].arguments[0], source, 'FIX 9'), save: extract.compile(save[0].arguments[0], source, 'save') }
}
const USER_ROWS = rows => rows.filter(r => r.userText).map(r => ({ id: r.id, text: r.userText, timestamp: Date.parse(r.timestamp) }))
const savedFrame = row => ({ message_id: row.id, session_id: SID, timestamp: row.timestamp, type: row.messageType, payload: row.payload, clientTimestamp: Date.parse(row.timestamp) })
/** One commit's effects (FIX 9, then the save), then FIX 9 again with the turns it set: what was set and saved, and how. */
function runEffects(text, { on, scene, replays = REPLAYS }) {
  const { fix9, save } = sessionEffects(text)
  const rows = SCENES[scene].rows
  const queued = []
  let userMessages = USER_ROWS(rows)
  const updates = []
  const messages = [...rows.filter(r => !r.userText).map(savedFrame), ...replays.map(f => ({ ...f, clientTimestamp: on ? H.historyReplayClientTimestamp(f, 0) : Date.parse('2026-12-21T12:00:01Z') }))]
  const persistence = { queueMessage: (msg, userText, options) => queued.push(plain({ id: msg.message_id, type: msg.type, userText: userText ?? null, options: options ?? null, timestamp: msg.timestamp, payload: msg.payload })), updateMetadata: () => {} }
  const refs = { persistedMessageIdsRef: { current: new Set() }, userMessageIdsRef: { current: new Set() }, userMessageContentMapRef: { current: new Map() }, hasTitleFromPresentationRef: { current: false } }
  const scope = () => ({ currentSessionId: SID, messages, userMessages, persistence, isUnsavedSession: false, PASSIVE_WRITE: { passive: true }, CHAT_V2_FIX_F_TRAIL_WRITE: { passive: true, trail: true }, debugLog: () => {}, ...refs,
    missingDirectorUserTurns: H.missingDirectorUserTurns, missingDirectorUserTurnsPaired: H.missingDirectorUserTurnsPaired, pairedHistoryReplayIds: H.pairedHistoryReplayIds, isHistoryReplayId: H.isHistoryReplayId,
    directorHistoryTimestamp: H.directorHistoryTimestamp, attachmentsFromPayload: AT.attachmentsFromPayload, studioChatV2On: () => on, chatV2FixRUserMessagesRef: { current: userMessages },
    setUserMessages: updater => updates.push(updater) })
  fix9(scope())()
  save(scope())()
  for (const updater of updates.splice(0)) userMessages = updater(userMessages)
  fix9(scope())()
  for (const updater of updates.splice(0)) userMessages = updater(userMessages)
  return plain({ turns: userMessages.map(u => u.id), queued, persisted: [...refs.persistedMessageIdsRef.current].sort(), userIds: [...refs.userMessageIdsRef.current].sort() })
}
function sessionChecks(text, baseText) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else if (counting) checks++ }
  const userReplays = REPLAYS.filter(f => f.role === 'user').map(f => f.message_id), mayaReplays = REPLAYS.filter(f => f.role === 'assistant').map(f => f.message_id)
  for (const scene of ['A', 'B', 'B2', 'C']) {
    const replays = scene === 'C' ? [] : REPLAYS
    if (baseText) expect(JSON.stringify(runEffects(text, { on: false, scene, replays })) === JSON.stringify(runEffects(baseText, { on: false, scene, replays })), `session ${scene} switch off: the base's turns and saves`)
    const on = runEffects(text, { on: true, scene, replays })
    const byId = new Map()
    for (const q of on.queued) byId.set(q.id, [...(byId.get(q.id) || []), q])
    const trailIds = [...byId.keys()].filter(id => H.isHistoryReplayId(id))
    const expected = { A: [], B: [...userReplays, ...mayaReplays], B2: mayaReplays, C: [] }[scene]
    expect(JSON.stringify([...trailIds].sort()) === JSON.stringify([...expected].sort()), `session ${scene} on: the replays with no saved twin are saved (${trailIds.join(',')})`)
    expect(trailIds.every(id => byId.get(id).every(q => q.options?.trail === true && q.options?.passive === true)), `session ${scene} on: ... each as a trail write`)
    expect(trailIds.every(id => { const q = byId.get(id)[0], f = REPLAYS.find(r => r.message_id === id); return q.type === 'chat_message' && q.timestamp === f.timestamp && q.payload.text === f.payload.text && (f.role === 'user' ? q.userText === f.payload.text : q.userText === null) }), `session ${scene} on: ... with Director's words and time, your turns with their words as your text`)
    expect(new Set(on.queued.filter(q => mayaReplays.includes(q.id)).map(q => q.id)).size === on.queued.filter(q => mayaReplays.includes(q.id)).length, `session ${scene} on: each of Maya's replays saved once`)
    expect(on.queued.filter(q => !H.isHistoryReplayId(q.id)).every(q => q.options?.passive === true && q.options?.trail !== true), `session ${scene} on: every other save as before (passive)`)
    if (scene === 'B2' || scene === 'A') expect(on.queued.every(q => !userReplays.includes(q.id)) && on.turns.every(id => !userReplays.includes(id)), `session ${scene} on: your replayed turns with a saved twin are neither recovered nor saved`)
  }
  return failures
}
const sessionFailures = sessionChecks(NOW[SESSION], haveBase ? baseSource(SESSION) : null)
assert.deepEqual(sessionFailures, [], sessionFailures.join('\n'))

// ================================================================ 6. the save queue (queueMessage), cut out and run
function queueOf(text) {
  const source = ts.createSourceFile(SAVE, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const calls = extract.findCalls(source, 'useCallback').filter(call => call.arguments[0].getText(source).includes('sessionCache.appendMessage(message, userText)'))
  assert.equal(calls.length, 1, 'one queueMessage')
  return extract.compile(calls[0].arguments[0], source, 'queueMessage')
}
function runQueue(text, { on, quietFlag = true, quiet = true, writes }) {
  const queueMessage = queueOf(text)
  const log = []
  const quietState = { sessionId: SID }
  const scope = {
    isPersistableMessage: m => m.type !== 'token_usage', enabledRef: { current: true }, sessionIdRef: { current: SID }, userIdRef: { current: 'synthetic-user-01' },
    sessionCache: { appendMessage: (m, u) => log.push(['cache', m.message_id, u ?? null]) },
    STUDIO_SESSION_OPEN_READ_ONLY_ENABLED: quietFlag, openQuietRef: { current: quiet ? quietState : null }, isOpenQuiet: (q, sid) => q === quietState && sid === SID,
    openQuietHoldMessage: (q, sid, m, u) => { log.push(['held', m.message_id, u ?? null]); return true }, releaseOpenQuiet: () => { log.push(['released']); return [] },
    enqueueHeld: (held, owner, sid) => log.push(['enqueueHeld', held.length, sid]), messageQueueRef: { current: { enqueue: (owner, sid, row) => log.push(['enqueue', row.id, row.userText ?? null, row.messageType]) } },
    saveTimeoutRef: { current: null }, flushMessages: () => { log.push(['flush']) }, debounceMs: 3000,
    setTimeout: () => 1, clearTimeout: () => {}, studioChatV2On: () => on, debugLog: () => {},
  }
  const fn = queueMessage(scope)
  for (const [frame, userText, options] of writes) fn(frame, userText, options)
  return log
}
const REPLAY_MAYA = REPLAYS[1], REPLAY_YOU = REPLAYS[0], LIVE = { message_id: 'msg_live', session_id: SID, timestamp: iso('16:00:03.000000'), type: 'chat_message', payload: { text: 'Hello again' } }
const WRITES = [
  [[REPLAY_MAYA, undefined, { passive: true, trail: true }], [REPLAY_YOU, REPLAY_YOU.payload.text, { passive: true, trail: true }]],
  [[LIVE, undefined, { passive: true }]],
  [[LIVE, undefined, { passive: true }], [REPLAY_MAYA, undefined, { passive: true, trail: true }], [LIVE, 'typed', undefined]],
  [[REPLAY_MAYA, undefined, { passive: true, trail: true }], [LIVE, 'typed', {}]],
]
function queueChecks(text, baseText) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else if (counting) checks++ }
  for (const writes of WRITES) for (const quietFlag of [true, false]) for (const quiet of [true, false]) {
    const offWrites = writes.filter(([, , o]) => o?.trail !== true) // switch off, nothing makes a trail write (section 2 and 5)
    if (baseText) expect(JSON.stringify(runQueue(text, { on: false, quietFlag, quiet, writes: offWrites })) === JSON.stringify(runQueue(baseText, { on: false, quietFlag, quiet, writes: offWrites })), `queue, writes without the trail mark (quiet flag ${quietFlag}, opened ${quiet}): the base's holds, releases and saves`)
    const on = runQueue(text, { on: true, quietFlag, quiet, writes })
    const was = baseText ? runQueue(baseText, { on: true, quietFlag, quiet, writes }) : null
    const trail = writes.filter(([, , o]) => o?.trail === true).map(([f]) => f.message_id)
    expect(trail.every(id => on.some(e => e[0] === 'enqueue' && e[1] === id) && !on.some(e => e[0] === 'held' && e[1] === id)), `queue on (quiet flag ${quietFlag}, opened ${quiet}): a trail write is saved, never held`)
    const releasedBy = writes.filter(([, , o]) => !o?.passive).length
    expect(on.filter(e => e[0] === 'released').length === (quietFlag && quiet ? releasedBy : 0), `queue on (quiet flag ${quietFlag}, opened ${quiet}): only your own action ends the quiet period`)
    if (was) {
      const sameRest = JSON.stringify(on.filter(e => !trail.includes(e[1]) && e[0] !== 'flush')) === JSON.stringify(was.filter(e => !trail.includes(e[1]) && e[0] !== 'flush'))
      expect(sameRest, `queue on (quiet flag ${quietFlag}, opened ${quiet}): every other write as before`)
    }
  }
  return failures
}
const queueFailures = queueChecks(NOW[SAVE], haveBase ? baseSource(SAVE) : null)
assert.deepEqual(queueFailures, [], queueFailures.join('\n'))

// ================================================================ 7. the thread drawn
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const clientReact = React // the thread's first value comes from the store (useState), so a static draw shows what the client draws once the store is fed
const lucide = new Proxy({}, { get: (_, name) => name === '__esModule' ? true : typeof name === 'string' ? Object.assign(props => jsxRuntime.jsx('svg', { 'data-icon': name, width: props.size }), { displayName: name }) : undefined })
function threadLoader(texts) {
  const cache = new Map()
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const require = id => {
      if (id === 'react') return clientReact
      if (id === 'react/jsx-runtime') return jsxRuntime
      if (id === 'lucide-react') return lucide
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) return nodeRequire(id)
      return load(['.ts', '.tsx', ''].map(ext => target + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? target)
    }
    const text = rel in texts ? texts[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', ts.transpileModule(text, { fileName: rel, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText)(module, module.exports, require, { env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', [FLAG]: 'true' } })
    return module.exports
  }
  return load
}
const T0 = Date.UTC(2026, 9, 2, 15, 4, 5)
const frame = (row, extra = {}) => ({ message_id: row.id, session_id: SID, timestamp: row.timestamp, type: row.messageType, payload: row.payload, ...extra })
const LIVE_OUTLINE = frame({ ...OUTLINE, id: 'msg_live_outline' }), LIVE_READY = frame({ ...READY, id: 'msg_live_ready' })
const ROWS = {
  saved: [{ messageType: 'user', id: yours[0].id, text: yours[0].userText, timestamp: T0 }, frame(hers[0]), frame(OUTLINE), frame(READY), frame(PLAN)],
  combined: [{ messageType: 'user', id: yours[0].id, text: yours[0].userText, timestamp: T0 }, { type: 'combined_strawman', message_id: `combined_${OUTLINE.id}`, slideUpdate: frame(OUTLINE), presentationUrl: frame(READY) }],
  combinedQuiet: [{ type: 'combined_strawman', message_id: `combined_${OUTLINE.id}`, slideUpdate: frame(OUTLINE), presentationUrl: frame({ ...READY, payload: { ...READY.payload, message: '' } }) }],
  live: [{ messageType: 'user', id: 'u-live', text: 'Change slide 2', timestamp: T0 }, LIVE_OUTLINE, LIVE_READY, { type: 'combined_strawman', message_id: 'combined_msg_live_outline', slideUpdate: LIVE_OUTLINE, presentationUrl: frame({ ...READY, id: 'msg_live_ready', payload: { ...READY.payload, message: '' } }) }],
}
const threadProps = (rows, strawmanChat) => ({
  rows, sessionId: SID, removedIds: new Set(), fadingIds: new Set(), historicalActions: new Map(), activeBeforeLock: new Set(), building: false, strawmanChat, messagesEndRef: { current: null }, now: () => T0 + 600e3,
  formatClock: ms => String(ms), renderAsk: ask => jsxRuntime.jsx('div', { 'data-stub-ask': ask.message_id }), renderOutline: update => jsxRuntime.jsx('div', { 'data-stub-outline': update.message_id }), renderBulk: () => undefined, renderUndo: () => null,
  welcome: jsxRuntime.jsx('div', { 'data-stub-welcome': '' }),
})
/** Equal markup, React's generated ids aside: the thread's one added child slot (the quiet line, null when not drawn) moves the tree position useId is made from (_R_…_); server and client draw the same tree, so they still agree. */
const same = (a, b) => a.replace(/_R_[0-9A-Za-z]+_/g, '_R_id_') === b.replace(/_R_[0-9A-Za-z]+_/g, '_R_id_')
const draw = (load, rows, strawmanChat) => renderToStaticMarkup(React.createElement(load(THREAD).StudioChatV2Thread, threadProps(rows, strawmanChat))).replace(/<link rel="preload"[^>]*\/>/g, '') // the photo's preload hint (React's, for the companion's icon) aside
const feed = (load, scene, count) => { const lib = load(LIB); lib.studioChatV2Trail.reset(); if (scene) { lib.studioChatV2Trail.restored(SID, lib.chatV2TrailFromRows(SCENES[scene].rows, SCENES[scene].hasDeck)); if (count !== undefined) lib.studioChatV2Trail.synced(SID, { action: 'send_history', message_count: count, has_strawman: true }) } }
function threadChecks(texts) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else if (counting) checks++ }
  const now = threadLoader(texts), base = haveBase ? threadLoader({ [THREAD]: baseSource(THREAD) }) : null
  // nothing restored through this change (every live session, and the switch off where the store is never fed): the base's markup
  for (const [name, rows] of Object.entries(ROWS)) for (const strawmanChat of [false, true]) {
    feed(now)
    if (base) expect(same(draw(now, rows, strawmanChat), draw(base, rows, strawmanChat)), `thread (${name}, strawman chat ${strawmanChat}), nothing restored: the base's markup`)
  }
  // restored, Director has a history: nothing but the saved milestones the thread drew as nothing
  feed(now, 'D', 6)
  const plainSaved = draw(now, ROWS.saved, false), chatSaved = draw(now, ROWS.saved, true)
  expect(plainSaved.includes('data-stub-outline="msg_synthetic_outline"') && !plainSaved.includes('data-studio-chat-v2-trail="outline"'), 'a saved outline without the strawman chat: the outline card, as before')
  expect(chatSaved.includes('data-studio-chat-v2-trail="outline"') && chatSaved.includes('Outline · 10 slides') && !chatSaved.includes('data-stub-outline'), 'a saved outline under the strawman chat: one quiet line, "Outline · 10 slides"')
  expect((plainSaved.match(/data-studio-chat-v2-trail="deck"/g) || []).length === 1 && plainSaved.includes('Deck ready'), 'a saved deck-ready frame on its own: one quiet line, "Deck ready"')
  expect(!plainSaved.includes('data-studio-chat-v2-not-saved'), 'a history somewhere: no quiet line at the top')
  if (base) {
    feed(base, 'D', 6)
    const baseSaved = draw(base, ROWS.saved, true)
    expect(!baseSaved.includes('Outline · 10 slides') && !baseSaved.includes('Deck ready'), 'without this change\'s lines, the strawman chat draws a saved outline and a lone deck-ready frame as nothing (C3)')
    expect(same(draw(now, ROWS.combined, false), draw(base, ROWS.combined, false)), 'a saved outline and deck-ready pair with Maya\'s words, no strawman chat: as before')
  }
  const combinedChat = draw(now, ROWS.combined, true)
  expect(combinedChat.includes('Outline · 10 slides') && combinedChat.includes('data-studio-chat-v2-ready=""') && combinedChat.includes('Your presentation is ready!') && !combinedChat.includes('Deck ready'), 'a saved pair under the strawman chat: the outline line, then Maya\'s own words, as before')
  const combinedQuiet = draw(now, ROWS.combinedQuiet, false)
  expect(combinedQuiet.includes('data-stub-outline') && combinedQuiet.includes('Deck ready'), 'a saved pair whose deck-ready frame has no words: the outline as before, then "Deck ready"')
  for (const strawmanChat of [false, true]) {
    const live = draw(now, ROWS.live, strawmanChat)
    expect(!live.includes('data-studio-chat-v2-trail='), `live frames (strawman chat ${strawmanChat}): no quiet line, drawn as before`)
    if (base) { feed(base); expect(same(live, draw(base, ROWS.live, strawmanChat)), `live frames (strawman chat ${strawmanChat}): the base's markup`); feed(base, 'D', 6) }
  }
  // neither store: the quiet line, first in the thread
  feed(now, 'C', 0)
  const c = draw(now, ROWS.saved.slice(-1), false)
  const words = "The earlier conversation for this deck wasn't saved.".replace("'", '&#x27;')
  expect((c.match(/data-studio-chat-v2-not-saved=""/g) || []).length === 1 && c.includes(words), 'neither store: the quiet line, once, in its words')
  expect(/^<div data-studio-chat-v2-thread="true"><p data-studio-chat-v2-gap="" data-studio-chat-v2-not-saved="" role="note"><svg data-icon="Info"/.test(c), 'at the very top of the thread, in the after-reload line\'s look')
  expect(c.indexOf('data-studio-chat-v2-not-saved') < c.indexOf('data-stub-welcome'), '... above anything else')
  feed(now, 'C', 4)
  expect(!draw(now, ROWS.saved.slice(-1), false).includes('data-studio-chat-v2-not-saved'), 'Director has a history: no quiet line')
  feed(now, 'C')
  expect(!draw(now, ROWS.saved.slice(-1), false).includes('data-studio-chat-v2-not-saved'), 'before Director answers: no quiet line')
  // another session's restore draws nothing here
  feed(now); now(LIB).studioChatV2Trail.restored('another-session', now(LIB).chatV2TrailFromRows(SCENES.C.rows, true)); now(LIB).studioChatV2Trail.synced('another-session', { message_count: 0, has_strawman: true })
  if (base) expect(same(draw(now, ROWS.saved, true), (feed(base), draw(base, ROWS.saved, true))), 'another session\'s restore: the base\'s markup here')
  // the server's draw: its store is never fed (section 2: only the session hook's client effect feeds it), so nothing of it is drawn
  const serverReact = threadLoaderServer(texts)
  feed(serverReact)
  const serverDraw = renderToStaticMarkup(React.createElement(serverReact(THREAD).StudioChatV2Thread, threadProps(ROWS.saved, true)))
  expect(!serverDraw.includes('data-studio-chat-v2-trail') && !serverDraw.includes('data-studio-chat-v2-not-saved'), 'the server draws nothing of the store (no mismatch on hydration: the client draws it after)')
  return failures
}
/** A second loader of its own (a module copy of the store that nothing feeds, as on the server). */
function threadLoaderServer(texts) {
  const cache = new Map()
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const module = { exports: {} }
    cache.set(rel, module)
    const require = id => {
      if (id === 'react') return React
      if (id === 'react/jsx-runtime') return jsxRuntime
      if (id === 'lucide-react') return lucide
      if (id.endsWith('.css')) return {}
      const target = id.startsWith('@/') ? id.slice(2) : id.startsWith('.') ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), id)) : null
      if (target === null) return nodeRequire(id)
      return load(['.ts', '.tsx', ''].map(ext => target + ext).find(candidate => fs.existsSync(path.join(repoRoot, candidate))) ?? target)
    }
    const text = rel in texts ? texts[rel] : read(rel)
    new Function('module', 'exports', 'require', 'process', ts.transpileModule(text, { fileName: rel, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText)(module, module.exports, require, { env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', [FLAG]: 'true' } })
    return module.exports
  }
  return load
}
const threadFailures = threadChecks(NOW)
assert.deepEqual(threadFailures, [], threadFailures.join('\n'))

// ================================================================ run 4
const offFailures = await offIdentity(NOW)
assert.deepEqual(offFailures, [], offFailures.join('\n'))
const onFailures = await onChecks(NOW)
assert.deepEqual(onFailures, [], onFailures.join('\n'))

// ================================================================ 8. mutants
const mutants = [
  [HOOK, "if (studioChatV2On() && studioChatV2Trail.wantsHistory(socketSessionId))", 'if (studioChatV2Trail.wantsHistory(socketSessionId))', 'the socket asks for the history with the switch off', 'off'],
  [HOOK, "if (studioChatV2On() && studioChatV2Trail.wantsHistory(socketSessionId)) handshakeUrl.searchParams.set('skip_history', 'false');", ';', 'the socket never asks for the history (C1 stays)', 'on'],
  [HOOK, 'studioChatV2Trail.synced(socketSessionId, parsedMessage.payload);', ';', 'Director\'s sync is not read (no quiet line)', 'on'],
  [HOOK, "if (studioChatV2On() && parsedMessage.type === 'sync_response' && parsedMessage.session_id === socketSessionId) studioChatV2Trail.synced", "if (studioChatV2On()) studioChatV2Trail.synced", 'any frame counts as Director\'s sync', 'on'],
  [SESSION, 'if (studioChatV2On()) studioChatV2Trail.restored(', 'if (true) studioChatV2Trail.restored(', 'the store is fed with the switch off', 'wiring'],
  [SESSION, 'if (studioChatV2On()) studioChatV2Trail.restored(session.id, chatV2TrailFromRows(session.messages, chatV2TrailHasDeck(session)))', 'void 0', 'the store is never fed', 'wiring'],
  [SESSION, "if (studioChatV2On() && isHistoryReplayId(msg.message_id) && msg.type === 'chat_message'", "if (isHistoryReplayId(msg.message_id) && msg.type === 'chat_message'", 'the save effect writes trails with the switch off', 'session'],
  [SESSION, "persistence.queueMessage(msg, chatV2FixFUser ? ((msg as any).payload?.text || (msg as any).content || '') : undefined, CHAT_V2_FIX_F_TRAIL_WRITE); continue }", "persistence.queueMessage(msg, undefined, PASSIVE_WRITE); continue }", 'replays saved as held writes, your words lost', 'session'],
  [SESSION, "persistence.queueMessage(msg, chatV2FixFUser ? ((msg as any).payload?.text || (msg as any).content || '') : undefined, CHAT_V2_FIX_F_TRAIL_WRITE); continue }", "persistence.queueMessage(msg, undefined, CHAT_V2_FIX_F_TRAIL_WRITE); continue }", 'a replayed turn of yours saved without your words (as one of Maya\'s)', 'session-yours'],
  [SESSION, "if (studioChatV2On() && isHistoryReplayId(m.message_id)) {", "if (false) {", 'FIX 9 holds your replayed turns', 'session'],
  [SAVE, 'if (options?.trail !== true)', 'if (true)', 'the queue holds trail writes', 'queue'],
  [SAVE, 'if (options?.trail !== true)', 'if (!options?.passive)', 'the queue passes every passive write', 'queue'],
  [SESSION, "if (studioChatV2On() && isHistoryReplayId(m.message_id)) {", "if (isHistoryReplayId(m.message_id)) {", 'FIX 9 makes trail writes with the switch off', 'wiring'],
  [LIB, 'return !!restore && restore.hasDeck && restore.mayaRows === 0', 'return !!restore && restore.mayaRows === 0', 'a new chat asks for a history', 'rules'],
  [LIB, '  if (sync.messageCount !== 0) return false\n', '', 'a quiet line although Director has a history', 'rules'],
  [LIB, '  return restore.directorRows > 0 || sync.hasStrawman\n', '  return true\n', 'a quiet line on a deck made without a conversation', 'rules'],
  [LIB, "put(sessionId, { ...entry, sync: chatV2TrailSyncOf(payload), forceHistory: false })", "put(sessionId, { ...entry, sync: chatV2TrailSyncOf(payload) })", 'the history is asked for on every reconnect', 'rules'],
  [THREAD, '!!chatV2FixF?.restoredIds.has(String(frame.message_id))', '!!chatV2FixF', 'live frames become quiet lines', 'thread'],
  [THREAD, '{chatV2FixF?.notSaved ? <p', '{false ? <p', 'the quiet line is never drawn', 'thread'],
  [THREAD, 'sync(); return studioChatV2Trail.subscribe(sync) }, [sessionId])', '}, [sessionId])', 'the thread misses a restore that comes after it is drawn', 'on'],
  [THREAD, 'if (strawmanChat && row.payload?.is_blank !== true && chatV2FixFSaved(row))', 'if (false)', 'a saved outline stays invisible under the strawman chat', 'thread'],
  [THREAD, 'if (row.type === "presentation_url" && chatV2FixFSaved(row))', 'if (false)', 'a saved deck-ready frame stays invisible', 'thread'],
]
let killed = 0
for (const [rel, from, to, name, kind] of mutants) {
  const text = NOW[rel]
  ok(text.includes(from), `mutant "${name}": the text it changes is there`)
  const mutated = { ...NOW, [rel]: text.replace(from, () => to) }
  counting = false
  let failures
  const before = checks
  try {
    if (kind === 'off') failures = await offIdentity(mutated, { fixtures: [reopen('B2'), reopen('C', { history: 0 })], profiles: ['studio'], quick: true })
    else if (kind === 'on') failures = await onChecks(mutated, { recorded: false })
    else if (kind === 'wiring') failures = wiring(mutated)
    else if (kind === 'session') failures = sessionChecks(mutated[SESSION], haveBase ? baseSource(SESSION) : null)
    else if (kind === 'session-yours') failures = fix9Twice(mutated[SESSION])
    else if (kind === 'queue') failures = queueChecks(mutated[SAVE], haveBase ? baseSource(SAVE) : null)
    else if (kind === 'rules') failures = rulesSuite(loadLib(mutated[LIB]))
    else failures = threadChecks(mutated)
  } catch (error) { failures = [`threw: ${error.message}`] } finally { counting = true; checks = before }
  if ((kind === 'off' || kind === 'session' || kind === 'queue') && !haveBase) { console.log(`skip mutant "${name}" (no base)`); continue }
  ok(failures.length > 0, `mutant "${name}" is caught`); killed++
}
/** A turn of yours that FIX 9 recovered (a replay with no twin) is saved as yours once: the save effect, run after it, does not save it again as one of Maya's. */
function fix9Twice(text) {
  const on = runEffects(text, { on: true, scene: 'B' })
  const userReplays = REPLAYS.filter(f => f.role === 'user').map(f => f.message_id)
  return on.queued.filter(q => userReplays.includes(q.id) && q.userText === null).map(q => `${q.id} saved without your words`)
}
const twice = fix9Twice(NOW[SESSION])
deepEq(twice, [], 'a recovered turn of yours is never saved as one of Maya\'s')

if (sameError.length) console.log(`note: switch on, ${sameError.length} recorded transcript run(s) stop at a recorded click on a card the switch-on thread draws its own way, the same way with and without this change: ${sameError.join(', ')}`)
console.log(`studio chat v2 fix F: ok (${checks} checks, ${killed} mutants caught; ${RECORDED.length} recorded transcripts and ${SYNTHETIC.length} reopens x ${Object.keys(PROFILES).length} profiles through the real hook, MessageList and thread)`)
