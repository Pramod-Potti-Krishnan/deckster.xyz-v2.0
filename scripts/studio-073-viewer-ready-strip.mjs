// Piece 073 (E17-9, Wait for a real reply from the slide viewer)
// test-only comparison helper: reverses ONLY the exact Piece 073 hunks back to base
// c7daa2a7a6a4f927bae080c21031aed529e944db in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const VIEWER_READY_073_BASE_COMMIT = "c7daa2a7a6a4f927bae080c21031aed529e944db"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const VIEWER_READY_073_FILES = [
  "components/presentation-viewer.tsx"
]

export const VIEWER_READY_073_SCOPE_FILES = new Set([
  ...VIEWER_READY_073_FILES,
  'scripts/studio-073-viewer-ready-strip.mjs',
  'scripts/test-order-viewer-ready-073.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/test-order-stop-export-065.mjs',
  'scripts/test-order-safe-slide-menu-063-studio.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/test-order-build-guard-054.mjs',
  REGISTRY,
])

export const VIEWER_READY_073_SIGS = {
  'components/presentation-viewer.tsx': [
    'NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK',
    'VIEWER_READY_TIMEOUT_MS',
    'isUsableViewerReadyReply',
    'handleViewerReadyRetry',
  ],
}

export const VIEWER_READY_073_PAIRS = {
  "components/presentation-viewer.tsx": [
    [
      "  }\n\n// Piece 073 (NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK, default OFF): wait for a real slide-info reply from the viewer.\nconst VIEWER_READY_TIMEOUT_MS = 20_000\nconst VIEWER_READY_ERROR_MESSAGE = 'Slides did not load. Try again.'\n\nfunction buildViewerRetryNavigationUrl(approvedUrl: string | null, retryRevision: number): string | null {\n  if (!approvedUrl || retryRevision <= 0) return approvedUrl\n  try {\n    const url = new URL(approvedUrl)\n    url.searchParams.set('studio_viewer_retry', String(retryRevision))\n    return url.toString()\n  } catch {\n    return approvedUrl\n  }\n}\n\nfunction isUsableViewerReadyReply(result: unknown, hasComposeJobs: boolean): boolean {\n  if (!result || typeof result !== 'object') return false\n  const record = result as Record<string, unknown>\n  if (record.success !== true) return false\n  const expectedAction = hasComposeJobs ? 'composeGetState' : 'getCurrentSlideInfo'\n  if (typeof record.action === 'string' && record.action !== expectedAction) return false\n  return isUsableFirstPollAnswer(result) && Boolean(\n    resolveSlideViewerNavigationInfo(result) || (hasComposeJobs && parseStudioNativeSlideOrder(result)),\n  )\n}\n\nfunction isViewerFrameDirtyForRemount(state: {\n  nativeSnapshotDirty: boolean\n  isEditMode: boolean\n  isSaving: boolean\n  saveStatus: SaveStatus\n  notesUnsaved: boolean\n  slideMutationPending: boolean\n  pendingDiagramStates: boolean\n}): boolean {\n  return Boolean(\n    state.nativeSnapshotDirty\n    || state.isEditMode\n    || state.isSaving\n    || state.saveStatus !== 'saved'\n    || state.notesUnsaved\n    || state.slideMutationPending\n    || state.pendingDiagramStates\n  )\n}\n\n",
      "  }\n\n",
      "presentation-viewer.tsx:073-hunk-1"
    ],
    [
      "  const [isBordersActive, setIsBordersActive] = useState(false)\n  const viewerReadyCheckEnabled = process.env.NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === 'true'\n  const viewerReadyEditingBlockedRef = useRef(false)\n  const [viewerReadyRetryState, setViewerReadyRetryState] = useState<{ baseUrl: string | null; count: number }>({\n    baseUrl: null,\n    count: 0,\n  })\n  const viewerReadyRetryRevision = viewerReadyCheckEnabled && viewerReadyRetryState.baseUrl === approvedPresentationUrl\n    ? viewerReadyRetryState.count\n    : 0\n  const approvedIframeNavigationUrl = useMemo(() => {\n    const base = buildSnapshotNavigationUrl(approvedPresentationUrl, studioShell ? buildSnapshotRevision : 0)\n    return viewerReadyCheckEnabled ? buildViewerRetryNavigationUrl(base, viewerReadyRetryRevision) : base\n  }, [approvedPresentationUrl, studioShell, buildSnapshotRevision, viewerReadyCheckEnabled, viewerReadyRetryRevision])\n  // LAYOUT-TICKET (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off): the editing frame loads with a minted viewer ticket, renewed in place by lib/studio-layout-viewer-ticket.ts. Off: exactly approvedIframeNavigationUrl.\n",
      "  const [isBordersActive, setIsBordersActive] = useState(false)\n  const approvedIframeNavigationUrl = useMemo(() => {\n    return buildSnapshotNavigationUrl(approvedPresentationUrl, studioShell ? buildSnapshotRevision : 0)\n  }, [approvedPresentationUrl, studioShell, buildSnapshotRevision])\n  // LAYOUT-TICKET (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off): the editing frame loads with a minted viewer ticket, renewed in place by lib/studio-layout-viewer-ticket.ts. Off: exactly approvedIframeNavigationUrl.\n",
      "presentation-viewer.tsx:073-hunk-2"
    ],
    [
      "    if (isBuildMutatingRef.current) return null\n    if (typeof viewerReadyEditingBlockedRef !== 'undefined' && viewerReadyEditingBlockedRef.current) return null\n    const frame = captureStudioNativeSlideFrame()\n",
      "    if (isBuildMutatingRef.current) return null\n    const frame = captureStudioNativeSlideFrame()\n",
      "presentation-viewer.tsx:073-hunk-3"
    ],
    [
      "  )\n  // Piece 073 (NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK, default OFF): track readiness separately per (frame, approved URL, navigation revision) with a 20s timeout.\n  const viewerReadyLastUrlRef = useRef<string | null>(approvedIframeNavigationUrl)\n  const viewerReadyNavRevisionRef = useRef(0)\n  const viewerReadyLoadedForNavRevRef = useRef(-1)\n  if (viewerReadyCheckEnabled && viewerReadyLastUrlRef.current !== approvedIframeNavigationUrl) {\n    viewerReadyLastUrlRef.current = approvedIframeNavigationUrl\n    viewerReadyNavRevisionRef.current += 1\n    viewerReadyLoadedForNavRevRef.current = -1\n  }\n  const [viewerReadyNavRevision, setViewerReadyNavRevision] = useState(0)\n  const effectiveViewerReadyNavRevision = viewerReadyCheckEnabled ? viewerReadyNavRevisionRef.current : 0\n  const [viewerReadyProof, setViewerReadyProof] = useState<{\n    frame: HTMLIFrameElement | null\n    approvedUrl: string\n    navigationRevision: number\n  } | null>(null)\n  const [viewerReadyFailure, setViewerReadyFailure] = useState<{\n    approvedUrl: string\n    navigationRevision: number\n    reason: 'error' | 'timeout'\n  } | null>(null)\n  const viewerReadyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)\n  const approvedIframeNavigationUrlRef = useRef(approvedIframeNavigationUrl)\n  approvedIframeNavigationUrlRef.current = approvedIframeNavigationUrl\n  const viewerReadyVerified = Boolean(\n    viewerReadyCheckEnabled\n    && viewerHasLoaded\n    && approvedIframeNavigationUrl\n    && iframeRef.current\n    && viewerReadyProof\n    && viewerReadyProof.frame === iframeRef.current\n    && viewerReadyProof.approvedUrl === approvedIframeNavigationUrl\n    && viewerReadyProof.navigationRevision === effectiveViewerReadyNavRevision\n    && !(viewerReadyFailure\n      && viewerReadyFailure.approvedUrl === approvedIframeNavigationUrl\n      && viewerReadyFailure.navigationRevision === effectiveViewerReadyNavRevision)\n  )\n  const viewerReadyFailed = Boolean(\n    viewerReadyCheckEnabled\n    && approvedIframeNavigationUrl\n    && !viewerReadyVerified\n    && viewerReadyFailure\n    && viewerReadyFailure.approvedUrl === approvedIframeNavigationUrl\n    && viewerReadyFailure.navigationRevision === effectiveViewerReadyNavRevision\n  )\n  const viewerReadyVerifiedRef = useRef(viewerReadyVerified)\n  viewerReadyVerifiedRef.current = viewerReadyVerified\n  const viewerReadyFailedRef = useRef(viewerReadyFailed)\n  viewerReadyFailedRef.current = viewerReadyFailed\n  const viewerIsReady = viewerHasLoaded\n    && (!viewerReadyCheckEnabled || viewerReadyVerified)\n    && (!studioShell\n      || snapshotSelectionRef.current?.source !== approvedIframeNavigationUrl\n      || nativeReadySource === approvedIframeNavigationUrl)\n  const viewerReadyEditingBlocked = viewerReadyCheckEnabled && !viewerIsReady\n  viewerReadyEditingBlockedRef.current = viewerReadyEditingBlocked\n  useLayoutEffect(() => {\n    if (!viewerReadyCheckEnabled) return\n    if (viewerReadyTimerRef.current) {\n      clearTimeout(viewerReadyTimerRef.current)\n      viewerReadyTimerRef.current = null\n    }\n    setViewerReadyNavRevision(viewerReadyNavRevisionRef.current)\n    setViewerReadyProof(null)\n    setViewerReadyFailure(null)\n  }, [viewerReadyCheckEnabled, approvedIframeNavigationUrl])\n  useEffect(() => {\n    if (!viewerReadyCheckEnabled || !approvedIframeNavigationUrl || viewerReadyVerified || viewerReadyFailed) {\n      if (viewerReadyTimerRef.current) {\n        clearTimeout(viewerReadyTimerRef.current)\n        viewerReadyTimerRef.current = null\n      }\n      return\n    }\n    const expectedUrl = approvedIframeNavigationUrl\n    const expectedRev = effectiveViewerReadyNavRevision\n    const timerId = setTimeout(() => {\n      viewerReadyTimerRef.current = null\n      if (approvedIframeNavigationUrlRef.current !== expectedUrl) return\n      if (viewerReadyNavRevisionRef.current !== expectedRev) return\n      if (viewerReadyVerifiedRef.current) return\n      setViewerReadyFailure({\n        approvedUrl: expectedUrl,\n        navigationRevision: expectedRev,\n        reason: 'timeout',\n      })\n    }, VIEWER_READY_TIMEOUT_MS)\n    viewerReadyTimerRef.current = timerId\n    return () => {\n      clearTimeout(timerId)\n      if (viewerReadyTimerRef.current === timerId) {\n        viewerReadyTimerRef.current = null\n      }\n    }\n  }, [viewerReadyCheckEnabled, approvedIframeNavigationUrl, effectiveViewerReadyNavRevision, viewerReadyVerified, viewerReadyFailed])\n  const onViewerReadyFrameLoadedRef = useRef<(frame: HTMLIFrameElement, loadedUrl: string) => void>(() => {})\n  onViewerReadyFrameLoadedRef.current = (frame, loadedUrl) => {\n    if (!viewerReadyCheckEnabled) return\n    if (frame !== iframeRef.current || loadedUrl !== approvedIframeNavigationUrlRef.current) return\n    const currentRev = viewerReadyNavRevisionRef.current\n    if (viewerReadyLoadedForNavRevRef.current === currentRev) {\n      if (viewerReadyTimerRef.current) {\n        clearTimeout(viewerReadyTimerRef.current)\n        viewerReadyTimerRef.current = null\n      }\n      const nextRev = currentRev + 1\n      viewerReadyNavRevisionRef.current = nextRev\n      viewerReadyLoadedForNavRevRef.current = nextRev\n      setViewerReadyNavRevision(nextRev)\n      setViewerReadyProof(null)\n      setViewerReadyFailure(null)\n      return\n    }\n    viewerReadyLoadedForNavRevRef.current = currentRev\n  }\n  const handleIframeError = useCallback((event: React.SyntheticEvent<HTMLIFrameElement>) => {\n    if (!viewerReadyCheckEnabled) return\n    if (event.currentTarget !== iframeRef.current) return\n    const expectedUrl = approvedIframeNavigationUrlRef.current\n    if (!expectedUrl) return\n    if (viewerReadyTimerRef.current) {\n      clearTimeout(viewerReadyTimerRef.current)\n      viewerReadyTimerRef.current = null\n    }\n    setViewerReadyProof(null)\n    setViewerReadyFailure({\n      approvedUrl: expectedUrl,\n      navigationRevision: viewerReadyNavRevisionRef.current,\n      reason: 'error',\n    })\n  }, [viewerReadyCheckEnabled])\n  // STUDIO-COMP3-CALL-TILE: registration begins\n",
      "  )\n  const viewerIsReady = viewerHasLoaded && (!studioShell\n    || snapshotSelectionRef.current?.source !== approvedIframeNavigationUrl\n    || nativeReadySource === approvedIframeNavigationUrl)\n  // STUDIO-COMP3-CALL-TILE: registration begins\n",
      "presentation-viewer.tsx:073-hunk-4"
    ],
    [
      "    setLoadedApprovedNavigationUrl(loadedUrl)\n    if (typeof onViewerReadyFrameLoadedRef !== 'undefined') onViewerReadyFrameLoadedRef.current?.(event.currentTarget, loadedUrl)\n    setIframeReady(true)\n",
      "    setLoadedApprovedNavigationUrl(loadedUrl)\n    setIframeReady(true)\n",
      "presentation-viewer.tsx:073-hunk-5"
    ],
    [
      "    // Don't poll if iframe isn't ready\n    if (!viewerHasLoaded || viewerReadyFailed) {\n      debugLog('\u23f8\ufe0f Polling paused - iframe not ready yet')\n",
      "    // Don't poll if iframe isn't ready\n    if (!viewerHasLoaded) {\n      debugLog('\u23f8\ufe0f Polling paused - iframe not ready yet')\n",
      "presentation-viewer.tsx:073-hunk-6"
    ],
    [
      "      const polledNavigationRevision = studioSlideNavigationRevisionRef.current\n      const polledApprovedUrl = approvedIframeNavigationUrl\n      const polledReadyNavRevision = viewerReadyNavRevisionRef.current\n      const partialFrame = studioShell && studioPartialArtifact ? captureStudioNativeSlideFrame() : null\n",
      "      const polledNavigationRevision = studioSlideNavigationRevisionRef.current\n      const partialFrame = studioShell && studioPartialArtifact ? captureStudioNativeSlideFrame() : null\n",
      "presentation-viewer.tsx:073-hunk-7"
    ],
    [
      "        if (iframeRef.current !== polledFrame || slideMutationOwnerRef.current !== polledOwner) return\n        if (viewerReadyCheckEnabled && (\n          polledApprovedUrl !== approvedIframeNavigationUrlRef.current\n          || viewerReadyNavRevisionRef.current !== polledReadyNavRevision\n          || viewerReadyFailedRef.current\n        )) return\n        if (firstTick && !isUsableFirstPollAnswer(result)) return false // STUDIO-FIRST-PAINT: a hollow answer from a viewer that has not drawn its slides yet is dropped (the interval ticks carry on); false = one retry\n",
      "        if (iframeRef.current !== polledFrame || slideMutationOwnerRef.current !== polledOwner) return\n        if (firstTick && !isUsableFirstPollAnswer(result)) return false // STUDIO-FIRST-PAINT: a hollow answer from a viewer that has not drawn its slides yet is dropped (the interval ticks carry on); false = one retry\n",
      "presentation-viewer.tsx:073-hunk-8"
    ],
    [
      "        if (result.success && (result.data || hasComposeJobs)) {\n          if (\n            viewerReadyCheckEnabled\n            && isUsableViewerReadyReply(result, hasComposeJobs)\n            && polledApprovedUrl\n            && iframeRef.current === polledFrame\n            && approvedIframeNavigationUrlRef.current === polledApprovedUrl\n            && viewerReadyNavRevisionRef.current === polledReadyNavRevision\n            && !viewerReadyFailedRef.current\n          ) {\n            if (viewerReadyTimerRef.current) {\n              clearTimeout(viewerReadyTimerRef.current)\n              viewerReadyTimerRef.current = null\n            }\n            setViewerReadyFailure(null)\n            setViewerReadyProof(prev => (\n              prev\n              && prev.frame === polledFrame\n              && prev.approvedUrl === polledApprovedUrl\n              && prev.navigationRevision === polledReadyNavRevision\n            ) ? prev : {\n              frame: polledFrame,\n              approvedUrl: polledApprovedUrl,\n              navigationRevision: polledReadyNavRevision,\n            })\n          }\n          const data = result.data ?? result\n",
      "        if (result.success && (result.data || hasComposeJobs)) {\n          const data = result.data ?? result\n",
      "presentation-viewer.tsx:073-hunk-9"
    ],
    [
      "    approvedIframeNavigationUrl, renderSlideMutationOwner, isGridActive, isBordersActive,\n    studioPartialArtifact, captureStudioNativeSlideFrame, presentationId, presentationUrl,\n    viewerReadyCheckEnabled, viewerReadyFailed, viewerReadyNavRevision])\n\n  const viewerFrameDirtyForRemount = viewerReadyCheckEnabled && isViewerFrameDirtyForRemount({\n    nativeSnapshotDirty: nativeSnapshotDirtyRef.current,\n    isEditMode,\n    isSaving,\n    saveStatus,\n    notesUnsaved: Boolean(notesV2?.unsavedForCurrentDeck),\n    slideMutationPending: slideMutationPendingRef.current || Boolean(slideMutationRequestRef.current),\n    pendingDiagramStates: pendingDiagramStatesRef.current.size > 0,\n  })\n  const viewerFrameDirtyForRemountRef = useRef(viewerFrameDirtyForRemount)\n  viewerFrameDirtyForRemountRef.current = viewerFrameDirtyForRemount\n  const handleViewerReadyRetry = useCallback(() => {\n    if (!viewerReadyCheckEnabled || !approvedPresentationUrl) return\n    if (\n      viewerFrameDirtyForRemountRef.current\n      || isViewerFrameDirtyForRemount({\n        nativeSnapshotDirty: nativeSnapshotDirtyRef.current,\n        isEditMode,\n        isSaving,\n        saveStatus,\n        notesUnsaved: Boolean(notesV2?.unsavedForCurrentDeck),\n        slideMutationPending: slideMutationPendingRef.current || Boolean(slideMutationRequestRef.current),\n        pendingDiagramStates: pendingDiagramStatesRef.current.size > 0,\n      })\n    ) {\n      return\n    }\n    if (viewerReadyTimerRef.current) {\n      clearTimeout(viewerReadyTimerRef.current)\n      viewerReadyTimerRef.current = null\n    }\n    setPollingFailureCount(0)\n    setViewerReadyProof(null)\n    setViewerReadyFailure(null)\n    setViewerReadyRetryState(prev => ({\n      baseUrl: approvedPresentationUrl,\n      count: prev.baseUrl === approvedPresentationUrl ? prev.count + 1 : 1,\n    }))\n  }, [viewerReadyCheckEnabled, approvedPresentationUrl, isEditMode, isSaving, saveStatus, notesV2?.unsavedForCurrentDeck])\n\n",
      "    approvedIframeNavigationUrl, renderSlideMutationOwner, isGridActive, isBordersActive,\n    studioPartialArtifact, captureStudioNativeSlideFrame, presentationId, presentationUrl])\n\n",
      "presentation-viewer.tsx:073-hunk-10"
    ],
    [
      "        isBuildMutatingRef.current\n        && (\n          ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S'))\n          || e.key === 'e' || e.key === 'E'\n          || e.key === 'g' || e.key === 'G'\n          || e.key === 'b' || e.key === 'B'\n        )\n      ) {\n        e.preventDefault()\n        return\n      }\n      if (\n        typeof viewerReadyEditingBlockedRef !== 'undefined'\n        && viewerReadyEditingBlockedRef.current\n        && (\n",
      "        isBuildMutatingRef.current\n        && (\n",
      "presentation-viewer.tsx:073-hunk-11"
    ],
    [
      "    if (isBuildMutatingRef.current) return false\n    if (typeof viewerReadyEditingBlockedRef !== 'undefined' && viewerReadyEditingBlockedRef.current) return false\n    const interaction = studioShell && !isCurrent ? beginStudioViewerInteraction() : null\n",
      "    if (isBuildMutatingRef.current) return false\n    const interaction = studioShell && !isCurrent ? beginStudioViewerInteraction() : null\n",
      "presentation-viewer.tsx:073-hunk-12"
    ],
    [
      "                  onLoad={handleIframeLoad}\n                  onError={viewerReadyCheckEnabled ? handleIframeError : undefined}\n                  className={cn(\n",
      "                  onLoad={handleIframeLoad}\n                  className={cn(\n",
      "presentation-viewer.tsx:073-hunk-13"
    ],
    [
      "                )}\n                {studioShell && !viewerReadyFailed && (!viewerHasLoaded || (viewerReadyCheckEnabled && !viewerReadyVerified)) && <div className=\"absolute inset-0 z-20 pointer-events-none\" data-studio-viewer-loading=\"true\">\n                  <StudioWaitingState scope=\"canvas\" message=\"Loading your slides\u2026\" />\n                </div>}\n                {viewerReadyFailed && (\n                  <div\n                    role=\"alert\"\n                    data-studio-viewer-ready-error=\"true\"\n                    className=\"absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-background/95 p-6 text-center\"\n                  >\n                    <p className=\"text-sm font-medium text-foreground\">{VIEWER_READY_ERROR_MESSAGE}</p>\n                    <button\n                      type=\"button\"\n                      data-studio-viewer-ready-retry=\"true\"\n                      disabled={viewerFrameDirtyForRemount}\n                      onClick={handleViewerReadyRetry}\n                      className=\"rounded-md border border-border bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed\"\n                    >\n                      Retry\n                    </button>\n                  </div>\n                )}\n                {studioShell && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && <StudioSlideDeleteRefreshVeil />}{/* PASS2D B4 */}\n",
      "                )}\n                {studioShell && !viewerHasLoaded && <div className=\"absolute inset-0 z-20 pointer-events-none\" data-studio-viewer-loading=\"true\">\n                  <StudioWaitingState scope=\"canvas\" message=\"Loading your slides\u2026\" />\n                </div>}\n                {studioShell && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && <StudioSlideDeleteRefreshVeil />}{/* PASS2D B4 */}\n",
      "presentation-viewer.tsx:073-hunk-14"
    ],
    [
      "                {...(railBuildPlan && railBuildRows ? { buildPlaceholders: railBuildRows, headingTotal: railBuildHeadingTotal({ totalSlides, rows: slideThumbnails.length, plan: railBuildPlan }) } : {})} // RAIL-SLIDES-1-MIDBUILD\n                {...(viewerReadyEditingBlocked ? ({\n                  selectedSlides: [],\n                  onSelectionChange: undefined,\n                  onDuplicateSlide: undefined,\n                  onDeleteSlide: undefined,\n                  onDeleteSlides: undefined,\n                  onChangeLayout: undefined,\n                  onReorderSlides: undefined,\n                  enableDragDrop: false,\n                  onRefineSlide: undefined,\n                } as Partial<React.ComponentProps<typeof SlideThumbnailStrip>>) : {})}\n              />\n",
      "                {...(railBuildPlan && railBuildRows ? { buildPlaceholders: railBuildRows, headingTotal: railBuildHeadingTotal({ totalSlides, rows: slideThumbnails.length, plan: railBuildPlan }) } : {})} // RAIL-SLIDES-1-MIDBUILD\n              />\n",
      "presentation-viewer.tsx:073-hunk-15"
    ],
    [
      "      <DeleteSlideDialog\n        open={showDeleteDialog && !buildMutating && !viewerReadyEditingBlocked}\n        onOpenChange={handleDeleteDialogOpenChange}\n",
      "      <DeleteSlideDialog\n        open={showDeleteDialog && !buildMutating}\n        onOpenChange={handleDeleteDialogOpenChange}\n",
      "presentation-viewer.tsx:073-hunk-16"
    ]
  ]
}

function countOccurrences(text, needle) {
  let n = 0
  let at = text.indexOf(needle)
  while (at !== -1) {
    n += 1
    at = text.indexOf(needle, at + 1)
  }
  return n
}

function replaceExactOnce(text, target, replacement, label) {
  const first = text.indexOf(target)
  assert.notEqual(first, -1, `stripViewerReady073: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripViewerReady073: expected hunk matched multiple times (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripViewerReady073(relPath, text) {
  if (typeof text !== 'string') return text
  const pairs = VIEWER_READY_073_PAIRS[relPath]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${relPath} :: ${label}`)
  }
  return out
}

export function stripViewerReady073Later(relPath, text) {
  if (typeof text !== 'string') return text
  if (relPath === REGISTRY) {
    return text.replace(
      /^.*import\('\.\/studio-073-viewer-ready-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 073\b.*\n/gm,
      '',
    )
  }
  const pairs = VIEWER_READY_073_PAIRS[relPath]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripViewerReady073Later (${relPath} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) return stripViewerReady073(relPath, text)
  if (matched === 0) {
    for (const sig of VIEWER_READY_073_SIGS[relPath] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripViewerReady073Later (${relPath}): drifted (signature ${JSON.stringify(sig)} present without exact hunks)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripViewerReady073Later (${relPath}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}

stripViewerReady073Later.stripFirst = true
