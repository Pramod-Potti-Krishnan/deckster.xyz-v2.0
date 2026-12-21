import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
process.chdir(root)
const require = createRequire(import.meta.url)
const nextAuth = require('next-auth/jwt')
const { NextRequest } = require('next/server')
const stub = 'data:text/javascript,export const getToken = request => globalThis.pilotTestToken(request)'
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'next-auth/jwt') return { url: stub, shortCircuit: true }
    if (specifier.startsWith('@/')) return nextResolve(pathToFileURL(join(root, specifier.slice(2) + '.ts')).href, context)
    return nextResolve(specifier, context)
  },
})
let authCalls = 0
let claim = null
globalThis.pilotTestToken = async options => {
  authCalls += 1
  assert.equal(options.secureCookie, true)
  if (claim instanceof Error) throw claim
  return claim
}
globalThis.fetch = () => { throw new Error('Unexpected network read') }

const { GET } = await import('../../../app/api/avatar/pilot/assets/[revision]/[...path]/route.ts')
const { PILOT_HOST, PILOT_REVISION, PILOT_ENTRIES } = await import('../../../lib/avatar-pilot.ts')
const index = JSON.parse(readFileSync('pilot-assets/avatar/index.json', 'utf8'))

function get(path, { host = PILOT_HOST, revision = PILOT_REVISION } = {}) {
  const request = new Request('https://' + host + '/api/avatar/pilot/assets/' + revision + '/' + path.join('/'), {
    headers: { host },
  })
  return GET(request, { params: Promise.resolve({ revision, path }) })
}
async function checkMissing(response) {
  assert.equal(response.status, 404)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(await response.text(), '')
}

process.env.VERCEL_PROJECT_PRODUCTION_URL = PILOT_HOST
delete process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED
delete process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED
const sample = ['bob', 'motion', 'manifest.json']
await checkMissing(await get(sample))
process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'TRUE'
await checkMissing(await get(sample))
process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'true'
await checkMissing(await get(sample, { host: 'deckster.xyz' }))
process.env.VERCEL_PROJECT_PRODUCTION_URL = 'deckster.xyz'
await checkMissing(await get(sample))
process.env.VERCEL_PROJECT_PRODUCTION_URL = PILOT_HOST
process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED = 'true'
await checkMissing(await get(sample))
assert.equal(authCalls, 0, 'disabled or wrong-host route never reads session')

delete process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED
for (const denied of [null, { approved: false }, { approved: 'true' }, new Error('Invalid token')]) {
  claim = denied
  await checkMissing(await get(sample))
}
claim = { approved: true }
for (const path of [['ember', 'motion', 'manifest.json'], ['maya', 'face', 'unknown.json'],
  ['bob', 'motion', '..', 'portrait-256.webp'], ['bob', 'mail.md']]) {
  await checkMissing(await get(path))
}
await checkMissing(await get(sample, { revision: '0'.repeat(64) }))

let assets = 0
for (const entry of PILOT_ENTRIES) {
  for (const rel of [entry.motion, entry.face, entry.portrait, entry.mask].filter(Boolean)) {
    const path = entry.id + '/' + rel
    const response = await get(path.split('/'))
    assert.equal(response.status, 200, path)
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(response.headers.get('location'), null)
    const data = Buffer.from(await response.arrayBuffer())
    assert.equal(data.length, index.files[path].bytes)
    assert.equal(createHash('sha256').update(data).digest('hex'), index.files[path].sha256)
    assets += 1
  }
}
process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'false'
await checkMissing(await get(sample))

// Exercise the installed session-cookie API with only disposable test credentials.
const testSecret = randomBytes(32).toString('base64url')
globalThis.pilotTestToken = options => nextAuth.getToken({ ...options, secret: testSecret })
const approved = await nextAuth.encode({ token: { approved: true }, secret: testSecret, maxAge: 60 })
const pending = await nextAuth.encode({ token: { approved: false }, secret: testSecret, maxAge: 60 })
const readWithToken = token => GET(
  new NextRequest('https://' + PILOT_HOST + '/api/avatar/pilot/assets/' + PILOT_REVISION + '/' + sample.join('/'), {
    headers: { host: PILOT_HOST, ...(token ? { cookie: '__Secure-next-auth.session-token=' + token } : {}) },
  }),
  { params: Promise.resolve({ revision: PILOT_REVISION, path: sample }) },
)
await checkMissing(await readWithToken(approved))
process.env.STUDIO_AVATAR_UAT_PILOT_ENABLED = 'true'
await checkMissing(await readWithToken(null))
await checkMissing(await readWithToken(pending))
const allowed = await readWithToken(approved)
assert.equal(allowed.status, 200)
assert.equal(createHash('sha256').update(Buffer.from(await allowed.arrayBuffer())).digest('hex'),
  index.files[sample.join('/')].sha256)

console.log(JSON.stringify({
  status: 'PASS', backend: 'route modules and installed NextAuth session-cookie codec',
  acceptedAssets: assets, verifiedTiers: 6, denialCases: 18, disableRechecked: true, networkCalls: 0,
}))
