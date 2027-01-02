"use client"

import './studio-presentation.css'
import { StudioWaitingState } from '@/components/builder/studio-waiting-state'
import { EditModeGuide } from './edit-mode-guide'
import { StudioToolbarSaveFeedback } from './studio-toolbar-save-feedback'
import { StudioIntroReplay } from '@/components/studio-intro-replay'
import './studio-authoring-menus.css'
import { StudioElementGalleryMenu } from './studio-element-gallery'
import type { StudioWorkflowRequest } from "@/lib/studio-workflow"
import { parseStudioNativeSlideOrder, matchStudioNativeAddSlideOrder } from '@/lib/studio-native-slide-order'
import { useStudioCallCanvas } from '@/components/builder/voice-call/studio-call-tile' // STUDIO-COMP3-CALL-TILE
import { isStudioSlideShownNotice } from '@/lib/studio-call-painted-boxes' // STUDIO-COMP3-CALL-TILE
import { planStudioSlideThumbnailMutation, remapStudioSlideThumbnailRows, canAdmitStudioSlideThumbnailMetadata, type StudioSlideThumbnailMutationPlan, type StudioSlideThumbnailCapture } from '@/lib/studio-slide-thumbnail-mutations'
import { shouldHandleStudioCanvasShortcut } from "@/lib/studio-canvas-shortcuts"
import { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  ChevronLeft,
  ChevronRight,
  Minimize2,
  Save,
  X,
  Play,
  Layers,
  Check,
  Plus,
  Type,
  Image,
  LayoutGrid,
  GitBranch,
  Grid2x2,
  BarChart3,
  Square,
  Pencil,
  Settings,
  Palette,
  Paintbrush,
  TrendingUp,
  Sparkles,
  LayoutTemplate,
  SlidersHorizontal,
  Settings2,
  Eye,
  Sun,
  Moon,
  Tag,
  Pentagon,
  Upload,
  History,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { features } from '@/lib/config'
import { debugLog } from '@/lib/debug-log'
import { getLayoutServiceUrl, LAYOUT_URL_CONFIG_ERROR, LAYOUT_VIEWER_URL_POLICY } from '@/lib/layout-service-client'
import {
  getLayoutViewerOrigin,
  isTrustedLayoutViewerMessage,
} from '@/lib/layout-viewer-messaging'
import { evaluateLayoutViewerUrl } from '@/lib/layout-viewer-url-policy'
import { STUDIO_RAIL_FOCUS_HIDDEN_STYLE } from '@/lib/studio-panel-focus'
import { clampPresentSlideIndex, isPresentViewOnlyEnabled, presentFrameStartIndex, presentNavigationCommand } from '@/lib/present-view-only'
import { PresentViewOnlyFrame } from './present-view-only-frame'
import {
  buildSnapshotNavigationUrl,
  completedBuildSnapshotKey,
  nativeSnapshotSlideCount,
  type CompletedBuildSnapshot,
} from '@/lib/build-viewer-snapshot'
import {
  isMatchingSlideComposeCommandResponse,
  restoreSlideViewerSelection,
  resolveSlideComposeViewerState,
  resolveSlideViewerNavigationInfo,
} from '@/lib/slide-compose-async'
import { applyStageFThumbnailUrls, ownedRestoredThumbnailUrl } from '@/lib/stage-f-thumbnails'
import { railBuildHeadingTotal, railBuildPlaceholders, type RailBuildPlan } from '@/lib/studio-rail-build-count' // RAIL-SLIDES-1-MIDBUILD
import { slideTitleLabel } from '@/lib/studio-slide-title-label'
import { useSlideRailIdentity } from '@/hooks/use-slide-rail-identity'
import { STUDIO_RAIL_SLIDE_IDENTITY_ENABLED } from '@/lib/slide-rail-identity'
import { STUDIO_DECK_MUTATION_REFRESH_ENABLED, onSlideRailRefreshRequest } from '@/lib/studio-deck-mutation-refresh'
import { STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED, studioSlideDeleteRefresh } from '@/lib/studio-slide-delete-refresh' // PASS2D B4
import { StudioSlideDeleteRefreshVeil } from '@/components/builder/studio-slide-delete-refresh-veil' // PASS2D B4
import { STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED, SLIDE_OP_VIEWER_TIMEOUT_MS, isSlideOpViewerAction, slideTotalAfterAck } from '@/lib/studio-slide-ops-via-viewer' // SLIDE-OPS-VIA-VIEWER
import { STUDIO_INSERT_PERSIST_ENABLED, shouldEnsureEditModeForPersistence, ensureViewerTracksEdits } from '@/lib/studio-insert-persist' // INSERT-PERSIST
import { STUDIO_DECK_CHANGED_NOTICE_ENABLED, reportDeckChange, reportLayoutCommandAck, reportOwnDeckEdit, reportViewerDeckState } from '@/lib/studio-deck-changed-notice'
import { isDeckSaveRefused, reportDeckSaveRefused } from '@/lib/studio-deck-save-refused' // DECK-SAVE-REFUSED-NOTICE
import { STUDIO_SLIDE_RAIL_V2, SLIDE_RAIL_V2_DEFAULT_WIDTH } from '@/lib/studio-slide-rail-v2'
import { STUDIO_TOP_BAR_V2_ENABLED, publishStudioDeckSaveState } from '@/lib/studio-top-bar-v2'
import { STUDIO_THEME_BLANK_NOTE_ENABLED, themeBlankNote } from '@/lib/studio-theme-blank-note'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTheme } from 'next-themes'
import Link from 'next/link'
import { SlideThumbnailStrip, SlideThumbnail, type SlideComposeThumbnailJob } from './slide-thumbnail-strip'
import type { SlideRefineTarget } from '@/lib/slide-refinement'
import { SlideNotesPanel } from './slide-notes-panel'
import { SlideNotesPanelV2 } from './slide-notes-panel-v2'
import { useSlideNotesV2, type NotesV2ViewerBridge } from '@/hooks/use-slide-notes-v2'
import { CHAT_ELEMENT_EDIT_ENABLED } from '@/lib/chat-element-edit-wire' // CHAT-ELEMENT-EDIT (NEXT_PUBLIC_STUDIO_CHAT_ELEMENT_EDIT, default off): the viewer's save acks and edit mode, for an element edit from chat
import { publishViewerSaveEvent, registerChatEditViewer } from '@/lib/chat-element-edit-save' // CHAT-ELEMENT-EDIT
import { CHAT_STALE_VIEWER_GUARD_ENABLED } from '@/lib/chat-stale-viewer-guard' // CHAT-STALE-VIEWER-GUARD CHAT-PARITY (NEXT_PUBLIC_STUDIO_CHAT_STALE_VIEWER_GUARD, default off): a chat add or edit after a chat deck change; Reload deck ends a remembered save error
import { SaveStatus } from './save-status-indicator'
import { SlideLayoutPicker, SlideLayoutType } from './slide-layout-picker'
import { ADD_SLIDE_V2_ENABLED, type AddSlideV2Settings } from '@/lib/studio-add-slide-v2'
import { DeleteSlideDialog } from './delete-slide-dialog'
import { TemplateSaveDialog } from './template-save-dialog'
import { TemplateIngestDialog } from './template-ingest-dialog'
import { StudioTemplatePicker } from './studio-template-workspace/entry'
import { StudioDisabledReason } from './studio-disabled-reason'
import { STUDIO_DISABLED_REASONS_ENABLED, studioToolbarDisabledReason, studioElementCardsDisabledReason, type StudioToolbarControl } from '@/lib/studio-disabled-reasons'
import { STUDIO_RAIL_ADD_SLIDE, railAddSlideState } from '@/lib/studio-rail-add-slide'
import { useToast } from '@/hooks/use-toast'
import { STUDIO_PASS3_POLISH_B_ENABLED, STUDIO_POLISH_COPY } from '@/lib/studio-pass3-polish-b' // PASS3-POLISH-B (NEXT_PUBLIC_STUDIO_PASS3_POLISH, default off): audit #7, the Studio toast instead of the browser's alert
// TextFormatPopover is now replaced by simple text box insertion button
// Keeping FormatTextParams for backward compatibility if needed
import { FormatTextParams } from './text-format-popover'
import { generateTableHTML } from './table-insert-popover'
import { InsertChartParams, generateChartConfig } from './chart-picker-popover'
import { ElementType, ElementProperties, BaseElementProperties, ChartType } from '@/types/elements'
import { VersionHistoryPanelV2 } from './version-history-panel-v2' // VERSION-HISTORY-V2
import { STUDIO_VERSION_HISTORY_V2_ENABLED, versionHistoryBridge } from '@/lib/studio-version-history-v2' // VERSION-HISTORY-V2
import { onRestoreDraftRetained } from '@/lib/studio-version-history-v2'
import { warmStudioFirstPaintConnections, studioSlideInfoPollWiring, isUsableFirstPollAnswer } from '@/lib/studio-first-paint' // STUDIO-FIRST-PAINT
import { PresentationSettingsPanel } from './presentation-settings-panel'
import { ThemePanel } from './theme-panel'
import { TemplateModeOverlay } from './builder/template-mode-overlay'
import { TemplatePickerContent } from './builder/template-picker'
import type { ComposerLibraryRequest } from '@/lib/studio-composer-popups'
import type { TemplateBlueprint, TemplateSelection, TemplateSnapshot } from '@/hooks/use-templates'
import { getTemplateSaveGate } from '@/lib/template-save-gate'
import {
  LAYOUT_SERVICE_COMMANDS,
  getCommandType,
  isElementorCommand,
  isLayoutViewerEvent,
} from '@/lib/element-command-router'
import {
  getElementorServiceUrl,
  getElementorEndpoint,
  ElementorContext,
  ElementorPosition
} from '@/lib/elementor-client'
import { SlideBuildingLoader } from './slide-building-loader'
import type { BuildThemeSelection } from '@/lib/theme-builder'
import { createStudioFormatSelectionHandle, type StudioFormatSelectionHandle } from '@/lib/studio-format-native'
import { studioArrangeRaisesOnSelect, studioArrangeSelectionInput, studioArrangeOwnsSaveStatus } from '@/lib/studio-arrange' // STUDIO-ARRANGE (NEXT_PUBLIC_STUDIO_ARRANGE, default off): no raise on select; Arrange reads the selection's properties
import { IDLE_THEME_SYNC, type ThemeSyncState } from '@/lib/theme-sync'
import {
  isDiagramRendererStateEvent,
  parseDiagramRendererStateUpdate,
  type DiagramRendererStateUpdate,
} from '@/lib/diagram-renderer-state'
import {
  createLayoutMutationId,
  layoutMutationStateIsAmbiguous,
  sendLayoutMutationWithReconciliation,
} from '@/lib/layout-command-result'
import {
  STUDIO_SLIDE_COUNT_SYNC_ENABLED,
  syncedFooterTotal,
  visualTotalAfterCommit,
} from '@/lib/studio-slide-count-sync'
import { useLayoutViewerTicketSrc } from '@/lib/studio-layout-viewer-ticket-client' // LAYOUT-TICKET (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off)
import { viewerSrcMatchesApproved } from '@/lib/studio-layout-viewer-ticket' // LAYOUT-TICKET-READY (PL-62): with ticketing on, the frame's src carries ?t=<ticket>; the load check ignores only that parameter
import { STUDIO_DECK_SYNC_TRUTH_ENABLED, syncTruthSettledTotals } from '@/lib/studio-deck-sync-truth' // DECK-SYNC-TRUTH (NEXT_PUBLIC_STUDIO_DECK_SYNC_TRUTH, default off): after a poll the totals are the viewer's own count, not a floor restored too high
import { STUDIO_PRESENT_EXIT_FIX_ENABLED, presentExitDesynced, leaveBrowserFullscreen } from '@/lib/studio-present-exit' // AUDIT-PRESENT-EXIT
import { STUDIO_REPLACE_SLIDE_PICTURE_ENABLED } from '@/lib/studio-replace-picture' // REPLACE-PICTURE (NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE, default off): the Replace picture action sends Layout's setSlideBackgroundPicture
import { useStudioReplacePicture } from '@/hooks/use-studio-replace-picture' // REPLACE-PICTURE
import { ReplacePictureControl } from '@/components/builder/replace-picture/replace-picture-control' // REPLACE-PICTURE

const DEFAULT_BUILD_THEME_SELECTION: BuildThemeSelection = { mode: 'auto' }

function scTrace(event: string, payload: Record<string, unknown>) {
  if (typeof window === 'undefined') return
  if (!isSlideComposerTraceEnabled()) return
  console.info('[SC_TRACE]', event, payload)
}

function isSlideComposerTraceEnabled(): boolean {
  if (typeof window === 'undefined') return false
  return features.slideComposerTraceEnabled || window.localStorage?.getItem('deckster.slideComposerTrace') === 'true'
}

// Selection info from Layout Service
export interface SelectionInfo {
  hasSelection: boolean
  selectedText?: string
  sectionId?: string
  slideIndex?: number
}

// Text box formatting info from Layout Service
export interface TextBoxFormatting {
  fontFamily?: string
  fontSize?: string
  fontWeight?: string
  fontStyle?: string
  textDecoration?: string
  color?: string
  backgroundColor?: string
  textAlign?: string
  lineHeight?: string
  padding?: string
  border?: string
  borderRadius?: string
  themeBindings?: Record<string, string> | null
}

export interface RefineElementRequest {
  elementId: string
  elementType: string
  componentType?: string
  slideIndex?: number
  gridPosition?: {
    gridRow?: string
    gridColumn?: string
    startCol?: number
    startRow?: number
    width?: number
    height?: number
  }
  isBlank?: boolean
  formatting?: Record<string, unknown>
  properties?: Record<string, unknown>
  themeVariantId?: string | null
  themeBindings?: Record<string, string> | null
  styleOwner?: string | null
  themeVariantSource?: string | null
  researchProvenance?: Record<string, unknown> | null
  semanticRole?: import('@/types/textlabs').TextSemanticRole | null
  slotName?: string | null
  slotKind?: import('@/types/textlabs').TextSlotKind | null
  accessoryType?: string | null
  generationConfig?: Record<string, unknown> | import('@/types/textlabs').DiagramGenerationConfig | null
  citationsUsed?: Array<Record<string, unknown>> | null
  metricsColorVariant?: string | null
  diagramSubtype?: import('@/types/textlabs').TextLabsDiagramSubtype | null
  zIndex?: number | null
  content?: unknown
}

function recordValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

/**
 * Layout versions have exposed persisted element metadata at both the event
 * root and under properties/metadata. Accept every additive location while
 * preferring the current direct contract so older saved charts can still
 * hydrate Refine after a full-page reload.
 */
export function resolveRefineElementGenerationConfig(
  payload: unknown,
): Record<string, unknown> | import('@/types/textlabs').DiagramGenerationConfig | null {
  const root = recordValue(payload)
  if (!root) return null
  const properties = recordValue(root.properties)
  const metadata = recordValue(root.metadata)
  const propertyMetadata = recordValue(properties?.metadata)
  const nestedData = recordValue(root.data)
  const candidates = [
    root.generationConfig,
    root.generation_config,
    properties?.generationConfig,
    properties?.generation_config,
    metadata?.generationConfig,
    metadata?.generation_config,
    propertyMetadata?.generationConfig,
    propertyMetadata?.generation_config,
    nestedData?.generationConfig,
    nestedData?.generation_config,
  ]
  for (const candidate of candidates) {
    const config = recordValue(candidate)
    if (config) return config
  }
  return null
}

export type StudioThumbnailMutationCapture = (presentationId: string, owner: { readonly presentationId: string | null }) =>
  ((currentOwner: { readonly presentationId: string | null }, plan: StudioSlideThumbnailMutationPlan) => void) & {
    fence?: (currentOwner: { readonly presentationId: string | null }) => boolean
  }

// Piece 073 (NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK, default OFF): wait for a real slide-info reply from the viewer.
const VIEWER_READY_TIMEOUT_MS = 20_000
const VIEWER_READY_ERROR_MESSAGE = 'Slides did not load. Try again.'

function buildViewerRetryNavigationUrl(approvedUrl: string | null, retryRevision: number): string | null {
  if (!approvedUrl || retryRevision <= 0) return approvedUrl
  try {
    const url = new URL(approvedUrl)
    url.searchParams.set('studio_viewer_retry', String(retryRevision))
    return url.toString()
  } catch {
    return approvedUrl
  }
}

function isUsableViewerReadyReply(result: unknown, hasComposeJobs: boolean): boolean {
  if (!result || typeof result !== 'object') return false
  const record = result as Record<string, unknown>
  if (record.success !== true) return false
  const expectedAction = hasComposeJobs ? 'composeGetState' : 'getCurrentSlideInfo'
  if (typeof record.action === 'string' && record.action !== expectedAction) return false
  return isUsableFirstPollAnswer(result) && Boolean(
    resolveSlideViewerNavigationInfo(result) || (hasComposeJobs && parseStudioNativeSlideOrder(result)),
  )
}

function isViewerFrameDirtyForRemount(state: {
  nativeSnapshotDirty: boolean
  isEditMode: boolean
  isSaving: boolean
  saveStatus: SaveStatus
  notesUnsaved: boolean
  slideMutationPending: boolean
  pendingDiagramStates: boolean
}): boolean {
  return Boolean(
    state.nativeSnapshotDirty
    || state.isEditMode
    || state.isSaving
    || state.saveStatus !== 'saved'
    || state.notesUnsaved
    || state.slideMutationPending
    || state.pendingDiagramStates
  )
}

interface PresentationViewerProps {
  onStudioFormatRequested?: (selection: StudioFormatSelectionHandle) => void
  studioFormatBusy?: boolean
  studioWorkflowRequest?: StudioWorkflowRequest | null
  presentationUrl: string
  presentationId: string | null
  slideCount: number | null
  completedBuildSnapshot?: CompletedBuildSnapshot | null
  /** RAIL-SLIDES-1-MIDBUILD (NEXT_PUBLIC_STUDIO_RAIL_BUILD_COUNT): the running build's plan, set only while this viewer shows its filling deck; the rail never counts below it. Absent = the rail reads the frame's own count. */
  railBuildPlan?: RailBuildPlan | null // RAIL-SLIDES-1-MIDBUILD
  /** Piece 065 (NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED): matching plan total while filling; null after settle/stop. */
  stageFillingPlanTotal?: number | null
  slideStructure?: any // SlideUpdate payload from WebSocket
  showControls?: boolean
  downloadControls?: React.ReactNode
  onSlideChange?: (slideNumber: number) => void
  studioPartialArtifact?: boolean
  onStudioPartialNativeReadback?: (readback: StudioPartialNativeReadback) => void
  onThumbnailInvalidated?: (presentationId: string) => void
  onThumbnailMutationCapture?: StudioThumbnailMutationCapture
  studioOwnerUserId?: string | null
  onEditModeChange?: (isEditing: boolean) => void
  className?: string
  // Version switching support (Builder V2: now includes 'blank' version)
  strawmanPreviewUrl?: string | null
  finalPresentationUrl?: string | null
  activeVersion?: 'blank' | 'strawman' | 'final'
  isBlankPresentation?: boolean
  onVersionSwitch?: (version: 'blank' | 'strawman' | 'final') => void
  // Text box panel callbacks
  onTextBoxSelected?: (
    elementId: string,
    formatting: TextBoxFormatting | null,
    componentType?: string,
  ) => void
  onTextBoxDeselected?: () => void
  // Element panel callbacks (Image, Table, Chart, Infographic, Diagram)
  onElementSelected?: (elementId: string, elementType: ElementType, properties: ElementProperties) => void
  onElementDeselected?: () => void
  onElementDeleted?: (elementId: string) => void
  // Text Labs Generation Panel - opens generation panel for the given element type
  onOpenGenerationPanel?: (type: string) => void  // Uses string to avoid coupling to TextLabsComponentType
  onRefineElementRequested?: (payload: RefineElementRequest) => void
  buildThemeSelection?: BuildThemeSelection
  themeSync?: ThemeSyncState
  onBuildThemeChange?: (selection: BuildThemeSelection) => void
  // Element moved/resized on canvas (for position sync with GenerationPanel)
  onElementMoved?: (elementId: string, gridRow: string, gridColumn: string) => void
  // Bottom toolbar items (moved from header)
  connected?: boolean
  connecting?: boolean
  // Portal target for rendering toolbar in the header bar
  toolbarPortalTarget?: HTMLDivElement | null
  toolbarOffset?: number
  // Generation overlay: keeps viewer mounted but overlays loader
  isGenerating?: boolean
  // Piece 054: explicit build-write guard independent of the legacy generation overlay
  isBuildMutating?: boolean
  generatingMode?: 'default' | 'strawman'
  // Build Narration v2: narration-agnostic chrome slots anchored to the slide.
  // ribbon renders above the slide container, footer below it (both plain flex
  // children — the container's ResizeObserver absorbs their height), frame and
  // placeholder render INSIDE the sized 16:9 box (frame around/over the
  // iframe, placeholder covering it). All slots skipped in fullscreen; the
  // whole prop null/undefined ⇒ byte-identical output to today.
  studioIntroReplay?: React.ReactNode
  stageChrome?: {
    ribbon?: React.ReactNode
    footer?: React.ReactNode
    frame?: React.ReactNode
    placeholder?: React.ReactNode
  } | null
  // Template Builder: the WS session id (source for "Save as Template") + gate
  sessionId?: string | null
  deckOwnerSessionId?: string | null
  templateSavePresentationId?: string | null
  templateBuilderEnabled?: boolean
  onSelectTemplate?: (template: TemplateSelection) => void
  onTemplateOptimizationFailed?: (templateId: string) => void
  templateSelectionLocked?: boolean
  templateModeOn?: boolean
  onTemplateModeChange?: (enabled: boolean) => void
  templateModeAvailable?: boolean
  /** Toolbar template picker fix-forward (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE; the page passes both only with that flag and a composer library). */
  onComposerTemplateAction?: (request: ComposerLibraryRequest) => void
  onOpenComposerLibrary?: () => void
  composeJobs?: SlideComposeThumbnailJob[]
  onRefineSlide?: (target: SlideRefineTarget) => void
  onGenerateSlide?: () => void
  // NEXT_PUBLIC_STUDIO_SESSION_HYGIENE: the user changed the deck's slides by hand (Add / Duplicate / Delete / Reorder). The page
  // passes it only with the flag on and uses it to save the session row on the first such action. Never called by Director.
  onUserDeckEdit?: () => void
  // NEXT_PUBLIC_STUDIO_ONE_LIVE_TAB: set (a hint sentence) only while this tab is paused because the session is live in another tab.
  // Add Slide, Add Element, Theme and Template are then disabled with this hint; viewing and moving between slides stay available.
  studioTabPausedHint?: string
  onReplacePictureReloadDeck?: () => void // REPLACE-PICTURE (NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE): the page's Reload deck, offered after a picture that was stored but not drawn; passed only with the flag on
  // J2 v2 (flag NEXT_PUBLIC_STUDIO_ADD_SLIDE_V2_ENABLED): the page's chat/session settings for the Add Slide pop-up.
  addSlideV2Settings?: AddSlideV2Settings<BuildThemeSelection>
  // PASS2 #3 (flag NEXT_PUBLIC_STUDIO_PANEL_FOCUS): the page hides the slide rail while Add Slide / Add Element is open;
  // the rail's own toggle then calls onStudioRailReveal instead of changing the user's show/hide choice.
  studioRailCollapsed?: boolean
  onStudioRailReveal?: () => void
  thumbnailUrlsBySlide?: Record<number, string>
  templateSnapshot?: TemplateSnapshot | null
  templateSnapshotLoading?: boolean
  templateCurrentSlideIndex?: number
  selectedTemplateElementId?: string | null
  blueprintEditorV2Enabled?: boolean
  onTemplateElementSelect?: (overrideKey: string | null) => void
  onTemplateBlueprintChange?: (blueprint: TemplateBlueprint) => void
  // Expose Layout Service API handlers for external use (e.g., Format Panel)
  onApiReady?: (apis: {
    getSelectionInfo: () => Promise<SelectionInfo | null>
    updateSectionContent: (slideIndex: number, sectionId: string, content: string) => Promise<boolean>
    sendTextBoxCommand: (action: string, params: Record<string, any>) => Promise<any>
    sendElementCommand: (action: string, params: Record<string, any>) => Promise<any>
    // MDC P8: index-based navigation for chat-invoked element placement.
    goToSlide: (slideIndex: number) => Promise<void>
    getStudioIntroductionSafety?: () => StudioIntroductionSafety
    captureStudioElementGeneration?: () => StudioElementGenerationLease | null
    getStudioSaveStatus?: () => SaveStatus // CHAT-STALE-VIEWER-GUARD CHAT-PARITY: the last save status the viewer posted (flag on only)
  } | null) => void
  onStudioIntroductionSafetyChange?: (safety: StudioIntroductionSafety | null) => void
  onComposeApiReady?: (apis: SlideComposeViewerApi | null) => void
}

/** Local observed safety only; this getter performs no iframe command or save. */
export interface StudioIntroductionSafety {
  presentationId: string | null
  presentationUrl: string | null
  ready: boolean
  dirty: boolean
  busy: boolean
  error: boolean
}

/** Local operation lifetime; it adds no native command or service request. */
export interface StudioElementGenerationLease {
  isCurrent: () => boolean
  sendElementCommand: (action: string, params: Record<string, any>) => Promise<any>
}

export interface StudioComposeSelectionContext {
  readonly frameEpoch: object
  readonly continuationKey: object
  readonly loadRevision: number
  readonly interactionRevision: number
  readonly structureRevision: number
  readonly presentationUrl: string
  isCurrent: () => boolean
  readNativeOrder: () => Promise<unknown>
  restoreIdentity: (input: {
    slideId: string
    expectedNativeCount: number | null
    isCurrent: () => boolean
  }) => Promise<{ slideId: string; visualIndex: number; nativeCount: number; verified: true }>
}

export interface SlideComposeViewerApi {
  composePlaceholderAdd: (jobId: string, visualIndex: number, replaceJobId?: string) => Promise<any>
  composeSlideReconcile: (
    jobId: string,
    realSlideIndex: number,
    realSlideId?: string | null,
    presentationId?: string | null,
  ) => Promise<any>
  composePlaceholderUpdate: (
    jobId: string,
    text: string,
    stage?: string | null,
    detail?: string | null,
  ) => Promise<any>
  composePlaceholderFail: (jobId: string) => Promise<any>
  composeGetState: () => Promise<any>
  composeGoToPlaceholder: (jobId: string) => Promise<any>
  composeGoToVisualIndex: (visualIndex: number, options?: { isCurrent?: () => boolean }) => Promise<any>
  composeCaptureSelectionContext?: () => StudioComposeSelectionContext | null
  refineOverlayMark: (jobId: string, slideId: string) => Promise<any>
  refineSlideReconcile: (
    jobId: string,
    oldSlideId: string,
    realSlideId: string,
    presentationId?: string | null,
  ) => Promise<any>
  refineOverlayClear: (jobId: string) => Promise<any>
}

interface SlideInfo {
  index: number
  total: number
}

// Viewer origin for postMessage communication
const VIEWER_ORIGIN = LAYOUT_VIEWER_URL_POLICY.configuredOrigin

/**
 * Send command to iframe via postMessage (cross-origin safe)
 */
type SendCommandOptions = {
  timeoutMs?: number
  expectedJobId?: string | null
  requireRequestId?: boolean
}

function createViewerRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `viewer-request-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function sendCommand(
  iframe: HTMLIFrameElement | null,
  action: string,
  params?: Record<string, any>,
  optionsOrTimeout: number | SendCommandOptions = 5000,
): Promise<any> {
  const options = typeof optionsOrTimeout === 'number'
    ? { timeoutMs: optionsOrTimeout }
    : optionsOrTimeout
  const timeoutMs = options.timeoutMs ?? 5000
  const requestId = createViewerRequestId()
  const requiresStrictResponse = action.startsWith('compose') || action.startsWith('refine')
  const commandParams = requiresStrictResponse && isSlideComposerTraceEnabled()
    ? { ...(params || {}), _sc_trace: true }
    : params

  return new Promise((resolve, reject) => {
    try {
      getLayoutServiceUrl()
    } catch (error) {
      reject(error)
      return
    }
    if (!VIEWER_ORIGIN) {
      reject(new Error("Layout service has no configured viewer origin"))
      return
    }
    if (!iframe) {
      if (requiresStrictResponse) {
        scTrace('viewer.command.error', { action, requestId, params, error: 'Iframe not ready' })
      }
      reject(new Error('Iframe not ready'))
      return
    }

    const targetOrigin = getLayoutViewerOrigin(iframe, VIEWER_ORIGIN)
    let settled = false
    let timeoutId: ReturnType<typeof setTimeout> | null = null

    const settle = (callback: () => void) => {
      if (settled) return
      settled = true
      if (timeoutId) clearTimeout(timeoutId)
      window.removeEventListener('message', handler)
      callback()
    }

    const handler = (event: MessageEvent) => {
      if (!isTrustedLayoutViewerMessage(event, iframe, VIEWER_ORIGIN)) return

      const matches = requiresStrictResponse
        ? isMatchingSlideComposeCommandResponse(event.data, {
            action,
            requestId,
            expectedJobId: options.expectedJobId,
          })
        : event.data?.action === action && (options.requireRequestId
          ? event.data.requestId === requestId
          : !event.data?.requestId || event.data.requestId === requestId)

      if (matches) {
        if (requiresStrictResponse) {
          scTrace('viewer.command.response', {
            action,
            requestId,
            expected_job_id: options.expectedJobId ?? null,
            response: event.data,
          })
        }
        if (event.data.success) {
          settle(() => {
            resolve(event.data)
          })
          reportLayoutCommandAck(action) // NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: other tabs hear about deck-changing acks (no-op with the flag off)
        } else {
          settle(() => {
            const rawError = event.data.error
            const isConflict = event.data.deckChanged === true
              || event.data.code === 'DECK_CHANGED'
              || (typeof rawError === 'string' && rawError.includes('DECK_CHANGED'))
              || Boolean(rawError && typeof rawError === 'object' && (rawError as Record<string, unknown>).code === 'DECK_CHANGED')
            const errorMessage = typeof rawError === 'string' && rawError
              ? rawError
              : rawError && typeof rawError === 'object' && typeof (rawError as Record<string, unknown>).message === 'string'
                ? (isConflict ? `${String((rawError as Record<string, unknown>).message)} (DECK_CHANGED)` : String((rawError as Record<string, unknown>).message))
                : 'Command failed'
            const commandError = new Error(errorMessage) as Error & { code?: string; deckChanged?: boolean }
            if (isConflict) {
              commandError.code = 'DECK_CHANGED'
              commandError.deckChanged = true
            }
            reject(commandError)
          })
        }
      }
    }

    window.addEventListener('message', handler)

    // Timeout after the requested command budget.
    timeoutId = setTimeout(() => {
      if (requiresStrictResponse) {
        scTrace('viewer.command.timeout', {
          action,
          requestId,
          expected_job_id: options.expectedJobId ?? null,
          timeout_ms: timeoutMs,
          params: commandParams,
        })
      }
      settle(() => reject(new Error('Command timeout')))
    }, timeoutMs)

    if (requiresStrictResponse) {
      scTrace('viewer.command.send', {
        action,
        requestId,
        expected_job_id: options.expectedJobId ?? null,
        timeout_ms: timeoutMs,
        params: commandParams,
      })
    }
    iframe.contentWindow?.postMessage({ action, params: commandParams, requestId }, targetOrigin)
  })
}

function postCommand(
  iframe: HTMLIFrameElement | null,
  action: string,
  params?: Record<string, any>,
) {
  if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR) return
  iframe?.contentWindow?.postMessage(
    { action, params, requestId: createViewerRequestId() },
    getLayoutViewerOrigin(iframe, VIEWER_ORIGIN),
  )
}

const STRUCTURAL_DECK_CONFLICT_ACTIONS = new Set([
  'addSlide',
  'deleteSlide',
  'deleteSlides',
  'reorderSlides',
  'duplicateSlide',
  'changeSlideLayout',
  'restoreVersion',
  'updateDerivativeElements',
  'clearDerivativeElements',
  'setTheme',
])

function isDeckChangedCommandReply(data: unknown): boolean {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  const record = data as Record<string, unknown>
  if (record.success !== false) return false
  const action = typeof record.action === 'string'
    ? record.action
    : typeof record.command === 'string'
      ? record.command
      : ''
  if (record.deckChanged === true || record.code === 'DECK_CHANGED') return true
  if (!STRUCTURAL_DECK_CONFLICT_ACTIONS.has(action)) return false
  const error = record.error
  if (typeof error === 'string' && error.includes('DECK_CHANGED')) return true
  if (error && typeof error === 'object' && (error as Record<string, unknown>).code === 'DECK_CHANGED') return true
  return false
}

function isDeckChangedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as { code?: unknown; deckChanged?: unknown; message?: unknown }
  if (record.deckChanged === true || record.code === 'DECK_CHANGED') return true
  return typeof record.message === 'string' && record.message.includes('DECK_CHANGED')
}

const DECK_CONFLICT_TOAST = {
  title: 'This deck was updated',
  description: "Another change updated this deck. Your last change isn't saved yet. Copy your text, then reload the deck.",
  variant: 'destructive' as const,
}

const DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS = 5_000
const READ_LAYOUT_COMMAND_TIMEOUT_MS = 8_000
const MUTATING_LAYOUT_COMMAND_TIMEOUT_MS = 30_000
const CITED_UPSERT_LAYOUT_COMMAND_TIMEOUT_MS = 45_000

const LAYOUT_ELEMENT_COMMAND_TIMEOUTS: Record<string, number> = {
  getElementGeometry: READ_LAYOUT_COMMAND_TIMEOUT_MS,
  getSlideGenerationContext: READ_LAYOUT_COMMAND_TIMEOUT_MS,
  getTemplateSlotCatalog: READ_LAYOUT_COMMAND_TIMEOUT_MS,
  getElementThemeVariants: READ_LAYOUT_COMMAND_TIMEOUT_MS,
  refreshElementThemeMetadata: READ_LAYOUT_COMMAND_TIMEOUT_MS,
  setElementGenerationState: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,

  insertTextBox: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  insertTable: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  insertImage: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  insertChart: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  insertInfographic: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  insertDiagram: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  insertShape: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  deleteElement: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
  deleteTextBox: MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,

  upsertSemanticElement: CITED_UPSERT_LAYOUT_COMMAND_TIMEOUT_MS,
  upsertCitedElement: CITED_UPSERT_LAYOUT_COMMAND_TIMEOUT_MS,
}

function waitForViewerSettle(delayMs: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, delayMs))
}

function isSafeBlankSlideLayout(layout: string | null | undefined): boolean {
  if (typeof layout !== 'string') return false
  const normalized = layout.trim().toLowerCase()
  return normalized === 'b1' || normalized === 'b1-blank'
}

function extractAddedSlideId(result: unknown): string | null {
  if (!result || typeof result !== 'object' || Array.isArray(result)) return null
  const r = result as Record<string, unknown>
  const data = r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? (r.data as Record<string, unknown>) : null
  const slide = r.slide && typeof r.slide === 'object' && !Array.isArray(r.slide) ? (r.slide as Record<string, unknown>) : null
  const dataSlide = data?.slide && typeof data.slide === 'object' && !Array.isArray(data.slide) ? (data.slide as Record<string, unknown>) : null
  const raw = r.slide_id ?? r.slideId ?? data?.slide_id ?? data?.slideId ?? slide?.slide_id ?? slide?.slideId ?? dataSlide?.slide_id ?? dataSlide?.slideId
  return typeof raw === 'string' && raw.trim() ? raw.trim() : null
}

function resolveSaveStatusEditedBlankSlideIds(
  eventData: Record<string, unknown>,
  slides: ReadonlyArray<SlideThumbnail>,
  expectedNativeCount: number,
  isOrderStale: boolean = false,
): { clearAll: boolean; slideIds: string[] } {
  const clearAllResult = { clearAll: true, slideIds: [] as string[] }
  const nativeSlides = slides.filter((slide) => !slide.buildPlaceholder)
  const orderValid = (() => {
    if (isOrderStale || nativeSlides.length === 0) return false
    if (expectedNativeCount > 0 && nativeSlides.length !== expectedNativeCount) return false
    const seenIds = new Set<string>()
    for (let i = 0; i < nativeSlides.length; i += 1) {
      const slide = nativeSlides[i]
      if (typeof slide.actualSlideIndex === 'number' && slide.actualSlideIndex !== i) return false
      const id = typeof slide.slideId === 'string' ? slide.slideId.trim() : ''
      if (!id || seenIds.has(id)) return false
      seenIds.add(id)
    }
    return true
  })()

  const mapIndexToId = (rawIndex: unknown): string | null => {
    if (!orderValid) return null
    if (typeof rawIndex !== 'number' || !Number.isSafeInteger(rawIndex) || rawIndex < 0) return null
    if (rawIndex >= nativeSlides.length) return null
    const id = typeof nativeSlides[rawIndex]?.slideId === 'string' ? nativeSlides[rawIndex].slideId!.trim() : ''
    return id || null
  }

  if (eventData.slides !== undefined) {
    if (!Array.isArray(eventData.slides)) return clearAllResult
    if (eventData.slides.length === 0) {
      const fallbackId = typeof eventData.slideId === 'string' ? eventData.slideId.trim() : ''
      if (fallbackId) return { clearAll: false, slideIds: [fallbackId] }
      if (eventData.slideIndex !== undefined && eventData.slideIndex !== null) {
        const mapped = mapIndexToId(eventData.slideIndex)
        return mapped ? { clearAll: false, slideIds: [mapped] } : clearAllResult
      }
      return clearAllResult
    }
    const dedupIndices = new Set<number>()
    for (const entry of eventData.slides) {
      if (typeof entry !== 'number' || !Number.isSafeInteger(entry) || entry < 0) {
        return clearAllResult
      }
      dedupIndices.add(entry)
    }
    const resolvedIds: string[] = []
    const seenResolved = new Set<string>()
    for (const idx of dedupIndices) {
      const id = mapIndexToId(idx)
      if (!id) return clearAllResult
      if (!seenResolved.has(id)) {
        seenResolved.add(id)
        resolvedIds.push(id)
      }
    }
    return resolvedIds.length > 0 ? { clearAll: false, slideIds: resolvedIds } : clearAllResult
  }

  if (typeof eventData.slideId === 'string' && eventData.slideId.trim()) {
    return { clearAll: false, slideIds: [eventData.slideId.trim()] }
  }
  if (eventData.slideIndex !== undefined && eventData.slideIndex !== null) {
    const mapped = mapIndexToId(eventData.slideIndex)
    return mapped ? { clearAll: false, slideIds: [mapped] } : clearAllResult
  }
  return clearAllResult
}

function isSessionBlankSlideEligibleForLayoutChange(
  slide: Pick<SlideThumbnail, 'slideId' | 'layout'> | null | undefined,
  trackedIds: ReadonlySet<string>,
): boolean {
  if (!slide) return false
  const id = typeof slide.slideId === 'string' ? slide.slideId.trim() : ''
  if (!id || !trackedIds.has(id)) return false
  if (slide.layout && !isSafeBlankSlideLayout(slide.layout)) return false
  return true
}

function resolveStageSlideCounter(input: {
  currentSlide: number
  stageFillingPlanTotal: number | null | undefined
  visualTotalSlides: number
  totalSlides: number
  slideCount: number | null
  studioPartialArtifact: boolean
}): { position: number; total: number | string } {
  const rawPos = Number.isFinite(input.currentSlide) && input.currentSlide >= 1 ? Math.floor(input.currentSlide) : 1
  if (typeof input.stageFillingPlanTotal === 'number' && Number.isFinite(input.stageFillingPlanTotal) && input.stageFillingPlanTotal > 0) {
    const planTotal = Math.floor(input.stageFillingPlanTotal)
    return { position: Math.min(rawPos, planTotal), total: planTotal }
  }
  const persisted = input.totalSlides > 0
    ? Math.floor(input.totalSlides)
    : (typeof input.slideCount === 'number' && Number.isFinite(input.slideCount) && input.slideCount > 0
      ? Math.floor(input.slideCount)
      : (input.visualTotalSlides > 0 ? Math.floor(input.visualTotalSlides) : 0))
  if (persisted > 0) {
    return { position: Math.min(rawPos, persisted), total: persisted }
  }
  return { position: rawPos, total: input.studioPartialArtifact ? '—' : 1 }
}

export interface StudioPartialNativeReadback {
  readonly presentationId: string
  readonly presentationUrl: string
  readonly nativeCount: number
  readonly currentVisualIndex: number
  /** Navigation counts carry no native IDs/order. Only real_order uses the
   * existing strict compose parser; neither kind supplies storage authority. */
  readonly kind: 'navigation' | 'real_order'
  readonly isFrameCurrent: () => boolean
  readonly isCurrent: () => boolean
}

export function PresentationViewer({
  presentationUrl,
  presentationId,
  slideCount,
  slideStructure,
  showControls = true,
  downloadControls,
  onSlideChange,
  studioPartialArtifact = false,
  onStudioPartialNativeReadback,
  onThumbnailInvalidated,
  onThumbnailMutationCapture,
  studioOwnerUserId,
  onStudioFormatRequested,
  studioFormatBusy = false,
  onEditModeChange,
  className = '',
  strawmanPreviewUrl,
  finalPresentationUrl,
  activeVersion = 'final',
  isBlankPresentation = false,
  onVersionSwitch,
  onTextBoxSelected,
  onTextBoxDeselected,
  onElementSelected,
  onElementDeselected,
  onElementDeleted,
  onApiReady,
  onStudioIntroductionSafetyChange,
  onComposeApiReady,
  onOpenGenerationPanel,
  onRefineElementRequested,
  buildThemeSelection = DEFAULT_BUILD_THEME_SELECTION,
  themeSync = IDLE_THEME_SYNC,
  onBuildThemeChange,
  onElementMoved,
  toolbarPortalTarget,
  toolbarOffset = 0,
  connected,
  connecting,
  isGenerating,
  isBuildMutating = false,
  generatingMode,
  studioIntroReplay,
  stageChrome = null,
  completedBuildSnapshot = null,
  railBuildPlan = null, // RAIL-SLIDES-1-MIDBUILD
  stageFillingPlanTotal = null,
  sessionId,
  deckOwnerSessionId,
  templateSavePresentationId,
  templateBuilderEnabled,
  onSelectTemplate,
  onTemplateOptimizationFailed,
  templateSelectionLocked = false,
  templateModeOn = false,
  onTemplateModeChange,
  templateModeAvailable = false,
  onComposerTemplateAction,
  onOpenComposerLibrary,
  composeJobs = [],
  onRefineSlide,
  onGenerateSlide,
  onUserDeckEdit,
  studioTabPausedHint,
  onReplacePictureReloadDeck, // REPLACE-PICTURE
  addSlideV2Settings,
  studioRailCollapsed = false,
  onStudioRailReveal,
  thumbnailUrlsBySlide = {},
  templateSnapshot = null,
  templateSnapshotLoading = false,
  templateCurrentSlideIndex,
  selectedTemplateElementId = null,
  blueprintEditorV2Enabled = false,
  onTemplateElementSelect,
  onTemplateBlueprintChange,
  studioWorkflowRequest = null,
}: PresentationViewerProps) {
  warmStudioFirstPaintConnections(VIEWER_ORIGIN) // STUDIO-FIRST-PAINT (NEXT_PUBLIC_STUDIO_FIRST_PAINT_ENABLED, default off): React hoists the preconnects for Layout and its CDNs into <head>; nothing with the flag off
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const STUDIO_NOTES_SAVE_V2_ENABLED = process.env.NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED === 'true'
  const notesV2BridgeRef = useRef<NotesV2ViewerBridge | null>(null)
  // STUDIO-COMP3-CALL-TILE: state begins
  const studioCallCanvas = useStudioCallCanvas()
  const studioCallRevisionRef = useRef(0)
  const studioCallTargetIndexRef = useRef<number | null>(null)
  const studioCallDirtyRef = useRef(false)
  const [studioCallRevision, setStudioCallRevision] = useState(0)
  const retireStudioCallFrame = useCallback(() => {
    if (!studioCallCanvas) return
    studioCallCanvas.retire(iframeRef.current)
    setStudioCallRevision(++studioCallRevisionRef.current)
  }, [studioCallCanvas])
  // STUDIO-COMP3-CALL-TILE: state ends
  const containerRef = useRef<HTMLDivElement>(null)
  const slideContainerRef = useRef<HTMLDivElement>(null)
  const { toast } = useToast()
  const [isEditMode, setIsEditMode] = useState(false)
  const studioBuildGuardEnabled = process.env.NEXT_PUBLIC_STUDIO_BUILD_GUARD_ENABLED === 'true'
  const BUILD_MUTATING_REASON = 'Available when the build ends.'
  const buildMutating = studioBuildGuardEnabled && Boolean(isBuildMutating || isGenerating)
  const isBuildMutatingRef = useRef(buildMutating)
  isBuildMutatingRef.current = buildMutating
  const isEditModeRef = useRef(isEditMode)
  isEditModeRef.current = isEditMode
  // Fullscreen slide dimensions (calculated via JS for accuracy)
  const [fullscreenSlideSize, setFullscreenSlideSize] = useState<{ width: number; height: number } | null>(null)
  // Normal-mode slide dimensions (fit-contain via ResizeObserver)
  const [normalSlideSize, setNormalSlideSize] = useState<{ width: number; height: number } | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [showTemplateSave, setShowTemplateSave] = useState(false) // Template Builder: Save dialog
  const [showTemplateIngest, setShowTemplateIngest] = useState(false) // Template Ingest: Upload dialog (C-7)
  // Template Ingest (C-7): flag-gated 4th Template-menu item.
  const templateIngestEnabled = process.env.NEXT_PUBLIC_TEMPLATE_INGEST_ENABLED === 'true'
  const [toolbarTemplateMenuOpen, setToolbarTemplateMenuOpen] = useState(false)
  const [toolbarTemplatePickerOpen, setToolbarTemplatePickerOpen] = useState(false)
  const [currentSlide, setCurrentSlide] = useState(1) // Start at 1 (slides are 1-indexed)
  const [totalSlides, setTotalSlides] = useState(slideCount || 0)
  const [visualTotalSlides, setVisualTotalSlides] = useState(slideCount || 0)
  // J2-F4 (flag NEXT_PUBLIC_STUDIO_SLIDE_COUNT_SYNC_ENABLED): the CRUD acks read the counters as they
  // are at commit time so they can move both from one number. Unused with the flag off.
  const slideTotalsRef = useRef({ total: 0, visual: 0 })
  slideTotalsRef.current = { total: totalSlides, visual: visualTotalSlides }
  const [isFullscreen, setIsFullscreen] = useState(false)
  const isFullscreenRef = useRef(isFullscreen); isFullscreenRef.current = isFullscreen // AUDIT-PRESENT-EXIT: the toggle reads the page's own state through a ref (its callback is not rebuilt for it)
  // A4: while Present is on, a separate `?viewOnly=true` frame covers the editing frame so audiences
  // never see authoring placeholders. Flag NEXT_PUBLIC_PRESENT_VIEW_ONLY_ENABLED, default off = unchanged.
  const presentViewOnlyEnabled = isPresentViewOnlyEnabled()
  const [presentFrameFailed, setPresentFrameFailed] = useState(false)
  const presentFrameRef = useRef<HTMLIFrameElement | null>(null) // the view-only frame, once initialised
  const presentSlideIndexRef = useRef<number | null>(null) // last slide it reported, 0-based
  const presentViewOnlyActiveRef = useRef(false)
  const studioShell = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
  const deckSyncBuildingRef = useRef(false) // DECK-SYNC-TRUTH (NEXT_PUBLIC_STUDIO_DECK_SYNC_TRUTH): a build is in progress; the poll's interval reads it fresh, as the poll effect does not list isGenerating
  deckSyncBuildingRef.current = !studioShell || Boolean(isGenerating) || Boolean(studioPartialArtifact) || buildMutating // DECK-SYNC-TRUTH: outside the Studio shell, and while a build runs (isGenerating, or the partial artifact that also carries the rail's mid-build plan), the grow-only floor stays
  // PASS2 #5 (flag NEXT_PUBLIC_STUDIO_TOOLBAR_CLEANUP, exact "true", default off, Studio shell only): the toolbar loses its
  // dead "Templates — coming soon" control, and Present moves from the slide footer to the end of the authoring strip, as in
  // the mockup. Off: the toolbar and footer are exactly as before.
  const studioToolbarCleanup = studioShell && process.env.NEXT_PUBLIC_STUDIO_TOOLBAR_CLEANUP === 'true'
  const authoringStripRef = useRef<HTMLDivElement>(null)
  const [studioAuthoringPortalTarget, setStudioAuthoringPortalTarget] = useState<HTMLDivElement | null>(null)
  const [studioPresentPortalTarget, setStudioPresentPortalTarget] = useState<HTMLDivElement | null>(null)
  // PASS2 rail v2 (flag NEXT_PUBLIC_STUDIO_SLIDE_RAIL_V2): the rail opens at the mockup's 140 px; a remembered width still wins.
  const [thumbnailWidth, setThumbnailWidth] = useState(STUDIO_SLIDE_RAIL_V2 ? SLIDE_RAIL_V2_DEFAULT_WIDTH : 120)
  const thumbnailResizeRef = useRef<{ startX: number; width: number } | null>(null)
  const thumbnailPreferenceKey = 'deckster_studio_v4_thumbnail_width'
  const clampThumbnailWidth = (width: number) => Math.max(96, Math.min(180, Math.round(width)))
  const rememberThumbnailWidth = (width: number) => {
    const bounded = clampThumbnailWidth(width)
    setThumbnailWidth(bounded)
    try { localStorage.setItem(thumbnailPreferenceKey, String(bounded)) } catch { /* Optional preference. */ }
  }
  useEffect(() => {
    if (!studioShell) return
    try {
      const saved = localStorage.getItem(thumbnailPreferenceKey)
      if (saved !== null && Number.isFinite(Number(saved))) setThumbnailWidth(clampThumbnailWidth(Number(saved)))
    } catch { /* Storage restrictions do not block the canvas. */ }
  }, [studioShell])
  useEffect(() => {
    if (!studioShell || isFullscreen || !showControls) return
    const container = authoringStripRef.current
    if (!container) return
    const revealAuthoringFocus = (event: FocusEvent) => {
      const control = event.target
      if (!(control instanceof HTMLElement) || !container.contains(control)) return
      const bounds = container.getBoundingClientRect()
      const focused = control.getBoundingClientRect()
      const style = getComputedStyle(control)
      const outline = style.outlineStyle === 'none' ? 0 : Math.max(
        0, (parseFloat(style.outlineWidth) || 0) + (parseFloat(style.outlineOffset) || 0),
      )
      const left = bounds.left + container.clientLeft
      const right = left + container.clientWidth
      const delta = focused.left - outline < left
        ? focused.left - outline - left
        : Math.max(0, focused.right + outline - right)
      if (delta) container.scrollLeft += delta
    }
    // Reveal just this strip; leave keyboard focus and the page position intact.
    container.addEventListener('focusin', revealAuthoringFocus)
    return () => container.removeEventListener('focusin', revealAuthoringFocus)
  }, [studioShell, isFullscreen, showControls, studioAuthoringPortalTarget])
  const [showThumbnails, setShowThumbnails] = useState(true) // Show by default
  const thumbnailVisibilityInitializedRef = useRef(false)
  useEffect(() => {
    if (thumbnailVisibilityInitializedRef.current) return
    thumbnailVisibilityInitializedRef.current = true
    // Initialize once after hydration; native toggles and later resizing own the choice.
    if (studioShell && window.innerWidth <= 666) setShowThumbnails(false)
  }, [studioShell])
  const [showToolbar, setShowToolbar] = useState(true) // For auto-hide in fullscreen
  const [iframeReady, setIframeReady] = useState(false)
  const [loadedApprovedNavigationUrl, setLoadedApprovedNavigationUrl] = useState<string | null>(null)
  const [pollingFailureCount, setPollingFailureCount] = useState(0)
  const lastSlideInfoRef = useRef<{ slide: number; total: number; visualTotal: number } | null>(null)
  const diagramStateTimersRef = useRef<Map<string, number>>(new Map())
  const pendingDiagramStatesRef = useRef<Map<string, DiagramRendererStateUpdate>>(new Map())
  const onSlideChangeRef = useRef(onSlideChange)
  const onEditModeChangeRef = useRef(onEditModeChange) // INSERT-PERSIST: read at call time so the element-command callback keeps its identity
  onEditModeChangeRef.current = onEditModeChange // INSERT-PERSIST
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved')
  // Native saves can race React renders. Only a trusted saved/no-pending event
  // clears a dirty history; forceSave/getPendingChanges fallbacks do not prove it.
  const nativeSnapshotDirtyRef = useRef(false)
  const [nativeSnapshotSafetyRevision, setNativeSnapshotSafetyRevision] = useState(0)
  const [buildSnapshotRevision, setBuildSnapshotRevision] = useState(0)
  const completedSnapshotRef = useRef<string | null>(null)
  const snapshotProbeRef = useRef<object | null>(null)
  const snapshotSelectionRef = useRef<{ source: string; index: number; restoring?: boolean } | null>(null)
  const [nativeReadySource, setNativeReadySource] = useState<string | null>(null)
  const snapshotCurrentSlideRef = useRef(currentSlide)
  snapshotCurrentSlideRef.current = currentSlide
  const nativeSnapshotStructureEditedRef = useRef(false)
  // Delete dialog state
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [slidesToDelete, setSlidesToDelete] = useState<number[] | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  // Multi-select state for slide thumbnails
  const [selectedSlideIndices, setSelectedSlideIndices] = useState<number[]>([])
  // Track when CRUD operations have modified slides (invalidates stale slideStructure)
  const [slidesModifiedByCrud, setSlidesModifiedByCrud] = useState(false)
  // Piece 063 (NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED): track slide IDs created by manual blank creation in THIS session only; clear on edit or reload.
  const safeSlideMenuEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'
  const [sessionManualBlankSlideIds, setSessionManualBlankSlideIds] = useState<string[]>([])
  const sessionManualBlankSlideIdsRef = useRef<Set<string>>(new Set())
  const slideThumbnailsRef = useRef<SlideThumbnail[]>([])
  const staleSessionBlankOrderThumbnailsRef = useRef<SlideThumbnail[] | null>(null)
  const clearSessionManualBlankSlidesForSaveEventRef = useRef<(eventData: Record<string, unknown>) => void>(() => {})
  const recordSessionManualBlankSlideId = useCallback((slideId: string | null | undefined) => {
    if (!safeSlideMenuEnabled) return
    const id = typeof slideId === 'string' ? slideId.trim() : ''
    if (!id || sessionManualBlankSlideIdsRef.current.has(id)) return
    sessionManualBlankSlideIdsRef.current.add(id)
    setSessionManualBlankSlideIds(Array.from(sessionManualBlankSlideIdsRef.current))
  }, [safeSlideMenuEnabled])
  const clearSessionManualBlankSlideId = useCallback((slideId?: string | null) => {
    if (!safeSlideMenuEnabled) return
    const id = typeof slideId === 'string' ? slideId.trim() : ''
    if (id) {
      if (!sessionManualBlankSlideIdsRef.current.delete(id)) return
      setSessionManualBlankSlideIds(Array.from(sessionManualBlankSlideIdsRef.current))
      return
    }
    if (sessionManualBlankSlideIdsRef.current.size === 0) return
    sessionManualBlankSlideIdsRef.current.clear()
    setSessionManualBlankSlideIds([])
  }, [safeSlideMenuEnabled])
  const clearCurrentSessionManualBlankSlide = useCallback((slideIndexOverride?: number | null) => {
    if (!safeSlideMenuEnabled || sessionManualBlankSlideIdsRef.current.size === 0) return
    const idx = typeof slideIndexOverride === 'number' && slideIndexOverride >= 0
      ? slideIndexOverride
      : Math.max(0, snapshotCurrentSlideRef.current - 1)
    const id = slideThumbnailsRef.current[idx]?.slideId
    clearSessionManualBlankSlideId(id || null)
  }, [safeSlideMenuEnabled, clearSessionManualBlankSlideId])
  const recordSessionManualBlankSlideIdRef = useRef(recordSessionManualBlankSlideId)
  recordSessionManualBlankSlideIdRef.current = recordSessionManualBlankSlideId
  const clearSessionManualBlankSlideIdRef = useRef(clearSessionManualBlankSlideId)
  clearSessionManualBlankSlideIdRef.current = clearSessionManualBlankSlideId
  const clearCurrentSessionManualBlankSlideRef = useRef(clearCurrentSessionManualBlankSlide)
  clearCurrentSessionManualBlankSlideRef.current = clearCurrentSessionManualBlankSlide
  // NEXT_PUBLIC_STUDIO_SESSION_HYGIENE: every manual slide mutation (add, duplicate, delete, reorder) raises the flag above, so
  // its false -> true edge is the one place that sees them all. No prop (flag off) = no call.
  const onUserDeckEditRef = useRef(onUserDeckEdit)
  useEffect(() => { onUserDeckEditRef.current = onUserDeckEdit }, [onUserDeckEdit])
  useEffect(() => { if (slidesModifiedByCrud) onUserDeckEditRef.current?.() }, [slidesModifiedByCrud])
  const [isSlideMutationPending, setIsSlideMutationPending] = useState(false)
  const slideMutationPendingRef = useRef(false)
  // Publication survives release of the busy lease, so queued React updates
  // remain owned until a newer structural intent or frame/deck retires them.
  const studioNativeMutationPublicationRef = useRef<object | null>(null)
  // A native reload retires publication, but its latest logical operation may
  // still need an honest check-result notice. New intent/deck/mount wins.
  const studioNativeMutationIntentRef = useRef<object | null>(null)
  const studioDeleteDialogRef = useRef<{
    indices: number[]; open: boolean; submitted: boolean; isCurrent: () => boolean
  } | null>(null)
  const viewerInteractionIntentRef = useRef(0)
  // Manual navigation can retire automatic selection without retiring owned
  // structural counts/metadata. Poll movement is not a manual-intent receipt.
  const studioSlideNavigationRevisionRef = useRef(0)
  const studioManualSlideNavigationRef = useRef<{
    revision: number; iframe: HTMLIFrameElement; isCurrent: () => boolean
    selectedId: Promise<string | null>
  } | null>(null)
  const studioComposeLoadRevisionRef = useRef(0)
  const studioComposeLoadedFrameRef = useRef<{
    iframe: HTMLIFrameElement; source: string; nativeWindow: Window | null; revision: number
  } | null>(null)
  const studioComposeContinuationRef = useRef<{ key: string; deckOwner: object; token: object } | null>(null)
  const studioSaveRequestRef = useRef<object | null>(null)
  const slideMutationMountRef = useRef({ active: true, generation: 0 })
  const thumbnailNativeRevisionRef = useRef(0)
  const thumbnailMetadataRef = useRef({ structure: slideStructure, revision: 0 })
  if (thumbnailMetadataRef.current.structure !== slideStructure) {
    thumbnailMetadataRef.current = { structure: slideStructure, revision: thumbnailMetadataRef.current.revision + 1 }
  }
  const [studioCanonicalThumbnails, setStudioCanonicalThumbnails] = useState<{
    owner: object; nativeRevision: number; metadataRevision: number; rows: SlideThumbnail[]
  } | null>(null)
  const slideMutationRequestRef = useRef<{
    owner: object
    mountGeneration: number
    iframe: HTMLIFrameElement
    isCurrent?: () => boolean
    reportUnconfirmed?: () => void
    operation?: 'add'
  } | null>(null)
  const toolbarDropdownPortalContainer = isFullscreen ? containerRef.current ?? undefined : undefined
  // Text box selection state
  const [selectedTextBoxId, setSelectedTextBoxId] = useState<string | null>(null)
  // Version history panel state
  const [showVersionHistory, setShowVersionHistory] = useState(false)
  const [showPresentationSettings, setShowPresentationSettings] = useState(false)
  useEffect(() => { if (process.env.NEXT_PUBLIC_STUDIO_CHAT_PARITY_IDENTITY !== 'true') return; let bus: typeof import('@/lib/studio-chat-parity').chatParityBus | null = null; void import('@/lib/studio-chat-parity').then(mod => { bus = mod.chatParityBus; bus.openMaster = () => { if (isBuildMutatingRef.current) return; setShowPresentationSettings(true) } }); return () => { if (bus) bus.openMaster = null } }, []) // CHAT-PARITY (NEXT_PUBLIC_STUDIO_CHAT_PARITY_IDENTITY, read inline): a chat footer / logo request opens the Master panel, the Show menu's own "Master…"; the bus is loaded inside the gated effect so the viewer's proofs see no new import
  // CHAT-PARITY-VIEWER (NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS, default off, with NEXT_PUBLIC_STUDIO_CHAT_COMMANDS, NEXT_PUBLIC_STUDIO_CHAT_CLEAN and the Studio shell): the composer's "/" commands drive this viewer through ONE small bus (lib/studio-chat-parity-viewer.ts). The refs are plain; nothing below reads or loads anything with the flags off.
  const chatParityViewerLive = useRef<import('@/lib/studio-chat-parity-viewer').ViewerHandle | null>(null) // CHAT-PARITY-VIEWER: this render's { state, actions }: the state is what the buttons read, each action calls the handler the matching button calls
  const chatParityViewerMod = useRef<typeof import('@/lib/studio-chat-parity-viewer') | null>(null) // CHAT-PARITY-VIEWER: the bus module, once the gated effect below has loaded it
  const chatParityLayoutDone = useRef(false) // CHAT-PARITY-VIEWER: raised by handleChangeLayout's own success path, so /layout says it only after the viewer confirmed it
  const chatParityWorkspaceLive = useRef<import('@/lib/studio-chat-parity-workspace').WorkspacePart | null>(null) // CHAT-PARITY-WORKSPACE: this render's Template Mode part (what the Template menu's toggle reads, and its handler) for the workspace "/" commands
  const chatParityWorkspaceMod = useRef<typeof import('@/lib/studio-chat-parity-workspace') | null>(null) // CHAT-PARITY-WORKSPACE: the workspace bus module, once the gated effect below has loaded it
  const [showThemePanel, setShowThemePanel] = useState(false)
  const handledWorkflowRef = useRef<string | null>(null)


  const viewerUrlDecision = useMemo(
    () => evaluateLayoutViewerUrl(presentationUrl, LAYOUT_VIEWER_URL_POLICY),
    [presentationUrl],
  )
  const approvedPresentationUrl = !LAYOUT_URL_CONFIG_ERROR && viewerUrlDecision.status === 'allowed'
    ? viewerUrlDecision.url
    : null
  const templateSaveGate = getTemplateSaveGate({
    templateBuilderEnabled,
    sessionId,
    deckOwnerSessionId,
    presentationUrl: approvedPresentationUrl,
    presentationId,
    finalPresentationUrl,
    templateSavePresentationId,
    activeVersion,
    isBlankPresentation,
    templateModeOn,
  })
  const canSaveTemplate = !studioPartialArtifact && !buildMutating && templateSaveGate.canSave
  // PASS2D A3 (NEXT_PUBLIC_STUDIO_THEME_BLANK_NOTE, default off): what the Theme dialog says on the blank canvas. Null with the flag off, and then the dialog gets no new prop.
  const themeBlankCopy = themeBlankNote(STUDIO_THEME_BLANK_NOTE_ENABLED, isBlankPresentation)
  const resolvedTemplateSavePresentationId = studioPartialArtifact ? null : templateSaveGate.sourcePresentationId
  // View mode toggles (grid, borders, edit) - only shown in non-fullscreen
  const [isGridActive, setIsGridActive] = useState(false)
  const [isBordersActive, setIsBordersActive] = useState(false)
  const viewerReadyCheckEnabled = process.env.NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK === 'true'
  const viewerReadyEditingBlockedRef = useRef(false)
  const [viewerReadyRetryState, setViewerReadyRetryState] = useState<{ baseUrl: string | null; count: number }>({
    baseUrl: null,
    count: 0,
  })
  const viewerReadyRetryRevision = viewerReadyCheckEnabled && viewerReadyRetryState.baseUrl === approvedPresentationUrl
    ? viewerReadyRetryState.count
    : 0
  const approvedIframeNavigationUrl = useMemo(() => {
    const base = buildSnapshotNavigationUrl(approvedPresentationUrl, studioShell ? buildSnapshotRevision : 0)
    return viewerReadyCheckEnabled ? buildViewerRetryNavigationUrl(base, viewerReadyRetryRevision) : base
  }, [approvedPresentationUrl, studioShell, buildSnapshotRevision, viewerReadyCheckEnabled, viewerReadyRetryRevision])
  // LAYOUT-TICKET (NEXT_PUBLIC_STUDIO_LAYOUT_TICKET_ENABLED, default off): the editing frame loads with a minted viewer ticket, renewed in place by lib/studio-layout-viewer-ticket.ts. Off: exactly approvedIframeNavigationUrl.
  const ticketedIframeSrc = useLayoutViewerTicketSrc(approvedIframeNavigationUrl, presentationId)
  // VERSION-HISTORY-V2 (NEXT_PUBLIC_STUDIO_VERSION_HISTORY_V2, default off): the profile menu's "Version history" opens the panel of the deck on screen. The opener exists only while a deck is loaded.
  const [versionHistoryV2Open, setVersionHistoryV2Open] = useState(false) // VERSION-HISTORY-V2
  useEffect(() => { // VERSION-HISTORY-V2
    if (!STUDIO_VERSION_HISTORY_V2_ENABLED || !VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR) return // VERSION-HISTORY-V2
    if (!approvedIframeNavigationUrl) { setVersionHistoryV2Open(false); return } // VERSION-HISTORY-V2: no deck on screen, nothing to open
    return versionHistoryBridge.register(() => setVersionHistoryV2Open(true)) // VERSION-HISTORY-V2
  }, [approvedIframeNavigationUrl]) // VERSION-HISTORY-V2
  const presentViewOnlyActive = presentViewOnlyEnabled && isFullscreen && !presentFrameFailed && !!approvedIframeNavigationUrl
  presentViewOnlyActiveRef.current = presentViewOnlyActive
  // A4: the deck size the Present slide index stays inside (the visual count includes in-deck placeholders).
  const presentSlideTotal = Math.max(visualTotalSlides || 0, totalSlides || 0)
  const slideMutationOwnerRef = useRef({
    userId: studioOwnerUserId ?? null,
    presentationId: presentationId ?? null,
    source: approvedIframeNavigationUrl,
    sessionId: sessionId ?? null,
    deckOwnerSessionId: deckOwnerSessionId ?? null,
    activeVersion,
    generation: 0,
  })
  if (studioShell && (
    slideMutationOwnerRef.current.userId !== (studioOwnerUserId ?? null)
    ||
    slideMutationOwnerRef.current.presentationId !== (presentationId ?? null)
    || slideMutationOwnerRef.current.source !== approvedIframeNavigationUrl
    || slideMutationOwnerRef.current.sessionId !== (sessionId ?? null)
    || slideMutationOwnerRef.current.deckOwnerSessionId !== (deckOwnerSessionId ?? null)
    || slideMutationOwnerRef.current.activeVersion !== activeVersion
  )) {
    slideMutationOwnerRef.current = {
      userId: studioOwnerUserId ?? null,
      presentationId: presentationId ?? null,
      source: approvedIframeNavigationUrl,
      sessionId: sessionId ?? null,
      deckOwnerSessionId: deckOwnerSessionId ?? null,
      activeVersion,
      generation: slideMutationOwnerRef.current.generation + 1,
    }
    // A different viewer may admit its own slide mutation while the original
    // receipt continues settling. Its eventual finally cannot release this gate.
    slideMutationRequestRef.current = null
    slideMutationPendingRef.current = false
    studioNativeMutationPublicationRef.current = null
    studioNativeMutationIntentRef.current = null
    studioDeleteDialogRef.current = null
    studioManualSlideNavigationRef.current = null
    studioSaveRequestRef.current = null
  }
  const renderSlideMutationOwner = slideMutationOwnerRef.current
  const studioComposeDeckOwnerKey = JSON.stringify([studioOwnerUserId, presentationId, sessionId,
    deckOwnerSessionId, activeVersion])
  const studioComposeDeckOwnerRef = useRef({ key: studioComposeDeckOwnerKey, token: {} })
  if (studioComposeDeckOwnerRef.current.key !== studioComposeDeckOwnerKey) {
    studioComposeDeckOwnerRef.current = { key: studioComposeDeckOwnerKey, token: {} }
  }
  const [studioFormatSelection, setStudioFormatSelection] = useState<StudioFormatSelectionHandle | null>(null)
  const studioFormatSelectionRef = useRef<StudioFormatSelectionHandle | null>(null)
  const studioArrangeSelectionRef = useRef<unknown>(null) // STUDIO-ARRANGE: the selection event's properties, for the selection handle created next
  const studioFormatModeRef = useRef({ enabled: templateModeOn, revision: 0 })
  if (studioFormatModeRef.current.enabled !== templateModeOn) {
    studioFormatModeRef.current = { enabled: templateModeOn, revision: studioFormatModeRef.current.revision + 1 }
    // Retire at render admission, before effects; leaving Template Mode does
    // not revive a captured ordinary-slide selection.
    studioFormatSelectionRef.current = null
  }
  const studioFormatSlideRef = useRef({ index: currentSlide, revision: 0 })
  if (studioFormatSlideRef.current.index !== currentSlide) {
    studioFormatSlideRef.current = { index: currentSlide, revision: studioFormatSlideRef.current.revision + 1 }
  }
  const studioFormatBusyRef = useRef(studioFormatBusy)
  studioFormatBusyRef.current = studioFormatBusy
  // Piece 054: close viewer mutation panels/dialogs and exit edit mode on entry into buildMutating.
  const prevBuildMutatingRef = useRef(false)
  useEffect(() => {
    const entered = buildMutating && !prevBuildMutatingRef.current
    prevBuildMutatingRef.current = buildMutating
    if (!entered) return
    studioDeleteDialogRef.current = null
    setShowDeleteDialog(false)
    setSlidesToDelete(null)
    setShowTemplateSave(false)
    setShowTemplateIngest(false)
    setShowPresentationSettings(false)
    setShowThemePanel(false)
    setShowVersionHistory(false)
    setToolbarTemplateMenuOpen(false)
    setToolbarTemplatePickerOpen(false)
    studioFormatSelectionRef.current = null
    setStudioFormatSelection(null)
    if (isEditModeRef.current) {
      if (iframeRef.current) postCommand(iframeRef.current, 'exitEditMode')
      setIsEditMode(false)
      onEditModeChangeRef.current?.(false)
    }
  }, [buildMutating])
  const onThumbnailInvalidatedRef = useRef(onThumbnailInvalidated)
  onThumbnailInvalidatedRef.current = onThumbnailInvalidated
  // F8/S-03 rail identity: the post-ack closures below re-read Layout's slide inventory through this.
  const slideRailRefreshRef = useRef<() => void>(() => {})
  const captureThumbnailInvalidation = useCallback((retireMapping = true) => {
    const owner = renderSlideMutationOwner
    const iframe = iframeRef.current
    const mountGeneration = slideMutationMountRef.current.generation
    // Every structural intent (duplicate/delete/reorder/layout as well as Add)
    // retires the injected snapshot-count proof before its native command.
    if (studioShell && owner.presentationId && iframe
      && slideMutationMountRef.current.active
      && slideMutationMountRef.current.generation === mountGeneration
      && slideMutationOwnerRef.current === owner) {
      viewerInteractionIntentRef.current += 1
      nativeSnapshotStructureEditedRef.current = true
      if (retireMapping) {
        thumbnailNativeRevisionRef.current += 1
        setStudioCanonicalThumbnails(null)
      }
    }
    return () => {
      if (!studioShell || !owner.presentationId || !iframe ||
        !slideMutationMountRef.current.active ||
        slideMutationMountRef.current.generation !== mountGeneration ||
        slideMutationOwnerRef.current !== owner || iframeRef.current !== iframe) return
      onThumbnailInvalidatedRef.current?.(owner.presentationId)
      slideRailRefreshRef.current()
    }
  }, [studioShell, renderSlideMutationOwner])
  const captureStudioNativeSlideFrame = useCallback(() => {
    const owner = renderSlideMutationOwner
    const iframe = iframeRef.current
    if (!iframe) return null
    if (!studioShell) return { iframe, isCurrent: () => true, isLogicalCurrent: () => true }
    const mount = slideMutationMountRef.current.generation
    const source = iframe.src
    const nativeWindow = iframe.contentWindow
    const loaded = studioComposeLoadedFrameRef.current
    const deck = studioComposeDeckOwnerRef.current.token
    let retired = false
    const isLogicalCurrent = () => slideMutationMountRef.current.active
      && slideMutationMountRef.current.generation === mount
      && studioComposeDeckOwnerRef.current.token === deck
      && viewerSrcMatchesApproved(source, slideMutationOwnerRef.current.source) // LAYOUT-TICKET-READY (PL-62): the raw src carries ?t=<ticket> when ticketing is on; the owner's source is the approved URL
    const isCurrent = () => {
      if (retired) return false
      const current = isLogicalCurrent() && slideMutationOwnerRef.current === owner
        && iframeRef.current === iframe && iframe.src === source && iframe.contentWindow === nativeWindow
        && Boolean(nativeWindow && loaded && loaded.iframe === iframe && viewerSrcMatchesApproved(source, loaded.source) // LAYOUT-TICKET-READY (PL-62)
          && loaded.nativeWindow === nativeWindow && loaded.revision === studioComposeLoadRevisionRef.current)
        && studioComposeLoadedFrameRef.current === loaded && viewerSrcMatchesApproved(source, owner.source) // LAYOUT-TICKET-READY (PL-62)
      if (!current) retired = true
      return current
    }
    return isCurrent() ? { iframe, isCurrent, isLogicalCurrent } : null
  }, [studioShell, renderSlideMutationOwner])
  const beginStudioManualSlideNavigation = useCallback((targetIndex: number) => {
    if (!studioShell) return null
    // STUDIO-COMP3-CALL-TILE: navigation begins
    if (studioCallCanvas) {
      studioCallTargetIndexRef.current = targetIndex
      retireStudioCallFrame()
    }
    // STUDIO-COMP3-CALL-TILE: navigation ends
    const revision = ++studioSlideNavigationRevisionRef.current
    studioManualSlideNavigationRef.current = null
    // Only a pending Add can self-navigate without a frame reload. Capture a
    // real selected ID for that recovery; no ordinary navigation read is added.
    if (slideMutationRequestRef.current?.operation !== 'add') return null
    const frame = captureStudioNativeSlideFrame()
    if (!frame) return null
    let settle: (id: string | null) => void = () => {}
    const selectedId = new Promise<string | null>(resolve => { settle = resolve })
    const record = { revision, iframe: frame.iframe, selectedId,
      isCurrent: () => studioManualSlideNavigationRef.current === record
        && studioSlideNavigationRevisionRef.current === revision && frame.isCurrent() }
    studioManualSlideNavigationRef.current = record
    let started = false
    return {
      capture: async () => {
        if (started) return
        started = true
        let id: string | null = null
        try {
          if (record.isCurrent()) {
            const order = parseStudioNativeSlideOrder(await sendCommand(frame.iframe, 'composeGetState', {}, {
              timeoutMs: READ_LAYOUT_COMMAND_TIMEOUT_MS,
            }))
            if (record.isCurrent() && order?.currentVisualIndex === targetIndex) id = order.slideIds[targetIndex] ?? null
          }
        } catch { /* Optional identity proof never guesses or repeats Add. */ }
        settle(id)
      },
      cancel: () => { started = true; settle(null) },
    }
  }, [studioShell, captureStudioNativeSlideFrame, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: navigation deps
  const beginStudioNativeSlideMutation = useCallback((operation = 'slide change') => {
    if (isBuildMutatingRef.current) return null
    if (typeof viewerReadyEditingBlockedRef !== 'undefined' && viewerReadyEditingBlockedRef.current) return null
    const frame = captureStudioNativeSlideFrame()
    if (!frame) return null
    if (!studioShell) return {
      ...frame, release: () => {}, reportUnconfirmed: (_operation: string) => {},
      commit: <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => setter(value),
      commitSelection: <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => setter(value),
    }
    const owner = renderSlideMutationOwner
    const mount = slideMutationMountRef.current.generation
    const navigationRevision = studioSlideNavigationRevisionRef.current
    const pending = slideMutationRequestRef.current
    if (pending && (pending.owner !== owner || pending.mountGeneration !== mount
      || pending.iframe !== frame.iframe || pending.isCurrent?.() === false)) {
      slideMutationRequestRef.current = null
      slideMutationPendingRef.current = false
    }
    if (slideMutationPendingRef.current) return null
    retireStudioCallFrame() // STUDIO-COMP3-CALL-TILE
    const request = { owner, mountGeneration: mount, iframe: frame.iframe,
      isCurrent: () => false, reportUnconfirmed: () => {} }
    studioNativeMutationPublicationRef.current = request
    studioNativeMutationIntentRef.current = request
    const isLogicalCurrent = () => studioNativeMutationPublicationRef.current === request && frame.isLogicalCurrent()
    const isCurrent = () => isLogicalCurrent() && frame.isCurrent()
    request.isCurrent = isCurrent
    slideMutationRequestRef.current = request
    slideMutationPendingRef.current = true
    setIsSlideMutationPending(previous => isLogicalCurrent() ? true : previous)
    let reported = false
    const reportUnconfirmed = (label = operation) => {
      if (reported || studioNativeMutationIntentRef.current !== request || !frame.isLogicalCurrent()
        || !viewerSrcMatchesApproved(iframeRef.current?.src, owner.source)) return // LAYOUT-TICKET-READY (PL-62): the frame's src carries ?t=<ticket> when ticketing is on
      reported = true
      toast({ title: 'Check slide result',
        description: `The ${label} result could not be confirmed. Check the slide list before trying again.`,
        variant: 'destructive' })
    }
    request.reportUnconfirmed = () => reportUnconfirmed()
    return {
      iframe: frame.iframe, isCurrent, isLogicalCurrent,
      commit: <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
        if (isCurrent()) setter(previous => isCurrent() ? value : previous)
      },
      commitSelection: <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
        const selected = () => isCurrent() && studioSlideNavigationRevisionRef.current === navigationRevision
        if (selected()) setter(previous => selected() ? value : previous)
      },
      reportUnconfirmed,
      release: () => {
        if (slideMutationRequestRef.current !== request) return
        slideMutationRequestRef.current = null
        slideMutationPendingRef.current = false
        // Releasing this request's busy UI does not publish native slide data.
        setIsSlideMutationPending(previous => isLogicalCurrent() ? false : previous)
      },
    }
  }, [captureStudioNativeSlideFrame, studioShell, renderSlideMutationOwner, toast, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: mutation deps
  const beginStudioViewerInteraction = useCallback(() => {
    retireStudioCallFrame() // STUDIO-COMP3-CALL-TILE
    const owner = renderSlideMutationOwner
    const mountGeneration = slideMutationMountRef.current.generation
    const iframe = iframeRef.current
    const source = iframe?.src
    const nativeWindow = iframe?.contentWindow
    const intent = ++viewerInteractionIntentRef.current
    const isSourceCurrent = () => Boolean(
      iframe
      && slideMutationMountRef.current.active
      && slideMutationMountRef.current.generation === mountGeneration
      && slideMutationOwnerRef.current === owner
      && iframeRef.current === iframe
      && iframe.src === source && iframe.contentWindow === nativeWindow
    )
    const isCurrent = () => isSourceCurrent() && viewerInteractionIntentRef.current === intent
    return { iframe, isCurrent, isSourceCurrent }
  }, [renderSlideMutationOwner, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: interaction deps
  useEffect(() => {
    slideMutationMountRef.current.active = true
    return () => {
      slideMutationMountRef.current.active = false
      slideMutationMountRef.current.generation += 1
      if (studioShell) {
        slideMutationRequestRef.current = null
        slideMutationPendingRef.current = false
        studioNativeMutationPublicationRef.current = null
        studioNativeMutationIntentRef.current = null
        studioDeleteDialogRef.current = null
        studioManualSlideNavigationRef.current = null
      }
    }
  }, [studioShell])
  useEffect(() => {
    if (studioShell) setIsSlideMutationPending(slideMutationPendingRef.current)
    if (studioShell && !studioSaveRequestRef.current) setIsSaving(false)
    if (studioShell && !studioDeleteDialogRef.current) {
      setIsDeleting(false)
      setShowDeleteDialog(false)
      setSlidesToDelete(null)
    }
  }, [studioShell, renderSlideMutationOwner])
  const viewerHasLoaded = Boolean(
    iframeReady &&
    approvedIframeNavigationUrl &&
    loadedApprovedNavigationUrl === approvedIframeNavigationUrl
  )
  // Piece 073 (NEXT_PUBLIC_STUDIO_VIEWER_READY_CHECK, default OFF): track readiness separately per (frame, approved URL, navigation revision) with a 20s timeout.
  const viewerReadyLastUrlRef = useRef<string | null>(approvedIframeNavigationUrl)
  const viewerReadyNavRevisionRef = useRef(0)
  const viewerReadyLoadedForNavRevRef = useRef(-1)
  if (viewerReadyCheckEnabled && viewerReadyLastUrlRef.current !== approvedIframeNavigationUrl) {
    viewerReadyLastUrlRef.current = approvedIframeNavigationUrl
    viewerReadyNavRevisionRef.current += 1
    viewerReadyLoadedForNavRevRef.current = -1
  }
  const [viewerReadyNavRevision, setViewerReadyNavRevision] = useState(0)
  const effectiveViewerReadyNavRevision = viewerReadyCheckEnabled ? viewerReadyNavRevisionRef.current : 0
  const [viewerReadyProof, setViewerReadyProof] = useState<{
    frame: HTMLIFrameElement | null
    approvedUrl: string
    navigationRevision: number
  } | null>(null)
  const [viewerReadyFailure, setViewerReadyFailure] = useState<{
    approvedUrl: string
    navigationRevision: number
    reason: 'error' | 'timeout'
  } | null>(null)
  const viewerReadyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const approvedIframeNavigationUrlRef = useRef(approvedIframeNavigationUrl)
  approvedIframeNavigationUrlRef.current = approvedIframeNavigationUrl
  const viewerReadyVerified = Boolean(
    viewerReadyCheckEnabled
    && viewerHasLoaded
    && approvedIframeNavigationUrl
    && iframeRef.current
    && viewerReadyProof
    && viewerReadyProof.frame === iframeRef.current
    && viewerReadyProof.approvedUrl === approvedIframeNavigationUrl
    && viewerReadyProof.navigationRevision === effectiveViewerReadyNavRevision
    && !(viewerReadyFailure
      && viewerReadyFailure.approvedUrl === approvedIframeNavigationUrl
      && viewerReadyFailure.navigationRevision === effectiveViewerReadyNavRevision)
  )
  const viewerReadyFailed = Boolean(
    viewerReadyCheckEnabled
    && approvedIframeNavigationUrl
    && !viewerReadyVerified
    && viewerReadyFailure
    && viewerReadyFailure.approvedUrl === approvedIframeNavigationUrl
    && viewerReadyFailure.navigationRevision === effectiveViewerReadyNavRevision
  )
  const viewerReadyVerifiedRef = useRef(viewerReadyVerified)
  viewerReadyVerifiedRef.current = viewerReadyVerified
  const viewerReadyFailedRef = useRef(viewerReadyFailed)
  viewerReadyFailedRef.current = viewerReadyFailed
  const viewerIsReady = viewerHasLoaded
    && (!viewerReadyCheckEnabled || viewerReadyVerified)
    && (!studioShell
      || snapshotSelectionRef.current?.source !== approvedIframeNavigationUrl
      || nativeReadySource === approvedIframeNavigationUrl)
  const viewerReadyEditingBlocked = viewerReadyCheckEnabled && !viewerIsReady
  viewerReadyEditingBlockedRef.current = viewerReadyEditingBlocked
  useLayoutEffect(() => {
    if (!viewerReadyCheckEnabled) return
    if (viewerReadyTimerRef.current) {
      clearTimeout(viewerReadyTimerRef.current)
      viewerReadyTimerRef.current = null
    }
    setViewerReadyNavRevision(viewerReadyNavRevisionRef.current)
    setViewerReadyProof(null)
    setViewerReadyFailure(null)
  }, [viewerReadyCheckEnabled, approvedIframeNavigationUrl])
  useEffect(() => {
    if (!viewerReadyCheckEnabled || !approvedIframeNavigationUrl || viewerReadyVerified || viewerReadyFailed) {
      if (viewerReadyTimerRef.current) {
        clearTimeout(viewerReadyTimerRef.current)
        viewerReadyTimerRef.current = null
      }
      return
    }
    const expectedUrl = approvedIframeNavigationUrl
    const expectedRev = effectiveViewerReadyNavRevision
    const timerId = setTimeout(() => {
      viewerReadyTimerRef.current = null
      if (approvedIframeNavigationUrlRef.current !== expectedUrl) return
      if (viewerReadyNavRevisionRef.current !== expectedRev) return
      if (viewerReadyVerifiedRef.current) return
      setViewerReadyFailure({
        approvedUrl: expectedUrl,
        navigationRevision: expectedRev,
        reason: 'timeout',
      })
    }, VIEWER_READY_TIMEOUT_MS)
    viewerReadyTimerRef.current = timerId
    return () => {
      clearTimeout(timerId)
      if (viewerReadyTimerRef.current === timerId) {
        viewerReadyTimerRef.current = null
      }
    }
  }, [viewerReadyCheckEnabled, approvedIframeNavigationUrl, effectiveViewerReadyNavRevision, viewerReadyVerified, viewerReadyFailed])
  const onViewerReadyFrameLoadedRef = useRef<(frame: HTMLIFrameElement, loadedUrl: string) => void>(() => {})
  onViewerReadyFrameLoadedRef.current = (frame, loadedUrl) => {
    if (!viewerReadyCheckEnabled) return
    if (frame !== iframeRef.current || loadedUrl !== approvedIframeNavigationUrlRef.current) return
    const currentRev = viewerReadyNavRevisionRef.current
    if (viewerReadyLoadedForNavRevRef.current === currentRev) {
      if (viewerReadyTimerRef.current) {
        clearTimeout(viewerReadyTimerRef.current)
        viewerReadyTimerRef.current = null
      }
      const nextRev = currentRev + 1
      viewerReadyNavRevisionRef.current = nextRev
      viewerReadyLoadedForNavRevRef.current = nextRev
      setViewerReadyNavRevision(nextRev)
      setViewerReadyProof(null)
      setViewerReadyFailure(null)
      return
    }
    viewerReadyLoadedForNavRevRef.current = currentRev
  }
  const handleIframeError = useCallback((event: React.SyntheticEvent<HTMLIFrameElement>) => {
    if (!viewerReadyCheckEnabled) return
    if (event.currentTarget !== iframeRef.current) return
    const expectedUrl = approvedIframeNavigationUrlRef.current
    if (!expectedUrl) return
    if (viewerReadyTimerRef.current) {
      clearTimeout(viewerReadyTimerRef.current)
      viewerReadyTimerRef.current = null
    }
    setViewerReadyProof(null)
    setViewerReadyFailure({
      approvedUrl: expectedUrl,
      navigationRevision: viewerReadyNavRevisionRef.current,
      reason: 'error',
    })
  }, [viewerReadyCheckEnabled])
  // STUDIO-COMP3-CALL-TILE: registration begins
  useLayoutEffect(() => {
    const iframe = iframeRef.current
    if (!studioCallCanvas || !iframe) return
    const frame = viewerIsReady && !isEditMode && !isSaving && saveStatus === 'saved'
      && !isSlideMutationPending && !isGenerating && !studioPartialArtifact
      && !isFullscreen && !templateModeOn && !studioCallDirtyRef.current
      ? captureStudioNativeSlideFrame()
      : null
    const index = currentSlide - 1
    const revision = studioCallRevisionRef.current
    const isCurrent = () => !!frame?.isCurrent() && studioCallRevisionRef.current === revision
      && !studioCallDirtyRef.current && !slideMutationPendingRef.current
      && snapshotCurrentSlideRef.current - 1 === index
      && (studioCallTargetIndexRef.current === null || studioCallTargetIndexRef.current === index)
    const command = (action: string) => sendCommand(iframe, action, {}, { requireRequestId: true, timeoutMs: 1500 })

    return studioCallCanvas.register({
      iframe,
      isCurrent,
      async readIdentity() {
        if (!isCurrent()) return null
        const [orderReply, editingReply] = await Promise.all([command('composeGetState'), command('isEditModeActive')])
        const order = parseStudioNativeSlideOrder(orderReply)
        if (!isCurrent() || editingReply.isEditing !== false || order?.currentVisualIndex !== index) return null
        studioCallTargetIndexRef.current = null
        return { index, id: order.slideIds[index] }
      },
      readBoxes: () => isCurrent() ? command('getPaintedBoxes') : Promise.resolve(null),
    })
  }, [studioCallCanvas, captureStudioNativeSlideFrame, currentSlide, viewerIsReady, isEditMode, isSaving,
    saveStatus, isSlideMutationPending, isGenerating, studioPartialArtifact, isFullscreen, templateModeOn,
    nativeSnapshotSafetyRevision, studioCallRevision, ticketedIframeSrc])
  // STUDIO-COMP3-CALL-TILE: registration ends
  // PASS2-PK-FOUR #1 (NEXT_PUBLIC_STUDIO_TOP_BAR_V2, default off): the top bar's "Saved" status reads the save state this viewer
  // already keeps (Layout autosave messages, force save). Reported only for a settled deck on stage; null otherwise and on unmount.
  // Off: nothing is reported.
  useEffect(() => {
    if (!STUDIO_TOP_BAR_V2_ENABLED || !studioShell) return
    publishStudioDeckSaveState(viewerIsReady && !isGenerating && !studioPartialArtifact ? (isSaving ? 'saving' : saveStatus) : null)
  }, [studioShell, viewerIsReady, isGenerating, studioPartialArtifact, isSaving, saveStatus])
  useEffect(() => {
    if (!STUDIO_TOP_BAR_V2_ENABLED || !studioShell) return
    return () => publishStudioDeckSaveState(null)
  }, [studioShell])
  const snapshotSafetyRef = useRef({ isEditMode, isSaving, saveStatus, composeJobs: composeJobs.length })
  snapshotSafetyRef.current = { isEditMode, isSaving, saveStatus, composeJobs: composeJobs.length }
  const introSafetyRef = useRef({ presentationId, presentationUrl, viewerIsReady, isEditMode, isSaving, saveStatus,
    composing: composeJobs.some(job => job.status === 'building'), composeError: composeJobs.some(job => job.status === 'error') })
  introSafetyRef.current = { presentationId, presentationUrl, viewerIsReady, isEditMode, isSaving, saveStatus,
    composing: composeJobs.some(job => job.status === 'building'), composeError: composeJobs.some(job => job.status === 'error') }
  const getStudioIntroductionSafety = useCallback((): StudioIntroductionSafety => {
    const safety = introSafetyRef.current
    return { presentationId: safety.presentationId, presentationUrl: safety.presentationUrl,
      ready: safety.viewerIsReady,
      dirty: nativeSnapshotDirtyRef.current || safety.isEditMode || safety.saveStatus !== 'saved',
      busy: safety.isSaving || slideMutationPendingRef.current || !!slideMutationRequestRef.current
        || safety.composing || diagramStateTimersRef.current.size > 0 || pendingDiagramStatesRef.current.size > 0,
      error: safety.saveStatus === 'error' || safety.composeError }
  }, [])
  const getStudioSaveStatus = useCallback((): SaveStatus => introSafetyRef.current.saveStatus, []) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
  const captureStudioFormatSelection = useCallback((elementId: string, eventKind: 'textBoxSelected' | 'elementSelected', elementType?: ElementType) => {
    const mode = studioFormatModeRef.current
    if (!studioShell || mode.enabled) return
    const iframe = iframeRef.current
    const owner = slideMutationOwnerRef.current
    const mount = slideMutationMountRef.current.generation
    const slide = studioFormatSlideRef.current
    const intent = viewerInteractionIntentRef.current
    const source = iframe?.src
    const nativeWindow = iframe?.contentWindow
    if (!iframe || !nativeWindow || !owner.presentationId || !owner.userId
      || !owner.sessionId || owner.sessionId === 'new' || owner.deckOwnerSessionId !== owner.sessionId) return
    const epoch = {}
    let selection: StudioFormatSelectionHandle | null = null
    const isCurrent = () => Boolean(selection && studioFormatSelectionRef.current === selection
      && studioFormatModeRef.current === mode && !studioFormatModeRef.current.enabled
      && slideMutationMountRef.current.active && slideMutationMountRef.current.generation === mount
      && slideMutationOwnerRef.current === owner && iframeRef.current === iframe
      && iframe.src === source && iframe.contentWindow === nativeWindow
      && studioFormatSlideRef.current === slide && viewerInteractionIntentRef.current === intent
      && introSafetyRef.current.viewerIsReady && !getStudioIntroductionSafety().busy
      && !getStudioIntroductionSafety().error && !studioFormatBusyRef.current)
    selection = createStudioFormatSelectionHandle({ iframe, elementId, presentationId: owner.presentationId,
      ...studioArrangeSelectionInput(eventKind, studioArrangeSelectionRef.current), // STUDIO-ARRANGE: elementSelected's properties while the flag is on; {} otherwise
      sessionId: owner.sessionId, slideIndex: slide.index - 1, eventKind, elementType, owner: epoch, isCurrent })
    studioFormatSelectionRef.current = selection
    setStudioFormatSelection(selection)
  }, [studioShell, getStudioIntroductionSafety])
  useEffect(() => {
    if (studioShell) onStudioIntroductionSafetyChange?.(getStudioIntroductionSafety())
  }, [studioShell, onStudioIntroductionSafetyChange, getStudioIntroductionSafety, presentationId, presentationUrl,
    viewerIsReady, isEditMode, isSaving, saveStatus, nativeSnapshotSafetyRevision, isSlideMutationPending,
    introSafetyRef.current.composing, introSafetyRef.current.composeError])
  const introSafetyCallbackRef = useRef(onStudioIntroductionSafetyChange)
  introSafetyCallbackRef.current = onStudioIntroductionSafetyChange
  useEffect(() => () => { introSafetyCallbackRef.current?.(null) }, [])
  const snapshotBaseOwnerKey = JSON.stringify([
    approvedPresentationUrl, presentationId, sessionId, deckOwnerSessionId,
  ])
  useEffect(() => {
    completedSnapshotRef.current = null
    snapshotProbeRef.current = null
    snapshotSelectionRef.current = null
    nativeSnapshotDirtyRef.current = false
    nativeSnapshotStructureEditedRef.current = false
    setNativeReadySource(null)
  }, [snapshotBaseOwnerKey])
  useEffect(() => {
    if (isEditMode) nativeSnapshotDirtyRef.current = true
  }, [isEditMode])
  const completedBuildKey = completedBuildSnapshotKey(completedBuildSnapshot)
  useEffect(() => {
    if (!studioShell || !viewerIsReady || !completedBuildKey || !completedBuildSnapshot
      || completedSnapshotRef.current === completedBuildKey || templateModeOn
      || activeVersion !== 'final' || !sessionId || deckOwnerSessionId !== sessionId
      || completedBuildSnapshot.presentationId !== presentationId) return
    const owner = renderSlideMutationOwner
    const iframe = iframeRef.current
    const intent = viewerInteractionIntentRef.current
    const probe = {}
    const isCurrentAndSafe = () => {
      const safety = snapshotSafetyRef.current
      return iframe && iframeRef.current === iframe && slideMutationOwnerRef.current === owner
        && slideMutationMountRef.current.active && snapshotProbeRef.current === probe
        && viewerInteractionIntentRef.current === intent
        && !safety.isEditMode && !safety.isSaving && safety.saveStatus === 'saved'
        && !safety.composeJobs && !slideMutationPendingRef.current
        && !nativeSnapshotDirtyRef.current && !nativeSnapshotStructureEditedRef.current
        && !pendingDiagramStatesRef.current.size
    }
    snapshotProbeRef.current = probe
    if (!isCurrentAndSafe()) return
    void (async () => {
      try {
        const count = nativeSnapshotSlideCount(await sendCommand(iframe, 'getSlideCount'))
        if (!isCurrentAndSafe() || count === null) return
        const mode = await sendCommand(iframe, 'isEditModeActive')
        if (!isCurrentAndSafe() || mode.success !== true || mode.isEditing !== false) return
        // Injected count is valid for this unmodified build frame. Native CRUD
        // would make it stale and is fenced above. Equal/newer frames stay put.
        completedSnapshotRef.current = completedBuildKey
        if (count >= completedBuildSnapshot.slideCount) return
        const nextRevision = buildSnapshotRevision + 1
        const source = buildSnapshotNavigationUrl(approvedPresentationUrl, nextRevision)
        if (!source) return
        snapshotSelectionRef.current = { source, index: Math.max(0, snapshotCurrentSlideRef.current - 1) }
        setBuildSnapshotRevision(nextRevision)
      } catch {
        // An uncertain receipt never authorizes a reload. A later native-ready
        // or explicit safe-state transition can retry this pending build event.
      }
    })()
    return () => { if (snapshotProbeRef.current === probe) snapshotProbeRef.current = null }
  }, [studioShell, viewerIsReady, completedBuildKey, completedBuildSnapshot?.presentationId,
    templateModeOn, activeVersion, sessionId, deckOwnerSessionId, presentationId,
    renderSlideMutationOwner, buildSnapshotRevision, approvedPresentationUrl,
    isEditMode, isSaving, saveStatus, isSlideMutationPending, composeJobs.length,
    nativeSnapshotSafetyRevision, nativeReadySource])
  useEffect(() => {
    if (!studioShell || !viewerIsReady || !studioWorkflowRequest || buildMutating || isBuildMutatingRef.current || handledWorkflowRef.current === studioWorkflowRequest.key) return
    handledWorkflowRef.current = studioWorkflowRequest.key
    if (studioWorkflowRequest.action === 'master') setShowPresentationSettings(true)
    if (studioWorkflowRequest.action === 'theme' && !templateModeOn) setShowThemePanel(true)
    if (studioWorkflowRequest.action === 'templates' && templateBuilderEnabled) {
      setToolbarTemplateMenuOpen(true)
      setToolbarTemplatePickerOpen(!templateSelectionLocked)
    }
  }, [studioShell, viewerIsReady, studioWorkflowRequest, templateBuilderEnabled, templateSelectionLocked, templateModeOn, buildMutating])

  // Theme — read from next-themes (canonical theme source, shared with
  // the profile-menu's "Dark Mode" toggle). Used inside the Mode dropdown.
  const { resolvedTheme, setTheme } = useTheme()

  useEffect(() => {
    onSlideChangeRef.current = onSlideChange
  }, [onSlideChange])
  const partialNativeReadbackRef = useRef(onStudioPartialNativeReadback)
  useEffect(() => { partialNativeReadbackRef.current = onStudioPartialNativeReadback }, [onStudioPartialNativeReadback])
  const partialLogicalTargetKey = JSON.stringify([studioOwnerUserId, sessionId, deckOwnerSessionId, presentationId])
  const partialLogicalTargetRef = useRef(partialLogicalTargetKey)
  useLayoutEffect(() => {
    const changed = partialLogicalTargetRef.current !== partialLogicalTargetKey
    partialLogicalTargetRef.current = partialLogicalTargetKey
    if (!studioShell || !studioPartialArtifact || !changed) return
    // A's retained counters cannot serve as a minimum for newly admitted B.
    // The existing poll supplies B's real count; progress never supplies it.
    setTotalSlides(0); setVisualTotalSlides(0); setCurrentSlide(1)
    lastSlideInfoRef.current = null
  }, [studioShell, studioPartialArtifact, partialLogicalTargetKey])

  // Sync totalSlides with slideCount prop changes
  const slideCountPresentationUrlRef = useRef(presentationUrl)
  useEffect(() => {
    if (slideCount && slideCount > 0) {
      const presentationChanged = slideCountPresentationUrlRef.current !== presentationUrl
      slideCountPresentationUrlRef.current = presentationUrl
      setTotalSlides(prev => {
        const next = presentationChanged ? slideCount : Math.max(prev, slideCount)
        if (prev === next) return prev
        debugLog(`📊 Updating totalSlides: ${prev} → ${next}`)
        return next
      })
      setVisualTotalSlides(prev => presentationChanged ? slideCount : Math.max(prev, slideCount))
    }
  }, [presentationUrl, slideCount])

  // Reset CRUD modification flag when fresh slideStructure arrives from WebSocket
  useEffect(() => {
    if (slideStructure?.slides) {
      setSlidesModifiedByCrud(false)
      debugLog('📡 Fresh slideStructure received, reset CRUD flag')
    }
  }, [slideStructure])

  // Reset readiness for every exact iframe navigation, including notes and
  // fullscreen query-string rewrites, before that frame can report its load.
  useLayoutEffect(() => {
    debugLog('🔄 Presentation iframe navigation changed, resetting readiness')
    setIframeReady(false)
    setLoadedApprovedNavigationUrl(null)
    setPollingFailureCount(0)
    lastSlideInfoRef.current = null
  }, [approvedIframeNavigationUrl])

  useEffect(() => {
    if (viewerUrlDecision.status !== 'blocked') return

    setIframeReady(false)
    setLoadedApprovedNavigationUrl(null)
    console.error('[LayoutViewerPolicy] Blocked presentation viewer URL', {
      source: 'presentation_viewer',
      origin: viewerUrlDecision.origin,
      reason: viewerUrlDecision.reason,
      allowedOrigins: LAYOUT_VIEWER_URL_POLICY.allowedOrigins,
    })
  }, [viewerUrlDecision])

  // Handle iframe load event
  const handleIframeLoad = useCallback((event: React.SyntheticEvent<HTMLIFrameElement>) => {
    if (studioShell && event.currentTarget !== iframeRef.current) return
    // STUDIO-COMP3-CALL-TILE: load begins
    if (studioCallCanvas) {
      studioCallTargetIndexRef.current = null
      studioCallDirtyRef.current = false
      retireStudioCallFrame()
    }
    // STUDIO-COMP3-CALL-TILE: load ends
    let loadedUrl = event.currentTarget.src // LAYOUT-TICKET-READY (PL-62)
    if (!approvedIframeNavigationUrl || !viewerSrcMatchesApproved(loadedUrl, approvedIframeNavigationUrl)) { // LAYOUT-TICKET-READY (PL-62)
      if (studioShell) {
        studioComposeLoadedFrameRef.current = null
        studioNativeMutationPublicationRef.current = null
        slideMutationRequestRef.current = null
        slideMutationPendingRef.current = false
        studioDeleteDialogRef.current = null
        studioManualSlideNavigationRef.current = null
        setIsSlideMutationPending(false)
        setIsDeleting(false)
        setShowDeleteDialog(false)
        setSlidesToDelete(null)
      }
      setIframeReady(false)
      setLoadedApprovedNavigationUrl(null)
      return
    }
    debugLog('✅ Iframe loaded and ready')
    if (safeSlideMenuEnabled) clearSessionManualBlankSlideIdRef.current()
    loadedUrl = approvedIframeNavigationUrl // LAYOUT-TICKET-READY (PL-62): what readiness and the native frame's source compare is the approved URL, not the ticketed src
    if (studioShell) {
      // Even an identical URL is a fresh native frame lifetime.
      const retiredNativeRequest = slideMutationRequestRef.current
      studioComposeLoadRevisionRef.current += 1
      if (STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED) studioSlideDeleteRefresh.frameLoaded() // PASS2D B4: the new document is the canvas
      studioComposeLoadedFrameRef.current = { iframe: event.currentTarget, source: loadedUrl,
        nativeWindow: event.currentTarget.contentWindow, revision: studioComposeLoadRevisionRef.current }
      slideMutationOwnerRef.current = { ...slideMutationOwnerRef.current,
        generation: slideMutationOwnerRef.current.generation + 1 }
      slideMutationRequestRef.current = null
      slideMutationPendingRef.current = false
      studioNativeMutationPublicationRef.current = null
      studioDeleteDialogRef.current = null
      studioManualSlideNavigationRef.current = null
      studioSaveRequestRef.current = null
      setIsSaving(false)
      if (CHAT_STALE_VIEWER_GUARD_ENABLED) setSaveStatus('saved') // CHAT-STALE-VIEWER-GUARD CHAT-PARITY: a new frame is a new document with nothing pending; the last status posted by the document it replaced (an 'error' after a lost save) must not outlive it, else every later chat add says "not ready" until the whole page is reloaded
      setIsSlideMutationPending(false)
      setIsDeleting(false)
      setShowDeleteDialog(false)
      setSlidesToDelete(null)
      setNativeSnapshotSafetyRevision(value => value + 1)
      // Layout's existing CRUD handlers reload before ACK. Warn promptly,
      // once, without claiming success or borrowing this new frame's data.
      retiredNativeRequest?.reportUnconfirmed?.()
    }
    setLoadedApprovedNavigationUrl(loadedUrl)
    if (typeof onViewerReadyFrameLoadedRef !== 'undefined') onViewerReadyFrameLoadedRef.current?.(event.currentTarget, loadedUrl)
    setIframeReady(true)
    setPollingFailureCount(0) // Reset failure count on load
    lastSlideInfoRef.current = null
    if (typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.onFrameLoaded()
  }, [approvedIframeNavigationUrl, studioShell, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: load deps

  // F8/S-03 (flag NEXT_PUBLIC_STUDIO_RAIL_SLIDE_IDENTITY_ENABLED, default off): when Layout serves
  // its slide inventory, the rail is keyed by slide_id and reads previews from it. `rows` stays null
  // (today's path below, untouched) whenever the flag is off or the endpoint is absent.
  const railIdentityStructure = useMemo(
    () => !slidesModifiedByCrud && Array.isArray(slideStructure?.slides) ? slideStructure.slides as unknown[] : null,
    [slideStructure, slidesModifiedByCrud],
  )
  // A content signature, not the object: the prop defaults to a fresh `{}` on every render.
  const railThumbnailFrames = useMemo(() => STUDIO_RAIL_SLIDE_IDENTITY_ENABLED ? JSON.stringify(thumbnailUrlsBySlide) : '', [thumbnailUrlsBySlide])
  const { rows: railIdentityRows, refresh: refreshSlideRail } = useSlideRailIdentity({
    enabled: STUDIO_RAIL_SLIDE_IDENTITY_ENABLED && studioShell && Boolean(approvedPresentationUrl),
    presentationId,
    ownerUserId: studioOwnerUserId,
    structureSlides: railIdentityStructure,
    refreshSignals: [totalSlides, railThumbnailFrames],
  })
  slideRailRefreshRef.current = refreshSlideRail
  // S-03 (flag NEXT_PUBLIC_STUDIO_DECK_MUTATION_REFRESH_ENABLED): a Director deck_mutation for this deck re-reads the inventory at once.
  useEffect(() => {
    if (!STUDIO_DECK_MUTATION_REFRESH_ENABLED || !presentationId) return
    return onSlideRailRefreshRequest(id => { if (id === presentationId) slideRailRefreshRef.current() })
  }, [presentationId])
  // NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: "Reload deck" asks for the same re-read. Its own effect, so the S-03 one above is untouched
  // (with S-03 on that one already listens; this one stays out of the way).
  useEffect(() => {
    if (STUDIO_DECK_MUTATION_REFRESH_ENABLED || !STUDIO_DECK_CHANGED_NOTICE_ENABLED || !presentationId) return
    return onSlideRailRefreshRequest(id => { if (id === presentationId) slideRailRefreshRef.current() })
  }, [presentationId])
  // NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: hand the page what only the viewer knows (the slide count on screen, unsaved edits).
  useEffect(() => {
    if (!STUDIO_DECK_CHANGED_NOTICE_ENABLED) return
    reportViewerDeckState({ presentationId: presentationId ?? null, slideCount: iframeReady && totalSlides > 0 ? totalSlides : null, unsaved: saveStatus !== 'saved' })
  }, [presentationId, iframeReady, totalSlides, saveStatus])
  useEffect(() => () => { reportViewerDeckState(null) }, [])

  // Extract slide thumbnails from slideStructure
  // Use totalSlides when: CRUD ops occurred, OR slideStructure is stale/missing
  const slideThumbnails = useMemo<SlideThumbnail[]>(() => {
    if (railIdentityRows) return railIdentityRows
    if (studioShell && studioCanonicalThumbnails
      && studioCanonicalThumbnails.owner === renderSlideMutationOwner
      && studioCanonicalThumbnails.nativeRevision === thumbnailNativeRevisionRef.current
      && studioCanonicalThumbnails.metadataRevision === thumbnailMetadataRef.current.revision
      && studioCanonicalThumbnails.rows.length === totalSlides) {
      return applyStageFThumbnailUrls(studioCanonicalThumbnails.rows, thumbnailUrlsBySlide)
    }
    // Detect if slideStructure count doesn't match totalSlides (stale data)
    const structureCountMismatch = slideStructure?.slides &&
      totalSlides > 0 &&
      slideStructure.slides.length !== totalSlides

    // Use totalSlides when: CRUD modified, count mismatch, or no structure
    if (slidesModifiedByCrud || structureCountMismatch || !slideStructure || !slideStructure.slides) {
      if (totalSlides > 0) {
        const fallbackSlides: SlideThumbnail[] = Array.from({ length: totalSlides }, (_, i) => ({
          slideNumber: i + 1,
          title: `Slide ${i + 1}`,
        }))
        return applyStageFThumbnailUrls(fallbackSlides, thumbnailUrlsBySlide)
      }
      return []
    }

    // slideStructure is fresh and matches totalSlides - use rich data
    const structureSlides: SlideThumbnail[] = slideStructure.slides.map((slide: any, index: number) => {
      const slideIndex = Number(slide.slide_index)
      const actualSlideIndex = Number(slide.actual_slide_index ?? slide.real_slide_index)
      return {
        slideNumber: index + 1,
        slideId: slide.slide_id || slide.id || null,
        slideIndex: Number.isInteger(slideIndex) && slideIndex >= 0 ? slideIndex : index,
        actualSlideIndex: Number.isInteger(actualSlideIndex) && actualSlideIndex >= 0 ? actualSlideIndex : undefined,
        title: slideTitleLabel(slide.title || slide.slide_type || `Slide ${index + 1}`),
        content: slide.narrative || slide.key_points?.join(', '),
        // Retain a supplied image on restored Studio metadata; live StageF
        // images below still take precedence. This does not generate an image.
        thumbnailUrl: studioShell ? ownedRestoredThumbnailUrl(slide, presentationId) : undefined,
      }
    })
    return applyStageFThumbnailUrls(structureSlides, thumbnailUrlsBySlide)
  }, [railIdentityRows, slideStructure, totalSlides, slidesModifiedByCrud, thumbnailUrlsBySlide, studioShell, presentationId, studioCanonicalThumbnails, renderSlideMutationOwner])

  // RAIL-SLIDES-1-MIDBUILD: while a build fills the deck the rail keeps the plan's count (inert rows after the frame's real ones); null with the flag off or no running build.
  const railBuildRows = useMemo(() => railBuildPlan ? railBuildPlaceholders({ rows: slideThumbnails.length, plan: railBuildPlan, thumbnailUrlsBySlide }) : null, [railBuildPlan, slideThumbnails.length, thumbnailUrlsBySlide]) // RAIL-SLIDES-1-MIDBUILD
  slideThumbnailsRef.current = slideThumbnails
  if (staleSessionBlankOrderThumbnailsRef.current !== null && staleSessionBlankOrderThumbnailsRef.current !== slideThumbnails) {
    staleSessionBlankOrderThumbnailsRef.current = null
  }
  const clearSessionManualBlankSlidesForSaveEvent = useCallback((eventData: Record<string, unknown>) => {
    if (!safeSlideMenuEnabled || sessionManualBlankSlideIdsRef.current.size === 0) return
    const currentSlides = slideThumbnailsRef.current
    const isOrderStale = slideMutationPendingRef.current
      || (staleSessionBlankOrderThumbnailsRef.current !== null
        && staleSessionBlankOrderThumbnailsRef.current === currentSlides)
    const resolution = resolveSaveStatusEditedBlankSlideIds(
      eventData,
      currentSlides,
      slideTotalsRef.current.total,
      isOrderStale,
    )
    if (resolution.clearAll) {
      clearSessionManualBlankSlideId()
      return
    }
    let changed = false
    for (const id of resolution.slideIds) {
      if (sessionManualBlankSlideIdsRef.current.delete(id)) changed = true
    }
    if (changed) {
      setSessionManualBlankSlideIds(Array.from(sessionManualBlankSlideIdsRef.current))
    }
  }, [safeSlideMenuEnabled, clearSessionManualBlankSlideId])
  clearSessionManualBlankSlidesForSaveEventRef.current = clearSessionManualBlankSlidesForSaveEvent
  useEffect(() => {
    if (!safeSlideMenuEnabled) return
    clearSessionManualBlankSlideId()
  }, [safeSlideMenuEnabled, approvedIframeNavigationUrl, presentationId, sessionId, activeVersion, clearSessionManualBlankSlideId])
  useEffect(() => {
    if (!safeSlideMenuEnabled || sessionManualBlankSlideIdsRef.current.size === 0) return
    for (const job of composeJobs) {
      if (job.targetSlideId) clearSessionManualBlankSlideId(job.targetSlideId)
      else if (typeof job.targetLayoutIndex === 'number') clearCurrentSessionManualBlankSlide(job.targetLayoutIndex)
    }
  }, [safeSlideMenuEnabled, composeJobs, clearSessionManualBlankSlideId, clearCurrentSessionManualBlankSlide])
  const safeSlideMenuThumbnails = useMemo<SlideThumbnail[]>(() => {
    if (!safeSlideMenuEnabled) return slideThumbnails
    const tracked = new Set(sessionManualBlankSlideIds)
    return slideThumbnails.map((slide) => ({
      ...slide,
      canChangeLayout: isSessionBlankSlideEligibleForLayoutChange(slide, tracked),
    }))
  }, [safeSlideMenuEnabled, slideThumbnails, sessionManualBlankSlideIds])
  // Define handlers FIRST (before effects that use them)
  const handleNextSlide = useCallback(async () => {
    debugLog('🔘 Next button clicked!')
    const navigation = beginStudioManualSlideNavigation(currentSlide)
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    if (studioShell && snapshotSelectionRef.current) {
      navigation?.cancel()
      const next = Math.min(Math.max(1, totalSlides || currentSlide), snapshotCurrentSlideRef.current + 1)
      snapshotSelectionRef.current.index = next - 1
      setCurrentSlide(next)
      onSlideChangeRef.current?.(next)
      return
    }
    if (!iframeRef.current) {
      navigation?.cancel()
      debugLog('❌ Iframe not ready')
      return
    }
    try {
      await sendCommand(interaction?.iframe ?? iframeRef.current, 'nextSlide')
      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }
      void navigation?.capture()
      // Immediately update local state (polling will confirm/sync)
      const navigationTotal = Math.max(visualTotalSlides || 0, totalSlides || 0, currentSlide)
      if (currentSlide < (navigationTotal || 999)) {
        const newSlide = currentSlide + 1
        setCurrentSlide(newSlide)
        onSlideChange?.(newSlide)
        debugLog(`➡️ Next slide (${currentSlide} → ${newSlide})`)
      }
    } catch (error) {
      navigation?.cancel()
      console.error('Error navigating to next slide:', error)
    }
  }, [currentSlide, totalSlides, visualTotalSlides, onSlideChange, studioShell, beginStudioViewerInteraction, beginStudioManualSlideNavigation])

  const handlePrevSlide = useCallback(async () => {
    debugLog('🔘 Prev button clicked!')
    const navigation = beginStudioManualSlideNavigation(Math.max(0, currentSlide - 2))
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    if (studioShell && snapshotSelectionRef.current) {
      navigation?.cancel()
      const previous = Math.max(1, snapshotCurrentSlideRef.current - 1)
      snapshotSelectionRef.current.index = previous - 1
      setCurrentSlide(previous)
      onSlideChangeRef.current?.(previous)
      return
    }
    debugLog(`   Current slide: ${currentSlide}, Total: ${totalSlides}`)
    debugLog(`   Button should be disabled: ${currentSlide <= 1}`)
    if (!iframeRef.current) {
      navigation?.cancel()
      debugLog('❌ Iframe not ready')
      return
    }
    try {
      debugLog('📤 Sending prevSlide command...')
      await sendCommand(interaction?.iframe ?? iframeRef.current, 'prevSlide')
      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }
      void navigation?.capture()
      // Immediately update local state (polling will confirm/sync)
      if (currentSlide > 1) {
        const newSlide = currentSlide - 1
        setCurrentSlide(newSlide)
        onSlideChange?.(newSlide)
        debugLog(`⬅️ Previous slide (${currentSlide} → ${newSlide})`)
      }
    } catch (error) {
      navigation?.cancel()
      console.error('❌ Error navigating to previous slide:', error)
    }
  }, [currentSlide, totalSlides, onSlideChange, studioShell, beginStudioViewerInteraction, beginStudioManualSlideNavigation])

  // PASS2 #3: shown = the user's choice, unless the page has the rail collapsed for a creation panel. A collapsed rail stays
  // mounted (scroll position, selection and live frames intact) but out of the layout and invisible, so it comes back as it was.
  const railFocusHidden = studioRailCollapsed && showThumbnails
  const railShown = showThumbnails && !railFocusHidden
  const handleToggleOverview = useCallback(() => {
    debugLog('🔘 Grid button clicked - toggling thumbnail strip!')
    if (railFocusHidden) { onStudioRailReveal?.(); return }
    setShowThumbnails(prev => !prev)
  }, [railFocusHidden, onStudioRailReveal])
  // PASS2B G21 (NEXT_PUBLIC_STUDIO_RAIL_ADD_SLIDE, default off, Studio shell only): the rail footer's "+ Add slide". It opens the Add Slide panel through the
  // toolbar's own handler (onPanelOpenChange, here with `true`) and sends no Layout command itself; its gating mirrors the toolbar's Add Slide
  // (lib/studio-rail-add-slide.ts). Undefined, and then not passed to the strip, with the flag off.
  const railAddSlideGate = railAddSlideState({
    panelAvailable: STUDIO_RAIL_ADD_SLIDE && studioShell && ADD_SLIDE_V2_ENABLED && Boolean(studioAuthoringPortalTarget),
    viewerIsReady,
    templateModeOn,
    slideMutationPending: isSlideMutationPending,
    tabPausedHint: studioTabPausedHint,
    building: buildMutating || Boolean(isGenerating),
    disabledReasons: STUDIO_DISABLED_REASONS_ENABLED,
  })
  const railAddSlide = railAddSlideGate && addSlideV2Settings
    ? {
        ...railAddSlideGate,
        reason: buildMutating ? BUILD_MUTATING_REASON : railAddSlideGate.reason,
        onOpen: () => { if (isBuildMutatingRef.current) return; addSlideV2Settings.onPanelOpenChange(true) },
      }
    : undefined

  // Toggle grid overlay via postMessage (fire-and-forget to avoid timeout on hide)
  const handleToggleGrid = useCallback(() => {
    if (isBuildMutatingRef.current) return
    if (!iframeRef.current) return
    const nextActive = !isGridActive
    setIsGridActive(nextActive)
    postCommand(iframeRef.current, nextActive ? 'showGridOverlay' : 'hideGridOverlay')
    debugLog(`📐 Grid overlay: ${nextActive ? 'ON' : 'OFF'}`)
  }, [isGridActive])

  // Toggle border highlight via postMessage
  const handleToggleBorders = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    if (!iframeRef.current) return
    try {
      if (isBordersActive) {
        await sendCommand(iframeRef.current, 'hideBorderHighlight')
      } else {
        await sendCommand(iframeRef.current, 'showBorderHighlight')
      }
      setIsBordersActive(prev => !prev)
      debugLog(`🔲 Borders: ${!isBordersActive ? 'ON' : 'OFF'}`)
    } catch (error) {
      console.error('Error toggling borders:', error)
    }
  }, [isBordersActive])

  // Toggle edit mode via postMessage (button version)
  const handleToggleEditModeButton = useCallback(async (requestedMode?: boolean) => {
    if (requestedMode !== false && isBuildMutatingRef.current) return
    if (!iframeRef.current) return
    try {
      if (studioShell) {
        const interaction = beginStudioViewerInteraction()
        if (!interaction.isCurrent()) return
        const targetIframe = interaction.iframe
        const current = await sendCommand(targetIframe, 'isEditModeActive')
        if (!interaction.isCurrent()) return
        const desired = requestedMode ?? !current.isEditing
        if (desired !== current.isEditing) {
          await sendCommand(targetIframe, desired ? 'enterEditMode' : 'exitEditMode')
          if (!interaction.isCurrent()) return
        }
        const observed = await sendCommand(targetIframe, 'isEditModeActive')
        if (!interaction.isCurrent()) return
        setIsEditMode(Boolean(observed.isEditing))
        onEditModeChange?.(Boolean(observed.isEditing))
        return
      }
      let response: any
      if (isEditMode) {
        response = await sendCommand(iframeRef.current, 'exitEditMode')
      } else {
        response = await sendCommand(iframeRef.current, 'enterEditMode')
      }
      if (typeof response?.isEditing === 'boolean') {
        setIsEditMode(response.isEditing)
        onEditModeChange?.(response.isEditing)
        debugLog(`✏️ Edit mode: ${response.isEditing ? 'ON' : 'OFF'}`)
      } else {
        setIsEditMode(prev => !prev)
        onEditModeChange?.(!isEditMode)
        debugLog(`✏️ Edit mode: ${!isEditMode ? 'ON' : 'OFF'}`)
      }
    } catch (error) {
      console.error('Error toggling edit mode:', error)
    }
  }, [studioShell, isEditMode, onEditModeChange, beginStudioViewerInteraction])

  // MDC P8 fix: onSlideChange arrives as an inline arrow from the page, so a
  // useCallback keyed on it churns every parent render — and this handler sits
  // in the onApiReady effect's deps, which turned that churn into an
  // onApiReady -> setState -> re-render loop (React #185). Route through the
  // existing effect-synced onSlideChangeRef instead; identity stays stable.
  const handleGoToSlide = useCallback(async (slideIndex: number) => {
    debugLog(`🎯 Navigating to slide ${slideIndex + 1}`)
    const notesV2NavToken = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginSelectionChange() : undefined
    try {
    const navigation = beginStudioManualSlideNavigation(slideIndex)
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    const nextSlide = slideIndex + 1
    setCurrentSlide(nextSlide)
    onSlideChangeRef.current?.(nextSlide)
    if (snapshotSelectionRef.current) {
      navigation?.cancel()
      snapshotSelectionRef.current.index = Math.max(0, slideIndex)
      return
    }

    if (!iframeRef.current) {
      navigation?.cancel()
      debugLog('❌ Iframe not ready')
      return
    }

    try {
      await sendCommand(interaction?.iframe ?? iframeRef.current, 'goToSlide', { index: slideIndex }, { timeoutMs: 1500 })
      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }
      void navigation?.capture()
      debugLog(`✅ Navigated to slide ${slideIndex + 1}`)
    } catch (error) {
      if (interaction && !interaction.isCurrent()) { navigation?.cancel(); return }
      console.warn('goToSlide response timed out; keeping optimistic slide state and sending fallback navigation.', error)
      postCommand(interaction?.iframe ?? iframeRef.current, 'goToSlide', { index: slideIndex })
      void navigation?.capture()
    }
    } finally {
      if (notesV2NavToken !== undefined && typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.confirmSelectionChange(notesV2NavToken)
    }
  }, [studioShell, beginStudioViewerInteraction, beginStudioManualSlideNavigation])

  // Piece 055 V2 (NEXT_PUBLIC_STUDIO_NOTES_SAVE_V2_ENABLED, strictly OFF by default):
  // Controller lives above SlideNotesPanelV2 so closing the panel or entering fullscreen never loses work.
  const canvasDirtyOrInFlight = isSaving || saveStatus !== 'saved'
  const notesV2 = useSlideNotesV2({
    enabled: STUDIO_NOTES_SAVE_V2_ENABLED,
    presentationId,
    approvedIframeNavigationUrl,
    iframeRef,
    viewerIsReady,
    currentSlideIndex: Math.max(0, currentSlide - 1),
    slideStructure,
    canvasDirtyOrInFlight,
    viewerOrigin: VIEWER_ORIGIN,
    layoutUrlConfigError: LAYOUT_URL_CONFIG_ERROR,
    sendCommand,
    postCommand,
    onGoToSlide: handleGoToSlide,
    toast,
  })
  notesV2BridgeRef.current = notesV2?.bridge ?? null
  useEffect(() => {
    if (!STUDIO_NOTES_SAVE_V2_ENABLED || !STUDIO_DECK_CHANGED_NOTICE_ENABLED || !notesV2) return
    reportViewerDeckState({
      presentationId: presentationId ?? null,
      slideCount: iframeReady && totalSlides > 0 ? totalSlides : null,
      unsaved: saveStatus !== 'saved' || notesV2.unsavedForCurrentDeck,
    })
  }, [STUDIO_NOTES_SAVE_V2_ENABLED, presentationId, iframeReady, totalSlides, saveStatus, notesV2?.unsavedForCurrentDeck])

  // Poll for slide info updates via postMessage (with exponential backoff)
  useEffect(() => {
    // Don't poll if iframe isn't ready
    if (!viewerHasLoaded || viewerReadyFailed) {
      debugLog('⏸️ Polling paused - iframe not ready yet')
      return
    }

    // Stop polling after too many consecutive failures
    const MAX_FAILURES = 10
    if (pollingFailureCount >= MAX_FAILURES) {
      console.warn(`🛑 Polling stopped after ${MAX_FAILURES} consecutive failures`)
      return
    }

    // Exponential backoff: steady-state every 3s, slower after failures.
    const baseInterval = 3000
    const backoffInterval = Math.min(baseInterval * Math.pow(2, pollingFailureCount), 10000)

    const firstPaintPoll = studioSlideInfoPollWiring(iframeRef.current, approvedIframeNavigationUrl) // STUDIO-FIRST-PAINT (NEXT_PUBLIC_STUDIO_FIRST_PAINT_ENABLED, default off): the poll's timer and its head-start marker
    const setInterval = firstPaintPoll.setInterval // STUDIO-FIRST-PAINT: flag off = the global setInterval itself (the same function); on = one head-start tick now (one retry 500 ms later), then the interval ticks; a const of this effect only
    const interval = setInterval(async () => {
      const firstTick = firstPaintPoll.firstTick() // STUDIO-FIRST-PAINT: true only in the head-start tick and its one retry; read before the first await
      if (!iframeRef.current || !viewerHasLoaded) return
      const polledFrame = iframeRef.current
      const polledOwner = renderSlideMutationOwner
      const polledNavigationRevision = studioSlideNavigationRevisionRef.current
      const polledApprovedUrl = approvedIframeNavigationUrl
      const polledReadyNavRevision = viewerReadyNavRevisionRef.current
      const partialFrame = studioShell && studioPartialArtifact ? captureStudioNativeSlideFrame() : null
      // This receipt's read origin stays excluded after Add releases its busy
      // lease; it may already contain Add's self-selected native index.
      const polledDuringManualAdd = slideMutationRequestRef.current?.operation === 'add'
        && studioManualSlideNavigationRef.current?.revision === polledNavigationRevision
      const selectionIsCurrent = () => !studioShell || (
        !polledDuringManualAdd && studioSlideNavigationRevisionRef.current === polledNavigationRevision
        && !(slideMutationRequestRef.current?.operation === 'add'
          && studioManualSlideNavigationRef.current?.revision === polledNavigationRevision)
      )

      try {
        const hasComposeJobs = composeJobs.length > 0
        const result = hasComposeJobs
          ? await sendCommand(polledFrame, 'composeGetState')
          : await sendCommand(polledFrame, 'getCurrentSlideInfo')
        if (iframeRef.current !== polledFrame || slideMutationOwnerRef.current !== polledOwner) return
        if (viewerReadyCheckEnabled && (
          polledApprovedUrl !== approvedIframeNavigationUrlRef.current
          || viewerReadyNavRevisionRef.current !== polledReadyNavRevision
          || viewerReadyFailedRef.current
        )) return
        if (firstTick && !isUsableFirstPollAnswer(result)) return false // STUDIO-FIRST-PAINT: a hollow answer from a viewer that has not drawn its slides yet is dropped (the interval ticks carry on); false = one retry
        if (partialFrame?.isCurrent() && selectionIsCurrent() && presentationId) {
          // Read only the existing native response. Do not use retained totals,
          // typed build counts or a fallback floor as native count authority.
          const order = hasComposeJobs ? parseStudioNativeSlideOrder(result) : null
          const navigation = hasComposeJobs || result.success !== true ? null : resolveSlideViewerNavigationInfo(result)
          const nativeCount = order?.nativeCount ?? navigation?.totalSlides
          const nativeIndex = order?.currentVisualIndex ?? navigation?.currentVisualIndex
          if (nativeCount !== undefined && nativeIndex !== undefined && partialFrame.isCurrent()) {
            let retiredReadback = false
            const readbackIsCurrent = () => {
              if (!partialFrame.isCurrent() || !selectionIsCurrent()) retiredReadback = true
              return !retiredReadback
            }
            partialNativeReadbackRef.current?.({ presentationId, presentationUrl,
              nativeCount, currentVisualIndex: nativeIndex,
              kind: order ? 'real_order' : 'navigation', isFrameCurrent: partialFrame.isCurrent,
              isCurrent: readbackIsCurrent })
          }
        }
        if (result.success && (result.data || hasComposeJobs)) {
          if (
            viewerReadyCheckEnabled
            && isUsableViewerReadyReply(result, hasComposeJobs)
            && polledApprovedUrl
            && iframeRef.current === polledFrame
            && approvedIframeNavigationUrlRef.current === polledApprovedUrl
            && viewerReadyNavRevisionRef.current === polledReadyNavRevision
            && !viewerReadyFailedRef.current
          ) {
            if (viewerReadyTimerRef.current) {
              clearTimeout(viewerReadyTimerRef.current)
              viewerReadyTimerRef.current = null
            }
            setViewerReadyFailure(null)
            setViewerReadyProof(prev => (
              prev
              && prev.frame === polledFrame
              && prev.approvedUrl === polledApprovedUrl
              && prev.navigationRevision === polledReadyNavRevision
            ) ? prev : {
              frame: polledFrame,
              approvedUrl: polledApprovedUrl,
              navigationRevision: polledReadyNavRevision,
            })
          }
          const data = result.data ?? result
          const pendingSelection = snapshotSelectionRef.current
          if (pendingSelection && pendingSelection.source === approvedIframeNavigationUrl
            && iframeRef.current && resolveSlideViewerNavigationInfo(result)) {
            if (pendingSelection.restoring) return
            pendingSelection.restoring = true
            try {
              const frame = iframeRef.current
              const info = resolveSlideViewerNavigationInfo(result)!
              const requestedIndex = pendingSelection.index
              const target = Math.min(requestedIndex, info.totalSlides - 1)
              await sendCommand(frame, 'goToSlide', { index: target })
              if (iframeRef.current !== frame || slideMutationOwnerRef.current !== polledOwner) return
              const observed = resolveSlideViewerNavigationInfo(await sendCommand(frame, 'getCurrentSlideInfo'))
              if (iframeRef.current !== frame || slideMutationOwnerRef.current !== polledOwner
                || snapshotSelectionRef.current !== pendingSelection || pendingSelection.index !== requestedIndex
                || observed?.currentVisualIndex !== target) return
              snapshotSelectionRef.current = null
              if (isGridActive) postCommand(frame, 'showGridOverlay')
              if (isBordersActive) postCommand(frame, 'showBorderHighlight')
              setCurrentSlide(target + 1)
              onSlideChangeRef.current?.(target + 1)
              setNativeReadySource(approvedIframeNavigationUrl)
              return
            } finally {
              pendingSelection.restoring = false
            }
          }
          if (studioShell && resolveSlideViewerNavigationInfo(result)) setNativeReadySource(approvedIframeNavigationUrl)
          const verifiedMinimumTotal = Math.max(0, totalSlides || 0, slideCount || 0)
          const {
            currentVisualIndex,
            realTotal: resolvedRealTotal,
            visualTotal: resolvedVisualTotal,
          } = resolveSlideComposeViewerState(data, verifiedMinimumTotal)
          const total = Math.max(resolvedRealTotal, verifiedMinimumTotal)
          const visualTotal = Math.max(resolvedVisualTotal, total)
          const slideNum = currentVisualIndex + 1 // Convert 0-based to 1-based
          const previous = lastSlideInfoRef.current
          const slideInfoChanged = !previous ||
            previous.slide !== slideNum ||
            previous.total !== total ||
            previous.visualTotal !== visualTotal

          if (slideInfoChanged) {
            debugLog(`📊 Slide info: ${slideNum} / ${visualTotal} visual (${total} real)`)
            // An older poll, or Add's own native self-navigation while a later
            // explicit choice is being restored, cannot supersede that choice.
            if (selectionIsCurrent()) {
              lastSlideInfoRef.current = { slide: slideNum, total, visualTotal }
              setCurrentSlide(prev => selectionIsCurrent() && prev !== slideNum ? slideNum : prev)
            }
            setTotalSlides(prev => prev === total ? prev : total)
            setVisualTotalSlides(prev => prev === visualTotal ? prev : visualTotal)
            if (selectionIsCurrent()) onSlideChangeRef.current?.(slideNum)
          }
          const deckSyncSettled = STUDIO_DECK_SYNC_TRUTH_ENABLED ? syncTruthSettledTotals({ data, resolvedVisualTotal, building: deckSyncBuildingRef.current || hasComposeJobs }) : null // DECK-SYNC-TRUTH: after the base's floored totals above, a settled deck takes the viewer's own count (every tick, so a restored count comes down at the first poll)
          if (deckSyncSettled) { setTotalSlides(prev => prev === deckSyncSettled.total ? prev : deckSyncSettled.total); setVisualTotalSlides(prev => prev === deckSyncSettled.visualTotal ? prev : deckSyncSettled.visualTotal) } // DECK-SYNC-TRUTH

          // Reset failure count on success
          setPollingFailureCount(prev => prev === 0 ? prev : 0)
        }
      } catch (error) {
        // Increment failure count and apply backoff
        if (firstTick) { debugLog('⏸️ First poll got no usable answer; not counted'); return false } // STUDIO-FIRST-PAINT: the head-start tick never counts a failure or starts a backoff; false = one retry
        setPollingFailureCount(prev => prev + 1)
        debugLog(`⏸️ Polling failed (attempt ${pollingFailureCount + 1}/${MAX_FAILURES})`)
      }
    }, backoffInterval)

    return () => clearInterval(interval)
  }, [composeJobs.length, pollingFailureCount, slideCount, totalSlides, viewerHasLoaded,
    approvedIframeNavigationUrl, renderSlideMutationOwner, isGridActive, isBordersActive,
    studioPartialArtifact, captureStudioNativeSlideFrame, presentationId, presentationUrl,
    viewerReadyCheckEnabled, viewerReadyFailed, viewerReadyNavRevision])

  const viewerFrameDirtyForRemount = viewerReadyCheckEnabled && isViewerFrameDirtyForRemount({
    nativeSnapshotDirty: nativeSnapshotDirtyRef.current,
    isEditMode,
    isSaving,
    saveStatus,
    notesUnsaved: Boolean(notesV2?.unsavedForCurrentDeck),
    slideMutationPending: slideMutationPendingRef.current || Boolean(slideMutationRequestRef.current),
    pendingDiagramStates: pendingDiagramStatesRef.current.size > 0,
  })
  const viewerFrameDirtyForRemountRef = useRef(viewerFrameDirtyForRemount)
  viewerFrameDirtyForRemountRef.current = viewerFrameDirtyForRemount
  const handleViewerReadyRetry = useCallback(() => {
    if (!viewerReadyCheckEnabled || !approvedPresentationUrl) return
    if (
      viewerFrameDirtyForRemountRef.current
      || isViewerFrameDirtyForRemount({
        nativeSnapshotDirty: nativeSnapshotDirtyRef.current,
        isEditMode,
        isSaving,
        saveStatus,
        notesUnsaved: Boolean(notesV2?.unsavedForCurrentDeck),
        slideMutationPending: slideMutationPendingRef.current || Boolean(slideMutationRequestRef.current),
        pendingDiagramStates: pendingDiagramStatesRef.current.size > 0,
      })
    ) {
      return
    }
    if (viewerReadyTimerRef.current) {
      clearTimeout(viewerReadyTimerRef.current)
      viewerReadyTimerRef.current = null
    }
    setPollingFailureCount(0)
    setViewerReadyProof(null)
    setViewerReadyFailure(null)
    setViewerReadyRetryState(prev => ({
      baseUrl: approvedPresentationUrl,
      count: prev.baseUrl === approvedPresentationUrl ? prev.count + 1 : 1,
    }))
  }, [viewerReadyCheckEnabled, approvedPresentationUrl, isEditMode, isSaving, saveStatus, notesV2?.unsavedForCurrentDeck])

  // Force save handler (for Ctrl+S and retry on error)
  // IMPORTANT: Must be declared BEFORE the keyboard shortcuts useEffect that references it
  const handleForceSave = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    if (!iframeRef.current) return
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    const request = {}
    if (studioShell) studioSaveRequestRef.current = request
    const isCurrent = () => !studioShell || (studioSaveRequestRef.current === request && !!interaction?.isSourceCurrent())
    setSaveStatus('saving')
    try {
      await sendCommand(interaction?.iframe ?? iframeRef.current, 'forceSave')
      if (!isCurrent()) return
      setSaveStatus('saved')
      debugLog('💾 Force save completed')
    } catch (error) {
      if (!isCurrent()) return
      console.error('Error forcing save:', error)
      setSaveStatus('error')
    } finally {
      if (studioSaveRequestRef.current === request) studioSaveRequestRef.current = null
    }
  }, [studioShell, beginStudioViewerInteraction])

  const hasOpenEscapeDialogRef = useRef(false)
  hasOpenEscapeDialogRef.current = Boolean(
    showDeleteDialog
    || showTemplateSave
    || showTemplateIngest
    || showVersionHistory
    || versionHistoryV2Open
    || showPresentationSettings
    || showThemePanel
    || toolbarTemplateMenuOpen
    || toolbarTemplatePickerOpen,
  )

  // Keyboard shortcuts (handlers are now defined above)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!iframeRef.current) return
      if (isGenerating && !isBuildMutatingRef.current) return
      if (studioShell && !shouldHandleStudioCanvasShortcut(e)) return

      // Only handle if not in an input/textarea
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      // A4: the view-only Present frame owns the keyboard. Arrow keys are forwarded to it;
      // nothing reaches the editing frame underneath (no E / G / B / Ctrl+S while presenting).
      if (presentViewOnlyActiveRef.current) {
        const command = presentNavigationCommand(e.key)
        if (command) {
          e.preventDefault()
          postCommand(presentFrameRef.current, command)
        }
        return
      }

      // Piece 054 (Row 5): let arrows and Escape pass through before the build-write guard;
      // block only editing shortcuts (E, G, B, Ctrl/Cmd+S) while locked.
      if (
        isBuildMutatingRef.current
        && (
          ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S'))
          || e.key === 'e' || e.key === 'E'
          || e.key === 'g' || e.key === 'G'
          || e.key === 'b' || e.key === 'B'
        )
      ) {
        e.preventDefault()
        return
      }
      if (
        typeof viewerReadyEditingBlockedRef !== 'undefined'
        && viewerReadyEditingBlockedRef.current
        && (
          ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S'))
          || e.key === 'e' || e.key === 'E'
          || e.key === 'g' || e.key === 'G'
          || e.key === 'b' || e.key === 'B'
        )
      ) {
        e.preventDefault()
        return
      }

      // Ctrl+S / Cmd+S - Force save (in edit mode)
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        if (isEditMode) {
          handleForceSave()
        }
        return
      }

      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault()
          handleNextSlide()
          break
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault()
          handlePrevSlide()
          break
        case 'Escape': {
          if (e.defaultPrevented || e.isComposing || e.keyCode === 229) break
          if (isFullscreenRef.current || Boolean(document.fullscreenElement)) break
          if (hasOpenEscapeDialogRef.current) break
          const openDialogNodes = document.querySelectorAll(
            '[role="dialog"], [role="alertdialog"], [aria-modal="true"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]',
          )
          const hasVisibleDomDialog = Array.from(openDialogNodes).some((node) => {
            const el = node as HTMLElement
            if (el.hidden || el.hasAttribute?.('hidden')) return false
            if (el.getAttribute?.('aria-hidden') === 'true') return false
            if (el.getAttribute?.('data-state') === 'closed') return false
            if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false
            if (el.classList?.contains?.('hidden')) return false
            return true
          })
          if (hasVisibleDomDialog) break
          if (!isEditMode) break
          e.preventDefault()
          void handleToggleEditModeButton(false)
          break
        }
        case 'g':
        case 'G':
          e.preventDefault()
          handleToggleGrid()
          break
        case 'b':
        case 'B':
          e.preventDefault()
          handleToggleBorders()
          break
        case 'e':
        case 'E':
          e.preventDefault()
          handleToggleEditModeButton()
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleNextSlide, handlePrevSlide, isEditMode, handleForceSave, handleToggleGrid, handleToggleBorders, handleToggleEditModeButton, isGenerating, studioShell])

  // Lazy edit mode: automatically enter edit mode when needed
  const ensureEditMode = useCallback(async (
    expectedIframe?: HTMLIFrameElement,
    isCurrent?: () => boolean,
  ): Promise<boolean> => {
    if (isBuildMutatingRef.current) return false
    if (typeof viewerReadyEditingBlockedRef !== 'undefined' && viewerReadyEditingBlockedRef.current) return false
    const interaction = studioShell && !isCurrent ? beginStudioViewerInteraction() : null
    const isAccepted = () => (!interaction || interaction.isCurrent()) && (!isCurrent || isCurrent())
    if (!isAccepted()) return false
    // Studio must also observe native E/Escape exits made inside the iframe.
    if (!studioShell && isEditMode) return true

    if (!iframeRef.current) {
      debugLog('❌ Iframe not ready for edit mode')
      return false
    }

    try {
      const targetIframe = expectedIframe ?? interaction?.iframe ?? iframeRef.current
      // Native E can enter editing before the parent has received a selection.
      // Adopt that state instead of toggling the already-active renderer off.
      const nativeState = studioShell
        ? await sendCommand(targetIframe, 'isEditModeActive')
        : null
      if (!isAccepted()) return false
      const result = nativeState?.isEditing
        ? nativeState
        : await sendCommand(targetIframe, studioShell ? 'enterEditMode' : 'toggleEditMode')
      if (!isAccepted()) return false
      if (result.isEditing) {
        setIsEditMode(true)
        onEditModeChange?.(true)
        debugLog('✏️ Auto-entered edit mode')
        return true
      }
      return false
    } catch (error) {
      console.error('Error entering edit mode:', error)
      return false
    }
  }, [studioShell, isEditMode, onEditModeChange, beginStudioViewerInteraction])

  const handleSaveChanges = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    if (!iframeRef.current) return
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    const request = {}
    if (studioShell) studioSaveRequestRef.current = request
    const isCurrent = () => !studioShell || (studioSaveRequestRef.current === request && !!interaction?.isSourceCurrent())
    setIsSaving(true)
    try {
      await sendCommand(interaction?.iframe ?? iframeRef.current, 'saveAllChanges')
      if (!isCurrent()) return
      debugLog('💾 Changes saved successfully')

      // Exit edit mode after saving
      setIsEditMode(false)
      onEditModeChange?.(false)
    } catch (error) {
      if (!isCurrent()) return
      console.error('Error saving changes:', error)
      if (STUDIO_PASS3_POLISH_B_ENABLED) { toast({ ...STUDIO_POLISH_COPY.saveFailed, variant: 'destructive' }); return } // PASS3-POLISH-B (default off): the Studio toast says it; the finally below runs as it does after the alert
      alert('Failed to save changes. Please try again.')
    } finally {
      if (isCurrent()) setIsSaving(false)
      if (studioSaveRequestRef.current === request) studioSaveRequestRef.current = null
    }
  }, [onEditModeChange, studioShell, beginStudioViewerInteraction])

  const handleCancelEdits = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    if (!iframeRef.current) return

    // Confirm before canceling
    if (!confirm('Are you sure you want to discard all changes?')) {
      return
    }
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    try {
      await sendCommand(interaction?.iframe ?? iframeRef.current, 'cancelEdits')
      if (interaction && !interaction.isCurrent()) return
      setIsEditMode(false)
      onEditModeChange?.(false)
      debugLog('🚫 Edits canceled')
    } catch (error) {
      console.error('Error canceling edits:', error)
    }
  }, [onEditModeChange, studioShell, beginStudioViewerInteraction])

  // Piece 060: surface stale deck conflicts from failed structural commands without reloading or retrying.
  const surfaceDeckCommandConflict = useCallback((showToast = false) => {
    nativeSnapshotDirtyRef.current = true
    setNativeSnapshotSafetyRevision(value => value + 1)
    setSaveStatus('error')
    reportDeckSaveRefused()
    if (showToast) {
      toast(DECK_CONFLICT_TOAST)
    }
  }, [toast])

  // Add slide handler
  const handleAddSlide = useCallback(async (layoutId: SlideLayoutType, options?: { position?: number; backgroundColor?: string }) => {
    if (isBuildMutatingRef.current) return
    const expectedOwner = renderSlideMutationOwner
    const expectedMountGeneration = slideMutationMountRef.current.generation
    const capturedFrame = studioShell ? captureStudioNativeSlideFrame() : null
    if (studioShell && (
      !slideMutationMountRef.current.active
      || slideMutationOwnerRef.current !== expectedOwner
      || !capturedFrame
    )) return
    const pendingRequest = slideMutationRequestRef.current
    if (studioShell && pendingRequest && (
      pendingRequest.owner !== expectedOwner
      || pendingRequest.mountGeneration !== expectedMountGeneration
      || pendingRequest.iframe !== iframeRef.current
      || pendingRequest.isCurrent?.() === false
    )) {
      slideMutationRequestRef.current = null
      slideMutationPendingRef.current = false
    }
    // State updates are asynchronous; the ref closes the same-tick duplicate
    // click window before SlideLayoutPicker can repaint its disabled state.
    if (slideMutationPendingRef.current) return
    const iframe = capturedFrame?.iframe ?? iframeRef.current
    if (!iframe) {
      toast({
        title: 'Error',
        description: 'Presentation not ready',
        variant: 'destructive'
      })
      return
    }

    const navigationRevision = studioSlideNavigationRevisionRef.current
    let addDispatched = false
    let committedSlideNumber: number | null = null
    let reportedRetirement = false
    const request = { owner: expectedOwner, mountGeneration: expectedMountGeneration, iframe,
      operation: 'add' as const, isCurrent: () => false, reportUnconfirmed: () => {} }
    const isCurrentSlideMutation = () => !studioShell || (
      studioNativeMutationPublicationRef.current === request && capturedFrame?.isCurrent() === true
    )
    const isCurrentSlideSelection = () => isCurrentSlideMutation()
      && (!studioShell || studioSlideNavigationRevisionRef.current === navigationRevision)
    const commit = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
      if (!studioShell) { setter(value); return }
      if (isCurrentSlideMutation()) setter(previous => isCurrentSlideMutation() ? value : previous)
    }
    const commitSelection = <T,>(setter: React.Dispatch<React.SetStateAction<T>>, value: T) => {
      if (!studioShell) { setter(value); return }
      if (isCurrentSlideSelection()) setter(previous => isCurrentSlideSelection() ? value : previous)
    }
    const reportRetiredAdd = () => {
      if (!studioShell || !addDispatched || reportedRetirement
        || studioNativeMutationIntentRef.current !== request || !capturedFrame?.isLogicalCurrent()
        || !viewerSrcMatchesApproved(iframeRef.current?.src, expectedOwner.source)) return // LAYOUT-TICKET-READY (PL-62): the frame's src carries ?t=<ticket> when ticketing is on
      reportedRetirement = true
      toast({ title: 'Check slide result',
        description: 'The slide result could not be confirmed. Check the slide list before trying again; do not add it again merely to recover the acknowledgement.',
        variant: 'destructive' })
    }
    request.isCurrent = isCurrentSlideMutation
    request.reportUnconfirmed = reportRetiredAdd
    if (studioShell) {
      studioNativeMutationPublicationRef.current = request
      studioNativeMutationIntentRef.current = request
      studioManualSlideNavigationRef.current = null
      slideMutationRequestRef.current = request
    }
    slideMutationPendingRef.current = true
    if (studioShell) nativeSnapshotStructureEditedRef.current = true
    commit<boolean>(setIsSlideMutationPending, true)
    const notesV2AddOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('add') : null
    const capturedNativeRevision = thumbnailNativeRevisionRef.current
    const capturedMetadataRevision = thumbnailMetadataRef.current.revision
    const invalidateThumbnails = studioShell ? captureThumbnailInvalidation(false) : () => {}
    let commitThumbnailMutation: ReturnType<StudioThumbnailMutationCapture> | undefined
    const isCurrentThumbnailProof = () => isCurrentSlideMutation()
      && capturedNativeRevision === thumbnailNativeRevisionRef.current
      && capturedMetadataRevision === thumbnailMetadataRef.current.revision
    // These reads are optional evidence for unchanged metadata. A refused read
    // never blocks Add, retries its mutation, or substitutes an invented ID.
    const readNativeOrder = async () => {
      try {
        if (!isCurrentSlideMutation()) { reportRetiredAdd(); return null }
        const receipt = await sendCommand(iframe, 'composeGetState', {}, {
          timeoutMs: READ_LAYOUT_COMMAND_TIMEOUT_MS,
        })
        return isCurrentSlideMutation() ? parseStudioNativeSlideOrder(receipt) : null
      } catch { return null }
    }
    const restoreManualSlideSelection = async (expectedTotal: number) => {
      const manual = studioManualSlideNavigationRef.current
      const active = () => isCurrentSlideMutation() && !!manual
        && manual.iframe === iframe && manual.isCurrent()
      if (!active() || !manual) return false
      const selectedId = await manual.selectedId
      if (!selectedId || !active()) return false
      const before = await readNativeOrder()
      if (!active() || !before || before.nativeCount !== expectedTotal) return false
      const index = before.slideIds.indexOf(selectedId)
      if (index < 0) return false
      try {
        if (before.currentVisualIndex !== index) {
          // Existing navigation only: the ID was observed at the user's own
          // selection, and this exact current order proves its new index.
          if (!active()) return false
          await sendCommand(iframe, 'goToSlide', { index })
          if (!active()) return false
        }
        const after = await readNativeOrder()
        if (!active() || !after || after.nativeCount !== expectedTotal
          || after.slideIds[index] !== selectedId || after.currentVisualIndex !== index) return false
        setCurrentSlide(previous => active() ? index + 1 : previous)
        setSelectedSlideIndices(previous => active() ? [index] : previous)
        if (!active()) return false
        onSlideChangeRef.current?.(index + 1)
        return active()
      } catch { return false }
    }
    const proofOwner = {
      userId: expectedOwner.userId ?? '', sessionId: expectedOwner.sessionId ?? '',
      presentationId: expectedOwner.presentationId ?? '', source: expectedOwner.source ?? '',
      activeVersion: expectedOwner.activeVersion, epoch: expectedOwner.generation,
    }
    let beforeOrder: ReturnType<typeof parseStudioNativeSlideOrder> = null
    let provenRows: SlideThumbnail[] | null = null
    let thumbnailCapture: StudioSlideThumbnailCapture | null = null
    let thumbnailCacheRetired = false
    try {
      commitThumbnailMutation = studioShell && expectedOwner.presentationId
        ? onThumbnailMutationCapture?.(expectedOwner.presentationId, expectedOwner) : undefined
      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
      if (studioShell && commitThumbnailMutation && expectedOwner.deckOwnerSessionId === expectedOwner.sessionId) {
        beforeOrder = await readNativeOrder()
        if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
        if (beforeOrder && isCurrentThumbnailProof()) {
          const rows = studioCanonicalThumbnails?.owner === expectedOwner
            && studioCanonicalThumbnails.nativeRevision === capturedNativeRevision
            && studioCanonicalThumbnails.metadataRevision === capturedMetadataRevision
            ? studioCanonicalThumbnails.rows
            : !slidesModifiedByCrud && Array.isArray(slideStructure?.slides)
              ? slideStructure.slides.map((slide: any, index: number) => ({
                  slideNumber: index + 1, slideIndex: index,
                  actualSlideIndex: index, slideId: slide.slide_id || slide.id || null,
                  title: slideTitleLabel(slide.title || slide.slide_type || `Slide ${index + 1}`),
                  content: slide.narrative || slide.key_points?.join(', '),
                  thumbnailUrl: ownedRestoredThumbnailUrl(slide, presentationId),
                })) : []
          const capture = { owner: proofOwner, nativeCount: beforeOrder.nativeCount,
            nativeRevision: capturedNativeRevision, metadataRevision: capturedMetadataRevision }
          if (canAdmitStudioSlideThumbnailMetadata({ captured: capture, current: capture,
            rows, nativeSlideIds: beforeOrder.slideIds })) {
            provenRows = rows
            thumbnailCapture = capture
          }
        }
      }
      const mutationId = createLayoutMutationId('add-slide')
      const result = await sendLayoutMutationWithReconciliation(
        (action, params) => {
          if (!isCurrentSlideMutation()) throw new Error('Native Add frame retired')
          if (action === 'addSlide') addDispatched = true
          return sendCommand(iframe, action, params, {
            timeoutMs: action === 'getElementMutationReceipt'
              ? READ_LAYOUT_COMMAND_TIMEOUT_MS
              : MUTATING_LAYOUT_COMMAND_TIMEOUT_MS,
          })
        },
        'addSlide',
        {
          layout: layoutId,
          position: options?.position ?? currentSlide, // Insert after current slide (0-based in iframe); J2 v2 Blank passes the real position
          ...(options?.backgroundColor ? { background_color: options.backgroundColor } : {}), // J2 v2 Blank: the deck theme's background
        },
        mutationId,
        { attempts: 12, delayMs: 250 },
      ).catch((err) => {
        notesV2AddOp?.failed({ refused: isDeckChangedError(err), ambiguous: layoutMutationStateIsAmbiguous(err) })
        throw err
      })
      if (!isCurrentSlideMutation()) { notesV2AddOp?.failed({ refused: false, ambiguous: true }); reportRetiredAdd(); return }

      if (result.success) {
        // Backend sends slide_index and slide_count directly (not nested in data)
        const resultData = recordValue(result.data)
        const candidateSlideIndex = result.slide_index
          ?? result.slideIndex
          ?? resultData?.slide_index
          ?? resultData?.slideIndex
        const candidateSlideCount = result.slide_count
          ?? result.slideCount
          ?? resultData?.slide_count
          ?? resultData?.slideCount
        const newSlideIndex = typeof candidateSlideIndex === 'number' && Number.isFinite(candidateSlideIndex)
          ? candidateSlideIndex
          : currentSlide
        const newTotal = typeof candidateSlideCount === 'number' && Number.isFinite(candidateSlideCount)
          ? candidateSlideCount
          : totalSlides + 1
        const newSlideNumber = newSlideIndex + 1
        committedSlideNumber = newSlideNumber
        const addedBlankSlideId = typeof recordSessionManualBlankSlideIdRef !== 'undefined' && isSafeBlankSlideLayout(layoutId) ? extractAddedSlideId(result) : null
        if (addedBlankSlideId) recordSessionManualBlankSlideIdRef.current(addedBlankSlideId)

        if (studioShell && capturedNativeRevision === thumbnailNativeRevisionRef.current) {
          // Do not display old-index images while the post-ACK identity read waits.
          setStudioCanonicalThumbnails(previous => isCurrentSlideMutation()
            && thumbnailNativeRevisionRef.current === capturedNativeRevision ? null : previous)
          if (commitThumbnailMutation?.fence?.(expectedOwner) !== true) invalidateThumbnails()
          thumbnailCacheRetired = true
        }
        if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
        commit(setTotalSlides, newTotal)
        slideRailRefreshRef.current() // F8/S-03: re-read the slide inventory after the Add ack
        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {
          commit(setVisualTotalSlides, visualTotalAfterCommit({
            totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal,
          }))
        }
        commitSelection(setCurrentSlide, newSlideNumber) // Update local state (1-based)
        if (studioShell) commitSelection<number[]>(setSelectedSlideIndices, [newSlideIndex])
        // The parent owns the slide index used by Add Element. Publish the
        // authoritative addSlide result before awaiting navigation/edit-mode
        // commands so an immediate Add Blank → Chart cannot target the prior
        // slide while the 3-second viewer poll is still stale.
        if (isCurrentSlideSelection()) onSlideChangeRef.current?.(newSlideNumber)
        if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
        commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure
        if (studioShell) {
          let preserved = false
          if (beforeOrder && provenRows && thumbnailCapture && commitThumbnailMutation && isCurrentThumbnailProof()) {
            const afterOrder = await readNativeOrder()
            if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
            if (afterOrder && isCurrentThumbnailProof()) {
              const plan = planStudioSlideThumbnailMutation({ captured: thumbnailCapture,
                current: thumbnailCapture, mutation: { kind: 'add' },
                acknowledgement: result, verifiedNativeCount: afterOrder.nativeCount })
              const mappedIds = plan.oldIndexByNewIndex.map(oldIndex => oldIndex === null ? null : beforeOrder!.slideIds[oldIndex])
              const order = plan.mode === 'mapped' ? matchStudioNativeAddSlideOrder(mappedIds, afterOrder) : null
              if (order && plan.nativeCount === newTotal) {
                const rows = remapStudioSlideThumbnailRows(provenRows, plan).map((row, index) => ({
                  ...row, slideId: order.slideIds[index],
                })) as SlideThumbnail[]
                if (!addedBlankSlideId && typeof recordSessionManualBlankSlideIdRef !== 'undefined' && isSafeBlankSlideLayout(layoutId) && order.slideIds[newSlideIndex]) {
                  recordSessionManualBlankSlideIdRef.current(order.slideIds[newSlideIndex])
                }
                thumbnailNativeRevisionRef.current += 1
                const nativeRevision = thumbnailNativeRevisionRef.current
                setStudioCanonicalThumbnails(previous => isCurrentSlideMutation()
                  && thumbnailNativeRevisionRef.current === nativeRevision
                  && thumbnailMetadataRef.current.revision === capturedMetadataRevision
                  ? { owner: expectedOwner, nativeRevision, metadataRevision: capturedMetadataRevision, rows }
                  : previous)
                if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
                commitThumbnailMutation(expectedOwner, plan)
                preserved = true
              }
            }
          }
          // New Director metadata does not prove the post-Add physical order.
          // Retire old-index previews even when rich metadata proof changed;
          // a newer native revision or a different owner still wins.
          if (!preserved && isCurrentSlideMutation()
            && capturedNativeRevision === thumbnailNativeRevisionRef.current) {
            thumbnailNativeRevisionRef.current += 1
            const retiredNativeRevision = thumbnailNativeRevisionRef.current
            setStudioCanonicalThumbnails(previous => isCurrentSlideMutation()
              && thumbnailNativeRevisionRef.current === retiredNativeRevision ? null : previous)
            if (!thumbnailCacheRetired) invalidateThumbnails()
          }
        }

        let manualSelectionConfirmed = true
        if (isCurrentSlideSelection()) {
          // Navigate iframe to the new slide (PowerPoint/Keynote behavior).
          await sendCommand(iframe, 'goToSlide', { index: newSlideIndex })
          if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
          if (isCurrentSlideSelection()) {
            // Only the still-current automatic selection owns these editing
            // follow-ups; a later manual slide is not this Add's edit target.
            await sendCommand(iframe, 'toggleBorderHighlight')
            if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
            if (isCurrentSlideSelection()) {
              if (studioShell) await ensureEditMode(iframe, isCurrentSlideSelection)
              else await ensureEditMode()
            }
          }
        }
        if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
        if (studioShell && !isCurrentSlideSelection()) {
          manualSelectionConfirmed = await restoreManualSlideSelection(newTotal)
          if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
        }

        toast({
          title: manualSelectionConfirmed ? 'Slide Added' : 'Slide added; selection not confirmed',
          description: manualSelectionConfirmed ? `New slide inserted at position ${newSlideIndex + 1}`
            : `Slide ${newSlideNumber} was added. Select your slide again; do not add it again.`,
        })

        notesV2AddOp?.succeeded()
        debugLog(`➕ Added ${layoutId} slide at position ${newSlideIndex + 1}`)
      } else {
        notesV2AddOp?.failed({ refused: true })
      }
    } catch (error) {
      if (!isCurrentSlideMutation()) { reportRetiredAdd(); return }
      if (isDeckChangedError(error)) {
        surfaceDeckCommandConflict(true)
        return
      }
      console.error('Error adding slide:', error)
      toast({
        title: committedSlideNumber
          ? 'Slide added; viewer sync delayed'
          : layoutMutationStateIsAmbiguous(error)
            ? 'Check slide result'
            : 'Error',
        description: committedSlideNumber
          ? `Slide ${committedSlideNumber} was added. Reload if the viewer did not navigate to it; do not add it again.`
          : layoutMutationStateIsAmbiguous(error)
            ? 'The slide acknowledgement was delayed. Reload before trying again so a completed slide is not duplicated.'
            : 'Failed to add slide. Please try again.',
        variant: 'destructive'
      })
    } finally {
      notesV2AddOp?.failed({ refused: false, ambiguous: true })
      if (!studioShell || slideMutationRequestRef.current === request) {
        if (studioShell) slideMutationRequestRef.current = null
        slideMutationPendingRef.current = false
        if (!studioShell) setIsSlideMutationPending(false)
        else setIsSlideMutationPending(previous => studioNativeMutationPublicationRef.current === request
          && capturedFrame?.isLogicalCurrent() === true ? false : previous)
      }
    }
  }, [currentSlide, totalSlides, toast, ensureEditMode, studioShell, renderSlideMutationOwner, captureThumbnailInvalidation,
    onThumbnailMutationCapture, studioCanonicalThumbnails, slideStructure, slidesModifiedByCrud, presentationId, captureStudioNativeSlideFrame, surfaceDeckCommandConflict])

  // Duplicate slide handler
  const handleDuplicateSlide = useCallback(async (slideIndex: number) => {
    const mutation = beginStudioNativeSlideMutation('duplicate')
    if (!mutation) return
    const invalidateThumbnails = captureThumbnailInvalidation()
    const notesV2DupOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('duplicate') : null

    try {
      try {
      const result = await sendCommand(mutation.iframe, 'duplicateSlide', {
        index: slideIndex,      // snake_case to match backend
        insert_after: true
      }, studioShell ? { requireRequestId: true } : 5000).catch((err) => {
        notesV2DupOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })
        throw err
      })
      if (!mutation.isCurrent()) { notesV2DupOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('duplicate'); return }

      if (result.success) {
        // Backend sends new_slide_index directly (not nested in data)
        const newSlideIndex = result.new_slide_index ?? result.data?.newSlideIndex ?? slideIndex + 1
        const newTotal = result.slide_count ?? result.data?.slideCount ?? totalSlides + 1
        const retainedDraft = (result?.pendingDraftRetained === true)

        mutation.commit(setTotalSlides, newTotal)
        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {
          mutation.commit(setVisualTotalSlides, visualTotalAfterCommit({
            totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal,
          }))
        }
        if (!retainedDraft) {
          mutation.commitSelection(setCurrentSlide, newSlideIndex + 1)
        }
        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure
        invalidateThumbnails()
        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }

        if (retainedDraft) {
          notesV2DupOp?.succeeded()
          surfaceDeckCommandConflict(true)
          return
        }

        toast({
          title: 'Slide Duplicated',
          description: `Slide copied to position ${newSlideIndex + 1}`
        })

        notesV2DupOp?.succeeded()
        debugLog(`📋 Duplicated slide ${slideIndex + 1} → ${newSlideIndex + 1}`)
      } else {
        notesV2DupOp?.failed({ refused: true })
      }
      } finally { notesV2DupOp?.failed({ refused: false, ambiguous: true }) }
    } catch (error) {
      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('duplicate'); return }
      if (isDeckChangedError(error)) {
        surfaceDeckCommandConflict(true)
        return
      }
      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {
        mutation.reportUnconfirmed('duplicate'); return
      }
      console.error('Error duplicating slide:', error)
      toast({
        title: 'Error',
        description: 'Failed to duplicate slide. Please try again.',
        variant: 'destructive'
      })
    } finally { mutation.release() }
  }, [totalSlides, toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])

  // Open delete dialog for single slide
  const handleOpenDeleteDialog = useCallback((slideIndex: number) => {
    if (isBuildMutatingRef.current) return
    const indices = [slideIndex]
    if (studioShell) {
      if (slideMutationPendingRef.current) return
      const frame = captureStudioNativeSlideFrame()
      if (!frame) return
      const intent = viewerInteractionIntentRef.current
      studioDeleteDialogRef.current = { indices, open: true, submitted: false,
        isCurrent: () => frame.isCurrent() && viewerInteractionIntentRef.current === intent }
    }
    setSlidesToDelete(indices)
    setShowDeleteDialog(true)
  }, [studioShell, captureStudioNativeSlideFrame])

  // Open delete dialog for multiple slides (bulk delete)
  const handleOpenBulkDeleteDialog = useCallback((slideIndices: number[]) => {
    if (isBuildMutatingRef.current) return
    if (slideIndices.length === 0) return
    // Cannot delete all slides
    if (slideIndices.length >= totalSlides) {
      toast({
        title: 'Cannot delete all slides',
        description: 'At least one slide must remain in the presentation.',
        variant: 'destructive'
      })
      return
    }
    if (studioShell) {
      if (slideMutationPendingRef.current) return
      const frame = captureStudioNativeSlideFrame()
      if (!frame) return
      const intent = viewerInteractionIntentRef.current
      studioDeleteDialogRef.current = { indices: slideIndices, open: true, submitted: false,
        isCurrent: () => frame.isCurrent() && viewerInteractionIntentRef.current === intent }
    }
    setSlidesToDelete(slideIndices)
    setShowDeleteDialog(true)
  }, [totalSlides, toast, studioShell, captureStudioNativeSlideFrame])

  const renderStudioDeleteDialog = studioDeleteDialogRef.current
  const handleDeleteDialogOpenChange = useCallback((open: boolean) => {
    if (!studioShell) { setShowDeleteDialog(open); return }
    const dialog = renderStudioDeleteDialog
    if (!dialog || studioDeleteDialogRef.current !== dialog) return
    dialog.open = open
    setShowDeleteDialog(previous => studioDeleteDialogRef.current === dialog ? open : previous)
    // Radix closes its Action after onConfirm. That visibility event must not
    // retire an already dispatched mutation or erase its recovery target.
    if (!open && !dialog.submitted) {
      setSlidesToDelete(previous => studioDeleteDialogRef.current === dialog ? null : previous)
    }
  }, [studioShell, renderStudioDeleteDialog])

  // Confirm delete slide(s) - uses bulk deleteSlides endpoint
  const handleConfirmDelete = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    if (!slidesToDelete || slidesToDelete.length === 0 || !iframeRef.current) return
    const dialog = studioDeleteDialogRef.current
    if (studioShell && (!dialog || !dialog.open || dialog.submitted
      || dialog.indices !== slidesToDelete || !dialog.isCurrent())) return
    const mutation = beginStudioNativeSlideMutation('delete')
    if (!mutation) return
    if (studioShell && dialog) dialog.submitted = true
    const invalidateThumbnails = captureThumbnailInvalidation()

    mutation.commit<boolean>(setIsDeleting, true)
    const notesV2DelOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('delete') : null
    try {
      debugLog('🗑️ Attempting bulk delete with indices:', slidesToDelete)
      const deleteLoadRevision = studioComposeLoadRevisionRef.current // PASS2D B4: the frame lifetime when the command goes out

      // Use bulk delete endpoint - pass all indices at once
      const result = await sendCommand(mutation.iframe, 'deleteSlides', {
        indices: slidesToDelete  // 0-based indices
      }, studioShell ? { requireRequestId: true } : 5000).catch((err) => {
        notesV2DelOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })
        throw err
      })
      if (!mutation.isCurrent()) { notesV2DelOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('delete'); return }

      debugLog('🗑️ Bulk delete response:', result)

      if (!result.success) {
        notesV2DelOp?.failed({ refused: true })
        // Extract error message from various possible response formats
        const errorMsg = result.message
          || result.error
          || (typeof result.detail === 'string' ? result.detail : null)
          || (result.detail?.msg)
          || JSON.stringify(result)
        throw new Error(errorMsg)
      }
      const retainedDraft = (result?.pendingDraftRetained === true)
      if (!retainedDraft && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: deleteLoadRevision, revisionNow: studioComposeLoadRevisionRef.current }) // PASS2D B4: cover the stale canvas until the reloaded frame loads

      // Update local state based on response
      const deletedCount = result.deleted_count || slidesToDelete.length
      const remainingCount = result.remaining_slide_count || (totalSlides - deletedCount)

      mutation.commit(setTotalSlides, remainingCount)
      if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) {
        mutation.commit(setVisualTotalSlides, visualTotalAfterCommit({
          totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: remainingCount,
        }))
      }
      mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure
      invalidateThumbnails()
      mutation.commitSelection<number[]>(setSelectedSlideIndices, []) // Clear the mutation's selection after delete

      if (retainedDraft) {
        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }
        notesV2DelOp?.succeeded()
        surfaceDeckCommandConflict(true)
        return
      }

      // Adjust current slide if needed
      if (currentSlide > remainingCount) {
        mutation.commitSelection(setCurrentSlide, remainingCount)
      } else {
        // Find how many deleted slides were before current
        const deletedBefore = slidesToDelete.filter(i => i < currentSlide - 1).length
        if (deletedBefore > 0) {
          mutation.commitSelection(setCurrentSlide, currentSlide - deletedBefore)
        }
      }

      const message = deletedCount === 1
        ? `Slide ${slidesToDelete[0] + 1} has been removed`
        : `${deletedCount} slides have been removed`

      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }

      toast({
        title: deletedCount === 1 ? 'Slide Deleted' : 'Slides Deleted',
        description: message
      })

      notesV2DelOp?.succeeded()
      debugLog(`🗑️ Bulk deleted ${deletedCount} slide(s), ${remainingCount} remaining`)
    } catch (error) {
      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('delete'); return }
      if (isDeckChangedError(error)) {
        surfaceDeckCommandConflict(true)
        return
      }
      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {
        mutation.reportUnconfirmed('delete'); return
      }
      console.error('Error deleting slides:', error)
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to delete slides. Please try again.',
        variant: 'destructive'
      })
    } finally {
      notesV2DelOp?.failed({ refused: false, ambiguous: true })
      if (!studioShell) {
        setIsDeleting(false)
        setShowDeleteDialog(false)
        setSlidesToDelete(null)
      } else if (dialog && studioDeleteDialogRef.current === dialog && mutation.isLogicalCurrent()) {
        // Busy belongs to this request, even if its exact frame was retired.
        setIsDeleting(previous => studioDeleteDialogRef.current === dialog && mutation.isLogicalCurrent() ? false : previous)
        if (mutation.isCurrent()) {
          dialog.open = false
          setShowDeleteDialog(previous => studioDeleteDialogRef.current === dialog && mutation.isCurrent() ? false : previous)
          setSlidesToDelete(previous => studioDeleteDialogRef.current === dialog && mutation.isCurrent() ? null : previous)
        }
      }
      mutation.release()
    }
  }, [slidesToDelete, totalSlides, currentSlide, toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])

  // Change slide layout handler
  const handleChangeLayout = useCallback(async (slideIndex: number, newLayout: SlideLayoutType) => {
    const safeSlideMenuActive = typeof safeSlideMenuEnabled !== 'undefined' && safeSlideMenuEnabled
    const nativeSlides = safeSlideMenuActive && typeof slideThumbnailsRef !== 'undefined'
      ? slideThumbnailsRef.current.filter((slide) => !slide.buildPlaceholder)
      : []
    const targetSlide = safeSlideMenuActive ? nativeSlides[slideIndex] : undefined
    const targetSlideId = typeof targetSlide?.slideId === 'string' ? targetSlide.slideId.trim() : null
    if (safeSlideMenuActive && !isSessionBlankSlideEligibleForLayoutChange(targetSlide, sessionManualBlankSlideIdsRef.current)) {
      const canRefine = typeof onRefineSlide === 'function'
      toast(
        canRefine
          ? {
              title: 'Refine slide',
              description: 'Layout change is only allowed on an empty blank slide; use Refine or create a new slide',
            }
          : {
              title: 'Add Slide',
              description: 'Layout change is only allowed on an empty blank slide',
            },
      )
      return
    }
    const mutation = beginStudioNativeSlideMutation('layout change')
    if (!mutation) return
    const invalidateThumbnails = captureThumbnailInvalidation()

    try {
      const result = await sendCommand(mutation.iframe, 'changeSlideLayout', {
        index: slideIndex,       // snake_case to match backend
        new_layout: newLayout,
        preserve_content: true
      }, studioShell ? { requireRequestId: true } : 5000)
      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('layout change'); return }

      if (result.success) {
        if (safeSlideMenuActive) clearSessionManualBlankSlideId(targetSlideId)
        invalidateThumbnails()
        if (!mutation.isCurrent()) { mutation.reportUnconfirmed('layout change'); return }
        chatParityLayoutDone.current = true // CHAT-PARITY-VIEWER
        if ((result?.pendingDraftRetained === true)) {
          surfaceDeckCommandConflict(true)
          return
        }
        toast({
          title: 'Layout Changed',
          description: `Slide ${slideIndex + 1} layout updated`
        })

        debugLog(`🔄 Changed slide ${slideIndex + 1} layout to ${newLayout}`)
      }
    } catch (error) {
      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('layout change'); return }
      if (isDeckChangedError(error)) {
        surfaceDeckCommandConflict(true)
        return
      }
      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {
        mutation.reportUnconfirmed('layout change'); return
      }
      console.error('Error changing layout:', error)
      toast({
        title: 'Error',
        description: 'Failed to change layout. Please try again.',
        variant: 'destructive'
      })
    } finally { mutation.release() }
  }, [toast, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict, onRefineSlide])
  const replacePicture = useStudioReplacePicture({ enabled: STUDIO_REPLACE_SLIDE_PICTURE_ENABLED && studioShell, deckOpen: Boolean(approvedPresentationUrl && presentationId), viewerReady: viewerIsReady, presenting: isFullscreen, presentationId, frameUrl: approvedPresentationUrl, activeVersion, currentSlide, railSlideId: slideThumbnails[currentSlide - 1]?.slideId ?? null, railSlideTitle: slideThumbnails[currentSlide - 1]?.title ?? null, tabPausedHint: studioTabPausedHint, templateMode: templateModeOn, building: Boolean(isGenerating || studioPartialArtifact || buildMutating), studioBusy: Boolean(studioFormatBusy), composeJobs, mutationPending: isSlideMutationPending, send: sendCommand, getIframe: () => iframeRef.current, begin: beginStudioNativeSlideMutation, isTrustedReply: (event, frame) => VIEWER_ORIGIN !== null && !LAYOUT_URL_CONFIG_ERROR && isTrustedLayoutViewerMessage(event, frame, VIEWER_ORIGIN), afterReplace: () => { reportDeckChange('element'); if (presentationId) onThumbnailInvalidatedRef.current?.(presentationId); slideRailRefreshRef.current() }, onReloadDeck: onReplacePictureReloadDeck }) // REPLACE-PICTURE (NEXT_PUBLIC_STUDIO_REPLACE_SLIDE_PICTURE): the Replace picture action for the slide on screen; off, it reads and sends nothing

  // Reorder slides handler
  const handleReorderSlides = useCallback(async (fromIndex: number, toIndex: number) => {
    const mutation = beginStudioNativeSlideMutation('reorder')
    if (!mutation) return
    const invalidateThumbnails = captureThumbnailInvalidation()
    const notesV2MoveOp = typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange('move') : null

    try {
      try {
      const result = await sendCommand(mutation.iframe, 'reorderSlides', {
        from_index: fromIndex,   // snake_case to match backend
        to_index: toIndex
      }, studioShell ? { requireRequestId: true } : 5000).catch((err) => {
        notesV2MoveOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })
        throw err
      })
      if (!mutation.isCurrent()) { notesV2MoveOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('reorder'); return }

      if (result.success) {
        const retainedDraft = (result?.pendingDraftRetained === true)
        // Update current slide if it was moved
        if (!retainedDraft && currentSlide === fromIndex + 1) {
          mutation.commitSelection(setCurrentSlide, toIndex + 1)
        }
        mutation.commit<boolean>(setSlidesModifiedByCrud, true) // Invalidate stale slideStructure
        invalidateThumbnails()
        if (!mutation.isCurrent()) { notesV2MoveOp?.failed({ refused: false, ambiguous: true }); mutation.reportUnconfirmed('reorder'); return }

        if (retainedDraft) {
          notesV2MoveOp?.succeeded()
          surfaceDeckCommandConflict(true)
          return
        }

        toast({
          title: 'Slide Moved',
          description: `Slide moved from position ${fromIndex + 1} to ${toIndex + 1}`
        })
        if (typeof safeSlideMenuEnabled !== 'undefined' && safeSlideMenuEnabled && typeof staleSessionBlankOrderThumbnailsRef !== 'undefined') {
          staleSessionBlankOrderThumbnailsRef.current = slideThumbnailsRef.current
        }

        notesV2MoveOp?.succeeded()
        debugLog(`↕️ Moved slide ${fromIndex + 1} → ${toIndex + 1}`)
      } else {
        notesV2MoveOp?.failed({ refused: true })
      }
      } finally { notesV2MoveOp?.failed({ refused: false, ambiguous: true }) }
    } catch (error) {
      if (!mutation.isCurrent()) { mutation.reportUnconfirmed('reorder'); return }
      if (isDeckChangedError(error)) {
        surfaceDeckCommandConflict(true)
        return
      }
      if (studioShell && error instanceof Error && /command timeout/i.test(error.message)) {
        mutation.reportUnconfirmed('reorder'); return
      }
      console.error('Error reordering slides:', error)
      toast({
        title: 'Error',
        description: 'Failed to reorder slides. Please try again.',
        variant: 'destructive'
      })
    } finally { mutation.release() }
  }, [currentSlide, toast, ensureEditMode, captureThumbnailInvalidation, studioShell, beginStudioNativeSlideMutation, surfaceDeckCommandConflict])

  // === Layout Service v7.5.3 API Handlers ===

  // Text Formatting handler
  const handleFormatText = useCallback(async (params: FormatTextParams): Promise<boolean> => {
    if (isBuildMutatingRef.current) return false
    if (!iframeRef.current) {
      toast({
        title: 'Error',
        description: 'Presentation not ready',
        variant: 'destructive'
      })
      return false
    }

    try {
      const result = await sendCommand(iframeRef.current, 'formatText', params)
      if (result.success) {
        debugLog('✏️ Text formatted:', params)
        return true
      }
      return false
    } catch (error) {
      console.error('Error formatting text:', error)
      toast({
        title: 'Format Failed',
        description: 'Select text in the slide first, then apply formatting.',
        variant: 'destructive'
      })
      return false
    }
  }, [toast])

  // Table insertion handler - opens panel for AI table generation
  const handleInsertTable = useCallback(async (rows: number, cols: number): Promise<void> => {
    if (isBuildMutatingRef.current) return
    // Auto-enter edit mode if needed
    if (!await ensureEditMode()) {
      toast({
        title: 'Error',
        description: 'Could not enter edit mode',
        variant: 'destructive'
      })
      return
    }

    // Generate a mock element ID for now (Layout Service will assign real IDs when implemented)
    const mockElementId = `table-${Date.now()}`

    // Create default properties for new table
    const properties: ElementProperties = {
      type: 'table',
      elementId: mockElementId,
      position: { x: 10, y: 20 },
      size: { width: 80, height: 50 },
      rotation: 0,
      locked: false,
      zIndex: 1,
      cols: cols,
      rows: rows,
      hasHeaderRow: true
    }

    // Try to insert via Layout Service if iframe is ready
    if (iframeRef.current) {
      try {
        const result = await sendCommand(iframeRef.current, 'insertTable', {
          componentType: 'TABLE',
          slideIndex: currentSlide - 1,
          gridRow: '5/15',
          gridColumn: '3/30',
          tableHtml: generateTableHTML(rows, cols)
        })

        if (result.success) {
          const elementId = result.elementId || result.data?.elementId
          if (elementId) {
            properties.elementId = elementId
          }
          debugLog(`📊 Table element inserted via Layout Service: ${properties.elementId}`)
        }
      } catch (error) {
        console.warn('Layout Service insertTable not available, showing panel in mock mode:', error)
      }
    }

    // Always show the panel (even in mock mode for UI preview)
    onElementSelected?.(properties.elementId, 'table', properties)
    toast({
      title: 'Table Panel',
      description: `Configure your ${rows}×${cols} table with AI`
    })
  }, [currentSlide, toast, onElementSelected, ensureEditMode])

  // Chart insertion handler - opens panel for AI chart generation
  const handleInsertChart = useCallback(async (params: InsertChartParams): Promise<void> => {
    if (isBuildMutatingRef.current) return
    // Auto-enter edit mode if needed
    if (!await ensureEditMode()) {
      toast({
        title: 'Error',
        description: 'Could not enter edit mode',
        variant: 'destructive'
      })
      return
    }

    // Generate a mock element ID for now (Layout Service will assign real IDs when implemented)
    const mockElementId = `chart-${Date.now()}`
    const chartTypeMap: Record<InsertChartParams['type'], ChartType> = {
      bar: 'bar_vertical',
      line: 'line',
      pie: 'pie',
      doughnut: 'doughnut',
      radar: 'radar',
      polarArea: 'polar_area'
    }

    // Create default properties for new chart
    const properties: ElementProperties = {
      type: 'chart',
      elementId: mockElementId,
      position: { x: 5, y: 15 },
      size: { width: 60, height: 60 },
      rotation: 0,
      locked: false,
      zIndex: 1,
      chartType: chartTypeMap[params.type],
      colorPalette: 'default'
    }

    // Try to insert via Layout Service if iframe is ready
    if (iframeRef.current) {
      try {
        const result = await sendCommand(iframeRef.current, 'insertChart', {
          componentType: 'CHART',
          slideIndex: currentSlide - 1,
          gridRow: '3/16',
          gridColumn: '2/20',
          chartConfig: generateChartConfig(params)
        })

        if (result.success) {
          const elementId = result.elementId || result.data?.elementId
          if (elementId) {
            properties.elementId = elementId
          }
          debugLog(`📈 Chart element inserted via Layout Service: ${properties.elementId}`)
        }
      } catch (error) {
        console.warn('Layout Service insertChart not available, showing panel in mock mode:', error)
      }
    }

    // Always show the panel (even in mock mode for UI preview)
    onElementSelected?.(properties.elementId, 'chart', properties)
    toast({
      title: 'Chart Panel',
      description: `Configure your ${params.type} chart with AI`
    })
  }, [currentSlide, toast, onElementSelected, ensureEditMode])

  // Image insertion handler
  const handleInsertImage = useCallback(async (): Promise<void> => {
    if (isBuildMutatingRef.current) return
    // Auto-enter edit mode if needed
    if (!await ensureEditMode()) {
      toast({
        title: 'Error',
        description: 'Could not enter edit mode',
        variant: 'destructive'
      })
      return
    }

    // Generate a mock element ID for now (Layout Service will assign real IDs when implemented)
    const mockElementId = `image-${Date.now()}`

    // Create default properties for new image
    const properties: ElementProperties = {
      type: 'image',
      elementId: mockElementId,
      position: { x: 25, y: 20 },
      size: { width: 50, height: 50 },
      rotation: 0,
      locked: false,
      zIndex: 1
    }

    // Try to insert via Layout Service if iframe is ready
    if (iframeRef.current) {
      try {
        const result = await sendCommand(iframeRef.current, 'insertImage', {
          componentType: 'IMAGE',
          slideIndex: currentSlide - 1,
          gridRow: '4/14',
          gridColumn: '8/24',
          imageUrl: '', // Placeholder - will be generated via AI
          alt: 'Generated image'
        })

        if (result.success) {
          const elementId = result.elementId || result.data?.elementId
          if (elementId) {
            properties.elementId = elementId
          }
          debugLog(`📷 Image element inserted via Layout Service: ${properties.elementId}`)
        }
      } catch (error) {
        console.warn('Layout Service insertImage not available, showing panel in mock mode:', error)
      }
    }

    // Always show the panel (even in mock mode for UI preview)
    onElementSelected?.(properties.elementId, 'image', properties)
    toast({
      title: 'Image Panel',
      description: 'Configure your AI-generated image'
    })
  }, [currentSlide, toast, onElementSelected, ensureEditMode])

  // Infographic insertion handler
  const handleInsertInfographic = useCallback(async (): Promise<void> => {
    if (isBuildMutatingRef.current) return
    // Auto-enter edit mode if needed
    if (!await ensureEditMode()) {
      toast({
        title: 'Error',
        description: 'Could not enter edit mode',
        variant: 'destructive'
      })
      return
    }

    // Generate a mock element ID for now (Layout Service will assign real IDs when implemented)
    const mockElementId = `infographic-${Date.now()}`

    // Create default properties for new infographic
    const properties: ElementProperties = {
      type: 'infographic',
      elementId: mockElementId,
      position: { x: 5, y: 15 },
      size: { width: 90, height: 70 },
      rotation: 0,
      locked: false,
      zIndex: 1,
      infographicType: 'process'
    }

    // Try to insert via Layout Service if iframe is ready
    if (iframeRef.current) {
      try {
        const result = await sendCommand(iframeRef.current, 'insertInfographic', {
          componentType: 'INFOGRAPHIC',
          slideIndex: currentSlide - 1,
          gridRow: '3/16',
          gridColumn: '2/31',
          infographicType: 'process' // Default type
        })

        if (result.success) {
          const elementId = result.elementId || result.data?.elementId
          if (elementId) {
            properties.elementId = elementId
          }
          debugLog(`📊 Infographic element inserted via Layout Service: ${properties.elementId}`)
        }
      } catch (error) {
        console.warn('Layout Service insertInfographic not available, showing panel in mock mode:', error)
      }
    }

    // Always show the panel (even in mock mode for UI preview)
    onElementSelected?.(properties.elementId, 'infographic', properties)
    toast({
      title: 'Infographic Panel',
      description: 'Choose an infographic type and generate content'
    })
  }, [currentSlide, toast, onElementSelected, ensureEditMode])

  // Diagram insertion handler
  const handleInsertDiagram = useCallback(async (): Promise<void> => {
    if (isBuildMutatingRef.current) return
    // Auto-enter edit mode if needed
    if (!await ensureEditMode()) {
      toast({
        title: 'Error',
        description: 'Could not enter edit mode',
        variant: 'destructive'
      })
      return
    }

    // Generate a mock element ID for now (Layout Service will assign real IDs when implemented)
    const mockElementId = `diagram-${Date.now()}`

    // Create default properties for new diagram
    const properties: ElementProperties = {
      type: 'diagram',
      elementId: mockElementId,
      position: { x: 10, y: 15 },
      size: { width: 80, height: 70 },
      rotation: 0,
      locked: false,
      zIndex: 1,
      diagramType: 'flowchart',
      direction: 'TB',
      theme: 'default'
    }

    // Try to insert via Layout Service if iframe is ready
    if (iframeRef.current) {
      try {
        const result = await sendCommand(iframeRef.current, 'insertDiagram', {
          componentType: 'DIAGRAM',
          slideIndex: currentSlide - 1,
          gridRow: '3/16',
          gridColumn: '4/28',
          diagramType: 'flowchart', // Default type
          direction: 'TB',
          theme: 'default'
        })

        if (result.success) {
          const elementId = result.elementId || result.data?.elementId
          if (elementId) {
            properties.elementId = elementId
          }
          debugLog(`🔀 Diagram element inserted via Layout Service: ${properties.elementId}`)
        }
      } catch (error) {
        console.warn('Layout Service insertDiagram not available, showing panel in mock mode:', error)
      }
    }

    // Always show the panel (even in mock mode for UI preview)
    onElementSelected?.(properties.elementId, 'diagram', properties)
    toast({
      title: 'Diagram Panel',
      description: 'Select a diagram type and generate with AI'
    })
  }, [currentSlide, toast, onElementSelected, ensureEditMode])

  // Insert text box handler
  const handleInsertTextBox = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    // Auto-enter edit mode if needed
    if (!await ensureEditMode()) {
      toast({
        title: 'Error',
        description: 'Could not enter edit mode',
        variant: 'destructive'
      })
      return
    }

    try {
      if (typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') clearCurrentSessionManualBlankSlideRef.current(currentSlide - 1)
      const result = await sendCommand(iframeRef.current!, 'insertTextBox', {
        componentType: 'TEXT_BOX',
        slideIndex: currentSlide - 1, // Convert to 0-based
        gridRow: '6/12',      // Center position
        gridColumn: '8/24',
        content: '<p>Click to edit text</p>'
      })

      if (result.success) {
        const elementId = result.elementId || result.data?.elementId
        if (elementId) {
          setSelectedTextBoxId(elementId)
          onTextBoxSelected?.(elementId, null)
        }
        toast({
          title: 'Text Box Added',
          description: 'Click to edit your text'
        })
        debugLog(`📝 Inserted text box: ${elementId}`)
      }
    } catch (error) {
      console.error('Error inserting text box:', error)
      toast({
        title: 'Error',
        description: 'Failed to add text box. Please try again.',
        variant: 'destructive'
      })
    }
  }, [currentSlide, toast, onTextBoxSelected, ensureEditMode])

  // Delete text box handler
  const handleDeleteTextBox = useCallback(async () => {
    if (isBuildMutatingRef.current) return
    if (!selectedTextBoxId || !iframeRef.current) return

    try {
      const result = await sendCommand(iframeRef.current, 'deleteTextBox', {
        elementId: selectedTextBoxId
      })

      if (result.success) {
        setSelectedTextBoxId(null)
        onTextBoxDeselected?.()
        toast({
          title: 'Text Box Deleted'
        })
        debugLog(`🗑️ Deleted text box: ${selectedTextBoxId}`)
      }
    } catch (error) {
      console.error('Error deleting text box:', error)
      toast({
        title: 'Error',
        description: 'Failed to delete text box',
        variant: 'destructive'
      })
    }
  }, [selectedTextBoxId, toast, onTextBoxDeselected])

  // Get selection info from Layout Service (for AI regeneration)
  const handleGetSelectionInfo = useCallback(async (): Promise<SelectionInfo | null> => {
    if (!iframeRef.current) return null

    try {
      const result = await sendCommand(iframeRef.current, 'getSelectionInfo')
      if (result.success && result.data) {
        return {
          hasSelection: result.data.hasSelection,
          selectedText: result.data.selectedText,
          sectionId: result.data.sectionId,
          slideIndex: result.data.slideIndex
        }
      }
      return { hasSelection: false }
    } catch (error) {
      console.error('Error getting selection info:', error)
      return null
    }
  }, [])

  // Update section content via Layout Service (for AI regeneration)
  const handleUpdateSectionContent = useCallback(async (
    slideIndex: number,
    sectionId: string,
    content: string
  ): Promise<boolean> => {
    if (isBuildMutatingRef.current) return false
    if (!iframeRef.current) {
      toast({
        title: 'Error',
        description: 'Presentation not ready',
        variant: 'destructive'
      })
      return false
    }

    if (studioShell) viewerInteractionIntentRef.current += 1
    if (typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') clearCurrentSessionManualBlankSlideRef.current(slideIndex)
    try {
      const result = await sendCommand(iframeRef.current, 'updateSectionContent', {
        slideIndex,
        sectionId,
        content
      })

      if (result.success) {
        debugLog(`✅ Updated section ${sectionId} on slide ${slideIndex + 1}`)
        return true
      }
      return false
    } catch (error) {
      console.error('Error updating section content:', error)
      toast({
        title: 'Error',
        description: 'Failed to update section content. Please try again.',
        variant: 'destructive'
      })
      return false
    }
  }, [toast, studioShell])

  // Send text box command to iframe (for TextBoxFormatPanel)
  const handleSendTextBoxCommand = useCallback(async (action: string, params: Record<string, any>) => {
    if (isBuildMutatingRef.current) {
      throw new Error(BUILD_MUTATING_REASON)
    }
    if (!iframeRef.current) {
      throw new Error('Iframe not ready')
    }
    if (studioShell) viewerInteractionIntentRef.current += 1
    if (typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') clearCurrentSessionManualBlankSlideRef.current(typeof params?.slideIndex === 'number' ? params.slideIndex : null)
    return sendCommand(iframeRef.current, action, params)
  }, [studioShell])

  // Trigger iframe refresh after Elementor auto-injection
  const triggerIframeRefresh = useCallback(() => {
    if (!iframeRef.current) return
    if (studioShell) viewerInteractionIntentRef.current += 1
    if (typeof clearSessionManualBlankSlideIdRef !== 'undefined') clearSessionManualBlankSlideIdRef.current()

    // Send refreshSlide command to iframe - Layout Service will reload current slide
    postCommand(iframeRef.current, 'refreshSlide')
    debugLog('[Elementor] Triggered iframe refresh after auto-injection')
  }, [studioShell])

  // Send element command - routes to Layout Service or Elementor as appropriate
  const handleSendElementCommand = useCallback(async (action: string, params: Record<string, any>) => {
    if (!iframeRef.current) {
      throw new Error('Iframe not ready')
    }

    const commandType = getCommandType(action)
    const isReadOnlyElementCommand = [
      'getElementGeometry', 'getSlideGenerationContext', 'getTemplateSlotCatalog',
      'getElementThemeVariants', 'getSelectionInfo',
    ].includes(action)
    if (!isReadOnlyElementCommand && isBuildMutatingRef.current) {
      throw new Error(BUILD_MUTATING_REASON)
    }
    if (!isReadOnlyElementCommand && typeof clearCurrentSessionManualBlankSlideRef !== 'undefined') {
      clearCurrentSessionManualBlankSlideRef.current(typeof params?.slideIndex === 'number' ? params.slideIndex : null)
    }
    if (studioShell && !isReadOnlyElementCommand) viewerInteractionIntentRef.current += 1

    try {
    if (STUDIO_SLIDE_OPS_VIA_VIEWER_ENABLED && isSlideOpViewerAction(action)) { // SLIDE-OPS-VIA-VIEWER: the slide panel's duplicate / delete / layout change are the viewer's own commands
      const loadRevisionAtSend = studioComposeLoadRevisionRef.current // SLIDE-OPS-VIA-VIEWER: the frame lifetime when the command goes out
      const notesV2SlideOpKind = action === 'duplicateSlide' ? 'duplicate' : action === 'deleteSlides' ? 'delete' : null
      const notesV2SlideOp = notesV2SlideOpKind && typeof notesV2BridgeRef !== 'undefined' ? notesV2BridgeRef.current?.beginStructuralChange(notesV2SlideOpKind) : null
      let result: any
      try {
        result = await sendCommand(iframeRef.current, action, params, { timeoutMs: SLIDE_OP_VIEWER_TIMEOUT_MS }).catch((err) => {
          notesV2SlideOp?.failed({ refused: isDeckChangedError(err), ambiguous: err instanceof Error && /command timeout/i.test(err.message) })
          throw err
        }) // SLIDE-OPS-VIA-VIEWER: it saves what is pending first, so it gets the mutating-command budget
        if (result?.success) notesV2SlideOp?.succeeded()
        else notesV2SlideOp?.failed({ refused: true })
      } finally {
        notesV2SlideOp?.failed({ refused: false, ambiguous: true })
      }
      const retainedDraft = Boolean(result?.success && (result?.pendingDraftRetained === true))
      if (!retainedDraft && action === 'deleteSlides' && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && studioShell) studioSlideDeleteRefresh.acknowledged({ revisionAtSend: loadRevisionAtSend, revisionNow: studioComposeLoadRevisionRef.current }) // SLIDE-OPS-VIA-VIEWER: the same veil path as the rail's delete
      const newTotal = slideTotalAfterAck(action, result) // SLIDE-OPS-VIA-VIEWER: the rail's own count commits for a delete or a duplicate, so the footer and the rail agree before the reloaded frame reports
      if (newTotal !== null) { // SLIDE-OPS-VIA-VIEWER
        setTotalSlides(newTotal) // SLIDE-OPS-VIA-VIEWER
        if (STUDIO_SLIDE_COUNT_SYNC_ENABLED) setVisualTotalSlides(visualTotalAfterCommit({ totalBefore: slideTotalsRef.current.total, visualBefore: slideTotalsRef.current.visual, totalAfter: newTotal })) // SLIDE-OPS-VIA-VIEWER
        setSlidesModifiedByCrud(true) // SLIDE-OPS-VIA-VIEWER
      } // SLIDE-OPS-VIA-VIEWER
      if (retainedDraft) surfaceDeckCommandConflict(true)
      return result // SLIDE-OPS-VIA-VIEWER
    } // SLIDE-OPS-VIA-VIEWER
    // Direct Layout Service command - send to iframe
    if (commandType === 'layout-service') {
      debugLog(`[ElementCommand] Layout Service: ${action}`, params)
      if (shouldEnsureEditModeForPersistence(action, { enabled: STUDIO_INSERT_PERSIST_ENABLED, studioShell })) { // INSERT-PERSIST: Layout autosave drops changes made outside edit mode
        const targetIframe = iframeRef.current // INSERT-PERSIST
        const tracked = await ensureViewerTracksEdits((a, p) => sendCommand(targetIframe, a, p ?? {})) // INSERT-PERSIST
        if (tracked.entered) { setIsEditMode(true); onEditModeChangeRef.current?.(true) } // INSERT-PERSIST
      } // INSERT-PERSIST
      const timeoutMs = LAYOUT_ELEMENT_COMMAND_TIMEOUTS[action] ?? DEFAULT_LAYOUT_COMMAND_TIMEOUT_MS
      return await sendCommand(iframeRef.current, action, params, { timeoutMs })
    }

    // Elementor command - call Elementor API (auto-injects into Layout Service)
    if (commandType === 'elementor') {
      const endpoint = getElementorEndpoint(action)
      if (!endpoint) {
        throw new Error(`No Elementor endpoint found for: ${action}`)
      }

      debugLog(`[ElementCommand] Elementor: ${action} -> ${endpoint}`)

      try {
        // Build Elementor request with context and position
        const elementorRequest = {
          element_id: params.elementId,
          context: {
            presentation_id: presentationId || 'unknown',
            presentation_title: 'Untitled', // TODO: Get from props if available
            slide_id: `slide-${currentSlide}`,
            slide_index: currentSlide - 1,
          } as ElementorContext,
          position: params.position || {
            grid_row: '4/14',
            grid_column: '2/30'
          } as ElementorPosition,
          prompt: params.prompt,
          // Pass through element-specific params
          ...(params.style && { style: params.style }),
          ...(params.aspectRatio && { aspect_ratio: params.aspectRatio }),
          ...(params.quality && { quality: params.quality }),
          ...(params.chartType && { chart_type: params.chartType }),
          ...(params.colorPalette && { palette: params.colorPalette }),
          ...(params.diagramType && { diagram_type: params.diagramType }),
          ...(params.direction && { direction: params.direction }),
          ...(params.theme && { theme: params.theme }),
          ...(params.infographicType && { infographic_type: params.infographicType }),
          ...(params.colorScheme && { color_scheme: params.colorScheme }),
          ...(params.iconStyle && { icon_style: params.iconStyle }),
          ...(params.rows && { rows: params.rows }),
          ...(params.cols && { columns: params.cols }),
          ...(params.hasHeaderRow !== undefined && { has_header: params.hasHeaderRow }),
        }

        const response = await fetch(`${getElementorServiceUrl()}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(elementorRequest)
        })

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({}))
          throw new Error(errorData.error?.message || `Elementor API error: ${response.status}`)
        }

        const data = await response.json()

        if (!data.success) {
          return {
            success: false,
            error: data.error?.message || 'Elementor generation failed'
          }
        }

        debugLog(`[ElementCommand] Elementor generated and auto-injected: ${data.element_id}`)

        // Elementor auto-injects content - trigger iframe refresh to show it
        if (data.injected) {
          triggerIframeRefresh()
          reportLayoutCommandAck(action) // NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: Elementor injected an element into the deck
        }

        return {
          success: true,
          elementId: data.element_id,
          injected: data.injected
        }
      } catch (error) {
        console.error(`[ElementCommand] Elementor generation failed:`, error)
        return {
          success: false,
          error: error instanceof Error ? error.message : 'Elementor generation failed'
        }
      }
    }

    // Unknown command - try sending to iframe anyway (backwards compatibility)
    console.warn(`[ElementCommand] Unknown command type: ${action}, sending to iframe`)
    return await sendCommand(iframeRef.current, action, params)
    } catch (error) {
      if (isDeckChangedError(error)) surfaceDeckCommandConflict(false)
      throw error
    }
  }, [presentationId, currentSlide, triggerIframeRefresh, studioShell, surfaceDeckCommandConflict])

  const captureStudioElementGeneration = useCallback((): StudioElementGenerationLease | null => {
    if (isBuildMutatingRef.current) return null
    const owner = renderSlideMutationOwner
    const mode = studioFormatModeRef.current
    const safety = getStudioIntroductionSafety()
    if (!studioShell || !owner.userId || !owner.presentationId || !owner.sessionId
      || owner.sessionId === 'new' || owner.deckOwnerSessionId !== owner.sessionId
      || mode.enabled || !safety.ready || safety.busy || safety.error) return null
    const frame = captureStudioNativeSlideFrame()
    if (!frame) return null
    let retired = false
    const isCurrent = () => {
      if (retired) return false
      const current = !isBuildMutatingRef.current && frame.isCurrent() && studioFormatModeRef.current === mode
        && !mode.enabled && getStudioIntroductionSafety().ready
      if (!current) retired = true
      return current
    }
    return {
      isCurrent,
      sendElementCommand: async (action, params) => {
        if (!isCurrent()) throw new Error('The presentation viewer changed during element generation.')
        const result = await handleSendElementCommand(action, params)
        if (!isCurrent()) throw new Error('The presentation viewer changed during element generation. Check the original slide before retrying.')
        return result
      },
    }
  }, [studioShell, renderSlideMutationOwner, captureStudioNativeSlideFrame, getStudioIntroductionSafety, handleSendElementCommand])

  const handleComposePlaceholderAdd = useCallback((jobId: string, visualIndex: number, replaceJobId?: string) => {
    if (studioShell && iframeRef.current) {
      viewerInteractionIntentRef.current += 1
      nativeSnapshotStructureEditedRef.current = true
    }
    return sendCommand(
      iframeRef.current,
      'composePlaceholderAdd',
      {
        job_id: jobId,
        visual_index: visualIndex,
        ...(replaceJobId ? { replace_job_id: replaceJobId } : {}),
      },
      { timeoutMs: 8000, expectedJobId: jobId },
    )
  }, [])

  const handleComposeSlideReconcile = useCallback((
    jobId: string,
    realSlideIndex: number,
    realSlideId?: string | null,
    targetPresentationId?: string | null,
  ) => {
    if (studioShell && iframeRef.current) {
      viewerInteractionIntentRef.current += 1
      nativeSnapshotStructureEditedRef.current = true
    }
    return sendCommand(
      iframeRef.current,
      'composeSlideReconcile',
      {
        job_id: jobId,
        real_slide_index: realSlideIndex,
        ...(realSlideId ? { real_slide_id: realSlideId } : {}),
        ...(targetPresentationId ? { presentation_id: targetPresentationId } : {}),
      },
      { timeoutMs: 8000, expectedJobId: jobId },
    ).then((res) => {
      if (res?.success && typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.onBuildOrChatChange()
      return res
    })
  }, [])

  const handleComposePlaceholderFail = useCallback((jobId: string) => {
    return sendCommand(
      iframeRef.current,
      'composePlaceholderFail',
      { job_id: jobId },
      { timeoutMs: 8000, expectedJobId: jobId },
    )
  }, [])

  const handleComposePlaceholderUpdate = useCallback((
    jobId: string,
    text: string,
    stage?: string | null,
    detail?: string | null,
  ) => {
    return sendCommand(
      iframeRef.current,
      'composePlaceholderUpdate',
      {
        job_id: jobId,
        text,
        ...(stage ? { stage } : {}),
        ...(detail ? { detail } : {}),
      },
      { timeoutMs: 5000, expectedJobId: jobId },
    )
  }, [])

  const handleRefineOverlayMark = useCallback((jobId: string, slideId: string) => {
    return sendCommand(
      iframeRef.current,
      'refineOverlayMark',
      {
        job_id: jobId,
        slide_id: slideId,
      },
      { timeoutMs: 8000, expectedJobId: jobId },
    )
  }, [])

  const handleRefineSlideReconcile = useCallback((
    jobId: string,
    oldSlideId: string,
    realSlideId: string,
    targetPresentationId?: string | null,
  ) => {
    if (studioShell && iframeRef.current) {
      viewerInteractionIntentRef.current += 1
      nativeSnapshotStructureEditedRef.current = true
    }
    return sendCommand(
      iframeRef.current,
      'refineSlideReconcile',
      {
        job_id: jobId,
        old_slide_id: oldSlideId,
        real_slide_id: realSlideId,
        ...(targetPresentationId ? { presentation_id: targetPresentationId } : {}),
      },
      { timeoutMs: 8000, expectedJobId: jobId },
    ).then((res) => {
      if (res?.success && typeof notesV2BridgeRef !== 'undefined') notesV2BridgeRef.current?.onBuildOrChatChange()
      return res
    })
  }, [])

  const handleRefineOverlayClear = useCallback((jobId: string) => {
    return sendCommand(
      iframeRef.current,
      'refineOverlayClear',
      { job_id: jobId },
      { timeoutMs: 8000, expectedJobId: jobId },
    )
  }, [])

  const handleComposeGetState = useCallback(() => {
    return sendCommand(iframeRef.current, 'composeGetState', {}, { timeoutMs: 5000 })
  }, [])

  const handleComposeCaptureSelectionContext = useCallback((): StudioComposeSelectionContext | null => {
    if (!studioShell) return null
    const iframe = iframeRef.current
    const owner = slideMutationOwnerRef.current
    const source = iframe?.src
    const nativeWindow = iframe?.contentWindow
    const mount = slideMutationMountRef.current.generation
    const mode = studioFormatModeRef.current
    const interaction = viewerInteractionIntentRef.current
    const structure = thumbnailNativeRevisionRef.current
    const loadRevision = studioComposeLoadRevisionRef.current
    const loadedFrame = studioComposeLoadedFrameRef.current
    const continuationKey = JSON.stringify([owner.userId, owner.presentationId, owner.sessionId,
      owner.deckOwnerSessionId, owner.activeVersion, mount, mode.revision, interaction, structure])
    const deckOwner = studioComposeDeckOwnerRef.current.token
    if (studioComposeContinuationRef.current?.key !== continuationKey || studioComposeContinuationRef.current.deckOwner !== deckOwner) {
      studioComposeContinuationRef.current = { key: continuationKey, deckOwner, token: {} }
    }
    const continuation = studioComposeContinuationRef.current.token
    let retired = false
    const isCurrent = () => {
      const safety = getStudioIntroductionSafety()
      if (retired || !iframe || !nativeWindow || !owner.userId || !owner.presentationId
        || !owner.sessionId || owner.sessionId === 'new' || owner.deckOwnerSessionId !== owner.sessionId
        || !slideMutationMountRef.current.active || slideMutationMountRef.current.generation !== mount
        || slideMutationOwnerRef.current !== owner || iframeRef.current !== iframe
        || iframe.src !== source || iframe.contentWindow !== nativeWindow
        || !loadedFrame || studioComposeLoadedFrameRef.current !== loadedFrame
        || loadedFrame.iframe !== iframe || !viewerSrcMatchesApproved(source, loadedFrame.source) || loadedFrame.nativeWindow !== nativeWindow // LAYOUT-TICKET-READY (PL-62)
        || loadedFrame.revision !== loadRevision || studioComposeLoadRevisionRef.current !== loadRevision
        || !viewerSrcMatchesApproved(source, owner.source) // LAYOUT-TICKET-READY (PL-62)
        || studioFormatModeRef.current !== mode || mode.enabled
        || viewerInteractionIntentRef.current !== interaction || thumbnailNativeRevisionRef.current !== structure
        || studioSaveRequestRef.current !== null || !safety.ready || safety.dirty || safety.busy || safety.error) {
        retired = true
        return false
      }
      return true
    }
    if (!isCurrent()) return null
    const assertCurrent = () => {
      if (!isCurrent()) throw new Error('Native selection context retired')
    }
    const readNativeOrder = async () => {
      assertCurrent()
      const receipt = await sendCommand(iframe, 'composeGetState', {}, { timeoutMs: 5000 })
      assertCurrent()
      if (!parseStudioNativeSlideOrder(receipt)) throw new Error('Native slide identity/order unavailable')
      return receipt
    }
    return Object.freeze({
      frameEpoch: owner,
      continuationKey: continuation,
      loadRevision,
      interactionRevision: interaction,
      structureRevision: structure,
      presentationUrl: introSafetyRef.current.presentationUrl!,
      isCurrent,
      readNativeOrder,
      restoreIdentity: async ({ slideId, expectedNativeCount, isCurrent: targetIsCurrent }: Parameters<StudioComposeSelectionContext['restoreIdentity']>[0]) => {
        let orderRetired = false
        const active = () => !orderRetired && isCurrent() && targetIsCurrent()
        const check = () => {
          if (!active()) throw new Error('Native selection target retired')
        }
        if (!slideId || slideId !== slideId.trim() || (expectedNativeCount !== null
          && (!Number.isSafeInteger(expectedNativeCount) || expectedNativeCount < 1))) {
          throw new Error('Invalid native selection identity/count')
        }
        check()
        const initial = parseStudioNativeSlideOrder(await readNativeOrder())!
        check()
        const visualIndex = initial.slideIds.indexOf(slideId)
        const nativeCount = initial.nativeCount
        if (visualIndex < 0 || (expectedNativeCount !== null && nativeCount !== expectedNativeCount)) {
          throw new Error('Requested native slide identity/count unavailable')
        }
        const read = async () => {
          check()
          const receipt = await readNativeOrder()
          check()
          const order = parseStudioNativeSlideOrder(receipt)!
          if (order.nativeCount !== nativeCount || order.slideIds[visualIndex] !== slideId) {
            // Never keep navigating an old index after the real ID moved.
            orderRetired = true
            throw new Error('Native slide order changed during selection')
          }
          return order
        }
        await restoreSlideViewerSelection({
          targetVisualIndex: visualIndex,
          readNavigationInfo: async () => {
            const order = await read()
            return { currentVisualIndex: order.currentVisualIndex, totalSlides: order.nativeCount }
          },
          navigate: async index => {
            // Re-read the strict identity immediately before dispatch.
            await read()
            check()
            await sendCommand(iframe, 'goToSlide', { index }, { timeoutMs: 1500 })
            check()
          },
          wait: waitForViewerSettle,
          isActive: active,
        })
        const final = await read()
        check()
        if (final.currentVisualIndex !== visualIndex || final.slideIds[visualIndex] !== slideId) {
          throw new Error('Native selection readback did not match')
        }
        setCurrentSlide(visualIndex + 1)
        setTotalSlides(nativeCount)
        setVisualTotalSlides(nativeCount)
        lastSlideInfoRef.current = { slide: visualIndex + 1, total: nativeCount, visualTotal: nativeCount }
        onSlideChangeRef.current?.(visualIndex + 1)
        return { slideId, visualIndex, nativeCount, verified: true as const }
      },
    })
  }, [studioShell, getStudioIntroductionSafety])

  const handleComposeGoToVisualIndex = useCallback(async (visualIndex: number, options?: { isCurrent?: () => boolean }) => {
    const safeVisualIndex = Math.max(0, visualIndex)
    const iframe = iframeRef.current
    if (!iframe) throw new Error('Iframe not ready')
    const source = iframe.src
    const nativeWindow = iframe.contentWindow
    const owner = slideMutationOwnerRef.current
    const mount = slideMutationMountRef.current.generation
    const interaction = viewerInteractionIntentRef.current
    const structure = thumbnailNativeRevisionRef.current
    const mode = studioFormatModeRef.current
    const isActive = () => (!options?.isCurrent || options.isCurrent())
      && iframeRef.current === iframe && iframe.src === source && iframe.contentWindow === nativeWindow
      && (!studioShell || (slideMutationMountRef.current.active && slideMutationMountRef.current.generation === mount
        && slideMutationOwnerRef.current === owner && viewerInteractionIntentRef.current === interaction
        && thumbnailNativeRevisionRef.current === structure && studioFormatModeRef.current === mode))

    const result = await restoreSlideViewerSelection({
      targetVisualIndex: safeVisualIndex,
      readNavigationInfo: async () => resolveSlideViewerNavigationInfo(await sendCommand(
        iframe,
        'getCurrentSlideInfo',
        {},
        { timeoutMs: 1000 },
      )),
      navigate: async targetVisualIndex => {
        await sendCommand(
          iframe,
          'goToSlide',
          { index: targetVisualIndex },
          { timeoutMs: 1500 },
        )
      },
      wait: waitForViewerSettle,
      isActive,
      onRetry: retry => {
        scTrace(
          retry.phase === 'waiting'
            ? 'viewer.selection_restore.waiting'
            : 'viewer.selection_restore.retry',
          {
            visual_index: safeVisualIndex,
            attempt: retry.attempt,
            phase: retry.phase,
            viewer_state: retry.viewerState,
            error: retry.error instanceof Error ? retry.error.message : retry.error,
          },
        )
      },
    })

    if (!isActive()) throw new Error('Presentation iframe changed during slide selection restore')
    const nextSlide = safeVisualIndex + 1
    setCurrentSlide(nextSlide)
    onSlideChangeRef.current?.(nextSlide)
    return {
      success: true,
      action: 'goToSlide',
      index: safeVisualIndex,
      attempts: result.attempts,
      verified: true,
    }
  }, [studioShell])

  const handleComposeGoToPlaceholder = useCallback(async (jobId: string) => {
    const state = await sendCommand(iframeRef.current, 'composeGetState', {}, { timeoutMs: 5000 })
    const placeholder = Array.isArray(state?.placeholders)
      ? state.placeholders.find((item: any) => item?.job_id === jobId)
      : null
    if (!placeholder || !Number.isFinite(Number(placeholder.visual_index))) {
      throw new Error(`Placeholder not found for job ${jobId}`)
    }
    return handleComposeGoToVisualIndex(Number(placeholder.visual_index))
  }, [handleComposeGoToVisualIndex])

  // Expose APIs to parent component when iframe is ready
  useEffect(() => {
    if (!onApiReady) return

    if (!viewerIsReady) {
      onApiReady(null)
      return
    }

    onApiReady({
      getSelectionInfo: handleGetSelectionInfo,
      updateSectionContent: handleUpdateSectionContent,
      sendTextBoxCommand: handleSendTextBoxCommand,
      sendElementCommand: handleSendElementCommand,
      // MDC P8: index-based navigation for chat-invoked element placement.
      goToSlide: handleGoToSlide,
      ...(studioShell && CHAT_STALE_VIEWER_GUARD_ENABLED ? { getStudioSaveStatus } : {}), // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      ...(studioShell ? { getStudioIntroductionSafety, captureStudioElementGeneration } : {})
    })

    return () => onApiReady(null)
  }, [viewerIsReady, onApiReady, handleGetSelectionInfo, handleUpdateSectionContent, handleSendTextBoxCommand, handleSendElementCommand, handleGoToSlide, studioShell, getStudioIntroductionSafety, captureStudioElementGeneration])
  // CHAT-ELEMENT-EDIT: while the viewer is ready, an element edit from chat can use its lazy edit mode (what selecting an element does), so Layout's autosave tracks the change. Flag off: nothing registers.
  useEffect(() => { // CHAT-ELEMENT-EDIT
    if (!CHAT_ELEMENT_EDIT_ENABLED || !viewerIsReady) return // CHAT-ELEMENT-EDIT
    return registerChatEditViewer({ ensureEditMode: () => ensureEditMode() }) // CHAT-ELEMENT-EDIT
  }, [viewerIsReady, ensureEditMode]) // CHAT-ELEMENT-EDIT

  useEffect(() => {
    if (!onComposeApiReady) return

    if (!viewerIsReady) {
      onComposeApiReady(null)
      return
    }

    onComposeApiReady({
      composePlaceholderAdd: handleComposePlaceholderAdd,
      composeSlideReconcile: handleComposeSlideReconcile,
      composePlaceholderUpdate: handleComposePlaceholderUpdate,
      composePlaceholderFail: handleComposePlaceholderFail,
      composeGetState: handleComposeGetState,
      composeGoToPlaceholder: handleComposeGoToPlaceholder,
      composeGoToVisualIndex: handleComposeGoToVisualIndex,
      ...(studioShell ? { composeCaptureSelectionContext: handleComposeCaptureSelectionContext } : {}),
      refineOverlayMark: handleRefineOverlayMark,
      refineSlideReconcile: handleRefineSlideReconcile,
      refineOverlayClear: handleRefineOverlayClear,
    })

    return () => onComposeApiReady(null)
  }, [
    viewerIsReady,
    onComposeApiReady,
    handleComposePlaceholderAdd,
    handleComposeSlideReconcile,
    handleComposePlaceholderUpdate,
    handleComposePlaceholderFail,
    handleComposeGetState,
    handleComposeGoToPlaceholder,
    handleComposeGoToVisualIndex,
    handleComposeCaptureSelectionContext,
    studioShell,
    renderSlideMutationOwner,
    handleRefineOverlayMark,
    handleRefineSlideReconcile,
    handleRefineOverlayClear,
  ])

  const handleFullscreen = useCallback(async () => {
    if (!isFullscreenRef.current && !document.fullscreenElement && isBuildMutatingRef.current) return
    const targetContainer = containerRef.current
    if (!targetContainer) return
    const interaction = studioShell ? beginStudioViewerInteraction() : null
    const isCurrent = () => !interaction || (
      interaction.isCurrent() && containerRef.current === targetContainer
    )
    if (!isCurrent()) return

    try {
      if (presentExitDesynced(STUDIO_PRESENT_EXIT_FIX_ENABLED, isFullscreenRef.current, Boolean(document.fullscreenElement))) { await leaveBrowserFullscreen(document); if (!isCurrent()) return; setIsFullscreen(false); return } // AUDIT-PRESENT-EXIT: the page says presenting, the browser says not full screen: Exit leaves Present (the toggle below would ask for fullscreen again)
      if (!document.fullscreenElement) {
        if (studioShell && iframeRef.current) {
          const targetIframe = interaction!.iframe
          const current = await sendCommand(targetIframe, 'isEditModeActive')
          if (!isCurrent()) return
          let observed = current
          if (current.isEditing) {
            await sendCommand(targetIframe, 'exitEditMode')
            if (!isCurrent()) return
            observed = await sendCommand(targetIframe, 'isEditModeActive')
            if (!isCurrent()) return
          }
          setIsEditMode(Boolean(observed.isEditing))
          onEditModeChange?.(Boolean(observed.isEditing))
          if (observed.isEditing || !isCurrent()) return
        }
        // Exit edit mode before entering fullscreen (presentation mode should not be editable)
        if (!studioShell && isEditMode && iframeRef.current) {
          await sendCommand(iframeRef.current, 'exitEditMode')
          setIsEditMode(false)
          onEditModeChange?.(false)
          debugLog('✏️ Exited edit mode for fullscreen presentation')
        }

        // Hide grid overlay before entering fullscreen
        if (isGridActive && iframeRef.current) {
          await sendCommand(interaction?.iframe ?? iframeRef.current, 'hideGridOverlay')
          if (!isCurrent()) return
          setIsGridActive(false)
          debugLog('📐 Hid grid overlay for fullscreen presentation')
        }

        // Hide border highlight before entering fullscreen
        if (isBordersActive && iframeRef.current) {
          await sendCommand(interaction?.iframe ?? iframeRef.current, 'hideBorderHighlight')
          if (!isCurrent()) return
          setIsBordersActive(false)
          debugLog('🔲 Hid borders for fullscreen presentation')
        }

        // Enter fullscreen on container - we control the UI with black backgrounds
        if (!isCurrent()) return
        await (studioShell ? targetContainer : containerRef.current!).requestFullscreen()
        if (!isCurrent()) return
        setIsFullscreen(true)
        debugLog('🖥️ Entered fullscreen mode')
      } else {
        // Exit fullscreen
        await document.exitFullscreen()
        if (!isCurrent()) return
        setIsFullscreen(false)
        debugLog('🖥️ Exited fullscreen mode')
      }
    } catch (error) {
      console.error('❌ Fullscreen error:', error)
    }
  }, [studioShell, isEditMode, onEditModeChange, isGridActive, isBordersActive, beginStudioViewerInteraction])
  // CHAT-PARITY-VIEWER: the state the buttons read, and the handlers they call, for the "/" commands (flag off: null, and no effect below does anything).
  const chatParityViewerOn = studioShell && process.env.NEXT_PUBLIC_STUDIO_CHAT_COMMANDS === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_CLEAN === 'true' && process.env.NEXT_PUBLIC_STUDIO_CHAT_PARITY_COMMANDS === 'true' // CHAT-PARITY-VIEWER
  chatParityViewerLive.current = !chatParityViewerOn ? null : { // CHAT-PARITY-VIEWER
    state: { ready: viewerIsReady, slideCount: totalSlides, slide: currentSlide, editing: isEditMode, grid: isGridActive, borders: isBordersActive, rail: railShown, presenting: isFullscreen, building: Boolean(isGenerating || isBuildMutatingRef.current), // CHAT-PARITY-VIEWER
      slideReason: isBuildMutatingRef.current ? BUILD_MUTATING_REASON : studioToolbarDisabledReason('add-slide', { tabPausedHint: studioTabPausedHint, viewerIsReady, templateModeOn, slideMutationPending: isSlideMutationPending }), save: isSaving ? 'saving' : saveStatus, // CHAT-PARITY-VIEWER
      version: { active: activeVersion ?? 'blank', has: ['blank', ...(strawmanPreviewUrl ? ['strawman' as const] : []), ...(finalPresentationUrl ? ['final' as const] : [])] } }, // CHAT-PARITY-VIEWER
    actions: { goTo: handleGoToSlide, next: handleNextSlide, prev: handlePrevSlide, present: () => { if (!isFullscreenRef.current && isBuildMutatingRef.current) return; return handleFullscreen() }, toggleGrid: () => { if (isBuildMutatingRef.current) return; handleToggleGrid() }, toggleBorders: () => { if (isBuildMutatingRef.current) return; return handleToggleBorders() }, save: () => { if (isBuildMutatingRef.current) return; return handleSaveChanges() }, discard: () => { if (isBuildMutatingRef.current) return; return handleCancelEdits() }, // CHAT-PARITY-VIEWER
      addBlank: (position: number) => isBuildMutatingRef.current ? Promise.resolve(false) : chatParityViewerMod.current?.addBlankSlide(handleAddSlide, position, ADD_SLIDE_V2_ENABLED ? addSlideV2Settings : undefined, currentSlide), // CHAT-PARITY-VIEWER
      changeLayout: async (index: number, layout: string) => { if (isBuildMutatingRef.current) return false; chatParityLayoutDone.current = false; await handleChangeLayout(index, layout as SlideLayoutType); return chatParityLayoutDone.current }, // CHAT-PARITY-VIEWER
      setEditing: (editing: boolean) => { if (editing && isBuildMutatingRef.current) return Promise.resolve(); return handleToggleEditModeButton(editing) }, setVersion: (version: 'blank' | 'strawman' | 'final') => onVersionSwitch?.(version), // CHAT-PARITY-VIEWER
      setRail: (show: boolean) => { if (show !== railShown) handleToggleOverview() } } } // CHAT-PARITY-VIEWER: the rail button's own handler (it reveals a rail a panel folded away, else flips the user's show / hide choice), only when the rail is not already as asked
  useEffect(() => { if (!chatParityViewerOn) return; let off: (() => void) | null = null; let live = true; void import('@/lib/studio-chat-parity-viewer').then(mod => { if (!live) return; chatParityViewerMod.current = mod; off = mod.registerViewer(() => chatParityViewerLive.current) }); return () => { live = false; off?.() } }, [chatParityViewerOn]) // CHAT-PARITY-VIEWER
  useEffect(() => { if (chatParityViewerOn) chatParityViewerMod.current?.publishViewerState() }) // CHAT-PARITY-VIEWER: after every commit; the bus tells the composer only when the state it shows changed
  chatParityWorkspaceLive.current = !chatParityViewerOn ? null : { // CHAT-PARITY-WORKSPACE (same gate as the viewer commands above): the Template menu's Template Mode item, for /template-mode
    state: { mode: { builder: Boolean(templateBuilderEnabled), on: templateModeOn, available: templateModeAvailable, blocked: isBuildMutatingRef.current ? BUILD_MUTATING_REASON : studioToolbarDisabledReason('template', { tabPausedHint: studioTabPausedHint, viewerIsReady, templateModeOn, slideMutationPending: isSlideMutationPending }) } }, // CHAT-PARITY-WORKSPACE: drawn with the templates feature; the Template button's own reason (the viewer loading, a paused tab); available = a template is chosen
    actions: { setTemplateMode: (on: boolean) => { if (on && isBuildMutatingRef.current) return; if (studioShell) viewerInteractionIntentRef.current += 1; onTemplateModeChange?.(on) } } } // CHAT-PARITY-WORKSPACE: the item's own click, asked for the mode wanted (the same intent bump, the same page callback)
  useEffect(() => { if (!chatParityViewerOn) return; let off: (() => void) | null = null; let live = true; void import('@/lib/studio-chat-parity-workspace').then(mod => { if (!live) return; chatParityWorkspaceMod.current = mod; off = mod.registerWorkspacePart('viewer', () => chatParityWorkspaceLive.current) }); return () => { live = false; off?.() } }, [chatParityViewerOn]) // CHAT-PARITY-WORKSPACE
  useEffect(() => { if (chatParityViewerOn) chatParityWorkspaceMod.current?.publishWorkspaceState() }) // CHAT-PARITY-WORKSPACE: after every commit; the bus tells the composer only when the merged state it shows changed

  // Debug: Log button states
  useEffect(() => {
    debugLog(`🎯 Button states - currentSlide: ${currentSlide}, totalSlides: ${totalSlides}`)
    debugLog(`   Prev disabled: ${currentSlide === 1}`)
    debugLog(`   Next disabled: ${currentSlide === totalSlides}`)
  }, [currentSlide, totalSlides])

  // Handle fullscreen change events (user presses ESC or F11)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const isNowFullscreen = !!document.fullscreenElement
      setIsFullscreen(isNowFullscreen)
      // When entering fullscreen, hide toolbar initially
      if (isNowFullscreen) {
        setShowToolbar(false)
      } else {
        setShowToolbar(true)
        setFullscreenSlideSize(null) // Reset when exiting fullscreen
      }
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // A4: leaving Present drops a failed view-only frame so the next Present tries again, and
  // brings the editing frame to the slide the audience ended on (the editing frame never moved).
  useEffect(() => {
    if (!presentViewOnlyEnabled || isFullscreen) return
    setPresentFrameFailed(false)
  }, [presentViewOnlyEnabled, isFullscreen])
  useEffect(() => {
    if (presentViewOnlyActive) return
    const endedOn = presentSlideIndexRef.current
    if (endedOn === null) return
    presentSlideIndexRef.current = null
    // The deck can have changed while presenting (a mutation shortened it): never ask for a slide past the end.
    const target = clampPresentSlideIndex(endedOn, presentSlideTotal)
    if (target !== currentSlide - 1) void handleGoToSlide(target)
  }, [presentViewOnlyActive, currentSlide, presentSlideTotal, handleGoToSlide])

  // Calculate optimal slide dimensions in fullscreen mode
  useEffect(() => {
    if (!isFullscreen || !slideContainerRef.current) return

    const calculateSize = () => {
      const container = slideContainerRef.current
      if (!container) return

      // Get actual container dimensions (accounts for all padding/margins)
      const containerWidth = container.clientWidth
      const containerHeight = container.clientHeight

      // Calculate optimal 16:9 dimensions that fit within container
      const aspectRatio = 16 / 9
      let width = containerWidth
      let height = width / aspectRatio

      // If calculated height exceeds container, constrain by height instead
      if (height > containerHeight) {
        height = containerHeight
        width = height * aspectRatio
      }

      debugLog(`📐 Fullscreen slide size: ${Math.round(width)}x${Math.round(height)} (container: ${containerWidth}x${containerHeight})`)
      setFullscreenSlideSize({ width, height })
    }

    // Calculate immediately and on resize
    calculateSize()
    window.addEventListener('resize', calculateSize)

    return () => window.removeEventListener('resize', calculateSize)
  }, [isFullscreen])

  // Calculate optimal slide dimensions in normal mode (fit-contain)
  useEffect(() => {
    if (isFullscreen) return
    const container = slideContainerRef.current
    if (!container) return

    const calculate = () => {
      const { width, height } = container.getBoundingClientRect()
      // Subtract padding (p-4 = 16px each side)
      const pw = width - 32, ph = height - 32
      if (pw <= 0 || ph <= 0) return
      const ratio = 16 / 9
      let w = pw, h = w / ratio
      if (h > ph) { h = ph; w = h * ratio }
      setNormalSlideSize({ width: w, height: h })
    }

    // Immediate calculation on mount/URL change
    calculate()

    const ro = new ResizeObserver(() => calculate())
    ro.observe(container)
    return () => ro.disconnect()
  }, [isFullscreen, presentationUrl])

  // Auto-hide toolbar in fullscreen mode
  useEffect(() => {
    if (!isFullscreen) return

    let hideTimeout: NodeJS.Timeout

    const handleMouseMove = (e: MouseEvent) => {
      // Show toolbar if mouse is near top (within 100px)
      if (e.clientY < 100) {
        setShowToolbar(true)
        // Hide again after 3 seconds of no movement
        clearTimeout(hideTimeout)
        hideTimeout = setTimeout(() => {
          setShowToolbar(false)
        }, 3000)
      } else {
        // Hide toolbar if mouse is away from top
        setShowToolbar(false)
      }
    }

    window.addEventListener('mousemove', handleMouseMove)

    return () => {
      window.removeEventListener('mousemove', handleMouseMove)
      clearTimeout(hideTimeout)
    }
  }, [isFullscreen])

  // Listen for save status/refine events from iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return
      // STUDIO-COMP3-CALL-TILE: notice begins
      if (event.data?.type === 'deckster:slide-shown') {
        const loaded = studioComposeLoadedFrameRef.current
        if (studioCallCanvas && isStudioSlideShownNotice(event.data) && loaded
          && loaded.iframe === iframeRef.current && loaded.nativeWindow === event.source
          && loaded.revision === studioComposeLoadRevisionRef.current
          && viewerSrcMatchesApproved(loaded.iframe.src, loaded.source)
          && viewerSrcMatchesApproved(loaded.source, slideMutationOwnerRef.current.source)) {
          // A notice retires permission. Only fresh bridge replies can restore it.
          retireStudioCallFrame()
        }
        return
      }
      // STUDIO-COMP3-CALL-TILE: notice ends
      const type = event.data?.type
      if (typeof type !== 'string' || !isLayoutViewerEvent(type)) return

      if (isDiagramRendererStateEvent(type)) {
        if (isBuildMutatingRef.current) return
        const update = parseDiagramRendererStateUpdate(event.data)
        if (!update) return
        if (studioShell) viewerInteractionIntentRef.current += 1
        pendingDiagramStatesRef.current.set(update.elementId, update)
        const previousTimer = diagramStateTimersRef.current.get(update.elementId)
        if (previousTimer !== undefined) window.clearTimeout(previousTimer)
        if (update.action === 'taskColumnResize' || update.action === 'rowLabelResize') {
          // Resize-end is an explicit terminal renderer event. Persist it
          // immediately so a fast Regenerate preflight cannot beat debounce.
          diagramStateTimersRef.current.delete(update.elementId)
          pendingDiagramStatesRef.current.delete(update.elementId)
          postCommand(iframeRef.current, 'updateDiagramRendererState', update)
          return
        }
        const timer = window.setTimeout(() => {
          diagramStateTimersRef.current.delete(update.elementId)
          const pending = pendingDiagramStatesRef.current.get(update.elementId)
          pendingDiagramStatesRef.current.delete(update.elementId)
          if (!pending) return
          postCommand(iframeRef.current, 'updateDiagramRendererState', pending)
        }, 250)
        diagramStateTimersRef.current.set(update.elementId, timer)
        return
      }

      // Handle save status updates from auto-save system
      if (type === 'save_status' || type === 'saveStatusChanged') {
        const status = event.data.status as SaveStatus
        if (!['saved', 'unsaved', 'saving', 'error'].includes(status)) return
        // STUDIO-COMP3-CALL-TILE: save begins
        if (studioCallCanvas) {
          studioCallDirtyRef.current = status !== 'saved' || event.data.hasPendingChanges === true
          retireStudioCallFrame()
        }
        // STUDIO-COMP3-CALL-TILE: save ends
        if (CHAT_ELEMENT_EDIT_ENABLED) publishViewerSaveEvent({ status, hasPendingChanges: typeof event.data.hasPendingChanges === 'boolean' ? event.data.hasPendingChanges : null }) // CHAT-ELEMENT-EDIT: the ack an element edit from chat waits for (Layout's saveStatusChanged); flag off: nothing
        if (status !== 'saved') {
          if (safeSlideMenuEnabled) {
            clearSessionManualBlankSlidesForSaveEventRef.current(event.data as Record<string, unknown>)
          }
          if (!studioArrangeOwnsSaveStatus(status)) // STUDIO-ARRANGE: Layout's "unsaved" for the selection's own Arrange command (it arrives before the answer) does not retire the selection
          if (studioShell) viewerInteractionIntentRef.current += 1
          nativeSnapshotDirtyRef.current = true
          if (isDeckSaveRefused(event.data)) reportDeckSaveRefused(); else // DECK-SAVE-REFUSED-NOTICE: Layout refused a stale whole-deck save (status error + deckChanged): the existing deck-changed notice, not this tab's own edit (flag off: isDeckSaveRefused is false, the next line runs as before)
          reportOwnDeckEdit() // NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE: this tab's own autosave is not "another tab" (no-op with the flag off)
        }
        else if (event.data.hasPendingChanges === false) nativeSnapshotDirtyRef.current = false
        setNativeSnapshotSafetyRevision(value => value + 1)
        setSaveStatus(status)
        debugLog(`💾 Save status: ${status}`)
      }

      if (
        type === 'refineElementRequested' &&
        event.data.elementId &&
        (event.data.componentType || event.data.elementType)
      ) {
        if (isBuildMutatingRef.current) return
        onRefineElementRequested?.({
          elementId: String(event.data.elementId),
          elementType: String(event.data.elementType || event.data.componentType),
          componentType: event.data.componentType ? String(event.data.componentType) : undefined,
          slideIndex: typeof event.data.slideIndex === 'number' ? event.data.slideIndex : undefined,
          gridPosition: event.data.gridPosition,
          isBlank: Boolean(event.data.isBlank),
          formatting: event.data.formatting,
          properties: event.data.properties,
          themeVariantId: typeof event.data.themeVariantId === 'string'
            ? event.data.themeVariantId
            : typeof event.data.theme_variant_id === 'string'
              ? event.data.theme_variant_id
              : null,
          themeBindings: event.data.themeBindings || event.data.theme_bindings,
          styleOwner: event.data.styleOwner || event.data.style_owner || null,
          themeVariantSource: event.data.themeVariantSource || event.data.theme_variant_source || null,
          researchProvenance: event.data.researchProvenance || event.data.research_provenance || null,
          semanticRole: event.data.semanticRole || event.data.semantic_role || null,
          slotName: event.data.slotName || event.data.slot_name || null,
          slotKind: event.data.slotKind || event.data.slot_kind || null,
          accessoryType: event.data.accessoryType || event.data.accessory_type || null,
          generationConfig: resolveRefineElementGenerationConfig(event.data),
          citationsUsed: event.data.citationsUsed || event.data.citations_used || null,
          metricsColorVariant: event.data.metricsColorVariant || event.data.metrics_color_variant || null,
          diagramSubtype: event.data.diagramSubtype || event.data.diagram_subtype
            || event.data.diagramType || event.data.diagram_type || null,
          zIndex: typeof (event.data.zIndex ?? event.data.z_index) === 'number'
            ? Number(event.data.zIndex ?? event.data.z_index)
            : null,
          content: event.data.content,
        })
      }
    }

    window.addEventListener('message', handleMessage)
    return () => {
      window.removeEventListener('message', handleMessage)
      diagramStateTimersRef.current.forEach(timer => window.clearTimeout(timer))
      diagramStateTimersRef.current.clear()
      pendingDiagramStatesRef.current.clear()
    }
  }, [onRefineElementRequested, studioCallCanvas, retireStudioCallFrame]) // STUDIO-COMP3-CALL-TILE: save deps
  // CHAT-STALE-VIEWER-GUARD CHAT-PARITY: the viewer's save acknowledgements for a chat add (lib/chat-stale-viewer-guard.ts requireChatAddSaved), published beside the effect above (which publishes them for the edit flag). A separate effect, so the one above is untouched. Off, or with the edit flag on: nothing.
  useEffect(() => { // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
    if (!CHAT_STALE_VIEWER_GUARD_ENABLED || CHAT_ELEMENT_EDIT_ENABLED) return // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
    const handleSaveAck = (event: MessageEvent) => { // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      const type = event.data?.type // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      if (type !== 'save_status' && type !== 'saveStatusChanged') return // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      const status = event.data.status as SaveStatus // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      if (!['saved', 'unsaved', 'saving', 'error'].includes(status)) return // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
      publishViewerSaveEvent({ status, hasPendingChanges: typeof event.data.hasPendingChanges === 'boolean' ? event.data.hasPendingChanges : null }) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
    } // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
    window.addEventListener('message', handleSaveAck) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
    return () => window.removeEventListener('message', handleSaveAck) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY
  }, []) // CHAT-STALE-VIEWER-GUARD CHAT-PARITY

  // Piece 060: surface stale deck conflicts from failed structural commands (including
  // Master / Theme / Restore / Slide CRUD replies) without reloading or retrying.
  useEffect(() => {
    const handleStructuralCommandConflict = (event: MessageEvent) => {
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return
      if (!isDeckChangedCommandReply(event.data)) return
      surfaceDeckCommandConflict(false)
    }
    window.addEventListener('message', handleStructuralCommandConflict)
    const unsubscribeRestoreDraftRetained =
      typeof onRestoreDraftRetained === 'function'
        ? onRestoreDraftRetained(() => surfaceDeckCommandConflict(false))
        : () => {}
    return () => {
      window.removeEventListener('message', handleStructuralCommandConflict)
      unsubscribeRestoreDraftRetained()
    }
  }, [surfaceDeckCommandConflict])

  // Listen for text box selection events from iframe
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return

      // Handle text box selection - auto-enter edit mode
      if (event.data.type === 'textBoxSelected') {
        if (isBuildMutatingRef.current) return
        const elementId = event.data.elementId
        const formatting = event.data.formatting as TextBoxFormatting | null
        const componentType = typeof event.data.componentType === 'string'
          ? event.data.componentType
          : undefined

        // Auto-enter edit mode when user clicks on a text box
        const interaction = studioShell ? beginStudioViewerInteraction() : null
        if (interaction && !interaction.isCurrent()) return
        const entered = await ensureEditMode(interaction?.iframe ?? undefined, interaction?.isCurrent)
        if (interaction && (!entered || !interaction.isCurrent())) return

        studioArrangeSelectionRef.current = null // STUDIO-ARRANGE: a text box's selection carries no properties
        setSelectedTextBoxId(elementId)
        captureStudioFormatSelection(elementId, 'textBoxSelected')
        onTextBoxSelected?.(elementId, formatting, componentType)
        if (interaction && !interaction.isCurrent()) return
        if (studioArrangeRaisesOnSelect()) // STUDIO-ARRANGE: the select-raise only while NEXT_PUBLIC_STUDIO_ARRANGE is off (the one guard: lib/studio-arrange.ts)
        void sendCommand(interaction?.iframe ?? iframeRef.current, 'bringToFront', { elementId }).catch((error) => {
          console.warn('[PresentationViewer] Failed to bring selected text box to front:', error)
        })
        debugLog(`📦 Text box selected: ${elementId} (${componentType || 'TEXT_BOX'})`)
      }

      // Handle text box deselection
      if (event.data.type === 'textBoxDeselected') {
        if (studioShell) viewerInteractionIntentRef.current += 1
        setSelectedTextBoxId(null)
        onTextBoxDeselected?.()
        debugLog('📦 Text box deselected')
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onTextBoxSelected, onTextBoxDeselected, ensureEditMode, studioShell, beginStudioViewerInteraction, captureStudioFormatSelection])

  // Listen for element selection events from iframe (Image, Chart, Table, Infographic, Diagram)
  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return

      // Handle element selection - auto-enter edit mode and show format panel
      if (event.data.type === 'elementSelected') {
        if (isBuildMutatingRef.current) return
        const elementId = event.data.elementId as string
        const elementType = event.data.elementType as ElementType
        const properties = event.data.properties as ElementProperties

        // Auto-enter edit mode when user clicks on an element
        const interaction = studioShell ? beginStudioViewerInteraction() : null
        if (interaction && !interaction.isCurrent()) return
        const entered = await ensureEditMode(interaction?.iframe ?? undefined, interaction?.isCurrent)
        if (interaction && (!entered || !interaction.isCurrent())) return

        // Notify parent to show the appropriate format panel
        studioArrangeSelectionRef.current = properties // STUDIO-ARRANGE: the handle reads them (slide pixels while Layout's flag is on)
        captureStudioFormatSelection(elementId, 'elementSelected', elementType)
        onElementSelected?.(elementId, elementType, properties)
        if (interaction && !interaction.isCurrent()) return
        if (studioArrangeRaisesOnSelect()) // STUDIO-ARRANGE: the select-raise only while NEXT_PUBLIC_STUDIO_ARRANGE is off (the one guard: lib/studio-arrange.ts)
        void sendCommand(interaction?.iframe ?? iframeRef.current, 'bringToFront', { elementId }).catch((error) => {
          console.warn('[PresentationViewer] Failed to bring selected element to front:', error)
        })
        debugLog(`🎯 Element selected: ${elementType} (${elementId})`)
      }

      // Handle element deselection
      if (event.data.type === 'elementDeselected') {
        if (studioShell) viewerInteractionIntentRef.current += 1
        onElementDeselected?.()
        debugLog('🎯 Element deselected')
      }

      if (event.data.type === 'elementDeleted') {
        if (studioShell) viewerInteractionIntentRef.current += 1
        reportDeckChange('element') // NEXT_PUBLIC_STUDIO_DECK_CHANGED_NOTICE (no-op with the flag off)
        const elementId = event.data.elementId as string
        if (elementId) onElementDeleted?.(elementId)
        debugLog(`🎯 Element deleted: ${elementId}`)
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onElementSelected, onElementDeselected, onElementDeleted, ensureEditMode, studioShell, beginStudioViewerInteraction, captureStudioFormatSelection])

  // Listen for element moved/resized events from iframe
  useEffect(() => {
    if (!onElementMoved) return

    const handleMessage = (event: MessageEvent) => {
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return

      if (event.data.type === 'elementMoved' || event.data.action === 'elementMoved') {
        if (isBuildMutatingRef.current) return
        const elementId = event.data.elementId as string
        const position = event.data.position || event.data
        const gridRow = position.gridRow as string
        const gridColumn = position.gridColumn as string

        if (elementId && gridRow && gridColumn) {
          if (studioShell) viewerInteractionIntentRef.current += 1
          onElementMoved(elementId, gridRow, gridColumn)
        }
      }
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [onElementMoved, studioShell])

  // Listen for edit mode transitions from the active viewer iframe
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!VIEWER_ORIGIN || LAYOUT_URL_CONFIG_ERROR || !isTrustedLayoutViewerMessage(event, iframeRef.current, VIEWER_ORIGIN)) return
      if (event.data?.type !== 'editModeChanged' || typeof event.data.isEditing !== 'boolean') return
      const nextEditing = event.data.isEditing
      if (nextEditing && isBuildMutatingRef.current) {
        if (iframeRef.current) postCommand(iframeRef.current, 'exitEditMode')
        setIsEditMode(false)
        onEditModeChangeRef.current?.(false)
        return
      }
      setIsEditMode(nextEditing)
      onEditModeChangeRef.current?.(nextEditing)
      debugLog(`✏️ Edit mode changed by viewer: ${nextEditing ? 'ON' : 'OFF'}`)
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  return (
    <div data-studio-v4-viewer={studioShell ? "true" : undefined} data-studio-v4-fullscreen={isFullscreen ? "true" : undefined} ref={containerRef} className={`relative flex flex-col h-full ${className} ${isFullscreen ? 'bg-black' : ''}`}>
      {/* Fullscreen toolbar trigger zone - at top, below Chrome's fullscreen bar */}
      {isFullscreen && (
        <div
          className="absolute top-0 left-0 right-0 h-20 z-40"
          onMouseEnter={() => setShowToolbar(true)}
        />
      )}

      {/* Control Toolbar - portaled to header (normal) or floating overlay (fullscreen) */}
      {showControls && (() => {
        const toolbarButtonClass = "flex h-12 min-w-[72px] flex-col items-center justify-center gap-0.5 rounded-md px-3 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40"
        const toolbarLabelClass = "text-[10px] font-medium"
        // Uniform default style — no persistent fill, only hover bg + slight text lift on hover.
        const toolbarBtnBase = "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
        // Active mode (View/Edit) — subtle text accent only, no background block.
        const toolbarBtnActive = "text-purple-700 hover:bg-slate-100 hover:text-purple-800 dark:text-purple-300 dark:hover:bg-slate-800 dark:hover:text-purple-200"
        // Quiet helper (Mode/Show/version) — lighter than the build actions to signal lower weight.
        const toolbarBtnQuiet = "text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
        // Play — the single most important present action, given a solid brand accent so it pops.
        const toolbarBtnPlay = "bg-purple-600 text-white hover:bg-purple-700 dark:bg-purple-600 dark:text-white dark:hover:bg-purple-500"
        const addElementItems = [
          {
            label: 'Table',
            icon: Grid2x2,
            disabled: !viewerIsReady || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; return onOpenGenerationPanel ? onOpenGenerationPanel('TABLE') : handleInsertTable(3, 3) },
          },
          {
            label: 'Metrics',
            icon: TrendingUp,
            disabled: !viewerIsReady || !onOpenGenerationPanel || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; onOpenGenerationPanel?.('METRICS') },
          },
          {
            label: 'Chart',
            icon: BarChart3,
            disabled: !viewerIsReady || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; return onOpenGenerationPanel ? onOpenGenerationPanel('CHART') : handleInsertChart({ type: 'bar' }) },
          },
          {
            label: 'Text Box',
            icon: Type,
            disabled: !viewerIsReady || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; return onOpenGenerationPanel ? onOpenGenerationPanel('TEXT_BOX') : handleInsertTextBox() },
          },
          {
            label: 'Image',
            icon: Image,
            disabled: !viewerIsReady || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; return onOpenGenerationPanel ? onOpenGenerationPanel('IMAGE') : handleInsertImage() },
          },
          {
            label: 'Icon / Label',
            icon: Tag,
            disabled: !viewerIsReady || !onOpenGenerationPanel || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; onOpenGenerationPanel?.('ICON_LABEL') },
          },
          {
            label: 'Shape',
            icon: Pentagon,
            disabled: !viewerIsReady || !onOpenGenerationPanel || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; onOpenGenerationPanel?.('SHAPE') },
          },
          {
            label: 'Infographic',
            icon: LayoutGrid,
            disabled: !viewerIsReady || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; return onOpenGenerationPanel ? onOpenGenerationPanel('INFOGRAPHIC') : handleInsertInfographic() },
          },
          {
            label: 'Diagram',
            icon: GitBranch,
            disabled: !viewerIsReady || buildMutating,
            action: () => { if (isBuildMutatingRef.current) return; return onOpenGenerationPanel ? onOpenGenerationPanel('DIAGRAM') : handleInsertDiagram() },
          },
        ]
        // PASS2 #6 (flag NEXT_PUBLIC_STUDIO_ELEMENT_GALLERY, default off): the Add Element picker as a card gallery in the
        // normal Studio viewer. Same items, handlers and follow-on panel; off: the dropdown below is unchanged.
        const studioElementGallery = studioShell && !isFullscreen && process.env.NEXT_PUBLIC_STUDIO_ELEMENT_GALLERY === 'true'
        const safeRefineEnabled = STUDIO_VERSION_HISTORY_V2_ENABLED && process.env.NEXT_PUBLIC_STUDIO_SAFE_REFINE_ENABLED === 'true'
        const hasValidFinalPresentationUrl = Boolean(
          safeRefineEnabled &&
          !LAYOUT_URL_CONFIG_ERROR &&
          finalPresentationUrl &&
          evaluateLayoutViewerUrl(finalPresentationUrl, LAYOUT_VIEWER_URL_POLICY).status === 'allowed',
        )
        const safeRefineFinishedDeck = safeRefineEnabled && hasValidFinalPresentationUrl && !studioPartialArtifact
        const safeRefineReturnToFinal = safeRefineFinishedDeck && viewerIsReady && activeVersion !== 'final'

        const versionMenuItems = (
          <>
                      <DropdownMenuItem
                        aria-current={studioShell && activeVersion === 'blank' ? 'true' : undefined}
                        onClick={() => onVersionSwitch?.('blank')}
                        className="cursor-pointer"
                      >
                        <div className="flex items-center justify-between w-full">
                          <span>Custom</span>
                          {activeVersion === 'blank' && <Check className="h-4 w-4 text-blue-500" />}
                        </div>
                      </DropdownMenuItem>
                      {strawmanPreviewUrl && (
                        <DropdownMenuItem
                          aria-current={studioShell && activeVersion === 'strawman' ? 'true' : undefined}
                          onClick={() => onVersionSwitch?.('strawman')}
                          className="cursor-pointer"
                        >
                          <div className="flex items-center justify-between w-full">
                            <span>Strawman</span>
                            {activeVersion === 'strawman' && <Check className="h-4 w-4 text-blue-500" />}
                          </div>
                        </DropdownMenuItem>
                      )}
                      {finalPresentationUrl && (
                        <DropdownMenuItem
                          aria-current={studioShell && activeVersion === 'final' ? 'true' : undefined}
                          onClick={() => onVersionSwitch?.('final')}
                          className="cursor-pointer"
                        >
                          <div className="flex items-center justify-between w-full">
                            <span>Final</span>
                            {activeVersion === 'final' && <Check className="h-4 w-4 text-blue-500" />}
                          </div>
                        </DropdownMenuItem>
                      )}
          </>
        )

        const safeSlideMenuToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_SAFE_SLIDE_MENU_ENABLED === 'true'
        const stageActionsToolbarEnabled = process.env.NEXT_PUBLIC_STUDIO_STAGE_ACTIONS_ENABLED === 'true'
        // PASS2 #5: with the flag on (normal Studio viewer) Present closes the authoring strip instead of sitting in the slide footer.
        const presentInStrip = studioToolbarCleanup && !isFullscreen
        const presentBlocked = buildMutating && !isFullscreen
        const buildGuardWrap = (control: React.ReactNode, label: string, blocked: boolean = buildMutating) =>
          !blocked
            ? control
            : STUDIO_DISABLED_REASONS_ENABLED
              ? <StudioDisabledReason reason={BUILD_MUTATING_REASON} label={label} tabPaused={false} portalContainer={toolbarDropdownPortalContainer}>{control}</StudioDisabledReason>
              : <span title={BUILD_MUTATING_REASON} data-studio-build-mutating="true" className="inline-flex [&_button]:pointer-events-none">{control}</span>
        const presentControl = buildGuardWrap(
              <button
                onClick={() => { if (!isFullscreenRef.current && isBuildMutatingRef.current) return; void handleFullscreen() }}
                disabled={!viewerIsReady || presentBlocked}
                className={cn(toolbarButtonClass, toolbarBtnBase)}
                title={presentBlocked ? BUILD_MUTATING_REASON : isFullscreen ? "Exit fullscreen (ESC)" : "Present fullscreen"}
                {...(presentInStrip ? { 'data-studio-toolbar-present': 'true' } : {})}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-5 w-5" />
                ) : (
                  <Play className="h-5 w-5" />
                )}
                <span className={toolbarLabelClass}>{studioShell ? (isFullscreen ? 'Exit' : 'Present') : 'Play'}</span>
              </button>,
              studioShell ? 'Present' : 'Play',
              presentBlocked,
        )

        // NEXT_PUBLIC_STUDIO_ONE_LIVE_TAB: this tab is paused (the session is live in another tab). Undefined/false otherwise, so every
        // `|| tabPaused` below and every hint is inert and the markup is what it was.
        const tabPaused = Boolean(studioTabPausedHint)
        // A disabled button swallows the pointer, so the hint sits on a box around it that receives the hover instead.
        // PASS2B batch 1 (NEXT_PUBLIC_STUDIO_DISABLED_REASONS, default off): with the flag on, the box that carries the hint also says why a control is
        // disabled for any reason (loading, Template Mode, a change in flight, or this paused tab): the same box (so `tabPausedWrap(` keeps its two
        // calls below), now a keyboard tab stop with a tooltip on hover and focus and aria (components/studio-disabled-reason.tsx). The optional
        // kind/label are given by the two picker call sites; reasonWrap does the same for the three buttons that never had a box. Off: the
        // kind/label are ignored and this is exactly the wrapper above.
        const toolbarReason = (kind: StudioToolbarControl) => buildMutating
          ? BUILD_MUTATING_REASON
          : studioToolbarDisabledReason(kind, { tabPausedHint: studioTabPausedHint, viewerIsReady, templateModeOn, slideMutationPending: isSlideMutationPending })
        const reasonWrap = (control: React.ReactNode, kind: StudioToolbarControl, label: string) => STUDIO_DISABLED_REASONS_ENABLED
          ? <StudioDisabledReason reason={toolbarReason(kind)} label={label} tabPaused={tabPaused} portalContainer={toolbarDropdownPortalContainer}>{control}</StudioDisabledReason>
          : buildMutating
            ? <span title={BUILD_MUTATING_REASON} data-studio-build-mutating="true" className="inline-flex [&_button]:pointer-events-none">{control}</span>
            : control
        const tabPausedWrap = (control: React.ReactNode, kind?: StudioToolbarControl, label?: string) => STUDIO_DISABLED_REASONS_ENABLED && kind && label
          ? reasonWrap(control, kind, label)
          : buildMutating
            ? <span title={BUILD_MUTATING_REASON} data-studio-build-mutating="true" className="inline-flex [&_button]:pointer-events-none">{control}</span>
            : tabPaused
              ? <span title={studioTabPausedHint} data-studio-tab-paused="true" className="inline-flex [&_button]:pointer-events-none">{control}</span>
              : control
        const authoringControls = (
          <div
              className={cn(
                "flex items-center gap-1 min-w-0",
                !isFullscreen && "transition-[margin] duration-300 ease-out"
              )}
              style={!isFullscreen && !studioShell ? { marginLeft: toolbarOffset } : undefined}
            >
              {/* Add Slide */}
              {tabPausedWrap(<SlideLayoutPicker
                onAddSlide={handleAddSlide}
                onGenerateSlide={onGenerateSlide}
                addSlideV2={ADD_SLIDE_V2_ENABLED && addSlideV2Settings ? { settings: addSlideV2Settings, currentSlide, slideCount: totalSlides, theme: buildThemeSelection, slides: addSlideV2Settings.regenerate ? slideThumbnails.map(slide => ({ slideId: slide.slideId ?? null, title: slide.title ?? '' })) : undefined } : undefined}
                disabled={!viewerIsReady || templateModeOn || isSlideMutationPending || tabPaused || buildMutating}
                className="min-w-[80px] justify-center"
              />, 'add-slide', 'Add Slide')}

              {/* Add Element — same Plus icon as Add Slide; label disambiguates */}
              {reasonWrap(<DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    disabled={!viewerIsReady || templateModeOn || isSlideMutationPending || tabPaused || buildMutating}
                    className={cn(toolbarButtonClass, toolbarBtnBase, "min-w-[96px]")}
                    title={buildMutating ? BUILD_MUTATING_REASON : tabPaused ? studioTabPausedHint : "Add an element"}
                  >
                    <Plus className="h-5 w-5" />
                    <span className={cn(toolbarLabelClass, "whitespace-nowrap")}>Add Element</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuPortal container={toolbarDropdownPortalContainer}>
                  {studioElementGallery ? (
                    <StudioElementGalleryMenu items={addElementItems} disabledReason={STUDIO_DISABLED_REASONS_ENABLED ? studioElementCardsDisabledReason(toolbarReason('add-element')) : undefined} />
                  ) : (
                    <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? "add-element" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? "true" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? "true" : undefined} align="start" sideOffset={8} className="w-52 p-1">
                      {addElementItems.map(({ label, icon: Icon, disabled, action }) => (
                        <DropdownMenuItem
                          key={label}
                          disabled={disabled}
                          onClick={() => { void action() }}
                          className="cursor-pointer gap-2"
                        >
                          <Icon className="h-4 w-4 text-gray-600" />
                          <span>{label}</span>
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuContent>
                  )}
                </DropdownMenuPortal>
              </DropdownMenu>, 'add-element', 'Add Element')}

              {studioShell && onStudioFormatRequested && (() => {
                const formatNoSelectionHint = safeSlideMenuToolbarEnabled && !buildMutating && viewerIsReady && !templateModeOn && !isSlideMutationPending && !studioFormatBusy && !studioFormatSelection?.isCurrent()
                const formatButton = (
                  <button type="button"
                    disabled={!viewerIsReady || templateModeOn || isSlideMutationPending || studioFormatBusy || buildMutating || !studioFormatSelection?.isCurrent()}
                    className={cn(toolbarButtonClass, toolbarBtnBase)}
                    title={buildMutating ? BUILD_MUTATING_REASON : formatNoSelectionHint ? "Select an element on the slide to format it." : "Format the selected element"}
                    onClick={() => { if (isBuildMutatingRef.current) return; if (studioFormatSelection?.isCurrent()) onStudioFormatRequested(studioFormatSelection) }}>
                    {safeSlideMenuToolbarEnabled ? <Paintbrush className="h-5 w-5" /> : <Palette className="h-5 w-5" />}<span className={toolbarLabelClass}>Format</span>
                  </button>
                )
                const wrapped = formatNoSelectionHint
                  ? <span title="Select an element on the slide to format it." data-studio-format-selection-hint="true" className="inline-flex [&_button]:pointer-events-none">{formatButton}</span>
                  : formatButton
                return buildGuardWrap(wrapped, 'Format')
              })()}

              {/* Template — "Save as Template" (Template Builder). Enabled once a
                  deck exists and we know the WS session to snapshot. */}
              {/* PASS2-PK-FOUR item 4 (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE, default off): Template ▾ moves next to Theme, below. */}
              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? null : templateBuilderEnabled ? (
                reasonWrap(<DropdownMenu
                  open={toolbarTemplateMenuOpen && !buildMutating}
                  onOpenChange={(open) => {
                    if (open && isBuildMutatingRef.current) return
                    setToolbarTemplateMenuOpen(open)
                    if (!open) setToolbarTemplatePickerOpen(false)
                  }}
                >
                  <DropdownMenuTrigger asChild>
                    <button
                      disabled={!viewerIsReady || tabPaused || buildMutating}
                      className={cn(toolbarButtonClass, toolbarBtnBase)}
                      title={buildMutating ? BUILD_MUTATING_REASON : tabPaused ? studioTabPausedHint : "Template options"}
                      aria-label={studioShell ? "Template" : undefined}
                    >
                      <LayoutTemplate className="h-5 w-5" />
                      <span className={toolbarLabelClass}>Template</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuPortal container={toolbarDropdownPortalContainer}>
                    <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? "template" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? "true" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? "true" : undefined} align="center" sideOffset={8} className="w-56 p-1">
                      {studioShell && studioWorkflowRequest?.action === 'templates' && studioWorkflowRequest.itemId && templateSelectionLocked && <p className="px-2 py-2 text-xs leading-relaxed text-muted-foreground" role="status">The library selection has not been applied. Template selection is locked for this deck.</p>}
                      <DropdownMenuItem
                        disabled={!canSaveTemplate}
                        title={buildMutating ? BUILD_MUTATING_REASON
                          : studioPartialArtifact ? 'Available when this deck is complete'
                          : !canSaveTemplate && templateSaveGate.disabledReason ? templateSaveGate.disabledReason.replace(/_/g, ' ') : undefined}
                        className="cursor-pointer gap-2"
                        onClick={() => { if (isBuildMutatingRef.current) return; setShowTemplateSave(true) }}
                      >
                        <Save className="h-4 w-4 text-gray-600" />
                        <span>Save Template</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={(!templateModeAvailable && !templateModeOn) || (buildMutating && !templateModeOn)}
                        className="cursor-pointer gap-2"
                        onClick={() => {
                          if (!templateModeOn && isBuildMutatingRef.current) return
                          if (studioShell) viewerInteractionIntentRef.current += 1
                          onTemplateModeChange?.(!templateModeOn)
                          setToolbarTemplateMenuOpen(false)
                        }}
                      >
                        <Sparkles className="h-4 w-4 text-gray-400" />
                        <span className="flex-1">
                          {templateModeOn ? 'Exit Template Mode' : 'Template Mode'}
                        </span>
                        {!templateModeAvailable && !templateModeOn && (
                          <span className="text-xs text-muted-foreground">Select template</span>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuSub
                        open={toolbarTemplatePickerOpen && !buildMutating}
                        onOpenChange={(open) => { if (open && isBuildMutatingRef.current) return; setToolbarTemplatePickerOpen(open) }}
                      >
                        <DropdownMenuSubTrigger
                          disabled={templateSelectionLocked || buildMutating}
                          className={cn(
                            "gap-2",
                            (templateSelectionLocked || buildMutating) ? "cursor-not-allowed opacity-60" : "cursor-pointer",
                          )}
                        >
                          <LayoutTemplate className="h-4 w-4 text-gray-600" />
                          <span>{templateSelectionLocked ? 'Template locked' : 'Available Templates'}</span>
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent data-studio-authoring-menu={studioShell && !isFullscreen ? "template-library" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? "true" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? "true" : undefined} alignOffset={-4} className="w-64">
                          <TemplatePickerContent
                            preferredTemplateId={studioWorkflowRequest?.action === 'templates' ? studioWorkflowRequest.itemId : undefined}
                            label="Available templates"
                            isOpen={toolbarTemplatePickerOpen && !buildMutating}
                            mode="review"
                            onSelect={(template) => {
                              if (isBuildMutatingRef.current) return
                              onSelectTemplate?.(template)
                              setToolbarTemplatePickerOpen(false)
                              setToolbarTemplateMenuOpen(false)
                            }}
                          />
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                      {templateIngestEnabled && (
                        <>
                          <DropdownMenuSeparator />
                          {/* Template Ingest (C-7): convert an uploaded deck into a template */}
                          <DropdownMenuItem
                            disabled={buildMutating}
                            className="cursor-pointer gap-2"
                            onClick={() => {
                              if (isBuildMutatingRef.current) return
                              setShowTemplateIngest(true)
                              setToolbarTemplateMenuOpen(false)
                            }}
                          >
                            <Upload className="h-4 w-4 text-gray-600" />
                            <span>Upload presentation…</span>
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenuPortal>
                </DropdownMenu>, 'template', 'Template')
              ) : studioToolbarCleanup ? null : (
                <button
                  disabled
                  className={cn(toolbarButtonClass, "text-slate-400 dark:text-slate-500 cursor-not-allowed")}
                  title="Templates — coming soon"
                  {...(process.env.NEXT_PUBLIC_STUDIO_LAUNCH_WORDING === 'true' ? { title: "Templates are not available" } : undefined)}
                >
                  <LayoutTemplate className="h-5 w-5" />
                  <span className={toolbarLabelClass}>Template</span>
                </button>
              )}

              {/* Theme — 4th primary build action; sits with its build siblings */}
              {reasonWrap(<button
                onClick={() => { if (isBuildMutatingRef.current) return; setShowThemePanel(true) }}
                disabled={!viewerIsReady || templateModeOn || tabPaused || buildMutating}
                className={cn(toolbarButtonClass, toolbarBtnBase)}
                title={buildMutating ? BUILD_MUTATING_REASON : tabPaused ? studioTabPausedHint : safeSlideMenuToolbarEnabled ? "Deck theme" : "Presentation theme"}
                aria-label={studioShell ? (safeSlideMenuToolbarEnabled ? "Deck theme" : "Theme") : undefined}
                data-studio-v4-secondary={studioShell ? "true" : undefined}
              >
                <Palette className="h-5 w-5" />
                <span className={toolbarLabelClass}>{safeSlideMenuToolbarEnabled ? "Deck theme" : "Theme"}</span>
              </button>, 'theme', safeSlideMenuToolbarEnabled ? 'Deck theme' : 'Theme')}

              {/* Divider — separates the four primary build actions from the quiet view helpers */}
              {/* PASS2-PK-FOUR item 4 (NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE, default off): Template ▾ right after Theme (frame 3b): your
                  templates, a preview, New topic / Reuse as-is and "Upload a template (.pptx)"; the old menu's Save Template and Template
                  Mode stay in its footer. It shares the divider's slot, so with the flag off every element keeps its place (and its ids). */}
              {studioShell && process.env.NEXT_PUBLIC_STUDIO_TEMPLATE_WORKSPACE === 'true' ? <>
                {tabPausedWrap(<StudioTemplatePicker
                  disabled={!viewerIsReady || tabPaused || buildMutating}
                  triggerClassName={cn(toolbarButtonClass, toolbarBtnBase)}
                  labelClassName={toolbarLabelClass}
                  portalContainer={toolbarDropdownPortalContainer}
                  onUploadTemplate={templateIngestEnabled ? () => { if (isBuildMutatingRef.current) return; setShowTemplateIngest(true) } : undefined}
                  onSaveTemplate={templateBuilderEnabled ? (canSaveTemplate ? () => { if (isBuildMutatingRef.current) return; setShowTemplateSave(true) } : null) : undefined}
                  templateMode={templateBuilderEnabled ? { on: templateModeOn, available: templateModeAvailable, toggle: () => { if (!templateModeOn && isBuildMutatingRef.current) return; viewerInteractionIntentRef.current += 1; onTemplateModeChange?.(!templateModeOn) } } : null}
                  onComposerTemplateAction={onComposerTemplateAction ? (request) => { if (isBuildMutatingRef.current) return; onComposerTemplateAction(request) } : undefined}
                  onOpenComposerLibrary={onOpenComposerLibrary ? () => { if (isBuildMutatingRef.current) return; onOpenComposerLibrary() } : undefined}
                />, 'template', 'Template')}
                <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
              </> : <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />}

              {/* Mode — quiet helper: editing mode (View/Edit) + UI theme (Light/Dark) */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    disabled={!viewerIsReady}
                    className={cn(toolbarButtonClass, toolbarBtnQuiet)}
                    title={safeSlideMenuToolbarEnabled ? "Editing mode" : "Editing mode + theme"}
                    aria-label={studioShell ? "Mode" : undefined}
                    data-studio-v4-secondary={studioShell ? "true" : undefined}
                  >
                    <Settings2 className="h-5 w-5" />
                    <span className={toolbarLabelClass}>Mode</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuPortal container={toolbarDropdownPortalContainer}>
                  <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? "mode" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? "true" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? "true" : undefined} align="center" sideOffset={8} className="w-44">
                    <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      Editing mode
                    </DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={isEditMode ? 'edit' : 'view'}
                      onValueChange={(v) => {
                        const wantsEdit = v === 'edit'
                        if (wantsEdit && isBuildMutatingRef.current) return
                        if (studioShell) void handleToggleEditModeButton(wantsEdit)
                        else if (wantsEdit !== isEditMode) void handleToggleEditModeButton()
                      }}
                    >
                      <DropdownMenuRadioItem value="view" className="cursor-pointer whitespace-nowrap">
                        <Eye className="h-4 w-4 mr-2" /> View
                      </DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="edit" disabled={buildMutating} title={buildMutating ? BUILD_MUTATING_REASON : undefined} className="cursor-pointer whitespace-nowrap">
                        <Pencil className="h-4 w-4 mr-2" /> Edit
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                    {!safeSlideMenuToolbarEnabled && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-[10px] uppercase tracking-wider text-muted-foreground">
                          Theme
                        </DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          value={resolvedTheme === 'dark' ? 'dark' : 'light'}
                          onValueChange={(v) => setTheme(v)}
                        >
                          <DropdownMenuRadioItem value="light" className="cursor-pointer whitespace-nowrap">
                            <Sun className="h-4 w-4 mr-2" /> Light
                          </DropdownMenuRadioItem>
                          <DropdownMenuRadioItem value="dark" className="cursor-pointer whitespace-nowrap">
                            <Moon className="h-4 w-4 mr-2" /> Dark
                          </DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenu>

              {/* Show menu — display toggles + Master settings */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    disabled={!viewerIsReady}
                    className={cn(toolbarButtonClass, toolbarBtnQuiet)}
                    title="Display options"
                    aria-label={studioShell ? "Show" : undefined}
                    data-studio-v4-secondary={studioShell ? "true" : undefined}
                  >
                    <SlidersHorizontal className="h-5 w-5" />
                    <span className={toolbarLabelClass}>Show</span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuPortal container={toolbarDropdownPortalContainer}>
                  <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? "show" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? "true" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? "true" : undefined} align="center" sideOffset={8} className="w-44">
                    <DropdownMenuCheckboxItem
                      checked={isGridActive}
                      disabled={buildMutating}
                      title={buildMutating ? BUILD_MUTATING_REASON : undefined}
                      onCheckedChange={() => { if (isBuildMutatingRef.current) return; handleToggleGrid() }}
                      className="cursor-pointer whitespace-nowrap"
                    >
                      <Grid2x2 className="h-4 w-4 mr-2" /> Grids
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuCheckboxItem
                      checked={isBordersActive}
                      disabled={buildMutating}
                      title={buildMutating ? BUILD_MUTATING_REASON : undefined}
                      onCheckedChange={() => { if (isBuildMutatingRef.current) return; void handleToggleBorders() }}
                      className="cursor-pointer whitespace-nowrap"
                    >
                      <Square className="h-4 w-4 mr-2" /> Borders
                    </DropdownMenuCheckboxItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      disabled={buildMutating}
                      title={buildMutating ? BUILD_MUTATING_REASON : undefined}
                      onSelect={() => { if (isBuildMutatingRef.current) return; setShowPresentationSettings(true) }}
                      className="cursor-pointer whitespace-nowrap"
                    >
                      <Settings className="h-4 w-4 mr-2" /> Master…
                    </DropdownMenuItem>
                    {safeRefineEnabled && VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && approvedIframeNavigationUrl && viewerIsReady && (
                      <DropdownMenuItem
                        data-studio-show-version-history="true"
                        onSelect={() => { if (!versionHistoryBridge.open()) setVersionHistoryV2Open(true) }}
                        className="cursor-pointer whitespace-nowrap"
                      >
                        <History className="h-4 w-4 mr-2" /> Version history
                      </DropdownMenuItem>
                    )}
                    {safeRefineReturnToFinal && (
                      <DropdownMenuItem
                        data-studio-show-final-version="true"
                        onSelect={() => onVersionSwitch?.('final')}
                        className="cursor-pointer whitespace-nowrap"
                      >
                        <Layers className="h-4 w-4 mr-2" /> Final
                      </DropdownMenuItem>
                    )}
                    {studioShell && viewerIsReady && (strawmanPreviewUrl || finalPresentationUrl) && !safeRefineFinishedDeck && (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel>Version</DropdownMenuLabel>
                        {versionMenuItems}
                      </>
                    )}
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenu>

              {replacePicture.visible && <ReplacePictureControl reason={buildMutating ? BUILD_MUTATING_REASON : replacePicture.reason} slideNumber={replacePicture.slideNumber} slideTitle={replacePicture.slideTitle} pictureTarget={replacePicture.target} slideId={replacePicture.slideId} onReplace={replacePicture.replace} onReloadDeck={replacePicture.reloadDeck} buttonClassName={cn(toolbarButtonClass, toolbarBtnBase)} labelClassName={cn(toolbarLabelClass, 'whitespace-nowrap')} tooltipContainer={toolbarDropdownPortalContainer} />}{/* REPLACE-PICTURE: Replace picture, at the end of the authoring strip, after Show and before Present (the flag, the shell, a built deck, not presenting): no earlier sibling's place among the strip's children moves, so the ids React generates for them are the base's */}
              {presentInStrip && (
                <>
                  <div className="mx-1 h-6 w-px bg-slate-200 dark:bg-slate-700" aria-hidden="true" />
                  {presentControl}
                </>
              )}
            </div>
        )
        const deliveryControls = (
          <div className="flex flex-shrink-0 items-center gap-1">
              {/* Save — transient status only; autosave is automatic, so nothing shows at rest */}
              <StudioToolbarSaveFeedback
                saveStatus={saveStatus}
                isSaving={isSaving}
                viewerIsReady={viewerIsReady}
                onSave={handleSaveChanges}
                toolbarButtonClass={toolbarButtonClass}
                toolbarLabelClass={toolbarLabelClass}
              />

              {/* Version switcher — only surfaces once a tagged strawman/final version exists */}
              {!studioShell && viewerIsReady && (strawmanPreviewUrl || finalPresentationUrl) && !safeRefineFinishedDeck && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      className={cn(toolbarButtonClass, toolbarBtnQuiet)}
                      title="Switch version"
                    >
                      <Layers className="h-5 w-5" />
                      <span className={toolbarLabelClass}>
                        {activeVersion === 'final' ? 'Final' : activeVersion === 'strawman' ? 'Strawman' : 'Custom'}
                      </span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuPortal container={toolbarDropdownPortalContainer}>
                    <DropdownMenuContent data-studio-authoring-menu={studioShell && !isFullscreen ? "version" : undefined} data-studio-v4-shell={studioShell && isFullscreen ? "true" : undefined} data-studio-presentation-popup={studioShell && isFullscreen ? "true" : undefined} align="end" className="w-40">
                      {versionMenuItems}
                    </DropdownMenuContent>
                  </DropdownMenuPortal>
                </DropdownMenu>
              )}

              {/* Play */}
              {(!studioShell || isFullscreen) && presentControl}

              {/* Download Controls */}
              {stageActionsToolbarEnabled || viewerIsReady ? downloadControls : null}
            </div>
        )
        const toolbarContent = (
          <div className={cn(
            "flex items-center justify-between w-full min-w-0 gap-3",
            isFullscreen ? "px-4 py-2" : "px-3 h-full",
            presentViewOnlyActive && "justify-end",
            isGenerating && "pointer-events-none opacity-50"
          )}>
            {/* A4: the view-only frame refuses edits, so its Present toolbar carries no authoring controls. */}
            {presentViewOnlyActive ? null : authoringControls}
            {deliveryControls}
          </div>
        )

        return (
          <>
            {/* Fullscreen: inline floating overlay with auto-hide */}
            {isFullscreen && (
              <div data-studio-v4-shell={studioShell ? "true" : undefined} data-studio-presentation-toolbar={studioShell ? "true" : undefined} className={`absolute top-12 left-1/2 -translate-x-1/2 z-50 rounded-lg shadow-2xl border border-gray-200 bg-gray-50 transition-all duration-300 ${
                !showToolbar ? 'opacity-0 -translate-y-full pointer-events-none' : 'opacity-100 translate-y-0'
              }`}>
                {toolbarContent}
              </div>
            )}

            {studioShell && !isFullscreen && studioAuthoringPortalTarget && createPortal(
              <div data-studio-v4-authoring="true" className={cn(isGenerating && "pointer-events-none opacity-50")}>
                <div ref={authoringStripRef} data-studio-v4-authoring-controls="true" role="group" aria-label="Slide authoring controls">{authoringControls}</div>
              </div>,
              studioAuthoringPortalTarget
            )}
            {studioShell && !isFullscreen && studioPresentPortalTarget && createPortal(
              (() => {
                const counter = stageActionsToolbarEnabled
                  ? resolveStageSlideCounter({
                      currentSlide,
                      stageFillingPlanTotal,
                      visualTotalSlides,
                      totalSlides,
                      slideCount,
                      studioPartialArtifact: Boolean(studioPartialArtifact),
                    })
                  : null
                return (
                  <div data-studio-slide-controls="true" role="group" aria-label="Presentation controls" className={cn(isGenerating && "pointer-events-none opacity-50")} {...(presentInStrip ? { 'data-studio-position-only': 'true' } : {})} {...(stageActionsToolbarEnabled ? { 'data-studio-stage-actions': 'true' } : {})}>
                  <span>Slide {counter ? counter.position : currentSlide} / {counter ? counter.total : (STUDIO_SLIDE_COUNT_SYNC_ENABLED
                    ? syncedFooterTotal({ visualTotalSlides, totalSlides, slideCount, partialArtifact: Boolean(studioPartialArtifact) })
                    : visualTotalSlides || totalSlides || slideCount || (studioPartialArtifact ? '—' : 1))}</span>
                    {!presentInStrip && presentControl}
                  </div>
                )
              })(),
              studioPresentPortalTarget
            )}
            {/* Normal: portal to header slot */}
            {!isFullscreen && toolbarPortalTarget && createPortal(
              studioShell ? <div data-studio-v4-delivery="true" className={cn(isGenerating && "pointer-events-none opacity-50")}>{deliveryControls}</div> : toolbarContent,
              toolbarPortalTarget
            )}

            {/* Fallback: inline if no portal target */}
            {!isFullscreen && !toolbarPortalTarget && (
              <div className="flex items-center justify-between px-6 py-2 bg-gray-50 border-b">
                {studioShell ? <div data-studio-v4-delivery="true" className={cn(isGenerating && "pointer-events-none opacity-50")}>{deliveryControls}</div> : toolbarContent}
              </div>
            )}
          </>
        )
      })()}

      {/* Main Content Area - Flex container for slide and thumbnails */}
      <div className={`flex-1 flex min-h-0 min-w-0 ${isFullscreen ? 'bg-black' : ''}${railFocusHidden ? ' relative' : ''}`}>
        {/* Left: Presentation Area */}
        <div className={`flex-1 flex flex-col min-w-0 min-h-0 ${isFullscreen ? 'bg-black' : 'overflow-hidden bg-gray-100 dark:bg-slate-800'}`}>
          {studioShell && !isFullscreen && showControls && (
            <div ref={setStudioAuthoringPortalTarget} data-studio-authoring-slot="true" />
          )}
          {/* Build Narration v2: ribbon slot — above the slide, height absorbed
              by the slide container's ResizeObserver fit-contain. */}
          {!isFullscreen && stageChrome?.ribbon ? (
            <div className="flex-shrink-0">{stageChrome.ribbon}</div>
          ) : null}
          {/* Presentation Iframe */}
          <div
            ref={slideContainerRef}
            data-studio-slide-space={studioShell ? "true" : undefined}
            tabIndex={studioShell && !isFullscreen && approvedPresentationUrl ? 0 : undefined}
            role={studioShell && !isFullscreen && approvedPresentationUrl ? "region" : undefined}
            aria-label={studioShell && !isFullscreen && approvedPresentationUrl ? "Slide canvas" : undefined}
            data-studio-template-active={studioShell ? String(templateModeOn) : undefined}
            className={cn(
              "flex-1 min-h-0 relative flex items-center justify-center overflow-hidden",
              isFullscreen ? 'bg-black' : 'bg-gray-100 dark:bg-slate-800 p-4',
              templateModeOn && "bg-slate-950/10 dark:bg-slate-950"
            )}
          >
            {templateModeOn && (
              <div className="pointer-events-none absolute left-1/2 top-4 z-30 flex -translate-x-1/2 flex-col items-center gap-1">
                <div className="rounded-full border border-violet-300 bg-white/95 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet-700 shadow-lg dark:border-violet-700 dark:bg-slate-950/95 dark:text-violet-200">
                  Template Mode
                </div>
                <button
                  type="button"
                  className="pointer-events-auto inline-flex h-7 w-7 items-center justify-center rounded-full border border-violet-200 bg-white/95 text-violet-700 shadow-lg transition hover:border-violet-300 hover:bg-violet-50 dark:border-violet-800 dark:bg-slate-950/95 dark:text-violet-200 dark:hover:bg-violet-950"
                  onClick={(event) => {
                    event.stopPropagation()
                    if (studioShell) viewerInteractionIntentRef.current += 1
                    void onTemplateModeChange?.(false)
                  }}
                  aria-label="Exit Template Mode"
                  title="Exit Template Mode"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {approvedPresentationUrl ? (
              <div
                className={cn(
                  isFullscreen || studioShell ? '' : 'max-w-7xl',
                  "relative",
                  templateModeOn
                    ? "overflow-visible rounded-md bg-violet-950/5 shadow-[0_0_0_9999px_rgba(15,23,42,0.08)]"
                    : "overflow-hidden"
                )}
                onClick={() => {
                  if (templateModeOn) onTemplateElementSelect?.(null)
                }}
                style={isFullscreen && fullscreenSlideSize ? {
                  // Use JavaScript-calculated dimensions for accuracy
                  width: fullscreenSlideSize.width,
                  height: fullscreenSlideSize.height
                } : normalSlideSize ? {
                  width: normalSlideSize.width,
                  height: normalSlideSize.height,
                } : {
                  aspectRatio: '16/9',
                  maxWidth: '100%',
                  maxHeight: '100%',
                  width: 'auto',
                  height: 'auto',
                }}
              >
                {templateModeOn && (
                  <div className="pointer-events-none absolute -inset-1 z-0 rounded-md border-2 border-dashed border-violet-400" />
                )}
                <div className="relative z-10 h-full w-full overflow-hidden rounded-sm">
                  <iframe
                  key={approvedIframeNavigationUrl}
                  ref={iframeRef}
                  src={approvedIframeNavigationUrl || undefined}
                  {...((/* LAYOUT-TICKET */ ticketedIframeSrc !== approvedIframeNavigationUrl ? { src: ticketedIframeSrc || undefined } : {}) as object)}
                  onLoad={handleIframeLoad}
                  onError={viewerReadyCheckEnabled ? handleIframeError : undefined}
                  className={cn(
                    "w-full h-full border-0 transition duration-200",
                    isFullscreen ? 'shadow-2xl' : 'rounded-sm shadow-2xl',
                    templateModeOn && "saturate-50 contrast-90"
                  )}
                  title="Presentation Viewer"
                  allow="fullscreen"
                />
                {buildMutating && !isFullscreen && (
                  <div
                    data-studio-build-write-guard="true"
                    title={BUILD_MUTATING_REASON}
                    aria-label={BUILD_MUTATING_REASON}
                    className="absolute inset-0 z-10 cursor-not-allowed bg-transparent"
                    onClick={(event) => { event.preventDefault(); event.stopPropagation() }}
                    onDoubleClick={(event) => { event.preventDefault(); event.stopPropagation() }}
                    onPointerDown={(event) => { event.preventDefault(); event.stopPropagation() }}
                  />
                )}
                {/* Keyed like the editing iframe: when the viewer URL changes mid-Present (a Director deck
                    mutation, a slide-compose refresh) the overlay reloads on it, on the slide the audience is on. */}
                {presentViewOnlyActive && approvedIframeNavigationUrl && (
                  <PresentViewOnlyFrame
                    key={approvedIframeNavigationUrl}
                    baseUrl={approvedIframeNavigationUrl}
                    startIndex={presentFrameStartIndex(presentSlideIndexRef.current, currentSlide - 1, presentSlideTotal)}
                    sendCommand={sendCommand}
                    frameRef={presentFrameRef}
                    onSlideIndex={(index) => { presentSlideIndexRef.current = index }}
                    onFailed={() => {
                      console.warn('[Present] View-only frame did not initialise; presenting the editing frame instead.')
                      setPresentFrameFailed(true)
                    }}
                  />
                )}
                {studioShell && !viewerReadyFailed && (!viewerHasLoaded || (viewerReadyCheckEnabled && !viewerReadyVerified)) && <div className="absolute inset-0 z-20 pointer-events-none" data-studio-viewer-loading="true">
                  <StudioWaitingState scope="canvas" message="Loading your slides…" />
                </div>}
                {viewerReadyFailed && (
                  <div
                    role="alert"
                    data-studio-viewer-ready-error="true"
                    className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-background/95 p-6 text-center"
                  >
                    <p className="text-sm font-medium text-foreground">{VIEWER_READY_ERROR_MESSAGE}</p>
                    <button
                      type="button"
                      data-studio-viewer-ready-retry="true"
                      disabled={viewerFrameDirtyForRemount}
                      onClick={handleViewerReadyRetry}
                      className="rounded-md border border-border bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Retry
                    </button>
                  </div>
                )}
                {studioShell && STUDIO_SLIDE_DELETE_CANVAS_REFRESH_ENABLED && <StudioSlideDeleteRefreshVeil />}{/* PASS2D B4 */}
                {templateModeOn && templateBuilderEnabled && (
                  <TemplateModeOverlay
                    snapshot={templateSnapshot}
                    currentSlideIndex={templateCurrentSlideIndex ?? currentSlide - 1}
                    loading={templateSnapshotLoading}
                    selectedElementId={selectedTemplateElementId}
                    blueprintEditorV2Enabled={blueprintEditorV2Enabled}
                    onSelectElement={onTemplateElementSelect}
                    onBlueprintChange={onTemplateBlueprintChange}
                  />
                )}
                </div>
                {/* Build Narration v2: frame slot — perimeter glow / QA pill /
                    click-shield at exact slide geometry (components own their
                    own positioning and pointer-events). */}
                {!isFullscreen && stageChrome?.frame}
                {/* Build Narration v2: placeholder slot — covers the iframe
                    (blank-landing card). Rendered after frame so it stacks
                    above it. */}
                {!isFullscreen && stageChrome?.placeholder}
              </div>
            ) : LAYOUT_URL_CONFIG_ERROR ? (
              <div role="alert" className="flex max-w-xl flex-col items-center justify-center rounded-lg border border-amber-300 bg-amber-50 p-8 text-center text-amber-950 shadow-sm dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                <p className="text-base font-semibold">Slides are unavailable in this environment</p>
                <p className="mt-2 text-sm opacity-80">{LAYOUT_URL_CONFIG_ERROR.message}</p>
              </div>
            ) : viewerUrlDecision.status === 'blocked' ? (
              <div
                role="alert"
                className="flex max-w-xl flex-col items-center justify-center rounded-lg border border-amber-300 bg-amber-50 p-8 text-center text-amber-950 shadow-sm dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
              >
                <p className="text-base font-semibold">Presentation blocked in this environment</p>
                <p className="mt-2 text-sm opacity-80">
                  This presentation points to a Layout Service origin that is not approved for this deployment.
                </p>
                {viewerUrlDecision.origin && (
                  <code className="mt-3 max-w-full break-all rounded bg-black/5 px-2 py-1 text-xs dark:bg-white/10">
                    {viewerUrlDecision.origin}
                  </code>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-center text-gray-400">
                <p>No presentation to display</p>
              </div>
            )}

            {/* Generation Overlay - covers slide area during generation */}
            {isGenerating && (
              <div data-studio-generation-cover={studioShell && !isFullscreen ? "true" : undefined} className="absolute inset-0 z-20 bg-gray-100 dark:bg-slate-800 flex items-center justify-center">
                <SlideBuildingLoader className="w-full h-full" mode={generatingMode} />
              </div>
            )}

            {/* Edit Mode Instructions - positioned absolutely to not shift slide */}
            {isEditMode && !isFullscreen && !studioShell && (
              <EditModeGuide />
            )}
          </div>

          {/* Studio edit guidance has its own row outside the fitted slide. */}
          {studioShell && isEditMode && !isFullscreen && (
            <EditModeGuide />
          )}

          {/* Build Narration v2: footer slot — below the slide (CoT lines,
              stage dots, research card). Same height-absorption rule as the
              notes panel beneath it. */}
          {!isFullscreen && stageChrome?.footer ? (
            <div className="flex-shrink-0">{stageChrome.footer}</div>
          ) : null}
          {/* Script | Notes | References — collapsible panel below the slide.
              The slide container's ResizeObserver fit-contain absorbs the
              height change; hidden while presenting fullscreen. */}
          {!isFullscreen && (
            STUDIO_NOTES_SAVE_V2_ENABLED && notesV2 ? (
              <SlideNotesPanelV2
                controller={notesV2.controller}
                snapshot={notesV2.snapshot}
                presentationId={presentationId}
                sessionId={sessionId ?? null}
                onRequestDeckReload={onReplacePictureReloadDeck}
              />
            ) : (
              <SlideNotesPanel
                presentationId={presentationId}
                currentSlideIndex={Math.max(0, currentSlide - 1)}
                slideStructure={slideStructure}
                sessionId={sessionId ?? null}
              />
            )
          )}

          {/* powered by deckster — inside slide column so it tracks the slide's right edge */}
          {!isFullscreen && (
            <div data-studio-canvas-brand={studioShell ? "true" : undefined} className="flex-shrink-0 flex justify-end pr-4 py-0.5">
              {studioShell && (studioIntroReplay ?? <StudioIntroReplay className="studio-canvas-intro-replay" />)}
              {studioShell && showControls && <div ref={setStudioPresentPortalTarget} data-studio-present-slot="true" />}
              <Link
                href="/"
                aria-label={studioShell ? 'Deckster home' : undefined}
                className="group flex items-center opacity-60 hover:opacity-90 transition-opacity"
              >
                <span className="text-xs text-slate-600 dark:text-slate-300 mr-1">powered by</span>
                <img src="/logo-icon.png" alt="" aria-hidden className="h-8 w-auto" />
                <img src="/logo-wordmark.png" alt="Deckster" className="h-6 w-auto -ml-0.5" />
              </Link>
            </div>
          )}

        </div>

        {studioShell && !isFullscreen && railShown && (
          <div
            data-studio-v4-thumbnail-resize="true"
            role="separator"
            tabIndex={0}
            aria-label="Resize slide thumbnails"
            aria-orientation="vertical"
            aria-valuemin={96}
            aria-valuemax={180}
            aria-valuenow={thumbnailWidth}
            aria-valuetext={`${thumbnailWidth} pixels`}
            title="Drag to resize thumbnails. Use Left and Right arrows, Home or End."
            onPointerDown={(event) => {
              if (event.button !== 0) return
              event.preventDefault()
              thumbnailResizeRef.current = { startX: event.clientX, width: thumbnailWidth }
              event.currentTarget.setPointerCapture(event.pointerId)
              event.currentTarget.focus({ preventScroll: true })
            }}
            onPointerMove={(event) => {
              const drag = thumbnailResizeRef.current
              if (drag) setThumbnailWidth(clampThumbnailWidth(drag.width + drag.startX - event.clientX))
            }}
            onPointerUp={(event) => {
              const drag = thumbnailResizeRef.current
              if (drag) rememberThumbnailWidth(drag.width + drag.startX - event.clientX)
              thumbnailResizeRef.current = null
              if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
            }}
            onPointerCancel={() => { thumbnailResizeRef.current = null }}
            onLostPointerCapture={() => { thumbnailResizeRef.current = null }}
            onKeyDown={(event) => {
              const width = event.key === 'ArrowLeft' ? thumbnailWidth + (event.shiftKey ? 20 : 8)
                : event.key === 'ArrowRight' ? thumbnailWidth - (event.shiftKey ? 20 : 8)
                : event.key === 'Home' ? 96
                : event.key === 'End' ? 180 : null
              if (width === null) return
              event.preventDefault()
              event.stopPropagation() // Resize arrows must not navigate the deck.
              rememberThumbnailWidth(width)
            }}
          />
        )}

        {/* Right: Slide Thumbnail Handle — zero-width context, no grey line */}
        {!isFullscreen && (
          <div className="relative w-0 flex-shrink-0 z-10">
            <button
              data-studio-v4-thumbnail-toggle={studioShell ? "true" : undefined}
              onClick={handleToggleOverview}
              className={cn(
                "absolute top-[50%] -translate-y-1/2 right-0",
                "w-4 py-3 rounded-l-md shadow-sm border border-r-0",
                "flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors",
                railShown
                  ? "bg-indigo-200 hover:bg-indigo-300 border-indigo-400 text-indigo-700 dark:bg-indigo-900/50 dark:hover:bg-indigo-800/60 dark:border-indigo-700 dark:text-indigo-200"
                  : "bg-indigo-100 hover:bg-indigo-200 border-indigo-300 text-indigo-600 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-indigo-300"
              )}
              title={railShown ? "Hide thumbnails" : "Show thumbnails"}
              aria-label={railShown ? "Hide thumbnails" : "Show thumbnails"}
              aria-expanded={railShown}
            >
              {railShown ? (
                <ChevronRight className="h-2.5 w-2.5" />
              ) : (
                <ChevronLeft className="h-2.5 w-2.5" />
              )}
              <span className="[writing-mode:vertical-rl] rotate-180 text-[9px] font-semibold uppercase tracking-wider select-none leading-none">
                Thumbnails
              </span>
            </button>
          </div>
        )}

        {/* Thumbnail Strip — separate flex participant */}
        {!isFullscreen && (
          <div data-studio-v4-thumbnails={studioShell ? "true" : undefined} style={studioShell ? { width: showThumbnails ? thumbnailWidth : 0, ...(railFocusHidden ? STUDIO_RAIL_FOCUS_HIDDEN_STYLE : undefined) } : undefined} className={cn(
            "flex flex-col border-l border-gray-200 bg-gray-50 overflow-hidden flex-shrink-0",
            !studioShell && "transition-[width] duration-300 ease-out",
            showThumbnails ? "w-36" : "w-0"
          )}>
            {showThumbnails && (slideThumbnails.length > 0 || composeJobs.length > 0 || Boolean(railBuildRows?.length)) && ( // RAIL-SLIDES-1-MIDBUILD
              <SlideThumbnailStrip
                slides={safeSlideMenuThumbnails}
                currentSlide={currentSlide}
                onSlideClick={(slideNumber) => {
                  handleGoToSlide(slideNumber - 1) // Convert 1-based to 0-based index
                }}
                orientation="vertical"
                // Multi-select support
                selectedSlides={buildMutating ? [] : selectedSlideIndices}
                onSelectionChange={buildMutating ? undefined : setSelectedSlideIndices}
                // CRUD handlers
                onDuplicateSlide={buildMutating ? undefined : handleDuplicateSlide}
                onDeleteSlide={buildMutating ? undefined : handleOpenDeleteDialog}
                onDeleteSlides={buildMutating ? undefined : handleOpenBulkDeleteDialog}
                onChangeLayout={buildMutating ? undefined : handleChangeLayout}
                onReorderSlides={buildMutating ? undefined : handleReorderSlides}
                enableDragDrop={!buildMutating}
                totalSlides={totalSlides}
                composeJobs={composeJobs}
                onRefineSlide={buildMutating ? undefined : onRefineSlide}
                keyBySlideId={railIdentityRows !== null}
                livePreviewViewerUrl={approvedPresentationUrl}
                {...(railAddSlide ? { addSlide: railAddSlide } : {})}
                {...(railBuildPlan && railBuildRows ? { buildPlaceholders: railBuildRows, headingTotal: railBuildHeadingTotal({ totalSlides, rows: slideThumbnails.length, plan: railBuildPlan }) } : {})} // RAIL-SLIDES-1-MIDBUILD
                {...(viewerReadyEditingBlocked ? ({
                  selectedSlides: [],
                  onSelectionChange: undefined,
                  onDuplicateSlide: undefined,
                  onDeleteSlide: undefined,
                  onDeleteSlides: undefined,
                  onChangeLayout: undefined,
                  onReorderSlides: undefined,
                  enableDragDrop: false,
                  onRefineSlide: undefined,
                } as Partial<React.ComponentProps<typeof SlideThumbnailStrip>>) : {})}
              />
            )}
          </div>
        )}
      </div>

      {/* Delete Slide Confirmation Dialog */}
      <DeleteSlideDialog
        open={showDeleteDialog && !buildMutating && !viewerReadyEditingBlocked}
        onOpenChange={handleDeleteDialogOpenChange}
        slideNumbers={slidesToDelete ? slidesToDelete.map(i => i + 1) : []}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />

      {/* Save as Template (Template Builder) */}
      <TemplateSaveDialog
        open={showTemplateSave && !buildMutating}
        onOpenChange={(open) => { if (open && isBuildMutatingRef.current) return; setShowTemplateSave(open) }}
        sessionId={sessionId ?? null}
        deckOwnerSessionId={deckOwnerSessionId ?? null}
        sourcePresentationId={templateModeOn ? null : resolvedTemplateSavePresentationId}
        onSavedTemplate={onSelectTemplate}
        onTemplateOptimizationFailed={onTemplateOptimizationFailed}
      />

      {/* Upload presentation → template (Template Ingest, C-7) */}
      {templateIngestEnabled && (
        <TemplateIngestDialog
          open={showTemplateIngest && !buildMutating}
          onOpenChange={(open) => { if (open && isBuildMutatingRef.current) return; setShowTemplateIngest(open) }}
        />
      )}

      {/* Version History Panel */}
      {STUDIO_VERSION_HISTORY_V2_ENABLED && VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <VersionHistoryPanelV2 isOpen={versionHistoryV2Open} onClose={() => setVersionHistoryV2Open(false)} iframeRef={iframeRef} viewerOrigin={VIEWER_ORIGIN} deckKey={approvedIframeNavigationUrl} building={studioBuildGuardEnabled ? buildMutating : Boolean(isGenerating)} buildingReason={studioBuildGuardEnabled ? BUILD_MUTATING_REASON : undefined} canRestore={studioBuildGuardEnabled ? () => !isBuildMutatingRef.current : undefined} studio={studioShell} />}{/* VERSION-HISTORY-V2: the profile menu opens it; the old panel above stays unreachable */}

      {/* Presentation Settings Panel (Footer, Logo) */}
      {VIEWER_ORIGIN && !LAYOUT_URL_CONFIG_ERROR && <PresentationSettingsPanel
        isOpen={showPresentationSettings && !buildMutating}
        onClose={() => setShowPresentationSettings(false)}
        iframeRef={iframeRef}
        viewerOrigin={VIEWER_ORIGIN}
        currentSlide={currentSlide}
        totalSlides={totalSlides}
        presentationId={presentationId}
      />}

      {/* Theme Panel */}
      <ThemePanel
        isOpen={showThemePanel && !buildMutating}
        onClose={() => setShowThemePanel(false)}
        presentationId={presentationId}
        buildThemeSelection={buildThemeSelection}
        themeSync={themeSync}
        {...(themeBlankCopy ? { blankNote: themeBlankCopy } : {})}
        selectionLocked={templateSelectionLocked || buildMutating}
        onBuildThemeChange={onBuildThemeChange}
      />
    </div>
  )
}
