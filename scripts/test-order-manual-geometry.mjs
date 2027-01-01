// Offline Piece 111 (E02-9) manual geometry proof; no network, no keys, no live calls.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import ts from 'typescript'

for (const name of Object.keys(process.env)) {
  if (/KEY|TOKEN|SECRET|CREDENTIAL|PASSWORD/i.test(name)) delete process.env[name]
}
let blockedSockets = 0
const denyNetwork = () => {
  blockedSockets += 1
  throw new Error('Offline manual-geometry harness forbids network')
}
net.connect = net.createConnection = net.Socket.prototype.connect = denyNetwork
http.request = http.get = https.request = https.get = denyNetwork
globalThis.fetch = denyNetwork

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const hostRequire = createRequire(path.join(root, 'package.json'))
const sourceCache = new Map()
const compileCache = new Map()
const clone = value => JSON.parse(JSON.stringify(value))

function readSource(relativePath) {
  if (!sourceCache.has(relativePath)) {
    sourceCache.set(relativePath, fs.readFileSync(path.join(root, relativePath), 'utf8'))
  }
  return sourceCache.get(relativePath)
}

function compileSource(relativePath) {
  if (!compileCache.has(relativePath)) {
    const result = ts.transpileModule(readSource(relativePath), {
      fileName: relativePath,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errors.length, 0, `${relativePath} failed to compile`)
    compileCache.set(relativePath, result.outputText)
  }
  return compileCache.get(relativePath)
}

function resolveTsFile(fromRel, spec) {
  const base = spec.startsWith('@/')
    ? spec.slice(2)
    : path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec))
  for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
    const candidate = `${base}${suffix}`
    const full = path.join(root, candidate)
    if (fs.existsSync(full) && fs.statSync(full).isFile()) return candidate
  }
  throw new Error(`Cannot resolve ${spec} from ${fromRel}`)
}

// ---------------------------------------------------------------------------
// Real form harness (hooks + JSX runtime over actual repo form sources)
// ---------------------------------------------------------------------------
const depsEqual = (a, b) => Array.isArray(a) && Array.isArray(b)
  && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

function createFormHarness({
  file,
  component,
  manualFlag,
  studio = true,
  extraEnv = {},
  initialProps = {},
}) {
  const hookSlots = []
  let cursor = 0
  let dirty = false
  let pendingEffects = []
  let submitted = []
  let registeredSubmit = () => { throw new Error('submit callback not registered') }
  let latestMandatory = null
  const drafts = []
  let themeState = { mode: 'deck', overrides: null }

  const HookReact = {
    ...React,
    useState(initial) {
      const idx = cursor++
      if (hookSlots[idx] === undefined) {
        hookSlots[idx] = { value: typeof initial === 'function' ? initial() : initial }
      }
      const slot = hookSlots[idx]
      const setState = next => {
        const value = typeof next === 'function' ? next(slot.value) : next
        if (!Object.is(value, slot.value)) {
          slot.value = value
          dirty = true
        }
      }
      return [slot.value, setState]
    },
    useRef(initial) {
      const idx = cursor++
      if (hookSlots[idx] === undefined) hookSlots[idx] = { value: { current: initial } }
      return hookSlots[idx].value
    },
    useMemo(fn, deps) {
      const idx = cursor++
      if (hookSlots[idx] === undefined || !depsEqual(hookSlots[idx].deps, deps)) {
        hookSlots[idx] = { value: fn(), deps }
      }
      return hookSlots[idx].value
    },
    useCallback(fn, deps) {
      const idx = cursor++
      if (hookSlots[idx] === undefined || !depsEqual(hookSlots[idx].deps, deps)) {
        hookSlots[idx] = { value: fn, deps }
      }
      return hookSlots[idx].value
    },
    useEffect(fn, deps) {
      const idx = cursor++
      const prev = hookSlots[idx]
      if (!prev || !deps || !depsEqual(prev.deps, deps)) {
        hookSlots[idx] = { deps, cleanup: prev?.cleanup }
        pendingEffects.push(() => {
          prev?.cleanup?.()
          hookSlots[idx].cleanup = fn()
        })
      }
    },
  }

  const makeNode = (type, props) => ({ type, props: props ?? {} })
  const fakeJsx = { jsx: makeNode, jsxs: makeNode, Fragment: 'Fragment' }

  const CollapsibleSection = ({ title, isOpen, onToggle, children }) => makeNode('section', {
    'data-collapsible': title,
    isOpen,
    onToggle,
    children: [
      makeNode('button', { type: 'button', onClick: onToggle, children: title }),
      ...(isOpen ? [children] : [children]),
    ],
  })
  const ToggleRow = ({ label, field, value, options, onChange }) => makeNode('div', {
    'data-toggle-row': label,
    label,
    field,
    value,
    onChange,
    children: options.map(opt => makeNode('button', {
      type: 'button',
      'data-toggle-field': field,
      'data-toggle-value': opt.value,
      'aria-pressed': value === opt.value,
      onClick: () => onChange(field, opt.value),
      children: opt.label,
    })),
  })
  const ZIndexInput = ({ value, onChange, onAdvancedModified }) => makeNode('input', {
    'aria-label': 'Z-Index',
    type: 'number',
    value,
    onChange: e => { onChange(Number(e.target.value)); onAdvancedModified?.() },
  })
  const Empty = () => null
  const LucideStub = new Proxy({}, { get: () => Empty })

  const env = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: studio ? 'true' : 'false',
    ...extraEnv,
  }
  if (manualFlag !== undefined) env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED = manualFlag

  const cache = new Map()
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    vm.runInNewContext(
      compileSource(rel),
      {
        module: mod,
        exports: mod.exports,
        React: HookReact,
        process: { env },
        console: { log() {}, warn() {}, error() {}, info() {} },
        File: globalThis.File,
        Blob: globalThis.Blob,
        require: spec => {
          if (spec === 'react') return HookReact
          if (spec === 'react/jsx-runtime') return fakeJsx
          if (spec === 'lucide-react') return LucideStub
          if (spec.endsWith('.css')) return {}
          if (spec === '../shared/collapsible-section') return { CollapsibleSection }
          if (spec === '../shared/toggle-row') return { ToggleRow }
          if (spec === '../shared/z-index-input') return { ZIndexInput }
          if (spec === '../shared/padding-control') return { PaddingControl: Empty }
          if (spec === '../shared/font-override-section') return { FontOverrideSection: Empty }
          if (spec === '../shared/theme-source-selector') return { ThemeSourceSelector: Empty }
          if (spec === '../shared/use-theme-source-state') {
            return {
              useThemeSourceState: (_, initial) => {
                if (initial) themeState = initial
                return {
                  themeSource: themeState,
                  updateThemeSource: next => { themeState = next },
                  useDeckTheme: themeState.mode === 'deck',
                  themeOverrides: themeState.overrides ?? null,
                }
              },
            }
          }
          if (spec === '@/hooks/use-deck-theme-palette') {
            return { useDeckThemePalette: () => ({ tokens: [], cssVars: null, loading: false, error: null }) }
          }
          if (spec.startsWith('@/') || spec.startsWith('.')) {
            return load(resolveTsFile(rel, spec))
          }
          return hostRequire(spec)
        },
      },
      { filename: rel },
    )
    return mod.exports
  }

  const FormComponent = load(file)[component]
  let currentProps = {
    prompt: 'Synthetic prompt for geometry test',
    showAdvanced: true,
    isGenerating: false,
    presentationId: 'deck-1',
    panelMode: 'generate',
    slotCatalog: {
      slots: [
        { slot_name: 'body', role: 'BODY_TEXT', kind: 'body', label: 'Body', supported: true },
        { slot_name: 'slide_title', role: 'SLIDE_TITLE', kind: 'structural', label: 'Title', supported: true },
        { slot_name: 'sources', role: 'SOURCES', kind: 'system', label: 'Sources', system_managed: true, supported: true },
        { slot_name: 'logo', role: null, kind: 'accessory', accessory_type: 'LOGO', label: 'Logo', supported: true },
      ],
    },
    slotCatalogLoading: false,
    registerMandatoryConfig: cfg => { latestMandatory = cfg },
    registerSubmit: fn => { registeredSubmit = fn },
    onSubmit: data => { submitted.push(data) },
    onDraftChange: draft => { drafts.push(draft) },
    ...initialProps,
  }

  let tree = null
  function expand(node) {
    if (!node || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(expand)
    if (typeof node.type === 'function') {
      return expand(node.type(node.props))
    }
    if (node.props && 'children' in node.props) {
      return { ...node, props: { ...node.props, children: expand(node.props.children) } }
    }
    return node
  }

  function render(patchProps = {}) {
    currentProps = { ...currentProps, ...patchProps }
    for (let pass = 0; pass < 30; pass += 1) {
      cursor = 0
      dirty = false
      pendingEffects = []
      const raw = FormComponent(currentProps)
      tree = expand(raw)
      const effects = pendingEffects
      pendingEffects = []
      for (const eff of effects) eff()
      if (!dirty) return tree
    }
    throw new Error(`${component} did not settle after 30 render passes`)
  }

  function submit() {
    render()
    submitted = []
    registeredSubmit()
    assert.equal(submitted.length, 1, `${component} should submit once`)
    return submitted[0]
  }

  render()
  return {
    render,
    submit,
    getTree: () => tree,
    getMandatory: () => latestMandatory,
    getDrafts: () => drafts,
  }
}

function findNodes(tree, predicate, out = []) {
  if (!tree || typeof tree !== 'object') return out
  if (Array.isArray(tree)) {
    for (const item of tree) findNodes(item, predicate, out)
    return out
  }
  if (predicate(tree)) out.push(tree)
  findNodes(tree.props?.children, predicate, out)
  return out
}

function textOf(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return textOf(node.props?.children)
}

const findButton = (tree, label) => {
  const match = findNodes(tree, n => n.type === 'button' && textOf(n).trim() === label)[0]
  assert.ok(match, `button "${label}" not found`)
  return match
}

const findInputByAria = (tree, label) => {
  const match = findNodes(tree, n => ['input', 'select'].includes(n.type) && n.props?.['aria-label'] === label)[0]
  assert.ok(match, `input/select aria-label="${label}" not found`)
  return match
}

const findInputUnderLabel = (tree, labelText) => {
  const labelNode = findNodes(tree, n => n.type === 'label' && textOf(n).trim() === labelText)[0]
  assert.ok(labelNode, `label "${labelText}" not found`)
  const inputNode = findNodes(labelNode, n => ['input', 'select'].includes(n.type))[0]
  assert.ok(inputNode, `input under label "${labelText}" not found`)
  return inputNode
}

// ---------------------------------------------------------------------------
// Real hook + client + offline Layout store harness
// ---------------------------------------------------------------------------
function createGenerationHarness({
  manualFlag,
  studio = true,
  type = 'IMAGE',
  mode = 'generate',
  blankBounds = { startCol: 2, startRow: 4, width: 12, height: 9 },
  refineContext = null,
  responseGridPosition = { start_col: 2, start_row: 4, position_width: 12, position_height: 9 },
  responseExtra = {},
  responseElements = null,
} = {}) {
  let uuid = 0
  let refCursor = 0
  let effectCursor = 0
  const refs = []
  const effectStates = []
  const pendingEffects = []
  const HookReact = {
    useRef(initial) {
      const i = refCursor++
      return (refs[i] ??= { current: initial })
    },
    useCallback: fn => fn,
    useEffect(fn, deps) {
      const i = effectCursor++
      const previous = effectStates[i]
      if (!previous || !deps || !depsEqual(deps, previous.deps)) {
        pendingEffects.push(() => {
          previous?.cleanup?.()
          effectStates[i] = { deps, cleanup: fn() }
        })
      }
    },
  }

  const env = {
    NEXT_PUBLIC_ELEMENTOR_URL: 'https://textlabs.example.test',
    NEXT_PUBLIC_STUDIO_V4_SHELL: studio ? 'true' : 'false',
    NEXT_PUBLIC_TEXTBOX_REQUEST_FIDELITY_ENABLED: 'true',
  }
  if (manualFlag !== undefined) env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED = manualFlag

  const requests = []
  const multipartRequests = []
  const commands = []
  const toasts = []
  let sessionCalls = 0
  let themeCalls = 0
  let lastRememberedDraft = null
  let lastCompletedRefine = null
  const layoutElements = new Map()

  const blankId = mode === 'generate' && blankBounds ? 'blank-1' : null
  const blank = blankId
    ? {
        elementId: blankId,
        componentType: type,
        slideIndex: 0,
        startCol: blankBounds.startCol,
        startRow: blankBounds.startRow,
        width: blankBounds.width,
        height: blankBounds.height,
        status: 'blank',
        themeVariantId: 'variant-1',
        themeBindings: { background: 'surface' },
      }
    : null
  if (blank) {
    layoutElements.set(blank.elementId, {
      elementId: blank.elementId,
      componentType: blank.componentType,
      gridRow: `${blank.startRow}/${blank.startRow + blank.height}`,
      gridColumn: `${blank.startCol}/${blank.startCol + blank.width}`,
      zIndex: 1000,
    })
  }
  if (refineContext) {
    const g = refineContext.gridPosition ?? { start_col: 2, start_row: 4, position_width: 12, position_height: 9 }
    layoutElements.set(refineContext.elementId, {
      elementId: refineContext.elementId,
      componentType: refineContext.elementType,
      gridRow: `${g.start_row}/${g.start_row + g.position_height}`,
      gridColumn: `${g.start_col}/${g.start_col + g.position_width}`,
      zIndex: refineContext.zIndex ?? 1000,
      generationConfig: refineContext.generationConfig ?? null,
    })
  }

  const panel = {
    blankElementId: blankId,
    editElementId: refineContext?.elementId ?? null,
    isOpen: true,
    elementType: type,
    isGenerating: false,
    error: null,
    retryStrategy: null,
    mode,
    refineContext,
    researchMode: 'off',
    researchWeb: false,
    researchUploadedDocs: false,
    researchKnowledgeGraph: false,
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
        process: { env },
        Date,
        setTimeout,
        clearTimeout,
        AbortController,
        AbortSignal,
        DOMException,
        FormData,
        Blob,
        File: globalThis.File,
        URL,
        Error,
        TypeError,
        crypto: { randomUUID: () => `synthetic-${++uuid}` },
        console: { log() {}, warn() {}, error() {}, info() {} },
        fetch: async (url, init = {}) => {
          const urlStr = String(url)
          assert.ok(urlStr.startsWith('https://textlabs.example.test/'), 'offline fake URL only')
          if (urlStr.endsWith('/api/infographic/generate')) {
            const fd = init.body
            const captured = {
              url: urlStr,
              infographicConfig: JSON.parse(fd.get('infographic_config')),
              keys: Array.from(fd.keys()),
            }
            multipartRequests.push(captured)
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => ({
                success: true,
                elements: [{
                  component_type: 'INFOGRAPHIC',
                  mode: 'v1',
                  image_url: 'https://offline.invalid/infographic.png',
                  grid_position: responseGridPosition,
                  ...responseExtra,
                }],
              }),
            }
          }
          const rawBody = String(init.body)
          const body = JSON.parse(rawBody)
          requests.push({ url: urlStr, rawBody, body })
          const comp = body.component_type
          const returnedElement = comp === 'IMAGE'
            ? {
                component_type: 'IMAGE',
                image_url: 'https://offline.invalid/generated.png',
                grid_position: responseGridPosition,
                ...responseExtra,
              }
            : comp === 'INFOGRAPHIC'
              ? {
                  component_type: 'INFOGRAPHIC',
                  mode: body.infographic_config?.mode ?? 'v1',
                  ...(body.infographic_config?.mode === 'v2'
                    ? { html: '<section>Structured</section>' }
                    : { image_url: 'https://offline.invalid/infographic.png' }),
                  grid_position: responseGridPosition,
                  ...responseExtra,
                }
              : {
                  component_type: comp,
                  html: `<div>Synthetic ${comp}</div>`,
                  grid_position: responseGridPosition,
                  ...responseExtra,
                }
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ success: true, elements: responseElements ?? [returnedElement] }),
          }
        },
        require: id => {
          if (id === 'react') return HookReact
          if (id.startsWith('@/') || id.startsWith('.')) {
            return load(resolveTsFile(relativePath, id))
          }
          return hostRequire(id)
        },
      },
      { filename: relativePath },
    )
    moduleCache.set(relativePath, mod.exports)
    return mod.exports
  }

  const sendElementCommand = async (action, params) => {
    commands.push({ action, params: clone(params) })
    if (action === 'getElementGeometry') {
      const target = layoutElements.get(params.elementId)
      assert.ok(target, `Layout element ${params.elementId} must exist`)
      return {
        success: true,
        action: 'getElementGeometry',
        elementId: params.elementId,
        position: { gridRow: target.gridRow, gridColumn: target.gridColumn },
        component_type: target.componentType,
        z_index: target.zIndex,
        theme_variant_id: 'variant-1',
        theme_bindings: { background: 'surface' },
        generation_config: target.generationConfig ?? null,
      }
    }
    if (action === 'refreshElementThemeMetadata') {
      return {
        success: true,
        action,
        elementId: params.elementId,
        component_type: params.componentType,
        theme_variant_id: 'variant-1',
        theme_bindings: { background: 'surface' },
      }
    }
    if (action === 'getSlideGenerationContext') {
      return { success: true, slide_index: params.slideIndex, elements: [] }
    }
    if (action === 'getElementThemeVariants') {
      return {
        success: true,
        assignments: Array.from({ length: params.count }, (_, idx) => ({
          slot_index: idx,
          component_type: params.componentType,
          theme_variant_id: `variant-${idx + 1}`,
          theme_bindings: { background: 'surface' },
        })),
      }
    }
    if (action === 'setElementGenerationState') {
      return { success: true, elementId: params.elementId }
    }
    if (action === 'deleteElement') {
      layoutElements.delete(params.elementId)
      return { success: true, elementId: params.elementId }
    }
    if (['insertImage', 'insertTextBox', 'insertChart', 'insertDiagram', 'upsertCitedElement', 'upsertSemanticElement'].includes(action)) {
      const insertedId = params.elementId || `inserted_${++uuid}`
      const geom = params.geometry ?? params
      layoutElements.set(insertedId, {
        elementId: insertedId,
        componentType: params.componentType ?? params.metadata?.componentType ?? type,
        gridRow: geom.gridRow ?? params.gridRow,
        gridColumn: geom.gridColumn ?? params.gridColumn,
        zIndex: params.zIndex ?? 1000,
        params: clone(params),
      })
      return { success: true, elementId: insertedId }
    }
    return { success: true }
  }

  const { useTextLabsGeneration } = load('hooks/use-textlabs-generation.ts')
  const { parseGetElementGeometryResponse } = load('lib/element-geometry.ts')

  const hookParams = {
    presentationId: 'deck-1',
    currentSlideIndex: 0,
    researchCapabilities: {
      web: { available: true },
      uploaded_documents: { available: false },
      knowledge_graph: { available: false },
    },
    generationPanel: {
      ...panel,
      setIsGenerating: v => { panel.isGenerating = v },
      setError: v => { panel.error = v },
      setRetryStrategy: v => { panel.retryStrategy = v },
      getSnapshot: () => ({ ...panel }),
      closePanel: () => { panel.isOpen = false },
      rememberDraftForElement: (id, fd) => { lastRememberedDraft = { id, formData: clone(fd) } },
      openPanelForElement: () => {},
      resumePanelForElement: () => {},
      openPanelForRefine: (_t, ctx) => { lastCompletedRefine = ctx },
      completeBlankReplacement: (_t, _old, ctx) => { lastCompletedRefine = ctx },
      changeElementType: () => {},
    },
    blankElements: {
      getElement: id => (blank && id === blank.elementId ? blank : undefined),
      updatePosition: (id, startCol, startRow, width, height) => {
        if (blank && id === blank.elementId) {
          blank.startCol = startCol
          blank.startRow = startRow
          blank.width = width
          blank.height = height
        }
      },
      updateGenerationMetadata: () => {},
      setStatus: (_id, status) => { if (blank) blank.status = status },
      removeElement: () => { if (blank) blank.status = 'removed' },
      addElement: () => {},
      trackElement: () => {},
    },
    textLabsSession: {
      ensureSession: async () => {
        sessionCalls += 1
        return 'session-offline-1'
      },
    },
    layoutServiceApis: {
      sendElementCommand,
      captureStudioElementGeneration: () => ({
        isCurrent: () => true,
        sendElementCommand,
      }),
    },
    getThemeSyncSnapshot: () => ({
      status: 'applied',
      requestId: 'theme-1',
      presentationId: 'deck-1',
      themeFingerprint: 'theme-a',
      error: null,
    }),
    ensureThemeReady: async () => {
      themeCalls += 1
      return {
        ready: true,
        source: 'director',
        sync: {
          status: 'applied',
          requestId: 'theme-1',
          presentationId: 'deck-1',
          themeFingerprint: 'theme-a',
          error: null,
        },
      }
    },
    toast: t => toasts.push(t),
  }

  refCursor = 0
  effectCursor = 0
  const hook = useTextLabsGeneration(hookParams)
  while (pendingEffects.length) pendingEffects.shift()()

  const reloadElementGeometry = async elementId => {
    const resp = await sendElementCommand('getElementGeometry', { elementId })
    return clone(parseGetElementGeometryResponse(resp, elementId))
  }

  return {
    handleGenerate: hook.handleGenerate,
    requests,
    multipartRequests,
    commands,
    panel,
    toasts,
    layoutElements,
    reloadElementGeometry,
    getSessionCalls: () => sessionCalls,
    getThemeCalls: () => themeCalls,
    getLastRememberedDraft: () => lastRememberedDraft,
    getLastCompletedRefine: () => lastCompletedRefine,
    resizeLiveBlank: (startCol, startRow, width, height) => {
      assert.ok(blank)
      layoutElements.set(blank.elementId, {
        elementId: blank.elementId,
        componentType: blank.componentType,
        gridRow: `${startRow}/${startRow + height}`,
        gridColumn: `${startCol}/${startCol + width}`,
        zIndex: 1000,
      })
    },
  }
}

let checks = 0
async function check(name, fn) {
  await fn()
  checks += 1
}

// ===========================================================================
// 1. Switch strict OFF when missing or non-'true'
// ===========================================================================
await check('switch off for missing and every non-true spelling preserves baseline', async () => {
  const placeholder43 = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 12, height: 9 }
  for (const spelling of [undefined, '', 'false', '0', '1', 'TRUE', ' true', 'yes']) {
    const form = createFormHarness({
      file: 'components/generation-panel/forms/image-form.tsx',
      component: 'ImageForm',
      manualFlag: spelling,
      initialProps: { elementContext: placeholder43, targetElementId: 'blank-1' },
    })
    findButton(form.getTree(), '16:9').props.onClick()
    const formData = form.submit()
    assert.equal('uiManualPosition' in formData, false, `ImageForm must not emit uiManualPosition for ${String(spelling)}`)

    const gen = createGenerationHarness({
      manualFlag: spelling,
      type: 'IMAGE',
      blankBounds: placeholder43,
    })
    // Even if a caller manually injects uiManualPosition while switch is OFF,
    // baseline placeholder bounds win and the private field is never sent.
    const injected = {
      ...clone(formData),
      uiManualPosition: { start_col: 5, start_row: 4, position_width: 24, position_height: 14, auto_position: false },
    }
    const result = await gen.handleGenerate(injected)
    assert.equal(result.status, 'inserted')
    assert.equal(gen.requests.length, 1)
    assert.equal(gen.requests[0].rawBody.includes('uiManualPosition'), false)
    assert.equal(gen.requests[0].rawBody.includes('ui_manual_position'), false)
    assert.equal(gen.requests[0].body.image_config.width, 12, `flag ${String(spelling)} keeps 4:3 placeholder width`)
    assert.equal(gen.requests[0].body.image_config.height, 9, `flag ${String(spelling)} keeps 4:3 placeholder height`)
    assert.equal(gen.requests[0].body.image_config.aspect_ratio, '4:3', `flag ${String(spelling)} recomputes 4:3`)
    const reloaded = await gen.reloadElementGeometry(result.elementIds[0])
    assert.deepEqual(reloaded, { startCol: 2, startRow: 4, width: 12, height: 9 })
  }
})

// ===========================================================================
// 2. ratioPreset: 16:9 over 4:3 placeholder — request & reloaded geometry match
// ===========================================================================
await check('ratioPreset: choosing 16:9 over 4:3 placeholder matches in request and reloaded geometry, stripping uiManualPosition', async () => {
  const placeholder43 = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 12, height: 9 }
  const form = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder43, targetElementId: 'blank-1' },
  })
  findButton(form.getTree(), '16:9').props.onClick()
  const formData = form.submit()
  assert.deepEqual(clone(formData.uiManualPosition), {
    start_col: 5,
    start_row: 4,
    position_width: 24,
    position_height: 14,
    auto_position: false,
  })
  assert.equal(formData.imageConfig.aspect_ratio, '16:9')

  const gen = createGenerationHarness({
    manualFlag: 'true',
    type: 'IMAGE',
    blankBounds: placeholder43,
    // Backend returns stale 4:3 grid_position to prove authoritativeGridPosition overrides it.
    responseGridPosition: { start_col: 2, start_row: 4, position_width: 12, position_height: 9 },
  })
  const result = await gen.handleGenerate(formData)
  assert.equal(result.status, 'inserted')
  assert.equal('uiManualPosition' in formData, false, 'uiManualPosition stripped from formData')
  assert.equal(gen.requests.length, 1)
  const { rawBody, body } = gen.requests[0]
  assert.equal(rawBody.includes('uiManualPosition'), false, 'no private UI field on wire')
  assert.equal(rawBody.includes('ui_manual_position'), false, 'no snake_case UI field on wire')
  assert.deepEqual(body.position_config, {
    start_col: 5,
    start_row: 4,
    position_width: 24,
    position_height: 14,
    auto_position: false,
  })
  assert.equal(body.image_config.start_col, 5)
  assert.equal(body.image_config.start_row, 4)
  assert.equal(body.image_config.width, 24)
  assert.equal(body.image_config.height, 14)
  assert.equal(body.image_config.grid_column, '5/29')
  assert.equal(body.image_config.grid_row, '4/18')
  assert.equal(body.image_config.aspect_ratio, '16:9', 'selected 16:9 ratio kept verbatim (not 12:7 or 4:3)')

  const insertCmd = gen.commands.find(c => c.action === 'insertImage')
  assert.ok(insertCmd)
  assert.equal(insertCmd.params.gridColumn, '5/29')
  assert.equal(insertCmd.params.gridRow, '4/18')
  assert.equal(insertCmd.params.positionWidth, 24)
  assert.equal(insertCmd.params.positionHeight, 14)

  const reloaded = await gen.reloadElementGeometry(result.elementIds[0])
  assert.deepEqual(reloaded, { startCol: 5, startRow: 4, width: 24, height: 14 })
  assert.deepEqual(clone(gen.getLastCompletedRefine().gridPosition), {
    start_col: 5,
    start_row: 4,
    position_width: 24,
    position_height: 14,
    auto_position: false,
  })
  assert.equal('uiManualPosition' in gen.getLastRememberedDraft().formData, false)
})

await check('ratioPreset: all 5 aspect presets keep ratio verbatim; Custom derives ratio from bounds', async () => {
  const expected = {
    '16:9': [5, 4, 24, 14],
    '4:3': [8, 4, 18, 14],
    '1:1': [10, 4, 14, 14],
    '9:16': [13, 4, 7, 14],
    '3:2': [6, 4, 21, 14],
  }
  const placeholder = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 12, height: 9 }
  for (const [ratio, [col, row, w, h]] of Object.entries(expected)) {
    const form = createFormHarness({
      file: 'components/generation-panel/forms/image-form.tsx',
      component: 'ImageForm',
      manualFlag: 'true',
      initialProps: { elementContext: placeholder, targetElementId: 'blank-1' },
    })
    findButton(form.getTree(), ratio).props.onClick()
    const formData = form.submit()
    const gen = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: placeholder })
    const res = await gen.handleGenerate(formData)
    assert.equal(res.status, 'inserted')
    assert.equal(gen.requests[0].body.image_config.aspect_ratio, ratio, `${ratio} kept verbatim`)
    assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), { startCol: col, startRow: row, width: w, height: h })
  }

  // Custom width/height derives reduced aspect ratio (11.4 x 7.2 -> 19:12)
  const customForm = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder, targetElementId: 'blank-1' },
  })
  findInputByAria(customForm.getTree(), 'Image width (grid)').props.onChange({ target: { value: '11.4' } })
  findInputByAria(customForm.getTree(), 'Image height (grid)').props.onChange({ target: { value: '7.2' } })
  const customData = customForm.submit()
  const genCustom = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: placeholder })
  const customRes = await genCustom.handleGenerate(customData)
  assert.equal(customRes.status, 'inserted')
  assert.equal(genCustom.requests[0].body.image_config.aspect_ratio, '19:12')
  assert.equal(genCustom.requests[0].body.image_config.grid_column, '2/13.4')
  assert.equal(genCustom.requests[0].body.image_config.grid_row, '4/11.2')
  assert.deepEqual(await genCustom.reloadElementGeometry(customRes.elementIds[0]), { startCol: 2, startRow: 4, width: 11.4, height: 7.2 })

  // Selecting 16:9 then switching to Custom derives 12:7 from 24x14
  const switchToCustom = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder, targetElementId: 'blank-1' },
  })
  findButton(switchToCustom.getTree(), '16:9').props.onClick()
  switchToCustom.render()
  findButton(switchToCustom.getTree(), 'Custom').props.onClick()
  const switchData = switchToCustom.submit()
  const genSwitch = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: placeholder })
  await genSwitch.handleGenerate(switchData)
  assert.equal(genSwitch.requests[0].body.image_config.aspect_ratio, '12:7')

  // Clicking ONLY Custom without changing bounds keeps live blank bounds and derives ratio from live blank
  const customOnly = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder, targetElementId: 'blank-1' },
  })
  findButton(customOnly.getTree(), 'Custom').props.onClick()
  const customOnlyData = customOnly.submit()
  assert.equal(customOnlyData.uiManualPosition, undefined, 'clicking Custom alone does not set uiManualPosition')
  const genCustomOnly = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: placeholder })
  genCustomOnly.resizeLiveBlank(2, 4, 16, 8)
  await genCustomOnly.handleGenerate(customOnlyData)
  assert.equal(genCustomOnly.requests[0].body.image_config.width, 16)
  assert.equal(genCustomOnly.requests[0].body.image_config.height, 8)
  assert.equal(genCustomOnly.requests[0].body.image_config.aspect_ratio, '2:1')

  // Direct caller passing literal "Custom" with uiManualPosition derives ratio from uiManualPosition
  const genLiteralCustom = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: placeholder })
  await genLiteralCustom.handleGenerate({
    componentType: 'IMAGE',
    prompt: 'Custom literal ratio',
    count: 1,
    layout: 'horizontal',
    advancedModified: true,
    useDeckTheme: false,
    imageConfig: { placeholder_mode: false, start_col: 2, start_row: 4, width: 12, height: 9, grid_row: '4/13', grid_column: '2/14', aspect_ratio: 'Custom' },
    uiManualPosition: { start_col: 3, start_row: 4, position_width: 16, position_height: 10, auto_position: false },
  })
  assert.equal(genLiteralCustom.requests[0].body.image_config.aspect_ratio, '8:5')
})

// ===========================================================================
// 3. fractionalShape: 0.2-step fractional shape geometry preserved end-to-end
// ===========================================================================
await check('fractionalShape: 0.2-step Shape grid coordinates and size preset preserved end-to-end', async () => {
  const placeholder = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 3, height: 3 }
  const form = createFormHarness({
    file: 'components/generation-panel/forms/shape-form.tsx',
    component: 'ShapeForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder, targetElementId: 'blank-1' },
  })
  findInputByAria(form.getTree(), 'Col (grid)').props.onChange({ target: { value: '4.4' } })
  findInputByAria(form.getTree(), 'Row (grid)').props.onChange({ target: { value: '5.2' } })
  findInputByAria(form.getTree(), 'Width (grid)').props.onChange({ target: { value: '6.8' } })
  findInputByAria(form.getTree(), 'Height (grid)').props.onChange({ target: { value: '4.4' } })
  const formData = form.submit()
  assert.deepEqual(clone(formData.uiManualPosition), {
    start_col: 4.4,
    start_row: 5.2,
    position_width: 6.8,
    position_height: 4.4,
    auto_position: false,
  })

  const gen = createGenerationHarness({
    manualFlag: 'true',
    type: 'SHAPE',
    blankBounds: placeholder,
    responseGridPosition: { start_col: 2, start_row: 4, position_width: 3, position_height: 3 },
  })
  const res = await gen.handleGenerate(formData)
  assert.equal(res.status, 'inserted')
  assert.equal(gen.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.equal(gen.requests[0].rawBody.includes('ui_manual_position'), false)
  assert.deepEqual(gen.requests[0].body.position_config, {
    start_col: 4.4,
    start_row: 5.2,
    position_width: 6.8,
    position_height: 4.4,
    auto_position: false,
  })
  assert.equal(gen.requests[0].body.shape_config.start_col, 4.4)
  assert.equal(gen.requests[0].body.shape_config.start_row, 5.2)
  assert.equal(gen.requests[0].body.shape_config.position_width, 6.8)
  assert.equal(gen.requests[0].body.shape_config.position_height, 4.4)
  assert.equal(gen.requests[0].body.shape_config.x, 204)
  assert.equal(gen.requests[0].body.shape_config.y, 252)
  assert.equal(gen.requests[0].body.shape_config.width_px, 408)
  assert.equal(gen.requests[0].body.shape_config.height_px, 264)

  const insertCmd = gen.commands.find(c => c.action === 'insertTextBox')
  assert.equal(insertCmd.params.gridColumn, '4.4/11.2')
  assert.equal(insertCmd.params.gridRow, '5.2/9.6')
  assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), {
    startCol: 4.4,
    startRow: 5.2,
    width: 6.8,
    height: 4.4,
  })

  // Size preset ("large" -> 8x8) also preserved over 3x3 blank placeholder
  const presetForm = createFormHarness({
    file: 'components/generation-panel/forms/shape-form.tsx',
    component: 'ShapeForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder, targetElementId: 'blank-1' },
  })
  findButton(presetForm.getTree(), 'large').props.onClick()
  const presetData = presetForm.submit()
  const genPreset = createGenerationHarness({ manualFlag: 'true', type: 'SHAPE', blankBounds: placeholder })
  const presetRes = await genPreset.handleGenerate(presetData)
  assert.equal(genPreset.requests[0].body.shape_config.position_width, 8)
  assert.equal(genPreset.requests[0].body.shape_config.position_height, 8)
  assert.deepEqual(await genPreset.reloadElementGeometry(presetRes.elementIds[0]), {
    startCol: 2,
    startRow: 4,
    width: 8,
    height: 8,
  })
})

// ===========================================================================
// 4. untouchedBlank: all 6 forms retain live blank placeholder when unedited
// ===========================================================================
await check('untouchedBlank: all 6 forms omit uiManualPosition and retain resized live blank bounds', async () => {
  const initialBlank = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 12, height: 9 }
  const resizedLive = { startCol: 4, startRow: 5, width: 14, height: 8 }
  const forms = [
    ['IMAGE', 'components/generation-panel/forms/image-form.tsx', 'ImageForm'],
    ['SHAPE', 'components/generation-panel/forms/shape-form.tsx', 'ShapeForm'],
    ['ICON_LABEL', 'components/generation-panel/forms/icon-label-form.tsx', 'IconLabelForm'],
    ['INFOGRAPHIC', 'components/generation-panel/forms/infographic-form.tsx', 'InfographicForm'],
    ['TEXT_BOX', 'components/generation-panel/forms/text-box-form.tsx', 'TextBoxForm'],
    ['TABLE', 'components/generation-panel/forms/table-form.tsx', 'TableForm'],
  ]
  for (const [type, file, component] of forms) {
    const h = createFormHarness({
      file,
      component,
      manualFlag: 'true',
      initialProps: { elementContext: initialBlank, targetElementId: 'blank-1' },
    })
    const formData = h.submit()
    assert.equal(formData.uiManualPosition, undefined, `${component} untouched must not emit uiManualPosition`)

    const gen = createGenerationHarness({ manualFlag: 'true', type, blankBounds: initialBlank })
    gen.resizeLiveBlank(resizedLive.startCol, resizedLive.startRow, resizedLive.width, resizedLive.height)
    const res = await gen.handleGenerate(formData)
    assert.equal(res.status, 'inserted', `${type} untouchedBlank inserts cleanly`)
    assert.deepEqual(gen.requests[0].body.position_config, {
      start_col: 4,
      start_row: 5,
      position_width: 14,
      position_height: 8,
      auto_position: false,
    }, `${type} untouchedBlank request uses live blank`)
    assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), resizedLive, `${type} untouchedBlank reload uses live blank`)
  }

  // Default auto_position=false without uiManualPosition alone is insufficient for non-Chart
  const genDirect = createGenerationHarness({ manualFlag: 'true', type: 'SHAPE', blankBounds: initialBlank })
  genDirect.resizeLiveBlank(6, 5, 10, 6)
  const directRes = await genDirect.handleGenerate({
    componentType: 'SHAPE',
    prompt: 'Untouched shape with default auto_position:false',
    count: 1,
    layout: 'horizontal',
    advancedModified: false,
    useDeckTheme: false,
    shapeConfig: { shape_type: 'circle', prompt: null, x: 60, y: 180, width_px: 180, height_px: 180, start_col: 2, start_row: 4, position_width: 3, position_height: 3 },
    positionConfig: { start_col: 2, start_row: 4, position_width: 3, position_height: 3, auto_position: false },
  })
  assert.equal(directRes.status, 'inserted')
  assert.deepEqual(await genDirect.reloadElementGeometry(directRes.elementIds[0]), { startCol: 6, startRow: 5, width: 10, height: 6 })
})

// ===========================================================================
// 5. All 6 forms: edit -> emit, reset -> clear, target change -> clear
// ===========================================================================
await check('ImageForm: reset, Positioning=Auto, canvas move, Col edit, and target change behavior', async () => {
  const ctxA = { elementId: 'img-A', startCol: 2, startRow: 4, width: 12, height: 9 }
  const ctxB = { elementId: 'img-B', startCol: 6, startRow: 5, width: 10, height: 6 }
  const h = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: ctxA, targetElementId: 'img-A' },
  })
  findButton(h.getTree(), '16:9').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  findButton(h.getTree(), 'Reset to Auto').props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined, 'Reset to Auto clears uiManualPosition')

  findButton(h.getTree(), '16:9').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  const autoBtn = findNodes(h.getTree(), n => n.type === 'button' && n.props['data-toggle-field'] === 'auto_position' && n.props['data-toggle-value'] === 'auto')[0]
  autoBtn.props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined, 'Positioning Auto clears uiManualPosition')

  findButton(h.getTree(), '16:9').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  // Moving the same blank element on canvas clears manual override
  h.render({ targetElementId: 'img-A', elementContext: { ...ctxA, startCol: 4, width: 10 } })
  assert.equal(h.submit().uiManualPosition, undefined, 'Canvas move clears uiManualPosition')

  findButton(h.getTree(), '16:9').props.onClick()
  h.render()
  // Editing only Col after 16:9 keeps 16:9 verbatim
  findInputByAria(h.getTree(), 'Image column (grid)').props.onChange({ target: { value: '7' } })
  const movedColData = h.submit()
  assert.equal(movedColData.imageConfig.aspect_ratio, '16:9')
  assert.equal(movedColData.uiManualPosition.start_col, 7)

  // Moving Col out of 32x18 bounds fails early with zero work
  findInputByAria(h.getTree(), 'Image column (grid)').props.onChange({ target: { value: '12' } })
  const oobData = h.submit()
  assert.equal(oobData.uiManualPosition.start_col, 12)
  assert.equal(oobData.uiManualPosition.position_width, 24)
  const genOob = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: ctxA })
  const oobRes = await genOob.handleGenerate(oobData)
  assert.equal(oobRes.status, 'failed')
  assert.equal(genOob.requests.length, 0)
  assert.equal(genOob.commands.length, 0)

  findButton(h.getTree(), '16:9').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  h.render({ targetElementId: 'img-B', elementContext: ctxB })
  assert.equal(h.submit().uiManualPosition, undefined, 'Target change clears uiManualPosition')
})

await check('ShapeForm: reset and target change clear uiManualPosition', () => {
  const ctxA = { elementId: 'shape-A', startCol: 2, startRow: 4, width: 3, height: 3 }
  const ctxB = { elementId: 'shape-B', startCol: 8, startRow: 6, width: 4, height: 4 }
  const h = createFormHarness({
    file: 'components/generation-panel/forms/shape-form.tsx',
    component: 'ShapeForm',
    manualFlag: 'true',
    initialProps: { elementContext: ctxA, targetElementId: 'shape-A' },
  })
  findButton(h.getTree(), 'large').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  findButton(h.getTree(), 'Reset to Auto').props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined)

  findInputByAria(h.getTree(), 'Col (grid)').props.onChange({ target: { value: '10.2' } })
  assert.equal(h.submit().uiManualPosition.start_col, 10.2)
  h.render({ targetElementId: 'shape-B', elementContext: ctxB })
  assert.equal(h.submit().uiManualPosition, undefined)
})

await check('IconLabelForm: edit preserved end-to-end, reset and target change clear', async () => {
  const ctxA = { elementId: 'icon-A', startCol: 2, startRow: 4, width: 2, height: 2 }
  const ctxB = { elementId: 'icon-B', startCol: 10, startRow: 6, width: 3, height: 3 }
  const h = createFormHarness({
    file: 'components/generation-panel/forms/icon-label-form.tsx',
    component: 'IconLabelForm',
    manualFlag: 'true',
    initialProps: { elementContext: ctxA, targetElementId: 'icon-A' },
  })
  findInputUnderLabel(h.getTree(), 'Col').props.onChange({ target: { value: '12.4' } })
  findInputUnderLabel(h.getTree(), 'Width').props.onChange({ target: { value: '4.2' } })
  const data = h.submit()
  assert.deepEqual(clone(data.uiManualPosition), {
    start_col: 12.4,
    start_row: 4,
    position_width: 4.2,
    position_height: 2,
    auto_position: false,
  })
  const gen = createGenerationHarness({ manualFlag: 'true', type: 'ICON_LABEL', blankBounds: ctxA })
  const res = await gen.handleGenerate(data)
  assert.equal(res.status, 'inserted')
  assert.equal(gen.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), { startCol: 12.4, startRow: 4, width: 4.2, height: 2 })

  findButton(h.getTree(), 'Reset to Auto').props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined)

  findInputUnderLabel(h.getTree(), 'Col').props.onChange({ target: { value: '14' } })
  assert.ok(h.submit().uiManualPosition)
  h.render({ targetElementId: 'icon-B', elementContext: ctxB })
  assert.equal(h.submit().uiManualPosition, undefined)
})

await check('InfographicForm: preset & manual edit preserved (JSON + multipart), Z-index-only ignored, reset & target clear', async () => {
  const ctxA = { elementId: 'info-A', startCol: 2, startRow: 4, width: 16, height: 9 }
  const ctxB = { elementId: 'info-B', startCol: 4, startRow: 5, width: 12, height: 8 }
  const h = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: { elementContext: ctxA, targetElementId: 'info-A' },
  })
  // Z-index change alone must NOT claim manual geometry
  findInputByAria(h.getTree(), 'Z-Index').props.onChange({ target: { value: '1050' } })
  assert.equal(h.submit().uiManualPosition, undefined, 'z-index edit does not set uiManualPosition')

  // Left Half preset -> start_col: 2, start_row: 4, width: 15, height: 14
  findButton(h.getTree(), 'Left Half').props.onClick()
  const presetData = h.submit()
  assert.deepEqual(clone(presetData.uiManualPosition), {
    start_col: 2,
    start_row: 4,
    position_width: 15,
    position_height: 14,
    auto_position: false,
  })
  const gen = createGenerationHarness({ manualFlag: 'true', type: 'INFOGRAPHIC', blankBounds: ctxA })
  const res = await gen.handleGenerate(presetData)
  assert.equal(res.status, 'inserted')
  assert.equal(gen.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.equal(gen.requests[0].body.infographic_config.width, 15)
  assert.equal(gen.requests[0].body.infographic_config.height, 14)
  assert.equal(gen.requests[0].body.infographic_config.grid_column, '2/17')
  assert.equal(gen.requests[0].body.infographic_config.grid_row, '4/18')
  assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), { startCol: 2, startRow: 4, width: 15, height: 14 })

  // Multipart reference-image upload also applies manual position & never sends uiManualPosition
  const genMultipart = createGenerationHarness({ manualFlag: 'true', type: 'INFOGRAPHIC', blankBounds: ctxA })
  const multipartData = h.submit()
  multipartData.referenceImage = new Blob(['fake png'], { type: 'image/png' })
  const multiRes = await genMultipart.handleGenerate(multipartData)
  assert.equal(multiRes.status, 'inserted')
  assert.equal(genMultipart.multipartRequests.length, 1)
  assert.equal(genMultipart.multipartRequests[0].infographicConfig.width, 15)
  assert.equal(genMultipart.multipartRequests[0].infographicConfig.height, 14)
  assert.equal(genMultipart.multipartRequests[0].keys.includes('uiManualPosition'), false)
  assert.deepEqual(await genMultipart.reloadElementGeometry(multiRes.elementIds[0]), { startCol: 2, startRow: 4, width: 15, height: 14 })

  // Reset to Auto clears uiManualPosition
  findButton(h.getTree(), 'Reset to Auto').props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined, 'Infographic Reset to Auto clears uiManualPosition')

  // Target change clears uiManualPosition
  findButton(h.getTree(), 'Right Half').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  h.render({ targetElementId: 'info-B', elementContext: ctxB })
  assert.equal(h.submit().uiManualPosition, undefined, 'Infographic target change clears uiManualPosition')
})

await check('TextBoxForm: single body edit preserved; Auto, role change, target change clear; multi-card & accessory stay untouched', async () => {
  const ctxA = { elementId: 'tb-A', startCol: 2, startRow: 4, width: 10, height: 6 }
  const ctxB = { elementId: 'tb-B', startCol: 6, startRow: 5, width: 12, height: 8 }
  const h = createFormHarness({
    file: 'components/generation-panel/forms/text-box-form.tsx',
    component: 'TextBoxForm',
    manualFlag: 'true',
    initialProps: { elementContext: ctxA, targetElementId: 'tb-A' },
  })
  findButton(h.getTree(), 'Right Half').props.onClick()
  const singleData = h.submit()
  assert.deepEqual(clone(singleData.uiManualPosition), {
    start_col: 17,
    start_row: 4,
    position_width: 15,
    position_height: 14,
    auto_position: false,
  })
  const gen = createGenerationHarness({ manualFlag: 'true', type: 'TEXT_BOX', blankBounds: ctxA })
  const res = await gen.handleGenerate(singleData)
  assert.equal(res.status, 'inserted')
  assert.equal(gen.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.deepEqual(gen.requests[0].body.position_config, {
    start_col: 17,
    start_row: 4,
    position_width: 15,
    position_height: 14,
    auto_position: false,
  })
  assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), { startCol: 17, startRow: 4, width: 15, height: 14 })

  // Auto-count single-form manual area: if backend returns >1 split elements, preserve each split card's geometry instead of stacking
  const genMultiResp = createGenerationHarness({
    manualFlag: 'true',
    type: 'TEXT_BOX',
    blankBounds: ctxA,
    responseElements: [
      { component_type: 'TEXT_BOX', html: '<div>Box 1</div>', grid_position: { start_col: 17, start_row: 4, position_width: 7, position_height: 14 } },
      { component_type: 'TEXT_BOX', html: '<div>Box 2</div>', grid_position: { start_col: 25, start_row: 4, position_width: 7, position_height: 14 } },
    ],
  })
  const splitRes = await genMultiResp.handleGenerate(h.submit())
  assert.equal(splitRes.status, 'inserted')
  assert.equal(splitRes.elementIds.length, 2)
  assert.deepEqual(await genMultiResp.reloadElementGeometry(splitRes.elementIds[0]), { startCol: 17, startRow: 4, width: 7, height: 14 })
  assert.deepEqual(await genMultiResp.reloadElementGeometry(splitRes.elementIds[1]), { startCol: 25, startRow: 4, width: 7, height: 14 })

  // Switching Positioning to Auto clears uiManualPosition
  const posGroup = findNodes(h.getTree(), n => n.props?.['data-studio-geometry-group'] === 'position-mode')[0]
  assert.ok(posGroup, 'Positioning mode group found')
  findButton(posGroup, 'Auto').props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined)

  // Editing width while in Auto reclaims manual geometry
  findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: '18.2' } })
  assert.equal(h.submit().uiManualPosition.position_width, 18.2)

  // Multi-box (count > 1) does NOT emit uiManualPosition (multi-card splitting untouched)
  findInputByAria(h.getTree(), 'Text box count').props.onChange({ target: { value: '2' } })
  const multiData = h.submit()
  assert.equal(multiData.count, 2)
  assert.equal(multiData.uiManualPosition, undefined, 'multi-box omits uiManualPosition')
  // Even if manually injected with count > 1, hook ignores it and preserves live blank remapping
  const genMulti = createGenerationHarness({ manualFlag: 'true', type: 'TEXT_BOX', blankBounds: { startCol: 2, startRow: 4, width: 24, height: 10 } })
  genMulti.resizeLiveBlank(4, 5, 20, 8)
  const multiInjected = {
    ...clone(multiData),
    uiManualPosition: { start_col: 17, start_row: 4, position_width: 15, position_height: 14, auto_position: false },
  }
  const multiRes = await genMulti.handleGenerate(multiInjected)
  assert.equal(multiRes.status, 'inserted')
  assert.equal(genMulti.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.equal(genMulti.requests[0].body.position_config.start_col, 4)
  assert.equal(genMulti.requests[0].body.position_config.position_width, 20)

  // Accessory Logo role never emits uiManualPosition
  const roleSelect = findNodes(h.getTree(), n => n.type === 'select' && n.props.id === 'textbox-role')[0]
  roleSelect.props.onChange({ target: { value: 'slot:logo' } })
  const logoData = h.submit()
  assert.equal(logoData.slotKind, 'accessory')
  assert.equal(logoData.uiManualPosition, undefined)

  // Structural role never emits uiManualPosition
  roleSelect.props.onChange({ target: { value: 'slot:slide_title' } })
  const titleData = h.submit()
  assert.equal(titleData.slotKind, 'structural')
  assert.equal(titleData.uiManualPosition, undefined)

  // Target change clears uiManualPosition
  roleSelect.props.onChange({ target: { value: '__body_text_auto__' } })
  h.render()
  findInputByAria(h.getTree(), 'Text box count').props.onChange({ target: { value: '1' } })
  findButton(h.getTree(), 'Left Half').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  h.render({ targetElementId: 'tb-B', elementContext: ctxB })
  assert.equal(h.submit().uiManualPosition, undefined)
})

await check('TableForm: edit preserved end-to-end (cited upsert), Auto and target change clear', async () => {
  const ctxA = { elementId: 'tbl-A', startCol: 2, startRow: 4, width: 16, height: 8 }
  const ctxB = { elementId: 'tbl-B', startCol: 5, startRow: 6, width: 14, height: 7 }
  const h = createFormHarness({
    file: 'components/generation-panel/forms/table-form.tsx',
    component: 'TableForm',
    manualFlag: 'true',
    initialProps: { elementContext: ctxA },
  })
  findButton(h.getTree(), 'Center Wide').props.onClick()
  const tableData = h.submit()
  assert.deepEqual(clone(tableData.uiManualPosition), {
    start_col: 4,
    start_row: 5,
    position_width: 24,
    position_height: 12,
    auto_position: false,
  })
  const gen = createGenerationHarness({ manualFlag: 'true', type: 'TABLE', blankBounds: ctxA })
  const res = await gen.handleGenerate(tableData)
  assert.equal(res.status, 'inserted')
  assert.equal(gen.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.deepEqual(gen.requests[0].body.position_config, {
    start_col: 4,
    start_row: 5,
    position_width: 24,
    position_height: 12,
    auto_position: false,
  })
  const upsert = gen.commands.find(c => c.action === 'upsertCitedElement')
  assert.ok(upsert)
  assert.equal(upsert.params.geometry.gridColumn, '4/28')
  assert.equal(upsert.params.geometry.gridRow, '5/17')
  assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), { startCol: 4, startRow: 5, width: 24, height: 12 })

  // Switching Positioning to Auto clears uiManualPosition
  const tablePosGroup = findNodes(h.getTree(), n => n.props?.['data-studio-geometry-group'] === 'position-mode')[0]
  assert.ok(tablePosGroup, 'Table Positioning mode group found')
  findButton(tablePosGroup, 'Auto').props.onClick()
  assert.equal(h.submit().uiManualPosition, undefined, 'Table Positioning Auto clears uiManualPosition')

  // Editing width while in Auto reclaims manual geometry
  findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: '18.4' } })
  assert.equal(h.submit().uiManualPosition.position_width, 18.4, 'Table Width edit while Auto sets uiManualPosition')

  // Target change clears uiManualPosition
  findButton(h.getTree(), 'Left Half').props.onClick()
  assert.ok(h.submit().uiManualPosition)
  h.render({ elementContext: ctxB })
  assert.equal(h.submit().uiManualPosition, undefined, 'Table target change clears uiManualPosition')
})

// ===========================================================================
// 6. Invalid bounds start ZERO network/layout/session/theme work
// ===========================================================================
await check('invalid bounds (32x18 overflow, underflow, non-0.2 step, NaN) start zero work; exact edges succeed', async () => {
  const badCases = [
    ['right edge > 33', { start_col: 30, start_row: 4, position_width: 4, position_height: 6, auto_position: false }],
    ['bottom edge > 19', { start_col: 2, start_row: 16, position_width: 6, position_height: 4, auto_position: false }],
    ['start_col < 1', { start_col: 0.8, start_row: 4, position_width: 6, position_height: 6, auto_position: false }],
    ['start_row < 1', { start_col: 2, start_row: 0.8, position_width: 6, position_height: 6, auto_position: false }],
    ['zero width', { start_col: 2, start_row: 4, position_width: 0, position_height: 6, auto_position: false }],
    ['tiny height < 0.2', { start_col: 2, start_row: 4, position_width: 6, position_height: 0.1, auto_position: false }],
    ['off 0.2 step col', { start_col: 2.1, start_row: 4, position_width: 6, position_height: 6, auto_position: false }],
    ['off 0.2 step width', { start_col: 2, start_row: 4, position_width: 5.3, position_height: 6, auto_position: false }],
    ['NaN height', { start_col: 2, start_row: 4, position_width: 6, position_height: Number.NaN, auto_position: false }],
    ['Infinity col', { start_col: Number.POSITIVE_INFINITY, start_row: 4, position_width: 6, position_height: 6, auto_position: false }],
  ]
  for (const [label, badPos] of badCases) {
    const gen = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE' })
    const res = await gen.handleGenerate({
      componentType: 'IMAGE',
      prompt: 'Invalid bounds image',
      count: 1,
      layout: 'horizontal',
      advancedModified: true,
      useDeckTheme: true,
      imageConfig: { placeholder_mode: false, start_col: 2, start_row: 4, width: 12, height: 9, grid_row: '4/13', grid_column: '2/14', aspect_ratio: '16:9' },
      uiManualPosition: badPos,
    })
    assert.equal(res.status, 'failed', `${label} must fail`)
    assert.match(gen.panel.error, /outside the slide grid/i, `${label} reports bounds error`)
    assert.equal(gen.requests.length, 0, `${label}: zero fetch calls`)
    assert.equal(gen.commands.length, 0, `${label}: zero Layout commands`)
    assert.equal(gen.getSessionCalls(), 0, `${label}: zero session calls`)
    assert.equal(gen.getThemeCalls(), 0, `${label}: zero theme readiness calls`)
    assert.equal(gen.panel.isGenerating, false, `${label}: panel not stuck generating`)
  }

  // Valid exact 32x18 grid edges succeed
  for (const validPos of [
    { start_col: 1, start_row: 1, position_width: 32, position_height: 18, auto_position: false },
    { start_col: 32.8, start_row: 18.8, position_width: 0.2, position_height: 0.2, auto_position: false },
  ]) {
    const gen = createGenerationHarness({ manualFlag: 'true', type: 'SHAPE' })
    const res = await gen.handleGenerate({
      componentType: 'SHAPE',
      prompt: 'Edge bounds shape',
      count: 1,
      layout: 'horizontal',
      advancedModified: true,
      useDeckTheme: false,
      shapeConfig: { shape_type: 'circle', prompt: null, x: 0, y: 0, width_px: 12, height_px: 12, start_col: 1, start_row: 1, position_width: 1, position_height: 1 },
      uiManualPosition: validPos,
    })
    assert.equal(res.status, 'inserted')
    assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), {
      startCol: validPos.start_col,
      startRow: validPos.start_row,
      width: validPos.position_width,
      height: validPos.position_height,
    })
  }
})

// ===========================================================================
// 7. Chart behavior, accessory refine, and non-accessory refine
// ===========================================================================
await check('Chart behavior stays completely untouched (OFF and ON)', async () => {
  for (const flag of [undefined, 'true']) {
    // Manual chart (auto_position: false, no uiManualPosition) honored identically
    const genManual = createGenerationHarness({ manualFlag: flag, type: 'CHART' })
    const resManual = await genManual.handleGenerate({
      componentType: 'CHART',
      prompt: 'Quarterly revenue',
      count: 1,
      layout: 'horizontal',
      advancedModified: true,
      useDeckTheme: false,
      chartConfig: { chart_type: 'bar_vertical', requested_data_source_mode: 'illustrative', include_insights: false, series_names: [], placeholder_mode: false, data: null },
      positionConfig: { start_col: 4, start_row: 5, position_width: 20, position_height: 10, auto_position: false },
    })
    assert.equal(resManual.status, 'inserted')
    assert.deepEqual(await genManual.reloadElementGeometry(resManual.elementIds[0]), { startCol: 4, startRow: 5, width: 20, height: 10 })

    // Invalid manual chart keeps exact chart error wording and starts no work
    const genBad = createGenerationHarness({ manualFlag: flag, type: 'CHART' })
    const resBad = await genBad.handleGenerate({
      componentType: 'CHART',
      prompt: 'Bad bounds chart',
      count: 1,
      layout: 'horizontal',
      advancedModified: true,
      useDeckTheme: false,
      chartConfig: { chart_type: 'bar_vertical', requested_data_source_mode: 'illustrative', include_insights: false, series_names: [], placeholder_mode: false, data: null },
      positionConfig: { start_col: 30, start_row: 5, position_width: 10, position_height: 10, auto_position: false },
    })
    assert.equal(resBad.status, 'failed')
    assert.equal(genBad.panel.error, 'The Manual chart position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.')
    assert.equal(genBad.requests.length, 0)
    assert.equal(genBad.commands.length, 0)

    // Auto chart keeps live blank placeholder
    const genAuto = createGenerationHarness({ manualFlag: flag, type: 'CHART', blankBounds: { startCol: 3, startRow: 4, width: 16, height: 12 } })
    const resAuto = await genAuto.handleGenerate({
      componentType: 'CHART',
      prompt: 'Auto chart',
      count: 1,
      layout: 'horizontal',
      advancedModified: false,
      useDeckTheme: false,
      chartConfig: { chart_type: 'auto', requested_data_source_mode: 'auto', include_insights: false, series_names: [], placeholder_mode: false, data: null },
      positionConfig: { start_col: 10, start_row: 6, position_width: 10, position_height: 6, auto_position: true },
    })
    assert.equal(resAuto.status, 'inserted')
    assert.deepEqual(await genAuto.reloadElementGeometry(resAuto.elementIds[0]), { startCol: 3, startRow: 4, width: 16, height: 12 })
  }
})

await check('Accessory slot refine ignores uiManualPosition; non-accessory refine honors it while preserving existingElement identity', async () => {
  // Refining a template LOGO accessory via ImageForm must keep Layout-owned accessory geometry
  const logoRefine = {
    elementId: 'logo-1',
    elementType: 'IMAGE',
    slideIndex: 0,
    slotName: 'hero_logo',
    slotKind: 'accessory',
    accessoryType: 'LOGO',
    gridPosition: { start_col: 2, start_row: 2, position_width: 4, position_height: 2, auto_position: false },
    existingElement: { element_id: 'logo-1', component_type: 'IMAGE', content: '<img src="https://offline.invalid/logo.png">' },
    research: { store_name: null, session_id: null },
  }
  const genLogo = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', mode: 'refine', refineContext: logoRefine })
  const logoRes = await genLogo.handleGenerate({
    componentType: 'IMAGE',
    prompt: 'Refresh brand logo',
    count: 1,
    layout: 'horizontal',
    advancedModified: true,
    useDeckTheme: false,
    imageConfig: { operation: 'variation', placeholder_mode: false, start_col: 5, start_row: 4, width: 24, height: 14, grid_row: '4/18', grid_column: '5/29', aspect_ratio: '16:9' },
    uiManualPosition: { start_col: 5, start_row: 4, position_width: 24, position_height: 14, auto_position: false },
  })
  assert.equal(logoRes.status, 'inserted')
  assert.equal(genLogo.requests[0].body.position_config, undefined, 'accessory never sends top-level position_config')
  assert.equal(genLogo.requests[0].body.image_config.width, 4, 'accessory keeps Layout-owned width')
  assert.equal(genLogo.requests[0].body.image_config.height, 2, 'accessory keeps Layout-owned height')

  // Refining a regular IMAGE with 16:9 preset honors manual geometry while existingElement keeps original bounds
  const imageRefine = {
    elementId: 'img-1',
    elementType: 'IMAGE',
    slideIndex: 0,
    gridPosition: { start_col: 2, start_row: 4, position_width: 12, position_height: 9, auto_position: false },
    existingElement: { element_id: 'img-1', component_type: 'IMAGE', content: '<img src="https://offline.invalid/old.png">' },
    research: { store_name: null, session_id: null },
  }
  const genRefine = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', mode: 'refine', refineContext: imageRefine })
  const refineRes = await genRefine.handleGenerate({
    componentType: 'IMAGE',
    prompt: 'Wide landscape variation',
    count: 1,
    layout: 'horizontal',
    advancedModified: true,
    useDeckTheme: false,
    imageConfig: { operation: 'variation', placeholder_mode: false, start_col: 5, start_row: 4, width: 24, height: 14, grid_row: '4/18', grid_column: '5/29', aspect_ratio: '16:9' },
    uiManualPosition: { start_col: 5, start_row: 4, position_width: 24, position_height: 14, auto_position: false },
  })
  assert.equal(refineRes.status, 'inserted')
  assert.equal(genRefine.requests[0].body.image_config.aspect_ratio, '16:9')
  assert.deepEqual(genRefine.requests[0].body.existing_element.grid_position, {
    start_col: 2,
    start_row: 4,
    position_width: 12,
    position_height: 9,
    auto_position: false,
  })
  assert.deepEqual(await genRefine.reloadElementGeometry(refineRes.elementIds[0]), { startCol: 5, startRow: 4, width: 24, height: 14 })
})

assert.equal(blockedSockets, 0, 'zero external sockets attempted')
console.log(`manualGeometry: ${checks} checks passed (0 external sockets)`)
