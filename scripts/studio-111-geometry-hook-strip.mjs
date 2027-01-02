// Test-only comparison helper for Piece 111 (E02-9, NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED):
// reverses the exact 111 + 111-r2 hook hunks in memory for historical source-identity checks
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
    'manualGeometryImport',
    `import { CHAT_ADD_STACKING_ENABLED, chatAddStackedZIndex } from '@/lib/chat-add-stacking' // CHAT-ADD-STACKING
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
} from '@/lib/manual-geometry'`,
    `import { CHAT_ADD_STACKING_ENABLED, chatAddStackedZIndex } from '@/lib/chat-add-stacking' // CHAT-ADD-STACKING`,
  ],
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
    `    const manualGeometryEnabled = isManualGeometryEnabled()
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
    'captionedInfographicPlanVar',
    `    // R14 (flag NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED): a refined picture's caption row, and what to tell the user about it.
    let captionRefineState: CaptionRowRefineState | null = null
    let captionedInfographicPlan: Extract<ReturnType<typeof planCaptionedInfographicGeometry>, { ok: true }> | null = null`,
    `    // R14 (flag NEXT_PUBLIC_INFOGRAPHIC_CAPTION_ROW_ENABLED): a refined picture's caption row, and what to tell the user about it.
    let captionRefineState: CaptionRowRefineState | null = null`,
  ],
  [
    'refineApplyPositionToFormData',
    `        // R14: the picture of a captioned pair sits in a box shrunk to make room for its caption row. A variation is asked for the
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
        )`,
    `        // R14: the picture of a captioned pair sits in a box shrunk to make room for its caption row. A variation is asked for the
        // ORIGINAL area (persisted with the picture), otherwise the picture would shrink again on every variation.
        if (INFOGRAPHIC_CAPTION_ROW_ENABLED && formData.componentType === 'INFOGRAPHIC') {
          captionRefineState = captionRowRefineState(
            formData.infographicConfig?.operation,
            snapshot.generationConfig ?? refineContext.existingElement?.generation_config ?? refineContext.generationConfig,
          )
        }
        const captionVariationArea = captionRefineState?.operation === 'variation' && captionRefineState.area
          ? { ...captionRefineState.area, auto_position: false }
          : null
        applyPositionToFormData(
          formData,
          chartManualPosition ?? captionVariationArea ?? liveGridPosition,
          formData.slotKind !== 'accessory',
        )`,
  ],
  [
    'blankAndDirectApplyPositionToFormData',
    `      if (explicitManualPosition) {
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
      } : explicitManualPosition && resolvedManualPosition && elements.length === 1 ? {
        start_col: resolvedManualPosition.start_col,
        start_row: resolvedManualPosition.start_row,
        position_width: resolvedManualPosition.position_width,
        position_height: resolvedManualPosition.position_height,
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
  [
    'captionedInfographicInsertionPlan',
    `        if (captionPlan) {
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
          // Layout names an inserted text box after \`id\` (it ignores \`elementId\`) and the picture is saved before the row exists,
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
        }`,
    `        if (captionPlan) {
          const captionParams = buildInsertionParams(
            'TEXT_BOX',
            captionRowElementForInsertion(captionPlan),
            undefined,
            CAPTION_ROW_PADDING,
            (formData.z_index ?? getDefaultSize('INFOGRAPHIC').zIndex) + 1,
            effectiveSlideIndex,
          ).params
          // Layout names an inserted text box after \`id\` (it ignores \`elementId\`) and the picture is saved before the row exists,
          // so the row is given its id up front: the link saved with the picture must be the id Layout will really use.
          const captionElementId = String(captionParams.elementId)
          captionInsertParams = { ...captionParams, id: captionElementId }
          // The link is persisted next to the picture's generationConfig (the part of the element Layout stores and returns).
          const linkedConfig = withCaptionLink(effectiveGenerationConfig, captionElementId, captionPlan.summary)
          elementWithPosition = {
            ...elementWithPosition,
            grid_position: captionPlan.imagePosition,
            generation_config: linkedConfig,
            generationConfig: linkedConfig,
            captionElementId,
          }
        } else if (captionRead) {
          const skipNotice = captionRowSkipNotice(captionRead, response.warnings)
          if (skipNotice) captionNotices.push(skipNotice)
        } else if (captionRefineState?.operation === 'edit' && captionRefineState.captionElementId) {
          // An edit keeps the caption row; the replacement picture must still point at it.
          const carriedConfig = carryCaptionLink(effectiveGenerationConfig, captionRefineState)
          elementWithPosition = {
            ...elementWithPosition,
            generation_config: carriedConfig as typeof effectiveGenerationConfig,
            generationConfig: carriedConfig as typeof effectiveGenerationConfig,
            captionElementId: captionRefineState.captionElementId,
          }
        }`,
  ],
  [
    'captionedInfographicMoveLinkedRow',
    `      if (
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
            \`\${lifecycleMutationId}:delete-previous-caption\`,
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
              gridRow: \`\${nextCap.start_row}/\${snapManualGrid(nextCap.start_row + nextCap.position_height)}\`,
              gridColumn: \`\${nextCap.start_col}/\${snapManualGrid(nextCap.start_col + nextCap.position_width)}\`,
            },
            \`\${lifecycleMutationId}:move-linked-caption\`,
          )
        } catch (moveCaptionError) {
          if (generationTargetError()) throw moveCaptionError
          if (!(moveCaptionError instanceof Error && /not found/i.test(moveCaptionError.message))) {
            console.warn('[TextLabs] Linked caption row could not be moved:', moveCaptionError)
            captionNotices.push('The linked stage-name row could not be moved under the picture; adjust it by hand.')
          }
        }
      }`,
    `      if (
        captionRefineState?.operation === 'variation'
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
            \`\${lifecycleMutationId}:delete-previous-caption\`,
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
      }`,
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
