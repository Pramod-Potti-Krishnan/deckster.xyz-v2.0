import React from 'react'
import {
  DiagramGenerationConfig,
  ElementResearchCapabilities,
  ElementResearchMode,
  TextLabsDiagramSubtype,
  TextLabsComponentType,
  TextLabsFormData,
  TextSemanticRole,
  TextSlotKind,
} from '@/types/textlabs'
import type { ElementGenerationSubmitIntent } from '@/lib/element-generation-retry'
import type { TextLabsRetryStrategy } from '@/lib/textlabs-client'

export interface ElementContext {
  elementId?: string
  slideIndex?: number
  startCol: number
  startRow: number
  width: number
  height: number
}

export interface GenerationPanelProps {
  isOpen: boolean
  activationId: number
  draftKey?: string | null
  draft?: GenerationPanelDraft | null
  onDraftChange?: (draft: Partial<GenerationPanelDraft>) => void
  elementType: TextLabsComponentType
  onClose: () => void
  onGenerate: (
    formData: TextLabsFormData,
    submitIntent: ElementGenerationSubmitIntent,
  ) => Promise<unknown>
  onElementTypeChange: (type: TextLabsComponentType) => void
  isGenerating: boolean
  error: string | null
  retryStrategy?: TextLabsRetryStrategy | null
  slideIndex: number
  presentationId?: string | null
  elementContext?: ElementContext | null
  mode: 'generate' | 'edit' | 'refine'
  getTemplateSlotCatalog?: (slideIndex: number) => Promise<unknown>
  existingTextTarget?: {
    elementId?: string | null
    semanticRole?: TextSemanticRole | null
    slotName?: string | null
    slotKind?: TextSlotKind | null
    accessoryType?: string | null
    generationConfig?: Record<string, unknown> | null
  } | null
  existingInfographicTarget?: {
    elementId: string
    rendererType?: string | null
    mode?: string | null
    metadata?: Record<string, unknown> | null
    generationConfig?: Record<string, unknown> | null
    content?: unknown
  } | null
  existingDiagramTarget?: {
    subtype?: TextLabsDiagramSubtype | null
    generationConfig?: DiagramGenerationConfig | null
    zIndex?: number | null
  } | null
  researchMode: ElementResearchMode
  researchWeb: boolean
  researchUploadedDocs: boolean
  researchKnowledgeGraph: boolean
  researchCapabilities: ElementResearchCapabilities
  onResearchModeChange: (mode: ElementResearchMode) => void
  onResearchWebChange: (enabled: boolean) => void
  onResearchUploadedDocsChange: (enabled: boolean) => void
  onResearchKnowledgeGraphChange: (enabled: boolean) => void
}

export interface GenerationPanelDraft {
  textBoxControls?: import('./forms/text-box-form').TextBoxControlsDraft
  metricsControls?: import('./forms/metrics-form').MetricsControlsDraft
  chartSections?: { options: boolean; position: boolean }
  imageGeometry?: import('./forms/image-form').ImageGeometryDraft
  shapeControls?: import('./forms/shape-form').ShapeControlsDraft
  iconLabelControls?: import('./forms/icon-label-form').IconLabelControlsDraft
  infographicControls?: import('./forms/infographic-form').InfographicControlsDraft
  diagramControls?: import('./forms/diagram-form').DiagramControlsDraft
  prompt?: string
  showAdvanced?: boolean
  formData?: TextLabsFormData | null
  researchMode?: ElementResearchMode
  researchWeb?: boolean
  researchUploadedDocs?: boolean
  researchKnowledgeGraph?: boolean
}

export interface ElementFormProps {
  onSubmit: (formData: TextLabsFormData) => void
  isGenerating: boolean
  slideIndex: number
}

export interface FormRef {
  getFormData: () => TextLabsFormData
  reset: () => void
}

// Mandatory config types for GenerationInput chip
export interface MandatoryFieldOption {
  value: string
  label: string
  color?: string
}

export interface MandatoryFieldOptionGroup {
  group: string
  options: MandatoryFieldOption[]
}

export interface MandatoryConfig {
  fieldLabel: string
  displayLabel: string
  selectedValue?: string
  options?: MandatoryFieldOption[]
  optionGroups?: MandatoryFieldOptionGroup[]
  /**
   * Use the browser's native select interaction instead of a portalled
   * popover. This is reserved for small, primary operation choices that must
   * remain usable above the embedded Layout viewer.
   */
  nativeSelect?: boolean
  onChange: (value: string) => void
  promptPlaceholder?: string
  promptMaxLength?: number
  promptLimitLabel?: string
  /**
   * J3-EMPTY-PROMPT-GUARD: this form can generate without a typed prompt right now (Chart with Custom JSON data, a preset Shape, an
   * Infographic with a reference image or manual rows). Only read when NEXT_PUBLIC_STUDIO_EMPTY_PROMPT_GUARD is on; forms set it only then.
   */
  promptOptional?: boolean
  /**
   * PASS2B J3-09: this form does not read the prompt right now (a preset Shape sends prompt: null). The prompt box is then read-only and aria-disabled
   * and this sentence is shown under it. Only read when set; forms set it only with NEXT_PUBLIC_STUDIO_SHAPE_PRESET_PROMPT_HINT on.
   */
  promptDisabledHint?: string
  customRender?: React.ReactNode
}
