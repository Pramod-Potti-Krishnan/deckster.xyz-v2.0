#!/usr/bin/env node
// PK-2012-P slice R (DECK-1, 21 Dec 2026): F4 of "Studio Chat · Fix Plan", a reopened chat in order, your lines once, Maya's lines at the time she said them. Behind PK-2012-K's switch
// NEXT_PUBLIC_STUDIO_CHAT_V2 (exact "true", with NEXT_PUBLIC_STUDIO_V4_SHELL; default off, build-time).
//   1. switch-off identity, by text: every existing file is its base byte for byte once this change's marked lines come out (pure insertions) and the taught lines are put back; the registry and
//      package.json too; the base has no such marker; every file the commit touches is in the change's scope; the registry runs this change's strip;
//   2. the wiring: each marked line where it belongs, each behind studioChatV2On();
//   3. switch-off identity, by behaviour: the REAL Director hook and MessageList (scripts/studio-chat-harness), every recorded transcript and the screenshot-78 reload (with and without Maya's rows
//      saved), in every profile: switch unset, "false", "TRUE" and "true" without the Studio shell give the base's bytes (sends, keys, calls, state, cache, markup);
//   4. switch on, the same harness: the screenshot-78 reload reads 8 rows, yours and Maya's alternating, each at its own time (the <time> in the thread); the recorded transcripts, which carry no
//      replay, give exactly what the switch-on tree without this change's lines gives;
//   5. the Builder session's two effects (FIX 9's recovery and the save of Director's frames), cut out of hooks/use-builder-session.ts by AST and run: off, the base's calls; on, a paired replay is
//      neither recovered nor saved, a replay with no twin is saved once;
//   6. mutants: each guard and each new line, broken, is caught.
// Keyless, offline: no network, no model call, no browser (the harness's fake socket, clock and storage).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import ts from 'typescript'
import { stripChatV2FixV } from './studio-chat-v2-fix-v-strip.mjs' // CHAT-V2-FIX-V (PK-2012-P slice V): slice V's registry and package.json lines (and nothing else of this change's files) are put aside first, as slice M's put-back does for this change
import { stripChatV2FixK2 } from './studio-chat-v2-fix-k2-strip.mjs' // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out of every file this proof reads
import { stripChatV2FixS } from './studio-chat-v2-fix-s-strip.mjs' // CHAT-V2-FIX-S (PK-2012-P slice S): slice S's lines come out of the files this proof reads (its registry and package.json lines, its thread lines, its lines in the older proofs it teaches)
import { stripChatV2FixF } from './studio-chat-v2-fix-f-strip.mjs' // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out of every file this proof reads
import { stripAppText } from './studio-app-text-strip.mjs' // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out of every file this proof reads, before any other change's

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
// The base: origin/uat when this was built (c164634e: PK-2012-K, PK-2012-L slices A to D, L2, the PK-2012-P prep (PR 736) and slice M (PR 737)). Set STUDIO_CHAT_V2_FIX_R_BASE for another one.
const BASE_COMMIT = process.env.STUDIO_CHAT_V2_FIX_R_BASE || 'c164634e'
const read = rel => stripChatV2FixK2(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))) // CHAT-V2-FIX-K2 (PK-2012-P slice K2): files are read without slice K2's lines (its registry and package.json lines, and its marked lines in the strips it widened) // CHAT-V2-FIX-F (PK-2012-P slice F): slice F's lines come out first // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above
const git = args => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] })
const haveBase = (() => { try { git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`]); return true } catch { return false } })()
const baseCache = new Map()
const baseSource = rel => { if (!baseCache.has(rel)) { let text = null; try { text = haveBase ? git(['show', `${BASE_COMMIT}:${rel}`]) : null } catch { text = null } baseCache.set(rel, text) } return baseCache.get(rel) }

let checks = 0, counting = true
const count = fn => (...args) => { if (counting) checks++; return fn(...args) }
const eq = count(assert.equal), ok = count(assert.ok), match = count(assert.match), deepEq = count(assert.deepEqual)
const plain = value => JSON.parse(JSON.stringify(value))

const HISTORY = 'lib/director-chat-history.ts'
const HOOK = 'hooks/use-deckster-websocket-v2.ts'
const LIST = 'components/builder/message-list.tsx'
const SESSION = 'hooks/use-builder-session.ts'
const REGISTRY = 'scripts/studio-later-changes.mjs'
const PACKAGE = 'package.json'
const FLAG = 'NEXT_PUBLIC_STUDIO_CHAT_V2'

const strip = await import('./studio-chat-v2-fix-r-strip.mjs')
const { stripChatV2FixR, CHAT_V2_FIX_R_FLAG, CHAT_V2_FIX_R_MARKER, CHAT_V2_FIX_R_MARKER_RE, CHAT_V2_FIX_R_FILES, CHAT_V2_FIX_R_PIN_FILES, CHAT_V2_FIX_R_PIN_REWRITES, CHAT_V2_FIX_R_NEW_FILES, CHAT_V2_FIX_R_SCOPE_FILES } = strip
const { LATER_CHANGE_FILES, LATER_STRIPS } = await import('./studio-later-changes.mjs')
const { runTranscript } = await import('./studio-chat-harness/transcript.mjs')
const { PROFILES } = await import('./studio-chat-harness/profiles.mjs')
const { compareSnapshots } = await import('./studio-chat-harness/snapshot.mjs')
const extract = await import('./studio-chat-harness/page-extract.mjs')
const { stripChatV2FixK } = await import('./studio-chat-v2-fix-k-strip.mjs') // CHAT-V2-FIX-K (PK-2012-P slice K, after this change): slice K's marked lines in the hook, the registry and package.json come out first in the identity checks below

const marked = text => text.split('\n').filter(line => CHAT_V2_FIX_R_MARKER_RE.test(line))
const NOW = Object.fromEntries(CHAT_V2_FIX_R_FILES.map(rel => [rel, read(rel)]))

// ================================================================ 1. switch-off identity, by text
eq(CHAT_V2_FIX_R_FLAG, FLAG); eq(CHAT_V2_FIX_R_MARKER, 'CHAT-V2-FIX-R')
for (const [text, hit] of [['x // CHAT-V2-FIX-R', true], ['x // CHAT-V2-FIX-R: why', true], ['x // CHAT-V2-FIX-RX', false], ['x // CHAT-V2-FIX-R-2', false], ['x // CHAT-V2', false], ['x // CHAT-V2-FIX-M', false], ['x // CHAT-V2-MID-A', false], ['x // XCHAT-V2-FIX-R', false]])
  eq(CHAT_V2_FIX_R_MARKER_RE.test(text), hit, `the marker as a whole token: ${text}`)
ok(LATER_STRIPS.includes(stripChatV2FixR), 'the registry runs this change\'s strip')
for (const rel of CHAT_V2_FIX_R_SCOPE_FILES) ok(LATER_CHANGE_FILES.has(rel), `the registry names ${rel} as this change's`)
const registryLines = read(REGISTRY).split('\n').filter(line => line.includes("import('./studio-chat-v2-fix-r-strip.mjs')"))
eq(registryLines.length, 2, 'two registry lines')
for (const line of registryLines) match(line, /\/\/ LATER-CHANGE: DECK-1, PK-2012-P slice R .+ \(NEXT_PUBLIC_STUDIO_CHAT_V2\)$/, 'each tagged with the change and its switch')
eq(JSON.parse(read(PACKAGE)).scripts['test:studio-chat-v2-fix-r'], 'node scripts/test-studio-chat-v2-fix-r.mjs', 'package.json runs this test')
ok(read(PACKAGE).includes('\n    "test:studio-chat-v2-fix-r": "node scripts/test-studio-chat-v2-fix-r.mjs",\n'), '... on one line, as the strip takes it out')
for (const rel of CHAT_V2_FIX_R_NEW_FILES) ok(fs.existsSync(path.join(repoRoot, rel)), `${rel} is there`)
eq(stripChatV2FixR('lib/other.ts', 'a // CHAT-V2-FIX-R\n'), 'a // CHAT-V2-FIX-R\n', 'any other file is returned as it is')
eq(stripChatV2FixR(HISTORY, null), null, 'a missing text is returned as it is')
if (haveBase) {
  const read = rel => stripChatV2FixK(rel, stripChatV2FixK2(rel, stripChatV2FixS(rel, stripChatV2FixF(rel, stripAppText(rel, fs.readFileSync(path.join(repoRoot, rel), 'utf8')))))) // CHAT-V2-FIX-K: in this block, files are read as they are without slice K's lines // CHAT-V2-FIX-K2 (PK-2012-P slice K2): slice K2's lines come out first // CHAT-V2-FIX-S (PK-2012-P slice S): and slice S's before them // CHAT-V2-FIX-F (PK-2012-P slice F): and slice F's before those // APP-TEXT-MARK (DECK-1, Studio app text mark): its lines come out first, before the strips above
  for (const rel of [...CHAT_V2_FIX_R_FILES, ...CHAT_V2_FIX_R_PIN_FILES, REGISTRY, PACKAGE]) {
    const base = baseSource(rel), now = stripChatV2FixV(rel, read(rel)) // CHAT-V2-FIX-V (PK-2012-P slice V): slice V's registry and package.json lines are put aside first
    ok(base !== null, `${rel} is in the base`)
    eq(stripChatV2FixR(rel, now), base, `switch off: ${rel} is the base byte for byte once this change's lines come out`)
    eq(marked(base).length, 0, `the base ${rel} has no ${CHAT_V2_FIX_R_MARKER} line`)
  }
  for (const rel of CHAT_V2_FIX_R_FILES) eq(read(rel).split('\n').filter(line => !CHAT_V2_FIX_R_MARKER_RE.test(line)).join('\n'), baseSource(rel), `${rel}: every added line is marked and is a pure insertion`)
  for (const rel of CHAT_V2_FIX_R_PIN_FILES) {
    const rewrites = CHAT_V2_FIX_R_PIN_REWRITES[rel] || []
    for (const [has, was] of rewrites) { ok(read(rel).includes(has), `${rel}: the taught text is there`); ok(baseSource(rel).includes(was), `${rel}: its original is the base's`); ok(has.split('\n').some(line => CHAT_V2_FIX_R_MARKER_RE.test(line)), `${rel}: the taught line is marked`); eq(has.split('\n').filter(line => CHAT_V2_FIX_R_MARKER_RE.test(line)).length, 1, `${rel}: one taught line per pair`) }
    eq(read(rel).split('\n').filter(line => !CHAT_V2_FIX_R_MARKER_RE.test(line)).length, baseSource(rel).split('\n').length - rewrites.length, `${rel}: only marked lines added, ${rewrites.length} rewritten`)
  }
  for (const rel of CHAT_V2_FIX_R_NEW_FILES) eq(baseSource(rel), null, `${rel} is new`)
  // every file the committed change touches is this change's or a later change's (the docs/ evidence the full suite rewrites is never committed)
  const changed = git(['diff', '--name-only', `${BASE_COMMIT}`, 'HEAD']).split('\n').filter(Boolean)
  deepEq(changed.filter(rel => !CHAT_V2_FIX_R_SCOPE_FILES.has(rel) && !LATER_CHANGE_FILES.has(rel)), [], 'every committed file is in a registered scope')
} else console.log(`skip: base ${BASE_COMMIT} is not in this checkout (switch-off identity by text)`)

// ================================================================ 2. the wiring
function wiring(texts) {
  const hook = texts[HOOK], list = texts[LIST], session = texts[SESSION], history = texts[HISTORY]
  const hm = marked(hook), lm = marked(list), sm = marked(session)
  eq(hm.length, 6, 'the hook: six marked lines'); eq(lm.length, 2, 'MessageList: two'); eq(sm.length, 7, 'the Builder session: seven')
  ok(!/^import /m.test(marked(history).join('\n')), 'the history lib imports nothing new (older tests load it alone)')
  ok(hm.some(line => line.startsWith("import { historyReplayClientTimestamp, isPairedAssistantReplay } from '@/lib/director-chat-history'; // CHAT-V2-FIX-R (PK-2012-P slice R, F4; NEXT_PUBLIC_STUDIO_CHAT_V2, default off)")), 'the hook: the lib import')
  ok(hm.includes("import { studioChatV2On } from '@/lib/studio-chat-v2'; // CHAT-V2-FIX-R"), 'the hook: the switch import')
  const lines = hook.split('\n')
  const stamp = lines.findIndex(line => line.includes('if (studioChatV2On()) messageWithTimestamp.clientTimestamp = historyReplayClientTimestamp(message, messageWithTimestamp.clientTimestamp); // CHAT-V2-FIX-R'))
  ok(stamp > 0 && /clientTimestamp: Date\.now\(\)/.test(lines.slice(stamp - 6, stamp).join('\n')), 'the hook: a replay\'s time is set right after the frame is stamped, behind the switch')
  const gate = lines.findIndex(line => line.includes('const chatV2FixRPairedReplay = studioChatV2On() && !isDuplicate && isPairedAssistantReplay(message, prev.messages, chatV2FixRReplayPairsRef.current); // CHAT-V2-FIX-R'))
  ok(gate > 0 && /const isDuplicate = /.test(lines.slice(gate - 4, gate).join('\n')), 'the hook: the pairing check right after the duplicate check, behind the switch')
  const skip = lines.findIndex(line => line === '                !chatV2FixRPairedReplay && // CHAT-V2-FIX-R')
  ok(skip > gate && lines[skip + 1].trim() === '!isDuplicate;', 'the hook: a paired replay is not added (one more term before !isDuplicate)')
  ok(hm.some(line => line.trim().startsWith('const chatV2FixRReplayPairsRef = useRef(new Map<string, string>()); // CHAT-V2-FIX-R')), 'the hook: the socket\'s own pairs')
  ok(lm.some(line => line.startsWith('import { collapseHistoryReplays, transcriptReplayRow } from "@/lib/director-chat-history" // CHAT-V2-FIX-R')), 'MessageList: the import')
  const llines = list.split('\n'), collapse = llines.findIndex(line => line.startsWith('    if (studioChatV2On()) combined.splice(0, combined.length, ...collapseHistoryReplays(combined, transcriptReplayRow)) // CHAT-V2-FIX-R'))
  const combinedAt = llines.findIndex(line => /const combined(: [^=]+)? = \[/.test(line)), dedupAt = llines.findIndex(line => line.includes('const deduplicated = deduplicateDirectorTranscript(combined, userMessages)'))
  ok(combinedAt > 0 && collapse > combinedAt && /^\s+\];?\s*$/.test(llines[collapse - 1]) && dedupAt > collapse && llines.slice(collapse + 1, dedupAt).every(line => !line.trim() || line.trim().startsWith('debugLog(')), 'MessageList: the collapse right after the rows are combined, before they are de-duplicated and sorted')
  ok(sm.some(line => line.startsWith("import { missingDirectorUserTurnsPaired, pairedHistoryReplayIds } from '@/lib/director-chat-history' // CHAT-V2-FIX-R")), 'session: the import')
  ok(sm.some(line => line.startsWith("import { studioChatV2On } from '@/lib/studio-chat-v2' // CHAT-V2-FIX-R")), 'session: the switch import')
  ok(sm.some(line => line.trim().startsWith('if (studioChatV2On()) missingUserMessages.splice(0, missingUserMessages.length, ...missingDirectorUserTurnsPaired(currentSessionId, messages, userMessages)) // CHAT-V2-FIX-R')), 'session: FIX 9 behind the switch')
  ok(sm.some(line => line.trim().startsWith('const chatV2FixRPaired = studioChatV2On() ? pairedHistoryReplayIds(currentSessionId, messages, chatV2FixRUserMessagesRef.current) : null // CHAT-V2-FIX-R')), 'session: the save check behind the switch')
  for (const line of [...hm, ...lm, ...sm].filter(line => !/^\s*import /.test(line) && !/useRef\(|\.current = userMessages|chatV2FixRPaired\?\.has|!chatV2FixRPairedReplay &&/.test(line)))
    match(line, /studioChatV2On\(\)/, `every acting line reads the switch: ${line.trim().slice(0, 60)}`)
}
wiring(NOW)

// ================================================================ the screenshot-78 reload (synthetic: *.invalid, synthetic-* ids), through the harness
const SID = 'synthetic-session-fix-r'
const iso = t => `2026-10-05T${t}`
const YOU = [['u-1', '11:34:05.000', 'Hi'], ['u-2', '11:34:40.000', 'Hi'], ['u-3', '11:35:00.000', 'What can you help me with?'], ['u-4', '11:35:30.000', 'What can you help me with?']]
const MAYA = [['msg_a1', '11:34:08.000', 'Hi! What are we making today?'], ['msg_b2', '11:34:43.000', 'Hi again. Tell me about the deck you need.'],
  ['msg_c3', '11:35:04.000', 'I can plan, write and build a slide deck from your notes and files.'], ['msg_d4', '11:35:34.000', 'Plans, outlines and finished decks, with charts and speaker notes.']]
// Director's own copy: your turn as it arrived (0.4 s after you sent it), Maya's as she sent it; replayed in order with microseconds and no zone (datetime.utcnow().isoformat())
const TURNS = YOU.flatMap((you, i) => [['user', you[1].replace(/\.000$/, '.412000'), you[2]], ['assistant', MAYA[i][1] + '000', MAYA[i][2]]])
const REPLAYS = TURNS.map(([role, t, text], i) => ({ message_id: `msg_hist_${(0xabc000 + i).toString(16).padStart(12, '0')}`, session_id: SID, timestamp: iso(t), type: 'chat_message', role, payload: { text, sub_title: null, list_items: null, format: 'markdown' } }))
const dbRow = ([id, t, text], user) => ({ id, messageType: 'chat_message', timestamp: iso(t) + 'Z', payload: { text }, ...(user ? { userText: text } : {}) })
const FIXTURES_DIR = path.join(repoRoot, 'scripts/fixtures/director-chat')
const restoreShape = JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, 'history-reload.json'), 'utf8')).steps.find(step => step.op === 'restore').session
const reload78 = saved => ({
  name: `screenshot-78-${saved ? 'saved' : 'never-saved'}`, description: 'PK screenshot 78: four turns of yours, Maya between them; reopened, Director replays all eight', session: { id: SID, userId: 'synthetic-user-01' },
  steps: [
    { op: 'restore', session: { ...restoreShape, id: SID, title: 'Screenshot 78', strawmanPreviewUrl: null, strawmanPresentationId: null, finalPresentationUrl: null, finalPresentationId: null, slideCount: 0, currentStage: 1,
      stateCache: { activeVersion: null, slideStructure: null }, messages: [...YOU.map(row => dbRow(row, true)), ...(saved ? MAYA.map(row => dbRow(row, false)) : [])].sort((a, b) => a.timestamp.localeCompare(b.timestamp)) } },
    { op: 'checkpoint', label: 'restored' }, { op: 'ensureConnected' }, { op: 'open' }, ...REPLAYS.map(frame => ({ op: 'frame', frame })), { op: 'checkpoint', label: 'after the replay' },
  ],
})
const RECORDED = fs.readdirSync(FIXTURES_DIR).filter(name => name.endsWith('.json')).sort().map(name => JSON.parse(fs.readFileSync(path.join(FIXTURES_DIR, name), 'utf8')))
const SYNTHETIC = [reload78(true), reload78(false)]
ok(RECORDED.length >= 9, 'the recorded transcripts are there')
ok(RECORDED.every(fixture => !JSON.stringify(fixture).includes('msg_hist_')), 'no recorded transcript carries a history replay (they show this change does nothing else)')

/** Serve `texts` (rel -> text) in place of the files while `fn` runs: the harness reads the repo's files from disk. */
async function withTexts(texts, fn) {
  const targets = new Map(Object.entries(texts).filter(([, text]) => typeof text === 'string').map(([rel, text]) => [path.join(repoRoot, rel), text]))
  const original = fs.readFileSync
  fs.readFileSync = function (file, ...rest) { const hit = targets.get(path.resolve(String(file))); return hit !== undefined ? hit : original.call(this, file, ...rest) }
  try { return await fn() } finally { fs.readFileSync = original }
}
// A transcript that cannot run (a recorded click on a card the switch-on thread draws its own way) is compared by its error: the same error both sides is the same outcome
const run = (texts, fixture, profile, extra = {}) => withTexts(texts, async () => { try { return await runTranscript({ root: repoRoot, fixture, profile, processEnv: { ...PROFILES[profile], ...(fixture.env || {}), ...extra }, includeMarkup: true }) } catch (error) { return { error: String(error.message).split('\n')[0], files: {} } } })
const BASE_TEXTS = Object.fromEntries(CHAT_V2_FIX_R_FILES.map(rel => [rel, stripChatV2FixR(rel, NOW[rel])])) // = the base's (section 1)
const differ = (a, b) => (a.error || b.error) ? (a.error === b.error ? [] : [`error: ${a.error ?? 'none'} vs ${b.error ?? 'none'}`]) : compareSnapshots(a.files, b.files, { skip: name => name === 'env.json' }).map(d => typeof d === 'string' ? d : d.name ?? JSON.stringify(d))
const thread = files => {
  const html = files['markup/02-after-the-replay.chat.html']
  const times = [...html.matchAll(/dateTime="([^"]+)"/g)].map(m => m[1])
  const turns = [...html.matchAll(/data-studio-chat-v2-turn="(user|maya)"/g)].map(m => m[1])
  const words = html.replace(/<[^>]+>/g, '\n').split('\n').map(s => s.trim()).filter(s => TURNS.some(([, , text]) => text === s))
  return { times, turns, words, ids: JSON.parse(files['keys.json']).find(c => c.checkpoint === '02-after-the-replay').hookMessageIds }
}
const EXPECTED_WORDS = TURNS.map(([, , text]) => text)
const EXPECTED_TIMES = TURNS.map(([role, t], i) => role === 'user' ? `${iso(YOU[i / 2][1])}Z` : `${iso(MAYA[(i - 1) / 2][1])}Z`)

// ================================================================ 3. switch-off identity, by behaviour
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
      else if (!quick) checks++
    }
  }
  return failures
}

// ================================================================ 4. switch on
const sameError = []
async function onChecks(texts, { recorded = true } = {}) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else checks++ }
  for (const profile of ['studio', 'studio-plain']) {
    for (const saved of [true, false]) {
      const fixture = reload78(saved), on = (await run(texts, fixture, profile, { [FLAG]: 'true' })).files, t = thread(on)
      expect(JSON.stringify(t.words) === JSON.stringify(EXPECTED_WORDS), `${fixture.name}/${profile} on: 8 rows, yours and Maya's alternating (got ${t.words.length}: ${JSON.stringify(t.words).slice(0, 160)})`)
      expect(JSON.stringify(t.turns) === JSON.stringify(['user', 'maya', 'user', 'maya', 'user', 'maya', 'user', 'maya']), `${fixture.name}/${profile} on: the turns alternate (${t.turns.join(',')})`)
      expect(JSON.stringify(t.times) === JSON.stringify(EXPECTED_TIMES), `${fixture.name}/${profile} on: each at its own time (${t.times.join(',')})`)
      const mayaReplays = REPLAYS.filter(f => f.role === 'assistant').map(f => f.message_id)
      expect(saved ? mayaReplays.every(id => !t.ids.includes(id)) : mayaReplays.every(id => t.ids.includes(id)), `${fixture.name}/${profile} on: Maya's replays ${saved ? 'are not added (her saved rows are drawn)' : 'are kept (no saved twin)'}`)
      const base = (await run(BASE_TEXTS, fixture, profile, { [FLAG]: 'true' })).files
      const words = base['markup/02-after-the-replay.chat.html'].replace(/<[^>]+>/g, '\n').split('\n').map(s => s.trim()).filter(s => TURNS.some(([, , text]) => text === s))
      expect(words.length === (saved ? 16 : 12), `${fixture.name}/${profile}: without this change's lines the switch-on thread shows the fault (${words.length} rows: your lines twice${saved ? ', Maya\'s twice' : ''})`)
    }
  }
  if (recorded) for (const fixture of RECORDED) for (const profile of ['studio', 'studio-plain']) {
    const a = await run(BASE_TEXTS, fixture, profile, { [FLAG]: 'true' }), b = await run(texts, fixture, profile, { [FLAG]: 'true' })
    const diffs = differ(a, b)
    if (a.error && counting) sameError.push(`${fixture.name}/${profile}`)
    expect(diffs.length === 0, `${fixture.name}/${profile} on: no replay, nothing changed by this change (${diffs.slice(0, 3).join(', ')})`)
  }
  return failures
}

// ================================================================ 5. the Builder session's two effects, cut out and run
const H = (() => { const module = { exports: {} }; vm.runInNewContext(ts.transpileModule(read(HISTORY), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module, exports: module.exports }); return module.exports })()
const A = (() => { const module = { exports: {} }; vm.runInNewContext(ts.transpileModule(read('lib/user-message-attachments.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module, exports: module.exports, require: id => { throw new Error(`unexpected import ${id}`) } }); return module.exports })()
function sessionEffects(text) {
  const source = ts.createSourceFile(SESSION, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const effects = extract.findCalls(source, 'useEffect')
  const fix9 = effects.filter(call => call.arguments[0].getText(source).includes('missingDirectorUserTurns(currentSessionId, messages, userMessages)'))
  const save = effects.filter(call => call.arguments[0].getText(source).includes("Persisting bot chat_message (welcome/initial)"))
  assert.equal(fix9.length, 1, 'one FIX 9 effect'); assert.equal(save.length, 1, 'one save effect')
  return { fix9: extract.compile(fix9[0].arguments[0], source, 'FIX 9'), save: extract.compile(save[0].arguments[0], source, 'save') }
}
const USER_ROWS = YOU.map(([id, t, text]) => ({ id, text, timestamp: Date.parse(iso(t) + 'Z') }))
const savedFrame = ([id, t, text]) => ({ message_id: id, session_id: SID, timestamp: iso(t) + 'Z', type: 'chat_message', payload: { text }, clientTimestamp: Date.parse(iso(t) + 'Z') })
/** One commit's effects in declaration order (FIX 9, then the save), then FIX 9 again with the turns it set: what was set and saved. */
function runEffects(text, { on, messages }) {
  const { fix9, save } = sessionEffects(text)
  const queued = [], debug = () => {}
  let userMessages = USER_ROWS
  const updates = []
  const persistence = { queueMessage: (msg, userText, options) => queued.push({ id: msg.message_id, userText: userText ?? null, passive: options?.passive === true, timestamp: msg.timestamp }), updateMetadata: () => {} }
  const refs = { persistedMessageIdsRef: { current: new Set() }, userMessageIdsRef: { current: new Set() }, userMessageContentMapRef: { current: new Map() }, hasTitleFromPresentationRef: { current: false } }
  const scope = () => ({ currentSessionId: SID, messages, userMessages, persistence, isUnsavedSession: false, PASSIVE_WRITE: { passive: true }, debugLog: debug, ...refs,
    missingDirectorUserTurns: H.missingDirectorUserTurns, missingDirectorUserTurnsPaired: H.missingDirectorUserTurnsPaired, pairedHistoryReplayIds: H.pairedHistoryReplayIds,
    directorHistoryTimestamp: H.directorHistoryTimestamp, attachmentsFromPayload: A.attachmentsFromPayload, studioChatV2On: () => on, chatV2FixRUserMessagesRef: { current: userMessages },
    setUserMessages: updater => updates.push(updater) })
  fix9(scope())()
  save(scope())()
  for (const updater of updates.splice(0)) userMessages = updater(userMessages)
  fix9(scope())()
  for (const updater of updates.splice(0)) userMessages = updater(userMessages)
  return plain({ turns: userMessages.map(u => [u.id, u.timestamp]), queued, persisted: [...refs.persistedMessageIdsRef.current].sort(), userIds: [...refs.userMessageIdsRef.current].sort() })
}
const HOOK_STATE = {
  off: saved => [...(saved ? MAYA.map(savedFrame) : []), ...REPLAYS.map(f => ({ ...f, clientTimestamp: Date.parse('2026-10-05T12:00:01Z') }))],
  on: saved => [...(saved ? MAYA.map(savedFrame) : []), ...REPLAYS.filter(f => !saved || f.role === 'user').map(f => ({ ...f, clientTimestamp: H.historyReplayClientTimestamp(f, 0) }))],
}
function sessionChecks(text, baseText) {
  const failures = []
  const expect = (cond, what) => { if (!cond) failures.push(what); else checks++ }
  const userReplays = REPLAYS.filter(f => f.role === 'user').map(f => f.message_id), mayaReplays = REPLAYS.filter(f => f.role === 'assistant').map(f => f.message_id)
  for (const saved of [true, false]) for (const state of ['off', 'on']) {
    const messages = HOOK_STATE[state](saved)
    if (baseText) expect(JSON.stringify(runEffects(text, { on: false, messages })) === JSON.stringify(runEffects(baseText, { on: false, messages })), `session (${saved ? 'saved' : 'never saved'}, ${state} hook state) switch off: the base's turns and saves`)
    const on = runEffects(text, { on: true, messages })
    expect(JSON.stringify(on.turns.map(t => t[0])) === JSON.stringify(YOU.map(y => y[0])), `session (${saved ? 'saved' : 'never saved'}, ${state}) on: no turn of yours recovered again (${on.turns.map(t => t[0]).join(',')})`)
    expect(on.queued.every(q => !userReplays.includes(q.id)), `session on: your replayed turns are not saved again (${on.queued.map(q => q.id).join(',')})`)
    expect(userReplays.every(id => on.persisted.includes(id) && on.userIds.includes(id)), 'session on: ... and are marked as handled')
    const mayaSaved = on.queued.filter(q => mayaReplays.includes(q.id)).map(q => q.id)
    const present = messages.filter(m => mayaReplays.includes(m.message_id)).map(m => m.message_id)
    expect(JSON.stringify(mayaSaved) === JSON.stringify(saved ? [] : present), `session on: Maya's replays ${saved ? 'with a saved twin are not saved' : 'with no twin are saved once'} (${mayaSaved.join(',')})`)
    expect(on.queued.every(q => q.passive), 'session on: every save stays passive')
  }
  const off = runEffects(text, { on: false, messages: HOOK_STATE.off(false) })
  expect(off.turns.length === 8 && off.queued.filter(q => userReplays.includes(q.id)).length === 8, 'session off: the fault as it is (your four replayed turns recovered and saved, twice each)')
  return failures
}
const sessionFailures = sessionChecks(read(SESSION), haveBase ? baseSource(SESSION) : null)
assert.deepEqual(sessionFailures, [], sessionFailures.join('\n'))

// ================================================================ run 3 and 4
const offFailures = await offIdentity(NOW)
assert.deepEqual(offFailures, [], offFailures.join('\n'))
const onFailures = await onChecks(NOW)
assert.deepEqual(onFailures, [], onFailures.join('\n'))

// ================================================================ 6. mutants
const mutants = [
  [HOOK, 'const chatV2FixRPairedReplay = studioChatV2On() && !isDuplicate', 'const chatV2FixRPairedReplay = !isDuplicate', 'the hook pairs with the switch off', 'off'],
  [HOOK, 'if (studioChatV2On()) messageWithTimestamp.clientTimestamp = historyReplayClientTimestamp', 'messageWithTimestamp.clientTimestamp = historyReplayClientTimestamp', 'the hook sets replay times with the switch off', 'off'],
  [HOOK, '                !chatV2FixRPairedReplay && // CHAT-V2-FIX-R\n', '', 'the hook adds a paired Maya replay', 'on'],
  [HOOK, 'if (studioChatV2On()) messageWithTimestamp.clientTimestamp = historyReplayClientTimestamp(message, messageWithTimestamp.clientTimestamp);', ';', 'a replay keeps the reload time', 'on'],
  [HOOK, 'isPairedAssistantReplay(message, prev.messages, chatV2FixRReplayPairsRef.current)', 'isPairedAssistantReplay(message, [], chatV2FixRReplayPairsRef.current)', 'the hook pairs against nothing', 'on'],
  [LIST, 'if (studioChatV2On()) combined.splice(0, combined.length, ...collapseHistoryReplays(combined, transcriptReplayRow))', 'combined.splice(0, combined.length, ...collapseHistoryReplays(combined, transcriptReplayRow))', 'MessageList collapses with the switch off', 'off'],
  [LIST, 'if (studioChatV2On()) combined.splice(0, combined.length, ...collapseHistoryReplays(combined, transcriptReplayRow))', 'if (studioChatV2On()) combined.splice(0, 0)', 'MessageList draws your replayed turns twice', 'on'],
  [SESSION, 'if (studioChatV2On()) missingUserMessages.splice(', 'if (true) missingUserMessages.splice(', 'FIX 9 pairs with the switch off', 'session'],
  [SESSION, 'if (studioChatV2On()) missingUserMessages.splice(0, missingUserMessages.length, ...missingDirectorUserTurnsPaired(currentSessionId, messages, userMessages))', 'if (studioChatV2On()) missingUserMessages.splice(0, 0)', 'FIX 9 recovers a paired turn', 'session'],
  [SESSION, 'const chatV2FixRPaired = studioChatV2On() ? pairedHistoryReplayIds', 'const chatV2FixRPaired = true ? pairedHistoryReplayIds', 'the save skips with the switch off', 'session'],
  [SESSION, 'if (chatV2FixRPaired?.has(msg.message_id)) {', 'if (false && chatV2FixRPaired?.has(msg.message_id)) {', 'a paired replay is saved again', 'session'],
  [SESSION, 'const chatV2FixRPaired = studioChatV2On() ? pairedHistoryReplayIds(currentSessionId, messages, chatV2FixRUserMessagesRef.current) : null', 'const chatV2FixRPaired = studioChatV2On() ? pairedHistoryReplayIds(currentSessionId, messages, []) : null', 'the save check forgets your turns', 'session'],
]
let killed = 0
const quickFixtures = [...SYNTHETIC]
for (const [rel, from, to, name, kind] of mutants) {
  const text = NOW[rel]
  ok(text.includes(from), `mutant "${name}": the text it changes is there`)
  const mutated = { ...NOW, [rel]: text.replace(from, () => to) }
  counting = false
  let failures
  const before = checks
  try {
    if (kind === 'off') failures = await offIdentity(mutated, { fixtures: quickFixtures, profiles: ['studio'], quick: true })
    else if (kind === 'on') failures = await onChecks(mutated, { recorded: false })
    else failures = sessionChecks(mutated[SESSION], haveBase ? baseSource(SESSION) : null)
  } catch (error) { failures = [`threw: ${error.message}`] } finally { counting = true; checks = before }
  if (kind === 'off' && !haveBase) { console.log(`skip mutant "${name}" (no base)`); continue }
  ok(failures.length > 0, `mutant "${name}" is caught`); killed++
}

if (sameError.length) console.log(`note: switch on, ${sameError.length} recorded transcript run(s) stop at a recorded click on a card the switch-on thread draws its own way, the same way with and without this change: ${sameError.join(', ')}`)
console.log(`studio chat v2 fix R: ok (${checks} checks, ${killed} mutants caught; ${RECORDED.length} recorded transcripts and 2 reloads x ${Object.keys(PROFILES).length} profiles through the real hook and MessageList)`)
