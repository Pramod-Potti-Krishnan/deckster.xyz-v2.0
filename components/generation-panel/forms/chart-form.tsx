'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ChartConfig,
  ChartDataSourceMode,
  ChartFormData,
  ChartLegendMode,
  ChartMetadataMode,
  ChartOperationMode,
  POSITION_PRESETS,
  TextLabsChartType,
  TextLabsPositionConfig,
  TEXT_LABS_ELEMENT_DEFAULTS,
} from '@/types/textlabs'
import {
  buildChartPanelGenerationConfig,
  chartAxisInputMode,
  chartDataTemplate,
  parseChartDataJson,
  resolveChartPanelDraft,
  resolveChartDataUpdateMode,
  resolveChartSubmissionAxisLabels,
  resolveChartTitleOverride,
} from '@/lib/chart-data-contract'
import { ElementContext, GenerationPanelDraft, MandatoryConfig } from '../types'
import { resolveDraftThemeSource } from '@/lib/visual-form-draft'
import { STUDIO_EMPTY_PROMPT_GUARD_ENABLED } from '@/lib/studio-empty-prompt-guard'
import { ToggleRow } from '../shared/toggle-row'
import { CollapsibleSection } from '../shared/collapsible-section'
import { PositionPresets } from '../shared/position-presets'
import { ZIndexInput } from '../shared/z-index-input'
import { ThemeSourceSelector } from '../shared/theme-source-selector'
import { useThemeSourceState } from '../shared/use-theme-source-state'
import {
  detectEditedPositionFields,
  orderedManualFields,
  type ManualGeometryBox,
  type ManualGeometryField,
} from '@/lib/manual-geometry'
import './studio-chart-diagram.css'

const DEFAULTS = TEXT_LABS_ELEMENT_DEFAULTS.CHART
const STUDIO_SPECIALIST_FORMS = process.env.NEXT_PUBLIC_STUDIO_V4_SHELL === 'true'
const isManualGeometryEnabled = () => process.env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED === 'true'
const isSimpleElementFormsEnabled = () => process.env.NEXT_PUBLIC_STUDIO_SIMPLE_ELEMENT_FORMS_ENABLED === 'true'

export const CHART_TYPE_GROUPS: { group: string; types: { value: TextLabsChartType; label: string }[] }[] = [
  { group: 'Recommended', types: [{ value: 'auto', label: 'Auto' }] },
  {
    group: 'Basic',
    types: [
      { value: 'line', label: 'Line Chart' },
      { value: 'bar_vertical', label: 'Vertical Bar' },
      { value: 'bar_horizontal', label: 'Horizontal Bar' },
      { value: 'pie', label: 'Pie Chart' },
      { value: 'doughnut', label: 'Doughnut Chart' },
    ],
  },
  {
    group: 'Correlation',
    types: [
      { value: 'scatter', label: 'Scatter Plot' },
      { value: 'bubble', label: 'Bubble Chart' },
    ],
  },
  {
    group: 'Radial',
    types: [
      { value: 'polar_area', label: 'Polar Area' },
      { value: 'radar', label: 'Radar Chart' },
    ],
  },
  {
    group: 'Time Series',
    types: [
      { value: 'area', label: 'Area Chart' },
      { value: 'area_stacked', label: 'Stacked Area' },
    ],
  },
  {
    group: 'Comparison',
    types: [
      { value: 'bar_grouped', label: 'Grouped Bar' },
      { value: 'bar_stacked', label: 'Stacked Bar' },
    ],
  },
  {
    group: 'Financial',
    types: [
      { value: 'waterfall', label: 'Waterfall Chart' },
    ],
  },
]

const MULTI_SERIES_TYPES: TextLabsChartType[] = ['bar_grouped', 'bar_stacked', 'area_stacked']

interface ChartFormProps {
  onSubmit: (formData: ChartFormData) => void
  registerSubmit: (fn: () => void) => void
  isGenerating: boolean
  presentationId?: string | null
  elementContext?: ElementContext | null
  prompt: string
  showAdvanced: boolean
  registerMandatoryConfig: (config: MandatoryConfig | MandatoryConfig[] | null) => void
  initialDraft?: GenerationPanelDraft | null
  onDraftChange?: (draft: Partial<GenerationPanelDraft>) => void
  panelMode: 'generate' | 'edit' | 'refine'
}

export function ChartForm({
  onSubmit,
  registerSubmit,
  isGenerating,
  presentationId,
  elementContext,
  prompt,
  showAdvanced,
  registerMandatoryConfig,
  initialDraft,
  onDraftChange,
  panelMode,
}: ChartFormProps) {
  const simpleElementForms = isSimpleElementFormsEnabled()
  const initialFormData = initialDraft?.formData?.componentType === 'CHART'
    ? initialDraft.formData
    : null
  const [initialState] = useState(() => resolveChartPanelDraft(initialFormData))
  const [initialPrompt] = useState(() => initialFormData?.prompt ?? '')
  const [preservedChartConfig] = useState(() => initialState.preservedChartConfig)
  const [operationMode, setOperationMode] = useState<ChartOperationMode>(() => (
    panelMode === 'refine' ? 'refine' : 'recreate'
  ))
  const [chartType, setChartType] = useState<TextLabsChartType>(initialState.chartType)
  const [dataSource, setDataSource] = useState<ChartDataSourceMode>(initialState.dataSource)
  const [legendMode, setLegendMode] = useState<ChartLegendMode>(initialState.legendMode)
  const [customDataInput, setCustomDataInput] = useState(initialState.customDataInput)
  const [dataError, setDataError] = useState<string | null>(null)
  const [titleMode, setTitleMode] = useState<ChartMetadataMode>(initialState.titleMode)
  const [chartTitle, setChartTitle] = useState(initialState.chartTitle)
  const [titleError, setTitleError] = useState<string | null>(null)
  const [axisLabelMode, setAxisLabelMode] = useState<ChartMetadataMode>(initialState.axisLabelMode)
  const [axisError, setAxisError] = useState<string | null>(null)
  const [xAxisLabel, setXAxisLabel] = useState(initialState.xAxisLabel)
  const [yAxisLabel, setYAxisLabel] = useState(initialState.yAxisLabel)
  const [includeInsights, setIncludeInsights] = useState(simpleElementForms ? false : initialState.includeInsights)
  const effectiveIncludeInsights = simpleElementForms ? false : includeInsights
  const [seriesNamesInput, setSeriesNamesInput] = useState(initialState.seriesNamesInput)
  const [advancedModified, setAdvancedModified] = useState(initialState.advancedModified)
  const [zIndex, setZIndex] = useState(initialState.zIndex ?? DEFAULTS.zIndex)
  const [showOptions, setShowOptions] = useState(STUDIO_SPECIALIST_FORMS ? initialDraft?.chartSections?.options ?? false : false)
  const [showPosition, setShowPosition] = useState(STUDIO_SPECIALIST_FORMS ? initialDraft?.chartSections?.position ?? false : false)
  const { themeSource, updateThemeSource, useDeckTheme, themeOverrides } = useThemeSourceState(
    presentationId,
    initialFormData ? resolveDraftThemeSource(presentationId, initialFormData) : null,
  )

  useEffect(() => {
    setOperationMode(panelMode === 'refine' ? 'refine' : 'recreate')
  }, [panelMode])

  // Auto follows the live placeholder geometry. Manual is an explicit user
  // override and is honored by the generation hook when selected.
  const [positionConfig, setPositionConfig] = useState<TextLabsPositionConfig>(initialState.positionConfig ?? {
    start_col: 2,
    start_row: 4,
    position_width: DEFAULTS.width,
    position_height: DEFAULTS.height,
    auto_position: true,
  })
  const liveStartCol = elementContext?.startCol
  const liveStartRow = elementContext?.startRow
  const liveWidth = elementContext?.width
  const liveHeight = elementContext?.height
  const [editedFields, setEditedFields] = useState<ManualGeometryField[]>([])
  const editedFieldsRef = useRef<ManualGeometryField[]>([])
  const geometryContextRef = useRef<ElementContext | null>(null)
  const openingPositionRef = useRef<ManualGeometryBox | null>(elementContext ? {
    start_col: elementContext.startCol,
    start_row: elementContext.startRow,
    position_width: elementContext.width,
    position_height: elementContext.height,
    auto_position: false,
  } : null)
  const currentTargetId = elementContext?.elementId ?? null
  const currentSlideIndex = typeof elementContext?.slideIndex === 'number' ? elementContext.slideIndex : null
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

  useEffect(() => {
    const manualEnabled = isManualGeometryEnabled()
    const prevTarget = previousTargetRef.current
    const idChanged = (prevTarget.elementId !== null && currentTargetId !== null && prevTarget.elementId !== currentTargetId)
      || (prevTarget.elementId !== null && currentTargetId === null)
    const slideChanged = prevTarget.slideIndex !== null && currentSlideIndex !== null && prevTarget.slideIndex !== currentSlideIndex
    const targetChanged = manualEnabled && (idChanged || slideChanged)
    if (manualEnabled) {
      previousTargetRef.current = {
        elementId: currentTargetId ?? (targetChanged ? null : prevTarget.elementId),
        slideIndex: currentSlideIndex ?? (targetChanged ? null : prevTarget.slideIndex),
      }
    }
    if (targetChanged) {
      clearManualGeometryTracking(elementContext)
    }
    if (
      liveStartCol === undefined
      || liveStartRow === undefined
      || liveWidth === undefined
      || liveHeight === undefined
    ) return
    if (manualEnabled && elementContext) {
      const previous = geometryContextRef.current
      const sameOwner = !previous?.elementId || !elementContext.elementId || previous.elementId === elementContext.elementId
      const sameSlide = previous?.slideIndex === undefined
        || elementContext.slideIndex === undefined
        || previous.slideIndex === elementContext.slideIndex
      geometryContextRef.current = { ...elementContext }
      if (!openingPositionRef.current || !sameOwner || !sameSlide) {
        openingPositionRef.current = {
          start_col: liveStartCol,
          start_row: liveStartRow,
          position_width: liveWidth,
          position_height: liveHeight,
          auto_position: false,
        }
      }
      if (targetChanged || !sameOwner || !sameSlide) {
        clearManualGeometryTracking(elementContext)
        setPositionConfig({
          start_col: liveStartCol,
          start_row: liveStartRow,
          position_width: liveWidth,
          position_height: liveHeight,
          auto_position: true,
        })
        return
      }
      if (editedFieldsRef.current.length > 0) {
        const editedSet = new Set(editedFieldsRef.current)
        setPositionConfig(previousConfig => ({
          ...previousConfig,
          start_col: editedSet.has('start_col') ? previousConfig.start_col : liveStartCol,
          start_row: editedSet.has('start_row') ? previousConfig.start_row : liveStartRow,
          position_width: editedSet.has('position_width') ? previousConfig.position_width : liveWidth,
          position_height: editedSet.has('position_height') ? previousConfig.position_height : liveHeight,
        }))
        return
      }
    }
    setPositionConfig(previous => {
      if (!previous.auto_position) return previous
      if (
        previous.start_col === liveStartCol
        && previous.start_row === liveStartRow
        && previous.position_width === liveWidth
        && previous.position_height === liveHeight
      ) return previous
      return {
        start_col: liveStartCol,
        start_row: liveStartRow,
        position_width: liveWidth,
        position_height: liveHeight,
        auto_position: true,
      }
    })
  }, [clearManualGeometryTracking, currentSlideIndex, currentTargetId, elementContext, liveHeight, liveStartCol, liveStartRow, liveWidth])

  const updatePositionConfig = useCallback((next: TextLabsPositionConfig) => {
    if (isManualGeometryEnabled()) {
      const changedFields = detectEditedPositionFields(positionConfig, next, POSITION_PRESETS)
      const editedSizeWhileAuto = next.auto_position
        && positionConfig.auto_position
        && (
          next.position_width !== positionConfig.position_width
          || next.position_height !== positionConfig.position_height
        )
      if (editedSizeWhileAuto) {
        if (changedFields.length > 0) recordEditedFields(...changedFields)
        setPositionConfig({ ...next, auto_position: false })
        return
      }
      if (next.auto_position) {
        clearManualGeometryTracking(elementContext)
        if (
          liveStartCol !== undefined
          && liveStartRow !== undefined
          && liveWidth !== undefined
          && liveHeight !== undefined
        ) {
          setPositionConfig({
            start_col: liveStartCol,
            start_row: liveStartRow,
            position_width: liveWidth,
            position_height: liveHeight,
            auto_position: true,
          })
          return
        }
        setPositionConfig(next)
        return
      }
      if (changedFields.length > 0) recordEditedFields(...changedFields)
      setPositionConfig(next)
      return
    }
    if (
      next.auto_position
      && liveStartCol !== undefined
      && liveStartRow !== undefined
      && liveWidth !== undefined
      && liveHeight !== undefined
    ) {
      setPositionConfig({
        start_col: liveStartCol,
        start_row: liveStartRow,
        position_width: liveWidth,
        position_height: liveHeight,
        auto_position: true,
      })
      return
    }
    setPositionConfig(next)
  }, [clearManualGeometryTracking, elementContext, liveHeight, liveStartCol, liveStartRow, liveWidth, positionConfig, recordEditedFields])

  const parsedCustomData = useMemo(() => {
    if (!customDataInput.trim()) return null
    const validation = parseChartDataJson(customDataInput)
    return validation.valid ? validation.data : null
  }, [customDataInput])
  const axisInputMode = dataSource === 'custom'
    ? chartAxisInputMode(chartType, parsedCustomData)
    : chartAxisInputMode(chartType, null)
  const resolvedChartMetadata = initialState.resolvedChartMetadata

  const selectChartType = useCallback((nextChartType: TextLabsChartType) => {
    setChartType(nextChartType)
    setAdvancedModified(true)
    if (axisLabelMode === 'auto' || chartAxisInputMode(
      nextChartType,
      dataSource === 'custom' ? parsedCustomData : null,
    ) === 'hidden') {
      setAxisError(null)
      return
    }
    setAxisError(
      resolveChartSubmissionAxisLabels(
        'custom',
        nextChartType,
        parsedCustomData,
        xAxisLabel,
        yAxisLabel,
        'custom',
      ).error,
    )
  }, [axisLabelMode, dataSource, parsedCustomData, xAxisLabel, yAxisLabel])

  const chartTypeLabel = CHART_TYPE_GROUPS
    .flatMap(group => group.types)
    .find(type => type.value === chartType)?.label ?? 'Auto'

  // J3-EMPTY-PROMPT-GUARD (flag off: always false): the data comes from the Custom JSON, so Generate does not wait for a typed prompt.
  const promptOptional = STUDIO_EMPTY_PROMPT_GUARD_ENABLED && dataSource === 'custom'

  // Keep chart choice in the chat toolbar, as in the production interaction
  // model. A native grouped select is used deliberately: it remains reliable
  // in the panel/iframe stack where the generic popover previously failed.
  useEffect(() => {
    const chartTypeConfig: MandatoryConfig = {
      fieldLabel: 'Chart Type',
      displayLabel: chartTypeLabel,
      selectedValue: chartType,
      promptPlaceholder: 'e.g., Show quarterly revenue growth for 2024',
      ...(promptOptional ? { promptOptional: true } : {}),
      onChange: value => selectChartType(value as TextLabsChartType),
      customRender: (
        <label data-studio-v4-shell={STUDIO_SPECIALIST_FORMS ? 'true' : undefined} data-studio-specialist-picker={STUDIO_SPECIALIST_FORMS ? 'chart' : undefined} className="relative block min-w-0 max-w-[150px]">
          <span className="sr-only">Chart Type</span>
          <select
            aria-label="Chart Type"
            title={STUDIO_SPECIALIST_FORMS ? chartTypeLabel : undefined}
            value={chartType}
            disabled={isGenerating}
            onChange={event => selectChartType(event.target.value as TextLabsChartType)}
            className="h-7 max-w-[150px] appearance-none rounded-lg border-0 bg-gray-100 py-1 pl-7 pr-7 text-xs font-medium text-gray-700 outline-none transition-colors hover:bg-gray-200 focus:ring-1 focus:ring-primary disabled:opacity-50 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
          >
            {CHART_TYPE_GROUPS.map(group => (
              <optgroup key={group.group} label={group.group}>
                {group.types.map(type => (
                  <option key={type.value} value={type.value}>{type.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <span aria-hidden="true" className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400 dark:text-slate-400">
            ▾
          </span>
        </label>
      ),
    }
    if (panelMode !== 'refine') {
      registerMandatoryConfig(chartTypeConfig)
      return
    }
    registerMandatoryConfig([
      {
        fieldLabel: 'Chart operation',
        displayLabel: operationMode === 'refine' ? 'Refine' : 'Recreate',
        selectedValue: operationMode,
        nativeSelect: true,
        options: [
          { value: 'refine', label: 'Refine' },
          { value: 'recreate', label: 'Recreate' },
        ],
        onChange: value => setOperationMode(value === 'recreate' ? 'recreate' : 'refine'),
      },
      chartTypeConfig,
    ])
  }, [chartType, chartTypeLabel, isGenerating, operationMode, panelMode, promptOptional, registerMandatoryConfig, selectChartType])

  const seriesNames = useMemo(
    () => seriesNamesInput.split(',').map(value => value.trim()).filter(Boolean),
    [seriesNamesInput],
  )

  const buildChartFormData = useCallback((
    data: ChartConfig['data'],
    axes: ReturnType<typeof resolveChartSubmissionAxisLabels>,
    title: ReturnType<typeof resolveChartTitleOverride>,
  ): ChartFormData => {
    const effectiveAxisLabelMode = chartAxisInputMode(chartType, data) === 'hidden'
      ? 'auto'
      : axisLabelMode
    const dataUpdateMode = resolveChartDataUpdateMode({
      panelMode,
      operationMode,
      initialPrompt,
      prompt,
      initialChartType: initialState.chartType,
      chartType,
      initialDataSource: initialState.dataSource,
      dataSource,
      initialCustomDataInput: initialState.customDataInput,
      customDataInput,
    })
    const baseFormData: ChartFormData = {
      componentType: 'CHART',
      prompt,
      count: 1,
      layout: 'horizontal',
      advancedModified,
      z_index: zIndex,
      presentationId,
      useDeckTheme,
      themeOverrides,
      chartConfig: {
        ...preservedChartConfig,
        chart_type: chartType,
        requested_data_source_mode: dataSource,
        requested_title_mode: titleMode,
        requested_axis_label_mode: effectiveAxisLabelMode,
        legend_mode: legendMode,
        data_update_mode: dataUpdateMode,
        include_insights: effectiveIncludeInsights,
        series_names: seriesNames,
        placeholder_mode: false,
        data,
        chart_title: title.chartTitle,
        x_axis_label: axes.xAxisLabel,
        y_axis_label: axes.yAxisLabel,
      },
      positionConfig,
    }
    return {
      ...baseFormData,
      // Layout persists this non-recursive snapshot so a later refine
      // activation can hydrate the chart panel after a reload.
      generationConfig: buildChartPanelGenerationConfig(
        baseFormData,
        customDataInput,
        showAdvanced,
      ),
    }
  }, [
    advancedModified,
    axisLabelMode,
    chartType,
    chartTitle,
    customDataInput,
    dataSource,
    effectiveIncludeInsights,
    initialPrompt,
    initialState.chartType,
    initialState.dataSource,
    initialState.customDataInput,
    legendMode,
    operationMode,
    panelMode,
    positionConfig,
    preservedChartConfig,
    presentationId,
    prompt,
    seriesNames,
    showAdvanced,
    themeOverrides,
    titleMode,
    useDeckTheme,
    zIndex,
  ])

  const draftAxes = useMemo(
    () => resolveChartSubmissionAxisLabels(
      dataSource,
      chartType,
      dataSource === 'custom' ? parsedCustomData : null,
      xAxisLabel,
      yAxisLabel,
      axisLabelMode,
    ),
    [axisLabelMode, chartType, dataSource, parsedCustomData, xAxisLabel, yAxisLabel],
  )
  const draftTitle = useMemo(
    () => resolveChartTitleOverride(titleMode, chartTitle),
    [chartTitle, titleMode],
  )
  const draftFormData = useMemo(
    () => buildChartFormData(
      dataSource === 'custom' ? parsedCustomData : null,
      draftAxes,
      draftTitle,
    ),
    [buildChartFormData, dataSource, draftAxes, draftTitle, parsedCustomData],
  )

  useEffect(() => {
    onDraftChange?.({ formData: draftFormData })
  }, [draftFormData, onDraftChange])

  useEffect(() => {
    if (!STUDIO_SPECIALIST_FORMS) return
    onDraftChange?.({ chartSections: { options: showOptions, position: showPosition } })
  }, [onDraftChange, showOptions, showPosition])

  const handleSubmit = useCallback(() => {
    let data: ChartConfig['data'] = null
    if (dataSource === 'custom') {
      const validation = parseChartDataJson(customDataInput)
      if (!validation.valid) {
        setDataError(validation.error)
        return
      }
      data = validation.data
    }
    const axes = resolveChartSubmissionAxisLabels(
      dataSource,
      chartType,
      data,
      xAxisLabel,
      yAxisLabel,
      axisLabelMode,
    )
    if (axes.error) {
      setAxisError(axes.error)
      setShowOptions(true)
      return
    }
    const title = resolveChartTitleOverride(titleMode, chartTitle)
    if (title.error) {
      setTitleError(title.error)
      setShowOptions(true)
      return
    }
    setDataError(null)
    setAxisError(null)
    setTitleError(null)
    const submittedFormData = buildChartFormData(data, axes, title)
    const activeEditedFields = orderedManualFields(editedFieldsRef.current)
    if (isManualGeometryEnabled() && activeEditedFields.length > 0) {
      submittedFormData.uiManualPosition = {
        ...positionConfig,
        auto_position: false,
      }
      submittedFormData.uiManualGeometry = {
        targetElementId: elementContext?.elementId ?? null,
        targetSlideIndex: typeof elementContext?.slideIndex === 'number' ? elementContext.slideIndex : null,
        openingPosition: openingPositionRef.current ?? {
          start_col: elementContext?.startCol ?? positionConfig.start_col,
          start_row: elementContext?.startRow ?? positionConfig.start_row,
          position_width: elementContext?.width ?? positionConfig.position_width,
          position_height: elementContext?.height ?? positionConfig.position_height,
          auto_position: false,
        },
        editedFields: activeEditedFields,
      }
    }
    onSubmit(submittedFormData)
  }, [
    buildChartFormData,
    chartType,
    chartTitle,
    customDataInput,
    dataSource,
    editedFields,
    elementContext,
    onSubmit,
    positionConfig,
    axisLabelMode,
    titleMode,
    xAxisLabel,
    yAxisLabel,
  ])

  useEffect(() => registerSubmit(handleSubmit), [handleSubmit, registerSubmit])

  const validateInput = useCallback((value: string) => {
    setCustomDataInput(value)
    if (!value.trim()) {
      setDataError(null)
      setAxisError(null)
      return
    }
    const validation = parseChartDataJson(value)
    setDataError(validation.valid ? null : validation.error)
    if (!validation.valid) {
      setAxisError(null)
      return
    }
    setAxisError(
      resolveChartSubmissionAxisLabels(
        'custom',
        chartType,
        validation.data,
        xAxisLabel,
        yAxisLabel,
        axisLabelMode,
      ).error,
    )
  }, [axisLabelMode, chartType, xAxisLabel, yAxisLabel])

  const updateAxisLabels = useCallback((nextX: string, nextY: string) => {
    setXAxisLabel(nextX)
    setYAxisLabel(nextY)
    setAxisError(
      resolveChartSubmissionAxisLabels(
        dataSource,
        chartType,
        parsedCustomData,
        nextX,
        nextY,
        axisLabelMode,
      ).error,
    )
  }, [axisLabelMode, chartType, dataSource, parsedCustomData])

  return (
    <div data-studio-v4-shell={STUDIO_SPECIALIST_FORMS ? 'true' : undefined} data-studio-specialist-form={STUDIO_SPECIALIST_FORMS ? 'chart' : undefined} className="space-y-3">
      {panelMode === 'refine' && operationMode === 'refine' ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Data Source</span>
            <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Current chart
            </span>
          </div>
          <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
            Refine preserves the current data, labels, and source. Choose Recreate to generate a new dataset.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <ToggleRow
            label="Data Source"
            field="dataSource"
            value={dataSource}
            options={[
              { value: 'auto', label: 'Auto' },
              { value: 'illustrative', label: 'Illustrative' },
              { value: 'custom', label: 'Custom JSON' },
            ]}
            onChange={(_, value) => {
              const nextDataSource = value as ChartDataSourceMode
              setDataSource(nextDataSource)
              setDataError(null)
              // Axis state stays in the Custom silo so a temporary mode switch
              // is reversible. The independent Axis labels control decides
              // whether any override is submitted.
              setAxisError(
                axisLabelMode === 'custom'
                  ? resolveChartSubmissionAxisLabels(
                      nextDataSource,
                      chartType,
                      nextDataSource === 'custom' ? parsedCustomData : null,
                      xAxisLabel,
                      yAxisLabel,
                      'custom',
                    ).error
                  : null,
              )
              setAdvancedModified(true)
            }}
          />
          <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
            With Research on, Auto requires valid source-backed data. Illustrative creates clearly labeled sample data.
          </p>
        </div>
      )}

      {dataSource === 'custom' && !(panelMode === 'refine' && operationMode === 'refine') && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label htmlFor="chart-custom-data" className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
              Custom Data (JSON)
            </label>
            <button
              type="button"
              onClick={() => validateInput(chartDataTemplate(chartType))}
              className="text-[10px] text-primary hover:text-primary/80"
            >
              Load Template
            </button>
          </div>
          <textarea
            id="chart-custom-data"
            aria-invalid={STUDIO_SPECIALIST_FORMS ? Boolean(dataError) : undefined}
            aria-describedby={STUDIO_SPECIALIST_FORMS ? 'chart-custom-data-description' : undefined}
            value={customDataInput}
            onChange={event => validateInput(event.target.value)}
            rows={7}
            className={`w-full resize-y rounded-md border bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-primary dark:bg-slate-800 dark:text-slate-100 ${
              dataError ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'
            }`}
            placeholder='[{ "label": "Jan", "value": 100 }]'
          />
          <p id={STUDIO_SPECIALIST_FORMS ? 'chart-custom-data-description' : undefined} role={STUDIO_SPECIALIST_FORMS && dataError ? 'alert' : undefined} className={`text-[10px] leading-4 ${dataError ? 'text-red-500' : 'text-slate-500 dark:text-slate-400'}`}>
            {dataError || 'Accepts label/value, scatter/bubble x/y(/r), or labels/datasets data.'}
          </p>
        </div>
      )}

      {!showAdvanced && (titleError || axisError) && (
        <p role="alert" className="text-[10px] leading-4 text-red-500">
          {titleError || axisError} Open Advanced → Chart Options to update this setting.
        </p>
      )}

      {showAdvanced && (
        <CollapsibleSection title="Chart Options" isOpen={showOptions} onToggle={() => setShowOptions(value => !value)}>
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              <ToggleRow
                label="Chart heading"
                field="requested_title_mode"
                value={titleMode}
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'custom', label: 'Custom' },
                ]}
                onChange={(_, value) => {
                  const nextMode = value as ChartMetadataMode
                  setTitleMode(nextMode)
                  setTitleError(resolveChartTitleOverride(nextMode, chartTitle).error)
                  setAdvancedModified(nextMode === 'custom' || advancedModified)
                }}
              />
              {titleMode === 'custom' ? (
                <div className="space-y-1">
                  <label htmlFor="chart-title" className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                    Heading
                  </label>
                  <input
                    id="chart-title"
                    value={chartTitle}
                    onChange={event => {
                      const value = event.target.value
                      setChartTitle(value)
                      setTitleError(resolveChartTitleOverride('custom', value).error)
                    }}
                    placeholder="e.g., Customer Acquisition Cost"
                    aria-invalid={Boolean(titleError)}
                    aria-describedby={STUDIO_SPECIALIST_FORMS && titleError ? 'chart-title-error' : undefined}
                    className={`w-full rounded-md border bg-white px-2 py-1.5 text-xs text-slate-900 dark:bg-slate-800 dark:text-slate-100 ${
                      titleError ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'
                    }`}
                  />
                  {titleError && (
                    <p id={STUDIO_SPECIALIST_FORMS ? 'chart-title-error' : undefined} role="alert" className="text-[10px] leading-4 text-red-500">{titleError}</p>
                  )}
                </div>
              ) : (
                <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                  {resolvedChartMetadata?.title
                    ? `Resolved heading: ${resolvedChartMetadata.title}`
                    : 'Auto derives a concise heading from the prompt and resolved data.'}
                </p>
              )}
            </div>

            {axisInputMode !== 'hidden' && (
              <div className="space-y-1.5">
                <ToggleRow
                  label="Axis labels"
                  field="requested_axis_label_mode"
                  value={axisLabelMode}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                  onChange={(_, value) => {
                    const nextMode = value as ChartMetadataMode
                    setAxisLabelMode(nextMode)
                    setAxisError(
                      nextMode === 'custom'
                        ? resolveChartSubmissionAxisLabels(
                            dataSource,
                            chartType,
                            dataSource === 'custom' ? parsedCustomData : null,
                            xAxisLabel,
                            yAxisLabel,
                            'custom',
                          ).error
                        : null,
                    )
                    setAdvancedModified(nextMode === 'custom' || advancedModified)
                  }}
                />
                {axisLabelMode === 'custom' ? (
                  <div className="space-y-1">
                    <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                      {axisInputMode === 'required'
                        ? 'Name what each numeric axis represents. Both labels are required for scatter and bubble data.'
                        : 'Name the category/time axis and measured value. Either label may be left blank.'}
                    </p>
                    <div data-studio-specialist-pair={STUDIO_SPECIALIST_FORMS ? 'true' : undefined} className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label htmlFor="chart-x-axis" className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                          X-axis label
                        </label>
                        <input
                          id="chart-x-axis"
                          value={xAxisLabel}
                          onChange={event => updateAxisLabels(event.target.value, yAxisLabel)}
                          placeholder="e.g., Investment"
                          aria-invalid={Boolean(axisError)}
                          aria-describedby={STUDIO_SPECIALIST_FORMS && axisError ? 'chart-axis-error' : undefined}
                          className={`w-full rounded-md border bg-white px-2 py-1.5 text-xs text-slate-900 dark:bg-slate-800 dark:text-slate-100 ${
                            axisError ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'
                          }`}
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="chart-y-axis" className="text-[10px] font-medium text-slate-600 dark:text-slate-300">
                          Y-axis label
                        </label>
                        <input
                          id="chart-y-axis"
                          value={yAxisLabel}
                          onChange={event => updateAxisLabels(xAxisLabel, event.target.value)}
                          placeholder="e.g., Revenue"
                          aria-invalid={Boolean(axisError)}
                          aria-describedby={STUDIO_SPECIALIST_FORMS && axisError ? 'chart-axis-error' : undefined}
                          className={`w-full rounded-md border bg-white px-2 py-1.5 text-xs text-slate-900 dark:bg-slate-800 dark:text-slate-100 ${
                            axisError ? 'border-red-500' : 'border-slate-300 dark:border-slate-600'
                          }`}
                        />
                      </div>
                    </div>
                    {axisError && (
                      <p id={STUDIO_SPECIALIST_FORMS ? 'chart-axis-error' : undefined} role="alert" className="text-[10px] leading-4 text-red-500">{axisError}</p>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
                    {resolvedChartMetadata?.x_axis || resolvedChartMetadata?.y_axis
                      ? `Resolved axes: ${resolvedChartMetadata.x_axis || '—'} / ${resolvedChartMetadata.y_axis || '—'}`
                      : axisInputMode === 'required'
                        ? 'Auto derives meaningful axes from the prompt. Ambiguous scatter or bubble semantics return a recoverable error.'
                        : 'Auto derives axis meaning from the prompt and data.'}
                  </p>
                )}
              </div>
            )}

            <ToggleRow
              label="Legend"
              field="legend_mode"
              value={legendMode}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'show', label: 'Show' },
                { value: 'hide', label: 'Hide' },
              ]}
              onChange={(_, value) => {
                const nextMode = value as ChartLegendMode
                setLegendMode(nextMode)
                setAdvancedModified(nextMode !== 'auto' || advancedModified)
              }}
            />
            <p className="text-[10px] leading-4 text-slate-500 dark:text-slate-400">
              Auto chooses the chart-type default and honors explicit legend wording in the prompt.
            </p>

            <ThemeSourceSelector presentationId={presentationId} value={themeSource} onChange={updateThemeSource} />
            {!simpleElementForms && (
              <ToggleRow
                label="Include Insights"
                field="include_insights"
                value={includeInsights ? 'true' : 'false'}
                options={[{ value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]}
                onChange={(_, value) => {
                  setIncludeInsights(value === 'true')
                  setAdvancedModified(true)
                }}
              />
            )}
            {MULTI_SERIES_TYPES.includes(chartType) && (
              <div className="space-y-1">
                <label htmlFor="chart-series-names" className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Series Names
                </label>
                <input
                  id="chart-series-names"
                  value={seriesNamesInput}
                  onChange={event => {
                    setSeriesNamesInput(event.target.value)
                    setAdvancedModified(true)
                  }}
                  placeholder="e.g., Revenue, Costs, Profit"
                  className="w-full rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            )}
          </div>
        </CollapsibleSection>
      )}

      {showAdvanced && (
        <CollapsibleSection title="Position" isOpen={showPosition} onToggle={() => setShowPosition(value => !value)}>
          <div className="space-y-2.5">
            <PositionPresets
              positionConfig={positionConfig}
              onChange={updatePositionConfig}
              elementType="CHART"
              onAdvancedModified={() => setAdvancedModified(true)}
            />
            <ZIndexInput value={zIndex} onChange={setZIndex} onAdvancedModified={() => setAdvancedModified(true)} />
          </div>
        </CollapsibleSection>
      )}
    </div>
  )
}

ChartForm.displayName = 'ChartForm'
