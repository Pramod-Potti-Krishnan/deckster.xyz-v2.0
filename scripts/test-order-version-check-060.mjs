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
import {
  VERSION_CHECK_060_BASE_COMMIT,
  VERSION_CHECK_060_FILES,
  VERSION_CHECK_060_PAIRS,
  VERSION_CHECK_060_VIEWER,
  stripVersionCheck060,
} from './studio-060-version-check-strip.mjs'
import { stripNotesSave055 } from './studio-055-notes-save-strip.mjs'
import { stripBuildGuard054 } from './studio-054-build-guard-strip.mjs'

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
  const resolveOrderDecl = `const resolveLastVerifiedNotesOrder = ${findVarDecl(ast, 'resolveLastVerifiedNotesOrder').initializer.arguments[0].getText(ast)}`
  const restoreOrderDecl = `const restoreNotesOrderAfterRejectedMove = ${findVarDecl(ast, 'restoreNotesOrderAfterRejectedMove').initializer.arguments[0].getText(ast)}`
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
    setSlidesModifiedByCrud() {},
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
    notesVersionPresentationIdRef: { current: 'deck-060' },
    notesOrderRevisionRef: { current: 0 },
    notesFrameScopeRef: { current: `${VIEWER_ORIGIN}/p/deck-060#0` },
    notesLastVerifiedOrderRef: { current: null },
    notesConfirmedOrderRevisionRef: { current: null },
    notesHasUnresolvedIndexRef: { current: false },
    notesOrderStateRef: { current: null },
    setNotesOrderState(next) {
      sandbox.notesOrderStateRef.current = typeof next === 'function' ? next(sandbox.notesOrderStateRef.current) : next
    },
  }

  const code = `
    ${createReqIdFn}
    ${sendCommandFn}
    ${actionsDecl}
    ${isReplyFn}
    ${isErrFn}
    ${toastConst}
    ${surfaceDecl}
    ${resolveOrderDecl}
    ${restoreOrderDecl}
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

  // Conflict toast shown (not generic error toast)
  assert.equal(h.toasts.length, 1)
  assert.equal(h.toasts[0].title, 'This deck was updated')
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
console.log('3. CA2-2427 UAT-parity & 054/055 coexistence')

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

  // Piece 054 & 055 invariants stay present in components/presentation-viewer.tsx
  const viewerSrc = readFile(VERSION_CHECK_060_VIEWER)
  assert.ok(viewerSrc.includes('isBuildMutatingRef.current'), 'Piece 054 isBuildMutatingRef preserved')
  assert.ok(viewerSrc.includes('handleNotesDeckVersionStep'), 'Piece 055 notes version relay preserved')
  assert.ok(viewerSrc.includes('syncBeforeUnloadBinding'), 'Piece 055 beforeunload preserved')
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
    "      if (isDeckChangedError(error)) {\n        if (isOrderScopeCurrent()) {\n          // Rejected move: keep the original mapping (never dropping unconfirmed/mismatched state to idle).\n          setNotesOrderState(restoreNotesOrderAfterRejectedMove(\n            prevOrderState,\n            prevOrder,\n            deckIdAtStart,\n            frameScopeAtStart,\n            selectedSlideIdBeforeMove,\n            orderRevision,\n          ))\n        }\n        surfaceDeckCommandConflict(true)\n        return\n      }\n",
    '',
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

await check('stripVersionCheck060 peels 060 cleanly and composes with 055 + 054 to recover ecdeff44 byte-for-byte', () => {
  const repaired054 = '2315f0985648c11afe7dbbabaa06e1fee29fb884'
  for (const rel of VERSION_CHECK_060_FILES) {
    const baseAfter055 = execFileSync('git', ['show', `${repaired054}:${rel}`], {
      cwd: repo,
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    })
    const peeled = stripVersionCheck060(rel, readFile(rel))
    assert.equal(stripNotesSave055(rel, peeled), baseAfter055, `${rel} peeled of 060+055 must recover ${repaired054.slice(0, 8)} byte-for-byte`)
    const edited = `${readFile(rel)}\n// unrelated-edit-sentinel\n`
    assert.notEqual(stripVersionCheck060(rel, edited), peeled)
    assert.ok(stripVersionCheck060(rel, edited).endsWith('\n// unrelated-edit-sentinel\n'))
    assert.throws(() => stripVersionCheck060(rel, peeled), { code: 'ERR_ASSERTION' })
  }
  assert.equal(stripVersionCheck060('lib/unrelated.ts', 'hello'), 'hello')

  const ecdeff44 = 'ecdeff44103504eb1c487b54081c88dfd20357c8'
  const baseViewer = execFileSync('git', ['show', `${ecdeff44}:${VERSION_CHECK_060_VIEWER}`], {
    cwd: repo,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  })
  const composed = stripBuildGuard054(
    VERSION_CHECK_060_VIEWER,
    stripNotesSave055(
      VERSION_CHECK_060_VIEWER,
      stripVersionCheck060(VERSION_CHECK_060_VIEWER, readFile(VERSION_CHECK_060_VIEWER)),
    ),
  )
  assert.equal(composed, baseViewer, 'stripBuildGuard054(stripNotesSave055(stripVersionCheck060(viewer))) must recover ecdeff44')
})

await check('every hunk in VERSION_CHECK_060_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {
  for (const [rel, pairs] of Object.entries(VERSION_CHECK_060_PAIRS)) {
    const current = readFile(rel)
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
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
