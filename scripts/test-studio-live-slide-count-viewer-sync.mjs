// Offline proof + wiring + mutation suite for OWNER-G #678 follow-up:
// PresentationViewer manual CRUD (Add Blank / Duplicate / Delete) & settled inventory -> live slide count sync.
// Plain node, zero network, zero disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

import {
  STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_BASE_COMMIT,
  STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_REGISTRY_LINES,
  STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_SCOPE_FILES,
  stripStudioLiveSlideCountViewerSync,
} from './studio-live-slide-count-viewer-sync-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_STRIPS,
  stripLaterChanges,
} from './studio-later-changes.mjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })

const LIB_REL = 'lib/studio-live-slide-list.ts'
const VIEWER_REL = 'components/presentation-viewer.tsx'
const AREA_REL = 'components/builder/presentation-area.tsx'
const PAGE_REL = 'app/builder/page.tsx'
const FLAG = 'NEXT_PUBLIC_STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED'

function loadLib(src, env = {}) {
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: LIB_REL,
  })
  const mod = { exports: {} }
  vm.runInNewContext(
    outputText,
    { exports: mod.exports, module: mod, process: { env: { ...env } }, Math, Number, String, Object, Array },
    { filename: LIB_REL },
  )
  return mod.exports
}

function makeOutline(titles) {
  return titles.map((title, index) => ({ index, title, slide_id: `s-${index + 1}` }))
}

function runCoreLibChecks(libSrc) {
  // 1. Flag OFF: viewer override is completely ignored (100% baseline parity)
  for (const offVal of [undefined, '', 'false', 'TRUE', '1', 'yes', ' true']) {
    const libOff = loadLib(libSrc, offVal === undefined ? {} : { [FLAG]: offVal })
    assert.equal(libOff.STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED, false)
    assert.equal(
      libOff.applyViewerLiveSlideCount(3, { presentationId: 'p1', count: 4 }, 'p1'),
      3,
      `OFF (${String(offVal)}) must ignore viewer override`,
    )
    assert.equal(
      libOff.applyViewerLiveSlideCount(null, { presentationId: 'p1', count: 4 }, 'p1'),
      null,
      `OFF (${String(offVal)}) preserves null baseCount`,
    )
  }

  // 2. Flag ON: Add Blank (3->4), Duplicate (4->5), Delete (5->4, 4->3), stale presentationId, invalid inputs
  const libOn = loadLib(libSrc, { [FLAG]: 'true' })
  assert.equal(libOn.STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED, true)

  const outline3 = makeOutline(['Intro', 'Problem', 'Solution'])

  // Add Blank Slide: 3 -> 4 (exact UAT repro from Separate Studio Tester!)
  const addReport = libOn.normalizeViewerLiveSlideCountReport('p1', 4)
  assert.equal(JSON.stringify(addReport), JSON.stringify({ presentationId: 'p1', count: 4 }))
  const afterAddCount = libOn.applyViewerLiveSlideCount(3, addReport, 'p1')
  assert.equal(afterAddCount, 4)
  const afterAddSlides = libOn.buildLiveMentionSlides(outline3, afterAddCount, true)
  assert.equal(afterAddSlides.length, 4, 'Add Blank 3->4 yields 4 @-mention slides')
  assert.equal(afterAddSlides[3].title, 'Slide 4', 'Slide 4 appears immediately in @-mention picker')
  assert.equal(afterAddSlides[0].title, 'Intro', 'existing outline titles preserved')
  assert.equal(libOn.resolveLiveSlideCount(afterAddCount, outline3.length, true), 4)

  // Duplicate Slide: 4 -> 5
  const dupReport = libOn.normalizeViewerLiveSlideCountReport('p1', 5)
  const afterDupCount = libOn.applyViewerLiveSlideCount(3, dupReport, 'p1')
  assert.equal(afterDupCount, 5)
  const afterDupSlides = libOn.buildLiveMentionSlides(outline3, afterDupCount, true)
  assert.equal(afterDupSlides.length, 5, 'Duplicate 4->5 yields 5 slides')
  assert.equal(afterDupSlides[4].title, 'Slide 5')

  // Delete Slide: 5 -> 4, then 4 -> 3 (drops removed slides immediately!)
  const del1Report = libOn.normalizeViewerLiveSlideCountReport('p1', 4)
  const afterDel1 = libOn.buildLiveMentionSlides(outline3, libOn.applyViewerLiveSlideCount(3, del1Report, 'p1'), true)
  assert.equal(afterDel1.length, 4, 'Delete 5->4 drops Slide 5')

  const del2Report = libOn.normalizeViewerLiveSlideCountReport('p1', 3)
  const afterDel2 = libOn.buildLiveMentionSlides(outline3, libOn.applyViewerLiveSlideCount(3, del2Report, 'p1'), true)
  assert.equal(afterDel2.length, 3, 'Delete 4->3 drops Slide 4')
  assert.equal(JSON.stringify(afterDel2.map(s => s.title)), JSON.stringify(['Intro', 'Problem', 'Solution']))

  // Delete below outline count: 3 -> 2
  const del3Report = libOn.normalizeViewerLiveSlideCountReport('p1', 2)
  const afterDel3Count = libOn.applyViewerLiveSlideCount(3, del3Report, 'p1')
  assert.equal(afterDel3Count, 2)
  assert.equal(libOn.buildLiveMentionSlides(outline3, afterDel3Count, true).length, 2, 'Delete 3->2 truncates to 2')
  assert.equal(libOn.resolveLiveSlideCount(afterDel3Count, outline3.length, true), 2)

  // Stale presentationId callback MUST be ignored
  const staleCount = libOn.applyViewerLiveSlideCount(3, { presentationId: 'p-old', count: 9 }, 'p-new')
  assert.equal(staleCount, 3, 'stale presentationId override must be ignored')
  assert.equal(libOn.applyViewerLiveSlideCount(3, { presentationId: 'p1', count: 9 }, null), 3, 'null active presentationId ignores override')
  assert.equal(libOn.applyViewerLiveSlideCount(3, { presentationId: 'p1', count: 9 }, ''), 3, 'empty active presentationId ignores override')

  // Session/presentation reset (override = null) reverts to baseCount
  assert.equal(libOn.applyViewerLiveSlideCount(3, null, 'p1'), 3)

  // Invalid reports rejected cleanly
  for (const [pid, cnt] of [
    ['', 4],
    ['   ', 4],
    [null, 4],
    ['p1', 0],
    ['p1', -2],
    ['p1', Number.NaN],
    ['p1', Number.POSITIVE_INFINITY],
  ]) {
    assert.equal(libOn.normalizeViewerLiveSlideCountReport(pid, cnt), null, `invalid report (${String(pid)}, ${String(cnt)}) rejected`)
  }
  assert.equal(libOn.applyViewerLiveSlideCount(3, { presentationId: 'p1', count: 0 }, 'p1'), 3, 'non-positive override ignored')
  assert.equal(libOn.applyViewerLiveSlideCount(3, { presentationId: 'p1', count: -1 }, 'p1'), 3, 'negative override ignored')
}

function runWiringChecks({ viewerSrc, areaSrc, pageSrc }) {
  // PresentationViewer wiring
  assert.ok(
    viewerSrc.includes('onLiveSlideCountChange?: (presentationId: string, count: number) => void // LIVE-SLIDE-VIEWER-SYNC'),
    'PresentationViewerProps exposes onLiveSlideCountChange',
  )
  assert.ok(
    viewerSrc.includes('onLiveSlideCountChange, // LIVE-SLIDE-VIEWER-SYNC'),
    'PresentationViewer destructures onLiveSlideCountChange',
  )
  assert.ok(
    viewerSrc.includes('if (!STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED || !pid || !Number.isFinite(count) || count <= 0) return; onLiveSlideCountChangeRef.current?.(pid, Math.floor(count))'),
    'PresentationViewer gates reportLiveSlideCount behind STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED',
  )
  // All CRUD + settled inventory + settled poll paths fire reportLiveSlideCount
  assert.ok(
    viewerSrc.includes('commit(setTotalSlides, newTotal)\n        reportLiveSlideCount(expectedOwner.presentationId ?? presentationId, newTotal) // LIVE-SLIDE-VIEWER-SYNC'),
    'handleAddSlide reports live slide count',
  )
  assert.ok(
    viewerSrc.includes('mutation.commit(setTotalSlides, newTotal)\n        if (mutation.isCurrent()) reportLiveSlideCount((studioShell ? slideMutationOwnerRef.current.presentationId : presentationId) ?? presentationId, newTotal) // LIVE-SLIDE-VIEWER-SYNC'),
    'handleDuplicateSlide reports live slide count',
  )
  assert.ok(
    viewerSrc.includes('mutation.commit(setTotalSlides, remainingCount)\n      if (mutation.isCurrent()) reportLiveSlideCount((studioShell ? slideMutationOwnerRef.current.presentationId : presentationId) ?? presentationId, remainingCount) // LIVE-SLIDE-VIEWER-SYNC'),
    'handleConfirmDelete reports live slide count',
  )
  assert.ok(
    viewerSrc.includes('reportLiveSlideCount(presentationId, railIdentityRows.length)'),
    'settled slide-rail inventory refresh reports live slide count',
  )
  assert.ok(
    viewerSrc.includes('reportLiveSlideCount(presentationId, polledLiveCount)'),
    'settled viewer poll reports live slide count',
  )

  // PresentationArea wiring
  assert.ok(
    areaSrc.includes('onLiveSlideCountChange?: (presentationId: string, count: number) => void // LIVE-SLIDE-VIEWER-SYNC'),
    'PresentationAreaProps declares onLiveSlideCountChange',
  )
  assert.equal(
    (areaSrc.match(/onLiveSlideCountChange=\{onLiveSlideCountChange\}/g) ?? []).length,
    1,
    'PresentationArea threads onLiveSlideCountChange to PresentationViewer exactly once',
  )

  // app/builder/page.tsx wiring
  assert.ok(
    pageSrc.includes('const liveSyncedSlideCount = applyViewerLiveSlideCount(effectiveSlideCount, viewerLiveSlideCount, effectivePresentationId) // LIVE-SLIDE-VIEWER-SYNC'),
    'builder computes liveSyncedSlideCount via applyViewerLiveSlideCount',
  )
  assert.ok(
    pageSrc.includes('const sessionChanged = viewerLiveSlideCountSessionRef.current !== nextSession') &&
      pageSrc.includes('prev.presentationId === effectivePresentationId ? prev : null'),
    'builder resets viewerLiveSlideCount on session or presentation change',
  )
  assert.ok(
    pageSrc.includes('onLiveSlideCountChange={STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED ? handleViewerLiveSlideCountChange : undefined} // LIVE-SLIDE-VIEWER-SYNC'),
    'builder passes onLiveSlideCountChange ONLY when STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED is true',
  )
  assert.ok(
    pageSrc.includes('if (STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && chatCommandsPage && liveSyncedSlideCount !== effectiveSlideCount) { const liveSlides = buildLiveMentionSlides(chatCommandsSlides, liveSyncedSlideCount, true)'),
    'builder updates chatCommandsPage.slides from liveSyncedSlideCount',
  )
  assert.ok(
    pageSrc.includes('STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && liveSyncedSlideCount !== effectiveSlideCount ? { mentionSlides: buildLiveMentionSlides('),
    'builder updates ChatInput mentionSlides from liveSyncedSlideCount',
  )
  assert.ok(
    pageSrc.includes('if (STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && liveSyncedSlideCount !== effectiveSlideCount && elementDirectiveRunnerRef.current)') &&
      pageSrc.includes('if (STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && liveSyncedSlideCount !== effectiveSlideCount && elementRefineDirectiveRunnerRef.current)'),
    'builder updates elementAdd and elementRefine runners from liveSyncedSlideCount',
  )
}

function stripPeers(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioLiveSlideCountViewerSync)
  return idx === -1
    ? text
    : LATER_STRIPS.slice(idx + 1).reduceRight((out, s) => s(rel, out) ?? out, text)
}

let passed = 0
async function check(name, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${name}`)
}

const libSrc = read(LIB_REL)
const viewerSrc = read(VIEWER_REL)
const areaSrc = read(AREA_REL)
const pageSrc = read(PAGE_REL)

await check('1. Pure lib behavior: OFF parity, Add Blank (3->4), Duplicate (4->5), Delete (5->4->3->2), stale presentationId ignored, invalid reports rejected', () => {
  runCoreLibChecks(libSrc)
})

await check('2. Real wiring across PresentationViewer, PresentationArea, and app/builder/page.tsx (CRUD + inventory + poll + session reset + flag OFF guard)', () => {
  runWiringChecks({ viewerSrc, areaSrc, pageSrc })
})

await check('3. Strip restores every modified file byte-for-byte to origin/uat base (stack-tolerant) and is idempotent; stripLaterChanges agrees', () => {
  const base = STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_BASE_COMMIT
  const newFiles = new Set([
    'scripts/studio-live-slide-count-viewer-sync-strip.mjs',
    'scripts/test-studio-live-slide-count-viewer-sync.mjs',
  ])
  for (const rel of STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} missing from LATER_CHANGE_FILES`)
    if (newFiles.has(rel)) continue
    const cur = stripPeers(rel, read(rel))
    const orig = stripPeers(rel, git('show', `${base}:${rel}`))
    const stripped = stripStudioLiveSlideCountViewerSync(rel, cur)
    assert.equal(stripped, orig, `${rel} strip mismatch`)
    assert.equal(stripStudioLiveSlideCountViewerSync(rel, stripped), orig, `${rel} strip not idempotent`)
    assert.equal(
      stripLaterChanges(rel, read(rel)),
      stripLaterChanges(rel, git('show', `${base}:${rel}`)),
      `stripLaterChanges parity mismatch on ${rel}`,
    )
  }
  assert.equal(STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_REGISTRY_LINES.length, 2)
  assert.ok(LATER_STRIPS.includes(stripStudioLiveSlideCountViewerSync))
})

await check('4. Strict file fence (F-owned files, .env.example, schema, package/lockfiles untouched) & key-scan clean', () => {
  const base = STUDIO_LIVE_SLIDE_COUNT_VIEWER_SYNC_BASE_COMMIT
  for (const rel of [
    '.env.example',
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/studio-my-companions.ts',
    'app/api/avatar/companions/route.ts',
    'prisma/schema.prisma',
    'package.json',
    'pnpm-lock.yaml',
  ]) {
    assert.equal(
      stripPeers(rel, read(rel)),
      stripPeers(rel, git('show', `${base}:${rel}`)),
      `${rel} MUST NOT be touched`,
    )
  }
  assert.equal(/^\s*import\s/m.test(libSrc), false, 'lib/studio-live-slide-list.ts remains import-free')
  const secretRe = /\b(sk_live_|sk_test_|eyJhbGciOi[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sb_secret_)\b/
  const scanned = git('diff', base, '--', LIB_REL, VIEWER_REL, AREA_REL, PAGE_REL)
  assert.equal(secretRe.test(scanned), false, 'hardcoded secret detected')
})

const LIB_MUTANTS = [
  ['M1: applyViewerLiveSlideCount ignores enabled=false', 'if (!enabled) return baseCount ?? null // LIVE-SLIDE-VIEWER-SYNC', 'if (false) return baseCount ?? null // LIVE-SLIDE-VIEWER-SYNC'],
  ['M2: applyViewerLiveSlideCount ignores presentationId match (accepts stale deck)', 'if (pid && viewerOverride && viewerOverride.presentationId === pid && safeOverride > 0) { // LIVE-SLIDE-VIEWER-SYNC', 'if (viewerOverride && safeOverride > 0) { // LIVE-SLIDE-VIEWER-SYNC'],
  ['M3: normalizeViewerLiveSlideCountReport accepts zero/negative count', 'if (!pid || safeCount <= 0) return null // LIVE-SLIDE-VIEWER-SYNC', 'if (!pid) return null // LIVE-SLIDE-VIEWER-SYNC'],
  ['M4: normalizeViewerLiveSlideCountReport accepts blank presentationId', 'if (!pid || safeCount <= 0) return null // LIVE-SLIDE-VIEWER-SYNC', 'if (safeCount <= 0) return null // LIVE-SLIDE-VIEWER-SYNC'],
  ['M5: applyViewerLiveSlideCount uses Math.max (keeps deleted slides)', 'return safeOverride // LIVE-SLIDE-VIEWER-SYNC', 'return Math.max(safeOverride, baseCount ?? 0) // LIVE-SLIDE-VIEWER-SYNC'],
]

const WIRING_MUTANTS = [
  ['M6: handleAddSlide omits reportLiveSlideCount', 'reportLiveSlideCount(expectedOwner.presentationId ?? presentationId, newTotal) // LIVE-SLIDE-VIEWER-SYNC', '', 'viewer'],
  ['M7: handleDuplicateSlide omits reportLiveSlideCount', 'if (mutation.isCurrent()) reportLiveSlideCount((studioShell ? slideMutationOwnerRef.current.presentationId : presentationId) ?? presentationId, newTotal) // LIVE-SLIDE-VIEWER-SYNC', '', 'viewer'],
  ['M8: handleConfirmDelete omits reportLiveSlideCount', 'if (mutation.isCurrent()) reportLiveSlideCount((studioShell ? slideMutationOwnerRef.current.presentationId : presentationId) ?? presentationId, remainingCount) // LIVE-SLIDE-VIEWER-SYNC', '', 'viewer'],
  ['M9: settled slide-rail inventory omits reportLiveSlideCount', 'reportLiveSlideCount(presentationId, railIdentityRows.length)', '', 'viewer'],
  ['M10: PresentationArea drops onLiveSlideCountChange forwarding', 'onLiveSlideCountChange={onLiveSlideCountChange} // LIVE-SLIDE-VIEWER-SYNC', '', 'area'],
  ['M11: builder passes onLiveSlideCountChange unconditionally (even flag OFF)', 'onLiveSlideCountChange={STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED ? handleViewerLiveSlideCountChange : undefined} // LIVE-SLIDE-VIEWER-SYNC', 'onLiveSlideCountChange={handleViewerLiveSlideCountChange} // LIVE-SLIDE-VIEWER-SYNC', 'page'],
  ['M12: builder omits chatCommandsPage liveSyncedSlideCount update', 'if (STUDIO_LIVE_SLIDE_COUNT_SYNC_ENABLED && chatCommandsPage && liveSyncedSlideCount !== effectiveSlideCount) { const liveSlides = buildLiveMentionSlides(chatCommandsSlides, liveSyncedSlideCount, true); chatCommandsPage.slides = liveSlides; chatCommandsPage.currentSlide = liveSlides.length ? Math.min(Math.max(currentSlideIndex + 1, 1), liveSlides.length) : null } // LIVE-SLIDE-VIEWER-SYNC', '', 'page'],
  ['M13: builder omits session/presentation reset effect', 'const sessionChanged = viewerLiveSlideCountSessionRef.current !== nextSession', 'const sessionChanged = false', 'page'],
]

let caught = 0
for (const [name, from, to] of LIB_MUTANTS) {
  assert.ok(libSrc.includes(from), `lib mutant anchor missing: ${name}`)
  let failed = false
  try {
    runCoreLibChecks(libSrc.replace(from, to))
  } catch {
    failed = true
  }
  assert.equal(failed, true, `MUTANT SURVIVED: ${name}`)
  caught++
  passed++
  console.log(`PASS [${passed}]: Mutant caught — ${name}`)
}

for (const [name, from, to, target] of WIRING_MUTANTS) {
  const srcMap = { viewer: viewerSrc, area: areaSrc, page: pageSrc }
  assert.ok(srcMap[target].includes(from), `wiring mutant anchor missing: ${name}`)
  const mutated = {
    viewerSrc: target === 'viewer' ? viewerSrc.replace(from, to) : viewerSrc,
    areaSrc: target === 'area' ? areaSrc.replace(from, to) : areaSrc,
    pageSrc: target === 'page' ? pageSrc.replace(from, to) : pageSrc,
  }
  let failed = false
  try {
    runWiringChecks(mutated)
  } catch {
    failed = true
  }
  assert.equal(failed, true, `MUTANT SURVIVED: ${name}`)
  caught++
  passed++
  console.log(`PASS [${passed}]: Mutant caught — ${name}`)
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${caught}/${LIB_MUTANTS.length + WIRING_MUTANTS.length} mutants caught).`)
