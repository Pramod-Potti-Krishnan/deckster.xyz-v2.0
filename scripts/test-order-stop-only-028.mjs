// Piece 028 · Stop stays, Pause goes (E12-10, CA2-2356 §C, NEXT-GEMINI-BUILD-4.md line 44).
//
// Proves on the REAL components/build-narration/pause-stop-control.tsx, StageRibbon,
// narrationReducer, hooks/use-build-narration.ts, hooks/use-deckster-websocket-v2.ts, and
// AST-extracted app/builder/page.tsx buildNarrationApi wiring — 100% offline (zero Chrome,
// zero network, zero live/DB/paid calls):
//   1. Active builds across every build phase and quality level show Stop and ZERO Pause button;
//      clicking Stop opens the non-destructive confirm dialog; Cancel does not stop; Confirm calls onStop.
//   2. Already-paused builds (control === 'paused', both phase === 'paused' and E2E phase === 'building')
//      STILL render Resume and Stop (no Pause), and clicking Resume invokes onResume cleanly;
//      stopped builds STILL render Resume (no Stop, no Pause); pending states disable overlapping clicks.
//   3. Flag/shell gates: enabled=false renders nothing; V4+CHAT-CLEAN renders nothing (CHAT-CLEAN intact);
//      V4 without CHAT-CLEAN and Classic shell both render Stop-only (active) and Resume+Stop (paused).
//   4. AST-extracted app/builder/page.tsx buildNarrationApi.control exposes strictly {enabled, onResume, onStop}
//      with ZERO onPause / sendBuildControl('pause') / markNarrationControl('pause_requested'), while preserving
//      Stop and Resume end-to-end through the real WebSocket + narration hooks + StageRibbon + PauseStopControl.
//   5. Negative controls (6 in-memory mutants) are each caught RED.
//   6. studio-028-stop-only-strip.mjs recovers pre/join-studio-2 (bd57f184) byte-for-byte for both files,
//      preserves unrelated edits verbatim, and throws ERR_ASSERTION on 0-match drift or 2-match duplication.
//
// Run: node scripts/test-order-stop-only-028.mjs
process.env.NODE_ENV = 'production'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import net from 'node:net'
import dns from 'node:dns'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { installHostNetworkGuard, createEnvironment } from './studio-chat-harness/fake-env.mjs'
import { createModuleLoader } from './studio-chat-harness/module-loader.mjs'
import { esmPackages, lucideStub } from './studio-chat-harness/esm-packages.mjs'
import { PROFILES, BASE_ENV } from './studio-chat-harness/profiles.mjs'
import { Root, hostNodes, textOf } from './studio-chat-harness/mini-react.mjs'
import { runBuildResumeTranscript } from './studio-chat-harness/build-resume-transcript.mjs'
import * as pageExtract from './studio-chat-harness/page-extract.mjs'
import {
  STOP_ONLY_028_CONTROL,
  STOP_ONLY_028_PAGE,
  STOP_ONLY_028_FILES,
  STOP_ONLY_028_PAIRS,
  stripStopOnly028,
} from './studio-028-stop-only-strip.mjs'
import { stripBuildGuard054 } from './studio-054-build-guard-strip.mjs'
import { undo046BrandOwner } from './studio-046-brand-owner-strip.mjs'
import { stripStopCapability057 } from './studio-057-stop-capability-strip.mjs'
import { stripRealLimit051Later } from './studio-051-real-limit-strip.mjs'
import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const release = installHostNetworkGuard(net, dns)

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (error) {
    failed += 1
    console.log(`  FAIL ${label}\n       ${String(error?.message ?? error).split('\n').join('\n       ')}`)
  }
}

const passChildren = ({ children }) => children ?? null
const MOTION_PROPS = new Set(['initial', 'animate', 'exit', 'transition', 'variants', 'layout', 'layoutId', 'whileHover', 'whileTap', 'custom'])
function framerMotionStub() {
  const cache = new Map()
  const motion = new Proxy({}, {
    get(_target, tag) {
      if (typeof tag !== 'string') return undefined
      if (!cache.has(tag)) {
        cache.set(tag, ({ children, ...props }) =>
          React.createElement(tag, Object.fromEntries(Object.entries(props).filter(([key]) => !MOTION_PROPS.has(key))), children))
      }
      return cache.get(tag)
    },
  })
  return { __esModule: true, AnimatePresence: passChildren, motion, useReducedMotion: () => true }
}
function alertDialogStub() {
  let latestOnOpenChange = () => {}
  const CancelButton = ({ children, onClick }) =>
    React.createElement('button', {
      type: 'button',
      'data-test-dialog': 'cancel',
      onClick: event => { onClick?.(event); latestOnOpenChange(false) },
    }, children)
  const ActionButton = ({ children, onClick }) =>
    React.createElement('button', { type: 'button', 'data-test-dialog': 'action', onClick }, children)
  return {
    __esModule: true,
    AlertDialog: ({ open, onOpenChange, children }) => {
      latestOnOpenChange = onOpenChange || (() => {})
      return open ? React.createElement('div', { role: 'alertdialog' }, children) : null
    },
    AlertDialogContent: passChildren,
    AlertDialogHeader: passChildren,
    AlertDialogFooter: passChildren,
    AlertDialogTitle: ({ children }) => React.createElement('h2', null, children),
    AlertDialogDescription: ({ children }) => React.createElement('p', null, children),
    AlertDialogCancel: CancelButton,
    AlertDialogAction: ActionButton,
  }
}

async function createWorld({ shell = true, chatClean = false, buildErrorState = false, pausedLabel = false, overrides = {} } = {}) {
  const processEnv = {
    ...BASE_ENV,
    ...(shell ? PROFILES.studio : PROFILES.classic),
    NEXT_PUBLIC_BUILD_NARRATION: 'true',
    NEXT_PUBLIC_BUILD_CONTROL: 'true',
    ...(chatClean ? { NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'true' } : { NEXT_PUBLIC_STUDIO_CHAT_CLEAN: 'false' }),
    ...(buildErrorState ? { NEXT_PUBLIC_STUDIO_BUILD_ERROR_STATE: 'true' } : { NEXT_PUBLIC_STUDIO_BUILD_ERROR_STATE: 'false' }),
    ...(pausedLabel ? { NEXT_PUBLIC_STUDIO_PAUSED_LABEL: 'true' } : { NEXT_PUBLIC_STUDIO_PAUSED_LABEL: 'false' }),
  }
  const env = createEnvironment({ processEnv })
  const fsReal = fs.readFileSync
  const hasOverrides = Object.keys(overrides).length > 0
  if (hasOverrides) {
    fs.readFileSync = function patchedRead(file, ...rest) {
      const rel = typeof file === 'string' ? path.relative(repo, file) : null
      if (rel && rel in overrides) return overrides[rel]
      return fsReal.call(fs, file, ...rest)
    }
  }
  try {
    const loader = createModuleLoader({
      root: repo,
      globals: env.globals,
      stubs: {
        ...(await esmPackages(repo)),
        react: React,
        'lucide-react': lucideStub(React),
        'framer-motion': framerMotionStub(),
      },
      fileStubs: {
        'components/ui/alert-dialog': alertDialogStub(),
      },
    })
    return {
      PauseStopControl: loader.load(STOP_ONLY_028_CONTROL).PauseStopControl,
      StageRibbon: loader.load('components/build-narration/stage-ribbon.tsx').StageRibbon,
      heuristics: loader.load('lib/build-narration-heuristics.ts'),
    }
  } finally {
    if (hasOverrides) fs.readFileSync = fsReal
  }
}

const buttonsOfMarkup = markup =>
  [...markup.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map(m => m[1].replace(/<[^>]*>/g, '').trim())

const mountComponent = (Component, initialProps) => {
  let currentProps = { ...initialProps }
  const root = new Root()
  const render = () => {
    root.setElement(React.createElement(Component, currentProps))
    root.flush()
  }
  render()
  const hosts = () => (root.tree ? hostNodes(root.tree) : [])
  const buttons = () => hosts().filter(n => n.type === 'button')
  const controlButtons = () => buttons().filter(n => n.props?.['data-test-dialog'] === undefined)
  const dialogButtons = role => buttons().filter(n => n.props?.['data-test-dialog'] === role)
  const clickButton = node => {
    assert.ok(node, 'button exists')
    assert.ok(!node.props?.disabled, `button "${textOf(node).trim()}" is enabled`)
    node.props.onClick?.({ type: 'click', preventDefault() {}, stopPropagation() {} })
    root.flush()
  }
  return {
    hosts,
    buttons,
    controlButtons,
    dialogButtons,
    clickButton,
    rerender(nextProps) {
      currentProps = { ...currentProps, ...nextProps }
      render()
    },
    unmount() {
      root.unmount()
    },
  }
}

const readFile = rel => fs.readFileSync(path.join(repo, rel), 'utf8')

// ============================================================================
// 1. Real PauseStopControl across every NarrationControl state & interaction
// ============================================================================
console.log('1. PauseStopControl rendering & interactive behavior')

await check('running state: renders Stop (enabled) and ZERO Pause button or Pause text/icon', async () => {
  const { PauseStopControl } = await createWorld({ shell: true })
  const markup = renderToStaticMarkup(React.createElement(PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 2, slideCount: 8, onResume() {}, onStop() {},
  }))
  assert.ok(markup.includes('data-testid="bn-controls"'))
  assert.deepEqual(buttonsOfMarkup(markup), ['Stop'])
  assert.doesNotMatch(markup, /\bPause\b|Pausing…|data-lucide="pause"/i)
  assert.doesNotMatch(markup, /\bResume\b|Resuming…/)
  assert.ok(!markup.includes('disabled=""'), 'Stop button must be enabled while running')
})

await check('running state interactive: Stop opens confirm dialog, Keep building cancels, Confirm invokes onStop once', async () => {
  const { PauseStopControl } = await createWorld({ shell: true })
  let stops = 0
  let resumes = 0
  const m = mountComponent(PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 3, slideCount: 8,
    onResume: () => { resumes += 1 },
    onStop: () => { stops += 1 },
  })
  assert.deepEqual(m.controlButtons().map(n => textOf(n).trim()), ['Stop'])
  assert.equal(m.hosts().some(n => n.props?.role === 'alertdialog'), false)
  // Click Stop -> opens confirmation dialog
  m.clickButton(m.controlButtons()[0])
  assert.equal(m.hosts().some(n => n.props?.role === 'alertdialog'), true)
  const dialogText = m.hosts().filter(n => n.type === 'p').map(n => textOf(n)).join(' ')
  assert.ok(dialogText.includes('The 3 finished slides (of 8) will be kept'), dialogText)
  assert.equal(stops, 0)
  // Click Keep building -> closes without calling onStop
  m.clickButton(m.dialogButtons('cancel')[0])
  assert.equal(m.hosts().some(n => n.props?.role === 'alertdialog'), false)
  assert.equal(stops, 0)
  // Click Stop again, then confirm Stop -> calls onStop once
  m.clickButton(m.controlButtons()[0])
  m.clickButton(m.dialogButtons('action')[0])
  assert.equal(stops, 1)
  assert.equal(resumes, 0)
  assert.equal(m.hosts().some(n => n.props?.role === 'alertdialog'), false)
  m.unmount()
})

await check('running state with 0 slides done uses generic kept-progress copy in Stop confirm dialog', async () => {
  const { PauseStopControl } = await createWorld({ shell: true })
  const m = mountComponent(PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 0, slideCount: 5, onResume() {}, onStop() {},
  })
  m.clickButton(m.controlButtons()[0])
  const dialogText = m.hosts().filter(n => n.type === 'p').map(n => textOf(n)).join(' ')
  assert.ok(dialogText.includes('Progress so far will be kept'), dialogText)
  m.unmount()
})

await check('already-paused build (control=paused): renders Resume AND Stop (no Pause), clicking Resume calls onResume, Stop still confirms & calls onStop', async () => {
  const { PauseStopControl } = await createWorld({ shell: true })
  const markup = renderToStaticMarkup(React.createElement(PauseStopControl, {
    enabled: true, control: 'paused', slidesDone: 2, slideCount: 6, onResume() {}, onStop() {},
  }))
  assert.deepEqual(buttonsOfMarkup(markup), ['Resume', 'Stop'])
  assert.doesNotMatch(markup, /\bPause\b|Pausing…/)
  let resumes = 0
  let stops = 0
  const m = mountComponent(PauseStopControl, {
    enabled: true, control: 'paused', slidesDone: 2, slideCount: 6,
    onResume: () => { resumes += 1 },
    onStop: () => { stops += 1 },
  })
  const [resumeBtn, stopBtn] = m.controlButtons()
  assert.equal(textOf(resumeBtn).trim(), 'Resume')
  assert.equal(textOf(stopBtn).trim(), 'Stop')
  m.clickButton(resumeBtn)
  assert.equal(resumes, 1)
  assert.equal(stops, 0)
  // Stop on an already-paused build still opens confirm dialog and invokes onStop on confirm
  m.clickButton(stopBtn)
  assert.equal(m.hosts().some(n => n.props?.role === 'alertdialog'), true)
  m.clickButton(m.dialogButtons('action')[0])
  assert.equal(stops, 1)
  assert.equal(resumes, 1)
  m.unmount()
})

await check('stopped build (control=stopped): renders Resume (enabled), NO Stop, NO Pause; clicking Resume calls onResume', async () => {
  const { PauseStopControl } = await createWorld({ shell: true })
  let resumes = 0
  const m = mountComponent(PauseStopControl, {
    enabled: true, control: 'stopped', slidesDone: 4, slideCount: 8,
    onResume: () => { resumes += 1 },
    onStop() { throw new Error('onStop must not be invoked when stopped') },
  })
  assert.deepEqual(m.controlButtons().map(n => textOf(n).trim()), ['Resume'])
  m.clickButton(m.controlButtons()[0])
  assert.equal(resumes, 1)
  m.unmount()
})

await check('pending states (stop_requested, resume_requested, legacy pause_requested): never show Pause, disable overlapping clicks', async () => {
  const { PauseStopControl } = await createWorld({ shell: true })
  const stopReq = mountComponent(PauseStopControl, {
    enabled: true, control: 'stop_requested', slidesDone: 1, slideCount: 5, onResume() {}, onStop() {},
  })
  assert.deepEqual(stopReq.controlButtons().map(n => [textOf(n).trim(), Boolean(n.props.disabled)]), [['Stopping…', true]])
  stopReq.unmount()

  const resumeReq = mountComponent(PauseStopControl, {
    enabled: true, control: 'resume_requested', slidesDone: 1, slideCount: 5, onResume() {}, onStop() {},
  })
  assert.deepEqual(
    resumeReq.controlButtons().map(n => [textOf(n).trim(), Boolean(n.props.disabled)]),
    [['Resuming…', true], ['Stop', true]],
  )
  resumeReq.unmount()

  const legacyPauseReq = mountComponent(PauseStopControl, {
    enabled: true, control: 'pause_requested', slidesDone: 1, slideCount: 5, onResume() {}, onStop() {},
  })
  assert.deepEqual(
    legacyPauseReq.controlButtons().map(n => [textOf(n).trim(), Boolean(n.props.disabled)]),
    [['Stop', true]],
  )
  legacyPauseReq.unmount()
})

await check('flag and shell gates: enabled=false is null; V4+CHAT-CLEAN is null; Classic shell & V4 without CHAT-CLEAN render Stop-only', async () => {
  const v4 = await createWorld({ shell: true, chatClean: false })
  const v4Clean = await createWorld({ shell: true, chatClean: true })
  const classic = await createWorld({ shell: false, chatClean: false })
  const classicClean = await createWorld({ shell: false, chatClean: true })

  assert.equal(renderToStaticMarkup(React.createElement(v4.PauseStopControl, {
    enabled: false, control: 'running', slidesDone: 0, slideCount: 5, onResume() {}, onStop() {},
  })), '')
  assert.equal(renderToStaticMarkup(React.createElement(v4Clean.PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 0, slideCount: 5, onResume() {}, onStop() {},
  })), '', 'CHAT-CLEAN guard in V4 shell must stay intact')
  assert.deepEqual(buttonsOfMarkup(renderToStaticMarkup(React.createElement(classic.PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 0, slideCount: 5, onResume() {}, onStop() {},
  }))), ['Stop'])
  assert.deepEqual(buttonsOfMarkup(renderToStaticMarkup(React.createElement(classicClean.PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 0, slideCount: 5, onResume() {}, onStop() {},
  }))), ['Stop'], 'CHAT-CLEAN suppresses PauseStopControl only in V4 shell')
})

// ============================================================================
// 2. StageRibbon across every active build phase, quality level, and paused state
// ============================================================================
console.log('2. StageRibbon across every active phase, quality level & already-paused state')

await check('every active phase across all quality levels (auto/fast/balanced/best/max/standard/author) renders Stop and NO Pause', async () => {
  const { StageRibbon, heuristics } = await createWorld({ shell: true })
  const levels = ['auto', 'fast', 'balanced', 'best', 'max', 'standard', 'author']
  const activePhases = ['planning', 'strawman', 'awaiting_user', 'building', 'qa', 'finalizing']
  const T = 1_790_000_000_000
  const ghosts = [0, 1, 2, 3].map(index => ({ index, title: `Slide ${index + 1}`, points: [], slideType: null }))

  for (const level of levels) {
    for (const phase of activePhases) {
      let state = heuristics.narrationReducer(heuristics.initialNarrationState(), { type: 'strawman', ghosts, ts: T })
      state = heuristics.narrationReducer(state, {
        type: 'typed_phase',
        payload: { build_id: `bld_${level}_${phase}`, phase, label: `Building (${level}/${phase})`, slide_count: 4 },
        ts: T + 1,
      })
      const html = renderToStaticMarkup(React.createElement(StageRibbon, {
        narration: state,
        control: { enabled: true, onResume() {}, onStop() {} },
      }))
      assert.deepEqual(buttonsOfMarkup(html), ['Stop'], `${level}/${phase} must show Stop only`)
      assert.doesNotMatch(html, />Pause<|>Pausing…<|data-lucide="pause"/, `${level}/${phase} must have no Pause`)
    }
  }
})

await check('already-paused builds (typed paused, typed_sync paused, E2E paused+building) render Resume + Stop and NO Pause in both shells', async () => {
  const T = 1_790_000_000_000
  const ghosts = [0, 1, 2, 3, 4].map(index => ({ index, title: `Slide ${index + 1}`, points: [], slideType: null }))
  for (const shell of [true, false]) {
    for (const pausedLabel of [false, true]) {
      const { StageRibbon, heuristics } = await createWorld({ shell, pausedLabel })
      const R = heuristics.narrationReducer
      const init = heuristics.initialNarrationState
      const running = R(R(init(), { type: 'strawman', ghosts, ts: T }), {
        type: 'typed_phase', payload: { build_id: 'b_paused', phase: 'building', label: 'Building your slides…', slide_count: 5 }, ts: T + 1,
      })
      const typedPaused = R(running, { type: 'typed_phase', payload: { build_id: 'b_paused', phase: 'paused', label: 'Paused', slide_count: 5 }, ts: T + 2 })
      const syncedPaused = R(init(), { type: 'typed_sync', buildState: { build_id: 'b_sync', phase: 'paused', slide_count: 5, slides: { 0: 'built', 1: 'pending' } }, ts: T + 2 })
      const e2ePausedBuilding = R(typedPaused, { type: 'status', status: 'thinking', text: 'Composing 5 slides (v2 path)...', ts: T + 3 })

      for (const [name, state] of [['typedPaused', typedPaused], ['syncedPaused', syncedPaused], ['e2ePausedBuilding', e2ePausedBuilding]]) {
        const html = renderToStaticMarkup(React.createElement(StageRibbon, {
          narration: state,
          control: { enabled: true, onResume() {}, onStop() {} },
        }))
        assert.deepEqual(buttonsOfMarkup(html), ['Resume', 'Stop'], `shell=${shell} pausedLabel=${pausedLabel} ${name}`)
        assert.doesNotMatch(html, />Pause<|>Pausing…</, `${name} must not render Pause`)
      }
    }
  }
})

// ============================================================================
// 3. app/builder/page.tsx AST-extracted buildNarrationApi wiring & E2E replay
// ============================================================================
console.log('3. app/builder/page.tsx buildNarrationApi wiring & real hook E2E replay')

await check('page.tsx AST buildNarrationApi.control passes NO onPause and preserves onResume + onStop cleanly', () => {
  const pageFile = path.join(repo, STOP_ONLY_028_PAGE)
  const rawPage = ts.createSourceFile(pageFile, stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, stripManualGeometry111R2Later(STOP_ONLY_028_PAGE, fs.readFileSync(pageFile, 'utf8')))), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  assert.equal(rawPage.parseDiagnostics.length, 0, 'raw app/builder/page.tsx parses cleanly')
  const area = pageExtract.jsxAttributes(rawPage, 'PresentationArea')
  assert.ok(area.buildNarrationApi?.node, '<PresentationArea buildNarrationApi> exists in raw app/builder/page.tsx')
  const buildNarrationApi = pageExtract.compile(area.buildNarrationApi.node, rawPage, 'page.<PresentationArea buildNarrationApi>')
  const sent = []
  const marked = []
  let nextReq = 1
  const api = buildNarrationApi({
    effectiveBuildNarrationEnabled: true,
    pinNarrationSlide() {},
    features: { buildControlEnabled: true },
    sendBuildControl(action, buildId) {
      const id = `req_${nextReq++}`
      sent.push({ action, buildId, id })
      return id
    },
    buildNarration: { buildId: 'bld_028' },
    markNarrationControl(control, buildId, requestId) {
      marked.push({ control, buildId, requestId })
    },
  })
  assert.ok(api && api.control)
  assert.deepEqual(Object.keys(api.control).sort(), ['enabled', 'onResume', 'onStop'])
  assert.equal('onPause' in api.control, false, 'onPause must be removed from page.tsx buildNarrationApi.control')
  assert.equal(api.control.enabled, true)

  api.control.onStop()
  api.control.onResume()
  assert.deepEqual(sent, [
    { action: 'stop', buildId: 'bld_028', id: 'req_1' },
    { action: 'resume', buildId: 'bld_028', id: 'req_2' },
  ])
  assert.deepEqual(marked, [
    { control: 'stop_requested', buildId: 'bld_028', requestId: 'req_1' },
    { control: 'resume_requested', buildId: 'bld_028', requestId: 'req_2' },
  ])

  // When sendBuildControl returns null or buildId is null, markNarrationControl is not called and undefined is passed
  const nullSent = []
  const nullMarked = []
  const apiNull = buildNarrationApi({
    effectiveBuildNarrationEnabled: true,
    pinNarrationSlide() {},
    features: { buildControlEnabled: true },
    sendBuildControl(action, buildId) { nullSent.push({ action, buildId }); return null },
    buildNarration: { buildId: null },
    markNarrationControl(...args) { nullMarked.push(args) },
  })
  apiNull.control.onStop()
  apiNull.control.onResume()
  assert.deepEqual(nullSent, [{ action: 'stop', buildId: undefined }, { action: 'resume', buildId: undefined }])
  assert.deepEqual(nullMarked, [])
})

await check('source contract: pause-stop-control.tsx and page.tsx contain zero Pause trigger code while keeping CHAT-CLEAN & Resume/Stop', () => {
  const controlSrc = readFile(STOP_ONLY_028_CONTROL)
  const pageSrc = readFile(STOP_ONLY_028_PAGE)
  assert.doesNotMatch(controlSrc, /\bonPause\b/)
  assert.doesNotMatch(controlSrc, /\bPause\b/)
  assert.doesNotMatch(controlSrc, /Pausing…/)
  assert.match(controlSrc, /NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process\.env\.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true'\) return null/)
  assert.match(controlSrc, /\(paused \|\| stopped \|\| resuming\)/)
  assert.match(controlSrc, /onClick=\{onResume\}/)
  assert.match(controlSrc, /onStop\(\)/)

  assert.doesNotMatch(pageSrc, /\bonPause\b/)
  assert.doesNotMatch(pageSrc, /sendBuildControl\s*\(\s*['"]pause['"]/)
  assert.doesNotMatch(pageSrc, /markNarrationControl\s*\(\s*['"]pause_requested['"]/)
  assert.match(pageSrc, /sendBuildControl\s*\(\s*['"]resume['"]/)
  assert.match(pageSrc, /sendBuildControl\s*\(\s*['"]stop['"]/)
})

await check('end-to-end real WS + narration + page.tsx wiring + StageRibbon: active Stop->Resume AND already-paused Resume & Stop', async () => {
  const mkFrame = (id, type, payload) => ({
    message_id: id, session_id: 'synthetic-028', timestamp: '2027-01-01T11:30:00.000Z', type, role: 'assistant', payload,
  })
  const syntheticFixture = {
    name: 'piece-028-stop-only',
    session: { id: 'synthetic-028', userId: 'synthetic-user-028' },
    frames: {
      start_building: [
        mkFrame('m1', 'build_phase', { build_id: 'bld_028_a', phase: 'planning', label: 'Planning…', slide_count: null, slides_done: 0 }),
        mkFrame('m2', 'build_phase', { build_id: 'bld_028_a', phase: 'building', label: 'Building your slides…', slide_count: 4, slides_done: 0 }),
        mkFrame('m3', 'slide_built', { build_id: 'bld_028_a', session_id: 'synthetic-028', presentation_id: 'pres_028', slide_index: 0, slide_count: 4 }),
      ],
      stop_ack: [
        mkFrame('m4', 'build_phase', { build_id: 'bld_028_a', phase: 'stopped', label: 'Stopped — your progress is saved', slide_count: 4, slides_done: 1 }),
      ],
      resume_ack: [
        mkFrame('m5', 'build_phase', { build_id: 'bld_028_a', phase: 'building', label: 'Resuming your build…', slide_count: 4, slides_done: 1 }),
      ],
      already_paused_sync: [
        mkFrame('m6', 'sync_response', {
          session_id: 'synthetic-028',
          build_state: { build_id: 'bld_028_paused', phase: 'paused', slide_count: 5, slides: { 0: 'built', 1: 'built', 2: 'pending', 3: 'pending', 4: 'pending' } },
        }),
      ],
      already_paused_resume_ack: [
        mkFrame('m7', 'build_phase', { build_id: 'bld_028_paused', phase: 'building', label: 'Resuming your build…', slide_count: 5, slides_done: 2 }),
      ],
      already_paused_stop_ack: [
        mkFrame('m8', 'build_phase', { build_id: 'bld_028_paused', phase: 'stopped', label: 'Stopped — your progress is saved', slide_count: 5, slides_done: 2 }),
      ],
    },
    scenarios: {
      active_stop_then_resume: [
        { op: 'ensureConnected' },
        { op: 'open' },
        { op: 'frames', from: 'start_building' },
        { op: 'expect', label: 'running has Stop and no Pause', off: { phase: 'building', ribbon: true, button: 'Stop', noButton: 'Pause' } },
        { op: 'checkpoint', label: 'running' },
        { op: 'click', text: 'Stop' },
        { op: 'confirm' },
        { op: 'ack', from: 'stop_ack', index: 0 },
        { op: 'expect', label: 'stopped has Resume and no Stop', off: { phase: 'stopped', ribbon: true, button: 'Resume', noButton: 'Stop' } },
        { op: 'checkpoint', label: 'stopped' },
        { op: 'click', text: 'Resume' },
        { op: 'ack', from: 'resume_ack', index: 0 },
        { op: 'expect', label: 'resumed has Stop and no Pause', off: { phase: 'building', ribbon: true, button: 'Stop', noButton: 'Pause' } },
        { op: 'checkpoint', label: 'resumed' },
      ],
      already_paused_resume: [
        { op: 'ensureConnected' },
        { op: 'open' },
        { op: 'frames', from: 'already_paused_sync' },
        { op: 'expect', label: 'already paused has Resume', off: { phase: 'paused', ribbon: true, button: 'Resume', noButton: 'Pause' } },
        { op: 'checkpoint', label: 'already_paused' },
        { op: 'click', text: 'Resume' },
        { op: 'ack', from: 'already_paused_resume_ack', index: 0 },
        { op: 'expect', label: 'resumed from pause has Stop and no Pause', off: { phase: 'building', ribbon: true, button: 'Stop', noButton: 'Pause' } },
        { op: 'checkpoint', label: 'resumed_from_pause' },
      ],
      already_paused_stop: [
        { op: 'ensureConnected' },
        { op: 'open' },
        { op: 'frames', from: 'already_paused_sync' },
        { op: 'expect', label: 'already paused also allows Stop', off: { phase: 'paused', ribbon: true, button: 'Stop', noButton: 'Pause' } },
        { op: 'click', text: 'Stop' },
        { op: 'confirm' },
        { op: 'ack', from: 'already_paused_stop_ack', index: 0 },
        { op: 'expect', label: 'stopped after paused shows Resume only', off: { phase: 'stopped', ribbon: true, button: 'Resume', noButton: 'Stop' } },
        { op: 'checkpoint', label: 'stopped_from_pause' },
      ],
    },
  }

  const runActive = await runBuildResumeTranscript({ root: repo, fixture: syntheticFixture, scenario: 'active_stop_then_resume', flag: 'off', director: 'on' })
  assert.deepEqual(runActive.failures, [])
  assert.deepEqual(runActive.diagnostics.blockedNetwork, [])
  assert.deepEqual(runActive.diagnostics.uncaught, [])
  assert.deepEqual(runActive.controlRequests.map(r => r.action), ['stop', 'resume'])
  assert.deepEqual(runActive.checkpoints.find(c => c.label === 'running').view.buttons.map(b => b.text), ['Stop'])
  assert.deepEqual(runActive.checkpoints.find(c => c.label === 'stopped').view.buttons.map(b => b.text), ['Resume'])
  assert.deepEqual(runActive.checkpoints.find(c => c.label === 'resumed').view.buttons.map(b => b.text), ['Stop'])

  const runPausedResume = await runBuildResumeTranscript({ root: repo, fixture: syntheticFixture, scenario: 'already_paused_resume', flag: 'off', director: 'on' })
  assert.deepEqual(runPausedResume.failures, [])
  assert.deepEqual(runPausedResume.controlRequests.map(r => r.action), ['resume'])
  assert.deepEqual(runPausedResume.checkpoints.find(c => c.label === 'already_paused').view.buttons.map(b => b.text), ['Resume', 'Stop'])
  assert.deepEqual(runPausedResume.checkpoints.find(c => c.label === 'resumed_from_pause').view.buttons.map(b => b.text), ['Stop'])

  const runPausedStop = await runBuildResumeTranscript({ root: repo, fixture: syntheticFixture, scenario: 'already_paused_stop', flag: 'off', director: 'on' })
  assert.deepEqual(runPausedStop.failures, [])
  assert.deepEqual(runPausedStop.controlRequests.map(r => r.action), ['stop'])
  assert.deepEqual(runPausedStop.checkpoints.find(c => c.label === 'stopped_from_pause').view.buttons.map(b => b.text), ['Resume'])
})

// ============================================================================
// 4. Negative controls / mutants (in-memory only, zero disk writes)
// ============================================================================
console.log('4. Negative controls (mutants)')

const controlSource = readFile(STOP_ONLY_028_CONTROL)
const pageSource = stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, stripManualGeometry111R2Later(STOP_ONLY_028_PAGE, readFile(STOP_ONLY_028_PAGE))))

await check('mutant 1 caught: re-adding Pause button to PauseStopControl is rejected', async () => {
  const mutant = controlSource.replace(
    '{(paused || stopped || resuming) && (',
    '{!paused && !stopped && <button type="button">Pause</button>}\n      {(paused || stopped || resuming) && (',
  )
  assert.notEqual(mutant, controlSource)
  const { PauseStopControl } = await createWorld({ shell: true, overrides: { [STOP_ONLY_028_CONTROL]: mutant } })
  const buttons = buttonsOfMarkup(renderToStaticMarkup(React.createElement(PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 1, slideCount: 4, onResume() {}, onStop() {},
  })))
  assert.throws(() => assert.deepEqual(buttons, ['Stop']))
})

await check('mutant 2 caught: dropping paused from Resume visibility breaks already-paused Resume', async () => {
  const mutant = controlSource.replace('(paused || stopped || resuming)', '(stopped || resuming)')
  assert.notEqual(mutant, controlSource)
  const { PauseStopControl } = await createWorld({ shell: true, overrides: { [STOP_ONLY_028_CONTROL]: mutant } })
  const buttons = buttonsOfMarkup(renderToStaticMarkup(React.createElement(PauseStopControl, {
    enabled: true, control: 'paused', slidesDone: 1, slideCount: 4, onResume() {}, onStop() {},
  })))
  assert.throws(() => assert.deepEqual(buttons, ['Resume', 'Stop']))
})

await check('mutant 3 caught: dropping Stop button during running is rejected', async () => {
  const mutant = controlSource.replace('{!stopped && (', '{false && !stopped && (')
  assert.notEqual(mutant, controlSource)
  const { PauseStopControl } = await createWorld({ shell: true, overrides: { [STOP_ONLY_028_CONTROL]: mutant } })
  const buttons = buttonsOfMarkup(renderToStaticMarkup(React.createElement(PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 1, slideCount: 4, onResume() {}, onStop() {},
  })))
  assert.throws(() => assert.deepEqual(buttons, ['Stop']))
})

await check('mutant 4 caught: re-adding onPause to page.tsx is caught by source check', () => {
  const mutant = pageSource.replace(
    '                      onResume: () => {',
    "                      onPause: () => { sendBuildControl('pause') },\n                      onResume: () => {",
  )
  assert.notEqual(mutant, pageSource)
  assert.throws(() => assert.doesNotMatch(mutant, /\bonPause\b/))
})

await check('mutant 5 caught: dropping onResume from page.tsx buildNarrationApi.control breaks Resume contract', () => {
  const target = "                      onResume: () => {\n                        const requestId = sendBuildControl('resume', buildNarration.buildId ?? undefined)"
  const mutant = pageSource.replace(
    target,
    "                      onResume: () => {\n                        const requestId = sendBuildControl('stop', buildNarration.buildId ?? undefined)",
  )
  assert.notEqual(mutant, pageSource)
  const start = mutant.indexOf('buildNarrationApi={')
  const controlBlock = mutant.slice(start, mutant.indexOf('onApiReady=', start))
  assert.throws(() => assert.match(controlBlock, /sendBuildControl\s*\(\s*['"]resume['"]/))
})

await check('mutant 6 caught: removing CHAT-CLEAN guard in PauseStopControl is rejected', async () => {
  const mutant = controlSource.replace(
    "if (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true') return null // CHAT-CLEAN: one stop concept; the composer's Send <-> Stop and the slim Continue bar replace these\n",
    '',
  )
  assert.notEqual(mutant, controlSource)
  const { PauseStopControl } = await createWorld({ shell: true, chatClean: true, overrides: { [STOP_ONLY_028_CONTROL]: mutant } })
  const html = renderToStaticMarkup(React.createElement(PauseStopControl, {
    enabled: true, control: 'running', slidesDone: 1, slideCount: 4, onResume() {}, onStop() {},
  }))
  assert.throws(() => assert.equal(html, ''))
})

// ============================================================================
// 5. studio-028-stop-only-strip.mjs exact-once recovery & drift/duplicate RED
// ============================================================================
console.log('5. studio-028-stop-only-strip.mjs exact recovery & drift/duplicate proofs')

await check('stripStopOnly028 recovers pre/join-studio-2 (bd57f184) byte-for-byte for both product files', () => {
  const baseCommit = 'bd57f1848d905888092839ace0a77f4b85b9231f'
  for (const rel of STOP_ONLY_028_FILES) {
    const baseText = execFileSync('git', ['show', `${baseCommit}:${rel}`], { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 26 })
    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel))))))
    const peeled = stripStopOnly028(rel, after028)
    assert.equal(peeled, baseText, `${rel} must recover bd57f184 byte-for-byte`)
    // Unrelated edits outside 028 hunks are preserved verbatim (so comparison against base catches them RED)
    const edited = `${after028}\n// unrelated-edit-sentinel\n`
    assert.notEqual(stripStopOnly028(rel, edited), baseText, `${rel}: unrelated edit must not be hidden`)
    assert.ok(stripStopOnly028(rel, edited).endsWith('\n// unrelated-edit-sentinel\n'))
    // Re-applying fails RED (exact 1 match required)
    assert.throws(() => stripStopOnly028(rel, peeled), { code: 'ERR_ASSERTION' })
  }
  assert.equal(stripStopOnly028('lib/unrelated.ts', 'hello'), 'hello')
})

await check('every hunk in STOP_ONLY_028_PAIRS throws ERR_ASSERTION on 0-match drift and on 2-match duplication', () => {
  for (const [rel, pairs] of Object.entries(STOP_ONLY_028_PAIRS)) {
    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel))))))
    for (const [after, _before, label] of pairs) {
      const mid = Math.max(1, Math.floor(after.length / 2))
      const broken = `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`
      const drifted = current.replace(after, () => broken)
      assert.notEqual(drifted, current, `${rel} :: ${label} drift setup must change text`)
      assert.throws(
        () => stripStopOnly028(rel, drifted),
        { code: 'ERR_ASSERTION' },
        `${rel} :: ${label} drift must fail`,
      )
      const duplicated = `${current}\n${after}`
      assert.throws(
        () => stripStopOnly028(rel, duplicated),
        { code: 'ERR_ASSERTION' },
        `${rel} :: ${label} duplicate must fail`,
      )
    }
  }
})

release()
console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
