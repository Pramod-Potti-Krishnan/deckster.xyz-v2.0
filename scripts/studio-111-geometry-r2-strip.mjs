// Piece 111 r2 (CA2-2436.B, NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED) exact-once reverse-hunk strip helper.
// Reverses ONLY the exact Piece 111 r2 hunks in app/builder/page.tsx, registry files, and wired historical proofs
// back to base 3b037fa0ff65c3aba2f1ee5723fb0ac0be70df48 in memory, so 051/057/047/046/054/028/later-changes proofs
// stay 100% green without altering saved fixtures.
// Plain node, zero disk I/O, zero git subprocesses, fail-closed on drift or duplicate hunks.
import assert from 'node:assert/strict'

export const MANUAL_GEOMETRY_111_R2_BASE_COMMIT = '3b037fa0ff65c3aba2f1ee5723fb0ac0be70df48'

export const MANUAL_GEOMETRY_111_R2_PRODUCT_FILES = [
  'app/builder/page.tsx',
]

export const MANUAL_GEOMETRY_111_R2_FILES = [
  'app/builder/page.tsx',
  'scripts/studio-app-text-strip.mjs',
  'scripts/studio-later-changes.mjs',
  'scripts/test-order-real-limit-051-studio.mjs',
  'scripts/test-order-stop-capability-057.mjs',
  'scripts/test-order-director-locks-047.mjs',
  'scripts/test-order-brand-owner-046.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-order-stop-only-028.mjs',
  'scripts/test-studio-agent-mode-wire.mjs',
]

export const MANUAL_GEOMETRY_111_R2_SCOPE_FILES = new Set([
  ...MANUAL_GEOMETRY_111_R2_FILES,
  'lib/manual-geometry.ts',
  'types/textlabs.ts',
  'components/generation-panel/types.ts',
  'components/generation-panel/forms/image-form.tsx',
  'components/generation-panel/forms/shape-form.tsx',
  'components/generation-panel/forms/icon-label-form.tsx',
  'components/generation-panel/forms/infographic-form.tsx',
  'components/generation-panel/forms/text-box-form.tsx',
  'components/generation-panel/forms/table-form.tsx',
  'components/generation-panel/forms/metrics-form.tsx',
  'components/generation-panel/forms/chart-form.tsx',
  'hooks/use-textlabs-generation.ts',
  'scripts/studio-111-geometry-hook-strip.mjs',
  'scripts/studio-111-geometry-r2-strip.mjs',
  'scripts/test-order-manual-geometry.mjs',
])

export const MANUAL_GEOMETRY_111_R2_PAIRS = {
  'app/builder/page.tsx': [
    [
      `  const generationElementContext = useMemo(() => {
    const manualGeometryEnabled = typeof process !== 'undefined'
      && Boolean(process.env)
      && process.env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED === 'true'
    const target = generationPanel.refineContext
    if (!studioShell || generationPanel.mode !== 'refine') return blankElements.activePosition
    const isBaseRefineGeometryType = generationPanel.elementType === 'METRICS'
      || generationPanel.elementType === 'TABLE'
      || generationPanel.elementType === 'IMAGE'
      || generationPanel.elementType === 'CHART'
      || generationPanel.elementType === 'TEXT_BOX'
    const isManualRefineGeometryType = manualGeometryEnabled && (
      generationPanel.elementType === 'ICON_LABEL'
      || generationPanel.elementType === 'SHAPE'
      || generationPanel.elementType === 'INFOGRAPHIC'
    )
    if (!isBaseRefineGeometryType && !isManualRefineGeometryType) return blankElements.activePosition
    if (manualGeometryEnabled) {
      if (
        !target?.gridPosition
        || !target.elementId
        || (generationPanel.editElementId && generationPanel.editElementId !== target.elementId)
      ) return null
    } else if (!target?.gridPosition) {
      return blankElements.activePosition
    }

    const position = target.gridPosition
    return {
      elementId: target.elementId,
      ...(manualGeometryEnabled && typeof target.slideIndex === 'number' ? { slideIndex: target.slideIndex } : {}),
      startCol: position.start_col,
      startRow: position.start_row,
      width: position.position_width,
      height: position.position_height,
    }
  }, [studioShell, generationPanel.mode, generationPanel.elementType, generationPanel.refineContext, blankElements.activePosition])`,
      `  const generationElementContext = useMemo(() => {
    const target = generationPanel.refineContext
    if (!studioShell || generationPanel.mode !== 'refine'
      || (generationPanel.elementType !== 'METRICS' && generationPanel.elementType !== 'TABLE' && generationPanel.elementType !== 'IMAGE' && generationPanel.elementType !== 'CHART' && generationPanel.elementType !== 'TEXT_BOX')
      || !target?.gridPosition) return blankElements.activePosition

    const position = target.gridPosition
    return {
      elementId: target.elementId,
      startCol: position.start_col,
      startRow: position.start_row,
      width: position.position_width,
      height: position.position_height,
    }
  }, [studioShell, generationPanel.mode, generationPanel.elementType, generationPanel.refineContext, blankElements.activePosition])`,
      'page.tsx:111-r2-hunk-1',
    ],
  ],
  'scripts/studio-app-text-strip.mjs': [
    [
      "import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs' // PIECE-111-GEOMETRY-R2\n",
      '',
      'studio-app-text-strip.mjs:111-r2-hunk-1',
    ],
    [
      "  if (rel === REGISTRY) text = text.replace(/^.*import\\('\\.\\/studio-111-geometry-r2-strip\\.mjs'\\).*\\n/gm, '') // PIECE-111-GEOMETRY-R2\n",
      '',
      'studio-app-text-strip.mjs:111-r2-hunk-2',
    ],
    [
      '  text = stripManualGeometry111R2Later(rel, text) // PIECE-111-GEOMETRY-R2\n',
      '',
      'studio-app-text-strip.mjs:111-r2-hunk-3',
    ],
  ],
  'scripts/studio-later-changes.mjs': [
    [
      "  ...(await import('./studio-111-geometry-r2-strip.mjs')).MANUAL_GEOMETRY_111_R2_SCOPE_FILES, // LATER-CHANGE: BUILD-LEAD, Piece 111 r2 manual geometry (NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED)\n",
      '',
      'studio-later-changes.mjs:111-r2-hunk-1',
    ],
    [
      "  (await import('./studio-111-geometry-r2-strip.mjs')).stripManualGeometry111R2Later, // LATER-CHANGE: BUILD-LEAD, Piece 111 r2 manual geometry (NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED)\n",
      '',
      'studio-later-changes.mjs:111-r2-hunk-2',
    ],
  ],
  'scripts/test-order-real-limit-051-studio.mjs': [
    [
      "import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'\n",
      '',
      'test-order-real-limit-051-studio.mjs:111-r2-hunk-1',
    ],
    [
      '    const head = stripManualGeometry111R2Later(rel, readHead(rel))\n',
      '    const head = readHead(rel)\n',
      'test-order-real-limit-051-studio.mjs:111-r2-hunk-2',
    ],
  ],
  'scripts/test-order-stop-capability-057.mjs': [
    [
      "import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'\n",
      '',
      'test-order-stop-capability-057.mjs:111-r2-hunk-1',
    ],
    [
      '    const cur = stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel)))\n',
      '    const cur = stripRealLimit051Later(rel, readFile(rel))\n',
      'test-order-stop-capability-057.mjs:111-r2-hunk-2',
    ],
  ],
  'scripts/test-order-director-locks-047.mjs': [
    [
      "  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n  const { stripManualGeometry111R2Later } = await import('./studio-111-geometry-r2-strip.mjs')\n  // 1. lib/director-rest-entitlement.ts and app/builder/page.tsx match base da118b13 byte-for-byte\n",
      "  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n  // 1. lib/director-rest-entitlement.ts and app/builder/page.tsx match base da118b13 byte-for-byte\n",
      'test-order-director-locks-047.mjs:111-r2-hunk-1',
    ],
    [
      "    stripStopCapability057Later('app/builder/page.tsx', stripRealLimit051Later('app/builder/page.tsx', stripManualGeometry111R2Later('app/builder/page.tsx', readRaw('app/builder/page.tsx')))),\n",
      "    stripStopCapability057Later('app/builder/page.tsx', stripRealLimit051Later('app/builder/page.tsx', readRaw('app/builder/page.tsx'))),\n",
      'test-order-director-locks-047.mjs:111-r2-hunk-2',
    ],
    [
      "  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n  const { stripManualGeometry111R2Later } = await import('./studio-111-geometry-r2-strip.mjs')\n  const { stripLaterChanges } = await import('./studio-later-changes.mjs')\n",
      "  const { stripRealLimit051Later } = await import('./studio-051-real-limit-strip.mjs')\n  const { stripLaterChanges } = await import('./studio-later-changes.mjs')\n",
      'test-order-director-locks-047.mjs:111-r2-hunk-3',
    ],
    [
      '    const current = stripStopCapability057Later(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readRaw(rel))))\n',
      '    const current = stripStopCapability057Later(rel, stripRealLimit051Later(rel, readRaw(rel)))\n',
      'test-order-director-locks-047.mjs:111-r2-hunk-4',
    ],
  ],
  'scripts/test-order-brand-owner-046.mjs': [
    [
      "    const { stripManualGeometry111R2Later } = await import('./studio-111-geometry-r2-strip.mjs')\n",
      '',
      'test-order-brand-owner-046.mjs:111-r2-hunk-1',
    ],
    [
      '      const current = undo047DirectorLocks(rel, peel053On054Test(rel, stripStopCapability057Later(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readRaw(rel))))))\n',
      '      const current = undo047DirectorLocks(rel, peel053On054Test(rel, stripStopCapability057Later(rel, stripRealLimit051Later(rel, readRaw(rel)))))\n',
      'test-order-brand-owner-046.mjs:111-r2-hunk-2',
    ],
    [
      '      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, stripStopCapability057Later(BUILDER_PAGE, stripRealLimit051Later(BUILDER_PAGE, stripManualGeometry111R2Later(BUILDER_PAGE, rawPage))))),\n',
      '      stripJoinStudio3(BUILDER_PAGE, undo046BrandOwner(BUILDER_PAGE, stripStopCapability057Later(BUILDER_PAGE, stripRealLimit051Later(BUILDER_PAGE, rawPage)))),\n',
      'test-order-brand-owner-046.mjs:111-r2-hunk-3',
    ],
  ],
  'scripts/test-order-build-guard-054.mjs': [
    [
      "import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'\n",
      '',
      'test-order-build-guard-054.mjs:111-r2-hunk-1',
    ],
    [
      '    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, text))))) : text\n',
      '    return BUILD_GUARD_054_FILES.includes(rel) ? stripBuildGuard054(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, text)))) : text\n',
      'test-order-build-guard-054.mjs:111-r2-hunk-2',
    ],
    [
      '    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel)))))))\n',
      '    const after054 = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel))))))\n',
      'test-order-build-guard-054.mjs:111-r2-hunk-3',
    ],
    [
      '  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, stripStopCapability057(BUILD_GUARD_054_PAGE, stripRealLimit051Later(BUILD_GUARD_054_PAGE, stripManualGeometry111R2Later(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE)))))))\n',
      '  const composedPeeled = stripStopOnly028(BUILD_GUARD_054_PAGE, stripBuildGuard054(BUILD_GUARD_054_PAGE, undo046BrandOwner(BUILD_GUARD_054_PAGE, stripStopCapability057(BUILD_GUARD_054_PAGE, stripRealLimit051Later(BUILD_GUARD_054_PAGE, readFile(BUILD_GUARD_054_PAGE))))))\n',
      'test-order-build-guard-054.mjs:111-r2-hunk-4',
    ],
    [
      '  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel)))))))\n',
      '  for (const [rel, pairs] of Object.entries(BUILD_GUARD_054_PAIRS)) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel))))))\n',
      'test-order-build-guard-054.mjs:111-r2-hunk-5',
    ],
    [
      '  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel)))))))\n',
      '  for (const rel of BUILD_GUARD_054_FILES) {\n    const current = stripVersionCheck060(rel, undo046BrandOwner(rel, stripFinishedDecks053(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel))))))\n',
      'test-order-build-guard-054.mjs:111-r2-hunk-6',
    ],
  ],
  'scripts/test-order-stop-only-028.mjs': [
    [
      "import { stripManualGeometry111R2Later } from './studio-111-geometry-r2-strip.mjs'\n",
      '',
      'test-order-stop-only-028.mjs:111-r2-hunk-1',
    ],
    [
      "  const rawPage = ts.createSourceFile(pageFile, stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, stripManualGeometry111R2Later(STOP_ONLY_028_PAGE, fs.readFileSync(pageFile, 'utf8')))), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)\n",
      "  const rawPage = ts.createSourceFile(pageFile, stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, fs.readFileSync(pageFile, 'utf8'))), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)\n",
      'test-order-stop-only-028.mjs:111-r2-hunk-2',
    ],
    [
      'const pageSource = stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, stripManualGeometry111R2Later(STOP_ONLY_028_PAGE, readFile(STOP_ONLY_028_PAGE))))\n',
      'const pageSource = stripStopCapability057(STOP_ONLY_028_PAGE, stripRealLimit051Later(STOP_ONLY_028_PAGE, readFile(STOP_ONLY_028_PAGE)))\n',
      'test-order-stop-only-028.mjs:111-r2-hunk-3',
    ],
    [
      '    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel))))))\n',
      '    const after028 = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel)))))\n',
      'test-order-stop-only-028.mjs:111-r2-hunk-4',
    ],
    [
      '    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, stripManualGeometry111R2Later(rel, readFile(rel))))))\n',
      '    const current = stripBuildGuard054(rel, undo046BrandOwner(rel, stripStopCapability057(rel, stripRealLimit051Later(rel, readFile(rel)))))\n',
      'test-order-stop-only-028.mjs:111-r2-hunk-5',
    ],
  ],
  'scripts/test-studio-agent-mode-wire.mjs': [
    [
      "import { stripManualGeometry111R2Later, MANUAL_GEOMETRY_111_R2_PRODUCT_FILES } from './studio-111-geometry-r2-strip.mjs' // LATER-CHANGES: registry read (PIECE-111-R2)\n",
      '',
      'test-studio-agent-mode-wire.mjs:111-r2-hunk-1',
    ],
    [
      "{ const realRead = fs.readFileSync; fs.readFileSync = function (file, ...rest) { const out = realRead.call(this, file, ...rest); const rel = typeof file === 'string' ? path.relative(root, file) : ''; return typeof out === 'string' && MANUAL_GEOMETRY_111_R2_PRODUCT_FILES.includes(rel) ? stripManualGeometry111R2Later(rel, out) : out } } // LATER-CHANGES: registry read (PIECE-111-R2)\n",
      '',
      'test-studio-agent-mode-wire.mjs:111-r2-hunk-2',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  let n = 0
  let i = 0
  while ((i = haystack.indexOf(needle, i)) !== -1) {
    n += 1
    i += needle.length
  }
  return n
}

export function stripManualGeometry111R2(rel, text) {
  const pairs = MANUAL_GEOMETRY_111_R2_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    const matches = countOccurrences(out, after)
    assert.equal(
      matches,
      1,
      `studio-111-geometry-r2-strip (${rel} :: ${label}): expected exact 1 match, found ${matches}`,
    )
    out = out.replace(after, () => before)
  }
  return out
}

export function stripManualGeometry111R2Later(rel, text) {
  const pairs = MANUAL_GEOMETRY_111_R2_PAIRS[rel]
  if (!pairs) return text
  const counts = pairs.map(([after]) => countOccurrences(text, after))
  if (counts.every(c => c === 0)) return text
  for (let i = 0; i < pairs.length; i += 1) {
    const [, , label] = pairs[i]
    const c = counts[i]
    assert.equal(c, 1, `stripManualGeometry111R2Later (${rel} :: ${label}): expected exact 1 match, found ${c}`)
  }
  return stripManualGeometry111R2(rel, text)
}

stripManualGeometry111R2Later.stripFirst = true
