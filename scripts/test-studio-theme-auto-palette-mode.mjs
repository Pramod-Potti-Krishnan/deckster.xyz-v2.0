#!/usr/bin/env node
/**
 * OWNER-G Studio Theme Auto + Palette Mode Verification Suite (S0800-THU Deck 2).
 * Flag: NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED (exact "true", default OFF).
 *
 * Offline plain Node (AST extraction + transpile + vm on real sources; zero network, zero browser).
 * Run: node scripts/test-studio-theme-auto-palette-mode.mjs
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import vm from "node:vm"
import { createRequire } from "node:module"
import { execFileSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import {
  STUDIO_THEME_AUTO_PALETTE_MODE_BASE_COMMIT,
  STUDIO_THEME_AUTO_PALETTE_MODE_ENV_BLOCK,
  STUDIO_THEME_AUTO_PALETTE_MODE_SCOPE_FILES,
  stripStudioThemeAutoPaletteMode,
} from "./studio-theme-auto-palette-mode-strip.mjs"
import { LATER_CHANGE_FILES, LATER_ENV_BLOCKS, LATER_STRIPS, stripLaterChanges } from "./studio-later-changes.mjs"
import { stripStudioRow5ServerAuth } from "./studio-row5-server-auth-strip.mjs" // ROW5-SERVER-AUTH

const root = path.resolve(fileURLToPath(new URL("../", import.meta.url)))
const nodeRequire = createRequire(path.join(root, "package.json"))
const read = (rel) => stripStudioRow5ServerAuth(rel, fs.readFileSync(path.join(root, rel), "utf8")) // ROW5-SERVER-AUTH
const git = (...args) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "pipe"],
  })

const FLAG = "NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED"
const DARK_FLAG = "NEXT_PUBLIC_THEME_DARK_MODE_ENABLED"
const PERSIST_FLAG = "NEXT_PUBLIC_STUDIO_THEME_DARK_PERSIST"
const FONT_FLAG = "NEXT_PUBLIC_THEME_FONT_SELECTION_ENABLED"
const PAGE = "app/builder/page.tsx"
const RESTORE = "lib/studio-theme-restore.ts"
const DARK_LIB = "lib/studio-theme-dark-toggle.ts"
const BUILDER_LIB = "lib/theme-builder.ts"
const FONTS_LIB = "lib/theme-fonts.ts"

const plain = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v))
let passed = 0
let mutantsCaught = 0

function check(label, fn) {
  fn()
  passed++
  console.log(`PASS ${label}`)
}

function compileTs(fileName, source) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
    },
  })
  const errs = (out.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errs.length, 0, `${fileName} compiles cleanly`)
  return out.outputText
}

function createWorld({ env = {}, overrides = {} } = {}) {
  const cache = new Map()
  const localFile = (spec, from) => {
    const base = spec.startsWith("@/")
      ? spec.slice(2)
      : spec.startsWith("./")
        ? path.posix.join(path.posix.dirname(from), spec.slice(2))
        : null
    if (base === null) return null
    for (const ext of [".ts", ".tsx"]) {
      const candidate = base + ext
      if (candidate in overrides || fs.existsSync(path.join(root, candidate))) return candidate
    }
    return null
  }
  const load = (rel) => {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const src = rel in overrides ? overrides[rel] : read(rel)
    const req = (spec) => {
      const local = localFile(spec, rel)
      if (local) return load(local)
      return nodeRequire(spec)
    }
    vm.runInNewContext(
      compileTs(rel, src),
      { module: mod, exports: mod.exports, require: req, process: { env: { ...env } }, console },
      { filename: rel }
    )
    return mod.exports
  }
  return { load }
}

/** Extract top-level functions from app/builder/page.tsx by AST and run in a controlled vm scope. */
function loadPageThemeFunctions({ pageSource = read(PAGE), env = {}, storageMap = new Map() } = {}) {
  const sf = ts.createSourceFile(PAGE, pageSource, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TSX)
  const wanted = new Set([
    "getBuilderSessionOptionsKey",
    "normalizeStoredBuildThemeSelection",
    "normalizeStoredTemplate",
    "normalizeStoredBuildThemeProfile",
    "stableStringifyRecord",
    "buildThemeSelectionsEqual",
    "buildThemeProfileMatchesSelection",
    "readBuilderSessionOptions",
    "writeBuilderSessionOptions",
  ])
  const pieces = ["const BUILDER_SESSION_OPTIONS_VERSION = 2;"]
  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name && wanted.has(stmt.name.text)) {
      pieces.push(stmt.getText(sf))
    }
  }
  pieces.push(`module.exports = { ${[...wanted].join(", ")} };`)

  const world = createWorld({ env })
  const darkMod = world.load(DARK_LIB)
  const fontsMod = world.load(FONTS_LIB)

  const mod = { exports: {} }
  const fakeWindow = {
    sessionStorage: {
      getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
      setItem: (k, v) => storageMap.set(k, String(v)),
      removeItem: (k) => storageMap.delete(k),
    },
  }
  vm.runInNewContext(
    compileTs("page-extracted.ts", pieces.join("\n\n")),
    {
      module: mod,
      exports: mod.exports,
      process: { env: { ...env } },
      window: fakeWindow,
      presetPaletteModeField: darkMod.presetPaletteModeField,
      themeFontFields: fontsMod.themeFontFields,
      themeFontsEqual: fontsMod.themeFontsEqual,
    },
    { filename: "page-extracted.ts" }
  )
  return mod.exports
}

function runCoreSuite({ pageSource = read(PAGE), restoreSource = read(RESTORE) } = {}) {
  // 1. Flag OFF (every non-"true" spelling): exact baseline parity
  const basePageSource = git("show", `${STUDIO_THEME_AUTO_PALETTE_MODE_BASE_COMMIT}:${PAGE}`)
  const baseRestoreSource = git("show", `${STUDIO_THEME_AUTO_PALETTE_MODE_BASE_COMMIT}:${RESTORE}`)
  const OFF_ENVS = [
    {},
    { [FLAG]: "" },
    { [FLAG]: "false" },
    { [FLAG]: "1" },
    { [FLAG]: "TRUE" },
    { [FLAG]: " true" },
    { [FLAG]: "true " },
  ]
  const corpus = [
    { mode: "auto" },
    { mode: "auto", palette_mode: "dark" },
    { mode: "auto", palette_mode: "light" },
    { mode: "auto", palette_mode: "both" },
    { mode: "auto", palette_mode: "dark", font_family: "Inter" },
    { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" },
    { mode: "preset", palette_mode: "dark" },
    { mode: "custom", palette_mode: "dark" },
  ]

  for (const offEnv of OFF_ENVS) {
    const env = { ...offEnv, [DARK_FLAG]: "true", [PERSIST_FLAG]: "true", [FONT_FLAG]: "true" }
    const curPage = loadPageThemeFunctions({ pageSource, env })
    const basePage = loadPageThemeFunctions({ pageSource: basePageSource, env })
    const curRestore = createWorld({ env, overrides: { [RESTORE]: restoreSource } }).load(RESTORE)
    const baseRestore = createWorld({ env, overrides: { [RESTORE]: baseRestoreSource } }).load(RESTORE)

    for (const item of corpus) {
      assert.deepEqual(
        plain(curPage.normalizeStoredBuildThemeSelection(item)),
        plain(basePage.normalizeStoredBuildThemeSelection(item)),
        `OFF ${JSON.stringify(offEnv)}: normalizeStoredBuildThemeSelection parity`
      )
      assert.deepEqual(
        plain(curRestore.restoredThemeSelection(item)),
        plain(baseRestore.restoredThemeSelection(item)),
        `OFF ${JSON.stringify(offEnv)}: restoredThemeSelection parity`
      )
      assert.deepEqual(
        plain(curRestore.restoredAdoptedSelection({ request_id: "restore:s1:req-1", theme: item, applied: true })),
        plain(baseRestore.restoredAdoptedSelection({ request_id: "restore:s1:req-1", theme: item, applied: true })),
        `OFF ${JSON.stringify(offEnv)}: restoredAdoptedSelection parity`
      )
    }

    assert.equal(
      curPage.buildThemeSelectionsEqual({ mode: "auto", palette_mode: "dark" }, { mode: "auto" }),
      basePage.buildThemeSelectionsEqual({ mode: "auto", palette_mode: "dark" }, { mode: "auto" }),
      `OFF ${JSON.stringify(offEnv)}: buildThemeSelectionsEqual auto parity`
    )
    assert.equal(
      curPage.buildThemeSelectionsEqual(
        { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" },
        { mode: "preset", preset_id: "modern_blue" }
      ),
      basePage.buildThemeSelectionsEqual(
        { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" },
        { mode: "preset", preset_id: "modern_blue" }
      ),
      `OFF ${JSON.stringify(offEnv)}: buildThemeSelectionsEqual preset parity`
    )
  }

  // 2. Flag ON: storage round-trip (normalizeStoredBuildThemeSelection + read/writeBuilderSessionOptions)
  const ON_ENV = { [FLAG]: "true", [DARK_FLAG]: "true", [PERSIST_FLAG]: "true", [FONT_FLAG]: "true" }
  const storageMap = new Map()
  const pageOn = loadPageThemeFunctions({ pageSource, env: ON_ENV, storageMap })

  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "auto", palette_mode: "dark" })),
    { mode: "auto", palette_mode: "dark" },
    "ON: auto + dark preserved"
  )
  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "auto", palette_mode: "light" })),
    { mode: "auto", palette_mode: "light" },
    "ON: auto + light preserved"
  )
  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "auto", palette_mode: "both" })),
    { mode: "auto" },
    "ON: 'both' never preserved on auto"
  )
  assert.deepEqual(
    plain(
      pageOn.normalizeStoredBuildThemeSelection({
        mode: "auto",
        palette_mode: "dark",
        font_family: "Inter",
        font_family_heading: "Poppins",
      })
    ),
    { mode: "auto", palette_mode: "dark", font_family: "Inter", font_family_heading: "Poppins" },
    "ON: auto + dark + fonts preserved"
  )
  // Fallback from invalid preset / empty custom also preserves valid palette_mode + fonts (never 'both')
  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "preset", palette_mode: "dark", font_family: "Lato" })),
    { mode: "auto", palette_mode: "dark", font_family: "Lato" }
  )
  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "preset", palette_mode: "both" })),
    { mode: "auto" }
  )
  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "custom", palette_mode: "dark", font_family: "Roboto" })),
    { mode: "auto", palette_mode: "dark", font_family: "Roboto" }
  )
  assert.deepEqual(
    plain(pageOn.normalizeStoredBuildThemeSelection({ mode: "custom", palette_mode: "both" })),
    { mode: "auto" }
  )

  // Full sessionStorage write -> read round-trip
  pageOn.writeBuilderSessionOptions("u1", "s1", null, { mode: "auto", palette_mode: "dark", font_family: "Inter" }, null)
  const restoredOpts = pageOn.readBuilderSessionOptions("u1", "s1")
  assert.deepEqual(plain(restoredOpts.buildThemeSelection), {
    mode: "auto",
    palette_mode: "dark",
    font_family: "Inter",
  })

  // 3. Flag ON: Director theme restore round-trip (`restoredThemeSelection`, `restoredAdoptedSelection`, `restoredThemeSync`)
  const restoreWorld = createWorld({ env: ON_ENV, overrides: { [RESTORE]: restoreSource } })
  const restoreOn = restoreWorld.load(RESTORE)
  const builderLib = restoreWorld.load(BUILDER_LIB)

  assert.deepEqual(
    plain(restoreOn.restoredThemeSelection({ mode: "auto", palette_mode: "dark" })),
    { mode: "auto", palette_mode: "dark" }
  )
  assert.deepEqual(
    plain(restoreOn.restoredThemeSelection({ mode: "auto", palette_mode: "light" })),
    { mode: "auto", palette_mode: "light" }
  )
  assert.deepEqual(
    plain(restoreOn.restoredThemeSelection({ mode: "auto", palette_mode: "both" })),
    { mode: "auto" },
    "ON: restore never keeps 'both' on auto"
  )
  assert.deepEqual(
    plain(restoreOn.restoredThemeSelection({ mode: "auto", palette_mode: "dark", font_family: "Inter" })),
    { mode: "auto", palette_mode: "dark", font_family: "Inter" }
  )
  // Non-never-picked restore keeps auto + dark
  const adoptedPick = restoreOn.restoredAdoptedSelection({
    request_id: "restore:s1:req-99",
    presentation_id: "p1",
    theme: { mode: "auto", palette_mode: "dark" },
    applied: true,
  })
  assert.deepEqual(plain(adoptedPick), { mode: "auto", palette_mode: "dark" })
  // Never-picked (:none) still yields bare { mode: 'auto' }
  const adoptedNone = restoreOn.restoredAdoptedSelection({
    request_id: "restore:s1:none",
    presentation_id: "p1",
    theme: { mode: "auto", palette_mode: "dark" },
    applied: true,
  })
  assert.deepEqual(plain(adoptedNone), { mode: "auto" })

  // Fingerprint distinguishes auto+dark from auto and matches restoredThemeSync
  const fpAuto = builderLib.themeSelectionFingerprint({ mode: "auto" })
  const fpAutoDark = builderLib.themeSelectionFingerprint({ mode: "auto", palette_mode: "dark" })
  assert.notEqual(fpAutoDark, fpAuto)
  const syncState = restoreOn.restoredThemeSync(
    { request_id: "restore:s1:req-99", presentation_id: "p1", applied: true },
    adoptedPick
  )
  assert.equal(syncState.themeFingerprint, fpAutoDark)

  // 4. Flag ON: buildThemeSelectionsEqual (auto + preset)
  assert.equal(pageOn.buildThemeSelectionsEqual({ mode: "auto", palette_mode: "dark" }, { mode: "auto" }), false)
  assert.equal(
    pageOn.buildThemeSelectionsEqual({ mode: "auto", palette_mode: "dark" }, { mode: "auto", palette_mode: "light" }),
    false
  )
  assert.equal(pageOn.buildThemeSelectionsEqual({ mode: "auto", palette_mode: "light" }, { mode: "auto" }), true)
  assert.equal(
    pageOn.buildThemeSelectionsEqual({ mode: "auto", palette_mode: "dark" }, { mode: "auto", palette_mode: "dark" }),
    true
  )
  assert.equal(
    pageOn.buildThemeSelectionsEqual({ mode: "auto", font_family: "Inter" }, { mode: "auto", font_family: "Lato" }),
    false
  )
  assert.equal(
    pageOn.buildThemeSelectionsEqual(
      { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" },
      { mode: "preset", preset_id: "modern_blue" }
    ),
    false
  )
  assert.equal(
    pageOn.buildThemeSelectionsEqual(
      { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" },
      { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" }
    ),
    true
  )
  assert.equal(
    pageOn.buildThemeSelectionsEqual(
      { mode: "preset", preset_id: "modern_blue", palette_mode: "light" },
      { mode: "preset", preset_id: "modern_blue" }
    ),
    true
  )

  // 5. carryPaletteMode with auto+dark
  const darkLib = restoreWorld.load(DARK_LIB)
  assert.deepEqual(
    plain(darkLib.carryPaletteMode({ mode: "auto", palette_mode: "dark" }, { mode: "auto" }, true)),
    { mode: "auto", palette_mode: "dark" },
    "carryPaletteMode preserves explicit auto + dark"
  )
  assert.deepEqual(
    plain(darkLib.carryPaletteMode({ mode: "preset", preset_id: "modern_blue" }, { mode: "auto", palette_mode: "dark" }, true)),
    { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" },
    "carryPaletteMode carries dark from auto+dark onto quick-picked preset"
  )
  assert.deepEqual(
    plain(darkLib.carryPaletteMode({ mode: "auto" }, { mode: "preset", preset_id: "modern_blue", palette_mode: "dark" }, true)),
    { mode: "auto" },
    "bare auto remains a reset"
  )

  // 6. Standard-theme hydration guard in app/builder/page.tsx
  assert.ok(
    pageSource.includes(
      "if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (buildThemeSelection.palette_mode === 'light' || buildThemeSelection.palette_mode === 'dark')) return"
    ),
    "standard-theme hydration skips explicit auto palette_mode when flag ON"
  )
  assert.ok(
    pageSource.includes(
      "if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (buildThemeSelectionRef.current.palette_mode === 'light' || buildThemeSelectionRef.current.palette_mode === 'dark')) return"
    ),
    "async standard-theme hydration callback re-checks ref palette_mode when flag ON"
  )
}

check("1. Core suite: flag OFF exact parity + flag ON storage, restore, equality, fingerprint, carryPaletteMode & hydration guard", () => {
  runCoreSuite()
})

check("2. Strip, registry, .env.example & scope checks", () => {
  assert.ok(LATER_STRIPS.includes(stripStudioThemeAutoPaletteMode), "registered in LATER_STRIPS")
  assert.ok(LATER_ENV_BLOCKS.includes(STUDIO_THEME_AUTO_PALETTE_MODE_ENV_BLOCK), "registered in LATER_ENV_BLOCKS")
  for (const rel of STUDIO_THEME_AUTO_PALETTE_MODE_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} in LATER_CHANGE_FILES`)
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists`)
  }
  const peelLaterPeers = (rel, text) => {
    const at = LATER_STRIPS.indexOf(stripStudioThemeAutoPaletteMode)
    const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
    return later.reduce((out, strip) => {
      const next = typeof strip === "function" ? strip(rel, out) : out
      return typeof next === "string" ? next : out
    }, text)
  }
  const TAUGHT_PROOFS = new Set(["scripts/test-studio-theme-dark-toggle.mjs"])
  const modified = [PAGE, RESTORE, ".env.example", "scripts/studio-later-changes.mjs", ...TAUGHT_PROOFS]
  for (const rel of modified) {
    const cur = peelLaterPeers(rel, read(rel))
    const base = git("show", `${STUDIO_THEME_AUTO_PALETTE_MODE_BASE_COMMIT}:${rel}`)
    const stripped = stripStudioThemeAutoPaletteMode(rel, cur)
    assert.equal(stripped, base, `${rel}: strip restores base byte-for-byte`)
    assert.equal(stripStudioThemeAutoPaletteMode(rel, stripped), base, `${rel}: strip is idempotent`)
    if (TAUGHT_PROOFS.has(rel)) {
      assert.equal(stripLaterChanges(rel, stripped), stripLaterChanges(rel, base), `${rel}: taught proof matches base`)
    } else {
      assert.equal(stripLaterChanges(rel, read(rel)), stripLaterChanges(rel, base), `${rel}: stripLaterChanges matches base`)
    }
  }
  const envText = read(".env.example")
  assert.ok(envText.includes("\n" + STUDIO_THEME_AUTO_PALETTE_MODE_ENV_BLOCK), ".env.example includes flag block")
  assert.ok(envText.includes(`${FLAG}="false"`))
})

check("3. Mutants: every deliberately broken copy is caught", () => {
  const curPage = read(PAGE)
  const curRestore = read(RESTORE)
  const mutants = [
    [
      "normalize drops palette_mode on auto",
      {
        pageSource: curPage.replace(
          "  if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE\n    return { mode: 'auto', ...(raw.palette_mode === 'light' || raw.palette_mode === 'dark' ? { palette_mode: raw.palette_mode } : {}), ...themeFontFields(raw) } // STUDIO-THEME-AUTO-PALETTE-MODE\n  } // STUDIO-THEME-AUTO-PALETTE-MODE",
          "  if (false) {}"
        ),
      },
    ],
    [
      "normalize allows 'both' on auto",
      {
        pageSource: curPage.replaceAll(
          "raw.palette_mode === 'light' || raw.palette_mode === 'dark' ? { palette_mode: raw.palette_mode } : {}",
          "raw.palette_mode ? { palette_mode: raw.palette_mode } : {}"
        ),
      },
    ],
    [
      "restore drops palette_mode on auto",
      {
        restoreSource: curRestore.replace(
          "if (theme.mode === 'auto' && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (theme.palette_mode === 'light' || theme.palette_mode === 'dark'))",
          "if (false)"
        ),
      },
    ],
    [
      "buildThemeSelectionsEqual ignores auto palette_mode",
      {
        pageSource: curPage.replace(
          "if (a.mode === 'auto') return (a.palette_mode || 'light') === (b.palette_mode || 'light') && themeFontsEqual(a, b) // STUDIO-THEME-AUTO-PALETTE-MODE",
          "if (a.mode === 'auto') return themeFontsEqual(a, b)"
        ),
      },
    ],
    [
      "buildThemeSelectionsEqual ignores auto fonts",
      {
        pageSource: curPage.replace(
          "if (a.mode === 'auto') return (a.palette_mode || 'light') === (b.palette_mode || 'light') && themeFontsEqual(a, b) // STUDIO-THEME-AUTO-PALETTE-MODE",
          "if (a.mode === 'auto') return (a.palette_mode || 'light') === (b.palette_mode || 'light')"
        ),
      },
    ],
    [
      "buildThemeSelectionsEqual ignores preset palette_mode",
      {
        pageSource: curPage.replace(
          "if (a.mode === 'preset') return a.preset_id === b.preset_id && (a.palette_mode || 'light') === (b.palette_mode || 'light') && themeFontsEqual(a, b) // STUDIO-THEME-AUTO-PALETTE-MODE",
          "if (a.mode === 'preset') return a.preset_id === b.preset_id && themeFontsEqual(a, b)"
        ),
      },
    ],
    [
      "loose flag spelling 'TRUE' accepted",
      {
        restoreSource: curRestore.replace(
          "process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true'",
          "String(process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED).toLowerCase() === 'true'"
        ),
      },
    ],
    [
      "standard-theme hydration guard removed",
      {
        pageSource: curPage.replace(
          "if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true' && (buildThemeSelection.palette_mode === 'light' || buildThemeSelection.palette_mode === 'dark')) return",
          "if (false) return"
        ),
      },
    ],
  ]

  for (const [name, overrides] of mutants) {
    if (overrides.pageSource) assert.notEqual(overrides.pageSource, curPage, `mutant applies: ${name}`)
    if (overrides.restoreSource) assert.notEqual(overrides.restoreSource, curRestore, `mutant applies: ${name}`)
    let caught = false
    try {
      runCoreSuite(overrides)
    } catch (err) {
      if (err?.code === "ERR_ASSERTION") caught = true
      else throw err
    }
    assert.equal(caught, true, `MUTANT SURVIVED: ${name}`)
    mutantsCaught++
    console.log(`  CAUGHT mutant: ${name}`)
  }
})

console.log(`\ntest-studio-theme-auto-palette-mode: ${passed} checks passed, 0 failed; ${mutantsCaught}/8 mutants caught.`)
