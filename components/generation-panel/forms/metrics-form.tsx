'use client'

import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  MetricsConfig,
  MetricsFitMode,
  MetricsFormData,
  MetricsManualOverrides,
  TextLabsPaddingConfig,
  TextLabsPositionConfig,
} from '@/types/textlabs'
import { POSITION_PRESETS, TEXT_LABS_ELEMENT_DEFAULTS } from '@/types/textlabs'
import type { ElementContext, GenerationPanelDraft, MandatoryConfig } from '../types'
import { CollapsibleSection } from '../shared/collapsible-section'
import { PaddingControl } from '../shared/padding-control'
import { PositionPresets } from '../shared/position-presets'
import { ToggleRow } from '../shared/toggle-row'
import { ZIndexInput } from '../shared/z-index-input'
import {
  isMetricsLayoutViable,
  resolveMetricsLayout,
  type MetricsLayoutChoice,
} from '@/lib/metrics-layout'
import {
  METRICS_CARD_COLOR_PRESETS,
  resolveMetricsCardColorPatch,
  type MetricsCardColorChoice,
} from '@/lib/metrics-card-design'
import { TEXTBOX_REQUEST_FIDELITY_ENABLED } from '@/lib/textbox-request-fidelity'
import {
  detectEditedPositionFields,
  orderedManualFields,
  type ManualGeometryBox,
  type ManualGeometryField,
} from '@/lib/manual-geometry'

import './studio-specialist-forms.css'

const STUDIO_SPECIALIST_FORMS = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
const isManualGeometryEnabled = () => process.env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED === 'true'

const DEFAULTS = TEXT_LABS_ELEMENT_DEFAULTS.METRICS
const PRIMARY_SURFACES: Array<{ value: '' | MetricsConfig['color_scheme']; label: string }> = [
  { value: '', label: 'Auto' },
  { value: 'solid', label: 'Filled' },
  { value: 'accent', label: 'Pastel' },
  { value: 'transparent', label: 'Clear' },
  { value: 'bordered', label: 'Outline' },
]
const ADVANCED_SURFACES: Array<{ value: '' | MetricsConfig['color_scheme']; label: string }> = [
  ...PRIMARY_SURFACES,
  { value: 'gradient', label: 'Gradient' },
]
const FONT_SIZES = ['', '12px', '14px', '16px', '18px', '20px', '24px', '28px', '32px', '36px', '40px', '48px']
const FONT_FAMILIES = ['', 'Poppins', 'Inter', 'Roboto', 'Open Sans', 'Montserrat', 'Lato', 'Source Sans Pro']
const LIGHT_FONT_COLORS = [
  { value: undefined, label: 'Auto', hex: undefined },
  { value: '#FFFFFF', label: 'White', hex: '#FFFFFF' },
  { value: '#E5E7EB', label: 'Light Gray', hex: '#E5E7EB' },
  { value: '#C4B5FD', label: 'Lavender', hex: '#C4B5FD' },
  { value: '#93C5FD', label: 'Sky', hex: '#93C5FD' },
  { value: '#FDE68A', label: 'Gold', hex: '#FDE68A' },
  { value: '#FCA5A5', label: 'Rose', hex: '#FCA5A5' },
] as const
const DARK_FONT_COLORS = [
  { value: undefined, label: 'Auto', hex: undefined },
  { value: '#1F2937', label: 'Dark', hex: '#1F2937' },
  { value: '#374151', label: 'Gray', hex: '#374151' },
  { value: '#5B21B6', label: 'Purple', hex: '#5B21B6' },
  { value: '#1D4ED8', label: 'Blue', hex: '#1D4ED8' },
  { value: '#D97706', label: 'Amber', hex: '#D97706' },
  { value: '#BE185D', label: 'Pink', hex: '#BE185D' },
] as const

const TYPOGRAPHY_VISUAL_FIELDS: Array<keyof MetricsConfig> = [
  'value_font_color', 'value_font_family', 'value_bold', 'value_italic', 'value_allcaps',
  'label_font_color', 'label_font_family', 'label_bold', 'label_italic', 'label_allcaps',
  'desc_font_color', 'desc_font_family', 'desc_bold', 'desc_italic', 'desc_allcaps',
]
const LAYOUT_CHOICE_VALUES: MetricsLayoutChoice[] = ['auto', 'horizontal', 'vertical', 'grid']
const MULTI_BOX_COLOR_VALUES: Array<NonNullable<MetricsFormData['multiBoxColorMode']>> = [
  'SAME',
  'ALTERNATING',
  'PRIMARY_ACCENTS',
  'THEME_SEQUENCE',
]

export interface MetricsControlsDraft {
  count: number
  countAuto?: boolean
  layoutChoice: MetricsLayoutChoice
  multiBoxColorMode: NonNullable<MetricsFormData['multiBoxColorMode']>
  visualOverrides: Partial<MetricsConfig>
  fitMode: MetricsFitMode
  manualOverrides: MetricsManualOverrides
  positionModified: boolean
  geometryEdited: boolean
  geometryContext: ElementContext | null
  paddingModified: boolean
  zIndex: number
  positionConfig: TextLabsPositionConfig
  paddingConfig: TextLabsPaddingConfig
  sections: Record<'instances' | 'cardDesign' | 'value' | 'label' | 'description' | 'spacing' | 'positioning' | 'padding', boolean>
}

interface MetricsFormProps {
  onSubmit: (formData: MetricsFormData) => void
  registerSubmit: (fn: () => void) => void
  isGenerating: boolean
  presentationId?: string | null
  elementContext?: ElementContext | null
  prompt: string
  showAdvanced: boolean
  registerMandatoryConfig: (config: MandatoryConfig | null) => void
  researchControls?: ReactNode
  existingTextTarget?: {
    elementId?: string | null
    generationConfig?: Record<string, unknown> | null
  } | null
  initialDraft?: GenerationPanelDraft | null
  onDraftChange?: (draft: Partial<GenerationPanelDraft>) => void
  targetElementId?: string | null
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function stringValue<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function compactRecord(value: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!value) return null
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  )
}

function sanitizeSavedMetricsConfig(
  value: unknown,
  fitMode: MetricsFitMode,
): Partial<MetricsConfig> {
  const source = asRecord(value)
  if (!source) return {}
  const next: Record<string, unknown> = { ...source }
  delete next.layout
  if (fitMode === 'AUTO') {
    for (const field of TYPOGRAPHY_VISUAL_FIELDS) delete next[field]
  }
  if (!next.color_scheme) delete next.color_variant
  return next as Partial<MetricsConfig>
}

function readSavedMetricsGenerationConfig(value: unknown) {
  const root = asRecord(value)
  if (!root) return null
  const source = asRecord(root.formData) ?? root
  const fitMode = stringValue(source.metricsFitMode ?? source.metrics_fit_mode, ['AUTO', 'MANUAL'] as const, 'AUTO')
  return {
    count: Math.max(1, Math.min(4, Math.round(numberValue(source.count, 1)))),
    // Configs saved before the fidelity flag only carry the old default count of 1.
    countAuto: TEXTBOX_REQUEST_FIDELITY_ENABLED
      ? booleanValue(source.countAuto, numberValue(source.count, 1) <= 1)
      : false,
    layoutChoice: stringValue(
      source.metricsLayoutChoice ?? source.metrics_layout_choice ?? source.layoutChoice,
      LAYOUT_CHOICE_VALUES,
      'auto',
    ),
    multiBoxColorMode: stringValue(
      source.multiBoxColorMode ?? source.multi_box_color_mode,
      MULTI_BOX_COLOR_VALUES,
      'SAME',
    ),
    visualOverrides: sanitizeSavedMetricsConfig(source.metricsConfig ?? source.metrics_config, fitMode),
    fitMode,
    manualOverrides: asRecord(source.manualMetricsOverrides ?? source.manual_metrics_overrides) as MetricsManualOverrides | null,
    zIndex: Math.round(numberValue(source.zIndex ?? source.z_index, DEFAULTS.zIndex)),
    positionModified: booleanValue(source.positionModified ?? source.position_modified, false),
    paddingModified: booleanValue(source.paddingModified ?? source.padding_modified, false),
    paddingConfig: asRecord(source.paddingConfig ?? source.padding_config) as TextLabsPaddingConfig | null,
  }
}

function OptionalNumberInput({
  label,
  value,
  disabled,
  min = 0,
  max,
  step = 1,
  onChange,
}: {
  label: string
  value?: number
  disabled: boolean
  min?: number
  max?: number
  step?: number
  onChange: (value: number | undefined) => void
}) {
  return (
    <label className="space-y-1">
      <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <input
        type="number"
        value={value ?? ''}
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        placeholder="Auto"
        onChange={event => onChange(event.target.value === '' ? undefined : Number(event.target.value))}
        className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-900"
      />
    </label>
  )
}

function TriStateStyleButton({
  label,
  fieldLabel,
  value,
  disabled,
  onChange,
}: {
  label: string
  fieldLabel: string
  value?: boolean | null
  disabled: boolean
  onChange: (value: boolean | undefined) => void
}) {
  const stateLabel = value === undefined || value === null ? 'Auto' : value ? 'On' : 'Off'
  return (
    <button
      type="button"
      disabled={disabled}
      data-studio-specialist-control={STUDIO_SPECIALIST_FORMS ? 'tri-state' : undefined}
      aria-label={`${fieldLabel}: ${stateLabel}. Activate to change.`}
      onClick={() => onChange(value === undefined || value === null ? true : value ? false : undefined)}
      className={`h-6 min-w-7 rounded border px-1 text-[9px] font-semibold disabled:cursor-not-allowed ${
        value === true
          ? 'border-primary bg-primary text-white'
          : value === false
            ? 'border-slate-300 bg-white text-slate-400 line-through dark:border-slate-600 dark:bg-slate-800'
            : 'border-dashed border-slate-300 bg-transparent text-slate-400 dark:border-slate-600'
      }`}
      title={`${fieldLabel}: ${stateLabel}`}
    >
      {label}
    </button>
  )
}

export function MetricsForm({
  onSubmit: onSubmitDirect,
  registerSubmit,
  isGenerating,
  presentationId,
  elementContext,
  prompt,
  showAdvanced,
  registerMandatoryConfig,
  researchControls,
  existingTextTarget,
  initialDraft,
  onDraftChange,
  targetElementId,
}: MetricsFormProps) {
  const activeTargetId = targetElementId ?? existingTextTarget?.elementId ?? null
  const [initialControls] = useState(() => STUDIO_SPECIALIST_FORMS ? initialDraft?.metricsControls : undefined)
  const [initialSaved] = useState(() => STUDIO_SPECIALIST_FORMS ? readSavedMetricsGenerationConfig(
    asRecord(initialDraft?.formData?.generationConfig) ?? asRecord(initialDraft?.formData) ?? existingTextTarget?.generationConfig,
  ) : null)
  const [count, setCount] = useState(initialControls?.count ?? initialSaved?.count ?? 1)
  const [countAuto, setCountAuto] = useState(initialControls?.countAuto ?? initialSaved?.countAuto ?? TEXTBOX_REQUEST_FIDELITY_ENABLED)
  const [layoutChoice, setLayoutChoice] = useState<MetricsLayoutChoice>(initialControls?.layoutChoice ?? initialSaved?.layoutChoice ?? 'auto')
  const [multiBoxColorMode, setMultiBoxColorMode] = useState<NonNullable<MetricsFormData['multiBoxColorMode']>>(initialControls?.multiBoxColorMode ?? initialSaved?.multiBoxColorMode ?? 'SAME')
  const [visualOverrides, setVisualOverrides] = useState<Partial<MetricsConfig>>(initialControls?.visualOverrides ?? initialSaved?.visualOverrides ?? {})
  const [fitMode, setFitMode] = useState<MetricsFitMode>(initialControls?.fitMode ?? initialSaved?.fitMode ?? 'AUTO')
  const [manualOverrides, setManualOverrides] = useState<MetricsManualOverrides>(initialControls?.manualOverrides ?? initialSaved?.manualOverrides ?? {})
  const [geometryEdited, setGeometryEdited] = useState(initialControls?.geometryEdited ?? false)
  const [editedFields, setEditedFields] = useState<ManualGeometryField[]>([])
  const editedFieldsRef = useRef<ManualGeometryField[]>([])
  const [positionModified, setPositionModified] = useState(initialControls?.positionModified ?? initialSaved?.positionModified ?? false)
  const [paddingModified, setPaddingModified] = useState(initialControls?.paddingModified ?? initialSaved?.paddingModified ?? false)
  const [zIndex, setZIndex] = useState(initialControls?.zIndex ?? initialSaved?.zIndex ?? DEFAULTS.zIndex)
  const [showInstances, setShowInstances] = useState(initialControls?.sections.instances ?? false)
  const [showCardDesign, setShowCardDesign] = useState(initialControls?.sections.cardDesign ?? false)
  const [showValue, setShowValue] = useState(initialControls?.sections.value ?? false)
  const [showLabel, setShowLabel] = useState(initialControls?.sections.label ?? false)
  const [showDescription, setShowDescription] = useState(initialControls?.sections.description ?? false)
  const [showSpacing, setShowSpacing] = useState(initialControls?.sections.spacing ?? false)
  const [showPositioning, setShowPositioning] = useState(initialControls?.sections.positioning ?? false)
  const [showPadding, setShowPadding] = useState(initialControls?.sections.padding ?? false)
  const [positionConfig, setPositionConfig] = useState<TextLabsPositionConfig>(initialControls?.positionConfig ?? (STUDIO_SPECIALIST_FORMS && elementContext
    && (!activeTargetId || !elementContext.elementId || activeTargetId === elementContext.elementId) ? {
    start_col: elementContext.startCol, start_row: elementContext.startRow,
    position_width: elementContext.width, position_height: elementContext.height, auto_position: false,
  } : {
    start_col: 2,
    start_row: 4,
    position_width: DEFAULTS.width,
    position_height: DEFAULTS.height,
    auto_position: false,
  }))
  const [paddingConfig, setPaddingConfig] = useState<TextLabsPaddingConfig>(initialControls?.paddingConfig ?? initialSaved?.paddingConfig ?? {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  })
  const geometryContextRef = useRef<ElementContext | null>(initialControls?.geometryContext ?? null)
  const openingPositionRef = useRef<ManualGeometryBox | null>(elementContext ? {
    start_col: elementContext.startCol,
    start_row: elementContext.startRow,
    position_width: elementContext.width,
    position_height: elementContext.height,
    auto_position: false,
  } : null)
  const currentTargetId = activeTargetId ?? elementContext?.elementId ?? null
  const currentSlideIndex = typeof elementContext?.slideIndex === 'number' ? elementContext.slideIndex : null
  const previousActiveTargetIdRef = useRef<string | null>(activeTargetId)
  const previousTargetRef = useRef<{ elementId: string | null; slideIndex: number | null }>({
    elementId: currentTargetId,
    slideIndex: currentSlideIndex,
  })
  const previousTargetIdentity = useRef<string | null>(null)

  const recordEditedFields = useCallback((...fields: ManualGeometryField[]) => {
    const next = orderedManualFields([...editedFieldsRef.current, ...fields])
    editedFieldsRef.current = next
    setEditedFields(next)
  }, [])

  const clearManualGeometryTracking = useCallback((ctx?: ElementContext | null) => {
    editedFieldsRef.current = []
    setEditedFields([])
    openingPositionRef.current = ctx ? {
      start_col: ctx.startCol,
      start_row: ctx.startRow,
      position_width: ctx.width,
      position_height: ctx.height,
      auto_position: false,
    } : null
  }, [])

  const draftGenerationConfig = asRecord(initialDraft?.formData?.generationConfig)
    ?? asRecord(initialDraft?.formData)
    ?? null
  const savedGenerationConfig = draftGenerationConfig ?? existingTextTarget?.generationConfig ?? null
  const targetIdentity = STUDIO_SPECIALIST_FORMS
    ? activeTargetId ?? elementContext?.elementId ?? null
    : elementContext?.elementId ?? existingTextTarget?.elementId ?? null
  const targetResetKey = `${targetIdentity ?? 'new'}:${savedGenerationConfig ? 'saved' : 'auto'}`

  useEffect(() => {
    registerMandatoryConfig(null)
  }, [registerMandatoryConfig])

  useEffect(() => {
    if (previousTargetIdentity.current !== targetResetKey) {
      if (STUDIO_SPECIALIST_FORMS && initialControls && previousTargetIdentity.current === null) {
        previousTargetIdentity.current = targetResetKey
        return
      }
      if (STUDIO_SPECIALIST_FORMS || isManualGeometryEnabled()) setGeometryEdited(false)
      if (isManualGeometryEnabled()) clearManualGeometryTracking(elementContext)
      const saved = readSavedMetricsGenerationConfig(savedGenerationConfig)
      setCount(saved?.count ?? 1)
      setCountAuto(saved?.countAuto ?? TEXTBOX_REQUEST_FIDELITY_ENABLED)
      setLayoutChoice(saved?.layoutChoice ?? 'auto')
      setMultiBoxColorMode(saved?.multiBoxColorMode ?? 'SAME')
      setVisualOverrides(saved?.visualOverrides ?? {})
      setFitMode(saved?.fitMode ?? 'AUTO')
      setManualOverrides(saved?.manualOverrides ?? {})
      setZIndex(saved?.zIndex ?? DEFAULTS.zIndex)
      setPositionModified(saved?.positionModified ?? false)
      setPaddingModified(saved?.paddingModified ?? false)
      setPaddingConfig(saved?.paddingConfig ?? { top: 0, right: 0, bottom: 0, left: 0 })
      setShowInstances(false)
      setShowCardDesign(false)
      setShowValue(false)
      setShowLabel(false)
      setShowDescription(false)
      setShowSpacing(false)
      setShowPositioning(false)
      setShowPadding(false)
    }
    previousTargetIdentity.current = targetResetKey
  }, [initialControls, savedGenerationConfig, targetResetKey])

  useEffect(() => {
    const manualEnabled = isManualGeometryEnabled()
    const prevTarget = previousTargetRef.current
    const idChanged = previousActiveTargetIdRef.current !== activeTargetId
      || (prevTarget.elementId !== null && currentTargetId !== null && prevTarget.elementId !== currentTargetId)
      || (prevTarget.elementId !== null && currentTargetId === null)
    const slideChanged = prevTarget.slideIndex !== null && currentSlideIndex !== null && prevTarget.slideIndex !== currentSlideIndex
    const targetChanged = manualEnabled && (idChanged || slideChanged)
    if (manualEnabled) {
      previousActiveTargetIdRef.current = activeTargetId
      previousTargetRef.current = {
        elementId: currentTargetId ?? (targetChanged ? null : prevTarget.elementId),
        slideIndex: currentSlideIndex ?? (targetChanged ? null : prevTarget.slideIndex),
      }
    }
    if (targetChanged) {
      setGeometryEdited(false)
      clearManualGeometryTracking(elementContext)
    }
    if (!elementContext) return
    if (STUDIO_SPECIALIST_FORMS || manualEnabled) {
      if (activeTargetId && elementContext.elementId && activeTargetId !== elementContext.elementId) return
      const previous = geometryContextRef.current
      const sameOwner = !previous?.elementId || !elementContext.elementId || previous.elementId === elementContext.elementId
      const sameSlide = !manualEnabled
        || previous?.slideIndex === undefined
        || elementContext.slideIndex === undefined
        || previous.slideIndex === elementContext.slideIndex
      const sameBounds = previous?.startCol === elementContext.startCol && previous?.startRow === elementContext.startRow
        && previous?.width === elementContext.width && previous?.height === elementContext.height
      geometryContextRef.current = { ...elementContext }
      if (manualEnabled && (!openingPositionRef.current || !sameOwner || !sameSlide)) {
        openingPositionRef.current = {
          start_col: elementContext.startCol,
          start_row: elementContext.startRow,
          position_width: elementContext.width,
          position_height: elementContext.height,
          auto_position: false,
        }
      }
      if (geometryEdited && sameOwner && sameSlide && sameBounds) return
      if (manualEnabled && sameOwner && sameSlide && !targetChanged && geometryEdited && editedFieldsRef.current.length > 0) {
        const editedSet = new Set(editedFieldsRef.current)
        setPositionConfig(previousConfig => ({
          ...previousConfig,
          start_col: editedSet.has('start_col') ? previousConfig.start_col : elementContext.startCol,
          start_row: editedSet.has('start_row') ? previousConfig.start_row : elementContext.startRow,
          position_width: editedSet.has('position_width') ? previousConfig.position_width : elementContext.width,
          position_height: editedSet.has('position_height') ? previousConfig.position_height : elementContext.height,
        }))
        return
      }
      setGeometryEdited(false)
      if (manualEnabled) clearManualGeometryTracking(elementContext)
    }
    setPositionConfig(previous => ({
      ...previous,
      start_col: elementContext.startCol,
      start_row: elementContext.startRow,
      position_width: elementContext.width,
      position_height: elementContext.height,
    }))
  }, [clearManualGeometryTracking, currentSlideIndex, currentTargetId, elementContext, STUDIO_SPECIALIST_FORMS || isManualGeometryEnabled() ? activeTargetId : null])

  const updatePositionConfig = useCallback((next: TextLabsPositionConfig) => {
    const manualEnabled = isManualGeometryEnabled()
    if (STUDIO_SPECIALIST_FORMS || manualEnabled) {
      const changedFields = manualEnabled
        ? detectEditedPositionFields(positionConfig, next, POSITION_PRESETS)
        : []
      const editedSizeWhileAuto = manualEnabled
        && next.auto_position
        && positionConfig.auto_position
        && (
          next.position_width !== positionConfig.position_width
          || next.position_height !== positionConfig.position_height
        )
      if (editedSizeWhileAuto) {
        if (changedFields.length > 0) recordEditedFields(...changedFields)
        setGeometryEdited(true)
        setPositionConfig({ ...next, auto_position: false })
        return
      }
      if (next.auto_position) {
        setGeometryEdited(false)
        if (manualEnabled) clearManualGeometryTracking(elementContext)
        if (elementContext
          && (!activeTargetId || !elementContext.elementId || activeTargetId === elementContext.elementId)) {
          geometryContextRef.current = { ...elementContext }
          setPositionConfig({
            ...next,
            start_col: elementContext.startCol, start_row: elementContext.startRow,
            position_width: elementContext.width, position_height: elementContext.height,
          })
          return
        }
        setPositionConfig(next)
        return
      }
      if (manualEnabled) {
        if (changedFields.length > 0) {
          recordEditedFields(...changedFields)
          setGeometryEdited(true)
        }
      } else {
        setGeometryEdited(!next.auto_position)
      }
    }
    setPositionConfig(next)
  }, [activeTargetId, clearManualGeometryTracking, elementContext, positionConfig, recordEditedFields])

  const area = useMemo(() => ({
    start_col: positionConfig.start_col,
    start_row: positionConfig.start_row,
    position_width: positionConfig.position_width,
    position_height: positionConfig.position_height,
  }), [positionConfig])
  const resolvedLayout = useMemo(
    () => resolveMetricsLayout(area, count, layoutChoice),
    [area, count, layoutChoice],
  )

  useEffect(() => {
    if (count === 1 && layoutChoice !== 'auto') setLayoutChoice('auto')
  }, [count, layoutChoice])

  const updateVisualOverride = useCallback(<K extends keyof MetricsConfig>(field: K, value: MetricsConfig[K] | undefined) => {
    setVisualOverrides(previous => {
      const next = { ...previous }
      if (value === undefined) delete next[field]
      else next[field] = value
      return next
    })
  }, [])

  const updateManualOverride = useCallback(<K extends keyof MetricsManualOverrides>(field: K, value: MetricsManualOverrides[K] | undefined) => {
    setManualOverrides(previous => {
      const next = { ...previous }
      if (value === undefined) delete next[field]
      else next[field] = value
      return next
    })
  }, [])

  const surfaceValue = visualOverrides.color_scheme ?? ''
  const primarySurfaceValue = surfaceValue === 'gradient' ? '__advanced' : surfaceValue
  const cornersValue = visualOverrides.corners ?? ''
  const borderValue = visualOverrides.border === undefined ? '' : visualOverrides.border ? 'on' : 'off'
  const fitIsManual = fitMode === 'MANUAL'
  const fontColorPresets = surfaceValue === 'accent' ? DARK_FONT_COLORS : LIGHT_FONT_COLORS
  const cardColorIsAuto = !visualOverrides.color_variant && surfaceValue !== 'transparent'

  const updateSurface = useCallback((value: '' | MetricsConfig['color_scheme']) => {
    updateVisualOverride('color_scheme', value || undefined)
    if (!value) updateVisualOverride('color_variant', undefined)
  }, [updateVisualOverride])

  const selectCardColor = useCallback((value: MetricsCardColorChoice) => {
    const patch = resolveMetricsCardColorPatch(surfaceValue || undefined, value)
    updateVisualOverride('color_scheme', patch.color_scheme)
    updateVisualOverride('color_variant', patch.color_variant)
  }, [surfaceValue, updateVisualOverride])

  const sparseMetricsConfig = useMemo<Partial<MetricsConfig>>(() => {
    const metricsConfig: Partial<MetricsConfig> = {
      ...visualOverrides,
      // Text Labs owns no parallel layout resolver; its compose geometry reads
      // this explicit structural field from the sparse metrics config.
      layout: resolvedLayout.layout,
    }
    if (fitMode === 'AUTO') {
      for (const field of TYPOGRAPHY_VISUAL_FIELDS) delete metricsConfig[field]
    }
    if (!metricsConfig.color_scheme) delete metricsConfig.color_variant
    return metricsConfig
  }, [fitMode, resolvedLayout.layout, visualOverrides])

  const hasEffectiveVisualOverrides = useMemo(
    () => Object.keys(sparseMetricsConfig).some(field => field !== 'layout'),
    [sparseMetricsConfig],
  )
  const hasContainerPadding = useMemo(
    () => Object.values(paddingConfig).some(value => value > 0),
    [paddingConfig],
  )
  const advancedModified = positionModified
    || (paddingModified && hasContainerPadding)
    || hasEffectiveVisualOverrides
    || fitMode === 'MANUAL'

  const generationConfig = useMemo(() => compactRecord({
    version: 1,
    componentType: 'METRICS',
    prompt,
    count,
    metricsLayoutChoice: layoutChoice,
    layout: resolvedLayout.layout,
    multiBoxColorMode,
    metricsFitMode: fitMode,
    metricsConfig: sparseMetricsConfig,
    manualMetricsOverrides: fitIsManual ? manualOverrides : undefined,
    showAdvanced,
    advancedModified,
    zIndex,
    positionModified,
    paddingModified,
    paddingConfig,
  }), [
    advancedModified,
    count,
    fitIsManual,
    fitMode,
    layoutChoice,
    manualOverrides,
    multiBoxColorMode,
    paddingConfig,
    paddingModified,
    positionModified,
    prompt,
    resolvedLayout.layout,
    showAdvanced,
    sparseMetricsConfig,
    zIndex,
  ])

  useEffect(() => {
    if (!STUDIO_SPECIALIST_FORMS) return
    onDraftChange?.({
      prompt, showAdvanced,
      metricsControls: {
        count, ...(TEXTBOX_REQUEST_FIDELITY_ENABLED ? { countAuto } : {}), layoutChoice, multiBoxColorMode, visualOverrides, fitMode, manualOverrides,
        positionModified, geometryEdited, geometryContext: geometryContextRef.current, paddingModified, zIndex, positionConfig, paddingConfig,
        sections: {
          instances: showInstances, cardDesign: showCardDesign, value: showValue,
          label: showLabel, description: showDescription, spacing: showSpacing,
          positioning: showPositioning, padding: showPadding,
        },
      },
    })
  }, [onDraftChange, prompt, showAdvanced, elementContext, count, countAuto, layoutChoice, multiBoxColorMode, visualOverrides, fitMode, manualOverrides,
    positionModified, geometryEdited, paddingModified, zIndex, positionConfig, paddingConfig, showInstances,
    showCardDesign, showValue, showLabel, showDescription, showSpacing, showPositioning, showPadding])

  // Request fidelity (flag): an Auto count is resolved from the prompt by Text Labs.
  // The structural layout only exists once a count is chosen, and sending it as a
  // config would route the request around prompt extraction entirely.
  // handleSubmit itself is untouched.
  const onSubmit = useCallback((formData: MetricsFormData) => {
    const activeEditedFields = orderedManualFields(editedFieldsRef.current)
    const manualPosition = isManualGeometryEnabled()
      && geometryEdited
      && activeEditedFields.length > 0
      && formData.count <= 1
      && formData.positionConfig
      ? { ...formData.positionConfig, auto_position: false }
      : undefined
    const manualGeometry = manualPosition
      ? {
          targetElementId: activeTargetId ?? elementContext?.elementId ?? null,
          targetSlideIndex: typeof elementContext?.slideIndex === 'number' ? elementContext.slideIndex : null,
          openingPosition: openingPositionRef.current ?? {
            start_col: elementContext?.startCol ?? manualPosition.start_col,
            start_row: elementContext?.startRow ?? manualPosition.start_row,
            position_width: elementContext?.width ?? manualPosition.position_width,
            position_height: elementContext?.height ?? manualPosition.position_height,
            auto_position: false,
          },
          editedFields: activeEditedFields,
        }
      : undefined
    if (!TEXTBOX_REQUEST_FIDELITY_ENABLED) {
      onSubmitDirect(manualPosition ? { ...formData, uiManualPosition: manualPosition, uiManualGeometry: manualGeometry } : formData)
      return
    }
    const metricsConfig = { ...formData.metricsConfig }
    if (countAuto) delete metricsConfig.layout
    onSubmitDirect({
      ...formData,
      ...(manualPosition ? { uiManualPosition: manualPosition, uiManualGeometry: manualGeometry } : {}),
      ...(countAuto ? { countAuto: true } : {}),
      metricsConfig,
      generationConfig: { ...formData.generationConfig, countAuto },
    })
  }, [activeTargetId, countAuto, editedFields, elementContext, geometryEdited, onSubmitDirect])

  const handleSubmit = useCallback(() => {
    const metricsConfig: Partial<MetricsConfig> = { ...sparseMetricsConfig }

    const formData: MetricsFormData = {
      componentType: 'METRICS',
      prompt,
      count,
      // The backend receives the resolved structural arrangement. "Auto" is a
      // panel decision, never a second content-fit formula.
      layout: resolvedLayout.layout,
      advancedModified: positionModified
        || (paddingModified && hasContainerPadding)
        || hasEffectiveVisualOverrides
        || fitMode === 'MANUAL',
      z_index: zIndex,
      presentationId,
      useDeckTheme: Boolean(presentationId),
      themeOverrides: null,
      generationConfig,
      metricsFitMode: fitMode,
      multiBoxColorMode: count > 1 ? multiBoxColorMode : undefined,
      metricsLayoutChoice: layoutChoice,
      // MANUAL is an explicit ownership handoff. An empty object is meaningful
      // when the user changed only visual typography fields.
      manualMetricsOverrides: fitIsManual ? manualOverrides : undefined,
      metricsConfig,
      compose: count > 1,
      elements: count > 1
        ? resolvedLayout.boxes.map(grid_position => ({ grid_position }))
        : undefined,
      positionConfig,
      paddingConfig,
    }
    onSubmit(formData)
  }, [advancedModified, count, fitIsManual, fitMode, generationConfig, layoutChoice, manualOverrides, multiBoxColorMode, onSubmit, paddingConfig, positionConfig, presentationId, prompt, resolvedLayout, sparseMetricsConfig, zIndex])

  useEffect(() => registerSubmit(handleSubmit), [handleSubmit, registerSubmit])

  const renderCountLayoutControls = (advanced = false) => (
    <>
      <div className="grid grid-cols-[76px_minmax(0,1fr)] gap-2">
        <label className="space-y-1">
          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Count</span>
          <select
            aria-label={advanced ? 'Advanced metric count' : 'Metric count'}
            value={TEXTBOX_REQUEST_FIDELITY_ENABLED && countAuto ? 'auto' : count}
            disabled={isGenerating}
            onChange={event => {
              if (TEXTBOX_REQUEST_FIDELITY_ENABLED) {
                const auto = event.target.value === 'auto'
                setCountAuto(auto)
                setCount(auto ? 1 : Number(event.target.value))
              } else {
                setCount(Number(event.target.value))
              }
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800"
          >
            {TEXTBOX_REQUEST_FIDELITY_ENABLED && <option value="auto">Auto</option>}
            {[1, 2, 3, 4].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <div className="min-w-0 space-y-1">
          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Layout</span>
          <div data-studio-specialist-part={STUDIO_SPECIALIST_FORMS ? 'metric-layout' : undefined} className="grid grid-cols-4 gap-1" role="group" aria-label={advanced ? 'Advanced metric layout' : 'Metric layout'}>
            {([
              ['auto', 'Auto'],
              ['horizontal', 'H'],
              ['vertical', 'V'],
              ['grid', 'Grid'],
            ] as const).map(([value, label]) => {
              const unavailable = value !== 'auto' && (
                count === 1 || !isMetricsLayoutViable(area, count, value)
              )
              return (
                <button
                  key={value}
                  type="button"
                  title={unavailable ? 'Resize the placeholder to make this layout viable.' : label}
                  disabled={isGenerating || unavailable}
                  aria-label={STUDIO_SPECIALIST_FORMS ? `${advanced ? 'Advanced metric' : 'Metric'} layout: ${value === 'auto' ? 'Auto' : value === 'horizontal' ? 'Horizontal' : value === 'vertical' ? 'Vertical' : 'Grid'}` : undefined}
                  aria-pressed={layoutChoice === value}
                  onClick={() => setLayoutChoice(value)}
                  className={`rounded-md border px-1 py-1.5 text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                    layoutChoice === value
                      ? 'border-primary bg-primary text-white'
                      : 'border-slate-300 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      </div>
      {count > 1 && (
        <label className="mt-2 block space-y-1">
          <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">Card colors</span>
          <select
            aria-label={advanced ? 'Advanced metric card color pattern' : 'Metric card color pattern'}
            value={multiBoxColorMode}
            disabled={isGenerating}
            onChange={event => setMultiBoxColorMode(event.target.value as NonNullable<MetricsFormData['multiBoxColorMode']>)}
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800"
          >
            <option value="SAME">Same color — default</option>
            <option value="ALTERNATING">Alternating theme colors</option>
            <option value="PRIMARY_ACCENTS">Primary color accents</option>
            <option value="THEME_SEQUENCE">Different theme colors</option>
          </select>
        </label>
      )}
      <p className={`mt-1.5 text-[9px] ${resolvedLayout.viable ? 'text-slate-400' : 'font-medium text-amber-600 dark:text-amber-400'}`}>
        {TEXTBOX_REQUEST_FIDELITY_ENABLED && countAuto
          ? 'Count follows your prompt (one card if it names none). Pick a number to force that many cards.'
          : count === 1
          ? 'One card uses the full live placeholder.'
          : resolvedLayout.viable
            ? `${layoutChoice === 'auto' ? 'Auto resolves' : 'Layout resolves'} to ${resolvedLayout.layout} for this ${area.position_width}×${area.position_height} area.`
            : 'This area is too small for viable metric cards. Resize the placeholder before generating.'}
      </p>
    </>
  )

  const renderMetricTextControls = (prefix: 'value' | 'label' | 'desc') => {
    const title = prefix === 'desc' ? 'Description' : prefix[0].toUpperCase() + prefix.slice(1)
    const minField = (prefix === 'desc' ? 'description_min_chars' : `${prefix}_min_chars`) as keyof MetricsManualOverrides
    const maxField = (prefix === 'desc' ? 'description_max_chars' : `${prefix}_max_chars`) as keyof MetricsManualOverrides
    const sizeField = `${prefix}_font_size` as keyof MetricsManualOverrides
    const familyField = `${prefix}_font_family` as keyof MetricsConfig
    const colorField = `${prefix}_font_color` as keyof MetricsConfig
    const boldField = `${prefix}_bold` as keyof MetricsConfig
    const italicField = `${prefix}_italic` as keyof MetricsConfig
    const allcapsField = `${prefix}_allcaps` as keyof MetricsConfig

    return (
      <fieldset disabled={!fitIsManual} className="space-y-2 disabled:opacity-45">
        <p className="text-[9px] leading-4 text-slate-400">
          {fitIsManual ? `${title} overrides are sparse; blank fields remain service-owned.` : 'Select Manual fit above to override service-resolved content and typography.'}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <OptionalNumberInput
            label={`${title} min chars`}
            value={manualOverrides[minField] as number | undefined}
            disabled={!fitIsManual}
            min={1}
            max={manualOverrides[maxField] as number | undefined}
            onChange={value => updateManualOverride(minField, value)}
          />
          <OptionalNumberInput
            label={`${title} max chars`}
            value={manualOverrides[maxField] as number | undefined}
            disabled={!fitIsManual}
            min={(manualOverrides[minField] as number | undefined) ?? 1}
            max={prefix === 'value' ? 20 : prefix === 'label' ? 50 : 200}
            onChange={value => updateManualOverride(maxField, value)}
          />
        </div>
        <div className="space-y-1.5 rounded-md border border-slate-200 p-1.5 dark:border-slate-700">
          <div data-studio-specialist-part={STUDIO_SPECIALIST_FORMS ? 'metric-font' : undefined} className="grid grid-cols-3 gap-1.5">
            <label className="space-y-1">
              <span className="text-[9px] text-slate-500">Size</span>
              <select
                disabled={!fitIsManual}
                aria-label={STUDIO_SPECIALIST_FORMS ? `${title} font size` : undefined}
                value={(manualOverrides[sizeField] as string | undefined) ?? ''}
                onChange={event => updateManualOverride(sizeField, event.target.value || undefined)}
                className="w-full rounded border border-slate-300 bg-white px-1 py-1 text-[10px] dark:border-slate-600 dark:bg-slate-800"
              >
                {FONT_SIZES.map(size => <option key={size || 'auto'} value={size}>{size || 'Auto'}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[9px] text-slate-500">Family</span>
              <select
                disabled={!fitIsManual}
                aria-label={STUDIO_SPECIALIST_FORMS ? `${title} font family` : undefined}
                value={(visualOverrides[familyField] as string | null | undefined) ?? ''}
                onChange={event => updateVisualOverride(familyField, event.target.value || undefined)}
                className="w-full rounded border border-slate-300 bg-white px-1 py-1 text-[10px] dark:border-slate-600 dark:bg-slate-800"
              >
                {FONT_FAMILIES.map(family => <option key={family || 'auto'} value={family}>{family || 'Auto'}</option>)}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[9px] text-slate-500">Color</span>
              <input
                disabled={!fitIsManual}
                type="text"
                placeholder="Auto"
                aria-label={STUDIO_SPECIALIST_FORMS ? `${title} font color` : undefined}
                value={(visualOverrides[colorField] as string | null | undefined) ?? ''}
                onChange={event => updateVisualOverride(colorField, event.target.value || undefined)}
                className="w-full rounded border border-slate-300 bg-white px-1 py-1 text-[10px] dark:border-slate-600 dark:bg-slate-800"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 text-[9px] text-slate-400">Color presets</span>
            {fontColorPresets.map(preset => (
              <button
                key={preset.label}
                type="button"
                disabled={!fitIsManual}
                data-studio-specialist-color={STUDIO_SPECIALIST_FORMS ? (preset.hex ? 'preset' : 'auto') : undefined}
                aria-label={`${title} font color: ${preset.label}`}
                aria-pressed={(visualOverrides[colorField] ?? undefined) === preset.value}
                title={preset.label}
                onClick={() => updateVisualOverride(colorField, preset.value)}
                style={preset.hex ? { backgroundColor: preset.hex } : undefined}
                className={`h-5 w-5 rounded-full border transition-transform disabled:cursor-not-allowed ${
                  (visualOverrides[colorField] ?? undefined) === preset.value
                    ? 'ring-2 ring-primary ring-offset-1'
                    : 'hover:scale-110'
                } ${preset.hex ? 'border-slate-300 dark:border-slate-600' : 'border-slate-300 bg-gradient-to-br from-purple-400 via-blue-400 to-green-400 dark:border-slate-600'}`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1">
            <span className="mr-auto text-[9px] text-slate-400">{title} style</span>
            <TriStateStyleButton label="B" fieldLabel={`${title} bold`} value={visualOverrides[boldField] as boolean | null | undefined} disabled={!fitIsManual} onChange={value => updateVisualOverride(boldField, value)} />
            <TriStateStyleButton label="I" fieldLabel={`${title} italic`} value={visualOverrides[italicField] as boolean | null | undefined} disabled={!fitIsManual} onChange={value => updateVisualOverride(italicField, value)} />
            <TriStateStyleButton label="AA" fieldLabel={`${title} uppercase`} value={visualOverrides[allcapsField] as boolean | null | undefined} disabled={!fitIsManual} onChange={value => updateVisualOverride(allcapsField, value)} />
          </div>
        </div>
      </fieldset>
    )
  }

  return (
    <div data-studio-specialist-form={STUDIO_SPECIALIST_FORMS ? 'metrics' : undefined} className="space-y-3">
      <section className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
        {renderCountLayoutControls()}
      </section>

      {researchControls}

      <section className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">Appearance</div>
        <div data-studio-specialist-part={STUDIO_SPECIALIST_FORMS ? 'appearance' : undefined} className="grid grid-cols-3 gap-2">
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500">Surface</span>
            <select
              aria-label="Metric surface"
              value={primarySurfaceValue}
              onChange={event => {
                const value = event.target.value as '' | MetricsConfig['color_scheme']
                updateSurface(value)
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-[10px] dark:border-slate-600 dark:bg-slate-800"
            >
              {primarySurfaceValue === '__advanced' && <option value="__advanced" disabled>Custom</option>}
              {PRIMARY_SURFACES.map(option => <option key={option.value || 'auto'} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500">Corners</span>
            <select aria-label="Metric corners" value={cornersValue} onChange={event => updateVisualOverride('corners', event.target.value ? event.target.value as MetricsConfig['corners'] : undefined)} className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-[10px] dark:border-slate-600 dark:bg-slate-800">
              <option value="">Auto</option><option value="rounded">Rounded</option><option value="square">Square</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] text-slate-500">Border</span>
            <select aria-label="Metric border" value={borderValue} onChange={event => updateVisualOverride('border', event.target.value === '' ? undefined : event.target.value === 'on')} className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1.5 text-[10px] dark:border-slate-600 dark:bg-slate-800">
              <option value="">Auto</option><option value="on">On</option><option value="off">Off</option>
            </select>
          </label>
        </div>
        <p className="mt-1.5 text-[9px] leading-4 text-slate-400">Auto uses the presentation theme contract when available, otherwise the Metrics renderer default.</p>
      </section>

      {showAdvanced && (
        <section className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Advanced</div>
              <div className="text-[9px] text-slate-500">Auto fit is resolved by Text Service from each card.</div>
            </div>
            <select aria-label="Metrics fit mode" value={fitMode} onChange={event => setFitMode(event.target.value as MetricsFitMode)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold dark:border-slate-600 dark:bg-slate-800">
              <option value="AUTO">Auto fit</option><option value="MANUAL">Manual fit</option>
            </select>
          </div>

          <CollapsibleSection title="Instances" isOpen={showInstances} onToggle={() => setShowInstances(value => !value)}>
            {renderCountLayoutControls(true)}
          </CollapsibleSection>

          <CollapsibleSection title="Card Design" isOpen={showCardDesign} onToggle={() => setShowCardDesign(value => !value)}>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="metrics-advanced-surface" className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Surface</label>
                <select
                  id="metrics-advanced-surface"
                  aria-label="Advanced metric surface"
                  value={surfaceValue}
                  onChange={event => updateSurface(event.target.value as '' | MetricsConfig['color_scheme'])}
                  className="min-w-36 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-600 dark:bg-slate-800"
                >
                  {ADVANCED_SURFACES.map(option => <option key={option.value || 'auto'} value={option.value}>{option.label}</option>)}
                </select>
              </div>
              <ToggleRow
                label="Corners"
                field="corners"
                value={cornersValue || 'auto'}
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'rounded', label: 'Rnd' },
                  { value: 'square', label: 'Sqr' },
                ]}
                onChange={(_field, value) => updateVisualOverride('corners', value === 'auto' ? undefined : value as MetricsConfig['corners'])}
              />
              <ToggleRow
                label="Border"
                field="border"
                value={borderValue || 'auto'}
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'on', label: 'On' },
                  { value: 'off', label: 'Off' },
                ]}
                onChange={(_field, value) => updateVisualOverride('border', value === 'auto' ? undefined : value === 'on')}
              />
              <ToggleRow
                label="Alignment"
                field="alignment"
                value={visualOverrides.alignment ?? 'auto'}
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'left', label: 'L' },
                  { value: 'center', label: 'C' },
                  { value: 'right', label: 'R' },
                ]}
                onChange={(_field, value) => updateVisualOverride('alignment', value === 'auto' ? undefined : value as MetricsConfig['alignment'])}
              />
              <ToggleRow
                label="Trend"
                field="trend"
                value={visualOverrides.trend ?? 'auto'}
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'arrow', label: 'Arrow' },
                  { value: 'pill', label: 'Pill' },
                ]}
                onChange={(_field, value) => updateVisualOverride('trend', value === 'auto' ? undefined : value as MetricsConfig['trend'])}
              />
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Card Color</div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Metric card color">
                  <button
                    type="button"
                    data-studio-specialist-color={STUDIO_SPECIALIST_FORMS ? 'auto' : undefined}
                    aria-label="Card color: Auto"
                    aria-pressed={cardColorIsAuto}
                    onClick={() => selectCardColor('auto')}
                    className={`h-6 w-6 rounded-full border border-gray-300 bg-gradient-to-br from-purple-400 via-blue-400 to-green-400 transition-all dark:border-slate-600 ${
                      cardColorIsAuto ? 'ring-2 ring-primary ring-offset-1' : 'hover:scale-110'
                    }`}
                    title="Auto"
                  />
                  <button
                    type="button"
                    data-studio-specialist-color={STUDIO_SPECIALIST_FORMS ? 'transparent' : undefined}
                    aria-label="Card color: Transparent"
                    aria-pressed={surfaceValue === 'transparent'}
                    onClick={() => selectCardColor('transparent')}
                    className={`h-6 w-6 rounded-full border border-slate-400 transition-all dark:border-slate-500 ${
                      surfaceValue === 'transparent' ? 'ring-2 ring-primary ring-offset-1' : 'hover:scale-110'
                    }`}
                    style={{
                      backgroundColor: 'transparent',
                      backgroundImage: 'linear-gradient(45deg, #cbd5e1 25%, transparent 25%), linear-gradient(-45deg, #cbd5e1 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #cbd5e1 75%), linear-gradient(-45deg, transparent 75%, #cbd5e1 75%)',
                      backgroundPosition: '0 0, 0 4px, 4px -4px, -4px 0',
                      backgroundSize: '8px 8px',
                    }}
                    title="Transparent"
                  />
                  {METRICS_CARD_COLOR_PRESETS.map(preset => (
                    <button
                      key={preset.name}
                      type="button"
                      data-studio-specialist-color={STUDIO_SPECIALIST_FORMS ? 'preset' : undefined}
                      aria-label={`Card color: ${preset.label}`}
                      aria-pressed={visualOverrides.color_variant === preset.name}
                      onClick={() => selectCardColor(preset.name)}
                      style={{ backgroundColor: surfaceValue === 'accent' ? preset.pastelHex : preset.hex }}
                      className={`h-6 w-6 rounded-full border border-gray-200 transition-all dark:border-slate-700 ${
                        visualOverrides.color_variant === preset.name
                          ? 'ring-2 ring-primary ring-offset-1'
                          : 'hover:scale-110'
                      }`}
                      title={preset.label}
                    />
                  ))}
                </div>
              </div>
              <p className="text-[9px] leading-4 text-slate-400">Selecting a color makes the surface Filled when needed. Transparent creates a clear card. Gradient remains an explicit Advanced override.</p>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Value" isOpen={showValue} onToggle={() => setShowValue(value => !value)}>
            {renderMetricTextControls('value')}
          </CollapsibleSection>

          <CollapsibleSection title="Label" isOpen={showLabel} onToggle={() => setShowLabel(value => !value)}>
            {renderMetricTextControls('label')}
          </CollapsibleSection>

          <CollapsibleSection title="Description" isOpen={showDescription} onToggle={() => setShowDescription(value => !value)}>
            {renderMetricTextControls('desc')}
          </CollapsibleSection>

          <CollapsibleSection title="Spacing & padding" isOpen={showSpacing} onToggle={() => setShowSpacing(value => !value)}>
            <div className="space-y-1.5">
              <p className="text-[9px] leading-4 text-slate-400">Per-card spacing is owned by Auto fit until Manual fit is selected.</p>
              <fieldset data-studio-specialist-part={STUDIO_SPECIALIST_FORMS ? 'metric-spacing' : undefined} disabled={!fitIsManual} className="grid grid-cols-3 gap-2 disabled:opacity-45">
                <OptionalNumberInput label="Card padding (px)" value={manualOverrides.padding_px} disabled={!fitIsManual} onChange={value => updateManualOverride('padding_px', value)} />
                <OptionalNumberInput label="Value gap (px)" value={manualOverrides.value_margin_bottom_px} disabled={!fitIsManual} onChange={value => updateManualOverride('value_margin_bottom_px', value)} />
                <OptionalNumberInput label="Label gap (px)" value={manualOverrides.label_margin_bottom_px} disabled={!fitIsManual} onChange={value => updateManualOverride('label_margin_bottom_px', value)} />
              </fieldset>
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Positioning" isOpen={showPositioning} onToggle={() => setShowPositioning(value => !value)}>
            <div className="space-y-2">
              <PositionPresets positionConfig={positionConfig} onChange={updatePositionConfig} elementType="METRICS" onAdvancedModified={() => setPositionModified(true)} />
              <ZIndexInput value={zIndex} onChange={setZIndex} onAdvancedModified={() => setPositionModified(true)} />
            </div>
          </CollapsibleSection>

          <CollapsibleSection title="Container Padding" isOpen={showPadding} onToggle={() => setShowPadding(value => !value)}>
            <div className="space-y-1.5">
              <p className="text-[9px] leading-4 text-slate-400">Adds outer padding around the generated Metrics element, independently of per-card fit.</p>
              <PaddingControl paddingConfig={paddingConfig} onChange={setPaddingConfig} onAdvancedModified={() => setPaddingModified(true)} />
            </div>
          </CollapsibleSection>
        </section>
      )}
    </div>
  )
}

MetricsForm.displayName = 'MetricsForm'
