import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const load = (file, requireLocal) => {
  const module = { exports: {} }
  const js = ts.transpileModule(readFileSync(resolve(studio, file), 'utf8'), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  new Function('module', 'exports', 'require', js)(module, module.exports, requireLocal)
  return module.exports
}
const model = load('lib/studio-avatar-spawn.ts')
const { HttpSpawnClient, mapProxyStatusToSpawnJob } = load('lib/studio-avatar-spawn-http.ts', () => model)
const id = 'fixture-spawn'
const pack = 'u-' + '0'.repeat(26)
const reviewToken = 'r'.repeat(43)
const statuses = [
  ['intake', 'intake'], ['master', 'masters'], ['awaiting_pick', 'pick'],
  ['body', 'building'], ['face', 'building'], ['pictures_done', 'building'], ['pack', 'building'],
  ['awaiting_review', 'review'], ['ready', 'ready'], ['refused', 'refused'], ['failed', 'failed'],
]
let responses = 0
const urls = []
for (const [status, stage] of statuses) {
  const upstream = {
    id, status, progress: 117, reviewToken, packId: pack,
    candidates: Array.from({ length: 3 }, (_, index) => ({ id: 'c' + index, previewUrl: 'https://ignored.invalid/' })),
    failure: { code: 'cancelled' },
    refusal: { code: 'quality' },
  }
  const client = new HttpSpawnClient({
    userId: 'fixture-a', staged: true,
    storage: { getItem: () => assert.fail('staged state persisted'), setItem: () => assert.fail('staged state persisted') },
    fetch: async url => { urls.push(url); responses++; return Response.json(upstream) },
  })
  const job = await client.getCurrentJob()
  assert.equal(job.stage, stage)
  assert.equal(job.packId, stage === 'ready' ? pack : null)
  assert.equal(job.reviewToken, stage === 'review' ? reviewToken : undefined)
  if (stage === 'pick') assert.ok(job.candidates.every(candidate => candidate.previewUrl.startsWith('/api/avatar/spawn/')))
  if (stage === 'building') assert.equal(job.progress, Math.floor(95 * 117 / 157))
}
assert.equal(responses, 11)
assert.ok(urls.every(url => url === '/api/avatar/spawn/current'))
for (const status of [429, 503]) {
  const client = new HttpSpawnClient({ userId: 'fixture-a', staged: true, fetch: async () => new Response(null, { status }) })
  await assert.rejects(client.getCurrentJob(), new RegExp(String(status)))
}
assert.throws(() => mapProxyStatusToSpawnJob({ id, status: 'unknown' }, true))
assert.throws(() => mapProxyStatusToSpawnJob({ id, status: 'awaiting_review', reviewToken: 'invalid' }, true))
assert.throws(() => mapProxyStatusToSpawnJob({ id, status: 'awaiting_pick', candidates: [] }, true))
const review = mapProxyStatusToSpawnJob({ id, status: 'awaiting_review', reviewToken }, true)
for (const status of [409, 503]) {
  let mutations = 0
  const client = new HttpSpawnClient({
    userId: 'fixture-a', staged: true,
    fetch: async (url, options) => {
      assert.equal(url, '/api/avatar/spawn/' + id + '/review')
      assert.equal(options.method, 'POST')
      assert.deepEqual(JSON.parse(options.body), { decision: 'approve', reviewToken })
      mutations++
      return new Response(null, { status })
    },
  })
  await assert.rejects(client.decideReview(review, 'approve'), new RegExp(String(status)))
  assert.equal(mutations, 1)
}

const { prepareAvatarUpload } = load('components/studio-avatar-spawn/live-avatar-journey.tsx', () => ({}))
const upload = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'fixture.png', { type: 'image/png' })
const savedDocument = globalThis.document
const savedDecode = globalThis.createImageBitmap
async function encodeFixture(alpha, expectFormats) {
  const calls = []
  let closed = false
  globalThis.createImageBitmap = async (input, options) => {
    assert.equal(input, upload)
    assert.deepEqual(options, { imageOrientation: 'from-image' })
    return { width: 3000, height: 1000, close: () => { closed = true } }
  }
  const canvas = {
    getContext: () => ({
      drawImage: (_bitmap, x, y, w, h) => assert.deepEqual([x, y, w, h], [0, 0, 2048, 683]),
      getImageData: (x, y, w, h) => {
        assert.deepEqual([x, y, w, h], [0, 0, 2048, 683])
        return { data: new Uint8ClampedArray([40, 80, 120, alpha]) }
      },
    }),
    toBlob: (callback, type, quality) => {
      calls.push([type, quality])
      callback(new Blob([new Uint8Array(quality === 0.9 ? 3 * 1024 * 1024 + 1 : 8)], { type }))
    },
  }
  globalThis.document = { createElement: tag => {
    assert.equal(tag, 'canvas')
    return canvas
  } }
  const output = await prepareAvatarUpload(upload)
  assert.deepEqual(calls, expectFormats)
  assert.equal(output.type, expectFormats.at(-1)[0])
  assert.equal(output.size, 8)
  assert.equal(closed, true)
}
try {
  await encodeFixture(255, [['image/jpeg', 0.9], ['image/jpeg', 0.82]])
  await encodeFixture(100, [['image/webp', 0.9], ['image/webp', 0.82]])
} finally {
  if (savedDocument === undefined) delete globalThis.document
  else globalThis.document = savedDocument
  if (savedDecode === undefined) delete globalThis.createImageBitmap
  else globalThis.createImageBitmap = savedDecode
}
console.log('F6: eleven resume states, strict candidates, bounded upload encoding and single review attempts passed.')
const old = spawnSync(process.execPath, ['scripts/test-studio-avatar-spawn-uxv2.mjs'], { cwd: studio, stdio: 'inherit' })
assert.equal(old.status, 0)
