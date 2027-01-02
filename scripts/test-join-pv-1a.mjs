// Build 7 Batch 1a Published Viewer Join (101 -> 114 -> 088 over 081)
// Plain-Node offline coexistence + CA2-2427 OFF parity + blob-identity proof.
// ZERO Chrome/Playwright, ZERO next build, ZERO network, ZERO DB, ZERO secrets.
// Run: GIT_DIR=/tmp/nonexistent-jpv1a GIT_WORK_TREE=/tmp/nonexistent-jpv1a-wt node scripts/test-join-pv-1a.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { stripCostOwner048 } from './studio-048-cost-owner-strip.mjs'
import { stripCloseDeck058Later } from './studio-058-delete-deck-strip.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const nodeRequire = createRequire(path.join(ROOT, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

// Fail closed if anything attempts an unstubbed outbound network call.
globalThis.fetch = () => {
  throw new Error('network is forbidden in offline join-pv-1a proof')
}

const BASE_COMMIT = process.env.JOIN_PV_1A_BASE_COMMIT || 'b842a39ff1a404a6bfcfcb4f09cbda0a808dfecd'
const PIECE_SHAS = Object.freeze({
  101: 'bbbadf446a7c59e8421762e9c7543715b5d29056',
  114: 'c1432d273b1cc1ae131c121b01a24dbc95c7ec39',
  '088': '9814f1105fcca21d14574296223ad05691dbb503',
})

const FLAGS = Object.freeze({
  stockOnly: 'NEXT_PUBLIC_STUDIO_STOCK_ONLY_ENABLED',
  citationNav: 'NEXT_PUBLIC_STUDIO_CITATION_NAV_ENABLED',
  dialogFocus: 'NEXT_PUBLIC_STUDIO_DIALOG_FOCUS_ENABLED',
  silentPublish: 'NEXT_PUBLIC_STUDIO_SILENT_PUBLISH_ENABLED',
})

const VIEWER_FILE = 'components/published-viewer.tsx'
const QA_PANEL_FILE = 'components/published-qa-panel.tsx'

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

const UAT_BASE_ENV = Object.freeze({
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_P2_PUBLISH: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
})

const SINGLE_PIECE_FILES = Object.freeze({
  // Piece 114 single-piece product files + test
  'components/element-format-panel/slide-format-panel.tsx': PIECE_SHAS[114],
  'components/onboarding-modal.tsx': PIECE_SHAS[114],
  'components/published-presenter.tsx': PIECE_SHAS[114],
  'components/slide-thumbnail-strip.tsx': PIECE_SHAS[114],
  'components/studio-sections-v2/frame/primitives.tsx': PIECE_SHAS[114],
  'components/studio-thumbnails.css': PIECE_SHAS[114],
  'scripts/test-order-dialog-focus-114.mjs': PIECE_SHAS[114],
  // Piece 088 single-piece product files + test
  'app/api/narration/manifest/route.ts': PIECE_SHAS['088'],
  'app/api/narration/render/route.ts': PIECE_SHAS['088'],
  'app/api/narration/segment/[segmentId]/route.ts': PIECE_SHAS['088'],
  'app/api/narration/voice/route.ts': PIECE_SHAS['088'],
  'app/api/narration/voice/sample/[voiceId]/route.ts': PIECE_SHAS['088'],
  'app/api/publish/[slug]/route.ts': PIECE_SHAS['088'],
  'app/api/publish/route.ts': PIECE_SHAS['088'],
  'components/narration-voice-picker.tsx': PIECE_SHAS['088'],
  'components/publish-dialog.tsx': PIECE_SHAS['088'],
  'components/publish-p2.tsx': PIECE_SHAS['088'],
  'components/publish-session-controls.tsx': PIECE_SHAS['088'],
  'components/publish-wizard.tsx': PIECE_SHAS['088'],
  'components/settings/profile-companions-section.tsx': PIECE_SHAS['088'],
  'components/slide-script-preview.tsx': PIECE_SHAS['088'],
  'components/studio-sections-v2/intelligence/intelligence-v2.tsx': PIECE_SHAS['088'],
  'scripts/test-order-silent-publish-088.mjs': PIECE_SHAS['088'],
})

// CA2-2460 §F: strip ALL GIT_* environment variables before invoking git.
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

const hasCommit = (sha) => {
  try {
    git(['cat-file', '-e', `${sha}^{commit}`])
    return true
  } catch {
    return false
  }
}

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const readAt = (sha, rel) => git(['show', `${sha}:${rel}`])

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

const PLAYABLE_MANIFEST = Object.freeze({
  slug: 'old-recorded-deck',
  voice: { id: 'ava', name: 'Ava' },
  slides: [
    { index: 0, full: { url: '/api/narration/segment/seg-0', durationSec: 12 } },
    { index: 1, full: { url: '/api/narration/segment/seg-1', durationSec: 10 } },
    { index: 2, full: { url: '/api/narration/segment/seg-2', durationSec: 9 } },
  ],
})

function makeViewerProps(overrides = {}) {
  return {
    title: 'Quarterly Revenue Review',
    slug: 'old-recorded-deck',
    layoutBaseUrl: 'https://layout.synthetic.invalid',
    snapshotPresentationId: 'snap-join-pv-1a',
    slideCount: 3,
    allowPdf: true,
    allowPptx: true,
    ownerName: 'Alex',
    qaEnabled: false,
    initialFaq: [
      {
        id: 'faq-1',
        question: 'Where is the Q3 breakdown?',
        answer: 'See [Slide 3](#/2) for the full Q3 revenue breakdown.',
        answeredAt: '2026-12-01T12:00:00.000Z',
        citations: [{ slideNumber: 3, label: 'Slide 3' }],
      },
    ],
    ...overrides,
  }
}

function createViewerHarness({
  env = {},
  initialHash = '',
  pathname = '/p/old-recorded-deck',
  search = '',
  sourceOverrides = {},
  autoLoad = true,
  fireLoadEvent = true,
  ssrLoadedBeforeMount = false,
  revealReadyOnLoad = true,
  slideCountForIframe = 3,
  fetcher = async (url) => {
    if (String(url).startsWith('/api/narration/manifest')) {
      return { ok: true, status: 200, json: async () => PLAYABLE_MANIFEST }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  },
} = {}) {
  const origin = 'https://studio.synthetic.invalid'
  const winListeners = new Map()
  const docListeners = new Map()
  const storage = new Map()
  const fetchCalls = []
  const pushStateCalls = []
  const postedMessages = []
  const presenterMounts = []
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

  const fakeSetTimeout = (fn, ms = 0) => {
    const id = ++timerId
    timers.set(id, { id, fn, runAt: nowMs + Math.max(0, Number(ms) || 0) })
    return id
  }
  const fakeClearTimeout = (id) => {
    timers.delete(id)
  }

  function advanceTimers(ms) {
    const targetMs = nowMs + ms
    for (let guard = 0; guard < 200; guard += 1) {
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

  let iframeSeq = 0
  let currentIframe = null
  let frameLoads = 0
  const srcChanges = []
  let activeSlideCount = slideCountForIframe
  let isRevealReady = revealReadyOnLoad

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

  const PublishedPresenterStub = (props) => {
    presenterMounts.push(props)
    return jsxRuntime.jsx('div', { 'data-stub': 'PublishedPresenter' })
  }
  PublishedPresenterStub.displayName = 'PublishedPresenter'

  const stubs = {
    react: reactShim,
    'react/jsx-runtime': jsxRuntime,
    'next/link': { __esModule: true, default: stubTag('Link') },
    'lucide-react': new Proxy({}, { get: (_, name) => stubTag(`icon-${String(name)}`) }),
    'react-markdown': { __esModule: true, default: ({ children }) => jsxRuntime.jsx('div', { children }) },
    'remark-gfm': { __esModule: true, default: () => {} },
    '@/components/published-presenter': { PublishedPresenter: PublishedPresenterStub },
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
      env: { ...env },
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
      throw new Error(`Unexpected import in join-pv-1a harness: ${id}`)
    }
    vm.runInContext(`(function(module,exports,require){${compiled}\n})`, context, {
      filename: rel,
    })(mod, mod.exports, localRequire)
    return mod.exports
  }

  function mount(component, initialProps) {
    let cursor = 0
    const slots = []
    const pendingEffects = []
    let dirty = false
    let props = initialProps
    let tree = null
    let unmounted = false
    let ownsIframe = false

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
        if (iframeNode) ownsIframe = true
        if (ownsIframe) commitIframeNode(iframeNode)
        while (pendingEffects.length) {
          pendingEffects.shift()()
        }
        if (ownsIframe) flushPendingIframeLoad()
        activeScope = null
        assert.ok(++loops < 25, 'Render/effect loop detected')
      } while (dirty || pendingEffects.length)
      return tree
    }

    render()

    return {
      render,
      async settle() {
        for (let i = 0; i < 6; i += 1) {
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
      find(pred) {
        const found = nodes(tree).find(pred)
        assert.ok(found, 'Expected rendered node')
        return found
      },
      findMaybe(pred) {
        return nodes(tree).find(pred) || null
      },
      findAll(pred) {
        return nodes(tree).filter(pred)
      },
    }
  }

  return {
    load,
    mount,
    history,
    location,
    document,
    navigateHash,
    advanceTimers,
    fetchCalls,
    pushStateCalls,
    postedMessages,
    presenterMounts,
    srcChanges,
    get fullscreenRequests() {
      return fullscreenRequests
    },
    get fullscreenExits() {
      return fullscreenExits
    },
    get timersCount() {
      return timers.size
    },
    get windowListenerCount() {
      return [...winListeners.values()].reduce((sum, s) => sum + s.size, 0)
    },
    get documentListenerCount() {
      return [...docListeners.values()].reduce((sum, s) => sum + s.size, 0)
    },
    get frameLoads() {
      return frameLoads
    },
    get visibleSlide() {
      return currentIframe?.visibleSlide ?? null
    },
    setFrameReadyWithoutLoadEvent() {
      if (currentIframe) currentIframe.loaded = true
      isRevealReady = true
    },
    setRevealReady(ready) {
      isRevealReady = ready
    },
    completeIframeLoad() {
      if (!currentIframe) return
      currentIframe.loaded = true
      if (fireLoadEvent) {
        currentIframe.onLoad?.({ currentTarget: currentIframe, target: currentIframe })
      }
    },
    userMoveToSlide(idx) {
      if (currentIframe) currentIframe.visibleSlide = idx
    },
    slideInfoMessages() {
      return postedMessages.filter((m) => m.payload?.action === 'getCurrentSlideInfo')
    },
    goToSlideMessages() {
      return postedMessages.filter((m) => m.payload?.action === 'goToSlide')
    },
    narrationFetches() {
      return fetchCalls.filter((c) => c.url.startsWith('/api/narration/'))
    },
  }
}

function getHeaderButtons(mounted) {
  const header = mounted.find((n) => n.type === 'header')
  return nodes(header).filter((n) => n.type === 'button')
}

// ===========================================================================
// 1. Switch discipline, zero new imports, untouched boundaries & blob parity
// ===========================================================================
await section('1. Switch discipline, zero new imports, untouched 081 boundaries, and single-piece blob identity', async () => {
  const viewerSrc = read(VIEWER_FILE)

  for (const flag of Object.values(FLAGS)) {
    ok(
      viewerSrc.includes(`process.env.${flag} === 'true'`),
      `${VIEWER_FILE} must read literal process.env.${flag} === 'true'`,
    )
  }
  ok(!/RECORDED_VOICE/.test(viewerSrc), `${VIEWER_FILE} must not contain superseded RECORDED_VOICE`)

  if (hasCommit(BASE_COMMIT)) {
    const baseSrc = readAt(BASE_COMMIT, VIEWER_FILE)
    const extractImports = (src) =>
      src
        .split('\n')
        .filter((line) => /^\s*import\b/.test(line))
        .join('\n')
    eq(extractImports(viewerSrc), extractImports(baseSrc), `${VIEWER_FILE} adds zero new imports vs b842a39f`)

    for (const untouched of [
      'app/p/[slug]/page.tsx',
      'components/slide-notes-panel.tsx',
      'app/api/narration/speak/route.ts',
      'app/api/narration/script/route.ts',
      'app/api/publish/by-session/[sessionId]/route.ts',
    ]) {
      eq(read(untouched), readAt(BASE_COMMIT, untouched), `${untouched} remains byte-identical to b842a39f`)
    }
  }

  for (const [rel, expectedSha] of Object.entries(SINGLE_PIECE_FILES)) {
    if (!hasCommit(expectedSha)) continue
    const expectedContent = readAt(expectedSha, rel)
    let actualContent = read(rel)
    if (rel === 'app/api/narration/voice/sample/[voiceId]/route.ts') {
      actualContent = stripCostOwner048(rel, actualContent)
    } else if (rel === 'app/api/publish/route.ts' || rel === 'app/api/publish/[slug]/route.ts') {
      actualContent = stripCloseDeck058Later(rel, actualContent)
    }
    eq(actualContent, expectedContent, `single-piece file ${rel} must be byte-identical to ${expectedSha.slice(0, 8)}`)
  }

  // Keep CA2-2513 §B early frame load tests intact in scripts/test-order-citation-101.mjs
  const test101Src = read('scripts/test-order-citation-101.mjs')
  ok(
    test101Src.includes("10. CA2-2513 §B: SSR frame ready before mount") &&
      test101Src.includes("11. CA2-2513 §B: Slow frame"),
    'scripts/test-order-citation-101.mjs preserves CA2-2513 §B early frame load tests (§10 & §11)',
  )
})

// ===========================================================================
// 2. ALL 3 switches ON simultaneously (101 + 114 + 088) on SSR-loaded frame
// ===========================================================================
await section('2. ALL 3 switches ON together (101 + 114 + 088): SSR citation nav + 114 aria-labels + 088 zero narration', async () => {
  // 2a. Classic shell (STUDIO_V4_SHELL OFF) + 101=true + 114=true + 088=true + 081 OFF
  //     SSR-already-loaded frame at #/2 (NO onLoad fires!), old recorded deck whose manifest endpoint would return 200.
  {
    const h = createViewerHarness({
      env: {
        [FLAGS.citationNav]: 'true',
        [FLAGS.dialogFocus]: 'true',
        [FLAGS.silentPublish]: 'true',
      },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ qaEnabled: false }))
    await v.settle()
    h.advanceTimers(9000)

    // 088: zero narration manifest/API fetches, zero PublishedPresenter, no narrated Present button
    eq(h.narrationFetches().length, 0, '2a: 0 /api/narration/* fetches when 088 ON alongside 101+114')
    eq(h.presenterMounts.length, 0, '2a: 0 PublishedPresenter mounts')
    eq(
      v.findMaybe((n) => n.type?.displayName === 'PublishedPresenter'),
      null,
      '2a: PublishedPresenter absent from rendered tree',
    )
    eq(
      v.findMaybe((n) => n.type === 'button' && String(n.props?.className || '').includes('studio-published-present')),
      null,
      '2a: narrated Present button omitted when 088 ON',
    )

    // 114: all 3 rendered header buttons carry accessible aria-labels even with STUDIO_V4_SHELL OFF
    const headerButtons = getHeaderButtons(v)
    const askBtn = headerButtons.find((b) => textOf(b).includes('Ask'))
    const dlBtn = headerButtons.find((b) => textOf(b).includes('Download'))
    const fsBtn = headerButtons.find((b) => b.props?.title === 'Present fullscreen')
    ok(Boolean(askBtn), '2a: Ask button present')
    ok(Boolean(dlBtn), '2a: Download button present')
    ok(Boolean(fsBtn), '2a: Silent fullscreen Present button present')
    eq(askBtn.props['aria-label'], 'Read answered questions', '2a: Ask button aria-label (qaEnabled=false)')
    eq(dlBtn.props['aria-label'], 'Download this presentation', '2a: Download button aria-label')
    eq(fsBtn.props['aria-label'], 'Present fullscreen', '2a: Fullscreen button aria-label')

    // Toggling fullscreen updates aria-label to Exit fullscreen without waking narration
    fsBtn.props.onClick()
    await v.settle()
    eq(h.fullscreenRequests, 1, '2a: fullscreen request dispatched')
    const exitFsBtn = getHeaderButtons(v).find((b) => b.props?.title === 'Exit fullscreen')
    ok(Boolean(exitFsBtn), '2a: Exit fullscreen button rendered')
    eq(exitFsBtn.props['aria-label'], 'Exit fullscreen', '2a: Exit fullscreen aria-label active')
    exitFsBtn.props.onClick()
    await v.settle()
    eq(h.fullscreenExits, 1, '2a: fullscreen exited cleanly')

    // 101: SSR-already-loaded frame at #/2 moved to Slide 3 without onLoad or iframe reload
    eq(h.slideInfoMessages().length, 1, '2a: SSR #/2 asked getCurrentSlideInfo strictly once')
    eq(h.goToSlideMessages().length, 1, '2a: SSR #/2 dispatched goToSlide strictly once')
    deepEq(h.goToSlideMessages()[0].payload.params, { index: 2 }, '2a: SSR #/2 targeted slide index 2')
    eq(h.visibleSlide, 2, '2a: visibleSlide landed on index 2 (Slide 3)')
    eq(h.frameLoads, 1, '2a: strictly 1 frame load')
    eq(
      v.find((n) => n.type === 'iframe').props.src,
      'https://layout.synthetic.invalid/p/snap-join-pv-1a?viewOnly=true',
      '2a: iframe src fixed without hash suffix',
    )
    eq(h.timersCount, 0, '2a: 0 dangling timers after SSR readiness')

    // Clicking saved Slide 3 citation after moving away -> 1 move, 0 reloads, 0 duplicate pushState, 0 narration calls
    h.userMoveToSlide(0)
    const onCiteSlide = v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide
    onCiteSlide(3)
    eq(h.goToSlideMessages().length, 2, '2a: citation click dispatches goToSlide once')
    eq(h.visibleSlide, 2, '2a: moved back to Slide 3')
    eq(h.pushStateCalls.length, 0, '2a: no duplicate pushState when hash already #/2')
    eq(h.frameLoads, 1, '2a: still 1 frame load')

    // Click Slide 1 -> updates hash via pushState; then browser Back -> returns to #/2 via hashchange
    onCiteSlide(1)
    eq(h.location.hash, '#/0', '2a: parent hash updated to #/0')
    eq(h.pushStateCalls.length, 1, '2a: pushState called once on hash change')
    eq(h.visibleSlide, 0, '2a: moved to Slide 1')
    h.history.back()
    eq(h.location.hash, '#/2', '2a: browser Back restored #/2')
    eq(h.visibleSlide, 2, '2a: hashchange moved back to Slide 3')
    eq(h.goToSlideMessages().length, 4, '2a: total 4 goToSlide dispatches')
    eq(h.frameLoads, 1, '2a: still strictly 1 frame load across clicks & Back')
    eq(h.narrationFetches().length, 0, '2a: still 0 /api/narration/* fetches after full interaction')
    eq(h.presenterMounts.length, 0, '2a: still 0 PublishedPresenter mounts after full interaction')

    v.unmount()
    h.advanceTimers(9000)
    h.navigateHash('#/1')
    eq(h.windowListenerCount, 0, '2a: 0 window listeners after unmount')
    eq(h.documentListenerCount, 0, '2a: 0 document listeners after unmount')
    eq(h.timersCount, 0, '2a: 0 timers after unmount')
    eq(h.goToSlideMessages().length, 4, '2a: 0 moves after unmount')
  }

  // 2b. UAT-ON + ALL 4 switches ON (081 + 101 + 114 + 088) with COMP3/COMP4 ON (CA2-2522 §C activation bundle)
  {
    const h = createViewerHarness({
      env: {
        ...UAT_BASE_ENV,
        NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: 'true',
        [FLAGS.stockOnly]: 'true',
        [FLAGS.citationNav]: 'true',
        [FLAGS.dialogFocus]: 'true',
        [FLAGS.silentPublish]: 'true',
      },
      initialHash: '#/1',
      ssrLoadedBeforeMount: true,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps({ qaEnabled: true }))
    await v.settle()

    // 081 keeps floating tile & companion helper gated off
    eq(v.findMaybe((n) => n.type?.displayName === 'FloatingPresenterTile'), null, '2b: 081 suppresses FloatingPresenterTile')
    eq(v.findMaybe((n) => n.type?.displayName === 'CompanionQaHelper'), null, '2b: 081 suppresses CompanionQaHelper')
    ok(Boolean(v.findMaybe((n) => n.type === PublishedQaPanel)), '2b: PublishedQaPanel renders cleanly under 081+101+114+088')

    // 114 Ask label with qaEnabled=true
    const askBtn = getHeaderButtons(v).find((b) => textOf(b).includes('Ask'))
    eq(askBtn.props['aria-label'], 'Ask a question about this deck', '2b: Ask button aria-label (qaEnabled=true)')

    // 088 zero narration
    eq(h.narrationFetches().length, 0, '2b: 0 narration fetches under 081+101+114+088')
    eq(h.presenterMounts.length, 0, '2b: 0 presenter mounts under 081+101+114+088')

    // 101 SSR #/1 navigation + click
    eq(h.visibleSlide, 1, '2b: SSR #/1 landed on slide index 1')
    v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide(3)
    eq(h.visibleSlide, 2, '2b: citation click moved to slide index 2')
    eq(h.frameLoads, 1, '2b: strictly 1 frame load')

    v.unmount()
  }

  // 2c. Slow frame (no onLoad) with ALL 3 ON (101 + 114 + 088)
  {
    const h = createViewerHarness({
      env: {
        [FLAGS.citationNav]: 'true',
        [FLAGS.dialogFocus]: 'true',
        [FLAGS.silentPublish]: 'true',
      },
      initialHash: '#/2',
      autoLoad: false,
      revealReadyOnLoad: false,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    eq(h.slideInfoMessages().length, 1, '2c: slow frame starts probe immediately')
    eq(h.narrationFetches().length, 0, '2c: 0 narration fetches while slow frame loads')
    h.advanceTimers(300)
    h.setFrameReadyWithoutLoadEvent()
    h.advanceTimers(150)
    eq(h.goToSlideMessages().length, 1, '2c: slow frame flushes #/2 once ready')
    eq(h.visibleSlide, 2, '2c: landed on Slide 3')
    eq(h.timersCount, 0, '2c: retry timer cleared')
    eq(h.narrationFetches().length, 0, '2c: still 0 narration fetches')
    eq(
      getHeaderButtons(v).find((b) => b.props?.title === 'Present fullscreen')?.props?.['aria-label'],
      'Present fullscreen',
      '2c: 114 fullscreen aria-label intact during slow frame',
    )

    v.unmount()
  }
})

// ===========================================================================
// 3. Pairwise independence (no cross-bleed between 101, 114, and 088)
// ===========================================================================
await section('3. Pairwise switch independence (101+114 w/ 088 OFF; 114+088 w/ 101 OFF; 101+088 w/ 114 OFF)', async () => {
  // 3a. 101 ON + 114 ON + 088 OFF (classic shell) -> narrated Present has 114 aria-label AND presenter onSlide uses 101 postMessage!
  {
    const h = createViewerHarness({
      env: {
        [FLAGS.citationNav]: 'true',
        [FLAGS.dialogFocus]: 'true',
      },
      initialHash: '',
      ssrLoadedBeforeMount: true,
      revealReadyOnLoad: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    eq(h.narrationFetches().length, 1, '3a: 088 OFF fetches /api/narration/manifest')
    const presentBtn = getHeaderButtons(v).find((b) => b.props?.title === 'Present this deck')
    ok(Boolean(presentBtn), '3a: narrated Present button rendered when 088 OFF')
    eq(presentBtn.props['aria-label'], 'Present this deck', '3a: 114 gives narrated Present button its aria-label')

    presentBtn.props.onClick()
    await v.settle()
    const presenterNode = v.findMaybe((n) => n.type?.displayName === 'PublishedPresenter')
    ok(Boolean(presenterNode), '3a: clicking Present mounts PublishedPresenter when 088 OFF')
    presenterNode.props.onSlide(3)
    eq(h.visibleSlide, 2, '3a: PublishedPresenter onSlide navigates via 101 postMessage without reload')
    eq(h.frameLoads, 1, '3a: strictly 1 frame load')

    v.unmount()
  }

  // 3b. 101 OFF + 114 ON + 088 ON (classic shell) -> 0 narration, 114 aria-labels ON, 101 keeps legacy hash-on-iframe
  {
    const h = createViewerHarness({
      env: {
        [FLAGS.dialogFocus]: 'true',
        [FLAGS.silentPublish]: 'true',
      },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    eq(h.narrationFetches().length, 0, '3b: 088 ON skips narration manifest')
    eq(h.windowListenerCount, 0, '3b: 101 OFF attaches 0 window listeners')
    eq(h.postedMessages.length, 0, '3b: 101 OFF sends 0 postMessages')
    eq(
      getHeaderButtons(v).find((b) => b.props?.title === 'Present fullscreen')?.props?.['aria-label'],
      'Present fullscreen',
      '3b: 114 ON provides fullscreen aria-label',
    )
    v.find((n) => n.type === PublishedQaPanel).props.onCiteSlide(3)
    v.render()
    eq(
      v.find((n) => n.type === 'iframe').props.src,
      'https://layout.synthetic.invalid/p/snap-join-pv-1a?viewOnly=true#/2',
      '3b: 101 OFF preserves legacy hash-on-iframe src mutation',
    )

    v.unmount()
  }

  // 3c. 101 ON + 114 OFF + 088 ON (classic shell) -> 0 narration, 101 SSR nav works, 114 OFF leaves aria-label undefined
  {
    const h = createViewerHarness({
      env: {
        [FLAGS.citationNav]: 'true',
        [FLAGS.silentPublish]: 'true',
      },
      initialHash: '#/2',
      ssrLoadedBeforeMount: true,
    })
    const { PublishedViewer } = h.load(VIEWER_FILE)
    const v = h.mount(PublishedViewer, makeViewerProps())
    await v.settle()

    eq(h.narrationFetches().length, 0, '3c: 088 ON skips narration manifest')
    eq(h.visibleSlide, 2, '3c: 101 ON navigated SSR frame to Slide 3')
    for (const btn of getHeaderButtons(v)) {
      eq(btn.props['aria-label'], undefined, `3c: 114 OFF + classic shell leaves aria-label undefined on ${btn.props?.title}`)
    }

    v.unmount()
  }
})

// ===========================================================================
// 4. CA2-2427 ALL-OFF Parity vs exact base b842a39f (12 OFF values x classic & UAT-ON)
// ===========================================================================
await section('4. CA2-2427 ALL-OFF parity vs b842a39f (all 4 switches OFF across 12 non-true values, classic & UAT-ON)', async () => {
  ok(hasCommit(BASE_COMMIT), `base commit ${BASE_COMMIT} must be available for CA2-2427 OFF parity`)
  const baseViewerSrc = readAt(BASE_COMMIT, VIEWER_FILE)

  const envVariants = [
    { label: 'classic', base: {} },
    { label: 'uat-on', base: { ...UAT_BASE_ENV } },
    {
      label: 'uat-on+comp34',
      base: {
        ...UAT_BASE_ENV,
        NEXT_PUBLIC_STUDIO_COMP3_FLOATING_TILE_ENABLED: 'true',
        NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: 'true',
      },
    },
  ]

  for (const variant of envVariants) {
    for (const offVal of OFF_FLAG_VALUES) {
      const env = { ...variant.base }
      if (offVal !== undefined) {
        env[FLAGS.stockOnly] = offVal
        env[FLAGS.citationNav] = offVal
        env[FLAGS.dialogFocus] = offVal
        env[FLAGS.silentPublish] = offVal
      }

      const capture = async (sourceOverrides) => {
        const h = createViewerHarness({ env, initialHash: '#/2', sourceOverrides })
        const { PublishedViewer } = h.load(VIEWER_FILE)
        const { PublishedQaPanel } = h.load(QA_PANEL_FILE)
        const props = makeViewerProps({ qaEnabled: true })
        const staticHtml = renderToStaticMarkup(React.createElement(PublishedViewer, props))

        const v = h.mount(PublishedViewer, props)
        await v.settle()

        const iframe0 = v.find((n) => n.type === 'iframe')
        const headerLabels = getHeaderButtons(v).map((b) => ({
          title: b.props?.title ?? null,
          ariaLabel: b.props?.['aria-label'] ?? null,
        }))

        const presentBtn = getHeaderButtons(v).find((b) => b.props?.title === 'Present this deck')
        const hasNarratedPresent = Boolean(presentBtn)

        h.navigateHash('#/1')
        const qaOrHelper = v.find(
          (n) => n.type === PublishedQaPanel || n.type?.displayName === 'CompanionQaHelper',
        )
        qaOrHelper.props.onCiteSlide(3)
        v.render()
        const srcAfterCite = v.find((n) => n.type === 'iframe').props.src

        if (presentBtn) {
          presentBtn.props.onClick()
          await v.settle()
        }
        const presenterRendered = Boolean(v.findMaybe((n) => n.type?.displayName === 'PublishedPresenter'))

        const snap = {
          staticHtml,
          initialSrc: iframe0.props.src,
          hasRef: Boolean(iframe0.props.ref),
          hasOnLoad: Boolean(iframe0.props.onLoad),
          headerLabels,
          hasNarratedPresent,
          presenterRendered,
          narrationFetchCount: h.narrationFetches().length,
          windowListenerCount: h.windowListenerCount,
          timersCount: h.timersCount,
          postedCount: h.postedMessages.length,
          pushStateCount: h.pushStateCalls.length,
          srcAfterCite,
        }
        v.unmount()
        return snap
      }

      const headSnap = await capture({})
      const baseSnap = await capture({ [VIEWER_FILE]: baseViewerSrc })
      const tag = `${variant.label}, val=${JSON.stringify(offVal)}`
      deepEq(headSnap, baseSnap, `ALL-OFF parity vs b842a39f (${tag})`)
      eq(headSnap.narrationFetchCount, 1, `ALL-OFF preserves narration manifest fetch (${tag})`)
      eq(headSnap.hasNarratedPresent, true, `ALL-OFF preserves narrated Present button (${tag})`)
      eq(headSnap.presenterRendered, true, `ALL-OFF preserves PublishedPresenter mount (${tag})`)
      eq(headSnap.windowListenerCount, 0, `ALL-OFF attaches 0 window listeners (${tag})`)
      eq(headSnap.postedCount, 0, `ALL-OFF sends 0 postMessages (${tag})`)
      eq(headSnap.pushStateCount, 0, `ALL-OFF calls 0 pushStates (${tag})`)
    }
  }
})

console.log(
  `\nSUMMARY: ${sectionsPassed} sections passed, ${sectionsFailed.length} failed; ${assertions} assertions`,
)
if (sectionsFailed.length > 0) {
  process.exit(1)
}
