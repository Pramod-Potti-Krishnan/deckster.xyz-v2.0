// Piece 114: Keyboard focus in dialogs & accessible labels on icon-only controls
// (NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED, literal 'true' only, default OFF).
// Plain-Node offline proof: real TSX transpilation + VM + interactive mini-DOM React reconciler
// + react-dom/server OFF parity vs exact base b842a39f + PostCSS audit.
// ZERO Chrome/Playwright, ZERO next build, ZERO network, ZERO DB, ZERO secrets.
// Run: node scripts/test-order-dialog-focus-114.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import postcss from 'postcss'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(ROOT, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

// Fail closed if any code attempts outbound network access.
globalThis.fetch = () => {
  throw new Error('network is forbidden in offline proof 114')
}

const FLAG = 'NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED'
const BASE_COMMIT = process.env.PIECE_114_BASE_COMMIT || 'b842a39ff1a404a6bfcfcb4f09cbda0a808dfecd'

const FILES = Object.freeze({
  primitives: 'components/studio-sections-v2/frame/primitives.tsx',
  publishedPresenter: 'components/published-presenter.tsx',
  publishedViewer: 'components/published-viewer.tsx',
  slideFormatPanel: 'components/element-format-panel/slide-format-panel.tsx',
  slideThumbnailStrip: 'components/slide-thumbnail-strip.tsx',
  studioThumbnailsCss: 'components/studio-thumbnails.css',
  onboardingModal: 'components/onboarding-modal.tsx',
})

const OFF_FLAG_VALUES = [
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

// CA2-2427 recorded Studio UAT flags (081 stays OFF).
const UAT_ENV = Object.freeze({
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_P2_PUBLISH: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
  NEXT_PUBLIC_STUDIO_SV2_THEMES: 'true',
  NEXT_PUBLIC_STUDIO_SLIDE_RAIL_V2: 'true',
  NEXT_PUBLIC_STUDIO_RAIL_LAYOUT_LABELS: 'true',
})

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

// CA2-2460 §F: strip ALL GIT_* environment variables on every git subprocess.
const cleanGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))

const git = (args) =>
  execFileSync('git', args, {
    cwd: ROOT,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  })

function baseSource(rel) {
  try {
    git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`])
    return git(['show', `${BASE_COMMIT}:${rel}`])
  } catch {
    return null
  }
}

const HAVE_BASE = baseSource(FILES.primitives) !== null

// ------------------------------------------------------------------
// Test runner with assertion counters
// ------------------------------------------------------------------
let totalAssertions = 0
let sectionsPassed = 0
let sectionsFailed = 0
const sectionResults = []

const check = (fn, ...args) => {
  totalAssertions += 1
  return fn(...args)
}

async function section(name, fn) {
  try {
    const detail = await fn()
    sectionsPassed += 1
    sectionResults.push({ name, pass: true, detail })
    console.log(`PASS [${sectionsPassed + sectionsFailed}] ${name}${detail ? ` — ${detail}` : ''}`)
  } catch (err) {
    sectionsFailed += 1
    sectionResults.push({ name, pass: false, error: err?.message || String(err) })
    console.error(`FAIL [${sectionsPassed + sectionsFailed}] ${name}`)
    console.error(`  ${err?.message || String(err)}`)
  }
}

// ------------------------------------------------------------------
// Transpiler cache & module loader (supports bare-VM without process)
// ------------------------------------------------------------------
const transpileCache = new Map()
function compileTs(rel, source) {
  const key = `${rel}\0${source}`
  if (!transpileCache.has(key)) {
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
    if (errors.length > 0) {
      throw new Error(
        `${rel} transpile failed: ${errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join('; ')}`,
      )
    }
    transpileCache.set(key, out.outputText)
  }
  return transpileCache.get(key)
}

function makeIconProxy() {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === '__esModule') return true
        if (typeof prop !== 'string') return undefined
        const Icon = (props) => React.createElement('svg', { 'data-icon': prop, ...props })
        Icon.displayName = `Icon(${prop})`
        return Icon
      },
    },
  )
}

function makePassthroughProxy(prefix = 'ui') {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === '__esModule') return true
        if (typeof prop !== 'string') return undefined
        const Comp = ({ children }) =>
          React.createElement('div', { 'data-stub': `${prefix}:${prop}` }, children)
        Comp.displayName = `${prefix}:${prop}`
        return Comp
      },
    },
  )
}

function makeLoader({ env = {}, bareVm = false, overrides = {}, stubs = {}, globals = {} } = {}) {
  const cache = new Map()
  const exists = (rel) =>
    rel in overrides || (fs.existsSync(path.join(ROOT, rel)) && fs.statSync(path.join(ROOT, rel)).isFile())

  const resolveRel = (spec, fromRel) => {
    const base = spec.startsWith('@/') ? spec.slice(2) : path.posix.join(path.posix.dirname(fromRel), spec)
    for (const ext of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
      if (exists(base + ext) && /\.tsx?$/.test(base + ext)) return base + ext
    }
    throw new Error(`Unresolved import ${spec} from ${fromRel}`)
  }

  const sandboxBase = {
    console,
    URL,
    Buffer,
    Error,
    TypeError,
    RangeError,
    ReferenceError,
    Date,
    Math,
    JSON,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Symbol,
    Promise,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...globals,
  }
  if (!bareVm) {
    sandboxBase.process = { env: { ...env } }
  }
  const vmContext = vm.createContext(sandboxBase)

  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const source = rel in overrides ? overrides[rel] : read(rel)
    const code = compileTs(rel, source)
    const req = (spec) => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec === 'react') return React
      if (spec === 'react/jsx-runtime') return jsxRuntime
      if (spec === 'lucide-react') return makeIconProxy()
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveRel(spec, rel))
      return nodeRequire(spec)
    }
    const fn = vm.runInContext(`(function(module, exports, require){${code}\n})`, vmContext, {
      filename: rel,
    })
    fn(mod, mod.exports, req)
    return mod.exports
  }

  return { load }
}

// ------------------------------------------------------------------
// Miniature interactive DOM + multi-component React fiber reconciler
// ------------------------------------------------------------------
function createFakeEvent(type, init = {}) {
  return {
    type,
    key: init.key ?? '',
    shiftKey: Boolean(init.shiftKey),
    ctrlKey: Boolean(init.ctrlKey),
    metaKey: Boolean(init.metaKey),
    altKey: Boolean(init.altKey),
    target: init.target ?? null,
    currentTarget: init.currentTarget ?? null,
    defaultPrevented: false,
    propagationStopped: false,
    immediatePropagationStopped: false,
    preventDefault() {
      this.defaultPrevented = true
    },
    stopPropagation() {
      this.propagationStopped = true
    },
    stopImmediatePropagation() {
      this.propagationStopped = true
      this.immediatePropagationStopped = true
    },
  }
}

function createDomEnv() {
  const docListeners = new Map()
  const winListeners = new Map()
  const focusLog = []

  const addL = (map, type, fn) => {
    if (!map.has(type)) map.set(type, new Set())
    map.get(type).add(fn)
  }
  const remL = (map, type, fn) => {
    map.get(type)?.delete(fn)
  }

  class FakeElement {
    constructor(tagName) {
      this.tagName = String(tagName).toUpperCase()
      this.parentElement = null
      this.children = []
      this.attributes = new Map()
      this.style = {}
      this.disabled = false
      this.hidden = false
      this.inert = false
      this.tabIndex = undefined
      this.type = ''
      this.value = ''
      this.selectionStart = 0
      this.selectionEnd = 0
      this.className = ''
      this.textContent = ''
      this.reactProps = {}
      this.isConnected = false
      this.throwOnFocus = false
      this.focusCount = 0
    }

    appendChild(child) {
      if (child.parentElement) child.parentElement.removeChild(child)
      child.parentElement = this
      this.children.push(child)
      setConnectedSubtree(child, this.isConnected)
      return child
    }

    removeChild(child) {
      const i = this.children.indexOf(child)
      if (i >= 0) {
        this.children.splice(i, 1)
        child.parentElement = null
        setConnectedSubtree(child, false)
      }
      return child
    }

    setAttribute(name, val) {
      const k = name.toLowerCase()
      this.attributes.set(k, String(val))
      if (k === 'disabled') this.disabled = true
      if (k === 'hidden') this.hidden = true
      if (k === 'inert') this.inert = true
      if (k === 'tabindex') this.tabIndex = Number(val)
      if (k === 'type') this.type = String(val)
      if (k === 'class') this.className = String(val)
    }

    removeAttribute(name) {
      const k = name.toLowerCase()
      this.attributes.delete(k)
      if (k === 'disabled') this.disabled = false
      if (k === 'hidden') this.hidden = false
      if (k === 'inert') this.inert = false
      if (k === 'tabindex') this.tabIndex = undefined
    }

    hasAttribute(name) {
      const k = name.toLowerCase()
      if (k === 'disabled') return this.disabled || this.attributes.has(k)
      if (k === 'hidden') return this.hidden || this.attributes.has(k)
      if (k === 'inert') return this.inert || this.attributes.has(k)
      return this.attributes.has(k)
    }

    getAttribute(name) {
      const k = name.toLowerCase()
      if (this.attributes.has(k)) return this.attributes.get(k)
      if (k === 'tabindex' && typeof this.tabIndex === 'number') return String(this.tabIndex)
      if (k === 'type' && this.type) return this.type
      return null
    }

    contains(node) {
      let cur = node
      while (cur) {
        if (cur === this) return true
        cur = cur.parentElement || null
      }
      return false
    }

    matches(selectorList) {
      const parts = selectorList.split(',').map((s) => s.trim()).filter(Boolean)
      return parts.some((sel) => matchSimpleSelector(this, sel))
    }

    closest(selector) {
      let cur = this
      while (cur) {
        if (cur.matches(selector)) return cur
        cur = cur.parentElement
      }
      return null
    }

    querySelectorAll(selectorList) {
      const out = []
      const walk = (node) => {
        for (const child of node.children) {
          if (child.matches(selectorList)) out.push(child)
          walk(child)
        }
      }
      walk(this)
      return out
    }

    querySelector(selectorList) {
      return this.querySelectorAll(selectorList)[0] ?? null
    }

    focus() {
      this.focusCount += 1
      focusLog.push(this)
      if (this.throwOnFocus) throw new Error('synthetic focus error')
      document.activeElement = this
    }
  }

  function setConnectedSubtree(el, connected) {
    el.isConnected = connected
    for (const c of el.children) setConnectedSubtree(c, connected)
  }

  function matchSimpleSelector(el, sel) {
    let s = sel.trim()
    // Extract :not(...) clauses
    const nots = []
    s = s.replace(/:not\(([^)]+)\)/g, (_m, inner) => {
      nots.push(inner.trim())
      return ''
    })
    // Tag check at start
    const tagMatch = /^([a-zA-Z0-9_-]+)/.exec(s)
    if (tagMatch) {
      if (el.tagName !== tagMatch[1].toUpperCase()) return false
      s = s.slice(tagMatch[0].length)
    }
    // Attribute checks [attr] or [attr='val'] or [attr="val"]
    const attrRe = /\[([a-zA-Z0-9_-]+)(?:=(?:'([^']*)'|"([^"]*)"|([^\]]*)))?\]/g
    let m
    while ((m = attrRe.exec(s)) !== null) {
      const attrName = m[1]
      const expected = m[2] ?? m[3] ?? m[4]
      if (expected === undefined) {
        if (!el.hasAttribute(attrName)) return false
      } else {
        if (el.getAttribute(attrName) !== expected) return false
      }
    }
    for (const neg of nots) {
      if (matchSimpleSelector(el, neg)) return false
    }
    return true
  }

  const body = new FakeElement('body')
  body.isConnected = true

  const document = {
    body,
    activeElement: body,
    fullscreenElement: null,
    createElement(tag) {
      return new FakeElement(tag)
    },
    addEventListener(type, fn) {
      addL(docListeners, type, fn)
    },
    removeEventListener(type, fn) {
      remL(docListeners, type, fn)
    },
    dispatchEvent(ev) {
      const target = ev.target ?? document.activeElement ?? body
      ev.target = target
      ev.currentTarget = document
      for (const fn of [...(docListeners.get(ev.type) ?? [])]) {
        if (ev.immediatePropagationStopped) break
        fn(ev)
      }
      if (!ev.propagationStopped) {
        ev.currentTarget = window
        for (const fn of [...(winListeners.get(ev.type) ?? [])]) {
          if (ev.immediatePropagationStopped) break
          fn(ev)
        }
      }
      return !ev.defaultPrevented
    },
    getListenerCount(type) {
      return (docListeners.get(type)?.size ?? 0) + (winListeners.get(type)?.size ?? 0)
    },
  }

  const window = {
    document,
    addEventListener(type, fn) {
      addL(winListeners, type, fn)
    },
    removeEventListener(type, fn) {
      remL(winListeners, type, fn)
    },
    dispatchEvent(ev) {
      ev.currentTarget = window
      for (const fn of [...(winListeners.get(ev.type) ?? [])]) {
        if (ev.immediatePropagationStopped) break
        fn(ev)
      }
      return !ev.defaultPrevented
    },
    getComputedStyle(el) {
      const classes = String(el.className || '').split(/\s+/).filter(Boolean)
      const display = el.style?.display || (classes.includes('hidden') ? 'none' : 'block')
      let visibility = el.style?.visibility || ''
      if (!visibility) {
        let cur = el.parentElement
        while (cur) {
          if (cur.style?.visibility) {
            visibility = cur.style.visibility
            break
          }
          cur = cur.parentElement
        }
      }
      return {
        display,
        visibility: visibility || 'visible',
      }
    },
  }

  return { FakeElement, body, document, window, focusLog }
}

function createInteractiveReact(dom) {
  let currentFiber = null
  let dirty = false
  const pendingEffects = []

  const depsChanged = (prev, next) => {
    if (!prev || !next) return true
    if (prev.length !== next.length) return true
    for (let i = 0; i < next.length; i += 1) {
      if (!Object.is(prev[i], next[i])) return true
    }
    return false
  }

  const hooksImpl = {
    useState(initial) {
      const f = currentFiber
      const i = f.cursor++
      if (!(i in f.hooks)) {
        f.hooks[i] = { value: typeof initial === 'function' ? initial() : initial }
      }
      const slot = f.hooks[i]
      const setter = (upd) => {
        const next = typeof upd === 'function' ? upd(slot.value) : upd
        if (!Object.is(next, slot.value)) {
          slot.value = next
          dirty = true
        }
      }
      return [slot.value, setter]
    },
    useRef(initial) {
      const f = currentFiber
      const i = f.cursor++
      if (!(i in f.hooks)) f.hooks[i] = { current: initial }
      return f.hooks[i]
    },
    useMemo(fn, deps) {
      const f = currentFiber
      const i = f.cursor++
      const prev = f.hooks[i]
      if (!prev || depsChanged(prev.deps, deps)) {
        f.hooks[i] = { value: fn(), deps }
      }
      return f.hooks[i].value
    },
    useCallback(fn, deps) {
      return hooksImpl.useMemo(() => fn, deps)
    },
    useEffect(fn, deps) {
      const f = currentFiber
      const i = f.cursor++
      const prev = f.hooks[i]
      if (!prev || depsChanged(prev.deps, deps)) {
        const slot = prev ?? { cleanup: undefined, deps: undefined }
        slot.deps = deps
        f.hooks[i] = slot
        pendingEffects.push(() => {
          if (typeof slot.cleanup === 'function') {
            const c = slot.cleanup
            slot.cleanup = undefined
            c()
          }
          slot.cleanup = fn()
        })
      }
    },
    useLayoutEffect(fn, deps) {
      hooksImpl.useEffect(fn, deps)
    },
  }

  const fakeReact = { ...React, ...hooksImpl }

  function normalizeChildren(children) {
    if (children === null || children === undefined || typeof children === 'boolean') return []
    const arr = Array.isArray(children) ? children : [children]
    const flat = []
    for (const item of arr) {
      if (item === null || item === undefined || typeof item === 'boolean') continue
      if (Array.isArray(item)) flat.push(...normalizeChildren(item))
      else flat.push(item)
    }
    return flat
  }

  function applyPropsToDom(el, props) {
    el.reactProps = props || {}
    el.attributes.clear()
    el.disabled = false
    el.hidden = false
    el.inert = false
    el.tabIndex = undefined
    el.type = ''
    el.className = ''
    el.style = {}
    for (const [k, v] of Object.entries(props || {})) {
      if (k === 'children' || k === 'ref' || k === 'key' || k.startsWith('on')) continue
      if (v === undefined || v === null || v === false) continue
      if (k === 'className') {
        el.className = String(v)
        el.attributes.set('class', String(v))
      } else if (k === 'style' && typeof v === 'object') {
        el.style = { ...v }
      } else if (k === 'disabled') {
        el.disabled = Boolean(v)
        if (v) el.attributes.set('disabled', '')
      } else if (k === 'hidden') {
        el.hidden = Boolean(v)
        if (v) el.attributes.set('hidden', '')
      } else if (k === 'inert') {
        el.inert = Boolean(v)
        if (v) el.attributes.set('inert', '')
      } else if (k === 'tabIndex') {
        el.tabIndex = Number(v)
        el.attributes.set('tabindex', String(v))
      } else if (k === 'type') {
        el.type = String(v)
        el.attributes.set('type', String(v))
      } else if (k === 'value') {
        el.value = String(v)
      } else if (k === 'contentEditable') {
        el.attributes.set('contenteditable', v === true ? 'true' : String(v))
      } else {
        el.attributes.set(k.toLowerCase(), v === true ? '' : String(v))
      }
    }
    if (props?.ref && typeof props.ref === 'object') {
      props.ref.current = el
    } else if (typeof props?.ref === 'function') {
      props.ref(el)
    }
  }

  function unmountFiber(fiber) {
    if (!fiber) return
    for (const child of fiber.childFibers || []) unmountFiber(child)
    if (fiber.hooks) {
      for (const h of fiber.hooks) {
        if (h && typeof h.cleanup === 'function') {
          const c = h.cleanup
          h.cleanup = undefined
          c()
        }
      }
    }
    if (fiber.dom && fiber.dom.parentElement) {
      fiber.dom.parentElement.removeChild(fiber.dom)
    }
    if (fiber.props?.ref && typeof fiber.props.ref === 'object' && fiber.props.ref.current === fiber.dom) {
      fiber.props.ref.current = null
    }
  }

  function reconcileChildren(parentDom, prevFibers, nextElements) {
    const nextFibers = []
    const usedPrev = new Set()
    const domOrder = []

    for (let i = 0; i < nextElements.length; i += 1) {
      const el = nextElements[i]
      if (typeof el === 'string' || typeof el === 'number') {
        continue
      }
      const prev = prevFibers[i]
      const canReuse = prev && !usedPrev.has(prev) && prev.type === el.type && prev.key === el.key
      const fiber = canReuse
        ? prev
        : { type: el.type, key: el.key, hooks: [], cursor: 0, dom: null, childFibers: [], props: el.props }
      if (canReuse) usedPrev.add(prev)
      fiber.props = el.props

      if (el.type === React.Fragment) {
        const sub = reconcileChildren(parentDom, fiber.childFibers, normalizeChildren(el.props?.children))
        fiber.childFibers = sub.fibers
        domOrder.push(...sub.doms)
      } else if (typeof el.type === 'function' || (el.type && typeof el.type === 'object' && typeof el.type.render === 'function')) {
        fiber.cursor = 0
        const prevCurrent = currentFiber
        currentFiber = fiber
        let rendered
        try {
          rendered = typeof el.type === 'function' ? el.type(el.props) : el.type.render(el.props, el.props?.ref ?? null)
        } finally {
          currentFiber = prevCurrent
        }
        const sub = reconcileChildren(parentDom, fiber.childFibers, normalizeChildren(rendered))
        fiber.childFibers = sub.fibers
        domOrder.push(...sub.doms)
      } else if (typeof el.type === 'string') {
        if (!fiber.dom) {
          fiber.dom = dom.document.createElement(el.type)
        }
        applyPropsToDom(fiber.dom, el.props)
        const kids = normalizeChildren(el.props?.children)
        const textOnly = kids.filter((k) => typeof k === 'string' || typeof k === 'number').join('')
        fiber.dom.textContent = textOnly
        const sub = reconcileChildren(fiber.dom, fiber.childFibers, kids)
        fiber.childFibers = sub.fibers
        syncDomChildren(fiber.dom, sub.doms)
        domOrder.push(fiber.dom)
      }

      nextFibers.push(fiber)
    }

    for (const prev of prevFibers) {
      if (!usedPrev.has(prev)) unmountFiber(prev)
    }

    return { fibers: nextFibers, doms: domOrder }
  }

  function syncDomChildren(parentDom, orderedDoms) {
    const keep = new Set(orderedDoms)
    for (const existing of [...parentDom.children]) {
      if (!keep.has(existing)) parentDom.removeChild(existing)
    }
    parentDom.children = []
    for (const child of orderedDoms) {
      parentDom.appendChild(child)
    }
  }

  function mount(Component, initialProps = {}) {
    const host = dom.document.createElement('div')
    dom.body.appendChild(host)
    let rootFibers = []
    let props = initialProps

    function commitAndFlush(nextProps = props) {
      props = nextProps
      let loops = 0
      do {
        dirty = false
        const { fibers, doms } = reconcileChildren(host, rootFibers, [
          React.createElement(Component, props),
        ])
        rootFibers = fibers
        syncDomChildren(host, doms)
        while (pendingEffects.length > 0) {
          const eff = pendingEffects.shift()
          eff()
        }
        if (++loops > 30) throw new Error('Render/effect loop exceeded limit')
      } while (dirty || pendingEffects.length > 0)
    }

    commitAndFlush(initialProps)

    return {
      host,
      render(nextProps = props) {
        commitAndFlush(nextProps)
      },
      flush() {
        if (dirty || pendingEffects.length > 0) commitAndFlush(props)
      },
      unmount() {
        for (const f of rootFibers) unmountFiber(f)
        rootFibers = []
        if (host.parentElement) host.parentElement.removeChild(host)
      },
    }
  }

  return { React: fakeReact, mount }
}

function loadInteractivePrimitives({ enabled, overrides = {} }) {
  const dom = createDomEnv()
  const runtime = createInteractiveReact(dom)
  const env = enabled ? { [FLAG]: 'true' } : {}
  const loader = makeLoader({
    env,
    overrides,
    stubs: {
      react: runtime.React,
      'react/jsx-runtime': jsxRuntime,
    },
    globals: {
      document: dom.document,
      window: dom.window,
    },
  })
  const primitives = loader.load(FILES.primitives)
  return { dom, runtime, loader, ...primitives }
}

// Helper to type a character into the currently focused input (simulating real browser typing)
function typeIntoInput(dom, runtimeMount, inputEl, ch) {
  const beforeActive = dom.document.activeElement
  if (beforeActive !== inputEl) {
    return { typed: false, activeBefore: beforeActive }
  }
  const pos = inputEl.selectionStart
  const end = inputEl.selectionEnd
  const nextVal = inputEl.value.slice(0, pos) + ch + inputEl.value.slice(end)
  inputEl.value = nextVal
  inputEl.selectionStart = pos + ch.length
  inputEl.selectionEnd = pos + ch.length
  inputEl.reactProps.onChange?.({ target: inputEl })
  runtimeMount.flush()
  return {
    typed: true,
    activeAfter: dom.document.activeElement,
    value: inputEl.value,
    selectionStart: inputEl.selectionStart,
    selectionEnd: inputEl.selectionEnd,
  }
}

function describeEl(el) {
  if (!el) return String(el)
  const role = el.getAttribute?.('role')
  const label = el.getAttribute?.('aria-label')
  const id = el.getAttribute?.('id')
  return `<${String(el.tagName || '').toLowerCase()}${id ? `#${id}` : ''}${role ? `[role=${role}]` : ''}${label ? `[aria-label=${JSON.stringify(label)}]` : ''}>`
}

function assertSameEl(actual, expected, msg) {
  if (actual !== expected) {
    throw new assert.AssertionError({
      message: `${msg} (actual: ${describeEl(actual)}, expected: ${describeEl(expected)})`,
      actual: describeEl(actual),
      expected: describeEl(expected),
    })
  }
}

// ------------------------------------------------------------------
// Section 1: Red-first core — typing 3 letters while parent supplies
//            a new onClose each render (direct Sv2Dialog + real Themes RenameDialog)
// ------------------------------------------------------------------
await section('1. Sv2Dialog preserves focused input & caret while parent supplies new onClose each render (ON)', () => {
  const { dom, runtime, loader, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })
  const opener = dom.document.createElement('button')
  opener.setAttribute('aria-label', 'Open rename')
  dom.body.appendChild(opener)
  opener.focus()

  const closeVersions = []
  let renderCount = 0

  function ControlledParent() {
    renderCount += 1
    const myVersion = renderCount
    const [open, setOpen] = runtime.React.useState(true)
    const [value, setValue] = runtime.React.useState('')
    // Fresh closure on EVERY single render — reproduces the exact bug in b842a39f!
    const handleClose = () => {
      closeVersions.push(myVersion)
      setOpen(false)
    }
    if (!open) return runtime.React.createElement('div', { id: 'closed' })
    return runtime.React.createElement(
      Sv2Dialog,
      { title: 'Rename this theme', onClose: handleClose },
      runtime.React.createElement(
        'label',
        null,
        runtime.React.createElement('span', null, 'Theme name'),
        runtime.React.createElement('input', {
          type: 'text',
          value,
          onChange: (e) => setValue(e.target.value),
        }),
      ),
    )
  }

  const mounted = runtime.mount(ControlledParent)
  const dialogEl = mounted.host.querySelector('[role="dialog"]')
  const inputEl = mounted.host.querySelector('input')
  check(assert.ok, dialogEl, 'dialog mounted')
  check(assert.ok, inputEl, 'input mounted')
  check(assertSameEl, dom.document.activeElement, dialogEl, 'initial mount focuses dialog container once')
  check(assert.equal, dialogEl.focusCount, 1, 'dialog focused strictly once on open')

  // Focus input and type 3 letters while parent passes a brand-new onClose closure on every keystroke.
  inputEl.focus()
  inputEl.selectionStart = 0
  inputEl.selectionEnd = 0
  check(assertSameEl, dom.document.activeElement, inputEl, 'input receives focus')

  const r1 = typeIntoInput(dom, mounted, inputEl, 'a')
  check(assert.equal, r1.typed, true, 'letter 1 typed into focused input')
  check(assertSameEl, r1.activeAfter, inputEl, 'after letter 1 ("a"), focus stays on input (not stolen by dialog container!)')
  check(assert.equal, r1.selectionStart, 1, 'after letter 1, caret selectionStart === 1')
  check(assert.equal, r1.selectionEnd, 1, 'after letter 1, caret selectionEnd === 1')

  const r2 = typeIntoInput(dom, mounted, inputEl, 'b')
  check(assert.equal, r2.typed, true, 'letter 2 typed into same focused input')
  check(assertSameEl, r2.activeAfter, inputEl, 'after letter 2 ("ab"), focus stays on input')
  check(assert.equal, r2.selectionStart, 2, 'after letter 2, caret selectionStart === 2')
  check(assert.equal, r2.selectionEnd, 2, 'after letter 2, caret selectionEnd === 2')

  const r3 = typeIntoInput(dom, mounted, inputEl, 'c')
  check(assert.equal, r3.typed, true, 'letter 3 typed into same focused input')
  check(assertSameEl, r3.activeAfter, inputEl, 'after letter 3 ("abc"), focus stays on input')
  check(assert.equal, r3.value, 'abc', 'input value accumulated all 3 letters')
  check(assert.equal, r3.selectionStart, 3, 'after letter 3, caret selectionStart === 3')
  check(assert.equal, r3.selectionEnd, 3, 'after letter 3, caret selectionEnd === 3')
  check(assert.equal, dialogEl.focusCount, 1, 'dialog container was NEVER refocused during 3 parent re-renders')
  check(assert.equal, renderCount, 4, 'parent actually re-rendered with 4 distinct onClose closures')

  // Mid-string caret preservation (insert "X" at index 1 of "abc" -> "aXbc", caret at 2).
  inputEl.selectionStart = 1
  inputEl.selectionEnd = 1
  const rMid = typeIntoInput(dom, mounted, inputEl, 'X')
  check(assert.equal, rMid.value, 'aXbc', 'mid-string edit applied')
  check(assertSameEl, rMid.activeAfter, inputEl, 'mid-string edit keeps focus on input')
  check(assert.equal, rMid.selectionStart, 2, 'mid-string caret stays at index 2')

  // Press Escape -> MUST invoke the LATEST onClose closure (renderCount === 5), NOT initial v1!
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Escape' }))
  mounted.flush()
  check(assert.deepEqual, closeVersions, [5], 'Escape invokes latest onClose callback via ref (not stale v1)')
  check(assertSameEl, dom.document.activeElement, opener, 'unmount returns focus to connected opener')
  check(assert.equal, dom.document.getListenerCount('keydown'), 0, 'no leaked keydown listeners after close')
  mounted.unmount()

  // Also test REAL Themes RenameDialog (components/studio-sections-v2/themes/dialogs.tsx) with fresh onClose!
  const themesDom = createDomEnv()
  const themesRuntime = createInteractiveReact(themesDom)
  const themesLoader = makeLoader({
    env: { [FLAG]: 'true' },
    stubs: {
      react: themesRuntime.React,
      'react/jsx-runtime': jsxRuntime,
      './icons': { Ic: () => null },
      './slide': { Sv2Slide: () => null },
      './model': { KD: [['title', 'Title']] },
      '@/lib/studio-brand-kit': {
        BRAND_COPY: {},
        BRAND_EXTRACT_WORDS: {},
        BRAND_COLOUR_KEYS: [],
        BRAND_COLOUR_LABELS: {},
      },
    },
    globals: { document: themesDom.document, window: themesDom.window },
  })
  const { RenameDialog } = themesLoader.load('components/studio-sections-v2/themes/dialogs.tsx')
  const themesOpener = themesDom.document.createElement('button')
  themesDom.body.appendChild(themesOpener)
  themesOpener.focus()

  let themeCloseVersion = 0
  let closedWithVersion = null
  function ThemesRenameParent() {
    themeCloseVersion += 1
    const v = themeCloseVersion
    const [open, setOpen] = themesRuntime.React.useState(true)
    const [name, setName] = themesRuntime.React.useState('')
    if (!open) return null
    return themesRuntime.React.createElement(RenameDialog, {
      value: name,
      busy: false,
      onChange: (next) => setName(next),
      onSave: () => {},
      onClose: () => {
        closedWithVersion = v
        setOpen(false)
      },
    })
  }
  const tm = themesRuntime.mount(ThemesRenameParent)
  const themeInput = tm.host.querySelector('input')
  check(assert.ok, themeInput, 'real Themes RenameDialog input mounted')
  themeInput.focus()
  themeInput.selectionStart = 0
  themeInput.selectionEnd = 0
  for (const ch of ['N', 'e', 'w']) {
    const res = typeIntoInput(themesDom, tm, themeInput, ch)
    check(assert.equal, res.typed, true, `Themes RenameDialog typed "${ch}"`)
    check(assert.equal, res.activeAfter, themeInput, `Themes RenameDialog keeps focus after "${ch}"`)
  }
  check(assert.equal, themeInput.value, 'New', 'Themes RenameDialog accumulated "New"')
  check(assert.equal, themeInput.selectionStart, 3, 'Themes RenameDialog caret at 3')
  themesDom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Escape' }))
  tm.flush()
  check(assert.equal, closedWithVersion, 4, 'Themes RenameDialog Escape uses latest onClose')
  check(assert.equal, themesDom.document.activeElement, themesOpener, 'Themes RenameDialog restores focus to opener')
  tm.unmount()

  return '3 letters + mid-caret + real Themes RenameDialog + latest onClose ref'
})

// ------------------------------------------------------------------
// Section 2: Tab & Shift+Tab cycling across visible enabled controls
//            + empty focusable list focusing container
// ------------------------------------------------------------------
await section('2. Sv2Dialog Tab / Shift+Tab cycling, hidden/disabled filtering, and empty-list container fallback (ON)', () => {
  const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })
  const opener = dom.document.createElement('button')
  dom.body.appendChild(opener)
  opener.focus()

  function MixedControlsDialog() {
    return runtime.React.createElement(
      Sv2Dialog,
      {
        title: 'Mixed controls',
        onClose: () => {},
        footer: runtime.React.createElement(
          runtime.React.Fragment,
          null,
          runtime.React.createElement('button', { type: 'button', disabled: true, id: 'disabled-btn' }, 'Disabled'),
          runtime.React.createElement('button', { type: 'button', id: 'save-btn' }, 'Save'),
        ),
      },
      runtime.React.createElement('input', { type: 'text', id: 'field-1' }),
      runtime.React.createElement('input', { type: 'hidden', id: 'hidden-input' }),
      runtime.React.createElement('button', { type: 'button', hidden: true, id: 'hidden-attr-btn' }, 'Hidden attr'),
      runtime.React.createElement('button', { type: 'button', style: { display: 'none' }, id: 'disp-none-btn' }, 'Display none'),
      runtime.React.createElement('button', { type: 'button', style: { visibility: 'hidden' }, id: 'vis-hidden-btn' }, 'Vis hidden'),
      runtime.React.createElement('div', { 'aria-hidden': 'true' },
        runtime.React.createElement('button', { type: 'button', id: 'aria-hidden-btn' }, 'Aria hidden'),
      ),
      runtime.React.createElement('div', { inert: true },
        runtime.React.createElement('button', { type: 'button', id: 'inert-btn' }, 'Inert'),
      ),
      runtime.React.createElement('fieldset', { disabled: true },
        runtime.React.createElement('button', { type: 'button', id: 'fieldset-disabled-btn' }, 'Fieldset disabled'),
      ),
      runtime.React.createElement('details', null,
        runtime.React.createElement('button', { type: 'button', id: 'closed-details-btn' }, 'Closed details'),
      ),
      runtime.React.createElement('button', { type: 'button', tabIndex: -1, id: 'neg-tab-btn' }, 'Neg tab'),
      runtime.React.createElement('a', { href: '#docs', id: 'help-link' }, 'Help'),
    )
  }

  const m = runtime.mount(MixedControlsDialog)
  const dlg = m.host.querySelector('[role="dialog"]')
  const closeBtn = dlg.querySelector('button[aria-label="Close"]')
  const input1 = dlg.querySelector('input[type="text"]')
  const helpLink = dlg.querySelector('a[href]')
  const saveBtn = dlg.querySelectorAll('button').find((b) => b.getAttribute('id') === 'save-btn')

  check(assert.equal, dom.document.activeElement, dlg, 'dialog container starts focused')

  // Tab from dialog container -> first visible enabled control (Close button)
  const pressTab = (shiftKey = false, extra = {}) => {
    const ev = createFakeEvent('keydown', { key: 'Tab', shiftKey, ...extra })
    dom.document.dispatchEvent(ev)
    return ev
  }

  let ev = pressTab(false)
  check(assert.equal, ev.defaultPrevented, true, 'Tab prevented')
  check(assertSameEl, dom.document.activeElement, closeBtn, 'Tab 1 -> Close button')

  ev = pressTab(false)
  check(assertSameEl, dom.document.activeElement, input1, 'Tab 2 -> text input (skipping nothing visible)')

  ev = pressTab(false)
  check(assertSameEl, dom.document.activeElement, helpLink, 'Tab 3 -> Help link (skipped hidden/disabled/display:none/visibility:hidden/aria-hidden/inert/tabIndex=-1)')

  ev = pressTab(false)
  check(assertSameEl, dom.document.activeElement, saveBtn, 'Tab 4 -> Save button (skipped disabled button)')

  ev = pressTab(false)
  check(assertSameEl, dom.document.activeElement, closeBtn, 'Tab 5 wraps from last control back to Close button')

  // Shift+Tab reverse wrap
  ev = pressTab(true)
  check(assert.equal, ev.defaultPrevented, true, 'Shift+Tab prevented')
  check(assertSameEl, dom.document.activeElement, saveBtn, 'Shift+Tab from Close wraps to Save')

  ev = pressTab(true)
  check(assertSameEl, dom.document.activeElement, helpLink, 'Shift+Tab from Save -> Help link')

  ev = pressTab(true)
  check(assertSameEl, dom.document.activeElement, input1, 'Shift+Tab from Help -> text input')

  ev = pressTab(true)
  check(assertSameEl, dom.document.activeElement, closeBtn, 'Shift+Tab from text input -> Close')

  // Shift+Tab from dialog container -> last visible enabled control (Save)
  dlg.focus()
  ev = pressTab(true)
  check(assertSameEl, dom.document.activeElement, saveBtn, 'Shift+Tab from dialog container -> Save')

  // Modified Ctrl+Tab must NOT be hijacked
  const ctrlTab = pressTab(false, { ctrlKey: true })
  check(assert.equal, ctrlTab.defaultPrevented, false, 'Ctrl+Tab is not hijacked')

  // Empty focusable list: disable/hide every control inside the dialog (including Close button)
  closeBtn.disabled = true
  input1.hidden = true
  helpLink.style.display = 'none'
  saveBtn.disabled = true
  opener.focus() // simulate focus trying to leave or container needing focus
  const emptyTab = pressTab(false)
  check(assert.equal, emptyTab.defaultPrevented, true, 'Tab on empty focusable list calls preventDefault')
  check(assertSameEl, dom.document.activeElement, dlg, 'Tab on empty focusable list focuses dialog container')
  const emptyShiftTab = pressTab(true)
  check(assert.equal, emptyShiftTab.defaultPrevented, true, 'Shift+Tab on empty focusable list calls preventDefault')
  check(assertSameEl, dom.document.activeElement, dlg, 'Shift+Tab on empty focusable list keeps focus on dialog container')

  m.unmount()
  return 'Tab/Shift+Tab cycle + 7 excluded states + empty list fallback'
})

// ------------------------------------------------------------------
// Section 3: Nested Sv2Dialog stack + general slide Escape preservation
// ------------------------------------------------------------------
await section('3. Nested Sv2Dialog stack (top-only Tab & Escape with latest callback) + general slide Escape preserved (ON)', () => {
  const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })

  // Register a window-level keydown handler simulating general slide Escape behavior
  let slideEscapeCalls = 0
  const slideEscapeHandler = (e) => {
    if (e.key === 'Escape') slideEscapeCalls += 1
  }
  dom.window.addEventListener('keydown', slideEscapeHandler)

  // Before any dialog opens, general slide Escape works untouched!
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Escape' }))
  check(assert.equal, slideEscapeCalls, 1, 'general slide Escape works when no dialog is open')

  const pageOpener = dom.document.createElement('button')
  pageOpener.setAttribute('aria-label', 'Page opener')
  dom.body.appendChild(pageOpener)
  pageOpener.focus()

  const events = []
  let tickVersion = 0
  let api = null

  function NestedHost() {
    tickVersion += 1
    const v = tickVersion
    const [openA, setOpenA] = runtime.React.useState(true)
    const [openB, setOpenB] = runtime.React.useState(false)
    const [bump, setBump] = runtime.React.useState(0)
    api = {
      openSecond: () => setOpenB(true),
      rerender: () => setBump((n) => n + 1),
    }
    return runtime.React.createElement(
      'div',
      { 'data-bump': String(bump) },
      openA
        ? runtime.React.createElement(
            Sv2Dialog,
            {
              title: 'Outer dialog A',
              onClose: () => {
                events.push(`closeA@v${v}`)
                setOpenA(false)
              },
            },
            runtime.React.createElement('button', { type: 'button', id: 'a-trigger' }, 'Open inner'),
            openB
              ? runtime.React.createElement(
                  Sv2Dialog,
                  {
                    title: 'Inner dialog B',
                    onClose: () => {
                      events.push(`closeB@v${v}`)
                      setOpenB(false)
                    },
                  },
                  runtime.React.createElement('button', { type: 'button', id: 'b-action' }, 'Confirm inner'),
                )
              : null,
          )
        : null,
    )
  }

  const m = runtime.mount(NestedHost)
  const dialogs1 = m.host.querySelectorAll('[role="dialog"]')
  check(assert.equal, dialogs1.length, 1, 'Outer dialog A open')
  const aTrigger = m.host.querySelectorAll('button').find((b) => b.getAttribute('id') === 'a-trigger')
  aTrigger.focus()
  check(assert.equal, dom.document.activeElement, aTrigger, 'focus on inner trigger inside Dialog A')

  // Open nested Dialog B
  api.openSecond()
  m.flush()
  const dialogs2 = m.host.querySelectorAll('[role="dialog"]')
  check(assert.equal, dialogs2.length, 2, 'Both Outer A and Inner B open')
  const dialogB = dialogs2[1]
  const bClose = dialogB.querySelector('button[aria-label="Close"]')
  const bAction = dialogB.querySelectorAll('button').find((b) => b.getAttribute('id') === 'b-action')
  check(assert.equal, dom.document.activeElement, dialogB, 'opening nested Dialog B focuses Dialog B')

  // Tab cycles ONLY inside Dialog B (never touches Dialog A controls!)
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Tab' }))
  check(assertSameEl, dom.document.activeElement, bClose, 'nested Tab 1 -> B Close')
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Tab' }))
  check(assertSameEl, dom.document.activeElement, bAction, 'nested Tab 2 -> B Action')
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Tab' }))
  check(assertSameEl, dom.document.activeElement, bClose, 'nested Tab 3 wraps back to B Close (trapped in top dialog)')

  // Re-render both dialogs so both get newer onClose closures before pressing Escape
  api.rerender()
  m.flush()
  const versionBeforeEscB = tickVersion

  // Escape closes ONLY top Dialog B using its latest onClose callback; Dialog A stays open; slide Escape NOT called!
  const escB = createFakeEvent('keydown', { key: 'Escape' })
  dom.document.dispatchEvent(escB)
  m.flush()
  check(assert.deepEqual, events, [`closeB@v${versionBeforeEscB}`], 'Escape closed ONLY Dialog B with its latest callback')
  check(assert.equal, m.host.querySelectorAll('[role="dialog"]').length, 1, 'Outer Dialog A remains open')
  check(assertSameEl, dom.document.activeElement, aTrigger, 'closing Dialog B restores focus to aTrigger inside Dialog A')
  check(assert.equal, slideEscapeCalls, 1, 'Escape on Dialog B did not leak to window slide Escape listener')

  // Now Tab cycles inside Dialog A!
  const dialogA = m.host.querySelector('[role="dialog"]')
  const aClose = dialogA.querySelector('button[aria-label="Close"]')
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Tab' }))
  check(assertSameEl, dom.document.activeElement, aClose, 'after B closes, Tab wraps in Dialog A (aTrigger -> aClose)')
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Tab' }))
  check(assertSameEl, dom.document.activeElement, aTrigger, 'Tab in Dialog A -> aTrigger')

  // Re-render Dialog A so it gets a fresh onClose closure, then press Escape
  api.rerender()
  m.flush()
  const versionBeforeEscA = tickVersion
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Escape' }))
  m.flush()
  check(
    assert.deepEqual,
    events,
    [`closeB@v${versionBeforeEscB}`, `closeA@v${versionBeforeEscA}`],
    'second Escape closes Dialog A with its latest callback',
  )
  check(assert.equal, m.host.querySelectorAll('[role="dialog"]').length, 0, 'all dialogs closed')
  check(assertSameEl, dom.document.activeElement, pageOpener, 'closing Dialog A returns focus to connected pageOpener')
  check(assert.equal, slideEscapeCalls, 1, 'Escape on Dialog A did not leak to window slide Escape listener')

  // After all dialogs close, general slide Escape works again!
  dom.document.dispatchEvent(createFakeEvent('keydown', { key: 'Escape' }))
  check(assert.equal, slideEscapeCalls, 2, 'general slide Escape restored after all dialogs close')

  dom.window.removeEventListener('keydown', slideEscapeHandler)
  m.unmount()
  return 'nested Tab trap + top-only Escape + latest ref + window slide Escape preserved'
})

// ------------------------------------------------------------------
// Section 4: Unavailable / disconnected / disabled / throwing opener
// ------------------------------------------------------------------
await section('4. Sv2Dialog handles disconnected, null, disabled, hidden, and throwing openers safely (ON)', () => {
  // 4a. Disconnected opener (removed from DOM while dialog open)
  {
    const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })
    const opener = dom.document.createElement('button')
    dom.body.appendChild(opener)
    opener.focus()
    const focusBefore = opener.focusCount
    const m = runtime.mount(() => runtime.React.createElement(Sv2Dialog, { title: 'D', onClose: () => {} }, 'body'))
    dom.body.removeChild(opener)
    check(assert.equal, opener.isConnected, false, 'opener disconnected')
    m.unmount()
    check(assert.equal, opener.focusCount, focusBefore, 'disconnected opener.focus() is NOT called')
  }

  // 4b. Null activeElement when opening
  {
    const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })
    dom.document.activeElement = null
    const m = runtime.mount(() => runtime.React.createElement(Sv2Dialog, { title: 'D', onClose: () => {} }, 'body'))
    check(assert.doesNotThrow, () => m.unmount(), 'null opener unmounts cleanly')
  }

  // 4c. Opener becomes disabled or hidden before dialog closes
  for (const mode of ['disabled', 'hidden']) {
    const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })
    const opener = dom.document.createElement('button')
    dom.body.appendChild(opener)
    opener.focus()
    const focusBefore = opener.focusCount
    const m = runtime.mount(() => runtime.React.createElement(Sv2Dialog, { title: 'D', onClose: () => {} }, 'body'))
    opener[mode] = true
    m.unmount()
    check(assert.equal, opener.focusCount, focusBefore, `${mode} opener.focus() is NOT called`)
  }

  // 4d. Opener whose focus() throws does not break unmount cleanup
  {
    const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: true })
    const opener = dom.document.createElement('button')
    dom.body.appendChild(opener)
    opener.focus()
    opener.throwOnFocus = true
    const m = runtime.mount(() => runtime.React.createElement(Sv2Dialog, { title: 'D', onClose: () => {} }, 'body'))
    check(assert.doesNotThrow, () => m.unmount(), 'throwing opener.focus() caught cleanly')
    check(assert.equal, dom.document.getListenerCount('keydown'), 0, 'listener still cleaned up even if opener.focus throws')
  }

  return '5 unavailable-opener cases handled without error'
})

// ------------------------------------------------------------------
// Helpers for inspecting rendered React trees (Sections 5, 7, 8)
// ------------------------------------------------------------------
function collectNodes(tree, out = []) {
  if (!tree) return out
  if (Array.isArray(tree)) {
    for (const item of tree) collectNodes(item, out)
    return out
  }
  if (typeof tree === 'object') {
    out.push(tree)
    if (tree.props?.children) collectNodes(tree.props.children, out)
  }
  return out
}

function loadPublishedViewer({ env = {}, bareVm = false, overrides = {}, reactStub = React, globals = {} } = {}) {
  const ui = makePassthroughProxy('dropdown')
  const loader = makeLoader({
    env,
    bareVm,
    overrides,
    globals,
    stubs: {
      react: reactStub,
      'react/jsx-runtime': jsxRuntime,
      'next/link': {
        __esModule: true,
        default: ({ children, ...p }) => React.createElement('a', p, children),
      },
      '@/components/published-presenter': { PublishedPresenter: () => null },
      '@/components/ui/dropdown-menu': ui,
      '@/components/published-qa-panel': {
        PublishedQaPanel: () => null,
        useUnreadThreadCount: () => 0,
      },
      '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
      '@/components/publish/floating-presenter-tile': { FloatingPresenterTile: () => null },
      '@/lib/studio-comp4-helper-qa': {
        STUDIO_COMP4_HELPER_QA_ENABLED: false,
        shouldUseCompanionQaHelper: () => false,
      },
      '@/components/publish/companion-qa-helper': { CompanionQaHelper: () => null },
    },
  })
  return loader.load(FILES.publishedViewer).PublishedViewer
}

function loadPublishedPresenter({ env = {}, bareVm = false, overrides = {}, reactStub = React } = {}) {
  const loader = makeLoader({
    env,
    bareVm,
    overrides,
    stubs: {
      react: reactStub,
      'react/jsx-runtime': jsxRuntime,
      '@/components/presenter-question': { PresenterQuestion: () => null },
    },
  })
  return loader.load(FILES.publishedPresenter).PublishedPresenter
}

function loadSlideFormatPanel({ env = {}, bareVm = false, overrides = {}, reactStub = React } = {}) {
  const loader = makeLoader({
    env,
    bareVm,
    overrides,
    stubs: {
      react: reactStub,
      'react/jsx-runtime': jsxRuntime,
      '@/lib/utils': {
        cn: (...args) => args.filter(Boolean).join(' '),
        normalizeColorToHex: (v, fallback) => v || fallback,
      },
      './shared/prompt-input': { PromptInput: () => null },
      '@/lib/layout-service-client': {
        addSlide: async () => ({ success: true }),
        changeSlideLayout: async () => ({ success: true }),
        duplicateSlide: async () => ({ success: true }),
        deleteSlide: async () => ({ success: true }),
      },
      '@/lib/studio-slide-ops-via-viewer': {
        STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED: false,
        runSlideOpViaViewer: async () => ({ success: true }),
        duplicateSlideCommand: () => ({}),
        deleteSlideCommand: () => ({}),
        changeSlideLayoutCommand: () => ({}),
      },
    },
  })
  return {
    SlideFormatPanel: loader.load(FILES.slideFormatPanel).SlideFormatPanel,
    SLIDE_LAYOUTS: loader.load('types/elements.ts').SLIDE_LAYOUTS,
  }
}

function loadSlideThumbnailStrip({ env = {}, bareVm = false, overrides = {}, reactStub = React } = {}) {
  const ui = makePassthroughProxy('ui')
  const loader = makeLoader({
    env,
    bareVm,
    overrides,
    stubs: {
      react: reactStub,
      'react/jsx-runtime': jsxRuntime,
      '@/lib/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
      '@/components/ui/tooltip': ui,
      '@radix-ui/react-tooltip': ui,
      '@/components/ui/dialog': ui,
      '@/components/ui/context-menu': ui,
      '@/components/ui/dropdown-menu': ui,
      './slide-layout-picker': { SLIDE_LAYOUTS: [] },
      './rail-live-preview': { RailLivePreview: () => null },
      './studio-thumbnail-lag-cue': { StudioThumbnailLagCue: () => null },
      './studio-rail-build-placeholder': { RailBuildPlaceholderCard: () => null },
      './studio-rail-add-slide': { RailAddSlideButton: () => null },
      '@/components/builder/studio-template-match-chip': { StudioTemplateMatchChip: () => null },
    },
  })
  return loader.load(FILES.slideThumbnailStrip).SlideThumbnailStrip
}

function loadOnboardingModal({ env = {}, bareVm = false, overrides = {}, reactStub = React, globals = {} } = {}) {
  // Real DialogContent from components/ui/dialog.tsx backed by an interactive Radix Dialog stub
  // so DialogPrimitive.Close actually closes the dialog via Dialog's onOpenChange!
  let currentOnOpenChange = null
  const radixDialogStub = {
    Root: ({ open, onOpenChange, children }) => {
      currentOnOpenChange = onOpenChange
      return open ? reactStub.createElement('div', { 'data-radix-dialog': 'open' }, children) : null
    },
    Trigger: ({ children, ...p }) => reactStub.createElement('button', p, children),
    Portal: ({ children }) => reactStub.createElement(reactStub.Fragment, null, children),
    Overlay: reactStub.forwardRef((props, ref) => reactStub.createElement('div', { ...props, ref })),
    Content: reactStub.forwardRef(({ children, ...props }, ref) =>
      reactStub.createElement('div', { role: 'dialog', ...props, ref }, children),
    ),
    Close: ({ children, onClick, ...props }) =>
      reactStub.createElement(
        'button',
        {
          type: 'button',
          'data-radix-dialog-close': 'true',
          ...props,
          onClick: (e) => {
            onClick?.(e)
            currentOnOpenChange?.(false)
          },
        },
        children,
      ),
    Title: reactStub.forwardRef((props, ref) => reactStub.createElement('h2', { ...props, ref })),
    Description: reactStub.forwardRef((props, ref) => reactStub.createElement('p', { ...props, ref })),
  }

  const loader = makeLoader({
    env,
    bareVm,
    overrides,
    stubs: {
      react: reactStub,
      'react/jsx-runtime': jsxRuntime,
      '@radix-ui/react-dialog': radixDialogStub,
      '@/lib/utils': { cn: (...args) => args.filter(Boolean).join(' ') },
      '@/components/ui/button': {
        Button: ({ children, ...p }) => reactStub.createElement('button', { type: 'button', ...p }, children),
      },
      '@/components/ui/card': makePassthroughProxy('card'),
      '@/components/ui/badge': {
        Badge: ({ children, ...p }) => reactStub.createElement('span', p, children),
      },
      '@/components/ui/progress': {
        Progress: (p) => reactStub.createElement('div', { role: 'progressbar', ...p }),
      },
      'next-auth/react': {
        useSession: () => ({ data: { user: { id: 'u1' } } }),
      },
    },
    globals,
  })
  return loader.load(FILES.onboardingModal).OnboardingModal
}

// ------------------------------------------------------------------
// Section 5: Accessible labels on icon-only controls across
//            published-viewer, published-presenter, slide-format-panel,
//            and slide-thumbnail-strip (desktop + phone/narrow controls)
// ------------------------------------------------------------------
await section('5. Accessible aria-labels on icon-only public, presenter, slide-format & thumbnail controls (ON)', async () => {
  const onClassic = { [FLAG]: 'true' }
  const onStudio = { ...UAT_ENV, [FLAG]: 'true' }

  // 5a. PublishedViewer (classic + studio, phone/narrow hidden-text buttons!)
  for (const [label, env] of [['classic', onClassic], ['studio', onStudio]]) {
    const PublishedViewer = loadPublishedViewer({ env })
    const baseProps = {
      title: 'Quarterly Review',
      slug: 'q-review',
      layoutBaseUrl: 'https://layout.synthetic.invalid',
      snapshotPresentationId: 'snap-1',
      slideCount: 3,
      allowPdf: true,
      allowPptx: true,
      ownerName: 'Alex',
      qaEnabled: true,
      initialFaq: [],
    }
    const html = renderToStaticMarkup(React.createElement(PublishedViewer, baseProps))
    check(assert.match, html, /aria-label="Ask a question about this deck"/, `PublishedViewer (${label}) Ask button has phone aria-label`)
    check(assert.match, html, /aria-label="Download this presentation"/, `PublishedViewer (${label}) Download button has aria-label`)
    check(assert.match, html, /aria-label="Present fullscreen"/, `PublishedViewer (${label}) Present fullscreen button has phone aria-label`)

    const faqOnlyHtml = renderToStaticMarkup(
      React.createElement(PublishedViewer, {
        ...baseProps,
        qaEnabled: false,
        initialFaq: [
          {
            id: 'f1',
            question: 'Q?',
            answer: 'A.',
            published: true,
            sortOrder: 0,
            approvedByName: 'Alex',
            approvedAt: new Date('2026-01-01T00:00:00Z'),
            citations: [],
          },
        ],
      }),
    )
    check(assert.match, faqOnlyHtml, /aria-label="Read answered questions"/, `PublishedViewer (${label}, qaEnabled=false) Ask button has aria-label`)

    // Also test interactive states: Ask, Fullscreen ("Present fullscreen" -> "Exit fullscreen"),
    // and narrated Present ("Present this deck") when manifest loads
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    const PV = loadPublishedViewer({
      env,
      reactStub: runtime.React,
      globals: {
        document: dom.document,
        window: dom.window,
        fetch: async () => ({ ok: false, status: 404, json: async () => ({}) }),
      },
    })
    const m = runtime.mount(() => runtime.React.createElement(PV, baseProps))
    const buttons = m.host.querySelectorAll('button')
    const askBtn = buttons.find((b) => b.getAttribute('title') === 'Ask a question about this deck')
    const fsBtn = buttons.find((b) => b.getAttribute('title') === 'Present fullscreen')
    check(assert.equal, askBtn?.getAttribute('aria-label'), 'Ask a question about this deck', `PublishedViewer (${label}) Ask aria-label matches title`)
    check(assert.equal, fsBtn?.getAttribute('aria-label'), 'Present fullscreen', `PublishedViewer (${label}) Fullscreen aria-label matches title`)
    // Enter fullscreen -> label switches to "Exit fullscreen"
    dom.document.fullscreenElement = m.host
    dom.document.dispatchEvent(createFakeEvent('fullscreenchange'))
    m.flush()
    const exitFsBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('title') === 'Exit fullscreen')
    check(assert.equal, exitFsBtn?.getAttribute('aria-label'), 'Exit fullscreen', `PublishedViewer (${label}) Exit fullscreen aria-label matches title`)
    m.unmount()
  }
  // Verify narrated Present button also gets aria-label="Present this deck" at runtime when manifest loads
  {
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    let resolveManifest = null
    const manifestPromise = new Promise((res) => {
      resolveManifest = res
    })
    const PV = loadPublishedViewer({
      env: onClassic,
      reactStub: runtime.React,
      globals: {
        document: dom.document,
        window: dom.window,
        fetch: () => manifestPromise,
      },
    })
    const m = runtime.mount(() =>
      runtime.React.createElement(PV, {
        title: 'Narrated Deck',
        slug: 'narrated-slug',
        layoutBaseUrl: 'https://layout.synthetic.invalid',
        snapshotPresentationId: 'snap-nar',
        slideCount: 2,
        allowPdf: false,
        allowPptx: false,
        ownerName: 'Alex',
        qaEnabled: false,
        initialFaq: [],
      }),
    )
    resolveManifest({
      ok: true,
      status: 200,
      json: async () => ({
        voiceName: 'Voice',
        slides: [{ slideId: 's1', index: 0, full: 'seg-1', compressed: null, fullDurationMs: 1000, compressedDurationMs: null, stale: false }],
        closing: null,
        closingDurationMs: null,
        missing: 0,
        totalDurationMs: 1000,
        budget: null,
        qaEnabled: false,
      }),
    })
    // Flush microtasks so manifest fetch updates component state, then assert rendered Present button aria-label!
    for (let i = 0; i < 6; i += 1) await Promise.resolve()
    m.flush()
    const presentBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('title') === 'Present this deck')
    check(assert.ok, presentBtn, 'PublishedViewer narrated Present button rendered once manifest resolves')
    check(assert.equal, presentBtn?.getAttribute('aria-label'), 'Present this deck', 'PublishedViewer narrated Present button has phone aria-label="Present this deck"')
    m.unmount()
  }

  // 5b. PublishedPresenter (phone Ask button when started=true & qaEnabled=true)
  {
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    const PublishedPresenter = loadPublishedPresenter({ env: onClassic, reactStub: runtime.React })
    const manifest = {
      voiceName: 'Voice',
      slides: [{ slideId: 's1', index: 0, full: null, compressed: null, fullDurationMs: null, compressedDurationMs: null, stale: false }],
      closing: null,
      closingDurationMs: null,
      missing: 0,
      totalDurationMs: 0,
      budget: null,
      qaEnabled: true,
    }
    const m = runtime.mount(() =>
      runtime.React.createElement(PublishedPresenter, {
        slug: 'q-review',
        manifest,
        onSlide: () => {},
        onExit: () => {},
      }),
    )
    // Click "Play the presentation" so the started control bar mounts
    const playBtn = m.host.querySelector('button')
    playBtn.reactProps.onClick()
    m.flush()
    const askBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('title') === 'Ask a question')
    const pauseBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Pause')
    const leaveBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('aria-label') === 'Leave the presentation')
    check(assert.ok, askBtn, 'PublishedPresenter Ask button mounted')
    check(assert.equal, askBtn.getAttribute('aria-label'), 'Ask a question', 'PublishedPresenter phone Ask button has aria-label="Ask a question"')
    check(assert.ok, pauseBtn, 'PublishedPresenter Pause button keeps aria-label')
    check(assert.ok, leaveBtn, 'PublishedPresenter Leave button keeps aria-label')
    m.unmount()
  }

  // 5c. SlideFormatPanel (header quick actions + compact layout buttons + gradient swatch buttons)
  {
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    const { SlideFormatPanel, SLIDE_LAYOUTS } = loadSlideFormatPanel({
      env: onClassic,
      reactStub: runtime.React,
    })
    const m = runtime.mount(() =>
      runtime.React.createElement(SlideFormatPanel, {
        slideIndex: 0,
        presentationId: 'pres-1',
        onSendCommand: async () => ({ success: true }),
      }),
    )

    // Header icon-only quick actions
    const dupBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('title') === 'Duplicate slide')
    const delBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('title') === 'Delete slide')
    check(assert.equal, dupBtn?.getAttribute('aria-label'), 'Duplicate slide', 'SlideFormatPanel Duplicate slide icon button has aria-label')
    check(assert.equal, delBtn?.getAttribute('aria-label'), 'Delete slide', 'SlideFormatPanel Delete slide icon button has aria-label')

    // Switch to Layout tab (renders compact=true icon-only layout grid!)
    const layoutTabBtn = m.host.querySelectorAll('button').find((b) => b.textContent.trim() === 'Layout')
    check(assert.ok, layoutTabBtn, 'Layout tab button found')
    layoutTabBtn.reactProps.onClick()
    m.flush()
    const layoutButtons = m.host
      .querySelectorAll('button')
      .filter((b) => SLIDE_LAYOUTS.some((l) => l.description === b.getAttribute('title')))
    check(assert.equal, layoutButtons.length, SLIDE_LAYOUTS.length, 'all 19 compact layout icon buttons rendered')
    for (let i = 0; i < SLIDE_LAYOUTS.length; i += 1) {
      const expected = SLIDE_LAYOUTS[i]
      const btn = layoutButtons.find((b) => b.getAttribute('title') === expected.description && b.getAttribute('aria-label') === expected.label)
      check(assert.ok, btn, `compact layout icon "${expected.layout}" has aria-label="${expected.label}"`)
    }

    // Switch to Format tab (renders color/gradient preset swatches!)
    const formatTabBtn = m.host.querySelectorAll('button').find((b) => b.textContent.trim() === 'Format')
    check(assert.ok, formatTabBtn, 'Format tab button found')
    formatTabBtn.reactProps.onClick()
    m.flush()
    for (const presetName of ['None', 'Blue', 'Sunset', 'Ocean', 'Forest', 'Dark', 'Warm']) {
      const swatchBtn = m.host.querySelectorAll('button').find((b) => b.getAttribute('title') === presetName)
      check(assert.equal, swatchBtn?.getAttribute('aria-label'), presetName, `gradient swatch "${presetName}" has aria-label="${presetName}"`)
    }
    m.unmount()
  }

  // 5d. SlideThumbnailStrip (classic + studio, desktop vertical & narrow horizontal)
  for (const [label, env] of [['classic', onClassic], ['studio', onStudio]]) {
    const Strip = loadSlideThumbnailStrip({ env })
    for (const orientation of ['vertical', 'horizontal']) {
      const html = renderToStaticMarkup(
        React.createElement(Strip, {
          slides: [
            { slideNumber: 1, slideId: 's1', title: 'Intro' },
            { slideNumber: 2, slideId: 's2', title: 'Slide 2' },
          ],
          currentSlide: 1,
          onSlideClick: () => {},
          orientation,
          onDuplicateSlide: async () => {},
          onDeleteSlide: () => {},
          onRefineSlide: () => {},
          composeJobs: [
            { jobId: 'j1', targetIndex: 2, status: 'building', lastProgressText: 'Drafting' },
            { jobId: 'j2', targetIndex: 3, status: 'error', title: 'Failed', onRetry: () => {} },
          ],
        }),
      )
      check(assert.match, html, /data-studio-dialog-focus="true"/, `SlideThumbnailStrip (${label}/${orientation}) marks enabled strip`)
      check(assert.match, html, /role="region"/, `SlideThumbnailStrip (${label}/${orientation}) has region role`)
      check(assert.match, html, /aria-label="Slide thumbnails"/, `SlideThumbnailStrip (${label}/${orientation}) root has aria-label="Slide thumbnails"`)
      check(assert.match, html, /aria-label="Go to slide 1: Intro"/, `SlideThumbnailStrip (${label}/${orientation}) slide 1 nav button named`)
      check(assert.match, html, /aria-label="Refine slide 1"/, `SlideThumbnailStrip (${label}/${orientation}) refine button named`)
      check(assert.match, html, /aria-label="Options for slide 1"/, `SlideThumbnailStrip (${label}/${orientation}) options button named`)
      check(assert.match, html, /aria-label="Slide 3: Drafting"/, `SlideThumbnailStrip (${label}/${orientation}) building compose card named`)
      check(assert.match, html, /aria-label="Retry building slide 4"/, `SlideThumbnailStrip (${label}/${orientation}) failed compose retry card named`)
    }
  }

  return 'PublishedViewer + PublishedPresenter + SlideFormatPanel (19 layouts + 7 gradients + 2 header) + SlideThumbnailStrip'
})

// ------------------------------------------------------------------
// Section 6: Scoped 2px :focus-visible outline in studio-thumbnails.css
//            + gated data-studio-dialog-focus attribute on strip root
// ------------------------------------------------------------------
await section('6. Scoped 2px :focus-visible outline in studio-thumbnails.css & enabled-only strip attribute (ON/OFF)', () => {
  const css = read(FILES.studioThumbnailsCss)
  const parsed = postcss.parse(css)

  const focusRules = []
  parsed.walkRules((rule) => {
    if (rule.selector.includes('data-studio-dialog-focus')) {
      focusRules.push(rule)
    }
  })
  check(assert.ok, focusRules.length >= 1, 'studio-thumbnails.css defines scoped [data-studio-dialog-focus] rule')
  for (const rule of focusRules) {
    for (const sel of rule.selectors) {
      check(assert.match, sel, /\[data-studio-dialog-focus="true"\]:focus-visible/, `selector strictly scoped to enabled strip: ${sel}`)
    }
  }
  const has2pxOutline = focusRules.some((rule) =>
    rule.nodes.some((n) => n.type === 'decl' && n.prop === 'outline' && /\b2px\s+solid\b/.test(n.value)),
  )
  check(assert.equal, has2pxOutline, true, 'scoped strip focus-visible rule specifies 2px solid outline')

  // Must remain BEFORE /* PASS2 rail v2 so rail-v2 CSS block scoping stays untouched
  const v2Marker = css.indexOf('/* PASS2 rail v2')
  const focusPos = css.indexOf('data-studio-dialog-focus')
  check(assert.ok, v2Marker > 0 && focusPos > 0 && focusPos < v2Marker, 'focus-visible rule sits before /* PASS2 rail v2 block')

  // OFF strip must NOT emit data-studio-dialog-focus
  const StripOff = loadSlideThumbnailStrip({ env: UAT_ENV })
  const offHtml = renderToStaticMarkup(
    React.createElement(StripOff, {
      slides: [{ slideNumber: 1, title: 'One' }],
      currentSlide: 1,
      onSlideClick: () => {},
    }),
  )
  check(assert.doesNotMatch, offHtml, /data-studio-dialog-focus/, 'OFF strip emits no data-studio-dialog-focus attribute')

  return `${focusRules.length} scoped 2px focus-visible rule(s) before rail-v2 block`
})

// ------------------------------------------------------------------
// Section 7: Single functioning close button in old onboarding-modal.tsx
// ------------------------------------------------------------------
await section('7. Old onboarding-modal.tsx keeps strictly ONE functioning close button (ON) and unchanged markup (OFF)', () => {
  // ON (legacy / classic modal, NEXT_PUBLIC_STUDIO_V4_SHELL unset)
  {
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    const storage = new Map()
    const OnboardingModal = loadOnboardingModal({
      env: { [FLAG]: 'true' },
      reactStub: runtime.React,
      globals: {
        localStorage: {
          getItem: (k) => storage.get(k) ?? null,
          setItem: (k, v) => storage.set(k, String(v)),
          removeItem: (k) => storage.delete(k),
        },
      },
    })
    let onCloseCalls = 0
    const m = runtime.mount(() =>
      runtime.React.createElement(OnboardingModal, {
        open: true,
        onClose: () => {
          onCloseCalls += 1
        },
      }),
    )
    const closeButtons = m.host
      .querySelectorAll('button')
      .filter((b) => b.querySelector('svg[data-icon="X"]') !== null)
    check(assert.equal, closeButtons.length, 1, 'ON: old onboarding modal renders strictly 1 close icon button (no duplicate!)')
    check(assert.equal, closeButtons[0].getAttribute('data-radix-dialog-close'), 'true', 'ON: single close button is DialogContent Radix Close with sr-only "Close"')
    check(assert.match, closeButtons[0].textContent || closeButtons[0].querySelector('span')?.textContent || '', /Close/, 'ON: single close button has accessible "Close" label')

    // Click that single close button -> invokes handleClose() -> sets localStorage & calls onClose!
    closeButtons[0].reactProps.onClick({})
    m.flush()
    check(assert.equal, onCloseCalls, 1, 'ON: clicking single close button invokes onClose once')
    check(assert.equal, storage.get('hasSeenOnboarding'), 'true', 'ON: clicking single close button records hasSeenOnboarding')
    m.unmount()
  }

  // ON (Studio v4 shell modal) -> still strictly 1 close button
  {
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    const storage = new Map()
    const OnboardingModal = loadOnboardingModal({
      env: { ...UAT_ENV, [FLAG]: 'true' },
      reactStub: runtime.React,
      globals: {
        localStorage: {
          getItem: (k) => storage.get(k) ?? null,
          setItem: (k, v) => storage.set(k, String(v)),
          removeItem: (k) => storage.delete(k),
        },
      },
    })
    const m = runtime.mount(() =>
      runtime.React.createElement(OnboardingModal, { open: true, onClose: () => {} }),
    )
    const closeButtons = m.host
      .querySelectorAll('button')
      .filter((b) => b.querySelector('svg[data-icon="X"]') !== null)
    check(assert.equal, closeButtons.length, 1, 'ON (Studio v4): still strictly 1 close button')
    m.unmount()
  }

  // OFF (legacy modal) -> retains original duplicate button for CA2-2427 OFF parity
  {
    const dom = createDomEnv()
    const runtime = createInteractiveReact(dom)
    const OnboardingModal = loadOnboardingModal({
      env: {},
      reactStub: runtime.React,
      globals: {
        localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      },
    })
    const m = runtime.mount(() =>
      runtime.React.createElement(OnboardingModal, { open: true, onClose: () => {} }),
    )
    const closeButtons = m.host
      .querySelectorAll('button')
      .filter((b) => b.querySelector('svg[data-icon="X"]') !== null)
    check(assert.equal, closeButtons.length, 2, 'OFF: old onboarding modal preserves exact b842a39f 2-button markup')
    m.unmount()
  }

  return 'ON=1 functioning close button (classic & studio), OFF=exact b842a39f parity'
})

// ------------------------------------------------------------------
// Section 8: CA2-2427 OFF parity vs exact b842a39f + strict literal 'true'
//            + bare-VM safety (no process global!)
// ------------------------------------------------------------------
await section('8. CA2-2427 OFF parity vs b842a39f (12 OFF values + bare VM, classic & UAT-ON flags)', () => {
  check(assert.equal, HAVE_BASE, true, `base commit ${BASE_COMMIT} available in git object store`)
  const baseOverrides = {
    [FILES.primitives]: baseSource(FILES.primitives),
    [FILES.publishedPresenter]: baseSource(FILES.publishedPresenter),
    [FILES.publishedViewer]: baseSource(FILES.publishedViewer),
    [FILES.slideFormatPanel]: baseSource(FILES.slideFormatPanel),
    [FILES.slideThumbnailStrip]: baseSource(FILES.slideThumbnailStrip),
    [FILES.onboardingModal]: baseSource(FILES.onboardingModal),
  }

  const viewerProps = {
    title: 'Q3 Deck',
    slug: 'q3',
    layoutBaseUrl: 'https://layout.synthetic.invalid',
    snapshotPresentationId: 'snap-q3',
    slideCount: 3,
    allowPdf: true,
    allowPptx: true,
    ownerName: 'Owner',
    qaEnabled: true,
    initialFaq: [],
  }
  const presenterProps = {
    slug: 'q3',
    manifest: {
      voiceName: 'Voice',
      slides: [{ slideId: 's1', index: 0, full: null, compressed: null, fullDurationMs: null, compressedDurationMs: null, stale: false }],
      closing: null,
      closingDurationMs: null,
      missing: 0,
      totalDurationMs: 0,
      budget: null,
      qaEnabled: true,
    },
    onSlide: () => {},
    onExit: () => {},
  }
  const formatPanelProps = {
    slideIndex: 0,
    presentationId: 'pres-1',
    onSendCommand: async () => ({ success: true }),
  }
  const stripProps = {
    slides: [
      { slideNumber: 1, slideId: 's1', title: 'Intro', layout: 'H1' },
      { slideNumber: 2, slideId: 's2', title: 'Slide 2', layout: 'C1' },
    ],
    currentSlide: 1,
    onSlideClick: () => {},
    orientation: 'vertical',
    onDuplicateSlide: async () => {},
    onDeleteSlide: () => {},
    onRefineSlide: () => {},
    composeJobs: [
      { jobId: 'j1', targetIndex: 2, status: 'building', lastProgressText: 'Drafting' },
    ],
  }

  for (const [envLabel, baseEnv] of [['classic', {}], ['UAT-ON', UAT_ENV]]) {
    const BasePrim = makeLoader({ env: baseEnv, overrides: baseOverrides }).load(FILES.primitives).Sv2Dialog
    const BaseViewer = loadPublishedViewer({ env: baseEnv, overrides: baseOverrides })
    const BasePresenter = loadPublishedPresenter({ env: baseEnv, overrides: baseOverrides })
    const BaseFormat = loadSlideFormatPanel({ env: baseEnv, overrides: baseOverrides }).SlideFormatPanel
    const BaseStrip = loadSlideThumbnailStrip({ env: baseEnv, overrides: baseOverrides })
    const BaseOnb = loadOnboardingModal({ env: baseEnv, overrides: baseOverrides })

    const baseHtml = {
      primitives: renderToStaticMarkup(
        React.createElement(BasePrim, { title: 'T', onClose: () => {} }, React.createElement('input', { type: 'text' })),
      ),
      viewer: renderToStaticMarkup(React.createElement(BaseViewer, viewerProps)),
      presenter: renderToStaticMarkup(React.createElement(BasePresenter, presenterProps)),
      format: renderToStaticMarkup(React.createElement(BaseFormat, formatPanelProps)),
      strip: renderToStaticMarkup(React.createElement(BaseStrip, stripProps)),
      onboarding: renderToStaticMarkup(React.createElement(BaseOnb, { open: true, onClose: () => {} })),
    }

    for (const offVal of OFF_FLAG_VALUES) {
      const env = offVal === undefined ? { ...baseEnv } : { ...baseEnv, [FLAG]: offVal }
      const WorkPrim = makeLoader({ env }).load(FILES.primitives).Sv2Dialog
      const WorkViewer = loadPublishedViewer({ env })
      const WorkPresenter = loadPublishedPresenter({ env })
      const WorkFormat = loadSlideFormatPanel({ env }).SlideFormatPanel
      const WorkStrip = loadSlideThumbnailStrip({ env })
      const WorkOnb = loadOnboardingModal({ env })

      check(
        assert.equal,
        renderToStaticMarkup(
          React.createElement(WorkPrim, { title: 'T', onClose: () => {} }, React.createElement('input', { type: 'text' })),
        ),
        baseHtml.primitives,
        `OFF (${envLabel}, ${JSON.stringify(offVal)}): primitives HTML === b842a39f`,
      )
      check(
        assert.equal,
        renderToStaticMarkup(React.createElement(WorkViewer, viewerProps)),
        baseHtml.viewer,
        `OFF (${envLabel}, ${JSON.stringify(offVal)}): published-viewer HTML === b842a39f`,
      )
      check(
        assert.equal,
        renderToStaticMarkup(React.createElement(WorkPresenter, presenterProps)),
        baseHtml.presenter,
        `OFF (${envLabel}, ${JSON.stringify(offVal)}): published-presenter HTML === b842a39f`,
      )
      check(
        assert.equal,
        renderToStaticMarkup(React.createElement(WorkFormat, formatPanelProps)),
        baseHtml.format,
        `OFF (${envLabel}, ${JSON.stringify(offVal)}): slide-format-panel HTML === b842a39f`,
      )
      check(
        assert.equal,
        renderToStaticMarkup(React.createElement(WorkStrip, stripProps)),
        baseHtml.strip,
        `OFF (${envLabel}, ${JSON.stringify(offVal)}): slide-thumbnail-strip HTML === b842a39f`,
      )
      check(
        assert.equal,
        renderToStaticMarkup(React.createElement(WorkOnb, { open: true, onClose: () => {} })),
        baseHtml.onboarding,
        `OFF (${envLabel}, ${JSON.stringify(offVal)}): onboarding-modal HTML === b842a39f`,
      )
    }
  }

  // Bare-VM safety (process completely undefined!) for all 3 components that never previously read process.env
  // (plus the 3 that already read process.env.NEXT_PUBLIC_STUDIO_V4_SHELL when process={env:{}}).
  for (const rel of [FILES.primitives, FILES.publishedPresenter, FILES.slideFormatPanel]) {
    check(assert.doesNotThrow, () => {
      const loader = makeLoader({
        bareVm: true,
        stubs: {
          '@/components/presenter-question': { PresenterQuestion: () => null },
          '@/lib/utils': { cn: (...a) => a.filter(Boolean).join(' '), normalizeColorToHex: (v, f) => v || f },
          './shared/prompt-input': { PromptInput: () => null },
          '@/lib/layout-service-client': {
            addSlide: async () => ({ success: true }),
            changeSlideLayout: async () => ({ success: true }),
            duplicateSlide: async () => ({ success: true }),
            deleteSlide: async () => ({ success: true }),
          },
          '@/lib/studio-slide-ops-via-viewer': {
            STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED: false,
            runSlideOpViaViewer: async () => ({ success: true }),
            duplicateSlideCommand: () => ({}),
            deleteSlideCommand: () => ({}),
            changeSlideLayoutCommand: () => ({}),
          },
        },
      })
      loader.load(rel)
    }, `bare-VM (no process global) safely loads ${rel} with switch OFF`)
  }

  // OFF runtime behavior in Sv2Dialog reproduces exact b842a39f behavior (re-runs effect on onClose change, no Tab trap)
  {
    const { dom, runtime, Sv2Dialog } = loadInteractivePrimitives({ enabled: false })
    const opener = dom.document.createElement('button')
    dom.body.appendChild(opener)
    opener.focus()
    function OffParent() {
      const [text, setText] = runtime.React.useState('')
      return runtime.React.createElement(
        Sv2Dialog,
        { title: 'Off dialog', onClose: () => {} },
        runtime.React.createElement('input', {
          type: 'text',
          value: text,
          onChange: (e) => setText(e.target.value),
        }),
      )
    }
    const m = runtime.mount(OffParent)
    const dlg = m.host.querySelector('[role="dialog"]')
    const inp = m.host.querySelector('input')
    inp.focus()
    const res = typeIntoInput(dom, m, inp, 'a')
    check(assert.equal, res.activeAfter, dlg, 'OFF: reproduces exact b842a39f behavior (container refocused on new onClose)')
    const tabEv = createFakeEvent('keydown', { key: 'Tab' })
    dom.document.dispatchEvent(tabEv)
    check(assert.equal, tabEv.defaultPrevented, false, 'OFF: Tab is not intercepted')
    m.unmount()
  }

  return '12 OFF values x 2 envs x 6 components + bare-VM + OFF runtime parity'
})

// ------------------------------------------------------------------
// Summary
// ------------------------------------------------------------------
console.log(
  `\nSUMMARY: ${sectionsPassed} sections passed, ${sectionsFailed} failed; ${totalAssertions} assertions`,
)
if (sectionsFailed > 0) {
  process.exit(1)
}
