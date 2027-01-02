#!/usr/bin/env node
/**
 * Step 4 — Two Pop-ups (CA2-2595 §E) offline proof suite.
 * Switch: NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED === "true" (OFF default).
 *
 * Proves:
 *   1. Strict === "true" OFF default (11 non-literal values OFF, exact "true" ON).
 *   2. Exact existing safe sentences (ZERO new PK copy):
 *      - "Slide failed"  -> COMPOSE_JOB_GENERIC_MESSAGE ("This slide couldn't be built. Retry to try again.")
 *      - "Refine failed" -> "Slide refinement failed."
 *   3. Raw service error text (e.g. refused factual chart / internal trace / stage name) NEVER appears
 *      in either toast description when ON (in BOTH live WS onSlideComposeError AND durable recovery paths),
 *      and IS sent to console.error ONLY.
 *   4. CA2-2427 OFF parity: when OFF, exact existing descriptions (errors[0] / Failed during <stage> /
 *      existing fallback) are shown with ZERO extra console.error calls.
 *   5. Real app/builder/page.tsx wiring on ALL 4 Slide/Refine failed toast sites (2 durable recovery + 2 live WS)
 *      + exact strip recovery to base 95626feb byte-for-byte + drift/duplication RED.
 *
 * Pure offline Node test: zero Chrome/Playwright/DB/network/paid calls.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')
const FLAG = 'NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED'
const BASE_COMMIT = '95626feba56a5980d5f42712fac6dc0c63d5e3b2'
const NONLITERAL = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ', 'yes', 'on']
const cleanGitEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
const same = (actual, expected, msg) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, msg)

let passed = 0
let failed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(`       ${err?.stack || err}`)
  }
}

function readRepo(rel) {
  return fs.readFileSync(path.join(repoRoot, rel), 'utf8')
}

function gitShow(rev, rel) {
  return execFileSync('git', ['show', `${rev}:${rel}`], {
    cwd: repoRoot,
    env: cleanGitEnv,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

function loadTs(rel, env = {}) {
  const src = readRepo(rel)
  const out = ts.transpileModule(src, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `${rel} transpile error: ${errs.map((e) => e.messageText).join('; ')}`)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { ...process, env: { ...env } },
    console,
  }
  vm.runInNewContext(out.outputText, sandbox, { filename: rel })
  return mod.exports
}

console.log('Two Pop-ups (CA2-2595 §E) offline proof suite (NEXT_PUBLIC_STUDIO_SAFE_SLIDE_ERROR_TOAST_ENABLED)')

await check('1. Switch strictness (exact "true", default OFF) and exact existing safe copy matching COMPOSE_JOB_GENERIC_MESSAGE', async () => {
  const failsafeSrc = readRepo('lib/studio-compose-job-failsafe.ts')
  assert.ok(failsafeSrc.includes(`COMPOSE_JOB_GENERIC_MESSAGE = "This slide couldn't be built. Retry to try again."`))

  for (const val of NONLITERAL) {
    const mod = loadTs('lib/studio-safe-slide-error-toast.ts', val === undefined ? {} : { [FLAG]: val })
    assert.equal(mod.isStudioSafeSlideErrorToastEnabled(), false, `nonliteral ${String(val)} must be OFF`)
  }
  const onMod = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'true' })
  assert.equal(onMod.isStudioSafeSlideErrorToastEnabled(), true, 'exact "true" must be ON')
  assert.equal(onMod.SAFE_SLIDE_FAILED_DESCRIPTION, "This slide couldn't be built. Retry to try again.")
  assert.equal(onMod.SAFE_REFINE_FAILED_DESCRIPTION, 'Slide refinement failed.')
})

await check('2. ON: Slide failed & Refine failed show ONLY existing safe sentences and log raw internal error to console.error ONLY (WS + recovery)', async () => {
  const mod = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'true' })
  const rawInternalErrors = [
    'CHART_REFUSED_NO_FIGURES: planner refused factual chart without source numbers (stage=chart_validator)',
    'Upstream HTTP 502 from internal-slide-builder.railway.internal:8535: RuntimeError traceback line 412',
    'ValueError: schema validation failed for slot_id=hero_chart_2',
  ]

  for (const raw of rawInternalErrors) {
    for (const source of ['ws', 'recovery']) {
      // Slide failed
      const slideLogs = []
      const slideToast = mod.resolveSlideComposeErrorToast({
        kind: 'slide',
        rawError: raw,
        stage: 'chart_validator',
        source,
        jobId: 'job-slide-1',
        logError: (...args) => slideLogs.push(args),
      })
      assert.equal(slideToast.title, 'Slide failed')
      assert.equal(slideToast.description, "This slide couldn't be built. Retry to try again.")
      assert.equal(slideToast.description.includes(raw), false, 'raw error must NEVER appear in Slide failed toast')
      assert.equal(slideToast.description.includes('chart_validator'), false, 'internal stage must NEVER appear in Slide failed toast')
      assert.equal(slideLogs.length, 1, 'raw error must be logged once to console.error')
      assert.ok(JSON.stringify(slideLogs[0]).includes(raw), 'console.error must receive raw error text')

      // Refine failed
      const refineLogs = []
      const refineToast = mod.resolveSlideComposeErrorToast({
        kind: 'refine',
        rawError: raw,
        stage: 'refine_validator',
        source,
        jobId: 'job-refine-1',
        logError: (...args) => refineLogs.push(args),
      })
      assert.equal(refineToast.title, 'Refine failed')
      assert.equal(refineToast.description, 'Slide refinement failed.')
      assert.equal(refineToast.description.includes(raw), false, 'raw error must NEVER appear in Refine failed toast')
      assert.equal(refineToast.description.includes('refine_validator'), false, 'internal stage must NEVER appear in Refine failed toast')
      assert.equal(refineLogs.length, 1, 'raw refine error must be logged once to console.error')
      assert.ok(JSON.stringify(refineLogs[0]).includes(raw), 'console.error must receive raw refine error text')
    }
  }
})

await check('3. OFF parity (CA2-2427): preserves exact existing toast descriptions and logs 0 extra console.error calls', async () => {
  const mod = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'false' })
  const logs = []
  const logError = (...args) => logs.push(args)

  // WS with errors[0]
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: 'Raw refine err', stage: 'render', source: 'ws', logError }))),
    { title: 'Refine failed', description: 'Raw refine err' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: 'Raw slide err', stage: 'render', source: 'ws', logError }))),
    { title: 'Slide failed', description: 'Raw slide err' },
  )
  // WS without errors[0], with stage
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: undefined, stage: 'render', source: 'ws', logError }))),
    { title: 'Refine failed', description: 'Failed during render.' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: undefined, stage: 'render', source: 'ws', logError }))),
    { title: 'Slide failed', description: 'Failed during render.' },
  )
  // WS without errors[0] or stage
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: undefined, stage: undefined, source: 'ws', logError }))),
    { title: 'Refine failed', description: 'Slide refinement failed.' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: undefined, stage: undefined, source: 'ws', logError }))),
    { title: 'Slide failed', description: 'Slide Composer failed.' },
  )
  // Recovery
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'refine', rawError: 'Recovered err', source: 'recovery', logError }))),
    { title: 'Refine failed', description: 'Recovered err' },
  )
  assert.deepEqual(
    JSON.parse(JSON.stringify(mod.resolveSlideComposeErrorToast({ kind: 'slide', rawError: 'Recovered slide err', source: 'recovery', logError }))),
    { title: 'Slide failed', description: 'Recovered slide err' },
  )
  assert.equal(logs.length, 0, 'OFF mode must make 0 extra console.error calls')
})

await check('4. Real app/builder/page.tsx routes ALL 4 Slide/Refine failed toast sites through resolveSlideComposeErrorToast with zero leaked errors[0]', async () => {
  const pageSrc = readRepo('app/builder/page.tsx')
  assert.ok(pageSrc.includes("from '@/lib/studio-safe-slide-error-toast'") || pageSrc.includes('from "@/lib/studio-safe-slide-error-toast"'), 'page.tsx must import resolveSlideComposeErrorToast')
  const callCount = (pageSrc.match(/resolveSlideComposeErrorToast\(/g) ?? []).length
  assert.equal(callCount, 4, 'page.tsx must route all 4 Slide/Refine failed toast sites (2 recovery + 2 live WS) through resolveSlideComposeErrorToast')
  assert.ok(pageSrc.includes('intakeSlideComposeFailure('), 'page.tsx must normalize failed jobs at intake')
  assert.ok(pageSrc.includes('normalizeRestoredSlideComposeErrors('), 'page.tsx must normalize restored/pending error jobs without re-logging')
  assert.ok(pageSrc.includes('sanitizeSlideComposeJobsRecord('), 'page.tsx must sanitize failsafe setJobs restore/error writes')
  assert.ok(pageSrc.includes('sanitizeSlideComposeRetryFailure('), 'page.tsx must guard Retry failed while preserving submit-time limit/access refusals')
  assert.equal(pageSrc.includes("title: 'Refine failed'"), false, 'No unguarded hardcoded Refine failed toast may remain in page.tsx')
  assert.equal(pageSrc.includes("title: 'Slide failed'"), false, 'No unguarded hardcoded Slide failed toast may remain in page.tsx')
})

await check('6. R2 Intake + restore + cancelled + missing card + Retry failed (limit/access preserved) + 300-char console cap on REAL app/builder/page.tsx handlers', async () => {
  const MARKER_1 = 'FAKE_SERVICE_MARKER_ALPHA_991'
  const MARKER_2 = 'FAKE_SERVICE_MARKER_BETA_882'
  const STAGE = 'secret_chart_validator_stage_77'
  const LONG_RAW_1 = `${MARKER_1}:${'X'.repeat(360)}:TAIL_BEYOND_300_SHOULD_TRUNCATE`

  const pageSrc = readRepo('app/builder/page.tsx')
  const extractBalanced = (src, anchor, openCh, closeCh) => {
    const start = src.indexOf(anchor)
    assert.notEqual(start, -1, `Could not find ${anchor}`)
    const openIdx = src.indexOf(openCh, start)
    let depth = 0
    let inStr = null
    let inLine = false
    let inBlock = false
    for (let i = openIdx; i < src.length; i++) {
      const ch = src[i]
      const next = src[i + 1]
      if (inLine) { if (ch === '\n') inLine = false; continue }
      if (inBlock) { if (ch === '*' && next === '/') { inBlock = false; i++ } continue }
      if (inStr) { if (ch === '\\') { i++; continue } if (ch === inStr) inStr = null; continue }
      if (ch === '/' && next === '/') { inLine = true; i++; continue }
      if (ch === '/' && next === '*') { inBlock = true; i++; continue }
      if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue }
      if (ch === openCh) depth++
      else if (ch === closeCh) { depth--; if (depth === 0) return src.slice(start, i + 1) }
    }
    throw new Error(`Unbalanced ${anchor}`)
  }

  const recoveryBlock = extractBalanced(pageSrc, "if (recovered.status === 'error' || recovered.status === 'cancelled')", '{', '}')
  const wsFailedBlock = extractBalanced(pageSrc, 'onSlideComposeFailed: (message: SlideComposeFailed) => {', '{', '}')
  const retryHandlerSrc = extractBalanced(pageSrc, 'const handleRetrySlideCompose = useCallback(', '(', ')')
  const failsafeCallSrc = extractBalanced(pageSrc, 'const composeFailsafe = useStudioComposeJobFailsafe(', '(', ')')
  const thumbJobsSrc = extractBalanced(pageSrc, 'const slideComposeThumbnailJobs = useMemo<SlideComposeThumbnailJob[]>(', '(', ')')

  const makeRealBuilderIntakeHarness = (flagVal, { fetchImpl } = {}) => {
    const helper = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: flagVal })
    const logs = []
    const toasts = []
    const panelEvents = []
    const addSlideFailures = []
    const state = {
      jobs: {},
      failsafeOpts: null,
    }
    const jobsRef = { current: state.jobs }
    const setSlideComposeJobs = (updater) => {
      state.jobs = typeof updater === 'function' ? updater(state.jobs) : updater
      jobsRef.current = state.jobs
    }
    const wrapperTs = `
      const useCallback = (fn) => fn;
      const useMemo = (fn) => fn;
      function runRecovery(recovered, jobId) {
        ${recoveryBlock}
      }
      const onSlideComposeFailed = ${wsFailedBlock.replace(/^onSlideComposeFailed:\s*/, '')};
      ${retryHandlerSrc}
      ${failsafeCallSrc}
      const computeThumbJobs = ${thumbJobsSrc.replace(/^const slideComposeThumbnailJobs = /, '')};
      module.exports = { runRecovery, onSlideComposeFailed, handleRetrySlideCompose, composeFailsafe, computeThumbJobs };
    `
    const out = ts.transpileModule(wrapperTs, {
      fileName: 'builder-186-real-handlers.tsx',
      reportDiagnostics: true,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    })
    const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errs.length, 0, `transpile error: ${errs.map((e) => e.messageText).join('; ')}`)
    const mod = { exports: {} }
    const fakeConsole = {
      error: (...args) => logs.push(args),
      warn: () => {},
      log: () => {},
    }
    const sandbox = {
      module: mod,
      exports: mod.exports,
      process: { env: { [FLAG]: flagVal, NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED: 'true' } },
      console: fakeConsole,
      crypto: { randomUUID: () => 'retry-job-2' },
      setTimeout: () => 1,
      clearTimeout: () => {},
      Object,
      Array,
      Boolean,
      String,
      Number,
      Math,
      Error,
      JSON,
      ...helper,
      intakeSlideComposeFailure: (inp) => helper.intakeSlideComposeFailure({ ...inp, logError: (...a) => logs.push(a) }),
      resolveSlideComposeErrorToast: (inp) => helper.resolveSlideComposeErrorToast({ ...inp, logError: (...a) => logs.push(a) }),
      sanitizeSlideComposeFailsafeMessage: (inp) => helper.sanitizeSlideComposeFailsafeMessage({ ...inp, logError: (...a) => logs.push(a) }),
      sanitizeSlideComposeRetryFailure: (inp) => helper.sanitizeSlideComposeRetryFailure({ ...inp, logError: (...a) => logs.push(a) }),
      get slideComposeJobs() { return state.jobs },
      slideComposeJobsRef: jobsRef,
      setSlideComposeJobs,
      studioShell: false,
      presentationId: 'pres-1',
      effectivePresentationId: 'pres-1',
      currentSessionId: 'sess-1',
      wsSessionId: 'sess-1',
      studioSlideComposeOwnerKey: 'owner-1',
      STUDIO_COMPOSE_JOB_FAILSAFE_ENABLED: true,
      COMPOSE_JOB_FAILSAFE_TOAST_TITLE: "Slide didn't finish",
      SLIDE_COMPOSE_WATCHDOG_MS: 300_000,
      addSlideV2Generated: {},
      rememberAddSlideV2Failed: (_store, jobId, msg) => addSlideFailures.push({ jobId, msg }),
      setSlideComposePanelEvent: (ev) => panelEvents.push(ev),
      toast: (t) => toasts.push(t),
      clearSlideComposePoller: () => {},
      clearSlideComposeWatchdog: () => {},
      startSlideComposePoller: () => {},
      startStudioSlideComposeWatchdog: () => {},
      triggerCoalescedSlideComposeReload: () => {},
      confirmSlideComposeJobAfterRefresh: async () => false,
      queueComposeSelectionRestore: () => {},
      captureStudioSlideComposeOwner: () => () => true,
      captureStudioSlideComposeSessionOwner: () => () => true,
      isPresentationCallbackCurrent: () => true,
      isBuildMutatingRef: { current: false },
      questionSubmissionScopeRef: { current: { sessionId: 'sess-1' } },
      studioSlideComposeOwnerRef: { current: { sessionId: 'sess-1', presentationId: 'pres-1' } },
      slideComposeWatchdogsRef: { current: {} },
      slideComposerPresentationRef: { current: { slideCount: 3, presentationId: 'pres-1' } },
      pendingComposePlaceholdersRef: { current: new Map() },
      composeViewerApiRef: { current: { refineOverlayClear: async () => {}, composePlaceholderFail: async () => {}, composePlaceholderAdd: async () => {} } },
      currentSlideIndexRef: { current: 0 },
      handleSelectPendingSlideCompose: () => {},
      useStudioComposeJobFailsafe: (opts) => {
        state.failsafeOpts = opts
        return { decorate: (card) => card, dismiss: () => {} }
      },
      fetch: fetchImpl ?? (async () => { throw new Error('unexpected fetch') }),
    }
    vm.runInNewContext(out.outputText, sandbox, { filename: 'builder-186-real-handlers.tsx' })
    return { h: mod.exports, state, setSlideComposeJobs, logs, toasts, panelEvents, addSlideFailures }
  }

  // ON: Test WS compose (live card), WS compose (missing card!), WS refine, recovery error & cancelled, storage restore, failsafe onFailed, and Retry failed (502 vs 429/403)!
  {
    const env = makeRealBuilderIntakeHarness('true')
    const baseJob = (id, kind = 'compose') => ({
      job_id: id,
      kind,
      target_visual_index: 1,
      target_layout_index: 1,
      target_slide_id: kind === 'refine' ? 'slide-1' : null,
      status: 'building',
      title: 'Revenue Slide',
      request: { session_id: 'sess-1', presentation_id: 'pres-1' },
      target_presentation_id: 'pres-1',
    })

    // 1. Live WS compose WITH live card (2 raw errors, 1st > 300 chars, + raw stage)
    env.setSlideComposeJobs({ 'ws-c1': baseJob('ws-c1', 'compose') })
    env.h.onSlideComposeFailed({ payload: { job_id: 'ws-c1', kind: 'compose', stage: STAGE, errors: [LONG_RAW_1, MARKER_2] } })
    assert.equal(env.logs.length, 1, 'WS compose logs raw error ONCE')
    assert.equal(env.logs[0][1].jobId, 'ws-c1')
    assert.equal(env.logs[0][1].stage, STAGE)
    assert.equal(env.logs[0][1].error.length, 300, 'console error MUST be capped at 300 chars')
    assert.equal(env.logs[0][1].error.includes(MARKER_1), true)
    assert.equal(env.logs[0][1].error.includes('TAIL_BEYOND_300'), false)
    same(env.state.jobs['ws-c1'].errors, ["This slide couldn't be built. Retry to try again."])
    assert.equal(env.toasts.at(-1).title, 'Slide failed')
    assert.equal(env.toasts.at(-1).description, "This slide couldn't be built. Retry to try again.")
    assert.equal(env.panelEvents.at(-1).message, "This slide couldn't be built. Retry to try again.")

    // 2. Live WS compose WITH MISSING CARD (!failedJob) -> title ALONE, NO "Retry to try again."!
    env.h.onSlideComposeFailed({ payload: { job_id: 'ws-missing', kind: 'compose', stage: STAGE, errors: [MARKER_1, MARKER_2] } })
    assert.equal(env.logs.length, 2)
    assert.equal(env.toasts.at(-1).title, 'Slide failed')
    assert.equal(env.toasts.at(-1).description, undefined, 'Missing card MUST show title alone (no Retry suggestion)')

    // 3. Live WS refine (2 raw errors + stage) -> safe refine sentence in toast, panel, AND Add Slide store!
    env.setSlideComposeJobs({ ...env.state.jobs, 'ws-r1': baseJob('ws-r1', 'refine') })
    env.h.onSlideComposeFailed({ payload: { job_id: 'ws-r1', kind: 'refine', stage: STAGE, errors: [MARKER_1, MARKER_2] } })
    assert.equal(env.logs.length, 3)
    assert.equal(env.toasts.at(-1).title, 'Refine failed')
    assert.equal(env.toasts.at(-1).description, 'Slide refinement failed.')
    assert.equal(env.panelEvents.at(-1).message, 'Slide refinement failed.')
    assert.equal(env.addSlideFailures.at(-1).msg, 'Slide refinement failed.')

    // 4. Durable recovery: error (with live card) AND cancelled (title alone, NO Retry suggestion!)
    env.setSlideComposeJobs({ ...env.state.jobs, 'rec-e1': baseJob('rec-e1', 'compose'), 'rec-can': baseJob('rec-can', 'compose') })
    env.h.runRecovery({ job_id: 'rec-e1', kind: 'compose', status: 'error', errors: [MARKER_1, MARKER_2] }, 'rec-e1')
    assert.equal(env.logs.length, 4)
    same(env.state.jobs['rec-e1'].errors, ["This slide couldn't be built. Retry to try again."])
    assert.equal(env.toasts.at(-1).description, "This slide couldn't be built. Retry to try again.")

    env.h.runRecovery({ job_id: 'rec-can', kind: 'compose', status: 'cancelled', errors: [MARKER_1, MARKER_2] }, 'rec-can')
    assert.equal(env.logs.length, 5)
    same(env.state.jobs['rec-can'].errors, [], 'Cancelled job must NOT store raw errors or Retry copy')
    assert.equal(env.toasts.at(-1).title, 'Slide failed')
    assert.equal(env.toasts.at(-1).description, undefined, 'Cancelled job toast MUST show title alone (no Retry suggestion)')

    // 5. Storage restore through failsafe setJobs & slideComposeThumbnailJobs -> normalizes old raw records with ZERO extra console logs!
    const logsBeforeRestore = env.logs.length
    env.state.failsafeOpts.setJobs((prev) => ({
      ...prev,
      'restored-old': { ...baseJob('restored-old', 'compose'), status: 'error', errors: [MARKER_1, MARKER_2] },
      'restored-refine': { ...baseJob('restored-refine', 'refine'), status: 'error', errors: [MARKER_1, MARKER_2] },
    }))
    const thumbJobs = env.h.computeThumbJobs()
    assert.equal(env.logs.length, logsBeforeRestore, 'Storage restore & thumbnail computation MUST NOT log again')
    const restoredCompose = thumbJobs.find((j) => j.jobId === 'restored-old')
    const restoredRefine = thumbJobs.find((j) => j.jobId === 'restored-refine')
    same(restoredCompose.errors, ["This slide couldn't be built. Retry to try again."])
    same(restoredRefine.errors, ['Slide refinement failed.'])

    // 6. Failsafe onFailed: raw error logged once & sanitized; known failsafe timeout message kept untouched with 0 logs
    env.state.failsafeOpts.onFailed(baseJob('fs-1', 'compose'), `${MARKER_1} raw failsafe err`)
    assert.equal(env.logs.length, logsBeforeRestore + 1)
    assert.equal(env.toasts.at(-1).description, "This slide couldn't be built. Retry to try again.")
    const timeoutMsg = "This slide is taking much longer than expected. It may still show up; if it doesn't, retry it."
    env.state.failsafeOpts.onFailed(baseJob('fs-2', 'compose'), timeoutMsg)
    assert.equal(env.logs.length, logsBeforeRestore + 1, 'Known safe failsafe timeout message must NOT log error')
    assert.equal(env.toasts.at(-1).description, timeoutMsg)

    // 7. Assert ZERO markers or stage leaked anywhere across ALL user-visible outputs!
    const visibleDump = JSON.stringify({ toasts: env.toasts, panelEvents: env.panelEvents, addSlideFailures: env.addSlideFailures, jobs: env.state.jobs, thumbJobs })
    for (const secret of [MARKER_1, MARKER_2, STAGE]) {
      assert.equal(visibleDump.includes(secret), false, `ON user-visible state must NEVER contain ${secret}`)
    }
  }

  // ON: handleRetrySlideCompose — 502 raw service error sanitized, while 429 limit & 403 access refusals stay UNCHANGED!
  {
    const env502 = makeRealBuilderIntakeHarness('true', {
      fetchImpl: async () => ({ ok: false, status: 502, json: async () => ({ stage: STAGE, errors: [MARKER_1, MARKER_2] }) }),
    })
    env502.setSlideComposeJobs({
      'j-old': { job_id: 'j-old', kind: 'compose', target_visual_index: 0, target_layout_index: 0, status: 'error', title: 'S', request: { session_id: 'sess-1' }, target_presentation_id: 'pres-1', errors: ['old'] },
    })
    await env502.h.handleRetrySlideCompose('j-old')
    assert.equal(env502.logs.length, 1, '502 retry logs raw error once')
    assert.equal(env502.toasts.at(-1).title, 'Retry failed')
    assert.equal(env502.toasts.at(-1).description, "This slide couldn't be built. Retry to try again.")
    assert.equal(JSON.stringify(env502.state.jobs).includes(MARKER_1), false)

    for (const [status, refusalMsg] of [
      [429, 'Monthly limit reached. Top up to continue.'],
      [403, 'Account pending approval'],
    ]) {
      const envRef = makeRealBuilderIntakeHarness('true', {
        fetchImpl: async () => ({ ok: false, status, json: async () => ({ error: refusalMsg }) }),
      })
      envRef.setSlideComposeJobs({
        'j-old': { job_id: 'j-old', kind: 'compose', target_visual_index: 0, target_layout_index: 0, status: 'error', title: 'S', request: { session_id: 'sess-1' }, target_presentation_id: 'pres-1', errors: ['old'] },
      })
      await envRef.h.handleRetrySlideCompose('j-old')
      assert.equal(envRef.logs.length, 0, `Submit-time ${status} refusal must not log as internal error`)
      assert.equal(envRef.toasts.at(-1).description, refusalMsg, `Submit-time ${status} refusal MUST remain unchanged in toast`)
      const thumbs = envRef.h.computeThumbJobs()
      same(thumbs[0].errors, [refusalMsg], `Submit-time ${status} refusal MUST remain unchanged on card`)
    }
  }

  // OFF parity: preserves raw errors & Failed during <stage>. with 0 console.error calls
  {
    const off = makeRealBuilderIntakeHarness('false')
    off.setSlideComposeJobs({
      'ws-off': { job_id: 'ws-off', kind: 'compose', target_visual_index: 0, target_layout_index: 0, status: 'building', title: 'S', request: { session_id: 'sess-1' }, target_presentation_id: 'pres-1' },
    })
    off.h.onSlideComposeFailed({ payload: { job_id: 'ws-off', kind: 'compose', stage: STAGE, errors: [MARKER_1, MARKER_2] } })
    assert.equal(off.logs.length, 0, 'OFF must make 0 extra console.error calls')
    assert.equal(off.toasts.at(-1).description, MARKER_1)
    same(off.state.jobs['ws-off'].errors, [MARKER_1, MARKER_2])
  }
})

await check('7. Mounted REAL V4 SlideThumbnailStrip (hover tooltip title + opened compose & refine ThumbnailFailureDetails dialogs) hides markers & stage across WS, restored, and cancelled jobs with 0 render logs', async () => {
  const MARKER_1 = 'STRIP_MARKER_ONE_551'
  const MARKER_2 = 'STRIP_MARKER_TWO_662'
  const STAGE = 'strip_raw_stage_333'
  const renderLogs = []
  const iconProxy = new Proxy({}, {
    get: (_t, prop) => (prop === '__esModule' ? true : (props) => React.createElement('svg', { 'data-icon': String(prop), ...props })),
  })
  const cache = new Map()
  const stubs = {
    'lucide-react': iconProxy,
    '@/lib/utils': { cn: (...xs) => xs.filter(Boolean).join(' ') },
    '@radix-ui/react-tooltip': { Portal: ({ children }) => React.createElement(React.Fragment, null, children) },
    '@/components/ui/tooltip': {
      TooltipProvider: ({ children }) => React.createElement('div', null, children),
      Tooltip: ({ children }) => React.createElement('div', null, children),
      TooltipTrigger: ({ children }) => React.createElement('span', null, children),
      TooltipContent: ({ children }) => React.createElement('span', { 'data-tooltip': 'true' }, children),
    },
    '@/components/ui/dialog': {
      // Mount BOTH trigger AND opened dialog content so we verify hover title AND opened failure dialog text!
      Dialog: ({ children }) => React.createElement('div', { 'data-dialog-open': 'true' }, children),
      DialogTrigger: ({ children }) => React.createElement('span', null, children),
      DialogContent: ({ children, ...p }) => React.createElement('div', p, children),
      DialogHeader: ({ children }) => React.createElement('div', null, children),
      DialogTitle: ({ children }) => React.createElement('h2', null, children),
      DialogDescription: ({ children }) => React.createElement('p', null, children),
    },
    '@/components/ui/context-menu': {
      ContextMenu: ({ children }) => React.createElement('div', null, children),
      ContextMenuTrigger: ({ children }) => React.createElement('div', null, children),
      ContextMenuContent: ({ children }) => React.createElement('div', null, children),
      ContextMenuItem: ({ children }) => React.createElement('div', null, children),
      ContextMenuSeparator: () => null,
      ContextMenuSub: ({ children }) => React.createElement('div', null, children),
      ContextMenuSubTrigger: ({ children }) => React.createElement('div', null, children),
      ContextMenuSubContent: ({ children }) => React.createElement('div', null, children),
    },
    '@/components/ui/dropdown-menu': {
      DropdownMenu: ({ children }) => React.createElement('div', null, children),
      DropdownMenuTrigger: ({ children }) => React.createElement('div', null, children),
      DropdownMenuContent: ({ children }) => React.createElement('div', null, children),
      DropdownMenuItem: ({ children }) => React.createElement('div', null, children),
      DropdownMenuSeparator: () => null,
      DropdownMenuSub: ({ children }) => React.createElement('div', null, children),
      DropdownMenuSubTrigger: ({ children }) => React.createElement('div', null, children),
      DropdownMenuSubContent: ({ children }) => React.createElement('div', null, children),
    },
    './slide-layout-picker': { SLIDE_LAYOUTS: [] },
    './rail-live-preview': { RailLivePreview: () => null },
    './studio-thumbnail-lag-cue': { StudioThumbnailLagCue: () => null },
    './rail-build-placeholder': { RailBuildPlaceholderCard: () => null },
    './studio-rail-add-slide': { RailAddSlideButton: () => null },
    '@/components/builder/studio-template-match-chip': { StudioTemplateMatchChip: () => null },
  }
  const loadV4 = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const out = ts.transpileModule(readRepo(rel), {
      fileName: rel,
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    })
    const localRequire = (spec) => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) {
        const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(rel), spec)
        for (const ext of ['', '.ts', '.tsx']) {
          if (fs.existsSync(path.join(repoRoot, base + ext)) && fs.statSync(path.join(repoRoot, base + ext)).isFile()) {
            return loadV4(base + ext)
          }
        }
      }
      return nodeRequire(spec)
    }
    vm.runInNewContext(out.outputText, {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      process: { env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', [FLAG]: 'true' } },
      console: { error: (...a) => renderLogs.push(a), warn: () => {}, log: () => {} },
      Object, Array, String, Number, Boolean, Math, Date, JSON, Map, Set, RegExp, Error,
    }, { filename: rel })
    return mod.exports
  }

  const helperOn = loadTs('lib/studio-safe-slide-error-toast.ts', { [FLAG]: 'true' })
  const { SlideThumbnailStrip } = loadV4('components/slide-thumbnail-strip.tsx')
  const composeIntake = helperOn.intakeSlideComposeFailure({
    kind: 'compose', rawErrors: [MARKER_1, MARKER_2], stage: STAGE, source: 'ws', jobId: 'j-c', hasLiveCard: true, logError: () => {},
  })
  const cancelledIntake = helperOn.intakeSlideComposeFailure({
    kind: 'compose', rawErrors: [MARKER_1, MARKER_2], stage: STAGE, source: 'recovery', jobId: 'j-can', cancelled: true, hasLiveCard: false, logError: () => {},
  })
  const restoredComposeErrors = helperOn.normalizeRestoredSlideComposeErrors('compose', [MARKER_1, MARKER_2], { enabled: true })
  const restoredRefineErrors = helperOn.normalizeRestoredSlideComposeErrors('refine', [MARKER_1, MARKER_2], { enabled: true })

  const html = renderToStaticMarkup(React.createElement(SlideThumbnailStrip, {
    slides: [{ slideNumber: 1, slideId: 'slide-1', slideIndex: 0, title: 'Existing Slide' }],
    currentSlideIndex: 0,
    onSelectSlide: () => {},
    composeJobs: [
      { jobId: 'j-c', kind: 'compose', targetIndex: 1, targetLayoutIndex: 1, status: 'error', title: 'Failed Compose', errors: composeIntake.displayErrors, onRetry: () => {}, onDismiss: () => {} },
      { jobId: 'j-rest', kind: 'compose', targetIndex: 2, targetLayoutIndex: 2, status: 'error', title: 'Restored Compose', errors: restoredComposeErrors, onRetry: () => {}, onDismiss: () => {} },
      { jobId: 'j-can', kind: 'compose', targetIndex: 3, targetLayoutIndex: 3, status: 'error', title: 'Cancelled Compose', errors: cancelledIntake.displayErrors, onDismiss: () => {} },
      { jobId: 'j-ref', kind: 'refine', targetIndex: 0, targetLayoutIndex: 0, targetSlideId: 'slide-1', status: 'error', title: 'Failed Refine', errors: restoredRefineErrors },
    ],
  }))

  // 0 render console errors!
  assert.equal(renderLogs.length, 0, 'Rendering V4 SlideThumbnailStrip must make 0 console.error calls')
  // Markers and raw stage MUST be completely absent from tooltip titles, aria-labels, captions, and opened failure dialogs!
  for (const secret of [MARKER_1, MARKER_2, STAGE]) {
    assert.equal(html.includes(secret), false, `Mounted V4 SlideThumbnailStrip must NEVER contain ${secret}`)
  }
  // Real safe details, slide, and controls ARE present!
  assert.ok(html.includes('Existing Slide'), 'Real slide remains visible')
  assert.ok(html.includes("This slide couldn&#x27;t be built. Retry to try again.") || html.includes("This slide couldn't be built. Retry to try again."), 'Safe compose failure detail is rendered in tooltip/dialog')
  assert.ok(html.includes('Slide refinement failed.'), 'Safe refine failure detail is rendered in dialog')
  assert.ok(html.includes('Slide Composer failed'), 'Cancelled job without Retry shows safe title fallback without Retry copy')
  assert.ok(html.includes('data-compose-failsafe-action="retry"'), 'Retry action preserved for live failed cards')
  assert.ok(html.includes('data-compose-failsafe-action="dismiss"'), 'Dismiss action preserved')
})

await check('5. studio-popups-safe-slide-error-toast-strip.mjs recovers base byte-for-byte, is idempotent, and catches drift/duplication RED', async () => {
  const stripPopups = await import('./studio-popups-safe-slide-error-toast-strip.mjs')
  const { stripTemplateGuard090Later, TEMPLATE_GUARD_090_BASE_COMMIT } = await import('./studio-090-template-guard-strip.mjs')
  assert.equal(typeof stripPopups.stripSafeSlideErrorToastLater, 'function')
  assert.equal(stripPopups.stripSafeSlideErrorToastLater.stripFirst, true)
  for (const rel of Object.keys(stripPopups.SAFE_SLIDE_ERROR_TOAST_PAIRS)) {
    const baseText = gitShow(TEMPLATE_GUARD_090_BASE_COMMIT, rel)
    const cur = readRepo(rel)
    const peeled = stripPopups.stripSafeSlideErrorToastLater(rel, cur)
    assert.equal(stripTemplateGuard090Later(rel, peeled), baseText, `stripSafeSlideErrorToastLater(${rel}) + 090 strip must recover ${TEMPLATE_GUARD_090_BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(stripPopups.stripSafeSlideErrorToastLater(rel, peeled), peeled, `idempotent on peeled base for ${rel}`)
    const sentinel = '\n// unrelated-popups-sentinel\n'
    assert.equal(stripPopups.stripSafeSlideErrorToastLater(rel, cur + sentinel), peeled + sentinel, `preserves unrelated edit on ${rel}`)
    const [firstAfter] = stripPopups.SAFE_SLIDE_ERROR_TOAST_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT_POPUPS*/${firstAfter.slice(mid)}`)
    assert.throws(() => stripPopups.stripSafeSlideErrorToastLater(rel, drifted), { code: 'ERR_ASSERTION' }, `drift on ${rel} must throw`)
    assert.throws(() => stripPopups.stripSafeSlideErrorToastLater(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `duplicate on ${rel} must throw`)
  }
})

console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
