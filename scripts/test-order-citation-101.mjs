// Piece 101: Published references — navigate published viewer slides via postMessage goToSlide without reloading iframe.
// Plain-Node offline proof: transpile + vm + real React hooks + simulated Layout viewer iframe.
// ZERO Chrome/Playwright, ZERO next build, ZERO network, ZERO DB, ZERO secrets.
// Run: GIT_DIR=/tmp/nonexistent-c101 GIT_WORK_TREE=/tmp/nonexistent-c101-wt node scripts/test-order-citation-101.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(ROOT, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

// Fail closed if anything attempts an unstubbed outbound network call.
globalThis.fetch = () => {
  throw new Error('network is forbidden in offline proof 101')
}

const FLAG = 'NEXT_PUBLIC_STUDIO_CITATION_NAV_ENABLED'
const BASE_COMMIT = process.env.PIECE_101_BASE_COMMIT || 'b842a39ff1a404a6bfcfcb4f09cbda0a808dfecd'
const VIEWER_FILE = 'components/published-viewer.tsx'
const QA_PANEL_FILE = 'components/published-qa-panel.tsx'
const QA_CITATIONS_FILE = 'lib/publish/qa-citations.ts'
const QA_SERIALIZE_FILE = 'lib/publish/qa-serialize.ts'
const QA_THREADS_FILE = 'lib/publish/qa-threads.ts'

const OFF_FLAG_VALUES = [undefined, '', 'false', '0', '1', 'TRUE', 'True', ' true', 'true ', 'yes', 'on']

const UAT_BASE_ENV = Object.freeze({
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_P2_PUBLISH: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
})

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

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

function baseSource(rel) {
  try {
    git(['cat-file', '-e', `${BASE_COMMIT}^{commit}`])
    return git(['show', `${BASE_COMMIT}:${rel}`])
  } catch {
    return null
  }
}

const HAVE_BASE = baseSource(VIEWER_FILE) !== null

const nodes = (tree) =>
  Array.isArray(tree)
    ? tree.flatMap(nodes)
    : !tree || typeof tree !== 'object'
      ? []
      : [tree, ...nodes(tree.props?.children)]

const textOf = (tree) =>
  Array.isArray(tree)
    ? tree.map(textOf).join(' ')
    : typeof tree === 'string' || typeof tree === 'number'
      ? String(tree)
      : tree && typeof tree === 'object'
        ? textOf(tree.props?.children)
        : ''

let sectionsPassed = 0
const sectionsFailed = []
let assertions = 0

function eq(actual, expected, msg) {
  assertions += 1
  assert.strictEqual(actual, expected, msg)
}

function deepEq(actual, expected, msg) {
  assertions += 1
  assert.deepStrictEqual(actual, expected, msg)
}

function ok(cond, msg) {
  assertions += 1
  assert.ok(cond, msg)
}

function match(str, re, msg) {
  assertions += 1
  assert.match(str, re, msg)
}

async function section(name, fn) {
  try {
    await fn()
    sectionsPassed += 1
    console.log(`PASS [${sectionsPassed}] ${name}`)
  } catch (err) {
    sectionsFailed.push({ name, error: err?.message || String(err) })
    console.error(`FAIL ${name}: ${err?.stack || err}`)
  }
}

const compiledCache = new Map()
function compileTs(source, filename) {
  const key = `${filename}::${source.length}::${crypto.createHash('sha1').update(source).digest('hex')}`
  const hit = compiledCache.get(key)
  if (hit) return hit
  const out = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  }).outputText
  compiledCache.set(key, out)
  return out
}

function parseSrcParts(src) {
  const url = new URL(src)
  return {
    origin: url.origin,
    baseWithoutHash: `${url.origin}${url.pathname}${url.search}`,
    hash: url.hash,
  }
}

function extractRevealHashIndex(hash) {
  const m = /^#\/(\d+)$/.exec(hash || '')
  if (!m) return null
  const n = Number(m[1])
  return Number.isSafeInteger(n) ? n : null
}

/**
 * Isolated simulated browser + real React hooks + faithful Layout viewer iframe harness.
 * Models:
 *   - window.location, window.history (pushState / back / forward), hashchange, message
 *   - document.fullscreenElement, fullscreenchange
 *   - fake timers (setTimeout / clearTimeout / advanceTimers)
 *   - Layout iframe:
 *       * tracks exact frameLoads (initial mount + base URL swaps) and srcChanges (every src change)
 *       * tracks visibleSlide (0-based)
 *       * models real browser behavior for hash-on-iframe: changing hash on src moves once;
 *         setting the SAME src hash does NOT re-trigger Reveal navigation!
 *       * models real Layout presentation-viewer.html postMessage contract:
 *         getCurrentSlideInfo -> { success, action, requestId, data: { index, total, layoutId } }
 *         goToSlide -> { success, action, requestId, slideIndex }
 */
function createViewerHarness({
  env = {},
  initialHash = '',
  pathname = '/p/demo-deck',
  search = '',
  sourceOverrides = {},
  autoLoad = true,
  fireLoadEvent = true,
  ssrLoadedBeforeMount = false,
  revealReadyOnLoad = true,
  autoRespond = true,
  responseDelayMs = 0,
  slideCountForIframe = 3,
  fetcher = async () => ({ ok: false, status: 404, json: async () => ({}) }),
} = {}) {
  const origin = 'https://studio.synthetic.invalid'
  const winListeners = new Map()
  const docListeners = new Map()
  const storage = new Map()
  const fetchCalls = []
  const pushStateCalls = []
  const postedMessages = []
  const timers = new Map()
  let timerId = 0
  let nowMs = 1_700_000_000_000
  let fullscreenRequests = 0
  let fullscreenExits = 0

  const historyEntries = [{ pathname, search, hash: initialHash }]
  let historyIndex = 0

  const location = {
    origin,
    protocol: 'https:',
    pathname,
    search,
    hash: initialHash,
    get href() {
      return `${origin}${this.pathname}${this.search}${this.hash}`
    },
  }

  function addListener(map, type, fn) {
    if (!map.has(type)) map.set(type, new Set())
    map.get(type).add(fn)
  }

  function removeListener(map, type, fn) {
    map.get(type)?.delete(fn)
  }

  function emitWindow(type, event) {
    for (const fn of [...(winListeners.get(type) || [])]) {
      fn(event)
    }
  }

  function emitDocument(type, event) {
    for (const fn of [...(docListeners.get(type) || [])]) {
      fn(event)
    }
  }

  const history = {
    state: null,
    pushState(state, _unused, url) {
      const resolved = new URL(String(url), location.href)
      historyEntries.length = historyIndex + 1
      historyEntries.push({
        pathname: resolved.pathname,
        search: resolved.search,
        hash: resolved.hash,
      })
      historyIndex = historyEntries.length - 1
      location.pathname = resolved.pathname
      location.search = resolved.search
      location.hash = resolved.hash
      history.state = state
      pushStateCalls.push({ url: String(url), hash: resolved.hash })
    },
    back() {
      if (historyIndex <= 0) return
      const prevHref = location.href
      historyIndex -= 1
      const entry = historyEntries[historyIndex]
      location.pathname = entry.pathname
      location.search = entry.search
      location.hash = entry.hash
      emitWindow('hashchange', { type: 'hashchange', oldURL: prevHref, newURL: location.href })
    },
    forward() {
      if (historyIndex >= historyEntries.length - 1) return
      const prevHref = location.href
      historyIndex += 1
      const entry = historyEntries[historyIndex]
      location.pathname = entry.pathname
      location.search = entry.search
      location.hash = entry.hash
      emitWindow('hashchange', { type: 'hashchange', oldURL: prevHref, newURL: location.href })
    },
  }

  function navigateHash(newHash) {
    const prevHref = location.href
    location.hash = newHash
    emitWindow('hashchange', { type: 'hashchange', oldURL: prevHref, newURL: location.href })
  }

  const document = {
    cookie: '',
    fullscreenElement: null,
    addEventListener(type, fn) {
      addListener(docListeners, type, fn)
    },
    removeEventListener(type, fn) {
      removeListener(docListeners, type, fn)
    },
    exitFullscreen: async () => {
      fullscreenExits += 1
      document.fullscreenElement = null
      emitDocument('fullscreenchange', { type: 'fullscreenchange' })
    },
  }

  const scheduleTimer = (fn, ms = 0, kind = 'viewer') => {
    const id = ++timerId
    timers.set(id, { id, fn, kind, runAt: nowMs + Math.max(0, Number(ms) || 0) })
    return id
  }
  const fakeSetTimeout = (fn, ms = 0) => scheduleTimer(fn, ms, 'viewer')
  const fakeClearTimeout = (id) => {
    timers.delete(id)
  }

  function advanceTimers(ms) {
    const targetMs = nowMs + ms
    for (let guard = 0; guard < 1000; guard += 1) {
      const due = [...timers.values()]
        .filter((t) => t.runAt <= targetMs)
        .sort((a, b) => a.runAt - b.runAt || a.id - b.id)
      if (due.length === 0) break
      const next = due[0]
      timers.delete(next.id)
      nowMs = Math.max(nowMs, next.runAt)
      next.fn()
    }
    nowMs = targetMs
  }

  const windowObj = {
    location,
    history,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k),
    },
    addEventListener(type, fn) {
      addListener(winListeners, type, fn)
    },
    removeEventListener(type, fn) {
      removeListener(winListeners, type, fn)
    },
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: fakeSetTimeout,
    clearInterval: fakeClearTimeout,
  }

  // Simulated iframe state
  let iframeSeq = 0
  let currentIframe = null
  let frameLoads = 0
  const srcChanges = []
  let activeSlideCount = slideCountForIframe
  let isRevealReady = revealReadyOnLoad
  let respondAutomatically = autoRespond
  const queuedFrameMessages = []

  function createMockContentWindow(iframeOrigin, windowId) {
    const contentWin = {
      __windowId: windowId,
      __origin: iframeOrigin,
      postMessage(payload, targetOrigin) {
        const entry = {
          windowId,
          iframeOrigin,
          targetOrigin,
          payload: JSON.parse(JSON.stringify(payload)),
          delivered: targetOrigin === iframeOrigin || targetOrigin === '*',
        }
        postedMessages.push(entry)
        if (!entry.delivered) return

        const respond = () => {
          // A frame that has not finished loading has no message listener yet -> no answer.
          if (!currentIframe || currentIframe.contentWindow !== contentWin || !currentIframe.loaded) {
            return
          }
          const { action, params, requestId } = payload || {}
          if (action === 'getCurrentSlideInfo') {
            if (!isRevealReady) {
              emitWindow('message', {
                origin: iframeOrigin,
                source: contentWin,
                data: {
                  success: false,
                  action: 'getCurrentSlideInfo',
                  ...(requestId ? { requestId } : {}),
                  error: 'Reveal not initialized',
                },
              })
              return
            }
            emitWindow('message', {
              origin: iframeOrigin,
              source: contentWin,
              data: {
                success: true,
                action: 'getCurrentSlideInfo',
                ...(requestId ? { requestId } : {}),
                data: {
                  index: currentIframe?.visibleSlide ?? 0,
                  total: activeSlideCount,
                  layoutId: 'C1',
                },
              },
            })
            return
          }
          if (action === 'goToSlide') {
            if (!isRevealReady || typeof params?.index !== 'number') {
              emitWindow('message', {
                origin: iframeOrigin,
                source: contentWin,
                data: {
                  success: false,
                  action: 'goToSlide',
                  ...(requestId ? { requestId } : {}),
                },
              })
              return
            }
            if (currentIframe && currentIframe.contentWindow === contentWin) {
              currentIframe.visibleSlide = params.index
            }
            emitWindow('message', {
              origin: iframeOrigin,
              source: contentWin,
              data: {
                success: true,
                action: 'goToSlide',
                ...(requestId ? { requestId } : {}),
                slideIndex: params.index,
              },
            })
          }
        }

        if (respondAutomatically) {
          if (responseDelayMs > 0) {
            scheduleTimer(respond, responseDelayMs, 'frame')
          } else {
            respond()
          }
        } else {
          queuedFrameMessages.push({ entry, respond, contentWin })
        }
      },
    }
    return contentWin
  }

  let pendingAutoLoad = false

  function commitIframeNode(iframeNode) {
    if (!iframeNode) {
      currentIframe = null
      pendingAutoLoad = false
      return
    }
    const nextSrc = iframeNode.props?.src
    const parts = parseSrcParts(nextSrc)
    const refObj = iframeNode.props?.ref

    if (!currentIframe) {
      const windowId = ++iframeSeq
      const contentWindow = createMockContentWindow(parts.origin, windowId)
      const initialSlide = extractRevealHashIndex(parts.hash)
      currentIframe = {
        src: nextSrc,
        baseWithoutHash: parts.baseWithoutHash,
        hash: parts.hash,
        origin: parts.origin,
        windowId,
        contentWindow,
        visibleSlide: initialSlide !== null && initialSlide < activeSlideCount ? initialSlide : 0,
        loaded: ssrLoadedBeforeMount,
        onLoad: iframeNode.props?.onLoad,
      }
      frameLoads += 1
      srcChanges.push({ from: null, to: nextSrc, kind: 'initial-load' })
      if (refObj && typeof refObj === 'object') refObj.current = currentIframe
      pendingAutoLoad = !ssrLoadedBeforeMount && autoLoad
      return
    }

    currentIframe.onLoad = iframeNode.props?.onLoad
    if (refObj && typeof refObj === 'object') refObj.current = currentIframe

    if (nextSrc !== currentIframe.src) {
      const prevSrc = currentIframe.src
      const baseChanged = parts.baseWithoutHash !== currentIframe.baseWithoutHash
      currentIframe.src = nextSrc
      currentIframe.hash = parts.hash

      if (baseChanged) {
        const windowId = ++iframeSeq
        const contentWindow = createMockContentWindow(parts.origin, windowId)
        const initialSlide = extractRevealHashIndex(parts.hash)
        currentIframe.baseWithoutHash = parts.baseWithoutHash
        currentIframe.origin = parts.origin
        currentIframe.windowId = windowId
        currentIframe.contentWindow = contentWindow
        currentIframe.visibleSlide = initialSlide !== null && initialSlide < activeSlideCount ? initialSlide : 0
        currentIframe.loaded = false
        frameLoads += 1
        srcChanges.push({ from: prevSrc, to: nextSrc, kind: 'reload-base-change' })
        pendingAutoLoad = autoLoad
      } else {
        // Hash-only change on iframe src (original OFF behavior)
        const nextIdx = extractRevealHashIndex(parts.hash)
        if (nextIdx !== null && nextIdx >= 0 && nextIdx < activeSlideCount) {
          currentIframe.visibleSlide = nextIdx
        }
        srcChanges.push({ from: prevSrc, to: nextSrc, kind: 'hash-src-change' })
      }
    }
  }

  function flushPendingIframeLoad() {
    if (!pendingAutoLoad || !currentIframe) return
    pendingAutoLoad = false
    currentIframe.loaded = true
    if (fireLoadEvent) {
      currentIframe.onLoad?.({ currentTarget: currentIframe, target: currentIframe })
    }
  }

  let activeScope = null
  const reactShim = {
    ...React,
    useState: (initial) => (activeScope ? activeScope.useState(initial) : React.useState(initial)),
    useRef: (initial) => (activeScope ? activeScope.useRef(initial) : React.useRef(initial)),
    useEffect: (fn, deps) => (activeScope ? activeScope.effect(fn, deps) : React.useEffect(fn, deps)),
    useLayoutEffect: (fn, deps) => (activeScope ? activeScope.effect(fn, deps) : React.useLayoutEffect(fn, deps)),
    useMemo: (fn, deps) => (activeScope ? activeScope.memo(fn, deps) : React.useMemo(fn, deps)),
    useCallback: (fn, deps) => (activeScope ? activeScope.memo(() => fn, deps) : React.useCallback(fn, deps)),
  }

  const stubTag = (name) => {
    const Comp = ({ children }) => jsxRuntime.jsx('span', { 'data-stub': name, children })
    Comp.displayName = name
    return Comp
  }
  const stubs = {
    react: reactShim,
    'react/jsx-runtime': jsxRuntime,
    'next/link': { __esModule: true, default: stubTag('Link') },
    'lucide-react': new Proxy({}, { get: (_, name) => stubTag(`icon-${String(name)}`) }),
    'react-markdown': { __esModule: true, default: ({ children }) => jsxRuntime.jsx('div', { children }) },
    'remark-gfm': { __esModule: true, default: () => {} },
    '@/components/published-presenter': { PublishedPresenter: stubTag('PublishedPresenter') },
    '@/components/ui/dropdown-menu': {
      DropdownMenu: stubTag('DropdownMenu'),
      DropdownMenuContent: stubTag('DropdownMenuContent'),
      DropdownMenuTrigger: stubTag('DropdownMenuTrigger'),
      DropdownMenuItem: stubTag('DropdownMenuItem'),
    },
    '@/lib/studio-comp3-floating-tile': {
      STUDIO_COMP3_FLOATING_TILE_ENABLED: env.NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED === 'true',
    },
    '@/components/publish/floating-presenter-tile': {
      FloatingPresenterTile: stubTag('FloatingPresenterTile'),
    },
    '@/lib/studio-comp4-helper-qa': {
      STUDIO_COMP4_HELPER_QA_ENABLED: env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED === 'true',
      shouldUseCompanionQaHelper: () => env.NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED === 'true',
    },
    '@/components/publish/companion-qa-helper': {
      CompanionQaHelper: stubTag('CompanionQaHelper'),
    },
    '@/hooks/use-copy-to-clipboard': {
      useCopyToClipboard: () => ({ copied: false, copy: async () => true }),
    },
  }

  const context = vm.createContext({
    console,
    URL,
    Buffer,
    Error,
    Date,
    crypto,
    document,
    window: windowObj,
    history,
    location,
    AbortController,
    AbortSignal,
    process: {
      env: {
        ...UAT_BASE_ENV,
        ...env,
      },
    },
    fetch: async (url, options) => {
      assert.ok(typeof url === 'string' && url.startsWith('/api/'), `Forbidden outbound fetch: ${url}`)
      fetchCalls.push({ url, options })
      return fetcher(url, options)
    },
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: fakeSetTimeout,
    clearInterval: fakeClearTimeout,
  })

  const moduleCache = new Map()
  function load(rel) {
    if (moduleCache.has(rel)) return moduleCache.get(rel).exports
    const source = rel in sourceOverrides ? sourceOverrides[rel] : read(rel)
    const mod = { exports: {} }
    moduleCache.set(rel, mod)
    const compiled = compileTs(source, rel)
    const localRequire = (id) => {
      if (id in stubs) return stubs[id]
      if (id.endsWith('.css')) return {}
      if (id.startsWith('@/')) {
        const base = id.slice(2)
        const resolved = fs.existsSync(path.join(ROOT, `${base}.ts`))
          ? `${base}.ts`
          : `${base}.tsx`
        return load(resolved)
      }
      throw new Error(`Unexpected import in harness: ${id}`)
    }
    vm.runInContext(`(function(module,exports,require){${compiled}\n})`, context, {
      filename: rel,
    })(mod, mod.exports, localRequire)
    return mod.exports
  }

  function mount(component, initialProps, { tracksIframe = false } = {}) {
    let cursor = 0
    const slots = []
    const pendingEffects = []
    let dirty = false
    let props = initialProps
    let tree = null
    let unmounted = false
    let renders = 0
    let ownsIframe = tracksIframe

    const same = (a, b) => a?.length === b?.length && a?.every((v, i) => Object.is(v, b[i]))

    const scope = {
      useState(initial) {
        const i = cursor++
        if (!slots[i]) {
          slots[i] = { value: typeof initial === 'function' ? initial() : initial }
        }
        return [
          slots[i].value,
          (update) => {
            if (unmounted) return
            const next = typeof update === 'function' ? update(slots[i].value) : update
            if (!Object.is(next, slots[i].value)) {
              slots[i].value = next
              dirty = true
            }
          },
        ]
      },
      useRef(initial) {
        const i = cursor++
        return (slots[i] ??= { current: initial })
      },
      memo(fn, deps) {
        const i = cursor++
        if (!slots[i] || !same(slots[i].deps, deps)) {
          slots[i] = { value: fn(), deps }
        }
        return slots[i].value
      },
      effect(fn, deps) {
        const i = cursor++
        const old = slots[i]
        if (!old || !same(old.deps, deps)) {
          const slot = { deps, cleanup: old?.cleanup }
          slots[i] = slot
          pendingEffects.push(() => {
            slot.cleanup?.()
            slot.cleanup = fn()
          })
        }
      },
    }

    function render(nextProps = props) {
      assert.ok(!unmounted, 'Cannot render unmounted component')
      props = nextProps
      if (typeof props?.slideCount === 'number' && props.slideCount > 0) {
        activeSlideCount = props.slideCount
      }
      let loops = 0
      do {
        dirty = false
        cursor = 0
        activeScope = scope
        tree = component(props)
        // Bind non-iframe refs (e.g. stageRef)
        let iframeNode = null
        for (const n of nodes(tree)) {
          if (n.type === 'iframe') {
            iframeNode = n
            continue
          }
          if (n.props?.ref && typeof n.props.ref === 'object' && !n.props.ref.current) {
            n.props.ref.current = {
              focus() {},
              requestFullscreen: async () => {
                fullscreenRequests += 1
                document.fullscreenElement = n.props.ref.current
                emitDocument('fullscreenchange', { type: 'fullscreenchange' })
              },
            }
          }
        }
        // React commits DOM & refs before passive effects; cross-origin iframe load fires afterwards
        // (unless SSR already finished loading the frame before hydration, in which case onLoad never fires).
        if (iframeNode) ownsIframe = true
        if (ownsIframe) {
          commitIframeNode(iframeNode)
        }
        while (pendingEffects.length) {
          pendingEffects.shift()()
        }
        if (ownsIframe) {
          flushPendingIframeLoad()
        }
        activeScope = null
        renders += 1
        assert.ok(++loops < 25, 'Render/effect loop detected')
      } while (dirty || pendingEffects.length)
      return tree
    }

    render()

    return {
      render,
      async settle() {
        for (let i = 0; i < 4; i += 1) {
          await new Promise((r) => setImmediate(r))
          if (dirty && !unmounted) render()
        }
      },
      unmount() {
        unmounted = true
        for (const s of slots) s?.cleanup?.()
      },
      get tree() {
        return tree
      },
      get props() {
        return props
      },
      get renders() {
        return renders
      },
      find(pred) {
        const found = nodes(tree).find(pred)
        assert.ok(found, 'Expected rendered node')
        return found
      },
      findMaybe(pred) {
        return nodes(tree).find(pred) || null
      },
    }
  }

  return {
    load,
    mount,
    window: windowObj,
    document,
    history,
    location,
    navigateHash,
    emitWindow,
    advanceTimers,
    fetchCalls,
    pushStateCalls,
    postedMessages,
    srcChanges,
    queuedFrameMessages,
    get timersCount() {
      let count = 0
      for (const t of timers.values()) {
        if (t.kind === 'viewer') count += 1
      }
      return count
    },
    get pendingFrameResponsesCount() {
      let count = 0
      for (const t of timers.values()) {
        if (t.kind === 'frame') count += 1
      }
      return count
    },
    get windowListenerCount() {
      return [...winListeners.values()].reduce((sum, s) => sum + s.size, 0)
    },
    get windowListenersByType() {
      return Object.fromEntries([...winListeners.entries()].map(([k, s]) => [k, s.size]))
    },
    get documentListenerCount() {
      return [...docListeners.values()].reduce((sum, s) => sum + s.size, 0)
    },
    get frameLoads() {
      return frameLoads
    },
    get iframe() {
      return currentIframe
    },
    get visibleSlide() {
      return currentIframe ? currentIframe.visibleSlide : null
    },
    get fullscreenRequests() {
      return fullscreenRequests
    },
    get fullscreenExits() {
      return fullscreenExits
    },
    setRevealReady(val) {
      isRevealReady = val
    },
    setAutoRespond(val) {
      respondAutomatically = val
    },
    completeIframeLoad() {
      assert.ok(currentIframe, 'No iframe mounted to complete load')
      currentIframe.loaded = true
      currentIframe.onLoad?.({ currentTarget: currentIframe, target: currentIframe })
    },
    setFrameReadyWithoutLoadEvent() {
      assert.ok(currentIframe, 'No iframe mounted')
      currentIframe.loaded = true
      isRevealReady = true
    },
    userMoveToSlide(index) {
      assert.ok(currentIframe, 'No iframe mounted')
      currentIframe.visibleSlide = index
    },
    flushQueuedFrameMessages() {
      while (queuedFrameMessages.length) {
        queuedFrameMessages.shift().respond()
      }
    },
    goToSlideMessages() {
      return postedMessages.filter((m) => m.payload?.action === 'goToSlide')
    },
    slideInfoMessages() {
      return postedMessages.filter((m) => m.payload?.action === 'getCurrentSlideInfo')
    },
  }
}

function makeViewerProps(overrides = {}) {
  return {
    title: 'Synthetic Q4 Deck',
    slug: 'demo-deck',
    layoutBaseUrl: 'https://layout.synthetic.invalid',
    snapshotPresentationId: 'snap-101-a',
    slideCount: 3,
    allowPdf: true,
    allowPptx: true,
    ownerName: 'Alex',
    qaEnabled: false,
    initialFaq: [
      {
        id: 'faq-slide-3',
        question: 'Where is the Q4 margin breakdown?',
        answer: 'Gross margin rose to 68% in Q4.',
        citations: [
          {
            kind: 'slide',
            label: 'Slide 3 — Q4 Margin Breakdown',
            slideNumber: 3,
            href: '/p/demo-deck#/2',
          },
          {
            kind: 'slide',
            label: 'Slide 1 — Executive Summary',
            slideNumber: 1,
            href: '/p/demo-deck#/0',
          },
          {
            kind: 'slide',
            label: 'Slide 2 — Pipeline Velocity',
            slideNumber: 2,
            href: '/p/demo-deck#/1',
          },
        ],
        provenanceLine: null,
        approvedBy: 'Alex',
        approvedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    ...overrides,
  }
}

// ===========================================================================
// 1. Red-first primary fixture: 3-slide deck at #/2, move away, click same
//    saved reference twice (even with qaEnabled=false / PUBLIC_QA_ENABLED OFF)
// ===========================================================================
await section('1. Red-first 3-slide fixture at #/2: move away, click same reference twice (1 load, fixed URL, goToSlide each click)', async () => {
  const h = createViewerHarness({
    env: {
      [FLAG]: 'true',
      NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED: 'false',
      PUBLIC_QA_ENABLED: 'false',
    },
    initialHash: '#/2',
  })

  const { PublishedViewer } = h.load(VIEWER_FILE)
  const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
  const v = h.mount(PublishedViewer, makeViewerProps({ qaEnabled: false }))
  await v.settle()

  // Open Q&A panel with saved synthetic references (even though qaEnabled is false!)
  const qaButton = v.find((n) => n.type === 'button' && n.props.title === 'Read answered questions')
  qaButton.props.onClick()
  v.render()
  const qaPanelNode = v.find((n) => n.type === PublishedQaPanel)
  const qaPanel = h.mount(PublishedQaPanel, qaPanelNode.props)
  await qaPanel.settle()
  const faqBtn = qaPanel.find((n) => n.type === 'button' && textOf(n).includes('Where is the Q4 margin breakdown?'))
  faqBtn.props.onClick()
  qaPanel.render()
  const citationsNode = qaPanel.find((n) => typeof n.type === 'function' && n.type.name === 'Citations')
  const expandedCitations = citationsNode.type(citationsNode.props)
  const slide3Btn = nodes(expandedCitations).find((n) => n.type === 'button' && textOf(n).includes('Slide 3'))
  const slide1Btn = nodes(expandedCitations).find((n) => n.type === 'button' && textOf(n).includes('Slide 1'))
  ok(slide3Btn && slide1Btn, 'saved synthetic FAQ citations render clickable Slide 3 and Slide 1 buttons')

  // Record full action transcript BEFORE asserting so Red-first logs every step cleanly
  const recordStep = (action) => ({
    action,
    frameLoads: h.frameLoads,
    srcChanges: h.srcChanges.length,
    iframeSrc: v.find((n) => n.type === 'iframe').props.src,
    parentHash: h.location.hash,
    visibleSlide: h.visibleSlide,
    goToSlideCount: h.goToSlideMessages().length,
    slideInfoCount: h.slideInfoMessages().length,
    pushStateCount: h.pushStateCalls.length,
  })

  const transcript = []
  const stepOpen = recordStep('open #/2')
  transcript.push(stepOpen)

  h.userMoveToSlide(0)
  const stepMoveAway1 = recordStep('move away to slide 1 (index 0)')
  transcript.push(stepMoveAway1)

  slide3Btn.props.onClick()
  v.render()
  const stepClick1 = recordStep('click Slide 3 (1st)')
  transcript.push(stepClick1)

  h.userMoveToSlide(1)
  const stepMoveAway2 = recordStep('move away to slide 2 (index 1)')
  transcript.push(stepMoveAway2)

  slide3Btn.props.onClick()
  v.render()
  const stepClick2 = recordStep('click Slide 3 (2nd)')
  transcript.push(stepClick2)

  console.log('  TRANSCRIPT (3-slide fixture @ #/2):', JSON.stringify(transcript))

  // Assert Step A: Initial open at #/2
  eq(
    stepOpen.iframeSrc,
    'https://layout.synthetic.invalid/p/snap-101-a?viewOnly=true',
    'iframe src must remain fixed per snapshot with no hash appended',
  )
  eq(stepOpen.frameLoads, 1, 'strictly 1 initial iframe load after open at #/2')
  ok(stepOpen.slideInfoCount >= 1, 'confirmed readiness via getCurrentSlideInfo after iframe load')
  eq(stepOpen.visibleSlide, 2, 'opening #/2 must land visible slide on index 2 (Slide 3)')
  eq(stepOpen.goToSlideCount, 1, 'exactly 1 goToSlide dispatched for initial #/2')
  eq(h.goToSlideMessages()[0].targetOrigin, 'https://layout.synthetic.invalid', 'goToSlide targets configured Layout origin')
  deepEq(h.goToSlideMessages()[0].payload.params, { index: 2 }, 'goToSlide payload uses params.index = 2')
  ok(typeof h.goToSlideMessages()[0].payload.requestId === 'string' && h.goToSlideMessages()[0].payload.requestId.length > 0, 'goToSlide includes non-empty requestId')
  eq(stepOpen.pushStateCount, 0, 'initial open at #/2 must not call history.pushState')
  eq(qaPanelNode.props.open, true, 'PublishedQaPanel opens for saved synthetic FAQ even when qaEnabled is false')

  // Assert Step B: Move away to slide 0
  eq(stepMoveAway1.visibleSlide, 0, 'user moved away to index 0 (Slide 1)')
  eq(stepMoveAway1.frameLoads, 1, 'moving away inside Reveal does not reload iframe')

  // Assert Step C: 1st click on Slide 3 (hash already #/2)
  eq(stepClick1.frameLoads, 1, '1st click on Slide 3 must NOT reload iframe')
  eq(stepClick1.iframeSrc, 'https://layout.synthetic.invalid/p/snap-101-a?viewOnly=true', 'iframe src unchanged on 1st click')
  eq(stepClick1.visibleSlide, 2, '1st click on Slide 3 must move visible slide to index 2 (Slide 3)')
  eq(stepClick1.goToSlideCount, 2, '1st click dispatches goToSlide once even when hash is already #/2')
  eq(stepClick1.pushStateCount, 0, 'pushState NOT called when hash is already #/2')

  // Assert Step D & E: Move away to slide 1, then 2nd click on SAME Slide 3 reference
  eq(stepMoveAway2.visibleSlide, 1, 'user moved away to index 1 (Slide 2)')
  eq(stepClick2.frameLoads, 1, '2nd click on same Slide 3 reference must NOT reload iframe')
  eq(stepClick2.iframeSrc, 'https://layout.synthetic.invalid/p/snap-101-a?viewOnly=true', 'iframe src unchanged on 2nd click')
  eq(stepClick2.visibleSlide, 2, '2nd click on same Slide 3 reference must move visible slide back to index 2 (Slide 3)')
  eq(stepClick2.goToSlideCount, 3, '2nd click on same hash dispatches goToSlide once more')
  eq(stepClick2.pushStateCount, 0, 'pushState STILL not called when hash stays #/2')
  const reqIds = new Set(h.goToSlideMessages().map((m) => m.payload.requestId))
  eq(reqIds.size, 3, 'every goToSlide command uses a unique new requestId')

  // Step F: Click Slide 1 (hash changes #/2 -> #/0) -> pushState called ONCE, then click Slide 1 again -> pushState NOT called again
  slide1Btn.props.onClick()
  v.render()
  eq(h.visibleSlide, 0, 'clicking Slide 1 moves visible slide to index 0')
  eq(h.location.hash, '#/0', 'parent hash updated to #/0 via pushState')
  eq(h.pushStateCalls.length, 1, 'pushState called once when hash changed from #/2 to #/0')
  eq(h.goToSlideMessages().length, 4, 'goToSlide dispatched once for Slide 1')
  slide1Btn.props.onClick()
  v.render()
  eq(h.pushStateCalls.length, 1, 'clicking Slide 1 again does NOT call pushState when hash is already #/0')
  eq(h.goToSlideMessages().length, 5, 'clicking Slide 1 again still dispatches goToSlide once')
  eq(h.frameLoads, 1, 'strictly 1 iframe load across entire session')
  eq(h.srcChanges.length, 1, 'zero iframe src mutations after initial mount')

  qaPanel.unmount()
  v.unmount()
  eq(h.windowListenerCount, 0, 'all window listeners cleaned up on unmount')
  eq(h.timersCount, 0, 'zero dangling timers after unmount')
})

// ===========================================================================
// 2. Browser Back / Forward via hashchange (no reload, no extra pushState)
// ===========================================================================
await section('2. Browser Back & Forward (hashchange) navigates via goToSlide without reloading iframe or calling pushState', async () => {
  const h = createViewerHarness({
    env: { [FLAG]: 'true' },
    initialHash: '#/0',
  })
  const { PublishedViewer } = h.load(VIEWER_FILE)
  const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
  const v = h.mount(PublishedViewer, makeViewerProps())
  await v.settle()
  eq(h.visibleSlide, 0, 'initial #/0 lands on slide 0')
  eq(h.frameLoads, 1, '1 initial iframe load')

  const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
  onCiteSlide(3) // pushState #/2
  onCiteSlide(2) // pushState #/1
  eq(h.location.hash, '#/1', 'parent hash is #/1')
  eq(h.visibleSlide, 1, 'visible slide is 1')
  eq(h.pushStateCalls.length, 2, '2 pushState calls for #/0 -> #/2 -> #/1')
  const countBeforeBack = h.goToSlideMessages().length

  // Browser Back -> #/2
  h.history.back()
  eq(h.location.hash, '#/2', 'Back restored hash to #/2')
  eq(h.visibleSlide, 2, 'Back moved iframe to index 2 via goToSlide')
  eq(h.goToSlideMessages().length, countBeforeBack + 1, 'Back dispatched exactly 1 goToSlide')
  eq(h.pushStateCalls.length, 2, 'Back must not call pushState')
  eq(h.frameLoads, 1, 'Back must not reload iframe')

  // Browser Back -> #/0
  h.history.back()
  eq(h.location.hash, '#/0', '2nd Back restored hash to #/0')
  eq(h.visibleSlide, 0, '2nd Back moved iframe to index 0 via goToSlide')
  eq(h.goToSlideMessages().length, countBeforeBack + 2, '2nd Back dispatched exactly 1 goToSlide')

  // Browser Forward -> #/2
  h.history.forward()
  eq(h.location.hash, '#/2', 'Forward moved hash to #/2')
  eq(h.visibleSlide, 2, 'Forward moved iframe to index 2 via goToSlide')
  eq(h.goToSlideMessages().length, countBeforeBack + 3, 'Forward dispatched exactly 1 goToSlide')
  eq(h.frameLoads, 1, 'strictly 1 iframe load after Back/Forward')

  v.unmount()
  eq(h.windowListenerCount, 0, 'listeners removed on unmount')
})

// ===========================================================================
// 3. Slow frame load & pending target lifecycle (queue, replace, clear, retry, unmount)
// ===========================================================================
await section('3. Slow frame load: queues latest valid target, replaces on newer click, retries readiness, clears on invalid/empty hash or unmount', async () => {
  // 3a: Initial #/2 before load, newer click replaces target -> only latest target flushed once ready
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    eq(h.goToSlideMessages().length, 0, 'no goToSlide before iframe load')
    eq(h.visibleSlide, 0, 'iframe still at default slide 0 before load')

    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(2) // replaces pending target 2 -> 1
    eq(h.location.hash, '#/1', 'parent hash updated to #/1 while frame is still loading')
    eq(h.goToSlideMessages().length, 0, 'still zero goToSlide before iframe load')

    h.completeIframeLoad()
    ok(h.slideInfoMessages().length >= 1, 'getCurrentSlideInfo sent to confirm readiness')
    eq(h.goToSlideMessages().length, 1, 'flushes strictly 1 goToSlide (latest target only)')
    deepEq(h.goToSlideMessages()[0].payload.params, { index: 1 }, 'flushed target is replaced index 1, not stale index 2')
    eq(h.visibleSlide, 1, 'visible slide landed on replaced target index 1')
    eq(h.frameLoads, 1, 'strictly 1 iframe load')
    v.unmount()
  }

  // 3b: Slow Reveal initialization AFTER onLoad (first getCurrentSlideInfo fails, retry succeeds)
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    h.completeIframeLoad()
    const probesAfterLoad = h.slideInfoMessages().length
    ok(probesAfterLoad >= 1, 'getCurrentSlideInfo probe sent on load')
    eq(h.goToSlideMessages().length, 0, 'must NOT send goToSlide while getCurrentSlideInfo reports not ready')
    eq(h.visibleSlide, 0, 'still on slide 0 before Reveal readiness confirmed')

    // Reveal finishes initializing before next retry tick
    h.setRevealReady(true)
    h.advanceTimers(500)
    ok(h.slideInfoMessages().length > probesAfterLoad, 'readiness probe retried after initial failure')
    eq(h.goToSlideMessages().length, 1, 'pending target flushed once Reveal confirmed ready')
    deepEq(h.goToSlideMessages()[0].payload.params, { index: 2 }, 'flushed index 2 after Reveal became ready')
    eq(h.visibleSlide, 2, 'visible slide moved to index 2')
    eq(h.timersCount, 0, 'retry timer cleared once ready')
    v.unmount()
  }

  // 3c: Invalid or empty hashchange before load CLEARS pending target
  for (const badHash of ['', '#', '#/', '#/99', '#/bogus', '#/1/0', '#/-1']) {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    h.navigateHash(badHash)
    h.completeIframeLoad()
    ok(h.slideInfoMessages().length >= 1, `readiness checked on load after hashchange(${JSON.stringify(badHash)})`)
    eq(h.goToSlideMessages().length, 0, `pending target cleared by invalid/empty hash ${JSON.stringify(badHash)}`)
    eq(h.visibleSlide, 0, `visible slide untouched after cleared hash ${JSON.stringify(badHash)}`)
    v.unmount()
  }

  // 3d: Unmount before load/readiness clears pending target, timers, and listeners
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()
    h.completeIframeLoad()
    const probeReqId = h.slideInfoMessages().at(-1).payload.requestId
    const oldWin = h.iframe.contentWindow

    v.unmount()
    eq(h.windowListenerCount, 0, 'all window listeners removed on unmount')
    eq(h.timersCount, 0, 'readiness retry timer cancelled on unmount')

    // Late ready reply after unmount must do nothing
    h.emitWindow('message', {
      origin: 'https://layout.synthetic.invalid',
      source: oldWin,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: probeReqId, data: { index: 0, total: 3 } },
    })
    eq(h.goToSlideMessages().length, 0, 'unmounted viewer never dispatches goToSlide on late reply')
  }
})

// ===========================================================================
// 4. Strict hash parsing & 1-based inline citation range/safe-integer validation
// ===========================================================================
await section('4. Hash parsing (^#/(\\d+)$ in 0..slideCount-1, safe ints) and 1-based inline citation validation', async () => {
  const h = createViewerHarness({
    env: { [FLAG]: 'true' },
    initialHash: '#/1',
  })
  const { PublishedViewer } = h.load(VIEWER_FILE)
  const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
  const v = h.mount(PublishedViewer, makeViewerProps({ slideCount: 3 }))
  await v.settle()
  eq(h.visibleSlide, 1, 'valid initial #/1 lands on index 1')

  const invalidHashes = [
    '',
    '#',
    '#/',
    '#/3',
    '#/999',
    '#/-1',
    '#/+1',
    '#/1.5',
    '#/1e0',
    '#/0x1',
    '#/1/0',
    '#/1?foo=1',
    '#/1#frag',
    '#/ 1',
    ' #/1',
    '#/1 ',
    '#/abc',
    '#2',
    '#/9007199254740992',
    '#/99999999999999999999999',
  ]

  const beforeInvalidHashes = h.goToSlideMessages().length
  for (const bad of invalidHashes) {
    h.navigateHash(bad)
    eq(h.goToSlideMessages().length, beforeInvalidHashes, `invalid hash ${JSON.stringify(bad)} must dispatch 0 goToSlide`)
    eq(h.visibleSlide, 1, `invalid hash ${JSON.stringify(bad)} leaves current slide untouched`)
  }

  // Valid boundary hashes 0 and slideCount-1 (2)
  h.navigateHash('#/0')
  eq(h.visibleSlide, 0, 'valid boundary #/0 navigates to index 0')
  h.navigateHash('#/2')
  eq(h.visibleSlide, 2, 'valid boundary #/2 navigates to index 2')

  // Inline 1-based citations: reject 0, negative, > slideCount, non-integer, NaN, Infinity, unsafe integer
  const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
  const beforeInvalidInline = h.goToSlideMessages().length
  const pushBeforeInvalidInline = h.pushStateCalls.length
  const hashBeforeInvalidInline = h.location.hash

  for (const badNum of [0, -1, -99, 4, 100, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    onCiteSlide(badNum)
    eq(h.goToSlideMessages().length, beforeInvalidInline, `out-of-range/invalid inline citation ${String(badNum)} rejected (0 goToSlide)`)
    eq(h.pushStateCalls.length, pushBeforeInvalidInline, `out-of-range/invalid inline citation ${String(badNum)} does not pushState`)
    eq(h.location.hash, hashBeforeInvalidInline, `out-of-range/invalid inline citation ${String(badNum)} leaves hash untouched`)
    eq(h.visibleSlide, 2, `out-of-range/invalid inline citation ${String(badNum)} leaves current slide untouched`)
  }

  // Valid 1-based inline citations: 1 -> 0, 2 -> 1, 3 -> 2
  onCiteSlide(1)
  eq(h.visibleSlide, 0, 'inline citation 1 converts once to index 0')
  eq(h.location.hash, '#/0', 'inline citation 1 writes #/0')
  onCiteSlide(3)
  eq(h.visibleSlide, 2, 'inline citation 3 converts once to index 2')
  eq(h.location.hash, '#/2', 'inline citation 3 writes #/2')

  v.unmount()

  // slideCount = 0 rejects all hashes and inline citations
  const hZero = createViewerHarness({ env: { [FLAG]: 'true' }, initialHash: '#/0', slideCountForIframe: 1 })
  const vZero = hZero.mount(hZero.load(VIEWER_FILE).PublishedViewer, makeViewerProps({ slideCount: 0 }))
  await vZero.settle()
  eq(hZero.goToSlideMessages().length, 0, 'slideCount=0 rejects initial #/0')
  vZero.find((n) => n.type === hZero.load(QA_PANEL_FILE).PublishedQaPanel).props.onCiteSlide(1)
  eq(hZero.goToSlideMessages().length, 0, 'slideCount=0 rejects inline citation 1')
  vZero.unmount()
})

// ===========================================================================
// 5. Swapped snapshot, slug, and origin (narrationOwner retires stale work)
// ===========================================================================
await section('5. Swapped snapshot/slug/origin: narrationOwner retires in-flight probes/targets and enforces 1 load per snapshot', async () => {
  // 5a: Swapped snapshotPresentationId retires pending target, in-flight probe, and stale onCiteSlide
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      autoRespond: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ snapshotPresentationId: 'snap-A' }))
    await v.settle()

    const staleCiteA = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    h.completeIframeLoad() // fires getCurrentSlideInfo for snap-A (queued, not replied yet)
    const snapAWindow = h.iframe.contentWindow
    const snapAProbeReqId = h.slideInfoMessages().at(-1).payload.requestId
    eq(h.frameLoads, 1, '1 load for snap-A')

    // Swap to snap-B BEFORE snap-A replies!
    v.render(makeViewerProps({ snapshotPresentationId: 'snap-B' }))
    eq(h.frameLoads, 2, 'exactly 1 initial load for snap-B (total 2 for 2 snapshots)')

    // Late reply from snap-A's old window must be ignored
    h.emitWindow('message', {
      origin: 'https://layout.synthetic.invalid',
      source: snapAWindow,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: snapAProbeReqId, data: { index: 0, total: 3 } },
    })
    eq(h.goToSlideMessages().length, 0, 'late ready reply from retired snap-A must not dispatch goToSlide')

    // Stale citation callback from snap-A must be rejected
    staleCiteA(3)
    eq(h.goToSlideMessages().length, 0, 'stale onCiteSlide from snap-A rejected after swap')

    // Now snap-B loads and responds ready -> snap-A pending target MUST have been cleared!
    h.setAutoRespond(true)
    h.completeIframeLoad()
    eq(h.goToSlideMessages().length, 0, 'pending target from snap-A cleared on snapshot swap (zero stale goToSlide on snap-B)')
    eq(h.visibleSlide, 0, 'snap-B stays on slide 0 after swap')

    // Fresh citation click on snap-B works cleanly and targets snap-B window
    const freshCiteB = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    freshCiteB(2)
    eq(h.goToSlideMessages().length, 1, 'fresh click on snap-B dispatches goToSlide once')
    eq(h.goToSlideMessages()[0].windowId, h.iframe.windowId, 'goToSlide targets active snap-B contentWindow')
    eq(h.visibleSlide, 1, 'snap-B navigated to index 1')
    eq(h.frameLoads, 2, 'clicking citation on snap-B did not reload iframe (still 1 load per snapshot)')
    v.unmount()
  }

  // 5b: Origin change (layoutBaseUrl change) & path-prefix origin extraction
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      autoRespond: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(
      PublishedViewer,
      makeViewerProps({ layoutBaseUrl: 'https://layout-old.synthetic.invalid/prefix-a' }),
    )
    await v.settle()
    h.completeIframeLoad()
    eq(
      h.slideInfoMessages().at(-1).targetOrigin,
      'https://layout-old.synthetic.invalid',
      'configured Layout origin strips path prefix for postMessage targetOrigin',
    )
    const oldWin = h.iframe.contentWindow
    const oldReqId = h.slideInfoMessages().at(-1).payload.requestId

    // Change configured Layout origin
    v.render(makeViewerProps({ layoutBaseUrl: 'https://layout-new.synthetic.invalid/prefix-b' }))
    h.emitWindow('message', {
      origin: 'https://layout-old.synthetic.invalid',
      source: oldWin,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: oldReqId, data: { index: 0, total: 3 } },
    })
    eq(h.goToSlideMessages().length, 0, 'retired origin reply ignored after origin swap')

    h.setAutoRespond(true)
    h.completeIframeLoad()
    const freshCite = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    freshCite(3)
    eq(h.goToSlideMessages().length, 1, 'goToSlide sent after origin swap')
    eq(
      h.goToSlideMessages()[0].targetOrigin,
      'https://layout-new.synthetic.invalid',
      'goToSlide targets new configured Layout origin (without path prefix)',
    )
    eq(h.visibleSlide, 2, 'visible slide moved to index 2 on new origin')
    v.unmount()
  }

  // 5c: Slug change retires pending target & stale citation handler
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ slug: 'slug-one' }))
    await v.settle()
    const staleCite = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide

    v.render(makeViewerProps({ slug: 'slug-two' }))
    staleCite(3)
    h.completeIframeLoad()
    eq(h.goToSlideMessages().length, 0, 'slug change retired pending target and stale citation callback')
    v.unmount()
  }
})

// ===========================================================================
// 6. Strict reply matching: wrong origin, wrong contentWindow, wrong/late requestId
// ===========================================================================
await section('6. Reply validation: ignores wrong-origin, wrong-window, wrong-action, missing/wrong/late requestId replies', async () => {
  const h = createViewerHarness({
    env: { [FLAG]: 'true' },
    initialHash: '#/2',
    autoLoad: false,
    autoRespond: false,
  })
  const { PublishedViewer } = h.load(VIEWER_FILE)
  const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
  const v = h.mount(PublishedViewer, makeViewerProps())
  await v.settle()

  h.completeIframeLoad()
  const probesOnLoad = h.slideInfoMessages().length
  ok(probesOnLoad >= 1, 'readiness probe posted')
  const probeReqId = h.slideInfoMessages().at(-1).payload.requestId
  const activeWin = h.iframe.contentWindow
  const rogueWin = { __windowId: 9999, postMessage() {} }

  // 1. Wrong origin (right window, right requestId)
  h.emitWindow('message', {
    origin: 'https://evil.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'getCurrentSlideInfo', requestId: probeReqId, data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 0, 'wrong-origin reply MUST NOT mark frame ready or flush pending target')

  // 2. Wrong contentWindow (right origin, right requestId)
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: rogueWin,
    data: { success: true, action: 'getCurrentSlideInfo', requestId: probeReqId, data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 0, 'wrong-window reply MUST NOT mark frame ready or flush pending target')

  // 3. Wrong requestId (right origin, right window)
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'getCurrentSlideInfo', requestId: 'forged-req-id', data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 0, 'wrong-requestId reply MUST NOT mark frame ready')

  // 4. Missing requestId
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'getCurrentSlideInfo', data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 0, 'reply without requestId MUST be ignored')

  // 5. Wrong action with matching requestId
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'goToSlide', requestId: probeReqId, data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 0, 'wrong-action reply MUST be ignored')

  // 6. Advance timer so retry issues a NEW requestId; late reply for OLD probeReqId MUST be ignored
  h.advanceTimers(500)
  ok(h.slideInfoMessages().length > probesOnLoad, 'retry sent a new getCurrentSlideInfo probe')
  const latestProbeReqId = h.slideInfoMessages()[h.slideInfoMessages().length - 1].payload.requestId
  ok(latestProbeReqId !== probeReqId, 'retry probe uses a distinct new requestId')

  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'getCurrentSlideInfo', requestId: probeReqId, data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 0, 'late reply for superseded getCurrentSlideInfo requestId MUST be ignored')

  // 7. Genuine reply matching current window, configured origin, AND latest requestId unlocks navigation!
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'getCurrentSlideInfo', requestId: latestProbeReqId, data: { index: 0, total: 3 } },
  })
  eq(h.goToSlideMessages().length, 1, 'genuine ready reply flushes pending target once')
  deepEq(h.goToSlideMessages()[0].payload.params, { index: 2 }, 'flushed index 2')

  // 8. Late / wrong-origin / wrong-window goToSlide replies are ignored cleanly
  const firstNavReqId = h.goToSlideMessages()[0].payload.requestId
  const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
  onCiteSlide(2) // supersedes firstNavReqId with secondNavReqId
  eq(h.goToSlideMessages().length, 2, '2nd navigation dispatched')
  const secondNavReqId = h.goToSlideMessages()[1].payload.requestId
  ok(secondNavReqId !== firstNavReqId, 'distinct requestId for 2nd goToSlide')

  h.emitWindow('message', {
    origin: 'https://evil.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'goToSlide', requestId: secondNavReqId, slideIndex: 1 },
  })
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: rogueWin,
    data: { success: true, action: 'goToSlide', requestId: secondNavReqId, slideIndex: 1 },
  })
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'goToSlide', requestId: firstNavReqId, slideIndex: 2 },
  })
  // Finally deliver genuine reply for secondNavReqId
  h.emitWindow('message', {
    origin: 'https://layout.synthetic.invalid',
    source: activeWin,
    data: { success: true, action: 'goToSlide', requestId: secondNavReqId, slideIndex: 1 },
  })
  eq(h.frameLoads, 1, 'still strictly 1 iframe load')
  v.unmount()
})

// ===========================================================================
// 7. End-to-end saved synthetic references (real qa-citations projection) with
//    PUBLIC_QA_ENABLED OFF + fullscreen / downloads / 081 untouched
// ===========================================================================
await section('7. Saved synthetic references via real qa-citations with PUBLIC_QA_ENABLED OFF; fullscreen, downloads, and 081 untouched', async () => {
  const h = createViewerHarness({
    env: {
      [FLAG]: 'true',
      PUBLIC_QA_ENABLED: 'false',
      NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED: 'false',
    },
    initialHash: '',
  })
  const { serializeFaqForViewer } = h.load(QA_SERIALIZE_FILE)
  const projectedFaq = [
    serializeFaqForViewer(
      {
        id: 'saved-faq-1',
        question: 'What is the Q4 runway?',
        answer: 'Runway extends 24 months on slide 3.',
        citations: [
          { source_kind: 'deck', source_label: 'Slide 3 — Runway & Cash', slide_number: 3 },
          { source_kind: 'document', source_label: 'secret-internal.pdf', source_ref: 'doc-secret' },
        ],
        approvedByName: 'Alex',
        approvedAt: new Date('2026-01-01T00:00:00Z'),
      },
      { slug: 'demo-deck', citeWebSources: false, ownerName: 'Alex' },
    ),
  ]

  eq(projectedFaq[0].citations.length, 1, 'real qa-citations keeps T1 slide citation and hides T3 private doc')
  eq(projectedFaq[0].citations[0].href, '/p/demo-deck#/2', 'real qa-citations emits 0-based #/2 href')
  eq(projectedFaq[0].citations[0].slideNumber, 3, 'real qa-citations keeps 1-based slideNumber 3')

  const { PublishedViewer } = h.load(VIEWER_FILE)
  const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
  const v = h.mount(PublishedViewer, makeViewerProps({ qaEnabled: false, initialFaq: projectedFaq }))
  await v.settle()

  // Downloads untouched
  const dlHrefs = nodes(v.tree).filter((n) => n.type === 'a').map((n) => n.props.href)
  ok(dlHrefs.includes('/api/publish/demo-deck/download/pdf'), 'PDF download route preserved')
  ok(dlHrefs.includes('/api/publish/demo-deck/download/pptx'), 'PPTX download route preserved')

  // Open Q&A (read-only mode since qaEnabled=false), click saved synthetic reference
  v.find((n) => n.type === 'button' && n.props.title === 'Read answered questions').props.onClick()
  v.render()
  const panelNode = v.find((n) => n.type === PublishedQaPanel)
  const panel = h.mount(PublishedQaPanel, panelNode.props)
  await panel.settle()
  ok(textOf(panel.tree).includes('turned off new questions'), 'Q&A closed footer shown when qaEnabled is false')
  panel.find((n) => n.type === 'button' && textOf(n).includes('What is the Q4 runway?')).props.onClick()
  panel.render()
  const cit = panel.find((n) => typeof n.type === 'function' && n.type.name === 'Citations')
  const slideBtn = nodes(cit.type(cit.props)).find((n) => n.type === 'button' && textOf(n).includes('Slide 3'))
  slideBtn.props.onClick()
  v.render()

  eq(h.visibleSlide, 2, 'saved synthetic reference jumps to slide 3 (index 2) with PUBLIC_QA_ENABLED OFF')
  eq(h.location.hash, '#/2', 'parent hash updated to #/2')
  eq(h.frameLoads, 1, 'strictly 1 iframe load')

  // Fullscreen untouched: entering fullscreen hides Q&A panel, exiting restores it
  v.find((n) => n.type === 'button' && n.props.title === 'Present fullscreen').props.onClick()
  await v.settle()
  v.render()
  eq(h.fullscreenRequests, 1, 'fullscreen request works untouched')
  eq(v.findMaybe((n) => n.type === PublishedQaPanel), null, 'Q&A hidden in fullscreen')
  v.find((n) => n.type === 'button' && n.props.title === 'Exit fullscreen').props.onClick()
  await v.settle()
  v.render()
  eq(h.fullscreenExits, 1, 'fullscreen exit works untouched')
  ok(v.findMaybe((n) => n.type === PublishedQaPanel) !== null, 'Q&A restored after fullscreen exit')

  panel.unmount()
  v.unmount()
})

// ===========================================================================
// 8. Strict literal === "true" switch & scope hygiene
// ===========================================================================
await section('8. Strict literal === "true" switch & scope hygiene (published-viewer.tsx only)', async () => {
  const viewerSrc = read(VIEWER_FILE)
  match(
    viewerSrc,
    /process\.env\.NEXT_PUBLIC_STUDIO_CITATION_NAV_ENABLED === ['"]true['"]/,
    'components/published-viewer.tsx reads NEXT_PUBLIC_STUDIO_CITATION_NAV_ENABLED with strict literal === "true"',
  )
  match(
    viewerSrc,
    /process\.env\.NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED === ['"]true['"]/,
    'Piece 081 switch in components/published-viewer.tsx stays intact',
  )

  if (HAVE_BASE) {
    // Piece 101 standalone files + authorized Build 7 Batch 1a join companions (114, 088, join-pv-1a).
    const allowedFiles = new Set([
      VIEWER_FILE,
      'scripts/test-order-citation-101.mjs',
      // Piece 114 (c1432d27)
      'components/element-format-panel/slide-format-panel.tsx',
      'components/onboarding-modal.tsx',
      'components/published-presenter.tsx',
      'components/slide-thumbnail-strip.tsx',
      'components/studio-sections-v2/frame/primitives.tsx',
      'components/studio-thumbnails.css',
      'scripts/test-order-dialog-focus-114.mjs',
      // Piece 088 (9814f110)
      'app/api/narration/manifest/route.ts',
      'app/api/narration/render/route.ts',
      'app/api/narration/segment/[segmentId]/route.ts',
      'app/api/narration/voice/route.ts',
      'app/api/narration/voice/sample/[voiceId]/route.ts',
      'app/api/publish/[slug]/route.ts',
      'app/api/publish/route.ts',
      'components/narration-voice-picker.tsx',
      'components/publish-dialog.tsx',
      'components/publish-p2.tsx',
      'components/publish-session-controls.tsx',
      'components/publish-wizard.tsx',
      'components/settings/profile-companions-section.tsx',
      'components/slide-script-preview.tsx',
      'components/studio-sections-v2/intelligence/intelligence-v2.tsx',
      'scripts/test-order-silent-publish-088.mjs',
      // Batch 1a coexistence proof & test-only 081/052 historical comparison updates
      'scripts/test-join-pv-1a.mjs',
      'scripts/studio-088-silent-publish-strip.mjs',
      'scripts/test-order-private-stock-081.mjs',
      'scripts/test-order-frozen-link-052.mjs',
    ])
    const scopeEnd = (() => {
      try {
        git(['cat-file', '-e', '02181ca9^{commit}'])
        return '02181ca9'
      } catch {
        return 'HEAD'
      }
    })()
    const changed = git(['diff', '--name-only', `${BASE_COMMIT}..${scopeEnd}`])
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    for (const file of changed) {
      ok(allowedFiles.has(file), `changed file strictly within Batch 1a (101+114+088) scope: ${file}`)
    }
  }
})

// ===========================================================================
// 9. CA2-2427 OFF parity vs exact base b842a39f (all 11 OFF values, 081 OFF)
// ===========================================================================
await section('9. CA2-2427 OFF parity vs exact base b842a39f (all 11 OFF values, UAT-ON Studio flags, 081 OFF)', async () => {
  if (HAVE_BASE) {
    const baseViewerSrc = baseSource(VIEWER_FILE)
    ok(typeof baseViewerSrc === 'string' && baseViewerSrc.length > 0, 'loaded exact base b842a39f published-viewer.tsx')

    // Compare OFF behavior across all 11 OFF switch values (and both companion flag states, keeping 081 OFF)
    for (const flagVal of OFF_FLAG_VALUES) {
      for (const unknownCompanionFlags of [false, true]) {
        const env = {
          ...UAT_BASE_ENV,
          NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED: undefined,
          NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED: unknownCompanionFlags ? 'true' : undefined,
          NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: unknownCompanionFlags ? 'true' : undefined,
        }
        if (flagVal !== undefined) env[FLAG] = flagVal

        const runOff = async (sourceOverrides) => {
          const h = createViewerHarness({ env, initialHash: '#/2', sourceOverrides })
          const { PublishedViewer } = h.load(VIEWER_FILE)
          const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
          const props = makeViewerProps({ qaEnabled: true })
          const v = h.mount(PublishedViewer, props)
          await v.settle()

          const initialIframe = v.find((n) => n.type === 'iframe')
          const initialSnapshot = {
            src: initialIframe.props.src,
            hasRef: Boolean(initialIframe.props.ref),
            hasOnLoad: Boolean(initialIframe.props.onLoad),
            windowListenerCount: h.windowListenerCount,
            documentListenerCount: h.documentListenerCount,
            timersCount: h.timersCount,
            postedCount: h.postedMessages.length,
            pushStateCount: h.pushStateCalls.length,
            visibleSlide: h.visibleSlide,
            frameLoads: h.frameLoads,
          }

          // Trigger hashchange -> must be a complete no-op when OFF
          h.navigateHash('#/1')
          const afterHashChange = {
            src: v.find((n) => n.type === 'iframe').props.src,
            postedCount: h.postedMessages.length,
            pushStateCount: h.pushStateCalls.length,
          }

          // Trigger citation click -> exact original hash-on-iframe behavior!
          const qaOrHelper = v.find(
            (n) => n.type === PublishedQaPanel || n.type?.displayName === 'CompanionQaHelper',
          )
          qaOrHelper.props.onCiteSlide(3)
          v.render()
          const afterClick1 = {
            src: v.find((n) => n.type === 'iframe').props.src,
            postedCount: h.postedMessages.length,
            pushStateCount: h.pushStateCalls.length,
            visibleSlide: h.visibleSlide,
          }

          // Move away & click same citation again -> exact original OFF parity (no postMessage, src unchanged)
          h.userMoveToSlide(0)
          qaOrHelper.props.onCiteSlide(3)
          v.render()
          const afterClick2 = {
            src: v.find((n) => n.type === 'iframe').props.src,
            postedCount: h.postedMessages.length,
            pushStateCount: h.pushStateCalls.length,
            visibleSlide: h.visibleSlide,
          }

          // Static HTML parity via renderToStaticMarkup
          const staticHtml = renderToStaticMarkup(React.createElement(PublishedViewer, props))

          v.unmount()
          return {
            initialSnapshot,
            afterHashChange,
            afterClick1,
            afterClick2,
            staticHtml,
            listenersAfterUnmount: h.windowListenerCount + h.documentListenerCount,
          }
        }

        const headOut = await runOff({})
        const baseOut = await runOff({ [VIEWER_FILE]: baseViewerSrc })

        const label = `OFF=${JSON.stringify(flagVal)}, companionUnknown=${unknownCompanionFlags}`
        deepEq(headOut, baseOut, `CA2-2427 OFF parity vs b842a39f (${label})`)
        eq(headOut.initialSnapshot.windowListenerCount, 0, `OFF has 0 window listeners (${label})`)
        eq(headOut.initialSnapshot.timersCount, 0, `OFF has 0 timers (${label})`)
        eq(headOut.afterClick1.postedCount, 0, `OFF sends 0 postMessages (${label})`)
        eq(headOut.afterClick1.pushStateCount, 0, `OFF calls 0 pushStates (${label})`)
        eq(
          headOut.afterClick1.src,
          'https://layout.synthetic.invalid/p/snap-101-a?viewOnly=true#/2',
          `OFF keeps original hash-on-iframe src (${label})`,
        )
      }
    }
  }
})

// ===========================================================================
// 10. CA2-2513 §B: SSR frame ready before mounting (no onLoad reaches React),
//     with and without #/2, click & hashchange after it, slow frames, and
//     zero asks after leaving the page
// ===========================================================================
await section('10. CA2-2513 §B: SSR frame ready before mount (with & without #/2, click & hashchange after, no onLoad)', async () => {
  // 10a. Exact CHIEF measured scenario: SSR frame already ready before mount, WITH #/2, no onLoad reaches page.
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    // Wait 9 seconds (exact CHIEF measurement window)
    h.advanceTimers(9000)
    const after9s = {
      questions: h.slideInfoMessages().length,
      moves: h.goToSlideMessages().length,
      visibleSlide: h.visibleSlide,
      frameLoads: h.frameLoads,
      timersCount: h.timersCount,
    }

    // Move away (if already moved) and click Slide 3
    h.userMoveToSlide(0)
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(3)
    const afterClickSlide3 = {
      questions: h.slideInfoMessages().length,
      moves: h.goToSlideMessages().length,
      visibleSlide: h.visibleSlide,
      frameLoads: h.frameLoads,
    }

    console.log(
      '  CA2-2513 SSR #/2 MEASUREMENT:',
      JSON.stringify({ after9s, afterClickSlide3 }),
    )

    eq(after9s.questions, 1, 'SSR pre-loaded #/2 asks once after listeners are in place (no runaway polling over 9s)')
    eq(after9s.moves, 1, 'SSR pre-loaded #/2 moves once to Slide 3 without waiting for onLoad')
    eq(after9s.visibleSlide, 2, 'SSR pre-loaded #/2 lands on index 2 (Slide 3)')
    eq(after9s.frameLoads, 1, 'SSR pre-loaded #/2 keeps strictly 1 frame load')
    eq(after9s.timersCount, 0, 'SSR pre-loaded #/2 leaves 0 dangling timers')
    eq(h.pushStateCalls.length, 0, 'initial #/2 does not call pushState')

    eq(afterClickSlide3.questions, 1, 'click after ready does not re-probe')
    eq(afterClickSlide3.moves, 2, 'click on Slide 3 produces strictly 1 move (total 2)')
    eq(afterClickSlide3.visibleSlide, 2, 'click on Slide 3 lands on index 2')
    eq(afterClickSlide3.frameLoads, 1, 'click does not reload iframe (still 1 frame load)')

    // Second click after moving away again -> still 1 move per click, 1 frame load
    h.userMoveToSlide(1)
    onCiteSlide(3)
    eq(h.goToSlideMessages().length, 3, '2nd click on Slide 3 produces strictly 1 move (total 3)')
    eq(h.visibleSlide, 2, '2nd click on Slide 3 lands on index 2')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    v.unmount()
    h.advanceTimers(9000)
    h.navigateHash('#/0')
    eq(h.slideInfoMessages().length, 1, 'nothing asked after leaving the page (10a)')
    eq(h.goToSlideMessages().length, 3, 'no moves after leaving the page (10a)')
    eq(h.windowListenerCount, 0, '0 window listeners after leaving the page (10a)')
    eq(h.timersCount, 0, '0 timers after leaving the page (10a)')
  }

  // 10b. SSR frame ready before mount, WITHOUT #/2 -> 0 questions on mount, then click asks & moves (1 move/click, 1 load)
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '',
      ssrLoadedBeforeMount: true,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()
    h.advanceTimers(3000)

    eq(h.slideInfoMessages().length, 0, 'SSR pre-loaded without #/2 asks 0 questions when no target is waiting')
    eq(h.goToSlideMessages().length, 0, 'SSR pre-loaded without #/2 performs 0 moves on mount')
    eq(h.visibleSlide, 0, 'SSR pre-loaded without #/2 stays on slide 0')
    eq(h.frameLoads, 1, 'strictly 1 frame load on mount')
    eq(h.timersCount, 0, '0 timers when no target is waiting')

    // Click Slide 3 without any prior onLoad
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(3)
    eq(h.slideInfoMessages().length, 1, 'click asks readiness even when onLoad was never seen')
    eq(h.goToSlideMessages().length, 1, 'click moves once to Slide 3')
    eq(h.visibleSlide, 2, 'visible slide moved to index 2 (Slide 3)')
    eq(h.location.hash, '#/2', 'parent hash updated to #/2')
    eq(h.pushStateCalls.length, 1, 'pushState called once')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    // Move away & click Slide 3 again -> 1 move per click, no re-probe
    h.userMoveToSlide(0)
    onCiteSlide(3)
    eq(h.slideInfoMessages().length, 1, 'already ready after first click -> no extra probe')
    eq(h.goToSlideMessages().length, 2, '2nd click moves once (total 2)')
    eq(h.visibleSlide, 2, 'visible slide back on index 2')
    eq(h.pushStateCalls.length, 1, 'pushState not duplicated for same hash')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    // Click Slide 2 -> 1 move per click
    onCiteSlide(2)
    eq(h.goToSlideMessages().length, 3, '3rd click moves once (total 3)')
    eq(h.visibleSlide, 1, 'visible slide moved to index 1')
    eq(h.location.hash, '#/1', 'parent hash updated to #/1')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    v.unmount()
    h.advanceTimers(9000)
    eq(h.slideInfoMessages().length, 1, 'nothing asked after leaving the page (10b)')
    eq(h.goToSlideMessages().length, 3, 'no moves after leaving the page (10b)')
    eq(h.windowListenerCount, 0, '0 window listeners after unmount (10b)')
    eq(h.timersCount, 0, '0 timers after unmount (10b)')
  }

  // 10c. SSR frame ready before mount, WITHOUT #/2 -> hashchange asks & moves even when onLoad was never seen
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '',
      ssrLoadedBeforeMount: true,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()
    eq(h.slideInfoMessages().length, 0, 'no initial probe without #/2')

    h.navigateHash('#/2')
    eq(h.slideInfoMessages().length, 1, 'hashchange asks readiness even when onLoad was never seen')
    eq(h.goToSlideMessages().length, 1, 'hashchange moves once to index 2')
    eq(h.visibleSlide, 2, 'visible slide moved to index 2 via hashchange')
    eq(h.pushStateCalls.length, 0, 'hashchange does not call pushState')
    eq(h.frameLoads, 1, 'strictly 1 frame load')

    // Subsequent hashchange uses known ready window directly
    h.navigateHash('#/1')
    eq(h.slideInfoMessages().length, 1, '2nd hashchange reuses ready window (no extra probe)')
    eq(h.goToSlideMessages().length, 2, '2nd hashchange moves once to index 1')
    eq(h.visibleSlide, 1, 'visible slide moved to index 1')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    v.unmount()
    h.advanceTimers(9000)
    h.navigateHash('#/0')
    eq(h.slideInfoMessages().length, 1, 'nothing asked after leaving the page (10c)')
    eq(h.goToSlideMessages().length, 2, 'no moves after leaving the page (10c)')
    eq(h.windowListenerCount, 0, '0 listeners after unmount (10c)')
  }
})

// ===========================================================================
// 11. CA2-2513 §B: Slow frame (unanswered probes covered by 40 tries & onLoad
//     as second way), with & without #/2, click & hashchange, and unmount safety
// ===========================================================================
await section('11. CA2-2513 §B: Slow frame (with & without #/2, click, hashchange, 40-try retry, onLoad second way, unmount)', async () => {
  // 11a. Slow frame WITH #/2, NO onLoad ever fires: initial questions get no answer, retry succeeds once ready, then click works
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    eq(h.slideInfoMessages().length, 1, 'slow frame #/2 asks once immediately after listeners are in place')
    eq(h.goToSlideMessages().length, 0, 'unanswered question to slow frame causes 0 moves')
    eq(h.visibleSlide, 0, 'still on slide 0 while slow frame is not ready')
    eq(h.timersCount, 1, 'single retry timer scheduled while frame is silent')

    // 450ms passes while frame is still not answering -> 3 more tries, still 0 moves, still 1 timer
    h.advanceTimers(450)
    eq(h.slideInfoMessages().length, 4, 'bounded 150ms retry loop asks 3 more times over 450ms')
    eq(h.goToSlideMessages().length, 0, 'still 0 moves while slow frame does not answer')
    eq(h.visibleSlide, 0, 'still on slide 0')
    eq(h.timersCount, 1, 'no parallel retry timers')

    // Frame becomes ready WITHOUT firing onLoad
    h.setFrameReadyWithoutLoadEvent()
    h.advanceTimers(150)
    eq(h.slideInfoMessages().length, 5, 'next retry reaches now-ready frame')
    eq(h.goToSlideMessages().length, 1, 'flushes strictly 1 move for #/2 once slow frame answers')
    eq(h.visibleSlide, 2, 'visible slide landed on index 2 (Slide 3)')
    eq(h.timersCount, 0, 'retry timer cleared once ready')
    eq(h.frameLoads, 1, 'strictly 1 frame load')

    // Waiting 9s more asks nothing and moves nothing
    h.advanceTimers(9000)
    eq(h.slideInfoMessages().length, 5, 'no further questions after slow frame became ready')
    eq(h.goToSlideMessages().length, 1, 'no extra moves over 9s idle')

    // Click after slow frame became ready -> strictly 1 move per click, 1 frame load
    h.userMoveToSlide(0)
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(3)
    eq(h.goToSlideMessages().length, 2, 'click after slow frame ready produces strictly 1 move')
    eq(h.visibleSlide, 2, 'click moved back to index 2')
    onCiteSlide(2)
    eq(h.goToSlideMessages().length, 3, '2nd click produces strictly 1 move')
    eq(h.visibleSlide, 1, '2nd click moved to index 1')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    v.unmount()
    eq(h.windowListenerCount, 0, '0 listeners after unmount (11a)')
    eq(h.timersCount, 0, '0 timers after unmount (11a)')
  }

  // 11b. Slow frame WITHOUT #/2, NO onLoad: 0 asks on mount; click starts single retry loop, newer click replaces target without parallel loop
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()
    h.advanceTimers(2000)

    eq(h.slideInfoMessages().length, 0, 'slow frame without #/2 asks 0 questions on mount')
    eq(h.goToSlideMessages().length, 0, '0 moves on mount')
    eq(h.timersCount, 0, '0 timers on mount')

    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(3)
    eq(h.location.hash, '#/2', 'parent hash set to #/2 on click')
    eq(h.slideInfoMessages().length, 1, 'click on slow frame asks immediately')
    eq(h.goToSlideMessages().length, 0, '0 moves while frame does not answer')
    eq(h.timersCount, 1, '1 retry timer active')

    // Second click before next retry replaces target without starting a duplicate parallel probe
    onCiteSlide(2)
    eq(h.location.hash, '#/1', 'parent hash updated to #/1')
    eq(h.slideInfoMessages().length, 1, '2nd click while probe is running does not spawn duplicate probe')
    eq(h.timersCount, 1, 'still strictly 1 retry timer')

    h.advanceTimers(300)
    eq(h.slideInfoMessages().length, 3, 'single retry loop retried twice')
    eq(h.goToSlideMessages().length, 0, 'still 0 moves before ready')

    // Frame becomes ready without onLoad -> flushes latest target (index 1) strictly once
    h.setFrameReadyWithoutLoadEvent()
    h.advanceTimers(150)
    eq(h.goToSlideMessages().length, 1, 'flushes strictly 1 move (latest target only)')
    deepEq(h.goToSlideMessages()[0].payload.params, { index: 1 }, 'flushed target is replaced index 1')
    eq(h.visibleSlide, 1, 'visible slide landed on index 1')
    eq(h.timersCount, 0, 'retry timer cleared once ready')
    eq(h.frameLoads, 1, 'strictly 1 frame load')

    // Click Slide 3 after ready -> strictly 1 move
    onCiteSlide(3)
    eq(h.goToSlideMessages().length, 2, 'click after ready moves strictly once')
    eq(h.visibleSlide, 2, 'visible slide moved to index 2')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')

    v.unmount()
    eq(h.windowListenerCount, 0, '0 listeners after unmount (11b)')
    eq(h.timersCount, 0, '0 timers after unmount (11b)')
  }

  // 11c. Slow frame WITHOUT #/2, NO onLoad: hashchange starts retry loop and flushes once ready
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()
    eq(h.slideInfoMessages().length, 0, '0 questions on mount without #/2')

    h.navigateHash('#/2')
    eq(h.slideInfoMessages().length, 1, 'hashchange on slow frame starts readiness probe')
    eq(h.goToSlideMessages().length, 0, '0 moves while silent')
    h.advanceTimers(300)
    eq(h.slideInfoMessages().length, 3, 'retries run cleanly during slow frame')

    h.setFrameReadyWithoutLoadEvent()
    h.advanceTimers(150)
    eq(h.goToSlideMessages().length, 1, 'hashchange target flushed strictly once when ready')
    eq(h.visibleSlide, 2, 'visible slide landed on index 2')
    eq(h.timersCount, 0, 'retry timer cleared')
    eq(h.frameLoads, 1, 'strictly 1 frame load')

    v.unmount()
    eq(h.windowListenerCount, 0, '0 listeners after unmount (11c)')
  }

  // 11d. Very slow frame (> 6s): 40 initial tries stop cleanly, then onLoad arrives at 9s as the second way!
  //      Also verify late onLoad arriving AFTER retry already succeeded causes 0 duplicate moves.
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    h.advanceTimers(9000)
    eq(h.slideInfoMessages().length, 40, 'unanswered probe stops cleanly after exactly 40 tries')
    eq(h.goToSlideMessages().length, 0, '0 moves before frame is ready')
    eq(h.timersCount, 0, '0 dangling timers after 40 tries exhausted')

    // Now at 9s, frame finishes loading and onLoad fires (the second way)
    h.setRevealReady(true)
    h.completeIframeLoad()
    eq(h.slideInfoMessages().length, 41, 'onLoad fires as second way after 40 tries exhausted')
    eq(h.goToSlideMessages().length, 1, 'pending #/2 flushed strictly once via onLoad second way')
    eq(h.visibleSlide, 2, 'visible slide landed on index 2')
    eq(h.frameLoads, 1, 'strictly 1 frame load')

    // Clicking afterwards still moves once per click
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(1)
    eq(h.goToSlideMessages().length, 2, '1 move on subsequent click')
    eq(h.visibleSlide, 0, 'moved to index 0')
    eq(h.frameLoads, 1, 'still strictly 1 frame load')
    v.unmount()
  }

  {
    // Late onLoad AFTER retry already succeeded -> still strictly 1 move, 1 frame load
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    h.advanceTimers(300)
    h.setFrameReadyWithoutLoadEvent()
    h.advanceTimers(150)
    eq(h.goToSlideMessages().length, 1, 'initial #/2 moved once via retry')
    eq(h.visibleSlide, 2, 'visible slide on index 2')

    // Now late onLoad arrives
    h.completeIframeLoad()
    eq(h.goToSlideMessages().length, 1, 'late onLoad after retry succeeded causes 0 duplicate moves')
    eq(h.visibleSlide, 2, 'visible slide stays on index 2')
    eq(h.frameLoads, 1, 'strictly 1 frame load')
    v.unmount()
  }

  // 11e. Leaving the page (unmount) while slow-frame probe is running -> NOTHING asked or moved afterwards
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    h.advanceTimers(450)
    const askedBeforeLeave = h.slideInfoMessages().length
    const movesBeforeLeave = h.goToSlideMessages().length
    const lastProbeReqId = h.slideInfoMessages().at(-1).payload.requestId
    const oldWin = h.iframe.contentWindow
    ok(askedBeforeLeave >= 4, 'probe loop was actively retrying before leaving page')
    eq(movesBeforeLeave, 0, '0 moves before leaving page')

    v.unmount()
    eq(h.windowListenerCount, 0, 'all window listeners removed on leaving page')
    eq(h.timersCount, 0, 'retry timer cancelled on leaving page')

    // Frame becomes ready, 10s passes, late ready message & hashchange arrive after unmount
    h.setFrameReadyWithoutLoadEvent()
    h.advanceTimers(10000)
    h.emitWindow('message', {
      origin: 'https://layout.synthetic.invalid',
      source: oldWin,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: lastProbeReqId, data: { index: 0, total: 3 } },
    })
    h.navigateHash('#/1')

    eq(h.slideInfoMessages().length, askedBeforeLeave, '0 questions asked after leaving the page')
    eq(h.goToSlideMessages().length, 0, '0 moves after leaving the page')
    eq(h.timersCount, 0, '0 timers after leaving the page')
    eq(h.windowListenerCount, 0, '0 listeners after leaving the page')
  }
})

// ===========================================================================
// 12. Delayed frame replies (REPAIR-GEMINI-C / CHIEF CA2-2534):
//     40 ms, 180 ms, 375 ms on SSR-loaded frame (fireLoadEvent: false),
//     plus changed hash during probing, replaced snapshot, attempt-40 500 ms
//     window, and 8.8 s unanswered stop
// ===========================================================================
await section('12. Delayed replies (40, 180, 375 ms): 5 actions, changed hash during probing, replaced snapshot, attempt-40 window & 8.8s cap', async () => {
  const DELAYS = [40, 180, 375]

  // 12a. Initial #/2 + 2 hash changes (#/0, #/1) + 2 clicks (Slide 3, Slide 3) -> [2, 0, 1, 2, 2]
  const delayTranscripts = []
  for (const delayMs of DELAYS) {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
      fireLoadEvent: false,
      revealReadyOnLoad: true,
      responseDelayMs: delayMs,
      slideCountForIframe: 3,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ slideCount: 3 }))
    await v.settle()
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide

    // Action 1: initial #/2 -> index 2
    h.advanceTimers(2000)
    // Action 2: hashchange #/0 -> index 0
    h.navigateHash('#/0')
    h.advanceTimers(2000)
    // Action 3: hashchange #/1 -> index 1
    h.navigateHash('#/1')
    h.advanceTimers(2000)
    // Action 4: click Slide 3 -> index 2
    onCiteSlide(3)
    h.advanceTimers(2000)
    // Action 5: move away & click Slide 3 again -> index 2
    h.userMoveToSlide(0)
    onCiteSlide(3)
    h.advanceTimers(2000)

    const movesBeforeIdle = h.goToSlideMessages().map((m) => m.payload.params.index)
    const probesBeforeIdle = h.slideInfoMessages().length

    // Wait 9 seconds: zero extra moves, zero extra probes, zero timers
    h.advanceTimers(9000)

    const summary = {
      delayMs,
      probesBeforeIdle,
      probesAt9s: h.slideInfoMessages().length,
      movesBeforeIdle,
      movesAt9s: h.goToSlideMessages().map((m) => m.payload.params.index),
      visibleSlide: h.visibleSlide,
      frameLoads: h.frameLoads,
      timersCount: h.timersCount,
      pendingFrameResponsesCount: h.pendingFrameResponsesCount,
      pushStateCount: h.pushStateCalls.length,
    }
    delayTranscripts.push({ h, v, summary })
  }
  console.log(
    '  DELAYED-REPLY 5-ACTION TRANSCRIPT:',
    JSON.stringify(delayTranscripts.map((t) => t.summary)),
  )

  for (const { h, v, summary } of delayTranscripts) {
    const { delayMs } = summary
    const expectedProbes = delayMs < 150 ? 1 : 5
    deepEq(
      summary.movesBeforeIdle,
      [2, 0, 1, 2, 2],
      `delay=${delayMs}ms: 5 actions produce exact moves [2, 0, 1, 2, 2]`,
    )
    deepEq(
      summary.movesAt9s,
      [2, 0, 1, 2, 2],
      `delay=${delayMs}ms: zero extra moves after 9s idle`,
    )
    eq(summary.probesBeforeIdle, expectedProbes, `delay=${delayMs}ms: readiness settles on attempt ${expectedProbes}`)
    eq(summary.probesAt9s, expectedProbes, `delay=${delayMs}ms: zero extra probes after 9s idle`)
    eq(summary.visibleSlide, 2, `delay=${delayMs}ms: final visible slide is index 2`)
    eq(summary.frameLoads, 1, `delay=${delayMs}ms: strictly 1 frame load`)
    eq(summary.timersCount, 0, `delay=${delayMs}ms: 0 viewer timers at 9s`)
    eq(summary.pendingFrameResponsesCount, 0, `delay=${delayMs}ms: 0 pending frame responses at 9s`)
    eq(summary.pushStateCount, 1, `delay=${delayMs}ms: pushState called once when click changed #/1 -> #/2`)
    const uniqueGoToIds = new Set(h.goToSlideMessages().map((m) => m.payload.requestId))
    eq(uniqueGoToIds.size, 5, `delay=${delayMs}ms: all 5 goToSlide commands use distinct requestIds`)
    const uniqueProbeIds = new Set(h.slideInfoMessages().map((m) => m.payload.requestId))
    eq(uniqueProbeIds.size, expectedProbes, `delay=${delayMs}ms: every readiness probe uses a distinct requestId`)
    v.unmount()
    eq(h.windowListenerCount, 0, `delay=${delayMs}ms: 0 listeners after unmount`)
    eq(h.timersCount, 0, `delay=${delayMs}ms: 0 timers after unmount`)
  }

  // 12b. Repeat with a changed hash during probing (40, 180, 375 ms) -> flushes latest target only
  for (const [delayMs, midProbeMs] of [
    [40, 20],
    [180, 200],
    [375, 320],
  ]) {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
      fireLoadEvent: false,
      revealReadyOnLoad: true,
      responseDelayMs: delayMs,
      slideCountForIframe: 3,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ slideCount: 3 }))
    await v.settle()
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide

    h.advanceTimers(midProbeMs)
    eq(h.goToSlideMessages().length, 0, `changed-hash delay=${delayMs}ms: still probing at ${midProbeMs}ms (0 moves)`)
    eq(h.timersCount, 1, `changed-hash delay=${delayMs}ms: strictly 1 viewer timer active while probing`)

    // Replace pending target #/2 -> #/1 while probing is still in flight
    h.navigateHash('#/1')
    eq(h.goToSlideMessages().length, 0, `changed-hash delay=${delayMs}ms: hashchange mid-probe does not move before ready`)
    eq(h.timersCount, 1, `changed-hash delay=${delayMs}ms: hashchange mid-probe keeps strictly 1 timer`)

    h.advanceTimers(2000)
    deepEq(
      h.goToSlideMessages().map((m) => m.payload.params.index),
      [1],
      `changed-hash delay=${delayMs}ms: flushes ONLY latest valid target index 1 (not stale index 2)`,
    )
    eq(h.visibleSlide, 1, `changed-hash delay=${delayMs}ms: landed on index 1`)

    // Subsequent hashchange & two clicks work cleanly
    h.navigateHash('#/0')
    h.advanceTimers(2000)
    onCiteSlide(3)
    h.advanceTimers(2000)
    h.userMoveToSlide(1)
    onCiteSlide(3)
    h.advanceTimers(2000)
    h.advanceTimers(9000)

    deepEq(
      h.goToSlideMessages().map((m) => m.payload.params.index),
      [1, 0, 2, 2],
      `changed-hash delay=${delayMs}ms: exact move sequence [1, 0, 2, 2] with 0 extra moves at 9s`,
    )
    eq(h.frameLoads, 1, `changed-hash delay=${delayMs}ms: strictly 1 frame load`)
    eq(h.timersCount, 0, `changed-hash delay=${delayMs}ms: 0 viewer timers at 9s`)
    eq(h.pendingFrameResponsesCount, 0, `changed-hash delay=${delayMs}ms: 0 frame responses pending at 9s`)
    v.unmount()
    eq(h.windowListenerCount, 0, `changed-hash delay=${delayMs}ms: 0 listeners after unmount`)
  }

  // 12c. Repeat with a replaced snapshot during probing (40, 180, 375 ms) -> retires snap-A, probes & moves snap-B cleanly
  for (const [delayMs, midProbeMs] of [
    [40, 20],
    [180, 200],
    [375, 320],
  ]) {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
      fireLoadEvent: false,
      revealReadyOnLoad: true,
      responseDelayMs: delayMs,
      slideCountForIframe: 3,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ snapshotPresentationId: 'snap-101-delay-a', slideCount: 3 }))
    await v.settle()

    const staleCiteA = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    h.advanceTimers(midProbeMs)
    eq(h.goToSlideMessages().length, 0, `replaced-snapshot delay=${delayMs}ms: 0 moves on snap-A mid-probe`)
    const snapAWin = h.iframe.contentWindow
    const snapAProbeId = h.slideInfoMessages().at(-1).payload.requestId

    // Replace snapshot while snap-A's delayed probe is still in flight
    v.render(makeViewerProps({ snapshotPresentationId: 'snap-101-delay-b', slideCount: 3 }))
    eq(h.frameLoads, 2, `replaced-snapshot delay=${delayMs}ms: strictly 2 frame loads (1 per snapshot)`)
    eq(h.timersCount, 0, `replaced-snapshot delay=${delayMs}ms: snap-A viewer retry timer cleared on swap`)

    // Late message from retired snap-A + stale callback from snap-A must be ignored
    h.emitWindow('message', {
      origin: 'https://layout.synthetic.invalid',
      source: snapAWin,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: snapAProbeId, data: { index: 0, total: 3 } },
    })
    staleCiteA(3)
    h.advanceTimers(2000)
    eq(h.goToSlideMessages().length, 0, `replaced-snapshot delay=${delayMs}ms: 0 stale moves leaked onto snap-B`)
    eq(h.visibleSlide, 0, `replaced-snapshot delay=${delayMs}ms: snap-B stays at index 0`)

    // Drive snap-B (fireLoadEvent: false -> must probe snap-B with the same delayed responses)
    const freshCiteB = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    const snapBWindowId = h.iframe.windowId
    h.navigateHash('#/0')
    h.advanceTimers(2000)
    h.navigateHash('#/1')
    h.advanceTimers(2000)
    freshCiteB(3)
    h.advanceTimers(2000)
    h.userMoveToSlide(0)
    freshCiteB(3)
    h.advanceTimers(2000)
    h.advanceTimers(9000)

    deepEq(
      h.goToSlideMessages().map((m) => m.payload.params.index),
      [0, 1, 2, 2],
      `replaced-snapshot delay=${delayMs}ms: snap-B moves cleanly through [0, 1, 2, 2] with 0 extra moves at 9s`,
    )
    ok(
      h.goToSlideMessages().every((m) => m.windowId === snapBWindowId),
      `replaced-snapshot delay=${delayMs}ms: all goToSlide commands target snap-B window only`,
    )
    eq(h.frameLoads, 2, `replaced-snapshot delay=${delayMs}ms: still strictly 2 frame loads`)
    eq(h.timersCount, 0, `replaced-snapshot delay=${delayMs}ms: 0 viewer timers at 9s`)
    eq(h.pendingFrameResponsesCount, 0, `replaced-snapshot delay=${delayMs}ms: 0 frame responses pending at 9s`)
    v.unmount()
    eq(h.windowListenerCount, 0, `replaced-snapshot delay=${delayMs}ms: 0 listeners after unmount`)
  }

  // 12d. Attempt 40 gets a 500 ms reply window (accepts 375 ms reply while rejecting superseded attempt 38/39 replies)
  {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
      fireLoadEvent: false,
      revealReadyOnLoad: false,
      responseDelayMs: 375,
      slideCountForIframe: 3,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ slideCount: 3 }))
    await v.settle()

    // 7 groups of 5 (7700 ms) + attempts 36..39 (8150 ms); attempt 40 fires at 8300 ms
    h.advanceTimers(8250)
    eq(h.slideInfoMessages().length, 39, 'attempt-40 test: 39 probes sent by 8250ms')
    eq(h.goToSlideMessages().length, 0, 'attempt-40 test: 0 moves while frame not ready')

    h.setRevealReady(true)
    h.advanceTimers(2000)
    eq(h.slideInfoMessages().length, 40, 'attempt-40 test: 40th probe sent at 8300ms and accepted at 8675ms (< 8800ms)')
    deepEq(
      h.goToSlideMessages().map((m) => m.payload.params.index),
      [2],
      'attempt-40 test: flushes pending #/2 strictly once on attempt 40 reply (rejecting superseded 38/39 replies)',
    )
    eq(h.visibleSlide, 2, 'attempt-40 test: landed on index 2')
    eq(h.timersCount, 0, 'attempt-40 test: 0 viewer timers remaining')

    // Stale probe reply & wrong-origin/wrong-window replies after ready produce 0 extra moves
    const staleReqId = h.slideInfoMessages()[0].payload.requestId
    h.emitWindow('message', {
      origin: 'https://layout.synthetic.invalid',
      source: h.iframe.contentWindow,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: staleReqId, data: { index: 0, total: 3 } },
    })
    h.emitWindow('message', {
      origin: 'https://evil.synthetic.invalid',
      source: h.iframe.contentWindow,
      data: { success: true, action: 'getCurrentSlideInfo', requestId: h.slideInfoMessages().at(-1).payload.requestId, data: { index: 0, total: 3 } },
    })
    eq(h.goToSlideMessages().length, 1, 'attempt-40 test: stale/wrong-origin replies ignored with 0 extra moves')
    v.unmount()
  }

  // 12e. Never-ready series (unanswered & delayed-error) stops cleanly at 8.8 s (40 attempts, 0 moves, 0 timers)
  for (const cfg of [
    { label: 'unanswered silent frame', autoLoad: false, ssrLoadedBeforeMount: false, responseDelayMs: 375 },
    { label: 'delayed not-ready replies (375 ms)', autoLoad: true, ssrLoadedBeforeMount: true, responseDelayMs: 375 },
  ]) {
    const h = createViewerHarness({
      env: { [FLAG]: 'true' },
      initialHash: '#/2',
      autoLoad: cfg.autoLoad,
      ssrLoadedBeforeMount: cfg.ssrLoadedBeforeMount,
      fireLoadEvent: false,
      revealReadyOnLoad: false,
      responseDelayMs: cfg.responseDelayMs,
      slideCountForIframe: 3,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ slideCount: 3 }))
    await v.settle()

    h.advanceTimers(8799)
    eq(h.slideInfoMessages().length, 40, `never-ready (${cfg.label}): 40 attempts sent before 8.8s`)
    eq(h.timersCount, 1, `never-ready (${cfg.label}): attempt 40 500ms window still open at 8799ms`)
    eq(h.goToSlideMessages().length, 0, `never-ready (${cfg.label}): 0 moves at 8799ms`)

    h.advanceTimers(1)
    eq(h.timersCount, 0, `never-ready (${cfg.label}): unanswered series ends cleanly at exact 8800ms (8.8s)`)
    h.advanceTimers(200)
    eq(h.slideInfoMessages().length, 40, `never-ready (${cfg.label}): strictly 40 attempts at 9s`)
    eq(h.goToSlideMessages().length, 0, `never-ready (${cfg.label}): 0 moves at 9s`)
    eq(h.timersCount, 0, `never-ready (${cfg.label}): 0 viewer timers at 9s`)
    eq(h.pendingFrameResponsesCount, 0, `never-ready (${cfg.label}): 0 frame responses pending at 9s`)
    v.unmount()
  }
})

console.log(
  `\nSUMMARY: ${sectionsPassed} sections passed, ${sectionsFailed.length} failed; ${assertions} assertions`,
)
if (sectionsFailed.length > 0) {
  process.exit(1)
}
