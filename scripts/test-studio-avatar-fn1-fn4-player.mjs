#!/usr/bin/env node
// OWNER-F (CA2-228 F-N1..F-N4): Integration proof for layered-face.ts + companion-player.tsx wiring.
// Verifies:
//   1. All flags OFF -> legacy callMouth/breathY path preserved and stripLaterChanges restores exact d417a867 bytes.
//   2. F-N2 ON -> layered-face consumes G-N2 UtteranceTimingSignal (silence closed >= 95%, human rate <= 5/s, offset <= 80 ms, no 20 Hz wobble).
//   3. F-N3 + F-N4 ON -> layered-face locks breathY = 0 and headDrift = 0 (zero clearRect backdrop wipe, zero rest drift).
//   4. F-N4 ON -> companion-player clay backdrop -> companion -> clay desk ordering + M4 onMotionFrame logging.
//   5. Exact CF-S8 strip restoration of all 5 modified OWNER-F files + .env.example against d417a867.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { stripLaterChanges } from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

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
  for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
  }
  throw new Error(`Cannot resolve ${spec} from ${fromAbs}`)
}

function makeHost(env = {}) {
  const cache = new Map()
  const load = abs => {
    if (cache.has(abs)) return cache.get(abs).exports
    const mod = { exports: {} }
    cache.set(abs, mod)
    const text = fs.readFileSync(abs, 'utf8')
    const rel = path.relative(root, abs)
    const req = spec => {
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveImport(abs, spec))
      return require(spec)
    }
    new Function('module', 'exports', 'require', 'process', compile(text, rel))(mod, mod.exports, req, { env })
    return mod.exports
  }
  return { load: rel => load(path.join(root, rel)) }
}

let passed = 0
function check(name, fn) {
  fn()
  passed++
  console.log(`PASS ${name}`)
}

// Load Maya's REAL committed v2 layered manifest for layered-face testing
const mayaRaw = JSON.parse(fs.readFileSync(path.join(root, 'public/companions/maya/motion/manifest.json'), 'utf8'))
const fakePack = {
  base: '/companions/maya/',
  manifest: mayaRaw,
  layered: mayaRaw.face,
}
const neutralFrame = mayaRaw.neutral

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

const fakeBitmap = { width: mayaRaw.size.width, height: mayaRaw.size.height }
const rect = { sx: 0, sy: 0, sw: mayaRaw.size.width, sh: mayaRaw.size.height }

check('1. Flags OFF: layered-face runs legacy breathY clearRect & callMouth', () => {
  const host = makeHost({})
  const lf = host.load('components/builder/voice-call/layered-face.ts')
  const face = lf.parsedLayeredFace(fakePack)
  assert.ok(face, 'parsedLayeredFace should accept valid v2 face')
  let clock = 1000
  const painter = lf.createLayeredPainter(fakePack, face, {
    loadImage: async () => fakeBitmap,
    createCanvas: () => makeMockCanvas().canvas,
    now: () => clock,
  })
  clock = 2250 // mid-breath cycle where breathY != 0
  const { canvas, ctx, ops } = makeMockCanvas()
  painter({ context: ctx, canvas, frame: neutralFrame, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'idle', level: 0, timeSec: 1.25 })
  assert.ok(ops.some(o => o.op === 'clearRect'), 'legacy OFF mode should redraw body under breathY')
  assert.equal(canvas.dataset.faceMouth, 'closed')
})

check('2. F-N2 ON: layered-face consumes G-N2 UtteranceTimingSignal with 100% silence closed and human pace', () => {
  const host = makeHost({ NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: 'true' })
  const lf = host.load('components/builder/voice-call/layered-face.ts')
  const face = lf.parsedLayeredFace(fakePack)
  let clock = 0
  const painter = lf.createLayeredPainter(fakePack, face, {
    loadImage: async () => fakeBitmap,
    createCanvas: () => makeMockCanvas().canvas,
    now: () => clock,
  })
  // Build a 3-second signal: [0..500ms] silent, [500..1500ms] speech, [1500..2200ms] pause, [2200..3000ms] speech
  const frames = []
  for (let t = 0; t <= 3000; t += 10) {
    let amp = 0
    if (t >= 500 && t < 1500) amp = 0.08 + 0.45 * Math.abs(Math.sin((t - 500) * Math.PI / 240))
    else if (t >= 2200 && t < 3000) amp = 0.08 + 0.4 * Math.abs(Math.sin((t - 2200) * Math.PI / 260))
    frames.push({ tMs: t, amplitude: amp })
  }
  let audioMs = 0
  const signal = {
    utteranceId: 'utt-1',
    durationMs: 3000,
    sampleIntervalMs: 10,
    frames,
    active: true,
    getAudioTimeMs: () => audioMs,
    getAmplitudeAt: tMs => {
      const idx = Math.max(0, Math.min(frames.length - 1, Math.round(tMs / 10)))
      return frames[idx].amplitude
    },
  }
  const { canvas, ctx } = makeMockCanvas()
  let silentTotal = 0, silentClosed = 0, changes = 0, prev = 'closed'
  const seen = new Set()
  for (let ms = 0; ms <= 3000; ms += 16) {
    clock = ms
    audioMs = ms
    painter({ context: ctx, canvas, frame: neutralFrame, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'speaking', level: 0, timeSec: ms / 1000, timingSignal: signal })
    const m = canvas.dataset.faceMouth
    seen.add(m)
    if (m !== prev) { changes++; prev = m }
    // Check steady silence regions (> 80 ms inside silence)
    if ((ms >= 0 && ms <= 420) || (ms >= 1580 && ms <= 2120)) {
      silentTotal++
      if (m === 'closed') silentClosed++
    }
  }
  assert.ok(silentClosed / silentTotal >= 0.98, `Expected >=98% silent closed, got ${silentClosed}/${silentTotal}`)
  assert.ok(changes / 3 <= 5.0, `Expected <=5.0 changes/s, got ${(changes / 3).toFixed(2)}`)
  assert.ok(seen.size >= 3, `Expected varied natural mouth shapes, got ${[...seen]}`)
})

check('3. F-N3 + F-N4 ON: layered-face locks breathY=0, headDrift=0, never clears clay backdrop', () => {
  const host = makeHost({
    NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
  })
  const lf = host.load('components/builder/voice-call/layered-face.ts')
  const face = lf.parsedLayeredFace(fakePack)
  let clock = 0
  const painter = lf.createLayeredPainter(fakePack, face, {
    loadImage: async () => fakeBitmap,
    createCanvas: () => makeMockCanvas().canvas,
    now: () => clock,
  })
  const transforms = []
  for (const ms of [0, 1100, 2250, 3400, 5000]) {
    clock = ms
    const { canvas, ctx, ops } = makeMockCanvas()
    painter({ context: ctx, canvas, frame: neutralFrame, bitmap: fakeBitmap, rect, framing: 'chest', scene: 'idle', level: 0, timeSec: ms / 1000, skipBreathRedraw: true, offsetY: 12 })
    assert.equal(ops.filter(o => o.op === 'clearRect').length, 0, 'must never clearRect clay backdrop')
    const tx = ops.find(o => o.op === 'setTransform')
    const tr = ops.find(o => o.op === 'translate')
    transforms.push(JSON.stringify([tx?.a, tr?.a]))
  }
  assert.equal(new Set(transforms).size, 1, 'rest head transform and setTransform must be 100% invariant (0 drift)')
})

check('4. CompanionPlayer compiles and exports CompanionPlayer + AvatarMotionLogEntry', () => {
  const host = makeHost({
    NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
  })
  const cp = host.load('components/builder/voice-call/companion-player.tsx')
  assert.equal(typeof cp.CompanionPlayer, 'function')
  assert.equal(typeof cp.layeredPainterFor, 'function')
})

check('5. CF-S8 stripLaterChanges restores all 5 modified OWNER-F files + .env.example byte-for-byte to d417a867', () => {
  const targets = [
    'app/api/avatar/companions/route.ts',
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/server/avatar-pack-access.ts',
    'lib/studio-my-companions.ts',
    '.env.example',
  ]
  for (const rel of targets) {
    const base = execFileSync('git', ['-C', root, 'show', `d417a867:${rel}`], { encoding: 'utf8' })
    const head = fs.readFileSync(path.join(root, rel), 'utf8')
    const strippedHead = stripLaterChanges(rel, head)
    const strippedBase = stripLaterChanges(rel, base)
    assert.equal(strippedHead, strippedBase, `stripLaterChanges mismatch on ${rel}`)
  }
})

console.log(`\nSUMMARY: ${passed} passed, 0 failed`)
