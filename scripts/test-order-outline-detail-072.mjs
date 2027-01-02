// Piece 072 (E06-7): Show what the person is approving — Studio 100% offline proof suite.
// Verifies (when NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED === 'true', default OFF; composes with NEXT_PUBLIC_STUDIO_OUTLINE_CANVAS only when ON):
//   1. outlineDetails: StudioOutlineCanvas replaces wireframe blocks with slide_type and plain text key_points in payload order,
//      retains purpose and title, omits empty fields; selecting slide 2 of a 5-point fixture makes all 5 points readable in order.
//   2. requestChanges: "Request changes" renders beside "Approve & build", is disabled while approval runs, and invokes onRequestChanges
//      without approving or sending.
//   3. page.tsx callback: opens the chat pane (desktop & phone/overlay & panel-focus) and focuses the existing composer while
//      preserving unsent text, never sending and never approving.
//   4. studio-outline-canvas.css: gives long key_points lists vertical scrolling and keeps approval controls accessible on phones,
//      strictly scoped to [data-studio-outline-canvas="true"][data-studio-outline-detail="true"].
//   5. CA2-2427 / CA2-2565 OFF parity across all 7 nonliteral values vs base 29309eda (wireframes retained, no Request changes).
//   6. Strict === 'true' gate + studio-072-outline-detail-strip.mjs exact byte-for-byte recovery to base 29309eda + Rule 5 check.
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

const cleanGitEnv = () => Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')),
)

const require = createRequire(import.meta.url)
const ts = require('typescript')
const React = require('react')
const ReactJsxRuntime = require('react/jsx-runtime')
const { renderToStaticMarkup } = require('react-dom/server')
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

const BASE_COMMIT = 'd5ee534adb05f4fcb02b4e196ef3ae7503b6ce10'
const FLAG = 'NEXT_PUBLIC_STUDIO_OUTLINE_DETAIL_ENABLED'
const NONLITERAL_FLAG_VALUES = [undefined, '', 'false', '1', 'TRUE', 'yes', ' true ']

const CANVAS_PATH = 'components/builder/studio-outline-canvas.tsx'
const CSS_PATH = 'components/builder/studio-outline-canvas.css'
const PAGE_PATH = 'app/builder/page.tsx'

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

const tick = () => new Promise((r) => setImmediate(r))

function loadCanvasComponent(env = {}, sourceOverride = null) {
  const procEnv = { ...env }
  if (procEnv[FLAG] === undefined) delete procEnv[FLAG]
  const envObj = createEnvironment({ processEnv: procEnv })
  const stubs = {
    react: React,
    'react/jsx-runtime': ReactJsxRuntime,
    'lucide-react': lucideStub(React),
    './studio-outline-canvas.css': {},
  }
  const loader = createModuleLoader({
    root: repo,
    globals: { ...envObj.globals, process: { env: procEnv }, console: { log() {}, info() {}, warn() {}, error() {} } },
    stubs,
  })
  if (sourceOverride !== null) {
    const abs = path.join(repo, CANVAS_PATH)
    const compiled = ts.transpileModule(sourceOverride, {
      fileName: abs,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText
    const mod = { exports: {} }
    const req = (spec) => {
      if (spec in stubs) return stubs[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/')) return loader.load(spec.slice(2))
      return require(spec)
    }
    vm.runInNewContext(
      `(function(module, exports, require) {\n${compiled}\n})`,
      { ...envObj.globals, process: { env: procEnv }, console: { log() {}, info() {}, warn() {}, error() {} } },
    )(mod, mod.exports, req)
    return mod.exports.StudioOutlineCanvas
  }
  return loader.load(CANVAS_PATH).StudioOutlineCanvas
}

const FIVE_POINTS = [
  'Point 1: Enterprise pipeline conversion rose 18% YoY',
  'Point 2: Self-serve onboarding cut activation time in half',
  'Point 3: Partner channel contributed 24% of new ARR',
  'Point 4: Net dollar retention reached 118% in mid-market',
  'Point 5: Tiered pricing simplified expansion upgrades',
]

function makeOutlineFixture() {
  return {
    operation: 'full_update',
    affected_slides: null,
    metadata: {
      main_title: 'Q3 Growth Plan',
      slide_count: 4,
      overall_theme: 'professional',
      design_suggestions: '',
      target_audience: 'Executive leadership team',
      presentation_duration: 15,
      preview_url: 'https://layout.uat.test/p/deck-072',
      preview_presentation_id: 'deck-072',
    },
    slides: [
      {
        slide_id: 'slide_1',
        slide_number: 1,
        slide_type: 'title_slide',
        title: 'Q3 Growth Plan',
        narrative: 'Open with the quarterly headline and scope.',
        key_points: ['Quarterly revenue overview', 'Key regional milestones'],
        analytics_needed: null,
        visuals_needed: null,
        diagrams_needed: null,
        structure_preference: 'H1',
      },
      {
        slide_id: 'slide_2',
        slide_number: 2,
        slide_type: 'content',
        title: 'Five Growth Drivers',
        narrative: 'Walk through each growth driver in sequence.',
        key_points: [...FIVE_POINTS],
        analytics_needed: null,
        visuals_needed: null,
        diagrams_needed: null,
        structure_preference: 'C1',
      },
      {
        slide_id: 'slide_3',
        slide_number: 3,
        slide_type: '',
        title: 'Minimal Detail Slide',
        narrative: '   ',
        key_points: ['   ', ''],
        analytics_needed: null,
        visuals_needed: null,
        diagrams_needed: null,
        structure_preference: 'C1',
      },
      {
        slide_id: 'slide_4',
        slide_number: 4,
        slide_type: '   ',
        title: '   ',
        narrative: '',
        key_points: ['', 'Keep first real point', '   ', 'Keep second real point'],
        analytics_needed: null,
        visuals_needed: null,
        diagrams_needed: null,
        structure_preference: 'H3',
      },
    ],
  }
}

const CONTEXT_BY_INDEX = {
  1: {
    slide_index: 1,
    key_message: 'Five concrete levers drive Q3 growth.',
  },
}

const findHost = (tree, pred) => hostNodes(tree).filter(pred)
const partNodes = (tree, part) => findHost(tree, (n) => n.props?.['data-studio-outline-canvas-part'] === part)

// 1. outlineDetails
await check('1. outlineDetails: slide_type + 5 key_points in payload order on slide 2, no wireframes, omits empty fields, retains purpose & title', async () => {
  const StudioOutlineCanvas = loadCanvasComponent({ [FLAG]: 'true' })
  const outline = makeOutlineFixture()
  const root = new Root()
  root.setElement(React.createElement(StudioOutlineCanvas, {
    outline,
    contextByIndex: CONTEXT_BY_INDEX,
    onApprove: () => {},
    onRequestChanges: () => {},
  }))
  root.flush()

  const section = findHost(root.tree, (n) => n.type === 'section' && n.props?.['data-studio-outline-canvas'] === 'true')[0]
  assert.ok(section, 'outline canvas section rendered')
  assert.equal(section.props['data-studio-outline-detail'], 'true', 'section tagged with data-studio-outline-detail="true" when ON')

  // Initial slide 1
  assert.equal(partNodes(root.tree, 'wire-lines').length, 0, 'slide 1: wire-lines removed when ON')
  assert.equal(partNodes(root.tree, 'wire-blocks').length, 0, 'slide 1: wire-blocks removed when ON')
  assert.equal(textOf(partNodes(root.tree, 'slide-type')[0]).trim(), 'title_slide', 'slide 1: slide_type shown')
  const slide1Points = findHost(partNodes(root.tree, 'key-points')[0], (n) => n.type === 'li').map((n) => textOf(n))
  assert.deepEqual(slide1Points, ['Quarterly revenue overview', 'Key regional milestones'], 'slide 1: key_points in payload order')
  assert.ok(textOf(partNodes(root.tree, 'purpose')[0]).includes('Open with the quarterly headline and scope.'), 'slide 1: purpose retained')

  // Click slide 2 in the outline slide list
  const listNode = partNodes(root.tree, 'list')[0]
  const slideButtons = findHost(listNode, (n) => n.type === 'button')
  assert.equal(slideButtons.length, 4, '4 slide buttons rendered')
  slideButtons[1].props.onClick()
  root.flush()

  assert.equal(textOf(partNodes(root.tree, 'slide-number')[0]).trim(), 'Slide 02 / 04', 'slide 2 selected')
  const slide2Card = partNodes(root.tree, 'slide')[0]
  assert.equal(textOf(findHost(slide2Card, (n) => n.type === 'h3')[0]).trim(), 'Five Growth Drivers', 'slide 2: title retained')
  assert.equal(partNodes(root.tree, 'wire-lines').length, 0, 'slide 2: wire-lines absent')
  assert.equal(partNodes(root.tree, 'wire-blocks').length, 0, 'slide 2: wire-blocks absent')
  assert.equal(textOf(partNodes(root.tree, 'slide-type')[0]).trim(), 'content', 'slide 2: slide_type shown')
  const slide2KeyPointsUl = partNodes(root.tree, 'key-points')[0]
  assert.ok(slide2KeyPointsUl && slide2KeyPointsUl.type === 'ul', 'slide 2: plain text ul rendered for key_points')
  const slide2Points = findHost(slide2KeyPointsUl, (n) => n.type === 'li').map((n) => textOf(n))
  assert.equal(slide2Points.length, 5, 'slide 2: all 5 key_points rendered')
  assert.deepEqual(slide2Points, FIVE_POINTS, 'slide 2: all 5 key_points readable in exact payload order')
  assert.ok(textOf(partNodes(root.tree, 'purpose')[0]).includes('Five concrete levers drive Q3 growth.'), 'slide 2: key_message purpose retained')

  // Click slide 3 (empty slide_type, whitespace narrative & key_points)
  const slideButtons2 = findHost(partNodes(root.tree, 'list')[0], (n) => n.type === 'button')
  slideButtons2[2].props.onClick()
  root.flush()
  const slide3Card = partNodes(root.tree, 'slide')[0]
  assert.equal(textOf(findHost(slide3Card, (n) => n.type === 'h3')[0]).trim(), 'Minimal Detail Slide', 'slide 3: title retained')
  assert.equal(partNodes(root.tree, 'slide-type').length, 0, 'slide 3: empty slide_type omitted')
  assert.equal(partNodes(root.tree, 'key-points').length, 0, 'slide 3: empty key_points omitted')
  assert.equal(partNodes(root.tree, 'purpose').length, 0, 'slide 3: whitespace purpose omitted')
  assert.equal(partNodes(root.tree, 'wire-lines').length, 0, 'slide 3: wire-lines still absent')
  assert.equal(partNodes(root.tree, 'wire-blocks').length, 0, 'slide 3: wire-blocks still absent')

  // Click slide 4 (whitespace title/slide_type, mixed empty & real key_points)
  const slideButtons3 = findHost(partNodes(root.tree, 'list')[0], (n) => n.type === 'button')
  slideButtons3[3].props.onClick()
  root.flush()
  const slide4Card = partNodes(root.tree, 'slide')[0]
  assert.equal(findHost(slide4Card, (n) => n.type === 'h3').length, 0, 'slide 4: whitespace title omitted')
  assert.equal(partNodes(root.tree, 'slide-type').length, 0, 'slide 4: whitespace slide_type omitted')
  assert.equal(partNodes(root.tree, 'purpose').length, 0, 'slide 4: empty purpose omitted')
  const slide4Points = findHost(partNodes(root.tree, 'key-points')[0], (n) => n.type === 'li').map((n) => textOf(n))
  assert.deepEqual(slide4Points, ['Keep first real point', 'Keep second real point'], 'slide 4: only non-empty points rendered in payload order')

  root.unmount()
})

// 2. requestChanges button & approval disable state
await check('2. requestChanges: button beside Approve, calls onRequestChanges without approving, disabled while approval runs', async () => {
  const StudioOutlineCanvas = loadCanvasComponent({ [FLAG]: 'true' })
  const outline = makeOutlineFixture()
  let approveCalls = 0
  let requestChangesCalls = 0
  let resolveApprove = null

  const root = new Root()
  root.setElement(React.createElement(StudioOutlineCanvas, {
    outline,
    onApprove: () => {
      approveCalls += 1
      return new Promise((resolve) => { resolveApprove = resolve })
    },
    onRequestChanges: () => {
      requestChangesCalls += 1
    },
  }))
  root.flush()

  const footer = partNodes(root.tree, 'footer')[0]
  assert.ok(footer, 'footer rendered')
  const reqBtn = partNodes(footer, 'request-changes')[0]
  const approveBtn = partNodes(footer, 'approve')[0]
  assert.ok(reqBtn && reqBtn.type === 'button', 'Request changes button rendered in footer beside Approve')
  assert.ok(approveBtn && approveBtn.type === 'button', 'Approve & build button rendered in footer')
  assert.equal(textOf(reqBtn).trim(), 'Request changes', 'exact Rule 5 label "Request changes"')
  assert.equal(Boolean(reqBtn.props.disabled), false, 'Request changes initially enabled')
  assert.equal(Boolean(approveBtn.props.disabled), false, 'Approve initially enabled')

  // Clicking Request changes invokes callback without calling Approve
  reqBtn.props.onClick()
  root.flush()
  assert.equal(requestChangesCalls, 1, 'onRequestChanges invoked once')
  assert.equal(approveCalls, 0, 'onApprove NOT invoked by Request changes')

  // Starting approval disables both Approve and Request changes
  const approvePromise = approveBtn.props.onClick()
  root.flush()
  const reqBtnBusy = partNodes(root.tree, 'request-changes')[0]
  const approveBtnBusy = partNodes(root.tree, 'approve')[0]
  assert.equal(Boolean(approveBtnBusy.props.disabled), true, 'Approve disabled while approval runs')
  assert.equal(Boolean(reqBtnBusy.props.disabled), true, 'Request changes disabled while approval runs')

  // Programmatic click while approving must be ignored
  reqBtnBusy.props.onClick()
  root.flush()
  assert.equal(requestChangesCalls, 1, 'Request changes blocked while approval runs')
  assert.equal(approveCalls, 1, 'Approve called once')

  // Finish approval -> both buttons re-enable
  resolveApprove()
  await approvePromise
  await tick()
  root.flush()
  const reqBtnAfter = partNodes(root.tree, 'request-changes')[0]
  const approveBtnAfter = partNodes(root.tree, 'approve')[0]
  assert.equal(Boolean(approveBtnAfter.props.disabled), false, 'Approve re-enabled after approval settles')
  assert.equal(Boolean(reqBtnAfter.props.disabled), false, 'Request changes re-enabled after approval settles')

  reqBtnAfter.props.onClick()
  root.flush()
  assert.equal(requestChangesCalls, 2, 'Request changes works again after approval settles')
  assert.equal(approveCalls, 1, 'Approve still called once')

  root.unmount()
})

// 3. page.tsx callback opens chat pane, focuses composer, preserves unsent text, never sends or approves
await check('3. page.tsx: onRequestChanges callback opens chat pane & focuses composer, preserves unsent text, never sends/approves', async () => {
  const pageSrc = readFile(PAGE_PATH)
  assert.ok(
    pageSrc.includes(`process.env.${FLAG} === 'true'`) || pageSrc.includes(`process.env.${FLAG} === "true"`),
    `page.tsx must gate 072 strictly behind ${FLAG} === "true"`,
  )
  assert.match(
    pageSrc,
    /<StudioOutlineCanvas[\s\S]{0,600}onRequestChanges:\s*handleOutlineRequestChanges/,
    'page.tsx passes onRequestChanges: handleOutlineRequestChanges conditionally to StudioOutlineCanvas',
  )
  const cbMatch = pageSrc.match(/const handleOutlineRequestChanges = useCallback\(\(\) => \{([\s\S]*?)\n  \}, \[/)
  assert.ok(cbMatch, 'handleOutlineRequestChanges callback found in app/builder/page.tsx')
  const cbBody = cbMatch[1]
  assert.doesNotMatch(cbBody, /setInputMessage|handleSendMessage|sendMessage|handleActionClick|onApprove/, 'callback never overwrites draft, sends, or approves')

  const runCallback = ({ enabled, panelFocusHidden = false, initialShowChat = false, initialPane = 'inspector', initialStageSelected = true }) => {
    let showChat = initialShowChat
    let workspacePane = initialPane
    let studioStageSelected = initialStageSelected
    let panelFocusReveal = { chat: false, rail: false }
    let inputMessage = 'Keep my unsent draft edits intact!'
    const calls = { setInputMessage: 0, handleSendMessage: 0, handleActionClick: 0, focus: 0, bringToFront: [] }
    const rafQueue = []

    const sandbox = {
      studioOutlineDetailEnabled: enabled,
      studioPanelFocusChatHidden: panelFocusHidden,
      setStudioPanelFocusReveal: (updater) => { panelFocusReveal = typeof updater === 'function' ? updater(panelFocusReveal) : updater },
      setShowChat: (v) => { showChat = typeof v === 'function' ? v(showChat) : v },
      selectWorkspacePane: (pane) => { studioStageSelected = false; workspacePane = pane },
      bringToFront: (panel) => { calls.bringToFront.push(panel) },
      requestAnimationFrame: (fn) => { rafQueue.push(fn) },
      textareaRef: { current: { focus: () => { calls.focus += 1 } } },
      setInputMessage: () => { calls.setInputMessage += 1; inputMessage = 'OVERWRITTEN' },
      handleSendMessage: () => { calls.handleSendMessage += 1 },
      handleActionClick: () => { calls.handleActionClick += 1 },
    }
    vm.runInNewContext(`(function() {\n${cbBody}\n})()`, sandbox)
    while (rafQueue.length) rafQueue.shift()()
    return { showChat, workspacePane, studioStageSelected, panelFocusReveal, inputMessage, calls }
  }

  // ON + desktop collapsed + panel focus hidden
  const desktop = runCallback({ enabled: true, panelFocusHidden: true, initialShowChat: false, initialPane: 'inspector', initialStageSelected: false })
  assert.equal(desktop.showChat, true, 'desktop: chat pane opened')
  assert.equal(desktop.workspacePane, 'chat', 'desktop: workspace pane set to chat')
  assert.equal(desktop.panelFocusReveal.chat, true, 'desktop: panel focus chat reveal set')
  assert.deepEqual(desktop.calls.bringToFront, ['deck'], 'desktop: deck/chat drawer brought to front')
  assert.equal(desktop.calls.focus, 1, 'desktop: composer textarea focused')
  assert.equal(desktop.inputMessage, 'Keep my unsent draft edits intact!', 'desktop: unsent draft preserved')
  assert.equal(desktop.calls.setInputMessage, 0, 'desktop: setInputMessage never called')
  assert.equal(desktop.calls.handleSendMessage, 0, 'desktop: handleSendMessage never called')
  assert.equal(desktop.calls.handleActionClick, 0, 'desktop: handleActionClick never called')

  // ON + phone/overlay workspace (stage selected)
  const phone = runCallback({ enabled: true, panelFocusHidden: false, initialShowChat: false, initialPane: 'inspector', initialStageSelected: true })
  assert.equal(phone.showChat, true, 'phone: chat pane opened')
  assert.equal(phone.workspacePane, 'chat', 'phone: chat pane selected')
  assert.equal(phone.studioStageSelected, false, 'phone: stage overlay dismissed to show chat')
  assert.equal(phone.calls.focus, 1, 'phone: composer textarea focused')
  assert.equal(phone.inputMessage, 'Keep my unsent draft edits intact!', 'phone: unsent draft preserved')
  assert.equal(phone.calls.handleSendMessage, 0, 'phone: never sends')
  assert.equal(phone.calls.handleActionClick, 0, 'phone: never approves')

  // OFF -> complete no-op
  const off = runCallback({ enabled: false, panelFocusHidden: true, initialShowChat: false, initialPane: 'inspector', initialStageSelected: true })
  assert.equal(off.showChat, false, 'OFF: showChat untouched')
  assert.equal(off.workspacePane, 'inspector', 'OFF: workspacePane untouched')
  assert.equal(off.studioStageSelected, true, 'OFF: studioStageSelected untouched')
  assert.equal(off.calls.focus, 0, 'OFF: composer NOT focused')
})

// 4. CSS vertical scrolling & phone accessibility + strict 072 scoping
await check('4. CSS: long key_points vertical scrolling, phone approval controls accessible, strictly scoped to data-studio-outline-detail="true"', async () => {
  const css = readFile(CSS_PATH)
  const baseCss = gitShow(BASE_COMMIT, CSS_PATH)
  assert.ok(css.startsWith(baseCss.trimEnd()), 'existing base CSS rules remain completely intact')
  const addedCss = css.slice(baseCss.length).trim()
  assert.ok(addedCss.length > 0, '072 adds scoped detail CSS rules')

  // Every added non-at/non-comment rule must carry BOTH data-studio-outline-canvas="true" AND data-studio-outline-detail="true"
  const addedRules = addedCss
    .split('}')
    .map((r) => r.trim())
    .filter((r) => r && !r.startsWith('@') && !r.startsWith('/*') && !/^(from|to)\b/.test(r))
  assert.ok(addedRules.length >= 4, 'multiple scoped 072 CSS rules added')
  for (const rule of addedRules) {
    const clean = rule.replace(/^[\s\S]*?\*\/\s*/, '')
    assert.ok(
      clean.includes('[data-studio-outline-canvas="true"][data-studio-outline-detail="true"]'),
      `added CSS rule must be strictly scoped to 072 ON: ${clean.slice(0, 90)}`,
    )
  }

  // Vertical scrolling on key-points
  assert.match(
    addedCss,
    /\[data-studio-outline-canvas="true"\]\[data-studio-outline-detail="true"\]\s+\[data-studio-outline-canvas-part="key-points"\][^}]*overflow-y:\s*auto/s,
    'key-points list gets vertical scrolling (overflow-y: auto)',
  )
  assert.match(
    addedCss,
    /\[data-studio-outline-canvas="true"\]\[data-studio-outline-detail="true"\]\s+\[data-studio-outline-canvas-part="key-points"\][^}]*max-height:/s,
    'key-points list has bounded max-height for vertical scrolling',
  )

  // Phone responsive rule (@container (max-width: 620px)) keeps approval controls accessible & bounds long lists
  const phoneBlock = addedCss.match(/@container\s*\(max-width:\s*620px\)\s*\{([\s\S]*)\}/)
  assert.ok(phoneBlock, 'added CSS includes @container (max-width: 620px) phone rules')
  assert.match(phoneBlock[1], /\[data-studio-outline-canvas-part="key-points"\][^}]*max-height:/s, 'phone: key-points bounded height')
  assert.match(phoneBlock[1], /\[data-studio-outline-canvas-part="footer"\][^}]*position:\s*sticky/s, 'phone: footer with approval controls stays sticky/accessible')
})

// 5. CA2-2427 / CA2-2565 OFF parity across all 7 nonliteral values vs base 29309eda
await check('5. CA2-2427 / CA2-2565 OFF parity: all 7 nonliteral values render byte-for-byte identical to base 29309eda', async () => {
  const baseCanvasSrc = gitShow(BASE_COMMIT, CANVAS_PATH)
  const BaseCanvas = loadCanvasComponent({}, baseCanvasSrc)
  const outline = makeOutlineFixture()
  const baseHtml = renderToStaticMarkup(React.createElement(BaseCanvas, {
    outline,
    contextByIndex: CONTEXT_BY_INDEX,
    onApprove: () => {},
  }))
  assert.ok(baseHtml.includes('data-studio-outline-canvas-part="wire-lines"'), 'base renders wire-lines')
  assert.ok(baseHtml.includes('data-studio-outline-canvas-part="wire-blocks"'), 'base renders wire-blocks')
  assert.ok(!baseHtml.includes('Request changes'), 'base has no Request changes button')

  for (const val of NONLITERAL_FLAG_VALUES) {
    const WorkCanvas = loadCanvasComponent({ [FLAG]: val })
    const offHtml = renderToStaticMarkup(React.createElement(WorkCanvas, {
      outline,
      contextByIndex: CONTEXT_BY_INDEX,
      onApprove: () => {},
      onRequestChanges: () => {},
    }))
    assert.equal(offHtml, baseHtml, `OFF value ${JSON.stringify(val)} must match base ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.ok(!offHtml.includes('data-studio-outline-detail'), `OFF value ${JSON.stringify(val)} omits data-studio-outline-detail`)
    assert.ok(!offHtml.includes('data-studio-outline-canvas-part="slide-type"'), `OFF value ${JSON.stringify(val)} omits slide-type`)
    assert.ok(!offHtml.includes('data-studio-outline-canvas-part="key-points"'), `OFF value ${JSON.stringify(val)} omits key-points`)
    assert.ok(!offHtml.includes('Request changes'), `OFF value ${JSON.stringify(val)} omits Request changes`)
  }
})

// 6. Strict flag check + strip helper exact base recovery + drift/duplication RED + Rule 5
await check('6. Strict === "true" gate + strip helper exact recovery to 29309eda + drift/duplication RED + Rule 5', async () => {
  const canvasSrc = readFile(CANVAS_PATH)
  assert.ok(
    canvasSrc.includes(`process.env.${FLAG} === "true"`) || canvasSrc.includes(`process.env.${FLAG} === 'true'`),
    `StudioOutlineCanvas must gate strictly on ${FLAG} === "true"`,
  )
  assert.ok(canvasSrc.includes('Request changes'), 'exact Rule 5 string "Request changes" present in StudioOutlineCanvas')

  const stripMod = await import('./studio-072-outline-detail-strip.mjs')
  assert.equal(typeof stripMod.stripOutlineDetail072, 'function', 'stripOutlineDetail072 exported')
  assert.equal(typeof stripMod.stripOutlineDetail072Later, 'function', 'stripOutlineDetail072Later exported')

  const { stripCostAlerts080Later } = await import('./studio-080-cost-alerts-strip.mjs')
  const { stripErrorPage079Later } = await import('./studio-079-error-page-strip.mjs')
  const { stripDraftWhileBusy078Later } = await import('./studio-078-draft-while-busy-strip.mjs')
  const { stripNoCheckout077Later } = await import('./studio-077-no-checkout-strip.mjs')
  for (const rel of [CANVAS_PATH, CSS_PATH, PAGE_PATH]) {
    const baseText = gitShow(BASE_COMMIT, rel)
    const cur = stripNoCheckout077Later(rel, stripDraftWhileBusy078Later(rel, stripErrorPage079Later(rel, stripCostAlerts080Later(rel, readFile(rel)))))
    const peeled = stripMod.stripOutlineDetail072(rel, cur)
    assert.equal(peeled, baseText, `stripOutlineDetail072(${rel}) must recover ${BASE_COMMIT.slice(0, 8)} byte-for-byte`)
    assert.throws(() => stripMod.stripOutlineDetail072(rel, peeled), { code: 'ERR_ASSERTION' }, `strict 2nd pass on ${rel} must fail`)
    assert.equal(stripMod.stripOutlineDetail072Later(rel, cur), baseText, `stripOutlineDetail072Later(${rel}) recovers base`)
    assert.equal(stripMod.stripOutlineDetail072Later(rel, baseText), baseText, `stripOutlineDetail072Later(${rel}) idempotent on base`)
    const sentinel = '\n/* unrelated-072-sentinel */\n'
    assert.equal(stripMod.stripOutlineDetail072Later(rel, cur + sentinel), baseText + sentinel, `preserves unrelated edits on ${rel}`)

    const [firstAfter] = stripMod.OUTLINE_DETAIL_072_PAIRS[rel][0]
    const mid = Math.max(1, Math.floor(firstAfter.length / 2))
    const drifted = cur.replace(firstAfter, () => `${firstAfter.slice(0, mid)}/*DRIFT072*/${firstAfter.slice(mid)}`)
    assert.throws(() => stripMod.stripOutlineDetail072(rel, drifted), { code: 'ERR_ASSERTION' }, `strict drift on ${rel} must fail`)
    assert.throws(() => stripMod.stripOutlineDetail072Later(rel, drifted), { code: 'ERR_ASSERTION' }, `later drift on ${rel} must fail`)
    assert.throws(() => stripMod.stripOutlineDetail072Later(rel, `${cur}\n${firstAfter}`), { code: 'ERR_ASSERTION' }, `doubled hunk on ${rel} must fail`)
  }
})

releaseNetwork()
console.log(`\nPiece 072 outline-detail proof: ${passed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
