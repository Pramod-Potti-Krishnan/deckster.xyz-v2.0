import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const modules = new Map()
function load(file) {
  if (modules.has(file)) return modules.get(file)
  const module = { exports: {} }
  modules.set(file, module.exports)
  const source = readFileSync(file, 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  const native = createRequire(file)
  const require = name => name.startsWith('.') ? load(resolve(dirname(file), name + '.ts')) : native(name)
  new Function('require', 'module', 'exports', code)(require, module, module.exports)
  return module.exports
}

const read = file => JSON.parse(readFileSync(join(studio, 'public/companions', file), 'utf8'))
const { assetRoot, legacyPickerEntries, loadCast, parseCast, resolvePresenter } = load(join(studio, 'lib/avatar-cast.ts'))
const { loadCompanionPack, writeCompanionChoice } = load(join(studio, 'lib/studio-voice-call-ui.ts'))
const { loadMyCompanionSession } = load(join(studio, 'lib/studio-my-companions.ts'))
const { parseBirdMotionManifest } = load(join(studio, 'lib/studio/voice/bird-motion.ts'))

const revision = 'a'.repeat(64)
const birds = 'bob sage ember rook penny vera juno'.split(' ')
const animals = 'felix tao ollie clover ziggy'.split(' ')
const people = 'maya arjun gabe kofi hana noor lucia dottie'.split(' ')
const entries = [birds, animals, people].flatMap((ids, group) => ids.map(id => ({
  id,
  displayName: id[0].toUpperCase() + id.slice(1),
  group: ['birds', 'animals', 'people'][group],
  style: 'clay',
  rig: group === 2 ? 'layers' : 'frames',
  motion: 'motion/manifest.json',
  face: group === 2 ? 'face/manifest.json' : 'motion/face/manifest.json',
  portrait: 'portrait-256.webp',
  mask: group === 2 ? null : 'mouth-map.json',
  clips: group === 1 ? 62 : 61,
})))
const catalog = { schema: 1, revision, entries }

let checks = 0
async function check(name, run) {
  await run()
  checks++
  console.log('PASS ' + name)
}

await check('registry validates all 20 rows and rejects bad revisions, shape, order and paths', () => {
  assert.deepEqual(parseCast(catalog, revision), entries)
  for (const mutation of [
    bad => { bad.entries.reverse() },
    bad => { bad.entries.pop() },
    bad => { bad.entries.splice(7, 0, { ...bad.entries[0], id: 'mira', displayName: 'Mira', style: 'illustrated' }) },
    bad => { bad.entries[0].face = '../manifest.json' },
    bad => { bad.entries[0].voice = 'alloy' },
    bad => { bad.entries[0].group = 'people' },
    bad => { bad.entries[1] = bad.entries[0] },
    bad => { bad.revision = 'b'.repeat(64) },
  ]) {
    const bad = structuredClone(catalog)
    mutation(bad)
    assert.throws(() => parseCast(bad, revision))
  }
})
await check('one cast fetch per source and revision with no credentialed private path', async () => {
  const requests = []
  const fetchJson = async url => { requests.push(url); return catalog }
  const [first, second] = await Promise.all([loadCast(revision, fetchJson), loadCast(revision, fetchJson)])
  first.pop()
  assert.equal(second.length, 20)
  await loadCast(revision, fetchJson, true)
  assert.deepEqual(await loadCast('../cast', fetchJson), [])
  assert.deepEqual(requests, [
    '/companions/cast/' + revision + '/catalog.json',
    '/api/avatar/cast/' + revision + '/catalog.json',
  ])
})
await check('old stock preferences, configured defaults and deleted primary', () => {
  for (const saved of ['bob', 'maya', 'felix']) assert.equal(resolvePresenter({ saved }), saved)
  assert.equal(resolvePresenter({ saved: 'TAO', configured: '../felix' }), 'felix')
  assert.equal(resolvePresenter({ configured: 'tao' }), 'felix')
  assert.equal(resolvePresenter({ configured: 'tao', entries }), 'tao')
  assert.equal(resolvePresenter({ active: 'bob', primary: 'tao', entries }), 'bob')
  assert.equal(resolvePresenter({ primary: 'tao', saved: 'maya', entries }), 'tao')
  assert.equal(resolvePresenter({ primary: 'tao', saved: 'maya', entries: legacyPickerEntries }), 'felix')
})
const syntheticId = 'u-' + '0'.repeat(26)
const ownerEntry = { id: syntheticId, displayName: 'Fixture', packBaseUrl: '/api/avatar/pack/' + syntheticId }
await check('private choice requires current exact membership and is never saved to stock preference', async () => {
  assert.equal(resolvePresenter({ active: syntheticId, mine: [{ ...ownerEntry, packBaseUrl: '/forged' }] }), 'felix')
  assert.equal(resolvePresenter({ active: syntheticId, mine: [ownerEntry] }), syntheticId)
  assert.equal(resolvePresenter({ primary: syntheticId, saved: 'bob' }), 'felix')
  assert.equal(resolvePresenter({ saved: syntheticId, configured: 'maya', mine: [ownerEntry] }), 'maya')
  assert.equal(assetRoot(syntheticId, revision, false), '')
  let saved = ''
  assert.equal(writeCompanionChoice({ setItem: (_, id) => { saved = id } }, syntheticId, 'felix', [syntheticId]), false)
  assert.equal(saved, '')
  assert.equal(await loadCompanionPack(syntheticId, 'disc', () => assert.fail('unsigned request'), Object, { mine: [] }), null)
  const response = body => async url => {
    assert.equal(url, '/api/avatar/companions')
    return { status: 200, json: async () => body }
  }
  assert.deepEqual(await loadMyCompanionSession(response({ companions: [ownerEntry], primary_companion_id: syntheticId })), {
    mine: [ownerEntry], primary: syntheticId,
  })
  const invalid = await loadMyCompanionSession(response({ companions: [], primary_companion_id: syntheticId }))
  assert.deepEqual(invalid, { mine: [], primary: 'felix' })
})
const motion = read('bob/motion/manifest.json')
const extra = read('bob/motion/companion.json')
const face = read('bob/motion/face/manifest.json')
const faceExtra = read('bob/motion/face/companion.json')
const mouth = { angle: 'neutral', cx: 24, cy: 42, rx: 10, ry: 5, rotation: 0 }
const tierMasks = (base, sidecar, offset) => Object.fromEntries(
  Object.keys({ ...base.frames, ...sidecar.frames }).map(key => [key, { ...mouth, cx: mouth.cx + offset }]),
)
const masks = { schema: 1, tiers: { motion: tierMasks(motion, extra, 0), face: tierMasks(face, faceExtra, 5) } }
const tao = entries.find(entry => entry.id === 'tao')
const root = assetRoot('tao', revision, true)
const asTao = data => ({ ...data, bird: 'tao' })
const paths = {
  'motion/manifest.json': asTao(motion),
  'motion/companion.json': asTao(extra),
  'motion/face/manifest.json': asTao(face),
  'motion/face/companion.json': asTao(faceExtra),
  'mouth-map.json': masks,
}
const context = { entry: tao, revision, service: true }
function taoFetcher(calls, fixture = paths) {
  return async url => {
    assert.ok(url.startsWith(root + '/'))
    const relative = url.slice(root.length + 1)
    calls.push(relative)
    if (!fixture[relative]) throw new Error('404')
    return fixture[relative]
  }
}
await check('Tao split honors the pointer even with lean_in and keeps tier-native masks and base', async () => {
  const calls = []
  const fixture = structuredClone(paths)
  fixture['motion/manifest.json'].clips.lean_in = extra.clips.lean_in
  // lean_in refers to body keys introduced by the sidecar. Add those to the base to make the base independently playable.
  for (const key of extra.clips.lean_in.frames) fixture['motion/manifest.json'].frames[key] = extra.frames[key]
  fixture['motion/manifest.json'].uniqueFrames = Object.keys(fixture['motion/manifest.json'].frames).length
  const result = await loadCompanionPack('tao', 'chest', taoFetcher(calls, fixture), parseBirdMotionManifest, context)
  assert.deepEqual(calls, ['motion/manifest.json', 'motion/companion.json', 'mouth-map.json'])
  assert.ok(result.manifest.clips.thank_you)
  assert.equal(result.base, root + '/motion/')
  assert.equal(result.revision, revision)
  assert.equal(result.mask.neutral.cx, 24)
  const faceCalls = []
  const head = await loadCompanionPack('tao', 'disc', taoFetcher(faceCalls), parseBirdMotionManifest, context)
  assert.deepEqual(faceCalls, ['motion/face/manifest.json', 'motion/face/companion.json', 'mouth-map.json'])
  assert.deepEqual(head.manifest.anchor, face.anchor)
  assert.deepEqual(head.manifest.crop, face.crop)
  assert.equal(head.base, root + '/motion/face/')
  assert.equal(head.mask.neutral.cx, 29)
})
await check('missing Face uses motion, missing base uses portrait fallback seam, missing mask remains playable', async () => {
  const lostFace = { ...paths, 'motion/face/manifest.json': null, 'mouth-map.json': null }
  const fallback = await loadCompanionPack('tao', 'disc', taoFetcher([], lostFace), parseBirdMotionManifest, context)
  assert.equal(fallback.base, root + '/motion/')
  assert.equal(fallback.mask, undefined)
  assert.equal(await loadCompanionPack('tao', 'chest', taoFetcher([], {}), parseBirdMotionManifest, context), null)
})
await check('conflicting split and missing split degrade to the base without importing additional frames', async () => {
  for (const variant of [null, { ...asTao(extra), clips: { ...extra.clips, blink: { ...extra.clips.blink, fps: 1 } } }]) {
    const result = await loadCompanionPack('tao', 'chest', taoFetcher([], { ...paths, 'motion/companion.json': variant }), parseBirdMotionManifest, context)
    assert.equal(result.manifest.clips.thank_you, undefined)
    assert.equal(result.manifest.uniqueFrames, motion.uniqueFrames)
  }
})
await check('aborted selection cannot publish its stale completion or start its sidecars', async () => {
  const aborter = new AbortController()
  let settle
  const calls = []
  const loading = loadCompanionPack('tao', 'chest', async url => {
    calls.push(url)
    return new Promise(resolve => { settle = resolve })
  }, parseBirdMotionManifest, { ...context, signal: aborter.signal })
  aborter.abort()
  settle(asTao(motion))
  assert.equal(await loading, null)
  assert.deepEqual(calls, [root + '/motion/manifest.json'])
})
await check('Maya keeps independent layer coordinates and makes no mask or private request', async () => {
  const entry = entries.find(item => item.id === 'maya')
  const requests = []
  const loadTier = framing => loadCompanionPack('maya', framing, async url => {
    requests.push(url)
    const prefix = assetRoot('maya', revision, false)
    assert.ok(url.startsWith(prefix + '/'))
    return read('maya' + url.slice(prefix.length))
  }, parseBirdMotionManifest, { entry, revision })
  const whole = await loadTier('chest')
  const head = await loadTier('disc')
  assert.equal(requests.length, 2)
  assert.notDeepEqual(whole.layered.heads.neutral, head.layered.heads.neutral)
  assert.notDeepEqual(whole.manifest.anchor, head.manifest.anchor)
  assert.equal(head.mask, undefined)
})
await check('C1 Bob, Tao and Maya candidates load both tiers with their full clip union', async () => {
  const output = process.env.AV_OUTPUT_ROOT
  assert.ok(output && isAbsolute(output), 'The required AV_OUTPUT_ROOT must be absolute.')
  for (const id of ['bob', 'tao', 'maya']) {
    const entry = entries.find(row => row.id === id)
    const prefix = assetRoot(id, revision, false) + '/'
    for (const framing of ['chest', 'disc']) {
      const loaded = await loadCompanionPack(id, framing, async url => {
        assert.ok(url.startsWith(prefix))
        return JSON.parse(readFileSync(join(output, 'C1/packs', id, url.slice(prefix.length)), 'utf8'))
      }, parseBirdMotionManifest, { revision, entry })
      assert.ok(loaded)
      assert.equal(Object.keys(loaded.manifest.clips).length, entry.clips)
      assert.equal(loaded.manifest.variant, framing === 'disc' ? 'face' : undefined)
      if (entry.rig === 'frames') {
        assert.ok(loaded.mask)
        assert.equal(Object.keys(loaded.mask).length, Object.keys(loaded.manifest.frames).length)
      } else {
        assert.ok(loaded.layered)
        assert.ok(loaded.layered.heads[loaded.manifest.neutral])
      }
    }
  }
})
assert.equal(checks, 10)
const regression = spawnSync(process.execPath, ['scripts/test-studio-avatar-fn5.mjs'], { cwd: studio, stdio: 'inherit' })
assert.equal(regression.error, undefined)
assert.equal(regression.status, 0, 'existing avatar FN5 regression suite')
console.log('F1: 10/10 focused cases and existing FN5 suite passed.')
