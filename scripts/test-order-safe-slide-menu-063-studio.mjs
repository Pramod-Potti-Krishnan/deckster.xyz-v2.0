// Piece 063 (E01-1 / E01-6 / E06-12 / E01-10): Keep structural changes on the slide strip — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true', default OFF):
//   1. stripOnly (SlideFormatPanel): removes legacy slide CRUD (Duplicate, immediate Delete) and Add/Layout tabs,
//      retaining only Background formatting; one confirmed Delete stays on SlideThumbnailStrip.
//   2. stripOnly (app/builder/page.tsx): hides closed Slide pull-tab under Add Slide V2 while retaining wand's Refine
//      panel & close action; clears stale format panels on text-box/element deselect and active element delete.
//   3. layoutDenied (lib/slide-thumbnail-menu.ts + components/slide-thumbnail-strip.tsx): per-thumbnail canChangeLayout
//      eligibility hides Change Layout on built/non-blank slides in BOTH right-click and ⋯ menus, directs users to
//      Refine ("Refine slide"), keeps Change Layout for eligible session manual blanks, and keeps one confirmed Delete.
//   4. layoutDenied (components/presentation-viewer.tsx): tracks slide IDs returned by manual blank creation (B1-blank)
//      in THIS session only, clears on edit or reload, passes per-thumbnail canChangeLayout, denies unsafe
//      handleChangeLayout calls (including chat /layout) with 0 changeSlideLayout commands, and preserves new-slide
//      layout choice.
//   5. Toolbar & Account Menu: app Appearance (Light/Dark) stays in account menu only (removed from Mode dropdown),
//      toolbar uses "Deck theme" with Palette icon, and Format uses a distinct icon (Paintbrush) + selection hint
//      ("Select an element on the slide to format it.") when nothing is selected.
//   6. autoGantt (lib/studio-add-slide-v2.ts): extends NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_DISABLED_OPTIONS with
//      diagram,chart,infographic when ON so Auto reads the request with NO forced diagram_idea_board subtype.
//   7. CA2-2427 / CA2-2565 OFF parity across all non-literal flag values vs base 042830cf, plus exact strip recovery.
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
import { lucideStub } from './studio-chat-harness/esm-packages.mjs'
import { stripTemplateSurfaces091Later } from './studio-091-template-surfaces-strip.mjs'
import { stripTemplateGuard090Later } from './studio-090-template-guard-strip.mjs'
import { stripSafeSlideErrorToastLater } from './studio-popups-safe-slide-error-toast-strip.mjs'

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const { Root, hostNodes, textOf } = await import('./studio-chat-harness/mini-react.mjs')
const { createModuleLoader } = await import('./studio-chat-harness/module-loader.mjs')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const readFile = (rel) => stripTemplateGuard090Later(rel, stripSafeSlideErrorToastLater(rel, stripTemplateSurfaces091Later(rel, fs.readFileSync(path.join(repo, rel), 'utf8'))))
const gitShow = (rev, rel) => execFileSync('git', ['show', `${rev}:${rel}`], {
  cwd: repo,
  env: cleanGitEnv(),
  encoding: 'utf8',
  maxBuffer: 1 << 26,
})
const releaseNetwork = installHostNetworkGuard(net, dns)

const BASE_COMMIT = '042830cfa6e5be5aae339f9558aaee3a068e9dc5'
const FLAG = 'NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

const SLIDE_FORMAT_PANEL_PATH = 'components/element-format-panel/slide-format-panel.tsx'
const PAGE_PATH = 'app/builder/page.tsx'
const VIEWER_PATH = 'components/presentation-viewer.tsx'
const MENU_LIB_PATH = 'lib/slide-thumbnail-menu.ts'
const STRIP_PATH = 'components/slide-thumbnail-strip.tsx'
const ADD_V2_LIB_PATH = 'lib/studio-add-slide-v2.ts'
const PROFILE_MENU_PATH = 'components/user-profile-menu.tsx'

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

const FRAGMENT = '__Fragment'
const jsx = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity) })
const JSX_OPTIONS = {
  jsx: ts.JsxEmit.React,
  jsxFactory: '__jsx',
  jsxFragmentFactory: FRAGMENT,
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.CommonJS,
}

function parseTsx(source, fileName = 'file.tsx') {
  return ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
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

function serialiseTree(node) {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(serialiseTree).join('')
  if (node.type === FRAGMENT) return serialiseTree(node.children)
  const attrs = Object.keys(node.props || {})
    .sort()
    .map((key) => typeof node.props[key] === 'function' ? `${key}=<fn>` : `${key}=${JSON.stringify(node.props[key])}`)
  return `<${String(node.type)}${attrs.length ? ' ' + attrs.join(' ') : ''}>${serialiseTree(node.children)}</${String(node.type)}>`
}

function makeRadixMenuStub(prefix) {
  const wrap = (tag) => ({ children, ...props }) => React.createElement(`div`, { 'data-menu-part': `${prefix}:${tag}`, ...props }, children)
  return {
    [`${prefix}`]: wrap('root'),
    [`${prefix}Trigger`]: ({ children, asChild, ...props }) => asChild ? children : React.createElement('button', props, children),
    [`${prefix}Content`]: wrap('content'),
    [`${prefix}Item`]: ({ children, onSelect, onClick, disabled, ...props }) =>
      React.createElement('button', {
        type: 'button',
        'data-menu-item': `${prefix}:item`,
        disabled: Boolean(disabled),
        onClick: (e) => { if (!disabled) { onSelect?.(e); onClick?.(e) } },
        ...props,
      }, children),
    [`${prefix}Separator`]: () => React.createElement('hr', { 'data-menu-part': `${prefix}:sep` }),
    [`${prefix}Label`]: wrap('label'),
    [`${prefix}Sub`]: wrap('sub'),
    [`${prefix}SubTrigger`]: wrap('subtrigger'),
    [`${prefix}SubContent`]: wrap('subcontent'),
  }
}

function loadCompiledModule(relPath, sourceText, { globals, stubs }) {
  const loader = createModuleLoader({ root: repo, globals, stubs })
  const absPath = path.join(repo, relPath)
  const compiled = ts.transpileModule(sourceText, {
    fileName: absPath,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText
  const context = vm.createContext({ ...globals })
  const mod = { exports: {} }
  const req = (spec) => {
    if (Object.prototype.hasOwnProperty.call(stubs, spec)) return stubs[spec]
    if (/\.(css|scss|svg|png)$/.test(spec)) return {}
    if (spec.startsWith('@/')) return loader.load(spec.slice(2))
    if (spec.startsWith('./') || spec.startsWith('../')) return loader.load(path.relative(repo, path.resolve(path.dirname(absPath), spec)))
    return require(spec)
  }
  vm.runInContext(`(function(module, exports, require, __filename) {\n${compiled}\n})`, context, { filename: absPath })(mod, mod.exports, req, absPath)
  return mod.exports
}

function loadSlideFormatPanel(sourceText, env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const deleteCalls = []
  const duplicateCalls = []
  const layoutCalls = []
  const mod = loadCompiledModule(SLIDE_FORMAT_PANEL_PATH, sourceText, {
    globals: {
      ...envObj.globals,
      process: { env: { ...env } },
      console: { log() {}, info() {}, warn() {}, error() {} },
    },
    stubs: {
      'lucide-react': lucideStub(React),
      '@/lib/utils': {
        cn: (...xs) => xs.flat(Infinity).filter((x) => typeof x === 'string' && x).join(' '),
        normalizeColorToHex: (v, fallback) => v || fallback,
      },
      './shared/prompt-input': {
        PromptInput: ({ value, onChange, placeholder }) =>
          React.createElement('textarea', { value, placeholder, onChange: (e) => onChange(e.target.value) }),
      },
      '@/lib/layout-service-client': {
        addSlide: async (...a) => ({ success: true, args: a }),
        changeSlideLayout: async (...a) => { layoutCalls.push(a); return { success: true } },
        duplicateSlide: async (...a) => { duplicateCalls.push(a); return { success: true } },
        deleteSlide: async (...a) => { deleteCalls.push(a); return { success: true } },
      },
      '@/lib/studio-slide-ops-via-viewer': {
        STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED: false,
        runSlideOpViaViewer: async () => ({ success: true }),
        duplicateSlideCommand: (i) => ({ action: 'duplicateSlide', params: { index: i } }),
        deleteSlideCommand: (i) => ({ action: 'deleteSlides', params: { indices: [i] } }),
        changeSlideLayoutCommand: (i, l) => ({ action: 'changeSlideLayout', params: { index: i, new_layout: l } }),
      },
    },
  })
  return { SlideFormatPanel: mod.SlideFormatPanel, deleteCalls, duplicateCalls, layoutCalls }
}

function loadSlideThumbnailStrip(sourceText, env = {}) {
  const envObj = createEnvironment({ processEnv: { ...env } })
  const mod = loadCompiledModule(STRIP_PATH, sourceText, {
    globals: {
      ...envObj.globals,
      process: { env: { ...env } },
      console: { log() {}, info() {}, warn() {}, error() {} },
    },
    stubs: {
      'lucide-react': lucideStub(React),
      '@/lib/utils': { cn: (...xs) => xs.flat(Infinity).filter((x) => typeof x === 'string' && x).join(' ') },
      '@/components/ui/tooltip': {
        TooltipProvider: ({ children }) => React.createElement(React.Fragment, null, children),
        Tooltip: ({ children }) => React.createElement(React.Fragment, null, children),
        TooltipTrigger: ({ children }) => children,
        TooltipContent: () => null,
      },
      '@radix-ui/react-tooltip': { Portal: ({ children }) => React.createElement(React.Fragment, null, children) },
      '@/components/ui/dialog': {
        Dialog: ({ children }) => React.createElement('div', { 'data-dialog': 'true' }, children),
        DialogTrigger: ({ children }) => children,
        DialogContent: ({ children }) => React.createElement('div', null, children),
        DialogHeader: ({ children }) => React.createElement('div', null, children),
        DialogTitle: ({ children }) => React.createElement('div', null, children),
        DialogDescription: ({ children }) => React.createElement('div', null, children),
      },
      '@/components/ui/context-menu': makeRadixMenuStub('ContextMenu'),
      '@/components/ui/dropdown-menu': makeRadixMenuStub('DropdownMenu'),
      './slide-layout-picker': {
        SLIDE_LAYOUTS: [
          { id: 'B1-blank', name: 'Blank', icon: null },
          { id: 'C1-text', name: 'Text Content', icon: null },
          { id: 'H1-structured', name: 'Title Slide', icon: null },
        ],
      },
      '@/lib/rail-live-preview': { STUDIO_RAIL_LIVE_PREVIEW_FALLBACK_ENABLED: false, railLivePreviewCandidate: () => false },
      './rail-live-preview': { RailLivePreview: () => null },
      './studio-thumbnail-lag-cue': { StudioThumbnailLagCue: () => null },
      '@/lib/studio-slide-rail-v2': { STUDIO_SLIDE_RAIL_V2: false, slideRailV2Number: (n) => String(n) },
      '@/lib/studio-rail-layout-label': { STUDIO_RAIL_LAYOUT_LABELS: false, railLayoutName: () => null },
      '@/lib/studio-rail-add-slide': { STUDIO_RAIL_ADD_SLIDE: false },
      './studio-rail-build-placeholder': { RailBuildPlaceholderCard: () => null },
      './studio-rail-add-slide': { RailAddSlideButton: () => null },
      './studio-thumbnails.css': {},
      '@/lib/studio-template-match': { STUDIO_TEMPLATE_MATCH_ENABLED: false },
      '@/components/builder/studio-template-match-chip': { StudioTemplateMatchChip: () => null },
    },
  })
  return { SlideThumbnailStrip: mod.SlideThumbnailStrip }
}

function compileViewerToolbar(sourceText = readFile(VIEWER_PATH)) {
  const ast = parseTsx(sourceText, VIEWER_PATH)
  const authoringDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && n.name.getText(ast) === 'authoringControls')
  assert.ok(authoringDecl, 'authoringControls must be declared in presentation-viewer.tsx')
  let toolbarBlock = authoringDecl
  while (toolbarBlock && !ts.isArrowFunction(toolbarBlock)) toolbarBlock = toolbarBlock.parent
  assert.ok(toolbarBlock, 'authoringControls must sit inside the toolbar arrow block')
  const js = ts.transpileModule(`(${toolbarBlock.getText(ast)})();`, {
    compilerOptions: JSX_OPTIONS,
    fileName: 'viewer-toolbar-063.tsx',
  }).outputText
  const script = new vm.Script(`with (__scope) { ${js} }`)
  return (overrides = {}) => {
    const env = { ...(overrides.env ?? {}) }
    const calls = []
    const record = (name) => (...args) => { calls.push([name, ...args]); return undefined }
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
      STUDIO_VERSION_HISTORY_V2_ENABLED: false,
      VIEWER_ORIGIN: 'https://layout.example.test',
      LAYOUT_URL_CONFIG_ERROR: null,
      LAYOUT_VIEWER_URL_POLICY: {},
      evaluateLayoutViewerUrl: () => ({ status: 'allowed' }),
      approvedIframeNavigationUrl: 'https://layout.example.test/p/deck-1',
      versionHistoryBridge: { open: () => true, isAvailable: () => true },
      setVersionHistoryV2Open: record('setVersionHistoryV2Open'),
      templateIngestEnabled: false,
      canSaveTemplate: true,
      templateSaveGate: { canSave: true, disabledReason: null, sourcePresentationId: 'deck-1' },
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
      strawmanPreviewUrl: null,
      finalPresentationUrl: 'https://layout.example.test/p/deck-1',
      ADD_SLIDE_V2_ENABLED: false,
      STUDIO_DISABLED_REASONS_ENABLED: false,
      STUDIO_SLIDE_COUNT_SYNC_ENABLED: false,
      addSlideV2Settings: null,
      buildThemeSelection: null,
      slideThumbnails: [],
      replacePicture: { visible: false },
      studioToolbarCleanup: false,
      currentSlide: 1,
      totalSlides: 4,
      slideCount: 4,
      visualTotalSlides: 4,
      syncedFooterTotal: () => 4,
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
    scope.process = { env }
    const proxy = new Proxy(scope, {
      has: (target, key) => typeof key === 'string' && (key in target || (/^[A-Z]/.test(key) && !(key in globalThis))),
      get: (target, key) => key === Symbol.unscopables ? undefined : key in target ? target[key] : String(key),
    })
    const tree = script.runInContext(vm.createContext({ __scope: proxy, console }))
    return { tree, calls }
  }
}

console.log('Piece 063 Studio offline proof suite (stripOnly, layoutDenied, autoGantt, CA2-2427 OFF parity)')

// ============================================================================
// 1. stripOnly: SlideFormatPanel removes legacy CRUD & layout tabs when ON
// ============================================================================
console.log('1. stripOnly — SlideFormatPanel legacy CRUD / layout removal & CA2-2427 OFF parity')

await check('stripOnly: SlideFormatPanel ON removes Duplicate, immediate Delete, Add tab, and Layout tab while retaining Background formatting', async () => {
  const { SlideFormatPanel, deleteCalls, duplicateCalls, layoutCalls } = loadSlideFormatPanel(
    readFile(SLIDE_FORMAT_PANEL_PATH),
    { [FLAG]: 'true' },
  )
  const sent = []
  const root = new Root()
  root.setElement(React.createElement(SlideFormatPanel, {
    slideIndex: 0,
    presentationId: 'pres-063',
    onSendCommand: async (cmd, payload) => { sent.push({ cmd, payload }); return { success: true } },
  }))
  root.flush()

  const buttons = hostNodes(root.tree).filter((n) => n.type === 'button')
  const buttonTitles = buttons.map((b) => b.props?.title || '')
  const buttonTexts = buttons.map((b) => textOf(b).trim())

  assert.equal(buttonTitles.includes('Duplicate slide'), false, 'ON: SlideFormatPanel must NOT render Duplicate slide quick button')
  assert.equal(buttonTitles.includes('Delete slide'), false, 'ON: SlideFormatPanel must NOT render immediate Delete slide button')
  assert.equal(buttonTexts.includes('Add'), false, 'ON: SlideFormatPanel must NOT render legacy Add tab')
  assert.equal(buttonTexts.includes('Layout'), false, 'ON: SlideFormatPanel must NOT render legacy Layout tab')
  assert.equal(buttonTexts.some((t) => /Apply Layout/i.test(t)), false, 'ON: SlideFormatPanel must NOT render Apply Layout button')

  const applyBgBtn = buttons.find((b) => textOf(b).trim() === 'Apply Background')
  assert.ok(applyBgBtn, 'ON: SlideFormatPanel must keep Background formatting (Apply Background)')
  await applyBgBtn.props.onClick()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].cmd, 'setSlideBackground')
  assert.equal(deleteCalls.length, 0, 'zero immediate delete calls')
  assert.equal(duplicateCalls.length, 0, 'zero legacy duplicate calls')
  assert.equal(layoutCalls.length, 0, 'zero legacy layout change calls')
  root.unmount()
})

await check('SlideFormatPanel CA2-2427 OFF parity across all nonliteral flag values vs 042830cf', () => {
  const baseSrc = gitShow(BASE_COMMIT, SLIDE_FORMAT_PANEL_PATH)
  const curSrc = readFile(SLIDE_FORMAT_PANEL_PATH)
  const renderSummary = (src, env) => {
    const { SlideFormatPanel } = loadSlideFormatPanel(src, env)
    const root = new Root()
    root.setElement(React.createElement(SlideFormatPanel, {
      slideIndex: 1,
      presentationId: 'pres-063',
      onSendCommand: async () => ({ success: true }),
    }))
    root.flush()
    const summary = {
      titles: hostNodes(root.tree).filter((n) => n.type === 'button' && n.props?.title).map((n) => n.props.title),
      texts: hostNodes(root.tree).filter((n) => n.type === 'button').map((n) => textOf(n).trim()).slice(0, 8),
    }
    root.unmount()
    return summary
  }
  const baseSummary = renderSummary(baseSrc, {})
  assert.ok(baseSummary.titles.includes('Delete slide'), 'base has legacy Delete slide button')
  assert.ok(baseSummary.texts.includes('Add') && baseSummary.texts.includes('Layout'), 'base has Add & Layout tabs')
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = val === undefined ? {} : { [FLAG]: val }
    assert.deepEqual(renderSummary(curSrc, env), baseSummary, `SlideFormatPanel OFF (${String(val)}) must match 042830cf`)
  }
})

// ============================================================================
// 2. stripOnly: page.tsx closed Slide pull-tab hidden under Add Slide V2 & deselect clears stale format panels
// ============================================================================
console.log('2. stripOnly — page.tsx closed Slide pull-tab hidden under Add Slide V2 & stale format panel deselect clear')

await check('stripOnly: page.tsx hides closed Slide pull-tab under Add Slide V2 while retaining wand Refine panel & close action, and matches 042830cf when OFF', () => {
  const pageSrc = readFile(PAGE_PATH)
  const ast = parseTsx(pageSrc, PAGE_PATH)
  const tabHiddenDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'studioSlideTabHidden')
  assert.ok(tabHiddenDecl && tabHiddenDecl.initializer, 'studioSlideTabHidden must be declared in page.tsx')

  const welcomeLib = createModuleLoader({ root: repo, globals: { process: { env: {} } }, stubs: {} }).load('lib/studio-welcome-polish.ts')
  const exprJs = ts.transpileModule(`(${tabHiddenDecl.initializer.getText(ast)});`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const evalTabHidden = (scope) => vm.runInNewContext(exprJs, scope)

  const baseScope = (over = {}) => ({
    process: { env: { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true' } },
    studioShell: true,
    studioSlideEdgeTabHidden: welcomeLib.studioSlideEdgeTabHidden,
    isSlideDrawerOpen: false,
    studioSlideVisible: false,
    studioWelcome: false,
    studioCanvasLifecycle: { hasGeneratedDeck: true },
    effectiveActiveVersion: 'final',
    safeSlideMenuEnabled: false,
    ...over,
  })

  // ON + Add Slide V2 + closed -> hidden even on built deck
  assert.equal(
    evalTabHidden(baseScope({ process: { env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true' } }, safeSlideMenuEnabled: true })),
    true,
    'ON + ADD_SLIDE_V2_ENABLED + closed Slide drawer must hide closed Slide pull-tab',
  )
  // ON + Add Slide V2 + Refine panel opened by wand -> NOT hidden (close action retained)
  assert.equal(
    evalTabHidden(baseScope({ process: { env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true' } }, safeSlideMenuEnabled: true, isSlideDrawerOpen: true })),
    false,
    'ON + ADD_SLIDE_V2_ENABLED + open wand Refine drawer must keep panel/close handle available',
  )
  // ON + Add Slide V2 OFF -> stays visible on built deck
  assert.equal(
    evalTabHidden(baseScope({ process: { env: { [FLAG]: 'true', NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'false' } }, safeSlideMenuEnabled: true })),
    false,
    'ON without ADD_SLIDE_V2_ENABLED must keep Slide pull-tab visible on built deck',
  )
  // OFF -> stays visible on built deck (matches 042830cf)
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = { NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true', ...(val === undefined ? {} : { [FLAG]: val }) }
    assert.equal(
      evalTabHidden(baseScope({ process: { env }, safeSlideMenuEnabled: false })),
      false,
      `OFF (${String(val)}) must keep Slide pull-tab visible on built deck`,
    )
  }
  // Wand Refine panel & close action stay wired
  assert.ok(pageSrc.includes('const handleOpenSlideRefine = useCallback('), 'wand Refine opener must remain')
  assert.ok(pageSrc.includes('onClose={() => setShowFormatPanel(false)}'), 'Refine panel close action must remain')
})

await check('stripOnly: page.tsx clears stale format panels on text-box/element deselect and active element delete when ON, preserves 042830cf when OFF', () => {
  const pageSrc = readFile(PAGE_PATH)
  const ast = parseTsx(pageSrc, PAGE_PATH)
  const getJsxPropFn = (attrName) => {
    const attr = findNode(ast, (n) => ts.isJsxAttribute(n) && n.name.getText(ast) === attrName)
    assert.ok(attr && attr.initializer && ts.isJsxExpression(attr.initializer) && attr.initializer.expression, `${attrName} JSX prop must exist in page.tsx`)
    const js = ts.transpileModule(`(${attr.initializer.expression.getText(ast)});`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText
    return (scope) => vm.runInNewContext(js, scope)
  }

  const runDeselectCase = (propName, safeOn) => {
    let showTextBoxPanel = true
    let showElementPanel = true
    let selectedTextBoxId = 'tb-1'
    let selectedElementId = 'el-1'
    let studioFormatClosed = 0
    let genClosed = 0
    const fn = getJsxPropFn(propName)({
      process: { env: safeOn ? { [FLAG]: 'true' } : {} },
      safeSlideMenuEnabled: safeOn,
      studioShell: true,
      closeStudioFormat: () => { studioFormatClosed += 1 },
      setShowTextBoxPanel: (v) => { showTextBoxPanel = v },
      setShowElementPanel: (v) => { showElementPanel = v },
      setSelectedTextBoxId: (v) => { selectedTextBoxId = v },
      setSelectedTextBoxFormatting: () => {},
      setSelectedElementId: (v) => { selectedElementId = v },
      setSelectedElementType: () => {},
      setSelectedElementProperties: () => {},
      selectedElementId,
      selectedTextBoxId,
      generationPanel: { isGenerating: false, mode: 'create', closePanel: () => { genClosed += 1 } },
    })
    fn('el-1')
    return { showTextBoxPanel, showElementPanel, selectedTextBoxId, selectedElementId, studioFormatClosed, genClosed }
  }

  // ON: deselect closes stale panels!
  const tbOn = runDeselectCase('onTextBoxDeselected', true)
  assert.equal(tbOn.showTextBoxPanel, false, 'ON: onTextBoxDeselected must close stale showTextBoxPanel')
  assert.equal(tbOn.showElementPanel, false, 'ON: onTextBoxDeselected must close stale showElementPanel')

  const elOn = runDeselectCase('onElementDeselected', true)
  assert.equal(elOn.showElementPanel, false, 'ON: onElementDeselected must close stale showElementPanel')
  assert.equal(elOn.showTextBoxPanel, false, 'ON: onElementDeselected must close stale showTextBoxPanel')

  const delOn = runDeselectCase('onElementDeleted', true)
  assert.equal(delOn.showElementPanel, false, 'ON: onElementDeleted must close stale showElementPanel')
  assert.equal(delOn.showTextBoxPanel, false, 'ON: onElementDeleted must close stale showTextBoxPanel')
  assert.equal(delOn.studioFormatClosed, 1, 'ON: onElementDeleted must close studioFormat')

  // OFF: exact 042830cf parity
  const tbOff = runDeselectCase('onTextBoxDeselected', false)
  assert.equal(tbOff.showTextBoxPanel, true, 'OFF: preserves pre-063 onTextBoxDeselected state')
  const elOff = runDeselectCase('onElementDeselected', false)
  assert.equal(elOff.showElementPanel, true, 'OFF: preserves pre-063 onElementDeselected state')
})

// ============================================================================
// 3. layoutDenied: getSlideMenuActions & SlideThumbnailStrip per-thumbnail eligibility + Refine + one confirmed Delete
// ============================================================================
console.log('3. layoutDenied — slide-thumbnail-menu & SlideThumbnailStrip per-thumbnail Change Layout + Refine + confirmed Delete')

await check('layoutDenied: getSlideMenuActions honors per-thumbnail canChangeLayout and directs ineligible slides to Refine', () => {
  const loader = createModuleLoader({ root: repo, globals: { process: { env: {} } }, stubs: {} })
  const { getSlideMenuActions, slideMenuHasAnyAction } = loader.load(MENU_LIB_PATH)
  const canAll = { duplicate: true, changeLayout: true, reorder: true, deleteOne: true, deleteMulti: true, refine: true }

  const denied = getSlideMenuActions({
    realSlideNumber: 1,
    slidesTotal: 3,
    isItemProcessing: false,
    selectedCount: 1,
    canChangeLayout: false,
    can: canAll,
  })
  assert.equal(denied.changeLayout, null, 'canChangeLayout=false must hide changeLayout')
  assert.deepEqual({ ...denied.refine }, { disabled: false }, 'ineligible slide must surface Refine action when can.refine=true')
  assert.equal(slideMenuHasAnyAction(denied), true)

  const allowed = getSlideMenuActions({
    realSlideNumber: 2,
    slidesTotal: 3,
    isItemProcessing: false,
    selectedCount: 1,
    canChangeLayout: true,
    can: canAll,
  })
  assert.deepEqual({ ...allowed.changeLayout }, { disabled: false }, 'canChangeLayout=true must keep changeLayout')
  assert.equal(allowed.refine, undefined, 'eligible blank slide does not duplicate Refine in place of Change Layout')

  // Legacy / flag-OFF call without canChangeLayout or can.refine stays byte-compatible
  const legacy = getSlideMenuActions({
    realSlideNumber: 2,
    slidesTotal: 3,
    isItemProcessing: false,
    selectedCount: 1,
    can: { duplicate: true, changeLayout: true, reorder: true, deleteOne: true, deleteMulti: true },
  })
  assert.deepEqual({ ...legacy.changeLayout }, { disabled: false })
  assert.equal('refine' in legacy, false, 'legacy caller sees no extra refine key')
})

await check('layoutDenied: SlideThumbnailStrip ON hides Change Layout on built slide in BOTH menus, directs to Refine, allows blank slide, keeps one confirmed Delete, and preserves OFF parity', () => {
  const slides = [
    { slideNumber: 1, slideId: 'built-1', title: 'Executive Summary', layout: 'C1-text', canChangeLayout: false },
    { slideNumber: 2, slideId: 'blank-2', title: 'Slide 2', layout: 'B1-blank', canChangeLayout: true },
  ]
  const refined = []
  const deleteDialogOpened = []
  const layoutChanged = []

  const { SlideThumbnailStrip } = loadSlideThumbnailStrip(readFile(STRIP_PATH), {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    [FLAG]: 'true',
  })
  const root = new Root()
  root.setElement(React.createElement(SlideThumbnailStrip, {
    slides,
    currentSlide: 1,
    onSlideClick() {},
    onDuplicateSlide: async () => {},
    onDeleteSlide: (idx) => { deleteDialogOpened.push(idx) },
    onDeleteSlides: () => {},
    onChangeLayout: async (idx, layout) => { layoutChanged.push([idx, layout]) },
    onReorderSlides: async () => {},
    onRefineSlide: (target) => { refined.push(target) },
    totalSlides: 2,
  }))
  root.flush()

  // Each slide renders 2 menus: ContextMenuContent + DropdownMenuContent
  const contextMenus = hostNodes(root.tree).filter((n) => n.props?.['data-menu-part'] === 'ContextMenu:content')
  const dropdownMenus = hostNodes(root.tree).filter((n) => n.props?.['data-menu-part'] === 'DropdownMenu:content')
  assert.equal(contextMenus.length, 2, '2 slides -> 2 ContextMenu contents')
  assert.equal(dropdownMenus.length, 2, '2 slides -> 2 DropdownMenu contents')

  // Slide 1 (built, canChangeLayout=false): NO Change Layout, HAS Refine slide in BOTH menus!
  for (const [kind, menu] of [['ContextMenu', contextMenus[0]], ['DropdownMenu', dropdownMenus[0]]]) {
    const menuText = textOf(menu)
    assert.equal(menuText.includes('Change Layout'), false, `Slide 1 ${kind} must hide Change Layout`)
    const refineBtn = hostNodes(menu).find((n) => n.props?.['data-thumbnail-action'] === 'refine')
    assert.ok(refineBtn && textOf(refineBtn).includes('Refine'), `Slide 1 ${kind} must direct user to Refine`)
    refineBtn.props.onClick({})
  }
  assert.equal(refined.length, 2, 'clicking Refine in both menus triggers onRefineSlide')
  assert.equal(refined[0].slide_id, 'built-1')

  // Slide 1 Delete opens confirmation callback (one confirmed Delete on strip)
  const delBtn = hostNodes(dropdownMenus[0]).find((n) => n.props?.['data-thumbnail-action'] === 'delete')
  assert.ok(delBtn, 'Slide 1 must keep confirmed Delete Slide menu action')
  delBtn.props.onClick({})
  assert.deepEqual(deleteDialogOpened, [0], 'Delete Slide invokes onDeleteSlide confirmation opener')

  // Slide 2 (manual blank, canChangeLayout=true): HAS Change Layout in BOTH menus!
  for (const [kind, menu] of [['ContextMenu', contextMenus[1]], ['DropdownMenu', dropdownMenus[1]]]) {
    assert.ok(textOf(menu).includes('Change Layout'), `Slide 2 (eligible blank) ${kind} must keep Change Layout`)
  }
  root.unmount()

  // ON with onRefineSlide ABSENT (e.g. NEXT_PUBLIC_SLIDE_REFINER_ENABLED off): BOTH menus hide Change Layout AND hide Refine on built slide, keep Change Layout on eligible blank, keep Delete
  const absentRoot = new Root()
  const absentDeletes = []
  absentRoot.setElement(React.createElement(SlideThumbnailStrip, {
    slides,
    currentSlide: 1,
    onSlideClick() {},
    onDuplicateSlide: async () => {},
    onDeleteSlide: (idx) => { absentDeletes.push(idx) },
    onDeleteSlides: () => {},
    onChangeLayout: async () => {},
    onReorderSlides: async () => {},
    totalSlides: 2,
  }))
  absentRoot.flush()
  const absentCtx = hostNodes(absentRoot.tree).filter((n) => n.props?.['data-menu-part'] === 'ContextMenu:content')
  const absentDrop = hostNodes(absentRoot.tree).filter((n) => n.props?.['data-menu-part'] === 'DropdownMenu:content')
  for (const [kind, menu] of [['ContextMenu', absentCtx[0]], ['DropdownMenu', absentDrop[0]]]) {
    assert.equal(textOf(menu).includes('Change Layout'), false, `onRefineSlide absent: Slide 1 ${kind} must hide Change Layout`)
    assert.equal(hostNodes(menu).filter((n) => n.props?.['data-thumbnail-action'] === 'refine').length, 0, `onRefineSlide absent: Slide 1 ${kind} must NOT offer Refine`)
    assert.ok(hostNodes(menu).find((n) => n.props?.['data-thumbnail-action'] === 'delete'), `onRefineSlide absent: Slide 1 ${kind} keeps Delete Slide`)
  }
  for (const [kind, menu] of [['ContextMenu', absentCtx[1]], ['DropdownMenu', absentDrop[1]]]) {
    assert.ok(textOf(menu).includes('Change Layout'), `onRefineSlide absent: Slide 2 (eligible blank) ${kind} keeps Change Layout`)
  }
  hostNodes(absentDrop[0]).find((n) => n.props?.['data-thumbnail-action'] === 'delete').props.onClick({})
  assert.deepEqual(absentDeletes, [0], 'onRefineSlide absent: Delete Slide still opens confirmation')
  absentRoot.unmount()

  // OFF parity: BOTH slides keep Change Layout across all nonliteral values!
  for (const val of NONLITERAL_FLAG_VALUES) {
    const env = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', ...(val === undefined ? {} : { [FLAG]: val }) }
    const { SlideThumbnailStrip: OffStrip } = loadSlideThumbnailStrip(readFile(STRIP_PATH), env)
    const offRoot = new Root()
    offRoot.setElement(React.createElement(OffStrip, {
      slides,
      currentSlide: 1,
      onSlideClick() {},
      onDeleteSlide: () => {},
      onChangeLayout: async () => {},
      onRefineSlide: () => {},
      totalSlides: 2,
    }))
    offRoot.flush()
    const offDropdowns = hostNodes(offRoot.tree).filter((n) => n.props?.['data-menu-part'] === 'DropdownMenu:content')
    assert.ok(textOf(offDropdowns[0]).includes('Change Layout'), `OFF (${String(val)}): Slide 1 keeps Change Layout`)
    assert.ok(textOf(offDropdowns[1]).includes('Change Layout'), `OFF (${String(val)}): Slide 2 keeps Change Layout`)
    assert.equal(hostNodes(offDropdowns[0]).filter((n) => n.props?.['data-thumbnail-action'] === 'refine').length, 0, `OFF (${String(val)}): no extra refine menu item`)
    offRoot.unmount()
  }
})

// ============================================================================
// 4. layoutDenied: PresentationViewer session manual-blank ID tracking, clear on edit/reload, handleChangeLayout guard
// ============================================================================
console.log('4. layoutDenied — PresentationViewer session manual blank tracking, clear on edit/reload, and handleChangeLayout guard')

await check('layoutDenied: PresentationViewer tracks manual B1-blank slide IDs in-session only, clears on edit/reload/relayout, denies unsafe handleChangeLayout, and keeps new-slide layout choice', async () => {
  const viewerSrc = readFile(VIEWER_PATH)
  const ast = parseTsx(viewerSrc, VIEWER_PATH)

  // Verify required helpers / state exist in presentation-viewer.tsx
  const isBlankDecl = findNode(ast, (n) =>
    (ts.isFunctionDeclaration(n) && n.name?.text === 'isSafeBlankSlideLayout')
    || (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'isSafeBlankSlideLayout'),
  )
  assert.ok(isBlankDecl, 'presentation-viewer.tsx must define isSafeBlankSlideLayout')

  const extractIdDecl = findNode(ast, (n) =>
    (ts.isFunctionDeclaration(n) && n.name?.text === 'extractAddedSlideId')
    || (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'extractAddedSlideId'),
  )
  assert.ok(extractIdDecl, 'presentation-viewer.tsx must define extractAddedSlideId')

  const canChangeDecl = findNode(ast, (n) =>
    (ts.isFunctionDeclaration(n) && n.name?.text === 'isSessionBlankSlideEligibleForLayoutChange')
    || (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'isSessionBlankSlideEligibleForLayoutChange'),
  )
  assert.ok(canChangeDecl, 'presentation-viewer.tsx must define isSessionBlankSlideEligibleForLayoutChange')

  const helpersCode = [isBlankDecl, extractIdDecl, canChangeDecl].map((n) => {
    if (ts.isVariableDeclaration(n)) return `const ${n.getText(ast)};`
    return n.getText(ast)
  }).join('\n')
  const helperMod = { exports: {} }
  const compiledHelpers = ts.transpileModule(
    `${helpersCode}\nmodule.exports = { isSafeBlankSlideLayout, extractAddedSlideId, isSessionBlankSlideEligibleForLayoutChange };`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText
  vm.runInNewContext(compiledHelpers, { module: helperMod, exports: helperMod.exports })
  const { isSafeBlankSlideLayout, extractAddedSlideId, isSessionBlankSlideEligibleForLayoutChange } = helperMod.exports

  assert.equal(isSafeBlankSlideLayout('B1-blank'), true)
  assert.equal(isSafeBlankSlideLayout('B1'), true)
  assert.equal(isSafeBlankSlideLayout('b1-blank'), true)
  assert.equal(isSafeBlankSlideLayout('C1-text'), false)
  assert.equal(isSafeBlankSlideLayout('H1-generated'), false)
  assert.equal(isSafeBlankSlideLayout(null), false)

  assert.equal(extractAddedSlideId({ slide_id: 'blank-1' }), 'blank-1')
  assert.equal(extractAddedSlideId({ data: { slideId: 'blank-2' } }), 'blank-2')
  assert.equal(extractAddedSlideId({ slide: { slide_id: 'blank-3' } }), 'blank-3')
  assert.equal(extractAddedSlideId({ success: true }), null)

  const sessionSet = new Set(['blank-1'])
  assert.equal(isSessionBlankSlideEligibleForLayoutChange({ slideId: 'blank-1', layout: 'B1-blank' }, sessionSet), true)
  assert.equal(isSessionBlankSlideEligibleForLayoutChange({ slideId: 'blank-1', layout: null }, sessionSet), true)
  assert.equal(isSessionBlankSlideEligibleForLayoutChange({ slideId: 'blank-1', layout: 'C1-text' }, sessionSet), false, 'non-B1 layout denied even if ID matched')
  assert.equal(isSessionBlankSlideEligibleForLayoutChange({ slideId: 'built-1', layout: 'B1-blank' }, sessionSet), false, 'reloaded/untracked B1 slide denied')
  assert.equal(isSessionBlankSlideEligibleForLayoutChange({ slideId: null, layout: 'B1-blank' }, sessionSet), false, 'slide without ID denied')

  // Execute real handleChangeLayout extracted from presentation-viewer.tsx
  const handleChangeDecl = findNode(ast, (n) => ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.name.text === 'handleChangeLayout')
  assert.ok(handleChangeDecl && handleChangeDecl.initializer, 'handleChangeLayout must be declared in presentation-viewer.tsx')
  const changeJs = ts.transpileModule(
    `const useCallback = (fn) => fn; const fn = ${handleChangeDecl.initializer.getText(ast)}; module.exports = fn;`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } },
  ).outputText

  const runHandleChangeLayout = async ({ safeOn, slides, trackedIds, slideIndex, newLayout, onRefineSlide }) => {
    const sent = []
    const toasts = []
    const cleared = []
    const set = new Set(trackedIds)
    const mod = { exports: null }
    vm.runInNewContext(changeJs, {
      module: mod,
      safeSlideMenuEnabled: safeOn,
      slideThumbnails: slides,
      slideThumbnailsRef: { current: slides },
      sessionManualBlankSlideIdsRef: { current: set },
      isSessionBlankSlideEligibleForLayoutChange,
      clearSessionManualBlankSlideId: (id) => { cleared.push(id ?? '*ALL*'); if (id) set.delete(id); else set.clear() },
      onRefineSlide,
      beginStudioNativeSlideMutation: () => ({
        iframe: { tag: 'iframe' },
        isCurrent: () => true,
        reportUnconfirmed: () => {},
        release: () => {},
      }),
      captureThumbnailInvalidation: () => () => {},
      sendCommand: async (_iframe, action, params) => { sent.push({ action, params }); return { success: true } },
      studioShell: true,
      chatParityLayoutDone: { current: false },
      surfaceDeckCommandConflict: () => {},
      isDeckChangedError: () => false,
      toast: (t) => toasts.push(t),
      debugLog: () => {},
      console: { error() {} },
    })
    await mod.exports(slideIndex, newLayout)
    return { sent, toasts, cleared, remainingTracked: [...set] }
  }

  const deckSlides = [
    { slideNumber: 1, slideId: 'built-1', layout: 'C1-text' },
    { slideNumber: 2, slideId: 'blank-1', layout: 'B1-blank' },
  ]

  // ON with onRefineSlide present: built slide -> DENIED with 0 changeSlideLayout commands & Refine toast
  const builtRes = await runHandleChangeLayout({
    safeOn: true,
    slides: deckSlides,
    trackedIds: ['blank-1'],
    slideIndex: 0,
    newLayout: 'C3-chart',
    onRefineSlide: () => {},
  })
  assert.equal(builtRes.sent.length, 0, 'ON: built slide relayout must send 0 changeSlideLayout commands')
  assert.equal(builtRes.toasts.length, 1, 'ON: denied relayout must inform user')
  assert.equal(builtRes.toasts[0].title, 'Refine slide')
  assert.equal(builtRes.toasts[0].description, 'Layout change is only allowed on an empty blank slide; use Refine or create a new slide')

  // ON with onRefineSlide ABSENT: built slide -> DENIED with 0 changeSlideLayout commands & "Change Layout" toast (no Refine direction)
  const builtNoRefineRes = await runHandleChangeLayout({
    safeOn: true,
    slides: deckSlides,
    trackedIds: ['blank-1'],
    slideIndex: 0,
    newLayout: 'C3-chart',
    onRefineSlide: undefined,
  })
  assert.equal(builtNoRefineRes.sent.length, 0, 'ON (no Refine): built slide relayout must send 0 changeSlideLayout commands')
  assert.equal(builtNoRefineRes.toasts.length, 1, 'ON (no Refine): denied relayout must inform user')
  assert.equal(builtNoRefineRes.toasts[0].title, 'Change Layout')
  assert.equal(builtNoRefineRes.toasts[0].description, 'Layout change is only allowed on an empty blank slide')
  assert.equal(/Refine/i.test(builtNoRefineRes.toasts[0].description || ''), false, 'ON (no Refine): rejection copy must not direct to Refine')

  // Verify onRefineSlide is listed in handleChangeLayout useCallback dependencies
  assert.ok(
    ts.isCallExpression(handleChangeDecl.initializer)
    && handleChangeDecl.initializer.arguments.length >= 2
    && handleChangeDecl.initializer.arguments[1].getText(ast).includes('onRefineSlide'),
    'handleChangeLayout useCallback dependencies must include onRefineSlide',
  )

  // ON: untouched session manual blank -> ALLOWED once, and cleared after relayout!
  const blankRes = await runHandleChangeLayout({
    safeOn: true,
    slides: deckSlides,
    trackedIds: ['blank-1'],
    slideIndex: 1,
    newLayout: 'C1-text',
  })
  assert.equal(blankRes.sent.length, 1, 'ON: untouched session manual blank relayout sends 1 command')
  assert.equal(blankRes.sent[0].action, 'changeSlideLayout')
  assert.equal(blankRes.remainingTracked.includes('blank-1'), false, 'ON: blank slide ID cleared after relayout so 2nd relayout is denied')

  // ON: after edit or reload (trackedIds empty) -> DENIED with 0 commands!
  const afterClearRes = await runHandleChangeLayout({
    safeOn: true,
    slides: deckSlides,
    trackedIds: [],
    slideIndex: 1,
    newLayout: 'H1-structured',
  })
  assert.equal(afterClearRes.sent.length, 0, 'ON: cleared blank slide (post-edit/post-reload) must send 0 changeSlideLayout commands')

  // OFF: built slide relayout still sends changeSlideLayout as in 042830cf
  const offRes = await runHandleChangeLayout({
    safeOn: false,
    slides: deckSlides,
    trackedIds: [],
    slideIndex: 0,
    newLayout: 'C3-chart',
  })
  assert.equal(offRes.sent.length, 1, 'OFF: preserves pre-063 changeSlideLayout behavior')

  // Verify presentation-viewer.tsx wires: record on B1-blank add, clear on save_status/edit, clear on reload/iframeLoad, pass safeSlideMenuThumbnails to SlideThumbnailStrip, no sessionStorage persistence
  assert.ok(viewerSrc.includes('recordSessionManualBlankSlideId'), 'viewer must record manual blank slide IDs on addSlide')
  assert.ok(viewerSrc.includes('clearSessionManualBlankSlideId'), 'viewer must clear tracked blank slide IDs on edit/reload')
  assert.ok(viewerSrc.includes('safeSlideMenuThumbnails'), 'viewer must pass per-thumbnail canChangeLayout eligibility to SlideThumbnailStrip')
  assert.equal(/sessionStorage[\s\S]{0,120}sessionManualBlankSlideIds|localStorage[\s\S]{0,120}sessionManualBlankSlideIds/.test(viewerSrc), false, 'blank slide IDs must stay in-session memory only (never persisted across reloads)')
  // New-slide layout choice stays intact in SlideLayoutPicker
  assert.ok(viewerSrc.includes('<SlideLayoutPicker'), 'SlideLayoutPicker new-slide layout choice remains intact')
})

await check('layoutDenied (live PresentationViewer + SlideThumbnailStrip): saveStatusChanged slides:[1] clears edited blank B while viewing A, covers B/[0,1]/reordered/placeholder/unknown/saved/reload/060 both ways & onRefineSlide absent/present', async () => {
  const realJsxRuntime = require('react/jsx-runtime')
  const LAYOUT_ORIGIN = 'https://layout.example.test'
  const DECK_URL = `${LAYOUT_ORIGIN}/p/deck-063-save`

  const mountViewerHarness = async ({
    safeOn = true,
    deckChanged060On = false,
    withRefineCallback = true,
    initialSlides = [
      { slide_id: 'blank-A', title: 'Slide 1', layout: 'B1-blank' },
      { slide_id: 'blank-B', title: 'Slide 2', layout: 'B1-blank' },
    ],
  } = {}) => {
    const env = {
      NEXT_PUBLIC_LAYOUT_SERVICE_URL: LAYOUT_ORIGIN,
      NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_COMMANDS: 'true',
      NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true',
      ...(safeOn ? { [FLAG]: 'true' } : {}),
      ...(deckChanged060On ? { NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: 'true' } : {}),
    }
    const envObj = createEnvironment({ processEnv: { ...env } })
    const messageListeners = new Set()
    const toasts = []
    const postedCommands = []
    let latestAddSlide = null
    let latestLayoutPickerProps = null
    let latestDeleteDialogProps = null
    let latestStripProps = null
    let parityViewerGetter = null
    let deckSaveRefusedCount = 0
    let ownDeckEditCount = 0
    let activeIframeObj = null

    const fakeWindow = {
      ...envObj.globals.window,
      innerWidth: 1280,
      innerHeight: 800,
      location: { origin: 'https://studio.example.test', href: 'https://studio.example.test/builder' },
      addEventListener(type, fn) { if (type === 'message') messageListeners.add(fn) },
      removeEventListener(type, fn) { if (type === 'message') messageListeners.delete(fn) },
      dispatchMessage(event) {
        for (const fn of Array.from(messageListeners)) fn(event)
      },
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      setInterval: () => 1,
      clearInterval: () => {},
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
    const makeIframe = (src) => {
      const frame = {
        tagName: 'IFRAME',
        src: src || '',
        contentWindow: {
          postMessage(msg, targetOrigin) {
            postedCommands.push({ msg, targetOrigin })
            if (msg && typeof msg.action === 'string' && msg.requestId) {
              const reply = (() => {
                if (msg.action === 'composeGetState') {
                  return {
                    action: 'composeGetState',
                    requestId: msg.requestId,
                    success: false,
                    error: 'not-used-in-test',
                  }
                }
                if (msg.action === 'addSlide') {
                  const id = nextAddSlideIds.shift() || `added-${postedCommands.length}`
                  return {
                    type: 'commandResponse',
                    requestId: msg.requestId,
                    action: 'addSlide',
                    success: true,
                    slide_id: id,
                    slide_index: currentDeckCount,
                    slide_count: currentDeckCount + 1,
                  }
                }
                if (msg.action === 'changeSlideLayout') {
                  return {
                    type: 'commandResponse',
                    requestId: msg.requestId,
                    action: 'changeSlideLayout',
                    success: true,
                    ...(nextLayoutPendingDraftRetained ? { pendingDraftRetained: true } : {}),
                  }
                }
                if (msg.action === 'goToSlide' || msg.action === 'toggleBorderHighlight' || msg.action === 'isEditModeActive' || msg.action === 'toggleEditMode' || msg.action === 'reorderSlides') {
                  return { type: 'commandResponse', requestId: msg.requestId, action: msg.action, success: true, isEditMode: true }
                }
                if (msg.action === 'getCurrentSlideInfo') {
                  return { type: 'commandResponse', requestId: msg.requestId, action: 'getCurrentSlideInfo', success: true, data: { currentSlide: 1, totalSlides: currentDeckCount } }
                }
                return { type: 'commandResponse', requestId: msg.requestId, action: msg.action, success: true }
              })()
              queueMicrotask(() => {
                fakeWindow.dispatchMessage({ origin: LAYOUT_ORIGIN, source: frame.contentWindow, data: reply })
              })
            }
          },
        },
      }
      return frame
    }
    const nextAddSlideIds = []
    let currentDeckCount = initialSlides.length
    let nextLayoutPendingDraftRetained = false

    let authoringSlotProvided = false
    const authoringSlotEl = { addEventListener() {}, removeEventListener() {}, contains: () => false, scrollIntoView() {} }
    const wrapJsx = (fn) => (type, props, key) => {
      if (type === 'iframe' && props && props.ref) {
        if (!activeIframeObj) activeIframeObj = makeIframe(props.src || '')
        else activeIframeObj.src = props.src || ''
        if (typeof props.ref === 'function') props.ref(activeIframeObj)
        else props.ref.current = activeIframeObj
      }
      if (type === 'div' && props?.['data-studio-authoring-slot'] === 'true' && typeof props.ref === 'function' && !authoringSlotProvided) {
        authoringSlotProvided = true
        queueMicrotask(() => props.ref(authoringSlotEl))
      }
      return fn(type, props, key)
    }
    const globals = {
      ...envObj.globals,
      window: fakeWindow,
      document: fakeDocument,
      process: { env: { ...env } },
      ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
      MutationObserver: class { observe() {} disconnect() {} },
      Element: class {},
      HTMLInputElement: class {},
      HTMLTextAreaElement: class {},
      console: { log() {}, info() {}, warn() {}, error() {} },
    }
    const NoopComp = () => null
    const ctxMenuStub = makeRadixMenuStub('ContextMenu')
    const dropMenuStub = makeRadixMenuStub('DropdownMenu')
    let railRows = null
    const baseStubs = {
        'react/jsx-runtime': { ...realJsxRuntime, jsx: wrapJsx(realJsxRuntime.jsx), jsxs: wrapJsx(realJsxRuntime.jsxs) },
        'lucide-react': lucideStub(React),
        'react-dom': { createPortal: (node) => React.createElement('div', { 'data-portal': 'true' }, node), preconnect() {}, prefetchDNS() {} },
        'next-themes': { useTheme: () => ({ resolvedTheme: 'light', setTheme() {} }) },
        'next/link': { __esModule: true, default: ({ children, ...p }) => React.createElement('a', p, children) },
        './studio-presentation.css': {},
        './studio-authoring-menus.css': {},
        './studio-thumbnails.css': {},
        '@/components/ui/context-menu': ctxMenuStub,
        '@/components/ui/dropdown-menu': {
          ...dropMenuStub,
          DropdownMenuCheckboxItem: dropMenuStub.DropdownMenuItem,
          DropdownMenuPortal: ({ children }) => React.createElement(React.Fragment, null, children),
          DropdownMenuRadioGroup: ({ children }) => React.createElement('div', null, children),
          DropdownMenuRadioItem: dropMenuStub.DropdownMenuItem,
        },
        '@/components/ui/tooltip': {
          TooltipProvider: ({ children }) => React.createElement(React.Fragment, null, children),
          Tooltip: ({ children }) => React.createElement(React.Fragment, null, children),
          TooltipTrigger: ({ children }) => children,
          TooltipContent: () => null,
        },
        '@radix-ui/react-tooltip': { Portal: ({ children }) => React.createElement(React.Fragment, null, children) },
        '@/components/ui/dialog': {
          Dialog: ({ children }) => React.createElement('div', { 'data-dialog': 'true' }, children),
          DialogTrigger: ({ children }) => children,
          DialogContent: ({ children }) => React.createElement('div', null, children),
          DialogHeader: ({ children }) => React.createElement('div', null, children),
          DialogTitle: ({ children }) => React.createElement('div', null, children),
          DialogDescription: ({ children }) => React.createElement('div', null, children),
        },
        '@/components/builder/studio-waiting-state': { StudioWaitingState: NoopComp },
        './edit-mode-guide': { EditModeGuide: NoopComp },
        './studio-toolbar-save-feedback': { StudioToolbarSaveFeedback: NoopComp },
        '@/components/studio-intro-replay': { StudioIntroReplay: NoopComp },
        './studio-element-gallery': { StudioElementGalleryMenu: NoopComp },
        '@/components/builder/voice-call/studio-call-tile': { useStudioCallCanvas: () => null },
        './present-view-only-frame': { PresentViewOnlyFrame: NoopComp },
        '@/components/builder/studio-slide-delete-refresh-veil': { StudioSlideDeleteRefreshVeil: NoopComp },
        './slide-notes-panel': { SlideNotesPanel: NoopComp },
        './slide-notes-panel-v2': { SlideNotesPanelV2: NoopComp },
        '@/hooks/use-slide-notes-v2': {
          useSlideNotesV2: () => ({
            unsavedForCurrentDeck: false,
            snapshot: { hasUnsavedOrInFlightCurrentDeck: false },
            bridge: {
              onFrameLoaded() {},
              beginSelectionChange() { return 0 },
              confirmSelectionChange() {},
              beginStructuralChange() { return { succeeded() {}, failed() {} } },
              flushPendingBeforeUnload() {},
            },
          }),
        },
        '@/hooks/use-slide-rail-identity': { useSlideRailIdentity: () => ({ rows: railRows, refresh() {} }) },
        '@/hooks/use-toast': { useToast: () => ({ toast: (t) => toasts.push(t) }), toast: (t) => toasts.push(t) },
        '@/hooks/use-studio-replace-picture': { useStudioReplacePicture: () => ({ available: false, open() {} }) },
        '@/components/builder/replace-picture/replace-picture-control': { ReplacePictureControl: NoopComp },
        './slide-layout-picker': {
          SLIDE_LAYOUTS: [
            { id: 'B1-blank', name: 'Blank', icon: null },
            { id: 'C1-text', name: 'Text Content', icon: null },
            { id: 'H1-structured', name: 'Title Slide', icon: null },
          ],
          SlideLayoutPicker: (props) => {
            latestLayoutPickerProps = props
            latestAddSlide = props.onAddSlide
            return null
          },
        },
        './delete-slide-dialog': {
          DeleteSlideDialog: (props) => { latestDeleteDialogProps = props; return null },
        },
        './template-save-dialog': { TemplateSaveDialog: NoopComp },
        './template-ingest-dialog': { TemplateIngestDialog: NoopComp },
        './studio-template-workspace/entry': { StudioTemplatePicker: NoopComp },
        './studio-disabled-reason': { StudioDisabledReason: ({ children }) => React.createElement('span', null, children) },
        './table-insert-popover': { generateTableHTML: () => '<table></table>' },
        './chart-picker-popover': { generateChartConfig: () => ({}) },
        './version-history-panel-v2': { VersionHistoryPanelV2: NoopComp },
        './presentation-settings-panel': { PresentationSettingsPanel: NoopComp },
        './theme-panel': { ThemePanel: NoopComp },
        './builder/template-mode-overlay': { TemplateModeOverlay: NoopComp },
        './builder/template-picker': { TemplatePickerContent: NoopComp },
        './slide-building-loader': { SlideBuildingLoader: NoopComp },
        '@/lib/studio-deck-save-refused': {
          isDeckSaveRefused: (data) => Boolean(deckChanged060On && data?.status === 'error' && data?.deckChanged === true),
          reportDeckSaveRefused: () => { deckSaveRefusedCount += 1 },
        },
        '@/lib/studio-deck-changed-notice': {
          STUDIO_DECK_CHANGED_NOTICE_ENABLED: deckChanged060On,
          reportDeckChange: () => {},
          reportLayoutCommandAck: () => {},
          reportOwnDeckEdit: () => { ownDeckEditCount += 1 },
          reportViewerDeckState: () => {},
        },
        '@/lib/config': {
          features: { slideComposerEnabled: false, slideRefinerEnabled: false, buildControlEnabled: false, notesEnabled: false },
        },
        '@/lib/debug-log': { debugLog() {} },
        './rail-live-preview': { RailLivePreview: NoopComp },
        './studio-thumbnail-lag-cue': { StudioThumbnailLagCue: NoopComp },
        './studio-rail-build-placeholder': { RailBuildPlaceholderCard: NoopComp },
        './studio-rail-add-slide': { RailAddSlideButton: NoopComp },
        '@/components/builder/studio-template-match-chip': { StudioTemplateMatchChip: NoopComp },
        '@/lib/studio-chat-parity-viewer': {
          registerViewer: (getter) => { parityViewerGetter = getter; return () => { parityViewerGetter = null } },
          publishViewerState: () => {},
          addBlankSlide: async () => false,
        },
        '@/lib/studio-chat-parity-workspace': {
          registerWorkspacePart: () => () => {},
          publishWorkspaceState: () => {},
        },
    }
    const stripLoader = createModuleLoader({ root: repo, globals, stubs: baseStubs })
    const realStripMod = stripLoader.load(STRIP_PATH)
    const RealStrip = realStripMod.SlideThumbnailStrip
    const loader = createModuleLoader({
      root: repo,
      globals,
      stubs: {
        ...baseStubs,
        './slide-thumbnail-strip': {
          ...realStripMod,
          SlideThumbnailStrip: (props) => {
            latestStripProps = props
            return React.createElement('div', { 'data-test-strip-root': 'true' }, React.createElement(RealStrip, props))
          },
        },
      },
    })
    const { PresentationViewer } = loader.load(VIEWER_PATH)

    const root = new Root()
    const flush = async () => {
      for (let i = 0; i < 6; i += 1) {
        root.flush()
        await new Promise((r) => setImmediate(r))
      }
      root.flush()
    }
    let currentProps = {
      presentationUrl: DECK_URL,
      presentationId: 'deck-063-save',
      slideCount: initialSlides.length,
      slideStructure: { slides: initialSlides },
      showControls: true,
      studioAuthoringPortalTarget: {},
      ...(withRefineCallback ? { onRefineSlide: () => {} } : {}),
    }
    const rerender = async (overrides = {}) => {
      currentProps = { ...currentProps, ...overrides }
      if (overrides.slideStructure?.slides) currentDeckCount = overrides.slideStructure.slides.length
      if (typeof overrides.slideCount === 'number') currentDeckCount = overrides.slideCount
      root.setElement(React.createElement(PresentationViewer, currentProps))
      await flush()
    }
    await rerender()
    // Fire iframe onLoad so viewerIsReady becomes true & frame is registered
    const iframeNode = hostNodes(root.tree).find((n) => n.type === 'iframe')
    assert.ok(iframeNode, 'PresentationViewer must mount iframe')
    iframeNode.props.onLoad({ currentTarget: activeIframeObj })
    await flush()

    const addManualBlank = async (slideId, nextSlides) => {
      nextAddSlideIds.push(slideId)
      assert.ok(latestAddSlide, 'SlideLayoutPicker onSelectLayout must be wired')
      await latestAddSlide('B1-blank')
      await rerender({ slideCount: nextSlides.length, slideStructure: { slides: nextSlides } })
    }
    const sendSaveEvent = async (data) => {
      fakeWindow.dispatchMessage({ origin: LAYOUT_ORIGIN, source: activeIframeObj.contentWindow, data })
      await flush()
    }
    const getMenus = () => {
      const stripRoot = hostNodes(root.tree).find((n) => n.props?.['data-test-strip-root'] === 'true')
      assert.ok(stripRoot, 'SlideThumbnailStrip must be mounted')
      return {
        ctx: hostNodes(stripRoot).filter((n) => n.props?.['data-menu-part'] === 'ContextMenu:content'),
        drop: hostNodes(stripRoot).filter((n) => n.props?.['data-menu-part'] === 'DropdownMenu:content'),
      }
    }
    const changeLayoutCommands = () => postedCommands.filter((p) => p.msg?.action === 'changeSlideLayout')
    const setRailRows = (rows) => { railRows = rows }
    const setNextLayoutPendingDraftRetained = (v) => { nextLayoutPendingDraftRetained = Boolean(v) }
    return {
      root,
      rerender,
      flush,
      addManualBlank,
      sendSaveEvent,
      getMenus,
      changeLayoutCommands,
      toasts,
      getParityViewer: () => parityViewerGetter?.() ?? null,
      setRailRows,
      setNextLayoutPendingDraftRetained,
      getStripProps: () => latestStripProps,
      getDeleteDialogProps: () => latestDeleteDialogProps,
      getCounts: () => ({ deckSaveRefusedCount, ownDeckEditCount }),
      reloadIframe: async () => {
        const node = hostNodes(root.tree).find((n) => n.type === 'iframe')
        node.props.onLoad({ currentTarget: activeIframeObj })
        await flush()
      },
      unmount: () => root.unmount(),
    }
  }

  // Scenario 1: Record two manual B1 IDs A and B; while viewing A deliver slides: [1]
  // Require Change Layout ONLY on A in BOTH menus; direct AND chat requests for B send 0 commands!
  const h1 = await mountViewerHarness({ safeOn: true, withRefineCallback: true, initialSlides: [] })
  const slidesAB = [
    { slide_id: 'blank-A', title: 'Slide 1', layout: 'B1-blank' },
    { slide_id: 'blank-B', title: 'Slide 2', layout: 'B1-blank' },
  ]
  await h1.addManualBlank('blank-A', [slidesAB[0]])
  await h1.addManualBlank('blank-B', slidesAB)
  // View slide A (index 0)
  h1.getStripProps().onSlideClick(1)
  await h1.flush()
  // Deliver Layout's real saveStatusChanged event with slides: [1] (B edited while A is viewed!)
  await h1.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [1], hasPendingChanges: true, pendingSlideCount: 1 })

  const m1 = h1.getMenus()
  assert.equal(m1.ctx.length, 2)
  assert.equal(m1.drop.length, 2)
  assert.equal(textOf(m1.ctx[0]).includes('Change Layout'), true, 'A keeps Change Layout in ContextMenu')
  assert.equal(textOf(m1.drop[0]).includes('Change Layout'), true, 'A keeps Change Layout in DropdownMenu')
  assert.equal(textOf(m1.ctx[1]).includes('Change Layout'), false, 'B loses Change Layout in ContextMenu after slides:[1]')
  assert.equal(textOf(m1.drop[1]).includes('Change Layout'), false, 'B loses Change Layout in DropdownMenu after slides:[1]')

  // Direct AND chat layout requests for B must send ZERO changeSlideLayout commands!
  h1.toasts.length = 0
  await h1.getStripProps().onChangeLayout(1, 'C1-text')
  const parityViewer = h1.getParityViewer()
  assert.ok(parityViewer?.actions?.changeLayout, 'chat parity viewer changeLayout must be registered')
  const chatResB = await parityViewer.actions.changeLayout(1, 'C1-text')
  assert.equal(chatResB, false, 'chat /layout for edited B must fail')
  assert.equal(h1.changeLayoutCommands().length, 0, 'direct & chat layout requests for B must send 0 commands')
  assert.equal(h1.toasts[0].title, 'Refine slide')
  assert.equal(h1.toasts[0].description, 'Layout change is only allowed on an empty blank slide; use Refine or create a new slide')

  // Later saved event MUST NEVER restore eligibility on B!
  await h1.sendSaveEvent({ type: 'saveStatusChanged', status: 'saved', slides: [1], hasPendingChanges: false, pendingSlideCount: 0 })
  const m1Saved = h1.getMenus()
  assert.equal(textOf(m1Saved.ctx[1]).includes('Change Layout'), false, 'saved event must never restore B eligibility')
  assert.equal(textOf(m1Saved.drop[0]).includes('Change Layout'), true, 'A remains eligible after B saved')

  // One-confirmation Delete preserved on slide strip
  hostNodes(m1Saved.drop[1]).find((n) => n.props?.['data-thumbnail-action'] === 'delete').props.onClick({})
  await h1.flush()
  assert.equal(h1.getDeleteDialogProps().open, true, 'Delete Slide opens single confirmation dialog')
  h1.unmount()

  // Scenario 2: onRefineSlide ABSENT -> rejection toast uses "Change Layout" / "Layout change is only allowed on an empty blank slide", zero commands on direct AND chat attempts
  const hNoRef = await mountViewerHarness({ safeOn: true, withRefineCallback: false, initialSlides: [] })
  await hNoRef.addManualBlank('blank-A', [slidesAB[0]])
  await hNoRef.addManualBlank('blank-B', slidesAB)
  await hNoRef.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [1], hasPendingChanges: true, pendingSlideCount: 1 })
  hNoRef.toasts.length = 0
  await hNoRef.getStripProps().onChangeLayout(1, 'C1-text')
  const parityViewerNoRef = hNoRef.getParityViewer()
  assert.ok(parityViewerNoRef?.actions?.changeLayout, 'no-Refine chat parity viewer changeLayout must be registered')
  const chatResNoRef = await parityViewerNoRef.actions.changeLayout(1, 'C1-text')
  assert.equal(chatResNoRef, false, 'no-Refine chat /layout for edited B must fail')
  assert.equal(hNoRef.changeLayoutCommands().length, 0, 'no-Refine direct & chat layout requests must send 0 commands')
  assert.equal(hNoRef.toasts.length, 2, 'both direct and chat attempts must surface refusal toast')
  assert.equal(hNoRef.toasts[0].title, 'Change Layout')
  assert.equal(hNoRef.toasts[0].description, 'Layout change is only allowed on an empty blank slide')
  assert.equal(hNoRef.toasts[1].title, 'Change Layout')
  assert.equal(hNoRef.toasts[1].description, 'Layout change is only allowed on an empty blank slide')
  hNoRef.unmount()

  // Scenario 3: Viewing B with slides:[0] -> clears A, leaves B eligible!
  const h2 = await mountViewerHarness({ safeOn: true, initialSlides: [] })
  await h2.addManualBlank('blank-A', [slidesAB[0]])
  await h2.addManualBlank('blank-B', slidesAB)
  h2.getStripProps().onSlideClick(2)
  await h2.flush()
  await h2.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [0], hasPendingChanges: true, pendingSlideCount: 1 })
  const m2 = h2.getMenus()
  assert.equal(textOf(m2.ctx[0]).includes('Change Layout'), false, 'slides:[0] clears A in ContextMenu')
  assert.equal(textOf(m2.drop[0]).includes('Change Layout'), false, 'slides:[0] clears A in DropdownMenu')
  assert.equal(textOf(m2.ctx[1]).includes('Change Layout'), true, 'slides:[0] preserves B in ContextMenu')
  assert.equal(textOf(m2.drop[1]).includes('Change Layout'), true, 'slides:[0] preserves B in DropdownMenu')
  h2.unmount()

  // Scenario 4: slides:[0, 1] (and duplicate entries) clears BOTH A and B!
  const h3 = await mountViewerHarness({ safeOn: true, initialSlides: [] })
  await h3.addManualBlank('blank-A', [slidesAB[0]])
  await h3.addManualBlank('blank-B', slidesAB)
  await h3.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [0, 1, 1], hasPendingChanges: true, pendingSlideCount: 2 })
  const m3 = h3.getMenus()
  assert.equal(textOf(m3.drop[0]).includes('Change Layout'), false, 'slides:[0,1] clears A')
  assert.equal(textOf(m3.drop[1]).includes('Change Layout'), false, 'slides:[0,1] clears B')
  h3.unmount()

  // Scenario 5: Reordered IDs [B, A] with slides:[1] clears A and leaves B eligible!
  const h4 = await mountViewerHarness({ safeOn: true, initialSlides: [] })
  await h4.addManualBlank('blank-A', [slidesAB[0]])
  await h4.addManualBlank('blank-B', slidesAB)
  await h4.rerender({ slideCount: 2, slideStructure: { slides: [slidesAB[1], slidesAB[0]] } })
  await h4.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [1], hasPendingChanges: true, pendingSlideCount: 1 })
  const m4 = h4.getMenus()
  assert.equal(textOf(m4.drop[0]).includes('Change Layout'), true, 'reordered [B,A] + slides:[1] leaves B (index 0) eligible')
  assert.equal(textOf(m4.drop[1]).includes('Change Layout'), false, 'reordered [B,A] + slides:[1] clears A (index 1)')
  h4.unmount()

  // Scenario 6: Unknown/out-of-range index, missing target, visual placeholder ignored, legacy slideId/slideIndex, and reload!
  const h5 = await mountViewerHarness({ safeOn: true, initialSlides: [] })
  await h5.addManualBlank('blank-A', [slidesAB[0]])
  await h5.addManualBlank('blank-B', slidesAB)
  await h5.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [9], hasPendingChanges: true })
  assert.equal(textOf(h5.getMenus().drop[0]).includes('Change Layout'), false, 'unknown index [9] clears A')
  assert.equal(textOf(h5.getMenus().drop[1]).includes('Change Layout'), false, 'unknown index [9] clears B')

  // No usable target -> clears all instead of guessing from currentSlide
  await h5.addManualBlank('blank-A', [slidesAB[0]])
  await h5.addManualBlank('blank-B', slidesAB)
  await h5.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', hasPendingChanges: true })
  assert.equal(textOf(h5.getMenus().drop[0]).includes('Change Layout'), false, 'targetless edit clears A')
  assert.equal(textOf(h5.getMenus().drop[1]).includes('Change Layout'), false, 'targetless edit clears B')

  // Visual placeholder ignored when mapping native indices via railIdentityRows
  await h5.addManualBlank('blank-A', [slidesAB[0]])
  await h5.addManualBlank('blank-B', slidesAB)
  h5.setRailRows([
    { slideNumber: 1, slideId: 'blank-A', slideIndex: 0, actualSlideIndex: 0, title: 'Slide 1', layout: 'B1-blank', thumbnailStatus: 'none' },
    { slideNumber: 2, title: 'Placeholder', buildPlaceholder: { number: 2, total: 3 } },
    { slideNumber: 3, slideId: 'blank-B', slideIndex: 1, actualSlideIndex: 1, title: 'Slide 2', layout: 'B1-blank', thumbnailStatus: 'none' },
  ])
  await h5.rerender({ slideCount: 2 })
  await h5.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [1], hasPendingChanges: true })
  assert.equal(h5.getStripProps().slides.find((s) => s.slideId === 'blank-A').canChangeLayout, true, 'visual placeholder ignored: blank-A stays eligible')
  assert.equal(h5.getStripProps().slides.find((s) => s.slideId === 'blank-B').canChangeLayout, false, 'visual placeholder ignored: blank-B cleared')

  // Legacy single slideId and slideIndex from older frames still work
  h5.setRailRows(null)
  await h5.addManualBlank('blank-A', [slidesAB[0]])
  await h5.addManualBlank('blank-B', slidesAB)
  await h5.sendSaveEvent({ type: 'save_status', status: 'unsaved', slideId: 'blank-B' })
  assert.equal(textOf(h5.getMenus().drop[0]).includes('Change Layout'), true, 'legacy slideId preserves A')
  assert.equal(textOf(h5.getMenus().drop[1]).includes('Change Layout'), false, 'legacy slideId clears B')
  await h5.sendSaveEvent({ type: 'save_status', status: 'unsaved', slideIndex: 0 })
  assert.equal(textOf(h5.getMenus().drop[0]).includes('Change Layout'), false, 'legacy slideIndex clears A')

  // Reload clears all tracked IDs
  await h5.addManualBlank('blank-A', [slidesAB[0]])
  await h5.addManualBlank('blank-B', slidesAB)
  await h5.reloadIframe()
  assert.equal(textOf(h5.getMenus().drop[0]).includes('Change Layout'), false, 'reload clears A')
  assert.equal(textOf(h5.getMenus().drop[1]).includes('Change Layout'), false, 'reload clears B')
  h5.unmount()

  // Scenario 7: Piece 060 BOTH ways (ON & OFF) + 063 OFF behavior!
  for (const deckChanged060On of [false, true]) {
    const h060 = await mountViewerHarness({ safeOn: true, deckChanged060On, initialSlides: [] })
    await h060.addManualBlank('blank-A', [slidesAB[0]])
    await h060.addManualBlank('blank-B', slidesAB)
    await h060.sendSaveEvent({ type: 'saveStatusChanged', status: 'error', deckChanged: true, slides: [1], hasPendingChanges: true })
    assert.equal(textOf(h060.getMenus().drop[0]).includes('Change Layout'), true, `060=${deckChanged060On}: A keeps Change Layout`)
    assert.equal(textOf(h060.getMenus().drop[1]).includes('Change Layout'), false, `060=${deckChanged060On}: B cleared on status=error`)
    assert.equal(h060.getCounts().deckSaveRefusedCount, deckChanged060On ? 1 : 0, `060=${deckChanged060On}: preserves 060 deckSaveRefused handling`)
    assert.equal(h060.getCounts().ownDeckEditCount, deckChanged060On ? 0 : 1, `060=${deckChanged060On}: preserves ownDeckEdit handling`)
    h060.unmount()
  }

  // 063 OFF: slides:[1] leaves Change Layout enabled on BOTH slides & sends changeSlideLayout as before
  const hOff = await mountViewerHarness({ safeOn: false, initialSlides: slidesAB })
  await hOff.sendSaveEvent({ type: 'saveStatusChanged', status: 'unsaved', slides: [1], hasPendingChanges: true })
  assert.equal(textOf(hOff.getMenus().drop[0]).includes('Change Layout'), true, 'OFF: A keeps Change Layout')
  assert.equal(textOf(hOff.getMenus().drop[1]).includes('Change Layout'), true, 'OFF: B keeps Change Layout')
  await hOff.getStripProps().onChangeLayout(1, 'C1-text')
  assert.equal(hOff.changeLayoutCommands().length, 1, 'OFF: handleChangeLayout still sends changeSlideLayout')
  hOff.unmount()
})

// ============================================================================
// 5. Toolbar & Account Menu: Appearance in account menu only, Deck theme on toolbar, distinct Format icon + selection hint
// ============================================================================
console.log('5. Toolbar & Account Menu — Appearance in account menu only, Deck theme, distinct Format icon + selection hint')

await check('Toolbar ON: removes Light/Dark app Appearance from Mode dropdown, labels toolbar "Deck theme", gives Format distinct icon & selection hint; OFF matches 042830cf byte-for-byte', () => {
  const renderCur = compileViewerToolbar(readFile(VIEWER_PATH))
  const renderBase = compileViewerToolbar(gitShow(BASE_COMMIT, VIEWER_PATH))

  // ON with no element selected
  const { tree: onNoSel } = renderCur({ env: { [FLAG]: 'true' }, studioFormatSelection: null })
  const modeMenu = findAllNodes(onNoSel, (n) => n.props?.['data-studio-authoring-menu'] === 'mode')[0]
  assert.ok(modeMenu, 'Mode dropdown must render')
  const modeText = treeText(modeMenu)
  assert.ok(modeText.includes('Editing mode') && modeText.includes('View') && modeText.includes('Edit'), 'Mode dropdown keeps Editing mode (View/Edit)')
  assert.equal(modeText.includes('Light'), false, 'ON: Mode dropdown must NOT render Light app Appearance option')
  assert.equal(modeText.includes('Dark'), false, 'ON: Mode dropdown must NOT render Dark app Appearance option')
  const modeBtn = findAllNodes(onNoSel, (n) => n.type === 'button' && treeText(n).trim() === 'Mode')[0]
  assert.equal(modeBtn.props.title, 'Editing mode', 'ON: Mode trigger title must not advertise app theme')

  // Toolbar Deck theme button
  const themeBtn = findAllNodes(onNoSel, (n) => n.type === 'button' && treeText(n).trim() === 'Deck theme')[0]
  assert.ok(themeBtn, 'ON: toolbar Theme button must read "Deck theme"')
  assert.equal(themeBtn.props.title, 'Deck theme')
  assert.equal(themeBtn.props['aria-label'], 'Deck theme')
  const themeIcon = findAllNodes(themeBtn, (n) => n.type === 'Palette')[0]
  assert.ok(themeIcon, 'ON: Deck theme button keeps Palette icon')

  // Toolbar Format button: distinct icon (!== Palette) AND selection hint when nothing selected
  const formatHintWrap = findAllNodes(onNoSel, (n) => n.props?.['data-studio-format-selection-hint'] === 'true')[0]
  assert.ok(formatHintWrap, 'ON: disabled Format button with no selection must render selection hint wrapper')
  assert.equal(formatHintWrap.props.title, 'Select an element on the slide to format it.')
  const formatBtn = findAllNodes(onNoSel, (n) => n.type === 'button' && treeText(n).trim() === 'Format')[0]
  assert.ok(formatBtn, 'ON: Format button must render')
  assert.equal(formatBtn.props.disabled, true, 'Format button disabled when no element selected')
  assert.equal(findAllNodes(formatBtn, (n) => n.type === 'Palette').length, 0, 'ON: Format button must NOT reuse Palette icon')
  assert.equal(findAllNodes(formatBtn, (n) => n.type === 'Paintbrush').length, 1, 'ON: Format button uses distinct Paintbrush icon')

  // ON with an element selected -> enabled, no disabled selection-hint wrapper
  const { tree: onWithSel } = renderCur({ env: { [FLAG]: 'true' }, studioFormatSelection: { isCurrent: () => true } })
  const enabledFormatBtn = findAllNodes(onWithSel, (n) => n.type === 'button' && treeText(n).trim() === 'Format')[0]
  assert.equal(enabledFormatBtn.props.disabled, false, 'ON: Format button enabled when element is selected')
  assert.equal(findAllNodes(onWithSel, (n) => n.props?.['data-studio-format-selection-hint'] === 'true').length, 0, 'no disabled selection hint when an element is selected')

  // Account menu retains Appearance (Light/Dark)
  const profileSrc = readFile(PROFILE_MENU_PATH)
  assert.ok(profileSrc.includes('toggleTheme') && profileSrc.includes('Light Mode') && profileSrc.includes('Dark Mode'), 'account menu keeps app Appearance toggle')

  // CA2-2427 OFF parity across all nonliteral values (both no-selection and with-selection)
  for (const sel of [null, { isCurrent: () => true }]) {
    const baseSerial = serialiseTree(renderBase({ studioFormatSelection: sel }).tree)
    for (const val of NONLITERAL_FLAG_VALUES) {
      const env = val === undefined ? {} : { [FLAG]: val }
      const curSerial = serialiseTree(renderCur({ env, studioFormatSelection: sel }).tree)
      assert.equal(curSerial, baseSerial, `Toolbar OFF (${String(val)}, sel=${Boolean(sel)}) must match 042830cf byte-for-byte`)
    }
  }
})

// ============================================================================
// 6. autoGantt: NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_DISABLED_OPTIONS disables diagram,chart,infographic when ON
// ============================================================================
console.log('6. autoGantt — disabled forced diagram/chart/infographic styles so Auto sends NO forced subtype')

await check('autoGantt: ON extends ADD_SLIDE_V2_DISABLED_OPTIONS with diagram,chart,infographic even when ENABLED_OPTIONS=all; Auto Gantt request carries NO forced subtype; OFF preserves 042830cf', () => {
  const loadAddLib = (env) => createModuleLoader({
    root: repo,
    globals: { process: { env: { ...env } }, console: { log() {}, warn() {}, error() {} } },
    stubs: {},
  }).load(ADD_V2_LIB_PATH)

  const onLib = loadAddLib({
    NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS: 'all',
    [FLAG]: 'true',
  })
  assert.equal(onLib.ADD_SLIDE_V2_OPTIONS.has('diagram'), false, 'ON: diagram must be disabled')
  assert.equal(onLib.ADD_SLIDE_V2_OPTIONS.has('chart'), false, 'ON: chart must be disabled')
  assert.equal(onLib.ADD_SLIDE_V2_OPTIONS.has('infographic'), false, 'ON: infographic must be disabled')
  assert.equal(onLib.ADD_SLIDE_V2_OPTIONS.has('auto'), true, 'ON: Auto remains available')
  assert.equal(onLib.ADD_SLIDE_V2_OPTIONS.has('text'), true, 'ON: Text remains available')
  assert.equal(onLib.ADD_SLIDE_V2_OPTIONS.has('table'), true, 'ON: Table stays enabled when requested')

  const subtypeIds = onLib.availableAddSlideV2Subtypes().map((o) => o.value)
  assert.equal(subtypeIds.includes('diagram'), false)
  assert.equal(subtypeIds.includes('chart'), false)
  assert.equal(subtypeIds.includes('infographic'), false)

  // Auto Gantt request carries NO forced subtype (no diagram_idea_board / idea_board)
  const draft = onLib.initialAddSlideV2Draft()
  assert.deepEqual({ ...draft }, { slideType: 'content', contentSubtype: 'auto', text: '' })
  const withPrompt = onLib.reduceAddSlideV2Draft(draft, { type: 'set_text', value: 'Create a Q3-Q4 Gantt chart roadmap for launch' })
  // Attempting to select disabled 'diagram' must be ignored
  const afterBlockedDiagram = onLib.reduceAddSlideV2Draft(withPrompt, { type: 'set_content_subtype', value: 'diagram' })
  assert.equal(afterBlockedDiagram.contentSubtype, 'auto', 'disabled diagram cannot be selected')

  const req = onLib.buildAddSlideV2Request(afterBlockedDiagram, {
    sessionId: 'sess-gantt',
    presentationId: 'pres-gantt',
    currentSlide: 2,
    slideCount: 4,
    research: { useUploadedDocuments: false, useWebSearch: false, useDeepResearch: false, useKnowledgeGraph: false },
    theme: { mode: 'auto' },
    themeLabel: 'Auto — matches deck',
  })
  assert.ok(req, 'Auto Gantt request builds cleanly')
  assert.equal(req.contentSubtype, 'auto')
  const wireBody = onLib.buildAddSlideV2ComposeBody(req, 1)
  assert.ok(wireBody, 'compose wire body builds cleanly')
  assert.equal('selections' in wireBody, false, 'Auto Gantt wire body must omit selections entirely (no forced diagram_idea_board)')
  assert.equal(JSON.stringify(wireBody).includes('diagram_idea_board'), false, 'zero diagram_idea_board on Auto Gantt wire body')

  // OFF parity across all nonliteral values
  for (const val of NONLITERAL_FLAG_VALUES) {
    const offLib = loadAddLib({
      NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true',
      NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS: 'all',
      ...(val === undefined ? {} : { [FLAG]: val }),
    })
    assert.equal(offLib.ADD_SLIDE_V2_OPTIONS.has('diagram'), true, `OFF (${String(val)}): diagram stays enabled under ENABLED=all`)
    assert.equal(offLib.ADD_SLIDE_V2_OPTIONS.has('chart'), true, `OFF (${String(val)}): chart stays enabled under ENABLED=all`)
    assert.equal(offLib.ADD_SLIDE_V2_OPTIONS.has('infographic'), true, `OFF (${String(val)}): infographic stays enabled under ENABLED=all`)
  }
})

// ============================================================================
// 7. Flag hygiene & studio-063-safe-slide-menu-strip.mjs exact recovery + drift/dup
// ============================================================================
console.log('7. Flag hygiene & studio-063-safe-slide-menu-strip.mjs exact recovery to 042830cf')

await check('strict NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === "true" gate & exact strip recovery with drift/duplication RED', async () => {
  const productFiles = [
    SLIDE_FORMAT_PANEL_PATH,
    PAGE_PATH,
    VIEWER_PATH,
    STRIP_PATH,
    ADD_V2_LIB_PATH,
  ]
  for (const rel of productFiles) {
    const src = readFile(rel)
    assert.ok(
      src.includes("process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'")
      || src.includes('process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === "true"'),
      `${rel} must gate Piece 063 behavior behind strict NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'`,
    )
  }

  const strip063 = await import('./studio-063-safe-slide-menu-strip.mjs')
  assert.equal(typeof strip063.stripSafeSlideMenu063, 'function')
  assert.equal(typeof strip063.stripSafeSlideMenu063Later, 'function')

  for (const rel of [SLIDE_FORMAT_PANEL_PATH, PAGE_PATH, VIEWER_PATH, MENU_LIB_PATH, STRIP_PATH, ADD_V2_LIB_PATH]) {
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = readFile(rel)
    const peeled = strip063.stripSafeSlideMenu063(rel, cur)
    assert.equal(peeled, baseText, `stripSafeSlideMenu063(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => strip063.stripSafeSlideMenu063(rel, peeled), { code: 'ERR_ASSERTION' }, `strict stripSafeSlideMenu063(${rel}) must throw on 2nd pass`)
    assert.equal(strip063.stripSafeSlideMenu063Later(rel, cur), baseText, `stripSafeSlideMenu063Later(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.equal(strip063.stripSafeSlideMenu063Later(rel, baseText), baseText, `stripSafeSlideMenu063Later(${rel}) must be idempotent on base`)
    const sentinel = '\n// unrelated-063-sentinel\n'
    assert.equal(strip063.stripSafeSlideMenu063Later(rel, cur + sentinel), baseText + sentinel, `stripSafeSlideMenu063Later(${rel}) must preserve unrelated edits`)

    const [firstAfter] = strip063.SAFE_SLIDE_MENU_063_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT063*/${firstAfter.slice(mid)}`)
    assert.throws(() => strip063.stripSafeSlideMenu063(rel, drifted), { code: 'ERR_ASSERTION' }, `strict drift on ${rel} must fail`)
    assert.throws(() => strip063.stripSafeSlideMenu063Later(rel, drifted), { code: 'ERR_ASSERTION' }, `later drift on ${rel} must fail`)
    assert.throws(() => strip063.stripSafeSlideMenu063Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `doubled hunk on ${rel} must fail`)
  }
})

releaseNetwork()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
