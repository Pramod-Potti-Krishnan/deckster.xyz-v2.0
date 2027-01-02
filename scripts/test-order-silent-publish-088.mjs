// Block C Priority #5 — Piece 088 ("Publish without recorded narration", PK's D-3)
// Switch: NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED === 'true' (literal 'true' ONLY, default OFF)
// Run: node scripts/test-order-silent-publish-088.mjs
// Pure plain-Node offline proof: zero Chrome/Playwright, zero DB, zero network, zero paid calls, poisoned-GIT_* safe.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE_SHA = 'b842a39ff1a404a6bfcfcb4f09cbda0a808dfecd'
const FLAG = 'NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED'

const AUTHORIZED_UI_FILES = [
  'components/publish-wizard.tsx',
  'components/publish-dialog.tsx',
  'components/publish-session-controls.tsx',
  'components/publish-p2.tsx',
  'components/published-viewer.tsx',
  'components/slide-script-preview.tsx',
  'components/narration-voice-picker.tsx',
  'components/settings/profile-companions-section.tsx',
  'components/studio-sections-v2/intelligence/intelligence-v2.tsx',
]

const AUTHORIZED_PUBLISH_ROUTES = [
  'app/api/publish/route.ts',
  'app/api/publish/[slug]/route.ts',
]

const AUTHORIZED_NARRATION_ROUTES = [
  'app/api/narration/render/route.ts',
  'app/api/narration/manifest/route.ts',
  'app/api/narration/segment/[segmentId]/route.ts',
  'app/api/narration/voice/route.ts',
  'app/api/narration/voice/sample/[voiceId]/route.ts',
]

const ALL_AUTHORIZED_PRODUCT_FILES = [
  ...AUTHORIZED_UI_FILES,
  ...AUTHORIZED_PUBLISH_ROUTES,
  ...AUTHORIZED_NARRATION_ROUTES,
]

const OFF_VALUES = [
  undefined,
  '',
  'false',
  '0',
  '1',
  'TRUE',
  'True',
  ' true',
  'true ',
  ' true ',
  'yes',
  'on',
]

const CA2_2427_UAT_STUDIO_ENV = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_P2_PUBLISH: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
  NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_SV2_INTELLIGENCE: 'true',
}

function cleanGitEnv() {
  const env = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) env[k] = v
  }
  return env
}

const gitShowCache = new Map()
function readBaseFile(rel) {
  if (gitShowCache.has(rel)) return gitShowCache.get(rel)
  const text = execFileSync('/opt/homebrew/bin/git', ['show', `${BASE_SHA}:${rel}`], {
    cwd: ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  })
  gitShowCache.set(rel, text)
  return text
}

function readWorktreeFile(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

// ---------------------------------------------------------------------------
// Assertion accounting & section runner
// ---------------------------------------------------------------------------
let assertionCount = 0
let sectionsPassed = 0
let sectionsFailed = 0
const sectionResults = []

function check(cond, message) {
  assertionCount += 1
  assert.ok(cond, message)
}

function eq(actual, expected, message) {
  assertionCount += 1
  assert.deepStrictEqual(actual, expected, message)
}

async function runSection(name, fn) {
  const startCount = assertionCount
  try {
    await fn()
    sectionsPassed += 1
    const delta = assertionCount - startCount
    sectionResults.push({ name, status: 'PASS', assertions: delta })
    console.log(`PASS [${name}] (${delta} assertions)`)
  } catch (err) {
    sectionsFailed += 1
    const delta = assertionCount - startCount
    const msg = err instanceof Error ? err.message : String(err)
    sectionResults.push({ name, status: 'FAIL', assertions: delta, error: msg })
    console.error(`FAIL [${name}] (${delta} assertions)\n     ${msg}`)
  }
}

// ---------------------------------------------------------------------------
// Mini React runtime with hooks, effects, nested components, and tree helpers
// ---------------------------------------------------------------------------
const FRAGMENT = Symbol.for('react.fragment')

function createElement(type, props, ...children) {
  const normalized = props ? { ...props } : {}
  if (children.length === 1) normalized.children = children[0]
  else if (children.length > 1) normalized.children = children
  const key = normalized.key ?? null
  if ('key' in normalized) delete normalized.key
  return { $$el: true, type, props: normalized, key }
}

function jsxRuntimeFn(type, props, key) {
  const normalized = props ? { ...props } : {}
  return { $$el: true, type, props: normalized, key: key ?? null }
}

const jsxRuntime = {
  jsx: jsxRuntimeFn,
  jsxs: jsxRuntimeFn,
  jsxDEV: jsxRuntimeFn,
  Fragment: FRAGMENT,
}

class MiniComponent {
  constructor(props) {
    this.props = props
    this.state = {}
  }
  setState(partial) {
    this.state = {
      ...this.state,
      ...(typeof partial === 'function' ? partial(this.state, this.props) : partial),
    }
  }
}

function depsChanged(prev, next) {
  if (!prev || !next) return true
  if (prev.length !== next.length) return true
  for (let i = 0; i < next.length; i += 1) {
    if (!Object.is(prev[i], next[i])) return true
  }
  return false
}

function createHooksRuntime() {
  let activeInstance = null
  let dirty = false
  let idSeq = 0
  const instances = new Map()
  const pendingEffects = []

  function getInstance(pathKey, Component) {
    let inst = instances.get(pathKey)
    if (!inst || inst.Component !== Component) {
      if (inst) cleanupInstance(inst)
      inst = {
        pathKey,
        Component,
        hooks: [],
        cursor: 0,
        classInst: null,
        mounted: true,
      }
      instances.set(pathKey, inst)
    }
    return inst
  }

  function cleanupInstance(inst) {
    inst.mounted = false
    for (const h of inst.hooks) {
      if (h && typeof h.cleanup === 'function') {
        try {
          h.cleanup()
        } catch {
          /* ignore cleanup error */
        }
        h.cleanup = null
      }
    }
  }

  const hooksApi = {
    useState(init) {
      const inst = activeInstance
      const idx = inst.cursor++
      if (!(idx in inst.hooks)) {
        inst.hooks[idx] = { value: typeof init === 'function' ? init() : init }
      }
      const cell = inst.hooks[idx]
      const setter = (next) => {
        const resolved = typeof next === 'function' ? next(cell.value) : next
        if (!Object.is(resolved, cell.value)) {
          cell.value = resolved
          dirty = true
        }
      }
      return [cell.value, setter]
    },
    useRef(init) {
      const inst = activeInstance
      const idx = inst.cursor++
      if (!(idx in inst.hooks)) {
        inst.hooks[idx] = { current: init }
      }
      return inst.hooks[idx]
    },
    useCallback(fn, deps) {
      const inst = activeInstance
      const idx = inst.cursor++
      const prev = inst.hooks[idx]
      if (!prev || depsChanged(prev.deps, deps)) {
        inst.hooks[idx] = { deps, value: fn }
      }
      return inst.hooks[idx].value
    },
    useMemo(fn, deps) {
      const inst = activeInstance
      const idx = inst.cursor++
      const prev = inst.hooks[idx]
      if (!prev || depsChanged(prev.deps, deps)) {
        inst.hooks[idx] = { deps, value: fn() }
      }
      return inst.hooks[idx].value
    },
    useEffect(fn, deps) {
      const inst = activeInstance
      const idx = inst.cursor++
      const prev = inst.hooks[idx]
      if (!prev || depsChanged(prev.deps, deps)) {
        const prevCleanup = prev?.cleanup ?? null
        const cell = { deps, cleanup: prevCleanup }
        inst.hooks[idx] = cell
        pendingEffects.push(() => {
          if (!inst.mounted) return
          if (typeof cell.cleanup === 'function') {
            try {
              cell.cleanup()
            } catch {
              /* ignore cleanup error */
            }
          }
          cell.cleanup = null
          const out = fn()
          if (typeof out === 'function') {
            if (inst.mounted) cell.cleanup = out
            else out()
          }
        })
      }
    },
    useLayoutEffect(fn, deps) {
      return hooksApi.useEffect(fn, deps)
    },
    useId() {
      const inst = activeInstance
      const idx = inst.cursor++
      if (!(idx in inst.hooks)) {
        inst.hooks[idx] = { value: `:r${++idSeq}:` }
      }
      return inst.hooks[idx].value
    },
    createElement,
    Fragment: FRAGMENT,
    Component: MiniComponent,
    Children: {
      toArray(ch) {
        if (ch == null || typeof ch === 'boolean') return []
        return Array.isArray(ch) ? ch.flat(Infinity).filter((x) => x != null && typeof x !== 'boolean') : [ch]
      },
      forEach(ch, fn) {
        for (const item of hooksApi.Children.toArray(ch)) fn(item)
      },
    },
    forwardRef(renderFn) {
      const Wrapped = (props) => renderFn(props, props?.ref ?? null)
      Wrapped.displayName = renderFn.displayName || renderFn.name || 'ForwardRef'
      return Wrapped
    },
    memo(comp) {
      return comp
    },
  }
  hooksApi.default = hooksApi

  function renderNode(node, pathKey, seenPaths) {
    if (node == null || typeof node === 'boolean') return null
    if (typeof node === 'string' || typeof node === 'number') return node
    if (Array.isArray(node)) {
      return node.map((child, idx) =>
        renderNode(child, `${pathKey}[${child?.key ?? idx}]`, seenPaths)
      )
    }
    if (typeof node !== 'object' || !node.$$el) return node

    const { type, props } = node
    if (type === FRAGMENT) {
      return renderNode(props?.children ?? null, `${pathKey}/frag`, seenPaths)
    }
    if (typeof type === 'function') {
      const key = `${pathKey}/${type.displayName || type.name || 'Anon'}${node.key != null ? `#${node.key}` : ''}`
      seenPaths.add(key)
      const inst = getInstance(key, type)
      const prevActive = activeInstance
      activeInstance = inst
      inst.cursor = 0
      let rendered
      try {
        if (type.prototype && typeof type.prototype.render === 'function') {
          if (!inst.classInst) inst.classInst = new type(props)
          inst.classInst.props = props
          rendered = inst.classInst.render()
        } else {
          rendered = type(props)
        }
      } finally {
        activeInstance = prevActive
      }
      return renderNode(rendered, key, seenPaths)
    }
    return {
      $$el: true,
      type,
      key: node.key,
      props: {
        ...props,
        children: renderNode(props?.children ?? null, `${pathKey}/${String(type)}`, seenPaths),
      },
    }
  }

  function flushEffects() {
    while (pendingEffects.length > 0) {
      const fx = pendingEffects.shift()
      fx()
    }
  }

  function reconcile(Component, props, { runEffects = true } = {}) {
    let tree = null
    for (let pass = 0; pass < 16; pass += 1) {
      dirty = false
      const seenPaths = new Set()
      tree = renderNode(createElement(Component, props), 'root', seenPaths)
      for (const [k, inst] of Array.from(instances.entries())) {
        if (!seenPaths.has(k)) {
          cleanupInstance(inst)
          instances.delete(k)
        }
      }
      if (runEffects) flushEffects()
      if (!dirty) return tree
    }
    return tree
  }

  async function settle(Component, props, ticks = 8) {
    let tree = reconcile(Component, props, { runEffects: true })
    for (let i = 0; i < ticks; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      tree = reconcile(Component, props, { runEffects: true })
    }
    return tree
  }

  function unmount() {
    for (const [k, inst] of Array.from(instances.entries())) {
      cleanupInstance(inst)
      instances.delete(k)
    }
    pendingEffects.length = 0
  }

  return {
    React: hooksApi,
    render: reconcile,
    settle,
    unmount,
    flushEffects,
  }
}

function walkTree(tree, out = []) {
  if (tree == null || typeof tree === 'boolean') return out
  if (Array.isArray(tree)) {
    for (const item of tree) walkTree(item, out)
    return out
  }
  if (typeof tree === 'object' && tree.$$el) {
    out.push(tree)
    walkTree(tree.props?.children, out)
  }
  return out
}

function textOf(tree) {
  if (tree == null || typeof tree === 'boolean') return ''
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
  if (Array.isArray(tree)) return tree.map(textOf).join(' ').replace(/\s+/g, ' ').trim()
  if (typeof tree === 'object' && tree.$$el) return textOf(tree.props?.children)
  return ''
}

function serializeTree(tree) {
  return JSON.stringify(tree, (key, value) => {
    if (key === 'children' && Array.isArray(value)) {
      return value.filter((x) => x !== null && x !== undefined && x !== false)
    }
    if (typeof value === 'function') return '[fn]'
    if (typeof value === 'symbol') return `[sym:${String(value)}]`
    if (value && typeof value === 'object' && 'current' in value && Object.keys(value).length === 1) {
      return '[ref]'
    }
    return value
  })
}

function findNodes(tree, pred) {
  return walkTree(tree).filter(pred)
}

// ---------------------------------------------------------------------------
// Transpile + VM loader (supports worktree OR base SHA, bare VM without process)
// ---------------------------------------------------------------------------
const compileCache = new Map()

function compileTs(source, rel) {
  const key = `${rel}\0${source}`
  if (compileCache.has(key)) return compileCache.get(key)
  const out = ts.transpileModule(source, {
    fileName: rel,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(
    errors.length,
    0,
    `TS transpile error in ${rel}: ${errors.map((e) => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`
  )
  compileCache.set(key, out.outputText)
  return out.outputText
}

function createModuleLoader({
  sourceReader = readWorktreeFile,
  env = {},
  bareVm = false,
  stubs = {},
  globals = {},
  reactRuntime = null,
}) {
  const cache = new Map()

  function resolveLocal(spec, fromRel) {
    const base = spec.startsWith('@/')
      ? path.join(ROOT, spec.slice(2))
      : path.resolve(ROOT, path.dirname(fromRel), spec)
    for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      const full = base + suffix
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        return path.relative(ROOT, full)
      }
    }
    throw new Error(`Unresolved import ${spec} from ${fromRel}`)
  }

  function load(rel) {
    if (cache.has(rel)) return cache.get(rel)
    const source = sourceReader(rel)
    const js = compileTs(source, rel)
    const mod = { exports: {} }
    cache.set(rel, mod.exports)

    const requireFn = (spec) => {
      if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec]
      if (spec === 'react' && reactRuntime) return reactRuntime.React
      if (spec === 'react/jsx-runtime' || spec === 'react/jsx-dev-runtime') return jsxRuntime
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) {
        return load(resolveLocal(spec, rel))
      }
      throw new Error(`Unstubbed external import "${spec}" in ${rel}`)
    }

    const ctx = {
      module: mod,
      exports: mod.exports,
      require: requireFn,
      console,
      URL,
      Headers,
      Response,
      Request,
      AbortController,
      AbortSignal,
      Buffer,
      Uint8Array,
      TextEncoder,
      TextDecoder,
      setTimeout,
      clearTimeout,
      Promise,
      Date,
      Math,
      JSON,
      Map,
      Set,
      Object,
      Array,
      Number,
      String,
      Boolean,
      Error,
      TypeError,
      Symbol,
      encodeURIComponent,
      decodeURIComponent,
      ...globals,
    }
    if (!bareVm && !Object.prototype.hasOwnProperty.call(globals, 'process')) {
      ctx.process = { env: { ...env } }
    }

    vm.runInNewContext(js, ctx, { filename: rel })
    cache.set(rel, mod.exports)
    return mod.exports
  }

  return { load }
}

// ---------------------------------------------------------------------------
// Shared UI stubs (lightweight, faithful DOM elements for behavioral assertions)
// ---------------------------------------------------------------------------
const lucideStub = new Proxy(
  {},
  {
    get: (_t, name) => {
      if (name === '__esModule') return true
      const Icon = (props) => createElement('svg', { 'data-icon': String(name), ...props })
      Icon.displayName = `Icon(${String(name)})`
      return Icon
    },
  }
)

function makeUiStubs({ toastLog = [], copyLog = [] } = {}) {
  const passthrough = (tag, roleName) => {
    const Comp = ({ children, asChild, ...rest }) =>
      createElement(tag, { 'data-ui': roleName, ...rest }, children)
    Comp.displayName = roleName
    return Comp
  }
  const Switch = ({ id, checked, onCheckedChange, disabled, ...rest }) =>
    createElement('button', {
      type: 'button',
      role: 'switch',
      id,
      'aria-checked': String(Boolean(checked)),
      disabled: Boolean(disabled),
      onClick: () => {
        if (!disabled && typeof onCheckedChange === 'function') onCheckedChange(!checked)
      },
      ...rest,
    })
  Switch.displayName = 'Switch'

  const Tabs = ({ value, defaultValue, onValueChange, children, ...rest }) =>
    createElement(
      'div',
      { 'data-ui': 'Tabs', 'data-active-tab': value ?? defaultValue ?? '', onValueChange, ...rest },
      children
    )
  const TabsList = passthrough('div', 'TabsList')
  const TabsTrigger = ({ value, disabled, children, ...rest }) =>
    createElement(
      'button',
      { type: 'button', role: 'tab', 'data-tab-value': value, disabled: Boolean(disabled), ...rest },
      children
    )
  const TabsContent = ({ value, children, ...rest }) =>
    createElement('div', { role: 'tabpanel', 'data-tab-content': value, ...rest }, children)

  const Dialog = ({ open, onOpenChange, children }) =>
    open ? createElement('div', { role: 'dialog', 'data-dialog-open': 'true', onOpenChange }, children) : null
  const Select = ({ value, onValueChange, disabled, children }) =>
    createElement('div', { 'data-ui': 'Select', 'data-value': value, disabled, onValueChange }, children)

  const DropdownMenu = ({ children }) => createElement('div', { 'data-ui': 'DropdownMenu' }, children)
  const DropdownMenuTrigger = ({ children }) => createElement('div', { 'data-ui': 'DropdownMenuTrigger' }, children)
  const DropdownMenuContent = ({ children }) => createElement('div', { 'data-ui': 'DropdownMenuContent' }, children)
  const DropdownMenuItem = ({ children }) => createElement('div', { 'data-ui': 'DropdownMenuItem' }, children)

  return {
    'lucide-react': lucideStub,
    'next/link': {
      __esModule: true,
      default: ({ href, children, ...rest }) => createElement('a', { href, ...rest }, children),
    },
    '@/components/ui/button': {
      Button: ({ children, asChild, ...rest }) => createElement('button', { type: rest.type ?? 'button', ...rest }, children),
    },
    '@/components/ui/label': { Label: passthrough('label', 'Label') },
    '@/components/ui/input': { Input: (props) => createElement('input', props) },
    '@/components/ui/textarea': { Textarea: (props) => createElement('textarea', props) },
    '@/components/ui/switch': { Switch },
    '@/components/ui/tabs': { Tabs, TabsList, TabsTrigger, TabsContent },
    '@/components/ui/dialog': {
      Dialog,
      DialogContent: passthrough('div', 'DialogContent'),
      DialogDescription: passthrough('p', 'DialogDescription'),
      DialogFooter: passthrough('div', 'DialogFooter'),
      DialogHeader: passthrough('div', 'DialogHeader'),
      DialogTitle: passthrough('h2', 'DialogTitle'),
    },
    '@/components/ui/select': {
      Select,
      SelectContent: passthrough('div', 'SelectContent'),
      SelectItem: ({ value, children }) => createElement('option', { value }, children),
      SelectTrigger: passthrough('button', 'SelectTrigger'),
      SelectValue: passthrough('span', 'SelectValue'),
    },
    '@/components/ui/dropdown-menu': {
      DropdownMenu,
      DropdownMenuContent,
      DropdownMenuItem,
      DropdownMenuTrigger,
    },
    '@/hooks/use-toast': {
      useToast: () => ({ toast: (entry) => toastLog.push(entry) }),
    },
    '@/hooks/use-copy-to-clipboard': {
      useCopyToClipboard: () => ({
        copied: false,
        copy: async (text) => {
          copyLog.push(text)
          return true
        },
      }),
    },
    '@/lib/utils': { cn: (...xs) => xs.filter(Boolean).join(' ') },
  }
}

function makeFakeAudioClass(audioLog) {
  return class FakeAudio {
    constructor(src) {
      this.src = src
      this.paused = false
      this.currentTime = 0
      this.listeners = {}
      audioLog.push({ src, instance: this })
    }
    addEventListener(type, fn) {
      ;(this.listeners[type] ||= []).push(fn)
    }
    play() {
      this.played = true
      return Promise.resolve()
    }
    pause() {
      this.paused = true
    }
  }
}

function makeFakeDocument() {
  const listeners = new Map()
  const doc = {
    fullscreenElement: null,
    documentElement: {
      classList: { contains: () => false },
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
    dispatch(type) {
      for (const fn of listeners.get(type) ?? []) fn()
    },
    exitFullscreen: async () => {
      doc.fullscreenElement = null
      doc.dispatch('fullscreenchange')
    },
  }
  return doc
}

function makeSampleRecord(overrides = {}) {
  return {
    id: 'pub_old_1',
    slug: 'old-recorded-deck',
    sessionId: 'sess_old_1',
    sourcePresentationId: 'pres_old_1',
    snapshotPresentationId: 'snap_old_1',
    title: 'Quarterly Review',
    slideCount: 4,
    visibility: 'unlisted',
    hasPasscode: false,
    allowPdf: true,
    allowPptx: true,
    qaEnabled: true,
    qaAutoAnswer: false,
    qaCorpusStatus: 'ready',
    narrationEnabled: true,
    narrationBudgetMinutes: 20,
    qaReserveMinutes: 4,
    publishedAt: '2026-12-01T10:00:00.000Z',
    republishedAt: null,
    revokedAt: null,
    viewCount: 12,
    sourceUpdatedAt: '2026-12-01T09:59:00.000Z',
    publicUrl: 'https://deckster.xyz/p/old-recorded-deck',
    ...overrides,
  }
}

const FAKE_PLAYABLE_MANIFEST = {
  voiceName: 'Ava',
  slides: [
    { slideId: 's1', index: 0, full: 'seg-1', compressed: 'seg-1c', fullDurationMs: 12000, compressedDurationMs: 6000, stale: false },
    { slideId: 's2', index: 1, full: 'seg-2', compressed: 'seg-2c', fullDurationMs: 10000, compressedDurationMs: 5000, stale: false },
  ],
  closing: 'seg-close',
  closingDurationMs: 4000,
  speaksAnswers: true,
  missing: 0,
  totalDurationMs: 26000,
  budget: { totalMinutes: 20, qaReserveMinutes: 4, narrationMinutes: 16, compressedMinutes: 9 },
  qaEnabled: true,
}

// ---------------------------------------------------------------------------
// SECTION 1: Switch discipline, zero RECORDED_VOICE draft flag, bare-VM safety
// ---------------------------------------------------------------------------
await runSection('1. Switch discipline, single positive literal flag, untouched boundaries', async () => {
  for (const rel of ALL_AUTHORIZED_PRODUCT_FILES) {
    const src = readWorktreeFile(rel)
    check(
      src.includes('process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED'),
      `${rel} must read literal process.env.NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED`
    )
    check(
      !/RECORDED_VOICE/.test(src),
      `${rel} must NOT contain the superseded opposite RECORDED_VOICE flag`
    )
  }

  // Verify untouched boundaries remain untouched vs b842a39f (peeling Piece 165 exact hunks on app/p/[slug]/page.tsx)
  const { stripUnpublish165Later } = await import('./studio-165-unpublish-strip.mjs')
  for (const untouched of [
    'app/api/narration/speak/route.ts',
    'app/api/narration/script/route.ts',
    'components/slide-notes-panel.tsx',
    'app/api/publish/by-session/[sessionId]/route.ts',
    'app/p/[slug]/page.tsx',
  ]) {
    eq(stripUnpublish165Later(untouched, readWorktreeFile(untouched)), readBaseFile(untouched), `${untouched} must remain untouched`)
  }

  // Verify Piece 081 guards stay intact
  for (const rel of [
    'components/settings/profile-companions-section.tsx',
    'components/publish-dialog.tsx',
    'components/published-viewer.tsx',
  ]) {
    check(
      readWorktreeFile(rel).includes('NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED'),
      `${rel} must preserve Piece 081 untouched`
    )
  }

  // Verify bare-VM loading (process undefined) succeeds with default OFF for all 16 files
  const bareRouteStubs = {
    'next/server': {
      NextResponse: { json: (body, init = {}) => ({ status: init.status ?? 200, body, headers: new Headers(init.headers) }) },
      NextRequest: class {},
      after: () => {},
    },
    'next-auth': { getServerSession: async () => null },
    'next/headers': { cookies: async () => ({ get: () => undefined }) },
    '@/lib/auth-options': { authOptions: {} },
    '@/lib/api-hardening': { requireApprovedUser: async () => null, passcodeLengthPlausible: () => true },
    '@/lib/api-hardening-core': { passcodeLengthPlausible: () => true, UNLOCK_MAX_PASSCODE_LENGTH: 128 },
    '@/lib/prisma': { prisma: {} },
    '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
    '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => 'https://layout.test' },
    '@/lib/publish/slug': { generateSlug: () => 'slug-1' },
    '@/lib/publish/passcode': { hashPasscode: (s) => `hash:${s}`, MIN_PASSCODE_LENGTH: 6, unlockCookieName: () => 'c', verifyUnlockCookie: () => false },
    '@/lib/publish/layout': {
      copyPublishedSnapshot: async () => null,
      deletePresentationSnapshot: async () => ({ ok: true }),
      getLayoutServiceBaseUrl: () => 'https://layout.test',
      getPresentationUpdatedAt: async () => null,
      getPresentationUpdatedAtWithRetry: async () => null,
      getSnapshotSlideCountWithRetry: async () => 3,
      isStudioFrozenRotationEnabled: () => false,
      resolveStalenessBaseline: () => null,
      retryDeleteStaleSnapshots: async () => [],
      snapshotPresentation: async () => ({ snapshotId: 'snap-1' }),
    },
    '@/lib/publish/serialize': { isPublishVisibility: () => true, serializePublishedDeck: (d) => d },
    '@/lib/studio-p2-publish': { linkOriginOf: () => undefined },
    '@/lib/publish/qa-corpus': { isLegacyCorpusStatus: () => false, refreshQaCorpus: async () => {}, teardownQaCorpus: async () => {} },
    '@/lib/publish/qa-limits': { clampVisitorBurst: (n) => n, clampVisitorDaily: (n) => n },
    '@/lib/publish/qa': { isQaBackendConfigured: () => false },
    '@/lib/studio-deck-bindings': {
      deckBindingsReadMode: () => 'off',
      findOwnedSessionByBoundFinalPresentation: async () => null,
      noteDeckBindingShadow: () => {},
      resolveAuthoritativeSlotPresentationId: async () => 'pres-1',
    },
    '@/lib/layout-service-client': { getPresentation: async () => ({ slides: [] }), getLayoutServiceUrl: () => 'https://layout.test' },
    '@/lib/narration/voices': { NARRATION_VOICES: [], DEFAULT_VOICE_ID: 'ava', getVoice: () => ({ id: 'ava', name: 'Ava', costPerMinuteUsd: 0.01, responseFormat: 'mp3', model: 'm', providerVoice: 'v' }), canSpeakLiveAnswers: () => true, isKnownVoiceId: () => true },
    '@/lib/narration/tts': { synthesize: async () => ({}), isNarrationConfigured: () => false, billedCostUsd: async () => null, PCM_SAMPLE_RATE: 24000, PCM_BYTES_PER_SAMPLE: 2 },
    '@/lib/narration/wav': { pcmToWav: (b) => b },
    '@/lib/narration/media-store': { contentKey: () => 'k', getMedia: async () => null, putMedia: async () => ({ ok: true }), mediaStoreStatus: async () => ({ ok: true }), voiceSamplePath: () => 'p' },
    '@/lib/narration/voice-store': { getSessionVoiceId: async () => ({ voiceId: 'ava', persisted: true }), setSessionVoiceId: async () => ({ persisted: true, found: true }) },
    '@/lib/narration/segments': { findReadySegment: async () => null, recordSegment: async () => {}, segmentPath: () => 'p', deckSegmentSummary: async () => ({}) },
    '@/lib/narration/manifest': { buildManifest: async () => ({ slides: [] }) },
    '@/lib/narration/budget': { resolveBudget: () => null },
    '@/lib/narration/model-router': { narrationCallContext: () => undefined },
    '@/lib/narration/spoken': { DEFAULT_CLOSING_LINE: 'Thanks' },
    '@/lib/wallet': { debitWallet: async () => {}, InsufficientFundsError: class extends Error {} },
  }

  for (const rel of [...AUTHORIZED_PUBLISH_ROUTES, ...AUTHORIZED_NARRATION_ROUTES]) {
    const loader = createModuleLoader({ bareVm: true, stubs: bareRouteStubs })
    const mod = loader.load(rel)
    check(typeof mod === 'object' && mod !== null, `${rel} loads cleanly in bare VM without process`)
  }
})

// ---------------------------------------------------------------------------
// SECTION 2: PublishedViewer (ON) — old & new links, zero manifest/presenter,
//            silent fullscreen, manual nav, Q&A ON & OFF, waiting state
// ---------------------------------------------------------------------------
await runSection('2. PublishedViewer ON: zero manifest fetch, never mounts audio presenter, preserves silent fullscreen/nav/Q&A', async () => {
  for (const scenario of [
    { label: 'old recorded link + Q&A ON + v4', qaEnabled: true, initialFaq: [], env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' } },
    { label: 'old recorded link + Q&A OFF with FAQ + classic', qaEnabled: false, initialFaq: [{ id: 'f1', question: 'Q?', answer: 'A.', citations: [], approvedByName: 'Owner', approvedAt: '2026-12-01T00:00:00Z' }], env: { [FLAG]: 'true' } },
    { label: 'new silent link + Q&A OFF + no FAQ', qaEnabled: false, initialFaq: [], env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' } },
  ]) {
    const fetchCalls = []
    const audioLog = []
    let presenterMounts = 0
    let qaPanelMounts = 0
    const doc = makeFakeDocument()
    const runtime = createHooksRuntime()
    const FakePresenter = (props) => {
      presenterMounts += 1
      return createElement('div', { 'data-audio-presenter': 'mounted', ...props })
    }
    const FakeQaPanel = (props) => {
      qaPanelMounts += 1
      return createElement('aside', { 'data-qa-panel': 'mounted', 'data-qa-open': String(props.open), 'data-qa-enabled': String(props.qaEnabled) })
    }

    const loader = createModuleLoader({
      env: scenario.env,
      reactRuntime: runtime,
      globals: {
        document: doc,
        Audio: makeFakeAudioClass(audioLog),
        fetch: async (url, init) => {
          fetchCalls.push({ url: String(url), method: init?.method ?? 'GET' })
          if (String(url).includes('/api/narration/manifest')) {
            return { ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST }
          }
          return { ok: true, status: 200, json: async () => ({}) }
        },
      },
      stubs: {
        ...makeUiStubs(),
        '@/components/published-presenter': { PublishedPresenter: FakePresenter },
        '@/components/published-qa-panel': {
          PublishedQaPanel: FakeQaPanel,
          useUnreadThreadCount: () => (scenario.qaEnabled ? 2 : 0),
        },
        '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
        '@/components/publish/floating-presenter-tile': { FloatingPresenterTile: () => null },
        '@/lib/studio-comp4-helper-qa': { STUDIO_COMP4_HELPER_QA_ENABLED: false, shouldUseCompanionQaHelper: () => false },
        '@/components/publish/companion-qa-helper': { CompanionQaHelper: () => null },
      },
    })

    const { PublishedViewer } = loader.load('components/published-viewer.tsx')
    const props = {
      title: 'Quarterly Review',
      slug: 'old-recorded-deck',
      layoutBaseUrl: 'https://layout.test',
      snapshotPresentationId: 'snap_old_1',
      slideCount: 4,
      allowPdf: true,
      allowPptx: true,
      ownerName: 'Alex',
      qaEnabled: scenario.qaEnabled,
      initialFaq: scenario.initialFaq,
    }

    // Initial render (waiting state) + settled effects
    const tree = await runtime.settle(PublishedViewer, props)

    const narrationFetches = fetchCalls.filter((c) => c.url.includes('/api/narration/'))
    eq(narrationFetches.length, 0, `${scenario.label}: must make ZERO /api/narration/* fetches, got ${JSON.stringify(narrationFetches)}`)
    eq(audioLog.length, 0, `${scenario.label}: must make ZERO Audio instantiations`)
    eq(presenterMounts, 0, `${scenario.label}: must NEVER mount PublishedPresenter`)

    // Must NOT render narrated "Present this deck" button; MUST render silent fullscreen Present button
    const narratedButtons = findNodes(tree, (n) => n.type === 'button' && n.props?.title === 'Present this deck')
    eq(narratedButtons.length, 0, `${scenario.label}: must not render narrated Present button`)

    const fullscreenButtons = findNodes(tree, (n) => n.type === 'button' && n.props?.title === 'Present fullscreen')
    eq(fullscreenButtons.length, 1, `${scenario.label}: must render silent fullscreen Present button`)

    // Manual navigation iframe stays intact
    const iframes = findNodes(tree, (n) => n.type === 'iframe')
    eq(iframes.length, 1, `${scenario.label}: read-only slide iframe must remain mounted`)
    check(
      iframes[0].props.src === 'https://layout.test/p/snap_old_1?viewOnly=true',
      `${scenario.label}: iframe URL preserved (${iframes[0].props.src})`
    )

    // Q&A ON / FAQ preservation
    const expectQa = scenario.qaEnabled || scenario.initialFaq.length > 0
    const askButtons = findNodes(
      tree,
      (n) =>
        n.type === 'button' &&
        (n.props?.title === 'Ask a question about this deck' || n.props?.title === 'Read answered questions')
    )
    eq(askButtons.length, expectQa ? 1 : 0, `${scenario.label}: Q&A Ask button preserved`)
    check(expectQa ? qaPanelMounts > 0 : qaPanelMounts === 0, `${scenario.label}: PublishedQaPanel matches qaAvailable`)

    // Toggle silent fullscreen on & off -> still zero narration fetches and presenter mounts
    doc.fullscreenElement = { tagName: 'DIV' }
    doc.dispatch('fullscreenchange')
    const fsTree = runtime.render(PublishedViewer, props)
    const exitButtons = findNodes(fsTree, (n) => n.type === 'button' && n.props?.title === 'Exit fullscreen')
    eq(exitButtons.length, 1, `${scenario.label}: silent fullscreen Exit button works`)
    eq(presenterMounts, 0, `${scenario.label}: fullscreen never mounts PublishedPresenter`)
    eq(fetchCalls.filter((c) => c.url.includes('/api/narration/')).length, 0, `${scenario.label}: fullscreen triggers zero narration requests`)

    runtime.unmount()
  }
})

// ---------------------------------------------------------------------------
// SECTION 3: SlideScriptPreview ON — hidden inside component before any effects,
//            SlideNotesPanel notes & script editing preserved
// ---------------------------------------------------------------------------
await runSection('3. SlideScriptPreview ON: hidden before effects (0 fetches), notes & script editing preserved', async () => {
  const fetchCalls = []
  const audioLog = []
  const runtime = createHooksRuntime()
  const loader = createModuleLoader({
    env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' },
    reactRuntime: runtime,
    globals: {
      Audio: makeFakeAudioClass(audioLog),
      fetch: async (url) => {
        fetchCalls.push(String(url))
        return { ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST }
      },
    },
    stubs: makeUiStubs(),
  })

  const { SlideScriptPreview } = loader.load('components/slide-script-preview.tsx')
  const tree1 = await runtime.settle(SlideScriptPreview, {
    presentationId: 'pres_old_1',
    slideId: 's1',
    refreshToken: 1,
  })
  eq(tree1, null, 'SlideScriptPreview must return null when ON')
  eq(fetchCalls.length, 0, `SlideScriptPreview must make ZERO fetches on mount, got ${JSON.stringify(fetchCalls)}`)

  // Bump refreshToken and change slideId -> still zero fetches and null
  const tree2 = await runtime.settle(SlideScriptPreview, {
    presentationId: 'pres_old_1',
    slideId: 's2',
    refreshToken: 2,
  })
  eq(tree2, null, 'SlideScriptPreview stays null after refreshToken/slideId change')
  eq(fetchCalls.length, 0, 'SlideScriptPreview must make ZERO fetches on slide/refresh change')
  eq(audioLog.length, 0, 'SlideScriptPreview must never instantiate Audio')
  runtime.unmount()

  // Untouched SlideNotesPanel mounts real SlideScriptPreview — notes & script textareas still work, ZERO narration fetches!
  const panelFetches = []
  const panelRuntime = createHooksRuntime()
  const storage = new Map([
    ['deckster.notesPanel.collapsed', 'false'],
    ['deckster.notesPanel.tab', 'script'],
  ])
  const panelLoader = createModuleLoader({
    env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' },
    reactRuntime: panelRuntime,
    globals: {
      window: {
        localStorage: {
          getItem: (k) => storage.get(k) ?? null,
          setItem: (k, v) => storage.set(k, String(v)),
        },
        addEventListener: () => {},
        removeEventListener: () => {},
      },
      Audio: makeFakeAudioClass(audioLog),
      fetch: async (url) => {
        panelFetches.push(String(url))
        return { ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST }
      },
    },
    stubs: {
      ...makeUiStubs(),
      '@/lib/layout-service-client': {
        getPresentation: async () => ({
          updated_at: '2026-12-01T10:00:00Z',
          slides: [{ slide_id: 's1', script: 'Initial spoken script', speaker_notes: 'Initial speaker notes', references: [] }],
        }),
        updateSlideNarration: async () => ({ updated_at: '2026-12-01T10:01:00Z' }),
      },
      '@/components/deck-qa-inbox': { DeckQaInbox: () => createElement('div', { 'data-qa-inbox': '1' }) },
      '@/lib/chat-element-edit-wire': { CHAT_ELEMENT_EDIT_ENABLED: false, NOTES_UPDATED_EVENT: 'notes-updated' },
    },
  })

  const { SlideNotesPanel } = panelLoader.load('components/slide-notes-panel.tsx')
  const panelTree = await panelRuntime.settle(SlideNotesPanel, {
    presentationId: 'pres_old_1',
    sessionId: 'sess_old_1',
    currentSlideIndex: 0,
    slideStructure: { slides: [{ slide_id: 's1', speaker_notes: 'Initial speaker notes' }] },
  })
  const narrationFetches = panelFetches.filter((u) => u.includes('/api/narration/'))
  eq(narrationFetches.length, 0, `SlideNotesPanel must make ZERO /api/narration/* fetches, got ${JSON.stringify(narrationFetches)}`)
  const scriptArea = findNodes(panelTree, (n) => n.type === 'textarea' && n.props?.['aria-label'] === 'Slide script')
  const notesArea = findNodes(panelTree, (n) => n.type === 'textarea' && n.props?.['aria-label'] === 'Speaker notes')
  eq(scriptArea.length, 1, 'Slide script editor textarea must remain editable')
  eq(notesArea.length, 1, 'Speaker notes editor textarea must remain editable')
  eq(scriptArea[0].props.value, 'Initial spoken script', 'Slide script value preserved')
  eq(notesArea[0].props.value, 'Initial speaker notes', 'Speaker notes value preserved')
  check(!textOf(panelTree).includes('Hear this slide'), 'No script preview playback prompt in SlideNotesPanel')
  check(!textOf(panelTree).includes('Checking for a recording'), 'No script preview waiting state in SlideNotesPanel')
  panelRuntime.unmount()
})

// ---------------------------------------------------------------------------
// SECTION 4: PublishWizard, PublishRecordReview, PublishCapabilityRows,
//            NarrationVoicePicker, PublishSessionControls, PublishDialog (ON)
// ---------------------------------------------------------------------------
await runSection('4. Publish Wizard, Management, useP2ManageFacts & Controls ON: zero narration UI/estimates/voice/manifest/script/render', async () => {
  const onEnv = { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' }

  // 4a. PublishWizard (initial publish AND republishing an OLD recorded deck)
  for (const mode of [
    { name: 'v4+P2 new deck', env: onEnv, record: null },
    { name: 'v4+P2 republish old recorded deck', env: onEnv, record: makeSampleRecord({ narrationEnabled: true }) },
    { name: 'classic republish old recorded deck', env: { [FLAG]: 'true' }, record: makeSampleRecord({ narrationEnabled: true }) },
  ]) {
    const fetchCalls = []
    const audioLog = []
    const publishedPayloads = []
    const runtime = createHooksRuntime()
    const loader = createModuleLoader({
      env: mode.env,
      reactRuntime: runtime,
      globals: {
        Audio: makeFakeAudioClass(audioLog),
        fetch: async (url) => {
          fetchCalls.push(String(url))
          return { ok: true, status: 200, json: async () => ({}) }
        },
      },
      stubs: {
        ...makeUiStubs(),
        '@/components/studio-publish-preview': { StudioPublishPreview: () => createElement('div', { 'data-preview': '1' }) },
      },
    })
    const { PublishWizard } = loader.load('components/publish-wizard.tsx')
    const baseProps = {
      sessionId: 'sess_old_1',
      slideCount: 4,
      record: mode.record,
      busy: false,
      progress: null,
      onPublish: (c) => publishedPayloads.push(c),
      onCancel: () => {},
    }

    // Step 0: Audience
    const tree0 = await runtime.settle(PublishWizard, baseProps)
    const stepperText = textOf(findNodes(tree0, (n) => n.type === 'ol')[0])
    check(stepperText.includes('Audience') && stepperText.includes('Questions') && stepperText.includes('Review'), `${mode.name}: Audience, Questions, Review steps present`)
    check(!stepperText.includes('Narration'), `${mode.name}: Narration step MUST be omitted from stepper, got "${stepperText}"`)

    // Click Next -> Step 1: Questions
    const nextBtn0 = findNodes(tree0, (n) => n.type === 'button' && textOf(n).includes('Next'))[0]
    check(Boolean(nextBtn0), `${mode.name}: Next button on Audience step`)
    nextBtn0.props.onClick()
    const tree1 = await runtime.settle(PublishWizard, baseProps)
    check(textOf(tree1).includes('Should it answer questions?'), `${mode.name}: Step 2 is Questions`)

    // Click Next -> Step 2 (Review — Narration completely skipped!)
    const nextBtn1 = findNodes(tree1, (n) => n.type === 'button' && textOf(n).includes('Next'))[0]
    check(Boolean(nextBtn1), `${mode.name}: Next button on Questions step`)
    check(!textOf(nextBtn1).includes('Narration'), `${mode.name}: Next button must say Review, not Narration ("${textOf(nextBtn1)}")`)
    nextBtn1.props.onClick()
    const tree2 = await runtime.settle(PublishWizard, baseProps)
    const reviewText = textOf(tree2)
    check(reviewText.includes('Ready to publish'), `${mode.name}: lands directly on Review step`)
    check(!reviewText.includes('Narrate this deck'), `${mode.name}: omits Narrate this deck`)
    check(!reviewText.includes('Write the script now'), `${mode.name}: omits Write the script now`)
    check(!reviewText.includes('Record the narration now'), `${mode.name}: omits Record the narration now`)
    check(!reviewText.includes('Narrated run'), `${mode.name}: omits Narrated run capability row`)
    check(!reviewText.includes('Narration'), `${mode.name}: omits Narration summary row in Review ("${reviewText}")`)

    // Submit Publish / Republish
    const submitBtn = findNodes(tree2, (n) => n.type === 'button' && (textOf(n) === 'Publish' || textOf(n) === 'Republish'))[0]
    check(Boolean(submitBtn), `${mode.name}: Publish/Republish submit button present`)
    submitBtn.props.onClick()
    eq(publishedPayloads.length, 1, `${mode.name}: onPublish invoked once`)
    eq(publishedPayloads[0].narrationEnabled, false, `${mode.name}: submitted narrationEnabled is false`)
    eq(publishedPayloads[0].writeScript, false, `${mode.name}: submitted writeScript is false`)
    eq(publishedPayloads[0].recordNarration, false, `${mode.name}: submitted recordNarration is false`)
    eq(fetchCalls.length, 0, `${mode.name}: ZERO network calls during wizard`)
    eq(audioLog.length, 0, `${mode.name}: ZERO Audio calls during wizard`)
    runtime.unmount()
  }

  // 4b. Direct defense-in-depth mount of PublishRecordReview & NarrationVoicePicker -> null + 0 fetches
  {
    const fetchCalls = []
    const audioLog = []
    const runtime = createHooksRuntime()
    const loader = createModuleLoader({
      env: onEnv,
      reactRuntime: runtime,
      globals: {
        Audio: makeFakeAudioClass(audioLog),
        fetch: async (url) => {
          fetchCalls.push(String(url))
          return { ok: true, status: 200, json: async () => ({ voices: [], effectiveVoiceId: 'ava' }) }
        },
      },
      stubs: makeUiStubs(),
    })
    const { PublishRecordReview } = loader.load('components/publish-p2.tsx')
    const { NarrationVoicePicker } = loader.load('components/narration-voice-picker.tsx')
    const prr = await runtime.settle(PublishRecordReview, {
      deckSessionId: 'sess_old_1',
      deckSlides: 4,
      budget: { narrationMinutes: 16, compressedMinutes: 9 },
      scriptOn: true,
      recordOn: true,
      busyNow: false,
      onScriptToggle: () => {},
      onRecordToggle: () => {},
      onConsent: () => {},
    })
    eq(prr, null, 'PublishRecordReview must return null when ON')
    const nvp = await runtime.settle(NarrationVoicePicker, {
      sessionId: 'sess_old_1',
      slideCount: 4,
      slug: 'old-recorded-deck',
      hasBudget: true,
    })
    eq(nvp, null, 'NarrationVoicePicker must return null when ON')
    eq(fetchCalls.length, 0, `Direct PublishRecordReview + NarrationVoicePicker must make ZERO fetches, got ${JSON.stringify(fetchCalls)}`)
    eq(audioLog.length, 0, 'Direct NarrationVoicePicker must never create Audio')
    runtime.unmount()
  }

  // 4c. PublishDialog Manage view + Waiting state + useP2ManageFacts + runWizard + 052 cleanup
  {
    const fetchCalls = []
    const audioLog = []
    const toastLog = []
    let resolveInitialLoad
    const initialLoadPromise = new Promise((res) => { resolveInitialLoad = res })
    const oldRecordedDeck = makeSampleRecord({ narrationEnabled: true, qaEnabled: true })
    const runtime = createHooksRuntime()

    const loader = createModuleLoader({
      env: onEnv,
      reactRuntime: runtime,
      globals: {
        Audio: makeFakeAudioClass(audioLog),
        fetch: async (url, init = {}) => {
          const u = String(url)
          const method = init.method ?? 'GET'
          const body = init.body ? JSON.parse(init.body) : undefined
          fetchCalls.push({ url: u, method, body })
          if (u === '/api/publish/by-session/sess_old_1') {
            return initialLoadPromise
          }
          if (u === '/api/publish/by-session/sess_old_1?checkStale=1') {
            return { ok: true, status: 200, json: async () => ({ staleness: 'current', currentSlideCount: 4 }) }
          }
          if (u === '/api/publish/old-recorded-deck/questions?summary=1') {
            return { ok: true, status: 200, json: async () => ({ totalCount: 5, unansweredCount: 2 }) }
          }
          if (u.includes('/api/narration/manifest')) {
            return { ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST }
          }
          if (u === '/api/publish' && method === 'POST') {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                deck: { ...oldRecordedDeck, narrationEnabled: false },
                snapshotDeleted: false,
                pendingCleanupCount: 1,
                cleanupError: 'Old access may still work. Retry removal.',
              }),
            }
          }
          if (u === '/api/publish/old-recorded-deck' && method === 'PATCH') {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                deck: { ...oldRecordedDeck, ...body, narrationEnabled: false },
                snapshotDeleted: body?.retryCleanup ? true : undefined,
                pendingCleanupCount: body?.retryCleanup ? 0 : undefined,
              }),
            }
          }
          return { ok: true, status: 200, json: async () => ({}) }
        },
      },
      stubs: {
        ...makeUiStubs({ toastLog }),
        '@/components/publish-qa-settings': { PublishQaSettings: () => createElement('div', { 'data-qa-settings': '1' }) },
        '@/components/studio-publish-preview': { StudioPublishPreview: () => createElement('div', { 'data-preview': '1' }) },
        '@/lib/studio-top-bar-v2': { STUDIO_TOP_BAR_V2_ENABLED: false },
        '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
        '@/components/publish/floating-presenter-tile': { PublishCompanionOptInSwitches: () => createElement('div', { 'data-comp3': '1' }) },
      },
    })

    const { PublishDialog } = loader.load('components/publish-dialog.tsx')
    const dialogProps = {
      open: true,
      onOpenChange: () => {},
      sessionId: 'sess_old_1',
      deckTitle: 'Quarterly Review',
      slideCount: 4,
    }

    // Waiting state while pass-1 load is pending -> ZERO narration/manifest requests
    const waitingTree = await runtime.settle(PublishDialog, dialogProps, 3)
    check(textOf(waitingTree).includes('Loading publish settings'), 'PublishDialog shows waiting state before record loads')
    eq(
      fetchCalls.filter((c) => c.url.includes('/api/narration/')).length,
      0,
      'PublishDialog waiting state must make ZERO /api/narration/* fetches'
    )

    // Resolve record load with an OLD recorded deck (narrationEnabled: true, qaEnabled: true)
    resolveInitialLoad({ ok: true, status: 200, json: async () => ({ deck: oldRecordedDeck }) })
    const manageTree = await runtime.settle(PublishDialog, dialogProps)

    // useP2ManageFacts MUST fetch questions?summary=1 AND MUST SKIP /api/narration/manifest!
    const questionFetches = fetchCalls.filter((c) => c.url.includes('/questions?summary=1'))
    const narrationFetches = fetchCalls.filter((c) => c.url.includes('/api/narration/'))
    eq(questionFetches.length, 1, 'useP2ManageFacts must still fetch question counts')
    eq(narrationFetches.length, 0, `Manage view must make ZERO /api/narration/* fetches, got ${JSON.stringify(narrationFetches)}`)

    // Questions badge & counts preserved; Voice tab & Narration pill & Narration switch & session clock omitted!
    const manageText = textOf(manageTree)
    check(manageText.includes('Questions: on · 5 asked · 2 waiting'), `Question counts fact preserved ("${manageText}")`)
    check(!manageText.includes('Narration:'), 'Narration fact pill omitted in Manage view')

    const tabTriggers = findNodes(manageTree, (n) => n.props?.role === 'tab')
    const tabValues = tabTriggers.map((t) => t.props['data-tab-value'])
    check(tabValues.includes('sharing') && tabValues.includes('qa'), `Sharing & Questions tabs preserved: ${JSON.stringify(tabValues)}`)
    check(!tabValues.includes('voice'), `Voice tab MUST be omitted in Manage view: ${JSON.stringify(tabValues)}`)

    const voiceContents = findNodes(manageTree, (n) => n.props?.['data-tab-content'] === 'voice')
    eq(voiceContents.length, 0, 'Voice tab content & NarrationVoicePicker must not mount')

    const narrateSwitch = findNodes(manageTree, (n) => n.props?.id === 'publish-narration-enabled')
    eq(narrateSwitch.length, 0, 'Narrate this deck switch omitted in PublishSessionControls')
    const budgetInput = findNodes(manageTree, (n) => n.props?.id === 'publish-budget')
    eq(budgetInput.length, 0, 'Session length / script budget input omitted in PublishSessionControls')
    const qaSwitch = findNodes(manageTree, (n) => n.props?.id === 'publish-qa-enabled')
    eq(qaSwitch.length, 1, 'Answer questions switch preserved in PublishSessionControls')

    // Click Republish -> step through wizard -> submit -> verify progress omits script/recording,
    // PATCH sends narrationEnabled: false, ZERO /api/narration/script or /render calls, AND 052 cleanup warning works!
    const republishBtn = findNodes(manageTree, (n) => n.type === 'button' && textOf(n) === 'Republish')[0]
    check(Boolean(republishBtn), 'Republish button present in Manage view')
    republishBtn.props.onClick()
    let wizTree = await runtime.settle(PublishDialog, dialogProps)
    // Audience -> Questions -> Review
    findNodes(wizTree, (n) => n.type === 'button' && textOf(n).includes('Next'))[0].props.onClick()
    wizTree = await runtime.settle(PublishDialog, dialogProps)
    findNodes(wizTree, (n) => n.type === 'button' && textOf(n).includes('Next'))[0].props.onClick()
    wizTree = await runtime.settle(PublishDialog, dialogProps)
    const submitRepublish = findNodes(wizTree, (n) => n.type === 'button' && textOf(n) === 'Republish')[0]
    submitRepublish.props.onClick()
    const progressTree = await runtime.settle(PublishDialog, dialogProps)
    const progressText = textOf(progressTree)
    check(progressText.includes('Publishing the deck'), 'Progress shows Publishing the deck')
    check(progressText.includes('Applying your settings'), 'Progress shows Applying your settings')
    check(!progressText.includes('Writing the script'), 'Progress omits Writing the script')
    check(!progressText.includes('Recording the narration'), 'Progress omits Recording the narration')
    check(progressText.includes('Old access may still work. Retry removal.'), '052 cleanup warning preserved on republish')

    const postPublishCalls = fetchCalls.filter((c) => c.url === '/api/publish' && c.method === 'POST')
    const patchSettingsCalls = fetchCalls.filter((c) => c.url === '/api/publish/old-recorded-deck' && c.method === 'PATCH')
    eq(postPublishCalls.length, 1, 'POST /api/publish called once')
    eq(patchSettingsCalls.length, 1, 'PATCH /api/publish/[slug] called once')
    eq(patchSettingsCalls[0].body.narrationEnabled, false, 'runWizard PATCH forces narrationEnabled: false')
    eq(fetchCalls.filter((c) => c.url.includes('/api/narration/')).length, 0, 'ZERO /api/narration/* calls (no script, no render, no voice, no manifest)')

    // 052 Retry removal works!
    const retryBtn = findNodes(progressTree, (n) => n.type === 'button' && textOf(n).includes('Retry removal'))[0]
    check(Boolean(retryBtn), '052 Retry removal button rendered')
    retryBtn.props.onClick()
    await runtime.settle(PublishDialog, dialogProps)
    const retryCalls = fetchCalls.filter((c) => c.body?.retryCleanup === true)
    eq(retryCalls.length, 1, '052 Retry removal PATCH dispatched')

    runtime.unmount()
  }

  // 4d. PublishDialog Manage view with Q&A OFF + old narrationEnabled: true -> hint mentions ONLY questions (never narration),
  //     and PublishDialog loadError preserves Retry without narration fetches
  {
    const fetchCalls = []
    const runtime = createHooksRuntime()
    let failLoad = true
    const deckQaOff = makeSampleRecord({ qaEnabled: false, narrationEnabled: true })
    const loader = createModuleLoader({
      env: onEnv,
      reactRuntime: runtime,
      globals: {
        Audio: makeFakeAudioClass([]),
        fetch: async (url) => {
          const u = String(url)
          fetchCalls.push(u)
          if (u === '/api/publish/by-session/sess_qa_off') {
            if (failLoad) return { ok: false, status: 500, json: async () => ({ error: 'boom' }) }
            return { ok: true, status: 200, json: async () => ({ deck: deckQaOff }) }
          }
          if (u === '/api/publish/by-session/sess_qa_off?checkStale=1') {
            return { ok: true, status: 200, json: async () => ({ staleness: 'current', currentSlideCount: 4 }) }
          }
          return { ok: true, status: 200, json: async () => ({}) }
        },
      },
      stubs: {
        ...makeUiStubs(),
        '@/components/publish-qa-settings': { PublishQaSettings: () => createElement('div', { 'data-qa-settings': '1' }) },
        '@/components/studio-publish-preview': { StudioPublishPreview: () => createElement('div', { 'data-preview': '1' }) },
        '@/lib/studio-top-bar-v2': { STUDIO_TOP_BAR_V2_ENABLED: false },
        '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
        '@/components/publish/floating-presenter-tile': { PublishCompanionOptInSwitches: () => createElement('div') },
      },
    })
    const { PublishDialog } = loader.load('components/publish-dialog.tsx')
    const props = { open: true, onOpenChange: () => {}, sessionId: 'sess_qa_off', deckTitle: 'Deck', slideCount: 4 }
    const errTree = await runtime.settle(PublishDialog, props)
    const retryLoadBtn = findNodes(errTree, (n) => n.type === 'button' && textOf(n) === 'Retry')[0]
    check(Boolean(retryLoadBtn), '052/pass-1 loadError Retry button preserved')
    failLoad = false
    retryLoadBtn.props.onClick()
    const recoveredTree = await runtime.settle(PublishDialog, props)
    const recoveredText = textOf(recoveredTree)
    check(recoveredText.includes('Turn on questions in Sharing to open its settings.'), `Feature help mentions only questions ("${recoveredText}")`)
    check(!recoveredText.includes('questions or narration'), 'Feature help omits narration')
    eq(fetchCalls.filter((u) => u.includes('/api/narration/')).length, 0, 'Q&A OFF Manage view makes zero narration fetches')
    runtime.unmount()
  }
})

// ---------------------------------------------------------------------------
// SECTION 5: Shared sample buttons hidden in Profile & Intelligence (ON);
//            stock choice, voice assignment, 081, and live private calls intact
// ---------------------------------------------------------------------------
await runSection('5. Shared sample buttons ON: Profile & Intelligence hide samples (0 audio/fetch); stock choice, voice assignment & live calls intact', async () => {
  // 5a. ProfileCompanionsSection — test with 081 OFF (stock + private + old sample preference) AND 081 ON (stock-only)
  for (const stockOnly of [false, true]) {
    const audioLog = []
    const fetchCalls = []
    const runtime = createHooksRuntime()
    const env = {
      ...CA2_2427_UAT_STUDIO_ENV,
      [FLAG]: 'true',
      ...(stockOnly ? { NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED: 'true' } : {}),
    }

    const fakeFetch = async (url, init = {}) => {
      const u = String(url)
      const method = init.method ?? 'GET'
      const body = init.body ? JSON.parse(init.body) : undefined
      fetchCalls.push({ url: u, method, body })
      if (u === '/api/avatar/companions' && method === 'GET') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            primary_companion_id: 'maya',
            pilot_tao_available: true,
            companions: [
              {
                id: 'u-abcdefghijklmnopqrstuvwxyz',
                displayName: 'Custom Presenter',
                packBaseUrl: '/api/avatar/pack/u-abcdefghijklmnopqrstuvwxyz',
                presenter_profile: { label: 'woman', voice_id: 'ava', pace: 'normal' },
              },
            ],
          }),
        }
      }
      if (u === '/api/avatar/companions' && method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            primary_companion_id: body?.primary_companion_id ?? 'bob',
            presenter_profile: body?.presenter_profile,
          }),
        }
      }
      return { ok: true, status: 200, json: async () => ({}) }
    }

    const loader = createModuleLoader({
      env,
      reactRuntime: runtime,
      globals: {
        Audio: makeFakeAudioClass(audioLog),
        fetch: fakeFetch,
        window: { location: { origin: 'https://deckster.xyz' }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } },
      },
      stubs: {
        ...makeUiStubs(),
        '@/hooks/use-auth': {
          useAuth: () => ({ user: { id: 'user-1', email: 'u@test.com' }, isLoading: false, isAuthenticated: true }),
        },
      },
    })

    const { ProfileCompanionsSection } = loader.load('components/settings/profile-companions-section.tsx')
    const tree = await runtime.settle(ProfileCompanionsSection, { fetchImpl: fakeFetch })

    // Zero Preview voice-sample buttons!
    const previewBtns = findNodes(tree, (n) => n.type === 'button' && n.props?.['data-companion-preview'])
    eq(previewBtns.length, 0, `stockOnly=${stockOnly}: ProfileCompanionsSection must hide all voice sample Preview buttons`)
    eq(audioLog.length, 0, `stockOnly=${stockOnly}: zero Audio calls`)
    eq(fetchCalls.filter((c) => c.url.includes('/api/narration/')).length, 0, `stockOnly=${stockOnly}: zero narration sample fetches`)

    // Pilot Tao motion preview link is NOT a voice sample button and stays intact
    const taoLink = findNodes(tree, (n) => n.type === 'a' && n.props?.href === '/studio/avatar-pilot')
    eq(taoLink.length, 1, `stockOnly=${stockOnly}: Tao motion preview link stays intact`)

    // Stock cards + voice labels + Make primary STILL work!
    const bobCard = findNodes(tree, (n) => n.props?.['data-companion-card'] === 'bob')
    eq(bobCard.length, 1, `stockOnly=${stockOnly}: Bob stock card present`)
    check(textOf(bobCard[0]).includes('Alloy — Warm, even'), `stockOnly=${stockOnly}: stock voice label preserved`)

    const makeBobPrimary = findNodes(tree, (n) => n.type === 'button' && n.props?.['data-companion-make-primary'] === 'bob')
    eq(makeBobPrimary.length, 1, `stockOnly=${stockOnly}: Make primary button for stock companion works`)
    makeBobPrimary[0].props.onClick()
    const afterPrimary = await runtime.settle(ProfileCompanionsSection, { fetchImpl: fakeFetch })
    const primarySaves = fetchCalls.filter((c) => c.method === 'PATCH' && c.body?.primary_companion_id === 'bob')
    eq(primarySaves.length, 1, `stockOnly=${stockOnly}: saving stock primary companion works`)
    check(textOf(afterPrimary).includes('Bob is now your primary companion.'), `stockOnly=${stockOnly}: primary status message shown`)

    // Verify 081 preservation + voice assignment when 081 is OFF
    const privateCards = findNodes(afterPrimary, (n) => n.props?.['data-companion-kind'] === 'private')
    if (stockOnly) {
      eq(privateCards.length, 0, '081 ON still hides private companion cards untouched')
    } else {
      eq(privateCards.length, 1, '081 OFF preserves private companion card')
      const editBtn = findNodes(afterPrimary, (n) => n.type === 'button' && n.props?.['data-companion-edit-profile'])[0]
      check(Boolean(editBtn), '081 OFF preserves Edit profile for voice assignment')
      editBtn.props.onClick()
      const editTree = await runtime.settle(ProfileCompanionsSection, { fetchImpl: fakeFetch })
      check(textOf(editTree).includes('Andrew — Clear, lower register'), 'Voice assignment options remain intact in editor')
      const saveBtn = findNodes(editTree, (n) => n.type === 'button' && n.props?.['data-companion-save-profile'])[0]
      saveBtn.props.onClick()
      await runtime.settle(ProfileCompanionsSection, { fetchImpl: fakeFetch })
      const profileSaves = fetchCalls.filter((c) => c.method === 'PATCH' && c.body?.presenter_profile?.voice_id === 'ava')
      eq(profileSaves.length, 1, 'Voice assignment save PATCH remains working')
    }

    runtime.unmount()
  }

  // 5b. IntelligenceSv2 — hides "Hear it" sample button on "speak" task, zero sample fetches/Audio
  {
    const audioLog = []
    const fetchCalls = []
    const runtime = createHooksRuntime()
    const doc = makeFakeDocument()
    const loader = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' },
      reactRuntime: runtime,
      globals: {
        document: doc,
        window: { setTimeout, localStorage: { getItem: () => null, setItem: () => {} } },
        MutationObserver: class { observe() {} disconnect() {} },
        Audio: makeFakeAudioClass(audioLog),
        fetch: async (url) => {
          fetchCalls.push(String(url))
          return { ok: true, status: 200, json: async () => ({}) }
        },
      },
      stubs: {
        ...makeUiStubs(),
        '../frame/primitives': {
          Sv2Dialog: ({ children }) => createElement('div', { role: 'dialog' }, children),
          Sv2Page: ({ children }) => createElement('div', { 'data-sv2-page': 'intelligence' }, children),
          Sv2ComingSoon: () => createElement('span', { 'data-coming-soon': '1' }),
          useSv2Toast: () => ({ say: () => {}, node: null }),
        },
      },
    })

    const { IntelligenceSv2 } = loader.load('components/studio-sections-v2/intelligence/intelligence-v2.tsx')
    const tree = await runtime.settle(IntelligenceSv2, { fixture: { job: 'speak' } })
    const hearButtons = findNodes(tree, (n) => n.type === 'button' && textOf(n).includes('Hear it'))
    eq(hearButtons.length, 0, 'IntelligenceSv2 must hide "Hear it" sample button when ON')
    check(textOf(tree).includes('Voice & Narration'), 'Voice & Narration section metadata stays visible')
    check(textOf(tree).includes('Model comparison'), 'Model comparison panel stays intact')
    eq(audioLog.length, 0, 'IntelligenceSv2 must make ZERO Audio calls')
    eq(fetchCalls.filter((u) => u.includes('/api/narration/')).length, 0, 'IntelligenceSv2 must make ZERO narration fetches')
    runtime.unmount()
  }

  // 5c. Live private calls stay 100% independent of NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED
  {
    const companionMod = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' },
    }).load('lib/studio-companion.ts')
    const resolved = companionMod.resolveCompanion({
      lock: null,
      account: { settled: true, choice: { id: 'bob', name: 'Bob', voiceId: null }, owned: [] },
    })
    eq(resolved.id, 'bob', 'Stock companion resolution for private calls stays intact when silent publish is ON')
    const voiceCallMod = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'true' },
    }).load('lib/studio-voice-call-ui.ts')
    eq(voiceCallMod.voiceCallFlagOn(CA2_2427_UAT_STUDIO_ENV.NEXT_PUBLIC_STUDIO_VOICE_CALL), true, 'Live private call flag remains independent and enabled')
    eq(voiceCallMod.companionNameFrom(undefined), 'maya', 'Live private call default stock companion stays Maya')
    eq(JSON.parse(JSON.stringify(voiceCallMod.companionChoices('maya'))), ['maya', 'felix', 'bob'], 'Live private call stock companion choices stay intact')
  }
})

// ---------------------------------------------------------------------------
// SECTION 6: Closed Narration API Routes (ALL 5 routes / 6 handlers) (ON)
//            Returns 404 + Cache-Control: no-store BEFORE parsing or storage/DB/TTS
// ---------------------------------------------------------------------------
await runSection('6. All 5 narration API routes (6 handlers) ON: no-store 404 BEFORE body/query/param parsing or auth/DB/storage/TTS', async () => {
  const createTrapDeps = () => {
    const hits = []
    const trap = (name) => (..._args) => {
      hits.push(name)
      throw new Error(`FORBIDDEN side effect called while silent publish is ON: ${name}`)
    }
    const prismaTrap = new Proxy(
      {},
      {
        get: (_t, model) =>
          new Proxy(
            {},
            {
              get: (_m, op) => trap(`prisma.${String(model)}.${String(op)}`),
            }
          ),
      }
    )
    const NextResponse = class FakeNextResponse {
      constructor(body, init = {}) {
        this.status = init.status ?? 200
        this.body = body
        this.headers = new Headers(init.headers)
      }
      static json(body, init = {}) {
        return new FakeNextResponse(body, init)
      }
    }
    return {
      hits,
      stubs: {
        'next/server': { NextResponse, NextRequest: class {} },
        'next-auth': { getServerSession: trap('getServerSession') },
        'next/headers': { cookies: trap('cookies') },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: trap('requireApprovedUser') },
        '@/lib/prisma': { prisma: prismaTrap },
        '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
        '@/lib/publish/passcode': { unlockCookieName: trap('unlockCookieName'), verifyUnlockCookie: trap('verifyUnlockCookie') },
        '@/lib/publish/qa': { isQaBackendConfigured: trap('isQaBackendConfigured') },
        '@/lib/layout-service-client': { getPresentation: trap('getPresentation'), getLayoutServiceUrl: trap('getLayoutServiceUrl') },
        '@/lib/narration/voices': {
          NARRATION_VOICES: [],
          DEFAULT_VOICE_ID: 'ava',
          getVoice: trap('getVoice'),
          canSpeakLiveAnswers: trap('canSpeakLiveAnswers'),
          isKnownVoiceId: trap('isKnownVoiceId'),
        },
        '@/lib/narration/tts': {
          synthesize: trap('synthesize'),
          isNarrationConfigured: trap('isNarrationConfigured'),
          billedCostUsd: trap('billedCostUsd'),
          PCM_SAMPLE_RATE: 24000,
          PCM_BYTES_PER_SAMPLE: 2,
        },
        '@/lib/narration/wav': { pcmToWav: trap('pcmToWav') },
        '@/lib/narration/media-store': {
          contentKey: trap('contentKey'),
          getMedia: trap('getMedia'),
          putMedia: trap('putMedia'),
          mediaStoreStatus: trap('mediaStoreStatus'),
          voiceSamplePath: trap('voiceSamplePath'),
        },
        '@/lib/narration/voice-store': {
          getSessionVoiceId: trap('getSessionVoiceId'),
          setSessionVoiceId: trap('setSessionVoiceId'),
        },
        '@/lib/narration/segments': {
          findReadySegment: trap('findReadySegment'),
          recordSegment: trap('recordSegment'),
          segmentPath: trap('segmentPath'),
          deckSegmentSummary: trap('deckSegmentSummary'),
        },
        '@/lib/narration/manifest': { buildManifest: trap('buildManifest') },
        '@/lib/narration/budget': { resolveBudget: trap('resolveBudget') },
        '@/lib/narration/model-router': { narrationCallContext: trap('narrationCallContext') },
        '@/lib/narration/spoken': { DEFAULT_CLOSING_LINE: 'Thanks' },
        '@/lib/wallet': { debitWallet: trap('debitWallet'), InsufficientFundsError: class extends Error {} },
        '@/lib/studio-deck-bindings': {
          deckBindingsReadMode: trap('deckBindingsReadMode'),
          findOwnedSessionByBoundFinalPresentation: trap('findOwnedSessionByBoundFinalPresentation'),
          noteDeckBindingShadow: trap('noteDeckBindingShadow'),
          resolveAuthoritativeSlotPresentationId: trap('resolveAuthoritativeSlotPresentationId'),
        },
      },
    }
  }

  const makePoisonRequest = (hits) => ({
    get url() {
      hits.push('request.url')
      throw new Error('Must not parse request.url before silent-publish 404 gate')
    },
    json() {
      hits.push('request.json')
      return Promise.reject(new SyntaxError('Invalid JSON — must not be parsed'))
    },
    text() {
      hits.push('request.text')
      throw new Error('Must not read request.text')
    },
  })

  const makePoisonParams = (hits) => ({
    params: {
      then() {
        hits.push('params.then')
        throw new Error('Must not await params before silent-publish 404 gate')
      },
    },
  })

  const cases = [
    { rel: 'app/api/narration/render/route.ts', method: 'POST', withParams: false },
    { rel: 'app/api/narration/manifest/route.ts', method: 'GET', withParams: false },
    { rel: 'app/api/narration/segment/[segmentId]/route.ts', method: 'GET', withParams: true },
    { rel: 'app/api/narration/voice/route.ts', method: 'GET', withParams: false },
    { rel: 'app/api/narration/voice/route.ts', method: 'PATCH', withParams: false },
    { rel: 'app/api/narration/voice/sample/[voiceId]/route.ts', method: 'GET', withParams: true },
  ]

  for (const c of cases) {
    const { hits, stubs } = createTrapDeps()
    const loader = createModuleLoader({ env: { [FLAG]: 'true' }, stubs })
    const mod = loader.load(c.rel)
    const req = makePoisonRequest(hits)
    const res = c.withParams
      ? await mod[c.method](req, makePoisonParams(hits))
      : await mod[c.method](req)
    eq(res.status, 404, `${c.method} ${c.rel}: must return 404`)
    eq(res.headers.get('cache-control'), 'no-store', `${c.method} ${c.rel}: must set Cache-Control: no-store`)
    eq(JSON.parse(JSON.stringify(res.body)), { error: 'Not found' }, `${c.method} ${c.rel}: must return { error: 'Not found' }`)
    eq(hits, [], `${c.method} ${c.rel}: must have ZERO side effects or parses before returning 404, got ${JSON.stringify(hits)}`)
  }

  // Warm L1 memo cache in voice/sample/[voiceId] while OFF, then switch ON -> must STILL return no-store 404!
  {
    let mediaReads = 0
    const mutableEnv = { [FLAG]: 'false' }
    const NextResponse = class FakeNextResponse {
      constructor(body, init = {}) {
        this.status = init.status ?? 200
        this.body = body
        this.headers = new Headers(init.headers)
      }
      static json(body, init = {}) {
        return new FakeNextResponse(body, init)
      }
    }
    const sampleMod = createModuleLoader({
      env: {},
      globals: { process: { env: mutableEnv } },
      stubs: {
        'next/server': { NextResponse, NextRequest: class {} },
        'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'a@b.com' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening': { requireApprovedUser: async () => null },
        '@/lib/narration/voices': {
          getVoice: () => ({ id: 'ava', model: 'm', providerVoice: 'v', responseFormat: 'mp3' }),
          isKnownVoiceId: () => true,
        },
        '@/lib/narration/tts': { synthesize: async () => { throw new Error('no synth') }, isNarrationConfigured: () => false },
        '@/lib/narration/model-router': { narrationCallContext: () => undefined },
        '@/lib/narration/wav': { pcmToWav: (b) => b },
        '@/lib/narration/media-store': {
          contentKey: () => 'k1',
          getMedia: async () => { mediaReads += 1; return { body: Buffer.from('WARM'), contentType: 'audio/mpeg' } },
          putMedia: async () => ({ ok: true }),
          voiceSamplePath: () => 'sample/ava.mp3',
        },
      },
    }).load('app/api/narration/voice/sample/[voiceId]/route.ts')
    const warmRes = await sampleMod.GET({}, { params: Promise.resolve({ voiceId: 'ava' }) })
    eq(warmRes.status, 200, 'Sample route warms L1 memo while OFF')
    eq(mediaReads, 1, 'Bucket read once while OFF')
    mutableEnv[FLAG] = 'true'
    const closedRes = await sampleMod.GET({}, { params: { then() { throw new Error('Must not read params while ON') } } })
    eq(closedRes.status, 404, 'Sample route returns 404 even after L1 memo was warmed')
    eq(closedRes.headers.get('cache-control'), 'no-store', 'Closed sample route sets Cache-Control: no-store')
    eq(mediaReads, 1, 'Zero further bucket reads after turning ON')
  }
})

// ---------------------------------------------------------------------------
// SECTION 7: Publish API Routes (POST /api/publish & PATCH /api/publish/[slug])
//            Old open tab asking to record, creation, republish, settings updates,
//            052 version/passcode/rotation/cleanup/Retry intact, GET never rewrites
// ---------------------------------------------------------------------------
await runSection('7. Publish API routes ON: force narrationEnabled=false on create/republish/PATCH (incl. old tab), 052 intact, reads do not rewrite', async () => {
  function makePublishHarness({
    env = {},
    existingDeck = null,
    deleteSnapshotOk = true,
    sessionEmail = 'owner@test.com',
    ownerId = 'user_1',
    sessionUserId = 'user_1',
  } = {}) {
    let storedDeck = existingDeck ? { ...existingDeck } : null
    const dbOps = []
    const layoutOps = []

    const prisma = {
      user: {
        findUnique: async ({ where }) =>
          where.email === 'owner@test.com' ? { id: ownerId, email: 'owner@test.com' } : null,
      },
      chatSession: {
        findUnique: async ({ where }) =>
          where.id === 'sess_1'
            ? { id: 'sess_1', userId: sessionUserId, title: 'Board Update', finalPresentationId: 'pres_final_1' }
            : null,
      },
      publishedDeck: {
        findUnique: async ({ where }) => {
          dbOps.push({ op: 'findUnique', where })
          if (!storedDeck) return null
          if (where.sessionId && storedDeck.sessionId !== where.sessionId) return null
          if (where.slug && storedDeck.slug !== where.slug) return null
          if (where.id && storedDeck.id !== where.id) return null
          return { ...storedDeck }
        },
        create: async ({ data }) => {
          dbOps.push({ op: 'create', data: { ...data } })
          storedDeck = {
            id: 'pub_created_1',
            version: 1,
            staleSnapshotIds: [],
            narrationEnabled: false,
            narrationBudgetMinutes: null,
            qaReserveMinutes: null,
            allowPdf: true,
            allowPptx: true,
            publishedAt: new Date('2026-12-01T10:00:00Z'),
            republishedAt: null,
            revokedAt: null,
            viewCount: 0,
            ...data,
          }
          return { ...storedDeck }
        },
        updateMany: async ({ where, data }) => {
          dbOps.push({ op: 'updateMany', where: { ...where }, data: { ...data } })
          if (!storedDeck || storedDeck.id !== where.id || storedDeck.version !== where.version) {
            return { count: 0 }
          }
          const nextVersion = data.version?.increment ? storedDeck.version + data.version.increment : storedDeck.version
          const patch = { ...data }
          delete patch.version
          storedDeck = { ...storedDeck, ...patch, version: nextVersion }
          return { count: 1 }
        },
        update: async ({ where, data }) => {
          dbOps.push({ op: 'update', where, data })
          return storedDeck
        },
      },
    }

    const NextResponse = {
      json: (body, init = {}) => ({ status: init.status ?? 200, body, headers: new Headers(init.headers) }),
    }

    const stubs = {
      'next/server': { NextResponse, NextRequest: class {}, after: () => {} },
      'next-auth': { getServerSession: async () => (sessionEmail ? { user: { email: sessionEmail } } : null) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': {
        requireApprovedUser: async () => null,
        passcodeLengthPlausible: (p, min = 6) => typeof p === 'string' && p.length >= min && p.length <= 128,
      },
      '@/lib/api-hardening-core': {
        passcodeLengthPlausible: (p, min = 6) => typeof p === 'string' && p.length >= min && p.length <= 128,
      },
      '@/lib/prisma': { prisma },
      '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
      '@/lib/publish/service-urls': { getLayoutServiceBaseUrl: () => 'https://layout.test' },
      '@/lib/publish/slug': { generateSlug: () => 'new-slug-1' },
      '@/lib/publish/passcode': { hashPasscode: (p) => `hashed:${p}`, MIN_PASSCODE_LENGTH: 6 },
      '@/lib/publish/layout': {
        getLayoutServiceBaseUrl: () => 'https://layout.test',
        isStudioFrozenRotationEnabled: () => env.STUDIO_FROZEN_ROTATION_ENABLED === 'true',
        getPresentationUpdatedAtWithRetry: async () => '2026-12-02T00:00:00Z',
        getPresentationUpdatedAt: async () => '2026-12-02T00:00:00Z',
        getPresentationMeta: async () => ({ updatedAt: '2026-12-02T00:00:00Z', slideCount: 5 }),
        resolveStalenessBaseline: (a, b) => a ?? b,
        snapshotPresentation: async (id) => {
          layoutOps.push({ op: 'snapshot', id })
          return { snapshotId: 'snap_new_2' }
        },
        copyPublishedSnapshot: async (id) => {
          layoutOps.push({ op: 'copySnapshot', id })
          return { snapshotId: 'snap_rotated_3' }
        },
        getSnapshotSlideCountWithRetry: async () => 5,
        deletePresentationSnapshot: async (id) => {
          layoutOps.push({ op: 'deleteSnapshot', id })
          return { ok: deleteSnapshotOk }
        },
        retryDeleteStaleSnapshots: async (ids) => {
          layoutOps.push({ op: 'retryDelete', ids })
          return deleteSnapshotOk ? [] : [...ids]
        },
      },
      '@/lib/publish/serialize': {
        isPublishVisibility: (v) => v === 'public' || v === 'unlisted' || v === 'restricted',
        serializePublishedDeck: (d) => ({
          ...d,
          hasPasscode: Boolean(d.passcodeHash),
          publicUrl: `https://deckster.xyz/p/${d.slug}`,
        }),
      },
      '@/lib/studio-p2-publish': { linkOriginOf: () => undefined },
      '@/lib/publish/qa-corpus': {
        isLegacyCorpusStatus: () => false,
        refreshQaCorpus: async () => {},
        teardownQaCorpus: async () => {},
      },
      '@/lib/publish/qa-limits': { clampVisitorBurst: (n) => n, clampVisitorDaily: (n) => n },
      '@/lib/publish/qa': { isQaBackendConfigured: () => true },
      '@/lib/studio-deck-bindings': {
        resolveAuthoritativeSlotPresentationId: async (_p, opts) => opts.legacyPresentationId ?? 'pres_final_1',
      },
    }

    const loader = createModuleLoader({ env, stubs })
    return {
      postRoute: loader.load('app/api/publish/route.ts'),
      slugRoute: loader.load('app/api/publish/[slug]/route.ts'),
      bySessionRoute: loader.load('app/api/publish/by-session/[sessionId]/route.ts'),
      getStored: () => storedDeck,
      dbOps,
      layoutOps,
    }
  }

  const reqWithBody = (body) => ({
    url: 'https://deckster.xyz/api/publish',
    nextUrl: new URL('https://deckster.xyz/api/publish'),
    headers: new Headers(),
    json: async () => body,
  })

  // 7a. Creation: old open tab sends narrationEnabled: true -> stored narrationEnabled: false
  {
    const h = makePublishHarness({ env: { [FLAG]: 'true' } })
    const res = await h.postRoute.POST(reqWithBody({
      sessionId: 'sess_1',
      visibility: 'unlisted',
      allowPdf: true,
      allowPptx: false,
      narrationEnabled: true,
    }))
    eq(res.status, 200, 'POST /api/publish creation succeeds')
    const createCall = h.dbOps.find((o) => o.op === 'create')
    eq(createCall.data.narrationEnabled, false, 'POST creation explicitly writes narrationEnabled: false')
    eq(res.body.deck.narrationEnabled, false, 'POST creation returns narrationEnabled: false')
  }

  // 7b. Republish of OLD recorded deck (existing.narrationEnabled === true) + failed stale cleanup (052!)
  {
    const oldDeck = {
      id: 'pub_1',
      slug: 'old-slug',
      userId: 'user_1',
      sessionId: 'sess_1',
      sourcePresentationId: 'pres_final_1',
      snapshotPresentationId: 'snap_old_1',
      title: 'Old Deck',
      slideCount: 4,
      visibility: 'unlisted',
      passcodeHash: null,
      allowPdf: true,
      allowPptx: true,
      qaEnabled: false,
      qaAutoAnswer: false,
      qaCorpusStatus: 'none',
      qaCorpusVersion: null,
      narrationEnabled: true,
      narrationBudgetMinutes: 20,
      qaReserveMinutes: 4,
      staleSnapshotIds: [],
      version: 3,
      publishedAt: new Date('2026-11-01T00:00:00Z'),
      republishedAt: null,
      revokedAt: null,
      viewCount: 10,
      sourceUpdatedAt: '2026-11-01T00:00:00Z',
    }
    const h = makePublishHarness({ env: { [FLAG]: 'true' }, existingDeck: oldDeck, deleteSnapshotOk: false })
    const res = await h.postRoute.POST(reqWithBody({
      sessionId: 'sess_1',
      narrationEnabled: true,
    }))
    eq(res.status, 200, 'POST /api/publish republish succeeds')
    eq(h.getStored().narrationEnabled, false, 'POST republish clears old narrationEnabled: true -> false')
    eq(h.getStored().version, 4, '052 version-CAS increment preserved on republish')
    eq(res.body.snapshotDeleted, false, '052 cleanup failure reported')
    eq(res.body.cleanupError, 'Old access may still work. Retry removal.', '052 cleanup warning text preserved')
  }

  // 7c. PATCH /api/publish/[slug] — old open tab asks for { narrationEnabled: true } -> forced false!
  {
    const oldDeck = {
      id: 'pub_1',
      slug: 'old-slug',
      userId: 'user_1',
      sessionId: 'sess_1',
      sourcePresentationId: 'pres_final_1',
      snapshotPresentationId: 'snap_old_1',
      title: 'Old Deck',
      slideCount: 4,
      visibility: 'unlisted',
      passcodeHash: null,
      allowPdf: true,
      allowPptx: true,
      qaEnabled: false,
      qaAutoAnswer: false,
      qaCorpusStatus: 'none',
      qaCorpusVersion: null,
      narrationEnabled: true,
      narrationBudgetMinutes: 20,
      qaReserveMinutes: 4,
      staleSnapshotIds: ['snap_stale_0'],
      version: 5,
      publishedAt: new Date('2026-11-01T00:00:00Z'),
      republishedAt: null,
      revokedAt: null,
      viewCount: 10,
      sourceUpdatedAt: '2026-11-01T00:00:00Z',
    }
    const h = makePublishHarness({ env: { [FLAG]: 'true' }, existingDeck: oldDeck })
    const res = await h.slugRoute.PATCH(reqWithBody({ narrationEnabled: true }), {
      params: Promise.resolve({ slug: 'old-slug' }),
    })
    eq(res.status, 200, 'PATCH { narrationEnabled: true } from old tab succeeds safely')
    eq(h.getStored().narrationEnabled, false, 'PATCH forces narrationEnabled: false even when old tab sends true')
    eq(res.body.deck.narrationEnabled, false, 'PATCH response reports narrationEnabled: false')
    eq(h.getStored().version, 6, '052 version incremented')
  }

  // 7d. PATCH settings update WITHOUT narrationEnabled (both normal CAS and 052 frozen rotation),
  //     plus 052 retryCleanup, passcode validation, empty body 400, and unauthorized 401/403
  {
    const baseOldDeck = {
      id: 'pub_1',
      slug: 'old-slug',
      userId: 'user_1',
      sessionId: 'sess_1',
      sourcePresentationId: 'pres_final_1',
      snapshotPresentationId: 'snap_old_1',
      title: 'Old Deck',
      slideCount: 4,
      visibility: 'unlisted',
      passcodeHash: null,
      allowPdf: true,
      allowPptx: true,
      qaEnabled: false,
      qaAutoAnswer: false,
      qaCorpusStatus: 'none',
      qaCorpusVersion: null,
      narrationEnabled: true,
      narrationBudgetMinutes: 20,
      qaReserveMinutes: 4,
      staleSnapshotIds: ['snap_stale_0'],
      version: 5,
      publishedAt: new Date('2026-11-01T00:00:00Z'),
      republishedAt: null,
      revokedAt: null,
      viewCount: 10,
      sourceUpdatedAt: '2026-11-01T00:00:00Z',
    }

    // Normal CAS settings update without narrationEnabled -> forces narrationEnabled: false
    const h1 = makePublishHarness({ env: { [FLAG]: 'true' }, existingDeck: baseOldDeck })
    const r1 = await h1.slugRoute.PATCH(reqWithBody({ allowPdf: false }), { params: Promise.resolve({ slug: 'old-slug' }) })
    eq(r1.status, 200, 'PATCH allowPdf succeeds')
    eq(h1.getStored().allowPdf, false, 'allowPdf updated')
    eq(h1.getStored().narrationEnabled, false, 'settings update without narrationEnabled still sets narrationEnabled: false')

    // 052 frozen rotation branch (visibility + passcode change) -> copies frozen snapshot AND sets narrationEnabled: false
    const h2 = makePublishHarness({
      env: { [FLAG]: 'true', STUDIO_FROZEN_ROTATION_ENABLED: 'true' },
      existingDeck: baseOldDeck,
      deleteSnapshotOk: false,
    })
    const r2 = await h2.slugRoute.PATCH(
      reqWithBody({ visibility: 'restricted', passcode: 'secret123' }),
      { params: Promise.resolve({ slug: 'old-slug' }) }
    )
    eq(r2.status, 200, '052 frozen rotation PATCH succeeds')
    eq(h2.getStored().snapshotPresentationId, 'snap_rotated_3', '052 frozen copy rotation preserved')
    eq(h2.getStored().narrationEnabled, false, '052 frozen rotation branch also sets narrationEnabled: false')
    eq(r2.body.snapshotDeleted, false, '052 cleanup warning preserved on frozen rotation')
    eq(r2.body.cleanupError, 'Old access may still work. Retry removal.', '052 cleanupError preserved')

    // 052 Retry cleanup ({ retryCleanup: true }) enters retry branch cleanly!
    const h3 = makePublishHarness({ env: { [FLAG]: 'true' }, existingDeck: baseOldDeck, deleteSnapshotOk: true })
    const r3 = await h3.slugRoute.PATCH(reqWithBody({ retryCleanup: true }), { params: Promise.resolve({ slug: 'old-slug' }) })
    eq(r3.status, 200, '052 retryCleanup succeeds')
    eq(r3.body.snapshotDeleted, true, '052 retryCleanup clears stale snapshots')
    eq(r3.body.pendingCleanupCount, 0, '052 pendingCleanupCount is 0 after retry')
    eq(h3.getStored().narrationEnabled, true, 'retryCleanup only reaps stale snapshots without rewriting narration flag')

    // Passcode > 128 rejected 400; empty {} rejected 400; unauthorized rejected 401
    const rLong = await h1.slugRoute.PATCH(reqWithBody({ passcode: 'x'.repeat(129) }), { params: Promise.resolve({ slug: 'old-slug' }) })
    eq(rLong.status, 400, '052 passcode > 128 rejected with 400')
    const rEmpty = await h1.slugRoute.PATCH(reqWithBody({}), { params: Promise.resolve({ slug: 'old-slug' }) })
    eq(rEmpty.status, 400, 'Empty PATCH body still rejected with 400')
    const hUnauth = makePublishHarness({ env: { [FLAG]: 'true' }, existingDeck: baseOldDeck, sessionEmail: null })
    const rUnauth = await hUnauth.slugRoute.PATCH(reqWithBody({ narrationEnabled: true }), { params: Promise.resolve({ slug: 'old-slug' }) })
    eq(rUnauth.status, 401, 'Unauthorized PATCH returns 401 with zero writes')
    eq(hUnauth.dbOps.filter((o) => o.op !== 'findUnique').length, 0, 'Unauthorized PATCH performs zero DB writes')

    // 7e. GET /api/publish/by-session/[sessionId] does NOT rewrite old records on read!
    const hRead = makePublishHarness({ env: { [FLAG]: 'true' }, existingDeck: baseOldDeck })
    const rRead = await hRead.bySessionRoute.GET(reqWithBody(null), { params: Promise.resolve({ sessionId: 'sess_1' }) })
    eq(rRead.status, 200, 'GET by-session succeeds')
    eq(rRead.body.deck.narrationEnabled, true, 'GET returns stored old record without rewriting it')
    eq(hRead.getStored().narrationEnabled, true, 'Old record in DB stays untouched on read')
    eq(hRead.dbOps.filter((o) => o.op !== 'findUnique').length, 0, 'GET by-session performs ZERO DB writes')
  }
})

// ---------------------------------------------------------------------------
// SECTION 8: CA2-2427 OFF parity vs exact base b842a39f (all 12 OFF values + bare VM)
// ---------------------------------------------------------------------------
await runSection('8. CA2-2427 OFF parity vs exact base b842a39f (12 OFF values + bare VM, UAT flags ON & classic)', async () => {
  const sampleDeck = makeSampleRecord({ narrationEnabled: true, qaEnabled: true })

  // 8a. UI parity across all 12 OFF values (and UAT-ON + classic)
  const renderUiSnapshot = (sourceReader, env, bareVm = false) => {
    const out = {}
    const fakeDoc = makeFakeDocument()
    const fakeAudio = makeFakeAudioClass([])
    const noopFetch = async () => ({ ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST })

    const makeLoader = (runtime) =>
      createModuleLoader({
        sourceReader,
        env,
        bareVm,
        reactRuntime: runtime,
        globals: {
          document: fakeDoc,
          window: { setTimeout, location: { origin: 'https://deckster.xyz' }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } },
          MutationObserver: class { observe() {} disconnect() {} },
          Audio: fakeAudio,
          fetch: noopFetch,
        },
        stubs: {
          ...makeUiStubs(),
          '@/components/studio-publish-preview': { StudioPublishPreview: () => createElement('div', { 'data-preview': '1' }) },
          '@/components/publish-qa-settings': { PublishQaSettings: () => createElement('div', { 'data-qa-settings': '1' }) },
          '@/lib/studio-top-bar-v2': { STUDIO_TOP_BAR_V2_ENABLED: false },
          '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
          '@/components/publish/floating-presenter-tile': {
            PublishCompanionOptInSwitches: () => null,
            FloatingPresenterTile: () => null,
          },
          '@/components/published-presenter': { PublishedPresenter: () => createElement('div', { 'data-presenter': '1' }) },
          '@/components/published-qa-panel': { PublishedQaPanel: () => createElement('div', { 'data-qa': '1' }), useUnreadThreadCount: () => 0 },
          '@/lib/studio-comp4-helper-qa': { STUDIO_COMP4_HELPER_QA_ENABLED: false, shouldUseCompanionQaHelper: () => false },
          '@/components/publish/companion-qa-helper': { CompanionQaHelper: () => null },
          '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'u1' }, isLoading: false, isAuthenticated: true }) },
          '../frame/primitives': {
            Sv2Dialog: ({ children }) => createElement('div', { role: 'dialog' }, children),
            Sv2Page: ({ children }) => createElement('div', { 'data-page': '1' }, children),
            Sv2ComingSoon: () => createElement('span', { 'data-cs': '1' }),
            useSv2Toast: () => ({ say: () => {}, node: null }),
          },
        },
      })

    // 1. PublishWizard
    {
      const rt = createHooksRuntime()
      const { PublishWizard } = makeLoader(rt).load('components/publish-wizard.tsx')
      out.wizard = serializeTree(rt.render(PublishWizard, { sessionId: 's1', slideCount: 4, record: sampleDeck, busy: false, progress: null, onPublish: () => {}, onCancel: () => {} }, { runEffects: false }))
      rt.unmount()
    }
    // 2. PublishSessionControls
    {
      const rt = createHooksRuntime()
      const { PublishSessionControls } = makeLoader(rt).load('components/publish-session-controls.tsx')
      out.sessionControls = serializeTree(rt.render(PublishSessionControls, { record: sampleDeck, onRecordChange: () => {}, disabled: false }, { runEffects: false }))
      rt.unmount()
    }
    // 3. PublishRecordReview & PublishCapabilityRows
    {
      const rt = createHooksRuntime()
      const p2 = makeLoader(rt).load('components/publish-p2.tsx')
      out.recordReview = serializeTree(rt.render(p2.PublishRecordReview, {
        deckSessionId: 's1', deckSlides: 4, budget: { narrationMinutes: 16, compressedMinutes: 9 },
        scriptOn: true, recordOn: false, busyNow: false, onScriptToggle: () => {}, onRecordToggle: () => {}, onConsent: () => {},
      }, { runEffects: false }))
      out.capRows = serializeTree(rt.render(p2.PublishCapabilityRows, {
        label: 'Caps', input: { visibility: 'unlisted', allowPdf: true, allowPptx: true, qaEnabled: true, qaAutoAnswer: false, narrationEnabled: true },
      }, { runEffects: false }))
      rt.unmount()
    }
    // 4. PublishedViewer
    {
      const rt = createHooksRuntime()
      const { PublishedViewer } = makeLoader(rt).load('components/published-viewer.tsx')
      out.viewer = serializeTree(rt.render(PublishedViewer, {
        title: 'Quarterly Review', slug: 'old-recorded-deck', layoutBaseUrl: 'https://layout.test',
        snapshotPresentationId: 'snap_1', slideCount: 4, allowPdf: true, allowPptx: true,
        ownerName: 'Alex', qaEnabled: true, initialFaq: [],
      }, { runEffects: false }))
      rt.unmount()
    }
    // 5. SlideScriptPreview
    {
      const rt = createHooksRuntime()
      const { SlideScriptPreview } = makeLoader(rt).load('components/slide-script-preview.tsx')
      out.scriptPreview = serializeTree(rt.render(SlideScriptPreview, { presentationId: 'p1', slideId: 's1', refreshToken: 1 }, { runEffects: false }))
      rt.unmount()
    }
    // 6. NarrationVoicePicker
    {
      const rt = createHooksRuntime()
      const { NarrationVoicePicker } = makeLoader(rt).load('components/narration-voice-picker.tsx')
      out.voicePicker = serializeTree(rt.render(NarrationVoicePicker, { sessionId: 's1', slideCount: 4, slug: 'old-recorded-deck', hasBudget: true }, { runEffects: false }))
      rt.unmount()
    }
    // 7. ProfileCompanionsSection
    {
      const rt = createHooksRuntime()
      const { ProfileCompanionsSection } = makeLoader(rt).load('components/settings/profile-companions-section.tsx')
      out.profile = serializeTree(rt.render(ProfileCompanionsSection, {}, { runEffects: false }))
      rt.unmount()
    }
    // 8. IntelligenceSv2 (speak tab)
    {
      const rt = createHooksRuntime()
      const { IntelligenceSv2 } = makeLoader(rt).load('components/studio-sections-v2/intelligence/intelligence-v2.tsx')
      out.intelligence = serializeTree(rt.render(IntelligenceSv2, { fixture: { job: 'speak' } }, { runEffects: false }))
      rt.unmount()
    }
    return out
  }

  for (const rawVal of OFF_VALUES) {
    const uatEnv = rawVal === undefined ? { ...CA2_2427_UAT_STUDIO_ENV } : { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: rawVal }
    const cur = renderUiSnapshot(readWorktreeFile, uatEnv)
    const base = renderUiSnapshot(readBaseFile, uatEnv)
    eq(cur, base, `OFF parity (UAT-ON, ${FLAG}=${JSON.stringify(rawVal)}) matches exact base b842a39f`)
  }
  // Classic (all UAT flags unset) OFF parity
  eq(renderUiSnapshot(readWorktreeFile, {}), renderUiSnapshot(readBaseFile, {}), 'OFF parity (classic) matches exact base b842a39f')

  // Bare-VM UI safety check (process undefined -> default OFF without ReferenceError)
  for (const rel of ['components/slide-script-preview.tsx', 'components/publish-p2.tsx']) {
    const rt = createHooksRuntime()
    const mod = createModuleLoader({
      sourceReader: readWorktreeFile,
      bareVm: true,
      reactRuntime: rt,
      stubs: {
        ...makeUiStubs(),
        '@/lib/studio-p2-publish': {
          STUDIO_P2_PUBLISH_ENABLED: false, STUDIO_P2_PUBLISH_ORIGIN_ENABLED: false,
          capabilityRows: () => [], estimateRecording: () => null, parseNarrationState: () => null,
          parseQuestionCounts: () => null, passcodeCounter: () => null, QUESTIONS_AFTER_PUBLISH_NOTE: '',
          questionsBadge: () => null, viewerLinkFor: () => '', voiceRateFrom: () => null,
        },
        '@/lib/studio-p2-polish': { STUDIO_P2_POLISH_ATTR: 'data-p', STUDIO_P2_POLISH_ENABLED: false },
      },
    })
    check(typeof mod.load(rel) === 'object', `${rel} loads cleanly in bare VM without process`)
    rt.unmount()
  }

  // OFF behavioral check: SlideScriptPreview fetches manifest, Profile & Intelligence keep sample buttons,
  // and PATCH /api/publish/[slug] preserves narrationEnabled: true when OFF
  {
    const previewFetches = []
    const rt = createHooksRuntime()
    const { SlideScriptPreview } = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'false' },
      reactRuntime: rt,
      globals: {
        Audio: makeFakeAudioClass([]),
        fetch: async (url) => {
          previewFetches.push(String(url))
          return { ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST }
        },
      },
      stubs: makeUiStubs(),
    }).load('components/slide-script-preview.tsx')
    const pTree = await rt.settle(SlideScriptPreview, { presentationId: 'pres_old_1', slideId: 's1', refreshToken: 1 })
    eq(previewFetches.filter((u) => u.includes('/api/narration/manifest')).length, 1, 'OFF: SlideScriptPreview fetches manifest')
    check(textOf(pTree).includes('Hear this slide'), 'OFF: SlideScriptPreview renders Hear this slide')
    rt.unmount()
  }
  {
    const rt = createHooksRuntime()
    const { ProfileCompanionsSection } = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'false' },
      reactRuntime: rt,
      globals: {
        Audio: makeFakeAudioClass([]),
        window: { location: { origin: 'https://deckster.xyz' }, localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } },
      },
      stubs: {
        ...makeUiStubs(),
        '@/hooks/use-auth': { useAuth: () => ({ user: { id: 'u1' }, isLoading: false, isAuthenticated: true }) },
      },
    }).load('components/settings/profile-companions-section.tsx')
    const profTree = await rt.settle(ProfileCompanionsSection, {
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ primary_companion_id: 'maya', companions: [] }) }),
    })
    check(findNodes(profTree, (n) => n.type === 'button' && n.props?.['data-companion-preview']).length >= 3, 'OFF: ProfileCompanionsSection keeps sample Preview buttons')
    rt.unmount()
  }
  {
    const rt = createHooksRuntime()
    const { IntelligenceSv2 } = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'false' },
      reactRuntime: rt,
      globals: {
        document: makeFakeDocument(),
        window: { setTimeout, localStorage: { getItem: () => null, setItem: () => {} } },
        MutationObserver: class { observe() {} disconnect() {} },
        Audio: makeFakeAudioClass([]),
      },
      stubs: {
        ...makeUiStubs(),
        '../frame/primitives': {
          Sv2Dialog: ({ children }) => createElement('div', { role: 'dialog' }, children),
          Sv2Page: ({ children }) => createElement('div', { 'data-page': '1' }, children),
          Sv2ComingSoon: () => createElement('span', { 'data-cs': '1' }),
          useSv2Toast: () => ({ say: () => {}, node: null }),
        },
      },
    }).load('components/studio-sections-v2/intelligence/intelligence-v2.tsx')
    const intelTree = await rt.settle(IntelligenceSv2, { fixture: { job: 'speak' } })
    eq(findNodes(intelTree, (n) => n.type === 'button' && textOf(n).includes('Hear it')).length, 1, 'OFF: IntelligenceSv2 keeps Hear it sample button')
    rt.unmount()
  }
  {
    let stored = {
      id: 'pub_off', slug: 'off-slug', userId: 'u1', sessionId: 's1',
      sourcePresentationId: 'p1', snapshotPresentationId: 'sn1', title: 'Off Deck',
      slideCount: 3, visibility: 'unlisted', passcodeHash: null, allowPdf: true, allowPptx: true,
      qaEnabled: false, qaAutoAnswer: false, qaCorpusStatus: 'none', qaCorpusVersion: null,
      narrationEnabled: false, narrationBudgetMinutes: null, qaReserveMinutes: null,
      staleSnapshotIds: [], version: 1, publishedAt: new Date(), republishedAt: null, revokedAt: null, viewCount: 0, sourceUpdatedAt: null,
    }
    const slugMod = createModuleLoader({
      env: { [FLAG]: 'false' },
      stubs: {
        'next/server': { NextResponse: { json: (b, i = {}) => ({ status: i.status ?? 200, body: b, headers: new Headers(i.headers) }) }, NextRequest: class {}, after: () => {} },
        'next-auth': { getServerSession: async () => ({ user: { email: 'o@t.com' } }) },
        '@/lib/auth-options': { authOptions: {} },
        '@/lib/api-hardening-core': { passcodeLengthPlausible: () => true },
        '@/lib/prisma': {
          prisma: {
            user: { findUnique: async () => ({ id: 'u1', email: 'o@t.com' }) },
            publishedDeck: {
              findUnique: async () => ({ ...stored }),
              updateMany: async ({ data }) => { stored = { ...stored, ...data, version: stored.version + 1 }; return { count: 1 } },
            },
          },
        },
        '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
        '@/lib/publish/passcode': { hashPasscode: (p) => p, MIN_PASSCODE_LENGTH: 6 },
        '@/lib/publish/layout': {
          copyPublishedSnapshot: async () => null, deletePresentationSnapshot: async () => ({ ok: true }),
          getLayoutServiceBaseUrl: () => 'https://layout.test', isStudioFrozenRotationEnabled: () => false,
          retryDeleteStaleSnapshots: async () => [],
        },
        '@/lib/publish/serialize': { isPublishVisibility: () => true, serializePublishedDeck: (d) => d },
        '@/lib/studio-p2-publish': { linkOriginOf: () => undefined },
        '@/lib/publish/qa-corpus': { isLegacyCorpusStatus: () => false, refreshQaCorpus: async () => {}, teardownQaCorpus: async () => {} },
        '@/lib/publish/qa-limits': { clampVisitorBurst: (n) => n, clampVisitorDaily: (n) => n },
        '@/lib/publish/qa': { isQaBackendConfigured: () => false },
      },
    }).load('app/api/publish/[slug]/route.ts')
    const offPatch = await slugMod.PATCH(
      { url: 'https://deckster.xyz/api/publish/off-slug', headers: new Headers(), json: async () => ({ narrationEnabled: true }) },
      { params: Promise.resolve({ slug: 'off-slug' }) }
    )
    eq(offPatch.status, 200, 'OFF: PATCH { narrationEnabled: true } returns 200')
    eq(stored.narrationEnabled, true, 'OFF: PATCH preserves narrationEnabled: true')
  }

  // 8b. OFF behavioral check: PublishedViewer DOES fetch manifest, Profile & Intelligence keep sample buttons,
  //     narration routes respond with fake replies (NOT 404), and PATCH /api/publish/[slug] preserves narrationEnabled: true!
  {
    const fetchCalls = []
    const runtime = createHooksRuntime()
    const loader = createModuleLoader({
      env: { ...CA2_2427_UAT_STUDIO_ENV, [FLAG]: 'false' },
      reactRuntime: runtime,
      globals: {
        document: makeFakeDocument(),
        Audio: makeFakeAudioClass([]),
        fetch: async (url) => {
          fetchCalls.push(String(url))
          if (String(url).includes('/api/narration/manifest')) {
            return { ok: true, status: 200, json: async () => FAKE_PLAYABLE_MANIFEST }
          }
          return { ok: true, status: 200, json: async () => ({}) }
        },
      },
      stubs: {
        ...makeUiStubs(),
        '@/components/published-presenter': { PublishedPresenter: () => createElement('div', { 'data-presenter': '1' }) },
        '@/components/published-qa-panel': { PublishedQaPanel: () => createElement('div', { 'data-qa': '1' }), useUnreadThreadCount: () => 0 },
        '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
        '@/components/publish/floating-presenter-tile': { FloatingPresenterTile: () => null },
        '@/lib/studio-comp4-helper-qa': { STUDIO_COMP4_HELPER_QA_ENABLED: false, shouldUseCompanionQaHelper: () => false },
        '@/components/publish/companion-qa-helper': { CompanionQaHelper: () => null },
      },
    })
    const { PublishedViewer } = loader.load('components/published-viewer.tsx')
    const tree = await runtime.settle(PublishedViewer, {
      title: 'Quarterly Review', slug: 'old-recorded-deck', layoutBaseUrl: 'https://layout.test',
      snapshotPresentationId: 'snap_1', slideCount: 4, allowPdf: true, allowPptx: true,
      ownerName: 'Alex', qaEnabled: true, initialFaq: [],
    })
    eq(fetchCalls.filter((u) => u.includes('/api/narration/manifest')).length, 1, 'OFF: PublishedViewer fetches manifest')
    eq(findNodes(tree, (n) => n.type === 'button' && n.props?.title === 'Present this deck').length, 1, 'OFF: PublishedViewer offers narrated Present')
    runtime.unmount()
  }

  // 8c. OFF narration routes return their normal fake responses (NOT silent-publish 404)
  {
    const NextResponse = class FakeNextResponse {
      constructor(body, init = {}) {
        this.status = init.status ?? 200
        this.body = body
        this.headers = new Headers(init.headers)
      }
      static json(body, init = {}) {
        return new FakeNextResponse(body, init)
      }
    }
    const offRouteStubs = {
      'next/server': { NextResponse, NextRequest: class {} },
      'next-auth': { getServerSession: async () => ({ user: { id: 'u1', email: 'owner@test.com' } }) },
      'next/headers': { cookies: async () => ({ get: () => undefined }) },
      '@/lib/auth-options': { authOptions: {} },
      '@/lib/api-hardening': { requireApprovedUser: async () => null },
      '@/lib/prisma': {
        prisma: {
          user: { findUnique: async () => ({ id: 'u1', email: 'owner@test.com' }) },
          publishedDeck: {
            findUnique: async () => ({
              userId: 'u1', sessionId: 's1', revokedAt: null, visibility: 'unlisted',
              passcodeHash: null, narrationEnabled: true, narrationBudgetMinutes: 20,
              qaReserveMinutes: 4, qaEnabled: false, narrationClosingScript: null,
              session: { finalPresentationId: 'pres_1' },
            }),
          },
          mediaSegment: {
            findUnique: async () => ({ userId: 'u1', presentationId: 'pres_1', assetPath: 'seg.mp3', status: 'ready', voiceId: 'ava' }),
          },
        },
      },
      '@/lib/service-url': { ServiceUrlConfigError: class extends Error {} },
      '@/lib/publish/passcode': { unlockCookieName: () => 'c', verifyUnlockCookie: () => true },
      '@/lib/publish/qa': { isQaBackendConfigured: () => false },
      '@/lib/layout-service-client': {
        getPresentation: async () => ({ slides: [{ slide_id: 's1', script: 'Hello world' }] }),
        getLayoutServiceUrl: () => 'https://layout.test',
      },
      '@/lib/narration/voices': {
        NARRATION_VOICES: [{ id: 'ava', name: 'Ava', description: 'Clear', costPerMinuteUsd: 0.01, firstAudioSeconds: 1.0, responseFormat: 'mp3', model: 'm', providerVoice: 'v' }],
        DEFAULT_VOICE_ID: 'ava',
        getVoice: () => ({ id: 'ava', name: 'Ava', description: 'Clear', costPerMinuteUsd: 0.01, firstAudioSeconds: 1.0, responseFormat: 'mp3', model: 'm', providerVoice: 'v' }),
        canSpeakLiveAnswers: () => true,
        isKnownVoiceId: (id) => id === 'ava',
      },
      '@/lib/narration/tts': { synthesize: async () => ({ format: 'mp3', audio: Buffer.from('mp3'), firstAudioSeconds: 0.5 }), isNarrationConfigured: () => true, billedCostUsd: async () => 0.01, PCM_SAMPLE_RATE: 24000, PCM_BYTES_PER_SAMPLE: 2 },
      '@/lib/narration/wav': { pcmToWav: (b) => b },
      '@/lib/narration/media-store': {
        contentKey: () => 'k1',
        getMedia: async () => ({ body: Buffer.from('AUDIO'), contentType: 'audio/mpeg' }),
        putMedia: async () => ({ ok: true }),
        mediaStoreStatus: async () => ({ ok: true }),
        voiceSamplePath: () => 'sample/ava.mp3',
      },
      '@/lib/narration/voice-store': {
        getSessionVoiceId: async () => ({ voiceId: 'ava', persisted: true }),
        setSessionVoiceId: async () => ({ persisted: true, found: true }),
      },
      '@/lib/narration/segments': { findReadySegment: async () => null, recordSegment: async () => {}, segmentPath: () => 'p', deckSegmentSummary: async () => ({}) },
      '@/lib/narration/manifest': { buildManifest: async () => ({ voiceName: 'Ava', slides: [], closing: null, missing: 0, totalDurationMs: 0 }) },
      '@/lib/narration/budget': { resolveBudget: () => null },
      '@/lib/narration/model-router': { narrationCallContext: () => undefined },
      '@/lib/narration/spoken': { DEFAULT_CLOSING_LINE: 'Thanks' },
      '@/lib/wallet': { debitWallet: async () => {}, InsufficientFundsError: class extends Error {} },
      '@/lib/studio-deck-bindings': {
        deckBindingsReadMode: () => 'off',
        findOwnedSessionByBoundFinalPresentation: async () => null,
        noteDeckBindingShadow: () => {},
        resolveAuthoritativeSlotPresentationId: async () => 'pres_1',
      },
    }

    for (const rawVal of [undefined, 'false', '1', 'TRUE']) {
      const env = rawVal === undefined ? {} : { [FLAG]: rawVal }
      const loader = createModuleLoader({ env, stubs: offRouteStubs })
      const renderRes = await loader.load('app/api/narration/render/route.ts').POST({ json: async () => ({ slug: 'old-slug', estimate: true }) })
      eq(renderRes.status, 200, `OFF (${rawVal}): render estimate returns 200`)
      const manifestRes = await loader.load('app/api/narration/manifest/route.ts').GET({ url: 'https://deckster.xyz/api/narration/manifest?slug=old-slug' })
      eq(manifestRes.status, 200, `OFF (${rawVal}): manifest returns 200`)
      const segRes = await loader.load('app/api/narration/segment/[segmentId]/route.ts').GET({ url: 'https://deckster.xyz/api/narration/segment/seg-1?slug=old-slug' }, { params: Promise.resolve({ segmentId: 'seg-1' }) })
      eq(segRes.status, 200, `OFF (${rawVal}): segment returns 200`)
      const voiceGet = await loader.load('app/api/narration/voice/route.ts').GET({ url: 'https://deckster.xyz/api/narration/voice?sessionId=s1' })
      eq(voiceGet.status, 200, `OFF (${rawVal}): voice GET returns 200`)
      const voicePatch = await loader.load('app/api/narration/voice/route.ts').PATCH({ json: async () => ({ sessionId: 's1', voiceId: 'ava' }) })
      eq(voicePatch.status, 200, `OFF (${rawVal}): voice PATCH returns 200`)
      const sampleRes = await loader.load('app/api/narration/voice/sample/[voiceId]/route.ts').GET({}, { params: Promise.resolve({ voiceId: 'ava' }) })
      eq(sampleRes.status, 200, `OFF (${rawVal}): voice sample returns 200`)
    }
  }
})

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\nSummary: ${sectionsPassed}/${sectionsPassed + sectionsFailed} sections passed, ${assertionCount} assertions total.`)
if (sectionsFailed > 0) {
  process.exit(1)
}
