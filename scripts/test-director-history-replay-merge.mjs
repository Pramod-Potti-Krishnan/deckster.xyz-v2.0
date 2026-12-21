#!/usr/bin/env node
// PK-2012-P slice R (DECK-1, 21 Dec 2026), F4 of "Studio Chat · Fix Plan": the named replay-merge test. A reopened chat must read in order, with your lines once and Maya's lines at the time
// she said them. Director re-sends its history on reconnect as chat frames with ids msg_hist_<sha> and the turn's own time; the pure rules in lib/director-chat-history.ts (CHAT-V2-FIX-R lines, used
// only with NEXT_PUBLIC_STUDIO_CHAT_V2 on) stamp a replay with Director's time, pair it one to one with the live or saved row it repeats (same speaker and words, within 2 minutes, nearest first,
// oldest replay first) and keep a replay with no twin.
//   1. screenshot 78: four turns of yours ("Hi" 10:34:05, "Hi" 10:34:40, "What can you help me with?" 10:35:00 and 10:35:30), Maya's replies between them, then a reload and Director's replay of
//      all eight. The base pipeline (modelled below on the code it copies) gives exactly what PK saw; the new rules give 8 rows, alternating, each at its own time; in both the saved-rows and the
//      "Maya's rows were never saved" variants;
//   2. a replay with no twin is kept and placed at Director's time; two identical lines a minute apart stay two (one to one); a greeting under DIRECTOR_RECONNECT_GREETING_DEDUP_ENABLED shows once;
//   3. the edges: the window (120 s in, 120.001 s out), white space, speaker, the thinking stream, another session, a replay seen again, rows saved twice before this change, a replay without a time;
//   4. chatV2RowTime (slice A's row time) reads a replay at Director's time once the socket has stamped it;
//   5. mutants: each rule, broken, is caught.
// Keyless, offline: plain node, TypeScript transpile, no network, no model call.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const plain = value => JSON.parse(JSON.stringify(value)) // values from the vm realm compared by content
const eq = count(assert.equal), ok = count(assert.ok), deepEq = count((actual, expected, message) => assert.deepEqual(plain(actual), plain(expected), message))

const HISTORY = 'lib/director-chat-history.ts'
const TRANSCRIPT = 'lib/director-transcript.ts'
const THREAD_LIB = 'lib/studio-chat-v2-thread.ts'

// ---------------------------------------------------------------- loader: one TS file, CommonJS, its own imports given (director-chat-history has none; director-transcript imports types only)
function loadTs(rel, imports = {}, source = read(rel), env = {}) {
  const module = { exports: {} }
  const js = ts.transpileModule(source, { fileName: rel, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(js, { module, exports: module.exports, process: { env }, URL, require: id => { if (id in imports) return imports[id]; throw new Error(`unexpected import ${id} in ${rel}`) } })
  return module.exports
}

// ---------------------------------------------------------------- the screenshot-78 fixture (21 Dec 2026, Eastern time = UTC-5; Director writes naive UTC ISO times)
const SID = 'sess-78'
const at = (h, m, s, ms = 0) => Date.UTC(2026, 11, 21, h + 5, m, s, ms) // local 10:34:05 -> 15:34:05Z
const naive = ms => new Date(ms).toISOString().replace('Z', '') + '000' // Director's datetime.utcnow().isoformat(): microseconds, no zone
const RELOAD = at(10, 42, 0)
const YOU = [
  { id: 'u-1', text: 'Hi', timestamp: at(10, 34, 5) },
  { id: 'u-2', text: 'Hi', timestamp: at(10, 34, 40) },
  { id: 'u-3', text: 'What can you help me with?', timestamp: at(10, 35, 0) },
  { id: 'u-4', text: 'What can you help me with?', timestamp: at(10, 35, 30) },
]
const MAYA = [
  { id: 'msg_a1', text: 'Hi! What are we making today?', at: at(10, 34, 8) },
  { id: 'msg_b2', text: 'Hi again. Tell me about the deck you need.', at: at(10, 34, 43) },
  { id: 'msg_c3', text: 'I can plan, write and build a slide deck from your notes and files.', at: at(10, 35, 4) },
  { id: 'msg_d4', text: 'Plans, outlines and finished decks, with charts and speaker notes.', at: at(10, 35, 34) },
]
// Director receives your turn a little after you send it (network + its own clock): +0.4 s here; its reply turn is stored when it is sent
const directorTurns = () => [
  { role: 'user', content: YOU[0].text, t: YOU[0].timestamp + 412 }, { role: 'assistant', content: MAYA[0].text, t: MAYA[0].at },
  { role: 'user', content: YOU[1].text, t: YOU[1].timestamp + 388 }, { role: 'assistant', content: MAYA[1].text, t: MAYA[1].at },
  { role: 'user', content: YOU[2].text, t: YOU[2].timestamp + 401 }, { role: 'assistant', content: MAYA[2].text, t: MAYA[2].at },
  { role: 'user', content: YOU[3].text, t: YOU[3].timestamp + 395 }, { role: 'assistant', content: MAYA[3].text, t: MAYA[3].at },
]
/** Director's _replay_conversation_history: one chat frame per turn, id msg_hist_<12 hex>, role, the turn's own time. */
const replayFrames = (turns = directorTurns()) => turns.map((turn, i) => ({ type: 'chat_message', message_id: `msg_hist_${(0xabc000 + i).toString(16).padStart(12, '0')}`, session_id: SID, role: turn.role, timestamp: naive(turn.t), payload: { text: turn.content, sub_title: null, list_items: null, format: 'markdown' } }))
/** A saved Maya row as the Builder restores it (use-builder-session.ts: no role, the clientTimestamp from the saved time). */
const savedMaya = m => ({ message_id: m.id, session_id: SID, timestamp: naive(m.at), type: 'chat_message', payload: { text: m.text }, clientTimestamp: Date.parse(naive(m.at) + 'Z') })

const H = loadTs(HISTORY)
const T = loadTs(TRANSCRIPT)

// ---------------------------------------------------------------- the two pipelines from socket to thread
// The BASE pipeline, modelled on the code it copies (unchanged by this slice, switch off): the socket stamps every frame with Date.now() (use-deckster-websocket-v2.ts), duplicates by id only;
// FIX 9 (use-builder-session.ts) adds each replayed user turn missingDirectorUserTurns calls missing to your turns; MessageList turns role-user frames into your rows, de-duplicates
// (deduplicateDirectorTranscript) and sorts by time (your number, else the frame's clientTimestamp, else its timestamp).
// The NEW pipeline adds this slice's lines, each in the same place: historyReplayClientTimestamp at the stamp, isPairedAssistantReplay before the add, missingDirectorUserTurnsPaired in FIX 9,
// collapseHistoryReplays before the de-duplication.
function pipeline({ on, restoredMaya, now = RELOAD, frames = replayFrames(), you = YOU, live = [], lib = H }) {
  const pairs = new Map()
  let messages = restoredMaya.map(savedMaya)
  const stamp = (frame, ms) => ({ ...frame, clientTimestamp: on ? lib.historyReplayClientTimestamp(frame, ms) : ms })
  for (const { frame, ms } of live) if (!messages.some(m => m.message_id === frame.message_id)) messages = [...messages, stamp(frame, ms)]
  for (const frame of frames) {
    if (messages.some(m => m.message_id === frame.message_id)) continue
    if (on && lib.isPairedAssistantReplay(frame, messages, pairs)) continue
    messages = [...messages, stamp(frame, now)]
  }
  let userMessages = [...you]
  const missing = on ? lib.missingDirectorUserTurnsPaired(SID, messages, userMessages) : lib.missingDirectorUserTurns(SID, messages, userMessages)
  const recovered = missing.map(m => ({ id: m.message_id, text: m.payload.text, timestamp: lib.directorHistoryTimestamp(m.timestamp) })).filter(r => !userMessages.some(u => u.id === r.id))
  userMessages = [...userMessages, ...recovered].sort((a, b) => a.timestamp - b.timestamp)
  const combined = [...userMessages.map(m => ({ ...m, messageType: 'user' })), ...messages.map(m => m.role === 'user'
    ? { id: m.message_id, text: m.payload.text, timestamp: lib.directorHistoryTimestamp(m.timestamp), messageType: 'user' }
    : { ...m, messageType: 'bot' })]
  const rows = on ? lib.collapseHistoryReplays(combined, lib.transcriptReplayRow) : combined
  const time = r => r.messageType === 'user' ? r.timestamp : Number.isFinite(r.clientTimestamp) ? r.clientTimestamp : lib.directorHistoryTimestamp(r.timestamp)
  const sorted = T.deduplicateDirectorTranscript(rows, userMessages).sort((a, b) => time(a) - time(b))
  return { rows: sorted.map(r => ({ who: r.messageType === 'user' ? 'you' : 'maya', text: r.messageType === 'user' ? r.text : r.payload.text, at: time(r), id: r.messageType === 'user' ? r.id : r.message_id })), messages, recovered, pairs }
}
const clock = ms => { const d = new Date(ms - 5 * 3600e3); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}:${String(d.getUTCSeconds()).padStart(2, '0')}` }
const EXPECTED = [
  ['you', 'Hi', '10:34:05'], ['maya', MAYA[0].text, '10:34:08'], ['you', 'Hi', '10:34:40'], ['maya', MAYA[1].text, '10:34:43'],
  ['you', 'What can you help me with?', '10:35:00'], ['maya', MAYA[2].text, '10:35:04'], ['you', 'What can you help me with?', '10:35:30'], ['maya', MAYA[3].text, '10:35:34'],
]
const view = rows => rows.map(r => [r.who, r.text, clock(r.at)])

// ================================================================ 1. screenshot 78
function screenshotSuite(lib = H) {
  // (a) base, Maya's rows never saved (PK's deck): your four lines twice, at the top; all four of Maya's under the reload time, after them
  const pk = pipeline({ on: false, restoredMaya: [], lib })
  deepEq(pk.rows.map(r => r.who), ['you', 'you', 'you', 'you', 'you', 'you', 'you', 'you', 'maya', 'maya', 'maya', 'maya'], 'base: screenshot 78, your lines on top (each twice), Maya under them')
  eq(pk.rows.filter(r => r.who === 'you').length, 8, 'base: your lines twice')
  deepEq([...new Set(pk.rows.filter(r => r.who === 'maya').map(r => clock(r.at)))], ['10:42:00'], 'base: every Maya line at the reload time (one "Maya 10:42" block)')
  eq(pk.recovered.length, 4, 'base: FIX 9 adds the four replayed turns of yours (and saves them: the doubles become permanent)')
  // (b) base, Maya's rows saved: Maya's lines twice as well
  const saved = pipeline({ on: false, restoredMaya: MAYA, lib })
  eq(saved.rows.length, 16, 'base, rows saved: sixteen rows for eight turns')
  // (c) new, both variants: eight rows, alternating, each at its own time
  for (const [label, restoredMaya] of [['Maya\'s rows saved', MAYA], ['Maya\'s rows never saved (PK\'s deck)', []]]) {
    const r = pipeline({ on: true, restoredMaya, lib })
    deepEq(view(r.rows), EXPECTED, `new (${label}): 8 rows, alternating, each at its own time`)
    eq(r.recovered.length, 0, `new (${label}): none of your replayed turns is added again (none is saved again)`)
  }
  const kept = pipeline({ on: true, restoredMaya: MAYA, lib })
  eq(kept.messages.filter(m => lib.isHistoryReplayId(m.message_id)).length, 4, 'new, rows saved: Maya\'s four replays never enter the thread; your four role-user replays do (MessageList pairs them)')
  deepEq(kept.rows.map(r => r.id), ['u-1', 'msg_a1', 'u-2', 'msg_b2', 'u-3', 'msg_c3', 'u-4', 'msg_d4'], 'new, rows saved: the live and saved rows are the ones drawn')
  const healed = pipeline({ on: true, restoredMaya: [], lib })
  deepEq(healed.rows.filter(r => r.who === 'maya').map(r => r.id.startsWith('msg_hist_')), [true, true, true, true], 'new, never saved: Maya\'s replays (no twin) are kept, at Director\'s time')
  deepEq([...healed.pairs.keys()], [], '... and paired with nothing')
  // a second reload of the healed deck: the replays (saved once, ids unchanged) are the saved rows now, the next replay repeats their ids: nothing doubles
  const again = pipeline({ on: true, restoredMaya: [], you: YOU, lib, frames: replayFrames(), live: healed.messages.filter(m => m.role !== 'user').map(m => ({ frame: m, ms: m.clientTimestamp })) })
  deepEq(view(again.rows), EXPECTED, 'new: a second reload of the healed deck reads the same')
  // the same in a second tab or from Past chats: no local copy of the socket state, the same saved rows: the same answer
  deepEq(view(pipeline({ on: true, restoredMaya: MAYA, now: at(11, 2, 0), lib }).rows), EXPECTED, 'new: opened later (another tab, Past chats): the same order and times')
}

// ================================================================ 2. the named cases
function casesSuite(lib = H) {
  // a replay with no twin is kept and placed at Director's time
  const lone = { type: 'chat_message', message_id: 'msg_hist_000000000lone', session_id: SID, role: 'assistant', timestamp: naive(at(10, 30, 0)), payload: { text: 'An earlier answer nobody saved.' } }
  eq(lib.historyReplayClientTimestamp(lone, RELOAD), at(10, 30, 0), 'a replay is stamped with Director\'s time')
  eq(lib.historyReplayClientTimestamp({ ...lone, message_id: 'msg_live1' }, RELOAD), RELOAD, 'a live frame keeps the browser\'s clock')
  eq(lib.historyReplayClientTimestamp({ ...lone, timestamp: 'not a time' }, RELOAD), RELOAD, 'a replay without a readable time keeps the browser\'s clock')
  eq(lib.historyReplayClientTimestamp({ ...lone, timestamp: '2026-12-21T15:30:00+00:00' }, RELOAD), at(10, 30, 0), 'an explicit zone is read as given')
  // Director's companion train (not live yet) adds payload.original_timestamp, the stored time, ISO UTC with Z: it wins over the frame's timestamp, which wins over the browser's clock
  const stored = { ...lone, timestamp: naive(RELOAD), payload: { ...lone.payload, original_timestamp: new Date(at(10, 29, 30, 250)).toISOString() } }
  eq(lib.historyReplayClientTimestamp(stored, RELOAD + 5), at(10, 29, 30, 250), 'payload.original_timestamp first')
  eq(lib.historyReplayClientTimestamp({ ...stored, payload: { ...stored.payload, original_timestamp: 'not a time' } }, RELOAD + 5), RELOAD, 'an unreadable original_timestamp: the frame\'s timestamp')
  eq(lib.historyReplayClientTimestamp({ ...stored, payload: { ...stored.payload, original_timestamp: 42 } }, RELOAD + 5), RELOAD, 'a number is not an ISO time: the frame\'s timestamp')
  eq(lib.historyReplayClientTimestamp({ ...stored, payload: { ...stored.payload, original_timestamp: '' }, timestamp: undefined }, RELOAD + 5), RELOAD + 5, 'neither: the browser\'s clock')
  eq(lib.historyReplayClientTimestamp({ ...stored, payload: null }, RELOAD + 5), RELOAD, 'no payload: the frame\'s timestamp')
  eq(lib.historyReplayClientTimestamp({ ...stored, message_id: 'msg_live1' }, RELOAD + 5), RELOAD + 5, 'a live frame keeps the browser\'s clock, original_timestamp or not')
  eq(lib.directorFrameReplayRow(stored).at, at(10, 29, 30, 250), 'the pairing reads original_timestamp too')
  // a replay whose frame time is the reconnect (outside the window) still pairs by its stored time
  const late = { ...replayFrames()[1], timestamp: naive(RELOAD) }
  eq(lib.isPairedAssistantReplay(late, MAYA.map(savedMaya), new Map()), false, 'frame time at the reconnect, no original_timestamp: no twin in the window')
  eq(lib.isPairedAssistantReplay({ ...late, payload: { ...late.payload, original_timestamp: new Date(MAYA[0].at + 900).toISOString() } }, MAYA.map(savedMaya), new Map()), true, 'with original_timestamp: paired with the line it repeats')
  eq(lib.isPairedAssistantReplay(lone, MAYA.map(savedMaya), new Map()), false, 'no twin: not paired (added)')
  const r = pipeline({ on: true, restoredMaya: MAYA, lib, frames: [...replayFrames(), lone] })
  deepEq(view(r.rows), [['maya', lone.payload.text, '10:30:00'], ...EXPECTED], 'it is drawn at 10:30, before the others')
  // two identical lines a minute apart pair one to one
  const hi = (id, t) => ({ type: 'chat_message', message_id: id, session_id: SID, role: 'assistant', timestamp: naive(t), payload: { text: 'Sure.' } })
  const twins = [hi('msg_s1', at(10, 0, 0)), hi('msg_s2', at(10, 1, 0))]
  const pairs = new Map()
  ok(lib.isPairedAssistantReplay(hi('msg_hist_0000000000s1', at(10, 0, 0, 300)), twins, pairs), 'the first "Sure." replay pairs')
  ok(lib.isPairedAssistantReplay(hi('msg_hist_0000000000s2', at(10, 1, 0, 300)), twins, pairs), 'the second pairs too')
  deepEq([...pairs.entries()], [['msg_hist_0000000000s1', 'msg_s1'], ['msg_hist_0000000000s2', 'msg_s2']], 'each with the nearest line')
  eq(lib.isPairedAssistantReplay(hi('msg_hist_0000000000s3', at(10, 1, 30)), twins, pairs), false, 'a third "Sure." replay finds both lines taken: kept (one to one)')
  ok(lib.isPairedAssistantReplay(hi('msg_hist_0000000000s1', at(10, 0, 0, 300)), twins, pairs), 'the first replay seen again (a reconnect): still paired')
  const you2 = [{ id: 'y1', text: 'Hi', timestamp: at(10, 0, 0) }, { id: 'y2', text: 'Hi', timestamp: at(10, 1, 0) }]
  const reps = [{ message_id: 'msg_hist_000000000yh1', session_id: SID, type: 'chat_message', role: 'user', timestamp: naive(at(10, 0, 0, 400)), payload: { text: 'Hi' } },
    { message_id: 'msg_hist_000000000yh2', session_id: SID, type: 'chat_message', role: 'user', timestamp: naive(at(10, 1, 0, 400)), payload: { text: 'Hi' } }]
  deepEq(lib.missingDirectorUserTurnsPaired(SID, reps, you2), [], 'your two "Hi"s a minute apart: both replays pair (nothing missing)')
  deepEq(lib.missingDirectorUserTurnsPaired(SID, reps, you2.slice(0, 1)).map(m => m.message_id), ['msg_hist_000000000yh2'], 'one of yours lost: the other replay is missing (recovered once)')
  deepEq(lib.missingDirectorUserTurns(SID, reps, you2).map(m => m.message_id), ['msg_hist_000000000yh1', 'msg_hist_000000000yh2'], 'the exact rule (switch off) calls both missing')
  // the greeting under DIRECTOR_RECONNECT_GREETING_DEDUP_ENABLED: the live greeting carries its replay's id and time
  const greet = { type: 'chat_message', message_id: 'msg_hist_00000000greet', session_id: SID, role: 'assistant', timestamp: naive(at(10, 33, 50)), payload: { text: "Hello! I'm your presentation assistant." } }
  const g = pipeline({ on: true, restoredMaya: MAYA, lib, live: [{ frame: greet, ms: at(10, 33, 50, 900) }], frames: [greet, ...replayFrames()] })
  eq(g.rows.filter(row => row.text === greet.payload.text).length, 1, 'the dedup greeting is shown once')
  eq(g.rows[0].text, greet.payload.text, '... first, at its own time')
  // the same greeting without the dedup flag: a live id and a replay id, paired
  const g2 = pipeline({ on: true, restoredMaya: MAYA, lib, live: [{ frame: { ...greet, message_id: 'msg_greet1', timestamp: naive(at(10, 33, 50)) }, ms: at(10, 33, 50, 900) }], frames: [greet, ...replayFrames()] })
  eq(g2.rows.filter(row => row.text === greet.payload.text).length, 1, 'the plain greeting and its replay: shown once')
}

// ================================================================ 3. the edges
function edgesSuite(lib = H) {
  const row = (id, role, text, t) => ({ id, role, text, at: t })
  const pair = rows => [...lib.pairHistoryReplays(rows).entries()]
  const W = lib.REPLAY_PAIR_WINDOW_MS
  eq(W, 120000, 'the window is 2 minutes'); eq(lib.HISTORY_REPLAY_PREFIX, 'msg_hist_', 'Director\'s replay prefix')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', W)]), [['msg_hist_1', 'a']], '120 s apart: paired')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', W + 1)]), [], '120.001 s apart: not paired')
  deepEq(pair([row('a', 'user', 'Hi', W), row('msg_hist_1', 'user', 'Hi', 0)]), [['msg_hist_1', 'a']], 'a replay may be earlier than its twin (clocks differ)')
  deepEq(pair([row('a', 'user', '  Make   it\nshorter ', 0), row('msg_hist_1', 'user', 'Make it shorter', 5)]), [['msg_hist_1', 'a']], 'white space: trimmed, runs read as one space')
  deepEq(pair([row('a', 'user', 'make it shorter', 0), row('msg_hist_1', 'user', 'Make it shorter', 5)]), [], 'case counts: other words are another turn')
  deepEq(pair([row('a', 'assistant', 'OK', 0), row('msg_hist_1', 'user', 'OK', 5)]), [], 'your "OK" never pairs with Maya\'s')
  deepEq(pair([row('msg_hist_0', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', 5)]), [], 'a replay is never another replay\'s twin')
  deepEq(pair([row('a', 'user', 'Hi', NaN), row('msg_hist_1', 'user', 'Hi', 5)]), [], 'a twin without a time cannot pair')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', NaN)]), [], 'a replay without a time is kept')
  deepEq(pair([row('a', 'user', '', 0), row('msg_hist_1', 'user', '', 5)]), [], 'empty words never pair')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('b', 'user', 'Hi', 60e3), row('msg_hist_1', 'user', 'Hi', 59e3), row('msg_hist_2', 'user', 'Hi', 2e3)]), [['msg_hist_2', 'a'], ['msg_hist_1', 'b']], 'oldest replay first, each to its nearest free twin')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('b', 'user', 'Hi', 50e3), row('msg_hist_1', 'user', 'Hi', 45e3)]), [['msg_hist_1', 'b']], 'the nearest twin, not the first')
  deepEq(pair([row('b', 'user', 'Hi', 10e3), row('a', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', 5e3)]), [['msg_hist_1', 'a']], 'a tie goes to the earlier twin (by time, not place)')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('b', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', 5e3)]), [['msg_hist_1', 'a']], 'the same time: the first in place')
  deepEq(pair([row('a', 'user', 'Hi', 0), row('msg_hist_1', 'user', 'Hi', 5), row('msg_hist_1', 'user', 'Hi', 5)]), [['msg_hist_1', 'a']], 'a replay present twice (saved before, replayed again) is one turn')
  // collapse drops every row with a paired id and keeps the rest, in order
  const rows = [{ k: 'x' }, { messageType: 'user', id: 'a', text: 'Hi', timestamp: 0 }, { messageType: 'user', id: 'msg_hist_1', text: 'Hi', timestamp: 400 }, { messageType: 'user', id: 'msg_hist_1', text: 'Hi', timestamp: 400 }, { type: 'action_request', message_id: 'msg_hist_9' }]
  deepEq(lib.collapseHistoryReplays(rows, lib.transcriptReplayRow), [rows[0], rows[1], rows[4]], 'collapse: both copies of a paired replay go; rows it cannot read stay, in order')
  ok(lib.collapseHistoryReplays(rows, () => null).every((r, i) => r === rows[i]), 'nothing read: the same rows')
  // frames as the pairing reads them
  deepEq(lib.directorFrameReplayRow({ type: 'chat_message', message_id: 'm', payload: { text: 'x', ephemeral: true }, timestamp: naive(0) }), null, 'the thinking stream\'s passing lines are not twins')
  deepEq(lib.directorFrameReplayRow({ type: 'action_request', message_id: 'm', payload: { prompt_text: 'x' } }), null, 'a card is not a chat row')
  deepEq(lib.directorFrameReplayRow({ type: 'chat_message', message_id: 'm', content: 'from content', clientTimestamp: 7 }), { id: 'm', role: 'assistant', text: 'from content', at: 7 }, 'words from content and the browser\'s time when Director gave none')
  deepEq(lib.directorFrameReplayRow({ type: 'chat_message', message_id: 'm', role: 'user', payload: { text: 't' }, timestamp: '2026-12-21T15:34:05.412000', clientTimestamp: 7 }), { id: 'm', role: 'user', text: 't', at: at(10, 34, 5, 412) }, 'Director\'s own time first (naive = UTC)')
  // another session's frame is never a twin
  const other = { type: 'chat_message', message_id: 'msg_x', session_id: 'other', timestamp: naive(at(10, 34, 8)), payload: { text: MAYA[0].text } }
  eq(lib.isPairedAssistantReplay(replayFrames()[1], [other], new Map()), false, 'a line from another session does not pair')
  eq(lib.isPairedAssistantReplay(replayFrames()[0], [savedMaya(MAYA[0])], new Map()), false, 'your replayed turn is never dropped by the socket (MessageList pairs it with your row)')
  eq(lib.isPairedAssistantReplay({ ...savedMaya(MAYA[0]), message_id: 'msg_live' }, [savedMaya(MAYA[0])], new Map()), false, 'a live frame is never a replay')
  // rows saved twice before this change (FIX 9 saved each replayed turn of yours as a row of yours): drawn once
  const doubled = [...YOU, ...replayFrames().filter(f => f.role === 'user').map(f => ({ id: f.message_id, text: f.payload.text, timestamp: H.directorHistoryTimestamp(f.timestamp) }))]
  const shown = lib.collapseHistoryReplays(doubled.map(u => ({ ...u, messageType: 'user' })), lib.transcriptReplayRow)
  deepEq(shown.map(u => u.id), ['u-1', 'u-2', 'u-3', 'u-4'], 'doubles saved before this change are drawn once (no clean-up of the data needed)')
  deepEq([...lib.pairedHistoryReplayIds(SID, replayFrames(), YOU)].sort(), replayFrames().filter(f => f.role === 'user').map(f => f.message_id).sort(), 'the save check: your four replayed turns are paired (not saved); Maya\'s, with no saved row, are not')
  deepEq([...lib.pairedHistoryReplayIds(SID, [...MAYA.map(savedMaya), ...replayFrames()], YOU)].length, 8, '... with her rows saved, all eight are paired')
  ok(lib.isHistoryReplayId('msg_hist_abc') && !lib.isHistoryReplayId('msg_abc') && !lib.isHistoryReplayId(null), 'the replay id test')
}

// ================================================================ 4. chatV2RowTime reads a stamped replay at Director's time
function rowTimeSuite() {
  const V2 = loadTs('lib/studio-chat-v2.ts', { '@/lib/studio-thinking-levels': loadTs('lib/studio-thinking-levels.ts', { '@/lib/studio-agent-mode': loadTs('lib/studio-agent-mode.ts') }), '@/lib/studio-agent-mode': {} })
  const thread = loadTs(THREAD_LIB, { '@/lib/studio-chat-answered-choice': loadTs('lib/studio-chat-answered-choice.ts'), '@/lib/studio-chat-v2': V2 })
  const frame = replayFrames()[1]
  eq(thread.chatV2RowTime({ ...frame, messageType: 'bot', clientTimestamp: RELOAD }), RELOAD, 'the base stamp (switch off): the row reads the reload time')
  eq(thread.chatV2RowTime({ ...frame, messageType: 'bot', clientTimestamp: H.historyReplayClientTimestamp(frame, RELOAD) }), MAYA[0].at, 'stamped by this slice: the row reads 10:34:08, when Maya said it')
  eq(thread.chatV2RowTime({ ...savedMaya(MAYA[0]), messageType: 'bot' }), MAYA[0].at, 'a saved row reads its saved time, as before')
}

// ================================================================ run
screenshotSuite()
casesSuite()
edgesSuite()
rowTimeSuite()

// ================================================================ 5. mutants
const source = read(HISTORY)
const mutants = [
  ['export const REPLAY_PAIR_WINDOW_MS = 120_000', 'export const REPLAY_PAIR_WINDOW_MS = 100', 'a 0.1 s window (Director\'s receive time is not your send time)', screenshotSuite],
  ['export const REPLAY_PAIR_WINDOW_MS = 120_000', 'export const REPLAY_PAIR_WINDOW_MS = 60_000', 'a 1 minute window', edgesSuite],
  ["if (used.has(twin.row.id) || twin.row.role !== row.role || twin.words !== words) continue", "if (twin.row.role !== row.role || twin.words !== words) continue", 'not one to one', casesSuite],
  ["if (used.has(twin.row.id) || twin.row.role !== row.role || twin.words !== words) continue", "if (used.has(twin.row.id) || twin.words !== words) continue", 'speakers mixed', edgesSuite],
  [".sort((a, b) => a.row.at - b.row.at) // CHAT-V2-FIX-R: oldest replay first", ".sort((a, b) => b.row.at - a.row.at) // CHAT-V2-FIX-R: oldest replay first", 'newest replay first', edgesSuite],
  ["if (gap < bestGap ||", "if (best === null ||", 'the first twin, not the nearest', edgesSuite],
  ["const historyReplayWords = (text: unknown): string => typeof text === 'string' ? text.trim().replace(/\\s+/g, ' ') : ''", "const historyReplayWords = (text: unknown): string => typeof text === 'string' ? text : ''", 'white space not folded', edgesSuite],
  ["if (gap > windowMs) continue", "if (gap >= windowMs) continue", 'the window edge excluded', edgesSuite],
  ["return Number.isFinite(at) ? at : fallback // CHAT-V2-FIX-R", "return fallback // CHAT-V2-FIX-R", 'replays keep the reload time', screenshotSuite],
  ["return Number.isFinite(original) ? original : directorHistoryTimestamp(message?.timestamp) // CHAT-V2-FIX-R", "return directorHistoryTimestamp(message?.timestamp) // CHAT-V2-FIX-R", 'payload.original_timestamp ignored', casesSuite],
  ["return Number.isFinite(original) ? original : directorHistoryTimestamp(message?.timestamp) // CHAT-V2-FIX-R", "return Number.isNaN(original) ? NaN : original // CHAT-V2-FIX-R", 'no fall back to the frame\'s timestamp', casesSuite],
  ["const used = new Set(paired.values()) // CHAT-V2-FIX-R", "const used = new Set<string>() // CHAT-V2-FIX-R", 'a line already paired is given to another replay', casesSuite],
  ["pairHistoryReplays([row, ...twins.filter(t => !!t && t.role === 'assistant' && !isHistoryReplayId(t.id))], windowMs, paired)", "pairHistoryReplays([row, ...twins.filter(t => !!t && t.role === 'assistant' && !isHistoryReplayId(t.id))], windowMs, new Map())", 'the socket forgets its pairs', casesSuite],
  ["return { id: m.message_id, role: m.role === 'user' ? 'user' : 'assistant', text, at } // CHAT-V2-FIX-R", "return { id: m.message_id, role: 'assistant', text, at } // CHAT-V2-FIX-R", 'every frame read as Maya\'s', screenshotSuite],
  ["if (m.type !== 'chat_message' || typeof m.message_id !== 'string' || m.payload?.ephemeral === true) return null // CHAT-V2-FIX-R", "if (m.type !== 'chat_message' || typeof m.message_id !== 'string') return null // CHAT-V2-FIX-R", 'the thinking stream read as a twin', edgesSuite],
  ["isHistoryReplayId(m.message_id) ? !localIds.has(m.message_id) && !paired.has(m.message_id) : exact.has(m)", "isHistoryReplayId(m.message_id) ? !localIds.has(m.message_id) : exact.has(m)", 'FIX 9 ignores the pairing', screenshotSuite],
  ["return rows.filter((_, i) => { const row = seen[i]; return !(row && paired.has(row.id)) }) // CHAT-V2-FIX-R", "return rows.filter((_, i) => i >= 0) // CHAT-V2-FIX-R", 'collapse drops nothing', screenshotSuite],
  ["return !sid || !s || s === sid }).map(directorFrameReplayRow) // CHAT-V2-FIX-R", "return true }).map(directorFrameReplayRow) // CHAT-V2-FIX-R", 'another session\'s line taken as a twin', edgesSuite],
]
let killed = 0
for (const [from, to, name, suite] of mutants) {
  ok(source.includes(from), `mutant "${name}": the text it changes is there`)
  if (!suite) continue
  const lib = loadTs(HISTORY, {}, source.replace(from, () => to))
  counting = false
  let caught = false
  try { suite(lib) } catch { caught = true } finally { counting = true }
  ok(caught, `mutant "${name}" is caught`); killed++
}

console.log(`director history replay merge: ok (${checks} checks, ${killed} mutants caught)`)
