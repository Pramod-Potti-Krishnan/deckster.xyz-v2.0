// Piece 063 (E01-1 / E01-6 / E06-12 / E01-10, Keep structural changes on the slide strip — Studio half)
// test-only comparison helper: reverses ONLY the exact Piece 063 hunks back to base
// 042830cfa6e5be5aae339f9558aaee3a068e9dc5 in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const SAFE_SLIDE_MENU_063_BASE_COMMIT = '042830cfa6e5be5aae339f9558aaee3a068e9dc5'
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const SAFE_SLIDE_MENU_063_FILES = [
  "components/element-format-panel/slide-format-panel.tsx",
  "app/builder/page.tsx",
  "components/presentation-viewer.tsx",
  "lib/slide-thumbnail-menu.ts",
  "components/slide-thumbnail-strip.tsx",
  "lib/studio-add-slide-v2.ts"
]

export const SAFE_SLIDE_MENU_063_SCOPE_FILES = new Set([
  ...SAFE_SLIDE_MENU_063_FILES,
  'scripts/studio-063-safe-slide-menu-strip.mjs',
  'scripts/test-order-safe-slide-menu-063-studio.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-studio-add-slide-v2.mjs',
  REGISTRY,
])

export const SAFE_SLIDE_MENU_063_SIGS = {
  'components/element-format-panel/slide-format-panel.tsx': ['NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED'],
  'app/builder/page.tsx': ['NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED'],
  'components/presentation-viewer.tsx': ['NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED', 'safeSlideMenuThumbnails'],
  'lib/slide-thumbnail-menu.ts': ['canChangeLayout?: boolean'],
  'components/slide-thumbnail-strip.tsx': ['NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED', 'data-thumbnail-action="refine"'],
  'lib/studio-add-slide-v2.ts': ['SAFE_SLIDE_MENU_ADD_SLIDE_V2_DISABLED_OPTIONS'],
}

export const SAFE_SLIDE_MENU_063_PAIRS = {
  "components/element-format-panel/slide-format-panel.tsx": [
    [
      "}: SlideFormatPanelProps) {\n  const safeSlideMenuEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n  const [activeTab, setActiveTab] = useState<TabType>(() => (safeSlideMenuEnabled ? 'format' : 'add'))\n  const effectiveTab: TabType = safeSlideMenuEnabled ? 'format' : activeTab\n\n",
      "}: SlideFormatPanelProps) {\n  const [activeTab, setActiveTab] = useState<TabType>('add')\n\n",
      "slide-format-panel.tsx:063-hunk-1"
    ],
    [
      "          {/* Quick Actions */}\n          {!safeSlideMenuEnabled && (\n          <div className=\"flex items-center gap-1\">\n",
      "          {/* Quick Actions */}\n          <div className=\"flex items-center gap-1\">\n",
      "slide-format-panel.tsx:063-hunk-2"
    ],
    [
      "          </div>\n          )}\n        </div>\n",
      "          </div>\n        </div>\n",
      "slide-format-panel.tsx:063-hunk-3"
    ],
    [
      "      {/* Tab Selector */}\n      {!safeSlideMenuEnabled && (\n      <div className=\"px-3 pt-3\">\n",
      "      {/* Tab Selector */}\n      <div className=\"px-3 pt-3\">\n",
      "slide-format-panel.tsx:063-hunk-4"
    ],
    [
      "        </div>\n      </div>\n      )}\n\n      {/* Tab Content */}\n",
      "        </div>\n      </div>\n\n      {/* Tab Content */}\n",
      "slide-format-panel.tsx:063-hunk-5"
    ],
    [
      "\n        {effectiveTab === 'add' && (\n          <>\n",
      "\n        {activeTab === 'add' && (\n          <>\n",
      "slide-format-panel.tsx:063-hunk-6"
    ],
    [
      "\n        {effectiveTab === 'layout' && (\n          <>\n",
      "\n        {activeTab === 'layout' && (\n          <>\n",
      "slide-format-panel.tsx:063-hunk-7"
    ],
    [
      "\n        {effectiveTab === 'format' && (\n          <>\n",
      "\n        {activeTab === 'format' && (\n          <>\n",
      "slide-format-panel.tsx:063-hunk-8"
    ]
  ],
  "app/builder/page.tsx": [
    [
      "  const studioTemplateVisible = inspectorIsVisible('template')\n  const safeSlideMenuEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n  // PASS2B G02 (flag NEXT_PUBLIC_STUDIO_WELCOME_POLISH, default off): no collapsed Slide edge tab on the welcome screen or over the outline.\n  const studioSlideTabHidden = (studioShell && studioSlideEdgeTabHidden({\n    enabled: process.env.NEXT_PUBLIC_STUDIO_WELCOME_POLISH === 'true', panelOpen: isSlideDrawerOpen || studioSlideVisible,\n    landing: studioWelcome, builtDeck: studioCanvasLifecycle.hasGeneratedDeck, activeVersion: effectiveActiveVersion,\n  })) || (safeSlideMenuEnabled && process.env.NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED === 'true' && !isSlideDrawerOpen && !studioSlideVisible)\n  const studioInspectorWidth = workspaceLayout.inspectorWidth\n",
      "  const studioTemplateVisible = inspectorIsVisible('template')\n  // PASS2B G02 (flag NEXT_PUBLIC_STUDIO_WELCOME_POLISH, default off): no collapsed Slide edge tab on the welcome screen or over the outline.\n  const studioSlideTabHidden = studioShell && studioSlideEdgeTabHidden({\n    enabled: process.env.NEXT_PUBLIC_STUDIO_WELCOME_POLISH === 'true', panelOpen: isSlideDrawerOpen || studioSlideVisible,\n    landing: studioWelcome, builtDeck: studioCanvasLifecycle.hasGeneratedDeck, activeVersion: effectiveActiveVersion,\n  })\n  const studioInspectorWidth = workspaceLayout.inspectorWidth\n",
      "page.tsx:063-hunk-1"
    ],
    [
      "              if (studioShell) closeStudioFormat()\n              if (safeSlideMenuEnabled) {\n                setShowTextBoxPanel(false)\n                setShowElementPanel(false)\n              }\n              setSelectedTextBoxId(null)\n",
      "              if (studioShell) closeStudioFormat()\n              setSelectedTextBoxId(null)\n",
      "page.tsx:063-hunk-2"
    ],
    [
      "              if (studioShell) closeStudioFormat()\n              if (safeSlideMenuEnabled) {\n                setShowElementPanel(false)\n                setShowTextBoxPanel(false)\n              }\n              setSelectedElementId(null)\n",
      "              if (studioShell) closeStudioFormat()\n              setSelectedElementId(null)\n",
      "page.tsx:063-hunk-3"
    ],
    [
      "              if (!deletedActiveElement) return\n              if (safeSlideMenuEnabled) {\n                if (studioShell) closeStudioFormat()\n                setShowElementPanel(false)\n                setShowTextBoxPanel(false)\n              }\n              setSelectedElementId(null)\n",
      "              if (!deletedActiveElement) return\n              setSelectedElementId(null)\n",
      "page.tsx:063-hunk-4"
    ]
  ],
  "components/presentation-viewer.tsx": [
    [
      "  Palette,\n  Paintbrush,\n  TrendingUp,\n",
      "  Palette,\n  TrendingUp,\n",
      "presentation-viewer.tsx:063-hunk-1"
    ],
    [
      "\nfunction isSafeBlankSlideLayout(layout: string | null | undefined): boolean {\n  if (typeof layout !== 'string') return false\n  const normalized = layout.trim().toLowerCase()\n  return normalized === 'b1' || normalized === 'b1-blank'\n}\n\nfunction extractAddedSlideId(result: unknown): string | null {\n  if (!result || typeof result !== 'object' || Array.isArray(result)) return null\n  const r = result as Record<string, unknown>\n  const data = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? (r.data as Record<string, unknown>) : null\n  const slide = r.slide && typeof r.slide === 'object' && !Array.isArray(r.slide) ? (r.slide as Record<string, unknown>) : null\n  const dataSlide = data?.slide && typeof data.slide === 'object' && !Array.isArray(data.slide) ? (data.slide as Record<string, unknown>) : null\n  const raw = r.slide_id ?? r.slideId ?? data?.slide_id ?? data?.slideId ?? slide?.slide_id ?? slide?.slideId ?? dataSlide?.slide_id ?? dataSlide?.slideId\n  return typeof raw === 'string' && raw.trim() ? raw.trim() : null\n}\n\nfunction resolveSaveStatusEditedBlankSlideIds(\n  eventData: Record<string, unknown>,\n  slides: ReadonlyArray<SlideThumbnail>,\n  expectedNativeCount: number,\n  isOrderStale: boolean = false,\n): { clearAll: boolean; slideIds: string[] } {\n  const clearAllResult = { clearAll: true, slideIds: [] as string[] }\n  const nativeSlides = slides.filter((slide) => !slide.buildPlaceholder)\n  const orderValid = (() => {\n    if (isOrderStale || nativeSlides.length === 0) return false\n    if (expectedNativeCount > 0 && nativeSlides.length !== expectedNativeCount) return false\n    const seenIds = new Set<string>()\n    for (let i = 0; i < nativeSlides.length; i += 1) {\n      const slide = nativeSlides[i]\n      if (typeof slide.actualSlideIndex === 'number' && slide.actualSlideIndex !== i) return false\n      const id = typeof slide.slideId === 'string' ? slide.slideId.trim() : ''\n      if (!id || seenIds.has(id)) return false\n      seenIds.add(id)\n    }\n    return true\n  })()\n\n  const mapIndexToId = (rawIndex: unknown): string | null => {\n    if (!orderValid) return null\n    if (typeof rawIndex !== 'number' || !Number.isSafeInteger(rawIndex) || rawIndex < 0) return null\n    if (rawIndex >= nativeSlides.length) return null\n    const id = typeof nativeSlides[rawIndex]?.slideId === 'string' ? nativeSlides[rawIndex].slideId!.trim() : ''\n    return id || null\n  }\n\n  if (eventData.slides !== undefined) {\n    if (!Array.isArray(eventData.slides)) return clearAllResult\n    if (eventData.slides.length === 0) {\n      const fallbackId = typeof eventData.slideId === 'string' ? eventData.slideId.trim() : ''\n      if (fallbackId) return { clearAll: false, slideIds: [fallbackId] }\n      if (eventData.slideIndex !== undefined && eventData.slideIndex !== null) {\n        const mapped = mapIndexToId(eventData.slideIndex)\n        return mapped ? { clearAll: false, slideIds: [mapped] } : clearAllResult\n      }\n      return clearAllResult\n    }\n    const dedupIndices = new Set<number>()\n    for (const entry of eventData.slides) {\n      if (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < 0) {\n        return clearAllResult\n      }\n      dedupIndices.add(entry)\n    }\n    const resolvedIds: string[] = []\n    const seenResolved = new Set<string>()\n    for (const idx of dedupIndices) {\n      const id = mapIndexToId(idx)\n      if (!id) return clearAllResult\n      if (!seenResolved.has(id)) {\n        seenResolved.add(id)\n        resolvedIds.push(id)\n      }\n    }\n    return resolvedIds.length > 0 ? { clearAll: false, slideIds: resolvedIds } : clearAllResult\n  }\n\n  if (typeof eventData.slideId === 'string' && eventData.slideId.trim()) {\n    return { clearAll: false, slideIds: [eventData.slideId.trim()] }\n  }\n  if (eventData.slideIndex !== undefined && eventData.slideIndex !== null) {\n    const mapped = mapIndexToId(eventData.slideIndex)\n    return mapped ? { clearAll: false, slideIds: [mapped] } : clearAllResult\n  }\n  return clearAllResult\n}\n\nfunction isSessionBlankSlideEligibleForLayoutChange(\n  slide: Pick<SlideThumbnail, 'slideId' | 'layout'> | null | undefined,\n  trackedIds: ReadonlySet<string>,\n): boolean {\n  if (!slide) return false\n  const id = typeof slide.slideId === 'string' ? slide.slideId.trim() : ''\n  if (!id || !trackedIds.has(id)) return false\n  if (slide.layout && !isSafeBlankSlideLayout(slide.layout)) return false\n  return true\n}\n\nexport interface StudioPartialNativeReadback {\n",
      "\nexport interface StudioPartialNativeReadback {\n",
      "presentation-viewer.tsx:063-hunk-2"
    ],
    [
      "  const [slidesModifiedByCrud, setSlidesModifiedByCrud] = useState(false)\n  // Piece 063 (NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED): track slide IDs created by manual blank creation in THIS session only; clear on edit or reload.\n  const safeSlideMenuEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n  const [sessionManualBlankSlideIds, setSessionManualBlankSlideIds] = useState<string[]>([])\n  const sessionManualBlankSlideIdsRef = useRef<Set<string>>(new Set())\n  const slideThumbnailsRef = useRef<SlideThumbnail[]>([])\n  const staleSessionBlankOrderThumbnailsRef = useRef<SlideThumbnail[] | null>(null)\n  const clearSessionManualBlankSlidesForSaveEventRef = useRef<(eventData: Record<string, unknown>) => void>(() => {})\n  const recordSessionManualBlankSlideId = useCallback((slideId: string | null | undefined) => {\n    if (!safeSlideMenuEnabled) return\n    const id = typeof slideId === 'string' ? slideId.trim() : ''\n    if (!id || sessionManualBlankSlideIdsRef.current.has(id)) return\n    sessionManualBlankSlideIdsRef.current.add(id)\n    setSessionManualBlankSlideIds(Array.from(sessionManualBlankSlideIdsRef.current))\n  }, [safeSlideMenuEnabled])\n  const clearSessionManualBlankSlideId = useCallback((slideId?: string | null) => {\n    if (!safeSlideMenuEnabled) return\n    const id = typeof slideId === 'string' ? slideId.trim() : ''\n    if (id) {\n      if (!sessionManualBlankSlideIdsRef.current.delete(id)) return\n      setSessionManualBlankSlideIds(Array.from(sessionManualBlankSlideIdsRef.current))\n      return\n    }\n    if (sessionManualBlankSlideIdsRef.current.size === 0) return\n    sessionManualBlankSlideIdsRef.current.clear()\n    setSessionManualBlankSlideIds([])\n  }, [safeSlideMenuEnabled])\n  const clearCurrentSessionManualBlankSlide = useCallback((slideIndexOverride?: number | null) => {\n    if (!safeSlideMenuEnabled || sessionManualBlankSlideIdsRef.current.size === 0) return\n    const idx = typeof slideIndexOverride === 'number' && slideIndexOverride >= 0\n      ? slideIndexOverride\n      : Math.max(0, snapshotCurrentSlideRef.current - 1)\n    const id = slideThumbnailsRef.current[idx]?.slideId\n    clearSessionManualBlankSlideId(id || null)\n  }, [safeSlideMenuEnabled, clearSessionManualBlankSlideId])\n  const recordSessionManualBlankSlideIdRef = useRef(recordSessionManualBlankSlideId)\n  recordSessionManualBlankSlideIdRef.current = recordSessionManualBlankSlideId\n  const clearSessionManualBlankSlideIdRef = useRef(clearSessionManualBlankSlideId)\n  clearSessionManualBlankSlideIdRef.current = clearSessionManualBlankSlideId\n  const clearCurrentSessionManualBlankSlideRef = useRef(clearCurrentSessionManualBlankSlide)\n  clearCurrentSessionManualBlankSlideRef.current = clearCurrentSessionManualBlankSlide\n  // NEXT_PUBLIC_STUDIO_SESSION_HYGIENE: every manual slide mutation (add, duplicate, delete, reorder) raises the flag above, so\n",
      "  const [slidesModifiedByCrud, setSlidesModifiedByCrud] = useState(false)\n  // NEXT_PUBLIC_STUDIO_SESSION_HYGIENE: every manual slide mutation (add, duplicate, delete, reorder) raises the flag above, so\n",
      "presentation-viewer.tsx:063-hunk-3"
    ],
    [
      "    debugLog('\u2705 Iframe loaded and ready')\n    if (safeSlideMenuEnabled) clearSessionManualBlankSlideIdRef.current()\n    loadedUrl = approvedIframeNavigationUrl // LAYOUT-TICKET-READY (PL-62): what readiness and the native frame's source compare is the approved URL, not the ticketed src\n",
      "    debugLog('\u2705 Iframe loaded and ready')\n    loadedUrl = approvedIframeNavigationUrl // LAYOUT-TICKET-READY (PL-62): what readiness and the native frame's source compare is the approved URL, not the ticketed src\n",
      "presentation-viewer.tsx:063-hunk-4"
    ],
    [
      "  const railBuildRows = useMemo(() => railBuildPlan ? railBuildPlaceholders({ rows: slideThumbnails.length, plan: railBuildPlan, thumbnailUrlsBySlide }) : null, [railBuildPlan, slideThumbnails.length, thumbnailUrlsBySlide]) // RAIL-SLIDES-1-MIDBUILD\n  slideThumbnailsRef.current = slideThumbnails\n  if (staleSessionBlankOrderThumbnailsRef.current !== null && staleSessionBlankOrderThumbnailsRef.current !== slideThumbnails) {\n    staleSessionBlankOrderThumbnailsRef.current = null\n  }\n  const clearSessionManualBlankSlidesForSaveEvent = useCallback((eventData: Record<string, unknown>) => {\n    if (!safeSlideMenuEnabled || sessionManualBlankSlideIdsRef.current.size === 0) return\n    const currentSlides = slideThumbnailsRef.current\n    const isOrderStale = slideMutationPendingRef.current\n      || (staleSessionBlankOrderThumbnailsRef.current !== null\n        && staleSessionBlankOrderThumbnailsRef.current === currentSlides)\n    const resolution = resolveSaveStatusEditedBlankSlideIds(\n      eventData,\n      currentSlides,\n      slideTotalsRef.current.total,\n      isOrderStale,\n    )\n    if (resolution.clearAll) {\n      clearSessionManualBlankSlideId()\n      return\n    }\n    let changed = false\n    for (const id of resolution.slideIds) {\n      if (sessionManualBlankSlideIdsRef.current.delete(id)) changed = true\n    }\n    if (changed) {\n      setSessionManualBlankSlideIds(Array.from(sessionManualBlankSlideIdsRef.current))\n    }\n  }, [safeSlideMenuEnabled, clearSessionManualBlankSlideId])\n  clearSessionManualBlankSlidesForSaveEventRef.current = clearSessionManualBlankSlidesForSaveEvent\n  useEffect(() => {\n    if (!safeSlideMenuEnabled) return\n    clearSessionManualBlankSlideId()\n  }, [safeSlideMenuEnabled, approvedIframeNavigationUrl, presentationId, sessionId, activeVersion, clearSessionManualBlankSlideId])\n  useEffect(() => {\n    if (!safeSlideMenuEnabled || sessionManualBlankSlideIdsRef.current.size === 0) return\n    for (const job of composeJobs) {\n      if (job.targetSlideId) clearSessionManualBlankSlideId(job.targetSlideId)\n      else if (typeof job.targetLayoutIndex === 'number') clearCurrentSessionManualBlankSlide(job.targetLayoutIndex)\n    }\n  }, [safeSlideMenuEnabled, composeJobs, clearSessionManualBlankSlideId, clearCurrentSessionManualBlankSlide])\n  const safeSlideMenuThumbnails = useMemo<SlideThumbnail[]>(() => {\n    if (!safeSlideMenuEnabled) return slideThumbnails\n    const tracked = new Set(sessionManualBlankSlideIds)\n    return slideThumbnails.map((slide) => ({\n      ...slide,\n      canChangeLayout: isSessionBlankSlideEligibleForLayoutChange(slide, tracked),\n    }))\n  }, [safeSlideMenuEnabled, slideThumbnails, sessionManualBlankSlideIds])\n  // Define handlers FIRST (before effects that use them)\n",
      "  const railBuildRows = useMemo(() => railBuildPlan ? railBuildPlaceholders({ rows: slideThumbnails.length, plan: railBuildPlan, thumbnailUrlsBySlide }) : null, [railBuildPlan, slideThumbnails.length, thumbnailUrlsBySlide]) // RAIL-SLIDES-1-MIDBUILD\n  // Define handlers FIRST (before effects that use them)\n",
      "presentation-viewer.tsx:063-hunk-5"
    ],
    [
      "        committedSlideNumber = newSlideNumber\n        const addedBlankSlideId = typeof recordSessionManualBlankSlideIdRef !== 'undefined' && isSafeBlankSlideLayout(layoutId) ? extractAddedSlideId(result) : null\n        if (addedBlankSlideId) recordSessionManualBlankSlideIdRef.current(addedBlankSlideId)\n\n",
      "        committedSlideNumber = newSlideNumber\n\n",
      "presentation-viewer.tsx:063-hunk-6"
    ],
    [
      "                })) as SlideThumbnail[]\n                if (!addedBlankSlideId && typeof recordSessionManualBlankSlideIdRef !== 'undefined' && isSafeBlankSlideLayout(layoutId) && order.slideIds[newSlideIndex]) {\n                  recordSessionManualBlankSlideIdRef.current(order.slideIds[newSlideIndex])\n                }\n                thumbnailNativeRevisionRef.current += 1\n",
      "                })) as SlideThumbnail[]\n                thumbnailNativeRevisionRef.current += 1\n",
      "presentation-viewer.tsx:063-hunk-7"
    ],
    [
      "  const handleChangeLayout = useCallback(async (slideIndex: number, newLayout: SlideLayoutType) => {\n    const safeSlideMenuActive = typeof safeSlideMenuEnabled !== 'undefined' && safeSlideMenuEnabled\n    const nativeSlides = safeSlideMenuActive && typeof slideThumbnailsRef !== 'undefined'\n      ? slideThumbnailsRef.current.filter((slide) => !slide.buildPlaceholder)\n      : []\n    const targetSlide = safeSlideMenuActive ? nativeSlides[slideIndex] : undefined\n    const targetSlideId = typeof targetSlide?.slideId === 'string' ? targetSlide.slideId.trim() : null\n    if (safeSlideMenuActive && !isSessionBlankSlideEligibleForLayoutChange(targetSlide, sessionManualBlankSlideIdsRef.current)) {\n      const canRefine = typeof onRefineSlide === 'function'\n      toast(\n        canRefine\n          ? {\n              title: 'Refine slide',\n              description: 'Layout change is only allowed on an empty blank slide; use Refine or create a new slide',\n            }\n          : {\n              title: 'Change Layout',\n              description: 'Layout change is only allowed on an empty blank slide',\n            },\n      )\n      return\n    }\n    const mutation = beginStudioNativeSlideMutation('layout change')\n",
      "  const handleChangeLayout = useCallback(async (slideIndex: number, newLayout: SlideLayoutType) => {\n    const mutation = beginStudioNativeSlideMutation('layout change')\n",
      "presentation-viewer.tsx:063-hunk-8"
    ],
    [
      "      if (result.success) {\n        if (safeSlideMenuActive) clearSessionManualBlankSlideId(targetSlideId)\n        invalidateThumbnails()\n",
      "      if (result.success) {\n        invalidateThumbnails()\n",
      "presentation-viewer.tsx:063-hunk-9"
    ],
    [
      "      toast({\n        title: 'Error',\n        description: 'Failed to change layout. Please try again.',\n        variant: 'destructive'\n      })\n    } finally { mutation.release() }\n  }, [toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict, onRefineSlide])\n",
      "      toast({\n        title: 'Error',\n        description: 'Failed to change layout. Please try again.',\n        variant: 'destructive'\n      })\n    } finally { mutation.release() }\n  }, [toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])\n",
      "presentation-viewer.tsx:063-hunk-9b"
    ],
    [
      "        toast({\n          title: 'Slide Moved',\n          description: `Slide moved from position ${fromIndex + 1} to ${toIndex + 1}`\n        })\n        if (typeof safeSlideMenuEnabled !== 'undefined' && safeSlideMenuEnabled && typeof staleSessionBlankOrderThumbnailsRef !== 'undefined') {\n          staleSessionBlankOrderThumbnailsRef.current = slideThumbnailsRef.current\n        }\n\n        notesV2MoveOp?.succeeded()\n",
      "        toast({\n          title: 'Slide Moved',\n          description: `Slide moved from position ${fromIndex + 1} to ${toIndex + 1}`\n        })\n\n        notesV2MoveOp?.succeeded()\n",
      "presentation-viewer.tsx:063-hunk-9c"
    ],
    [
      "    try {\n      if (typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') clearCurrentSessionManualBlankSlideRef.current(currentSlide - 1)\n      const result = await sendCommand(iframeRef.current!, 'insertTextBox', {\n",
      "    try {\n      const result = await sendCommand(iframeRef.current!, 'insertTextBox', {\n",
      "presentation-viewer.tsx:063-hunk-10"
    ],
    [
      "    if (studioShell) viewerInteractionIntentRef.current += 1\n    if (typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') clearCurrentSessionManualBlankSlideRef.current(slideIndex)\n    try {\n",
      "    if (studioShell) viewerInteractionIntentRef.current += 1\n    try {\n",
      "presentation-viewer.tsx:063-hunk-11"
    ],
    [
      "    if (studioShell) viewerInteractionIntentRef.current += 1\n    if (typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') clearCurrentSessionManualBlankSlideRef.current(typeof params?.slideIndex === 'number' ? params.slideIndex : null)\n    return sendCommand(iframeRef.current, action, params)\n",
      "    if (studioShell) viewerInteractionIntentRef.current += 1\n    return sendCommand(iframeRef.current, action, params)\n",
      "presentation-viewer.tsx:063-hunk-12"
    ],
    [
      "    if (studioShell) viewerInteractionIntentRef.current += 1\n    if (typeof clearSessionManualBlankSlideIdRef !== 'undefined') clearSessionManualBlankSlideIdRef.current()\n\n",
      "    if (studioShell) viewerInteractionIntentRef.current += 1\n\n",
      "presentation-viewer.tsx:063-hunk-13"
    ],
    [
      "    if (!isReadOnlyElementCommand && isBuildMutatingRef.current) {\n      throw new Error(BUILD_MUTATING_REASON)\n    }\n    if (!isReadOnlyElementCommand && typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') {\n      clearCurrentSessionManualBlankSlideRef.current(typeof params?.slideIndex === 'number' ? params.slideIndex : null)\n    }\n    if (studioShell && !isReadOnlyElementCommand) viewerInteractionIntentRef.current += 1\n",
      "    if (!isReadOnlyElementCommand && isBuildMutatingRef.current) {\n      throw new Error(BUILD_MUTATING_REASON)\n    }\n    if (studioShell && !isReadOnlyElementCommand) viewerInteractionIntentRef.current += 1\n",
      "presentation-viewer.tsx:063-hunk-14"
    ],
    [
      "        if (status !== 'saved') {\n          if (safeSlideMenuEnabled) {\n            clearSessionManualBlankSlidesForSaveEventRef.current(event.data as Record<string, unknown>)\n          }\n          if (!studioArrangeOwnsSaveStatus(status)) // STUDIO-ARRANGE: Layout's \"unsaved\" for the selection's own Arrange command (it arrives before the answer) does not retire the selection\n",
      "        if (status !== 'saved') {\n          if (!studioArrangeOwnsSaveStatus(status)) // STUDIO-ARRANGE: Layout's \"unsaved\" for the selection's own Arrange command (it arrives before the answer) does not retire the selection\n",
      "presentation-viewer.tsx:063-hunk-15"
    ],
    [
      "\n        const safeSlideMenuToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.\n",
      "\n        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.\n",
      "presentation-viewer.tsx:063-hunk-16"
    ],
    [
      "\n              {studioShell && onStudioFormatRequested && (() => {\n                const formatNoSelectionHint = safeSlideMenuToolbarEnabled && !buildMutating && viewerIsReady && !templateModeOn && !isSlideMutationPending && !studioFormatBusy && !studioFormatSelection?.isCurrent()\n                const formatButton = (\n                  <button type=\"button\"\n                    disabled={!viewerIsReady || templateModeOn || isSlideMutationPending || studioFormatBusy || buildMutating || !studioFormatSelection?.isCurrent()}\n                    className={cn(toolbarButtonClass, toolbarBtnBase)}\n                    title={buildMutating ? BUILD_MUTATING_REASON : formatNoSelectionHint ? \"Select an element on the slide to format it.\" : \"Format the selected element\"}\n                    onClick={() => { if (isBuildMutatingRef.current) return; if (studioFormatSelection?.isCurrent()) onStudioFormatRequested(studioFormatSelection) }}>\n                    {safeSlideMenuToolbarEnabled ? <Paintbrush className=\"h-5 w-5\" /> : <Palette className=\"h-5 w-5\" />}<span className={toolbarLabelClass}>Format</span>\n                  </button>\n                )\n                const wrapped = formatNoSelectionHint\n                  ? <span title=\"Select an element on the slide to format it.\" data-studio-format-selection-hint=\"true\" className=\"inline-flex [&_button]:pointer-events-none\">{formatButton}</span>\n                  : formatButton\n                return buildGuardWrap(wrapped, 'Format')\n              })()}\n\n",
      "\n              {studioShell && onStudioFormatRequested && buildGuardWrap(<button type=\"button\"\n                disabled={!viewerIsReady || templateModeOn || isSlideMutationPending || studioFormatBusy || buildMutating || !studioFormatSelection?.isCurrent()}\n                className={cn(toolbarButtonClass, toolbarBtnBase)} title={buildMutating ? BUILD_MUTATING_REASON : \"Format the selected element\"}\n                onClick={() => { if (isBuildMutatingRef.current) return; if (studioFormatSelection?.isCurrent()) onStudioFormatRequested(studioFormatSelection) }}>\n                <Palette className=\"h-5 w-5\" /><span className={toolbarLabelClass}>Format</span>\n              </button>, 'Format')}\n\n",
      "presentation-viewer.tsx:063-hunk-17"
    ],
    [
      "                className={cn(toolbarButtonClass, toolbarBtnBase)}\n                title={buildMutating ? BUILD_MUTATING_REASON : tabPaused ? studioTabPausedHint : safeSlideMenuToolbarEnabled ? \"Deck theme\" : \"Presentation theme\"}\n                aria-label={studioShell ? (safeSlideMenuToolbarEnabled ? \"Deck theme\" : \"Theme\") : undefined}\n                data-studio-v4-secondary={studioShell ? \"true\" : undefined}\n",
      "                className={cn(toolbarButtonClass, toolbarBtnBase)}\n                title={buildMutating ? BUILD_MUTATING_REASON : tabPaused ? studioTabPausedHint : \"Presentation theme\"}\n                aria-label={studioShell ? \"Theme\" : undefined}\n                data-studio-v4-secondary={studioShell ? \"true\" : undefined}\n",
      "presentation-viewer.tsx:063-hunk-18"
    ],
    [
      "                <Palette className=\"h-5 w-5\" />\n                <span className={toolbarLabelClass}>{safeSlideMenuToolbarEnabled ? \"Deck theme\" : \"Theme\"}</span>\n              </button>, 'theme', safeSlideMenuToolbarEnabled ? 'Deck theme' : 'Theme')}\n\n",
      "                <Palette className=\"h-5 w-5\" />\n                <span className={toolbarLabelClass}>Theme</span>\n              </button>, 'theme', 'Theme')}\n\n",
      "presentation-viewer.tsx:063-hunk-19"
    ],
    [
      "                    className={cn(toolbarButtonClass, toolbarBtnQuiet)}\n                    title={safeSlideMenuToolbarEnabled ? \"Editing mode\" : \"Editing mode + theme\"}\n                    aria-label={studioShell ? \"Mode\" : undefined}\n",
      "                    className={cn(toolbarButtonClass, toolbarBtnQuiet)}\n                    title=\"Editing mode + theme\"\n                    aria-label={studioShell ? \"Mode\" : undefined}\n",
      "presentation-viewer.tsx:063-hunk-20"
    ],
    [
      "                    </DropdownMenuRadioGroup>\n                    {!safeSlideMenuToolbarEnabled && (\n                      <>\n                        <DropdownMenuSeparator />\n                        <DropdownMenuLabel className=\"text-[10px] uppercase tracking-wider text-muted-foreground\">\n                          Theme\n                        </DropdownMenuLabel>\n                        <DropdownMenuRadioGroup\n                          value={resolvedTheme === 'dark' ? 'dark' : 'light'}\n                          onValueChange={(v) => setTheme(v)}\n                        >\n                          <DropdownMenuRadioItem value=\"light\" className=\"cursor-pointer whitespace-nowrap\">\n                            <Sun className=\"h-4 w-4 mr-2\" /> Light\n                          </DropdownMenuRadioItem>\n                          <DropdownMenuRadioItem value=\"dark\" className=\"cursor-pointer whitespace-nowrap\">\n                            <Moon className=\"h-4 w-4 mr-2\" /> Dark\n                          </DropdownMenuRadioItem>\n                        </DropdownMenuRadioGroup>\n                      </>\n                    )}\n                  </DropdownMenuContent>\n",
      "                    </DropdownMenuRadioGroup>\n                    <DropdownMenuSeparator />\n                    <DropdownMenuLabel className=\"text-[10px] uppercase tracking-wider text-muted-foreground\">\n                      Theme\n                    </DropdownMenuLabel>\n                    <DropdownMenuRadioGroup\n                      value={resolvedTheme === 'dark' ? 'dark' : 'light'}\n                      onValueChange={(v) => setTheme(v)}\n                    >\n                      <DropdownMenuRadioItem value=\"light\" className=\"cursor-pointer whitespace-nowrap\">\n                        <Sun className=\"h-4 w-4 mr-2\" /> Light\n                      </DropdownMenuRadioItem>\n                      <DropdownMenuRadioItem value=\"dark\" className=\"cursor-pointer whitespace-nowrap\">\n                        <Moon className=\"h-4 w-4 mr-2\" /> Dark\n                      </DropdownMenuRadioItem>\n                    </DropdownMenuRadioGroup>\n                  </DropdownMenuContent>\n",
      "presentation-viewer.tsx:063-hunk-21"
    ],
    [
      "              <SlideThumbnailStrip\n                slides={safeSlideMenuThumbnails}\n                currentSlide={currentSlide}\n",
      "              <SlideThumbnailStrip\n                slides={slideThumbnails}\n                currentSlide={currentSlide}\n",
      "presentation-viewer.tsx:063-hunk-22"
    ]
  ],
  "lib/slide-thumbnail-menu.ts": [
    [
      "  changeLayout: { disabled: boolean } | null\n  refine?: { disabled: boolean } | null\n  moveUp: { disabled: boolean } | null\n",
      "  changeLayout: { disabled: boolean } | null\n  moveUp: { disabled: boolean } | null\n",
      "slide-thumbnail-menu.ts:063-hunk-1"
    ],
    [
      "  selectedCount: number\n  canChangeLayout?: boolean\n  can: {\n",
      "  selectedCount: number\n  can: {\n",
      "slide-thumbnail-menu.ts:063-hunk-2"
    ],
    [
      "    deleteMulti: boolean\n    refine?: boolean\n  }\n}): SlideThumbnailMenuModel {\n  const { realSlideNumber, slidesTotal, isItemProcessing, selectedCount, canChangeLayout, can } = args\n  const multi = selectedCount > 1 && can.deleteMulti\n  const allowChangeLayout = can.changeLayout && canChangeLayout !== false\n  const refine = !allowChangeLayout && can.refine ? { disabled: isItemProcessing } : undefined\n  return {\n    duplicate: can.duplicate ? { disabled: isItemProcessing } : null,\n    changeLayout: allowChangeLayout ? { disabled: isItemProcessing } : null,\n    ...(refine !== undefined ? { refine } : {}),\n    moveUp: can.reorder\n",
      "    deleteMulti: boolean\n  }\n}): SlideThumbnailMenuModel {\n  const { realSlideNumber, slidesTotal, isItemProcessing, selectedCount, can } = args\n  const multi = selectedCount > 1 && can.deleteMulti\n  return {\n    duplicate: can.duplicate ? { disabled: isItemProcessing } : null,\n    changeLayout: can.changeLayout ? { disabled: isItemProcessing } : null,\n    moveUp: can.reorder\n",
      "slide-thumbnail-menu.ts:063-hunk-3"
    ],
    [
      "  return Boolean(\n    model.duplicate || model.changeLayout || model.refine || model.moveUp || model.moveDown || model.delete,\n  )\n",
      "  return Boolean(\n    model.duplicate || model.changeLayout || model.moveUp || model.moveDown || model.delete,\n  )\n",
      "slide-thumbnail-menu.ts:063-hunk-4"
    ]
  ],
  "components/slide-thumbnail-strip.tsx": [
    [
      "  buildPlaceholder?: RailBuildPlaceholder // RAIL-SLIDES-1-MIDBUILD\n  /** Piece 063 (NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED): per-thumbnail eligibility for Change Layout (untouched session manual blank only). */\n  canChangeLayout?: boolean\n}\n",
      "  buildPlaceholder?: RailBuildPlaceholder // RAIL-SLIDES-1-MIDBUILD\n}\n",
      "slide-thumbnail-strip.tsx:063-hunk-1"
    ],
    [
      "\n  const safeSlideMenuEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n  const isVertical = orientation === 'vertical'\n  const hasCrudActions = onDuplicateSlide || onDeleteSlide || onChangeLayout || onReorderSlides || (safeSlideMenuEnabled && Boolean(onRefineSlide))\n\n",
      "\n  const isVertical = orientation === 'vertical'\n  const hasCrudActions = onDuplicateSlide || onDeleteSlide || onChangeLayout || onReorderSlides\n\n",
      "slide-thumbnail-strip.tsx:063-hunk-2"
    ],
    [
      "      selectedCount: selectedSlides.length,\n      ...(safeSlideMenuEnabled ? { canChangeLayout: slide.canChangeLayout === true } : {}),\n      can: {\n",
      "      selectedCount: selectedSlides.length,\n      can: {\n",
      "slide-thumbnail-strip.tsx:063-hunk-3"
    ],
    [
      "        deleteMulti: Boolean(onDeleteSlides),\n        ...(safeSlideMenuEnabled ? { refine: canRefine } : {}),\n      },\n",
      "        deleteMulti: Boolean(onDeleteSlides),\n      },\n",
      "slide-thumbnail-strip.tsx:063-hunk-4"
    ],
    [
      "          </C.Sub>\n        )}\n        {menuModel.refine && (\n          <C.Item\n            onSelect={() => {\n              if (isRefineDisabled) return\n              onRefineSlide?.({\n                slide_id: slide.slideId ?? null,\n                slide_index: slideIndex,\n                title: baseTitle,\n              })\n            }}\n            disabled={menuModel.refine.disabled || isRefineDisabled}\n            data-thumbnail-action=\"refine\"\n          >\n            <Wand2 className=\"mr-2 h-4 w-4\" />\n            Refine slide\n          </C.Item>\n        )}\n",
      "          </C.Sub>\n        )}\n",
      "slide-thumbnail-strip.tsx:063-hunk-5"
    ]
  ],
  "lib/studio-add-slide-v2.ts": [
    [
      " */\n/** Piece 063 (NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED): forced styles hidden via the existing disabled-options list so Auto reads the request. */\nexport const SAFE_SLIDE_MENU_ADD_SLIDE_V2_DISABLED_OPTIONS = 'diagram,chart,infographic'\n\nexport function resolveAddSlideV2Options(\n",
      " */\nexport function resolveAddSlideV2Options(\n",
      "studio-add-slide-v2.ts:063-hunk-1"
    ],
    [
      "  rawEnabled?: string | undefined | null,\n  safeSlideMenuEnabled: boolean = false,\n): ReadonlySet<string> {\n  const effectiveDisabled = safeSlideMenuEnabled\n    ? [rawDisabled, SAFE_SLIDE_MENU_ADD_SLIDE_V2_DISABLED_OPTIONS].filter(Boolean).join(',')\n    : rawDisabled\n  const disabled = parseAddSlideV2OptionList(effectiveDisabled)\n  const enabled = parseAddSlideV2OptionList(rawEnabled)\n",
      "  rawEnabled?: string | undefined | null,\n): ReadonlySet<string> {\n  const disabled = parseAddSlideV2OptionList(rawDisabled)\n  const enabled = parseAddSlideV2OptionList(rawEnabled)\n",
      "studio-add-slide-v2.ts:063-hunk-2"
    ],
    [
      "  process.env.NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS,\n  process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true',\n)\n",
      "  process.env.NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED_OPTIONS,\n)\n",
      "studio-add-slide-v2.ts:063-hunk-3"
    ]
  ]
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
  assert.notEqual(first, -1, `stripSafeSlideMenu063: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripSafeSlideMenu063: expected hunk matched more than once (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripSafeSlideMenu063(rel, text) {
  if (typeof text !== 'string') return text
  const pairs = SAFE_SLIDE_MENU_063_PAIRS[rel]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${rel} :: ${label}`)
  }
  return out
}

export function stripSafeSlideMenu063Later(rel, text) {
  if (typeof text !== 'string') return text
  if (rel === REGISTRY) {
    return text.replace(/^.*import\('\.\/studio-063-safe-slide-menu-strip\.mjs'\).*\/\/ LATER-CHANGE:.*\n/gm, '')
  }
  const pairs = SAFE_SLIDE_MENU_063_PAIRS[rel]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripSafeSlideMenu063Later (${rel} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) {
    return stripSafeSlideMenu063(rel, text)
  }
  if (matched === 0) {
    for (const sig of SAFE_SLIDE_MENU_063_SIGS[rel] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripSafeSlideMenu063Later (${rel}): drifted (signature ${JSON.stringify(sig)} present but exact hunks missing)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripSafeSlideMenu063Later (${rel}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}

stripSafeSlideMenu063Later.stripFirst = true

/** Subtract ONLY the exact line-multiplicity delta of Piece 063 hunks from a raw -U0 git diff. */
export function stripSafeSlideMenu063Diff(rel, source, lines) {
  if (typeof source !== 'string' || !Object.hasOwn(SAFE_SLIDE_MENU_063_PAIRS, rel)) return lines
  const stripped = stripSafeSlideMenu063Later(rel, source)
  if (stripped === source) return lines
  const counts = new Map()
  for (const line of source.split('\n')) counts.set(line, (counts.get(line) ?? 0) + 1)
  for (const line of stripped.split('\n')) counts.set(line, (counts.get(line) ?? 0) - 1)
  const out = []
  for (const entry of lines) {
    if (!/^[+-](?![+-])/.test(entry)) { out.push(entry); continue }
    const line = entry.slice(1)
    const amount = counts.get(line) ?? 0
    const direction = entry[0] === '+' ? 1 : -1
    if (amount * direction <= 0) { out.push(entry); continue }
    counts.set(line, amount - direction)
  }
  return out
}
