// Block A Piece 013 — published_slow_download
// Offline fixture proof for:
//   1. app/api/publish/[slug]/download/[format]/route.ts
//      - 44-second simulated PPTX conversion succeeds under the 280s upstream timeout
//      - request cancellation (req.signal) joins with the 280s upstream timeout and aborts fetch
//      - 280s upstream timeout expiry aborts fetch and returns 504 JSON
//      - existing passcode, format, revoked, and allowPdf/allowPptx checks stay intact
//   2. components/published-viewer.tsx
//      - intercepts both PDF & PPTX links (preventDefault, same-origin fetch once)
//      - shows "Preparing download…" and disables repeat clicks during a simulated 44s wait
//      - validates status (200) and MIME (exact PDF/PPTX) + non-empty blob before offering visible Save link
//      - keeps errors (502, 504 HTML, wrong MIME, empty blob, network error, 401 expiry, 404 revoked) inline
//        on the exact same slide with a Retry action
//      - revokes old blob URLs on replacement, dismiss, owner change, and unmount
// Run: node scripts/test-published-slow-download.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import React from 'react'
import * as jsx from 'react/jsx-runtime'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

const nodes = (tree) =>
  Array.isArray(tree)
    ? tree.flatMap(nodes)
    : !tree || typeof tree !== 'object'
      ? []
      : [tree, ...nodes(tree.props?.children)]

const rawTextOf = (tree) =>
  Array.isArray(tree)
    ? tree.map(rawTextOf).join(' ')
    : typeof tree === 'string' || typeof tree === 'number'
      ? String(tree)
      : tree && typeof tree === 'object'
        ? rawTextOf(tree.props?.children)
        : ''

const textOf = (tree) => rawTextOf(tree).replace(/\s+/g, ' ').trim()

const defer = () => {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const PDF_MIME = 'application/pdf'
const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

function makeTrackedStream(chunks, { onPull } = {}) {
  const queue = chunks.map((chunk) =>
    chunk instanceof Uint8Array
      ? chunk
      : typeof chunk === 'string'
        ? new TextEncoder().encode(chunk)
        : new Uint8Array(chunk)
  )
  const tracker = {
    cancelled: false,
    cancelCount: 0,
    cancelReason: undefined,
    chunksRead: 0,
    fullyConsumed: false,
  }
  const stream = new ReadableStream({
    async pull(controller) {
      if (onPull) await onPull(tracker.chunksRead)
      if (queue.length === 0) {
        tracker.fullyConsumed = true
        controller.close()
        return
      }
      tracker.chunksRead += 1
      controller.enqueue(queue.shift())
    },
    cancel(reason) {
      tracker.cancelled = true
      tracker.cancelCount += 1
      tracker.cancelReason = reason
    },
  }, { highWaterMark: 0 })
  return { stream, tracker }
}

function compileTs(source, filename, isTsx = false) {
  const out = ts.transpileModule(source, {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      ...(isTsx ? { jsx: ts.JsxEmit.ReactJSX } : {}),
      esModuleInterop: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(
    (d) => d.category === ts.DiagnosticCategory.Error
  )
  assert.equal(errors.length, 0, `TS error in ${filename}: ${JSON.stringify(errors)}`)
  return out.outputText
}

// ---------------------------------------------------------------------------
// 1. Server route harness: app/api/publish/[slug]/download/[format]/route.ts
// ---------------------------------------------------------------------------
function loadDownloadRoute({
  deck,
  cookie,
  fetcher,
  abortSignalApi = AbortSignal,
  realResponse = false,
} = {}) {
  const routeFile = 'app/api/publish/[slug]/download/[format]/route.ts'
  const baseDeck = {
    id: 'pub-northstar',
    slug: 'northstar-q4',
    title: 'Northstar Solar Q4 Operations',
    userId: 'user-synthetic-1',
    revokedAt: null,
    visibility: 'public',
    passcodeHash: null,
    allowPdf: true,
    allowPptx: true,
    snapshotPresentationId: 'snap-northstar-13',
    slideCount: 13,
    ...deck,
  }

  class ServiceUrlConfigError extends Error {
    constructor(message, code = 'SERVICE_URL_NOT_CONFIGURED') {
      super(message)
      this.code = code
    }
  }
  class FakeNextResponse {
    constructor(body, init = {}) {
      this.body = body
      this.status = init.status ?? 200
      this.headers = new Headers(init.headers ?? {})
    }
    static json(data, init = {}) {
      return new FakeNextResponse(data, {
        ...init,
        headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      })
    }
  }
  class RealNextResponse extends Response {
    static json(data, init = {}) {
      const headers = new Headers(init.headers ?? {})
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/json')
      }
      return new RealNextResponse(JSON.stringify(data), {
        ...init,
        headers,
      })
    }
  }

  const passcodeMod = { exports: {} }
  vm.runInNewContext(
    compileTs(read('lib/publish/passcode.ts'), 'lib/publish/passcode.ts'),
    {
      module: passcodeMod,
      exports: passcodeMod.exports,
      require: (id) => {
        if (id === 'crypto' || id === 'node:crypto') return crypto
        throw new Error(`Unexpected passcode import: ${id}`)
      },
      process: { env: { NEXTAUTH_SECRET: 'synthetic-test-secret-013' } },
      Buffer,
      console,
    }
  )

  const deps = {
    '@/lib/service-url': { ServiceUrlConfigError },
    'next/server': {
      NextRequest: class {},
      NextResponse: realResponse ? RealNextResponse : FakeNextResponse,
    },
    'next/headers': {
      cookies: async () => ({
        get: (name) =>
          cookie && name === passcodeMod.exports.unlockCookieName(baseDeck.slug)
            ? { value: cookie }
            : undefined,
      }),
    },
    '@/lib/prisma': {
      prisma: {
        publishedDeck: { findUnique: async () => (deck === null ? null : baseDeck) },
      },
    },
    '@/lib/publish/passcode': passcodeMod.exports,
    '@/lib/export-view-only': { withExportViewOnly: (p) => p },
    '@/lib/downloads-access-token': { mintSupabaseAccessToken: () => null },
    '@/lib/publish/service-urls': {
      getDownloadServiceUrl: () => 'https://downloads.synthetic.invalid',
      getPublicLayoutBaseUrl: () => 'https://layout.synthetic.invalid',
    },
  }

  const mod = { exports: {} }
  const loggedErrors = []
  vm.runInNewContext(compileTs(read(routeFile), routeFile), {
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (id in deps) return deps[id]
      throw new Error(`Unexpected route import: ${id}`)
    },
    process: { env: {} },
    console: {
      log() {},
      warn() {},
      error: (...args) => loggedErrors.push(args.join(' ')),
    },
    URL,
    Headers,
    Response,
    Blob,
    ReadableStream,
    Uint8Array,
    ArrayBuffer,
    AbortController,
    AbortSignal: abortSignalApi,
    Date,
    fetch: fetcher,
  })
  return {
    GET: mod.exports.GET,
    passcode: passcodeMod.exports,
    loggedErrors,
  }
}

// ---------------------------------------------------------------------------
// 2. Client viewer harness: components/published-viewer.tsx
// ---------------------------------------------------------------------------
function mountPublishedViewer({
  props = {},
  fetcher,
  studio = true,
} = {}) {
  let active = null
  let blobCounter = 0
  const calls = []
  const createdBlobUrls = []
  const revokedBlobUrls = []
  const listeners = new Map()

  const document = {
    fullscreenElement: null,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set())
      listeners.get(type).add(fn)
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn)
    },
    exitFullscreen: async () => {},
  }

  const FakeURL = class extends URL {
    static createObjectURL(blob) {
      const url = `blob:synthetic-${++blobCounter}`
      createdBlobUrls.push({ url, blob })
      return url
    }
    static revokeObjectURL(url) {
      revokedBlobUrls.push(url)
    }
  }

  const react = {
    ...React,
    useState: (initial) => active.useState(initial),
    useRef: (initial) => active.useRef(initial),
    useEffect: (fn, deps) => active.effect(fn, deps),
    useLayoutEffect: (fn, deps) => active.effect(fn, deps),
    useMemo: (fn, deps) => active.memo(fn, deps),
    useCallback: (fn, deps) => active.memo(() => fn, deps),
  }

  const stubs = {
    react,
    'react/jsx-runtime': jsx,
    'next/link': { __esModule: true, default: 'Link' },
    'lucide-react': new Proxy({}, { get: (_, name) => `icon-${String(name)}` }),
    '@/components/published-presenter': { PublishedPresenter: 'PublishedPresenter' },
    '@/components/ui/dropdown-menu': {
      DropdownMenu: 'DropdownMenu',
      DropdownMenuContent: 'DropdownMenuContent',
      DropdownMenuTrigger: 'DropdownMenuTrigger',
      DropdownMenuItem: 'DropdownMenuItem',
    },
    '@/components/published-qa-panel': {
      PublishedQaPanel: 'PublishedQaPanel',
      useUnreadThreadCount: () => 0,
    },
    '@/lib/studio-comp3-floating-tile': { STUDIO_COMP3_FLOATING_TILE_ENABLED: false },
    '@/components/publish/floating-presenter-tile': {
      FloatingPresenterTile: 'FloatingPresenterTile',
    },
    '@/lib/studio-comp4-helper-qa': {
      STUDIO_COMP4_HELPER_QA_ENABLED: false,
      shouldUseCompanionQaHelper: () => false,
    },
    '@/components/publish/companion-qa-helper': {
      CompanionQaHelper: 'CompanionQaHelper',
    },
  }

  const context = vm.createContext({
    console,
    URL: FakeURL,
    Headers,
    Blob,
    AbortController,
    AbortSignal,
    Error,
    Date,
    document,
    window: {
      location: { origin: 'https://viewer.synthetic.invalid' },
      URL: FakeURL,
    },
    process: { env: { NEXT_PUBLIC_STUDIO_V4_SHELL: studio ? 'true' : 'false' } },
    fetch: async (url, options) => {
      calls.push({ url, options })
      return fetcher(url, options)
    },
  })

  const viewerFile = 'components/published-viewer.tsx'
  const mod = { exports: {} }
  vm.runInContext(
    `(function(module,exports,require){${compileTs(read(viewerFile), viewerFile, true)}\n})`,
    context,
    { filename: viewerFile }
  )(mod, mod.exports, (id) => {
    if (id in stubs) return stubs[id]
    if (id.endsWith('.css')) return {}
    throw new Error(`Unexpected viewer import: ${id}`)
  })

  const PublishedViewer = mod.exports.PublishedViewer
  const initialProps = {
    title: 'Northstar Solar Q4 Operations',
    slug: 'northstar-q4',
    layoutBaseUrl: 'https://layout.synthetic.invalid',
    snapshotPresentationId: 'snap-northstar-13',
    slideCount: 13,
    allowPdf: true,
    allowPptx: true,
    ownerName: 'Operations Team',
    qaEnabled: true,
    initialFaq: [],
    ...props,
  }

  let cursor = 0
  const slots = []
  const pending = []
  let dirty = false
  let currentProps = initialProps
  let tree = null
  let unmounted = false
  let lateWrites = 0

  const same = (a, b) =>
    a?.length === b?.length && a?.every((v, i) => Object.is(v, b[i]))

  const scope = {
    useState(initial) {
      const i = cursor++
      if (!slots[i]) {
        slots[i] = { value: typeof initial === 'function' ? initial() : initial }
      }
      return [
        slots[i].value,
        (update) => {
          if (unmounted) lateWrites += 1
          const next =
            typeof update === 'function' ? update(slots[i].value) : update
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
        pending.push(() => {
          slot.cleanup?.()
          slot.cleanup = fn()
        })
      }
    },
  }

  function render(nextProps = currentProps) {
    assert.ok(!unmounted, 'cannot render unmounted component')
    currentProps = nextProps
    let loops = 0
    do {
      dirty = false
      cursor = 0
      active = scope
      tree = PublishedViewer(currentProps)
      while (pending.length) pending.shift()()
      active = null
      assert.ok(++loops < 25, 'render/effect loop')
    } while (dirty || pending.length)
    return tree
  }

  render()

  return {
    render,
    async settle() {
      for (let i = 0; i < 8; i += 1) {
        await new Promise((done) => setImmediate(done))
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
    get lateWrites() {
      return lateWrites
    },
    calls,
    createdBlobUrls,
    revokedBlobUrls,
    find(fn) {
      return nodes(tree).find(fn)
    },
    findAll(fn) {
      return nodes(tree).filter(fn)
    },
    downloadLink(format) {
      return this.find(
        (n) =>
          n.type === 'a' &&
          n.props?.href === `/api/publish/${currentProps.slug}/download/${format}`
      )
    },
    clickDownload(format) {
      const link = this.downloadLink(format)
      assert.ok(link, `expected ${format} download link`)
      let prevented = false
      link.props.onClick({
        preventDefault() {
          prevented = true
        },
      })
      if (dirty && !unmounted) render()
      return { prevented }
    },
    iframeSrc() {
      const frame = this.find((n) => n.type === 'iframe')
      assert.ok(frame, 'expected slide iframe')
      return frame.props.src
    },
  }
}

// ---------------------------------------------------------------------------
// Simulated virtual clock helper (0ms wall time for 44s & 280s checks)
// ---------------------------------------------------------------------------
function createVirtualClock() {
  let nowMs = 0
  const tasks = []
  return {
    get now() {
      return nowMs
    },
    schedule(delayMs, fn) {
      const task = { at: nowMs + delayMs, fn, cancelled: false }
      tasks.push(task)
      return () => {
        task.cancelled = true
      }
    },
    advanceBy(ms) {
      nowMs += ms
      tasks.sort((a, b) => a.at - b.at)
      while (tasks.length && tasks[0].at <= nowMs) {
        const next = tasks.shift()
        if (!next.cancelled) next.fn()
      }
    },
  }
}

let passed = 0
async function test(name, fn) {
  await fn()
  passed += 1
  console.log(`PASS [${passed}]: ${name}`)
}

// ===========================================================================
// SERVER ROUTE TESTS
// ===========================================================================

await test('published_slow_download (server): 44s simulated PPTX completes cleanly under 280s timeout', async () => {
  const clock = createVirtualClock()
  const timeoutCalls = []
  const fakeAbortSignal = {
    timeout(ms) {
      timeoutCalls.push(ms)
      const controller = new AbortController()
      clock.schedule(ms, () =>
        controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
      )
      return controller.signal
    },
    any: (signals) => AbortSignal.any(signals),
  }

  let capturedInit = null
  const upstreamDeferred = defer()
  const { GET } = loadDownloadRoute({
    abortSignalApi: fakeAbortSignal,
    fetcher: async (_url, init) => {
      capturedInit = init
      return upstreamDeferred.promise
    },
  })

  const reqController = new AbortController()
  const responsePromise = GET(
    { signal: reqController.signal },
    { params: Promise.resolve({ slug: 'northstar-q4', format: 'pptx' }) }
  )
  await new Promise((r) => setImmediate(r))

  assert.deepEqual(timeoutCalls, [280_000], 'upstream timeout must be 280,000 ms')
  assert.ok(capturedInit?.signal, 'joined signal passed to upstream fetch')
  assert.equal(capturedInit.signal.aborted, false)

  // Simulate 44-second PPTX render (live UAT measured duration)
  clock.advanceBy(44_000)
  assert.equal(capturedInit.signal.aborted, false, '44s must not abort under 280s limit')

  upstreamDeferred.resolve({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': PPTX_MIME }),
    body: makeTrackedStream([[0x50, 0x4b, 0x03, 0x04]]).stream,
    text: async () => '',
  })

  const res = await responsePromise
  assert.equal(res.status, 200)
  assert.equal(res.headers.get('content-type'), PPTX_MIME)
  assert.match(res.headers.get('content-disposition'), /^attachment; filename="Northstar_Solar_Q4_Operations_\d{4}-\d{2}-\d{2}\.pptx"$/)
  assert.equal(res.headers.get('cache-control'), 'no-store')
})

await test('published_slow_download (server): 280s timeout expiry aborts upstream fetch and returns 504', async () => {
  const clock = createVirtualClock()
  const fakeAbortSignal = {
    timeout(ms) {
      const controller = new AbortController()
      clock.schedule(ms, () =>
        controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
      )
      return controller.signal
    },
    any: (signals) => AbortSignal.any(signals),
  }

  let upstreamSignal = null
  const { GET, loggedErrors } = loadDownloadRoute({
    abortSignalApi: fakeAbortSignal,
    fetcher: (_url, init) => {
      upstreamSignal = init.signal
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason))
      })
    },
  })

  const reqController = new AbortController()
  const responsePromise = GET(
    { signal: reqController.signal },
    { params: Promise.resolve({ slug: 'northstar-q4', format: 'pptx' }) }
  )
  await new Promise((r) => setImmediate(r))

  clock.advanceBy(279_999)
  assert.equal(upstreamSignal.aborted, false, 'still running at 279.999s')

  clock.advanceBy(1)
  assert.equal(upstreamSignal.aborted, true, 'must abort at 280s')
  assert.equal(upstreamSignal.reason?.name, 'TimeoutError')

  const res = await responsePromise
  assert.equal(res.status, 504)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.match(res.body.error, /Timed out generating PPTX/i)
  assert.equal(loggedErrors.length, 0, 'clean timeout should not log 500 stack')
})

await test('published_slow_download (server): client request cancellation aborts upstream fetch cleanly', async () => {
  let upstreamSignal = null
  const { GET, loggedErrors } = loadDownloadRoute({
    fetcher: (_url, init) => {
      upstreamSignal = init.signal
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(init.signal.reason))
      })
    },
  })

  const reqController = new AbortController()
  const responsePromise = GET(
    { signal: reqController.signal },
    { params: Promise.resolve({ slug: 'northstar-q4', format: 'pdf' }) }
  )
  await new Promise((r) => setImmediate(r))
  assert.equal(upstreamSignal.aborted, false)

  reqController.abort(new DOMException('Client disconnected', 'AbortError'))
  assert.equal(upstreamSignal.aborted, true, 'upstream fetch signal aborts on client cancel')

  const res = await responsePromise
  assert.equal(res.status, 499)
  assert.equal(res.headers.get('cache-control'), 'no-store')
  assert.equal(loggedErrors.length, 0)
})

await test('published_slow_download (server): pre-aborted request and existing passcode/format/snapshot gates stay enforced', async () => {
  let fetchCount = 0
  const spyFetch = async (_url, init) => {
    fetchCount += 1
    const accept = init?.headers?.Accept ?? PDF_MIME
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': accept }),
      body: makeTrackedStream([[1, 2, 3]]).stream,
      text: async () => '',
    }
  }

  // Pre-aborted request performs zero upstream calls.
  {
    const { GET } = loadDownloadRoute({ fetcher: spyFetch })
    const aborted = new AbortController()
    aborted.abort()
    const res = await GET(
      { signal: aborted.signal },
      { params: Promise.resolve({ slug: 'northstar-q4', format: 'pdf' }) }
    )
    assert.equal(res.status, 499)
    assert.equal(fetchCount, 0)
  }

  // Unsupported format -> 400
  {
    const { GET } = loadDownloadRoute({ fetcher: spyFetch })
    const res = await GET({}, { params: Promise.resolve({ slug: 'northstar-q4', format: 'docx' }) })
    assert.equal(res.status, 400)
    assert.equal(fetchCount, 0)
  }

  // Restricted deck without valid cookie -> 401
  {
    const { GET } = loadDownloadRoute({
      deck: { visibility: 'restricted', passcodeHash: 'synthetic-hash' },
      cookie: 'expired-or-wrong-cookie',
      fetcher: spyFetch,
    })
    const res = await GET({}, { params: Promise.resolve({ slug: 'northstar-q4', format: 'pdf' }) })
    assert.equal(res.status, 401)
    assert.equal(fetchCount, 0)
  }

  // Restricted deck with valid HMAC unlock cookie -> 200
  {
    const probe = loadDownloadRoute({ fetcher: spyFetch })
    const validCookie = probe.passcode.unlockCookieValue('northstar-q4', 'synthetic-hash')
    const { GET } = loadDownloadRoute({
      deck: { visibility: 'restricted', passcodeHash: 'synthetic-hash' },
      cookie: validCookie,
      fetcher: spyFetch,
    })
    const res = await GET({}, { params: Promise.resolve({ slug: 'northstar-q4', format: 'pdf' }) })
    assert.equal(res.status, 200)
    assert.equal(fetchCount, 1)
  }

  // Disabled format -> 403
  {
    const { GET } = loadDownloadRoute({
      deck: { allowPptx: false },
      fetcher: spyFetch,
    })
    const res = await GET({}, { params: Promise.resolve({ slug: 'northstar-q4', format: 'pptx' }) })
    assert.equal(res.status, 403)
    assert.equal(fetchCount, 1)
  }

  // Upstream non-OK -> 502 with Cache-Control: no-store and cancelled body
  {
    const failedBody = makeTrackedStream(['boom'])
    const { GET } = loadDownloadRoute({
      fetcher: async () => ({
        ok: false,
        status: 500,
        headers: new Headers({ 'content-type': 'text/plain' }),
        body: failedBody.stream,
        text: async () => 'boom',
      }),
    })
    const res = await GET({}, { params: Promise.resolve({ slug: 'northstar-q4', format: 'pdf' }) })
    assert.equal(res.status, 502)
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.equal(res.headers.get('content-disposition'), null)
    assert.equal(failedBody.tracker.cancelled, true, 'rejected upstream body must be cancelled')
    assert.match(res.body.error, /Failed to generate PDF/i)
  }
})

// ===========================================================================
// CLIENT PUBLISHEDVIEWER TESTS
// ===========================================================================

await test('published_slow_download (viewer): 44s slow PPTX shows Preparing download…, disables repeats, validates MIME, offers visible Save link once, and keeps same slide', async () => {
  const clock = createVirtualClock()
  const downloadResponse = defer()
  const viewer = mountPublishedViewer({
    fetcher: async (url) => {
      if (url.startsWith('/api/narration/manifest')) {
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) }
      }
      return downloadResponse.promise
    },
  })
  await viewer.settle()

  // Jump to slide 3 (#/2) so we prove the exact same slide remains throughout.
  const qaPanel = viewer.find((n) => n.type === 'PublishedQaPanel')
  qaPanel.props.onCiteSlide(3)
  viewer.render()
  assert.equal(
    viewer.iframeSrc(),
    'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/2'
  )

  // Click PPTX link: must intercept navigation, close dropdown menu, and start exactly 1 same-origin fetch.
  const menuBefore = viewer.find((n) => n.type === 'DropdownMenu')
  assert.ok(menuBefore && typeof menuBefore.props.onOpenChange === 'function')
  menuBefore.props.onOpenChange(true)
  viewer.render()
  assert.equal(viewer.find((n) => n.type === 'DropdownMenu').props.open, true)

  const click1 = viewer.clickDownload('pptx')
  assert.equal(click1.prevented, true, 'must prevent default anchor navigation')
  await viewer.settle()
  assert.equal(
    viewer.find((n) => n.type === 'DropdownMenu').props.open,
    false,
    'dropdown menu must close immediately when download starts so body pointer lock is released'
  )

  const dlCalls = () =>
    viewer.calls.filter((c) => c.url.startsWith('/api/publish/northstar-q4/download/'))
  assert.equal(dlCalls().length, 1)
  assert.equal(dlCalls()[0].url, '/api/publish/northstar-q4/download/pptx')
  assert.equal(dlCalls()[0].options.method, 'GET')
  assert.equal(dlCalls()[0].options.credentials, 'same-origin')
  assert.equal(dlCalls()[0].options.headers.Accept, PPTX_MIME)
  assert.ok(dlCalls()[0].options.signal instanceof AbortSignal)

  // Shows "Preparing download…" and disables trigger & menu items.
  assert.ok(
    textOf(viewer.tree).includes('Preparing download…'),
    'must display "Preparing download…"'
  )
  const triggerBtn = viewer.find(
    (n) => n.type === 'button' && textOf(n).includes('Preparing download…')
  )
  assert.equal(triggerBtn.props.disabled, true, 'trigger must be disabled while preparing')
  const menuItems = viewer.findAll((n) => n.type === 'DropdownMenuItem')
  assert.ok(menuItems.length === 2 && menuItems.every((m) => m.props.disabled === true))

  // Repeat clicks during the 44-second wait do NOT trigger extra fetches or navigate.
  clock.advanceBy(15_000)
  const repeatPptx = viewer.clickDownload('pptx')
  const repeatPdf = viewer.clickDownload('pdf')
  assert.equal(repeatPptx.prevented, true)
  assert.equal(repeatPdf.prevented, true)
  await viewer.settle()
  assert.equal(dlCalls().length, 1, 'repeats must be disabled while preparing')

  // Complete after 44,000 ms total with valid PPTX status & MIME.
  clock.schedule(29_000, () => {
    const pptxBytes = new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], {
      type: PPTX_MIME,
    })
    downloadResponse.resolve({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': PPTX_MIME,
        'content-disposition':
          'attachment; filename="Northstar_Solar_Q4_Operations_2026-12-31.pptx"',
      }),
      blob: async () => pptxBytes,
    })
  })
  clock.advanceBy(29_000)
  assert.equal(clock.now, 44_000)
  await viewer.settle()

  // Same slide stayed intact; visible Save link offered backed by 1 blob URL.
  assert.equal(
    viewer.iframeSrc(),
    'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/2'
  )
  assert.equal(viewer.createdBlobUrls.length, 1)
  const saveLink = viewer.find(
    (n) => n.type === 'a' && n.props?.['data-published-download-save'] === 'pptx'
  )
  assert.ok(saveLink, 'visible Save PPTX link must render after validation')
  assert.equal(saveLink.props.href, 'blob:synthetic-1')
  assert.equal(
    saveLink.props.download,
    'Northstar_Solar_Q4_Operations_2026-12-31.pptx'
  )
  assert.ok(textOf(saveLink).includes('Save PPTX'))
  assert.equal(dlCalls().length, 1, 'file fetched exactly once')

  viewer.unmount()
  assert.deepEqual(
    viewer.revokedBlobUrls,
    ['blob:synthetic-1'],
    'blob URL must be revoked on unmount'
  )
})

await test('published_slow_download (viewer): revokes old blob URL on replacement, dismiss, and unmount', async () => {
  let nextPayload = {
    mime: PDF_MIME,
    filename: 'Northstar_Q4.pdf',
  }
  const viewer = mountPublishedViewer({
    fetcher: async (url) => {
      if (url.startsWith('/api/narration/manifest')) {
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) }
      }
      const { mime, filename } = nextPayload
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          'content-type': mime,
          'content-disposition': `attachment; filename="${filename}"`,
        }),
        blob: async () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: mime }),
      }
    },
  })
  await viewer.settle()

  // First download -> blob:synthetic-1
  viewer.clickDownload('pdf')
  await viewer.settle()
  assert.equal(viewer.createdBlobUrls.length, 1)
  assert.deepEqual(viewer.revokedBlobUrls, [])

  // Second download replaces first -> blob:synthetic-1 immediately revoked, blob:synthetic-2 created
  nextPayload = { mime: PPTX_MIME, filename: 'Northstar_Q4.pptx' }
  viewer.clickDownload('pptx')
  await viewer.settle()
  assert.equal(viewer.createdBlobUrls.length, 2)
  assert.deepEqual(
    viewer.revokedBlobUrls,
    ['blob:synthetic-1'],
    'old blob URL must be revoked on replacement'
  )

  // Dismiss revokes blob:synthetic-2
  const dismissBtn = viewer.find(
    (n) => n.type === 'button' && n.props?.['aria-label'] === 'Dismiss download notice'
  )
  assert.ok(dismissBtn)
  dismissBtn.props.onClick()
  viewer.render()
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1', 'blob:synthetic-2'])

  // Third download -> unmount revokes blob:synthetic-3
  nextPayload = { mime: PDF_MIME, filename: 'Northstar_Q4_again.pdf' }
  viewer.clickDownload('pdf')
  await viewer.settle()
  assert.equal(viewer.createdBlobUrls.length, 3)
  viewer.unmount()
  assert.deepEqual(viewer.revokedBlobUrls, [
    'blob:synthetic-1',
    'blob:synthetic-2',
    'blob:synthetic-3',
  ])
})

await test('published_slow_download (viewer): failure, wrong MIME, empty blob, and 401/404 expiry keep the same slide with inline error and working Retry', async () => {
  const queue = [
    // 1. 504 proxy HTML timeout
    async () => ({
      ok: false,
      status: 504,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      text: async () => '<html><body>504 GATEWAY_TIMEOUT</body></html>',
    }),
    // 2. 200 OK with wrong MIME (e.g. HTML login/error page)
    async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      blob: async () => new Blob(['<html>Sign in</html>'], { type: 'text/html' }),
    }),
    // 3. 200 OK with 0-byte empty blob
    async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      blob: async () => new Blob([], { type: PPTX_MIME }),
    }),
    // 4. 401 passcode unlock cookie expiry (JSON error)
    async () => ({
      ok: false,
      status: 401,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        error: 'This deck is passcode-protected. Unlock it first.',
      }),
    }),
    // 5. 404 deck revoked/expired
    async () => ({
      ok: false,
      status: 404,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ error: 'Published deck not found' }),
    }),
    // 6. Network failure
    async () => {
      throw new TypeError('Failed to fetch')
    },
    // 7. Retry succeeds!
    async () => ({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': PPTX_MIME,
        'content-disposition': 'attachment; filename="Northstar_Retry_OK.pptx"',
      }),
      blob: async () =>
        new Blob([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], { type: PPTX_MIME }),
    }),
  ]

  const viewer = mountPublishedViewer({
    fetcher: async (url) => {
      if (url.startsWith('/api/narration/manifest')) {
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) }
      }
      const next = queue.shift()
      assert.ok(next, 'unexpected extra download fetch')
      return next()
    },
  })
  await viewer.settle()

  // Move to slide 5 (#/4)
  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(5)
  viewer.render()
  const expectedSlideUrl =
    'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/4'
  assert.equal(viewer.iframeSrc(), expectedSlideUrl)

  const expectedFragments = [
    /took too long/i,
    /valid PPTX file/i,
    /valid PPTX file/i,
    /passcode-protected/i,
    /Published deck not found/i,
    /Could not reach the download service/i,
  ]

  // Trigger initial click, then use the Retry button for every subsequent case.
  viewer.clickDownload('pptx')
  await viewer.settle()

  for (let i = 0; i < expectedFragments.length; i += 1) {
    assert.equal(viewer.iframeSrc(), expectedSlideUrl, `slide unchanged on case ${i + 1}`)
    assert.equal(viewer.createdBlobUrls.length, 0, `no blob URL on failure case ${i + 1}`)
    const alertNode = viewer.find(
      (n) => n.props?.role === 'alert' && n.props?.['data-published-download-state'] === 'error'
    )
    assert.ok(alertNode, `inline error alert shown on case ${i + 1}`)
    const alertText = textOf(alertNode)
    assert.match(alertText, expectedFragments[i], `error copy on case ${i + 1}: ${alertText}`)
    assert.equal(alertText.includes('<html>'), false, 'never show raw HTML error body')

    const retryBtn = viewer.find(
      (n) => n.type === 'button' && n.props?.['data-published-download-retry'] === 'pptx'
    )
    assert.ok(retryBtn, `Retry button shown on case ${i + 1}`)

    // Click Retry to advance to next scenario (ending on success).
    retryBtn.props.onClick()
    await viewer.settle()
  }

  // Final Retry succeeded cleanly while staying on slide 5 (#/4)!
  assert.equal(viewer.iframeSrc(), expectedSlideUrl)
  assert.equal(viewer.createdBlobUrls.length, 1)
  const saveLink = viewer.find(
    (n) => n.type === 'a' && n.props?.['data-published-download-save'] === 'pptx'
  )
  assert.ok(saveLink)
  assert.equal(saveLink.props.download, 'Northstar_Retry_OK.pptx')

  viewer.unmount()
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1'])
})

await test('published_slow_download (viewer): unmount during slow download aborts fetch with zero late writes or leaked blobs', async () => {
  const slow = defer()
  let capturedSignal = null
  const viewer = mountPublishedViewer({
    fetcher: async (url, options) => {
      if (url.startsWith('/api/narration/manifest')) {
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) }
      }
      capturedSignal = options.signal
      return slow.promise
    },
  })
  await viewer.settle()

  viewer.clickDownload('pdf')
  await viewer.settle()
  assert.equal(capturedSignal.aborted, false)

  viewer.unmount()
  assert.equal(capturedSignal.aborted, true, 'unmount must abort in-flight download')

  // Even if an underlying promise resolves late after unmount, zero writes and zero blobs.
  slow.resolve({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': PDF_MIME }),
    blob: async () => new Blob([new Uint8Array([1, 2, 3])], { type: PDF_MIME }),
  })
  await new Promise((r) => setImmediate(r))
  assert.equal(viewer.lateWrites, 0)
  assert.equal(viewer.createdBlobUrls.length, 0)
})

await test('published_slow_download (viewer): slug change revokes active blob URL, aborts in-flight PDF, and resets state immediately', async () => {
  const viewer = mountPublishedViewer({
    fetcher: async (url) => {
      if (url.startsWith('/api/narration/manifest')) {
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) }
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers({
          'content-type': PDF_MIME,
          'content-disposition': 'attachment; filename="Northstar_Q4.pdf"',
        }),
        blob: async () => new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: PDF_MIME }),
      }
    },
  })
  await viewer.settle()

  const clickPdf = viewer.clickDownload('pdf')
  assert.equal(clickPdf.prevented, true)
  await viewer.settle()
  assert.equal(viewer.createdBlobUrls.length, 1)
  assert.ok(viewer.find((n) => n.type === 'a' && n.props?.['data-published-download-save'] === 'pdf'))

  // Switch slug -> old blob URL revoked immediately and Save link cleared for new deck
  viewer.render({
    title: 'Second Synthetic Deck',
    slug: 'second-deck',
    layoutBaseUrl: 'https://layout.synthetic.invalid',
    snapshotPresentationId: 'snap-second-2',
    slideCount: 2,
    allowPdf: true,
    allowPptx: true,
    ownerName: 'Operations Team',
    qaEnabled: true,
    initialFaq: [],
  })
  await viewer.settle()
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1'])
  assert.equal(
    viewer.find((n) => n.type === 'a' && n.props?.['data-published-download-save']),
    undefined
  )
  viewer.unmount()
})

await test('published_slow_download (viewer): non-JSON 401 expiry and 403 disabled show plain inline copy', async () => {
  const responses = [
    { ok: false, status: 401, headers: new Headers({ 'content-type': 'text/plain' }), text: async () => 'Unauthorized' },
    { ok: false, status: 403, headers: new Headers({ 'content-type': 'text/plain' }), text: async () => 'Forbidden' },
  ]
  const viewer = mountPublishedViewer({
    fetcher: async (url) => {
      if (url.startsWith('/api/narration/manifest')) {
        return { ok: false, status: 404, headers: new Headers(), json: async () => ({}) }
      }
      return responses.shift()
    },
  })
  await viewer.settle()

  viewer.clickDownload('pdf')
  await viewer.settle()
  assert.match(textOf(viewer.find((n) => n.props?.role === 'alert')), /Access expired/i)

  viewer.find((n) => n.props?.['data-published-download-retry'] === 'pdf').props.onClick()
  await viewer.settle()
  assert.match(textOf(viewer.find((n) => n.props?.role === 'alert')), /PDF download is disabled/i)
  viewer.unmount()
})

// ===========================================================================
// REAL PROXY -> PUBLISHEDVIEWER INTEGRATION TESTS (Repair 013)
// Wires the actual app/api/publish/[slug]/download/[format]/route.ts handler
// directly into the actual components/published-viewer.tsx component using
// real Web Response + ReadableStream instances.
// ===========================================================================

function mountProxyToViewer({
  upstreamFetcher,
  deck,
  cookie,
  abortSignalApi = AbortSignal,
  viewerProps = {},
} = {}) {
  const upstreamCalls = []
  const proxyResponses = []
  const route = loadDownloadRoute({
    deck,
    cookie,
    abortSignalApi,
    realResponse: true,
    fetcher: async (url, init) => {
      upstreamCalls.push({ url, init })
      return upstreamFetcher(url, init)
    },
  })

  const viewer = mountPublishedViewer({
    props: viewerProps,
    fetcher: async (url, options = {}) => {
      if (url.startsWith('/api/narration/manifest')) {
        return new Response('{}', {
          status: 404,
          headers: { 'content-type': 'application/json' },
        })
      }
      const match = /^\/api\/publish\/([^/]+)\/download\/([^/?#]+)$/.exec(url)
      assert.ok(match, `unexpected viewer fetch URL: ${url}`)
      const [, slug, format] = match
      const res = await route.GET(
        { signal: options.signal },
        { params: Promise.resolve({ slug, format }) }
      )
      proxyResponses.push({ slug, format, response: res })
      return res
    },
  })

  return {
    viewer,
    route,
    upstreamCalls,
    proxyResponses,
  }
}

function assertRejectedProxyResponse(res, format) {
  assert.equal(res.status, 502, `expected 502 for rejected ${format} upstream`)
  assert.equal(
    res.headers.get('cache-control'),
    'no-store',
    '502 rejection must set Cache-Control: no-store'
  )
  assert.equal(
    res.headers.get('content-disposition'),
    null,
    '502 rejection must omit Content-Disposition binary header'
  )
  assert.equal(
    res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase(),
    'application/json',
    '502 rejection must return application/json, never a binary MIME type'
  )
}

function assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl, format, expectedBlobCount = 0 }) {
  assert.equal(viewer.iframeSrc(), expectedSlideUrl, 'must stay on exact same slide')
  assert.equal(viewer.createdBlobUrls.length, expectedBlobCount, 'must not create a Save blob URL')
  assert.equal(
    viewer.find((n) => n.type === 'a' && n.props?.['data-published-download-save']),
    undefined,
    'must not offer a Save link on rejected output'
  )
  const alertNode = viewer.find(
    (n) => n.props?.role === 'alert' && n.props?.['data-published-download-state'] === 'error'
  )
  assert.ok(alertNode, 'inline error alert must be shown')
  const alertText = textOf(alertNode)
  assert.match(alertText, new RegExp(`Failed to generate ${format.toUpperCase()}`, 'i'))
  assert.equal(alertText.includes('<html>'), false, 'must never render upstream HTML')
  const retryBtn = viewer.find(
    (n) => n.type === 'button' && n.props?.['data-published-download-retry'] === format
  )
  assert.ok(retryBtn, `inline Retry ${format.toUpperCase()} button must be shown`)
  return retryBtn
}

await test('proxy -> PublishedViewer [1/7]: upstream HTML 200 cancels body, returns 502 no-store, no Save, same slide, working Retry', async () => {
  const htmlBody = makeTrackedStream(['<html><body>Sign in required</body></html>'])
  const smuggledHtmlBody = makeTrackedStream(['<html><body>Smuggled param</body></html>'])
  const recoveryPptxBody = makeTrackedStream([[0x50, 0x4b, 0x03, 0x04, 0x01]])
  const queue = [
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
      body: htmlBody.stream,
    },
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': `text/html; ${PPTX_MIME}` }),
      body: smuggledHtmlBody.stream,
    },
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: recoveryPptxBody.stream,
    },
  ]
  const { viewer, upstreamCalls, proxyResponses } = mountProxyToViewer({
    upstreamFetcher: async () => queue.shift(),
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(4)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/3'
  assert.equal(viewer.iframeSrc(), slideUrl)

  viewer.clickDownload('pptx')
  await viewer.settle()

  assert.equal(upstreamCalls.length, 1)
  assert.equal(htmlBody.tracker.cancelled, true, 'HTML 200 upstream body must be cancelled')
  assert.equal(htmlBody.tracker.chunksRead, 0, 'rejected HTML body must not be buffered')
  assert.equal(proxyResponses.length, 1)
  assertRejectedProxyResponse(proxyResponses[0].response, 'pptx')
  let retryBtn = assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })

  // Retry against smuggled parameter after semicolon -> still 502, cancelled, no Save
  retryBtn.props.onClick()
  await viewer.settle()
  assert.equal(smuggledHtmlBody.tracker.cancelled, true, 'smuggled Content-Type body must be cancelled')
  assert.equal(smuggledHtmlBody.tracker.chunksRead, 0)
  assertRejectedProxyResponse(proxyResponses[1].response, 'pptx')
  retryBtn = assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })

  // Retry recovers cleanly on valid PPTX while staying on the exact same slide
  retryBtn.props.onClick()
  await viewer.settle()
  assert.equal(upstreamCalls.length, 3)
  assert.equal(proxyResponses[2].response.status, 200)
  assert.equal(viewer.iframeSrc(), slideUrl)
  assert.equal(viewer.createdBlobUrls.length, 1)
  assert.ok(viewer.find((n) => n.type === 'a' && n.props?.['data-published-download-save'] === 'pptx'))
  viewer.unmount()
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1'])
})

await test('proxy -> PublishedViewer [2/7]: upstream 200 with missing Content-Type cancels body, returns 502 no-store, no Save, same slide, Retry', async () => {
  const body = makeTrackedStream([[0x50, 0x4b, 0x03, 0x04]])
  const { viewer, proxyResponses } = mountProxyToViewer({
    upstreamFetcher: async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      body: body.stream,
    }),
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(2)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/1'

  viewer.clickDownload('pptx')
  await viewer.settle()

  assert.equal(body.tracker.cancelled, true, 'missing Content-Type upstream body must be cancelled')
  assert.equal(body.tracker.chunksRead, 0)
  assertRejectedProxyResponse(proxyResponses[0].response, 'pptx')
  assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })
  viewer.unmount()
})

await test('proxy -> PublishedViewer [3/7]: upstream 200 with wrong format (PDF for PPTX and PPTX for PDF) cancels body, returns 502 no-store, no Save, same slide, Retry', async () => {
  const pdfForPptx = makeTrackedStream(['%PDF-1.7 wrong format'])
  const pptxForPdf = makeTrackedStream([[0x50, 0x4b, 0x03, 0x04]])
  const queue = [
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PDF_MIME }),
      body: pdfForPptx.stream,
    },
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: pptxForPdf.stream,
    },
  ]
  const { viewer, proxyResponses } = mountProxyToViewer({
    upstreamFetcher: async () => queue.shift(),
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(6)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/5'

  // PPTX request gets application/pdf -> rejected
  viewer.clickDownload('pptx')
  await viewer.settle()
  assert.equal(pdfForPptx.tracker.cancelled, true, 'wrong-format PDF body for PPTX must be cancelled')
  assert.equal(pdfForPptx.tracker.chunksRead, 0)
  assertRejectedProxyResponse(proxyResponses[0].response, 'pptx')
  assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })

  // PDF request gets PPTX MIME -> rejected
  viewer.clickDownload('pdf')
  await viewer.settle()
  assert.equal(pptxForPdf.tracker.cancelled, true, 'wrong-format PPTX body for PDF must be cancelled')
  assert.equal(pptxForPdf.tracker.chunksRead, 0)
  assertRejectedProxyResponse(proxyResponses[1].response, 'pdf')
  assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pdf' })
  viewer.unmount()
})

await test('proxy -> PublishedViewer [4/7]: upstream 206 Partial Content (plus 202/204) cancels body, returns 502 no-store, no Save, same slide, Retry', async () => {
  const partialBody = makeTrackedStream([[0x50, 0x4b, 0x03, 0x04]])
  const acceptedBody = makeTrackedStream([[0x50, 0x4b, 0x03, 0x04]])
  const queue = [
    {
      ok: true,
      status: 206,
      headers: new Headers({
        'content-type': PPTX_MIME,
        'content-range': 'bytes 0-3/100',
      }),
      body: partialBody.stream,
    },
    {
      ok: true,
      status: 202,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: acceptedBody.stream,
    },
    {
      ok: true,
      status: 204,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: null,
    },
  ]
  const { viewer, proxyResponses } = mountProxyToViewer({
    upstreamFetcher: async () => queue.shift(),
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(3)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/2'

  // 206 Partial Content
  viewer.clickDownload('pptx')
  await viewer.settle()
  assert.equal(partialBody.tracker.cancelled, true, '206 partial body must be cancelled')
  assert.equal(partialBody.tracker.chunksRead, 0)
  assertRejectedProxyResponse(proxyResponses[0].response, 'pptx')
  let retryBtn = assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })

  // 202 Accepted via Retry
  retryBtn.props.onClick()
  await viewer.settle()
  assert.equal(acceptedBody.tracker.cancelled, true, '202 body must be cancelled')
  assert.equal(acceptedBody.tracker.chunksRead, 0)
  assertRejectedProxyResponse(proxyResponses[1].response, 'pptx')
  retryBtn = assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })

  // 204 No Content via Retry
  retryBtn.props.onClick()
  await viewer.settle()
  assertRejectedProxyResponse(proxyResponses[2].response, 'pptx')
  assertViewerInlineRetryNoSave(viewer, { expectedSlideUrl: slideUrl, format: 'pptx' })
  viewer.unmount()
})

await test('proxy -> PublishedViewer [5/7]: upstream 200 with empty output (0-byte stream, empty-chunk stream, Content-Length: 0, null body) returns 502 no-store, no Save, same slide, Retry', async () => {
  const emptyChunked = makeTrackedStream([])
  const zeroLengthChunkOnly = makeTrackedStream([new Uint8Array(0)])
  const zeroDeclaredLength = makeTrackedStream([[0x50, 0x4b]])
  const queue = [
    // 1. Chunked 0-byte stream (no Content-Length)
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: emptyChunked.stream,
    },
    // 2. Stream emitting only an empty 0-byte chunk before closing
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: zeroLengthChunkOnly.stream,
    },
    // 3. Explicit Content-Length: 0 -> cancelled immediately without buffering
    {
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': PPTX_MIME,
        'content-length': '0',
      }),
      body: zeroDeclaredLength.stream,
    },
    // 4. Null upstream body
    {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: null,
    },
  ]
  const { viewer, proxyResponses } = mountProxyToViewer({
    upstreamFetcher: async () => queue.shift(),
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(7)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/6'

  viewer.clickDownload('pptx')
  await viewer.settle()

  for (let i = 0; i < 4; i += 1) {
    assertRejectedProxyResponse(proxyResponses[i].response, 'pptx')
    const retryBtn = assertViewerInlineRetryNoSave(viewer, {
      expectedSlideUrl: slideUrl,
      format: 'pptx',
    })
    if (i < 3) {
      retryBtn.props.onClick()
      await viewer.settle()
    }
  }
  assert.equal(
    zeroDeclaredLength.tracker.cancelled,
    true,
    'Content-Length: 0 upstream body must be cancelled immediately'
  )
  assert.equal(zeroDeclaredLength.tracker.chunksRead, 0)
  viewer.unmount()
})

await test('proxy -> PublishedViewer [6/7]: valid PDF (200, application/pdf, non-empty multi-chunk bytes) saves ONCE with exact streamed bytes', async () => {
  const part1 = new TextEncoder().encode('%PDF-1.7\n%synthetic-chunk-1\n')
  const part2 = new TextEncoder().encode('%%EOF\n')
  const pdfStream = makeTrackedStream([part1, part2])
  const { viewer, upstreamCalls, proxyResponses } = mountProxyToViewer({
    upstreamFetcher: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PDF_MIME }),
      body: pdfStream.stream,
    }),
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(5)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/4'

  viewer.clickDownload('pdf')
  await viewer.settle()

  assert.equal(upstreamCalls.length, 1, 'upstream PDF endpoint called exactly once')
  assert.equal(proxyResponses.length, 1)
  const proxyRes = proxyResponses[0].response
  assert.equal(proxyRes.status, 200)
  assert.equal(proxyRes.headers.get('content-type'), PDF_MIME)
  assert.equal(proxyRes.headers.get('cache-control'), 'no-store')
  assert.match(
    proxyRes.headers.get('content-disposition'),
    /^attachment; filename="Northstar_Solar_Q4_Operations_\d{4}-\d{2}-\d{2}\.pdf"$/
  )
  assert.equal(pdfStream.tracker.cancelled, false)
  assert.equal(pdfStream.tracker.fullyConsumed, true)

  assert.equal(viewer.iframeSrc(), slideUrl)
  assert.equal(viewer.createdBlobUrls.length, 1, 'valid PDF must save once (1 blob URL)')
  const saveLink = viewer.find(
    (n) => n.type === 'a' && n.props?.['data-published-download-save'] === 'pdf'
  )
  assert.ok(saveLink, 'visible Save PDF link offered')
  assert.equal(saveLink.props.href, 'blob:synthetic-1')
  assert.ok(textOf(saveLink).includes('Save PDF'))

  const savedText = await viewer.createdBlobUrls[0].blob.text()
  assert.equal(savedText, '%PDF-1.7\n%synthetic-chunk-1\n%%EOF\n')

  viewer.unmount()
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1'])
})

await test('proxy -> PublishedViewer [7/7]: delayed PPTX (44s simulated, exact and parameterized Content-Type, multi-chunk) saves ONCE and preserves abort handling', async () => {
  const clock = createVirtualClock()
  const fakeAbortSignal = {
    timeout(ms) {
      const controller = new AbortController()
      clock.schedule(ms, () =>
        controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
      )
      return controller.signal
    },
    any: (signals) => AbortSignal.any(signals),
  }

  const chunk1 = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
  const chunk2 = new Uint8Array([0x64, 0x65, 0x63, 0x6b, 0x73, 0x74, 0x65, 0x72])
  const delayedDeferred = defer()
  const pptxStream1 = makeTrackedStream([new Uint8Array(0), chunk1, chunk2])
  const pptxStream2 = makeTrackedStream([chunk1, chunk2])
  let callIndex = 0

  const { viewer, upstreamCalls, proxyResponses } = mountProxyToViewer({
    abortSignalApi: fakeAbortSignal,
    upstreamFetcher: async () => {
      callIndex += 1
      if (callIndex === 1) return delayedDeferred.promise
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': PPTX_MIME }),
        body: pptxStream2.stream,
      }
    },
  })
  await viewer.settle()

  viewer.find((n) => n.type === 'PublishedQaPanel').props.onCiteSlide(3)
  viewer.render()
  const slideUrl = 'https://layout.synthetic.invalid/p/snap-northstar-13?viewOnly=true#/2'

  viewer.clickDownload('pptx')
  await viewer.settle()
  assert.ok(textOf(viewer.tree).includes('Preparing download…'))

  // Repeat click while preparing produces zero extra upstream requests.
  clock.advanceBy(15_000)
  viewer.clickDownload('pptx')
  await viewer.settle()
  assert.equal(upstreamCalls.length, 1)

  // Resolve after 44s with parameterized, mixed-case, whitespace-padded Content-Type.
  clock.schedule(29_000, () => {
    delayedDeferred.resolve({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-type': `  ${PPTX_MIME.toUpperCase()} ; charset=binary  `,
      }),
      body: pptxStream1.stream,
    })
  })
  clock.advanceBy(29_000)
  assert.equal(clock.now, 44_000)
  await viewer.settle()

  assert.equal(upstreamCalls.length, 1, 'delayed PPTX fetched exactly once')
  assert.equal(proxyResponses.length, 1)
  assert.equal(proxyResponses[0].response.status, 200)
  assert.equal(proxyResponses[0].response.headers.get('content-type'), PPTX_MIME)
  assert.equal(proxyResponses[0].response.headers.get('cache-control'), 'no-store')
  assert.equal(viewer.iframeSrc(), slideUrl)
  assert.equal(viewer.createdBlobUrls.length, 1, 'delayed PPTX saves once')
  const saveLink = viewer.find(
    (n) => n.type === 'a' && n.props?.['data-published-download-save'] === 'pptx'
  )
  assert.ok(saveLink, 'visible Save PPTX link offered')
  assert.equal(saveLink.props.href, 'blob:synthetic-1')

  const savedBytes = new Uint8Array(await viewer.createdBlobUrls[0].blob.arrayBuffer())
  assert.deepEqual(Array.from(savedBytes), [...chunk1, ...chunk2])

  // Exact canonical Content-Type (no params) also succeeds and revokes previous blob URL.
  viewer.clickDownload('pptx')
  await viewer.settle()
  assert.equal(upstreamCalls.length, 2)
  assert.equal(proxyResponses[1].response.status, 200)
  assert.equal(viewer.createdBlobUrls.length, 2)
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1'])

  viewer.unmount()
  assert.deepEqual(viewer.revokedBlobUrls, ['blob:synthetic-1', 'blob:synthetic-2'])

  // Client cancel while awaiting the first byte after 200 headers -> 499 no-store + cancels stream.
  const firstByteGate = defer()
  const stalledStream = makeTrackedStream([[0x50, 0x4b]], {
    onPull: () => firstByteGate.promise,
  })
  const { GET } = loadDownloadRoute({
    realResponse: true,
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: stalledStream.stream,
    }),
  })
  const abortController = new AbortController()
  const pendingRes = GET(
    { signal: abortController.signal },
    { params: Promise.resolve({ slug: 'northstar-q4', format: 'pptx' }) }
  )
  await new Promise((r) => setImmediate(r))
  abortController.abort(new DOMException('Client disconnected', 'AbortError'))
  const abortedRes = await pendingRes
  assert.equal(abortedRes.status, 499)
  assert.equal(abortedRes.headers.get('cache-control'), 'no-store')
  assert.equal(stalledStream.tracker.cancelled, true, 'abort during first-byte wait must cancel upstream stream')

  // 280s timeout expiring while awaiting the first byte after 200 headers -> 504 no-store + cancels stream.
  const timeoutClock = createVirtualClock()
  const timeoutSignalApi = {
    timeout(ms) {
      const controller = new AbortController()
      timeoutClock.schedule(ms, () =>
        controller.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
      )
      return controller.signal
    },
    any: (signals) => AbortSignal.any(signals),
  }
  const timeoutFirstByteGate = defer()
  const timeoutStalledStream = makeTrackedStream([[0x50, 0x4b]], {
    onPull: () => timeoutFirstByteGate.promise,
  })
  const { GET: getWithTimeout } = loadDownloadRoute({
    realResponse: true,
    abortSignalApi: timeoutSignalApi,
    fetcher: async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': PPTX_MIME }),
      body: timeoutStalledStream.stream,
    }),
  })
  const reqCtrl = new AbortController()
  const pendingTimeoutRes = getWithTimeout(
    { signal: reqCtrl.signal },
    { params: Promise.resolve({ slug: 'northstar-q4', format: 'pptx' }) }
  )
  await new Promise((r) => setImmediate(r))
  timeoutClock.advanceBy(280_000)
  const timedOutRes = await pendingTimeoutRes
  assert.equal(timedOutRes.status, 504)
  assert.equal(timedOutRes.headers.get('cache-control'), 'no-store')
  assert.equal(timedOutRes.headers.get('content-disposition'), null)
  assert.equal(timeoutStalledStream.tracker.cancelled, true, 'timeout during first-byte wait must cancel upstream stream')
})

console.log(`published_slow_download: ${passed} tests passed`)
