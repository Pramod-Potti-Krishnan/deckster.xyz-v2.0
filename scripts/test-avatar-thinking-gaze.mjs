#!/usr/bin/env node
// OWNER-F (COMP-1 third look): Comprehensive offline unit + integration + mutant proof for Thinking Gaze.
// Verifies:
//   1. Flag gating: strict 'true' only, default OFF in code & .env.example.
//   2. Pure timing & phase machine in lib/avatar-thinking-gaze.ts (thinking 3.9 s cycle, working 5.0 s cycle,
//      reducedMotion, non-thinking/working null pass-through, v1 clip alternation & fallback).
//   3. lib/studio/voice-v2/companion-compositor.ts optional eyeOverride/browOverride (byte-identical when omitted).
//   4. components/builder/voice-call/layered-face.ts on REAL Maya manifest AND synthetic private v2 layered pack:
//      flag OFF -> legacy look_left; flag ON (both plain & enhanced) -> 0 look_left, short ~1.4 s look_up glances,
//      ~2.5 s open + blink return-to-user, reducedMotion static look_up/open, other scenes untouched.
//   5. components/builder/voice-call/companion-player.tsx on REAL Bob & Felix v1 manifests:
//      preloads expr_thinking_front, look_up, blink; short ~1.4 s upward glances alternating expr_thinking_front/look_up
//      returning warmly to idle_breathe with blinking; reducedMotion static upward hold; flag OFF unchanged.
//   6. Hygiene (import-free pure lib, zero console.*, zero NEXT_PUBLIC_STUDIO_MY_COMPANIONS) & CF-S8 byte-exact strip.
//   7. 16 in-memory mutants across lib, compositor, layered-face, companion-player, and strip — all MUST be killed.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import {
  AVATAR_THINKING_GAZE_ENV_BLOCK,
  AVATAR_THINKING_GAZE_REGISTRY_LINES,
  AVATAR_THINKING_GAZE_SCOPE_FILES,
  stripAvatarThinkingGaze,
} from './studio-avatar-thinking-gaze-strip.mjs'
import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS, stripLaterChanges } from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

const LIB_REL = 'lib/avatar-thinking-gaze.ts'
const COMP_REL = 'lib/studio/voice-v2/companion-compositor.ts'
const LAYERED_REL = 'components/builder/voice-call/layered-face.ts'
const PLAYER_REL = 'components/builder/voice-call/companion-player.tsx'
const STRIP_REL = 'scripts/studio-avatar-thinking-gaze-strip.mjs'
const REGISTRY_REL = 'scripts/studio-later-changes.mjs'
const ENV_REL = '.env.example'

const mayaRaw = JSON.parse(read('public/companions/maya/motion/manifest.json'))
const bobRaw = JSON.parse(read('public/companions/bob/motion/manifest.json'))
const felixRaw = JSON.parse(read('public/companions/felix/motion/manifest.json'))

// Synthetic private v2 layered pack (cloned structure with distinct synthetic paths; zero real private data)
const syntheticPrivateV2 = JSON.parse(JSON.stringify(mayaRaw))
syntheticPrivateV2.face.recipes.thinking = { brows: 'focused', eyes: 'look_left', mouthSet: 'plain' }

function compile(code, filename) {
  return ts.transpileModule(code, {
    fileName: filename,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
    },
  }).outputText
}

function resolveImport(fromAbs, spec) {
  const base = spec.startsWith('@/') ? path.join(root, spec.slice(2)) : path.resolve(path.dirname(fromAbs), spec)
  for (const cand of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
  }
  throw new Error(`Cannot resolve ${spec} from ${fromAbs}`)
}

function makeHost(env = {}, overrides = {}, externals = {}) {
  const cache = new Map()
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const rel = path.relative(root, abs)
    const text = Object.prototype.hasOwnProperty.call(overrides, rel) ? overrides[rel] : fs.readFileSync(abs, 'utf8')
    const req = spec => {
      if (Object.prototype.hasOwnProperty.call(externals, spec)) return externals[spec]
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveImport(abs, spec))
      return require(spec)
    }
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(mod, mod.exports, req, { env })
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

function makeMockCanvas() {
  const ops = []
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    save: () => ops.push({ op: 'save' }),
    restore: () => ops.push({ op: 'restore' }),
    clearRect: (...a) => ops.push({ op: 'clearRect', a }),
    fillRect: (...a) => ops.push({ op: 'fillRect', a }),
    drawImage: (...a) => ops.push({ op: 'drawImage', a }),
    setTransform: (...a) => ops.push({ op: 'setTransform', a }),
    translate: (...a) => ops.push({ op: 'translate', a }),
    rotate: (...a) => ops.push({ op: 'rotate', a }),
    scale: (...a) => ops.push({ op: 'scale', a }),
    createLinearGradient: () => ({ addColorStop() {} }),
  }
  const canvas = { width: 320, height: 240, dataset: {}, getContext: () => ctx }
  return { canvas, ctx, ops }
}

function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

let checks = 0
const ok = (cond, msg) => {
  checks++
  assert.ok(cond, msg)
}
const eq = (a, b, msg) => {
  checks++
  assert.deepEqual(a, b, msg)
}

async function runSuite(overrides = {}, { includeStrip = true } = {}) {
  const FLAG = 'NEXT_PUBLIC_STUDIO_AVATAR_THINKING_GAZE_ENABLED'

  // =========================================================================
  // 1. Flag gating
  // =========================================================================
  const libOff = makeHost({}, overrides).load(LIB_REL)
  const libOn = makeHost({ [FLAG]: 'true' }, overrides).load(LIB_REL)
  eq(libOff.AVATAR_THINKING_GAZE_FLAG, FLAG, '1 flag constant name')
  eq(libOff.AVATAR_THINKING_GAZE_ENABLED, false, '1 default build-time flag is OFF')
  eq(libOn.AVATAR_THINKING_GAZE_ENABLED, true, '1 build-time flag is ON for exact "true"')
  for (const [env, want] of [
    [undefined, false],
    [null, false],
    [{}, false],
    [{ [FLAG]: '' }, false],
    [{ [FLAG]: 'false' }, false],
    [{ [FLAG]: 'TRUE' }, false],
    [{ [FLAG]: '1' }, false],
    [{ [FLAG]: 'yes' }, false],
    [{ [FLAG]: ' true' }, false],
    [{ [FLAG]: 'true' }, true],
  ]) {
    eq(libOff.avatarThinkingGazeOn(env), want, `1 avatarThinkingGazeOn(${JSON.stringify(env)})`)
  }

  // =========================================================================
  // 2. Pure resolveThinkingGaze timing & phase machine + resolveV1ThinkingClip
  // =========================================================================
  eq(libOff.THINKING_ONSET_SEC, 0.25, '2 THINKING_ONSET_SEC = 0.25')
  eq(libOff.THINKING_GLANCE_SEC, 1.4, '2 THINKING_GLANCE_SEC = 1.4')
  eq(libOff.THINKING_RETURN_SEC, 2.5, '2 THINKING_RETURN_SEC = 2.5')
  eq(libOff.THINKING_CYCLE_SEC, 3.9, '2 THINKING_CYCLE_SEC = 3.9')
  eq(libOff.WORKING_ONSET_SEC, 0.6, '2 WORKING_ONSET_SEC = 0.6')
  eq(libOff.WORKING_GLANCE_SEC, 1.2, '2 WORKING_GLANCE_SEC = 1.2')
  eq(libOff.WORKING_RETURN_SEC, 3.8, '2 WORKING_RETURN_SEC = 3.8')
  eq(libOff.WORKING_CYCLE_SEC, 5.0, '2 WORKING_CYCLE_SEC = 5.0')

  // Thinking timeline exact transitions
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 0 }), { phase: 'onset', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 thinking t=0 onset')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 0.24 }), { phase: 'onset', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 thinking t=0.24 onset')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 0.25 }), { phase: 'glance_up', eyes: 'look_up', brows: 'neutral', allowBlink: true, v1Clip: 'expr_thinking_front', glanceIndex: 0 }, '2 thinking t=0.25 glance 0')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 1.64 }), { phase: 'glance_up', eyes: 'look_up', brows: 'neutral', allowBlink: true, v1Clip: 'expr_thinking_front', glanceIndex: 0 }, '2 thinking t=1.64 glance 0 end')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 1.66 }), { phase: 'return_to_user', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 thinking t=1.66 return 0')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 4.14 }), { phase: 'return_to_user', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 thinking t=4.14 return 0 end')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 4.16 }), { phase: 'glance_up', eyes: 'look_up', brows: 'neutral', allowBlink: true, v1Clip: 'expr_thinking_front', glanceIndex: 1 }, '2 thinking t=4.16 glance 1')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 5.56 }), { phase: 'return_to_user', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 1 }, '2 thinking t=5.56 return 1')

  // Duty cycle ratio check (~36% look_up, ~64% open, 0 look_left)
  let upSamples = 0
  let totalSamples = 0
  for (let i = 0; i < 120; i++) {
    const t = 0.25 + i * 0.1
    const g = libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: t })
    ok(g !== null && g.eyes !== 'look_left', `2 thinking t=${t.toFixed(2)} never look_left`)
    ok(g.brows === 'neutral', `2 thinking t=${t.toFixed(2)} neutral brows`)
    if (g.eyes === 'look_up') upSamples++
    totalSamples++
  }
  const ratio = upSamples / totalSamples
  ok(ratio > 0.30 && ratio < 0.42, `2 thinking look_up duty ratio ${ratio.toFixed(3)} within 0.30..0.42`)

  // Working timeline exact transitions
  eq(libOff.resolveThinkingGaze({ scene: 'working', timeSec: 0.1 }), { phase: 'onset', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 working t=0.1 onset')
  eq(libOff.resolveThinkingGaze({ scene: 'working', timeSec: 0.6 }), { phase: 'glance_up', eyes: 'look_up', brows: 'neutral', allowBlink: true, v1Clip: 'expr_thinking_front', glanceIndex: 0 }, '2 working t=0.6 glance 0')
  eq(libOff.resolveThinkingGaze({ scene: 'working', timeSec: 1.81 }), { phase: 'return_to_user', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 working t=1.81 return 0')
  eq(libOff.resolveThinkingGaze({ scene: 'working', timeSec: 5.61 }), { phase: 'glance_up', eyes: 'look_up', brows: 'neutral', allowBlink: true, v1Clip: 'expr_thinking_front', glanceIndex: 1 }, '2 working t=5.61 glance 1')

  // Reduced motion
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: 0, reducedMotion: true }), { phase: 'glance_up', eyes: 'look_up', brows: 'neutral', allowBlink: false, v1Clip: 'expr_thinking_front', glanceIndex: 0 }, '2 reducedMotion thinking static look_up')
  eq(libOff.resolveThinkingGaze({ scene: 'working', timeSec: 1.0, reducedMotion: true }), { phase: 'return_to_user', eyes: 'open', brows: 'neutral', allowBlink: false, v1Clip: null, glanceIndex: 0 }, '2 reducedMotion working static open')

  // Negative / NaN time clamped safely
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: -5 }), { phase: 'onset', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 negative time -> onset')
  eq(libOff.resolveThinkingGaze({ scene: 'thinking', timeSec: Number.NaN }), { phase: 'onset', eyes: 'open', brows: 'neutral', allowBlink: true, v1Clip: null, glanceIndex: 0 }, '2 NaN time -> onset')

  // All non-thinking/working scenes return null
  for (const scene of ['idle', 'listening', 'speaking', 'pleased', 'celebrating', 'concerned', 'sorry', 'waiting', 'reporting', 'paused', 'reading']) {
    eq(libOff.resolveThinkingGaze({ scene, timeSec: 1.0 }), null, `2 scene=${scene} returns null`)
    eq(libOff.resolveThinkingGaze({ scene, timeSec: 1.0, reducedMotion: true }), null, `2 scene=${scene} reduced returns null`)
  }

  // Real Bob & Felix manifests + resolveV1ThinkingClip alternation & fallback
  for (const [name, raw] of [['bob', bobRaw], ['felix', felixRaw]]) {
    ok(Boolean(raw.clips.expr_thinking_front), `2 ${name} manifest has expr_thinking_front`)
    ok(Boolean(raw.clips.look_up), `2 ${name} manifest has look_up`)
    ok(Boolean(raw.clips.idle_breathe), `2 ${name} manifest has idle_breathe`)
    ok(Boolean(raw.clips.blink), `2 ${name} manifest has blink`)
    eq(libOff.resolveV1ThinkingClip(raw.clips, 0), 'expr_thinking_front', `2 ${name} glance 0 -> expr_thinking_front`)
    eq(libOff.resolveV1ThinkingClip(raw.clips, 1), 'look_up', `2 ${name} glance 1 -> look_up`)
    eq(libOff.resolveV1ThinkingClip(raw.clips, 2), 'expr_thinking_front', `2 ${name} glance 2 -> expr_thinking_front`)
  }
  eq(libOff.resolveV1ThinkingClip({ look_up: { frames: ['a'] } }, 0), 'look_up', '2 v1 fallback look_up only')
  eq(libOff.resolveV1ThinkingClip({ expr_thinking_front: { frames: ['a'] } }, 1), 'expr_thinking_front', '2 v1 fallback expr_thinking_front only')
  eq(libOff.resolveV1ThinkingClip({ idle_breathe: { frames: ['a'] } }, 0), 'idle_breathe', '2 v1 fallback idle_breathe')
  eq(libOff.resolveV1ThinkingClip(Object.create({ expr_thinking_front: { frames: ['a'] } }), 0), 'idle_breathe', '2 v1 ignores inherited prototype clips')

  // =========================================================================
  // 3. companion-compositor.ts optional eyeOverride / browOverride
  // =========================================================================
  const comp = makeHost({}, overrides).load(COMP_REL)
  const mayaView = { ...mayaRaw, clips: {} }
  const baseThink = comp.composeCompanionFace({
    manifest: mayaView,
    bodyFrame: mayaRaw.neutral,
    time: 1.0,
    motionTime: 1.0,
    expression: 'thinking',
    mouth: { mouth: 'closed' },
  })
  ok(baseThink.bodies[0].layers.find(l => l.kind === 'eyes').src.includes('look_left'), '3 compositor default thinking (omitted override) keeps legacy look_left')
  ok(baseThink.bodies[0].layers.find(l => l.kind === 'brows').src.includes('focused'), '3 compositor default thinking (omitted override) keeps legacy focused brows')

  const upThink = comp.composeCompanionFace({
    manifest: mayaView,
    bodyFrame: mayaRaw.neutral,
    time: 1.0,
    motionTime: 1.0,
    expression: 'thinking',
    mouth: { mouth: 'closed' },
    eyeOverride: 'look_up',
    browOverride: 'neutral',
  })
  ok(upThink.bodies[0].layers.find(l => l.kind === 'eyes').src.includes('look_up'), '3 compositor eyeOverride=look_up draws look_up')
  ok(upThink.bodies[0].layers.find(l => l.kind === 'brows').src.includes('neutral'), '3 compositor browOverride=neutral draws neutral')

  // Blink still fires at motionTime = 3.88s when not reduced
  const blinkThink = comp.composeCompanionFace({
    manifest: mayaView,
    bodyFrame: mayaRaw.neutral,
    time: 2.0,
    motionTime: 3.88,
    expression: 'thinking',
    mouth: { mouth: 'closed' },
    eyeOverride: 'open',
    browOverride: 'neutral',
  })
  ok(blinkThink.bodies[0].layers.find(l => l.kind === 'eyes').src.includes('closed'), '3 compositor blinks normally with eyeOverride=open')

  // Reduced motion suppresses blink
  const reducedUp = comp.composeCompanionFace({
    manifest: mayaView,
    bodyFrame: mayaRaw.neutral,
    time: 2.0,
    motionTime: 3.88,
    expression: 'thinking',
    mouth: { mouth: 'closed' },
    reduced: true,
    eyeOverride: 'look_up',
    browOverride: 'neutral',
  })
  ok(reducedUp.bodies[0].layers.find(l => l.kind === 'eyes').src.includes('look_up'), '3 compositor reduced + eyeOverride=look_up suppresses blink')

  // =========================================================================
  // 4. layered-face.ts on REAL Maya manifest AND synthetic private v2 pack
  // =========================================================================
  for (const [packLabel, manifestRaw] of [['maya', mayaRaw], ['private-v2', syntheticPrivateV2]]) {
    const pack = { base: `/companions/${packLabel}/`, manifest: manifestRaw, layered: manifestRaw.face }
    const rect = { sx: 0, sy: 0, sw: manifestRaw.size.width, sh: manifestRaw.size.height }
    const fakeBitmap = { width: manifestRaw.size.width, height: manifestRaw.size.height }

    // 4a. Flag OFF -> legacy look_left preserved
    {
      let clockMs = 0
      const lfOff = makeHost({}, overrides).load(LAYERED_REL)
      const painter = lfOff.createLayeredPainter(pack, lfOff.parsedLayeredFace(pack), {
        loadImage: async () => ({ width: 64, height: 64 }),
        createCanvas: () => makeMockCanvas().canvas,
        now: () => clockMs,
      })
      await painter.preload()
      const { canvas, ctx } = makeMockCanvas()
      clockMs = 1000
      painter({ context: ctx, canvas, frame: manifestRaw.neutral, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'thinking', level: 0, timeSec: 1.0 })
      ok(canvas.dataset.faceEyes.includes('look_left'), `4a ${packLabel} flag OFF keeps legacy look_left`)
    }

    // 4b. Flag ON (both plain AND with F-N2/F-N3/F-N4 ON) -> 0 look_left, short look_up glances, open + blink returns, reducedMotion static
    for (const [modeLabel, env] of [
      ['plain', { [FLAG]: 'true' }],
      [
        'enhanced',
        {
          [FLAG]: 'true',
          NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: 'true',
          NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
          NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
        },
      ],
    ]) {
      let clockMs = 0
      const lfOn = makeHost(env, overrides).load(LAYERED_REL)
      const painter = lfOn.createLayeredPainter(pack, lfOn.parsedLayeredFace(pack), {
        loadImage: async () => ({ width: 64, height: 64 }),
        createCanvas: () => makeMockCanvas().canvas,
        now: () => clockMs,
      })
      await painter.preload()
      const { canvas, ctx } = makeMockCanvas()

      let sawLookUp = false
      let sawOpen = false
      let sawBlink = false
      for (let i = 0; i <= 100; i++) {
        const t = i * 0.1
        clockMs = i * 100
        painter({ context: ctx, canvas, frame: manifestRaw.neutral, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'thinking', level: 0, timeSec: t })
        const eyesSrc = canvas.dataset.faceEyes
        ok(!eyesSrc.includes('look_left'), `4b ${packLabel}/${modeLabel} thinking t=${t.toFixed(1)} NEVER look_left (got ${eyesSrc})`)
        if (eyesSrc.includes('look_up')) sawLookUp = true
        if (eyesSrc.includes('_open.')) sawOpen = true
        if (eyesSrc.includes('_half.') || eyesSrc.includes('_closed.')) sawBlink = true
      }
      ok(sawLookUp, `4b ${packLabel}/${modeLabel} thinking visits look_up`)
      ok(sawOpen, `4b ${packLabel}/${modeLabel} thinking returns to open`)
      ok(sawBlink, `4b ${packLabel}/${modeLabel} thinking blinks naturally`)

      // Working scene: NEVER look_left, visits look_up & open
      let workUp = false
      let workOpen = false
      for (let i = 0; i <= 80; i++) {
        const t = i * 0.1
        clockMs = 10000 + i * 100
        painter({ context: ctx, canvas, frame: manifestRaw.neutral, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'working', level: 0, timeSec: t })
        const eyesSrc = canvas.dataset.faceEyes
        ok(!eyesSrc.includes('look_left'), `4b ${packLabel}/${modeLabel} working t=${t.toFixed(1)} NEVER look_left`)
        if (eyesSrc.includes('look_up')) workUp = true
        if (eyesSrc.includes('_open.')) workOpen = true
      }
      ok(workUp && workOpen, `4b ${packLabel}/${modeLabel} working visits both look_up and open`)

      // Reduced motion: static look_up in thinking (even at blink clock 3.88s), static open in working
      clockMs = 3880
      painter({ context: ctx, canvas, frame: manifestRaw.neutral, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'thinking', level: 0, timeSec: 2.0, reduced: true })
      ok(canvas.dataset.faceEyes.includes('look_up'), `4b ${packLabel}/${modeLabel} reduced thinking holds static look_up`)
      painter({ context: ctx, canvas, frame: manifestRaw.neutral, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'working', level: 0, timeSec: 1.0, reduced: true })
      ok(canvas.dataset.faceEyes.includes('_open.'), `4b ${packLabel}/${modeLabel} reduced working holds static open`)

      // Non-thinking scene (pleased) still untouched
      clockMs = 1000
      painter({ context: ctx, canvas, frame: manifestRaw.neutral, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'pleased', level: 0, timeSec: 1.0 })
      eq(canvas.dataset.faceExpression, 'happy', `4b ${packLabel}/${modeLabel} pleased expression preserved`)
    }
  }

  // =========================================================================
  // 5. companion-player.tsx v1 integration (Bob & Felix) & structural contract
  // =========================================================================
  const playerSrc = Object.prototype.hasOwnProperty.call(overrides, PLAYER_REL) ? overrides[PLAYER_REL] : read(PLAYER_REL)
  ok(playerSrc.includes('AVATAR_THINKING_GAZE_ENABLED') && playerSrc.includes('resolveThinkingGaze') && playerSrc.includes('resolveV1ThinkingClip'), '5 companion-player imports thinking-gaze helpers')
  ok(playerSrc.includes("store.ensureClip('expr_thinking_front')") && playerSrc.includes("store.ensureClip('look_up')") && playerSrc.includes("store.ensureClip('blink')"), '5 companion-player preloads upward glance & blink clips')

  // Behavioral check on companion-player.tsx by mounting with fake DOM/RAF on Bob's real manifest (Flag ON vs Flag OFF)
  const React = require('react')
  const { Root } = await import('./studio-chat-harness/mini-react.mjs')
  async function simulateBobThinking({ flagOn, reducedMotion = false }) {
    const saved = {
      window: globalThis.window,
      document: globalThis.document,
      performance: globalThis.performance,
      requestAnimationFrame: globalThis.requestAnimationFrame,
      cancelAnimationFrame: globalThis.cancelAnimationFrame,
      fetch: globalThis.fetch,
      createImageBitmap: globalThis.createImageBitmap,
      MathRandom: Math.random,
    }
    let nowMs = 0
    let rafCb = null
    const drawnCanvas = makeMockCanvas().canvas
    const rootEl = { dataset: {} }
    const motionLog = []
    try {
      Math.random = () => 0.1
      globalThis.performance = { now: () => nowMs }
      globalThis.document = {
        hidden: false,
        documentElement: { classList: { contains: () => false }, dataset: {} },
        createElement: () => makeMockCanvas().canvas,
      }
      globalThis.window = {
        devicePixelRatio: 1,
        setInterval: () => 1,
        clearInterval: () => {},
      }
      globalThis.requestAnimationFrame = cb => {
        rafCb = cb
        return 1
      }
      globalThis.cancelAnimationFrame = () => {
        rafCb = null
      }
      globalThis.fetch = async url => {
        if (String(url).endsWith('manifest.json')) {
          return { ok: true, status: 200, json: async () => bobRaw }
        }
        return { ok: true, status: 200, blob: async () => ({}) }
      }
      globalThis.createImageBitmap = async () => ({ width: bobRaw.size.width, height: bobRaw.size.height, close() {} })

      const env = flagOn
        ? {
            [FLAG]: 'true',
            NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
          }
        : {
            NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
          }
      let nullRefCount = 0
      const reactStub = {
        ...React,
        default: React,
        useRef(initial) {
          const ref = React.useRef(initial)
          if (initial === null && ref.current === null) {
            nullRefCount++
            if (nullRefCount === 1) ref.current = drawnCanvas
            else if (nullRefCount === 2) ref.current = rootEl
          }
          return ref
        },
      }
      const cp = makeHost(env, overrides, { react: reactStub }).load(PLAYER_REL)
      const rootInst = new Root()
      rootInst.setElement(
        React.createElement(cp.CompanionPlayer, {
          pack: 'bob',
          scene: 'thinking',
          dance: false,
          framing: 'chest',
          size: 240,
          reducedMotion,
          getLevel: () => 0,
          onMotionFrame: entry => motionLog.push({ ...entry, clip: rootEl.dataset.companionClip }),
        }),
      )
      rootInst.flush()
      for (let i = 0; i < 10; i++) {
        await new Promise(r => setImmediate(r))
        rootInst.flush()
      }

      const clipsSeen = []
      const sampleTimesMs = [50, 500, 1200, 2000, 3200, 4400, 5000, 6200]
      for (const t of sampleTimesMs) {
        nowMs = t
        if (rafCb) rafCb(t)
        clipsSeen.push({ t, clip: rootEl.dataset.companionClip })
      }
      rootInst.unmount()
      return { clipsSeen, motionLog }
    } finally {
      Object.assign(globalThis, {
        window: saved.window,
        document: saved.document,
        performance: saved.performance,
        requestAnimationFrame: saved.requestAnimationFrame,
        cancelAnimationFrame: saved.cancelAnimationFrame,
        fetch: saved.fetch,
        createImageBitmap: saved.createImageBitmap,
      })
      Math.random = saved.MathRandom
    }
  }

  const bobOff = await simulateBobThinking({ flagOn: false })
  ok(bobOff.clipsSeen.every(s => s.clip === 'expr_thinking_front'), `5 Bob flag OFF holds expr_thinking_front (got ${JSON.stringify(bobOff.clipsSeen)})`)

  const bobOn = await simulateBobThinking({ flagOn: true })
  const onClipAt = t => bobOn.clipsSeen.find(s => s.t === t)?.clip
  eq(onClipAt(50), 'idle_breathe', '5 Bob flag ON t=50ms onset -> idle_breathe')
  eq(onClipAt(500), 'expr_thinking_front', '5 Bob flag ON t=500ms glance 0 -> expr_thinking_front')
  ok(onClipAt(2000) === 'idle_breathe' || onClipAt(2000) === 'blink', `5 Bob flag ON t=2000ms returns to idle_breathe/blink (got ${onClipAt(2000)})`)
  eq(onClipAt(4400), 'look_up', '5 Bob flag ON t=4400ms glance 1 -> look_up variety')
  ok(onClipAt(6200) === 'idle_breathe' || onClipAt(6200) === 'blink', `5 Bob flag ON t=6200ms returns to idle_breathe/blink (got ${onClipAt(6200)})`)

  const bobReduced = await simulateBobThinking({ flagOn: true, reducedMotion: true })
  ok(bobReduced.clipsSeen.every(s => s.clip === 'expr_thinking_front'), `5 Bob flag ON reducedMotion holds static expr_thinking_front (got ${JSON.stringify(bobReduced.clipsSeen)})`)

  // =========================================================================
  // 6. Hygiene, privacy & CF-S8 byte-exact strip + idempotence
  // =========================================================================
  const libSrc = Object.prototype.hasOwnProperty.call(overrides, LIB_REL) ? overrides[LIB_REL] : read(LIB_REL)
  const layeredSrc = Object.prototype.hasOwnProperty.call(overrides, LAYERED_REL) ? overrides[LAYERED_REL] : read(LAYERED_REL)
  const cleanLib = stripComments(libSrc)
  ok(!/^\s*import\b/m.test(cleanLib) && !/\brequire\s*\(/.test(cleanLib), '6 lib/avatar-thinking-gaze.ts is 100% import-free')
  ok(!/\b(?:window|document|React|JSX)\b/.test(cleanLib), '6 lib/avatar-thinking-gaze.ts has zero DOM/React references')
  for (const [rel, txt] of [[LIB_REL, libSrc], [LAYERED_REL, layeredSrc], [PLAYER_REL, playerSrc]]) {
    ok(!/\bconsole\b/.test(stripComments(txt)), `6 ${rel} has zero console.*`)
    ok(!txt.includes('NEXT_PUBLIC_STUDIO_MY_COMPANIONS'), `6 ${rel} never mentions NEXT_PUBLIC_STUDIO_MY_COMPANIONS`)
  }

  if (includeStrip) {
    const stripFn = Object.prototype.hasOwnProperty.call(overrides, STRIP_REL)
      ? (await import(`data:text/javascript;base64,${Buffer.from(overrides[STRIP_REL].replace("import { stripAvatarComp1Scene } from './studio-avatar-comp1-scene-strip.mjs'", `import { stripAvatarComp1Scene } from ${JSON.stringify(new URL('./studio-avatar-comp1-scene-strip.mjs', import.meta.url).href)}`)).toString('base64')}`)).stripAvatarThinkingGaze
      : stripAvatarThinkingGaze

    const peelLaterPeers = (rel, text) => {
      const at = LATER_STRIPS.indexOf(stripAvatarThinkingGaze)
      const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
      return later.reduce((out, fn) => {
        const next = typeof fn === 'function' ? fn(rel, out) : out
        return typeof next === 'string' ? next : out
      }, text)
    }
    const peelLaterEnvBlocks = (text) => {
      const at = LATER_ENV_BLOCKS.indexOf(AVATAR_THINKING_GAZE_ENV_BLOCK)
      const later = at === -1 ? [] : LATER_ENV_BLOCKS.slice(at + 1).reverse()
      let out = text
      for (const reg of later) {
        const block = String(reg).replace(/^\n+/, '').replace(/\n+$/, '')
        if (!block) continue
        const idx = out.indexOf(block)
        if (idx === -1) continue
        const before = out.slice(0, idx), after = out.slice(idx + block.length)
        if (/^\n*$/.test(after)) out = before.endsWith('\n\n') ? before.slice(0, -1) : before
        else if (after.startsWith('\n\n')) out = before + after.slice(2)
        else out = before + after.slice(1)
      }
      return out
    }

    const envNow = read(ENV_REL)
    const envPeeled = peelLaterEnvBlocks(envNow)
    const envBase = git('show', '2af79b1d:.env.example')
    ok(envNow.endsWith('\n'), '6 .env.example ends with trailing newline')
    ok(envNow.includes(`${FLAG}="false"\n`), '6 .env.example documents flag default OFF')
    const envStripped = stripFn(ENV_REL, envPeeled)
    eq(envStripped, envBase, '6 strip restores .env.example byte-exact to 2af79b1d')
    eq(stripFn(ENV_REL, envStripped), envStripped, '6 strip idempotent on .env.example')
    eq(stripLaterChanges(ENV_REL, envNow), stripLaterChanges(ENV_REL, envBase), '6 stripLaterChanges(.env.example) matches 2af79b1d')

    const regNow = peelLaterPeers(REGISTRY_REL, read(REGISTRY_REL))
    const regBase = git('show', '2af79b1d:scripts/studio-later-changes.mjs')
    const regStripped = stripFn(REGISTRY_REL, regNow)
    eq(regStripped, regBase, '6 strip restores studio-later-changes.mjs byte-exact to 2af79b1d')
    eq(stripFn(REGISTRY_REL, regStripped), regStripped, '6 strip idempotent on studio-later-changes.mjs')

    const compNow = read(COMP_REL)
    const compBase = git('show', `2af79b1d:${COMP_REL}`)
    eq(stripFn(COMP_REL, compNow), compBase, '6 strip restores companion-compositor.ts byte-exact to 2af79b1d')
    eq(stripFn(COMP_REL, compBase), compBase, '6 strip idempotent on companion-compositor.ts')

    for (const rel of [LAYERED_REL, PLAYER_REL]) {
      const cur = read(rel)
      const base = git('show', `d417a867:${rel}`)
      const lcCur = stripLaterChanges(rel, cur)
      eq(lcCur, stripLaterChanges(rel, base), `6 stripLaterChanges(${rel}) matches d417a867`)
      eq(stripLaterChanges(rel, lcCur), lcCur, `6 stripLaterChanges(${rel}) is idempotent`)
    }

    for (const f of AVATAR_THINKING_GAZE_SCOPE_FILES) {
      ok(LATER_CHANGE_FILES.has(f), `6 LATER_CHANGE_FILES includes ${f}`)
    }
    ok(LATER_ENV_BLOCKS.includes(AVATAR_THINKING_GAZE_ENV_BLOCK), '6 LATER_ENV_BLOCKS includes thinking-gaze block')
    ok(LATER_STRIPS.includes(stripAvatarThinkingGaze), '6 LATER_STRIPS includes stripAvatarThinkingGaze')
    eq(AVATAR_THINKING_GAZE_REGISTRY_LINES.length, 3, '6 3 registry lines defined')
    eq(stripFn('lib/unrelated.ts', 'abc'), 'abc', '6 unrelated file untouched')
    eq(stripFn(ENV_REL, null), null, '6 non-string untouched')
  }
}

await runSuite({}, { includeStrip: true })
const baseChecks = checks

// =========================================================================
// 7. In-memory mutant suite (16 mutants — ALL must be killed)
// =========================================================================
const MUTANTS = [
  [LIB_REL, 'M1. flag accepts non-true string', "return env[AVATAR_THINKING_GAZE_FLAG] === 'true'", "return env[AVATAR_THINKING_GAZE_FLAG] !== 'false'"],
  [LIB_REL, 'M2. thinking emits look_left instead of look_up', "eyes: 'look_up',\n      brows: 'neutral',\n      allowBlink: true,\n      v1Clip: 'expr_thinking_front',\n      glanceIndex,", "eyes: 'look_left' as 'look_up',\n      brows: 'neutral',\n      allowBlink: true,\n      v1Clip: 'expr_thinking_front',\n      glanceIndex,"],
  [LIB_REL, 'M3. thinking holds forever (never returns to user)', 'if (inCycle < glance) {', 'if (true) {'],
  [LIB_REL, 'M4. thinking never glances up', 'if (inCycle < glance) {', 'if (false) {'],
  [LIB_REL, 'M5. working scene returns null (falls back to look_left)', "if (scene !== 'thinking' && scene !== 'working') return null", "if (scene !== 'thinking') return null"],
  [LIB_REL, 'M6. non-thinking scene overridden', "if (scene !== 'thinking' && scene !== 'working') return null", 'if (false) return null'],
  [LIB_REL, 'M7. reducedMotion thinking allows blink', "if (scene === 'thinking') {\n      return {\n        phase: 'glance_up',\n        eyes: 'look_up',\n        brows: 'neutral',\n        allowBlink: false,", "if (scene === 'thinking') {\n      return {\n        phase: 'glance_up',\n        eyes: 'look_up',\n        brows: 'neutral',\n        allowBlink: true,"],
  [LIB_REL, 'M8. v1 clip never alternates to look_up', "return idx % 2 === 0 ? 'expr_thinking_front' : 'look_up'", "return 'expr_thinking_front'"],
  [COMP_REL, 'M9. compositor ignores eyeOverride', 'eyes: input.eyeOverride ?? baseRecipe.eyes,', 'eyes: baseRecipe.eyes,'],
  [COMP_REL, 'M10. compositor ignores browOverride', 'brows: input.browOverride ?? baseRecipe.brows', 'brows: baseRecipe.brows'],
  [LAYERED_REL, 'M11. layered-face ignores flag in enhanced path', "const thinkingGaze = AVATAR_THINKING_GAZE_ENABLED ? resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) : null // AVATAR-THINKING-GAZE\n    const plan = composeCompanionFace", "const thinkingGaze = null // AVATAR-THINKING-GAZE\n    const plan = composeCompanionFace"],
  [LAYERED_REL, 'M12. layered-face applies thinkingGaze even when flag OFF', "const thinkingGaze = AVATAR_THINKING_GAZE_ENABLED ? resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) : null // AVATAR-THINKING-GAZE\n      const plan = composeCompanionFace", "const thinkingGaze = resolveThinkingGaze({ scene: input.scene, timeSec: input.timeSec, reducedMotion: input.reduced }) // AVATAR-THINKING-GAZE\n      const plan = composeCompanionFace"],
  [PLAYER_REL, 'M13. companion-player ignores AVATAR_THINKING_GAZE_ENABLED in pickV1Thinking', "if (!AVATAR_THINKING_GAZE_ENABLED || painter || currentScene !== 'thinking') return null", "if (painter || currentScene !== 'thinking') return null"],
  [PLAYER_REL, 'M14. companion-player skips preload of look_up', "store.ensureClip('look_up');", ''],
  [STRIP_REL, 'M15. strip skips .env.example block', "if (rel === '.env.example') {", "if (rel === '.env.example.nope') {"],
  [STRIP_REL, 'M16. strip skips companion-compositor.ts hunks', "'lib/studio/voice-v2/companion-compositor.ts': [", "'lib/studio/voice-v2/companion-compositor.nope.ts': ["],
]

let caught = 0
for (const [rel, label, from, to] of MUTANTS) {
  const src = read(rel)
  assert.ok(src.includes(from), `mutant anchor missing (${label}) in ${rel}`)
  let died = false
  try {
    await runSuite({ [rel]: src.replace(from, () => to) }, { includeStrip: rel === STRIP_REL })
  } catch (err) {
    if (err?.name === 'SyntaxError') throw new Error(`mutant syntax error (${label}): ${err.message}`)
    died = true
  }
  if (!died) throw new Error(`MUTANT SURVIVED: ${label}`)
  caught++
}

console.log(`${baseChecks} checks passed, 0 failed; mutants ${caught} caught, ${MUTANTS.length - caught} missed`)
console.log('OK avatar thinking gaze')
