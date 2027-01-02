// Piece 065 (E06-3 / E06-5 / E06-6 / E06-13, Stop from the deck and keep finished slides)
// test-only comparison helper: reverses ONLY the exact Piece 065 hunks back to base
// b6a0871bb17d4b0f109e5dacd4581f2b9a187ba9 in memory for historical base-commit / saved-baseline comparisons.
import assert from 'node:assert/strict'

export const STOP_EXPORT_065_BASE_COMMIT = "b6a0871bb17d4b0f109e5dacd4581f2b9a187ba9"
const REGISTRY = 'scripts/studio-later-changes.mjs'

export const STOP_EXPORT_065_FILES = [
  "app/builder/page.tsx",
  "components/build-narration/stage-ribbon.tsx",
  "components/build-narration/pause-stop-control.tsx",
  "components/builder/presentation-area.tsx",
  "components/presentation-download-controls.tsx",
  "components/presentation-viewer.tsx",
  "components/builder/studio-canvas.css"
]

export const STOP_EXPORT_065_SCOPE_FILES = new Set([
  ...STOP_EXPORT_065_FILES,
  'scripts/studio-065-stop-export-strip.mjs',
  'scripts/test-order-stop-export-065.mjs',
  'scripts/studio-join3-strip.mjs',
  'scripts/studio-060-version-check-strip.mjs',
  'scripts/test-studio-toolbar-cleanup.mjs',
  'scripts/test-order-safe-slide-menu-063-studio.mjs',
  'scripts/test-order-safe-refine-062-studio.mjs',
  'scripts/test-order-version-check-060.mjs',
  'scripts/test-order-notes-save-v2-055.mjs',
  'scripts/test-order-build-guard-054.mjs',
  'scripts/test-order-stop-capability-057.mjs',
  REGISTRY,
])

export const STOP_EXPORT_065_SIGS = {
  'app/builder/page.tsx': ['NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED', 'handleStageReviewInChat'],
  'components/build-narration/stage-ribbon.tsx': ['NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED', 'data-stage-ribbon-review'],
  'components/build-narration/pause-stop-control.tsx': ['NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED'],
  'components/builder/presentation-area.tsx': ['NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED', 'stageDownloadAllowed'],
  'components/presentation-download-controls.tsx': ['NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED', 'stageDownloadAllowed'],
  'components/presentation-viewer.tsx': ['NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED', 'resolveStageSlideCounter'],
  'components/builder/studio-canvas.css': ['data-studio-stage-actions="true"'],
}

export const STOP_EXPORT_065_PAIRS = {
  "app/builder/page.tsx": [
    [
      "\n  // Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED, default OFF): stage Stop/Continue + per-build error Dismiss & Review in chat.\n  const stageActionsEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'\n  const [dismissedErrorBuildKey, setDismissedErrorBuildKey] = useState<string | null>(null)\n  const currentStageErrorBuildKey = stageActionsEnabled && buildNarration.active && buildNarration.phase === 'error'\n    ? (buildNarration.buildId || `err:${buildNarration.startedAt ?? 0}`)\n    : null\n  const stageRibbonErrorDismissed = Boolean(currentStageErrorBuildKey && dismissedErrorBuildKey === currentStageErrorBuildKey)\n  const stageErrorSavedRequest = (() => {\n    if (!stageActionsEnabled) return ''\n    for (let i = session.userMessages.length - 1; i >= 0; i -= 1) {\n      const text = session.userMessages[i]?.text?.trim()\n      if (text) return text\n    }\n    return ''\n  })()\n  const handleStageDismissError = useCallback(() => {\n    if (currentStageErrorBuildKey) setDismissedErrorBuildKey(currentStageErrorBuildKey)\n  }, [currentStageErrorBuildKey])\n  const handleStageReviewInChat = useCallback(() => {\n    setShowChat(true)\n    selectWorkspacePane('chat')\n    if (stageErrorSavedRequest) {\n      setInputMessage(prev => (prev.trim() ? prev : stageErrorSavedRequest))\n    }\n  }, [selectWorkspacePane, stageErrorSavedRequest])\n\n  const handleCancelManualDeckBuild = useCallback(() => {\n",
      "\n  const handleCancelManualDeckBuild = useCallback(() => {\n",
      "page.tsx:065-hunk-1"
    ],
    [
      "            }\n            {...(stageActionsEnabled && effectiveBuildNarrationEnabled ? ({\n              buildNarrationApi: {\n                onPin: pinNarrationSlide,\n                control: {\n                  enabled: features.buildControlEnabled,\n                  canResume: studioStopCapabilityOn ? effectiveStopCanResume : (buildNarration.canResume === true && wsCanResume === true),\n                  onResume: chatCleanContinue,\n                  onStop: chatCleanStop,\n                },\n                errorDismissed: stageRibbonErrorDismissed,\n                onDismissError: handleStageDismissError,\n                onReviewInChat: handleStageReviewInChat,\n              },\n            } as {\n              buildNarrationApi?: {\n                onPin: typeof pinNarrationSlide\n                control: {\n                  enabled: boolean\n                  canResume: boolean\n                  onResume: () => void\n                  onStop: () => void\n                }\n                errorDismissed: boolean\n                onDismissError: () => void\n                onReviewInChat: () => void\n              }\n            }) : {})}\n            onApiReady={studioShell ? handleStudioPartialApiReady : setLayoutServiceApis}\n",
      "            }\n            onApiReady={studioShell ? handleStudioPartialApiReady : setLayoutServiceApis}\n",
      "page.tsx:065-hunk-2"
    ]
  ],
  "components/build-narration/stage-ribbon.tsx": [
    [
      "  control?: Omit<PauseStopControlProps, 'control' | 'slidesDone' | 'slideCount'>\n  /** Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): error actions (Dismiss for this build + Review in chat). */\n  onDismissError?: () => void\n  onReviewInChat?: () => void\n  className?: string\n",
      "  control?: Omit<PauseStopControlProps, 'control' | 'slidesDone' | 'slideCount'>\n  className?: string\n",
      "stage-ribbon.tsx:065-hunk-1"
    ],
    [
      " */\nexport function StageRibbon({ narration: n, control, onDismissError, onReviewInChat, className }: StageRibbonProps) {\n  const stageActionsEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'\n  // PAUSED-LABEL (NEXT_PUBLIC_STUDIO_PAUSED_LABEL, default off): while the control state is paused the headline reads the existing \"Paused\" label (lib/build-narration-heuristics.ts PHASE_LABELS.paused; the proof holds the two equal),\n",
      " */\nexport function StageRibbon({ narration: n, control, className }: StageRibbonProps) {\n  // PAUSED-LABEL (NEXT_PUBLIC_STUDIO_PAUSED_LABEL, default off): while the control state is paused the headline reads the existing \"Paused\" label (lib/build-narration-heuristics.ts PHASE_LABELS.paused; the proof holds the two equal),\n",
      "stage-ribbon.tsx:065-hunk-2"
    ],
    [
      "      </div>\n      {stageActionsEnabled && isError ? (\n        (onDismissError || onReviewInChat) ? (\n          <div className=\"flex flex-none items-center gap-1.5\" data-studio-stage-error-actions=\"true\">\n            {onReviewInChat ? (\n              <button\n                type=\"button\"\n                data-studio-stage-action=\"review-in-chat\"\n                onClick={onReviewInChat}\n                className=\"flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring\"\n              >\n                Review in chat\n              </button>\n            ) : null}\n            {onDismissError ? (\n              <button\n                type=\"button\"\n                data-studio-stage-action=\"dismiss\"\n                onClick={onDismissError}\n                className=\"flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring\"\n              >\n                Dismiss\n              </button>\n            ) : null}\n          </div>\n        ) : null\n      ) : control && !buildErrorState ? (\n        <PauseStopControl\n          {...control}\n          {...(stageActionsEnabled ? {\n            running: !isHalted && !isError && !isComplete && n.phase !== 'idle' && n.phase !== 'awaiting_user',\n            canResume: control.canResume !== undefined ? control.canResume : (n.canResume === true),\n          } : {})}\n          control={n.control}\n",
      "      </div>\n      {control && !buildErrorState ? (\n        <PauseStopControl\n          {...control}\n          control={n.control}\n",
      "stage-ribbon.tsx:065-hunk-3"
    ]
  ],
  "components/build-narration/pause-stop-control.tsx": [
    [
      "  onStop: () => void\n  /** Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): explicit canResume gate & running flag for stage actions. */\n  canResume?: boolean | null\n  running?: boolean\n}\n",
      "  onStop: () => void\n}\n",
      "pause-stop-control.tsx:065-hunk-1"
    ],
    [
      "  onStop,\n  canResume,\n  running,\n}: PauseStopControlProps) {\n  const [confirmStop, setConfirmStop] = useState(false)\n  const stageActionsEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'\n  if (!enabled) return null\n  if (!stageActionsEnabled && process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true') return null // CHAT-CLEAN: one stop concept; the composer's Send <-> Stop and the slim Continue bar replace these\n\n",
      "  onStop,\n}: PauseStopControlProps) {\n  const [confirmStop, setConfirmStop] = useState(false)\n  if (!enabled) return null\n  if (process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true') return null // CHAT-CLEAN: one stop concept; the composer's Send <-> Stop and the slim Continue bar replace these\n\n",
      "pause-stop-control.tsx:065-hunk-2"
    ],
    [
      "  const pending = isBuildControlRequestPending(control)\n\n  if (stageActionsEnabled) {\n    const showContinue = (paused || stopped || resuming) && canResume === true\n    const showStop = (running !== undefined ? running : (!paused && !stopped)) || stopping\n    if (!showContinue && !showStop) return null\n    return (\n      <div className=\"flex items-center gap-1.5\" data-testid=\"bn-controls\" data-studio-stage-actions=\"true\">\n        {showContinue && (\n          <button\n            type=\"button\"\n            data-studio-stage-action=\"continue\"\n            onClick={onResume}\n            disabled={pending}\n            className=\"flex items-center gap-1 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring\"\n          >\n            <Play className=\"h-3 w-3\" />\n            {resuming ? 'Continuing\u2026' : 'Continue'}\n          </button>\n        )}\n        {showStop && (\n          <button\n            type=\"button\"\n            data-studio-stage-action=\"stop\"\n            onClick={onStop}\n            disabled={pending}\n            className=\"flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-xs text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring\"\n          >\n            <Square className=\"h-3 w-3\" />\n            {stopping ? 'Stopping\u2026' : 'Stop'}\n          </button>\n        )}\n      </div>\n    )\n  }\n\n",
      "  const pending = isBuildControlRequestPending(control)\n\n",
      "pause-stop-control.tsx:065-hunk-3"
    ]
  ],
  "components/builder/presentation-area.tsx": [
    [
      "    control?: Omit<PauseStopControlProps, 'control' | 'slidesDone' | 'slideCount'>\n    errorDismissed?: boolean\n    onDismissError?: () => void\n    onReviewInChat?: () => void\n  } | null\n",
      "    control?: Omit<PauseStopControlProps, 'control' | 'slidesDone' | 'slideCount'>\n  } | null\n",
      "presentation-area.tsx:065-hunk-1"
    ],
    [
      "  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\n  const stageActionsEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'\n  const narrationActive = !!(buildNarration && buildNarration.active)\n  const narrationPhase = buildNarration?.phase ?? 'idle'\n  const stageRibbonVisible = narrationActive && Boolean(buildNarration) && !(stageActionsEnabled && buildNarrationApi?.errorDismissed === true && narrationPhase === 'error')\n  const stageFillingPlanTotal = stageActionsEnabled && narrationActive\n    && (narrationPhase === 'building' || narrationPhase === 'qa' || narrationPhase === 'finalizing')\n    && (buildNarration?.slideCount ?? 0) > 0\n    && Boolean(presentationId && buildNarration?.buildPresentationId && buildNarration.buildPresentationId === presentationId)\n    ? buildNarration!.slideCount\n    : null\n  // RAIL-SLIDES-1-MIDBUILD (NEXT_PUBLIC_STUDIO_RAIL_BUILD_COUNT, default off): while the viewer shows this build's filling deck the rail keeps the plan's slide count (the frame only holds the slides persisted when it loaded). Null otherwise; then nothing extra reaches the viewer.\n",
      "  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'\n  const narrationActive = !!(buildNarration && buildNarration.active)\n  const narrationPhase = buildNarration?.phase ?? 'idle'\n  // RAIL-SLIDES-1-MIDBUILD (NEXT_PUBLIC_STUDIO_RAIL_BUILD_COUNT, default off): while the viewer shows this build's filling deck the rail keeps the plan's slide count (the frame only holds the slides persisted when it loaded). Null otherwise; then nothing extra reaches the viewer.\n",
      "presentation-area.tsx:065-hunk-2"
    ],
    [
      "  const exportsAllowed = !studioPartialArtifact && exportControlsAllowed(narrationActive, narrationPhase)\n  // Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): unified build state for Download & Publish.\n  // Keep delivery controls mounted; enable Download ONLY for a settled final or a confirmed terminal partial\n  // with matching persisted deck and >= 1 finished slide. Explain \"Waiting for finished slides\" elsewhere. Keep partial Publish OFF.\n  const stageMatchingPersistedDeck = Boolean(\n    presentationUrl\n    && presentationId\n    && !isBlankPresentation\n    && buildNarration?.buildPresentationId\n    && buildNarration.buildPresentationId === presentationId,\n  )\n  const stageSettledFinal = Boolean(\n    !studioPartialArtifact\n    && !isGeneratingFinal\n    && presentationUrl\n    && (\n      (finalPresentationUrl && presentationUrl === finalPresentationUrl)\n      || (hasFinalDeck && currentStage >= 5 && activeVersion === 'final')\n    )\n    && (!narrationActive || narrationPhase === 'complete' || narrationPhase === 'idle')\n    && (typeof slideCount !== 'number' || slideCount >= 1),\n  )\n  const stageTerminalPartialFinishedCount = stageActionsEnabled && narrationActive\n    && (narrationPhase === 'stopped' || narrationPhase === 'error')\n    && buildNarration?.control !== 'stop_requested'\n    && stageMatchingPersistedDeck\n    && (activeVersion !== 'strawman' || Boolean(buildNarration?.buildPresentationId && buildNarration.buildPresentationId === presentationId))\n    ? (() => {\n        const done = Math.max(0, buildNarration?.slidesDone ?? 0)\n        const persisted = typeof slideCount === 'number' ? Math.max(0, slideCount) : done\n        return done >= 1 && persisted >= 1 ? Math.min(done, persisted) : 0\n      })()\n    : 0\n  const stageConfirmedTerminalPartial = stageTerminalPartialFinishedCount >= 1\n  const stageDownloadAllowed = stageSettledFinal || stageConfirmedTerminalPartial\n  const stageDownloadBlockedReason = stageDownloadAllowed ? null : 'Waiting for finished slides'\n  const stageDownloadSlideCount = stageConfirmedTerminalPartial\n    ? stageTerminalPartialFinishedCount\n    : (typeof slideCount === 'number' && slideCount > 0 ? slideCount : null)\n  const stagePublishHasFinalDeck = stageSettledFinal && hasFinalDeck\n  // Toolbar hidden only while nothing real is on stage yet.\n",
      "  const exportsAllowed = !studioPartialArtifact && exportControlsAllowed(narrationActive, narrationPhase)\n  // Toolbar hidden only while nothing real is on stage yet.\n",
      "presentation-area.tsx:065-hunk-3"
    ],
    [
      "          ribbon:\n            studioPartialStagePending || stageRibbonVisible ? (\n              <>\n                {stageRibbonVisible && buildNarration ? (\n                  <StageRibbon\n                    narration={buildNarration}\n                    control={buildNarrationApi?.control}\n                    {...(stageActionsEnabled ? {\n                      onDismissError: buildNarrationApi?.onDismissError,\n                      onReviewInChat: buildNarrationApi?.onReviewInChat,\n                    } : {})}\n                  />\n                ) : null}\n                {studioPartialStagePending ? <div role=\"status\" className=\"px-4 py-2 text-sm bg-background text-muted-foreground border-b\">\n",
      "          ribbon:\n            studioPartialStagePending || (narrationActive && buildNarration) ? (\n              <>\n                {narrationActive && buildNarration ? <StageRibbon narration={buildNarration} control={buildNarrationApi?.control} /> : null}\n                {studioPartialStagePending ? <div role=\"status\" className=\"px-4 py-2 text-sm bg-background text-muted-foreground border-b\">\n",
      "presentation-area.tsx:065-hunk-4"
    ],
    [
      "            {...(railBuildPlan ? { railBuildPlan } : {})} // RAIL-SLIDES-1-MIDBUILD\n            {...(stageActionsEnabled ? { stageFillingPlanTotal } : {})}\n            slideStructure={slideStructure}\n",
      "            {...(railBuildPlan ? { railBuildPlan } : {})} // RAIL-SLIDES-1-MIDBUILD\n            slideStructure={slideStructure}\n",
      "presentation-area.tsx:065-hunk-5"
    ],
    [
      "            downloadControls={\n              !stageActionsEnabled && !exportsAllowed ? undefined : (\n                <>\n",
      "            downloadControls={\n              !exportsAllowed ? undefined : (\n                <>\n",
      "presentation-area.tsx:065-hunk-6"
    ],
    [
      "                    presentationId={presentationId}\n                    slideCount={stageActionsEnabled ? stageDownloadSlideCount : slideCount}\n                    stage={currentStage}\n                    hasFinalDeck={stageActionsEnabled ? stageSettledFinal : hasFinalDeck}\n                    {...(stageActionsEnabled ? {\n                      stageDownloadAllowed,\n                      stageDownloadBlockedReason,\n                      stageFinishedSlidesCount: stageDownloadSlideCount,\n                    } : {})}\n                  />\n",
      "                    presentationId={presentationId}\n                    slideCount={slideCount}\n                    stage={currentStage}\n                    hasFinalDeck={hasFinalDeck}\n                  />\n",
      "presentation-area.tsx:065-hunk-7"
    ],
    [
      "                    slideCount={slideCount}\n                    hasFinalDeck={stageActionsEnabled ? stagePublishHasFinalDeck : hasFinalDeck}\n                    deckPreview={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' ? {\n",
      "                    slideCount={slideCount}\n                    hasFinalDeck={hasFinalDeck}\n                    deckPreview={process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true' ? {\n",
      "presentation-area.tsx:065-hunk-8"
    ],
    [
      "            {toolbarPortalTarget && createPortal(<div data-studio-v4-delivery=\"true\"><div className=\"flex flex-shrink-0 items-center gap-1\">\n              <PresentationDownloadControls presentationUrl={null} presentationId={null} slideCount={null} stage={0} {...(stageActionsEnabled ? { stageDownloadAllowed: false, stageDownloadBlockedReason: 'Waiting for finished slides' } : {})} />\n              <PublishControls sessionId={null} deckTitle={deckTitle ?? null} slideCount={null} hasFinalDeck={false} />\n",
      "            {toolbarPortalTarget && createPortal(<div data-studio-v4-delivery=\"true\"><div className=\"flex flex-shrink-0 items-center gap-1\">\n              <PresentationDownloadControls presentationUrl={null} presentationId={null} slideCount={null} stage={0} />\n              <PublishControls sessionId={null} deckTitle={deckTitle ?? null} slideCount={null} hasFinalDeck={false} />\n",
      "presentation-area.tsx:065-hunk-9"
    ],
    [
      "            <div className=\"flex w-full min-h-0 flex-col items-center gap-3\">\n              {stageRibbonVisible && buildNarration && (\n                <StageRibbon\n                  narration={buildNarration}\n                  control={buildNarrationApi?.control}\n                  {...(stageActionsEnabled ? {\n                    onDismissError: buildNarrationApi?.onDismissError,\n                    onReviewInChat: buildNarrationApi?.onReviewInChat,\n                  } : {})}\n                />\n              )}\n              {stageActionsEnabled && waitingForDirector ? (\n                <StudioWaitingState scope=\"canvas\" narration={waitingNarration} activity={waitingActivity} />\n              ) : (\n                <>\n                  <StudioWelcomeStage studioIntroReplay={studioIntroReplay} {...studioPosterPlanning} />\n                  {waitingForDirector && <StudioWaitingState scope=\"canvas\" narration={waitingNarration} activity={waitingActivity} />}\n                </>\n              )}\n              {onDismissBlankPlaceholder && <button type=\"button\" onClick={onDismissBlankPlaceholder}\n",
      "            <div className=\"flex w-full min-h-0 flex-col items-center gap-3\">\n              {narrationActive && buildNarration && <StageRibbon narration={buildNarration} control={buildNarrationApi?.control} />}\n              <StudioWelcomeStage studioIntroReplay={studioIntroReplay} {...studioPosterPlanning} />\n              {waitingForDirector && <StudioWaitingState scope=\"canvas\" narration={waitingNarration} activity={waitingActivity} />}\n              {onDismissBlankPlaceholder && <button type=\"button\" onClick={onDismissBlankPlaceholder}\n",
      "presentation-area.tsx:065-hunk-10"
    ],
    [
      "                : waitingForDirector ? <div className=\"flex w-full min-h-0 flex-col gap-4\">\n                  {stageRibbonVisible && buildNarration && (\n                    <StageRibbon\n                      narration={buildNarration}\n                      control={buildNarrationApi?.control}\n                      {...(stageActionsEnabled ? {\n                        onDismissError: buildNarrationApi?.onDismissError,\n                        onReviewInChat: buildNarrationApi?.onReviewInChat,\n                      } : {})}\n                    />\n                  )}\n                  <StudioWaitingState scope=\"canvas\" narration={waitingNarration} activity={waitingActivity} />\n",
      "                : waitingForDirector ? <div className=\"flex w-full min-h-0 flex-col gap-4\">\n                  {narrationActive && buildNarration && <StageRibbon narration={buildNarration} control={buildNarrationApi?.control} />}\n                  <StudioWaitingState scope=\"canvas\" narration={waitingNarration} activity={waitingActivity} />\n",
      "presentation-area.tsx:065-hunk-11"
    ]
  ],
  "components/presentation-download-controls.tsx": [
    [
      "  hasFinalDeck?: boolean;\n  /** Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): unified download availability, reason & finished slide count. */\n  stageDownloadAllowed?: boolean;\n  stageDownloadBlockedReason?: string | null;\n  stageFinishedSlidesCount?: number | null;\n  className?: string;\n",
      "  hasFinalDeck?: boolean;\n  className?: string;\n",
      "presentation-download-controls.tsx:065-hunk-1"
    ],
    [
      "  hasFinalDeck = false,\n  stageDownloadAllowed,\n  stageDownloadBlockedReason,\n  stageFinishedSlidesCount,\n  className = ''\n",
      "  hasFinalDeck = false,\n  className = ''\n",
      "presentation-download-controls.tsx:065-hunk-2"
    ],
    [
      "  // says why. Off, exportBlockedReason is null and this is the base's rule.\n  const stageActionsEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true';\n  const exportAfterBuild = STUDIO_DELIVERY && process.env.NEXT_PUBLIC_STUDIO_EXPORT_AFTER_BUILD === 'true';\n  const exportBlockedReason = stageActionsEnabled && stageDownloadAllowed !== undefined\n    ? (stageDownloadAllowed ? null : (stageDownloadBlockedReason ?? 'Waiting for finished slides'))\n    : studioExportBlockedReason({ enabled: exportAfterBuild, stage, hasFinalDeck });\n  const effectiveDisplaySlideCount = stageActionsEnabled && typeof stageFinishedSlidesCount === 'number' && stageFinishedSlidesCount > 0\n    ? stageFinishedSlidesCount\n    : slideCount;\n  const isDownloadEnabled = stageActionsEnabled && stageDownloadAllowed !== undefined\n    ? presentationUrl !== null && stageDownloadAllowed && exportBlockedReason === null\n    : presentationUrl !== null && stage >= 4 && exportBlockedReason === null;\n\n",
      "  // says why. Off, exportBlockedReason is null and this is the base's rule.\n  const exportAfterBuild = STUDIO_DELIVERY && process.env.NEXT_PUBLIC_STUDIO_EXPORT_AFTER_BUILD === 'true';\n  const exportBlockedReason = studioExportBlockedReason({ enabled: exportAfterBuild, stage, hasFinalDeck });\n  const isDownloadEnabled = presentationUrl !== null && stage >= 4 && exportBlockedReason === null;\n\n",
      "presentation-download-controls.tsx:065-hunk-3"
    ],
    [
      "      // Use slideCount if available, otherwise default to 1 (backend will auto-detect)\n      const effectiveSlideCount = effectiveDisplaySlideCount && effectiveDisplaySlideCount > 0 ? effectiveDisplaySlideCount : 1;\n      const result = await downloadPPTX(presentationUrl, effectiveSlideCount, quality);\n",
      "      // Use slideCount if available, otherwise default to 1 (backend will auto-detect)\n      const effectiveSlideCount = slideCount && slideCount > 0 ? slideCount : 1;\n      const result = await downloadPPTX(presentationUrl, effectiveSlideCount, quality);\n",
      "presentation-download-controls.tsx:065-hunk-4"
    ],
    [
      "                <span>Delivery</span><strong>Download your presentation</strong>\n                <small>Deck stage: {getStageLabel()} \u00b7 {quality} quality{effectiveDisplaySlideCount && effectiveDisplaySlideCount > 0 ? ` \u00b7 ${effectiveDisplaySlideCount} slides` : ''}</small>\n              </DropdownMenuLabel>\n",
      "                <span>Delivery</span><strong>Download your presentation</strong>\n                <small>Deck stage: {getStageLabel()} \u00b7 {quality} quality{slideCount && slideCount > 0 ? ` \u00b7 ${slideCount} slides` : ''}</small>\n              </DropdownMenuLabel>\n",
      "presentation-download-controls.tsx:065-hunk-5"
    ],
    [
      "  // With the flag on the box is always there (inert while Export is allowed), so the menu never remounts when the deck gets built.\n  return (exportAfterBuild || (stageActionsEnabled && stageDownloadAllowed !== undefined)) ? <StudioDisabledReason reason={exportBlockedReason} label={STUDIO_EXPORT_LABEL ? 'Export' : 'Download'}>{controls}</StudioDisabledReason> : controls;\n}\n",
      "  // With the flag on the box is always there (inert while Export is allowed), so the menu never remounts when the deck gets built.\n  return exportAfterBuild ? <StudioDisabledReason reason={exportBlockedReason} label=\"Export\">{controls}</StudioDisabledReason> : controls;\n}\n",
      "presentation-download-controls.tsx:065-hunk-6"
    ]
  ],
  "components/presentation-viewer.tsx": [
    [
      "  railBuildPlan?: RailBuildPlan | null // RAIL-SLIDES-1-MIDBUILD\n  /** Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): matching plan total while filling; null after settle/stop. */\n  stageFillingPlanTotal?: number | null\n  slideStructure?: any // SlideUpdate payload from WebSocket\n",
      "  railBuildPlan?: RailBuildPlan | null // RAIL-SLIDES-1-MIDBUILD\n  slideStructure?: any // SlideUpdate payload from WebSocket\n",
      "presentation-viewer.tsx:065-hunk-1"
    ],
    [
      "\nfunction resolveStageSlideCounter(input: {\n  currentSlide: number\n  stageFillingPlanTotal: number | null | undefined\n  visualTotalSlides: number\n  totalSlides: number\n  slideCount: number | null\n  studioPartialArtifact: boolean\n}): { position: number; total: number | string } {\n  const rawPos = Number.isFinite(input.currentSlide) && input.currentSlide >= 1 ? Math.floor(input.currentSlide) : 1\n  if (typeof input.stageFillingPlanTotal === 'number' && Number.isFinite(input.stageFillingPlanTotal) && input.stageFillingPlanTotal > 0) {\n    const planTotal = Math.floor(input.stageFillingPlanTotal)\n    return { position: Math.min(rawPos, planTotal), total: planTotal }\n  }\n  const persisted = input.totalSlides > 0\n    ? Math.floor(input.totalSlides)\n    : (typeof input.slideCount === 'number' && Number.isFinite(input.slideCount) && input.slideCount > 0\n      ? Math.floor(input.slideCount)\n      : (input.visualTotalSlides > 0 ? Math.floor(input.visualTotalSlides) : 0))\n  if (persisted > 0) {\n    return { position: Math.min(rawPos, persisted), total: persisted }\n  }\n  return { position: rawPos, total: input.studioPartialArtifact ? '\u2014' : 1 }\n}\n\nexport interface StudioPartialNativeReadback {\n",
      "\nexport interface StudioPartialNativeReadback {\n",
      "presentation-viewer.tsx:065-hunk-2"
    ],
    [
      "  railBuildPlan = null, // RAIL-SLIDES-1-MIDBUILD\n  stageFillingPlanTotal = null,\n  sessionId,\n",
      "  railBuildPlan = null, // RAIL-SLIDES-1-MIDBUILD\n  sessionId,\n",
      "presentation-viewer.tsx:065-hunk-3"
    ],
    [
      "        const safeSlideMenuToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n        const stageActionsToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'\n        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.\n",
      "        const safeSlideMenuToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'\n        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.\n",
      "presentation-viewer.tsx:065-hunk-4"
    ],
    [
      "              {/* Download Controls */}\n              {stageActionsToolbarEnabled || viewerIsReady ? downloadControls : null}\n            </div>\n",
      "              {/* Download Controls */}\n              {viewerIsReady ? downloadControls : null}\n            </div>\n",
      "presentation-viewer.tsx:065-hunk-5"
    ],
    [
      "            {studioShell && !isFullscreen && studioPresentPortalTarget && createPortal(\n              (() => {\n                const counter = stageActionsToolbarEnabled\n                  ? resolveStageSlideCounter({\n                      currentSlide,\n                      stageFillingPlanTotal,\n                      visualTotalSlides,\n                      totalSlides,\n                      slideCount,\n                      studioPartialArtifact: Boolean(studioPartialArtifact),\n                    })\n                  : null\n                return (\n                  <div data-studio-slide-controls=\"true\" role=\"group\" aria-label=\"Presentation controls\" className={cn(isGenerating && \"pointer-events-none opacity-50\")} {...(presentInStrip ? { 'data-studio-position-only': 'true' } : {})} {...(stageActionsToolbarEnabled ? { 'data-studio-stage-actions': 'true' } : {})}>\n                  <span>Slide {counter ? counter.position : currentSlide} / {counter ? counter.total : (STUDIO_SLIDE_COUNT_SYNC_ENABLED\n                    ? syncedFooterTotal({ visualTotalSlides, totalSlides, slideCount, partialArtifact: Boolean(studioPartialArtifact) })\n                    : visualTotalSlides || totalSlides || slideCount || (studioPartialArtifact ? '\u2014' : 1))}</span>\n                    {!presentInStrip && presentControl}\n                  </div>\n                )\n              })(),\n              studioPresentPortalTarget\n",
      "            {studioShell && !isFullscreen && studioPresentPortalTarget && createPortal(\n              <div data-studio-slide-controls=\"true\" role=\"group\" aria-label=\"Presentation controls\" className={cn(isGenerating && \"pointer-events-none opacity-50\")} {...(presentInStrip ? { 'data-studio-position-only': 'true' } : {})}>\n              <span>Slide {currentSlide} / {STUDIO_SLIDE_COUNT_SYNC_ENABLED\n                ? syncedFooterTotal({ visualTotalSlides, totalSlides, slideCount, partialArtifact: Boolean(studioPartialArtifact) })\n                : visualTotalSlides || totalSlides || slideCount || (studioPartialArtifact ? '\u2014' : 1)}</span>\n                {!presentInStrip && presentControl}\n              </div>,\n              studioPresentPortalTarget\n",
      "presentation-viewer.tsx:065-hunk-6"
    ]
  ],
  "components/builder/studio-canvas.css": [
    [
      "}\n/* Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): keep a compact slide counter visible below 560px. */\n@container studio-canvas (max-width: 560px) {\n  [data-studio-v4-shell=\"true\"] [data-studio-slide-controls=\"true\"][data-studio-stage-actions=\"true\"],\n  [data-studio-v4-shell=\"true\"] [data-studio-slide-controls=\"true\"][data-studio-position-only=\"true\"][data-studio-stage-actions=\"true\"] {\n    position: static; width: max-content; height: auto; padding: 2px 8px; margin: 0 auto; overflow: visible; clip: auto; gap: 6px;\n  }\n  [data-studio-v4-shell=\"true\"] [data-studio-slide-controls=\"true\"][data-studio-stage-actions=\"true\"] > span {\n    position: static; width: auto; height: auto; padding: 0; margin: 0; overflow: visible; clip: auto; font-size: 10px; white-space: nowrap;\n  }\n}\n",
      "}\n",
      "studio-canvas.css:065-hunk-1"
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
  assert.notEqual(first, -1, `stripStopExport065: expected hunk not found (${label})`)
  const second = text.indexOf(target, first + 1)
  assert.equal(second, -1, `stripStopExport065: expected hunk matched multiple times (${label})`)
  return text.slice(0, first) + replacement + text.slice(first + target.length)
}

export function stripStopExport065(relPath, text) {
  if (typeof text !== 'string') return text
  const pairs = STOP_EXPORT_065_PAIRS[relPath]
  if (!pairs) return text
  let out = text
  for (const [after, before, label] of pairs) {
    out = replaceExactOnce(out, after, before, `${relPath} :: ${label}`)
  }
  return out
}

export function stripStopExport065Later(relPath, text) {
  if (typeof text !== 'string') return text
  if (relPath === REGISTRY) {
    return text.replace(
      /^.*import\('\.\/studio-065-stop-export-strip\.mjs'\).*\/\/ LATER-CHANGE: BUILD-LEAD, Piece 065\b.*\n/gm,
      '',
    )
  }
  const pairs = STOP_EXPORT_065_PAIRS[relPath]
  if (!pairs) return text
  let matched = 0
  for (const [after, , label] of pairs) {
    const n = countOccurrences(text, after)
    assert.ok(n <= 1, `stripStopExport065Later (${relPath} :: ${label}): expected <=1 match, found ${n}`)
    if (n === 1) matched += 1
  }
  if (matched === pairs.length) return stripStopExport065(relPath, text)
  if (matched === 0) {
    for (const sig of STOP_EXPORT_065_SIGS[relPath] ?? []) {
      assert.equal(
        text.includes(sig),
        false,
        `stripStopExport065Later (${relPath}): drifted (signature ${JSON.stringify(sig)} present without exact hunks)`,
      )
    }
    return text
  }
  assert.equal(
    matched,
    pairs.length,
    `stripStopExport065Later (${relPath}): partial match (${matched}/${pairs.length} hunks) — refusing to skip`,
  )
  return text
}

stripStopExport065Later.stripFirst = true
