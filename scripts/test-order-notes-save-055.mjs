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
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import React from 'react'
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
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

const require = createRequire(import.meta.url)
const ts = require('typescript')

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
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
    notesDirtyOrInFlightRef: { current: false },
    canvasDirtyStatusRef: { current: 'saved' },
    canvasHasPendingRef: { current: false },
    canvasSavingRef: { current: false },
    beforeUnloadBoundRef: { current: false },
    handleBeforeUnloadRef: { current: null },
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
  viewerOrigin = 'https://layout.example',
} = {}) {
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
      process: { env: { NEXT_PUBLIC_LAYOUT_SERVICE_URL: viewerOrigin, NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' } },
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

  function typeIn(label, value) {
    textareaByLabel(label).props.onChange({ target: { value } })
    root.flush()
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

await check('notesThenCanvas: second 409 after the 1 safe retry stops (0 extra retries), retains draft, marks conflict', async () => {
  let patchAttempt = 0
  const h = createNotesPanelHarness({
    customFetch(call, { stored, nextVersion }) {
      if (call.method === 'PATCH') {
        patchAttempt += 1
        // Always bump stored version right before validating so BOTH attempt 1 and retry 1 get 409
        // while keeping speaker_notes unchanged (equal to initial)
        const bumped = nextVersion()
        stored.updated_at = bumped
        return {
          ok: false,
          status: 409,
          json: async () => ({ detail: 'Presentation changed since read', current_updated_at: bumped }),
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

  assert.equal(patchAttempt, 2, 'strictly 1 initial attempt + 1 safe retry, then STOP')
  assert.equal(h.textareaByLabel('Speaker notes').props.value, 'Second 409 Draft', 'draft retained')
  assert.match(h.statusText(), /Conflict/i)
  assert.equal(h.saveHelpNode()?.props['data-studio-notes-save-help'], 'conflict')
  assert.equal(h.toasts.length, 1)
  assert.equal(h.currentDirty(), true, 'conflicted draft keeps beforeunload armed')

  // Advancing past DRAIN_RETRY_MS must NOT spam overwrite retries!
  await h.clock.advance(10_000)
  h.root.flush()
  assert.equal(patchAttempt, 2, 'no background retry loop after conflict')

  h.unmount()
})

// ============================================================================
// 3. foreignStepRejected: foreign-tab notes conflict & wrong-deck viewer relay
// ============================================================================
console.log('3. foreignStepRejected: foreign-tab notes conflict retains draft (0 retries) & viewer relay guards')

await check('foreignStepRejected: foreign-tab edit to same field (notes/script/references) triggers 0 retries, retains draft, tells user to resolve conflict', async () => {
  for (const scenario of [
    { label: 'Speaker notes', mutateServer: (s) => { s.slides[0].speaker_notes = 'Foreign tab notes' }, localDraft: 'My local notes draft', verifyServer: (s) => s.slides[0].speaker_notes === 'Foreign tab notes' },
    { label: 'Slide script', mutateServer: (s) => { s.slides[0].script = 'Foreign tab script' }, localDraft: 'My local script draft', verifyServer: (s) => s.slides[0].script === 'Foreign tab script' },
    { label: 'Slide references', mutateServer: (s) => { s.slides[0].references = ['Foreign Ref'] }, localDraft: 'My Local Ref', verifyServer: (s) => JSON.stringify(s.slides[0].references) === JSON.stringify(['Foreign Ref']) },
    { label: 'Speaker notes', mutateServer: (s) => { s.slides = s.slides.slice(1) }, localDraft: 'Draft for deleted slide', verifyServer: (s) => s.slides.length === 1 },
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
    assert.equal(h.textareaByLabel(scenario.label).props.value, scenario.localDraft, `${scenario.label}: local draft retained`)
    assert.equal(h.versionSteps.length, 0, `${scenario.label}: no version step emitted on conflict`)
    assert.match(h.statusText(), /Conflict/i)
    assert.equal(h.saveHelpNode()?.props['data-studio-notes-save-help'], 'conflict')
    assert.equal(h.toasts.length, 1)
    assert.match(h.toasts[0].description, /resolve the conflict/i)
    assert.equal(h.currentDirty(), true, 'beforeunload stays armed while conflicted')

    // Even if user edits more or waits past retry timers, never silently overwrites!
    h.typeIn(scenario.label, `${scenario.localDraft} + extra`)
    await h.clock.advance(10_000)
    h.root.flush()
    assert.equal(h.patches().length, 1, `${scenario.label}: still 0 retries after typing/waiting`)
    assert.equal(h.textareaByLabel(scenario.label).props.value, `${scenario.localDraft} + extra`)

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

await check('4 load-bearing mutants caught RED (409 initial check, attemptedExpected, 60 KB cap, beforeunload binding)', async () => {
  const panelSrc = readFile(NOTES_SAVE_055_PANEL)
  const viewerSrc = readFile(NOTES_SAVE_055_VIEWER)

  // Mutant 1: remove serverFieldsEqualInitial check -> foreign-tab conflict would retry & overwrite
  const m1Src = panelSrc.replace(
    '&& serverFieldsEqualInitial(fresh, job.slideId, job.fields, baselinesRef.current),',
    '&& true,',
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
  const m2Src = panelSrc.replace('before: attemptedExpected,', 'before: expected,')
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
  // Panel enters saving/error instead of cleanly skipping (client blocks oversized keepalive with KEEPALIVE_BODY_TOO_LARGE)
  assert.match(m3.statusText(), /Not saved/, 'mutant 3 enters keepalive path instead of skipping cleanly')
  m3.unmount()

  // Mutant 4: remove notesDirtyOrInFlightRef from beforeunload binding -> fails dirtyUnload
  const m4Src = viewerSrc.replace('notesDirtyOrInFlightRef.current\n      || canvasSavingRef.current', 'false\n      || canvasSavingRef.current')
  assert.notEqual(m4Src, viewerSrc)
  const m4 = createViewer055Harness({ viewerSource: m4Src })
  m4.ctx.handleNotesDirtyStateChange(true)
  assert.equal(m4.listeners.beforeunload.size, 0, 'mutant 4 fails to bind beforeunload for notes and is caught')
  m4.unmount()
})

// ============================================================================
// 6. studio-055-notes-save-strip.mjs exact recovery & drift/duplicate RED
// ============================================================================
console.log('6. studio-055-notes-save-strip.mjs exact recovery & drift/duplicate proofs')

await check('stripNotesSave055 recovers 86f7e097 byte-for-byte for all 3 product files and composes with stripBuildGuard054', () => {
  for (const rel of NOTES_SAVE_055_FILES) {
    const baseText = execFileSync('git', ['show', `${NOTES_SAVE_055_BASE_COMMIT}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    const after055 = stripVersionCheck060(rel, readFile(rel))
    const peeled = stripNotesSave055(rel, after055)
    assert.equal(peeled, baseText, `${rel} must recover ${NOTES_SAVE_055_BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    const edited = `${after055}\n// unrelated-edit-sentinel\n`
    assert.notEqual(stripNotesSave055(rel, edited), baseText)
    assert.ok(stripNotesSave055(rel, edited).endsWith('\n// unrelated-edit-sentinel\n'))
    assert.throws(() => stripNotesSave055(rel, peeled), { code: 'ERR_ASSERTION' })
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

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
