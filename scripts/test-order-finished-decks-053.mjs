// Piece 053 ("Keep a finished deck finished"): Studio offline proof suite.
// Proves:
//   1. Switch strictness: NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD is default OFF, exact 'true' only,
//      and bare vm sandboxes without `process` never throw.
//   2. CA2-2427 OFF parity vs base commit e3b918cf5fc26acd66b5efd8baeff7a604bec53a (unset, 'false', '1', 'TRUE')
//      with UAT flags ON.
//   3. finishedTypedSync: with NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD === 'true', a restored complete
//      phase stays complete across stale typed_sync frames (all non-complete phases, cold restore without
//      buildId AND restored with same/different buildId), while explicit new builds still progress normally.
//   4. Real useBuildNarration hook integration: reload with finalPresentationUrl + stale syncBuildState
//      keeps phase === 'complete', active === false (no Resume ribbon).
//   5. Piece 054 interactions remain 100% intact with switch ON and OFF.
//   6. Negative-control mutants caught RED.
//
// Zero Chrome, zero Playwright, zero next build, zero live network calls. Strips all GIT_* env vars (CA2-2460 §F).

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE_COMMIT = 'e3b918cf5fc26acd66b5efd8baeff7a604bec53a'
const HEURISTICS_REL = 'lib/build-narration-heuristics.ts'
const HOOK_REL = 'hooks/use-build-narration.ts'
const CONTROL_HELPERS_REL = 'lib/build-control-helpers.ts'
const FLAG = 'NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD'
const T0 = 1_700_000_000_000

const UAT_OTHER_FLAGS = {
  NEXT_PUBLIC_BUILD_NARRATION: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_RESUME_FIX: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_FAILURE_END: 'true',
  NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
}

function cleanGitEnv() {
  const out = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('GIT_')) out[k] = v
  }
  return out
}

function readCurrent(rel) {
  return fs.readFileSync(path.join(repo, rel), 'utf8')
}

function readBase(rel) {
  return execFileSync('git', ['show', `${BASE_COMMIT}:${rel}`], {
    cwd: repo,
    env: cleanGitEnv(),
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  })
}

function compileModule(source, fileName, sandbox) {
  const compiled = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  })
  const mod = { exports: {} }
  vm.runInNewContext(compiled.outputText, {
    module: mod,
    exports: mod.exports,
    Object,
    Array,
    Number,
    String,
    Boolean,
    Math,
    Date,
    JSON,
    RegExp,
    ...sandbox,
  })
  return mod.exports
}

function loadHeuristics(source, env, { bareVm = false } = {}) {
  const sandbox = bareVm ? {} : { process: { env: { ...env } } }
  return compileModule(source, HEURISTICS_REL, sandbox)
}

const plain = (v) => JSON.parse(JSON.stringify(v))

const currentSource = readCurrent(HEURISTICS_REL)
const baseSource = readBase(HEURISTICS_REL)

let passed = 0
let failed = 0
function check(label, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ok   ${label}`)
  } catch (err) {
    failed += 1
    console.error(`  FAIL ${label}\n       ${String(err?.stack ?? err).split('\n').join('\n       ')}`)
  }
}

console.log('Piece 053 · Studio finished-decks (finishedTypedSync + CA2-2427 OFF parity)')

// ---------------------------------------------------------------------------
// 1. Switch strictness & bare VM safety
// ---------------------------------------------------------------------------
check('switch strictness: default OFF, exact "true" only, bare vm sandbox without process never throws', () => {
  // Bare vm without process -> behaves as OFF and never throws ReferenceError
  const bare = loadHeuristics(currentSource, {}, { bareVm: true })
  let s = bare.narrationReducer(bare.initialNarrationState(), { type: 'final_url', ts: T0 })
  assert.equal(s.phase, 'complete')
  const bareSync = bare.narrationReducer(s, {
    type: 'typed_sync',
    buildState: { build_id: 'bld_stale', phase: 'building', slide_count: 5, slides: { 0: 'pending' } },
    ts: T0 + 1,
  })
  assert.equal(bareSync.phase, 'building', 'bare vm without process defaults OFF')

  for (const raw of [undefined, '', 'false', '0', '1', 'yes', 'on', 'TRUE', 'True', ' true ']) {
    const env = { ...UAT_OTHER_FLAGS }
    if (raw !== undefined) env[FLAG] = raw
    const mod = loadHeuristics(currentSource, env)
    const restored = mod.narrationReducer(mod.initialNarrationState(), { type: 'final_url', ts: T0 })
    const after = mod.narrationReducer(restored, {
      type: 'typed_sync',
      buildState: { build_id: 'bld_stale', phase: 'stopped', slide_count: 5, slides: { 0: 'pending' } },
      ts: T0 + 1,
    })
    assert.equal(after.phase, 'stopped', `value ${JSON.stringify(raw)} must stay OFF`)
  }

  const modOn = loadHeuristics(currentSource, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const restoredOn = modOn.narrationReducer(modOn.initialNarrationState(), { type: 'final_url', ts: T0 })
  const afterOn = modOn.narrationReducer(restoredOn, {
    type: 'typed_sync',
    buildState: { build_id: 'bld_stale', phase: 'stopped', slide_count: 5, slides: { 0: 'pending' } },
    ts: T0 + 1,
  })
  assert.equal(afterOn.phase, 'complete')
  assert.equal(afterOn.active, false)
})

// ---------------------------------------------------------------------------
// 2. CA2-2427 OFF parity vs e3b918cf
// ---------------------------------------------------------------------------
check('CA2-2427 OFF parity: unset, "false", "1", "TRUE" with UAT flags ON match e3b918cf identically', () => {
  const baseMod = loadHeuristics(baseSource, UAT_OTHER_FLAGS)
  const sequences = [
    // Cold restore via final_url -> stale typed_sync (building / stopped / paused)
    [
      { type: 'final_url', presentationId: 'deck-1', ts: T0 },
      { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'building', slide_count: 5, slides: { 0: 'pending' } }, ts: T0 + 1 },
    ],
    [
      { type: 'final_url', presentationId: 'deck-1', ts: T0 },
      { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'stopped', slide_count: 5, slides: { 0: 'pending' } }, ts: T0 + 1 },
    ],
    // Completed build with buildId -> typed_sync same buildId & different buildId
    [
      { type: 'typed_phase', payload: { build_id: 'bld_1', phase: 'complete', label: 'Your deck is ready' }, ts: T0 },
      { type: 'dismiss' },
      { type: 'typed_sync', buildState: { build_id: 'bld_1', phase: 'building', slide_count: 4 }, ts: T0 + 1 },
      { type: 'typed_sync', buildState: { build_id: 'bld_2', phase: 'stopped', slide_count: 4 }, ts: T0 + 2 },
    ],
    // Normal active build -> paused -> sync_no_active_build -> control_timeout(releaseGuard) -> resumed
    [
      { type: 'strawman', ghosts: [{ index: 0, title: 'S1', points: [] }, { index: 1, title: 'S2', points: [] }], ts: T0 },
      { type: 'accepted', ts: T0 + 1 },
      { type: 'typed_phase', payload: { build_id: 'bld_a', phase: 'building', label: 'Building' }, ts: T0 + 2 },
      { type: 'typed_slide_built', payload: { build_id: 'bld_a', session_id: 's', presentation_id: 'p1', slide_index: 0, slide_count: 2 }, ts: T0 + 3 },
      { type: 'control', control: 'stop_requested', ts: T0 + 4 },
      { type: 'control_timeout', requested: 'stop_requested', fallback: 'running', releaseGuard: true, ts: T0 + 5 },
      { type: 'status', status: 'thinking', text: 'Thinking...', ts: T0 + 6 },
      { type: 'typed_sync', buildState: { build_id: 'bld_a', phase: 'paused', slide_count: 2, slides: { 0: 'built', 1: 'building' } }, ts: T0 + 7 },
      { type: 'sync_no_active_build', ts: T0 + 8 },
    ],
  ]

  for (const offRaw of [undefined, 'false', '1', 'TRUE']) {
    const env = { ...UAT_OTHER_FLAGS }
    if (offRaw !== undefined) env[FLAG] = offRaw
    const curMod = loadHeuristics(currentSource, env)
    for (let i = 0; i < sequences.length; i += 1) {
      let sb = baseMod.initialNarrationState()
      let sc = curMod.initialNarrationState()
      for (const action of sequences[i]) {
        sb = baseMod.narrationReducer(sb, action)
        sc = curMod.narrationReducer(sc, action)
        assert.deepEqual(plain(sc), plain(sb), `OFF parity drift seq=${i} raw=${JSON.stringify(offRaw)} action=${action.type}`)
      }
    }
  }
})

// ---------------------------------------------------------------------------
// 3. finishedTypedSync: restored complete survives stale typed_sync until explicit new build
// ---------------------------------------------------------------------------
check('finishedTypedSync: cold-restored complete phase survives every stale non-complete typed_sync', () => {
  const mod = loadHeuristics(currentSource, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const R = mod.narrationReducer
  const restored = R(mod.initialNarrationState(), { type: 'final_url', presentationId: 'deck-final', ts: T0 })
  assert.equal(restored.phase, 'complete')
  assert.equal(restored.active, false)
  assert.equal(restored.buildId, null)

  for (const stalePhase of ['idle', 'planning', 'strawman', 'awaiting_user', 'building', 'qa', 'finalizing', 'paused', 'stopped', 'error']) {
    const after = R(restored, {
      type: 'typed_sync',
      buildState: { build_id: 'bld_stale_1', phase: stalePhase, slide_count: 5, slides: { 0: 'pending', 1: 'pending' } },
      ts: T0 + 10,
      pendingControl: 'resume_requested',
    })
    assert.equal(after.phase, 'complete', `must stay complete through typed_sync phase=${stalePhase}`)
    assert.equal(after.active, false, `must stay inactive through typed_sync phase=${stalePhase}`)
    assert.equal(after.control, 'running', `must not acquire Resume/stopped control for phase=${stalePhase}`)
    assert.deepEqual(plain(after), plain(restored))
  }

  // Reconciling a complete typed_sync still stays complete & inactive
  const afterCompleteSync = R(restored, {
    type: 'typed_sync',
    buildState: { build_id: 'bld_done', phase: 'complete', slide_count: 3, slides: { 0: 'built', 1: 'built', 2: 'built' } },
    ts: T0 + 20,
  })
  assert.equal(afterCompleteSync.phase, 'complete')
  assert.equal(afterCompleteSync.active, false)
  assert.equal(afterCompleteSync.control, 'running')
  assert.equal(afterCompleteSync.slidesDone, 3)
})

check('finishedTypedSync: restored complete with buildId survives stale typed_sync (same OR different build_id)', () => {
  const mod = loadHeuristics(currentSource, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const R = mod.narrationReducer
  let s = R(mod.initialNarrationState(), {
    type: 'typed_phase',
    payload: { build_id: 'bld_done', phase: 'building', label: 'Building' },
    ts: T0,
  })
  s = R(s, { type: 'typed_phase', payload: { build_id: 'bld_done', phase: 'complete', label: 'Your deck is ready' }, ts: T0 + 1 })
  s = R(s, { type: 'dismiss' })
  assert.equal(s.phase, 'complete')
  assert.equal(s.active, false)
  assert.equal(s.buildId, 'bld_done')

  for (const staleBuildId of ['bld_done', 'bld_other_stale']) {
    for (const stalePhase of ['building', 'stopped', 'paused', 'error']) {
      const after = R(s, {
        type: 'typed_sync',
        buildState: { build_id: staleBuildId, phase: stalePhase, slide_count: 5, slides: { 0: 'pending' } },
        ts: T0 + 5,
      })
      assert.equal(after.phase, 'complete', `${staleBuildId}/${stalePhase}`)
      assert.equal(after.active, false)
      assert.equal(after.buildId, 'bld_done')
      assert.equal(after.control, 'running')
    }
  }
})

check('finishedTypedSync: explicit new builds still progress normally after restored complete', () => {
  const mod = loadHeuristics(currentSource, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const R = mod.narrationReducer
  const ghosts = [
    { index: 0, title: 'Slide 1', points: ['A'] },
    { index: 1, title: 'Slide 2', points: ['B'] },
  ]

  // Path A: fresh session_start (explicit new plan/strawman generation)
  let sA = R(mod.initialNarrationState(), { type: 'final_url', presentationId: 'deck-old', ts: T0 })
  sA = R(sA, { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'stopped', slide_count: 2 }, ts: T0 + 1 })
  assert.equal(sA.phase, 'complete')
  sA = R(sA, { type: 'session_start', fresh: true, ts: T0 + 2 })
  assert.equal(sA.phase, 'planning')
  assert.equal(sA.active, true)
  sA = R(sA, { type: 'strawman', ghosts, ts: T0 + 3 })
  assert.equal(sA.phase, 'strawman')
  sA = R(sA, { type: 'accepted', ts: T0 + 4 })
  assert.equal(sA.phase, 'building')
  sA = R(sA, { type: 'typed_sync', buildState: { build_id: 'bld_new_1', phase: 'building', slide_count: 2, slides: { 0: 'built', 1: 'pending' } }, ts: T0 + 5 })
  assert.equal(sA.phase, 'building')
  assert.equal(sA.buildId, 'bld_new_1')
  assert.equal(sA.slidesDone, 1)
  sA = R(sA, { type: 'typed_phase', payload: { build_id: 'bld_new_1', phase: 'complete', label: 'Your deck is ready' }, ts: T0 + 6 })
  assert.equal(sA.phase, 'complete')

  // Path B: explicit Accept click (accepted) on outline after complete
  let sB = R(mod.initialNarrationState(), { type: 'strawman', ghosts, ts: T0 })
  sB = R(sB, { type: 'final_url', presentationId: 'deck-old', ts: T0 + 1 })
  sB = R(sB, { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'building', slide_count: 2 }, ts: T0 + 2 })
  assert.equal(sB.phase, 'complete')
  sB = R(sB, { type: 'accepted', ts: T0 + 3 })
  assert.equal(sB.phase, 'building')
  assert.equal(sB.active, true)

  // Path C: explicit session switch (reset)
  let sC = R(mod.initialNarrationState(), { type: 'final_url', presentationId: 'deck-old', ts: T0 })
  sC = R(sC, { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'stopped', slide_count: 2 }, ts: T0 + 1 })
  assert.equal(sC.phase, 'complete')
  sC = R(sC, { type: 'reset' })
  assert.equal(sC.phase, 'idle')
  sC = R(sC, { type: 'typed_sync', buildState: { build_id: 'bld_new_session', phase: 'building', slide_count: 2 }, ts: T0 + 2 })
  assert.equal(sC.phase, 'building')
  assert.equal(sC.active, true)

  // Path D: live typed_phase for a brand new build_id
  let sD = R(mod.initialNarrationState(), { type: 'final_url', presentationId: 'deck-old', ts: T0 })
  sD = R(sD, { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'stopped', slide_count: 2 }, ts: T0 + 1 })
  assert.equal(sD.phase, 'complete')
  sD = R(sD, { type: 'typed_phase', payload: { build_id: 'bld_live_new', phase: 'building', label: 'Building' }, ts: T0 + 2 })
  assert.equal(sD.phase, 'building')
  assert.equal(sD.buildId, 'bld_live_new')
  assert.equal(sD.active, true)
})

// ---------------------------------------------------------------------------
// 4. Real useBuildNarration hook integration (reload with final URL + stale syncBuildState)
// ---------------------------------------------------------------------------
check('real useBuildNarration hook: reload with finalPresentationUrl + stale syncBuildState keeps complete & no Resume', () => {
  const heuristicsOn = loadHeuristics(currentSource, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const controlHelpers = compileModule(readCurrent(CONTROL_HELPERS_REL), CONTROL_HELPERS_REL, { URL })

  // Minimal deterministic React hook runner (same pattern as test-build-narration.mjs)
  const slots = []
  const effects = []
  let idx = 0
  let dirty = false
  let api
  const storage = new Map()
  const sessionStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  }
  const fakeReact = {
    useReducer(reducer, initArg, initFn) {
      const i = idx++
      if (!(i in slots)) slots[i] = initFn ? initFn(initArg) : initArg
      return [slots[i], (action) => { slots[i] = reducer(slots[i], action); dirty = true }]
    },
    useRef(val) {
      const i = idx++
      if (!(i in slots)) slots[i] = { current: val }
      return slots[i]
    },
    useCallback(fn) { return fn },
    useMemo(fn) { return fn() },
    useEffect(fn, deps) {
      const i = idx++
      const prev = slots[i]
      const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length || deps.some((d, j) => !Object.is(d, prev.deps[j]))
      if (changed) effects.push({ i, fn, deps, prev })
    },
  }
  const hookMod = compileModule(readCurrent(HOOK_REL), HOOK_REL, {
    window: { sessionStorage },
    sessionStorage,
    setTimeout: () => 1,
    clearTimeout: () => {},
    require: (name) => {
      if (name === 'react') return fakeReact
      if (name === '@/hooks/use-toast') return { useToast: () => ({ toast: () => {} }) }
      if (name === '@/lib/build-narration-heuristics') return heuristicsOn
      if (name === '@/lib/build-control-helpers') return controlHelpers
      throw new Error(`Unexpected import: ${name}`)
    },
  })

  let inputs = {
    enabled: true,
    sessionId: 'sess-finished-053',
    messages: [],
    currentStatus: null,
    slideStructure: null,
    isGeneratingFinal: false,
    isGeneratingStrawman: false,
    finalPresentationUrl: 'https://layout.synthetic.invalid/p/deck-finished-053',
    finalPresentationId: 'deck-finished-053',
    buildGuardEnabled: true,
  }
  function render() {
    for (let pass = 0; pass < 10; pass += 1) {
      idx = 0
      dirty = false
      effects.length = 0
      api = hookMod.useBuildNarration(inputs)
      for (const eff of effects.splice(0)) {
        eff.prev?.cleanup?.()
        const cleanup = eff.fn()
        slots[eff.i] = { deps: eff.deps, cleanup: typeof cleanup === 'function' ? cleanup : null }
      }
      if (!dirty) break
    }
  }

  render()
  assert.equal(api.narration.phase, 'complete')
  assert.equal(api.narration.active, false)

  // Stale reconnect sync_response carries building / stopped build_state
  api.syncBuildState({ build_id: 'bld_stale_reconnect', phase: 'stopped', slide_count: 5, slides: { 0: 'pending' } })
  render()
  assert.equal(api.narration.phase, 'complete')
  assert.equal(api.narration.active, false)
  assert.equal(api.narration.control, 'running')

  // Explicit new strawman generation starts fresh build cleanly
  inputs = { ...inputs, isGeneratingStrawman: true }
  render()
  assert.equal(api.narration.phase, 'planning')
  assert.equal(api.narration.active, true)
})

// ---------------------------------------------------------------------------
// 5. Piece 054 interactions stay intact when 053 switch is ON
// ---------------------------------------------------------------------------
check('Piece 054 interactions (guardReleasedByStopTimeout + paused sync_no_active_build) stay intact with 053 ON', () => {
  const mod = loadHeuristics(currentSource, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const R = mod.narrationReducer
  const pausedRunning = {
    ...mod.initialNarrationState(),
    active: true,
    source: 'typed',
    buildId: 'bld_p54',
    phase: 'paused',
    control: 'paused',
    slideStates: { 0: 'built', 1: 'building', 2: 'qa' },
    slidesDone: 1,
  }
  const settled = R(pausedRunning, { type: 'sync_no_active_build', ts: T0 + 1 })
  assert.equal(settled.slideStates[0], 'built')
  assert.equal(settled.slideStates[1], 'pending')
  assert.equal(settled.slideStates[2], 'pending')
  assert.equal(settled.slidesDone, 1)

  // Non-complete phases still accept normal typed_sync
  const resumed = R(settled, {
    type: 'typed_sync',
    buildState: { build_id: 'bld_p54', phase: 'building', slide_count: 3, slides: { 0: 'built', 1: 'building', 2: 'pending' } },
    ts: T0 + 2,
  })
  assert.equal(resumed.phase, 'building')
  assert.equal(resumed.active, true)
})

// ---------------------------------------------------------------------------
// 6. Negative-control mutants caught RED
// ---------------------------------------------------------------------------
check('negative-control mutants caught RED (removed typed_sync guard + loosened env check)', () => {
  const guardLine = "if (isFinishedBuildGuardEnabled() && state.phase === 'complete' && bs.phase !== 'complete') return state;"
  assert.ok(currentSource.includes(guardLine), 'expected exact typed_sync guard line')
  const mutantNoGuard = currentSource.replace(guardLine, '')
  const m1 = loadHeuristics(mutantNoGuard, { ...UAT_OTHER_FLAGS, [FLAG]: 'true' })
  const r1 = m1.narrationReducer(
    m1.narrationReducer(m1.initialNarrationState(), { type: 'final_url', ts: T0 }),
    { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'stopped' }, ts: T0 + 1 },
  )
  assert.equal(r1.phase, 'stopped', 'mutant 1 regresses to stopped when guard is removed (caught RED)')

  const envCheck = "process.env.NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD === 'true'"
  assert.ok(currentSource.includes(envCheck), 'expected exact === "true" switch check')
  const mutantLoose = currentSource.replace(envCheck, "process.env.NEXT_PUBLIC_STUDIO_FINISHED_BUILD_GUARD !== 'false'")
  const m2 = loadHeuristics(mutantLoose, { ...UAT_OTHER_FLAGS })
  const r2 = m2.narrationReducer(
    m2.narrationReducer(m2.initialNarrationState(), { type: 'final_url', ts: T0 }),
    { type: 'typed_sync', buildState: { build_id: 'bld_stale', phase: 'stopped' }, ts: T0 + 1 },
  )
  assert.equal(r2.phase, 'complete', 'mutant 2 leaks ON when unset (caught RED)')
})

// ---------------------------------------------------------------------------
// 7. Exact-once strip helper recovery & drift/duplicate RED
// ---------------------------------------------------------------------------
const { stripFinishedDecks053, stripFinishedDecks053Later, FINISHED_DECKS_053_PAIRS } = await import('./studio-053-finished-decks-strip.mjs')
const { stripStopCapability057 } = await import('./studio-057-stop-capability-strip.mjs')
check('stripFinishedDecks053 recovers e3b918cf byte-for-byte, base-tolerant variant is idempotent, and drift/duplicate throw ERR_ASSERTION', () => {
  const after053 = stripStopCapability057(HEURISTICS_REL, currentSource)
  const peeled = stripFinishedDecks053(HEURISTICS_REL, after053)
  assert.equal(peeled, baseSource, 'stripFinishedDecks053 must recover e3b918cf byte-for-byte')
  assert.equal(stripFinishedDecks053Later(HEURISTICS_REL, after053), baseSource)
  assert.equal(stripFinishedDecks053Later(HEURISTICS_REL, baseSource), baseSource)
  assert.equal(stripFinishedDecks053Later(HEURISTICS_REL, peeled), peeled)
  assert.throws(() => stripFinishedDecks053(HEURISTICS_REL, peeled), { code: 'ERR_ASSERTION' })
  for (const [after, _before, label] of FINISHED_DECKS_053_PAIRS[HEURISTICS_REL]) {
    const mid = Math.max(1, Math.floor(after.length / 2))
    const drifted = after053.replace(after, () => `${after.slice(0, mid)}/*DRIFT*/${after.slice(mid)}`)
    assert.throws(() => stripFinishedDecks053(HEURISTICS_REL, drifted), { code: 'ERR_ASSERTION' }, label)
    assert.throws(() => stripFinishedDecks053Later(HEURISTICS_REL, drifted), { code: 'ERR_ASSERTION' }, label)
    assert.throws(() => stripFinishedDecks053(HEURISTICS_REL, `${after053}\n${after}`), { code: 'ERR_ASSERTION' }, label)
  }
})

console.log(`\n${failed ? 'FAILED' : 'PASS'}: ${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
