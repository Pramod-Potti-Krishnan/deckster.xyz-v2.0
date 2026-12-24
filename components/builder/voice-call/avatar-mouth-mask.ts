import {
  FALLBACK_SLIGHT_REST, sampleArticulationPlan, sampleSpeechShapes, stepFallbackSlightMouth,
  type FallbackSlightMemory, type SpeechShape,
} from '@/lib/avatar-speech-shapes'
import { restAtSilence } from '@/lib/avatar-paint-clock'
import type { UtteranceTimingSignal } from '@/lib/studio-voice-timing'
import type { DrawPlan } from '@/lib/studio-voice-call-ui'
import type { MouthMaskTarget } from '@/lib/avatar-pilot-pack'

export { FALLBACK_SLIGHT_REST, v1SpeechShapeIndex } from '@/lib/avatar-speech-shapes'

interface ShapeSample {
  mouth: SpeechShape
  previousMouth: SpeechShape
  mouthMix: number
}

const closed: ShapeSample = { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 }

export function readSpeechMouth(
  signal: UtteranceTimingSignal | null,
  level: number,
  nowMs: number,
  speaking: boolean,
  reduced: boolean,
  memory: FallbackSlightMemory,
  crispContacts = false,
): { sample: ShapeSample; memory: FallbackSlightMemory } {
  const seconds = signal?.mediaTimeSec?.()
  if (!speaking || reduced || !signal?.active || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return { sample: closed, memory: FALLBACK_SLIGHT_REST }
  }
  if (crispContacts && restAtSilence(signal, seconds * 1000)) {
    return { sample: closed, memory: FALLBACK_SLIGHT_REST }
  }
  if (signal.speechMode === 'aligned' && signal.articulationPlan) {
    return { sample: sampleArticulationPlan(signal.articulationPlan, seconds), memory: FALLBACK_SLIGHT_REST }
  }
  if (signal.speechMode === 'aligned' && signal.speechShapes) {
    return { sample: sampleSpeechShapes(signal.speechShapes, seconds, { crispContacts }), memory: FALLBACK_SLIGHT_REST }
  }
  if (signal.speechMode === 'level') {
    return stepFallbackSlightMouth({
      speaking: true, reduced, nowMs, level,
      audioTimeMs: seconds * 1000,
      getAmplitudeAt: time => signal.getAmplitudeAt(time),
    }, memory)
  }
  return { sample: closed, memory: FALLBACK_SLIGHT_REST }
}

interface MouthReference {
  bitmap: CanvasImageSource
  aperture: MouthMaskTarget
}

interface MouthComposite {
  target: MouthMaskTarget
  prior: MouthReference
  current: MouthReference
  blend: number
}

function ellipseExtents(target: MouthMaskTarget) {
  const { rx, ry, rotation } = target
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  return {
    halfWidth: Math.hypot(rx * cos, ry * sin),
    halfHeight: Math.hypot(rx * sin, ry * cos),
  }
}

/** Inner feather in native pixels. Pixel centers outside the rotated ellipse are transparent. */
export function mouthMaskAlpha(target: MouthMaskTarget, x: number, y: number): number {
  return rotatedMaskAlpha(target, x, y, Math.cos(target.rotation), Math.sin(target.rotation))
}

function rotatedMaskAlpha(target: MouthMaskTarget, x: number, y: number, cos: number, sin: number): number {
  const dx = x - target.cx
  const dy = y - target.cy
  const u = (dx * cos + dy * sin) / target.rx
  const v = (dy * cos - dx * sin) / target.ry
  const radius = Math.hypot(u, v)
  if (radius >= 1) return 0
  if (!radius) return 255
  const gradient = Math.hypot(u / target.rx, v / target.ry) / radius
  return Math.round(255 * Math.min(1, (1 - radius) / (3 * gradient)))
}

/** Blend registered talk pixels on transparent scratch, then composite only the target aperture. */
export function createMouthMaskPainter(makeCanvas = () => document.createElement('canvas')) {
  let patch: HTMLCanvasElement | undefined
  let matte: HTMLCanvasElement | undefined
  const bands: [number, number, number, number][] = []
  let lastMatte: { target: MouthMaskTarget; k: number; localX: number; localY: number } | undefined

  return (
    context: CanvasRenderingContext2D,
    tier: { width: number; height: number },
    plan: DrawPlan,
    offsetY: number,
    input: MouthComposite,
  ): boolean => {
    const { target, prior, current } = input
    if (target.angle !== prior.aperture.angle || target.angle !== current.aperture.angle) return false
    const { k, ox } = plan
    const oy = plan.oy + offsetY
    if (!Number.isFinite(k) || k <= 0 || !Number.isFinite(ox) || !Number.isFinite(oy)) return false
    const { halfWidth, halfHeight } = ellipseExtents(target)
    if (Math.ceil(target.cx + halfWidth) - Math.floor(target.cx - halfWidth) > tier.width ||
        Math.ceil(target.cy + halfHeight) - Math.floor(target.cy - halfHeight) > tier.height) return false

    // Apply the feather in backing-store pixels after scaling. Resampling a native mask
    // can otherwise carry colour across the ellipse at fractional scales or offsets.
    const centerX = ox + target.cx * k
    const centerY = oy + target.cy * k
    const x = Math.max(0, Math.floor(centerX - halfWidth * k))
    const y = Math.max(0, Math.floor(centerY - halfHeight * k))
    const width = Math.min(context.canvas.width, Math.ceil(centerX + halfWidth * k)) - x
    const height = Math.min(context.canvas.height, Math.ceil(centerY + halfHeight * k)) - y
    if (width < 1 || height < 1) return false
    const localX = centerX - x
    const localY = centerY - y
    patch ??= makeCanvas()
    matte ??= makeCanvas()
    if (patch.width !== width) patch.width = width
    if (patch.height !== height) patch.height = height
    const scratch = patch.getContext('2d')
    if (!scratch) return false
    scratch.clearRect(0, 0, width, height)
    const blend = Math.min(1, Math.max(0, input.blend))
    for (const [source, alpha] of [[prior, 1 - blend], [current, blend]] as const) {
      if (alpha <= 0) continue
      const mask = source.aperture
      scratch.save()
      scratch.globalAlpha = alpha
      scratch.globalCompositeOperation = 'lighter'
      scratch.translate(localX, localY)
      scratch.scale(k, k)
      scratch.rotate(target.rotation)
      scratch.scale(target.rx / mask.rx, target.ry / mask.ry)
      scratch.rotate(-mask.rotation)
      scratch.translate(-mask.cx, -mask.cy)
      scratch.drawImage(source.bitmap, 0, 0, tier.width, tier.height)
      scratch.restore()
    }
    if (lastMatte?.target !== target || lastMatte.k !== k ||
        lastMatte.localX !== localX || lastMatte.localY !== localY ||
        matte.width !== width || matte.height !== height) {
      matte.width = width
      matte.height = height
      const mask = matte.getContext('2d')
      if (!mask) return false
      const image = mask.createImageData(width, height)
      bands.length = 0
      const cos = Math.cos(target.rotation)
      const sin = Math.sin(target.rotation)
      for (let row = 0; row < height; row++) {
        let first = width, last = -1
        for (let column = 0; column < width; column++) {
          const alpha = rotatedMaskAlpha(
            target, (x + column + 0.5 - ox) / k, (y + row + 0.5 - oy) / k, cos, sin,
          )
          image.data[(row * width + column) * 4 + 3] = alpha
          if (alpha) { first = Math.min(first,column); last = column }
        }
        if (first <= last) {
          const span = last - first + 1
          const previous = bands[bands.length - 1]
          if (previous && previous[0] === first && previous[2] === span && previous[1]+previous[3] === row) {
            previous[3]++
          } else {
            bands.push([first,row,span,1])
          }
        }
      }
      mask.putImageData(image, 0, 0)
      lastMatte = { target, k, localX, localY }
    }
    scratch.save()
    scratch.globalCompositeOperation = 'destination-in'
    scratch.drawImage(matte, 0, 0)
    scratch.restore()
    context.save()
    context.setTransform(1, 0, 0, 1, 0, 0)
    // Restrict the final write to concrete samples: a 1:1 canvas blit can filter
    // transparent pixels into the backing pixels in the registration box's corners.
    for (const [first,row,length,rows] of bands) {
      context.drawImage(patch, first, row, length, rows, x+first, y+row, length, rows)
    }
    context.restore()
    return true
  }
}
