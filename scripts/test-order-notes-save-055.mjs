// Piece 055 (E03-2, E03-5): Save notes and canvas edits in the same tab — Studio 100% offline proof suite.
// Drives the REAL lib/layout-service-client.ts, REAL components/slide-notes-panel.tsx (mounted in mini-react),
// and REAL AST-extracted relay + beforeunload logic from components/presentation-viewer.tsx.
// Zero Chrome, zero Playwright, zero next build, zero live network calls.
//
// Proves:
//   1. lib/layout-service-client.ts: normal PATCH omits keepalive; keepalive PATCH <60 KB attaches keepalive:true;
//      >=60 KB keepalive rejected before fetch (0 fetches); unacknowledged responses (non-JSON, ok:false, HTTP error,
//      network failure) NEVER report success; baseUrl string backwards compatibility intact.
//   2. notesThenCanvas:
//      - Mounted SlideNotesPanel captures exact (deckId, before, after) on initial save and relays via
//        PresentationViewer.handleNotesDeckVersionStep through trusted command bridge ('recordDeckVersionStep')
//        to current edit frame at exact VIEWER_ORIGIN.
//      - 409 after same-tab canvas edit (server script/notes/references still equal initial values): refetches,
//        retries ONCE with fresh updated_at, succeeds, and emits the EXACT retry pair (before=freshUpdatedAt,
//        after=result.updatedAt) — NOT the stale pre-409 timestamp!
//      - Reload preserves both canvas edit and notes edit; consecutive edits update baseline cleanly.
//      - Second 409 after the 1 safe retry stops immediately (strictly 1 retry, never loops), retains draft,
//        enters 'conflict' state, toasts user, and keeps beforeunload armed.
//   3. foreignStepRejected:
//      - Foreign-tab notes conflict (server notes/script/references changed, or target slide deleted):
//        0 retries! Never overwrites foreign-tab edit, retains local draft in textarea, enters 'conflict' state,
//        shows conflict toast telling user to resolve conflict, keeps dirty/beforeunload armed, and 0 timer retries.
//      - PresentationViewer.handleNotesDeckVersionStep rejects wrong deckId, empty fields, no-op before===after,
//        and missing iframe (0 postMessages).
//   4. dirtyUnload:
//      - PresentationViewer binds beforeunload ONLY while either saver (notes OR canvas) is dirty or in flight,
//        unbinds when both settle clean, ignores untrusted saveStatusChanged origins/sources, handles large
//        dirty canvas slides (status='unsaved'/hasPendingChanges=true), keeps bound when one saver cleans while
//        the other is still dirty/in-flight, and cleans up on unmount.
//      - SlideNotesPanel visibilitychange -> hidden flushes notes immediately via keepalive for a SINGLE ready,
//        idle PATCH under 60 KB (cancelling 800 ms debounce), NEVER reports 'saved' or clears dirty before ack,
//        clears dirty & emits version pair ONLY after server ack, and preserves edits typed during keepalive flight.
//      - Hidden keepalive skipped (0 fetches, never falsely acked, beforeunload stays bound) for >=60 KB body,
//        multi-slide dirty backlog, already-saving saver, conflicted saver, or missing updatedAt baseline.
//      - Unacknowledged keepalive failure keeps pending dirty, never reports 'saved', keeps beforeunload bound.
//   5. Negative-control mutants (4 load-bearing guards proven caught RED).
//   6. studio-055-notes-save-strip.mjs: exact byte-for-byte recovery of 86f7e097 across all 3 Studio product
//      files, composition with stripBuildGuard054 recovering ecdeff44 for presentation-viewer.tsx, and
//      0-match drift / 2-match duplicate ERR_ASSERTION across every hunk.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import React from 'react'
import { Root, hostNodes, textOf } from './studio-chat-harness/mini-react.mjs'
import { createModuleLoader } from './studio-chat-harness/module-loader.mjs'
const lucideIcons = new Proxy({}, {
  get: (_target, name) => (props) => React.createElement('span', { 'data-icon': String(name), ...props }),
})
import {
  NOTES_SAVE_055_BASE_COMMIT,
  NOTES_SAVE_055_CLIENT,
  NOTES_SAVE_055_FILES,
  NOTES_SAVE_055_PAIRS,
  NOTES_SAVE_055_PANEL,
  NOTES_SAVE_055_VIEWER,
  stripNotesSave055,
} from './studio-055-notes-save-strip.mjs'
import { stripBuildGuard054 } from './studio-054-build-guard-strip.mjs'
import { stripVersionCheck060 } from './studio-060-version-check-strip.mjs'
import { strip020OwnerChain } from './studio-020-owner-chain-strip.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const readFile = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8')

// Strict loopback-only host guard: blocks all DNS lookups and all non-loopback
// sockets/fetches, while permitting our local 127.0.0.1 HTTP Layout stub server.
const hostFetch = globalThis.fetch.bind(globalThis)
function installLoopbackOnlyNetworkGuard() {
  const isLoopback = (h) => h === '127.0.0.1' || h === '::1'
  const saved = {
    connect: net.Socket.prototype.connect,
    lookup: dns.lookup,
    fetch: globalThis.fetch,
  }
  net.Socket.prototype.connect = function guardedConnect(...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0]
    const host = (first && typeof first === 'object')
      ? (first.host ?? first.hostname ?? first.localAddress)
      : (typeof args[1] === 'string' ? args[1] : undefined)
    if (!isLoopback(host)) {
      throw new Error(`055 harness: non-loopback net.Socket.connect blocked (${String(host)})`)
    }
    return saved.connect.apply(this, args)
  }
  dns.lookup = function guardedLookup(hostname, ...rest) {
    if (!isLoopback(hostname)) {
      throw new Error(`055 harness: dns.lookup blocked (${String(hostname)})`)
    }
    return saved.lookup.call(this, hostname, ...rest)
  }
  globalThis.fetch = function guardedFetch(input, init) {
    const urlStr = typeof input === 'string' ? input : (input instanceof URL ? input.href : String(input?.url ?? input))
    const parsed = new URL(urlStr)
    if (!isLoopback(parsed.hostname)) {
      throw new Error(`055 harness: non-loopback fetch blocked (${urlStr})`)
    }
    return saved.fetch.call(this, input, init)
  }
  return () => {
    net.Socket.prototype.connect = saved.connect
    dns.lookup = saved.lookup
    globalThis.fetch = saved.fetch
  }
}
const releaseNetwork = installLoopbackOnlyNetworkGuard()

// ============================================================================
// Real local loopback HTTP Layout stub server (127.0.0.1:0)
// Mirrors layout/server.py GET /api/presentations/:id and
// PATCH /api/presentations/:id/slides/:slide_id/narration (404 before 409!).
// ============================================================================
async function startLocalLayoutServer({
  presentationId = 'deck-http-055',
  initialUpdatedAt = '2027-01-01T14:00:00.000Z',
  slides = [
    { slide_id: 'slide_a0', script: 'Script A', speaker_notes: 'Note A', references: ['Ref A1'] },
    { slide_id: 'slide_b1', script: 'Script B', speaker_notes: 'Note B', references: ['Ref B1'] },
    { slide_id: 'slide_c2', script: 'Script C', speaker_notes: 'Note C', references: ['Ref C1'] },
  ],
  onRequest = null,
} = {}) {
  let versionSeq = 0
  const nextVersion = () => {
    versionSeq += 1
    return `2027-01-01T14:00:${String(versionSeq).padStart(2, '0')}.000Z`
  }
  const decks = new Map([
    [
      presentationId,
      {
        id: presentationId,
        updated_at: initialUpdatedAt,
        slides: JSON.parse(JSON.stringify(slides)),
      },
    ],
  ])
  const requests = []

  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const rawBody = Buffer.concat(chunks).toString('utf8')
    let body = null
    if (rawBody) {
      try { body = JSON.parse(rawBody) } catch { body = null }
    }
    const entry = {
      method: req.method || 'GET',
      url: req.url || '/',
      body,
      rawBody,
    }
    requests.push(entry)

    if (onRequest) {
      const handled = await onRequest({ req, res, entry, decks, nextVersion })
      if (handled) return
    }

    const getMatch = entry.url.match(/^\/api\/presentations\/([^/?]+)$/)
    if (entry.method === 'GET' && getMatch) {
      const deck = decks.get(decodeURIComponent(getMatch[1]))
      if (!deck) {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Presentation not found' }))
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(deck))
      return
    }

    const patchMatch = entry.url.match(/^\/api\/presentations\/([^/]+)\/slides\/([^/]+)\/narration$/)
    if (entry.method === 'PATCH' && patchMatch) {
      const deck = decks.get(decodeURIComponent(patchMatch[1]))
      const slideId = decodeURIComponent(patchMatch[2])
      if (!deck) {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Presentation not found' }))
        return
      }
      // Mirrors real layout/server.py: look up slide_id BEFORE checking expected_updated_at!
      const slide = deck.slides.find((s) => s.slide_id === slideId)
      if (!slide) {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Slide not found' }))
        return
      }
      if (body?.expected_updated_at !== deck.updated_at) {
        res.writeHead(409, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({
          detail: 'Presentation changed since read',
          current_updated_at: deck.updated_at,
        }))
        return
      }
      if ('script' in body) slide.script = body.script
      if ('speaker_notes' in body) slide.speaker_notes = body.speaker_notes
      if ('references' in body) slide.references = body.references
      const after = nextVersion()
      deck.updated_at = after
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, slide_id: slideId, updated_at: after }))
      return
    }

    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ detail: 'Not found' }))
  })

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  const baseUrl = `http://127.0.0.1:${addr.port}`

  return {
    baseUrl,
    decks,
    deck: decks.get(presentationId),
    nextVersion,
    requests,
    patches: () => requests.filter((r) => r.method === 'PATCH'),
    gets: () => requests.filter((r) => r.method === 'GET'),
    async close() {
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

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
const plain = (v) => JSON.parse(JSON.stringify(v))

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

function findUseEffects(ast, predicate) {
  const hits = []
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'useEffect') {
      if (predicate(node)) hits.push(node)
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  return hits
}

function makeFakeClock() {
  let now = 0
  let seq = 0
  const timers = new Map()
  return {
    setTimeout(fn, ms = 0) {
      const id = ++seq
      timers.set(id, { fn, at: now + ms })
      return id
    },
    clearTimeout(id) {
      timers.delete(id)
    },
    async advance(ms) {
      now += ms
      for (let round = 0; round < 6; round += 1) {
        for (const [id, t] of [...timers]) {
          if (t.at <= now) {
            timers.delete(id)
            t.fn()
          }
        }
        await settle(6)
      }
    },
    count: () => timers.size,
  }
}

// ============================================================================
// Harness for real PresentationViewer 055 relay + beforeunload logic
// ============================================================================
function createViewer055Harness({
  viewerSource = readFile(NOTES_SAVE_055_VIEWER),
  presentationId = 'deck-055',
  viewerOrigin = 'https://layout.example',
} = {}) {
  const ast = parseTsx(viewerSource, NOTES_SAVE_055_VIEWER)
  const listeners = { beforeunload: new Set(), message: new Set() }
  const posted = []
  let reqSeq = 0

  const iframeWindow = {
    postMessage(data, targetOrigin) {
      posted.push({ data: JSON.parse(JSON.stringify(data)), targetOrigin })
    },
  }
  const iframe = { src: `${viewerOrigin}/p/${presentationId}`, contentWindow: iframeWindow }

  const state = {
    presentationId,
    isSaving: false,
    saveStatus: 'saved',
  }

  const ctx = {
    URL,
    Map,
    Set,
    Boolean,
    Promise,
    console: { log() {}, warn() {}, error() {} },
    crypto: { randomUUID: () => `req-${++reqSeq}` },
    VIEWER_ORIGIN: viewerOrigin,
    LAYOUT_URL_CONFIG_ERROR: null,
    iframeRef: { current: iframe },
    pendingDiagramStatesRef: { current: new Map() },
    diagramStateTimersRef: { current: new Map() },
    notesVersionPresentationIdRef: { current: presentationId },
    notesOrderRevisionRef: { current: 0 },
    notesFrameScopeRef: { current: `${viewerOrigin}/p/${presentationId}#0` },
    notesLastVerifiedOrderRef: { current: null },
    notesConfirmedOrderRevisionRef: { current: null },
    notesHasUnresolvedIndexRef: { current: false },
    notesOrderStateRef: { current: null },
    setNotesOrderState(next) { ctx.notesOrderStateRef.current = next },
    notesDirtyOrInFlightRef: { current: false },
    canvasDirtyStatusRef: { current: 'saved' },
    canvasHasPendingRef: { current: false },
    canvasSavingRef: { current: false },
    beforeUnloadBoundRef: { current: false },
    handleBeforeUnloadRef: { current: null },
    approvedIframeNavigationUrl: `${viewerOrigin}/p/${presentationId}`,
    get isSaving() { return state.isSaving },
    get saveStatus() { return state.saveStatus },
    get presentationId() { return state.presentationId },
    window: {
      addEventListener(type, fn) { listeners[type]?.add(fn) },
      removeEventListener(type, fn) { listeners[type]?.delete(fn) },
    },
  }

  // Load real lib/layout-viewer-messaging.ts
  const msgMod = { exports: {} }
  vm.runInNewContext(
    transpile(readFile('lib/layout-viewer-messaging.ts'), 'lib/layout-viewer-messaging.ts'),
    { ...ctx, module: msgMod, exports: msgMod.exports },
  )
  Object.assign(ctx, msgMod.exports)

  // Extract real createViewerRequestId and postCommand from PresentationViewer
  for (const fnName of ['createViewerRequestId', 'postCommand']) {
    let fnNode = null
    const visit = (node) => {
      if (fnNode) return
      if (ts.isFunctionDeclaration(node) && node.name?.text === fnName) { fnNode = node; return }
      ts.forEachChild(node, visit)
    }
    visit(ast)
    assert.ok(fnNode, `expected function ${fnName}`)
    vm.runInNewContext(transpile(fnNode.getText(ast), `${fnName}.ts`), ctx)
  }

  // Extract handleBeforeUnloadRef initializer
  const buRefDecl = findVarDecl(ast, 'handleBeforeUnloadRef')
  ctx.handleBeforeUnloadRef.current = vm.runInNewContext(
    transpile(`(${buRefDecl.initializer.arguments[0].getText(ast)})`, 'beforeunload.ts'),
    ctx,
  )

  for (const cbName of ['syncBeforeUnloadBinding', 'handleNotesDirtyStateChange', 'handleNotesDeckVersionStep']) {
    const decl = findVarDecl(ast, cbName)
    ctx[cbName] = vm.runInNewContext(
      transpile(`(${decl.initializer.arguments[0].getText(ast)})`, `${cbName}.ts`),
      ctx,
    )
  }

  const stateSyncFx = findUseEffects(ast, (c) => c.arguments[0].getText(ast).includes('canvasSavingRef.current = isSaving'))[0]
  const resetFx = findUseEffects(ast, (c) => c.arguments[0].getText(ast).includes('canvasHasPendingRef.current = false'))[0]
  const msgFx = findUseEffects(ast, (c) => c.arguments[0].getText(ast).includes('handleCanvasSaveUnloadSignal'))[0]
  const unmountFx = findUseEffects(ast, (c) => c.arguments[0].getText(ast).includes("window.removeEventListener('beforeunload', handleBeforeUnloadRef.current)"))[0]
  assert.ok(stateSyncFx && resetFx && msgFx && unmountFx, 'all 4 piece-055 PresentationViewer effects found')

  const cleanupMsg = vm.runInNewContext(transpile(`(${msgFx.arguments[0].getText(ast)})()`, 'msgFx.ts'), ctx)
  const cleanupUnmount = vm.runInNewContext(transpile(`(${unmountFx.arguments[0].getText(ast)})()`, 'unmountFx.ts'), ctx)
  const runStateSync = () => vm.runInNewContext(transpile(`(${stateSyncFx.arguments[0].getText(ast)})()`, 'stateSync.ts'), ctx)
  const runReset = () => vm.runInNewContext(transpile(`(${resetFx.arguments[0].getText(ast)})()`, 'reset.ts'), ctx)

  function dispatchBeforeUnload() {
    const event = {
      defaultPrevented: false,
      returnValue: undefined,
      preventDefault() { this.defaultPrevented = true },
    }
    const returns = []
    for (const fn of [...listeners.beforeunload]) {
      returns.push(fn(event))
    }
    return { event, returns, listenerCount: listeners.beforeunload.size }
  }

  function dispatchIframeMessage(data, { source = iframeWindow, origin = viewerOrigin } = {}) {
    for (const fn of [...listeners.message]) {
      fn({ source, origin, data })
    }
  }

  return {
    ctx,
    state,
    iframe,
    iframeWindow,
    listeners,
    posted,
    runStateSync,
    runReset,
    dispatchBeforeUnload,
    dispatchIframeMessage,
    setPresentationId(nextId) {
      state.presentationId = nextId
      ctx.notesVersionPresentationIdRef.current = nextId
    },
    unmount() {
      cleanupMsg?.()
      cleanupUnmount?.()
    },
  }
}

// ============================================================================
// Harness for real PresentationViewer reorder + notes-order state machine
// ============================================================================
function createViewerReorderHarness({
  viewerSource = readFile(NOTES_SAVE_055_VIEWER),
  presentationId = 'deck-abc',
  viewerOrigin = 'http://127.0.0.1:9999',
  initialSlides = [
    { slide_id: 'slide_A', speaker_notes: 'Note A' },
    { slide_id: 'slide_B', speaker_notes: 'Note B' },
    { slide_id: 'slide_C', speaker_notes: 'Note C' },
  ],
  onSendCommand = null,
} = {}) {
  const ast = parseTsx(viewerSource, NOTES_SAVE_055_VIEWER)
  const sentCommands = []
  const toasts = []
  let invalidations = 0
  let unconfirmedReports = 0
  let mutationCurrent = true

  const state = {
    presentationId,
    currentSlide: 1,
    slidesModifiedByCrud: false,
    slideStructure: { slides: JSON.parse(JSON.stringify(initialSlides)) },
    notesOrderState: null,
    approvedIframeNavigationUrl: `${viewerOrigin}/p/${presentationId}`,
  }
  const iframe = { src: state.approvedIframeNavigationUrl, contentWindow: {} }

  const orderStateListeners = new Set()
  const notifyOrder = (next) => {
    state.notesOrderState = next
    ctx.notesOrderStateRef.current = next
    for (const fn of orderStateListeners) fn(next)
  }

  const ctx = {
    Array,
    Boolean,
    Error,
    Number,
    Promise,
    Set,
    console: { log() {}, warn() {}, error() {} },
    studioShell: true,
    READ_LAYOUT_COMMAND_TIMEOUT_MS: 8000,
    iframeRef: { current: iframe },
    notesVersionPresentationIdRef: { current: presentationId },
    notesOrderRevisionRef: { current: 0 },
    notesFrameScopeRef: { current: `${state.approvedIframeNavigationUrl}#0` },
    notesLastVerifiedOrderRef: { current: null },
    notesConfirmedOrderRevisionRef: { current: null },
    notesHasUnresolvedIndexRef: { current: false },
    notesOrderStateRef: { current: null },
    get presentationId() { return state.presentationId },
    get currentSlide() { return state.currentSlide },
    get slidesModifiedByCrud() { return state.slidesModifiedByCrud },
    get slideStructure() { return state.slideStructure },
    get approvedIframeNavigationUrl() { return state.approvedIframeNavigationUrl },
    setCurrentSlide(val) {
      state.currentSlide = typeof val === 'function' ? val(state.currentSlide) : val
    },
    setSlidesModifiedByCrud(val) {
      state.slidesModifiedByCrud = typeof val === 'function' ? val(state.slidesModifiedByCrud) : val
    },
    setNotesOrderState(val) {
      const next = typeof val === 'function' ? val(state.notesOrderState) : val
      notifyOrder(next)
    },
    toast(t) { toasts.push(t) },
    debugLog() {},
    isDeckChangedError: (error) => Boolean(
      error && typeof error === 'object'
      && (error.deckChanged === true || error.code === 'DECK_CHANGED' || (typeof error.message === 'string' && error.message.includes('DECK_CHANGED'))),
    ),
    surfaceDeckCommandConflict() {},
    captureThumbnailInvalidation: () => () => { invalidations += 1 },
    beginStudioNativeSlideMutation: () => ({
      iframe,
      isCurrent: () => mutationCurrent,
      isLogicalCurrent: () => mutationCurrent,
      commit: (setter, val) => { if (mutationCurrent) setter(val) },
      commitSelection: (setter, val) => { if (mutationCurrent) setter(val) },
      reportUnconfirmed: () => { unconfirmedReports += 1 },
      release: () => {},
    }),
    sendCommand: async (_iframe, action, params, options) => {
      sentCommands.push({ action, params, options })
      if (onSendCommand) return onSendCommand(action, params, options)
      return { success: true }
    },
  }

  // Load real lib/studio-native-slide-order.ts
  const orderMod = { exports: {} }
  vm.runInNewContext(
    transpile(readFile('lib/studio-native-slide-order.ts'), 'lib/studio-native-slide-order.ts'),
    { ...ctx, module: orderMod, exports: orderMod.exports },
  )
  Object.assign(ctx, orderMod.exports)

  for (const cbName of [
    'resolveLastVerifiedNotesOrder',
    'handleNotesUnresolvedDraftsChange',
    'handleNotesAuthoritativeOrder',
    'handleNotesOrderConfirmed',
    'restoreNotesOrderAfterRejectedMove',
    'handleRequestNotesOrderRefresh',
    'handleReorderSlides',
  ]) {
    const decl = findVarDecl(ast, cbName)
    ctx[cbName] = vm.runInNewContext(
      transpile(`(${decl.initializer.arguments[0].getText(ast)})`, `${cbName}.ts`),
      ctx,
    )
  }

  const resetFx = findUseEffects(ast, (c) => c.arguments[0].getText(ast).includes('notesOrderRevisionRef.current += 1'))[0]
  assert.ok(resetFx, 'expected notesOrderRevisionRef reset effect in presentation-viewer.tsx')
  ctx.canvasHasPendingRef = { current: false }
  ctx.canvasDirtyStatusRef = { current: 'saved' }
  ctx.canvasSavingRef = { current: false }
  ctx.syncBeforeUnloadBinding = () => {}
  const runDeckOrFrameReset = () => vm.runInNewContext(transpile(`(${resetFx.arguments[0].getText(ast)})()`, 'orderResetFx.ts'), ctx)

  return {
    ctx,
    state,
    sentCommands,
    toasts,
    get invalidations() { return invalidations },
    get unconfirmedReports() { return unconfirmedReports },
    setMutationCurrent(v) { mutationCurrent = v },
    onOrderChange(fn) { orderStateListeners.add(fn) },
    switchDeck(nextDeckId, nextUrl = `${viewerOrigin}/p/${nextDeckId}`) {
      state.presentationId = nextDeckId
      state.approvedIframeNavigationUrl = nextUrl
      ctx.notesVersionPresentationIdRef.current = nextDeckId
      runDeckOrFrameReset()
    },
    reloadFrame(nextUrl) {
      state.approvedIframeNavigationUrl = nextUrl
      runDeckOrFrameReset()
    },
  }
}

// ============================================================================
// Harness for REAL mounted SlideNotesPanel + REAL lib/layout-service-client.ts
// ============================================================================
function createNotesPanelHarness({
  presentationId = 'deck-055',
  initialUpdatedAt = '2027-01-01T12:00:00.000Z',
  slides = [
    { slide_id: 'slide_a0', script: 'Initial script A', speaker_notes: 'Initial note A', references: ['Ref A1'] },
    { slide_id: 'slide_b1', script: 'Initial script B', speaker_notes: 'Initial note B', references: ['Ref B1'] },
  ],
  panelSourceOverride = null,
  customFetch = null,
  layoutBaseUrl = null,
  viewerOrigin = 'https://layout.example',
} = {}) {
  const effectiveOrigin = layoutBaseUrl || viewerOrigin
  let versionSeq = 0
  const nextVersion = () => {
    versionSeq += 1
    return `2027-01-01T12:00:${String(versionSeq).padStart(2, '0')}.000Z`
  }

  const stored = {
    id: presentationId,
    updated_at: initialUpdatedAt,
    slides: JSON.parse(JSON.stringify(slides)),
  }

  const clock = makeFakeClock()
  const docListeners = new Map()
  const winListeners = new Map()
  let visibilityState = 'visible'
  const toasts = []
  const stableToast = (t) => toasts.push(t)
  const versionSteps = []
  const dirtyHistory = []
  const fetchCalls = []

  const storageMap = new Map([
    ['deckster.notesPanel.collapsed', 'false'],
    ['deckster.notesPanel.tab', 'notes'],
  ])

  const defaultFetch = async (url, init = {}) => {
    const method = String(init.method || 'GET').toUpperCase()
    const body = init.body ? JSON.parse(init.body) : null
    const call = {
      url: String(url),
      method,
      keepalive: init.keepalive === true,
      hasKeepaliveKey: Object.prototype.hasOwnProperty.call(init, 'keepalive'),
      body,
      rawBody: init.body,
    }
    fetchCalls.push(call)

    if (layoutBaseUrl) {
      return hostFetch(url, init)
    }

    if (customFetch) {
      const custom = await customFetch(call, { stored, nextVersion })
      if (custom !== undefined) return custom
    }

    if (method === 'GET' && call.url.endsWith(`/api/presentations/${presentationId}`)) {
      return {
        ok: true,
        status: 200,
        json: async () => JSON.parse(JSON.stringify(stored)),
      }
    }

    const patchMatch = call.url.match(/\/api\/presentations\/([^/]+)\/slides\/([^/]+)\/narration$/)
    if (method === 'PATCH' && patchMatch) {
      const slideId = decodeURIComponent(patchMatch[2])
      if (body.expected_updated_at !== stored.updated_at) {
        return {
          ok: false,
          status: 409,
          json: async () => ({ detail: 'Presentation changed since read', current_updated_at: stored.updated_at }),
        }
      }
      const slide = stored.slides.find((s) => s.slide_id === slideId)
      if (!slide) {
        return { ok: false, status: 404, json: async () => ({ detail: 'Slide not found' }) }
      }
      if ('script' in body) slide.script = body.script
      if ('speaker_notes' in body) slide.speaker_notes = body.speaker_notes
      if ('references' in body) slide.references = body.references
      const after = nextVersion()
      stored.updated_at = after
      return {
        ok: true,
        status: 200,
        json: async () => ({ ok: true, slide_id: slideId, updated_at: after }),
      }
    }

    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) }
  }

  const fakeWindow = {
    localStorage: {
      getItem: (k) => storageMap.get(k) ?? null,
      setItem: (k, v) => storageMap.set(k, String(v)),
    },
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn)
    },
  }
  const fakeDocument = {
    get visibilityState() { return visibilityState },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      docListeners.get(type)?.delete(fn)
    },
  }

  const loader = createModuleLoader({
    root: repo,
    globals: {
      process: { env: { NEXT_PUBLIC_LAYOUT_SERVICE_URL: effectiveOrigin, NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' } },
      window: fakeWindow,
      document: fakeDocument,
      fetch: defaultFetch,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      TextEncoder,
      URL,
      console: { log() {}, warn() {}, error() {} },
    },
    stubs: {
      react: React,
      'lucide-react': lucideIcons,
      '@/lib/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
      '@/components/ui/tabs': {
        Tabs: ({ children, value }) => React.createElement('div', { 'data-tabs-value': value }, children),
        TabsList: ({ children }) => React.createElement('div', null, children),
        TabsTrigger: ({ children, value }) => React.createElement('button', { 'data-tab-trigger': value }, children),
        TabsContent: ({ children, value }) => React.createElement('div', { 'data-tab-content': value }, children),
      },
      '@/components/ui/textarea': {
        Textarea: (props) => React.createElement('textarea', props),
      },
      '@/hooks/use-toast': {
        useToast: () => ({ toast: stableToast }),
      },
      '@/components/deck-qa-inbox': { DeckQaInbox: () => null },
      '@/components/slide-script-preview': { SlideScriptPreview: () => null },
      '@/lib/chat-element-edit-wire': { CHAT_ELEMENT_EDIT_ENABLED: false, NOTES_UPDATED_EVENT: 'deckster:notes-updated' },
    },
  })

  let SlideNotesPanel
  if (panelSourceOverride) {
    const clientMod = loader.load('lib/layout-service-client')
    const compiled = ts.transpileModule(panelSourceOverride, {
      fileName: 'slide-notes-panel.tsx',
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    })
    const mod = { exports: {} }
    const stubs = {
      react: React,
      'react/jsx-runtime': require('react/jsx-runtime'),
      'lucide-react': lucideIcons,
      '@/lib/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
      '@/components/ui/tabs': {
        Tabs: ({ children, value }) => React.createElement('div', { 'data-tabs-value': value }, children),
        TabsList: ({ children }) => React.createElement('div', null, children),
        TabsTrigger: ({ children, value }) => React.createElement('button', { 'data-tab-trigger': value }, children),
        TabsContent: ({ children, value }) => React.createElement('div', { 'data-tab-content': value }, children),
      },
      '@/components/ui/textarea': { Textarea: (props) => React.createElement('textarea', props) },
      '@/hooks/use-toast': { useToast: () => ({ toast: stableToast }) },
      '@/lib/layout-service-client': clientMod,
      '@/components/deck-qa-inbox': { DeckQaInbox: () => null },
      '@/components/slide-script-preview': { SlideScriptPreview: () => null },
      '@/lib/chat-element-edit-wire': { CHAT_ELEMENT_EDIT_ENABLED: false, NOTES_UPDATED_EVENT: 'deckster:notes-updated' },
      './studio-slide-notes.css': {},
    }
    const fn = vm.runInContext(`(function(module, exports, require){${compiled.outputText}\n})`, loader.context)
    fn(mod, mod.exports, (spec) => {
      assert.ok(spec in stubs, `unexpected import ${spec}`)
      return stubs[spec]
    })
    SlideNotesPanel = mod.exports.SlideNotesPanel
  } else {
    SlideNotesPanel = loader.load('components/slide-notes-panel').SlideNotesPanel
  }

  const root = new Root()
  let currentProps = {
    presentationId,
    currentSlideIndex: 0,
    slideStructure: { slides: stored.slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) },
    sessionId: 'sess-055',
    onDeckVersionStep: (step) => versionSteps.push(step),
    onDirtyStateChange: (dirty) => dirtyHistory.push(dirty),
  }

  function render(overrides = {}) {
    currentProps = { ...currentProps, ...overrides }
    root.setElement(React.createElement(SlideNotesPanel, currentProps))
    root.flush()
  }

  function textareaByLabel(label) {
    const node = hostNodes(root.tree).find((n) => n.type === 'textarea' && n.props['aria-label'] === label)
    assert.ok(node, `expected textarea "${label}"`)
    return node
  }

  function statusText() {
    const node = hostNodes(root.tree).find((n) => n.props?.['data-studio-notes-status'] === 'true')
    return node ? textOf(node) : ''
  }

  function saveHelpNode() {
    return hostNodes(root.tree).find((n) => Boolean(n.props?.['data-studio-notes-save-help'])) ?? null
  }

  function fieldConflictNode(field) {
    return hostNodes(root.tree).find((n) => n.props?.['data-studio-notes-field-conflict'] === field) ?? null
  }

  function conflictButton(action, field) {
    return hostNodes(root.tree).find(
      (n) => n.type === 'button'
        && n.props?.['data-studio-notes-conflict-action'] === action
        && n.props?.['data-studio-notes-conflict-field'] === field,
    ) ?? null
  }

  function orderRetryButton() {
    return hostNodes(root.tree).find((n) => n.type === 'button' && n.props?.['data-studio-notes-order-retry'] === 'true') ?? null
  }

  function handleNode() {
    return hostNodes(root.tree).find((n) => n.props?.['data-studio-notes-handle'] === 'true') ?? null
  }

  function panelNode() {
    return hostNodes(root.tree).find((n) => n.props?.['data-studio-slide-notes'] === 'true') ?? null
  }

  function typeIn(label, value) {
    const node = textareaByLabel(label)
    if (node.props.disabled) return false
    node.props.onChange({ target: { value } })
    root.flush()
    return true
  }

  function triggerHidden() {
    visibilityState = 'hidden'
    for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn()
    root.flush()
  }

  function triggerVisible() {
    visibilityState = 'visible'
    for (const fn of [...(docListeners.get('visibilitychange') || [])]) fn()
    root.flush()
  }

  const patches = () => fetchCalls.filter((c) => c.method === 'PATCH')

  return {
    stored,
    nextVersion,
    clock,
    toasts,
    versionSteps,
    dirtyHistory,
    fetchCalls,
    patches,
    render,
    root,
    textareaByLabel,
    statusText,
    saveHelpNode,
    fieldConflictNode,
    conflictButton,
    orderRetryButton,
    handleNode,
    panelNode,
    typeIn,
    triggerHidden,
    triggerVisible,
    currentDirty: () => (dirtyHistory.length ? dirtyHistory[dirtyHistory.length - 1] : false),
    unmount: () => root.unmount(),
  }
}

// ============================================================================
// 1. lib/layout-service-client.ts keepalive & ack contract
// ============================================================================
console.log('1. lib/layout-service-client.ts keepalive & acknowledgement contract')

await check('updateSlideNarration: normal PATCH omits keepalive, keepalive <60 KB attaches keepalive:true, >=60 KB blocked before fetch, unacknowledged fails closed', async () => {
  const calls = []
  let nextResponse = { ok: true, status: 200, json: async () => ({ ok: true, updated_at: 'T1' }) }
  const loader = createModuleLoader({
    root: repo,
    globals: {
      process: { env: { NEXT_PUBLIC_LAYOUT_SERVICE_URL: 'https://layout.example' } },
      window: {},
      TextEncoder,
      URL,
      console: { log() {}, warn() {}, error() {} },
      fetch: async (url, init) => {
        calls.push({ url: String(url), init })
        if (typeof nextResponse === 'function') return nextResponse()
        return nextResponse
      },
    },
  })
  const client = loader.load('lib/layout-service-client')
  assert.equal(client.NARRATION_KEEPALIVE_MAX_BYTES, 60_000)

  // Normal call: no keepalive property
  const r1 = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'hello' }, 'T0')
  assert.equal(r1.success, true)
  assert.equal(r1.updatedAt, 'T1')
  assert.equal('keepalive' in calls[0].init, false)

  // Backwards-compatible baseUrl string as 5th argument
  const rBase = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'hi' }, 'T1', 'https://alt.example')
  assert.equal(rBase.success, true)
  assert.ok(calls[1].url.startsWith('https://alt.example/api/presentations/deck-1/'))
  assert.equal('keepalive' in calls[1].init, false)

  // Keepalive under 60 KB -> sends keepalive: true
  const rKa = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'x'.repeat(1000) }, 'T1', { keepalive: true })
  assert.equal(rKa.success, true)
  assert.equal(calls[2].init.keepalive, true)

  // Keepalive >= 60 KB -> blocked BEFORE fetch (0 new fetches!)
  const beforeLarge = calls.length
  const rLarge = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'x'.repeat(60_000) }, 'T1', { keepalive: true })
  assert.equal(rLarge.success, false)
  assert.equal(rLarge.error?.code, 'KEEPALIVE_BODY_TOO_LARGE')
  assert.equal(calls.length, beforeLarge, '>=60 KB keepalive must not call fetch')

  // Unacknowledged 200 (truncated/non-JSON body) -> success: false!
  nextResponse = { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected end') } }
  const rTrunc = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'a' }, 'T1', { keepalive: true })
  assert.equal(rTrunc.success, false)
  assert.equal(rTrunc.error?.code, 'UNACKNOWLEDGED_RESPONSE')

  // Unacknowledged 200 ({ ok: false }, {}, [], { updated_at: '' }) -> success: false!
  for (const unackedBody of [{ ok: false }, { ok: false, updated_at: 'T1' }, {}, [], { updated_at: '' }, null, 'ok']) {
    nextResponse = { ok: true, status: 200, json: async () => unackedBody }
    const rUnacked = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'a' }, 'T1', { keepalive: true })
    assert.equal(rUnacked.success, false, `200 ${JSON.stringify(unackedBody)} must fail closed as unacknowledged`)
    assert.equal(rUnacked.error?.code, 'UNACKNOWLEDGED_RESPONSE')
  }

  // Explicit { ok: true } without updated_at -> acknowledged!
  nextResponse = { ok: true, status: 200, json: async () => ({ ok: true }) }
  const rOkOnly = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'a' }, 'T1')
  assert.equal(rOkOnly.success, true)

  // Network rejection -> success: false!
  nextResponse = () => Promise.reject(new TypeError('Failed to fetch'))
  const rNet = await client.updateSlideNarration('deck-1', 'slide_1', { speaker_notes: 'a' }, 'T1', { keepalive: true })
  assert.equal(rNet.success, false)
})

// ============================================================================
// 2. notesThenCanvas: real SlideNotesPanel + real PresentationViewer relay
// ============================================================================
console.log('2. notesThenCanvas: exact version-pair emission, safe 409 retry once, and viewer relay')

await check('notesThenCanvas: initial save emits (deckId, T0, T1) -> relayed to current edit frame; same-tab canvas 409 retries ONCE and emits (deckId, T2, T3)', async () => {
  const viewer = createViewer055Harness({ presentationId: 'deck-055' })
  const h = createNotesPanelHarness({ presentationId: 'deck-055' })
  h.render({
    onDeckVersionStep: (step) => {
      h.versionSteps.push(step)
      viewer.ctx.handleNotesDeckVersionStep(step)
    },
    onDirtyStateChange: (dirty) => {
      h.dirtyHistory.push(dirty)
      viewer.ctx.handleNotesDirtyStateChange(dirty)
    },
  })
  await settle()
  h.root.flush()

  const t0 = h.stored.updated_at
  assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Initial note A')

  // 1) User edits notes -> immediately binds beforeunload during 800 ms delay
  h.typeIn('Speaker notes', 'Same-tab note v1')
  assert.equal(h.currentDirty(), true)
  assert.equal(viewer.listeners.beforeunload.size, 1, 'beforeunload bound during 800ms debounce')

  // Advance 800ms -> PATCH succeeds (T0 -> T1)
  await h.clock.advance(800)
  h.root.flush()
  const t1 = h.stored.updated_at
  assert.notEqual(t1, t0)
  assert.equal(h.patches().length, 1)
  assert.deepEqual(plain(h.versionSteps), [{ deckId: 'deck-055', before: t0, after: t1 }])
  assert.equal(viewer.posted.length, 1)
  assert.equal(viewer.posted[0].targetOrigin, 'https://layout.example')
  assert.equal(viewer.posted[0].data.action, 'recordDeckVersionStep')
  assert.deepEqual(plain(viewer.posted[0].data.params), { deckId: 'deck-055', before: t0, after: t1 })
  assert.equal(h.currentDirty(), false)
  assert.equal(viewer.listeners.beforeunload.size, 0, 'beforeunload unbound after ack')

  // 2) Same-tab canvas saves on server (T1 -> T2), leaving speaker_notes === 'Same-tab note v1' (equal to initial!)
  const t2 = h.nextVersion()
  h.stored.updated_at = t2
  h.stored.slides[0].content = { slide_title: 'Canvas Edit Preserved' }

  // User edits notes again -> PATCH #1 sends expected=T1 -> gets 409 (current=T2)
  // Refetches -> sees speaker_notes === 'Same-tab note v1' === baseline -> retries ONCE with T2 -> 200 (T3)!
  h.typeIn('Speaker notes', 'Same-tab note v2')
  await h.clock.advance(800)
  h.root.flush()
  const t3 = h.stored.updated_at

  assert.equal(h.patches().length, 3, '1 initial + 1 409 + 1 safe retry')
  assert.equal(h.patches()[1].body.expected_updated_at, t1)
  assert.equal(h.patches()[2].body.expected_updated_at, t2)
  // CRITICAL: emitted version pair MUST capture exact expected of the SUCCESSFUL retry (before=T2, after=T3), NOT T1!
  assert.deepEqual(plain(h.versionSteps[1]), { deckId: 'deck-055', before: t2, after: t3 })
  assert.deepEqual(plain(viewer.posted[1].data.params), { deckId: 'deck-055', before: t2, after: t3 })
  assert.equal(h.stored.slides[0].speaker_notes, 'Same-tab note v2')
  assert.equal(h.stored.slides[0].content.slide_title, 'Canvas Edit Preserved')
  assert.equal(h.toasts.length, 0)

  // 3) Same-tab canvas 409 also safely retries for script and references arrays
  const t4 = h.nextVersion()
  h.stored.updated_at = t4
  h.typeIn('Slide references', 'Ref A1\nRef A2')
  await h.clock.advance(800)
  h.root.flush()
  const t5 = h.stored.updated_at
  assert.deepEqual(plain(h.stored.slides[0].references), ['Ref A1', 'Ref A2'])
  assert.deepEqual(plain(h.versionSteps[2]), { deckId: 'deck-055', before: t4, after: t5 })

  h.unmount()
  viewer.unmount()
})

await check('notesThenCanvas: second 409 where server still equals start value re-queues with backoff (1 immediate retry, NO lock) and saves once writes stop', async () => {
  let patchAttempt = 0
  const h = createNotesPanelHarness({
    customFetch(call, { stored, nextVersion }) {
      if (call.method === 'PATCH') {
        patchAttempt += 1
        // First two PATCHes race with concurrent canvas/build writes (speaker_notes stays equal to baseline).
        // Third PATCH (after backoff) sees the writes settled and succeeds 200!
        if (patchAttempt <= 2) {
          const bumped = nextVersion()
          stored.updated_at = bumped
          return {
            ok: false,
            status: 409,
            json: async () => ({ detail: 'Presentation changed since read', current_updated_at: bumped }),
          }
        }
      }
      return undefined
    },
  })
  h.render()
  await settle()
  h.root.flush()

  h.typeIn('Speaker notes', 'Second 409 Draft')
  await h.clock.advance(800)
  h.root.flush()

  // Strictly 1 immediate retry on Pass 0 (2 PATCHes total before backoff), NO conflict lock!
  assert.equal(patchAttempt, 2, 'strictly 1 initial attempt + 1 immediate retry, then backoff')
  assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Second 409 Draft', 'draft retained')
  assert.doesNotMatch(h.statusText(), /Conflict/i, 'unchanged start value MUST NOT lock as conflict')
  assert.equal(h.fieldConflictNode('notes'), null, 'no conflict buttons when notes untouched elsewhere')
  assert.equal(h.toasts.length, 0, 'no false conflict toast')
  assert.equal(h.currentDirty(), true, 'still queued for retry')

  // Advancing past DRAIN_BACKOFF_MS (600 ms) saves cleanly on attempt 3!
  await h.clock.advance(700)
  h.root.flush()
  assert.equal(patchAttempt, 3, 're-queued pass saves cleanly after backoff')
  assert.equal(h.stored.slides[0].speaker_notes, 'Second 409 Draft')
  assert.match(h.statusText(), /Saved/i)
  assert.equal(h.currentDirty(), false, 'dirty cleared after save')

  h.unmount()
})

// ============================================================================
// 3. foreignStepRejected: foreign-tab notes conflict & wrong-deck viewer relay
// ============================================================================
console.log('3. foreignStepRejected: foreign-tab notes conflict retains draft (0 retries) & viewer relay guards')

await check('foreignStepRejected: foreign-tab edit to same field (notes/script/references) triggers 0 retries, retains draft, tells user to resolve conflict; deleted slide on 409 never leaks draft onto shifted slide', async () => {
  for (const scenario of [
    { label: 'Speaker notes', mutateServer: (s) => { s.slides[0].speaker_notes = 'Foreign tab notes' }, localDraft: 'My local notes draft', verifyServer: (s) => s.slides[0].speaker_notes === 'Foreign tab notes', deleted: false },
    { label: 'Slide script', mutateServer: (s) => { s.slides[0].script = 'Foreign tab script' }, localDraft: 'My local script draft', verifyServer: (s) => s.slides[0].script === 'Foreign tab script', deleted: false },
    { label: 'Slide references', mutateServer: (s) => { s.slides[0].references = ['Foreign Ref'] }, localDraft: 'My Local Ref', verifyServer: (s) => JSON.stringify(s.slides[0].references) === JSON.stringify(['Foreign Ref']), deleted: false },
    { label: 'Speaker notes', mutateServer: (s) => { s.slides = s.slides.slice(1) }, localDraft: 'Draft for deleted slide', verifyServer: (s) => s.slides.length === 1, deleted: true },
  ]) {
    const h = createNotesPanelHarness()
    h.render()
    await settle()
    h.root.flush()

    // Foreign tab edits the same field on server (bumps updated_at)
    scenario.mutateServer(h.stored)
    h.stored.updated_at = h.nextVersion()

    // Local user types a conflicting draft
    h.typeIn(scenario.label, scenario.localDraft)
    await h.clock.advance(800)
    h.root.flush()

    assert.equal(h.patches().length, 1, `${scenario.label}: 0 retries on foreign conflict`)
    assert.equal(scenario.verifyServer(h.stored), true, `${scenario.label}: foreign server edit NOT overwritten`)
    if (scenario.deleted) {
      // Layout authoritative slideIds now has [slide_b1] at index 0 — never leak deleted slide_a0's draft onto slide_b1!
      assert.equal(h.textareaByLabel(scenario.label).props.value, 'Initial note B', 'deleted slide draft must never leak onto shifted slide_b1')
    } else {
      assert.equal(h.textareaByLabel(scenario.label).props.value, scenario.localDraft, `${scenario.label}: local draft retained`)
    }
    assert.equal(h.versionSteps.length, 0, `${scenario.label}: no version step emitted on conflict`)
    assert.match(h.statusText(), /Conflict/i)
    assert.equal(h.saveHelpNode()?.props['data-studio-notes-save-help'], 'conflict')
    assert.equal(h.toasts.length, 1)
    assert.match(h.toasts[0].description, /resolve the conflict/i)
    assert.equal(h.currentDirty(), true, 'beforeunload stays armed while conflicted')

    if (!scenario.deleted) {
      // Even if user edits more or waits past retry timers, never silently overwrites!
      h.typeIn(scenario.label, `${scenario.localDraft} + extra`)
      await h.clock.advance(10_000)
      h.root.flush()
      assert.equal(h.patches().length, 1, `${scenario.label}: still 0 retries after typing/waiting`)
      assert.equal(h.textareaByLabel(scenario.label).props.value, `${scenario.localDraft} + extra`)
    }

    h.unmount()
  }
})

await check('foreignStepRejected: mid-flight typing into a conflicted field NEVER fires a 2nd overwrite PATCH (single-slide and multi-slide)', async () => {
  // Multi-slide repro: foreign tab edits Slide 0 (T0 -> T1). Local user edits Slide 0 + Slide 1.
  // While Slide 0's doomed PATCH is in flight, user types another char into Slide 0.
  // Slide 0 conflicts; Slide 1 safely retries (T1 -> T2, moving saver.updatedAt = T2).
  // Conflicted Slide 0 MUST NOT drain on the next pass with T2 and overwrite FOREIGN TAB EDIT!
  let holdSlide0Patch = true
  let releaseSlide0Patch = null
  const h = createNotesPanelHarness({
    customFetch(call, { stored }) {
      if (call.method === 'PATCH' && holdSlide0Patch && call.url.includes('/slide_a0/narration')) {
        holdSlide0Patch = false
        return new Promise((resolve) => {
          releaseSlide0Patch = () => resolve({
            ok: false,
            status: 409,
            json: async () => ({ detail: 'Presentation changed since read', current_updated_at: stored.updated_at }),
          })
        })
      }
      return undefined
    },
  })
  h.render()
  await settle()
  h.root.flush()

  // Foreign tab edits Slide 0 notes (T0 -> T1)
  h.stored.slides[0].speaker_notes = 'FOREIGN TAB EDIT'
  h.stored.updated_at = h.nextVersion()

  // Local user edits Slide 0 and Slide 1 before debounce fires
  h.typeIn('Speaker notes', 'Local A1')
  h.render({ currentSlideIndex: 1 })
  h.typeIn('Speaker notes', 'Local B1 (non-conflicting)')

  // Advance 800ms -> Slide 0 PATCH starts in flight
  await h.clock.advance(800)
  assert.ok(releaseSlide0Patch, 'Slide 0 PATCH in flight')

  // User switches back to Slide 0 and types another char WHILE Slide 0 PATCH is still in flight!
  h.render({ currentSlideIndex: 0 })
  h.typeIn('Speaker notes', 'Local A2 (typed mid-flight)')

  // Release Slide 0 409 -> Slide 0 marks conflicted, Slide 1 safely retries (T1 -> T2)!
  releaseSlide0Patch()
  await settle()
  await h.clock.advance(10_000)
  h.root.flush()

  assert.equal(h.stored.slides[0].speaker_notes, 'FOREIGN TAB EDIT', 'Slide 0 foreign edit MUST NOT be overwritten')
  assert.equal(h.stored.slides[1].speaker_notes, 'Local B1 (non-conflicting)', 'Slide 1 non-conflicting edit still saved')
  const slide0Patches = h.patches().filter((c) => c.url.includes('/slide_a0/narration'))
  assert.equal(slide0Patches.length, 1, 'Slide 0 must NEVER send a 2nd automatic PATCH after mid-flight typing')
  assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Local A2 (typed mid-flight)', 'latest local draft retained')
  assert.match(h.statusText(), /Conflict/i)
  assert.equal(h.currentDirty(), true, 'beforeunload remains armed while conflicted')

  h.unmount()
})

await check('foreignStepRejected: background getPresentation on slide-list change while dirty NEVER fast-forwards updatedAt to bypass 409 conflict guard (same-tab slide add still retries once)', async () => {
  // Case A: foreign tab edits Slide 0 notes AND adds a slide while local user has unsaved edits in 800ms debounce
  {
    const h = createNotesPanelHarness()
    h.render()
    await settle()
    h.root.flush()

    // Local user edits Slide 0 notes (inside 800 ms debounce)
    h.typeIn('Speaker notes', 'Local draft before slide add')

    // Foreign tab edits Slide 0 notes AND adds Slide 2 (T0 -> T2)
    h.stored.slides[0].speaker_notes = 'FOREIGN TAB EDIT + SLIDE ADD'
    h.stored.slides.push({ slide_id: 'slide_c2', script: '', speaker_notes: '', references: [] })
    h.stored.updated_at = h.nextVersion()

    // slideListLength changes 2 -> 3, triggering background getPresentation effect!
    h.render({
      slideStructure: { slides: h.stored.slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) },
    })
    await settle()
    h.root.flush()

    // Now 800 ms debounce fires -> MUST send original T0, hit 409, catch foreign edit, 0 retries!
    await h.clock.advance(800)
    h.root.flush()

    assert.equal(h.patches().length, 1, 'must hit 409 on original T0 with 0 retries')
    assert.equal(h.stored.slides[0].speaker_notes, 'FOREIGN TAB EDIT + SLIDE ADD', 'foreign edit MUST NOT be overwritten')
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Local draft before slide add')
    assert.match(h.statusText(), /Conflict/i)
    assert.equal(h.currentDirty(), true)
    h.unmount()
  }

  // Case B: SAME-TAB slide add while dirty (Slide 0 notes on server still equal initial!) -> 409 safe retry ONCE -> 200!
  {
    const h = createNotesPanelHarness()
    h.render()
    await settle()
    h.root.flush()
    const t0 = h.stored.updated_at

    h.typeIn('Speaker notes', 'Local draft during same-tab slide add')

    // Same-tab slide add bumps updated_at (T0 -> T1) without changing Slide 0 speaker_notes
    h.stored.slides.push({ slide_id: 'slide_c2', script: '', speaker_notes: '', references: [] })
    const t1 = h.nextVersion()
    h.stored.updated_at = t1

    h.render({
      slideStructure: { slides: h.stored.slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) },
    })
    await settle()
    h.root.flush()

    await h.clock.advance(800)
    h.root.flush()
    const t2 = h.stored.updated_at

    assert.equal(h.patches().length, 2, 'T0 hits 409, verifies initial fields match, retries ONCE with T1 -> 200')
    assert.equal(h.patches()[0].body.expected_updated_at, t0)
    assert.equal(h.patches()[1].body.expected_updated_at, t1)
    assert.deepEqual(plain(h.versionSteps), [{ deckId: 'deck-055', before: t1, after: t2 }])
    assert.equal(h.stored.slides[0].speaker_notes, 'Local draft during same-tab slide add')
    h.unmount()
  }
})

await check('foreignStepRejected: PresentationViewer.handleNotesDeckVersionStep rejects wrong deckId, empty/no-op steps, and missing iframe', () => {
  const viewer = createViewer055Harness({ presentationId: 'deck-A' })

  viewer.ctx.handleNotesDeckVersionStep({ deckId: 'deck-B', before: 'T0', after: 'T1' })
  viewer.ctx.handleNotesDeckVersionStep({ deckId: 'deck-A', before: 'T0', after: 'T0' })
  viewer.ctx.handleNotesDeckVersionStep({ deckId: 'deck-A', before: '', after: 'T1' })
  viewer.ctx.handleNotesDeckVersionStep({ deckId: 'deck-A', before: 'T0', after: '' })
  viewer.ctx.iframeRef.current = null
  viewer.ctx.handleNotesDeckVersionStep({ deckId: 'deck-A', before: 'T0', after: 'T1' })
  assert.equal(viewer.posted.length, 0, 'all invalid/cross-deck steps rejected with 0 postMessages')

  // Restoring active iframe and matching deckId delivers cleanly
  viewer.ctx.iframeRef.current = viewer.iframe
  viewer.ctx.handleNotesDeckVersionStep({ deckId: 'deck-A', before: 'T0', after: 'T1' })
  assert.equal(viewer.posted.length, 1)
  assert.deepEqual(viewer.posted[0].data.params, { deckId: 'deck-A', before: 'T0', after: 'T1' })

  viewer.unmount()
})

// ============================================================================
// 4. dirtyUnload: beforeunload binding & visibilitychange hidden keepalive flush
// ============================================================================
console.log('4. dirtyUnload: beforeunload for either saver & hidden keepalive flush (<60 KB vs >=60 KB / no ack)')

await check('dirtyUnload: PresentationViewer binds beforeunload while either notes OR canvas saver is dirty/in-flight and unbinds when both settle', () => {
  const viewer = createViewer055Harness()
  assert.equal(viewer.listeners.beforeunload.size, 0, 'clean initial state has no beforeunload listener')

  // Untrusted canvas message ignored
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true }, { origin: 'https://evil.example' })
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true }, { source: {} })
  assert.equal(viewer.listeners.beforeunload.size, 0, 'untrusted messages never bind beforeunload')

  // Large dirty canvas slide -> binds beforeunload and prompts on unload
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true })
  assert.equal(viewer.listeners.beforeunload.size, 1)
  const bu1 = viewer.dispatchBeforeUnload()
  assert.equal(bu1.event.defaultPrevented, true)
  assert.equal(bu1.event.returnValue, '')

  // Canvas saving in flight -> stays bound
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'saving', hasPendingChanges: true })
  assert.equal(viewer.listeners.beforeunload.size, 1)

  // Notes ALSO becomes dirty -> canvas finishes saving -> STILL bound because notes is dirty!
  viewer.ctx.handleNotesDirtyStateChange(true)
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'saved', hasPendingChanges: false })
  assert.equal(viewer.listeners.beforeunload.size, 1, 'stays bound while notes still dirty')

  // Notes finishes -> both clean -> UNBINDS!
  viewer.ctx.handleNotesDirtyStateChange(false)
  assert.equal(viewer.listeners.beforeunload.size, 0, 'unbound once both savers clean')

  // Canvas error with pending changes -> bound!
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'error', hasPendingChanges: true })
  assert.equal(viewer.listeners.beforeunload.size, 1)

  // Manual save in flight (isSaving=true) -> bound; settles -> unbound
  viewer.dispatchIframeMessage({ type: 'saveStatusChanged', status: 'saved', hasPendingChanges: false })
  assert.equal(viewer.listeners.beforeunload.size, 0)
  viewer.state.isSaving = true
  viewer.runStateSync()
  assert.equal(viewer.listeners.beforeunload.size, 1)
  viewer.state.isSaving = false
  viewer.runStateSync()
  assert.equal(viewer.listeners.beforeunload.size, 0)

  // Unmount removes listener even while dirty
  viewer.ctx.handleNotesDirtyStateChange(true)
  assert.equal(viewer.listeners.beforeunload.size, 1)
  viewer.unmount()
  assert.equal(viewer.listeners.beforeunload.size, 0, 'unmount cleans up beforeunload')
})

await check('dirtyUnload: visibilitychange hidden flushes single ready idle <60 KB PATCH with keepalive, NEVER reports success before ack, then clears on ack', async () => {
  let releaseKeepalive = null
  const viewer = createViewer055Harness({ presentationId: 'deck-055' })
  const h = createNotesPanelHarness({
    presentationId: 'deck-055',
    customFetch(call, { stored, nextVersion }) {
      if (call.method === 'PATCH' && call.keepalive) {
        return new Promise((resolve) => {
          releaseKeepalive = () => {
            const after = nextVersion()
            stored.updated_at = after
            stored.slides[0].speaker_notes = call.body.speaker_notes
            resolve({
              ok: true,
              status: 200,
              json: async () => ({ ok: true, slide_id: 'slide_a0', updated_at: after }),
            })
          }
        })
      }
      return undefined
    },
  })
  h.render({
    onDeckVersionStep: (step) => {
      h.versionSteps.push(step)
      viewer.ctx.handleNotesDeckVersionStep(step)
    },
    onDirtyStateChange: (dirty) => {
      h.dirtyHistory.push(dirty)
      viewer.ctx.handleNotesDirtyStateChange(dirty)
    },
  })
  await settle()
  h.root.flush()
  const t0 = h.stored.updated_at

  // Type inside 800 ms debounce window -> dirty & beforeunload bound, 0 PATCHes yet
  h.typeIn('Speaker notes', 'Typed right before tab hide')
  assert.equal(h.patches().length, 0)
  assert.equal(viewer.listeners.beforeunload.size, 1)

  // Tab hides during 800 ms window -> immediate keepalive PATCH dispatched!
  h.triggerHidden()
  assert.equal(h.patches().length, 1)
  assert.equal(h.patches()[0].keepalive, true)
  assert.equal(h.patches()[0].body.speaker_notes, 'Typed right before tab hide')
  assert.equal(h.patches()[0].body.expected_updated_at, t0)

  // BEFORE acknowledgement: NEVER report 'saved', NEVER unbind beforeunload, NEVER emit version pair!
  assert.match(h.statusText(), /Saving/)
  assert.doesNotMatch(h.statusText(), /Saved/)
  assert.equal(h.currentDirty(), true)
  assert.equal(viewer.listeners.beforeunload.size, 1, 'beforeunload stays bound until ack')
  assert.equal(h.versionSteps.length, 0, 'no version pair emitted before ack')

  // Second hidden trigger while keepalive in flight sends 0 duplicate PATCHes
  h.triggerHidden()
  assert.equal(h.patches().length, 1)

  // Server acknowledges keepalive PATCH -> NOW mark saved, emit (T0, T1), unbind beforeunload!
  releaseKeepalive()
  await settle()
  h.root.flush()

  const t1 = h.stored.updated_at
  assert.match(h.statusText(), /Saved/)
  assert.deepEqual(plain(h.versionSteps), [{ deckId: 'deck-055', before: t0, after: t1 }])
  assert.equal(viewer.posted.length, 1)
  assert.equal(h.currentDirty(), false)
  assert.equal(viewer.listeners.beforeunload.size, 0, 'beforeunload unbound after keepalive ack')

  // Advancing past original 800 ms debounce timer sends 0 duplicate PATCHes
  await h.clock.advance(1000)
  assert.equal(h.patches().length, 1)

  h.unmount()
  viewer.unmount()
})

await check('dirtyUnload: keepalive without ack (network fail / 200 {} / 200 []) NEVER reports success and keeps dirty + beforeunload armed', async () => {
  for (const mode of ['reject', 'empty-object', 'empty-array']) {
    const h = createNotesPanelHarness({
      customFetch(call) {
        if (call.method === 'PATCH' && call.keepalive) {
          if (mode === 'reject') return Promise.reject(new TypeError('Failed to fetch'))
          if (mode === 'empty-object') return Promise.resolve({ ok: true, status: 200, json: async () => ({}) })
          return Promise.resolve({ ok: true, status: 200, json: async () => [] })
        }
        return undefined
      },
    })
    h.render()
    await settle()
    h.root.flush()

    h.typeIn('Speaker notes', `Keepalive unacked (${mode})`)
    h.triggerHidden()
    await settle()
    h.root.flush()

    assert.equal(h.patches().length, 1)
    assert.equal(h.patches()[0].keepalive, true)
    assert.doesNotMatch(h.statusText(), /Saved/, `${mode}: must NEVER report Saved without ack`)
    assert.match(h.statusText(), /Not saved/)
    assert.equal(h.currentDirty(), true, `${mode}: still dirty after unacked keepalive`)
    assert.equal(h.versionSteps.length, 0)

    h.unmount()
  }
})

await check('dirtyUnload: hidden keepalive SKIPPED (0 fetches, never falsely acked) for >=60 KB, multi-slide, busy, and missing updatedAt; newer edit during keepalive preserved', async () => {
  // 1) >= 60 KB skipped
  {
    const h = createNotesPanelHarness()
    h.render()
    await settle()
    h.root.flush()
    h.typeIn('Speaker notes', 'A'.repeat(60_500))
    h.triggerHidden()
    await settle()
    h.root.flush()
    assert.equal(h.patches().length, 0, '>=60 KB must skip keepalive')
    assert.doesNotMatch(h.statusText(), /Saved/)
    assert.equal(h.currentDirty(), true, 'beforeunload stays armed for >=60 KB note')
    h.unmount()
  }

  // 2) Multiple dirty slides (>1 PATCH) skipped
  {
    const h = createNotesPanelHarness()
    h.render()
    await settle()
    h.root.flush()
    h.typeIn('Speaker notes', 'Slide 0 edit')
    h.render({ currentSlideIndex: 1 })
    h.typeIn('Speaker notes', 'Slide 1 edit')
    h.triggerHidden()
    await settle()
    h.root.flush()
    assert.equal(h.patches().length, 0, 'multi-slide backlog is not a single PATCH')
    assert.equal(h.currentDirty(), true)
    h.unmount()
  }

  // 3) Missing updatedAt baseline (not ready) skipped
  {
    let releaseGet = null
    const h = createNotesPanelHarness({
      customFetch(call, { stored }) {
        if (call.method === 'GET') {
          return new Promise((resolve) => {
            releaseGet = () => resolve({ ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(stored)) })
          })
        }
        return undefined
      },
    })
    h.render()
    h.typeIn('Speaker notes', 'Typed before GET resolved')
    h.triggerHidden()
    await settle()
    assert.equal(h.patches().length, 0, 'not ready (no updatedAt) skips keepalive')
    assert.equal(h.currentDirty(), true)
    releaseGet?.()
    await settle()
    h.unmount()
  }

  // 4) Newer edit typed WHILE keepalive PATCH is in flight is preserved & drained after keepalive acks
  {
    let releaseKa = null
    const h = createNotesPanelHarness({
      customFetch(call, { stored, nextVersion }) {
        if (call.method === 'PATCH' && call.keepalive) {
          return new Promise((resolve) => {
            releaseKa = () => {
              const after = nextVersion()
              stored.updated_at = after
              stored.slides[0].speaker_notes = call.body.speaker_notes
              resolve({ ok: true, status: 200, json: async () => ({ ok: true, slide_id: 'slide_a0', updated_at: after }) })
            }
          })
        }
        return undefined
      },
    })
    h.render()
    await settle()
    h.root.flush()
    h.typeIn('Speaker notes', 'v1 before hide')
    h.triggerHidden()
    assert.equal(h.patches().length, 1)
    assert.equal(h.patches()[0].keepalive, true)

    // User returns and types v2 before keepalive acks
    h.triggerVisible()
    h.typeIn('Speaker notes', 'v2 typed during keepalive')
    releaseKa()
    await settle()
    h.root.flush()

    // Follow-up drain saves v2 cleanly!
    assert.equal(h.patches().length, 2)
    assert.equal(h.patches()[1].keepalive, false)
    assert.equal(h.stored.slides[0].speaker_notes, 'v2 typed during keepalive')
    h.unmount()
  }
})

// ============================================================================
// 5. Negative-control mutants
// ============================================================================
console.log('5. Negative-control mutants')

await check('7 load-bearing mutants caught RED (409 baseline check, attemptedExpected, 60 KB cap, beforeunload, Row 1 lost answer, Row 4 waiting reconcile, Row 8 404 drop)', async () => {
  const panelSrc = readFile(NOTES_SAVE_055_PANEL)
  const viewerSrc = readFile(NOTES_SAVE_055_VIEWER)

  // Mutant 1: remove initial baseline equality check -> foreign-tab conflict would retry & overwrite
  const m1Src = panelSrc.replace(
    'if (fieldValuesEqual(field, serverValue, initial)) {\n      return { kind: \'safe-retry\' }\n    }\n    return { kind: \'conflict\', serverValue: cloneFieldValue(serverValue) }',
    'return { kind: \'safe-retry\' }',
  )
  assert.notEqual(m1Src, panelSrc)
  const m1 = createNotesPanelHarness({ panelSourceOverride: m1Src })
  m1.render(); await settle(); m1.root.flush()
  m1.stored.slides[0].speaker_notes = 'Foreign edit'
  m1.stored.updated_at = m1.nextVersion()
  m1.typeIn('Speaker notes', 'Local clobber')
  await m1.clock.advance(800)
  assert.equal(m1.stored.slides[0].speaker_notes, 'Local clobber', 'mutant 1 clobbers foreign edit and is caught')
  m1.unmount()

  // Mutant 2: emit stale `expected` instead of `attemptedExpected` -> wrong before pair on 409 retry
  const m2Src = panelSrc.replaceAll('before: attemptedExpected,', 'before: expected,')
  assert.notEqual(m2Src, panelSrc)
  const m2 = createNotesPanelHarness({ panelSourceOverride: m2Src })
  m2.render(); await settle(); m2.root.flush()
  const m2t0 = m2.stored.updated_at
  const m2t1 = m2.nextVersion()
  m2.stored.updated_at = m2t1
  m2.typeIn('Speaker notes', 'Retry note')
  await m2.clock.advance(800)
  assert.equal(m2.versionSteps[0].before, m2t0, 'mutant 2 emits stale before=T0 instead of T1 and is caught')
  m2.unmount()

  // Mutant 3: disable 60 KB keepalive guard in panel -> tries keepalive on >=60 KB
  const m3Src = panelSrc.replace(
    'if (narrationPayloadByteLength(singleJob.fields, expected) >= NARRATION_KEEPALIVE_MAX_BYTES) {',
    'if (false) {',
  )
  assert.notEqual(m3Src, panelSrc)
  const m3 = createNotesPanelHarness({ panelSourceOverride: m3Src })
  m3.render(); await settle(); m3.root.flush()
  m3.typeIn('Speaker notes', 'Z'.repeat(60_500))
  m3.triggerHidden()
  await settle()
  m3.root.flush()
  assert.match(m3.statusText(), /Not saved/, 'mutant 3 enters keepalive path instead of skipping cleanly')
  m3.unmount()

  // Mutant 4: remove notesDirtyOrInFlightRef from beforeunload binding -> fails dirtyUnload
  const m4Src = viewerSrc.replace('notesDirtyOrInFlightRef.current\n      || canvasSavingRef.current', 'false\n      || canvasSavingRef.current')
  assert.notEqual(m4Src, viewerSrc)
  const m4 = createViewer055Harness({ viewerSource: m4Src })
  m4.ctx.handleNotesDirtyStateChange(true)
  assert.equal(m4.listeners.beforeunload.size, 0, 'mutant 4 fails to bind beforeunload for notes and is caught')
  m4.unmount()

  // Mutant 5 (Row 1): disable server===submitted and unackedSent recognition -> lost answer falsely locks as conflict
  const m5Src = panelSrc
    .replace(
      "if (fieldValuesEqual(field, serverValue, submittedValue)) {\n    return { kind: 'already-saved', serverValue: cloneFieldValue(serverValue) }\n  }",
      'if (false) {}',
    )
    .replace(
      "if (unacked !== undefined && fieldValuesEqual(field, serverValue, unacked)) {\n    return { kind: 'safe-retry', recoveredUnacked: cloneFieldValue(serverValue) }\n  }",
      'if (false) {}',
    )
  assert.notEqual(m5Src, panelSrc)
  let m5Dropped = false
  const m5 = createNotesPanelHarness({
    panelSourceOverride: m5Src,
    customFetch(call, { stored, nextVersion }) {
      if (call.method === 'PATCH' && !m5Dropped) {
        m5Dropped = true
        stored.slides[0].speaker_notes = call.body.speaker_notes
        stored.updated_at = nextVersion()
        return Promise.reject(new TypeError('Lost answer'))
      }
      return undefined
    },
  })
  m5.render(); await settle(); m5.root.flush()
  m5.typeIn('Speaker notes', 'Lost answer draft')
  await m5.clock.advance(800)
  await m5.clock.advance(700)
  m5.root.flush()
  assert.match(m5.statusText(), /Conflict/i, 'mutant 5 falsely locks lost-answer save as conflict and is caught')
  m5.unmount()

  // Mutant 6 (Row 4): skip reconcileOtherWaitingSlides on 409 -> Slide 2 silently overwrites foreign edit
  const m6Src = panelSrc.replace(
    'const rec1 = reconcileOtherWaitingSlides(saver, fresh, freshUpdatedAt, remainingJobs)\n          if (rec1.foundConflict) hadConflict = true\n          if (rec1.savedAny) savedAny = true',
    'if (false) {}',
  )
  assert.notEqual(m6Src, panelSrc)
  const m6 = createNotesPanelHarness({ panelSourceOverride: m6Src })
  m6.render(); await settle(); m6.root.flush()
  m6.typeIn('Speaker notes', 'Local S1')
  m6.render({ currentSlideIndex: 1 })
  m6.typeIn('Speaker notes', 'Local S2 clobber')
  m6.stored.slides[1].speaker_notes = 'Foreign S2'
  m6.stored.updated_at = m6.nextVersion()
  await m6.clock.advance(800)
  m6.root.flush()
  assert.equal(m6.stored.slides[1].speaker_notes, 'Local S2 clobber', 'mutant 6 clobbers Slide 2 foreign edit and is caught')
  m6.unmount()

  // Mutant 7 (Row 8): disable 404 deleted-slide drop -> stays stuck Not saved & dirty
  const m7Src = panelSrc.replace(
    'if (result.status === 404) {\n          const dropped = await handleDeleted404(job.slideId, remainingJobs)\n          if (dropped) continue\n        }',
    'if (false) {}',
  )
  assert.notEqual(m7Src, panelSrc)
  const m7 = createNotesPanelHarness({
    panelSourceOverride: m7Src,
    customFetch(call, { stored }) {
      if (call.method === 'PATCH' && !stored.slides.some((s) => s.slide_id === 'slide_a0')) {
        return { ok: false, status: 404, json: async () => ({ detail: 'Slide not found' }) }
      }
      return undefined
    },
  })
  m7.render(); await settle(); m7.root.flush()
  m7.typeIn('Speaker notes', 'Note on deleted slide')
  m7.stored.slides = m7.stored.slides.slice(1)
  await m7.clock.advance(800)
  await m7.clock.advance(3000)
  m7.root.flush()
  assert.equal(m7.currentDirty(), true, 'mutant 7 stays stuck dirty on 404 deleted slide and is caught')
  m7.unmount()
})

// ============================================================================
// 6. studio-055-notes-save-strip.mjs exact recovery & drift/duplicate RED
// ============================================================================
console.log('6. studio-055-notes-save-strip.mjs exact recovery & drift/duplicate proofs')

await check('stripNotesSave055 recovers base byte-for-byte for all 3 product files and composes with stripVersionCheck060 / strip020OwnerChain / stripBuildGuard054', () => {
  const repaired054 = '2315f0985648c11afe7dbbabaa06e1fee29fb884'
  for (const rel of NOTES_SAVE_055_FILES) {
    const baseCommit = rel === NOTES_SAVE_055_VIEWER ? repaired054 : NOTES_SAVE_055_BASE_COMMIT
    const baseText = execFileSync('git', ['show', `${baseCommit}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    const after055 = stripVersionCheck060(rel, readFile(rel))
    const peeled055 = stripNotesSave055(rel, after055)
    const peeled = rel === NOTES_SAVE_055_CLIENT ? strip020OwnerChain(rel, peeled055) : peeled055
    assert.equal(peeled, baseText, `${rel} must recover ${baseCommit.slice(0, 8)} byte-for-byte`)
    const edited = `${after055}\n// unrelated-edit-sentinel\n`
    assert.notEqual(stripNotesSave055(rel, edited), baseText)
    assert.ok(stripNotesSave055(rel, edited).endsWith('\n// unrelated-edit-sentinel\n'))
    assert.throws(() => stripNotesSave055(rel, peeled055), { code: 'ERR_ASSERTION' })
  }
  assert.equal(stripNotesSave055('lib/unrelated.ts', 'hello'), 'hello')

  // Composition with stripBuildGuard054 recovers ecdeff44 byte-for-byte for components/presentation-viewer.tsx
  const ecdeff44 = 'ecdeff44103504eb1c487b54081c88dfd20357c8'
  const baseViewer = execFileSync('git', ['show', `${ecdeff44}:${NOTES_SAVE_055_VIEWER}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
  const composedViewer = stripBuildGuard054(NOTES_SAVE_055_VIEWER, stripNotesSave055(NOTES_SAVE_055_VIEWER, stripVersionCheck060(NOTES_SAVE_055_VIEWER, readFile(NOTES_SAVE_055_VIEWER))))
  assert.equal(composedViewer, baseViewer, 'stripBuildGuard054(stripNotesSave055(presentation-viewer.tsx)) must recover ecdeff44 byte-for-byte')
})

await check('every hunk in NOTES_SAVE_055_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {
  for (const [rel, pairs] of Object.entries(NOTES_SAVE_055_PAIRS)) {
    const current = stripVersionCheck060(rel, readFile(rel))
    for (const [after, _before, label] of pairs) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const broken = `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`
      const drifted = current.replace(after, () => broken)
      assert.notEqual(drifted, current, `${rel} :: ${label} drift setup must change text`)
      assert.throws(() => stripNotesSave055(rel, drifted), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} drift must fail`)
      const duplicated = `${current}\n${after}`
      assert.throws(() => stripNotesSave055(rel, duplicated), { code: 'ERR_ASSERTION' }, `${rel} :: ${label} duplicate must fail`)
    }
  }
})

// ============================================================================
// 7. CA2-2434 §B — Individual 8-Row Proofs Against Local HTTP Layout Server
// ============================================================================
console.log('7. CA2-2434 §B — Individual 8-row proofs against real local HTTP Layout server')

const waitRealHttp = async (ms = 25) => {
  await new Promise((r) => setTimeout(r, ms))
  await settle(8)
}

await check('CA2-2434 Row 1 (HTTP): lost answer on save that arrived -> 409 sees server === sent -> treated as saved (no lock); newer draft typed before retry also converges', async () => {
  // 1A: Exact lost answer (TCP drop after server commit) -> retry 409 sees our own text -> saved!
  {
    let dropFirstPatch = true
    const srv = await startLocalLayoutServer({
      onRequest({ req, entry, decks, nextVersion }) {
        if (entry.method === 'PATCH' && dropFirstPatch) {
          dropFirstPatch = false
          const deck = decks.get('deck-http-055')
          const slide = deck.slides.find((s) => s.slide_id === 'slide_a0')
          slide.speaker_notes = entry.body.speaker_notes
          deck.updated_at = nextVersion()
          req.socket.destroy()
          return true
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      h.typeIn('Speaker notes', 'Saved despite lost HTTP answer')
      await h.clock.advance(800)
      await waitRealHttp()
      await h.clock.advance(700)
      await waitRealHttp()
      h.root.flush()

      assert.equal(srv.deck.slides[0].speaker_notes, 'Saved despite lost HTTP answer')
      assert.equal(h.fieldConflictNode('notes'), null, 'must NOT lock as conflict')
      assert.doesNotMatch(h.statusText(), /Conflict/i)
      assert.equal(h.currentDirty(), false, 'dirty / beforeunload cleared once confirmed via 409 match')

      // Subsequent edit saves cleanly with advanced saver.updatedAt!
      h.typeIn('Speaker notes', 'Follow-up edit after lost answer')
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides[0].speaker_notes, 'Follow-up edit after lost answer')
      assert.equal(h.currentDirty(), false)
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // 1B: Lost answer on v1, user types v2 before retry -> retry recognizes v1 as own unacked send and saves v2 cleanly!
  {
    let dropFirstPatch = true
    const srv = await startLocalLayoutServer({
      onRequest({ req, entry, decks, nextVersion }) {
        if (entry.method === 'PATCH' && dropFirstPatch) {
          dropFirstPatch = false
          const deck = decks.get('deck-http-055')
          const slide = deck.slides.find((s) => s.slide_id === 'slide_a0')
          slide.speaker_notes = entry.body.speaker_notes
          deck.updated_at = nextVersion()
          req.socket.destroy()
          return true
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      h.typeIn('Speaker notes', 'Lost v1')
      await h.clock.advance(800)
      await waitRealHttp()
      // User types v2 while waiting for retry backoff
      h.typeIn('Speaker notes', 'Newer v2 after lost v1')
      await h.clock.advance(900)
      await waitRealHttp()
      h.root.flush()

      assert.equal(srv.deck.slides[0].speaker_notes, 'Newer v2 after lost v1')
      assert.equal(h.fieldConflictNode('notes'), null)
      assert.equal(h.currentDirty(), false)
      h.unmount()
    } finally {
      await srv.close()
    }
  }
})

await check('CA2-2434 Row 2 (HTTP): two (and three) concurrent non-note writes during one save -> back in queue with fresh updatedAt, NO lock, converges to 200', async () => {
  let concurrentBumpsLeft = 3
  const srv = await startLocalLayoutServer({
    onRequest({ entry, decks, nextVersion }) {
      if (entry.method === 'PATCH' && concurrentBumpsLeft > 0) {
        concurrentBumpsLeft -= 1
        // Simulate running build / canvas save bumping updated_at while notes stays unchanged!
        decks.get('deck-http-055').updated_at = nextVersion()
      }
      return false
    },
  })
  try {
    const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
    h.render()
    await waitRealHttp()
    h.root.flush()

    h.typeIn('Speaker notes', 'Survives 3 concurrent writes')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.equal(h.fieldConflictNode('notes'), null, 'NO conflict lock after 2nd 409 when notes untouched')
    assert.doesNotMatch(h.statusText(), /Conflict/i)
    assert.equal(h.toasts.length, 0)

    await h.clock.advance(800)
    await waitRealHttp()
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()

    assert.equal(srv.deck.slides[0].speaker_notes, 'Survives 3 concurrent writes')
    assert.equal(h.fieldConflictNode('notes'), null)
    assert.equal(h.currentDirty(), false)
    assert.equal(h.toasts.length, 0)
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('CA2-2434 Row 3 (HTTP): typing on slide with unknown start value + empty server field -> safe, saves; non-empty server field -> conflicts safely', async () => {
  // 3A: Unknown start value + empty server fields -> safe, saves cleanly even across 409!
  {
    let releaseInitialGet = null
    let holdFirstGet = true
    const srv = await startLocalLayoutServer({
      slides: [
        { slide_id: 'slide_empty', script: '', speaker_notes: null, references: [] },
      ],
      async onRequest({ entry }) {
        if (entry.method === 'GET' && holdFirstGet) {
          holdFirstGet = false
          await new Promise((r) => { releaseInitialGet = r })
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({
        presentationId: 'deck-http-055',
        layoutBaseUrl: srv.baseUrl,
        slides: [{ slide_id: 'slide_empty', script: '', speaker_notes: '', references: [] }],
      })
      h.render()
      await waitRealHttp(15)
      // Type BEFORE initial GET finishes (start value unknown for slide_empty:notes!)
      h.typeIn('Speaker notes', 'Typed before start value known')
      // Release initial GET (editedFieldsRef already holds slide_empty:notes, so baseline stays undefined!)
      releaseInitialGet?.()
      await waitRealHttp()
      // Concurrent write bumps updated_at -> PATCH hits 409!
      srv.deck.updated_at = srv.nextVersion()

      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()

      assert.equal(srv.deck.slides[0].speaker_notes, 'Typed before start value known', 'unknown start + empty server must save')
      assert.equal(h.fieldConflictNode('notes'), null)
      assert.equal(h.currentDirty(), false)
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // 3B: Negative control — unknown start value + NON-EMPTY server field -> locks ONLY that field!
  {
    let releaseInitialGet = null
    let holdFirstGet = true
    const srv = await startLocalLayoutServer({
      slides: [
        { slide_id: 'slide_nonempty', script: '', speaker_notes: 'Pre-existing server note', references: [] },
      ],
      async onRequest({ entry }) {
        if (entry.method === 'GET' && holdFirstGet) {
          holdFirstGet = false
          await new Promise((r) => { releaseInitialGet = r })
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({
        presentationId: 'deck-http-055',
        layoutBaseUrl: srv.baseUrl,
        slides: [{ slide_id: 'slide_nonempty', script: '', speaker_notes: '', references: [] }],
      })
      h.render()
      await waitRealHttp(15)
      h.typeIn('Speaker notes', 'Draft over unknown non-empty')
      releaseInitialGet?.()
      await waitRealHttp()
      srv.deck.updated_at = srv.nextVersion()

      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()

      assert.equal(srv.deck.slides[0].speaker_notes, 'Pre-existing server note', 'non-empty server note must NOT be overwritten')
      assert.ok(h.fieldConflictNode('notes'), 'must conflict when unknown start value meets non-empty server')
      assert.ok(h.conflictButton('keep-mine', 'notes'))
      assert.ok(h.conflictButton('use-other', 'notes'))
      h.unmount()
    } finally {
      await srv.close()
    }
  }
})

await check('CA2-2434 Row 4 (HTTP): Slides 1 & 2 waiting, second tab edits Slide 2 -> Slide 1 409 checks ALL waiting slides BEFORE advancing updatedAt (Slide 2 NOT overwritten)', async () => {
  const srv = await startLocalLayoutServer()
  try {
    const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
    h.render()
    await waitRealHttp()
    h.root.flush()

    // Local user edits Slide 1 and Slide 2 before debounce fires
    h.typeIn('Speaker notes', 'Local Slide 1 note')
    h.render({ currentSlideIndex: 1 })
    h.typeIn('Speaker notes', 'Local Slide 2 note')

    // Second tab writes to Slide 2 via real HTTP PATCH!
    const tab2Res = await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_b1/narration`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speaker_notes: 'SECOND TAB SLIDE 2', expected_updated_at: srv.deck.updated_at }),
    })
    assert.equal(tab2Res.status, 200)

    // Debounce fires: Slide 1 hits 409, fetches fresh, checks ALL waiting slides (catching Slide 2 BEFORE advancing updatedAt!),
    // safely retries Slide 1 -> 200, and sends ZERO PATCHes to Slide 2!
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()

    assert.equal(srv.deck.slides[0].speaker_notes, 'Local Slide 1 note', 'Slide 1 saved cleanly')
    assert.equal(srv.deck.slides[1].speaker_notes, 'SECOND TAB SLIDE 2', 'Slide 2 foreign edit MUST NOT be overwritten')
    const slide2PanelPatches = h.patches().filter((c) => c.url.includes('/slide_b1/narration'))
    assert.equal(slide2PanelPatches.length, 0, 'Slide 2 caught on Slide 1 409 -> 0 overwrite PATCHes sent to Slide 2')
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Local Slide 2 note', 'Slide 2 draft kept')
    assert.ok(h.fieldConflictNode('notes'), 'Slide 2 notes shows conflict buttons')
    assert.ok(h.conflictButton('keep-mine', 'notes'))
    assert.ok(h.conflictButton('use-other', 'notes'))
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('CA2-2434 Row 5 (HTTP): clearing edited mark once confirmed shows later foreign change cleanly; mid-flight typing survives; empty save does not resurrect WS notes', async () => {
  const srv = await startLocalLayoutServer()
  try {
    const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
    h.render()
    await waitRealHttp()
    h.root.flush()

    // 5A: Edit & save Slide 0 -> confirmed -> edited mark cleared!
    h.typeIn('Speaker notes', 'Saved v1')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.equal(srv.deck.slides[0].speaker_notes, 'Saved v1')

    // Second tab writes a later change via real HTTP
    const tab2 = await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_a0/narration`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speaker_notes: 'Later change from second tab', expected_updated_at: srv.deck.updated_at }),
    })
    assert.equal(tab2.status, 200)

    // Trigger authoritative refresh (e.g. slide added) -> because edited mark was cleared,
    // the later foreign change IS shown cleanly instead of staying hidden forever!
    srv.deck.slides.push({ slide_id: 'slide_d3', script: '', speaker_notes: '', references: [] })
    h.render({
      slideStructure: { slides: srv.deck.slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) },
    })
    await waitRealHttp()
    h.root.flush()
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Later change from second tab', 'later foreign change MUST be shown after prior save confirmed')

    // 5B: Clearing notes to empty string and saving must NOT resurrect stale wsNotesByIndex!
    h.typeIn('Speaker notes', '')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.equal(srv.deck.slides[0].speaker_notes, '')
    assert.equal(h.textareaByLabel('Speaker notes').props.value, '', 'empty saved note must NOT resurrect stale WS note')

    h.unmount()
  } finally {
    await srv.close()
  }

  // 5C: Newer edit typed WHILE v1 is in flight survives v1 confirmation!
  let releaseV1 = null
  let holdV1 = true
  const srv2 = await startLocalLayoutServer({
    async onRequest({ entry }) {
      if (entry.method === 'PATCH' && holdV1) {
        holdV1 = false
        await new Promise((r) => { releaseV1 = r })
      }
      return false
    },
  })
  try {
    const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv2.baseUrl, slides: srv2.deck.slides })
    h.render()
    await waitRealHttp()
    h.root.flush()

    h.typeIn('Speaker notes', 'In-flight v1')
    await h.clock.advance(800)
    await waitRealHttp(15)
    assert.ok(releaseV1, 'v1 PATCH in flight')

    // User types v2 while v1 is in flight
    h.typeIn('Speaker notes', 'Newer v2 typed during v1 flight')
    releaseV1()
    await waitRealHttp()
    await h.clock.advance(900)
    await waitRealHttp()
    h.root.flush()

    assert.equal(srv2.deck.slides[0].speaker_notes, 'Newer v2 typed during v1 flight', 'newer draft must survive v1 ack and save')
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Newer v2 typed during v1 flight')
    assert.equal(h.currentDirty(), false)
    h.unmount()
  } finally {
    await srv2.close()
  }
})

await check('CA2-2434 Row 6 (HTTP): per-field lock ONLY on differing field + "Keep mine" (guarding newer foreign change) + "Use the other text" + "Reload deck"', async () => {
  // 6A & 6B: Per-field lock (notes conflicts, script saves cleanly!) + "Keep mine" checks against newer foreign change!
  {
    const srv = await startLocalLayoutServer()
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      // User edits BOTH notes and script on Slide 0
      h.typeIn('Speaker notes', 'My local notes')
      h.typeIn('Slide script', 'My local script')

      // Second tab edits ONLY speaker_notes on Slide 0 (script untouched!)
      const r1 = await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_a0/narration`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speaker_notes: 'Other tab notes v1', expected_updated_at: srv.deck.updated_at }),
      })
      assert.equal(r1.status, 200)

      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()

      // Script SAVED cleanly! ONLY notes is locked!
      assert.equal(srv.deck.slides[0].script, 'My local script', 'non-conflicting script field must STILL save')
      assert.equal(srv.deck.slides[0].speaker_notes, 'Other tab notes v1', 'conflicting notes field NOT overwritten')
      assert.ok(h.fieldConflictNode('notes'), 'notes tab shows conflict bar')
      assert.equal(h.fieldConflictNode('script'), null, 'script tab MUST NOT be locked')
      assert.equal(h.fieldConflictNode('references'), null, 'references tab MUST NOT be locked')
      assert.equal(textOf(h.conflictButton('keep-mine', 'notes')), 'Keep mine')
      assert.equal(textOf(h.conflictButton('use-other', 'notes')), 'Use the other text')

      // Typing into unlocked references while notes is conflicted STILL saves!
      h.typeIn('Slide references', 'Ref A1\nRef A2')
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.deepEqual(plain(srv.deck.slides[0].references), ['Ref A1', 'Ref A2'], 'unlocked references field saves while notes is conflicted')

      // Before user clicks "Keep mine", second tab writes a NEWER conflicting edit (v2)!
      const r2 = await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_a0/narration`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speaker_notes: 'Other tab notes v2', expected_updated_at: srv.deck.updated_at }),
      })
      assert.equal(r2.status, 200)

      // First click on "Keep mine" targets v1's inspected stamp -> hits 409 -> sees v2 !== v1 -> MUST ask again, NOT silently overwrite v2!
      h.conflictButton('keep-mine', 'notes').props.onClick()
      h.root.flush()
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides[0].speaker_notes, 'Other tab notes v2', 'new conflicting change v2 must NOT be silently overwritten')
      assert.ok(h.fieldConflictNode('notes'), 'still asks for a choice after v2 arrived')
      assert.match(textOf(h.fieldConflictNode('notes')), /Other tab notes v2/)

      // Second click on "Keep mine" (now knowing v2!) -> succeeds 200, clears conflict, unbinds beforeunload!
      h.conflictButton('keep-mine', 'notes').props.onClick()
      h.root.flush()
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides[0].speaker_notes, 'My local notes', 'explicit Keep mine against v2 succeeds')
      assert.equal(h.fieldConflictNode('notes'), null, 'conflict cleared after Keep mine')
      assert.equal(h.currentDirty(), false, 'beforeunload unbound after Keep mine')
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // 6C: "Use the other text" adopts ONLY that field and unlocks cleanly
  {
    const srv = await startLocalLayoutServer()
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      h.typeIn('Speaker notes', 'Draft to discard')
      await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_a0/narration`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speaker_notes: 'Adopted other text', expected_updated_at: srv.deck.updated_at }),
      })

      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.ok(h.conflictButton('use-other', 'notes'))

      // Click "Use the other text"
      h.conflictButton('use-other', 'notes').props.onClick()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Adopted other text')
      assert.equal(h.fieldConflictNode('notes'), null)
      assert.equal(h.currentDirty(), false)
      assert.equal(h.textareaByLabel('Slide script').props.value, 'Script A', 'other fields untouched')

      // Typing after "Use the other text" saves cleanly!
      h.typeIn('Speaker notes', 'Adopted other text + mine')
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides[0].speaker_notes, 'Adopted other text + mine')
      assert.equal(h.currentDirty(), false)
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // 6D: Studio's "Reload deck" (deckReloadKey changes for same deck) clears conflict lock cleanly!
  {
    const srv = await startLocalLayoutServer()
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render({ deckReloadKey: `${srv.baseUrl}/p/deck-http-055?refresh=1` })
      await waitRealHttp()
      h.root.flush()

      h.typeIn('Speaker notes', 'Conflicted draft before Reload deck')
      await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_a0/narration`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speaker_notes: 'Fresh server after Reload deck', expected_updated_at: srv.deck.updated_at }),
      })
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.ok(h.fieldConflictNode('notes'))
      assert.equal(h.currentDirty(), true)

      // User clicks Studio's "Reload deck" -> approvedIframeNavigationUrl / deckReloadKey changes!
      h.render({ deckReloadKey: `${srv.baseUrl}/p/deck-http-055?refresh=2` })
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.fieldConflictNode('notes'), null, 'Reload deck clears conflict lock')
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Fresh server after Reload deck')
      assert.equal(h.currentDirty(), false, 'beforeunload unbound after Reload deck')
      h.unmount()
    } finally {
      await srv.close()
    }
  }
})

await check('CA2-2434 Row 7 (HTTP + Viewer JSX): Present fullscreen hides SlideNotesPanel without unmounting; kept draft, pending queue, and conflict survive exit', async () => {
  // Verify PresentationViewer JSX keeps SlideNotesPanel unconditionally mounted with hidden={isFullscreen}
  const viewerSrc = readFile(NOTES_SAVE_055_VIEWER)
  assert.doesNotMatch(viewerSrc, /\{!isFullscreen\s*&&\s*\(\s*<SlideNotesPanel/, 'SlideNotesPanel must NOT be conditionally unmounted on isFullscreen')
  assert.match(viewerSrc, /<SlideNotesPanel[\s\S]*?hidden=\{isFullscreen\}/, 'PresentationViewer must pass hidden={isFullscreen} to SlideNotesPanel')

  const srv = await startLocalLayoutServer()
  try {
    const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
    h.render({ hidden: false })
    await waitRealHttp()
    h.root.flush()

    // Create a conflict on Slide 0 notes AND a pending draft on Slide 1 notes
    h.typeIn('Speaker notes', 'Kept conflicted draft across Present')
    await hostFetch(`${srv.baseUrl}/api/presentations/deck-http-055/slides/slide_a0/narration`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speaker_notes: 'Other tab before Present', expected_updated_at: srv.deck.updated_at }),
    })
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.ok(h.fieldConflictNode('notes'))

    h.render({ currentSlideIndex: 1 })
    h.typeIn('Speaker notes', 'Pending Slide 1 draft across Present')
    h.render({ currentSlideIndex: 0 })

    // Enter fullscreen Present mode (hidden: true) — panel stays mounted, visually hidden!
    h.render({ hidden: true })
    assert.equal(h.handleNode()?.props.hidden, true)
    assert.equal(h.handleNode()?.props['aria-hidden'], true)
    assert.equal(h.handleNode()?.props.style?.display, 'none')
    assert.equal(h.panelNode()?.props.hidden, true)
    assert.equal(h.panelNode()?.props['aria-hidden'], true)
    assert.equal(h.panelNode()?.props.style?.display, 'none')

    // Exit fullscreen Present mode (hidden: false) — kept draft, conflict buttons, AND pending queue ALL survive!
    h.render({ hidden: false })
    assert.equal(h.handleNode()?.props.hidden, undefined)
    assert.equal(h.panelNode()?.props.hidden, undefined)
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Kept conflicted draft across Present')
    assert.ok(h.fieldConflictNode('notes'), 'conflict message & buttons survive Present')
    assert.ok(h.conflictButton('keep-mine', 'notes'))
    assert.ok(h.conflictButton('use-other', 'notes'))
    assert.equal(h.currentDirty(), true)

    // Slide 1 pending draft still drains cleanly after exiting Present!
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.equal(srv.deck.slides[1].speaker_notes, 'Pending Slide 1 draft across Present')
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('CA2-2434 Row 8 (HTTP): slide deleted while note waiting -> 404 confirmed gone drops entry cleanly (no retries, no stuck Not saved, beforeunload clears); unconfirmed 404 kept', async () => {
  // 8A: Real HTTP 404 + fresh GET confirms slide_a0 is gone -> dropped cleanly!
  {
    const srv = await startLocalLayoutServer()
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      h.typeIn('Speaker notes', 'Note for slide about to be deleted')
      assert.equal(h.currentDirty(), true)

      // Delete slide_a0 on server (real Layout returns 404 before checking updated_at!)
      srv.deck.slides = srv.deck.slides.filter((s) => s.slide_id !== 'slide_a0')
      srv.deck.updated_at = srv.nextVersion()

      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()

      assert.equal(h.patches().length, 1, '1 PATCH hit 404, confirmed gone, dropped cleanly')
      assert.doesNotMatch(h.statusText(), /Not saved/i, 'must NOT stay stuck on Not saved')
      assert.doesNotMatch(h.statusText(), /Saved/i, 'confirmed 404 drop with 0 saves must go idle, not flash Saved')
      assert.equal(h.toasts.length, 0, 'no endless failure toast for deleted slide')
      assert.equal(h.currentDirty(), false, 'beforeunload leave warning clears when nothing else is dirty')

      // Waiting past DRAIN_RETRY_MS triggers 0 further retries!
      await h.clock.advance(10_000)
      await waitRealHttp()
      assert.equal(h.patches().length, 1, '0 endless retries after deleted slide dropped')
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // 8B: Negative control — transient 404 where fresh GET STILL contains slide_a0 -> MUST NOT drop!
  {
    let returnSpurious404 = true
    const srv = await startLocalLayoutServer({
      onRequest({ entry, res }) {
        if (entry.method === 'PATCH' && returnSpurious404) {
          returnSpurious404 = false
          res.writeHead(404, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ detail: 'Transient proxy 404' }))
          return true
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-http-055', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      h.typeIn('Speaker notes', 'Must survive spurious 404')
      await h.clock.advance(800)
      await waitRealHttp()
      // Retries after backoff because fresh GET confirmed slide_a0 STILL exists -> saves 200!
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides[0].speaker_notes, 'Must survive spurious 404')
      assert.equal(h.currentDirty(), false)
      h.unmount()
    } finally {
      await srv.close()
    }
  }
})

// ============================================================================
// 8. REPAIR-GEMINI-C.md — Slide-Reorder Notes Sync Matrix (A/B/C Deck)
// ============================================================================
console.log('8. REPAIR-GEMINI-C.md — Slide-reorder notes sync matrix (A/B/C deck, unchanged count)')

function makeComposeReceipt(slideIds, currentVisualIndex) {
  return {
    success: true,
    action: 'composeGetState',
    real_slide_count: slideIds.length,
    visual_section_count: slideIds.length,
    total_visual_sections: slideIds.length,
    placeholders: [],
    current_placeholder_job_id: null,
    current_visual_index: currentVisualIndex,
    slides: slideIds.map((slide_id, index) => ({ slide_id, visual_index: index, layout_index: index })),
  }
}

await check('REPAIR-GEMINI-C reorder (HTTP + Viewer): A/B/C move A past B, then C across selected slide -> displayed note & PATCH ID follow moved slides with unchanged count', async () => {
  const srv = await startLocalLayoutServer({
    presentationId: 'deck-abc',
    slides: [
      { slide_id: 'slide_A', script: 'Script A', speaker_notes: 'Note A', references: ['Ref A'] },
      { slide_id: 'slide_B', script: 'Script B', speaker_notes: 'Note B', references: ['Ref B'] },
      { slide_id: 'slide_C', script: 'Script C', speaker_notes: 'Note C', references: ['Ref C'] },
    ],
  })
  try {
    let liveVisualIndex = 0
    const viewer = createViewerReorderHarness({
      presentationId: 'deck-abc',
      viewerOrigin: srv.baseUrl,
      initialSlides: srv.deck.slides,
      onSendCommand: async (action, params) => {
        if (action === 'reorderSlides') {
          const { from_index, to_index } = params
          const selectedBefore = srv.deck.slides[liveVisualIndex].slide_id
          const [moved] = srv.deck.slides.splice(from_index, 1)
          srv.deck.slides.splice(to_index, 0, moved)
          srv.deck.updated_at = srv.nextVersion()
          liveVisualIndex = srv.deck.slides.findIndex((s) => s.slide_id === selectedBefore)
          return { success: true }
        }
        if (action === 'composeGetState') {
          return makeComposeReceipt(srv.deck.slides.map((s) => s.slide_id), liveVisualIndex)
        }
        return { success: true }
      },
    })

    // Director's WS slideStructure stays STALE [A, B, C] (count === 3 throughout!)
    const staleWsStructure = {
      slides: [
        { slide_id: 'slide_A', speaker_notes: 'Note A' },
        { slide_id: 'slide_B', speaker_notes: 'Note B' },
        { slide_id: 'slide_C', speaker_notes: 'Note C' },
      ],
    }

    const h = createNotesPanelHarness({
      presentationId: 'deck-abc',
      layoutBaseUrl: srv.baseUrl,
      slides: srv.deck.slides,
    })
    const syncPanel = () => h.render({
      presentationId: viewer.state.presentationId,
      currentSlideIndex: Math.max(0, viewer.state.currentSlide - 1),
      slideStructure: staleWsStructure,
      slideOrderState: viewer.state.notesOrderState,
      onRequestOrderRefresh: viewer.ctx.handleRequestNotesOrderRefresh,
      onUnresolvedDraftsChange: viewer.ctx.handleNotesUnresolvedDraftsChange,
      onAuthoritativeOrder: viewer.ctx.handleNotesAuthoritativeOrder,
      onOrderConfirmed: viewer.ctx.handleNotesOrderConfirmed,
    })
    viewer.onOrderChange(syncPanel)
    syncPanel()
    await waitRealHttp()
    h.root.flush()
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note A')

    // Move 1: Move A (0) past B (1) -> [B, A, C]; selected slide A shifts 0 -> 1!
    await viewer.ctx.handleReorderSlides(0, 1)
    syncPanel()
    await waitRealHttp()
    h.root.flush()

    assert.equal(viewer.state.currentSlide, 2, 'currentSlide moved to 2 (index 1 = slide_A)')
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note A', 'displayed note follows slide_A')
    assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false, 'editing enabled once fresh GET matches live order')

    // Edit and save -> MUST PATCH slide_A (NOT slide_B)!
    h.typeIn('Speaker notes', 'Note A edited after move 1')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    const p1 = h.patches().at(-1)
    assert.ok(p1.url.endsWith('/slides/slide_A/narration'), `expected PATCH to slide_A, got ${p1.url}`)
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_A').speaker_notes, 'Note A edited after move 1')
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_B').speaker_notes, 'Note B')

    // Move 2: Move C (2) ACROSS selected slide A (1) to index 0 -> [C, B, A]; selected slide A shifts 1 -> 2!
    await viewer.ctx.handleReorderSlides(2, 0)
    syncPanel()
    await waitRealHttp()
    h.root.flush()

    assert.equal(viewer.state.currentSlide, 3, 'currentSlide updated to 3 (index 2 = slide_A) even though C crossed selected slide')
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note A edited after move 1', 'displayed note still follows slide_A')

    h.typeIn('Speaker notes', 'Note A edited after C crossed')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    const p2 = h.patches().at(-1)
    assert.ok(p2.url.endsWith('/slides/slide_A/narration'), `expected PATCH to slide_A, got ${p2.url}`)
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_A').speaker_notes, 'Note A edited after C crossed')
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_C').speaker_notes, 'Note C')

    // Check Slide 0 now shows C's note and PATCHes slide_C!
    viewer.state.currentSlide = 1
    syncPanel()
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note C')
    h.typeIn('Speaker notes', 'Note C edited at slot 0')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.ok(h.patches().at(-1).url.endsWith('/slides/slide_C/narration'))
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_C').speaker_notes, 'Note C edited at slot 0')

    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('REPAIR-GEMINI-C reorder (HTTP + Viewer): dirty note across move, rapid moves (first GET last), rejected move, timeout/mismatch + Retry, unresolved block, deck change & fullscreen', async () => {
  // Part A: Dirty note survives move & saves to stable ID; rapid moves drop stale first GET; rejected move keeps mapping
  {
    let holdGetNumber = -1
    let getCount = 0
    let releaseHeldGet = null
    let rejectNextReorder = false

    const srv = await startLocalLayoutServer({
      presentationId: 'deck-abc',
      slides: [
        { slide_id: 'slide_A', script: 'Script A', speaker_notes: 'Note A', references: [] },
        { slide_id: 'slide_B', script: 'Script B', speaker_notes: 'Note B', references: [] },
        { slide_id: 'slide_C', script: 'Script C', speaker_notes: 'Note C', references: [] },
      ],
      async onRequest({ entry, res, decks }) {
        if (entry.method === 'GET') {
          getCount += 1
          if (getCount === holdGetNumber) {
            const snapshot = JSON.stringify(decks.get('deck-abc'))
            await new Promise((r) => { releaseHeldGet = r })
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(snapshot)
            return true
          }
        }
        return false
      },
    })
    try {
      let liveVisualIndex = 0
      const viewer = createViewerReorderHarness({
        presentationId: 'deck-abc',
        viewerOrigin: srv.baseUrl,
        initialSlides: srv.deck.slides,
        onSendCommand: async (action, params) => {
          if (action === 'reorderSlides') {
            if (rejectNextReorder) {
              rejectNextReorder = false
              throw new Error('Reorder rejected by server')
            }
            const selectedBefore = srv.deck.slides[liveVisualIndex].slide_id
            const [moved] = srv.deck.slides.splice(params.from_index, 1)
            srv.deck.slides.splice(params.to_index, 0, moved)
            srv.deck.updated_at = srv.nextVersion()
            liveVisualIndex = srv.deck.slides.findIndex((s) => s.slide_id === selectedBefore)
            return { success: true }
          }
          if (action === 'composeGetState') {
            return makeComposeReceipt(srv.deck.slides.map((s) => s.slide_id), liveVisualIndex)
          }
          return { success: true }
        },
      })
      const staleWs = { slides: srv.deck.slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) }
      const h = createNotesPanelHarness({ presentationId: 'deck-abc', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      const syncPanel = (extra = {}) => h.render({
        presentationId: viewer.state.presentationId,
        currentSlideIndex: Math.max(0, viewer.state.currentSlide - 1),
        slideStructure: staleWs,
        slideOrderState: viewer.state.notesOrderState,
        onRequestOrderRefresh: viewer.ctx.handleRequestNotesOrderRefresh,
        onUnresolvedDraftsChange: viewer.ctx.handleNotesUnresolvedDraftsChange,
        onAuthoritativeOrder: viewer.ctx.handleNotesAuthoritativeOrder,
        onOrderConfirmed: viewer.ctx.handleNotesOrderConfirmed,
        ...extra,
      })
      viewer.onOrderChange(syncPanel)
      syncPanel()
      await waitRealHttp()
      h.root.flush()

      // 1) Dirty note on A during debounce, then move A past B -> draft stays on slide_A and saves to slide_A!
      h.typeIn('Speaker notes', 'Dirty draft on A before move')
      await viewer.ctx.handleReorderSlides(0, 1) // [B, A, C], A at index 1
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Dirty draft on A before move')
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_A').speaker_notes, 'Dirty draft on A before move')
      assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_B').speaker_notes, 'Note B')

      // 2) Two rapid moves where Move 1's GET arrives LAST -> stale Move 1 GET is DROPPED!
      // Current order: [B, A, C]. Move 1: C(2)->0 => [C, B, A]. Hold GET for Move 1!
      holdGetNumber = getCount + 1
      await viewer.ctx.handleReorderSlides(2, 0)
      syncPanel()
      await waitRealHttp(15)
      assert.ok(releaseHeldGet, 'Move 1 GET is held in flight')
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, true, 'blocked while Move 1 GET unconfirmed')

      // Rapid Move 2 BEFORE Move 1's GET returns: B(1)->2 => [C, A, B]!
      await viewer.ctx.handleReorderSlides(1, 2)
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false, 'Move 2 GET confirmed [C, A, B]')
      assert.equal(viewer.state.currentSlide, 2, 'slide_A is at index 1 (slide 2)')
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Dirty draft on A before move')

      // Now release stale Move 1 GET ([C, B, A]) LAST -> MUST BE DROPPED!
      releaseHeldGet()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Dirty draft on A before move', 'stale Move 1 GET dropped; still showing slide_A')
      h.typeIn('Speaker notes', 'Saved on slide_A after rapid moves')
      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.ok(h.patches().at(-1).url.endsWith('/slides/slide_A/narration'))
      assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_A').speaker_notes, 'Saved on slide_A after rapid moves')

      // 3) Rejected move keeps original mapping [C, A, B] cleanly!
      rejectNextReorder = true
      await viewer.ctx.handleReorderSlides(0, 2)
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false, 'rejected move restores original mapping')
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Saved on slide_A after rapid moves')

      // 4) Fullscreen preserves verified order & drafts after moves!
      syncPanel({ hidden: true })
      assert.equal(h.panelNode()?.props.hidden, true)
      syncPanel({ hidden: false })
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Saved on slide_A after rapid moves')

      // 5) Deck change resets order scope cleanly!
      srv.decks.set('deck-other', {
        id: 'deck-other',
        updated_at: '2027-01-01T15:00:00.000Z',
        slides: [{ slide_id: 'other_1', script: '', speaker_notes: 'Other deck note', references: [] }],
      })
      viewer.state.currentSlide = 1
      viewer.switchDeck('deck-other')
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Other deck note')
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)

      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // Part B: Timeout & missing confirmation / GET mismatch -> edits blocked, NEVER shows another slide's note, Retry recovers!
  {
    let timeoutReorder = true
    let mismatchGetOnce = false
    const srv = await startLocalLayoutServer({
      presentationId: 'deck-timeout',
      slides: [
        { slide_id: 'slide_A', script: '', speaker_notes: 'Note A', references: [] },
        { slide_id: 'slide_B', script: '', speaker_notes: 'Note B', references: [] },
        { slide_id: 'slide_C', script: '', speaker_notes: 'Note C', references: [] },
      ],
      onRequest({ entry, res, decks }) {
        if (entry.method === 'GET' && mismatchGetOnce) {
          mismatchGetOnce = false
          // Return stale order disagreeing with composeGetState!
          const stale = JSON.parse(JSON.stringify(decks.get('deck-timeout')))
          stale.slides = [stale.slides[1], stale.slides[0], stale.slides[2]]
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(stale))
          return true
        }
        return false
      },
    })
    try {
      let liveVisualIndex = 0
      const viewer = createViewerReorderHarness({
        presentationId: 'deck-timeout',
        viewerOrigin: srv.baseUrl,
        initialSlides: srv.deck.slides,
        onSendCommand: async (action, params) => {
          if (action === 'reorderSlides') {
            if (timeoutReorder) {
              timeoutReorder = false
              // Server actually moved A past B, but viewer timed out before confirming!
              const [moved] = srv.deck.slides.splice(params.from_index, 1)
              srv.deck.slides.splice(params.to_index, 0, moved)
              srv.deck.updated_at = srv.nextVersion()
              liveVisualIndex = 1
              throw new Error('Command timeout')
            }
            return { success: true }
          }
          if (action === 'composeGetState') {
            return makeComposeReceipt(srv.deck.slides.map((s) => s.slide_id), liveVisualIndex)
          }
          return { success: true }
        },
      })
      const h = createNotesPanelHarness({ presentationId: 'deck-timeout', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      const syncPanel = () => h.render({
        presentationId: viewer.state.presentationId,
        currentSlideIndex: Math.max(0, viewer.state.currentSlide - 1),
        slideStructure: { slides: [{ slide_id: 'slide_A' }, { slide_id: 'slide_B' }, { slide_id: 'slide_C' }] },
        slideOrderState: viewer.state.notesOrderState,
        onRequestOrderRefresh: viewer.ctx.handleRequestNotesOrderRefresh,
        onUnresolvedDraftsChange: viewer.ctx.handleNotesUnresolvedDraftsChange,
        onAuthoritativeOrder: viewer.ctx.handleNotesAuthoritativeOrder,
        onOrderConfirmed: viewer.ctx.handleNotesOrderConfirmed,
      })
      viewer.onOrderChange(syncPanel)
      syncPanel()
      await waitRealHttp()
      h.root.flush()

      // User has a kept draft on slide_A before timed-out move
      h.typeIn('Speaker notes', 'Kept draft on A across timeout')
      await viewer.ctx.handleReorderSlides(0, 1)
      syncPanel()
      h.root.flush()

      // Timed out -> editing blocked, never shows slide_B's note under this slide, Retry offered!
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, true, 'editing blocked after reorder timeout')
      assert.notEqual(h.textareaByLabel('Speaker notes').props.value, 'Note B', 'never show another slide note')
      assert.ok(h.orderRetryButton(), 'Retry button offered on unconfirmed order')

      // First Retry hits disagreeing GET order -> stays blocked with Retry!
      mismatchGetOnce = true
      await h.orderRetryButton().props.onClick()
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, true, 'stays blocked when fresh GET disagrees with live order')
      assert.ok(h.orderRetryButton(), 'Retry stays available on mismatch')

      // Second Retry agrees -> editing re-enabled AND kept draft on slide_A is right back!
      await h.orderRetryButton().props.onClick()
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false, 'editing enabled once live order agrees with fresh deck')
      assert.equal(h.orderRetryButton(), null)
      assert.equal(viewer.state.currentSlide, 2)
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Kept draft on A across timeout', 'kept draft restored on confirmed slide_A')

      await h.clock.advance(800)
      await waitRealHttp()
      h.root.flush()
      assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_A').speaker_notes, 'Kept draft on A across timeout')
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // Part C: Unresolved placeholder index blocks handleReorderSlides (never migrates across a move!)
  {
    let releaseGet = null
    const srv = await startLocalLayoutServer({
      presentationId: 'deck-unres',
      slides: [
        { slide_id: 'slide_A', script: '', speaker_notes: '', references: [] },
        { slide_id: 'slide_B', script: '', speaker_notes: '', references: [] },
      ],
      async onRequest({ entry }) {
        if (entry.method === 'GET' && !releaseGet) {
          await new Promise((r) => { releaseGet = r })
        }
        return false
      },
    })
    try {
      const viewer = createViewerReorderHarness({
        presentationId: 'deck-unres',
        viewerOrigin: srv.baseUrl,
        initialSlides: [],
      })
      const h = createNotesPanelHarness({ presentationId: 'deck-unres', layoutBaseUrl: srv.baseUrl, slides: [] })
      h.render({
        presentationId: 'deck-unres',
        currentSlideIndex: 0,
        slideStructure: { slides: [] },
        onUnresolvedDraftsChange: viewer.ctx.handleNotesUnresolvedDraftsChange,
      })
      await waitRealHttp(15)
      // User types before real slide_id resolves -> placeholder created -> notesHasUnresolvedIndexRef = true!
      h.typeIn('Speaker notes', 'Placeholder edit')
      assert.equal(viewer.ctx.notesHasUnresolvedIndexRef.current, true)

      // Attempt to reorder while placeholder exists -> BLOCKED (0 reorderSlides commands sent)!
      await viewer.ctx.handleReorderSlides(0, 1)
      assert.equal(viewer.sentCommands.length, 0, 'move MUST be blocked while unresolved placeholder exists')

      // Once initial GET resolves, placeholder migrates safely onto slide_A and unresolved clears!
      releaseGet?.()
      await waitRealHttp()
      h.root.flush()
      assert.equal(viewer.ctx.notesHasUnresolvedIndexRef.current, false, 'unresolved cleared after GET resolved')
      h.unmount()
    } finally {
      await srv.close()
    }
  }
})

await check('Regression (vr055c-notes #1, HTTP): rejected Move 2 after mismatched/unconfirmed verifying NEVER drops back to idle or leaks/PATCHes wrong slide', async () => {
  let failGet = false
  let rejectMode = null
  const srv = await startLocalLayoutServer({
    presentationId: 'deck-rej2',
    slides: [
      { slide_id: 'slide_A', script: 'Script A', speaker_notes: 'Note A', references: [] },
      { slide_id: 'slide_B', script: 'Script B', speaker_notes: 'Note B', references: [] },
      { slide_id: 'slide_C', script: 'Script C', speaker_notes: 'Note C', references: [] },
    ],
    onRequest({ entry, res }) {
      if (entry.method === 'GET' && failGet) {
        res.writeHead(503, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: 'Temporary GET failure' }))
        return true
      }
      return false
    },
  })
  try {
    let liveVisualIndex = 0
    const viewer = createViewerReorderHarness({
      presentationId: 'deck-rej2',
      viewerOrigin: srv.baseUrl,
      initialSlides: srv.deck.slides,
      onSendCommand: async (action, params) => {
        if (action === 'reorderSlides') {
          if (rejectMode === 'false') {
            rejectMode = null
            return { success: false }
          }
          if (rejectMode === 'throw') {
            rejectMode = null
            throw new Error('060 stale version guard rejected move')
          }
          const selectedBefore = srv.deck.slides[liveVisualIndex].slide_id
          const [moved] = srv.deck.slides.splice(params.from_index, 1)
          srv.deck.slides.splice(params.to_index, 0, moved)
          srv.deck.updated_at = srv.nextVersion()
          liveVisualIndex = srv.deck.slides.findIndex((s) => s.slide_id === selectedBefore)
          return { success: true }
        }
        if (action === 'composeGetState') {
          return makeComposeReceipt(srv.deck.slides.map((s) => s.slide_id), liveVisualIndex)
        }
        return { success: true }
      },
    })
    const staleWs = { slides: srv.deck.slides.map((s) => ({ slide_id: s.slide_id, speaker_notes: s.speaker_notes })) }
    const h = createNotesPanelHarness({ presentationId: 'deck-rej2', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
    const syncPanel = () => h.render({
      presentationId: viewer.state.presentationId,
      currentSlideIndex: Math.max(0, viewer.state.currentSlide - 1),
      slideStructure: staleWs,
      slideOrderState: viewer.state.notesOrderState,
      onRequestOrderRefresh: viewer.ctx.handleRequestNotesOrderRefresh,
      onUnresolvedDraftsChange: viewer.ctx.handleNotesUnresolvedDraftsChange,
      onAuthoritativeOrder: viewer.ctx.handleNotesAuthoritativeOrder,
      onOrderConfirmed: viewer.ctx.handleNotesOrderConfirmed,
    })
    viewer.onOrderChange(syncPanel)
    syncPanel()
    await waitRealHttp()
    h.root.flush()

    // Move 1: A(0)->1 -> [B, A, C], currentSlide=2 (slide_A), but GET fails -> verifying/mismatch!
    failGet = true
    await viewer.ctx.handleReorderSlides(0, 1)
    syncPanel()
    await waitRealHttp()
    h.root.flush()
    assert.equal(viewer.state.currentSlide, 2)
    assert.equal(h.textareaByLabel('Speaker notes').props.disabled, true, 'blocked after Move 1 GET failed')
    assert.notEqual(h.textareaByLabel('Speaker notes').props.value, 'Note B')
    assert.ok(h.orderRetryButton())

    // Move 2 rejected via { success: false } AND via thrown error while Move 1 is STILL unconfirmed!
    for (const mode of ['false', 'throw']) {
      rejectMode = mode
      await viewer.ctx.handleReorderSlides(1, 2)
      syncPanel()
      await waitRealHttp()
      h.root.flush()
      assert.equal(viewer.state.notesOrderState?.status, 'verifying', `${mode}: must NOT drop unconfirmed verifying back to idle`)
      assert.equal(h.textareaByLabel('Speaker notes').props.disabled, true, `${mode}: editing MUST stay blocked`)
      assert.notEqual(h.textareaByLabel('Speaker notes').props.value, 'Note B', `${mode}: must NEVER display Note B under slide_A`)
      assert.equal(h.typeIn('Speaker notes', 'Attempted wrong-slide edit'), false, `${mode}: typing rejected while blocked`)
      await h.clock.advance(1000)
      await waitRealHttp()
      assert.equal(h.patches().length, 0, `${mode}: 0 PATCHes sent to slide_B`)
      assert.ok(h.orderRetryButton(), `${mode}: Retry remains available`)
    }

    // Now GET recovers -> Retry confirms [B, A, C] -> displays Note A and PATCHes slide_A!
    failGet = false
    await h.orderRetryButton().props.onClick()
    syncPanel()
    await waitRealHttp()
    h.root.flush()
    assert.equal(h.textareaByLabel('Speaker notes').props.disabled, false)
    assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Note A')
    h.typeIn('Speaker notes', 'Safe edit on slide_A after recovery')
    await h.clock.advance(800)
    await waitRealHttp()
    h.root.flush()
    assert.ok(h.patches().at(-1).url.endsWith('/slides/slide_A/narration'))
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_A').speaker_notes, 'Safe edit on slide_A after recovery')
    assert.equal(srv.deck.slides.find((s) => s.slide_id === 'slide_B').speaker_notes, 'Note B')
    h.unmount()
  } finally {
    await srv.close()
  }
})

await check('Regression (vr055c-notes #2, HTTP): superseded in-flight draft on 409 NEVER overwrites undo back to Init or newer mid-flight draft', async () => {
  // 2A: Server has 'Init' (T0); canvas bumps T0->T1; user types 'v1' (PATCH in flight), then undoes back to 'Init' ->
  //     'v1' gets 409 (T1) -> MUST NOT retry obsolete 'v1'; server stays 'Init', 0 extra PATCHes, dirty cleared!
  {
    let holdFirstPatch = true
    let releaseFirstPatch = null
    const srv = await startLocalLayoutServer({
      presentationId: 'deck-superseded',
      slides: [{ slide_id: 'slide_a0', script: '', speaker_notes: 'Init', references: [] }],
      async onRequest({ entry }) {
        if (entry.method === 'PATCH' && holdFirstPatch) {
          holdFirstPatch = false
          await new Promise((r) => { releaseFirstPatch = r })
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-superseded', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      // Same-tab canvas bumps updated_at T0 -> T1 (notes stays 'Init')
      srv.deck.updated_at = srv.nextVersion()

      // User types 'v1' -> PATCH 'v1' (expected=T0) starts in flight
      h.typeIn('Speaker notes', 'v1')
      await h.clock.advance(800)
      await waitRealHttp(15)
      assert.ok(releaseFirstPatch, 'PATCH v1 is in flight')

      // While 'v1' is in flight, user undoes back to 'Init' (rev 2)
      h.typeIn('Speaker notes', 'Init')

      // Release 'v1' -> gets real HTTP 409 (T1)
      releaseFirstPatch()
      await waitRealHttp()
      await h.clock.advance(1000)
      await waitRealHttp()
      h.root.flush()

      assert.equal(srv.deck.slides[0].speaker_notes, 'Init', 'obsolete v1 MUST NOT overwrite undo back to Init')
      assert.equal(h.patches().length, 1, '0 obsolete retry PATCHes sent for superseded v1')
      assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Init')
      assert.equal(h.currentDirty(), false, 'beforeunload unbound cleanly')
      h.unmount()
    } finally {
      await srv.close()
    }
  }

  // 2B: User types 'v2' (non-initial) while 'v1' is in flight -> 409 skips obsolete 'v1' and saves 'v2' directly!
  {
    let holdFirstPatch = true
    let releaseFirstPatch = null
    const srv = await startLocalLayoutServer({
      presentationId: 'deck-superseded-v2',
      slides: [{ slide_id: 'slide_a0', script: '', speaker_notes: 'Init', references: [] }],
      async onRequest({ entry }) {
        if (entry.method === 'PATCH' && holdFirstPatch) {
          holdFirstPatch = false
          await new Promise((r) => { releaseFirstPatch = r })
        }
        return false
      },
    })
    try {
      const h = createNotesPanelHarness({ presentationId: 'deck-superseded-v2', layoutBaseUrl: srv.baseUrl, slides: srv.deck.slides })
      h.render()
      await waitRealHttp()
      h.root.flush()

      srv.deck.updated_at = srv.nextVersion()
      h.typeIn('Speaker notes', 'v1')
      await h.clock.advance(800)
      await waitRealHttp(15)
      assert.ok(releaseFirstPatch)

      h.typeIn('Speaker notes', 'v2 newer mid-flight')
      releaseFirstPatch()
      await waitRealHttp()
      await h.clock.advance(1000)
      await waitRealHttp()
      h.root.flush()

      assert.equal(srv.deck.slides[0].speaker_notes, 'v2 newer mid-flight')
      assert.equal(h.patches().length, 2, '1 initial v1 (409) + 1 direct v2 (200), skipping obsolete v1 retry')
      assert.equal(h.patches()[1].body.speaker_notes, 'v2 newer mid-flight')
      assert.equal(h.currentDirty(), false)
      h.unmount()
    } finally {
      await srv.close()
    }
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
