import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const studio = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
function loadPureServer(relative) {
  const module = { exports: {} }
  const js = ts.transpileModule(readFileSync(join(studio, relative), 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText
  new Function('module', 'exports', js)(module, module.exports)
  return module.exports
}
const {
  handleCreateSpawn, handleCurrentSpawn, handleReadSpawnReview, handleDecideSpawnReview,
  handleGetSpawn, handlePickSpawn, handleCancelSpawn, handleDeleteSpawn, handleDeleteGeneratedPack,
  resolveUpstreamConfig,
} = loadPureServer('lib/server/avatar-spawn-proxy.ts')
const { handleCompanions, sanitizeStoredProfiles } = loadPureServer('lib/server/avatar-pack-access.ts')
const env = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_SPAWN: 'true', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'true',
  STUDIO_AVATAR_SPAWN_LIVE_ENABLED: 'true', AVATAR_SPAWN_ALLOWED_USERS: 'fixture-a',
  AVATAR_SPAWN_SERVICE_URL: 'https://avatar-spawn-uat.up.railway.app',
  AVATAR_SPAWN_APP_KEY: 'fixture-token',
  AVATAR_SPAWN_QA_TERMS_VERIFIED: 'true', AVATAR_SPAWN_QA_PROCESSORS: 'Fixture terms',
  AVATAR_SPAWN_QA_RETENTION_TERMS: 'Synthetic approved terms',
}
const root = 'http://127.0.0.1:4614'
const id = 'fixture'
const reviewPath = '/api/avatar/spawn/' + id + '/review'
const token = 'a'.repeat(43)
const job = { id, status: 'awaiting_review', progress: 157, reviewToken: token, candidates: [], pack_id: null, costUsd: 0 }
const owner = async () => 'fixture-a'
let upstream = 0
const deps = {
  env, userId: owner, fetch: async (path, options) => {
    upstream++
    assert.ok(path.startsWith(env.AVATAR_SPAWN_SERVICE_URL))
    assert.equal(options.redirect, 'error')
    assert.equal(new Headers(options.headers).get('x-spawn-user'), await owner())
    if (path.endsWith('/current') || path.endsWith('/review')) return Response.json(job)
    if (path.endsWith('/review/motion/manifest.json')) return Response.json({ fixture: true })
    return new Response(null, { status: 404 })
  },
}
const get = path => new Request(root + path)
const decide = (origin, body) => new Request(root + reviewPath, { method: 'POST', headers: { Origin: origin }, body })
const current = get('/api/avatar/spawn/current')
const read = get(reviewPath + '/motion/manifest.json')
for (const userId of [async () => null, async () => 'fixture-b']) {
  const signedOut = { ...deps, userId }
  for (const response of await Promise.all([
    handleCurrentSpawn(current, signedOut),
    handleReadSpawnReview(read, id, ['motion', 'manifest.json'], signedOut),
    handleDecideSpawnReview(decide(root, JSON.stringify({ reviewToken: token, decision: 'approve' })), id, signedOut),
  ])) {
    assert.equal(response.status, 404)
    assert.equal(await response.text(), '{"error":"Not found"}')
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
  }
}
assert.equal(upstream, 0)
assert.equal((await handleCurrentSpawn(current, { ...deps, env: {} })).status, 404)
assert.equal((await handleDecideSpawnReview(decide('http://unrelated.invalid', JSON.stringify({ reviewToken: token, decision: 'approve' })), id, deps)).status, 404)
assert.equal((await handleReadSpawnReview(get(reviewPath + '/motion/%6danifest.json'), id, ['motion', 'manifest.json'], deps)).status, 404)
assert.equal((await handleReadSpawnReview(read, id, ['motion/manifest.json'], deps)).status, 404)
assert.equal((await handleDecideSpawnReview(decide(root, '{"reviewToken":"bad","decision":"approve"}'), id, deps)).status, 422)
assert.equal(upstream, 0)
const resumed = await handleCurrentSpawn(current, deps)
assert.equal(resumed.status, 200)
assert.equal(resumed.headers.get('x-content-type-options'), 'nosniff')
const readback = await resumed.json()
assert.equal(readback.reviewToken, token)
assert.equal(Object.hasOwn(readback, 'costUsd'), false)
assert.equal(readback.packId, null)
assert.equal((await handleReadSpawnReview(read, id, ['motion', 'manifest.json'], deps)).status, 200)
assert.equal((await handleDecideSpawnReview(decide(root, JSON.stringify({ reviewToken: token, decision: 'approve' })), id, deps)).status, 200)

const blockedCreate = await handleCreateSpawn(
  new Request(root + '/api/avatar/spawn', { method: 'POST', headers: { Origin: root } }),
  { ...deps, env: { ...env, AVATAR_SPAWN_QA_TERMS_VERIFIED: 'false' } },
)
assert.equal(blockedCreate.status, 503)
const absentNonce = await handleCreateSpawn(new Request(root + '/api/avatar/spawn', { method: 'POST', headers: { Origin: root } }), deps)
assert.equal(absentNonce.status, 422)
assert.equal(upstream, 3)

const rollbackEnv = {
  ...env, NODE_ENV: 'production',
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'false', NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'false',
  NEXT_PUBLIC_STUDIO_AVATAR_SPAWN: 'false', NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'false',
}
const rollbackCalls = []
const rollbackDeps = {
  env: rollbackEnv, userId: owner, isRegistered: () => false,
  fetch: async (path, options) => {
    const headers = new Headers(options.headers)
    rollbackCalls.push([path, options.method, headers.get('x-spawn-user'), options.redirect])
    if (options.method === 'DELETE') return Response.json({ erased: true, spawns: 1, packs: 1, files: 2 })
    return Response.json({ id, status: 'failed', progress: 0, failure: { code: 'cancelled' } })
  },
}
const spawnPath = '/api/avatar/spawn/' + id
const packId = 'u-' + 'a'.repeat(26)
const packPath = '/api/avatar/spawn/packs/' + packId
const cancel = (request, settings) => handleCancelSpawn(request, id, settings)
const eraseJob = (request, settings) => handleDeleteSpawn(request, id, settings)
const erasePack = (request, settings) => handleDeleteGeneratedPack(request, packId, settings)
const sameOrigin = { Origin: root, 'Sec-Fetch-Site': 'same-origin' }
let darkSessionLookups = 0
const dark = {
  ...rollbackDeps, env: { ...rollbackEnv, STUDIO_AVATAR_SPAWN_LIVE_ENABLED: 'false' },
  userId: async () => { darkSessionLookups++; return 'fixture-a' },
}
for (const [handle, path, method] of [
  [handleCreateSpawn, '/api/avatar/spawn', 'POST'],
  [(request, settings) => handlePickSpawn(request, id, settings), spawnPath + '/pick', 'POST'],
  [cancel, spawnPath + '/cancel', 'POST'],
  [eraseJob, spawnPath, 'DELETE'],
  [erasePack, packPath, 'DELETE'],
]) {
  for (const headers of [{}, { Origin: 'http://unrelated.invalid' }, { ...sameOrigin, 'Sec-Fetch-Site': 'same-site' }]) {
    const response = await handle(new Request(root + path, { method, headers }), rollbackDeps)
    assert.equal(response.status, 404, `${method} ${path} during rollback`)
    assert.equal(await response.text(), '{"error":"Not found"}')
  }
  assert.equal((await handle(new Request(root + path, { method, headers: sameOrigin }), dark)).status, 404)
}
assert.equal(darkSessionLookups, 0)
for (const url of ['https://unapproved.invalid', env.AVATAR_SPAWN_SERVICE_URL.replace('https:', 'http:'), env.AVATAR_SPAWN_SERVICE_URL + '/extra']) {
  const settings = { ...rollbackDeps, env: { ...rollbackEnv, AVATAR_SPAWN_SERVICE_URL: url } }
  assert.equal(resolveUpstreamConfig(settings.env, false), null)
  assert.equal((await handleGetSpawn(get(spawnPath), id, settings)).status, 503)
  assert.equal((await eraseJob(new Request(root + spawnPath, { method: 'DELETE', headers: sameOrigin }), settings)).status, 503)
}
assert.equal(rollbackCalls.length, 0)
const offline = { ...rollbackEnv, NODE_ENV: 'test', AVATAR_SPAWN_SERVICE_URL: root }
assert.equal(resolveUpstreamConfig(offline)?.baseUrl, root)
assert.equal(resolveUpstreamConfig(offline, true), null)
const cancelled = await cancel(new Request(root + spawnPath + '/cancel', { method: 'POST', headers: sameOrigin }), rollbackDeps)
assert.equal(cancelled.status, 200)
assert.deepEqual((await cancelled.json()).failure, { code: 'cancelled' })
for (const [erase, path, target] of [[eraseJob, spawnPath, id], [erasePack, packPath, packId]]) {
  const request = new Request(root + path, { method: 'DELETE', headers: sameOrigin })
  assert.equal((await erase(request, { ...rollbackDeps, userId: async () => null })).status, 404)
  const response = await erase(request, { ...rollbackDeps, userId: async () => 'fixture-b' })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { id: target, erased: true })
}
assert.deepEqual(rollbackCalls, [
  [env.AVATAR_SPAWN_SERVICE_URL + '/v1/spawns/' + id + '/cancel', 'POST', 'fixture-a', 'error'],
  [env.AVATAR_SPAWN_SERVICE_URL + '/v1/spawns/' + id, 'DELETE', 'fixture-b', 'error'],
  [env.AVATAR_SPAWN_SERVICE_URL + '/v1/packs/' + packId, 'DELETE', 'fixture-b', 'error'],
])

const profileEnv = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_VOICE_CALL: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION: 'a'.repeat(64),
}
let storedProfile = null
async function profileRequest(method, companion, settings = profileEnv) {
  const request = new Request(root + '/api/avatar/companions', {
    method,
    ...(companion ? { body: JSON.stringify({ primary_companion_id: companion }) } : {}),
  })
  return handleCompanions(request, {
    env: settings, userId: owner,
    // F10's authenticated route supplies the allowlist for this request only.
    castIds: settings.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED === 'true' ? ['tao'] : undefined,
    profileStore: {
      read: async () => storedProfile,
      write: async (_owner, value) => {
        storedProfile = sanitizeStoredProfiles(value)
        return null
      },
    },
  })
}
const newProfile = await profileRequest('GET')
assert.equal((await newProfile.json()).primary_companion_explicit, false)
assert.equal((await profileRequest('PATCH', 'tao')).status, 200)
const expanded = await (await profileRequest('GET')).json()
assert.equal(expanded.primary_companion_id, 'tao')
assert.equal(expanded.primary_companion_explicit, true)
const off = { ...profileEnv, NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED: 'false' }
const rolledBack = await (await profileRequest('GET', null, off)).json()
assert.equal(rolledBack.primary_companion_id, 'felix')
assert.equal(Object.hasOwn(rolledBack, 'primary_companion_explicit'), false)
assert.equal((await profileRequest('PATCH', 'tao', off)).status, 400)
assert.equal((await (await profileRequest('GET')).json()).primary_companion_id, 'tao')
console.log('F5: session isolation, uniform refusal, verified terms, scoped review, optional token, private rollback guards and request-scoped primary rollback passed.')
for (const test of ['test-studio-avatar-pack-route.mjs', 'test-studio-avatar-spawn-live.mjs']) {
  const result = spawnSync(process.execPath, ['scripts/' + test], { cwd: studio, stdio: 'inherit' })
  assert.equal(result.status, 0, test)
}
