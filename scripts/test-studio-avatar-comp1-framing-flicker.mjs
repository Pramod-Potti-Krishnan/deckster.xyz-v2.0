#!/usr/bin/env node
// OWNER-F (COMP-1 second-look fix): Comprehensive proof for:
//   - lib/avatar-call-panel-scene.ts (full-bleed seated bust framing, prop-free theme-aware backdrop & foreground desk)
//   - components/builder/voice-call/companion-player.tsx (eager preload, zero-blank-frame draw, alpha-preserving crossfade, full-bleed sizing)
//   - components/builder/voice-call/layered-face.ts (drawPlan alignment lock, face patch preload)
//   - lib/avatar-lip-sync.ts (9-viseme naturalTalkFrameIndex fix + conversational lip-sync calibration)
//   - CF-S8 stack-safety & zero G-owned file overlap.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { LATER_CHANGE_FILES, stripLaterChanges } from './studio-later-changes.mjs'
import { AVATAR_COMP1_SCENE_SCOPE_FILES } from './studio-avatar-comp1-scene-strip.mjs'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SCENE_REL = 'lib/avatar-call-panel-scene.ts'
const LIP_REL = 'lib/avatar-lip-sync.ts'
const PLAYER_REL = 'components/builder/voice-call/companion-player.tsx'
const LAYERED_REL = 'components/builder/voice-call/layered-face.ts'

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

let checksPassed = 0
const checksFailed = []
async function check(label, fn) {
  try {
    await fn()
    checksPassed++
    console.log(`PASS ${label}`)
  } catch (err) {
    checksFailed.push(label)
    console.error(`FAIL ${label}: ${err?.stack?.split('\n').slice(0, 4).join(' | ') ?? err}`)
  }
}

let mutantsCaught = 0
const mutantsMissed = []
async function mutant(label, fn) {
  try {
    await fn()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (err) {
    if (err?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(`MISSED mutant ${label} (non-assertion error): ${String(err?.message ?? err).slice(0, 140)}`)
    } else {
      mutantsCaught++
      console.log(`CAUGHT mutant ${label} [${String(err.message).replace(/\s+/g, ' ').slice(0, 100)}]`)
    }
  }
}

function swapOnce(source, target, replacement) {
  const parts = source.split(target)
  if (parts.length !== 2) throw new Error(`swapOnce expected 1 occurrence of ${JSON.stringify(target.slice(0, 70))}, got ${parts.length - 1}`)
  return parts[0] + replacement + parts[1]
}

function transpile(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
      esModuleInterop: true,
      strict: true,
    },
    reportDiagnostics: true,
  })
  if (out.diagnostics?.length) {
    throw new Error(out.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('; '))
  }
  return out.outputText
}

function loadBare(rel, overrideText = null) {
  const source = overrideText ?? read(rel)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require(spec) {
      throw new Error(`Unexpected import "${spec}" in pure import-free ${rel}`)
    },
    process: { env: {} },
  }
  vm.runInNewContext(transpile(source, rel), sandbox, { filename: rel })
  return mod.exports
}

function makeHost(env = {}, overrides = {}) {
  const cache = new Map()
  const resolveImport = (fromAbs, spec) => {
    const base = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : path.resolve(path.dirname(fromAbs), spec)
    for (const cand of [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, `${base}.mjs`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand
    }
    throw new Error(`Cannot resolve ${spec} from ${fromAbs}`)
  }
  const load = (abs) => {
    const rel = path.relative(ROOT, abs)
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const text = Object.prototype.hasOwnProperty.call(overrides, rel) ? overrides[rel] : fs.readFileSync(abs, 'utf8')
    const req = (spec) => {
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) return load(resolveImport(abs, spec))
      return require(spec)
    }
    new Function('module', 'exports', 'require', 'process', transpile(text, rel))(mod, mod.exports, req, { env })
    return mod.exports
  }
  return { load: (rel) => load(path.join(ROOT, rel)) }
}

// ---- Deterministic Software Canvas 2D RGBA Rasterizer ---------------------------------------
function parseColor(input) {
  const s = String(input ?? '').trim()
  if (s.startsWith('#')) {
    const h = s.slice(1)
    if (h.length === 6) return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]
  }
  const m = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])]
  throw new Error(`Unsupported color: ${s}`)
}

function sampleStops(stops, t) {
  const c = Math.max(0, Math.min(1, t))
  if (c <= stops[0].offset) return stops[0].rgba
  const last = stops[stops.length - 1]
  if (c >= last.offset) return last.rgba
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1]
    if (c >= a.offset && c <= b.offset) {
      const f = b.offset > a.offset ? (c - a.offset) / (b.offset - a.offset) : 0
      return [a.rgba[0] + (b.rgba[0] - a.rgba[0]) * f, a.rgba[1] + (b.rgba[1] - a.rgba[1]) * f, a.rgba[2] + (b.rgba[2] - a.rgba[2]) * f, a.rgba[3] + (b.rgba[3] - a.rgba[3]) * f]
    }
  }
  return last.rgba
}

class SoftLinGrad {
  constructor(x0, y0, x1, y1) { this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1; this.stops = [] }
  addColorStop(o, col) { this.stops.push({ offset: o, rgba: parseColor(col) }); this.stops.sort((a, b) => a.offset - b.offset) }
  sample(x, y) {
    const dx = this.x1 - this.x0, dy = this.y1 - this.y0, d2 = dx * dx + dy * dy
    const t = d2 > 0 ? ((x - this.x0) * dx + (y - this.y0) * dy) / d2 : 0
    return sampleStops(this.stops, t)
  }
}

class SoftRadGrad {
  constructor(x0, y0, r0, x1, y1, r1) { this.x0 = x0; this.y0 = y0; this.r0 = r0; this.x1 = x1; this.y1 = y1; this.r1 = r1; this.stops = [] }
  addColorStop(o, col) { this.stops.push({ offset: o, rgba: parseColor(col) }); this.stops.sort((a, b) => a.offset - b.offset) }
  sample(x, y) {
    const d = Math.hypot(x - this.x1, y - this.y1)
    const span = Math.max(1e-6, this.r1 - this.r0)
    return sampleStops(this.stops, (d - this.r0) / span)
  }
}

class SoftCanvas2D {
  constructor(w, h) {
    this.width = w; this.height = h
    this.pixels = new Uint8ClampedArray(w * h * 4)
    this.fillStyle = '#000000'; this.globalAlpha = 1
    this.stack = []
    this.tx = 0; this.ty = 0; this.sx = 1; this.sy = 1
    this.clipRect = null
    this.path = null
  }
  save() { this.stack.push({ fillStyle: this.fillStyle, globalAlpha: this.globalAlpha, tx: this.tx, ty: this.ty, sx: this.sx, sy: this.sy, clipRect: this.clipRect ? { ...this.clipRect } : null }) }
  restore() { const s = this.stack.pop(); if (s) Object.assign(this, s) }
  translate(x, y) { this.tx += x * this.sx; this.ty += y * this.sy }
  scale(x, y) { this.sx *= x; this.sy *= y }
  createLinearGradient(x0, y0, x1, y1) { return new SoftLinGrad(x0, y0, x1, y1) }
  createRadialGradient(x0, y0, r0, x1, y1, r1) { return new SoftRadGrad(x0, y0, r0, x1, y1, r1) }
  beginPath() { this.path = null }
  rect(x, y, w, h) { this.path = { kind: 'rect', x, y, w, h } }
  arc(cx, cy, r) { this.path = { kind: 'arc', cx, cy, r } }
  clip() { if (this.path?.kind === 'rect') this.clipRect = { x0: this.path.x, y0: this.path.y, x1: this.path.x + this.path.w, y1: this.path.y + this.path.h } }
  blend(x, y, rgba) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return
    if (this.clipRect && (x < this.clipRect.x0 || x >= this.clipRect.x1 || y < this.clipRect.y0 || y >= this.clipRect.y1)) return
    const sa = rgba[3] * this.globalAlpha
    if (sa <= 0) return
    const i = (y * this.width + x) * 4
    const da = this.pixels[i + 3] / 255
    const oa = sa + da * (1 - sa)
    if (oa <= 0) return
    this.pixels[i] = Math.round((rgba[0] * sa + this.pixels[i] * da * (1 - sa)) / oa)
    this.pixels[i + 1] = Math.round((rgba[1] * sa + this.pixels[i + 1] * da * (1 - sa)) / oa)
    this.pixels[i + 2] = Math.round((rgba[2] * sa + this.pixels[i + 2] * da * (1 - sa)) / oa)
    this.pixels[i + 3] = Math.round(oa * 255)
  }
  sampleFill(lx, ly) {
    if (this.fillStyle instanceof SoftLinGrad || this.fillStyle instanceof SoftRadGrad) return this.fillStyle.sample(lx, ly)
    return parseColor(this.fillStyle)
  }
  fillRect(x, y, w, h) {
    const x0 = Math.max(0, Math.floor(this.tx + x * this.sx)), y0 = Math.max(0, Math.floor(this.ty + y * this.sy))
    const x1 = Math.min(this.width, Math.ceil(this.tx + (x + w) * this.sx)), y1 = Math.min(this.height, Math.ceil(this.ty + (y + h) * this.sy))
    for (let py = y0; py < y1; py++) {
      const ly = (py - this.ty) / this.sy
      for (let px = x0; px < x1; px++) this.blend(px, py, this.sampleFill((px - this.tx) / this.sx, ly))
    }
  }
  fill() {
    if (this.path?.kind !== 'arc') return
    const { cx, cy, r } = this.path
    const x0 = Math.max(0, Math.floor(this.tx + (cx - r) * this.sx)), y0 = Math.max(0, Math.floor(this.ty + (cy - r) * this.sy))
    const x1 = Math.min(this.width, Math.ceil(this.tx + (cx + r) * this.sx)), y1 = Math.min(this.height, Math.ceil(this.ty + (cy + r) * this.sy))
    for (let py = y0; py < y1; py++) {
      const ly = (py - this.ty) / this.sy
      for (let px = x0; px < x1; px++) {
        const lx = (px - this.tx) / this.sx
        if (Math.hypot(lx - cx, ly - cy) <= r) this.blend(px, py, this.sampleFill(lx, ly))
      }
    }
  }
}

const STOCK_PACKS = ['maya', 'felix', 'bob'].map((name) => ({
  name,
  manifest: JSON.parse(read(`public/companions/${name}/motion/manifest.json`)),
}))

const sceneMod = loadBare(SCENE_REL)
const lipMod = loadBare(LIP_REL)

function verifyGeometry(mod) {
  const panels = [
    { w: 420, h: 560, strictHeadBand: true },
    { w: 640, h: 480, strictHeadBand: true },
    { w: 380, h: 600, strictHeadBand: false },
  ]
  for (const { name, manifest } of STOCK_PACKS) {
    for (const { w, h, strictHeadBand } of panels) {
      const plan = mod.computeSeatedBustPlan(manifest, w, h, { hasLayeredFace: name === 'maya' })
      const deskRatio = plan.deskTopY / h
      assert.ok(deskRatio >= 0.7 && deskRatio <= 0.78, `${name} ${w}x${h} deskRatio ${deskRatio.toFixed(3)} outside [0.70..0.78]`)
      assert.ok(plan.figureBottomY > plan.deskTopY, `${name} ${w}x${h} floating bust: figureBottomY=${plan.figureBottomY} <= deskTopY=${plan.deskTopY}`)
      const headTopRatio = plan.headTopY / h
      const bustAboveDeskRatio = (plan.deskTopY - plan.headTopY) / h
      if (strictHeadBand) {
        assert.ok(headTopRatio >= 0.08 && headTopRatio <= 0.12, `${name} ${w}x${h} headTopRatio ${(headTopRatio * 100).toFixed(1)}% outside 8-12%`)
        assert.ok(bustAboveDeskRatio >= 0.55 && bustAboveDeskRatio <= 0.65, `${name} ${w}x${h} bustAboveDesk ${(bustAboveDeskRatio * 100).toFixed(1)}% outside 55-65%`)
      } else {
        assert.ok(headTopRatio >= 0.06 && headTopRatio <= 0.25, `${name} ${w}x${h} headTopRatio ${(headTopRatio * 100).toFixed(1)}% out of sane bounds`)
        assert.ok(bustAboveDeskRatio >= 0.50, `${name} ${w}x${h} bustAboveDesk too small`)
      }
      // Verify EVERY pose in the pack has zero neck cut (deskTopY stays far below chin ~ 45% down from headTop)
      // and desk overlaps the bust (frame bottom > deskTopY - tiny tolerance)
      for (const [fid, f] of Object.entries(manifest.frames)) {
        const frameTop = plan.oy + f.bbox.y * plan.k
        const frameBot = plan.oy + (f.bbox.y + f.bbox.height) * plan.k
        const approxNeckY = frameTop + (f.bbox.height * plan.k) * 0.48
        assert.ok(plan.deskTopY > approxNeckY + h * 0.12, `${name}/${fid} desk (${plan.deskTopY}) cuts too close to neck (${approxNeckY.toFixed(1)})`)
        assert.ok(frameBot > plan.deskTopY, `${name}/${fid} floats above desk (frameBot=${frameBot.toFixed(1)} <= deskTopY=${plan.deskTopY})`)
      }
      // Head drift across idle + talk pose swaps must stay <= 8 px!
      const stableFrames = [
        ...(manifest.clips.idle_breathe?.frames ?? []),
        ...(manifest.clips.talk_neutral?.frames ?? []),
      ]
      const driftPx = mod.measureHeadDriftPx(manifest, plan, stableFrames)
      assert.ok(driftPx <= 8.0, `${name} ${w}x${h} head drift ${driftPx.toFixed(2)}px > 8px`)
    }
  }
  // Synthetic slim human owner bust pack (arms at sides, ratio 0.72, layered face) MUST still classify as bust pack (not cropped as full-body!)
  const syntheticHumanBust = {
    size: { width: 768, height: 768 },
    bbox: { x: 150, y: 100, width: 468, height: 618 },
    neutral: 'neutral',
    frames: { neutral: { src: 'neutral.webp', bbox: { x: 164, y: 108, width: 440, height: 610 } } },
    clips: { idle_breathe: { frames: ['neutral'] } },
    face: { heads: { neutral: { x: 384, y: 310 } } },
  }
  const hPlan = mod.computeSeatedBustPlan(syntheticHumanBust, 420, 560, { hasLayeredFace: true })
  assert.equal(hPlan.isBustPack, true, 'layered human bust must always classify as bust pack')
  assert.equal(hPlan.visibleBboxFraction, 0.94, 'human bust must preserve 94% of generated upper body above desk')
  assert.ok(hPlan.figureBottomY > hPlan.deskTopY, 'human bust must tuck cleanly behind desk')
}

function verifyTwoMinuteZeroBlankCall(mod) {
  const results = {}
  const TOTAL_FRAMES = 7200 // 2 minutes @ 60 fps per companion
  for (const { name, manifest } of STOCK_PACKS) {
    const allIds = mod.collectPackFrameIds(manifest)
    assert.equal(allIds[0], manifest.neutral, `${name}: neutral must preload first`)
    assert.equal(allIds.length, Object.keys(manifest.frames).length, `${name}: preloadAll must cover 100% of manifest frames`)
    const decoded = new Set([manifest.neutral])
    // Progressive decode + deliberate simulated failed/slow frames during call
    const clipNames = Object.keys(manifest.clips)
    let lastPainted = null
    let blankFrames = 0
    for (let f = 0; f < TOTAL_FRAMES; f++) {
      // Decode frames progressively over first 2 seconds (leaving every 17th non-neutral frame deliberately undecoded to stress-test!)
      if (f < allIds.length && f % 17 !== 1) decoded.add(allIds[f])
      const clip = manifest.clips[clipNames[Math.floor(f / 45) % clipNames.length]]
      const reqId = clip.frames[f % clip.frames.length]
      const chosen = mod.selectDrawableFrameId(reqId, lastPainted, manifest.neutral, (id) => decoded.has(id))
      if (!chosen || !decoded.has(chosen)) {
        blankFrames++
      } else {
        lastPainted = chosen
      }
    }
    assert.equal(blankFrames, 0, `${name}: expected 0 blank frames over 2-min (7200-frame) call, got ${blankFrames}`)
    results[name] = { totalFrames: TOTAL_FRAMES, packFrames: allIds.length, blankFrames }
  }
  return results
}

function renderScene(mod, w, h, theme, includeDesk, centerX) {
  const ctx = new SoftCanvas2D(w, h)
  mod.paintCallPanelBackdrop(ctx, w, h, theme)
  if (includeDesk) mod.paintCallPanelDesk(ctx, w, h, theme, centerX)
  return ctx.pixels
}

function diffPixels(a, b) {
  let diff = 0
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) diff++
  }
  return diff
}

function lum(buf, i) {
  return 0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]
}

function verifyScenePixels(mod, w = 240, h = 320) {
  for (const theme of ['light', 'dark']) {
    const bg1 = renderScene(mod, w, h, theme, false)
    const bg2 = renderScene(mod, w, h, theme, false)
    const full1 = renderScene(mod, w, h, theme, true)
    const full2 = renderScene(mod, w, h, theme, true)
    assert.equal(diffPixels(bg1, bg2), 0, `${theme} backdrop rest diff must be 0`)
    assert.equal(diffPixels(full1, full2), 0, `${theme} full scene rest diff must be 0`)

    // Luminance & head-halo std dev
    let sum = 0, cnt = 0
    for (let i = 0; i < bg1.length; i += 4) { sum += lum(bg1, i); cnt++ }
    const meanL = sum / cnt
    if (theme === 'light') assert.ok(meanL > 180 && meanL < 248, `light lum ${meanL.toFixed(1)} out of range`)
    else assert.ok(meanL > 12 && meanL < 60, `dark lum ${meanL.toFixed(1)} out of range`)

    const hx0 = Math.round(w * 0.25), hx1 = Math.round(w * 0.75), hy0 = Math.round(h * 0.06), hy1 = Math.round(h * 0.55)
    let hSum = 0, hSq = 0, hN = 0
    for (let y = hy0; y < hy1; y++) {
      for (let x = hx0; x < hx1; x++) {
        const v = lum(bg1, (y * w + x) * 4)
        hSum += v; hSq += v * v; hN++
      }
    }
    const stdDev = Math.sqrt(Math.max(0, hSq / hN - (hSum / hN) ** 2))
    assert.ok(stdDev <= 8.0, `${theme} head-halo stdDev ${stdDev.toFixed(2)} > 8.0`)

    // Desk must never bleed above deskTopY and must be 100% opaque below deskTopY
    const deskTopY = Math.round(h * mod.CALL_PANEL_DESK_TOP_RATIO)
    let upperChanged = 0, deskOpaque = 0, deskTotal = 0
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        if (y < deskTopY) {
          if (bg1[i] !== full1[i] || bg1[i + 1] !== full1[i + 1] || bg1[i + 2] !== full1[i + 2]) upperChanged++
        } else {
          deskTotal++
          if (full1[i + 3] === 255) deskOpaque++
        }
      }
    }
    assert.equal(upperChanged, 0, `${theme} desk bled above deskTopY=${deskTopY} (${upperChanged} px)`)
    assert.equal(deskOpaque, deskTotal, `${theme} desk must be 100% opaque`)
  }
}

function verifyNineVisemeLipMapping(mod) {
  const mk = (mouth) => ({ mouth, previousMouth: 'closed', mouthMix: 1 })
  // Standard 9-viseme bird packs (Felix, Bob): ['closed','slight','ah','ee','oh','oo','fv','mbp','smile']
  assert.equal(mod.naturalTalkFrameIndex(mk('closed'), 9), 0)
  assert.equal(mod.naturalTalkFrameIndex(mk('slight'), 9), 1)
  assert.equal(mod.naturalTalkFrameIndex(mk('ah'), 9), 2, 'ah must map to index 2 (talk_neutral_ah), NEVER index 8 (smile)')
  assert.equal(mod.naturalTalkFrameIndex(mk('ee'), 9), 3)
  assert.equal(mod.naturalTalkFrameIndex(mk('oh'), 9), 4)
  assert.equal(mod.naturalTalkFrameIndex(mk('oo'), 9), 5)
  assert.equal(mod.naturalTalkFrameIndex(mk('fv'), 9), 6)
  assert.equal(mod.naturalTalkFrameIndex(mk('mbp'), 9), 7)
  // Verify conversational speech amplitude (0.38) reaches wide 'ah' shape cleanly
  let mem = mod.NATURAL_LIP_REST
  const seen = new Set()
  for (let ms = 0; ms <= 1200; ms += 20) {
    const level = ms < 100 || ms > 1000 ? 0.002 : 0.12 + 0.28 * Math.abs(Math.sin(ms * Math.PI / 220))
    const step = mod.stepNaturalLipSync({ speaking: true, reduced: false, nowMs: ms, level, signal: null }, mem)
    mem = step.memory
    seen.add(step.sample.mouth)
  }
  assert.ok(seen.has('ah'), `Expected conversational level speech to reach wide 'ah', got ${[...seen]}`)
  assert.ok(seen.has('closed'), `Expected silence to close mouth, got ${[...seen]}`)
}

async function verifyLayeredFaceDrawPlanAndPreload(overrides = {}) {
  const host = makeHost({
    NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
  }, overrides)
  const lf = host.load(LAYERED_REL)
  const maya = STOCK_PACKS[0].manifest
  const fakePack = { base: '/companions/maya/', manifest: maya, layered: maya.face }
  const face = lf.parsedLayeredFace(fakePack)
  assert.ok(face)
  const painter = lf.createLayeredPainter(fakePack, face, {
    loadImage: async () => ({ width: 128, height: 128 }),
    createCanvas: () => ({ width: 0, height: 0, getContext: () => ({ clearRect() {}, drawImage() {}, fillRect() {}, createLinearGradient: () => ({ addColorStop() {} }) }) }),
    now: () => 500,
  })
  assert.equal(typeof painter.preload, 'function', 'layered painter must expose preload()')
  assert.equal(typeof painter.isReady, 'function', 'layered painter must expose isReady()')
  await painter.preload()
  assert.equal(painter.isReady(), true, 'layered painter must report ready after preload()')

  const seatedPlan = sceneMod.computeSeatedBustPlan(maya, 420, 560, { hasLayeredFace: true })
  const ops = []
  const ctx = {
    globalAlpha: 1,
    save() { ops.push({ op: 'save' }) },
    restore() { ops.push({ op: 'restore' }) },
    clearRect() { ops.push({ op: 'clearRect' }) },
    drawImage(...a) { ops.push({ op: 'drawImage', a }) },
    setTransform(...a) { ops.push({ op: 'setTransform', a }) },
    translate(...a) { ops.push({ op: 'translate', a }) },
    rotate(...a) { ops.push({ op: 'rotate', a }) },
    scale(...a) { ops.push({ op: 'scale', a }) },
  }
  const canvas = { width: 420, height: 560, dataset: {} }
  painter({
    context: ctx,
    canvas,
    frame: maya.neutral,
    bitmap: { width: maya.size.width, height: maya.size.height },
    rect: { sx: 0, sy: 0, sw: maya.size.width, sh: maya.size.height },
    framing: 'chest',
    scene: 'idle',
    level: 0,
    timeSec: 0.5,
    skipBreathRedraw: true,
    drawPlan: seatedPlan,
  })
  const tx = ops.find((o) => o.op === 'setTransform')
  assert.ok(tx, 'expected setTransform call')
  assert.ok(Math.abs(tx.a[0] - seatedPlan.k) < 1e-6, `layered-face scale ${tx.a[0]} != seatedPlan.k ${seatedPlan.k}`)
  assert.ok(Math.abs(tx.a[4] - seatedPlan.ox) < 1e-6, `layered-face ox ${tx.a[4]} != seatedPlan.ox ${seatedPlan.ox}`)
  assert.ok(Math.abs(tx.a[5] - seatedPlan.oy) < 1e-6, `layered-face oy ${tx.a[5]} != seatedPlan.oy ${seatedPlan.oy}`)
  assert.equal(ops.filter((o) => o.op === 'clearRect').length, 0, 'layered-face must never clearRect full-bleed backdrop')
}

function verifyCompanionPlayerWiring(sourceText) {
  assert.ok(sourceText.includes('computeSeatedBustPlan('), 'CompanionPlayer must call computeSeatedBustPlan')
  assert.ok(sourceText.includes('paintCallPanelBackdrop('), 'CompanionPlayer must call paintCallPanelBackdrop')
  assert.ok(sourceText.includes('paintCallPanelDesk('), 'CompanionPlayer must call paintCallPanelDesk')
  assert.ok(sourceText.includes('selectDrawableFrameId('), 'CompanionPlayer must guard draws with selectDrawableFrameId')
  assert.ok(sourceText.includes('store.preloadAll()'), 'CompanionPlayer must eagerly preload all frames')
  assert.ok(sourceText.includes('panelWidth?: number') && sourceText.includes('panelHeight?: number'), 'CompanionPlayer must accept panelWidth/panelHeight props')
  assert.ok(sourceText.includes("sc.globalCompositeOperation = idx === 0 ? 'source-over' : 'lighter'"), 'CompanionPlayer must use alpha-preserving offscreen scratch crossfade')
  assert.ok(!sourceText.includes('[loaded, framing, tight, size, width, height, reducedMotion]'), 'FrameStore effect must NOT depend on width/height (prevents resize flicker)')
}

// ---- Execute Main Checks --------------------------------------------------------------------

await check('1. Static purity & zero-leak hygiene on lib/avatar-call-panel-scene.ts', () => {
  const src = read(SCENE_REL)
  assert.ok(!/\bconsole\./.test(src), 'zero console.*')
  assert.ok(!/Math\.random|Date\.now|performance\.now/.test(src), 'zero random/time')
  assert.ok(!/^\s*import\s/m.test(src), 'must be import-free')
  assert.equal(sceneMod.paintCallPanelBackdrop.length, 4, 'backdrop takes exactly 4 args (no time arg)')
})

await check('2. Universal seated-bust geometry (no neck cut, desk 70-78% overlap, head 8-12%, drift <= 8px) across Maya/Felix/Bob + human bust', () => {
  verifyGeometry(sceneMod)
})

let twoMinMetrics = null
await check('3. Zero blank frames over 2-minute (7,200-frame) simulated call per companion (Maya, Felix, Bob)', () => {
  twoMinMetrics = verifyTwoMinuteZeroBlankCall(sceneMod)
  console.log('   [2-min call zero-blank metrics]', JSON.stringify(twoMinMetrics))
})

await check('4. Full-bleed Light & Dark backdrop + desk pixel proof (0 rest diff, calm head-halo <= 8.0, opaque desk, no upper bleed)', () => {
  verifyScenePixels(sceneMod)
})

await check('5. 9-viseme naturalTalkFrameIndex exact mapping (ah->2, never smile=8) + expressive conversational speech', () => {
  verifyNineVisemeLipMapping(lipMod)
})

await check('6. Layered face drawPlan alignment lock (0px drift) + preload()/isReady()', async () => {
  await verifyLayeredFaceDrawPlanAndPreload()
})

await check('7. CompanionPlayer wiring: full-bleed props, eager preloadAll, zero-blank selectDrawableFrameId, alpha-preserving crossfade, resize persistence', () => {
  verifyCompanionPlayerWiring(read(PLAYER_REL))
  const host = makeHost({
    NEXT_PUBLIC_STUDIO_AVATAR_LIP_SYNC_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_SMOOTH_GESTURES_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true',
  })
  const cp = host.load(PLAYER_REL)
  assert.equal(typeof cp.CompanionPlayer, 'function')
})

await check('8. CF-S8 stripLaterChanges restores modified files byte-for-byte & 0 G-owned files modified', () => {
  for (const [rel, baseRev] of [
    [PLAYER_REL, 'd417a867'],
    [LAYERED_REL, 'd417a867'],
    [LIP_REL, '86cad747'],
  ]) {
    const head = read(rel)
    const base = execFileSync('git', ['-C', ROOT, 'show', `${baseRev}:${rel}`], { encoding: 'utf8' })
    assert.equal(stripLaterChanges(rel, head), stripLaterChanges(rel, base), `stripLaterChanges mismatch on ${rel}`)
  }
  const gOwnedFiles = [
    'components/builder/voice-call/voice-call-stage.tsx',
    'components/builder/voice-call/voice-call.css',
    'lib/studio-profile-companions.ts',
    'lib/studio-voice-timing.ts',
  ]
  for (const gOwned of gOwnedFiles) {
    assert.ok(!AVATAR_COMP1_SCENE_SCOPE_FILES.has(gOwned), `OWNER-F scope must never include G-owned file ${gOwned}`)
  }
  const diffFiles = execFileSync('git', ['-C', ROOT, 'diff', '--name-only', '86cad747'], { encoding: 'utf8' }).split('\n').filter(Boolean)
  const unregistered = diffFiles.filter((rel) => !LATER_CHANGE_FILES.has(rel))
  assert.deepEqual(unregistered, [], `Unregistered diff files vs 86cad747: ${unregistered.join(', ')}`)
  for (const gOwned of gOwnedFiles) {
    assert.ok(!unregistered.includes(gOwned), `OWNER-F must not modify unregistered G-owned file ${gOwned}`)
  }
})

// ---- 10 Targeted Mutants --------------------------------------------------------------------

await mutant('M1: desk top placed at neck (0.52) fails desk ratio & neck-cut check', () => {
  const mut = swapOnce(read(SCENE_REL), 'export const CALL_PANEL_DESK_TOP_RATIO = 0.74', 'export const CALL_PANEL_DESK_TOP_RATIO = 0.52')
  verifyGeometry(loadBare(SCENE_REL, mut))
})

await mutant('M2: floating bust regression (visibleBboxFraction > 1.0 leaves bust above desk)', () => {
  const mut = swapOnce(read(SCENE_REL), 'export const CALL_PANEL_BUST_VISIBLE_FRACTION = 0.94', 'export const CALL_PANEL_BUST_VISIBLE_FRACTION = 1.15')
  verifyGeometry(loadBare(SCENE_REL, mut))
})

await mutant('M3: selectDrawableFrameId returns undecoded frame (reintroduces 1s flicker)', () => {
  const mut = swapOnce(read(SCENE_REL), 'if (requestedId && isReady(requestedId)) return requestedId', 'if (requestedId) return requestedId')
  verifyTwoMinuteZeroBlankCall(loadBare(SCENE_REL, mut))
})

await mutant('M4: collectPackFrameIds drops non-neutral frames (breaks eager preload)', () => {
  const mut = swapOnce(
    read(SCENE_REL),
    "  for (const clip of Object.values(clips)) {\n    if (clip && Array.isArray(clip.frames)) {\n      for (const id of clip.frames) add(id)\n    }\n  }\n  for (const id of Object.keys(manifest.frames ?? {})) add(id)",
    '  // dropped non-priority frames',
  )
  verifyTwoMinuteZeroBlankCall(loadBare(SCENE_REL, mut))
})

await mutant('M5: backdrop shimmer introduces 1px frame diff', () => {
  const mut = swapOnce(
    read(SCENE_REL),
    'ctx.fillStyle = vigGrad\n    ctx.fillRect(0, 0, w, h)',
    'ctx.fillStyle = vigGrad\n    ctx.fillRect(0, 0, w, h)\n    const n = (globalThis.__comp1Tick = ((globalThis.__comp1Tick || 0) + 13) % 255)\n    ctx.fillStyle = `rgb(${n},${n},${n})`\n    ctx.fillRect(0, 0, 1, 1)',
  )
  verifyScenePixels(loadBare(SCENE_REL, mut), 80, 100)
})

await mutant('M6: dark theme falls back to light palette', () => {
  const mut = swapOnce(
    read(SCENE_REL),
    '  const h = Math.round(height)\n  const palette = CALL_PANEL_PALETTES[theme] ?? CALL_PANEL_PALETTES.light',
    '  const h = Math.round(height)\n  const palette = CALL_PANEL_PALETTES.light',
  )
  verifyScenePixels(loadBare(SCENE_REL, mut), 80, 100)
})

await mutant('M7: desk bleeds above deskTopY into wall/bust region', () => {
  const mut = swapOnce(read(SCENE_REL), 'ctx.fillRect(0, deskTopY, w, deskHeight)', 'ctx.fillRect(0, Math.max(0, deskTopY - 8), w, deskHeight + 8)')
  verifyScenePixels(loadBare(SCENE_REL, mut), 80, 100)
})

await mutant('M8: naturalTalkFrameIndex maps ah back to index 8 (talk_neutral_smile)', () => {
  const mut = swapOnce(read(LIP_REL), "      case 'ah':\n        return 2", "      case 'ah':\n        return 8")
  verifyNineVisemeLipMapping(loadBare(LIP_REL, mut))
})

await mutant('M9: layered-face ignores input.drawPlan (causes head misalignment)', async () => {
  const mut = swapOnce(
    read(LAYERED_REL),
    "const { k, ox, oy, src, dst } = input.drawPlan ?? framingPlan(input.framing ?? 'chest', rect, pack.manifest.size, canvas.width, canvas.height) // AVATAR-COMP1-SCENE",
    "const { k, ox, oy, src, dst } = framingPlan(input.framing ?? 'chest', rect, pack.manifest.size, canvas.width, canvas.height) // AVATAR-COMP1-SCENE",
  )
  await verifyLayeredFaceDrawPlanAndPreload({ [LAYERED_REL]: mut })
})

await mutant('M10: CompanionPlayer reverts FrameStore effect deps to [width, height] (reintroduces resize flicker)', () => {
  const mut = swapOnce(
    read(PLAYER_REL),
    '}, [loaded, framing, reducedMotion]) // eslint-disable-line react-hooks/exhaustive-deps // AVATAR-COMP1-SCENE',
    '}, [loaded, framing, tight, size, width, height, reducedMotion]) // eslint-disable-line react-hooks/exhaustive-deps',
  )
  verifyCompanionPlayerWiring(mut)
})

console.log(`\nSUMMARY: ${checksPassed} checks passed, ${checksFailed.length} failed; ${mutantsCaught} mutants caught, ${mutantsMissed.length} missed.`)
if (checksFailed.length > 0 || mutantsMissed.length > 0) process.exitCode = 1
