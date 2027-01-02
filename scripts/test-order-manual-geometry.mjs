// Offline Piece 111 (E02-9) manual geometry proof; no network, no keys, no live calls.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import http from 'node:http'
import https from 'node:https'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import {
  MANUAL_GEOMETRY_111_R2_BASE_COMMIT,
  MANUAL_GEOMETRY_111_R2_FILES,
  MANUAL_GEOMETRY_111_R2_PAIRS,
  stripManualGeometry111R2,
  stripManualGeometry111R2Later,
} from './studio-111-geometry-r2-strip.mjs'
import {
  MANUAL_GEOMETRY_111_HOOK_HUNKS,
  undo111ManualGeometryHook,
} from './studio-111-geometry-hook-strip.mjs'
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
  captionFlag,
  studio = true,
  type = 'IMAGE',
  mode = 'generate',
  blankBounds = { startCol: 2, startRow: 4, width: 12, height: 9 },
  refineContext = null,
  extraLayoutElements = [],
  responseGridPosition = { start_col: 2, start_row: 4, position_width: 12, position_height: 9 },
  responseExtra = {},
  responseElements = null,
  responseResolver = null,
  getElementGeometryOverride = null,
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
  if (captionFlag !== undefined) env.NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED = captionFlag

  const requests = []
  const multipartRequests = []
  const commands = []
  const toasts = []
  let sessionCalls = 0
  let themeCalls = 0
  let lastRememberedDraft = null
  let lastCompletedRefine = null
  const layoutElements = new Map()
  let activeResponseResolver = responseResolver

  const blankId = mode === 'generate' && blankBounds ? (blankBounds.elementId ?? 'blank-1') : null
  const blank = blankId
    ? {
        elementId: blankId,
        componentType: type,
        slideIndex: blankBounds.slideIndex ?? 0,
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
  for (const extra of extraLayoutElements) {
    layoutElements.set(extra.elementId, clone(extra))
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
          if (activeResponseResolver) {
            const customPayload = await activeResponseResolver(body, requests.length)
            return {
              ok: true,
              status: 200,
              headers: { get: () => null },
              json: async () => clone(customPayload),
            }
          }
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
      if (getElementGeometryOverride) {
        const overridden = getElementGeometryOverride(params, layoutElements)
        if (overridden !== undefined) return overridden
      }
      const target = layoutElements.get(params.elementId)
      if (!target) {
        return { success: false, action: 'getElementGeometry', elementId: params.elementId, error: 'Element not found' }
      }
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
    if (action === 'resizeTextBox') {
      const target = layoutElements.get(params.elementId)
      if (!target) {
        return { success: false, action: 'resizeTextBox', elementId: params.elementId, error: 'Text box not found' }
      }
      if (params.gridRow) target.gridRow = params.gridRow
      if (params.gridColumn) target.gridColumn = params.gridColumn
      return { success: true, action: 'resizeTextBox', elementId: params.elementId }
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
      const insertedId = params.id || params.elementId || `inserted_${++uuid}`
      const geom = params.geometry ?? params
      layoutElements.set(insertedId, {
        elementId: insertedId,
        componentType: params.componentType ?? params.metadata?.componentType ?? type,
        gridRow: geom.gridRow ?? params.gridRow,
        gridColumn: geom.gridColumn ?? params.gridColumn,
        zIndex: params.zIndex ?? 1000,
        generationConfig: clone(params.generationConfig ?? params.metadata?.generationConfig ?? null),
        params: clone(params),
      })
      return { success: true, elementId: insertedId }
    }
    return { success: true }
  }

  const { useTextLabsGeneration } = load('hooks/use-textlabs-generation.ts')
  const { parseGetElementGeometryResponse } = load('lib/element-geometry.ts')

  const generationPanelAdapter = {
    get blankElementId() { return panel.blankElementId },
    get editElementId() { return panel.editElementId },
    get isOpen() { return panel.isOpen },
    get elementType() { return panel.elementType },
    get isGenerating() { return panel.isGenerating },
    get error() { return panel.error },
    get retryStrategy() { return panel.retryStrategy },
    get mode() { return panel.mode },
    get refineContext() { return panel.refineContext },
    get researchMode() { return panel.researchMode },
    get researchWeb() { return panel.researchWeb },
    get researchUploadedDocs() { return panel.researchUploadedDocs },
    get researchKnowledgeGraph() { return panel.researchKnowledgeGraph },
    setIsGenerating: v => { panel.isGenerating = v },
    setError: v => { panel.error = v },
    setRetryStrategy: v => { panel.retryStrategy = v },
    getSnapshot: () => ({ ...panel }),
    closePanel: () => { panel.isOpen = false },
    rememberDraftForElement: (id, fd) => { lastRememberedDraft = { id, formData: clone(fd) } },
    openPanelForElement: () => {},
    resumePanelForElement: () => {},
    openPanelForRefine: (_t, ctx) => {
      lastCompletedRefine = ctx
      panel.mode = 'refine'
      panel.blankElementId = null
      panel.editElementId = ctx.elementId
      panel.refineContext = ctx
    },
    completeBlankReplacement: (_t, _old, ctx) => {
      lastCompletedRefine = ctx
      panel.mode = 'refine'
      panel.blankElementId = null
      panel.editElementId = ctx.elementId
      panel.refineContext = ctx
    },
    changeElementType: () => {},
  }

  const hookParams = {
    presentationId: 'deck-1',
    currentSlideIndex: 0,
    researchCapabilities: {
      web: { available: true },
      uploaded_documents: { available: false },
      knowledge_graph: { available: false },
    },
    generationPanel: generationPanelAdapter,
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

  let hook = null
  const renderHook = () => {
    refCursor = 0
    effectCursor = 0
    hook = useTextLabsGeneration(hookParams)
    while (pendingEffects.length) pendingEffects.shift()()
  }
  renderHook()

  const reloadElementGeometry = async elementId => {
    const resp = await sendElementCommand('getElementGeometry', { elementId })
    return clone(parseGetElementGeometryResponse(resp, elementId))
  }

  return {
    handleGenerate: (...args) => hook.handleGenerate(...args),
    renderHook,
    setResponseResolver: fn => { activeResponseResolver = fn },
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
    moveLiveElement: (elementId, startCol, startRow, width, height) => {
      const existing = layoutElements.get(elementId)
      assert.ok(existing, `moveLiveElement target ${elementId} must exist`)
      layoutElements.set(elementId, {
        ...existing,
        gridRow: `${startRow}/${startRow + height}`,
        gridColumn: `${startCol}/${startCol + width}`,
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
await check('ratioPreset: choosing 16:9 over 4:3 placeholder keeps live top-left, fits inside current box, and strips UI state', async () => {
  const placeholder43 = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 12, height: 9 }
  const form = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: placeholder43, targetElementId: 'blank-1' },
  })
  findButton(form.getTree(), '16:9').props.onClick()
  const formData = form.submit()
  // CA2-2436.B #3: keeps live top-left (2, 4) and fits largest 16:9 inside 12x9 (12 x 6.8), NOT scaleToFitAndCenter (5, 4, 24, 14)!
  assert.deepEqual(clone(formData.uiManualPosition), {
    start_col: 2,
    start_row: 4,
    position_width: 12,
    position_height: 6.8,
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
  assert.equal('uiManualGeometry' in formData, false, 'uiManualGeometry stripped from formData')
  assert.equal(gen.requests.length, 1)
  const { rawBody, body } = gen.requests[0]
  assert.equal(rawBody.includes('uiManualPosition'), false, 'no private UI field on wire')
  assert.equal(rawBody.includes('ui_manual_position'), false, 'no snake_case UI field on wire')
  assert.equal(rawBody.includes('uiManualGeometry'), false, 'no private uiManualGeometry on wire')
  assert.equal(rawBody.includes('ui_manual_geometry'), false, 'no snake_case ui_manual_geometry on wire')
  assert.deepEqual(body.position_config, {
    start_col: 2,
    start_row: 4,
    position_width: 12,
    position_height: 6.8,
    auto_position: false,
  })
  assert.equal(body.image_config.start_col, 2)
  assert.equal(body.image_config.start_row, 4)
  assert.equal(body.image_config.width, 12)
  assert.equal(body.image_config.height, 6.8)
  assert.equal(body.image_config.grid_column, '2/14')
  assert.equal(body.image_config.grid_row, '4/10.8')
  assert.equal(body.image_config.aspect_ratio, '16:9', 'selected 16:9 ratio kept verbatim (not 30:17 or 4:3)')

  const insertCmd = gen.commands.find(c => c.action === 'insertImage')
  assert.ok(insertCmd)
  assert.equal(insertCmd.params.gridColumn, '2/14')
  assert.equal(insertCmd.params.gridRow, '4/10.8')
  assert.equal(insertCmd.params.positionWidth, 12)
  assert.equal(insertCmd.params.positionHeight, 6.8)

  const reloaded = await gen.reloadElementGeometry(result.elementIds[0])
  assert.deepEqual(reloaded, { startCol: 2, startRow: 4, width: 12, height: 6.8 })
  assert.deepEqual(clone(gen.getLastCompletedRefine().gridPosition), {
    start_col: 2,
    start_row: 4,
    position_width: 12,
    position_height: 6.8,
    auto_position: false,
  })
  assert.equal('uiManualPosition' in gen.getLastRememberedDraft().formData, false)
  assert.equal('uiManualGeometry' in gen.getLastRememberedDraft().formData, false)
})

await check('ratioPreset: all 5 aspect presets keep live top-left & fit inside current box verbatim; Custom derives ratio from bounds', async () => {
  // Largest rectangle of each ratio inside (2, 4, 12, 9) on the 0.2 grid, preserving live top-left (2, 4):
  const expected = {
    '16:9': [2, 4, 12, 6.8],
    '4:3': [2, 4, 12, 9],
    '1:1': [2, 4, 9, 9],
    '9:16': [2, 4, 5, 9],
    '3:2': [2, 4, 12, 8],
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

  // Selecting 16:9 (12 x 6.8) then switching to Custom derives 30:17 from 12x6.8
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
  assert.equal(genSwitch.requests[0].body.image_config.aspect_ratio, '30:17')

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
  // Moving/resizing the SAME element on canvas keeps 16:9 active and refits inside the new live box at its new top-left
  h.render({ targetElementId: 'img-A', elementContext: { ...ctxA, startCol: 4, width: 10 } })
  const movedPresetData = h.submit()
  assert.deepEqual(clone(movedPresetData.uiManualPosition), {
    start_col: 4,
    start_row: 4,
    position_width: 10,
    position_height: 5.6,
    auto_position: false,
  })
  assert.equal(movedPresetData.imageConfig.aspect_ratio, '16:9')

  // Reset back to ctxA for Col edit + OOB check
  h.render({ targetElementId: 'img-A', elementContext: ctxA })
  findButton(h.getTree(), 'Reset to Auto').props.onClick()
  h.render()
  findButton(h.getTree(), '16:9').props.onClick()
  h.render()
  // Editing only Col after 16:9 keeps 16:9 verbatim
  findInputByAria(h.getTree(), 'Image column (grid)').props.onChange({ target: { value: '7' } })
  const movedColData = h.submit()
  assert.equal(movedColData.imageConfig.aspect_ratio, '16:9')
  assert.equal(movedColData.uiManualPosition.start_col, 7)

  // Moving Col out of 32x18 bounds fails early with zero work (25 + 12 = 37 > 33)
  findInputByAria(h.getTree(), 'Image column (grid)').props.onChange({ target: { value: '25' } })
  const oobData = h.submit()
  assert.equal(oobData.uiManualPosition.start_col, 25)
  assert.equal(oobData.uiManualPosition.position_width, 12)
  const genOob = createGenerationHarness({ manualFlag: 'true', type: 'IMAGE', blankBounds: { ...ctxA, elementId: 'img-A' } })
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

// ===========================================================================
// 8. CA2-2436.B #1 — app/builder/page.tsx generationElementContext (all 8 types,
//    slide + element ID resolution, opening changes nothing, OFF parity)
// ===========================================================================
await check('CA2-2436.B #1: page.tsx generationElementContext includes ICON_LABEL, SHAPE, INFOGRAPHIC ON, resolves slide+ID, changes nothing, preserves OFF parity', () => {
  const pageSrc = readSource('app/builder/page.tsx')
  const pageAst = ts.createSourceFile('app/builder/page.tsx', pageSrc, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  function findAst(node, pred) {
    if (pred(node)) return node
    let out
    ts.forEachChild(node, child => { if (!out) out = findAst(child, pred) })
    return out
  }
  const memoDecl = findAst(pageAst, n => ts.isVariableDeclaration(n) && n.name.getText(pageAst) === 'generationElementContext')
  const shellDecl = findAst(pageAst, n => ts.isVariableDeclaration(n) && n.name.getText(pageAst) === 'studioShell')
  assert.ok(memoDecl && shellDecl, 'generationElementContext and studioShell exist in app/builder/page.tsx')

  const deps = memoDecl.initializer.arguments[1].elements.map(e => e.getText(pageAst))
  assert.deepEqual(
    deps,
    ['studioShell', 'generationPanel.mode', 'generationPanel.elementType', 'generationPanel.refineContext', 'blankElements.activePosition'],
    'generationElementContext memo dependency list stays compatible with existing refine geometry checks',
  )

  const memoCode = ts.transpileModule(`(${memoDecl.initializer.arguments[0].getText(pageAst)})()`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText
  const shellCode = ts.transpileModule(shellDecl.initializer.getText(pageAst), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText

  const staleBlank = { elementId: 'stale-blank', slideIndex: 0, startCol: 2, startRow: 4, width: 8, height: 5 }
  const makeTarget = (id, slideIndex) => ({
    elementId: id,
    slideIndex,
    gridPosition: { start_col: 6, start_row: 5, position_width: 11, position_height: 7, auto_position: false },
  })
  const runMemo = ({ shellFlag = 'true', manualFlag, bareVm = false, mode = 'refine', type, refine, editElementId, active = staleBlank }) => {
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: shellFlag }
    if (manualFlag !== undefined) env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED = manualFlag
    const ctx = bareVm
      ? { studioShell: shellFlag === 'true', generationPanel: { mode, elementType: type, refineContext: refine, editElementId }, blankElements: { activePosition: active } }
      : { process: { env }, generationPanel: { mode, elementType: type, refineContext: refine, editElementId }, blankElements: { activePosition: active } }
    if (!bareVm) ctx.studioShell = vm.runInNewContext(shellCode, ctx)
    return vm.runInNewContext(memoCode, ctx)
  }

  const allEight = ['METRICS', 'TABLE', 'IMAGE', 'CHART', 'TEXT_BOX', 'ICON_LABEL', 'SHAPE', 'INFOGRAPHIC']
  for (const type of allEight) {
    const target = makeTarget(`el-${type.toLowerCase()}`, 3)
    const snapshotBefore = JSON.stringify({ target, staleBlank })
    const resolved = clone(runMemo({ manualFlag: 'true', type, refine: target, editElementId: target.elementId }))
    assert.deepEqual(resolved, {
      elementId: target.elementId,
      slideIndex: 3,
      startCol: 6,
      startRow: 5,
      width: 11,
      height: 7,
    }, `${type} resolves refine geometry with slideIndex & elementId when ON`)
    assert.equal(JSON.stringify({ target, staleBlank }), snapshotBefore, `${type}: opening panel changes nothing`)
  }

  // DIAGRAM stays outside the 8 manual-geometry types
  assert.equal(runMemo({ manualFlag: 'true', type: 'DIAGRAM', refine: makeTarget('diag-1', 1) }), staleBlank)

  // Mismatched editElementId or missing elementId never substitutes a different selection when ON
  const targetA = makeTarget('el-A', 2)
  assert.equal(
    runMemo({ manualFlag: 'true', type: 'SHAPE', refine: targetA, editElementId: 'el-B' }),
    null,
    'mismatched editElementId never substitutes stale blank or another element',
  )
  assert.equal(
    runMemo({ manualFlag: 'true', type: 'INFOGRAPHIC', refine: { ...targetA, elementId: '' }, editElementId: 'el-B' }),
    null,
    'missing refine target elementId never substitutes a different selection',
  )

  // CA2-2427 OFF parity (including bare VM without process)
  for (const spelling of [undefined, '', 'false', '0', '1', 'TRUE', ' true', 'yes']) {
    for (const type of ['ICON_LABEL', 'SHAPE', 'INFOGRAPHIC']) {
      assert.equal(
        runMemo({ manualFlag: spelling, type, refine: makeTarget('el-1', 2) }),
        staleBlank,
        `OFF (${String(spelling)}) keeps ${type} returning baseline blank`,
      )
    }
    const existing5 = clone(runMemo({ manualFlag: spelling, type: 'IMAGE', refine: makeTarget('img-1', 2) }))
    assert.deepEqual(existing5, { elementId: 'img-1', startCol: 6, startRow: 5, width: 11, height: 7 }, `OFF (${String(spelling)}) keeps exact 5-key IMAGE context`)
  }
  assert.equal(runMemo({ bareVm: true, type: 'SHAPE', refine: makeTarget('shape-1', 1) }), staleBlank, 'bare VM without process works cleanly')
})

// ===========================================================================
// 9. CA2-2436.B #2 — All 8 types: size-only edit, drag after opening,
//    size edit followed by a drag, reset/target clear, never substitute target
// ===========================================================================
await check('CA2-2436.B #2: all 8 types support size-only edit, drag after opening, and size edit followed by a drag (request == inserted == reloaded)', async () => {
  const initialRect = { elementId: 'target-1', slideIndex: 2, startCol: 2, startRow: 4, width: 12, height: 9 }
  const draggedRect = { startCol: 8, startRow: 6, width: 12, height: 9 }

  const specs = [
    {
      type: 'IMAGE',
      file: 'components/generation-panel/forms/image-form.tsx',
      component: 'ImageForm',
      editWidth: (h, val) => findInputByAria(h.getTree(), 'Image width (grid)').props.onChange({ target: { value: String(val) } }),
      reset: h => findButton(h.getTree(), 'Reset to Auto').props.onClick(),
    },
    {
      type: 'SHAPE',
      file: 'components/generation-panel/forms/shape-form.tsx',
      component: 'ShapeForm',
      editWidth: (h, val) => findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: String(val) } }),
      reset: h => findButton(h.getTree(), 'Reset to Auto').props.onClick(),
    },
    {
      type: 'ICON_LABEL',
      file: 'components/generation-panel/forms/icon-label-form.tsx',
      component: 'IconLabelForm',
      editWidth: (h, val) => findInputUnderLabel(h.getTree(), 'Width').props.onChange({ target: { value: String(val) } }),
      reset: h => findButton(h.getTree(), 'Reset to Auto').props.onClick(),
    },
    {
      type: 'INFOGRAPHIC',
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      editWidth: (h, val) => findInputUnderLabel(h.getTree(), 'Width').props.onChange({ target: { value: String(val) } }),
      reset: h => findButton(h.getTree(), 'Reset to Auto').props.onClick(),
    },
    {
      type: 'TEXT_BOX',
      file: 'components/generation-panel/forms/text-box-form.tsx',
      component: 'TextBoxForm',
      editWidth: (h, val) => findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: String(val) } }),
      reset: h => {
        const g = findNodes(h.getTree(), n => n.props?.['data-studio-geometry-group'] === 'position-mode')[0]
        findButton(g, 'Auto').props.onClick()
      },
    },
    {
      type: 'TABLE',
      file: 'components/generation-panel/forms/table-form.tsx',
      component: 'TableForm',
      editWidth: (h, val) => findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: String(val) } }),
      reset: h => {
        const g = findNodes(h.getTree(), n => n.props?.['data-studio-geometry-group'] === 'position-mode')[0]
        findButton(g, 'Auto').props.onClick()
      },
    },
    {
      type: 'METRICS',
      file: 'components/generation-panel/forms/metrics-form.tsx',
      component: 'MetricsForm',
      editWidth: (h, val) => findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: String(val) } }),
      reset: h => {
        const g = findNodes(h.getTree(), n => n.props?.['data-studio-geometry-group'] === 'position-mode')[0]
        findButton(g, 'Auto').props.onClick()
      },
    },
    {
      type: 'CHART',
      file: 'components/generation-panel/forms/chart-form.tsx',
      component: 'ChartForm',
      editWidth: (h, val) => findInputByAria(h.getTree(), 'Width (grid)').props.onChange({ target: { value: String(val) } }),
      reset: h => {
        const g = findNodes(h.getTree(), n => n.props?.['data-studio-geometry-group'] === 'position-mode')[0]
        findButton(g, 'Auto').props.onClick()
      },
    },
  ]

  const extractInsertedRect = (gen, type) => {
    const insertActions = ['insertImage', 'insertTextBox', 'insertChart', 'insertDiagram', 'upsertCitedElement', 'upsertSemanticElement']
    const cmd = gen.commands.find(c => insertActions.includes(c.action))
    assert.ok(cmd, `${type}: insertion command sent`)
    const geom = cmd.params.geometry ?? cmd.params
    const [r0, r1] = geom.gridRow.split('/').map(Number)
    const [c0, c1] = geom.gridColumn.split('/').map(Number)
    return {
      startCol: c0,
      startRow: r0,
      width: Number((c1 - c0).toFixed(1)),
      height: Number((r1 - r0).toFixed(1)),
    }
  }

  const makeRefineCtx = (type, rect) => ({
    elementId: rect.elementId,
    elementType: type,
    slideIndex: rect.slideIndex,
    gridPosition: {
      start_col: rect.startCol,
      start_row: rect.startRow,
      position_width: rect.width,
      position_height: rect.height,
      auto_position: false,
    },
    existingElement: {
      element_id: rect.elementId,
      component_type: type,
      content: type === 'IMAGE' || type === 'INFOGRAPHIC' ? '<img src="https://offline.invalid/old.png">' : '<div>old</div>',
    },
    research: { store_name: null, session_id: null },
  })

  for (const spec of specs) {
    // (a) Size-only edit (refine mode) — keeps live top-left & height, applies edited width = 14.4
    const sizeForm = createFormHarness({
      file: spec.file,
      component: spec.component,
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: initialRect,
        targetElementId: initialRect.elementId,
      },
    })
    spec.editWidth(sizeForm, 14.4)
    const sizeData = sizeForm.submit()
    assert.ok(sizeData.uiManualGeometry, `${spec.type}: emits uiManualGeometry on size-only edit`)
    assert.deepEqual(clone(sizeData.uiManualGeometry.editedFields), ['position_width'], `${spec.type}: records ONLY position_width edited`)
    assert.deepEqual(clone(sizeData.uiManualGeometry.openingPosition), {
      start_col: 2, start_row: 4, position_width: 12, position_height: 9, auto_position: false,
    }, `${spec.type}: keeps exact opening rectangle`)

    const genSize = createGenerationHarness({
      manualFlag: 'true',
      type: spec.type,
      mode: 'refine',
      blankBounds: null,
      refineContext: makeRefineCtx(spec.type, initialRect),
      responseGridPosition: { start_col: 2, start_row: 4, position_width: 12, position_height: 9 },
    })
    const sizeRes = await genSize.handleGenerate(sizeData)
    assert.equal(sizeRes.status, 'inserted', `${spec.type}: size-only inserted`)
    assert.equal(genSize.requests[0].rawBody.includes('uiManualPosition'), false, `${spec.type}: no uiManualPosition on wire`)
    assert.equal(genSize.requests[0].rawBody.includes('uiManualGeometry'), false, `${spec.type}: no uiManualGeometry on wire`)
    const expectedSizeRect = { startCol: 2, startRow: 4, width: 14.4, height: 9 }
    assert.deepEqual(genSize.requests[0].body.position_config, {
      start_col: 2, start_row: 4, position_width: 14.4, position_height: 9, auto_position: false,
    }, `${spec.type}: size-only request matches`)
    assert.deepEqual(extractInsertedRect(genSize, spec.type), expectedSizeRect, `${spec.type}: size-only inserted matches`)
    assert.deepEqual(await genSize.reloadElementGeometry(sizeRes.elementIds[0]), expectedSizeRect, `${spec.type}: size-only reloaded matches`)

    // (b) Drag after opening (NO form edit) — live dragged position wins across request, inserted, reloaded
    const dragOnlyForm = createFormHarness({
      file: spec.file,
      component: spec.component,
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: initialRect,
        targetElementId: initialRect.elementId,
      },
    })
    const dragOnlyData = dragOnlyForm.submit()
    assert.equal(dragOnlyData.uiManualPosition, undefined, `${spec.type}: untouched form omits uiManualPosition`)
    const genDragOnly = createGenerationHarness({
      manualFlag: 'true',
      type: spec.type,
      mode: 'refine',
      blankBounds: null,
      refineContext: makeRefineCtx(spec.type, initialRect),
      responseGridPosition: { start_col: 2, start_row: 4, position_width: 12, position_height: 9 },
    })
    genDragOnly.moveLiveElement(initialRect.elementId, draggedRect.startCol, draggedRect.startRow, draggedRect.width, draggedRect.height)
    const dragOnlyRes = await genDragOnly.handleGenerate(dragOnlyData)
    assert.equal(dragOnlyRes.status, 'inserted', `${spec.type}: drag-only inserted`)
    assert.deepEqual(genDragOnly.requests[0].body.position_config, {
      start_col: 8, start_row: 6, position_width: 12, position_height: 9, auto_position: false,
    }, `${spec.type}: drag-only request uses dragged live rect`)
    assert.deepEqual(extractInsertedRect(genDragOnly, spec.type), draggedRect, `${spec.type}: drag-only inserted matches`)
    assert.deepEqual(await genDragOnly.reloadElementGeometry(dragOnlyRes.elementIds[0]), draggedRect, `${spec.type}: drag-only reloaded matches`)

    // (c) Size edit FOLLOWED BY a drag (both canvas-context sync AND live getElementGeometry at Generate!)
    const sizeThenDragForm = createFormHarness({
      file: spec.file,
      component: spec.component,
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: initialRect,
        targetElementId: initialRect.elementId,
      },
    })
    spec.editWidth(sizeThenDragForm, 14.4)
    sizeThenDragForm.render()
    // Simulate drag while panel is open (same targetElementId + slideIndex, new startCol/startRow)
    sizeThenDragForm.render({
      elementContext: { ...initialRect, startCol: draggedRect.startCol, startRow: draggedRect.startRow },
    })
    const sizeThenDragData = sizeThenDragForm.submit()
    assert.ok(sizeThenDragData.uiManualGeometry, `${spec.type}: size edit survives same-target drag`)
    assert.deepEqual(clone(sizeThenDragData.uiManualGeometry.editedFields), ['position_width'], `${spec.type}: drag does NOT mark col/row as user-edited`)

    const genSizeThenDrag = createGenerationHarness({
      manualFlag: 'true',
      type: spec.type,
      mode: 'refine',
      blankBounds: null,
      refineContext: makeRefineCtx(spec.type, initialRect),
      responseGridPosition: { start_col: 2, start_row: 4, position_width: 12, position_height: 9 },
    })
    // Also move live element even further on canvas right before Generate (to (10, 7, 12, 9))
    genSizeThenDrag.moveLiveElement(initialRect.elementId, 10, 7, 12, 9)
    const stdRes = await genSizeThenDrag.handleGenerate(sizeThenDragData)
    assert.equal(stdRes.status, 'inserted', `${spec.type}: size-then-drag inserted`)
    const expectedCombined = { startCol: 10, startRow: 7, width: 14.4, height: 9 }
    assert.deepEqual(genSizeThenDrag.requests[0].body.position_config, {
      start_col: 10, start_row: 7, position_width: 14.4, position_height: 9, auto_position: false,
    }, `${spec.type}: size-then-drag overlays ONLY edited width onto live dragged top-left (10, 7)`)
    assert.deepEqual(extractInsertedRect(genSizeThenDrag, spec.type), expectedCombined, `${spec.type}: size-then-drag inserted matches`)
    assert.deepEqual(await genSizeThenDrag.reloadElementGeometry(stdRes.elementIds[0]), expectedCombined, `${spec.type}: size-then-drag reloaded matches`)

    // (d) Reset clears BOTH opening state & editedFields; target change (incl. slide change with same ID) clears both
    spec.reset(sizeThenDragForm)
    const afterReset = sizeThenDragForm.submit()
    assert.equal(afterReset.uiManualPosition, undefined, `${spec.type}: reset clears uiManualPosition`)
    assert.equal(afterReset.uiManualGeometry, undefined, `${spec.type}: reset clears uiManualGeometry`)

    spec.editWidth(sizeThenDragForm, 15)
    assert.ok(sizeThenDragForm.submit().uiManualGeometry, `${spec.type}: re-edit sets uiManualGeometry`)
    // Same elementId on a DIFFERENT slideIndex MUST be treated as a target change and clear both!
    sizeThenDragForm.render({
      elementContext: { ...initialRect, slideIndex: 5, startCol: 3, startRow: 3, width: 10, height: 6 },
      targetElementId: initialRect.elementId,
    })
    const afterSlideChange = sizeThenDragForm.submit()
    assert.equal(afterSlideChange.uiManualPosition, undefined, `${spec.type}: slide change clears uiManualPosition`)
    assert.equal(afterSlideChange.uiManualGeometry, undefined, `${spec.type}: slide change clears uiManualGeometry`)
  }

  // Never substitute a different selection: stale form target != live active target aborts with zero work
  const staleForm = createFormHarness({
    file: 'components/generation-panel/forms/shape-form.tsx',
    component: 'ShapeForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: 'shape-A', slideIndex: 1, startCol: 2, startRow: 4, width: 6, height: 6 },
      targetElementId: 'shape-A',
    },
  })
  findInputByAria(staleForm.getTree(), 'Width (grid)').props.onChange({ target: { value: '10' } })
  const staleSubmission = staleForm.submit()
  const genDifferentTarget = createGenerationHarness({
    manualFlag: 'true',
    type: 'SHAPE',
    mode: 'refine',
    blankBounds: null,
    refineContext: {
      elementId: 'shape-B',
      elementType: 'SHAPE',
      slideIndex: 1,
      gridPosition: { start_col: 14, start_row: 6, position_width: 8, position_height: 5, auto_position: false },
      existingElement: { element_id: 'shape-B', component_type: 'SHAPE', content: '<div>B</div>' },
      research: { store_name: null, session_id: null },
    },
  })
  const staleOutcome = await genDifferentTarget.handleGenerate(staleSubmission)
  assert.equal(staleOutcome.status, 'failed', 'mismatched target submission fails cleanly')
  assert.equal(genDifferentTarget.requests.length, 0, 'zero network requests on target mismatch')
  assert.equal(genDifferentTarget.commands.length, 0, 'zero Layout commands on target mismatch')
  assert.deepEqual(
    await genDifferentTarget.reloadElementGeometry('shape-B'),
    { startCol: 14, startRow: 6, width: 8, height: 5 },
    'other selection shape-B left untouched',
  )

  // Multi-card METRICS (count > 1) stays untouched (never emits uiManualPosition / uiManualGeometry)
  const multiMetrics = createFormHarness({
    file: 'components/generation-panel/forms/metrics-form.tsx',
    component: 'MetricsForm',
    manualFlag: 'true',
    initialProps: {
      elementContext: { elementId: 'metrics-1', slideIndex: 0, startCol: 2, startRow: 4, width: 24, height: 10 },
      targetElementId: 'metrics-1',
    },
  })
  findInputByAria(multiMetrics.getTree(), 'Width (grid)').props.onChange({ target: { value: '26' } })
  multiMetrics.render()
  assert.ok(multiMetrics.submit().uiManualPosition, 'single-card METRICS emits uiManualPosition')
  findInputByAria(multiMetrics.getTree(), 'Metric count').props.onChange({ target: { value: '2' } })
  const multiMetricsData = multiMetrics.submit()
  assert.equal(multiMetricsData.count, 2)
  assert.equal(multiMetricsData.uiManualPosition, undefined, 'multi-card METRICS omits uiManualPosition')
  assert.equal(multiMetricsData.uiManualGeometry, undefined, 'multi-card METRICS omits uiManualGeometry')
})

// ===========================================================================
// 10. CA2-2436.B #3 — Two differently placed images with the same preset ratio
//     + preset ratio followed by a drag (NO scaleToFitAndCenter!)
// ===========================================================================
await check('CA2-2436.B #3: two differently placed images with the same 16:9 ratio each keep their own live top-left and box fit (no scaleToFitAndCenter)', async () => {
  const imgA = { elementId: 'img-left', slideIndex: 1, startCol: 2, startRow: 4, width: 12, height: 9 }
  const imgB = { elementId: 'img-right', slideIndex: 1, startCol: 17, startRow: 6, width: 10, height: 8 }

  const runPresetForImage = async (ctx, expected) => {
    const form = createFormHarness({
      file: 'components/generation-panel/forms/image-form.tsx',
      component: 'ImageForm',
      manualFlag: 'true',
      initialProps: { elementContext: ctx, targetElementId: ctx.elementId },
    })
    findButton(form.getTree(), '16:9').props.onClick()
    const formData = form.submit()
    assert.equal(formData.imageConfig.aspect_ratio, '16:9')
    assert.equal(formData.uiManualGeometry?.aspectRatioPreset, '16:9')

    const gen = createGenerationHarness({
      manualFlag: 'true',
      type: 'IMAGE',
      mode: 'refine',
      blankBounds: null,
      refineContext: {
        elementId: ctx.elementId,
        elementType: 'IMAGE',
        slideIndex: ctx.slideIndex,
        gridPosition: { start_col: ctx.startCol, start_row: ctx.startRow, position_width: ctx.width, position_height: ctx.height, auto_position: false },
        existingElement: { element_id: ctx.elementId, component_type: 'IMAGE', content: '<img src="https://offline.invalid/pic.png">' },
        research: { store_name: null, session_id: null },
      },
      responseGridPosition: { start_col: 5, start_row: 4, position_width: 24, position_height: 14 },
    })
    const res = await gen.handleGenerate(formData)
    assert.equal(res.status, 'inserted')
    assert.equal(gen.requests[0].body.image_config.aspect_ratio, '16:9')
    assert.deepEqual(gen.requests[0].body.position_config, {
      start_col: expected.startCol,
      start_row: expected.startRow,
      position_width: expected.width,
      position_height: expected.height,
      auto_position: false,
    })
    assert.deepEqual(await gen.reloadElementGeometry(res.elementIds[0]), expected)
    return { req: gen.requests[0].body.position_config, reloaded: await gen.reloadElementGeometry(res.elementIds[0]) }
  }

  const outA = await runPresetForImage(imgA, { startCol: 2, startRow: 4, width: 12, height: 6.8 })
  const outB = await runPresetForImage(imgB, { startCol: 17, startRow: 6, width: 10, height: 5.6 })
  assert.notEqual(outA.reloaded.startCol, outB.reloaded.startCol, 'each image keeps its own distinct live top-left')
  assert.notEqual(outA.reloaded.startRow, outB.reloaded.startRow)
  assert.notEqual(outA.reloaded.width, 24, 'never jumps to canvas-wide scaleToFitAndCenter width 24')
  assert.notEqual(outB.reloaded.width, 24)

  // Clicking 16:9 THEN dragging image on canvas before Generate refits 16:9 at the NEW live top-left & box
  const dragPresetForm = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: imgA, targetElementId: imgA.elementId },
  })
  findButton(dragPresetForm.getTree(), '16:9').props.onClick()
  const presetSubmission = dragPresetForm.submit()
  const genDragged = createGenerationHarness({
    manualFlag: 'true',
    type: 'IMAGE',
    mode: 'refine',
    blankBounds: null,
    refineContext: {
      elementId: imgA.elementId,
      elementType: 'IMAGE',
      slideIndex: imgA.slideIndex,
      gridPosition: { start_col: 2, start_row: 4, position_width: 12, position_height: 9, auto_position: false },
      existingElement: { element_id: imgA.elementId, component_type: 'IMAGE', content: '<img src="https://offline.invalid/pic.png">' },
      research: { store_name: null, session_id: null },
    },
  })
  // Dragged and resized on canvas to (16, 7, 10, 8) right before Generate
  genDragged.moveLiveElement(imgA.elementId, 16, 7, 10, 8)
  const dragRes = await genDragged.handleGenerate(presetSubmission)
  assert.equal(dragRes.status, 'inserted')
  assert.equal(genDragged.requests[0].body.image_config.aspect_ratio, '16:9')
  assert.deepEqual(genDragged.requests[0].body.position_config, {
    start_col: 16, start_row: 7, position_width: 10, position_height: 5.6, auto_position: false,
  })
  assert.deepEqual(await genDragged.reloadElementGeometry(dragRes.elementIds[0]), {
    startCol: 16, startRow: 7, width: 10, height: 5.6,
  })
})

// ===========================================================================
// 11. CA2-2436.B #4 — Linked stage-name row: repeat captioned variation twice,
//     move only linked row on edit, unrelated row untouched, impossible fit
//     rejected BEFORE any request
// ===========================================================================
await check('CA2-2436.B #4: linked stage-name row — repeated variation twice (never shrinks twice), edit moves ONLY linked row, unrelated row untouched, impossible fit rejected before request', async () => {
  const savedArea = { grid_row: '4/13', grid_column: '2/18', start_col: 2, start_row: 4, width: 16, height: 9 }
  const savedImg = { grid_row: '5/10.6', grid_column: '2/18', start_col: 2, start_row: 5, width: 16, height: 5.6 }
  const savedCap = { grid_row: '10.8/11.8', grid_column: '2/18', start_col: 2, start_row: 10.8, width: 16, height: 1 }
  const captionHtml = '<div data-infographic-caption-row><div data-caption-label data-stage-index="1">Pilot</div><div data-caption-label data-stage-index="2">Scale</div></div>'
  const baseCaptionSummary = {
    version: 1,
    status: 'applied',
    labels: ['Pilot', 'Scale'],
    label_source: 'colon_list',
    segment_count: 2,
    layout: 'equal',
    layout_basis: 'equal_columns_no_segment_geometry',
    area: savedArea,
    image_position: savedImg,
    caption_position: savedCap,
    component_type: 'TEXT_BOX',
  }
  const makeCaptionedRefineCtx = (id, imgBox, capId, summary) => ({
    elementId: id,
    elementType: 'INFOGRAPHIC',
    slideIndex: 2,
    gridPosition: {
      start_col: imgBox.start_col,
      start_row: imgBox.start_row,
      position_width: imgBox.width,
      position_height: imgBox.height,
      auto_position: false,
    },
    generationConfig: {
      captionElementId: capId,
      infographic: { mode: 'v1', caption_row: clone(summary) },
    },
    existingElement: {
      element_id: id,
      component_type: 'INFOGRAPHIC',
      renderer_type: 'image',
      mode: 'v1',
      content: '<img src="https://offline.invalid/infographic.png">',
      generation_config: {
        captionElementId: capId,
        infographic: { mode: 'v1', caption_row: clone(summary) },
      },
    },
    research: { store_name: null, session_id: null },
  })

  // 11a. Repeat a captioned variation TWICE (with captionFlag='true'):
  //      Variation #1 edits ONLY Width = 20 -> combined area becomes (2, 4, 20, 9), NOT shrunk 5.6!
  //      Variation #2 runs immediately after with no edit -> STILL starts from saved combined area (2, 4, 20, 9),
  //      NEVER subtracts the row again! Unrelated row stays untouched throughout.
  const genVar = createGenerationHarness({
    manualFlag: 'true',
    captionFlag: 'true',
    type: 'INFOGRAPHIC',
    mode: 'refine',
    blankBounds: null,
    refineContext: makeCaptionedRefineCtx('info-1', savedImg, 'cap-linked-1', baseCaptionSummary),
    extraLayoutElements: [
      { elementId: 'cap-linked-1', componentType: 'TEXT_BOX', gridRow: '10.8/11.8', gridColumn: '2/18', zIndex: 1001 },
      { elementId: 'unrelated-row-99', componentType: 'TEXT_BOX', gridRow: '15/16', gridColumn: '2/18', zIndex: 1001 },
    ],
    responseResolver: body => {
      // Simulate Text Labs reserving a 1.0-row caption + 0.2 gap ONCE inside the requested area
      const req = body.infographic_config
      const reqCol = req.start_col
      const reqRow = req.start_row
      const reqW = req.width
      const reqH = req.height
      const imgH = Number((reqH - 1.2).toFixed(1))
      const capStart = Number((reqRow + imgH + 0.2).toFixed(1))
      const areaBox = { start_col: reqCol, start_row: reqRow, width: reqW, height: reqH, grid_row: `${reqRow}/${Number((reqRow + reqH).toFixed(1))}`, grid_column: `${reqCol}/${Number((reqCol + reqW).toFixed(1))}` }
      const imgBox = { start_col: reqCol, start_row: reqRow, width: reqW, height: imgH, grid_row: `${reqRow}/${Number((reqRow + imgH).toFixed(1))}`, grid_column: `${reqCol}/${Number((reqCol + reqW).toFixed(1))}` }
      const capBox = { start_col: reqCol, start_row: capStart, width: reqW, height: 1, grid_row: `${capStart}/${Number((capStart + 1).toFixed(1))}`, grid_column: `${reqCol}/${Number((reqCol + reqW).toFixed(1))}` }
      return {
        success: true,
        elements: [{
          component_type: 'INFOGRAPHIC',
          mode: 'v1',
          image_url: 'https://offline.invalid/infographic-var.png',
          grid_position: areaBox,
          generation_config: { infographic: { mode: 'v1', caption_row: { ...baseCaptionSummary, area: areaBox, image_position: imgBox, caption_position: capBox } } },
          caption_row: { ...baseCaptionSummary, html: captionHtml, area: areaBox, image_position: imgBox, caption_position: capBox },
        }],
      }
    },
  })

  // Variation #1: refine form opens on info-1 (shrunk image box 2, 5, 16, 5.6), user switches to Variation & edits ONLY Width = 20
  const var1Form = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: 'info-1', slideIndex: 2, startCol: 2, startRow: 5, width: 16, height: 5.6 },
      targetElementId: 'info-1',
      existingTarget: { elementId: 'info-1', rendererType: 'image', mode: 'v1', generationConfig: genVar.panel.refineContext.generationConfig },
    },
  })
  // Switch operation to 'variation' via registered mandatory config
  const var1OpCfg = var1Form.getMandatory().find(c => c.fieldLabel === 'Infographic operation')
  var1OpCfg.onChange('variation')
  var1Form.render()
  findInputUnderLabel(var1Form.getTree(), 'Width').props.onChange({ target: { value: '20' } })
  const var1Data = var1Form.submit()
  const var1Res = await genVar.handleGenerate(var1Data)
  assert.equal(var1Res.status, 'inserted', 'variation #1 inserted')
  assert.equal(var1Res.elementIds.length, 2, 'variation #1 inserts picture + linked caption row')
  assert.deepEqual(genVar.requests[0].body.position_config, {
    start_col: 2, start_row: 4, position_width: 20, position_height: 9, auto_position: false,
  }, 'variation #1 starts from saved combined area (height 9, NOT shrunk 5.6) with width=20')
  assert.deepEqual(await genVar.reloadElementGeometry(var1Res.elementIds[0]), { startCol: 2, startRow: 4, width: 20, height: 7.8 })
  assert.deepEqual(await genVar.reloadElementGeometry(var1Res.elementIds[1]), { startCol: 2, startRow: 12, width: 20, height: 1 })
  assert.equal(genVar.layoutElements.has('cap-linked-1'), false, 'variation #1 replaces old linked caption row')
  assert.deepEqual(await genVar.reloadElementGeometry('unrelated-row-99'), { startCol: 2, startRow: 15, width: 16, height: 1 }, 'unrelated row untouched after variation #1')

  // Variation #2: run variation AGAIN on the newly inserted picture — MUST start from saved combined area (2, 4, 20, 9), NEVER subtract row twice!
  genVar.renderHook()
  const var2TargetId = var1Res.elementIds[0]
  const var2CaptionId = var1Res.elementIds[1]
  const var2Form = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: var2TargetId, slideIndex: 2, startCol: 2, startRow: 4, width: 20, height: 7.8 },
      targetElementId: var2TargetId,
      existingTarget: { elementId: var2TargetId, rendererType: 'image', mode: 'v1', generationConfig: genVar.panel.refineContext.generationConfig },
    },
  })
  const var2OpCfg = var2Form.getMandatory().find(c => c.fieldLabel === 'Infographic operation')
  var2OpCfg.onChange('variation')
  var2Form.render()
  const var2Res = await genVar.handleGenerate(var2Form.submit())
  assert.equal(var2Res.status, 'inserted', 'variation #2 inserted')
  assert.deepEqual(genVar.requests[1].body.position_config, {
    start_col: 2, start_row: 4, position_width: 20, position_height: 9, auto_position: false,
  }, 'variation #2 requests exact saved combined area (height 9 AGAIN — row NEVER subtracted twice!)')
  assert.deepEqual(await genVar.reloadElementGeometry(var2Res.elementIds[0]), { startCol: 2, startRow: 4, width: 20, height: 7.8 }, 'variation #2 image height stays 7.8 (no second shrink)')
  assert.deepEqual(await genVar.reloadElementGeometry(var2Res.elementIds[1]), { startCol: 2, startRow: 12, width: 20, height: 1 }, 'variation #2 caption row stays directly below image at row 12')
  assert.equal(genVar.layoutElements.has(var2CaptionId), false, 'variation #2 removes variation #1 linked row only')
  assert.deepEqual(await genVar.reloadElementGeometry('unrelated-row-99'), { startCol: 2, startRow: 15, width: 16, height: 1 }, 'unrelated row still untouched after variation #2')

  // 11b. Edit on captioned picture with size/position change moves ONLY the linked row directly below the image
  const genEdit = createGenerationHarness({
    manualFlag: 'true',
    captionFlag: 'true',
    type: 'INFOGRAPHIC',
    mode: 'refine',
    blankBounds: null,
    refineContext: makeCaptionedRefineCtx('info-edit-1', savedImg, 'cap-edit-1', baseCaptionSummary),
    extraLayoutElements: [
      { elementId: 'cap-edit-1', componentType: 'TEXT_BOX', gridRow: '10.8/11.8', gridColumn: '2/18', zIndex: 1001 },
      { elementId: 'unrelated-row-88', componentType: 'TEXT_BOX', gridRow: '16/17', gridColumn: '4/20', zIndex: 1001 },
    ],
  })
  const editForm = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: 'info-edit-1', slideIndex: 2, startCol: 2, startRow: 5, width: 16, height: 5.6 },
      targetElementId: 'info-edit-1',
      existingTarget: { elementId: 'info-edit-1', rendererType: 'image', mode: 'v1', generationConfig: genEdit.panel.refineContext.generationConfig },
    },
  })
  findInputUnderLabel(editForm.getTree(), 'Col').props.onChange({ target: { value: '4' } })
  findInputUnderLabel(editForm.getTree(), 'Width').props.onChange({ target: { value: '20' } })
  const editRes = await genEdit.handleGenerate(editForm.submit())
  assert.equal(editRes.status, 'inserted', 'captioned edit inserted')
  // Combined area = (4, 4, 20, 9), row reserved ONCE (1.2) -> image (4, 4, 20, 7.8), caption moved to (4, 12, 20, 1)
  assert.deepEqual(genEdit.requests[0].body.position_config, {
    start_col: 4, start_row: 4, position_width: 20, position_height: 7.8, auto_position: false,
  }, 'captioned edit requests image box with row reserved once')
  assert.deepEqual(await genEdit.reloadElementGeometry(editRes.elementIds[0]), { startCol: 4, startRow: 4, width: 20, height: 7.8 })
  const resizeCmds = genEdit.commands.filter(c => c.action === 'resizeTextBox')
  assert.equal(resizeCmds.length, 1, 'moves strictly ONE row (the linked row)')
  assert.equal(resizeCmds[0].params.elementId, 'cap-edit-1', 'moved ONLY the linked caption row')
  assert.deepEqual(await genEdit.reloadElementGeometry('cap-edit-1'), { startCol: 4, startRow: 12, width: 20, height: 1 }, 'linked caption placed directly below resized image')
  assert.deepEqual(await genEdit.reloadElementGeometry('unrelated-row-88'), { startCol: 4, startRow: 16, width: 16, height: 1 }, 'unrelated row never moved')

  // 11c. Impossible fits (typed height + linked caption overflows slide bottom, or row + height overflows) rejected BEFORE ANY request!
  for (const [label, editFn] of [
    ['typed picture height + linked caption overflows slide bottom (start_row 4 + height 14 + reserved 1.2 = 19.2 > 19)', h => {
      findInputUnderLabel(h.getTree(), 'Height').props.onChange({ target: { value: '14' } })
    }],
    ['combined pair overflows slide bottom (start_row 17 + height 3 + reserved 1.2 = 21.2 > 19)', h => {
      findInputUnderLabel(h.getTree(), 'Row').props.onChange({ target: { value: '17' } })
      findInputUnderLabel(h.getTree(), 'Height').props.onChange({ target: { value: '3' } })
    }],
  ]) {
    const genBad = createGenerationHarness({
      manualFlag: 'true',
      captionFlag: 'true',
      type: 'INFOGRAPHIC',
      mode: 'refine',
      blankBounds: null,
      refineContext: makeCaptionedRefineCtx('info-bad-1', savedImg, 'cap-bad-1', baseCaptionSummary),
      extraLayoutElements: [
        { elementId: 'cap-bad-1', componentType: 'TEXT_BOX', gridRow: '10.8/11.8', gridColumn: '2/18', zIndex: 1001 },
        { elementId: 'unrelated-row-77', componentType: 'TEXT_BOX', gridRow: '15/16', gridColumn: '2/18', zIndex: 1001 },
      ],
    })
    const badForm = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: { elementId: 'info-bad-1', slideIndex: 2, startCol: 2, startRow: 5, width: 16, height: 5.6 },
        targetElementId: 'info-bad-1',
        existingTarget: { elementId: 'info-bad-1', rendererType: 'image', mode: 'v1', generationConfig: genBad.panel.refineContext.generationConfig },
      },
    })
    const opCfg = badForm.getMandatory().find(c => c.fieldLabel === 'Infographic operation')
    opCfg.onChange('variation')
    badForm.render()
    editFn(badForm)
    const badRes = await genBad.handleGenerate(badForm.submit())
    assert.equal(badRes.status, 'failed', `${label}: must fail`)
    assert.equal(genBad.requests.length, 0, `${label}: zero Text Labs requests`)
    assert.equal(genBad.getSessionCalls(), 0, `${label}: zero session calls`)
    const mutating = genBad.commands.filter(c => ['insertImage', 'insertTextBox', 'deleteElement', 'resizeTextBox'].includes(c.action))
    assert.equal(mutating.length, 0, `${label}: zero mutating Layout commands`)
    assert.deepEqual(await genBad.reloadElementGeometry('info-bad-1'), { startCol: 2, startRow: 5, width: 16, height: 5.6 }, `${label}: original picture untouched`)
    assert.deepEqual(await genBad.reloadElementGeometry('cap-bad-1'), { startCol: 2, startRow: 10.8, width: 16, height: 1 }, `${label}: linked row untouched`)
    assert.deepEqual(await genBad.reloadElementGeometry('unrelated-row-77'), { startCol: 2, startRow: 15, width: 16, height: 1 }, `${label}: unrelated row untouched`)
  }
})

// ===========================================================================
// 12. No change on viewing + no repeat generation (070 single submission intact)
// ===========================================================================
await check('no change on viewing (all 8 forms) and no repeat generation (070 single submission lock intact)', async () => {
  // Viewing/rendering all 8 forms without submitting changes nothing and performs zero commands/fetches
  const viewCtx = { elementId: 'view-el', slideIndex: 1, startCol: 3, startRow: 5, width: 12, height: 8 }
  const before = JSON.stringify(viewCtx)
  for (const [file, component] of [
    ['components/generation-panel/forms/image-form.tsx', 'ImageForm'],
    ['components/generation-panel/forms/shape-form.tsx', 'ShapeForm'],
    ['components/generation-panel/forms/icon-label-form.tsx', 'IconLabelForm'],
    ['components/generation-panel/forms/infographic-form.tsx', 'InfographicForm'],
    ['components/generation-panel/forms/text-box-form.tsx', 'TextBoxForm'],
    ['components/generation-panel/forms/table-form.tsx', 'TableForm'],
    ['components/generation-panel/forms/metrics-form.tsx', 'MetricsForm'],
    ['components/generation-panel/forms/chart-form.tsx', 'ChartForm'],
  ]) {
    createFormHarness({
      file,
      component,
      manualFlag: 'true',
      initialProps: { panelMode: 'refine', elementContext: viewCtx, targetElementId: viewCtx.elementId },
    })
  }
  assert.equal(JSON.stringify(viewCtx), before, 'viewing/opening all 8 forms mutates zero geometry state')

  // Single submission (070 intact): concurrent Generate on same element is rejected immediately with zero duplicate fetch
  let releaseFirstFetch
  const firstFetchGate = new Promise(resolve => { releaseFirstFetch = resolve })
  const genSingle = createGenerationHarness({
    manualFlag: 'true',
    type: 'IMAGE',
    blankBounds: { startCol: 2, startRow: 4, width: 12, height: 9 },
    responseResolver: async () => {
      await firstFetchGate
      return {
        success: true,
        elements: [{ component_type: 'IMAGE', image_url: 'https://offline.invalid/once.png', grid_position: { start_col: 2, start_row: 4, position_width: 12, position_height: 6.8 } }],
      }
    },
  })
  const form = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    initialProps: { elementContext: { elementId: 'blank-1', slideIndex: 0, startCol: 2, startRow: 4, width: 12, height: 9 }, targetElementId: 'blank-1' },
  })
  findButton(form.getTree(), '16:9').props.onClick()
  const firstP = genSingle.handleGenerate(form.submit())
  const secondOutcome = await genSingle.handleGenerate(form.submit())
  assert.equal(secondOutcome.status, 'failed', 'concurrent repeat Generate rejected')
  assert.match(secondOutcome.error, /already active/i)
  releaseFirstFetch()
  const firstOutcome = await firstP
  assert.equal(firstOutcome.status, 'inserted')
  assert.equal(genSingle.requests.length, 1, 'strictly one Text Labs request dispatched (zero repeat generation)')
})

// ===========================================================================
// 13. Regression proofs for v111-repair Defects 1–4
// ===========================================================================
await check('Defect 1 regression: linked caption live geometry reads real getElementGeometry.position (rejects impossible fit, preserves resized height 2.4, ignores mismatched/failed responses)', async () => {
  const savedArea = { grid_row: '4/13', grid_column: '2/18', start_col: 2, start_row: 4, width: 16, height: 9 }
  const savedImg = { grid_row: '5/10.6', grid_column: '2/18', start_col: 2, start_row: 5, width: 16, height: 5.6 }
  const savedCap = { grid_row: '10.8/11.8', grid_column: '2/18', start_col: 2, start_row: 10.8, width: 16, height: 1 }
  const baseSummary = {
    version: 1,
    status: 'applied',
    labels: ['Pilot', 'Scale'],
    label_source: 'colon_list',
    segment_count: 2,
    layout: 'equal',
    layout_basis: 'equal_columns_no_segment_geometry',
    area: savedArea,
    image_position: savedImg,
    caption_position: savedCap,
    component_type: 'TEXT_BOX',
  }
  const makeRefine = (id, capId) => ({
    elementId: id,
    elementType: 'INFOGRAPHIC',
    slideIndex: 2,
    gridPosition: { start_col: 2, start_row: 5, position_width: 16, position_height: 5.6, auto_position: false },
    generationConfig: {
      captionElementId: capId,
      infographic: { mode: 'v1', caption_row: clone(baseSummary) },
    },
    existingElement: {
      element_id: id,
      component_type: 'INFOGRAPHIC',
      renderer_type: 'image',
      mode: 'v1',
      content: '<img src="https://offline.invalid/infographic.png">',
      generation_config: {
        captionElementId: capId,
        infographic: { mode: 'v1', caption_row: clone(baseSummary) },
      },
    },
    research: { store_name: null, session_id: null },
  })

  // 1a. Live caption resized on canvas to height 2.4 (gridRow 10.8/13.2 -> reserved = 2.6):
  //     Requesting typed picture Height = 12.6 at start_row 4 -> 4 + 12.6 + 2.6 = 19.2 > 19 MUST fail BEFORE any request
  //     (would have fit with stale saved height 1.0: 4 + 12.6 + 1.2 = 17.8 <= 19!).
  const genTooShort = createGenerationHarness({
    manualFlag: 'true',
    captionFlag: 'true',
    type: 'INFOGRAPHIC',
    mode: 'refine',
    blankBounds: null,
    refineContext: makeRefine('info-tall-cap', 'cap-tall-1'),
    extraLayoutElements: [
      { elementId: 'cap-tall-1', componentType: 'TEXT_BOX', gridRow: '10.8/13.2', gridColumn: '2/18', zIndex: 1001 },
    ],
  })
  const tooShortForm = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: 'info-tall-cap', slideIndex: 2, startCol: 2, startRow: 5, width: 16, height: 5.6 },
      targetElementId: 'info-tall-cap',
      existingTarget: { elementId: 'info-tall-cap', rendererType: 'image', mode: 'v1', generationConfig: genTooShort.panel.refineContext.generationConfig },
    },
  })
  findInputUnderLabel(tooShortForm.getTree(), 'Height').props.onChange({ target: { value: '12.6' } })
  const tooShortRes = await genTooShort.handleGenerate(tooShortForm.submit())
  assert.equal(tooShortRes.status, 'failed', 'typed height 12.6 + live reserved 2.6 at row 4 (19.2 > 19) must fail before request')
  assert.match(genTooShort.panel.error, /do not fit inside the slide grid/i)
  assert.equal(genTooShort.requests.length, 0, 'zero Text Labs requests on live caption overflow')
  assert.equal(genTooShort.getSessionCalls(), 0, 'zero session calls on live caption overflow')
  assert.equal(
    genTooShort.commands.filter(c => ['insertImage', 'insertTextBox', 'deleteElement', 'resizeTextBox'].includes(c.action)).length,
    0,
    'zero mutating Layout commands on live caption overflow',
  )

  // 1b. Editing Width = 20 on edit preserves resized live caption height 2.4 (image height = 9 - 2.6 = 6.4, caption at 10.6/13).
  const genKeepHeight = createGenerationHarness({
    manualFlag: 'true',
    captionFlag: 'true',
    type: 'INFOGRAPHIC',
    mode: 'refine',
    blankBounds: null,
    refineContext: makeRefine('info-keep-cap', 'cap-tall-2'),
    extraLayoutElements: [
      { elementId: 'cap-tall-2', componentType: 'TEXT_BOX', gridRow: '10.8/13.2', gridColumn: '2/18', zIndex: 1001 },
    ],
  })
  const keepHeightForm = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: 'info-keep-cap', slideIndex: 2, startCol: 2, startRow: 5, width: 16, height: 5.6 },
      targetElementId: 'info-keep-cap',
      existingTarget: { elementId: 'info-keep-cap', rendererType: 'image', mode: 'v1', generationConfig: genKeepHeight.panel.refineContext.generationConfig },
    },
  })
  findInputUnderLabel(keepHeightForm.getTree(), 'Width').props.onChange({ target: { value: '20' } })
  const keepHeightRes = await genKeepHeight.handleGenerate(keepHeightForm.submit())
  assert.equal(keepHeightRes.status, 'inserted', 'captioned edit with tall live caption inserted')
  assert.deepEqual(genKeepHeight.requests[0].body.position_config, {
    start_col: 2, start_row: 4, position_width: 20, position_height: 6.4, auto_position: false,
  }, 'image height accounts for live caption height 2.4 + 0.2 gap')
  assert.deepEqual(
    await genKeepHeight.reloadElementGeometry('cap-tall-2'),
    { startCol: 2, startRow: 10.6, width: 20, height: 2.4 },
    'linked caption preserves resized height 2.4 (NOT shrunk back to 1.0)',
  )

  // 1c. Mismatched elementId or success:false response for caption is ignored safely (falls back to saved height 1.0).
  const genMismatch = createGenerationHarness({
    manualFlag: 'true',
    captionFlag: 'true',
    type: 'INFOGRAPHIC',
    mode: 'refine',
    blankBounds: null,
    refineContext: makeRefine('info-mismatch-cap', 'cap-expected'),
    extraLayoutElements: [
      { elementId: 'cap-expected', componentType: 'TEXT_BOX', gridRow: '10.8/11.8', gridColumn: '2/18', zIndex: 1001 },
    ],
    getElementGeometryOverride: params => {
      if (params.elementId === 'cap-expected') {
        return {
          success: true,
          action: 'getElementGeometry',
          elementId: 'wrong-element-id',
          position: { gridRow: '10.8/16.8', gridColumn: '2/18' },
        }
      }
      return undefined
    },
  })
  const mismatchForm = createFormHarness({
    file: 'components/generation-panel/forms/infographic-form.tsx',
    component: 'InfographicForm',
    manualFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      elementContext: { elementId: 'info-mismatch-cap', slideIndex: 2, startCol: 2, startRow: 5, width: 16, height: 5.6 },
      targetElementId: 'info-mismatch-cap',
      existingTarget: { elementId: 'info-mismatch-cap', rendererType: 'image', mode: 'v1', generationConfig: genMismatch.panel.refineContext.generationConfig },
    },
  })
  findInputUnderLabel(mismatchForm.getTree(), 'Width').props.onChange({ target: { value: '20' } })
  const mismatchRes = await genMismatch.handleGenerate(mismatchForm.submit())
  assert.equal(mismatchRes.status, 'inserted', 'mismatched caption elementId falls back safely to saved caption height 1.0')
  assert.deepEqual(genMismatch.requests[0].body.position_config, {
    start_col: 2, start_row: 4, position_width: 20, position_height: 7.8, auto_position: false,
  })
})

await check('Defect 2 regression: CA2-2427 OFF parity & ON draft preservation when elementContext carries numeric slideIndex', () => {
  const ctxWithSlide = { elementId: 'el-1', slideIndex: 0, startCol: 2, startRow: 4, width: 12, height: 9 }
  const ctxNoSlide = { elementId: 'el-1', startCol: 2, startRow: 4, width: 12, height: 9 }

  // 2a. OFF Repro A: InfographicForm draft with geometryEdited:true & geometryContext:null keeps draft bounds when elementContext has slideIndex:0
  for (const offFlag of [undefined, 'false']) {
    const infoOff = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: offFlag,
      studio: true,
      initialProps: {
        elementContext: { elementId: 'blank-1', slideIndex: 0, startCol: 2, startRow: 4, width: 12, height: 9 },
        targetElementId: 'blank-1',
        initialDraft: {
          infographicControls: {
            mode: 'v1',
            operation: 'generate',
            contentMode: 'automatic',
            segmentRows: [],
            manualContentError: null,
            overrides: {},
            segmentColorsInput: '',
            positionModified: true,
            geometryEdited: true,
            geometryContext: null,
            zIndex: 1000,
            themeSource: { mode: 'deck', overrides: null },
            positionPreset: 'custom',
            startCol: 4,
            startRow: 5,
            width: 22,
            height: 10,
            showPosition: false,
          },
        },
      },
    })
    const infoData = infoOff.submit()
    assert.equal(infoData.infographicConfig.start_col, 4, `OFF (${String(offFlag)}) InfographicForm keeps draft startCol 4`)
    assert.equal(infoData.infographicConfig.start_row, 5, `OFF (${String(offFlag)}) InfographicForm keeps draft startRow 5`)
    assert.equal(infoData.infographicConfig.width, 22, `OFF (${String(offFlag)}) InfographicForm keeps draft width 22`)
    assert.equal(infoData.infographicConfig.height, 10, `OFF (${String(offFlag)}) InfographicForm keeps draft height 10`)

    // 2b. OFF Repro B: ImageForm, ShapeForm, IconLabelForm, TextBoxForm, MetricsForm keep geometryEdited draft bounds
    //     when prior geometryContext omitted slideIndex and live elementContext includes slideIndex:0
    const imgOff = createFormHarness({
      file: 'components/generation-panel/forms/image-form.tsx',
      component: 'ImageForm',
      manualFlag: offFlag,
      studio: true,
      initialProps: {
        elementContext: ctxWithSlide,
        targetElementId: 'el-1',
        initialDraft: {
          imageGeometry: {
            startCol: 5, startRow: 6, width: 18, height: 8,
            selectedAspectRatio: 'custom', selectedPositionPreset: null,
            geometryEdited: true, geometryContext: ctxNoSlide,
            showStyle: false, showPosition: false, showPadding: false,
          },
        },
      },
    })
    const imgOffData = imgOff.submit()
    assert.deepEqual(
      [imgOffData.imageConfig.start_col, imgOffData.imageConfig.start_row, imgOffData.imageConfig.width, imgOffData.imageConfig.height],
      [5, 6, 18, 8],
      `OFF (${String(offFlag)}) ImageForm keeps geometryEdited draft bounds`,
    )

    const shapeOff = createFormHarness({
      file: 'components/generation-panel/forms/shape-form.tsx',
      component: 'ShapeForm',
      manualFlag: offFlag,
      studio: true,
      initialProps: {
        elementContext: ctxWithSlide,
        targetElementId: 'el-1',
        initialDraft: {
          shapeControls: {
            count: 1, shapeType: 'circle', sides: 6,
            fillColor: '#3B82F6', strokeColor: '#1E40AF', strokeWidth: 2,
            opacity: 1, rotation: 0, size: 'medium', targetBackground: 'light',
            advancedModified: true, explicitFields: ['position'], zIndex: 1000,
            themeSource: { mode: 'deck', overrides: null },
            x: 240, y: 300, widthPx: 1080, heightPx: 480,
            paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 },
            showStyling: false, showPosition: false, showPadding: false,
            geometryEdited: true, geometryContext: ctxNoSlide,
          },
        },
      },
    })
    const shapeOffData = shapeOff.submit()
    assert.deepEqual(
      [shapeOffData.shapeConfig.start_col, shapeOffData.shapeConfig.start_row, shapeOffData.shapeConfig.position_width, shapeOffData.shapeConfig.position_height],
      [5, 6, 18, 8],
      `OFF (${String(offFlag)}) ShapeForm keeps geometryEdited draft bounds`,
    )

    const iconOff = createFormHarness({
      file: 'components/generation-panel/forms/icon-label-form.tsx',
      component: 'IconLabelForm',
      manualFlag: offFlag,
      studio: true,
      initialProps: {
        elementContext: ctxWithSlide,
        targetElementId: 'el-1',
        initialDraft: {
          iconLabelControls: {
            count: 1, mode: 'icon', size: 'medium', style: 'circle', font: 'poppins',
            color: null, strokeWidth: 2, operation: 'generate', targetBackground: 'light',
            excludeIconsInput: '', advancedModified: true, explicitFields: ['position'],
            zIndex: 1000, showPosition: false, showPadding: false,
            positionConfig: { start_col: 5, start_row: 6, position_width: 18, position_height: 8, auto_position: false },
            paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 },
            themeSource: { mode: 'deck', overrides: null },
            geometryEdited: true, geometryContext: ctxNoSlide,
          },
        },
      },
    })
    const iconOffData = iconOff.submit()
    assert.deepEqual(
      [iconOffData.positionConfig.start_col, iconOffData.positionConfig.start_row, iconOffData.positionConfig.position_width, iconOffData.positionConfig.position_height],
      [5, 6, 18, 8],
      `OFF (${String(offFlag)}) IconLabelForm keeps geometryEdited draft bounds`,
    )

    const tbOff = createFormHarness({
      file: 'components/generation-panel/forms/text-box-form.tsx',
      component: 'TextBoxForm',
      manualFlag: offFlag,
      studio: true,
      initialProps: {
        elementContext: ctxWithSlide,
        targetElementId: 'el-1',
        initialDraft: {
          textBoxControls: {
            targetValue: '__body_text_auto__', roleContext: null, structure: 'auto',
            count: 1, countAuto: true, layoutChoice: 'auto', gridCols: 2,
            multiBoxColorMode: 'SAME', textboxOverrides: {}, geometryMode: 'AUTO',
            manualGeometryOverrides: {}, zIndex: 1000, positionModified: true,
            paddingModified: false, paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 },
            positionConfig: { start_col: 5, start_row: 6, position_width: 18, position_height: 8, auto_position: false },
            geometryEdited: true, geometryContext: ctxNoSlide,
            sections: { instances: false, boxDesign: false, heading: false, content: false, positioning: false, padding: false },
          },
        },
      },
    })
    const tbOffData = tbOff.submit()
    assert.deepEqual(
      [tbOffData.positionConfig.start_col, tbOffData.positionConfig.start_row, tbOffData.positionConfig.position_width, tbOffData.positionConfig.position_height],
      [5, 6, 18, 8],
      `OFF (${String(offFlag)}) TextBoxForm keeps geometryEdited draft bounds`,
    )

    const metricsOff = createFormHarness({
      file: 'components/generation-panel/forms/metrics-form.tsx',
      component: 'MetricsForm',
      manualFlag: offFlag,
      studio: true,
      initialProps: {
        elementContext: ctxWithSlide,
        targetElementId: 'el-1',
        initialDraft: {
          metricsControls: {
            count: 1, countAuto: true, layoutChoice: 'auto', multiBoxColorMode: 'SAME',
            visualOverrides: {}, fitMode: 'AUTO', manualOverrides: {},
            positionModified: true, geometryEdited: true, geometryContext: ctxNoSlide,
            paddingModified: false, zIndex: 1000,
            positionConfig: { start_col: 5, start_row: 6, position_width: 18, position_height: 8, auto_position: false },
            paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 },
            sections: { instances: false, cardDesign: false, value: false, label: false, description: false, spacing: false, positioning: false, padding: false },
          },
        },
      },
    })
    const metricsOffData = metricsOff.submit()
    assert.deepEqual(
      [metricsOffData.positionConfig.start_col, metricsOffData.positionConfig.start_row, metricsOffData.positionConfig.position_width, metricsOffData.positionConfig.position_height],
      [5, 6, 18, 8],
      `OFF (${String(offFlag)}) MetricsForm keeps geometryEdited draft bounds`,
    )
  }

  // 2c. ON Repro C: ImageForm first mount with elementContext.slideIndex:1 keeps initialDraft explicitFields ('position' & 'aspectRatio')
  const imgOn = createFormHarness({
    file: 'components/generation-panel/forms/image-form.tsx',
    component: 'ImageForm',
    manualFlag: 'true',
    studio: true,
    initialProps: {
      elementContext: { elementId: 'img-1', slideIndex: 1, startCol: 2, startRow: 4, width: 12, height: 9 },
      targetElementId: 'img-1',
      initialDraft: {
        formData: {
          componentType: 'IMAGE',
          prompt: 'Hero',
          count: 1,
          layout: 'horizontal',
          advancedModified: true,
          useDeckTheme: true,
          imageConfig: { aspect_ratio: '16:9', auto_position: false },
        },
      },
    },
  })
  const imgOnFirst = imgOn.submit()
  assert.equal(imgOnFirst.imageConfig.auto_position, false, 'ON ImageForm first mount keeps explicit position override')
  assert.ok(imgOnFirst.imageConfig.aspect_ratio, 'ON ImageForm first mount keeps explicit aspect_ratio override')
  // Switching slide with same elementId DOES clear explicit position/aspectRatio overrides
  imgOn.render({
    elementContext: { elementId: 'img-1', slideIndex: 2, startCol: 3, startRow: 5, width: 10, height: 6 },
    targetElementId: 'img-1',
  })
  const imgOnSwitched = imgOn.submit()
  assert.equal(imgOnSwitched.imageConfig.auto_position, undefined, 'ON ImageForm clears position override on real slide change')
  assert.equal(imgOnSwitched.imageConfig.aspect_ratio, undefined, 'ON ImageForm clears aspect_ratio override on real slide change')
})

await check('Defect 3 regression: ChartForm ON preserves saved Manual positionConfig on first mount with numeric slideIndex, and resets on real target/slide switch', async () => {
  const savedManualPos = { start_col: 6, start_row: 5, position_width: 18, position_height: 9, auto_position: false }
  const chartForm = createFormHarness({
    file: 'components/generation-panel/forms/chart-form.tsx',
    component: 'ChartForm',
    manualFlag: 'true',
    studio: true,
    initialProps: {
      elementContext: { elementId: 'chart-1', slideIndex: 0, startCol: 2, startRow: 4, width: 14, height: 10 },
      initialDraft: {
        formData: {
          componentType: 'CHART',
          prompt: 'Revenue growth',
          count: 1,
          layout: 'horizontal',
          advancedModified: true,
          useDeckTheme: true,
          chartConfig: {
            chart_type: 'bar_vertical',
            requested_data_source_mode: 'illustrative',
            include_insights: false,
            series_names: [],
            placeholder_mode: false,
            data: null,
          },
          positionConfig: savedManualPos,
        },
      },
    },
  })
  const firstSubmit = chartForm.submit()
  assert.deepEqual(clone(firstSubmit.positionConfig), savedManualPos, 'ChartForm ON keeps saved Manual positionConfig on first mount with slideIndex:0')
  const genChart = createGenerationHarness({
    manualFlag: 'true',
    type: 'CHART',
    blankBounds: { elementId: 'chart-1', slideIndex: 0, startCol: 2, startRow: 4, width: 14, height: 10 },
  })
  const chartRes = await genChart.handleGenerate(firstSubmit)
  assert.equal(chartRes.status, 'inserted')
  assert.deepEqual(await genChart.reloadElementGeometry(chartRes.elementIds[0]), { startCol: 6, startRow: 5, width: 18, height: 9 })

  // Switching to a different target (elementId OR slideIndex) resets to live Auto bounds
  chartForm.render({
    elementContext: { elementId: 'chart-2', slideIndex: 0, startCol: 3, startRow: 5, width: 12, height: 8 },
  })
  assert.deepEqual(clone(chartForm.submit().positionConfig), {
    start_col: 3, start_row: 5, position_width: 12, position_height: 8, auto_position: true,
  }, 'ChartForm resets to live Auto bounds when switching to chart-2')
})

await check('Defect 4 regression: stale uiManualGeometry.targetElementId fails closed when activeTargetElementId is null (0 requests, 0 Layout commands)', async () => {
  const genNoTarget = createGenerationHarness({
    manualFlag: 'true',
    type: 'SHAPE',
    mode: 'generate',
    blankBounds: null,
    refineContext: null,
  })
  const staleRes = await genNoTarget.handleGenerate({
    componentType: 'SHAPE',
    prompt: 'Stale target shape',
    count: 1,
    layout: 'horizontal',
    advancedModified: true,
    useDeckTheme: false,
    shapeConfig: { shape_type: 'circle', prompt: null, x: 60, y: 180, width_px: 600, height_px: 360, start_col: 2, start_row: 4, position_width: 10, position_height: 6 },
    uiManualPosition: { start_col: 2, start_row: 4, position_width: 10, position_height: 6, auto_position: false },
    uiManualGeometry: {
      targetElementId: 'shape-A',
      targetSlideIndex: 1,
      openingPosition: { start_col: 2, start_row: 4, position_width: 6, position_height: 6, auto_position: false },
      editedFields: ['position_width'],
      aspectRatioPreset: null,
    },
  })
  assert.equal(staleRes.status, 'failed', 'stale targetElementId with null active target must fail closed')
  assert.match(genNoTarget.panel.error, /selected element changed/i)
  assert.equal(genNoTarget.requests.length, 0, 'zero network requests when active target is null')
  assert.equal(genNoTarget.commands.length, 0, 'zero Layout commands when active target is null')
  assert.equal(genNoTarget.getSessionCalls(), 0, 'zero session calls when active target is null')
})

// ===========================================================================
// 14. CA2-2547 §B — Captioned infographic typed height = picture's own height
//     with caption directly below (Edit & Variation), overflow rejected pre-request,
//     ONLY position presets reserve caption inside combined area, width-only unchanged, OFF parity
// ===========================================================================
await check('CA2-2547 §B: typed Height (10.6, 11, 12, 13) is picture height with caption below on Edit & Variation, overflow rejected pre-request, position preset reserves caption inside combined area, width-only & OFF parity preserved', async () => {
  const savedArea = { grid_row: '4/15.2', grid_column: '2/18', start_col: 2, start_row: 4, width: 16, height: 11.2 }
  const savedImg = { grid_row: '4/14', grid_column: '2/18', start_col: 2, start_row: 4, width: 16, height: 10 }
  const savedCap = { grid_row: '14.2/15.2', grid_column: '2/18', start_col: 2, start_row: 14.2, width: 16, height: 1 }
  const captionHtml = '<div data-infographic-caption-row><div data-caption-label data-stage-index="1">Plan</div><div data-caption-label data-stage-index="2">Build</div></div>'
  const baseSummary = {
    version: 1,
    status: 'applied',
    labels: ['Plan', 'Build'],
    label_source: 'colon_list',
    segment_count: 2,
    layout: 'equal',
    layout_basis: 'equal_columns_no_segment_geometry',
    area: savedArea,
    image_position: savedImg,
    caption_position: savedCap,
    component_type: 'TEXT_BOX',
  }
  const makeCaptionedCtx = (id, capId) => ({
    elementId: id,
    elementType: 'INFOGRAPHIC',
    slideIndex: 2,
    gridPosition: { start_col: 2, start_row: 4, position_width: 16, position_height: 10, auto_position: false },
    generationConfig: {
      captionElementId: capId,
      infographic: { mode: 'v1', caption_row: clone(baseSummary) },
    },
    existingElement: {
      element_id: id,
      component_type: 'INFOGRAPHIC',
      renderer_type: 'image',
      mode: 'v1',
      content: '<img src="https://offline.invalid/infographic-10.png">',
      generation_config: {
        captionElementId: capId,
        infographic: { mode: 'v1', caption_row: clone(baseSummary) },
      },
    },
    research: { store_name: null, session_id: null },
  })
  const makeVariationResolver = (overrideShrink = 0) => body => {
    const req = body.infographic_config
    const reqCol = req.start_col
    const reqRow = req.start_row
    const reqW = req.width
    const reqH = req.height
    const imgH = Number((reqH - 1.2 - overrideShrink).toFixed(1))
    const capStart = Number((reqRow + imgH + 0.2).toFixed(1))
    const areaBox = { start_col: reqCol, start_row: reqRow, width: reqW, height: reqH, grid_row: `${reqRow}/${Number((reqRow + reqH).toFixed(1))}`, grid_column: `${reqCol}/${Number((reqCol + reqW).toFixed(1))}` }
    const imgBox = { start_col: reqCol, start_row: reqRow, width: reqW, height: imgH, grid_row: `${reqRow}/${Number((reqRow + imgH).toFixed(1))}`, grid_column: `${reqCol}/${Number((reqCol + reqW).toFixed(1))}` }
    const capBox = { start_col: reqCol, start_row: capStart, width: reqW, height: 1, grid_row: `${capStart}/${Number((capStart + 1).toFixed(1))}`, grid_column: `${reqCol}/${Number((reqCol + reqW).toFixed(1))}` }
    return {
      success: true,
      elements: [{
        component_type: 'INFOGRAPHIC',
        mode: 'v1',
        image_url: 'https://offline.invalid/infographic-var.png',
        grid_position: areaBox,
        generation_config: { infographic: { mode: 'v1', caption_row: { ...baseSummary, area: areaBox, image_position: imgBox, caption_position: capBox } } },
        caption_row: { ...baseSummary, html: captionHtml, area: areaBox, image_position: imgBox, caption_position: capBox },
      }],
    }
  }

  // 14a. Typed heights 10.6, 11, 12, 13 on BOTH Edit AND Variation:
  //      picture gets EXACT typed height (NOT H - 1.2!), caption sits directly below it (row = 4 + H + 0.2, height = 1)!
  for (const typedH of [10.6, 11, 12, 13]) {
    const expectedCapRow = Number((4 + typedH + 0.2).toFixed(1))
    const expectedAreaH = Number((typedH + 1.2).toFixed(1))

    // Edit
    const genEdit = createGenerationHarness({
      manualFlag: 'true',
      captionFlag: 'true',
      type: 'INFOGRAPHIC',
      mode: 'refine',
      blankBounds: null,
      refineContext: makeCaptionedCtx(`info-e-${typedH}`, `cap-e-${typedH}`),
      extraLayoutElements: [
        { elementId: `cap-e-${typedH}`, componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
      ],
    })
    const editForm = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: { elementId: `info-e-${typedH}`, slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
        targetElementId: `info-e-${typedH}`,
        existingTarget: { elementId: `info-e-${typedH}`, rendererType: 'image', mode: 'v1', generationConfig: genEdit.panel.refineContext.generationConfig },
      },
    })
    findInputUnderLabel(editForm.getTree(), 'Height').props.onChange({ target: { value: String(typedH) } })
    const editRes = await genEdit.handleGenerate(editForm.submit())
    assert.equal(editRes.status, 'inserted', `Edit typed Height=${typedH}: inserted`)
    assert.deepEqual(genEdit.requests[0].body.position_config, {
      start_col: 2, start_row: 4, position_width: 16, position_height: typedH, auto_position: false,
    }, `Edit typed Height=${typedH}: request picture height equals exact ${typedH}`)
    assert.deepEqual(
      await genEdit.reloadElementGeometry(editRes.elementIds[0]),
      { startCol: 2, startRow: 4, width: 16, height: typedH },
      `Edit typed Height=${typedH}: inserted picture height equals exact ${typedH} (never shrunk!)`,
    )
    assert.deepEqual(
      await genEdit.reloadElementGeometry(`cap-e-${typedH}`),
      { startCol: 2, startRow: expectedCapRow, width: 16, height: 1 },
      `Edit typed Height=${typedH}: linked caption sits directly below at row ${expectedCapRow} with height 1`,
    )

    // Variation (normal Text Labs response AND aspect-shrunk response both preserve exact typed picture height!)
    for (const shrink of [0, 0.8]) {
      const genVar = createGenerationHarness({
        manualFlag: 'true',
        captionFlag: 'true',
        type: 'INFOGRAPHIC',
        mode: 'refine',
        blankBounds: null,
        refineContext: makeCaptionedCtx(`info-v-${typedH}-${shrink}`, `cap-v-${typedH}-${shrink}`),
        extraLayoutElements: [
          { elementId: `cap-v-${typedH}-${shrink}`, componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
        ],
        responseResolver: makeVariationResolver(shrink),
      })
      const varForm = createFormHarness({
        file: 'components/generation-panel/forms/infographic-form.tsx',
        component: 'InfographicForm',
        manualFlag: 'true',
        initialProps: {
          panelMode: 'refine',
          elementContext: { elementId: `info-v-${typedH}-${shrink}`, slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
          targetElementId: `info-v-${typedH}-${shrink}`,
          existingTarget: { elementId: `info-v-${typedH}-${shrink}`, rendererType: 'image', mode: 'v1', generationConfig: genVar.panel.refineContext.generationConfig },
        },
      })
      varForm.getMandatory().find(c => c.fieldLabel === 'Infographic operation').onChange('variation')
      varForm.render()
      findInputUnderLabel(varForm.getTree(), 'Height').props.onChange({ target: { value: String(typedH) } })
      const varRes = await genVar.handleGenerate(varForm.submit())
      assert.equal(varRes.status, 'inserted', `Variation typed Height=${typedH} (shrink=${shrink}): inserted`)
      assert.deepEqual(genVar.requests[0].body.position_config, {
        start_col: 2, start_row: 4, position_width: 16, position_height: expectedAreaH, auto_position: false,
      }, `Variation typed Height=${typedH}: requests combined area ${expectedAreaH} (${typedH} + 1.2)`)
      assert.deepEqual(
        await genVar.reloadElementGeometry(varRes.elementIds[0]),
        { startCol: 2, startRow: 4, width: 16, height: typedH },
        `Variation typed Height=${typedH} (shrink=${shrink}): inserted picture height equals exact ${typedH}`,
      )
      assert.deepEqual(
        await genVar.reloadElementGeometry(varRes.elementIds[1]),
        { startCol: 2, startRow: expectedCapRow, width: 16, height: 1 },
        `Variation typed Height=${typedH} (shrink=${shrink}): caption sits directly below at row ${expectedCapRow} with height 1`,
      )

      // Follow-up Variation #2 with NO edits keeps exact typed height (never shrinks!)
      if (shrink === 0 && typedH === 10.6) {
        genVar.renderHook()
        const nextId = varRes.elementIds[0]
        const nextForm = createFormHarness({
          file: 'components/generation-panel/forms/infographic-form.tsx',
          component: 'InfographicForm',
          manualFlag: 'true',
          initialProps: {
            panelMode: 'refine',
            elementContext: { elementId: nextId, slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10.6 },
            targetElementId: nextId,
            existingTarget: { elementId: nextId, rendererType: 'image', mode: 'v1', generationConfig: genVar.panel.refineContext.generationConfig },
          },
        })
        nextForm.getMandatory().find(c => c.fieldLabel === 'Infographic operation').onChange('variation')
        nextForm.render()
        const nextRes = await genVar.handleGenerate(nextForm.submit())
        assert.equal(nextRes.status, 'inserted')
        assert.deepEqual(
          await genVar.reloadElementGeometry(nextRes.elementIds[0]),
          { startCol: 2, startRow: 4, width: 16, height: 10.6 },
          'follow-up variation after typed 10.6 keeps exact 10.6 (zero drift)',
        )
      }
    }
  }

  // 14b. Overflow pre-request rejection on BOTH Edit AND Variation (0 requests, 0 session calls, 0 mutating Layout commands!)
  for (const op of ['edit', 'variation']) {
    for (const [label, applyEdits] of [
      ['row 4 + typed Height 14 + caption 1.2 = 19.2 > 19', h => {
        findInputUnderLabel(h.getTree(), 'Height').props.onChange({ target: { value: '14' } })
      }],
      ['Row 16 + typed Height 2.4 + caption 1.2 = 19.6 > 19 (picture alone fits at 18.4, caption overflows)', h => {
        findInputUnderLabel(h.getTree(), 'Row').props.onChange({ target: { value: '16' } })
        findInputUnderLabel(h.getTree(), 'Height').props.onChange({ target: { value: '2.4' } })
      }],
    ]) {
      const genOvf = createGenerationHarness({
        manualFlag: 'true',
        captionFlag: 'true',
        type: 'INFOGRAPHIC',
        mode: 'refine',
        blankBounds: null,
        refineContext: makeCaptionedCtx(`info-ovf-${op}`, `cap-ovf-${op}`),
        extraLayoutElements: [
          { elementId: `cap-ovf-${op}`, componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
        ],
      })
      const ovfForm = createFormHarness({
        file: 'components/generation-panel/forms/infographic-form.tsx',
        component: 'InfographicForm',
        manualFlag: 'true',
        initialProps: {
          panelMode: 'refine',
          elementContext: { elementId: `info-ovf-${op}`, slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
          targetElementId: `info-ovf-${op}`,
          existingTarget: { elementId: `info-ovf-${op}`, rendererType: 'image', mode: 'v1', generationConfig: genOvf.panel.refineContext.generationConfig },
        },
      })
      if (op === 'variation') {
        ovfForm.getMandatory().find(c => c.fieldLabel === 'Infographic operation').onChange('variation')
        ovfForm.render()
      }
      applyEdits(ovfForm)
      const res = await genOvf.handleGenerate(ovfForm.submit())
      assert.equal(res.status, 'failed', `${op} ${label}: must fail pre-request`)
      assert.match(genOvf.panel.error, /do not fit inside the slide grid/i, `${op} ${label}: uses existing impossible-fit message`)
      assert.equal(genOvf.requests.length, 0, `${op} ${label}: 0 Text Labs requests`)
      assert.equal(genOvf.getSessionCalls(), 0, `${op} ${label}: 0 session calls`)
      assert.equal(
        genOvf.commands.filter(c => ['insertImage', 'insertTextBox', 'deleteElement', 'resizeTextBox'].includes(c.action)).length,
        0,
        `${op} ${label}: 0 mutating Layout commands`,
      )
      assert.deepEqual(await genOvf.reloadElementGeometry(`info-ovf-${op}`), { startCol: 2, startRow: 4, width: 16, height: 10 })
      assert.deepEqual(await genOvf.reloadElementGeometry(`cap-ovf-${op}`), { startCol: 2, startRow: 14.2, width: 16, height: 1 })
    }
  }

  // 14c. Position presets (Full, Left Half, Bottom Left) STILL reserve caption INSIDE preset combined area!
  //      And typing a custom height AFTER clicking a preset switches to typed picture height!
  for (const [presetLabel, expectedArea, expectedImg, expectedCap] of [
    ['Full', { start_col: 2, start_row: 4, position_width: 30, position_height: 14 }, { startCol: 2, startRow: 4, width: 30, height: 12.8 }, { startCol: 2, startRow: 17, width: 30, height: 1 }],
    ['Left Half', { start_col: 2, start_row: 4, position_width: 15, position_height: 14 }, { startCol: 2, startRow: 4, width: 15, height: 12.8 }, { startCol: 2, startRow: 17, width: 15, height: 1 }],
    ['Bottom Left', { start_col: 2, start_row: 11, position_width: 15, position_height: 7 }, { startCol: 2, startRow: 11, width: 15, height: 5.8 }, { startCol: 2, startRow: 17, width: 15, height: 1 }],
  ]) {
    for (const op of ['edit', 'variation']) {
      const genPreset = createGenerationHarness({
        manualFlag: 'true',
        captionFlag: 'true',
        type: 'INFOGRAPHIC',
        mode: 'refine',
        blankBounds: null,
        refineContext: makeCaptionedCtx(`info-pre-${presetLabel}-${op}`, `cap-pre-${presetLabel}-${op}`),
        extraLayoutElements: [
          { elementId: `cap-pre-${presetLabel}-${op}`, componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
        ],
        responseResolver: op === 'variation' ? makeVariationResolver(0) : null,
      })
      const presetForm = createFormHarness({
        file: 'components/generation-panel/forms/infographic-form.tsx',
        component: 'InfographicForm',
        manualFlag: 'true',
        initialProps: {
          panelMode: 'refine',
          elementContext: { elementId: `info-pre-${presetLabel}-${op}`, slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
          targetElementId: `info-pre-${presetLabel}-${op}`,
          existingTarget: { elementId: `info-pre-${presetLabel}-${op}`, rendererType: 'image', mode: 'v1', generationConfig: genPreset.panel.refineContext.generationConfig },
        },
      })
      if (op === 'variation') {
        presetForm.getMandatory().find(c => c.fieldLabel === 'Infographic operation').onChange('variation')
        presetForm.render()
      }
      findButton(presetForm.getTree(), presetLabel).props.onClick()
      const pRes = await genPreset.handleGenerate(presetForm.submit())
      assert.equal(pRes.status, 'inserted', `${op} preset "${presetLabel}": inserted inside slide`)
      if (op === 'variation') {
        assert.deepEqual(genPreset.requests[0].body.position_config, { ...expectedArea, auto_position: false }, `variation preset "${presetLabel}": requests combined preset area`)
        assert.deepEqual(await genPreset.reloadElementGeometry(pRes.elementIds[0]), expectedImg, `variation preset "${presetLabel}": caption reserved inside`)
        assert.deepEqual(await genPreset.reloadElementGeometry(pRes.elementIds[1]), expectedCap, `variation preset "${presetLabel}": caption inside bottom of preset`)
      } else {
        assert.deepEqual(await genPreset.reloadElementGeometry(pRes.elementIds[0]), expectedImg, `edit preset "${presetLabel}": caption reserved inside`)
        assert.deepEqual(await genPreset.reloadElementGeometry(`cap-pre-${presetLabel}-${op}`), expectedCap, `edit preset "${presetLabel}": caption moved inside bottom of preset`)
      }
    }
  }

  // Clicking Full preset THEN typing custom Height = 10.6 -> typed picture height 10.6 wins!
  {
    const genPresetThenType = createGenerationHarness({
      manualFlag: 'true',
      captionFlag: 'true',
      type: 'INFOGRAPHIC',
      mode: 'refine',
      blankBounds: null,
      refineContext: makeCaptionedCtx('info-pre-override', 'cap-pre-override'),
      extraLayoutElements: [
        { elementId: 'cap-pre-override', componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
      ],
    })
    const f = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: { elementId: 'info-pre-override', slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
        targetElementId: 'info-pre-override',
        existingTarget: { elementId: 'info-pre-override', rendererType: 'image', mode: 'v1', generationConfig: genPresetThenType.panel.refineContext.generationConfig },
      },
    })
    findButton(f.getTree(), 'Full').props.onClick()
    f.render()
    findInputUnderLabel(f.getTree(), 'Height').props.onChange({ target: { value: '10.6' } })
    const r = await genPresetThenType.handleGenerate(f.submit())
    assert.equal(r.status, 'inserted')
    assert.deepEqual(await genPresetThenType.reloadElementGeometry(r.elementIds[0]), { startCol: 2, startRow: 4, width: 30, height: 10.6 })
    assert.deepEqual(await genPresetThenType.reloadElementGeometry('cap-pre-override'), { startCol: 2, startRow: 14.8, width: 30, height: 1 })
  }

  // Clicking Full preset THEN changing ONLY Width = 24 (without typing Height) keeps Full's combined height 14!
  {
    const genPresetThenWidth = createGenerationHarness({
      manualFlag: 'true',
      captionFlag: 'true',
      type: 'INFOGRAPHIC',
      mode: 'refine',
      blankBounds: null,
      refineContext: makeCaptionedCtx('info-pre-width', 'cap-pre-width'),
      extraLayoutElements: [
        { elementId: 'cap-pre-width', componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
      ],
    })
    const f = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: { elementId: 'info-pre-width', slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
        targetElementId: 'info-pre-width',
        existingTarget: { elementId: 'info-pre-width', rendererType: 'image', mode: 'v1', generationConfig: genPresetThenWidth.panel.refineContext.generationConfig },
      },
    })
    findButton(f.getTree(), 'Full').props.onClick()
    f.render()
    findInputUnderLabel(f.getTree(), 'Width').props.onChange({ target: { value: '24' } })
    const r = await genPresetThenWidth.handleGenerate(f.submit())
    assert.equal(r.status, 'inserted', 'Full preset + Width-only edit keeps preset combined area height 14 without overflowing')
    assert.deepEqual(await genPresetThenWidth.reloadElementGeometry(r.elementIds[0]), { startCol: 2, startRow: 4, width: 24, height: 12.8 })
    assert.deepEqual(await genPresetThenWidth.reloadElementGeometry('cap-pre-width'), { startCol: 2, startRow: 17, width: 24, height: 1 })
  }

  // 14d. Width-only edit stays right as it is (keeps picture height 10 & caption at 14.2)!
  {
    const genW = createGenerationHarness({
      manualFlag: 'true',
      captionFlag: 'true',
      type: 'INFOGRAPHIC',
      mode: 'refine',
      blankBounds: null,
      refineContext: makeCaptionedCtx('info-w-only', 'cap-w-only'),
      extraLayoutElements: [
        { elementId: 'cap-w-only', componentType: 'TEXT_BOX', gridRow: '14.2/15.2', gridColumn: '2/18', zIndex: 1001 },
      ],
    })
    const f = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: 'true',
      initialProps: {
        panelMode: 'refine',
        elementContext: { elementId: 'info-w-only', slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
        targetElementId: 'info-w-only',
        existingTarget: { elementId: 'info-w-only', rendererType: 'image', mode: 'v1', generationConfig: genW.panel.refineContext.generationConfig },
      },
    })
    findInputUnderLabel(f.getTree(), 'Width').props.onChange({ target: { value: '22' } })
    const r = await genW.handleGenerate(f.submit())
    assert.equal(r.status, 'inserted')
    assert.deepEqual(await genW.reloadElementGeometry(r.elementIds[0]), { startCol: 2, startRow: 4, width: 22, height: 10 })
    assert.deepEqual(await genW.reloadElementGeometry('cap-w-only'), { startCol: 2, startRow: 14.2, width: 22, height: 1 })
  }

  // 14e. CA2-2427 OFF parity: with switch OFF, typing Height or clicking preset omits uiManualPosition & uiManualGeometry
  for (const offFlag of [undefined, 'false']) {
    const fOff = createFormHarness({
      file: 'components/generation-panel/forms/infographic-form.tsx',
      component: 'InfographicForm',
      manualFlag: offFlag,
      initialProps: {
        panelMode: 'refine',
        elementContext: { elementId: 'info-off', slideIndex: 2, startCol: 2, startRow: 4, width: 16, height: 10 },
        targetElementId: 'info-off',
      },
    })
    findButton(fOff.getTree(), 'Full').props.onClick()
    fOff.render()
    findInputUnderLabel(fOff.getTree(), 'Height').props.onChange({ target: { value: '10.6' } })
    const offSub = fOff.submit()
    assert.equal(offSub.uiManualPosition, undefined, `OFF (${String(offFlag)}): omits uiManualPosition`)
    assert.equal(offSub.uiManualGeometry, undefined, `OFF (${String(offFlag)}): omits uiManualGeometry`)
  }
})

// ===========================================================================
// 14. Exact-once strip helpers recover base byte-for-byte & fail closed on drift
// ===========================================================================
await check('strip helpers recover 3b037fa0 byte-for-byte (clean GIT_* env) and fail closed on drift/duplication', async () => {
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')
  const { stripStopCapability057Later, STOP_CAPABILITY_057_BASE_COMMIT } = await import('./studio-057-stop-capability-strip.mjs')
  const { stripCloseDeck058Later } = await import('./studio-058-delete-deck-strip.mjs')
  assert.equal(stripManualGeometry111R2Later.stripFirst, true, 'stripManualGeometry111R2Later has stripFirst=true')
  const peelJoined = (rel, src) => {
    let out = src
    if (rel === 'app/builder/page.tsx') {
      out = stripStopCapability057Later(rel, stripRealLimit051Later(rel, out))
    } else if (rel === 'scripts/studio-later-changes.mjs' || rel === 'scripts/studio-app-text-strip.mjs') {
      out = stripCloseDeck058Later(rel, stripRealLimit051Later(rel, out))
    }
    return out
  }
  for (const rel of MANUAL_GEOMETRY_111_R2_FILES.filter(f => !f.startsWith('scripts/'))) {
    const head = fs.readFileSync(path.join(root, rel), 'utf8')
    const base = execFileSync('/opt/homebrew/bin/git', ['show', `${MANUAL_GEOMETRY_111_R2_BASE_COMMIT}:${rel}`], {
      cwd: root,
      env: cleanEnv,
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    })
    assert.notEqual(head, base, `${rel} is modified vs ${MANUAL_GEOMETRY_111_R2_BASE_COMMIT.slice(0, 8)}`)
    const restored = stripManualGeometry111R2(rel, head)
    if (rel === 'app/builder/page.tsx') {
      const pre057Base = execFileSync('/opt/homebrew/bin/git', ['show', `${STOP_CAPABILITY_057_BASE_COMMIT}:${rel}`], {
        cwd: root,
        env: cleanEnv,
        encoding: 'utf8',
        maxBuffer: 1 << 26,
      })
      assert.equal(peelJoined(rel, restored), pre057Base, `${rel}: stripManualGeometry111R2 + 051 + 057 restores ${STOP_CAPABILITY_057_BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    }
    assert.equal(stripManualGeometry111R2Later(rel, base), base, `${rel}: stripManualGeometry111R2Later is idempotent on base`)
    assert.throws(() => stripManualGeometry111R2(rel, base), /expected exact 1 match/, `${rel}: strict strip fails closed on missing hunk`)
    for (const [after, , label] of MANUAL_GEOMETRY_111_R2_PAIRS[rel]) {
      assert.throws(
        () => stripManualGeometry111R2(rel, head.replace(after, after + after)),
        /expected exact 1 match/,
        `${rel} (${label}): duplicate hunk fails closed`,
      )
    }
  }

  // Hook strip helper reverses all 111 + 111-r2 hunks cleanly and fails closed on drift
  const hookHead = fs.readFileSync(path.join(root, 'hooks/use-textlabs-generation.ts'), 'utf8')
  const hookPre111 = undo111ManualGeometryHook(hookHead)
  assert.equal(hookPre111.includes('uiManualPosition'), false, 'undo111ManualGeometryHook removes all uiManualPosition references')
  assert.equal(hookPre111.includes('uiManualGeometry'), false, 'undo111ManualGeometryHook removes all uiManualGeometry references')
  assert.equal(hookPre111.includes('@/lib/manual-geometry'), false, 'undo111ManualGeometryHook removes manual-geometry import')
  assert.throws(() => undo111ManualGeometryHook(hookPre111), /drift on hunk/, 'undo111ManualGeometryHook fails closed on missing hunks')
  const [firstLabel, firstAfter] = MANUAL_GEOMETRY_111_HOOK_HUNKS[0]
  assert.throws(
    () => undo111ManualGeometryHook(hookHead.replace(firstAfter, `${firstAfter}\n${firstAfter}`)),
    /drift on hunk/,
    `undo111ManualGeometryHook (${firstLabel}) fails closed on duplicate hunk`,
  )
})

assert.equal(blockedSockets, 0, 'zero external sockets attempted')
console.log(`manualGeometry: ${checks} checks passed (0 external sockets)`)
