// Test-only comparison helper for Piece 111 (E02-9, NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED):
// reverses the exact 111 hook hunks in memory for historical source-identity checks
// (scripts/test-studio-element-placeholder-fix.mjs handleGenerate AST check and
// scripts/test-studio-image-pending-write.mjs BASE_HOOK_SHA256 check).
//
// Each pair is [label, current111Text, pre111Text], matched strictly ONCE per hunk:
// - Drift inside any 111 hunk throws immediately.
// - Every unrelated edit outside the 111 hunks is preserved so the downstream
//   historical comparisons still fail red on unexpected edits.
// Plain Node, zero I/O, zero Git calls.

export const MANUAL_GEOMETRY_111_HOOK_HUNKS = [
  [
    'applyPositionToFormData',
    `function applyPositionToFormData(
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
    ? \`\${snapGridLine(positionConfig.start_row)}/\${snapGridLine(positionConfig.start_row + positionConfig.position_height)}\`
    : \`\${positionConfig.start_row}/\${positionConfig.start_row + positionConfig.position_height}\`
  const columnSpan = options?.syncManualGeometry
    ? \`\${snapGridLine(positionConfig.start_col)}/\${snapGridLine(positionConfig.start_col + positionConfig.position_width)}\`
    : \`\${positionConfig.start_col}/\${positionConfig.start_col + positionConfig.position_width}\`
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
          \`\${scaledWidth / divisor}:\${scaledHeight / divisor}\`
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
}`,
    `function applyPositionToFormData(
  formData: TextLabsFormData,
  positionConfig: NonNullable<TextLabsFormData['positionConfig']>,
  includeTopLevelPosition = true,
) {
  if (includeTopLevelPosition) formData.positionConfig = positionConfig
  const fd = formData as any
  if (fd.imageConfig) {
    fd.imageConfig.start_col = positionConfig.start_col
    fd.imageConfig.start_row = positionConfig.start_row
    fd.imageConfig.width = positionConfig.position_width
    fd.imageConfig.height = positionConfig.position_height
    fd.imageConfig.position_width = positionConfig.position_width
    fd.imageConfig.position_height = positionConfig.position_height
    fd.imageConfig.grid_row = \`\${positionConfig.start_row}/\${positionConfig.start_row + positionConfig.position_height}\`
    fd.imageConfig.grid_column = \`\${positionConfig.start_col}/\${positionConfig.start_col + positionConfig.position_width}\`
    if (Object.prototype.hasOwnProperty.call(fd.imageConfig, 'aspect_ratio')) {
      const scaledWidth = Math.round(positionConfig.position_width * 1000)
      const scaledHeight = Math.round(positionConfig.position_height * 1000)
      const divisor = greatestCommonDivisor(scaledWidth, scaledHeight)
      fd.imageConfig.aspect_ratio =
        \`\${scaledWidth / divisor}:\${scaledHeight / divisor}\`
    }
  }
  if (fd.infographicConfig) {
    fd.infographicConfig.start_col = positionConfig.start_col
    fd.infographicConfig.start_row = positionConfig.start_row
    fd.infographicConfig.width = positionConfig.position_width
    fd.infographicConfig.height = positionConfig.position_height
    fd.infographicConfig.grid_row =
      \`\${positionConfig.start_row}/\${positionConfig.start_row + positionConfig.position_height}\`
    fd.infographicConfig.grid_column =
      \`\${positionConfig.start_col}/\${positionConfig.start_col + positionConfig.position_width}\`
  }
  if (fd.shapeConfig) {
    fd.shapeConfig.start_col = positionConfig.start_col
    fd.shapeConfig.start_row = positionConfig.start_row
    fd.shapeConfig.position_width = positionConfig.position_width
    fd.shapeConfig.position_height = positionConfig.position_height
  }
}`,
  ],
  [
    'explicitManualPositionAndBoundsValidation',
    `    const manualGeometryEnabled = process.env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED === 'true'
    const rawUiManualPosition = formData.uiManualPosition
    if ('uiManualPosition' in formData) delete formData.uiManualPosition
    // Chart's explicit Manual control is request intent. Preserve that snapshot
    // while still reading the original native element for identity and metadata.
    // Other forms use auto_position:false by default and do not prove an edit.
    const chartManualPosition = studio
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
    const explicitManualPosition = manualGeometryEnabled
      && formData.componentType !== 'CHART'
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
    const manualPosition = chartManualPosition ?? explicitManualPosition
    if (manualPosition) {
      const values = [manualPosition.start_col, manualPosition.start_row,
        manualPosition.position_width, manualPosition.position_height]
      const valid = values.every(value => Number.isFinite(value)
        && Math.abs(value * 5 - Math.round(value * 5)) < 0.000001)
        && manualPosition.start_col >= 1 && manualPosition.start_row >= 1
        && manualPosition.position_width >= 0.2 && manualPosition.position_height >= 0.2
        && Math.round(manualPosition.start_col * 5) + Math.round(manualPosition.position_width * 5) <= 33 * 5
        && Math.round(manualPosition.start_row * 5) + Math.round(manualPosition.position_height * 5) <= 19 * 5
      if (!valid) {
        setGenerationError(
          chartManualPosition
            ? 'The Manual chart position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.'
            : 'The Manual element position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.',
        )
        return failureOutcome()
      }
      if (explicitManualPosition) {
        explicitManualPosition.start_col = snapGridLine(explicitManualPosition.start_col)
        explicitManualPosition.start_row = snapGridLine(explicitManualPosition.start_row)
        explicitManualPosition.position_width = snapGridLine(explicitManualPosition.position_width)
        explicitManualPosition.position_height = snapGridLine(explicitManualPosition.position_height)
      }
    }`,
    `    // Chart's explicit Manual control is request intent. Preserve that snapshot
    // while still reading the original native element for identity and metadata.
    // Other forms use auto_position:false by default and do not prove an edit.
    const chartManualPosition = studio
      && formData.componentType === 'CHART' && formData.slotKind !== 'accessory'
      && formData.positionConfig?.auto_position === false
      ? { ...formData.positionConfig } : null
    if (chartManualPosition) {
      const values = [chartManualPosition.start_col, chartManualPosition.start_row,
        chartManualPosition.position_width, chartManualPosition.position_height]
      const valid = values.every(value => Number.isFinite(value)
        && Math.abs(value * 5 - Math.round(value * 5)) < 0.000001)
        && chartManualPosition.start_col >= 1 && chartManualPosition.start_row >= 1
        && chartManualPosition.position_width >= 0.2 && chartManualPosition.position_height >= 0.2
        && chartManualPosition.start_col + chartManualPosition.position_width <= 33
        && chartManualPosition.start_row + chartManualPosition.position_height <= 19
      if (!valid) {
        setGenerationError('The Manual chart position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.')
        return failureOutcome()
      }
    }`,
  ],
  [
    'refineApplyPositionToFormData',
    `        applyPositionToFormData(
          formData,
          manualPosition ?? captionVariationArea ?? liveGridPosition,
          formData.slotKind !== 'accessory',
          explicitManualPosition
            ? { preserveSelectedAspectRatio: true, syncManualGeometry: true }
            : undefined,
        )`,
    `        applyPositionToFormData(
          formData,
          chartManualPosition ?? captionVariationArea ?? liveGridPosition,
          formData.slotKind !== 'accessory',
        )`,
  ],
  [
    'blankAndDirectApplyPositionToFormData',
    `      applyPositionToFormData(
        formData,
        manualPosition ?? {
          ...livePosition,
          auto_position: false,
        },
        formData.slotKind !== 'accessory',
        explicitManualPosition
          ? { preserveSelectedAspectRatio: true, syncManualGeometry: true }
          : undefined,
      )
    }

    if (explicitManualPosition && !refineContext && !blankInfo) {
      applyPositionToFormData(
        formData,
        explicitManualPosition,
        formData.slotKind !== 'accessory',
        { preserveSelectedAspectRatio: true, syncManualGeometry: true },
      )
    }`,
    `      applyPositionToFormData(
        formData,
        chartManualPosition ?? {
          ...livePosition,
          auto_position: false,
        },
        formData.slotKind !== 'accessory',
      )
    }`,
  ],
  [
    'authoritativeGridPositionExplicitManual',
    `      const authoritativeGridPosition = manuallyPositionedChart && formData.positionConfig ? {
        start_col: formData.positionConfig.start_col,
        start_row: formData.positionConfig.start_row,
        position_width: formData.positionConfig.position_width,
        position_height: formData.positionConfig.position_height,
      } : explicitManualPosition && elements.length === 1 ? {
        start_col: explicitManualPosition.start_col,
        start_row: explicitManualPosition.start_row,
        position_width: explicitManualPosition.position_width,
        position_height: explicitManualPosition.position_height,
      } : currentBlankInfo && formData.count <= 1 ? {`,
    `      const authoritativeGridPosition = manuallyPositionedChart && formData.positionConfig ? {
        start_col: formData.positionConfig.start_col,
        start_row: formData.positionConfig.start_row,
        position_width: formData.positionConfig.position_width,
        position_height: formData.positionConfig.position_height,
      } : currentBlankInfo && formData.count <= 1 ? {`,
  ],
  [
    'multiElementAuthoritativeGuard',
    `        if (authoritativeGridPosition && !(explicitManualPosition && elements.length > 1)) {
          elementWithPosition = { ...elementWithPosition, grid_position: authoritativeGridPosition }`,
    `        if (authoritativeGridPosition) {
          elementWithPosition = { ...elementWithPosition, grid_position: authoritativeGridPosition }`,
  ],
]

export function undo111ManualGeometryHook(source) {
  if (typeof source !== 'string') {
    throw new TypeError('undo111ManualGeometryHook expected a string source')
  }
  let out = source
  for (let i = 0; i < MANUAL_GEOMETRY_111_HOOK_HUNKS.length; i += 1) {
    const [label, currentText, baseText] = MANUAL_GEOMETRY_111_HOOK_HUNKS[i]
    const parts = out.split(currentText)
    if (parts.length !== 2) {
      throw new Error(
        `undo111ManualGeometryHook drift on hunk #${i + 1} (${label}): expected 1 match, found ${parts.length - 1}`,
      )
    }
    out = `${parts[0]}${baseText}${parts[1]}`
  }
  return out
}
