// Piece 062 (E01-4 / E06-11, Keep a restorable version before panel Refine — Studio half) comparison helper:
// reverses ONLY the exact Piece 062 hunks back to base 48103823180a71a4e2b4afdc4d36905eb262e0b3 (060 r2)
// in memory for historical base-commit / saved-baseline comparisons without modifying saved fixtures.
import assert from 'node:assert/strict'

export const SAFE_REFINE_062_BASE_COMMIT = '48103823180a71a4e2b4afdc4d36905eb262e0b3'
export const SAFE_REFINE_062_VIEWER = 'components/presentation-viewer.tsx'
export const SAFE_REFINE_062_ADD_V2 = 'components/studio-add-slide-v2.tsx'
export const SAFE_REFINE_062_SLIDE_PANEL = 'components/slide-generation-panel/index.tsx'
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const SAFE_REFINE_062_FILES = [
  SAFE_REFINE_062_VIEWER,
  SAFE_REFINE_062_ADD_V2,
  SAFE_REFINE_062_SLIDE_PANEL,
]

export const SAFE_REFINE_062_SCOPE_FILES = new Set([
  ...SAFE_REFINE_062_FILES,
  'scripts/studio-062-safe-refine-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-add-slide-status-harness.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-order-submit-once.mjs',
  'scripts/test-studio-add-slide-status.mjs',
  'scripts/test-studio-add-slide-v2.mjs',
  REGISTRY,
])

export const SAFE_REFINE_062_SIGS = {
  [SAFE_REFINE_062_VIEWER]: ['data-studio-show-version-history="true"', 'data-studio-show-final-version="true"', 'NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED'],
  [SAFE_REFINE_062_ADD_V2]: ['Restore previous deck', 'NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED'],
  [SAFE_REFINE_062_SLIDE_PANEL]: ['Restore previous deck', 'canRestorePreviousDeck', 'NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED'],
}

/** [after (Piece 062), before (48103823 / 060 r2), label] per file. */
export const SAFE_REFINE_062_PAIRS = {
  [SAFE_REFINE_062_VIEWER]: [
    [
      "  Tag,\n  Pentagon,\n  Upload,\n  History,\n} from 'lucide-react'",
      "  Tag,\n  Pentagon,\n  Upload,\n} from 'lucide-react'",
      'presentation-viewer:062-hunk-1-history-icon',
    ],
    [
      "import { ElementType, ElementProperties, BaseElementProperties, ChartType } from '@/types/elements'\nimport { VersionHistoryPanelV2 } from './version-history-panel-v2' // VERSION-HISTORY-V2",
      "import { ElementType, ElementProperties, BaseElementProperties, ChartType } from '@/types/elements'\nimport { VersionHistoryPanel } from './version-history-panel'\nimport { VersionHistoryPanelV2 } from './version-history-panel-v2' // VERSION-HISTORY-V2",
      'presentation-viewer:062-hunk-2-legacy-import',
    ],
    [
      "        const studioElementGallery = studioShell && !isFullscreen && process.env.NEXT_PUBLIC_STUDIO_ELEMENT_GALLERY === 'true'\n        const safeRefineEnabled = STUDIO_VERSION_HISTORY_V2_ENABLED && process.env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true'\n        const hasValidFinalPresentationUrl = Boolean(\n          safeRefineEnabled &&\n          !LAYOUT_URL_CONFIG_ERROR &&\n          finalPresentationUrl &&\n          evaluateLayoutViewerUrl(finalPresentationUrl, LAYOUT_VIEWER_URL_POLICY).status === 'allowed',\n        )\n        const safeRefineFinishedDeck = safeRefineEnabled && hasValidFinalPresentationUrl && !studioPartialArtifact\n        const safeRefineReturnToFinal = safeRefineFinishedDeck && viewerIsReady && activeVersion !== 'final'\n\n        const versionMenuItems = (",
      "        const studioElementGallery = studioShell && !isFullscreen && process.env.NEXT_PUBLIC_STUDIO_ELEMENT_GALLERY === 'true'\n\n        const versionMenuItems = (",
      'presentation-viewer:062-hunk-2b-safe-refine-flags',
    ],
    [
      "                      <Settings className=\"h-4 w-4 mr-2\" /> Master…\n                    </DropdownMenuItem>\n                    {safeRefineEnabled && VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && approvedIframeNavigationUrl && viewerIsReady && (\n                      <DropdownMenuItem\n                        data-studio-show-version-history=\"true\"\n                        onSelect={() => { if (!versionHistoryBridge.open()) setVersionHistoryV2Open(true) }}\n                        className=\"cursor-pointer whitespace-nowrap\"\n                      >\n                        <History className=\"h-4 w-4 mr-2\" /> Version history\n                      </DropdownMenuItem>\n                    )}\n                    {safeRefineReturnToFinal && (\n                      <DropdownMenuItem\n                        data-studio-show-final-version=\"true\"\n                        onSelect={() => onVersionSwitch?.('final')}\n                        className=\"cursor-pointer whitespace-nowrap\"\n                      >\n                        <Layers className=\"h-4 w-4 mr-2\" /> Final\n                      </DropdownMenuItem>\n                    )}\n                    {studioShell && viewerIsReady && (strawmanPreviewUrl || finalPresentationUrl) && !safeRefineFinishedDeck && (",
      "                      <Settings className=\"h-4 w-4 mr-2\" /> Master…\n                    </DropdownMenuItem>\n                    {studioShell && viewerIsReady && (strawmanPreviewUrl || finalPresentationUrl) && (",
      'presentation-viewer:062-hunk-3-show-version-history',
    ],
    [
      "              {/* Version switcher — only surfaces once a tagged strawman/final version exists */}\n              {!studioShell && viewerIsReady && (strawmanPreviewUrl || finalPresentationUrl) && !safeRefineFinishedDeck && (",
      "              {/* Version switcher — only surfaces once a tagged strawman/final version exists */}\n              {!studioShell && viewerIsReady && (strawmanPreviewUrl || finalPresentationUrl) && (",
      'presentation-viewer:062-hunk-4-classic-version-switcher',
    ],
    [
      "      {/* Version History Panel */}\n      {STUDIO_VERSION_HISTORY_V2_ENABLED && VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <VersionHistoryPanelV2 isOpen={versionHistoryV2Open} onClose={() => setVersionHistoryV2Open(false)} iframeRef={iframeRef} viewerOrigin={VIEWER_ORIGIN} deckKey={approvedIframeNavigationUrl} building={studioBuildGuardEnabled ? buildMutating : Boolean(isGenerating)} buildingReason={studioBuildGuardEnabled ? BUILD_MUTATING_REASON : undefined} canRestore={studioBuildGuardEnabled ? () => !isBuildMutatingRef.current : undefined} studio={studioShell} />}{/* VERSION-HISTORY-V2: the profile menu opens it; the old panel above stays unreachable */}",
      "      {/* Version History Panel */}\n      {VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <VersionHistoryPanel\n        isOpen={showVersionHistory && !buildMutating}\n        onClose={() => setShowVersionHistory(false)}\n        iframeRef={iframeRef}\n        viewerOrigin={VIEWER_ORIGIN}\n      />}\n      {STUDIO_VERSION_HISTORY_V2_ENABLED && VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <VersionHistoryPanelV2 isOpen={versionHistoryV2Open} onClose={() => setVersionHistoryV2Open(false)} iframeRef={iframeRef} viewerOrigin={VIEWER_ORIGIN} deckKey={approvedIframeNavigationUrl} building={studioBuildGuardEnabled ? buildMutating : Boolean(isGenerating)} buildingReason={studioBuildGuardEnabled ? BUILD_MUTATING_REASON : undefined} canRestore={studioBuildGuardEnabled ? () => !isBuildMutatingRef.current : undefined} studio={studioShell} />}{/* VERSION-HISTORY-V2: the profile menu opens it; the old panel above stays unreachable */}",
      'presentation-viewer:062-hunk-5-legacy-mount',
    ],
  ],
  [SAFE_REFINE_062_ADD_V2]: [
    [
      "import { StudioPanelEyebrow } from '@/components/studio-panel-eyebrow'\nimport { STUDIO_VERSION_HISTORY_V2_ENABLED, versionHistoryBridge } from '@/lib/studio-version-history-v2'\nimport type { AddSlideStatus, AddSlideV2StatusSettings } from '@/lib/studio-add-slide-status'",
      "import { StudioPanelEyebrow } from '@/components/studio-panel-eyebrow'\nimport type { AddSlideStatus, AddSlideV2StatusSettings } from '@/lib/studio-add-slide-status'",
      'studio-add-slide-v2:062-hunk-1-import',
    ],
    [
      "  const [retrySent, setRetrySent] = useState<string | null>(null)\n  const safeRefineEnabled = STUDIO_VERSION_HISTORY_V2_ENABLED && process.env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true'\n  const [versionHistoryAvailable, setVersionHistoryAvailable] = useState(() =>\n    safeRefineEnabled ? versionHistoryBridge.isAvailable() : false,\n  )\n  useEffect(() => {\n    if (!safeRefineEnabled) return\n    setVersionHistoryAvailable(versionHistoryBridge.isAvailable())\n    return versionHistoryBridge.subscribe(() => setVersionHistoryAvailable(versionHistoryBridge.isAvailable()))\n  }, [safeRefineEnabled])\n  const addStatus = statusSettings && tracked ? statusSettings.read(tracked.jobId, tracked.status) : null",
      "  const [retrySent, setRetrySent] = useState<string | null>(null)\n  const addStatus = statusSettings && tracked ? statusSettings.read(tracked.jobId, tracked.status) : null",
      'studio-add-slide-v2:062-hunk-2-bridge-state',
    ],
    [
      "                  {`Regenerated. The new slide replaced slide ${runSlideNumber}. `}\n                  {safeRefineEnabled && versionHistoryAvailable && (\n                    <>\n                      <button type=\"button\" className=\"asv2-discard\" disabled={disabled} onClick={() => { versionHistoryBridge.open() }}>Restore previous deck</button>\n                      {' · '}\n                    </>\n                  )}\n                  <button type=\"button\" className=\"asv2-discard\" onClick={() => dispatchRegenRun({ type: 'dismiss' })}>Dismiss</button>",
      "                  {`Regenerated. The new slide replaced slide ${runSlideNumber}. `}\n                  <button type=\"button\" className=\"asv2-discard\" onClick={() => dispatchRegenRun({ type: 'dismiss' })}>Dismiss</button>",
      'studio-add-slide-v2:062-hunk-3-regen-link',
    ],
    [
      "                <button type=\"button\" className=\"asv2-discard\" disabled={disabled} onClick={() => statusSettings?.goToSlide(addStatus.slideNumber - 1)}>Go to slide</button>\n                {safeRefineEnabled && versionHistoryAvailable && (\n                  <>\n                    {' · '}\n                    <button type=\"button\" className=\"asv2-discard\" disabled={disabled} onClick={() => { versionHistoryBridge.open() }}>Restore previous deck</button>\n                  </>\n                )}\n              </p>",
      "                <button type=\"button\" className=\"asv2-discard\" disabled={disabled} onClick={() => statusSettings?.goToSlide(addStatus.slideNumber - 1)}>Go to slide</button>\n              </p>",
      'studio-add-slide-v2:062-hunk-4-add-link',
    ],
  ],
  [SAFE_REFINE_062_SLIDE_PANEL]: [
    [
      "import { slidePanelEyebrow } from '@/lib/studio-panel-eyebrow'\nimport { StudioPanelEyebrow } from '@/components/studio-panel-eyebrow'\nimport { STUDIO_VERSION_HISTORY_V2_ENABLED, versionHistoryBridge } from '@/lib/studio-version-history-v2'",
      "import { slidePanelEyebrow } from '@/lib/studio-panel-eyebrow'\nimport { StudioPanelEyebrow } from '@/components/studio-panel-eyebrow'",
      'slide-generation-panel:062-hunk-1-import',
    ],
    [
      "  const [error, setError] = useState<string | null>(null)\n  const [successMessage, setSuccessMessage] = useState<string | null>(null)\n  const safeRefineEnabled = STUDIO_VERSION_HISTORY_V2_ENABLED && process.env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true'\n  const [canRestorePreviousDeck, setCanRestorePreviousDeck] = useState(false)\n  const [versionHistoryAvailable, setVersionHistoryAvailable] = useState(() =>\n    safeRefineEnabled ? versionHistoryBridge.isAvailable() : false,\n  )\n  useEffect(() => {\n    if (!safeRefineEnabled) return\n    setVersionHistoryAvailable(versionHistoryBridge.isAvailable())\n    return versionHistoryBridge.subscribe(() => setVersionHistoryAvailable(versionHistoryBridge.isAvailable()))\n  }, [safeRefineEnabled])\n  const [acceptedJobId, setAcceptedJobId] = useState<string | null>(null)",
      "  const [error, setError] = useState<string | null>(null)\n  const [successMessage, setSuccessMessage] = useState<string | null>(null)\n  const [acceptedJobId, setAcceptedJobId] = useState<string | null>(null)",
      'slide-generation-panel:062-hunk-2-state',
    ],
    [
      "    setKeyMessage('')\n    setError(null)\n    setSuccessMessage(null)\n    setCanRestorePreviousDeck(false)\n    setAcceptedJobId(null)\n    setNeedsInput(null)",
      "    setKeyMessage('')\n    setError(null)\n    setSuccessMessage(null)\n    setAcceptedJobId(null)\n    setNeedsInput(null)",
      'slide-generation-panel:062-hunk-3-context-reset',
    ],
    [
      "    if (jobEvent.status === 'built') {\n      setError(null)\n      setSuccessMessage(jobEvent.message || 'Slide built.')\n      setCanRestorePreviousDeck(true)\n      return\n    }\n    if (jobEvent.status === 'error') {\n      setSuccessMessage(null)\n      setCanRestorePreviousDeck(false)\n      setError(jobEvent.message || 'Slide generation failed.')\n    }",
      "    if (jobEvent.status === 'built') {\n      setError(null)\n      setSuccessMessage(jobEvent.message || 'Slide built.')\n      return\n    }\n    if (jobEvent.status === 'error') {\n      setSuccessMessage(null)\n      setError(jobEvent.message || 'Slide generation failed.')\n    }",
      'slide-generation-panel:062-hunk-4-job-event',
    ],
    [
      "    setHeroBackground('solid_dark')\n    setError(null)\n    setSuccessMessage(null)\n    setCanRestorePreviousDeck(false)\n    setAcceptedJobId(null)\n  }",
      "    setHeroBackground('solid_dark')\n    setError(null)\n    setSuccessMessage(null)\n    setAcceptedJobId(null)\n  }",
      'slide-generation-panel:062-hunk-5-layout-reset',
    ],
    [
      "    setError(null)\n    setSuccessMessage(null)\n    setCanRestorePreviousDeck(false)\n  }\n\n  function handleShapeChange(value: OptionalChoice<ShapeSubtype>) {",
      "    setError(null)\n    setSuccessMessage(null)\n  }\n\n  function handleShapeChange(value: OptionalChoice<ShapeSubtype>) {",
      'slide-generation-panel:062-hunk-6-content-reset',
    ],
    [
      "    setError(null)\n    setSuccessMessage(null)\n    setCanRestorePreviousDeck(false)\n  }\n\n  // Studio keeps a pending request attached to its original draft/context.",
      "    setError(null)\n    setSuccessMessage(null)\n  }\n\n  // Studio keeps a pending request attached to its original draft/context.",
      'slide-generation-panel:062-hunk-7-shape-reset',
    ],
    [
      "    setError(null)\n    setSuccessMessage(null)\n    setCanRestorePreviousDeck(false)\n    setAcceptedJobId(null)\n\n    if (!enabled) {",
      "    setError(null)\n    setSuccessMessage(null)\n    setAcceptedJobId(null)\n\n    if (!enabled) {",
      'slide-generation-panel:062-hunk-8-generate-reset',
    ],
    [
      "            setSuccessMessage(isRefineMode\n              ? `Refining slide ${refineSlideNumber} in the background.`\n              : `Building slide ${data.target_index + 1} in the background.`\n            )\n            setCanRestorePreviousDeck(false)\n            setAcceptedJobId(data.job_id)",
      "            setSuccessMessage(isRefineMode\n              ? `Refining slide ${refineSlideNumber} in the background.`\n              : `Building slide ${data.target_index + 1} in the background.`\n            )\n            setAcceptedJobId(data.job_id)",
      'slide-generation-panel:062-hunk-9-async-accepted',
    ],
    [
      "          setSuccessMessage(isRefineMode ? `Updated slide ${data.slide_index + 1}.` : `Built slide ${data.slide_index + 1}.`)\n          setCanRestorePreviousDeck(true)\n        }",
      "          setSuccessMessage(isRefineMode ? `Updated slide ${data.slide_index + 1}.` : `Built slide ${data.slide_index + 1}.`)\n        }",
      'slide-generation-panel:062-hunk-10-sync-built',
    ],
    [
      "            setPrompt(value)\n            setNeedsInput(null)\n            setError(null)\n            setSuccessMessage(null)\n            setCanRestorePreviousDeck(false)\n            setAcceptedJobId(null)",
      "            setPrompt(value)\n            setNeedsInput(null)\n            setError(null)\n            setSuccessMessage(null)\n            setAcceptedJobId(null)",
      'slide-generation-panel:062-hunk-11-prompt-reset',
    ],
    [
      "            <CheckCircle2 className=\"h-4 w-4 flex-shrink-0\" />\n            <span>{successMessage}</span>\n            {safeRefineEnabled && canRestorePreviousDeck && versionHistoryAvailable && (\n              <button\n                type=\"button\"\n                onClick={() => { versionHistoryBridge.open() }}\n                className=\"ml-auto flex-shrink-0 font-medium underline underline-offset-2 hover:text-emerald-900\"\n              >\n                Restore previous deck\n              </button>\n            )}\n          </div>",
      "            <CheckCircle2 className=\"h-4 w-4 flex-shrink-0\" />\n            <span>{successMessage}</span>\n          </div>",
      'slide-generation-panel:062-hunk-12-restore-link',
    ],
  ],
}

function countOccurrences(haystack, needle) {
  let count = 0
  let pos = 0
  while (true) {
    const idx = haystack.indexOf(needle, pos)
    if (idx === -1) return count
    count += 1
    pos = idx + needle.length
  }
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripSafeRefine062: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripSafeRefine062: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripSafeRefine062(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = SAFE_REFINE_062_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripSafeRefine062Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-062-safe-refine-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = SAFE_REFINE_062_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripSafeRefine062Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripSafeRefine062(rel, text)
  }
  if (matched === 0) {
    for (const sig of SAFE_REFINE_062_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripSafeRefine062Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripSafeRefine062Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}
