// Piece 010 (E03-1): format_no_mock proof for both Studio v4 (StudioFormatInspector)
// and Classic (TextBoxFormatPanel) shells. Offline, self-contained, fixtures only.
// Run: node scripts/test-format-no-mock.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import ts from 'typescript'

const repoRoot = path.resolve(new URL('..', import.meta.url).pathname)
const nodeRequire = createRequire(path.join(repoRoot, 'package.json'))
const React = nodeRequire('react')
const jsxRuntime = nodeRequire('react/jsx-runtime')
const { renderToStaticMarkup } = nodeRequire('react-dom/server')

const INSPECTOR_FILE = 'components/builder/studio-format-inspector.tsx'
const CLASSIC_FILE = 'components/textbox-format-panel/index.tsx'
const read = rel => fs.readFileSync(path.join(repoRoot, rel), 'utf8')
const plain = value => JSON.parse(JSON.stringify(value))
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

const TEXT_COMMANDS = [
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

const FORBIDDEN_AI_PATTERNS = [
  /AI Content Assistant/i,
  /AI text actions are unavailable/i,
  /or use the existing AI text actions below/i,
  /Describe what you want to write/i,
  /Generate Content/i,
  /AI generates styled HTML content/i,
  /Fix Grammar/i,
  /Add Bullets/i,
  /Shorten/,
]

function compileTsx(relPath) {
  const source = read(relPath)
  const compiled = ts.transpileModule(source, {
    fileName: relPath,
    reportDiagnostics: true,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  })
  const errors = (compiled.diagnostics || []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${relPath} must transpile without errors`)
  return compiled.outputText
}

function loadModule(relPath, env, reactImpl, extraStubs = {}) {
  const code = compileTsx(relPath)
  const stubs = {
    react: reactImpl,
    'react/jsx-runtime': jsxRuntime,
    'lucide-react': { X: () => null, Trash2: () => null, Type: () => null },
    '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
    '@/components/element-format-panel/tabs/arrange-tab': {
      ArrangeTab: () => jsxRuntime.jsx('div', { 'data-stub': 'ArrangeTab' }),
    },
    '@/components/builder/studio-panels.css': {},
    '@/components/builder/studio-format-failures.css': {},
    './style-tab': { StyleTab: 'StyleTab' },
    ...extraStubs,
  }
  const mod = { exports: {} }
  vm.runInNewContext(code, {
    module: mod,
    exports: mod.exports,
    process: { env },
    console,
    Error,
    fetch: () => assert.fail('format_no_mock: no network calls allowed'),
    require: id => {
      assert.notEqual(id, './ai-tab', `${relPath} must not import ./ai-tab`)
      assert.ok(id in stubs, `${relPath}: unexpected import ${id}`)
      return stubs[id]
    },
  })
  return mod.exports
}

function makeTarget(extra = {}) {
  return {
    selectionOwner: {},
    elementId: 'tb-northwind-q3',
    presentationId: 'pres-northwind-q3',
    slideIndex: 0,
    sessionId: 'sess-fixture-010',
    kind: 'editable-text',
    formatting: {
      fontFamily: 'Inter',
      fontWeight: '400',
      fontSize: '18px',
      color: '#1f2937',
      lineHeight: '1.5',
      padding: '12px',
      backgroundColor: '#ffffff',
    },
    box: { padding: '12px', backgroundColor: '#ffffff' },
    supportedCommands: [...TEXT_COMMANDS, ...BOX_COMMANDS, 'generateTextBoxContent'],
    properties: null,
    ...extra,
  }
}

function mountInspector(env, props) {
  const instances = new Map()
  let ctx = null
  let effects = []
  const fakeReact = {
    ...React,
    useState(initial) {
      const inst = ctx
      const slot = (inst.slots[inst.cursor] ??= { value: typeof initial === 'function' ? initial() : initial })
      inst.cursor++
      return [slot.value, value => { slot.value = typeof value === 'function' ? value(slot.value) : value }]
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
  const { StudioFormatInspector } = loadModule(INSPECTOR_FILE, env, fakeReact)
  function expand(node, pathKey) {
    if (Array.isArray(node)) return node.flatMap((child, i) => expand(child, `${pathKey}/${child?.key ?? i}`))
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
  const all = nodes => nodes.flatMap(n => (typeof n === 'string' ? [] : [n, ...all(n.children)]))
  const text = n => (typeof n === 'string' ? n : n.children.map(text).join(''))
  const api = {
    tree: [],
    render(nextProps = props) {
      props = nextProps
      api.tree = expand(React.createElement(StudioFormatInspector, props), 'root')
      let guard = 0
      while (effects.length && guard++ < 30) {
        const batch = effects
        effects = []
        batch.forEach(fn => fn())
      }
      return api.tree
    },
    nodes: () => all(api.tree),
    panel: label => all(api.tree).find(n => n.props?.role === 'tabpanel' && n.props['aria-label'] === label),
    tab: label => all(api.tree).find(n => n.props?.role === 'tab' && text(n) === label),
    text,
  }
  return api
}

function mountClassic(env, props, { initialStateOverride } = {}) {
  const slots = []
  const effects = []
  let cursor = 0
  let stateIndex = 0
  const fakeReact = {
    ...React,
    useState(initial) {
      const i = cursor++
      const sIdx = stateIndex++
      if (!(i in slots)) {
        const val = initialStateOverride && sIdx in initialStateOverride
          ? initialStateOverride[sIdx]
          : (typeof initial === 'function' ? initial() : initial)
        slots[i] = { value: val }
      }
      return [slots[i].value, value => { slots[i].value = typeof value === 'function' ? value(slots[i].value) : value }]
    },
    useRef(initial) {
      const i = cursor++
      return (slots[i] ??= { current: initial })
    },
    useCallback(callback) {
      return callback
    },
    useEffect(callback, deps) {
      const i = cursor++
      const prev = slots[i]
      if (!prev || !deps || deps.some((v, idx) => v !== prev.deps[idx])) {
        effects.push(() => {
          prev?.cleanup?.()
          slots[i] = { deps, cleanup: callback() }
        })
      }
    },
  }
  const { TextBoxFormatPanel } = loadModule(CLASSIC_FILE, env, fakeReact)
  const flatten = v => (Array.isArray(v) ? v.flatMap(flatten) : !v || typeof v !== 'object' ? [] : [v, ...flatten(v.props?.children)])
  const text = v => (Array.isArray(v) ? v.map(text).join('') : v == null || typeof v === 'boolean' ? '' : typeof v === 'object' ? text(v.props?.children) : String(v))
  return {
    slots,
    render(nextProps = props) {
      props = nextProps
      cursor = 0
      stateIndex = 0
      const tree = TextBoxFormatPanel(props)
      while (effects.length) effects.shift()()
      return tree
    },
    flatten,
    text,
  }
}

let checks = 0
const ok = (fn, ...args) => { checks++; return fn(...args) }

// ============================================================
// 1. format_no_mock — Studio v4 shell (StudioFormatInspector)
// ============================================================
async function format_no_mock_v4_shell() {
  for (const padFlag of ['false', 'true']) {
    const env = { NEXT_PUBLIC_STUDIO_TEXTBOX_PADDING_REACHABLE_ENABLED: padFlag }
    const { StudioFormatInspector } = loadModule(INSPECTOR_FILE, env, React)

    // Both with and without generateTextBoxContent advertised in supportedCommands
    for (const cmds of [[...TEXT_COMMANDS, ...BOX_COMMANDS, 'generateTextBoxContent'], [...TEXT_COMMANDS, ...BOX_COMMANDS]]) {
      const html = renderToStaticMarkup(
        React.createElement(StudioFormatInspector, {
          isOpen: true,
          target: makeTarget({ supportedCommands: cmds }),
          busy: false,
          onClose() {},
          onSendCommand: async () => ({ success: true }),
        })
      )
      // Content panel keeps the direct-edit guidance and removes the assistant fieldset & availability status
      ok(assert.match, html, /<div role="tabpanel" aria-label="Content"[^>]*><p class="px-4 pt-3 text-xs">Edit text directly on the slide\.<\/p><\/div>/)
      ok(assert.equal, html.includes('<textarea'), false, 'v4 must render no rewrite prompt textarea')
      ok(assert.equal, html.includes('<fieldset'), false, 'v4 Content panel must not render assistant fieldset')
      for (const forbidden of FORBIDDEN_AI_PATTERNS) {
        ok(assert.equal, forbidden.test(html), false, `v4 markup must not match ${forbidden}`)
      }
    }

    // Interactive normal formatting works and never invokes generateTextBoxContent
    const calls = []
    const originalText = 'Q3 Revenue reached $4.2M (+14% YoY) with 18.4% operating margin.'
    const slideBoxState = { text: originalText, fontFamily: 'Inter', alignment: 'left', padding: '12px', color: '#1f2937' }
    const target = makeTarget()
    const app = mountInspector(env, {
      isOpen: true,
      target,
      busy: false,
      onClose() {},
      onSendCommand: async (action, params) => {
        calls.push({ action, params: plain(params) })
        assert.notEqual(action, 'generateTextBoxContent', 'v4 must never emit generateTextBoxContent')
        if (action === 'setTextBoxFont') slideBoxState.fontFamily = params.fontFamily
        if (action === 'setTextBoxAlignment') slideBoxState.alignment = params.alignment
        if (action === 'setTextBoxPadding') slideBoxState.padding = params.padding
        if (action === 'setTextBoxColor') slideBoxState.color = params.color
        return { success: true }
      },
    })
    app.render()

    // Content tab shows only direct-edit message and no rewrite prompt
    const contentPanel = app.panel('Content')
    ok(assert.equal, contentPanel.props.hidden, false)
    ok(assert.equal, app.text(contentPanel), 'Edit text directly on the slide.')
    ok(assert.equal, app.nodes().some(n => n.type === 'textarea'), false)

    // Switch to Appearance tab and apply normal formatting
    app.tab('Appearance').props.onClick()
    app.render()
    const fontSelect = app.nodes().find(n => n.type === 'select' && n.props['aria-label'] === 'Text font')
    ok(assert.ok, fontSelect && !fontSelect.props.disabled, 'Font select enabled')
    fontSelect.props.onChange({ target: { value: 'Georgia' } })
    await settle()

    const alignCenter = app.nodes().find(n => n.type === 'button' && n.props['aria-label'] === 'Align text center')
    ok(assert.ok, alignCenter && !alignCenter.props.disabled, 'Center align button enabled')
    alignCenter.props.onClick()
    await settle()

    // Apply box padding (in Box tab if flag on, Appearance if off)
    if (padFlag === 'true') {
      app.tab('Box').props.onClick()
      app.render()
    }
    const padInput = app.nodes().find(n => n.type === 'input' && n.props['aria-label'] === 'Box padding')
    ok(assert.ok, padInput && !padInput.props.disabled, 'Box padding input enabled')
    padInput.props.onChange({ target: { value: '16px' } })
    app.render()
    const updatedPadInput = app.nodes().find(n => n.type === 'input' && n.props['aria-label'] === 'Box padding')
    await updatedPadInput.props.onBlur()
    await settle()

    ok(assert.deepEqual, calls.map(c => c.action), ['setTextBoxFont', 'setTextBoxAlignment', 'setTextBoxPadding'])
    ok(assert.equal, slideBoxState.fontFamily, 'Georgia')
    ok(assert.equal, slideBoxState.alignment, 'center')
    ok(assert.equal, slideBoxState.padding, '16px')
    ok(assert.equal, slideBoxState.text, originalText, 'Normal formatting preserves original box text')
  }
}

// ============================================================
// 2. format_no_mock — Classic shell (TextBoxFormatPanel)
// ============================================================
async function format_no_mock_classic_shell() {
  for (const shellFlag of ['false', 'true', undefined]) {
    const env = shellFlag === undefined ? {} : { NEXT_PUBLIC_STUDIO_V4_SHELL: shellFlag }
    const calls = []
    const baseProps = {
      isOpen: true,
      onClose() {},
      elementId: 'tb-northwind-q3',
      formatting: { fontFamily: 'Inter', fontSize: '18pt', color: '#1f2937' },
      presentationId: 'pres-northwind-q3',
      slideIndex: 0,
      onDelete() {},
      onSendCommand: async (action, params) => {
        calls.push({ action, params: plain(params) })
        assert.notEqual(action, 'generateTextBoxContent', 'Classic must never emit generateTextBoxContent')
        return { success: true }
      },
    }

    // Default open: Style tab only, no AI trigger, no AITab body
    const panel = mountClassic(env, baseProps)
    const tree = panel.render()
    const nodes = panel.flatten(tree)
    const buttons = nodes.filter(n => n.type === 'button')
    const tabLabels = buttons.map(b => panel.text(b).trim()).filter(Boolean)
    ok(assert.deepEqual, tabLabels, ['Style'], `Classic (${String(shellFlag)}) shows only Style tab`)
    ok(assert.equal, tabLabels.includes('AI'), false, 'Classic has no AI tab trigger')
    ok(assert.equal, nodes.some(n => n.type === 'AITab'), false, 'Classic never renders AITab')
    const styleTab = nodes.find(n => n.type === 'StyleTab')
    ok(assert.ok, styleTab, 'Classic defaults to StyleTab')

    // Normal formatting through StyleTab works
    const res = await styleTab.props.onSendCommand('setTextBoxFont', { elementId: 'tb-northwind-q3', fontFamily: 'Georgia' })
    ok(assert.equal, res.success, true)
    ok(assert.deepEqual, calls, [{ action: 'setTextBoxFont', params: { elementId: 'tb-northwind-q3', fontFamily: 'Georgia' } }])

    // Stale AI selection reset: simulate pre-existing activeTab === 'ai' state
    // Hook state index 0 in TextBoxFormatPanel is activeTab (useStudioFormatFeedback runs AFTER activeTab & isApplying)
    const stalePanel = mountClassic(env, baseProps, { initialStateOverride: { 0: 'ai' } })
    const staleTree = stalePanel.render()
    const staleNodes = stalePanel.flatten(staleTree)
    ok(assert.equal, staleNodes.some(n => n.type === 'AITab'), false, 'Stale AI state never renders AITab')
    ok(assert.ok, staleNodes.find(n => n.type === 'StyleTab'), 'Stale AI state renders StyleTab immediately')
    const styleBtn = staleNodes.find(n => n.type === 'button' && stalePanel.text(n).trim() === 'Style')
    ok(assert.ok, styleBtn.props.className.includes('bg-gray-700'), 'Style tab button stays highlighted')
    // Effect reset slot 0 from 'ai' back to 'style'
    ok(assert.equal, stalePanel.slots[0].value, 'style', 'Stale AI selection is reset to style')
    // Re-render after reset continues showing StyleTab cleanly
    const afterResetNodes = stalePanel.flatten(stalePanel.render())
    ok(assert.ok, afterResetNodes.find(n => n.type === 'StyleTab'))
    ok(assert.equal, afterResetNodes.some(n => n.type === 'AITab'), false)

    // Real React SSR check with stubbed StyleTab ensures zero AI markup anywhere
    const { TextBoxFormatPanel } = loadModule(CLASSIC_FILE, env, React, {
      './style-tab': { StyleTab: () => jsxRuntime.jsx('div', { 'data-testid': 'style-tab', children: 'Normal Style Controls' }) },
    })
    const html = renderToStaticMarkup(React.createElement(TextBoxFormatPanel, baseProps))
    ok(assert.ok, html.includes('Normal Style Controls'))
    ok(assert.equal, html.includes('>AI<'), false)
    for (const forbidden of FORBIDDEN_AI_PATTERNS) {
      ok(assert.equal, forbidden.test(html), false, `Classic markup must not match ${forbidden}`)
    }
  }
}

// ============================================================
// 3. Static contract & untouched-files check
// ============================================================
function format_no_mock_static_contract() {
  const inspectorSrc = read(INSPECTOR_FILE)
  const classicSrc = read(CLASSIC_FILE)
  ok(assert.equal, inspectorSrc.includes('StudioAIContent'), false, 'StudioAIContent removed from studio-format-inspector.tsx')
  ok(assert.equal, inspectorSrc.includes('AI text actions are unavailable'), false)
  ok(assert.equal, inspectorSrc.includes('...STUDIO_FORMAT_COMMANDS.content'), false, 'Inspector send() does not admit content command')
  ok(assert.ok, inspectorSrc.includes('Edit text directly on the slide.'))
  ok(assert.equal, classicSrc.includes('./ai-tab'), false, 'Classic panel does not import ./ai-tab')
  ok(assert.equal, classicSrc.includes('<AITab'), false, 'Classic panel does not render AITab')
  // Genuine Refine path remains intact in builder/page.tsx
  const pageSrc = read('app/builder/page.tsx')
  ok(assert.ok, pageSrc.includes('handleApprovedTextLabsGenerate'), 'Genuine Refine/GenerationPanel preserved')
}

await format_no_mock_v4_shell()
await format_no_mock_classic_shell()
format_no_mock_static_contract()

console.log(`format_no_mock: ${checks} checks passed across v4 and Classic shells (normal formatting works, no AI rewrite prompt, stale AI tab reset). Offline fixtures only.`)
