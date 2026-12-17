// OWNER-G (PR #675 reload-restore follow-up): proof that NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED
// preserves { mode: 'auto', palette_mode: 'dark' | 'light' } across ALL 3 Director reload-restore paths:
//   Path 1: app/builder/page.tsx (!selection -> null/unusable theme)
//   Path 2: lib/studio-theme-restore.ts (restoredAdoptedSelection) + app/builder/page.tsx (restore:<sid>:none)
//   Path 3: lib/studio-theme-own-choice.ts (isDirectorAutoDefault -> themeOwnChoiceRestore on resolved Auto + palette_mode)
// Run: node scripts/test-studio-theme-auto-palette-mode-reload.mjs   (plain node, offline, zero network)

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'
import { LATER_CHANGE_FILES, LATER_STRIPS } from './studio-later-changes.mjs'
import {
  STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT,
  STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_REGISTRY_LINES,
  STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_SCOPE_FILES,
  stripStudioThemeAutoPaletteModeReload,
} from './studio-theme-auto-palette-mode-reload-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const plain = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

const PAGE_REL = 'app/builder/page.tsx'
const RESTORE_REL = 'lib/studio-theme-restore.ts'
const OWN_CHOICE_REL = 'lib/studio-theme-own-choice.ts'
const FLAG = 'NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED'

function peelLaterPeers(rel, text, baseRegistry) {
  const at = LATER_STRIPS.indexOf(stripStudioThemeAutoPaletteModeReload)
  const later = at === -1 ? [] : LATER_STRIPS.slice(at + 1).reverse()
  return later.reduce((out, strip) => {
    if (strip === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseRegistry)
    const next = typeof strip === 'function' ? strip(rel, out) : out
    return typeof next === 'string' ? next : out
  }, text)
}

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile error: ${errors.map(e => ts.flattenDiagnosticMessageText(e.messageText, ' ')).join('; ')}`)
  return out.outputText
}

function makeFakeStorage() {
  const map = new Map()
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(String(k), String(v)) },
    removeItem: k => { map.delete(k) },
    clear: () => { map.clear() },
  }
}

function loadThemeModules({ env = {}, texts = {}, sessionStorage = makeFakeStorage() } = {}) {
  const cache = new Map()
  const load = rel => {
    if (cache.has(rel)) return cache.get(rel).exports
    const mod = { exports: {} }
    cache.set(rel, mod)
    const src = rel in texts ? texts[rel] : read(rel)
    const req = spec => {
      if (spec === '@/lib/theme-builder') return load('lib/theme-builder.ts')
      if (spec === '@/lib/theme-fonts') return load('lib/theme-fonts.ts')
      if (spec === '@/lib/studio-theme-dark-toggle') return load('lib/studio-theme-dark-toggle.ts')
      if (spec === '@/lib/studio-theme-own-choice' || spec === './studio-theme-own-choice') return load(OWN_CHOICE_REL)
      if (spec === '@/lib/studio-theme-restore' || spec === './studio-theme-restore') return load(RESTORE_REL)
      throw new Error(`unexpected require(${spec}) from ${rel}`)
    }
    vm.runInNewContext(
      compileTs(src, rel),
      { module: mod, exports: mod.exports, require: req, process: { env: { ...env } }, sessionStorage, Object, Array, String, Number, Boolean, JSON, Map, Set, RegExp },
      { filename: rel },
    )
    return mod.exports
  }
  return {
    restore: load(RESTORE_REL),
    ownChoice: load(OWN_CHOICE_REL),
    sessionStorage,
  }
}

/** Extract and execute the REAL observeThemeRestoreFrame body from app/builder/page.tsx. */
function runObserveThemeRestoreFrame({ pageSource = read(PAGE_REL), restoreSource = read(RESTORE_REL), ownChoiceSource = read(OWN_CHOICE_REL), env = {}, initialSelection, ownChoiceRecord, frame, sessionId = '2f6192f5' }) {
  const startMarker = 'const observeThemeRestoreFrame = useCallback((message: DirectorMessage): boolean => {'
  const endMarker = '}, [clearThemeSyncTimeout, commitThemeRestoreGate, commitThemeSync])'
  const startIdx = pageSource.indexOf(startMarker)
  const endIdx = pageSource.indexOf(endMarker, startIdx)
  assert.ok(startIdx > 0 && endIdx > startIdx, 'located observeThemeRestoreFrame in app/builder/page.tsx')
  const bodyTs = pageSource.slice(startIdx + startMarker.length, endIdx)
  const wrapperTs = `export function runFrame(ctx: any, message: any): boolean {\n  const { advanceThemeRestoreGate, themeRestoreGateRef, themeRestoreSessionRef, commitThemeRestoreGate, themeSelectionChangedLocallyRef, themeOwnChoiceRestore, buildThemeSelectionRef, restoredAdoptedSelection, restoredThemeSync, clearThemeSyncTimeout, latestThemeSyncRequestRef, latestThemeSyncKeyRef, commitThemeSync, setActiveBuildThemeProfile, setBuildThemeSelection, buildThemeProfileMatchesSelection } = ctx;\n${bodyTs}\n}`

  const ss = makeFakeStorage()
  const { restore, ownChoice } = loadThemeModules({
    env,
    texts: { [RESTORE_REL]: restoreSource, [OWN_CHOICE_REL]: ownChoiceSource },
    sessionStorage: ss,
  })
  if (ownChoiceRecord) ownChoice.recordOwnThemeChoice(sessionId, ownChoiceRecord)

  let currentSelection = plain(initialSelection)
  const buildThemeSelectionRef = { current: plain(initialSelection) }
  const committedSyncs = []
  let activeProfile = { id: 'std-1' }

  const ctx = {
    advanceThemeRestoreGate: restore.advanceThemeRestoreGate,
    themeRestoreGateRef: { current: restore.themeRestoreGateFor(sessionId) },
    themeRestoreSessionRef: { current: sessionId },
    commitThemeRestoreGate: next => { ctx.themeRestoreGateRef.current = next },
    themeSelectionChangedLocallyRef: { current: false },
    themeOwnChoiceRestore: ownChoice.themeOwnChoiceRestore,
    buildThemeSelectionRef,
    restoredAdoptedSelection: restore.restoredAdoptedSelection,
    restoredThemeSync: restore.restoredThemeSync,
    clearThemeSyncTimeout: () => {},
    latestThemeSyncRequestRef: { current: null },
    latestThemeSyncKeyRef: { current: null },
    commitThemeSync: s => { committedSyncs.push(plain(s)) },
    setActiveBuildThemeProfile: next => { activeProfile = typeof next === 'function' ? next(activeProfile) : next },
    setBuildThemeSelection: next => {
      currentSelection = typeof next === 'function' ? next(currentSelection) : next
      buildThemeSelectionRef.current = currentSelection
    },
    buildThemeProfileMatchesSelection: () => false,
  }

  const mod = { exports: {} }
  vm.runInNewContext(
    compileTs(wrapperTs, 'observeThemeRestoreFrame.ts'),
    { module: mod, exports: mod.exports, process: { env: { ...env } }, Object, Array, String, Number, Boolean, JSON },
    { filename: 'observeThemeRestoreFrame.ts' },
  )
  const consumed = mod.exports.runFrame(ctx, frame)
  return { consumed, selection: plain(currentSelection), committedSyncs, activeProfile }
}

let passed = 0
let failed = 0
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed++
    console.error(`FAIL ${label}\n     ${String(err?.stack ?? err).split('\n').slice(0, 8).join('\n     ')}`)
  }
}

const ON_ENV = {
  [FLAG]: 'true',
  NEXT_PUBLIC_STUDIO_THEME_OWN_CHOICE: 'true',
  NEXT_PUBLIC_THEME_DARK_MODE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_THEME_DARK_PERSIST: 'true',
}
const OFF_ENV = {
  NEXT_PUBLIC_STUDIO_THEME_OWN_CHOICE: 'true',
  NEXT_PUBLIC_THEME_DARK_MODE_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_THEME_DARK_PERSIST: 'true',
}

// ============================================================================
// Core suite (reused by all mutants!)
// ============================================================================
function runCoreSuite({ pageSource = read(PAGE_REL), restoreSource = read(RESTORE_REL), ownChoiceSource = read(OWN_CHOICE_REL) } = {}) {
  const sid = '2f6192f5'
  const darkAuto = { mode: 'auto', palette_mode: 'dark' }
  const lightAuto = { mode: 'auto', palette_mode: 'light' }

  // --- Path 1: !selection (Director sends theme: null) ---
  {
    const frameNull = {
      type: 'theme_sync',
      session_id: sid,
      payload: { status: 'restored', request_id: `restore:${sid}:none`, presentation_id: 'pres-1', theme: null, applied: false, desired_status: null },
    }
    const offRes = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: OFF_ENV, initialSelection: darkAuto, frame: frameNull, sessionId: sid })
    assert.deepEqual(offRes.selection, { mode: 'auto' }, 'Path 1 OFF: baseline resets to bare auto')

    const onDark = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: ON_ENV, initialSelection: darkAuto, frame: frameNull, sessionId: sid })
    assert.deepEqual(onDark.selection, darkAuto, 'Path 1 ON: preserves { mode: auto, palette_mode: dark } when theme: null')

    const onLight = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: ON_ENV, initialSelection: lightAuto, frame: frameNull, sessionId: sid })
    assert.deepEqual(onLight.selection, lightAuto, 'Path 1 ON: preserves { mode: auto, palette_mode: light } when theme: null')

    // Invalid palette_mode ('both') or preset still resets to bare auto
    const onBoth = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: ON_ENV, initialSelection: { mode: 'auto', palette_mode: 'both' }, frame: frameNull, sessionId: sid })
    assert.deepEqual(onBoth.selection, { mode: 'auto' }, 'Path 1 ON: palette_mode=both still resets to bare auto')
  }

  // --- Path 2: restore:<sid>:none (lib restoredAdoptedSelection + page :829) ---
  {
    const noneDefaultPayload = {
      status: 'restored',
      request_id: `restore:${sid}:none`,
      presentation_id: 'pres-1',
      theme: { mode: 'preset', preset_id: 'corporate_light' },
      applied: true,
      desired_status: null,
    }
    const noneAutoDarkPayload = {
      status: 'restored',
      request_id: `restore:${sid}:none`,
      presentation_id: 'pres-1',
      theme: { mode: 'auto', palette_mode: 'dark' },
      applied: true,
      desired_status: null,
    }
    const { restore: rOff } = loadThemeModules({ env: OFF_ENV, texts: { [RESTORE_REL]: restoreSource } })
    const { restore: rOn } = loadThemeModules({ env: ON_ENV, texts: { [RESTORE_REL]: restoreSource } })

    assert.deepEqual(plain(rOff.restoredAdoptedSelection(noneDefaultPayload, darkAuto)), { mode: 'auto' }, 'Path 2 lib OFF: :none returns bare auto')
    assert.deepEqual(plain(rOff.restoredAdoptedSelection(noneAutoDarkPayload)), { mode: 'auto' }, 'Path 2 lib OFF: :none strips palette_mode on auto')
    assert.deepEqual(plain(rOn.restoredAdoptedSelection(noneAutoDarkPayload)), { mode: 'auto' }, 'Path 2 lib ON: 1-arg :none without held still yields bare auto')
    assert.deepEqual(plain(rOn.restoredAdoptedSelection(noneDefaultPayload, darkAuto)), darkAuto, 'Path 2 lib ON: :none preserves held { mode: auto, palette_mode: dark }')
    assert.deepEqual(plain(rOn.restoredAdoptedSelection(noneDefaultPayload, lightAuto)), lightAuto, 'Path 2 lib ON: :none preserves held { mode: auto, palette_mode: light }')
    assert.deepEqual(plain(rOn.restoredAdoptedSelection(noneDefaultPayload, { mode: 'auto' })), { mode: 'auto' }, 'Path 2 lib ON: :none with bare auto held stays bare auto')
    assert.deepEqual(plain(rOn.restoredAdoptedSelection(noneDefaultPayload, { mode: 'auto', palette_mode: 'both' })), { mode: 'auto' }, 'Path 2 lib ON: :none rejects held palette_mode=both')

    // Full page observeThemeRestoreFrame on restore:<sid>:none with held Auto+Dark
    const frameNone = { type: 'theme_sync', session_id: sid, payload: noneDefaultPayload }
    const offPageNone = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: OFF_ENV, initialSelection: darkAuto, frame: frameNone, sessionId: sid })
    assert.deepEqual(offPageNone.selection, { mode: 'auto' }, 'Path 2 page OFF: :none resets to bare auto')

    const onPageNone = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: ON_ENV, initialSelection: darkAuto, frame: frameNone, sessionId: sid })
    assert.deepEqual(onPageNone.selection, darkAuto, 'Path 2 page ON: :none preserves held { mode: auto, palette_mode: dark }')
    assert.equal(onPageNone.committedSyncs.length, 1, 'Path 2 page ON: commits settled theme sync for preserved dark auto')

    // Genuine pick from another tab (NOT :none) still adopts the other tab's preset!
    const frameOtherTab = {
      type: 'theme_sync',
      session_id: sid,
      payload: { status: 'restored', request_id: `restore:${sid}:req-other-tab`, presentation_id: 'pres-1', theme: { mode: 'preset', preset_id: 'gilded_noir', palette_mode: 'dark' }, applied: true, desired_status: 'applied' },
    }
    const onOtherTab = runObserveThemeRestoreFrame({ pageSource, restoreSource, ownChoiceSource, env: ON_ENV, initialSelection: darkAuto, ownChoiceRecord: darkAuto, frame: frameOtherTab, sessionId: sid })
    assert.deepEqual(onOtherTab.selection, { mode: 'preset', preset_id: 'gilded_noir', palette_mode: 'dark' }, 'Path 2/3 ON: another tab genuine preset pick is still adopted')
  }

  // --- Path 3: isDirectorAutoDefault + themeOwnChoiceRestore on resolved Auto with palette_mode ---
  {
    const resolvedDarkAuto = { mode: 'preset', preset_id: 'corporate_light', palette_mode: 'dark' }
    const resolvedLightAuto = { mode: 'preset', preset_id: 'corporate_light', palette_mode: 'light' }
    const resolvedInvalidPalette = { mode: 'preset', preset_id: 'corporate_light', palette_mode: 'both' }
    const resolvedWithOverrides = { mode: 'preset', preset_id: 'corporate_light', palette_mode: 'dark', color_overrides: { accent: '#112233' } }

    const { ownChoice: ocOff } = loadThemeModules({ env: OFF_ENV, texts: { [OWN_CHOICE_REL]: ownChoiceSource } })
    const { ownChoice: ocOn } = loadThemeModules({ env: ON_ENV, texts: { [OWN_CHOICE_REL]: ownChoiceSource } })

    assert.equal(ocOff.isDirectorAutoDefault(resolvedDarkAuto), false, 'Path 3 OFF: rejects palette_mode on corporate_light')
    assert.equal(ocOn.isDirectorAutoDefault(resolvedDarkAuto), true, 'Path 3 ON: accepts palette_mode=dark on corporate_light')
    assert.equal(ocOn.isDirectorAutoDefault(resolvedLightAuto), true, 'Path 3 ON: accepts palette_mode=light on corporate_light')
    assert.equal(ocOn.isDirectorAutoDefault(resolvedInvalidPalette), false, 'Path 3 ON: rejects palette_mode=both')
    assert.equal(ocOn.isDirectorAutoDefault(resolvedWithOverrides), false, 'Path 3 ON: rejects color_overrides')

    // Full page observeThemeRestoreFrame: user applied Auto+Dark -> Director sends restore:<sid>:<uuid> with corporate_light + palette_mode:dark
    const frameResolved = {
      type: 'theme_sync',
      session_id: sid,
      payload: {
        status: 'restored',
        request_id: `restore:${sid}:uuid-apply-dark`,
        presentation_id: 'pres-1',
        theme: resolvedDarkAuto,
        applied: true,
        desired_status: 'applied',
      },
    }
    const offResolved = runObserveThemeRestoreFrame({
      pageSource, restoreSource, ownChoiceSource,
      env: OFF_ENV,
      initialSelection: darkAuto,
      ownChoiceRecord: darkAuto,
      frame: frameResolved,
      sessionId: sid,
    })
    assert.deepEqual(offResolved.selection, resolvedDarkAuto, 'Path 3 page OFF: adopts corporate_light preset (baseline bug)')

    const onResolved = runObserveThemeRestoreFrame({
      pageSource, restoreSource, ownChoiceSource,
      env: ON_ENV,
      initialSelection: darkAuto,
      ownChoiceRecord: darkAuto,
      frame: frameResolved,
      sessionId: sid,
    })
    assert.deepEqual(onResolved.selection, darkAuto, 'Path 3 page ON: keeps held { mode: auto, palette_mode: dark } without locking Corporate Light')
    assert.equal(onResolved.committedSyncs.length, 1, 'Path 3 page ON: commits settled theme sync')
  }

  // Flag strictness: '1' / 'TRUE' must behave as OFF
  for (const loose of ['1', 'TRUE', 'false']) {
    const looseEnv = { ...OFF_ENV, [FLAG]: loose }
    const { ownChoice } = loadThemeModules({ env: looseEnv, texts: { [OWN_CHOICE_REL]: ownChoiceSource } })
    assert.equal(ownChoice.isDirectorAutoDefault({ mode: 'preset', preset_id: 'corporate_light', palette_mode: 'dark' }), false, `flag=${loose} must stay OFF`)
  }

  // Sync ref update in sessionStorage restore effect (eliminates render-commit race)
  assert.ok(
    pageSource.includes("if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') buildThemeSelectionRef.current = stored.buildThemeSelection"),
    'sessionStorage restore effect syncs buildThemeSelectionRef.current when flag ON',
  )
}

await check('1. All 3 reload-restore paths (OFF parity vs ON preserves Auto palette_mode across !selection, :none, and resolved Auto)', () => runCoreSuite())

// ============================================================================
// 2. Strip identity, registry registration & ownership fence
// ============================================================================
await check('2. Strip restores all modified files byte-for-byte to BASE_COMMIT, registry registered, F-owned files untouched', () => {
  assert.equal(STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT, 'c3ffacd8edb0aa54f5ea39288ff604cf7ab67de5')
  assert.equal(STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_REGISTRY_LINES.length, 2)
  assert.ok(LATER_STRIPS.includes(stripStudioThemeAutoPaletteModeReload))
  for (const rel of STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} in LATER_CHANGE_FILES`)
    assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists`)
  }

  const gitShow = rel => git('show', `${STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT}:${rel}`)
  for (const rel of [PAGE_REL, RESTORE_REL, OWN_CHOICE_REL, 'scripts/studio-later-changes.mjs', 'scripts/test-studio-theme-dark-toggle.mjs']) {
    const base = gitShow(rel)
    const peeled = peelLaterPeers(rel, read(rel), base)
    const stripped = stripStudioThemeAutoPaletteModeReload(rel, peeled)
    assert.equal(stripped, base, `${rel} restores byte-for-byte to ${STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT}`)
    assert.equal(stripStudioThemeAutoPaletteModeReload(rel, stripped), stripped, `${rel} strip is idempotent`)
  }

  const diffFiles = new Set([
    ...git('diff', '--name-only', STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_BASE_COMMIT).split('\n').filter(Boolean),
    ...git('ls-files', '--others', '--exclude-standard').split('\n').filter(Boolean),
  ])
  const unregistered = [...diffFiles].filter(f => !LATER_CHANGE_FILES.has(f))
  assert.deepEqual(unregistered, [], `unexpected unregistered files: ${unregistered.join(', ')}`)
  for (const f of STUDIO_THEME_AUTO_PALETTE_MODE_RELOAD_SCOPE_FILES) {
    assert.ok(!f.startsWith('app/api/avatar/'), `must not touch F-owned ${f}`)
    assert.ok(f !== 'prisma/schema.prisma' && f !== 'package.json' && f !== 'pnpm-lock.yaml' && f !== '.env.example', `must not touch ${f}`)
  }
})

// ============================================================================
// 3. 10 deliberate mutants across all 3 paths (ALL must be caught!)
// ============================================================================
const pageSrc = read(PAGE_REL)
const restoreSrc = read(RESTORE_REL)
const ownSrc = read(OWN_CHOICE_REL)
const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['M1: Path 1 ignores flag OFF (runs unconditionally)', () => runCoreSuite({ pageSource: mutateOnce(pageSrc, "if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD\n        setBuildThemeSelection(current => (current.mode === 'auto'", "if (true) { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD\n        setBuildThemeSelection(current => (current.mode === 'auto'", 'M1') })],
  ['M2: Path 1 allows palette_mode=both on !selection', () => runCoreSuite({ pageSource: mutateOnce(pageSrc, "(current.palette_mode === 'light' || current.palette_mode === 'dark') && Object.keys(current).every", "(current.palette_mode === 'light' || current.palette_mode === 'dark' || current.palette_mode === 'both') && Object.keys(current).every", 'M2') })],
  ['M3: Path 1 guard removed (stomps Auto+Dark on theme:null)', () => runCoreSuite({ pageSource: mutateOnce(pageSrc, "if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD\n        setBuildThemeSelection(current => (current.mode === 'auto'", "if (false) { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD\n        setBuildThemeSelection(current => (current.mode === 'auto'", 'M3') })],
  ['M4: sessionStorage restore effect drops buildThemeSelectionRef.current sync', () => runCoreSuite({ pageSource: mutateOnce(pageSrc, "if (process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') buildThemeSelectionRef.current = stored.buildThemeSelection // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD", "// removed", 'M4') })],
  ['M5: Path 2 lib drops held Auto+Dark preservation on :none', () => runCoreSuite({ restoreSource: mutateOnce(restoreSrc, "if (held?.mode === 'auto' && (held.palette_mode === 'light' || held.palette_mode === 'dark')) return { mode: 'auto', palette_mode: held.palette_mode, ...themeFontFields(held) }", "if (false) return { mode: 'auto' }", 'M5') })],
  ['M6: Path 2 lib runs when flag OFF', () => runCoreSuite({ restoreSource: mutateOnce(restoreSrc, "if (isNeverPickedRestore(payload) && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true')", "if (isNeverPickedRestore(payload))", 'M6') })],
  ['M7: Path 2 page drops preserved Auto+Dark branch on :none', () => runCoreSuite({ pageSource: mutateOnce(pageSrc, "const preserved = restoredAdoptedSelection(restore, buildThemeSelectionRef.current)", "const preserved = null", 'M7') })],
  ['M8: Path 3 own-choice drops palette_mode allowance in isDirectorAutoDefault', () => runCoreSuite({ ownChoiceSource: mutateOnce(ownSrc, "if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD", "if (false) { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD", 'M8') })],
  ['M9: Path 3 own-choice accepts palette_mode=both', () => runCoreSuite({ ownChoiceSource: mutateOnce(ownSrc, "(key === 'palette_mode' && (selection.palette_mode === 'light' || selection.palette_mode === 'dark'))", "(key === 'palette_mode')", 'M9') })],
  ['M10: Path 3 own-choice ignores flag OFF (runs unconditionally)', () => runCoreSuite({ ownChoiceSource: mutateOnce(ownSrc, "if (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_STUDIO_THEME_AUTO_PALETTE_MODE_ENABLED === 'true') { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD", "if (true) { // STUDIO-THEME-AUTO-PALETTE-MODE-RELOAD", 'M10') })],
]

for (const [name, fn] of MUTANTS) {
  await check(`3. MUTANT caught: ${name}`, () => {
    let caught = false
    try { fn() } catch { caught = true }
    assert.ok(caught, `mutant "${name}" survived!`)
  })
}

console.log(`\nAuto palette_mode reload-restore proof: ${passed} passed, ${failed} failed (${MUTANTS.length}/${MUTANTS.length} mutants)`)
if (failed > 0) process.exit(1)
