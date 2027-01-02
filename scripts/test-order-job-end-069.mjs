// Piece 069 (E17-7): End a lost slide job visibly — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED === 'true', default OFF; composes with
// NEXT_PUBLIC_STUDIO_COMPOSE_JOB_FAILSAFE_ENABLED and NEXT_PUBLIC_STUDIO_JOB_LEDGER only when ON):
//   1. composeHeartbeatRecovery (slow live): fresh heartbeat (alive=true) lets slow live job continue past base window.
//   2. composeHeartbeatRecovery (stale twice): overdue building with alive=false confirms ONCE after reported interval_s;
//      if STILL stale -> replaces spinner with ONE terminal card showing exact "Progress unknown. Check the deck before retrying."
//      offering refresh status and dismiss ONLY (ZERO retry button, ZERO automatic paid retries!).
//   3. composeHeartbeatRecovery (transient stale -> alive): first alive=false schedules 1 confirm after interval_s;
//      if confirm returns alive=true -> resets stale flag and lets job continue!
//   4. composeHeartbeatRecovery (ceiling & missing status & without heartbeat):
//      - At 25m ceiling stops waiting without cancelling server (0 cancel calls, 0 auto retries).
//      - Missing (404) replaces spinner with terminal card (0 auto retries).
//      - Without heartbeat retains current bounded fallback.
//   5. composeHeartbeatRecovery (late completion refreshes deck ONCE & sequence/terminal reducer):
//      - Trusts ONLY latest seq for current session & job; out-of-order lower/equal seq ignored; cross-session/job ignored.
//      - Terminal row ALWAYS wins over later non-terminal building/running rows.
//      - Late built completion after stale-twice unknown card refreshes deck strictly ONCE (duplicate built = no 2nd refresh).
//   6. Director fixture shape check (matching Director slide_compose_heartbeat.py heartbeat_view & job_ledger.py row).
//   7. Hook (use-studio-compose-job-failsafe.ts) & page.tsx wiring + CA2-2427 OFF parity + exact strip recovery to def66c65.
// Zero Chrome, zero Playwright, zero next build, zero live network calls, zero Director edits.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const React = require('react')
const { Root } = await import('./studio-chat-harness/mini-react.mjs')
const { createModuleLoader } = await import('./studio-chat-harness/module-loader.mjs')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readFile = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8')
const gitShow = (rev, rel) => execFileSync('git', ['show', `${rev}:${rel}`], {
  cwd: repo,
  env: cleanGitEnv(),
  encoding: 'utf8',
  maxBuffer: 1 << 26,
})
const releaseNetwork = installHostNetworkGuard(net, dns)

const BASE_COMMIT = 'def66c65019855613abcb7942bbb7f1df206e4ab'
const FAILSAFE_FLAG = 'NEXT_PUBLIC_STUDIO_COMPOSE_JOB_FAILSAFE_ENABLED'
const LEDGER_FLAG = 'NEXT_PUBLIC_STUDIO_JOB_LEDGER'
const FLAG = 'NEXT_PUBLIC_STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']
const EXACT_UNKNOWN_MSG = 'Progress unknown. Check the deck before retrying.'

const LIB_PATH = 'lib/studio-compose-job-failsafe.ts'
const HOOK_PATH = 'hooks/use-studio-compose-job-failsafe.ts'
const PAGE_PATH = 'app/builder/page.tsx'

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 10).join('\n       ')}`)
  }
}

const tick = () => new Promise((r) => setImmediate(r))
const MIN = 60_000
const SEC = 1_000
const SESSION = 'sess-069'
const DECK = 'pres-069'

function makeClock(start = 1_700_000_000_000) {
  const clock = { now: start, timers: new Set(), seq: 0 }
  clock.setTimer = (callback, ms) => {
    const timer = { at: clock.now + Math.max(0, ms), delay: Math.max(0, ms), callback, seq: clock.seq++ }
    clock.timers.add(timer)
    return timer
  }
  clock.clearTimer = (handle) => { clock.timers.delete(handle) }
  clock.advance = async (ms) => {
    const target = clock.now + ms
    for (let fired = 0; ; fired += 1) {
      if (fired > 500) throw new Error('timer storm')
      const due = [...clock.timers].filter((t) => t.at <= target).sort((a, b) => a.at - b.at || a.seq - b.seq)[0]
      if (!due) break
      clock.timers.delete(due)
      clock.now = Math.max(clock.now, due.at)
      due.callback()
      await tick()
    }
    clock.now = target
    await tick()
  }
  return clock
}

class MemStorage {
  constructor() { this.map = new Map() }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null }
  setItem(k, v) { this.map.set(k, String(v)) }
  removeItem(k) { this.map.delete(k) }
}

function loadLib(env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  return createModuleLoader({
    root: repo,
    globals: { ...envObj.globals, URLSearchParams, process: { env: { ...env } }, console: { log() {}, info() {}, warn() {}, error() {} } },
    stubs: {},
  }).load(LIB_PATH)
}

function loadHook(env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const win = {
    ...envObj.globals.window,
    setTimeout: () => 1,
    clearTimeout: () => {},
    setInterval: () => 1,
    clearInterval: () => {},
  }
  return createModuleLoader({
    root: repo,
    globals: { ...envObj.globals, window: win, URLSearchParams, process: { env: { ...env } }, console: { log() {}, info() {}, warn() {}, error() {} } },
    stubs: {},
  }).load(HOOK_PATH)
}

// Exact Director slide_compose_heartbeat.py heartbeat_view() payload fixture
const directorHeartbeat = (over = {}) => ({
  contract: 1,
  heartbeat_at: '2027-01-02T17:00:00+00:00',
  age_s: 4.2,
  interval_s: 10.0,
  stale_after_s: 45.0,
  alive: true,
  stage: 'building',
  stage_label: 'Building the slide',
  stage_started_at: '2027-01-02T16:59:30+00:00',
  stage_elapsed_s: 34.2,
  waiting: false,
  progress: 0.55,
  expected_remaining_s: 80,
  elapsed_s: 60.0,
  server_time: '2027-01-02T17:00:04+00:00',
  ...over,
})

const directorStatusBody = (id, status, over = {}) => ({
  job_id: id,
  kind: 'compose',
  session_id: SESSION,
  presentation_id: DECK,
  target_index: 1,
  status,
  slide_index: status === 'built' ? 1 : null,
  real_slide_id: status === 'built' ? 'slide-built-069' : null,
  presentation_url: null,
  stage: status === 'building' ? 'building' : null,
  errors: [],
  ...over,
})

const makeJob = (id, over = {}) => ({
  job_id: id,
  kind: 'compose',
  target_visual_index: 1,
  target_layout_index: 1,
  target_slide_id: null,
  status: 'building',
  title: 'Quarterly Revenue Slide',
  target_presentation_id: DECK,
  expected_slide_count: 4,
  request: {
    session_id: SESSION,
    presentation_id: DECK,
    insert_after_index: 0,
    instruction: 'Build Q4 revenue chart',
    job_id: id,
    async: true,
    assume_on_missing: true,
  },
  ...over,
})

const answer = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

function makeControllerHarness(lib, { storage = new MemStorage(), clock = makeClock(), jobs = {}, heartbeatRecoveryEnabled = true } = {}) {
  const state = { jobs }
  const h = {
    storage,
    clock,
    state,
    outcomes: {},
    fetches: [],
    armed: [],
    disarmed: [],
    failed: [],
    dismissed: [],
    lateBuiltRefreshes: [],
    cancels: [],
  }
  const api = {
    composePlaceholderAdd: async () => {},
    composePlaceholderFail: async () => {},
    refineOverlayClear: async () => {},
  }
  h.controller = lib.createComposeJobFailsafe({
    sessionId: SESSION,
    presentationId: DECK,
    storage,
    heartbeatRecoveryEnabled,
    now: () => clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    fetchJson: async (url) => {
      h.fetches.push(url)
      const id = decodeURIComponent(url.split('/api/slides/jobs/')[1].split('?')[0])
      const planned = h.outcomes[id]
      if (planned === 'throw') throw new Error('offline')
      if (typeof planned === 'function') return planned(url)
      return planned ?? answer(502, { errors: ['proxy'] })
    },
    getJobs: () => state.jobs,
    setJobs: (update) => {
      state.jobs = update(state.jobs)
      queueMicrotask(() => h.controller.sync(state.jobs))
    },
    captureOwner: () => () => true,
    getViewerApi: () => api,
    armJob: (job) => h.armed.push(job.job_id),
    disarmJob: (id) => h.disarmed.push(id),
    onFailed: (job, msg) => h.failed.push([job.job_id, msg]),
    onDismissed: (job, idx) => h.dismissed.push([job.job_id, idx]),
    onLateBuiltRefresh: (job, info) => h.lateBuiltRefreshes.push([job.job_id, info]),
  })
  h.register = (job) => { state.jobs = { ...state.jobs, [job.job_id]: job }; h.controller.sync(state.jobs); return job }
  return h
}

console.log('Piece 069 Studio offline proof suite (composeHeartbeatRecovery, reducer seq/terminal, Director fixture, CA2-2427 OFF parity)')

// ============================================================================
// 1. Director heartbeat fixture parsing & pure sequence/terminal reducer
// ============================================================================
console.log('1. Director heartbeat fixture shape & sequence/terminal reducer rules')

await check('parseSlideComposeJobHeartbeat matches exact Director heartbeat_view shape & reducer enforces session/job scope, monotonic seq, and terminal-wins', () => {
  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [LEDGER_FLAG]: 'true', [FLAG]: 'true' })
  assert.equal(lib.STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED, true)
  assert.equal(lib.COMPOSE_JOB_PROGRESS_UNKNOWN_MESSAGE, EXACT_UNKNOWN_MSG)
  assert.equal(typeof lib.parseSlideComposeJobHeartbeat, 'function')
  assert.equal(typeof lib.createComposeJobHeartbeatState, 'function')
  assert.equal(typeof lib.reduceComposeJobHeartbeatState, 'function')

  const hb = lib.parseSlideComposeJobHeartbeat(directorStatusBody('j1', 'building', { heartbeat: directorHeartbeat({ interval_s: 12, alive: false, age_s: 55.1 }) }))
  assert.ok(hb, 'valid Director heartbeat payload must parse')
  assert.equal(hb.alive, false)
  assert.equal(hb.interval_s, 12)
  assert.equal(hb.stale_after_s, 45)
  assert.equal(hb.stage, 'building')
  assert.equal(hb.stage_label, 'Building the slide')
  assert.equal(lib.parseSlideComposeJobHeartbeat(directorStatusBody('j1', 'building')), null, 'missing heartbeat returns null')

  // Reducer: session & job mismatch ignored
  let s = lib.createComposeJobHeartbeatState(SESSION, 'j1', 1000)
  const wrongSess = lib.reduceComposeJobHeartbeatState(s, { sessionId: 'other', jobId: 'j1', seq: 1, now: 2000, status: 'error', errors: ['bad'] })
  assert.equal(wrongSess.effect.kind, 'ignore', 'foreign session ignored')
  const wrongJob = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j2', seq: 1, now: 2000, status: 'error', errors: ['bad'] })
  assert.equal(wrongJob.effect.kind, 'ignore', 'foreign job ignored')

  // Fresh heartbeat advances seq to 5
  const r5 = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j1', seq: 5, now: 5000, status: 'building', heartbeat: directorHeartbeat({ alive: true }) })
  assert.equal(r5.effect.kind, 'keep_waiting_live')
  s = r5.state

  // Out-of-order seq 3 (and duplicate seq 5) IGNORED even if stale/error!
  const staleOutOfOrder = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j1', seq: 3, now: 6000, status: 'building', heartbeat: directorHeartbeat({ alive: false }) })
  assert.equal(staleOutOfOrder.effect.kind, 'ignore', 'out-of-order lower seq must be ignored')
  const dupSeq = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j1', seq: 5, now: 6000, status: 'building', heartbeat: directorHeartbeat({ alive: false }) })
  assert.equal(dupSeq.effect.kind, 'ignore', 'equal seq must be ignored')

  // Terminal row ALWAYS wins and blocks any later non-terminal row (even with higher seq!)
  const term = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j1', seq: 6, now: 7000, status: 'error', errors: ['Slide Builder failed'] })
  assert.equal(term.effect.kind, 'terminal_error')
  s = term.state
  const lateBuilding = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j1', seq: 7, now: 8000, status: 'building', heartbeat: directorHeartbeat({ alive: true }) })
  assert.equal(lateBuilding.effect.kind, 'ignore', 'terminal row always wins over later building row')
  const lateBuiltAfterError = lib.reduceComposeJobHeartbeatState(s, { sessionId: SESSION, jobId: 'j1', seq: 8, now: 9000, status: 'built' })
  assert.equal(lateBuiltAfterError.effect.kind, 'ignore', 'confirmed terminal error is final')
})

// ============================================================================
// 2. composeHeartbeatRecovery (fake time): slow live, stale twice, transient stale, missing, ceiling, late completion
// ============================================================================
console.log('2. composeHeartbeatRecovery — fake-time slow live, stale twice, missing status, ceiling, and late completion')

await check('composeHeartbeatRecovery: slow live job continues with fresh heartbeats; stale twice confirms ONCE after interval_s then shows exact "Progress unknown. Check the deck before retrying." with refresh+dismiss ONLY (no Retry)', async () => {
  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [LEDGER_FLAG]: 'true', [FLAG]: 'true' })

  // A. Slow live job: fresh heartbeat keeps it alive past 5 min base window (up to ceiling)
  const clockA = makeClock()
  const hA = makeControllerHarness(lib, { clock: clockA })
  hA.register(makeJob('j-slow'))
  let pollSeqA = 0
  // Advance 4 min -> deliver fresh heartbeat -> extends life past 5 min!
  await clockA.advance(4 * MIN)
  hA.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-slow',
    seq: ++pollSeqA,
    status: 200,
    body: directorStatusBody('j-slow', 'building', { heartbeat: directorHeartbeat({ alive: true, age_s: 3.0 }) }),
  })
  await clockA.advance(3 * MIN) // total 7 min > 5 min base window!
  assert.equal(hA.state.jobs['j-slow'].status, 'building', 'slow live job with fresh heartbeat continues past 5 min base window')
  assert.equal(hA.failed.length, 0)
  hA.controller.dispose()

  // B. Stale twice (overdue building + alive=false): confirms ONCE after reported interval_s (12s), still stale -> terminal card with exact message, refresh+dismiss ONLY, NO Retry!
  const clockB = makeClock()
  const hB = makeControllerHarness(lib, { clock: clockB })
  hB.register(makeJob('j-stale'))
  let confirmCalls = 0
  hB.outcomes['j-stale'] = () => {
    confirmCalls += 1
    return answer(200, directorStatusBody('j-stale', 'building', {
      heartbeat: directorHeartbeat({ alive: false, interval_s: 12.0, age_s: 67.0 }),
    }))
  }
  // Poll 1: overdue building with alive=false, interval_s=12s
  hB.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-stale',
    seq: 1,
    status: 200,
    body: directorStatusBody('j-stale', 'building', {
      heartbeat: directorHeartbeat({ alive: false, interval_s: 12.0, age_s: 55.0 }),
    }),
  })
  // Immediately after first stale: STILL building, waiting for the single 12s confirmation!
  assert.equal(hB.state.jobs['j-stale'].status, 'building', 'first stale reading must NOT fail immediately; waits for 1 confirmation')
  assert.equal(confirmCalls, 0)
  await clockB.advance(11 * SEC)
  assert.equal(hB.state.jobs['j-stale'].status, 'building', 'before reported interval_s (12s), still waiting')
  assert.equal(confirmCalls, 0)

  // At 12s: ONE confirmation poll fires -> still stale -> terminal card replaces spinner!
  await clockB.advance(1 * SEC + 10)
  await tick()
  assert.equal(confirmCalls, 1, 'must confirm strictly ONCE after reported heartbeat interval_s')
  assert.equal(hB.state.jobs['j-stale'].status, 'error', 'stale twice replaces spinner with terminal card')
  assert.equal(hB.state.jobs['j-stale'].errors[0], EXACT_UNKNOWN_MSG)
  assert.equal(hB.failed.length, 1)
  assert.equal(hB.failed[0][1], EXACT_UNKNOWN_MSG)

  // Card decoration for stale-twice progress unknown: refresh status & dismiss ONLY — ZERO retry button!
  const onRetry = () => {}
  const onRefreshStatus = () => {}
  const onDismiss = () => {}
  const card = lib.decorateComposeJobCard(
    { jobId: 'j-stale', kind: 'compose', status: 'error', onRetry, onCheckAgain: onRefreshStatus },
    hB.state.jobs['j-stale'],
    { enabled: true, onDismiss, heartbeatRecoveryEnabled: true },
  )
  assert.equal(card.onRetry, undefined, 'stale-twice card MUST NOT offer Retry button')
  assert.equal(card.onDismiss, onDismiss, 'stale-twice card offers Dismiss')
  assert.equal(card.onCheckAgain, onRefreshStatus, 'stale-twice card offers refresh status')
  assert.equal(card.failureCaption, EXACT_UNKNOWN_MSG)

  // Late completion arriving AFTER stale-twice unknown card refreshes deck strictly ONCE!
  hB.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-stale',
    seq: 10,
    status: 200,
    body: directorStatusBody('j-stale', 'built', { real_slide_id: 'slide-late-1' }),
  })
  await tick()
  assert.equal(hB.lateBuiltRefreshes.length, 1, 'late built completion refreshes deck ONCE')
  assert.equal(hB.state.jobs['j-stale'], undefined, 'late built clears unknown card')
  // Duplicate late built MUST NOT refresh a second time!
  hB.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-stale',
    seq: 11,
    status: 200,
    body: directorStatusBody('j-stale', 'built', { real_slide_id: 'slide-late-1' }),
  })
  await tick()
  assert.equal(hB.lateBuiltRefreshes.length, 1, 'duplicate late built must NOT refresh deck a second time')
  hB.controller.dispose()

  // C. Transient stale -> fresh on confirmation -> stays building!
  const clockC = makeClock()
  const hC = makeControllerHarness(lib, { clock: clockC })
  hC.register(makeJob('j-transient'))
  hC.outcomes['j-transient'] = answer(200, directorStatusBody('j-transient', 'building', {
    heartbeat: directorHeartbeat({ alive: true, interval_s: 8.0, age_s: 1.0 }),
  }))
  hC.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-transient',
    seq: 1,
    status: 200,
    body: directorStatusBody('j-transient', 'building', {
      heartbeat: directorHeartbeat({ alive: false, interval_s: 8.0, age_s: 48.0 }),
    }),
  })
  await clockC.advance(8 * SEC + 10)
  await tick()
  assert.equal(hC.state.jobs['j-transient'].status, 'building', 'fresh confirmation lets job continue')
  assert.equal(hC.failed.length, 0)
  hC.controller.dispose()
})

await check('composeHeartbeatRecovery: missing status (404), without-heartbeat bounded fallback, and 25m ceiling stop waiting without cancelling server', async () => {
  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [LEDGER_FLAG]: 'true', [FLAG]: 'true' })

  // A. Missing status (404) replaces spinner immediately with terminal card & 0 auto retries
  const clockM = makeClock()
  const hM = makeControllerHarness(lib, { clock: clockM })
  hM.register(makeJob('j-miss'))
  hM.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-miss',
    seq: 1,
    status: 404,
    body: { detail: 'Slide compose job not found' },
  })
  await tick()
  assert.equal(hM.state.jobs['j-miss'].status, 'error', '404 missing status ends spinner visibly')
  assert.equal(hM.failed.length, 1)
  assert.equal(hM.fetches.length, 0, 'no extra automatic calls on 404')
  hM.controller.dispose()

  // B. Without heartbeat: retains current bounded fallback (5m reschedule while building, 25m ceiling)
  const clockNoHb = makeClock()
  const hNoHb = makeControllerHarness(lib, { clock: clockNoHb })
  hNoHb.register(makeJob('j-nohb'))
  hNoHb.outcomes['j-nohb'] = answer(200, directorStatusBody('j-nohb', 'building')) // no heartbeat key!
  hNoHb.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-nohb',
    seq: 1,
    status: 200,
    body: directorStatusBody('j-nohb', 'building'),
  })
  await clockNoHb.advance(5 * MIN + 10)
  assert.equal(hNoHb.state.jobs['j-nohb'].status, 'building', 'without heartbeat retains bounded building reschedule at 5m')
  // Advance to 25m ceiling -> stops waiting without cancelling server!
  await clockNoHb.advance(20 * MIN + 10)
  await tick()
  assert.equal(hNoHb.state.jobs['j-nohb'].status, 'error', 'at 25m ceiling stops waiting visibly')
  assert.equal(hNoHb.fetches.some((u) => /cancel|stop|delete/i.test(u)), false, 'NEVER cancels server at ceiling')
  hNoHb.controller.dispose()

  // C. With fresh heartbeats up to 25m ceiling -> stops waiting at ceiling with exact unknown message & NO server cancel!
  const clockCap = makeClock()
  const hCap = makeControllerHarness(lib, { clock: clockCap })
  hCap.register(makeJob('j-cap'))
  let seq = 0
  for (let m = 0; m < 6; m += 1) {
    await clockCap.advance(4 * MIN)
    hCap.controller.reportStatusPoll({
      sessionId: SESSION,
      jobId: 'j-cap',
      seq: ++seq,
      status: 200,
      body: directorStatusBody('j-cap', 'building', { heartbeat: directorHeartbeat({ alive: true }) }),
    })
  }
  assert.equal(hCap.state.jobs['j-cap'].status, 'building', 'still alive at 24m')
  await clockCap.advance(1 * MIN + 10) // reaches 25m ceiling!
  hCap.controller.reportStatusPoll({
    sessionId: SESSION,
    jobId: 'j-cap',
    seq: ++seq,
    status: 200,
    body: directorStatusBody('j-cap', 'building', { heartbeat: directorHeartbeat({ alive: true }) }),
  })
  await tick()
  assert.equal(hCap.state.jobs['j-cap'].status, 'error', 'stops waiting at 25m ceiling even with heartbeat')
  assert.equal(hCap.state.jobs['j-cap'].errors[0], EXACT_UNKNOWN_MSG)
  assert.equal(hCap.fetches.some((u) => /cancel|stop|delete/i.test(u)), false, 'ZERO server cancel at ceiling')
  hCap.controller.dispose()
})

// ============================================================================
// 3. Hook & page.tsx wiring + CA2-2427 OFF parity + strip recovery to def66c65
// ============================================================================
console.log('3. Hook & page.tsx wiring, CA2-2427 OFF parity, and studio-069-job-end-strip.mjs recovery to def66c65')

await check('useStudioComposeJobFailsafe exposes reportStatusPoll/refreshJobStatus & page.tsx forwards poll heartbeat with monotonic seq', () => {
  const { useStudioComposeJobFailsafe } = loadHook({ [FAILSAFE_FLAG]: 'true', [LEDGER_FLAG]: 'true', [FLAG]: 'true' })
  let captured = null
  function Harness() {
    captured = useStudioComposeJobFailsafe({
      enabled: true,
      sessionId: SESSION,
      presentationId: DECK,
      ownerKey: 'k1',
      jobs: {},
      setJobs: () => {},
      getViewerApi: () => null,
      captureOwner: () => () => true,
      armJob: () => {},
      disarmJob: () => {},
      onFailed: () => {},
      onDismissed: () => {},
    })
    return null
  }
  const root = new Root()
  root.setElement(React.createElement(Harness))
  root.flush()
  assert.equal(typeof captured.reportStatusPoll, 'function', 'hook must expose reportStatusPoll')
  assert.equal(typeof captured.refreshJobStatus, 'function', 'hook must expose refreshJobStatus')
  root.unmount()

  const pageSrc = readFile(PAGE_PATH)
  assert.ok(pageSrc.includes('STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED'), 'page.tsx must gate 069 behind STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED')
  assert.ok(pageSrc.includes('composeFailsafe.reportStatusPoll'), 'page.tsx must forward status poll heartbeat into composeFailsafe')
  assert.ok(pageSrc.includes('slideComposePollSeqRef'), 'page.tsx must track monotonic poll sequence per job')
})

await check('CA2-2427 OFF parity across all nonliteral flag values (even with FAILSAFE + LEDGER ON)', async () => {
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = { [FAILSAFE_FLAG]: 'true', [LEDGER_FLAG]: 'true', ...(val === undefined ? {} : { [FLAG]: val }) }
    const lib = loadLib(env)
    assert.equal(lib.STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED, false, `OFF (${String(val)}): switch must be false`)

    // With switch OFF, reportStatusPoll is an exact no-op (stale heartbeat does NOT trigger early 12s fail!)
    const clock = makeClock()
    const h = makeControllerHarness(lib, { clock, heartbeatRecoveryEnabled: false })
    h.register(makeJob('j-off'))
    h.controller.reportStatusPoll({
      sessionId: SESSION,
      jobId: 'j-off',
      seq: 1,
      status: 200,
      body: directorStatusBody('j-off', 'building', { heartbeat: directorHeartbeat({ alive: false, interval_s: 5.0 }) }),
    })
    await clock.advance(30 * SEC)
    assert.equal(h.state.jobs['j-off'].status, 'building', `OFF (${String(val)}): stale heartbeat is ignored`)
    assert.equal(h.fetches.length, 0, `OFF (${String(val)}): 0 confirmation fetches`)

    // decorateComposeJobCard preserves Retry on compose error cards when OFF
    const onRetry = () => {}
    const onDismiss = () => {}
    const card = lib.decorateComposeJobCard(
      { jobId: 'j-off', kind: 'compose', status: 'error', onRetry },
      { errors: [lib.COMPOSE_JOB_TIMEOUT_MESSAGE] },
      { enabled: true, onDismiss },
    )
    assert.equal(card.onRetry, onRetry, `OFF (${String(val)}): compose card keeps onRetry`)
    h.controller.dispose()
  }
})

await check('strict NEXT_PUBLIC_STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED === "true" gate & studio-069-job-end-strip.mjs recovers def66c65 byte-for-byte with drift/dup RED', async () => {
  const libSrc = readFile(LIB_PATH)
  assert.ok(
    libSrc.includes("process.env.NEXT_PUBLIC_STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED === 'true'")
    || libSrc.includes('process.env.NEXT_PUBLIC_STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED === "true"'),
    `${LIB_PATH} must gate Piece 069 behind strict NEXT_PUBLIC_STUDIO_JOB_HEARTBEAT_RECOVERY_ENABLED === 'true'`,
  )

  const strip069 = await import('./studio-069-job-end-strip.mjs')
  const { stripOutlineDetail072Later } = await import('./studio-072-outline-detail-strip.mjs')
  assert.equal(typeof strip069.stripJobEnd069, 'function')
  assert.equal(typeof strip069.stripJobEnd069Later, 'function')

  for (const rel of [LIB_PATH, HOOK_PATH, PAGE_PATH]) {
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = stripOutlineDetail072Later(rel, readFile(rel))
    const peeled = strip069.stripJobEnd069(rel, cur)
    assert.equal(peeled, baseText, `stripJobEnd069(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => strip069.stripJobEnd069(rel, peeled), { code: 'ERR_ASSERTION' }, `strict 2nd pass on ${rel} must fail`)
    assert.equal(strip069.stripJobEnd069Later(rel, cur), baseText, `stripJobEnd069Later(${rel}) recovers base`)
    assert.equal(strip069.stripJobEnd069Later(rel, baseText), baseText, `stripJobEnd069Later(${rel}) idempotent on base`)
    const sentinel = '\n// unrelated-069-sentinel\n'
    assert.equal(strip069.stripJobEnd069Later(rel, cur + sentinel), baseText + sentinel, `preserves unrelated edits on ${rel}`)

    const [firstAfter] = strip069.JOB_END_069_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT069*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip069.stripJobEnd069(rel, drifted), { code: 'ERR_ASSERTION' }, `strict drift on ${rel} must fail`)
    assert.throws(() => strip069.stripJobEnd069Later(rel, drifted), { code: 'ERR_ASSERTION' }, `later drift on ${rel} must fail`)
    assert.throws(() => strip069.stripJobEnd069Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `doubled hunk on ${rel} must fail`)
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
