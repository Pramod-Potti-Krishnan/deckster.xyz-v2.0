'use client'

import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { ShapeFormData, ShapeConfig, TextLabsShapeType, TextLabsPaddingConfig, TEXT_LABS_ELEMENT_DEFAULTS, GRID_CELL_SIZE } from '@/types/textlabs'
import { ElementContext, GenerationPanelDraft, MandatoryConfig, MandatoryFieldOption } from '../types'
import { CollapsibleSection } from '../shared/collapsible-section'
import { PaddingControl } from '../shared/padding-control'
import { ZIndexInput } from '../shared/z-index-input'
import { ThemeSourceSelector } from '../shared/theme-source-selector'
import { useThemeSourceState } from '../shared/use-theme-source-state'
import { useDeckThemePalette } from '@/hooks/use-deck-theme-palette'
import { resolveDraftThemeSource } from '@/lib/visual-form-draft'
import { STUDIO_EMPTY_PROMPT_GUARD_ENABLED } from '@/lib/studio-empty-prompt-guard'
import { shapePresetPromptHintConfig } from '@/lib/studio-shape-preset-prompt-hint'
import { STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED, isSentGroundValue, resolveSlideGroundHex, shapeTargetBackgroundField } from '@/lib/studio-shape-target-background'
import { parseTemplateSlotCatalog } from '@/lib/text-slot-catalog'
import {
  orderedManualFields,
  type ManualGeometryBox,
  type ManualGeometryField,
} from '@/lib/manual-geometry'
import './studio-shape-icon.css'

const STUDIO_VISUAL_FORMS = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
const isManualGeometryEnabled = () => process.env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED === 'true'
const isSimpleElementFormsEnabled = () => process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED === 'true'
const DEFAULTS = TEXT_LABS_ELEMENT_DEFAULTS.SHAPE
type ShapeOverrideField =
  | 'sides'
  | 'fill'
  | 'stroke'
  | 'strokeWidth'
  | 'opacity'
  | 'rotation'
  | 'size'
  | 'background'
  | 'position'
  | 'padding'

// Backend-aligned: Illustrator currently exposes 24 direct shape types plus custom.
const SHAPE_TYPE_GROUPS: { group: string; types: { value: TextLabsShapeType; label: string }[] }[] = [
  { group: 'Core', types: [
    { value: 'circle', label: 'Circle' },
    { value: 'ellipse', label: 'Ellipse' },
    { value: 'square', label: 'Square' },
    { value: 'rectangle', label: 'Rectangle' },
    { value: 'triangle', label: 'Triangle' },
  ] },
  { group: 'Polygons', types: [
    { value: 'pentagon', label: 'Pentagon' },
    { value: 'hexagon', label: 'Hexagon' },
    { value: 'heptagon', label: 'Heptagon' },
    { value: 'octagon', label: 'Octagon' },
    { value: 'polygon', label: 'N-sided Polygon' },
  ] },
  { group: 'Quadrilaterals', types: [
    { value: 'rhombus', label: 'Rhombus' },
    { value: 'parallelogram', label: 'Parallelogram' },
    { value: 'trapezoid', label: 'Trapezoid' },
    { value: 'kite', label: 'Kite' },
  ] },
  { group: 'Lines', types: [
    { value: 'line-horizontal', label: 'Horizontal Line' },
    { value: 'line-vertical', label: 'Vertical Line' },
    { value: 'line-diagonal', label: 'Diagonal Line' },
  ] },
  { group: 'Special', types: [
    { value: 'star', label: 'Star' },
    { value: 'cross', label: 'Cross' },
    { value: 'arrow', label: 'Arrow' },
    { value: 'doughnut', label: 'Doughnut' },
    { value: 'cloud', label: 'Cloud' },
    { value: 'heart', label: 'Heart' },
    { value: 'crescent', label: 'Crescent' },
    { value: 'custom', label: 'Custom' },
  ] },
]

const SHAPE_COLOR_PRESETS: MandatoryFieldOption[] = [
  { value: '#3B82F6', label: 'Blue', color: '#3B82F6' },
  { value: '#7C3AED', label: 'Purple', color: '#7C3AED' },
  { value: '#0D9488', label: 'Teal', color: '#0D9488' },
  { value: '#16A34A', label: 'Green', color: '#16A34A' },
  { value: '#EA580C', label: 'Orange', color: '#EA580C' },
  { value: '#334155', label: 'Slate', color: '#334155' },
]

/** Pixel to grid conversion */
function pxToGrid(px: number): number {
  return Math.max(0.2, Number((Math.round((px / GRID_CELL_SIZE) * 5) / 5).toFixed(1)))
}

/** Grid to pixel conversion */
function gridToPx(grid: number): number {
  return Math.round(grid * GRID_CELL_SIZE)
}

function snapGrid(value: number): number {
  return Number((Math.round(value * 5) / 5).toFixed(1))
}

function promptRequestsNoBorder(prompt: string): boolean {
  return /\b(?:no|without)\s+(?:a\s+)?(?:border|outline|stroke)\b/i.test(prompt)
}

export interface ShapeControlsDraft {
  count: number
  shapeType: TextLabsShapeType
  sides: number
  fillColor: string
  strokeColor: string
  strokeWidth: number
  opacity: number
  rotation: number
  size: 'small' | 'medium' | 'large'
  targetBackground: string
  advancedModified: boolean
  explicitFields: ShapeOverrideField[]
  zIndex: number
  themeSource: ReturnType<typeof useThemeSourceState>['themeSource']
  x: number
  y: number
  widthPx: number
  heightPx: number
  paddingConfig: TextLabsPaddingConfig
  showStyling: boolean
  showPosition: boolean
  showPadding: boolean
  geometryEdited: boolean
  geometryContext: ElementContext | null
}

interface ShapeFormProps {
  onSubmit: (formData: ShapeFormData) => void
  registerSubmit: (fn: () => void) => void
  isGenerating: boolean
  presentationId?: string | null
  elementContext?: ElementContext | null
  prompt: string
  showAdvanced: boolean
  registerMandatoryConfig: (config: MandatoryConfig | MandatoryConfig[]) => void
  initialDraft?: GenerationPanelDraft | null
  onDraftChange?: (draft: Partial<GenerationPanelDraft>) => void
  targetElementId?: string | null
  // J3-SHAPE-FILL-CONTRAST-FE (NEXT_PUBLIC_STUDIO_SHAPE_TARGET_BACKGROUND): read only with the flag on.
  slideIndex?: number
  getTemplateSlotCatalog?: (slideIndex: number) => Promise<unknown>
}

export function ShapeForm({ onSubmit, registerSubmit, isGenerating, presentationId, elementContext, prompt, showAdvanced, registerMandatoryConfig, initialDraft, onDraftChange, targetElementId, slideIndex, getTemplateSlotCatalog }: ShapeFormProps) {
  const simpleElementForms = isSimpleElementFormsEnabled()
  const controlsDraft = STUDIO_VISUAL_FORMS ? initialDraft?.shapeControls : null
  const initialFormData = initialDraft?.formData?.componentType === 'SHAPE'
    ? initialDraft.formData
    : null
  const initialConfig = initialFormData?.shapeConfig || {}
  const initialExplicitFields = new Set<ShapeOverrideField>([
    ...('sides' in initialConfig ? ['sides' as const] : []),
    ...('fill_color' in initialConfig ? ['fill' as const] : []),
    ...('stroke_color' in initialConfig ? ['stroke' as const] : []),
    ...('stroke_width' in initialConfig ? ['strokeWidth' as const] : []),
    ...('opacity' in initialConfig ? ['opacity' as const] : []),
    ...('rotation' in initialConfig ? ['rotation' as const] : []),
    ...('size' in initialConfig ? ['size' as const] : []),
    // With the flag on, a hex target_background is the slide ground Studio itself sent last time (see handleSubmit), not a Background the user set.
    ...('target_background' in initialConfig && !(STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED && isSentGroundValue(initialConfig.target_background)) ? ['background' as const] : []),
  ])
  const [count, setCount] = useState(simpleElementForms ? 1 : (controlsDraft?.count ?? initialFormData?.count ?? 1))
  const effectiveCount = simpleElementForms ? 1 : count
  const [shapeType, setShapeType] = useState<TextLabsShapeType>(controlsDraft?.shapeType ?? (initialConfig.shape_type || 'custom'))
  const [sides, setSides] = useState(controlsDraft?.sides ?? (initialConfig.sides || 6))
  const [fillColor, setFillColor] = useState(controlsDraft?.fillColor ?? (initialConfig.fill_color || '#3B82F6'))
  const [strokeColor, setStrokeColor] = useState(controlsDraft?.strokeColor ?? (initialConfig.stroke_color || '#1E40AF'))
  const [strokeWidth, setStrokeWidth] = useState(controlsDraft?.strokeWidth ?? initialConfig.stroke_width ?? 2)
  const [opacity, setOpacity] = useState(controlsDraft?.opacity ?? initialConfig.opacity ?? 1.0)
  const [rotation, setRotation] = useState(controlsDraft?.rotation ?? initialConfig.rotation ?? 0)
  const [size, setSize] = useState<'small' | 'medium' | 'large'>(controlsDraft?.size ?? (initialConfig.size || 'medium'))
  const [targetBackground, setTargetBackground] = useState(controlsDraft?.targetBackground ?? ((STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED && isSentGroundValue(initialConfig.target_background) ? '' : initialConfig.target_background) || 'light'))
  const [advancedModified, setAdvancedModified] = useState(controlsDraft?.advancedModified ?? Boolean(initialFormData?.advancedModified))
  const [explicitFields, setExplicitFields] = useState<Set<ShapeOverrideField>>(() => controlsDraft ? new Set(controlsDraft.explicitFields) : initialExplicitFields)
  const [zIndex, setZIndex] = useState(controlsDraft?.zIndex ?? initialFormData?.z_index ?? DEFAULTS.zIndex)
  const { themeSource, updateThemeSource, useDeckTheme, themeOverrides } = useThemeSourceState(
    presentationId,
    controlsDraft?.themeSource ?? (initialFormData ? resolveDraftThemeSource(presentationId, initialFormData) : null),
  )
  const { tokens: themeTokens, cssVars: deckCssVars } = useDeckThemePalette(presentationId)

  // J3-SHAPE-FILL-CONTRAST-FE (flag off: no read, groundHex stays null): the canvas type of the slide this shape lands on, from the viewer's
  // existing getTemplateSlotCatalog; with the deck's css_variables it gives the slide ground (lib/studio-shape-target-background.ts).
  const [slideCanvasType, setSlideCanvasType] = useState<string | null>(null)
  useEffect(() => {
    if (!STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED) return
    setSlideCanvasType(null)
    if (!getTemplateSlotCatalog || typeof slideIndex !== 'number') return
    let cancelled = false
    void Promise.resolve()
      .then(() => getTemplateSlotCatalog(slideIndex))
      .then(response => { if (!cancelled) setSlideCanvasType(parseTemplateSlotCatalog(response).canvas_type ?? null) })
      .catch(() => { if (!cancelled) setSlideCanvasType(null) })
    return () => { cancelled = true }
  }, [getTemplateSlotCatalog, slideIndex])
  const groundHex = STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED ? resolveSlideGroundHex(slideCanvasType, deckCssVars) : null

  // Pixel-based position (primary)
  const [x, setX] = useState(controlsDraft?.x ?? initialConfig.x ?? 60)       // px, 0-1919
  const [y, setY] = useState(controlsDraft?.y ?? initialConfig.y ?? 180)      // px, 0-1079
  const [widthPx, setWidthPx] = useState(controlsDraft?.widthPx ?? initialConfig.width_px ?? gridToPx(DEFAULTS.width))  // px, 1-1920
  const [heightPx, setHeightPx] = useState(controlsDraft?.heightPx ?? initialConfig.height_px ?? gridToPx(DEFAULTS.height)) // px, 1-1080

  const [geometryEdited, setGeometryEdited] = useState(controlsDraft?.geometryEdited ?? false)
  const [editedFields, setEditedFields] = useState<ManualGeometryField[]>([])
  const editedFieldsRef = useRef<ManualGeometryField[]>([])
  const geometryContextRef = useRef<ElementContext | null>(controlsDraft?.geometryContext ?? null)
  const openingPositionRef = useRef<ManualGeometryBox | null>(elementContext ? {
    start_col: elementContext.startCol,
    start_row: elementContext.startRow,
    position_width: elementContext.width,
    position_height: elementContext.height,
    auto_position: false,
  } : null)
  const currentTargetId = targetElementId ?? elementContext?.elementId ?? null
  const currentSlideIndex = typeof elementContext?.slideIndex === 'number' ? elementContext.slideIndex : null
  const previousTargetIdRef = useRef<string | null | undefined>(targetElementId)
  const previousTargetRef = useRef<{ elementId: string | null; slideIndex: number | null }>({
    elementId: currentTargetId,
    slideIndex: currentSlideIndex,
  })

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

  // Initialize from canvas context (grid→pixel)
  useEffect(() => {
    const manualEnabled = isManualGeometryEnabled()
    const prevTarget = previousTargetRef.current
    const idChanged = previousTargetIdRef.current !== targetElementId
      || (prevTarget.elementId !== null && currentTargetId !== null && prevTarget.elementId !== currentTargetId)
      || (prevTarget.elementId !== null && currentTargetId === null)
    const slideChanged = prevTarget.slideIndex !== null && currentSlideIndex !== null && prevTarget.slideIndex !== currentSlideIndex
    const targetChanged = manualEnabled && (idChanged || slideChanged)
    if (manualEnabled) {
      previousTargetIdRef.current = targetElementId
      previousTargetRef.current = {
        elementId: currentTargetId ?? (targetChanged ? null : prevTarget.elementId),
        slideIndex: currentSlideIndex ?? (targetChanged ? null : prevTarget.slideIndex),
      }
    }
    if (targetChanged) {
      setGeometryEdited(false)
      clearManualGeometryTracking(elementContext)
    }
    if (elementContext) {
      if (STUDIO_VISUAL_FORMS || manualEnabled) {
        if (targetElementId && elementContext.elementId && targetElementId !== elementContext.elementId) return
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
          if (!editedSet.has('start_col')) setX((elementContext.startCol - 1) * GRID_CELL_SIZE)
          if (!editedSet.has('start_row')) setY((elementContext.startRow - 1) * GRID_CELL_SIZE)
          if (!editedSet.has('position_width')) setWidthPx(elementContext.width * GRID_CELL_SIZE)
          if (!editedSet.has('position_height')) setHeightPx(elementContext.height * GRID_CELL_SIZE)
          return
        }
        setGeometryEdited(false)
        if (manualEnabled) clearManualGeometryTracking(elementContext)
      }
      setX((elementContext.startCol - 1) * GRID_CELL_SIZE)
      setY((elementContext.startRow - 1) * GRID_CELL_SIZE)
      setWidthPx(elementContext.width * GRID_CELL_SIZE)
      setHeightPx(elementContext.height * GRID_CELL_SIZE)
    }
  }, [clearManualGeometryTracking, currentSlideIndex, currentTargetId, elementContext, STUDIO_VISUAL_FORMS || isManualGeometryEnabled() ? targetElementId : null])

  // Padding
  const [paddingConfig, setPaddingConfig] = useState<TextLabsPaddingConfig>(controlsDraft?.paddingConfig ?? initialFormData?.paddingConfig ?? {
    top: 0, right: 0, bottom: 0, left: 0,
  })
  const [showStyling, setShowStyling] = useState(controlsDraft?.showStyling ?? false)
  const [showPosition, setShowPosition] = useState(controlsDraft?.showPosition ?? false)
  const [showPadding, setShowPadding] = useState(controlsDraft?.showPadding ?? false)

  const markExplicit = useCallback((...fields: ShapeOverrideField[]) => {
    if ((STUDIO_VISUAL_FORMS || isManualGeometryEnabled()) && fields.includes('position')) setGeometryEdited(true)
    setExplicitFields(previous => {
      const next = new Set(previous)
      fields.forEach(field => next.add(field))
      return next
    })
    setAdvancedModified(true)
  }, [])

  const clearExplicit = useCallback((field: ShapeOverrideField) => {
    setExplicitFields(previous => {
      const next = new Set(previous)
      next.delete(field)
      return next
    })
  }, [])

  const resetToAuto = useCallback(() => {
    if (STUDIO_VISUAL_FORMS || isManualGeometryEnabled()) setGeometryEdited(false)
    if (isManualGeometryEnabled()) clearManualGeometryTracking(elementContext)
    setCount(1)
    setSides(6)
    setFillColor('#3B82F6')
    setStrokeColor('#1E40AF')
    setStrokeWidth(2)
    setOpacity(1)
    setRotation(0)
    setSize('medium')
    setTargetBackground('light')
    setX(elementContext ? (elementContext.startCol - 1) * GRID_CELL_SIZE : 60)
    setY(elementContext ? (elementContext.startRow - 1) * GRID_CELL_SIZE : 180)
    setWidthPx(gridToPx(elementContext?.width ?? DEFAULTS.width))
    setHeightPx(gridToPx(elementContext?.height ?? DEFAULTS.height))
    setPaddingConfig({ top: 0, right: 0, bottom: 0, left: 0 })
    setZIndex(DEFAULTS.zIndex)
    updateThemeSource({ mode: presentationId ? 'deck' : 'none', overrides: null })
    setExplicitFields(new Set())
    setAdvancedModified(false)
  }, [elementContext, presentationId, updateThemeSource])

  // Derived grid values (for display and API)
  const gridW = pxToGrid(widthPx)
  const gridH = pxToGrid(heightPx)
  const startCol = Math.max(1, snapGrid(x / GRID_CELL_SIZE + 1))
  const startRow = Math.max(1, snapGrid(y / GRID_CELL_SIZE + 1))
  const noBorderFromPrompt = promptRequestsNoBorder(prompt)

  // Register mandatory config — Shape Type
  const shapeLabel = SHAPE_TYPE_GROUPS.flatMap(group => group.types).find(t => t.value === shapeType)?.label || 'Custom'
  const colorOptions = useMemo(() => {
    const options: MandatoryFieldOption[] = [
      ...themeTokens.map(token => ({
        value: token.color,
        label: token.label,
        color: token.color,
      })),
      ...SHAPE_COLOR_PRESETS,
    ]
    const seen = new Set<string>()
    return options.filter(option => {
      const key = option.value.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }, [themeTokens])

  useEffect(() => {
    const colorLabel = (field: 'fill' | 'stroke', color: string) => {
      if (field === 'stroke' && (
        (explicitFields.has('strokeWidth') && strokeWidth === 0)
        || (!explicitFields.has('stroke') && noBorderFromPrompt)
      )) return 'None'
      if (!explicitFields.has(field)) return 'Auto (deck)'
      if (color === 'none') return 'None'
      return colorOptions.find(option => option.value.toLowerCase() === color.toLowerCase())?.label || 'Custom'
    }
    const colorConfig = (
      field: 'fill' | 'stroke',
      label: 'Fill' | 'Border',
      color: string,
      setColor: (value: string) => void,
    ): MandatoryConfig => {
      const selectedLabel = colorLabel(field, color)
      const isNone = selectedLabel === 'None'
      const options: MandatoryFieldOption[] = field === 'stroke'
        ? [
            { value: 'theme', label: 'Auto (deck)' },
            { value: 'none', label: 'None' },
            ...colorOptions,
          ]
        : [
            { value: 'theme', label: 'Auto (deck)' },
            ...colorOptions,
            { value: 'none', label: 'None / Transparent' },
          ]
      return {
        fieldLabel: `${label} color`,
        displayLabel: `${label}: ${selectedLabel}`,
        selectedValue: isNone ? 'none' : explicitFields.has(field) ? color : 'theme',
        options,
        onChange: (value) => {
          if (value === 'theme') {
            clearExplicit(field)
            if (field === 'stroke') {
              clearExplicit('strokeWidth')
              setStrokeWidth(2)
            }
            return
          }
          if (value === 'none') {
            if (field === 'stroke') {
              clearExplicit('stroke')
              setStrokeWidth(0)
              markExplicit('strokeWidth')
            } else {
              setColor('none')
              markExplicit(field)
            }
            return
          }
          setColor(value)
          if (field === 'stroke' && strokeWidth === 0) {
            setStrokeWidth(2)
            markExplicit(field, 'strokeWidth')
          } else {
            markExplicit(field)
          }
        },
      }
    }

    registerMandatoryConfig([
      {
        fieldLabel: 'Shape',
        displayLabel: shapeLabel,
        selectedValue: shapeType,
        optionGroups: SHAPE_TYPE_GROUPS.map(group => ({
          group: group.group,
          options: group.types.map(t => ({ value: t.value, label: t.label })),
        })),
        onChange: (value) => { setShapeType(value as TextLabsShapeType) },
        promptPlaceholder: shapeType === 'custom' ? 'e.g., three concentric circles' : 'e.g., a red star',
        // J3-EMPTY-PROMPT-GUARD (flag off: never set): a preset shape sends no prompt (shape_config.prompt is null); only Custom reads it.
        ...(STUDIO_EMPTY_PROMPT_GUARD_ENABLED && shapeType !== 'custom' ? { promptOptional: true } : {}),
        // PASS2B J3-09 (NEXT_PUBLIC_STUDIO_SHAPE_PRESET_PROMPT_HINT, flag off: never set): the panel's prompt box takes no text for a preset and says why.
        ...shapePresetPromptHintConfig(shapeType),
      },
      colorConfig('fill', 'Fill', fillColor, setFillColor),
      colorConfig('stroke', 'Border', strokeColor, setStrokeColor),
    ])
  }, [
    clearExplicit,
    colorOptions,
    explicitFields,
    fillColor,
    markExplicit,
    registerMandatoryConfig,
    shapeLabel,
    shapeType,
    strokeColor,
    strokeWidth,
    noBorderFromPrompt,
  ])

  useEffect(() => {
    if (!STUDIO_VISUAL_FORMS || !onDraftChange) return
    onDraftChange({
      prompt, showAdvanced,
      shapeControls: {
        count: effectiveCount, shapeType, sides, fillColor, strokeColor, strokeWidth, opacity, rotation,
        size, targetBackground, advancedModified, explicitFields: [...explicitFields], zIndex,
        themeSource, x, y, widthPx, heightPx, paddingConfig, showStyling, showPosition, showPadding,
        geometryEdited, geometryContext: geometryContextRef.current,
      },
    })
  }, [onDraftChange, prompt, showAdvanced, effectiveCount, shapeType, sides, fillColor, strokeColor,
    strokeWidth, opacity, rotation, size, targetBackground, advancedModified, explicitFields,
    zIndex, themeSource, x, y, widthPx, heightPx, paddingConfig, showStyling, showPosition,
    showPadding, geometryEdited, elementContext])

  const handleSubmit = useCallback(() => {
    const isCustom = shapeType === 'custom'
    const defaultPrompt = isCustom ? 'custom shape' : `blue ${shapeType}`

    const effectiveNoBorder = (
      (explicitFields.has('strokeWidth') && strokeWidth === 0)
      || (!explicitFields.has('stroke') && noBorderFromPrompt)
    )
    const shapeConfig: Partial<ShapeConfig> = {
      shape_type: isCustom ? null : shapeType,
      prompt: isCustom ? (prompt || null) : null,
      ...(shapeType === 'polygon' && explicitFields.has('sides') ? { sides } : {}),
      ...(explicitFields.has('fill') ? { fill_color: fillColor } : {}),
      ...(explicitFields.has('stroke') ? { stroke_color: strokeColor } : {}),
      ...(effectiveNoBorder
        ? { stroke_width: 0 }
        : explicitFields.has('strokeWidth') ? { stroke_width: strokeWidth } : {}),
      ...(explicitFields.has('opacity') ? { opacity } : {}),
      ...(explicitFields.has('rotation') ? { rotation } : {}),
      ...(explicitFields.has('size') ? { size } : {}),
      ...(explicitFields.has('background') ? { target_background: targetBackground } : {}),
      // J3-SHAPE-FILL-CONTRAST-FE (flag off: {}): Fill Auto and Background untouched -> the slide's own ground, so Text Labs can pick a visible fill.
      ...shapeTargetBackgroundField({ enabled: STUDIO_SHAPE_TARGET_BACKGROUND_ENABLED, fillExplicit: explicitFields.has('fill'), backgroundExplicit: explicitFields.has('background'), groundHex }),
      x: Math.round(x),
      y: Math.round(y),
      width_px: Math.round(widthPx),
      height_px: Math.round(heightPx),
      start_col: startCol,
      start_row: startRow,
      position_width: gridW,
      position_height: gridH,
    }
    const needsDeckTheme = useDeckTheme && (
      !explicitFields.has('fill')
      || (!effectiveNoBorder && !explicitFields.has('stroke'))
    )

    const formData: ShapeFormData = {
      componentType: 'SHAPE',
      prompt: prompt || defaultPrompt,
      count: effectiveCount,
      layout: 'horizontal',
      advancedModified,
      z_index: zIndex,
      presentationId,
      useDeckTheme: needsDeckTheme,
      themeOverrides: needsDeckTheme ? themeOverrides : null,
      shapeConfig,
      positionConfig: {
        start_col: startCol,
        start_row: startRow,
        position_width: gridW,
        position_height: gridH,
        auto_position: false,
      },
      ...(isManualGeometryEnabled() && geometryEdited && editedFieldsRef.current.length > 0 ? {
        uiManualPosition: {
          start_col: x < 0 ? snapGrid(x / GRID_CELL_SIZE + 1) : startCol,
          start_row: y < 0 ? snapGrid(y / GRID_CELL_SIZE + 1) : startRow,
          position_width: widthPx <= 0 ? snapGrid(widthPx / GRID_CELL_SIZE) : gridW,
          position_height: heightPx <= 0 ? snapGrid(heightPx / GRID_CELL_SIZE) : gridH,
          auto_position: false,
        },
        uiManualGeometry: {
          targetElementId: targetElementId ?? elementContext?.elementId ?? null,
          targetSlideIndex: typeof elementContext?.slideIndex === 'number' ? elementContext.slideIndex : (typeof slideIndex === 'number' ? slideIndex : null),
          openingPosition: openingPositionRef.current ?? {
            start_col: elementContext?.startCol ?? startCol,
            start_row: elementContext?.startRow ?? startRow,
            position_width: elementContext?.width ?? gridW,
            position_height: elementContext?.height ?? gridH,
            auto_position: false,
          },
          editedFields: orderedManualFields(editedFieldsRef.current),
        },
      } : {}),
      paddingConfig,
    }
    onSubmit(formData)
  }, [prompt, effectiveCount, shapeType, sides, fillColor, strokeColor, strokeWidth, opacity, rotation, size, targetBackground, x, y, widthPx, heightPx, startCol, startRow, gridW, gridH, explicitFields, advancedModified, zIndex, presentationId, useDeckTheme, themeOverrides, paddingConfig, geometryEdited, editedFields, targetElementId, elementContext, slideIndex, onSubmit, noBorderFromPrompt, groundHex])

  useEffect(() => {
    registerSubmit(handleSubmit)
  }, [registerSubmit, handleSubmit])

  return (
    <div data-studio-v4-shell={STUDIO_VISUAL_FORMS ? 'true' : undefined} data-studio-visual-form={STUDIO_VISUAL_FORMS ? 'shape' : undefined} className="space-y-2.5">
      {showAdvanced && (<>
      <div data-studio-visual-summary={STUDIO_VISUAL_FORMS ? 'true' : undefined} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 dark:border-slate-700 dark:bg-slate-800/60">
        <div>
          <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">Automatic details</div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400">Only changed fields override Illustrator defaults.</div>
        </div>
        <button type="button" onClick={resetToAuto} disabled={explicitFields.size === 0 && !advancedModified}
          className="rounded-md border border-slate-300 px-2 py-1 text-[10px] text-slate-600 disabled:opacity-40 dark:border-slate-600 dark:text-slate-300">
          Reset to Auto
        </button>
      </div>
      {/* Section 1: Styling */}
      <CollapsibleSection title="Styling" isOpen={showStyling} onToggle={() => setShowStyling(!showStyling)}>
        <div className="space-y-2">
          <ThemeSourceSelector
            presentationId={presentationId}
            value={themeSource}
            onChange={selection => {
              updateThemeSource(selection)
              setAdvancedModified(true)
            }}
          />

          <div data-studio-visual-pair={STUDIO_VISUAL_FORMS ? 'true' : undefined} className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Fill</label>
              <input
                type="color"
                aria-label={STUDIO_VISUAL_FORMS ? 'Fill' : undefined}
                value={fillColor === 'none' ? '#000000' : fillColor}
                onChange={(e) => { setFillColor(e.target.value); markExplicit('fill') }}
                className="h-7 w-full rounded border border-gray-300 dark:border-slate-600 cursor-pointer"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Border Color</label>
              <input
                type="color"
                aria-label={STUDIO_VISUAL_FORMS ? 'Border Color' : undefined}
                value={strokeColor === 'none' ? '#000000' : strokeColor}
                onChange={(e) => { setStrokeColor(e.target.value); markExplicit('stroke') }}
                className="h-7 w-full rounded border border-gray-300 dark:border-slate-600 cursor-pointer"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Stroke Width</label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={10}
                aria-label={STUDIO_VISUAL_FORMS ? 'Stroke Width' : undefined}
                aria-valuetext={STUDIO_VISUAL_FORMS ? `${strokeWidth} pixels` : undefined}
                value={strokeWidth}
                onChange={(e) => { setStrokeWidth(Number(e.target.value)); markExplicit('strokeWidth') }}
                className="flex-1"
                style={{ accentColor: 'hsl(var(--primary))' }}
              />
              <span className="text-xs text-gray-400 dark:text-slate-500 w-8 text-right">{strokeWidth}px</span>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Target Background</label>
            <select
              aria-label={STUDIO_VISUAL_FORMS ? 'Target Background' : undefined}
              value={targetBackground}
              onChange={(e) => { setTargetBackground(e.target.value); markExplicit('background') }}
              className="w-full px-2 py-1 rounded-md bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Opacity</label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                aria-label={STUDIO_VISUAL_FORMS ? 'Opacity' : undefined}
                aria-valuetext={STUDIO_VISUAL_FORMS ? `${Math.round(opacity * 100)} percent` : undefined}
                value={Math.round(opacity * 100)}
                onChange={(e) => { setOpacity(Number(e.target.value) / 100); markExplicit('opacity') }}
                className="flex-1"
                style={{ accentColor: 'hsl(var(--primary))' }}
              />
              <span className="text-xs text-gray-400 dark:text-slate-500 w-8 text-right">{Math.round(opacity * 100)}%</span>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Rotation</label>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={359}
                aria-label={STUDIO_VISUAL_FORMS ? 'Rotation' : undefined}
                aria-valuetext={STUDIO_VISUAL_FORMS ? `${rotation} degrees` : undefined}
                value={rotation}
                onChange={(e) => { setRotation(Number(e.target.value)); markExplicit('rotation') }}
                className="flex-1"
                style={{ accentColor: 'hsl(var(--primary))' }}
              />
              <span className="text-xs text-gray-400 dark:text-slate-500 w-10 text-right">{rotation}&deg;</span>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Size</label>
            <div data-studio-visual-size={STUDIO_VISUAL_FORMS ? 'true' : undefined} role={STUDIO_VISUAL_FORMS ? 'group' : undefined} aria-label={STUDIO_VISUAL_FORMS ? 'Size' : undefined} className="flex gap-1">
              {(['small', 'medium', 'large'] as const).map(s => (
                <button
                  key={s}
                  aria-pressed={STUDIO_VISUAL_FORMS ? size === s : undefined}
                  onClick={() => {
                    setSize(s)
                    // Size preset drives the shape's width/height (square-ish grid boxes).
                    const cells = s === 'small' ? 3 : s === 'large' ? 8 : 5
                    setWidthPx(gridToPx(cells))
                    setHeightPx(gridToPx(cells))
                    if (isManualGeometryEnabled()) recordEditedFields('position_width', 'position_height')
                    markExplicit('size', 'position')
                  }}
                  className={`flex-1 px-2 py-1 rounded text-xs font-medium capitalize transition-colors ${
                    size === s
                      ? 'bg-primary text-white border border-primary'
                      : 'bg-gray-100 dark:bg-slate-700 text-gray-400 dark:text-slate-500 border border-gray-300 dark:border-slate-600 hover:bg-gray-200 dark:hover:bg-slate-700 dark:bg-slate-700'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Count */}
          {!simpleElementForms && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Count</label>
              <select
                aria-label={STUDIO_VISUAL_FORMS ? 'Count' : undefined}
                value={count}
                onChange={(e) => { setCount(Number(e.target.value)); setAdvancedModified(true) }}
                className="w-full px-2 py-1 rounded-md bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {[1, 2, 3, 4, 5, 6].map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
          )}

          {/* Polygon Sides (conditional) */}
          {shapeType === 'polygon' && (
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-gray-600 dark:text-slate-300">Number of Sides</label>
              <select
                aria-label={STUDIO_VISUAL_FORMS ? 'Number of Sides' : undefined}
                value={sides}
                onChange={(e) => { setSides(Number(e.target.value)); markExplicit('sides') }}
                className="w-full px-2 py-1 rounded-md bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {Array.from({ length: 10 }, (_, i) => i + 3).map(n => (
                  <option key={n} value={n}>{n} sides</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {/* Section 2: Position */}
      <CollapsibleSection title="Position" isOpen={showPosition} onToggle={() => setShowPosition(!showPosition)}>
        <div className="space-y-2">
          <div data-studio-visual-pair={STUDIO_VISUAL_FORMS ? 'true' : undefined} className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">X (px)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'X (px)' : undefined}
                value={x}
                min={0}
                max={1919}
                onChange={(e) => { setX(Number(e.target.value)); if (isManualGeometryEnabled()) recordEditedFields('start_col'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Y (px)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Y (px)' : undefined}
                value={y}
                min={0}
                max={1079}
                onChange={(e) => { setY(Number(e.target.value)); if (isManualGeometryEnabled()) recordEditedFields('start_row'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Width (px)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Width (px)' : undefined}
                value={widthPx}
                min={1}
                max={1920}
                onChange={(e) => { setWidthPx(Number(e.target.value)); if (isManualGeometryEnabled()) recordEditedFields('position_width'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Height (px)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Height (px)' : undefined}
                value={heightPx}
                min={1}
                max={1080}
                onChange={(e) => { setHeightPx(Number(e.target.value)); if (isManualGeometryEnabled()) recordEditedFields('position_height'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Grid inputs (bidirectional sync with pixel) */}
          <div data-studio-visual-pair={STUDIO_VISUAL_FORMS ? 'true' : undefined} className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Col (grid)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Col (grid)' : undefined}
                value={startCol}
                min={1}
                max={32}
                step={0.2}
                onChange={(e) => { setX((Number(e.target.value) - 1) * GRID_CELL_SIZE); if (isManualGeometryEnabled()) recordEditedFields('start_col'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Row (grid)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Row (grid)' : undefined}
                value={startRow}
                min={1}
                max={18}
                step={0.2}
                onChange={(e) => { setY((Number(e.target.value) - 1) * GRID_CELL_SIZE); if (isManualGeometryEnabled()) recordEditedFields('start_row'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Width (grid)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Width (grid)' : undefined}
                value={gridW}
                min={0.2}
                max={32}
                step={0.2}
                onChange={(e) => { setWidthPx(Number(e.target.value) * GRID_CELL_SIZE); if (isManualGeometryEnabled()) recordEditedFields('position_width'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-gray-400 dark:text-slate-500">Height (grid)</label>
              <input
                type="number"
                aria-label={STUDIO_VISUAL_FORMS ? 'Height (grid)' : undefined}
                value={gridH}
                min={0.2}
                max={18}
                step={0.2}
                onChange={(e) => { setHeightPx(Number(e.target.value) * GRID_CELL_SIZE); if (isManualGeometryEnabled()) recordEditedFields('position_height'); markExplicit('position') }}
                className="w-full px-2 py-1 rounded bg-gray-50 dark:bg-slate-800 border border-gray-300 dark:border-slate-600 text-xs text-gray-900 dark:text-slate-100"
              />
            </div>
          </div>

          <ZIndexInput
            value={zIndex}
            onChange={setZIndex}
            onAdvancedModified={() => setAdvancedModified(true)}
          />
        </div>
      </CollapsibleSection>

      {/* Section 3: Container Padding */}
      <CollapsibleSection title="Container Padding" isOpen={showPadding} onToggle={() => setShowPadding(!showPadding)}>
        <PaddingControl
          paddingConfig={paddingConfig}
          onChange={setPaddingConfig}
          onAdvancedModified={() => markExplicit('padding')}
        />
      </CollapsibleSection>
      </>)}
    </div>
  )
}

ShapeForm.displayName = 'ShapeForm'
