// OWNER-G (CA2-231 / COMP-4 / AV-G7):
// Unit, component, grounded Q&A lifecycle, live-voice allowlist, refusal copy,
// presenter-vs-helper arbitration, WCAG contrast, CF-S8 strip, ownership fence,
// and deliberate mutant proof for Companion as Published-Deck Q&A Helper.
// Run: node lib/studio-comp4-helper-qa.test.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import React from 'react'
import * as jsx from 'react/jsx-runtime'
import ts from 'typescript'
import {
  STUDIO_COMP4_HELPER_BASE_COMMIT,
  STUDIO_COMP4_HELPER_ENV_BLOCK,
  STUDIO_COMP4_HELPER_SCOPE_FILES,
  stripStudioComp4Helper,
} from '../scripts/studio-comp4-helper-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_STRIPS,
  stripLaterChanges,
} from '../scripts/studio-later-changes.mjs'

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

const LIB_REL = 'lib/studio-comp4-helper-qa.ts'
const UI_REL = 'components/publish/companion-qa-helper.tsx'
const CSS_REL = 'components/publish/companion-qa-helper.css'
const PANEL_REL = 'components/published-qa-panel.tsx'
const PANEL_SRC = fs.readFileSync(path.join(ROOT, PANEL_REL), 'utf8')
const VIEWER_REL = 'components/published-viewer.tsx'
const ENV_REL = '.env.example'
const REGISTRY_REL = 'scripts/studio-later-changes.mjs'

const LIB_SRC = fs.readFileSync(path.join(ROOT, LIB_REL), 'utf8')
const UI_SRC = fs.readFileSync(path.join(ROOT, UI_REL), 'utf8')
const CSS_SRC = fs.readFileSync(path.join(ROOT, CSS_REL), 'utf8')
const VIEWER_SRC = fs.readFileSync(path.join(ROOT, VIEWER_REL), 'utf8')

// Refuse accidental real network calls in offline proof.
globalThis.fetch = () => {
  throw new Error('Unexpected real network call in offline COMP-4 proof')
}

let passed = 0
const failed = []

async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed.push(label)
    console.error(`FAIL ${label}: ${err?.stack?.split('\n').slice(0, 4).join(' | ') ?? err}`)
  }
}

class SwapError extends Error {}

function swapOnce(src, target, replacement) {
  const parts = src.split(target)
  if (parts.length !== 2) {
    throw new SwapError(`Expected 1 match for ${JSON.stringify(target.slice(0, 80))}, got ${parts.length - 1}`)
  }
  return parts[0] + replacement + parts[1]
}

let mutantsCaught = 0
const mutantsMissed = []

async function mutant(label, fn) {
  try {
    await fn()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (err) {
    if (err instanceof SwapError || err?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(`MISSED mutant ${label}: ${String(err?.message ?? err).slice(0, 140)}`)
    } else {
      mutantsCaught++
      console.log(`CAUGHT mutant ${label}`)
    }
  }
}

function makeMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null
    },
    setItem(key, value) {
      map.set(key, String(value))
    },
  }
}

function createHarness({
  env = {}, libOverride, uiOverride, viewerOverride, panelOverride,
  storageInitial = {}, storageDenied = false, initialCookie = '', fetcher,
} = {}) {
  const storage = makeMemoryStorage(storageInitial)
  const fetchCalls = []
  const timers = new Map()
  let clock = 0
  let timerId = 0
  const document = { cookie: initialCookie, addEventListener() {}, removeEventListener() {} }
  let active = null

  const reactStub = {
    ...React,
    useState: (initial) => active.useState(initial),
    useRef: (initial) => active.useRef(initial),
    useEffect: (fn, deps) => active.effect(fn, deps),
    useMemo: (fn, deps) => active.memo(fn, deps),
    useCallback: (fn, deps) => active.memo(() => fn, deps),
  }

  const stubs = {
    react: reactStub,
    'react/jsx-runtime': jsx,
    'next/link': 'a',
    'react-markdown': 'fixture-markdown',
    'remark-gfm': () => {},
    '@/components/published-presenter': { PublishedPresenter: 'fixture-presenter' },
    '@/components/publish/floating-presenter-tile': { FloatingPresenterTile: 'fixture-tile' },
    '@/components/ui/dropdown-menu': new Proxy({}, { get: (_, name) => 'fixture-' + String(name) }),
    'lucide-react': new Proxy({}, { get: (_, name) => 'icon-' + String(name) }),
  }

  const context = vm.createContext({
    console,
    Math,
    Number,
    Object,
    Array,
    String,
    Boolean,
    JSON,
    Promise,
    Error,
    encodeURIComponent,
    process: { env: { ...env } },
    AbortController,
    Date: class extends Date { static now() { return clock } },
    setTimeout(fn, delay) {
      timers.set(++timerId, { fn, at: clock + delay })
      return timerId
    },
    clearTimeout(id) { timers.delete(id) },
    document,
    window: {
      location: { protocol: 'https:' },
      addEventListener() {},
      removeEventListener() {},
      get localStorage() {
        if (storageDenied) throw new Error('Storage denied')
        return storage
      },
    },
    fetch: async (url, options) => {
      fetchCalls.push({ url, options })
      if (!fetcher) throw new Error('No mock fetcher provided')
      return fetcher(url, options)
    },
  })

  const cache = new Map()
  function load(rel) {
    if (cache.has(rel)) return cache.get(rel).exports
    let src
    if (rel === LIB_REL && libOverride !== undefined) src = libOverride
    else if (rel === UI_REL && uiOverride !== undefined) src = uiOverride
    else if (rel === VIEWER_REL && viewerOverride !== undefined) src = viewerOverride
    else if (rel === PANEL_REL && panelOverride !== undefined) src = panelOverride
    else src = fs.readFileSync(path.join(ROOT, rel), 'utf8')

    const mod = { exports: {} }
    cache.set(rel, mod)
    const out = ts.transpileModule(src, {
      fileName: rel,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    }).outputText

    const req = (name) => {
      if (name in stubs) return stubs[name]
      if (name.endsWith('.css')) return {}
      if (name.startsWith('@/')) {
        const base = name.slice(2)
        const target = fs.existsSync(path.join(ROOT, base + '.ts')) ? base + '.ts' : base + '.tsx'
        return load(target)
      }
      throw new Error(`Unexpected require ${name} from ${rel}`)
    }

    vm.runInContext(`(function(module,exports,require){${out}\n})`, context, { filename: rel })(
      mod,
      mod.exports,
      req,
    )
    return mod.exports
  }

  function nodes(tree) {
    if (!tree) return []
    if (Array.isArray(tree)) return tree.flatMap(nodes)
    if (typeof tree !== 'object') return []
    return [tree, ...nodes(tree.props?.children)]
  }

  function textOf(tree) {
    if (tree == null || typeof tree === 'boolean') return ''
    if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
    if (Array.isArray(tree)) return tree.map(textOf).join(' ')
    if (typeof tree === 'object') return textOf(tree.props?.children)
    return ''
  }

  function mount(Component, initialProps) {
    let cursor = 0
    const slots = []
    const pending = []
    let dirty = false
    let props = initialProps
    let tree = null
    const same = (a, b) => a?.length === b?.length && a?.every((v, i) => Object.is(v, b[i]))
    const scope = {
      useState(init) {
        const i = cursor++
        if (!slots[i]) slots[i] = { value: typeof init === 'function' ? init() : init }
        return [
          slots[i].value,
          (upd) => {
            const val = typeof upd === 'function' ? upd(slots[i].value) : upd
            if (!Object.is(val, slots[i].value)) {
              slots[i].value = val
              dirty = true
            }
          },
        ]
      },
      useRef(init) {
        const i = cursor++
        if (!slots[i]) slots[i] = { current: init }
        return slots[i]
      },
      memo(fn, deps) {
        const i = cursor++
        if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { value: fn(), deps }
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

    function render(next = props) {
      props = next
      let loops = 0
      do {
        dirty = false
        cursor = 0
        active = scope
        tree = Component(props)
        while (pending.length) pending.shift()()
        active = null
        assert.ok(++loops < 20, 'Render loop detected')
      } while (dirty || pending.length)
      return tree
    }

    render()
    return {
      render,
      async settle() {
        for (let i = 0; i < 6; i++) {
          await new Promise((r) => setImmediate(r))
          if (dirty) render()
        }
      },
      get tree() {
        return tree
      },
      allNodes() {
        return nodes(tree)
      },
      text() {
        return textOf(tree)
      },
      find(fn) {
        return nodes(tree).find(fn)
      },
    }
  }

  function advance(milliseconds) {
    const target = clock + milliseconds
    while (true) {
      const next = [...timers].sort((a, b) => a[1].at - b[1].at)[0]
      if (!next || next[1].at > target) break
      timers.delete(next[0])
      clock = next[1].at
      next[1].fn()
    }
    clock = target
  }

  return { load, mount, storage, fetchCalls, document, advance }
}

async function runCoreLibChecks(opts = {}) {
  const hOff = createHarness({ ...opts, env: {} })
  const libOff = hOff.load(LIB_REL)

  // 1. Default-OFF switch
  assert.equal(libOff.STUDIO_COMP4_HELPER_QA_FLAG, 'NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED')
  assert.equal(libOff.STUDIO_COMP4_HELPER_QA_ENABLED, false)
  assert.equal(libOff.isStudioComp4HelperQaEnabled(undefined), false)
  assert.equal(libOff.isStudioComp4HelperQaEnabled('false'), false)
  assert.equal(libOff.isStudioComp4HelperQaEnabled('1'), false)
  assert.equal(libOff.isStudioComp4HelperQaEnabled('TRUE'), false)
  assert.equal(libOff.isStudioComp4HelperQaEnabled('true'), true)

  const hOn = createHarness({
    ...opts,
    env: { NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: 'true' },
  })
  const lib = hOn.load(LIB_REL)
  assert.equal(lib.STUDIO_COMP4_HELPER_QA_ENABLED, true)

  // 2. Triple-gate fail-closed (absent whenever ANY gate is false)
  for (const combo of [
    { flagEnabled: false, deckOptInEnabled: true, groundedQaEnabled: true },
    { flagEnabled: true, deckOptInEnabled: false, groundedQaEnabled: true },
    { flagEnabled: true, deckOptInEnabled: true, groundedQaEnabled: false },
    { flagEnabled: false, deckOptInEnabled: false, groundedQaEnabled: false },
  ]) {
    const st = lib.createGatedHelperState(combo)
    assert.equal(st.status, 'absent', `must fail closed for ${JSON.stringify(combo)}`)
  }
  const openState = lib.createGatedHelperState({
    flagEnabled: true,
    deckOptInEnabled: true,
    groundedQaEnabled: true,
  })
  assert.equal(openState.status, 'idle')

  // 3. Full AV-G7 state transitions (reusing OWNER-F's lib/avatar-helper-player.ts)
  const thinking = lib.reduceHelperPlayerState(openState, { type: 'question_submitted' })
  assert.equal(thinking.status, 'thinking')
  assert.equal(thinking.mouthMoving, false)
  assert.equal(thinking.audioPlaying, false)

  // Grounded answer -> idle (NEVER auto-plays audio!), canListen=true for live voice
  const answered = lib.reduceHelperPlayerState(thinking, {
    type: 'answer_received',
    grounded: true,
    refused: false,
    answerText: 'Q4 revenue grew 28% year over year.',
    voiceId: 'andrew',
  })
  assert.equal(answered.status, 'idle')
  assert.equal(answered.audioPlaying, false)
  assert.equal(answered.canListen, true)

  // Listen pressed with live voice -> speaking + pauses presenter narration
  const speaking = lib.reduceHelperPlayerState(answered, {
    type: 'listen_pressed',
    voiceId: 'andrew',
  })
  assert.equal(speaking.status, 'speaking')
  assert.equal(speaking.mouthMoving, true)
  assert.equal(speaking.audioPlaying, true)
  assert.equal(speaking.pausePresenterNarration, true)

  // Stop pressed -> idle, presenter stays paused
  const stopped = lib.reduceHelperPlayerState(speaking, { type: 'stop_pressed' })
  assert.equal(stopped.status, 'idle')
  assert.equal(stopped.mouthMoving, false)
  assert.equal(stopped.pausePresenterNarration, true)

  // Live voice allowlist vs narration-only fallback
  for (const v of ['andrew', 'ava', 'alloy']) {
    assert.equal(lib.canHelperSpeakVoice(v), true, `${v} must be live-answer voice`)
  }
  for (const v of ['heart', 'zephyr', 'narrator', '', null]) {
    assert.equal(lib.canHelperSpeakVoice(v), false, `${String(v)} must NOT be live-answer voice`)
  }
  const narrationOnlyAnswer = lib.reduceHelperPlayerState(thinking, {
    type: 'answer_received',
    grounded: true,
    refused: false,
    answerText: 'Cited answer text.',
    voiceId: 'heart',
  })
  assert.equal(narrationOnlyAnswer.canListen, false)
  const blockedListen = lib.reduceHelperPlayerState(narrationOnlyAnswer, {
    type: 'listen_pressed',
    voiceId: 'heart',
  })
  assert.equal(blockedListen.status, 'idle')

  // Presenter-vs-helper arbitration (AV-G7.9: 0 simultaneous moving companions)
  const arbSpeaking = lib.coordinateActiveCompanion({ presenterPlaying: true, helperSpeaking: true })
  assert.equal(arbSpeaking.presenterMotion, false)
  assert.equal(arbSpeaking.helperMotion, true)
  assert.equal(arbSpeaking.shouldPausePresenter, true)

  const arbIdle = lib.coordinateActiveCompanion({ presenterPlaying: true, helperSpeaking: false })
  assert.equal(arbIdle.presenterMotion, true)
  assert.equal(arbIdle.helperMotion, false)
  assert.equal(arbIdle.shouldPausePresenter, false)

  // 4. Existing /api/publish/[slug]/ask endpoint & payload parsing (grounded vs refusal)
  assert.equal(lib.publishedDeckAskEndpoint('q4-review'), '/api/publish/q4-review/ask')
  const parsedOk = lib.parsePublishedAskResponse({
    status: 'answered',
    answer: 'Revenue reached $12M in Q4.',
    citations: [{ kind: 'slide', label: 'Slide 4 · Revenue by quarter', slideNumber: 4 }],
  })
  assert.equal(parsedOk.grounded, true)
  assert.equal(parsedOk.refused, false)
  assert.equal(parsedOk.citations.length, 1)
  assert.equal(parsedOk.citations[0].slideNumber, 4)

  for (const uncovered of [
    { status: 'deferred', deferReason: 'not_in_deck' },
    { status: 'answered', grounded: false, answer: 'guess' },
    { status: 'refused' },
    null,
  ]) {
    const parsedRefusal = lib.parsePublishedAskResponse(uncovered)
    assert.equal(parsedRefusal.grounded, false)
    assert.equal(parsedRefusal.refused, true)
    assert.equal(parsedRefusal.answerText, lib.HELPER_REFUSAL_COPY)
    assert.equal(parsedRefusal.answerText, 'This deck does not cover that.')
    assert.deepEqual(plain(parsedRefusal.citations), [])
  }

  // 5. Per-deck opt-in defaults strictly false; reads both shared keys
  const emptyStore = makeMemoryStorage()
  assert.equal(lib.readDeckHelperOptIn(emptyStore, 'deck-1'), false)
  const storeOptIn = makeMemoryStorage({
    'deckster.comp3.deckOptIn.v1': JSON.stringify({
      'deck-1': { presenterEnabled: false, helperEnabled: true },
      'deck-2': { presenterEnabled: true, helperEnabled: false },
    }),
  })
  assert.equal(lib.readDeckHelperOptIn(storeOptIn, 'deck-1'), true)
  assert.equal(lib.readDeckHelperOptIn(storeOptIn, 'deck-2'), false)
  const storeLegacy = makeMemoryStorage({
    'deckster.comp3.deckPresenter.v1': JSON.stringify({
      'deck-3': { helperEnabled: true },
    }),
  })
  assert.equal(lib.readDeckHelperOptIn(storeLegacy, 'deck-3'), true)

  // 5b. DEFECT-1: single Q&A slot ownership (PublishedQaPanel vs CompanionQaHelper never render side-by-side)
  assert.equal(lib.shouldUseCompanionQaHelper(false, true, 'deck-1', storeOptIn), false)
  assert.equal(lib.shouldUseCompanionQaHelper(true, false, 'deck-1', storeOptIn), false)
  assert.equal(lib.shouldUseCompanionQaHelper(true, true, 'deck-2', storeOptIn), false)
  assert.equal(lib.shouldUseCompanionQaHelper(true, true, 'deck-1', storeOptIn), true)

  // 6. Privacy (DEFECT-2): never leak private pack IDs (pack_*, u-<id>) or .png/.webp/.json filenames
  assert.equal(lib.safeCompanionDisplayName('pack_private_9981'), 'Felix')
  assert.equal(lib.safeCompanionDisplayName('u-cmux1234567890abcd'), 'Felix')
  assert.equal(lib.safeCompanionDisplayName('private/avatar.png'), 'Felix')
  assert.equal(lib.safeCompanionDisplayName('portrait.webp'), 'Felix')
  assert.equal(lib.safeCompanionDisplayName('Maya'), 'Maya')

  // 7. WCAG >= 4.5:1 contrast across ALL light & dark token pairs
  for (const mode of ['light', 'dark']) {
    const t = lib.COMP4_CONTRAST_TOKENS[mode]
    assert.ok(lib.contrastRatio(t.panelFg, t.panelBg) >= 4.5, `${mode} panel fg/bg`)
    assert.ok(lib.contrastRatio(t.disclosureFg, t.panelBg) >= 4.5, `${mode} disclosure fg/bg`)
    assert.ok(lib.contrastRatio(t.badgeFg, t.badgeBg) >= 4.5, `${mode} badge fg/bg`)
    assert.ok(lib.contrastRatio(t.buttonFg, t.buttonBg) >= 4.5, `${mode} button fg/bg`)
    assert.ok(lib.contrastRatio(t.secondaryBtnFg, t.secondaryBtnBg) >= 4.5, `${mode} secondaryBtn fg/bg`)
    assert.ok(lib.contrastRatio(t.citationFg, t.citationBg) >= 4.5, `${mode} citation fg/bg`)
    assert.ok(lib.contrastRatio(t.refusalFg, t.refusalBg) >= 4.5, `${mode} refusal fg/bg`)
  }
}

const qaFixture = {
  slug: 'fixture-deck',
  title: 'Fixture deck',
  ownerName: 'Fixture publisher',
  layoutBaseUrl: 'https://layout.invalid',
  snapshotPresentationId: 'fixture',
  slideCount: 4,
  allowPdf: false,
  allowPptx: false,
  qaEnabled: true,
  initialFaq: [{
    id: 'faq-1',
    question: 'Approved FAQ question',
    answer: 'Approved answer',
    citations: [{ kind: 'slide', slideNumber: 4, label: 'Slide 4' }],
    provenanceLine: 'Background note',
    approvedBy: 'Fixture publisher',
  }],
}

async function runUiFlowChecks(opts = {}) {
  const key = 'deckster.comp3.deckOptIn.v1'
  const initialCookie = 'dq_fixture-deck=' + encodeURIComponent(JSON.stringify([
    { token: 'old-thread', questionId: 'thread-1', askedAt: '2026-01-01' },
  ]))
  const fetcher = async (url, request) => {
    if (url.startsWith('/api/narration/manifest?')) return { ok: false }
    if (url === '/api/avatar/playback/fixture-deck/frame/answer-felix.webp') {
      assert.equal(request.method, 'HEAD')
      assert.equal(request.cache, 'no-store')
      return { ok: true }
    }
    if (url === '/api/publish/fixture-deck/thread/old-thread') {
      return { ok: true, json: async () => ({ thread: {
        id: 'thread-1', question: 'Earlier viewer thread', answer: 'Earlier answer',
        citations: [], status: 'answered', answeredBy: null, awaitingOwner: false,
      } }) }
    }
    assert.equal(url, '/api/publish/fixture-deck/ask')
    assert.equal(request.method, 'POST')
    assert.deepEqual(JSON.parse(request.body), { question: 'What does the deck say?' })
    return { ok: true, json: async () => ({
      status: 'answered', answer: 'Cached answer', citations: [], provenanceLine: 'Background note',
    }) }
  }
  const cases = [
    { name: 'off', flag: 'false', storageInitial: { [key]: '{"fixture-deck":{"helperEnabled":true}}' } },
    { name: 'unopted', flag: 'true', storageInitial: { [key]: '{"different-deck":{"helperEnabled":true}}' } },
    { name: 'malformed', flag: 'true', storageInitial: { [key]: '{' } },
    { name: 'denied', flag: 'true', storageDenied: true },
    { name: 'FAQ only', flag: 'true', qaEnabled: false, storageInitial: { [key]: '{"fixture-deck":{"helperEnabled":true}}' } },
    { name: 'on', flag: 'true', storageInitial: { [key]: '{"fixture-deck":{"helperEnabled":true}}' } },
  ]
  for (const { name, flag, qaEnabled = true, ...storage } of cases) {
    const isOn = name === 'on'
    const harness = createHarness({
      ...opts, ...storage, initialCookie, fetcher,
      env: {
        NEXT_PUBLIC_STUDIO_COMP4_HELPER_QA_ENABLED: flag,
        NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
        NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: 'true',
      },
    })
    const { PublishedQaPanel } = harness.load(PANEL_REL)
    const { PublishedViewer } = harness.load(VIEWER_REL)
    const projection = ['on', 'off', 'FAQ only'].includes(name)
      ? { answer: true, present: false, name: 'Felix', voiceId: 'andrew', kind: 'stock' }
      : undefined
    const viewer = harness.mount(PublishedViewer, { ...qaFixture, qaEnabled, companion: projection })
    const toggle = viewer.find((n) => n.props?.title === (
      qaEnabled ? 'Ask a question about this deck' : 'Read answered questions'
    ))
    assert.ok(toggle, name)
    toggle.props.onClick()
    viewer.render()
    const panels = viewer.allNodes().filter((n) => n.type === PublishedQaPanel)
    assert.equal(panels.length, 1, 'viewer must mount the existing panel')
    assert.equal(panels[0].props.companion, flag === 'true' ? projection : undefined, name)

    const panel = harness.mount(PublishedQaPanel, panels[0].props)
    await panel.settle()
    const aside = panel.find((n) => n.type === 'aside')
    assert.ok(aside.props.className.includes('max-h-[55dvh]'))
    assert.equal(aside.props['data-studio-comp4-helper'], isOn ? 'header' : undefined)
    const text = panel.text()
    const elements = panel.allNodes()
    const faqPosition = elements.findIndex((n) => n.props?.children === 'Approved FAQ question')
    const threadPosition = elements.findIndex((n) => n.props?.question === 'Earlier viewer thread')
    assert.ok(faqPosition >= 0 && threadPosition > faqPosition, name)
    assert.equal(text.includes("AI answers on the owner's behalf"), isOn, name)
    assert.equal(panel.allNodes().filter((n) => n.props?.title === 'Close').length, 1)
    assert.equal(panel.find((n) => /^(Listen|Mute|Stop)$/.test(n.props?.['aria-label'] ?? '')), undefined)
    const composer = panel.find((n) => n.type === 'textarea')
    assert.equal(composer?.props.placeholder, qaEnabled ? (isOn ? 'Ask Felix' : 'Ask about this deck…') : undefined)
    if (isOn) assert.equal(composer.props['aria-label'], 'Ask Felix')
    assert.equal(harness.fetchCalls.filter(({ url }) => url.includes('/avatar/')).length, isOn ? 1 : 0)
    assert.equal(harness.fetchCalls.some(({ url }) => url.includes('/speak')), false)

    if (!isOn) continue
    const { CompanionQaHelper } = harness.load(UI_REL)
    const headers = panel.allNodes().filter((n) => n.type === CompanionQaHelper)
    assert.equal(headers.length, 1)
    const helper = harness.mount(CompanionQaHelper, headers[0].props)
    const chip = helper.find((n) => n.type === 'img')
    assert.equal(chip.props.src, '/api/avatar/playback/fixture-deck/frame/answer-felix.webp')
    assert.equal(chip.props.width, 40)
    assert.equal(helper.text().trim(), 'Felix')
    assert.equal(helper.find((n) => n.type === 'button'), undefined)
    panel.find((n) => n.props?.['aria-expanded'] === false).props.onClick()
    panel.render()
    const citationList = panel.find((n) => n.props?.citations?.[0]?.slideNumber === 4)
    assert.ok(citationList)
    const citation = harness.mount(citationList.type, citationList.props).find((n) => n.type === 'button')
    assert.ok(citation)
    citation.props.onClick()
    viewer.render()
    assert.ok(viewer.find((n) => n.type === 'iframe').props.src.endsWith('#/3'))

    composer.props.onChange({ target: { value: 'What does the deck say?' } })
    panel.render()
    const submit = panel.find((n) => n.props?.className?.includes('studio-published-qa-submit'))
    await submit.props.onClick()
    await panel.settle()
    assert.equal(harness.fetchCalls.filter(({ url }) => url.endsWith('/ask')).length, 1)
    assert.ok(panel.find((n) => n.props?.question === 'What does the deck say?'))
    assert.ok(panel.find((n) => n.props?.question === 'Earlier viewer thread'))
    panel.render({ ...panels[0].props, open: false })
    assert.equal(panel.tree, null)
    panel.render(panels[0].props)
    await panel.settle()
    assert.ok(panel.find((n) => n.props?.question === 'Earlier viewer thread'))
  }
}

await check('1. Core COMP-4 flag, triple-gate fail-closed, state machine, live voice, arbitration, refusal & WCAG contrast', async () => {
  await runCoreLibChecks()
})

await check('2. One published Q&A panel, stock header, preserved FAQ and earlier threads, citation navigation and unchanged ask request', async () => {
  await runUiFlowChecks()
})

await check('3. AV-G9 user-facing copy hygiene & CSS isolation', () => {
  const banned = /\b(viseme|TTS|endpoint|seed|preset|sprite|layered-face)\b/i
  const jsxTextMatches = UI_SRC.match(/>([^<{]+)</g) ?? []
  for (const chunk of jsxTextMatches) {
    assert.ok(!banned.test(chunk), `Forbidden internal copy in JSX: ${chunk}`)
  }
  assert.ok(CSS_SRC.includes('[data-studio-comp4-helper="header"]'))
  const { contrastRatio } = createHarness().load(LIB_REL)
  const disclosureColors = [...CSS_SRC.matchAll(/color: (#[0-9a-f]{6});/gi)].map((match) => match[1])
  const viewerCss = fs.readFileSync(path.join(ROOT, 'components/studio-published-viewer.css'), 'utf8')
  const panelColors = [...viewerCss.matchAll(/--spv-panel: (#[0-9a-f]{6});/gi)].map((match) => match[1])
  assert.equal(disclosureColors.length, 2)
  disclosureColors.forEach((color, i) => {
    assert.ok(contrastRatio(color, panelColors[i]) >= 4.5)
  })
})

await check('4. CF-S8 strip byte-identity, idempotency, stack safety & ownership fence', () => {
  const forbiddenFiles = [
    'lib/avatar-helper-player.ts',
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/avatar-lip-sync.ts',
    'lib/avatar-thinking-gaze.ts',
    'lib/studio-voice-call-ui.ts',
    'package.json',
    'pnpm-lock.yaml',
  ]
  for (const f of STUDIO_COMP4_HELPER_SCOPE_FILES) {
    assert.ok(!forbiddenFiles.includes(f), `Scope must not touch ${f}`)
    assert.ok(!f.startsWith('lib/studio/voice-v2/'), `Scope must not touch voice-v2: ${f}`)
    assert.ok(LATER_CHANGE_FILES.has(f), `Scope file missing from LATER_CHANGE_FILES: ${f}`)
  }

  const myIdx = LATER_STRIPS.indexOf(stripStudioComp4Helper)
  assert.ok(myIdx >= 0, 'stripStudioComp4Helper must be registered in LATER_STRIPS')
  const peelLaterPeers = (rel, text) => {
    let out = text
    for (let i = LATER_STRIPS.length - 1; i > myIdx; i--) {
      const fn = LATER_STRIPS[i]
      if (typeof fn === 'function') {
        const next = fn(rel, out)
        if (typeof next === 'string') out = next
      }
    }
    return out
  }

  for (const rel of [VIEWER_REL, PANEL_REL, ENV_REL, REGISTRY_REL, 'prisma/schema.prisma', 'app/p/[slug]/page.tsx']) {
    const baseText = execFileSync('git', ['show', `${STUDIO_COMP4_HELPER_BASE_COMMIT}:${rel}`], {
      cwd: ROOT,
      encoding: 'utf8',
    })
    const current = fs.readFileSync(path.join(ROOT, rel), 'utf8')
    const peeled = peelLaterPeers(rel, current)
    const stripped = stripStudioComp4Helper(rel, peeled)
    assert.equal(stripped, baseText, `stripStudioComp4Helper must restore ${rel} byte-for-byte`)
    assert.equal(stripStudioComp4Helper(rel, stripped), stripped, `stripStudioComp4Helper must be idempotent on ${rel}`)
  }

  assert.equal(
    stripLaterChanges(VIEWER_REL, VIEWER_SRC),
    stripLaterChanges(VIEWER_REL, stripStudioComp4Helper(VIEWER_REL, VIEWER_SRC)),
  )
  assert.ok(STUDIO_COMP4_HELPER_ENV_BLOCK.endsWith('\n'), 'ENV_BLOCK must end with newline')

  const diffFiles = execFileSync(
    'git',
    ['diff', '--name-only', STUDIO_COMP4_HELPER_BASE_COMMIT],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
  const unregistered = diffFiles.filter((f) => !LATER_CHANGE_FILES.has(f))
  assert.deepEqual(unregistered, [], `Unregistered diff files: ${unregistered.join(', ')}`)
})

await check('5. Published portrait revokes on the next failed authorization and expires by 60 seconds', async () => {
  for (const next of ['denied', 'hung']) {
    let attempts = 0
    const fixture = createHarness({
      fetcher: async () => {
        attempts++
        if (attempts === 1) return { ok: true }
        if (next === 'hung') return new Promise(() => {})
        return { ok: false }
      },
    })
    const { useCompanionPortrait } = fixture.load(UI_REL)
    const stock = { answer: true, present: false, kind: 'stock', name: 'Felix', voiceId: 'andrew' }
    const mounted = fixture.mount(() => useCompanionPortrait('fixture-deck', stock), {})
    await mounted.settle()
    assert.ok(mounted.tree?.src)
    fixture.advance(30_000)
    await mounted.settle()
    if (next === 'denied') {
      assert.equal(mounted.tree, null)
    } else {
      assert.ok(mounted.tree?.src)
      fixture.advance(30_000)
      await mounted.settle()
      assert.equal(mounted.tree, null)
    }
    assert.equal(attempts, 2)
  }
})

// ---- Deliberate Mutants (12 mutants) ----------------------------------------

await mutant('M1: flag defaults to true when unset', async () => {
  const m = swapOnce(LIB_SRC, "return raw === 'true'", "return raw !== 'false'")
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M2: triple-gate ignores deckOptInEnabled', async () => {
  const m = swapOnce(LIB_SRC, 'deckAnswerOptIn: input.deckOptInEnabled === true,', 'deckAnswerOptIn: true,')
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M3: triple-gate ignores groundedQaEnabled', async () => {
  const m = swapOnce(LIB_SRC, 'groundedQaEnabled: input.groundedQaEnabled === true,', 'groundedQaEnabled: true,')
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M4: readDeckHelperOptIn defaults to true', async () => {
  const m = swapOnce(
    LIB_SRC,
    '  return false\n}\n\nexport function shouldUseCompanionQaHelper',
    '  return true\n}\n\nexport function shouldUseCompanionQaHelper',
  )
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M5: parsePublishedAskResponse accepts ungrounded/refused responses', async () => {
  const m = swapOnce(LIB_SRC, "if (explicitlyRefused || status !== 'answered' || rawAnswer.length === 0) {", 'if (false) {')
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M6: parsePublishedAskResponse invents copy instead of HELPER_REFUSAL_COPY', async () => {
  const m = swapOnce(
    LIB_SRC,
    "  if (explicitlyRefused || status !== 'answered' || rawAnswer.length === 0) {\n    return {\n      grounded: false,\n      refused: true,\n      answerText: HELPER_REFUSAL_COPY,",
    "  if (explicitlyRefused || status !== 'answered' || rawAnswer.length === 0) {\n    return {\n      grounded: false,\n      refused: true,\n      answerText: 'Invented answer',",
  )
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M7: publishedDeckAskEndpoint invents non-existing route', async () => {
  const m = swapOnce(LIB_SRC, 'return `/api/publish/${encodeURIComponent(slug)}/ask`', 'return `/api/avatar/ungrounded/${encodeURIComponent(slug)}`')
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M8: safeCompanionDisplayName leaks pack_private_9981, u-<id>, or .webp', async () => {
  const m = swapOnce(LIB_SRC, "if (/[\\\\/]|\\.(png|webp|json)$|^pack[_-]|^u-[a-z0-9]{12,}$/i.test(cleaned)) return 'Felix'", '')
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M8b: safeCompanionDisplayName misses u-<id> private pack IDs and .webp', async () => {
  const m = swapOnce(
    LIB_SRC,
    "if (/[\\\\/]|\\.(png|webp|json)$|^pack[_-]|^u-[a-z0-9]{12,}$/i.test(cleaned)) return 'Felix'",
    "if (/[\\\\/]|\\.png$|\\.json$|^pack[_-]/i.test(cleaned)) return 'Felix'",
  )
  await runCoreLibChecks({ libOverride: m })
})

await mutant('M9: the viewer bypasses the helper flag', async () => {
  const m = swapOnce(VIEWER_SRC, 'STUDIO_COMP4_HELPER_QA_ENABLED && AVATAR_TILE_PLAYBACK_ENABLED ? companion : undefined', 'companion')
  await runUiFlowChecks({ viewerOverride: m })
})

await mutant('M10: the existing panel omits the disclosure line', async () => {
  await runUiFlowChecks({ panelOverride: swapOnce(PANEL_SRC, '{HELPER_DISCLOSURE_COPY}', "{''}") })
})

await mutant('M11: the static header shows a silent Listen control', async () => {
  const m = swapOnce(UI_SRC, '<span>{portrait.name}</span>', '<span>{portrait.name}</span><button>Listen</button>')
  await runUiFlowChecks({ uiOverride: m })
})

await mutant('M13: the viewer drops the existing panel when the companion is on', async () => {
  const m = swapOnce(
    VIEWER_SRC,
    '{qaAvailable && !isFullscreen && (',
    '{qaAvailable && !isFullscreen && !(STUDIO_COMP4_HELPER_QA_ENABLED && companion) && (',
  )
  await runUiFlowChecks({ viewerOverride: m })
})

await mutant('M14: the panel drops the FAQ when the companion is on', async () => {
  const m = swapOnce(PANEL_SRC, '{faq.length > 0 && (', '{!portrait && faq.length > 0 && (')
  await runUiFlowChecks({ panelOverride: m })
})

await mutant('M15: the panel drops earlier threads when the companion is on', async () => {
  const m = swapOnce(PANEL_SRC, '(visibleThreads.length > 0 || loadingThreads) && (', '!portrait && (visibleThreads.length > 0 || loadingThreads) && (')
  await runUiFlowChecks({ panelOverride: m })
})

await mutant('M16: the stock portrait disagrees with the header name', async () => {
  const m = swapOnce(UI_SRC, '/frame/answer-${stock.id}.webp', '/frame/answer-maya.webp')
  await runUiFlowChecks({ uiOverride: m })
})

await mutant('M12: low contrast light disclosure fg breaks WCAG 4.5:1', async () => {
  const m = swapOnce(LIB_SRC, "disclosureFg: '#3d514a',", "disclosureFg: '#b4c0bc',")
  await runCoreLibChecks({ libOverride: m })
})

console.log(`\nCOMP-4 summary: ${passed} checks passed, ${failed.length} failed; ${mutantsCaught}/17 mutants caught (${mutantsMissed.length} missed)`)
if (failed.length > 0 || mutantsMissed.length > 0) {
  process.exit(1)
}
