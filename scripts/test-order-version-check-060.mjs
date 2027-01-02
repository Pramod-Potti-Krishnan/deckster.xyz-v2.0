// Piece 060 (E03-4): Reject a stale reorder, theme or Master edit — Studio 100% offline proof suite.
// Drives the REAL AST-extracted conflict & structural handlers from components/presentation-viewer.tsx,
// REAL components/presentation-settings-panel.tsx (mounted in mini-react), REAL lib/studio-deck-save-refused.ts,
// REAL lib/studio-deck-changed-notice.ts, REAL lib/studio-deck-sync-truth.ts, REAL hooks/use-deck-changed-notice.ts,
// and REAL components/builder/studio-deck-changed-notice.tsx (mounted in mini-react).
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
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import * as strip060Mod from './studio-060-version-check-strip.mjs'
const {
  VERSION_CHECK_060_BASE_COMMIT,
  VERSION_CHECK_060_FILES,
  VERSION_CHECK_060_PAIRS,
  VERSION_CHECK_060_D2_PAIRS,
  VERSION_CHECK_060_VIEWER,
  stripVersionCheck060,
  stripVersionCheck060D2Idempotent,
} = strip060Mod
import { stripNotesSaveV2055 } from './studio-055-notes-save-v2-strip.mjs'
import { stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs'
import { stripTemplateSurfaces091Later } from './studio-091-template-surfaces-strip.mjs'
import { stripTemplateGuard090Later } from './studio-090-template-guard-strip.mjs'
import { stripSafeRefine062Later } from './studio-062-safe-refine-strip.mjs'
import { BUILD_GUARD_054_PAIRS, stripBuildGuard054, stripBuildGuard054Later } from './studio-054-build-guard-strip.mjs'
import { stripJoinStudio3 } from './studio-join3-strip.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)
const CHIEF_CONFLICT_NOTICE =
  "Another change updated this deck. Your last change isn't saved yet. Copy your text, then reload the deck."

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const { Root, hostNodes, textOf } = await import('./studio-chat-harness/mini-react.mjs')
const { createModuleLoader } = await import('./studio-chat-harness/module-loader.mjs')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readFile = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8')
const releaseNetwork = installHostNetworkGuard(net, dns)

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

const tick = () => new Promise((r) => setImmediate(r))
const settle = async (rounds = 10) => {
  for (let i = 0; i < rounds; i += 1) await tick()
}

function parseTsx(source, fileName = 'file.tsx') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
}

function transpile(code, fileName = 'snippet.tsx') {
  return ts.transpileModule(code, {
    fileName,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText
}

function findFnDecl(ast, name) {
  let found = null
  const visit = (node) => {
    if (found) return
    if (ts.isFunctionDeclaration(node) && node.name && node.name.text === name) {
      found = node
      return
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.ok(found, `expected function declaration ${name}`)
  return found
}

function findVarDecl(ast, name) {
  let found = null
  const visit = (node) => {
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

function findUseEffectMatching(ast, predicate, label) {
  let found = null
  const visit = (node) => {
    if (found) return
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'useEffect') {
      if (predicate(node)) {
        found = node
        return
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.ok(found, `expected useEffect for ${label}`)
  return found
}

const VIEWER_ORIGIN = 'https://layout.example'
const UAT_ON_ENV = {
  NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: 'true',
  NEXT_PUBLIC_STUDIO_DECK_SAVE_REFUSED_NOTICE: 'true',
  NEXT_PUBLIC_STUDIO_DECK_SYNC_TRUTH: 'true',
}

function createNoticeStack(env = UAT_ON_ENV) {
  const loader = createModuleLoader({
    root: repo,
    globals: {
      process: { env: { ...env } },
      console: { log() {}, warn() {}, error() {} },
      setTimeout,
      clearTimeout,
      URL,
      AbortController: globalThis.AbortController,
    },
    stubs: {
      react: React,
      '@/lib/layout-service-client': { getLayoutServiceUrl: () => VIEWER_ORIGIN },
      '@/lib/studio-layout-api-ticket': { fetchLayoutWithTicket: async () => { throw new Error('no network in offline test') } },
      '@/lib/slide-rail-identity': { fetchSlideInventory: async () => ({ kind: 'error' }) },
    },
  })

  const refusedLib = loader.load('lib/studio-deck-save-refused.ts')
  const noticeLib = loader.load('lib/studio-deck-changed-notice.ts')
  const { useDeckChangedNotice } = loader.load('hooks/use-deck-changed-notice.ts')
  const { StudioDeckChangedNotice } = loader.load('components/builder/studio-deck-changed-notice.tsx')

  let reloads = 0
  let latestHook = null
  function Host({ presentationId = 'deck-060', sessionId = 'sess-060' }) {
    const state = useDeckChangedNotice({
      enabled: true,
      sessionId,
      presentationId,
      onReload: () => { reloads += 1 },
    })
    latestHook = state
    return React.createElement(StudioDeckChangedNotice, {
      notice: state.notice,
      unsaved: state.unsaved,
      onReload: state.reload,
      onDismiss: state.dismiss,
    })
  }

  const root = new Root()
  root.setElement(React.createElement(Host, {}))
  root.flush()
  noticeLib.reportViewerDeckState({ presentationId: 'deck-060', slideCount: 4, unsaved: false })
  root.flush()

  return {
    refusedLib,
    noticeLib,
    root,
    get reloads() { return reloads },
    get hook() { return latestHook },
    text() { return textOf(root.tree) },
    findPart(part) {
      return hostNodes(root.tree).find((n) => n.props?.['data-studio-deck-changed-part'] === part) || null
    },
    cleanup() {
      root.unmount()
      noticeLib.reportViewerDeckState(null)
    },
  }
}

function createViewer060Harness({ viewerSource = readFile(VERSION_CHECK_060_VIEWER), env = UAT_ON_ENV } = {}) {
  const noticeStack = createNoticeStack(env)
  const messagingLoader = createModuleLoader({
    root: repo,
    globals: { URL, console: { log() {}, warn() {}, error() {} } },
    stubs: { react: React },
  })
  const messaging = messagingLoader.load('lib/layout-viewer-messaging.ts')
  const layoutCommandResult = messagingLoader.load('lib/layout-command-result.ts')
  const nativeSlideOrder = messagingLoader.load('lib/studio-native-slide-order.ts')

  const ast = parseTsx(viewerSource, VERSION_CHECK_060_VIEWER)
  const createReqIdFn = findFnDecl(ast, 'createViewerRequestId').getText(ast)
  const sendCommandFn = findFnDecl(ast, 'sendCommand').getText(ast)
  const actionsDecl = `const ${findVarDecl(ast, 'STRUCTURAL_DECK_CONFLICT_ACTIONS').getText(ast)}`
  const isReplyFn = findFnDecl(ast, 'isDeckChangedCommandReply').getText(ast)
  const isErrFn = findFnDecl(ast, 'isDeckChangedError').getText(ast)
  const toastConst = `const ${findVarDecl(ast, 'DECK_CONFLICT_TOAST').getText(ast)}`
  const surfaceDecl = `const surfaceDeckCommandConflict = ${findVarDecl(ast, 'surfaceDeckCommandConflict').initializer.arguments[0].getText(ast)}`
  const reorderDecl = `const handleReorderSlides = ${findVarDecl(ast, 'handleReorderSlides').initializer.arguments[0].getText(ast)}`
  const addDecl = `const handleAddSlide = ${findVarDecl(ast, 'handleAddSlide').initializer.arguments[0].getText(ast)}`
  const dupDecl = `const handleDuplicateSlide = ${findVarDecl(ast, 'handleDuplicateSlide').initializer.arguments[0].getText(ast)}`
  const delDecl = `const handleConfirmDelete = ${findVarDecl(ast, 'handleConfirmDelete').initializer.arguments[0].getText(ast)}`
  const layoutDecl = `const handleChangeLayout = ${findVarDecl(ast, 'handleChangeLayout').initializer.arguments[0].getText(ast)}`
  const elemCmdDecl = `const handleSendElementCommand = ${findVarDecl(ast, 'handleSendElementCommand').initializer.arguments[0].getText(ast)}`
  const conflictEffect = findUseEffectMatching(
    ast,
    (node) => node.getText(ast).includes('handleStructuralCommandConflict'),
    'handleStructuralCommandConflict',
  )
  const conflictEffectSetup = conflictEffect.arguments[0].getText(ast)

  const messageListeners = new Set()
  const postedMessages = []
  const toasts = []
  let saveStatus = 'saved'
  let currentSlide = 1
  let totalSlides = 4
  let nativeSnapshotSafetyRevision = 0
  let thumbnailInvalidations = 0
  let reportedOwnEdits = 0
  let iframeRefreshes = 0
  let unconfirmedReports = []
  let mutationReleases = 0
  let isDeleting = false
  let showDeleteDialog = true
  let slidesToDelete = [1, 2]
  let isSlideMutationPending = false
  let pendingAddReq = null
  const deleteVeilCalls = []
  const notesV2Ops = []
  let slidesModifiedByCrudFlag = false

  const fakeWindow = {
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.add(fn)
    },
    removeEventListener(type, fn) {
      if (type === 'message') messageListeners.delete(fn)
    },
    setTimeout,
    clearTimeout,
  }

  const contentWindow = {
    postMessage(payload, targetOrigin) {
      postedMessages.push({ payload: JSON.parse(JSON.stringify(payload)), targetOrigin })
    },
  }
  const iframe = {
    src: `${VIEWER_ORIGIN}/p/deck-060`,
    contentWindow,
    getAttribute(attr) { return attr === 'src' ? this.src : null },
  }
  const iframeRef = { current: iframe }
  const nativeSnapshotDirtyRef = { current: false }

  const ownerObj = { id: 'owner-1', source: `${VIEWER_ORIGIN}/p/deck-060` }
  const sandbox = {
    window: fakeWindow,
    console: { log() {}, warn() {}, error() {} },
    setTimeout,
    clearTimeout,
    crypto: globalThis.crypto,
    VIEWER_ORIGIN,
    LAYOUT_URL_CONFIG_ERROR: null,
    getLayoutServiceUrl: () => VIEWER_ORIGIN,
    DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS: 5000,
    READ_LAYOUT_COMMAND_TIMEOUT_MS: 8000,
    MUTATING_LAYOUT_COMMAND_TIMEOUT_MS: 30000,
    SLIDE_OP_VIEWER_TIMEOUT_MS: 30000,
    STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED: true,
    STUDIO_INSERT_PERSIST_ENABLED: false,
    STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED: true,
    STUDIO_SLIDE_COUNT_SYNC_ENABLED: false,
    studioSlideDeleteRefresh: {
      acknowledged: (arg) => { deleteVeilCalls.push(arg); return true },
    },
    notesV2BridgeRef: {
      current: {
        beginStructuralChange(kind) {
          const rec = { kind, succeeded: 0, failed: [] }
          notesV2Ops.push(rec)
          return {
            succeeded() { rec.succeeded += 1 },
            failed(info) { if (rec.succeeded === 0) rec.failed.push(info) },
          }
        },
      },
    },
    chatParityLayoutDone: { current: false },
    setSelectedSlideIndices() {},
    LAYOUT_ELEMENT_COMMAND_TIMEOUTS: {},
    isSlideComposerTraceEnabled: () => false,
    scTrace() {},
    isMatchingSlideComposeCommandResponse: () => false,
    viewerSrcMatchesApproved: () => true,
    isSlideOpViewerAction: (a) => ['duplicateSlide', 'deleteSlide', 'deleteSlides', 'changeSlideLayout'].includes(a),
    slideTotalAfterAck: () => null,
    shouldEnsureEditModeForPersistence: () => false,
    ensureViewerTracksEdits: async () => ({ ok: true, entered: false }),
    isTrustedLayoutViewerMessage: messaging.isTrustedLayoutViewerMessage,
    getLayoutViewerOrigin: messaging.getLayoutViewerOrigin,
    createLayoutMutationId: layoutCommandResult.createLayoutMutationId,
    layoutMutationStateIsAmbiguous: layoutCommandResult.layoutMutationStateIsAmbiguous,
    sendLayoutMutationWithReconciliation: layoutCommandResult.sendLayoutMutationWithReconciliation,
    reportLayoutCommandAck() {},
    reportDeckChange() {},
    reportOwnDeckEdit() { reportedOwnEdits += 1 },
    reportDeckSaveRefused: () => noticeStack.refusedLib.reportDeckSaveRefused(),
    iframeRef,
    nativeSnapshotDirtyRef,
    setNativeSnapshotSafetyRevision: (fn) => { nativeSnapshotSafetyRevision = fn(nativeSnapshotSafetyRevision) },
    setSaveStatus: (next) => {
      saveStatus = next
      noticeStack.noticeLib.reportViewerDeckState({
        presentationId: 'deck-060',
        slideCount: totalSlides,
        unsaved: saveStatus !== 'saved',
      })
      noticeStack.root.flush()
    },
    toast: (t) => toasts.push(t),
    debugLog() {},
    presentationId: 'deck-060',
    currentSlide,
    totalSlides,
    setCurrentSlide: (v) => { currentSlide = v },
    setTotalSlides: (v) => { totalSlides = v },
    setSlidesModifiedByCrud: (v) => { slidesModifiedByCrudFlag = Boolean(v) },
    setIsEditMode() {},
    onEditModeChangeRef: { current: null },
    studioShell: true,
    isBuildMutatingRef: { current: false },
    slideMutationMountRef: { current: { active: true, generation: 1 } },
    slideMutationOwnerRef: { current: ownerObj },
    renderSlideMutationOwner: ownerObj,
    studioSlideNavigationRevisionRef: { current: 1 },
    studioNativeMutationIntentRef: { current: null },
    studioManualSlideNavigationRef: { current: null },
    nativeSnapshotStructureEditedRef: { current: false },
    thumbnailNativeRevisionRef: { current: 0 },
    thumbnailMetadataRef: { current: { revision: 0 } },
    slideMutationPendingRef: { current: false },
    slideMutationRequestRef: { current: null },
    studioNativeMutationPublicationRef: { current: null },
    studioComposeLoadRevisionRef: { current: 1 },
    studioDeleteDialogRef: { current: { open: true, submitted: false, indices: slidesToDelete, isCurrent: () => true } },
    viewerInteractionIntentRef: { current: 0 },
    setIsSlideMutationPending: (v) => { isSlideMutationPending = typeof v === 'function' ? v(isSlideMutationPending) : v },
    setIsDeleting: (v) => { isDeleting = typeof v === 'function' ? v(isDeleting) : v },
    setShowDeleteDialog: (v) => { showDeleteDialog = typeof v === 'function' ? v(showDeleteDialog) : v },
    setSlidesToDelete: (v) => { slidesToDelete = typeof v === 'function' ? v(slidesToDelete) : v },
    get slidesToDelete() { return slidesToDelete },
    ensureEditMode: async () => true,
    captureThumbnailInvalidation: () => () => { thumbnailInvalidations += 1 },
    captureStudioNativeSlideFrame: () => ({
      iframe,
      isCurrent: () => true,
      isLogicalCurrent: () => true,
      publish() {},
    }),
    onThumbnailMutationCapture: undefined,
    studioCanonicalThumbnails: false,
    slideStructure: null,
    slidesModifiedByCrud: false,
    triggerIframeRefresh: () => { iframeRefreshes += 1 },
    slideRailRefreshRef: { current: () => {} },
    onThumbnailInvalidatedRef: { current: null },
    beginStudioNativeSlideMutation: () => ({
      iframe,
      isCurrent: () => true,
      isLogicalCurrent: () => true,
      commit: (setter, value) => setter(value),
      commitSelection: (setter, value) => setter(value),
      reportUnconfirmed: (op) => unconfirmedReports.push(op),
      release: () => { mutationReleases += 1 },
    }),
    getCommandType: () => 'layout-service',
    BUILD_MUTATING_REASON: 'Available when the build ends.',
    ELEMENTOR_ACTIONS: new Set(),
    isReadOnlyElementCommandAction: () => false,
    parseStudioNativeSlideOrder: nativeSlideOrder.parseStudioNativeSlideOrder,
  }

  const code = `
    ${createReqIdFn}
    ${sendCommandFn}
    ${actionsDecl}
    ${isReplyFn}
    ${isErrFn}
    ${toastConst}
    ${surfaceDecl}
    ${reorderDecl}
    ${addDecl}
    ${dupDecl}
    ${delDecl}
    ${layoutDecl}
    ${elemCmdDecl}
    const __mountConflictEffect = ${conflictEffectSetup};
    const __unmountConflictEffect = __mountConflictEffect();
    exports.api = {
      sendCommand,
      isDeckChangedCommandReply,
      isDeckChangedError,
      surfaceDeckCommandConflict,
      handleReorderSlides,
      handleAddSlide,
      handleDuplicateSlide,
      handleConfirmDelete,
      handleChangeLayout,
      handleSendElementCommand,
      unmount: __unmountConflictEffect,
    };
  `
  const mod = { exports: {} }
  vm.runInNewContext(transpile(code, 'viewer-060-snippet.tsx'), { ...sandbox, exports: mod.exports, module: mod })

  function dispatchIframeMessage(data, { origin = VIEWER_ORIGIN, source = contentWindow } = {}) {
    const event = { data, origin, source }
    for (const fn of Array.from(messageListeners)) fn(event)
    noticeStack.root.flush()
  }

  return {
    api: mod.exports.api,
    noticeStack,
    iframe,
    iframeRef,
    contentWindow,
    postedMessages,
    toasts,
    nativeSnapshotDirtyRef,
    unconfirmedReports,
    get saveStatus() { return saveStatus },
    get currentSlide() { return currentSlide },
    get totalSlides() { return totalSlides },
    get thumbnailInvalidations() { return thumbnailInvalidations },
    get iframeRefreshes() { return iframeRefreshes },
    get mutationReleases() { return mutationReleases },
    get reportedOwnEdits() { return reportedOwnEdits },
    get nativeSnapshotSafetyRevision() { return nativeSnapshotSafetyRevision },
    get isDeleting() { return isDeleting },
    get showDeleteDialog() { return showDeleteDialog },
    get deleteVeilCalls() { return deleteVeilCalls },
    get notesV2Ops() { return notesV2Ops },
    get slidesModifiedByCrud() { return slidesModifiedByCrudFlag },
    dispatchIframeMessage,
    cleanup() {
      mod.exports.api.unmount?.()
      noticeStack.cleanup()
    },
  }
}

console.log('Piece 060 Studio offline proof suite')

// ============================================================================
// 1. staleReorder (two tabs on a copy -> reload warning, drafts kept, 0 reloads, 0 retries)
// ============================================================================
console.log('1. staleReorder & structural command conflict handling')

await check('staleReorder: failed reorderSlides surfaces reload warning, sets error/unsaved, preserves drafts, 0 reloads, 0 retries', async () => {
  const h = createViewer060Harness()
  const p = h.api.handleReorderSlides(0, 2)
  await settle(4)
  assert.equal(h.postedMessages.length, 1, 'exactly 1 reorderSlides command posted')
  const sent = h.postedMessages[0].payload
  assert.equal(sent.action, 'reorderSlides')

  // Layout rejects with 409 DECK_CHANGED
  h.dispatchIframeMessage({
    action: 'reorderSlides',
    requestId: sent.requestId,
    success: false,
    code: 'DECK_CHANGED',
    deckChanged: true,
    status: 409,
    error: 'This deck was updated (DECK_CHANGED)',
  })
  await p
  await settle(4)

  assert.equal(h.postedMessages.length, 1, 'zero automatic retries')
  assert.equal(h.saveStatus, 'error', 'saveStatus set to error so unsaved drafts are protected')
  assert.equal(h.nativeSnapshotDirtyRef.current, true)
  assert.equal(h.noticeStack.reloads, 0, 'zero automatic reloads')
  assert.equal(h.iframeRefreshes, 0, 'zero iframe refreshes')
  assert.equal(h.thumbnailInvalidations, 0, 'zero thumbnail mutations on 409')
  assert.equal(h.currentSlide, 1, 'currentSlide unchanged')
  assert.equal(h.totalSlides, 4, 'totalSlides unchanged')
  assert.equal(h.mutationReleases, 1, 'mutation lock released cleanly')

  // Reload warning strip visible with Studio's exact wording
  assert.ok(h.noticeStack.hook.notice, 'reload warning notice must be active')
  assert.match(h.noticeStack.text(), /This deck was updated/)
  assert.ok(h.noticeStack.findPart('reload'), 'Reload deck button rendered')
  assert.ok(h.noticeStack.findPart('dismiss'), 'Dismiss button rendered')

  // Clicking Reload deck asks confirmation before discarding drafts (does NOT reload immediately!)
  h.noticeStack.findPart('reload').props.onClick()
  h.noticeStack.root.flush()
  assert.equal(h.noticeStack.reloads, 0, 'clicking Reload deck with unsaved drafts must ask first')
  assert.match(h.noticeStack.text(), /This tab has changes that are not saved yet\. Reloading drops them\./)

  // Conflict toast shown with CHIEF's exact wording (not generic error toast)
  assert.equal(h.toasts.length, 1)
  assert.equal(h.toasts[0].title, 'This deck was updated')
  assert.equal(h.toasts[0].description, CHIEF_CONFLICT_NOTICE)
  h.cleanup()
})

await check('stale slide CRUD (add, duplicate, delete, layout) and sendElementCommand surface conflict cleanly with 0 reloads / 0 retries', async () => {
  const cases = [
    ['addSlide', (h) => h.api.handleAddSlide('C1', { position: 1 }), 'addSlide', true],
    ['duplicateSlide', (h) => h.api.handleDuplicateSlide(0), 'duplicateSlide', true],
    ['deleteSlides', (h) => h.api.handleConfirmDelete(), 'deleteSlides', true],
    ['changeSlideLayout', (h) => h.api.handleChangeLayout(0, 'C2'), 'changeSlideLayout', true],
    ['sendElementCommand:setTheme', (h) => h.api.handleSendElementCommand('setTheme', { themeId: 'forest-green' }).catch((e) => e), 'setTheme', false],
  ]

  for (const [label, trigger, expectedAction, expectsToast] of cases) {
    const h = createViewer060Harness()
    const promise = trigger(h)
    await settle(4)
    assert.equal(h.postedMessages.length, 1, `${label}: 1 command sent`)
    const sent = h.postedMessages[0].payload
    assert.equal(sent.action, expectedAction, `${label}: action match`)

    h.dispatchIframeMessage({
      action: expectedAction,
      requestId: sent.requestId,
      success: false,
      code: 'DECK_CHANGED',
      deckChanged: true,
      status: 409,
      error: 'This deck was updated (DECK_CHANGED)',
    })
    const result = await promise
    await settle(4)

    assert.equal(h.postedMessages.length, 1, `${label}: zero retries`)
    assert.equal(h.saveStatus, 'error', `${label}: saveStatus=error`)
    assert.ok(h.noticeStack.hook.notice, `${label}: reload warning raised`)
    assert.equal(h.noticeStack.reloads, 0, `${label}: zero reloads`)
    assert.equal(h.thumbnailInvalidations, 0, `${label}: zero thumbnail mutations`)
    if (expectsToast) {
      assert.equal(h.toasts.length, 1, `${label}: conflict toast shown`)
      assert.equal(h.toasts[0].title, 'This deck was updated')
    } else {
      assert.ok(result && typeof result.message === 'string' && result.code === 'DECK_CHANGED' && result.deckChanged === true,
        `${label}: sendElementCommand rejects with tagged DECK_CHANGED error`)
    }
    h.cleanup()
  }
})

// ============================================================================
// 2. staleMaster (real mounted PresentationSettingsPanel + Viewer listener + Notice)
// ============================================================================
console.log('2. staleMaster (mounted PresentationSettingsPanel + Theme + Restore)')

await check('staleMaster: mounted PresentationSettingsPanel preserves footer draft & stays open on 409 while Viewer surfaces reload warning', async () => {
  const h = createViewer060Harness()
  const panelToasts = []
  let panelClosed = 0

  // Share the same window event target between PresentationSettingsPanel and PresentationViewer listener
  const panelListeners = new Set()
  const panelWindow = {
    addEventListener(type, fn) {
      if (type === 'message') panelListeners.add(fn)
    },
    removeEventListener(type, fn) {
      if (type === 'message') panelListeners.delete(fn)
    },
    setTimeout,
    clearTimeout,
  }
  const iframeLoadListeners = new Set()
  h.iframe.addEventListener = (type, fn) => { if (type === 'load') iframeLoadListeners.add(fn) }
  h.iframe.removeEventListener = (type, fn) => { if (type === 'load') iframeLoadListeners.delete(fn) }

  const lucideProxy = new Proxy({}, {
    get: (_t, name) => (props) => React.createElement('span', { 'data-icon': String(name), ...props }),
  })
  const loader = createModuleLoader({
    root: repo,
    globals: {
      window: panelWindow,
      URL,
      setTimeout,
      clearTimeout,
      console: { log() {}, warn() {}, error() {} },
      process: { env: { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' } },
    },
    stubs: {
      react: React,
      'lucide-react': lucideProxy,
      '@/hooks/use-toast': { useToast: () => ({ toast: (t) => panelToasts.push(t) }) },
      '@/components/ui/button': { Button: (p) => React.createElement('button', p, p.children) },
      '@/components/ui/input': { Input: (p) => React.createElement('input', p) },
      '@/components/ui/label': { Label: (p) => React.createElement('label', p, p.children) },
    },
  })

  const { PresentationSettingsPanel } = loader.load('components/presentation-settings-panel.tsx')
  const panelRoot = new Root()

  const dispatchToBoth = (data) => {
    const event = { data, origin: VIEWER_ORIGIN, source: h.contentWindow }
    for (const fn of Array.from(panelListeners)) fn(event)
    h.dispatchIframeMessage(data)
    panelRoot.flush()
  }

  try {
    panelRoot.setElement(React.createElement(PresentationSettingsPanel, {
      isOpen: true,
      onClose: () => { panelClosed += 1 },
      iframeRef: h.iframeRef,
      viewerOrigin: VIEWER_ORIGIN,
      currentSlide: 1,
      totalSlides: 4,
      presentationId: 'deck-060',
    }))
    panelRoot.flush()
    await settle(4)

    // Reply to initial getDerivativeElements load so panel is ready
    assert.ok(h.postedMessages.some((m) => m.payload.action === 'getDerivativeElements'))
    dispatchToBoth({
      action: 'getDerivativeElements',
      success: true,
      derivativeElements: {
        footer: { template: '{title} | Page {page}', values: { title: 'Initial Title' } },
        logo: null,
      },
    })
    await settle(6)
    panelRoot.flush()

    // User edits footer title input (draft)
    const inputs = hostNodes(panelRoot.tree).filter((n) => n.type === 'input')
    const titleInput = inputs.find((n) => n.props?.value === 'Initial Title')
    assert.ok(titleInput, 'expected footer title input hydrated with Initial Title')
    titleInput.props.onChange({ target: { value: 'Tab 2 Master Draft' } })
    panelRoot.flush()
    await settle(2)
    panelRoot.flush()

    // Click Save button
    const saveBtn = hostNodes(panelRoot.tree).find(
      (n) => n.type === 'button' && /Save/i.test(textOf(n)),
    )
    assert.ok(saveBtn, 'expected Save button in PresentationSettingsPanel')
    const beforeWrites = h.postedMessages.filter((m) => m.payload.action === 'updateDerivativeElements').length
    saveBtn.props.onClick()
    await settle(6)
    panelRoot.flush()

    const writes = h.postedMessages.filter((m) => m.payload.action === 'updateDerivativeElements')
    assert.equal(writes.length, beforeWrites + 1, 'exactly 1 updateDerivativeElements sent')
    assert.equal(writes[writes.length - 1].payload.params.footer.values.title, 'Tab 2 Master Draft')

    // Layout refuses with 409 DECK_CHANGED
    dispatchToBoth({
      action: 'updateDerivativeElements',
      success: false,
      code: 'DECK_CHANGED',
      deckChanged: true,
      status: 409,
      error: 'This deck was updated (DECK_CHANGED)',
    })
    await settle(6)
    panelRoot.flush()

    // Draft preserved, panel stayed open, zero retries, clean message (not [object Object])
    assert.equal(panelClosed, 0, 'Master panel must stay open to preserve draft')
    const postInputs = hostNodes(panelRoot.tree).filter((n) => n.type === 'input')
    assert.ok(postInputs.some((n) => n.props?.value === 'Tab 2 Master Draft'), 'Master footer draft preserved')
    assert.equal(h.postedMessages.filter((m) => m.payload.action === 'updateDerivativeElements').length, writes.length,
      'zero retries on Master conflict')
    assert.ok(panelToasts.some((t) => /This deck was updated/.test(String(t.description))),
      'Master panel toast shows clean deck-updated message')
    assert.ok(!panelToasts.some((t) => /\[object Object\]/.test(String(t.description))))

    // PresentationViewer conflict listener surfaced Studio reload warning with 0 reloads
    assert.ok(h.noticeStack.hook.notice, 'Studio reload warning raised on Master 409')
    assert.match(h.noticeStack.text(), /This deck was updated/)
    assert.equal(h.saveStatus, 'error')
    assert.equal(h.noticeStack.reloads, 0)
  } finally {
    panelRoot.unmount()
    h.cleanup()
  }
})

await check('trusted listener surfaces conflict for clearDerivativeElements, setTheme, restoreVersion; rejects untrusted origins/sources', async () => {
  for (const action of ['clearDerivativeElements', 'setTheme', 'restoreVersion']) {
    const h = createViewer060Harness()
    // Untrusted origin ignored
    h.dispatchIframeMessage(
      { action, success: false, code: 'DECK_CHANGED', deckChanged: true, error: 'This deck was updated (DECK_CHANGED)' },
      { origin: 'https://evil.example' },
    )
    assert.equal(h.noticeStack.hook.notice, null, `${action}: untrusted origin must be ignored`)
    assert.equal(h.saveStatus, 'saved')

    // Wrong source ignored
    h.dispatchIframeMessage(
      { action, success: false, code: 'DECK_CHANGED', deckChanged: true, error: 'This deck was updated (DECK_CHANGED)' },
      { source: {} },
    )
    assert.equal(h.noticeStack.hook.notice, null, `${action}: wrong source must be ignored`)

    // Trusted reply surfaces reload warning
    h.dispatchIframeMessage({
      action,
      success: false,
      code: 'DECK_CHANGED',
      deckChanged: true,
      status: 409,
      error: 'This deck was updated (DECK_CHANGED)',
    })
    assert.ok(h.noticeStack.hook.notice, `${action}: trusted 409 must raise reload warning`)
    assert.equal(h.saveStatus, 'error')
    assert.equal(h.noticeStack.reloads, 0)
    h.cleanup()
  }

  // Raw object error in sendCommand never produces "[object Object]"
  const h = createViewer060Harness()
  const p = h.api.sendCommand(h.iframe, 'setTheme', { themeId: 'forest-green' }).catch((e) => e)
  await settle(2)
  const sent = h.postedMessages[0].payload
  h.dispatchIframeMessage({
    action: 'setTheme',
    requestId: sent.requestId,
    success: false,
    error: { code: 'DECK_CHANGED', message: 'This deck was updated', reason: 'version' },
  })
  const err = await p
  assert.ok(err && typeof err.message === 'string')
  assert.equal(err.code, 'DECK_CHANGED')
  assert.equal(err.deckChanged, true)
  assert.equal(err.message, 'This deck was updated (DECK_CHANGED)')
  h.cleanup()
})

// ============================================================================
// 3. CA2-2427 UAT-parity (all existing UAT Studio switches ON, Layout 060 switch OFF)
// ============================================================================
console.log('3. CA2-2427 UAT-parity & 054 coexistence')

await check('CA2-2427 OFF parity: with UAT Studio switches ON and no DECK_CHANGED replies from Layout, normal structural failures/successes are UAT-identical', async () => {
  const h = createViewer060Harness({ env: UAT_ON_ENV })

  // Non-conflict 500 error on reorder -> normal error toast, NO deck-changed reload warning
  const p = h.api.handleReorderSlides(0, 1)
  await settle(4)
  const sent = h.postedMessages[0].payload
  h.dispatchIframeMessage({
    action: 'reorderSlides',
    requestId: sent.requestId,
    success: false,
    error: 'Internal server error',
  })
  await p
  await settle(4)

  assert.equal(h.noticeStack.hook.notice, null, 'non-conflict failure must not raise deck-changed notice')
  assert.equal(h.saveStatus, 'saved', 'non-conflict failure must not flip saveStatus')
  assert.equal(h.toasts.length, 1)
  assert.equal(h.toasts[0].title, 'Error')

  // Piece 054 invariants stay present in components/presentation-viewer.tsx (055 removed per CA2-2456)
  const viewerSrc = readFile(VERSION_CHECK_060_VIEWER)
  assert.ok(viewerSrc.includes('isBuildMutatingRef.current'), 'Piece 054 isBuildMutatingRef preserved')
  const refusedMarkerCount = viewerSrc.split('\n').filter((line) => line.includes('DECK-SAVE-REFUSED-NOTICE')).length
  assert.equal(refusedMarkerCount, 2, 'DECK-SAVE-REFUSED-NOTICE exact marker line count (2) preserved')
  h.cleanup()
})

// ============================================================================
// 4. Negative-control mutants
// ============================================================================
console.log('4. Negative-control mutants')

await check('4 load-bearing mutants caught RED (reorder catch, conflict listener, origin trust check, sendCommand tagging)', async () => {
  const src = readFile(VERSION_CHECK_060_VIEWER)

  // Mutant 1: disable isDeckChangedError branch in handleReorderSlides
  const m1Src = src.replace(
    "      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }\n      if (isDeckChangedError(error)) {\n        surfaceDeckCommandConflict(true)\n        return\n      }\n",
    "      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }\n",
  )
  assert.notEqual(m1Src, src)
  const h1 = createViewer060Harness({ viewerSource: m1Src })
  const p1 = h1.api.handleReorderSlides(0, 2)
  await settle(2)
  h1.dispatchIframeMessage({
    action: 'reorderSlides',
    requestId: h1.postedMessages[0].payload.requestId,
    success: false,
    code: 'DECK_CHANGED',
    deckChanged: true,
    error: 'This deck was updated (DECK_CHANGED)',
  })
  await p1
  assert.notEqual(h1.toasts[0]?.title, 'This deck was updated', 'mutant 1 falls through to generic toast and is caught')
  h1.cleanup()

  // Mutant 2: disable handleStructuralCommandConflict listener
  const m2Src = src.replace(
    'if (!isDeckChangedCommandReply(event.data)) return\n      surfaceDeckCommandConflict(false)',
    'return',
  )
  assert.notEqual(m2Src, src)
  const h2 = createViewer060Harness({ viewerSource: m2Src })
  h2.dispatchIframeMessage({
    action: 'updateDerivativeElements',
    success: false,
    code: 'DECK_CHANGED',
    deckChanged: true,
    error: 'This deck was updated (DECK_CHANGED)',
  })
  assert.equal(h2.noticeStack.hook.notice, null, 'mutant 2 drops Master conflict notice and is caught')
  h2.cleanup()

  // Mutant 3: remove trust check on handleStructuralCommandConflict
  const m3Src = src.replace(
    'if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return\n      if (!isDeckChangedCommandReply(event.data)) return',
    'if (!isDeckChangedCommandReply(event.data)) return',
  )
  assert.notEqual(m3Src, src)
  const h3 = createViewer060Harness({ viewerSource: m3Src })
  h3.dispatchIframeMessage(
    { action: 'setTheme', success: false, code: 'DECK_CHANGED', deckChanged: true },
    { origin: 'https://evil.example' },
  )
  assert.ok(h3.noticeStack.hook.notice !== null, 'mutant 3 accepts untrusted origin and is caught')
  h3.cleanup()

  // Mutant 4: remove sendCommand conflict tagging & object message normalization
  const m4Src = src.replace(
    'if (isConflict) {\n              commandError.code = \'DECK_CHANGED\'\n              commandError.deckChanged = true\n            }',
    'if (false) {}',
  )
  assert.notEqual(m4Src, src)
  const h4 = createViewer060Harness({ viewerSource: m4Src })
  const p4 = h4.api.sendCommand(h4.iframe, 'setTheme', {}).catch((e) => e)
  await settle(2)
  h4.dispatchIframeMessage({
    action: 'setTheme',
    requestId: h4.postedMessages[0].payload.requestId,
    success: false,
    deckChanged: true,
    error: 'Stale write',
  })
  const err4 = await p4
  assert.equal(h4.api.isDeckChangedError(err4), false, 'mutant 4 drops deckChanged tag and is caught')
  h4.cleanup()
})

// ============================================================================
// 5. studio-060-version-check-strip.mjs exact recovery & drift/duplicate RED
// ============================================================================
console.log('5. studio-060-version-check-strip.mjs exact recovery & drift/duplicate proofs')

await check('stripVersionCheck060 peels 060 cleanly to 2315f098 and composes with 054 to recover ecdeff44 byte-for-byte', () => {
  const repaired054 = VERSION_CHECK_060_BASE_COMMIT
  for (const rel of VERSION_CHECK_060_FILES) {
    const base054 = execFileSync('git', ['show', `${repaired054}:${rel}`], {
      cwd: repo,
      env: cleanGitEnv(),
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    })
    const pre055 = stripNotesSaveV2055(rel, stripVersionCheck060D2Idempotent(rel, stripSafeRefine062Later(rel, stripSafeSlideMenu063Later(rel, stripTemplateGuard090Later(rel, stripTemplateSurfaces091Later(rel, readFile(rel)))))))
    const peeled = stripVersionCheck060(rel, pre055)
    assert.equal(peeled, base054, `${rel} peeled of 060 must recover ${repaired054.slice(0, 8)} byte-for-byte`)
    const edited = `${pre055}\n// unrelated-edit-sentinel\n`
    assert.notEqual(stripVersionCheck060(rel, edited), peeled)
    assert.ok(stripVersionCheck060(rel, edited).endsWith('\n// unrelated-edit-sentinel\n'))
    assert.throws(() => stripVersionCheck060(rel, peeled), { code: 'ERR_ASSERTION' })
  }
  assert.equal(stripVersionCheck060('lib/unrelated.ts', 'hello'), 'hello')

  const ecdeff44 = 'ecdeff44103504eb1c487b54081c88dfd20357c8'
  const baseViewer = execFileSync('git', ['show', `${ecdeff44}:${VERSION_CHECK_060_VIEWER}`], {
    cwd: repo,
    encoding: 'utf8',
    env: cleanGitEnv(),
    maxBuffer: 1 << 26,
  })
  const composed = stripBuildGuard054(
    VERSION_CHECK_060_VIEWER,
    stripVersionCheck060(VERSION_CHECK_060_VIEWER, stripNotesSaveV2055(VERSION_CHECK_060_VIEWER, stripVersionCheck060D2Idempotent(VERSION_CHECK_060_VIEWER, stripSafeRefine062Later(VERSION_CHECK_060_VIEWER, stripSafeSlideMenu063Later(VERSION_CHECK_060_VIEWER, stripTemplateGuard090Later(VERSION_CHECK_060_VIEWER, stripTemplateSurfaces091Later(VERSION_CHECK_060_VIEWER, readFile(VERSION_CHECK_060_VIEWER)))))))),
  )
  assert.equal(composed, baseViewer, 'stripBuildGuard054(stripVersionCheck060(viewer)) must recover ecdeff44')
})

await check('every hunk in VERSION_CHECK_060_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {
  for (const [rel, pairs] of Object.entries(VERSION_CHECK_060_PAIRS)) {
    const current = stripVersionCheck060D2Idempotent(rel, stripSafeRefine062Later(rel, stripSafeSlideMenu063Later(rel, stripTemplateGuard090Later(rel, stripTemplateSurfaces091Later(rel, readFile(rel))))))
    for (const [after, _before, label] of pairs) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const broken = `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`
      const drifted = current.replace(after, () => broken)
      assert.notEqual(drifted, current, `${rel} :: ${label} drift setup must change text`)
      assert.throws(() => stripVersionCheck060(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} drift must fail`)
      const duplicated = `${current}\n${after}`
      assert.throws(() => stripVersionCheck060(rel, duplicated), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} duplicate must fail`)
    }
  }
  for (const [rel, pairs] of Object.entries(VERSION_CHECK_060_D2_PAIRS)) {
    const raw = readFile(rel)
    for (const [after, _before, label] of pairs) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const broken = `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`
      const drifted = raw.replace(after, () => broken)
      assert.notEqual(drifted, raw, `${rel} :: ${label} D2 drift setup must change text`)
      assert.throws(() => stripVersionCheck060D2Idempotent(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} D2 drift must fail`)
      const duplicated = `${raw}\n${after}`
      assert.throws(() => stripVersionCheck060D2Idempotent(rel, duplicated), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} D2 duplicate must fail`)
    }
  }
})

// ============================================================================
// 6. Repair #2 (CA2-2444.C): Same-tab write serialization via use-slide-notes-v2.ts
// ============================================================================
console.log('6. Same-tab write serialization across use-slide-notes-v2.ts & Layout turn queue')

function makeGate() {
  let release
  const promise = new Promise((resolve) => { release = resolve })
  return { promise, release }
}

function createNotesTurnHarness({
  deckId = 'deck-060',
  capabilityOn = true,
  initialVersion = '2027-01-01T10:00:00.000Z',
  onNarrationPatch = null,
  onAcquireCommand = null,
  onReleaseCommand = null,
} = {}) {
  let versionSeq = 0
  const nextVersion = () => {
    versionSeq += 1
    return `2027-01-01T10:00:${String(versionSeq).padStart(2, '0')}.000Z`
  }

  const serverDeck = {
    id: deckId,
    updated_at: initialVersion,
    derivative_elements: { footer: { template: 'Initial {page}', values: { title: 'Init' } }, logo: null },
    slides: [
      { slide_id: 'slide_0', speaker_notes: 'Original note 0', script: 'Script 0', references: [] },
      { slide_id: 'slide_1', speaker_notes: 'Original note 1', script: 'Script 1', references: [] },
    ],
  }

  // Simulated Layout iframe state (queue + local version; no freshReadRequired lock per CA2-2560 §B.3)
  const frameState = {
    version: initialVersion,
    queueTail: Promise.resolve(),
    activeTurn: null,
  }

  let inFlightWrites = 0
  let maxConcurrentWrites = 0
  const patchCalls = []
  const structuralCalls = []
  const sentCommands = []
  const postedCommands = []
  const toasts = []

  const fakeWinListeners = new Map()
  const fakeDocListeners = new Map()
  const fakeWindow = {
    addEventListener(type, fn) {
      if (!fakeWinListeners.has(type)) fakeWinListeners.set(type, new Set())
      fakeWinListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      fakeWinListeners.get(type)?.delete(fn)
    },
    setTimeout,
    clearTimeout,
  }
  const fakeDoc = {
    visibilityState: 'visible',
    addEventListener(type, fn) {
      if (!fakeDocListeners.has(type)) fakeDocListeners.set(type, new Set())
      fakeDocListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      fakeDocListeners.get(type)?.delete(fn)
    },
  }

  function enqueueFrameWrite(fn) {
    const run = frameState.queueTail.then(fn, fn)
    frameState.queueTail = run.then(() => undefined, () => undefined)
    return run
  }

  const clientHelperLoader = createModuleLoader({
    root: repo,
    globals: {
      console: { log() {}, warn() {}, error() {} },
      URL,
      TextEncoder,
      process: { env: {} },
    },
    stubs: { react: React },
  })
  const realClientHelpers = clientHelperLoader.load('lib/layout-service-client.ts')

  const loader = createModuleLoader({
    root: repo,
    globals: {
      window: fakeWindow,
      document: fakeDoc,
      console: { log() {}, warn() {}, error() {} },
      setTimeout,
      clearTimeout,
      URL,
      TextEncoder,
      crypto: globalThis.crypto,
      process: { env: { NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED: 'true' } },
    },
    stubs: {
      react: React,
      '@/lib/chat-element-edit-wire': { CHAT_ELEMENT_EDIT_ENABLED: false, NOTES_UPDATED_EVENT: 'deckster:notes-updated' },
      '@/lib/layout-service-client': {
        NARRATION_KEEPALIVE_MAX_BYTES: realClientHelpers.NARRATION_KEEPALIVE_MAX_BYTES,
        NOTES_V2_REQUEST_TIMEOUT_MS: realClientHelpers.NOTES_V2_REQUEST_TIMEOUT_MS,
        narrationPayloadByteLength: realClientHelpers.narrationPayloadByteLength,
        validatePresentationPayloadForNotesV2: realClientHelpers.validatePresentationPayloadForNotesV2,
        getPresentationForNotesV2: async (id) => {
          if (id !== deckId) return { kind: 'not_found', status: 404 }
          return {
            kind: 'ok',
            status: 200,
            presentation: {
              id: serverDeck.id,
              updated_at: serverDeck.updated_at,
              slides: serverDeck.slides.map((s) => ({
                slide_id: s.slide_id,
                speaker_notes: s.speaker_notes,
                script: s.script,
                references: [...s.references],
              })),
            },
          }
        },
        updateSlideNarrationV2: async (id, slideId, fields, expectedUpdatedAt, opts) => {
          inFlightWrites += 1
          if (inFlightWrites > maxConcurrentWrites) maxConcurrentWrites = inFlightWrites
          const callRec = { deckId: id, slideId, fields: JSON.parse(JSON.stringify(fields)), expectedUpdatedAt, opts }
          patchCalls.push(callRec)
          try {
            if (typeof onNarrationPatch === 'function') {
              const custom = await onNarrationPatch(callRec, { serverDeck, nextVersion })
              if (custom !== undefined) return custom
            }
            if (expectedUpdatedAt !== serverDeck.updated_at) {
              return { kind: 'conflict', status: 409, currentUpdatedAt: serverDeck.updated_at }
            }
            const slide = serverDeck.slides.find((s) => s.slide_id === slideId)
            if (!slide) return { kind: 'not_found', status: 404, message: 'Missing slide' }
            if (fields.speaker_notes !== undefined) slide.speaker_notes = fields.speaker_notes
            if (fields.script !== undefined) slide.script = fields.script
            if (fields.references !== undefined) slide.references = [...fields.references]
            serverDeck.updated_at = nextVersion()
            return { kind: 'ok', status: 200, slideId, updatedAt: serverDeck.updated_at }
          } finally {
            inFlightWrites -= 1
          }
        },
      },
    },
  })

  const { useSlideNotesV2 } = loader.load('hooks/use-slide-notes-v2.ts')

  let currentIframe = { id: 'iframe-1', src: `${VIEWER_ORIGIN}/p/${deckId}`, contentWindow: { id: 'cw-1' } }
  const iframeRef = { current: currentIframe }
  let latestV2 = null

  const sendCommand = async (iframe, action, params = {}, options = {}) => {
    const rec = { iframeId: iframe?.id ?? null, action, params: JSON.parse(JSON.stringify(params)), options }
    sentCommands.push(rec)
    if (action === 'composeGetState') {
      return {
        success: true,
        action: 'composeGetState',
        current_visual_index: 0,
        real_slide_count: serverDeck.slides.length,
        visual_section_count: serverDeck.slides.length,
        placeholders: [],
        slides: serverDeck.slides.map((s, i) => ({ slide_id: s.slide_id, visual_index: i, layout_index: i })),
        ...(capabilityOn ? { deck_write_serialization: true } : {}),
      }
    }
    if (action === 'acquireDeckWriteTurn') {
      if (typeof onAcquireCommand === 'function') {
        const custom = await onAcquireCommand(rec, { frameState, serverDeck })
        if (custom !== undefined) return custom
      }
      assert.equal(options?.requireRequestId, true, 'acquireDeckWriteTurn must pass requireRequestId: true')
      return new Promise((resolve) => {
        enqueueFrameWrite(() => {
          let releaseTurn
          const turnDone = new Promise((r) => { releaseTurn = r })
          frameState.activeTurn = {
            deckId: params.deckId,
            turnId: params.turnId,
            frameGen: params.frameGen,
            release: releaseTurn,
          }
          resolve({
            success: true,
            action: 'acquireDeckWriteTurn',
            deckId: params.deckId,
            turnId: params.turnId,
            frameGen: params.frameGen,
            currentVersion: frameState.version,
          })
          return turnDone
        })
      })
    }
    if (action === 'releaseDeckWriteTurn') {
      if (typeof onReleaseCommand === 'function') {
        const custom = await onReleaseCommand(rec, { frameState, serverDeck })
        if (custom !== undefined) return custom
      }
      assert.equal(options?.requireRequestId, true, 'releaseDeckWriteTurn must pass requireRequestId: true')
      const active = frameState.activeTurn
      let recorded = false
      if (active && active.turnId === params.turnId && active.deckId === params.deckId && active.frameGen === params.frameGen) {
        if (params.outcome === 'success' && params.before === frameState.version && params.after && params.after !== params.before) {
          frameState.version = params.after
          recorded = true
        }
        frameState.activeTurn = null
        active.release()
      }
      return {
        success: true,
        action: 'releaseDeckWriteTurn',
        deckId: params.deckId,
        turnId: params.turnId,
        frameGen: params.frameGen,
        recorded,
        currentVersion: frameState.version,
      }
    }
    throw new Error(`unexpected command ${action}`)
  }

  const postCommand = (iframe, action, params = {}) => {
    postedCommands.push({ iframeId: iframe?.id ?? null, action, params: JSON.parse(JSON.stringify(params)) })
    if (action === 'recordDeckVersionStep') {
      if (params.deckId === deckId && params.before === frameState.version && params.after && params.after !== params.before) {
        frameState.version = params.after
      }
    } else if (action === 'releaseDeckWriteTurn') {
      const active = frameState.activeTurn
      if (active && active.turnId === params.turnId && active.deckId === params.deckId && active.frameGen === params.frameGen) {
        frameState.activeTurn = null
        active.release()
      }
    }
  }

  function runLayoutQueuedWrite(kind, fn, delayGate = null) {
    return enqueueFrameWrite(async () => {
      inFlightWrites += 1
      if (inFlightWrites > maxConcurrentWrites) maxConcurrentWrites = inFlightWrites
      const sentVersion = frameState.version
      structuralCalls.push({ kind, sentVersion })
      try {
        if (delayGate) await delayGate.promise
        if (sentVersion !== serverDeck.updated_at) {
          return { ok: false, status: 409, code: 'DECK_CHANGED' }
        }
        fn()
        serverDeck.updated_at = nextVersion()
        frameState.version = serverDeck.updated_at
        return { ok: true, status: 200, updatedAt: serverDeck.updated_at }
      } finally {
        inFlightWrites -= 1
      }
    })
  }

  let hostProps = {
    presentationId: deckId,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/${deckId}`,
    viewerIsReady: true,
    currentSlideIndex: 0,
  }

  function Host(props) {
    latestV2 = useSlideNotesV2({
      enabled: true,
      presentationId: props.presentationId,
      approvedIframeNavigationUrl: props.approvedIframeNavigationUrl,
      iframeRef,
      viewerIsReady: props.viewerIsReady,
      currentSlideIndex: props.currentSlideIndex,
      canvasDirtyOrInFlight: false,
      viewerOrigin: VIEWER_ORIGIN,
      layoutUrlConfigError: null,
      sendCommand,
      postCommand,
      onGoToSlide: () => {},
      toast: (t) => toasts.push(t),
    })
    return null
  }

  const root = new Root()
  root.setElement(React.createElement(Host, hostProps))
  root.flush()

  return {
    root,
    serverDeck,
    frameState,
    patchCalls,
    structuralCalls,
    sentCommands,
    postedCommands,
    toasts,
    iframeRef,
    get v2() { return latestV2 },
    get maxConcurrentWrites() { return maxConcurrentWrites },
    nextVersion,
    runLayoutQueuedWrite,
    replaceIframe(nextId = 'iframe-2') {
      currentIframe = { id: nextId, src: `${VIEWER_ORIGIN}/p/${deckId}?r=${nextId}`, contentWindow: { id: `cw-${nextId}` } }
      iframeRef.current = currentIframe
      latestV2.bridge.onFrameLoaded()
      root.flush()
    },
    cleanup() {
      root.unmount()
    },
  }
}

await check('missing capability keeps today exact 055 path (0 acquire/release turn messages, recordDeckVersionStep relayed once)', async () => {
  const h = createNotesTurnHarness({ capabilityOn: false })
  try {
    await settle(10)
    h.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Note without capability')
    await h.v2.controller.drainDeck('deck-060')
    await settle(10)

    assert.equal(h.sentCommands.filter((c) => c.action === 'acquireDeckWriteTurn').length, 0,
      'missing capability must send ZERO acquireDeckWriteTurn')
    assert.equal(h.sentCommands.filter((c) => c.action === 'releaseDeckWriteTurn').length, 0,
      'missing capability must send ZERO releaseDeckWriteTurn')
    const steps = h.postedCommands.filter((c) => c.action === 'recordDeckVersionStep')
    assert.equal(steps.length, 1, 'legacy 055 path must relay recordDeckVersionStep once')
    assert.equal(h.serverDeck.slides[0].speaker_notes, 'Note without capability')
  } finally {
    h.cleanup()
  }
})

await check('trusted capability ON (controlled delay): note then duplicate serializes 1 at a time, records step ONCE before release (0 duplicate recordDeckVersionStep), 0 self-409', async () => {
  const patchGate = makeGate()
  const h = createNotesTurnHarness({
    capabilityOn: true,
    onNarrationPatch: async () => {
      await patchGate.promise
      return undefined
    },
  })
  try {
    await settle(10)
    const v0 = h.serverDeck.updated_at

    // Start note save -> acquires turn -> PATCH stalls at patchGate
    h.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Note Before Duplicate')
    const flushPromise = h.v2.controller.drainDeck('deck-060')
    await settle(10)

    assert.equal(h.sentCommands.filter((c) => c.action === 'acquireDeckWriteTurn').length, 1,
      'must request a write turn before sending note PATCH')
    assert.equal(h.patchCalls.length, 1)

    // While note PATCH holds the turn, duplicateSlide is queued on Layout!
    const dupPromise = h.runLayoutQueuedWrite('duplicateSlide', () => {
      const copy = JSON.parse(JSON.stringify(h.serverDeck.slides[0]))
      copy.slide_id = 'slide_dup_0'
      h.serverDeck.slides.splice(1, 0, copy)
    })
    await settle(10)
    assert.equal(h.structuralCalls.length, 0, 'duplicateSlide must wait until note PATCH releases turn')

    // Finish note PATCH -> releaseDeckWriteTurn records v0 -> v1 ONCE before releasing -> duplicateSlide runs with v1!
    patchGate.release()
    await flushPromise
    const dupResult = await dupPromise
    await settle(10)

    assert.equal(dupResult.ok, true, `duplicateSlide must succeed with 0 self-409, got ${JSON.stringify(dupResult)}`)
    assert.equal(h.maxConcurrentWrites, 1, 'strictly 1 write in flight at a time')
    const releases = h.sentCommands.filter((c) => c.action === 'releaseDeckWriteTurn')
    assert.equal(releases.length, 1)
    assert.equal(releases[0].params.outcome, 'success')
    assert.equal(releases[0].params.before, v0)
    assert.equal(releases[0].params.after, h.structuralCalls[0].sentVersion)
    assert.equal(h.postedCommands.filter((c) => c.action === 'recordDeckVersionStep').length, 0,
      'must NOT send duplicate recordDeckVersionStep after recording step in releaseDeckWriteTurn')
    assert.equal(h.serverDeck.slides[0].speaker_notes, 'Note Before Duplicate')
    assert.equal(h.serverDeck.slides[1].speaker_notes, 'Note Before Duplicate')
  } finally {
    h.cleanup()
  }
})

await check('trusted capability ON (controlled delay): footer then note waits for footer, runs 055 GET+compare without stale PATCH, 0 server 409s', async () => {
  const footerGate = makeGate()
  const h = createNotesTurnHarness({ capabilityOn: true })
  try {
    await settle(10)

    // Footer write starts and stalls in flight at front of Layout queue
    const footerPromise = h.runLayoutQueuedWrite('updateDerivativeElements', () => {
      h.serverDeck.derivative_elements.footer.values.title = 'New Footer'
    }, footerGate)
    await settle(8)
    assert.equal(h.structuralCalls.length, 1)

    // User edits note while footer is in flight -> requests turn -> waits behind footer!
    h.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Note After Footer')
    const notePromise = h.v2.controller.drainDeck('deck-060')
    await settle(10)
    assert.equal(h.sentCommands.filter((c) => c.action === 'acquireDeckWriteTurn').length, 1)
    assert.equal(h.patchCalls.length, 0, 'note PATCH must NOT send while footer holds queue slot')

    // Release footer (v0 -> v1) -> note turn granted with v1 !== v0 -> cancels turn cleanly, does 055 GET+compare, retries once with v1 -> 200 OK!
    footerGate.release()
    const footerRes = await footerPromise
    await notePromise
    await settle(10)

    assert.equal(footerRes.ok, true)
    assert.equal(h.maxConcurrentWrites, 1)
    assert.equal(h.patchCalls.length, 1, '0 stale PATCHes sent; exactly 1 fresh PATCH sent after 055 compare')
    assert.equal(h.patchCalls[0].expectedUpdatedAt, footerRes.updatedAt)
    assert.equal(h.serverDeck.derivative_elements.footer.values.title, 'New Footer')
    assert.equal(h.serverDeck.slides[0].speaker_notes, 'Note After Footer')
  } finally {
    h.cleanup()
  }
})

await check('trusted capability ON: confirmed failure (409 from other tab) releases without advancing; uncertain keeps draft & requires fresh read; frame replacement invalidates turn', async () => {
  // 1. Two-tab race: Tab 1 modifies slide 0's note -> Tab 2 PATCH gets 409 -> releases with outcome='failure', does NOT advance frame version, keeps draft!
  const h1 = createNotesTurnHarness({ capabilityOn: true })
  try {
    await settle(10)
    const v0 = h1.serverDeck.updated_at
    const vTab1 = h1.nextVersion()
    h1.serverDeck.slides[0].speaker_notes = 'Tab 1 Note Winner'
    h1.serverDeck.updated_at = vTab1

    h1.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Tab 2 Conflicting Note')
    await h1.v2.controller.drainDeck('deck-060')
    await settle(10)

    const releases = h1.sentCommands.filter((c) => c.action === 'releaseDeckWriteTurn')
    assert.equal(releases.length, 1)
    assert.equal(releases[0].params.outcome, 'failure', 'confirmed 409 must release with outcome=failure')
    assert.equal(h1.frameState.version, v0, 'confirmed failure must NOT advance Layout version to Tab 1 stamp')
    assert.equal(h1.serverDeck.slides[0].speaker_notes, 'Tab 1 Note Winner', 'Tab 1 note must NOT be overwritten')
    const snap = h1.v2.controller.getSnapshot()
    assert.equal(snap.activeDraft.notes, 'Tab 2 Conflicting Note', 'Tab 2 draft kept')
    assert.ok(snap.activeFieldConflicts.notes !== null, '055 stale-note conflict surfaced')
  } finally {
    h1.cleanup()
  }

  // 2. Uncertain / timeout completion (Case E): releases like failure without locking Layout, keeps draft,
  //    then next retry after fresh GET+compare stores the note cleanly and returns idle!
  let blipAttempt = 0
  const h2 = createNotesTurnHarness({
    capabilityOn: true,
    onNarrationPatch: async () => {
      blipAttempt += 1
      if (blipAttempt === 1) {
        return { kind: 'uncertain', status: undefined, code: 'TIMEOUT', message: 'Network timeout', timedOut: true }
      }
      return undefined
    },
  })
  try {
    await settle(10)
    h2.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Uncertain Draft')
    await h2.v2.controller.drainDeck('deck-060')
    await settle(10)

    const releases1 = h2.sentCommands.filter((c) => c.action === 'releaseDeckWriteTurn')
    assert.equal(releases1.length, 1)
    assert.equal(releases1[0].params.outcome, 'failure', 'uncertain PATCH must end turn like failure (no lock)')
    assert.equal(h2.v2.controller.getSnapshot().activeDraft.notes, 'Uncertain Draft')
    assert.equal(h2.v2.controller.getSnapshot().hasUnsavedOrInFlightCurrentDeck, true)

    // After 1s backoff + 2s saved fade, second attempt stores the draft and returns idle!
    await new Promise((r) => setTimeout(r, 3800))
    await settle(10)
    assert.equal(h2.serverDeck.slides[0].speaker_notes, 'Uncertain Draft')
    assert.equal(h2.patchCalls.length, 2, 'exactly 2 PATCHes (1 timeout + 1 success after GET+compare)')
    assert.equal(h2.v2.controller.getSnapshot().saveState, 'idle')
    assert.equal(h2.v2.controller.getSnapshot().hasUnsavedOrInFlightCurrentDeck, false)
  } finally {
    h2.cleanup()
  }

  // 3. Frame replacement while waiting for turn invalidates outstanding turn (0 PATCH, 0 release to new frame!)
  const stuckAcquire = makeGate()
  const h3 = createNotesTurnHarness({
    capabilityOn: true,
    onAcquireCommand: async () => {
      await stuckAcquire.promise
      return { success: true, action: 'acquireDeckWriteTurn', deckId: 'deck-060', turnId: 'late', frameGen: 1, currentVersion: '2027-01-01T10:00:00.000Z' }
    },
  })
  try {
    await settle(10)
    h3.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Draft Across Frame Replace')
    const flushP = h3.v2.controller.drainDeck('deck-060')
    await settle(8)
    assert.equal(h3.sentCommands.filter((c) => c.action === 'acquireDeckWriteTurn').length, 1)

    // Replace iframe BEFORE acquire resolves!
    h3.replaceIframe('iframe-2')
    stuckAcquire.release()
    await flushP
    await settle(10)

    assert.equal(h3.patchCalls.length, 0, 'invalidated turn must NOT send stale PATCH')
    assert.equal(
      h3.sentCommands.filter((c) => c.action === 'releaseDeckWriteTurn' && c.iframeId === 'iframe-2').length,
      0,
      'must NEVER send releaseDeckWriteTurn to replacement iframe',
    )
    assert.equal(
      h3.postedCommands.filter((c) => c.action === 'releaseDeckWriteTurn' && c.iframeId === 'iframe-2').length,
      0,
    )
  } finally {
    h3.cleanup()
  }

  // 4. Mismatched deckId/turnId/frameGen in acquire reply is rejected cleanly (0 PATCH!)
  const h4 = createNotesTurnHarness({
    capabilityOn: true,
    onAcquireCommand: async (rec) => ({
      success: true,
      action: 'acquireDeckWriteTurn',
      deckId: 'wrong-deck',
      turnId: rec.params.turnId,
      frameGen: rec.params.frameGen,
      currentVersion: '2027-01-01T10:00:00.000Z',
    }),
  })
  try {
    await settle(10)
    h4.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Mismatch Draft')
    await h4.v2.controller.drainDeck('deck-060')
    await settle(10)
    assert.equal(h4.patchCalls.length, 0, 'deckId mismatch on turn grant must reject without sending PATCH')
  } finally {
    h4.cleanup()
  }
})

await check('CA2-2560 §B.4 (Case D + microsecond precision): stale older frame behind server stores note in 2 PATCHes without advancing stale canvas; strictly later frame (+1us) rereads first', async () => {
  // 1. Case D: another tab edits slide 1 (v0 -> v1) while our frame stays at v0; we edit slide 0 note!
  const hD = createNotesTurnHarness({ capabilityOn: true, initialVersion: '2027-01-01T10:00:00.000000Z' })
  try {
    await settle(10)
    const v0 = hD.frameState.version
    const vOther = '2027-01-01T10:00:00.000001Z' // strictly later by 1 microsecond!
    hD.serverDeck.slides[1].speaker_notes = 'from the other tab'
    hD.serverDeck.updated_at = vOther

    hD.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'my note')
    await hD.v2.controller.drainDeck('deck-060')
    await settle(10)

    // Saved in 2 PATCHes (1st 409 on v0, GET+compare adopts vOther, 2nd PATCH sends vOther -> 200 OK!)
    assert.equal(hD.serverDeck.slides[0].speaker_notes, 'my note', 'slide 0 note must be stored')
    assert.equal(hD.serverDeck.slides[1].speaker_notes, 'from the other tab', 'other tab slide 1 edit must be preserved')
    assert.equal(hD.patchCalls.length, 2, 'exactly 2 PATCHes')
    assert.equal(hD.patchCalls[0].expectedUpdatedAt, v0)
    assert.equal(hD.patchCalls[1].expectedUpdatedAt, vOther)

    // Frame stamp MUST NOT advance across the other tab's edit; release without version step AND suppress legacy relay!
    assert.equal(hD.frameState.version, v0, 'stale canvas version MUST stay at v0 (not jump across other tab edit)')
    assert.equal(hD.postedCommands.filter((c) => c.action === 'recordDeckVersionStep').length, 0,
      'separate legacy recordDeckVersionStep relay MUST be suppressed for older frame')
    const rels = hD.sentCommands.filter((c) => c.action === 'releaseDeckWriteTurn')
    assert.equal(rels.length, 2)
    assert.equal(rels[1].params.before, undefined, 'release for older frame must NOT pass a before version step')
    assert.equal(rels[1].params.after, undefined, 'release for older frame must NOT pass an after version step')

    // Saved indicator fades cleanly to idle
    await new Promise((r) => setTimeout(r, 2300))
    await settle(8)
    assert.equal(hD.v2.controller.getSnapshot().saveState, 'idle')
    assert.equal(hD.v2.controller.getSnapshot().hasUnsavedOrInFlightCurrentDeck, false)
  } finally {
    hD.cleanup()
  }

  // 2. Strictly later frame by ONLY 1 microsecond MUST send 055 back to read & compare (0 stale PATCHes)!
  const hLater = createNotesTurnHarness({ capabilityOn: true, initialVersion: '2027-01-01T10:00:00.000000Z' })
  try {
    await settle(10)
    const vLater = '2027-01-01T10:00:00.000001Z'
    hLater.serverDeck.updated_at = vLater
    hLater.frameState.version = vLater

    hLater.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Note after 1us frame advance')
    await hLater.v2.controller.drainDeck('deck-060')
    await settle(10)

    assert.equal(hLater.patchCalls.length, 1, 'strictly later (+1us) frame must reread first with 0 stale PATCHes')
    assert.equal(hLater.patchCalls[0].expectedUpdatedAt, vLater, 'PATCH must carry the reread vLater stamp')
    assert.equal(hLater.serverDeck.slides[0].speaker_notes, 'Note after 1us frame advance')
    // Matching base after reread -> retains normal success version step!
    assert.equal(hLater.frameState.version, hLater.serverDeck.updated_at, 'matching base must advance frame version normally')
    assert.equal(hLater.postedCommands.filter((c) => c.action === 'recordDeckVersionStep').length, 0)
  } finally {
    hLater.cleanup()
  }

  // 3. Same instant in different timezone offset (+02:00 vs Z) is NOT strictly later -> no spurious reread!
  const hSameInstant = createNotesTurnHarness({ capabilityOn: true, initialVersion: '2027-01-01T10:00:00.123456Z' })
  try {
    await settle(10)
    hSameInstant.frameState.version = '2027-01-01T12:00:00.123456+02:00'

    hSameInstant.v2.controller.editField('deck-060', 'slide_0', 'speaker_notes', 'Same instant tz note')
    await hSameInstant.v2.controller.drainDeck('deck-060')
    await settle(10)

    assert.equal(hSameInstant.patchCalls.length, 1, 'equivalent instant in different tz must NOT cause reread loop')
    assert.equal(hSameInstant.serverDeck.slides[0].speaker_notes, 'Same instant tz note')
    assert.equal(hSameInstant.postedCommands.filter((c) => c.action === 'recordDeckVersionStep').length, 0)
  } finally {
    hSameInstant.cleanup()
  }
})

await check('Studio conflict notice: dismissal does NOT release conflict; repeated unsaved errors re-raise notice with Reload confirmation', async () => {
  const h = createViewer060Harness()
  try {
    const p = h.api.handleReorderSlides(0, 2)
    await settle(4)
    h.dispatchIframeMessage({
      action: 'reorderSlides',
      requestId: h.postedMessages[0].payload.requestId,
      success: false,
      code: 'DECK_CHANGED',
      deckChanged: true,
      status: 409,
      error: 'This deck was updated (DECK_CHANGED)',
    })
    await p
    await settle(4)
    assert.ok(h.noticeStack.hook.notice, 'notice visible after 409')
    assert.equal(h.toasts[0].description, CHIEF_CONFLICT_NOTICE)

    // User clicks Dismiss -> notice hides, 0 reloads, conflict NOT released
    h.noticeStack.findPart('dismiss').props.onClick()
    h.noticeStack.root.flush()
    assert.equal(h.noticeStack.hook.notice, null, 'dismiss hides banner temporarily')
    assert.equal(h.noticeStack.reloads, 0)

    // Next edit while blocked emits saveStatusChanged { status: 'error', deckChanged: true } -> re-raises notice!
    h.noticeStack.refusedLib.reportDeckSaveRefused()
    h.noticeStack.root.flush()
    assert.ok(h.noticeStack.hook.notice, 'repeated unsaved error after dismissal must re-raise notice')
    assert.equal(h.noticeStack.reloads, 0)
  } finally {
    h.cleanup()
  }
})

// ============================================================================
// 7. REPAIR-GEMINI-C L11-18: All 12 order-independent strip permutations
// ============================================================================
console.log('7. Order-independent strip 12-permutation regression (054 / 060 / Join 3)')

await check('all 12 permutations of stripBuildGuard054Later, stripVersionCheck060Later, stripJoinStudio3 recover ecdeff44 byte-for-byte + retain unrelated line + fail on altered/doubled hunks', () => {
  const stripVersionCheck060Later = strip060Mod.stripVersionCheck060Later
  assert.equal(typeof stripVersionCheck060Later, 'function', 'stripVersionCheck060Later must be exported')

  const ecdeff44 = 'ecdeff44103504eb1c487b54081c88dfd20357c8'
  const expectedBase = execFileSync('git', ['show', `${ecdeff44}:${VERSION_CHECK_060_VIEWER}`], {
    cwd: repo,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  })
  const joinedViewer = readFile(VERSION_CHECK_060_VIEWER)
  const without055Viewer = stripNotesSaveV2055(VERSION_CHECK_060_VIEWER, stripVersionCheck060D2Idempotent(VERSION_CHECK_060_VIEWER, stripSafeRefine062Later(VERSION_CHECK_060_VIEWER, stripSafeSlideMenu063Later(VERSION_CHECK_060_VIEWER, stripTemplateGuard090Later(VERSION_CHECK_060_VIEWER, stripTemplateSurfaces091Later(VERSION_CHECK_060_VIEWER, joinedViewer))))))

  const fns = [
    ['054Later', stripBuildGuard054Later],
    ['060Later', stripVersionCheck060Later],
    ['Join3', stripJoinStudio3],
  ]
  const perms = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ]
  const inputs = [
    ['joined', joinedViewer],
    ['no055', without055Viewer],
  ]
  const sentinel = '\n// unrelated-edit-sentinel-060-r2\n'

  for (const [inputName, startText] of inputs) {
    for (const order of perms) {
      const label = `${inputName}: ${order.map((i) => fns[i][0]).join(' -> ')}`
      let out = startText
      for (const idx of order) {
        out = fns[idx][1](VERSION_CHECK_060_VIEWER, out)
      }
      assert.equal(out, expectedBase, `${label} must recover ecdeff44 byte-for-byte`)

      // Repeat with an appended unrelated line and retain it!
      let outWithSentinel = startText + sentinel
      for (const idx of order) {
        outWithSentinel = fns[idx][1](VERSION_CHECK_060_VIEWER, outWithSentinel)
      }
      assert.equal(outWithSentinel, expectedBase + sentinel, `${label} must retain unrelated line verbatim`)
    }
  }

  // Altered and doubled hunk per piece MUST still fail!
  // 1) 060 altered & doubled on stripVersionCheck060Later
  const [after060] = VERSION_CHECK_060_PAIRS[VERSION_CHECK_060_VIEWER][0]
  const mid060 = Math.max(1, Math.floor(after060.length / 2))
  const altered060 = joinedViewer.replace(after060, () => `${after060.slice(0, mid060)}/*DRIFT060*/${after060.slice(mid060)}`)
  assert.throws(() => stripVersionCheck060Later(VERSION_CHECK_060_VIEWER, altered060), '060 altered hunk must throw')
  assert.throws(() => stripVersionCheck060Later(VERSION_CHECK_060_VIEWER, `${joinedViewer}\n${after060}`), '060 doubled hunk must throw')

  // 2) 054 altered & doubled on stripBuildGuard054Later
  const [after054] = BUILD_GUARD_054_PAIRS[VERSION_CHECK_060_VIEWER][0]
  const mid054 = Math.max(1, Math.floor(after054.length / 2))
  const altered054 = joinedViewer.replace(after054, () => `${after054.slice(0, mid054)}/*DRIFT054*/${after054.slice(mid054)}`)
  assert.throws(() => stripBuildGuard054Later(VERSION_CHECK_060_VIEWER, altered054), '054 altered hunk must throw')
  assert.throws(() => stripBuildGuard054Later(VERSION_CHECK_060_VIEWER, `${joinedViewer}\n${after054}`), '054 doubled hunk must throw')

  // 3) Join3 & 055 altered & doubled hunk must fail
  assert.throws(() => stripJoinStudio3(VERSION_CHECK_060_VIEWER, altered060), 'Join3 altered 060 hunk must throw')
  assert.throws(() => stripJoinStudio3(VERSION_CHECK_060_VIEWER, `${joinedViewer}\n${after060}`), 'Join3 doubled 060 hunk must throw')
  assert.throws(() => stripJoinStudio3(VERSION_CHECK_060_VIEWER, altered054), 'Join3 altered 054 hunk must throw')
  assert.throws(() => stripJoinStudio3(VERSION_CHECK_060_VIEWER, `${joinedViewer}\n${after054}`), 'Join3 doubled 054 hunk must throw')
  const marker055 = 'const STUDIO_NOTES_SAVE_V2_ENABLED'
  assert.ok(joinedViewer.includes(marker055))
  const altered055 = joinedViewer.replace(marker055, 'const STUDIO_NOTES_SAVE_V2_ENABLED /*DRIFT055*/')
  assert.throws(() => stripVersionCheck060Later(VERSION_CHECK_060_VIEWER, altered055), '055 altered hunk must throw in stripVersionCheck060Later')
  assert.throws(() => stripJoinStudio3(VERSION_CHECK_060_VIEWER, altered055), '055 altered hunk must throw in stripJoinStudio3')
})

// ============================================================================
// 8. CA2-2564 §D.2 / REPAIR-GEMINI-C: pendingDraftRetained: true on structural success & restore
// ============================================================================
console.log('8. CA2-2564 §D.2 pendingDraftRetained: true structural & restore handling')

await check('CA2-2564 §D.2: trusted matching structural success with pendingDraftRetained: true acknowledges commit once, finishes pending control, surfaces copy/reload warning, zero reload/navigation/retry, accepts explicit confirmed reload', async () => {
  // 8a. Structural handlers in presentation-viewer.tsx (deleteSlides, duplicateSlide, reorderSlides, changeSlideLayout, slide-op via viewer)
  const structuralCases = [
    ['deleteSlides', (h) => h.api.handleConfirmDelete(), 'deleteSlides', { deleted_count: 2, remaining_slide_count: 2 }, true],
    ['duplicateSlide', (h) => h.api.handleDuplicateSlide(0), 'duplicateSlide', { new_slide_index: 1, slide_count: 5 }, true],
    ['reorderSlides', (h) => h.api.handleReorderSlides(0, 2), 'reorderSlides', {}, true],
    ['changeSlideLayout', (h) => h.api.handleChangeLayout(0, 'C2'), 'changeSlideLayout', {}, false],
    ['slideOp:deleteSlides', (h) => h.api.handleSendElementCommand('deleteSlides', { indices: [1] }), 'deleteSlides', { remaining_slide_count: 3 }, true],
  ]

  for (const [label, trigger, action, extra, hasNotesOp] of structuralCases) {
    const h = createViewer060Harness()
    const startSlide = h.currentSlide
    const p = trigger(h)
    await settle(4)
    assert.equal(h.postedMessages.length, 1, `${label}: 1 command sent`)
    const sent = h.postedMessages[0].payload

    // Untrusted origin & mismatched requestId with pendingDraftRetained: true MUST be ignored!
    h.dispatchIframeMessage(
      { action, requestId: sent.requestId, success: true, committed: true, reloadSuppressed: true, pendingDraftRetained: true, ...extra },
      { origin: 'https://evil.example', source: h.contentWindow },
    )
    h.dispatchIframeMessage(
      { action, requestId: 'wrong-req-id', success: true, committed: true, reloadSuppressed: true, pendingDraftRetained: true, ...extra },
    )
    await settle(2)
    assert.equal(h.toasts.length, 0, `${label}: untrusted/mismatched pendingDraftRetained reply must not alert`)
    assert.equal(h.noticeStack.hook.notice, null, `${label}: untrusted/mismatched pendingDraftRetained reply must not raise notice`)

    // Now deliver the trusted matching reply with pendingDraftRetained: true
    h.dispatchIframeMessage({
      action,
      requestId: sent.requestId,
      success: true,
      committed: true,
      reloadSuppressed: true,
      pendingDraftRetained: true,
      ...extra,
    })
    await p
    await settle(4)
    h.noticeStack.root.flush()

    assert.equal(h.postedMessages.length, 1, `${label}: zero duplicate retry commands`)
    assert.equal(h.currentSlide, startSlide, `${label}: must NOT navigate while draft retained`)
    assert.equal(h.iframeRefreshes, 0, `${label}: must NOT replace iframe`)
    assert.equal(h.deleteVeilCalls.length, 0, `${label}: must NOT cover canvas with auto-reload veil`)
    assert.equal(h.noticeStack.reloads, 0, `${label}: zero automatic reloads`)
    assert.equal(h.saveStatus, 'error', `${label}: retains draft protection (saveStatus=error)`)
    assert.equal(h.nativeSnapshotDirtyRef.current, true, `${label}: marks native snapshot dirty`)
    assert.equal(h.toasts.length, 1, `${label}: strictly 1 alert toast`)
    assert.equal(h.toasts[0].title, 'This deck was updated', `${label}: exact conflict alert title`)
    assert.equal(h.toasts[0].description, CHIEF_CONFLICT_NOTICE, `${label}: exact CHIEF copy/reload warning`)
    assert.ok(h.noticeStack.hook.notice, `${label}: Reload deck notice active`)
    if (label === 'deleteSlides') {
      assert.equal(h.isDeleting, false, `${label}: finishes pending delete control`)
      assert.equal(h.showDeleteDialog, false, `${label}: closes delete dialog`)
      assert.equal(h.mutationReleases, 1, `${label}: releases mutation lock`)
    } else if (label !== 'slideOp:deleteSlides') {
      assert.equal(h.mutationReleases, 1, `${label}: releases mutation lock`)
    }
    if (hasNotesOp) {
      assert.equal(h.notesV2Ops.length, 1, `${label}: 1 notesV2 structural op`)
      assert.equal(h.notesV2Ops[0].succeeded, 1, `${label}: acknowledges commit once`)
      assert.equal(h.notesV2Ops[0].failed.length, 0, `${label}: does not mark committed op failed`)
    }

    // Explicit confirmed reload after copying: first click asks confirmation, confirm executes reload!
    h.noticeStack.findPart('reload').props.onClick()
    h.noticeStack.root.flush()
    assert.equal(h.noticeStack.reloads, 0, `${label}: first Reload click asks confirmation before dropping draft`)
    h.noticeStack.findPart('reload-anyway').props.onClick()
    h.noticeStack.root.flush()
    assert.equal(h.noticeStack.reloads, 1, `${label}: explicit confirmed reload succeeds after copying`)
    h.cleanup()
  }

  // 8b. Control: ordinary structural success (no pendingDraftRetained) & 500 error stay unchanged
  {
    const hOk = createViewer060Harness()
    const pOk = hOk.api.handleConfirmDelete()
    await settle(4)
    const sent = hOk.postedMessages[0].payload
    hOk.dispatchIframeMessage({ action: 'deleteSlides', requestId: sent.requestId, success: true, deleted_count: 2, remaining_slide_count: 2 })
    await pOk
    await settle(4)
    assert.equal(hOk.deleteVeilCalls.length, 1, 'ordinary deleteSlides keeps auto-reload veil')
    assert.equal(hOk.toasts[0].title, 'Slides Deleted', 'ordinary deleteSlides keeps normal success toast')
    assert.equal(hOk.noticeStack.hook.notice, null, 'ordinary deleteSlides raises no conflict warning')
    hOk.cleanup()

    const hErr = createViewer060Harness()
    const pErr = hErr.api.handleConfirmDelete()
    await settle(4)
    const sentErr = hErr.postedMessages[0].payload
    hErr.dispatchIframeMessage({ action: 'deleteSlides', requestId: sentErr.requestId, success: false, status: 500, error: 'Server error 500' })
    await pErr
    await settle(4)
    assert.equal(hErr.toasts[0].title, 'Error', 'ordinary 500 keeps normal Error toast')
    assert.equal(hErr.noticeStack.hook.notice, null, 'ordinary 500 raises no conflict notice')
    hErr.cleanup()
  }

  // 8c. Restore path (lib/studio-version-history-v2.ts + components/version-history-panel-v2.tsx)
  {
    const noticeStack = createNoticeStack(UAT_ON_ENV)
    const vhVeilCalls = []
    const vhDeckChanges = []
    const vhWinListeners = new Set()
    const vhWindow = {
      addEventListener(type, fn) { if (type === 'message') vhWinListeners.add(fn) },
      removeEventListener(type, fn) { if (type === 'message') vhWinListeners.delete(fn) },
      document: { activeElement: null },
    }
    const vhLoader = createModuleLoader({
      root: repo,
      globals: {
        window: vhWindow,
        document: vhWindow.document,
        process: { env: { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true' } },
        console: { log() {}, warn() {}, error() {} },
        setTimeout: (fn, ms) => { const id = setTimeout(fn, ms); id.unref?.(); return id },
        clearTimeout,
        URL,
      },
      stubs: {
        react: React,
        'lucide-react': new Proxy({}, { get: (_t, name) => (props) => React.createElement('svg', { 'data-icon': String(name), ...props }) }),
        '@/lib/utils': { cn: (...p) => p.filter(Boolean).join(' ') },
        '@/lib/studio-deck-changed-notice': { reportDeckChange: (k) => vhDeckChanges.push(k) },
        '@/lib/studio-slide-delete-refresh': {
          STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED: true,
          studioSlideDeleteRefresh: { acknowledged: (arg) => { vhVeilCalls.push(arg); return true } },
        },
      },
    })
    const vhLib = vhLoader.load('lib/studio-version-history-v2.ts')
    const { VersionHistoryPanelV2 } = vhLoader.load('components/version-history-panel-v2.tsx')

    // Direct lib contract: restoreResultFromAck + restoreVersionSafely propagate pendingDraftRetained: true
    const ackOut = await vhLib.restoreResultFromAck(Promise.resolve({ success: true, committed: true, reloadSuppressed: true, pendingDraftRetained: true }))
    assert.equal(ackOut.ok, true, 'restoreResultFromAck returns ok: true')
    assert.equal(ackOut.pendingDraftRetained, true, 'restoreResultFromAck preserves pendingDraftRetained: true')

    const safeOut = await vhLib.restoreVersionSafely({
      versionId: 'v_1',
      saveCurrent: async () => ({ ok: true }),
      sendRestore: async () => ackOut,
    })
    assert.equal(safeOut.ok, true)
    assert.equal(safeOut.pendingDraftRetained, true, 'restoreVersionSafely propagates pendingDraftRetained: true')

    // Subscribe viewer conflict bridge to onRestoreDraftRetained
    assert.equal(typeof vhLib.onRestoreDraftRetained, 'function', 'lib/studio-version-history-v2.ts exports onRestoreDraftRetained')
    let viewerBridgeFired = 0
    const unsubBridge = vhLib.onRestoreDraftRetained(() => {
      viewerBridgeFired += 1
      noticeStack.noticeLib.reportViewerDeckState({ presentationId: 'deck-060', slideCount: 4, unsaved: true })
      noticeStack.refusedLib.reportDeckSaveRefused()
      noticeStack.root.flush()
    })

    // Mounted real VersionHistoryPanelV2: restore -> Layout replies success + pendingDraftRetained: true
    const posted = []
    const iframeListeners = new Set()
    const contentWindow = {
      postMessage(msg, targetOrigin) {
        posted.push({ msg, targetOrigin })
        if (msg.action === 'getVersionHistory') {
          queueMicrotask(() => {
            const ev = {
              origin: VIEWER_ORIGIN,
              source: contentWindow,
              data: {
                action: 'getVersionHistory',
                requestId: msg.requestId,
                success: true,
                currentVersionId: 'v_2',
                versions: [
                  { version_id: 'v_2', created_at: '2027-01-02T07:00:00Z', created_by: 'user', change_summary: 'Latest' },
                  { version_id: 'v_1', created_at: '2027-01-02T06:00:00Z', created_by: 'user', change_summary: 'Older' },
                ],
              },
            }
            for (const fn of Array.from(vhWinListeners)) fn(ev)
          })
        } else if (msg.action === 'forceSave') {
          queueMicrotask(() => {
            for (const fn of Array.from(vhWinListeners)) {
              fn({ origin: VIEWER_ORIGIN, source: contentWindow, data: { action: 'forceSave', requestId: msg.requestId, success: true } })
              fn({ origin: VIEWER_ORIGIN, source: contentWindow, data: { type: 'saveStatusChanged', status: 'saved', hasPendingChanges: false } })
            }
          })
        } else if (msg.action === 'restoreVersion') {
          queueMicrotask(() => {
            for (const fn of Array.from(vhWinListeners)) {
              fn({
                origin: VIEWER_ORIGIN,
                source: contentWindow,
                data: {
                  action: 'restoreVersion',
                  requestId: msg.requestId,
                  success: true,
                  committed: true,
                  reloadSuppressed: true,
                  pendingDraftRetained: true,
                },
              })
            }
          })
        }
      },
    }
    const iframe = {
      src: `${VIEWER_ORIGIN}/p/deck-060`,
      contentWindow,
      addEventListener(_t, fn) { iframeListeners.add(fn) },
      removeEventListener(_t, fn) { iframeListeners.delete(fn) },
      getAttribute(a) { return a === 'src' ? this.src : null },
    }
    const root = new Root()
    root.setElement(React.createElement(VersionHistoryPanelV2, {
      isOpen: true,
      onClose: () => {},
      iframeRef: { current: iframe },
      viewerOrigin: VIEWER_ORIGIN,
      deckKey: `${VIEWER_ORIGIN}/p/deck-060`,
      studio: true,
    }))
    root.flush()
    await settle(6)
    root.flush()

    // Click Restore on v_1 then confirm
    const restoreBtn = hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).includes('Restore'))
    assert.ok(restoreBtn, 'restore path: Restore button rendered for older version')
    restoreBtn.props.onClick()
    root.flush()
    const confirmBtn = hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore this version')
    assert.ok(confirmBtn, 'restore path: confirmation button rendered')
    confirmBtn.props.onClick()
    await settle(10)
    root.flush()

    const restoreMsgs = posted.filter((p) => p.msg.action === 'restoreVersion')
    assert.equal(restoreMsgs.length, 1, 'restore path: strictly 1 restoreVersion sent (no retry)')
    assert.equal(vhDeckChanges.length, 1, 'restore path: commit acknowledged once')
    assert.equal(vhVeilCalls.length, 0, 'restore path: zero auto-reload veil on pendingDraftRetained')
    assert.equal(viewerBridgeFired, 1, 'restore path: viewer copy/reload warning triggered once')
    assert.equal(noticeStack.reloads, 0, 'restore path: zero automatic reloads')
    assert.match(textOf(root.tree), /Another change updated this deck\. Your last change isn't saved yet\. Copy your text, then reload the deck\./, 'restore path: panel surfaces exact copy/reload warning')
    assert.doesNotMatch(textOf(root.tree), /reloading onto it/i, 'restore path: does not claim auto-reloading')
    assert.ok(noticeStack.hook.notice, 'restore path: Reload deck banner active')
    noticeStack.findPart('reload').props.onClick()
    noticeStack.root.flush()
    assert.equal(noticeStack.reloads, 0, 'restore path: Reload deck asks confirmation first')
    noticeStack.findPart('reload-anyway').props.onClick()
    noticeStack.root.flush()
    assert.equal(noticeStack.reloads, 1, 'restore path: explicit confirmed reload works after copying')

    unsubBridge()
    root.unmount()
    noticeStack.cleanup()
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
