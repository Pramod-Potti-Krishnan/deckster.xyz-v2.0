// F-N2 (Natural Lip Movement) + F-N3 (Cleaner, Smoother Gestures) quantitative proof & mutant suite (CA2-228, OWNER-F).
//
//   node scripts/test-studio-avatar-fn2-fn3.mjs
//
// Runs both pure, import-free TypeScript modules (`lib/avatar-lip-sync.ts`, `lib/avatar-gesture-motion.ts`)
// through `ts.transpileModule` into a BARE `vm` context (no `require`, no DOM, no React, no `console`),
// verifying:
//   A. Purity & strict default-OFF feature flags (exact "true" only).
//   B. F-N2 across 3 distinct realistic speech utterances (3.6s, 4.4s, 4.8s at 60 fps, 10 ms PCM envelopes):
//      - Silent frames closed ratio >= 0.95 (target >= 0.98)
//      - Mouth change rate <= 10.0 changes/s (target <= 8.7 changes/s)
//      - Audio-to-lip onset & offset latency <= 80 ms on every speech burst and pause
//      - Immediate "closed" on utteranceId change, backward seek, inactive signal, !speaking, reducedMotion
//      - Clean level-based fallback (no G-N2 signal) still passing silence >= 95% and rate <= 10/s
//      - Zero 20 Hz wall-clock flicker on sustained steady vowel; talk frame index mapping
//   C. F-N3 quantitative gesture & rest motion checks:
//      - Pose crossfades span >= 200 ms (260 ms default), zero single-frame jumps (max 16.67 ms delta < 0.12),
//        opacity sum === 1.0 at every frame, reduced-motion instant snap
//      - Cooldown enforces <= 1 start per 2 s and >= 3.2 s default spacing across a 30 s simulated call
//      - Rest transform guarantees exact 0.0 drift across 600 consecutive rest frames (10 s)
//   D. 10 deliberate source mutants proving the suite catches every regression class.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const plain = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

const LIP_FILE = 'lib/avatar-lip-sync.ts'
const GESTURE_FILE = 'lib/avatar-gesture-motion.ts'
const FRAME_MS = 1000 / 60 // 16.6667 ms (60 fps)
const SPELLINGS = [undefined, '', 'false', 'TRUE', 'True', '1', 'yes', ' true', 'true ', 'true']

const compileCache = new Map()
function transpile(source, fileName) {
  const key = `${fileName}\0${source}`
  if (!compileCache.has(key)) {
    const out = ts.transpileModule(source, {
      fileName,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
        isolatedModules: true,
        strict: true,
      },
    })
    const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
    if (errors.length > 0) {
      throw new Error(`${fileName} failed to transpile: ${ts.flattenDiagnosticMessageText(errors[0].messageText, '\n')}`)
    }
    compileCache.set(key, out.outputText)
  }
  return compileCache.get(key)
}

/** Load an import-free TS module into a bare VM (no require, no console, no window/document). */
function loadBare(rel, { env = {}, overrideText } = {}) {
  const source = overrideText ?? read(rel)
  const js = transpile(source, rel)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { env: { ...env } },
  }
  vm.runInNewContext(js, sandbox, { filename: rel })
  return mod.exports
}

let passed = 0
const failed = []
function check(label, fn) {
  try {
    fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed.push(label)
    console.error(`FAIL ${label}: ${err?.message ?? err}`)
  }
}

// ---------------------------------------------------------------------------
// Synthetic 10 ms PCM amplitude envelope builder (OWNER-G G-N2 contract)
// ---------------------------------------------------------------------------

/**
 * Builds a realistic UtteranceTimingSignal with 10 ms frames from burst definitions.
 * Each burst: { startMs, endMs, syllables: Array<{ centerMs, widthMs, peak }>, dip?: { startMs, endMs } }
 */
function buildUtteranceSignal({ utteranceId, durationMs, bursts, sampleIntervalMs = 10, noiseFloor = 0.004 }) {
  const frames = []
  for (let t = 0; t <= durationMs; t += sampleIntervalMs) {
    let amp = noiseFloor
    for (const burst of bursts) {
      if (t >= burst.startMs && t <= burst.endMs) {
        // 25 ms natural vocal attack/release envelope at burst boundaries
        const attack = Math.min(1, (t - burst.startMs) / 25)
        const release = Math.min(1, (burst.endMs - t) / 25)
        const env = Math.min(attack, release)
        let syllAmp = 0.14 // voiced baseline inside burst
        for (const s of burst.syllables) {
          const dist = (t - s.centerMs) / s.widthMs
          const contribution = s.peak * Math.exp(-0.5 * dist * dist)
          if (contribution > syllAmp) syllAmp = contribution
        }
        // Optional brief intra-word consonant dip (e.g. 20 ms plosive closure)
        if (burst.dip && t >= burst.dip.startMs && t <= burst.dip.endMs) {
          syllAmp = 0.015
        }
        amp = Math.max(amp, env * syllAmp)
      }
    }
    frames.push({ tMs: t, amplitude: Math.min(1, Math.max(0, amp)) })
  }

  let currentAudioTimeMs = 0
  let active = true

  function getAmplitudeAt(tMs) {
    if (!Number.isFinite(tMs) || tMs < 0 || tMs > durationMs || frames.length === 0) return 0
    const idx = tMs / sampleIntervalMs
    const lo = Math.floor(idx)
    const hi = Math.min(frames.length - 1, lo + 1)
    if (lo >= frames.length - 1) return frames[frames.length - 1].amplitude
    const frac = idx - lo
    return frames[lo].amplitude * (1 - frac) + frames[hi].amplitude * frac
  }

  return {
    signal: {
      utteranceId,
      durationMs,
      sampleIntervalMs,
      frames,
      get active() { return active },
      set active(v) { active = Boolean(v) },
      getAudioTimeMs() { return currentAudioTimeMs },
      getAmplitudeAt,
    },
    setTimeMs(t) { currentAudioTimeMs = t },
    setActive(v) { active = Boolean(v) },
    bursts,
    durationMs,
  }
}

/** 3 distinct realistic speech utterances (3.6 s, 4.4 s, 4.8 s) with syllables, inter-word & punctuation pauses. */
const UTTERANCE_SPECS = [
  {
    name: 'Utterance 1 (3.9s crisp greeting + punctuation pause)',
    utteranceId: 'utt-greeting-01',
    durationMs: 3900,
    bursts: [
      {
        startMs: 350, endMs: 950,
        syllables: [
          { centerMs: 470, widthMs: 70, peak: 0.36 },
          { centerMs: 680, widthMs: 65, peak: 0.52 },
          { centerMs: 850, widthMs: 60, peak: 0.24 },
        ],
      },
      // 520 ms exclamation/punctuation pause
      {
        startMs: 1470, endMs: 2240,
        syllables: [
          { centerMs: 1590, widthMs: 65, peak: 0.28 },
          { centerMs: 1830, widthMs: 75, peak: 0.54 },
          { centerMs: 2090, widthMs: 70, peak: 0.32 },
        ],
      },
      // 340 ms inter-word pause
      {
        startMs: 2580, endMs: 3300,
        syllables: [
          { centerMs: 2700, widthMs: 65, peak: 0.48 },
          { centerMs: 2940, widthMs: 70, peak: 0.22 },
          { centerMs: 3170, widthMs: 60, peak: 0.40 },
        ],
      },
      // 600 ms trailing silence
    ],
  },
  {
    name: 'Utterance 2 (4.4s multi-clause explanation + intra-word dip)',
    utteranceId: 'utt-explain-02',
    durationMs: 4400,
    bursts: [
      {
        startMs: 350, endMs: 1180,
        syllables: [
          { centerMs: 470, widthMs: 60, peak: 0.20 },
          { centerMs: 680, widthMs: 70, peak: 0.48 },
          { centerMs: 930, widthMs: 65, peak: 0.30 },
          { centerMs: 1090, widthMs: 55, peak: 0.50 },
        ],
        // 20 ms brief plosive dip inside word: must NOT slam mouth shut
        dip: { startMs: 785, endMs: 805 },
      },
      // 420 ms comma pause
      {
        startMs: 1600, endMs: 2220,
        syllables: [
          { centerMs: 1730, widthMs: 70, peak: 0.56 },
          { centerMs: 2020, widthMs: 80, peak: 0.26 },
        ],
      },
      // 480 ms clause pause
      {
        startMs: 2700, endMs: 3820,
        syllables: [
          { centerMs: 2840, widthMs: 65, peak: 0.34 },
          { centerMs: 3080, widthMs: 70, peak: 0.55 },
          { centerMs: 3340, widthMs: 65, peak: 0.18 },
          { centerMs: 3620, widthMs: 80, peak: 0.46 },
        ],
      },
      // 580 ms trailing silence
    ],
  },
  {
    name: 'Utterance 3 (4.8s expressive closing + sustained vowel)',
    utteranceId: 'utt-closing-03',
    durationMs: 4800,
    bursts: [
      {
        startMs: 400, endMs: 860,
        syllables: [
          { centerMs: 530, widthMs: 65, peak: 0.46 },
          { centerMs: 740, widthMs: 55, peak: 0.22 },
        ],
      },
      // 380 ms pause
      {
        startMs: 1240, endMs: 2260,
        syllables: [
          { centerMs: 1400, widthMs: 85, peak: 0.58 },
          { centerMs: 1760, widthMs: 95, peak: 0.52 },
          { centerMs: 2100, widthMs: 65, peak: 0.26 },
        ],
      },
      // 440 ms punctuation pause
      {
        startMs: 2700, endMs: 3250,
        syllables: [
          { centerMs: 2840, widthMs: 65, peak: 0.30 },
          { centerMs: 3090, widthMs: 70, peak: 0.50 },
        ],
      },
      // 320 ms pause
      {
        startMs: 3570, endMs: 4160,
        syllables: [
          { centerMs: 3720, widthMs: 70, peak: 0.48 },
          { centerMs: 3980, widthMs: 75, peak: 0.20 },
        ],
      },
      // 640 ms trailing silence
    ],
  },
]

function isInBurst(tMs, bursts) {
  return bursts.some(b => tMs >= b.startMs && tMs <= b.endMs)
}

function simulateUtterance(lipMod, spec, { useSignal = true } = {}) {
  const { signal, setTimeMs, bursts, durationMs } = buildUtteranceSignal(spec)
  let mem = lipMod.NATURAL_LIP_REST
  const timeline = []
  let changes = 0
  const changeTimes = []
  let prevOpenChangedAtMs = null
  let minOpenHoldMs = Infinity
  let silentFrames = 0
  let silentClosedFrames = 0
  const shapesSeen = new Set()

  for (let frameIdx = 0; ; frameIdx++) {
    const tMs = frameIdx * FRAME_MS
    if (tMs > durationMs) break
    setTimeMs(tMs)
    const level = signal.getAmplitudeAt(tMs)
    const prevMouth = mem.mouth
    const step = lipMod.stepNaturalLipSync(
      {
        speaking: true,
        reduced: false,
        nowMs: tMs,
        level,
        signal: useSignal ? signal : null,
      },
      mem,
    )
    mem = step.memory
    if (step.changed) {
      changes++
      changeTimes.push(tMs)
      if (prevMouth !== 'closed' && step.sample.mouth !== 'closed' && prevOpenChangedAtMs !== null) {
        const hold = tMs - prevOpenChangedAtMs
        if (hold < minOpenHoldMs) minOpenHoldMs = hold
      }
      prevOpenChangedAtMs = step.sample.mouth === 'closed' ? null : tMs
    }
    shapesSeen.add(step.sample.mouth)
    timeline.push({ tMs, mouth: step.sample.mouth, mix: step.sample.mouthMix, amp: level })

    // Strict silence check: every frame outside all speech bursts (true silence)
    if (!isInBurst(tMs, bursts)) {
      silentFrames++
      if (step.sample.mouth === 'closed') silentClosedFrames++
    }
  }

  const silentClosedRatio = silentFrames > 0 ? silentClosedFrames / silentFrames : 1
  const changesPerSec = changes / (durationMs / 1000)

  // Max mouth changes in any 1.0 s sliding window (AV-G2.2 <= 6)
  let maxChangesIn1sWindow = 0
  for (let i = 0; i < changeTimes.length; i++) {
    let count = 0
    for (let j = i; j < changeTimes.length && changeTimes[j] < changeTimes[i] + 1000; j++) {
      count++
    }
    if (count > maxChangesIn1sWindow) maxChangesIn1sWindow = count
  }

  // Measure onset & offset latencies for every burst
  const onsetLatenciesMs = []
  const offsetLatenciesMs = []
  for (let i = 0; i < bursts.length; i++) {
    const b = bursts[i]
    const prevEnd = i > 0 ? bursts[i - 1].endMs : 0
    const nextStart = i + 1 < bursts.length ? bursts[i + 1].startMs : durationMs

    // Onset: first open frame in (prevEnd + 80, b.endMs]
    const onsetSearchStart = i > 0 ? Math.max(prevEnd + 80, b.startMs - 100) : 0
    const firstOpen = timeline.find(f => f.tMs >= onsetSearchStart && f.tMs <= b.endMs && f.mouth !== 'closed')
    assert.ok(firstOpen, `${spec.name} burst ${i} never opened`)
    onsetLatenciesMs.push(Math.abs(firstOpen.tMs - b.startMs))

    // Offset: first closed frame at/after b.endMs - 40 before nextStart - 40
    const offsetSearchStart = Math.max(b.startMs + 50, b.endMs - 40)
    const offsetSearchEnd = Math.min(durationMs, nextStart - 20)
    const firstClosed = timeline.find(f => f.tMs >= offsetSearchStart && f.tMs <= offsetSearchEnd && f.mouth === 'closed')
    assert.ok(firstClosed, `${spec.name} burst ${i} never closed after ${b.endMs} ms`)
    offsetLatenciesMs.push(Math.abs(firstClosed.tMs - b.endMs))
  }

  const maxOnsetMs = Math.max(...onsetLatenciesMs)
  const maxOffsetMs = Math.max(...offsetLatenciesMs)

  return {
    silentFrames,
    silentClosedFrames,
    silentClosedRatio,
    changes,
    changesPerSec,
    maxChangesIn1sWindow,
    minOpenHoldMs,
    maxOnsetMs,
    maxOffsetMs,
    shapesSeen: [...shapesSeen],
    timeline,
  }
}

// ---------------------------------------------------------------------------
// Reusable assertion suites (called both on real code and on mutants)
// ---------------------------------------------------------------------------

function verifyLipFlags(lipMod) {
  assert.equal(lipMod.AVATAR_LIP_SYNC_FLAG, 'NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED')
  for (const val of SPELLINGS) {
    const env = val === undefined ? {} : { [lipMod.AVATAR_LIP_SYNC_FLAG]: val }
    assert.equal(lipMod.avatarLipSyncOn(env), val === 'true', `flag spelling ${JSON.stringify(val)}`)
  }
  assert.equal(lipMod.avatarLipSyncOn(null), false)
  assert.equal(lipMod.avatarLipSyncOn(undefined), false)
}

function verifyLipUtterances(lipMod, { strictTarget = true } = {}) {
  const metrics = []
  for (const spec of UTTERANCE_SPECS) {
    const m = simulateUtterance(lipMod, spec, { useSignal: true })
    assert.ok(
      m.silentClosedRatio >= 0.95,
      `${spec.name}: silentClosedRatio ${m.silentClosedRatio.toFixed(4)} < 0.95`,
    )
    if (strictTarget) {
      assert.ok(
        m.silentClosedRatio >= 0.98,
        `${spec.name}: silentClosedRatio ${m.silentClosedRatio.toFixed(4)} < 0.98 target`,
      )
    }
    assert.ok(
      m.changesPerSec <= 10.0,
      `${spec.name}: changesPerSec ${m.changesPerSec.toFixed(2)} > 10.0`,
    )
    if (strictTarget) {
      assert.ok(
        m.changesPerSec <= 5.0,
        `${spec.name}: changesPerSec ${m.changesPerSec.toFixed(2)} > 5.0 (AV-G2.2)`,
      )
      assert.ok(
        m.maxChangesIn1sWindow <= 6,
        `${spec.name}: maxChangesIn1sWindow ${m.maxChangesIn1sWindow} > 6 (AV-G2.2)`,
      )
      assert.ok(
        m.minOpenHoldMs >= 100,
        `${spec.name}: minOpenHoldMs ${m.minOpenHoldMs.toFixed(1)} ms < 100 ms (AV-G2.2)`,
      )
    }
    assert.ok(m.changesPerSec >= 1.5, `${spec.name}: mouth too static (${m.changesPerSec.toFixed(2)} changes/s)`)
    assert.ok(m.shapesSeen.length >= 4, `${spec.name}: expected >= 4 distinct mouth shapes, got ${m.shapesSeen.join(',')}`)
    assert.ok(m.shapesSeen.includes('closed'), `${spec.name}: missing closed shape`)
    assert.ok(m.shapesSeen.includes('slight'), `${spec.name}: missing slight shape`)
    assert.ok(
      m.shapesSeen.includes('ah') || m.shapesSeen.includes('ee'),
      `${spec.name}: missing ah/ee shape`,
    )
    assert.ok(
      m.shapesSeen.includes('oh') || m.shapesSeen.includes('oo'),
      `${spec.name}: missing oh/oo shape`,
    )
    assert.ok(m.maxOnsetMs <= 80, `${spec.name}: maxOnsetMs ${m.maxOnsetMs.toFixed(1)} > 80 ms`)
    assert.ok(m.maxOffsetMs <= 80, `${spec.name}: maxOffsetMs ${m.maxOffsetMs.toFixed(1)} > 80 ms`)
    metrics.push({ name: spec.name, ...m })
  }
  const meanRate = metrics.reduce((acc, m) => acc + m.changesPerSec, 0) / metrics.length
  if (strictTarget) {
    assert.ok(meanRate <= 5.0, `mean mouth change rate ${meanRate.toFixed(2)}/s > 5.0/s (AV-G2.2)`)
  }
  return metrics
}

function verifyLipResetsAndGuards(lipMod) {
  const u1 = buildUtteranceSignal(UTTERANCE_SPECS[0])
  let mem = lipMod.NATURAL_LIP_REST

  // Drive into an open mouth state mid-burst
  for (let t = 300; t <= 650; t += FRAME_MS) {
    u1.setTimeMs(t)
    const res = lipMod.stepNaturalLipSync({ speaking: true, nowMs: t, level: 0.4, signal: u1.signal }, mem)
    mem = res.memory
  }
  assert.notEqual(mem.mouth, 'closed', 'expected open mouth mid-burst before guard checks')

  // 1. Utterance id change -> immediate closed
  const u2 = buildUtteranceSignal(UTTERANCE_SPECS[1])
  u2.setTimeMs(700) // even mid-burst of u2, utteranceId change resets cleanly to closed!
  const resUttChange = lipMod.stepNaturalLipSync({ speaking: true, nowMs: 700, level: 0.5, signal: u2.signal }, mem)
  assert.equal(resUttChange.sample.mouth, 'closed', 'utteranceId change must immediately close')
  assert.equal(resUttChange.sample.mouthMix, 1)
  assert.equal(resUttChange.changed, true)

  // 2. Seek backward -> immediate closed
  u1.setTimeMs(450) // < 650 ms
  const resBackward = lipMod.stepNaturalLipSync({ speaking: true, nowMs: 450, level: 0.4, signal: u1.signal }, mem)
  assert.equal(resBackward.sample.mouth, 'closed', 'backward seek must immediately close')
  assert.equal(resBackward.changed, true)

  // 3. Inactive signal -> immediate closed
  u1.setTimeMs(667)
  u1.setActive(false)
  const resInactive = lipMod.stepNaturalLipSync({ speaking: true, nowMs: 667, level: 0.5, signal: u1.signal }, mem)
  assert.equal(resInactive.sample.mouth, 'closed', 'inactive signal must immediately close')
  assert.equal(resInactive.changed, true)
  u1.setActive(true)

  // 4. !speaking -> immediate closed
  const resNotSpeaking = lipMod.stepNaturalLipSync({ speaking: false, nowMs: 667, level: 0.5, signal: u1.signal }, mem)
  assert.equal(resNotSpeaking.sample.mouth, 'closed', '!speaking must immediately close')
  assert.equal(resNotSpeaking.changed, true)

  // 5. reducedMotion -> immediate closed
  const resReduced = lipMod.stepNaturalLipSync({ speaking: true, reduced: true, nowMs: 667, level: 0.5, signal: u1.signal }, mem)
  assert.equal(resReduced.sample.mouth, 'closed', 'reducedMotion must immediately close')
  assert.equal(resReduced.changed, true)

  // 6. Sustained steady vowel (2 s constant 0.35 amplitude): zero 20 Hz clock flicker!
  let steadyMem = lipMod.NATURAL_LIP_REST
  let steadyChanges = 0
  for (let t = 0; t <= 2000; t += FRAME_MS) {
    const r = lipMod.stepNaturalLipSync({ speaking: true, nowMs: t, level: 0.35, signal: null }, steadyMem)
    steadyMem = r.memory
    if (r.changed) steadyChanges++
  }
  assert.equal(steadyChanges, 1, `steady sustained level must open once and hold steady (got ${steadyChanges} changes)`)
}

function verifyGestureFlags(gestMod) {
  assert.equal(gestMod.AVATAR_SMOOTH_GESTURES_FLAG, 'NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED')
  for (const val of SPELLINGS) {
    const env = val === undefined ? {} : { [gestMod.AVATAR_SMOOTH_GESTURES_FLAG]: val }
    assert.equal(gestMod.avatarSmoothGesturesOn(env), val === 'true', `flag spelling ${JSON.stringify(val)}`)
  }
  assert.equal(gestMod.avatarSmoothGesturesOn(null), false)
  assert.equal(gestMod.avatarSmoothGesturesOn(undefined), false)
}

function verifyPoseBlending(gestMod) {
  assert.ok(gestMod.GESTURE_EASE_MS >= 250 && gestMod.GESTURE_EASE_MS <= 400, `GESTURE_EASE_MS (${gestMod.GESTURE_EASE_MS}) outside AV-G3.4 [250..400] ms`)
  let state = gestMod.INITIAL_POSE_BLEND_STATE
  // Initial frame
  let res = gestMod.stepPoseBlend(state, 'idle_0', 0)
  state = res.state
  assert.equal(res.transitioning, false)
  assert.deepEqual(plain(res.frames), [{ id: 'idle_0', opacity: 1 }])

  // Drive 3 sequential pose transitions at 60 fps (including one attempting a too-short easeMs = 50!)
  const sequence = [
    { startMs: 100, target: 'lean_in', easeMs: undefined },
    { startMs: 700, target: 'nod_peak', easeMs: 50 }, // must clamp to >= 200 ms!
    { startMs: 1300, target: 'idle_0', easeMs: 340 },
  ]

  let maxDeltaDefault60Hz = 0
  const transitionSpansMs = []

  for (const stepSpec of sequence) {
    let prevOpacities = new Map([[state.toId, 1]])
    let startedAt = null
    let settledAt = null

    for (let t = stepSpec.startMs; t <= stepSpec.startMs + 500; t += FRAME_MS) {
      res = gestMod.stepPoseBlend(state, stepSpec.target, t, stepSpec.easeMs)
      state = res.state

      // Opacity sum must equal 1.0 at every single frame
      const sum = res.frames.reduce((acc, f) => acc + f.opacity, 0)
      assert.ok(Math.abs(sum - 1.0) < 1e-12, `opacity sum ${sum} !== 1.0 at t=${t}`)
      for (const f of res.frames) {
        assert.ok(f.opacity >= 0 && f.opacity <= 1, `invalid opacity ${f.opacity}`)
      }

      if (res.transitioning && startedAt === null) startedAt = t
      if (!res.transitioning && startedAt !== null && settledAt === null) settledAt = t

      // Measure per-frame delta on target frame
      const currMap = new Map(res.frames.map(f => [f.id, f.opacity]))
      const targetNow = currMap.get(stepSpec.target) ?? 0
      const targetPrev = prevOpacities.get(stepSpec.target) ?? 0
      const delta = Math.abs(targetNow - targetPrev)
      assert.ok(delta < 0.25, `single-frame jump detected: delta=${delta.toFixed(4)} at t=${t}`)
      if (stepSpec.easeMs === undefined || stepSpec.easeMs >= 340) {
        if (delta > maxDeltaDefault60Hz) maxDeltaDefault60Hz = delta
      }
      prevOpacities = currMap
    }

    assert.ok(startedAt !== null && settledAt !== null, `transition to ${stepSpec.target} did not start/settle`)
    const span = settledAt - startedAt
    assert.ok(span >= 200, `transition to ${stepSpec.target} lasted ${span.toFixed(1)} ms < 200 ms`)
    transitionSpansMs.push(span)
  }

  assert.ok(
    maxDeltaDefault60Hz < 0.12,
    `default ease max single 60Hz (16.67ms) frame delta ${maxDeltaDefault60Hz.toFixed(4)} >= 0.12`,
  )

  // AV-G3.4: 30 Hz (33.33 ms step) max opacity step must be <= 0.15
  const FRAME_30HZ_MS = 1000 / 30
  let s30 = gestMod.stepPoseBlend(gestMod.INITIAL_POSE_BLEND_STATE, 'idle_0', 0).state
  let prevTarget30 = 0
  let maxDelta30Hz = 0
  for (let t = 100; t <= 600; t += FRAME_30HZ_MS) {
    const r30 = gestMod.stepPoseBlend(s30, 'nod_peak', t)
    s30 = r30.state
    const sum30 = r30.frames.reduce((acc, f) => acc + f.opacity, 0)
    assert.ok(Math.abs(sum30 - 1.0) < 1e-12, `30Hz opacity sum ${sum30} !== 1.0 at t=${t}`)
    const targetNow = r30.frames.find(f => f.id === 'nod_peak')?.opacity ?? 0
    const delta30 = Math.abs(targetNow - prevTarget30)
    if (delta30 > maxDelta30Hz) maxDelta30Hz = delta30
    prevTarget30 = targetNow
  }
  assert.ok(
    maxDelta30Hz <= 0.15,
    `30Hz (33.33ms) max single-frame opacity step ${maxDelta30Hz.toFixed(4)} > 0.15 (AV-G3.4)`,
  )

  // Reduced-motion instant snap
  const instant = gestMod.stepPoseBlend(state, 'celebrate', 2500, 340, { instant: true })
  assert.equal(instant.transitioning, false)
  assert.deepEqual(plain(instant.frames), [{ id: 'celebrate', opacity: 1 }])

  return { maxDeltaDefault60Hz, maxDelta30Hz, transitionSpansMs }
}

function verifyGestureCooldown(gestMod) {
  assert.ok(gestMod.GESTURE_COOLDOWN_MS >= 3000, `GESTURE_COOLDOWN_MS (${gestMod.GESTURE_COOLDOWN_MS}) < 3000`)

  // 30-second simulated call at 60 fps trying to start a gesture on EVERY frame
  const startTimes = []
  let lastStartMs = null
  for (let t = 0; t <= 30_000; t += FRAME_MS) {
    if (gestMod.canStartGesture(lastStartMs, t)) {
      startTimes.push(t)
      lastStartMs = t
    }
  }

  assert.ok(startTimes.length >= 8 && startTimes.length <= 10, `expected 8-10 starts in 30s, got ${startTimes.length}`)

  // Every consecutive pair must be >= 3200 ms apart
  let minSpacingMs = Infinity
  for (let i = 1; i < startTimes.length; i++) {
    const gap = startTimes[i] - startTimes[i - 1]
    if (gap < minSpacingMs) minSpacingMs = gap
    assert.ok(gap >= 3200, `gesture spacing ${gap.toFixed(1)} ms < 3200 ms`)
  }

  // Sliding 2000 ms window must NEVER contain > 1 start (CA2-228 <= 1 start / 2 s)
  for (let i = 0; i < startTimes.length; i++) {
    const inWindow = startTimes.filter(t => t >= startTimes[i] && t < startTimes[i] + 2000)
    assert.ok(inWindow.length <= 1, `more than 1 gesture start inside 2000 ms window at ${startTimes[i]} ms`)
  }

  // Hard 2000 ms floor even if caller passes a too-small cooldownMs (e.g. 400 ms)
  assert.equal(gestMod.canStartGesture(1000, 2500, 400), false, 'cooldown < 2000 ms must be clamped to >= 2000 ms')
  assert.equal(gestMod.canStartGesture(1000, 3000, 400), true)

  // nextGestureCooldownMs floor check across hostile inputs
  for (const base of [0, -100, 500, 2500, 4000, Number.NaN]) {
    for (const r of [0, 0.25, 0.5, 1, -2, 5, Number.NaN]) {
      const delay = gestMod.nextGestureCooldownMs(base, r)
      assert.ok(delay >= 3200, `nextGestureCooldownMs(${base}, ${r}) = ${delay} < 3200`)
      const custom = gestMod.nextGestureCooldownMs(base, r, 4500)
      assert.ok(custom >= 4500, `nextGestureCooldownMs(${base}, ${r}, 4500) = ${custom} < 4500`)
    }
  }

  return { startCount: startTimes.length, minSpacingMs }
}

function verifyRestTransform(gestMod) {
  let maxDrift = 0
  for (let frame = 0; frame < 600; frame++) {
    const tr = gestMod.calmRestTransform()
    assert.equal(tr.breathY, 0, `frame ${frame}: breathY !== 0`)
    assert.equal(tr.headDriftX, 0, `frame ${frame}: headDriftX !== 0`)
    assert.equal(tr.headDriftY, 0, `frame ${frame}: headDriftY !== 0`)
    maxDrift = Math.max(maxDrift, Math.abs(tr.breathY), Math.abs(tr.headDriftX), Math.abs(tr.headDriftY))
  }
  assert.equal(maxDrift, 0)
  return { maxDrift }
}

// ===========================================================================
// RUN REAL SUITE
// ===========================================================================

const lipSrc = read(LIP_FILE)
const gestSrc = read(GESTURE_FILE)
const lipMod = loadBare(LIP_FILE)
const gestMod = loadBare(GESTURE_FILE)

check('A1. Purity: import-free, zero console.*, zero DOM/React in both modules', () => {
  for (const [name, src] of [[LIP_FILE, lipSrc], [GESTURE_FILE, gestSrc]]) {
    const clean = stripComments(src)
    assert.ok(!/\bimport\s+/.test(clean), `${name} must be import-free`)
    assert.ok(!/\brequire\s*\(/.test(clean), `${name} must not call require()`)
    assert.ok(!/\bconsole\s*\./.test(clean), `${name} must have zero console.* calls`)
    assert.ok(!/\b(window|document|HTMLElement|CanvasRenderingContext2D|React)\b/.test(clean), `${name} must have zero DOM/React refs`)
  }
  assert.ok(Object.isFrozen(lipMod.NATURAL_LIP_REST), 'NATURAL_LIP_REST must be frozen')
  assert.ok(Object.isFrozen(gestMod.INITIAL_POSE_BLEND_STATE), 'INITIAL_POSE_BLEND_STATE must be frozen')
  assert.ok(Object.isFrozen(gestMod.calmRestTransform()), 'calmRestTransform() result must be frozen')
})

check('A2. Flags default OFF and require exact "true" (F-N2 + F-N3)', () => {
  assert.equal(lipMod.AVATAR_LIP_SYNC_ENABLED, false)
  assert.equal(gestMod.AVATAR_SMOOTH_GESTURES_ENABLED, false)
  assert.equal(loadBare(LIP_FILE, { env: { NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: 'true' } }).AVATAR_LIP_SYNC_ENABLED, true)
  assert.equal(loadBare(GESTURE_FILE, { env: { NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true' } }).AVATAR_SMOOTH_GESTURES_ENABLED, true)
  verifyLipFlags(lipMod)
  verifyGestureFlags(gestMod)
})

let utteranceMetrics = []
check('B1. F-N2 quantitative speech alignment across 3 realistic utterances (G-N2 signal + AV-G2.2)', () => {
  utteranceMetrics = verifyLipUtterances(lipMod, { strictTarget: true })
  const meanRate = utteranceMetrics.reduce((acc, m) => acc + m.changesPerSec, 0) / utteranceMetrics.length
  for (const m of utteranceMetrics) {
    console.log(
      `   [metric] ${m.name}: silentClosed=${(m.silentClosedRatio * 100).toFixed(2)}% (${m.silentClosedFrames}/${m.silentFrames}), ` +
      `rate=${m.changesPerSec.toFixed(2)}/s, max1sWin=${m.maxChangesIn1sWindow}, minOpenHold=${m.minOpenHoldMs.toFixed(1)}ms, ` +
      `maxOnset=${m.maxOnsetMs.toFixed(1)}ms, maxOffset=${m.maxOffsetMs.toFixed(1)}ms, shapes=[${m.shapesSeen.join(',')}]`,
    )
  }
  console.log(`   [metric] F-N2 3-utterance mean rate=${meanRate.toFixed(2)}/s (AV-G2.2 <= 5.0/s)`)
})

check('B2. F-N2 intra-word 20 ms consonant dip stays open without slamming shut', () => {
  const m2 = utteranceMetrics[1]
  // Burst 0 in Utterance 2 has dip at [785..805 ms]
  const duringDip = m2.timeline.filter(f => f.tMs >= 770 && f.tMs <= 820)
  assert.ok(duringDip.length > 0)
  assert.ok(duringDip.every(f => f.mouth !== 'closed'), 'mouth must not slam closed during 20 ms intra-word dip')
})

check('B3. F-N2 resets & guards: utteranceId change, backward seek, inactive, !speaking, reducedMotion, no 20Hz flicker', () => {
  verifyLipResetsAndGuards(lipMod)
})

let fallbackMetrics = []
check('B4. F-N2 fallback without UtteranceTimingSignal (direct level) passes silence >= 95%, rate <= 10/s, latency <= 80ms', () => {
  for (const spec of UTTERANCE_SPECS) {
    const m = simulateUtterance(lipMod, spec, { useSignal: false })
    console.log(
      `   [fallback] ${spec.name}: silentClosed=${(m.silentClosedRatio * 100).toFixed(2)}% (${m.silentClosedFrames}/${m.silentFrames}), ` +
      `rate=${m.changesPerSec.toFixed(2)}/s, maxOnset=${m.maxOnsetMs.toFixed(1)}ms, maxOffset=${m.maxOffsetMs.toFixed(1)}ms`,
    )
    assert.ok(m.silentClosedRatio >= 0.95, `fallback ${spec.name}: silentClosedRatio ${m.silentClosedRatio.toFixed(4)} < 0.95`)
    assert.ok(m.changesPerSec <= 10.0, `fallback ${spec.name}: changesPerSec ${m.changesPerSec.toFixed(2)} > 10.0`)
    assert.ok(m.maxOnsetMs <= 80, `fallback ${spec.name}: maxOnsetMs ${m.maxOnsetMs.toFixed(1)} > 80`)
    assert.ok(m.maxOffsetMs <= 80, `fallback ${spec.name}: maxOffsetMs ${m.maxOffsetMs.toFixed(1)} > 80`)
    fallbackMetrics.push({ name: spec.name, ...m })
  }
})

check('B5. F-N2 naturalTalkFrameIndex maps all 8 mouth shapes cleanly across frame counts', () => {
  const mk = mouth => ({ mouth, previousMouth: 'closed', mouthMix: 1 })
  // 4-frame talk clip: 0=closed, 1=slight/fv/mbp, 2=ee/oh/oo, 3=ah
  assert.equal(lipMod.naturalTalkFrameIndex(mk('closed'), 4), 0)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('slight'), 4), 1)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('fv'), 4), 1)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('mbp'), 4), 1)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ee'), 4), 2)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('oh'), 4), 2)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('oo'), 4), 2)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ah'), 4), 3)
  // Edge frame counts
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ah'), 0), 0)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ah'), 1), 0)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ah'), 2), 1)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ee'), 5), 2)
  assert.equal(lipMod.naturalTalkFrameIndex(mk('ah'), 5), 4)
})

check('C1. F-N3 cubicSmoothstep boundary, clamping, monotonicity, and AV-G3.3 25/50/75% curve bands', () => {
  assert.equal(gestMod.cubicSmoothstep(-1), 0)
  assert.equal(gestMod.cubicSmoothstep(0), 0)
  assert.equal(gestMod.cubicSmoothstep(0.5), 0.5)
  assert.equal(gestMod.cubicSmoothstep(1), 1)
  assert.equal(gestMod.cubicSmoothstep(2), 1)
  assert.equal(gestMod.cubicSmoothstep(Number.NaN), 0)
  // AV-G3.3 easing curve checkpoints
  const q25 = gestMod.cubicSmoothstep(0.25)
  const q50 = gestMod.cubicSmoothstep(0.50)
  const q75 = gestMod.cubicSmoothstep(0.75)
  assert.ok(q25 >= 0.08 && q25 <= 0.22, `cubicSmoothstep(0.25)=${q25} outside [0.08..0.22]`)
  assert.ok(q50 >= 0.45 && q50 <= 0.55, `cubicSmoothstep(0.50)=${q50} outside [0.45..0.55]`)
  assert.ok(q75 >= 0.78 && q75 <= 0.92, `cubicSmoothstep(0.75)=${q75} outside [0.78..0.92]`)
  console.log(`   [metric] F-N3 cubicSmoothstep: 25%=${q25.toFixed(5)}, 50%=${q50.toFixed(5)}, 75%=${q75.toFixed(5)}`)
  let prev = 0
  for (let i = 0; i <= 100; i++) {
    const v = gestMod.cubicSmoothstep(i / 100)
    assert.ok(v >= prev && v <= 1, `non-monotonic at ${i / 100}`)
    prev = v
  }
})

let poseMetrics = null
check('C2. F-N3 pose crossfade >= 200 ms (340 ms default, AV-G3.4 250-400ms), 30Hz step <= 0.15, 60Hz < 0.12, opacity sum === 1.0', () => {
  poseMetrics = verifyPoseBlending(gestMod)
  console.log(
    `   [metric] F-N3 pose blend: spans=[${poseMetrics.transitionSpansMs.map(s => `${s.toFixed(1)}ms`).join(', ')}], ` +
    `max60HzDelta=${poseMetrics.maxDeltaDefault60Hz.toFixed(4)} (< 0.12), max30HzDelta=${poseMetrics.maxDelta30Hz.toFixed(4)} (<= 0.15)`,
  )
})

let cooldownMetrics = null
check('C3. F-N3 gesture cooldown <= 1 start / 2 s and >= 3.2 s default spacing over 30 s simulated call', () => {
  cooldownMetrics = verifyGestureCooldown(gestMod)
  console.log(
    `   [metric] F-N3 cooldown (30s): starts=${cooldownMetrics.startCount}, minSpacing=${cooldownMetrics.minSpacingMs.toFixed(1)}ms`,
  )
})

check('C4. F-N3 rest transform guarantees exact 0.0 drift across 600 consecutive rest frames (10 s)', () => {
  const { maxDrift } = verifyRestTransform(gestMod)
  console.log(`   [metric] F-N3 rest transform (600 frames): maxDrift=${maxDrift.toFixed(1)}`)
})

// ===========================================================================
// D. DELIBERATE MUTANT REGRESSION SUITE (10 MUTANTS)
// ===========================================================================

function expectMutantCaught(label, file, mutateSource, verifyFn) {
  check(label, () => {
    const original = read(file)
    const mutated = mutateSource(original)
    assert.notEqual(mutated, original, `mutant transform for "${label}" did not change source`)
    const mod = loadBare(file, { overrideText: mutated })
    let caught = false
    try {
      verifyFn(mod)
    } catch {
      caught = true
    }
    assert.equal(caught, true, `mutant "${label}" survived without failing assertions!`)
  })
}

expectMutantCaught(
  'D1. Mutant caught: F-N2 20 Hz wall-clock flicker breaks change-rate & steady-vowel checks',
  LIP_FILE,
  src => src.replace(
    'if (holdElapsedMs >= LIP_MIN_HOLD_MS && (bandChanged || syllablePeak)) {',
    'if (holdElapsedMs >= 50) {',
  ).replace(
    'const candidateMouth = selectOpenMouth(candidateBand, nextSyllableCount)',
    "const candidateMouth = (['ah', 'ee', 'oh', 'oo'] as const)[Math.floor(audioTimeMs / 50) % 4]!",
  ),
  mod => { verifyLipUtterances(mod, { strictTarget: false }); verifyLipResetsAndGuards(mod) },
)

expectMutantCaught(
  'D2. Mutant caught: F-N2 silence gate removed (mouth opens during silence)',
  LIP_FILE,
  src => src.replace('export const LIP_OPEN_THRESHOLD = 0.045', 'export const LIP_OPEN_THRESHOLD = 0.001')
    .replace('export const LIP_CLOSE_THRESHOLD = 0.030', 'export const LIP_CLOSE_THRESHOLD = 0.0005'),
  mod => verifyLipUtterances(mod, { strictTarget: false }),
)

expectMutantCaught(
  'D3. Mutant caught: F-N2 slow silence close (220 ms) fails offset latency & silent ratio',
  LIP_FILE,
  src => src.replace('export const LIP_SILENCE_CLOSE_MS = 35', 'export const LIP_SILENCE_CLOSE_MS = 220'),
  mod => verifyLipUtterances(mod, { strictTarget: false }),
)

expectMutantCaught(
  'D4. Mutant caught: F-N2 broken utteranceId / backward seek reset',
  LIP_FILE,
  src => src.replace('if (utteranceChanged || clockWentBackward) {', 'if (false && (utteranceChanged || clockWentBackward)) {'),
  mod => verifyLipResetsAndGuards(mod),
)

expectMutantCaught(
  'D5. Mutant caught: F-N2 lip-sync flag accepts non-"true" ("TRUE")',
  LIP_FILE,
  src => src.replace(
    "return Boolean(env && env[AVATAR_LIP_SYNC_FLAG] === 'true')",
    "return Boolean(env && String(env[AVATAR_LIP_SYNC_FLAG]).toLowerCase() === 'true')",
  ),
  mod => verifyLipFlags(mod),
)

expectMutantCaught(
  'D6. Mutant caught: F-N3 ease duration < 200 ms (50 ms) fails span & delta checks',
  GESTURE_FILE,
  src => src.replace('const MIN_GESTURE_EASE_MS = 200', 'const MIN_GESTURE_EASE_MS = 50')
    .replace('export const GESTURE_EASE_MS = 340', 'export const GESTURE_EASE_MS = 50'),
  mod => verifyPoseBlending(mod),
)

expectMutantCaught(
  'D7. Mutant caught: F-N3 single-frame jump in stepPoseBlend (no crossfade)',
  GESTURE_FILE,
  src => src.replace(
    `    return {\n      frames: [\n        { id: fromId, opacity: 1 },\n        { id: targetFrame, opacity: 0 },\n      ],\n      state: nextState,\n      transitioning: true,\n    }`,
    `    return {\n      frames: [{ id: targetFrame, opacity: 1 }],\n      state: { currentId: targetFrame, fromId: null, toId: targetFrame, startedAtMs: t, easeMs: effectiveEaseMs },\n      transitioning: false,\n    }`,
  ),
  mod => verifyPoseBlending(mod),
)

expectMutantCaught(
  'D8. Mutant caught: F-N3 gesture cooldown < 2000 ms (500 ms) fails rate & spacing checks',
  GESTURE_FILE,
  src => src.replace('const MIN_GESTURE_COOLDOWN_MS = 2000', 'const MIN_GESTURE_COOLDOWN_MS = 500')
    .replace('export const GESTURE_COOLDOWN_MS = 3200', 'export const GESTURE_COOLDOWN_MS = 500'),
  mod => verifyGestureCooldown(mod),
)

expectMutantCaught(
  'D9. Mutant caught: F-N3 non-zero rest drift fails 600-frame zero-drift check',
  GESTURE_FILE,
  src => src.replace('breathY: 0,', 'breathY: 0.35 as unknown as 0,'),
  mod => verifyRestTransform(mod),
)

expectMutantCaught(
  'D10. Mutant caught: F-N3 smooth-gestures flag accepts non-"true" ("1")',
  GESTURE_FILE,
  src => src.replace(
    "return Boolean(env && env[AVATAR_SMOOTH_GESTURES_FLAG] === 'true')",
    "return Boolean(env && (env[AVATAR_SMOOTH_GESTURES_FLAG] === 'true' || env[AVATAR_SMOOTH_GESTURES_FLAG] === '1'))",
  ),
  mod => verifyGestureFlags(mod),
)

// Summary
console.log(`\nSUMMARY: ${passed} passed, ${failed.length} failed`)
if (failed.length > 0) {
  console.error('FAILED CHECKS:', failed.join(', '))
  process.exit(1)
}
