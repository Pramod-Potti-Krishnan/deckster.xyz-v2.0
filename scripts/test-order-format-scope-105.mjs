// Piece 105 (Studio part only — PARTIAL; Layout clipboard/Cut/paste/arrange-commands guards deferred):
// Offline proof & negative-mutant suite for NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED (exact 'true', default OFF).
// Covers BOTH panels:
//   - components/builder/studio-format-inspector.tsx (StudioFormatInspector)
//   - components/element-format-panel/tabs/arrange-tab.tsx (ArrangeTab + ElementFormatPanel wrapper)
// Across locked, unlocked, and text selections in BOTH switch OFF (UAT settings ON, exact parity vs e4938f6b) and switch ON.
// Zero Chrome/Playwright, zero network/live calls, zero next build, zero edits to shared tests.
// Run via cpu slot: node scripts/test-order-format-scope-105.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

const FLAG = 'NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED'
const BASE_COMMIT = 'e4938f6b7091a06ad99a1bacec2de95a9f21d956'
const INSPECTOR_FILE = 'components/builder/studio-format-inspector.tsx'
const ARRANGE_TAB_FILE = 'components/element-format-panel/tabs/arrange-tab.tsx'
const ELEMENT_PANEL_FILE = 'components/element-format-panel/index.tsx'
const PANEL_INPUT_FILE = 'components/ui/panel/input.tsx'
const PANEL_SELECT_FILE = 'components/ui/panel/select.tsx'
const ELEMENTS_TYPE_FILE = 'types/elements.ts'
const PANEL_TYPES_FILE = 'components/element-format-panel/types.ts'

const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
const git = (...args) => execFileSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 1 << 26 })
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const settle = () => new Promise(resolve => setTimeout(resolve, 0))
const refuse = label => () => {
  throw new Error(`test-order-format-scope-105: forbidden ${label} call`)
}

// Recorded UAT-ON Studio flags relevant to Format/Arrange & surrounding shell (names & booleans only, zero secrets).
const UAT_ON_ENV = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_ARRANGE: 'true',
  NEXT_PUBLIC_STUDIO_TEXTBOX_PADDING_REACHABLE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_GFM_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_SLIDE_REGENERATE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_LAUNCH_WORDING: 'true',
}

const ALL_TEXT_COMMANDS = [
  'applyTextFormatCommand',
  'setTextBoxFont',
  'setTextBoxFontWeight',
  'setTextBoxFontSize',
  'setTextBoxColor',
  'setTextHighlightColor',
  'setTextBoxAlignment',
  'setTextBoxVerticalAlignment',
  'setTextBoxLineHeight',
  'setTextBoxParagraphSpacing',
  'setTextBoxPadding',
  'setTextBoxBorder',
  'setTextBoxBackground',
  'setTextBoxTextTransform',
  'setElementClasses',
]
const UAT_TEXT_COMMANDS = [
  'setTextBoxFont',
  'setTextBoxFontWeight',
  'setTextBoxFontSize',
  'setTextBoxColor',
  'setTextBoxAlignment',
  'setTextBoxVerticalAlignment',
  'setTextBoxLineHeight',
  'setTextBoxParagraphSpacing',
]
const BOX_COMMANDS = ['setTextBoxPadding', 'setTextBoxBorder', 'setTextBoxBackground']
const STUDIO_ARRANGE_COMMANDS = [
  'bringToFront',
  'sendToBack',
  'bringForward',
  'sendBackward',
  'alignElement',
  'resizeElement',
  'positionElement',
  'lockElement',
]
const FULL_ARRANGE_COMMANDS = [
  ...STUDIO_ARRANGE_COMMANDS,
  'rotateElement',
  'flipElement',
  'setElementClasses',
]

const SAMPLE_THEME_TOKENS = [
  { id: '--theme-text-body', label: 'Body text', color: '#1e293b' },
  { id: '--theme-accent-1', label: 'Accent 1', color: '#2563eb' },
  { id: '--theme-primary', label: 'Primary', color: '#0f172a' },
  { id: '--theme-surface', label: 'Surface', color: '#f8fafc' },
]

const HEAD_SRC = {
  [INSPECTOR_FILE]: read(INSPECTOR_FILE),
  [ARRANGE_TAB_FILE]: read(ARRANGE_TAB_FILE),
  [ELEMENT_PANEL_FILE]: read(ELEMENT_PANEL_FILE),
  [PANEL_INPUT_FILE]: read(PANEL_INPUT_FILE),
  [PANEL_SELECT_FILE]: read(PANEL_SELECT_FILE),
  [ELEMENTS_TYPE_FILE]: read(ELEMENTS_TYPE_FILE),
  [PANEL_TYPES_FILE]: read(PANEL_TYPES_FILE),
}
const BASE_SRC = {
  ...HEAD_SRC,
  [INSPECTOR_FILE]: git('show', `${BASE_COMMIT}:${INSPECTOR_FILE}`),
  [ARRANGE_TAB_FILE]: git('show', `${BASE_COMMIT}:${ARRANGE_TAB_FILE}`),
}

function compileTsx(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  })
  const errors = (out.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile error: ${errors[0]?.messageText ?? ''}`)
  return out.outputText
}

function evalModule(source, fileName, env, requireMap) {
  const mod = { exports: {} }
  vm.runInNewContext(compileTsx(source, fileName), {
    module: mod,
    exports: mod.exports,
    process: { env },
    console,
    Error,
    fetch: refuse('fetch'),
    window: { postMessage: refuse('window.postMessage') },
    require: id => {
      if (!(id in requireMap)) throw new Error(`${fileName}: unexpected import ${id}`)
      return requireMap[id]
    },
  })
  return mod.exports
}

const iconProxy = new Proxy(
  {},
  {
    get(_target, prop) {
      if (prop === '__esModule') return true
      return props => jsxRuntime.jsx('span', { 'data-icon': String(prop), className: props?.className })
    },
  }
)

function createPanelUi(env, reactImpl, src = HEAD_SRC) {
  const cn = (...values) => values.filter(Boolean).join(' ')
  const shared = {
    react: reactImpl,
    'react/jsx-runtime': jsxRuntime,
    '@/lib/utils': { cn },
    'lucide-react': iconProxy,
  }
  const { PanelInput } = evalModule(src[PANEL_INPUT_FILE], PANEL_INPUT_FILE, env, shared)
  const { PanelSelect } = evalModule(src[PANEL_SELECT_FILE], PANEL_SELECT_FILE, env, shared)
  const PanelSection = ({ title, children }) =>
    jsxRuntime.jsxs('section', {
      'data-panel-section': title,
      children: [jsxRuntime.jsx('h4', { children: title }), children],
    })
  const ControlRow = ({ label, children }) =>
    jsxRuntime.jsxs('div', {
      'data-control-row': label,
      children: [jsxRuntime.jsx('span', { children: label }), children],
    })
  const Divider = () => jsxRuntime.jsx('hr', { 'data-panel-divider': 'true' })
  const CSSClassesInput = ({ value, onChange, disabled, placeholder }) =>
    jsxRuntime.jsx('input', {
      'data-css-classes': 'true',
      value: (value || []).join(' '),
      disabled,
      placeholder,
      onChange: e => onChange(String(e.target.value).split(/\s+/).filter(Boolean)),
    })
  return { cn, PanelInput, PanelSelect, PanelSection, ControlRow, Divider, CSSClassesInput }
}

function loadArrangeTab(env, src = HEAD_SRC, reactImpl = React) {
  const ui = createPanelUi(env, reactImpl, src)
  const typesMod = evalModule(src[PANEL_TYPES_FILE], PANEL_TYPES_FILE, env, {})
  return evalModule(src[ARRANGE_TAB_FILE], ARRANGE_TAB_FILE, env, {
    react: reactImpl,
    'react/jsx-runtime': jsxRuntime,
    './studio-arrange.css': {},
    'lucide-react': iconProxy,
    '@/lib/utils': { cn: ui.cn },
    '@/components/ui/css-classes-input': { CSSClassesInput: ui.CSSClassesInput },
    '../types': typesMod,
    '@/components/ui/panel': {
      PanelSection: ui.PanelSection,
      ControlRow: ui.ControlRow,
      PanelInput: ui.PanelInput,
      PanelSelect: ui.PanelSelect,
      Divider: ui.Divider,
    },
  })
}

function loadElementFormatPanel(env, src = HEAD_SRC, reactImpl = React) {
  const ui = createPanelUi(env, reactImpl, src)
  const elementsMod = evalModule(src[ELEMENTS_TYPE_FILE], ELEMENTS_TYPE_FILE, env, {})
  const typesMod = evalModule(src[PANEL_TYPES_FILE], PANEL_TYPES_FILE, env, {})
  const arrangeMod = loadArrangeTab(env, src, reactImpl)
  return {
    arrangeMod,
    panelMod: evalModule(src[ELEMENT_PANEL_FILE], ELEMENT_PANEL_FILE, env, {
      react: reactImpl,
      'react/jsx-runtime': jsxRuntime,
      'lucide-react': iconProxy,
      '@/lib/utils': { cn: ui.cn },
      '@/components/builder/studio-panels.css': {},
      '@/components/builder/studio-format-failures.css': {},
      './types': typesMod,
      '@/types/elements': elementsMod,
      './tabs/arrange-tab': arrangeMod,
      './slide-format-panel': { SlideFormatPanel: () => jsxRuntime.jsx('div', { 'data-stub': 'SlideFormatPanel' }) },
    }),
  }
}

function loadInspector(env, src = HEAD_SRC, reactImpl = React) {
  const arrangeMod = loadArrangeTab(env, src, reactImpl)
  return evalModule(src[INSPECTOR_FILE], INSPECTOR_FILE, env, {
    react: reactImpl,
    'react/jsx-runtime': jsxRuntime,
    'lucide-react': iconProxy,
    '@/components/element-format-panel/tabs/arrange-tab': arrangeMod,
    '@/components/builder/studio-panels.css': {},
    '@/components/builder/studio-format-failures.css': {},
  })
}

function loadInspectorWithCustomArrange(env, src, ArrangeTabImpl, reactImpl = React) {
  return evalModule(src[INSPECTOR_FILE], INSPECTOR_FILE, env, {
    react: reactImpl,
    'react/jsx-runtime': jsxRuntime,
    'lucide-react': iconProxy,
    '@/components/element-format-panel/tabs/arrange-tab': { ArrangeTab: ArrangeTabImpl },
    '@/components/builder/studio-panels.css': {},
    '@/components/builder/studio-format-failures.css': {},
  })
}

function mountComponent(loadFn, env, initialProps, src = HEAD_SRC) {
  const instances = new Map()
  let ctx = null
  let effects = []
  const fakeReact = {
    ...React,
    useState(initial) {
      const inst = ctx
      const slot = (inst.slots[inst.cursor] ??= {
        value: typeof initial === 'function' ? initial() : initial,
      })
      inst.cursor++
      return [
        slot.value,
        value => {
          slot.value = typeof value === 'function' ? value(slot.value) : value
        },
      ]
    },
    useRef(initial) {
      const inst = ctx
      const slot = (inst.slots[inst.cursor] ??= { current: initial })
      inst.cursor++
      return slot
    },
    useCallback(callback) {
      ctx.cursor++
      return callback
    },
    useEffect(callback, deps) {
      const inst = ctx
      const slot = (inst.slots[inst.cursor] ??= { deps: null, cleanup: undefined })
      inst.cursor++
      if (!slot.deps || !deps || deps.some((v, i) => v !== slot.deps[i])) {
        effects.push(() => {
          slot.cleanup?.()
          slot.cleanup = callback()
          slot.deps = deps
        })
      }
    },
  }
  const Component = loadFn(env, src, fakeReact)
  function expand(node, pathKey) {
    if (Array.isArray(node)) return node.flatMap((child, idx) => expand(child, `${pathKey}/${child?.key ?? idx}`))
    if (node === null || node === undefined || typeof node === 'boolean') return []
    if (typeof node !== 'object') return [String(node)]
    if (typeof node.type === 'function') {
      const key = `${pathKey}/${node.type.name || 'anon'}#${node.key ?? ''}`
      const inst = instances.get(key) ?? { slots: [], cursor: 0 }
      instances.set(key, inst)
      inst.cursor = 0
      const prev = ctx
      ctx = inst
      const out = node.type(node.props)
      ctx = prev
      return expand(out, key)
    }
    if (typeof node.type === 'symbol') return expand(node.props.children, pathKey)
    return [{ type: node.type, props: node.props, children: expand(node.props.children, pathKey) }]
  }
  const allOf = nodes => nodes.flatMap(n => (typeof n === 'string' ? [] : [n, ...allOf(n.children)]))
  const textOf = n => (typeof n === 'string' ? n : n.children.map(textOf).join(''))
  let props = initialProps
  const api = {
    tree: [],
    render(nextProps = props) {
      props = nextProps
      api.tree = expand(React.createElement(Component, props), 'root')
      let guard = 0
      while (effects.length && guard++ < 30) {
        const batch = effects
        effects = []
        batch.forEach(fn => fn())
      }
      return api.tree
    },
    nodes: () => allOf(api.tree),
    text: textOf,
    panel: label => allOf(api.tree).find(n => n.props?.role === 'tabpanel' && n.props['aria-label'] === label),
    tab: label => allOf(api.tree).find(n => n.props?.role === 'tab' && textOf(n) === label),
    find: pred => allOf(api.tree).find(pred),
    filter: pred => allOf(api.tree).filter(pred),
  }
  return api
}

function makeBaseProps(elementId, overrides = {}) {
  return {
    elementId,
    position: { x: 120, y: 144 },
    size: { width: 480, height: 240 },
    rotation: 0,
    zIndex: 101,
    locked: false,
    flipped: { horizontal: false, vertical: false },
    cssClasses: [],
    ...overrides,
  }
}

function makeTargets() {
  return {
    textUnlocked: {
      selectionOwner: {},
      elementId: 'tb-105-open',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'editable-text',
      formatting: {
        fontFamily: 'Inter',
        fontWeight: '400',
        fontSize: '24px',
        color: '#111827',
        backgroundColor: '#fef08a',
        lineHeight: '1.4',
        padding: '12px',
      },
      textRangeOwner: {},
      box: {
        padding: '12px',
        backgroundColor: '#ffffff',
        borderStyle: 'solid',
        borderWidth: '1px',
        borderColor: '#cbd5e1',
        borderRadius: '6px',
      },
      themeTokens: SAMPLE_THEME_TOKENS,
      supportedCommands: [...ALL_TEXT_COMMANDS, ...FULL_ARRANGE_COMMANDS],
      properties: makeBaseProps('tb-105-open', { locked: false }),
    },
    textUatRealistic: {
      selectionOwner: {},
      elementId: 'tb-105-uat',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'editable-text',
      formatting: {
        fontFamily: 'Inter',
        fontWeight: '500',
        fontSize: '18px',
        color: '#0f172a',
        lineHeight: '1.5',
        padding: '8px',
        backgroundColor: '#ffffff',
      },
      box: { padding: '8px', backgroundColor: '#ffffff', borderColor: '#94a3b8' },
      supportedCommands: [...UAT_TEXT_COMMANDS, ...BOX_COMMANDS, ...STUDIO_ARRANGE_COMMANDS],
      properties: makeBaseProps('tb-105-uat', { locked: false }),
    },
    textLocked: {
      selectionOwner: {},
      elementId: 'tb-105-locked',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'editable-text',
      formatting: { fontFamily: 'Inter', fontSize: '18px', color: '#0f172a', padding: '8px' },
      box: { padding: '8px', backgroundColor: '#ffffff' },
      themeTokens: SAMPLE_THEME_TOKENS,
      supportedCommands: [...UAT_TEXT_COMMANDS, ...BOX_COMMANDS, 'lockElement'],
      properties: makeBaseProps('tb-105-locked', { locked: true }),
    },
    textLockedFullArrange: {
      selectionOwner: {},
      elementId: 'tb-105-locked-classic',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'editable-text',
      formatting: { fontFamily: 'Inter', fontSize: '18px', color: '#0f172a', padding: '8px' },
      box: { padding: '8px', backgroundColor: '#ffffff' },
      supportedCommands: [...UAT_TEXT_COMMANDS, ...BOX_COMMANDS, ...FULL_ARRANGE_COMMANDS],
      properties: makeBaseProps('tb-105-locked-classic', { locked: true }),
    },
    shellUnlocked: {
      selectionOwner: {},
      elementId: 'shell-105-open',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'textbox-shell',
      box: { padding: '10px', backgroundColor: '#f1f5f9', borderColor: '#64748b' },
      themeTokens: SAMPLE_THEME_TOKENS,
      supportedCommands: [...BOX_COMMANDS, ...FULL_ARRANGE_COMMANDS],
      properties: makeBaseProps('shell-105-open', { locked: false }),
    },
    shellLocked: {
      selectionOwner: {},
      elementId: 'shell-105-locked',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'textbox-shell',
      box: { padding: '10px', backgroundColor: '#f1f5f9', borderColor: '#64748b' },
      themeTokens: SAMPLE_THEME_TOKENS,
      supportedCommands: [...BOX_COMMANDS, 'lockElement'],
      properties: makeBaseProps('shell-105-locked', { locked: true }),
    },
    elementUnlocked: {
      selectionOwner: {},
      elementId: 'img-105-open',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'element',
      elementType: 'image',
      supportedCommands: [...FULL_ARRANGE_COMMANDS],
      properties: makeBaseProps('img-105-open', { locked: false }),
    },
    elementLocked: {
      selectionOwner: {},
      elementId: 'img-105-locked',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'element',
      elementType: 'image',
      supportedCommands: ['lockElement'],
      properties: makeBaseProps('img-105-locked', { locked: true }),
    },
    elementShapeNotYet: {
      selectionOwner: {},
      elementId: 'shp-105-open',
      presentationId: 'pres-105',
      slideIndex: 1,
      sessionId: 'sess-105',
      kind: 'element',
      elementType: 'shape',
      supportedCommands: [],
      properties: null,
    },
  }
}

function ssrInspector(env, target, src = HEAD_SRC, extra = {}) {
  const { StudioFormatInspector } = loadInspector(env, src, React)
  return renderToStaticMarkup(
    React.createElement(StudioFormatInspector, {
      isOpen: true,
      target,
      busy: false,
      onClose() {},
      onSendCommand: async () => ({ success: true }),
      ...extra,
    })
  )
}

function ssrArrangeTab(env, properties, src = HEAD_SRC, extra = {}) {
  const { ArrangeTab } = loadArrangeTab(env, src, React)
  return renderToStaticMarkup(
    React.createElement(ArrangeTab, {
      properties,
      elementId: properties?.elementId ?? 'el-105',
      isApplying: false,
      onSendCommand: async () => ({ success: true }),
      ...extra,
    })
  )
}

async function runSuite(src, { checkBaseParity = true } = {}) {
  let checks = 0
  const ok = (fn, ...args) => {
    checks++
    return fn(...args)
  }

  // ------------------------------------------------------------------
  // 1. Strict flag parsing (exact 'true' ONLY, default OFF)
  // ------------------------------------------------------------------
  for (const val of [undefined, '', 'false', 'TRUE', 'True', '1', ' true', 'true ', 'yes', 'on']) {
    const env = val === undefined ? { ...UAT_ON_ENV } : { ...UAT_ON_ENV, [FLAG]: val }
    const insMod = loadInspector(env, src, React)
    const arrMod = loadArrangeTab(env, src, React)
    ok(assert.equal, insMod.STUDIO_SIMPLE_FORMAT, false, `inspector flag ${JSON.stringify(val)} must stay OFF`)
    ok(assert.equal, arrMod.STUDIO_SIMPLE_FORMAT, false, `arrange-tab flag ${JSON.stringify(val)} must stay OFF`)
  }
  {
    const onEnv = { ...UAT_ON_ENV, [FLAG]: 'true' }
    ok(assert.equal, loadInspector(onEnv, src, React).STUDIO_SIMPLE_FORMAT, true)
    ok(assert.equal, loadArrangeTab(onEnv, src, React).STUDIO_SIMPLE_FORMAT, true)
  }

  // ------------------------------------------------------------------
  // 2. CA2-2427 OFF parity vs exact base e4938f6b (all UAT switches ON + sub-combos)
  // ------------------------------------------------------------------
  if (checkBaseParity) {
    const targets = makeTargets()
    const envMatrix = [
      { name: 'UAT-ON + new switch unset', env: { ...UAT_ON_ENV } },
      { name: 'UAT-ON + new switch false', env: { ...UAT_ON_ENV, [FLAG]: 'false' } },
      { name: 'UAT-ON + new switch empty', env: { ...UAT_ON_ENV, [FLAG]: '' } },
      { name: 'UAT-ON + new switch TRUE (non-exact)', env: { ...UAT_ON_ENV, [FLAG]: 'TRUE' } },
      {
        name: 'STUDIO_ARRANGE OFF + other UAT ON',
        env: { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_ARRANGE: 'false' },
      },
      {
        name: 'PADDING_REACHABLE OFF + NARROW_UX OFF + V4_SHELL OFF',
        env: {},
      },
    ]

    for (const { name, env } of envMatrix) {
      for (const [tName, tgt] of Object.entries(targets)) {
        const baseHtml = ssrInspector(env, tgt, BASE_SRC)
        const headHtml = ssrInspector(env, tgt, src)
        ok(assert.equal, headHtml, baseHtml, `CA2-2427 inspector OFF parity (${name}, ${tName})`)
      }
      ok(assert.equal, ssrInspector(env, null, src), ssrInspector(env, null, BASE_SRC), `CA2-2427 null target (${name})`)
      ok(
        assert.equal,
        ssrInspector(env, targets.textUnlocked, src, { busy: true }),
        ssrInspector(env, targets.textUnlocked, BASE_SRC, { busy: true }),
        `CA2-2427 busy (${name})`
      )
      ok(
        assert.equal,
        ssrInspector(env, targets.textUnlocked, src, { isOpen: false }),
        ssrInspector(env, targets.textUnlocked, BASE_SRC, { isOpen: false }),
        `CA2-2427 closed (${name})`
      )

      for (const locked of [false, true]) {
        const p = makeBaseProps(`classic-${locked ? 'locked' : 'unlocked'}`, { locked })
        ok(
          assert.equal,
          ssrArrangeTab(env, p, src),
          ssrArrangeTab(env, p, BASE_SRC),
          `CA2-2427 ArrangeTab OFF parity (${name}, locked=${locked})`
        )
      }
    }

    // Interactive OFF parity: Classic ArrangeTab can still Lock & Unlock identically to base when switch OFF.
    for (const srcPair of [
      ['base', BASE_SRC],
      ['head', src],
    ]) {
      const [label, s] = srcPair
      const calls = []
      const props = {
        properties: makeBaseProps('classic-off-toggle', { locked: false }),
        elementId: 'classic-off-toggle',
        isApplying: false,
        onSendCommand: async (action, params) => {
          calls.push({ action, params: plain(params) })
          return { success: true }
        },
      }
      const mounted = mountComponent((env, source, r) => loadArrangeTab(env, source, r).ArrangeTab, UAT_ON_ENV, props, s)
      mounted.render()
      ok(assert.equal, calls.length, 0, `${label} ArrangeTab OFF: zero unsolicited edits on open`)
      const lockBtn = mounted.find(n => n.type === 'button' && n.props['aria-label'] === 'Lock element')
      ok(assert.ok, lockBtn, `${label} ArrangeTab OFF renders Lock element button`)
      await lockBtn.props.onClick()
      mounted.render()
      const unlockBtn = mounted.find(n => n.type === 'button' && n.props['aria-label'] === 'Lock element')
      await unlockBtn.props.onClick()
      ok(
        assert.deepEqual,
        calls,
        [
          { action: 'lockElement', params: { elementId: 'classic-off-toggle', locked: true } },
          { action: 'lockElement', params: { elementId: 'classic-off-toggle', locked: false } },
        ],
        `${label} ArrangeTab OFF lock/unlock sequence matches base`
      )
    }

    // Interactive OFF parity: Inspector with textRangeOwner & themeTokens still exposes range controls & ThemeColors.
    {
      const targetsOff = makeTargets()
      const offHtml = ssrInspector(UAT_ON_ENV, targetsOff.textUnlocked, src)
      ok(assert.ok, offHtml.includes('>Theme colors</h3>'), 'OFF retains ThemeColors on editable-text')
      ok(assert.ok, offHtml.includes('aria-label="Highlight"'), 'OFF retains Highlight input')
      ok(assert.ok, offHtml.includes('>Bold</button>'), 'OFF retains Bold button')
      ok(assert.ok, offHtml.includes('aria-label="Lock unavailable"'), 'OFF retains Lock unavailable button')
      ok(assert.ok, offHtml.includes('Not available yet: a locked element cannot be selected again to unlock it.'), 'OFF retains Lock note')
      ok(assert.equal, offHtml.includes('floating text toolbar'), false, 'OFF does not show floating-toolbar replacement hint')
      const shellOffHtml = ssrInspector(UAT_ON_ENV, targetsOff.shellUnlocked, src)
      ok(assert.ok, shellOffHtml.includes('>Theme colors</h3>'), 'OFF retains ThemeColors on textbox-shell')
    }
  }

  // ------------------------------------------------------------------
  // 3. Switch ON: StudioFormatInspector across text, shell, unlocked, locked
  // ------------------------------------------------------------------
  const onEnvVariants = [
    { name: 'UAT-ON + SIMPLE_FORMAT ON', env: { ...UAT_ON_ENV, [FLAG]: 'true' } },
    {
      name: 'PADDING_REACHABLE OFF + SIMPLE_FORMAT ON',
      env: { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_TEXTBOX_PADDING_REACHABLE_ENABLED: 'false', [FLAG]: 'true' },
    },
    {
      name: 'NARROW_UX OFF + SIMPLE_FORMAT ON',
      env: { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_FORMAT_NARROW_UX_ENABLED: 'false', [FLAG]: 'true' },
    },
    {
      name: 'STUDIO_ARRANGE OFF + SIMPLE_FORMAT ON',
      env: { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_ARRANGE: 'false', [FLAG]: 'true' },
    },
  ]

  for (const { name, env } of onEnvVariants) {
    const targets = makeTargets()

    // 3a. Editable text (even with textRangeOwner + themeTokens populated)
    for (const tgt of [targets.textUnlocked, targets.textUatRealistic]) {
      const html = ssrInspector(env, tgt, src)
      // Omit ThemeColors (placement 1)
      ok(assert.equal, html.includes('Theme colors'), false, `${name}: editable-text omits ThemeColors heading`)
      ok(assert.equal, html.includes('Reset to theme'), false, `${name}: editable-text omits Reset to theme`)
      ok(assert.equal, html.includes('Theme text color'), false, `${name}: editable-text omits Theme text color`)
      ok(assert.equal, html.includes('Theme highlight'), false, `${name}: editable-text omits Theme highlight`)
      ok(assert.equal, html.includes('Theme border color'), false, `${name}: editable-text omits Theme border color`)
      ok(assert.equal, html.includes('Theme box fill'), false, `${name}: editable-text omits Theme box fill`)
      // Omit range-only commands including Highlight
      for (const rangeLabel of ['>Bold</button>', '>Italic</button>', '>Underline</button>', '>Strike</button>', '>Bullets</button>', '>Numbered</button>']) {
        ok(assert.equal, html.includes(rangeLabel), false, `${name}: editable-text omits ${rangeLabel}`)
      }
      ok(assert.equal, html.includes('aria-label="Highlight"'), false, `${name}: editable-text omits Highlight input`)
      ok(assert.equal, html.includes('>Highlight</span>'), false, `${name}: editable-text omits Highlight label`)
      // Point clearly to the floating text toolbar
      ok(assert.ok, html.includes('data-studio-simple-format-hint="floating-toolbar"'), `${name}: floating toolbar hint marker present`)
      ok(assert.match, html, /floating text toolbar/i, `${name}: points to floating text toolbar`)
      // Omit unavailable Lock control and note (and Classic Lock when STUDIO_ARRANGE is OFF)
      ok(assert.equal, html.includes('aria-label="Lock unavailable"'), false, `${name}: omits unavailable Lock button`)
      ok(assert.equal, html.includes('Not available yet: a locked element cannot be selected again to unlock it.'), false, `${name}: omits Lock note`)
      ok(assert.equal, html.includes('>Lock</h3>'), false, `${name}: omits StudioArrange Lock heading`)
      ok(assert.equal, html.includes('Click to Lock'), false, `${name}: omits Classic Click to Lock`)
      ok(assert.equal, html.includes('aria-label="Lock element"'), false, `${name}: omits Classic Lock element button`)
      // Retain direct colour inputs, positioning, alignment
      ok(assert.ok, html.includes('aria-label="Text color"'), `${name}: retains direct Text color input`)
      ok(assert.ok, html.includes('aria-label="Box fill"'), `${name}: retains direct Box fill input`)
      ok(assert.ok, html.includes('aria-label="Box border color"'), `${name}: retains direct Box border color input`)
      ok(assert.ok, html.includes('aria-label="Align text center"'), `${name}: retains text horizontal alignment`)
      ok(assert.ok, html.includes('aria-label="Align text vertically middle"'), `${name}: retains text vertical alignment`)
      if (env.NEXT_PUBLIC_STUDIO_ARRANGE === 'true') {
        ok(assert.ok, html.includes('aria-label="Horizontal position in slide pixels"'), `${name}: retains X positioning`)
        ok(assert.ok, html.includes('aria-label="Vertical position in slide pixels"'), `${name}: retains Y positioning`)
        ok(assert.ok, html.includes('aria-label="Align to slide center"'), `${name}: retains slide alignment`)
      } else {
        ok(assert.ok, html.includes('aria-label="Horizontal position in points"'), `${name}: retains Classic X positioning`)
        ok(assert.ok, html.includes('aria-label="Horizontal alignment"'), `${name}: retains Classic alignment`)
      }
    }

    // 3b. Textbox-shell (placement 2 of ThemeColors!)
    {
      const html = ssrInspector(env, targets.shellUnlocked, src)
      ok(assert.equal, html.includes('Theme colors'), false, `${name}: textbox-shell omits ThemeColors (placement 2)`)
      ok(assert.equal, html.includes('Reset to theme'), false, `${name}: textbox-shell omits Reset to theme`)
      ok(assert.equal, html.includes('Theme border color'), false, `${name}: textbox-shell omits Theme border color`)
      ok(assert.equal, html.includes('Theme box fill'), false, `${name}: textbox-shell omits Theme box fill`)
      ok(assert.equal, html.includes('aria-label="Lock unavailable"'), false, `${name}: textbox-shell omits Lock button`)
      ok(assert.equal, html.includes('Not available yet: a locked element cannot be selected again to unlock it.'), false, `${name}: textbox-shell omits Lock note`)
      ok(assert.equal, html.includes('Click to Lock'), false, `${name}: textbox-shell omits Classic Lock`)
      ok(assert.ok, html.includes('aria-label="Box fill"'), `${name}: textbox-shell retains direct Box fill`)
      ok(assert.ok, html.includes('aria-label="Box border color"'), `${name}: textbox-shell retains direct Box border color`)
    }

    // 3c. Unlocked element (image) and shape (notYet)
    for (const tgt of [targets.elementUnlocked, targets.elementShapeNotYet]) {
      const html = ssrInspector(env, tgt, src)
      ok(assert.equal, html.includes('aria-label="Lock unavailable"'), false, `${name}: ${tgt.elementType} omits Lock button`)
      ok(assert.equal, html.includes('Not available yet: a locked element cannot be selected again to unlock it.'), false, `${name}: ${tgt.elementType} omits Lock note`)
      ok(assert.equal, html.includes('>Lock</h3>'), false, `${name}: ${tgt.elementType} omits Lock heading`)
      ok(assert.equal, html.includes('Click to Lock'), false, `${name}: ${tgt.elementType} omits Classic Lock`)
    }

    // 3d. Locked items keep Unlock!
    const lockedTargets =
      env.NEXT_PUBLIC_STUDIO_ARRANGE === 'true'
        ? [targets.textLocked, targets.shellLocked, targets.elementLocked]
        : [targets.textLockedFullArrange]
    for (const tgt of lockedTargets) {
      const html = ssrInspector(env, tgt, src)
      ok(assert.ok, html.includes('Unlock'), `${name}: locked ${tgt.elementId} retains Unlock`)
      ok(assert.equal, html.includes('Theme colors'), false, `${name}: locked ${tgt.elementId} omits ThemeColors`)
      ok(assert.equal, html.includes('Click to Lock'), false, `${name}: locked ${tgt.elementId} never shows Click to Lock`)
    }
  }

  // ------------------------------------------------------------------
  // 4. Switch ON interactive command proof: StudioFormatInspector
  //    - Zero unsolicited edits on opening or tab switching
  //    - Direct color inputs, positioning, alignment emit exact commands
  //    - Zero lock:true commands; exactly ONE lock:false command on Unlock
  //    - Range-only & lock:true refused at send() guard too
  // ------------------------------------------------------------------
  {
    const onEnv = { ...UAT_ON_ENV, [FLAG]: 'true' }
    const targets = makeTargets()
    const calls = []
    const sendSpy = async (action, params) => {
      calls.push({ action, params: plain(params) })
      return { success: true }
    }

    // 4a. Unlocked editable-text
    const app = mountComponent(
      (env, source, r) => loadInspector(env, source, r).StudioFormatInspector,
      onEnv,
      { isOpen: true, target: targets.textUnlocked, busy: false, onClose() {}, onSendCommand: sendSpy },
      src
    )
    app.render()
    ok(assert.equal, calls.length, 0, 'Inspector ON: zero unsolicited edits on open (editable-text)')

    // Switch through all tabs without editing -> zero unsolicited edits
    app.tab('Appearance').props.onClick()
    app.render()
    app.tab('Box').props.onClick()
    app.render()
    app.tab('Arrange').props.onClick()
    app.render()
    ok(assert.equal, calls.length, 0, 'Inspector ON: zero unsolicited edits on tab switching')

    // Appearance: direct Text color & alignment
    app.tab('Appearance').props.onClick()
    app.render()
    const colorInput = app.find(n => n.type === 'input' && n.props['aria-label'] === 'Text color')
    ok(assert.ok, colorInput && !colorInput.props.disabled, 'Inspector ON: direct Text color enabled')
    colorInput.props.onChange({ target: { value: '#2563eb' } })
    app.render()
    await app.find(n => n.type === 'input' && n.props['aria-label'] === 'Text color').props.onBlur()
    await settle()

    const alignCenter = app.find(n => n.type === 'button' && n.props['aria-label'] === 'Align text center')
    ok(assert.ok, alignCenter && !alignCenter.props.disabled, 'Inspector ON: text alignment enabled')
    await alignCenter.props.onClick()
    await settle()

    // Box: direct Box fill & Box border color
    app.tab('Box').props.onClick()
    app.render()
    const fillInput = app.find(n => n.type === 'input' && n.props['aria-label'] === 'Box fill')
    ok(assert.ok, fillInput && !fillInput.props.disabled, 'Inspector ON: direct Box fill enabled')
    fillInput.props.onChange({ target: { value: '#f8fafc' } })
    app.render()
    await app.find(n => n.type === 'input' && n.props['aria-label'] === 'Box fill').props.onBlur()
    await settle()

    const borderColorInput = app.find(n => n.type === 'input' && n.props['aria-label'] === 'Box border color')
    ok(assert.ok, borderColorInput && !borderColorInput.props.disabled, 'Inspector ON: direct Box border color enabled')
    borderColorInput.props.onChange({ target: { value: '#0f172a' } })
    app.render()
    await app.find(n => n.type === 'input' && n.props['aria-label'] === 'Box border color').props.onBlur()
    await settle()

    // Arrange: positioning + slide alignment, and NO Lock control
    app.tab('Arrange').props.onClick()
    app.render()
    const lockButtons = app.filter(n => n.type === 'button' && /lock/i.test(app.text(n) + ' ' + (n.props['aria-label'] ?? '')))
    ok(assert.equal, lockButtons.length, 0, 'Inspector ON unlocked: zero Lock/Unlock buttons rendered')

    const posX = app.find(n => n.type === 'input' && n.props['aria-label'] === 'Horizontal position in slide pixels')
    ok(assert.ok, posX && !posX.props.disabled, 'Inspector ON: X position enabled')
    posX.props.onChange({ target: { value: '180' } })
    app.render()
    await app.find(n => n.type === 'input' && n.props['aria-label'] === 'Horizontal position in slide pixels').props.onBlur()
    await settle()

    const slideCenter = app.find(n => n.type === 'button' && n.props['aria-label'] === 'Align to slide center')
    ok(assert.ok, slideCenter && !slideCenter.props.disabled, 'Inspector ON: Align to slide center enabled')
    await slideCenter.props.onClick()
    await settle()

    ok(
      assert.deepEqual,
      calls,
      [
        { action: 'setTextBoxColor', params: { elementId: 'tb-105-open', color: '#2563eb', themeBinding: null } },
        { action: 'setTextBoxAlignment', params: { elementId: 'tb-105-open', alignment: 'center' } },
        { action: 'setTextBoxBackground', params: { elementId: 'tb-105-open', backgroundColor: '#f8fafc' } },
        { action: 'setTextBoxBorder', params: { elementId: 'tb-105-open', borderColor: '#0f172a' } },
        { action: 'positionElement', params: { elementId: 'tb-105-open', x: 180, y: 144 } },
        { action: 'alignElement', params: { elementId: 'tb-105-open', horizontal: 'center' } },
      ],
      'Inspector ON: exact retained commands emitted'
    )
    ok(
      assert.equal,
      calls.some(c => c.action === 'lockElement' && c.params.locked === true),
      false,
      'Inspector ON: zero lock:true commands'
    )

    // 4b. Locked selections in StudioFormatInspector (editable-text, textbox-shell, element)
    for (const lockedTarget of [targets.textLocked, targets.shellLocked, targets.elementLocked]) {
      const lockedCalls = []
      const lockedApp = mountComponent(
        (env, source, r) => loadInspector(env, source, r).StudioFormatInspector,
        onEnv,
        {
          isOpen: true,
          target: lockedTarget,
          busy: false,
          onClose() {},
          onSendCommand: async (action, params) => {
            lockedCalls.push({ action, params: plain(params) })
            return { success: true }
          },
        },
        src
      )
      lockedApp.render()
      ok(assert.equal, lockedCalls.length, 0, `Inspector ON locked (${lockedTarget.elementId}): zero unsolicited edits on open`)
      const arrangeTabBtn = lockedApp.tab('Arrange')
      if (arrangeTabBtn) {
        arrangeTabBtn.props.onClick()
        lockedApp.render()
      }
      ok(assert.equal, lockedCalls.length, 0, `Inspector ON locked (${lockedTarget.elementId}): zero unsolicited edits on Arrange tab`)
      const unlockBtn = lockedApp.find(n => n.type === 'button' && lockedApp.text(n).trim() === 'Unlock')
      ok(assert.ok, unlockBtn && !unlockBtn.props.disabled, `Inspector ON locked (${lockedTarget.elementId}): Unlock button enabled`)
      await unlockBtn.props.onClick()
      await settle()
      ok(
        assert.deepEqual,
        lockedCalls,
        [{ action: 'lockElement', params: { elementId: lockedTarget.elementId, locked: false } }],
        `Inspector ON locked (${lockedTarget.elementId}): exactly ONE lock:false command emitted on Unlock`
      )
      ok(
        assert.equal,
        lockedCalls.filter(c => c.action === 'lockElement' && c.params.locked === true).length,
        0,
        `Inspector ON locked (${lockedTarget.elementId}): zero lock:true commands`
      )
    }

    // 4c. Defense-in-depth: StudioFormatInspector fallback ArrangeTab path (STUDIO_ARRANGE=false, SIMPLE_FORMAT=true)
    {
      const fallbackEnv = { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_ARRANGE: 'false', [FLAG]: 'true' }
      const fbCalls = []
      const fbApp = mountComponent(
        (env, source, r) => loadInspector(env, source, r).StudioFormatInspector,
        fallbackEnv,
        {
          isOpen: true,
          target: targets.textLockedFullArrange,
          busy: false,
          onClose() {},
          onSendCommand: async (action, params) => {
            fbCalls.push({ action, params: plain(params) })
            return { success: true }
          },
        },
        src
      )
      fbApp.render()
      fbApp.tab('Arrange').props.onClick()
      fbApp.render()
      ok(assert.equal, fbCalls.length, 0, 'Inspector fallback ArrangeTab ON locked: zero unsolicited edits')
      const unlockBtn = fbApp.find(n => n.type === 'button' && fbApp.text(n).trim() === 'Unlock')
      ok(assert.ok, unlockBtn && !unlockBtn.props.disabled, 'Inspector fallback ArrangeTab ON locked: Unlock enabled')
      await unlockBtn.props.onClick()
      await settle()
      fbApp.render()
      ok(
        assert.deepEqual,
        fbCalls,
        [{ action: 'lockElement', params: { elementId: 'tb-105-locked-classic', locked: false } }],
        'Inspector fallback ArrangeTab ON: exactly ONE lock:false command on Unlock'
      )
      // After Unlock, no Lock/Unlock button remains
      const afterBtns = fbApp.filter(n => n.type === 'button' && /lock/i.test(fbApp.text(n) + ' ' + (n.props['aria-label'] ?? '')))
      ok(assert.equal, afterBtns.length, 0, 'Inspector fallback ArrangeTab ON: after Unlock, Lock button never appears')
    }
    // 4d. Defense-in-depth: StudioFormatInspector.send() refuses lock:true and range-only commands when ON
    {
      const guardEnv = { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_ARRANGE: 'false', [FLAG]: 'true' }
      let capturedSend = null
      const guardCalls = []
      const probeApp = mountComponent(
        (env, source, r) => loadInspectorWithCustomArrange(env, source, props => {
          capturedSend = props.onSendCommand
          return jsxRuntime.jsx('div', { 'data-probe': 'send-capture' })
        }, r).StudioFormatInspector,
        guardEnv,
        {
          isOpen: true,
          target: targets.textUnlocked,
          busy: false,
          onClose() {},
          onSendCommand: async (action, params) => {
            guardCalls.push({ action, params: plain(params) })
            return { success: true }
          },
        },
        src
      )
      probeApp.render()
      ok(assert.equal, typeof capturedSend, 'function', 'Inspector send() captured for guard probe')
      const rLockTrue = await capturedSend('lockElement', { elementId: 'tb-105-open', locked: true })
      const rLockUndef = await capturedSend('lockElement', { elementId: 'tb-105-open' })
      const rBold = await capturedSend('applyTextFormatCommand', { elementId: 'tb-105-open', command: 'bold' })
      const rHighlight = await capturedSend('setTextHighlightColor', { elementId: 'tb-105-open', color: '#fef08a', themeBinding: null })
      ok(assert.equal, rLockTrue.success, false, 'Inspector send() ON refuses lockElement { locked: true }')
      ok(assert.equal, rLockUndef.success, false, 'Inspector send() ON refuses lockElement without locked:false')
      ok(assert.equal, rBold.success, false, 'Inspector send() ON refuses applyTextFormatCommand')
      ok(assert.equal, rHighlight.success, false, 'Inspector send() ON refuses setTextHighlightColor')
      ok(assert.equal, guardCalls.length, 0, 'Inspector send() ON forwarded ZERO refused commands')

      const rUnlock = await capturedSend('lockElement', { elementId: 'tb-105-open', locked: false })
      ok(assert.equal, rUnlock.success, true, 'Inspector send() ON still allows lockElement { locked: false }')
      ok(
        assert.deepEqual,
        guardCalls,
        [{ action: 'lockElement', params: { elementId: 'tb-105-open', locked: false } }],
        'Inspector send() ON forwarded exactly ONE lock:false command'
      )
    }
  }

  // ------------------------------------------------------------------
  // 5. Switch ON: ArrangeTab (standalone AND inside ElementFormatPanel)
  //    - Unlocked item: NO Lock section, NO lock:true command ever
  //    - Locked item: Unlock allowed, emits EXACTLY ONE lock:false command,
  //      then Lock section disappears and stale handler refuses lock:true
  //    - Zero unsolicited edits on opening
  // ------------------------------------------------------------------
  for (const v4Shell of ['true', 'false']) {
    const onEnv = { ...UAT_ON_ENV, NEXT_PUBLIC_STUDIO_V4_SHELL: v4Shell, [FLAG]: 'true' }

    // 5a. Unlocked item in ArrangeTab
    {
      const calls = []
      const unlockedProps = {
        properties: makeBaseProps('arr-105-open', { locked: false }),
        elementId: 'arr-105-open',
        isApplying: false,
        onSendCommand: async (action, params) => {
          calls.push({ action, params: plain(params) })
          return { success: true }
        },
      }
      const html = ssrArrangeTab(onEnv, unlockedProps.properties, src)
      ok(assert.equal, html.includes('data-panel-section="Lock"'), false, `ArrangeTab ON (v4=${v4Shell}) unlocked omits Lock section`)
      ok(assert.equal, html.includes('Click to Lock'), false, `ArrangeTab ON (v4=${v4Shell}) unlocked omits Click to Lock`)
      ok(assert.equal, html.includes('Lock element'), false, `ArrangeTab ON (v4=${v4Shell}) unlocked omits Lock element`)
      ok(assert.ok, html.includes('data-panel-section="Position"'), `ArrangeTab ON (v4=${v4Shell}) unlocked retains Position`)
      ok(assert.ok, html.includes('data-panel-section="Align"'), `ArrangeTab ON (v4=${v4Shell}) unlocked retains Align`)
      ok(assert.ok, html.includes('data-panel-section="Order"'), `ArrangeTab ON (v4=${v4Shell}) unlocked retains Order`)

      const mounted = mountComponent(
        (env, source, r) => loadArrangeTab(env, source, r).ArrangeTab,
        onEnv,
        unlockedProps,
        src
      )
      mounted.render()
      ok(assert.equal, calls.length, 0, `ArrangeTab ON (v4=${v4Shell}) unlocked: zero unsolicited edits on open`)
      const lockBtns = mounted.filter(
        n => n.type === 'button' && /lock/i.test(mounted.text(n) + ' ' + (n.props['aria-label'] ?? ''))
      )
      ok(assert.equal, lockBtns.length, 0, `ArrangeTab ON (v4=${v4Shell}) unlocked: zero Lock buttons`)

      // Retained controls still work (e.g. Bring to Front & Align)
      const frontBtn = mounted.find(n => n.type === 'button' && n.props.title === 'Bring to Front')
      ok(assert.ok, frontBtn && !frontBtn.props.disabled, `ArrangeTab ON (v4=${v4Shell}) unlocked: Bring to Front enabled`)
      await frontBtn.props.onClick()
      const hSelect = mounted.find(n => n.type === 'select' && mounted.filter(() => true).length > 0)
      ok(assert.ok, hSelect && !hSelect.props.disabled, `ArrangeTab ON (v4=${v4Shell}) unlocked: Align select enabled`)
      await hSelect.props.onChange({ target: { value: 'center' } })
      ok(
        assert.deepEqual,
        calls,
        [
          { action: 'bringToFront', params: { elementId: 'arr-105-open' } },
          { action: 'alignElement', params: { elementId: 'arr-105-open', horizontal: 'center' } },
        ],
        `ArrangeTab ON (v4=${v4Shell}) unlocked: retained Order/Align work`
      )
      ok(
        assert.equal,
        calls.some(c => c.action === 'lockElement'),
        false,
        `ArrangeTab ON (v4=${v4Shell}) unlocked: zero lockElement commands`
      )
    }

    // 5b. Already-locked item in ArrangeTab + ElementFormatPanel
    {
      const calls = []
      const lockedProps = {
        properties: makeBaseProps('arr-105-locked', { locked: true }),
        elementId: 'arr-105-locked',
        isApplying: false,
        onSendCommand: async (action, params) => {
          calls.push({ action, params: plain(params) })
          return { success: true }
        },
      }
      const html = ssrArrangeTab(onEnv, lockedProps.properties, src)
      ok(assert.ok, html.includes('data-panel-section="Lock"'), `ArrangeTab ON (v4=${v4Shell}) locked shows Lock section for Unlock`)
      ok(assert.ok, html.includes('>Unlock</span>'), `ArrangeTab ON (v4=${v4Shell}) locked shows Unlock label`)
      ok(assert.equal, html.includes('Click to Lock'), false, `ArrangeTab ON (v4=${v4Shell}) locked never shows Click to Lock`)
      ok(assert.equal, html.includes('>Locked</span>'), false, `ArrangeTab ON (v4=${v4Shell}) locked uses Unlock wording`)

      const mounted = mountComponent(
        (env, source, r) => loadArrangeTab(env, source, r).ArrangeTab,
        onEnv,
        lockedProps,
        src
      )
      mounted.render()
      ok(assert.equal, calls.length, 0, `ArrangeTab ON (v4=${v4Shell}) locked: zero unsolicited edits on open`)

      // While locked, positioning/order inputs are disabled, but Unlock is enabled
      const frontBtn = mounted.find(n => n.type === 'button' && n.props.title === 'Bring to Front')
      ok(assert.equal, frontBtn.props.disabled, true, `ArrangeTab ON (v4=${v4Shell}) locked: Order disabled while locked`)

      const unlockBtn = mounted.find(n => n.type === 'button' && mounted.text(n).trim() === 'Unlock')
      ok(assert.ok, unlockBtn && !unlockBtn.props.disabled, `ArrangeTab ON (v4=${v4Shell}) locked: Unlock button enabled`)
      if (v4Shell === 'true') {
        ok(assert.equal, unlockBtn.props['aria-label'], 'Unlock element', 'ArrangeTab ON v4: Unlock aria-label')
      }
      await unlockBtn.props.onClick()
      mounted.render()

      ok(
        assert.deepEqual,
        calls,
        [{ action: 'lockElement', params: { elementId: 'arr-105-locked', locked: false } }],
        `ArrangeTab ON (v4=${v4Shell}) locked: exactly ONE lock:false command on Unlock`
      )
      // Once unlocked, Lock section disappears — no re-lock control exists!
      const postLockBtns = mounted.filter(
        n => n.type === 'button' && /lock/i.test(mounted.text(n) + ' ' + (n.props['aria-label'] ?? ''))
      )
      ok(assert.equal, postLockBtns.length, 0, `ArrangeTab ON (v4=${v4Shell}): after Unlock, no Lock/Unlock button remains`)
      // Order/Position controls are now enabled
      const unlockedFrontBtn = mounted.find(n => n.type === 'button' && n.props.title === 'Bring to Front')
      ok(assert.equal, unlockedFrontBtn.props.disabled, false, `ArrangeTab ON (v4=${v4Shell}): controls unlock after Unlock`)
      ok(
        assert.equal,
        calls.filter(c => c.action === 'lockElement' && c.params.locked === true).length,
        0,
        `ArrangeTab ON (v4=${v4Shell}): zero lock:true commands`
      )
    }

    // 5c. ElementFormatPanel wrapper with locked vs unlocked element
    {
      const panelCalls = []
      const mountedPanel = mountComponent(
        (env, source, r) => loadElementFormatPanel(env, source, r).panelMod.ElementFormatPanel,
        onEnv,
        {
          isOpen: true,
          onClose() {},
          elementId: 'hero-105-locked',
          elementType: 'hero',
          properties: { ...makeBaseProps('hero-105-locked', { locked: true }), type: 'hero', heroType: 'title' },
          presentationId: 'pres-105',
          slideIndex: 0,
          onSendCommand: async (action, params) => {
            panelCalls.push({ action, params: plain(params) })
            return { success: true }
          },
        },
        src
      )
      mountedPanel.render()
      ok(assert.equal, panelCalls.length, 0, `ElementFormatPanel ON (v4=${v4Shell}) locked: zero unsolicited edits on open`)
      const unlockBtn = mountedPanel.find(n => n.type === 'button' && mountedPanel.text(n).trim() === 'Unlock')
      ok(assert.ok, unlockBtn && !unlockBtn.props.disabled, `ElementFormatPanel ON (v4=${v4Shell}) locked: Unlock enabled`)
      await unlockBtn.props.onClick()
      await settle()
      mountedPanel.render()
      ok(
        assert.deepEqual,
        panelCalls,
        [{ action: 'lockElement', params: { elementId: 'hero-105-locked', locked: false } }],
        `ElementFormatPanel ON (v4=${v4Shell}) locked: ONE lock:false emitted on Unlock`
      )
      const afterBtns = mountedPanel.filter(
        n => n.type === 'button' && /lock/i.test(mountedPanel.text(n) + ' ' + (n.props['aria-label'] ?? ''))
      )
      ok(assert.equal, afterBtns.length, 0, `ElementFormatPanel ON (v4=${v4Shell}): Lock section gone after Unlock`)
    }
  }

  return checks
}

// ============================================================
// Run full suite against HEAD
// ============================================================
const headChecks = await runSuite(HEAD_SRC, { checkBaseParity: true })

// ============================================================
// Negative Mutant Checks (every mutant MUST fail the suite!)
// ============================================================
function mutate(rel, target, replacement) {
  const original = HEAD_SRC[rel]
  const count = original.split(target).length - 1
  assert.equal(count, 1, `mutant anchor must match once in ${rel} (matched ${count}): ${target}`)
  return { ...HEAD_SRC, [rel]: original.replace(target, replacement) }
}

const MUTANTS = [
  {
    name: 'M1: inspector STUDIO_SIMPLE_FORMAT defaults ON',
    src: mutate(
      INSPECTOR_FILE,
      "export const STUDIO_SIMPLE_FORMAT = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED === 'true'",
      "export const STUDIO_SIMPLE_FORMAT = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED !== 'false'"
    ),
  },
  {
    name: 'M2: editable-text ThemeColors placement left visible when ON',
    src: mutate(
      INSPECTOR_FILE,
      '          <CompactAppearance key={`appearance-${readRevision}`} target={target} send={send} disabled={disabled}/>\n          {!STUDIO_SIMPLE_FORMAT && <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>}',
      '          <CompactAppearance key={`appearance-${readRevision}`} target={target} send={send} disabled={disabled}/>\n          <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>'
    ),
  },
  {
    name: 'M3: textbox-shell ThemeColors placement left visible when ON',
    src: mutate(
      INSPECTOR_FILE,
      '        <BoxControls key={`box-${readRevision}`} target={target} send={send} disabled={disabled}/>\n        {!STUDIO_SIMPLE_FORMAT && <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>}',
      '        <BoxControls key={`box-${readRevision}`} target={target} send={send} disabled={disabled}/>\n        <ThemeColors key={`theme-${readRevision}`} target={target} send={send} disabled={disabled}/>'
    ),
  },
  {
    name: 'M4: range-only inline buttons left visible when ON',
    src: mutate(
      INSPECTOR_FILE,
      '    {STUDIO_SIMPLE_FORMAT\n      ? <p className="text-xs" data-studio-simple-format-hint="floating-toolbar">Select text on the slide and use the floating text toolbar for inline formatting.</p>\n      : ',
      '    {false\n      ? <p className="text-xs" data-studio-simple-format-hint="floating-toolbar">Select text on the slide and use the floating text toolbar for inline formatting.</p>\n      : '
    ),
  },
  {
    name: 'M5: Highlight input left visible when ON',
    src: mutate(
      INSPECTOR_FILE,
      "(STUDIO_SIMPLE_FORMAT ? [['color','Text color','setTextBoxColor'],['lineHeight','Line height','setTextBoxLineHeight']] :",
      "(false ? [['color','Text color','setTextBoxColor'],['lineHeight','Line height','setTextBoxLineHeight']] :"
    ),
  },
  {
    name: 'M6: floating text toolbar hint removed when ON',
    src: mutate(
      INSPECTOR_FILE,
      '<p className="text-xs" data-studio-simple-format-hint="floating-toolbar">Select text on the slide and use the floating text toolbar for inline formatting.</p>',
      '<p className="text-xs">Inline formatting is unavailable.</p>'
    ),
  },
  {
    name: 'M7: unavailable Lock control & note left visible in StudioArrange when ON',
    src: mutate(
      INSPECTOR_FILE,
      '    {!STUDIO_SIMPLE_FORMAT && <>\n      <h3 className="text-xs font-semibold">Lock</h3>',
      '    {true && <>\n      <h3 className="text-xs font-semibold">Lock</h3>'
    ),
  },
  {
    name: 'M8: Unlock removed for locked items in StudioArrange when ON',
    src: mutate(
      INSPECTOR_FILE,
      "  if (properties?.locked && !notYet) return <div data-studio-arrange-v4=\"locked\"",
      "  if (properties?.locked && !notYet && !STUDIO_SIMPLE_FORMAT) return <div data-studio-arrange-v4=\"locked\""
    ),
  },
  {
    name: 'M9: direct Text color input dropped when ON',
    src: mutate(
      INSPECTOR_FILE,
      "(STUDIO_SIMPLE_FORMAT ? [['color','Text color','setTextBoxColor'],['lineHeight','Line height','setTextBoxLineHeight']]",
      "(STUDIO_SIMPLE_FORMAT ? [['lineHeight','Line height','setTextBoxLineHeight']]"
    ),
  },
  {
    name: 'M10: ArrangeTab STUDIO_SIMPLE_FORMAT defaults ON',
    src: mutate(
      ARRANGE_TAB_FILE,
      "export const STUDIO_SIMPLE_FORMAT = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED === 'true'",
      "export const STUDIO_SIMPLE_FORMAT = process.env.NEXT_PUBLIC_STUDIO_SIMPLE_FORMAT_ENABLED !== 'false'"
    ),
  },
  {
    name: 'M11: ArrangeTab keeps Lock section for unlocked items when ON',
    src: mutate(
      ARRANGE_TAB_FILE,
      '      {(!STUDIO_SIMPLE_FORMAT || isLocked) && (\n        <PanelSection title="Lock">',
      '      {true && (\n        <PanelSection title="Lock">'
    ),
  },
  {
    name: 'M12: ArrangeTab hides Unlock for already-locked items when ON',
    src: mutate(
      ARRANGE_TAB_FILE,
      '      {(!STUDIO_SIMPLE_FORMAT || isLocked) && (\n        <PanelSection title="Lock">',
      '      {!STUDIO_SIMPLE_FORMAT && (\n        <PanelSection title="Lock">'
    ),
  },
  {
    name: 'M13: ArrangeTab emits locked:true when ON',
    src: mutate(
      ARRANGE_TAB_FILE,
      '    const newLocked = STUDIO_SIMPLE_FORMAT ? false : !isLocked',
      '    const newLocked = STUDIO_SIMPLE_FORMAT ? true : !isLocked'
    ),
  },
  {
    name: 'M14: Inspector send() guard stops blocking lockElement { locked: true } when ON',
    src: mutate(
      INSPECTOR_FILE,
      "    if (STUDIO_SIMPLE_FORMAT && action === 'lockElement' && params.locked !== false) {",
      "    if (false && STUDIO_SIMPLE_FORMAT && action === 'lockElement' && params.locked !== false) {"
    ),
  },
  {
    name: 'M15: Inspector send() guard stops blocking range-only commands when ON',
    src: mutate(
      INSPECTOR_FILE,
      "    if (STUDIO_SIMPLE_FORMAT && (action === 'applyTextFormatCommand' || action === 'setTextHighlightColor')) {",
      "    if (false && STUDIO_SIMPLE_FORMAT && (action === 'applyTextFormatCommand' || action === 'setTextHighlightColor')) {"
    ),
  },
]

let mutantsCaught = 0
for (const mutant of MUTANTS) {
  let failed = false
  try {
    await runSuite(mutant.src, { checkBaseParity: true })
  } catch {
    failed = true
  }
  assert.equal(failed, true, `Negative mutant was NOT caught: ${mutant.name}`)
  mutantsCaught++
}

console.log(
  `test-order-format-scope-105: ${headChecks} assertions PASSED (CA2-2427 OFF parity vs ${BASE_COMMIT.slice(0, 8)} + ON controls/Unlock/zero-lock-true/zero-unsolicited-edits across StudioFormatInspector & ArrangeTab) + ${mutantsCaught}/${MUTANTS.length} negative mutants caught RED. Offline fixtures only.`
)
