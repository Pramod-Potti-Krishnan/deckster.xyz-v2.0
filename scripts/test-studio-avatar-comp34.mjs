// OWNER-F Builder 5 (CA2-231; CHIEF-UX Gold v3: AV-G3.7, AV-G4.1, AV-G6.11, AV-G7.7..9, AV-G9, AV-G10).
// Quantitative unit, HTTP handler, thin route, static-hygiene, AV-G9.1 copy-scan, CF-S8 strip,
// and deliberate mutant proof for:
//   - lib/avatar-tile-playback.ts                                           (COMP-3)
//   - lib/avatar-helper-player.ts                                           (COMP-4)
//   - lib/server/avatar-playback-access.ts                                  (COMP-3 server)
//   - app/api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]/route.ts (COMP-3 route)
//   - scripts/studio-avatar-comp34-strip.mjs + registry / .env.example      (CF-S8 strip)
//
// Run:
//   node scripts/test-studio-avatar-comp34.mjs

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import * as stripModule from './studio-avatar-comp34-strip.mjs'
import * as laterRegistry from './studio-later-changes.mjs'
import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'

const ROOT = path.resolve(fileURLToPath(new URL('../', import.meta.url)))
const TILE_REL = 'lib/avatar-tile-playback.ts'
const HELPER_REL = 'lib/avatar-helper-player.ts'
const ACCESS_REL = 'lib/server/avatar-playback-access.ts'
const ROUTE_REL = 'app/api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]/route.ts'
const STRIP_REL = 'scripts/studio-avatar-comp34-strip.mjs'
const REGISTRY_REL = 'scripts/studio-later-changes.mjs'
const ENV_REL = '.env.example'

const TILE_SOURCE = fs.readFileSync(path.join(ROOT, TILE_REL), 'utf8')
const HELPER_SOURCE = fs.readFileSync(path.join(ROOT, HELPER_REL), 'utf8')
const ACCESS_SOURCE = fs.readFileSync(path.join(ROOT, ACCESS_REL), 'utf8')
const ROUTE_SOURCE = fs.readFileSync(path.join(ROOT, ROUTE_REL), 'utf8')
const STRIP_SOURCE = fs.readFileSync(path.join(ROOT, STRIP_REL), 'utf8')
const REGISTRY_SOURCE = fs.readFileSync(path.join(ROOT, REGISTRY_REL), 'utf8')
const ENV_SOURCE = fs.readFileSync(path.join(ROOT, ENV_REL), 'utf8')

// Disallow any outbound network calls in this offline proof.
globalThis.fetch = () => {
  throw new Error('network is not allowed in this proof')
}

// ---- test & mutant runner -------------------------------------------------------------------

let checksPassed = 0
const checksFailed = []

async function check(label, fn) {
  try {
    await fn()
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

async function mutant(label, run) {
  try {
    await run()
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

const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

function compileCjs(sourceText, fileName) {
  const cacheKey = `${fileName}\0${sourceText}`
  let code = transpileCache.get(cacheKey)
  if (!code) {
    const out = ts.transpileModule(sourceText, {
      fileName,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        strict: true,
        isolatedModules: true,
        esModuleInterop: true,
      },
      reportDiagnostics: true,
    })
    const errors = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
    if (errors.length) {
      const msg = errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')).join('; ')
      throw new Error(`${fileName} transpile diagnostics: ${msg}`)
    }
    code = out.outputText
    transpileCache.set(cacheKey, code)
  }
  return code
}

function loadBareModule(sourceText, fileName, env = {}) {
  const code = compileCjs(sourceText, fileName)
  const mod = { exports: {} }
  // Bare sandbox: intentionally omits window, document, console, require, fetch, timers.
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { env: { ...env } },
  }
  vm.runInNewContext(code, sandbox, { filename: fileName })
  return mod.exports
}

function loadPlaybackAccessModule(accessSource = ACCESS_SOURCE, env = {}, tileSource = TILE_SOURCE) {
  const tileExports = loadBareModule(tileSource, TILE_REL, env)
  const code = compileCjs(accessSource, ACCESS_REL)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { env: { ...env } },
    Response,
    URL,
    require: (spec) => {
      if (spec === '../avatar-tile-playback') return tileExports
      throw new Error(`unexpected require in ${ACCESS_REL}: ${spec}`)
    },
  }
  vm.runInNewContext(code, sandbox, { filename: ACCESS_REL })
  return mod.exports
}

function loadPlaybackRouteModule(routeSource = ROUTE_SOURCE, env = {}, accessSource = ACCESS_SOURCE) {
  const accessExports = loadPlaybackAccessModule(accessSource, env)
  const code = compileCjs(routeSource, ROUTE_REL)
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    process: { env: { ...env } },
    Response,
    URL,
    require: (spec) => {
      if (spec === '@/lib/server/avatar-playback-access') return accessExports
      throw new Error(`unexpected require in ${ROUTE_REL}: ${spec}`)
    },
  }
  vm.runInNewContext(code, sandbox, { filename: ROUTE_REL })
  return mod.exports
}

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}

// ---- AV-G9.1 forbidden user-facing vocabulary -----------------------------------------------

const AV_G9_1_FORBIDDEN_WORDS = [
  'avatar',
  'pack',
  'viseme',
  'lipsync',
  'lip-sync',
  'rig',
  'mesh',
  'pipeline',
  'clone',
  'deepfake',
  'ai',
  'bot',
  'llm',
  'gpt',
  'gemini',
  'model',
  'prompt',
  'token',
  'codec',
  'sprite',
  'manifest',
  'keyframe',
  'shader',
  'render',
  'tts',
  'api',
  'endpoint',
  'supabase',
  'vercel',
  'railway',
  'bucket',
  'json',
  'http',
  '404',
  'null',
  'undefined',
  'error',
  'exception',
  'debug',
  'telemetry',
  'persona',
  'agent',
  'hallucinate',
  'rag',
  'vector',
  'embedding',
]

function assertNoForbiddenUserCopy(text, contextLabel) {
  assert.equal(typeof text, 'string', `${contextLabel} must be a string`)
  for (const word of AV_G9_1_FORBIDDEN_WORDS) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i')
    assert.equal(
      re.test(text),
      false,
      `${contextLabel} contains AV-G9.1 forbidden word "${word}": ${JSON.stringify(text)}`,
    )
  }
}

// ---- Reusable verifiers (shared by main suite and mutants) ----------------------------------

const MY_COMPANIONS_ENV_TOKEN = 'NEXT_PUBLIC_STUDIO_' + 'MY_COMPANIONS'

function verifyStaticHygiene(sourceText, relPath) {
  // Check raw source (including comments) for forbidden MY_COMPANIONS literal.
  assert.equal(
    sourceText.includes(MY_COMPANIONS_ENV_TOKEN),
    false,
    `${relPath} must contain zero ${MY_COMPANIONS_ENV_TOKEN} references`,
  )
  const code = stripComments(sourceText)
  assert.ok(!/\bimport\s+[\s\S]*?\bfrom\b/.test(code), `${relPath} must be import-free`)
  assert.ok(!/\bimport\s*\(/.test(code), `${relPath} must not use dynamic import()`)
  assert.ok(!/\bexport\s+[\s\S]*?\bfrom\b/.test(code), `${relPath} must not re-export external modules`)
  assert.ok(!/\brequire\s*\(/.test(code), `${relPath} must not call require()`)
  assert.ok(!/\bconsole\s*\./.test(code), `${relPath} must have zero console.* calls`)
  assert.ok(!/\breact\b/i.test(code), `${relPath} must have zero React references`)
  assert.ok(!/\bwindow\b/.test(code), `${relPath} must have zero window references`)
  assert.ok(!/\bdocument\b/.test(code), `${relPath} must have zero document references`)
  assert.ok(!/\bHTMLElement\b/.test(code), `${relPath} must have zero DOM references`)
  assert.ok(!/\bMath\.random\b/.test(code), `${relPath} must not use Math.random`)
  assert.ok(!/\bDate\.now\b/.test(code), `${relPath} must not use Date.now`)
  assert.ok(!/\bnew\s+Date\b/.test(code), `${relPath} must not use new Date`)
  assert.ok(!/\bperformance\.now\b/.test(code), `${relPath} must not use performance.now`)
  assert.ok(!/\brequestAnimationFrame\b/.test(code), `${relPath} must not use requestAnimationFrame`)
  assert.ok(!/\bset(?:Timeout|Interval)\b/.test(code), `${relPath} must not schedule timers`)
}

function verifyTileFlagGate(sourceText) {
  const flag = 'NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED'
  const shell = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
  const modOff = loadBareModule(sourceText, TILE_REL, {})
  assert.equal(modOff.AVATAR_TILE_PLAYBACK_FLAG, flag)
  assert.equal(modOff.AVATAR_TILE_PLAYBACK_ENABLED, false, 'build-time flag must default OFF')
  assert.equal(modOff.avatarTilePlaybackOn({}), false, 'empty env must be OFF')
  assert.equal(modOff.avatarTilePlaybackOn(null), false, 'null env must be OFF')
  assert.equal(modOff.avatarTilePlaybackOn(undefined), false, 'undefined env must be OFF')
  assert.equal(
    modOff.avatarTilePlaybackOn({ [flag]: 'true' }),
    false,
    'flag without V4 shell must be OFF',
  )
  assert.equal(
    modOff.avatarTilePlaybackOn({ [shell]: 'true' }),
    false,
    'V4 shell without tile playback flag must be OFF',
  )
  const badSpellings = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', ' true', 'true ', 'on']
  for (const val of badSpellings) {
    assert.equal(
      modOff.avatarTilePlaybackOn({ [shell]: 'true', [flag]: val }),
      false,
      `tile playback spelling ${JSON.stringify(val)} must be OFF`,
    )
    assert.equal(
      modOff.avatarTilePlaybackOn({ [shell]: val, [flag]: 'true' }),
      false,
      `shell spelling ${JSON.stringify(val)} must be OFF`,
    )
  }
  assert.equal(
    modOff.avatarTilePlaybackOn({ [shell]: 'true', [flag]: 'true' }),
    true,
    'exact shell="true" + tilePlayback="true" must be ON',
  )
  const modShellOnly = loadBareModule(sourceText, TILE_REL, { [shell]: 'true' })
  assert.equal(modShellOnly.AVATAR_TILE_PLAYBACK_ENABLED, false)
  const modFlagOnly = loadBareModule(sourceText, TILE_REL, { [flag]: 'true' })
  assert.equal(modFlagOnly.AVATAR_TILE_PLAYBACK_ENABLED, false)
  const modOn = loadBareModule(sourceText, TILE_REL, { [shell]: 'true', [flag]: 'true' })
  assert.equal(modOn.AVATAR_TILE_PLAYBACK_ENABLED, true)
}

function verifyTileBoundsAndClamping(mod) {
  assert.equal(mod.TILE_DEFAULT_WIDTH_RATIO, 0.125)
  assert.equal(mod.TILE_MIN_WIDTH_RATIO, 0.083)
  assert.equal(mod.TILE_MAX_WIDTH_RATIO, 0.25)

  assert.deepEqual({ ...mod.TILE_DEFAULT_SIZE }, { width: 240, height: 135 })
  assert.deepEqual({ ...mod.TILE_MIN_SIZE }, { width: 160, height: 90 })
  assert.deepEqual({ ...mod.TILE_MAX_SIZE }, { width: 480, height: 270 })
  assert.equal(mod.TILE_CORNER_MARGIN_PX, 24)
  assert.deepEqual({ ...mod.TILE_CHIP_MAX_SIZE }, { width: 220, height: 56 })
  assert.ok(Object.isFrozen(mod.TILE_DEFAULT_SIZE), 'TILE_DEFAULT_SIZE must be frozen')
  assert.ok(Object.isFrozen(mod.TILE_MIN_SIZE), 'TILE_MIN_SIZE must be frozen')
  assert.ok(Object.isFrozen(mod.TILE_MAX_SIZE), 'TILE_MAX_SIZE must be frozen')
  assert.ok(Object.isFrozen(mod.TILE_CHIP_MAX_SIZE), 'TILE_CHIP_MAX_SIZE must be frozen')

  // AV-G10.6 slide-width bounds across viewports (12.5% ±0.5 pts default, >= 8.3% min, <= 25% max)
  const expectedBySlide = [
    { slideW: 1920, def: { width: 240, height: 135 }, min: { width: 160, height: 90 }, max: { width: 480, height: 270 } },
    { slideW: 1440, def: { width: 180, height: 101 }, min: { width: 120, height: 68 }, max: { width: 360, height: 203 } },
    { slideW: 1280, def: { width: 160, height: 90 }, min: { width: 107, height: 60 }, max: { width: 320, height: 180 } },
    { slideW: 1024, def: { width: 128, height: 72 }, min: { width: 85, height: 48 }, max: { width: 256, height: 144 } },
  ]
  for (const { slideW, def, min, max } of expectedBySlide) {
    const b = plain(mod.computeTileBoundsForSlide(slideW))
    assert.deepEqual(b.defaultSize, def, `AV-G10.6 defaultSize mismatch at slideWidth=${slideW}`)
    assert.deepEqual(b.minSize, min, `AV-G10.6 minSize mismatch at slideWidth=${slideW}`)
    assert.deepEqual(b.maxSize, max, `AV-G10.6 maxSize mismatch at slideWidth=${slideW}`)
    assert.deepEqual(plain(mod.computeDefaultTileSizeForSlide(slideW)), def)

    const defRatio = b.defaultSize.width / slideW
    const minRatio = b.minSize.width / slideW
    const maxRatio = b.maxSize.width / slideW
    assert.ok(
      Math.abs(defRatio - 0.125) <= 0.005,
      `default width ratio ${(defRatio * 100).toFixed(2)}% outside 12.5% ±0.5 pts at ${slideW}`,
    )
    assert.ok(minRatio >= 0.083, `min width ratio ${(minRatio * 100).toFixed(2)}% < 8.3% at ${slideW}`)
    assert.ok(maxRatio <= 0.25, `max width ratio ${(maxRatio * 100).toFixed(2)}% > 25% at ${slideW}`)
    for (const s of [b.defaultSize, b.minSize, b.maxSize]) {
      const ar = s.width / s.height
      assert.ok(Math.abs(ar - 16 / 9) <= 0.03, `16:9 ratio drift at ${slideW}: ${s.width}x${s.height}`)
    }
  }

  // Invalid slideWidthPx falls back cleanly to 1920x1080 anchors
  for (const badSlideW of [NaN, 0, -1920, Infinity, -Infinity, 1e9, null, undefined]) {
    assert.deepEqual(plain(mod.computeTileBoundsForSlide(badSlideW)), {
      defaultSize: { width: 240, height: 135 },
      minSize: { width: 160, height: 90 },
      maxSize: { width: 480, height: 270 },
    })
    assert.deepEqual(plain(mod.computeDefaultTileSizeForSlide(badSlideW)), { width: 240, height: 135 })
  }

  // Exact anchor sizes (omitted slideWidthPx -> [160x90..480x270], default 240x135)
  assert.deepEqual(plain(mod.clampTileSize({ width: 160, height: 90 })), { width: 160, height: 90 })
  assert.deepEqual(plain(mod.clampTileSize({ width: 240, height: 135 })), { width: 240, height: 135 })
  assert.deepEqual(plain(mod.clampTileSize({ width: 480, height: 270 })), { width: 480, height: 270 })

  // Clamping below min & above max (sane drag overshoot)
  assert.deepEqual(plain(mod.clampTileSize({ width: 100, height: 60 })), { width: 160, height: 90 })
  assert.deepEqual(plain(mod.clampTileSize({ width: 159, height: 90 })), { width: 160, height: 90 })
  assert.deepEqual(plain(mod.clampTileSize({ width: 520, height: 300 })), { width: 480, height: 270 })
  assert.deepEqual(plain(mod.clampTileSize({ width: 1920, height: 1080 })), { width: 480, height: 270 })

  // Optional slideWidthPx clamping
  assert.deepEqual(plain(mod.clampTileSize({ width: 50, height: 30 }, 1440)), { width: 120, height: 68 })
  assert.deepEqual(plain(mod.clampTileSize({ width: 420, height: 240 }, 1440)), { width: 360, height: 203 })
  assert.deepEqual(plain(mod.clampTileSize({ width: NaN, height: 100 }, 1440)), { width: 180, height: 101 })
  assert.deepEqual(plain(mod.clampTileSize(null, 1280)), { width: 160, height: 90 })

  // Unsafe inputs -> fallback 240x135
  const unsafeInputs = [
    null,
    undefined,
    { width: NaN, height: 135 },
    { width: 240, height: NaN },
    { width: -10, height: 135 },
    { width: 240, height: -5 },
    { width: 0, height: 135 },
    { width: 240, height: 0 },
    { width: Infinity, height: 135 },
    { width: 240, height: -Infinity },
    { width: 1e9, height: 1e9 },
    { width: 240, height: 1e7 },
  ]
  for (const bad of unsafeInputs) {
    assert.deepEqual(
      plain(mod.clampTileSize(bad)),
      { width: 240, height: 135 },
      `unsafe input ${JSON.stringify(bad)} must fall back to 240x135`,
    )
  }

  // Quantitative sweep across every integer width 160..480: exact 16:9 within <= 1.2% and within bounds
  for (let w = 160; w <= 480; w++) {
    const out = mod.clampTileSize({ width: w, height: 999 })
    assert.equal(out.width, w, `width ${w} must remain ${w}`)
    assert.ok(out.height >= 90 && out.height <= 270, `height ${out.height} out of [90, 270]`)
    const ratio = out.width / out.height
    assert.ok(
      Math.abs(ratio - 16 / 9) <= 0.02,
      `16:9 ratio drift too high at width=${w}: ${out.width}x${out.height} (ratio=${ratio.toFixed(4)})`,
    )
  }

  // Minimized chip <= 220x56 (AV-G10)
  const chipOversized = plain(mod.clampTileChipSize({ width: 360, height: 120 }))
  assert.ok(chipOversized.width <= 220 && chipOversized.height <= 56, 'chip must stay <= 220x56')
  assert.deepEqual(chipOversized, { width: 220, height: 56 })
  assert.deepEqual(plain(mod.clampTileChipSize({ width: 180, height: 44 })), { width: 180, height: 44 })
  assert.deepEqual(plain(mod.clampTileChipSize({ width: NaN, height: -1 })), { width: 220, height: 56 })
}

function verifyTileSettingGeometry(mod) {
  const sizes = [
    { width: 160, height: 90 },
    { width: 200, height: 112 },
    { width: 240, height: 135 },
    { width: 320, height: 180 },
    { width: 400, height: 225 },
    { width: 480, height: 270 },
  ]
  for (let w = 160; w <= 480; w += 4) {
    sizes.push({ width: w, height: Math.round((w * 9) / 16) })
  }

  for (const s of sizes) {
    const g = mod.computeTileSettingGeometry(s)
    assert.ok(g.width >= 160 && g.width <= 480)
    assert.ok(g.height >= 90 && g.height <= 270)

    const deskRatio = g.deskTopY / g.height
    assert.ok(
      deskRatio >= 0.7 && deskRatio <= 0.8,
      `deskTopY ratio ${deskRatio.toFixed(4)} must be in [0.70, 0.80] for ${g.width}x${g.height}`,
    )

    assert.equal(g.deskVisibleHeight, g.height - g.deskTopY)
    const visibleRatio = g.deskVisibleHeight / g.height
    assert.ok(
      visibleRatio >= 0.08,
      `deskVisibleHeight ratio ${visibleRatio.toFixed(4)} must be >= 0.08 for ${g.width}x${g.height}`,
    )

    assert.ok(
      g.figureBottomY > g.deskTopY,
      `figureBottomY (${g.figureBottomY}) must sit below deskTopY (${g.deskTopY}) to hide chest crop`,
    )
    assert.ok(
      g.figureBottomY < g.height,
      `figureBottomY (${g.figureBottomY}) must stay inside tile height (${g.height})`,
    )

    const shoulderRatio = g.shoulderMarginX / g.width
    assert.ok(
      shoulderRatio >= 0.08,
      `shoulderMarginX ratio ${shoulderRatio.toFixed(4)} must be >= 0.08 on each side`,
    )
    assert.equal(g.figureMaxWidth, g.width - 2 * g.shoulderMarginX)
  }

  // Small viewport (1024px slide -> 128x72 default) also maintains AV-G4.1 framing
  const smallViewportGeo = mod.computeTileSettingGeometry({ width: 128, height: 72 }, 1024)
  assert.equal(smallViewportGeo.width, 128)
  assert.equal(smallViewportGeo.height, 72)
  assert.ok(smallViewportGeo.deskTopY / smallViewportGeo.height >= 0.7 && smallViewportGeo.deskTopY / smallViewportGeo.height <= 0.8)
  assert.ok(smallViewportGeo.deskVisibleHeight / smallViewportGeo.height >= 0.08)
  assert.ok(smallViewportGeo.figureBottomY > smallViewportGeo.deskTopY && smallViewportGeo.figureBottomY < smallViewportGeo.height)
  assert.ok(smallViewportGeo.shoulderMarginX / smallViewportGeo.width >= 0.08)

  // Bad input safely falls back to 240x135 geometry
  const fallbackGeo = mod.computeTileSettingGeometry({ width: NaN, height: -10 })
  assert.equal(fallbackGeo.width, 240)
  assert.equal(fallbackGeo.height, 135)
}

function verifyDockGestureFilter(mod) {
  const forbiddenRightClips = [
    'point_right',
    'present_right',
    'turn_right',
    'look_right',
    'point-right',
    'pointRight',
    'present_right_2',
    'glance_right',
    'lean_right',
    'right_point',
    'RIGHT',
  ]
  for (const clip of forbiddenRightClips) {
    assert.equal(
      mod.filterDockGesture(clip, 'right'),
      'neutral',
      `right-docked tile must reject screen-right clip "${clip}"`,
    )
  }

  const allowedRightClips = [
    'neutral',
    'nod',
    'present_left',
    'point_left',
    'turn_left',
    'look_left',
    'open_palms',
    'smile',
    'bright_smile',
    'upright_posture',
  ]
  for (const clip of allowedRightClips) {
    assert.equal(
      mod.filterDockGesture(clip, 'right'),
      clip,
      `right-docked tile must allow clip "${clip}"`,
    )
  }

  // Left-docked symmetry: allows pointing right toward slide, blocks off-screen left gestures.
  assert.equal(mod.filterDockGesture('point_right', 'left'), 'point_right')
  assert.equal(mod.filterDockGesture('present_right', 'left'), 'present_right')
  assert.equal(mod.filterDockGesture('point_left', 'left'), 'neutral')
  assert.equal(mod.filterDockGesture('turn_left', 'left'), 'neutral')
  assert.equal(mod.filterDockGesture('neutral', 'left'), 'neutral')

  // Edge cases
  assert.equal(mod.filterDockGesture('', 'right'), 'neutral')
  assert.equal(mod.filterDockGesture('   ', 'right'), 'neutral')
  assert.equal(mod.filterDockGesture(null, 'right'), 'neutral')
}

function verifyPlaybackRouteGateAndQ1(mod) {
  assert.deepEqual([...mod.PLAYBACK_ASSET_KINDS], ['frame', 'clip', 'backdrop', 'desk', 'audio'])
  assert.equal(mod.PLAYBACK_ROUTE_PREFIX, '/api/avatar/playback')

  // Valid requests across all 5 playback asset kinds
  for (const kind of mod.PLAYBACK_ASSET_KINDS) {
    const res = mod.validatePlaybackRequest({
      enabled: true,
      deckOptIn: true,
      deckSlug: 'q3-board-review-2026',
      assetKind: kind,
      assetKey: `v1/${kind}_01.webp`,
    })
    assert.equal(res.allowed, true, `valid ${kind} request must be allowed`)
    assert.equal(res.status, 200)
    assert.equal(res.routePath, `/api/avatar/playback/q3-board-review-2026/${kind}/v1/${kind}_01.webp`)
    assert.equal(res.routePath.includes('/api/avatar/pack/'), false, 'must never expose raw pack URL')
  }

  // Valid request with an already-scoped playback rawUrl
  const resWithSafeUrl = mod.validatePlaybackRequest({
    enabled: true,
    deckOptIn: true,
    deckSlug: 'sales-deck-1',
    assetKind: 'frame',
    assetKey: 'neutral.png',
    rawUrl: '/api/avatar/playback/sales-deck-1/frame/neutral.png',
  })
  assert.equal(resWithSafeUrl.allowed, true)
  assert.equal(resWithSafeUrl.status, 200)

  // All denied requests must fail closed with identical uniform generic 404
  const deniedCases = [
    null,
    undefined,
    { enabled: false, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: false, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'ab', assetKind: 'frame', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'BadSlug', assetKind: 'frame', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: '-leading', assetKind: 'frame', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'a'.repeat(82), assetKind: 'frame', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'manifest', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'pack', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'FRAME', assetKey: 'neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: '../secret.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'a/../b.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'a\\b.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'a%2fb.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: '/neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'dir/' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'a//b.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'manifest.json' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'sub/manifest.json' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: '/api/avatar/pack/u-a/neutral.png' },
    { enabled: true, deckOptIn: true, deckSlug: 'deck-01', assetKind: 'frame', assetKey: 'api/avatar/pack/u-a/neutral.png' },
    {
      enabled: true,
      deckOptIn: true,
      deckSlug: 'deck-01',
      assetKind: 'frame',
      assetKey: 'neutral.png',
      rawUrl: '/api/avatar/pack/u-aaaaaaaaaaaaaaaaaaaaaaaaaa/neutral.png',
    },
    {
      enabled: true,
      deckOptIn: true,
      deckSlug: 'deck-01',
      assetKind: 'frame',
      assetKey: 'neutral.png',
      rawUrl: 'https://storage.example.com/private/neutral.png',
    },
    {
      enabled: true,
      deckOptIn: true,
      deckSlug: 'deck-01',
      assetKind: 'frame',
      assetKey: 'neutral.png',
      rawUrl: '/api/avatar/playback/deck-01/frame/manifest.json',
    },
  ]

  const expectedRefusal = JSON.stringify({
    allowed: false,
    status: 404,
    body: '{"error":"Not found"}',
  })
  for (const req of deniedCases) {
    const res = mod.validatePlaybackRequest(req)
    assert.equal(
      JSON.stringify(res),
      expectedRefusal,
      `denied request ${JSON.stringify(req)} must return exact uniform 404`,
    )
  }

  // CHIEF-UX Q1 ruling: exhaustive 2x2x2 truth table
  assert.deepEqual(
    plain(
      mod.resolveDeckPresenterMode({
        featureOn: false,
        deckPresentOptIn: true,
        narrationMasterOn: true,
        ownerPrimaryId: 'u-owner-1',
      }),
    ),
    { mode: 'none', companionId: null },
  )
  assert.deepEqual(
    plain(
      mod.resolveDeckPresenterMode({
        featureOn: false,
        deckPresentOptIn: false,
        narrationMasterOn: true,
        ownerPrimaryId: 'u-owner-1',
      }),
    ),
    { mode: 'none', companionId: null },
  )
  assert.deepEqual(
    plain(
      mod.resolveDeckPresenterMode({
        featureOn: true,
        deckPresentOptIn: true,
        narrationMasterOn: true,
        ownerPrimaryId: 'u-owner-1',
      }),
    ),
    { mode: 'owner_companion', companionId: 'u-owner-1' },
  )
  assert.deepEqual(
    plain(
      mod.resolveDeckPresenterMode({
        featureOn: true,
        deckPresentOptIn: false,
        narrationMasterOn: true,
        ownerPrimaryId: 'u-owner-1',
      }),
    ),
    { mode: 'stock_companion', companionId: 'felix' },
  )
  assert.deepEqual(
    plain(
      mod.resolveDeckPresenterMode({
        featureOn: true,
        deckPresentOptIn: true,
        narrationMasterOn: false,
        ownerPrimaryId: 'u-owner-1',
      }),
    ),
    { mode: 'none', companionId: null },
  )
  assert.deepEqual(
    plain(
      mod.resolveDeckPresenterMode({
        featureOn: true,
        deckPresentOptIn: false,
        narrationMasterOn: false,
        ownerPrimaryId: 'u-owner-1',
      }),
    ),
    { mode: 'none', companionId: null },
  )
  assert.deepEqual(plain(mod.resolveDeckPresenterMode(null)), { mode: 'none', companionId: null })
}

function verifyHelperFlagGate(sourceText) {
  const flag = 'NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED'
  const shell = 'NEXT_PUBLIC_STUDIO_V4_SHELL'
  const modOff = loadBareModule(sourceText, HELPER_REL, {})
  assert.equal(modOff.AVATAR_HELPER_PLAYER_FLAG, flag)
  assert.equal(modOff.AVATAR_HELPER_PLAYER_ENABLED, false, 'helper build-time flag must default OFF')
  assert.equal(modOff.avatarHelperPlayerOn({}), false)
  assert.equal(modOff.avatarHelperPlayerOn(null), false)
  assert.equal(modOff.avatarHelperPlayerOn(undefined), false)
  assert.equal(modOff.avatarHelperPlayerOn({ [flag]: 'true' }), false, 'flag without V4 shell must be OFF')
  assert.equal(modOff.avatarHelperPlayerOn({ [shell]: 'true' }), false)

  const badSpellings = [undefined, '', 'false', '0', '1', 'TRUE', 'True', 'yes', ' true', 'true ', 'on']
  for (const val of badSpellings) {
    assert.equal(modOff.avatarHelperPlayerOn({ [shell]: 'true', [flag]: val }), false)
    assert.equal(modOff.avatarHelperPlayerOn({ [shell]: val, [flag]: 'true' }), false)
  }
  assert.equal(modOff.avatarHelperPlayerOn({ [shell]: 'true', [flag]: 'true' }), true)
  const modOn = loadBareModule(sourceText, HELPER_REL, { [shell]: 'true', [flag]: 'true' })
  assert.equal(modOn.AVATAR_HELPER_PLAYER_ENABLED, true)
}

function verifyHelperVoices(mod) {
  assert.deepEqual([...mod.LIVE_ANSWER_VOICES], ['andrew', 'ava', 'alloy'])
  for (const v of ['andrew', 'ava', 'alloy']) {
    assert.equal(mod.canHelperSpeakVoice(v), true, `live voice "${v}" must be allowed`)
  }
  const disallowed = [
    'heart',
    'zephyr',
    'onyx',
    'nova',
    'shimmer',
    'echo',
    'fable',
    'Andrew',
    'AVA',
    'ALLOY',
    ' andrew',
    'alloy ',
    '',
    null,
    undefined,
    123,
    {},
  ]
  for (const v of disallowed) {
    assert.equal(
      mod.canHelperSpeakVoice(v),
      false,
      `non-live / narration-only voice ${JSON.stringify(v)} must yield 0 Listen buttons`,
    )
  }
}

function verifyHelperStateMachine(mod) {
  // 1. Gate OFF combinations -> strictly 'absent', zero mouth/audio, never invents answers
  const closedGates = [
    { enabled: false, deckAnswerOptIn: true, groundedQaEnabled: true },
    { enabled: true, deckAnswerOptIn: false, groundedQaEnabled: true },
    { enabled: true, deckAnswerOptIn: true, groundedQaEnabled: false },
    { enabled: false, deckAnswerOptIn: false, groundedQaEnabled: false },
  ]
  for (const gate of closedGates) {
    const s0 = mod.createHelperPlayerState(gate)
    assert.equal(s0.status, 'absent')
    assert.equal(s0.mouthMoving, false)
    assert.equal(s0.audioPlaying, false)
    assert.equal(s0.canListen, false)
    assert.equal(s0.answerText, '')

    const s1 = mod.reduceHelperPlayerState(s0, { type: 'question_submitted' })
    assert.equal(s1.status, 'absent')
    assert.equal(s1.mouthMoving, false)

    const s2 = mod.reduceHelperPlayerState(s1, {
      type: 'answer_received',
      grounded: true,
      refused: false,
      answerText: 'Q3 revenue grew 18%.',
    })
    assert.equal(s2.status, 'absent')
    assert.equal(s2.answerText, '')
    assert.equal(s2.audioPlaying, false)
  }

  // 2. Open gate lifecycle: idle -> thinking -> idle (NO AUTO-PLAY!) -> speaking -> idle (presenter stays paused)
  const openGate = { enabled: true, deckAnswerOptIn: true, groundedQaEnabled: true }
  const idle0 = mod.createHelperPlayerState(openGate)
  assert.equal(idle0.status, 'idle')
  assert.equal(idle0.mouthMoving, false)
  assert.equal(idle0.audioPlaying, false)

  const thinking = mod.reduceHelperPlayerState(idle0, { type: 'question_submitted' })
  assert.equal(thinking.status, 'thinking')
  assert.equal(thinking.mouthMoving, false, 'thinking must keep mouth closed')
  assert.equal(thinking.audioPlaying, false)
  assert.equal(thinking.canListen, false)

  // Answer received: NEVER auto-plays audio per AV-G7.7!
  const answered = mod.reduceHelperPlayerState(thinking, {
    type: 'answer_received',
    grounded: true,
    refused: false,
    answerText: 'Revenue reached $12M in Q3 on slide 4.',
  })
  assert.equal(answered.status, 'idle', 'answer_received must NEVER auto-play audio')
  assert.equal(answered.mouthMoving, false, 'mouth must stay closed before Listen press')
  assert.equal(answered.audioPlaying, false, 'audio must not auto-play on answer receipt')
  assert.equal(answered.grounded, true)
  assert.equal(answered.refused, false)
  assert.equal(answered.canListen, true)
  assert.equal(answered.answerText, 'Revenue reached $12M in Q3 on slide 4.')
  assert.equal(answered.pausePresenterNarration, false)

  // Narration-only voice ('heart', 'zephyr') must NOT speak and must yield 0 Listen buttons
  for (const narrationOnly of ['heart', 'zephyr']) {
    const blocked = mod.reduceHelperPlayerState(answered, {
      type: 'listen_pressed',
      voiceId: narrationOnly,
    })
    assert.equal(blocked.status, 'idle', `narration-only voice "${narrationOnly}" must not speak`)
    assert.equal(blocked.mouthMoving, false)
    assert.equal(blocked.audioPlaying, false)
    assert.equal(blocked.canListen, false, `narration-only voice "${narrationOnly}" -> 0 Listen buttons`)
    assert.equal(blocked.pausePresenterNarration, false)
  }

  // Answer received with narration-only voiceId upfront -> canListen = false
  const answeredNarrationOnly = mod.reduceHelperPlayerState(thinking, {
    type: 'answer_received',
    grounded: true,
    refused: false,
    answerText: 'Slide 2 covers regional margins.',
    voiceId: 'zephyr',
  })
  assert.equal(answeredNarrationOnly.status, 'idle')
  assert.equal(answeredNarrationOnly.canListen, false)

  // Listen pressed with live voice ('andrew', 'ava', 'alloy') -> speaking + pausePresenterNarration=true
  for (const voice of ['andrew', 'ava', 'alloy']) {
    const speaking = mod.reduceHelperPlayerState(answered, {
      type: 'listen_pressed',
      voiceId: voice,
    })
    assert.equal(speaking.status, 'speaking')
    assert.equal(speaking.mouthMoving, true)
    assert.equal(speaking.audioPlaying, true)
    assert.equal(speaking.activeVoiceId, voice)
    assert.equal(speaking.pausePresenterNarration, true, 'AV-G7.9: must pause presenter narration')

    // audio_ended -> idle, mouth closed, presenter narration STAYS paused (AV-G7.9)
    const afterEnd = mod.reduceHelperPlayerState(speaking, { type: 'audio_ended' })
    assert.equal(afterEnd.status, 'idle')
    assert.equal(afterEnd.mouthMoving, false)
    assert.equal(afterEnd.audioPlaying, false)
    assert.equal(afterEnd.activeVoiceId, null)
    assert.equal(afterEnd.pausePresenterNarration, true, 'AV-G7.9: presenter narration stays paused after audio_ended')

    // stop_pressed -> idle, mouth closed, presenter narration STAYS paused (AV-G7.9)
    const afterStop = mod.reduceHelperPlayerState(speaking, { type: 'stop_pressed' })
    assert.equal(afterStop.status, 'idle')
    assert.equal(afterStop.mouthMoving, false)
    assert.equal(afterStop.audioPlaying, false)
    assert.equal(afterStop.activeVoiceId, null)
    assert.equal(afterStop.pausePresenterNarration, true, 'AV-G7.9: presenter narration stays paused after stop_pressed')
  }

  // 3. Refused / ungrounded answers: canListen=false, plain refusal flag, ZERO invented text!
  const refusedCases = [
    { grounded: false, refused: false, answerText: 'Made up fact not in deck' },
    { grounded: true, refused: true, answerText: 'Refused payload' },
    { grounded: false, refused: true, answerText: '' },
    { grounded: true, refused: false, answerText: '   ' },
  ]
  for (const ev of refusedCases) {
    const r = mod.reduceHelperPlayerState(thinking, { type: 'answer_received', ...ev })
    assert.equal(r.status, 'idle')
    assert.equal(r.grounded, false)
    assert.equal(r.refused, true)
    assert.equal(r.canListen, false)
    assert.equal(r.answerText, '', 'refused/ungrounded answer must carry zero invented text')
    assert.equal(r.mouthMoving, false)
    assert.equal(r.audioPlaying, false)

    // Pressing listen on refused answer must stay idle and silent
    const listenRefused = mod.reduceHelperPlayerState(r, {
      type: 'listen_pressed',
      voiceId: 'andrew',
    })
    assert.equal(listenRefused.status, 'idle')
    assert.equal(listenRefused.mouthMoving, false)
    assert.equal(listenRefused.audioPlaying, false)
    assert.equal(listenRefused.canListen, false)
  }

  // 4. 'off' event while speaking -> cleanly resets to 'absent' with zero motion/audio/text
  const activeSpeaking = mod.reduceHelperPlayerState(answered, {
    type: 'listen_pressed',
    voiceId: 'ava',
  })
  const turnedOff = mod.reduceHelperPlayerState(activeSpeaking, { type: 'off' })
  assert.equal(turnedOff.status, 'absent')
  assert.equal(turnedOff.mouthMoving, false)
  assert.equal(turnedOff.audioPlaying, false)
  assert.equal(turnedOff.canListen, false)
  assert.equal(turnedOff.answerText, '')
}

function verifyCompanionArbitration(mod) {
  const cases = [
    {
      input: { presenterPlaying: false, helperSpeaking: false },
      expected: { presenterMotion: false, helperMotion: false, shouldPausePresenter: false },
    },
    {
      input: { presenterPlaying: true, helperSpeaking: false },
      expected: { presenterMotion: true, helperMotion: false, shouldPausePresenter: false },
    },
    {
      input: { presenterPlaying: false, helperSpeaking: true },
      expected: { presenterMotion: false, helperMotion: true, shouldPausePresenter: false },
    },
    {
      input: { presenterPlaying: true, helperSpeaking: true },
      expected: { presenterMotion: false, helperMotion: true, shouldPausePresenter: true },
    },
    {
      input: null,
      expected: { presenterMotion: false, helperMotion: false, shouldPausePresenter: false },
    },
  ]

  for (const { input, expected } of cases) {
    const out = plain(mod.coordinateActiveCompanion(input))
    assert.deepEqual(out, expected)
    assert.equal(
      out.presenterMotion && out.helperMotion,
      false,
      'AV-G7.9: presenterMotion && helperMotion must NEVER both be true (0 dual motion)',
    )
  }
}

function verifyAvG9Copy(helperMod) {
  assertNoForbiddenUserCopy(helperMod.HELPER_REFUSAL_COPY, 'HELPER_REFUSAL_COPY')
  assert.ok(helperMod.HELPER_REFUSAL_COPY.trim().length > 0, 'HELPER_REFUSAL_COPY must be non-empty')

  // Scan all single-quoted / double-quoted string literals in lib/avatar-helper-player.ts
  // excluding env flag names and JS typeof operands.
  const code = stripComments(HELPER_SOURCE)
  const literals = [...code.matchAll(/(["'])(?:\\.|(?!\1).)*\1/g)].map((m) => m[0].slice(1, -1))
  const allowedCodeTokens = new Set([
    'NEXT_PUBLIC_STUDIO_V4_SHELL',
    'NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED',
    'undefined',
    'string',
    'object',
    'number',
    'boolean',
    'true',
  ])
  for (const lit of literals) {
    if (allowedCodeTokens.has(lit) || lit.length === 0) continue
    assertNoForbiddenUserCopy(lit, `helper literal ${JSON.stringify(lit)}`)
  }
}

// ============================================================================================
// SECTION 1B: COMP-3 Server handler, thin route, and CF-S8 strip verifiers
// ============================================================================================

async function responseSignature(res) {
  const headers = [...res.headers.entries()]
    .map(([k, v]) => [k.toLowerCase(), v])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
  return JSON.stringify([res.status, headers, await res.text()])
}

const UNIFORM_404_SIG = JSON.stringify([
  404,
  [
    ['cache-control', 'private, no-store'],
    ['content-type', 'application/json'],
  ],
  '{"error":"Not found"}',
])

function verifyServerAndRouteHygiene(accessSource = ACCESS_SOURCE, routeSource = ROUTE_SOURCE) {
  for (const [rel, src] of [
    [ACCESS_REL, accessSource],
    [ROUTE_REL, routeSource],
  ]) {
    assert.equal(
      src.includes(MY_COMPANIONS_ENV_TOKEN),
      false,
      `${rel} must contain zero ${MY_COMPANIONS_ENV_TOKEN} references`,
    )
    const code = stripComments(src)
    assert.ok(!/\bconsole\s*\./.test(code), `${rel} must have zero console.* calls`)
    assert.ok(!/\bprisma\b/i.test(code), `${rel} must have zero Prisma references`)
    assert.ok(!/\bsupabase\b/i.test(code), `${rel} must have zero Supabase client references`)
    assert.ok(!/\breact\b/i.test(code), `${rel} must have zero React references`)
    assert.ok(!/\bwindow\b/.test(code), `${rel} must have zero window references`)
    assert.ok(!/\bdocument\b/.test(code), `${rel} must have zero document references`)
  }
  const accessCode = stripComments(accessSource)
  const accessImports = [...accessCode.matchAll(/\bimport\s+[\s\S]*?\bfrom\s+['"]([^'"]+)['"]/g)].map(
    (m) => m[1],
  )
  for (const spec of accessImports) {
    assert.equal(
      spec,
      '../avatar-tile-playback',
      `${ACCESS_REL} may only import relative ../avatar-tile-playback (found ${spec})`,
    )
  }
  const routeCode = stripComments(routeSource)
  assert.ok(routeCode.includes("export const dynamic = 'force-dynamic'"), 'route must be force-dynamic')
  assert.ok(routeCode.includes("export const runtime = 'nodejs'"), 'route must use nodejs runtime')
  for (const verb of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    assert.ok(
      new RegExp(`export\\s+async\\s+function\\s+${verb}\\b`).test(routeCode),
      `route must export ${verb}`,
    )
  }
}

async function verifyPlaybackAccessHandler(accessSource = ACCESS_SOURCE) {
  const mod = loadPlaybackAccessModule(accessSource, {})
  const ENV_ON = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: 'true',
  }
  const ENV_OFF = { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' }

  // 1. Flag OFF -> uniform 404 BEFORE resolveDeckGrant is ever touched
  let grantCalls = 0
  const offRes = await mod.handleAvatarPlayback(
    { method: 'GET', url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
    { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['neutral.webp'] },
    {
      env: ENV_OFF,
      resolveDeckGrant: async () => {
        grantCalls++
        return { optIn: true, assetUrl: async () => 'https://cdn.example.com/a.webp' }
      },
    },
  )
  assert.equal(await responseSignature(offRes), UNIFORM_404_SIG, 'flag-off must return uniform 404')
  assert.equal(grantCalls, 0, 'flag-off must NEVER call resolveDeckGrant')

  // 2. Non-GET/HEAD methods -> uniform 404 BEFORE resolveDeckGrant
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    grantCalls = 0
    const res = await mod.handleAvatarPlayback(
      { method, url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
      { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['neutral.webp'] },
      {
        env: ENV_ON,
        resolveDeckGrant: async () => {
          grantCalls++
          return { optIn: true, assetUrl: async () => 'https://cdn.example.com/a.webp' }
        },
      },
    )
    assert.equal(await responseSignature(res), UNIFORM_404_SIG, `${method} must return uniform 404`)
    assert.equal(grantCalls, 0, `${method} must fail closed before resolveDeckGrant`)
  }

  // 3. Invalid params / traversal / manifest / raw pack path -> uniform 404 BEFORE resolveDeckGrant
  const badParamCases = [
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/manifest/neutral.webp',
      params: { deckSlug: 'deck-01', assetKind: 'manifest', assetKey: ['neutral.webp'] },
    },
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/frame/manifest.json',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['manifest.json'] },
    },
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/frame/../secret.webp',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['..', 'secret.webp'] },
    },
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/frame/%2e%2e/secret.webp',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['secret.webp'] },
    },
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/frame/a\\b.webp',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['a\\b.webp'] },
    },
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/frame/a//b.webp',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['a', 'b.webp'] },
    },
    {
      url: 'https://deckster.example/api/avatar/pack/u-aaaaaaaaaaaaaaaaaaaaaaaaaa/neutral.webp',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['neutral.webp'] },
    },
    {
      url: 'https://deckster.example/api/avatar/playback/deck-01/frame/api/avatar/pack/x.webp',
      params: { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['api', 'avatar', 'pack', 'x.webp'] },
    },
  ]
  for (const tc of badParamCases) {
    grantCalls = 0
    const res = await mod.handleAvatarPlayback(
      { method: 'GET', url: tc.url },
      tc.params,
      {
        env: ENV_ON,
        resolveDeckGrant: async () => {
          grantCalls++
          return { optIn: true, assetUrl: async () => 'https://cdn.example.com/a.webp' }
        },
      },
    )
    assert.equal(await responseSignature(res), UNIFORM_404_SIG, `bad request ${tc.url} must return uniform 404`)
    assert.equal(grantCalls, 0, `bad request ${tc.url} must fail before resolveDeckGrant`)
  }

  // 4. Opt-in OFF / null grant / missing or unsafe minted URL -> uniform 404
  const badGrantCases = [
    async () => null,
    async () => ({ optIn: false, assetUrl: async () => 'https://cdn.example.com/a.webp' }),
    async () => ({ optIn: true }),
    async () => {
      throw new Error('grant store failed')
    },
    async () => ({ optIn: true, assetUrl: async () => null }),
    async () => ({
      optIn: true,
      assetUrl: async () => {
        throw new Error('signer failed')
      },
    }),
    async () => ({ optIn: true, assetUrl: async () => '/api/avatar/pack/u-test/neutral.webp' }),
    async () => ({ optIn: true, assetUrl: async () => 'https://cdn.example.com/api/avatar/pack/u-test/neutral.webp' }),
    async () => ({ optIn: true, assetUrl: async () => 'https://cdn.example.com/playback/manifest.json' }),
    async () => ({ optIn: true, assetUrl: async () => 'http://cdn.example.com/playback/neutral.webp' }),
    async () => ({ optIn: true, assetUrl: async () => 'javascript:alert(1)' }),
    async () => ({ optIn: true, assetUrl: async () => '//evil.example/neutral.webp' }),
    async () => ({ optIn: true, assetUrl: async () => 'https://user:pass@cdn.example.com/neutral.webp' }),
    async () => ({ optIn: true, assetUrl: async () => 'https://cdn.example.com/neutral.webp#frag' }),
    async () => ({ optIn: true, assetUrl: async () => '/private/neutral.webp' }),
  ]
  for (const resolver of badGrantCases) {
    const res = await mod.handleAvatarPlayback(
      { method: 'GET', url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
      { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['neutral.webp'] },
      { env: ENV_ON, resolveDeckGrant: resolver },
    )
    assert.equal(await responseSignature(res), UNIFORM_404_SIG, 'denied grant/url must return exact uniform 404')
  }

  // 5. Valid opted-in https:// AND /companions/ redirects for GET and HEAD
  for (const [method, targetUrl] of [
    ['GET', 'https://cdn.example.com/playback/deck-01/frame/neutral.webp?exp=123'],
    ['HEAD', '/companions/felix/neutral.webp'],
  ]) {
    const res = await mod.handleAvatarPlayback(
      { method, url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
      { deckSlug: 'deck-01', assetKind: 'frame', assetKey: ['neutral.webp'] },
      {
        env: ENV_ON,
        resolveDeckGrant: async (slug) => {
          assert.equal(slug, 'deck-01')
          return {
            optIn: true,
            companionId: 'opaque-internal-companion-id',
            assetUrl: async (kind, key) => {
              assert.equal(kind, 'frame')
              assert.equal(key, 'neutral.webp')
              return targetUrl
            },
          }
        },
      },
    )
    assert.equal(res.status, 302, `${method} opted-in request must return 302`)
    assert.equal(res.headers.get('location'), targetUrl)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
    const bodyText = await res.text()
    assert.equal(bodyText, '', '302 response body must be empty')
    const allHeaderText = [...res.headers.entries()].map(([k, v]) => `${k}:${v}`).join('\n')
    assert.equal(allHeaderText.includes('opaque-internal-companion-id'), false, 'must not leak companionId')
    assert.equal(allHeaderText.includes('/api/avatar/pack/'), false, 'must not leak raw pack URL')
  }

  // 6. resolvePlaybackGrantFromEnv: default fail-closed null + explicit optIn grant parsing
  assert.equal(await mod.resolvePlaybackGrantFromEnv({}, 'deck-01'), null)
  assert.equal(await mod.resolvePlaybackGrantFromEnv({ AVATAR_PLAYBACK_DECK_GRANTS: 'not-json' }, 'deck-01'), null)
  assert.equal(
    await mod.resolvePlaybackGrantFromEnv(
      { AVATAR_PLAYBACK_DECK_GRANTS: JSON.stringify({ 'deck-01': { optIn: false, assets: { 'frame/neutral.webp': '/companions/felix/neutral.webp' } } }) },
      'deck-01',
    ),
    null,
    'optIn:false must fail closed to null',
  )
  assert.equal(
    await mod.resolvePlaybackGrantFromEnv(
      { AVATAR_PLAYBACK_DECK_GRANTS: JSON.stringify({ 'deck-01': { optIn: true } }) },
      '__proto__',
    ),
    null,
  )
  const envGrant = await mod.resolvePlaybackGrantFromEnv(
    {
      AVATAR_PLAYBACK_DECK_GRANTS: JSON.stringify({
        'deck-01': {
          optIn: true,
          companionId: 'felix',
          assets: { 'frame/neutral.webp': '/companions/felix/neutral.webp' },
        },
      }),
    },
    'deck-01',
  )
  assert.ok(envGrant && envGrant.optIn === true)
  assert.equal(await envGrant.assetUrl('frame', 'neutral.webp'), '/companions/felix/neutral.webp')
  assert.equal(await envGrant.assetUrl('frame', 'missing.webp'), null)
}

async function verifyPlaybackRouteFile(routeSource = ROUTE_SOURCE) {
  const ctx = {
    params: Promise.resolve({
      deckSlug: 'deck-01',
      assetKind: 'frame',
      assetKey: ['neutral.webp'],
    }),
  }

  // Flag OFF: every exported HTTP verb returns exact uniform 404
  const routeOff = loadPlaybackRouteModule(routeSource, { NEXT_PUBLIC_STUDIO_V4_SHELL: 'true' })
  for (const verb of ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const res = await routeOff[verb](
      { method: verb, url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
      ctx,
    )
    assert.equal(await responseSignature(res), UNIFORM_404_SIG, `route ${verb} flag-off must return uniform 404`)
  }

  // Flag ON + opted-in env grant: GET/HEAD -> 302, POST..OPTIONS -> uniform 404
  const envOn = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED: 'true',
    AVATAR_PLAYBACK_DECK_GRANTS: JSON.stringify({
      'deck-01': {
        optIn: true,
        assets: { 'frame/neutral.webp': 'https://cdn.example.com/playback/deck-01/neutral.webp' },
      },
    }),
  }
  const routeOn = loadPlaybackRouteModule(routeSource, envOn)
  for (const verb of ['GET', 'HEAD']) {
    const res = await routeOn[verb](
      { method: verb, url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
      ctx,
    )
    assert.equal(res.status, 302, `route ${verb} opted-in must return 302`)
    assert.equal(res.headers.get('location'), 'https://cdn.example.com/playback/deck-01/neutral.webp')
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer')
  }
  for (const verb of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const res = await routeOn[verb](
      { method: verb, url: 'https://deckster.example/api/avatar/playback/deck-01/frame/neutral.webp' },
      ctx,
    )
    assert.equal(await responseSignature(res), UNIFORM_404_SIG, `route ${verb} must return uniform 404`)
  }
}

function verifyStripAndEnvRestore(
  envBlock = stripModule.AVATAR_COMP34_ENV_BLOCK,
  stripFn = stripModule.stripAvatarComp34,
) {
  const expectedScope = [
    ROUTE_REL,
    TILE_REL,
    HELPER_REL,
    ACCESS_REL,
    'scripts/test-studio-avatar-comp34.mjs',
    STRIP_REL,
    REGISTRY_REL,
    ENV_REL,
  ].sort()
  assert.deepEqual([...stripModule.AVATAR_COMP34_SCOPE_FILES].sort(), expectedScope)
  assert.ok(envBlock.endsWith('\n'), 'AVATAR_COMP34_ENV_BLOCK must end with trailing newline')
  assert.ok(
    envBlock.includes('NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED="false"\n'),
    'env block must default tile playback flag to "false"',
  )
  assert.ok(
    envBlock.includes('NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED="false"\n'),
    'env block must default helper player flag to "false"',
  )
  assert.equal(
    envBlock.includes(MY_COMPANIONS_ENV_TOKEN),
    false,
    'env block must never name MY_COMPANIONS',
  )
  assert.equal(stripFn('any/file.ts', 'hello'), 'hello')
  assert.equal(stripFn(ENV_REL, 42), 42, 'strip must return non-string inputs untouched')
  assert.equal(
    /^\s*import\s+/m.test(stripComments(STRIP_SOURCE)),
    false,
    'strip module must be plain node with zero import statements',
  )

  const peelLaterPeers = (rel, text, baseRegistry) => {
    const at = laterRegistry.LATER_STRIPS.indexOf(stripModule.stripAvatarComp34)
    const later = at === -1 ? [] : laterRegistry.LATER_STRIPS.slice(at + 1).reverse()
    return later.reduce((out, fn) => {
      if (fn === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)
      const next = typeof fn === 'function' ? fn(rel, out) : out
      return typeof next === 'string' ? next : out
    }, text)
  }
  const peelLaterEnvBlocks = (text) => {
    const at = laterRegistry.LATER_ENV_BLOCKS.indexOf(stripModule.AVATAR_COMP34_ENV_BLOCK)
    const later = at === -1 ? [] : laterRegistry.LATER_ENV_BLOCKS.slice(at + 1).reverse()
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

  // Verify byte-exact restoration of .env.example to base be881a84 via stripAvatarComp34 + stripLaterChanges (stack-safe for later peers)
  const baseEnv = execFileSync('git', ['show', 'be881a84:.env.example'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  const peeledEnvSource = peelLaterEnvBlocks(ENV_SOURCE)
  assert.equal(
    peeledEnvSource,
    `${baseEnv}\n${envBlock}`,
    '.env.example (peeled of later peers) must equal base be881a84 + blank line + AVATAR_COMP34_ENV_BLOCK',
  )
  const strippedEnvOnce = stripFn(ENV_REL, peeledEnvSource)
  const strippedEnvTwice = stripFn(ENV_REL, strippedEnvOnce)
  assert.equal(
    strippedEnvOnce,
    baseEnv,
    'stripAvatarComp34(.env.example) must restore .env.example byte-for-byte to be881a84',
  )
  assert.equal(
    strippedEnvTwice,
    baseEnv,
    'stripAvatarComp34(.env.example) must be idempotent',
  )
  assert.ok(
    laterRegistry.LATER_ENV_BLOCKS.includes(stripModule.AVATAR_COMP34_ENV_BLOCK),
    'LATER_ENV_BLOCKS must include AVATAR_COMP34_ENV_BLOCK',
  )
  assert.ok(
    laterRegistry.LATER_STRIPS.includes(stripModule.stripAvatarComp34),
    'LATER_STRIPS must include stripAvatarComp34',
  )
  for (const rel of expectedScope) {
    assert.ok(laterRegistry.LATER_CHANGE_FILES.has(rel), `LATER_CHANGE_FILES must include ${rel}`)
  }
  const strippedTwice = laterRegistry.stripLaterChanges(
    ENV_REL,
    laterRegistry.stripLaterChanges(ENV_REL, ENV_SOURCE),
  )
  const strippedOnce = laterRegistry.stripLaterChanges(ENV_REL, ENV_SOURCE)
  assert.equal(strippedTwice, strippedOnce, 'stripLaterChanges(.env.example) must be idempotent')
  assert.equal(
    strippedOnce.includes('NEXT_PUBLIC_STUDIO_AVATAR_TILE_PLAYBACK_ENABLED'),
    false,
    'stripLaterChanges must remove COMP-3 flag from .env.example',
  )
  assert.equal(
    strippedOnce.includes('NEXT_PUBLIC_STUDIO_AVATAR_HELPER_PLAYER_ENABLED'),
    false,
    'stripLaterChanges must remove COMP-4 flag from .env.example',
  )

  // Verify studio-later-changes.mjs only appended 3 marked OWNER-F tail lines over be881a84
  // and stripAvatarComp34 restores it byte-for-byte (idempotent, stack-safe for later peers)
  const baseRegistry = execFileSync('git', ['show', 'be881a84:scripts/studio-later-changes.mjs'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
  const peeledRegistrySource = peelLaterPeers(REGISTRY_REL, REGISTRY_SOURCE, baseRegistry)
  const strippedRegOnce = stripFn(REGISTRY_REL, peeledRegistrySource)
  const strippedRegTwice = stripFn(REGISTRY_REL, strippedRegOnce)
  assert.equal(
    strippedRegOnce,
    baseRegistry,
    'stripAvatarComp34(scripts/studio-later-changes.mjs) must restore registry byte-for-byte to be881a84',
  )
  assert.equal(
    strippedRegTwice,
    baseRegistry,
    'stripAvatarComp34(scripts/studio-later-changes.mjs) must be idempotent',
  )
  const baseLines = baseRegistry.split('\n')
  const nowLines = peeledRegistrySource.split('\n')
  assert.equal(nowLines.length - baseLines.length, 3, 'registry (peeled of later peers) must gain exactly 3 tail lines')
  const addedRegistryLines = nowLines.filter((line) => !baseLines.includes(line))
  assert.equal(addedRegistryLines.length, 3)
  for (const line of addedRegistryLines) {
    assert.ok(
      line.includes('studio-avatar-comp34-strip.mjs') && line.includes('// LATER-CHANGE: OWNER-F,'),
      `added registry line must be marked LATER-CHANGE: OWNER-F: ${line}`,
    )
  }
}

// ============================================================================================
// SECTION 1: Main quantitative verification suite
// ============================================================================================

const tileMod = loadBareModule(TILE_SOURCE, TILE_REL, {})
const helperMod = loadBareModule(HELPER_SOURCE, HELPER_REL, {})

await check('1.1 COMP-3 static hygiene (import-free, zero console/DOM/React/MY_COMPANIONS)', () => {
  verifyStaticHygiene(TILE_SOURCE, TILE_REL)
})
await check('1.2 COMP-4 static hygiene (import-free, zero console/DOM/React/MY_COMPANIONS)', () => {
  verifyStaticHygiene(HELPER_SOURCE, HELPER_REL)
})
await check('1.3 AV-G9.1 zero user-facing forbidden words across COMP-3 & COMP-4', () => {
  verifyAvG9Copy(helperMod)
})
await check('1.4 COMP-3 server access + route static hygiene (zero console/Prisma/Supabase/MY_COMPANIONS)', () => {
  verifyServerAndRouteHygiene()
})
await check('2.1 COMP-3 default-OFF flag gate (exact "true" + V4 shell)', () => {
  verifyTileFlagGate(TILE_SOURCE)
})
await check('2.2 AV-G10 / AV-G10.6 tile bounds (240x135, 160x90..480x270), slide ratios (12.5%/8.3%/25%), chip <= 220x56', () => {
  verifyTileBoundsAndClamping(tileMod)
})
await check('2.3 AV-G4.1 & AV-G10.5 seated clay desk framing geometry across all valid tile sizes', () => {
  verifyTileSettingGeometry(tileMod)
})
await check('2.4 AV-G3.7 directional gesture allowlist (0 screen-right gestures in right-docked tile)', () => {
  verifyDockGestureFilter(tileMod)
})
await check('2.5 AV-G6.11 playback-only asset gate + raw pack 404 blocking + CHIEF-UX Q1 ruling', () => {
  verifyPlaybackRouteGateAndQ1(tileMod)
})
await check('2.6 AV-G6.11 server handleAvatarPlayback + resolvePlaybackGrantFromEnv (fail-closed 404 & safe 302)', async () => {
  await verifyPlaybackAccessHandler()
})
await check('2.7 AV-G6.11 thin Next.js route /api/avatar/playback/[deckSlug]/[assetKind]/[...assetKey]', async () => {
  await verifyPlaybackRouteFile()
})
await check('3.1 COMP-4 default-OFF flag gate (exact "true" + V4 shell)', () => {
  verifyHelperFlagGate(HELPER_SOURCE)
})
await check('3.2 AV-G7.7 live answer voices allowlist (andrew/ava/alloy only; 0 Listen for heart/zephyr)', () => {
  verifyHelperVoices(helperMod)
})
await check('3.3 AV-G7.7/G7.8/G7.9 helper state machine (no auto-play, refusal safety, pause persistence)', () => {
  verifyHelperStateMachine(helperMod)
})
await check('3.4 AV-G7.9 single-companion arbitration (0 simultaneous moving companions)', () => {
  verifyCompanionArbitration(helperMod)
})
await check('4.1 CF-S8 strip + registry + byte-exact .env.example restoration to be881a84', () => {
  verifyStripAndEnvRestore()
})

// ============================================================================================
// SECTION 2: Deliberate mutant suite (26 mutants across COMP-3, COMP-4, server, route & strip)
// ============================================================================================

await mutant('M01 COMP-3 flag drops V4 shell requirement', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    "      env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&\n      env[AVATAR_TILE_PLAYBACK_FLAG] === 'true',",
    "      env[AVATAR_TILE_PLAYBACK_FLAG] === 'true',",
  )
  verifyTileFlagGate(mutated)
})

await mutant('M02 COMP-3 TILE_MAX_SIZE width inflated beyond 480', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'export const TILE_MAX_SIZE: Readonly<TileSize> = Object.freeze({ width: 480, height: 270 })',
    'export const TILE_MAX_SIZE: Readonly<TileSize> = Object.freeze({ width: 520, height: 293 })',
  )
  verifyTileBoundsAndClamping(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M03 COMP-3 clampTileSize skips huge-dimension fallback', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    '    rawW > MAX_SANE_INPUT_DIMENSION ||\n    rawH > MAX_SANE_INPUT_DIMENSION\n  ) {\n    return { width: bounds.defaultSize.width, height: bounds.defaultSize.height }',
    '    false\n  ) {\n    return { width: bounds.defaultSize.width, height: bounds.defaultSize.height }',
  )
  verifyTileBoundsAndClamping(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M04 COMP-3 deskTopY pushed outside 70..80% band', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'const deskTopY = Math.round(height * 0.78)',
    'const deskTopY = Math.round(height * 0.62)',
  )
  verifyTileSettingGeometry(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M05 COMP-3 chest crop exposed above deskTopY', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'const figureBottomY = deskTopY + Math.max(2, Math.round(height * 0.04))',
    'const figureBottomY = deskTopY - Math.max(2, Math.round(height * 0.04))',
  )
  verifyTileSettingGeometry(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M06 COMP-3 shoulderMarginX drops below 8% floor', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'const shoulderMarginX = Math.max(1, Math.round(width * 0.1))',
    'const shoulderMarginX = Math.max(1, Math.round(width * 0.04))',
  )
  verifyTileSettingGeometry(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M07 COMP-3 right-dock tile leaks screen-right gestures', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    "    if (SCREEN_RIGHT_CLIP_RE.test(trimmed) || SCREEN_RIGHT_CAMEL_RE.test(trimmed)) {\n      return 'neutral'\n    }",
    '    if (false) { return trimmed }',
  )
  verifyDockGestureFilter(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M08 COMP-3 validatePlaybackRequest leaks raw /api/avatar/pack/ URL', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    "      lowerUrl.includes(RAW_PACK_PREFIX) ||\n      lowerUrl.includes('manifest.json') ||",
    "      lowerUrl.includes('manifest.json') ||",
  )
  const mutated2 = swapOnce(
    mutated,
    "    if (input.rawUrl.length > 0 && !input.rawUrl.startsWith(`${PLAYBACK_ROUTE_PREFIX}/`)) {\n      return uniformRefusal()\n    }",
    '    if (false) { return uniformRefusal() }',
  )
  verifyPlaybackRouteGateAndQ1(loadBareModule(mutated2, TILE_REL, {}))
})

await mutant('M09 COMP-3 isSafeAssetKey permits manifest.json', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    "  if (lower.includes('manifest.json')) return false",
    '  if (false) return false',
  )
  verifyPlaybackRouteGateAndQ1(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M10 COMP-3 Q1 ruling drops stock_companion felix when deckPresentOptIn=false', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    "  return { mode: 'stock_companion', companionId: STOCK_PRESENTER_COMPANION_ID }\n}",
    "  return { mode: 'none', companionId: null }\n}",
  )
  verifyPlaybackRouteGateAndQ1(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M11 COMP-4 flag drops V4 shell requirement', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    "      env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' &&\n      env[AVATAR_HELPER_PLAYER_FLAG] === 'true',",
    "      env[AVATAR_HELPER_PLAYER_FLAG] === 'true',",
  )
  verifyHelperFlagGate(mutated)
})

await mutant('M12 COMP-4 narration-only voice heart sneaks into LIVE_ANSWER_VOICES', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    "export const LIVE_ANSWER_VOICES = ['andrew', 'ava', 'alloy'] as const",
    "export const LIVE_ANSWER_VOICES = ['andrew', 'ava', 'alloy', 'heart'] as const",
  )
  verifyHelperVoices(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M13 COMP-4 answer_received auto-plays audio (violates AV-G7.7)', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    "      return {\n        status: 'idle',\n        mouthMoving: false,\n        audioPlaying: false,\n        grounded: true,\n        refused: false,\n        canListen: voiceAllowed,",
    "      return {\n        status: 'speaking',\n        mouthMoving: true,\n        audioPlaying: true,\n        grounded: true,\n        refused: false,\n        canListen: voiceAllowed,",
  )
  verifyHelperStateMachine(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M14 COMP-4 refused answer leaks invented text & enables Listen', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    "          grounded: false,\n          refused: true,\n          canListen: false,\n          answerText: '',",
    "          grounded: false,\n          refused: true,\n          canListen: true,\n          answerText: trimmed,",
  )
  verifyHelperStateMachine(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M15 COMP-4 listen_pressed forgets pausePresenterNarration=true (violates AV-G7.9)', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    '        activeVoiceId: event.voiceId,\n        pausePresenterNarration: true,',
    '        activeVoiceId: event.voiceId,\n        pausePresenterNarration: false,',
  )
  verifyHelperStateMachine(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M16 COMP-4 audio_ended auto-resumes presenter narration (violates AV-G7.9)', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    '        activeVoiceId: null,\n        pausePresenterNarration: state.pausePresenterNarration,\n      }\n    }\n\n    default:',
    '        activeVoiceId: null,\n        pausePresenterNarration: false,\n      }\n    }\n\n    default:',
  )
  verifyHelperStateMachine(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M17 COMP-4 coordinateActiveCompanion allows dual motion (presenterMotion && helperMotion)', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    '    return {\n      presenterMotion: false,\n      helperMotion: true,\n      shouldPausePresenter: presenterPlaying,\n    }',
    '    return {\n      presenterMotion: presenterPlaying,\n      helperMotion: true,\n      shouldPausePresenter: false,\n    }',
  )
  verifyCompanionArbitration(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M18 AV-G9.1 forbidden jargon injected into HELPER_REFUSAL_COPY', () => {
  const mutated = swapOnce(
    HELPER_SOURCE,
    "export const HELPER_REFUSAL_COPY = 'This deck does not cover that.'",
    "export const HELPER_REFUSAL_COPY = 'AI avatar model could not find that.'",
  )
  verifyAvG9Copy(loadBareModule(mutated, HELPER_REL, {}))
})

await mutant('M19 COMP-3 server touches resolveDeckGrant even when flag is OFF', async () => {
  const mutated = swapOnce(
    ACCESS_SOURCE,
    '  if (!deps || !avatarTilePlaybackOn(deps.env)) {\n    return playbackNotFound()\n  }',
    '  if (deps?.resolveDeckGrant) { await deps.resolveDeckGrant(params.deckSlug) }\n  if (!deps || !avatarTilePlaybackOn(deps.env)) {\n    return playbackNotFound()\n  }',
  )
  await verifyPlaybackAccessHandler(mutated)
})

await mutant('M20 COMP-3 server allows POST method', async () => {
  const mutated = swapOnce(
    ACCESS_SOURCE,
    "  return method === 'GET' || method === 'HEAD'",
    "  return method === 'GET' || method === 'HEAD' || method === 'POST'",
  )
  await verifyPlaybackAccessHandler(mutated)
})

await mutant('M21 COMP-3 server serves deck when grant.optIn is false', async () => {
  const mutated = swapOnce(
    ACCESS_SOURCE,
    "  if (!grant || grant.optIn !== true || typeof grant.assetUrl !== 'function') {",
    "  if (!grant || typeof grant.assetUrl !== 'function') {",
  )
  await verifyPlaybackAccessHandler(mutated)
})

await mutant('M22 COMP-3 server allows /api/avatar/pack/ in minted redirect URL', async () => {
  const mutated = swapOnce(
    ACCESS_SOURCE,
    "    lower.includes(RAW_PACK_MARKER) ||\n    lower.includes('manifest.json') ||",
    "    lower.includes('manifest.json') ||",
  )
  const mutated2 = swapOnce(
    mutated,
    "    parsedPathLower.includes(RAW_PACK_MARKER) ||\n    parsedPathLower.includes('manifest.json') ||",
    "    parsedPathLower.includes('manifest.json') ||",
  )
  await verifyPlaybackAccessHandler(mutated2)
})

await mutant('M23 COMP-3 server drops Referrer-Policy: no-referrer on 302 redirect', async () => {
  const mutated = swapOnce(
    ACCESS_SOURCE,
    "      'Referrer-Policy': 'no-referrer',",
    "      'Referrer-Policy': 'origin',",
  )
  await verifyPlaybackAccessHandler(mutated)
})

await mutant('M24 COMP-3 resolvePlaybackGrantFromEnv fails open when optIn is false', async () => {
  const mutated = swapOnce(
    ACCESS_SOURCE,
    '  if (record.optIn !== true) {\n    return null\n  }',
    '  if (false) {\n    return null\n  }',
  )
  await verifyPlaybackAccessHandler(mutated)
})

await mutant('M25 COMP-3 route drops force-dynamic export', () => {
  const mutated = swapOnce(
    ROUTE_SOURCE,
    "export const dynamic = 'force-dynamic'",
    "export const dynamic = 'auto'",
  )
  verifyServerAndRouteHygiene(ACCESS_SOURCE, mutated)
})

await mutant('M26 CF-S8 env block drops trailing newline', () => {
  verifyStripAndEnvRestore(stripModule.AVATAR_COMP34_ENV_BLOCK.replace(/\n$/, ''))
})

await mutant('M27 CF-S8 stripAvatarComp34 skips stripping scripts/studio-later-changes.mjs', () => {
  const mutated = swapOnce(
    STRIP_SOURCE,
    "  if (rel === 'scripts/studio-later-changes.mjs') {",
    "  if (false && rel === 'scripts/studio-later-changes.mjs') {",
  )
  const mod = loadBareModule(mutated, 'studio-avatar-comp34-strip.ts', {})
  verifyStripAndEnvRestore(stripModule.AVATAR_COMP34_ENV_BLOCK, mod.stripAvatarComp34)
})

await mutant('M28 CF-S8 stripAvatarComp34 skips stripping .env.example', () => {
  const mutated = swapOnce(
    STRIP_SOURCE,
    "  if (rel === '.env.example') {",
    "  if (false && rel === '.env.example') {",
  )
  const mod = loadBareModule(mutated, 'studio-avatar-comp34-strip.ts', {})
  verifyStripAndEnvRestore(stripModule.AVATAR_COMP34_ENV_BLOCK, mod.stripAvatarComp34)
})

await mutant('M29 AV-G10.6 TILE_DEFAULT_SIZE reverted to old 320x180', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'export const TILE_DEFAULT_SIZE: Readonly<TileSize> = Object.freeze({ width: 240, height: 135 })',
    'export const TILE_DEFAULT_SIZE: Readonly<TileSize> = Object.freeze({ width: 320, height: 180 })',
  )
  verifyTileBoundsAndClamping(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M30 AV-G10.6 TILE_MIN_SIZE reverted to old 200x112', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'export const TILE_MIN_SIZE: Readonly<TileSize> = Object.freeze({ width: 160, height: 90 })',
    'export const TILE_MIN_SIZE: Readonly<TileSize> = Object.freeze({ width: 200, height: 112 })',
  )
  verifyTileBoundsAndClamping(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M31 AV-G10.6 TILE_DEFAULT_WIDTH_RATIO inflated from 0.125 to 0.167', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'export const TILE_DEFAULT_WIDTH_RATIO = 0.125',
    'export const TILE_DEFAULT_WIDTH_RATIO = 0.167',
  )
  verifyTileBoundsAndClamping(loadBareModule(mutated, TILE_REL, {}))
})

await mutant('M32 AV-G10.6 TILE_MAX_WIDTH_RATIO inflated above 0.25', () => {
  const mutated = swapOnce(
    TILE_SOURCE,
    'export const TILE_MAX_WIDTH_RATIO = 0.25',
    'export const TILE_MAX_WIDTH_RATIO = 0.3',
  )
  verifyTileBoundsAndClamping(loadBareModule(mutated, TILE_REL, {}))
})

// ---- Summary --------------------------------------------------------------------------------

console.log(
  `\nSUMMARY: checks ${checksPassed}/${checksPassed + checksFailed.length} passed, mutants ${mutantsCaught}/${mutantsCaught + mutantsMissed.length} caught`,
)
if (checksFailed.length > 0 || mutantsMissed.length > 0) {
  process.exit(1)
}
