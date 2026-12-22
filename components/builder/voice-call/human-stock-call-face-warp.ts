import type { CompanionFace, FaceHead, FaceMouth } from '@/lib/studio/voice/companion-face'

type FrontPatch = NonNullable<CompanionFace['patch']['front']>
type FramePlan = { k: number; ox: number; oy: number }
type MouthSample = { mouth: FaceMouth; previousMouth?: FaceMouth; mouthMix?: number }

const opening: Record<FaceMouth, number> = {
  closed: 0, mbp: 0, fv: 0, slight: 4, ee: 6, oo: 9, oh: 15, ah: 22, smile: 3,
}
const opacityFloor = 248
const smooth = (t: number) => t * t * (3 - 2 * t)

type Region = {
  left: number; right: number; top: number; bottom: number; crest: number
  sideFeather: number; direction: 1 | -1
}
type Point = { x: number; y: number; weight: number; safeDistance: number }

/** Use each stock tier's authored face coordinates. Move chin skin before drawing any lip layer. */
export function createHumanStockFaceWarp(patch: FrontPatch, head: FaceHead) {
  const { mouth, eyes, brows } = patch
  const lipEdge = mouth.y + mouth.h
  const browEdge = Math.min(brows.y + brows.h, eyes.y)
  const cosine = Math.cos(head.rot)
  const sine = Math.sin(head.rot)

  function lane({ left, right, top, bottom, crest, direction, sideFeather }: Region) {
    let cache: { key: string; x0: number; y0: number; w: number; h: number; points: Point[] } | undefined

    return (context: CanvasRenderingContext2D, plan: FramePlan, amount: number) => {
      const scale = plan.k * head.scale
      if (head.angle !== 'front' || scale <= 0 || ![scale, plan.ox, plan.oy, amount].every(Number.isFinite)
        || amount < .01 || top >= crest || crest >= bottom) return
      const { width, height } = context.canvas
      const hx = plan.ox + plan.k * head.x
      const hy = plan.oy + plan.k * head.y
      const key = [width, height, scale, hx, hy].join('/')

      if (cache?.key !== key) {
        const corners = [[left, top], [right, top], [left, bottom], [right, bottom]]
        const x = corners.map(([lx, ly]) => hx + scale * (cosine * lx - sine * ly))
        const y = corners.map(([lx, ly]) => hy + scale * (sine * lx + cosine * ly))
        const x0 = Math.max(0, Math.floor(Math.min(...x)) - 2)
        const y0 = Math.max(0, Math.floor(Math.min(...y)) - 2)
        const w = Math.min(width, Math.ceil(Math.max(...x)) + 2) - x0
        const h = Math.min(height, Math.ceil(Math.max(...y)) + 2) - y0
        if (w < 2 || h < 2) return
        const points: Point[] = []
        // The one-and-a-half-pixel guard keeps all four bilinear source texels below
        // the transformed lip boundary, even when the head anchor is rotated.
        const guard = direction > 0 ? 1.5 / scale : 1
        for (let row = 0; row < h; row++) for (let column = 0; column < w; column++) {
          const dx = (column + x0 + .5 - hx) / scale
          const dy = (row + y0 + .5 - hy) / scale
          const lx = cosine * dx + sine * dy
          const ly = cosine * dy - sine * dx
          if (lx <= left || lx >= right || ly <= top || ly >= bottom) continue
          const side = Math.min(1, (lx - left) / sideFeather, (right - lx) / sideFeather)
          const vertical = ly < crest ? (ly - top) / (crest - top) : (bottom - ly) / (bottom - crest)
          const safeDistance = (direction > 0 ? ly - top : bottom - ly) - guard
          if (safeDistance > 0) points.push({ x: column, y: row, weight: smooth(side) * smooth(vertical), safeDistance })
        }
        cache = { key, x0, y0, w, h, points }
      }

      const { x0, y0, w, h, points } = cache
      if (!points.length) return
      const output = context.getImageData(x0, y0, w, h)
      const source = output.data.slice()
      let changed = false
      for (const point of points) {
        const at = (point.y * w + point.x) * 4
        if (source[at + 3] < opacityFloor) continue
        const move = Math.min(amount * point.weight, point.safeDistance) * scale
        if (move < .015) continue
        const sx = point.x + direction * move * sine
        const sy = point.y - direction * move * cosine
        const ix = Math.floor(sx), iy = Math.floor(sy)
        if (ix < 0 || iy < 0 || ix + 1 >= w || iy + 1 >= h) continue
        const nw = (iy * w + ix) * 4
        const sw = nw + w * 4
        if (Math.min(source[nw + 3], source[nw + 7], source[sw + 3], source[sw + 7]) < opacityFloor) continue
        const fx = sx - ix, fy = sy - iy
        for (let shift = 0; shift < 3; shift++) {
          const upper = source[nw + shift] * (1 - fx) + source[nw + 4 + shift] * fx
          const lower = source[sw + shift] * (1 - fx) + source[sw + 4 + shift] * fx
          const value = Math.round(upper * (1 - fy) + lower * fy)
          output.data[at + shift] = value
          changed ||= value !== source[at + shift]
        }
      }
      if (changed) context.putImageData(output, x0, y0)
    }
  }

  const moveJaw = lane({ left: mouth.x, right: mouth.x + mouth.w,
    top: lipEdge, crest: lipEdge + mouth.h * .24, bottom: lipEdge + mouth.h * .64,
    direction: 1, sideFeather: mouth.w * .36 })
  const moveBrow = lane({ left: brows.x, right: brows.x + brows.w,
    top: brows.y, crest: brows.y + (browEdge - brows.y) * .63, bottom: browEdge,
    direction: -1, sideFeather: brows.w * .12 })

  return {
    jaw(context: CanvasRenderingContext2D, plan: FramePlan, sample: MouthSample) {
      const mix = Math.min(1, Math.max(0, sample.mouthMix ?? 1))
      const previous = opening[sample.previousMouth ?? sample.mouth]
      const depth = previous + (opening[sample.mouth] - previous) * mix
      moveJaw(context, plan, depth * mouth.h / 128 * .66)
    },
    brow(context: CanvasRenderingContext2D, plan: FramePlan, weight: number) {
      const amount = Math.min(4.2, (browEdge - brows.y) * .055) * Math.min(1, Math.max(0, weight))
      moveBrow(context, plan, amount)
    },
  }
}
