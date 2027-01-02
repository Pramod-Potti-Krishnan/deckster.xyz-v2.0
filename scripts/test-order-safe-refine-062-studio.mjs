// Piece 062 (E01-4 / E06-11): Keep a restorable version before panel Refine — Studio 100% offline proof suite.
// Verifies:
//   1. CA2-2565 switch gating: NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true' (default OFF), effective ONLY
//      together with STUDIO_VERSION_HISTORY_V2_ENABLED (NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 === 'true').
//      Gates ALL three 062 behaviors (Show -> Version history, both switcher removals on finished decks, and
//      "Restore previous deck" links + versionHistoryBridge subscriptions in BOTH panels).
//      V2 ON + SAFE_REFINE OFF (or nonliteral "1"/"TRUE"/"yes"/" true "), both OFF, and SAFE_REFINE ON without V2
//      ALL match 7ef141be in all three places while keeping the profile menu & history bridge on V2 alone.
//   2. Returning stage-6 sessions (REPAIR-GEMINI-C): with 3 DISTINCT URLs/IDs restored under Custom ('blank')
//      and Strawman ('strawman') via the real useDecksterWebSocketV2 hook, BOTH toolbars (Studio shell &
//      outside-Studio shell) render ONLY a single existing "Final" action beside "Version history" in Show
//      (no old three-way menu, no automatic navigation, no new words, no automatic restore). Selecting "Final"
//      triggers exactly 1 onVersionSwitch('final'), 0 restore requests, hides "Final" once 'final' is active,
//      and binds VersionHistoryPanelV2 to the finished deck (keeping full-deck warning & createBackup: true).
//   3. Removing the unreachable legacy VersionHistoryPanel mount stays ungated; VersionHistoryPanelV2 + 054
//      build-guard props remain intact.
//   4. Preserves app/builder/page.tsx and lib/studio-version-history-v2.ts untouched, plus exact 48103823
//      strip recovery and drift/duplication detection.
// Zero Chrome, zero Playwright, zero next build, zero live network calls.
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import net from 'node:net'
import dns from 'node:dns'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createEnvironment, installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'
import { esmPackages, lucideStub } from './studio-chat-harness/esm-packages.mjs'
import { stripVersionCheck060D2Idempotent } from './studio-060-version-check-strip.mjs'
import { stripSafeSlideMenu063Later } from './studio-063-safe-slide-menu-strip.mjs'
import { stripStopExport065Later } from './studio-065-stop-export-strip.mjs'
import { stripRefineStatus068Later } from './studio-068-refine-status-strip.mjs'
import { stripCostAlerts080Later } from './studio-080-cost-alerts-strip.mjs'
import { stripErrorPage079Later } from './studio-079-error-page-strip.mjs'
import { stripDraftWhileBusy078Later } from './studio-078-draft-while-busy-strip.mjs'
import { stripNoCheckout077Later } from './studio-077-no-checkout-strip.mjs'
import { stripOutlineDetail072Later } from './studio-072-outline-detail-strip.mjs'
import { stripJobEnd069Later } from './studio-069-job-end-strip.mjs'
import { stripViewerReady073Later } from './studio-073-viewer-ready-strip.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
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

const BASE_COMMIT = '48103823180a71a4e2b4afdc4d36905eb262e0b3'
const JOIN_1B_MID_COMMIT = '87c12f57700f10db17db975e67ea5bdcce3475ee'
const UAT_BASELINE_COMMIT = '7ef141be02870c413b59741cc9b38240e73528fd'
const VIEWER_PATH = 'components/presentation-viewer.tsx'
const ADD_SLIDE_V2_PATH = 'components/studio-add-slide-v2.tsx'
const SLIDE_GEN_PANEL_PATH = 'components/slide-generation-panel/index.tsx'
const VH_LIB_PATH = 'lib/studio-version-history-v2.ts'
const WS_HOOK_PATH = 'hooks/use-deckster-websocket-v2.ts'
const PAGE_PATH = 'app/builder/page.tsx'
const VIEWER_ORIGIN = 'https://layout.example.test'

const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

// Load the real URL policy module once so toolbar checks use Studio's real allowlist validator.
const urlPolicyLoader = createModuleLoader({
  root: repo,
  globals: { URL, console: { log() {}, info() {}, warn() {}, error() {} }, process: { env: {} } },
  stubs: {},
})
const { createLayoutViewerUrlPolicy, evaluateLayoutViewerUrl } = urlPolicyLoader.load('lib/layout-viewer-url-policy.ts')
const TEST_URL_POLICY = createLayoutViewerUrlPolicy(VIEWER_ORIGIN)

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.stack ?? error?.message ?? error).split('\n').slice(0, 8).join('\n       ')}`)
  }
}

const tick = () => new Promise((r) => setImmediate(r))
const settle = async (rounds = 10) => {
  for (let i = 0; i < rounds; i += 1) await tick()
}

// ---------------------------------------------------------------------------
// AST toolbar renderer for components/presentation-viewer.tsx
// ---------------------------------------------------------------------------
const FRAGMENT = '__Fragment'
const jsx = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) })
const JSX_OPTIONS = {
  jsx: ts.JsxEmit.React,
  jsxFactory: '__jsx',
  jsxFragmentFactory: FRAGMENT,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
}

function findNode(node, predicate) {
  if (predicate(node)) return node
  let match
  ts.forEachChild(node, (child) => { if (!match) match = findNode(child, predicate) })
  return match
}

function findAllNodes(node, predicate, out = []) {
  if (!node || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) findAllNodes(child, predicate, out)
    return out
  }
  if (predicate(node)) out.push(node)
  findAllNodes(node.children, predicate, out)
  return out
}

function treeText(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(treeText).join('')
  return treeText(node.children)
}

function findShowDropdown(tree) {
  // Works for both studioShell=true (data-studio-authoring-menu="show") and studioShell=false (DropdownMenu whose trigger has text "Show")
  const byAttr = findAllNodes(tree, (n) => n.props?.['data-studio-authoring-menu'] === 'show')[0]
  if (byAttr) return byAttr
  const menus = findAllNodes(tree, (n) => n.type === 'DropdownMenu')
  for (const menu of menus) {
    const trigger = findAllNodes(menu, (n) => n.type === 'DropdownMenuTrigger')[0]
    if (trigger && treeText(trigger).trim() === 'Show') {
      return findAllNodes(menu, (n) => n.type === 'DropdownMenuContent')[0] ?? menu
    }
  }
  return null
}

function summarizeToolbarVersionControls(tree) {
  const showMenu = findShowDropdown(tree)
  assert.ok(showMenu, 'Show dropdown menu must render')
  const showItems = findAllNodes(showMenu, (n) => n.type === 'DropdownMenuItem').map((n) => treeText(n).trim())
  const showLabels = findAllNodes(showMenu, (n) => n.type === 'DropdownMenuLabel').map((n) => treeText(n).trim())
  const switchButtons = findAllNodes(tree, (n) => n.type === 'button' && n.props?.title === 'Switch version').map((n) => treeText(n).trim())
  return {
    showItems,
    showLabels,
    switchButtons,
    hasShowVersionHistory: showItems.includes('Version history'),
    hasShowFinalAction: showItems.includes('Final'),
    hasCustom: showItems.includes('Custom') || findAllNodes(tree, (n) => n.type === 'DropdownMenuItem' && treeText(n).trim() === 'Custom').length > 0,
    hasStrawman: showItems.includes('Strawman') || findAllNodes(tree, (n) => n.type === 'DropdownMenuItem' && treeText(n).trim() === 'Strawman').length > 0,
    hasVersionLabel: showLabels.includes('Version'),
    hasClassicSwitchButton: switchButtons.length > 0,
  }
}

function compileViewerToolbar(sourceText = readFile(VIEWER_PATH)) {
  const ast = ts.createSourceFile(VIEWER_PATH, sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const authoringDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && n.name.getText(ast) === 'authoringControls')
  assert.ok(authoringDecl, 'authoringControls must be declared in presentation-viewer.tsx')
  let toolbarBlock = authoringDecl
  while (toolbarBlock && !ts.isArrowFunction(toolbarBlock)) toolbarBlock = toolbarBlock.parent
  assert.ok(toolbarBlock, 'authoringControls must sit inside the toolbar arrow block')
  const js = ts.transpileModule(`(${toolbarBlock.getText(ast)})();`, {
    compilerOptions: JSX_OPTIONS,
    fileName: 'viewer-toolbar-062.tsx',
  }).outputText
  const script = new vm.Script(`with (__scope) { ${js} }`)
  return (overrides = {}) => {
    const calls = []
    let vhV2Open = false
    let bridgeOpens = 0
    const record = (name) => (...args) => { calls.push([name, ...args]); return undefined }
    const env = { ...(overrides.env ?? {}) }
    const derivedV2 = overrides.STUDIO_VERSION_HISTORY_V2_ENABLED !== undefined
      ? overrides.STUDIO_VERSION_HISTORY_V2_ENABLED
      : env.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 === 'true'
    const scope = {
      __jsx: jsx,
      [FRAGMENT]: FRAGMENT,
      process: { env },
      studioShell: true,
      isFullscreen: false,
      viewerIsReady: true,
      templateBuilderEnabled: false,
      presentViewOnlyActive: false,
      isGenerating: false,
      showToolbar: true,
      buildMutating: false,
      isBuildMutatingRef: { current: false },
      isFullscreenRef: { current: false },
      studioBuildGuardEnabled: false,
      BUILD_MUTATING_REASON: 'Available when the build ends.',
      STUDIO_VERSION_HISTORY_V2_ENABLED: derivedV2,
      VIEWER_ORIGIN,
      LAYOUT_URL_CONFIG_ERROR: null,
      LAYOUT_VIEWER_URL_POLICY: TEST_URL_POLICY,
      evaluateLayoutViewerUrl,
      approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
      versionHistoryBridge: {
        open: () => { bridgeOpens += 1; vhV2Open = true; return true },
        isAvailable: () => true,
      },
      setVersionHistoryV2Open: (next) => { vhV2Open = typeof next === 'function' ? next(vhV2Open) : next },
      templateIngestEnabled: false,
      canSaveTemplate: true,
      templateSaveGate: { canSave: true, disabledReason: null, sourcePresentationId: 'deck-final' },
      templateModeAvailable: true,
      templateModeOn: false,
      templateSelectionLocked: false,
      studioPartialArtifact: false,
      studioWorkflowRequest: null,
      toolbarTemplateMenuOpen: false,
      toolbarTemplatePickerOpen: false,
      onStudioFormatRequested: record('onStudioFormatRequested'),
      studioFormatBusy: false,
      studioFormatSelection: null,
      studioTabPausedHint: undefined,
      isSlideMutationPending: false,
      isEditMode: false,
      isGridActive: false,
      isBordersActive: false,
      isSaving: false,
      saveStatus: 'saved',
      resolvedTheme: 'light',
      activeVersion: 'final',
      strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
      finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
      ADD_SLIDE_V2_ENABLED: false,
      STUDIO_DISABLED_REASONS_ENABLED: false,
      STUDIO_SLIDE_COUNT_SYNC_ENABLED: false,
      addSlideV2Settings: null,
      buildThemeSelection: null,
      slideThumbnails: [],
      replacePicture: { visible: false },
      studioToolbarCleanup: false,
      currentSlide: 1,
      totalSlides: 5,
      slideCount: 5,
      visualTotalSlides: 5,
      syncedFooterTotal: () => 5,
      toolbarOffset: 0,
      authoringStripRef: { current: null },
      viewerInteractionIntentRef: { current: 0 },
      toolbarDropdownPortalContainer: null,
      downloadControls: 'DOWNLOAD',
      onOpenGenerationPanel: record('onOpenGenerationPanel'),
      onGenerateSlide: record('onGenerateSlide'),
      onSelectTemplate: record('onSelectTemplate'),
      onTemplateModeChange: record('onTemplateModeChange'),
      onVersionSwitch: record('onVersionSwitch'),
      handleAddSlide: record('handleAddSlide'),
      handleFullscreen: record('handleFullscreen'),
      handleInsertTable: record('handleInsertTable'),
      handleInsertChart: record('handleInsertChart'),
      handleInsertTextBox: record('handleInsertTextBox'),
      handleInsertImage: record('handleInsertImage'),
      handleInsertInfographic: record('handleInsertInfographic'),
      handleInsertDiagram: record('handleInsertDiagram'),
      handleSaveChanges: record('handleSaveChanges'),
      handleToggleBorders: record('handleToggleBorders'),
      handleToggleEditModeButton: record('handleToggleEditModeButton'),
      handleToggleGrid: record('handleToggleGrid'),
      setShowPresentationSettings: record('setShowPresentationSettings'),
      setShowTemplateIngest: record('setShowTemplateIngest'),
      setShowTemplateSave: record('setShowTemplateSave'),
      setShowThemePanel: record('setShowThemePanel'),
      setTheme: record('setTheme'),
      setToolbarTemplateMenuOpen: record('setToolbarTemplateMenuOpen'),
      setToolbarTemplatePickerOpen: record('setToolbarTemplatePickerOpen'),
      studioAuthoringPortalTarget: 'target:authoring',
      studioPresentPortalTarget: 'target:present',
      toolbarPortalTarget: 'target:header',
      createPortal: (child, target) => ({ type: 'Portal', props: { target }, children: [child] }),
      cn: (...parts) => parts.flat(Infinity).filter((p) => typeof p === 'string' && p).join(' '),
      ...overrides,
      process: { env },
      STUDIO_VERSION_HISTORY_V2_ENABLED: derivedV2,
    }
    const proxy = new Proxy(scope, {
      has: (target, key) => typeof key === 'string' && (key in target || (/^[A-Z]/.test(key) && !(key in globalThis))),
      get: (target, key) => (key === Symbol.unscopables ? undefined : key in target ? target[key] : String(key)),
    })
    const tree = script.runInContext(vm.createContext({ __scope: proxy, console }))
    return {
      tree,
      calls,
      get versionHistoryV2Open() { return vhV2Open },
      get bridgeOpens() { return bridgeOpens },
    }
  }
}

// ---------------------------------------------------------------------------
// Shared interactive VersionHistoryPanelV2 + mock Layout iframe world
// ---------------------------------------------------------------------------
function createInteractiveVersionHistoryWorld({ env = {}, fetchImpl, versionsByUrl = null, initialIframeSrc = `${VIEWER_ORIGIN}/p/deck-062` } = {}) {
  const messageListeners = new Set()
  const keydownListeners = new Set()
  const posted = []
  const iframeLoadListeners = new Set()

  const fakeWindow = {
    sessionStorage: null,
    localStorage: { getItem: () => null },
    addEventListener(type, fn) {
      if (type === 'message') messageListeners.add(fn)
      if (type === 'keydown') keydownListeners.add(fn)
    },
    removeEventListener(type, fn) {
      if (type === 'message') messageListeners.delete(fn)
      if (type === 'keydown') keydownListeners.delete(fn)
    },
    dispatchMessage(event) {
      for (const fn of Array.from(messageListeners)) fn(event)
    },
    setTimeout,
    clearTimeout,
  }
  const fakeDocument = { activeElement: null }

  const defaultVersions = [
    {
      version_id: 'v_after_refine',
      created_at: '2027-01-02T10:30:00.000Z',
      created_by: 'user',
      change_summary: 'Refined slide 2',
    },
    {
      version_id: 'v_before_refine',
      created_at: '2027-01-02T10:29:15.000Z',
      created_by: 'user',
      change_summary: 'Before Refine · slide 2 · ab12cd34',
    },
  ]

  const contentWindow = {
    postMessage(msg, targetOrigin) {
      const srcAtPost = iframe.src
      posted.push({ msg, targetOrigin, iframeSrc: srcAtPost })
      queueMicrotask(() => {
        if (msg.action === 'getVersionHistory') {
          const entry = versionsByUrl?.[srcAtPost]
          const versions = entry ? entry.versions : defaultVersions
          const currentVersionId = entry ? entry.currentVersionId : 'v_after_refine'
          fakeWindow.dispatchMessage({
            origin: VIEWER_ORIGIN,
            source: contentWindow,
            data: {
              success: true,
              action: 'getVersionHistory',
              requestId: msg.requestId,
              currentVersionId,
              versions,
            },
          })
        } else if (msg.action === 'forceSave') {
          fakeWindow.dispatchMessage({
            origin: VIEWER_ORIGIN,
            source: contentWindow,
            data: { success: true, action: 'forceSave', requestId: msg.requestId },
          })
          fakeWindow.dispatchMessage({
            origin: VIEWER_ORIGIN,
            source: contentWindow,
            data: { type: 'saveStatusChanged', status: 'saved', hasPendingChanges: false },
          })
        } else if (msg.action === 'restoreVersion') {
          fakeWindow.dispatchMessage({
            origin: VIEWER_ORIGIN,
            source: contentWindow,
            data: { success: true, action: 'restoreVersion', requestId: msg.requestId },
          })
        }
      })
    },
  }
  const iframe = {
    src: initialIframeSrc,
    contentWindow,
    addEventListener(type, fn) { if (type === 'load') iframeLoadListeners.add(fn) },
    removeEventListener(type, fn) { if (type === 'load') iframeLoadListeners.delete(fn) },
  }

  const lucideProxy = new Proxy({}, {
    get: (_t, name) => (props) => React.createElement('span', { 'data-icon': String(name), ...props }),
  })
  const simpleComp = (tag) => (props) => React.createElement(tag, props, props?.children)

  const loader = createModuleLoader({
    root: repo,
    globals: {
      window: fakeWindow,
      document: fakeDocument,
      fetch: fetchImpl ?? (async () => { throw new Error('unexpected fetch') }),
      crypto: { randomUUID: () => 'job-062-async-1' },
      URL,
      setTimeout,
      clearTimeout,
      console: { log() {}, info() {}, warn() {}, error() {} },
      process: { env: { ...env } },
    },
    stubs: {
      react: React,
      'react-dom': { createPortal: (node) => node },
      'lucide-react': lucideProxy,
      '@/lib/utils': { cn: (...parts) => parts.filter(Boolean).join(' ') },
      '@/lib/config': {
        features: {
          slideComposerAsyncEnabled: env.__ASYNC_SLIDE_COMPOSE__ === 'true',
          slideComposerTraceEnabled: false,
        },
      },
      '@/lib/theme-builder': { FALLBACK_THEME_PRESETS: [] },
      '@/hooks/use-knowledge-graph': { useKnowledgeGraph: () => ({ isEntitled: false, isSubscribed: false }) },
      '@/lib/studio-panel-eyebrow': { slidePanelEyebrow: () => ({ label: '', detail: '' }) },
      '@/components/studio-panel-eyebrow': { StudioPanelEyebrow: () => null },
      '@/lib/studio-deck-changed-notice': { reportDeckChange() {} },
      '@/lib/studio-slide-delete-refresh': {
        STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED: false,
        studioSlideDeleteRefresh: { acknowledged: () => true },
      },
      '@/components/generation-panel/shared/generation-input': {
        GenerationInput: ({ prompt, onPromptChange, onSubmit, isGenerating, error }) =>
          React.createElement(
            'div',
            { 'data-gen-input': 'true' },
            React.createElement('textarea', {
              value: prompt,
              onChange: (e) => onPromptChange(e.target.value),
            }),
            React.createElement('button', {
              type: 'button',
              'data-gen-submit': 'true',
              disabled: isGenerating,
              onClick: onSubmit,
            }, 'Submit'),
            error ? React.createElement('p', { role: 'alert' }, error) : null,
          ),
      },
      '@/components/generation-panel/shared/collapsible-section': {
        CollapsibleSection: ({ children }) => React.createElement('div', null, children),
      },
      '@/components/ui/popover': {
        Popover: simpleComp('div'),
        PopoverContent: simpleComp('div'),
        PopoverTrigger: simpleComp('div'),
      },
      '@/components/ui/input': { Input: (p) => React.createElement('input', p) },
      '@/components/ui/select': {
        Select: simpleComp('div'),
        SelectContent: simpleComp('div'),
        SelectItem: simpleComp('div'),
        SelectTrigger: simpleComp('div'),
        SelectValue: simpleComp('span'),
      },
      '@/components/ui/switch': { Switch: (p) => React.createElement('input', { type: 'checkbox', ...p }) },
      '@/components/ui/textarea': { Textarea: (p) => React.createElement('textarea', p) },
    },
  })

  const vhLib = loader.load(VH_LIB_PATH)
  const { VersionHistoryPanelV2 } = loader.load('components/version-history-panel-v2.tsx')

  return {
    loader,
    vhLib,
    VersionHistoryPanelV2,
    iframe,
    posted,
    fakeWindow,
  }
}

// Mount the REAL hooks/use-deckster-websocket-v2.ts offline (autoConnect: false) for returning stage-6 session tests.
async function mountRealWsHook({ sessionId = 'sess-062-return', extraEnv = {} } = {}) {
  const processEnv = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_LAYOUT_SERVICE_URL: VIEWER_ORIGIN,
    NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
    NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true',
    ...extraEnv,
  }
  const env = createEnvironment({ processEnv })
  const authUser = { id: 'user-062', email: 'user-062@example.invalid' }
  const loader = createModuleLoader({
    root: repo,
    globals: env.globals,
    stubs: { ...(await esmPackages(repo)), react: React, 'lucide-react': lucideStub(React) },
    fileStubs: {
      'hooks/use-auth': { useAuth: () => ({ user: authUser, isLoading: false }) },
      'hooks/use-toast': { toast() {}, useToast: () => ({ toast() {} }) },
    },
  })
  const wsMod = loader.load(WS_HOOK_PATH)
  let latest = null
  function HookHost() {
    latest = wsMod.useDecksterWebSocketV2({
      autoConnect: false,
      existingSessionId: sessionId,
      reconnectOnError: false,
    })
    return React.createElement('div')
  }
  const root = new Root()
  root.setElement(React.createElement(HookHost))
  root.flush()
  await settle(4)
  return {
    get state() { return latest },
    flush: async () => { root.flush(); await settle(4); root.flush() },
    unmount: () => root.unmount(),
  }
}

console.log('Piece 062 Studio offline proof suite (CA2-2565 + returning stage-6 sessions)')

// ============================================================================
// 1. PresentationViewer: both switches ON, clean finished menu, & legacy mount
// ============================================================================
console.log('1. PresentationViewer Show menu, switch matrix (vs 7ef141be), & legacy mount removal')

await check('both switches ON: finished deck (activeVersion=final) puts ONLY Version history under Show and suppresses Custom/Strawman/Switch version in BOTH shells', () => {
  const renderToolbar = compileViewerToolbar()
  const bothOnEnv = {
    NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
    NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true',
  }

  for (const studioShell of [true, false]) {
    const res = renderToolbar({
      env: bothOnEnv,
      studioShell,
      activeVersion: 'final',
      strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
      finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
      approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
    })
    const summary = summarizeToolbarVersionControls(res.tree)
    assert.equal(summary.hasShowVersionHistory, true, `studioShell=${studioShell}: Show menu on finished deck must offer "Version history"`)
    assert.equal(summary.hasShowFinalAction, false, `studioShell=${studioShell}: ordinary final view must NOT render returning "Final" action`)
    assert.equal(summary.hasCustom, false, `studioShell=${studioShell}: finished deck must NOT offer Custom`)
    assert.equal(summary.hasStrawman, false, `studioShell=${studioShell}: finished deck must NOT offer Strawman`)
    assert.equal(summary.hasVersionLabel, false, `studioShell=${studioShell}: finished deck must NOT render Version label`)
    assert.equal(summary.hasClassicSwitchButton, false, `studioShell=${studioShell}: finished deck must NOT render Switch version button`)

    const showMenu = findShowDropdown(res.tree)
    const vhItem = findAllNodes(showMenu, (n) => n.type === 'DropdownMenuItem' && treeText(n).trim() === 'Version history')[0]
    assert.ok(vhItem && typeof vhItem.props.onSelect === 'function', 'Version history item must wire onSelect')
    vhItem.props.onSelect()
    assert.equal(res.versionHistoryV2Open, true, 'clicking Show -> Version history must open Version History V2')
    assert.equal(res.calls.some(([name]) => name === 'onVersionSwitch'), false, 'must NEVER call onVersionSwitch')
  }

  // Loaded manual/blank deck (no finalPresentationUrl) exposes Version history under Show and NO returning Final action
  const manualDeck = renderToolbar({
    env: bothOnEnv,
    studioShell: true,
    activeVersion: 'blank',
    strawmanPreviewUrl: null,
    finalPresentationUrl: null,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-blank`,
  })
  const manualSummary = summarizeToolbarVersionControls(manualDeck.tree)
  assert.equal(manualSummary.hasShowVersionHistory, true, 'loaded manual deck exposes Version history under Show')
  assert.equal(manualSummary.hasShowFinalAction, false, 'manual deck without finalPresentationUrl must NOT show Final action')

  // Pre-final strawman preview (finalPresentationUrl null) leaves pre-final switcher untouched and NO returning Final action
  for (const studioShell of [true, false]) {
    const preFinal = renderToolbar({
      env: bothOnEnv,
      studioShell,
      activeVersion: 'strawman',
      strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
      finalPresentationUrl: null,
      approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    })
    const preSummary = summarizeToolbarVersionControls(preFinal.tree)
    assert.equal(preSummary.hasShowVersionHistory, true, `studioShell=${studioShell}: pre-final loaded deck exposes Version history`)
    assert.equal(preSummary.hasStrawman, true, `studioShell=${studioShell}: pre-final strawman keeps Strawman switcher until final exists`)
    assert.equal(preSummary.hasShowFinalAction, false, `studioShell=${studioShell}: pre-final deck must NOT render Final action`)
    if (!studioShell) assert.equal(preSummary.hasClassicSwitchButton, true, 'classic pre-final keeps Switch version button')
  }

  // Partial artifact leaves partial switcher untouched and NO returning Final action
  for (const studioShell of [true, false]) {
    const partial = renderToolbar({
      env: bothOnEnv,
      studioShell,
      studioPartialArtifact: true,
      activeVersion: 'strawman',
      strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
      finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
      approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    })
    const partialSummary = summarizeToolbarVersionControls(partial.tree)
    assert.equal(partialSummary.hasShowFinalAction, studioShell, `studioShell=${studioShell}: partial keeps existing switcher untouched`)
    assert.equal(partialSummary.hasCustom && partialSummary.hasStrawman, true, `studioShell=${studioShell}: partial keeps Custom/Strawman switcher untouched`)
    assert.equal(
      findAllNodes(findShowDropdown(partial.tree), (n) => n.props?.['data-studio-show-final-version'] === 'true').length,
      0,
      'partial artifact must NEVER render returning Final shortcut',
    )
  }

  // Invalid / unapproved finalPresentationUrl or LAYOUT_URL_CONFIG_ERROR or !viewerIsReady must NEVER render returning Final action
  for (const badFinal of [null, '', '   ', 'javascript:alert(1)', 'https://unapproved.example.invalid/p/deck-final']) {
    const badRes = renderToolbar({
      env: bothOnEnv,
      studioShell: true,
      activeVersion: 'blank',
      strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
      finalPresentationUrl: badFinal,
      approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-blank`,
    })
    assert.equal(
      findAllNodes(findShowDropdown(badRes.tree), (n) => n.props?.['data-studio-show-final-version'] === 'true').length,
      0,
      `invalid finalPresentationUrl (${String(badFinal)}) must NOT render returning Final action`,
    )
  }
  const notReady = renderToolbar({
    env: bothOnEnv,
    studioShell: true,
    viewerIsReady: false,
    activeVersion: 'blank',
    strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-blank`,
  })
  assert.equal(summarizeToolbarVersionControls(notReady.tree).hasShowVersionHistory, false, 'viewerIsReady=false hides Show Version history')
  assert.equal(
    findAllNodes(findShowDropdown(notReady.tree), (n) => n.props?.['data-studio-show-final-version'] === 'true').length,
    0,
    'viewerIsReady=false hides returning Final action',
  )
})

await check('CA2-2565 PresentationViewer switch matrix vs 7ef141be: V2 ON + SAFE_REFINE OFF/nonliteral, both OFF, and SAFE_REFINE ON without V2 ALL match 7ef141be in both shells', () => {
  const renderCur = compileViewerToolbar(readFile(VIEWER_PATH))
  const renderUat = compileViewerToolbar(gitShow(UAT_BASELINE_COMMIT, VIEWER_PATH))

  const offEnvs = [
    // V2 ON + SAFE_REFINE OFF & nonliteral values (CA2-2565 #1 & #3: must match 7ef141be!)
    ...NONLITERAL_FLAG_VALUES.map((sr) => ({
      label: `V2=true, SAFE_REFINE=${String(sr)}`,
      env: { NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true', ...(sr !== undefined ? { NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: sr } : {}) },
    })),
    // Both OFF
    { label: 'both unset', env: {} },
    { label: 'both false', env: { NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'false', NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'false' } },
    // SAFE_REFINE ON without V2 (unset / false / nonliteral V2)
    ...NONLITERAL_FLAG_VALUES.map((v2) => ({
      label: `V2=${String(v2)}, SAFE_REFINE=true`,
      env: { ...(v2 !== undefined ? { NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: v2 } : {}), NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true' },
    })),
  ]

  for (const { label, env } of offEnvs) {
    for (const studioShell of [true, false]) {
      for (const activeVersion of ['final', 'blank', 'strawman']) {
        const props = {
          env,
          studioShell,
          activeVersion,
          strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
          finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
          approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-${activeVersion}`,
        }
        const curSummary = summarizeToolbarVersionControls(renderCur(props).tree)
        const uatSummary = summarizeToolbarVersionControls(renderUat(props).tree)
        assert.deepEqual(
          curSummary,
          uatSummary,
          `CA2-2565 parity mismatch vs 7ef141be (${label}, studioShell=${studioShell}, activeVersion=${activeVersion})`,
        )
        assert.equal(curSummary.hasShowVersionHistory, false, `${label}: Show -> Version history must be absent`)
        assert.equal(curSummary.hasCustom && curSummary.hasStrawman, true, `${label}: old switcher must stay present`)
        if (studioShell) assert.equal(curSummary.hasVersionLabel, true, `${label}: Studio shell keeps Version label`)
        else assert.equal(curSummary.hasClassicSwitchButton, true, `${label}: classic shell keeps Switch version button`)
      }
    }
  }
})

await check('unreachable legacy VersionHistoryPanel mount and import are removed (ungated per CA2-2565 #2) while VersionHistoryPanelV2 & V2 bridge stay intact on V2 alone', () => {
  const viewerSrc = readFile(VIEWER_PATH)
  assert.equal(/<VersionHistoryPanel(?![A-Za-z0-9_])/.test(viewerSrc), false, 'unreachable legacy <VersionHistoryPanel> mount must be removed')
  assert.equal(viewerSrc.includes("from './version-history-panel'"), false, 'unused legacy VersionHistoryPanel import must be removed')
  assert.ok(viewerSrc.includes('<VersionHistoryPanelV2 '), 'VersionHistoryPanelV2 mount must remain intact')
  assert.ok(
    viewerSrc.includes('if (!STUDIO_VERSION_HISTORY_V2_ENABLED || !VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR) return // VERSION-HISTORY-V2'),
    'versionHistoryBridge registration must remain gated on V2 alone',
  )
  assert.ok(
    viewerSrc.includes('building={studioBuildGuardEnabled ? buildMutating : Boolean(isGenerating)} buildingReason={studioBuildGuardEnabled ? BUILD_MUTATING_REASON : undefined} canRestore={studioBuildGuardEnabled ? () => !isBuildMutatingRef.current : undefined}'),
    '054 build-guard props on VersionHistoryPanelV2 must remain intact',
  )
  assert.ok(fs.existsSync(path.join(repo, 'components/version-history-panel.tsx')), 'legacy component file itself stays untouched')

  // Profile menu Version history stays on V2 alone even with SAFE_REFINE OFF
  const profileMenuSrc = readFile('components/user-profile-menu.tsx')
  assert.equal(profileMenuSrc.includes('NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED'), false, 'profile menu must stay on V2 alone')
})

// ============================================================================
// 2. Returning stage-6 sessions (REPAIR-GEMINI-C L29-32)
// ============================================================================
console.log('2. Returning stage-6 sessions (3 distinct URLs/IDs, Custom & Strawman, both shells)')

await check('REPAIR-GEMINI-C: returning stage-6 session saved under Custom (blank) and Strawman exposes ONLY Final beside Version history in BOTH shells, switches once with 0 restores, hides Final once active, and binds history to finished deck', async () => {
  const CUSTOM_ID = 'deck-custom-062-distinct'
  const STRAWMAN_ID = 'deck-strawman-062-distinct'
  const FINAL_ID = 'deck-final-062-distinct'
  const CUSTOM_URL = `${VIEWER_ORIGIN}/p/${CUSTOM_ID}`
  const STRAWMAN_URL = `${VIEWER_ORIGIN}/p/${STRAWMAN_ID}`
  const FINAL_URL = `${VIEWER_ORIGIN}/p/${FINAL_ID}`

  const versionsByUrl = {
    [CUSTOM_URL]: {
      currentVersionId: 'v_custom_cur',
      versions: [{ version_id: 'v_custom_cur', created_at: '2027-01-02T09:00:00.000Z', created_by: 'user', change_summary: 'Custom blank deck draft' }],
    },
    [STRAWMAN_URL]: {
      currentVersionId: 'v_strawman_cur',
      versions: [{ version_id: 'v_strawman_cur', created_at: '2027-01-02T09:30:00.000Z', created_by: 'user', change_summary: 'Strawman preview draft' }],
    },
    [FINAL_URL]: {
      currentVersionId: 'v_final_after',
      versions: [
        { version_id: 'v_final_after', created_at: '2027-01-02T10:30:00.000Z', created_by: 'user', change_summary: 'Finished deck refined slide 2' },
        { version_id: 'v_final_before', created_at: '2027-01-02T10:29:15.000Z', created_by: 'user', change_summary: 'Before Refine · slide 2 · final062' },
      ],
    },
  }

  const renderToolbar = compileViewerToolbar()
  const bothOnEnv = {
    NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
    NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true',
  }

  for (const savedVersion of ['blank', 'strawman']) {
    for (const studioShell of [true, false]) {
      const hook = await mountRealWsHook({ sessionId: `sess-062-${savedVersion}-${studioShell ? 'studio' : 'classic'}` })
      const expectedInitialUrl = savedVersion === 'blank' ? CUSTOM_URL : STRAWMAN_URL
      const expectedInitialId = savedVersion === 'blank' ? CUSTOM_ID : STRAWMAN_ID

      // Restore stage-6 session with 3 DISTINCT URLs/IDs saved under Custom ('blank') or Strawman ('strawman')
      hook.state.restoreMessages([], {
        deckOwnerSessionId: `sess-062-${savedVersion}-${studioShell ? 'studio' : 'classic'}`,
        currentStage: 6,
        activeVersion: savedVersion,
        presentationUrl: expectedInitialUrl,
        presentationId: expectedInitialId,
        blankPresentationUrl: CUSTOM_URL,
        blankPresentationId: CUSTOM_ID,
        strawmanPreviewUrl: STRAWMAN_URL,
        strawmanPresentationId: STRAWMAN_ID,
        finalPresentationUrl: FINAL_URL,
        finalPresentationId: FINAL_ID,
        isBlankPresentation: savedVersion === 'blank',
        slideCount: 6,
        slideStructure: null,
      })
      await hook.flush()

      // Hook deliberately preserves the returning user's saved choice (no automatic navigation!)
      assert.equal(hook.state.activeVersion, savedVersion, `hook must preserve returning stage-6 activeVersion=${savedVersion}`)
      assert.equal(hook.state.presentationUrl, expectedInitialUrl, `hook must display saved ${savedVersion} deck URL`)
      assert.equal(hook.state.presentationId, expectedInitialId, `hook must display saved ${savedVersion} deck ID`)
      assert.equal(hook.state.finalPresentationUrl, FINAL_URL, 'hook must retain distinct finalPresentationUrl')
      assert.equal(hook.state.finalPresentationId, FINAL_ID, 'hook must retain distinct finalPresentationId')

      const world = createInteractiveVersionHistoryWorld({
        env: bothOnEnv,
        versionsByUrl,
        initialIframeSrc: hook.state.presentationUrl,
      })
      const switchCalls = []
      const onVersionSwitch = (v) => {
        switchCalls.push(v)
        hook.state.switchVersion(v)
      }

      // Render toolbar BEFORE selecting Final
      const before = renderToolbar({
        env: bothOnEnv,
        studioShell,
        activeVersion: hook.state.activeVersion,
        strawmanPreviewUrl: hook.state.strawmanPreviewUrl,
        finalPresentationUrl: hook.state.finalPresentationUrl,
        approvedIframeNavigationUrl: hook.state.presentationUrl,
        onVersionSwitch,
      })
      const beforeSummary = summarizeToolbarVersionControls(before.tree)
      assert.equal(beforeSummary.hasShowVersionHistory, true, `[${savedVersion}/${studioShell}] Show must include Version history`)
      assert.equal(beforeSummary.hasCustom, false, `[${savedVersion}/${studioShell}] must NOT render old Custom option`)
      assert.equal(beforeSummary.hasStrawman, false, `[${savedVersion}/${studioShell}] must NOT render old Strawman option`)
      assert.equal(beforeSummary.hasVersionLabel, false, `[${savedVersion}/${studioShell}] must NOT render old Version section label`)
      assert.equal(beforeSummary.hasClassicSwitchButton, false, `[${savedVersion}/${studioShell}] must NOT render old Switch version button`)

      const showMenuBefore = findShowDropdown(before.tree)
      const finalItems = findAllNodes(showMenuBefore, (n) => n.type === 'DropdownMenuItem' && treeText(n).trim() === 'Final')
      assert.equal(finalItems.length, 1, `[${savedVersion}/${studioShell}] Show menu must expose EXACTLY ONE "Final" action, got items=${JSON.stringify(beforeSummary.showItems)}`)
      const finalItem = finalItems[0]
      assert.equal(treeText(finalItem).trim(), 'Final', 'no new words — exact existing label "Final"')
      const triggerFinal = finalItem.props.onSelect ?? finalItem.props.onClick
      assert.equal(typeof triggerFinal, 'function', 'Final action must wire onSelect/onClick')
      assert.equal(switchCalls.length, 0, 'no automatic switch before selecting Final')
      assert.equal(world.posted.length, 0, 'no automatic viewer commands before selecting Final')

      // Select "Final" -> exactly 1 switch, 0 restore requests
      triggerFinal()
      await hook.flush()

      assert.deepEqual(switchCalls, ['final'], `[${savedVersion}/${studioShell}] selecting Final must call onVersionSwitch('final') exactly once`)
      assert.equal(hook.state.activeVersion, 'final', `[${savedVersion}/${studioShell}] activeVersion must become 'final'`)
      assert.equal(hook.state.presentationUrl, FINAL_URL, `[${savedVersion}/${studioShell}] viewer must switch to distinct finished deck URL`)
      assert.equal(hook.state.presentationId, FINAL_ID, `[${savedVersion}/${studioShell}] viewer must switch to distinct finished deck ID`)
      assert.equal(
        world.posted.filter((p) => p.msg.action === 'restoreVersion' || p.msg.action === 'forceSave').length,
        0,
        'switching to Final must send ZERO restore or forceSave requests',
      )

      // Once 'final' is active, hide the Final action and keep ONLY Version history in Show
      const after = renderToolbar({
        env: bothOnEnv,
        studioShell,
        activeVersion: hook.state.activeVersion,
        strawmanPreviewUrl: hook.state.strawmanPreviewUrl,
        finalPresentationUrl: hook.state.finalPresentationUrl,
        approvedIframeNavigationUrl: hook.state.presentationUrl,
        onVersionSwitch,
      })
      const afterSummary = summarizeToolbarVersionControls(after.tree)
      assert.equal(afterSummary.hasShowVersionHistory, true, `[${savedVersion}/${studioShell}] after switch, Show keeps Version history`)
      assert.equal(afterSummary.hasShowFinalAction, false, `[${savedVersion}/${studioShell}] once final is active, Final action MUST be hidden`)
      assert.equal(afterSummary.hasCustom || afterSummary.hasStrawman || afterSummary.hasVersionLabel || afterSummary.hasClassicSwitchButton, false, 'no three-way menu after switch')

      // Update iframe src as PresentationViewer does on presentationUrl change, then open VersionHistoryPanelV2
      world.iframe.src = hook.state.presentationUrl
      let vhOpen = false
      const vhRoot = new Root()
      function VhHost({ isOpen, deckKey }) {
        const iframeRef = React.useRef(world.iframe)
        return React.createElement(world.VersionHistoryPanelV2, {
          isOpen,
          onClose: () => { vhOpen = false },
          iframeRef,
          viewerOrigin: VIEWER_ORIGIN,
          deckKey,
          studio: studioShell,
        })
      }
      vhRoot.setElement(React.createElement(VhHost, { isOpen: false, deckKey: expectedInitialUrl }))
      vhRoot.flush()
      // Viewer switches to finished deck URL, then user opens Version history
      vhOpen = true
      vhRoot.setElement(React.createElement(VhHost, { isOpen: vhOpen, deckKey: hook.state.presentationUrl }))
      vhRoot.flush()
      await settle(8)
      vhRoot.flush()

      const listPosts = world.posted.filter((p) => p.msg.action === 'getVersionHistory')
      assert.equal(listPosts.length, 1, 'opening Version history after switch queries getVersionHistory once')
      assert.equal(listPosts[0].iframeSrc, FINAL_URL, 'history must be bound to the finished deck URL')
      const dialog = hostNodes(vhRoot.tree).find((n) => n.props?.role === 'dialog' && n.props?.['aria-label'] === 'Version history')
      assert.ok(dialog, 'VersionHistoryPanelV2 dialog must open for finished deck')
      const dialogText = textOf(dialog)
      assert.ok(dialogText.includes('Before Refine · slide 2 · final062'), 'history must show finished deck versions')
      assert.equal(dialogText.includes('Custom blank deck draft'), false, 'history must NOT show Custom deck versions')
      assert.equal(dialogText.includes('Strawman preview draft'), false, 'history must NOT show Strawman deck versions')
      assert.equal(world.posted.filter((p) => p.msg.action === 'restoreVersion').length, 0, 'opening history sends 0 restoreVersion requests')

      // Confirm full-deck warning & createBackup: true still intact on the finished deck
      const rowRestore = hostNodes(dialog).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore')
      assert.ok(rowRestore, 'Restore button on previous finished-deck version must exist')
      rowRestore.props.onClick()
      vhRoot.flush()
      assert.ok(
        textOf(hostNodes(vhRoot.tree).find((n) => n.props?.role === 'dialog')).includes(
          'Restore this version? Your current deck is saved as a new version first, so you can come back to it.',
        ),
        'full-deck warning must stay intact after switching to finished deck',
      )
      const confirmBtn = hostNodes(vhRoot.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore this version')
      await confirmBtn.props.onClick()
      await settle(8)
      const restoreMsg = world.posted.find((p) => p.msg.action === 'restoreVersion')?.msg
      assert.ok(restoreMsg, 'confirmed restore must dispatch restoreVersion')
      assert.deepEqual(
        JSON.parse(JSON.stringify(restoreMsg.params)),
        { versionId: 'v_final_before', createBackup: true, reload: true },
        'finished-deck restore must keep createBackup: true and reload: true',
      )

      vhRoot.unmount()
      hook.unmount()
    }
  }

  // Runtime blank activeVersion values ("" and null) also expose the single Final action in both shells
  for (const blankVal of ['', null]) {
    for (const studioShell of [true, false]) {
      const res = renderToolbar({
        env: bothOnEnv,
        studioShell,
        activeVersion: blankVal,
        strawmanPreviewUrl: STRAWMAN_URL,
        finalPresentationUrl: FINAL_URL,
        approvedIframeNavigationUrl: CUSTOM_URL,
      })
      const summary = summarizeToolbarVersionControls(res.tree)
      assert.equal(summary.hasShowFinalAction, true, `activeVersion=${String(blankVal)} studioShell=${studioShell}: Final action must render`)
      assert.equal(summary.hasCustom || summary.hasStrawman || summary.hasVersionLabel || summary.hasClassicSwitchButton, false, 'no old switcher')
    }
  }
})

// ============================================================================
// 3. AddSlideV2Panel success panels -> versionHistoryBridge -> VersionHistoryPanelV2
// ============================================================================
console.log('3. AddSlideV2Panel success panels wired via versionHistoryBridge & CA2-2565 flag gate')

await check('AddSlideV2Panel both switches ON: Regenerate & Add-Slide success panels render "Restore previous deck" opening VersionHistoryPanelV2 with full-deck confirm & createBackup:true', async () => {
  const world = createInteractiveVersionHistoryWorld({
    env: {
      NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
      NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS: 'all,regenerate',
    },
  })
  const { AddSlideV2Panel } = world.loader.load(ADD_SLIDE_V2_PATH)
  const addLib = world.loader.load('lib/studio-add-slide-v2.ts')

  let regenState = null
  let addStatusState = null
  function Host({ modeTrigger }) {
    const [vhOpen, setVhOpen] = React.useState(false)
    const iframeRef = React.useRef(world.iframe)
    React.useEffect(() => world.vhLib.versionHistoryBridge.register(() => setVhOpen(true)), [])
    return React.createElement(
      'div',
      null,
      React.createElement(AddSlideV2Panel, {
        context: {
          sessionId: 'sess-062',
          presentationId: 'deck-062',
          currentSlide: 2,
          slideCount: 4,
          research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
          theme: { mode: 'preset', preset_id: 'corporate_light' },
          themeLabel: 'Corporate Light',
        },
        options: addLib.ADD_SLIDE_V2_OPTIONS,
        storage: null,
        onInsertBlank() {},
        onClose() {},
        submit: async () => ({ ok: true, jobId: 'add-job-1' }),
        status: {
          read: () => addStatusState,
          goToSlide() {},
          retry() {},
        },
        regenerate: {
          target: {
            slideId: 'slide_2',
            layoutIndex: 1,
            slideNumber: 2,
            title: 'Revenue Growth',
            busy: false,
            kind: 'content',
            instruction: 'Original prompt',
            source: 'compose',
          },
          submit: async () => ({ ok: true, jobId: 'regen-job-1' }),
          jobStatus: (id) => (id === 'regen-job-1' ? regenState : null),
        },
      }),
      React.createElement(world.VersionHistoryPanelV2, {
        isOpen: vhOpen,
        onClose: () => setVhOpen(false),
        iframeRef,
        viewerOrigin: VIEWER_ORIGIN,
        deckKey: `${VIEWER_ORIGIN}/p/deck-062`,
        studio: true,
      }),
    )
  }

  const root = new Root()
  root.setElement(React.createElement(Host, { modeTrigger: 0 }))
  root.flush()
  await settle(4)

  // A) Regenerate success panel
  const regenModeBtn = hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Regenerate this slide')
  assert.ok(regenModeBtn, 'Regenerate this slide mode toggle must render')
  regenModeBtn.props.onClick()
  root.flush()

  const regenSubmitBtn = hostNodes(root.tree).find((n) => n.type === 'button' && String(n.props?.className || '').includes('asv2-regenerate'))
  assert.ok(regenSubmitBtn, 'Regenerate slide button must render')
  await regenSubmitBtn.props.onClick()
  root.flush()
  await settle(4)

  regenState = { status: 'ready', newSlideId: 'slide_2_new' }
  root.setElement(React.createElement(Host, { modeTrigger: 1 }))
  root.flush()
  await settle(4)

  const regenBanner = hostNodes(root.tree).find((n) => String(n.props?.className || '').includes('asv2-regenerated'))
  assert.ok(regenBanner, 'Regenerated success banner must render')
  const restoreBtn = hostNodes(regenBanner).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore previous deck')
  assert.ok(restoreBtn, 'Regenerated success banner must render exact "Restore previous deck" link when both switches ON')

  // Clicking opens VersionHistoryPanelV2 dialog via versionHistoryBridge
  restoreBtn.props.onClick()
  root.flush()
  await settle(8)
  root.flush()

  const dialog = hostNodes(root.tree).find((n) => n.props?.role === 'dialog' && n.props?.['aria-label'] === 'Version history')
  assert.ok(dialog, 'clicking "Restore previous deck" must open VersionHistoryPanelV2 dialog')
  assert.ok(textOf(dialog).includes('Before Refine · slide 2 · ab12cd34'), 'dialog must show named pre-refine checkpoint')

  // Full-deck confirmation & backup preserved
  const rowRestore = hostNodes(dialog).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore')
  assert.ok(rowRestore, 'Restore button on previous version row must exist')
  rowRestore.props.onClick()
  root.flush()
  const dialogTextConfirm = textOf(hostNodes(root.tree).find((n) => n.props?.role === 'dialog'))
  assert.ok(
    dialogTextConfirm.includes('Restore this version? Your current deck is saved as a new version first, so you can come back to it.'),
    'full-deck confirmation copy must be preserved',
  )
  const confirmBtn = hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore this version')
  assert.ok(confirmBtn, 'Restore this version confirm button must exist')
  world.fakeWindow.dispatchMessage({
    origin: VIEWER_ORIGIN,
    source: world.iframe.contentWindow,
    data: { type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true },
  })
  await confirmBtn.props.onClick()
  await settle(10)
  root.flush()

  const actions = world.posted.map((p) => p.msg.action)
  assert.deepEqual(actions, ['getVersionHistory', 'forceSave', 'restoreVersion'], 'full-deck restore must save first then restore')
  const restoreMsg = world.posted.find((p) => p.msg.action === 'restoreVersion').msg
  assert.deepEqual(JSON.parse(JSON.stringify(restoreMsg.params)), { versionId: 'v_before_refine', createBackup: true, reload: true }, 'restoreVersion must keep createBackup: true and reload: true')

  // Close dialog, test Add-Slide success panel too
  const closeBtn = hostNodes(root.tree).find((n) => n.type === 'button' && n.props?.['aria-label'] === 'Close version history')
  closeBtn.props.onClick()
  root.flush()

  const addModeBtn = hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Add a slide')
  addModeBtn.props.onClick()
  root.flush()
  const textarea = hostNodes(root.tree).find((n) => n.type === 'textarea')
  textarea.props.onChange({ target: { value: 'Three Q4 rollout milestones' } })
  root.flush()
  const genBtn = hostNodes(root.tree).find((n) => n.type === 'button' && String(n.props?.className || '').includes('asv2-generate'))
  addStatusState = { kind: 'added', slideNumber: 3 }
  await genBtn.props.onClick()
  await settle(4)
  root.flush()
  await settle(2)
  root.flush()

  const addedBanner = hostNodes(root.tree).find((n) => n.props?.['data-add-slide-status'] === 'added')
  assert.ok(addedBanner, 'Add-Slide success banner must render')
  const addRestoreBtn = hostNodes(addedBanner).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore previous deck')
  assert.ok(addRestoreBtn, 'Add-Slide success banner must render "Restore previous deck" when both switches ON')
  addRestoreBtn.props.onClick()
  root.flush()
  await settle(6)
  root.flush()
  assert.ok(
    hostNodes(root.tree).find((n) => n.props?.role === 'dialog' && n.props?.['aria-label'] === 'Version history'),
    'Add-Slide "Restore previous deck" must open the same VersionHistoryPanelV2 dialog via versionHistoryBridge',
  )

  // Bridge covered -> link hides reactively
  world.vhLib.versionHistoryBridge.setCovered(true)
  root.flush()
  const addedBannerCovered = hostNodes(root.tree).find((n) => n.props?.['data-add-slide-status'] === 'added')
  assert.equal(
    hostNodes(addedBannerCovered).some((n) => n.type === 'button' && textOf(n).trim() === 'Restore previous deck'),
    false,
    'link must hide when versionHistoryBridge is unavailable/covered',
  )
  root.unmount()
})

await check('AddSlideV2Panel CA2-2565 & CA2-2427 OFF matrix (V2 ON + SAFE_REFINE OFF/nonliteral, both OFF, SAFE_REFINE ON without V2): ZERO links AND ZERO bridge subscriptions', async () => {
  const cases = [
    ...NONLITERAL_FLAG_VALUES.map((sr) => ({ label: `V2=true, SR=${String(sr)}`, v2: 'true', sr })),
    { label: 'both unset', v2: undefined, sr: undefined },
    { label: 'both false', v2: 'false', sr: 'false' },
    ...NONLITERAL_FLAG_VALUES.map((v2) => ({ label: `V2=${String(v2)}, SR=true`, v2, sr: 'true' })),
  ]
  for (const { label, v2, sr } of cases) {
    const env = { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS: 'all,regenerate' }
    if (v2 !== undefined) env.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 = v2
    if (sr !== undefined) env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED = sr
    const world = createInteractiveVersionHistoryWorld({ env })
    let subscribeCalls = 0
    const origSubscribe = world.vhLib.versionHistoryBridge.subscribe
    world.vhLib.versionHistoryBridge.subscribe = (listener) => {
      subscribeCalls += 1
      return origSubscribe(listener)
    }
    const { AddSlideV2Panel } = world.loader.load(ADD_SLIDE_V2_PATH)
    const addLib = world.loader.load('lib/studio-add-slide-v2.ts')
    const unregister = world.vhLib.versionHistoryBridge.register(() => {})

    let regenState = null
    let addStatusState = { kind: 'added', slideNumber: 3 }
    function Host({ tickN }) {
      return React.createElement(AddSlideV2Panel, {
        context: {
          sessionId: 'sess-062',
          presentationId: 'deck-062',
          currentSlide: 2,
          slideCount: 4,
          research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
          theme: { mode: 'preset', preset_id: 'corporate_light' },
          themeLabel: 'Corporate Light',
        },
        options: addLib.ADD_SLIDE_V2_OPTIONS,
        storage: null,
        onInsertBlank() {},
        onClose() {},
        submit: async () => ({ ok: true, jobId: 'add-job-off' }),
        status: { read: () => addStatusState, goToSlide() {}, retry() {} },
        regenerate: {
          target: {
            slideId: 'slide_2',
            layoutIndex: 1,
            slideNumber: 2,
            title: 'Revenue Growth',
            busy: false,
            kind: 'content',
            instruction: 'Original prompt',
            source: 'compose',
          },
          submit: async () => ({ ok: true, jobId: 'regen-job-off' }),
          jobStatus: () => regenState,
        },
      })
    }

    const root = new Root()
    root.setElement(React.createElement(Host, { tickN: 0 }))
    root.flush()
    assert.equal(subscribeCalls, 0, `AddSlideV2Panel (${label}) must register ZERO versionHistoryBridge subscriptions`)

    const textarea = hostNodes(root.tree).find((n) => n.type === 'textarea')
    textarea.props.onChange({ target: { value: 'New slide' } })
    root.flush()
    await hostNodes(root.tree).find((n) => n.type === 'button' && String(n.props?.className || '').includes('asv2-generate')).props.onClick()
    root.flush()
    await settle(4)
    assert.equal(textOf(root.tree).includes('Restore previous deck'), false, `Add-Slide OFF (${label}) must NOT render link`)

    hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Regenerate this slide').props.onClick()
    root.flush()
    await hostNodes(root.tree).find((n) => n.type === 'button' && String(n.props?.className || '').includes('asv2-regenerate')).props.onClick()
    root.flush()
    regenState = { status: 'ready', newSlideId: 'slide_2_new' }
    root.setElement(React.createElement(Host, { tickN: 1 }))
    root.flush()
    await settle(4)
    assert.equal(textOf(root.tree).includes('Restore previous deck'), false, `Regenerate OFF (${label}) must NOT render link`)
    assert.equal(subscribeCalls, 0, `AddSlideV2Panel (${label}) must keep ZERO versionHistoryBridge subscriptions`)
    unregister()
    root.unmount()
  }
})

// ============================================================================
// 4. SlideGenerationPanel success panel -> versionHistoryBridge -> VersionHistoryPanelV2
// ============================================================================
console.log('4. SlideGenerationPanel Refine/Compose success panel wired via versionHistoryBridge & CA2-2565 flag gate')

await check('SlideGenerationPanel both switches ON: sync Refine, async Refine built, and sync Compose render "Restore previous deck" opening VersionHistoryPanelV2 with full-deck confirm & backup', async () => {
  // 4a) Sync Refine mode
  const syncWorld = createInteractiveVersionHistoryWorld({
    env: {
      NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
      NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        status: 'built',
        slide_index: 1,
        presentation_id: 'deck-062',
        presentation_url: `${VIEWER_ORIGIN}/p/deck-062`,
        slide_count: 4,
      }),
    }),
  })
  const { SlideGenerationPanel } = syncWorld.loader.load(SLIDE_GEN_PANEL_PATH)

  function SyncHost({ mode = 'refine' }) {
    const [vhOpen, setVhOpen] = React.useState(false)
    const iframeRef = React.useRef(syncWorld.iframe)
    React.useEffect(() => syncWorld.vhLib.versionHistoryBridge.register(() => setVhOpen(true)), [])
    return React.createElement(
      'div',
      null,
      React.createElement(SlideGenerationPanel, {
        isOpen: true,
        onClose() {},
        mode,
        refineTarget: mode === 'refine' ? { slide_id: 'slide_2', slide_index: 1, title: 'Revenue Growth' } : null,
        currentSlide: 2,
        sessionId: 'sess-062',
        presentationId: 'deck-062',
        research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
        buildThemeSelection: { mode: 'auto' },
        enabled: true,
        onBuilt() {},
      }),
      React.createElement(syncWorld.VersionHistoryPanelV2, {
        isOpen: vhOpen,
        onClose: () => setVhOpen(false),
        iframeRef,
        viewerOrigin: VIEWER_ORIGIN,
        deckKey: `${VIEWER_ORIGIN}/p/deck-062`,
        studio: true,
      }),
    )
  }

  const syncRoot = new Root()
  syncRoot.setElement(React.createElement(SyncHost, { mode: 'refine' }))
  syncRoot.flush()
  await settle(4)
  hostNodes(syncRoot.tree).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'Tighten headline and metrics' } })
  syncRoot.flush()
  await hostNodes(syncRoot.tree).find((n) => n.props?.['data-gen-submit'] === 'true').props.onClick()
  await settle(8)
  syncRoot.flush()

  const resultBox = hostNodes(syncRoot.tree).find((n) => n.props?.['data-studio-slide-generation-part'] === 'result')
  assert.ok(resultBox, 'SlideGenerationPanel Refine result banner must render')
  assert.ok(textOf(resultBox).includes('Updated slide 2.'))
  const restoreLink = hostNodes(resultBox).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore previous deck')
  assert.ok(restoreLink, 'SlideGenerationPanel Refine result banner must render exact "Restore previous deck" link')
  restoreLink.props.onClick()
  syncRoot.flush()
  await settle(8)
  syncRoot.flush()
  const dialog = hostNodes(syncRoot.tree).find((n) => n.props?.role === 'dialog' && n.props?.['aria-label'] === 'Version history')
  assert.ok(dialog, 'clicking "Restore previous deck" in SlideGenerationPanel must open VersionHistoryPanelV2 dialog')
  assert.ok(textOf(dialog).includes('Before Refine · slide 2 · ab12cd34'))
  syncRoot.unmount()

  // 4b) Async Refine mode: hidden while in-flight, shown once jobEvent.status === 'built'
  const asyncWorld = createInteractiveVersionHistoryWorld({
    env: {
      NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
      NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      __ASYNC_SLIDE_COMPOSE__: 'true',
    },
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        status: 'accepted',
        job_id: 'job-062-async-1',
        target_index: 1,
        presentation_id: 'deck-062',
        session_id: 'sess-062',
      }),
    }),
  })
  const { SlideGenerationPanel: AsyncPanel } = asyncWorld.loader.load(SLIDE_GEN_PANEL_PATH)
  function AsyncHost({ jobEvent }) {
    const [vhOpen, setVhOpen] = React.useState(false)
    const iframeRef = React.useRef(asyncWorld.iframe)
    React.useEffect(() => asyncWorld.vhLib.versionHistoryBridge.register(() => setVhOpen(true)), [])
    return React.createElement(
      'div',
      null,
      React.createElement(AsyncPanel, {
        isOpen: true,
        onClose() {},
        mode: 'refine',
        refineTarget: { slide_id: 'slide_2', slide_index: 1, title: 'Revenue Growth' },
        currentSlide: 2,
        sessionId: 'sess-062',
        presentationId: 'deck-062',
        research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
        buildThemeSelection: { mode: 'auto' },
        enabled: true,
        onBuilt() {},
        jobEvent,
      }),
      React.createElement(asyncWorld.VersionHistoryPanelV2, {
        isOpen: vhOpen,
        onClose: () => setVhOpen(false),
        iframeRef,
        viewerOrigin: VIEWER_ORIGIN,
        deckKey: `${VIEWER_ORIGIN}/p/deck-062`,
        studio: true,
      }),
    )
  }

  const asyncRoot = new Root()
  asyncRoot.setElement(React.createElement(AsyncHost, { jobEvent: null }))
  asyncRoot.flush()
  await settle(4)
  hostNodes(asyncRoot.tree).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'Make it concise' } })
  asyncRoot.flush()
  await hostNodes(asyncRoot.tree).find((n) => n.props?.['data-gen-submit'] === 'true').props.onClick()
  await settle(8)
  asyncRoot.flush()

  // While refining in the background, link is NOT shown yet
  const inFlightBox = hostNodes(asyncRoot.tree).find((n) => n.props?.['data-studio-slide-generation-part'] === 'result')
  assert.ok(inFlightBox && textOf(inFlightBox).includes('Refining slide 2 in the background.'))
  assert.equal(
    hostNodes(inFlightBox).some((n) => n.type === 'button' && textOf(n).trim() === 'Restore previous deck'),
    false,
    'in-flight background message must NOT show "Restore previous deck" before completion',
  )

  // Once jobEvent reports built, "Restore previous deck" appears and opens VersionHistoryPanelV2
  asyncRoot.setElement(React.createElement(AsyncHost, {
    jobEvent: { jobId: 'job-062-async-1', status: 'built', message: 'Updated slide 2.' },
  }))
  asyncRoot.flush()
  await settle(4)
  const builtBox = hostNodes(asyncRoot.tree).find((n) => n.props?.['data-studio-slide-generation-part'] === 'result')
  const asyncRestoreBtn = hostNodes(builtBox).find((n) => n.type === 'button' && textOf(n).trim() === 'Restore previous deck')
  assert.ok(asyncRestoreBtn, 'completed async Refine banner must render "Restore previous deck"')
  asyncRestoreBtn.props.onClick()
  asyncRoot.flush()
  await settle(8)
  asyncRoot.flush()
  assert.ok(
    hostNodes(asyncRoot.tree).find((n) => n.props?.role === 'dialog' && n.props?.['aria-label'] === 'Version history'),
    'async Refine "Restore previous deck" must open VersionHistoryPanelV2 dialog',
  )
  asyncRoot.unmount()
})

await check('SlideGenerationPanel CA2-2565 & CA2-2427 OFF matrix (V2 ON + SAFE_REFINE OFF/nonliteral, both OFF, SAFE_REFINE ON without V2): ZERO links AND ZERO bridge subscriptions', async () => {
  const cases = [
    ...NONLITERAL_FLAG_VALUES.map((sr) => ({ label: `V2=true, SR=${String(sr)}`, v2: 'true', sr })),
    { label: 'both unset', v2: undefined, sr: undefined },
    { label: 'both false', v2: 'false', sr: 'false' },
    ...NONLITERAL_FLAG_VALUES.map((v2) => ({ label: `V2=${String(v2)}, SR=true`, v2, sr: 'true' })),
  ]
  for (const { label, v2, sr } of cases) {
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
    if (v2 !== undefined) env.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 = v2
    if (sr !== undefined) env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED = sr
    const world = createInteractiveVersionHistoryWorld({
      env,
      fetchImpl: async () => ({
        ok: true,
        json: async () => ({
          status: 'built',
          slide_index: 1,
          presentation_id: 'deck-062',
          presentation_url: `${VIEWER_ORIGIN}/p/deck-062`,
          slide_count: 4,
        }),
      }),
    })
    let subscribeCalls = 0
    const origSubscribe = world.vhLib.versionHistoryBridge.subscribe
    world.vhLib.versionHistoryBridge.subscribe = (listener) => {
      subscribeCalls += 1
      return origSubscribe(listener)
    }
    const { SlideGenerationPanel } = world.loader.load(SLIDE_GEN_PANEL_PATH)
    const unregister = world.vhLib.versionHistoryBridge.register(() => {})
    const root = new Root()
    root.setElement(React.createElement(SlideGenerationPanel, {
      isOpen: true,
      onClose() {},
      mode: 'refine',
      refineTarget: { slide_id: 'slide_2', slide_index: 1, title: 'Revenue Growth' },
      currentSlide: 2,
      sessionId: 'sess-062',
      presentationId: 'deck-062',
      research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
      buildThemeSelection: { mode: 'auto' },
      enabled: true,
      onBuilt() {},
    }))
    root.flush()
    assert.equal(subscribeCalls, 0, `SlideGenerationPanel (${label}) must register ZERO versionHistoryBridge subscriptions`)

    hostNodes(root.tree).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'Refine copy' } })
    root.flush()
    await hostNodes(root.tree).find((n) => n.props?.['data-gen-submit'] === 'true').props.onClick()
    await settle(6)
    root.flush()
    const resultBox = hostNodes(root.tree).find((n) => n.props?.['data-studio-slide-generation-part'] === 'result')
    assert.ok(resultBox && textOf(resultBox).includes('Updated slide 2.'))
    assert.equal(textOf(resultBox).includes('Restore previous deck'), false, `SlideGenerationPanel OFF (${label}) must NOT render link`)
    assert.equal(subscribeCalls, 0, `SlideGenerationPanel (${label}) must keep ZERO versionHistoryBridge subscriptions`)
    unregister()
    root.unmount()
  }
})

// ============================================================================
// 5. Copy honesty, flag hygiene, scope & strip compatibility
// ============================================================================
console.log('5. Copy honesty, flag hygiene, scope & strip compatibility')

await check('exact wording "Restore previous deck", strict NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === "true" gate, V2 lib & page.tsx untouched', () => {
  const viewer = readFile(VIEWER_PATH)
  const addV2 = readFile(ADD_SLIDE_V2_PATH)
  const genPanel = readFile(SLIDE_GEN_PANEL_PATH)

  assert.ok(addV2.includes('Restore previous deck'), 'studio-add-slide-v2.tsx must use exact wording "Restore previous deck"')
  assert.ok(genPanel.includes('Restore previous deck'), 'slide-generation-panel/index.tsx must use exact wording "Restore previous deck"')

  for (const [rel, src] of [[VIEWER_PATH, viewer], [ADD_SLIDE_V2_PATH, addV2], [SLIDE_GEN_PANEL_PATH, genPanel]]) {
    assert.equal(
      /process\.env\.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2/.test(src),
      false,
      `${rel} must read NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 via lib/studio-version-history-v2.ts only`,
    )
    assert.ok(
      src.includes("process.env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true'") ||
      src.includes('process.env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === "true"'),
      `${rel} must gate 062 behavior on strict NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true'`,
    )
    assert.equal(
      /\b(undo|revert|restore)\s+(this\s+)?(single\s+|one[- ]?)?slide\b/i.test(src),
      false,
      `${rel} must NOT make any one-slide undo promise`,
    )
  }

  // app/builder/page.tsx and lib/studio-version-history-v2.ts MUST stay byte-identical to join-studio-1b-mid base 87c12f57 (after peeling later 063)
  assert.equal(stripSafeSlideMenu063Later(PAGE_PATH, stripStopExport065Later(PAGE_PATH, stripRefineStatus068Later(PAGE_PATH, stripJobEnd069Later(PAGE_PATH, stripOutlineDetail072Later(PAGE_PATH, stripNoCheckout077Later(PAGE_PATH, stripDraftWhileBusy078Later(PAGE_PATH, stripErrorPage079Later(PAGE_PATH, stripCostAlerts080Later(PAGE_PATH, readFile(PAGE_PATH)))))))))), gitShow(JOIN_1B_MID_COMMIT, PAGE_PATH), 'app/builder/page.tsx must NOT be touched by Piece 062 Studio half')
  assert.equal(readFile(VH_LIB_PATH), gitShow(JOIN_1B_MID_COMMIT, VH_LIB_PATH), 'lib/studio-version-history-v2.ts must remain untouched (V2 left alone)')
})

await check('studio-062-safe-refine-strip.mjs recovers 87c12f57 (and 48103823 via 060 D2) byte-for-byte for all 3 files and catches drift/duplication', async () => {
  const strip062 = await import('./studio-062-safe-refine-strip.mjs')
  assert.equal(typeof strip062.stripSafeRefine062, 'function')
  assert.equal(typeof strip062.stripSafeRefine062Later, 'function')

  for (const rel of [VIEWER_PATH, ADD_SLIDE_V2_PATH, SLIDE_GEN_PANEL_PATH]) {
    const joinBaseText = gitShow(JOIN_1B_MID_COMMIT, rel)
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = stripSafeSlideMenu063Later(rel, stripStopExport065Later(rel, stripViewerReady073Later(rel, readFile(rel))))
    const peeled = strip062.stripSafeRefine062(rel, cur)
    assert.equal(peeled, joinBaseText, `stripSafeRefine062(${rel}) must recover ${JOIN_1B_MID_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(stripVersionCheck060D2Idempotent(rel, peeled), baseText, `stripVersionCheck060D2Idempotent(stripSafeRefine062(${rel})) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => strip062.stripSafeRefine062(rel, peeled), { code: 'ERR_ASSERTION' }, `strict stripSafeRefine062(${rel}) must throw on 2nd pass`)
    assert.equal(strip062.stripSafeRefine062Later(rel, cur), joinBaseText, `stripSafeRefine062Later(${rel}) must recover ${JOIN_1B_MID_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip062.stripSafeRefine062Later(rel, joinBaseText), joinBaseText, `stripSafeRefine062Later(${rel}) must be idempotent on base`)
    const sentinel = '\n// unrelated-062-sentinel\n'
    assert.equal(strip062.stripSafeRefine062Later(rel, cur + sentinel), joinBaseText + sentinel, `stripSafeRefine062Later(${rel}) must preserve unrelated edits`)

    // Altered & doubled hunk must fail
    const [firstAfter] = strip062.SAFE_REFINE_062_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT062*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip062.stripSafeRefine062(rel, drifted), { code: 'ERR_ASSERTION' }, `strict drift on ${rel} must fail`)
    assert.throws(() => strip062.stripSafeRefine062Later(rel, drifted), { code: 'ERR_ASSERTION' }, `later drift on ${rel} must fail`)
    assert.throws(() => strip062.stripSafeRefine062Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `doubled hunk on ${rel} must fail`)
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
