// Offline Piece 070 (E17-3) elementWaitBudget proof; no network, no keys, no live calls.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

for (const name of Object.keys(process.env)) {
  if (/KEY|TOKEN|SECRET|CREDENTIAL|PASSWORD/i.test(name)) delete process.env[name]
}
let blockedSockets = 0
const denyNetwork = () => {
  blockedSockets += 1
  throw new Error('Offline elementWaitBudget harness forbids network')
}
net.connect = net.createConnection = net.Socket.prototype.connect = denyNetwork
http.request = http.get = https.request = https.get = denyNetwork
globalThis.fetch = denyNetwork

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sourceCache = new Map()
const compileCache = new Map()

function readSource(relativePath) {
  if (!sourceCache.has(relativePath)) {
    sourceCache.set(relativePath, fs.readFileSync(path.join(root, relativePath), 'utf8'))
  }
  return sourceCache.get(relativePath)
}

function compileSource(relativePath) {
  if (!compileCache.has(relativePath)) {
    compileCache.set(
      relativePath,
      ts.transpileModule(readSource(relativePath), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2020,
          jsx: ts.JsxEmit.React,
          esModuleInterop: true,
        },
      }).outputText,
    )
  }
  return compileCache.get(relativePath)
}

const flush = async () => {
  for (let i = 0; i < 100; i += 1) await Promise.resolve()
}

function createHarness({
  wait90Flag,
  textboxFlag,
  immediateFeedbackFlag,
  signedFlag,
  type = 'IMAGE',
  researchMode = 'off',
  delay = 5_000,
  sessionDelay = 0,
  stalled = false,
  studio = true,
  mintQueue = null,
  tlQueue = null,
} = {}) {
  let now = 0
  let timerSeq = 0
  let uuid = 0
  let responseDelay = delay
  let isStalled = stalled

  // Track timers created by the hook separately from mock network timers so we can assert
  // exact hook timer cleanup on settlement and owner change.
  const allTimers = new Map()
  const hookTimerIds = new Set()
  const setTimer = (fn, ms = 0, { mock = false } = {}) => {
    const id = ++timerSeq
    allTimers.set(id, { id, at: now + ms, fn, mock })
    if (!mock) hookTimerIds.add(id)
    return id
  }
  const clearTimer = id => {
    allTimers.delete(id)
    hookTimerIds.delete(id)
  }

  class ClockDate extends Date {
    static now() { return now }
  }
  const controllers = []
  class TrackedController extends AbortController {
    constructor() {
      super()
      const activeAbortListeners = new Set()
      const origAdd = this.signal.addEventListener.bind(this.signal)
      const origRemove = this.signal.removeEventListener.bind(this.signal)
      this.signal.addEventListener = (eventType, listener, options) => {
        if (eventType === 'abort') activeAbortListeners.add(listener)
        return origAdd(eventType, listener, options)
      }
      this.signal.removeEventListener = (eventType, listener, options) => {
        if (eventType === 'abort') activeAbortListeners.delete(listener)
        return origRemove(eventType, listener, options)
      }
      Object.defineProperty(this, 'activeAbortListeners', {
        get: () => activeAbortListeners.size,
      })
      controllers.push(this)
    }
  }

  let activeHookState = null
  const HookReact = {
    useRef(initial) {
      const i = activeHookState.refCursor++
      return (activeHookState.refs[i] ??= { current: initial })
    },
    useCallback: fn => fn,
    useEffect(fn, deps) {
      const state = activeHookState
      const i = state.effectCursor++
      const previous = state.effectStates[i]
      if (!previous || !deps || deps.some((v, j) => !Object.is(v, previous.deps[j]))) {
        state.pendingEffects.push(() => {
          previous?.cleanup?.()
          state.effectStates[i] = { deps, cleanup: fn() }
        })
      }
    },
  }

  const environment = {
    NEXT_PUBLIC_ELEMENTOR_URL: 'https://textlabs.example.test',
    NEXT_PUBLIC_STUDIO_V4_SHELL: studio ? 'true' : 'false',
    NEXT_PUBLIC_TEXTBOX_REQUEST_FIDELITY_ENABLED: 'true',
  }
  if (wait90Flag !== undefined) environment.NEXT_PUBLIC_STUDIO_ELEMENT_WAIT_90 = wait90Flag
  if (textboxFlag !== undefined) environment.NEXT_PUBLIC_TEXTBOX_PLANNED_TIMEOUT_ENABLED = textboxFlag
  if (immediateFeedbackFlag !== undefined) {
    environment.NEXT_PUBLIC_ELEMENT_FAILURE_IMMEDIATE_FEEDBACK_ENABLED = immediateFeedbackFlag
  }
  if (signedFlag !== undefined) {
    environment.NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS = signedFlag
  }

  const mintCalls = []
  const requests = []
  const pendingMintQueue = Array.isArray(mintQueue) ? [...mintQueue] : null
  const pendingTlQueue = Array.isArray(tlQueue) ? [...tlQueue] : null

  const makeJsonResponse = (status, payload) => {
    const serialized = JSON.stringify(payload)
    const build = () => ({
      ok: status >= 200 && status < 300,
      status,
      headers: { get: () => null },
      json: async () => JSON.parse(serialized),
      clone: () => build(),
    })
    return build()
  }

  const moduleCache = new Map()
  function load(relativePath) {
    if (moduleCache.has(relativePath)) return moduleCache.get(relativePath)
    const mod = { exports: {} }
    moduleCache.set(relativePath, mod.exports)
    vm.runInNewContext(
      compileSource(relativePath),
      {
        module: mod,
        exports: mod.exports,
        React: HookReact,
        process: { env: environment },
        Date: ClockDate,
        setTimeout: (fn, ms) => setTimer(fn, ms, { mock: false }),
        clearTimeout: clearTimer,
        AbortController: TrackedController,
        AbortSignal,
        DOMException,
        FormData,
        Blob,
        URL,
        Error,
        TypeError,
        Number,
        Math,
        crypto: { randomUUID: () => `synthetic-${++uuid}` },
        console: { log() {}, warn() {}, error() {}, info() {} },
        fetch: async (url, init = {}) => {
          const target = String(url)
          if (target === '/api/identity/text-labs-token') {
            mintCalls.push({ at: now, url: target, init, signal: init.signal })
            assert.equal(init.signal, undefined, 'shared mint fetch must not bind to a caller signal')
            if (pendingMintQueue && pendingMintQueue.length > 0) {
              const next = pendingMintQueue.shift()
              const value = typeof next === 'function' ? await next({ at: now, url: target, init }) : await next
              return value && typeof value.json === 'function'
                ? value
                : makeJsonResponse(200, value)
            }
            return makeJsonResponse(200, {
              token: `synthetic-token-${mintCalls.length}`,
              expires_at: Math.floor(now / 1000) + 540,
            })
          }
          assert.ok(target.startsWith('https://textlabs.example.test/'), `offline fake URL only: ${target}`)
          const body = JSON.parse(init.body)
          const headers = { ...(init.headers ?? {}) }
          requests.push({ at: now, url: target, headers, body, signal: init.signal })
          if (pendingTlQueue && pendingTlQueue.length > 0) {
            const next = pendingTlQueue.shift()
            if (next !== null) {
              const value = typeof next === 'function' ? await next({ at: now, url: target, headers, body, init }) : await next
              return value
            }
          }
          return await new Promise((resolve, reject) => {
            let networkTimer = null
            const onAbort = () => {
              if (networkTimer !== null) clearTimer(networkTimer)
              reject(new DOMException('Aborted', 'AbortError'))
            }
            if (init.signal?.aborted) {
              onAbort()
              return
            }
            init.signal?.addEventListener('abort', onAbort, { once: true })
            if (!isStalled) {
              networkTimer = setTimer(() => {
                init.signal?.removeEventListener('abort', onAbort)
                const returnedElement = body.component_type === 'IMAGE'
                  ? {
                      component_type: 'IMAGE',
                      image_url: 'https://offline.invalid/generated.png',
                      grid_position: { start_col: 2, start_row: 4, position_width: 10, position_height: 6 },
                    }
                  : {
                      component_type: body.component_type,
                      html: `<div>Synthetic ${body.component_type}</div>`,
                      grid_position: { start_col: 2, start_row: 4, position_width: 10, position_height: 6 },
                    }
                resolve(makeJsonResponse(200, { success: true, elements: [returnedElement] }))
              }, responseDelay, { mock: true })
            }
          })
        },
        require: id => {
          if (id === 'react') return HookReact
          const rel = id.startsWith('@/')
            ? id.slice(2)
            : id.startsWith('.')
              ? path.normalize(path.join(path.dirname(relativePath), id))
              : null
          if (rel) return load(`${rel}.ts`)
          throw new Error(`Unexpected dependency: ${id}`)
        },
      },
      { filename: relativePath },
    )
    moduleCache.set(relativePath, mod.exports)
    return mod.exports
  }

  const { useTextLabsGeneration } = load('hooks/use-textlabs-generation.ts')

  function addWaiter({
    waiterType = type,
    waiterResearchMode = researchMode,
    blankId = 'blank-1',
    presentationId = 'deck-1',
  } = {}) {
    let leaseCurrent = true
    const hookState = {
      refCursor: 0,
      effectCursor: 0,
      refs: [],
      effectStates: [],
      pendingEffects: [],
    }
    const commands = []
    const toasts = []
    const sessionSignals = []
    const panel = {
      blankElementId: blankId,
      editElementId: null,
      isOpen: true,
      elementType: waiterType,
      isGenerating: false,
      error: null,
      retryStrategy: null,
      mode: 'generate',
      refineContext: null,
      researchMode: waiterResearchMode,
      researchWeb: waiterResearchMode === 'on',
      researchUploadedDocs: false,
      researchKnowledgeGraph: false,
    }
    const blank = {
      elementId: blankId,
      componentType: waiterType,
      slideIndex: 0,
      startCol: 2,
      startRow: 4,
      width: 10,
      height: 6,
      status: 'blank',
    }
    let theme = {
      status: 'applied',
      requestId: 'theme-1',
      presentationId,
      themeFingerprint: 'theme-a',
      error: null,
    }
    const methods = {
      setIsGenerating: v => { panel.isGenerating = v },
      setError: v => { panel.error = v; panel.retryStrategy = null },
      setRetryStrategy: v => { panel.retryStrategy = v },
      getSnapshot: () => ({ ...panel }),
      closePanel: () => { panel.isOpen = false },
      rememberDraftForElement: () => {},
      openPanelForElement: () => {},
      resumePanelForElement: () => {},
      openPanelForRefine: () => {},
      completeBlankReplacement: () => { panel.mode = 'refine' },
      changeElementType: () => {},
    }
    const params = {
      presentationId,
      currentSlideIndex: 0,
      researchCapabilities: {
        web: { available: true },
        uploaded_documents: { available: false },
        knowledge_graph: { available: false },
      },
      generationPanel: null,
      blankElements: {
        getElement: id => (id === blank.elementId ? blank : undefined),
        updatePosition: () => {},
        updateGenerationMetadata: () => {},
        setStatus: (_id, status) => { blank.status = status },
        removeElement: () => { blank.status = 'removed' },
        addElement: () => {},
        trackElement: () => {},
      },
      textLabsSession: {
        ensureSession: async signal => {
          sessionSignals.push(signal)
          if (sessionDelay > 0) {
            await new Promise((resolve, reject) => {
              let sid = null
              const onAbort = () => {
                if (sid !== null) clearTimer(sid)
                reject(new DOMException('Aborted', 'AbortError'))
              }
              if (signal?.aborted) {
                onAbort()
                return
              }
              signal?.addEventListener('abort', onAbort, { once: true })
              sid = setTimer(() => {
                signal?.removeEventListener('abort', onAbort)
                resolve()
              }, sessionDelay, { mock: true })
            })
          }
          return 'synthetic-session'
        },
      },
      layoutServiceApis: {
        sendElementCommand: async (action, args) => {
          commands.push({ at: now, action, args: JSON.parse(JSON.stringify(args)) })
          if (action === 'getElementGeometry') {
            return {
              success: true,
              action,
              elementId: args.elementId,
              position: { gridRow: '4/10', gridColumn: '2/12' },
            }
          }
          if (action === 'refreshElementThemeMetadata') {
            return { themeVariantId: 'variant', themeBindings: { text: '--theme-text' } }
          }
          return {
            success: true,
            elementId: action.startsWith('insert') || action.startsWith('upsert')
              ? `generated-${blankId}-${commands.length}`
              : args.elementId,
          }
        },
      },
      getThemeSyncSnapshot: () => theme,
      ensureThemeReady: async () => ({ ready: true, source: 'director', sync: theme }),
      toast: opts => { toasts.push({ at: now, ...opts }) },
    }
    const initialPresentationId = presentationId
    params.layoutServiceApis.captureStudioElementGeneration = () => ({
      sendElementCommand: params.layoutServiceApis.sendElementCommand,
      isCurrent: () => leaseCurrent && params.presentationId === initialPresentationId,
    })

    let api
    function render() {
      hookState.refCursor = 0
      hookState.effectCursor = 0
      params.generationPanel = { ...panel, ...methods }
      const previous = activeHookState
      activeHookState = hookState
      try {
        api = useTextLabsGeneration(params)
        while (hookState.pendingEffects.length) hookState.pendingEffects.shift()()
      } finally {
        activeHookState = previous
      }
      return api
    }
    render()

    return {
      render,
      params,
      panel,
      blank,
      commands,
      toasts,
      sessionSignals,
      get api() { return api },
      setLease: value => { leaseCurrent = value },
      setTheme: next => { theme = next },
      unmount: () => {
        for (const state of hookState.effectStates) state?.cleanup?.()
      },
    }
  }

  const primary = addWaiter({
    waiterType: type,
    waiterResearchMode: researchMode,
    blankId: 'blank-1',
    presentationId: 'deck-1',
  })

  async function advance(ms) {
    await flush()
    const target = now + ms
    while (true) {
      const next = [...allTimers.values()]
        .filter(t => t.at <= target)
        .sort((a, b) => a.at - b.at || a.id - b.id)[0]
      if (!next) break
      allTimers.delete(next.id)
      hookTimerIds.delete(next.id)
      now = next.at
      next.fn()
      await flush()
    }
    now = target
    await flush()
  }

  function form(componentType = type) {
    const base = {
      componentType,
      prompt: `Synthetic ${componentType} prompt`,
      count: 1,
      useDeckTheme: false,
      positionConfig: {
        start_col: 2,
        start_row: 4,
        position_width: 10,
        position_height: 6,
        auto_position: false,
      },
    }
    if (componentType === 'IMAGE') {
      return { ...base, imageConfig: { operation: 'generate', style: 'photorealistic' } }
    }
    if (componentType === 'TEXT_BOX') {
      return { ...base, structure: 'SECTIONS', textboxConfig: {}, compose: false }
    }
    if (componentType === 'CHART') {
      return { ...base, chartConfig: { requested_data_source_mode: 'illustrative' } }
    }
    if (componentType === 'TABLE') {
      return { ...base, tableConfig: { structure_mode: 'AUTO' } }
    }
    if (componentType === 'DIAGRAM_AUTO' || componentType === 'CLOUD_ARCHITECTURE') {
      return {
        ...base,
        diagramConfig: { diagram_type: componentType },
        generationConfig: { version: 'diagram_generation_config_v1', diagram_type: componentType },
      }
    }
    return base
  }

  return {
    load,
    addWaiter,
    makeJsonResponse,
    render: primary.render,
    params: primary.params,
    panel: primary.panel,
    blank: primary.blank,
    mintCalls,
    requests,
    commands: primary.commands,
    toasts: primary.toasts,
    controllers,
    sessionSignals: primary.sessionSignals,
    advance,
    flush,
    form,
    get api() { return primary.api },
    get now() { return now },
    get hookTimerCount() { return hookTimerIds.size },
    setLease: primary.setLease,
    setResponse: ({ delay: nextDelay, stalled: nextStalled }) => {
      if (nextDelay !== undefined) responseDelay = nextDelay
      if (nextStalled !== undefined) isStalled = nextStalled
    },
    setTheme: primary.setTheme,
    unmount: primary.unmount,
  }
}

const insertionCommands = commands => commands.filter(
  c => c.action.startsWith('insert') || c.action.startsWith('upsert'),
)

const DIAGRAM_TYPES = [
  'CODE_DISPLAY',
  'KANBAN_BOARD',
  'GANTT_CHART',
  'CHEVRON_MATURITY',
  'IDEA_BOARD',
  'CLOUD_ARCHITECTURE',
  'LOGICAL_ARCHITECTURE',
  'DATA_ARCHITECTURE',
  'CUSTOM',
  'DIAGRAM_AUTO',
]
const FAST_TYPES = ['IMAGE', 'CHART', 'TABLE', 'METRICS', 'SHAPE', 'ICON_LABEL']

let checks = 0
function test(name, fn) {
  return Promise.resolve().then(fn).then(() => {
    checks += 1
  })
}

async function elementWaitBudget() {
  // 1. Both switches stay strictly OFF when missing or given non-'true' literals.
  await test('both switches stay off when missing or non-true literals', () => {
    for (const literal of [undefined, '', 'false', '0', '1', 'TRUE', 'yes']) {
      const h = createHarness({ wait90Flag: literal, textboxFlag: literal })
      const mod = h.load('lib/element-generation-timeout.ts')
      assert.equal(mod.FAST_ELEMENT_GENERATION_TIMEOUT_MS, 30_000, 'exported fast constant stays 30s')
      assert.equal(mod.isElementWait90Enabled(), false, `wait90 stays off for ${String(literal)}`)
      assert.equal(mod.isTextboxPlannedTimeoutEnabled(), false, `textbox stays off for ${String(literal)}`)
      for (const t of FAST_TYPES) {
        assert.equal(mod.resolveElementGenerationTimeoutMs(t, 'off'), 30_000, `${t} off stays 30s`)
      }
      assert.equal(mod.resolveElementGenerationTimeoutMs('TEXT_BOX', 'off'), 30_000, 'TEXT_BOX off stays 30s')
      assert.equal(mod.resolveElementGenerationTimeoutMs('TEXT_BOX', 'on'), 150_000, 'TEXT_BOX research stays 150s')
      assert.equal(mod.resolveElementGenerationTimeoutMs('INFOGRAPHIC', 'off'), 300_000, 'INFOGRAPHIC stays 300s')
      assert.equal(mod.resolveElementGenerationTimeoutMs('INFOGRAPHIC', 'on'), 300_000, 'INFOGRAPHIC on stays 300s')
      for (const d of DIAGRAM_TYPES) {
        assert.equal(mod.resolveElementGenerationTimeoutMs(d, 'off'), 150_000, `${d} off stays 150s`)
        assert.equal(mod.resolveElementGenerationTimeoutMs(d, 'on'), 150_000, `${d} on stays 150s`)
      }
    }
  })

  // 2. All 4 switch combinations preserve priority: Infographic (300s) > Diagram (150s) > TextBox planned (180s) > Research (150s) > Fast (90s or 30s).
  await test('all 4 switch combinations preserve priority and diagram/infographic/research budgets', () => {
    const matrix = [
      { wait90Flag: undefined, textboxFlag: undefined, fast: 30_000, textboxOff: 30_000 },
      { wait90Flag: undefined, textboxFlag: 'true', fast: 30_000, textboxOff: 180_000 },
      { wait90Flag: 'true', textboxFlag: undefined, fast: 90_000, textboxOff: 90_000 },
      { wait90Flag: 'true', textboxFlag: 'true', fast: 90_000, textboxOff: 180_000 },
    ]
    for (const row of matrix) {
      const mod = createHarness({
        wait90Flag: row.wait90Flag,
        textboxFlag: row.textboxFlag,
      }).load('lib/element-generation-timeout.ts')
      assert.equal(mod.resolveElementGenerationTimeoutMs('INFOGRAPHIC', 'off'), 300_000)
      assert.equal(mod.resolveElementGenerationTimeoutMs('INFOGRAPHIC', 'on'), 300_000)
      for (const d of DIAGRAM_TYPES) {
        assert.equal(mod.resolveElementGenerationTimeoutMs(d, 'off'), 150_000)
        assert.equal(mod.resolveElementGenerationTimeoutMs(d, 'on'), 150_000)
      }
      assert.equal(mod.resolveElementGenerationTimeoutMs('TEXT_BOX', 'off'), row.textboxOff)
      assert.equal(mod.resolveElementGenerationTimeoutMs('TEXT_BOX', 'on'), 150_000)
      assert.equal(mod.resolveElementGenerationTimeoutMs('TABLE', 'on'), 150_000)
      assert.equal(mod.resolveElementGenerationTimeoutMs('CHART', 'on'), 150_000)
      for (const t of FAST_TYPES) {
        assert.equal(mod.resolveElementGenerationTimeoutMs(t, 'off'), row.fast)
      }
    }
  })

  // 3. Image returning at 59 seconds (WAIT_90=true): forces research off, shows "Still waiting" at 30s, succeeds at 59s with one request and one insertion.
  await test('image returning at 59s succeeds with Still waiting at 30s, 1 request, 1 insertion, timers cleared', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      researchMode: 'on', // hook forces IMAGE to effectiveResearchMode='off' (fast branch -> 90s)
      delay: 59_000,
    })
    const first = h.api.handleGenerate(h.form('IMAGE'))
    // Repeated click while in flight is rejected synchronously; still one request & one insertion.
    const duplicate = await h.api.handleGenerate(h.form('IMAGE'))
    assert.equal(duplicate.status, 'failed')

    await h.advance(29_999)
    assert.equal(h.toasts.length, 0, 'no Still waiting before 30s')
    assert.equal(h.panel.error, null)
    assert.equal(h.hookTimerCount, 2, 'timeout + still-waiting timers active before 30s')

    await h.advance(1)
    assert.equal(h.now, 30_000)
    assert.equal(h.toasts.length, 1, 'Still waiting toast fires once at 30s')
    assert.equal(h.toasts[0].title, 'Still waiting')
    assert.equal(h.toasts[0].description, 'Still waiting for this element to finish.')
    const waitingOverlays = h.commands.filter(
      c => c.action === 'setElementGenerationState' && c.args.generating === true && c.args.label === 'Still waiting',
    )
    assert.equal(waitingOverlays.length, 1, 'canvas overlay updates to Still waiting at 30s')
    assert.equal(h.panel.error, null, 'Still waiting is not an error alert')

    await h.advance(29_000)
    const result = await first
    assert.equal(result.status, 'inserted')
    assert.equal(h.requests.length, 1, 'exactly one Text Labs request')
    assert.equal(h.requests[0].body.deadline_ms, undefined, 'non-diagram payload stays untouched')
    assert.equal(insertionCommands(h.commands).length, 1, 'exactly one insertion per click')
    assert.equal(h.blank.status, 'removed')
    assert.equal(h.panel.error, null)
    assert.equal(h.panel.isGenerating, false)
    assert.equal(h.hookTimerCount, 0, 'all timers cleared on settlement')

    // Advancing past 90s must never fire a stale timeout.
    await h.advance(60_000)
    assert.equal(h.panel.error, null)
    assert.equal(h.requests.length, 1)
  })

  // 4. Plain text box returning at 119 seconds (both switches ON): survives past 30s and 90s, succeeds at 119s.
  await test('plain text box returning at 119s succeeds on 180s planned budget with 1 request and 1 insertion', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'TEXT_BOX',
      researchMode: 'off',
      delay: 119_000,
    })
    const work = h.api.handleGenerate(h.form('TEXT_BOX'))
    const duplicate = await h.api.handleGenerate(h.form('TEXT_BOX'))
    assert.equal(duplicate.status, 'failed')

    await h.advance(30_000)
    assert.equal(h.toasts.length, 1)
    assert.equal(h.toasts[0].title, 'Still waiting')
    assert.equal(h.requests[0].signal.aborted, false)

    await h.advance(60_000)
    assert.equal(h.now, 90_000)
    assert.equal(h.requests[0].signal.aborted, false, 'plain text box must not abort at 90s')
    assert.equal(h.panel.error, null)

    await h.advance(29_000)
    const result = await work
    assert.equal(result.status, 'inserted')
    assert.equal(h.requests.length, 1, 'exactly one Text Labs request')
    assert.equal(h.requests[0].body.deadline_ms, undefined, 'TEXT_BOX payload stays untouched')
    assert.equal(insertionCommands(h.commands).length, 1, 'exactly one insertion per click')
    assert.equal(h.blank.status, 'removed')
    assert.equal(h.panel.error, null)
    assert.equal(h.panel.isGenerating, false)
    assert.equal(h.hookTimerCount, 0, 'timers cleared on settlement')

    await h.advance(100_000)
    assert.equal(h.panel.error, null)
    assert.equal(h.requests.length, 1)
  })

  // 5. Stalled image at 90 seconds (WAIT_90=true): shows Still waiting at 30s, stops at 90s with exact timeout sentence, never auto-submits.
  await test('stalled image aborts at 90s with exact timeout sentence and never auto-submits', async () => {
    for (const immediateFeedbackFlag of [undefined, 'true']) {
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        immediateFeedbackFlag,
        type: 'IMAGE',
        stalled: true,
      })
      const work = h.api.handleGenerate(h.form('IMAGE'))

      await h.advance(30_000)
      assert.equal(h.toasts.length, 1)
      assert.equal(h.toasts[0].title, 'Still waiting')
      assert.equal(h.requests[0].signal.aborted, false)

      await h.advance(59_999)
      assert.equal(h.requests[0].signal.aborted, false, 'not aborted before 90s')
      assert.equal(h.panel.error, null)

      await h.advance(1)
      const result = await work
      assert.equal(h.now, 90_000)
      assert.equal(result.status, 'failed')
      assert.equal(h.requests.length, 1, 'no automatic replacement request on timeout')
      assert.equal(h.requests[0].signal.aborted, true)
      assert.equal(h.panel.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(result.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(h.blank.status, 'blank')
      assert.equal(h.panel.isGenerating, false)
      assert.equal(h.hookTimerCount, 0)
      assert.equal(
        h.commands.some(c => c.action === 'setElementGenerationState' && c.args.generating === false),
        true,
        'overlay cleared on timeout',
      )

      // Advancing further never triggers an auto-retry or duplicate notice.
      await h.advance(90_000)
      assert.equal(h.requests.length, 1)
    }
  })

  // 6. Both switches OFF: stalled image aborts at 30s with legacy message and no Still waiting notice.
  await test('switches off preserve legacy 30s timeout for IMAGE and TEXT_BOX without Still waiting', async () => {
    for (const type of ['IMAGE', 'TEXT_BOX']) {
      const h = createHarness({
        wait90Flag: undefined,
        textboxFlag: undefined,
        type,
        stalled: true,
      })
      const work = h.api.handleGenerate(h.form(type))
      await h.advance(30_000)
      const result = await work
      assert.equal(result.status, 'failed')
      assert.equal(h.requests.length, 1)
      assert.equal(h.requests[0].signal.aborted, true)
      assert.match(h.panel.error, /Generation timed out after 30 seconds/)
      assert.equal(h.toasts.length, 0, 'no Still waiting toast when switch is off')
      assert.equal(h.hookTimerCount, 0)
    }
  })

  // 7. Manual cancellation (before 30s and after 30s): distinguished from timeout, never shows timeout message, clears timers, never auto-submits, allows later explicit click.
  await test('manual cancellation is distinguished from timeout, clears timers, and allows later explicit click', async () => {
    for (const [cancelAtMs, immediateFeedbackFlag] of [[10_000, undefined], [10_000, 'true'], [45_000, undefined]]) {
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        immediateFeedbackFlag,
        type: 'IMAGE',
        stalled: true,
      })
      const work = h.api.handleGenerate(h.form('IMAGE'))
      await h.advance(cancelAtMs)
      h.controllers[0].abort()
      const result = await work

      assert.equal(result.status, 'failed')
      assert.equal(h.requests.length, 1, 'manual cancel does not auto-submit')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(h.panel.error, null, 'manual cancel must not show timeout error')
      assert.equal(
        h.toasts.some(t => t.title === 'Element generation failed'),
        false,
        'manual cancel must not fire failure toast',
      )
      assert.equal(h.blank.status, 'blank')
      assert.equal(h.panel.isGenerating, false)
      assert.equal(h.hookTimerCount, 0, 'timers cleared immediately on manual cancel')

      const toastsAtCancel = h.toasts.length
      await h.advance(100_000)
      assert.equal(h.toasts.length, toastsAtCancel, 'no late Still waiting or failure toast after manual cancel')
      assert.equal(h.panel.error, null)
      assert.equal(h.requests.length, 1)

      // A later explicit user click works normally.
      h.setResponse({ delay: 2_000, stalled: false })
      const retryWork = h.api.handleGenerate(h.form('IMAGE'))
      await h.advance(2_000)
      const retryResult = await retryWork
      assert.equal(retryResult.status, 'inserted')
      assert.equal(h.requests.length, 2)
      assert.equal(insertionCommands(h.commands).length, 1)
    }
  })

  // 8. Same resolved duration spans AbortController (session + request) and diagram request deadline.
  await test('same resolved duration governs AbortController (session + request) and diagram deadline', async () => {
    // IMAGE with 20s session delay + 80s response delay aborts at total 90s (not 110s).
    const img = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      sessionDelay: 20_000,
      delay: 80_000,
    })
    const imgWork = img.api.handleGenerate(img.form('IMAGE'))
    await img.advance(20_000)
    assert.equal(img.requests.length, 1)
    assert.equal(img.sessionSignals[0], img.requests[0].signal, 'one shared AbortController spans session and fetch')
    assert.equal(img.controllers.length, 1)
    await img.advance(70_000)
    const imgResult = await imgWork
    assert.equal(img.now, 90_000)
    assert.equal(imgResult.status, 'failed')
    assert.equal(img.requests[0].signal.aborted, true)
    assert.equal(img.panel.error, 'We stopped waiting. Check the slide before trying again.')
    assert.equal(img.hookTimerCount, 0)

    // Diagram with 10s session delay keeps exact 150s budget -> deadline_ms = 150_000 - 10_000 - 10_000 = 130_000.
    const diag = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'CLOUD_ARCHITECTURE',
      sessionDelay: 10_000,
      delay: 5_000,
    })
    const diagWork = diag.api.handleGenerate(diag.form('CLOUD_ARCHITECTURE'))
    await diag.advance(15_000)
    const diagResult = await diagWork
    assert.equal(diagResult.status, 'inserted')
    assert.equal(diag.requests.length, 1)
    assert.equal(diag.requests[0].body.deadline_ms, 130_000, 'diagram backend deadline uses unchanged 150s browser budget')
    assert.equal(diag.hookTimerCount, 0)
    assert.equal(diag.toasts.some(t => t.title === 'Still waiting'), false, 'no Still waiting when settled at 15s')
  })

  // 9. Settlement before 30s clears Still waiting and timeout timers immediately.
  await test('fast settlement before 30s clears both timers with no Still waiting', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      delay: 5_000,
    })
    const work = h.api.handleGenerate(h.form('IMAGE'))
    await h.advance(5_000)
    const result = await work
    assert.equal(result.status, 'inserted')
    assert.equal(h.hookTimerCount, 0)
    await h.advance(100_000)
    assert.equal(h.toasts.some(t => t.title === 'Still waiting'), false)
    assert.equal(h.panel.error, null)
  })

  // 10. Timer cleanup on owner change: presentation switch, unmount, and retired viewer lease.
  await test('presentation owner change immediately clears timers and suppresses Still waiting / timeout / stale insert', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      delay: 59_000,
    })
    const work = h.api.handleGenerate(h.form('IMAGE'))
    await h.advance(10_000)
    assert.equal(h.hookTimerCount, 2)

    h.params.presentationId = 'deck-2'
    h.render()
    assert.equal(h.hookTimerCount, 0, 'both timers cleared immediately on presentation owner change')
    assert.equal(h.requests[0].signal.aborted, true)

    const result = await work
    assert.equal(result.status, 'failed')
    await h.advance(100_000)
    assert.equal(h.toasts.some(t => t.title === 'Still waiting'), false)
    assert.equal(h.panel.error, null, 'new presentation panel not overwritten')
    assert.equal(insertionCommands(h.commands).length, 0)
    assert.equal(h.requests.length, 1)
  })

  await test('unmount immediately clears timers and suppresses late notices or insertions', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      delay: 59_000,
    })
    const work = h.api.handleGenerate(h.form('IMAGE'))
    await h.advance(10_000)
    assert.equal(h.hookTimerCount, 2)

    h.unmount()
    assert.equal(h.hookTimerCount, 0, 'both timers cleared immediately on unmount')
    assert.equal(h.requests[0].signal.aborted, true)

    const result = await work
    assert.equal(result.status, 'failed')
    await h.advance(100_000)
    assert.equal(h.toasts.length, 0)
    assert.equal(h.panel.error, null)
    assert.equal(insertionCommands(h.commands).length, 0)
    assert.equal(h.requests.length, 1)
  })

  await test('retired viewer lease aborts cleanly at 30s without manual abort, Still waiting, or timeout copy', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      stalled: true,
    })
    const work = h.api.handleGenerate(h.form('IMAGE'))
    await h.advance(10_000)
    assert.equal(h.hookTimerCount, 2)

    h.setLease(false)
    await h.advance(20_000) // hits 30s Still waiting check -> sees retired lease -> clears timers & aborts cleanly
    assert.equal(h.now, 30_000)
    assert.equal(h.requests[0].signal.aborted, true, 'retired lease aborts stalled request without hanging')
    assert.equal(h.hookTimerCount, 0, 'retired lease clears all timers')
    const result = await work
    assert.equal(result.status, 'failed')
    assert.equal(h.panel.isGenerating, false, 'busy state settles on its own')
    assert.equal(h.toasts.some(t => t.title === 'Still waiting'), false)
    assert.equal(h.panel.error, null, 'retired lease does not write timeout copy to panel')
    assert.equal(insertionCommands(h.commands).length, 0)
    assert.equal(h.requests.length, 1)
  })

  await test('theme change suppresses Still waiting at 30s while preserving 90s deadline abort (no hang)', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      type: 'IMAGE',
      stalled: true,
    })
    const form = { ...h.form('IMAGE'), useDeckTheme: true }
    const work = h.api.handleGenerate(form)
    await h.advance(10_000)
    assert.equal(h.hookTimerCount, 2)

    h.setTheme({
      status: 'applied',
      requestId: 'theme-2',
      presentationId: 'deck-1',
      themeFingerprint: 'theme-b',
      error: null,
    })
    await h.advance(20_000) // hits 30s Still waiting check -> suppresses notice, keeps 90s deadline alive
    assert.equal(h.now, 30_000)
    assert.equal(h.toasts.some(t => t.title === 'Still waiting'), false, 'theme change suppresses Still waiting')
    assert.equal(
      h.commands.some(c => c.action === 'setElementGenerationState' && c.args.label === 'Still waiting'),
      false,
      'theme change suppresses Still waiting overlay',
    )
    assert.equal(h.hookTimerCount, 1, '90s deadline timer remains armed so stalled request cannot hang')
    assert.equal(h.requests[0].signal.aborted, false)

    await h.advance(60_000) // hits 90s deadline -> aborts cleanly
    assert.equal(h.now, 90_000)
    assert.equal(h.requests[0].signal.aborted, true, 'stalled request aborts at 90s deadline')
    const result = await work
    assert.equal(result.status, 'failed')
    assert.equal(h.panel.isGenerating, false)
    assert.equal(h.hookTimerCount, 0, 'all timers cleared after 90s deadline')
    assert.equal(insertionCommands(h.commands).length, 0)
    assert.equal(h.requests.length, 1)
  })

  await test('manual abort immediately before presentation change stays classified as manual abort', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      immediateFeedbackFlag: 'true',
      type: 'IMAGE',
      stalled: true,
    })
    const work = h.api.handleGenerate(h.form('IMAGE'))
    await h.advance(10_000)
    // Manually abort synchronously, then switch presentations before the catch microtask runs.
    h.controllers[0].abort()
    h.params.presentationId = 'deck-2'
    h.render()
    assert.equal(h.hookTimerCount, 0)
    const result = await work
    assert.equal(result.status, 'failed')
    assert.equal(h.panel.error, null)
    assert.equal(h.toasts.some(t => t.title === 'Element generation failed'), false)
    assert.equal(h.panel.isGenerating, false)
  })

  // ======================= Signed wrapper (NEXT_PUBLIC_STUDIO_TL_SIGNED_REQUESTS=true) =======================
  const deferred = () => {
    let resolve
    const promise = new Promise(r => { resolve = r })
    return { promise, resolve }
  }
  const makeGate401 = code => {
    const payload = JSON.stringify({ detail: { error_code: code, message: 'gate refused' } })
    const build = () => ({
      ok: false,
      status: 401,
      headers: { get: () => null },
      json: async () => JSON.parse(payload),
      clone: () => build(),
    })
    return build()
  }
  const tokenPayload = (label, nowMs = 0) => ({
    token: `signed-${label}`,
    expires_at: Math.floor(nowMs / 1000) + 540,
  })

  // 15. Signed happy path: fast local mint attaches X-MR-Identity-Token and 59s IMAGE succeeds once.
  await test('signed wrapper happy path: quick mint carries token and 59s IMAGE inserts once with zero leaked listeners', async () => {
    const h = createHarness({
      wait90Flag: 'true',
      textboxFlag: 'true',
      signedFlag: 'true',
      type: 'IMAGE',
      delay: 59_000,
    })
    const work = h.api.handleGenerate(h.form('IMAGE'))
    await h.advance(30_000)
    assert.equal(h.mintCalls.length, 1, 'one initial mint')
    assert.equal(h.requests.length, 1, 'one Text Labs request')
    assert.equal(h.requests[0].headers['X-MR-Identity-Token'], 'synthetic-token-1')
    assert.equal(h.toasts.length, 1)
    assert.equal(h.toasts[0].title, 'Still waiting')
    assert.equal(h.toasts[0].description, 'Still waiting for this element to finish.')

    await h.advance(29_000)
    const result = await work
    assert.equal(result.status, 'inserted')
    assert.equal(insertionCommands(h.commands).length, 1)
    assert.equal(h.panel.isGenerating, false)
    assert.equal(h.panel.error, null)
    assert.equal(h.hookTimerCount, 0)
    assert.equal(h.controllers[0].activeAbortListeners, 0, 'abort listeners cleaned up after signed request')
  })

  // 16. Stalled initial mint (90s IMAGE): 30s Still waiting, 90s timeout sentence, idle, no insert, late mint -> zero delayed dispatch.
  await test('signed wrapper stalled initial mint aborts 90s IMAGE cleanly and late mint causes zero delayed dispatch', async () => {
    for (const immediateFeedbackFlag of [undefined, 'true']) {
      const initialMint = deferred()
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        immediateFeedbackFlag,
        signedFlag: 'true',
        type: 'IMAGE',
        delay: 2_000,
        mintQueue: [() => initialMint.promise],
      })
      const work = h.api.handleGenerate(h.form('IMAGE'))

      await h.advance(29_999)
      assert.equal(h.mintCalls.length, 1, 'initial mint in flight')
      assert.equal(h.requests.length, 0, 'no Text Labs dispatch while mint is stalled')
      assert.equal(h.toasts.length, 0)

      await h.advance(1)
      assert.equal(h.now, 30_000)
      assert.equal(h.toasts.length, 1, 'exactly one waiting notice at 30s')
      assert.equal(h.toasts[0].title, 'Still waiting')
      assert.equal(h.toasts[0].description, 'Still waiting for this element to finish.')
      const waitingOverlays = h.commands.filter(
        c => c.action === 'setElementGenerationState' && c.args.generating === true && c.args.label === 'Still waiting',
      )
      assert.equal(waitingOverlays.length, 1, 'short Still waiting overlay shown once at 30s')
      assert.equal(h.panel.error, null)
      assert.equal(h.panel.isGenerating, true)
      assert.equal(h.requests.length, 0)

      await h.advance(59_999)
      assert.equal(h.controllers[0].signal.aborted, false, 'still waiting before 90s')
      assert.equal(h.panel.error, null)
      assert.equal(h.requests.length, 0)

      await h.advance(1)
      const result = await work
      assert.equal(h.now, 90_000)
      assert.equal(result.status, 'failed')
      assert.equal(result.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.isGenerating, false, 'panel returns to idle at 90s')
      assert.equal(insertionCommands(h.commands).length, 0, 'no inserted element')
      assert.equal(h.blank.status, 'blank')
      assert.equal(h.hookTimerCount, 0, 'no pending timer left after timeout')
      assert.equal(h.controllers[0].activeAbortListeners, 0, 'abort listener removed in finally')
      assert.equal(
        h.commands.some(c => c.action === 'setElementGenerationState' && c.args.generating === false),
        true,
        'overlay cleared on timeout',
      )
      assert.equal(h.requests.length, 0, 'no Text Labs request or replacement dispatched')

      // Resolve the stalled initial mint AFTER timeout -> prove ZERO delayed dispatch.
      initialMint.resolve(tokenPayload('late-initial', h.now))
      await h.advance(100_000)
      assert.equal(h.requests.length, 0, 'late initial mint resolution causes zero delayed dispatch')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(h.panel.isGenerating, false)
      assert.equal(h.hookTimerCount, 0)
      assert.equal(h.mintCalls.length, 1, 'no replacement mint')
    }
  })

  // 17. Stalled re-mint after 401 (90s IMAGE): 30s Still waiting, 90s timeout sentence, idle, no insert, late re-mint -> zero delayed resend.
  await test('signed wrapper stalled re-mint aborts 90s IMAGE cleanly and late re-mint causes zero delayed dispatch', async () => {
    for (const immediateFeedbackFlag of [undefined, 'true']) {
      const stalledRemint = deferred()
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        immediateFeedbackFlag,
        signedFlag: 'true',
        type: 'IMAGE',
        delay: 2_000,
        mintQueue: [
          tokenPayload('expired-1', 0),
          () => stalledRemint.promise,
        ],
        tlQueue: [makeGate401('SIGNED_REQUEST_EXPIRED')],
      })
      const work = h.api.handleGenerate(h.form('IMAGE'))

      await h.advance(1_000)
      assert.equal(h.mintCalls.length, 2, 're-mint started after 401 SIGNED_REQUEST_EXPIRED')
      assert.equal(h.requests.length, 1, 'only initial 401 attempt dispatched so far')
      assert.equal(h.requests[0].headers['X-MR-Identity-Token'], 'signed-expired-1')

      await h.advance(29_000)
      assert.equal(h.now, 30_000)
      assert.equal(h.toasts.length, 1, 'exactly one waiting notice at 30s during stalled re-mint')
      assert.equal(h.toasts[0].title, 'Still waiting')
      assert.equal(h.toasts[0].description, 'Still waiting for this element to finish.')
      const waitingOverlays = h.commands.filter(
        c => c.action === 'setElementGenerationState' && c.args.generating === true && c.args.label === 'Still waiting',
      )
      assert.equal(waitingOverlays.length, 1)
      assert.equal(h.requests.length, 1)

      await h.advance(59_999)
      assert.equal(h.controllers[0].signal.aborted, false)
      assert.equal(h.requests.length, 1)

      await h.advance(1)
      const result = await work
      assert.equal(h.now, 90_000)
      assert.equal(result.status, 'failed')
      assert.equal(result.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.isGenerating, false, 'panel idle at 90s')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(h.blank.status, 'blank')
      assert.equal(h.hookTimerCount, 0)
      assert.equal(h.controllers[0].activeAbortListeners, 0, 're-mint abort listener removed in finally')
      assert.equal(h.requests.length, 1, 'no resend or replacement request at timeout')

      // Resolve the stalled re-mint AFTER timeout -> prove ZERO delayed resend.
      stalledRemint.resolve(tokenPayload('late-remint', h.now))
      await h.advance(100_000)
      assert.equal(h.requests.length, 1, 'late re-mint resolution causes zero delayed resend')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(h.panel.isGenerating, false)
      assert.equal(h.hookTimerCount, 0)
      assert.equal(h.mintCalls.length, 2)
    }
  })

  // 18. 180-second plain TEXT_BOX: stalled initial mint AND stalled re-mint survive 90s, abort at 180s, late mint -> zero delayed dispatch.
  await test('signed wrapper 180s TEXT_BOX bounds both stalled initial mint and stalled re-mint with zero late dispatch', async () => {
    for (const phase of ['initial', 'remint']) {
      const stalledMint = deferred()
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        signedFlag: 'true',
        type: 'TEXT_BOX',
        researchMode: 'off',
        delay: 2_000,
        mintQueue: phase === 'initial'
          ? [() => stalledMint.promise]
          : [tokenPayload('tb-old', 0), () => stalledMint.promise],
        tlQueue: phase === 'initial' ? null : [makeGate401('SIGNED_REQUEST_INVALID')],
      })
      const expectedBeforeLate = phase === 'initial' ? 0 : 1
      const work = h.api.handleGenerate(h.form('TEXT_BOX'))

      await h.advance(30_000)
      assert.equal(h.toasts.length, 1, `${phase}: Still waiting at 30s`)
      assert.equal(h.toasts[0].description, 'Still waiting for this element to finish.')
      assert.equal(h.requests.length, expectedBeforeLate)

      await h.advance(60_000)
      assert.equal(h.now, 90_000)
      assert.equal(h.controllers[0].signal.aborted, false, `${phase}: 180s TEXT_BOX stays alive at 90s`)
      assert.equal(h.panel.isGenerating, true)
      assert.equal(h.panel.error, null)
      assert.equal(h.requests.length, expectedBeforeLate)

      await h.advance(89_999)
      assert.equal(h.controllers[0].signal.aborted, false, `${phase}: still alive before 180s`)

      await h.advance(1)
      const result = await work
      assert.equal(h.now, 180_000)
      assert.equal(result.status, 'failed')
      assert.equal(result.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.isGenerating, false)
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(h.blank.status, 'blank')
      assert.equal(h.hookTimerCount, 0)
      assert.equal(h.controllers[0].activeAbortListeners, 0)
      assert.equal(h.requests.length, expectedBeforeLate)

      stalledMint.resolve(tokenPayload(`tb-late-${phase}`, h.now))
      await h.advance(100_000)
      assert.equal(h.requests.length, expectedBeforeLate, `${phase}: late mint causes zero delayed dispatch`)
      assert.equal(insertionCommands(h.commands).length, 0)
    }
  })

  // 19. Owner change (presentation switch, unmount, retired lease) during stalled initial mint and stalled re-mint.
  await test('signed wrapper owner change (presentation switch, unmount, retired lease) aborts stalled mint/re-mint with zero late dispatch', async () => {
    for (const phase of ['initial', 'remint']) {
      const expectedRequests = phase === 'initial' ? 0 : 1
      for (const mode of ['presentation_switch', 'unmount', 'retired_lease']) {
        const stalledMint = deferred()
        const h = createHarness({
          wait90Flag: 'true',
          textboxFlag: 'true',
          signedFlag: 'true',
          type: 'IMAGE',
          delay: 2_000,
          mintQueue: phase === 'initial'
            ? [() => stalledMint.promise]
            : [tokenPayload(`owner-old-${mode}`, 0), () => stalledMint.promise],
          tlQueue: phase === 'initial' ? null : [makeGate401('SIGNED_REQUEST_REQUIRED')],
        })
        const work = h.api.handleGenerate(h.form('IMAGE'))
        await h.advance(10_000)
        assert.equal(h.requests.length, expectedRequests)
        assert.equal(h.hookTimerCount, 2)

        if (mode === 'presentation_switch') {
          h.params.presentationId = 'deck-2'
          h.render()
        } else if (mode === 'unmount') {
          h.unmount()
        } else {
          h.setLease(false)
          await h.advance(20_000)
        }

        const result = await work
        assert.equal(result.status, 'failed')
        assert.equal(h.controllers[0].signal.aborted, true, `${phase}/${mode}: signal aborted`)
        assert.equal(h.hookTimerCount, 0, `${phase}/${mode}: timers cleared`)
        assert.equal(h.controllers[0].activeAbortListeners, 0, `${phase}/${mode}: listener cleaned up`)
        assert.equal(h.panel.isGenerating, false, `${phase}/${mode}: panel idle`)
        assert.equal(h.panel.error, null, `${phase}/${mode}: no timeout error written`)
        assert.equal(h.toasts.some(t => t.title === 'Still waiting'), false, `${phase}/${mode}: no Still waiting`)
        assert.equal(insertionCommands(h.commands).length, 0)
        assert.equal(h.requests.length, expectedRequests)

        stalledMint.resolve(tokenPayload(`owner-late-${phase}-${mode}`, h.now))
        await h.advance(100_000)
        assert.equal(h.requests.length, expectedRequests, `${phase}/${mode}: late mint causes zero delayed dispatch`)
        assert.equal(insertionCommands(h.commands).length, 0)
        assert.equal(h.panel.error, null)
      }
    }
  })

  // 20. Manual abort during stalled initial mint and stalled re-mint (before and after 30s), with zero late dispatch and clean later click.
  await test('signed wrapper manual abort cancels stalled mint/re-mint silently, blocks late dispatch, and allows later click', async () => {
    for (const phase of ['initial', 'remint']) {
      const expectedRequests = phase === 'initial' ? 0 : 1
      for (const [cancelAtMs, immediateFeedbackFlag] of [[10_000, undefined], [10_000, 'true'], [45_000, undefined]]) {
        const stalledMint = deferred()
        const h = createHarness({
          wait90Flag: 'true',
          textboxFlag: 'true',
          immediateFeedbackFlag,
          signedFlag: 'true',
          type: 'IMAGE',
          delay: 2_000,
          mintQueue: phase === 'initial'
            ? [() => stalledMint.promise]
            : [tokenPayload(`manual-old-${cancelAtMs}`, 0), () => stalledMint.promise],
          tlQueue: phase === 'initial' ? null : [makeGate401('SIGNED_REQUEST_EXPIRED')],
        })
        const work = h.api.handleGenerate(h.form('IMAGE'))
        await h.advance(cancelAtMs)
        h.controllers[0].abort()
        const result = await work

        assert.equal(result.status, 'failed')
        assert.equal(h.panel.error, null, `${phase}@${cancelAtMs}: manual abort shows no timeout error`)
        assert.equal(
          h.toasts.some(t => t.title === 'Element generation failed'),
          false,
          `${phase}@${cancelAtMs}: manual abort fires no failure toast`,
        )
        assert.equal(h.panel.isGenerating, false)
        assert.equal(h.blank.status, 'blank')
        assert.equal(h.hookTimerCount, 0)
        assert.equal(h.controllers[0].activeAbortListeners, 0)
        assert.equal(insertionCommands(h.commands).length, 0)
        assert.equal(h.requests.length, expectedRequests)

        const toastsAtCancel = h.toasts.length
        stalledMint.resolve(tokenPayload(`manual-late-${phase}-${cancelAtMs}`, h.now))
        await h.advance(100_000)
        assert.equal(h.requests.length, expectedRequests, `${phase}@${cancelAtMs}: late mint causes zero delayed dispatch`)
        assert.equal(h.toasts.length, toastsAtCancel, `${phase}@${cancelAtMs}: no late notice after manual abort`)
        assert.equal(h.panel.error, null)

        // A later explicit user click succeeds once using the minted token.
        const retryWork = h.api.handleGenerate(h.form('IMAGE'))
        await h.advance(2_000)
        const retryResult = await retryWork
        assert.equal(retryResult.status, 'inserted')
        assert.equal(h.requests.length, expectedRequests + 1)
        assert.equal(
          h.requests[expectedRequests].headers['X-MR-Identity-Token'],
          `signed-manual-late-${phase}-${cancelAtMs}`,
        )
        assert.equal(insertionCommands(h.commands).length, 1)
        assert.equal(h.hookTimerCount, 0)
      }
    }
  })

  // 21. Two waiters sharing a mint: surviving waiter finishes ONCE (timeout abort, manual abort, and shared re-mint).
  await test('signed wrapper two waiters sharing a mint keep mint alive so surviving waiter finishes once', async () => {
    // 21a. Shared initial mint: Waiter 1 (IMAGE, 90s) times out at 90s; Waiter 2 (TEXT_BOX, 180s) survives and finishes once.
    {
      const sharedMint = deferred()
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        signedFlag: 'true',
        type: 'IMAGE',
        researchMode: 'off',
        delay: 5_000,
        mintQueue: [() => sharedMint.promise],
      })
      const w2 = h.addWaiter({
        waiterType: 'TEXT_BOX',
        waiterResearchMode: 'off',
        blankId: 'blank-2',
        presentationId: 'deck-1',
      })
      const work1 = h.api.handleGenerate({ ...h.form('IMAGE'), prompt: 'Waiter 1 IMAGE' })
      const work2 = w2.api.handleGenerate({ ...h.form('TEXT_BOX'), prompt: 'Waiter 2 TEXT_BOX' })

      await h.advance(30_000)
      assert.equal(h.mintCalls.length, 1, 'two concurrent waiters share a single mint call')
      assert.equal(h.requests.length, 0)
      assert.equal(h.toasts.length, 1)
      assert.equal(w2.toasts.length, 1)

      await h.advance(60_000)
      const res1 = await work1
      assert.equal(h.now, 90_000)
      assert.equal(res1.status, 'failed')
      assert.equal(h.panel.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.isGenerating, false)
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(w2.panel.isGenerating, true, 'surviving waiter remains active after first waiter times out')
      assert.equal(w2.panel.error, null)
      assert.equal(h.controllers[0].signal.aborted, true)
      assert.equal(h.controllers[0].activeAbortListeners, 0)
      assert.equal(h.controllers[1].signal.aborted, false)
      assert.equal(h.mintCalls.length, 1, 'shared mint is not restarted')
      assert.equal(h.requests.length, 0)

      await h.advance(10_000) // t = 100_000
      sharedMint.resolve(tokenPayload('shared-initial-1', h.now))
      await h.advance(5_000) // t = 105_000 -> Waiter 2 finishes
      const res2 = await work2
      assert.equal(res2.status, 'inserted', 'surviving waiter finishes cleanly after shared mint resolves')
      assert.equal(w2.panel.isGenerating, false)
      assert.equal(w2.panel.error, null)
      assert.equal(insertionCommands(w2.commands).length, 1, 'surviving waiter inserts exactly once')
      assert.equal(insertionCommands(h.commands).length, 0, 'aborted waiter never inserts')
      assert.equal(h.mintCalls.length, 1, 'still only one mint call')
      assert.equal(h.requests.length, 1, 'only surviving waiter dispatched to Text Labs')
      assert.equal(h.requests[0].body.component_type, 'TEXT_BOX')
      assert.equal(h.requests[0].body.message, 'Waiter 2 TEXT_BOX')
      assert.equal(h.requests[0].headers['X-MR-Identity-Token'], 'signed-shared-initial-1')
      assert.equal(h.hookTimerCount, 0)
      assert.equal(h.controllers[1].activeAbortListeners, 0)

      await h.advance(100_000)
      assert.equal(h.requests.length, 1, 'no delayed dispatch from Waiter 1 or duplicate from Waiter 2')
      assert.equal(insertionCommands(w2.commands).length, 1)
    }

    // 21b. Shared initial mint: Waiter 1 manually aborts at 15s; Waiter 2 (IMAGE) finishes once when mint resolves at 20s.
    {
      const sharedMint = deferred()
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        signedFlag: 'true',
        type: 'IMAGE',
        delay: 5_000,
        mintQueue: [() => sharedMint.promise],
      })
      const w2 = h.addWaiter({
        waiterType: 'IMAGE',
        waiterResearchMode: 'off',
        blankId: 'blank-2',
        presentationId: 'deck-1',
      })
      const work1 = h.api.handleGenerate({ ...h.form('IMAGE'), prompt: 'Manual-abort waiter 1' })
      const work2 = w2.api.handleGenerate({ ...h.form('IMAGE'), prompt: 'Surviving waiter 2' })

      await h.advance(15_000)
      assert.equal(h.mintCalls.length, 1)
      h.controllers[0].abort()
      const res1 = await work1
      assert.equal(res1.status, 'failed')
      assert.equal(h.panel.error, null)
      assert.equal(h.panel.isGenerating, false)
      assert.equal(h.controllers[0].activeAbortListeners, 0)
      assert.equal(w2.panel.isGenerating, true)

      await h.advance(5_000)
      sharedMint.resolve(tokenPayload('shared-manual-2', h.now))
      await h.advance(5_000)
      const res2 = await work2
      assert.equal(res2.status, 'inserted')
      assert.equal(h.mintCalls.length, 1)
      assert.equal(h.requests.length, 1)
      assert.equal(h.requests[0].body.message, 'Surviving waiter 2')
      assert.equal(h.requests[0].headers['X-MR-Identity-Token'], 'signed-shared-manual-2')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(insertionCommands(w2.commands).length, 1)
      assert.equal(h.hookTimerCount, 0)
      assert.equal(h.controllers[1].activeAbortListeners, 0)
    }

    // 21c. Shared re-mint after 401: Waiter 1 triggers stalled re-mint, Waiter 2 joins it; Waiter 1 times out at 90s; Waiter 2 finishes once.
    {
      const sharedRemint = deferred()
      const h = createHarness({
        wait90Flag: 'true',
        textboxFlag: 'true',
        signedFlag: 'true',
        type: 'IMAGE',
        delay: 5_000,
        mintQueue: [
          tokenPayload('shared-old', 0),
          () => sharedRemint.promise,
        ],
        tlQueue: [makeGate401('SIGNED_REQUEST_EXPIRED')],
      })
      const w2 = h.addWaiter({
        waiterType: 'TEXT_BOX',
        waiterResearchMode: 'off',
        blankId: 'blank-2',
        presentationId: 'deck-1',
      })
      const work1 = h.api.handleGenerate({ ...h.form('IMAGE'), prompt: 'Remint waiter 1' })
      await h.advance(5_000)
      assert.equal(h.mintCalls.length, 2, 'Waiter 1 triggered stalled re-mint')
      assert.equal(h.requests.length, 1, 'Waiter 1 initial 401 request')

      const work2 = w2.api.handleGenerate({ ...h.form('TEXT_BOX'), prompt: 'Remint waiter 2' })
      await h.advance(1_000)
      assert.equal(h.mintCalls.length, 2, 'Waiter 2 shares the in-flight re-mint without starting a third mint')
      assert.equal(h.requests.length, 1)

      await h.advance(84_000) // t = 90_000 -> Waiter 1 times out
      const res1 = await work1
      assert.equal(h.now, 90_000)
      assert.equal(res1.status, 'failed')
      assert.equal(h.panel.error, 'We stopped waiting. Check the slide before trying again.')
      assert.equal(h.panel.isGenerating, false)
      assert.equal(w2.panel.isGenerating, true)
      assert.equal(h.requests.length, 1)

      await h.advance(10_000) // t = 100_000 -> re-mint resolves
      sharedRemint.resolve(tokenPayload('shared-fresh-remint', h.now))
      await h.advance(5_000)
      const res2 = await work2
      assert.equal(res2.status, 'inserted')
      assert.equal(h.mintCalls.length, 2)
      assert.equal(h.requests.length, 2, 'initial 401 + Waiter 2 single dispatch only; Waiter 1 never resends')
      assert.equal(h.requests[1].body.message, 'Remint waiter 2')
      assert.equal(h.requests[1].headers['X-MR-Identity-Token'], 'signed-shared-fresh-remint')
      assert.equal(insertionCommands(h.commands).length, 0)
      assert.equal(insertionCommands(w2.commands).length, 1)
      assert.equal(h.hookTimerCount, 0)
    }
  })

  assert.equal(blockedSockets, 0, 'zero network sockets attempted')
  console.log(`elementWaitBudget: ${checks} checks passed (0 external sockets)`)
}

await elementWaitBudget()
