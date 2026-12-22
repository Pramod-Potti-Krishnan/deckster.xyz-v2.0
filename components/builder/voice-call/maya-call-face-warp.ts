import type { FaceHead, FaceMouth } from '@/lib/studio/voice/companion-face'

type Mouth = { mouth: FaceMouth; previousMouth?: FaceMouth; mouthMix?: number }
const depth = { closed: 0, mbp: 0, fv: 0, slight: 4, ee: 6, oo: 9, oh: 15, ah: 22, smile: 3 }
const clamp = (v: number) => Math.min(1, Math.max(0, v))
function smooth(v: number) {
  const t = clamp(v)
  return t * t * (3 - 2 * t)
}
const skin = (alpha: number) => smooth((alpha - 235) / 15)

// Inverse of the review's chin stretch. No displacement at either neck join.
function jawShift(x: number, y: number, down: number) {
  const u = (x / 106) ** 2
  const start = 137 - 10 * u, crest = 156 - 16 * u
  if (y <= start || y >= 224 || !down) return 0
  let lo = y < crest + down ? start : crest
  let hi = y < crest + down ? crest : 224
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2
    const t = mid < crest ? (mid - start) / (crest - start) : (224 - mid) / (224 - crest)
    if (mid + down * smooth(t) < y) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2 - y
}

/** Work only on small disjoint windows of the newly painted transparent foreground. */
export function warpMayaFace(ctx: CanvasRenderingContext2D, plan: { k: number; ox: number; oy: number },
  head: FaceHead, mouth: Mouth, brow: number, tongue = 0) {
  const k = plan.k * head.scale, px = plan.ox + plan.k * head.x, py = plan.oy + plan.k * head.y
  if (!Number.isFinite(k) || k <= 0 || head.angle !== 'front') return
  const co = Math.cos(head.rot), si = Math.sin(head.rot)
  function region(kind: 'jaw' | 'brow' | 'tongue', amount: number, left: number, right: number, top: number, bottom: number) {
    const corners = [[left, top], [left, bottom], [right, top], [right, bottom]]
    const xs = corners.map(([x, y]) => px + k * (co * x - si * y))
    const ys = corners.map(([x, y]) => py + k * (si * x + co * y))
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 3)
    const y0 = Math.max(0, Math.floor(Math.min(...ys)) - 3)
    const w = Math.min(ctx.canvas.width, Math.ceil(Math.max(...xs)) + 3) - x0
    const h = Math.min(ctx.canvas.height, Math.ceil(Math.max(...ys)) + 3) - y0
    if (w < 3 || h < 3) return
    const image = ctx.getImageData(x0, y0, w, h)
    const out = image.data, src = out.slice()
    const floor = kind === 'jaw' ? 236 : kind === 'tongue' ? 250 : 248
    let changed = false
    for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
      const p = (row * w + col) * 4
      if (src[p + 3] < floor) continue
      const dx = (x0 + col + .5 - px) / k, dy = (y0 + row + .5 - py) / k
      const x = co * dx + si * dy, y = co * dy - si * dx
      if (x <= left || x >= right || y <= top || y >= bottom) continue
      let move: number, weight = 1
      if (kind === 'jaw') {
        move = jawShift(x, y, amount * (1 - smooth((Math.abs(x) - 24) / 82)) * skin(src[p + 3]))
        if (Math.abs(move * k) < .015) continue
      } else if (kind === 'brow') {
        move = Math.min(bottom - y - .5, amount * smooth((143 - Math.abs(x)) / 25) * smooth((y - top) / 20) * smooth((bottom - y) / 14))
        if (move <= .01) continue
      } else {
        const radius = Math.hypot((x + 2) / 28, (y - 91) / 11)
        const edge = smooth((1 - radius) / .56)
        move = Math.min(bottom - y - 1, amount * edge)
        if (move <= .01) continue
        weight = edge * .78
      }
      const sx = col - move * k * si, sy = row + move * k * co
      const ix = Math.floor(sx), iy = Math.floor(sy)
      if (ix < 0 || iy < 0 || ix + 1 >= w || iy + 1 >= h) continue
      const a = (iy * w + ix) * 4, b = a + 4, c = a + 4 * w, d = c + 4
      const alpha = Math.min(src[a + 3], src[b + 3], src[c + 3], src[d + 3])
      if (alpha < floor) continue
      if (kind === 'jaw') weight = skin(alpha)
      const fx = sx - ix, fy = sy - iy
      for (let j = 0; j < 3; j++) {
        const sample = (src[a+j] * (1-fx) + src[b+j] * fx) * (1-fy) + (src[c+j] * (1-fx) + src[d+j] * fx) * fy
        out[p+j] = Math.round(src[p+j] + (sample - src[p+j]) * weight)
        changed ||= out[p+j] !== src[p+j]
      }
    }
    if (changed) ctx.putImageData(image, x0, y0)
  }
  const prior = depth[mouth.previousMouth ?? mouth.mouth]
  const down = prior + (depth[mouth.mouth] - prior) * clamp(mouth.mouthMix ?? 1)
  if (down >= .01) region('jaw', down, -106, 106, 127, 224)
  if (4.2 * brow > .03) region('brow', 4.2 * clamp(brow), -143, 143, -173, -108)
  if (tongue >= .3 && mouth.mouth !== 'closed' && mouth.mouth !== 'mbp' && mouth.mouth !== 'fv') {
    region('tongue', Math.min(tongue, 6.5), -30, 26, 80, 102)
  }
}
