import { TILE_CHIP_MAX_SIZE, TILE_CORNER_MARGIN_PX, TILE_DEFAULT_WIDTH_RATIO } from './avatar-tile-playback'
import type { TileRect } from './studio-comp3-floating-tile'

export const STUDIO_COMP3_CALL_TILE_ENABLED = process.env.NEXT_PUBLIC_STUDIO_COMP3_CALL_TILE_ENABLED === 'true'

const SLIDE_WIDTH = 1920
const SLIDE_HEIGHT = 1080
const MAX_BOXES = 200
const PAINTED_BOX_RETRIES = 6
const PAINTED_BOX_RETRY_MS = 500

export interface StudioCallSlideIdentity {
  index: number
  id: string
}

type PaintedBoxes = { settled: boolean; boxes: TileRect[] }

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

export function isStudioSlideShownNotice(value: unknown): boolean {
  const notice = record(value)
  return !!notice && Object.keys(notice).length === 4
    && ['type', 'version', 'slideIndex', 'slideId'].every(key => Object.hasOwn(notice, key))
    && notice.type === 'deckster:slide-shown' && notice.version === 1
    && typeof notice.slideIndex === 'number' && Number.isSafeInteger(notice.slideIndex) && notice.slideIndex >= 0
    && typeof notice.slideId === 'string' && notice.slideId.length > 0 && notice.slideId === notice.slideId.trim()
}

function readBox(value: unknown): TileRect | null {
  const box = record(value)
  if (!box) return null
  const { x, y, w, h } = box
  if (typeof x !== 'number' || typeof y !== 'number' || typeof w !== 'number' || typeof h !== 'number'
    || ![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0
    || x + w > SLIDE_WIDTH || y + h > SLIDE_HEIGHT) return null
  return { x, y, width: w, height: h }
}

/** The caller proves request correlation and frame ownership before passing a reply here. */
export function readStudioCallPaintedBoxes(reply: unknown, identity: StudioCallSlideIdentity): PaintedBoxes | null {
  const value = record(reply)
  if (!value || value.success !== true || value.action !== 'getPaintedBoxes' || value.version !== 1
    || value.slideId !== identity.id || value.slideIndex !== identity.index
    || typeof value.settled !== 'boolean' || !Array.isArray(value.boxes) || value.boxes.length > MAX_BOXES) return null
  const slide = record(value.slide)
  if (!slide || slide.x !== 0 || slide.y !== 0 || slide.w !== SLIDE_WIDTH || slide.h !== SLIDE_HEIGHT) return null

  const boxes: TileRect[] = []
  for (const candidate of value.boxes) {
    const box = readBox(candidate)
    if (!box) return null
    boxes.push(box)
  }
  return { settled: value.settled, boxes }
}

/** Only a complete but unsettled response gets another request. */
export async function settleStudioCallPaintedBoxes(
  identity: StudioCallSlideIdentity,
  send: () => Promise<unknown>,
  wait: (ms: number) => Promise<void>,
  isCurrent: () => boolean,
): Promise<TileRect[] | null> {
  for (let attempt = 0; attempt <= PAINTED_BOX_RETRIES && isCurrent(); attempt += 1) {
    const reply = readStudioCallPaintedBoxes(await send(), identity)
    if (!isCurrent() || !reply) return null
    if (reply.settled) return reply.boxes
    if (attempt < PAINTED_BOX_RETRIES) await wait(PAINTED_BOX_RETRY_MS)
  }
  return null
}

export function overlapsStudioCallRect(a: TileRect, b: TileRect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y
}

export function containsStudioCallRect(outer: TileRect, inner: TileRect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.width <= outer.x + outer.width
    && inner.y + inner.height <= outer.y + outer.height
}

export function projectStudioCallSlide(frame: TileRect, clientWidth: number, clientHeight: number): TileRect | null {
  if (![frame.x, frame.y, frame.width, frame.height, clientWidth, clientHeight].every(Number.isFinite)
    || frame.width <= 0 || frame.height <= 0 || clientWidth <= 0 || clientHeight <= 0) return null
  const fitted = Math.min(clientWidth / SLIDE_WIDTH, clientHeight / SLIDE_HEIGHT)
  // If Reveal's minimum scale would crop the slide, no corner can be verified.
  if (fitted < 0.1) return null
  const scale = Math.min(3, fitted)
  const width = scale * SLIDE_WIDTH * (frame.width / clientWidth)
  const height = scale * SLIDE_HEIGHT * (frame.height / clientHeight)
  return { x: frame.x + (frame.width - width) / 2, y: frame.y + (frame.height - height) / 2, width, height }
}

export function chooseStudioCallCorner(
  slide: TileRect,
  boxes: readonly TileRect[],
  obstacles: readonly TileRect[],
  visible: (rect: TileRect) => boolean,
): TileRect | null {
  const width = slide.width * TILE_DEFAULT_WIDTH_RATIO
  const height = width * (SLIDE_HEIGHT / SLIDE_WIDTH)
  const margin = TILE_CORNER_MARGIN_PX
  if (width + 2 * margin > slide.width || height + 2 * margin > slide.height) return null

  const projected = boxes.map(box => ({
    x: slide.x + box.x * slide.width / SLIDE_WIDTH,
    y: slide.y + box.y * slide.height / SLIDE_HEIGHT,
    width: box.width * slide.width / SLIDE_WIDTH,
    height: box.height * slide.height / SLIDE_HEIGHT,
  }))
  const left = slide.x + margin
  const right = slide.x + slide.width - margin - width
  const top = slide.y + margin
  const bottom = slide.y + slide.height - margin - height
  const candidates = [{ x: right, y: bottom }, { x: left, y: bottom }, { x: right, y: top }, { x: left, y: top }]
  return candidates.map(position => ({ ...position, width, height })).find(rect =>
    obstacles.every(box => !overlapsStudioCallRect(rect, box))
    && projected.every(box => !overlapsStudioCallRect(rect, box))
    && visible(rect)) ?? null
}

/** The chip uses reserved call space outside the painted slide or its unresolved frame. */
export function studioCallChipRect(dock: TileRect, occupiedCanvas: TileRect | null): TileRect | null {
  const width = Math.min(dock.width, TILE_CHIP_MAX_SIZE.width)
  const height = TILE_CHIP_MAX_SIZE.height
  if (width < 144 || dock.height < height) return null
  const chip = { x: dock.x + (dock.width - width) / 2, y: dock.y + (dock.height - height) / 2, width, height }
  return occupiedCanvas && overlapsStudioCallRect(chip, occupiedCanvas) ? null : chip
}
