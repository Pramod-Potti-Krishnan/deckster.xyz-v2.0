// Piece 009: Studio shell Escape + editModeChanged bridge verification.
// Drives the REAL components/presentation-viewer.tsx (AST-extracted handlers +
// real lib/layout-viewer-messaging.ts + real lib/studio-canvas-shortcuts.ts).
// Proofs: escape_persists, escape_pending, digits_are_text.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const read = (rel) => fs.readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')
const viewerSource = read('components/presentation-viewer.tsx')
const ast = ts.createSourceFile('presentation-viewer.tsx', viewerSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
assert.equal(ast.parseDiagnostics.length, 0, 'presentation-viewer.tsx parses cleanly')

function findNode(node, predicate) {
  if (predicate(node)) return node
  let found
  ts.forEachChild(node, (child) => { if (!found) found = findNode(child, predicate) })
  return found
}

function compileAndEval(code, context) {
  const out = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  return vm.runInNewContext(out.outputText, context)
}

function loadPure(rel, context) {
  const mod = { exports: {} }
  compileAndEval(read(rel), { ...context, module: mod, exports: mod.exports })
  return mod.exports
}

const toggleCallbackNode = findNode(
  ast,
  (n) => ts.isVariableDeclaration(n) && n.name.getText(ast) === 'handleToggleEditModeButton',
)
const keydownEffectNode = findNode(
  ast,
  (n) => ts.isCallExpression(n)
    && n.expression.getText(ast) === 'useEffect'
    && n.arguments[0]?.getText(ast).includes("window.addEventListener('keydown', handleKeyDown)"),
)
const editModeChangedEffectNode = findNode(
  ast,
  (n) => ts.isCallExpression(n)
    && n.expression.getText(ast) === 'useEffect'
    && n.arguments[0]?.getText(ast).includes("event.data?.type !== 'editModeChanged'"),
)
const sendCommandNode = findNode(
  ast,
  (n) => ts.isFunctionDeclaration(n) && n.name?.text === 'sendCommand',
)
const createReqIdNode = findNode(
  ast,
  (n) => ts.isFunctionDeclaration(n) && n.name?.text === 'createViewerRequestId',
)

assert.ok(toggleCallbackNode, 'handleToggleEditModeButton found')
assert.ok(keydownEffectNode, 'keydown effect found')
assert.ok(editModeChangedEffectNode, 'editModeChanged effect found')
assert.ok(sendCommandNode && createReqIdNode, 'sendCommand bridge helpers found')

class MockElement {
  constructor({ tagName = 'DIV', attrs = {}, hidden = false, display = '' } = {}) {
    this.tagName = tagName
    this.attrs = { ...attrs }
    this.hidden = hidden
    this.style = { display, visibility: '' }
    this.classList = { contains: () => false }
  }
  hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) }
  getAttribute(name) { return this.attrs[name] ?? null }
  closest() { return null }
}
class MockInput extends MockElement {}
class MockTextArea extends MockElement {}

function createStudioHarness({ studioShell = true, initialEditing = false } = {}) {
  const VIEWER_ORIGIN = 'https://layout.example'
  const listeners = { keydown: new Set(), message: new Set() }
  const events = []
  const commands = []
  const openDialogs = []
  let reqSeq = 0

  const iframeWindow = {
    postMessage(message, targetOrigin) {
      const cmd = { message, targetOrigin }
      commands.push(cmd)
      events.push(['command', message.action])
      if (state.autoReply) {
        const reply = state.autoReply(message)
        if (reply) {
          queueMicrotask(() => dispatchMessage({
            source: iframeWindow,
            origin: VIEWER_ORIGIN,
            data: { action: message.action, requestId: message.requestId, ...reply },
          }))
        }
      }
    },
  }

  const iframe = { src: `${VIEWER_ORIGIN}/p/deck-009`, contentWindow: iframeWindow }

  const state = {
    isEditMode: initialEditing,
    railToggles: 0,
    autoReply: null,
    fullscreenElement: null,
    isFullscreen: false,
    hasOpenEscapeDialog: false,
    canvasCovered: false,
  }

  const ctx = {
    URL,
    Promise,
    Array,
    Boolean,
    console: { log() {}, warn() {}, error() {} },
    crypto: { randomUUID: () => `req-${++reqSeq}` },
    Element: MockElement,
    HTMLElement: MockElement,
    HTMLInputElement: MockInput,
    HTMLTextAreaElement: MockTextArea,
    VIEWER_ORIGIN,
    LAYOUT_URL_CONFIG_ERROR: null,
    studioShell,
    isGenerating: false,
    isBuildMutatingRef: { current: false },
    get isEditMode() { return state.isEditMode },
    setIsEditMode(val) {
      state.isEditMode = typeof val === 'function' ? val(state.isEditMode) : val
      events.push(['state', state.isEditMode])
    },
    onEditModeChange(val) {
      events.push(['callback', val])
    },
    onEditModeChangeRef: {
      get current() { return ctx.onEditModeChange },
    },
    iframeRef: { current: iframe },
    presentFrameRef: { current: null },
    presentViewOnlyActiveRef: { current: false },
    get isFullscreenRef() { return { current: state.isFullscreen } },
    get hasOpenEscapeDialogRef() { return { current: state.hasOpenEscapeDialog } },
    beginStudioViewerInteraction() {
      return { iframe: ctx.iframeRef.current, isCurrent: () => true }
    },
    handleToggleOverview() {
      state.railToggles += 1
      events.push(['rail-toggle'])
    },
    handleNextSlide() { events.push(['next']) },
    handlePrevSlide() { events.push(['prev']) },
    handleForceSave() { events.push(['force-save']) },
    handleToggleGrid() { events.push(['grid']) },
    handleToggleBorders() { events.push(['borders']) },
    postCommand() {},
    presentNavigationCommand: () => null,
    getLayoutServiceUrl: () => VIEWER_ORIGIN,
    isSlideComposerTraceEnabled: () => false,
    isMatchingSlideComposeCommandResponse: () => false,
    scTrace() {},
    reportLayoutCommandAck() {},
    debugLog() {},
    setTimeout,
    clearTimeout,
    document: {
      get fullscreenElement() { return state.fullscreenElement },
      querySelector(sel) {
        if (sel.includes('data-studio-canvas-covered') && state.canvasCovered) return new MockElement()
        if (sel.includes('data-state="open"') && openDialogs.length > 0) return openDialogs[0]
        return null
      },
      querySelectorAll(sel) {
        if (sel.includes('[role="dialog"]')) return [...openDialogs]
        return []
      },
    },
    window: {
      addEventListener(type, fn) { listeners[type]?.add(fn) },
      removeEventListener(type, fn) { listeners[type]?.delete(fn) },
    },
  }

  Object.assign(
    ctx,
    loadPure('lib/layout-viewer-messaging.ts', ctx),
    loadPure('lib/studio-canvas-shortcuts.ts', ctx),
  )

  compileAndEval(`${createReqIdNode.getText(ast)}\n${sendCommandNode.getText(ast)}`, ctx)
  ctx.handleToggleEditModeButton = compileAndEval(
    `(${toggleCallbackNode.initializer.arguments[0].getText(ast)})`,
    ctx,
  )

  const toggleCalls = []
  const origToggle = ctx.handleToggleEditModeButton
  ctx.handleToggleEditModeButton = async (...args) => {
    toggleCalls.push(args)
    return origToggle(...args)
  }

  const cleanupKeydown = compileAndEval(`(${keydownEffectNode.arguments[0].getText(ast)})()`, ctx)
  const cleanupEditMode = compileAndEval(`(${editModeChangedEffectNode.arguments[0].getText(ast)})()`, ctx)

  function dispatchMessage(event) {
    for (const fn of [...listeners.message]) fn(event)
  }

  function dispatchKeydown(key, opts = {}) {
    const ev = {
      key,
      keyCode: opts.keyCode ?? (key === 'Escape' ? 27 : 0),
      isComposing: Boolean(opts.isComposing),
      ctrlKey: Boolean(opts.ctrlKey),
      metaKey: Boolean(opts.metaKey),
      altKey: Boolean(opts.altKey),
      defaultPrevented: Boolean(opts.defaultPrevented),
      target: opts.target || new MockElement(),
      preventDefault() { this.defaultPrevented = true },
    }
    for (const fn of [...listeners.keydown]) fn(ev)
    return ev
  }

  return {
    ctx,
    state,
    iframe,
    iframeWindow,
    VIEWER_ORIGIN,
    events,
    commands,
    toggleCalls,
    openDialogs,
    dispatchMessage,
    dispatchKeydown,
    cleanup() { cleanupKeydown?.(); cleanupEditMode?.() },
  }
}

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) await new Promise((r) => setImmediate(r))
}

// ============================================================================
// PROOF 1: escape_persists (trusted editModeChanged + shell Escape -> handleToggleEditModeButton(false), no rail toggle)
// ============================================================================
async function escape_persists() {
  for (const studioShell of [true, false]) {
    const h = createStudioHarness({ studioShell, initialEditing: false })

    // Reject untrusted origin and inactive/other window
    h.dispatchMessage({ source: h.iframeWindow, origin: 'https://evil.example', data: { type: 'editModeChanged', isEditing: true } })
    h.dispatchMessage({ source: { other: true }, origin: h.VIEWER_ORIGIN, data: { type: 'editModeChanged', isEditing: true } })
    assert.equal(h.state.isEditMode, false, `shell=${studioShell}: untrusted editModeChanged ignored`)
    assert.deepEqual(h.events, [])

    // Accept editModeChanged from active iframe + expected origin, updating state + onEditModeChange together
    h.dispatchMessage({ source: h.iframeWindow, origin: h.VIEWER_ORIGIN, data: { type: 'editModeChanged', isEditing: true } })
    assert.equal(h.state.isEditMode, true, `shell=${studioShell}: active frame editModeChanged enters editing`)
    assert.deepEqual(h.events, [['state', true], ['callback', true]])

    // Viewer completes Escape save and emits editModeChanged(false) -> badge clears, rail untouched
    h.events.length = 0
    h.dispatchMessage({ source: h.iframeWindow, origin: h.VIEWER_ORIGIN, data: { type: 'editModeChanged', isEditing: false } })
    assert.equal(h.state.isEditMode, false)
    assert.deepEqual(h.events, [['state', false], ['callback', false]])
    assert.equal(h.state.railToggles, 0)

    // Viewing mode shell Escape NEVER toggles thumbnail rail
    const viewEsc = h.dispatchKeydown('Escape')
    assert.equal(viewEsc.defaultPrevented, false, `shell=${studioShell}: Escape in view mode does not toggle rail`)
    assert.equal(h.state.railToggles, 0)
    assert.equal(h.toggleCalls.length, 0)

    // Editing mode shell Escape ignores composition, open dialogs, and fullscreen exit
    h.state.isEditMode = true
    assert.equal(h.dispatchKeydown('Escape', { isComposing: true }).defaultPrevented, false)
    assert.equal(h.dispatchKeydown('Escape', { keyCode: 229 }).defaultPrevented, false)
    h.state.hasOpenEscapeDialog = true
    assert.equal(h.dispatchKeydown('Escape').defaultPrevented, false)
    h.state.hasOpenEscapeDialog = false
    h.openDialogs.push(new MockElement({ attrs: { role: 'dialog', 'data-state': 'open' } }))
    assert.equal(h.dispatchKeydown('Escape').defaultPrevented, false)
    h.openDialogs.length = 0
    h.state.isFullscreen = true
    assert.equal(h.dispatchKeydown('Escape').defaultPrevented, false)
    h.state.isFullscreen = false
    h.state.fullscreenElement = new MockElement()
    assert.equal(h.dispatchKeydown('Escape').defaultPrevented, false)
    h.state.fullscreenElement = null
    assert.equal(h.toggleCalls.length, 0, `shell=${studioShell}: guarded Escape never exits`)
    assert.equal(h.state.railToggles, 0)

    // Editing mode shell Escape calls handleToggleEditModeButton(false) and keeps rail still
    let nativeEditing = true
    h.state.autoReply = (msg) => {
      if (msg.action === 'isEditModeActive') return { success: true, isEditing: nativeEditing }
      if (msg.action === 'exitEditMode') { nativeEditing = false; return { success: true, isEditing: false } }
      return { success: true }
    }
    const editEsc = h.dispatchKeydown('Escape')
    assert.equal(editEsc.defaultPrevented, true, `shell=${studioShell}: shell Escape while editing is handled`)
    await flush()
    assert.deepEqual(h.toggleCalls, [[false]], `shell=${studioShell}: shell Escape calls handleToggleEditModeButton(false)`)
    assert.equal(h.state.isEditMode, false, `shell=${studioShell}: badge clears after confirmed exit`)
    assert.equal(h.state.railToggles, 0, `shell=${studioShell}: rail never toggles on Escape`)

    h.cleanup()
  }
}

// ============================================================================
// PROOF 2: escape_pending (pending save waits; failed save keeps badge)
// ============================================================================
async function escape_pending() {
  for (const studioShell of [true, false]) {
    const h = createStudioHarness({ studioShell, initialEditing: true })
    let releaseExit = null
    let nativeEditing = true
    let saveShouldFail = true

    h.state.autoReply = (msg) => {
      if (msg.action === 'isEditModeActive') return { success: true, isEditing: nativeEditing }
      if (msg.action === 'exitEditMode') {
        releaseExit = () => {
          if (!saveShouldFail) nativeEditing = false
          h.dispatchMessage({
            source: h.iframeWindow,
            origin: h.VIEWER_ORIGIN,
            data: { action: 'exitEditMode', requestId: msg.requestId, success: true, isEditing: nativeEditing },
          })
        }
        return null // hold ack until save settles
      }
      return { success: true }
    }

    h.dispatchKeydown('Escape')
    await flush()
    assert.ok(releaseExit, `shell=${studioShell}: exitEditMode dispatched and pending`)
    assert.equal(h.state.isEditMode, true, `shell=${studioShell}: badge stays while save is pending`)

    // Failed save: viewer resolves with actual isEditing: true -> Studio keeps badge!
    releaseExit()
    await flush()
    assert.equal(h.state.isEditMode, true, `shell=${studioShell}: failed save keeps editing badge`)
    assert.equal(h.events.filter(([k]) => k === 'callback').at(-1)?.[1], true)

    // Retry succeeds -> badge clears!
    saveShouldFail = false
    releaseExit = null
    h.dispatchKeydown('Escape')
    await flush()
    assert.ok(releaseExit)
    releaseExit()
    await flush()
    assert.equal(h.state.isEditMode, false, `shell=${studioShell}: successful retry clears badge`)
    assert.equal(h.events.filter(([k]) => k === 'callback').at(-1)?.[1], false)
    assert.equal(h.state.railToggles, 0)

    h.cleanup()
  }
}

// ============================================================================
// PROOF 3: digits_are_text (digit keys 1 and 2 are never hijacked in Studio shell)
// ============================================================================
async function digits_are_text() {
  for (const studioShell of [true, false]) {
    const h = createStudioHarness({ studioShell, initialEditing: true })
    const e1 = h.dispatchKeydown('1')
    const e2 = h.dispatchKeydown('2')
    assert.equal(e1.defaultPrevented, false)
    assert.equal(e2.defaultPrevented, false)
    assert.equal(h.commands.length, 0)
    assert.equal(h.state.railToggles, 0)
    assert.equal(h.state.isEditMode, true)
    h.cleanup()
  }
}

await escape_persists()
console.log('PASS escape_persists (studioShell true & false)')
await escape_pending()
console.log('PASS escape_pending (studioShell true & false)')
await digits_are_text()
console.log('PASS digits_are_text (studioShell true & false)')
console.log('test-edit-exit-009.mjs: 3/3 suites passed')
