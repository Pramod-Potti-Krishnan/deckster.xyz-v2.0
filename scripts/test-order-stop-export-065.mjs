// Piece 065 (E06-3 / E06-5 / E06-6 / E06-13): Stop from the deck and keep finished slides — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true', default OFF):
//   1. foldedStop: chatCleanStop & chatCleanContinue flow from page.tsx through PresentationArea to StageRibbon even
//      with chat folded (CHAT_CLEAN ON); PauseStopControl shows Stop while running (disabled while pending), Continue
//      ONLY on explicit canResume === true, ZERO Pause; on error StageRibbon shows Dismiss (for this build only) and
//      Review in chat (opening saved request without sending).
//   2. partialDownload: delivery controls stay mounted; Download enables ONLY for a settled final or a confirmed
//      terminal partial with matching persisted deck and >= 1 finished slide (e.g. stopped at 3 of 8 -> Download shows
//      3 finished slides); outline, mid-build, pending stop, mismatched deck, and empty error stay disabled explaining
//      "Waiting for finished slides"; partial Publish stays OFF.
//   3. waitingOnce: deferred branch replaces welcome with waiting during planning (never mounts both screens).
//   4. PresentationViewer uses matching plan total while filling, clamps position, then uses persisted count, keeps
//      deliveryControls mounted, and studio-canvas.css keeps a compact counter below 560px scoped to flag-on marker.
//   5. CA2-2427 / CA2-2565 OFF parity across all nonliteral flag values vs base b6a0871b, plus exact strip recovery.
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
import postcss from 'postcss'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { esmPackages, lucideStub } from './studio-chat-harness/esm-packages.mjs'
import { stripViewerReady073Later } from './studio-073-viewer-ready-strip.mjs'
import { stripRefineStatus068Later } from './studio-068-refine-status-strip.mjs'
import { stripCostAlerts080Later } from './studio-080-cost-alerts-strip.mjs'
import { stripErrorPage079Later } from './studio-079-error-page-strip.mjs'
import { stripDraftWhileBusy078Later } from './studio-078-draft-while-busy-strip.mjs'
import { stripNoCheckout077Later } from './studio-077-no-checkout-strip.mjs'
import { stripOutlineDetail072Later } from './studio-072-outline-detail-strip.mjs'
import { stripJobEnd069Later } from './studio-069-job-end-strip.mjs'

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

const BASE_COMMIT = '49e79b99abfecd64a9a66b32adf8c7c2617e5de4'
const FLAG = 'NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

const PAGE_PATH = 'app/builder/page.tsx'
const RIBBON_PATH = 'components/build-narration/stage-ribbon.tsx'
const CONTROL_PATH = 'components/build-narration/pause-stop-control.tsx'
const AREA_PATH = 'components/builder/presentation-area.tsx'
const DOWNLOAD_PATH = 'components/presentation-download-controls.tsx'
const VIEWER_PATH = 'components/presentation-viewer.tsx'
const CSS_PATH = 'components/builder/studio-canvas.css'

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 8).join('\n       ')}`)
  }
}

const FRAGMENT = '__Fragment'
const jsx = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) })
const JSX_OPTIONS = {
  jsx: ts.JsxEmit.React,
  jsxFactory: '__jsx',
  jsxFragmentFactory: FRAGMENT,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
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

function findAllNodes(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findAllNodes(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  findAllNodes(node.children, predicate, out)
  return out
}

function treeText(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(treeText).join('')
  return treeText(node.children)
}

function serialiseTree(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(serialiseTree).join('')
  if (node.type === FRAGMENT) return serialiseTree(node.children)
  const attrs = Object.keys(node.props || {})
    .sort()
    .map((key) => typeof node.props[key] === 'function' ? `${key}=<fn>` : `${key}=${JSON.stringify(node.props[key])}`)
  return `<${String(node.type)}${attrs.length ? ' ' + attrs.join(' ') : ''}>${serialiseTree(node.children)}</${String(node.type)}>`
}

function makeNarration(over = {}) {
  return {
    active: true,
    phase: 'building',
    phaseLabel: 'Building your slides…',
    control: 'running',
    startedAt: 1_700_000_000_000,
    buildId: 'bld-065',
    buildPresentationId: 'deck-065',
    slidesDone: 3,
    slideCount: 8,
    ghosts: [],
    slideStates: {},
    deckEvents: [],
    focusSlide: null,
    pinnedSlide: null,
    seqCounter: 1,
    lastEventAt: 1_700_000_005_000,
    seenEphemeralIds: [],
    retiredBuildIds: [],
    canResume: null,
    ...over,
  }
}

function makeRadixMenuStub() {
  return {
    DropdownMenu: ({ children }) => React.createElement('div', { 'data-dropdown': 'root' }, children),
    DropdownMenuTrigger: ({ children, asChild }) => asChild ? children : React.createElement('button', null, children),
    DropdownMenuContent: ({ children }) => React.createElement('div', { 'data-dropdown': 'content' }, children),
    DropdownMenuItem: ({ children, onClick, disabled, ...p }) => React.createElement('button', { type: 'button', disabled: Boolean(disabled), onClick, ...p }, children),
    DropdownMenuLabel: ({ children, ...p }) => React.createElement('div', { 'data-dropdown': 'label', ...p }, children),
    DropdownMenuPortal: ({ children }) => React.createElement(React.Fragment, null, children),
    DropdownMenuSeparator: () => React.createElement('hr'),
  }
}

function makeAlertDialogStub() {
  return {
    AlertDialog: ({ open, children }) => open ? React.createElement('div', { 'data-alert-dialog': 'open' }, children) : null,
    AlertDialogAction: ({ children, onClick }) => React.createElement('button', { type: 'button', 'data-alert-action': 'confirm', onClick }, children),
    AlertDialogCancel: ({ children }) => React.createElement('button', { type: 'button', 'data-alert-action': 'cancel' }, children),
    AlertDialogContent: ({ children }) => React.createElement('div', null, children),
    AlertDialogDescription: ({ children }) => React.createElement('p', null, children),
    AlertDialogFooter: ({ children }) => React.createElement('div', null, children),
    AlertDialogHeader: ({ children }) => React.createElement('div', null, children),
    AlertDialogTitle: ({ children }) => React.createElement('h3', null, children),
  }
}

function createRibbonWorld(env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const loader = createModuleLoader({
    root: repo,
    globals: {
      ...envObj.globals,
      process: { env: { ...env } },
      console: { log() {}, info() {}, warn() {}, error() {} },
    },
    stubs: {
      ...esmPackages(React),
      'lucide-react': lucideStub(React),
      'framer-motion': {
        AnimatePresence: ({ children }) => React.createElement(React.Fragment, null, children),
        motion: { p: ({ children, initial, animate, exit, transition, ...rest }) => React.createElement('p', rest, children) },
      },
      './stage-icons': { StageIcon: () => React.createElement('span', { 'data-stage-icon': 'true' }) },
      './motion': { PHASE_SWAP_S: 0 },
      './studio-build-status.css': {},
      '@/components/ui/alert-dialog': makeAlertDialogStub(),
    },
  })
  const { StageRibbon } = loader.load(RIBBON_PATH)
  const { PauseStopControl } = loader.load(CONTROL_PATH)
  return { StageRibbon, PauseStopControl }
}

function createDownloadWorld(env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const pdfCalls = []
  const pptxCalls = []
  const loader = createModuleLoader({
    root: repo,
    globals: {
      ...envObj.globals,
      process: { env: { ...env } },
      console: { log() {}, info() {}, warn() {}, error() {} },
    },
    stubs: {
      ...esmPackages(React),
      'lucide-react': lucideStub(React),
      '@/components/ui/dropdown-menu': makeRadixMenuStub(),
      '@/lib/api/download-service': {
        downloadPDF: async (...a) => { pdfCalls.push(a); return { success: true } },
        downloadPPTX: async (...a) => { pptxCalls.push(a); return { success: true } },
      },
      '@/hooks/use-toast': { useToast: () => ({ toast() {} }) },
      '@/lib/studio-top-bar-v2': { STUDIO_TOP_BAR_V2_ENABLED: false },
      '@/components/studio-disabled-reason': {
        StudioDisabledReason: ({ reason, label, children }) =>
          React.createElement('span', { 'data-disabled-reason': reason ?? '', 'data-disabled-label': label, title: reason ?? undefined }, children),
      },
      './studio-delivery.css': {},
    },
  })
  const { PresentationDownloadControls } = loader.load(DOWNLOAD_PATH)
  return { PresentationDownloadControls, pdfCalls, pptxCalls }
}

function createPresentationAreaWorld(env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const capturedViewerProps = []
  const capturedPublishProps = []
  const { PresentationDownloadControls } = createDownloadWorld(env)
  const { StageRibbon } = createRibbonWorld(env)
  const loader = createModuleLoader({
    root: repo,
    globals: {
      ...envObj.globals,
      process: { env: { ...env } },
      console: { log() {}, info() {}, warn() {}, error() {} },
    },
    stubs: {
      ...esmPackages(React),
      'react-dom': { createPortal: (node) => React.createElement('div', { 'data-portal': 'true' }, node) },
      'lucide-react': lucideStub(React),
      '@/components/builder/studio-waiting-state': {
        StudioWaitingState: (p) => React.createElement('div', { 'data-stub': 'StudioWaitingState', 'data-activity': p.activity ?? '' }, 'Waiting'),
      },
      '@/components/builder/studio-welcome-stage': {
        StudioWelcomeStage: (p) => React.createElement('div', { 'data-stub': 'StudioWelcomeStage', 'data-planning': String(Boolean(p.planning)) }, 'Welcome'),
      },
      '@/components/presentation-viewer': {
        PresentationViewer: (props) => {
          capturedViewerProps.push(props)
          return React.createElement('div', { 'data-stub': 'PresentationViewer' },
            props.stageChrome?.ribbon ?? null,
            props.stageChrome?.placeholder ?? null,
            React.createElement('div', { 'data-captured-delivery': 'true' }, props.downloadControls ?? null),
          )
        },
      },
      '@/components/presentation-download-controls': { PresentationDownloadControls },
      '@/components/publish-dialog': {
        PublishControls: (props) => {
          capturedPublishProps.push(props)
          return React.createElement('button', {
            type: 'button',
            'data-stub': 'PublishControls',
            'data-has-final-deck': String(Boolean(props.hasFinalDeck)),
            disabled: !props.hasFinalDeck,
          }, 'Publish')
        },
      },
      '@/components/slide-building-loader': { SlideBuildingLoader: () => React.createElement('div', { 'data-stub': 'SlideBuildingLoader' }) },
      '@/components/build-narration/stage-placeholder': { StagePlaceholder: () => React.createElement('div', { 'data-stub': 'StagePlaceholder' }) },
      '@/components/build-narration/stage-ribbon': { StageRibbon },
      '@/components/build-narration/stage-progress-footer': { StageProgressFooter: () => React.createElement('div', { 'data-stub': 'StageProgressFooter' }) },
      '@/components/build-narration/slide-frame-glow': { SlideFrameGlow: () => null },
      '@/components/build-narration/qa-pill': { QAPill: () => null },
      '@/components/build-narration/slide-context-card': { SlideContextCard: () => null },
      '@/components/build-narration/use-stage-walkthrough': { useStageWalkthrough: () => {} },
      '@/lib/studio-rail-build-count': { STUDIO_RAIL_BUILD_COUNT_ENABLED: false, railBuildPlanFor: () => null },
      '@/lib/studio-template-match': { STUDIO_TEMPLATE_MATCH_ENABLED: false },
      '@/components/builder/studio-template-match-badge': { StudioTemplateMatchBadge: () => null },
    },
  })
  const { PresentationArea } = loader.load(AREA_PATH)
  return { PresentationArea, capturedViewerProps, capturedPublishProps }
}

function baseAreaProps(over = {}) {
  return {
    sessionId: 'sess-065',
    publishSessionId: 'sess-065',
    deckOwnerSessionId: 'sess-065',
    presentationUrl: 'https://layout.example.test/p/deck-065',
    presentationId: 'deck-065',
    slideCount: 3,
    slideStructure: null,
    strawmanPreviewUrl: 'https://layout.example.test/p/straw-065',
    finalPresentationUrl: null,
    activeVersion: 'final',
    isBlankPresentation: false,
    onVersionSwitch() {},
    currentStage: 4,
    currentSlideIndex: 0,
    onSlideChange() {},
    currentStatus: null,
    isGeneratingFinal: false,
    isGeneratingStrawman: false,
    onApiReady() {},
    onTextBoxSelected() {},
    onTextBoxDeselected() {},
    onElementSelected() {},
    onElementDeselected() {},
    onElementDeleted() {},
    blankElements: { isBlankElement: () => false, getElement: () => undefined, updatePosition() {} },
    generationPanel: { isGenerating: false, hasActiveGenerations: false },
    onOpenBlankGenerationPanel() {},
    buildThemeSelection: { mode: 'auto' },
    themeSync: { status: 'idle', source: 'none', lastError: null, lastSyncedAt: null },
    onBuildThemeChange() {},
    connected: true,
    connecting: false,
    buildNarrationEnabled: true,
    ...over,
  }
}

console.log('Piece 065 Studio offline proof suite (foldedStop, partialDownload, waitingOnce, counter + <560px CSS, CA2-2427 OFF parity)')

// ============================================================================
// 1. foldedStop: StageRibbon + PauseStopControl with chat folded + error actions
// ============================================================================
console.log('1. foldedStop — StageRibbon & PauseStopControl under CHAT_CLEAN (chat folded), Stop/Continue/No-Pause, error Dismiss & Review in chat')

await check('foldedStop: StageRibbon + PauseStopControl ON renders Stop while running even with CHAT_CLEAN=true, disables when pending, offers Continue ONLY on explicit canResume=true, ZERO Pause, and error Dismiss + Review in chat', () => {
  const { StageRibbon } = createRibbonWorld({
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true',
    NEXT_PUBLIC_STUDIO_BUILD_ERROR_STATE: 'true',
    [FLAG]: 'true',
  })

  // Running at 3 of 8 with chat folded (CHAT_CLEAN=true) -> Stop visible & wired, NO Pause, NO Continue
  let stopClicks = 0
  let continueClicks = 0
  const runningRoot = new Root()
  runningRoot.setElement(React.createElement(StageRibbon, {
    narration: makeNarration({ phase: 'building', control: 'running', slidesDone: 3, slideCount: 8 }),
    control: {
      enabled: true,
      canResume: false,
      onStop: () => { stopClicks += 1 },
      onResume: () => { continueClicks += 1 },
    },
  }))
  runningRoot.flush()

  const runBtns = hostNodes(runningRoot.tree).filter((n) => n.type === 'button')
  const stopBtn = runBtns.find((b) => textOf(b).trim() === 'Stop')
  assert.ok(stopBtn, 'ON: Stop button must render on StageRibbon even with CHAT_CLEAN=true (chat folded)')
  assert.equal(stopBtn.props.disabled, false, 'Stop enabled while running')
  assert.equal(runBtns.some((b) => /pause/i.test(textOf(b))), false, 'ZERO Pause button')
  assert.equal(runBtns.some((b) => /continue|resume/i.test(textOf(b))), false, 'ZERO Continue button while running')
  stopBtn.props.onClick()
  assert.equal(stopClicks, 1, 'clicking Stop calls chatCleanStop directly')
  runningRoot.unmount()

  // Pending stop (stop_requested) -> disabled while pending
  const pendingRoot = new Root()
  pendingRoot.setElement(React.createElement(StageRibbon, {
    narration: makeNarration({ phase: 'building', control: 'stop_requested', slidesDone: 3, slideCount: 8 }),
    control: {
      enabled: true,
      canResume: false,
      onStop: () => { stopClicks += 1 },
      onResume: () => { continueClicks += 1 },
    },
  }))
  pendingRoot.flush()
  const pendingStopBtn = hostNodes(pendingRoot.tree).find((n) => n.type === 'button' && /stopping/i.test(textOf(n)))
  assert.ok(pendingStopBtn, 'pending stop shows Stopping…')
  assert.equal(pendingStopBtn.props.disabled, true, 'Stop button must be disabled while pending')
  pendingRoot.unmount()

  // Stopped with canResume !== true (false / null / undefined) -> NO Continue, NO Stop, NO Pause
  for (const cr of [false, null, undefined]) {
    const stoppedNoResume = new Root()
    stoppedNoResume.setElement(React.createElement(StageRibbon, {
      narration: makeNarration({ phase: 'stopped', control: 'stopped', canResume: cr, slidesDone: 3, slideCount: 8 }),
      control: {
        enabled: true,
        canResume: cr,
        onStop: () => {},
        onResume: () => {},
      },
    }))
    stoppedNoResume.flush()
    const btns = hostNodes(stoppedNoResume.tree).filter((n) => n.type === 'button')
    assert.equal(btns.length, 0, `stopped with canResume=${String(cr)} must render ZERO Stop/Continue/Pause buttons`)
    stoppedNoResume.unmount()
  }

  // Stopped with EXPLICIT canResume === true -> Continue button wired to chatCleanContinue, NO Pause
  const stoppedCanResume = new Root()
  stoppedCanResume.setElement(React.createElement(StageRibbon, {
    narration: makeNarration({ phase: 'stopped', control: 'stopped', canResume: true, slidesDone: 3, slideCount: 8 }),
    control: {
      enabled: true,
      canResume: true,
      onStop: () => {},
      onResume: () => { continueClicks += 1 },
    },
  }))
  stoppedCanResume.flush()
  const contBtns = hostNodes(stoppedCanResume.tree).filter((n) => n.type === 'button')
  const contBtn = contBtns.find((b) => textOf(b).trim() === 'Continue')
  assert.ok(contBtn, 'stopped with explicit canResume===true must render Continue button')
  assert.equal(contBtns.some((b) => /pause/i.test(textOf(b))), false, 'ZERO Pause button')
  contBtn.props.onClick()
  assert.equal(continueClicks, 1, 'clicking Continue invokes chatCleanContinue')
  stoppedCanResume.unmount()

  // Error phase -> ZERO Stop/Pause/Continue; offers Dismiss (for this build) and Review in chat
  let dismissed = 0
  let reviewed = 0
  const errRoot = new Root()
  errRoot.setElement(React.createElement(StageRibbon, {
    narration: makeNarration({ phase: 'error', phaseLabel: 'Build failed', control: 'running', slidesDone: 0, slideCount: 8 }),
    control: { enabled: true, canResume: false, onStop: () => {}, onResume: () => {} },
    onDismissError: () => { dismissed += 1 },
    onReviewInChat: () => { reviewed += 1 },
  }))
  errRoot.flush()
  const errBtns = hostNodes(errRoot.tree).filter((n) => n.type === 'button')
  assert.equal(errBtns.some((b) => /stop|pause|continue|resume/i.test(textOf(b))), false, 'error phase renders ZERO Stop/Pause/Continue')
  const dismissBtn = errBtns.find((b) => textOf(b).trim() === 'Dismiss')
  const reviewBtn = errBtns.find((b) => textOf(b).trim() === 'Review in chat')
  assert.ok(dismissBtn, 'error phase must offer Dismiss')
  assert.ok(reviewBtn, 'error phase must offer Review in chat')
  dismissBtn.props.onClick()
  reviewBtn.props.onClick()
  assert.equal(dismissed, 1)
  assert.equal(reviewed, 1)
  errRoot.unmount()
})

await check('foldedStop: StageRibbon & PauseStopControl CA2-2427 OFF parity across all nonliteral flag values', () => {
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = {
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true',
      NEXT_PUBLIC_STUDIO_BUILD_ERROR_STATE: 'true',
      ...(val === undefined ? {} : { [FLAG]: val }),
    }
    const { StageRibbon } = createRibbonWorld(env)
    const runRoot = new Root()
    runRoot.setElement(React.createElement(StageRibbon, {
      narration: makeNarration({ phase: 'building', control: 'running' }),
      control: { enabled: true, canResume: true, onStop: () => {}, onResume: () => {} },
    }))
    runRoot.flush()
    assert.equal(hostNodes(runRoot.tree).filter((n) => n.type === 'button').length, 0, `OFF (${String(val)}): CHAT_CLEAN still hides PauseStopControl`)
    runRoot.unmount()

    const errRoot = new Root()
    errRoot.setElement(React.createElement(StageRibbon, {
      narration: makeNarration({ phase: 'error', phaseLabel: 'Build failed' }),
      control: { enabled: true, canResume: false, onStop: () => {}, onResume: () => {} },
      onDismissError: () => {},
      onReviewInChat: () => {},
    }))
    errRoot.flush()
    assert.equal(hostNodes(errRoot.tree).filter((n) => n.type === 'button').length, 0, `OFF (${String(val)}): error ribbon renders zero Dismiss / Review in chat buttons`)
    errRoot.unmount()
  }
})

await check('foldedStop: app/builder/page.tsx wires chatCleanStop, chatCleanContinue, per-build error Dismiss, and non-sending Review in chat through PresentationArea', () => {
  const pageSrc = readFile(PAGE_PATH)
  assert.ok(pageSrc.includes("process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'"), 'page.tsx gates 065 behind strict NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === "true"')
  assert.ok(pageSrc.includes('chatCleanStop') && pageSrc.includes('chatCleanContinue'), 'page.tsx defines chatCleanStop and chatCleanContinue')
  // Verify buildNarrationApi passes chatCleanStop & chatCleanContinue and error actions when stageActionsEnabled is ON
  assert.match(pageSrc, /stageActionsEnabled[\s\S]{0,600}chatCleanStop/, 'page.tsx passes chatCleanStop to buildNarrationApi under stageActionsEnabled')
  assert.match(pageSrc, /stageActionsEnabled[\s\S]{0,600}chatCleanContinue/, 'page.tsx passes chatCleanContinue to buildNarrationApi under stageActionsEnabled')
  assert.ok(pageSrc.includes('onDismissError') && pageSrc.includes('onReviewInChat'), 'page.tsx passes onDismissError and onReviewInChat through buildNarrationApi')

  // Extract & run the real onReviewInChat callback to verify it opens chat & loads saved request WITHOUT sending!
  const ast = parseTsx(pageSrc, PAGE_PATH)
  const reviewDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'handleStageReviewInChat')
  assert.ok(reviewDecl && reviewDecl.initializer, 'page.tsx must define handleStageReviewInChat')
  const js = ts.transpileModule(
    `const useCallback = (fn) => fn; const fn = ${reviewDecl.initializer.getText(ast)}; module.exports = fn;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText
  let showChatVal = false
  let selectedPane = 'stage'
  let draftVal = ''
  let sendCalls = 0
  const mod = { exports: null }
  vm.runInNewContext(js, {
    module: mod,
    setShowChat: (v) => { showChatVal = v },
    selectWorkspacePane: (p) => { selectedPane = p },
    setInputMessage: (updater) => { draftVal = typeof updater === 'function' ? updater(draftVal) : updater },
    stageErrorSavedRequest: 'Build an 8-slide Q4 product launch deck',
    handleSendMessage: () => { sendCalls += 1 },
    sendMessage: () => { sendCalls += 1 },
  })
  mod.exports()
  assert.equal(showChatVal, true, 'Review in chat opens folded chat drawer')
  assert.equal(selectedPane, 'chat', 'Review in chat selects chat pane')
  assert.equal(draftVal, 'Build an 8-slide Q4 product launch deck', 'Review in chat restores saved request into composer')
  assert.equal(sendCalls, 0, 'Review in chat MUST NOT send the message automatically')
})

// ============================================================================
// 2. partialDownload: stopped at 3 of 8 enables Download (3 slides), Publish OFF; outline & empty error disabled ("Waiting for finished slides")
// ============================================================================
console.log('2. partialDownload — unified export availability, 3-of-8 stopped partial Download, Publish OFF, outline & empty error blocked')

await check('partialDownload: ON keeps delivery controls mounted; stopped at 3 of 8 enables Download (3 slides) with Publish OFF; settled final enables both; outline, filling, pending stop, mismatched deck & empty error explain "Waiting for finished slides"', () => {
  const onEnv = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_EXPORT_AFTER_BUILD: 'true',
    NEXT_PUBLIC_STUDIO_BUILD_ERROR_STATE: 'true',
    [FLAG]: 'true',
  }

  const mountScenario = (props) => {
    const world = createPresentationAreaWorld(onEnv)
    const root = new Root()
    root.setElement(React.createElement(world.PresentationArea, baseAreaProps(props)))
    root.flush()
    const deliveryBox = hostNodes(root.tree).find((n) => n.props?.['data-captured-delivery'] === 'true')
    assert.ok(deliveryBox, 'PresentationViewer must receive delivery container')
    const dlControl = hostNodes(deliveryBox).find((n) => n.props?.['data-studio-download-control'] !== undefined)
    const dlBtn = dlControl ? hostNodes(dlControl).find((n) => n.type === 'button') : null
    const pubBtn = hostNodes(deliveryBox).find((n) => n.props?.['data-stub'] === 'PublishControls')
    const reasonBox = hostNodes(deliveryBox).find((n) => n.props?.['data-disabled-reason'] !== undefined)
    const res = {
      mounted: Boolean(dlControl && dlBtn && pubBtn),
      downloadDisabled: dlBtn ? Boolean(dlBtn.props.disabled) : null,
      downloadTitle: dlBtn?.props?.title ?? '',
      disabledReason: reasonBox?.props?.['data-disabled-reason'] ?? '',
      menuText: dlControl ? textOf(dlControl) : '',
      publishHasFinalDeck: pubBtn ? pubBtn.props['data-has-final-deck'] === 'true' : null,
      viewerProps: world.capturedViewerProps[world.capturedViewerProps.length - 1],
    }
    root.unmount()
    return res
  }

  // (a) Stopped at 3 of 8 with chat closed -> Download ENABLED showing 3 slides; partial Publish OFF!
  const stoppedPartial = mountScenario({
    presentationUrl: 'https://layout.example.test/p/deck-partial-3',
    presentationId: 'deck-partial-3',
    finalPresentationUrl: null,
    activeVersion: 'final',
    slideCount: 3,
    currentStage: 5,
    hasFinalDeck: false,
    studioPartialArtifact: true,
    buildNarration: makeNarration({
      phase: 'stopped',
      control: 'stopped',
      buildPresentationId: 'deck-partial-3',
      slidesDone: 3,
      slideCount: 8,
    }),
  })
  assert.equal(stoppedPartial.mounted, true, 'stopped partial: delivery controls stay mounted')
  assert.equal(stoppedPartial.downloadDisabled, false, 'stopped partial at 3 of 8: Download MUST be enabled')
  assert.ok(stoppedPartial.menuText.includes('3 slides'), `stopped partial Download menu must show 3 finished slides, got: ${stoppedPartial.menuText}`)
  assert.equal(stoppedPartial.publishHasFinalDeck, false, 'stopped partial: Publish MUST stay OFF')

  // (b) Settled final -> Download ENABLED (8 slides) AND Publish ON!
  const settledFinal = mountScenario({
    presentationUrl: 'https://layout.example.test/p/deck-final-8',
    presentationId: 'deck-final-8',
    finalPresentationUrl: 'https://layout.example.test/p/deck-final-8',
    activeVersion: 'final',
    slideCount: 8,
    currentStage: 6,
    hasFinalDeck: true,
    studioPartialArtifact: false,
    buildNarration: makeNarration({
      phase: 'complete',
      control: 'running',
      buildPresentationId: 'deck-final-8',
      slidesDone: 8,
      slideCount: 8,
    }),
  })
  assert.equal(settledFinal.mounted, true)
  assert.equal(settledFinal.downloadDisabled, false, 'settled final: Download enabled')
  assert.ok(settledFinal.menuText.includes('8 slides'))
  assert.equal(settledFinal.publishHasFinalDeck, true, 'settled final: Publish allowed')

  // (c) Outline (stage 4, strawman, 0 finished slides) -> mounted, Download DISABLED, explains "Waiting for finished slides"
  const outline = mountScenario({
    presentationUrl: 'https://layout.example.test/p/straw-065',
    presentationId: 'straw-065',
    finalPresentationUrl: null,
    activeVersion: 'strawman',
    slideCount: 8,
    currentStage: 4,
    hasFinalDeck: false,
    studioPartialArtifact: false,
    buildNarration: makeNarration({
      phase: 'awaiting_user',
      control: 'running',
      buildPresentationId: null,
      slidesDone: 0,
      slideCount: 8,
    }),
  })
  assert.equal(outline.mounted, true, 'outline: delivery controls stay mounted')
  assert.equal(outline.downloadDisabled, true, 'outline: Download MUST be disabled')
  assert.equal(outline.disabledReason, 'Waiting for finished slides', 'outline explains "Waiting for finished slides"')
  assert.equal(outline.publishHasFinalDeck, false, 'outline: Publish OFF')

  // (d) Empty error (0 finished slides) -> mounted, Download DISABLED, explains "Waiting for finished slides"
  const emptyError = mountScenario({
    presentationUrl: 'https://layout.example.test/p/straw-065',
    presentationId: 'straw-065',
    finalPresentationUrl: null,
    activeVersion: 'strawman',
    slideCount: 0,
    currentStage: 4,
    hasFinalDeck: false,
    studioPartialArtifact: false,
    buildNarration: makeNarration({
      phase: 'error',
      control: 'running',
      buildPresentationId: 'deck-failed',
      slidesDone: 0,
      slideCount: 8,
    }),
  })
  assert.equal(emptyError.mounted, true, 'empty error: delivery controls stay mounted')
  assert.equal(emptyError.downloadDisabled, true, 'empty error: Download MUST be disabled')
  assert.equal(emptyError.disabledReason, 'Waiting for finished slides', 'empty error explains "Waiting for finished slides"')
  assert.equal(emptyError.publishHasFinalDeck, false, 'empty error: Publish OFF')

  // (e) Mid-build filling (3 of 8 running) -> mounted, Download DISABLED ("Waiting for finished slides"), passes stageFillingPlanTotal=8!
  const midBuild = mountScenario({
    presentationUrl: 'https://layout.example.test/p/deck-065',
    presentationId: 'deck-065',
    finalPresentationUrl: null,
    activeVersion: 'final',
    slideCount: 3,
    currentStage: 5,
    hasFinalDeck: false,
    studioPartialArtifact: true,
    buildNarration: makeNarration({
      phase: 'building',
      control: 'running',
      buildPresentationId: 'deck-065',
      slidesDone: 3,
      slideCount: 8,
    }),
  })
  assert.equal(midBuild.mounted, true, 'mid-build: delivery controls stay mounted')
  assert.equal(midBuild.downloadDisabled, true, 'mid-build: Download disabled until stopped/settled')
  assert.equal(midBuild.disabledReason, 'Waiting for finished slides')
  assert.equal(midBuild.viewerProps.stageFillingPlanTotal, 8, 'mid-build passes matching plan total (8) to PresentationViewer')

  // (f) Pending stop (control=stop_requested) -> NOT yet confirmed terminal -> Download DISABLED
  const pendingStop = mountScenario({
    presentationUrl: 'https://layout.example.test/p/deck-065',
    presentationId: 'deck-065',
    finalPresentationUrl: null,
    activeVersion: 'final',
    slideCount: 3,
    currentStage: 5,
    hasFinalDeck: false,
    studioPartialArtifact: true,
    buildNarration: makeNarration({
      phase: 'stopped',
      control: 'stop_requested',
      buildPresentationId: 'deck-065',
      slidesDone: 3,
      slideCount: 8,
    }),
  })
  assert.equal(pendingStop.downloadDisabled, true, 'unconfirmed stop_requested must keep Download disabled')

  // (g) Mismatched persisted deck ID on stopped partial -> Download DISABLED
  const mismatched = mountScenario({
    presentationUrl: 'https://layout.example.test/p/deck-other',
    presentationId: 'deck-other',
    finalPresentationUrl: null,
    activeVersion: 'final',
    slideCount: 3,
    currentStage: 5,
    hasFinalDeck: false,
    studioPartialArtifact: true,
    buildNarration: makeNarration({
      phase: 'stopped',
      control: 'stopped',
      buildPresentationId: 'deck-065',
      slidesDone: 3,
      slideCount: 8,
    }),
  })
  assert.equal(mismatched.downloadDisabled, true, 'mismatched persisted deck ID must keep Download disabled')
})

await check('partialDownload (Pass-1 verifier regressions 065-D1/D2/D3): 0-slide persisted deck, null buildPresentationId, and deferred planning Download reason', () => {
  const world = createPresentationAreaWorld({
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_EXPORT_AFTER_BUILD: 'true',
    [FLAG]: 'true',
  })
  const mount = (props) => {
    world.capturedViewerProps.length = 0
    const root = new Root()
    root.setElement(React.createElement(world.PresentationArea, baseAreaProps(props)))
    root.flush()
    const dlBtns = hostNodes(root.tree).filter((n) => n.type === 'button' && /download/i.test(textOf(n)))
    const reasonNodes = hostNodes(root.tree).filter((n) => n.props && 'data-disabled-reason' in n.props)
    const viewerProps = world.capturedViewerProps[0] || null
    const out = {
      downloadDisabled: dlBtns.length ? Boolean(dlBtns[0].props.disabled) : null,
      disabledReason: reasonNodes.map((n) => n.props['data-disabled-reason']).find((r) => Boolean(r)) || '',
      viewerProps,
    }
    root.unmount()
    return out
  }

  // 065-D1: explicit slideCount === 0 (0 persisted slides) must NEVER enable partial Download
  const zeroPersisted = mount({
    presentationUrl: 'https://layout.example.test/p/deck-zero',
    presentationId: 'deck-zero',
    finalPresentationUrl: null,
    activeVersion: 'final',
    slideCount: 0,
    currentStage: 5,
    hasFinalDeck: false,
    studioPartialArtifact: true,
    buildNarration: makeNarration({
      phase: 'stopped',
      control: 'stopped',
      buildPresentationId: 'deck-zero',
      slidesDone: 3,
      slideCount: 8,
    }),
  })
  assert.equal(zeroPersisted.downloadDisabled, true, '065-D1: slideCount=0 must keep Download disabled')
  assert.equal(zeroPersisted.disabledReason, 'Waiting for finished slides', '065-D1: slideCount=0 explains "Waiting for finished slides"')

  // 065-D2a: buildPresentationId=null must NEVER enable partial Download on an unrelated older deck
  const nullBuildIdStopped = mount({
    presentationUrl: 'https://layout.example.test/p/old-deck',
    presentationId: 'old-deck',
    finalPresentationUrl: null,
    activeVersion: 'final',
    slideCount: 5,
    currentStage: 4,
    hasFinalDeck: false,
    studioPartialArtifact: false,
    buildNarration: makeNarration({
      phase: 'stopped',
      control: 'stopped',
      buildPresentationId: null,
      slidesDone: 2,
      slideCount: 8,
    }),
  })
  assert.equal(nullBuildIdStopped.downloadDisabled, true, '065-D2: null buildPresentationId must NOT enable partial Download on unrelated deck')
  assert.equal(nullBuildIdStopped.disabledReason, 'Waiting for finished slides')

  // 065-D2b: buildPresentationId=null while filling must NOT leak stageFillingPlanTotal onto strawman/old deck
  const nullBuildIdFilling = mount({
    presentationUrl: 'https://layout.example.test/p/straw-1',
    presentationId: 'straw-1',
    finalPresentationUrl: null,
    activeVersion: 'strawman',
    slideCount: 3,
    currentStage: 4,
    hasFinalDeck: false,
    studioPartialArtifact: false,
    buildNarration: makeNarration({
      phase: 'building',
      control: 'running',
      buildPresentationId: null,
      slidesDone: 0,
      slideCount: 8,
    }),
  })
  assert.equal(nullBuildIdFilling.viewerProps?.stageFillingPlanTotal, null, '065-D2: null buildPresentationId must NOT leak stageFillingPlanTotal onto strawman/old deck')

  // 065-D3: deferred planning branch must explain "Waiting for finished slides" on mounted Download control when ON
  const deferredPlanning = mount({
    presentationUrl: null,
    presentationId: null,
    studioInitialNativeDeferred: true,
    awaitingDirectorReply: true,
    toolbarPortalTarget: {},
    buildNarration: makeNarration({ phase: 'planning', slidesDone: 0, slideCount: 0 }),
  })
  assert.equal(deferredPlanning.downloadDisabled, true, '065-D3: deferred planning Download stays disabled')
  assert.equal(deferredPlanning.disabledReason, 'Waiting for finished slides', '065-D3: deferred planning Download must explain "Waiting for finished slides"')

  // 065-D3 OFF parity: deferred planning Download preserves pre-065 empty disabled reason when flag is OFF
  const offWorld = createPresentationAreaWorld({
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_EXPORT_AFTER_BUILD: 'true',
  })
  const offRoot = new Root()
  offRoot.setElement(React.createElement(offWorld.PresentationArea, baseAreaProps({
    presentationUrl: null,
    presentationId: null,
    studioInitialNativeDeferred: true,
    awaitingDirectorReply: true,
    toolbarPortalTarget: {},
    buildNarration: makeNarration({ phase: 'planning', slidesDone: 0, slideCount: 0 }),
  })))
  offRoot.flush()
  const offReasons = hostNodes(offRoot.tree).filter((n) => n.props && 'data-disabled-reason' in n.props).map((n) => n.props['data-disabled-reason']).filter(Boolean)
  assert.equal(offReasons.includes('Waiting for finished slides'), false, '065-D3 OFF parity: must NOT show 065 reason when OFF')
  offRoot.unmount()
})

await check('partialDownload: CA2-2427 OFF parity restores pre-065 PresentationArea downloadControls suppression on stopped partial', () => {
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = {
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      NEXT_PUBLIC_STUDIO_EXPORT_AFTER_BUILD: 'true',
      ...(val === undefined ? {} : { [FLAG]: val }),
    }
    const world = createPresentationAreaWorld(env)
    const root = new Root()
    root.setElement(React.createElement(world.PresentationArea, baseAreaProps({
      presentationUrl: 'https://layout.example.test/p/deck-partial-3',
      presentationId: 'deck-partial-3',
      studioPartialArtifact: true,
      slideCount: 3,
      buildNarration: makeNarration({ phase: 'stopped', control: 'stopped', buildPresentationId: 'deck-partial-3', slidesDone: 3, slideCount: 8 }),
    })))
    root.flush()
    assert.equal(world.capturedViewerProps[0].downloadControls, undefined, `OFF (${String(val)}): stopped partial suppresses downloadControls as before`)
    root.unmount()
  }
})

// ============================================================================
// 3. waitingOnce: deferred branch replaces welcome with waiting during planning
// ============================================================================
console.log('3. waitingOnce — deferred branch never mounts welcome and waiting simultaneously during planning')

await check('waitingOnce: ON replaces welcome with waiting during planning in deferred branch (1 screen, never 2); OFF matches b6a0871b', () => {
  const onWorld = createPresentationAreaWorld({
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    [FLAG]: 'true',
  })
  const planningRoot = new Root()
  planningRoot.setElement(React.createElement(onWorld.PresentationArea, baseAreaProps({
    presentationUrl: null,
    presentationId: null,
    studioInitialNativeDeferred: true,
    awaitingDirectorReply: true,
    buildNarration: makeNarration({ phase: 'planning', slidesDone: 0, slideCount: 0 }),
  })))
  planningRoot.flush()
  assert.equal(hostNodes(planningRoot.tree).filter((n) => n.props?.['data-stub'] === 'StudioWaitingState').length, 1, 'ON planning: exactly 1 StudioWaitingState mounted')
  assert.equal(hostNodes(planningRoot.tree).filter((n) => n.props?.['data-stub'] === 'StudioWelcomeStage').length, 0, 'ON planning: 0 StudioWelcomeStage mounted (no double waiting screen)')
  planningRoot.unmount()

  // ON idle (not waiting) -> Welcome only
  const idleRoot = new Root()
  idleRoot.setElement(React.createElement(onWorld.PresentationArea, baseAreaProps({
    presentationUrl: null,
    presentationId: null,
    studioInitialNativeDeferred: true,
    awaitingDirectorReply: false,
    buildNarration: null,
  })))
  idleRoot.flush()
  assert.equal(hostNodes(idleRoot.tree).filter((n) => n.props?.['data-stub'] === 'StudioWelcomeStage').length, 1, 'ON idle: welcome shown')
  assert.equal(hostNodes(idleRoot.tree).filter((n) => n.props?.['data-stub'] === 'StudioWaitingState').length, 0, 'ON idle: no waiting screen')
  idleRoot.unmount()

  // OFF parity -> matches b6a0871b (both mounted when deferred + waiting)
  for (const val of NONLITERAL_FLAG_VALUES) {
    const offWorld = createPresentationAreaWorld({
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      ...(val === undefined ? {} : { [FLAG]: val }),
    })
    const offRoot = new Root()
    offRoot.setElement(React.createElement(offWorld.PresentationArea, baseAreaProps({
      presentationUrl: null,
      presentationId: null,
      studioInitialNativeDeferred: true,
      awaitingDirectorReply: true,
      buildNarration: makeNarration({ phase: 'planning', slidesDone: 0, slideCount: 0 }),
    })))
    offRoot.flush()
    assert.equal(hostNodes(offRoot.tree).filter((n) => n.props?.['data-stub'] === 'StudioWelcomeStage').length, 1, `OFF (${String(val)}): deferred branch keeps welcome`)
    assert.equal(hostNodes(offRoot.tree).filter((n) => n.props?.['data-stub'] === 'StudioWaitingState').length, 1, `OFF (${String(val)}): deferred branch keeps waiting`)
    offRoot.unmount()
  }
})

// ============================================================================
// 4. PresentationViewer slide counter (plan total -> clamp -> persisted count) & compact <560px CSS
// ============================================================================
console.log('4. PresentationViewer slide counter (plan total while filling, clamp, persisted count) & compact <560px CSS')

await check('PresentationViewer ON uses plan total while filling, clamps position, then uses persisted count, keeps deliveryControls mounted, and OFF matches b6a0871b byte-for-byte', () => {
  const viewerSrc = readFile(VIEWER_PATH)
  const baseViewerSrc = gitShow(BASE_COMMIT, VIEWER_PATH)
  const compileToolbar = (src) => {
    const ast = parseTsx(src, VIEWER_PATH)
    const counterDecl = findNode(ast, (n) =>
      (ts.isFunctionDeclaration(n) && n.name?.text === 'resolveStageSlideCounter')
      || (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'resolveStageSlideCounter'),
    )
    const authoringDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && n.name.getText(ast) === 'authoringControls')
    let toolbarBlock = authoringDecl
    while (toolbarBlock && !ts.isArrowFunction(toolbarBlock)) toolbarBlock = toolbarBlock.parent
    const prefix = counterDecl ? (ts.isVariableDeclaration(counterDecl) ? `const ${counterDecl.getText(ast)};\n` : `${counterDecl.getText(ast)}\n`) : ''
    const js = ts.transpileModule(`${prefix}(${toolbarBlock.getText(ast)})();`, {
      compilerOptions: JSX_OPTIONS,
      fileName: 'viewer-toolbar-065.tsx',
    }).outputText
    const script = new vm.Script(`with (__scope) { ${js} }`)
    return (overrides = {}) => {
      const env = { ...(overrides.env ?? {}) }
      const noop = () => {}
      const scope = {
        __jsx: jsx,
        [FRAGMENT]: FRAGMENT,
        process: { env },
        studioShell: true,
        isFullscreen: false,
        viewerIsReady: true,
        templateBuilderEnabled: false,
        presentViewOnlyActive: false,
        isGenerating: false,
        showToolbar: true,
        buildMutating: false,
        isBuildMutatingRef: { current: false },
        isFullscreenRef: { current: false },
        studioBuildGuardEnabled: false,
        BUILD_MUTATING_REASON: 'Available when the build ends.',
        STUDIO_VERSION_HISTORY_V2_ENABLED: false,
        VIEWER_ORIGIN: 'https://layout.example.test',
        LAYOUT_URL_CONFIG_ERROR: null,
        LAYOUT_VIEWER_URL_POLICY: {},
        evaluateLayoutViewerUrl: () => ({ status: 'allowed' }),
        approvedIframeNavigationUrl: 'https://layout.example.test/p/deck-065',
        versionHistoryBridge: { open: () => true, isAvailable: () => true },
        setVersionHistoryV2Open: noop,
        templateIngestEnabled: false,
        canSaveTemplate: true,
        templateSaveGate: { canSave: true, disabledReason: null, sourcePresentationId: 'deck-065' },
        templateModeAvailable: true,
        templateModeOn: false,
        templateSelectionLocked: false,
        studioPartialArtifact: false,
        studioWorkflowRequest: null,
        toolbarTemplateMenuOpen: false,
        toolbarTemplatePickerOpen: false,
        onStudioFormatRequested: noop,
        studioFormatBusy: false,
        studioFormatSelection: null,
        studioTabPausedHint: undefined,
        isSlideMutationPending: false,
        isEditMode: false,
        isGridActive: false,
        isBordersActive: false,
        isSaving: false,
        saveStatus: 'saved',
        resolvedTheme: 'light',
        activeVersion: 'final',
        strawmanPreviewUrl: null,
        finalPresentationUrl: null,
        ADD_SLIDE_V2_ENABLED: false,
        STUDIO_DISABLED_REASONS_ENABLED: false,
        STUDIO_SLIDE_COUNT_SYNC_ENABLED: false,
        addSlideV2Settings: null,
        buildThemeSelection: null,
        slideThumbnails: [],
        replacePicture: { visible: false },
        studioToolbarCleanup: true,
        currentSlide: 3,
        totalSlides: 3,
        slideCount: 3,
        visualTotalSlides: 3,
        stageFillingPlanTotal: null,
        syncedFooterTotal: () => 3,
        toolbarOffset: 0,
        authoringStripRef: { current: null },
        viewerInteractionIntentRef: { current: 0 },
        toolbarDropdownPortalContainer: null,
        downloadControls: 'DELIVERY_MOUNTED',
        onOpenGenerationPanel: noop,
        onGenerateSlide: noop,
        onSelectTemplate: noop,
        onTemplateModeChange: noop,
        onVersionSwitch: noop,
        handleAddSlide: noop,
        handleFullscreen: noop,
        handleInsertTable: noop,
        handleInsertChart: noop,
        handleInsertTextBox: noop,
        handleInsertImage: noop,
        handleInsertInfographic: noop,
        handleInsertDiagram: noop,
        handleSaveChanges: noop,
        handleToggleBorders: noop,
        handleToggleEditModeButton: noop,
        handleToggleGrid: noop,
        setShowPresentationSettings: noop,
        setShowTemplateIngest: noop,
        setShowTemplateSave: noop,
        setShowThemePanel: noop,
        setTheme: noop,
        setToolbarTemplateMenuOpen: noop,
        setToolbarTemplatePickerOpen: noop,
        studioAuthoringPortalTarget: 'target:authoring',
        studioPresentPortalTarget: 'target:present',
        toolbarPortalTarget: 'target:header',
        createPortal: (child, target) => ({ type: 'Portal', props: { target }, children: [child] }),
        cn: (...parts) => parts.flat(Infinity).filter((p) => typeof p === 'string' && p).join(' '),
        ...overrides,
      }
      scope.process = { env }
      const proxy = new Proxy(scope, {
        has: (target, key) => typeof key === 'string' && (key in target || (/^[A-Z]/.test(key) && !(key in globalThis))),
        get: (target, key) => key === Symbol.unscopables ? undefined : key in target ? target[key] : String(key),
      })
      return script.runInContext(vm.createContext({ __scope: proxy, console }))
    }
  }

  const renderCur = compileToolbar(viewerSrc)
  const renderBase = compileToolbar(baseViewerSrc)

  // Filling: plan total = 8, currentSlide = 3 -> Slide 3 / 8 + data-studio-stage-actions="true"
  const filling = renderCur({ env: { [FLAG]: 'true' }, stageFillingPlanTotal: 8, currentSlide: 3, totalSlides: 3, slideCount: 3, studioPartialArtifact: true })
  const fillingCtrl = findAllNodes(filling, (n) => n.props?.['data-studio-slide-controls'] === 'true')[0]
  assert.ok(fillingCtrl, 'footer slide controls rendered')
  assert.equal(fillingCtrl.props['data-studio-stage-actions'], 'true', 'ON: marks compact counter with data-studio-stage-actions="true"')
  assert.equal(treeText(fillingCtrl), 'Slide 3 / 8', 'while filling: uses matching plan total (8)')

  // Filling clamp: currentSlide 11 > plan total 8 -> Slide 8 / 8
  const clampedFilling = renderCur({ env: { [FLAG]: 'true' }, stageFillingPlanTotal: 8, currentSlide: 11, totalSlides: 3, slideCount: 3 })
  assert.equal(treeText(findAllNodes(clampedFilling, (n) => n.props?.['data-studio-slide-controls'] === 'true')[0]), 'Slide 8 / 8')

  // Settled / stopped at 3 of 8: stageFillingPlanTotal=null, persisted totalSlides=3, currentSlide=5 -> clamps to Slide 3 / 3!
  const stoppedPersisted = renderCur({ env: { [FLAG]: 'true' }, stageFillingPlanTotal: null, currentSlide: 5, totalSlides: 3, slideCount: 3, visualTotalSlides: 8 })
  assert.equal(treeText(findAllNodes(stoppedPersisted, (n) => n.props?.['data-studio-slide-controls'] === 'true')[0]), 'Slide 3 / 3', 'after stop/settle: uses persisted count and clamps position')

  // Delivery controls stay mounted even while !viewerIsReady when ON!
  const notReadyOn = renderCur({ env: { [FLAG]: 'true' }, viewerIsReady: false })
  assert.ok(treeText(notReadyOn).includes('DELIVERY_MOUNTED'), 'ON: delivery controls stay mounted even while !viewerIsReady')

  // OFF parity across all nonliteral values
  for (const ready of [true, false]) {
    const baseSerial = serialiseTree(renderBase({ viewerIsReady: ready }))
    for (const val of NONLITERAL_FLAG_VALUES) {
      const env = val === undefined ? {} : { [FLAG]: val }
      assert.equal(serialiseTree(renderCur({ env, viewerIsReady: ready })), baseSerial, `Viewer OFF (${String(val)}, ready=${ready}) must match b6a0871b byte-for-byte`)
    }
  }
})

await check('studio-canvas.css keeps a compact counter below 560px scoped strictly to [data-studio-stage-actions="true"]', () => {
  const css = readFile(CSS_PATH)
  const ast = postcss.parse(css)
  const compactRules = []
  ast.walkAtRules('container', (at) => {
    if (!/studio-canvas\s*\(\s*max-width:\s*560px\s*\)/.test(at.params)) return
    at.walkRules((rule) => {
      if (rule.selector.includes('data-studio-stage-actions="true"')) {
        compactRules.push(rule)
      }
    })
  })
  assert.ok(compactRules.length >= 2, 'studio-canvas.css must define @container studio-canvas (max-width: 560px) compact counter rules scoped to [data-studio-stage-actions="true"]')
  const joined = compactRules.map((r) => r.toString()).join('\n')
  assert.match(joined, /position:\s*static/, 'compact <560px rule restores static position (not visually hidden)')
  assert.match(joined, /overflow:\s*visible/, 'compact <560px rule keeps counter visible')
  assert.match(joined, /clip:\s*auto/, 'compact <560px rule clears clip:rect(0,0,0,0)')
  // Every selector in those rules must be scoped to data-studio-stage-actions="true" so OFF parity is 100% untouched
  for (const rule of compactRules) {
    for (const sel of rule.selectors) {
      assert.ok(sel.includes('[data-studio-stage-actions="true"]'), `every compact <560px selector must be scoped to [data-studio-stage-actions="true"]: ${sel}`)
    }
  }
})

// ============================================================================
// 5. Flag hygiene & studio-065-stop-export-strip.mjs exact recovery to b6a0871b
// ============================================================================
console.log('5. Flag hygiene & studio-065-stop-export-strip.mjs exact recovery to b6a0871b')

await check('strict NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === "true" gate & exact strip recovery with drift/duplication RED', async () => {
  for (const rel of [PAGE_PATH, RIBBON_PATH, CONTROL_PATH, AREA_PATH, DOWNLOAD_PATH, VIEWER_PATH]) {
    const src = readFile(rel)
    assert.ok(
      src.includes("process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'")
      || src.includes('process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === "true"'),
      `${rel} must gate Piece 065 behavior behind strict NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'`,
    )
  }

  const strip065 = await import('./studio-065-stop-export-strip.mjs')
  assert.equal(typeof strip065.stripStopExport065, 'function')
  assert.equal(typeof strip065.stripStopExport065Later, 'function')

  for (const rel of [PAGE_PATH, RIBBON_PATH, CONTROL_PATH, AREA_PATH, DOWNLOAD_PATH, VIEWER_PATH, CSS_PATH]) {
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = stripViewerReady073Later(rel, stripRefineStatus068Later(rel, stripJobEnd069Later(rel, stripOutlineDetail072Later(rel, stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel)))))))))
    const peeled = strip065.stripStopExport065(rel, cur)
    assert.equal(peeled, baseText, `stripStopExport065(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => strip065.stripStopExport065(rel, peeled), { code: 'ERR_ASSERTION' }, `strict stripStopExport065(${rel}) must throw on 2nd pass`)
    assert.equal(strip065.stripStopExport065Later(rel, cur), baseText, `stripStopExport065Later(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip065.stripStopExport065Later(rel, baseText), baseText, `stripStopExport065Later(${rel}) must be idempotent on base`)
    const sentinel = '\n/* unrelated-065-sentinel */\n'
    assert.equal(strip065.stripStopExport065Later(rel, cur + sentinel), baseText + sentinel, `stripStopExport065Later(${rel}) must preserve unrelated edits`)

    const [firstAfter] = strip065.STOP_EXPORT_065_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT065*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip065.stripStopExport065(rel, drifted), { code: 'ERR_ASSERTION' }, `strict drift on ${rel} must fail`)
    assert.throws(() => strip065.stripStopExport065Later(rel, drifted), { code: 'ERR_ASSERTION' }, `later drift on ${rel} must fail`)
    assert.throws(() => strip065.stripStopExport065Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `doubled hunk on ${rel} must fail`)
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
