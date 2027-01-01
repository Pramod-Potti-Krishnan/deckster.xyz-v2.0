// Offline Piece 116 (E02-7 E02-8 E02-15) manual elements proof; no network, no keys, no browser.
// Proves NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED (strict === 'true', default off):
//   1. Switch strictness & 100% baseline parity when missing or any non-'true' spelling (runtime + DefinePlugin inlining).
//   2. singleElementDraft: IconLabelForm, ShapeForm, TableForm hide Count and force count: 1 in fresh, restored (legacy count: 3),
//      and submitted values (Studio + classic), while TextBoxForm and MetricsForm retain counts and Piece 111 uiManualPosition works intact.
//   3. singleElementDraft (ChartForm): hides Include Insights and forces include_insights: false on fresh, restored (include_insights: true),
//      and Refine (both refine & recreate, nested & flat Layout snapshots); zero overlapping insights inserted; saved slides with existing
//      insights or multiple elements open and stay untouched.
//   4. pictureTarget: ReplacePictureControl & lib/studio-replace-picture.ts use "Replace slide picture" throughout before submission,
//      explain inserted images use Refine across all target states, and preserve URL validation, alt validation, slide-id target binding,
//      eligibility, and hero-only compatibility.
//   5. Negative-control self-proof mutants caught.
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
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { Root } from './studio-chat-harness/mini-react.mjs'
import { execFileSync } from 'node:child_process'
import { MANUAL_ELEMENTS_116_HUNKS, MANUAL_ELEMENTS_116_STRIP_FILES, undo116ManualElements } from './studio-116-manual-elements-strip.mjs'
import { stripReplacePictureHeroOnly } from './studio-replace-picture-hero-only-strip.mjs'

for (const name of Object.keys(process.env)) {
  if (/KEY|TOKEN|SECRET|CREDENTIAL|PASSWORD/i.test(name)) delete process.env[name]
}
let blockedSockets = 0
const denyNetwork = () => {
  blockedSockets += 1
  throw new Error('Offline manual-elements-116 harness forbids network')
}
net.connect = net.createConnection = net.Socket.prototype.connect = denyNetwork
http.request = http.get = https.request = https.get = denyNetwork
globalThis.fetch = denyNetwork

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const hostRequire = createRequire(path.join(root, 'package.json'))
const sourceCache = new Map()
const compileCache = new Map()
const clone = value => JSON.parse(JSON.stringify(value))

const FLAG = 'NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED'
const MANUAL_GEOM_FLAG = 'NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED'
const REPLACE_FLAG = 'NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE'
const HERO_ONLY_FLAG = 'NEXT_PUBLIC_STUDIO_REPLACE_PICTURE_HERO_ONLY'

const CHART_FORM = 'components/generation-panel/forms/chart-form.tsx'
const ICON_FORM = 'components/generation-panel/forms/icon-label-form.tsx'
const SHAPE_FORM = 'components/generation-panel/forms/shape-form.tsx'
const TABLE_FORM = 'components/generation-panel/forms/table-form.tsx'
const TEXT_FORM = 'components/generation-panel/forms/text-box-form.tsx'
const METRICS_FORM = 'components/generation-panel/forms/metrics-form.tsx'
const REPLACE_LIB = 'lib/studio-replace-picture.ts'
const REPLACE_CONTROL = 'components/builder/replace-picture/replace-picture-control.tsx'
const REPLACE_HOOK = 'hooks/use-studio-replace-picture.ts'

const OFF_SPELLINGS = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', 'on', ' true', 'true ']
const JARGON = /\b(Layout|Director|Elementor|stage|status|HTTP|route|endpoint|payload|JSON|stack|exception|undefined|null|code)\b|\b[45]\d\d\b(?! characters)|[A-Z]{3,}_[A-Z_]{3,}/

function readSource(relativePath) {
  if (!sourceCache.has(relativePath)) {
    sourceCache.set(relativePath, fs.readFileSync(path.join(root, relativePath), 'utf8'))
  }
  return sourceCache.get(relativePath)
}

function inlineEnvReads(source, envMap) {
  return source.replace(/process\.env\.([A-Z0-9_]+)/g, (match, key) => {
    if (!Object.prototype.hasOwnProperty.call(envMap, key)) return match
    const val = envMap[key]
    return val === undefined ? 'undefined' : JSON.stringify(val)
  })
}

function compileText(fileName, text) {
  const key = `${fileName}\0${text}`
  if (!compileCache.has(key)) {
    const result = ts.transpileModule(text, {
      fileName,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const errors = (result.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errors.length, 0, `${fileName} failed to compile`)
    compileCache.set(key, result.outputText)
  }
  return compileCache.get(key)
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

const depsEqual = (a, b) => Array.isArray(a) && Array.isArray(b)
  && a.length === b.length && a.every((v, i) => Object.is(v, b[i]))

// ---------------------------------------------------------------------------
// Real form harness (hooks + JSX tree + SSR markup over actual form sources)
// ---------------------------------------------------------------------------
function createFormHarness({
  file,
  component,
  simpleFlag,
  manualFlag,
  studio = true,
  defineInline = false,
  extraEnv = {},
  overrides = {},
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
      children,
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
  if (simpleFlag !== undefined) env[FLAG] = simpleFlag
  if (manualFlag !== undefined) env[MANUAL_GEOM_FLAG] = manualFlag

  const cache = new Map()
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const raw = overrides[rel] ?? readSource(rel)
    const source = defineInline ? inlineEnvReads(raw, { [FLAG]: simpleFlag, [MANUAL_GEOM_FLAG]: manualFlag }) : raw
    const runtimeEnv = defineInline ? { ...env, [FLAG]: undefined, [MANUAL_GEOM_FLAG]: undefined } : env
    vm.runInNewContext(
      compileText(rel, source),
      {
        module: mod,
        exports: mod.exports,
        React: HookReact,
        process: { env: runtimeEnv },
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
    prompt: 'Quarterly performance summary',
    showAdvanced: true,
    isGenerating: false,
    presentationId: 'deck-1',
    panelMode: 'generate',
    slotCatalog: {
      slots: [
        { slot_name: 'body', role: 'BODY_TEXT', kind: 'body', label: 'Body', supported: true },
        { slot_name: 'slide_title', role: 'SLIDE_TITLE', kind: 'structural', label: 'Title', supported: true },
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
    if (typeof node.type === 'function') return expand(node.type(node.props))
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

function renderFormStaticMarkup({
  file,
  component,
  simpleFlag,
  manualFlag,
  studio = true,
  defineInline = false,
  overrides = {},
  props = {},
}) {
  const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: studio ? 'true' : 'false' }
  if (simpleFlag !== undefined) env[FLAG] = simpleFlag
  if (manualFlag !== undefined) env[MANUAL_GEOM_FLAG] = manualFlag
  const cache = new Map()
  const Empty = () => null
  const LucideStub = new Proxy({}, { get: () => Empty })
  const CollapsibleSection = ({ title, children }) => React.createElement('section', { 'data-section': title }, React.createElement('h3', null, title), children)
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const raw = overrides[rel] ?? readSource(rel)
    const source = defineInline ? inlineEnvReads(raw, { [FLAG]: simpleFlag, [MANUAL_GEOM_FLAG]: manualFlag }) : raw
    const runtimeEnv = defineInline ? { ...env, [FLAG]: undefined, [MANUAL_GEOM_FLAG]: undefined } : env
    vm.runInNewContext(
      compileText(rel, source),
      {
        module: mod,
        exports: mod.exports,
        React,
        process: { env: runtimeEnv },
        console: { log() {}, warn() {}, error() {}, info() {} },
        require: spec => {
          if (spec === 'react') return React
          if (spec === 'react/jsx-runtime') return jsxRuntime
          if (spec === 'lucide-react') return LucideStub
          if (spec.endsWith('.css')) return {}
          if (spec === '../shared/collapsible-section') return { CollapsibleSection }
          if (spec === '../shared/theme-source-selector') return { ThemeSourceSelector: Empty }
          if (spec === '../shared/use-theme-source-state') {
            return {
              useThemeSourceState: () => ({
                themeSource: { mode: 'deck', overrides: null },
                updateThemeSource: () => {},
                useDeckTheme: true,
                themeOverrides: null,
              }),
            }
          }
          if (spec === '@/hooks/use-deck-theme-palette') {
            return { useDeckThemePalette: () => ({ tokens: [], cssVars: null, loading: false, error: null }) }
          }
          if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveTsFile(rel, spec))
          return hostRequire(spec)
        },
      },
      { filename: rel },
    )
    return mod.exports
  }
  const Comp = load(file)[component]
  return renderToStaticMarkup(React.createElement(Comp, {
    onSubmit: () => {},
    registerSubmit: () => {},
    isGenerating: false,
    presentationId: 'deck-1',
    prompt: 'Synthetic prompt',
    showAdvanced: true,
    registerMandatoryConfig: () => {},
    panelMode: 'generate',
    ...props,
  }))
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

function hasCountControl(tree) {
  return findNodes(tree, n =>
    (n.type === 'label' && /^(Count|Table count)$/.test(textOf(n).trim()))
    || (n.type === 'select' && /^(Count|Table count)$/.test(String(n.props?.['aria-label'] ?? '')))
    || (n.type === 'span' && /^(Count|Table count)$/.test(textOf(n).trim())),
  ).length > 0
}

function hasIncludeInsightsControl(tree) {
  return findNodes(tree, n =>
    n.props?.field === 'include_insights'
    || /include insights/i.test(String(n.props?.label ?? ''))
    || /include insights/i.test(String(n.props?.['data-toggle-row'] ?? '')),
  ).length > 0
}

// ---------------------------------------------------------------------------
// Real generation hook + offline Layout slide store harness
// ---------------------------------------------------------------------------
function createGenerationHarness({
  manualFlag,
  type = 'CHART',
  mode = 'generate',
  blankBounds = { startCol: 2, startRow: 4, width: 14, height: 9 },
  refineContext = null,
  initialSlideElements = [],
  responseFactory = null,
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
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_TEXTBOX_REQUEST_FIDELITY_ENABLED: 'true',
  }
  if (manualFlag !== undefined) env[MANUAL_GEOM_FLAG] = manualFlag

  const requests = []
  const commands = []
  const layoutElements = new Map()
  for (const el of initialSlideElements) layoutElements.set(el.elementId, clone(el))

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
  if (refineContext && !layoutElements.has(refineContext.elementId)) {
    const g = refineContext.gridPosition ?? { start_col: 2, start_row: 4, position_width: 14, position_height: 9 }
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
      compileText(relativePath, readSource(relativePath)),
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
          const rawBody = String(init.body)
          const body = JSON.parse(rawBody)
          requests.push({ url: urlStr, rawBody, body })
          if (responseFactory) return responseFactory(body)
          const comp = body.component_type
          const elements = comp === 'CHART'
            ? [
                {
                  component_type: 'CHART',
                  html: '<div data-chart="true">Chart</div>',
                  chart_type: body.chart_config?.chart_type ?? 'bar_vertical',
                  grid_position: { start_col: 2, start_row: 4, position_width: 14, position_height: 9 },
                },
                ...(body.chart_config?.include_insights === true
                  ? [{
                      component_type: 'TEXT_BOX',
                      html: '<div data-chart-insight="true">Generated insight</div>',
                      grid_position: { start_col: 2, start_row: 4, position_width: 14, position_height: 9 },
                    }]
                  : []),
              ]
            : [{
                component_type: comp,
                html: `<div>Synthetic ${comp}</div>`,
                grid_position: { start_col: 2, start_row: 4, position_width: 10, position_height: 6 },
              }]
          return {
            ok: true,
            status: 200,
            headers: { get: () => null },
            json: async () => ({ success: true, elements }),
          }
        },
        require: id => {
          if (id === 'react') return HookReact
          if (id.startsWith('@/') || id.startsWith('.')) return load(resolveTsFile(relativePath, id))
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
      return { success: true, slide_index: params.slideIndex, elements: Array.from(layoutElements.values()) }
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
    if (action === 'deleteElement') {
      layoutElements.delete(params.elementId)
      return { success: true, elementId: params.elementId }
    }
    if (['insertImage', 'insertTextBox', 'insertChart', 'insertDiagram', 'insertElement', 'upsertCitedElement', 'upsertSemanticElement'].includes(action)) {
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
  const hook = useTextLabsGeneration({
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
      rememberDraftForElement: () => {},
      openPanelForElement: () => {},
      resumePanelForElement: () => {},
      openPanelForRefine: () => {},
      completeBlankReplacement: () => {},
      changeElementType: () => {},
    },
    blankElements: {
      getElement: id => (blank && id === blank.elementId ? blank : undefined),
      updatePosition: () => {},
      updateGenerationMetadata: () => {},
      setStatus: (_id, status) => { if (blank) blank.status = status },
      removeElement: () => { if (blank) blank.status = 'removed' },
      addElement: () => {},
      trackElement: () => {},
    },
    textLabsSession: { ensureSession: async () => 'session-offline-116' },
    layoutServiceApis: {
      sendElementCommand,
      captureStudioElementGeneration: () => ({ isCurrent: () => true, sendElementCommand }),
    },
    getThemeSyncSnapshot: () => ({
      status: 'applied',
      requestId: 'theme-1',
      presentationId: 'deck-1',
      themeFingerprint: 'theme-a',
      error: null,
    }),
    ensureThemeReady: async () => ({
      ready: true,
      source: 'director',
      sync: { status: 'applied', requestId: 'theme-1', presentationId: 'deck-1', themeFingerprint: 'theme-a', error: null },
    }),
    toast: () => {},
  })
  while (pendingEffects.length) pendingEffects.shift()()

  return {
    handleGenerate: hook.handleGenerate,
    requests,
    commands,
    layoutElements,
    reloadElementGeometry: async elementId => {
      const resp = await sendElementCommand('getElementGeometry', { elementId })
      return clone(parseGetElementGeometryResponse(resp, elementId))
    },
  }
}

// ---------------------------------------------------------------------------
// Replace picture loader (real lib, control, hook in isolated vm)
// ---------------------------------------------------------------------------
const dialogStub = {
  Dialog: ({ open, children }) => React.createElement('div', { 'data-stub': 'dialog', 'data-open': String(Boolean(open)) }, children),
  DialogContent: ({ children, onEscapeKeyDown, onPointerDownOutside, onInteractOutside, ...rest }) => React.createElement('section', rest, children),
  DialogDescription: ({ children }) => React.createElement('p', { 'data-dialog-description': 'true' }, children),
  DialogFooter: ({ children, ...rest }) => React.createElement('footer', rest, children),
  DialogHeader: ({ children, ...rest }) => React.createElement('header', rest, children),
  DialogTitle: ({ children }) => React.createElement('h2', { 'data-dialog-title': 'true' }, children),
}

function loadReplaceModule(rel, { env = {}, defineInline = false, overrides = {}, stubs = {}, globals = null } = {}) {
  const cache = new Map()
  function load(file) {
    if (cache.has(file)) return cache.get(file).exports
    const mod = { exports: {} }
    cache.set(file, mod)
    const raw = overrides[file] ?? readSource(file)
    const source = defineInline ? inlineEnvReads(raw, { [FLAG]: env[FLAG], [REPLACE_FLAG]: env[REPLACE_FLAG], [HERO_ONLY_FLAG]: env[HERO_ONLY_FLAG] }) : raw
    const runtimeEnv = defineInline ? { ...env, [FLAG]: undefined } : env
    vm.runInNewContext(
      compileText(file, source),
      {
        module: mod,
        exports: mod.exports,
        React,
        process: { env: runtimeEnv },
        URL,
        Promise,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        console: { log() {}, warn() {}, error() {}, info() {} },
        window: globals?.window,
        require: spec => {
          if (spec in stubs) return stubs[spec]
          if (spec === 'react') return React
          if (spec === 'react/jsx-runtime') return jsxRuntime
          if (spec.endsWith('.css')) return {}
          if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveTsFile(file, spec))
          return hostRequire(spec)
        },
      },
      { filename: file },
    )
    return mod.exports
  }
  return load(rel)
}

function renderReplaceControlMarkup(env, props = {}, { defineInline = false, overrides = {} } = {}) {
  const { ReplacePictureControl } = loadReplaceModule(REPLACE_CONTROL, {
    env: { [REPLACE_FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', ...env },
    defineInline,
    overrides,
    stubs: { '@/components/ui/dialog': dialogStub },
  })
  return renderToStaticMarkup(React.createElement(ReplacePictureControl, {
    reason: null,
    slideNumber: 2,
    slideTitle: 'Executive Summary',
    pictureTarget: 'hero_slot',
    slideId: 'slide_00000002',
    onReplace: async () => ({ ok: true, hiddenCount: 0, words: 'Slide picture replaced.', note: null }),
    buttonClassName: 'btn',
    labelClassName: 'lbl',
    ...props,
  }))
}

const tick = () => new Promise(resolve => setImmediate(resolve))

let checks = 0
async function check(name, fn) {
  await fn()
  checks += 1
  console.log(`PASS ${checks}. ${name}`)
}

// ===========================================================================
// 1. Static architecture & switch strictness (runtime + DefinePlugin)
// ===========================================================================
await check('static wiring: literal env reads, import-free lib, control reads no env, untouched files stay untouched', () => {
  for (const rel of [CHART_FORM, ICON_FORM, SHAPE_FORM, TABLE_FORM, REPLACE_LIB]) {
    const src = readSource(rel)
    assert.equal(
      (src.match(new RegExp(`process\\.env\\.${FLAG}\\b`, 'g')) || []).length,
      1,
      `${rel} must read literal process.env.${FLAG} once`,
    )
  }
  assert.deepEqual(
    [...readSource(REPLACE_LIB).matchAll(/^import .*$/gm)].map(m => m[0]),
    [],
    'lib/studio-replace-picture.ts must remain import-free',
  )
  assert.doesNotMatch(readSource(REPLACE_CONTROL), /process\.env/, 'replace-picture-control.tsx must read no process.env directly')
  for (const untouched of [TEXT_FORM, METRICS_FORM, 'hooks/use-textlabs-generation.ts', 'lib/textlabs-client.ts']) {
    assert.doesNotMatch(readSource(untouched), new RegExp(FLAG), `${untouched} must not reference ${FLAG}`)
  }
})

// ===========================================================================
// 2. Switch OFF (missing + every non-'true' spelling) preserves 100% baseline
// ===========================================================================
await check('switch strictly OFF for missing and every non-true spelling (runtime + DefinePlugin inlining) across all 4 forms and replace picture', () => {
  const baselineChartHtml = renderFormStaticMarkup({ file: CHART_FORM, component: 'ChartForm', simpleFlag: undefined })
  const baselineIconHtml = renderFormStaticMarkup({ file: ICON_FORM, component: 'IconLabelForm', simpleFlag: undefined })
  const baselineShapeHtml = renderFormStaticMarkup({ file: SHAPE_FORM, component: 'ShapeForm', simpleFlag: undefined })
  const baselineTableHtml = renderFormStaticMarkup({ file: TABLE_FORM, component: 'TableForm', simpleFlag: undefined })
  const baselineReplaceHtml = renderReplaceControlMarkup({})

  assert.match(baselineChartHtml, /Include Insights/, 'flag OFF: ChartForm shows Include Insights')
  assert.match(baselineIconHtml, />Count</, 'flag OFF: IconLabelForm shows Count')
  assert.match(baselineShapeHtml, />Count</, 'flag OFF: ShapeForm shows Count')
  assert.match(baselineTableHtml, />Table count</, 'flag OFF: TableForm shows Table count')
  assert.match(baselineReplaceHtml, />Replace picture</, 'flag OFF: ReplacePictureControl shows Replace picture')
  assert.doesNotMatch(baselineReplaceHtml, /Replace slide picture/, 'flag OFF: no Replace slide picture')

  for (const defineInline of [false, true]) {
    for (const spelling of OFF_SPELLINGS) {
      const env = spelling === undefined ? {} : { [FLAG]: spelling }
      const lib = loadReplaceModule(REPLACE_LIB, { env, defineInline })
      assert.equal(lib.STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED, false, `lib flag off for ${JSON.stringify(spelling)} (inline=${defineInline})`)
      assert.equal(lib.REPLACE_PICTURE_DONE_WORDS, 'Picture replaced.')
      assert.equal(lib.REPLACE_PICTURE_CONTROL_WORDS.actionLabel, 'Replace picture')
      assert.equal(lib.REPLACE_PICTURE_STAGE_WORDS.writing, 'Saving the picture\u2026')
      assert.equal(lib.REPLACE_PICTURE_REASONS.building, 'A build is running. Replace picture is available when it finishes.')
      assert.equal(renderReplaceControlMarkup(env, {}, { defineInline }), baselineReplaceHtml, `replace markup baseline for ${JSON.stringify(spelling)}`)

      assert.equal(renderFormStaticMarkup({ file: CHART_FORM, component: 'ChartForm', simpleFlag: spelling, defineInline }), baselineChartHtml)
      assert.equal(renderFormStaticMarkup({ file: ICON_FORM, component: 'IconLabelForm', simpleFlag: spelling, defineInline }), baselineIconHtml)
      assert.equal(renderFormStaticMarkup({ file: SHAPE_FORM, component: 'ShapeForm', simpleFlag: spelling, defineInline }), baselineShapeHtml)
      assert.equal(renderFormStaticMarkup({ file: TABLE_FORM, component: 'TableForm', simpleFlag: spelling, defineInline }), baselineTableHtml)

      const chart = createFormHarness({
        file: CHART_FORM,
        component: 'ChartForm',
        simpleFlag: spelling,
        defineInline,
        initialProps: {
          initialDraft: {
            formData: {
              componentType: 'CHART',
              prompt: 'Revenue',
              count: 1,
              layout: 'horizontal',
              advancedModified: true,
              chartConfig: { chart_type: 'bar_vertical', include_insights: true },
            },
          },
        },
      })
      assert.equal(hasIncludeInsightsControl(chart.getTree()), true)
      assert.equal(chart.submit().chartConfig.include_insights, true, `flag OFF keeps include_insights: true for ${JSON.stringify(spelling)}`)

      const icon = createFormHarness({
        file: ICON_FORM,
        component: 'IconLabelForm',
        simpleFlag: spelling,
        defineInline,
        initialProps: { initialDraft: { formData: { componentType: 'ICON_LABEL', prompt: 'star', count: 3, iconLabelConfig: { mode: 'icon' } } } },
      })
      assert.equal(hasCountControl(icon.getTree()), true)
      assert.equal(icon.submit().count, 3)

      const shape = createFormHarness({
        file: SHAPE_FORM,
        component: 'ShapeForm',
        simpleFlag: spelling,
        defineInline,
        initialProps: { initialDraft: { formData: { componentType: 'SHAPE', prompt: 'circle', count: 3, shapeConfig: { shape_type: 'circle' } } } },
      })
      assert.equal(hasCountControl(shape.getTree()), true)
      assert.equal(shape.submit().count, 3)

      const table = createFormHarness({
        file: TABLE_FORM,
        component: 'TableForm',
        simpleFlag: spelling,
        defineInline,
        initialProps: { initialDraft: { formData: { componentType: 'TABLE', prompt: 'pricing', count: 2, tableConfig: { structure_mode: 'AUTO' } } } },
      })
      assert.equal(hasCountControl(table.getTree()), true)
      assert.equal(table.submit().count, 2)
    }
  }
})

// ===========================================================================
// 3. singleElementDraft: IconLabelForm, ShapeForm, TableForm hide Count & force count: 1
// ===========================================================================
await check('singleElementDraft: IconLabelForm, ShapeForm, TableForm hide Count and force count: 1 in fresh, restored (legacy count: 3), and submitted values', async () => {
  for (const defineInline of [false, true]) {
    for (const studio of [true, false]) {
      // IconLabelForm: fresh + legacy controlsDraft count: 3 + legacy formData count: 3
      for (const initialDraft of [
        null,
        { iconLabelControls: { count: 3, mode: 'icon', size: 'medium', style: 'circle', font: 'poppins', color: null, strokeWidth: 2, operation: 'generate', targetBackground: 'light', excludeIconsInput: '', advancedModified: true, explicitFields: [], zIndex: 1000, showPosition: false, showPadding: false, positionConfig: { start_col: 2, start_row: 4, position_width: 2, position_height: 2, auto_position: false }, paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 }, themeSource: { mode: 'deck', overrides: null }, geometryEdited: false, geometryContext: null } },
        { formData: { componentType: 'ICON_LABEL', prompt: 'Legacy 3 icons', count: 3, layout: 'horizontal', advancedModified: true, iconLabelConfig: { mode: 'icon' } } },
      ]) {
        const icon = createFormHarness({
          file: ICON_FORM,
          component: 'IconLabelForm',
          simpleFlag: 'true',
          studio,
          defineInline,
          initialProps: { initialDraft },
        })
        assert.equal(hasCountControl(icon.getTree()), false, `IconLabelForm hides Count (studio=${studio}, inline=${defineInline})`)
        const payload = icon.submit()
        assert.equal(payload.count, 1, 'IconLabelForm submits count: 1')
        if (studio) {
          assert.equal(icon.getDrafts().at(-1)?.iconLabelControls?.count, 1, 'IconLabelForm draft normalizes count to 1')
        }
        const gen = createGenerationHarness({ type: 'ICON_LABEL' })
        const res = await gen.handleGenerate(payload)
        assert.equal(res.status, 'inserted')
        assert.equal(gen.requests[0].body.count, 1, 'IconLabelForm outbound Text Labs payload carries count: 1')
      }

      // ShapeForm: fresh + legacy shapeControls count: 3 + legacy formData count: 3
      for (const initialDraft of [
        null,
        { shapeControls: { count: 3, shapeType: 'hexagon', sides: 6, fillColor: '#3B82F6', strokeColor: '#1E40AF', strokeWidth: 2, opacity: 1, rotation: 0, size: 'medium', targetBackground: 'light', advancedModified: true, explicitFields: [], zIndex: 1000, themeSource: { mode: 'deck', overrides: null }, x: 60, y: 180, widthPx: 180, heightPx: 180, paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 }, showStyling: true, showPosition: false, showPadding: false, geometryEdited: false, geometryContext: null } },
        { formData: { componentType: 'SHAPE', prompt: 'Legacy 3 shapes', count: 3, layout: 'horizontal', advancedModified: true, shapeConfig: { shape_type: 'hexagon' } } },
      ]) {
        const shape = createFormHarness({
          file: SHAPE_FORM,
          component: 'ShapeForm',
          simpleFlag: 'true',
          studio,
          defineInline,
          initialProps: { initialDraft },
        })
        assert.equal(hasCountControl(shape.getTree()), false, `ShapeForm hides Count (studio=${studio}, inline=${defineInline})`)
        const payload = shape.submit()
        assert.equal(payload.count, 1, 'ShapeForm submits count: 1')
        if (studio) {
          assert.equal(shape.getDrafts().at(-1)?.shapeControls?.count, 1, 'ShapeForm draft normalizes count to 1')
        }
        const gen = createGenerationHarness({ type: 'SHAPE' })
        const res = await gen.handleGenerate(payload)
        assert.equal(res.status, 'inserted')
        assert.equal(gen.requests[0].body.count, 1, 'ShapeForm outbound Text Labs payload carries count: 1')
      }

      // TableForm: fresh + legacy formData count: 3 + legacy count: 2
      for (const initialDraft of [
        null,
        { formData: { componentType: 'TABLE', prompt: 'Legacy 3 tables', count: 3, layout: 'horizontal', advancedModified: true, tableConfig: { structure_mode: 'AUTO' } } },
        { formData: { componentType: 'TABLE', prompt: 'Legacy 2 tables', count: 2, layout: 'horizontal', advancedModified: true, tableConfig: { structure_mode: 'AUTO' } } },
      ]) {
        const table = createFormHarness({
          file: TABLE_FORM,
          component: 'TableForm',
          simpleFlag: 'true',
          studio,
          defineInline,
          initialProps: { initialDraft },
        })
        assert.equal(hasCountControl(table.getTree()), false, `TableForm hides Table count (studio=${studio}, inline=${defineInline})`)
        const payload = table.submit()
        assert.equal(payload.count, 1, 'TableForm submits count: 1')
        assert.equal(payload.generationConfig.count, 1, 'TableForm generationConfig carries count: 1')
        assert.equal(payload.advancedModified, false, 'TableForm legacy count alone does not mark advancedModified')
        assert.equal(table.getDrafts().at(-1)?.formData?.count, 1, 'TableForm draft normalizes count to 1')
        assert.equal(table.getDrafts().at(-1)?.formData?.generationConfig?.count, 1)
        const gen = createGenerationHarness({ type: 'TABLE' })
        const res = await gen.handleGenerate(payload)
        assert.equal(res.status, 'inserted')
        assert.equal(gen.requests[0].body.count, 1, 'TableForm outbound Text Labs payload carries count: 1')
      }
    }
  }

  // SSR markup confirms Count labels/selects are completely absent when ON
  const iconOnHtml = renderFormStaticMarkup({ file: ICON_FORM, component: 'IconLabelForm', simpleFlag: 'true' })
  const shapeOnHtml = renderFormStaticMarkup({ file: SHAPE_FORM, component: 'ShapeForm', simpleFlag: 'true' })
  const tableOnHtml = renderFormStaticMarkup({ file: TABLE_FORM, component: 'TableForm', simpleFlag: 'true' })
  assert.doesNotMatch(iconOnHtml, />Count<|aria-label="Count"/, 'SSR IconLabelForm hides Count')
  assert.doesNotMatch(shapeOnHtml, />Count<|aria-label="Count"/, 'SSR ShapeForm hides Count')
  assert.doesNotMatch(tableOnHtml, />Table count<|aria-label="Table count"/, 'SSR TableForm hides Table count')
})

// ===========================================================================
// 4. TextBoxForm and MetricsForm keep their Count controls untouched when ON
// ===========================================================================
await check('TextBoxForm and MetricsForm retain Count controls and multi-count submissions when switch is ON', () => {
  const ctx = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 28, height: 12 }
  // Fresh TextBoxForm: Text box count select present and interactive (selecting 3 submits count: 3)
  const freshText = createFormHarness({
    file: TEXT_FORM,
    component: 'TextBoxForm',
    simpleFlag: 'true',
    initialProps: { elementContext: ctx, targetElementId: 'blank-1' },
  })
  const textCountSelect = findNodes(freshText.getTree(), n => n.type === 'select' && n.props?.['aria-label'] === 'Text box count')[0]
  assert.ok(textCountSelect, 'TextBoxForm retains Text box count selector')
  textCountSelect.props.onChange({ target: { value: '3' } })
  assert.equal(freshText.submit().count, 3, 'TextBoxForm submits count: 3 after selecting 3')

  // Restored TextBoxForm with saved count: 3 retains count: 3
  const restoredText = createFormHarness({
    file: TEXT_FORM,
    component: 'TextBoxForm',
    simpleFlag: 'true',
    initialProps: {
      elementContext: ctx,
      targetElementId: 'blank-1',
      existingTextTarget: { elementId: 'text-1', generationConfig: { componentType: 'TEXT_BOX', count: 3, countAuto: false } },
    },
  })
  assert.equal(restoredText.submit().count, 3, 'TextBoxForm preserves restored count: 3')

  const freshMetrics = createFormHarness({
    file: METRICS_FORM,
    component: 'MetricsForm',
    simpleFlag: 'true',
    initialProps: { elementContext: ctx, targetElementId: 'blank-1' },
  })
  const metricsSelect = findNodes(freshMetrics.getTree(), n => n.type === 'select' && n.props?.['aria-label'] === 'Metric count')[0]
  assert.ok(metricsSelect, 'MetricsForm retains Metric count selector')
  metricsSelect.props.onChange({ target: { value: '3' } })
  assert.equal(freshMetrics.submit().count, 3, 'MetricsForm submits count: 3 after selecting 3')

  const restoredMetrics = createFormHarness({
    file: METRICS_FORM,
    component: 'MetricsForm',
    simpleFlag: 'true',
    initialProps: {
      elementContext: ctx,
      targetElementId: 'blank-1',
      initialDraft: {
        metricsControls: {
          count: 3,
          countAuto: false,
          layoutChoice: 'horizontal',
          multiBoxColorMode: 'same',
          visualOverrides: {},
          fitMode: 'AUTO',
          manualOverrides: {},
          paddingConfig: { top: 0, right: 0, bottom: 0, left: 0 },
          zIndex: 1000,
          positionModified: false,
          paddingModified: false,
          positionConfig: { start_col: 2, start_row: 4, position_width: 28, position_height: 12, auto_position: false },
          sections: { instances: false, cardDesign: false, value: false, label: false, description: false, spacing: false, positioning: false, padding: false },
          geometryEdited: false,
          geometryContext: ctx,
        },
      },
    },
  })
  assert.equal(restoredMetrics.submit().count, 3, 'MetricsForm preserves restored count: 3')
})

// ===========================================================================
// 5. Piece 111 uiManualPosition / geometryEdited preserved across Icon, Shape, Table
// ===========================================================================
await check('Piece 111 manual geometry (uiManualPosition / geometryEdited) preserved with 116 switch ON across IconLabel, Shape, and Table', async () => {
  const placeholder = { elementId: 'blank-1', startCol: 2, startRow: 4, width: 12, height: 9 }

  // IconLabelForm: legacy count: 3 + explicit position edit -> count: 1 AND uiManualPosition preserved
  const icon = createFormHarness({
    file: ICON_FORM,
    component: 'IconLabelForm',
    simpleFlag: 'true',
    manualFlag: 'true',
    initialProps: {
      elementContext: placeholder,
      targetElementId: 'blank-1',
      initialDraft: { formData: { componentType: 'ICON_LABEL', prompt: 'Rocket', count: 3, iconLabelConfig: { mode: 'icon' } } },
    },
  })
  const iconWidthLabel = findNodes(icon.getTree(), n => n.type === 'label' && textOf(n).trim() === 'Width')[0]
  findNodes(iconWidthLabel, n => n.type === 'input')[0].props.onChange({ target: { value: '6' } })
  const iconData = icon.submit()
  assert.equal(iconData.count, 1)
  assert.deepEqual(clone(iconData.uiManualPosition), {
    start_col: 2, start_row: 4, position_width: 6, position_height: 9, auto_position: false,
  })
  const iconGen = createGenerationHarness({ manualFlag: 'true', type: 'ICON_LABEL', blankBounds: placeholder })
  const iconRes = await iconGen.handleGenerate(iconData)
  assert.equal(iconRes.status, 'inserted')
  assert.equal(iconGen.requests[0].rawBody.includes('uiManualPosition'), false)
  assert.equal(iconGen.requests[0].body.count, 1)
  assert.deepEqual(await iconGen.reloadElementGeometry(iconRes.elementIds[0]), { startCol: 2, startRow: 4, width: 6, height: 9 })

  // ShapeForm: legacy count: 3 + explicit Width (grid) edit -> count: 1 AND uiManualPosition preserved
  const shape = createFormHarness({
    file: SHAPE_FORM,
    component: 'ShapeForm',
    simpleFlag: 'true',
    manualFlag: 'true',
    initialProps: {
      elementContext: placeholder,
      targetElementId: 'blank-1',
      initialDraft: { formData: { componentType: 'SHAPE', prompt: 'Diamond', count: 3, shapeConfig: { shape_type: 'rhombus' } } },
    },
  })
  findNodes(shape.getTree(), n => n.type === 'input' && n.props?.['aria-label'] === 'Width (grid)')[0].props.onChange({ target: { value: '8' } })
  const shapeData = shape.submit()
  assert.equal(shapeData.count, 1)
  assert.equal(shapeData.uiManualPosition.position_width, 8)
  const shapeGen = createGenerationHarness({ manualFlag: 'true', type: 'SHAPE', blankBounds: placeholder })
  const shapeRes = await shapeGen.handleGenerate(shapeData)
  assert.equal(shapeRes.status, 'inserted')
  assert.equal(shapeGen.requests[0].body.count, 1)
  assert.equal(shapeGen.requests[0].body.shape_config.position_width, 8)
  assert.equal((await shapeGen.reloadElementGeometry(shapeRes.elementIds[0])).width, 8)

  // TableForm: legacy count: 3 + manual position edit -> count: 1 AND uiManualPosition preserved
  const table = createFormHarness({
    file: TABLE_FORM,
    component: 'TableForm',
    simpleFlag: 'true',
    manualFlag: 'true',
    initialProps: {
      elementContext: placeholder,
      targetElementId: 'blank-1',
      initialDraft: { formData: { componentType: 'TABLE', prompt: 'KPIs', count: 3, tableConfig: { structure_mode: 'AUTO' } } },
    },
  })
  // Trigger PositionPresets manual width edit via number input
  const widthInputs = findNodes(table.getTree(), n => n.type === 'input' && n.props?.type === 'number' && n.props?.value === 12)
  assert.ok(widthInputs.length >= 1, 'TableForm manual width input present')
  widthInputs[0].props.onChange({ target: { value: '18' } })
  const tableData = table.submit()
  assert.equal(tableData.count, 1)
  assert.equal(tableData.uiManualPosition.position_width, 18)
  const tableGen = createGenerationHarness({ manualFlag: 'true', type: 'TABLE', blankBounds: placeholder })
  const tableRes = await tableGen.handleGenerate(tableData)
  assert.equal(tableRes.status, 'inserted')
  assert.equal(tableGen.requests[0].body.count, 1)
  assert.equal((await tableGen.reloadElementGeometry(tableRes.elementIds[0])).width, 18)
})

// ===========================================================================
// 6. singleElementDraft (ChartForm): hides Include Insights & forces include_insights: false
// ===========================================================================
await check('singleElementDraft (ChartForm): hides Include Insights and forces include_insights: false on fresh, restored draft, and Refine; zero overlapping insights inserted', async () => {
  const chartContract = loadReplaceModule('lib/chart-data-contract.ts')
  const flatLegacyChartDraft = chartContract.resolveChartFormDataFromGenerationConfig({
    prompt: 'Quarterly ARR',
    chart_type: 'bar_vertical',
    include_insights: true,
    requested_data_source_mode: 'illustrative',
  })
  assert.equal(flatLegacyChartDraft.chartConfig.include_insights, true, 'precondition: saved legacy chart record has include_insights: true')

  for (const defineInline of [false, true]) {
    // Fresh generate
    const fresh = createFormHarness({
      file: CHART_FORM,
      component: 'ChartForm',
      simpleFlag: 'true',
      defineInline,
      initialProps: { panelMode: 'generate', prompt: 'Quarterly ARR growth' },
    })
    assert.equal(hasIncludeInsightsControl(fresh.getTree()), false, 'ChartForm hides Include Insights (fresh)')
    const freshData = fresh.submit()
    assert.equal(freshData.chartConfig.include_insights, false)
    assert.equal(freshData.generationConfig.formData.chartConfig.include_insights, false)
    const freshFormDrafts = fresh.getDrafts().filter(d => d.formData)
    assert.ok(freshFormDrafts.length >= 1, 'ChartForm emits formData draft')
    assert.ok(freshFormDrafts.every(d => d.formData.chartConfig.include_insights === false), 'every emitted fresh draft has include_insights: false')

    const freshGen = createGenerationHarness({ type: 'CHART' })
    const freshRes = await freshGen.handleGenerate(freshData)
    assert.equal(freshRes.status, 'inserted')
    assert.equal(freshGen.requests[0].body.chart_config.include_insights, false)
    assert.equal(freshRes.elementIds.length, 1, 'no overlapping insights element inserted alongside chart')

    // Restored draft with include_insights: true
    const restored = createFormHarness({
      file: CHART_FORM,
      component: 'ChartForm',
      simpleFlag: 'true',
      defineInline,
      initialProps: {
        panelMode: 'generate',
        prompt: 'Quarterly ARR',
        initialDraft: { formData: clone(flatLegacyChartDraft) },
      },
    })
    assert.equal(hasIncludeInsightsControl(restored.getTree()), false, 'ChartForm hides Include Insights (restored)')
    const restoredData = restored.submit()
    assert.equal(restoredData.chartConfig.include_insights, false)
    assert.equal(restoredData.generationConfig.formData.chartConfig.include_insights, false)
    const restoredFormDrafts = restored.getDrafts().filter(d => d.formData)
    assert.ok(restoredFormDrafts.length >= 1, 'ChartForm emits restored formData draft')
    assert.ok(restoredFormDrafts.every(d => d.formData.chartConfig.include_insights === false), 'every emitted restored draft has include_insights: false')

    // Refine mode (both Refine and Recreate operations) on saved chart with include_insights: true
    for (const op of ['refine', 'recreate']) {
      const refine = createFormHarness({
        file: CHART_FORM,
        component: 'ChartForm',
        simpleFlag: 'true',
        defineInline,
        initialProps: {
          panelMode: 'refine',
          prompt: 'Change bar colors to teal',
          initialDraft: { formData: clone(flatLegacyChartDraft) },
        },
      })
      assert.equal(hasIncludeInsightsControl(refine.getTree()), false, `ChartForm hides Include Insights (panelMode=refine, op=${op})`)
      const opControl = refine.getMandatory()[0]
      assert.equal(opControl.fieldLabel, 'Chart operation')
      opControl.onChange(op)
      const refineData = refine.submit()
      assert.equal(refineData.chartConfig.include_insights, false, `Refine (${op}) forces include_insights: false`)
      assert.equal(refineData.generationConfig.formData.chartConfig.include_insights, false)
      assert.equal(refineData.chartConfig.data_update_mode, op === 'refine' ? 'preserve' : 'replace')
    }
  }

  // SSR markup confirms Include Insights is absent when ON
  const chartOnHtml = renderFormStaticMarkup({
    file: CHART_FORM,
    component: 'ChartForm',
    simpleFlag: 'true',
    props: { initialDraft: { chartSections: { options: true, position: true }, formData: clone(flatLegacyChartDraft) } },
  })
  assert.doesNotMatch(chartOnHtml, /Include Insights/i, 'SSR ChartForm omits Include Insights')
})

// ===========================================================================
// 7. Saved slides with existing insights or several elements open and stay untouched
// ===========================================================================
await check('saved slides with existing insights and multiple elements open and remain completely untouched', async () => {
  const savedElements = [
    {
      elementId: 'saved-chart-1',
      componentType: 'CHART',
      gridRow: '4/13',
      gridColumn: '2/16',
      zIndex: 1000,
      generationConfig: {
        version: 1,
        componentType: 'CHART',
        prompt: 'Saved ARR chart',
        formData: {
          componentType: 'CHART',
          prompt: 'Saved ARR chart',
          count: 1,
          layout: 'horizontal',
          advancedModified: true,
          chartConfig: { chart_type: 'line', include_insights: true, requested_data_source_mode: 'illustrative' },
        },
      },
    },
    {
      elementId: 'saved-insight-1',
      componentType: 'TEXT_BOX',
      gridRow: '4/13',
      gridColumn: '17/30',
      zIndex: 1001,
      html: '<div>Key insight: Q4 grew 28% YoY.</div>',
    },
    { elementId: 'saved-icon-1', componentType: 'ICON_LABEL', gridRow: '14/16', gridColumn: '2/4', zIndex: 1002 },
    { elementId: 'saved-icon-2', componentType: 'ICON_LABEL', gridRow: '14/16', gridColumn: '5/7', zIndex: 1003 },
    { elementId: 'saved-shape-1', componentType: 'SHAPE', gridRow: '14/16', gridColumn: '9/12', zIndex: 1004 },
    { elementId: 'saved-shape-2', componentType: 'SHAPE', gridRow: '14/16', gridColumn: '13/16', zIndex: 1005 },
  ]
  const beforeSnapshot = clone(savedElements)

  const refineContext = {
    elementId: 'saved-chart-1',
    elementType: 'CHART',
    slideIndex: 0,
    gridPosition: { start_col: 2, start_row: 4, position_width: 14, position_height: 9 },
    zIndex: 1000,
    generationConfig: savedElements[0].generationConfig,
    existingElement: {
      component_type: 'CHART',
      generation_config: savedElements[0].generationConfig,
    },
    research: { session_id: null, store_name: null },
  }
  const gen = createGenerationHarness({
    type: 'CHART',
    mode: 'refine',
    blankBounds: null,
    refineContext,
    initialSlideElements: savedElements,
  })

  // Opening the chart in Refine mode does NOT mutate or delete any saved insight or multi-element box
  const chart = createFormHarness({
    file: CHART_FORM,
    component: 'ChartForm',
    simpleFlag: 'true',
    initialProps: {
      panelMode: 'refine',
      prompt: 'Make it a bar chart',
      initialDraft: { formData: clone(savedElements[0].generationConfig.formData) },
    },
  })
  assert.deepEqual(clone(Array.from(gen.layoutElements.values())), beforeSnapshot, 'opening Refine leaves saved slide untouched')

  // Submitting Refine replaces ONLY the chart with include_insights: false, leaving saved-insight-1 & all other saved elements untouched!
  const refineData = chart.submit()
  assert.equal(refineData.chartConfig.include_insights, false)
  const res = await gen.handleGenerate(refineData)
  assert.equal(res.status, 'inserted')
  assert.equal(gen.requests[0].body.chart_config.include_insights, false)
  assert.equal(res.elementIds.length, 1, 'refine inserts single chart without new overlapping insight')
  for (const preservedId of ['saved-insight-1', 'saved-icon-1', 'saved-icon-2', 'saved-shape-1', 'saved-shape-2']) {
    const expected = beforeSnapshot.find(el => el.elementId === preservedId)
    assert.deepEqual(clone(gen.layoutElements.get(preservedId)), expected, `saved element ${preservedId} remains untouched`)
  }
})

// ===========================================================================
// 8. pictureTarget: "Replace slide picture" throughout, Refine explanation, URL & target checks preserved
// ===========================================================================
await check('pictureTarget: Replace slide picture throughout control and copy map, explains inserted images use Refine, preserves URL validation and target checks', async () => {
  for (const defineInline of [false, true]) {
    const envOn = { [FLAG]: 'true', [REPLACE_FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
    const lib = loadReplaceModule(REPLACE_LIB, { env: envOn, defineInline })
    assert.equal(lib.STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED, true)

    // Copy map checks: "Replace slide picture" / "slide picture" throughout, zero stray "Replace picture", zero jargon
    assert.equal(lib.REPLACE_PICTURE_CONTROL_WORDS.actionLabel, 'Replace slide picture')
    assert.equal(lib.REPLACE_PICTURE_CONTROL_WORDS.dialogTitle, 'Replace slide picture')
    assert.equal(lib.REPLACE_PICTURE_CONTROL_WORDS.submitLabel, 'Replace slide picture')
    assert.match(lib.REPLACE_PICTURE_CONTROL_WORDS.triggerTitle, /slide picture/i)
    assert.match(lib.REPLACE_PICTURE_CONTROL_WORDS.triggerTitle, /Refine/)
    assert.equal(lib.REPLACE_PICTURE_CONTROL_WORDS.urlLabel, 'Slide picture link')
    assert.match(lib.REPLACE_PICTURE_CONTROL_WORDS.urlHelp, /slide picture/i)
    assert.equal(lib.REPLACE_PICTURE_CONTROL_WORDS.runningFallback, 'Replacing the slide picture.')
    assert.equal(lib.REPLACE_PICTURE_DONE_WORDS, 'Slide picture replaced.')
    assert.equal(lib.REPLACE_PICTURE_STAGE_WORDS.writing, 'Saving the slide picture\u2026')
    assert.equal(lib.PICTURE_URL_PROBLEM_WORDS.empty, 'Paste the link to a slide picture.')

    for (const [code, words] of Object.entries(lib.REPLACE_PICTURE_WORDS)) {
      assert.ok(typeof words === 'string' && words.length >= 25 && words.length <= 190 && words.endsWith('.'), `words[${code}] plain sentence`)
      assert.doesNotMatch(words, JARGON, `words[${code}] has no jargon`)
      assert.doesNotMatch(words, /Replace picture\b/i, `words[${code}] uses Replace slide picture, never Replace picture`)
      assert.doesNotMatch(words, /Replacing a picture\b/i, `words[${code}] uses Replace slide picture`)
    }
    for (const [key, reason] of Object.entries(lib.REPLACE_PICTURE_REASONS)) {
      assert.ok(typeof reason === 'string' && reason.endsWith('.'), `reasons[${key}] ends with period`)
      assert.doesNotMatch(reason, JARGON, `reasons[${key}] has no jargon`)
      assert.doesNotMatch(reason, /Replace picture\b/i, `reasons[${key}] uses Replace slide picture`)
      assert.doesNotMatch(reason, /replace a picture\b/i, `reasons[${key}] says slide picture`)
    }
    assert.equal(lib.REPLACE_PICTURE_REASONS.notOnYet, lib.upfrontWords('LAYOUT_SWITCH_OFF'))
    assert.equal(lib.REPLACE_PICTURE_REASONS.notOnYet, 'Replace slide picture is not turned on for this server yet.')

    // Target copy before submission across all 3 target variants
    for (const target of ['hero_slot', 'slide_background', 'unknown']) {
      const words = lib.REPLACE_PICTURE_TARGET_WORDS[target]
      assert.ok(words.endsWith('.'), `target[${target}] ends with period`)
      assert.doesNotMatch(words, JARGON, `target[${target}] has no jargon`)
      assert.match(words, /slide picture/i, `target[${target}] identifies slide picture before submission`)
      assert.match(words, /inserted image.*Refine/i, `target[${target}] explains inserted images use Refine`)
    }
    assert.match(lib.REPLACE_PICTURE_TARGET_WORDS.hero_slot, /hidden, never deleted/)
    assert.match(lib.REPLACE_PICTURE_TARGET_WORDS.slide_background, /background/)
    assert.doesNotMatch(lib.REPLACE_PICTURE_TARGET_WORDS.slide_background, /hidden/)
    assert.doesNotMatch(lib.REPLACE_PICTURE_TARGET_WORDS.unknown, /hidden/)

    // Rendered control markup across all 3 target variants + disabled state
    for (const target of ['hero_slot', 'slide_background', null]) {
      const html = renderReplaceControlMarkup({ [FLAG]: 'true' }, { pictureTarget: target }, { defineInline })
      assert.match(html, />Replace slide picture<\/span>/, 'toolbar button says Replace slide picture')
      assert.match(html, /<h2 data-dialog-title="true">Replace slide picture<\/h2>/, 'dialog title says Replace slide picture')
      assert.match(html, /data-action="replace"[^>]*>Replace slide picture<\/button>/, 'submit button says Replace slide picture')
      assert.match(html, /<label for="replace-picture-url">Slide picture link<\/label>/, 'url label says Slide picture link')
      assert.match(html, /<p data-dialog-description="true">Slide 2: Executive Summary\. [^<]*slide picture[^<]*inserted image[^<]*Refine\.<\/p>/i, `dialog description identifies slide picture & Refine before submission (target=${String(target)})`)
      assert.doesNotMatch(html, />Replace picture</, 'no stray Replace picture label in markup')
    }

    const disabledHtml = renderReplaceControlMarkup({ [FLAG]: 'true' }, { reason: lib.REPLACE_PICTURE_REASONS.building }, { defineInline })
    assert.match(disabledHtml, /aria-label="Replace slide picture"/, 'disabled tab stop says Replace slide picture')
    assert.match(disabledHtml, /A build is running\. Replace slide picture is available when it finishes\./)

    // URL & alt validation preserved identically
    assert.deepEqual(clone(lib.checkPictureUrl('https://cdn.example.test/hero.webp')), { ok: true, url: 'https://cdn.example.test/hero.webp' })
    for (const [badUrl, expectedProblem] of [
      ['', 'empty'],
      ['http://cdn.example.test/hero.jpg', 'not-https'],
      ['https://cdn.example.test/a b.jpg', 'characters'],
      ['https://user@cdn.example.test/hero.jpg', 'no-host'],
      ['https://cdn.example.test:99999/hero.jpg', 'unusable'],
      [`https://a.test/${'x'.repeat(2048)}`, 'too-long'],
    ]) {
      assert.deepEqual(clone(lib.checkPictureUrl(badUrl)), { ok: false, problem: expectedProblem })
    }
    assert.deepEqual(clone(lib.checkPictureAlt('x'.repeat(501))), { ok: false })
    assert.deepEqual(clone(lib.buildReplacePictureParams({ slideIndex: 1, slideId: 'slide_2', url: 'https://cdn.example.test/h.png', alt: 'Hero' })), {
      ok: true,
      params: { slide_index: 1, slide_id: 'slide_2', url: 'https://cdn.example.test/h.png', alt: 'Hero' },
    })
  }

  // Real hook target-binding & slide-change checks preserved with switch ON (and hero-only compatible)
  const calls = []
  const listeners = new Set()
  const win = {
    addEventListener: (t, fn) => { if (t === 'message') listeners.add(fn) },
    removeEventListener: (t, fn) => { if (t === 'message') listeners.delete(fn) },
  }
  const state = { current: 1, slideIds: ['slide_a', 'slide_b'], target: 'hero_slot' }
  const send = async (_iframe, action, params) => {
    calls.push({ action, params: clone(params ?? null) })
    if (action === 'composeGetState') {
      return {
        success: true,
        action: 'composeGetState',
        current_visual_index: state.current,
        current_placeholder_job_id: null,
        real_slide_count: 2,
        visual_section_count: 2,
        total_visual_sections: 2,
        placeholders: [],
        slides: [
          { slide_id: state.slideIds[0], visual_index: 0, layout_index: 0 },
          { slide_id: state.slideIds[1], visual_index: 1, layout_index: 1 },
        ],
      }
    }
    if (action === 'getTemplateSlotCatalog') {
      return {
        success: true,
        canvas_type: 'H1s',
        slots: [],
        backgroundPicture: {
          enabled: true,
          slides: [
            { slide_index: 0, slide_id: state.slideIds[0], eligible: true, reason: null, target: 'hero_slot' },
            { slide_index: 1, slide_id: state.slideIds[1], eligible: true, reason: null, target: state.target },
          ],
        },
      }
    }
    if (action === 'setSlideBackgroundPicture') {
      return { success: true, action, slide_index: params.slide_index, hidden_image_ids: [] }
    }
    throw new Error(`unexpected viewer action ${action}`)
  }

  const hookEnv = { [FLAG]: 'true', [REPLACE_FLAG]: 'true', [HERO_ONLY_FLAG]: 'true', NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
  const { useStudioReplacePicture } = loadReplaceModule(REPLACE_HOOK, { env: hookEnv, globals: { window: win } })
  const out = { view: null }
  const Probe = ({ props }) => { out.view = useStudioReplacePicture(props); return null }
  const rootHost = new Root()
  const baseHookProps = {
    enabled: true,
    deckOpen: true,
    viewerReady: true,
    presenting: false,
    presentationId: 'deck-1',
    frameUrl: 'https://layout.test/p/deck-1',
    activeVersion: 'final',
    currentSlide: 2,
    railSlideId: 'outline-2',
    railSlideTitle: 'Market Overview',
    templateMode: false,
    building: false,
    studioBusy: false,
    composeJobs: [],
    mutationPending: false,
    send,
    getIframe: () => ({ frame: true }),
    isTrustedReply: () => true,
    begin: () => ({ iframe: { frame: true }, isCurrent: () => true, release: () => {} }),
    afterReplace: () => {},
  }
  rootHost.setElement(React.createElement(Probe, { props: baseHookProps }))
  for (let i = 0; i < 6; i++) { rootHost.flush(); await tick() }
  assert.equal(out.view.visible, true)
  assert.equal(out.view.reason, null)
  assert.equal(out.view.slideId, 'slide_b')
  assert.equal(out.view.target, 'hero_slot')

  // Bad URL is rejected before command dispatch
  const badUrlOutcome = await out.view.replace({ slideNumber: 2, slideId: 'slide_b' }, { url: 'http://insecure.test/a.jpg', alt: '' })
  assert.equal(badUrlOutcome.ok, false)
  assert.equal(badUrlOutcome.code, 'INVALID_URL')
  assert.equal(calls.filter(c => c.action === 'setSlideBackgroundPicture').length, 0)

  // Slide rebuilt under dialog -> target check refuses with SLIDE_CHANGED, nothing sent
  state.slideIds[1] = 'slide_b_rebuilt'
  const changedOutcome = await out.view.replace({ slideNumber: 2, slideId: 'slide_b' }, { url: 'https://cdn.example.test/ok.jpg', alt: '' })
  assert.equal(changedOutcome.ok, false)
  assert.equal(changedOutcome.code, 'SLIDE_CHANGED')
  assert.equal(calls.filter(c => c.action === 'setSlideBackgroundPicture').length, 0)

  // Matching slide id succeeds and returns "Slide picture replaced."
  const okOutcome = await out.view.replace({ slideNumber: 2, slideId: 'slide_b_rebuilt' }, { url: 'https://cdn.example.test/ok.jpg', alt: 'Cover' })
  assert.deepEqual(clone(okOutcome), { ok: true, hiddenCount: 0, words: 'Slide picture replaced.', note: null })
  assert.equal(calls.filter(c => c.action === 'setSlideBackgroundPicture').length, 1)
  rootHost.unmount()
})

// ===========================================================================
// 9. Negative-control self-proof mutants
// ===========================================================================
await check('negative-control mutants: always-off, always-on, leaked count: 3, leaked include_insights, and stale Replace picture copy are caught', () => {
  // Mutant A: ChartForm leaks include_insights: true when flag ON
  const chartAlwaysOld = readSource(CHART_FORM).replace(
    "const isSimpleElementFormsEnabled = () => process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED === 'true'",
    'const isSimpleElementFormsEnabled = () => false',
  )
  assert.notEqual(chartAlwaysOld, readSource(CHART_FORM))
  assert.throws(() => {
    const h = createFormHarness({
      file: CHART_FORM,
      component: 'ChartForm',
      simpleFlag: 'true',
      overrides: { [CHART_FORM]: chartAlwaysOld },
      initialProps: { initialDraft: { formData: { componentType: 'CHART', prompt: 'x', count: 1, layout: 'horizontal', chartConfig: { chart_type: 'line', include_insights: true } } } },
    })
    assert.equal(hasIncludeInsightsControl(h.getTree()), false)
    assert.equal(h.submit().chartConfig.include_insights, false)
  })

  // Mutant B: IconLabelForm always-on breaks flag OFF
  const iconAlwaysOn = readSource(ICON_FORM).replace(
    "const isSimpleElementFormsEnabled = () => process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED === 'true'",
    'const isSimpleElementFormsEnabled = () => true',
  )
  assert.throws(() => {
    const h = createFormHarness({
      file: ICON_FORM,
      component: 'IconLabelForm',
      simpleFlag: undefined,
      overrides: { [ICON_FORM]: iconAlwaysOn },
      initialProps: { initialDraft: { formData: { componentType: 'ICON_LABEL', prompt: 'x', count: 3, iconLabelConfig: { mode: 'icon' } } } },
    })
    assert.equal(h.submit().count, 3)
  })

  // Mutant C: ShapeForm leaks count: 3 when flag ON
  const shapeAlwaysOff = readSource(SHAPE_FORM).replace(
    "const isSimpleElementFormsEnabled = () => process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED === 'true'",
    'const isSimpleElementFormsEnabled = () => false',
  )
  assert.throws(() => {
    const h = createFormHarness({
      file: SHAPE_FORM,
      component: 'ShapeForm',
      simpleFlag: 'true',
      overrides: { [SHAPE_FORM]: shapeAlwaysOff },
      initialProps: { initialDraft: { formData: { componentType: 'SHAPE', prompt: 'x', count: 3, shapeConfig: { shape_type: 'circle' } } } },
    })
    assert.equal(h.submit().count, 1)
  })

  // Mutant D: TableForm leaks count: 3 when flag ON
  const tableAlwaysOff = readSource(TABLE_FORM).replace(
    "const isSimpleElementFormsEnabled = () => process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED === 'true'",
    'const isSimpleElementFormsEnabled = () => false',
  )
  assert.throws(() => {
    const h = createFormHarness({
      file: TABLE_FORM,
      component: 'TableForm',
      simpleFlag: 'true',
      overrides: { [TABLE_FORM]: tableAlwaysOff },
      initialProps: { initialDraft: { formData: { componentType: 'TABLE', prompt: 'x', count: 3, tableConfig: { structure_mode: 'AUTO' } } } },
    })
    assert.equal(h.submit().count, 1)
  })

  // Mutant E: Replace picture drops Refine explanation from dialog description when flag ON
  const replaceNoRefine = readSource(REPLACE_LIB).replace(
    'To change an inserted image, select it and use Refine.',
    'To change an inserted image, select it.',
  )
  assert.throws(() => {
    const html = renderReplaceControlMarkup({ [FLAG]: 'true' }, { pictureTarget: 'hero_slot' }, { overrides: { [REPLACE_LIB]: replaceNoRefine } })
    assert.match(html, /<p data-dialog-description="true">[^<]*inserted image[^<]*Refine[^<]*<\/p>/i)
  })

  // Mutant F: Replace picture switch always-on breaks flag-OFF baseline
  const replaceAlwaysOn = readSource(REPLACE_LIB).replace(
    'export const STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED = replacePictureFlagOn(process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED)',
    'export const STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED = true',
  )
  assert.throws(() => {
    const html = renderReplaceControlMarkup({}, { pictureTarget: 'hero_slot' }, { overrides: { [REPLACE_LIB]: replaceAlwaysOn } })
    assert.match(html, />Replace picture<\/span>/)
  })
})

// ===========================================================================
// 10. Strict 116 strip helper verification (byte-for-byte + drift/duplication + commutation)
// ===========================================================================
await check('strict 116 strip helper recovers pre-116 base byte-for-byte, commutes with hero-only strip, and fails RED on drift/duplication/unrelated edits', () => {
  assert.throws(() => undo116ManualElements(REPLACE_LIB, null), TypeError)
  assert.equal(undo116ManualElements('unowned/file.ts', 'untouched'), 'untouched')

  const baseRef = 'd2c91be80055cf0663c65982d7c391a075dc3a63'
  for (const rel of MANUAL_ELEMENTS_116_STRIP_FILES) {
    const current = fs.readFileSync(path.join(root, rel), 'utf8')
    const base = execFileSync('git', ['show', `${baseRef}:${rel}`], { cwd: root, encoding: 'utf8' })
    const restored = undo116ManualElements(rel, current)
    assert.equal(restored, base, `${rel}: undo116ManualElements must recover ${baseRef.slice(0, 8)} byte-for-byte`)

    // Commutation with stripReplacePictureHeroOnly
    const a = stripReplacePictureHeroOnly(rel, undo116ManualElements(rel, current))
    const b = undo116ManualElements(rel, stripReplacePictureHeroOnly(rel, current))
    assert.equal(a, b, `${rel}: undo116ManualElements and stripReplacePictureHeroOnly must commute`)

    // Drift (0 matches) and duplication (2 matches) traps on every hunk
    for (const [label, currentText] of MANUAL_ELEMENTS_116_HUNKS[rel]) {
      assert.throws(
        () => undo116ManualElements(rel, current.replace(currentText, `${currentText.slice(0, -1)} // drift\n`)),
        /expected 1 match, found 0/,
        `${rel} (${label}) drift must fail RED`,
      )
      assert.throws(
        () => undo116ManualElements(rel, current.replace(currentText, currentText + currentText)),
        /expected 1 match, found 2/,
        `${rel} (${label}) duplication must fail RED`,
      )
    }

    // Unrelated edit survives the strip so downstream pin checks still catch it RED
    const withUnrelated = `${current}// unrelated-edit-sentinel\n`
    assert.ok(undo116ManualElements(rel, withUnrelated).includes('// unrelated-edit-sentinel\n'), `${rel}: unrelated edit must survive strip`)
    assert.notEqual(undo116ManualElements(rel, withUnrelated), base)
  }
})

assert.equal(blockedSockets, 0, 'zero network sockets attempted')
console.log(`manualElements116: ${checks} checks passed (${blockedSockets} external sockets)`)
