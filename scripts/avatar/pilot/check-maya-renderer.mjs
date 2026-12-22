// Node 24. Only synthetic foreground pixels and decoded-image stand-ins.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

const file = path => new URL('../../../' + path + '.ts', import.meta.url).href
const directory = 'components/builder/voice-call/'
registerHooks({ resolve(id, context, next) {
  if (id === '@/lib/avatar-human-behavior') return next(file(id.slice(2)), context)
  if (id === './maya-call-face-warp') return next(file(directory + id.slice(2)), context)
  return next(id, context)
} })
const { loadMayaCallArt, mayaDeskPlan } = await import(file(directory + 'maya-call-art'))
const { warpMayaFace } = await import(file(directory + 'maya-call-face-warp'))
const face = { pieces: { eyes: { front: { half: 'half', closed: 'closed' } }, mouth: { front: { fv: 'fv' } } } }
const size = { width: 768, height: 768 }
let failed = '', decoded = 0, closed = 0
const requests = []
globalThis.fetch = async (url, options) => {
  requests.push({ url, options })
  return { ok: !url.endsWith('/' + failed), blob: async () => url }
}
globalThis.createImageBitmap = async url => {
  decoded++
  const [width, height] = url.includes('/eyes-') ? [312, 114] : url.includes('/mouth-') ? [220, 128]
    : url.includes('/face/') ? [604, 594] : [768, 768]
  return { width, height, url, close() { closed++ } }
}
function cue(epoch, positionMs, kind = 'welcome', preRollMs = 500) {
  const identity = { epoch, turnId: 't' + epoch, durationMs: 1600 }
  const speech = ['present', 'welcome'].includes(kind)
  const plan = { schema: 1, ...identity, preRollMs,
    head: speech ? null : { kind, startMs: 0, endMs: kind === 'greeting' ? 360 : 500 },
    hands: [{ id: 'a', kind, startMs: 100, peakMs: 500, endMs: 900 }],
    brows: [{ id: 'b', kind: 'lift', startMs: 300, peakMs: 500, endMs: 700 }] }
  return { identity, plan, clock: { phase: speech ? 'speech' : 'pre-speech', positionMs } }
}
for (const tier of ['motion', 'face']) {
  const { signal } = new AbortController()
  requests.length = 0
  const art = await loadMayaCallArt(tier, tier === 'motion' ? size : { width: 604, height: 594 }, face, signal)
  const draw = (sample, speaking = true, audible = false, reduced = false) => art.frame(sample, speaking, audible, reduced)
  assert.equal(draw(cue(0, 150)).kind, 'rest')
  assert.equal(await art.ready, true)
  assert.equal(draw(cue(0, 500)).kind, 'rest') // no late admission
  assert.equal(requests.length, tier === 'motion' ? 42 : 34)
  for (const { url, options } of requests) {
    assert.ok(url.startsWith('/api/avatar/pilot/maya-call/' + tier + '/'))
    assert.deepEqual(options, { credentials: 'same-origin', redirect: 'error', signal })
  }
  assert.match(art.overrides.get('fv').url, /mouth-front-fv.webp$/)
  assert.match(art.overrides.get('half').url, /eyes-front-half.webp$/)
  assert.match(art.overrides.get('closed').url, /eyes-front-closed.webp$/)
  for (const [i, kind] of ['present', 'welcome'].entries()) {
    const frame = t => draw(cue(i + 1, t, kind))
    assert.equal(frame(100).kind, 'rest')
    assert.equal(frame(500).brow, 1)
    assert.equal(frame(500).kind, tier === 'motion' ? kind : 'rest')
    assert.equal(frame(900).kind, 'rest')
  }
  assert.equal(draw(cue(3, 180, 'greeting'), false).kind, 'greeting')
  assert.equal(draw(cue(3, 181, 'greeting'), false, true).kind, 'rest')
  assert.equal(draw(cue(3, 182, 'greeting'), false).kind, 'rest')
  assert.equal(draw(cue(4, 250, 'yes'), false).kind, 'rest')
  assert.equal(draw(cue(5, 250, 'yes', 650), false).baked, true)
  assert.equal(draw(cue(6, 250, 'interest', 650), false).kind, 'interest')
  assert.equal(draw(null).kind, 'rest')
  assert.equal(draw(cue(6, 250, 'interest', 650), false).kind, 'rest')
  assert.equal(draw(cue(7, 500), true, true, true).brow, 0)
  assert.equal(draw(cue(7, 500), true, true, true).kind, 'rest')
  art.dispose()
  assert.equal(closed, decoded)
}
failed = 'present-2.webp'
const partial = await loadMayaCallArt('motion', size, face, new AbortController().signal)
assert.equal(await partial.ready, false)
assert.equal(partial.frame(cue(1, 500, 'present'), true, true, false).kind, 'rest')
assert.equal(partial.frame(cue(2, 500), true, true, false).kind, 'welcome')
partial.dispose()
failed = 'rest.webp'
assert.equal(await loadMayaCallArt('motion', size, face, new AbortController().signal), null)
assert.equal(await loadMayaCallArt('motion', size, face, AbortSignal.abort()), null)
assert.equal(decoded, closed)

const plan = mayaDeskPlan(size, 640, { panelCenterX: 320, deskTopY: 406 }, false)
assert.equal(plan.oy, 12)
assert.equal(plan.dst.h, 426)
const head = { x: 200, y: 180, angle: 'front', rot: 0, scale: 1 }
const writes = []
const ctx = { canvas: { width: 400, height: 420 },
  getImageData(x, y, width, height) {
    const data = new Uint8ClampedArray(width * height * 4)
    for (let p = 0; p < data.length; p += 4) {
      data[p] = Math.floor(p / 4 / width)
      data[p + 3] = (p / 4) % width < 50 ? 90 : 255
    }
    return { data, before: data.slice(), width, height }
  },
  putImageData({ data, before, width }, x, y) {
    assert.notDeepEqual(data, before)
    for (let p = 0; p < data.length; p += 4) {
      assert.equal(data[p + 3], before[p + 3])
      if (before[p + 3] === 90) assert.equal(data[p], before[p])
    }
    writes.push(y)
  },
}
const warp = (mouth, brow) => warpMayaFace(ctx, { k: 1, ox: 0, oy: 0 }, head, mouth, brow)
warp({ mouth: 'closed' }, 0)
warp({ mouth: 'ah', previousMouth: 'mbp', mouthMix: 0 }, 0)
assert.deepEqual(writes, [])
warp({ mouth: 'ah' }, 1)
assert.deepEqual(writes, [304, 4])
console.log('Maya renderer synthetic checks passed. Both tiers, admission, cancellation, readiness, fallback, desk, jaw, brow and alpha.')
