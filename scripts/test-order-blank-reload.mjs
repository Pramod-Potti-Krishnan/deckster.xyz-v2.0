/**
 * Next Ten Piece 119: test-order-blank-reload (E12-12)
 *
 * Proves that enabling BOTH Studio blank-canvas reload switches together:
 *   - NEXT_PUBLIC_STUDIO_BLANK_START_NEW_SESSION (exact "true", default off)
 *   - NEXT_PUBLIC_STUDIO_BLANK_DECK_RELOAD_FIX (exact "true", default off)
 * keeps a blank start separate across reloads, does not mark an untouched blank
 * as finished, restores an outline without a final deck, persists the first manual
 * edit to blank slots, and bounds same-browser memory to 50 sessions.
 *
 * Default mode (offline, no network, no DB, no browser):
 *   node scripts/test-order-blank-reload.mjs
 *
 * Built-bundle inspection mode (against an isolated local `next build` output):
 *   node scripts/test-order-blank-reload.mjs --next-dir .next --expect off
 *   node scripts/test-order-blank-reload.mjs --next-dir .next --expect on
 */
process.env.NODE_ENV = 'production'

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import ts from 'typescript'
import { Root, hostNodes } from './studio-chat-harness/mini-react.mjs'
import { compile, findCalls, findVariableInitializer, jsxAttributes } from './studio-chat-harness/page-extract.mjs'
import { createStorage } from './studio-chat-harness/fake-env.mjs'
import { lucideStub } from './studio-chat-harness/esm-packages.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FLAG_START = 'NEXT_PUBLIC_STUDIO_BLANK_START_NEW_SESSION'
const FLAG_RELOAD = 'NEXT_PUBLIC_STUDIO_BLANK_DECK_RELOAD_FIX'
const PAGE = 'app/builder/page.tsx'
const LIB_START = 'lib/studio-blank-start-new-session.ts'
const HOOK_START = 'hooks/use-studio-blank-start.ts'
const LIB_RELOAD = 'lib/studio-blank-deck-reload.ts'
const LIB_OWNERSHIP = 'lib/builder-presentation-ownership.ts'
const LIB_LIFECYCLE = 'lib/studio-canvas-lifecycle.ts'
const COMP_FIRST_RUN = 'components/builder/studio-first-run-actions.tsx'
const HOOK_SESSIONS = 'hooks/use-chat-sessions.ts'

const SHELL_ENV = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_FIRST_RUN_V2: 'true',
}
const BOTH_OFF = { ...SHELL_ENV }
const BOTH_ON = { ...SHELL_ENV, [FLAG_START]: 'true', [FLAG_RELOAD]: 'true' }

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = (value) => JSON.parse(JSON.stringify(value))
const refuse = (name) => () => {
  throw new Error(`test-order-blank-reload refuses ${name} in offline mode`)
}

let passed = 0
function ok(label) {
  passed += 1
  console.log(`ok ${passed} test-order-blank-reload: ${label}`)
}

// ---- VM module loader: runs REAL repo TypeScript modules offline with in-memory storage ----
const STUBS = {
  react: React,
  'react/jsx-runtime': jsxRuntime,
  'lucide-react': lucideStub(React),
  'next/link': {
    __esModule: true,
    default: ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children),
  },
  '@/components/builder/studio-introduction': {
    StudioIntroductionButton: () => React.createElement('button', { 'data-fixture-intro': 'true' }),
  },
}

function createLoader(env, storage, extraGlobals = {}) {
  const cache = new Map()
  const globals = {
    process: { env: { ...env } },
    window: { localStorage: storage },
    console,
    URL,
    decodeURIComponent,
    fetch: refuse('fetch'),
    WebSocket: refuse('WebSocket'),
    setTimeout: refuse('setTimeout'),
    setInterval: refuse('setInterval'),
    ...extraGlobals,
  }
  const resolve = (spec, from) => {
    const base = spec.startsWith('@/')
      ? path.join(root, spec.slice(2))
      : path.resolve(path.dirname(from), spec)
    for (const suffix of ['', '.ts', '.tsx']) {
      if (fs.existsSync(base + suffix) && fs.statSync(base + suffix).isFile()) return base + suffix
    }
    throw new Error(`unresolved import ${spec} in ${path.relative(root, from)}`)
  }
  const load = (file) => {
    if (cache.has(file)) return cache.get(file).exports
    const rel = path.relative(root, file)
    const text = fs.readFileSync(file, 'utf8')
    const out = ts.transpileModule(text, {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    })
    const errors = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
    assert.equal(errors.length, 0, `${rel} transpile errors: ${errors.length}`)
    const mod = { exports: {} }
    cache.set(file, mod)
    const req = (spec) => {
      if (spec in STUBS) return STUBS[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolve(spec, file))
      throw new Error(`unexpected import ${spec} in ${rel}`)
    }
    vm.runInNewContext(out.outputText, { module: mod, exports: mod.exports, require: req, ...globals }, { filename: rel })
    return mod.exports
  }
  return (rel) => load(path.join(root, rel))
}

// ---- Extract REAL page expressions from app/builder/page.tsx by AST ----
function extractPageWiring() {
  const text = read(PAGE)
  const source = ts.createSourceFile(PAGE, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const resets = findCalls(source, 'useEffect').filter((call) =>
    /^\(\) => \{\s*setBlankPlaceholderDismissed\(false\)\s*\}$/.test(call.arguments[0].getText(source)),
  )
  assert.equal(resets.length, 1, 'exactly one per-session reset of blankPlaceholderDismissed')
  return {
    text,
    reset: compile(resets[0], source, 'blankPlaceholderDismissed reset effect'),
    dismiss: compile(findVariableInitializer(source, 'handleDismissBlankPlaceholder'), source, 'handleDismissBlankPlaceholder'),
    start: compile(findVariableInitializer(source, 'handleStartOnBlankCanvas'), source, 'useStudioBlankStart call'),
    firstRun: compile(jsxAttributes(source, 'MessageList').studioFirstRunActions.node, source, '<MessageList studioFirstRunActions>'),
    builderHeaderAttrs: jsxAttributes(source, 'BuilderHeader'),
    chatHistoryAttrs: jsxAttributes(source, 'ChatHistorySidebar'),
    chatV2HeaderAttrs: jsxAttributes(source, 'StudioChatV2Header'),
  }
}

// ---- Synthetic in-memory Builder world + tab harness exercising BOTH real fixes together ----
function createWorld() {
  return {
    // Session rows mirror Studio's Prisma ChatSession presentation slots:
    // { id, saved, blankPresentationId, blankPresentationUrl, strawmanPresentationId, strawmanPreviewUrl,
    //   finalPresentationId, finalPresentationUrl, slideCount, activeVersion, elements[] }
    sessions: new Map(),
    log: [],
    nextSessionSeq: 1,
    nextDeckSeq: 1,
  }
}

function makeDeck(prefix, seq) {
  const id = `synthetic-${prefix}-${seq}`
  return { id, url: `https://layout.synthetic.invalid/p/${id}` }
}

function seedOldFinalDeckSession(world, sessionId = 'synthetic-old-session-1') {
  const deck = makeDeck('old-final-deck', world.nextDeckSeq++)
  const row = {
    id: sessionId,
    saved: true,
    blankPresentationId: null,
    blankPresentationUrl: null,
    strawmanPresentationId: null,
    strawmanPreviewUrl: null,
    finalPresentationId: deck.id,
    finalPresentationUrl: deck.url,
    slideCount: 6,
    activeVersion: 'final',
    elements: ['generated-slides'],
  }
  world.sessions.set(sessionId, row)
  return row
}

function seedDirectorBlankDeck(world, sessionId) {
  const deck = makeDeck('blank-deck', world.nextDeckSeq++)
  const existing = world.sessions.get(sessionId)
  const row = existing ?? {
    id: sessionId,
    saved: false,
    blankPresentationId: null,
    blankPresentationUrl: null,
    strawmanPresentationId: null,
    strawmanPreviewUrl: null,
    finalPresentationId: null,
    finalPresentationUrl: null,
    slideCount: null,
    activeVersion: 'blank',
    elements: [],
  }
  row.liveBlankId = deck.id
  row.liveBlankUrl = deck.url
  row.activeVersion = 'blank'
  world.sessions.set(sessionId, row)
  return deck
}

/**
 * Mirrors hooks/use-builder-session.ts:481-493 session row restoration precedence:
 *   presentationUrl: session.finalPresentationUrl || session.strawmanPreviewUrl || session.blankPresentationUrl
 *   presentationId:  session.finalPresentationId  || session.strawmanPresentationId || session.blankPresentationId
 */
function restoreFromPersistedRow(row) {
  if (!row) {
    return {
      presentationId: null,
      presentationUrl: null,
      finalPresentationId: null,
      finalPresentationUrl: null,
      strawmanPresentationId: null,
      strawmanPreviewUrl: null,
      blankPresentationId: null,
      blankPresentationUrl: null,
      slideCount: null,
      activeVersion: 'final',
      hasPersistedDeck: false,
    }
  }
  const presentationUrl = row.finalPresentationUrl || row.strawmanPreviewUrl || row.blankPresentationUrl || null
  const presentationId = row.finalPresentationId || row.strawmanPresentationId || row.blankPresentationId || null
  const activeVersion = row.finalPresentationUrl
    ? 'final'
    : row.strawmanPreviewUrl
      ? 'strawman'
      : row.blankPresentationUrl
        ? 'blank'
        : 'final'
  return {
    presentationId,
    presentationUrl,
    finalPresentationId: row.finalPresentationId ?? null,
    finalPresentationUrl: row.finalPresentationUrl ?? null,
    strawmanPresentationId: row.strawmanPresentationId ?? null,
    strawmanPreviewUrl: row.strawmanPreviewUrl ?? null,
    blankPresentationId: row.blankPresentationId ?? null,
    blankPresentationUrl: row.blankPresentationUrl ?? null,
    slideCount: row.slideCount ?? null,
    activeVersion,
    hasPersistedDeck: Boolean(presentationId || presentationUrl),
  }
}

function mountPairedBuilderTab({ world, pageWiring, env, storage, ownerId = 'synthetic-user-1', initialSessionId, restoredOnly = false, initialOverride = null }) {
  const load = createLoader(env, storage)
  const startLib = load(LIB_START)
  const startHook = load(HOOK_START)
  const reloadLib = load(LIB_RELOAD)
  const ownershipLib = load(LIB_OWNERSHIP)
  const lifecycleLib = load(LIB_LIFECYCLE)
  const { StudioFirstRunActions } = load(COMP_FIRST_RUN)

  const ctrl = {
    snapshot: null,
    setSessionId: null,
    setOverride: null,
    setReceipt: null,
    override: initialOverride,
    receipt: restoredOnly ? { seq: 1 } : null,
  }
  const studioShell = env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'

  function Tab() {
    const [currentSessionId, setCurrentSessionId] = React.useState(initialSessionId)
    const [blankPlaceholderDismissed, setBlankPlaceholderDismissed] = React.useState(false)
    const [slideComposerOverride, setSlideComposerOverride] = React.useState(initialOverride)
    const [restoreReceipt, setRestoreReceipt] = React.useState(ctrl.receipt)
    const blankDeckRestoreReceiptRef = React.useRef(null)

    pageWiring.reset({ useEffect: React.useEffect, setBlankPlaceholderDismissed, currentSessionId })

    const row = world.sessions.get(currentSessionId) ?? null
    const isUnsavedSession = !row?.saved

    // Live vs restored deck selection:
    // - On cold restore of the initial session (before WS blank-deck frame arrives), read strictly from persisted DB slots.
    // - Otherwise, fall back to Director's live in-memory blank deck when the row has no saved deck yet.
    const restored = restoreFromPersistedRow(row)
    const isColdRestore = restoredOnly && currentSessionId === initialSessionId
    const useLiveBlank = !isColdRestore && !restored.hasPersistedDeck && Boolean(row?.liveBlankId)
    const livePresentationId = useLiveBlank ? row.liveBlankId : restored.presentationId
    const livePresentationUrl = useLiveBlank ? row.liveBlankUrl : restored.presentationUrl
    const liveSlideCount = useLiveBlank ? (row.slideCount ?? null) : restored.slideCount
    const activeVersion = useLiveBlank ? 'blank' : restored.activeVersion
    const deckOwnerSessionId = (livePresentationId || livePresentationUrl) ? currentSessionId : null

    // Mirrors app/builder/page.tsx:4999-5007 restore-commit override retire effect
    React.useEffect(() => {
      if (!reloadLib.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED) return
      if (!restoreReceipt || blankDeckRestoreReceiptRef.current === restoreReceipt) return
      blankDeckRestoreReceiptRef.current = restoreReceipt
      if (reloadLib.restoreOwnsOverride(slideComposerOverride, { presentationId: livePresentationId, presentationUrl: livePresentationUrl })) return
      setSlideComposerOverride(null)
    }, [livePresentationId, livePresentationUrl, restoreReceipt, slideComposerOverride])

    const effective = ownershipLib.resolveEffectivePresentation({
      livePresentationUrl,
      livePresentationId,
      liveSlideCount,
      override: slideComposerOverride,
    })

    const studioCanvasLifecycle = lifecycleLib.classifyStudioCanvasLifecycle({
      displayedSessionId: currentSessionId,
      deckOwnerSessionId,
      selected: {
        presentationId: effective.presentationId,
        presentationUrl: effective.presentationUrl,
        activeVersion,
        slideCount: effective.slideCount,
      },
      finalPresentationId: restored.finalPresentationId,
      finalPresentationUrl: restored.finalPresentationUrl,
      hasAuthoredStructure: false,
      loading: false,
      generating: false,
      phase: 'idle',
      dismissed: blankPlaceholderDismissed,
      connected: true,
      connecting: false,
    })

    const studioSlideComposeOwnerRef = React.useRef({ key: null })
    const ownerKey = JSON.stringify([currentSessionId, effective.presentationId ?? null])
    if (studioSlideComposeOwnerRef.current.key !== ownerKey) {
      studioSlideComposeOwnerRef.current = { key: ownerKey }
    }
    const studioInitialSelectedTarget = { owner: studioSlideComposeOwnerRef.current }
    const studioExplicitBlankOwnerRef = React.useRef(null)

    const handleDismissBlankPlaceholder = pageWiring.dismiss({
      studioShell,
      studioSlideComposeOwnerRef,
      studioInitialSelectedTarget,
      studioExplicitBlankOwnerRef,
      setBlankPlaceholderDismissed,
    })

    // Existing new-session action shared by deck menu (ChatHistorySidebar.onNewChat), BuilderHeader.onNewPresentation,
    // and useStudioBlankStart's startNewSession callback.
    const handleNewChatWrapped = () => {
      const nextId = `synthetic-blank-session-${world.nextSessionSeq++}`
      world.log.push(['handleNewChatWrapped', currentSessionId, nextId])
      setSlideComposerOverride(null)
      setCurrentSessionId(nextId)
      return nextId
    }
    const handleNewChatWrappedRef = { current: handleNewChatWrapped }

    const handleStartOnBlankCanvas = pageWiring.start({
      useStudioBlankStart: startHook.useStudioBlankStart,
      STUDIO_BLANK_START_NEW_SESSION_ENABLED: startLib.STUDIO_BLANK_START_NEW_SESSION_ENABLED,
      studioShell,
      builderCacheOwner: ownerId,
      currentSessionId,
      isUnsavedSession,
      blankPlaceholderDismissed,
      setBlankPlaceholderDismissed,
      studioCanvasLifecycle,
      handleDismissBlankPlaceholder,
      handleNewChatWrappedRef,
    })

    const actions = pageWiring.firstRun({
      React,
      process: { env },
      studioShell,
      StudioFirstRunActions,
      effectivePresentationUrl: effective.presentationUrl,
      handleDismissBlankPlaceholder,
      handleStartOnBlankCanvas,
      STUDIO_BLANK_START_NEW_SESSION_ENABLED: startLib.STUDIO_BLANK_START_NEW_SESSION_ENABLED,
    })

    ctrl.setSessionId = setCurrentSessionId
    ctrl.setOverride = setSlideComposerOverride
    ctrl.setReceipt = setRestoreReceipt
    ctrl.handleNewChatWrapped = handleNewChatWrapped
    ctrl.override = slideComposerOverride
    ctrl.snapshot = {
      sessionId: currentSessionId,
      saved: !isUnsavedSession,
      activeVersion,
      presentationId: effective.presentationId,
      presentationUrl: effective.presentationUrl,
      slideCount: effective.slideCount,
      finalPresentationId: restored.finalPresentationId,
      finalPresentationUrl: restored.finalPresentationUrl,
      strawmanPresentationId: restored.strawmanPresentationId,
      strawmanPreviewUrl: restored.strawmanPreviewUrl,
      blankPresentationId: restored.blankPresentationId,
      blankPresentationUrl: restored.blankPresentationUrl,
      dismissed: blankPlaceholderDismissed,
      mode: studioCanvasLifecycle.mode,
      showLanding: studioCanvasLifecycle.showLanding,
      hasOwnedSelection: studioCanvasLifecycle.hasOwnedSelection,
      hasOwnedFinal: studioCanvasLifecycle.hasOwnedFinal,
      hasGeneratedDeck: studioCanvasLifecycle.hasGeneratedDeck,
      override: slideComposerOverride,
      explicitBlankOwnerIsSelected: studioExplicitBlankOwnerRef.current === studioInitialSelectedTarget.owner,
    }
    return actions ?? null
  }

  const rootNode = new Root()
  let rev = 0
  const render = () => {
    rootNode.setElement(React.createElement(Tab, { rev: ++rev }))
    rootNode.flush()
  }
  render()

  const blankButton = () =>
    hostNodes(rootNode.tree).find(
      (node) => node.type === 'button' && node.props['data-studio-first-run-blank'] === 'true',
    )

  return {
    startLib,
    reloadLib,
    render,
    get state() {
      return ctrl.snapshot
    },
    clickDeckMenuNewSession() {
      const nextId = ctrl.handleNewChatWrapped()
      rootNode.flush()
      render()
      return nextId
    },
    clickStartBlank() {
      const btn = blankButton()
      assert.ok(btn, 'StudioFirstRunActions renders "Start on a blank canvas"')
      btn.props.onClick()
      rootNode.flush()
      render()
    },
    /** Mirrors app/builder/page.tsx:3990-4025 Layout slide-count reconcile effect. */
    runLayoutReconcile(layoutSlideCount) {
      const s = ctrl.snapshot
      const localSlideCount = Math.max(0, s.slideCount ?? 0)
      if (layoutSlideCount <= localSlideCount) return { override: null, patch: null }
      const nextOverride = {
        presentationUrl: s.presentationUrl,
        presentationId: s.presentationId,
        slideCount: layoutSlideCount,
        refreshToken: 1,
      }
      ctrl.setOverride(nextOverride)
      let patch = null
      if (reloadLib.shouldPersistLayoutCount(reloadLib.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, s.activeVersion, layoutSlideCount)) {
        patch = {
          slideCount: layoutSlideCount,
          ...reloadLib.deckSlotUpdates(
            reloadLib.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED,
            s.activeVersion,
            s.presentationUrl,
            s.presentationId,
          ),
        }
        const row = world.sessions.get(s.sessionId)
        assert.ok(row, `session row exists for ${s.sessionId}`)
        Object.assign(row, patch)
        world.log.push(['reconcilePatch', s.sessionId, patch])
      } else {
        world.log.push(['reconcileSkipped', s.sessionId, s.activeVersion, layoutSlideCount])
      }
      rootNode.flush()
      render()
      return { override: nextOverride, patch }
    },
    /** Mirrors first manual edit (Slide Composer / element insert + first-action session save). */
    applyManualEdit(kind, nextSlideCount = 2) {
      const s = ctrl.snapshot
      assert.equal(s.showLanding, false, `${kind}: manual edit happens on open canvas, not welcome overlay`)
      const row = world.sessions.get(s.sessionId)
      assert.ok(row, `session row exists for ${s.sessionId}`)
      row.saved = true
      row.elements.push(kind)
      const patch = {
        slideCount: nextSlideCount,
        ...reloadLib.deckSlotUpdates(
          reloadLib.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED,
          s.activeVersion,
          s.presentationUrl,
          s.presentationId,
        ),
      }
      Object.assign(row, patch)
      world.log.push(['manualEditPatch', s.sessionId, kind, patch])
      ctrl.setOverride({
        presentationUrl: s.presentationUrl,
        presentationId: s.presentationId,
        slideCount: nextSlideCount,
        refreshToken: 2,
      })
      rootNode.flush()
      render()
      return patch
    },
    /** Mirrors Director delivering a strawman outline deck and persisting its slots via deckSlotUpdates. */
    deliverOutline(slideCount = 5) {
      const s = ctrl.snapshot
      const row = world.sessions.get(s.sessionId)
      assert.ok(row, `session row exists for ${s.sessionId}`)
      const outline = makeDeck('outline-deck', world.nextDeckSeq++)
      row.saved = true
      const patch = {
        slideCount,
        ...reloadLib.deckSlotUpdates(
          reloadLib.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED,
          'strawman',
          outline.url,
          outline.id,
        ),
      }
      Object.assign(row, patch)
      row.activeVersion = 'strawman'
      world.log.push(['outlinePatch', s.sessionId, patch])
      render()
      return { outline, patch }
    },
    openSession(sessionId) {
      ctrl.setSessionId(sessionId)
      rootNode.flush()
      render()
    },
    unmount() {
      rootNode.unmount()
    },
  }
}

// ===================================================================================================
// SECTION 1: Default-off source & page wiring invariants
// ===================================================================================================
function runSection1DefaultsAndWiring(pageWiring) {
  const envExample = read('.env.example')
  assert.match(envExample, /^NEXT_PUBLIC_STUDIO_BLANK_START_NEW_SESSION="false"$/m, '.env.example keeps BLANK_START_NEW_SESSION="false"')
  assert.match(envExample, /^NEXT_PUBLIC_STUDIO_BLANK_DECK_RELOAD_FIX="false"$/m, '.env.example keeps BLANK_DECK_RELOAD_FIX="false"')
  ok('both switches remain default "false" in .env.example')

  for (const [label, env, expected] of [
    ['unset', {}, false],
    ['"false"', { [FLAG_START]: 'false', [FLAG_RELOAD]: 'false' }, false],
    ['non-exact "1"', { [FLAG_START]: '1', [FLAG_RELOAD]: '1' }, false],
    ['non-exact "TRUE"', { [FLAG_START]: 'TRUE', [FLAG_RELOAD]: 'TRUE' }, false],
    ['exact "true"', { [FLAG_START]: 'true', [FLAG_RELOAD]: 'true' }, true],
  ]) {
    const load = createLoader(env, createStorage())
    assert.equal(load(LIB_START).STUDIO_BLANK_START_NEW_SESSION_ENABLED, expected, `${FLAG_START} (${label})`)
    assert.equal(load(LIB_RELOAD).STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, expected, `${FLAG_RELOAD} (${label})`)
  }
  ok('both helpers gate strictly on literal env === "true" (unset/"false"/"1"/"TRUE" -> off)')

  // Confirm existing new-session action from the deck menu / header is the single handleNewChatWrapped flow
  assert.equal(pageWiring.builderHeaderAttrs.onNewPresentation.text, 'handleNewChatWrapped', 'BuilderHeader uses handleNewChatWrapped')
  assert.equal(pageWiring.chatHistoryAttrs.onNewChat.text, 'handleNewChatWrapped', 'ChatHistorySidebar (deck menu) uses handleNewChatWrapped')
  assert.equal(pageWiring.chatV2HeaderAttrs.onNewChat.text, 'handleNewChatWrapped', 'StudioChatV2Header uses handleNewChatWrapped')
  assert.match(pageWiring.text, /startNewSession:\s*\(\) => handleNewChatWrappedRef\.current\?\.\(\)/, 'useStudioBlankStart invokes existing handleNewChatWrappedRef')
  assert.match(pageWiring.text, /handleNewChatWrappedRef\.current = handleNewChatWrapped/, 'handleNewChatWrappedRef tracks handleNewChatWrapped')
  assert.equal((pageWiring.text.match(/\.\.\.deckSlotUpdates\(STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED,/g) || []).length, 4, 'all 4 slide-count persistence sites call deckSlotUpdates')
  assert.match(pageWiring.text, /shouldPersistLayoutCount\(STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, activeVersion, presentation\.slideCount\)/, 'Layout reconcile gates persistence via shouldPersistLayoutCount')
  assert.match(pageWiring.text, /restoreOwnsOverride\(slideComposerOverride, \{ presentationId, presentationUrl \}\)/, 'restore-commit retires unowned overrides via restoreOwnsOverride')
  assert.match(pageWiring.text, /if \(!STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED \|\| isUnsavedSession \|\| !currentSessionId\) return[\s\S]*?sendDeferredMetadata\(currentSessionId\)/, 'first-message save flushes deferred blank metadata when enabled')
  assert.match(read(HOOK_SESSIONS), /if \(STUDIO_BLANK_START_NEW_SESSION_ENABLED\) forgetBlankStartEverywhere\(browserBlankStartStorage\(\), sessionId\);/, 'deleteSession cleans blank-start memory when enabled')
  ok('app/builder/page.tsx & hooks/use-chat-sessions.ts wire both switches through existing deck-menu new-session & slot helpers')
}

// ===================================================================================================
// SECTION 2: Direct helper matrix (start, restore, deckSlotUpdates, shouldPersistLayoutCount, 50-session window)
// ===================================================================================================
function runSection2DirectHelpers() {
  const storageOff = createStorage()
  const storageOn = createStorage()
  const startOff = createLoader(BOTH_OFF, storageOff)(LIB_START)
  const startOn = createLoader(BOTH_ON, storageOn)(LIB_START)
  const reloadOff = createLoader(BOTH_OFF, storageOff)(LIB_RELOAD)
  const reloadOn = createLoader(BOTH_ON, storageOn)(LIB_RELOAD)

  // 2a. deckSlotUpdates: BOTH-OFF vs BOTH-ON across blank / strawman / final
  const url = 'https://layout.synthetic.invalid/p/deck-x'
  const id = 'deck-x'
  const offBlankSlots = reloadOff.deckSlotUpdates(reloadOff.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, 'blank', url, id)
  assert.deepEqual(Object.keys(offBlankSlots), ['finalPresentationUrl', 'finalPresentationId'], 'BOTH-OFF: blank key order preserved')
  assert.deepEqual(
    plain(offBlankSlots),
    { finalPresentationUrl: url, finalPresentationId: id },
    'BOTH-OFF: blank deck misfiles into final slots',
  )
  const onBlankSlots = reloadOn.deckSlotUpdates(reloadOn.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, 'blank', url, id)
  assert.deepEqual(Object.keys(onBlankSlots), ['blankPresentationUrl', 'blankPresentationId'], 'BOTH-ON: blank key order preserved')
  assert.deepEqual(
    plain(onBlankSlots),
    { blankPresentationUrl: url, blankPresentationId: id },
    'BOTH-ON: blank deck routes strictly to blank slots (never final)',
  )
  assert.deepEqual(
    plain(reloadOn.deckSlotUpdates(reloadOn.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, 'strawman', url, id)),
    { strawmanPreviewUrl: url, strawmanPresentationId: id },
    'BOTH-ON: strawman routes to strawman slots',
  )
  assert.deepEqual(
    plain(reloadOn.deckSlotUpdates(reloadOn.STUDIO_BLANK_DECK_RELOAD_FIX_ENABLED, 'final', url, id)),
    { finalPresentationUrl: url, finalPresentationId: id },
    'BOTH-ON: final routes to final slots',
  )
  ok('actual deckSlotUpdates helper routes blank -> blank slots when ON, final slots when OFF, strawman/final unchanged')

  // 2b. shouldPersistLayoutCount: untouched blank never saved as finished; edited blank (>1) persists
  for (const count of [0, 1]) {
    assert.equal(reloadOff.shouldPersistLayoutCount(false, 'blank', count), true, `BOTH-OFF persists untouched blank (${count})`)
    assert.equal(reloadOn.shouldPersistLayoutCount(true, 'blank', count), false, `BOTH-ON refuses to persist untouched blank (${count})`)
  }
  for (const count of [2, 5]) {
    assert.equal(reloadOn.shouldPersistLayoutCount(true, 'blank', count), true, `BOTH-ON persists edited blank (${count} slides)`)
  }
  for (const version of ['strawman', 'final']) {
    for (const count of [1, 4]) {
      assert.equal(reloadOn.shouldPersistLayoutCount(true, version, count), true, `BOTH-ON persists ${version} (${count})`)
    }
  }
  ok('actual shouldPersistLayoutCount helper skips untouched blank (<=1) when ON and persists manual edits (>=2) + outlines/finals')

  // 2c. restoreOwnsOverride: retires orphan overrides when restore has no deck or a different deck
  assert.equal(reloadOn.restoreOwnsOverride(null, { presentationId: null, presentationUrl: null }), true)
  assert.equal(reloadOn.restoreOwnsOverride({ presentationId: 'b-1', presentationUrl: 'https://l/p/b-1' }, { presentationId: null, presentationUrl: null }), false)
  assert.equal(reloadOn.restoreOwnsOverride({ presentationId: 'b-1', presentationUrl: 'https://l/p/b-1' }, { presentationId: 'b-1', presentationUrl: 'https://l/p/b-1' }), true)
  assert.equal(reloadOn.restoreOwnsOverride({ presentationId: null, presentationUrl: 'https://l/p/b-1?refresh=1' }, { presentationId: 'b-1', presentationUrl: null }), true)
  assert.equal(reloadOn.restoreOwnsOverride({ presentationId: 'b-1', presentationUrl: null }, { presentationId: 'outline-2', presentationUrl: 'https://l/p/outline-2' }), false)
  ok('actual restoreOwnsOverride helper retires unowned overrides and keeps matching owned presentation overrides')

  // 2d. Start/restore memory + exact 50-session same-browser storage window + account/browser isolation
  assert.equal(startOn.BLANK_START_MEMORY_LIMIT, 50, 'memory window constant is 50 sessions')
  const ownerEmail = 'synthetic-owner@example.invalid'
  const key = startOn.blankStartKey(ownerEmail)
  assert.ok(!key.includes('synthetic-owner') && !key.includes('@'), 'storage key hashes ownerId (never plain email)')

  for (let i = 1; i <= 55; i += 1) {
    startOn.rememberBlankStart(storageOn, ownerEmail, `s-${String(i).padStart(2, '0')}`)
  }
  const stored = JSON.parse(storageOn.getItem(key))
  assert.equal(stored.length, 50, 'storage window capped at 50 sessions')
  assert.equal(stored[0], 's-06', 'oldest 5 sessions evicted')
  assert.equal(stored[49], 's-55', 'newest session retained at tail')
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-01'), false)
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-05'), false)
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-06'), true)
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-55'), true)

  // Re-touching an in-window session promotes it to newest; adding one more evicts s-06 instead of s-10
  startOn.rememberBlankStart(storageOn, ownerEmail, 's-10')
  startOn.rememberBlankStart(storageOn, ownerEmail, 's-56')
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-06'), false, 's-06 evicted once window exceeded 50')
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-10'), true, 're-touched s-10 promoted and kept')
  assert.equal(startOn.hasBlankStart(storageOn, ownerEmail, 's-56'), true)

  // Same-browser only: a separate browser/device storage mock has zero memory; another account has zero memory
  const otherBrowserStorage = createStorage()
  assert.equal(startOn.hasBlankStart(otherBrowserStorage, ownerEmail, 's-56'), false, 'cross-device/other-browser storage stays empty')
  assert.equal(startOn.hasBlankStart(storageOn, 'other-owner@example.invalid', 's-56'), false, 'other account isolated')

  // Decision table & carry handoff
  assert.equal(startOff.decideBlankStart({ enabled: false, sessionId: 's-56', started: true, unsavedSession: false }), 'dismiss')
  assert.equal(startOn.decideBlankStart({ enabled: true, sessionId: 's-56', started: true, unsavedSession: false }), 'new_session')
  assert.equal(startOn.decideBlankStart({ enabled: true, sessionId: 's-56', started: true, unsavedSession: true }), 'dismiss')
  const step1 = startOn.advanceBlankStartCarry({ from: 's-56', to: null }, { sessionId: 's-57', hasOwnedSelection: false, showLanding: true })
  assert.deepEqual(JSON.parse(JSON.stringify(step1)), { carry: { from: 's-56', to: 's-57' }, dismiss: false })
  const step2 = startOn.advanceBlankStartCarry(step1.carry, { sessionId: 's-57', hasOwnedSelection: true, showLanding: true })
  assert.deepEqual(JSON.parse(JSON.stringify(step2)), { carry: null, dismiss: true })

  // Guarded against throwing storage & corrupt JSON
  const throwingStorage = {
    getItem: () => { throw new Error('SecurityError') },
    setItem: () => { throw new Error('QuotaExceededError') },
    removeItem: () => { throw new Error('SecurityError') },
    get length() { throw new Error('SecurityError') },
    key: () => { throw new Error('SecurityError') },
  }
  assert.equal(startOn.hasBlankStart(throwingStorage, ownerEmail, 's-56'), false)
  assert.doesNotThrow(() => startOn.rememberBlankStart(throwingStorage, ownerEmail, 's-56'))
  assert.doesNotThrow(() => startOn.forgetBlankStart(throwingStorage, ownerEmail, 's-56'))
  assert.doesNotThrow(() => startOn.forgetBlankStartEverywhere(throwingStorage, 's-56'))
  ok('actual blank-start helpers enforce 50-session same-browser window, account isolation, carry handoff, and storage error safety')
}

// ===================================================================================================
// SECTION 3: Paired BOTH-OFF vs BOTH-ON End-to-End Flows
// ===================================================================================================
function runFullPairedFlow(pageWiring, env) {
  const storage = createStorage()
  const world = createWorld()
  const oldRow = seedOldFinalDeckSession(world, 'synthetic-old-session-1')

  // Step 1: Start from an old finished deck
  let tab = mountPairedBuilderTab({ world, pageWiring, env, storage, initialSessionId: oldRow.id })
  const atOldDeck = { ...tab.state }

  // Step 2: Create a distinct blank session via the existing deck-menu new-session action (handleNewChatWrapped)
  const blankSessionId = tab.clickDeckMenuNewSession()
  const blankDeck = seedDirectorBlankDeck(world, blankSessionId)
  tab.render()
  const beforeStartBlank = { ...tab.state }

  // Step 3: Start on the blank canvas -> dismisses welcome overlay
  tab.clickStartBlank()
  const afterStartBlank = { ...tab.state }

  // Step 4: Untouched blank deck Layout slide-count reconcile (1 slide)
  const untouchedReconcile = tab.runLayoutReconcile(1)
  const afterUntouchedReconcile = { ...tab.state }
  const persistedAfterUntouched = { ...world.sessions.get(blankSessionId) }

  // Step 5a: Reload race before row has a persisted deck while stale override survives
  tab.unmount()
  const raceTab = mountPairedBuilderTab({
    world,
    pageWiring,
    env,
    storage,
    initialSessionId: blankSessionId,
    restoredOnly: true,
    initialOverride: untouchedReconcile.override,
  })
  const afterRaceReload = { ...raceTab.state }
  raceTab.unmount()

  // Step 5b: Normal same-browser reload of the blank session (with Director's owned blank deck)
  tab = mountPairedBuilderTab({ world, pageWiring, env, storage, initialSessionId: blankSessionId })
  const afterNormalReload = { ...tab.state }

  // Step 6: Outline (strawman) arrives on this session, then reload to restore from persisted DB row
  const { outline } = tab.deliverOutline(5)
  tab.unmount()
  const outlineReloadTab = mountPairedBuilderTab({
    world,
    pageWiring,
    env,
    storage,
    initialSessionId: blankSessionId,
    restoredOnly: true,
  })
  const afterOutlineReload = { ...outlineReloadTab.state }
  outlineReloadTab.unmount()

  // Step 7: Distinct blank session -> first manual edit persists to blank slots -> reload -> second blank start creates another distinct session
  const editTab = mountPairedBuilderTab({ world, pageWiring, env, storage, initialSessionId: oldRow.id })
  const editSessionId = editTab.clickDeckMenuNewSession()
  const editBlankDeck = seedDirectorBlankDeck(world, editSessionId)
  editTab.render()
  editTab.clickStartBlank()
  const untouchedEditReconcile = editTab.runLayoutReconcile(1)
  const firstEditPatch = editTab.applyManualEdit('table', 2)
  const persistedAfterFirstEdit = { ...world.sessions.get(editSessionId) }
  editTab.unmount()

  // Reload the manually edited blank session from persisted row
  const editReloadTab = mountPairedBuilderTab({
    world,
    pageWiring,
    env,
    storage,
    initialSessionId: editSessionId,
    restoredOnly: true,
  })
  const afterEditReload = { ...editReloadTab.state }

  // Click "Start on a blank canvas" again from the reloaded saved blank deck (e.g., if user returns to first-run action)
  // First verify whether clicking Start on a blank canvas opens a distinct session when triggered on a saved started blank deck:
  editReloadTab.clickStartBlank()
  const afterSecondBlankClick = { ...editReloadTab.state }
  let secondBlankDeck = null
  if (afterSecondBlankClick.sessionId !== editSessionId) {
    secondBlankDeck = seedDirectorBlankDeck(world, afterSecondBlankClick.sessionId)
    editReloadTab.render()
  }
  const afterSecondBlankDeckArrived = { ...editReloadTab.state }
  editReloadTab.unmount()

  return {
    oldRowAfter: { ...world.sessions.get(oldRow.id) },
    blankSessionId,
    blankDeck,
    outline,
    atOldDeck,
    beforeStartBlank,
    afterStartBlank,
    untouchedReconcile,
    afterUntouchedReconcile,
    persistedAfterUntouched,
    afterRaceReload,
    afterNormalReload,
    afterOutlineReload,
    editSessionId,
    editBlankDeck,
    untouchedEditReconcile,
    firstEditPatch,
    persistedAfterFirstEdit,
    afterEditReload,
    afterSecondBlankClick,
    secondBlankDeck,
    afterSecondBlankDeckArrived,
    storageDump: storage.dump(),
    log: world.log,
  }
}

function runSection3PairedFlows(pageWiring) {
  const off = runFullPairedFlow(pageWiring, BOTH_OFF)
  const on = runFullPairedFlow(pageWiring, BOTH_ON)

  // --- BOTH-OFF reproduces the exact pre-fix E12-12 bugs ---
  assert.equal(off.atOldDeck.mode, 'generated')
  assert.notEqual(off.blankSessionId, 'synthetic-old-session-1')
  assert.equal(off.untouchedReconcile.patch.finalPresentationId, off.blankDeck.id, 'BOTH-OFF bug: untouched blank written to finalPresentationId')
  assert.equal(off.untouchedReconcile.patch.finalPresentationUrl, off.blankDeck.url, 'BOTH-OFF bug: untouched blank written to finalPresentationUrl')
  assert.equal(off.afterOutlineReload.finalPresentationId, off.blankDeck.id, 'BOTH-OFF bug: outline reload still has rogue blank final deck')
  assert.equal(off.afterOutlineReload.presentationId, off.blankDeck.id, 'BOTH-OFF bug: rogue final blank shadows the outline on reload')
  assert.equal(off.afterOutlineReload.hasGeneratedDeck, true, 'BOTH-OFF bug: untouched blank falsely marked finished')
  assert.deepEqual(off.storageDump, {}, 'BOTH-OFF: never writes blank-start localStorage')
  assert.equal(off.firstEditPatch.finalPresentationId, off.editBlankDeck.id, 'BOTH-OFF bug: manual edit misfiles into final slots')
  assert.equal(off.afterSecondBlankClick.sessionId, off.editSessionId, 'BOTH-OFF bug: Start on a blank canvas reopens old blank session instead of creating a new one')
  ok('BOTH-OFF reproduces E12-12: untouched blank misfiled into final slots, shadows outline on reload, zero blank-start memory, reopens old deck')

  // Also explicitly verify the standalone welcome-overlay reload bug (before any final-slot pollution)
  {
    const welcomeCheck = (env) => {
      const w = createWorld()
      const s = createStorage()
      const deck = seedDirectorBlankDeck(w, 'welcome-s1')
      let t = mountPairedBuilderTab({ world: w, pageWiring, env, storage: s, initialSessionId: 'welcome-s1' })
      assert.equal(t.state.showLanding, true, 'before Start: welcome overlay shows')
      t.clickStartBlank()
      assert.equal(t.state.showLanding, false, 'after Start: welcome overlay hidden')
      // Simulate clean blank-row save (e.g. hygiene deferred blank metadata) with NO final slots
      const row = w.sessions.get('welcome-s1')
      row.saved = true
      row.blankPresentationId = deck.id
      row.blankPresentationUrl = deck.url
      t.unmount()
      t = mountPairedBuilderTab({ world: w, pageWiring, env, storage: s, initialSessionId: 'welcome-s1', restoredOnly: true })
      const after = { ...t.state }
      t.unmount()
      return after
    }
    const offWelcome = welcomeCheck(BOTH_OFF)
    const onWelcome = welcomeCheck(BOTH_ON)
    assert.equal(offWelcome.showLanding, true, 'BOTH-OFF: reloading a started blank deck brings the welcome overlay back')
    assert.equal(offWelcome.dismissed, false)
    assert.equal(onWelcome.showLanding, false, 'BOTH-ON: reloading a started blank deck keeps canvas open with NO welcome overlay')
    assert.equal(onWelcome.dismissed, true)
    assert.equal(onWelcome.mode, 'blank')
  }
  ok('BOTH-OFF vs BOTH-ON welcome overlay: reload brings welcome back when OFF and keeps canvas open when ON')

  // Also explicitly verify the standalone awaiting_owner race in BOTH-OFF when row write did not land yet
  {
    const raceWorld = createWorld()
    seedDirectorBlankDeck(raceWorld, 'race-s1')
    const raceStorage = createStorage()
    const tOff = mountPairedBuilderTab({
      world: raceWorld,
      pageWiring,
      env: BOTH_OFF,
      storage: raceStorage,
      initialSessionId: 'race-s1',
      restoredOnly: true,
      initialOverride: { presentationId: 'race-blank', presentationUrl: 'https://layout.synthetic.invalid/p/race-blank', slideCount: 1, refreshToken: 1 },
    })
    assert.equal(tOff.state.mode, 'awaiting_owner', 'BOTH-OFF race: stale override over empty restore stalls in awaiting_owner')
    tOff.unmount()

    const tOn = mountPairedBuilderTab({
      world: raceWorld,
      pageWiring,
      env: BOTH_ON,
      storage: raceStorage,
      initialSessionId: 'race-s1',
      restoredOnly: true,
      initialOverride: { presentationId: 'race-blank', presentationUrl: 'https://layout.synthetic.invalid/p/race-blank', slideCount: 1, refreshToken: 1 },
    })
    assert.notEqual(tOn.state.mode, 'awaiting_owner', 'BOTH-ON race: restore-commit retires unowned override; never awaiting_owner')
    assert.equal(tOn.state.override, null)
    tOn.unmount()
  }
  ok('BOTH-OFF vs BOTH-ON reload race: stale override stalls in awaiting_owner when OFF and retires cleanly when ON')

  // --- BOTH-ON satisfies every Piece 119 proof assertion ---
  // 1. Starts from old deck, creates a distinct blank session via deck menu new-session action
  assert.equal(on.atOldDeck.mode, 'generated', 'starts from old generated deck')
  assert.equal(on.atOldDeck.presentationId, on.oldRowAfter.finalPresentationId)
  assert.notEqual(on.blankSessionId, 'synthetic-old-session-1', 'deck menu new-session creates a distinct blank session')
  assert.notEqual(on.blankDeck.id, on.oldRowAfter.finalPresentationId, 'distinct blank deck created')
  assert.equal(on.beforeStartBlank.showLanding, true, 'fresh blank session initially shows welcome before user clicks Start')
  assert.equal(on.afterStartBlank.showLanding, false, 'clicking Start on a blank canvas dismisses welcome overlay')
  assert.equal(on.afterStartBlank.mode, 'blank')

  // 2. Untouched blank is NEVER marked as finished
  assert.equal(on.untouchedReconcile.patch, null, 'BOTH-ON: untouched 1-slide blank reconcile performs ZERO row write')
  assert.equal(on.persistedAfterUntouched.finalPresentationId, null, 'untouched blank has no finalPresentationId')
  assert.equal(on.persistedAfterUntouched.finalPresentationUrl, null, 'untouched blank has no finalPresentationUrl')
  assert.equal(on.afterUntouchedReconcile.hasGeneratedDeck, false, 'untouched blank is NOT marked as finished')
  assert.notEqual(on.afterRaceReload.mode, 'awaiting_owner', 'reload before row write never stalls in awaiting_owner')

  // 3. Reloads with NO welcome overlay
  assert.equal(on.afterNormalReload.sessionId, on.blankSessionId)
  assert.equal(on.afterNormalReload.showLanding, false, 'BOTH-ON: reload keeps started blank canvas open with NO welcome overlay')
  assert.equal(on.afterNormalReload.dismissed, true, 'dismissal restored from in-memory localStorage')
  assert.equal(on.afterNormalReload.mode, 'blank')
  assert.equal(on.afterNormalReload.hasGeneratedDeck, false)

  // 4. Restores outline WITHOUT a final deck
  assert.equal(on.afterOutlineReload.presentationId, on.outline.id, 'BOTH-ON: reload restores outline deck')
  assert.equal(on.afterOutlineReload.strawmanPresentationId, on.outline.id)
  assert.equal(on.afterOutlineReload.strawmanPreviewUrl, on.outline.url)
  assert.equal(on.afterOutlineReload.finalPresentationId, null, 'BOTH-ON: restored outline has NO finalPresentationId')
  assert.equal(on.afterOutlineReload.finalPresentationUrl, null, 'BOTH-ON: restored outline has NO finalPresentationUrl')
  assert.equal(on.afterOutlineReload.hasOwnedFinal, false)
  assert.equal(on.afterOutlineReload.hasGeneratedDeck, false)
  assert.equal(on.afterOutlineReload.slideCount, 5)

  // 5. First manual edit persists to BLANK slots (never final) and survives reload with no welcome overlay
  assert.equal(on.untouchedEditReconcile.patch, null, 'untouched edit-session blank does not persist before manual edit')
  assert.deepEqual(on.firstEditPatch, {
    slideCount: 2,
    blankPresentationUrl: on.editBlankDeck.url,
    blankPresentationId: on.editBlankDeck.id,
  }, 'BOTH-ON: first manual edit persists strictly to blankPresentationUrl/Id')
  assert.equal(on.persistedAfterFirstEdit.finalPresentationId, null)
  assert.equal(on.persistedAfterFirstEdit.finalPresentationUrl, null)
  assert.equal(on.afterEditReload.presentationId, on.editBlankDeck.id, 'reloaded edited blank deck keeps its blank presentation')
  assert.equal(on.afterEditReload.slideCount, 2, 'first manual edit slideCount persists across reload')
  assert.equal(on.afterEditReload.finalPresentationId, null, 'manual edit still not marked as final')
  assert.equal(on.afterEditReload.hasGeneratedDeck, false)
  assert.equal(on.afterEditReload.showLanding, false, 'reloaded edited blank canvas has NO welcome overlay')

  // 6. Starting blank again from that saved edited blank deck creates a NEW distinct session via handleNewChatWrapped
  assert.notEqual(on.afterSecondBlankClick.sessionId, on.editSessionId, 'BOTH-ON: Start on a blank canvas on saved blank deck opens a distinct new session')
  assert.ok(on.secondBlankDeck && on.secondBlankDeck.id !== on.editBlankDeck.id, 'second blank session gets its own distinct blank deck')
  assert.equal(on.afterSecondBlankDeckArrived.showLanding, false, 'new blank session opens straight onto its blank canvas (no welcome overlay)')
  assert.equal(on.afterSecondBlankDeckArrived.dismissed, true)
  assert.equal(on.afterSecondBlankDeckArrived.explicitBlankOwnerIsSelected, true)

  // 7. Old saved deck slots stayed completely untouched ("Stays as it is: saved decks")
  assert.equal(on.oldRowAfter.finalPresentationId, on.atOldDeck.presentationId, 'old saved deck finalPresentationId untouched')
  assert.equal(on.oldRowAfter.slideCount, 6, 'old saved deck slideCount untouched')
  ok('BOTH-ON full flow: old deck -> distinct blank session -> untouched not finished -> reload no welcome -> outline restored without final -> first manual edit persists -> second blank start separate')
}

async function runSection3bWindowAndDelete(pageWiring) {
  // End-to-end 50-session same-browser window via mounted tab + real useStudioBlankStart
  const storage = createStorage()
  const world = createWorld()
  for (let i = 1; i <= 51; i += 1) {
    const sid = `win-session-${String(i).padStart(2, '0')}`
    seedDirectorBlankDeck(world, sid)
    const tab = mountPairedBuilderTab({ world, pageWiring, env: BOTH_ON, storage, initialSessionId: sid })
    tab.clickStartBlank()
    tab.unmount()
  }
  const tabOldest = mountPairedBuilderTab({ world, pageWiring, env: BOTH_ON, storage, initialSessionId: 'win-session-01' })
  assert.equal(tabOldest.state.showLanding, true, 'session #1 evicted after 51 starts (50-session window)')
  tabOldest.unmount()
  const tabSecond = mountPairedBuilderTab({ world, pageWiring, env: BOTH_ON, storage, initialSessionId: 'win-session-02' })
  assert.equal(tabSecond.state.showLanding, false, 'session #2 (oldest within 50) reloads with no welcome overlay')
  tabSecond.unmount()
  const tabNewest = mountPairedBuilderTab({ world, pageWiring, env: BOTH_ON, storage, initialSessionId: 'win-session-51' })
  assert.equal(tabNewest.state.showLanding, false, 'session #51 (newest within 50) reloads with no welcome overlay')
  tabNewest.unmount()
  ok('mounted tab + useStudioBlankStart enforces 50-session same-browser reload window (#1 evicted, #2..#51 stay open)')

  // Real useChatSessions().deleteSession cleans blank-start storage when ON, leaves untouched when OFF
  const runDelete = async (env) => {
    const s = createStorage()
    const startLib = createLoader(env, s)(LIB_START)
    startLib.rememberBlankStart(s, 'owner-del', 'del-s1')
    startLib.rememberBlankStart(s, 'owner-del', 'del-s2')
    const before = JSON.stringify(s.dump())
    const requests = []
    const fetchStub = async (url, init) => {
      requests.push(`${init?.method ?? 'GET'} ${url}`)
      return { ok: true, statusText: 'OK', json: async () => ({}) }
    }
    const { useChatSessions } = createLoader(env, s, { fetch: fetchStub })(HOOK_SESSIONS)
    let api = null
    const r = new Root()
    r.setElement(React.createElement(function Probe() { api = useChatSessions(); return null }))
    r.flush()
    const deleted = await api.deleteSession('del-s1')
    r.unmount()
    return { s, before, requests, deleted, startLib }
  }
  const delOn = await runDelete(BOTH_ON)
  const delOff = await runDelete(BOTH_OFF)
  assert.deepEqual(delOn.requests, ['DELETE /api/sessions/del-s1'])
  assert.equal(delOn.deleted, true)
  assert.equal(delOn.startLib.hasBlankStart(delOn.s, 'owner-del', 'del-s1'), false, 'BOTH-ON: deleted session forgotten from storage')
  assert.equal(delOn.startLib.hasBlankStart(delOn.s, 'owner-del', 'del-s2'), true, 'BOTH-ON: other session kept')
  assert.equal(JSON.stringify(delOff.s.dump()), delOff.before, 'BOTH-OFF: deleteSession leaves blank-start storage untouched')
  ok('real useChatSessions.deleteSession clears blank-start memory when ON and leaves storage untouched when OFF')
}

// ===================================================================================================
// SECTION 4: Built-bundle inspection (--next-dir <dir> --expect <off|on>)
// ===================================================================================================
function findChunkFiles(dir, pattern) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...findChunkFiles(full, pattern))
    else if (pattern.test(full)) out.push(full)
  }
  return out
}

function inspectBuiltBundles(nextDir, expectMode) {
  const absNext = path.resolve(root, nextDir)
  const chunksRoot = path.join(absNext, 'static', 'chunks')
  const builderDir = path.join(chunksRoot, 'app', 'builder')
  const builderChunks = findChunkFiles(builderDir, /page-.*\.js$/)
  assert.ok(builderChunks.length >= 1, `compiled /builder client chunk(s) found under ${builderDir}`)

  const allChunks = findChunkFiles(chunksRoot, /\.js$/)
  assert.ok(allChunks.length > 0, `compiled static JS chunks found under ${chunksRoot}`)

  const builderText = builderChunks.map((f) => fs.readFileSync(f, 'utf8')).join('\n')
  const allText = allChunks.map((f) => fs.readFileSync(f, 'utf8')).join('\n')

  // 1. Inspect compiled studio-blank-start-new-session.ts (located via its unique localStorage key prefix)
  const startKeyPrefix = '"deckster:studio-blank-started:v1:"'
  const startChunk = allChunks.find((f) => fs.readFileSync(f, 'utf8').includes(startKeyPrefix))
  assert.ok(startChunk, `compiled client chunk containing ${startKeyPrefix} found`)
  const startChunkText = fs.readFileSync(startChunk, 'utf8')
  const keyIdx = startChunkText.indexOf(startKeyPrefix)
  const startSnippet = startChunkText.slice(Math.max(0, keyIdx - 160), keyIdx + startKeyPrefix.length + 40)

  const startInlinedTrue = /(?:let|const|var)\s+[\w$]+=!0\s*,\s*[\w$]+="deckster:studio-blank-started:v1:"/.test(startSnippet)
  const startInlinedFalse = /(?:let|const|var)\s+[\w$]+=!1\s*,\s*[\w$]+="deckster:studio-blank-started:v1:"/.test(startSnippet)
  const startUnsetEnvRead = new RegExp(`"true"===[^,;]+\\.env\\.${FLAG_START}[^,;]*,\\s*[\\w$]+="deckster:studio-blank-started:v1:"`).test(startSnippet)

  // 2. Inspect compiled studio-blank-deck-reload.ts + call sites in /builder chunk
  const slotFnRe = /function\s+([\w$]+)\(([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)\{return"strawman"===\3\?\{strawmanPreviewUrl:\4,strawmanPresentationId:\5\}:\2&&"blank"===\3\?\{blankPresentationUrl:\4,blankPresentationId:\5\}:\{finalPresentationUrl:\4,finalPresentationId:\5\}\}/
  const slotMatch = builderText.match(slotFnRe)
  assert.ok(slotMatch, 'compiled deckSlotUpdates helper found in /builder client chunk')
  const slotFnName = slotMatch[1]
  const escFn = slotFnName.replace(/\$/g, '\\$')
  const onSlotCalls = [...builderText.matchAll(new RegExp(`\\b${escFn}\\(!0,`, 'g'))]
  const offSlotFalseCalls = [...builderText.matchAll(new RegExp(`\\b${escFn}\\(!1,`, 'g'))]
  const reloadUnsetEnvMatch = builderText.match(new RegExp(`(?:let|const|var)\\s+([\\w$]+)="true"===[^;]+\\.env\\.${FLAG_RELOAD}\\b`))
  const reloadUnsetCalls = reloadUnsetEnvMatch
    ? [...builderText.matchAll(new RegExp(`\\b${escFn}\\(${reloadUnsetEnvMatch[1].replace(/\$/g, '\\$')},`, 'g'))]
    : []

  // Reconcile gate in /builder chunk around "builder.layout_count_reconcile"
  const recIdx = builderText.indexOf('builder.layout_count_reconcile')
  assert.ok(recIdx >= 0, 'compiled builder.layout_count_reconcile site found in /builder client chunk')
  const recSnippet = builderText.slice(recIdx, recIdx + 420)
  const foldedUntouchedBlankSkip = /!\("blank"===[\w$]+&&[\w$]+<=1\)/.test(recSnippet)

  if (expectMode === 'on') {
    assert.equal(allText.includes(FLAG_START), false, `BOTH-ON build must inline ${FLAG_START} (no env name left in client chunks)`)
    assert.equal(allText.includes(FLAG_RELOAD), false, `BOTH-ON build must inline ${FLAG_RELOAD} (no env name left in client chunks)`)
    assert.equal(startInlinedTrue, true, `BOTH-ON build must fold ${FLAG_START} to !0 in ${path.basename(startChunk)}; snippet: ${startSnippet}`)
    assert.equal(onSlotCalls.length, 4, `BOTH-ON /builder chunk must pass !0 at all 4 deckSlotUpdates sites (found ${onSlotCalls.length})`)
    assert.equal(foldedUntouchedBlankSkip, true, `BOTH-ON /builder chunk must fold shouldPersistLayoutCount untouched-blank skip (!("blank"===v&&c<=1)); snippet: ${recSnippet}`)
    ok(`built client chunks (ON): ${FLAG_START} folded to !0 in ${path.basename(startChunk)}; ${FLAG_RELOAD} folded to !0 at all 4 deckSlotUpdates sites + untouched-blank reconcile guard in ${builderChunks.map((f) => path.basename(f)).join(', ')}`)
  } else {
    assert.equal(startInlinedTrue, false, `BOTH-OFF build must NOT fold ${FLAG_START} to !0; snippet: ${startSnippet}`)
    assert.ok(startInlinedFalse || startUnsetEnvRead, `BOTH-OFF build must keep ${FLAG_START} off (!1 or unset env shim); snippet: ${startSnippet}`)
    assert.equal(onSlotCalls.length, 0, `BOTH-OFF /builder chunk must have 0 deckSlotUpdates(!0, ...) calls (found ${onSlotCalls.length})`)
    assert.ok(
      reloadUnsetCalls.length === 4 || offSlotFalseCalls.length === 4,
      `BOTH-OFF /builder chunk must keep all 4 deckSlotUpdates sites off (unset-env calls=${reloadUnsetCalls.length}, !1 calls=${offSlotFalseCalls.length})`,
    )
    assert.equal(foldedUntouchedBlankSkip, false, 'BOTH-OFF /builder chunk must NOT activate the untouched-blank reconcile skip')
    ok(`built client chunks (OFF): ${FLAG_START} stays off in ${path.basename(startChunk)}; ${FLAG_RELOAD} stays off at all 4 deckSlotUpdates sites in ${builderChunks.map((f) => path.basename(f)).join(', ')}`)
  }
}

function parseArgs(argv) {
  const opts = { nextDir: null, expect: null }
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--next-dir') opts.nextDir = argv[++i]
    else if (argv[i] === '--expect') opts.expect = argv[++i]
    else throw new Error(`unknown argument: ${argv[i]}`)
  }
  if (opts.nextDir && opts.expect !== 'on' && opts.expect !== 'off') {
    throw new Error('--expect must be "on" or "off" when --next-dir is set')
  }
  return opts
}

const opts = parseArgs(process.argv.slice(2))
const pageWiring = extractPageWiring()
runSection1DefaultsAndWiring(pageWiring)
runSection2DirectHelpers()
runSection3PairedFlows(pageWiring)
await runSection3bWindowAndDelete(pageWiring)
if (opts.nextDir) inspectBuiltBundles(opts.nextDir, opts.expect)
console.log(`test-order-blank-reload: ${passed} passed`)
