// Piece 054 (E06-2, Lock authoring during a build) — comprehensive 100% offline proof suite.
// Zero Chrome, zero Playwright, zero next build, zero live network calls.
//
// Proves:
//   1. app/builder/page.tsx: AST-extracted isBuildMutating state machine for the displayed session
//      (planning, building, qa, finalizing, partial filling, outstanding Stop/Resume, active generation,
//      cross-session isolation, WS disconnect safety, stoppedUnlock / errorUnlock / completeUnlock),
//      entry-close useEffect (all mutation panels close on false->true entry), settled-clear useEffect,
//      and drawer submit / panel open / addSlideV2 / TextBoxFormatPanel / ElementFormatPanel /
//      SlideGenerationPanel ref guards returning "Available when the build ends.".
//   2. components/builder/presentation-area.tsx: passes isBuildMutating through cleanly while keeping
//      isGenerating overlay expression unchanged (independent of overlay), and blocks inline selection/move
//      callbacks during build without regressing Stop/Resume (028) or viewing chrome.
//   3. components/presentation-viewer.tsx & components/version-history-panel-v2.tsx:
//      - buildReadOnly at slide 3 of 6 (isGenerating=false, isBuildMutating=true):
//        strip navigation (handleGoToSlide) WORKS; rail CRUD + drag-and-drop disabled;
//        keyboard, chat-command, beginStudioNativeSlideMutation, panel, and restore entries all check
//        the same current ref (isBuildMutatingRef) and send NOTHING;
//        direct editing in the frame blocked via bg-transparent guard shield (0 viewing slide pixel changes)
//        and incoming frame-edit events blocked while save_status acknowledgements stay untouched;
//        Present & authoring toolbar controls disabled and explain "Available when the build ends.".
//      - VersionHistoryPanelV2 rendered in mini-React host: history list readable, Restore disabled with
//        "Available when the build ends.", stale confirm closure blocked synchronously via canRestore ref,
//        and unlocks cleanly after build ends (stoppedUnlock / complete).
//   4. Model-free 6-slide build baseline comparison: real WS hook + real useBuildNarration + real page.tsx
//      wiring compared against peeled ecdeff44 baseline (accepted builder writes, Stop/Resume controls,
//      save acknowledgements, slide progress match baseline 100%, with 0 authoring writes during build).
//   5. Negative-control mutants (7 load-bearing guards proven caught RED when weakened).
//   6. studio-054-build-guard-strip.mjs: exact-once byte-for-byte recovery of ecdeff44 for all 4 product
//      files, composition with stripStopOnly028 to recover bd57f184, and 0-match drift / 2-match duplicate RED.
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
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { Root, hostNodes, textOf } from './studio-chat-harness/mini-react.mjs'
import { createModuleLoader } from './studio-chat-harness/module-loader.mjs'
import { esmPackages, lucideStub } from './studio-chat-harness/esm-packages.mjs'
import { runBuildResumeTranscript } from './studio-chat-harness/build-resume-transcript.mjs'
import {
  BUILD_GUARD_054_AREA,
  BUILD_GUARD_054_BASE_COMMIT,
  BUILD_GUARD_054_FILES,
  BUILD_GUARD_054_PAGE,
  BUILD_GUARD_054_PAIRS,
  BUILD_GUARD_054_VERSIONS_V2,
  BUILD_GUARD_054_VIEWER,
  stripBuildGuard054,
} from './studio-054-build-guard-strip.mjs'
import { stripStopOnly028 } from './studio-028-stop-only-strip.mjs'
import { stripNotesSave055 } from './studio-055-notes-save-strip.mjs'
import { stripVersionCheck060 } from './studio-060-version-check-strip.mjs'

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

const pageAst = parseTsx(pageSource, BUILD_GUARD_054_PAGE)
const areaAst = parseTsx(areaSource, BUILD_GUARD_054_AREA)
const viewerAst = parseTsx(viewerSource, BUILD_GUARD_054_VIEWER)

// ============================================================================
// 1. app/builder/page.tsx — isBuildMutating state machine, panel close & drawers
// ============================================================================
console.log('1. app/builder/page.tsx: isBuildMutating state machine, panel close & drawer blocks')

function buildPageGuardEvaluator(source = pageSource) {
  const start = source.indexOf('const BUILD_MUTATING_REASON =')
  const endRef = source.indexOf('const isBuildMutatingRef = useRef(false)', start)
  assert.ok(start >= 0 && endRef > start, 'BUILD_MUTATING_* constants must exist in page.tsx')
  const constsBlock = source.slice(start, endRef)

  const calcStart = source.indexOf('const displayedBuildSessionId =')
  const calcEnd = source.indexOf('isBuildMutatingRef.current = isBuildMutating', calcStart)
  assert.ok(calcStart >= 0 && calcEnd > calcStart, 'isBuildMutating computation block must exist in page.tsx')
  const calcBlock = source.slice(calcStart, calcEnd)

  const fnSrc = `(function(input) {
    const {
      currentSessionId = 'sess-A',
      wsSessionId = 'sess-A',
      currentSessionIdRef = { current: 'sess-A' },
      effectiveBuildNarrationEnabled = true,
      buildNarration = { active: false, phase: 'idle', control: 'running' },
      isGeneratingFinal = false,
      isGeneratingStrawman = false,
      currentStatus = null,
      narrationCenterStage = 'default',
      studioPartialPending = false,
    } = input;
    ${constsBlock}
    ${calcBlock}
    return {
      BUILD_MUTATING_REASON,
      displayedBuildSessionId,
      buildSessionCommitted,
      buildMatchesDisplayedSession,
      narrationSettledForDisplayedSession,
      activeGenerationMutating,
      buildStopPending,
      buildPhaseMutating,
      buildPartialFilling,
      isBuildMutating,
    };
  })`
  return evalTs(fnSrc, { Set, Boolean })
}

const evalPageGuard = buildPageGuardEvaluator()

await check('page.tsx isBuildMutating activates across planning, building, qa, finalizing, partial filling, outstanding Stop/Resume, and active generation (independent of legacy overlay)', () => {
  // Exact explanation copy
  assert.equal(evalPageGuard({}).BUILD_MUTATING_REASON, EXACT_REASON)
  assert.equal(evalPageGuard({}).isBuildMutating, false, 'idle session must not be locked')

  // All 4 mutating phases lock even with isGeneratingFinal=false and isGeneratingStrawman=false
  for (const phase of ['planning', 'building', 'qa', 'finalizing']) {
    const res = evalPageGuard({
      buildNarration: { active: true, phase, control: 'running' },
      isGeneratingFinal: false,
      isGeneratingStrawman: false,
    })
    assert.equal(res.isBuildMutating, true, `phase=${phase} must lock authoring`)
    assert.equal(res.buildPhaseMutating, true, `phase=${phase} must set buildPhaseMutating`)
  }

  // Partial filling holds lock even if phase is idle/strawman or pending admission
  assert.equal(
    evalPageGuard({ narrationCenterStage: 'final_fill', buildNarration: { active: true, phase: 'building', control: 'running' } }).isBuildMutating,
    true,
    'final_fill during building must stay locked',
  )
  assert.equal(
    evalPageGuard({ studioPartialPending: true, buildNarration: { active: true, phase: 'strawman', control: 'running' } }).isBuildMutating,
    true,
    'studioPartialPending must keep isBuildMutating active',
  )

  // Outstanding Stop and Resume hold lock even if phase already changed or generation flags are false
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'stopped', control: 'stop_requested' } }).isBuildMutating,
    true,
    'stop_requested must keep isBuildMutating active until confirmed server stop',
  )
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'stopped', control: 'resume_requested' } }).isBuildMutating,
    true,
    'resume_requested must immediately re-lock authoring',
  )

  // Active generation locks both with narration on and narration off
  for (const enabled of [true, false]) {
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, isGeneratingFinal: true }).isBuildMutating, true)
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, isGeneratingStrawman: true }).isBuildMutating, true)
    assert.equal(evalPageGuard({ effectiveBuildNarrationEnabled: enabled, currentStatus: { status: 'generating' } }).isBuildMutating, true)
  }

  // awaiting_user (outline review) without active generation is unlocked
  assert.equal(
    evalPageGuard({ buildNarration: { active: true, phase: 'awaiting_user', control: 'running' } }).isBuildMutating,
    false,
    'awaiting_user review without active generation must not lock',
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
    buildNarration: { active: true, phase: 'planning', control: 'running' },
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

  // Settled-clear useEffect clears legacy flags on false -> true
  const settledEffects = findUseEffects(pageAst, call => call.arguments[0].getText(pageAst).includes('const enteredSettled = narrationSettledForDisplayedSession'))
  assert.equal(settledEffects.length, 1, 'expected exactly one settled-clear useEffect')
  const settledBody = settledEffects[0].arguments[0].getText(pageAst)
  const flags = { final: true, strawman: true, reuse: true }
  const prevBuildSettledRef = { current: false }
  const runSettled = narrationSettledForDisplayedSession => evalTs(`(${settledBody})()`, {
    narrationSettledForDisplayedSession,
    prevBuildSettledRef,
    setIsGeneratingFinal: v => { flags.final = v },
    setIsGeneratingStrawman: v => { flags.strawman = v },
    setTemplateReuseAwaitingInput: v => { flags.reuse = v },
  })
  runSettled(false)
  assert.deepEqual(flags, { final: true, strawman: true, reuse: true })
  runSettled(true)
  assert.deepEqual(flags, { final: false, strawman: false, reuse: false })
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

function createViewerHarness(mutatedViewerSource = viewerSource) {
  const ast = parseTsx(mutatedViewerSource, BUILD_GUARD_054_VIEWER)
  const VIEWER_ORIGIN = 'https://layout.example.test'
  const posted = []
  const listeners = { keydown: new Set(), message: new Set() }
  const state = {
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

  const isBuildMutatingRef = {
    get current() { return state.isBuildMutating || state.isGenerating },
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
    get buildMutating() { return state.isBuildMutating || state.isGenerating },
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
    presentNavigationCommand: () => null,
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
    iframeWindow,
    VIEWER_ORIGIN,
    runCloseFx,
    runWorkflowFx,
    getChatParity,
    dispatchKey(key, opts = {}) {
      const ev = {
        key,
        ctrlKey: Boolean(opts.ctrlKey),
        metaKey: Boolean(opts.metaKey),
        altKey: false,
        shiftKey: false,
        defaultPrevented: false,
        isComposing: false,
        keyCode: 0,
        target: new MockEl(),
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

  // Exact copy wired on Present, Add Slide, Add Element, Format, Template, Theme, Mode->Edit, Show->Grids/Borders/Master, Replace picture, Rail Add Slide, VersionHistoryPanelV2
  assert.ok(viewerSource.includes("const BUILD_MUTATING_REASON = 'Available when the build ends.'"))
  assert.ok(viewerSource.includes('building={buildMutating} buildingReason={BUILD_MUTATING_REASON} canRestore={() => !isBuildMutatingRef.current}'))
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
  root.unmount()
})

// ============================================================================
// 4. Model-free build write comparison vs baseline (ecdeff44)
// ============================================================================
console.log('4. Model-free build write comparison vs baseline (ecdeff44)')

await check('accepted writes & Stop/Resume controls of model-free build transcripts match ecdeff44 baseline 100% while blocking all concurrent authoring writes', async () => {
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

  // Run A: current Piece 054 tree
  const currentRuns = {}
  for (const scenario of scenarios) {
    currentRuns[scenario] = await runBuildResumeTranscript({ root: repo, fixture: liveJ7, scenario, flag: 'on', director: 'on' })
    assert.deepEqual(currentRuns[scenario].failures, [], `054 run ${scenario} must have 0 failures`)
    assert.deepEqual(currentRuns[scenario].diagnostics.uncaught, [], `054 run ${scenario} must have 0 uncaught errors`)
  }

  // Run B: baseline ecdeff44 tree (peeled in memory via stripBuildGuard054 ONLY)
  const baselineRuns = {}
  const fsReal = fs.readFileSync
  const peeledRoot = repo.endsWith(path.sep) ? repo + path.sep : `${repo}${path.sep}./`
  fs.readFileSync = function patchedRead(file, ...rest) {
    const text = fsReal.call(fs, file, ...rest)
    if (typeof file !== 'string') return text
    const rel = path.relative(repo, file)
    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, text) : text
  }
  try {
    for (const scenario of scenarios) {
      baselineRuns[scenario] = await runBuildResumeTranscript({ root: peeledRoot, fixture: liveJ7, scenario, flag: 'on', director: 'on' })
    }
  } finally {
    fs.readFileSync = fsReal
  }

  // Compare EVERY builder write, outbound frame, control request, and checkpoint against baseline!
  for (const scenario of scenarios) {
    assert.equal(currentRuns[scenario].outbound, baselineRuns[scenario].outbound, `${scenario}: outbound WS bytes must match baseline 100%`)
    assert.equal(JSON.stringify(currentRuns[scenario].controlRequests), JSON.stringify(baselineRuns[scenario].controlRequests), `${scenario}: Stop/Resume control writes must match baseline 100%`)
    assert.equal(JSON.stringify(currentRuns[scenario].calls), JSON.stringify(baselineRuns[scenario].calls), `${scenario}: builder write call log must match baseline 100%`)
    assert.equal(JSON.stringify(currentRuns[scenario].checkpoints), JSON.stringify(baselineRuns[scenario].checkpoints), `${scenario}: build progress/checkpoints must match baseline 100%`)
  }

  // Verify the real state transitions recorded in those checkpoints drive isBuildMutating cleanly:
  // mid-build -> locked (true), confirmed stop -> unlocked (false), resume -> locked (true), complete -> unlocked (false)
  const stopResumeRun = currentRuns[scenarios[0]]
  assert.ok(stopResumeRun.checkpoints.length >= 2, 'expected multi-checkpoint stop/resume transcript')
  let sawLockedMidBuild = false
  let sawUnlockedStopped = false
  for (const cp of stopResumeRun.checkpoints) {
    const guard = evalPageGuard({
      buildNarration: cp.narration,
      narrationCenterStage: cp.narration?.buildPresentationId && !['idle', 'planning', 'strawman', 'awaiting_user', 'complete'].includes(cp.narration.phase) ? 'final_fill' : 'default',
    })
    if (cp.narration?.phase === 'building') {
      assert.equal(guard.isBuildMutating, true, `checkpoint ${cp.label} (building) must lock authoring`)
      sawLockedMidBuild = true
    }
    if (cp.narration?.phase === 'stopped' && cp.narration?.control === 'stopped') {
      assert.equal(guard.isBuildMutating, false, `checkpoint ${cp.label} (confirmed stopped) must unlock authoring`)
      sawUnlockedStopped = true
    }
  }
  assert.ok(sawLockedMidBuild, 'transcript must observe locked mid-build state')
  assert.ok(sawUnlockedStopped, 'transcript must observe unlocked confirmed-stopped state')
})

// ============================================================================
// 5. Negative-control mutants (every critical guard proven load-bearing!)
// ============================================================================
console.log('5. Negative-control mutants (7 load-bearing guards caught RED)')

await check('mutant 1 caught: removing isBuildMutatingRef.current from handleKeyDown lets E/G/B slip through during narration build', () => {
  const mutant = viewerSource.replace('if (isGenerating || isBuildMutatingRef.current) return', 'if (isGenerating) return')
  assert.notEqual(mutant, viewerSource)
  const h = createViewerHarness(mutant)
  h.state.isGenerating = false
  h.state.isBuildMutating = true
  // Spy on handleToggleGrid directly so we verify keydown entry didn't block it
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

// ============================================================================
// 6. studio-054-build-guard-strip.mjs exact recovery & drift/duplicate RED
// ============================================================================
console.log('6. studio-054-build-guard-strip.mjs exact recovery & drift/duplicate proofs')

await check('stripBuildGuard054 recovers ecdeff44 byte-for-byte for all 4 product files and composes with stripStopOnly028 to recover bd57f184', () => {
  for (const rel of BUILD_GUARD_054_FILES) {
    const baseText = execFileSync('git', ['show', `${BUILD_GUARD_054_BASE_COMMIT}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    const after054 = stripNotesSave055(rel, stripVersionCheck060(rel, readFile(rel)))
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
  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE)))
  assert.equal(composedPeeled, join2Page, 'stripStopOnly028(stripBuildGuard054(page.tsx)) must recover bd57f184 byte-for-byte')
})

await check('every hunk in BUILD_GUARD_054_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {
  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {
    const current = stripNotesSave055(rel, stripVersionCheck060(rel, readFile(rel)))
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

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
