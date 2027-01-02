// Piece 111 r2 (CA2-2436.B, NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED):
// Pure, import-free, bare-VM-safe geometry helpers shared by all 8 element forms
// and hooks/use-textlabs-generation.ts.

export type ManualGeometryField =
  | 'start_col'
  | 'start_row'
  | 'position_width'
  | 'position_height'

export const MANUAL_GEOMETRY_ALL_FIELDS: readonly ManualGeometryField[] = [
  'start_col',
  'start_row',
  'position_width',
  'position_height',
]

export interface ManualGeometryBox {
  start_col: number
  start_row: number
  position_width: number
  position_height: number
  auto_position: boolean
}

export interface UiManualGeometryState {
  targetElementId?: string | null
  targetSlideIndex?: number | null
  openingPosition: ManualGeometryBox
  editedFields: ManualGeometryField[]
  aspectRatioPreset?: string | null
  positionPreset?: string | null
}

export interface GridPositionPresetLike {
  start_col: number
  start_row: number
  width: number
  height: number
}

export interface CaptionedInfographicPlanInput {
  operation: 'edit' | 'variation'
  savedArea: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>
  savedImageBox: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'> | null
  savedCaptionBox: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'> | null
  liveImageBox: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>
  liveCaptionBox: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'> | null
  manualPosition: ManualGeometryBox | null
  uiManualGeometry?: UiManualGeometryState | null
  summary: Record<string, unknown> | null
}

export type CaptionedInfographicPlanResult =
  | {
      ok: true
      hasGeometryChange: boolean
      exactImageHeight?: boolean
      area: ManualGeometryBox
      requestPosition: ManualGeometryBox
      imagePosition: ManualGeometryBox
      captionPosition: ManualGeometryBox
      updatedSummary: Record<string, unknown>
    }
  | {
      ok: false
      error: string
    }

const GRID_END_COL = 33
const GRID_END_ROW = 19
const STEP_EPSILON = 0.000001
const EQUAL_EPSILON = 0.0001

export function isManualGeometryEnabled(): boolean {
  try {
    return typeof process !== 'undefined'
      && Boolean(process.env)
      && process.env.NEXT_PUBLIC_STUDIO_MANUAL_GEOMETRY_ENABLED === 'true'
  } catch {
    return false
  }
}

export function snapManualGrid(value: number): number {
  return Number((Math.round(value * 5) / 5).toFixed(1))
}

export function snapManualGridFloor(value: number): number {
  return Number((Math.floor(value * 5 + STEP_EPSILON) / 5).toFixed(1))
}

export function isManualGridStep(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value * 5 - Math.round(value * 5)) < STEP_EPSILON
}

export function validateManualGeometryBox(
  box: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>,
): boolean {
  const values = [box.start_col, box.start_row, box.position_width, box.position_height]
  return values.every(isManualGridStep)
    && box.start_col >= 1
    && box.start_row >= 1
    && box.position_width >= 0.2
    && box.position_height >= 0.2
    && Math.round(box.start_col * 5) + Math.round(box.position_width * 5) <= GRID_END_COL * 5
    && Math.round(box.start_row * 5) + Math.round(box.position_height * 5) <= GRID_END_ROW * 5
}

export function validateManualGeometryEditedFields(
  box: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>,
  editedFields: readonly ManualGeometryField[],
): boolean {
  const set = new Set<ManualGeometryField>(editedFields)
  if (set.has('start_col')) {
    if (!isManualGridStep(box.start_col) || box.start_col < 1 || Math.round(box.start_col * 5) > (GRID_END_COL - 0.2) * 5) {
      return false
    }
  }
  if (set.has('start_row')) {
    if (!isManualGridStep(box.start_row) || box.start_row < 1 || Math.round(box.start_row * 5) > (GRID_END_ROW - 0.2) * 5) {
      return false
    }
  }
  if (set.has('position_width')) {
    if (!isManualGridStep(box.position_width) || box.position_width < 0.2 || Math.round(box.position_width * 5) > 32 * 5) {
      return false
    }
  }
  if (set.has('position_height')) {
    if (!isManualGridStep(box.position_height) || box.position_height < 0.2 || Math.round(box.position_height * 5) > 18 * 5) {
      return false
    }
  }
  if (set.has('start_col') && set.has('position_width')) {
    if (Math.round(box.start_col * 5) + Math.round(box.position_width * 5) > GRID_END_COL * 5) {
      return false
    }
  }
  if (set.has('start_row') && set.has('position_height')) {
    if (Math.round(box.start_row * 5) + Math.round(box.position_height * 5) > GRID_END_ROW * 5) {
      return false
    }
  }
  return true
}

export function parseAspectRatioPreset(value: unknown): { ratioW: number; ratioH: number } | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.toLowerCase() === 'custom') return null
  const match = /^(\d+)\s*:\s*(\d+)$/.exec(trimmed)
  if (!match) return null
  const ratioW = Number(match[1])
  const ratioH = Number(match[2])
  if (!Number.isFinite(ratioW) || !Number.isFinite(ratioH) || ratioW <= 0 || ratioH <= 0) return null
  return { ratioW, ratioH }
}

/**
 * CA2-2436.B #3: Fit the largest rectangle of the chosen aspect ratio inside
 * the current box while keeping the live top-left and respecting the 0.2-step
 * 32x18 grid bounds. Never centers on the slide canvas.
 */
export function fitAspectRatioInBox(
  ratio: string | { ratioW: number; ratioH: number },
  box: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>,
): ManualGeometryBox | null {
  const parsed = typeof ratio === 'string' ? parseAspectRatioPreset(ratio) : ratio
  if (!parsed || parsed.ratioW <= 0 || parsed.ratioH <= 0) return null
  if (![box.start_col, box.start_row, box.position_width, box.position_height].every(Number.isFinite)) {
    return null
  }
  const startCol = Math.max(1, Math.min(32.8, snapManualGrid(box.start_col)))
  const startRow = Math.max(1, Math.min(18.8, snapManualGrid(box.start_row)))
  const maxW = Math.max(0.2, snapManualGridFloor(GRID_END_COL - startCol))
  const maxH = Math.max(0.2, snapManualGridFloor(GRID_END_ROW - startRow))
  const availW = Math.min(Math.max(0.2, snapManualGridFloor(box.position_width)), maxW)
  const availH = Math.min(Math.max(0.2, snapManualGridFloor(box.position_height)), maxH)
  const scale = Math.min(availW / parsed.ratioW, availH / parsed.ratioH)
  const fitW = Math.max(0.2, Math.min(availW, snapManualGrid(parsed.ratioW * scale)))
  const fitH = Math.max(0.2, Math.min(availH, snapManualGrid(parsed.ratioH * scale)))
  return {
    start_col: startCol,
    start_row: startRow,
    position_width: fitW,
    position_height: fitH,
    auto_position: false,
  }
}

export function overlayManualGeometryOnLive(
  liveRect: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>,
  manualPos: ManualGeometryBox,
  uiManualGeometry?: UiManualGeometryState | null,
): ManualGeometryBox {
  if (!uiManualGeometry) {
    return {
      start_col: isManualGridStep(manualPos.start_col) ? snapManualGrid(manualPos.start_col) : manualPos.start_col,
      start_row: isManualGridStep(manualPos.start_row) ? snapManualGrid(manualPos.start_row) : manualPos.start_row,
      position_width: isManualGridStep(manualPos.position_width) ? snapManualGrid(manualPos.position_width) : manualPos.position_width,
      position_height: isManualGridStep(manualPos.position_height) ? snapManualGrid(manualPos.position_height) : manualPos.position_height,
      auto_position: false,
    }
  }
  const edited = new Set<ManualGeometryField>(uiManualGeometry.editedFields ?? [])
  const preset = uiManualGeometry.aspectRatioPreset ?? null
  if (preset && !edited.has('start_col') && !edited.has('start_row')) {
    const fitted = fitAspectRatioInBox(preset, liveRect)
    if (fitted) return fitted
  }
  const startCol = edited.has('start_col') ? manualPos.start_col : liveRect.start_col
  const startRow = edited.has('start_row') ? manualPos.start_row : liveRect.start_row
  const width = edited.has('position_width') ? manualPos.position_width : liveRect.position_width
  const height = edited.has('position_height') ? manualPos.position_height : liveRect.position_height
  return {
    start_col: isManualGridStep(startCol) ? snapManualGrid(startCol) : startCol,
    start_row: isManualGridStep(startRow) ? snapManualGrid(startRow) : startRow,
    position_width: isManualGridStep(width) ? snapManualGrid(width) : width,
    position_height: isManualGridStep(height) ? snapManualGrid(height) : height,
    auto_position: false,
  }
}

export function detectEditedPositionFields(
  previous: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height' | 'auto_position'>,
  next: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height' | 'auto_position'>,
  presets?: Record<string, GridPositionPresetLike>,
): ManualGeometryField[] {
  const changed: ManualGeometryField[] = []
  if (next.start_col !== previous.start_col) changed.push('start_col')
  if (next.start_row !== previous.start_row) changed.push('start_row')
  if (next.position_width !== previous.position_width) changed.push('position_width')
  if (next.position_height !== previous.position_height) changed.push('position_height')
  if (changed.length >= 2 && !next.auto_position && presets) {
    const matchesPreset = Object.values(presets).some(preset => (
      preset.start_col === next.start_col
      && preset.start_row === next.start_row
      && preset.width === next.position_width
      && preset.height === next.position_height
    ))
    if (matchesPreset) return [...MANUAL_GEOMETRY_ALL_FIELDS]
  }
  return changed
}

export function orderedManualFields(fields: Iterable<ManualGeometryField>): ManualGeometryField[] {
  const set = new Set<ManualGeometryField>(fields)
  return MANUAL_GEOMETRY_ALL_FIELDS.filter(field => set.has(field))
}

function readSummaryBox(value: unknown): ManualGeometryBox | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const rec = value as Record<string, unknown>
  const startCol = rec.start_col
  const startRow = rec.start_row
  const width = typeof rec.width === 'number' ? rec.width : rec.position_width
  const height = typeof rec.height === 'number' ? rec.height : rec.position_height
  if (
    typeof startCol !== 'number'
    || typeof startRow !== 'number'
    || typeof width !== 'number'
    || typeof height !== 'number'
    || ![startCol, startRow, width, height].every(Number.isFinite)
  ) return null
  return {
    start_col: startCol,
    start_row: startRow,
    position_width: width,
    position_height: height,
    auto_position: false,
  }
}

export function readCaptionSummaryBoxes(summary: Record<string, unknown> | null | undefined): {
  area: ManualGeometryBox | null
  imagePosition: ManualGeometryBox | null
  captionPosition: ManualGeometryBox | null
} {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) {
    return { area: null, imagePosition: null, captionPosition: null }
  }
  return {
    area: readSummaryBox(summary.area),
    imagePosition: readSummaryBox(summary.image_position),
    captionPosition: readSummaryBox(summary.caption_position),
  }
}

function toSummaryBox(box: ManualGeometryBox) {
  const endRow = snapManualGrid(box.start_row + box.position_height)
  const endCol = snapManualGrid(box.start_col + box.position_width)
  return {
    start_col: box.start_col,
    start_row: box.start_row,
    width: box.position_width,
    height: box.position_height,
    grid_row: `${box.start_row}/${endRow}`,
    grid_column: `${box.start_col}/${endCol}`,
  }
}

function boxesEqual(
  a: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>,
  b: Pick<ManualGeometryBox, 'start_col' | 'start_row' | 'position_width' | 'position_height'>,
): boolean {
  return Math.abs(a.start_col - b.start_col) < EQUAL_EPSILON
    && Math.abs(a.start_row - b.start_row) < EQUAL_EPSILON
    && Math.abs(a.position_width - b.position_width) < EQUAL_EPSILON
    && Math.abs(a.position_height - b.position_height) < EQUAL_EPSILON
}

export function buildUpdatedCaptionSummary(
  baseSummary: Record<string, unknown> | null,
  area: ManualGeometryBox,
  imagePosition: ManualGeometryBox,
  captionPosition: ManualGeometryBox,
): Record<string, unknown> {
  const cloned = baseSummary && typeof baseSummary === 'object' && !Array.isArray(baseSummary)
    ? JSON.parse(JSON.stringify(baseSummary)) as Record<string, unknown>
    : { version: 1, status: 'applied', component_type: 'TEXT_BOX' }
  return {
    ...cloned,
    status: 'applied',
    area: toSummaryBox(area),
    image_position: toSummaryBox(imagePosition),
    caption_position: toSummaryBox(captionPosition),
  }
}

export function withUpdatedCaptionSummary(
  config: unknown,
  captionElementId: string,
  summary: Record<string, unknown>,
): Record<string, unknown> {
  const base = config && typeof config === 'object' && !Array.isArray(config)
    ? JSON.parse(JSON.stringify(config)) as Record<string, unknown>
    : {}
  const infographic = base.infographic && typeof base.infographic === 'object' && !Array.isArray(base.infographic)
    ? base.infographic as Record<string, unknown>
    : {}
  return {
    ...base,
    captionElementId,
    infographic: {
      ...infographic,
      caption_row: JSON.parse(JSON.stringify(summary)),
    },
  }
}

/**
 * CA2-2436.B #4: Linked stage-name row planning.
 * Starts from the saved combined area (+ any live canvas drag/resize delta),
 * overlays ONLY user-edited fields, reserves the linked row ONCE directly
 * below the image, and rejects impossible fits BEFORE any request is sent.
 */
export function planCaptionedInfographicGeometry(
  input: CaptionedInfographicPlanInput,
): CaptionedInfographicPlanResult {
  const {
    operation,
    savedArea,
    savedImageBox,
    savedCaptionBox,
    liveImageBox,
    liveCaptionBox,
    manualPosition,
    uiManualGeometry,
    summary,
  } = input

  const captionHeight = Math.max(
    0.2,
    snapManualGrid(liveCaptionBox?.position_height ?? savedCaptionBox?.position_height ?? 1),
  )
  const captionGap = savedImageBox && savedCaptionBox
    ? Math.max(
        0.2,
        snapManualGrid(savedCaptionBox.start_row - (savedImageBox.start_row + savedImageBox.position_height)),
      )
    : 0.2
  const reservedHeight = snapManualGrid(captionGap + captionHeight)

  const refImage = savedImageBox ?? uiManualGeometry?.openingPosition ?? liveImageBox
  const dx = snapManualGrid(liveImageBox.start_col - refImage.start_col)
  const dy = snapManualGrid(liveImageBox.start_row - refImage.start_row)
  const dw = snapManualGrid(liveImageBox.position_width - refImage.position_width)
  const dh = snapManualGrid(liveImageBox.position_height - refImage.position_height)
  const draggedOrResized = Math.abs(dx) >= EQUAL_EPSILON
    || Math.abs(dy) >= EQUAL_EPSILON
    || Math.abs(dw) >= EQUAL_EPSILON
    || Math.abs(dh) >= EQUAL_EPSILON

  const baseCombinedArea: ManualGeometryBox = {
    start_col: snapManualGrid(savedArea.start_col + dx),
    start_row: snapManualGrid(savedArea.start_row + dy),
    position_width: snapManualGrid(savedArea.position_width + dw),
    position_height: snapManualGrid(savedArea.position_height + dh),
    auto_position: false,
  }

  const editedFields = new Set<ManualGeometryField>(uiManualGeometry?.editedFields ?? [])
  const hasPositionPreset = typeof uiManualGeometry?.positionPreset === 'string'
    && uiManualGeometry.positionPreset.trim().length > 0
    && uiManualGeometry.positionPreset.trim().toLowerCase() !== 'custom'
  // CA2-2547 §B: A typed Height is the picture's own height with the linked caption
  // directly below it. ONLY a position preset (where no custom height was typed)
  // represents the whole combined area with the caption reserved inside it.
  const usesTypedPictureHeight = Boolean(
    manualPosition
    && editedFields.has('position_height')
    && !hasPositionPreset,
  )

  const overlaid = manualPosition
    ? overlayManualGeometryOnLive(baseCombinedArea, manualPosition, uiManualGeometry)
    : baseCombinedArea

  let targetArea: ManualGeometryBox
  let imageHeight: number
  if (usesTypedPictureHeight) {
    const typedPictureHeight = overlaid.position_height
    if (!isManualGridStep(typedPictureHeight) || typedPictureHeight < 0.2) {
      return {
        ok: false,
        error: 'The Manual element position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.',
      }
    }
    imageHeight = snapManualGrid(typedPictureHeight)
    targetArea = {
      ...overlaid,
      position_height: snapManualGrid(imageHeight + reservedHeight),
    }
  } else {
    targetArea = overlaid
    if (!validateManualGeometryBox(targetArea)) {
      return {
        ok: false,
        error: 'The Manual element position is outside the slide grid. Use valid bounds in 0.2-cell steps and try again. Your element and settings were kept.',
      }
    }
    imageHeight = snapManualGrid(targetArea.position_height - reservedHeight)
    if (imageHeight < 0.2) {
      return {
        ok: false,
        error: 'The requested height is too small for both the infographic and its stage-name row. Increase the height and try again. Your element and settings were kept.',
      }
    }
  }

  const hasGeometryChange = Boolean(manualPosition) || draggedOrResized || !boxesEqual(targetArea, savedArea)

  const imagePosition: ManualGeometryBox = {
    start_col: targetArea.start_col,
    start_row: targetArea.start_row,
    position_width: targetArea.position_width,
    position_height: imageHeight,
    auto_position: false,
  }
  const captionPosition: ManualGeometryBox = {
    start_col: targetArea.start_col,
    start_row: snapManualGrid(targetArea.start_row + imageHeight + captionGap),
    position_width: targetArea.position_width,
    position_height: captionHeight,
    auto_position: false,
  }

  if (
    !validateManualGeometryBox(targetArea)
    || !validateManualGeometryBox(imagePosition)
    || !validateManualGeometryBox(captionPosition)
  ) {
    return {
      ok: false,
      error: 'The requested infographic and its stage-name row do not fit inside the slide grid. Adjust the size or position and try again. Your element and settings were kept.',
    }
  }

  if (operation === 'edit' && !hasGeometryChange) {
    const unchangedImage: ManualGeometryBox = {
      start_col: snapManualGrid(liveImageBox.start_col),
      start_row: snapManualGrid(liveImageBox.start_row),
      position_width: snapManualGrid(liveImageBox.position_width),
      position_height: snapManualGrid(liveImageBox.position_height),
      auto_position: false,
    }
    const unchangedCaption: ManualGeometryBox = liveCaptionBox
      ? {
          start_col: snapManualGrid(liveCaptionBox.start_col),
          start_row: snapManualGrid(liveCaptionBox.start_row),
          position_width: snapManualGrid(liveCaptionBox.position_width),
          position_height: snapManualGrid(liveCaptionBox.position_height),
          auto_position: false,
        }
      : savedCaptionBox
        ? { ...savedCaptionBox, auto_position: false }
        : captionPosition
    return {
      ok: true,
      hasGeometryChange: false,
      exactImageHeight: false,
      area: targetArea,
      requestPosition: unchangedImage,
      imagePosition: unchangedImage,
      captionPosition: unchangedCaption,
      updatedSummary: buildUpdatedCaptionSummary(summary, targetArea, unchangedImage, unchangedCaption),
    }
  }

  return {
    ok: true,
    hasGeometryChange,
    exactImageHeight: usesTypedPictureHeight,
    area: targetArea,
    requestPosition: operation === 'variation' ? targetArea : imagePosition,
    imagePosition,
    captionPosition,
    updatedSummary: buildUpdatedCaptionSummary(summary, targetArea, imagePosition, captionPosition),
  }
}
