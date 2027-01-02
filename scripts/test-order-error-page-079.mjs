#!/usr/bin/env node
// Piece 079 (E17-6): Keep signed-in users on a recoverable error page.
// Proof: errorBoundaryReload (root global-error, child error, Builder render crash,
// unhandled rejection mentioning authentication, confirmed revoked session, CA2-2427 OFF parity).
// Zero Chrome / zero Playwright / zero next build / zero live or DB calls.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'
import { Root, hostNodes, textOf, toElements } from './studio-chat-harness/mini-react.mjs'
import { renderToStaticMarkup } from 'react-dom/server'

const require = createRequire(import.meta.url)
const React = require('react')

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FLAG = 'NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED'
const BASE_COMMIT = '6e7ea5f0cef0757321c997b83524d4bcb9850d7d'
const EXACT_MESSAGE = 'Something went wrong. Reload this page.'
const EXACT_BUTTON = 'Reload'

const FILES = {
  errorPage: 'app/error.tsx',
  globalErrorPage: 'app/global-error.tsx',
  builderPage: 'app/builder/page.tsx',
  errorBoundary: 'components/error-boundary.tsx',
  errorHandler: 'lib/error-handler.ts',
  useAuth: 'hooks/use-auth.ts',
}

function readRel(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8')
}

function fileExists(rel) {
  return fs.existsSync(path.join(ROOT, rel))
}

function gitShow(rev, rel) {
  const cleanEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
  return execFileSync('git', ['show', `${rev}:${rel}`], { cwd: ROOT, encoding: 'utf8', env: cleanEnv, maxBuffer: 20 * 1024 * 1024 })
}

function transpileCjs(code, filename) {
  return ts.transpileModule(code, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText
}

function loadTs(rel, { source, env = {}, deps = {}, globals = {}, bareVm = false } = {}) {
  const src = source ?? readRel(rel)
  const js = transpileCjs(src, rel)
  const mod = { exports: {} }
  const localRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(deps, spec)) return deps[spec]
    if (spec === 'react') {
      return {
        __esModule: true,
        default: React,
        ...React,
        Suspense: ({ children }) => children,
      }
    }
    throw new Error(`Unexpected import ${spec} from ${rel}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: localRequire,
    React,
    console: { log: () => {}, warn: () => {}, error: () => {}, info: () => {} },
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Map,
    Set,
    Error,
    TypeError,
    RegExp,
    String,
    Number,
    Boolean,
    ...globals,
  }
  if (!bareVm) {
    sandbox.process = { env: { ...env } }
  }
  vm.runInNewContext(js, sandbox, { filename: rel })
  return mod.exports
}

// hostNodes & textOf imported from mini-react.mjs

function makeFakeWindow({ href = 'https://studio.example.test/builder' } = {}) {
  const localMap = new Map([
    ['access_token', 'tok-keep-me'],
    ['refresh_token', 'ref-keep-me'],
    ['mockUser', '{"id":"u-signed-in"}'],
  ])
  const sessionMap = new Map([['draft_session', 'keep-me']])
  const removedLocal = []
  const removedSession = []
  let clearedLocal = 0
  let clearedSession = 0
  let reloadCalls = 0
  const listeners = new Map()
  const scheduled = []

  const localStorage = {
    getItem: (k) => (localMap.has(k) ? localMap.get(k) : null),
    setItem: (k, v) => { localMap.set(String(k), String(v)) },
    removeItem: (k) => { removedLocal.push(String(k)); localMap.delete(String(k)) },
    clear: () => { clearedLocal += 1; localMap.clear() },
  }
  const sessionStorage = {
    getItem: (k) => (sessionMap.has(k) ? sessionMap.get(k) : null),
    setItem: (k, v) => { sessionMap.set(String(k), String(v)) },
    removeItem: (k) => { removedSession.push(String(k)); sessionMap.delete(String(k)) },
    clear: () => { clearedSession += 1; sessionMap.clear() },
  }
  const location = {
    href,
    hostname: 'studio.example.test',
    reload: () => { reloadCalls += 1 },
    replace: (next) => { location.href = String(next) },
  }
  const win = {
    location,
    localStorage,
    sessionStorage,
    navigator: { userAgent: 'test-ua' },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    removeEventListener: (type, fn) => {
      const list = listeners.get(type) ?? []
      const idx = list.indexOf(fn)
      if (idx >= 0) list.splice(idx, 1)
    },
    dispatchEvent: (event) => {
      for (const fn of listeners.get(event.type) ?? []) fn(event)
      return true
    },
  }
  const fakeSetTimeout = (fn, ms = 0) => {
    const id = scheduled.length + 1
    scheduled.push({ id, fn, ms, cancelled: false })
    return id
  }
  const fakeClearTimeout = (id) => {
    const item = scheduled.find((t) => t.id === id)
    if (item) item.cancelled = true
  }
  const flushTimers = () => {
    for (const item of [...scheduled]) {
      if (!item.cancelled) item.fn()
    }
  }
  return {
    window: win,
    localStorage,
    sessionStorage,
    location,
    removedLocal,
    removedSession,
    get clearedLocal() { return clearedLocal },
    get clearedSession() { return clearedSession },
    get reloadCalls() { return reloadCalls },
    scheduled,
    fakeSetTimeout,
    fakeClearTimeout,
    flushTimers,
    listenersOf: (type) => [...(listeners.get(type) ?? [])],
  }
}

function loadErrorBoundaryPage(rel, { env = {}, winObj } = {}) {
  const w = winObj ?? makeFakeWindow()
  const jsxRuntime = require('react/jsx-runtime')
  const cache = new Map()
  function resolveLocal(fromAbs, spec) {
    const base = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : spec.startsWith('.') ? path.resolve(path.dirname(fromAbs), spec) : null
    if (!base) return null
    for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
    }
    return null
  }
  function loadMod(absPath) {
    if (cache.has(absPath)) return cache.get(absPath).exports
    const mod = { exports: {} }
    cache.set(absPath, mod)
    const raw = fs.readFileSync(absPath, 'utf8')
    const code = absPath.endsWith('.js') || absPath.endsWith('.cjs') ? raw : transpileCjs(raw, path.relative(ROOT, absPath))
    const localRequire = (spec) => {
      if (spec === 'react') return { __esModule: true, default: React, ...React, Suspense: ({ children }) => children }
      if (spec === 'react/jsx-runtime') return jsxRuntime
      const local = resolveLocal(absPath, spec)
      if (local) return loadMod(local)
      if (spec.startsWith('next/')) return loadMod(require.resolve(spec, { paths: [ROOT] }))
      throw new Error(`Unexpected import ${spec} from ${path.relative(ROOT, absPath)}`)
    }
    vm.runInNewContext(code, {
      module: mod,
      exports: mod.exports,
      require: localRequire,
      React,
      window: w.window,
      localStorage: w.localStorage,
      sessionStorage: w.sessionStorage,
      navigator: w.window.navigator,
      process: { env: { ...env } },
      console: { log: () => {}, warn: () => {}, error: () => {}, info: () => {} },
      setTimeout: w.fakeSetTimeout,
      clearTimeout: w.fakeClearTimeout,
      Promise, Date, Math, JSON, Object, Array, Map, Set, Error, TypeError, RegExp, String, Number, Boolean,
    }, { filename: path.relative(ROOT, absPath) })
    return mod.exports
  }
  return { mod: loadMod(path.join(ROOT, rel)), w, loadedPaths: [...cache.keys()].map((p) => path.relative(ROOT, p)) }
}

const ICONS = new Proxy(
  {},
  {
    get: (_t, prop) => {
      if (prop === '__esModule') return true
      return (props = {}) => React.createElement('span', { 'data-icon': String(prop), ...props })
    },
  },
)

const UI_DEPS = {
  'lucide-react': ICONS,
  '@/components/ui/button': {
    Button: ({ children, ...props }) => React.createElement('button', props, children),
  },
  '@/components/ui/card': {
    Card: ({ children, ...p }) => React.createElement('section', p, children),
    CardHeader: ({ children, ...p }) => React.createElement('header', p, children),
    CardTitle: ({ children, ...p }) => React.createElement('h2', p, children),
    CardContent: ({ children, ...p }) => React.createElement('div', p, children),
  },
}

function loadErrorBoundarySuite({ env = {}, winObj, sourceBoundary, sourceHandler } = {}) {
  const w = winObj ?? makeFakeWindow()
  const handlerMod = loadTs(FILES.errorHandler, {
    source: sourceHandler,
    env,
    globals: {
      window: w.window,
      localStorage: w.localStorage,
      sessionStorage: w.sessionStorage,
      navigator: w.window.navigator,
      setTimeout: w.fakeSetTimeout,
      clearTimeout: w.fakeClearTimeout,
    },
  })
  const wsFallbackMod = loadTs('components/websocket-error-fallback.tsx', {
    env,
    globals: { window: w.window },
    deps: {
      ...UI_DEPS,
      './studio-websocket-error.css': {},
      '@/lib/error-handler': handlerMod,
    },
  })
  const boundaryMod = loadTs(FILES.errorBoundary, {
    source: sourceBoundary,
    env,
    globals: {
      window: w.window,
      localStorage: w.localStorage,
      sessionStorage: w.sessionStorage,
      navigator: w.window.navigator,
      setTimeout: w.fakeSetTimeout,
      clearTimeout: w.fakeClearTimeout,
    },
    deps: {
      ...UI_DEPS,
      '@/lib/error-handler': handlerMod,
      './websocket-error-fallback': wsFallbackMod,
    },
  })
  return { w, handlerMod, boundaryMod, wsFallbackMod }
}

/** Execute a React ErrorBoundary class instance lifecycle on a throwing render. */
function runErrorBoundaryCrash(BoundaryClass, { props = {}, thrownError, componentStack = '\n  in ThrowingChild\n  in BuilderPage' }) {
  const instance = new BoundaryClass(props)
  instance.setState = (updater) => {
    const patch = typeof updater === 'function' ? updater(instance.state, instance.props) : updater
    instance.state = { ...instance.state, ...patch }
  }
  const derived = BoundaryClass.getDerivedStateFromError(thrownError)
  instance.state = { ...instance.state, ...derived }
  instance.componentDidCatch(thrownError, { componentStack })
  const element = instance.render()
  const root = new Root()
  root.setElement(element)
  root.flush()
  return { instance, root }
}

/** Extract BuilderPage and BuilderAuthBoundary from app/builder/page.tsx for direct execution. */
function loadBuilderWrapper({ env = {}, authState, routerReplace, winObj, sourcePage, ErrorBoundaryStub, WebSocketErrorBoundaryStub }) {
  const src = sourcePage ?? readRel(FILES.builderPage)
  const sf = ts.createSourceFile(FILES.builderPage, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const decls = new Map()
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      if (['BuilderLoadingState', 'BuilderAuthBoundary', 'BuilderPage'].includes(stmt.name.text)) {
        decls.set(stmt.name.text, stmt.getText(sf))
      }
    }
  }
  assert.ok(decls.has('BuilderPage'), 'BuilderPage declaration present in app/builder/page.tsx')
  assert.ok(decls.has('BuilderAuthBoundary'), 'BuilderAuthBoundary declaration present in app/builder/page.tsx')
  const handlerMod = loadTs(FILES.errorHandler, { env })
  const snippet = [
    decls.get('BuilderLoadingState'),
    decls.get('BuilderAuthBoundary'),
    decls.get('BuilderPage'),
    'module.exports = { BuilderPage, BuilderAuthBoundary }',
  ].join('\n\n')
  const js = transpileCjs(snippet, 'builder-wrapper.tsx')
  const mod = { exports: {} }
  const w = winObj ?? makeFakeWindow()
  const sandbox = {
    module: mod,
    exports: mod.exports,
    React,
    useRef: React.useRef,
    useEffect: React.useEffect,
    Suspense: ({ children }) => children,
    STUDIO_SESSION_HYGIENE_ENABLED: false,
    StudioBuilderSkeleton: ({ message }) => React.createElement('div', { 'data-skeleton': 'true' }, message),
    StudioWaitingState: ({ message }) => React.createElement('div', { 'data-waiting': 'true' }, message),
    useAuth: () => authState,
    useRouter: () => ({ replace: routerReplace ?? (() => {}) }),
    AuthenticatedBuilderContent: () => React.createElement('div', { 'data-authenticated-builder': 'true' }, 'Builder OK'),
    ErrorBoundary: ErrorBoundaryStub ?? (({ children }) => React.createElement('div', { 'data-boundary': 'generic' }, children)),
    WebSocketErrorBoundary: WebSocketErrorBoundaryStub ?? (({ children }) => React.createElement('div', { 'data-boundary': 'websocket' }, children)),
    isStudioRecoverableErrorPageOn: handlerMod.isStudioRecoverableErrorPageOn,
    window: w.window,
    process: { env: { ...env } },
    Boolean,
  }
  vm.runInNewContext(js, sandbox, { filename: 'builder-wrapper.tsx' })
  return mod.exports
}

let passed = 0
let failed = 0
async function check(name, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${name}`)
    console.error(err)
  }
}

async function main() {
  console.log('Piece 079 (Keep signed-in users on a recoverable error page):')

  await check('1. Strict NEXT_PUBLIC_STUDIO_RECOVERABLE_ERROR_PAGE_ENABLED === "true" switch discipline & bare-VM safety', async () => {
    const bare = loadTs(FILES.errorHandler, { bareVm: true })
    assert.equal(bare.STUDIO_RECOVERABLE_ERROR_PAGE_FLAG, FLAG)
    assert.equal(bare.isStudioRecoverableErrorPageOn(), false, 'bare VM without process defaults OFF')
    for (const val of [undefined, '', 'false', '0', '1', 'TRUE', 'yes']) {
      const env = val === undefined ? {} : { [FLAG]: val }
      const mod = loadTs(FILES.errorHandler, { env })
      assert.equal(mod.isStudioRecoverableErrorPageOn(), false, `value ${String(val)} must stay OFF`)
    }
    const onMod = loadTs(FILES.errorHandler, { env: { [FLAG]: 'true' } })
    assert.equal(onMod.isStudioRecoverableErrorPageOn(), true, 'exact literal "true" enables switch')
  })

  await check('2. Root crash boundary app/global-error.tsx renders html+body, exact copy, always-enabled Reload, 0 stack/exception leakage', async () => {
    assert.equal(fileExists(FILES.globalErrorPage), true, 'app/global-error.tsx must exist')
    const src = readRel(FILES.globalErrorPage)
    assert.match(src, /^\s*["']use client["']/, 'app/global-error.tsx must be a client component')

    for (const nodeEnv of ['production', 'development']) {
      const { mod, w, loadedPaths } = loadErrorBoundaryPage(FILES.globalErrorPage, { env: { NODE_ENV: nodeEnv, [FLAG]: 'true' } })
      assert.equal(loadedPaths.includes('lib/error-handler.ts'), false, `${nodeEnv}: global-error never loads lib/error-handler.ts`)
      assert.equal(w.listenersOf('unhandledrejection').length, 0, `${nodeEnv}: global-error registers 0 unhandledrejection listeners`)
      const GlobalError = mod.default
      const secretErr = new Error('TOP_SECRET_ROOT_BOOM token=sk-abc123')
      secretErr.stack = 'Error: TOP_SECRET_ROOT_BOOM\n    at RootSecretFile.tsx:42:9'
      secretErr.digest = 'DIGEST_LEAK_999'

      const root = new Root()
      root.setElement(React.createElement(GlobalError, { error: secretErr, reset: () => {} }))
      root.flush()

      const hosts = hostNodes(root.tree)
      assert.ok(hosts.some((n) => n.type === 'html'), `${nodeEnv}: global-error renders <html>`)
      assert.ok(hosts.some((n) => n.type === 'body'), `${nodeEnv}: global-error renders <body>`)
      const txt = textOf(root.tree)
      assert.ok(txt.includes(EXACT_MESSAGE), `${nodeEnv}: renders "${EXACT_MESSAGE}"`)
      assert.doesNotMatch(txt, /TOP_SECRET_ROOT_BOOM|sk-abc123|RootSecretFile|DIGEST_LEAK_999/, `${nodeEnv}: never renders exception text, stack, or digest`)

      const reloadBtn = hosts.find((n) => n.type === 'button' && textOf(n).trim() === EXACT_BUTTON)
      assert.ok(reloadBtn, `${nodeEnv}: renders "${EXACT_BUTTON}" button`)
      assert.notEqual(reloadBtn.props.disabled, true, `${nodeEnv}: Reload button is always enabled`)
      reloadBtn.props.onClick()
      assert.equal(w.reloadCalls, 1, `${nodeEnv}: clicking Reload calls window.location.reload()`)
      assert.equal(w.removedLocal.length, 0, `${nodeEnv}: 0 localStorage deletions`)
      assert.equal(w.removedSession.length, 0, `${nodeEnv}: 0 sessionStorage deletions`)
      assert.equal(w.location.href, 'https://studio.example.test/builder', `${nodeEnv}: retains current URL`)
      root.unmount()
    }
  })

  await check('3. Child route crash boundary app/error.tsx renders exact copy, always-enabled Reload, 0 stack/exception leakage', async () => {
    assert.equal(fileExists(FILES.errorPage), true, 'app/error.tsx must exist')
    const src = readRel(FILES.errorPage)
    assert.match(src, /^\s*["']use client["']/, 'app/error.tsx must be a client component')

    for (const nodeEnv of ['production', 'development']) {
      const { mod, w, loadedPaths } = loadErrorBoundaryPage(FILES.errorPage, { env: { NODE_ENV: nodeEnv, [FLAG]: 'true' } })
      assert.equal(loadedPaths.includes('lib/error-handler.ts'), false, `${nodeEnv}: error.tsx never loads lib/error-handler.ts`)
      assert.equal(w.listenersOf('unhandledrejection').length, 0, `${nodeEnv}: error.tsx registers 0 unhandledrejection listeners`)
      const ErrorPage = mod.default
      const secretErr = new Error('CHILD_CRASH_Unauthorized_SQL_SELECT')
      secretErr.stack = 'Error: CHILD_CRASH\n    at ChildSecretComponent.tsx:99:3'
      secretErr.digest = 'CHILD_DIGEST_777'

      const root = new Root()
      root.setElement(React.createElement(ErrorPage, { error: secretErr, reset: () => {} }))
      root.flush()

      const hosts = hostNodes(root.tree)
      assert.equal(hosts.some((n) => n.type === 'html'), false, `${nodeEnv}: app/error.tsx does not render nested <html>`)
      const txt = textOf(root.tree)
      assert.ok(txt.includes(EXACT_MESSAGE), `${nodeEnv}: renders "${EXACT_MESSAGE}"`)
      assert.doesNotMatch(txt, /CHILD_CRASH|SQL_SELECT|ChildSecretComponent|CHILD_DIGEST_777/, `${nodeEnv}: never renders exception text, stack, or digest`)

      const reloadBtn = hosts.find((n) => n.type === 'button' && textOf(n).trim() === EXACT_BUTTON)
      assert.ok(reloadBtn, `${nodeEnv}: renders "${EXACT_BUTTON}" button`)
      assert.notEqual(reloadBtn.props.disabled, true, `${nodeEnv}: Reload button is always enabled`)
      reloadBtn.props.onClick()
      assert.equal(w.reloadCalls, 1, `${nodeEnv}: clicking Reload calls window.location.reload()`)
      assert.equal(w.removedLocal.length, 0, `${nodeEnv}: 0 localStorage deletions`)
      assert.equal(w.removedSession.length, 0, `${nodeEnv}: 0 sessionStorage deletions`)
      assert.equal(w.location.href, 'https://studio.example.test/builder', `${nodeEnv}: retains current URL`)
      root.unmount()
    }
  })

  await check('4. Builder render throw uses generic ErrorBoundary when ON, shows Reload without stack or sign-out (even for auth-like render errors)', async () => {
    // 4a. BuilderPage selects generic ErrorBoundary when ON (never WebSocketErrorBoundary)
    const { BuilderPage } = loadBuilderWrapper({
      env: { [FLAG]: 'true' },
      authState: { user: { id: 'u1' }, isLoading: false, isAuthenticated: true },
    })
    const wrapRoot = new Root()
    wrapRoot.setElement(React.createElement(BuilderPage, {}))
    wrapRoot.flush()
    const wrapHosts = hostNodes(wrapRoot.tree)
    assert.ok(wrapHosts.some((n) => n.props['data-boundary'] === 'generic'), 'BuilderPage wraps in generic ErrorBoundary when ON')
    assert.equal(wrapHosts.some((n) => n.props['data-boundary'] === 'websocket'), false, 'BuilderPage does not use WebSocketErrorBoundary when ON')
    wrapRoot.unmount()

    // 4b. Generic ErrorBoundary catching both ordinary and auth-like render throws in dev & prod
    for (const nodeEnv of ['production', 'development']) {
      for (const thrown of [
        Object.assign(new Error('Cannot read properties of undefined (reading slides)'), { stack: 'TypeError: at BuilderCanvas.tsx:123' }),
        Object.assign(new Error('Unauthorized: inferred auth failure in render'), { code: 1008, stack: 'Error: at AuthWidget.tsx:55' }),
      ]) {
        const { w, boundaryMod } = loadErrorBoundarySuite({ env: { NODE_ENV: nodeEnv, [FLAG]: 'true' } })
        const { root } = runErrorBoundaryCrash(boundaryMod.ErrorBoundary, {
          props: { children: React.createElement('div', {}, 'Builder') },
          thrownError: thrown,
        })
        const txt = textOf(root.tree)
        assert.ok(txt.includes(EXACT_MESSAGE), `${nodeEnv}: DefaultErrorFallback shows "${EXACT_MESSAGE}"`)
        assert.doesNotMatch(txt, /Connection Error|Connection Lost|Cannot read properties|Unauthorized|BuilderCanvas|AuthWidget|AUTH_FAILED|UNKNOWN/, `${nodeEnv}: no connection wording, exception text, stack, or category/code rendered`)

        const btn = hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).includes(EXACT_BUTTON))
        assert.ok(btn, `${nodeEnv}: renders Reload button`)
        assert.notEqual(btn.props.disabled, true, `${nodeEnv}: Reload button is NEVER disabled (even when recoverable=false)`)
        btn.props.onClick()
        assert.equal(w.reloadCalls, 1, `${nodeEnv}: clicking Reload calls window.location.reload()`)
        w.flushTimers()
        assert.equal(w.removedLocal.length, 0, `${nodeEnv}: 0 localStorage deletions`)
        assert.equal(w.removedSession.length, 0, `${nodeEnv}: 0 sessionStorage deletions`)
        assert.equal(w.localStorage.getItem('access_token'), 'tok-keep-me', `${nodeEnv}: access_token intact`)
        assert.equal(w.location.href, 'https://studio.example.test/builder', `${nodeEnv}: no redirect to /auth/signin`)
        root.unmount()
      }
    }
  })

  await check('5. Unhandled rejection mentioning authentication retains page with 0 storage deletions and 0 redirects when ON', async () => {
    const w = makeFakeWindow()
    const { handlerMod } = loadErrorBoundarySuite({ env: { [FLAG]: 'true' }, winObj: w })
    // Dispatch unhandledrejection events mentioning authentication / Unauthorized / 1008
    w.window.dispatchEvent({
      type: 'unhandledrejection',
      reason: new Error('Unauthorized: authentication check failed while rendering'),
    })
    w.window.dispatchEvent({
      type: 'unhandledrejection',
      reason: { code: 1008, message: 'Unauthorized session policy check' },
    })
    handlerMod.errorHandler.handleError(new Error('Unauthorized token parse error'))
    w.flushTimers()

    assert.equal(w.removedLocal.length, 0, '0 localStorage.removeItem calls')
    assert.equal(w.removedSession.length, 0, '0 sessionStorage.removeItem calls')
    assert.equal(w.clearedLocal, 0, '0 localStorage.clear calls')
    assert.equal(w.clearedSession, 0, '0 sessionStorage.clear calls')
    assert.equal(w.localStorage.getItem('access_token'), 'tok-keep-me', 'access_token preserved')
    assert.equal(w.localStorage.getItem('refresh_token'), 'ref-keep-me', 'refresh_token preserved')
    assert.equal(w.localStorage.getItem('mockUser'), '{"id":"u-signed-in"}', 'mockUser preserved')
    assert.equal(w.sessionStorage.getItem('draft_session'), 'keep-me', 'sessionStorage preserved')
    assert.equal(w.location.href, 'https://studio.example.test/builder', 'current page retained; zero redirect')
    assert.equal(w.scheduled.length, 0, 'zero redirect timers scheduled by generic handleAuthError')
  })

  await check('6. Confirmed revoked session still ends and explicit sign-out / socket fallback stay intact when ON', async () => {
    const redirects = []
    const { BuilderAuthBoundary } = loadBuilderWrapper({
      env: { [FLAG]: 'true' },
      authState: { user: null, isLoading: false, isAuthenticated: false },
      routerReplace: (url) => redirects.push(url),
    })
    const root = new Root()
    root.setElement(React.createElement(BuilderAuthBoundary, {}))
    root.flush()
    assert.deepEqual(redirects, ['/auth/signin?callbackUrl=%2Fbuilder'], 'confirmed revoked/unauthenticated session still redirects to sign-in')
    assert.match(textOf(root.tree), /Redirecting to sign in/, 'revoked session shows redirect state, not Builder')
    root.unmount()

    // Explicit sign-out in hooks/use-auth.ts stays intact
    const authSrc = readRel(FILES.useAuth)
    assert.match(authSrc, /signOut\(\{/, 'explicit sign-out preserved in hooks/use-auth.ts')

    // Socket-specific WebSocketErrorFallback remains available for socket lifecycle
    const { wsFallbackMod } = loadErrorBoundarySuite({ env: { [FLAG]: 'true' } })
    const wsRoot = new Root()
    wsRoot.setElement(React.createElement(wsFallbackMod.WebSocketErrorFallback, { retry: () => {} }))
    wsRoot.flush()
    assert.match(textOf(wsRoot.tree), /Connection Error/, 'connection-specific fallback kept intact')
    wsRoot.unmount()
  })

  await check('7. CA2-2427 / CA2-2565 OFF parity across all 7 non-true values vs b87eda9f + exact strip recovery', async () => {
    for (const val of [undefined, '', 'false', '0', '1', 'TRUE', 'yes']) {
      const env = val === undefined ? { NODE_ENV: 'development' } : { NODE_ENV: 'development', [FLAG]: val }

      // BuilderPage OFF still uses WebSocketErrorBoundary
      const { BuilderPage } = loadBuilderWrapper({
        env,
        authState: { user: { id: 'u1' }, isLoading: false, isAuthenticated: true },
      })
      const wrapRoot = new Root()
      wrapRoot.setElement(React.createElement(BuilderPage, {}))
      wrapRoot.flush()
      assert.ok(hostNodes(wrapRoot.tree).some((n) => n.props['data-boundary'] === 'websocket'), `OFF (${String(val)}): BuilderPage uses WebSocketErrorBoundary`)
      wrapRoot.unmount()

      // DefaultErrorFallback OFF keeps disabled Refresh Page + dev error message
      const { w, boundaryMod } = loadErrorBoundarySuite({ env })
      const { root } = runErrorBoundaryCrash(boundaryMod.ErrorBoundary, {
        props: { children: React.createElement('div', {}, 'x') },
        thrownError: new Error('Unauthorized legacy crash'),
      })
      const btn = hostNodes(root.tree).find((n) => n.type === 'button')
      assert.equal(btn.props.disabled, true, `OFF (${String(val)}): DefaultErrorFallback preserves disabled Refresh Page`)
      assert.match(textOf(root.tree), /Unauthorized legacy crash/, `OFF (${String(val)}): dev error message unchanged`)
      assert.ok(w.removedLocal.includes('access_token'), `OFF (${String(val)}): legacy handleAuthError clears access_token`)
      w.flushTimers()
      assert.equal(w.location.href, '/auth/signin', `OFF (${String(val)}): legacy handleAuthError redirects to /auth/signin`)
      root.unmount()

      // CA2-2627 §A.2: app/error.tsx OFF rethrows supplied error & app/global-error.tsx OFF renders Next 15.5.9 builtin global-error (0 unhandledrejection listeners)
      {
        const { mod: errMod, w: errWin } = loadErrorBoundaryPage(FILES.errorPage, { env })
        assert.equal(errWin.listenersOf('unhandledrejection').length, 0, `OFF (${String(val)}): app/error.tsx registers 0 unhandledrejection listeners`)
        const err = new Error('OFF_ROUTE_CRASH')
        let rethrown = null
        const errRoot = new Root()
        errRoot.setElement(React.createElement(errMod.default, { error: err, reset: () => {} }))
        try {
          errRoot.flush()
        } catch (caught) {
          rethrown = caught
        } finally {
          errRoot.unmount()
        }
        assert.equal(rethrown, err, `OFF (${String(val)}): app/error.tsx rethrows the exact supplied error`)
      }
      {
        const { mod: globMod, w: globWin } = loadErrorBoundaryPage(FILES.globalErrorPage, { env })
        const { mod: builtinMod } = loadErrorBoundaryPage('node_modules/next/dist/client/components/builtin/global-error.js', { env })
        assert.equal(globWin.listenersOf('unhandledrejection').length, 0, `OFF (${String(val)}): app/global-error.tsx registers 0 unhandledrejection listeners`)
        for (const testErr of [
          new Error('OFF_GLOBAL_CLIENT_CRASH'),
          Object.assign(new Error('OFF_GLOBAL_SERVER_CRASH'), { digest: 'DIGEST_OFF_1' }),
        ]) {
          const rActual = new Root()
          rActual.setElement(React.createElement(globMod.default, { error: testErr, reset: () => {} }))
          rActual.flush()
          const actualHtml = renderToStaticMarkup(toElements(rActual.tree))
          rActual.unmount()

          const rExpected = new Root()
          rExpected.setElement(React.createElement(builtinMod.default, { error: testErr }))
          rExpected.flush()
          const expectedHtml = renderToStaticMarkup(toElements(rExpected.tree))
          rExpected.unmount()

          assert.equal(actualHtml, expectedHtml, `OFF (${String(val)}): app/global-error.tsx matches Next 15.5.9 builtin global-error`)
          assert.equal(actualHtml.includes(EXACT_MESSAGE), false, `OFF (${String(val)}): app/global-error.tsx omits custom Reload copy`)
        }
      }
    }

    // Preserve app/not-found.tsx handling
    assert.equal(fileExists('app/not-found.tsx'), true, 'app/not-found.tsx preserved')
    assert.match(readRel('app/not-found.tsx'), /FrameworkDefaultNotFound/, 'app/not-found.tsx preserves FrameworkDefaultNotFound')

    // Strip helper recovery check (079 strip reverses modified product files cleanly)
    const stripMod = await import('./studio-079-error-page-strip.mjs')
    const { stripCostAlerts080Later } = await import('./studio-080-cost-alerts-strip.mjs')
    assert.equal(stripMod.ERROR_PAGE_079_BASE_COMMIT, BASE_COMMIT)
    assert.equal(stripMod.stripErrorPage079Later.stripFirst, true, 'stripErrorPage079Later sets stripFirst=true')
    for (const rel of stripMod.ERROR_PAGE_079_MODIFIED_FILES) {
      const head = stripCostAlerts080Later(rel, readRel(rel))
      const base = gitShow(BASE_COMMIT, rel)
      const stripped = stripMod.stripErrorPage079(rel, head)
      assert.equal(stripped, base, `${rel}: stripErrorPage079 recovers ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
      assert.equal(stripMod.stripErrorPage079Later(rel, base), base, `${rel}: idempotent on base`)
      assert.throws(() => stripMod.stripErrorPage079(rel, base), /expected exact 1 match/, `${rel}: strict strip fails closed on missing hunk`)
    }
    const registry = await import('./studio-later-changes.mjs')
    assert.ok(registry.LATER_STRIPS.includes(stripMod.stripErrorPage079Later), 'registered in studio-later-changes.mjs')
    for (const scopeFile of stripMod.ERROR_PAGE_079_SCOPE_FILES) {
      assert.ok(registry.LATER_CHANGE_FILES.has(scopeFile), `${scopeFile} registered in LATER_CHANGE_FILES`)
    }
    const strippedReg = stripMod.stripErrorPage079Later('scripts/studio-later-changes.mjs', readRel('scripts/studio-later-changes.mjs'))
    assert.equal(strippedReg.includes('studio-079-error-page-strip.mjs'), false, 'stripErrorPage079Later strips both LATER_CHANGE_FILES and LATER_STRIPS lines')
  })

  console.log(`Piece 079 summary: ${passed} passed, ${failed} failed`)
  if (failed > 0) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
