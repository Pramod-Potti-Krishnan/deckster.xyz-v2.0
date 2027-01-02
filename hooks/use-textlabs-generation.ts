"use client"

import { useCallback, useEffect, useRef } from "react"
import { normalizeMetricsCardRefineGenerationConfig, type GeneratedMetricsCardTarget } from '@/lib/metrics-card-refine-draft'
import { TextLabsFormData, TextLabsComponentType, TextLabsPositionConfig } from '@/types/textlabs'
import {
  TextLabsRequestError,
  type TextLabsRetryStrategy,
  sendMessage as sendTextLabsMessage,
  buildApiPayload,
  buildInsertionParams,
  buildSemanticUpsertParams,
  detachMetricsOverrideBindings,
  generateInfographic,
  getDefaultSize,
} from '@/lib/textlabs-client'
import type { RefineContext } from '@/hooks/use-element-refinement'
import type { StudioElementGenerationLease } from '@/components/presentation-viewer'
import type { BlankElementInfo } from '@/hooks/use-blank-elements'
import {
  ElementGenerationPreflightError,
  parseElementGenerationMetadata,
  readElementGenerationSnapshot,
  remapElementGridPositions,
} from '@/lib/element-geometry'
import { normalizeSemanticComponentType } from '@/lib/element-semantic-type'
import { mergeLiveDiagramRendererConfig } from '@/lib/diagram-renderer-state'
import { componentSupportsThemeVariants, parseElementThemeAssignments } from '@/lib/element-theme-variants'
import { resolveElementThemeMetadata } from '@/lib/textlabs-theme-metadata'
import { buildElementGenerationContext, parseSlideGenerationContext } from '@/lib/element-generation-context'
import type { ElementResearchCapabilities, ElementResearchMode } from '@/types/textlabs'
import {
  buildElementResearchPolicy,
  hasSelectedElementResearchSource,
  isNonResearchVisualElement,
} from '@/lib/element-research-policy'
import {
  hasSameThemeSyncIdentity,
  isSameThemeGenerationAuthority,
  type ThemeGenerationAuthority,
  type ThemeReadinessResult,
  type ThemeSyncState,
  type ElementThemePreflightRetry,
} from '@/lib/theme-sync'
import { restoreBlankElementAfterFailure } from '@/lib/blank-element-recovery'
import { TEXTBOX_REQUEST_FIDELITY_ENABLED, textBoxResponseNotices } from '@/lib/textbox-request-fidelity'
import {
  CAPTION_ROW_PADDING,
  INFOGRAPHIC_CAPTION_ROW_ENABLED,
  captionRowElementForInsertion,
  captionRowRefineState,
  captionRowSkipNotice,
  carryCaptionLink,
  readCaptionRow,
  withCaptionLink,
  type CaptionRowRefineState,
} from '@/lib/infographic-caption-row'
import { parseThemeVariantSource, responseStyleOwner } from '@/lib/element-provenance'
import { resolveMetricsLayout } from '@/lib/metrics-layout'
import {
  chartRefinementDataSnapshot,
  mergeChartPanelGenerationConfig,
  researchedChartRecoveryMessage,
  synchronizeChartPanelGenerationConfig,
} from '@/lib/chart-data-contract'
import {
  assertLayoutCommandSucceeded,
  LayoutMutationAmbiguousError,
  createLayoutMutationId,
  layoutCommandSucceeded,
  layoutMutationStateIsAmbiguous,
  sendLayoutMutationWithReconciliation,
} from '@/lib/layout-command-result'
import {
  ELEMENT_GENERATION_TIMEOUT_MESSAGE,
  ELEMENT_STILL_WAITING_DELAY_MS,
  ELEMENT_STILL_WAITING_DESCRIPTION,
  ELEMENT_STILL_WAITING_MESSAGE,
  isDiagramGenerationType,
  isElementWait90Enabled,
  resolveElementGenerationTimeoutMs,
} from '@/lib/element-generation-timeout'
import {
  CUSTOM_DIAGRAM_PROMPT_MAX_LENGTH,
  elementPromptLengthState,
} from '@/lib/element-prompt-limit'
import { resolveRefineGenerationConfig } from '@/lib/refine-generation-config'
import { normalizePersistedDiagramSubtype } from '@/lib/diagram-catalog'
import { imageEditPreflightError } from '@/lib/image-refinement'
import { shapeTypedFailureGuidance } from '@/lib/shape-generation-failure'
import {
  diagramBackendDeadlineBudgetMs,
  diagramRetryCandidateForPreDispatch,
  diagramGenerationRequestFingerprint,
  diagramRetryStrategyForFailure,
  executeDiagramRequestWithFreshAttemptHandoff,
  isAmbiguousDiagramRequestFailure,
  remainingDiagramBackendDeadlineMs,
  resolveDiagramGenerationAttemptId,
  type DiagramFreshAttemptHandoffRegistry,
  type DiagramRetryCandidate,
  type ElementGenerationSubmitIntent,
} from '@/lib/element-generation-retry'
import type { TextLabsResponse } from '@/types/textlabs'
import {
  STUDIO_ELEMENT_PLACEHOLDER_FIX_ENABLED,
  createPlaceholderDeferral,
  isBlankPlaceholderInsert,
  type PlaceholderDeferral,
} from '@/lib/element-placeholder-defer'
import {
  STUDIO_ELEMENT_FREE_SPOT_ENABLED,
  pickElementFreeSpot,
  type FreeSpot,
} from '@/lib/element-free-spot'
// IMAGE-PENDING-WRITE begin
import { STUDIO_IMAGE_PENDING_WRITE_ENABLED, imageJobWritesPending, type ImageJobEnd, type ImagePendingJob } from '@/lib/studio-image-pending-write'
import { startImagePendingJob } from '@/lib/studio-image-pending-runtime'
// IMAGE-PENDING-WRITE end
import { CHAT_ADD_TARGETED_SAVE_ENABLED, openChatAddScope, type ChatAddScope } from '@/lib/chat-add-targeted' // CHAT-ADD-TARGETED
import { CHAT_STALE_VIEWER_GUARD_ENABLED, confirmChatDeckUnchanged, requireChatAddSaved, type AddSaveWatch } from '@/lib/chat-stale-viewer-guard' // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED
import { watchViewerSave } from '@/lib/chat-element-edit-save' // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED
import { CHAT_ADD_STACKING_ENABLED, chatAddStackedZIndex } from '@/lib/chat-add-stacking' // CHAT-ADD-STACKING
import {
  isManualGeometryEnabled,
  overlayManualGeometryOnLive,
  planCaptionedInfographicGeometry,
  readCaptionSummaryBoxes,
  snapManualGrid,
  validateManualGeometryBox,
  validateManualGeometryEditedFields,
  withUpdatedCaptionSummary,
  type ManualGeometryBox,
  type UiManualGeometryState,
} from '@/lib/manual-geometry'

export type TextLabsGenerationResult =
  | { status: 'inserted'; presentationId: string | null; slideIndex: number; elementIds: string[] }
  | { status: 'failed'; presentationId: string | null; slideIndex: number | null; error: string }

const THEME_CHANGED_DURING_GENERATION =
  'The deck theme changed while this element was being generated. Wait for Applied, then generate again.'
const PRESENTATION_CHANGED_DURING_GENERATION =
  'The active presentation changed while this element was being generated. Reload the original presentation before retrying.'
const snapGridLine = (value: number) => Number((Math.round(value * 5) / 5).toFixed(1))
const NEUTRAL_THEME_FALLBACK = {
  primary: '#4F46E5',
  secondary: '#64748B',
  surface: '#F8FAFC',
  border: '#CBD5E1',
  accents: ['#4F46E5', '#0284C7', '#059669', '#D97706', '#DC2626'] as string[],
  text: '#0F172A',
  background: '#FFFFFF',
}

interface UseTextLabsGenerationParams {
  generationPanel: {
    blankElementId: string | null
    isOpen: boolean
    elementType: TextLabsComponentType | null
    isGenerating: boolean
    error: string | null
    mode: 'generate' | 'edit' | 'refine'
    refineContext: RefineContext | null
    researchMode: ElementResearchMode
    researchWeb: boolean
    researchUploadedDocs: boolean
    researchKnowledgeGraph: boolean
    setIsGenerating: (v: boolean) => void
    setError: (v: string | null) => void
    setRetryStrategy: (v: TextLabsRetryStrategy | null) => void
    closePanel: () => void
    openPanelForElement: (type: TextLabsComponentType, elementId: string) => void
    resumePanelForElement: (type: TextLabsComponentType, elementId: string) => void
    openPanelForRefine: (type: TextLabsComponentType, context: RefineContext) => void
    rememberDraftForElement: (elementId: string, formData?: TextLabsFormData | null, target?: GeneratedMetricsCardTarget) => void
    completeBlankReplacement: (
      type: TextLabsComponentType,
      replacedPlaceholderId: string,
      refineContext: RefineContext,
    ) => void
    changeElementType: (type: TextLabsComponentType) => void
    getIntentRevision?: () => number
    getPanelOwnershipRevision?: () => number
    panelOwnershipRevision?: number
    claimInsertionIntent?: () => number
    getSnapshot: () => {
      isOpen: boolean
      blankElementId: string | null
      editElementId: string | null
      mode: 'generate' | 'edit' | 'refine'
    }
  }
  blankElements: {
    getElement: (id: string) => BlankElementInfo | undefined
    updatePosition: (elementId: string, startCol: number, startRow: number, width: number, height: number) => void
    setStatus: (id: string, status: 'blank' | 'generating') => void
    updateGenerationMetadata: (
      id: string,
      metadata: Pick<BlankElementInfo, 'themeVariantId' | 'themeBindings'>,
    ) => void
    removeElement: (id: string) => void
    addElement: (info: BlankElementInfo) => void
    trackElement: (id: string | null) => void
  }
  textLabsSession: {
    ensureSession: (signal?: AbortSignal) => Promise<string>
  }
  layoutServiceApis: {
    sendElementCommand: (action: string, params: Record<string, any>) => Promise<any>
    captureStudioElementGeneration?: () => StudioElementGenerationLease | null
    sendTextBoxCommand?: (action: string, params: Record<string, any>) => Promise<any> // CHAT-ADD-TARGETED: Layout's begin / commit / cancel (the page's layoutServiceApis has it)
  } | null
  presentationId?: string | null
  currentSlideIndex: number
  getCurrentSlideIndex?: () => number
  deckContext?: Record<string, unknown> | null
  researchSessionId?: string | null
  researchStoreName?: string | null
  researchUserId?: string | null
  researchCapabilities: ElementResearchCapabilities
  getThemeSyncSnapshot: () => ThemeSyncState
  ensureThemeReady: (presentationId: string, retry?: ElementThemePreflightRetry) => Promise<ThemeReadinessResult>
  toast: (opts: { title: string; description: string }) => void
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b)
}

function applyPositionToFormData(
  formData: TextLabsFormData,
  positionConfig: NonNullable<TextLabsFormData['positionConfig']>,
  includeTopLevelPosition = true,
  options?: {
    preserveSelectedAspectRatio?: boolean
    syncManualGeometry?: boolean
  },
) {
  if (includeTopLevelPosition) formData.positionConfig = positionConfig
  const fd = formData as any
  const rowSpan = options?.syncManualGeometry
    ? `${snapGridLine(positionConfig.start_row)}/${snapGridLine(positionConfig.start_row + positionConfig.position_height)}`
    : `${positionConfig.start_row}/${positionConfig.start_row + positionConfig.position_height}`
  const columnSpan = options?.syncManualGeometry
    ? `${snapGridLine(positionConfig.start_col)}/${snapGridLine(positionConfig.start_col + positionConfig.position_width)}`
    : `${positionConfig.start_col}/${positionConfig.start_col + positionConfig.position_width}`
  if (fd.imageConfig) {
    fd.imageConfig.start_col = positionConfig.start_col
    fd.imageConfig.start_row = positionConfig.start_row
    fd.imageConfig.width = positionConfig.position_width
    fd.imageConfig.height = positionConfig.position_height
    fd.imageConfig.position_width = positionConfig.position_width
    fd.imageConfig.position_height = positionConfig.position_height
    if (options?.syncManualGeometry) fd.imageConfig.auto_position = false
    fd.imageConfig.grid_row = rowSpan
    fd.imageConfig.grid_column = columnSpan
    if (Object.prototype.hasOwnProperty.call(fd.imageConfig, 'aspect_ratio')) {
      const currentAspectRatio = typeof fd.imageConfig.aspect_ratio === 'string'
        ? fd.imageConfig.aspect_ratio.trim()
        : ''
      const keepSelectedAspectRatio = Boolean(options?.preserveSelectedAspectRatio)
        && Boolean(currentAspectRatio)
        && currentAspectRatio.toLowerCase() !== 'custom'
      if (!keepSelectedAspectRatio) {
        const scaledWidth = Math.round(positionConfig.position_width * 1000)
        const scaledHeight = Math.round(positionConfig.position_height * 1000)
        const divisor = greatestCommonDivisor(scaledWidth, scaledHeight)
        fd.imageConfig.aspect_ratio =
          `${scaledWidth / divisor}:${scaledHeight / divisor}`
      }
    }
  }
  if (fd.infographicConfig) {
    fd.infographicConfig.start_col = positionConfig.start_col
    fd.infographicConfig.start_row = positionConfig.start_row
    fd.infographicConfig.width = positionConfig.position_width
    fd.infographicConfig.height = positionConfig.position_height
    fd.infographicConfig.grid_row = rowSpan
    fd.infographicConfig.grid_column = columnSpan
  }
  if (fd.shapeConfig) {
    fd.shapeConfig.start_col = positionConfig.start_col
    fd.shapeConfig.start_row = positionConfig.start_row
    fd.shapeConfig.position_width = positionConfig.position_width
    fd.shapeConfig.position_height = positionConfig.position_height
    if (options?.syncManualGeometry) {
      fd.shapeConfig.x = Math.round((positionConfig.start_col - 1) * 60)
      fd.shapeConfig.y = Math.round((positionConfig.start_row - 1) * 60)
      fd.shapeConfig.width_px = Math.round(positionConfig.position_width * 60)
      fd.shapeConfig.height_px = Math.round(positionConfig.position_height * 60)
    }
  }
  if (
    options?.syncManualGeometry
    && includeTopLevelPosition
    && fd.generationConfig
    && typeof fd.generationConfig === 'object'
    && !Array.isArray(fd.generationConfig)
    && Object.prototype.hasOwnProperty.call(fd.generationConfig, 'positionConfig')
  ) {
    fd.generationConfig = {
      ...fd.generationConfig,
      positionConfig,
    }
  }
}

// Placeholder HTML builder for blank elements on canvas
function buildPlaceholderHtml(elementId: string, componentType: string): string {
  const ELEMENT_ICONS: Record<string, string> = {
    TEXT_BOX: '\u{1F4DD}', METRICS: '\u{1F4CA}', TABLE: '\u25A6', CHART: '\u{1F4C8}',
    IMAGE: '\u{1F5BC}\uFE0F', ICON_LABEL: '\u{1F3F7}\uFE0F', SHAPE: '\u2B1F',
    INFOGRAPHIC: '\u{1F3A8}', DIAGRAM: '\u{1F3D7}\uFE0F',
  }
  const icon = ELEMENT_ICONS[componentType] || '\u{1F4DD}'
  const label = componentType.replace(/_/g, ' ')
  return `<div data-blank-element="${elementId}" data-element-type="${componentType}" style="display:flex;align-items:center;justify-content:center;height:100%;border:2px dashed #c7d2fe;border-radius:8px;background:rgba(238,241,247,0.6);cursor:pointer;"><div style="text-align:center;color:#6366f1;"><div style="font-size:28px;line-height:1;">${icon}</div><div style="font-size:13px;font-weight:600;margin-top:6px;">${label}</div><div style="font-size:11px;margin-top:2px;opacity:0.7;">Click to configure</div></div></div>`
}

function parseGridSpan(value: unknown): [number, number] | null {
  if (typeof value !== 'string') return null
  const parts = value.split('/').map(part => Number(part.trim()))
  if (parts.length !== 2 || parts.some(part => !Number.isFinite(part))) return null
  return [parts[0], parts[1]]
}

function gridPositionFromInsertionParams(params: Record<string, unknown>): TextLabsPositionConfig | null {
  const rowSpan = parseGridSpan(params.gridRow)
  const columnSpan = parseGridSpan(params.gridColumn)
  const startRow = rowSpan?.[0]
  const startCol = columnSpan?.[0]
  const positionHeight = typeof params.positionHeight === 'number'
    ? params.positionHeight
    : rowSpan ? rowSpan[1] - rowSpan[0] : undefined
  const positionWidth = typeof params.positionWidth === 'number'
    ? params.positionWidth
    : columnSpan ? columnSpan[1] - columnSpan[0] : undefined
  if (
    typeof startCol !== 'number' ||
    typeof startRow !== 'number' ||
    typeof positionWidth !== 'number' ||
    typeof positionHeight !== 'number'
  ) return null
  return {
    start_col: startCol,
    start_row: startRow,
    position_width: positionWidth,
    position_height: positionHeight,
    auto_position: false,
  }
}

export function useTextLabsGeneration({
  generationPanel,
  blankElements,
  textLabsSession,
  layoutServiceApis: layoutServiceApisProp,
  presentationId,
  currentSlideIndex,
  getCurrentSlideIndex,
  deckContext,
  researchSessionId,
  researchStoreName,
  researchUserId,
  researchCapabilities,
  getThemeSyncSnapshot,
  ensureThemeReady,
  toast,
}: UseTextLabsGenerationParams) {
  const studio = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
  const immediateFailureFeedbackEnabled = studio
    && process.env.NEXT_PUBLIC_ELEMENT_FAILURE_IMMEDIATE_FEEDBACK_ENABLED === 'true'
  const pendingPlaceholderAddsRef = useRef<Set<string>>(new Set())
  const placeholderSequenceRef = useRef(0)
  // PASS2D (NEXT_PUBLIC_STUDIO_ELEMENT_FREE_SPOT): the spot handleOpenPanelFreeSpot found for the card being opened, handed to handleOpenPanel.
  const freeSpotRef = useRef<FreeSpot | null>(null)
  const freeSpotOpeningRef = useRef<Set<string>>(new Set())
  const placeholderMountRevisionRef = useRef(0)
  const activeGenerationKeysRef = useRef<Set<string>>(new Set())
  const retryCandidateRef = useRef<DiagramRetryCandidate | null>(null)
  const freshDiagramAttemptHandoffsRef = useRef<
    DiagramFreshAttemptHandoffRegistry<TextLabsResponse>
  >(new Map())
  const activeElementWaitEntriesRef = useRef<Set<{
    epoch: number
    abortForOwnerChange: () => void
  }>>(new Set())
  const generationHookMountedRef = useRef(true)
  useEffect(() => {
    generationHookMountedRef.current = true
    return () => {
      generationHookMountedRef.current = false
      if (studio) placeholderMountRevisionRef.current += 1
      freshDiagramAttemptHandoffsRef.current.clear()
      for (const entry of activeElementWaitEntriesRef.current) {
        entry.abortForOwnerChange()
      }
      activeElementWaitEntriesRef.current.clear()
    }
  }, [studio])
  const activePresentationTargetRef = useRef({
    presentationId: presentationId ?? null,
    epoch: 0,
  })
  if (activePresentationTargetRef.current.presentationId !== (presentationId ?? null)) {
    activePresentationTargetRef.current = {
      presentationId: presentationId ?? null,
      epoch: activePresentationTargetRef.current.epoch + 1,
    }
  }
  const renderPresentationTarget = activePresentationTargetRef.current
  useEffect(() => {
    const currentEpoch = renderPresentationTarget.epoch
    for (const entry of activeElementWaitEntriesRef.current) {
      if (entry.epoch !== currentEpoch) {
        entry.abortForOwnerChange()
        activeElementWaitEntriesRef.current.delete(entry)
      }
    }
  }, [renderPresentationTarget.epoch])

  // PASS2-J3 P1 (flag NEXT_PUBLIC_STUDIO_ELEMENT_PLACEHOLDER_FIX, Studio shell only, default off): choosing an Add Element card puts
  // nothing on the slide. The card click's placeholder insertion is held back (lib/element-placeholder-defer.ts) and sent only when
  // Generate first needs the element; a Generate that ends without the generated element takes the empty placeholder out again.
  // Off: `layoutServiceApis` below is the prop itself and the hook behaves exactly as before.
  const placeholderFixEnabled = studio && STUDIO_ELEMENT_PLACEHOLDER_FIX_ENABLED
  const placeholderDeferralRef = useRef<PlaceholderDeferral | null>(null)
  if (placeholderFixEnabled && !placeholderDeferralRef.current) placeholderDeferralRef.current = createPlaceholderDeferral()
  const placeholderDeferral = placeholderFixEnabled ? placeholderDeferralRef.current : null
  const deferringPlaceholderInsertRef = useRef(false)
  const layoutApisProxyRef = useRef<{ source: NonNullable<UseTextLabsGenerationParams['layoutServiceApis']>, proxy: NonNullable<UseTextLabsGenerationParams['layoutServiceApis']> } | null>(null)
  if (placeholderDeferral && layoutServiceApisProp && layoutApisProxyRef.current?.source !== layoutServiceApisProp) {
    layoutApisProxyRef.current = {
      source: layoutServiceApisProp,
      proxy: {
        ...layoutServiceApisProp,
        // handleOpenPanel's placeholder insertion (only while handleOpenPanelDeferred is calling it) is held back, answered as Layout would.
        sendElementCommand: (action, params) => deferringPlaceholderInsertRef.current && isBlankPlaceholderInsert(action, params)
          ? Promise.resolve(placeholderDeferral.defer(params, { ...activePresentationTargetRef.current }))
          : layoutServiceApisProp.sendElementCommand(action, params),
        // A Generate's lease sends the held-back insertion just before its first command on that placeholder.
        captureStudioElementGeneration: layoutServiceApisProp.captureStudioElementGeneration
          ? () => {
              const lease = layoutServiceApisProp.captureStudioElementGeneration?.() ?? null
              return lease ? placeholderDeferral.wrapLease(lease, owner => (
                activePresentationTargetRef.current.presentationId === owner.presentationId
                && activePresentationTargetRef.current.epoch === owner.epoch
              )) : null
            }
          : undefined,
      },
    }
  }
  const layoutServiceApis = placeholderDeferral && layoutServiceApisProp
    ? layoutApisProxyRef.current?.proxy ?? layoutServiceApisProp
    : layoutServiceApisProp

  const themePreflightRecoveryEnabled = process.env.NEXT_PUBLIC_ELEMENT_THEME_PREFLIGHT_RECOVERY_ENABLED === 'true'
  const themePreflightFailureRef = useRef<{
    authority: ElementThemePreflightRetry
    epoch: number
    blankElementId: string
    error: string
  } | null>(null)
  const recoveryTheme = themePreflightRecoveryEnabled ? getThemeSyncSnapshot() : null
  useEffect(() => {
    const failure = themePreflightFailureRef.current
    if (!themePreflightRecoveryEnabled || !failure || !recoveryTheme) return
    if (
      presentationId !== failure.authority.presentationId
      || renderPresentationTarget.epoch !== failure.epoch
      || generationPanel.blankElementId !== failure.blankElementId
      || !generationPanel.isOpen || generationPanel.mode !== 'generate'
      || generationPanel.error !== failure.error
      || recoveryTheme.requestId !== failure.authority.requestId
      || recoveryTheme.presentationId !== failure.authority.presentationId
      || recoveryTheme.themeFingerprint !== failure.authority.themeFingerprint
    ) {
      themePreflightFailureRef.current = null
      return
    }
    if (recoveryTheme.status === 'applied' && !generationPanel.isGenerating) {
      const notice = 'Deck theme is now ready. Try again to generate this element.'
      if (failure.error !== notice) {
        failure.error = notice
        generationPanel.setError(notice)
      }
    }
  }, [themePreflightRecoveryEnabled, recoveryTheme, presentationId, renderPresentationTarget.epoch, generationPanel])

  const handleGenerate = useCallback(async (
    formData: TextLabsFormData,
    submitIntent: ElementGenerationSubmitIntent = 'generate',
    invocation?: { kind: 'chat-add'; slideIndex: number } | { kind: 'chat-refine'; slideIndex: number; refineContext: RefineContext }, // chat-refine: NEXT_PUBLIC_CHAT_ELEMENT_REFINE
  ): Promise<TextLabsGenerationResult> => {
    const expectedPresentationTarget = renderPresentationTarget
    const nativeGenerationLease = studio
      ? layoutServiceApis?.captureStudioElementGeneration?.() ?? null
      : null
    const generationLayoutServiceApis = studio && nativeGenerationLease
      ? { sendElementCommand: nativeGenerationLease.sendElementCommand }
      : layoutServiceApis
    const presentationOwnerIsStillAuthoritative = () => (
      generationHookMountedRef.current
      && activePresentationTargetRef.current.presentationId === expectedPresentationTarget.presentationId
      && activePresentationTargetRef.current.epoch === expectedPresentationTarget.epoch
    )
    const presentationIsStillAuthoritative = () => presentationOwnerIsStillAuthoritative()
      && (!studio || Boolean(nativeGenerationLease?.isCurrent()))
    let failureRecoveryStarted = false
    let lastFailureToastMessage: string | null = null
    const publishFailureToast = (message: string) => {
      if (lastFailureToastMessage === message || !generationHookMountedRef.current) return
      lastFailureToastMessage = message
      toast({ title: 'Element generation failed', description: message })
    }
    let failureRecoveryIsCurrent = () => presentationIsStillAuthoritative()
    const panelOwnershipAtInvocation = immediateFailureFeedbackEnabled
      ? generationPanel.panelOwnershipRevision
        ?? generationPanel.getPanelOwnershipRevision?.()
        ?? generationPanel.getIntentRevision?.()
      : undefined
    let failurePanelIsCurrent = () => {
      // Viewer-not-ready errors still belong to the mounted panel even when
      // no command lease could be captured. No compensation uses this gate.
      if (!presentationOwnerIsStillAuthoritative()) return false
      const panel = generationPanel.getSnapshot()
      return (generationPanel.getPanelOwnershipRevision?.()
        ?? generationPanel.getIntentRevision?.()) === panelOwnershipAtInvocation
        && panel.isOpen === generationPanel.isOpen
        && panel.mode === generationPanel.mode
        && panel.blankElementId === generationPanel.blankElementId
        && (!generationPanel.refineContext
          || panel.editElementId === generationPanel.refineContext.elementId)
    }
    let generationError: string | null = null
    const setGenerationError = (error: string | null) => {
      generationError = error
      if (immediateFailureFeedbackEnabled && error !== null) failureRecoveryStarted = true
      if (immediateFailureFeedbackEnabled && error !== null) {
        const panel = generationPanel.getSnapshot()
        if (failurePanelIsCurrent() && panel.isOpen && !invocation && panel.mode !== 'edit') {
          generationPanel.setError(error)
        } else publishFailureToast(error)
      } else if (!studio || presentationIsStillAuthoritative()) {
        generationPanel.setError(error)
      }
    }
    const failureOutcome = (error?: string): TextLabsGenerationResult => ({
      status: 'failed',
      presentationId: expectedPresentationTarget.presentationId,
      slideIndex: typeof formData.slideIndex === 'number' ? formData.slideIndex : null,
      error: error ?? generationError ?? 'No element insertion was confirmed. Review the element settings and try again.',
    })
    if (studio && !nativeGenerationLease) {
      const error = 'The presentation viewer is not ready. Wait for it to load before generating an element.'
      if (presentationOwnerIsStillAuthoritative()) {
        if (immediateFailureFeedbackEnabled
          && (invocation || !generationPanel.getSnapshot().isOpen || !failurePanelIsCurrent())) {
          publishFailureToast(error)
        } else generationPanel.setError(error)
      }
      return failureOutcome(error)
    }
    if (immediateFailureFeedbackEnabled && !invocation && !failurePanelIsCurrent()) {
      const error = 'The element panel changed before generation started. Reopen the intended element and try again.'
      publishFailureToast(error)
      return failureOutcome(error)
    }
    const retryCandidate = diagramRetryCandidateForPreDispatch(
      submitIntent,
      retryCandidateRef.current,
    )
    // A normal Generate action is a deliberate new request. An explicit Retry
    // keeps its ambiguous identity through browser-only preflight and consumes
    // it exactly once immediately before the prepared request is dispatched.
    if (submitIntent !== 'retry') retryCandidateRef.current = null
    if (
      formData.componentType === 'CUSTOM'
      && elementPromptLengthState(
        formData.prompt,
        CUSTOM_DIAGRAM_PROMPT_MAX_LENGTH,
      ).overLimit
    ) {
      setGenerationError(
        `CUSTOM prompts support up to ${CUSTOM_DIAGRAM_PROMPT_MAX_LENGTH.toLocaleString()} characters. Shorten the prompt and try again.`,
      )
      return failureOutcome()
    }
    // NEXT_PUBLIC_CHAT_ELEMENT_REFINE: a chat refine (lib/chat-element-refine.ts) brings its own target, read from the viewer, into the
    // same refine branch the Element panel uses. Only that runner passes kind 'chat-refine', and only with the flag on.
    const refineContext = invocation?.kind === 'chat-refine' && process.env.NEXT_PUBLIC_CHAT_ELEMENT_REFINE === 'true' ? invocation.refineContext
      : !invocation && generationPanel.mode === 'refine' ? generationPanel.refineContext : null
    const manualGeometryEnabled = isManualGeometryEnabled()
    const rawUiManualPosition = formData.uiManualPosition
    const rawUiManualGeometry: UiManualGeometryState | null = formData.uiManualGeometry ?? null
    if ('uiManualPosition' in formData) delete formData.uiManualPosition
    if ('uiManualGeometry' in formData) delete formData.uiManualGeometry
    // Chart's explicit Manual control is request intent. Preserve that snapshot
    // while still reading the original native element for identity and metadata.
    // Other forms use auto_position:false by default and do not prove an edit.
    const rawChartManualPosition = studio
      && formData.componentType === 'CHART' && formData.slotKind !== 'accessory'
      && formData.positionConfig?.auto_position === false
      ? { ...formData.positionConfig } : null
    const effectiveSlotKind = formData.slotKind ?? refineContext?.slotKind ?? null
    const supportsMultipleInstancesForManualGeometry = formData.componentType === 'TEXT_BOX'
      || formData.componentType === 'METRICS'
    const isMultiInstanceManualGeometry = supportsMultipleInstancesForManualGeometry
      && (formData.count > 1 || Boolean('elements' in formData && formData.elements && formData.elements.length > 1))
    const isFixedTextSlot = formData.componentType === 'TEXT_BOX'
      && Boolean(effectiveSlotKind && effectiveSlotKind !== 'body')
    const uiManualGeometry: UiManualGeometryState | null = manualGeometryEnabled
      && effectiveSlotKind !== 'accessory'
      && !isFixedTextSlot
      && !isMultiInstanceManualGeometry
      && rawUiManualGeometry != null
      && typeof rawUiManualGeometry === 'object'
      ? rawUiManualGeometry
      : null
    const chartUsesUiManualGeometry = Boolean(
      manualGeometryEnabled && formData.componentType === 'CHART' && uiManualGeometry,
    )
    const chartManualPosition = chartUsesUiManualGeometry ? null : rawChartManualPosition
    const explicitManualPosition: ManualGeometryBox | null = manualGeometryEnabled
      && (formData.componentType !== 'CHART' || chartUsesUiManualGeometry)
      && effectiveSlotKind !== 'accessory'
      && !isFixedTextSlot
      && !isMultiInstanceManualGeometry
      && rawUiManualPosition != null
      && typeof rawUiManualPosition === 'object'
      ? {
          start_col: rawUiManualPosition.start_col,
          start_row: rawUiManualPosition.start_row,
          position_width: rawUiManualPosition.position_width,
          position_height: rawUiManualPosition.position_height,
          auto_position: false,
        }
      : null
    if (uiManualGeometry) {
      const expectedBlankId = invocation ? null : generationPanel.blankElementId
      const activeTargetElementId = refineContext?.elementId ?? expectedBlankId
      if (
        !invocation
        && uiManualGeometry.targetElementId
        && uiManualGeometry.targetElementId !== activeTargetElementId
      ) {
        setGenerationError('The selected element changed before generation started. Reopen the element and try again.')
        return failureOutcome()
      }
      const expectedBlankSlide = expectedBlankId ? blankElements.getElement(expectedBlankId)?.slideIndex : undefined
      const activeTargetSlideIndex = invocation?.slideIndex
        ?? refineContext?.slideIndex
        ?? (typeof expectedBlankSlide === 'number' ? expectedBlankSlide : null)
      if (
        typeof uiManualGeometry.targetSlideIndex === 'number'
        && typeof activeTargetSlideIndex === 'number'
        && uiManualGeometry.targetSlideIndex !== activeTargetSlideIndex
      ) {
        setGenerationError('The active slide changed before generation started. Return to that slide and try again.')
        return failureOutcome()
      }
    }
    let resolvedManualPosition: ManualGeometryBox | null = chartManualPosition ?? explicitManualPosition
    const manualGeometryErrorMessage = (formData.componentType === 'CHART' && (chartManualPosition || chartUsesUiManualGeometry))
      ? 'The Manual chart position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.'
      : 'The Manual element position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.'
    if (resolvedManualPosition) {
      const hasPartialOverlay = Boolean(
        explicitManualPosition
        && uiManualGeometry
        && (refineContext || (!invocation && generationPanel.blankElementId)),
      )
      const valid = hasPartialOverlay
        ? validateManualGeometryEditedFields(resolvedManualPosition, uiManualGeometry!.editedFields)
        : validateManualGeometryBox(resolvedManualPosition)
      if (!valid) {
        setGenerationError(manualGeometryErrorMessage)
        return failureOutcome()
      }
      if (explicitManualPosition && !hasPartialOverlay) {
        explicitManualPosition.start_col = snapManualGrid(explicitManualPosition.start_col)
        explicitManualPosition.start_row = snapManualGrid(explicitManualPosition.start_row)
        explicitManualPosition.position_width = snapManualGrid(explicitManualPosition.position_width)
        explicitManualPosition.position_height = snapManualGrid(explicitManualPosition.position_height)
      }
    }
    const generationKey = refineContext
      ? `refine:${refineContext.elementId}`
      : `blank:${invocation ? 'direct' : generationPanel.blankElementId ?? 'direct'}`
    if (activeGenerationKeysRef.current.has(generationKey)) return failureOutcome('Another generation is already active for this element.')
    activeGenerationKeysRef.current.add(generationKey)
    const failedPreflight = themePreflightFailureRef.current
    const themeRetry = themePreflightRecoveryEnabled && submitIntent === 'retry'
      && failedPreflight?.epoch === expectedPresentationTarget.epoch
      && failedPreflight.authority.presentationId === expectedPresentationTarget.presentationId
      && failedPreflight.blankElementId === generationPanel.blankElementId
      && failedPreflight.error === generationPanel.error
      ? failedPreflight.authority : undefined
    themePreflightFailureRef.current = null

    // Lock this panel's submit path before the async geometry lookup so a
    // double-click cannot start two concurrent swaps for the same placeholder.
    generationPanel.setIsGenerating(true)
    setGenerationError(null)
    const freshGenerationAttemptId = crypto.randomUUID()
    let generationAttemptId = freshGenerationAttemptId
    formData.generationAttemptId = generationAttemptId
    let refineOverlayActive = false
    let blankOverlayActive = false
    let refineElementDeleted = false
    // R14 (flag NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED): a refined picture's caption row, and what to tell the user about it.
    let captionRefineState: CaptionRowRefineState | null = null
    let captionedInfographicPlan: Extract<ReturnType<typeof planCaptionedInfographicGeometry>, { ok: true }> | null = null
    let captionRowInserted = false
    let captionRowInsertFailed = false
    // IMAGE-PENDING-WRITE begin (NEXT_PUBLIC_STUDIO_IMAGE_PENDING_WRITE): the stored "image job pending" state of a hero-background image job, and how the job ended.
    let imagePendingJob: ImagePendingJob | null = null
    let imagePendingOutcome: ImageJobEnd = 'failed'
    // IMAGE-PENDING-WRITE end
    const captionNotices: string[] = []
    let dispatchedDiagramRequestFingerprint: string | null = null
    let diagramRequestWasDispatched = false

    // The displayed presentation owned by the hook is authoritative. Form
    // callbacks can remain mounted across deck transitions and must not revive
    // a captured presentation ID from the previous viewer.
    formData.presentationId = expectedPresentationTarget.presentationId
    const blankId = invocation ? null : generationPanel.blankElementId
    const trackedBlankInfo = blankId ? blankElements.getElement(blankId) : undefined
    let blankInfo = trackedBlankInfo
    let currentBlankId = blankId
    let currentBlankInfo = trackedBlankInfo
    let blankTrackingWasRemoved = false
    const insertedElementIds: string[] = []
    let chatAddScope: ChatAddScope | null = null // CHAT-ADD-TARGETED: the open scope of the insert in flight (a chat add with the flag on)
    let staleGuardWatch: AddSaveWatch | null = null // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: the viewer's save acknowledgement of this chat add (a chat add with the flag on)
    let generationLifecycleCleaned = false
    let recoveryLeaseReleased = false
    let deferredFailedPanelResume: {
      type: TextLabsComponentType
      elementId: string
      message: string
      retryStrategy: TextLabsRetryStrategy | null
    } | null = null
    // Older injected panel adapters do not expose the structural revision yet;
    // retain their conservative intent gate rather than trusting a lagged ID.
    const getFailurePanelOwnershipRevision = () => generationPanel.getPanelOwnershipRevision?.()
      ?? generationPanel.getIntentRevision?.()
    let recoveryPanelOwnershipRevision = immediateFailureFeedbackEnabled
      ? getFailurePanelOwnershipRevision() : undefined
    const recoveryPanelAtStart = immediateFailureFeedbackEnabled
      ? generationPanel.getSnapshot() : null
    const recoveryBlankIds = new Set([currentBlankId])
    const recoveryGenerationKeys = new Set([generationKey])
    failureRecoveryIsCurrent = () => {
      if (!immediateFailureFeedbackEnabled) return true
      // Compensation belongs to the captured presentation/lease, not the
      // panel or its persisted draft. A new panel must not abandon old cleanup.
      return presentationIsStillAuthoritative()
    }
    failurePanelIsCurrent = () => {
      if (!immediateFailureFeedbackEnabled) return true
      if (!presentationIsStillAuthoritative()
        || (!recoveryLeaseReleased && !activeGenerationKeysRef.current.has(generationKey))
        || getFailurePanelOwnershipRevision() !== recoveryPanelOwnershipRevision) return false
      const panel = generationPanel.getSnapshot()
      if (!recoveryPanelAtStart || panel.isOpen !== recoveryPanelAtStart.isOpen
        || panel.mode !== recoveryPanelAtStart.mode) return false
      return currentBlankId
        ? recoveryBlankIds.has(panel.blankElementId)
        : panel.blankElementId === recoveryPanelAtStart.blankElementId
          && panel.editElementId === recoveryPanelAtStart.editElementId
    }
    const assertFailureRecoveryIsCurrent = () => {
      if (!failureRecoveryIsCurrent()) {
        throw new Error('Element recovery stopped because its presentation changed.')
      }
    }
    const publishImmediateFailure = (message: string, retryStrategy: TextLabsRetryStrategy | null = null) => {
      if (!immediateFailureFeedbackEnabled) return
      failureRecoveryStarted = true
      generationError = message
      const panel = generationPanel.getSnapshot()
      const ownsPanel = failurePanelIsCurrent() && (currentBlankId
        ? recoveryBlankIds.has(panel.blankElementId)
        : refineContext ? panel.editElementId === refineContext.elementId : !panel.isOpen)
      if (ownsPanel && panel.isOpen && !invocation) {
        setGenerationError(message)
        generationPanel.setRetryStrategy(retryStrategy)
      } else publishFailureToast(message)
    }
    const resumeFailedPanel = (type: TextLabsComponentType, elementId: string,
      message: string, retryStrategy: TextLabsRetryStrategy | null, afterCleanup = false) => {
      if (immediateFailureFeedbackEnabled
        && (!failurePanelIsCurrent() || !recoveryPanelAtStart?.isOpen || invocation)) return
      if (immediateFailureFeedbackEnabled && !recoveryLeaseReleased) {
        const resumedKey = `blank:${elementId}`
        activeGenerationKeysRef.current.add(resumedKey)
        recoveryGenerationKeys.add(resumedKey)
        if (elementId !== currentBlankId && !afterCleanup) {
          // The panel's busy setter owns the old draft key. Keep that visible
          // target busy until cleanup completes instead of exposing a new idle
          // draft while the original generation is still recovering.
          deferredFailedPanelResume = { type, elementId, message, retryStrategy }
          return
        }
      }
      generationPanel.resumePanelForElement(type, elementId)
      if (immediateFailureFeedbackEnabled) {
        recoveryBlankIds.add(elementId)
        recoveryPanelOwnershipRevision = getFailurePanelOwnershipRevision()
        // resume clears error/retry. Restore both in the same synchronous turn;
        // the old snapshot can still name the previous owned placeholder ID.
        setGenerationError(message)
        generationPanel.setRetryStrategy(retryStrategy)
      }
    }

    const cleanupGenerationLifecycle = async () => {
      if (generationLifecycleCleaned) return
      generationLifecycleCleaned = true
      if (imagePendingJob) void imagePendingJob.end(imagePendingOutcome) // IMAGE-PENDING-WRITE: ready or failed, in the background; never rejects
      const refineOverlayTargetSurvived = !refineElementDeleted
        || Boolean(refineContext && insertedElementIds.includes(refineContext.elementId))
      if ((!studio || presentationIsStillAuthoritative())
        && (!immediateFailureFeedbackEnabled || !failureRecoveryStarted || failureRecoveryIsCurrent())
        && currentBlankId && blankOverlayActive && !blankTrackingWasRemoved) {
        try {
          blankElements.setStatus(currentBlankId, 'blank')
        } catch (error) {
          console.warn('[TextLabs] Failed to reset blank generation status:', error)
        }
      }
      if (
        presentationIsStillAuthoritative()
        && (!immediateFailureFeedbackEnabled || !failureRecoveryStarted || failureRecoveryIsCurrent())
        && currentBlankId
        && blankOverlayActive
        && !blankTrackingWasRemoved
        && generationLayoutServiceApis?.sendElementCommand
      ) {
        try {
          const overlayResponse = await generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
            elementId: currentBlankId,
            generating: false,
          })
          assertLayoutCommandSucceeded(overlayResponse, 'Generation overlay cleanup')
        } catch (error) {
          console.warn('[TextLabs] Failed to clear generation overlay:', error)
        }
      }
      if (
        presentationIsStillAuthoritative()
        && (!immediateFailureFeedbackEnabled || !failureRecoveryStarted || failureRecoveryIsCurrent())
        && refineContext
        && refineOverlayActive
        && refineOverlayTargetSurvived
        && generationLayoutServiceApis?.sendElementCommand
      ) {
        try {
          const overlayResponse = await generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
            elementId: refineContext.elementId,
            generating: false,
          })
          assertLayoutCommandSucceeded(overlayResponse, 'Regeneration overlay cleanup')
        } catch (error) {
          console.warn('[TextLabs] Failed to clear regeneration overlay:', error)
        }
      }
      try {
        generationPanel.setIsGenerating(false)
      } catch (error) {
        console.warn('[TextLabs] Failed to reset generation panel state:', error)
      }
      if (immediateFailureFeedbackEnabled) {
        recoveryGenerationKeys.forEach(key => activeGenerationKeysRef.current.delete(key))
      } else activeGenerationKeysRef.current.delete(generationKey)
      recoveryLeaseReleased = true
      if (immediateFailureFeedbackEnabled && deferredFailedPanelResume && failurePanelIsCurrent()) {
        const pending = deferredFailedPanelResume
        deferredFailedPanelResume = null
        // No await occurs after releasing the old busy/lease and before this
        // final authority check plus atomic error-preserving panel handoff.
        try {
          resumeFailedPanel(pending.type, pending.elementId, pending.message, pending.retryStrategy, true)
        } catch {
          // A failed UI handoff must not replace the original generation failure
          // or reject an otherwise settled, awaited recovery lifecycle.
          console.warn('[TextLabs] Failed to resume the recovered placeholder after error.')
        }
      }
    }

    try {
      if (!presentationIsStillAuthoritative()) {
        setGenerationError(PRESENTATION_CHANGED_DURING_GENERATION)
        return failureOutcome()
      }
      if (blankId && !trackedBlankInfo) {
        setGenerationError('This placeholder is no longer available. Add the element again and retry.')
        return failureOutcome()
      }
      if (formData.useDeckTheme === true && !formData.presentationId) {
        setGenerationError('The active presentation is unavailable, so its deck theme cannot be resolved.')
        return failureOutcome()
      }
      if ((blankId || refineContext) && !generationLayoutServiceApis?.sendElementCommand) {
        setGenerationError('The presentation is still loading. Wait a moment and try again.')
        return failureOutcome()
      }

      // Start visible progress immediately after the presentation + element
      // identity is validated. Theme, geometry, and slide-context preflights can
      // all take noticeable time; every exit below is covered by the outer
      // lifecycle finally without replacing the authoritative placeholder.
      if (refineContext && generationLayoutServiceApis?.sendElementCommand) {
        try {
          const overlayResponse = await generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
            elementId: refineContext.elementId,
            generating: true,
            label: 'Regenerating…',
          })
          assertLayoutCommandSucceeded(overlayResponse, 'Regeneration overlay')
          refineOverlayActive = true
        } catch (error) {
          if (immediateFailureFeedbackEnabled) {
            const message = error instanceof Error
              ? `The presentation viewer could not show regeneration progress: ${error.message}`
              : 'The presentation viewer could not show regeneration progress.'
            publishImmediateFailure(`${message} Reload the slide and try again.`)
          }
          try {
            assertFailureRecoveryIsCurrent()
            await generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
              elementId: refineContext.elementId,
              generating: false,
            })
          } catch {
            // The recoverable error below asks the user to reload when the
            // command's final viewer state cannot be confirmed.
          }
          const message = error instanceof Error
            ? `The presentation viewer could not show regeneration progress: ${error.message}`
            : 'The presentation viewer could not show regeneration progress.'
          setGenerationError(`${message} Reload the slide and try again.`)
          return failureOutcome()
        }
      }

      if (blankId && trackedBlankInfo && generationLayoutServiceApis?.sendElementCommand) {
        blankElements.setStatus(blankId, 'generating')
        try {
          const overlayResponse = await generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
            elementId: blankId,
            generating: true,
            label: 'Generating…',
          })
          assertLayoutCommandSucceeded(overlayResponse, 'Generation overlay')
          blankOverlayActive = true
        } catch (error) {
          if (!immediateFailureFeedbackEnabled || failureRecoveryIsCurrent()) blankElements.setStatus(blankId, 'blank')
          if (immediateFailureFeedbackEnabled) {
            const message = error instanceof Error
              ? `The presentation viewer could not show generation progress: ${error.message}`
              : 'The presentation viewer could not show generation progress.'
            publishImmediateFailure(`${message} Reload the slide and try again.`)
          }
          try {
            assertFailureRecoveryIsCurrent()
            await generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
              elementId: blankId,
              generating: false,
            })
          } catch {
            // A lost acknowledgement can leave the viewer state ambiguous. The
            // recoverable error below asks the user to reload before retry.
          }
          const message = error instanceof Error
            ? `The presentation viewer could not show generation progress: ${error.message}`
            : 'The presentation viewer could not show generation progress.'
          setGenerationError(`${message} Reload the slide and try again.`)
          return failureOutcome()
        }
      }
    const requestedThemePresentationId = (
      formData.useDeckTheme === true
      && formData.componentType !== 'CODE_DISPLAY'
    )
      ? formData.presentationId
      : null
    let expectedThemeSync: ThemeSyncState | null = null
    let expectedThemeAuthority: ThemeGenerationAuthority | null = null
    let expectedThemeSource: 'director' | 'layout' | 'neutral' | null = null
    const themeSyncBeforeReadiness = requestedThemePresentationId
      ? getThemeSyncSnapshot()
      : null
    if (requestedThemePresentationId) {
      let readiness: ThemeReadinessResult
      try {
        readiness = themeRetry
          ? await ensureThemeReady(requestedThemePresentationId, themeRetry)
          : await ensureThemeReady(requestedThemePresentationId)
      } catch (error) {
        readiness = {
          ready: false,
          code: 'failed',
          error: error instanceof Error
            ? error.message
            : 'The selected deck theme could not be prepared. Reapply it, then generate again.',
        }
      }
      if (!presentationIsStillAuthoritative()) {
        setGenerationError(PRESENTATION_CHANGED_DURING_GENERATION)
        return failureOutcome()
      }
      if (!readiness.ready) {
        // Pin the handshake that actually failed, rather than a later snapshot
        // that could already name another request or a just-arrived Applied ACK.
        const failedTheme = themePreflightRecoveryEnabled ? readiness.sync : null
        if (
          blankId && !refineContext
          && (readiness.code === 'timeout' || readiness.code === 'failed')
          && (readiness.code === 'timeout' || failedTheme?.error === readiness.error)
          && failedTheme?.presentationId === requestedThemePresentationId
          && failedTheme.requestId && failedTheme.themeFingerprint
          && (failedTheme.status === 'syncing' || failedTheme.status === 'failed')
        ) {
          themePreflightFailureRef.current = {
            authority: { presentationId: requestedThemePresentationId, requestId: failedTheme.requestId, themeFingerprint: failedTheme.themeFingerprint },
            epoch: expectedPresentationTarget.epoch,
            blankElementId: blankId,
            error: readiness.error,
          }
        }
        setGenerationError(readiness.error)

        toast({
          title: 'Deck theme not ready',
          description: readiness.error,
        })
        return failureOutcome()
      }
      if (readiness.notice) {
        toast({
          title: 'Using a neutral element theme',
          description: readiness.notice,
        })
      }
      expectedThemeSource = readiness.source
      const themeSyncAfterReadiness = getThemeSyncSnapshot()
      if (readiness.source === 'neutral') {
        formData.useDeckTheme = false
        formData.themeOverrides = { ...NEUTRAL_THEME_FALLBACK }
        if (formData.generationConfig) {
          formData.generationConfig = {
            ...formData.generationConfig,
            theme_resolution: 'neutral_fallback',
          }
        }
      }
      if (readiness.source === 'director') {
        expectedThemeSync = readiness.sync
        if (
          expectedThemeSync.status !== 'applied' ||
          !expectedThemeSync.requestId ||
          expectedThemeSync.presentationId !== requestedThemePresentationId
        ) {
          setGenerationError('The selected deck theme acknowledgement did not match this presentation. Generate again.')
          return failureOutcome()
        }
        expectedThemeAuthority = {
          presentationId: requestedThemePresentationId,
          themeFingerprint: expectedThemeSync.themeFingerprint,
          fallbackSync: expectedThemeSync,
        }
      } else if (readiness.source === 'layout') {
        // A persisted Layout theme can be selected while Director is offline.
        // Pin the semantic selection and the pre-probe state, then re-evaluate
        // the live Director state after the probe. A reconnect may legitimately
        // replace status/request/source identity while applying the exact same
        // presentation + selection.
        if (!themeSyncBeforeReadiness) {
          setGenerationError(THEME_CHANGED_DURING_GENERATION)
          return failureOutcome()
        }
        expectedThemeAuthority = {
          presentationId: requestedThemePresentationId,
          themeFingerprint: readiness.sync.themeFingerprint
            ?? (
              themeSyncBeforeReadiness.presentationId === requestedThemePresentationId
                ? themeSyncBeforeReadiness.themeFingerprint
                : null
            ),
          fallbackSync: themeSyncBeforeReadiness,
        }
        if (!isSameThemeGenerationAuthority(expectedThemeAuthority, themeSyncAfterReadiness)) {
          setGenerationError(THEME_CHANGED_DURING_GENERATION)
          return failureOutcome()
        }
      } else {
        // Neutral rendering is an explicit palette fallback, not the selected
        // deck theme. Keep it pinned by exact mutation identity.
        if (
          !themeSyncBeforeReadiness
          || !hasSameThemeSyncIdentity(
            themeSyncBeforeReadiness,
            themeSyncAfterReadiness,
          )
        ) {
          setGenerationError(THEME_CHANGED_DURING_GENERATION)
          return failureOutcome()
        }
        expectedThemeSync = themeSyncAfterReadiness
      }
    }
    const themeIsStillAuthoritative = () => {
      if (!requestedThemePresentationId) return true
      const current = getThemeSyncSnapshot()
      if (expectedThemeAuthority) {
        return isSameThemeGenerationAuthority(expectedThemeAuthority, current)
      }
      return Boolean(
        expectedThemeSource === 'neutral'
        && expectedThemeSync
        && hasSameThemeSyncIdentity(current, expectedThemeSync),
      )
    }
    const generationTargetError = () => {
      if (!presentationIsStillAuthoritative()) return PRESENTATION_CHANGED_DURING_GENERATION
      if (!themeIsStillAuthoritative()) return THEME_CHANGED_DURING_GENERATION
      return null
    }
    const assertGenerationTargetIsStillAuthoritative = () => {
      const error = generationTargetError()
      if (error) throw new Error(error)
    }

    // A blank placeholder's live DOM geometry is authoritative. Resolve it
    // before starting Text Labs so a failed query leaves the user's placeholder
    // untouched instead of falling back to stale defaults.
    if (blankId && trackedBlankInfo && generationLayoutServiceApis?.sendElementCommand) {
      try {
        const supportsLayoutThemeMetadata = componentSupportsThemeVariants(formData.componentType)
        const snapshot = await readElementGenerationSnapshot({
          sendCommand: generationLayoutServiceApis.sendElementCommand,
          elementId: blankId,
          componentType: formData.componentType,
          useDeckTheme: formData.useDeckTheme === true,
          requiresThemeVariant: supportsLayoutThemeMetadata,
          themeVariantSource: 'element_generation',
        })
        blankInfo = {
          ...trackedBlankInfo,
          startCol: snapshot.startCol,
          startRow: snapshot.startRow,
          width: snapshot.width,
          height: snapshot.height,
          // A new leaf placeholder does not carry user-authored detach state.
          // Its empty Layout metadata must remain absent so Text Labs applies
          // the component theme defaults. Existing elements preserve explicit
          // `{}` through the refine path below.
          themeVariantId: supportsLayoutThemeMetadata
            ? snapshot.themeVariantId ?? trackedBlankInfo.themeVariantId ?? null
            : null,
          themeBindings: supportsLayoutThemeMetadata
            ? snapshot.themeBindings ?? trackedBlankInfo.themeBindings ?? null
            : null,
        }
        if (snapshot.zIndex !== null) formData.z_index = snapshot.zIndex
        blankElements.updatePosition(
          blankId,
          snapshot.startCol,
          snapshot.startRow,
          snapshot.width,
          snapshot.height,
        )
        blankElements.updateGenerationMetadata(blankId, snapshot)
      } catch (error) {
        console.error('[TextLabs] Element generation preflight failed:', error)
        setGenerationError(
          error instanceof ElementGenerationPreflightError && error.stage === 'theme_metadata'
            ? "Couldn't apply the deck's current theme treatment to this element. The placeholder was left unchanged. Please try again."
            : "Couldn't read the element's current size and position. The placeholder was left unchanged. Please try again.",
        )
        return failureOutcome()
      }
    }

    if (refineContext) {
      if (!generationLayoutServiceApis?.sendElementCommand) {
        setGenerationError('The presentation is still loading. Wait a moment and try again.')
        return failureOutcome()
      }

      // Contextual accessories (currently template Logo) render through the
      // IMAGE form, whose generic fields do not know about template identity.
      // Carry the persisted slot metadata forward before geometry preflight so
      // Layout remains the owner of accessory geometry and atomic replacement.
      formData.slotName = formData.slotName ?? refineContext.slotName
      formData.slotKind = formData.slotKind ?? refineContext.slotKind
      formData.accessoryType = formData.accessoryType ?? refineContext.accessoryType

      try {
        const snapshot = await readElementGenerationSnapshot({
          sendCommand: generationLayoutServiceApis.sendElementCommand,
          elementId: refineContext.elementId,
          componentType: refineContext.elementType,
          useDeckTheme: formData.useDeckTheme === true,
          requiresThemeVariant: componentSupportsThemeVariants(refineContext.elementType),
          themeVariantSource: refineContext.themeVariantSource,
        })
        const liveComponentType = normalizeSemanticComponentType(snapshot.componentType)
          ?? refineContext.elementType
        const liveGridPosition = {
          start_col: snapshot.startCol,
          start_row: snapshot.startRow,
          position_width: snapshot.width,
          position_height: snapshot.height,
          auto_position: false,
        }

        // R14: the picture of a captioned pair sits in a box shrunk to make room for its caption row. A variation is asked for the
        // ORIGINAL area (persisted with the picture), otherwise the picture would shrink again on every variation.
        if ((INFOGRAPHIC_CAPTION_ROW_ENABLED || manualGeometryEnabled) && formData.componentType === 'INFOGRAPHIC') {
          captionRefineState = captionRowRefineState(
            formData.infographicConfig?.operation,
            snapshot.generationConfig ?? refineContext.existingElement?.generation_config ?? refineContext.generationConfig,
          )
        }
        if (manualGeometryEnabled && captionRefineState?.area && formData.componentType === 'INFOGRAPHIC') {
          const savedBoxes = readCaptionSummaryBoxes(captionRefineState.summary)
          let liveCaptionBox: ManualGeometryBox | null = null
          if (captionRefineState.captionElementId) {
            try {
              const capResp = await generationLayoutServiceApis.sendElementCommand('getElementGeometry', {
                elementId: captionRefineState.captionElementId,
              })
              const capOk = Boolean(
                capResp
                && typeof capResp === 'object'
                && capResp.success === true
                && capResp.elementId === captionRefineState.captionElementId,
              )
              const capGeom = capOk
                ? (capResp.position ?? capResp.geometry ?? capResp)
                : null
              const capRow = parseGridSpan(capGeom?.gridRow ?? capGeom?.grid_row)
              const capCol = parseGridSpan(capGeom?.gridColumn ?? capGeom?.grid_column)
              if (capRow && capCol && capRow[1] > capRow[0] && capCol[1] > capCol[0]) {
                liveCaptionBox = {
                  start_col: capCol[0],
                  start_row: capRow[0],
                  position_width: snapManualGrid(capCol[1] - capCol[0]),
                  position_height: snapManualGrid(capRow[1] - capRow[0]),
                  auto_position: false,
                }
              }
            } catch {
              // Linked caption row may have been deleted by the user; fall back to saved height.
            }
          }
          const planned = planCaptionedInfographicGeometry({
            operation: captionRefineState.operation,
            savedArea: captionRefineState.area,
            savedImageBox: savedBoxes.imagePosition,
            savedCaptionBox: savedBoxes.captionPosition,
            liveImageBox: liveGridPosition,
            liveCaptionBox,
            manualPosition: explicitManualPosition,
            uiManualGeometry,
            summary: captionRefineState.summary,
          })
          if (!planned.ok) {
            setGenerationError(planned.error)
            return failureOutcome()
          }
          captionedInfographicPlan = planned
          resolvedManualPosition = planned.requestPosition
        } else if (explicitManualPosition) {
          resolvedManualPosition = overlayManualGeometryOnLive(
            liveGridPosition,
            explicitManualPosition,
            uiManualGeometry,
          )
          if (!validateManualGeometryBox(resolvedManualPosition)) {
            setGenerationError(manualGeometryErrorMessage)
            return failureOutcome()
          }
        }
        const captionVariationArea = captionRefineState?.operation === 'variation' && captionRefineState.area
          ? { ...captionRefineState.area, auto_position: false }
          : null
        const preserveRatio = Boolean(!uiManualGeometry || uiManualGeometry.aspectRatioPreset)
        applyPositionToFormData(
          formData,
          resolvedManualPosition ?? captionVariationArea ?? liveGridPosition,
          formData.slotKind !== 'accessory',
          (explicitManualPosition || captionedInfographicPlan)
            ? { preserveSelectedAspectRatio: preserveRatio, syncManualGeometry: true }
            : undefined,
        )
        if (snapshot.zIndex !== null) formData.z_index = snapshot.zIndex
        const themeVariantId = formData.useDeckTheme === true
          ? snapshot.themeVariantId ?? refineContext.themeVariantId
          : null
        const themeBindings = formData.useDeckTheme === true
          ? snapshot.themeBindings ?? refineContext.themeBindings
          : null
        const mergedRendererConfig = mergeLiveDiagramRendererConfig(
          formData.generationConfig as Record<string, unknown> | null | undefined,
          'diagramConfig' in formData
            ? formData.diagramConfig as Record<string, unknown>
            : null,
          snapshot.generationConfig,
        )
        if ('diagramConfig' in formData) {
          formData.diagramConfig = mergedRendererConfig.diagramConfig
        }
        if (mergedRendererConfig.generationConfig) {
          formData.generationConfig = mergedRendererConfig.generationConfig
        }
        formData.existingElement = {
          ...refineContext.existingElement,
          component_type: liveComponentType,
          normalized_component_type: liveComponentType,
          grid_position: liveGridPosition,
          theme_variant_id: themeVariantId,
          theme_bindings: themeBindings,
          style_owner: snapshot.styleOwner ?? refineContext.styleOwner,
          theme_variant_source: snapshot.themeVariantSource ?? refineContext.themeVariantSource,
          metrics_color_variant: snapshot.metricsColorVariant ?? refineContext.metricsColorVariant,
          generation_config: mergedRendererConfig.generationConfig
            ?? snapshot.generationConfig
            ?? refineContext.existingElement?.generation_config,
        }
        formData.themeVariantId = themeVariantId
        formData.themeBindings = themeBindings
        if (
          formData.componentType === 'METRICS'
          && !Object.prototype.hasOwnProperty.call(formData.metricsConfig, 'color_variant')
        ) {
          const persistedColor = snapshot.metricsColorVariant ?? refineContext.metricsColorVariant
          if (persistedColor) {
            formData.metricsConfig = {
              ...formData.metricsConfig,
              color_variant: persistedColor,
            }
          }
        }
      } catch (error) {
        console.error('[TextLabs] Element regeneration preflight failed:', error)
        setGenerationError(
          error instanceof ElementGenerationPreflightError && error.stage === 'theme_metadata'
            ? "Couldn't apply the deck's current theme treatment to this element. The original was left unchanged. Please try again."
            : "Couldn't read this element's current size and position. The original was left unchanged. Please try again.",
        )
        return failureOutcome()
      }

      formData.refine = true
      formData.replaceElementId = refineContext.elementId
      formData.existingElement = formData.existingElement ?? refineContext.existingElement
      formData.count = 1

    }

    // React state updates are async, so keep the refreshed blank snapshot local.
    currentBlankInfo = blankInfo

    // If a blank element exists, its live canvas bounds are authoritative. For
    // text/metric multi-instance generation, preserve the requested count and
    // remap the form's child layout into those live bounds.
    if (blankInfo) {
      const livePosition = {
        start_col: blankInfo.startCol,
        start_row: blankInfo.startRow,
        position_width: blankInfo.width,
        position_height: blankInfo.height,
      }
      const supportsMultipleInstances = formData.componentType === 'TEXT_BOX' || formData.componentType === 'METRICS'
      if (!supportsMultipleInstances) {
        formData.count = 1
      } else if (formData.count > 1) {
        const formElements = 'elements' in formData ? formData.elements : undefined
        if (!formData.positionConfig || !formElements || formElements.length !== formData.count) {
          setGenerationError('The requested multi-element layout is incomplete. The placeholder was left unchanged.')
          return failureOutcome()
        }
        if (formData.componentType === 'METRICS') {
          // The geometry preflight is authoritative. Re-run only the structural
          // 0.2-grid splitter here so Auto responds to a last-second resize;
          // Text Service still owns every content-fit value.
          const liveLayout = resolveMetricsLayout(
            livePosition,
            formData.count,
            formData.metricsLayoutChoice ?? formData.layout,
          )
          if (!liveLayout.viable) {
            setGenerationError('The live placeholder is too small for the requested metric cards. Resize it and try again.')
            return failureOutcome()
          }
          formData.layout = liveLayout.layout
          formData.metricsConfig = { ...formData.metricsConfig, layout: liveLayout.layout }
          formData.elements = liveLayout.boxes.map(grid_position => ({ grid_position }))
        } else {
          formData.elements = remapElementGridPositions(
            formElements,
            formData.positionConfig,
            livePosition,
          )
        }
      }
      formData.themeVariantId = formData.useDeckTheme === true
        ? blankInfo.themeVariantId ?? null
        : null
      formData.themeBindings = formData.useDeckTheme === true
        ? blankInfo.themeBindings ?? null
        : null
      if (explicitManualPosition) {
        resolvedManualPosition = overlayManualGeometryOnLive(
          livePosition,
          explicitManualPosition,
          uiManualGeometry,
        )
        if (!validateManualGeometryBox(resolvedManualPosition)) {
          setGenerationError(manualGeometryErrorMessage)
          return failureOutcome()
        }
      }
      const preserveRatio = Boolean(!uiManualGeometry || uiManualGeometry.aspectRatioPreset)
      applyPositionToFormData(
        formData,
        resolvedManualPosition ?? {
          ...livePosition,
          auto_position: false,
        },
        formData.slotKind !== 'accessory',
        explicitManualPosition
          ? { preserveSelectedAspectRatio: preserveRatio, syncManualGeometry: true }
          : undefined,
      )
    }

    if (explicitManualPosition && !refineContext && !blankInfo) {
      const directPosition = uiManualGeometry
        ? overlayManualGeometryOnLive(uiManualGeometry.openingPosition, explicitManualPosition, uiManualGeometry)
        : explicitManualPosition
      if (!validateManualGeometryBox(directPosition)) {
        setGenerationError(manualGeometryErrorMessage)
        return failureOutcome()
      }
      resolvedManualPosition = directPosition
      const preserveRatio = Boolean(!uiManualGeometry || uiManualGeometry.aspectRatioPreset)
      applyPositionToFormData(
        formData,
        directPosition,
        formData.slotKind !== 'accessory',
        { preserveSelectedAspectRatio: preserveRatio, syncManualGeometry: true },
      )
    }

    // Enforce minimum card geometry for every Metrics request, including a
    // single card and requests without a tracked blank placeholder. The live
    // blank bounds above have already replaced the form snapshot when present.
    if (formData.componentType === 'METRICS' && formData.positionConfig) {
      const metricsLayout = resolveMetricsLayout(
        formData.positionConfig,
        formData.count,
        formData.metricsLayoutChoice ?? formData.layout,
      )
      if (!metricsLayout.viable) {
        setGenerationError('The live placeholder is too small for the requested metric cards. Resize it and try again.')
        return failureOutcome()
      }
    }

    const generationSlideIndex = invocation?.slideIndex
      ?? blankInfo?.slideIndex
      ?? refineContext?.slideIndex
      ?? getCurrentSlideIndex?.()
      ?? currentSlideIndex
    formData.slideIndex = generationSlideIndex

    const nonResearchVisual = isNonResearchVisualElement(
      formData.componentType,
      formData.slotKind,
      formData.accessoryType,
    )
    const effectiveResearchSessionId = researchSessionId
      ?? refineContext?.research.session_id
      ?? null
    const effectiveResearchStoreName = researchStoreName
      ?? refineContext?.research.store_name
      ?? null
    const diagramCodeDoesNotResearch = formData.componentType === 'CODE_DISPLAY'
    const researchDisabled = nonResearchVisual || diagramCodeDoesNotResearch
    const effectiveResearchMode: ElementResearchMode = researchDisabled
      ? 'off'
      : generationPanel.researchMode
    const researchPolicy = researchDisabled
      ? null
      : buildElementResearchPolicy({
          mode: effectiveResearchMode,
          selection: {
            web: generationPanel.researchWeb,
            uploadedDocuments: generationPanel.researchUploadedDocs,
            knowledgeGraph: generationPanel.researchKnowledgeGraph,
          },
          capabilities: researchCapabilities,
          storeName: effectiveResearchStoreName,
          sessionId: effectiveResearchSessionId,
          userId: researchUserId,
        })
    if (!researchDisabled && effectiveResearchMode === 'on' && researchPolicy && !hasSelectedElementResearchSource(researchPolicy)) {
      setGenerationError(
        'Research is on, but no available source is selected. Enable Web Search or configure Uploaded Documents or Knowledge Graph.',
      )
      return failureOutcome()
    }
    if (researchPolicy) formData.research = researchPolicy
    else delete formData.research

    if (!generationLayoutServiceApis?.sendElementCommand) {
      setGenerationError('The presentation viewer is unavailable, so live slide context could not be read.')
      return failureOutcome()
    }
    const deckReference = deckContext ?? refineContext?.deckContext ?? null
    try {
      const contextResponse = await generationLayoutServiceApis.sendElementCommand('getSlideGenerationContext', {
        slideIndex: generationSlideIndex,
        targetElementId: blankId ?? refineContext?.elementId ?? undefined,
      })
      const liveSlide = parseSlideGenerationContext(contextResponse, generationSlideIndex)
      const generationContext = buildElementGenerationContext(
        formData.prompt,
        formData.componentType,
        liveSlide,
        deckReference,
      )
      formData.generationContext = generationContext
      formData.slideContext = generationContext.reference_context.slide ?? null
      formData.deckContext = generationContext.reference_context.deck ?? null
    } catch (error) {
      // Slide/deck context improves relevance but is reference material, not
      // generation intent. Never substitute a stale Director plan by index;
      // continue with the exact prompt and an explicit degraded-context marker.
      console.warn('[TextLabs] Live slide context unavailable; continuing prompt-first:', error)
      const generationContext = buildElementGenerationContext(
        formData.prompt,
        formData.componentType,
        {
          slide_index: generationSlideIndex,
          context_status: 'unavailable',
          elements: [],
        },
        deckReference,
      )
      formData.generationContext = generationContext
      formData.slideContext = generationContext.reference_context.slide ?? null
      formData.deckContext = generationContext.reference_context.deck ?? null
    }

    if (
      (formData.componentType === 'TEXT_BOX' || formData.componentType === 'METRICS') &&
      formData.useDeckTheme === true &&
      formData.count > 1 &&
      formData.elements?.length === formData.count &&
      generationLayoutServiceApis?.sendElementCommand
    ) {
      try {
        const assignmentResponse = await generationLayoutServiceApis.sendElementCommand('getElementThemeVariants', {
          componentType: formData.componentType,
          count: formData.count,
          slideIndex: generationSlideIndex,
          seed: [
            formData.presentationId || 'unsaved',
            generationSlideIndex,
            formData.componentType,
            JSON.stringify(formData.elements.map(item => item.grid_position)),
          ].join(':'),
        })
        const assignments = parseElementThemeAssignments(
          assignmentResponse,
          formData.componentType,
          formData.count,
        )
        formData.elements = formData.elements.map((element, index) => ({
          ...element,
          theme_variant_id: assignments[index].themeVariantId,
          theme_bindings: assignments[index].themeBindings,
        }))
      } catch (error) {
        console.error('[TextLabs] Multi-element theme assignments failed:', error)
        setGenerationError(
          "Couldn't assign deterministic deck-theme treatments. No elements were generated; retry when the presentation is available.",
        )
        return failureOutcome()
      }
    }

    if (formData.componentType === 'METRICS') {
      // Persist the same sparse ownership metadata that is sent over the wire.
      // Otherwise a response without bindings metadata could fall back to the
      // pre-request ThemeContract map and silently reattach a manual override.
      formData.themeBindings = detachMetricsOverrideBindings(
        formData.themeBindings,
        formData.metricsConfig,
      )
      formData.elements = formData.elements?.map(element => ({
        ...element,
        theme_bindings: detachMetricsOverrideBindings(
          element.theme_bindings,
          formData.metricsConfig,
        ),
      }))
    }

    if (formData.componentType === 'IMAGE') {
      const imagePreflightError = imageEditPreflightError(
        formData.imageConfig.operation,
        formData.existingElement,
      )
      if (imagePreflightError) {
        setGenerationError(imagePreflightError)
        // The outer finally owns the busy key and generating:false command.
        // Releasing here used to retire cleanup before its image overlay reset.
        if (!immediateFailureFeedbackEnabled) {
          generationPanel.setIsGenerating(false)
          activeGenerationKeysRef.current.delete(generationKey)
        }
        return failureOutcome()
      }
    }

    if (formData.componentType === 'CHART') {
      formData.generationConfig = synchronizeChartPanelGenerationConfig(
        formData.generationConfig as Record<string, unknown> | null | undefined,
        formData,
      )
    }

    const preflightTargetError = generationTargetError()
    if (preflightTargetError) {
      setGenerationError(preflightTargetError)
      return failureOutcome()
    }

    // Structured planning and creative rendering are internal Text Labs work
    // and can exceed the short no-research timeout without invoking Researcher.
    const elementWait90Enabled = isElementWait90Enabled()
    const generationTimeoutMs = resolveElementGenerationTimeoutMs(
      formData.componentType,
      effectiveResearchMode,
    )
    const controller = new AbortController()
    const browserDeadlineAtMs = Date.now() + generationTimeoutMs
    let waitSettled = false
    let abortReason: 'timeout' | 'manual' | 'owner_change' | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    let stillWaitingTimerId: ReturnType<typeof setTimeout> | null = null
    let waitEntry: { epoch: number; abortForOwnerChange: () => void } | null = null
    const clearWaitTimers = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
        timeoutId = null
      }
      if (stillWaitingTimerId !== null) {
        clearTimeout(stillWaitingTimerId)
        stillWaitingTimerId = null
      }
      if (waitEntry) {
        activeElementWaitEntriesRef.current.delete(waitEntry)
        waitEntry = null
      }
    }
    timeoutId = setTimeout(
      () => {
        timeoutId = null
        if (waitSettled || controller.signal.aborted) return
        if (elementWait90Enabled && !presentationIsStillAuthoritative()) {
          abortReason = 'owner_change'
          clearWaitTimers()
          controller.abort()
          return
        }
        abortReason = 'timeout'
        clearWaitTimers()
        controller.abort()
      },
      generationTimeoutMs,
    )
    if (elementWait90Enabled) {
      if (generationTimeoutMs > ELEMENT_STILL_WAITING_DELAY_MS) {
        stillWaitingTimerId = setTimeout(() => {
          stillWaitingTimerId = null
          if (waitSettled || controller.signal.aborted) {
            clearWaitTimers()
            return
          }
          if (!presentationIsStillAuthoritative()) {
            if (abortReason === null) abortReason = 'owner_change'
            clearWaitTimers()
            controller.abort()
            return
          }
          if (generationTargetError()) return
          const overlayTargetId = (
            currentBlankId && blankOverlayActive && !blankTrackingWasRemoved
          )
            ? currentBlankId
            : (refineContext && refineOverlayActive)
              ? refineContext.elementId
              : null
          if (overlayTargetId && generationLayoutServiceApis?.sendElementCommand) {
            void generationLayoutServiceApis.sendElementCommand('setElementGenerationState', {
              elementId: overlayTargetId,
              generating: true,
              label: ELEMENT_STILL_WAITING_MESSAGE,
            }).catch(error => {
              console.warn('[TextLabs] Failed to update still-waiting overlay:', error)
            })
          }
          toast({
            title: ELEMENT_STILL_WAITING_MESSAGE,
            description: ELEMENT_STILL_WAITING_DESCRIPTION,
          })
        }, ELEMENT_STILL_WAITING_DELAY_MS)
      }
      waitEntry = {
        epoch: expectedPresentationTarget.epoch,
        abortForOwnerChange: () => {
          if (waitSettled) {
            clearWaitTimers()
            return
          }
          if (abortReason === null && !controller.signal.aborted) {
            abortReason = 'owner_change'
          }
          clearWaitTimers()
          if (!controller.signal.aborted) controller.abort()
        },
      }
      activeElementWaitEntriesRef.current.add(waitEntry)
    }
    let generatedRefineContext: RefineContext | null = null
    const requiresGroundedChartData = formData.componentType === 'CHART'
      && formData.chartConfig.requested_data_source_mode === 'auto'
      && formData.research?.mode === 'on'
    const lifecycleMutationId = createLayoutMutationId(
      refineContext ? `refine:${refineContext.elementId}` : 'generate',
    )
    // IMAGE-PENDING-WRITE begin: the request is about to go out. A hero-background image job stores "pending" on its slide (in the background; the job never waits for it).
    if (STUDIO_IMAGE_PENDING_WRITE_ENABLED && imageJobWritesPending({ componentType: formData.componentType, slotName: formData.slotName })) {
      imagePendingJob = startImagePendingJob(expectedPresentationTarget.presentationId ?? '', generationSlideIndex)
    }
    // IMAGE-PENDING-WRITE end

    try {
      const sessionId = await textLabsSession.ensureSession(controller.signal)
      assertGenerationTargetIsStillAuthoritative()

      let response
      if (formData.componentType === 'INFOGRAPHIC' && formData.referenceImage) {
        response = await generateInfographic(
          sessionId,
          formData.prompt,
          formData.referenceImage,
          formData.infographicConfig as Record<string, unknown>,
          {
            presentationId: formData.presentationId,
            slideIndex: formData.slideIndex,
            useDeckTheme: formData.useDeckTheme,
            themeOverrides: formData.themeOverrides as Record<string, unknown> | null | undefined,
            themeVariantId: formData.themeVariantId,
            themeBindings: formData.themeBindings,
            refine: formData.refine,
            existingElement: formData.existingElement,
            slideContext: formData.slideContext,
            deckContext: formData.deckContext,
            generationContext: formData.generationContext,
          },
          controller.signal,
        )
      } else {
        const { message, options } = buildApiPayload(sessionId, formData)
        let reusedDiagramAttempt = false
        if (isDiagramGenerationType(formData.componentType)) {
          dispatchedDiagramRequestFingerprint = diagramGenerationRequestFingerprint({
            sessionId,
            message,
            options: { ...options },
          })
          const resolvedAttempt = resolveDiagramGenerationAttemptId({
            submitIntent,
            freshAttemptId: freshGenerationAttemptId,
            requestFingerprint: dispatchedDiagramRequestFingerprint,
            retryCandidate,
          })
          reusedDiagramAttempt = resolvedAttempt.reused
          generationAttemptId = resolvedAttempt.attemptId
          formData.generationAttemptId = generationAttemptId
          options.generationAttemptId = generationAttemptId

          // Session creation consumes part of the browser's absolute budget.
          // Propagate only the real remainder and keep a cleanup window in
          // which Text Labs can return/cancel before the browser aborts.
          const backendDeadlineMs = remainingDiagramBackendDeadlineMs(
            browserDeadlineAtMs,
            Date.now(),
          )
          if (backendDeadlineMs === null) {
            if (elementWait90Enabled) abortReason = 'timeout'
            controller.abort()
            throw new DOMException(
              'Insufficient remaining time for diagram generation',
              'AbortError',
            )
          }
          options.deadlineMs = backendDeadlineMs
          // All fallible browser-only preflight has completed and the exact
          // request fingerprint is now frozen. Consume the candidate at the
          // dispatch boundary; an ambiguous failure below republishes it.
          retryCandidateRef.current = null
        }
        // Do not replay /api/chat/message automatically: Auto routing,
        // Researcher, and prompt construction all happen before leaf
        // singleflight. The sole exception is a recovered same-attempt result
        // that explicitly says its terminal model failure needs one fresh run.
        diagramRequestWasDispatched = isDiagramGenerationType(formData.componentType)
        if (diagramRequestWasDispatched) {
          const initialAttemptId = generationAttemptId
          const requestResult = await executeDiagramRequestWithFreshAttemptHandoff({
            submitIntent,
            reusedAttempt: reusedDiagramAttempt,
            initialAttemptId,
            freshAttemptId: freshGenerationAttemptId,
            registry: freshDiagramAttemptHandoffsRef.current,
            resolveFreshBackendDeadlineMs: () => (
              diagramBackendDeadlineBudgetMs(
                browserDeadlineAtMs,
                Date.now(),
              )
            ),
            send: async (attemptId, freshBackendDeadlineMs) => {
              // The handoff may dispatch after the initial response settles.
              // Recheck its captured Studio owner before every service send.
              if (studio) assertGenerationTargetIsStillAuthoritative()
              generationAttemptId = attemptId
              formData.generationAttemptId = attemptId
              options.generationAttemptId = attemptId
              if (attemptId !== initialAttemptId) {
                if (freshBackendDeadlineMs === undefined) {
                  if (elementWait90Enabled) abortReason = 'timeout'
                  throw new DOMException(
                    'Insufficient remaining time for fresh diagram recovery',
                    'AbortError',
                  )
                }
                options.deadlineMs = freshBackendDeadlineMs
              }
              try {
                const result = await sendTextLabsMessage(
                  sessionId,
                  message,
                  options,
                  controller.signal,
                )
                if (studio) assertGenerationTargetIsStillAuthoritative()
                return result
              } catch (error) {
                // A retired failure cannot grant a fresh recovery attempt.
                if (studio) assertGenerationTargetIsStillAuthoritative()
                throw error
              }
            },
            onFreshAttempt: attemptId => {
              if (studio && !presentationIsStillAuthoritative()) return
              generationAttemptId = attemptId
              formData.generationAttemptId = attemptId
              options.generationAttemptId = attemptId
            },
            onDecision: decision => {
              console.info(
                '[TextLabs] Diagram fresh-attempt decision',
                {
                  submitIntentIsRetry: decision.submitIntentIsRetry,
                  reusedAttempt: decision.reusedAttempt,
                  retryStrategy: decision.retryStrategy,
                  policyEligible: decision.policyEligible,
                  existingHandoff: decision.existingHandoff,
                  registryCapacityAvailable: decision.registryCapacityAvailable,
                  backendBudgetMs: decision.backendBudgetMs,
                  freshAttemptStarted: decision.freshAttemptStarted,
                  freshAttemptJoined: decision.freshAttemptJoined,
                },
              )
            },
          })
          if (studio) assertGenerationTargetIsStillAuthoritative()
          generationAttemptId = requestResult.attemptId
          formData.generationAttemptId = generationAttemptId
          options.generationAttemptId = generationAttemptId
          response = requestResult.response
        } else {
          response = await sendTextLabsMessage(sessionId, message, options, controller.signal)
        }
      }

      if (elementWait90Enabled) {
        waitSettled = true
        clearWaitTimers()
      }

      if (response.error) {
        throw new Error(
          requiresGroundedChartData
            ? researchedChartRecoveryMessage(response.error)
            : response.error,
        )
      }
      assertGenerationTargetIsStillAuthoritative()

      const elements = response.elements || (response.element ? [response.element] : [])

      if (elements.length === 0) {
        throw new Error(
          requiresGroundedChartData
            ? researchedChartRecoveryMessage(response.message || 'No valid source-backed dataset was returned.')
            : 'No elements returned from API',
        )
      }

      // Insert each element into the canvas
      const effectiveSlideIndex = generationSlideIndex
      const formElements = 'elements' in formData ? formData.elements : undefined
      const manuallyPositionedChart = formData.componentType === 'CHART'
        && formData.positionConfig?.auto_position === false
      const authoritativeGridPosition = manuallyPositionedChart && formData.positionConfig ? {
        start_col: formData.positionConfig.start_col,
        start_row: formData.positionConfig.start_row,
        position_width: formData.positionConfig.position_width,
        position_height: formData.positionConfig.position_height,
      } : explicitManualPosition && resolvedManualPosition && elements.length === 1 ? {
        start_col: resolvedManualPosition.start_col,
        start_row: resolvedManualPosition.start_row,
        position_width: resolvedManualPosition.position_width,
        position_height: resolvedManualPosition.position_height,
      } : currentBlankInfo && formData.count <= 1 ? {
        start_col: currentBlankInfo.startCol,
        start_row: currentBlankInfo.startRow,
        position_width: currentBlankInfo.width,
        position_height: currentBlankInfo.height,
      } : refineContext && formData.positionConfig ? {
        start_col: formData.positionConfig.start_col,
        start_row: formData.positionConfig.start_row,
        position_width: formData.positionConfig.position_width,
        position_height: formData.positionConfig.position_height,
      } : undefined
      for (const [index, element] of elements.entries()) {
        assertGenerationTargetIsStillAuthoritative()
        // A typed family with several cards comes back as ONE element (Text Labs !84): it belongs
        // over the whole panel area, not in the first box's cell (request fidelity flag).
        const fallbackGridPosition = formData.componentType === 'TEXT_BOX'
          && formData.cardsInOneElement
          && elements.length === 1
          && formData.positionConfig
          ? {
              start_col: formData.positionConfig.start_col,
              start_row: formData.positionConfig.start_row,
              position_width: formData.positionConfig.position_width,
              position_height: formData.positionConfig.position_height,
            }
          : formElements?.[index]?.grid_position
        const existingThemeVariantId = refineContext
          ? (formData.existingElement?.theme_variant_id as string | null | undefined)
          : null
        const existingThemeBindings = refineContext
          ? (formData.existingElement?.theme_bindings as Record<string, string> | null | undefined)
          : null
        const requestedElementTheme = formElements?.[index]
        const resolvedTheme = resolveElementThemeMetadata(element, {
          themeVariantId: requestedElementTheme?.theme_variant_id
            ?? formData.themeVariantId
            ?? existingThemeVariantId,
          themeBindings: requestedElementTheme?.theme_bindings
            ?? formData.themeBindings
            ?? existingThemeBindings,
        })
        const returnedGenerationConfig = element.generation_config
          ?? element.generationConfig
          ?? element.metadata?.generation_config
          ?? element.metadata?.generationConfig
          ?? response.generation_config
          ?? response.generationConfig
          ?? null
        const resolvedChartMetadata = formData.componentType === 'CHART'
          ? element.resolved_chart_metadata
            ?? element.metadata?.resolved_chart_metadata
            ?? response.resolved_chart_metadata
            ?? null
          : null
        const effectiveGenerationConfig = formData.componentType === 'CHART'
          ? mergeChartPanelGenerationConfig(
              formData.generationConfig,
              returnedGenerationConfig,
              resolvedChartMetadata,
            )
          : returnedGenerationConfig ?? formData.generationConfig ?? null
        let elementWithPosition: Parameters<typeof buildInsertionParams>[1] = {
          ...element,
          semantic_role: formData.componentType === 'TEXT_BOX' && formData.slotKind === 'accessory'
            ? null
            : element.semantic_role ?? (formData.componentType === 'TEXT_BOX' ? formData.semanticRole : null),
          slot_name: element.slot_name ?? (formData.componentType === 'TEXT_BOX' ? formData.slotName : null),
          slot_kind: element.slot_kind ?? (formData.componentType === 'TEXT_BOX' ? formData.slotKind : null),
          accessory_type: element.accessory_type ?? (formData.componentType === 'TEXT_BOX' ? formData.accessoryType : null),
          // COMPOSE returns an aggregate compatibility list plus a per-box
          // subset. Never attach the aggregate to every metric card.
          citations_used: element.citations_used ?? (
            formData.componentType === 'METRICS' && elements.length > 1
              ? null
              : response.citations_used ?? null
          ),
          research_provenance: element.research_provenance ?? response.research_provenance ?? null,
          source_provenance: element.source_provenance ?? response.source_provenance ?? null,
          source_citation: element.source_citation ?? response.source_citation ?? null,
          requested_data_source_mode: formData.componentType === 'CHART'
            ? formData.chartConfig.requested_data_source_mode
            : null,
          resolved_chart_metadata: resolvedChartMetadata,
          generation_config: effectiveGenerationConfig,
          resolved_geometry: element.resolved_geometry ?? response.resolved_geometry ?? null,
          platinum_profile: element.platinum_profile ?? response.platinum_profile ?? null,
          resolved_metrics_profile: element.resolved_metrics_profile ?? (
            elements.length === 1 ? response.resolved_metrics_profile ?? null : null
          ),
          generationConfig: effectiveGenerationConfig,
          theme_variant_id: resolvedTheme.themeVariantId,
          theme_bindings: resolvedTheme.themeBindings,
          // Ownership describes the newly returned HTML. Never carry the
          // previous element's owner or infer it from component type.
          style_owner: responseStyleOwner(element),
          // Variant provenance belongs to the assignment workflow and remains
          // stable across refinement/replacement.
          theme_variant_source: parseThemeVariantSource(refineContext?.themeVariantSource)
            ?? parseThemeVariantSource((element as any).theme_variant_source)
            ?? parseThemeVariantSource((element as any).themeVariantSource)
            ?? parseThemeVariantSource((element as any).metadata?.theme_variant_source)
            ?? parseThemeVariantSource((element as any).metadata?.themeVariantSource)
            ?? 'element_generation',
        }
        if (authoritativeGridPosition && !(explicitManualPosition && elements.length > 1)) {
          elementWithPosition = { ...elementWithPosition, grid_position: authoritativeGridPosition }
        } else if (fallbackGridPosition && !(element as any).grid_position) {
          elementWithPosition = { ...elementWithPosition, grid_position: fallbackGridPosition }
        }
        // R14: a Creative infographic with a recognised stage list comes back with `caption_row`. Applied: the picture goes to its
        // own (shrunk) box and the names go in a sibling text element under it. Skipped or absent: the picture is inserted as today.
        // Everything is decided here, on the element handed to buildInsertionParams, so the insertion block below stays as it was.
        const captionRead = INFOGRAPHIC_CAPTION_ROW_ENABLED
          && formData.componentType === 'INFOGRAPHIC'
          && elements.length === 1
          && Boolean(element.image_data_url || element.image_url)
          ? readCaptionRow(element)
          : null
        const captionPlan = captionRead?.kind === 'applied' ? captionRead.plan : null
        let captionInsertParams: Record<string, unknown> | null = null
        if (captionPlan) {
          const planMatchesArea = !captionedInfographicPlan || (
            Math.abs(captionPlan.area.start_col - captionedInfographicPlan.area.start_col) < 0.0001
            && Math.abs(captionPlan.area.start_row - captionedInfographicPlan.area.start_row) < 0.0001
            && Math.abs(captionPlan.area.position_width - captionedInfographicPlan.area.position_width) < 0.0001
            && Math.abs(captionPlan.area.position_height - captionedInfographicPlan.area.position_height) < 0.0001
          )
          const planMatchesImageHeight = !captionedInfographicPlan?.exactImageHeight
            || Math.abs(captionPlan.imagePosition.position_height - captionedInfographicPlan.imagePosition.position_height) < 0.0001
          const effectiveCaptionPlan = (manualGeometryEnabled && captionedInfographicPlan && (!planMatchesArea || !planMatchesImageHeight))
            ? {
                ...captionPlan,
                area: captionedInfographicPlan.area,
                imagePosition: captionedInfographicPlan.imagePosition,
                captionPosition: captionedInfographicPlan.captionPosition,
                summary: captionedInfographicPlan.updatedSummary,
              }
            : captionPlan
          const captionParams = buildInsertionParams(
            'TEXT_BOX',
            captionRowElementForInsertion(effectiveCaptionPlan),
            undefined,
            CAPTION_ROW_PADDING,
            (formData.z_index ?? getDefaultSize('INFOGRAPHIC').zIndex) + 1,
            effectiveSlideIndex,
          ).params
          // Layout names an inserted text box after `id` (it ignores `elementId`) and the picture is saved before the row exists,
          // so the row is given its id up front: the link saved with the picture must be the id Layout will really use.
          const captionElementId = String(captionParams.elementId)
          captionInsertParams = { ...captionParams, id: captionElementId }
          // The link is persisted next to the picture's generationConfig (the part of the element Layout stores and returns).
          const linkedConfig = (manualGeometryEnabled && captionedInfographicPlan)
            ? withUpdatedCaptionSummary(effectiveGenerationConfig, captionElementId, effectiveCaptionPlan.summary)
            : withCaptionLink(effectiveGenerationConfig, captionElementId, effectiveCaptionPlan.summary)
          elementWithPosition = {
            ...elementWithPosition,
            grid_position: effectiveCaptionPlan.imagePosition,
            generation_config: linkedConfig,
            generationConfig: linkedConfig,
            captionElementId,
          }
        } else if (captionRead) {
          const skipNotice = captionRowSkipNotice(captionRead, response.warnings)
          if (skipNotice) captionNotices.push(skipNotice)
        } else if (
          (captionRefineState?.operation === 'edit' && captionRefineState.captionElementId)
          || (manualGeometryEnabled && !INFOGRAPHIC_CAPTION_ROW_ENABLED && captionedInfographicPlan && captionRefineState?.captionElementId)
        ) {
          // An edit keeps the caption row; the replacement picture must still point at it.
          const carriedConfig = (manualGeometryEnabled && captionedInfographicPlan)
            ? withUpdatedCaptionSummary(
                effectiveGenerationConfig,
                captionRefineState.captionElementId,
                captionedInfographicPlan.updatedSummary,
              )
            : carryCaptionLink(effectiveGenerationConfig, captionRefineState)
          elementWithPosition = {
            ...elementWithPosition,
            ...(manualGeometryEnabled && captionedInfographicPlan
              ? { grid_position: captionedInfographicPlan.imagePosition }
              : {}),
            generation_config: carriedConfig as typeof effectiveGenerationConfig,
            generationConfig: carriedConfig as typeof effectiveGenerationConfig,
            captionElementId: captionRefineState.captionElementId,
          }
        }
        const insertionComponentType = formData.slotKind === 'accessory'
          ? element.component_type
          : refineContext?.elementType ?? element.component_type
        const { method, params } = buildInsertionParams(
          insertionComponentType,
          elementWithPosition,
          formData.positionConfig,
          formData.paddingConfig,
          formData.z_index,
          effectiveSlideIndex
        )
        if (CHAT_ADD_STACKING_ENABLED && invocation?.kind === 'chat-add') { const stackedZIndex = chatAddStackedZIndex(formData.componentType); if (stackedZIndex !== null) params.zIndex = stackedZIndex } // CHAT-ADD-STACKING: a chat add lands at the z the Element panel's own add of this type starts at (not the directive's z 1, under the slide's content)
        if (studio && insertionComponentType === 'METRICS') {
          params.generationConfig = normalizeMetricsCardRefineGenerationConfig(params.generationConfig, 'METRICS')
        }
        const semanticUpsertParams = buildSemanticUpsertParams(
          params,
          effectiveSlideIndex,
          refineContext?.elementId,
        )
        const citationsUsed = Array.isArray(params.citationsUsed) ? params.citationsUsed : []
        const usesCitedUpsert = insertionComponentType === 'TABLE' || (
          insertionComponentType === 'METRICS'
          && (citationsUsed.length > 0 || Boolean(refineContext))
        )
        const citedUpsertParams = usesCitedUpsert
          ? {
              componentType: params.componentType,
              elementId: params.elementId,
              replacesElementId: index === 0 ? refineContext?.elementId : undefined,
              slideIndex: effectiveSlideIndex,
              content: params.content,
              geometry: {
                gridRow: params.gridRow,
                gridColumn: params.gridColumn,
                positionWidth: params.positionWidth,
                positionHeight: params.positionHeight,
              },
              citationsUsed,
              metadata: {
                researchProvenance: params.researchProvenance,
                styleOwner: params.styleOwner,
                themeVariantId: params.themeVariantId,
                themeBindings: params.themeBindings,
                themeVariantSource: params.themeVariantSource,
                resolvedMetricsProfile: params.resolvedMetricsProfile,
                metricsColorVariant: params.metricsColorVariant,
                resolvedTableProfile: params.resolvedTableProfile,
                generationConfig: params.generationConfig,
              },
            }
          : null
        const insertionAction = citedUpsertParams
          ? 'upsertCitedElement'
          : semanticUpsertParams ? 'upsertSemanticElement'
          : method === 'insertElement' ? 'insertTextBox' : method
        if (CHAT_STALE_VIEWER_GUARD_ENABLED && invocation?.kind === 'chat-add') await confirmChatDeckUnchanged() // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: a deck whose slides have no ids is proved against Layout's signature again right before the insert (the guard's reload proved it before the generation); changed: the add stops here, nothing inserted
        if (CHAT_ADD_TARGETED_SAVE_ENABLED && invocation?.kind === 'chat-add') { // CHAT-ADD-TARGETED: hold the slide's change marks so this insert schedules no whole-deck autosave
          chatAddScope = await openChatAddScope({ // CHAT-ADD-TARGETED
            slideIndex: effectiveSlideIndex, insertAction: insertionAction, sendElement: generationLayoutServiceApis.sendElementCommand, // CHAT-ADD-TARGETED
            sendTextBox: layoutServiceApis?.sendTextBoxCommand ?? null, owns: presentationIsStillAuthoritative, // CHAT-ADD-TARGETED
            report: note => console.info('[TextLabs] Chat add saved:', note.saved === 'targeted' ? 'only the new element' : `by the editor's autosave (${note.reason})`), // CHAT-ADD-TARGETED
          }) // CHAT-ADD-TARGETED
        } // CHAT-ADD-TARGETED
        if (CHAT_STALE_VIEWER_GUARD_ENABLED && invocation?.kind === 'chat-add') staleGuardWatch = watchViewerSave() // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: opened right before the insert, so only this change's acknowledgement counts
        const insertResponse = await sendLayoutMutationWithReconciliation(
          generationLayoutServiceApis.sendElementCommand,
          insertionAction,
          (citedUpsertParams ?? semanticUpsertParams ?? params) as Record<string, unknown>,
          `${lifecycleMutationId}:insert:${index}`,
        )
        assertLayoutCommandSucceeded(
          insertResponse,
          usesCitedUpsert
            ? 'Cited element upsert'
            : semanticUpsertParams ? 'Semantic element upsert' : 'Element insertion',
        )
        if ((semanticUpsertParams || usesCitedUpsert) && refineContext && index === 0) refineElementDeleted = true
        const insertedElementId = typeof insertResponse?.elementId === 'string'
          ? insertResponse.elementId
          : null
        if (!insertedElementId?.trim()) {
          throw new LayoutMutationAmbiguousError('Element insertion was acknowledged without an element identity. Reload the slide before trying again.')
        }
        // Layout replaces charts in place when Analytics/Text Labs preserve
        // the existing element ID. Do not run generic refinement cleanup on
        // the newly replaced chart.
        if (
          refineContext &&
          method === 'insertChart' &&
          insertedElementId === refineContext.elementId
        ) {
          refineElementDeleted = true
        }
        if (insertedElementId) {
          insertedElementIds.push(insertedElementId)
          const storedOnItsOwn = chatAddScope !== null // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: the targeted save is in use (its commit below confirms the element is stored, or throws); this line reads the targeted add's variable, so that change's strip takes it out too
          if (chatAddScope) { const scope = chatAddScope; chatAddScope = null; try { await scope.finish(insertedElementId) } catch (error) { if (scope.removed) insertedElementIds.pop(); throw error } } // CHAT-ADD-TARGETED: save only this element; when it is not stored it is taken off the slide again (else the rollback below removes it)
          if (staleGuardWatch) { const watch = staleGuardWatch; staleGuardWatch = null; await requireChatAddSaved(watch, { storedOnItsOwn }) } // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: "Done" only once the element is stored; else the add throws (the rollback below removes it) and the result is failed; uses the line above, so the targeted add's strip takes it out too
          if (!invocation && (!studio || presentationIsStillAuthoritative())) generationPanel.rememberDraftForElement(insertedElementId, formData,
            studio && insertionComponentType === 'METRICS'
              ? { elementId: insertedElementId, elementType: 'METRICS' }
              : undefined)
          if (!generatedRefineContext) {
            const generatedContent = (
              params.content
              ?? params.htmlContent
              ?? params.chartHtml
              ?? params.imageUrl
              ?? ''
            )
            const generatedConfig = normalizeMetricsCardRefineGenerationConfig(
              resolveRefineGenerationConfig(params.generationConfig, formData.generationConfig),
              studio && insertionComponentType === 'METRICS' ? 'METRICS' : '',
            )
            const generatedGridPosition = gridPositionFromInsertionParams(params)
            const generatedComponentType = normalizeSemanticComponentType(formData.componentType)
              ?? (formData.componentType as TextLabsComponentType)
            const generatedDiagramSubtype = normalizePersistedDiagramSubtype(
              generatedConfig?.resolved_type,
            ) ?? normalizePersistedDiagramSubtype(
              generatedConfig?.diagram_type,
            ) ?? (
              typeof params.diagramSubtype === 'string'
                ? normalizePersistedDiagramSubtype(params.diagramSubtype)
                : null
            )
            const generatedResearchProvenance = params.researchProvenance
              && typeof params.researchProvenance === 'object'
              && !Array.isArray(params.researchProvenance)
              ? params.researchProvenance as Record<string, unknown>
              : null
            const generatedZIndex = typeof params.zIndex === 'number' && Number.isFinite(params.zIndex)
              ? params.zIndex
              : typeof formData.z_index === 'number' && Number.isFinite(formData.z_index)
                ? formData.z_index
                : null
            const generatedChartData = chartRefinementDataSnapshot(
              generatedComponentType,
              params as Record<string, unknown>,
            )
            const generatedChartMetadata = generatedComponentType === 'CHART'
              && resolvedChartMetadata
              && typeof resolvedChartMetadata === 'object'
              && !Array.isArray(resolvedChartMetadata)
              ? resolvedChartMetadata as unknown as Record<string, unknown>
              : null
            const generatedProperties = params.structuredPlan
              || Object.keys(generatedChartData).length > 0
              || generatedChartMetadata
              ? {
                  ...generatedChartData,
                  ...(generatedChartMetadata
                    ? {
                        resolved_chart_metadata: generatedChartMetadata,
                        resolvedChartMetadata: generatedChartMetadata,
                      }
                    : {}),
                  ...(params.structuredPlan
                    ? { structuredPlan: params.structuredPlan }
                    : {}),
                }
              : undefined
            generatedRefineContext = {
              elementId: insertedElementId,
              elementType: generatedComponentType,
              slideIndex: effectiveSlideIndex,
              gridPosition: generatedGridPosition,
              themeVariantId: typeof params.themeVariantId === 'string' ? params.themeVariantId : null,
              themeBindings: params.themeBindings && typeof params.themeBindings === 'object'
                ? params.themeBindings as Record<string, string>
                : null,
              styleOwner: typeof params.styleOwner === 'string' ? params.styleOwner : null,
              themeVariantSource: typeof params.themeVariantSource === 'string' ? params.themeVariantSource : null,
              semanticRole: typeof params.semanticRole === 'string' ? params.semanticRole as RefineContext['semanticRole'] : null,
              slotName: typeof params.slotName === 'string' ? params.slotName : null,
              slotKind: typeof params.slotKind === 'string' ? params.slotKind as RefineContext['slotKind'] : null,
              accessoryType: typeof params.accessoryType === 'string' ? params.accessoryType : null,
              generationConfig: generatedConfig,
              citationsUsed,
              metricsColorVariant: typeof params.metricsColorVariant === 'string' ? params.metricsColorVariant : null,
              researchProvenance: generatedResearchProvenance,
              diagramSubtype: generatedDiagramSubtype,
              zIndex: generatedZIndex,
              existingElement: {
                element_id: insertedElementId,
                component_type: generatedComponentType,
                renderer_type: params.componentType,
                theme_variant_id: typeof params.themeVariantId === 'string' ? params.themeVariantId : null,
                theme_bindings: params.themeBindings && typeof params.themeBindings === 'object'
                  ? params.themeBindings as Record<string, string>
                  : null,
                style_owner: typeof params.styleOwner === 'string' ? params.styleOwner : null,
                theme_variant_source: typeof params.themeVariantSource === 'string' ? params.themeVariantSource : null,
                semantic_role: typeof params.semanticRole === 'string' ? params.semanticRole : null,
                slot_name: typeof params.slotName === 'string' ? params.slotName : null,
                slot_kind: typeof params.slotKind === 'string' ? params.slotKind : null,
                accessory_type: typeof params.accessoryType === 'string' ? params.accessoryType : null,
                generation_config: generatedConfig,
                citations_used: citationsUsed,
                source_provenance: params.sourceProvenance ?? null,
                source_citation: params.sourceCitation ?? null,
                requested_data_source_mode: params.requestedDataSourceMode ?? null,
                resolved_chart_metadata: generatedChartMetadata,
                chart_title: generatedChartMetadata?.title ?? null,
                x_axis_label: generatedChartMetadata?.x_axis ?? null,
                y_axis_label: generatedChartMetadata?.y_axis ?? null,
                metrics_color_variant: typeof params.metricsColorVariant === 'string' ? params.metricsColorVariant : null,
                research_provenance: generatedResearchProvenance,
                diagram_subtype: generatedDiagramSubtype,
                z_index: generatedZIndex,
                ...generatedChartData,
                properties: generatedProperties,
                content: generatedContent,
                grid_position: generatedGridPosition,
              },
              slideContext: formData.slideContext && typeof formData.slideContext === 'object'
                ? formData.slideContext as Record<string, unknown>
                : null,
              deckContext: formData.deckContext && typeof formData.deckContext === 'object'
                ? formData.deckContext as Record<string, unknown>
                : deckContext ?? null,
              research: {
                store_name: researchDisabled ? null : effectiveResearchStoreName,
                session_id: researchDisabled ? null : effectiveResearchSessionId,
              },
            }
          }
        }
        if (captionInsertParams && method === 'insertImage') {
          // R14: the caption row goes in right after its picture. If it cannot be added the picture stays and the user is told;
          // if the picture could not be inserted we never get here and nothing is inserted.
          try {
            assertGenerationTargetIsStillAuthoritative()
            const captionResponse = await sendLayoutMutationWithReconciliation(
              generationLayoutServiceApis.sendElementCommand,
              'insertTextBox',
              captionInsertParams,
              `${lifecycleMutationId}:insert-caption:${index}`,
            )
            const insertedCaptionId = typeof captionResponse?.elementId === 'string'
              ? captionResponse.elementId.trim()
              : ''
            if (!insertedCaptionId) {
              throw new LayoutMutationAmbiguousError('The stage-name row was acknowledged without an element identity. Reload the slide to check it.')
            }
            insertedElementIds.push(insertedCaptionId)
            captionRowInserted = true
          } catch (captionError) {
            if (generationTargetError()) throw captionError
            captionRowInsertFailed = true
            console.error('[TextLabs] Caption row insertion failed:', captionError)
            captionNotices.push(
              `The stage-name row could not be added under the picture: ${captionError instanceof Error ? captionError.message : 'unknown error'}`,
            )
          }
        }
      }
      assertGenerationTargetIsStillAuthoritative()

      // Create-first replacement: preserve the original placeholder until
      // every generated element has been acknowledged by Layout. A failed
      // insertion therefore leaves the authoritative original recoverable.
      if (
        currentBlankId
        && generationLayoutServiceApis?.sendElementCommand
        && !insertedElementIds.includes(currentBlankId)
      ) {
        try {
          const deleteResponse = await sendLayoutMutationWithReconciliation(
            generationLayoutServiceApis.sendElementCommand,
            'deleteElement',
            { elementId: currentBlankId },
            `${lifecycleMutationId}:delete-placeholder-after-insert`,
          )
          assertLayoutCommandSucceeded(
            deleteResponse,
            'Original placeholder deletion',
          )
          blankElements.removeElement(currentBlankId)
          blankTrackingWasRemoved = true
          blankOverlayActive = false
        } catch (deleteError) {
          if (layoutMutationStateIsAmbiguous(deleteError)) {
            // The placeholder may already be gone. Keep the inserted content
            // and let reload reconcile the saved slide; rolling it back could
            // otherwise leave the user with neither copy.
            insertedElementIds.length = 0
          }
          throw deleteError
        }
      }

      if (refineContext && !refineElementDeleted && generationLayoutServiceApis?.sendElementCommand) {
        try {
          assertGenerationTargetIsStillAuthoritative()
          const deleteResponse = await sendLayoutMutationWithReconciliation(
            generationLayoutServiceApis.sendElementCommand,
            'deleteElement',
            { elementId: refineContext.elementId },
            `${lifecycleMutationId}:delete-original`,
          )
          assertLayoutCommandSucceeded(deleteResponse, 'Original element deletion')
          refineElementDeleted = true
        } catch (deleteError) {
          if (!presentationIsStillAuthoritative()) {
            // The command API may now point at another viewer. Leave both old
            // presentation copies recoverable instead of issuing rollback
            // mutations against an unrelated presentation.
            insertedElementIds.length = 0
            throw new Error(PRESENTATION_CHANGED_DURING_GENERATION, { cause: deleteError })
          }
          if (layoutMutationStateIsAmbiguous(deleteError)) {
            // The original may already be gone. Do not roll back the new copy
            // while deletion state is unknown, or a lost receipt could erase
            // both elements.
            insertedElementIds.length = 0
            throw deleteError
          }
          publishImmediateFailure('The original could not be replaced.')
          const rollbackResults = await Promise.allSettled(
            insertedElementIds.map((elementId, index) => {
              assertFailureRecoveryIsCurrent()
              return sendLayoutMutationWithReconciliation(
                generationLayoutServiceApis.sendElementCommand,
                'deleteElement',
                { elementId },
                `${lifecycleMutationId}:rollback-original-delete:${index}`,
              )
            }),
          )
          const rollbackFailed = rollbackResults.some(result => (
            result.status === 'rejected' || !layoutCommandSucceeded(result.value)
          ))
          insertedElementIds.length = 0
          throw new Error(
            rollbackFailed
              ? 'The original could not be replaced and the generated copy could not be fully rolled back. Reload the slide before trying again.'
              : 'The original could not be replaced. The generated copy was removed and your original was left unchanged.',
            { cause: deleteError },
          )
        }
      }

      // R14: a variation replaces the whole pair. The previous caption row goes once the new picture is in and the old one is gone.
      // If the new row could not be inserted the old one stays: never delete the only copy of the user's stage names.
      if (
        INFOGRAPHIC_CAPTION_ROW_ENABLED
        && captionRefineState?.operation === 'variation'
        && captionRefineState.captionElementId
        && refineElementDeleted
        && !captionRowInsertFailed
        && generationLayoutServiceApis?.sendElementCommand
      ) {
        try {
          assertGenerationTargetIsStillAuthoritative()
          await sendLayoutMutationWithReconciliation(
            generationLayoutServiceApis.sendElementCommand,
            'deleteElement',
            { elementId: captionRefineState.captionElementId },
            `${lifecycleMutationId}:delete-previous-caption`,
          )
          if (!captionRowInserted) {
            captionNotices.push('The previous stage-name row was removed because this variation has no stage names for it.')
          }
        } catch (previousCaptionError) {
          if (generationTargetError()) throw previousCaptionError
          // A row the user already deleted is simply gone.
          if (!(previousCaptionError instanceof Error && /not found/i.test(previousCaptionError.message))) {
            console.warn('[TextLabs] Previous caption row could not be removed:', previousCaptionError)
            captionNotices.push('The previous stage-name row could not be removed; delete it by hand.')
          }
        }
      } else if (
        manualGeometryEnabled
        && captionedInfographicPlan
        && captionedInfographicPlan.hasGeometryChange
        && captionRefineState?.captionElementId
        && (captionRefineState.operation === 'edit' || !INFOGRAPHIC_CAPTION_ROW_ENABLED)
        && refineElementDeleted
        && generationLayoutServiceApis?.sendElementCommand
      ) {
        // CA2-2436.B #4: Move ONLY the linked stage-name row directly below the updated picture.
        const nextCap = captionedInfographicPlan.captionPosition
        try {
          assertGenerationTargetIsStillAuthoritative()
          await sendLayoutMutationWithReconciliation(
            generationLayoutServiceApis.sendElementCommand,
            'resizeTextBox',
            {
              elementId: captionRefineState.captionElementId,
              gridRow: `${nextCap.start_row}/${snapManualGrid(nextCap.start_row + nextCap.position_height)}`,
              gridColumn: `${nextCap.start_col}/${snapManualGrid(nextCap.start_col + nextCap.position_width)}`,
            },
            `${lifecycleMutationId}:move-linked-caption`,
          )
        } catch (moveCaptionError) {
          if (generationTargetError()) throw moveCaptionError
          if (!(moveCaptionError instanceof Error && /not found/i.test(moveCaptionError.message))) {
            console.warn('[TextLabs] Linked caption row could not be moved:', moveCaptionError)
            captionNotices.push('The linked stage-name row could not be moved under the picture; adjust it by hand.')
          }
        }
      }

      assertGenerationTargetIsStillAuthoritative()
      if (currentBlankId && generatedRefineContext && elements.length === 1) {
        generationPanel.completeBlankReplacement(
          generatedRefineContext.elementType,
          currentBlankId,
          generatedRefineContext,
        )
      } else if (!invocation && generatedRefineContext && generationPanel.getSnapshot().isOpen) {
        generationPanel.openPanelForRefine(generatedRefineContext.elementType, generatedRefineContext)
      }
      assertGenerationTargetIsStillAuthoritative()
      // Text Labs says which count it honoured in `warnings` (and, when its count flag is on, with the
      // numbers in `warning_details`); say it in plain words (request fidelity flag). One toast: the
      // toaster shows a single message, so the notice rides on this one.
      const countNotices = TEXTBOX_REQUEST_FIDELITY_ENABLED
        && (formData.componentType === 'TEXT_BOX' || formData.componentType === 'METRICS')
        ? textBoxResponseNotices(response.warnings, {
            componentType: formData.componentType,
            structure: formData.componentType === 'TEXT_BOX' ? formData.structure : null,
            count: formData.count,
            countAuto: formData.countAuto,
            elementsReturned: elements.length,
          }, response.warning_details)
        : []
      toast({
        title: refineContext ? 'Element refined' : 'Element generated',
        description: (refineContext
          ? `${formData.componentType.replace(/_/g, ' ')} updated on slide`
          : `${formData.componentType.replace(/_/g, ' ')} added to slide`)
          + (countNotices.length > 0 ? `. ${countNotices.join(' ')}` : '')
          + (captionNotices.length > 0 ? `. ${captionNotices.join(' ')}` : ''),
      })
      console.log(`[TextLabs] Generated ${elements.length} ${formData.componentType} element(s)`)
      imagePendingOutcome = 'ready' // IMAGE-PENDING-WRITE
      return { status: 'inserted', presentationId: expectedPresentationTarget.presentationId,
        slideIndex: generationSlideIndex, elementIds: [...insertedElementIds] }
    } catch (err) {
      if (elementWait90Enabled) {
        waitSettled = true
        clearWaitTimers()
      }
      if (chatAddScope) await chatAddScope.cancel() // CHAT-ADD-TARGETED: an insert that failed leaves no scope open (Layout would hold this slide's change marks for up to 30 s)
      staleGuardWatch?.close() // CHAT-STALE-VIEWER-GUARD CHAT-ADD-TARGETED: a failed insert leaves no save watch subscribed
      const isAbortFailure = controller.signal.aborted
        || (err instanceof Error && err.name === 'AbortError')
      const isTimeoutAbort = isAbortFailure && (
        !elementWait90Enabled || abortReason === 'timeout'
      )
      const isManualAbort = elementWait90Enabled
        && isAbortFailure
        && abortReason !== 'timeout'
        && abortReason !== 'owner_change'
      if (immediateFailureFeedbackEnabled && !isManualAbort) failureRecoveryStarted = true
      let errorRetryStrategy = diagramRequestWasDispatched && !isManualAbort
        ? diagramRetryStrategyForFailure(err)
        : null
      if (!studio || presentationIsStillAuthoritative()) {
        if (
          !isManualAbort
          && diagramRequestWasDispatched
          && dispatchedDiagramRequestFingerprint
          && errorRetryStrategy === 'resume_same_attempt'
          && isAmbiguousDiagramRequestFailure(err)
        ) {
          retryCandidateRef.current = {
            attemptId: generationAttemptId,
            requestFingerprint: dispatchedDiagramRequestFingerprint,
          }
        } else if (diagramRequestWasDispatched) {
          // A terminal response must never retain an older ambiguous identity.
          retryCandidateRef.current = null
        }
      }
      let errorMessage = 'Generation failed'
      if (isManualAbort) {
        errorMessage = 'Generation cancelled.'
      } else if (isTimeoutAbort) {
        const timeoutSeconds = generationTimeoutMs / 1000
        errorMessage = elementWait90Enabled
          ? ELEMENT_GENERATION_TIMEOUT_MESSAGE
          : `Generation timed out after ${timeoutSeconds} seconds. Try again or simplify your prompt.`
      } else if (err instanceof TextLabsRequestError) {
        errorRetryStrategy = err.retryStrategy
        const reference = err.requestId
          ? ` Request reference: ${err.requestId.slice(0, 12)}.`
          : ` Request reference: ${generationAttemptId.slice(0, 12)}.`
        const downstreamReference = (
          err.downstreamRequestId
          && err.downstreamRequestId !== err.requestId
        )
          ? ` Diagram reference: ${err.downstreamRequestId.slice(0, 12)}.`
          : ''
        if (err.kind === 'transport') {
          errorMessage = `The generation service could not be reached.${reference}${downstreamReference}`
        } else {
          const shapeGuidance = shapeTypedFailureGuidance(formData, err)
          errorMessage = `${err.message}${shapeGuidance ? ` ${shapeGuidance}` : ''}${reference}${downstreamReference}`
        }
      } else if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
        errorMessage = `The generation service could not be reached. Request reference: ${generationAttemptId.slice(0, 12)}.`
      } else if (err instanceof Error) {
        errorMessage = err.message
      }
      if (
        requiresGroundedChartData &&
        !errorMessage.includes('Data Source → Illustrative') &&
        /research|chart data|valid data|source-backed|no elements/i.test(errorMessage)
      ) {
        errorMessage = researchedChartRecoveryMessage(errorMessage)
      }
      if (layoutMutationStateIsAmbiguous(err)) errorRetryStrategy = 'do_not_retry'
      console.error('[TextLabs] Generation error:', err)

      const presentationTargetChanged = !presentationIsStillAuthoritative()
      if (presentationTargetChanged) {
        errorMessage = PRESENTATION_CHANGED_DURING_GENERATION
        errorRetryStrategy = 'do_not_retry'
        // The captured command bridge may now resolve to a different iframe.
        // Never perform compensating mutations until the original deck is
        // reloaded and its actual lifecycle state can be inspected.
        insertedElementIds.length = 0
      }
      if (!isManualAbort) publishImmediateFailure(errorMessage, errorRetryStrategy)
      if (
        !presentationTargetChanged &&
        (!immediateFailureFeedbackEnabled || failureRecoveryIsCurrent()) &&
        (!refineContext || !refineElementDeleted) &&
        insertedElementIds.length > 0 &&
        generationLayoutServiceApis?.sendElementCommand
      ) {
        const rollbackResults = await Promise.allSettled(
          insertedElementIds.map((elementId, index) => {
            if (immediateFailureFeedbackEnabled && !failureRecoveryIsCurrent()) {
              return Promise.resolve({ success: false })
            }
            return sendLayoutMutationWithReconciliation(
              generationLayoutServiceApis.sendElementCommand,
              'deleteElement',
              { elementId },
              `${lifecycleMutationId}:rollback-generation:${index}`,
            )
          }),
        )
        const rollbackFailed = rollbackResults.some(result => (
          result.status === 'rejected' || !layoutCommandSucceeded(result.value)
        ))
        if (rollbackFailed) {
          errorMessage += ' Some generated elements could not be removed; reload the slide before retrying.'
        }
        if (!isManualAbort || rollbackFailed) {
          publishImmediateFailure(errorMessage, errorRetryStrategy)
        }
        insertedElementIds.length = 0
      }
      // Restore placeholder on failure
      let restoredBlankElementId: string | null = currentBlankId
      if (
        !presentationTargetChanged &&
        (!immediateFailureFeedbackEnabled || failureRecoveryIsCurrent()) &&
        currentBlankId &&
        currentBlankInfo &&
        blankTrackingWasRemoved &&
        generationLayoutServiceApis?.sendElementCommand
      ) {
        const recoveryBlankInfo = currentBlankInfo
        blankElements.setStatus(currentBlankId, 'blank')
        const placeholderHtml = buildPlaceholderHtml(currentBlankId, formData.componentType)
        const gridRow = `${snapGridLine(recoveryBlankInfo.startRow)}/${snapGridLine(recoveryBlankInfo.startRow + recoveryBlankInfo.height)}`
        const gridColumn = `${snapGridLine(recoveryBlankInfo.startCol)}/${snapGridLine(recoveryBlankInfo.startCol + recoveryBlankInfo.width)}`
        try {
          restoredBlankElementId = await restoreBlankElementAfterFailure({
            elementId: currentBlankId,
            trackingWasRemoved: blankTrackingWasRemoved,
            deleteElement: () => {
              assertFailureRecoveryIsCurrent()
              return generationLayoutServiceApis.sendElementCommand('deleteElement', { elementId: currentBlankId })
            },
            insertElement: () => {
              assertFailureRecoveryIsCurrent()
              return generationLayoutServiceApis.sendElementCommand('insertTextBox', {
                elementId: currentBlankId,
                slideIndex: recoveryBlankInfo.slideIndex,
                content: placeholderHtml,
                gridRow,
                gridColumn,
                positionWidth: recoveryBlankInfo.width,
                positionHeight: recoveryBlankInfo.height,
                zIndex: 10,
                draggable: true,
                resizable: true,
                skipAutoSize: true,
                componentType: recoveryBlankInfo.componentType,
                themeVariantId: recoveryBlankInfo.themeVariantId,
                themeBindings: recoveryBlankInfo.themeBindings,
                themeVariantSource: 'element_generation',
              })
            },
            restoreTracking: restoredElementId => {
              if (immediateFailureFeedbackEnabled) {
                if (!failureRecoveryIsCurrent()) return
                recoveryBlankIds.add(restoredElementId)
                // Reserve a renamed identity before tracking callbacks can
                // expose it to another user attempt during owned cleanup.
                const restoredKey = `blank:${restoredElementId}`
                activeGenerationKeysRef.current.add(restoredKey)
                recoveryGenerationKeys.add(restoredKey)
              }
              blankElements.removeElement(currentBlankId)
              blankElements.addElement({
                ...recoveryBlankInfo,
                elementId: restoredElementId,
                status: 'blank',
              })
              if (!immediateFailureFeedbackEnabled || failurePanelIsCurrent()) {
                blankElements.trackElement(restoredElementId)
              }
              const latestPanel = generationPanel.getSnapshot()
              if (!latestPanel.isOpen) {
                resumeFailedPanel(recoveryBlankInfo.componentType, restoredElementId, errorMessage, errorRetryStrategy)
              }
            },
            onDeleteError: deleteError => {
              console.warn('[TextLabs] Spinner was already absent during placeholder recovery:', deleteError)
            },
          })
          const latestPanel = generationPanel.getSnapshot()
          if (restoredBlankElementId && (!latestPanel.isOpen || latestPanel.blankElementId === currentBlankId)) {
            resumeFailedPanel(recoveryBlankInfo.componentType, restoredBlankElementId, errorMessage, errorRetryStrategy)
          }
        } catch (restoreErr) {
          console.warn('[TextLabs] Failed to restore placeholder after error:', restoreErr)
        }
      } else if (!presentationTargetChanged
        && (!immediateFailureFeedbackEnabled || failureRecoveryIsCurrent()) && currentBlankId && currentBlankInfo) {
        // Pre-insertion failures leave the original placeholder in place.
        blankElements.setStatus(currentBlankId, 'blank')
      }
      // OFF retains legacy publication after recovery. ON has already shown
      // the failure and restores it synchronously whenever owned resume clears it.
      if (!isManualAbort) {
        if (immediateFailureFeedbackEnabled) {
          // An awaited rollback/restore can outlive the original viewer lease.
          // Keep the final recovery advice accurate without writing its new panel.
          if (!presentationIsStillAuthoritative()) {
            errorMessage = PRESENTATION_CHANGED_DURING_GENERATION
            errorRetryStrategy = 'do_not_retry'
          }
          publishImmediateFailure(errorMessage, errorRetryStrategy)
        } else if (!studio || presentationIsStillAuthoritative()) {
          const latestPanel = generationPanel.getSnapshot()
          const ownsCurrentPanel = currentBlankId
            ? latestPanel.blankElementId === currentBlankId || latestPanel.blankElementId === restoredBlankElementId
            : refineContext
              ? latestPanel.editElementId === refineContext.elementId
              : !latestPanel.isOpen
          if (currentBlankId && currentBlankInfo && (!latestPanel.isOpen || ownsCurrentPanel)) {
            setGenerationError(errorMessage)
            generationPanel.setRetryStrategy(errorRetryStrategy)
          } else if (ownsCurrentPanel || !latestPanel.isOpen) {
            setGenerationError(errorMessage)
            generationPanel.setRetryStrategy(errorRetryStrategy)
          } else {
            toast({
              title: 'Element generation failed',
              description: errorMessage,
            })
          }
        }
      }
      return failureOutcome(errorMessage)
      } finally {
        waitSettled = true
        clearWaitTimers()
      }
    } finally {
      await cleanupGenerationLifecycle()
    }
  }, [
    immediateFailureFeedbackEnabled,
    generationPanel,
    textLabsSession,
    layoutServiceApis,
    renderPresentationTarget,
    toast,
    currentSlideIndex,
    getCurrentSlideIndex,
    blankElements,
    deckContext,
    researchSessionId,
    researchStoreName,
    researchUserId,
    researchCapabilities,
    getThemeSyncSnapshot,
    ensureThemeReady,
  ])

  const handleOpenPanel = useCallback(async (type: string) => {
    const expectedPresentationTarget = renderPresentationTarget
    const expectedMountRevision = placeholderMountRevisionRef.current
    const studioTargetSlideIndex = studio ? getCurrentSlideIndex?.() ?? currentSlideIndex : currentSlideIndex
    const ownerIsCurrent = () => generationHookMountedRef.current
      && placeholderMountRevisionRef.current === expectedMountRevision
      && activePresentationTargetRef.current.presentationId === expectedPresentationTarget.presentationId
      && activePresentationTargetRef.current.epoch === expectedPresentationTarget.epoch
    if (studio && !ownerIsCurrent()) return
    const componentType = type as TextLabsComponentType
    const defaults = getDefaultSize(componentType)
    const startCol = freeSpotRef.current?.startCol ?? 2
    const startRow = freeSpotRef.current?.startRow ?? 4

    const pendingKey = JSON.stringify([expectedMountRevision, expectedPresentationTarget.epoch, expectedPresentationTarget.presentationId, studioTargetSlideIndex, componentType])
    if (studio && pendingPlaceholderAddsRef.current.has(pendingKey)) return
    const panelIntentRevision = studio ? generationPanel.claimInsertionIntent?.() ?? 0 : 0
    const mayActivatePanel = () => !studio || (ownerIsCurrent()
      && (getCurrentSlideIndex?.() ?? currentSlideIndex) === studioTargetSlideIndex
      && (generationPanel.getIntentRevision?.() ?? 0) === panelIntentRevision)

    if (!layoutServiceApis?.sendElementCommand) {
      const message = 'The presentation viewer is not ready, so an element placeholder could not be added.'
      if (mayActivatePanel()) {
        generationPanel.setError(message)
        toast({ title: 'Element not added', description: message })
      }
      return
    }

    if (studio) pendingPlaceholderAddsRef.current.add(pendingKey)
    try {
      const targetSlideIndex = getCurrentSlideIndex?.() ?? currentSlideIndex
      const tempId = studio
        ? `blank_${Date.now()}_${++placeholderSequenceRef.current}`
        : `blank_${Date.now()}`
      const placeholderHtml = buildPlaceholderHtml(tempId, componentType)

      const gridRow = `${startRow}/${startRow + defaults.height}`
      const gridColumn = `${startCol}/${startCol + defaults.width}`

      const response = await layoutServiceApis.sendElementCommand('insertTextBox', {
        elementId: tempId,
        slideIndex: targetSlideIndex,
        content: placeholderHtml,
        gridRow,
        gridColumn,
        positionWidth: defaults.width,
        positionHeight: defaults.height,
        zIndex: defaults.zIndex,
        draggable: true,
        resizable: true,
        skipAutoSize: true,
        componentType,
        themeVariantSource: 'element_generation',
      })
      if (response?.success === false) {
        throw new Error(response.error || 'Layout rejected the blank placeholder')
      }

      if (studio && !ownerIsCurrent()) return
      const layoutElementId = response?.elementId || tempId
      const metadata = parseElementGenerationMetadata(response)

      blankElements.addElement({
        elementId: layoutElementId,
        componentType,
        slideIndex: targetSlideIndex,
        startCol,
        startRow,
        width: defaults.width,
        height: defaults.height,
        status: 'blank',
        themeVariantId: metadata.themeVariantId,
        themeBindings: metadata.themeBindings,
      })
      if (mayActivatePanel()) generationPanel.openPanelForElement(componentType, layoutElementId)
    } catch (err) {
      console.warn('[TextLabs] Failed to insert blank placeholder:', err)
      const message = 'The element placeholder could not be added. Please wait for the slide to finish loading and try again.'
      if (mayActivatePanel()) {
        generationPanel.setError(message)
        toast({ title: 'Element not added', description: message })
      }
    } finally {
      if (studio) pendingPlaceholderAddsRef.current.delete(pendingKey)
    }
  }, [generationPanel, layoutServiceApis, blankElements, currentSlideIndex, getCurrentSlideIndex, toast, renderPresentationTarget, studio])

  // PASS2-J3 P1 (NEXT_PUBLIC_STUDIO_ELEMENT_PLACEHOLDER_FIX): the same two handlers, with the placeholder's insertion deferred to Generate.
  const blankElementsRef = useRef(blankElements)
  blankElementsRef.current = blankElements
  const generationPanelRef = useRef(generationPanel)
  generationPanelRef.current = generationPanel

  const handleOpenPanelDeferred = useCallback(async (type: string) => {
    // handleOpenPanel reaches its placeholder insertion before its first await, so the hold-back window is the synchronous call.
    deferringPlaceholderInsertRef.current = true
    let opening: Promise<void>
    try { opening = handleOpenPanel(type) } finally { deferringPlaceholderInsertRef.current = false }
    await opening
  }, [handleOpenPanel])

  const handleGenerateDeferred = useCallback(async (
    formData: TextLabsFormData,
    submitIntent: ElementGenerationSubmitIntent = 'generate',
    invocation?: { kind: 'chat-add'; slideIndex: number } | { kind: 'chat-refine'; slideIndex: number; refineContext: RefineContext }, // chat-refine: NEXT_PUBLIC_CHAT_ELEMENT_REFINE
  ): Promise<TextLabsGenerationResult> => {
    const blankId = invocation ? null : generationPanel.blankElementId
    const held = placeholderDeferral && blankId ? placeholderDeferral.get(blankId) : undefined
    // A second click while a Generate owns the placeholder is only ever refused by handleGenerate; it must not own the clean-up.
    if (!placeholderDeferral || !held || held.inFlight) return handleGenerate(formData, submitIntent, invocation)
    held.inFlight = true
    let outcome: TextLabsGenerationResult | null = null
    try {
      outcome = await handleGenerate(formData, submitIntent, invocation)
      return outcome
    } finally {
      held.inFlight = false
      if (outcome?.status === 'inserted') {
        // The generated element replaced the placeholder (handleGenerate deleted it): nothing is held any more.
        placeholderDeferral.forget(held.elementId)
      } else {
        // The Generate ended without the generated element (a refusal, a failure, a stop). The empty placeholder must not stay on
        // the slide: take it out; the form keeps its draft and the next Generate inserts it again.
        const removed = await placeholderDeferral.takeOut(held.elementId)
        const panel = generationPanelRef.current.getSnapshot()
        if (removed && !(panel.isOpen && panel.blankElementId === held.elementId)) {
          placeholderDeferral.forget(held.elementId)
          blankElementsRef.current.removeElement(held.elementId)
        }
      }
    }
  }, [generationPanel, handleGenerate, placeholderDeferral])

  // The panel moved on from a held-back placeholder (closed, or another card chosen): nothing of it was ever on the slide, so just
  // forget it (and take out an inserted one nobody can reach any more).
  const sweepPanelBlankId = generationPanel.isOpen ? generationPanel.blankElementId : null
  useEffect(() => {
    if (!placeholderDeferral) return
    for (const gone of placeholderDeferral.sweep(sweepPanelBlankId)) {
      void placeholderDeferral.takeOut(gone.elementId).then(removed => {
        if (!removed) return // still on the slide: it stays tracked and reachable, as before
        placeholderDeferral.forget(gone.elementId)
        blankElementsRef.current.removeElement(gone.elementId)
      })
    }
  }, [placeholderDeferral, sweepPanelBlankId])

  // PASS2D (flag NEXT_PUBLIC_STUDIO_ELEMENT_FREE_SPOT, Studio shell only, default off): choosing a card first asks the viewer where the slide's
  // elements are (lib/element-free-spot.ts) and hands the first free spot to the same open handler, which then runs as before. The read is
  // done up front, outside the open handler, so the placeholder insertion stays in the open handler's own synchronous window (the hold-back
  // window of NEXT_PUBLIC_STUDIO_ELEMENT_PLACEHOLDER_FIX). No room, no answer or a viewer that moved on: the open handler's own position.
  const handleOpenPanelFreeSpot = useCallback(async (type: string) => {
    const open = placeholderDeferral ? handleOpenPanelDeferred : handleOpenPanel
    const sendElementCommand = layoutServiceApis?.sendElementCommand
    if (!sendElementCommand) { freeSpotRef.current = null; return open(type) }
    // A second click on the same card while the first is still reading is dropped, as handleOpenPanel drops one while its insertion is out.
    if (freeSpotOpeningRef.current.has(type)) return
    freeSpotOpeningRef.current.add(type)
    let spot: FreeSpot | null = null
    try {
      const slideIndex = getCurrentSlideIndex?.() ?? currentSlideIndex
      const defaults = getDefaultSize(type as TextLabsComponentType)
      spot = await pickElementFreeSpot({ sendElementCommand, slideIndex, width: defaults.width, height: defaults.height })
      // The open handler takes the slide current when it runs, and drops the click itself if the deck changed meanwhile (its owner check).
      if ((getCurrentSlideIndex?.() ?? currentSlideIndex) !== slideIndex) spot = null
    } finally {
      freeSpotOpeningRef.current.delete(type)
    }
    freeSpotRef.current = spot // read by the open handler's first lines, in this same synchronous stretch; every open sets it afresh
    await open(type)
  }, [handleOpenPanel, handleOpenPanelDeferred, placeholderDeferral, layoutServiceApis, getCurrentSlideIndex, currentSlideIndex])

  if (studio && STUDIO_ELEMENT_FREE_SPOT_ENABLED) {
    return { handleGenerate: placeholderDeferral ? handleGenerateDeferred : handleGenerate, handleOpenPanel: handleOpenPanelFreeSpot }
  }
  if (placeholderDeferral) return { handleGenerate: handleGenerateDeferred, handleOpenPanel: handleOpenPanelDeferred }
  return { handleGenerate, handleOpenPanel }
}
