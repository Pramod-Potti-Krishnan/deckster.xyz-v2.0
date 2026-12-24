import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const module = { exports: {} }
const source = join(studio, 'lib/server/avatar-cast.ts')
const js = ts.transpileModule(readFileSync(source, 'utf8'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText
new Function('require', 'module', 'exports', js)(createRequire(source), module, module.exports)
const { readCastSettings, readStagedStock, serveStockCast } = module.exports

const revision = '5'.repeat(64)
const previous = '4'.repeat(64)
const bytes = new TextEncoder().encode('synthetic immutable file')
const digest = createHash('sha256').update(bytes).digest('hex')
const etag = '"' + digest + '"'
const key = 'bob/portrait-512.webp'
const inventory = new Map([[key, { digest, bytes: bytes.byteLength }]])
const env = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION: revision,
  STUDIO_AVATAR_CAST_SERVICE_ENABLED: 'true',
  AVATAR_SPAWN_SERVICE_URL: 'https://avatar-spawn-uat.up.railway.app',
}
const enabled = readCastSettings(env)
assert.equal(enabled.service, true)

const production = { ...env, NODE_ENV: 'production', VERCEL: '1' }
assert.equal(readCastSettings(production).service, false)
const studioUat = { ...production, VERCEL_PROJECT_PRODUCTION_URL: 'deckster-xyz-uat.vercel.app' }
assert.equal(readCastSettings(studioUat).service, true)
let staticReads = 0
const readStatic = async (url, options) => {
  staticReads++
  assert.equal(url, `https://deckster-xyz-uat.vercel.app/companions/cast/${previous}/${key}`)
  assert.equal(options.method, 'GET')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.redirect, 'error')
  assert.equal(options.cache, 'no-store')
  assert(options.signal instanceof AbortSignal && !options.signal.aborted)
  assert.deepEqual([...new Headers(options.headers)], [])
  return new Response(bytes, { headers: { 'Content-Type': 'image/webp' } })
}
assert.deepEqual(await readStagedStock(previous, key, studioUat, readStatic), bytes)
await assert.rejects(readStagedStock(previous, key, production, readStatic), /approved Studio static origin/)
await assert.rejects(readStagedStock(previous, 'invalid', studioUat, readStatic), /Invalid staged cast reference/)
assert.equal(staticReads, 1)
await assert.rejects(readStagedStock(previous, key, studioUat, async () =>
  new Response(bytes, {headers: {'Content-Type': 'text/html'}})), /Missing staged cast file/)

let fetched = 0
let fallback = 0
let localRead = []
const request = header => new Request('http://127.0.0.1/', {
  headers: { Cookie: 'fixture=synthetic', Authorization: 'Bearer synthetic', ...(header ? { 'If-None-Match': header } : {}) },
})
const deps = {
  inventory: async candidate => [revision, previous].includes(candidate) ? inventory : null,
  fetch: async (url, options) => {
    fetched++
    assert.equal(url, enabled.origin + '/cast/v1/' + previous + '/' + key)
    assert.equal(options.credentials, 'omit')
    assert.equal(options.redirect, 'error')
    const headers = new Headers(options.headers)
    assert.equal(headers.has('cookie'), false)
    assert.equal(headers.has('authorization'), false)
    return headers.has('if-none-match') ? new Response(null, { status: 304, headers: { ETag: etag } })
      : new Response(bytes, { headers: { ETag: etag, 'Content-Type': 'image/webp' } })
  },
  readLocal: async (readRevision, path) => {
    localRead.push([readRevision, path])
    return bytes
  },
  fallback: () => { fallback++ },
  deadline: () => AbortSignal.timeout(3000),
}
const path = key.split('/')
assert.equal((await serveStockCast(request(), previous, path, enabled, deps)).status, 200)
assert.equal((await serveStockCast(request('W/' + etag), previous, path, enabled, deps)).status, 304)
assert.equal(fetched, 2)
for (const badPath of [['..', 'bob', 'portrait-512.webp'], ['Bob', 'portrait-512.webp'], ['bob%2Fportrait-512.webp'], ['bob', 'unknown.webp']]) {
  assert.equal((await serveStockCast(request(), revision, badPath, enabled, deps)).status, 404)
}
assert.equal((await serveStockCast(request(), '6'.repeat(64), path, enabled, deps)).status, 404)
assert.equal((await serveStockCast(request(), previous, path, { ...enabled, service: false }, deps)).status, 404)
assert.equal(fetched, 2)
assert.equal(fallback, 0)
assert.equal(localRead.length, 0)

const pending = (_, options) => new Promise((_, reject) => {
  options.signal.addEventListener('abort', () => reject(new Error('Timed out')), { once: true })
})
const failures = [
  () => new Response(bytes, { headers: { ETag: '"bad"', 'Content-Type': 'image/webp' } }),
  () => new Response(bytes, { headers: { ETag: etag, 'Content-Type': 'image/png' } }),
  () => new Response(new TextEncoder().encode('unverified'), { headers: { ETag: etag, 'Content-Type': 'image/webp' } }),
  pending,
]
for (const fetch of failures) {
  const settings = { ...deps, fetch, deadline: () => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 10)
    return controller.signal
  } }
  const response = await serveStockCast(request(), previous, path, enabled, settings)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('etag'), etag)
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes)
}
assert.deepEqual(localRead, Array.from({ length: 4 }, () => [previous, key]))
assert.equal(fallback, 4)
const broken = await serveStockCast(request(), previous, path, enabled, {
  ...deps, fetch: failures[0], readLocal: async () => new Uint8Array([1]),
})
assert.equal(broken.status, 404)
const cached = await serveStockCast(request(etag), previous, path, enabled, { ...deps, fetch: failures[0] })
assert.equal(cached.status, 304)
assert.equal(await cached.text(), '')
assert.equal(fallback, 6)
console.log('F4: origin and flags, path/refusal, strong ETag, isolated fallback, digest/MIME/timeout failures and 304 parity passed.')
