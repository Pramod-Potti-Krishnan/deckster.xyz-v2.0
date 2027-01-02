// Piece 062 (E01-4 / E06-11): Keep a restorable version before panel Refine — Studio 100% offline proof suite.
// Verifies:
//   1. PresentationViewer puts Version History V2 under Show instead of switching finished decks to Custom or Strawman,
//      and removes the unreachable legacy VersionHistoryPanel mount.
//   2. BOTH success panels (components/studio-add-slide-v2.tsx and components/slide-generation-panel/index.tsx) link
//      to this same Version History V2 dialog via versionHistoryBridge with exact label "Restore previous deck"
//      (NO one-slide undo promise) and preserve the full-deck confirmation and createBackup: true restore flow.
//   3. Requires NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 === 'true' (default OFF); exact CA2-2427 OFF parity.
//   4. Preserves app/builder/page.tsx untouched and preserves exact 060/055/054/Join3 strip compatibility.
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
import { installHostNetworkGuard } from './studio-chat-harness/fake-env.mjs'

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
const releaseNetwork = installHostNetworkGuard(net, dns)

const BASE_COMMIT = '48103823180a71a4e2b4afdc4d36905eb262e0b3'
const VIEWER_PATH = 'components/presentation-viewer.tsx'
const ADD_SLIDE_V2_PATH = 'components/studio-add-slide-v2.tsx'
const SLIDE_GEN_PANEL_PATH = 'components/slide-generation-panel/index.tsx'
const PAGE_PATH = 'app/builder/page.tsx'
const VIEWER_ORIGIN = 'https://layout.example.test'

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
    const scope = {
      __jsx: jsx,
      [FRAGMENT]: FRAGMENT,
      process: { env: overrides.env ?? {} },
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
      STUDIO_VERSION_HISTORY_V2_ENABLED: false,
      VIEWER_ORIGIN,
      LAYOUT_URL_CONFIG_ERROR: null,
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
function createInteractiveVersionHistoryWorld({ env = {}, fetchImpl } = {}) {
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

  const versions = [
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
      posted.push({ msg, targetOrigin })
      queueMicrotask(() => {
        if (msg.action === 'getVersionHistory') {
          fakeWindow.dispatchMessage({
            origin: VIEWER_ORIGIN,
            source: contentWindow,
            data: {
              success: true,
              action: 'getVersionHistory',
              requestId: msg.requestId,
              currentVersionId: 'v_after_refine',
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
    src: `${VIEWER_ORIGIN}/p/deck-062`,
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

  const vhLib = loader.load('lib/studio-version-history-v2.ts')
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

console.log('Piece 062 Studio offline proof suite')

// ============================================================================
// 1. PresentationViewer: Version History V2 under Show & no legacy mount
// ============================================================================
console.log('1. PresentationViewer Show menu & unreachable legacy mount removal')

await check('flag ON: finished deck puts Version History V2 under Show and NEVER offers Custom or Strawman switcher', () => {
  const renderToolbar = compileViewerToolbar()

  // Studio shell finished deck with BOTH strawmanPreviewUrl and finalPresentationUrl
  const studioFinished = renderToolbar({
    STUDIO_VERSION_HISTORY_V2_ENABLED: true,
    studioShell: true,
    activeVersion: 'final',
    strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
  })
  const showMenu = findAllNodes(studioFinished.tree, (n) => n.props?.['data-studio-authoring-menu'] === 'show')[0]
  assert.ok(showMenu, 'Show dropdown menu must render')
  const showText = treeText(showMenu)
  assert.ok(showText.includes('Version history'), `Show menu on finished deck must offer "Version history", got: ${showText}`)
  assert.equal(showText.includes('Custom'), false, `Show menu on finished deck must NOT offer Custom, got: ${showText}`)
  assert.equal(showText.includes('Strawman'), false, `Show menu on finished deck must NOT offer Strawman, got: ${showText}`)

  const vhItem = findAllNodes(showMenu, (n) => n.type === 'DropdownMenuItem' && treeText(n).includes('Version history'))[0]
  assert.ok(vhItem, 'Version history DropdownMenuItem must exist under Show')
  assert.equal(typeof vhItem.props.onSelect, 'function', 'Version history item must wire onSelect')
  vhItem.props.onSelect()
  assert.equal(studioFinished.versionHistoryV2Open, true, 'clicking Show -> Version history must open Version History V2')
  assert.equal(studioFinished.calls.some(([name]) => name === 'onVersionSwitch'), false, 'must NEVER call onVersionSwitch')

  // Non-studioShell finished deck must also offer Version history under Show and suppress Custom/Strawman switcher
  const classicFinished = renderToolbar({
    STUDIO_VERSION_HISTORY_V2_ENABLED: true,
    studioShell: false,
    activeVersion: 'final',
    strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
  })
  const classicText = treeText(classicFinished.tree)
  assert.ok(classicText.includes('Version history'), 'classic Show menu must offer Version history when flag ON')
  assert.equal(classicText.includes('Strawman'), false, 'classic finished deck must NOT show Strawman switcher when flag ON')
  assert.equal(classicText.includes('Custom'), false, 'classic finished deck must NOT show Custom switcher when flag ON')

  // Loaded manual/blank deck (no finalPresentationUrl) also gets Version history under Show when flag ON
  const manualDeck = renderToolbar({
    STUDIO_VERSION_HISTORY_V2_ENABLED: true,
    studioShell: true,
    activeVersion: 'blank',
    strawmanPreviewUrl: null,
    finalPresentationUrl: null,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-blank`,
  })
  const manualShow = findAllNodes(manualDeck.tree, (n) => n.props?.['data-studio-authoring-menu'] === 'show')[0]
  assert.ok(treeText(manualShow).includes('Version history'), 'loaded manual deck must also expose Version history under Show')

  // Pre-final strawman preview (finalPresentationUrl null) still allows Version history without breaking strawman view
  const preFinal = renderToolbar({
    STUDIO_VERSION_HISTORY_V2_ENABLED: true,
    studioShell: true,
    activeVersion: 'strawman',
    strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    finalPresentationUrl: null,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
  })
  const preFinalShow = findAllNodes(preFinal.tree, (n) => n.props?.['data-studio-authoring-menu'] === 'show')[0]
  assert.ok(treeText(preFinalShow).includes('Version history'), 'pre-final loaded deck exposes Version history under Show')
  assert.ok(treeText(preFinalShow).includes('Strawman'), 'pre-final strawman keeps Strawman option until final deck exists')
})

await check('unreachable legacy VersionHistoryPanel mount and import are removed from PresentationViewer while VersionHistoryPanelV2 stays intact', () => {
  const viewerSrc = readFile(VIEWER_PATH)
  assert.equal(/<VersionHistoryPanel(?![A-Za-z0-9_])/.test(viewerSrc), false, 'unreachable legacy <VersionHistoryPanel> mount must be removed')
  assert.equal(viewerSrc.includes("from './version-history-panel'"), false, 'unused legacy VersionHistoryPanel import must be removed')
  assert.ok(viewerSrc.includes('<VersionHistoryPanelV2 '), 'VersionHistoryPanelV2 mount must remain intact')
  assert.ok(
    viewerSrc.includes('building={studioBuildGuardEnabled ? buildMutating : Boolean(isGenerating)} buildingReason={studioBuildGuardEnabled ? BUILD_MUTATING_REASON : undefined} canRestore={studioBuildGuardEnabled ? () => !isBuildMutatingRef.current : undefined}'),
    '054 build-guard props on VersionHistoryPanelV2 must remain intact',
  )
  assert.ok(fs.existsSync(path.join(repo, 'components/version-history-panel.tsx')), 'legacy component file itself stays untouched')
})

await check('CA2-2427 OFF parity on PresentationViewer: flag OFF preserves exact Show menu Version switcher and renders zero Show Version history item', () => {
  const renderToolbar = compileViewerToolbar()
  const offFinished = renderToolbar({
    STUDIO_VERSION_HISTORY_V2_ENABLED: false,
    studioShell: true,
    activeVersion: 'final',
    strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
  })
  const showMenu = findAllNodes(offFinished.tree, (n) => n.props?.['data-studio-authoring-menu'] === 'show')[0]
  const showText = treeText(showMenu)
  assert.equal(showText.includes('Version history'), false, 'flag OFF must NOT render Version history under Show')
  assert.ok(showText.includes('Custom') && showText.includes('Strawman') && showText.includes('Final'), 'flag OFF must keep exact pre-062 Show Version switcher')

  const classicOff = renderToolbar({
    STUDIO_VERSION_HISTORY_V2_ENABLED: false,
    studioShell: false,
    activeVersion: 'final',
    strawmanPreviewUrl: `${VIEWER_ORIGIN}/p/deck-strawman`,
    finalPresentationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
    approvedIframeNavigationUrl: `${VIEWER_ORIGIN}/p/deck-final`,
  })
  const classicOffText = treeText(classicOff.tree)
  assert.equal(classicOffText.includes('Version history'), false, 'classic flag OFF must NOT render Version history')
  assert.ok(classicOffText.includes('Strawman') && classicOffText.includes('Custom'), 'classic flag OFF must preserve switcher')
})

// ============================================================================
// 2. AddSlideV2Panel success panels -> versionHistoryBridge -> VersionHistoryPanelV2
// ============================================================================
console.log('2. AddSlideV2Panel success panels wired via versionHistoryBridge')

await check('AddSlideV2Panel flag ON: Regenerate & Add-Slide success panels render "Restore previous deck" opening VersionHistoryPanelV2 with full-deck confirm & createBackup:true', async () => {
  const world = createInteractiveVersionHistoryWorld({
    env: {
      NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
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
  assert.ok(restoreBtn, 'Regenerated success banner must render exact "Restore previous deck" link when flag ON')

  // Clicking opens VersionHistoryPanelV2 dialog via versionHistoryBridge!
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
  // Simulate pending canvas edit so flushViewerBeforeRestore exercises forceSave before restoreVersion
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
  assert.ok(addRestoreBtn, 'Add-Slide success banner must render "Restore previous deck" when flag ON')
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

await check('AddSlideV2Panel CA2-2427 OFF parity (unset / false / 1 / TRUE): renders ZERO "Restore previous deck" link', async () => {
  for (const val of [undefined, 'false', '1', 'TRUE']) {
    const env = { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS: 'all,regenerate' }
    if (val !== undefined) env.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 = val
    const world = createInteractiveVersionHistoryWorld({ env })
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
    const textarea = hostNodes(root.tree).find((n) => n.type === 'textarea')
    textarea.props.onChange({ target: { value: 'New slide' } })
    root.flush()
    await hostNodes(root.tree).find((n) => n.type === 'button' && String(n.props?.className || '').includes('asv2-generate')).props.onClick()
    root.flush()
    await settle(4)
    assert.equal(textOf(root.tree).includes('Restore previous deck'), false, `Add-Slide OFF (${String(val)}) must NOT render link`)

    hostNodes(root.tree).find((n) => n.type === 'button' && textOf(n).trim() === 'Regenerate this slide').props.onClick()
    root.flush()
    await hostNodes(root.tree).find((n) => n.type === 'button' && String(n.props?.className || '').includes('asv2-regenerate')).props.onClick()
    root.flush()
    regenState = { status: 'ready', newSlideId: 'slide_2_new' }
    root.setElement(React.createElement(Host, { tickN: 1 }))
    root.flush()
    await settle(4)
    assert.equal(textOf(root.tree).includes('Restore previous deck'), false, `Regenerate OFF (${String(val)}) must NOT render link`)
    unregister()
    root.unmount()
  }
})

// ============================================================================
// 3. SlideGenerationPanel success panel -> versionHistoryBridge -> VersionHistoryPanelV2
// ============================================================================
console.log('3. SlideGenerationPanel Refine/Compose success panel wired via versionHistoryBridge')

await check('SlideGenerationPanel flag ON: sync Refine, async Refine built, and sync Compose render "Restore previous deck" opening VersionHistoryPanelV2 with full-deck confirm & backup', async () => {
  // 3a) Sync Refine mode
  const syncWorld = createInteractiveVersionHistoryWorld({
    env: {
      NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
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

  // 3b) Async Refine mode: hidden while in-flight, shown once jobEvent.status === 'built'
  const asyncWorld = createInteractiveVersionHistoryWorld({
    env: {
      NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2: 'true',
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

await check('SlideGenerationPanel CA2-2427 OFF parity (unset / false / 1): renders ZERO "Restore previous deck" link', async () => {
  for (const val of [undefined, 'false', '1']) {
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }
    if (val !== undefined) env.NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2 = val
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
    hostNodes(root.tree).find((n) => n.type === 'textarea').props.onChange({ target: { value: 'Refine copy' } })
    root.flush()
    await hostNodes(root.tree).find((n) => n.props?.['data-gen-submit'] === 'true').props.onClick()
    await settle(6)
    root.flush()
    const resultBox = hostNodes(root.tree).find((n) => n.props?.['data-studio-slide-generation-part'] === 'result')
    assert.ok(resultBox && textOf(resultBox).includes('Updated slide 2.'))
    assert.equal(textOf(resultBox).includes('Restore previous deck'), false, `SlideGenerationPanel OFF (${String(val)}) must NOT render link`)
    unregister()
    root.unmount()
  }
})

// ============================================================================
// 4. Copy honesty, flag hygiene, scope & strip compatibility
// ============================================================================
console.log('4. Copy honesty, flag hygiene, scope & strip compatibility')

await check('exact wording "Restore previous deck" in both panels, NO one-slide undo promise, flag read only through lib, page.tsx untouched', () => {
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
    assert.equal(
      /\b(undo|revert|restore)\s+(this\s+)?(single\s+|one[- ]?)?slide\b/i.test(src),
      false,
      `${rel} must NOT make any one-slide undo promise`,
    )
  }

  // app/builder/page.tsx MUST stay byte-identical to base 48103823
  const basePage = execFileSync('git', ['show', `${BASE_COMMIT}:${PAGE_PATH}`], {
    cwd: repo,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  })
  assert.equal(readFile(PAGE_PATH), basePage, 'app/builder/page.tsx must NOT be touched by Piece 062 Studio half')
})

await check('studio-062-safe-refine-strip.mjs recovers 48103823 byte-for-byte for all 3 files and catches drift/duplication', async () => {
  const strip062 = await import('./studio-062-safe-refine-strip.mjs')
  assert.equal(typeof strip062.stripSafeRefine062, 'function')
  assert.equal(typeof strip062.stripSafeRefine062Later, 'function')

  for (const rel of [VIEWER_PATH, ADD_SLIDE_V2_PATH, SLIDE_GEN_PANEL_PATH]) {
    const baseText = execFileSync('git', ['show', `${BASE_COMMIT}:${rel}`], {
      cwd: repo,
      env: cleanGitEnv(),
      encoding: 'utf8',
      maxBuffer: 1 << 26,
    })
    const cur = readFile(rel)
    const peeled = strip062.stripSafeRefine062(rel, cur)
    assert.equal(peeled, baseText, `stripSafeRefine062(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => strip062.stripSafeRefine062(rel, peeled), { code: 'ERR_ASSERTION' }, `strict stripSafeRefine062(${rel}) must throw on 2nd pass`)
    assert.equal(strip062.stripSafeRefine062Later(rel, cur), baseText, `stripSafeRefine062Later(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip062.stripSafeRefine062Later(rel, baseText), baseText, `stripSafeRefine062Later(${rel}) must be idempotent on base`)
    const sentinel = '\n// unrelated-062-sentinel\n'
    assert.equal(strip062.stripSafeRefine062Later(rel, cur + sentinel), baseText + sentinel, `stripSafeRefine062Later(${rel}) must preserve unrelated edits`)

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
