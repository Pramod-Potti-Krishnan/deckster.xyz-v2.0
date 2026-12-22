// Independent offline check of the reviewed stock art and the call renderer's face-warp bounds.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHumanStockFaceWarp } from '../../../components/builder/voice-call/human-stock-call-face-warp.ts'
import { humanStockDeskPlan } from '../../../components/builder/voice-call/human-stock-call-desk.ts'

const run = process.argv[2]
const verifyRelease = process.argv[3] !== '--review-only'
assert.ok(run && isAbsolute(run) && realpathSync(run) === run, 'Pass the canonical Avatar build root')
assert.ok(process.argv.length === 3 || (process.argv.length === 4 && !verifyRelease))
const project = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const { createCanvas, loadImage } = createRequire(join(run, 'tools/package.json'))('@napi-rs/canvas')
const cast = join(run, 'out/C2/gpt-hand-cast')
const stage = join(run, 'stage/gpt-human-release')
const people = ['arjun', 'gabe', 'kofi', 'hana', 'noor', 'lucia', 'dottie']
const tiers = ['motion', 'face']
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const equalMembers = (actual, expected) => assert.deepEqual([...actual].sort(), [...expected].sort())
function bytes(path) {
  const stat = lstatSync(path)
  assert.ok(stat.isFile() && stat.nlink === 1 && realpathSync(path) === path, 'Expected a regular isolated asset')
  const body = readFileSync(path)
  assert.ok(body.length > 0)
  return body
}
const json = path => JSON.parse(bytes(path))
const approved = bytes(join(cast, 'owner-approval.json'))
assert.equal(digest(approved), '550cdffb61c0e7c47238330ce79ada74b0f9343f675363e3da191ab2b1e979c8')
const owner = JSON.parse(approved)
assert.equal(owner.verdict, 'approved')
equalMembers(Object.keys(owner.people), people)
assert.equal(digest(bytes(join(cast, 'proof.json'))), owner.proofSHA256)
assert.equal(digest(bytes(join(cast, 'index.html'))), owner.pageSHA256)
const listing = bytes(join(stage, 'inventory.tsv'))
assert.equal(digest(listing), 'cace2c2e69f53b6ba62d27225f96d8e23af3a703324c810dba5311ffc8ad5ddc')
const expectedOverlay = new Map(listing.toString('utf8').trimEnd().split('\n').map(row => {
  const [name, size, sha] = row.split('\t')
  return [name, { size: Number(size), sha }]
}))

const deployment = join(project, 'pilot-assets/human-call')
const release = verifyRelease ? json(join(deployment, 'index.json')) : null
if (release) {
  assert.equal(release.schema, 1)
  equalMembers(Object.keys(release.bundles), people)
}

async function decode(body, { width, height }) {
  const image = await loadImage(body)
  assert.equal(image.width, width)
  assert.equal(image.height, height)
  const context = createCanvas(width, height).getContext('2d')
  context.drawImage(image, 0, 0)
  return context
}

function verifyWarp(context, base) {
  const { width, height } = base.size
  const head = base.face.heads[base.neutral]
  const patch = base.face.patch.front
  const warp = createHumanStockFaceWarp(patch, head)
  const plan = { k: 1, ox: 0, oy: 0 }
  // Preserve the decoded bytes during writeback. The native Canvas converts
  // colors at the round trip, which would mask which pixels the warp changed.
  const before = context.getImageData(0, 0, width, height).data
  const actual = before.slice()
  const pixels = {
    canvas: { width, height },
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let row = 0; row < h; row++) {
        const at = ((y + row) * width + x) * 4
        data.set(actual.subarray(at, at + w * 4), row * w * 4)
      }
      return { data, width: w, height: h }
    },
    putImageData({ data, width: w, height: h }, x, y) {
      for (let row = 0; row < h; row++) {
        const at = (y + row) * width * 4 + x * 4
        actual.set(data.subarray(row * w * 4, (row + 1) * w * 4), at)
      }
    },
  }
  warp.jaw(pixels, plan, { mouth: 'closed', previousMouth: 'closed', mouthMix: 1 })
  assert.deepEqual(actual, before, 'A closed mouth must keep the original chin')
  const regions = [
    { run: () => warp.jaw(pixels, plan, { mouth: 'ah', previousMouth: 'closed', mouthMix: 1 }),
      top: patch.mouth.y + patch.mouth.h, bottom: patch.mouth.y + patch.mouth.h * 1.64,
      left: patch.mouth.x, right: patch.mouth.x + patch.mouth.w },
    { run: () => warp.brow(pixels, plan, 1), top: patch.brows.y,
      bottom: Math.min(patch.brows.y + patch.brows.h, patch.eyes.y),
      left: patch.brows.x, right: patch.brows.x + patch.brows.w },
  ]
  const sine = Math.sin(head.rot), cosine = Math.cos(head.rot)
  for (const { run, top, bottom, left, right } of regions) {
    actual.set(before)
    run()
    let changed = 0
    for (let at = 0; at < before.length; at += 4) {
      assert.equal(actual[at + 3], before[at + 3], 'Warp must preserve the silhouette')
      if (actual[at] === before[at] && actual[at + 1] === before[at + 1] && actual[at + 2] === before[at + 2]) continue
      changed++
      const px = (at / 4 % width + .5 - head.x) / head.scale
      const py = (Math.floor(at / 4 / width) + .5 - head.y) / head.scale
      const x = cosine * px + sine * py
      const y = cosine * py - sine * px
      assert.ok(x > left && x < right && y > top && y < bottom, 'Face warp leaked into another lane')
    }
    assert.ok(changed > 20, 'The configured face warp must produce visible movement')
  }
}

const results = []
for (const id of people) {
  let bundle
  if (release) {
    bundle = bytes(join(deployment, `${id}.bin`))
    assert.equal(bundle.length, release.bundles[id])
    const prefix = `${id}/`
    const entries = Object.entries(release.files).filter(([path]) => path.startsWith(prefix))
    const locations = new Map()
    let end = 0
    for (const [path, row] of entries.sort(([, a], [, b]) => a.offset - b.offset)) {
      assert.ok(Number.isSafeInteger(row.bytes) && row.bytes > 0 && row.bytes <= 2 ** 21)
      if (locations.has(row.offset)) {
        assert.deepEqual(row, locations.get(row.offset), `Alias changed the physical slot for ${path}`)
        continue
      }
      assert.equal(row.offset, end, `Gap or overlap for ${path}`)
      locations.set(row.offset, row)
      end += row.bytes
      assert.ok(end <= bundle.length)
      assert.equal(digest(bundle.subarray(row.offset, end)), row.sha256, `Runtime bytes changed for ${path}`)
    }
    assert.equal(end, bundle.length)
  }

  for (const tier of tiers) {
    const prefix = `${id}/${tier}/behavior/`
    const source = join(stage, 'packs', prefix)
    const base = json(join(run, 'out/C3/packs', id, tier, 'manifest.json'))
    const plan = json(join(source, 'manifest.json'))
    const evidence = owner.people[id][tier]
    const runtime = path => {
      const row = release.files[path]
      assert.ok(row, `Missing ${path}`)
      return bundle.subarray(row.offset, row.offset + row.bytes)
    }

    assert.deepEqual([plan.id, plan.tier, plan.anchor, plan.reviewArtSHA256], [id, tier, base.neutral, evidence.reviewArtSHA256])
    assert.equal(base.face.heads[base.neutral].angle, 'front')
    equalMembers(Object.keys(plan.head), id === 'noor' ? ['greeting'] : ['greeting', 'yes'])
    assert.ok(Object.values(plan.head).every(cels => cels.length === 10))
    const gestures = plan.hands.present ?? []
    assert.equal(gestures.length, tier === 'face' ? 0 : id === 'arjun' ? 3 : 5)
    assert.equal(Object.keys(plan.mouthOverrides).length, id === 'arjun' ? 18 : 0)
    const names = [plan.rest, ...Object.values(plan.head).flat(), ...gestures, ...Object.values(plan.mouthOverrides)]
    assert.equal(new Set(names).size, names.length)

    for (const name of [...names, 'manifest.json']) {
      const { size, sha } = expectedOverlay.get(prefix + name)
      const body = bytes(join(source, name))
      assert.equal(body.length, size)
      assert.equal(digest(body), sha)
      if (release && name !== 'manifest.json') assert.equal(digest(runtime(prefix + name)), sha)
      if (name.endsWith('.webp') && !name.startsWith('mouth-')) await decode(body, base.size)
      expectedOverlay.delete(prefix + name)
    }

    if (release) {
      const livePlan = JSON.parse(runtime(prefix + 'manifest.json'))
      const { deskContactY, ...reviewedPlan } = livePlan
      assert.deepEqual(reviewedPlan, plan)
      assert.equal(deskContactY, tier === 'motion' ? (421 - 12) / Math.min(586 / base.size.width, 426 / base.size.height) : undefined)
      if (tier === 'motion') {
        for (const [wide, top] of [[1000, 406], [320, 220]]) {
          const desk = humanStockDeskPlan(base.size, deskContactY, wide, { deskTopY: top, panelCenterX: wide / 2 }, true)
          const tabletopY = deskContactY - deskContactY * 15 / (421 - 12)
          assert.ok(Math.abs(desk.oy + tabletopY * desk.k - top) < .001)
          assert.ok(Math.abs(desk.oy + deskContactY * desk.k - desk.deskClipY) < .001)
          assert.ok(desk.deskClipY > top)
        }
      }
      const liveBase = JSON.parse(runtime(`${id}/${tier}/manifest.json`))
      assert.deepEqual(liveBase.size, base.size)
      assert.equal(liveBase.neutral, base.neutral)
      assert.deepEqual(liveBase.face.heads[base.neutral], base.face.heads[base.neutral])
      assert.deepEqual(liveBase.face.patch.front, base.face.patch.front)
      assert.deepEqual(liveBase.face.pieces.mouth.front, base.face.pieces.mouth.front)
      for (const parts of Object.values(base.face.pieces)) {
        for (const path of Object.values(parts.front)) {
          const override = plan.mouthOverrides[path]
          const expected = override ? bytes(join(source, override)) : bytes(join(run, 'out/C3/packs', id, tier, path))
          assert.equal(digest(runtime(`${id}/${tier}/${path}`)), digest(expected), 'A painted layer lost its character-specific source')
        }
      }
      const tierPaths = Object.entries(release.files).filter(([path]) => path.startsWith(`${id}/${tier}/`))
      assert.ok(tierPaths.reduce((total, [, row]) => total + row.bytes, 0) < 2 ** 23)
    }

    assert.equal(digest(bytes(join(cast, 'revised', `${id}-${tier}.mp4`))), evidence.videoSHA256)
    const frames = json(join(cast, 'revised', `${id}-${tier}-frames.json`))
    const active = frames.filter(frame => frame.voiceActive)
    assert.ok(active.length > 200 && active.every(frame => frame.head === null && frame.faceAnchor === base.neutral))
    equalMembers(new Set(frames.flatMap(frame => frame.head?.kind ?? [])), Object.keys(plan.head))
    equalMembers(new Set(active.map(frame => frame.mouth)), ['closed', 'slight', 'ah', 'ee', 'oh', 'oo', 'fv', 'mbp'])
    const paintedJaws = active.flatMap(frame => frame.jaw ?? [])
    assert.ok(paintedJaws.length > 20 && paintedJaws.every(jaw => jaw.mouthSamplingClearancePx >= 0))
    const gesturing = active.filter(frame => frame.actualBodyFrame !== base.neutral)
    assert.equal(gesturing.length, tier === 'face' ? 0 : id === 'arjun' ? 22 : 24)
    assert.equal(frames[0].actualBodyFrame, base.neutral)
    assert.equal(frames.at(-1).actualBodyFrame, base.neutral)

    const rest = bytes(join(source, plan.rest))
    const restContext = await decode(rest, base.size)
    const { width, height } = base.size
    const upper = restContext.getImageData(0, 0, width, Math.min(500, height)).data
    for (const name of gestures) {
      const celContext = await decode(bytes(join(source, name)), base.size)
      assert.deepEqual(celContext.getImageData(0, 0, width, 500).data, upper, 'Speech face or upper shoulder drifted')
      const delta = (x, y, w, h) => Buffer.compare(
        Buffer.from(celContext.getImageData(x, y, w, h).data),
        Buffer.from(restContext.getImageData(x, y, w, h).data),
      )
      assert.notEqual(delta(0, 500, width, height - 500), 0, 'The hand must move independently')
      if (!['arjun', 'hana'].includes(id)) {
        assert.equal(delta(434, 0, width - 434, height), 0, 'The resting hand must stay fixed')
        assert.equal(delta(380, 0, 54, 616), 0, 'The chest plate must stay fixed')
      }
    }
    verifyWarp(restContext, base)
    results.push({ id, tier, headCues: Object.keys(plan.head).length, handCels: gestures.length, speechFrames: active.length })
  }
}
assert.equal(expectedOverlay.size, 0)
console.log(JSON.stringify({ verified: results, sourceOverlay: 'cace2c2e69f53b6ba62d27225f96d8e23af3a703324c810dba5311ffc8ad5ddc', release: release?.revision ?? null, providerCalls: 0 }))
