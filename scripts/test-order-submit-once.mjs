// Piece 056 (E01-3): Accept one Generate or Refine submission.
// Offline and self-contained: transpiles and executes the real components/slide-generation-panel/index.tsx,
// components/generation-panel/shared/generation-input.tsx, components/studio-add-slide-v2.tsx,
// lib/studio-add-slide-v2.ts, and lib/studio-add-slide-v2-submit.ts against local mock responses only.
//
// Proves:
//   1. doubleSubmit202: dispatching click and Cmd/Ctrl+Enter together with a delayed mock 202 mints one UUID,
//      sends one request, and registers one placeholder in both SlideGenerationPanel (compose & refine, async & sync,
//      Studio & classic) and AddSlideV2Panel (Generate, Regenerate, and cross-mode shared guard).
//   2. retryRejected: HTTP refusal, network throw, malformed reply, and ambiguous timeout never auto-resend,
//      reopen the button, preserve the draft, and allow an explicit retry.
//   3. §2 wanted second requests:
//      (a) right after the first request finishes,
//      (b) right after a refusal,
//      (c) after the panel is closed in the middle of a request and opened again (both isOpen toggle and unmount/remount).
//   4. Mutation checks: removing the synchronous ref lock or close/unmount cleanup in either panel is caught.
//   5. Comparison helper (scripts/studio-056-submit-once-strip.mjs): exact byte-for-byte recovery to b2f4f798,
//      exact 6-space setPending(false) indentation, wording preservation, unrelated-edit detection, and drift/duplicate failures.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { SUBMIT_ONCE_056_FILES, SUBMIT_ONCE_056_PAIRS, stripSubmitOnce056 } from './studio-056-submit-once-strip.mjs'
import { stripSafeRefine062Later } from './studio-062-safe-refine-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')

const SLIDE_PANEL_PATH = 'components/slide-generation-panel/index.tsx'
const ADD_SLIDE_V2_PATH = 'components/studio-add-slide-v2.tsx'

const SLIDE_PANEL_SRC = read(SLIDE_PANEL_PATH)
const ADD_SLIDE_V2_SRC = read(ADD_SLIDE_V2_PATH)
const GEN_INPUT_SRC = read('components/generation-panel/shared/generation-input.tsx')
const COMPOSE_HELPERS_SRC = read('components/slide-generation-panel/compose-helpers.ts')
const ASYNC_COMPOSE_SRC = read('lib/slide-compose-async.ts')
const ELEMENT_LIMIT_SRC = read('lib/element-prompt-limit.ts')
const TIMEOUT_SRC = read('lib/element-generation-timeout.ts')
const ADD_V2_LIB_SRC = read('lib/studio-add-slide-v2.ts')
const ADD_V2_REGEN_SRC = read('lib/studio-add-slide-v2-regenerate.ts')
const ADD_V2_SUBMIT_SRC = read('lib/studio-add-slide-v2-submit.ts')

const unhandled = []
process.on('unhandledRejection', err => unhandled.push(err))
const flushUnhandled = () => {
  if (unhandled.length) throw unhandled.splice(0)[0]
}

function compile(source, fileName = 'module.tsx') {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} failed to transpile: ${errors.map(e => e.messageText).join('; ')}`)
  return out.outputText
}

function loadPure(source, fileName, { env = {}, imports = {} } = {}) {
  const mod = { exports: {} }
  new Function('module', 'exports', 'process', 'require', compile(source, fileName))(
    mod,
    mod.exports,
    { env },
    name => {
      if (!(name in imports)) throw new Error(`Unexpected offline import ${name} in ${fileName}`)
      return imports[name]
    },
  )
  return mod.exports
}

const deferred = () => {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

const settle = async (ticks = 12) => {
  for (let i = 0; i < ticks; i++) await Promise.resolve()
  await new Promise(r => setTimeout(r, 0))
  flushUnhandled()
}

const mockResponse = (body, status = 202) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})

const acceptedBody = (reqBody, extra = {}) => ({
  status: 'accepted',
  job_id: reqBody.job_id,
  session_id: reqBody.session_id,
  presentation_id: reqBody.presentation_id,
  target_index: typeof reqBody.slide_index === 'number' ? reqBody.slide_index : (reqBody.insert_after_index ?? 0) + 1,
  ...extra,
})

const builtBody = (extra = {}) => ({
  status: 'built',
  presentation_id: 'pres-1',
  slide_index: 2,
  presentation_url: 'https://offline.invalid/pres-1',
  slides_built: 4,
  ...extra,
})

const needsInputBody = {
  status: 'needs_input',
  questions: [{ slot: 'audience', ask: 'Who is the audience?' }],
}

const sameDeps = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
const jsx = (type, props, key) => ({ type, props: props ?? {}, key })

function flattenNodes(tree) {
  if (tree == null || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(flattenNodes)
  if (tree.portal) return [tree, ...flattenNodes(tree.node)]
  return [tree, ...flattenNodes(tree.props?.children)]
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (node.portal) return textOf(node.node)
  return textOf(node.props?.children)
}

function hasClass(node, cls) {
  return typeof node?.props?.className === 'string' && node.props.className.split(/\s+/).includes(cls)
}

// Expand nested function components (like GenerationInput) with their own hook slots so real buttons run.
function createHooksRuntime() {
  const instances = new Map()
  let activeKey = 'root'
  let cursor = 0
  let dirty = false
  let dead = false
  let lateWrites = 0
  const effects = []

  const getSlots = () => {
    if (!instances.has(activeKey)) instances.set(activeKey, [])
    return instances.get(activeKey)
  }

  const hooks = {
    useState(initial) {
      const slots = getSlots()
      const i = cursor++
      if (!(i in slots)) slots[i] = { value: typeof initial === 'function' ? initial() : initial }
      const slot = slots[i]
      return [
        slot.value,
        val => {
          if (dead) lateWrites++
          const next = typeof val === 'function' ? val(slot.value) : val
          if (!Object.is(slot.value, next)) {
            slot.value = next
            dirty = true
          }
        },
      ]
    },
    useReducer(reducer, arg, init) {
      const slots = getSlots()
      const i = cursor++
      if (!(i in slots)) slots[i] = { value: init ? init(arg) : arg }
      const slot = slots[i]
      return [
        slot.value,
        action => {
          if (dead) lateWrites++
          const next = reducer(slot.value, action)
          if (!Object.is(slot.value, next)) {
            slot.value = next
            dirty = true
          }
        },
      ]
    },
    useRef(initial) {
      const slots = getSlots()
      const i = cursor++
      if (!(i in slots)) slots[i] = { current: initial }
      return slots[i]
    },
    useMemo(fn, deps) {
      const slots = getSlots()
      const i = cursor++
      if (!sameDeps(slots[i]?.deps, deps)) slots[i] = { deps, value: fn() }
      return slots[i].value
    },
    useCallback(fn, deps) {
      return hooks.useMemo(() => fn, deps)
    },
    useId() {
      const slots = getSlots()
      const i = cursor++
      return `:${activeKey}-r${i}:`
    },
    useEffect(setup, deps) {
      scheduleEffect(setup, deps, false)
    },
    useLayoutEffect(setup, deps) {
      scheduleEffect(setup, deps, true)
    },
  }

  function scheduleEffect(setup, deps, layout) {
    const slots = getSlots()
    const i = cursor++
    if (!sameDeps(slots[i]?.deps, deps)) {
      const old = slots[i]
      slots[i] = { deps, setup, cleanup: old?.cleanup }
      const slot = slots[i]
      effects.push({
        layout,
        run: () => {
          slot.cleanup?.()
          const cleanup = setup()
          slot.cleanup = typeof cleanup === 'function' ? cleanup : undefined
        },
      })
    }
  }

  function runComponent(key, fn, props) {
    const prevKey = activeKey
    const prevCursor = cursor
    activeKey = key
    cursor = 0
    try {
      return fn(props)
    } finally {
      activeKey = prevKey
      cursor = prevCursor
    }
  }

  function flushEffects() {
    const pending = effects.splice(0)
    for (const layout of [true, false]) {
      for (const eff of pending.filter(e => e.layout === layout)) eff.run()
    }
  }

  function unmount() {
    dead = true
    for (const slots of instances.values()) {
      for (const slot of slots) slot?.cleanup?.()
    }
  }

  return {
    hooks,
    runComponent,
    flushEffects,
    unmount,
    takeDirty: () => { const d = dirty; dirty = false; return d },
    get lateWrites() { return lateWrites },
  }
}

// Preload shared pure libraries
const composeHelpers = loadPure(COMPOSE_HELPERS_SRC, 'compose-helpers.ts')
const asyncCompose = loadPure(ASYNC_COMPOSE_SRC, 'slide-compose-async.ts')
const elementLimit = loadPure(ELEMENT_LIMIT_SRC, 'element-prompt-limit.ts')
const timeoutLib = loadPure(TIMEOUT_SRC, 'element-generation-timeout.ts')
const addV2LibAll = loadPure(ADD_V2_LIB_SRC, 'studio-add-slide-v2.ts', {
  env: { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS: 'all,regenerate' },
})
const addV2RegenLib = loadPure(ADD_V2_REGEN_SRC, 'studio-add-slide-v2-regenerate.ts')
const addV2SubmitLib = loadPure(ADD_V2_SUBMIT_SRC, 'studio-add-slide-v2-submit.ts', {
  imports: {
    '@/lib/slide-compose-async': asyncCompose,
    '@/lib/element-generation-timeout': timeoutLib,
    '@/components/slide-generation-panel/compose-helpers': composeHelpers,
    '@/lib/studio-add-slide-v2': addV2LibAll,
  },
})

let checks = 0
const check = (fn, ...args) => { checks++; return fn(...args) }

// =========================================================================
// Harness 1: Real SlideGenerationPanel + real GenerationInput
// =========================================================================
function mountSlidePanel({
  panelSource = SLIDE_PANEL_SRC,
  asyncMode = true,
  studioShell = 'true',
  mode = 'compose',
  refineTarget = null,
  onFetch,
  onSelectionRequestStart,
  override = {},
} = {}) {
  const rt = createHooksRuntime()
  const listeners = new Map()
  const requests = []
  const mintedIds = []
  const placeholders = []
  const builtResults = []
  const closes = []

  const env = studioShell == null ? {} : { NEXT_PUBLIC_STUDIO_V4_SHELL: studioShell }

  const genInputMod = loadPure(GEN_INPUT_SRC, 'generation-input.tsx', {
    env,
    imports: {
      react: rt.hooks,
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'lucide-react': new Proxy({}, { get: (_t, k) => k }),
      '@/components/ui/popover': new Proxy({}, { get: (_t, k) => k }),
      '@/lib/element-prompt-limit': elementLimit,
      './studio-generation-options.css': {},
      './studio-generation-feedback.css': {},
    },
  })

  const iconProxy = new Proxy({}, { get: (_t, k) => k })
  const uiProxy = new Proxy({}, { get: (_t, k) => k })

  const imports = {
    react: rt.hooks,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
    './compose-helpers': composeHelpers,
    '@/lib/slide-compose-async': asyncCompose,
    '@/lib/config': { features: { slideComposerAsyncEnabled: asyncMode, slideComposerTraceEnabled: false } },
    '@/lib/utils': { cn: (...x) => x.filter(Boolean).join(' ') },
    '@/lib/theme-builder': { FALLBACK_THEME_PRESETS: [] },
    '@/hooks/use-knowledge-graph': { useKnowledgeGraph: () => ({ isEntitled: true, isSubscribed: true }) },
    '@/lib/studio-slide-shortcuts': { shouldYieldStudioSlidePanelShortcut: () => false },
    '@/lib/studio-goto-new-slide': { STUDIO_GOTO_NEW_SLIDE_ENABLED: false },
    '@/lib/studio-panel-eyebrow': { slidePanelEyebrow: () => ({ label: '', detail: '' }) },
    '@/components/studio-panel-eyebrow': { StudioPanelEyebrow: () => null },
    '@/lib/studio-version-history-v2': { STUDIO_VERSION_HISTORY_V2_ENABLED: false, versionHistoryBridge: { isAvailable: () => false, subscribe: () => () => {}, open: () => false } },
    '@/components/generation-panel/shared/generation-input': genInputMod,
    '@/components/generation-panel/shared/collapsible-section': { CollapsibleSection: 'CollapsibleSection' },
    'lucide-react': iconProxy,
    '@/components/ui/popover': uiProxy,
    '@/components/ui/input': uiProxy,
    '@/components/ui/select': uiProxy,
    '@/components/ui/switch': uiProxy,
    '@/components/ui/textarea': uiProxy,
    '@/types/elements': {},
    '@/components/builder/studio-panels.css': {},
    './studio-slide-generation.css': {},
    './studio-slide-generation-menus.css': {},
  }

  const mod = { exports: {} }
  const fakeWindow = {
    localStorage: { getItem: () => null },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
  }

  const ctx = {
    Error,
    Symbol,
    Object,
    Array,
    Map,
    Set,
    Promise,
    JSON,
    Math,
    Number,
    String,
    Boolean,
    console,
    setTimeout,
    clearTimeout,
    module: mod,
    exports: mod.exports,
    process: { env },
    window: fakeWindow,
    crypto: {
      randomUUID: () => {
        const id = `job-${mintedIds.length + 1}`
        mintedIds.push(id)
        return id
      },
    },
    fetch: (url, opts) => {
      const entry = { url, method: opts.method, headers: { ...opts.headers }, body: JSON.parse(opts.body) }
      requests.push(entry)
      if (onFetch) return onFetch(entry, requests)
      return Promise.resolve(mockResponse(asyncMode ? acceptedBody(entry.body) : builtBody(), asyncMode ? 202 : 200))
    },
    require: name => {
      if (name in imports) return imports[name]
      throw new Error(`Unexpected import ${name} in SlideGenerationPanel`)
    },
  }

  vm.runInNewContext(compile(panelSource, SLIDE_PANEL_PATH), ctx)
  const { SlideGenerationPanel } = mod.exports

  const props = {
    isOpen: true,
    onClose: () => closes.push('close'),
    mode,
    refineTarget,
    currentSlide: 2,
    sessionId: 'sess-test-1',
    presentationId: 'pres-test-1',
    research: {
      useUploadedDocuments: false,
      useWebSearch: true,
      useDeepResearch: false,
      useKnowledgeGraph: false,
    },
    buildThemeSelection: { mode: 'auto' },
    enabled: true,
    studioOwner: { id: 'owner-1' },
    onSelectionRequestStart,
    onAccepted: job => placeholders.push(job),
    onBuilt: result => builtResults.push(result),
    ...override,
  }

  let panelTree = null
  let inputTree = null

  function attachRefs(node) {
    if (!node || typeof node !== 'object') return
    if (node.props?.ref && !node.props.ref.current) {
      node.props.ref.current = { closest: () => null, style: {}, scrollHeight: 80 }
    }
    const c = node.props?.children
    for (const child of Array.isArray(c) ? c.flat(Infinity) : [c]) attachRefs(child)
  }

  function render(extra = {}) {
    Object.assign(props, extra)
    let guard = 0
    do {
      assert.ok(++guard < 30, 'SlideGenerationPanel render did not settle')
      rt.takeDirty()
      panelTree = rt.runComponent('panel', SlideGenerationPanel, { ...props })
      attachRefs(panelTree)
      const genInputNode = flattenNodes(panelTree).find(n => n.type === genInputMod.GenerationInput)
      assert.ok(genInputNode, 'GenerationInput node present')
      inputTree = rt.runComponent('gen-input', genInputMod.GenerationInput, genInputNode.props)
      attachRefs(inputTree)
      rt.flushEffects()
    } while (rt.takeDirty())
    return { panelTree, inputTree }
  }

  function getGenInputNode() {
    return flattenNodes(panelTree).find(n => n.type === genInputMod.GenerationInput)
  }

  function getSendButton() {
    const btns = flattenNodes(inputTree).filter(
      n => n.type === 'button' && typeof n.props?.title === 'string' && n.props.title.includes('Generate'),
    )
    assert.equal(btns.length, 1, 'Expected exactly one Generate button inside GenerationInput')
    return btns[0]
  }

  function getRetryButton() {
    return flattenNodes(inputTree).find(
      n => n.type === 'button' && textOf(n).includes('Try again'),
    ) ?? null
  }

  function getContinueButton() {
    return flattenNodes(panelTree).find(
      n => n.type === 'button' && textOf(n).trim() === 'Continue',
    ) ?? null
  }

  function getTextarea() {
    const tas = flattenNodes(inputTree).filter(n => n.type === 'textarea')
    assert.equal(tas.length, 1, 'Expected one textarea inside GenerationInput')
    return tas[0]
  }

  function dispatchKeyDown(eventInit) {
    const ev = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true }, target: null, ...eventInit }
    for (const fn of [...(listeners.get('keydown') ?? [])]) fn(ev)
    return ev
  }

  render()

  return {
    props,
    requests,
    mintedIds,
    placeholders,
    builtResults,
    closes,
    render,
    get lateWrites() { return rt.lateWrites },
    get isGenerating() { return getGenInputNode().props.isGenerating },
    get error() { return getGenInputNode().props.error },
    get promptValue() { return getGenInputNode().props.prompt },
    get successMessage() {
      const el = flattenNodes(panelTree).find(n => typeof n.props?.className === 'string' && n.props.className.includes('bg-emerald-50'))
      return el ? textOf(el) : null
    },
    type(value) {
      getTextarea().props.onChange({ target: { value } })
      render()
    },
    answerQuestion(value) {
      const ta = flattenNodes(panelTree).find(n => n.type === 'Textarea' && n.props?.rows === 2)
      assert.ok(ta, 'Expected needsInput answer Textarea')
      ta.props.onChange({ target: { value } })
      render()
    },
    sendButton() { return getSendButton() },
    retryButton() { return getRetryButton() },
    continueButton() { return getContinueButton() },
    textarea() { return getTextarea() },
    clickSendRaw() { getSendButton().props.onClick() },
    clickRetryRaw() { const b = getRetryButton(); assert.ok(b, 'Expected Retry button'); b.props.onClick() },
    clickContinueRaw() { const b = getContinueButton(); assert.ok(b, 'Expected Continue button'); b.props.onClick() },
    pressCmdEnterRaw() { return dispatchKeyDown({ key: 'Enter', metaKey: true, ctrlKey: false }) },
    pressCtrlEnterRaw() { return dispatchKeyDown({ key: 'Enter', metaKey: false, ctrlKey: true }) },
    pressEscapeRaw() { return dispatchKeyDown({ key: 'Escape' }) },
    clickClose() {
      const closeBtn = flattenNodes(panelTree).find(n => n.type === 'button' && n.props?.title === 'Close panel')
      assert.ok(closeBtn, 'Expected Close panel button')
      closeBtn.props.onClick()
    },
    unmount() { rt.unmount() },
  }
}

// =========================================================================
// Harness 2: Real AddSlideV2Panel + real submitAddSlideV2 / submitAddSlideV2Regenerate
// =========================================================================
function createMemoryStorage() {
  const map = new Map()
  return {
    map,
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k),
  }
}

function mountAddSlideV2({
  panelSource = ADD_SLIDE_V2_SRC,
  storage = createMemoryStorage(),
  onFetch,
  timeoutMs = 5000,
  regenTargetOver = {},
  regenJobStatus = () => null,
  withRegenerate = true,
  contextOver = {},
  propsOver = {},
} = {}) {
  const rt = createHooksRuntime()
  const listeners = []
  const requests = []
  const mintedIds = []
  const placeholders = []
  const closes = []

  const fakeWindow = {
    sessionStorage: storage,
    addEventListener(type, fn) { listeners.push({ type, fn }) },
    removeEventListener(type, fn) {
      const idx = listeners.findIndex(l => l.type === type && l.fn === fn)
      if (idx >= 0) listeners.splice(idx, 1)
    },
  }

  const withWindow = fn => {
    const prev = globalThis.window
    globalThis.window = fakeWindow
    try { return fn() } finally {
      if (prev === undefined) delete globalThis.window
      else globalThis.window = prev
    }
  }

  const icon = () => null
  const panelMod = loadPure(panelSource, ADD_SLIDE_V2_PATH, {
    imports: {
      react: rt.hooks,
      'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' },
      'react-dom': { createPortal: (node, host) => ({ portal: true, host, node }) },
      'lucide-react': { Layout: icon, Plus: icon, RefreshCw: icon, Sparkles: icon, Square: icon, X: icon },
      '@/lib/utils': { cn: (...a) => a.filter(Boolean).join(' ') },
      '@/lib/theme-builder': { FALLBACK_THEME_PRESETS: [] },
      '@/lib/studio-add-slide-v2': addV2LibAll,
      '@/lib/studio-add-slide-v2-regenerate': addV2RegenLib,
      '@/lib/studio-panel-eyebrow': { slidePanelEyebrow: () => ({ label: '', detail: '' }) },
      '@/components/studio-panel-eyebrow': { StudioPanelEyebrow: () => null },
      '@/lib/studio-version-history-v2': { STUDIO_VERSION_HISTORY_V2_ENABLED: false, versionHistoryBridge: { isAvailable: () => false, subscribe: () => () => {}, open: () => false } },
      '@/components/builder/studio-panels.css': {},
      './studio-add-slide-v2.css': {},
    },
  })

  const state = { jobs: {} }

  const deps = {
    timeoutMs,
    fetchImpl: (url, init) => {
      const entry = { url, method: init.method, headers: { ...init.headers }, body: JSON.parse(init.body), signal: init.signal }
      requests.push(entry)
      if (onFetch) return onFetch(entry, requests)
      const isRefine = url === '/api/slides/refine'
      return Promise.resolve(mockResponse(
        acceptedBody(entry.body, isRefine ? { kind: 'refine', target_slide_id: entry.body.slide_id } : { kind: 'compose' }),
        202,
      ))
    },
    newJobId: () => {
      const id = `v2-job-${mintedIds.length + 1}`
      mintedIds.push(id)
      return id
    },
    captureSessionOwner: () => () => true,
    isSessionAdmitted: () => true,
    selection: () => ({ visualIndex: 2, realSlideCount: 5, jobs: state.jobs }),
    onAccepted: (job, meta) => {
      placeholders.push({ job, meta })
      state.jobs = {
        ...state.jobs,
        [job.job_id]: {
          job_id: job.job_id,
          kind: job.kind,
          status: 'building',
          target_layout_index: job.target_index,
          target_slide_id: job.target_slide_id ?? null,
        },
      }
    },
    includeJobId: true,
  }

  const context = {
    sessionId: 'sess-v2-1',
    presentationId: 'pres-v2-1',
    currentSlide: 3,
    slideCount: 5,
    research: { useUploadedDocuments: false, useWebSearch: true, useDeepResearch: false, useKnowledgeGraph: false },
    theme: { mode: 'auto' },
    themeLabel: 'Auto — matches deck',
    ...contextOver,
  }

  const defaultTarget = {
    slideId: 'slide-3',
    layoutIndex: 2,
    slideNumber: 3,
    title: 'Quarterly Outlook',
    kind: 'content',
    instruction: 'Summarize Q4 outlook with key risks',
    source: 'compose',
    busy: false,
    ...regenTargetOver,
  }

  const props = {
    context,
    storage,
    options: addV2LibAll.ADD_SLIDE_V2_OPTIONS,
    onInsertBlank: () => {},
    onClose: () => closes.push('close'),
    submit: req => addV2SubmitLib.submitAddSlideV2(req, deps),
    regenerate: withRegenerate ? {
      target: defaultTarget,
      submit: req => addV2SubmitLib.submitAddSlideV2Regenerate(req, deps),
      jobStatus: regenJobStatus,
    } : undefined,
    ...propsOver,
  }

  let tree = null

  function attachRefs(node) {
    if (!node || typeof node !== 'object') return
    if (node.props?.ref && !node.props.ref.current) {
      node.props.ref.current = { focus() {}, closest: () => null, querySelector: () => null }
    }
    const c = node.props?.children
    for (const child of Array.isArray(c) ? c.flat(Infinity) : [c]) attachRefs(child)
  }

  function render(extra = {}) {
    Object.assign(props, extra)
    let guard = 0
    withWindow(() => {
      do {
        assert.ok(++guard < 30, 'AddSlideV2Panel render did not settle')
        rt.takeDirty()
        tree = rt.runComponent('v2-panel', panelMod.AddSlideV2Panel, { ...props })
        attachRefs(tree)
        rt.flushEffects()
      } while (rt.takeDirty())
    })
    return tree
  }

  const all = pred => flattenNodes(tree).filter(pred)
  const one = (pred, label = 'node') => {
    const hits = all(pred)
    assert.equal(hits.length, 1, `Expected 1 ${label}, got ${hits.length}`)
    return hits[0]
  }

  render()

  return {
    props,
    state,
    storage,
    requests,
    mintedIds,
    placeholders,
    closes,
    render,
    get lateWrites() { return rt.lateWrites },
    textarea: () => one(n => n.type === 'textarea', 'textarea'),
    generateButton: () => one(n => n.type === 'button' && hasClass(n, 'asv2-generate') && !hasClass(n, 'asv2-regenerate'), 'generate button'),
    regenerateButton: () => one(n => n.type === 'button' && hasClass(n, 'asv2-regenerate'), 'regenerate button'),
    modeRegenerateButton: () => one(n => n.type === 'button' && hasClass(n, 'asv2-mode-regenerate'), 'regenerate mode button'),
    modeAddButton: () => one(n => n.type === 'button' && hasClass(n, 'asv2-mode') && !hasClass(n, 'asv2-mode-regenerate'), 'add mode button'),
    typeRadio: value => one(n => n.type === 'input' && n.props?.type === 'radio' && String(n.props?.name).endsWith('-type') && n.props?.value === value, `slide type ${value}`),
    subtypeRadio: value => one(n => n.type === 'input' && n.props?.type === 'radio' && String(n.props?.name).endsWith('-subtype') && !String(n.props?.name).endsWith('-regen-subtype') && n.props?.value === value, `content subtype ${value}`),
    errorText: () => {
      const node = all(n => hasClass(n, 'asv2-error'))[0]
      return node ? textOf(node) : null
    },
    queuedText: () => {
      const node = all(n => hasClass(n, 'asv2-queued'))[0]
      return node ? textOf(node) : null
    },
    type(value) {
      one(n => n.type === 'textarea', 'textarea').props.onChange({ target: { value } })
      render()
    },
    selectType(value) {
      one(n => n.type === 'input' && n.props?.type === 'radio' && String(n.props?.name).endsWith('-type') && n.props?.value === value, `slide type ${value}`).props.onChange()
      render()
    },
    selectSubtype(value) {
      one(n => n.type === 'input' && n.props?.type === 'radio' && String(n.props?.name).endsWith('-subtype') && !String(n.props?.name).endsWith('-regen-subtype') && n.props?.value === value, `content subtype ${value}`).props.onChange()
      render()
    },
    clickClose() {
      one(n => n.type === 'button' && hasClass(n, 'asv2-close'), 'close button').props.onClick()
    },
    switchToRegenerate() {
      one(n => n.type === 'button' && hasClass(n, 'asv2-mode-regenerate'), 'regen mode').props.onClick()
      render()
    },
    switchToAdd() {
      one(n => n.type === 'button' && hasClass(n, 'asv2-mode') && !hasClass(n, 'asv2-mode-regenerate'), 'add mode').props.onClick()
      render()
    },
    clickGenerateRaw() {
      one(n => n.type === 'button' && hasClass(n, 'asv2-generate') && !hasClass(n, 'asv2-regenerate'), 'generate button').props.onClick()
    },
    clickRegenerateRaw() {
      one(n => n.type === 'button' && hasClass(n, 'asv2-regenerate'), 'regenerate button').props.onClick()
    },
    pressCmdEnterRaw() {
      const ev = { key: 'Enter', metaKey: true, ctrlKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
      one(n => n.type === 'textarea', 'textarea').props.onKeyDown(ev)
      return ev
    },
    pressCtrlEnterRaw() {
      const ev = { key: 'Enter', metaKey: false, ctrlKey: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true } }
      one(n => n.type === 'textarea', 'textarea').props.onKeyDown(ev)
      return ev
    },
    unmount() { withWindow(() => rt.unmount()) },
  }
}

// =========================================================================
// SUITE 1: SlideGenerationPanel (doubleSubmit202, retryRejected, §2 wanted-second-request)
// =========================================================================
async function runSlidePanelSuite(panelSource = SLIDE_PANEL_SRC) {
  // 1A. doubleSubmit202 across Studio/classic x compose/refine
  for (const studioShell of ['true', null]) {
    for (const mode of ['compose', 'refine']) {
      const wait = deferred()
      const h = mountSlidePanel({
        panelSource,
        asyncMode: true,
        studioShell,
        mode,
        refineTarget: mode === 'refine' ? { slide_id: 'slide-2', slide_index: 1, title: 'Roadmap' } : null,
        onFetch: () => wait.promise,
      })
      h.type('Add three milestones for Q3 launch')

      // Dispatch click + Cmd+Enter + Ctrl+Enter + second click together BEFORE any React re-render
      h.clickSendRaw()
      const cmdEv = h.pressCmdEnterRaw()
      const ctrlEv = h.pressCtrlEnterRaw()
      h.clickSendRaw()

      check(assert.equal, cmdEv.defaultPrevented, true, `SlidePanel(${mode}, shell=${studioShell}): Cmd+Enter prevented`)
      check(assert.equal, ctrlEv.defaultPrevented, true, `SlidePanel(${mode}, shell=${studioShell}): Ctrl+Enter prevented`)
      check(assert.equal, h.mintedIds.length, 1, `doubleSubmit202(${mode}, shell=${studioShell}): exactly one UUID minted`)
      check(assert.equal, h.requests.length, 1, `doubleSubmit202(${mode}, shell=${studioShell}): exactly one request dispatched`)
      check(assert.equal, h.requests[0].url, mode === 'refine' ? '/api/slides/refine' : '/api/slides/compose')

      // Re-render while delayed 202 is still pending -> isGenerating busy feedback active for async too!
      h.render()
      check(assert.equal, h.isGenerating, true, `doubleSubmit202(${mode}, shell=${studioShell}): isGenerating true during async round-trip`)
      check(assert.equal, h.sendButton().props.disabled, true, `doubleSubmit202(${mode}, shell=${studioShell}): send button disabled during async round-trip`)
      check(assert.equal, h.textarea().props.disabled, true, `doubleSubmit202(${mode}, shell=${studioShell}): textarea disabled during async round-trip`)

      // Another keyboard shortcut while pending still does nothing
      h.pressCmdEnterRaw()
      check(assert.equal, h.requests.length, 1, 'keyboard while pending still blocked')
      check(assert.equal, h.mintedIds.length, 1, 'no second UUID while pending')

      // Resolve delayed 202
      wait.resolve(mockResponse(acceptedBody(h.requests[0].body), 202))
      await settle()
      h.render()

      check(assert.equal, h.placeholders.length, 1, `doubleSubmit202(${mode}, shell=${studioShell}): exactly one placeholder accepted`)
      check(assert.equal, h.placeholders[0].job_id, 'job-1')
      check(assert.equal, h.isGenerating, false, `doubleSubmit202(${mode}, shell=${studioShell}): released after transfer to accepted job`)
      check(assert.equal, h.sendButton().props.disabled, false, `doubleSubmit202(${mode}, shell=${studioShell}): button reopened after 202`)
      check(assert.equal, h.promptValue, '', 'prompt cleared on accepted job')
    }
  }

  // 1B. doubleSubmit202 in SYNC mode (including delayed onSelectionRequestStart before fetch)
  {
    const gate = deferred()
    const wait = deferred()
    let selectionStarts = 0
    const h = mountSlidePanel({
      panelSource,
      asyncMode: false,
      studioShell: 'true',
      onSelectionRequestStart: () => {
        selectionStarts++
        return gate.promise
      },
      onFetch: () => wait.promise,
    })
    h.type('Sync slide with click and shortcut')
    h.clickSendRaw()
    h.pressCmdEnterRaw()
    h.clickSendRaw()

    check(assert.equal, selectionStarts, 1, 'sync doubleSubmit: onSelectionRequestStart called once')
    h.render()
    check(assert.equal, h.isGenerating, true, 'sync doubleSubmit: isGenerating true before fetch')

    gate.resolve({ proof: 'ok' })
    await settle()
    check(assert.equal, h.requests.length, 1, 'sync doubleSubmit: exactly one fetch after selection gate')
    h.pressCmdEnterRaw()
    check(assert.equal, h.requests.length, 1, 'sync doubleSubmit: still blocked while fetch in flight')

    wait.resolve(mockResponse(builtBody(), 200))
    await settle()
    h.render()
    check(assert.equal, h.builtResults.length, 1, 'sync doubleSubmit: one built result')
    check(assert.equal, h.isGenerating, false, 'sync doubleSubmit: unlocked after built')
  }

  // 1B2. sync needs_input Continue button + Cmd+Enter together -> one continuation request
  {
    let attempt = 0
    const secondWait = deferred()
    const h = mountSlidePanel({
      panelSource,
      asyncMode: false,
      studioShell: 'true',
      onFetch: () => (++attempt === 1 ? Promise.resolve(mockResponse(needsInputBody, 200)) : secondWait.promise),
    })
    h.type('Needs clarification slide')
    h.clickSendRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 1)
    check(assert.ok, Boolean(h.continueButton()), 'Continue button shown on needs_input')
    h.answerQuestion('Engineering leadership')

    h.clickContinueRaw()
    h.pressCmdEnterRaw()
    h.clickContinueRaw()
    check(assert.equal, h.requests.length, 2, 'needs_input Continue + Cmd+Enter sends one request')
    secondWait.resolve(mockResponse(builtBody(), 200))
    await settle()
    h.render()
    check(assert.equal, h.builtResults.length, 1)
    check(assert.equal, h.isGenerating, false)
  }

  // 1C. retryRejected + §2 wanted second request after refusal (HTTP 503, network throw, non-accepted 200)
  for (const mode of ['compose', 'refine']) {
    for (const failureKind of ['http-503', 'network-throw', 'invalid-body']) {
      let attempt = 0
      let firstDeferred = deferred()
      const h = mountSlidePanel({
        panelSource,
        asyncMode: true,
        studioShell: 'true',
        mode,
        refineTarget: mode === 'refine' ? { slide_id: 'slide-2', slide_index: 1, title: 'Risks' } : null,
        onFetch: entry => {
          attempt++
          if (attempt === 1) return firstDeferred.promise
          return Promise.resolve(mockResponse(acceptedBody(entry.body), 202))
        },
      })
      h.type('Retry me after refusal')
      h.clickSendRaw()
      h.pressCmdEnterRaw()
      h.render()
      check(assert.equal, h.requests.length, 1, `retryRejected(${mode}, ${failureKind}): duplicate blocked on first try`)
      check(assert.equal, h.isGenerating, true)

      if (failureKind === 'http-503') firstDeferred.resolve(mockResponse({ error: 'Upstream busy' }, 503))
      else if (failureKind === 'network-throw') firstDeferred.reject(new Error('Network offline'))
      else firstDeferred.resolve(mockResponse({ status: 'weird' }, 200))

      await settle()
      h.render()

      check(assert.equal, h.placeholders.length, 0, `retryRejected(${mode}, ${failureKind}): zero placeholders on refusal`)
      check(assert.equal, h.isGenerating, false, `retryRejected(${mode}, ${failureKind}): lock released`)
      check(assert.equal, h.sendButton().props.disabled, false, `retryRejected(${mode}, ${failureKind}): button reopened`)
      check(assert.ok, Boolean(h.error), `retryRejected(${mode}, ${failureKind}): error shown`)
      check(assert.equal, h.promptValue, 'Retry me after refusal', `retryRejected(${mode}, ${failureKind}): draft preserved`)
      check(assert.equal, h.requests.length, 1, `retryRejected(${mode}, ${failureKind}): never auto-resent`)

      // §2: Second, wanted request after refusal (alternate between Retry button and Cmd+Enter)
      if (failureKind === 'http-503') h.clickRetryRaw()
      else if (failureKind === 'network-throw') h.pressCmdEnterRaw()
      else h.clickSendRaw()
      await settle()
      h.render()

      check(assert.equal, h.requests.length, 2, `after refusal(${mode}, ${failureKind}): second wanted request sent`)
      check(assert.equal, h.mintedIds.length, 2, `after refusal(${mode}, ${failureKind}): fresh UUID minted for retry`)
      check(assert.equal, h.placeholders.length, 1, `after refusal(${mode}, ${failureKind}): retry accepted`)
      check(assert.equal, h.error, null, `after refusal(${mode}, ${failureKind}): error cleared`)
      check(assert.equal, h.isGenerating, false, `after refusal(${mode}, ${failureKind}): unlocked after retry`)
    }
  }

  // 1D. §2 wanted second request right after the first has finished (compose + refine, async + sync)
  for (const asyncMode of [true, false]) {
    const h = mountSlidePanel({ panelSource, asyncMode, studioShell: 'true' })
    h.type('First wanted slide')
    h.clickSendRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 1)
    check(assert.equal, h.isGenerating, false)
    check(assert.equal, asyncMode ? h.placeholders.length : h.builtResults.length, 1)

    // Right after first finished -> second wanted request via Cmd+Enter
    h.type('Second wanted slide right after first')
    h.pressCmdEnterRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 2, `after first finished (async=${asyncMode}): second wanted request sent`)
    check(assert.equal, asyncMode ? h.placeholders.length : h.builtResults.length, 2, `after first finished (async=${asyncMode}): second slide accepted/built`)
    if (asyncMode) {
      check(assert.notEqual, h.placeholders[0].job_id, h.placeholders[1].job_id, 'distinct job IDs for sequential wanted requests')
    }
    check(assert.equal, h.isGenerating, false)
  }

  // 1E. §2 wanted second request after panel closed in the middle (isOpen: true -> false -> true) and opened again
  for (const studioShell of ['true', null]) {
    for (const firstOutcome of ['late-202', 'late-refusal']) {
      const firstWait = deferred()
      const secondWait = deferred()
      const h = mountSlidePanel({
        panelSource,
        asyncMode: true,
        studioShell,
        onFetch: (_entry, rs) => (rs.length === 1 ? firstWait.promise : secondWait.promise),
      })
      h.type('First slide before closing')
      h.clickSendRaw()
      h.render()
      check(assert.equal, h.requests.length, 1)
      check(assert.equal, h.isGenerating, true)

      // Close panel in the middle of the in-flight request (real builder drawer toggles isOpen)
      h.render({ isOpen: false })
      // Reopen panel while first request is STILL pending
      h.render({ isOpen: true })
      check(assert.equal, h.isGenerating, false, `reopened mid-flight (shell=${studioShell}, ${firstOutcome}): unlocked`)
      check(assert.equal, h.sendButton().props.disabled, false, `reopened mid-flight (shell=${studioShell}, ${firstOutcome}): button enabled`)

      // Submit second, wanted request (and verify double-click on the second request is STILL blocked!)
      h.type('Second wanted slide after reopen')
      h.clickSendRaw()
      h.pressCmdEnterRaw()
      h.render()
      check(assert.equal, h.requests.length, 2, `reopened mid-flight (shell=${studioShell}, ${firstOutcome}): second wanted request sent once`)
      check(assert.equal, h.mintedIds.length, 2)
      check(assert.equal, h.isGenerating, true, 'second request holds the lock')

      // First request settles LATE while second request is STILL pending!
      if (firstOutcome === 'late-202') firstWait.resolve(mockResponse(acceptedBody(h.requests[0].body), 202))
      else firstWait.resolve(mockResponse({ error: 'Old request failed' }, 503))
      await settle()
      h.render()

      // Crucial: old request MUST NOT unlock second request or overwrite second request's UI!
      check(assert.equal, h.isGenerating, true, `late first ${firstOutcome} (shell=${studioShell}) must not unlock second request`)
      check(assert.equal, h.error, null, `late first ${firstOutcome} (shell=${studioShell}) must not paint stale error`)
      check(assert.equal, h.promptValue, 'Second wanted slide after reopen', `late first ${firstOutcome} (shell=${studioShell}) must not clear second draft`)
      h.pressCmdEnterRaw()
      check(assert.equal, h.requests.length, 2, 'second request lock still blocks duplicates after old request settled')

      // Now second request resolves 202
      secondWait.resolve(mockResponse(acceptedBody(h.requests[1].body), 202))
      await settle()
      h.render()
      check(assert.equal, h.isGenerating, false, 'second request releases lock on completion')
      check(assert.equal, h.placeholders.some(p => p.job_id === 'job-2'), true, 'second wanted request accepted')
      check(assert.equal, h.promptValue, '')
    }

    // 1E2. First request settles WHILE panel is closed, then panel reopens -> second wanted request works
    const waitWhileClosed = deferred()
    const hClosed = mountSlidePanel({
      panelSource,
      asyncMode: true,
      studioShell,
      onFetch: (entry, rs) => (rs.length === 1 ? waitWhileClosed.promise : Promise.resolve(mockResponse(acceptedBody(entry.body), 202))),
    })
    hClosed.type('Sent before close')
    hClosed.clickSendRaw()
    hClosed.render()
    hClosed.render({ isOpen: false })
    waitWhileClosed.resolve(mockResponse(acceptedBody(hClosed.requests[0].body), 202))
    await settle()
    hClosed.render({ isOpen: true })
    check(assert.equal, hClosed.isGenerating, false, `reopened after settle-while-closed (shell=${studioShell}): unlocked`)
    hClosed.type('Second wanted after reopen')
    hClosed.pressCmdEnterRaw()
    await settle()
    hClosed.render()
    check(assert.equal, hClosed.requests.length, 2, `reopened after settle-while-closed (shell=${studioShell}): second wanted request sent`)
    check(assert.equal, hClosed.placeholders.length, 2)
  }

  // 1F. §2 close mid-flight via unmount + remount (and verify zero late writes on unmounted instance)
  {
    const firstWait = deferred()
    const h1 = mountSlidePanel({ panelSource, asyncMode: true, studioShell: 'true', onFetch: () => firstWait.promise })
    h1.type('Before unmount')
    h1.clickSendRaw()
    h1.render()
    check(assert.equal, h1.requests.length, 1)
    h1.unmount()

    const h2 = mountSlidePanel({ panelSource, asyncMode: true, studioShell: 'true' })
    h2.type('After remount wanted request')
    h2.clickSendRaw()
    await settle()
    h2.render()
    check(assert.equal, h2.requests.length, 1, 'remounted panel accepts wanted request')
    check(assert.equal, h2.placeholders.length, 1)
    check(assert.equal, h2.isGenerating, false)

    firstWait.resolve(mockResponse(acceptedBody(h1.requests[0].body), 202))
    await settle()
    check(assert.equal, h1.lateWrites, 0, 'unmounted panel performs zero late state writes')
  }

  // 1G. Validation runs BEFORE acquiring lock (failed validation never locks panel)
  {
    const h = mountSlidePanel({ panelSource, asyncMode: true, studioShell: 'true' })
    h.clickSendRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 0, 'empty prompt blocked by validation')
    check(assert.equal, h.mintedIds.length, 0, 'empty prompt mints no UUID')
    check(assert.equal, h.isGenerating, false, 'validation failure does not lock panel')
    check(assert.match, h.error, /Describe the slide/)

    h.type('Now valid after validation error')
    h.clickSendRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 1, 'valid submit works right after validation error')
    check(assert.equal, h.placeholders.length, 1)
  }
}

// =========================================================================
// SUITE 2: AddSlideV2Panel (doubleSubmit202, shared guard, retryRejected, §2 wanted-second-request)
// =========================================================================
async function runAddSlideV2Suite(panelSource = ADD_SLIDE_V2_SRC) {
  // 2A. doubleSubmit202 — Generate (click + Cmd+Enter + Ctrl+Enter together before render)
  {
    const wait = deferred()
    const h = mountAddSlideV2({ panelSource, onFetch: () => wait.promise })
    h.type('Phased rollout milestones for Q4')

    // Dispatch click and keyboard shortcuts together synchronously before re-render
    h.clickGenerateRaw()
    const cmdEv = h.pressCmdEnterRaw()
    const ctrlEv = h.pressCtrlEnterRaw()
    h.clickGenerateRaw()

    check(assert.equal, cmdEv.defaultPrevented, true, 'V2 Generate: Cmd+Enter prevented')
    check(assert.equal, ctrlEv.defaultPrevented, true, 'V2 Generate: Ctrl+Enter prevented')
    check(assert.equal, h.mintedIds.length, 1, 'V2 doubleSubmit202(generate): exactly one UUID minted')
    check(assert.equal, h.requests.length, 1, 'V2 doubleSubmit202(generate): exactly one POST sent')
    check(assert.equal, h.requests[0].url, '/api/slides/compose')

    // Pending feedback preserved while in flight
    h.render()
    check(assert.equal, h.generateButton().props.disabled, true, 'V2 Generate button disabled while pending')
    check(assert.equal, textOf(h.generateButton()).trim(), 'Generating…', 'V2 Generate pending label preserved')
    check(assert.equal, h.textarea().props.disabled, true, 'V2 textarea disabled while pending')

    // Extra shortcut while pending still blocked
    h.pressCmdEnterRaw()
    check(assert.equal, h.requests.length, 1)

    // Resolve delayed mock 202
    wait.resolve(mockResponse(acceptedBody(h.requests[0].body, { kind: 'compose' }), 202))
    await settle()
    h.render()

    check(assert.equal, h.placeholders.length, 1, 'V2 doubleSubmit202(generate): exactly one placeholder registered')
    check(assert.equal, h.placeholders[0].job.job_id, 'v2-job-1')
    check(assert.match, h.queuedText(), /Queued\./, 'V2 Queued feedback shown')
    check(assert.equal, textOf(h.generateButton()).trim(), 'Generate slide', 'V2 pending label cleared')
  }

  // 2B. doubleSubmit202 — Regenerate (click + Cmd+Enter together before render) + accepted-job blocker preserved
  {
    const wait = deferred()
    const h = mountAddSlideV2({ panelSource, onFetch: () => wait.promise })
    h.switchToRegenerate()

    h.clickRegenerateRaw()
    const cmdEv = h.pressCmdEnterRaw()
    h.clickRegenerateRaw()

    check(assert.equal, cmdEv.defaultPrevented, true)
    check(assert.equal, h.mintedIds.length, 1, 'V2 doubleSubmit202(regenerate): exactly one UUID minted')
    check(assert.equal, h.requests.length, 1, 'V2 doubleSubmit202(regenerate): exactly one refine POST sent')
    check(assert.equal, h.requests[0].url, '/api/slides/refine')

    h.render()
    check(assert.equal, h.regenerateButton().props.disabled, true)
    check(assert.equal, textOf(h.regenerateButton()).trim(), 'Regenerating…', 'V2 Regenerate pending label preserved')

    wait.resolve(mockResponse(acceptedBody(h.requests[0].body, { kind: 'refine', target_slide_id: 'slide-3' }), 202))
    await settle()
    h.render()

    check(assert.equal, h.placeholders.length, 1, 'V2 doubleSubmit202(regenerate): one refine job accepted')
    // Existing accepted-job blocker stays active while regenRun is building
    check(assert.equal, h.regenerateButton().props.disabled, true, 'V2 existing accepted-job blocker keeps Regenerate disabled while building')
    h.clickRegenerateRaw()
    h.pressCmdEnterRaw()
    await settle()
    check(assert.equal, h.requests.length, 1, 'V2 accepted-job blocker prevents second refine while building')
  }

  // 2C. Shared synchronous guard between submit (Generate) and regenerate (Regenerate)
  {
    const wait = deferred()
    const h = mountAddSlideV2({ panelSource, onFetch: () => wait.promise })
    h.type('Draft for Add slide')
    const capturedAddClick = h.generateButton().props.onClick

    // Switch to Regenerate, fire Regenerate and immediately invoke captured Add click in same tick before render!
    h.switchToRegenerate()
    h.clickRegenerateRaw()
    capturedAddClick()

    check(assert.equal, h.mintedIds.length, 1, 'shared guard (regen -> add): only one UUID minted')
    check(assert.equal, h.requests.length, 1, 'shared guard (regen -> add): only one request sent')
    check(assert.equal, h.requests[0].url, '/api/slides/refine')

    wait.resolve(mockResponse(acceptedBody(h.requests[0].body, { kind: 'refine', target_slide_id: 'slide-3' }), 202))
    await settle()
    h.render()

    // Reverse direction: Add in flight -> captured Regenerate click in same tick is blocked by shared ref lock
    const wait2 = deferred()
    const h2 = mountAddSlideV2({ panelSource, onFetch: () => wait2.promise })
    h2.switchToRegenerate()
    const capturedRegenClick = h2.regenerateButton().props.onClick
    h2.switchToAdd()
    h2.type('Add slide winning the shared lock')

    h2.clickGenerateRaw()
    capturedRegenClick()

    check(assert.equal, h2.mintedIds.length, 1, 'shared guard (add -> regen): only one UUID minted')
    check(assert.equal, h2.requests.length, 1, 'shared guard (add -> regen): only one request sent')
    check(assert.equal, h2.requests[0].url, '/api/slides/compose')

    wait2.resolve(mockResponse(acceptedBody(h2.requests[0].body, { kind: 'compose' }), 202))
    await settle()
    h2.render()
    check(assert.equal, h2.placeholders.length, 1)
  }

  // 2D. retryRejected + ambiguous timeout/lost reply never auto-resent + §2 second wanted request after refusal
  for (const mode of ['generate', 'regenerate']) {
    for (const kind of ['http-503', 'lost-reply', 'timeout-ambiguous']) {
      let attempt = 0
      const h = mountAddSlideV2({
        panelSource,
        timeoutMs: 25,
        onFetch: (entry) => {
          attempt++
          if (attempt === 1) {
            if (kind === 'http-503') return Promise.resolve(mockResponse({ error: 'Composer refused' }, 503))
            if (kind === 'lost-reply') return Promise.reject(new Error('socket closed'))
            return new Promise((_resolve, reject) => {
              entry.signal.addEventListener('abort', () => reject(new Error('aborted')))
            })
          }
          return Promise.resolve(mockResponse(
            acceptedBody(entry.body, mode === 'regenerate' ? { kind: 'refine', target_slide_id: 'slide-3' } : { kind: 'compose' }),
            202,
          ))
        },
      })

      if (mode === 'regenerate') h.switchToRegenerate()
      else h.type('Draft that survives refusal')

      if (mode === 'regenerate') h.clickRegenerateRaw()
      else h.clickGenerateRaw()

      await new Promise(r => setTimeout(r, kind === 'timeout-ambiguous' ? 60 : 10))
      await settle()
      h.render()

      check(assert.equal, h.requests.length, 1, `V2 ${mode}/${kind}: never auto-resends`)
      check(assert.equal, h.placeholders.length, 0, `V2 ${mode}/${kind}: no placeholder registered on refusal/ambiguity`)
      check(assert.ok, Boolean(h.errorText()), `V2 ${mode}/${kind}: error message shown`)
      if (kind === 'timeout-ambiguous') {
        check(assert.match, h.errorText(), /didn't answer in time/, 'V2 ambiguous timeout keeps safe warning')
      } else if (kind === 'lost-reply') {
        check(assert.match, h.errorText(), /Couldn't confirm/, 'V2 lost reply keeps safe warning')
      }

      const btn = mode === 'regenerate' ? h.regenerateButton() : h.generateButton()
      check(assert.equal, btn.props.disabled, false, `V2 ${mode}/${kind}: button reopened after failure`)

      // §2: Second, wanted explicit retry after refusal works!
      if (mode === 'regenerate') h.clickRegenerateRaw()
      else h.pressCmdEnterRaw()
      await settle()
      h.render()

      check(assert.equal, h.requests.length, 2, `V2 ${mode}/${kind}: explicit second wanted request sent`)
      check(assert.equal, h.mintedIds.length, 2, `V2 ${mode}/${kind}: fresh UUID minted on explicit retry`)
      check(assert.equal, h.placeholders.length, 1, `V2 ${mode}/${kind}: explicit retry accepted`)
    }
  }

  // 2E. §2 wanted second request right after the first has finished (Generate & Regenerate)
  {
    const h = mountAddSlideV2({ panelSource })
    h.type('First V2 slide')
    h.clickGenerateRaw()
    await settle()
    h.render()
    check(assert.equal, h.placeholders.length, 1)

    // Immediately queue a second wanted slide (legitimate later addition)
    h.type('Second V2 slide right after first')
    h.pressCmdEnterRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 2, 'V2 Generate: second wanted request right after first finished')
    check(assert.equal, h.placeholders.length, 2)
    check(assert.notEqual, h.placeholders[0].job.job_id, h.placeholders[1].job.job_id)
  }
  {
    // Regenerate: first finishes (ready), then second wanted regenerate works
    let jobState = () => null
    const h = mountAddSlideV2({
      panelSource,
      regenJobStatus: id => jobState(id),
    })
    h.switchToRegenerate()
    h.clickRegenerateRaw()
    await settle()
    h.render()
    check(assert.equal, h.placeholders.length, 1)
    check(assert.equal, h.regenerateButton().props.disabled, true, 'locked while accepted regenerate job is building')

    // Complete job in page state and report ready
    h.state.jobs = {}
    jobState = id => (id === 'v2-job-1' ? { status: 'ready', newSlideId: 'slide-3-new' } : null)
    h.render({
      regenerate: {
        ...h.props.regenerate,
        target: { ...h.props.regenerate.target, slideId: 'slide-3-new', busy: false },
        jobStatus: id => jobState(id),
      },
    })
    check(assert.equal, h.regenerateButton().props.disabled, false, 'reopened after first regenerate finished')

    h.clickRegenerateRaw()
    await settle()
    h.render()
    check(assert.equal, h.requests.length, 2, 'V2 Regenerate: second wanted regenerate works right after first finished')
    check(assert.equal, h.placeholders.length, 2)
  }

  // 2F. §2 wanted second request after AddSlideV2Panel is closed in the middle and opened again
  {
    const sharedStorage = createMemoryStorage()
    const firstWait = deferred()
    const secondWait = deferred()
    let call = 0
    const onFetch = () => (++call === 1 ? firstWait.promise : secondWait.promise)

    const m1 = mountAddSlideV2({ panelSource, storage: sharedStorage, onFetch })
    m1.type('First slide before closing V2')
    m1.clickGenerateRaw()
    m1.render()
    check(assert.equal, m1.requests.length, 1)
    check(assert.equal, m1.generateButton().props.disabled, true)

    // Close panel mid-flight (AddSlideV2Entry unmounts AddSlideV2Panel when panelOpen becomes false)
    m1.unmount()

    // Reopen panel while Request 1 is STILL pending
    const m2 = mountAddSlideV2({ panelSource, storage: sharedStorage, onFetch })
    check(assert.equal, m2.generateButton().props.disabled, false, 'V2 reopened mid-flight: button enabled')
    m2.type('Second wanted slide after V2 reopen')

    // Submit Request 2 (and verify double-click on Request 2 is STILL guarded!)
    m2.clickGenerateRaw()
    m2.pressCmdEnterRaw()
    m2.render()
    check(assert.equal, m2.requests.length, 1, 'V2 reopened mid-flight: second wanted request sent once')
    check(assert.equal, m2.generateButton().props.disabled, true)

    // First request resolves 202 late -> unmounted m1 MUST NOT clear sharedStorage draft or break m2!
    firstWait.resolve(mockResponse(acceptedBody(m1.requests[0].body, { kind: 'compose' }), 202))
    await settle()
    m2.render()
    const key = addV2LibAll.addSlideV2DraftKey('sess-v2-1', 'pres-v2-1')
    check(assert.equal, JSON.parse(sharedStorage.map.get(key)).text, 'Second wanted slide after V2 reopen', 'unmounted V2 panel late 202 must not wipe reopened panel draft')
    check(assert.equal, m2.generateButton().props.disabled, true, 'm2 lock still held')

    // Second request resolves 202 -> succeeds cleanly
    secondWait.resolve(mockResponse(acceptedBody(m2.requests[0].body, { kind: 'compose' }), 202))
    await settle()
    m2.render()
    check(assert.equal, m2.placeholders.length, 1, 'V2 reopened second wanted request accepted')
    check(assert.equal, sharedStorage.map.has(key), false, 'm2 cleared storage after its own 202')
    check(assert.equal, textOf(m2.generateButton()).trim(), 'Generate slide')
  }

  // 2F2. §2 Regenerate closed in the middle (unmount + remount) -> second wanted request works
  {
    const firstWait = deferred()
    const secondWait = deferred()
    let call = 0
    const onFetch = () => (++call === 1 ? firstWait.promise : secondWait.promise)

    const m1 = mountAddSlideV2({ panelSource, onFetch })
    m1.switchToRegenerate()
    m1.clickRegenerateRaw()
    m1.render()
    check(assert.equal, m1.requests.length, 1)
    check(assert.equal, m1.regenerateButton().props.disabled, true)
    m1.unmount()

    // Reopen panel while first regenerate request is still unresolved -> second wanted regenerate works
    const m2 = mountAddSlideV2({ panelSource, onFetch })
    m2.switchToRegenerate()
    check(assert.equal, m2.regenerateButton().props.disabled, false, 'V2 Regenerate reopened mid-flight: button enabled')
    m2.clickRegenerateRaw()
    m2.pressCmdEnterRaw()
    m2.render()
    check(assert.equal, m2.requests.length, 1, 'V2 Regenerate reopened mid-flight: second wanted request sent once')
    firstWait.resolve(mockResponse({ error: 'Old request refused' }, 503))
    await settle()
    m2.render()
    check(assert.equal, m2.errorText(), null, 'late refusal on unmounted V2 panel does not touch reopened panel')
    secondWait.resolve(mockResponse(acceptedBody(m2.requests[0].body, { kind: 'refine', target_slide_id: 'slide-3' }), 202))
    await settle()
    m2.render()
    check(assert.equal, m2.placeholders.length, 1, 'V2 Regenerate reopened second wanted request accepted')
  }

  // 2G. CA2-2422 §A.3 Case 1: Send succeeds while closed, then panel reopened -> input is empty and Generate is off
  for (const draftSpec of [
    { label: 'default content/auto', slideType: null, contentSubtype: null, text: 'Phased rollout summary before close' },
    { label: 'content/chart', slideType: 'content', contentSubtype: 'chart', text: 'Quarterly revenue chart before close' },
    { label: 'title hero', slideType: 'title', contentSubtype: null, text: 'Q4 Launch Plan' },
  ]) {
    const sharedStorage = createMemoryStorage()
    const wait = deferred()
    const key = addV2LibAll.addSlideV2DraftKey('sess-v2-1', 'pres-v2-1')

    const m1 = mountAddSlideV2({ panelSource, storage: sharedStorage, onFetch: () => wait.promise })
    if (draftSpec.slideType) m1.selectType(draftSpec.slideType)
    if (draftSpec.contentSubtype) m1.selectSubtype(draftSpec.contentSubtype)
    m1.type(draftSpec.text)
    check(assert.equal, sharedStorage.map.has(key), true, `CA2-2422 Case 1 (${draftSpec.label}): draft saved before send`)

    m1.clickGenerateRaw()
    m1.render()
    check(assert.equal, m1.requests.length, 1, `CA2-2422 Case 1 (${draftSpec.label}): one request dispatched`)
    check(assert.equal, m1.generateButton().props.disabled, true, `CA2-2422 Case 1 (${draftSpec.label}): Generate disabled while pending`)

    // Close panel with X (unmounts AddSlideV2Panel) while send is in flight
    m1.clickClose()
    check(assert.equal, m1.closes.length, 1, `CA2-2422 Case 1 (${draftSpec.label}): close triggered`)
    m1.unmount()

    // Send succeeds while panel is closed
    wait.resolve(mockResponse(acceptedBody(m1.requests[0].body, { kind: 'compose' }), 202))
    await settle()
    check(assert.equal, m1.placeholders.length, 1, `CA2-2422 Case 1 (${draftSpec.label}): placeholder accepted while closed`)
    check(assert.equal, m1.lateWrites, 0, `CA2-2422 Case 1 (${draftSpec.label}): zero late React state writes on unmounted panel`)
    check(assert.equal, sharedStorage.map.has(key), false, `CA2-2422 Case 1 (${draftSpec.label}): matching stored draft cleared on closed success`)

    // Reopen panel -> input is empty and Generate is off (no stale sent text / double-pay risk)
    const m2 = mountAddSlideV2({ panelSource, storage: sharedStorage })
    check(assert.equal, m2.textarea().props.value, '', `CA2-2422 Case 1 (${draftSpec.label}): reopened input is empty`)
    check(assert.equal, m2.generateButton().props.disabled, true, `CA2-2422 Case 1 (${draftSpec.label}): Generate button is off on reopen`)
    m2.clickGenerateRaw()
    check(assert.equal, m2.requests.length, 0, `CA2-2422 Case 1 (${draftSpec.label}): cannot accidentally resubmit cleared draft`)
  }

  // 2H. CA2-2422 §A.3 Case 2: Panel closed while sending, reopened and another text/type/subtype edited before send settles -> newly edited draft stays
  for (const editCase of [
    {
      label: 'different text',
      initial: { slideType: 'content', contentSubtype: 'auto', text: 'First draft sent before close' },
      edit: m => m.type('Second draft typed before first send settles'),
      expected: { slideType: 'content', contentSubtype: 'auto', text: 'Second draft typed before first send settles' },
    },
    {
      label: 'different slideType (same text)',
      initial: { slideType: 'content', contentSubtype: 'auto', text: 'Q4 Launch Plan' },
      edit: m => m.selectType('title'),
      expected: { slideType: 'title', contentSubtype: 'auto', text: 'Q4 Launch Plan' },
    },
    {
      label: 'different contentSubtype (same text)',
      initial: { slideType: 'content', contentSubtype: 'auto', text: 'Q4 Revenue Trends' },
      edit: m => m.selectSubtype('chart'),
      expected: { slideType: 'content', contentSubtype: 'chart', text: 'Q4 Revenue Trends' },
    },
  ]) {
    const sharedStorage = createMemoryStorage()
    const wait = deferred()
    const key = addV2LibAll.addSlideV2DraftKey('sess-v2-1', 'pres-v2-1')

    const m1 = mountAddSlideV2({ panelSource, storage: sharedStorage, onFetch: () => wait.promise })
    m1.selectType(editCase.initial.slideType)
    m1.selectSubtype(editCase.initial.contentSubtype)
    m1.type(editCase.initial.text)
    m1.clickGenerateRaw()
    m1.render()
    check(assert.equal, m1.requests.length, 1)

    // Close mid-flight, then reopen BEFORE send settles and edit the draft
    m1.clickClose()
    m1.unmount()

    const m2 = mountAddSlideV2({ panelSource, storage: sharedStorage })
    check(assert.equal, m2.textarea().props.value, editCase.initial.text, `CA2-2422 Case 2 (${editCase.label}): draft present before settle`)
    editCase.edit(m2)

    // First send settles with 202 -> must NOT clear or overwrite the newly edited draft
    wait.resolve(mockResponse(acceptedBody(m1.requests[0].body, { kind: 'compose' }), 202))
    await settle()
    m2.render()

    check(assert.equal, m1.lateWrites, 0, `CA2-2422 Case 2 (${editCase.label}): zero late writes on unmounted panel`)
    check(assert.equal, sharedStorage.map.has(key), true, `CA2-2422 Case 2 (${editCase.label}): stored draft preserved`)
    check(assert.deepEqual, JSON.parse(sharedStorage.map.get(key)), editCase.expected, `CA2-2422 Case 2 (${editCase.label}): stored draft matches newly edited draft`)
    check(assert.equal, m2.textarea().props.value, editCase.expected.text, `CA2-2422 Case 2 (${editCase.label}): live textarea untouched`)
    check(assert.equal, m2.generateButton().props.disabled, false, `CA2-2422 Case 2 (${editCase.label}): Generate stays ready for new draft`)

    // Closing and reopening again confirms the new draft persisted in storage
    m2.unmount()
    const m3 = mountAddSlideV2({ panelSource, storage: sharedStorage })
    check(assert.equal, m3.textarea().props.value, editCase.expected.text, `CA2-2422 Case 2 (${editCase.label}): new text survives another reopen`)
    check(assert.equal, m3.typeRadio(editCase.expected.slideType).props.checked, true, `CA2-2422 Case 2 (${editCase.label}): new slideType survives another reopen`)
    if (editCase.expected.slideType === 'content') {
      check(assert.equal, m3.subtypeRadio(editCase.expected.contentSubtype).props.checked, true, `CA2-2422 Case 2 (${editCase.label}): new contentSubtype survives another reopen`)
    }
    check(assert.equal, m3.generateButton().props.disabled, false, `CA2-2422 Case 2 (${editCase.label}): Generate enabled after reopen`)
  }

  // 2I. CA2-2422 §A.3 Case 3: Send refused/failed while closed -> stored draft text stays on reopen
  for (const failureKind of ['http-503', 'lost-reply', 'timeout-ambiguous', 'submit-throw']) {
    const sharedStorage = createMemoryStorage()
    const wait = deferred()
    const key = addV2LibAll.addSlideV2DraftKey('sess-v2-1', 'pres-v2-1')
    let abortSignal = null

    const m1 = mountAddSlideV2({
      panelSource,
      storage: sharedStorage,
      timeoutMs: 25,
      ...(failureKind === 'submit-throw'
        ? { propsOver: { submit: () => wait.promise } }
        : {
          onFetch: entry => {
            if (failureKind === 'timeout-ambiguous') {
              abortSignal = entry.signal
              return new Promise((_resolve, reject) => {
                entry.signal.addEventListener('abort', () => reject(new Error('aborted')))
              })
            }
            return wait.promise
          },
        }),
    })
    m1.selectSubtype('chart')
    m1.type('Draft that must survive refusal while closed')
    m1.clickGenerateRaw()
    m1.render()

    // Close panel while send is in flight
    m1.clickClose()
    m1.unmount()

    // Refuse / fail while closed
    if (failureKind === 'http-503') wait.resolve(mockResponse({ error: 'Composer refused' }, 503))
    else if (failureKind === 'lost-reply') wait.reject(new Error('socket closed'))
    else if (failureKind === 'submit-throw') wait.reject(new Error('unexpected submit failure'))
    else await new Promise(r => setTimeout(r, 60))
    await settle()

    if (failureKind === 'timeout-ambiguous') check(assert.equal, abortSignal?.aborted, true, 'CA2-2422 Case 3 (timeout-ambiguous): request aborted')
    check(assert.equal, m1.placeholders.length, 0, `CA2-2422 Case 3 (${failureKind}): no placeholder on failure`)
    check(assert.equal, m1.lateWrites, 0, `CA2-2422 Case 3 (${failureKind}): zero late writes on unmounted panel`)
    check(assert.equal, sharedStorage.map.has(key), true, `CA2-2422 Case 3 (${failureKind}): stored draft kept after closed refusal/failure`)
    check(assert.deepEqual, JSON.parse(sharedStorage.map.get(key)), {
      slideType: 'content',
      contentSubtype: 'chart',
      text: 'Draft that must survive refusal while closed',
    }, `CA2-2422 Case 3 (${failureKind}): exact stored draft preserved`)

    // Reopen panel -> stored draft text stays and user can explicitly retry
    const m2 = mountAddSlideV2({ panelSource, storage: sharedStorage })
    check(assert.equal, m2.textarea().props.value, 'Draft that must survive refusal while closed', `CA2-2422 Case 3 (${failureKind}): draft text restored on reopen`)
    check(assert.equal, m2.subtypeRadio('chart').props.checked, true, `CA2-2422 Case 3 (${failureKind}): subtype restored on reopen`)
    check(assert.equal, m2.generateButton().props.disabled, false, `CA2-2422 Case 3 (${failureKind}): Generate enabled for explicit retry`)

    m2.clickGenerateRaw()
    await settle()
    m2.render()
    check(assert.equal, m2.requests.length, 1, `CA2-2422 Case 3 (${failureKind}): explicit retry after reopen succeeds`)
    check(assert.equal, m2.placeholders.length, 1, `CA2-2422 Case 3 (${failureKind}): retry placeholder accepted`)
    check(assert.equal, sharedStorage.map.has(key), false, `CA2-2422 Case 3 (${failureKind}): draft cleared after retry succeeds`)
  }
}

// =========================================================================
// Run both real suites + 056 comparison helper proof
// =========================================================================
await runSlidePanelSuite()
await runAddSlideV2Suite()

function readHistoricalIfAvailable(commit, rel) {
  try {
    execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: root, stdio: 'ignore' })
    return execFileSync('git', ['show', `${commit}:${rel}`], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return null
  }
}

function runStripHelperSuite() {
  check(assert.deepEqual, SUBMIT_ONCE_056_FILES, [ADD_SLIDE_V2_PATH, SLIDE_PANEL_PATH], 'helper targets exact two 056 files')
  check(assert.equal, stripSubmitOnce056('app/builder/page.tsx', 'unchanged'), 'unchanged', 'non-056 file passes through untouched')

  for (const [rel, diskSrc] of [[ADD_SLIDE_V2_PATH, ADD_SLIDE_V2_SRC], [SLIDE_PANEL_PATH, SLIDE_PANEL_SRC]]) {
    const currentSrc = stripSafeRefine062Later(rel, diskSrc)
    const recovered = stripSubmitOnce056(rel, currentSrc)
    check(assert.notEqual, recovered, currentSrc, `${rel}: helper reverses 056 hunks`)
    check(assert.equal, recovered.includes('submitLockRef'), false, `${rel}: no submitLockRef remains after inverse`)

    if (rel === ADD_SLIDE_V2_PATH) {
      const finallyCount = (recovered.match(/    \} finally \{\n      setPending\(false\)\n    \}\n/g) ?? []).length
      check(assert.equal, finallyCount, 2, `${rel}: both finally setPending(false) lines restored with exact 6-space indentation`)
      check(assert.equal, (recovered.match(/launchedNeedsInput\(result\.message\)/g) ?? []).length, 2, `${rel}: launch-wording conditionals preserved`)
    }

    // Unrelated edit outside our hunks must be preserved verbatim (so historical pins fail RED).
    const unrelatedMarker = '// unrelated-056-probe-edit'
    const withUnrelatedTail = `${currentSrc}\n${unrelatedMarker}\n`
    const strippedTail = stripSubmitOnce056(rel, withUnrelatedTail)
    check(assert.equal, strippedTail, `${recovered}\n${unrelatedMarker}\n`, `${rel}: unrelated appended edit preserved verbatim`)

    const headerAnchor = 'data-studio-v4-panel-header'
    const withUnrelatedMid = currentSrc.replace(headerAnchor, `${headerAnchor}-mutated`)
    check(assert.notEqual, withUnrelatedMid, currentSrc, `${rel}: unrelated mid-file anchor present`)
    const strippedMid = stripSubmitOnce056(rel, withUnrelatedMid)
    check(assert.equal, strippedMid.includes(`${headerAnchor}-mutated`), true, `${rel}: unrelated mid-file edit preserved`)
    check(assert.notEqual, strippedMid, recovered, `${rel}: unrelated mid-file edit still diverges from recovered original`)

    // Byte-for-byte check against b2f4f798 when git history is present.
    const original = readHistoricalIfAvailable('b2f4f798', rel)
    if (original !== null) {
      check(assert.equal, recovered, original, `${rel}: recovers b2f4f798 byte-for-byte`)
      check(assert.notEqual, strippedTail, original, `${rel}: unrelated tail edit caught against b2f4f798`)
      check(assert.notEqual, strippedMid, original, `${rel}: unrelated mid-file edit caught against b2f4f798`)
    }

    // Re-applying on already-reversed source must fail RED (0 matches).
    check(assert.throws, () => stripSubmitOnce056(rel, recovered), { code: 'ERR_ASSERTION' }, `${rel}: re-applying fails RED on 0 matches`)

    // Every hunk must fail RED on drift (0 matches) and on duplication (2 matches).
    for (const [after, _before, label] of SUBMIT_ONCE_056_PAIRS[rel]) {
      const nl = after.indexOf('\n')
      const driftedHunk = `${after.slice(0, nl)} /*drift*/${after.slice(nl)}`
      const driftedSrc = currentSrc.replace(after, () => driftedHunk)
      check(assert.notEqual, driftedSrc, currentSrc, `${rel} [${label}]: drift mutation changes source`)
      check(assert.throws, () => stripSubmitOnce056(rel, driftedSrc), { code: 'ERR_ASSERTION' }, `${rel} [${label}]: drift fails RED`)

      const duplicatedSrc = `${currentSrc}\n${after}`
      check(assert.throws, () => stripSubmitOnce056(rel, duplicatedSrc), { code: 'ERR_ASSERTION' }, `${rel} [${label}]: duplicate hunk fails RED`)
    }
  }
}
runStripHelperSuite()

// =========================================================================
// Mutation checks: prove these tests catch missing locks or broken cleanup
// =========================================================================
function mutateExact(source, from, to, label) {
  const next = source.replace(from, to)
  assert.notEqual(next, source, `Mutant anchor did not match: ${label}`)
  return next
}

const mutants = [
  [
    'SlideGenerationPanel: drop synchronous ref lock check',
    () => {
      const next = SLIDE_PANEL_SRC.replaceAll('if (submitLockRef.current !== null) return', '')
      assert.notEqual(next, SLIDE_PANEL_SRC)
      return runSlidePanelSuite(next)
    },
  ],
  [
    'SlideGenerationPanel: drop async setIsGenerating(true)',
    () => runSlidePanelSuite(mutateExact(
      SLIDE_PANEL_SRC,
      '    setIsGenerating(true)\n    try {\n      if (features.slideComposerAsyncEnabled)',
      '    try {\n      if (features.slideComposerAsyncEnabled)',
      'drop async setIsGenerating(true)',
    )),
  ],
  [
    'SlideGenerationPanel: drop isOpen close release',
    () => runSlidePanelSuite(mutateExact(
      SLIDE_PANEL_SRC,
      '  useEffect(() => {\n    if (!isOpen) {\n      submitLockRef.current = null\n      setIsGenerating(false)\n    }\n  }, [isOpen])',
      '  useEffect(() => {}, [isOpen])',
      'drop isOpen close release',
    )),
  ],
  [
    'SlideGenerationPanel: drop lock-ownership check in finally',
    () => runSlidePanelSuite(mutateExact(
      SLIDE_PANEL_SRC,
      '      if (submitLockRef.current === request) {\n        const shouldClearBusy = ownsControls()\n        submitLockRef.current = null\n        if (shouldClearBusy) setIsGenerating(false)\n      }',
      '      submitLockRef.current = null\n      setIsGenerating(false)',
      'drop lock-ownership check in finally',
    )),
  ],
  [
    'AddSlideV2Panel: drop synchronous ref lock check in generate',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      '    if (!submit || !request) return\n    if (submitLockRef.current !== null) return',
      '    if (!submit || !request) return',
      'drop V2 generate ref lock',
    )),
  ],
  [
    'AddSlideV2Panel: drop synchronous ref lock check in regenerateSlide',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      '    if (!request) return\n    if (submitLockRef.current !== null) return',
      '    if (!request) return',
      'drop V2 regenerate ref lock',
    )),
  ],
  [
    'AddSlideV2Panel: split shared lock into separate generate/regenerate refs',
    () => {
      const split = mutateExact(
        ADD_SLIDE_V2_SRC,
        '  const submitLockRef = useRef<symbol | null>(null)',
        '  const submitLockRef = useRef<symbol | null>(null)\n  const regenLockRef = useRef<symbol | null>(null)',
        'add separate regenLockRef',
      )
      const regIdx = split.indexOf('async function regenerateSlide()')
      assert.ok(regIdx > 0)
      const mutated = split.slice(0, regIdx) + split.slice(regIdx).replaceAll('submitLockRef', 'regenLockRef')
      assert.notEqual(mutated, split)
      return runAddSlideV2Suite(mutated)
    },
  ],
  [
    'AddSlideV2Panel: drop unmount storage-clear guard',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      [
        '      const result = await submit(request)',
        '      if (submitLockRef.current !== lock) {',
        '        if (result.ok) {',
        '          const stored = loadAddSlideV2Draft(storage, draftKey, options)',
        '          if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text) {',
        '            clearAddSlideV2Draft(storage, draftKey)',
        '          }',
        '        }',
        '        return',
        '      }',
      ].join('\n'),
      '      const result = await submit(request)',
      'drop V2 unmount guard',
    )),
  ],
  [
    'AddSlideV2Panel: return without clearing matching draft on closed success (CA2-2422)',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      [
        '      if (submitLockRef.current !== lock) {',
        '        if (result.ok) {',
        '          const stored = loadAddSlideV2Draft(storage, draftKey, options)',
        '          if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text) {',
        '            clearAddSlideV2Draft(storage, draftKey)',
        '          }',
        '        }',
        '        return',
        '      }',
      ].join('\n'),
      '      if (submitLockRef.current !== lock) return',
      'CA2-2422 regression: bare return while closed',
    )),
  ],
  [
    'AddSlideV2Panel: clear stored draft unconditionally on closed success (ignores edits)',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      [
        '          const stored = loadAddSlideV2Draft(storage, draftKey, options)',
        '          if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text) {',
        '            clearAddSlideV2Draft(storage, draftKey)',
        '          }',
      ].join('\n'),
      '          clearAddSlideV2Draft(storage, draftKey)',
      'CA2-2422 drop draft equality check',
    )),
  ],
  [
    'AddSlideV2Panel: ignore slideType when comparing stored draft after closed success',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      'if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text)',
      'if (stored.contentSubtype === draft.contentSubtype && stored.text === draft.text)',
      'CA2-2422 drop slideType equality check',
    )),
  ],
  [
    'AddSlideV2Panel: ignore contentSubtype when comparing stored draft after closed success',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      'if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text)',
      'if (stored.slideType === draft.slideType && stored.text === draft.text)',
      'CA2-2422 drop contentSubtype equality check',
    )),
  ],
  [
    'AddSlideV2Panel: clear stored draft on closed refusal (missing result.ok check)',
    () => runAddSlideV2Suite(mutateExact(
      ADD_SLIDE_V2_SRC,
      [
        '      if (submitLockRef.current !== lock) {',
        '        if (result.ok) {',
        '          const stored = loadAddSlideV2Draft(storage, draftKey, options)',
        '          if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text) {',
        '            clearAddSlideV2Draft(storage, draftKey)',
        '          }',
        '        }',
        '        return',
        '      }',
      ].join('\n'),
      [
        '      if (submitLockRef.current !== lock) {',
        '        const stored = loadAddSlideV2Draft(storage, draftKey, options)',
        '        if (stored.slideType === draft.slideType && stored.contentSubtype === draft.contentSubtype && stored.text === draft.text) {',
        '          clearAddSlideV2Draft(storage, draftKey)',
        '        }',
        '        return',
        '      }',
      ].join('\n'),
      'CA2-2422 drop result.ok check on closed clear',
    )),
  ],
]

let mutantsCaught = 0
for (const [label, runMutant] of mutants) {
  let failed = false
  try {
    await runMutant()
  } catch {
    failed = true
  }
  assert.ok(failed, `Mutant NOT caught: ${label}`)
  mutantsCaught++
}

console.log(`PASS order-056 submit-once: ${checks} checks passed, ${mutantsCaught}/${mutants.length} mutants caught`)
