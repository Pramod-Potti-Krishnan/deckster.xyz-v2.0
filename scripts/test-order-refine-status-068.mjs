// Piece 068 (E01-9 / LT-09): Recover from failed single-slide edits — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_COMPOSE_JOB_FAILSAFE_ENABLED === 'true' AND NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED === 'true', default OFF):
//   1. refineRefresh: failsafe retains kind='refine', target_slide_id, target_presentation_id, and original request;
//      admits refine in deadline checks, restore, and dismissal; requires matching deck ownership & stable target;
//      drops legacy ambiguous retries; refresh viewer on built restore; zero automatic paid retries.
//   2. unknownJob: missing (404) or unknown (5xx/network/mismatched) status sets recovery_state='unknown',
//      NEVER exposes Try again, and offers Check again + Dismiss only.
//   3. retryTarget & LT-09: page.tsx rechecks durable status BEFORE any resend; ONLY confirmed terminal failure
//      (incl. LT-09 diagnostic-rejected failure) shows Try again & allows resend; explicit retry mints ONE new job,
//      preserves exact target slideId, posts refine to /api/slides/refine (never /api/slides/compose), keeps original
//      slide visible & deck count constant; Dismiss clears timers & failure state ONLY (leaves slide untouched).
//   4. SlideThumbnailStrip: places Try again / Check again / Dismiss beside the failed badge on exact targetSlideId.
//   5. CA2-2427 / CA2-2565 OFF parity across all nonliteral flag values vs base 35e150a7, plus exact strip recovery.
// Zero Chrome, zero Playwright, zero next build, zero live network calls.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { lucideStub } from './studio-chat-harness/esm-packages.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const { Root, hostNodes, textOf } = await import('./studio-chat-harness/mini-react.mjs')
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

const BASE_COMMIT = '35e150a7dc5cccd8373e45d965680aad117dcfde'
const FAILSAFE_FLAG = 'NEXT_PUBLIC_STUDIO_COMPOSE_JOB_FAILSAFE_ENABLED'
const FLAG = 'NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

const LIB_PATH = 'lib/studio-compose-job-failsafe.ts'
const HOOK_PATH = 'hooks/use-studio-compose-job-failsafe.ts'
const PAGE_PATH = 'app/builder/page.tsx'
const STRIP_PATH = 'components/slide-thumbnail-strip.tsx'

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

function makeClock(start = 1_700_000_000_000) {
  const clock = { now: start, timers: new Set(), seq: 0 }
  clock.setTimer = (callback, ms) => {
    const timer = { at: clock.now + Math.max(0, ms), callback, seq: clock.seq++ }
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

function loadLib(env = {}, sourceOverride = null) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const loader = createModuleLoader({
    root: repo,
    globals: { ...envObj.globals, process: { env: { ...env } }, console: { log() {}, info() {}, warn() {}, error() {} } },
    stubs: {},
  })
  if (sourceOverride !== null) {
    const abs = path.join(repo, LIB_PATH)
    const compiled = ts.transpileModule(sourceOverride, {
      fileName: abs,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText
    const mod = { exports: {} }
    const req = (spec) => spec.startsWith('@/') ? loader.load(spec.slice(2)) : require(spec)
    vm.runInNewContext(`(function(module, exports, require) {\n${compiled}\n})`, { ...envObj.globals, process: { env: { ...env } }, console })(mod, mod.exports, req)
    return mod.exports
  }
  return loader.load(LIB_PATH)
}

function makeRadixMenuStub(prefix) {
  const wrap = (tag) => ({ children, ...props }) => React.createElement('div', { 'data-menu-part': `${prefix}:${tag}`, ...props }, children)
  return {
    [`${prefix}`]: wrap('root'),
    [`${prefix}Trigger`]: ({ children, asChild, ...props }) => asChild ? children : React.createElement('button', props, children),
    [`${prefix}Content`]: wrap('content'),
    [`${prefix}Item`]: ({ children, onSelect, onClick, disabled, ...props }) =>
      React.createElement('button', { type: 'button', disabled: Boolean(disabled), onClick: (e) => { if (!disabled) { onSelect?.(e); onClick?.(e) } }, ...props }, children),
    [`${prefix}Separator`]: () => React.createElement('hr', null),
    [`${prefix}Label`]: wrap('label'),
    [`${prefix}Sub`]: wrap('sub'),
    [`${prefix}SubTrigger`]: wrap('subtrigger'),
    [`${prefix}SubContent`]: wrap('subcontent'),
  }
}

function loadStrip(env = {}, sourceOverride = null) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const stubs = {
    'lucide-react': lucideStub(React),
    '@/lib/utils': { cn: (...xs) => xs.flat(Infinity).filter((x) => typeof x === 'string' && x).join(' ') },
    '@/components/ui/tooltip': {
      TooltipProvider: ({ children }) => React.createElement(React.Fragment, null, children),
      Tooltip: ({ children }) => React.createElement(React.Fragment, null, children),
      TooltipTrigger: ({ children }) => children,
      TooltipContent: () => null,
    },
    '@radix-ui/react-tooltip': { Portal: ({ children }) => React.createElement(React.Fragment, null, children) },
    '@/components/ui/dialog': {
      Dialog: ({ children }) => React.createElement('div', { 'data-dialog': 'true' }, children),
      DialogTrigger: ({ children }) => children,
      DialogContent: ({ children }) => React.createElement('div', null, children),
      DialogHeader: ({ children }) => React.createElement('div', null, children),
      DialogTitle: ({ children }) => React.createElement('div', null, children),
      DialogDescription: ({ children }) => React.createElement('div', null, children),
    },
    '@/components/ui/context-menu': makeRadixMenuStub('ContextMenu'),
    '@/components/ui/dropdown-menu': makeRadixMenuStub('DropdownMenu'),
    './slide-layout-picker': { SLIDE_LAYOUTS: [{ id: 'B1-blank', name: 'Blank', icon: null }] },
    '@/lib/rail-live-preview': { STUDIO_RAIL_LIVE_PREVIEW_FALLBACK_ENABLED: false, railLivePreviewCandidate: () => false },
    './rail-live-preview': { RailLivePreview: () => null },
    './studio-thumbnail-lag-cue': { StudioThumbnailLagCue: () => null },
    '@/lib/studio-slide-rail-v2': { STUDIO_SLIDE_RAIL_V2: false, slideRailV2Number: (n) => String(n) },
    '@/lib/studio-rail-layout-label': { STUDIO_RAIL_LAYOUT_LABELS: false, railLayoutName: () => null },
    '@/lib/studio-rail-add-slide': { STUDIO_RAIL_ADD_SLIDE: false },
    './studio-rail-build-placeholder': { RailBuildPlaceholderCard: () => null },
    './studio-rail-add-slide': { RailAddSlideButton: () => null },
    './studio-thumbnails.css': {},
    '@/lib/studio-template-match': { STUDIO_TEMPLATE_MATCH_ENABLED: false },
    '@/components/builder/studio-template-match-chip': { StudioTemplateMatchChip: () => null },
  }
  const loader = createModuleLoader({
    root: repo,
    globals: { ...envObj.globals, process: { env: { ...env } }, console: { log() {}, info() {}, warn() {}, error() {} } },
    stubs,
  })
  if (sourceOverride !== null) {
    const abs = path.join(repo, STRIP_PATH)
    const compiled = ts.transpileModule(sourceOverride, {
      fileName: abs,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText
    const mod = { exports: {} }
    const req = (spec) => {
      if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/')) return loader.load(spec.slice(2))
      if (spec.startsWith('./') || spec.startsWith('../')) return loader.load(path.relative(repo, path.resolve(path.dirname(abs), spec)))
      return require(spec)
    }
    vm.runInNewContext(`(function(module, exports, require) {\n${compiled}\n})`, { ...envObj.globals, process: { env: { ...env } }, console })(mod, mod.exports, req)
    return mod.exports.SlideThumbnailStrip
  }
  return loader.load(STRIP_PATH).SlideThumbnailStrip
}

const SESSION = 'sess-068'
const DECK = 'pres-068'
const SLIDE_ID = 'slide-target-2'

const makeRefineJob = (id, over = {}) => ({
  job_id: id,
  kind: 'refine',
  target_visual_index: 1,
  target_layout_index: 1,
  target_slide_id: SLIDE_ID,
  status: 'building',
  title: 'Refine Q3 Forecast',
  target_presentation_id: DECK,
  expected_slide_count: 3,
  request: {
    session_id: SESSION,
    presentation_id: DECK,
    slide_id: SLIDE_ID,
    slide_index: 1,
    instruction: 'Tighten Q3 forecast bullets and keep chart clean',
    theme: { mode: 'auto' },
    research: { use_uploaded_documents: false, use_web_search: false, use_deep_research: false, use_knowledge_graph: false },
    job_id: id,
    async: true,
    assume_on_missing: true,
  },
  ...over,
})

const statusBody = (id, status, over = {}) => ({
  job_id: id,
  kind: 'refine',
  session_id: SESSION,
  presentation_id: DECK,
  target_index: 1,
  status,
  slide_index: 1,
  real_slide_id: status === 'built' ? 'slide-new-2' : null,
  presentation_url: null,
  stage: status === 'error' ? 'slide_builder' : null,
  errors: [],
  ...over,
})

const answer = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

function makeControllerHarness(lib, { storage = new MemStorage(), clock = makeClock(), jobs = {}, refineRecoveryEnabled = true } = {}) {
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
    builtRecovered: [],
    overlayClears: [],
    placeholderAdds: [],
    placeholderFails: [],
    key: lib.composeJobFailsafeKey(SESSION, DECK),
  }
  const api = {
    composePlaceholderAdd: async (id, idx) => { h.placeholderAdds.push([id, idx]) },
    composePlaceholderFail: async (id) => { h.placeholderFails.push(id) },
    refineOverlayClear: async (id) => { h.overlayClears.push(id) },
  }
  h.controller = lib.createComposeJobFailsafe({
    sessionId: SESSION,
    presentationId: DECK,
    storage,
    refineRecoveryEnabled,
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
    onBuiltRecovered: (job, info) => h.builtRecovered.push([job.job_id, info]),
  })
  h.register = (job) => { state.jobs = { ...state.jobs, [job.job_id]: job }; h.controller.sync(state.jobs); return job }
  h.records = () => lib.readComposeJobRecords(storage, h.key, { allowRefine: refineRecoveryEnabled })
  return h
}

function parseTsx(source, fileName = 'file.tsx') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
}

function findNode(node, predicate) {
  if (predicate(node)) return node
  let match
  ts.forEachChild(node, (child) => { if (!match) match = findNode(child, predicate) })
  return match
}

console.log('Piece 068 Studio offline proof suite (refineRefresh, unknownJob, retryTarget, LT-09, CA2-2427 OFF parity)')

// ============================================================================
// 1. refineRefresh — storage, scope, stable target, deadline, reload restore, and Dismiss
// ============================================================================
console.log('1. refineRefresh — failsafe admits refine with deck ownership + stable target, restores cleanly, and Dismiss leaves slide untouched')

await check('refineRefresh: retains kind/target_slide_id/request, drops legacy ambiguous & cross-deck refine, restores built (refresh viewer) & LT-09 confirmed failure, never touches compose placeholders, Dismiss clears timers/failure only', async () => {
  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [FLAG]: 'true' })
  assert.equal(lib.STUDIO_REFINE_RECOVERY_ENABLED, true, 'STUDIO_REFINE_RECOVERY_ENABLED must be exported and true when ON')
  assert.equal(typeof lib.isStableRefineJobTarget, 'function', 'isStableRefineJobTarget helper must be exported')
  assert.equal(typeof lib.classifyRefineJobDurableStatus, 'function', 'classifyRefineJobDurableStatus helper must be exported')
  assert.equal(typeof lib.buildRefineRetryPayload, 'function', 'buildRefineRetryPayload helper must be exported')

  // Stable target & deck ownership validation
  assert.equal(lib.isStableRefineJobTarget(makeRefineJob('j-ok'), DECK, SESSION), true)
  assert.equal(lib.isStableRefineJobTarget(makeRefineJob('j-no-id', { target_slide_id: null, request: { session_id: SESSION, presentation_id: DECK } }), DECK, SESSION), false, 'missing target_slide_id must be rejected')
  assert.equal(lib.isStableRefineJobTarget(makeRefineJob('j-mismatch-id', { target_slide_id: 'slide-A', request: { session_id: SESSION, presentation_id: DECK, slide_id: 'slide-B' } }), DECK, SESSION), false, 'conflicting slide_id must be rejected')
  assert.equal(lib.isStableRefineJobTarget(makeRefineJob('j-other-deck', { target_presentation_id: 'other-deck' }), DECK, SESSION), false, 'foreign presentation_id must be rejected')
  assert.equal(lib.isStableRefineJobTarget(makeRefineJob('j-req-deck', { request: { session_id: SESSION, presentation_id: 'other-deck', slide_id: SLIDE_ID } }), DECK, SESSION), false, 'foreign request.presentation_id must be rejected')

  // Live refine job persisted with kind, target_slide_id, and original request; cross-deck & ambiguous ignored
  const storage = new MemStorage()
  const clock = makeClock()
  const h = makeControllerHarness(lib, { storage, clock })
  const r1 = makeRefineJob('ref-1')
  const ambiguous = makeRefineJob('ref-legacy', { target_slide_id: null, request: { session_id: SESSION, presentation_id: DECK } })
  const foreign = makeRefineJob('ref-other', { target_presentation_id: 'other-deck', request: { session_id: SESSION, presentation_id: 'other-deck', slide_id: SLIDE_ID } })
  h.register(r1)
  h.register(ambiguous)
  h.register(foreign)

  const stored = h.records()
  assert.equal(stored.length, 1, 'only matching-deck refine job with stable target_slide_id is persisted')
  assert.equal(stored[0].job_id, 'ref-1')
  assert.equal(stored[0].kind, 'refine')
  assert.equal(stored[0].target_slide_id, SLIDE_ID)
  assert.equal(stored[0].request.instruction, 'Tighten Q3 forecast bullets and keep chart clean')

  // Simulate lost connection + reload while server finished the refine job (status='built')
  h.controller.dispose()
  const hReloadBuilt = makeControllerHarness(lib, { storage, clock })
  hReloadBuilt.outcomes['ref-1'] = answer(200, statusBody('ref-1', 'built', { real_slide_id: 'slide-refined-2' }))
  await hReloadBuilt.controller.restore()
  await tick()
  assert.equal(hReloadBuilt.state.jobs['ref-1'], undefined, 'built refine job cleared after restore')
  assert.equal(hReloadBuilt.records().length, 0, 'built refine record removed from storage')
  assert.equal(hReloadBuilt.builtRecovered.length, 1, 'built refine restore notifies viewer refresh')
  assert.equal(hReloadBuilt.placeholderAdds.length, 0, 'refine NEVER calls composePlaceholderAdd')
  hReloadBuilt.controller.dispose()

  // Simulate LT-09 terminal failure (diagnostic rejected before replacement) at deadline
  const storage2 = new MemStorage()
  const clock2 = makeClock()
  const hFail = makeControllerHarness(lib, { storage: storage2, clock: clock2 })
  hFail.register(makeRefineJob('ref-lt09'))
  hFail.outcomes['ref-lt09'] = answer(200, statusBody('ref-lt09', 'error', {
    errors: ['Source-backed slide diagnostic rejected before replacement'],
  }))
  await clock2.advance(lib.COMPOSE_JOB_FAILSAFE_BASE_MS + 10)
  await tick()

  const failedJob = hFail.state.jobs['ref-lt09']
  assert.ok(failedJob, 'failed refine job remains tracked for explicit recovery')
  assert.equal(failedJob.status, 'error')
  assert.equal(failedJob.recovery_state, 'confirmed_failure', 'confirmed server error sets recovery_state=confirmed_failure')
  assert.equal(failedJob.target_slide_id, SLIDE_ID, 'exact target_slide_id preserved')
  assert.equal(hFail.placeholderFails.length, 0, 'refine NEVER calls composePlaceholderFail')
  assert.deepEqual(hFail.overlayClears, ['ref-lt09'], 'refine failure clears overlay so original slide remains visible')

  // Card decoration for confirmed failure exposes Try again (onRetry) + Dismiss (no onCheckAgain)
  const onRetry = () => {}
  const onCheckAgain = () => {}
  const onDismiss = (id) => hFail.controller.dismiss(id)
  const card = lib.decorateComposeJobCard(
    { jobId: 'ref-lt09', kind: 'refine', status: 'error', onRetry, onCheckAgain },
    failedJob,
    { enabled: true, onDismiss, refineRecoveryEnabled: true },
  )
  assert.equal(card.recoveryState, 'confirmed_failure')
  assert.equal(card.onRetry, onRetry, 'confirmed failure preserves Try again')
  assert.equal(card.onDismiss, onDismiss, 'confirmed failure exposes Dismiss')
  assert.equal(card.onCheckAgain, undefined, 'confirmed failure hides Check again')

  // Dismiss clears timers, failure state, storage record, and overlay ONLY — does NOT call onDismissed (leaves slide untouched!)
  hFail.controller.dismiss('ref-lt09')
  await tick()
  assert.equal(hFail.state.jobs['ref-lt09'], undefined, 'Dismiss clears failure state')
  assert.equal(hFail.records().length, 0, 'Dismiss clears storage record')
  assert.equal(hFail.dismissed.length, 0, 'refine Dismiss NEVER triggers compose reload/removal (slide stays untouched)')
  assert.equal(hFail.disarmed.includes('ref-lt09'), true, 'Dismiss clears timers/poller')
  assert.equal(clock2.timers.size, 0, 'zero timers left after Dismiss')
  hFail.controller.dispose()
})

// ============================================================================
// 2. unknownJob — 404 missing / 5xx unreachable / mismatched status offers Check again + Dismiss ONLY
// ============================================================================
console.log('2. unknownJob — missing or unknown durable status hides Try again and offers Check again + Dismiss only')

await check('unknownJob: 404 missing, 502 unreachable, and mismatched owner set recovery_state=unknown with NO Try again, offering Check again + Dismiss only', async () => {
  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [FLAG]: 'true' })

  // Pure durable status classifier checks
  const plain = (v) => JSON.parse(JSON.stringify(v))
  assert.deepEqual(
    plain(lib.classifyRefineJobDurableStatus(404, { detail: 'not found' }, { jobId: 'ref-u', sessionId: SESSION, presentationId: DECK })),
    { kind: 'missing' },
  )
  assert.deepEqual(
    plain(lib.classifyRefineJobDurableStatus(502, null, { jobId: 'ref-u', sessionId: SESSION, presentationId: DECK })),
    { kind: 'unknown' },
  )
  assert.deepEqual(
    plain(lib.classifyRefineJobDurableStatus(200, statusBody('ref-u', 'error', { session_id: 'other-sess', errors: ['x'] }), { jobId: 'ref-u', sessionId: SESSION, presentationId: DECK })),
    { kind: 'unknown' },
    'mismatched session_id must classify as unknown',
  )
  assert.deepEqual(
    plain(lib.classifyRefineJobDurableStatus(200, statusBody('ref-u', 'error', { presentation_id: 'other-deck', errors: ['x'] }), { jobId: 'ref-u', sessionId: SESSION, presentationId: DECK })),
    { kind: 'unknown' },
    'mismatched presentation_id must classify as unknown',
  )
  assert.deepEqual(
    plain(lib.classifyRefineJobDurableStatus(200, statusBody('ref-u', 'error', { errors: ['Diagnostic rejected'] }), { jobId: 'ref-u', sessionId: SESSION, presentationId: DECK })),
    { kind: 'confirmed_failure', errors: ['Diagnostic rejected'] },
  )

  // Controller deadline on 404 missing -> recovery_state='unknown'
  const storage = new MemStorage()
  const clock = makeClock()
  const h = makeControllerHarness(lib, { storage, clock })
  h.register(makeRefineJob('ref-404'))
  h.outcomes['ref-404'] = answer(404, { detail: 'not found' })
  await clock.advance(lib.COMPOSE_JOB_FAILSAFE_BASE_MS + 10)
  await tick()

  assert.equal(h.state.jobs['ref-404'].status, 'error')
  assert.equal(h.state.jobs['ref-404'].recovery_state, 'unknown', '404 missing must be recovery_state=unknown')

  const onRetry = () => {}
  const onCheckAgain = () => {}
  const onDismiss = () => {}
  const card = lib.decorateComposeJobCard(
    { jobId: 'ref-404', kind: 'refine', status: 'error', onRetry, onCheckAgain },
    h.state.jobs['ref-404'],
    { enabled: true, onDismiss, refineRecoveryEnabled: true },
  )
  assert.equal(card.recoveryState, 'unknown')
  assert.equal(card.onRetry, undefined, 'missing/unknown status MUST strip Try again (onRetry=undefined)')
  assert.equal(card.onCheckAgain, onCheckAgain, 'missing/unknown status offers Check again')
  assert.equal(card.onDismiss, onDismiss, 'missing/unknown status offers Dismiss')

  // Reload restore when unreachable (502/network error) -> restores as error with recovery_state='unknown'
  h.controller.dispose()
  const storageNet = new MemStorage()
  const clockNet = makeClock()
  const hSeed = makeControllerHarness(lib, { storage: storageNet, clock: clockNet })
  hSeed.register(makeRefineJob('ref-net'))
  hSeed.controller.dispose()

  const hRestoreNet = makeControllerHarness(lib, { storage: storageNet, clock: clockNet })
  hRestoreNet.outcomes['ref-net'] = 'throw'
  await hRestoreNet.controller.restore()
  await tick()
  assert.equal(hRestoreNet.state.jobs['ref-net'].status, 'error')
  assert.equal(hRestoreNet.state.jobs['ref-net'].recovery_state, 'unknown', 'unreachable restore must offer Check again + Dismiss only')
  hRestoreNet.controller.dispose()
})

// ============================================================================
// 3. retryTarget & LT-09 — page.tsx rechecks durable status BEFORE resend, posts to /api/slides/refine
// ============================================================================
console.log('3. retryTarget & LT-09 — page.tsx durable status recheck before resend, exact target retry to /api/slides/refine, deck count constant')

await check('retryTarget & LT-09: handleRetrySlideCompose rechecks durable status BEFORE resend, posts confirmed failure to /api/slides/refine with 1 new job & exact slide_id, refreshes viewer on built, drops ambiguous retries, keeps deck count constant', async () => {
  const pageSrc = readFile(PAGE_PATH)
  const ast = parseTsx(pageSrc, PAGE_PATH)
  const retryDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'handleRetrySlideCompose')
  assert.ok(retryDecl?.initializer, 'handleRetrySlideCompose must exist in page.tsx')
  const checkDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'handleCheckRefineJobStatus')
  assert.ok(checkDecl?.initializer, 'handleCheckRefineJobStatus must exist in page.tsx')

  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [FLAG]: 'true' })
  const recoveryLib = createModuleLoader({ root: repo, globals: { process: { env: {} }, URLSearchParams }, stubs: {} }).load('lib/slide-compose-job-recovery.ts')

  const compileHookFn = (decl) => ts.transpileModule(
    `const useCallback = (fn) => fn; module.exports = ${decl.initializer.getText(ast)};`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText
  const retryJs = compileHookFn(retryDecl)
  const checkJs = compileHookFn(checkDecl)

  const runPageHandlers = ({ initialJobs, fetchImpl, refineRecoveryActive = true }) => {
    let jobs = { ...initialJobs }
    const jobsRef = { current: jobs }
    const setSlideComposeJobs = (updater) => {
      jobs = typeof updater === 'function' ? updater(jobs) : updater
      jobsRef.current = jobs
    }
    const inFlightRef = { current: new Set() }
    const reloads = []
    const confirmed = []
    const overlayMarks = []
    const overlayClears = []
    const placeholderAdds = []
    const pollersStarted = []
    const pollersCleared = []
    const watchdogsStarted = []
    const watchdogsCleared = []
    const toasts = []
    let uuidSeq = 0

    const scope = {
      process: { env: refineRecoveryActive ? { [FAILSAFE_FLAG]: 'true', [FLAG]: 'true' } : {} },
      STUDIO_COMPOSE_JOB_FAILSAFE_ENABLED: refineRecoveryActive,
      STUDIO_REFINE_RECOVERY_ENABLED: refineRecoveryActive,
      refineRecoveryActive,
      COMPOSE_JOB_LOST_MESSAGE: lib.COMPOSE_JOB_LOST_MESSAGE,
      COMPOSE_JOB_TIMEOUT_MESSAGE: lib.COMPOSE_JOB_TIMEOUT_MESSAGE,
      isStableRefineJobTarget: lib.isStableRefineJobTarget,
      classifyRefineJobDurableStatus: lib.classifyRefineJobDurableStatus,
      buildRefineRetryPayload: lib.buildRefineRetryPayload,
      buildSlideComposeJobStatusPath: recoveryLib.buildSlideComposeJobStatusPath,
      isBuildMutatingRef: { current: false },
      slideComposeJobs: jobs,
      slideComposeJobsRef: jobsRef,
      setSlideComposeJobs,
      refineRecoveryActionInFlightRef: inFlightRef,
      effectivePresentationId: DECK,
      studioShell: true,
      questionSubmissionScopeRef: { current: { sessionId: SESSION } },
      studioSlideComposeOwnerRef: { current: { presentationId: DECK, sessionId: SESSION } },
      captureStudioSlideComposeSessionOwner: () => () => true,
      captureStudioSlideComposeOwner: () => () => true,
      slideComposerPresentationRef: { current: { presentationId: DECK, slideCount: 3 } },
      slideComposeWatchdogsRef: { current: {} },
      pendingComposePlaceholdersRef: { current: new Map() },
      composeViewerApiRef: {
        current: {
          composePlaceholderAdd: async (...a) => { placeholderAdds.push(a) },
          refineOverlayMark: async (...a) => { overlayMarks.push(a) },
          refineOverlayClear: async (...a) => { overlayClears.push(a) },
        },
      },
      startStudioSlideComposeWatchdog: (...a) => { watchdogsStarted.push(a) },
      clearSlideComposeWatchdog: (id) => { watchdogsCleared.push(id) },
      startSlideComposePoller: (id) => { pollersStarted.push(id) },
      clearSlideComposePoller: (id) => { pollersCleared.push(id) },
      triggerCoalescedSlideComposeReload: (...a) => { reloads.push(a) },
      confirmSlideComposeJobAfterRefresh: async (id) => { confirmed.push(id); return true },
      removeSlideComposeJob: (id) => { const { [id]: _, ...rest } = jobs; jobs = rest; jobsRef.current = jobs },
      toast: (t) => { toasts.push(t) },
      crypto: { randomUUID: () => `minted-job-${++uuidSeq}` },
      fetch: fetchImpl,
      console: { log() {}, warn() {}, error() {} },
      SLIDE_COMPOSE_WATCHDOG_MS: 480_000,
    }

    const evalFn = (code) => {
      const mod = { exports: null }
      scope.slideComposeJobs = jobs
      vm.runInNewContext(code, { ...scope, module: mod })
      return mod.exports
    }
    return {
      retry: (id) => evalFn(retryJs)(id),
      checkAgain: (id) => evalFn(checkJs)(id),
      getJobs: () => jobs,
      reloads,
      confirmed,
      overlayMarks,
      overlayClears,
      placeholderAdds,
      pollersStarted,
      pollersCleared,
      watchdogsStarted,
      watchdogsCleared,
      toasts,
    }
  }

  // Case A: LT-09 confirmed terminal failure -> rechecks GET status FIRST, then mints 1 new job & POSTs to /api/slides/refine with exact target slide_id (deck count constant!)
  const callsA = []
  const envA = runPageHandlers({
    initialJobs: {
      'ref-lt09': makeRefineJob('ref-lt09', {
        status: 'error',
        recovery_state: 'confirmed_failure',
        errors: ['Diagnostic rejected before replacement'],
      }),
    },
    fetchImpl: async (url, init) => {
      callsA.push({ url, method: init?.method || 'GET', body: init?.body ? JSON.parse(init.body) : null })
      if (String(url).startsWith('/api/slides/jobs/')) {
        return answer(200, statusBody('ref-lt09', 'error', { errors: ['Diagnostic rejected before replacement'] }))
      }
      if (url === '/api/slides/refine') {
        return answer(202, { status: 'accepted', job_id: 'minted-job-1', target_index: 1 })
      }
      throw new Error(`Unexpected fetch URL: ${url}`)
    },
  })
  await envA.retry('ref-lt09')
  assert.equal(callsA.length, 2, 'must recheck GET status BEFORE sending POST /api/slides/refine')
  assert.equal(callsA[0].method, 'GET')
  assert.ok(callsA[0].url.includes('/api/slides/jobs/ref-lt09?'))
  assert.equal(callsA[1].method, 'POST')
  assert.equal(callsA[1].url, '/api/slides/refine', 'refine retry MUST post to /api/slides/refine, NEVER /api/slides/compose')
  assert.equal(callsA[1].body.job_id, 'minted-job-1', 'mints exactly 1 new job_id')
  assert.equal(callsA[1].body.slide_id, SLIDE_ID, 'preserves exact target slide_id')
  assert.equal(callsA[1].body.presentation_id, DECK, 'preserves deck ownership')
  assert.equal(callsA[1].body.instruction, 'Tighten Q3 forecast bullets and keep chart clean', 'preserves original instruction')
  assert.equal(envA.getJobs()['ref-lt09'], undefined, 'old failed job replaced by new job')
  assert.equal(envA.getJobs()['minted-job-1'].kind, 'refine')
  assert.equal(envA.getJobs()['minted-job-1'].target_slide_id, SLIDE_ID)
  assert.equal(envA.getJobs()['minted-job-1'].expected_slide_count, 3, 'deck count stays constant (3, never 4)')
  assert.deepEqual(envA.overlayMarks, [['minted-job-1', SLIDE_ID]], 'marks refine overlay on exact target slide')
  assert.equal(envA.placeholderAdds.length, 0, 'ZERO composePlaceholderAdd on refine retry')

  // Case B: Durable status recheck finds BUILT -> refreshes viewer, ZERO POSTs!
  const callsB = []
  const envB = runPageHandlers({
    initialJobs: { 'ref-done': makeRefineJob('ref-done', { status: 'error', recovery_state: 'confirmed_failure' }) },
    fetchImpl: async (url, init) => {
      callsB.push({ url, method: init?.method || 'GET' })
      return answer(200, statusBody('ref-done', 'built', { real_slide_id: 'slide-new-2' }))
    },
  })
  await envB.retry('ref-done')
  assert.equal(callsB.length, 1, 'only 1 GET status check; ZERO paid POSTs when already built')
  assert.equal(callsB[0].method, 'GET')
  assert.equal(envB.reloads.length, 1, 'refreshes viewer when durable status is built')
  assert.equal(envB.getJobs()['ref-done'], undefined, 'clears failed badge when built')

  // Case C: Durable status recheck finds MISSING (404) -> transitions to unknown, ZERO POSTs!
  const callsC = []
  const envC = runPageHandlers({
    initialJobs: { 'ref-miss': makeRefineJob('ref-miss', { status: 'error', recovery_state: 'confirmed_failure' }) },
    fetchImpl: async (url, init) => {
      callsC.push({ url, method: init?.method || 'GET' })
      return answer(404, { detail: 'not found' })
    },
  })
  await envC.retry('ref-miss')
  assert.equal(callsC.length, 1, 'ZERO POSTs when durable status is 404 missing')
  assert.equal(envC.getJobs()['ref-miss'].recovery_state, 'unknown', 'downgrades to recovery_state=unknown (Check again + Dismiss)')

  // Case D: Durable status recheck finds STILL BUILDING -> resumes watching, ZERO POSTs!
  const callsD = []
  const envD = runPageHandlers({
    initialJobs: { 'ref-run': makeRefineJob('ref-run', { status: 'error', recovery_state: 'unknown' }) },
    fetchImpl: async (url, init) => {
      callsD.push({ url, method: init?.method || 'GET' })
      return answer(200, statusBody('ref-run', 'building'))
    },
  })
  await envD.checkAgain('ref-run')
  assert.equal(callsD.length, 1, 'Check again sends only GET status check')
  assert.equal(envD.getJobs()['ref-run'].status, 'building', 'still building resumes watching')
  assert.deepEqual(envD.pollersStarted, ['ref-run'], 're-arms poller for live job')

  // Case E: Check again transitions unknown -> confirmed_failure (shows Try again, 0 POSTs)
  const envE = runPageHandlers({
    initialJobs: { 'ref-unk': makeRefineJob('ref-unk', { status: 'error', recovery_state: 'unknown' }) },
    fetchImpl: async () => answer(200, statusBody('ref-unk', 'error', { errors: ['Slide Builder rejected diagnostic'] })),
  })
  await envE.checkAgain('ref-unk')
  assert.equal(envE.getJobs()['ref-unk'].status, 'error')
  assert.equal(envE.getJobs()['ref-unk'].recovery_state, 'confirmed_failure', 'Check again upgrades confirmed server failure to Try again')

  // Case F: Legacy ambiguous refine job (missing target_slide_id) -> dropped with ZERO fetches/POSTs!
  const callsF = []
  const envF = runPageHandlers({
    initialJobs: {
      'ref-ambig': makeRefineJob('ref-ambig', {
        status: 'error',
        target_slide_id: null,
        request: { session_id: SESSION, presentation_id: DECK },
      }),
    },
    fetchImpl: async (url) => { callsF.push(url); return answer(200, {}) },
  })
  await envF.retry('ref-ambig')
  assert.equal(callsF.length, 0, 'legacy ambiguous refine retry is dropped with 0 network calls')
  assert.equal(envF.getJobs()['ref-ambig'], undefined, 'ambiguous refine job removed cleanly')

  // Verify WS onSlideComposeFailed & poller retain confirmed_failure refine jobs when refineRecoveryActive is ON
  assert.ok(pageSrc.includes('NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED') || pageSrc.includes('STUDIO_REFINE_RECOVERY_ENABLED'), 'page.tsx must gate 068 behind STUDIO_REFINE_RECOVERY_ENABLED')
  assert.ok(pageSrc.includes("recovery_state: 'confirmed_failure'"), 'page.tsx must record confirmed_failure on terminal refine failures')
})

await check('068-D2 regression: POST /api/slides/refine 502/503/504 & corrupt 200 set recovery_state=unknown (NO Try again), while 4xx/domain error sets confirmed_failure', async () => {
  const lib = loadLib({ [FAILSAFE_FLAG]: 'true', [FLAG]: 'true' })
  const recoveryLib = createModuleLoader({ root: repo, globals: { process: { env: {} }, URLSearchParams }, stubs: {} }).load('lib/slide-compose-job-recovery.ts')
  const pageSrc = readFile(PAGE_PATH)
  const retryMatch = pageSrc.match(/const handleRetrySlideCompose = useCallback\(async \(jobId: string\) => \{([\s\S]*?)\n  \}, \[/)
  assert.ok(retryMatch, 'handleRetrySlideCompose found')
  const retryBody = ts.transpileModule(`async function handleRetry(jobId) {${retryMatch[1]}\n}`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText

  async function runPostCase(postResponse) {
    let jobs = { 'ref-err': makeRefineJob('ref-err', { status: 'error', recovery_state: 'confirmed_failure', errors: ['Prior LT-09 failure'] }) }
    let mintedSeq = 0
    const env = {
      isBuildMutatingRef: { current: false },
      captureStudioSlideComposeSessionOwner: () => () => true,
      captureStudioSlideComposeOwner: () => () => true,
      slideComposeJobs: jobs,
      slideComposeJobsRef: { current: jobs },
      refineRecoveryActive: true,
      refineRecoveryActionInFlightRef: { current: new Set() },
      effectivePresentationId: DECK,
      questionSubmissionScopeRef: { current: { sessionId: SESSION } },
      studioSlideComposeOwnerRef: { current: { presentationId: DECK, sessionId: SESSION } },
      slideComposerPresentationRef: { current: { presentationId: DECK, slideCount: 3 } },
      slideComposeWatchdogsRef: { current: {} },
      studioShell: true,
      SLIDE_COMPOSE_WATCHDOG_MS: 600_000,
      COMPOSE_JOB_LOST_MESSAGE: lib.COMPOSE_JOB_LOST_MESSAGE,
      COMPOSE_JOB_TIMEOUT_MESSAGE: lib.COMPOSE_JOB_TIMEOUT_MESSAGE,
      isStableRefineJobTarget: lib.isStableRefineJobTarget,
      buildSlideComposeJobStatusPath: recoveryLib.buildSlideComposeJobStatusPath,
      classifyRefineJobDurableStatus: lib.classifyRefineJobDurableStatus,
      buildRefineRetryPayload: lib.buildRefineRetryPayload,
      crypto: { randomUUID: () => `minted-d2-${++mintedSeq}` },
      setSlideComposeJobs: (updater) => { jobs = typeof updater === 'function' ? updater(jobs) : updater; env.slideComposeJobs = jobs; env.slideComposeJobsRef.current = jobs },
      clearSlideComposeWatchdog() {},
      clearSlideComposePoller() {},
      startStudioSlideComposeWatchdog() {},
      startSlideComposePoller() {},
      triggerCoalescedSlideComposeReload() {},
      confirmSlideComposeJobAfterRefresh() {},
      removeSlideComposeJob: (id) => { const { [id]: _, ...rest } = jobs; jobs = rest; env.slideComposeJobs = jobs; env.slideComposeJobsRef.current = jobs },
      composeViewerApiRef: { current: { refineOverlayMark: async () => {}, refineOverlayClear: async () => {} } },
      toast() {},
      console: { log() {}, warn() {}, error() {} },
      fetch: async (url) => {
        if (String(url).startsWith('/api/slides/jobs/')) {
          return answer(200, statusBody('ref-err', 'error', { errors: ['Prior LT-09 failure'] }))
        }
        return postResponse
      },
    }
    const fn = vm.runInNewContext(`(function(){ ${retryBody}; return handleRetry })()`, env)
    await fn('ref-err')
    const minted = jobs['minted-d2-1']
    assert.ok(minted, 'minted retry job recorded')
    const card = lib.decorateComposeJobCard({
      jobId: minted.job_id,
      kind: 'refine',
      targetIndex: minted.target_layout_index,
      status: minted.status,
      errors: minted.errors,
      onRetry() {},
      onCheckAgain() {},
    }, minted, { enabled: true, refineRecoveryEnabled: true, onDismiss() {} })
    return { minted, card }
  }

  for (const status of [500, 502, 503, 504]) {
    const { minted, card } = await runPostCase(answer(status, { error: `HTTP ${status} gateway failure` }))
    assert.equal(minted.status, 'error', `POST ${status} marks job error`)
    assert.equal(minted.recovery_state, 'unknown', `POST ${status} MUST set recovery_state="unknown" (NOT confirmed_failure)`)
    assert.equal(card.recoveryState, 'unknown', `POST ${status} card recoveryState="unknown"`)
    assert.equal(card.onRetry, undefined, `POST ${status} MUST strip Try again`)
    assert.equal(typeof card.onCheckAgain, 'function', `POST ${status} keeps Check again`)
  }

  // Corrupt 200 (unparseable JSON -> data === null) must ALSO be unknown
  const corrupt = await runPostCase({ ok: true, status: 200, json: async () => { throw new Error('bad json') } })
  assert.equal(corrupt.minted.recovery_state, 'unknown', 'corrupt 200 response sets recovery_state="unknown"')
  assert.equal(corrupt.card.onRetry, undefined, 'corrupt 200 strips Try again')

  // Definitive 422 refusal -> confirmed_failure (Try again allowed)
  const rejected422 = await runPostCase(answer(422, { error: 'Invalid slide_id' }))
  assert.equal(rejected422.minted.recovery_state, 'confirmed_failure', '422 refusal sets confirmed_failure')
  assert.equal(typeof rejected422.card.onRetry, 'function', '422 refusal allows Try again')
})

await check('068-D1 regression: useStudioComposeJobFailsafe & page.tsx wire onBuiltRecovered to refresh viewer on built refine restore (and omit when OFF)', async () => {
  const procEnv = { [FAILSAFE_FLAG]: 'true', [FLAG]: 'true' }
  const storage = new MemStorage()
  const lib = loadLib(procEnv)
  const key = lib.composeJobFailsafeKey(SESSION, DECK)
  const storedRecord = {
    v: 1,
    job_id: 'ref-restored-built',
    kind: 'refine',
    target_visual_index: 1,
    target_layout_index: 1,
    target_slide_id: SLIDE_ID,
    target_presentation_id: DECK,
    status: 'building',
    title: 'Slide 2',
    request: { session_id: SESSION, presentation_id: DECK, slide_id: SLIDE_ID, instruction: 'Refine slide 2' },
    accepted_at: Date.now() - 15_000,
    saved_at: Date.now() - 5_000,
  }
  lib.writeComposeJobRecords(storage, key, [storedRecord])

  const fakeWin = {
    sessionStorage: storage,
    setTimeout: () => 1,
    clearTimeout() {},
    setInterval: () => 2,
    clearInterval() {},
  }
  const envObj = createEnvironment({ processEnv: procEnv })
  const loader = createModuleLoader({
    root: repo,
    globals: {
      ...envObj.globals,
      URLSearchParams,
      window: fakeWin,
      fetch: async () => answer(200, statusBody('ref-restored-built', 'built', { real_slide_id: 'slide-refreshed-2' })),
      process: { env: procEnv },
      console: { log() {}, info() {}, warn() {}, error() {} },
    },
    stubs: { react: React, 'react/jsx-runtime': require('react/jsx-runtime') },
  })
  const { useStudioComposeJobFailsafe } = loader.load(HOOK_PATH)
  const recovered = []
  let jobs = {}
  function Harness() {
    useStudioComposeJobFailsafe({
      enabled: true,
      sessionId: SESSION,
      presentationId: DECK,
      ownerKey: `${SESSION}:${DECK}`,
      jobs,
      setJobs: (u) => { jobs = typeof u === 'function' ? u(jobs) : u },
      getViewerApi: () => null,
      captureOwner: () => () => true,
      armJob() {},
      disarmJob() {},
      onFailed() {},
      onDismissed() {},
      onBuiltRecovered: (job, info) => { recovered.push({ job, info }) },
    })
    return null
  }
  const root = new Root()
  root.setElement(React.createElement(Harness))
  root.flush()
  await tick()
  await tick()
  root.unmount()

  assert.equal(recovered.length, 1, 'useStudioComposeJobFailsafe MUST forward onBuiltRecovered when restore() finds built refine job')
  assert.equal(recovered[0].job.job_id, 'ref-restored-built')
  assert.equal(lib.readComposeJobRecords(storage, key, { allowRefine: true }).length, 0, 'restored built refine record removed from storage')

  // Verify page.tsx wires onBuiltRecovered behind refineRecoveryActive calling triggerCoalescedSlideComposeReload(..., { force: true })
  const pageSrc = readFile(PAGE_PATH)
  const hookCallMatch = pageSrc.match(/const composeFailsafe = useStudioComposeJobFailsafe\(\{([\s\S]*?)\n  \}\)/)
  assert.ok(hookCallMatch, 'useStudioComposeJobFailsafe call found in page.tsx')
  assert.match(
    hookCallMatch[1],
    /refineRecoveryActive[\s\S]*onBuiltRecovered:[\s\S]*triggerCoalescedSlideComposeReload\([^)]*\{\s*force:\s*true\s*\}/,
    'page.tsx must wire onBuiltRecovered behind refineRecoveryActive to triggerCoalescedSlideComposeReload(..., { force: true })',
  )
})

// ============================================================================
// 4. SlideThumbnailStrip — failed badge + Try again / Check again / Dismiss beside it
// ============================================================================
console.log('4. SlideThumbnailStrip — places Try again / Check again / Dismiss beside failed badge on exact targetSlideId')

await check('SlideThumbnailStrip ON: renders Try again + Dismiss for confirmed_failure, Check again + Dismiss (NO Try again) for unknown, matches strictly by targetSlideId, and keeps original slide visible', () => {
  const Strip = loadStrip({
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    [FAILSAFE_FLAG]: 'true',
    [FLAG]: 'true',
  })
  const slides = [
    { slideNumber: 1, slideId: 'slide-1', title: 'Overview' },
    { slideNumber: 2, slideId: SLIDE_ID, title: 'Q3 Forecast' },
    { slideNumber: 3, slideId: 'slide-3', title: 'Summary' },
  ]
  const retried = []
  const checked = []
  const dismissed = []

  // Confirmed failure (LT-09) on slide 2 -> original slide 2 stays visible + Try again & Dismiss beside Refine failed badge
  const root1 = new Root()
  root1.setElement(React.createElement(Strip, {
    slides,
    currentSlide: 2,
    onSlideClick() {},
    totalSlides: 3,
    composeJobs: [{
      jobId: 'ref-lt09',
      kind: 'refine',
      targetIndex: 1,
      targetLayoutIndex: 1,
      targetSlideId: SLIDE_ID,
      status: 'error',
      recoveryState: 'confirmed_failure',
      errors: ['Diagnostic rejected'],
      onRetry: (id) => retried.push(id),
      onDismiss: (id) => dismissed.push(id),
    }],
  }))
  root1.flush()

  const cards1 = hostNodes(root1.tree).filter((n) => n.props?.['data-studio-thumbnail-card'])
  assert.equal(cards1.length, 3, 'all 3 original fixture slides stay visible (deck count constant)')
  const bar1 = hostNodes(cards1[1]).find((n) => n.props?.['data-refine-recovery-bar'] === 'true')
  assert.ok(bar1, 'slide 2 renders refine recovery bar beside Refine failed badge')
  assert.ok(textOf(bar1).includes('Refine failed'), 'Refine failed badge present in bar')
  const retryBtn = hostNodes(bar1).find((n) => n.props?.['data-refine-recovery-action'] === 'retry')
  const dismissBtn = hostNodes(bar1).find((n) => n.props?.['data-refine-recovery-action'] === 'dismiss')
  const checkBtn1 = hostNodes(bar1).find((n) => n.props?.['data-refine-recovery-action'] === 'check-again')
  assert.ok(retryBtn && textOf(retryBtn).trim() === 'Try again', 'confirmed failure shows exact "Try again" button')
  assert.ok(dismissBtn && textOf(dismissBtn).trim() === 'Dismiss', 'confirmed failure shows exact "Dismiss" button')
  assert.equal(checkBtn1, undefined, 'confirmed failure must NOT show Check again')
  retryBtn.props.onClick({ stopPropagation() {} })
  dismissBtn.props.onClick({ stopPropagation() {} })
  assert.deepEqual(retried, ['ref-lt09'])
  assert.deepEqual(dismissed, ['ref-lt09'])
  root1.unmount()

  // Unknown / missing status on slide 2 -> Check again & Dismiss ONLY, ZERO Try again!
  const root2 = new Root()
  root2.setElement(React.createElement(Strip, {
    slides,
    currentSlide: 2,
    onSlideClick() {},
    totalSlides: 3,
    composeJobs: [{
      jobId: 'ref-unk',
      kind: 'refine',
      targetIndex: 1,
      targetLayoutIndex: 1,
      targetSlideId: SLIDE_ID,
      status: 'error',
      recoveryState: 'unknown',
      errors: ['Lost track of this slide.'],
      onCheckAgain: (id) => checked.push(id),
      onDismiss: (id) => dismissed.push(id),
    }],
  }))
  root2.flush()

  const cards2 = hostNodes(root2.tree).filter((n) => n.props?.['data-studio-thumbnail-card'])
  const bar2 = hostNodes(cards2[1]).find((n) => n.props?.['data-refine-recovery-bar'] === 'true')
  assert.ok(bar2, 'unknown refine renders recovery bar beside failed badge')
  assert.equal(hostNodes(bar2).find((n) => n.props?.['data-refine-recovery-action'] === 'retry'), undefined, 'unknown status MUST NOT show Try again')
  const checkBtn2 = hostNodes(bar2).find((n) => n.props?.['data-refine-recovery-action'] === 'check-again')
  const dismissBtn2 = hostNodes(bar2).find((n) => n.props?.['data-refine-recovery-action'] === 'dismiss')
  assert.ok(checkBtn2 && textOf(checkBtn2).trim() === 'Check again', 'unknown status shows exact "Check again"')
  assert.ok(dismissBtn2 && textOf(dismissBtn2).trim() === 'Dismiss', 'unknown status shows exact "Dismiss"')
  checkBtn2.props.onClick({ stopPropagation() {} })
  assert.deepEqual(checked, ['ref-unk'])
  root2.unmount()

  // Reordered slides: job with targetSlideId=SLIDE_ID attaches to slide 3 (where SLIDE_ID moved), NEVER stale index 1!
  const reordered = [
    { slideNumber: 1, slideId: 'slide-1', title: 'Overview' },
    { slideNumber: 2, slideId: 'slide-3', title: 'Summary' },
    { slideNumber: 3, slideId: SLIDE_ID, title: 'Q3 Forecast' },
  ]
  const root3 = new Root()
  root3.setElement(React.createElement(Strip, {
    slides: reordered,
    currentSlide: 1,
    onSlideClick() {},
    totalSlides: 3,
    composeJobs: [{
      jobId: 'ref-moved',
      kind: 'refine',
      targetIndex: 1,
      targetLayoutIndex: 1,
      targetSlideId: SLIDE_ID,
      status: 'error',
      recoveryState: 'confirmed_failure',
      onRetry: () => {},
      onDismiss: () => {},
    }],
  }))
  root3.flush()
  const cards3 = hostNodes(root3.tree).filter((n) => n.props?.['data-studio-thumbnail-card'])
  assert.equal(hostNodes(cards3[1]).find((n) => n.props?.['data-refine-recovery-bar'] === 'true'), undefined, 'stale index 1 must NOT get refine recovery bar after reorder')
  assert.ok(hostNodes(cards3[2]).find((n) => n.props?.['data-refine-recovery-bar'] === 'true'), 'moved targetSlideId gets refine recovery bar')
  root3.unmount()
})

// ============================================================================
// 5. CA2-2427 / CA2-2565 OFF parity & exact strip recovery to 35e150a7
// ============================================================================
console.log('5. CA2-2427 / CA2-2565 OFF parity & studio-068-refine-status-strip.mjs recovery to 35e150a7')

await check('CA2-2427 OFF parity across all nonliteral flag values (even with FAILSAFE ON): refine excluded, cached refine records dropped, strip renders 0 recovery bars', () => {
  const slides = [{ slideNumber: 1, slideId: SLIDE_ID, title: 'Slide 1' }]
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', [FAILSAFE_FLAG]: 'true', ...(val === undefined ? {} : { [FLAG]: val }) }
    const lib = loadLib(env)
    assert.equal(lib.STUDIO_REFINE_RECOVERY_ENABLED, false, `OFF (${String(val)}): STUDIO_REFINE_RECOVERY_ENABLED must be false`)

    // decorateComposeJobCard returns refine card untouched
    const refineCard = { jobId: 'r1', kind: 'refine', status: 'error', onRetry: () => {} }
    assert.equal(lib.decorateComposeJobCard(refineCard, { errors: ['err'], recovery_state: 'confirmed_failure' }, { enabled: true, onDismiss: () => {} }), refineCard, `OFF (${String(val)}): refine card untouched`)

    // readComposeJobRecords drops cached refine records when OFF
    const storage = new MemStorage()
    const key = lib.composeJobFailsafeKey(SESSION, DECK)
    storage.setItem(key, JSON.stringify([
      { v: 1, job_id: 'r-cached', kind: 'refine', target_slide_id: SLIDE_ID, status: 'error', title: 'R', accepted_at: 1, target_layout_index: 0, target_visual_index: 0, target_presentation_id: DECK, request: { session_id: SESSION, presentation_id: DECK, slide_id: SLIDE_ID } },
      { v: 1, job_id: 'c-cached', status: 'error', title: 'C', accepted_at: 2, target_layout_index: 0, target_visual_index: 0, target_presentation_id: DECK, request: { session_id: SESSION } },
    ]))
    const recs = lib.readComposeJobRecords(storage, key)
    assert.deepEqual(Array.from(recs, (r) => r.job_id), ['c-cached'], `OFF (${String(val)}): cached refine records discarded, compose retained`)

    // SlideThumbnailStrip renders ZERO refine recovery bars when OFF
    const Strip = loadStrip(env)
    const root = new Root()
    root.setElement(React.createElement(Strip, {
      slides,
      currentSlide: 1,
      onSlideClick() {},
      totalSlides: 1,
      composeJobs: [{ jobId: 'r1', kind: 'refine', targetIndex: 0, targetSlideId: SLIDE_ID, status: 'error', recoveryState: 'confirmed_failure', onRetry: () => {}, onDismiss: () => {} }],
    }))
    root.flush()
    assert.equal(hostNodes(root.tree).filter((n) => n.props?.['data-refine-recovery-bar'] === 'true').length, 0, `OFF (${String(val)}): zero refine recovery bars`)
    root.unmount()
  }
})

await check('strict NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED === "true" gate & studio-068-refine-status-strip.mjs recovers 35e150a7 byte-for-byte with drift/dup RED', async () => {
  for (const rel of [LIB_PATH, STRIP_PATH]) {
    const src = readFile(rel)
    assert.ok(
      src.includes("process.env.NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED === 'true'")
      || src.includes('process.env.NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED === "true"'),
      `${rel} must gate Piece 068 behind strict NEXT_PUBLIC_STUDIO_REFINE_RECOVERY_ENABLED === 'true'`,
    )
  }

  const strip068 = await import('./studio-068-refine-status-strip.mjs')
  const { stripCostAlerts080Later } = await import('./studio-080-cost-alerts-strip.mjs')
  const { stripErrorPage079Later } = await import('./studio-079-error-page-strip.mjs')
  const { stripDraftWhileBusy078Later } = await import('./studio-078-draft-while-busy-strip.mjs')
  const { stripNoCheckout077Later } = await import('./studio-077-no-checkout-strip.mjs')
  const { stripJobEnd069Later } = await import('./studio-069-job-end-strip.mjs')
  const { stripOutlineDetail072Later } = await import('./studio-072-outline-detail-strip.mjs')
  assert.equal(typeof strip068.stripRefineStatus068, 'function')
  assert.equal(typeof strip068.stripRefineStatus068Later, 'function')

  for (const rel of [LIB_PATH, HOOK_PATH, PAGE_PATH, STRIP_PATH]) {
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = stripJobEnd069Later(rel, stripOutlineDetail072Later(rel, stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel)))))))
    const peeled = strip068.stripRefineStatus068(rel, cur)
    assert.equal(peeled, baseText, `stripRefineStatus068(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => strip068.stripRefineStatus068(rel, peeled), { code: 'ERR_ASSERTION' }, `strict 2nd pass on ${rel} must fail`)
    assert.equal(strip068.stripRefineStatus068Later(rel, cur), baseText, `stripRefineStatus068Later(${rel}) recovers base`)
    assert.equal(strip068.stripRefineStatus068Later(rel, baseText), baseText, `stripRefineStatus068Later(${rel}) idempotent on base`)
    const sentinel = '\n// unrelated-068-sentinel\n'
    assert.equal(strip068.stripRefineStatus068Later(rel, cur + sentinel), baseText + sentinel, `preserves unrelated edits on ${rel}`)

    const [firstAfter] = strip068.REFINE_STATUS_068_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT068*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip068.stripRefineStatus068(rel, drifted), { code: 'ERR_ASSERTION' }, `strict drift on ${rel} must fail`)
    assert.throws(() => strip068.stripRefineStatus068Later(rel, drifted), { code: 'ERR_ASSERTION' }, `later drift on ${rel} must fail`)
    assert.throws(() => strip068.stripRefineStatus068Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `doubled hunk on ${rel} must fail`)
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
