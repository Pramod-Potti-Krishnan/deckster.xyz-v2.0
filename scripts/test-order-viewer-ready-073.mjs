// Piece 073 (E17-9): Wait for a real reply from the slide viewer — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === 'true', default OFF):
//   1. viewerReadyTimeout (no load): 20s timer starts on approved navigation even without onLoad; controls stay
//      disabled; at 20s shows exact "Slides did not load. Try again." + Retry button; zero timers left.
//   2. viewerReadyTimeout (loaded error page): onLoad fires (viewerHasLoaded starts slide-info poll) but error page
//      never replies (or sends hollow/error reply) -> controls stay locked -> at 20s shows "Slides did not load. Try again."
//      and stops polling.
//   3. viewerReadyTimeout (iframe onError): immediate error shows "Slides did not load. Try again.", clears 20s timer,
//      keeps controls locked.
//   4. viewerReadyTimeout (stale/late old-frame reply, untrusted origin, wrong action, & stale navigation revision):
//      ALL rejected; only a trusted usable getCurrentSlideInfo or composeGetState reply for (frame, approvedUrl, navRev)
//      unlocks readiness and clears the timer.
//   5. viewerReadyTimeout (valid blank deck & composeGetState): trusted blank-deck reply ({ index: 0, total: 1 })
//      and trusted composeGetState reply unlock controls immediately and clear the 20s timer.
//   6. viewerReadyTimeout (Retry + fresh ticket + chat draft preservation): Retry remounts ONLY the iframe via the
//      existing useLayoutViewerTicketSrc loader (minting a fresh ticket), resets polling failures & timer, unlocks
//      controls once the new frame replies, and NEVER loses the sibling chat draft.
//   7. Dirty-frame protection & timer cleanup on URL change and unmount: Retry NEVER remounts a dirty frame
//      (unsaved canvas, edit mode, or unsaved V2 notes) without save protection; changing approved URL or unmounting
//      clears all readiness timers cleanly.
//   8. CA2-2427 / CA2-2565 OFF parity across all nonliteral flag values vs base c7daa2a7, plus exact strip recovery.
// Zero Chrome, zero Playwright, zero next build, zero live network calls.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { esmPackages, lucideStub } from './studio-chat-harness/esm-packages.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const React = require('react')
const realJsxRuntime = require('react/jsx-runtime')
const { Root, hostNodes, textOf } = await import('./studio-chat-harness/mini-react.mjs')
const { createModuleLoader } = await import('./studio-chat-harness/module-loader.mjs')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readFile = (rel) => fs.readFileSync(path.join(repo, rel), 'utf8')
const gitShow = (rev, rel) => execFileSync('git', ['show', `${rev}:${rel}`], {
  cwd: repo,
  env: cleanGitEnv(),
  encoding: 'utf8',
  maxBuffer: 1 << 26,
})
const releaseNetwork = installHostNetworkGuard(net, dns)

const BASE_COMMIT = 'c7daa2a7a6a4f927bae080c21031aed529e944db'
const FLAG = 'NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK'
const VIEWER_PATH = 'components/presentation-viewer.tsx'
const LAYOUT_ORIGIN = 'https://layout.example.test'
const DECK_URL = `${LAYOUT_ORIGIN}/p/deck-073`
const DECK_URL_B = `${LAYOUT_ORIGIN}/p/deck-073-b`
const EXACT_ERROR_TEXT = 'Slides did not load. Try again.'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 10).join('\n       ')}`)
  }
}

function createFakeClock() {
  let now = 1_000
  let nextId = 1
  const timers = new Map()
  const setTimeoutFn = (fn, delay = 0, ...args) => {
    const id = nextId++
    const d = Math.max(0, Number(delay) || 0)
    timers.set(id, { id, fn, args, due: now + d, interval: null, delay: d })
    return id
  }
  const clearTimeoutFn = (id) => { timers.delete(id) }
  const setIntervalFn = (fn, delay = 0, ...args) => {
    const id = nextId++
    const d = Math.max(1, Number(delay) || 1)
    timers.set(id, { id, fn, args, due: now + d, interval: d, delay: d })
    return id
  }
  const clearIntervalFn = (id) => { timers.delete(id) }
  const flushMicrotasks = async (rounds = 8) => {
    for (let i = 0; i < rounds; i += 1) {
      await new Promise((r) => setImmediate(r))
    }
  }
  const advanceBy = async (ms) => {
    const target = now + ms
    let safety = 0
    while (safety++ < 500) {
      let next = null
      for (const t of timers.values()) {
        if (t.due <= target && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) {
          next = t
        }
      }
      if (!next) break
      now = next.due
      if (next.interval !== null) {
        next.due = now + next.interval
      } else {
        timers.delete(next.id)
      }
      try {
        next.fn(...next.args)
      } catch (err) {
        throw err
      }
      await flushMicrotasks(6)
    }
    now = target
    await flushMicrotasks(6)
  }
  const activeTimers = () => Array.from(timers.values())
  const count20sTimers = () => activeTimers().filter((t) => t.interval === null && t.delay === 20_000).length
  return {
    now: () => now,
    setTimeout: setTimeoutFn,
    clearTimeout: clearTimeoutFn,
    setInterval: setIntervalFn,
    clearInterval: clearIntervalFn,
    advanceBy,
    flushMicrotasks,
    activeTimers,
    count20sTimers,
  }
}

function makeDropdownStub() {
  const Pass = ({ children }) => React.createElement(React.Fragment, null, children)
  const Item = ({ children, onClick, onSelect, disabled, ...rest }) =>
    React.createElement('button', { type: 'button', disabled, onClick: onClick || onSelect, ...rest }, children)
  return {
    DropdownMenu: Pass,
    DropdownMenuCheckboxItem: Item,
    DropdownMenuContent: ({ children }) => React.createElement('div', null, children),
    DropdownMenuItem: Item,
    DropdownMenuLabel: ({ children }) => React.createElement('div', null, children),
    DropdownMenuPortal: Pass,
    DropdownMenuRadioGroup: Pass,
    DropdownMenuRadioItem: Item,
    DropdownMenuSeparator: () => null,
    DropdownMenuSub: Pass,
    DropdownMenuSubContent: ({ children }) => React.createElement('div', null, children),
    DropdownMenuSubTrigger: ({ children }) => React.createElement('div', null, children),
    DropdownMenuTrigger: Pass,
  }
}

function createViewerWorld(envOverrides = {}, {
  notesV2Unsaved = false,
  ticketFetcher = null,
} = {}) {
  const env = {
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_ORIGIN,
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    ...envOverrides,
  }
  const clock = createFakeClock()
  const envObj = createEnvironment({ processEnv: { ...env } })
  const messageListeners = new Set()
  const keydownListeners = new Set()
  let latestStripProps = null
  const fakeWindow = {
    ...envObj.globals.window,
    innerWidth: 1280,
    innerHeight: 800,
    location: { origin: 'https://studio.example.test', href: 'https://studio.example.test/builder' },
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.add(fn)
      if (type === 'keydown') keydownListeners.add(fn)
    },
    removeEventListener(type, fn) {
      if (type === 'message') messageListeners.delete(fn)
      if (type === 'keydown') keydownListeners.delete(fn)
    },
    dispatchMessage(event) {
      for (const fn of Array.from(messageListeners)) {
        fn(event)
      }
    },
    dispatchKeydown(event) {
      for (const fn of Array.from(keydownListeners)) {
        fn(event)
      }
    },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
  }
  const fakeDocument = {
    ...envObj.globals.document,
    fullscreenElement: null,
    hidden: false,
    visibilityState: 'visible',
    addEventListener() {},
    removeEventListener() {},
    querySelector: () => null,
    querySelectorAll: () => [],
  }
  const postedMessages = []
  const toasts = []
  const ticketFetches = []
  const fakeFetch = async (url, init) => {
    const urlStr = String(url)
    if (urlStr.includes('/viewer-ticket')) {
      ticketFetches.push({ url: urlStr, init })
      if (ticketFetcher) return ticketFetcher(urlStr, ticketFetches.length)
      const n = ticketFetches.length
      return {
        ok: true,
        status: 200,
        json: async () => ({ ticket: `tk-${n}`, expiresIn: 600, url: `${DECK_URL}?t=tk-${n}` }),
      }
    }
    throw new Error(`Unexpected fetch in 073 offline test: ${urlStr}`)
  }

  let notesUnsavedFlag = Boolean(notesV2Unsaved)
  const setNotesUnsaved = (v) => { notesUnsavedFlag = Boolean(v) }

  const mountedIframes = []
  let currentIframeKey = Symbol('none')
  let activeIframeObj = null
  const makeIframeObj = (src, key) => {
    const contentWindow = {
      postMessage(msg, targetOrigin) {
        postedMessages.push({ frameObj, msg, targetOrigin })
      },
    }
    const frameObj = {
      tagName: 'IFRAME',
      key,
      src: src || '',
      contentWindow,
    }
    mountedIframes.push(frameObj)
    return frameObj
  }
  const captureIframeRef = (props, key) => {
    const effKey = key ?? props.src ?? 'default'
    if (!activeIframeObj || effKey !== currentIframeKey) {
      activeIframeObj = makeIframeObj(props.src || '', effKey)
      currentIframeKey = effKey
    } else {
      activeIframeObj.src = props.src || ''
    }
    if (props.ref) {
      if (typeof props.ref === 'function') props.ref(activeIframeObj)
      else props.ref.current = activeIframeObj
    }
  }
  const wrapJsx = (fn) => (type, props, key) => {
    if (type === 'iframe' && props && props.ref) {
      captureIframeRef(props, key)
    }
    return fn(type, props, key)
  }
  const wrappedJsxRuntime = {
    ...realJsxRuntime,
    jsx: wrapJsx(realJsxRuntime.jsx),
    jsxs: wrapJsx(realJsxRuntime.jsxs),
  }

  const globals = {
    ...envObj.globals,
    window: fakeWindow,
    document: fakeDocument,
    fetch: fakeFetch,
    process: { env: { ...env } },
    setTimeout: clock.setTimeout,
    clearTimeout: clock.clearTimeout,
    setInterval: clock.setInterval,
    clearInterval: clock.clearInterval,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    Element: class {},
    HTMLInputElement: class {},
    HTMLTextAreaElement: class {},
    console: { log() {}, info() {}, warn() {}, error() {} },
  }

  const NoopComp = () => null
  const loader = createModuleLoader({
    root: repo,
    globals,
    stubs: {
      'react/jsx-runtime': wrappedJsxRuntime,
      'lucide-react': lucideStub(React),
      'react-dom': { createPortal: (node) => React.createElement('div', { 'data-portal': 'true' }, node), preconnect() {}, prefetchDNS() {} },
      'next-themes': { useTheme: () => ({ resolvedTheme: 'light', setTheme() {} }) },
      'next/link': { __esModule: true, default: ({ children, ...p }) => React.createElement('a', p, children) },
      './studio-presentation.css': {},
      './studio-authoring-menus.css': {},
      '@/components/builder/studio-waiting-state': {
        StudioWaitingState: ({ message }) => React.createElement('div', { 'data-stub': 'StudioWaitingState' }, message || 'Loading'),
      },
      './edit-mode-guide': { EditModeGuide: NoopComp },
      './studio-toolbar-save-feedback': { StudioToolbarSaveFeedback: NoopComp },
      '@/components/studio-intro-replay': { StudioIntroReplay: NoopComp },
      './studio-element-gallery': { StudioElementGalleryMenu: NoopComp },
      '@/components/builder/voice-call/studio-call-tile': { useStudioCallCanvas: () => null },
      '@/components/ui/dropdown-menu': makeDropdownStub(),
      './present-view-only-frame': { PresentViewOnlyFrame: NoopComp },
      '@/components/builder/studio-slide-delete-refresh-veil': { StudioSlideDeleteRefreshVeil: NoopComp },
      './slide-thumbnail-strip': {
        SlideThumbnailStrip: (props) => {
          latestStripProps = props
          return React.createElement('div', { 'data-stub': 'SlideThumbnailStrip' })
        },
      },
      './slide-notes-panel': { SlideNotesPanel: NoopComp },
      './slide-notes-panel-v2': { SlideNotesPanelV2: NoopComp },
      '@/hooks/use-slide-notes-v2': {
        useSlideNotesV2: () => ({
          get unsavedForCurrentDeck() { return notesUnsavedFlag },
          snapshot: { hasUnsavedOrInFlightCurrentDeck: notesUnsavedFlag },
          bridge: {
            onFrameLoaded() {},
            beginSelectionChange() { return 0 },
            confirmSelectionChange() {},
            beginStructuralChange() { return { succeeded() {}, failed() {} } },
            flushPendingBeforeUnload() {},
          },
        }),
      },
      '@/hooks/use-slide-rail-identity': { useSlideRailIdentity: () => ({ rows: null, refresh() {} }) },
      '@/hooks/use-toast': { useToast: () => ({ toast: (t) => toasts.push(t) }), toast: (t) => toasts.push(t) },
      '@/hooks/use-studio-replace-picture': { useStudioReplacePicture: () => ({ available: false, open() {} }) },
      '@/components/builder/replace-picture/replace-picture-control': { ReplacePictureControl: NoopComp },
      './slide-layout-picker': { SlideLayoutPicker: NoopComp },
      './delete-slide-dialog': { DeleteSlideDialog: NoopComp },
      './template-save-dialog': { TemplateSaveDialog: NoopComp },
      './template-ingest-dialog': { TemplateIngestDialog: NoopComp },
      './studio-template-workspace/entry': { StudioTemplatePicker: NoopComp },
      './studio-disabled-reason': {
        StudioDisabledReason: ({ children, reason }) => React.createElement('span', { 'data-disabled-reason': reason ?? '' }, children),
      },
      './table-insert-popover': { generateTableHTML: () => '<table></table>' },
      './chart-picker-popover': { generateChartConfig: () => ({}) },
      './version-history-panel-v2': { VersionHistoryPanelV2: NoopComp },
      './presentation-settings-panel': { PresentationSettingsPanel: NoopComp },
      './theme-panel': { ThemePanel: NoopComp },
      './builder/template-mode-overlay': { TemplateModeOverlay: NoopComp },
      './builder/template-picker': { TemplatePickerContent: NoopComp },
      './slide-building-loader': { SlideBuildingLoader: NoopComp },
      '@/lib/config': {
        features: {
          slideComposerEnabled: false,
          slideRefinerEnabled: false,
          buildControlEnabled: false,
          notesEnabled: false,
        },
      },
      '@/lib/debug-log': { debugLog() {} },
    },
  })

  const viewerMod = loader.load(VIEWER_PATH)

  const mountRoot = () => {
    const root = new Root()
    const origFlushMicro = clock.flushMicrotasks
    const flushAll = async () => {
      for (let i = 0; i < 6; i += 1) {
        root.flush()
        await new Promise((r) => setImmediate(r))
      }
      root.flush()
    }
    const advance = async (ms) => {
      const target = clock.now() + ms
      let safety = 0
      while (safety++ < 500) {
        root.flush()
        let next = null
        for (const t of clock.activeTimers()) {
          if (t.due <= target && (!next || t.due < next.due || (t.due === next.due && t.id < next.id))) {
            next = t
          }
        }
        if (!next) break
        await clock.advanceBy(next.due - clock.now())
        await flushAll()
      }
      if (clock.now() < target) await clock.advanceBy(target - clock.now())
      await flushAll()
    }
    return {
      root,
      render(el) {
        root.setElement(el)
        root.flush()
      },
      get tree() { return root.tree },
      flush: flushAll,
      advanceBy: advance,
      unmount() {
        root.unmount()
        void origFlushMicro
      },
      getIframe() {
        const iframes = hostNodes(root.tree).filter((n) => n.type === 'iframe')
        assert.ok(iframes.length > 0, 'expected an <iframe> mounted in PresentationViewer')
        return { iframeNode: iframes[0], frameObj: activeIframeObj }
      },
    }
  }

  return {
    PresentationViewer: viewerMod.PresentationViewer,
    viewerMod,
    clock,
    fakeWindow,
    postedMessages,
    toasts,
    ticketFetches,
    mountedIframes,
    mountRoot,
    setNotesUnsaved,
    getActiveIframe: () => activeIframeObj,
    getLatestStripProps: () => latestStripProps,
  }
}

function baseViewerProps(over = {}) {
  return {
    presentationUrl: DECK_URL,
    presentationId: 'deck-073',
    slideCount: 4,
    showControls: true,
    sessionId: 'sess-073',
    deckOwnerSessionId: 'sess-073',
    studioOwnerUserId: 'user-073',
    activeVersion: 'final',
    isBlankPresentation: false,
    ...over,
  }
}

function findButtonByText(tree, pattern) {
  return hostNodes(tree).filter((n) => n.type === 'button' && pattern.test(textOf(n).trim()))
}

function findEditModeButton(tree) {
  return hostNodes(tree).filter((n) =>
    n.type === 'button'
    && (n.props['data-studio-control'] === 'edit'
      || /edit/i.test(String(n.props['aria-label'] || n.props.title || textOf(n)))),
  )
}

function respondToLatestPoll(world, frameObj, payload, { origin = LAYOUT_ORIGIN } = {}) {
  const polls = world.postedMessages.filter(
    (m) => m.frameObj === frameObj && (m.msg?.action === 'getCurrentSlideInfo' || m.msg?.action === 'composeGetState'),
  )
  assert.ok(polls.length > 0, 'expected at least one slide-info poll message sent to target frame')
  const latest = polls[polls.length - 1]
  world.fakeWindow.dispatchMessage({
    origin,
    source: frameObj.contentWindow,
    data: {
      action: latest.msg.action,
      requestId: latest.msg.requestId,
      ...payload,
    },
  })
}

console.log('Piece 073 Studio offline proof suite (viewerReadyTimeout, Retry + fresh ticket, dirty guard, CA2-2427 OFF parity)')

// ============================================================================
// 1. No load -> 20s timeout shows exact error, keeps editing disabled, clears timers
// ============================================================================
console.log('1. viewerReadyTimeout — no load & iframe onError')

await check('no load: 20s timer starts on approved navigation, controls stay disabled, timeout at 20s shows exact error & Retry with 0 lingering timers', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const apiEvents = []
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    onApiReady: (api) => apiEvents.push(api),
  })))
  root.getIframe()
  await root.flush()

  assert.equal(world.clock.count20sTimers(), 1, 'exactly one 20s readiness timer must start on approved navigation')
  assert.equal(apiEvents.some((a) => a !== null), false, 'controls/onApiReady must NOT unlock before trusted slide-info reply')
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, 'error banner must NOT appear before 20s')

  await root.advanceBy(19_999)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, 'error banner must NOT appear at 19,999 ms')

  await root.advanceBy(1)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true, `at 20,000 ms must show exact "${EXACT_ERROR_TEXT}"`)
  const retryBtns = findButtonByText(root.tree, /^retry$/i)
  assert.equal(retryBtns.length, 1, 'timeout overlay must expose a Retry button')
  assert.equal(apiEvents.some((a) => a !== null), false, 'editing/API must stay disabled after timeout')
  assert.equal(world.clock.count20sTimers(), 0, '20s readiness timer must be cleared after timeout')

  const editBtns = findEditModeButton(root.tree)
  for (const btn of editBtns) {
    assert.equal(Boolean(btn.props.disabled), true, 'editing toolbar button must stay disabled on timeout')
  }
  root.unmount()
})

await check('iframe onError: immediately shows exact error, clears 20s timer, keeps editing disabled', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const apiEvents = []
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    onApiReady: (api) => apiEvents.push(api),
  })))
  const { iframeNode, frameObj } = root.getIframe()
  await root.flush()

  assert.equal(typeof iframeNode.props.onError, 'function', 'iframe must wire onError when viewer ready check is ON')
  assert.equal(world.clock.count20sTimers(), 1)

  iframeNode.props.onError({ currentTarget: frameObj })
  await root.flush()

  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true, `onError must immediately show "${EXACT_ERROR_TEXT}"`)
  assert.equal(findButtonByText(root.tree, /^retry$/i).length, 1, 'onError must show Retry button')
  assert.equal(world.clock.count20sTimers(), 0, 'onError must clear the 20s readiness timer')
  assert.equal(apiEvents.some((a) => a !== null), false, 'editing must stay disabled on onError')
  root.unmount()
})

// ============================================================================
// 2. Loaded error page (onLoad fires -> poll starts -> no valid reply -> 20s timeout)
// ============================================================================
console.log('2. viewerReadyTimeout — loaded error page (hollow / silent / failed poll replies)')

await check('loaded error page: viewerHasLoaded starts poll, hollow/failed/silent replies keep controls locked until 20s timeout', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const apiEvents = []
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    onApiReady: (api) => apiEvents.push(api),
  })))
  const { iframeNode, frameObj } = root.getIframe()
  await root.flush()

  // Error page loads at t=500ms
  await root.advanceBy(500)
  iframeNode.props.onLoad({ currentTarget: frameObj })
  await root.flush()

  // Even after onLoad, controls MUST remain locked!
  assert.equal(apiEvents.some((a) => a !== null), false, 'onLoad alone must NOT unlock controls when 073 is ON')

  // First poll fires at t=3,500ms -> error page sends a hollow reply (total: 0)
  await root.advanceBy(3_000)
  respondToLatestPoll(world, frameObj, { success: true, data: { index: 0, total: 0 } })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'hollow reply (total: 0) must NOT unlock controls')
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, 'still before 20s timeout')

  // Second poll fires -> error page sends { success: false }
  await root.advanceBy(3_000)
  respondToLatestPoll(world, frameObj, { success: false, error: 'Viewer boot error' })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'failed reply must NOT unlock controls')

  // Advance to 20s from initial navigation (500 + 3000 + 3000 + 13500 = 20000ms)
  await root.advanceBy(13_500)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true, 'loaded error page must hit 20s timeout and show error')
  assert.equal(apiEvents.some((a) => a !== null), false, 'editing stays disabled after error-page timeout')
  const pollsAtTimeout = world.postedMessages.length
  await root.advanceBy(10_000)
  assert.equal(world.postedMessages.length, pollsAtTimeout, 'polling must stop once timed out')
  root.unmount()
})

// ============================================================================
// 3. Valid blank deck & composeGetState unlock + timer cleared
// ============================================================================
console.log('3. viewerReadyTimeout — valid blank deck & composeGetState unlock')

await check('valid blank deck ({ index: 0, total: 1 }) unlocks controls and clears 20s timer cleanly', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const apiEvents = []
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    isBlankPresentation: true,
    activeVersion: 'blank',
    slideCount: 1,
    onApiReady: (api) => apiEvents.push(api),
  })))
  const { iframeNode, frameObj } = root.getIframe()
  await root.flush()

  iframeNode.props.onLoad({ currentTarget: frameObj })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'blank deck still waits for trusted slide-info reply')

  await root.advanceBy(3_000)
  respondToLatestPoll(world, frameObj, { success: true, data: { index: 0, total: 1 } })
  await root.flush()

  assert.equal(apiEvents.some((a) => a !== null), true, 'valid blank deck slide-info reply must unlock controls/onApiReady')
  assert.equal(world.clock.count20sTimers(), 0, '20s readiness timer must be cleared upon trusted reply')

  // Advancing well past 20s must NOT show an error banner
  await root.advanceBy(30_000)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, 'verified blank deck must never show timeout error')
  root.unmount()
})

await check('composeGetState trusted reply (when composeJobs active) unlocks controls and clears 20s timer', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const apiEvents = []
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    composeJobs: [{ jobId: 'job-1', status: 'building', targetLayoutIndex: 1 }],
    onApiReady: (api) => apiEvents.push(api),
  })))
  const { iframeNode, frameObj } = root.getIframe()
  await root.flush()

  iframeNode.props.onLoad({ currentTarget: frameObj })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'composeJobs deck must wait for trusted composeGetState reply before unlocking')
  assert.equal(world.clock.count20sTimers(), 1, 'composeJobs deck must arm 20s timer until composeGetState reply')
  await root.advanceBy(3_000)

  const composePolls = world.postedMessages.filter((m) => m.msg?.action === 'composeGetState')
  assert.ok(composePolls.length >= 1, 'poll with composeJobs must send composeGetState')
  respondToLatestPoll(world, frameObj, {
    success: true,
    action: 'composeGetState',
    real_slide_count: 2,
    visual_section_count: 3,
    total_visual_sections: 3,
    current_visual_index: 0,
    placeholders: [{ job_id: 'job-1' }],
  })
  await root.flush()

  assert.equal(apiEvents.some((a) => a !== null), true, 'usable composeGetState reply must unlock controls')
  assert.equal(world.clock.count20sTimers(), 0, '20s timer cleared on composeGetState ready')
  root.unmount()
})

// ============================================================================
// 4. Retry remounts ONLY iframe with fresh ticket, ignores late old-frame reply, preserves chat draft
// ============================================================================
console.log('4. Retry + fresh ticket + late old-frame reply ignored + chat draft preserved')

await check('Retry remounts ONLY iframe with fresh ticket via useLayoutViewerTicketSrc, ignores late old-frame & untrusted replies, restores controls, and keeps chat draft', async () => {
  const world = createViewerWorld({
    [FLAG]: 'true',
    NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED: 'true',
  })
  const apiEvents = []
  let parentMounts = 0
  let latestDraftValue = ''

  function BuilderWithChatDraft() {
    const [chatDraft] = React.useState('Keep my unsent chat draft intact!')
    React.useEffect(() => { parentMounts += 1 }, [])
    latestDraftValue = chatDraft
    return React.createElement('div', { 'data-builder-shell': 'true' },
      React.createElement('textarea', { 'data-chat-draft': 'true', value: chatDraft, readOnly: true }),
      React.createElement(world.PresentationViewer, baseViewerProps({
        onApiReady: (api) => apiEvents.push(api),
      })),
    )
  }

  const root = world.mountRoot()
  root.render(React.createElement(BuilderWithChatDraft))
  await root.flush()
  const firstMount = root.getIframe()
  assert.equal(world.ticketFetches.length, 1, 'initial navigation mints ticket #1 via existing loader')
  assert.ok(firstMount.frameObj.src.includes('t=tk-1'), `initial iframe src carries tk-1 (got ${firstMount.frameObj.src})`)

  // Frame 1 loads an error page -> poll runs -> fails -> 20s timeout
  firstMount.iframeNode.props.onLoad({ currentTarget: firstMount.frameObj })
  await root.flush()
  await root.advanceBy(3_000)
  const frame1Poll = world.postedMessages[world.postedMessages.length - 1]
  assert.equal(frame1Poll.msg.action, 'getCurrentSlideInfo')
  // Wait for 20s timeout (frame 1 never answers)
  await root.advanceBy(17_000)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true, 'Frame 1 must time out after 20s')

  // Click Retry!
  const retryBtn = findButtonByText(root.tree, /^retry$/i)[0]
  assert.ok(retryBtn, 'Retry button present')
  retryBtn.props.onClick()
  await root.flush()

  assert.equal(world.ticketFetches.length, 2, 'Retry must mint a fresh ticket (#2) via existing useLayoutViewerTicketSrc')
  const secondMount = root.getIframe()
  assert.notEqual(secondMount.frameObj, firstMount.frameObj, 'Retry must remount a new iframe element')
  assert.ok(secondMount.frameObj.src.includes('t=tk-2'), `Retry iframe src must carry fresh ticket tk-2 (got ${secondMount.frameObj.src})`)
  assert.equal(parentMounts, 1, 'Retry must remount ONLY the iframe, NEVER the parent builder/chat')
  assert.equal(latestDraftValue, 'Keep my unsent chat draft intact!', 'chat draft must stay intact across Retry')
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, 'Retry must clear error banner')
  assert.equal(world.clock.count20sTimers(), 1, 'Retry must start a fresh 20s timer')

  // Frame 2 loads
  secondMount.iframeNode.props.onLoad({ currentTarget: secondMount.frameObj })
  await root.flush()
  await root.advanceBy(3_000)

  // Now inject: (a) late reply from OLD Frame 1, (b) reply from untrusted origin
  const frame2Poll = world.postedMessages.filter((m) => m.frameObj === secondMount.frameObj).slice(-1)[0]
  assert.ok(frame2Poll, 'Frame 2 poll must start after Retry reset polling failures')
  world.fakeWindow.dispatchMessage({
    origin: LAYOUT_ORIGIN,
    source: firstMount.frameObj.contentWindow,
    data: { action: 'getCurrentSlideInfo', requestId: frame2Poll.msg.requestId, success: true, data: { index: 0, total: 4 } },
  })
  world.fakeWindow.dispatchMessage({
    origin: 'https://evil.example.test',
    source: secondMount.frameObj.contentWindow,
    data: { action: 'getCurrentSlideInfo', requestId: frame2Poll.msg.requestId, success: true, data: { index: 0, total: 4 } },
  })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'late old-frame reply and untrusted-origin reply MUST be ignored')
  assert.equal(world.clock.count20sTimers(), 1, '20s timer must stay armed after stale/untrusted replies')

  // Now Frame 2 sends its own trusted valid reply -> unlocks!
  respondToLatestPoll(world, secondMount.frameObj, { success: true, data: { index: 0, total: 4 } })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), true, 'trusted reply from Retry Frame 2 must restore controls')
  assert.equal(world.clock.count20sTimers(), 0, '20s timer must clear on Retry success')
  const draftNodes = hostNodes(root.tree).filter((n) => n.props?.['data-chat-draft'] === 'true')
  assert.equal(draftNodes[0]?.props.value, 'Keep my unsent chat draft intact!', 'chat draft still intact after recovery')
  root.unmount()
})

await check('stale navigation revision: internal same-URL reload invalidates earlier in-flight poll reply', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const apiEvents = []
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    onApiReady: (api) => apiEvents.push(api),
  })))
  const { iframeNode, frameObj } = root.getIframe()
  await root.flush()

  // Initial load & poll in flight for navRev 0
  iframeNode.props.onLoad({ currentTarget: frameObj })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'composeJobs deck must wait for trusted composeGetState reply before unlocking')
  assert.equal(world.clock.count20sTimers(), 1, 'composeJobs deck must arm 20s timer until composeGetState reply')
  await root.advanceBy(3_000)
  const rev0Poll = world.postedMessages.filter((m) => m.msg?.action === 'getCurrentSlideInfo').slice(-1)[0]
  assert.ok(rev0Poll, 'initial poll dispatched')

  // Before rev0Poll replies, iframe reloads internally on same URL (2nd onLoad -> bumps navRev!)
  iframeNode.props.onLoad({ currentTarget: frameObj })
  await root.flush()

  // Now the late rev0Poll answer finally arrives -> MUST NOT unlock rev 1!
  world.fakeWindow.dispatchMessage({
    origin: LAYOUT_ORIGIN,
    source: frameObj.contentWindow,
    data: { action: 'getCurrentSlideInfo', requestId: rev0Poll.msg.requestId, success: true, data: { index: 0, total: 4 } },
  })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), false, 'stale reply from earlier navigation revision must NOT unlock reloaded frame')
  assert.equal(world.clock.count20sTimers(), 1, 'fresh 20s timer must stay armed for new navigation revision')

  // Now rev 1 poll fires and answers -> unlocks!
  await root.advanceBy(3_000)
  respondToLatestPoll(world, frameObj, { success: true, data: { index: 0, total: 4 } })
  await root.flush()
  assert.equal(apiEvents.some((a) => a !== null), true, 'current navigation revision reply unlocks controls')
  assert.equal(world.clock.count20sTimers(), 0)
  root.unmount()
})

// ============================================================================
// 5. Dirty-frame protection & timer cleanup on URL change and unmount
// ============================================================================
console.log('5. Dirty-frame protection & timer cleanup on navigation change / unmount')

await check('dirty-frame protection: Retry NEVER remounts a frame with unsaved V2 notes or unsaved canvas edits', async () => {
  // Case A: unsaved V2 notes while frame fails
  const world = createViewerWorld({
    [FLAG]: 'true',
    NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED: 'true',
  }, { notesV2Unsaved: true })
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps()))
  await root.flush()
  const firstMount = root.getIframe()
  assert.equal(world.ticketFetches.length, 1)

  // Trigger iframe error
  firstMount.iframeNode.props.onError({ currentTarget: firstMount.frameObj })
  await root.flush()
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true)

  const retryBtn = findButtonByText(root.tree, /^retry$/i)[0]
  assert.ok(retryBtn, 'Retry button rendered')
  assert.equal(Boolean(retryBtn.props.disabled), true, 'Retry button must be disabled when frame/notes are dirty')
  // Even if onClick is invoked programmatically, it MUST refuse to remount!
  retryBtn.props.onClick?.()
  await root.flush()
  assert.equal(world.ticketFetches.length, 1, 'dirty frame Retry must NOT mint a new ticket or remount iframe')
  assert.equal(root.getIframe().frameObj, firstMount.frameObj, 'dirty iframe instance must NOT be remounted')

  // Once dirty state clears, Retry works cleanly!
  world.setNotesUnsaved(false)
  root.render(React.createElement(world.PresentationViewer, baseViewerProps()))
  await root.flush()
  const cleanRetryBtn = findButtonByText(root.tree, /^retry$/i)[0]
  assert.equal(Boolean(cleanRetryBtn.props.disabled), false, 'Retry re-enables once frame is clean')
  cleanRetryBtn.props.onClick()
  await root.flush()
  assert.equal(world.ticketFetches.length, 2, 'clean Retry mints fresh ticket & remounts iframe')
  root.unmount()

  // Case B: unsaved canvas state via trusted saveStatusChanged('unsaved')
  const world2 = createViewerWorld({
    [FLAG]: 'true',
    NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED: 'true',
  })
  const root2 = world2.mountRoot()
  root2.render(React.createElement(world2.PresentationViewer, baseViewerProps()))
  await root2.flush()
  const m2 = root2.getIframe()
  // Simulate canvas reporting unsaved status, then an iframe error
  world2.fakeWindow.dispatchMessage({
    origin: LAYOUT_ORIGIN,
    source: m2.frameObj.contentWindow,
    data: { type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true },
  })
  await root2.flush()
  m2.iframeNode.props.onError({ currentTarget: m2.frameObj })
  await root2.flush()
  const retryBtn2 = findButtonByText(root2.tree, /^retry$/i)[0]
  assert.equal(Boolean(retryBtn2.props.disabled), true, 'Retry disabled when canvas saveStatus is unsaved')
  retryBtn2.props.onClick?.()
  await root2.flush()
  assert.equal(world2.ticketFetches.length, 1, 'unsaved canvas frame must NEVER be remounted by Retry')
  root2.unmount()
})

await check('073-D1 regression: clean saved slide CRUD (duplicateSlide) must NOT permanently disable Retry on a subsequent iframe error', async () => {
  const world = createViewerWorld({
    [FLAG]: 'true',
    NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED: 'true',
  })
  const root = world.mountRoot()
  const twoSlideStructure = {
    slides: [
      { slide_id: 's1', title: 'Slide 1', layout: 'L01' },
      { slide_id: 's2', title: 'Slide 2', layout: 'L02' },
    ],
  }
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    slideCount: 2,
    slideStructure: twoSlideStructure,
  })))
  await root.flush()
  const firstMount = root.getIframe()
  assert.equal(world.ticketFetches.length, 1)

  // Unlock frame via trusted slide-info reply
  firstMount.iframeNode.props.onLoad({ currentTarget: firstMount.frameObj })
  await root.flush()
  await root.advanceBy(3_000)
  respondToLatestPoll(world, firstMount.frameObj, { success: true, data: { index: 0, total: 2 } })
  await root.flush()

  // Perform clean saved duplicateSlide via SlideThumbnailStrip (sets nativeSnapshotStructureEditedRef = true, saveStatus stays 'saved')
  const stripBefore = world.getLatestStripProps()
  assert.equal(typeof stripBefore?.onDuplicateSlide, 'function', 'unlocked frame exposes onDuplicateSlide')
  const dupPromise = stripBefore.onDuplicateSlide(0)
  await root.flush()
  const dupPost = world.postedMessages.filter((m) => m.msg?.action === 'duplicateSlide').slice(-1)[0]
  assert.ok(dupPost, 'duplicateSlide command posted')
  world.fakeWindow.dispatchMessage({
    origin: LAYOUT_ORIGIN,
    source: firstMount.frameObj.contentWindow,
    data: { action: 'duplicateSlide', requestId: dupPost.msg.requestId, success: true, new_slide_index: 1, total_slides: 3 },
  })
  await dupPromise
  await root.flush()

  // Subsequent iframe error on this 100% clean saved frame MUST keep Retry enabled and remount with fresh ticket!
  firstMount.iframeNode.props.onError({ currentTarget: firstMount.frameObj })
  await root.flush()
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true, 'error banner shown after post-CRUD iframe error')
  const retryBtn = findButtonByText(root.tree, /^retry$/i)[0]
  assert.ok(retryBtn, 'Retry button rendered')
  assert.equal(Boolean(retryBtn.props.disabled), false, '073-D1: Retry MUST stay enabled after clean saved slide CRUD')
  retryBtn.props.onClick()
  await root.flush()
  assert.equal(world.ticketFetches.length, 2, '073-D1: Retry after clean CRUD must mint fresh ticket #2')
  assert.notEqual(root.getIframe().frameObj, firstMount.frameObj, '073-D1: Retry must remount iframe')
  root.unmount()
})

await check('073-D2 regression: keyboard shortcuts (E/G/B/Ctrl+S) and SlideThumbnailStrip CRUD/DnD/Refine stay DISABLED on loaded error page / timeout (and unlock on recovery)', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const refineCalls = []
  const twoSlideStructure = {
    slides: [
      { slide_id: 's1', title: 'Slide 1', layout: 'L01' },
      { slide_id: 's2', title: 'Slide 2', layout: 'L02' },
    ],
  }
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({
    slideCount: 2,
    slideStructure: twoSlideStructure,
    onRefineSlide: (target) => refineCalls.push(target),
  })))
  await root.flush()
  const firstMount = root.getIframe()

  // Error page loads -> viewerHasLoaded = true, then times out at 20s -> viewerReadyFailed = true, viewerIsReady = false
  firstMount.iframeNode.props.onLoad({ currentTarget: firstMount.frameObj })
  await root.flush()
  await root.advanceBy(20_000)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), true, 'error page timed out at 20s')

  // SlideThumbnailStrip editing props MUST ALL be disabled while !viewerIsReady
  const stripFailed = world.getLatestStripProps()
  assert.ok(stripFailed, 'SlideThumbnailStrip mounted')
  assert.equal(stripFailed.onDuplicateSlide, undefined, '073-D2: onDuplicateSlide disabled on failed frame')
  assert.equal(stripFailed.onDeleteSlide, undefined, '073-D2: onDeleteSlide disabled on failed frame')
  assert.equal(stripFailed.onDeleteSlides, undefined, '073-D2: onDeleteSlides disabled on failed frame')
  assert.equal(stripFailed.onChangeLayout, undefined, '073-D2: onChangeLayout disabled on failed frame')
  assert.equal(stripFailed.onReorderSlides, undefined, '073-D2: onReorderSlides disabled on failed frame')
  assert.equal(stripFailed.enableDragDrop, false, '073-D2: enableDragDrop false on failed frame')
  assert.equal(stripFailed.onRefineSlide, undefined, '073-D2: onRefineSlide disabled on failed frame')
  assert.equal(stripFailed.onSelectionChange, undefined, '073-D2: onSelectionChange disabled on failed frame')

  // Keyboard editing shortcuts E / G / B / Ctrl+S MUST send 0 editing commands to the failed iframe
  const postedBeforeKeys = world.postedMessages.length
  const makeKey = (key, extra = {}) => ({
    key,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: { tagName: 'DIV', closest: () => null },
    preventDefaultCalled: false,
    preventDefault() { this.preventDefaultCalled = true },
    ...extra,
  })
  const evE = makeKey('e')
  const evG = makeKey('g')
  const evB = makeKey('b')
  const evS = makeKey('s', { ctrlKey: true })
  world.fakeWindow.dispatchKeydown(evE)
  world.fakeWindow.dispatchKeydown(evG)
  world.fakeWindow.dispatchKeydown(evB)
  world.fakeWindow.dispatchKeydown(evS)
  await root.flush()

  const editingPosted = world.postedMessages.slice(postedBeforeKeys).map((m) => m.msg?.action)
  assert.deepEqual(editingPosted, [], `073-D2: E/G/B/Ctrl+S must send 0 editing commands while unready (got ${JSON.stringify(editingPosted)})`)
  assert.equal(evE.preventDefaultCalled, true)
  assert.equal(evG.preventDefaultCalled, true)
  assert.equal(evB.preventDefaultCalled, true)
  assert.equal(evS.preventDefaultCalled, true)
  assert.equal(refineCalls.length, 0)

  // Retry -> new frame loads & answers -> SlideThumbnailStrip CRUD/DnD/Refine and E shortcut unlock cleanly!
  findButtonByText(root.tree, /^retry$/i)[0].props.onClick()
  await root.flush()
  const secondMount = root.getIframe()
  secondMount.iframeNode.props.onLoad({ currentTarget: secondMount.frameObj })
  await root.flush()
  await root.advanceBy(3_000)
  respondToLatestPoll(world, secondMount.frameObj, { success: true, data: { index: 0, total: 2 } })
  await root.flush()

  const stripReady = world.getLatestStripProps()
  assert.equal(typeof stripReady.onDuplicateSlide, 'function', 'onDuplicateSlide re-enabled after Retry recovery')
  assert.equal(typeof stripReady.onDeleteSlide, 'function', 'onDeleteSlide re-enabled after Retry recovery')
  assert.equal(typeof stripReady.onReorderSlides, 'function', 'onReorderSlides re-enabled after Retry recovery')
  assert.equal(stripReady.enableDragDrop, true, 'enableDragDrop re-enabled after Retry recovery')
  assert.equal(typeof stripReady.onRefineSlide, 'function', 'onRefineSlide re-enabled after Retry recovery')
  const postedBeforeUnlockedKey = world.postedMessages.length
  world.fakeWindow.dispatchKeydown(makeKey('g'))
  await root.flush()
  assert.ok(
    world.postedMessages.slice(postedBeforeUnlockedKey).some((m) => m.msg?.action === 'showGridOverlay'),
    'G shortcut works again once frame is verified ready',
  )
  // Stale callback invocation after a later iframe error must ALSO be refused by beginStudioNativeSlideMutation!
  const staleDuplicate = stripReady.onDuplicateSlide
  secondMount.iframeNode.props.onError({ currentTarget: secondMount.frameObj })
  await root.flush()
  const postedBeforeStaleDup = world.postedMessages.length
  await staleDuplicate(0)
  await root.flush()
  assert.deepEqual(
    world.postedMessages.slice(postedBeforeStaleDup).map((m) => m.msg?.action),
    [],
    '073-D2: stale onDuplicateSlide callback refused by beginStudioNativeSlideMutation when frame is unready',
  )
  root.unmount()

  // OFF parity: when 073 is OFF, onLoad unlocks SlideThumbnailStrip CRUD/DnD/Refine immediately
  const offWorld = createViewerWorld({})
  const offRoot = offWorld.mountRoot()
  offRoot.render(React.createElement(offWorld.PresentationViewer, baseViewerProps({
    slideCount: 2,
    slideStructure: twoSlideStructure,
    onRefineSlide: () => {},
  })))
  await offRoot.flush()
  const offMount = offRoot.getIframe()
  offMount.iframeNode.props.onLoad({ currentTarget: offMount.frameObj })
  await offRoot.flush()
  const offStrip = offWorld.getLatestStripProps()
  assert.equal(typeof offStrip?.onDuplicateSlide, 'function', '073-D2 OFF parity: SlideThumbnailStrip CRUD active onLoad')
  assert.equal(offStrip?.enableDragDrop, true, '073-D2 OFF parity: enableDragDrop true onLoad')
  offRoot.unmount()
})

await check('timer cleanup: URL change cancels old 20s timer and starts a fresh one; unmount cancels active timer cleanly', async () => {
  const world = createViewerWorld({ [FLAG]: 'true' })
  const root = world.mountRoot()
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({ presentationUrl: DECK_URL, presentationId: 'deck-073' })))
  root.getIframe()
  await root.flush()
  assert.equal(world.clock.count20sTimers(), 1)

  // Advance 15s on Deck A, then navigate to Deck B
  await root.advanceBy(15_000)
  root.render(React.createElement(world.PresentationViewer, baseViewerProps({ presentationUrl: DECK_URL_B, presentationId: 'deck-073-b' })))
  root.getIframe()
  await root.flush()
  assert.equal(world.clock.count20sTimers(), 1, 'only Deck B 20s timer should exist after switching URL')

  // Advance 10s (25s since Deck A, only 10s since Deck B) -> Deck A's timer MUST have been cleared!
  await root.advanceBy(10_000)
  assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, 'old Deck A timer must NOT fire after switching to Deck B')

  // Unmount mid-wait -> 0 readiness timers left, advancing 30s does not throw
  root.unmount()
  await root.flush()
  assert.equal(world.clock.count20sTimers(), 0, 'unmount must clear active 20s readiness timer')
  await root.advanceBy(30_000)
})

// ============================================================================
// 6. CA2-2427 / CA2-2565 OFF parity & studio-073-viewer-ready-strip.mjs recovery
// ============================================================================
console.log('6. CA2-2427 / CA2-2565 OFF parity & strip recovery to c7daa2a7')

await check('CA2-2427 OFF parity across all nonliteral flag values: onLoad unlocks immediately, 0 readiness timers, no onError/banner', async () => {
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = val === undefined ? {} : { [FLAG]: val }
    const world = createViewerWorld(env)
    const apiEvents = []
    const root = world.mountRoot()
    root.render(React.createElement(world.PresentationViewer, baseViewerProps({
      onApiReady: (api) => apiEvents.push(api),
    })))
    const { iframeNode, frameObj } = root.getIframe()
    await root.flush()

    assert.equal(world.clock.count20sTimers(), 0, `OFF (${String(val)}): must start ZERO 20s readiness timers`)
    assert.equal(iframeNode.props.onError, undefined, `OFF (${String(val)}): iframe must have no onError prop`)

    // onLoad unlocks controls immediately as before (without waiting for getCurrentSlideInfo)
    iframeNode.props.onLoad({ currentTarget: frameObj })
    await root.flush()
    assert.equal(apiEvents.some((a) => a !== null), true, `OFF (${String(val)}): onLoad must unlock controls immediately`)

    await root.advanceBy(25_000)
    assert.equal(textOf(root.tree).includes(EXACT_ERROR_TEXT), false, `OFF (${String(val)}): never shows 073 timeout error`)
    root.unmount()
  }
})

await check('strict NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === "true" gate & exact strip recovery to c7daa2a7 with drift/dup RED', async () => {
  const src = readFile(VIEWER_PATH)
  assert.ok(
    src.includes("process.env.NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === 'true'")
    || src.includes('process.env.NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === "true"'),
    `${VIEWER_PATH} must gate Piece 073 behind strict NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === 'true'`,
  )

  const strip073 = await import('./studio-073-viewer-ready-strip.mjs')
  const { stripStopExport065Later } = await import('./studio-065-stop-export-strip.mjs')
  assert.equal(typeof strip073.stripViewerReady073, 'function')
  assert.equal(typeof strip073.stripViewerReady073Later, 'function')

  const peeled = strip073.stripViewerReady073(VIEWER_PATH, src)
  assert.equal(
    stripStopExport065Later(VIEWER_PATH, peeled),
    gitShow('49e79b99abfecd64a9a66b32adf8c7c2617e5de4', VIEWER_PATH),
    `stripStopExport065Later(stripViewerReady073(${VIEWER_PATH})) must recover 49e79b99 byte-for-byte`,
  )
  assert.throws(() => strip073.stripViewerReady073(VIEWER_PATH, peeled), { code: 'ERR_ASSERTION' }, 'strict 2nd pass must throw')
  assert.equal(strip073.stripViewerReady073Later(VIEWER_PATH, src), peeled, 'Later strip recovers pre-073 byte-for-byte')
  assert.equal(strip073.stripViewerReady073Later(VIEWER_PATH, peeled), peeled, 'Later strip idempotent on pre-073')
  const sentinel = '\n// unrelated-073-sentinel\n'
  assert.equal(strip073.stripViewerReady073Later(VIEWER_PATH, src + sentinel), peeled + sentinel, 'Later strip preserves unrelated edits')

  const [firstAfter] = strip073.VIEWER_READY_073_PAIRS[VIEWER_PATH][0]
  const mid = Math.max(1, Math.floor(firstAfter.length / 2))
  const drifted = src.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT073*/${firstAfter.slice(mid)}`)
  assert.throws(() => strip073.stripViewerReady073(VIEWER_PATH, drifted), { code: 'ERR_ASSERTION' }, 'strict drift must fail')
  assert.throws(() => strip073.stripViewerReady073Later(VIEWER_PATH, drifted), { code: 'ERR_ASSERTION' }, 'later drift must fail')
  assert.throws(() => strip073.stripViewerReady073Later(VIEWER_PATH, `${src}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, 'duplicate hunk must fail')
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
