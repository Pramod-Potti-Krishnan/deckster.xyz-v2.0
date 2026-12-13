// OWNER-F Builder 3 (CA2-228; F-N4): Steady Clay Setting — Seated Behind Desk/Table.
// Quantitative RGBA pixel-diff, geometry, luminance, contrast, hygiene, and mutant proof
// for lib/avatar-clay-setting.ts.
//
//   node scripts/test-studio-avatar-fn4.mjs
//
// Plain Node only: transpiles and loads the REAL lib/avatar-clay-setting.ts inside a bare vm
// (proving it is pure and import-free) and renders real 320x240 RGBA pixel buffers (307,200 bytes)
// through a deterministic software Canvas 2D rasterizer.

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const LIB_REL = 'lib/avatar-clay-setting.ts'
const LIB_PATH = path.join(ROOT, LIB_REL)
const RAW_SOURCE = fs.readFileSync(LIB_PATH, 'utf8')

// ---- test & mutant runner -------------------------------------------------------------------

let checksPassed = 0
const checksFailed = []

function check(label, fn) {
  try {
    fn()
    checksPassed++
    console.log(`PASS ${label}`)
  } catch (error) {
    checksFailed.push(label)
    console.error(`FAIL ${label}: ${error?.stack?.split('\n').slice(0, 5).join(' | ') ?? error}`)
  }
}

class SwapError extends Error {}

function swapOnce(source, target, replacement) {
  const parts = source.split(target)
  if (parts.length !== 2) {
    throw new SwapError(
      `expected exactly 1 occurrence of ${JSON.stringify(target.slice(0, 80))}, found ${parts.length - 1}`,
    )
  }
  return parts[0] + replacement + parts[1]
}

let mutantsCaught = 0
const mutantsMissed = []

function mutant(label, run) {
  try {
    run()
    mutantsMissed.push(label)
    console.error(`MISSED mutant ${label}`)
  } catch (error) {
    if (error instanceof SwapError || error?.code !== 'ERR_ASSERTION') {
      mutantsMissed.push(label)
      console.error(
        `MISSED mutant ${label}: did not fail an assertion (${String(error?.message ?? error).slice(0, 160)})`,
      )
    } else {
      mutantsCaught++
      console.log(
        `CAUGHT mutant ${label}  [${String(error.message).replace(/\s+/g, ' ').slice(0, 110)}]`,
      )
    }
  }
}

// ---- transpile & bare-vm loader -------------------------------------------------------------

const transpileCache = new Map()

function loadClaySetting(sourceText = RAW_SOURCE, env = {}) {
  let code = transpileCache.get(sourceText)
  if (!code) {
    const out = ts.transpileModule(sourceText, {
      fileName: LIB_REL,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        strict: true,
        esModuleInterop: true,
      },
      reportDiagnostics: true,
    })
    if (out.diagnostics?.length) {
      const msg = out.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('; ')
      throw new Error(`TypeScript transpile diagnostics: ${msg}`)
    }
    code = out.outputText
    transpileCache.set(sourceText, code)
  }
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require(spec) {
      throw new Error(`Unexpected import "${spec}" in pure import-free ${LIB_REL}`)
    },
    process: { env: { ...env } },
  }
  vm.runInNewContext(code, sandbox, { filename: LIB_REL })
  return mod.exports
}

// ---- deterministic software Canvas 2D RGBA pixel rasterizer ---------------------------------

function parseColor(input) {
  if (typeof input !== 'string') return [0, 0, 0, 0]
  const s = input.trim()
  if (s.startsWith('#')) {
    const hex = s.slice(1)
    if (hex.length === 3) {
      return [
        parseInt(hex[0] + hex[0], 16),
        parseInt(hex[1] + hex[1], 16),
        parseInt(hex[2] + hex[2], 16),
        1,
      ]
    }
    if (hex.length === 6) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        1,
      ]
    }
    if (hex.length === 8) {
      return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
        parseInt(hex.slice(6, 8), 16) / 255,
      ]
    }
  }
  const rgba = /^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i.exec(s)
  if (rgba) {
    return [
      Math.max(0, Math.min(255, Number(rgba[1]))),
      Math.max(0, Math.min(255, Number(rgba[2]))),
      Math.max(0, Math.min(255, Number(rgba[3]))),
      rgba[4] === undefined ? 1 : Math.max(0, Math.min(1, Number(rgba[4]))),
    ]
  }
  throw new Error(`Unsupported color syntax in software rasterizer: ${input}`)
}

function sampleStops(stops, t) {
  if (stops.length === 0) return [0, 0, 0, 0]
  const clamped = Math.max(0, Math.min(1, t))
  if (clamped <= stops[0].offset) return stops[0].rgba
  const last = stops[stops.length - 1]
  if (clamped >= last.offset) return last.rgba
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i]
    const b = stops[i + 1]
    if (clamped >= a.offset && clamped <= b.offset) {
      const span = b.offset - a.offset
      const f = span > 0 ? (clamped - a.offset) / span : 0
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

class SoftwareLinearGradient {
  constructor(x0, y0, x1, y1) {
    this.x0 = x0
    this.y0 = y0
    this.x1 = x1
    this.y1 = y1
    this.stops = []
  }
  addColorStop(offset, color) {
    this.stops.push({ offset, rgba: parseColor(color) })
    this.stops.sort((a, b) => a.offset - b.offset)
  }
  sample(x, y) {
    const dx = this.x1 - this.x0
    const dy = this.y1 - this.y0
    const lenSq = dx * dx + dy * dy
    const t = lenSq > 0 ? ((x - this.x0) * dx + (y - this.y0) * dy) / lenSq : 0
    return sampleStops(this.stops, t)
  }
}

class SoftwareRadialGradient {
  constructor(x0, y0, r0, x1, y1, r1) {
    this.x0 = x0
    this.y0 = y0
    this.r0 = r0
    this.x1 = x1
    this.y1 = y1
    this.r1 = r1
    this.stops = []
  }
  addColorStop(offset, color) {
    this.stops.push({ offset, rgba: parseColor(color) })
    this.stops.sort((a, b) => a.offset - b.offset)
  }
  sample(x, y) {
    const dist = Math.hypot(x - this.x1, y - this.y1)
    const span = this.r1 - this.r0
    const t = span !== 0 ? (dist - this.r0) / span : dist >= this.r1 ? 1 : 0
    return sampleStops(this.stops, t)
  }
}

class SoftwareCanvas2D {
  constructor(width, height) {
    this.width = width
    this.height = height
    this.pixels = new Uint8ClampedArray(width * height * 4)
    this.fillStyle = '#000000'
    this.strokeStyle = '#000000'
    this.lineWidth = 1
    this.globalAlpha = 1
    this._stack = []
    this._subpaths = []
    this._current = null
  }

  save() {
    this._stack.push({
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      lineWidth: this.lineWidth,
      globalAlpha: this.globalAlpha,
    })
  }

  restore() {
    const prev = this._stack.pop()
    if (!prev) return
    this.fillStyle = prev.fillStyle
    this.strokeStyle = prev.strokeStyle
    this.lineWidth = prev.lineWidth
    this.globalAlpha = prev.globalAlpha
  }

  createLinearGradient(x0, y0, x1, y1) {
    return new SoftwareLinearGradient(x0, y0, x1, y1)
  }

  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    return new SoftwareRadialGradient(x0, y0, r0, x1, y1, r1)
  }

  beginPath() {
    this._subpaths = []
    this._current = null
  }

  moveTo(x, y) {
    this._current = { points: [[x, y]], closed: false }
    this._subpaths.push(this._current)
  }

  lineTo(x, y) {
    if (!this._current) {
      this.moveTo(x, y)
      return
    }
    this._current.points.push([x, y])
  }

  quadraticCurveTo(cpx, cpy, x, y) {
    if (!this._current) this.moveTo(cpx, cpy)
    const [x0, y0] = this._current.points[this._current.points.length - 1]
    const steps = 16
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const inv = 1 - t
      const px = inv * inv * x0 + 2 * inv * t * cpx + t * t * x
      const py = inv * inv * y0 + 2 * inv * t * cpy + t * t * y
      this._current.points.push([px, py])
    }
  }

  arc(cx, cy, r, startAngle, endAngle, counterclockwise = false) {
    this.ellipse(cx, cy, r, r, 0, startAngle, endAngle, counterclockwise)
  }

  ellipse(cx, cy, rx, ry, rotation, startAngle, endAngle, counterclockwise = false) {
    let delta = endAngle - startAngle
    if (counterclockwise) {
      if (delta >= 0) delta -= Math.PI * 2
      if (delta === 0) delta = -Math.PI * 2
    } else {
      if (delta <= 0) delta += Math.PI * 2
      if (delta === 0) delta = Math.PI * 2
    }
    const cosR = Math.cos(rotation)
    const sinR = Math.sin(rotation)
    const steps = 64
    for (let i = 0; i <= steps; i++) {
      const a = startAngle + (delta * i) / steps
      const lx = Math.cos(a) * rx
      const ly = Math.sin(a) * ry
      const px = cx + lx * cosR - ly * sinR
      const py = cy + lx * sinR + ly * cosR
      if (i === 0 && !this._current) {
        this.moveTo(px, py)
      } else {
        this.lineTo(px, py)
      }
    }
  }

  rect(x, y, w, h) {
    this.moveTo(x, y)
    this.lineTo(x + w, y)
    this.lineTo(x + w, y + h)
    this.lineTo(x, y + h)
    this.closePath()
  }

  roundRect(x, y, w, h, radii = 0) {
    const raw = Array.isArray(radii) ? radii[0] ?? 0 : radii
    const r = Math.max(0, Math.min(raw, w / 2, h / 2))
    this.moveTo(x + r, y)
    this.lineTo(x + w - r, y)
    this.quadraticCurveTo(x + w, y, x + w, y + r)
    this.lineTo(x + w, y + h - r)
    this.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
    this.lineTo(x + r, y + h)
    this.quadraticCurveTo(x, y + h, x, y + h - r)
    this.lineTo(x, y + r)
    this.quadraticCurveTo(x, y, x + r, y)
    this.closePath()
  }

  closePath() {
    if (this._current && this._current.points.length > 0) {
      this._current.closed = true
    }
  }

  _resolvePaint(style) {
    if (typeof style === 'string') {
      const rgba = parseColor(style)
      return () => rgba
    }
    if (style && typeof style.sample === 'function') {
      return (x, y) => style.sample(x, y)
    }
    return () => [0, 0, 0, 0]
  }

  _blend(px, py, r, g, b, a) {
    if (px < 0 || px >= this.width || py < 0 || py >= this.height) return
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
    const x0 = Math.max(0, Math.floor(x))
    const y0 = Math.max(0, Math.floor(y))
    const x1 = Math.min(this.width, Math.ceil(x + w))
    const y1 = Math.min(this.height, Math.ceil(y + h))
    const sampler = this._resolvePaint(this.fillStyle)
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const [r, g, b, a] = sampler(px + 0.5, py + 0.5)
        this._blend(px, py, r, g, b, a)
      }
    }
  }

  fill() {
    if (this._subpaths.length === 0) return
    const edges = []
    let minY = Infinity
    let maxY = -Infinity
    for (const sp of this._subpaths) {
      const pts = sp.points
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
    const yStart = Math.max(0, Math.floor(minY))
    const yEnd = Math.min(this.height - 1, Math.ceil(maxY))
    const sampler = this._resolvePaint(this.fillStyle)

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
        const xStart = Math.max(0, Math.ceil(xs[i] - 0.5))
        const xEnd = Math.min(this.width - 1, Math.floor(xs[i + 1] - 0.5))
        for (let px = xStart; px <= xEnd; px++) {
          const [r, g, b, a] = sampler(px + 0.5, sy)
          this._blend(px, py, r, g, b, a)
        }
      }
    }
  }

  stroke() {
    if (this._subpaths.length === 0 || this.lineWidth <= 0) return
    const halfW = this.lineWidth / 2
    const halfWSq = halfW * halfW
    const sampler = this._resolvePaint(this.strokeStyle)
    for (const sp of this._subpaths) {
      const pts = sp.points
      const count = sp.closed ? pts.length : pts.length - 1
      for (let i = 0; i < count; i++) {
        const [x0, y0] = pts[i]
        const [x1, y1] = pts[(i + 1) % pts.length]
        const minX = Math.max(0, Math.floor(Math.min(x0, x1) - halfW))
        const maxX = Math.min(this.width - 1, Math.ceil(Math.max(x0, x1) + halfW))
        const minY = Math.max(0, Math.floor(Math.min(y0, y1) - halfW))
        const maxY = Math.min(this.height - 1, Math.ceil(Math.max(y0, y1) + halfW))
        const dx = x1 - x0
        const dy = y1 - y0
        const lenSq = dx * dx + dy * dy
        for (let py = minY; py <= maxY; py++) {
          for (let px = minX; px <= maxX; px++) {
            const cx = px + 0.5
            const cy = py + 0.5
            const t = lenSq > 0 ? Math.max(0, Math.min(1, ((cx - x0) * dx + (cy - y0) * dy) / lenSq)) : 0
            const nx = x0 + t * dx
            const ny = y0 + t * dy
            const dSq = (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny)
            if (dSq <= halfWSq) {
              const [r, g, b, a] = sampler(cx, cy)
              this._blend(px, py, r, g, b, a)
            }
          }
        }
      }
    }
  }
}

// ---- pixel buffer measurement helpers -------------------------------------------------------

function renderScene(mod, { width = 320, height = 240, theme = 'light', includeDesk = true } = {}) {
  const ctx = new SoftwareCanvas2D(width, height)
  mod.paintClaySettingBackdrop(ctx, width, height, theme)
  if (includeDesk) {
    mod.paintClaySettingDesk(ctx, width, height, theme)
  }
  return ctx.pixels
}

function diffBuffers(bufA, bufB) {
  assert.equal(bufA.length, bufB.length, 'buffer lengths must match')
  let diffBytes = 0
  let diffPixels = 0
  for (let i = 0; i < bufA.length; i += 4) {
    const dr = bufA[i] !== bufB[i]
    const dg = bufA[i + 1] !== bufB[i + 1]
    const db = bufA[i + 2] !== bufB[i + 2]
    const da = bufA[i + 3] !== bufB[i + 3]
    if (dr) diffBytes++
    if (dg) diffBytes++
    if (db) diffBytes++
    if (da) diffBytes++
    if (dr || dg || db || da) diffPixels++
  }
  return { diffPixels, diffBytes }
}

function meanLuminance(buf, width, height, yStart = 0, yEnd = height) {
  let sum = 0
  let count = 0
  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const lum = 0.2126 * buf[idx] + 0.7152 * buf[idx + 1] + 0.0722 * buf[idx + 2]
      sum += lum
      count++
    }
  }
  return count > 0 ? sum / count : 0
}

function regionLuminanceStats(buf, width, xStart, xEnd, yStart, yEnd) {
  let sum = 0
  let sumSq = 0
  let count = 0
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * width + x) * 4
      const lum = 0.2126 * buf[idx] + 0.7152 * buf[idx + 1] + 0.0722 * buf[idx + 2]
      sum += lum
      sumSq += lum * lum
      count++
    }
  }
  if (count === 0) return { mean: 0, stdDev: 0, pixels: 0 }
  const mean = sum / count
  const variance = Math.max(0, sumSq / count - mean * mean)
  return { mean, stdDev: Math.sqrt(variance), pixels: count }
}

function maxChroma(buf) {
  let peak = 0
  for (let i = 0; i < buf.length; i += 4) {
    const r = buf[i]
    const g = buf[i + 1]
    const b = buf[i + 2]
    const c = Math.max(r, g, b) - Math.min(r, g, b)
    if (c > peak) peak = c
  }
  return peak
}

function regionStats(bufA, bufB, width, yStart, yEnd) {
  let pixelsChanged = 0
  let rgbDeltaSum = 0
  let totalPixels = 0
  let opaqueB = 0
  for (let y = yStart; y < yEnd; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4
      const dr = bufB[idx] - bufA[idx]
      const dg = bufB[idx + 1] - bufA[idx + 1]
      const db = bufB[idx + 2] - bufA[idx + 2]
      const dist = Math.hypot(dr, dg, db)
      rgbDeltaSum += dist
      if (dr !== 0 || dg !== 0 || db !== 0 || bufB[idx + 3] !== bufA[idx + 3]) {
        pixelsChanged++
      }
      if (bufB[idx + 3] === 255) opaqueB++
      totalPixels++
    }
  }
  return {
    totalPixels,
    pixelsChanged,
    opaqueRatio: totalPixels > 0 ? opaqueB / totalPixels : 0,
    meanRgbDelta: totalPixels > 0 ? rgbDeltaSum / totalPixels : 0,
  }
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
}

// ---- reusable verification functions (used for both real source and mutants) ----------------

function verifyStaticHygiene(sourceText) {
  const code = stripComments(sourceText)
  assert.ok(!/\bimport\s+[\s\S]*?\bfrom\b/.test(code), 'must be import-free (no import ... from)')
  assert.ok(!/\bimport\s*\(/.test(code), 'must be import-free (no dynamic import)')
  assert.ok(!/\bexport\s+[\s\S]*?\bfrom\b/.test(code), 'must not re-export from external modules')
  assert.ok(!/\brequire\s*\(/.test(code), 'must not call require()')
  assert.ok(!/\bconsole\s*\./.test(code), 'must have zero console.* calls')
  assert.ok(!/\breact\b/i.test(code), 'must have zero React references')
  assert.ok(!/\bMath\.random\b/.test(code), 'must not use Math.random')
  assert.ok(!/\bDate\.now\b/.test(code), 'must not use Date.now')
  assert.ok(!/\bnew\s+Date\b/.test(code), 'must not use new Date')
  assert.ok(!/\bperformance\.now\b/.test(code), 'must not use performance.now')
  assert.ok(!/\brequestAnimationFrame\b/.test(code), 'must not use requestAnimationFrame')
  assert.ok(!/\bset(?:Timeout|Interval)\b/.test(code), 'must not schedule timers')
}

function verifyFlagGate(mod) {
  assert.equal(mod.AVATAR_CLAY_SETTING_FLAG, 'NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED')
  assert.equal(mod.avatarClaySettingOn({}), false, 'empty env must be OFF')
  assert.equal(mod.avatarClaySettingOn(null), false, 'null env must be OFF')
  assert.equal(mod.avatarClaySettingOn(undefined), false, 'undefined env must be OFF when unset')
  const offSpellings = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', ' true', 'true ', 'on']
  for (const val of offSpellings) {
    assert.equal(
      mod.avatarClaySettingOn({ [mod.AVATAR_CLAY_SETTING_FLAG]: val }),
      false,
      `spelling ${JSON.stringify(val)} must be OFF`,
    )
  }
  assert.equal(
    mod.avatarClaySettingOn({ [mod.AVATAR_CLAY_SETTING_FLAG]: 'true' }),
    true,
    'exact "true" must be ON',
  )
}

function verifyRestLock(mod) {
  assert.deepEqual(
    { ...mod.CLAY_SETTING_REST_LOCK },
    { breathY: 0, headDriftX: 0, headDriftY: 0 },
    'CLAY_SETTING_REST_LOCK must zero breathY, headDriftX, and headDriftY',
  )
  assert.equal(Object.isFrozen(mod.CLAY_SETTING_REST_LOCK), true, 'CLAY_SETTING_REST_LOCK must be frozen')
}

function verifyThemeResolver(mod) {
  assert.equal(mod.resolveClaySettingTheme(undefined), 'light')
  assert.equal(mod.resolveClaySettingTheme(null), 'light')
  assert.equal(mod.resolveClaySettingTheme({}), 'light')
  assert.equal(mod.resolveClaySettingTheme({ documentElement: null }), 'light')
  assert.equal(
    mod.resolveClaySettingTheme({
      documentElement: {
        classList: { contains: () => false },
        getAttribute: () => 'light',
      },
    }),
    'light',
  )
  assert.equal(
    mod.resolveClaySettingTheme({
      documentElement: {
        classList: { contains: (c) => c === 'dark' },
        getAttribute: () => null,
      },
    }),
    'dark',
  )
  assert.equal(
    mod.resolveClaySettingTheme({
      documentElement: {
        classList: { contains: () => false },
        getAttribute: (name) => (name === 'data-theme' ? 'dark' : null),
      },
    }),
    'dark',
  )
  assert.equal(
    mod.resolveClaySettingTheme({
      documentElement: {
        classList: {
          contains() {
            throw new Error('detached')
          },
        },
        getAttribute: (name) => (name === 'data-theme' ? 'dark' : null),
      },
    }),
    'dark',
    'throwing classList must still fall back to data-theme check',
  )
  assert.equal(
    mod.resolveClaySettingTheme({
      documentElement: {
        classList: {
          contains() {
            throw new Error('boom')
          },
        },
        getAttribute() {
          throw new Error('boom')
        },
      },
    }),
    'light',
    'hostile document must never throw and default to light',
  )
}

function verifyLayoutGeometry(mod) {
  const sizes = [
    [320, 240],
    [640, 480],
    [200, 200],
    [480, 360],
    [160, 120],
  ]
  for (const [w, h] of sizes) {
    const a = mod.computeClaySettingLayout(w, h)
    const b = mod.computeClaySettingLayout(w, h)
    assert.deepEqual(a, b, `layout must be deterministic for ${w}x${h}`)
    assert.equal(a.deskTopY, Math.round(h * 0.78), `deskTopY AV-G4.1 formula for ${w}x${h}`)
    const deskTopRatio = a.deskTopY / h
    const visibleDeskRatio = a.deskHeight / h
    assert.ok(
      deskTopRatio >= 0.7 && deskTopRatio <= 0.8,
      `AV-G4.1 deskTopY ratio must be within 70-80% (got ${(deskTopRatio * 100).toFixed(1)}%)`,
    )
    assert.ok(
      visibleDeskRatio >= 0.08,
      `AV-G4.1 visible desk height must be >= 8% (got ${(visibleDeskRatio * 100).toFixed(1)}%)`,
    )
    assert.equal(a.deskLipHeight, Math.max(4, Math.round(h * 0.025)), `deskLipHeight formula for ${w}x${h}`)
    assert.equal(
      a.figureBottomY,
      a.deskTopY + Math.max(2, Math.round(h * 0.04)),
      `figureBottomY AV-G4.1 formula for ${w}x${h}`,
    )
    assert.ok(a.figureBottomY > a.deskTopY, `figureBottomY (${a.figureBottomY}) must tuck behind deskTopY (${a.deskTopY})`)
    assert.equal(a.wallSplitY, Math.round(h * 0.72), `wallSplitY formula for ${w}x${h}`)
    assert.ok(a.wallSplitY < a.deskTopY, 'wallSplitY must sit above deskTopY')
    assert.ok(a.archRect.w > 0 && a.archRect.h > 0 && a.archRect.x >= 0 && a.archRect.x + a.archRect.w <= w)
    assert.ok(a.shelfRect.w > 0 && a.shelfRect.h >= 4 && a.shelfRect.x >= 0 && a.shelfRect.x + a.shelfRect.w <= w)
  }
}

function verifyZeroRestFrameDiff(mod, theme, frames = 10, width = 320, height = 240) {
  assert.equal(mod.paintClaySettingBackdrop.length, 4, 'paintClaySettingBackdrop must take exactly 4 args (no time arg)')
  assert.equal(mod.paintClaySettingDesk.length, 4, 'paintClaySettingDesk must take exactly 4 args (no time arg)')

  const baseBackdrop = renderScene(mod, { width, height, theme, includeDesk: false })
  const baseFull = renderScene(mod, { width, height, theme, includeDesk: true })
  assert.equal(baseBackdrop.length, width * height * 4)

  let maxBackdropDiffPixels = 0
  let maxFullDiffPixels = 0
  for (let f = 2; f <= frames; f++) {
    const nextBackdrop = renderScene(mod, { width, height, theme, includeDesk: false })
    const nextFull = renderScene(mod, { width, height, theme, includeDesk: true })
    const bd = diffBuffers(baseBackdrop, nextBackdrop)
    const fd = diffBuffers(baseFull, nextFull)
    if (bd.diffPixels > maxBackdropDiffPixels) maxBackdropDiffPixels = bd.diffPixels
    if (fd.diffPixels > maxFullDiffPixels) maxFullDiffPixels = fd.diffPixels
    assert.equal(
      bd.diffPixels,
      0,
      `${theme} backdrop rest frame ${f} vs 1 must have 0 differing pixels (got ${bd.diffPixels}, ${bd.diffBytes} bytes)`,
    )
    assert.equal(
      fd.diffPixels,
      0,
      `${theme} full rest frame ${f} vs 1 must have 0 differing pixels (got ${fd.diffPixels}, ${fd.diffBytes} bytes)`,
    )
  }
  return { maxBackdropDiffPixels, maxFullDiffPixels, bytesPerFrame: baseBackdrop.length }
}

function verifyDeskCoverageAndContrast(mod, theme, width = 320, height = 240) {
  const layout = mod.computeClaySettingLayout(width, height)
  const backdropOnly = renderScene(mod, { width, height, theme, includeDesk: false })
  const withDesk = renderScene(mod, { width, height, theme, includeDesk: true })

  // Desk must NEVER paint above deskTopY
  const upperStats = regionStats(backdropOnly, withDesk, width, 0, layout.deskTopY)
  assert.equal(
    upperStats.pixelsChanged,
    0,
    `${theme} desk must not bleed above deskTopY=${layout.deskTopY} (changed ${upperStats.pixelsChanged} px)`,
  )

  // Desk region y >= deskTopY must be fully covered and distinctly separated from backdrop
  const deskStats = regionStats(backdropOnly, withDesk, width, layout.deskTopY, height)
  assert.equal(deskStats.opaqueRatio, 1, `${theme} desk region must be 100% opaque`)
  assert.equal(
    deskStats.pixelsChanged,
    deskStats.totalPixels,
    `${theme} desk region must paint distinct non-background clay desk pixels across all ${deskStats.totalPixels} px`,
  )
  assert.ok(
    deskStats.meanRgbDelta >= 22,
    `${theme} desk must contrast clearly against backdrop (meanRgbDelta=${deskStats.meanRgbDelta.toFixed(2)} < 22)`,
  )

  // Contact shadow ellipse directly under the seated companion must be visibly darker than desk top corners
  const sx = layout.shadowEllipse.cx
  const sy = Math.min(height - 1, Math.max(layout.deskTopY + 3, layout.shadowEllipse.cy))
  const edgeX = Math.max(4, Math.round(width * 0.05))
  const shadowIdx = (sy * width + sx) * 4
  const edgeIdx = (sy * width + edgeX) * 4
  const shadowLum =
    0.2126 * withDesk[shadowIdx] + 0.7152 * withDesk[shadowIdx + 1] + 0.0722 * withDesk[shadowIdx + 2]
  const edgeLum =
    0.2126 * withDesk[edgeIdx] + 0.7152 * withDesk[edgeIdx + 1] + 0.0722 * withDesk[edgeIdx + 2]
  assert.ok(
    shadowLum < edgeLum - 3,
    `${theme} contact shadow center (lum=${shadowLum.toFixed(2)}) must darken tabletop (edge lum=${edgeLum.toFixed(2)})`,
  )

  return {
    deskPixels: deskStats.totalPixels,
    meanRgbDelta: Number(deskStats.meanRgbDelta.toFixed(2)),
    shadowDarkening: Number((edgeLum - shadowLum).toFixed(2)),
  }
}

function verifyLightDarkLuminance(mod, width = 320, height = 240) {
  const lightBackdrop = renderScene(mod, { width, height, theme: 'light', includeDesk: false })
  const darkBackdrop = renderScene(mod, { width, height, theme: 'dark', includeDesk: false })

  const lightLum = meanLuminance(lightBackdrop, width, height)
  const darkLum = meanLuminance(darkBackdrop, width, height)
  const lightChroma = maxChroma(lightBackdrop)
  const darkChroma = maxChroma(darkBackdrop)

  assert.ok(lightLum > 180, `light backdrop mean luminance must be > 180 (got ${lightLum.toFixed(2)})`)
  assert.ok(lightLum < 248, `light backdrop mean luminance must stay calm/non-clipped < 248 (got ${lightLum.toFixed(2)})`)
  assert.ok(darkLum < 60, `dark backdrop mean luminance must be < 60 (got ${darkLum.toFixed(2)})`)
  assert.ok(darkLum > 12, `dark backdrop mean luminance must not crush to black > 12 (got ${darkLum.toFixed(2)})`)
  assert.ok(lightChroma < 65, `light matte clay backdrop must avoid harsh neon saturation (maxChroma=${lightChroma})`)
  assert.ok(darkChroma < 45, `dark matte clay backdrop must avoid harsh neon saturation (maxChroma=${darkChroma})`)

  return {
    lightLum: Number(lightLum.toFixed(2)),
    darkLum: Number(darkLum.toFixed(2)),
    lightChroma,
    darkChroma,
  }
}

function verifyHeadHaloCalmness(mod, width = 320, height = 240) {
  const xStart = Math.round(width * 0.25)
  const xEnd = Math.round(width * 0.75)
  const yStart = Math.round(height * 0.06)
  const yEnd = Math.round(height * 0.55)

  const lightBackdrop = renderScene(mod, { width, height, theme: 'light', includeDesk: false })
  const darkBackdrop = renderScene(mod, { width, height, theme: 'dark', includeDesk: false })

  const lightHalo = regionLuminanceStats(lightBackdrop, width, xStart, xEnd, yStart, yEnd)
  const darkHalo = regionLuminanceStats(darkBackdrop, width, xStart, xEnd, yStart, yEnd)

  assert.ok(
    lightHalo.stdDev <= 8.0,
    `AV-G4.6 light head-halo luminance stdDev must be <= 8.0 (got ${lightHalo.stdDev.toFixed(3)})`,
  )
  assert.ok(
    darkHalo.stdDev <= 8.0,
    `AV-G4.6 dark head-halo luminance stdDev must be <= 8.0 (got ${darkHalo.stdDev.toFixed(3)})`,
  )

  return {
    region: { xStart, xEnd, yStart, yEnd, pixels: lightHalo.pixels },
    lightStdDev: Number(lightHalo.stdDev.toFixed(3)),
    darkStdDev: Number(darkHalo.stdDev.toFixed(3)),
  }
}

// ---- execute real suite ---------------------------------------------------------------------

const mod = loadClaySetting(RAW_SOURCE, {})
const metrics = {}

check('1. Static purity & zero-console hygiene (import-free, no React, no random/time/console)', () => {
  verifyStaticHygiene(RAW_SOURCE)
})

check('2. Flag default-OFF gate (AVATAR_CLAY_SETTING_FLAG + exact "true" only)', () => {
  verifyFlagGate(mod)
})

check('3. Rest-lock contract (breathY/headDriftX/headDriftY === 0 and frozen)', () => {
  verifyRestLock(mod)
})

check('4. Theme resolver safety (null, undefined, light, .dark, data-theme="dark", throwing DOM)', () => {
  verifyThemeResolver(mod)
})

check('5. Palette immutability and matte clay specification (light + dark)', () => {
  assert.equal(Object.isFrozen(mod.CLAY_SETTING_PALETTES), true)
  assert.equal(Object.isFrozen(mod.CLAY_SETTING_PALETTES.light), true)
  assert.equal(Object.isFrozen(mod.CLAY_SETTING_PALETTES.dark), true)
  assert.equal(mod.CLAY_SETTING_PALETTES.light.wallTop, '#EFE9DF')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.wallBottom, '#DFD6C7')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.archWash, '#F7F3EC')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.shelfFill, '#D5C9B8')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.deskTop, '#C7A98B')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.deskSheen, '#D4B99C')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.deskFrontEdge, '#AE8E6F')
  assert.equal(mod.CLAY_SETTING_PALETTES.light.contactShadow, 'rgba(62, 46, 33, 0.14)')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.wallTop, '#1D212C')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.wallBottom, '#141720')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.archWash, '#262B38')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.shelfFill, '#2C3241')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.deskTop, '#3A312C')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.deskSheen, '#4A3F39')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.deskFrontEdge, '#2B2420')
  assert.equal(mod.CLAY_SETTING_PALETTES.dark.contactShadow, 'rgba(0, 0, 0, 0.28)')
})

check('6. Deterministic layout geometry across 5 canvas sizes (seated tuck figureBottomY > deskTopY)', () => {
  verifyLayoutGeometry(mod)
})

check('7. CA2-228 F-N4 pixel diff === 0 across 10 consecutive rest frames in LIGHT mode (320x240 = 307,200 bytes)', () => {
  metrics.lightRest = verifyZeroRestFrameDiff(mod, 'light', 10, 320, 240)
})

check('8. CA2-228 F-N4 pixel diff === 0 across 10 consecutive rest frames in DARK mode (320x240 = 307,200 bytes)', () => {
  metrics.darkRest = verifyZeroRestFrameDiff(mod, 'dark', 10, 320, 240)
})

check('9. Desk foreground coverage, upper-wall isolation, contrast, and contact shadow (LIGHT mode)', () => {
  metrics.lightDesk = verifyDeskCoverageAndContrast(mod, 'light', 320, 240)
})

check('10. Desk foreground coverage, upper-wall isolation, contrast, and contact shadow (DARK mode)', () => {
  metrics.darkDesk = verifyDeskCoverageAndContrast(mod, 'dark', 320, 240)
})

check('11. Light vs Dark backdrop luminance & calm matte chroma bounds (light > 180, dark < 60)', () => {
  metrics.luminance = verifyLightDarkLuminance(mod, 320, 240)
})

check('12. Canvas 2D state restoration and zero/negative dimension safety', () => {
  const ctx = new SoftwareCanvas2D(64, 64)
  ctx.fillStyle = '#123456'
  ctx.strokeStyle = '#654321'
  ctx.lineWidth = 3
  ctx.globalAlpha = 0.75
  mod.paintClaySettingBackdrop(ctx, 64, 64, 'light')
  mod.paintClaySettingDesk(ctx, 64, 64, 'dark')
  assert.equal(ctx.fillStyle, '#123456')
  assert.equal(ctx.strokeStyle, '#654321')
  assert.equal(ctx.lineWidth, 3)
  assert.equal(ctx.globalAlpha, 0.75)

  // Zero and negative dimensions must be clean no-ops
  const emptyCtx = new SoftwareCanvas2D(16, 16)
  mod.paintClaySettingBackdrop(emptyCtx, 0, 16, 'light')
  mod.paintClaySettingBackdrop(emptyCtx, 16, -5, 'dark')
  mod.paintClaySettingDesk(emptyCtx, 0, 0, 'light')
  mod.paintClaySettingDesk(emptyCtx, Number.NaN, 16, 'dark')
  const nonZero = emptyCtx.pixels.reduce((acc, v) => acc + (v !== 0 ? 1 : 0), 0)
  assert.equal(nonZero, 0, 'invalid dimensions must leave canvas untouched')
})

check('13. AV-G4.6 calm upper-center head-halo backdrop luminance std dev <= 8.0 (light + dark)', () => {
  metrics.headHalo = verifyHeadHaloCalmness(mod, 320, 240)
})

// ---- mutant tests (10 targeted regressions) -------------------------------------------------

mutant('M1: backdrop introduces 1-pixel frame-to-frame shimmer (breaks 0 pixel diff)', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    '    ctx.fillStyle = vig\n    ctx.fillRect(0, 0, w, h)',
    '    ctx.fillStyle = vig\n    ctx.fillRect(0, 0, w, h)\n    const tick = (globalThis.__fn4Tick = ((globalThis.__fn4Tick || 0) + 17) % 255)\n    ctx.fillStyle = `rgb(${tick}, ${tick}, ${tick})`\n    ctx.fillRect(0, 0, 1, 1)',
  )
  const m = loadClaySetting(mutated, {})
  verifyZeroRestFrameDiff(m, 'light', 3, 120, 90)
})

mutant('M2: floating bust regression (figureBottomY sits above deskTopY)', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    'const figureBottomY = deskTopY + tuck',
    'const figureBottomY = deskTopY - tuck',
  )
  const m = loadClaySetting(mutated, {})
  verifyLayoutGeometry(m)
})

mutant('M3: flag gate accepts loose truthy/case-insensitive spelling ("TRUE")', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    "return target?.[AVATAR_CLAY_SETTING_FLAG] === 'true'",
    "return target?.[AVATAR_CLAY_SETTING_FLAG]?.toLowerCase() === 'true'",
  )
  const m = loadClaySetting(mutated, {})
  verifyFlagGate(m)
})

mutant('M4: paintClaySettingDesk becomes a no-op (missing seated desk foreground)', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    '  if (deskHeight <= 0) return',
    '  if (deskHeight >= 0) return',
  )
  const m = loadClaySetting(mutated, {})
  verifyDeskCoverageAndContrast(m, 'light', 160, 120)
})

mutant('M5: dark theme falls back to light palette (dark mode luminance broken)', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    '  const palette = CLAY_SETTING_PALETTES[theme] ?? CLAY_SETTING_PALETTES.light\n  const layout = computeClaySettingLayout(width, height)\n  const { width: w, height: h, wallSplitY, archRect, shelfRect } = layout',
    '  const palette = CLAY_SETTING_PALETTES.light\n  const layout = computeClaySettingLayout(width, height)\n  const { width: w, height: h, wallSplitY, archRect, shelfRect } = layout',
  )
  const m = loadClaySetting(mutated, {})
  verifyLightDarkLuminance(m, 160, 120)
})

mutant('M6: CLAY_SETTING_REST_LOCK leaks nonzero breathing drift', () => {
  const mutated = swapOnce(RAW_SOURCE, '  breathY: 0,', '  breathY: 2,')
  const m = loadClaySetting(mutated, {})
  verifyRestLock(m)
})

mutant('M7: resolveClaySettingTheme ignores data-theme="dark"', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    "if (typeof attr === 'string' && attr.trim().toLowerCase() === 'dark') {",
    'if (false && attr) {',
  )
  const m = loadClaySetting(mutated, {})
  verifyThemeResolver(m)
})

mutant('M8: desk bleeds above deskTopY into seated companion / wall region', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    'ctx.fillRect(0, deskTopY, w, surfaceHeight)',
    'ctx.fillRect(0, Math.max(0, deskTopY - 6), w, surfaceHeight + 6)',
  )
  const m = loadClaySetting(mutated, {})
  verifyDeskCoverageAndContrast(m, 'dark', 160, 120)
})

mutant('M9: static purity catches console.log or Math.random leak', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    '  if (env === null) return false',
    '  console.log(Math.random()); if (env === null) return false',
  )
  verifyStaticHygiene(mutated)
})

mutant('M10: AV-G4.6 busy high-contrast stripe in head-halo region breaks stdDev <= 8.0', () => {
  const mutated = swapOnce(
    RAW_SOURCE,
    '    ctx.fillStyle = vig\n    ctx.fillRect(0, 0, w, h)',
    '    ctx.fillStyle = vig\n    ctx.fillRect(0, 0, w, h)\n    ctx.fillStyle = "#111111"\n    ctx.fillRect(Math.round(w * 0.35), Math.round(h * 0.15), Math.round(w * 0.3), Math.round(h * 0.12))',
  )
  const m = loadClaySetting(mutated, {})
  verifyHeadHaloCalmness(m, 160, 120)
})

// ---- summary --------------------------------------------------------------------------------

console.log('\n--- F-N4 Quantitative Metrics ---')
console.log(JSON.stringify(metrics, null, 2))
console.log(
  `\nSUMMARY: ${checksPassed} checks passed, ${checksFailed.length} failed; ${mutantsCaught} mutants caught, ${mutantsMissed.length} missed.`,
)

if (checksFailed.length > 0 || mutantsMissed.length > 0) {
  process.exitCode = 1
}
