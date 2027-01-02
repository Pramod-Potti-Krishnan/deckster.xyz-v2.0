// Piece 054 (E06-2, Lock authoring during a build · CA2-2435) — comprehensive 100% offline proof suite.
// Zero Chrome, zero Playwright, zero next build, zero live network calls.
//
// Proves:
//   0. CA2-2427 OFF parity: NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED absent, 'false', or unrecognized
//      with ALL other UAT switches ON => isBuildMutating === false and exact pre-054 (ecdeff44) parity
//      (including Format blocked at outline review and after Stop, Pause, or error; original viewer,
//      keyboard, narration, and VersionHistoryPanelV2 behavior; 100% byte-identical J7 build transcripts).
//   1. app/builder/page.tsx: AST-extracted isBuildMutating state machine (with exact 'true'), entry-close
//      and settled/stop-timeout clear effects, drawer/panel ref guards, displayed-session scoping.
//   2. components/builder/presentation-area.tsx: pass-through & overlay independence.
//   3. components/presentation-viewer.tsx & components/version-history-panel-v2.tsx: buildReadOnly &
//      stoppedUnlock at slide 3 of 6, VersionHistoryPanelV2 real component, exact copy contract.
//   4. CA2-2435 §C Six Independent Row Proofs (with exact 'true', driving real WS + narration hooks,
//      real page.tsx handlers, and real PresentationViewer handlers, EACH proving a real edit is
//      accepted again after unlock):
//      - Row 1: AI slide on manual deck (slide_progress ignored for guard & narration; planning only locks
//        with thinking/generating deck status or generating flag; no lock after slide_ready or reload).
//      - Row 2: Accepted slide job during deck build (handleSlideComposerAccepted retains job, placeholder,
//        watchdog & poller; dropped slide_ready recovers without a second submit).
//      - Row 3: Reconnect after build failure while disconnected (sync_response without build_state &
//        without finished deck releases stale planning/building/qa/finalizing & pending control; reply
//        with active build_state keeps the guard).
//      - Row 4: Stop gets no answer ("Director didn't respond" timeout releases guard cleanly without
//        reporting a successful Stop, clears stale flags, and preserves real progress on later resume).
//      - Row 5: Arrows & Escape navigation including Present mode; blocks ONLY E, G, B, Ctrl/Cmd+S.
//      - Row 6: Lock from plan acceptance through outline generation; paused unlocks ONLY after the
//        last running/landing slide settles.
//   5. Model-free build write comparison vs baseline (ecdeff44).
//   6. Negative-control mutants (load-bearing guards proven caught RED when weakened).
//   7. studio-054-build-guard-strip.mjs: exact-once byte-for-byte recovery of ecdeff44 for all 8
//      modified files, composition with stripStopOnly028 to recover bd57f184, and drift/duplicate RED.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installHostNetworkGuard, createEnvironment, START_MS } from './studio-chat-harness/fake-env.mjs'
import { Root, hostNodes, textOf } from './studio-chat-harness/mini-react.mjs'
import { createModuleLoader } from './studio-chat-harness/module-loader.mjs'
import { esmPackages, lucideStub } from './studio-chat-harness/esm-packages.mjs'
import { BASE_ENV, PROFILES } from './studio-chat-harness/profiles.mjs'
import { runBuildResumeTranscript } from './studio-chat-harness/build-resume-transcript.mjs'
import {
  BUILD_GUARD_054_AREA,
  BUILD_GUARD_054_BASE_COMMIT,
  BUILD_GUARD_054_ENV,
  BUILD_GUARD_054_ENV_BLOCK,
  BUILD_GUARD_054_FILES,
  BUILD_GUARD_054_HEURISTICS,
  BUILD_GUARD_054_NARRATION_HOOK,
  BUILD_GUARD_054_PAGE,
  BUILD_GUARD_054_PAIRS,
  BUILD_GUARD_054_SCOPE_FILES,
  BUILD_GUARD_054_VERSIONS_V2,
  BUILD_GUARD_054_VIEWER,
  BUILD_GUARD_054_WS_HOOK,
  stripBuildGuard054,
  stripBuildGuard054Later,
} from './studio-054-build-guard-strip.mjs'
import { stripStopOnly028 } from './studio-028-stop-only-strip.mjs'
import { stripNotesSaveV2055 } from './studio-055-notes-save-v2-strip.mjs'
import { stripVersionCheck060, stripVersionCheck060D2Idempotent } from './studio-060-version-check-strip.mjs'
import { stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs'
import { stripStopExport065Later } from './studio-065-stop-export-strip.mjs'
import { stripRefineStatus068Later } from './studio-068-refine-status-strip.mjs'
import { stripCostAlerts080Later } from './studio-080-cost-alerts-strip.mjs'
import { stripErrorPage079Later } from './studio-079-error-page-strip.mjs'
import { stripDraftWhileBusy078Later } from './studio-078-draft-while-busy-strip.mjs'
import { stripNoCheckout077Later } from './studio-077-no-checkout-strip.mjs'
import { stripOutlineDetail072Later } from './studio-072-outline-detail-strip.mjs'
import { stripJobEnd069Later } from './studio-069-job-end-strip.mjs'
import { stripViewerReady073Later } from './studio-073-viewer-ready-strip.mjs'
import { stripSafeRefine062Later } from './studio-062-safe-refine-strip.mjs'
import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'
import { stripFinishedDecks053 } from './studio-053-finished-decks-strip.mjs'
import { stripStopCapability057 } from './studio-057-stop-capability-strip.mjs'
import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs'
import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'
import { stripBlockA } from './studio-block-a-strip.mjs'
import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS } from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const readFile = rel => fs.readFileSync(path.join(repo, rel), 'utf8')
const releaseNetwork = installHostNetworkGuard(net, dns)

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed++
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 6).join('\n       ')}`)
  }
}

const EXACT_REASON = 'Available when the build ends.'

function parseTsx(source, fileName = 'file.tsx') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
}

function transpile(code, fileName = 'snippet.tsx') {
  return ts.transpileModule(code, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.None,
      jsx: ts.JsxEmit.React,
    },
  }).outputText
}

function evalTs(code, sandbox, fileName = 'snippet.tsx') {
  return vm.runInNewContext(transpile(code, fileName), sandbox, { filename: fileName })
}

function findVarDecl(ast, name) {
  let found = null
  const visit = node => {
    if (found) return
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === name) {
      found = node
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.ok(found, `expected variable declaration ${name}`)
  return found
}

function findUseEffects(ast, predicate) {
  const hits = []
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'useEffect') {
      if (predicate(node)) hits.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return hits
}

function findJsxElement(ast, tagName) {
  const hits = []
  const visit = node => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(ast) === tagName) {
      hits.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return hits
}

function jsxAttrText(el, attrName, ast) {
  for (const prop of el.attributes.properties) {
    if (ts.isJsxAttribute(prop) && prop.name.getText(ast) === attrName) {
      if (!prop.initializer) return 'true'
      if (ts.isStringLiteral(prop.initializer)) return JSON.stringify(prop.initializer.text)
      if (ts.isJsxExpression(prop.initializer) && prop.initializer.expression) {
        return prop.initializer.expression.getText(ast)
      }
    }
  }
  return null
}

function loadPureModule(rel, extraGlobals = {}) {
  const src = readFile(rel)
  const js = ts.transpileModule(src, {
    fileName: rel,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { env: {} },
    console,
    URL,
    Date,
    Math,
    Set,
    Map,
    Promise,
    AbortController,
    setTimeout,
    clearTimeout,
    ...extraGlobals,
  }
  vm.runInNewContext(js, sandbox, { filename: rel })
  return mod.exports
}

const pageSource = readFile(BUILD_GUARD_054_PAGE)
const areaSource = readFile(BUILD_GUARD_054_AREA)
const viewerSource = readFile(BUILD_GUARD_054_VIEWER)
const versionsV2Source = readFile(BUILD_GUARD_054_VERSIONS_V2)
const wsHookSource = readFile(BUILD_GUARD_054_WS_HOOK)
const narrationHookSource = readFile(BUILD_GUARD_054_NARRATION_HOOK)
const heuristicsSource = readFile(BUILD_GUARD_054_HEURISTICS)
const envExampleSource = readFile(BUILD_GUARD_054_ENV)

const pageAst = parseTsx(pageSource, BUILD_GUARD_054_PAGE)
const areaAst = parseTsx(areaSource, BUILD_GUARD_054_AREA)
const viewerAst = parseTsx(viewerSource, BUILD_GUARD_054_VIEWER)

// ============================================================================
// 1. app/builder/page.tsx — isBuildMutating state machine, switch & Format parity
// ============================================================================
console.log('1. app/builder/page.tsx: switch gating, CA2-2427 OFF parity, isBuildMutating state machine, panel close & drawer blocks')

function buildPageGuardEvaluator(source = pageSource) {
  const start = source.indexOf('const studioBuildGuardEnabled =')
  const endRef = source.indexOf('const isBuildMutatingRef = useRef(false)', start)
  assert.ok(start >= 0 && endRef > start, 'studioBuildGuardEnabled + BUILD_MUTATING_* constants must exist in page.tsx')
  const constsBlock = source.slice(start, endRef)

  const calcStart = source.indexOf('const displayedBuildSessionId =')
  const calcEnd = source.indexOf('isBuildMutatingRef.current = isBuildMutating', calcStart)
  assert.ok(calcStart >= 0 && calcEnd > calcStart, 'isBuildMutating computation block must exist in page.tsx')
  const calcBlock = source.slice(calcStart, calcEnd)

  const fmtStart = source.indexOf('const studioFormatBusy =')
  const fmtEnd = source.indexOf('const studioFormatScopeRef =', fmtStart)
  assert.ok(fmtStart >= 0 && fmtEnd > fmtStart, 'studioFormatBusy computation must exist in page.tsx')
  const fmtBlock = source.slice(fmtStart, fmtEnd)

  const fnSrc = `(function(input) {
    const {
      env = { NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'true' },
      currentSessionId = 'sess-A',
      wsSessionId = 'sess-A',
      currentSessionIdRef = { current: 'sess-A' },
      effectiveBuildNarrationEnabled = true,
      buildNarration = { active: false, phase: 'idle', control: 'running', slideStates: {} },
      isGeneratingFinal = false,
      isGeneratingStrawman = false,
      currentStatus = null,
      narrationCenterStage = 'default',
      studioPartialPending = false,
      templateModeOn = false,
      generationPanel = { isOpen: false, isGenerating: false },
      templateBlueprintSaving = false,
      templateReuseAwaitingInput = false,
      slideComposeJobs = {},
      studioViewerSafety = { ready: true, busy: false, error: false },
    } = input;
    const process = { env };
    ${constsBlock}
    ${calcBlock}
    ${fmtBlock}
    return {
      studioBuildGuardEnabled,
      BUILD_MUTATING_REASON,
      displayedBuildSessionId,
      buildSessionCommitted,
      buildMatchesDisplayedSession,
      buildGuardStopReleased,
      pausedSlideRunning,
      narrationSettledForDisplayedSession,
      deckStatus,
      hasDeckWorkingStatus,
      activeGenerationMutating,
      planningMutating,
      buildStopPending,
      buildPhaseMutating,
      buildPartialFilling,
      isBuildMutating,
      studioFormatBusy,
    };
  })`
  return evalTs(fnSrc, { Set, Boolean, Object })
}

function buildBaselineFormatBusyEvaluator() {
  const basePage = stripBuildGuard054(BUILD_GUARD_054_PAGE, pageSource)
  const fmtStart = basePage.indexOf('const studioFormatBusy =')
  const fmtEnd = basePage.indexOf('const studioFormatScopeRef =', fmtStart)
  assert.ok(fmtStart >= 0 && fmtEnd > fmtStart, 'baseline ecdeff44 studioFormatBusy must exist')
  const fmtBlock = basePage.slice(fmtStart, fmtEnd)
  const fnSrc = `(function(input) {
    const {
      buildNarration = { active: false, phase: 'idle', control: 'running', slideStates: {} },
      isGeneratingFinal = false,
      isGeneratingStrawman = false,
      templateModeOn = false,
      generationPanel = { isOpen: false, isGenerating: false },
      templateBlueprintSaving = false,
      templateReuseAwaitingInput = false,
      slideComposeJobs = {},
      studioViewerSafety = { ready: true, busy: false, error: false },
    } = input;
    ${fmtBlock}
    return studioFormatBusy;
  })`
  return evalTs(fnSrc, { Boolean, Object })
}

const evalPageGuard = buildPageGuardEvaluator()
const evalBaselineFormatBusy = buildBaselineFormatBusyEvaluator()

const UAT_OTHER_SETTINGS = {
  ...BASE_ENV,
  ...PROFILES.studio,
  NEXT_PUBLIC_BUILD_NARRATION: 'true',
  NEXT_PUBLIC_BUILD_CONTROL: 'true',
  NEXT_PUBLIC_STUDIO_DISABLED_REASONS: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_RESUME_FIX: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_FAILURE_END: 'true',
  NEXT_PUBLIC_STUDIO_ASK_CARD_IDENTITY_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
  NEXT_PUBLIC_STUDIO_DECK_SYNC_TRUTH: 'true',
  NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE: 'true',
  NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE: 'true',
  NEXT_PUBLIC_STUDIO_ADD_SLIDE_STATUS: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_COMMANDS: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS: 'true',
}

await check('CA2-2427 OFF parity: NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED absent, false, or unrecognized (with UAT settings ON) sets isBuildMutating=false and matches pre-054 ecdeff44 Format exactly (outline review, Stop, Pause, error)', () => {
  assert.match(envExampleSource, /^NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED="false"$/m, '.env.example must ship NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED="false"')
  const offEnvs = [
    { label: 'absent', env: { ...UAT_OTHER_SETTINGS } },
    { label: 'false', env: { ...UAT_OTHER_SETTINGS, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'false' } },
    { label: 'unrecognized("1")', env: { ...UAT_OTHER_SETTINGS, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: '1' } },
    { label: 'unrecognized("yes")', env: { ...UAT_OTHER_SETTINGS, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'yes' } },
    { label: 'unrecognized("TRUE")', env: { ...UAT_OTHER_SETTINGS, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'TRUE' } },
  ]
  const formatMatrix = [
    ['idle', { buildNarration: { active: false, phase: 'idle', control: 'running', slideStates: {} } }, false],
    ['complete', { buildNarration: { active: true, phase: 'complete', control: 'running', slideStates: {} } }, false],
    ['outline review (awaiting_user)', { buildNarration: { active: true, phase: 'awaiting_user', control: 'running', slideStates: {} } }, true],
    ['outline review (strawman)', { buildNarration: { active: true, phase: 'strawman', control: 'running', slideStates: {} } }, true],
    ['after Stop (stopped)', { buildNarration: { active: true, phase: 'stopped', control: 'stopped', slideStates: {} }, narrationCenterStage: 'final_fill' }, true],
    ['after Pause (paused, settled)', { buildNarration: { active: true, phase: 'paused', control: 'paused', slideStates: { 0: 'built' } }, narrationCenterStage: 'final_fill' }, true],
    ['after Pause (paused, slide running)', { buildNarration: { active: true, phase: 'paused', control: 'paused', slideStates: { 0: 'building' } }, narrationCenterStage: 'final_fill' }, true],
    ['after Error (error)', { buildNarration: { active: true, phase: 'error', control: 'running', slideStates: {} }, narrationCenterStage: 'final_fill' }, true],
    ['active building', { buildNarration: { active: true, phase: 'building', control: 'running', slideStates: { 0: 'building' } }, isGeneratingFinal: true, narrationCenterStage: 'final_fill' }, true],
    ['planning with thinking status', { buildNarration: { active: true, phase: 'planning', control: 'running', slideStates: {} }, currentStatus: { status: 'thinking', text: 'Generating presentation outline...' } }, true],
    ['isGeneratingFinal only', { isGeneratingFinal: true }, true],
    ['isGeneratingStrawman only', { isGeneratingStrawman: true }, true],
    ['stop_requested pending', { buildNarration: { active: true, phase: 'building', control: 'stop_requested', slideStates: {} } }, true],
  ]

  for (const { label, env } of offEnvs) {
    for (const [caseName, input, expectedFormatBusy] of formatMatrix) {
      const live = evalPageGuard({ ...input, env })
      const baseBusy = evalBaselineFormatBusy(input)
      assert.equal(live.studioBuildGuardEnabled, false, `${label} :: ${caseName}: switch must be OFF`)
      assert.equal(live.isBuildMutating, false, `${label} :: ${caseName}: isBuildMutating must be false when switch is OFF`)
      assert.equal(baseBusy, expectedFormatBusy, `baseline expectation sanity (${caseName})`)
      assert.equal(live.studioFormatBusy, baseBusy, `${label} :: ${caseName}: studioFormatBusy must match pre-054 ecdeff44 exactly`)
    }
  }

  // Contrast with exact 'true': Format unlocks at outline review, Stop, settled Pause, and Error!
  const onEnv = { ...UAT_OTHER_SETTINGS, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'true' }
  assert.equal(evalPageGuard({ env: onEnv, buildNarration: { active: true, phase: 'awaiting_user', control: 'running', slideStates: {} } }).studioFormatBusy, false, 'ON: Format allowed at outline review')
  assert.equal(evalPageGuard({ env: onEnv, buildNarration: { active: true, phase: 'stopped', control: 'stopped', slideStates: {} }, narrationCenterStage: 'final_fill' }).studioFormatBusy, false, 'ON: Format allowed after Stop')
  assert.equal(evalPageGuard({ env: onEnv, buildNarration: { active: true, phase: 'paused', control: 'paused', slideStates: { 0: 'built' } }, narrationCenterStage: 'final_fill' }).studioFormatBusy, false, 'ON: Format allowed after settled Pause')
  assert.equal(evalPageGuard({ env: onEnv, buildNarration: { active: true, phase: 'error', control: 'running', slideStates: {} }, narrationCenterStage: 'final_fill' }).studioFormatBusy, false, 'ON: Format allowed after Error')
})

await check('page.tsx isBuildMutating (exact true): activates across building, qa, finalizing, partial filling, outstanding Stop/Resume, active generation, planning-with-status/flags, and paused-with-running-slide; bare planning does NOT lock', () => {
  // Exact explanation copy
  assert.equal(evalPageGuard({}).BUILD_MUTATING_REASON, EXACT_REASON)
  assert.equal(evalPageGuard({}).isBuildMutating, false, 'idle session must not be locked')

  // Bare planning (restored or leftover without thinking/generating deck status or generation flags) MUST NOT lock!
  assert.equal(
    evalPageGuard({
      buildNarration: { active: true, phase: 'planning', control: 'running', slideStates: {} },
      isGeneratingFinal: false,
      isGeneratingStrawman: false,
      currentStatus: null,
    }).isBuildMutating,
    false,
    'bare planning phase without thinking/generating status or generating flag must NOT lock',
  )
  // planning WITH slide_progress status MUST NOT lock!
  assert.equal(
    evalPageGuard({
      buildNarration: { active: true, phase: 'planning', control: 'running', slideStates: {} },
      currentStatus: { status: 'generating', text: 'Building slide…', source: 'slide_progress' },
    }).isBuildMutating,
    false,
    'planning with slide_progress status must NOT lock',
  )
  // planning WITH real thinking/generating deck status OR either generating flag DOES lock!
  for (const extra of [
    { currentStatus: { status: 'thinking', text: 'Generating presentation outline...' } },
    { currentStatus: { status: 'generating', text: 'Generating presentation outline...' } },
    { isGeneratingStrawman: true },
    { isGeneratingFinal: true },
  ]) {
    const res = evalPageGuard({
      buildNarration: { active: true, phase: 'planning', control: 'running', slideStates: {} },
      ...extra,
    })
    assert.equal(res.isBuildMutating, true, `planning + ${JSON.stringify(extra)} must lock`)
    assert.equal(res.planningMutating, true, `planning + ${JSON.stringify(extra)} must set planningMutating`)
  }

  // Active deck mutation phases (building, qa, finalizing) lock even with isGeneratingFinal=false and isGeneratingStrawman=false
  for (const phase of ['building', 'qa', 'finalizing']) {
    const res = evalPageGuard({
      buildNarration: { active: true, phase, control: 'running', slideStates: {} },
      isGeneratingFinal: false,
      isGeneratingStrawman: false,
    })
    assert.equal(res.isBuildMutating, true, `phase=${phase} must lock authoring`)
    assert.equal(res.buildPhaseMutating, true, `phase=${phase} must set buildPhaseMutating`)
  }

  // Partial filling holds lock during building/finalizing, NOT once phase is idle/awaiting_user/strawman/settled
  assert.equal(
    evalPageGuard({ narrationCenterStage: 'final_fill', buildNarration: { active: true, phase: 'building', control: 'running', slideStates: {} } }).isBuildMutating,
    true,
    'final_fill during building must stay locked',
  )
  assert.equal(
    evalPageGuard({ studioPartialPending: true, buildNarration: { active: true, phase: 'building', control: 'running', slideStates: {} } }).isBuildMutating,
    true,
    'studioPartialPending during building must keep isBuildMutating active',
  )
  assert.equal(
    evalPageGuard({ narrationCenterStage: 'final_fill', buildNarration: { active: false, phase: 'idle', control: 'running', slideStates: {} } }).isBuildMutating,
    false,
    'held partial deck on idle phase (e.g. after reconnect reconciliation) must NOT lock',
  )

  // Outstanding Stop and Resume hold lock even if phase already changed or generation flags are false
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'stopped', control: 'stop_requested', slideStates: {} } }).isBuildMutating,
    true,
    'stop_requested must keep isBuildMutating active until confirmed server stop',
  )
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'stopped', control: 'resume_requested', slideStates: {} } }).isBuildMutating,
    true,
    'resume_requested must immediately re-lock authoring',
  )

  // Active generation locks both with narration on and narration off (slide_progress excluded!)
  for (const enabled of [true, false]) {
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, isGeneratingFinal: true }).isBuildMutating, true)
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, isGeneratingStrawman: true }).isBuildMutating, true)
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, currentStatus: { status: 'generating', text: 'Generating...' } }).isBuildMutating, true)
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, currentStatus: { status: 'generating', text: 'Building slide…', source: 'slide_progress' } }).isBuildMutating, false)
  }

  // awaiting_user / strawman (outline review) without active generation is unlocked
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'awaiting_user', control: 'running', slideStates: {} } }).isBuildMutating,
    false,
    'awaiting_user review without active generation must not lock',
  )
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'strawman', control: 'running', slideStates: {} } }).isBuildMutating,
    false,
    'strawman review without active generation must not lock',
  )
})

await check('page.tsx stoppedUnlock: unlocks after confirmed server stop, error, or completion even while partial deck stays on stage', () => {
  // Confirmed server stop with partial deck STILL on stage (narrationCenterStage === 'final_fill')
  const stopped = evalPageGuard({
    buildNarration: { active: true, phase: 'stopped', control: 'stopped' },
    narrationCenterStage: 'final_fill',
    isGeneratingFinal: true, // even before effect clears legacy flag on the same render!
  })
  assert.equal(stopped.narrationSettledForDisplayedSession, true)
  assert.equal(stopped.buildPartialFilling, false)
  assert.equal(stopped.isBuildMutating, false, 'confirmed server stop must unlock even with partial deck on stage')

  // Confirmed error with partial deck kept on stage
  const errored = evalPageGuard({
    buildNarration: { active: true, phase: 'error', control: 'running' },
    narrationCenterStage: 'final_fill',
    currentStatus: { status: 'generating' },
  })
  assert.equal(errored.narrationSettledForDisplayedSession, true)
  assert.equal(errored.isBuildMutating, false, 'confirmed error must unlock')

  // Confirmed completion
  const complete = evalPageGuard({
    buildNarration: { active: true, phase: 'complete', control: 'running' },
    narrationCenterStage: 'default',
    isGeneratingFinal: true,
  })
  assert.equal(complete.narrationSettledForDisplayedSession, true)
  assert.equal(complete.isBuildMutating, false, 'confirmed completion must unlock')

  // Legacy already-paused build (not stop_requested / pause_requested)
  const paused = evalPageGuard({
    buildNarration: { active: true, phase: 'paused', control: 'paused' },
    narrationCenterStage: 'final_fill',
  })
  assert.equal(paused.isBuildMutating, false, 'settled paused build must unlock')

  // pause_requested / stop_requested during paused stays locked!
  assert.equal(
    evalPageGuard({
      buildNarration: { active: true, phase: 'paused', control: 'stop_requested' },
      narrationCenterStage: 'final_fill',
    }).isBuildMutating,
    true,
    'stop_requested during paused must stay locked until server confirms',
  )
})

await check('page.tsx displayed-session scoping: switching from building Session A to Session B unlocks immediately; mid-build WS disconnect stays locked', () => {
  // First render after switching A -> B (currentSessionIdRef still A, wsSessionId still A, narration still building)
  const switchFirstRender = evalPageGuard({
    currentSessionId: 'sess-B',
    currentSessionIdRef: { current: 'sess-A' },
    wsSessionId: 'sess-A',
    buildNarration: { active: true, phase: 'building', control: 'running' },
    isGeneratingFinal: true,
    narrationCenterStage: 'final_fill',
  })
  assert.equal(switchFirstRender.isBuildMutating, false, 'session B must not inherit session A build lock on first render')

  // After commit on B while WS is still attached to A
  const staleWs = evalPageGuard({
    currentSessionId: 'sess-B',
    currentSessionIdRef: { current: 'sess-B' },
    wsSessionId: 'sess-A',
    buildNarration: { active: true, phase: 'building', control: 'running' },
    isGeneratingFinal: true,
  })
  assert.equal(staleWs.isBuildMutating, false, 'session B must not be locked by session A websocket')

  // Mid-build WS disconnect on displayed Session A must NOT unlock prematurely
  const wsDisconnected = evalPageGuard({
    currentSessionId: 'sess-A',
    currentSessionIdRef: { current: 'sess-A' },
    wsSessionId: null,
    buildNarration: { active: true, phase: 'building', control: 'running' },
    narrationCenterStage: 'final_fill',
  })
  assert.equal(wsDisconnected.isBuildMutating, true, 'mid-build WS disconnect on displayed session must stay locked')

  // Fresh unsaved session saving its ID mid-build (currentSessionIdRef still null)
  const freshSave = evalPageGuard({
    currentSessionId: 'sess-new-1',
    currentSessionIdRef: { current: null },
    wsSessionId: 'sess-new-1',
    buildNarration: { active: true, phase: 'planning', control: 'running', slideStates: {} },
    currentStatus: { status: 'thinking', text: 'Generating presentation outline...' },
  })
  assert.equal(freshSave.isBuildMutating, true, 'first save of active fresh build must stay locked')
})

await check('page.tsx entry-close useEffect closes all mutation panels on false->true transition and settled-clear useEffect resets legacy flags', () => {
  const closeEffects = findUseEffects(pageAst, call => call.arguments[0].getText(pageAst).includes('const enteredMutating = isBuildMutating'))
  assert.equal(closeEffects.length, 1, 'expected exactly one entry-close useEffect in page.tsx')
  const closeEffectBody = closeEffects[0].arguments[0].getText(pageAst)

  const state = {
    genOpen: true,
    addSlideV2Open: true,
    showFormatPanel: true,
    studioFormatClosed: 0,
    showTextBoxPanel: true,
    selectedTextBoxId: 'tb-1',
    selectedTextBoxFormatting: { bold: true },
    showElementPanel: true,
    selectedElementId: 'el-1',
    selectedElementType: 'chart',
    selectedElementProperties: { x: 1 },
    templateModeOn: true,
    selectedTemplateElementId: 'tpl-el-1',
    studioFormatTemplateModeRef: { current: true },
  }
  const prevBuildMutatingRef = { current: false }
  const runCloseEffect = isBuildMutating => evalTs(`(${closeEffectBody})()`, {
    isBuildMutating,
    prevBuildMutatingRef,
    generationPanel: { closePanel: () => { state.genOpen = false } },
    setAddSlideV2Open: v => { state.addSlideV2Open = v },
    setShowFormatPanel: v => { state.showFormatPanel = v },
    closeStudioFormat: () => { state.studioFormatClosed++ },
    setShowTextBoxPanel: v => { state.showTextBoxPanel = v },
    setSelectedTextBoxId: v => { state.selectedTextBoxId = v },
    setSelectedTextBoxFormatting: v => { state.selectedTextBoxFormatting = v },
    setShowElementPanel: v => { state.showElementPanel = v },
    setSelectedElementId: v => { state.selectedElementId = v },
    setSelectedElementType: v => { state.selectedElementType = v },
    setSelectedElementProperties: v => { state.selectedElementProperties = v },
    studioFormatTemplateModeRef: state.studioFormatTemplateModeRef,
    setTemplateModeOn: v => { state.templateModeOn = v },
    setSelectedTemplateElementId: v => { state.selectedTemplateElementId = v },
  })

  // false -> false: panels remain open
  runCloseEffect(false)
  assert.equal(state.genOpen, true)
  assert.equal(state.addSlideV2Open, true)
  assert.equal(state.showFormatPanel, true)
  assert.equal(state.studioFormatClosed, 0)

  // false -> true: EVERY mutation panel closes!
  runCloseEffect(true)
  assert.equal(state.genOpen, false)
  assert.equal(state.addSlideV2Open, false)
  assert.equal(state.showFormatPanel, false)
  assert.equal(state.studioFormatClosed, 1)
  assert.equal(state.showTextBoxPanel, false)
  assert.equal(state.selectedTextBoxId, null)
  assert.equal(state.selectedTextBoxFormatting, null)
  assert.equal(state.showElementPanel, false)
  assert.equal(state.selectedElementId, null)
  assert.equal(state.selectedElementType, null)
  assert.equal(state.selectedElementProperties, null)
  assert.equal(state.templateModeOn, false)
  assert.equal(state.selectedTemplateElementId, null)
  assert.equal(state.studioFormatTemplateModeRef.current, false)

  // true -> true: no redundant re-close
  runCloseEffect(true)
  assert.equal(state.studioFormatClosed, 1)

  // Settled-clear useEffect clears legacy flags on false -> true (only when switch is ON, on settled or stop-timeout release)
  const settledEffects = findUseEffects(pageAst, call => call.arguments[0].getText(pageAst).includes('const settledOrReleased = studioBuildGuardEnabled'))
  assert.equal(settledEffects.length, 1, 'expected exactly one settled-clear useEffect')
  const settledBody = settledEffects[0].arguments[0].getText(pageAst)
  const flags = { final: true, strawman: true, reuse: true }
  const prevBuildSettledRef = { current: false }
  const runSettled = (studioBuildGuardEnabled, narrationSettledForDisplayedSession, buildGuardStopReleased = false) => evalTs(`(${settledBody})()`, {
    studioBuildGuardEnabled,
    narrationSettledForDisplayedSession,
    buildGuardStopReleased,
    prevBuildSettledRef,
    setIsGeneratingFinal: v => { flags.final = v },
    setIsGeneratingStrawman: v => { flags.strawman = v },
    setTemplateReuseAwaitingInput: v => { flags.reuse = v },
  })
  // Switch OFF must NOT clear legacy flags on settled phase!
  runSettled(false, true, false)
  assert.deepEqual(flags, { final: true, strawman: true, reuse: true }, 'switch OFF must not clear legacy flags')
  // Switch ON, not yet settled
  runSettled(true, false, false)
  assert.deepEqual(flags, { final: true, strawman: true, reuse: true })
  // Switch ON, entered settled
  runSettled(true, true, false)
  assert.deepEqual(flags, { final: false, strawman: false, reuse: false })
  // Reset and test stop-timeout release
  flags.final = true; flags.strawman = true; flags.reuse = true
  runSettled(true, false, false)
  runSettled(true, false, true)
  assert.deepEqual(flags, { final: false, strawman: false, reuse: false }, 'Stop timeout release must also clear stale flags')
})

await check('page.tsx drawer submits and mutation handlers check isBuildMutatingRef synchronously and explain "Available when the build ends."', async () => {
  const isBuildMutatingRef = { current: true }
  let textLabsCalls = 0
  let formatSendCalls = 0
  let panelError = null
  const toasts = []

  const approvedDecl = findVarDecl(pageAst, 'handleApprovedTextLabsGenerate')
  const approvedFn = evalTs(`(${approvedDecl.initializer.arguments[0].getText(pageAst)})`, {
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    effectivePresentationId: 'pres-1',
    studioShell: true,
    studioPartialLocalWorkRef: { current: new Set() },
    studioPartialMountedRef: { current: true },
    setStudioPartialRevision() {},
    saveSessionOnFirstAction() {},
    layoutServiceApis: { sendElementCommand: async () => ({ success: true }) },
    generationPanel: { setError: msg => { panelError = msg } },
    handleTextLabsGenerate: async () => { textLabsCalls++; return { status: 'inserted', presentationId: 'pres-1', slideIndex: 2, elementIds: ['el-9'] } },
    toast: t => toasts.push(t),
  })

  // Blocked while building (drawer submit)
  const blockedRes = await approvedFn({ slideIndex: 2 }, 'generate')
  assert.equal(blockedRes.status, 'failed')
  assert.equal(blockedRes.error, EXACT_REASON)
  assert.equal(panelError, EXACT_REASON)
  assert.equal(textLabsCalls, 0, 'must not call handleTextLabsGenerate while building')

  // Unlocks immediately when isBuildMutatingRef flips false
  isBuildMutatingRef.current = false
  const unlockedRes = await approvedFn({ slideIndex: 2 }, 'generate')
  assert.equal(unlockedRes.status, 'inserted')
  assert.equal(textLabsCalls, 1)

  // handleStudioFormatCommand blocks with EXACT_REASON while building
  isBuildMutatingRef.current = true
  const fmtCmdDecl = findVarDecl(pageAst, 'handleStudioFormatCommand')
  const fmtCmdFn = evalTs(`(${fmtCmdDecl.initializer.arguments[0].getText(pageAst)})`, {
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    studioFormatRequestRef: { current: { selection: { send: async () => { formatSendCalls++ } } } },
    studioFormatMountedRef: { current: true },
    studioFormatScopeRef: { current: {} },
    studioFormatTemplateModeRef: { current: false },
    studioFormatCommandIntentRef: { current: null },
    studioPartialLocalWorkRef: { current: new Set() },
    studioPartialMountedRef: { current: true },
    setStudioPartialRevision() {},
    setStudioFormatTarget() {},
    setStudioFormatError() {},
    toast() {},
  })
  await assert.rejects(() => fmtCmdFn('setText', {}, {}), err => err.message === EXACT_REASON)
  assert.equal(formatSendCalls, 0)

  // handleStudioSyncSelectionRequestStart blocks with EXACT_REASON while building
  const syncStartDecl = findVarDecl(pageAst, 'handleStudioSyncSelectionRequestStart')
  const syncStartFn = evalTs(`(${syncStartDecl.initializer.arguments[0].getText(pageAst)})`, {
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    studioShell: true,
    isCurrentSlideBuiltOwner: () => true,
  })
  await assert.rejects(() => syncStartFn('compose'), err => err.message === EXACT_REASON)

  // addSlideV2Settings stale closures captured before build refuse submit / resolveBlankTarget / regenerate.submit once ref flips true!
  const areaEl = findJsxElement(pageAst, 'PresentationArea')[0]
  const addSlideV2Expr = jsxAttrText(areaEl, 'addSlideV2Settings', pageAst)
  assert.ok(addSlideV2Expr, 'PresentationArea must pass addSlideV2Settings')
  let fetchCalls = 0
  const { createAddSlideV2Hooks, createAddSlideV2RegenerateHooks } = loadPureModule('lib/studio-add-slide-v2-submit.ts', {
    require: p => {
      if (p.includes('slide-compose-async')) return loadPureModule('lib/slide-compose-async.ts')
      if (p.includes('element-generation-timeout')) return loadPureModule('lib/element-generation-timeout.ts')
      if (p.includes('compose-helpers')) return loadPureModule('components/slide-generation-panel/compose-helpers.ts')
      if (p.includes('studio-add-slide-v2')) return loadPureModule('lib/studio-add-slide-v2.ts')
      throw new Error(`unexpected require ${p}`)
    },
  })
  isBuildMutatingRef.current = false
  const preBuildSettings = evalTs(`(${addSlideV2Expr})`, {
    process: { env: { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED: 'true' } },
    resolveSlideComposeSessionId: () => 'sess-A',
    deckOwnerSessionId: 'sess-A',
    currentSessionId: 'sess-A',
    wsSessionId: 'sess-A',
    effectivePresentationId: 'pres-1',
    uploadedFiles: [],
    isAttachedUpload: () => false,
    sessionStoreName: null,
    webSearchEnabled: false,
    researchEnabled: false,
    canUseKnowledgeGraph: false,
    knowledgeGraphEnabled: false,
    activeBuildThemeProfileForSelection: null,
    addSlideV2Open: true,
    addSlideV2Host: null,
    isBuildMutating: false,
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    handleAddSlideV2PanelOpenChange() {},
    createAddSlideV2Hooks,
    createAddSlideV2RegenerateHooks,
    features: { slideComposerEnabled: true, slideComposerAsyncEnabled: true, slideRefinerEnabled: true },
    fetch: async () => { fetchCalls++; return { ok: true, json: async () => ({}) } },
    crypto: { randomUUID: () => 'job-1' },
    captureStudioSlideComposeSessionOwner: () => () => true,
    studioShell: true,
    questionSubmissionScopeRef: { current: { sessionId: 'sess-A' } },
    currentSlideIndexRef: { current: 2 },
    effectiveSlideCount: 6,
    slideComposeJobsRef: { current: {} },
    handleSlideComposerAccepted() {},
    addSlideV2FollowRef: { current: new Map() },
    STUDIO_ADD_SLIDE_STATUS_ENABLED: false,
    addSlideV2Generated: { slides: new Map(), context: new Map(), completed: new Map(), failed: new Map() },
    studioPartialMetadata: false,
    slideContextByIndex: null,
    slideComposeJobs: {},
    narrationNavigate() {},
    slideComposeThumbnailJobs: [],
    createAddSlideV2StatusSettings: () => undefined,
    Object,
  })
  assert.equal(typeof preBuildSettings.submit, 'function')
  assert.equal(typeof preBuildSettings.regenerate.submit, 'function')

  // Flip build guard active AFTER hooks were created (stale closure test!)
  isBuildMutatingRef.current = true
  const staleAddRes = await preBuildSettings.submit({ sessionId: 'sess-A', presentationId: 'pres-1', anchorVisualIndex: 2, instruction: 'New slide' })
  assert.equal(staleAddRes.ok, false)
  assert.equal(staleAddRes.message, EXACT_REASON)
  const staleBlankRes = preBuildSettings.resolveBlankTarget(2)
  assert.equal(staleBlankRes.ok, false)
  assert.equal(staleBlankRes.message, EXACT_REASON)
  const staleRegenRes = await preBuildSettings.regenerate.submit({ sessionId: 'sess-A', presentationId: 'pres-1', visualIndex: 2, target: { slideId: 's3', layoutIndex: 2 }, instruction: 'Redo' })
  assert.equal(staleRegenRes.ok, false)
  assert.equal(staleRegenRes.message, EXACT_REASON)
  assert.equal(fetchCalls, 0, 'stale AddSlideV2/Regenerate closures must send 0 fetches during build')

  // TextBoxFormatPanel & ElementFormatPanel inline handlers refuse sends/deletes during build
  const tbEl = findJsxElement(pageAst, 'TextBoxFormatPanel')[0]
  assert.equal(jsxAttrText(tbEl, 'isOpen', pageAst), 'showTextBoxPanel && !isBuildMutating')
  let viewerCmdCalls = 0
  const tbSend = evalTs(`(${jsxAttrText(tbEl, 'onSendCommand', pageAst)})`, {
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    layoutServiceApis: { sendTextBoxCommand: async () => { viewerCmdCalls++ } },
    selectedTextBoxId: 'tb-1',
  })
  await assert.rejects(() => tbSend('updateTextBox', { text: 'x' }), err => err.message === EXACT_REASON)
  const tbDelete = evalTs(`(${jsxAttrText(tbEl, 'onDelete', pageAst)})`, {
    isBuildMutatingRef,
    layoutServiceApis: { sendTextBoxCommand: async () => { viewerCmdCalls++ } },
    selectedTextBoxId: 'tb-1',
    setShowTextBoxPanel() {},
    setSelectedTextBoxId() {},
    setSelectedTextBoxFormatting() {},
    console,
  })
  await tbDelete()

  const elEl = findJsxElement(pageAst, 'ElementFormatPanel')[0]
  assert.equal(jsxAttrText(elEl, 'isOpen', pageAst), 'showElementPanel && !isBuildMutating')
  const elSend = evalTs(`(${jsxAttrText(elEl, 'onSendCommand', pageAst)})`, {
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    layoutServiceApis: { sendElementCommand: async () => { viewerCmdCalls++ } },
    selectedElementId: 'el-1',
  })
  await assert.rejects(() => elSend('updateElement', {}), err => err.message === EXACT_REASON)
  const elDelete = evalTs(`(${jsxAttrText(elEl, 'onDelete', pageAst)})`, {
    isBuildMutatingRef,
    layoutServiceApis: { sendElementCommand: async () => { viewerCmdCalls++ } },
    selectedElementId: 'el-1',
    setShowElementPanel() {},
    setSelectedElementId() {},
    setSelectedElementType() {},
    setSelectedElementProperties() {},
    console,
  })
  await elDelete()
  assert.equal(viewerCmdCalls, 0, 'format panel callbacks must send 0 commands during build')

  // SlideGenerationPanel & GenerationPanel & StudioFormatInspector gated by !isBuildMutating
  const slideGenEl = findJsxElement(pageAst, 'SlideGenerationPanel')[0]
  assert.equal(jsxAttrText(slideGenEl, 'isOpen', pageAst), 'showFormatPanel && !isBuildMutating')
  assert.equal(jsxAttrText(slideGenEl, 'enabled', pageAst), 'features.slideComposerEnabled && !isBuildMutating')
  const genPanelEl = findJsxElement(pageAst, 'GenerationPanel')[0]
  assert.equal(jsxAttrText(genPanelEl, 'isOpen', pageAst), 'generationPanel.isOpen && !isBuildMutating')
  const studioFmtEl = findJsxElement(pageAst, 'StudioFormatInspector')[0]
  assert.equal(jsxAttrText(studioFmtEl, 'isOpen', pageAst), 'studioFormatOpen && !isBuildMutating')
  assert.equal(jsxAttrText(areaEl, 'isBuildMutating', pageAst), 'isBuildMutating')
})

// ============================================================================
// 2. components/builder/presentation-area.tsx — pass-through & overlay independence
// ============================================================================
console.log('2. components/builder/presentation-area.tsx: pass-through & overlay independence')

await check('PresentationArea passes isBuildMutating through cleanly while keeping isGenerating=false during narration and blocking inline selection/move callbacks', () => {
  const pvEl = findJsxElement(areaAst, 'PresentationViewer')[0]
  assert.ok(pvEl, 'PresentationArea must render PresentationViewer')
  assert.equal(jsxAttrText(pvEl, 'isBuildMutating', areaAst), 'isBuildMutating')
  // Overlay prop stays untouched: isGenerating=false during narration even when isBuildMutating=true!
  const isGenExpr = jsxAttrText(pvEl, 'isGenerating', areaAst)
  assert.equal(isGenExpr, 'narrationActive ? false : workingPlaceholder ? false : (isGeneratingFinal || isGeneratingStrawman)')
  assert.equal(
    evalTs(`(${isGenExpr})`, { narrationActive: true, workingPlaceholder: false, isGeneratingFinal: true, isGeneratingStrawman: false }),
    false,
    'during narration, overlay isGenerating remains false while isBuildMutating is true',
  )

  // Inline callbacks block when isBuildMutating=true and forward when false
  let tbCalls = 0
  let elCalls = 0
  let moveCalls = 0
  const makeScope = isBuildMutating => ({
    isBuildMutating,
    handleBlankElementClick: () => false,
    blankElements: { isBlankElement: () => true, updatePosition: () => { moveCalls++ } },
    onOpenBlankGenerationPanel() {},
    onTextBoxSelected: () => { tbCalls++ },
    onElementSelected: () => { elCalls++ },
  })
  const tbCb = jsxAttrText(pvEl, 'onTextBoxSelected', areaAst)
  const elCb = jsxAttrText(pvEl, 'onElementSelected', areaAst)
  const mvCb = jsxAttrText(pvEl, 'onElementMoved', areaAst)

  evalTs(`(${tbCb})('tb-1', null, 'TEXT_BOX')`, makeScope(true))
  evalTs(`(${elCb})('el-1', 'chart', {})`, makeScope(true))
  evalTs(`(${mvCb})('el-1', '2/8', '4/12')`, makeScope(true))
  assert.equal(tbCalls, 0); assert.equal(elCalls, 0); assert.equal(moveCalls, 0)

  evalTs(`(${tbCb})('tb-1', null, 'TEXT_BOX')`, makeScope(false))
  evalTs(`(${elCb})('el-1', 'chart', {})`, makeScope(false))
  evalTs(`(${mvCb})('el-1', '2/8', '4/12')`, makeScope(false))
  assert.equal(tbCalls, 1); assert.equal(elCalls, 1); assert.equal(moveCalls, 1)
})

// ============================================================================
// 3. components/presentation-viewer.tsx & VersionHistoryPanelV2 — Slide 3 of 6
// ============================================================================
console.log('3. components/presentation-viewer.tsx & VersionHistoryPanelV2: buildReadOnly & stoppedUnlock at slide 3 of 6')

function createViewerHarness(mutatedViewerSource = viewerSource, { guardEnabled = true } = {}) {
  const ast = parseTsx(mutatedViewerSource, BUILD_GUARD_054_VIEWER)
  const VIEWER_ORIGIN = 'https://layout.example.test'
  const posted = []
  const presentPosted = []
  const listeners = { keydown: new Set(), message: new Set() }
  const state = {
    guardEnabled,
    currentSlide: 3,
    totalSlides: 6,
    visualTotalSlides: 6,
    isEditMode: false,
    isGridActive: false,
    isBordersActive: false,
    isFullscreen: false,
    fullscreenRequested: 0,
    fullscreenExited: 0,
    showDeleteDialog: false,
    slidesToDelete: null,
    showTemplateSave: false,
    showTemplateIngest: false,
    showPresentationSettings: false,
    showThemePanel: false,
    showVersionHistory: false,
    toolbarTemplateMenuOpen: false,
    toolbarTemplatePickerOpen: false,
    saveStatus: 'saved',
    selectedTextBoxId: null,
    slideChanges: [],
    onTextBoxSelectedCalls: 0,
    onElementSelectedCalls: 0,
    onElementMovedCalls: 0,
    onRefineElementCalls: 0,
    onTemplateModeCalls: [],
    onOpenGenerationCalls: [],
    studioFormatSelection: { isCurrent: () => true },
    saveEvents: [],
    isBuildMutating: true,
    isGenerating: false,
  }

  const iframeWindow = {
    postMessage(msg, targetOrigin) {
      posted.push({ msg, targetOrigin })
      if (msg && msg.requestId) {
        const reply = {
          action: msg.action,
          requestId: msg.requestId,
          success: true,
          isEditing: msg.action === 'enterEditMode' ? true : msg.action === 'exitEditMode' ? false : state.isEditMode,
          slide_count: state.totalSlides,
          remaining_slide_count: Math.max(1, state.totalSlides - 1),
          deleted_count: 1,
          new_slide_index: 3,
        }
        queueMicrotask(() => {
          for (const fn of [...listeners.message]) {
            fn({ origin: VIEWER_ORIGIN, source: iframeWindow, data: reply })
          }
        })
      }
    },
  }
  const iframe = { src: `${VIEWER_ORIGIN}/p/deck-054`, contentWindow: iframeWindow }
  const presentIframeWindow = {
    postMessage(msg, targetOrigin) {
      presentPosted.push({ msg, targetOrigin })
    },
  }
  const presentIframe = { src: `${VIEWER_ORIGIN}/p/deck-054?viewOnly=true`, contentWindow: presentIframeWindow }

  const isBuildMutatingRef = {
    get current() { return state.guardEnabled && (state.isBuildMutating || state.isGenerating) },
    set current(v) { state.isBuildMutating = Boolean(v) },
  }
  const isEditModeRef = { get current() { return state.isEditMode } }
  const isFullscreenRef = { get current() { return state.isFullscreen } }

  class MockEl {
    constructor() {
      this.tagName = 'DIV'
      this.isContentEditable = false
    }
    closest() { return null }
    getAttribute() { return null }
    hasAttribute() { return false }
  }
  class MockInput extends MockEl {}
  class MockTextArea extends MockEl {}

  const ctx = {
    URL, Promise, Array, Boolean, Number, Object, Set, Map, Error, String, JSON, Math, Date,
    setTimeout, clearTimeout,
    console: { log() {}, warn() {}, error() {} },
    crypto: { randomUUID: () => `req-${posted.length + 1}` },
    Element: MockEl, HTMLElement: MockEl, HTMLInputElement: MockInput, HTMLTextAreaElement: MockTextArea,
    VIEWER_ORIGIN,
    LAYOUT_URL_CONFIG_ERROR: null,
    BUILD_MUTATING_REASON: EXACT_REASON,
    studioShell: true,
    get isGenerating() { return state.isGenerating },
    get buildMutating() { return state.guardEnabled && (state.isBuildMutating || state.isGenerating) },
    isBuildMutatingRef,
    isEditModeRef,
    isFullscreenRef,
    get isEditMode() { return state.isEditMode },
    setIsEditMode: v => { state.isEditMode = typeof v === 'function' ? v(state.isEditMode) : v },
    get isGridActive() { return state.isGridActive },
    setIsGridActive: v => { state.isGridActive = typeof v === 'function' ? v(state.isGridActive) : v },
    get isBordersActive() { return state.isBordersActive },
    setIsBordersActive: v => { state.isBordersActive = typeof v === 'function' ? v(state.isBordersActive) : v },
    get isFullscreen() { return state.isFullscreen },
    setIsFullscreen: v => { state.isFullscreen = typeof v === 'function' ? v(state.isFullscreen) : v },
    get currentSlide() { return state.currentSlide },
    setCurrentSlide: v => { state.currentSlide = typeof v === 'function' ? v(state.currentSlide) : v },
    get totalSlides() { return state.totalSlides },
    setTotalSlides: v => { state.totalSlides = typeof v === 'function' ? v(state.totalSlides) : v },
    get visualTotalSlides() { return state.visualTotalSlides },
    setVisualTotalSlides: v => { state.visualTotalSlides = typeof v === 'function' ? v(state.visualTotalSlides) : v },
    slideTotalsRef: { get current() { return { total: state.totalSlides, visual: state.visualTotalSlides } } },
    get slidesToDelete() { return state.slidesToDelete },
    setSlidesToDelete: v => { state.slidesToDelete = typeof v === 'function' ? v(state.slidesToDelete) : v },
    setShowDeleteDialog: v => { state.showDeleteDialog = typeof v === 'function' ? v(state.showDeleteDialog) : v },
    setShowTemplateSave: v => { state.showTemplateSave = typeof v === 'function' ? v(state.showTemplateSave) : v },
    setShowTemplateIngest: v => { state.showTemplateIngest = typeof v === 'function' ? v(state.showTemplateIngest) : v },
    setShowPresentationSettings: v => { state.showPresentationSettings = typeof v === 'function' ? v(state.showPresentationSettings) : v },
    setShowThemePanel: v => { state.showThemePanel = typeof v === 'function' ? v(state.showThemePanel) : v },
    setShowVersionHistory: v => { state.showVersionHistory = typeof v === 'function' ? v(state.showVersionHistory) : v },
    setToolbarTemplateMenuOpen: v => { state.toolbarTemplateMenuOpen = typeof v === 'function' ? v(state.toolbarTemplateMenuOpen) : v },
    setToolbarTemplatePickerOpen: v => { state.toolbarTemplatePickerOpen = typeof v === 'function' ? v(state.toolbarTemplatePickerOpen) : v },
    setStudioFormatSelection: v => { state.studioFormatSelection = v },
    studioFormatSelectionRef: { current: state.studioFormatSelection },
    studioDeleteDialogRef: { current: { indices: [2], open: true, submitted: false, isCurrent: () => true } },
    setIsDeleting() {},
    setIsSaving() {},
    setSaveStatus: v => { state.saveStatus = v },
    setSlidesModifiedByCrud() {},
    setSelectedSlideIndices() {},
    setSelectedTextBoxId: v => { state.selectedTextBoxId = v },
    get selectedTextBoxId() { return state.selectedTextBoxId },
    setNativeSnapshotSafetyRevision() {},
    setIsSlideMutationPending() {},
    onEditModeChange(v) {},
    onEditModeChangeRef: { current: v => { state.isEditMode = v } },
    onSlideChangeRef: { current: n => { state.slideChanges.push(n) } },
    onTextBoxSelected: () => { state.onTextBoxSelectedCalls++ },
    onTextBoxDeselected() {},
    onElementSelected: () => { state.onElementSelectedCalls++ },
    onElementDeselected() {},
    onElementDeleted() {},
    onElementMoved: () => { state.onElementMovedCalls++ },
    onRefineElementRequested: () => { state.onRefineElementCalls++ },
    onTemplateModeChange: v => { state.onTemplateModeCalls.push(v) },
    onOpenGenerationPanel: t => { state.onOpenGenerationCalls.push(t) },
    iframeRef: { current: iframe },
    containerRef: { current: { requestFullscreen: async () => { state.fullscreenRequested++ } } },
    presentFrameRef: { current: null },
    presentViewOnlyActiveRef: { current: false },
    hasOpenEscapeDialogRef: { current: false },
    viewerInteractionIntentRef: { current: 0 },
    studioSaveRequestRef: { current: null },
    studioComposeLoadRevisionRef: { current: 1 },
    studioSlideNavigationRevisionRef: { current: 0 },
    snapshotSelectionRef: { current: null },
    slideMutationPendingRef: { current: false },
    slideMutationMountRef: { current: { active: true, generation: 1 } },
    renderSlideMutationOwner: { userId: 'u1', presentationId: 'deck-054', sessionId: 'sess-A', deckOwnerSessionId: 'sess-A', source: `${VIEWER_ORIGIN}/p/deck-054` },
    slideMutationOwnerRef: { current: null },
    slideMutationRequestRef: { current: null },
    studioNativeMutationPublicationRef: { current: null },
    studioNativeMutationIntentRef: { current: null },
    studioFormatModeRef: { current: { enabled: false, revision: 0 } },
    studioArrangeSelectionRef: { current: null },
    studioCallCanvas: null,
    retireStudioCallFrame() {},
    nativeSnapshotDirtyRef: { current: false },
    diagramStateTimersRef: { current: new Map() },
    pendingDiagramStatesRef: { current: new Map() },
    studioComposeLoadedFrameRef: { current: null },
    handledWorkflowRef: { current: null },
    chatParityLayoutDone: { current: false },
    presentationId: 'deck-054',
    STUDIO_SLIDE_COUNT_SYNC_ENABLED: false,
    STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED: false,
    STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED: false,
    STUDIO_INSERT_PERSIST_ENABLED: false,
    STUDIO_PRESENT_EXIT_FIX_ENABLED: true,
    STUDIO_PASS3_POLISH_B_ENABLED: false,
    CHAT_ELEMENT_EDIT_ENABLED: true,
    DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS: 5000,
    LAYOUT_ELEMENT_COMMAND_TIMEOUTS: {},
    beginStudioViewerInteraction: () => ({ iframe, isCurrent: () => true, isSourceCurrent: () => true }),
    beginStudioManualSlideNavigation: () => ({ confirm() {}, cancel() {}, capture() {} }),
    captureStudioNativeSlideFrame: () => ({ iframe, isCurrent: () => true, isLogicalCurrent: () => true }),
    captureThumbnailInvalidation: () => () => {},
    captureStudioFormatSelection() {},
    getStudioIntroductionSafety: () => ({ presentationId: 'deck-054', presentationUrl: iframe.src, ready: true, dirty: false, busy: false, error: false }),
    getCommandType: () => 'layout-service',
    isSlideOpViewerAction: () => false,
    shouldEnsureEditModeForPersistence: () => false,
    studioArrangeRaisesOnSelect: () => false,
    studioArrangeOwnsSaveStatus: () => false,
    isDeckSaveRefused: () => false,
    reportOwnDeckEdit() {},
    reportDeckSaveRefused() {},
    publishViewerSaveEvent: ev => { state.saveEvents.push(ev) },
    presentExitDesynced: () => false,
    leaveBrowserFullscreen: async () => { state.fullscreenExited++ },
    ...loadPureModule('lib/present-view-only.ts'),
    isLayoutViewerEvent: () => true,
    resolveRefineElementGenerationConfig: () => null,
    isSlideComposerTraceEnabled: () => false,
    isMatchingSlideComposeCommandResponse: () => false,
    scTrace() {},
    reportLayoutCommandAck() {},
    debugLog() {},
    toast() {},
    confirm: () => true,
    triggerIframeRefresh() {},
    getLayoutServiceUrl: () => VIEWER_ORIGIN,
    document: {
      fullscreenElement: null,
      exitFullscreen: async () => { state.fullscreenExited++ },
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    window: {
      addEventListener(type, fn) { listeners[type]?.add(fn) },
      removeEventListener(type, fn) { listeners[type]?.delete(fn) },
      setTimeout, clearTimeout,
    },
  }
  ctx.slideMutationOwnerRef.current = ctx.renderSlideMutationOwner

  Object.assign(
    ctx,
    loadPureModule('lib/layout-viewer-messaging.ts', ctx),
    loadPureModule('lib/studio-canvas-shortcuts.ts', ctx),
    loadPureModule('lib/diagram-renderer-state.ts', ctx),
  )

  // Extract postCommand, createViewerRequestId, sendCommand from presentation-viewer.tsx
  for (const fnName of ['createViewerRequestId', 'sendCommand', 'postCommand']) {
    let fnNode = null
    const visit = node => {
      if (fnNode) return
      if (ts.isFunctionDeclaration(node) && node.name?.text === fnName) { fnNode = node; return }
      ts.forEachChild(node, visit)
    }
    visit(ast)
    assert.ok(fnNode, `expected function ${fnName} in presentation-viewer.tsx`)
    evalTs(fnNode.getText(ast), ctx, `${fnName}.ts`)
  }

  // Extract real callbacks from PresentationViewer
  const callbackNames = [
    'beginStudioNativeSlideMutation',
    'handleGoToSlide',
    'handleToggleGrid',
    'handleToggleBorders',
    'handleToggleEditModeButton',
    'handleForceSave',
    'ensureEditMode',
    'handleSaveChanges',
    'handleCancelEdits',
    'handleAddSlide',
    'handleDuplicateSlide',
    'handleOpenDeleteDialog',
    'handleOpenBulkDeleteDialog',
    'handleConfirmDelete',
    'handleChangeLayout',
    'handleReorderSlides',
    'handleFormatText',
    'handleInsertTextBox',
    'handleDeleteTextBox',
    'handleUpdateSectionContent',
    'handleSendTextBoxCommand',
    'handleSendElementCommand',
    'captureStudioElementGeneration',
    'handleFullscreen',
  ]
  for (const name of callbackNames) {
    const decl = findVarDecl(ast, name)
    ctx[name] = evalTs(`(${decl.initializer.arguments[0].getText(ast)})`, ctx, `${name}.ts`)
  }
  ctx.handleNextSlide = () => ctx.handleGoToSlide(Math.min(state.totalSlides - 1, state.currentSlide))
  ctx.handlePrevSlide = () => ctx.handleGoToSlide(Math.max(0, state.currentSlide - 2))

  // Mount keydown, save/diagram/refine, textBoxSelected, elementSelected, elementMoved, editModeChanged effects
  const keydownFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes('const handleKeyDown = (e: KeyboardEvent)'))[0]
  const diagSaveFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes('if (isDiagramRendererStateEvent(type))'))[0]
  const tbFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes("if (event.data.type === 'textBoxSelected')"))[0]
  const elFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes("if (event.data.type === 'elementSelected')"))[0]
  const mvFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes("if (event.data.type === 'elementMoved'"))[0]
  const editFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes("event.data?.type !== 'editModeChanged'"))[0]
  const closeFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes('const entered = buildMutating && !prevBuildMutatingRef.current'))[0]
  const workflowFx = findUseEffects(ast, c => c.arguments[0].getText(ast).includes("studioWorkflowRequest.action === 'master'"))[0]

  ctx.prevBuildMutatingRef = { current: false }
  evalTs(`(${keydownFx.arguments[0].getText(ast)})()`, ctx)
  evalTs(`(${diagSaveFx.arguments[0].getText(ast)})()`, ctx)
  evalTs(`(${tbFx.arguments[0].getText(ast)})()`, ctx)
  evalTs(`(${elFx.arguments[0].getText(ast)})()`, ctx)
  evalTs(`(${mvFx.arguments[0].getText(ast)})()`, ctx)
  evalTs(`(${editFx.arguments[0].getText(ast)})()`, ctx)

  const runCloseFx = () => evalTs(`(${closeFx.arguments[0].getText(ast)})()`, ctx)
  const runWorkflowFx = req => evalTs(`(${workflowFx.arguments[0].getText(ast)})()`, {
    ...ctx,
    viewerIsReady: true,
    studioWorkflowRequest: req,
    templateModeOn: false,
    templateBuilderEnabled: true,
    templateSelectionLocked: false,
  })

  // Extract chatParityViewerLive and chatParityWorkspaceLive assignments
  let viewerParityExpr = null
  let workspaceParityExpr = null
  const visitParity = node => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const lhs = node.left.getText(ast)
      if (lhs === 'chatParityViewerLive.current') viewerParityExpr = node.right.getText(ast)
      if (lhs === 'chatParityWorkspaceLive.current') workspaceParityExpr = node.right.getText(ast)
    }
    ts.forEachChild(node, visitParity)
  }
  visitParity(ast)
  assert.ok(viewerParityExpr && workspaceParityExpr, 'expected chatParityViewerLive and chatParityWorkspaceLive')
  const { studioToolbarDisabledReason } = loadPureModule('lib/studio-disabled-reasons.ts')
  const getChatParity = () => {
    const scope = {
      ...ctx,
      chatParityViewerOn: true,
      viewerIsReady: true,
      railShown: true,
      studioTabPausedHint: undefined,
      templateModeOn: false,
      isSlideMutationPending: false,
      isSaving: false,
      get saveStatus() { return state.saveStatus },
      activeVersion: 'final',
      strawmanPreviewUrl: null,
      finalPresentationUrl: null,
      templateBuilderEnabled: true,
      templateModeAvailable: true,
      ADD_SLIDE_V2_ENABLED: false,
      addSlideV2Settings: undefined,
      chatParityViewerMod: { current: { addBlankSlide: async () => { posted.push({ msg: { action: 'addBlankSlide' } }); return true } } },
      onVersionSwitch() {},
      handleToggleOverview() {},
      studioToolbarDisabledReason,
    }
    return {
      viewer: evalTs(`(${viewerParityExpr})`, scope),
      workspace: evalTs(`(${workspaceParityExpr})`, scope),
    }
  }

  return {
    ctx,
    state,
    posted,
    presentPosted,
    iframeWindow,
    presentIframe,
    VIEWER_ORIGIN,
    MockEl,
    MockInput,
    MockTextArea,
    runCloseFx,
    runWorkflowFx,
    getChatParity,
    dispatchKey(key, opts = {}) {
      const ev = {
        key,
        ctrlKey: Boolean(opts.ctrlKey),
        metaKey: Boolean(opts.metaKey),
        altKey: Boolean(opts.altKey),
        shiftKey: Boolean(opts.shiftKey),
        defaultPrevented: Boolean(opts.defaultPrevented),
        isComposing: Boolean(opts.isComposing),
        keyCode: opts.keyCode ?? (key === 'Escape' ? 27 : 0),
        target: opts.target || new MockEl(),
        preventDefault() { this.defaultPrevented = true },
      }
      for (const fn of [...listeners.keydown]) fn(ev)
      return ev
    },
    dispatchIframeMessage(data) {
      for (const fn of [...listeners.message]) {
        fn({ origin: VIEWER_ORIGIN, source: iframeWindow, data })
      }
    },
  }
}

await check('buildReadOnly at slide 3 of 6: strip navigation works; keyboard, chat-command, beginStudioNativeSlideMutation, Present, Delete, panels, and frame edits send NOTHING; save acks stay untouched', async () => {
  const h = createViewerHarness()
  h.state.isGenerating = false // Narration build: overlay is OFF!
  h.state.isBuildMutating = true
  h.state.currentSlide = 3
  h.state.totalSlides = 6

  // 1. Slide navigation via strip (handleGoToSlide) WORKS!
  await h.ctx.handleGoToSlide(4) // slide 5 of 6
  assert.equal(h.state.currentSlide, 5)
  assert.equal(h.posted.length, 1)
  assert.equal(h.posted[0].msg.action, 'goToSlide')
  assert.equal(h.posted[0].msg.params.index, 4)
  await h.ctx.handleGoToSlide(2) // back to slide 3 of 6
  assert.equal(h.state.currentSlide, 3)
  h.posted.length = 0

  // 2. Keyboard entry: E, G, B, Ctrl+S send NOTHING
  h.state.isEditMode = false
  h.dispatchKey('e')
  h.dispatchKey('E')
  h.dispatchKey('g')
  h.dispatchKey('b')
  h.dispatchKey('s', { ctrlKey: true })
  h.dispatchKey('s', { metaKey: true })
  await Promise.resolve()
  assert.equal(h.posted.length, 0, 'keyboard shortcuts must send 0 commands during build')

  // 3. beginStudioNativeSlideMutation & all slide/element CRUD handlers send NOTHING
  assert.equal(h.ctx.beginStudioNativeSlideMutation('delete'), null, 'beginStudioNativeSlideMutation must return null during build')
  await h.ctx.handleAddSlide('L25')
  await h.ctx.handleDuplicateSlide(2)
  h.ctx.handleOpenDeleteDialog(2)
  assert.equal(h.state.showDeleteDialog, false)
  h.ctx.handleOpenBulkDeleteDialog([1, 2])
  assert.equal(h.state.showDeleteDialog, false)
  h.state.slidesToDelete = [2]
  await h.ctx.handleConfirmDelete()
  await h.ctx.handleChangeLayout(2, 'L25')
  await h.ctx.handleReorderSlides(2, 4)
  assert.equal(await h.ctx.handleFormatText({ bold: true }), false)
  await h.ctx.handleInsertTextBox()
  h.state.selectedTextBoxId = 'tb-1'
  await h.ctx.handleDeleteTextBox()
  assert.equal(await h.ctx.handleUpdateSectionContent(2, 'sec-1', 'x'), false)
  await assert.rejects(() => h.ctx.handleSendTextBoxCommand('updateTextBox', {}), err => err.message === EXACT_REASON)
  await assert.rejects(() => h.ctx.handleSendElementCommand('deleteSlides', { indices: [2] }), err => err.message === EXACT_REASON)
  assert.equal(h.ctx.captureStudioElementGeneration(), null)
  assert.equal(await h.ctx.ensureEditMode(), false)
  await h.ctx.handleSaveChanges()
  await h.ctx.handleCancelEdits()
  await h.ctx.handleToggleGrid()
  await h.ctx.handleToggleBorders()
  await h.ctx.handleToggleEditModeButton(true)
  await h.ctx.handleToggleEditModeButton()
  // Present blocked
  await h.ctx.handleFullscreen()
  assert.equal(h.state.fullscreenRequested, 0)
  assert.equal(h.posted.length, 0, 'all authoring/Present/Delete handlers must send 0 commands during build')

  // 4. Chat-command entry (chatParityViewerLive & chatParityWorkspaceLive)
  const parity = h.getChatParity()
  assert.equal(parity.viewer.state.building, true)
  assert.equal(parity.viewer.state.slideReason, EXACT_REASON)
  assert.equal(parity.workspace.state.mode.blocked, EXACT_REASON)
  await parity.viewer.actions.present()
  parity.viewer.actions.toggleGrid()
  await parity.viewer.actions.toggleBorders()
  await parity.viewer.actions.save()
  await parity.viewer.actions.discard()
  assert.equal(await parity.viewer.actions.addBlank(3), false)
  assert.equal(await parity.viewer.actions.changeLayout(2, 'L25'), false)
  await parity.viewer.actions.setEditing(true)
  parity.workspace.actions.setTemplateMode(true)
  assert.equal(h.state.fullscreenRequested, 0)
  assert.equal(h.state.onTemplateModeCalls.length, 0)
  assert.equal(h.posted.length, 0, 'chat-command authoring actions must send 0 commands during build')
  // Navigation via chat parity still works!
  await parity.viewer.actions.goTo(0)
  assert.equal(h.state.currentSlide, 1)
  assert.equal(h.posted.length, 1)
  assert.equal(h.posted[0].msg.action, 'goToSlide')
  h.posted.length = 0

  // 5. Panel entry (studioWorkflowRequest) blocked during build
  h.runWorkflowFx({ key: 'wf-1', action: 'master' })
  h.runWorkflowFx({ key: 'wf-2', action: 'theme' })
  h.runWorkflowFx({ key: 'wf-3', action: 'templates' })
  assert.equal(h.state.showPresentationSettings, false)
  assert.equal(h.state.showThemePanel, false)
  assert.equal(h.state.toolbarTemplateMenuOpen, false)

  // 6. Direct frame edit events blocked, editModeChanged(true) forced back to exitEditMode, save acks STAY UNTOUCHED!
  h.dispatchIframeMessage({ type: 'textBoxSelected', elementId: 'tb-1', formatting: null })
  h.dispatchIframeMessage({ type: 'elementSelected', elementId: 'el-1', elementType: 'chart', properties: {} })
  h.dispatchIframeMessage({ type: 'elementMoved', elementId: 'el-1', gridRow: '2/6', gridColumn: '3/9' })
  h.dispatchIframeMessage({ type: 'refineElementRequested', elementId: 'el-1', elementType: 'chart' })
  h.dispatchIframeMessage({ type: 'diagramStateChanged', elementId: 'd-1', action: 'taskColumnResize', value: 120 })
  await Promise.resolve()
  assert.equal(h.state.onTextBoxSelectedCalls, 0)
  assert.equal(h.state.onElementSelectedCalls, 0)
  assert.equal(h.state.onElementMovedCalls, 0)
  assert.equal(h.state.onRefineElementCalls, 0)
  assert.equal(h.posted.length, 0, 'direct frame edit events must send 0 commands during build')

  // Save acknowledgements stay untouched!
  h.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'saved', hasPendingChanges: false })
  assert.equal(h.state.saveStatus, 'saved')
  assert.equal(h.state.saveEvents.length, 1)
  assert.equal(h.state.saveEvents[0].status, 'saved')

  // Incoming editModeChanged(true) during build immediately posts exitEditMode
  h.dispatchIframeMessage({ type: 'editModeChanged', isEditing: true })
  assert.equal(h.state.isEditMode, false)
  assert.equal(h.posted.length, 1)
  assert.equal(h.posted[0].msg.action, 'exitEditMode')
  h.posted.length = 0

  // 7. Entry-close effect closes open viewer mutation panels and exits edit mode
  h.state.isBuildMutating = false
  h.runCloseFx()
  h.state.showDeleteDialog = true
  h.state.showTemplateSave = true
  h.state.showTemplateIngest = true
  h.state.showPresentationSettings = true
  h.state.showThemePanel = true
  h.state.showVersionHistory = true
  h.state.toolbarTemplateMenuOpen = true
  h.state.toolbarTemplatePickerOpen = true
  h.state.isEditMode = true
  h.state.isBuildMutating = true
  h.runCloseFx()
  assert.equal(h.state.showDeleteDialog, false)
  assert.equal(h.state.showTemplateSave, false)
  assert.equal(h.state.showTemplateIngest, false)
  assert.equal(h.state.showPresentationSettings, false)
  assert.equal(h.state.showThemePanel, false)
  assert.equal(h.state.showVersionHistory, false)
  assert.equal(h.state.toolbarTemplateMenuOpen, false)
  assert.equal(h.state.toolbarTemplatePickerOpen, false)
  assert.equal(h.state.studioFormatSelection, null)
  assert.equal(h.state.isEditMode, false)
  assert.equal(h.posted.some(p => p.msg.action === 'exitEditMode'), true)
  h.posted.length = 0

  // 8. Existing element generation lease captured BEFORE build immediately refuses sends once build starts!
  h.state.isBuildMutating = false
  const lease = h.ctx.captureStudioElementGeneration()
  assert.ok(lease && lease.isCurrent(), 'lease captured while unlocked must be current')
  h.state.isBuildMutating = true
  assert.equal(lease.isCurrent(), false, 'lease must retire immediately when build starts')
  await assert.rejects(() => lease.sendElementCommand('insertTable', {}), /changed during element generation/)
  assert.equal(h.posted.length, 0)

  // 9. stoppedUnlock: once isBuildMutating flips false, controls/handlers unlock cleanly!
  h.state.isBuildMutating = false
  assert.ok(h.ctx.beginStudioNativeSlideMutation('delete'), 'beginStudioNativeSlideMutation must unlock after build ends')
  h.ctx.slideMutationRequestRef.current = null
  h.ctx.slideMutationPendingRef.current = false
  await h.ctx.handleFullscreen()
  assert.equal(h.state.fullscreenRequested, 1, 'Present must unlock after build ends')
  h.state.isFullscreen = false
  h.dispatchKey('g')
  assert.equal(h.posted.some(p => p.msg.action === 'showGridOverlay'), true, 'keyboard shortcut must unlock after build ends')
  h.posted.length = 0
  await h.ctx.handleDuplicateSlide(2)
  assert.equal(h.posted.some(p => p.msg.action === 'duplicateSlide'), true, 'CRUD must unlock after build ends')
})

await check('PresentationViewer JSX: SlideThumbnailStrip disables CRUD/DnD while keeping onSlideClick; direct frame guard shield is bg-transparent with exact copy; outer wrappers stay on isGenerating only', () => {
  // SlideThumbnailStrip props
  const stripEl = findJsxElement(viewerAst, 'SlideThumbnailStrip')[0]
  assert.ok(stripEl, 'PresentationViewer must render SlideThumbnailStrip')
  assert.ok(jsxAttrText(stripEl, 'onSlideClick', viewerAst).includes('handleGoToSlide'), 'strip navigation must stay wired')
  assert.equal(jsxAttrText(stripEl, 'onDuplicateSlide', viewerAst), 'buildMutating ? undefined : handleDuplicateSlide')
  assert.equal(jsxAttrText(stripEl, 'onDeleteSlide', viewerAst), 'buildMutating ? undefined : handleOpenDeleteDialog')
  assert.equal(jsxAttrText(stripEl, 'onDeleteSlides', viewerAst), 'buildMutating ? undefined : handleOpenBulkDeleteDialog')
  assert.equal(jsxAttrText(stripEl, 'onChangeLayout', viewerAst), 'buildMutating ? undefined : handleChangeLayout')
  assert.equal(jsxAttrText(stripEl, 'onReorderSlides', viewerAst), 'buildMutating ? undefined : handleReorderSlides')
  assert.equal(jsxAttrText(stripEl, 'onRefineSlide', viewerAst), 'buildMutating ? undefined : onRefineSlide')
  assert.equal(jsxAttrText(stripEl, 'enableDragDrop', viewerAst), '!buildMutating')

  // Direct frame editing guard shield: transparent (0 slide pixel changes) + exact reason
  assert.ok(viewerSource.includes('data-studio-build-write-guard="true"'), 'frame write guard shield must exist')
  assert.ok(viewerSource.includes('className="absolute inset-0 z-10 cursor-not-allowed bg-transparent"'), 'guard shield must be bg-transparent for 0 slide pixel changes')

  // Outer toolbar wrappers remain on isGenerating (not buildMutating) so hover tooltips work & slide counter stays crisp
  assert.ok(viewerSource.includes('<div data-studio-v4-authoring="true" className={cn(isGenerating && "pointer-events-none opacity-50")}>'))
  assert.ok(viewerSource.includes('<div data-studio-slide-controls="true" role="group" aria-label="Presentation controls" className={cn(isGenerating && "pointer-events-none opacity-50")}'))

  // Exact copy wired on Present, Add Slide, Add Element, Format, Template, Theme, Mode->Edit, Show->Grids/Borders/Master, Replace picture, Rail Add Slide, VersionHistoryPanelV2 (gated by studioBuildGuardEnabled!)
  assert.ok(viewerSource.includes("const studioBuildGuardEnabled = process.env.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED === 'true'"))
  assert.ok(viewerSource.includes("const BUILD_MUTATING_REASON = 'Available when the build ends.'"))
  assert.ok(viewerSource.includes('building={studioBuildGuardEnabled ? buildMutating : Boolean(isGenerating)} buildingReason={studioBuildGuardEnabled ? BUILD_MUTATING_REASON : undefined} canRestore={studioBuildGuardEnabled ? () => !isBuildMutatingRef.current : undefined}'))
  assert.ok(viewerSource.includes('reason: buildMutating ? BUILD_MUTATING_REASON : railAddSlideGate.reason'))
  assert.ok(viewerSource.includes('reason={buildMutating ? BUILD_MUTATING_REASON : replacePicture.reason}'))

  // Rail addSlideState contract
  const { railAddSlideState } = loadPureModule('lib/studio-rail-add-slide.ts', {
    require: () => loadPureModule('lib/studio-disabled-reasons.ts'),
  })
  const gate = railAddSlideState({
    panelAvailable: true,
    viewerIsReady: true,
    templateModeOn: false,
    slideMutationPending: false,
    building: true,
    disabledReasons: true,
  })
  assert.equal(gate.disabled, true)
})

await check('VersionHistoryPanelV2 real component: history readable during build, Restore disabled with "Available when the build ends.", stale confirm closure blocked via canRestore ref, unlocks on stoppedUnlock', async () => {
  const VIEWER_ORIGIN = 'https://layout.example.test'
  const posted = []
  const msgListeners = new Set()
  const iframeListeners = new Set()
  const iframeWindow = {
    postMessage(msg, origin) {
      posted.push({ msg, origin })
      if (msg?.action === 'getVersionHistory') {
        queueMicrotask(() => {
          for (const fn of [...msgListeners]) {
            fn({
              origin: VIEWER_ORIGIN,
              source: iframeWindow,
              data: {
                action: msg.action,
                requestId: msg.requestId,
                success: true,
                currentVersionId: 'v2',
                versions: [
                  { version_id: 'v2', created_at: '2027-01-01T12:00:00Z', created_by: 'user', change_summary: 'Current' },
                  { version_id: 'v1', created_at: '2027-01-01T11:55:00Z', created_by: 'user', change_summary: 'Earlier' },
                ],
              },
            })
          }
        })
      } else if (msg?.action === 'forceSave' || msg?.action === 'restoreVersion') {
        queueMicrotask(() => {
          for (const fn of [...msgListeners]) {
            fn({ origin: VIEWER_ORIGIN, source: iframeWindow, data: { action: msg.action, requestId: msg.requestId, success: true } })
          }
          if (msg.action === 'forceSave') {
            for (const fn of [...msgListeners]) {
              fn({ origin: VIEWER_ORIGIN, source: iframeWindow, data: { type: 'saveStatusChanged', status: 'saved', hasPendingChanges: false } })
            }
          }
        })
      }
    },
  }
  const iframe = {
    src: `${VIEWER_ORIGIN}/p/deck-054`,
    contentWindow: iframeWindow,
    addEventListener(t, fn) { if (t === 'load') iframeListeners.add(fn) },
    removeEventListener(t, fn) { if (t === 'load') iframeListeners.delete(fn) },
  }
  const globals = {
    window: {
      addEventListener(t, fn) { if (t === 'message') msgListeners.add(fn) },
      removeEventListener(t, fn) { if (t === 'message') msgListeners.delete(fn) },
      setTimeout, clearTimeout,
    },
    document: { activeElement: null },
    process: { env: {} },
    setTimeout, clearTimeout,
    URL,
  }
  const loader = createModuleLoader({
    root: repo,
    globals,
    stubs: { ...(await esmPackages(repo)), react: React, 'lucide-react': lucideStub(React) },
  })
  const { VersionHistoryPanelV2 } = loader.load(BUILD_GUARD_054_VERSIONS_V2)

  const isBuildMutatingRef = { current: true }
  const iframeRef = { current: iframe }
  const root = new Root()
  const flushRoot = async (ms = 20) => {
    for (let i = 0; i < 4; i++) {
      root.flush()
      await new Promise(r => setTimeout(r, Math.max(5, Math.floor(ms / 4))))
      root.flush()
    }
  }
  const renderPanel = async building => {
    root.setElement(React.createElement(VersionHistoryPanelV2, {
      isOpen: true,
      onClose() {},
      iframeRef,
      viewerOrigin: VIEWER_ORIGIN,
      deckKey: 'deck-054',
      building,
      buildingReason: EXACT_REASON,
      canRestore: () => !isBuildMutatingRef.current,
      studio: true,
    }))
    await flushRoot(24)
  }

  // 1. Mount during build: list loads (viewing works!), Restore is disabled with EXACT_REASON!
  await renderPanel(true)
  const textWhileBuilding = textOf(root.tree)
  assert.ok(textWhileBuilding.includes(EXACT_REASON), `panel must show "${EXACT_REASON}" while building`)
  assert.ok(textWhileBuilding.includes('Earlier'), 'version list must remain readable during build')
  const buttonsDuringBuild = hostNodes(root.tree).filter(n => n.type === 'button')
  const restoreBtnDuringBuild = buttonsDuringBuild.find(b => textOf(b).includes('Restore'))
  assert.ok(restoreBtnDuringBuild, 'Restore button must be rendered')
  assert.equal(restoreBtnDuringBuild.props.disabled, true, 'Restore button must be disabled during build')
  assert.equal(restoreBtnDuringBuild.props.title, EXACT_REASON, 'Restore button title must explain "Available when the build ends."')

  // 2. Unlock (building=false): open confirm dialog, capture stale confirm onClick closure, flip ref=true WITHOUT re-render!
  isBuildMutatingRef.current = false
  await renderPanel(false)
  assert.equal(textOf(root.tree).includes(EXACT_REASON), false, 'blocked reason must disappear once unlocked')
  const restoreBtnUnlocked = hostNodes(root.tree).filter(n => n.type === 'button').find(b => textOf(b).includes('Restore'))
  assert.equal(restoreBtnUnlocked.props.disabled, false, 'Restore button must unlock after build ends')
  restoreBtnUnlocked.props.onClick()
  await flushRoot(16)
  const confirmBtn = hostNodes(root.tree).filter(n => n.type === 'button').find(b => textOf(b) === 'Restore this version')
  assert.ok(confirmBtn, 'confirm button must appear when unlocked')

  // Now flip isBuildMutatingRef.current = true BEFORE React re-renders and invoke stale confirm closure!
  posted.length = 0
  isBuildMutatingRef.current = true
  await confirmBtn.props.onClick()
  await flushRoot(16)
  assert.equal(posted.length, 0, 'stale confirm closure must send 0 forceSave/restoreVersion messages once isBuildMutatingRef flips true!')

  // Re-render with building=true: confirmation box closes!
  await renderPanel(true)
  assert.equal(hostNodes(root.tree).some(n => n.type === 'button' && textOf(n) === 'Restore this version'), false, 'confirmation box must close when building becomes true')

  // 3. stoppedUnlock: flip ref=false, building=false, confirm restore (with pending edit so forceSave + restoreVersion both fire!)
  isBuildMutatingRef.current = false
  await renderPanel(false)
  for (const fn of [...msgListeners]) {
    fn({ origin: VIEWER_ORIGIN, source: iframeWindow, data: { type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true } })
  }
  hostNodes(root.tree).filter(n => n.type === 'button').find(b => textOf(b).includes('Restore')).props.onClick()
  await flushRoot(16)
  posted.length = 0
  await hostNodes(root.tree).filter(n => n.type === 'button').find(b => textOf(b) === 'Restore this version').props.onClick()
  await flushRoot(32)
  const actions = posted.map(p => p.msg?.action)
  assert.ok(actions.includes('forceSave') && actions.includes('restoreVersion'), `unlocked restore must send forceSave + restoreVersion, got ${JSON.stringify(actions)}`)

  // 4. CA2-2427 OFF parity: when buildingReason & canRestore are omitted (switch OFF), VersionHistoryPanelV2 shows original pre-054 copy!
  root.setElement(React.createElement(VersionHistoryPanelV2, {
    isOpen: true,
    onClose() {},
    iframeRef,
    viewerOrigin: VIEWER_ORIGIN,
    deckKey: 'deck-054',
    building: true,
    buildingReason: undefined,
    canRestore: undefined,
    studio: true,
  }))
  await flushRoot(24)
  const offText = textOf(root.tree)
  assert.equal(offText.includes(EXACT_REASON), false, 'switch OFF must not override VersionHistoryPanelV2 copy with 054 copy')
  assert.ok(offText.includes('Restore is available when your deck has finished building.'), `switch OFF must preserve pre-054 VersionHistoryPanelV2 blockedReason, got: ${offText}`)
  root.unmount()
})

// ============================================================================
// 4. CA2-2435 §C — Six Independent Row Proofs (exact 'true') + Edit-Again Recovery
// ============================================================================
console.log('4. CA2-2435 §C: six independent row proofs (exact "true") + edit-again recovery after each')

/** Proves a real edit succeeds on BOTH PresentationViewer and page.tsx handlers when unlocked. */
async function assertRealEditAccepted(label) {
  const vh = createViewerHarness(viewerSource, { guardEnabled: true })
  vh.state.isBuildMutating = false
  vh.state.isGenerating = false
  vh.state.isEditMode = true
  // 1. Viewer native slide mutation lease + duplicateSlide command reaches iframe
  const lease = vh.ctx.beginStudioNativeSlideMutation('duplicate')
  assert.ok(lease, `${label}: beginStudioNativeSlideMutation must succeed after unlock`)
  vh.ctx.slideMutationRequestRef.current = null
  vh.ctx.slideMutationPendingRef.current = false
  await vh.ctx.handleDuplicateSlide(1)
  assert.ok(vh.posted.some(p => p.msg.action === 'duplicateSlide'), `${label}: real duplicateSlide edit must post to iframe`)
  // 2. Keyboard Ctrl+S forceSave reaches iframe
  vh.posted.length = 0
  vh.dispatchKey('s', { ctrlKey: true })
  await Promise.resolve()
  assert.ok(vh.posted.some(p => p.msg.action === 'forceSave'), `${label}: real Ctrl+S edit save must post to iframe`)
  // 3. Page drawer submit (handleApprovedTextLabsGenerate) succeeds
  let textLabsCalls = 0
  const approvedDecl = findVarDecl(pageAst, 'handleApprovedTextLabsGenerate')
  const approvedFn = evalTs(`(${approvedDecl.initializer.arguments[0].getText(pageAst)})`, {
    isBuildMutatingRef: { current: false },
    BUILD_MUTATING_REASON: EXACT_REASON,
    effectivePresentationId: 'pres-1',
    studioShell: true,
    studioPartialLocalWorkRef: { current: new Set() },
    studioPartialMountedRef: { current: true },
    setStudioPartialRevision() {},
    saveSessionOnFirstAction() {},
    layoutServiceApis: { sendElementCommand: async () => ({ success: true }) },
    generationPanel: { setError() {} },
    handleTextLabsGenerate: async () => { textLabsCalls++; return { status: 'inserted', presentationId: 'pres-1', slideIndex: 1, elementIds: ['el-edit-1'] } },
    toast() {},
  })
  const res = await approvedFn({ slideIndex: 1 }, 'generate')
  assert.equal(res.status, 'inserted', `${label}: real drawer edit must be accepted`)
  assert.equal(textLabsCalls, 1)
}

/**
 * Mounts the REAL hooks/use-deckster-websocket-v2.ts + REAL hooks/use-build-narration.ts +
 * REAL AST-extracted page.tsx onMessage, handleActionClick, and isBuildMutating in an offline
 * virtual-clock harness with zero network.
 */
async function createRealHooksHarness({ guardEnvValue = 'true', sessionId = 'sess-054', extraEnv = {}, existingStorage = null } = {}) {
  const processEnv = {
    ...UAT_OTHER_SETTINGS,
    ...extraEnv,
  }
  if (guardEnvValue === undefined) {
    delete processEnv.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED
  } else {
    processEnv.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED = guardEnvValue
  }
  const env = createEnvironment({ processEnv })
  if (existingStorage) {
    for (const [k, v] of existingStorage.entries()) env.sessionStorage.setItem(k, v)
  }
  const toasts = []
  const authUser = { id: 'user-054', email: 'user-054@example.invalid' }
  const loader = createModuleLoader({
    root: repo,
    globals: env.globals,
    stubs: { ...(await esmPackages(repo)), react: React, 'lucide-react': lucideStub(React) },
    fileStubs: {
      'hooks/use-auth': { useAuth: () => ({ user: authUser, isLoading: false }) },
      'hooks/use-toast': { toast: t => toasts.push(t), useToast: () => ({ toast: t => toasts.push(t) }) },
    },
  })
  const wsMod = loader.load(BUILD_GUARD_054_WS_HOOK)
  const narMod = loader.load(BUILD_GUARD_054_NARRATION_HOOK)

  // Extract real page.tsx onMessage and handleActionClick callbacks
  let onMessageNode = null
  const visitWsOpt = node => {
    if (onMessageNode) return
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'useDecksterWebSocketV2') {
      const arg = node.arguments[0]
      if (arg && ts.isObjectLiteralExpression(arg)) {
        for (const prop of arg.properties) {
          if (ts.isPropertyAssignment(prop) && prop.name.getText(pageAst) === 'onMessage') {
            onMessageNode = prop.initializer
            return
          }
        }
      }
    }
    ts.forEachChild(node, visitWsOpt)
  }
  visitWsOpt(pageAst)
  assert.ok(onMessageNode, 'page.tsx useDecksterWebSocketV2.onMessage must exist')
  const onMessageSrc = `(${onMessageNode.getText(pageAst)})`
  const handleActionClickDecl = findVarDecl(pageAst, 'handleActionClick')
  const handleActionClickSrc = `(${handleActionClickDecl.initializer.arguments[0].getText(pageAst)})`
  const settledFxNode = findUseEffects(pageAst, call => call.arguments[0].getText(pageAst).includes('const settledOrReleased = studioBuildGuardEnabled'))[0]
  const settledFxSrc = `(${settledFxNode.arguments[0].getText(pageAst)})`

  const buildStateSyncCalls = []
  const probe = { latest: null }

  function ProbeHost() {
    const R = React
    const [isGeneratingFinal, setIsGeneratingFinal] = R.useState(false)
    const [isGeneratingStrawman, setIsGeneratingStrawman] = R.useState(false)
    const [templateReuseAwaitingInput, setTemplateReuseAwaitingInput] = R.useState(false)
    const [userMessages, setUserMessages] = R.useState([])
    const [narrationCenterStageOverride, setNarrationCenterStageOverride] = R.useState(null)
    const isGeneratingFinalRef = R.useRef(false)
    isGeneratingFinalRef.current = isGeneratingFinal
    const buildNarrationHandlersRef = R.useRef({})
    const prevBuildSettledRef = R.useRef(false)
    const answeredActionsRef = R.useRef(new Set())
    const actionSubmissionPendingRef = R.useRef(new Set())
    const userMessageIdsRef = R.useRef(new Set())
    const questionSubmissionScopeRef = R.useRef({
      active: true, generation: 1, sessionId, userId: authUser.id,
    })

    const onMessage = evalTs(onMessageSrc, {
      process: env.globals.process,
      observeThemeRestoreFrame: () => false,
      latestThemeSyncRequestRef: { current: null },
      isThemeSyncTerminal: () => false,
      clearThemeSyncTimeout() {},
      themeSyncRef: { current: { status: 'idle' } },
      applyThemeSyncResponse: c => c,
      themeSelectionChangedLocallyRef: { current: false },
      commitThemeSync() {},
      isGeneratingFinalRef,
      setIsGeneratingFinal,
      setIsGeneratingStrawman,
      setTemplateReuseAwaitingInput,
      Boolean,
    })

    const ws = wsMod.useDecksterWebSocketV2({
      autoConnect: true,
      existingSessionId: sessionId,
      reconnectOnError: true,
      maxReconnectAttempts: 4,
      reconnectDelay: 1500,
      onMessage,
      onBuildPhase: payload => buildNarrationHandlersRef.current.onBuildPhase?.(payload),
      onBuildEvent: payload => buildNarrationHandlersRef.current.onBuildEvent?.(payload),
      onSlideBuilt: message => buildNarrationHandlersRef.current.onSlideBuilt?.(message.payload),
      onBuildStateSync: buildState => {
        buildStateSyncCalls.push(buildState)
        buildNarrationHandlersRef.current.onBuildStateSync?.(buildState)
      },
    })

    const narrationHook = narMod.useBuildNarration({
      enabled: true,
      sessionId,
      messages: ws.messages,
      currentStatus: ws.currentStatus,
      slideStructure: ws.slideStructure,
      isGeneratingFinal,
      isGeneratingStrawman,
      finalPresentationUrl: ws.finalPresentationUrl,
      finalPresentationId: ws.finalPresentationId,
      keepStoppedOnFinalUrl: env.globals.process.env.NEXT_PUBLIC_STUDIO_BUILD_RESUME_FIX === 'true',
      endUnbackedBuild: env.globals.process.env.NEXT_PUBLIC_STUDIO_BUILD_FAILURE_END === 'true',
      buildGuardEnabled: env.globals.process.env.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED === 'true',
    })

    R.useEffect(() => {
      buildNarrationHandlersRef.current = {
        onBuildPhase: narrationHook.onBuildPhase,
        onBuildEvent: narrationHook.onBuildEvent,
        onSlideBuilt: narrationHook.onSlideBuilt,
        onBuildStateSync: narrationHook.syncBuildState,
      }
    }, [narrationHook.onBuildPhase, narrationHook.onBuildEvent, narrationHook.onSlideBuilt, narrationHook.syncBuildState])

    // Also mirror page.tsx strawmanPreviewUrl -> setIsGeneratingStrawman(false)
    R.useEffect(() => {
      if (ws.strawmanPreviewUrl && isGeneratingStrawman) {
        setIsGeneratingStrawman(false)
      }
    }, [ws.strawmanPreviewUrl, isGeneratingStrawman])

    const buildNarration = narrationHook.narration
    const effectiveCenterStage = narrationCenterStageOverride
      ?? (buildNarration.buildPresentationId && !['idle', 'planning', 'strawman', 'awaiting_user', 'complete'].includes(buildNarration.phase)
        ? 'final_fill'
        : 'default')
    const guard = evalPageGuard({
      env: env.globals.process.env,
      currentSessionId: sessionId,
      wsSessionId: ws.sessionId || sessionId,
      currentSessionIdRef: { current: sessionId },
      effectiveBuildNarrationEnabled: true,
      buildNarration,
      isGeneratingFinal,
      isGeneratingStrawman,
      currentStatus: ws.currentStatus,
      narrationCenterStage: effectiveCenterStage,
    })

    // Run real settled/stop-timeout clear useEffect from page.tsx
    R.useEffect(() => {
      evalTs(`${settledFxSrc}()`, {
        studioBuildGuardEnabled: guard.studioBuildGuardEnabled,
        narrationSettledForDisplayedSession: guard.narrationSettledForDisplayedSession,
        buildGuardStopReleased: guard.buildGuardStopReleased,
        prevBuildSettledRef,
        setIsGeneratingFinal,
        setIsGeneratingStrawman,
        setTemplateReuseAwaitingInput,
      })
    }, [guard.studioBuildGuardEnabled, guard.narrationSettledForDisplayedSession, guard.buildGuardStopReleased])

    const handleActionClick = evalTs(handleActionClickSrc, {
      process: env.globals.process,
      STUDIO_AGENT_MODE_ENABLED: false,
      voiceOriginatedSend: () => false,
      agentVoiceModeRef: { current: null },
      agentBuildModeRef: { current: null },
      questionSubmissionScopeRef,
      currentSessionId: sessionId,
      wsSessionId: ws.sessionId || sessionId,
      actionSubmissionPendingRef,
      session: {
        answeredActionsRef,
        userMessageIdsRef,
        markStudioUserIntent() {},
        setUserMessages,
      },
      crypto: env.crypto,
      Date: env.globals.Date,
      JSON,
      console: { log() {}, warn() {}, error() {} },
      setPendingActionInput() {},
      setTimeout: env.clock.setTimeout,
      textareaRef: { current: null },
      sendMessageWhenConnected: async () => true,
      researchEnabled: false,
      webSearchEnabled: false,
      extendedGenerationEnabled: true,
      canUseKnowledgeGraph: false,
      knowledgeGraphEnabled: false,
      sessionStoreName: null,
      buildSendOptions: {},
      gdriveLinkedIdsRef: { current: null },
      thinkingLevelRef: { current: null },
      toast: t => toasts.push(t),
      persistence: null,
      setIsGeneratingFinal,
      setIsGeneratingStrawman,
      activeTemplate: null,
      setTemplateReuseAwaitingInput,
    })

    probe.latest = {
      ws,
      narrationHook,
      narration: buildNarration,
      guard,
      isGeneratingFinal,
      isGeneratingStrawman,
      setIsGeneratingFinal,
      setIsGeneratingStrawman,
      setNarrationCenterStageOverride,
      handleActionClick,
    }
    return null
  }

  let root_ = new Root()
  const settle = async () => {
    for (let quiet = 0, rounds = 0; quiet < 2; rounds++) {
      if (rounds > 80) throw new Error('realHooksHarness did not settle')
      await env.macrotask()
      quiet = root_ && root_.flush() ? 0 : quiet + 1
    }
  }
  root_.setElement(React.createElement(ProbeHost))
  await settle()
  const activeSocket = () => env.sockets[env.sockets.length - 1]
  activeSocket().serverOpen()
  await settle()

  return {
    env,
    toasts,
    buildStateSyncCalls,
    get latest() { return probe.latest },
    activeSocket,
    async sendFrame(frame) {
      activeSocket().serverMessage(JSON.stringify({
        message_id: `msg-${Math.random().toString(36).slice(2, 10)}`,
        session_id: sessionId,
        timestamp: new Date(env.clock.now()).toISOString(),
        role: 'assistant',
        ...frame,
      }))
      await settle()
    },
    async advance(ms) {
      await env.clock.advance(ms, settle)
    },
    async act(fn) {
      await fn()
      await settle()
    },
    getStorageSnapshot() {
      const copy = new Map()
      const val = env.sessionStorage.getItem(`deckster_narration_${sessionId}`)
      if (val !== null) copy.set(`deckster_narration_${sessionId}`, val)
      return copy
    },
    async unmount() {
      root_.unmount()
      root_ = null
      await env.clock.advance(0, async () => {})
    },
  }
}

// --- Row 1: AI slide on manual deck ---
await check('CA2-2435 Row 1 (exact true): adding 1 AI slide to a manual deck ignores slide_progress for guard & narration, never starts deck planning or locks after reload, and accepts real edits again', async () => {
  const h = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row1' })
  // Manual deck is open, idle
  assert.equal(h.latest.narration.phase, 'idle')
  assert.equal(h.latest.narration.active, false)
  assert.equal(h.latest.guard.isBuildMutating, false)

  // Single-slide progress arrives while adding 1 AI slide to manual deck
  await h.sendFrame({
    type: 'slide_progress',
    payload: { job_id: 'slide-job-1', stage: 'render', text: 'Designing slide 2…' },
  })
  assert.equal(h.latest.ws.currentStatus?.status, 'generating', 'slide_progress still updates status display')
  assert.equal(h.latest.ws.currentStatus?.source, 'slide_progress', 'slide_progress status must be tagged with source="slide_progress"')
  assert.equal(h.latest.narration.phase, 'idle', 'slide_progress must NEVER transition narration to planning')
  assert.equal(h.latest.narration.active, false, 'slide_progress must NEVER activate deck narration')
  assert.equal(h.latest.guard.isBuildMutating, false, 'slide_progress must NEVER activate deck build guard')
  assert.equal(h.env.sessionStorage.getItem('deckster_narration_sess-row1'), null, 'sessionStorage must stay empty (no leaked planning snapshot)')

  // slide_ready clears currentStatus
  await h.sendFrame({
    type: 'slide_ready',
    payload: { job_id: 'slide-job-1', slide_index: 1, presentation_id: 'manual-deck-1', real_slide_id: 's2' },
  })
  assert.equal(h.latest.ws.currentStatus, null)
  assert.equal(h.latest.narration.phase, 'idle')
  assert.equal(h.latest.guard.isBuildMutating, false)

  // Simulate full browser reload on the same sessionStorage
  const persisted = h.getStorageSnapshot()
  await h.unmount()
  const reloaded = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row1', existingStorage: persisted })
  assert.equal(reloaded.latest.narration.phase, 'idle', 'after reload manual deck must still be idle')
  assert.equal(reloaded.latest.guard.isBuildMutating, false, 'after reload manual deck must NOT be locked')
  await reloaded.unmount()

  // Also test restored stale planning snapshot in sessionStorage: restored planning alone MUST NOT lock!
  const heuristicsLib = loadPureModule(BUILD_GUARD_054_HEURISTICS)
  const stalePlanningSnapshot = heuristicsLib.serializeNarration(
    { ...heuristicsLib.initialNarrationState(), active: true, phase: 'planning', phaseLabel: 'Designing your deck plan…', startedAt: START_MS },
    START_MS,
  )
  const stalePlanningStorage = new Map([['deckster_narration_sess-row1-stale', stalePlanningSnapshot]])
  const hStale = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row1-stale', existingStorage: stalePlanningStorage })
  assert.equal(hStale.latest.narration.phase, 'planning', 'stale snapshot hydrated planning')
  assert.equal(hStale.latest.guard.isBuildMutating, false, 'restored planning alone without thinking/generating status or generating flags MUST NOT lock')
  await hStale.unmount()

  // Contrast: switch OFF preserves pre-054 slide_progress behavior (no source marker)
  const hOff = await createRealHooksHarness({ guardEnvValue: 'false', sessionId: 'sess-row1-off' })
  await hOff.sendFrame({
    type: 'slide_progress',
    payload: { job_id: 'slide-job-off', stage: 'render', text: 'Designing slide 2…' },
  })
  assert.equal('source' in (hOff.latest.ws.currentStatus || {}), false, 'switch OFF must leave slide_progress currentStatus shape identical to pre-054')
  assert.equal(hOff.latest.guard.isBuildMutating, false)
  await hOff.unmount()

  await assertRealEditAccepted('Row 1')
})

// --- Row 2: Accepted slide job during deck build ---
await check('CA2-2435 Row 2 (exact true): deck build starting between slide submit and acceptance retains accepted job, placeholder, and watchdog; dropped slide_ready recovers without a second submit, then accepts real edits again', async () => {
  // Confirm handleSlideComposerAccepted no longer has the early isBuildMutatingRef return, while keeping session & owner checks!
  const acceptedDecl = findVarDecl(pageAst, 'handleSlideComposerAccepted')
  const acceptedSrc = acceptedDecl.initializer.arguments[0].getText(pageAst)
  assert.equal(acceptedSrc.includes('isBuildMutatingRef'), false, 'Row 2: app/builder/page.tsx must NOT discard accepted slide jobs when isBuildMutatingRef is true')
  assert.ok(acceptedSrc.includes('captureStudioSlideComposeSessionOwner'), 'Row 2: session check must be preserved')
  assert.ok(acceptedSrc.includes('captureStudioSlideComposeOwner'), 'Row 2: owner check must be preserved')

  const isBuildMutatingRef = { current: false }
  let fetchCalls = 0
  let resolveFetch = null
  const recordedJobs = {}
  const placeholderAdds = []
  const watchdogsStarted = []
  const pollersStarted = []
  const reloadReasons = []
  const confirmedJobs = []

  const acceptedFn = evalTs(`(${acceptedSrc})`, {
    studioShell: true,
    captureStudioSlideComposeSessionOwner: () => () => true,
    questionSubmissionScopeRef: { current: { sessionId: 'sess-row2' } },
    captureStudioSlideComposeOwner: () => () => true,
    studioSlideComposeOwnerRef: { current: { presentationId: 'pres-row2' } },
    slideComposerPresentationRef: { current: { presentationId: 'pres-row2', slideCount: 4 } },
    slideComposeJobsRef: { current: recordedJobs },
    studioSlideComposeCountsRef: { current: { 'pres-row2': 4 } },
    getComposeVisualIndexForTarget: idx => idx,
    currentSlideIndexRef: { current: 1 },
    selectedLayoutSlideIndex: 1,
    scTrace() {},
    clearSlideComposeWatchdog() {},
    setSlideComposePanelEvent() {},
    setSlideComposeJobs: updater => {
      const next = updater({ ...recordedJobs })
      Object.assign(recordedJobs, next)
    },
    composeViewerApiRef: {
      current: {
        composePlaceholderAdd: async (jobId, visualIndex) => { placeholderAdds.push({ jobId, visualIndex }) },
        refineOverlayMark: async () => {},
      },
    },
    pendingComposePlaceholdersRef: { current: new Map() },
    startStudioSlideComposeWatchdog: (jobId, reason, _opts, presId) => {
      watchdogsStarted.push({
        jobId, reason, presId,
        fire() {
          if (recordedJobs[jobId]?.status === 'building') {
            reloadReasons.push(reason)
            confirmedJobs.push(jobId)
          }
        },
      })
    },
    slideComposeWatchdogsRef: { current: {} },
    SLIDE_COMPOSE_WATCHDOG_MS: 480000,
    triggerCoalescedSlideComposeReload: r => reloadReasons.push(r),
    confirmSlideComposeJobAfterRefresh: id => confirmedJobs.push(id),
    startSlideComposePoller: jobId => pollersStarted.push(jobId),
    toast() {},
    Object, Math,
  })

  // Wire real addSlideV2Settings from page.tsx with deferred fetch
  const areaEl = findJsxElement(pageAst, 'PresentationArea')[0]
  const addSlideV2Expr = jsxAttrText(areaEl, 'addSlideV2Settings', pageAst)
  const { createAddSlideV2Hooks, createAddSlideV2RegenerateHooks } = loadPureModule('lib/studio-add-slide-v2-submit.ts', {
    require: p => {
      if (p.includes('slide-compose-async')) return loadPureModule('lib/slide-compose-async.ts')
      if (p.includes('element-generation-timeout')) return loadPureModule('lib/element-generation-timeout.ts')
      if (p.includes('compose-helpers')) return loadPureModule('components/slide-generation-panel/compose-helpers.ts')
      if (p.includes('studio-add-slide-v2')) return loadPureModule('lib/studio-add-slide-v2.ts')
      throw new Error(`unexpected require ${p}`)
    },
  })
  const settings = evalTs(`(${addSlideV2Expr})`, {
    process: { env: { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true', NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED: 'false' } },
    resolveSlideComposeSessionId: () => 'sess-row2',
    deckOwnerSessionId: 'sess-row2',
    currentSessionId: 'sess-row2',
    wsSessionId: 'sess-row2',
    effectivePresentationId: 'pres-row2',
    uploadedFiles: [],
    isAttachedUpload: () => false,
    sessionStoreName: null,
    webSearchEnabled: false,
    researchEnabled: false,
    canUseKnowledgeGraph: false,
    knowledgeGraphEnabled: false,
    activeBuildThemeProfileForSelection: null,
    addSlideV2Open: true,
    addSlideV2Host: null,
    isBuildMutating: false,
    isBuildMutatingRef,
    BUILD_MUTATING_REASON: EXACT_REASON,
    handleAddSlideV2PanelOpenChange() {},
    createAddSlideV2Hooks,
    createAddSlideV2RegenerateHooks,
    features: { slideComposerEnabled: true, slideComposerAsyncEnabled: true, slideRefinerEnabled: false },
    fetch: async () => {
      fetchCalls++
      return new Promise(resolve => { resolveFetch = resolve })
    },
    crypto: { randomUUID: () => 'job-row2-1' },
    captureStudioSlideComposeSessionOwner: () => () => true,
    studioShell: true,
    questionSubmissionScopeRef: { current: { sessionId: 'sess-row2' } },
    currentSlideIndexRef: { current: 1 },
    effectiveSlideCount: 4,
    slideComposeJobsRef: { current: recordedJobs },
    handleSlideComposerAccepted: acceptedFn,
    addSlideV2FollowRef: { current: new Map() },
    STUDIO_ADD_SLIDE_STATUS_ENABLED: false,
    addSlideV2Generated: { slides: new Map(), context: new Map(), completed: new Map(), failed: new Map() },
    studioPartialMetadata: false,
    slideContextByIndex: null,
    slideComposeJobs: recordedJobs,
    narrationNavigate() {},
    slideComposeThumbnailJobs: [],
    createAddSlideV2StatusSettings: () => undefined,
    Object,
  })

  // 1. Submit starts while unlocked
  const pendingSubmit = settings.submit({
    sessionId: 'sess-row2',
    presentationId: 'pres-row2',
    anchorVisualIndex: 1,
    slideType: 'content',
    contentSubtype: 'summary',
    instruction: 'Executive summary slide',
    research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
    themeProfileName: null,
  })
  await Promise.resolve()
  assert.equal(fetchCalls, 1, 'initial unlocked submit dispatches exactly 1 request')

  // 2. Deck build starts BEFORE Director accepts!
  isBuildMutatingRef.current = true

  // A SECOND submit while locked must be refused before fetch!
  const blockedSecond = await settings.submit({
    sessionId: 'sess-row2',
    presentationId: 'pres-row2',
    anchorVisualIndex: 1,
    slideType: 'content',
    contentSubtype: 'summary',
    instruction: 'Blocked second slide',
    research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
    themeProfileName: null,
  })
  assert.equal(blockedSecond.ok, false)
  assert.equal(blockedSecond.message, EXACT_REASON)
  assert.equal(fetchCalls, 1, 'second submit while locked must send 0 fetches')

  // 3. Director returns 202 Accepted for the first in-flight job while guard is ON!
  resolveFetch({
    ok: true,
    status: 202,
    json: async () => ({
      status: 'accepted',
      job_id: 'job-row2-1',
      session_id: 'sess-row2',
      target_index: 2,
      presentation_id: 'pres-row2',
      title: 'Executive summary',
    }),
  })
  const submitResult = await pendingSubmit
  assert.equal(submitResult.ok, true, 'already-submitted job acceptance must succeed')

  // Verify job, placeholder, watchdog, and poller were ALL retained despite isBuildMutatingRef=true!
  assert.equal(recordedJobs['job-row2-1']?.status, 'building', 'accepted job must be retained in slideComposeJobs')
  assert.equal(placeholderAdds.length, 1, 'placeholder must be added for accepted job')
  assert.equal(placeholderAdds[0].jobId, 'job-row2-1')
  assert.equal(watchdogsStarted.length, 1, 'watchdog must be armed for accepted job')
  assert.equal(watchdogsStarted[0].jobId, 'job-row2-1')
  assert.deepEqual(pollersStarted, ['job-row2-1'], 'poller must be started for accepted job')

  // 4. Drop slide_ready: watchdog fires and recovers WITHOUT any second submit!
  watchdogsStarted[0].fire()
  assert.equal(reloadReasons.length, 1, 'watchdog must trigger recovery when slide_ready is dropped')
  assert.deepEqual(confirmedJobs, ['job-row2-1'], 'watchdog must confirm accepted job')
  assert.equal(fetchCalls, 1, 'recovery must NOT issue a second submit')

  // 5. Foreign-session job is STILL dropped by session check
  const foreignJobs = {}
  const foreignAcceptedFn = evalTs(`(${acceptedSrc})`, {
    studioShell: true,
    captureStudioSlideComposeSessionOwner: () => () => true,
    questionSubmissionScopeRef: { current: { sessionId: 'sess-row2' } },
    captureStudioSlideComposeOwner: () => () => true,
    studioSlideComposeOwnerRef: { current: { presentationId: 'pres-row2' } },
    slideComposerPresentationRef: { current: { presentationId: 'pres-row2', slideCount: 4 } },
    slideComposeJobsRef: { current: foreignJobs },
    studioSlideComposeCountsRef: { current: {} },
    getComposeVisualIndexForTarget: idx => idx,
    currentSlideIndexRef: { current: 0 },
    selectedLayoutSlideIndex: 0,
    scTrace() {}, clearSlideComposeWatchdog() {}, setSlideComposePanelEvent() {},
    setSlideComposeJobs: updater => Object.assign(foreignJobs, updater(foreignJobs)),
    composeViewerApiRef: { current: null }, pendingComposePlaceholdersRef: { current: new Map() },
    startStudioSlideComposeWatchdog() {}, slideComposeWatchdogsRef: { current: {} },
    SLIDE_COMPOSE_WATCHDOG_MS: 480000, triggerCoalescedSlideComposeReload() {},
    confirmSlideComposeJobAfterRefresh() {}, startSlideComposePoller() {}, toast() {},
    Object, Math,
  })
  foreignAcceptedFn({ job_id: 'foreign-1', target_index: 1, title: 'x', request: { session_id: 'sess-OTHER', presentation_id: 'pres-row2' } })
  assert.equal(Object.keys(foreignJobs).length, 0, 'foreign-session accepted job must still be rejected')

  // 6. Build ends -> real edit accepted again
  isBuildMutatingRef.current = false
  await assertRealEditAccepted('Row 2')
})

// --- Row 3: Reconnect after build failure while disconnected ---
await check('CA2-2435 Row 3 (exact true): reconnect sync_response without build_state or finished deck releases stale planning, building, qa, and finalizing (and pending control); reply with active build keeps guard; real edits accepted again', async () => {
  for (const stalePhase of ['planning', 'building', 'qa', 'finalizing']) {
    const h = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: `sess-row3-${stalePhase}` })
    // Put build into the active stalePhase with stale status, generating flag, pending Stop, and final_fill
    // (In real builds, Accept flips isGeneratingFinal/isGeneratingStrawman BEFORE Director emits build_phase qa/finalizing.)
    await h.act(() => {
      if (stalePhase === 'planning') h.latest.setIsGeneratingStrawman(true)
      else h.latest.setIsGeneratingFinal(true)
    })
    if (stalePhase === 'planning') {
      await h.sendFrame({ type: 'status_update', payload: { status: 'thinking', text: 'Generating presentation outline...', progress: null, estimated_time: null } })
      await h.sendFrame({ type: 'build_phase', payload: { build_id: `bld-${stalePhase}`, phase: 'planning', label: 'Designing your deck plan…' } })
    } else {
      await h.sendFrame({ type: 'build_phase', payload: { build_id: `bld-${stalePhase}`, phase: stalePhase, label: `Phase ${stalePhase}`, slide_count: 6, presentation_id: 'pres-partial' } })
      await h.sendFrame({ type: 'status_update', payload: { status: 'generating', text: 'Building slides...', progress: null, estimated_time: null } })
    }
    await h.act(() => {
      h.latest.setNarrationCenterStageOverride('final_fill')
      h.latest.narrationHook.markControl('stop_requested', `bld-${stalePhase}`, 'req-stale-stop')
    })
    assert.equal(h.latest.narration.phase, stalePhase, `setup must enter ${stalePhase}`)
    assert.equal(h.latest.guard.isBuildMutating, true, `setup ${stalePhase} must lock guard`)

    // Tab disconnects, build fails in Director while away, reconnect sync_response arrives with NO build_state and NO finished deck
    await h.sendFrame({
      type: 'sync_response',
      payload: {
        action: 'skip_history',
        message_count: 6,
        current_state: 'REFINE_STRAWMAN',
        has_strawman: true,
      },
    })
    assert.equal(h.latest.narration.phase, 'idle', `${stalePhase}: reconnect without build_state must clear stale phase to idle`)
    assert.equal(h.latest.narration.active, false, `${stalePhase}: reconnect without build_state must clear active`)
    assert.equal(h.latest.narration.control, 'running', `${stalePhase}: reconnect without build_state must clear pending control`)
    assert.equal(h.latest.ws.currentStatus, null, `${stalePhase}: reconnect without build_state must clear stale currentStatus`)
    assert.equal(h.latest.isGeneratingFinal, false, `${stalePhase}: reconnect without build_state must clear stale isGeneratingFinal`)
    assert.equal(h.latest.guard.isBuildMutating, false, `${stalePhase}: guard must release even with held partial deck on stage`)
    assert.equal(h.env.sessionStorage.getItem(`deckster_narration_sess-row3-${stalePhase}`), null, `${stalePhase}: stale sessionStorage snapshot must be removed`)

    // Advancing past Stop timeout must NOT fire a stale "Director didn't respond" toast because pending control was cleared!
    const toastsBefore = h.toasts.length
    await h.advance(7000)
    assert.equal(h.toasts.length, toastsBefore, `${stalePhase}: cleared pending control must not fire stale timeout toast`)
    await h.unmount()
  }

  // Positive control: reconnect sync_response WITH an active build_state MUST KEEP the guard!
  const hActive = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row3-active' })
  await hActive.sendFrame({
    type: 'sync_response',
    payload: {
      action: 'skip_history',
      message_count: 8,
      current_state: 'CONTENT_GENERATION',
      has_strawman: true,
      build_state: {
        build_id: 'bld-still-running',
        phase: 'building',
        slide_count: 6,
        slides: { 0: 'built', 1: 'building' },
      },
    },
  })
  assert.equal(hActive.latest.narration.phase, 'building')
  assert.equal(hActive.latest.guard.isBuildMutating, true, 'reconnect reply WITH active build_state must keep guard ON')
  await hActive.unmount()

  await assertRealEditAccepted('Row 3')
})

// --- Row 4: Stop gets no answer ---
await check('CA2-2435 Row 4 (exact true): dropped Stop reply releases guard together with "Director didn\'t respond" without reporting a successful Stop, clears stale flags, accepts real edits, and preserves progress on later resume', async () => {
  const h = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row4' })
  await h.sendFrame({ type: 'build_phase', payload: { build_id: 'bld-row4', phase: 'building', label: 'Building your slides…', slide_count: 6, presentation_id: 'pres-row4' } })
  await h.sendFrame({ type: 'slide_built', payload: { build_id: 'bld-row4', session_id: 'sess-row4', presentation_id: 'pres-row4', slide_index: 0, slide_count: 6 } })
  await h.sendFrame({ type: 'slide_built', payload: { build_id: 'bld-row4', session_id: 'sess-row4', presentation_id: 'pres-row4', slide_index: 1, slide_count: 6 } })
  await h.sendFrame({ type: 'status_update', payload: { status: 'generating', text: 'Composing slide 3…', progress: null, estimated_time: null } })
  await h.act(() => {
    h.latest.setIsGeneratingFinal(true)
    h.latest.setNarrationCenterStageOverride('final_fill')
  })
  assert.equal(h.latest.narration.slidesDone, 2)
  assert.equal(h.latest.guard.isBuildMutating, true)

  // User presses Stop; Director drops the reply!
  await h.act(() => {
    h.latest.narrationHook.markControl('stop_requested', 'bld-row4', 'req-stop-drop')
  })
  assert.equal(h.latest.narration.control, 'stop_requested')
  assert.equal(h.latest.guard.isBuildMutating, true, 'must remain locked while awaiting Stop reply')

  // Advance virtual clock past 6000ms CONTROL_ACK_TIMEOUT_MS
  await h.advance(6100)
  assert.ok(
    h.toasts.some(t => t.title === "Director didn't respond"),
    'Stop timeout must still show "Director didn\'t respond" notice',
  )
  assert.notEqual(h.latest.narration.phase, 'stopped', 'Stop timeout must NOT report a successful Stop (phase must not become stopped)')
  assert.notEqual(h.latest.narration.control, 'stopped', 'Stop timeout must NOT report a successful Stop (control must not become stopped)')
  assert.equal(h.latest.narration.guardReleasedByStopTimeout, true, 'Stop timeout must mark guardReleasedByStopTimeout')
  assert.equal(h.latest.isGeneratingFinal, false, 'stale isGeneratingFinal must be cleared on Stop timeout')
  assert.equal(h.latest.guard.isBuildMutating, false, 'guard MUST release cleanly together with timeout notice (stale phase/status/final_fill must NOT immediately relock)')

  // Prove real edit is accepted again right after Stop timeout!
  await assertRealEditAccepted('Row 4')

  // Regression (#711 bug 1): an ordinary chat Q&A turn after Stop timeout (status_update thinking/generating -> non-ephemeral chat_message)
  // MUST NOT wipe guardReleasedByStopTimeout or snap isBuildMutating back to true!
  await h.sendFrame({ type: 'status_update', payload: { status: 'thinking', text: 'Thinking...', progress: null, estimated_time: null } })
  assert.equal(h.latest.narration.guardReleasedByStopTimeout, true, 'Q&A thinking status must NOT wipe guardReleasedByStopTimeout')
  assert.equal(h.latest.guard.isBuildMutating, false, 'Q&A thinking status after Stop timeout must keep guard unlocked')
  await h.sendFrame({ type: 'chat_message', payload: { ephemeral: false, text: 'Here is the answer to your question.' } })
  assert.equal(h.latest.ws.currentStatus, null, 'non-ephemeral chat_message clears currentStatus')
  assert.equal(h.latest.narration.guardReleasedByStopTimeout, true, 'after Q&A reply guardReleasedByStopTimeout must still be set')
  assert.equal(h.latest.guard.isBuildMutating, false, 'after Q&A reply clears currentStatus, guard MUST NOT snap back to locked')
  await h.sendFrame({ type: 'status_update', payload: { status: 'generating', text: 'Generating answer...', progress: null, estimated_time: null } })
  assert.equal(h.latest.narration.guardReleasedByStopTimeout, true, 'Q&A generating status must NOT wipe guardReleasedByStopTimeout')
  assert.equal(h.latest.guard.isBuildMutating, false, 'Q&A generating status after Stop timeout must keep guard unlocked')
  await h.sendFrame({ type: 'chat_message', payload: { ephemeral: false, text: 'Follow-up answer.' } })
  assert.equal(h.latest.guard.isBuildMutating, false, 'after follow-up Q&A reply guard must stay unlocked')
  await assertRealEditAccepted('Row 4 post-QA')

  // Prove real progress is preserved and guard cleanly re-engages if a resumed build later emits real frames!
  await h.sendFrame({ type: 'build_phase', payload: { build_id: 'bld-row4', phase: 'building', label: 'Resuming your build…', slide_count: 6, presentation_id: 'pres-row4' } })
  await h.sendFrame({ type: 'slide_built', payload: { build_id: 'bld-row4', session_id: 'sess-row4', presentation_id: 'pres-row4', slide_index: 2, slide_count: 6 } })
  assert.equal(h.latest.narration.guardReleasedByStopTimeout, undefined, 'real resumed build clears stop-timeout release latch')
  assert.equal(h.latest.narration.slidesDone, 3, 'real progress (2 -> 3 slides built) must be preserved on later resumed build')
  assert.equal(h.latest.guard.isBuildMutating, true, 'guard must re-engage on real resumed build')
  await h.unmount()

  // Heuristic-build variant (#711 bug 1): Stop timeout in a heuristic build followed by Q&A status_update / non-slide ephemeral stays unlocked,
  // while genuine per-slide build activity re-engages the guard!
  const hHeur = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row4-heur' })
  await hHeur.sendFrame({ type: 'status_update', payload: { status: 'generating', text: 'Generating presentation content...', progress: null, estimated_time: null } })
  await hHeur.sendFrame({ type: 'chat_message', payload: { ephemeral: true, text: 'Building slide 1/4 — intro...' } })
  assert.equal(hHeur.latest.narration.source, 'heuristic')
  assert.equal(hHeur.latest.narration.phase, 'building')
  assert.equal(hHeur.latest.guard.isBuildMutating, true)
  await hHeur.act(() => {
    hHeur.latest.narrationHook.markControl('stop_requested', null, 'req-heur-stop-drop')
  })
  await hHeur.advance(6100)
  assert.equal(hHeur.latest.narration.guardReleasedByStopTimeout, true)
  assert.equal(hHeur.latest.guard.isBuildMutating, false)
  // Ordinary Q&A turn + generic deck ephemeral must NOT relock
  await hHeur.sendFrame({ type: 'status_update', payload: { status: 'thinking', text: 'Thinking...', progress: null, estimated_time: null } })
  await hHeur.sendFrame({ type: 'chat_message', payload: { ephemeral: true, text: 'Looking that up...' } })
  await hHeur.sendFrame({ type: 'chat_message', payload: { ephemeral: false, text: 'Heuristic Q&A answer.' } })
  assert.equal(hHeur.latest.narration.guardReleasedByStopTimeout, true, 'heuristic build: Q&A turn must NOT clear guardReleasedByStopTimeout')
  assert.equal(hHeur.latest.guard.isBuildMutating, false, 'heuristic build: Q&A turn must NOT relock timed-out build')
  // Real per-slide heuristic build progress re-engages the guard
  await hHeur.sendFrame({ type: 'chat_message', payload: { ephemeral: true, text: 'Building slide 2/4 — chart...' } })
  assert.equal(hHeur.latest.narration.guardReleasedByStopTimeout, undefined, 'heuristic build: per-slide progress clears release latch')
  assert.equal(hHeur.latest.guard.isBuildMutating, true, 'heuristic build: per-slide progress re-engages guard')
  await hHeur.unmount()
})

// --- Row 5: Arrows & Escape navigation including Present mode ---
await check('CA2-2435 Row 5 (exact true): arrows and Escape pass through before guard (including Present mode); ONLY E, G, B, Ctrl/Cmd+S are blocked while locked; real edits work again after unlock', async () => {
  const h = createViewerHarness(viewerSource, { guardEnabled: true })
  h.state.isGenerating = false
  h.state.isBuildMutating = true
  h.state.currentSlide = 3
  h.state.totalSlides = 6

  // 1. Regular viewing during active build: ArrowRight/Down/Left/Up navigate slides!
  h.dispatchKey('ArrowRight')
  await Promise.resolve()
  assert.equal(h.state.currentSlide, 4, 'ArrowRight must advance slide while locked')
  assert.equal(h.posted.at(-1)?.msg.action, 'goToSlide')
  h.dispatchKey('ArrowDown')
  await Promise.resolve()
  assert.equal(h.state.currentSlide, 5, 'ArrowDown must advance slide while locked')
  h.dispatchKey('ArrowLeft')
  await Promise.resolve()
  assert.equal(h.state.currentSlide, 4, 'ArrowLeft must go back while locked')
  h.dispatchKey('ArrowUp')
  await Promise.resolve()
  assert.equal(h.state.currentSlide, 3, 'ArrowUp must go back while locked')

  // 2. Escape passes through BEFORE guard: exits edit mode if somehow in edit mode!
  h.posted.length = 0
  h.state.isEditMode = true
  const escEv = h.dispatchKey('Escape')
  for (let i = 0; i < 6; i++) await Promise.resolve()
  assert.equal(escEv.defaultPrevented, true, 'Escape while editing must call exitEditMode even while locked')
  assert.ok(h.posted.some(p => p.msg.action === 'exitEditMode'), 'Escape must post exitEditMode before guard')
  h.state.isEditMode = false

  // 3. Typing inside input/textarea still ignored
  h.posted.length = 0
  h.dispatchKey('ArrowRight', { target: new h.MockInput() })
  h.dispatchKey('e', { target: new h.MockTextArea() })
  await Promise.resolve()
  assert.equal(h.posted.length, 0, 'keys in input/textarea must not fire viewer shortcuts')

  // 4. Editing shortcuts E, G, B, Ctrl+S, Cmd+S, Ctrl+Shift+S are BLOCKED and never reach frame!
  h.posted.length = 0
  for (const [key, opts] of [
    ['e', {}], ['E', {}], ['g', {}], ['G', {}], ['b', {}], ['B', {}],
    ['s', { ctrlKey: true }], ['S', { ctrlKey: true }], ['s', { metaKey: true }], ['S', { metaKey: true }],
  ]) {
    const ev = h.dispatchKey(key, opts)
    assert.equal(ev.defaultPrevented, true, `locked editing shortcut ${key} should preventDefault`)
  }
  await Promise.resolve()
  assert.equal(h.posted.length, 0, 'NO editing shortcut (E/G/B/Ctrl+S/Cmd+S) may reach the frame while locked')

  // 5. Present mode (presentViewOnlyActiveRef=true): arrows route to Present frame, Escape passes through, editing shortcuts NEVER reach either frame!
  h.ctx.presentViewOnlyActiveRef.current = true
  h.ctx.presentFrameRef.current = h.presentIframe
  h.state.isFullscreen = true
  h.posted.length = 0
  h.presentPosted.length = 0
  h.dispatchKey('ArrowRight')
  h.dispatchKey('ArrowDown')
  h.dispatchKey('ArrowLeft')
  h.dispatchKey('ArrowUp')
  assert.deepEqual(
    h.presentPosted.map(p => p.msg.action),
    ['nextSlide', 'nextSlide', 'prevSlide', 'prevSlide'],
    'Present mode arrows must forward to presentFrameRef even during active build',
  )
  const presentEsc = h.dispatchKey('Escape')
  assert.equal(presentEsc.defaultPrevented, false, 'Present mode Escape must pass through to exit fullscreen')
  for (const [key, opts] of [['e', {}], ['g', {}], ['b', {}], ['s', { ctrlKey: true }], ['s', { metaKey: true }]]) {
    h.dispatchKey(key, opts)
  }
  assert.equal(h.posted.length, 0, 'Present mode must send 0 editing commands to underlying editing iframe')
  assert.equal(h.presentPosted.length, 4, 'Present mode must send 0 editing commands to Present iframe')

  // 6. Switch OFF parity: with isGenerating=true and guardEnabled=false, pre-054 blocks keys on isGenerating
  const hOff = createViewerHarness(viewerSource, { guardEnabled: false })
  hOff.state.isGenerating = true
  hOff.state.isBuildMutating = false
  hOff.posted.length = 0
  hOff.dispatchKey('ArrowRight')
  assert.equal(hOff.posted.length, 0, 'switch OFF with isGenerating=true preserves exact pre-054 keydown early return')

  // 7. Unlock -> real edit accepted again!
  h.ctx.presentViewOnlyActiveRef.current = false
  h.state.isFullscreen = false
  h.state.isBuildMutating = false
  h.state.isEditMode = false
  h.posted.length = 0
  h.dispatchKey('e')
  for (let i = 0; i < 6; i++) await Promise.resolve()
  assert.ok(h.posted.some(p => p.msg.action === 'enterEditMode'), 'after unlock E shortcut must enter edit mode again')
  await assertRealEditAccepted('Row 5')
})

// --- Row 6: Outline generation from accepted plan & Pause settle ---
await check('CA2-2435 Row 6 (exact true): locks from plan acceptance through outline generation; paused stays locked while a slide is still running/landing and unlocks only after it settles; real edits accepted again', async () => {
  // Part 6A: Accept plan -> outline generation -> outline review
  const h = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row6a' })
  // Plan card arrives -> awaiting_user (unlocked)
  await h.sendFrame({
    type: 'action_request',
    payload: {
      prompt_text: 'Does this plan look good?',
      actions: [{ label: "Yes, let's build it!", value: 'accept_plan', primary: true, requires_input: false }],
    },
  })
  assert.equal(h.latest.guard.isBuildMutating, false, 'before accepting plan, editor must be unlocked')

  // User accepts the plan via real page.tsx handleActionClick
  await h.act(async () => {
    await h.latest.handleActionClick({ label: "Yes, let's build it!", value: 'accept_plan', primary: true, requires_input: false }, 'plan-msg-1')
  })
  assert.equal(h.latest.isGeneratingStrawman, true, 'accept_plan must turn on isGeneratingStrawman immediately')
  assert.equal(h.latest.guard.isBuildMutating, true, 'guard MUST turn ON immediately upon accepting plan')

  // Director sends status_update (thinking) + build_phase (planning) + build_phase (strawman) while writing outline
  await h.sendFrame({ type: 'status_update', payload: { status: 'thinking', text: 'Generating presentation outline...', progress: null, estimated_time: null } })
  await h.sendFrame({ type: 'build_phase', payload: { build_id: 'bld-row6a', phase: 'planning', label: 'Designing your deck plan…' } })
  assert.equal(h.latest.guard.isBuildMutating, true, 'guard must stay ON during outline planning')
  await h.sendFrame({ type: 'build_phase', payload: { build_id: 'bld-row6a', phase: 'strawman', label: 'Outline ready — shaping your slides…', slide_count: 5 } })
  assert.equal(h.latest.guard.isBuildMutating, true, 'guard must stay ON while outline is still landing before slide_update')

  // Outline lands (slide_update + accept_strawman:<hash> action_request) -> unlocks for outline review!
  await h.sendFrame({
    type: 'slide_update',
    payload: {
      operation: 'full_update',
      metadata: { preview_url: 'https://layout.example.test/p/outline-6a', preview_presentation_id: 'outline-6a' },
      slides: [{ slide_number: 1, title: 'Cover' }, { slide_number: 2, title: 'Overview' }],
    },
  })
  await h.sendFrame({
    type: 'action_request',
    payload: {
      prompt_text: 'Review outline',
      actions: [{ label: 'Looks perfect!', value: 'accept_strawman:abc123', primary: true, requires_input: false }],
    },
  })
  assert.equal(h.latest.isGeneratingStrawman, false, 'outline landing clears isGeneratingStrawman')
  assert.equal(h.latest.guard.isBuildMutating, false, 'outline review must unlock once outline is ready')
  await h.unmount()

  // Part 6B: Pause with a slide still landing -> unlocks ONLY after it settles!
  const hPause = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row6b' })
  await hPause.sendFrame({ type: 'build_phase', payload: { build_id: 'bld-row6b', phase: 'building', label: 'Building…', slide_count: 4, presentation_id: 'pres-row6b' } })
  await hPause.sendFrame({ type: 'slide_built', payload: { build_id: 'bld-row6b', session_id: 'sess-row6b', presentation_id: 'pres-row6b', slide_index: 0, slide_count: 4 } })
  await hPause.sendFrame({ type: 'build_event', payload: { build_id: 'bld-row6b', seq: 1, scope: 'slide', stage: 'render', status: 'started', text: 'Rendering slide 2', slide_index: 1 } })
  await hPause.act(() => { hPause.latest.setNarrationCenterStageOverride('final_fill') })
  assert.equal(hPause.latest.narration.slideStates[1], 'building')
  assert.equal(hPause.latest.guard.isBuildMutating, true)

  // Director enters paused while slide 1 is STILL building!
  await hPause.sendFrame({ type: 'build_phase', payload: { build_id: 'bld-row6b', phase: 'paused', label: 'Paused', slide_count: 4, presentation_id: 'pres-row6b' } })
  assert.equal(hPause.latest.narration.phase, 'paused')
  assert.equal(hPause.latest.guard.pausedSlideRunning, true, 'paused must detect in-flight building slide')
  assert.equal(hPause.latest.guard.isBuildMutating, true, 'paused MUST stay locked while slide 1 is still landing')

  // Slide 1 moves to QA (still running!) -> MUST stay locked!
  await hPause.sendFrame({ type: 'build_event', payload: { build_id: 'bld-row6b', seq: 2, scope: 'slide', stage: 'qa', status: 'progress', text: 'Checking slide 2', slide_index: 1 } })
  assert.equal(hPause.latest.narration.slideStates[1], 'qa')
  assert.equal(hPause.latest.guard.pausedSlideRunning, true, 'paused must stay locked while slide is in QA')
  assert.equal(hPause.latest.guard.isBuildMutating, true)

  // Slide 1 finally lands (slide_built -> 'built') -> NO slide running any more -> UNLOCKS!
  await hPause.sendFrame({ type: 'slide_built', payload: { build_id: 'bld-row6b', session_id: 'sess-row6b', presentation_id: 'pres-row6b', slide_index: 1, slide_count: 4 } })
  assert.equal(hPause.latest.narration.slideStates[1], 'built')
  assert.equal(hPause.latest.guard.pausedSlideRunning, false, 'all slides settled')
  assert.equal(hPause.latest.guard.narrationSettledForDisplayedSession, true)
  assert.equal(hPause.latest.guard.isBuildMutating, false, 'paused MUST unlock cleanly once the last running slide settles (even with partial deck on stage)')
  await hPause.unmount()

  await assertRealEditAccepted('Row 6')
})

// --- Row 3 + Row 6 regression (#711 bug 2): paused + running slide + reconnect without build_state ---
await check('CA2-2435 Row 3+6 regression (exact true): paused with running/qa slide releases immediately on reconnect sync_response without build_state (preserving built/error/skipped, surviving reload), keeps guard when build_state is active, and accepts real edits again', async () => {
  for (const runningStage of ['render', 'qa']) {
    const sessionId = `sess-row3-6-paused-${runningStage}`
    const h = await createRealHooksHarness({ guardEnvValue: 'true', sessionId })
    await h.sendFrame({ type: 'build_phase', payload: { build_id: `bld-${runningStage}`, phase: 'building', label: 'Building…', slide_count: 4, presentation_id: 'pres-paused-rc' } })
    await h.sendFrame({ type: 'slide_built', payload: { build_id: `bld-${runningStage}`, session_id: sessionId, presentation_id: 'pres-paused-rc', slide_index: 0, slide_count: 4 } })
    await h.sendFrame({ type: 'build_event', payload: { build_id: `bld-${runningStage}`, seq: 1, scope: 'slide', stage: runningStage, status: 'progress', text: `Slide 2 ${runningStage}`, slide_index: 1 } })
    await h.sendFrame({ type: 'build_event', payload: { build_id: `bld-${runningStage}`, seq: 2, scope: 'slide', stage: 'render', status: 'error', text: 'Slide 3 failed', slide_index: 2 } })
    await h.sendFrame({ type: 'build_phase', payload: { build_id: `bld-${runningStage}`, phase: 'paused', label: 'Paused', slide_count: 4, presentation_id: 'pres-paused-rc' } })
    await h.act(() => {
      h.latest.setNarrationCenterStageOverride('final_fill')
      if (runningStage === 'qa') {
        h.latest.narrationHook.markControl('resume_requested', `bld-${runningStage}`, 'req-paused-resume')
      }
    })
    assert.equal(h.latest.narration.phase, 'paused')
    assert.equal(h.latest.narration.slideStates[1], runningStage === 'qa' ? 'qa' : 'building')
    assert.equal(h.latest.guard.pausedSlideRunning, true, `${runningStage}: setup paused build must be locked while slide is running`)
    assert.equal(h.latest.guard.isBuildMutating, true)

    // Tab disconnects; build ends/fails while away; reconnect sync_response arrives with NO build_state and NO finished deck
    await h.sendFrame({
      type: 'sync_response',
      payload: {
        action: 'skip_history',
        message_count: 9,
        current_state: 'REFINE_STRAWMAN',
        has_strawman: true,
      },
    })
    assert.equal(h.latest.narration.phase, 'paused', `${runningStage}: paused phase preserved`)
    assert.equal(h.latest.narration.slideStates[0], 'built', `${runningStage}: built slide preserved`)
    assert.equal(h.latest.narration.slideStates[1], 'pending', `${runningStage}: stale in-flight slide settled to pending`)
    assert.equal(h.latest.narration.slideStates[2], 'error', `${runningStage}: error slide preserved`)
    assert.equal(h.latest.narration.slidesDone, 1, `${runningStage}: slidesDone preserved`)
    assert.equal(h.latest.narration.control, 'paused', `${runningStage}: control settled to paused`)
    assert.equal(h.latest.guard.pausedSlideRunning, false, `${runningStage}: pausedSlideRunning must become false immediately`)
    assert.equal(h.latest.guard.narrationSettledForDisplayedSession, true, `${runningStage}: paused build now settled`)
    assert.equal(h.latest.guard.isBuildMutating, false, `${runningStage}: guard MUST release cleanly on reconnect without build_state`)

    // Persisted snapshot reflects settled slideStates so a reload also stays unlocked
    const persisted = h.getStorageSnapshot()
    await h.unmount()
    const reloaded = await createRealHooksHarness({ guardEnvValue: 'true', sessionId, existingStorage: persisted })
    assert.equal(reloaded.latest.narration.phase, 'paused')
    assert.equal(reloaded.latest.narration.slideStates[1], 'pending')
    assert.equal(reloaded.latest.guard.pausedSlideRunning, false)
    assert.equal(reloaded.latest.guard.isBuildMutating, false, `${runningStage}: reload after settled paused reconnect stays unlocked`)
    await reloaded.unmount()
  }

  // Positive control: reconnect sync_response WITH active paused build_state & running slide STILL keeps guard ON!
  const hPos = await createRealHooksHarness({ guardEnvValue: 'true', sessionId: 'sess-row3-6-paused-active' })
  await hPos.sendFrame({
    type: 'sync_response',
    payload: {
      action: 'skip_history',
      message_count: 9,
      current_state: 'CONTENT_GENERATION',
      has_strawman: true,
      build_state: {
        build_id: 'bld-paused-still-landing',
        phase: 'paused',
        slide_count: 4,
        slides: { 0: 'built', 1: 'building', 2: 'pending', 3: 'pending' },
      },
    },
  })
  assert.equal(hPos.latest.narration.phase, 'paused')
  assert.equal(hPos.latest.guard.pausedSlideRunning, true, 'positive control: reconnect WITH active paused running slide keeps pausedSlideRunning=true')
  assert.equal(hPos.latest.guard.isBuildMutating, true, 'positive control: reconnect WITH active paused running slide keeps guard ON')
  await hPos.unmount()

  await assertRealEditAccepted('Row 3+6 paused reconnect')
})

// ============================================================================
// 5. Model-free build write comparison vs baseline (ecdeff44)
// ============================================================================
console.log('5. Model-free build write comparison vs baseline (ecdeff44) — both switch OFF (UAT parity) and switch ON')

await check('accepted writes & Stop/Resume controls of model-free build transcripts match ecdeff44 baseline 100% (both switch OFF and switch ON)', async () => {
  const j7Fixture = JSON.parse(readFile('scripts/fixtures/build-resume/j7-stop-resume.json'))
  // Adapt in-memory for Piece 028 (Pause->Stop on active building expectation)
  const liveJ7 = JSON.parse(JSON.stringify(j7Fixture))
  for (const steps of Object.values(liveJ7.scenarios)) {
    for (const step of steps) {
      if (step.op !== 'expect') continue
      for (const k of ['off', 'on', 'off/off', 'off/on', 'on/off', 'on/on']) {
        if (step[k]?.button === 'Pause') step[k].button = 'Stop'
      }
    }
  }
  const scenarios = Object.keys(liveJ7.scenarios)

  // Run A (OFF with UAT settings) and Run A2 (ON): current Piece 054 tree
  // (Keep NEXT_PUBLIC_STUDIO_CHAT_CLEAN='false' here so StageRibbon renders Stop/Resume as the J7 fixture expects.)
  const ribbonUatEnv = { ...UAT_OTHER_SETTINGS, NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'false' }
  const offRuns = {}
  const onRuns = {}
  for (const scenario of scenarios) {
    offRuns[scenario] = await runBuildResumeTranscript({
      root: repo,
      fixture: { ...liveJ7, env: { ...ribbonUatEnv, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'false' } },
      scenario, flag: 'on', director: 'on',
    })
    assert.deepEqual(offRuns[scenario].failures, [], `054 OFF run ${scenario} must have 0 failures`)
    assert.deepEqual(offRuns[scenario].diagnostics.uncaught, [], `054 OFF run ${scenario} must have 0 uncaught errors`)

    onRuns[scenario] = await runBuildResumeTranscript({
      root: repo,
      fixture: { ...liveJ7, env: { ...ribbonUatEnv, NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'true' } },
      scenario, flag: 'on', director: 'on',
    })
    assert.deepEqual(onRuns[scenario].failures, [], `054 ON run ${scenario} must have 0 failures`)
    assert.deepEqual(onRuns[scenario].diagnostics.uncaught, [], `054 ON run ${scenario} must have 0 uncaught errors`)
  }

  // Run B: baseline ecdeff44 tree (peeled in memory via stripBuildGuard054 ONLY)
  const baselineRuns = {}
  const fsReal = fs.readFileSync
  const peeledRoot = repo.endsWith(path.sep) ? repo + path.sep : `${repo}${path.sep}./`
  fs.readFileSync = function patchedRead(file, ...rest) {
    const text = fsReal.call(fs, file, ...rest)
    if (typeof file !== 'string') return text
    const rel = path.relative(repo, file)
    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, stripRefineStatus068Later(rel, stripJobEnd069Later(rel, stripOutlineDetail072Later(rel, stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, text)))))))))))) : text
  }
  try {
    for (const scenario of scenarios) {
      baselineRuns[scenario] = await runBuildResumeTranscript({
        root: peeledRoot,
        fixture: { ...liveJ7, env: { ...ribbonUatEnv } },
        scenario, flag: 'on', director: 'on',
      })
    }
  } finally {
    fs.readFileSync = fsReal
  }

  // Compare EVERY builder write, outbound frame, control request, and checkpoint against baseline!
  for (const scenario of scenarios) {
    for (const [modeLabel, runsMap] of [['OFF', offRuns], ['ON', onRuns]]) {
      assert.equal(runsMap[scenario].outbound, baselineRuns[scenario].outbound, `${modeLabel} ${scenario}: outbound WS bytes must match baseline 100%`)
      assert.equal(JSON.stringify(runsMap[scenario].controlRequests), JSON.stringify(baselineRuns[scenario].controlRequests), `${modeLabel} ${scenario}: Stop/Resume control writes must match baseline 100%`)
      assert.equal(JSON.stringify(runsMap[scenario].calls), JSON.stringify(baselineRuns[scenario].calls), `${modeLabel} ${scenario}: builder write call log must match baseline 100%`)
      assert.equal(JSON.stringify(runsMap[scenario].checkpoints), JSON.stringify(baselineRuns[scenario].checkpoints), `${modeLabel} ${scenario}: build progress/checkpoints must match baseline 100%`)
    }
  }

  // Verify real checkpoints drive isBuildMutating cleanly (ON locks mid-build, unlocks on Stop; OFF always false)
  const stopResumeRun = onRuns[scenarios[0]]
  assert.ok(stopResumeRun.checkpoints.length >= 2, 'expected multi-checkpoint stop/resume transcript')
  let sawLockedMidBuild = false
  let sawUnlockedStopped = false
  for (const cp of stopResumeRun.checkpoints) {
    const center = cp.narration?.buildPresentationId && !['idle', 'planning', 'strawman', 'awaiting_user', 'complete'].includes(cp.narration.phase) ? 'final_fill' : 'default'
    const guardOn = evalPageGuard({ buildNarration: cp.narration, narrationCenterStage: center })
    const guardOff = evalPageGuard({ env: { ...UAT_OTHER_SETTINGS }, buildNarration: cp.narration, narrationCenterStage: center })
    assert.equal(guardOff.isBuildMutating, false, `checkpoint ${cp.label}: switch OFF must stay false`)
    if (cp.narration?.phase === 'building') {
      assert.equal(guardOn.isBuildMutating, true, `checkpoint ${cp.label} (building) must lock authoring`)
      sawLockedMidBuild = true
    }
    if (cp.narration?.phase === 'stopped' && cp.narration?.control === 'stopped') {
      assert.equal(guardOn.isBuildMutating, false, `checkpoint ${cp.label} (confirmed stopped) must unlock authoring`)
      sawUnlockedStopped = true
    }
  }
  assert.ok(sawLockedMidBuild, 'transcript must observe locked mid-build state')
  assert.ok(sawUnlockedStopped, 'transcript must observe unlocked confirmed-stopped state')
})

// ============================================================================
// 6. Negative-control mutants (every critical guard proven load-bearing!)
// ============================================================================
console.log('6. Negative-control mutants (13 load-bearing guards caught RED)')

await check('mutant 1 caught: removing isBuildMutatingRef.current from handleKeyDown lets E/G/B slip through during narration build', () => {
  const mutant = viewerSource.replace('if (\n        isBuildMutatingRef.current\n        && (', 'if (\n        false\n        && (')
  assert.notEqual(mutant, viewerSource)
  const h = createViewerHarness(mutant)
  h.state.isGenerating = false
  h.state.isBuildMutating = true
  let gridCalled = 0
  h.ctx.handleToggleGrid = () => { gridCalled++ }
  h.dispatchKey('g')
  assert.equal(gridCalled, 1, 'weakened keydown lets G shortcut reach handler (mutant caught RED)')
})

await check('mutant 2 caught: removing isBuildMutatingRef.current from beginStudioNativeSlideMutation allows slide mutation during build', () => {
  const mutant = viewerSource.replace(
    "const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {\n    if (isBuildMutatingRef.current) return null",
    "const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {",
  )
  assert.notEqual(mutant, viewerSource)
  const h = createViewerHarness(mutant)
  h.state.isBuildMutating = true
  assert.notEqual(h.ctx.beginStudioNativeSlideMutation('delete'), null, 'weakened beginStudioNativeSlideMutation returned active lease (mutant caught RED)')
})

await check('mutant 3 caught: removing canRestoreRef check from VersionHistoryPanelV2.runRestore lets stale restore closure post commands', async () => {
  const mutant = versionsV2Source.replace(
    'if (buildingRef.current || canRestoreRef.current?.() === false) {\n      setConfirming(null)\n      return\n    }',
    '',
  )
  assert.notEqual(mutant, versionsV2Source)
  const fnMatch = mutant.match(/const runRestore = useCallback\((async \(versionId: string\) => \{[\s\S]*?\n  \}), \[/)
  assert.ok(fnMatch)
  let restoreSent = 0
  const runRestore = evalTs(`(${fnMatch[1]})`, {
    iframeRef: { current: { contentWindow: { postMessage() {} }, addEventListener() {}, removeEventListener() {} } },
    restoringRef: { current: false },
    buildingRef: { current: false },
    canRestoreRef: { current: () => false }, // live ref is BLOCKED!
    setConfirming() {}, setRestoreError() {}, setNotice() {}, setRestoring() {},
    versionsRef: { current: [] }, frameLoadsRef: { current: 0 },
    viewerOrigin: 'https://layout.example.test', saveTracker: {},
    viewerChannel: () => ({}),
    restoreVersionSafely: async () => { restoreSent++; return { ok: false, message: 'x' } },
    mountedRef: { current: false },
  })
  await runRestore('v1')
  assert.equal(restoreSent, 1, 'weakened runRestore dispatched restore despite canRestoreRef=false (mutant caught RED)')
})

await check('mutant 4 caught: removing !narrationSettledForDisplayedSession from buildPartialFilling breaks stoppedUnlock', () => {
  const mutant = pageSource.replace(
    "const buildPartialFilling = buildMatchesDisplayedSession\n    && (narrationCenterStage === 'final_fill' || studioPartialPending)\n    && !narrationSettledForDisplayedSession",
    "const buildPartialFilling = buildMatchesDisplayedSession\n    && (narrationCenterStage === 'final_fill' || studioPartialPending)",
  )
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  const stopped = evalMutant({
    buildNarration: { active: true, phase: 'stopped', control: 'stopped' },
    narrationCenterStage: 'final_fill',
  })
  assert.equal(stopped.isBuildMutating, true, 'weakened partial-filling rule stays stuck locked after Stop (mutant caught RED)')
})

await check('mutant 5 caught: altering BUILD_MUTATING_REASON wording fails exact copy contract', () => {
  const mutant = pageSource.replace("const BUILD_MUTATING_REASON = 'Available when the build ends.'", "const BUILD_MUTATING_REASON = 'Wait for build.'")
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  assert.notEqual(evalMutant({}).BUILD_MUTATING_REASON, EXACT_REASON)
})

await check('mutant 6 caught: removing isBuildMutatingRef check from handleApprovedTextLabsGenerate lets drawer submit run during build', async () => {
  const target = 'if (isBuildMutatingRef.current) {\n      if (!invocation) {'
  assert.ok(pageSource.includes(target))
  const mutant = pageSource.replace(target, 'if (false) {\n      if (!invocation) {')
  const mutantAst = parseTsx(mutant, BUILD_GUARD_054_PAGE)
  const decl = findVarDecl(mutantAst, 'handleApprovedTextLabsGenerate')
  let called = 0
  const fn = evalTs(`(${decl.initializer.arguments[0].getText(mutantAst)})`, {
    isBuildMutatingRef: { current: true },
    BUILD_MUTATING_REASON: EXACT_REASON,
    effectivePresentationId: 'pres-1',
    studioShell: true,
    studioPartialLocalWorkRef: { current: new Set() },
    studioPartialMountedRef: { current: true },
    setStudioPartialRevision() {},
    saveSessionOnFirstAction() {},
    layoutServiceApis: { sendElementCommand: async () => ({ success: true }) },
    generationPanel: { setError() {} },
    handleTextLabsGenerate: async () => { called++; return { status: 'inserted', presentationId: 'pres-1', slideIndex: 2, elementIds: ['e1'] } },
    toast() {},
  })
  await fn({ slideIndex: 2 }, 'generate')
  assert.equal(called, 1, 'weakened drawer submit ran during build (mutant caught RED)')
})

await check('mutant 7 caught: removing displayed-session scoping leaks Session A build lock onto Session B', () => {
  const mutant = pageSource.replace(
    'const buildSessionCommitted = !currentSessionId\n    || currentSessionIdRef.current === currentSessionId\n    || currentSessionIdRef.current === null',
    'const buildSessionCommitted = true',
  )
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  const leaked = evalMutant({
    currentSessionId: 'sess-B',
    currentSessionIdRef: { current: 'sess-A' },
    wsSessionId: null,
    buildNarration: { active: true, phase: 'building', control: 'running' },
  })
  assert.equal(leaked.isBuildMutating, true, 'weakened session scoping leaked lock onto Session B (mutant caught RED)')
})

await check('mutant 8 caught: loosening NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED !== "false" breaks OFF parity when absent', () => {
  const mutant = pageSource.replace(
    "const studioBuildGuardEnabled = process.env.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED === 'true'",
    "const studioBuildGuardEnabled = process.env.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED !== 'false'",
  )
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  const leaked = evalMutant({
    env: { ...UAT_OTHER_SETTINGS },
    buildNarration: { active: true, phase: 'building', control: 'running', slideStates: {} },
  })
  assert.equal(leaked.isBuildMutating, true, 'loosened switch enabled guard when env var absent (mutant caught RED)')
})

await check('mutant 9 caught: restoring planning into BUILD_MUTATING_PHASES relocks bare planning (Row 1)', () => {
  const mutant = pageSource.replace(
    "const BUILD_MUTATING_PHASES = new Set<string>(['building', 'qa', 'finalizing'])",
    "const BUILD_MUTATING_PHASES = new Set<string>(['planning', 'building', 'qa', 'finalizing'])",
  )
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  const leaked = evalMutant({
    buildNarration: { active: true, phase: 'planning', control: 'running', slideStates: {} },
    currentStatus: null,
  })
  assert.equal(leaked.isBuildMutating, true, 'restored unconditional planning locks bare planning (mutant caught RED)')
})

await check('mutant 10 caught: dropping !buildGuardStopReleased keeps guard stuck after Stop timeout (Row 4)', () => {
  const mutant = pageSource.replace(
    'const isBuildMutating = studioBuildGuardEnabled\n    && !buildGuardStopReleased\n    && (activeGenerationMutating || buildStopPending || buildPhaseMutating || buildPartialFilling)',
    'const isBuildMutating = studioBuildGuardEnabled\n    && (activeGenerationMutating || buildStopPending || buildPhaseMutating || buildPartialFilling)',
  )
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  const stuck = evalMutant({
    buildNarration: { active: true, phase: 'building', control: 'running', slideStates: {}, guardReleasedByStopTimeout: true },
  })
  assert.equal(stuck.isBuildMutating, true, 'dropping stop-timeout release keeps guard stuck (mutant caught RED)')
})

await check('mutant 11 caught: dropping pausedSlideRunning unlocks paused while a slide is still landing (Row 6)', () => {
  const mutant = pageSource.replace(
    "&& Object.values(buildNarration.slideStates ?? {}).some((state) => state === 'building' || state === 'qa')",
    '&& false',
  )
  assert.notEqual(mutant, pageSource)
  const evalMutant = buildPageGuardEvaluator(mutant)
  const premature = evalMutant({
    buildNarration: { active: true, phase: 'paused', control: 'paused', slideStates: { 0: 'built', 1: 'building' } },
  })
  assert.equal(premature.isBuildMutating, false, 'dropping pausedSlideRunning prematurely unlocks paused build with running slide (mutant caught RED)')
})

await check('mutant 12 caught: clearing guardReleasedByStopTimeout on active-build status_update relocks build after Q&A turn (Row 4 #711)', () => {
  const mutant = heuristicsSource.replace(
    "let next = (!state.active && (action.status === 'thinking' || action.status === 'generating'))",
    "let next = (action.status === 'thinking' || action.status === 'generating')",
  )
  assert.notEqual(mutant, heuristicsSource)
  const js = ts.transpileModule(mutant, {
    fileName: BUILD_GUARD_054_HEURISTICS,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const mod = { exports: {} }
  vm.runInNewContext(js, { module: mod, exports: mod.exports, Object, Array, Number, String, Math, Date, JSON, RegExp })
  const { initialNarrationState, narrationReducer } = mod.exports
  const timedOut = {
    ...initialNarrationState(),
    active: true,
    source: 'typed',
    buildId: 'bld-m12',
    phase: 'building',
    control: 'running',
    guardReleasedByStopTimeout: true,
  }
  const afterQa = narrationReducer(timedOut, { type: 'status', status: 'thinking', text: 'Thinking...', ts: START_MS + 1000 })
  assert.equal(afterQa.guardReleasedByStopTimeout, undefined, 'weakened status handler wiped guardReleasedByStopTimeout')
  const relocked = evalPageGuard({ buildNarration: afterQa, currentStatus: null })
  assert.equal(relocked.isBuildMutating, true, 'weakened status handler permanently relocked dead build after Q&A (mutant caught RED)')
})

await check('mutant 13 caught: skipping paused in-flight slide settlement in sync_no_active_build leaves paused build permanently locked on reconnect (Row 3+6 #711)', () => {
  const mutant = heuristicsSource.replace(
    "if (base.phase === 'paused') {",
    'if (false) {',
  )
  assert.notEqual(mutant, heuristicsSource)
  const js = ts.transpileModule(mutant, {
    fileName: BUILD_GUARD_054_HEURISTICS,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const mod = { exports: {} }
  vm.runInNewContext(js, { module: mod, exports: mod.exports, Object, Array, Number, String, Math, Date, JSON, RegExp })
  const { initialNarrationState, narrationReducer } = mod.exports
  const pausedRunning = {
    ...initialNarrationState(),
    active: true,
    source: 'typed',
    buildId: 'bld-m13',
    phase: 'paused',
    control: 'paused',
    slideStates: { 0: 'built', 1: 'building' },
    slidesDone: 1,
  }
  const afterReconnect = narrationReducer(pausedRunning, { type: 'sync_no_active_build', ts: START_MS + 2000 })
  assert.equal(afterReconnect.slideStates[1], 'building', 'weakened sync_no_active_build left stale building slide')
  const stuck = evalPageGuard({ buildNarration: afterReconnect })
  assert.equal(stuck.isBuildMutating, true, 'weakened sync_no_active_build kept paused build permanently locked (mutant caught RED)')
})

// ============================================================================
// 7. studio-054-build-guard-strip.mjs exact recovery & drift/duplicate RED
// ============================================================================
console.log('7. studio-054-build-guard-strip.mjs exact recovery & drift/duplicate proofs')

await check('stripBuildGuard054 recovers ecdeff44 byte-for-byte for all 8 modified files and composes with stripStopOnly028 to recover bd57f184', () => {
  for (const rel of BUILD_GUARD_054_FILES) {
    const baseText = execFileSync('git', ['show', `${BUILD_GUARD_054_BASE_COMMIT}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    const after054 = stripVersionCheck060(rel, stripFinishedDecks053(rel, stripNotesSaveV2055(rel, stripVersionCheck060D2Idempotent(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, stripSafeRefine062Later(rel, stripSafeSlideMenu063Later(rel, stripStopExport065Later(rel, stripViewerReady073Later(rel, stripRefineStatus068Later(rel, stripJobEnd069Later(rel, stripOutlineDetail072Later(rel, stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel))))))))))))))))))))
    const peeled = stripBuildGuard054(rel, after054)
    assert.equal(peeled, baseText, `${rel} must recover ${BUILD_GUARD_054_BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    // Unrelated edits preserved verbatim
    const edited = `${after054}\n// unrelated-edit-sentinel\n`
    assert.notEqual(stripBuildGuard054(rel, edited), baseText)
    assert.ok(stripBuildGuard054(rel, edited).endsWith('\n// unrelated-edit-sentinel\n'))
    // Re-applying fails RED
    assert.throws(() => stripBuildGuard054(rel, peeled), { code: 'ERR_ASSERTION' })
  }
  assert.equal(stripBuildGuard054('lib/unrelated.ts', 'hello'), 'hello')

  // Composition with stripStopOnly028 recovers pre/join-studio-2 (bd57f184) byte-for-byte for app/builder/page.tsx
  const join2Commit = 'bd57f1848d905888092839ace0a77f4b85b9231f'
  const join2Page = execFileSync('git', ['show', `${join2Commit}:${BUILD_GUARD_054_PAGE}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, stripStopCapability057(BUILD_GUARD_054_PAGE, stripRealLimit051Later(BUILD_GUARD_054_PAGE, stripManualGeometry111R2Later(BUILD_GUARD_054_PAGE, stripSafeSlideMenu063Later(BUILD_GUARD_054_PAGE, stripStopExport065Later(BUILD_GUARD_054_PAGE, stripRefineStatus068Later(BUILD_GUARD_054_PAGE, stripJobEnd069Later(BUILD_GUARD_054_PAGE, stripOutlineDetail072Later(BUILD_GUARD_054_PAGE, stripNoCheckout077Later(BUILD_GUARD_054_PAGE, stripDraftWhileBusy078Later(BUILD_GUARD_054_PAGE, stripErrorPage079Later(BUILD_GUARD_054_PAGE, stripCostAlerts080Later(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE))))))))))))))))
  assert.equal(composedPeeled, join2Page, 'stripStopOnly028(stripBuildGuard054(page.tsx)) must recover bd57f184 byte-for-byte')
})

await check('every hunk in BUILD_GUARD_054_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {
  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {
    const current = stripVersionCheck060(rel, stripFinishedDecks053(rel, stripNotesSaveV2055(rel, stripVersionCheck060D2Idempotent(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, stripSafeRefine062Later(rel, stripSafeSlideMenu063Later(rel, stripStopExport065Later(rel, stripViewerReady073Later(rel, stripRefineStatus068Later(rel, stripJobEnd069Later(rel, stripOutlineDetail072Later(rel, stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel))))))))))))))))))))
    for (const [after, _before, label] of pairs) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const broken = `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`
      const drifted = current.replace(after, () => broken)
      assert.notEqual(drifted, current, `${rel} :: ${label} drift setup must change text`)
      assert.throws(() => stripBuildGuard054(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} drift must fail`)
      const duplicated = `${current}\n${after}`
      assert.throws(() => stripBuildGuard054(rel, duplicated), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} duplicate must fail`)
    }
  }
})

await check('join-registry readiness (#711): BUILD_GUARD_054_SCOPE_FILES, BUILD_GUARD_054_ENV_BLOCK, and base-tolerant stripBuildGuard054Later satisfy studio-later-changes.mjs + stripBlockA contract', () => {
  // 1. BUILD_GUARD_054_SCOPE_FILES covers every Piece 054 file + studio-later-changes.mjs and is registered in LATER_CHANGE_FILES
  for (const rel of BUILD_GUARD_054_FILES) {
    assert.ok(BUILD_GUARD_054_SCOPE_FILES.has(rel), `BUILD_GUARD_054_SCOPE_FILES must include ${rel}`)
  }
  assert.ok(BUILD_GUARD_054_SCOPE_FILES.has('scripts/studio-later-changes.mjs'), 'BUILD_GUARD_054_SCOPE_FILES must include registry file for join')
  for (const rel of BUILD_GUARD_054_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `LATER_CHANGE_FILES must include ${rel}`)
  }
  assert.ok(LATER_ENV_BLOCKS.includes(BUILD_GUARD_054_ENV_BLOCK), 'LATER_ENV_BLOCKS must register BUILD_GUARD_054_ENV_BLOCK')
  const idx054 = LATER_STRIPS.indexOf(stripBuildGuard054Later)
  const idxBlockA = LATER_STRIPS.indexOf(stripBlockA)
  assert.ok(idx054 !== -1 && idxBlockA !== -1 && idx054 < idxBlockA, 'stripBuildGuard054Later must be registered in LATER_STRIPS ahead of stripBlockA')

  // 2. BUILD_GUARD_054_ENV_BLOCK matches .env.example tail and recovers ecdeff44 byte-for-byte
  const envBase = execFileSync('git', ['show', `${BUILD_GUARD_054_BASE_COMMIT}:${BUILD_GUARD_054_ENV}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
  assert.ok(envExampleSource.includes(BUILD_GUARD_054_ENV_BLOCK.trim()), '.env.example must contain exact BUILD_GUARD_054_ENV_BLOCK')
  assert.equal(stripBuildGuard054Later(BUILD_GUARD_054_ENV, envExampleSource), envBase, 'stripBuildGuard054Later(.env.example) must recover ecdeff44 byte-for-byte')
  assert.equal(stripBuildGuard054Later(BUILD_GUARD_054_ENV, envBase), envBase, 'stripBuildGuard054Later(.env.example, base) must be a no-op')
  assert.throws(
    () => stripBuildGuard054Later(BUILD_GUARD_054_ENV, envExampleSource.replace('Piece 054', 'Piece 999')),
    { code: 'ERR_ASSERTION' },
    'drifted .env.example block must throw ERR_ASSERTION',
  )
  assert.throws(
    () => stripBuildGuard054Later(BUILD_GUARD_054_ENV, `${envExampleSource}\n${BUILD_GUARD_054_ENV_BLOCK}`),
    { code: 'ERR_ASSERTION' },
    'duplicate .env.example block must throw ERR_ASSERTION',
  )

  // 3. Base-tolerant stripBuildGuard054Later: recovers ecdeff44 on current (after 060), no-op on 0/N (base & 2nd pass), throws on partial 1..N-1 & >1 duplicate
  for (const rel of BUILD_GUARD_054_FILES) {
    const current = stripVersionCheck060(rel, stripFinishedDecks053(rel, stripNotesSaveV2055(rel, stripVersionCheck060D2Idempotent(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, stripSafeRefine062Later(rel, stripSafeSlideMenu063Later(rel, stripStopExport065Later(rel, stripViewerReady073Later(rel, stripRefineStatus068Later(rel, stripJobEnd069Later(rel, stripOutlineDetail072Later(rel, stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel))))))))))))))))))))
    const baseText = execFileSync('git', ['show', `${BUILD_GUARD_054_BASE_COMMIT}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    const peeled = stripBuildGuard054Later(rel, current)
    assert.equal(peeled, baseText, `stripBuildGuard054Later(${rel}, current) must recover ecdeff44 byte-for-byte`)
    assert.equal(stripBuildGuard054Later(rel, baseText), baseText, `stripBuildGuard054Later(${rel}, base) must be a no-op (0/N hunks)`)
    assert.equal(stripBuildGuard054Later(rel, peeled), peeled, `stripBuildGuard054Later(${rel}) must be idempotent on 2nd pass`)
    if (rel !== BUILD_GUARD_054_ENV) {
      const [firstAfter] = BUILD_GUARD_054_PAIRS[rel][0]
      const partial = current.replace(firstAfter, () => '/*PARTIAL-DRIFT*/')
      assert.throws(() => stripBuildGuard054Later(rel, partial), { code: 'ERR_ASSERTION' }, `${rel} partial match must throw ERR_ASSERTION`)
      assert.throws(() => stripBuildGuard054Later(rel, `${current}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `${rel} >1 duplicate must throw ERR_ASSERTION`)
    }
  }

  // 4. Composition ahead of stripBlockA on components/presentation-viewer.tsx (both current and pre-054 base)
  const viewerBasePreBlockA = execFileSync('git', ['show', `b2f4f798ab0e168978a02cc2b5c0967971dd86d5:${BUILD_GUARD_054_VIEWER}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
  const viewerPeeled = stripBlockA(
    BUILD_GUARD_054_VIEWER,
    stripBuildGuard054Later(BUILD_GUARD_054_VIEWER, stripVersionCheck060(BUILD_GUARD_054_VIEWER, stripNotesSaveV2055(BUILD_GUARD_054_VIEWER, stripVersionCheck060D2Idempotent(BUILD_GUARD_054_VIEWER, stripSafeRefine062Later(BUILD_GUARD_054_VIEWER, stripSafeSlideMenu063Later(BUILD_GUARD_054_VIEWER, stripStopExport065Later(BUILD_GUARD_054_VIEWER, stripViewerReady073Later(BUILD_GUARD_054_VIEWER, readFile(BUILD_GUARD_054_VIEWER))))))))),
  )
  assert.equal(viewerPeeled, viewerBasePreBlockA, 'stripBlockA(stripBuildGuard054Later(presentation-viewer.tsx)) must recover pre-Block-A cleanly')
  assert.equal(
    stripBlockA(BUILD_GUARD_054_VIEWER, stripBuildGuard054Later(BUILD_GUARD_054_VIEWER, viewerBasePreBlockA)),
    viewerBasePreBlockA,
    'composition on pre-Block-A base must be a clean no-op',
  )

  // 5. Registry self-strip on scripts/studio-later-changes.mjs cleanly removes all 3 registered LATER-CHANGE lines and is idempotent
  const regCurrent = readFile('scripts/studio-later-changes.mjs')
  const regStripped = stripBuildGuard054Later('scripts/studio-later-changes.mjs', regCurrent)
  assert.equal(regStripped.includes('studio-054-build-guard-strip.mjs'), false, 'registered LATER-CHANGE lines stripped cleanly')
  assert.equal(regCurrent.split('\n').length - regStripped.split('\n').length, 3, 'exact 3 Piece 054 registry lines removed')
  assert.equal(stripBuildGuard054Later('scripts/studio-later-changes.mjs', regStripped), regStripped, 'registry strip is idempotent on 2nd pass')
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
