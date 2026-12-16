#!/usr/bin/env node
// OWNER-F (CC-1 Companion Call Rooms, default OFF): Comprehensive quantitative proof + mutation suite.
// Verifies:
//   1. Pure, import-free, zero-React, zero-console, zero-random/time hygiene on lib/avatar-call-rooms.ts
//   2. Default-OFF flag gate (NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED, exact "true" only)
//   3. Room normalization (default 'studio') + darkTheme prop override / DOM fallback
//   4. Exact panels.py palettes, DESK_GRADIENTS, and >= 4.5:1 WCAG contrast on all 8 variants (4 rooms x day/night)
//   5. Aspect-preserving wide/narrow cover geometry (scaleX === scaleY, zero stretch, 100% coverage at 420x545, 640x545, 1280x720, 2560x720)
//   6. Real RGBA pixel proof across all 8 variants: 0 rest background diff, offscreen cache blit-once, distinct rooms, day/night separation, quiet center behind head, opaque room-matched desk with 0px upper bleed
//   7. sheetOpen seated-bust lift & 0.72x scale across REAL Maya/Felix/Bob manifests (face+chin above desk, bust tucked behind desk)
//   8. CompanionPlayer wiring, OFF == 2af79b1d byte-exact strip, CF-S8 d417a867 strip, and 0 G-owned files touched
//   9. 14 targeted mutants all caught by real assertion failures.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, stripLaterChanges } from './studio-later-changes.mjs'
import {
  AVATAR_CALL_ROOMS_ENV_BLOCK,
  AVATAR_CALL_ROOMS_SCOPE_FILES,
  stripAvatarCallRoomsOnly,
} from './studio-avatar-call-rooms-strip.mjs'
import { stripAvatarThinkingGaze } from './studio-avatar-thinking-gaze-strip.mjs'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ROOMS_REL = 'lib/avatar-call-rooms.ts'
const PLAYER_REL = 'components/builder/voice-call/companion-player.tsx'
const STRIP_REL = 'scripts/studio-avatar-call-rooms-strip.mjs'
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const ROOMS_SOURCE = read(ROOMS_REL)

let checksPassed = 0
const checksFailed = []
async function check(label, fn) {
  try {
    await fn()
    checksPassed++
    console.log(`PASS ${label}`)
  } catch (err) {
    checksFailed.push(label)
    console.error(`FAIL ${label}: ${err?.stack?.split('\n').slice(0, 5).join(' | ') ?? err}`)
  }
}

class SwapError extends Error {}
function swapOnce(source, target, replacement) {
  const parts = source.split(target)
  if (parts.length !== 2) {
    throw new SwapError(
      `swapOnce expected 1 occurrence of ${JSON.stringify(target.slice(0, 80))}, got ${parts.length - 1}`,
    )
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
      console.error(
        `MISSED mutant ${label} (non-assertion error): ${String(err?.message ?? err).slice(0, 150)}`,
      )
    } else {
      mutantsCaught++
      console.log(`CAUGHT mutant ${label} [${String(err.message).replace(/\s+/g, ' ').slice(0, 105)}]`)
    }
  }
}

const compileCache = new Map()
function transpile(source, fileName) {
  const key = `${fileName}\0${source}`
  if (compileCache.has(key)) return compileCache.get(key)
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
  compileCache.set(key, out.outputText)
  return out.outputText
}

function loadBareRooms(sourceText = ROOMS_SOURCE, env = {}) {
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require(spec) {
      throw new Error(`Unexpected import "${spec}" in pure import-free ${ROOMS_REL}`)
    },
    process: { env: { ...env } },
  }
  vm.runInNewContext(transpile(sourceText, ROOMS_REL), sandbox, { filename: ROOMS_REL })
  return mod.exports
}

function makeHost(env = {}) {
  const cache = new Map()
  const resolveImport = (fromAbs, spec) => {
    const base = spec.startsWith('@/') ? path.join(ROOT, spec.slice(2)) : path.resolve(path.dirname(fromAbs), spec)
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
  const load = (abs) => {
    const rel = path.relative(ROOT, abs)
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const text = fs.readFileSync(abs, 'utf8')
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

// ---- Deterministic Software Canvas 2D RGBA Rasterizer (supports transforms, clip, bezier, gradients, drawImage) ----

function parseColor(input) {
  const s = String(input ?? '').trim()
  if (s.startsWith('#')) {
    const h = s.slice(1)
    if (h.length === 3) {
      return [
        parseInt(h[0] + h[0], 16),
        parseInt(h[1] + h[1], 16),
        parseInt(h[2] + h[2], 16),
        1,
      ]
    }
    if (h.length === 6) {
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
        1,
      ]
    }
  }
  const m = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])]
  throw new Error(`Unsupported color: ${s}`)
}

function sampleStops(stops, t) {
  if (stops.length === 0) return [0, 0, 0, 0]
  const c = Math.max(0, Math.min(1, t))
  if (c <= stops[0].offset) return stops[0].rgba
  const last = stops[stops.length - 1]
  if (c >= last.offset) return last.rgba
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (c >= a.offset && c <= b.offset) {
      const f = b.offset > a.offset ? (c - a.offset) / (b.offset - a.offset) : 0
      return [
        a.rgba[0] + (b.rgba[0] - a.rgba[0]) * f,
        a.rgba[1] + (b.rgba[1] - a.rgba[1]) * f,
        a.rgba[2] + (b.rgba[2] - a.rgba[2]) * f,
        a.rgba[3] + (b.rgba[3] - a.rgba[3]) * f,
      ]
    }
  }
  return last.rgba
}

class SoftLinearGradient {
  constructor(x0, y0, x1, y1) {
    this.x0 = x0
    this.y0 = y0
    this.x1 = x1
    this.y1 = y1
    this.stops = []
  }
  addColorStop(offset, col) {
    this.stops.push({ offset, rgba: parseColor(col) })
    this.stops.sort((a, b) => a.offset - b.offset)
  }
  sample(x, y) {
    const dx = this.x1 - this.x0
    const dy = this.y1 - this.y0
    const d2 = dx * dx + dy * dy
    const t = d2 > 0 ? ((x - this.x0) * dx + (y - this.y0) * dy) / d2 : 0
    return sampleStops(this.stops, t)
  }
}

class SoftRadialGradient {
  constructor(x0, y0, r0, x1, y1, r1) {
    this.x0 = x0
    this.y0 = y0
    this.r0 = r0
    this.x1 = x1
    this.y1 = y1
    this.r1 = r1
    this.stops = []
  }
  addColorStop(offset, col) {
    this.stops.push({ offset, rgba: parseColor(col) })
    this.stops.sort((a, b) => a.offset - b.offset)
  }
  sample(x, y) {
    const dist = Math.hypot(x - this.x1, y - this.y1)
    const span = this.r1 - this.r0
    const t = span !== 0 ? (dist - this.r0) / span : dist >= this.r1 ? 1 : 0
    return sampleStops(this.stops, t)
  }
}

class SoftCanvas2D {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.pixels = new Uint8ClampedArray(width * height * 4)
    this.fillStyle = '#000000'
    this.globalAlpha = 1
    this.filter = 'none'
    this._tx = [1, 0, 0, 1, 0, 0]
    this._clip = { x0: 0, y0: 0, x1: width, y1: height }
    this._stack = []
    this._subpaths = []
    this._cur = null
    this.filtersSeen = []
  }
  getContext(type) {
    return type === '2d' ? this : null
  }
  save() {
    this._stack.push({
      fillStyle: this.fillStyle,
      globalAlpha: this.globalAlpha,
      filter: this.filter,
      tx: [...this._tx],
      clip: { ...this._clip },
    })
  }
  restore() {
    const prev = this._stack.pop()
    if (!prev) return
    this.fillStyle = prev.fillStyle
    this.globalAlpha = prev.globalAlpha
    this.filter = prev.filter
    this._tx = prev.tx
    this._clip = prev.clip
  }
  translate(dx, dy) {
    this._tx[4] += this._tx[0] * dx + this._tx[2] * dy
    this._tx[5] += this._tx[1] * dx + this._tx[3] * dy
  }
  scale(sx, sy) {
    this._tx[0] *= sx
    this._tx[1] *= sx
    this._tx[2] *= sy
    this._tx[3] *= sy
  }
  _map(x, y) {
    return [
      this._tx[0] * x + this._tx[2] * y + this._tx[4],
      this._tx[1] * x + this._tx[3] * y + this._tx[5],
    ]
  }
  _unmap(px, py) {
    const det = this._tx[0] * this._tx[3] - this._tx[1] * this._tx[2]
    if (Math.abs(det) < 1e-9) return [px, py]
    const dx = px - this._tx[4]
    const dy = py - this._tx[5]
    return [
      (dx * this._tx[3] - dy * this._tx[2]) / det,
      (dy * this._tx[0] - dx * this._tx[1]) / det,
    ]
  }
  createLinearGradient(x0, y0, x1, y1) {
    return new SoftLinearGradient(x0, y0, x1, y1)
  }
  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    return new SoftRadialGradient(x0, y0, r0, x1, y1, r1)
  }
  beginPath() {
    this._subpaths = []
    this._cur = null
  }
  moveTo(x, y) {
    this._cur = { pts: [this._map(x, y)], closed: false }
    this._subpaths.push(this._cur)
  }
  lineTo(x, y) {
    if (!this._cur) {
      this.moveTo(x, y)
      return
    }
    this._cur.pts.push(this._map(x, y))
  }
  quadraticCurveTo(cpx, cpy, x, y) {
    if (!this._cur) this.moveTo(cpx, cpy)
    const [sx0, sy0] = this._cur.pts[this._cur.pts.length - 1]
    const [scx, scy] = this._map(cpx, cpy)
    const [sx1, sy1] = this._map(x, y)
    const steps = 8
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const inv = 1 - t
      this._cur.pts.push([
        inv * inv * sx0 + 2 * inv * t * scx + t * t * sx1,
        inv * inv * sy0 + 2 * inv * t * scy + t * t * sy1,
      ])
    }
  }
  bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x, y) {
    if (!this._cur) this.moveTo(cp1x, cp1y)
    const [p0x, p0y] = this._cur.pts[this._cur.pts.length - 1]
    const [p1x, p1y] = this._map(cp1x, cp1y)
    const [p2x, p2y] = this._map(cp2x, cp2y)
    const [p3x, p3y] = this._map(x, y)
    const steps = 10
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const inv = 1 - t
      this._cur.pts.push([
        inv * inv * inv * p0x + 3 * inv * inv * t * p1x + 3 * inv * t * t * p2x + t * t * t * p3x,
        inv * inv * inv * p0y + 3 * inv * inv * t * p1y + 3 * inv * t * t * p2y + t * t * t * p3y,
      ])
    }
  }
  arc(cx, cy, r, start, end, ccw = false) {
    let delta = end - start
    if (ccw) {
      if (delta >= 0) delta -= Math.PI * 2
      if (delta === 0) delta = -Math.PI * 2
    } else {
      if (delta <= 0) delta += Math.PI * 2
      if (delta === 0) delta = Math.PI * 2
    }
    const steps = 32
    for (let i = 0; i <= steps; i++) {
      const a = start + (delta * i) / steps
      const px = cx + Math.cos(a) * r
      const py = cy + Math.sin(a) * r
      if (i === 0 && !this._cur) this.moveTo(px, py)
      else this.lineTo(px, py)
    }
  }
  rect(x, y, w, h) {
    this.moveTo(x, y)
    this.lineTo(x + w, y)
    this.lineTo(x + w, y + h)
    this.lineTo(x, y + h)
    this.closePath()
  }
  closePath() {
    if (this._cur) this._cur.closed = true
  }
  clip() {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const sp of this._subpaths) {
      for (const [px, py] of sp.pts) {
        if (px < minX) minX = px
        if (py < minY) minY = py
        if (px > maxX) maxX = px
        if (py > maxY) maxY = py
      }
    }
    if (Number.isFinite(minX)) {
      this._clip = {
        x0: Math.max(this._clip.x0, Math.floor(minX)),
        y0: Math.max(this._clip.y0, Math.floor(minY)),
        x1: Math.min(this._clip.x1, Math.ceil(maxX)),
        y1: Math.min(this._clip.y1, Math.ceil(maxY)),
      }
    }
  }
  _paintSampler() {
    if (this.filter && this.filter !== 'none') this.filtersSeen.push(this.filter)
    const style = this.fillStyle
    if (typeof style === 'string') {
      const rgba = parseColor(style)
      return () => rgba
    }
    if (style && typeof style.sample === 'function') {
      return (px, py) => {
        const [lx, ly] = this._unmap(px, py)
        return style.sample(lx, ly)
      }
    }
    return () => [0, 0, 0, 0]
  }
  _blend(px, py, r, g, b, a) {
    if (px < this._clip.x0 || px >= this._clip.x1 || py < this._clip.y0 || py >= this._clip.y1) return
    const srcA = Math.max(0, Math.min(1, a * this.globalAlpha))
    if (srcA <= 0) return
    const idx = (py * this.width + px) * 4
    const dstA = this.pixels[idx + 3] / 255
    const outA = srcA + dstA * (1 - srcA)
    if (outA <= 0) return
    const inv = 1 - srcA
    this.pixels[idx] = Math.round((r * srcA + this.pixels[idx] * dstA * inv) / outA)
    this.pixels[idx + 1] = Math.round((g * srcA + this.pixels[idx + 1] * dstA * inv) / outA)
    this.pixels[idx + 2] = Math.round((b * srcA + this.pixels[idx + 2] * dstA * inv) / outA)
    this.pixels[idx + 3] = Math.round(outA * 255)
  }
  fillRect(x, y, w, h) {
    if (w <= 0 || h <= 0) return
    const [ax, ay] = this._map(x, y)
    const [bx, by] = this._map(x + w, y + h)
    const x0 = Math.max(this._clip.x0, Math.floor(Math.min(ax, bx)))
    const y0 = Math.max(this._clip.y0, Math.floor(Math.min(ay, by)))
    const x1 = Math.min(this._clip.x1, Math.ceil(Math.max(ax, bx)))
    const y1 = Math.min(this._clip.y1, Math.ceil(Math.max(ay, by)))
    const sample = this._paintSampler()
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const [r, g, b, a] = sample(px + 0.5, py + 0.5)
        this._blend(px, py, r, g, b, a)
      }
    }
  }
  fill() {
    const edges = []
    let minY = Infinity
    let maxY = -Infinity
    for (const sp of this._subpaths) {
      const pts = sp.pts
      if (pts.length < 3) continue
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i]
        const [x1, y1] = pts[(i + 1) % pts.length]
        if (y0 === y1) continue
        edges.push([x0, y0, x1, y1])
        if (y0 < minY) minY = y0
        if (y1 < minY) minY = y1
        if (y0 > maxY) maxY = y0
        if (y1 > maxY) maxY = y1
      }
    }
    if (edges.length === 0) return
    const yStart = Math.max(this._clip.y0, Math.floor(minY))
    const yEnd = Math.min(this._clip.y1 - 1, Math.ceil(maxY))
    const sample = this._paintSampler()
    for (let py = yStart; py <= yEnd; py++) {
      const sy = py + 0.5
      const xs = []
      for (let i = 0; i < edges.length; i++) {
        const [x0, y0, x1, y1] = edges[i]
        if ((y0 <= sy && y1 > sy) || (y1 <= sy && y0 > sy)) {
          xs.push(x0 + ((sy - y0) / (y1 - y0)) * (x1 - x0))
        }
      }
      if (xs.length < 2) continue
      xs.sort((a, b) => a - b)
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const xStart = Math.max(this._clip.x0, Math.ceil(xs[i] - 0.5))
        const xEnd = Math.min(this._clip.x1 - 1, Math.floor(xs[i + 1] - 0.5))
        for (let px = xStart; px <= xEnd; px++) {
          const [r, g, b, a] = sample(px + 0.5, sy)
          this._blend(px, py, r, g, b, a)
        }
      }
    }
  }
  drawImage(src, dx, dy) {
    if (!src?.pixels) return
    const ox = Math.round(dx)
    const oy = Math.round(dy)
    for (let y = 0; y < src.height; y++) {
      const ty = oy + y
      if (ty < this._clip.y0 || ty >= this._clip.y1) continue
      for (let x = 0; x < src.width; x++) {
        const tx = ox + x
        if (tx < this._clip.x0 || tx >= this._clip.x1) continue
        const sIdx = (y * src.width + x) * 4
        this._blend(
          tx,
          ty,
          src.pixels[sIdx],
          src.pixels[sIdx + 1],
          src.pixels[sIdx + 2],
          src.pixels[sIdx + 3] / 255,
        )
      }
    }
  }
}

// ---- measurement helpers --------------------------------------------------------------------

function renderRoom(mod, { room = 'studio', theme = 'light', width = 210, height = 272, includeDesk = false, deskTopY } = {}) {
  const ctx = new SoftCanvas2D(width, height)
  mod.paintCallRoomBackdrop(ctx, width, height, room, theme)
  if (includeDesk) {
    mod.paintCallRoomDesk(ctx, width, height, room, theme, deskTopY)
  }
  return ctx
}

function diffBuffers(a, b) {
  assert.equal(a.length, b.length)
  let diffPixels = 0
  let diffBytes = 0
  for (let i = 0; i < a.length; i += 4) {
    const dr = a[i] !== b[i]
    const dg = a[i + 1] !== b[i + 1]
    const db = a[i + 2] !== b[i + 2]
    const da = a[i + 3] !== b[i + 3]
    if (dr) diffBytes++
    if (dg) diffBytes++
    if (db) diffBytes++
    if (da) diffBytes++
    if (dr || dg || db || da) diffPixels++
  }
  return { diffPixels, diffBytes }
}

function regionStats(buf, width, x0, x1, y0, y1) {
  let sumLum = 0
  let sumSq = 0
  let opaque = 0
  let count = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const idx = (y * width + x) * 4
      const lum = 0.2126 * buf[idx] + 0.7152 * buf[idx + 1] + 0.0722 * buf[idx + 2]
      sumLum += lum
      sumSq += lum * lum
      if (buf[idx + 3] === 255) opaque++
      count++
    }
  }
  const mean = count > 0 ? sumLum / count : 0
  const variance = count > 0 ? Math.max(0, sumSq / count - mean * mean) : 0
  return { mean, stdDev: Math.sqrt(variance), opaqueRatio: count > 0 ? opaque / count : 0, count }
}

function regionRgbDelta(a, b, width, y0, y1) {
  let changed = 0
  let distSum = 0
  let total = 0
  for (let y = y0; y < y1; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const dr = b[idx] - a[idx]
      const dg = b[idx + 1] - a[idx + 1]
      const db = b[idx + 2] - a[idx + 2]
      if (dr !== 0 || dg !== 0 || db !== 0 || b[idx + 3] !== a[idx + 3]) changed++
      distSum += Math.hypot(dr, dg, db)
      total++
    }
  }
  return { changed, total, meanDelta: total > 0 ? distSum / total : 0 }
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
}

// ---- reusable verification assertions (run on real code AND mutants) ------------------------

function verifyStaticHygiene(sourceText) {
  const code = stripComments(sourceText)
  assert.ok(!/\bimport\s+[\s\S]*?\bfrom\b/.test(code), 'lib/avatar-call-rooms.ts must be import-free')
  assert.ok(!/\bimport\s*\(/.test(code), 'no dynamic import()')
  assert.ok(!/\brequire\s*\(/.test(code), 'no require()')
  assert.ok(!/\bconsole\s*\./.test(code), 'zero console.* calls')
  assert.ok(!/\breact\b/i.test(code), 'zero React references')
  assert.ok(!/\bMath\.random\b/.test(code), 'zero Math.random()')
  assert.ok(!/\bDate\.now\b/.test(code), 'zero Date.now()')
  assert.ok(!/\bnew\s+Date\b/.test(code), 'zero new Date()')
  assert.ok(!/\bperformance\.now\b/.test(code), 'zero performance.now()')
  assert.ok(!/\brequestAnimationFrame\b/.test(code), 'zero requestAnimationFrame()')
  assert.ok(!/\bset(?:Timeout|Interval)\b/.test(code), 'zero timer scheduling')
}

function verifyFlagGate(mod) {
  assert.equal(mod.AVATAR_CALL_ROOMS_FLAG, 'NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED')
  assert.equal(mod.AVATAR_CALL_ROOMS_ENABLED, false, 'default build flag must be OFF')
  assert.equal(mod.avatarCallRoomsOn({}), false)
  assert.equal(mod.avatarCallRoomsOn(null), false)
  assert.equal(mod.avatarCallRoomsOn(undefined), false)
  for (const bad of [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', ' true', 'true ', 'on']) {
    assert.equal(
      mod.avatarCallRoomsOn({ [mod.AVATAR_CALL_ROOMS_FLAG]: bad }),
      false,
      `spelling ${JSON.stringify(bad)} must stay OFF`,
    )
  }
  assert.equal(mod.avatarCallRoomsOn({ [mod.AVATAR_CALL_ROOMS_FLAG]: 'true' }), true)
}

function verifyNormalizationAndTheme(mod) {
  assert.equal(mod.DEFAULT_CALL_ROOM, 'studio')
  for (const missing of [undefined, null, '', 'STUDIO', 'Library', 'city ', ' plain', '../etc', 'invalid', 'beach', 123, {}]) {
    assert.equal(mod.normalizeCallRoom(missing), 'studio', `unknown/non-exact ${JSON.stringify(missing)} must default to studio`)
  }
  assert.equal(mod.normalizeCallRoom('studio'), 'studio')
  assert.equal(mod.normalizeCallRoom('library'), 'library')
  assert.equal(mod.normalizeCallRoom('city'), 'city')
  assert.equal(mod.normalizeCallRoom('plain'), 'plain')

  const darkDoc = { documentElement: { classList: { contains: (c) => c === 'dark' }, getAttribute: () => null } }
  const darkAttrDoc = { documentElement: { classList: { contains: () => false }, getAttribute: (n) => (n === 'data-theme' ? 'dark' : null) } }
  const lightDoc = { documentElement: { classList: { contains: () => false }, getAttribute: () => 'light' } }
  const hostileDoc = {
    documentElement: {
      classList: { contains() { throw new Error('detached') } },
      getAttribute() { throw new Error('detached') },
    },
  }

  // Explicit darkTheme prop overrides DOM
  assert.equal(mod.resolveCallRoomTheme(true, lightDoc), 'dark')
  assert.equal(mod.resolveCallRoomTheme(false, darkDoc), 'light')
  assert.equal(mod.resolveCallRoomTheme(false, darkAttrDoc), 'light')
  // Omitted darkTheme falls back to DOM
  assert.equal(mod.resolveCallRoomTheme(undefined, darkDoc), 'dark')
  assert.equal(mod.resolveCallRoomTheme(undefined, darkAttrDoc), 'dark')
  assert.equal(mod.resolveCallRoomTheme(undefined, lightDoc), 'light')
  assert.equal(mod.resolveCallRoomTheme(undefined, null), 'light')
  assert.equal(mod.resolveCallRoomTheme(undefined, hostileDoc), 'light')
}

function verifyPalettesAndDeskHex(mod) {
  assert.equal(Object.isFrozen(mod.DESK_GRADIENTS), true)
  assert.equal(mod.DESK_GRADIENTS.studio.light.top, '#d8b48e')
  assert.equal(mod.DESK_GRADIENTS.studio.light.bottom, '#b98e66')
  assert.equal(mod.DESK_GRADIENTS.studio.dark.top, '#5d4638')
  assert.equal(mod.DESK_GRADIENTS.studio.dark.bottom, '#33261f')
  assert.equal(mod.DESK_GRADIENTS.library.light.top, '#b98a5f')
  assert.equal(mod.DESK_GRADIENTS.library.light.bottom, '#8f643f')
  assert.equal(mod.DESK_GRADIENTS.library.dark.top, '#523829')
  assert.equal(mod.DESK_GRADIENTS.library.dark.bottom, '#2a1c15')
  assert.equal(mod.DESK_GRADIENTS.city.light.top, '#e9e4dc')
  assert.equal(mod.DESK_GRADIENTS.city.light.bottom, '#c9c2b7')
  assert.equal(mod.DESK_GRADIENTS.city.dark.top, '#3a3f4e')
  assert.equal(mod.DESK_GRADIENTS.city.dark.bottom, '#20242f')
  assert.equal(mod.DESK_GRADIENTS.plain.light.top, '#DACBB8')
  assert.equal(mod.DESK_GRADIENTS.plain.dark.top, '#3A3532')
}

function verifyCoverTransformNoStretch(mod) {
  const sizes = [
    [420, 545],
    [320, 480],
    [640, 545],
    [1280, 720],
    [1920, 1080],
    [2560, 720],
  ]
  for (const [w, h] of sizes) {
    const tx = mod.computeRoomCoverTransform(w, h)
    assert.ok(tx.scaleX > 0 && tx.scaleY > 0, `positive scale for ${w}x${h}`)
    assert.equal(tx.scaleX, tx.scaleY, `ZERO STRETCH: scaleX (${tx.scaleX}) must equal scaleY (${tx.scaleY}) for ${w}x${h}`)
    assert.ok(
      tx.visibleMinX >= mod.CALL_ROOM_MIN_X - 0.5 && tx.visibleMaxX <= mod.CALL_ROOM_MAX_X + 0.5,
      `${w}x${h} horizontal coverage [${tx.visibleMinX.toFixed(1)}, ${tx.visibleMaxX.toFixed(1)}] must stay inside wide room [${mod.CALL_ROOM_MIN_X}, ${mod.CALL_ROOM_MAX_X}]`,
    )
    assert.ok(
      tx.visibleMinY >= -0.5 && tx.visibleMaxY <= mod.CALL_ROOM_BASE_HEIGHT + 0.5,
      `${w}x${h} vertical coverage [${tx.visibleMinY.toFixed(1)}, ${tx.visibleMaxY.toFixed(1)}] must stay inside [0, ${mod.CALL_ROOM_BASE_HEIGHT}]`,
    )
    assert.ok(tx.blurPx > 0, `blurPx must be positive for ${w}x${h}`)
  }
  // Exact 420x545 panels.py 1:1 check
  const portrait = mod.computeRoomCoverTransform(420, 545)
  assert.equal(portrait.scaleX, 1)
  assert.equal(portrait.visibleMinX, 0)
  assert.equal(portrait.visibleMaxX, 420)
  // Expanded 1280x720 preserves full 545 vertical room height and opens side wings
  const wide = mod.computeRoomCoverTransform(1280, 720)
  assert.ok(Math.abs(wide.visibleMinY) < 0.01 && Math.abs(wide.visibleMaxY - 545) < 0.01, '1280x720 must preserve full vertical room')
  assert.ok(wide.visibleMinX < 0 && wide.visibleMaxX > 420, '1280x720 must open wide side wings without stretching')
}

function verifyRestStabilityAndCache(mod, width = 160, height = 208) {
  const report = {}
  const buffers = {}

  for (const room of mod.CALL_ROOM_IDS) {
    for (const theme of ['light', 'dark']) {
      const key = `${room}:${theme}`
      const base = renderRoom(mod, { room, theme, width, height, includeDesk: false })
      const baseFull = renderRoom(mod, { room, theme, width, height, includeDesk: true })
      const stats = regionStats(base.pixels, width, 0, width, 0, height)
      assert.equal(stats.opaqueRatio, 1, `${key} backdrop must be 100% opaque`)
      if (room !== 'plain') {
        assert.ok(base.filtersSeen.some((f) => f.startsWith('blur(')), `${key} must apply soft Gaussian blur`)
      }

      // 6 consecutive rest frames -> exact 0 pixel diff
      for (let f = 2; f <= 6; f++) {
        const nextBg = renderRoom(mod, { room, theme, width, height, includeDesk: false })
        const nextFull = renderRoom(mod, { room, theme, width, height, includeDesk: true })
        assert.equal(diffBuffers(base.pixels, nextBg.pixels).diffPixels, 0, `${key} backdrop frame ${f} must have 0 diff`)
        assert.equal(diffBuffers(baseFull.pixels, nextFull.pixels).diffPixels, 0, `${key} full frame ${f} must have 0 diff`)
      }

      // Day vs Night luminance check
      if (theme === 'light') {
        assert.ok(stats.mean > 140, `${key} day room must read bright (mean=${stats.mean.toFixed(1)})`)
      } else {
        assert.ok(stats.mean < 72, `${key} evening room must read dark (mean=${stats.mean.toFixed(1)})`)
        assert.ok(stats.mean > 14, `${key} evening room must not crush to pure black (mean=${stats.mean.toFixed(1)})`)
      }

      // Offscreen cache blit-once proof
      const cache = new mod.CallRoomBackdropCache({
        maxEntries: 2,
        createCanvas: (w, h) => new SoftCanvas2D(w, h),
      })
      for (let f = 0; f < 5; f++) {
        const dst = new SoftCanvas2D(width, height)
        cache.draw(dst, room, theme, width, height)
        assert.equal(diffBuffers(base.pixels, dst.pixels).diffPixels, 0, `${key} cached blit must equal direct render`)
      }
      const cStats = cache.getStats()
      assert.equal(cStats.renders, 1, `${key} cache must render exactly once (got ${cStats.renders})`)
      assert.equal(cStats.blits, 5, `${key} cache must blit 5 times (got ${cStats.blits})`)

      buffers[key] = base.pixels
      report[key] = { meanLum: Number(stats.mean.toFixed(1)), restDiffPx: 0 }
    }
  }

  // Every pair of rooms in the same theme must be visually distinct
  for (const theme of ['light', 'dark']) {
    for (let i = 0; i < mod.CALL_ROOM_IDS.length; i++) {
      for (let j = i + 1; j < mod.CALL_ROOM_IDS.length; j++) {
        const a = mod.CALL_ROOM_IDS[i]
        const b = mod.CALL_ROOM_IDS[j]
        const delta = regionRgbDelta(buffers[`${a}:${theme}`], buffers[`${b}:${theme}`], width, 0, height)
        assert.ok(
          delta.meanDelta >= 8,
          `${a} vs ${b} (${theme}) must be visually distinct rooms (meanDelta=${delta.meanDelta.toFixed(2)})`,
        )
      }
    }
  }

  // Quiet behind the head in default 'studio' room: center head zone calmer than side detail wings
  const studioDay = buffers['studio:light']
  const centerHead = regionStats(
    studioDay,
    width,
    Math.round(width * 0.32),
    Math.round(width * 0.68),
    Math.round(height * 0.14),
    Math.round(height * 0.52),
  )
  const leftSide = regionStats(
    studioDay,
    width,
    0,
    Math.round(width * 0.28),
    Math.round(height * 0.14),
    Math.round(height * 0.68),
  )
  assert.ok(
    centerHead.stdDev < leftSide.stdDev,
    `studio head zone (stdDev=${centerHead.stdDev.toFixed(2)}) must be quieter than side shelf detail (stdDev=${leftSide.stdDev.toFixed(2)})`,
  )

  // Expanded 16:9 canvas renders 100% opaque with zero blank margins and smooth sunbeam fade (no vertical seam at x=420)
  const wideCtx = renderRoom(mod, { room: 'studio', theme: 'light', width: 320, height: 180, includeDesk: false })
  assert.equal(regionStats(wideCtx.pixels, 320, 0, 320, 0, 180).opaqueRatio, 1, '16:9 expanded render must be 100% opaque')
  let maxSunStep = 0
  const sunY0 = Math.round(180 * 0.62)
  const sunY1 = Math.round(180 * 0.72)
  const sunX0 = Math.round(320 * 0.58)
  const sunX1 = Math.round(320 * 0.82)
  for (let y = sunY0; y < sunY1; y++) {
    for (let x = sunX0; x < sunX1; x++) {
      const i0 = (y * 320 + x) * 4
      const i1 = (y * 320 + x + 1) * 4
      const l0 = 0.2126 * wideCtx.pixels[i0] + 0.7152 * wideCtx.pixels[i0 + 1] + 0.0722 * wideCtx.pixels[i0 + 2]
      const l1 = 0.2126 * wideCtx.pixels[i1] + 0.7152 * wideCtx.pixels[i1 + 1] + 0.0722 * wideCtx.pixels[i1 + 2]
      const step = Math.abs(l1 - l0)
      if (step > maxSunStep) maxSunStep = step
    }
  }
  assert.ok(
    maxSunStep <= 4.0,
    `expanded Studio day sunlight must fade smoothly with zero vertical edge (maxHorizStep=${maxSunStep.toFixed(2)} > 4.0)`,
  )
  report.expandedStudioMaxSunStep = Number(maxSunStep.toFixed(2))

  return report
}

function verifyDeskAndContrast(mod, width = 168, height = 218) {
  const deskTopY = Math.round(height * mod.CALL_ROOM_DEFAULT_DESK_TOP_RATIO)
  const contrastReport = {}
  const deskBuffers = {}

  for (const room of mod.CALL_ROOM_IDS) {
    for (const theme of ['light', 'dark']) {
      const key = `${room}:${theme}`
      const bgOnly = renderRoom(mod, { room, theme, width, height, includeDesk: false })
      const withDesk = renderRoom(mod, { room, theme, width, height, includeDesk: true, deskTopY })

      // Desk must NEVER bleed above deskTopY
      const above = regionRgbDelta(bgOnly.pixels, withDesk.pixels, width, 0, deskTopY)
      assert.equal(above.changed, 0, `${key} desk bled ${above.changed} px above deskTopY=${deskTopY}`)

      // Desk region must be 100% opaque and distinct from room backdrop
      const deskStat = regionStats(withDesk.pixels, width, 0, width, deskTopY, height)
      assert.equal(deskStat.opaqueRatio, 1, `${key} desk must be 100% opaque`)
      const deskDelta = regionRgbDelta(bgOnly.pixels, withDesk.pixels, width, deskTopY, height)
      assert.ok(deskDelta.changed > deskDelta.total * 0.9, `${key} desk must cover foreground cleanly`)

      // WCAG >= 4.5:1 checks on real rendered pixels:
      // 1) Top bar pill text composited over real rendered top-bar region (y in [4..24])
      const tokens = mod.CALL_ROOM_UI_TOKENS[theme]
      const fgRgb = mod.parseCssColor(tokens.fg)
      const pillRgba = mod.parseCssColor(tokens.pillBg)
      const talkBgRgb = mod.parseCssColor(tokens.talkBg)
      const talkFgRgb = mod.parseCssColor(tokens.talkFg)

      let minTopBarContrast = Infinity
      const barY0 = Math.max(2, Math.round(height * 0.02))
      const barY1 = Math.min(height - 1, Math.round(height * 0.1))
      for (let y = barY0; y < barY1; y += 2) {
        for (let x = 4; x < width - 4; x += 4) {
          const idx = (y * width + x) * 4
          const blended = mod.blendOverOpaque(pillRgba, {
            r: withDesk.pixels[idx],
            g: withDesk.pixels[idx + 1],
            b: withDesk.pixels[idx + 2],
            a: 1,
          })
          const cr = mod.contrastRatio(fgRgb, blended)
          if (cr < minTopBarContrast) minTopBarContrast = cr
        }
      }
      assert.ok(
        minTopBarContrast >= 4.5,
        `${key} top bar pill text contrast must be >= 4.5:1 (got ${minTopBarContrast.toFixed(2)}:1)`,
      )

      // 2) Talk button label contrast >= 4.5:1
      const talkContrast = mod.contrastRatio(talkFgRgb, talkBgRgb)
      assert.ok(talkContrast >= 4.5, `${key} talk button contrast must be >= 4.5:1 (got ${talkContrast.toFixed(2)}:1)`)

      // 3) Mean direct stage text contrast over upper room wall >= 4.5:1
      let rSum = 0
      let gSum = 0
      let bSum = 0
      let cnt = 0
      for (let y = Math.round(height * 0.05); y < Math.round(height * 0.35); y += 2) {
        for (let x = Math.round(width * 0.2); x < Math.round(width * 0.8); x += 4) {
          const idx = (y * width + x) * 4
          rSum += bgOnly.pixels[idx]
          gSum += bgOnly.pixels[idx + 1]
          bSum += bgOnly.pixels[idx + 2]
          cnt++
        }
      }
      const meanBgContrast = mod.contrastRatio(fgRgb, {
        r: Math.round(rSum / cnt),
        g: Math.round(gSum / cnt),
        b: Math.round(bSum / cnt),
      })
      assert.ok(
        meanBgContrast >= 4.5,
        `${key} stage text vs backdrop contrast must be >= 4.5:1 (got ${meanBgContrast.toFixed(2)}:1)`,
      )

      deskBuffers[key] = withDesk.pixels
      contrastReport[key] = {
        minTopBar: Number(minTopBarContrast.toFixed(2)),
        talkBtn: Number(talkContrast.toFixed(2)),
        stageText: Number(meanBgContrast.toFixed(2)),
      }
    }
  }

  // Room-matched desks differ between studio, library, and city
  for (const theme of ['light', 'dark']) {
    const sl = regionRgbDelta(deskBuffers[`studio:${theme}`], deskBuffers[`library:${theme}`], width, deskTopY, height)
    const sc = regionRgbDelta(deskBuffers[`studio:${theme}`], deskBuffers[`city:${theme}`], width, deskTopY, height)
    assert.ok(sl.meanDelta >= 8, `studio vs library desk (${theme}) must differ (got ${sl.meanDelta.toFixed(1)})`)
    assert.ok(sc.meanDelta >= 12, `studio vs city desk (${theme}) must differ (got ${sc.meanDelta.toFixed(1)})`)
  }

  return contrastReport
}

const STOCK_MANIFESTS = ['maya', 'felix', 'bob'].map((name) => ({
  name,
  manifest: JSON.parse(fs.readFileSync(path.join(ROOT, `public/companions/${name}/motion/manifest.json`), 'utf8')),
}))

function verifySheetOpenFraming(mod) {
  const sizes = [
    [320, 480],
    [420, 545],
    [640, 545],
    [1280, 720],
  ]
  const summary = {}
  for (const { name, manifest } of STOCK_MANIFESTS) {
    const hasLayeredFace = Boolean(manifest.face && typeof manifest.face === 'object' && 'heads' in manifest.face)
    for (const [w, h] of sizes) {
      const closed = mod.computeCallRoomBustPlan(manifest, w, h, { hasLayeredFace, sheetOpen: false })
      const open = mod.computeCallRoomBustPlan(manifest, w, h, { hasLayeredFace, sheetOpen: true })

      assert.equal(closed.deskTopY, Math.round(h * mod.CALL_ROOM_DEFAULT_DESK_TOP_RATIO), `${name} ${w}x${h} closed deskTopY`)
      assert.equal(open.deskTopY, Math.round(h * mod.CALL_ROOM_SHEET_DESK_TOP_RATIO), `${name} ${w}x${h} open deskTopY`)
      assert.ok(open.deskTopY < closed.deskTopY - h * 0.15, `${name} ${w}x${h} sheetOpen must raise desk line`)
      assert.equal(closed.bustScaleFactor, 1)
      assert.equal(open.bustScaleFactor, 0.72)
      assert.ok(
        Math.abs(open.k / closed.k - 0.72) < 1e-6,
        `${name} ${w}x${h} sheetOpen bust scale ratio must be 0.72 (got ${(open.k / closed.k).toFixed(4)})`,
      )
      assert.ok(open.headTopY >= 0, `${name} ${w}x${h} head top must stay inside frame (got ${open.headTopY})`)
      assert.ok(
        open.faceBottomApproxY < open.deskTopY,
        `${name} ${w}x${h} face+chin (${open.faceBottomApproxY.toFixed(1)}) must stay strictly above raised desk/sheet (${open.deskTopY})`,
      )
      assert.ok(
        open.figureBottomY > open.deskTopY,
        `${name} ${w}x${h} lower bust (${open.figureBottomY.toFixed(1)}) must tuck behind raised desk (${open.deskTopY})`,
      )
      assert.ok(
        closed.figureBottomY > closed.deskTopY,
        `${name} ${w}x${h} closed lower bust must tuck behind default desk`,
      )
      // CHIEF-UX Bob desk-line polish: Bob's lower tail feathers start at sy=528 (breathe_01) / sy=533 (neutral).
      // Ensure source y aligned with deskTopY stays <= 524 on BOTH sheetOpen=false and sheetOpen=true across all sizes.
      if (name === 'bob') {
        const closedSrcYAtDesk = (closed.deskTopY - closed.oy) / closed.k
        const openSrcYAtDesk = (open.deskTopY - open.oy) / open.k
        assert.ok(
          closedSrcYAtDesk <= 524,
          `Bob ${w}x${h} closed srcYAtDesk (${closedSrcYAtDesk.toFixed(1)}) must stay <= 524 to hide tail tip (starts sy=528)`,
        )
        assert.ok(
          openSrcYAtDesk <= 524,
          `Bob ${w}x${h} sheetOpen srcYAtDesk (${openSrcYAtDesk.toFixed(1)}) must stay <= 524 to hide tail tip (starts sy=528)`,
        )
      }
      if (w === 420 && h === 545) {
        summary[name] = {
          closedDeskY: closed.deskTopY,
          openDeskY: open.deskTopY,
          openFaceBottomY: Math.round(open.faceBottomApproxY),
          scaleRatio: Number((open.k / closed.k).toFixed(2)),
          closedSrcYAtDesk: Number(((closed.deskTopY - closed.oy) / closed.k).toFixed(1)),
          openSrcYAtDesk: Number(((open.deskTopY - open.oy) / open.k).toFixed(1)),
        }
      }
    }
  }
  return summary
}

// ---- Run Main Checks ------------------------------------------------------------------------

const roomsMod = loadBareRooms(ROOMS_SOURCE, {})
const metrics = {}

await check('1. Static purity & zero-leak hygiene on lib/avatar-call-rooms.ts & strip script', () => {
  verifyStaticHygiene(ROOMS_SOURCE)
  const stripCode = stripComments(read(STRIP_REL))
  assert.ok(!/\bconsole\s*\./.test(stripCode), 'strip script must have zero console.*')
  assert.ok(!/^\s*import\s+/m.test(stripCode), 'strip script must be import-free')
  const playerDiff = execFileSync('git', ['-C', ROOT, 'diff', '2af79b1d', '--', PLAYER_REL], { encoding: 'utf8' })
  const addedLines = playerDiff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
  assert.ok(!/\bconsole\s*\./.test(addedLines), 'companion-player diff must have zero console.*')
})

await check('2. Default-OFF flag gate (NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED, exact "true" only)', () => {
  verifyFlagGate(roomsMod)
})

await check('3. Room normalization (default "studio") and darkTheme prop override / DOM fallback', () => {
  verifyNormalizationAndTheme(roomsMod)
})

await check('4. Exact panels.py DESK_GRADIENTS and room palette immutability', () => {
  verifyPalettesAndDeskHex(roomsMod)
})

await check('5. Aspect-preserving cover framing (ZERO stretch across portrait, desktop, 16:9 expanded, ultra-wide)', () => {
  verifyCoverTransformNoStretch(roomsMod)
})

await check('6. All 8 room x theme RGBA proofs: 0 rest diff, offscreen cache blit-once, distinct rooms, day/night luminance, quiet head zone', () => {
  metrics.rooms = verifyRestStabilityAndCache(roomsMod)
})

await check('7. Room-matched desk coverage, 0px upper bleed, and >= 4.5:1 WCAG contrast on all 8 variants', () => {
  metrics.contrast = verifyDeskAndContrast(roomsMod)
})

await check('8. sheetOpen seated-bust framing (desk=300/545, scale=0.72, face+chin above sheet) across real Maya/Felix/Bob manifests', () => {
  metrics.sheetOpen = verifySheetOpenFraming(roomsMod)
})

await check('9. CompanionPlayer OWNER-G prop contract, default-OFF 2af79b1d parity, CF-S8 strip, and 0 G-owned files touched', () => {
  const playerSrc = read(PLAYER_REL)
  assert.ok(playerSrc.includes('backgroundRoom?: CallRoomId'), 'must expose backgroundRoom prop')
  assert.ok(playerSrc.includes('darkTheme?: boolean'), 'must expose darkTheme prop')
  assert.ok(playerSrc.includes('sheetOpen?: boolean'), 'must expose sheetOpen prop')
  assert.ok(playerSrc.includes('rootRef.current.dataset.avatarRoom = activeRoom'), 'must tag data-avatar-room when ON')
  assert.ok(playerSrc.includes('rootRef.current.dataset.avatarRoomTheme = roomTheme'), 'must tag data-avatar-room-theme when ON')
  assert.ok(playerSrc.includes('AVATAR_CALL_ROOMS_ENABLED'), 'must gate room rendering on AVATAR_CALL_ROOMS_ENABLED')

  // Compiles cleanly with flag OFF and with flag ON
  const offHost = makeHost({})
  const onHost = makeHost({ NEXT_PUBLIC_STUDIO_AVATAR_CALL_ROOMS_ENABLED: 'true' })
  assert.equal(typeof offHost.load(PLAYER_REL).CompanionPlayer, 'function')
  assert.equal(typeof onHost.load(PLAYER_REL).CompanionPlayer, 'function')
  assert.equal(offHost.load(ROOMS_REL).AVATAR_CALL_ROOMS_ENABLED, false)
  assert.equal(onHost.load(ROOMS_REL).AVATAR_CALL_ROOMS_ENABLED, true)

  // Exact byte-for-byte strip (peeling stacked COMP-1 peers when present) for companion-player.tsx and .env.example
  const base2af = execFileSync('git', ['-C', ROOT, 'show', `2af79b1d:${PLAYER_REL}`], { encoding: 'utf8' })
  const playerStrippedRooms = stripAvatarCallRoomsOnly(PLAYER_REL, playerSrc)
  assert.ok(!playerStrippedRooms.includes('AVATAR-CALL-ROOMS'), 'stripAvatarCallRoomsOnly must remove all AVATAR-CALL-ROOMS markers')
  assert.ok(!playerStrippedRooms.includes('AVATAR_CALL_ROOMS_ENABLED'), 'stripAvatarCallRoomsOnly must remove all AVATAR_CALL_ROOMS_ENABLED references')
  assert.equal(
    stripAvatarCallRoomsOnly(PLAYER_REL, playerStrippedRooms),
    playerStrippedRooms,
    'companion-player stripAvatarCallRoomsOnly must be idempotent',
  )
  assert.equal(stripAvatarCallRoomsOnly(PLAYER_REL, base2af), base2af, 'companion-player strip must be identity on 2af79b1d')

  const envBase = execFileSync('git', ['-C', ROOT, 'show', '84e142dd:.env.example'], { encoding: 'utf8' })
  const peelLaterEnvBlocks = (text) => {
    const at = LATER_ENV_BLOCKS.indexOf(AVATAR_CALL_ROOMS_ENV_BLOCK)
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
  const envWithoutPeers = stripAvatarThinkingGaze('.env.example', peelLaterEnvBlocks(read('.env.example')))
  assert.equal(
    stripAvatarCallRoomsOnly('.env.example', envWithoutPeers),
    envBase,
    'stripAvatarCallRoomsOnly must restore .env.example byte-for-byte to 84e142dd (after peeling stacked peers)',
  )
  assert.equal(stripAvatarCallRoomsOnly('.env.example', envBase), envBase, '.env.example strip must be idempotent')

  // Exact CF-S8 stripLaterChanges restoration back to 84e142dd, 2af79b1d and d417a867
  for (const rel of [PLAYER_REL, '.env.example']) {
    const head = read(rel)
    for (const ref of ['84e142dd', '2af79b1d', 'd417a867']) {
      const base = execFileSync('git', ['-C', ROOT, 'show', `${ref}:${rel}`], { encoding: 'utf8' })
      assert.equal(stripLaterChanges(rel, head), stripLaterChanges(rel, base), `stripLaterChanges mismatch vs ${ref} on ${rel}`)
    }
  }

  // Exclusive OWNER-F file scope: every CC-1 file registered in LATER_CHANGE_FILES, zero G-owned files in scope or touched by strip
  for (const rel of AVATAR_CALL_ROOMS_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `CC-1 scope file missing from LATER_CHANGE_FILES: ${rel}`)
  }
  const forbiddenGFiles = [
    'components/builder/voice-call/voice-call-stage.tsx',
    'components/builder/voice-call/voice-call.css',
    'lib/studio-voice-call-controller.ts',
    'hooks/use-studio-voice-call.ts',
    'app/builder/page.tsx',
    'components/builder/voice-call/question-card.tsx',
  ]
  for (const gFile of forbiddenGFiles) {
    assert.ok(!AVATAR_CALL_ROOMS_SCOPE_FILES.has(gFile), `OWNER-F must NEVER include G-owned file ${gFile}`)
    assert.equal(stripAvatarCallRoomsOnly(gFile, 'unchanged'), 'unchanged', `strip must ignore G-owned file ${gFile}`)
  }
})

// ---- 14 Targeted Mutants --------------------------------------------------------------------

await mutant('M1: flag gate accepts loose "TRUE" spelling', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    "return target?.[AVATAR_CALL_ROOMS_FLAG] === 'true'",
    "return target?.[AVATAR_CALL_ROOMS_FLAG]?.toLowerCase() === 'true'",
  )
  verifyFlagGate(loadBareRooms(mut, {}))
})

await mutant('M2: normalizeCallRoom defaults to "plain" instead of "studio"', () => {
  const mut = swapOnce(ROOMS_SOURCE, "export const DEFAULT_CALL_ROOM: CallRoomId = 'studio'", "export const DEFAULT_CALL_ROOM: CallRoomId = 'plain'")
  verifyNormalizationAndTheme(loadBareRooms(mut, {}))
})

await mutant('M3: resolveCallRoomTheme ignores explicit darkTheme prop override', () => {
  const mut = swapOnce(ROOMS_SOURCE, "if (typeof darkTheme === 'boolean') return darkTheme ? 'dark' : 'light'", 'if (false && darkTheme) return "dark"')
  verifyNormalizationAndTheme(loadBareRooms(mut, {}))
})

await mutant('M4: room cover stretches X independently of Y (breaks zero stretch)', () => {
  const mut = swapOnce(ROOMS_SOURCE, '    scaleX: scale,\n    scaleY: scale,', '    scaleX: w / CALL_ROOM_CORE_WIDTH,\n    scaleY: scale,')
  verifyCoverTransformNoStretch(loadBareRooms(mut, {}))
})

await mutant('M5: room cover ignores width on ultra-wide canvas (leaves blank side bars)', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    'const scale = Math.max(h / CALL_ROOM_BASE_HEIGHT, w / CALL_ROOM_WIDE_WIDTH)',
    'const scale = h / CALL_ROOM_BASE_HEIGHT',
  )
  verifyCoverTransformNoStretch(loadBareRooms(mut, {}))
})

await mutant('M6: room backdrop introduces 1px frame-to-frame shimmer (breaks 0 rest diff)', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    '    ctx.fillStyle = scrimGrad\n    ctx.fillRect(0, 0, w, scrimH)',
    '    ctx.fillStyle = scrimGrad\n    ctx.fillRect(0, 0, w, scrimH)\n    const t = (globalThis.__roomTick = ((globalThis.__roomTick || 0) + 19) % 255)\n    ctx.fillStyle = `rgb(${t},${t},${t})`\n    ctx.fillRect(0, 0, 1, 1)',
  )
  verifyRestStabilityAndCache(loadBareRooms(mut, {}), 100, 130)
})

await mutant('M7: CallRoomBackdropCache re-renders every frame instead of blitting cache', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    '    const hit = this.entries.get(key)\n    if (hit) {',
    '    const hit = undefined\n    if (hit) {',
  )
  verifyRestStabilityAndCache(loadBareRooms(mut, {}), 100, 130)
})

await mutant('M8: studio evening room falls back to day palette', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    "const [w1, w2] = night ? ['#2b2f3d', '#1d202b'] : ['#f6ecdd', '#ead9c3']",
    "const [w1, w2] = ['#f6ecdd', '#ead9c3']",
  )
  verifyRestStabilityAndCache(loadBareRooms(mut, {}), 100, 130)
})

await mutant('M9: library room draws studio room instead (loses room distinction)', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    "      if (activeRoom === 'studio') drawStudioRoom(ctx, night)\n      else if (activeRoom === 'library') drawLibraryRoom(ctx, night)",
    "      if (activeRoom === 'studio') drawStudioRoom(ctx, night)\n      else if (activeRoom === 'library') drawStudioRoom(ctx, night)",
  )
  verifyRestStabilityAndCache(loadBareRooms(mut, {}), 100, 130)
})

await mutant('M10: DESK_GRADIENTS breaks studio day top hex (#d8b48e)', () => {
  const mut = swapOnce(ROOMS_SOURCE, "top: '#d8b48e',", "top: '#cccccc',")
  verifyPalettesAndDeskHex(loadBareRooms(mut, {}))
})

await mutant('M11: room desk bleeds 8px above deskTopY into room/companion', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    '    ctx.fillStyle = deskGrad\n    ctx.fillRect(0, topY, w, deskHeight)',
    '    ctx.fillStyle = deskGrad\n    ctx.fillRect(0, Math.max(0, topY - 8), w, deskHeight + 8)',
  )
  verifyDeskAndContrast(loadBareRooms(mut, {}), 100, 130)
})

await mutant('M12: sheetOpen fails to lift desk line (keeps 404/545)', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    'export const CALL_ROOM_SHEET_DESK_TOP_RATIO = 300 / 545',
    'export const CALL_ROOM_SHEET_DESK_TOP_RATIO = 404 / 545',
  )
  verifySheetOpenFraming(loadBareRooms(mut, {}))
})

await mutant('M13: sheetOpen fails to scale bust down (keeps 1.0x)', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    'export const CALL_ROOM_SHEET_BUST_SCALE = 0.72',
    'export const CALL_ROOM_SHEET_BUST_SCALE = 1.0',
  )
  verifySheetOpenFraming(loadBareRooms(mut, {}))
})

await mutant('M14: static purity catches console.log / Math.random leak', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    '  if (env === null) return false',
    '  console.log(Math.random()); if (env === null) return false',
  )
  verifyStaticHygiene(mut)
})

await mutant('M15: expanded Studio day restores hard vertical sunbeam edge at x=420', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    '    drawSoftSunPool(334, 412, 168, 136, 0.22)\n    drawSoftSunPool(532, 410, 152, 128, 0.14)',
    "    ctx.save(); ctx.globalAlpha = 0.22; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(300, 320); ctx.lineTo(180, 545); ctx.lineTo(420, 545); ctx.lineTo(420, 320); ctx.closePath(); ctx.fill(); ctx.restore()",
  )
  verifyRestStabilityAndCache(loadBareRooms(mut, {}), 100, 130)
})

await mutant('M16: full-body visible fraction 0.74 re-exposes Bob tail sliver above desk line', () => {
  const mut = swapOnce(
    ROOMS_SOURCE,
    'export const CALL_ROOM_FULLBODY_VISIBLE_FRACTION = 0.68',
    'export const CALL_ROOM_FULLBODY_VISIBLE_FRACTION = 0.74',
  )
  verifySheetOpenFraming(loadBareRooms(mut, {}))
})

// ---- Summary --------------------------------------------------------------------------------

console.log('\n--- CC-1 Call Rooms Quantitative Metrics ---')
console.log(JSON.stringify(metrics, null, 2))
console.log(
  `\nSUMMARY: ${checksPassed} checks passed, ${checksFailed.length} failed; ${mutantsCaught} mutants caught, ${mutantsMissed.length} missed.`,
)

if (checksFailed.length > 0 || mutantsMissed.length > 0) {
  process.exitCode = 1
}
