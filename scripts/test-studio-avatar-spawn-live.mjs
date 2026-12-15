// AV-B3 (Studio W5 Step B, LEAD-AVATAR-GM): offline unit + mutant proof for the server spawn proxy
// (lib/server/avatar-spawn-proxy.ts + app/api/avatar/spawn/**), HttpSpawnClient (lib/studio-avatar-spawn-http.ts),
// placeholder-2 consent (PK P1 30-day OpenAI wording), allow-list of one, and CA-29 strip/hygiene invariants.
// Strictly $0 offline: global fetch throws unless explicitly injected; zero network, zero paid calls, zero PK likeness.
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'
import React from 'react'
import { Root, hostNodes, textOf } from './studio-chat-harness/mini-react.mjs'
import {
  AVATAR_SPAWN_LIVE_ENV_BLOCK,
  AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES,
  AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES,
  AVATAR_SPAWN_LIVE_CANCEL_SCOPE_FILES,
  AVATAR_SPAWN_LIVE_PACKS_SCOPE_FILES,
  AVATAR_SPAWN_LIVE_ERASE_SCOPE_FILES,
  AVATAR_SPAWN_LIVE_SCOPE_FILES,
  stripAvatarSpawnLive,
} from './studio-avatar-spawn-live-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avatar-spawn-live-'))

// Fail closed if anything accidentally touches global fetch.
globalThis.fetch = () => { throw new Error('network is forbidden in offline proof') }

// Synthetic 1x1 PNG bytes in memory only.
const PIXEL_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1ZkAAAAASUVORK5CYII=', 'base64')
const NOW_ISO = '2026-12-02T12:00:00.000Z'
const USER_A = 'owner-alpha'
const USER_B = 'owner-beta'
const PACK_ID = 'u-' + 'a'.repeat(26)
const JOB_ID = 'job_live_001'
const APP_KEY = 'synthetic-spawn-app-key-' + crypto.randomBytes(6).toString('hex')
const UPSTREAM_URL = 'https://spawn.example.invalid'

const CONSENT_P2 = {
  version: 'placeholder-2',
  acceptedAt: NOW_ISO,
  items: ['photo_use', 'cartoon_result', 'adult', 'own_face'],
}
const CONSENT_P1 = { ...CONSENT_P2, version: 'placeholder-1' }

const ENV_ON = {
  STUDIO_AVATAR_SPAWN_LIVE_ENABLED: 'true',
  AVATAR_SPAWN_ALLOWED_USERS: JSON.stringify([USER_A]),
  AVATAR_SPAWN_SERVICE_URL: UPSTREAM_URL,
  AVATAR_SPAWN_APP: 'deckster',
  AVATAR_SPAWN_APP_KEY: APP_KEY,
  AVATAR_SPAWN_TENANT: 'deckster',
}

let seq = 0
async function loadTs(source, replace = {}) {
  let js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText
  for (const [from, to] of Object.entries(replace)) {
    js = js.split(`'${from}'`).join(`'${to}'`).split(`"${from}"`).join(`"${to}"`)
  }
  const file = path.join(tmp, `mod-${seq++}.mjs`)
  fs.writeFileSync(file, js)
  return { mod: await import(pathToFileURL(file).href), url: pathToFileURL(file).href }
}

const PROXY_REL = 'lib/server/avatar-spawn-proxy.ts'
const LIB_REL = 'lib/studio-avatar-spawn.ts'
const HTTP_REL = 'lib/studio-avatar-spawn-http.ts'
const APP_REL = 'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx'
const ROUTES = [
  'app/api/avatar/spawn/route.ts',
  'app/api/avatar/spawn/[id]/route.ts',
  'app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts',
  'app/api/avatar/spawn/[id]/pick/route.ts',
  'app/api/avatar/spawn/[id]/cancel/route.ts',
  'app/api/avatar/spawn/packs/[id]/route.ts',
]

const SRC = {
  proxy: read(PROXY_REL),
  lib: read(LIB_REL),
  http: read(HTTP_REL),
  app: read(APP_REL),
}

function makeCreateRequest({ consent = JSON.stringify(CONSENT_P2), photoBytes = PIXEL_PNG, photoType = 'image/png', extraOwner = null } = {}) {
  const form = new FormData()
  if (consent !== null) form.set('consent', consent)
  if (photoBytes !== null) form.set('photo', new Blob([photoBytes], { type: photoType }), 'private-local-name.png')
  if (extraOwner !== null) form.set('owner', JSON.stringify(extraOwner))
  return new Request('http://studio.test/api/avatar/spawn', { method: 'POST', body: form })
}

let passed = 0
const failed = []
async function check(label, fn) {
  try {
    await fn()
    passed++
    console.log(`PASS ${label}`)
  } catch (err) {
    failed.push(label)
    console.error(`FAIL ${label}: ${err?.message ?? err}`)
  }
}

class SwapError extends Error {}
function swap(text, from, to) {
  if (text.split(from).length !== 2) throw new SwapError(`expected 1 occurrence of ${JSON.stringify(from.slice(0, 70))}, found ${text.split(from).length - 1}`)
  return text.replace(from, () => to)
}

async function runProxySuite(proxySource = SRC.proxy) {
  const { mod: proxy } = await loadTs(proxySource)

  // 1. Dark mode: uniform 404 on EVERY handler BEFORE calling userId() or fetch().
  for (const val of [undefined, '', 'false', 'TRUE', '1', ' true']) {
    const darkEnv = { ...ENV_ON, STUDIO_AVATAR_SPAWN_LIVE_ENABLED: val }
    let userCalled = 0
    let fetchCalled = 0
    const deps = {
      env: darkEnv,
      userId: async () => { userCalled++; return USER_A },
      fetch: async () => { fetchCalled++; throw new Error('must not fetch when dark') },
    }
    const baseline = proxy.refuse()
    const baseBody = await baseline.text()
    for (const res of [
      await proxy.handleCreateSpawn(makeCreateRequest(), deps),
      await proxy.handleGetSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}`), JOB_ID, deps),
      await proxy.handleGetSpawnCandidate(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`), JOB_ID, 'm1', deps),
      await proxy.handlePickSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/pick`, { method: 'POST', body: JSON.stringify({ candidate: 'c1' }) }), JOB_ID, deps),
      await proxy.handleCancelSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/cancel`, { method: 'POST' }), JOB_ID, deps),
      await proxy.handleDeleteSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}`, { method: 'DELETE' }), JOB_ID, deps),
      proxy.handleMethodNotAllowed(darkEnv),
    ]) {
      assert.equal(res.status, 404, `dark flag ${JSON.stringify(val)} must return 404`)
      assert.equal(await res.text(), baseBody, 'dark 404 body must be uniform')
    }
    assert.equal(userCalled, 0, 'dark mode must never call userId()')
    assert.equal(fetchCalled, 0, 'dark mode must never call fetch()')
  }

  // 2. Allow-list of one: unauthenticated, empty, malformed, and non-allowlisted users get uniform 404 on create/get/pick/cancel.
  const baseline404 = await proxy.refuse().text()
  const deniedCases = [
    { label: 'signed-out', env: ENV_ON, uid: null },
    { label: 'empty-allowlist', env: { ...ENV_ON, AVATAR_SPAWN_ALLOWED_USERS: '' }, uid: USER_A },
    { label: 'empty-json-allowlist', env: { ...ENV_ON, AVATAR_SPAWN_ALLOWED_USERS: '[]' }, uid: USER_A },
    { label: 'multi-user-allowlist', env: { ...ENV_ON, AVATAR_SPAWN_ALLOWED_USERS: JSON.stringify([USER_A, USER_B]) }, uid: USER_A },
    { label: 'malformed-json-allowlist', env: { ...ENV_ON, AVATAR_SPAWN_ALLOWED_USERS: '["owner-alpha"' }, uid: USER_A },
    { label: 'non-allowlisted-user', env: ENV_ON, uid: USER_B },
  ]
  for (const tc of deniedCases) {
    let fetchCalled = 0
    const deps = {
      env: tc.env,
      userId: async () => tc.uid,
      fetch: async () => { fetchCalled++; throw new Error('must not fetch for denied caller') },
    }
    for (const res of [
      await proxy.handleCreateSpawn(makeCreateRequest(), deps),
      await proxy.handleGetSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}`), JOB_ID, deps),
      await proxy.handleGetSpawnCandidate(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`), JOB_ID, 'm1', deps),
      await proxy.handlePickSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/pick`, { method: 'POST', body: JSON.stringify({ candidate: 'c1' }) }), JOB_ID, deps),
      await proxy.handleCancelSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/cancel`, { method: 'POST' }), JOB_ID, deps),
    ]) {
      assert.equal(res.status, 404, `${tc.label} must return 404`)
      assert.equal(await res.text(), baseline404, `${tc.label} must return uniform 404`)
    }
    assert.equal(fetchCalled, 0, `${tc.label} must never call upstream`)
  }

  // 3. Owner Erase Exception: signed-in user NOT on allow-list can still DELETE /api/avatar/spawn/[id].
  {
    const seen = []
    const deps = {
      env: { ...ENV_ON, AVATAR_SPAWN_ALLOWED_USERS: '' },
      userId: async () => USER_B,
      fetch: async (url, init) => {
        seen.push({ url, headers: init.headers, method: init.method })
        return new Response(JSON.stringify({ erased: true, spawns: 1, packs: 1, files: 3 }), { status: 200 })
      },
    }
    const del = await proxy.handleDeleteSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}`, { method: 'DELETE' }), JOB_ID, deps)
    assert.equal(del.status, 200, 'signed-in owner erase succeeds even when allow-list is empty')
    assert.deepEqual(await del.json(), { id: JOB_ID, erased: true })
    assert.equal(seen.length, 1)
    assert.equal(seen[0].headers['X-Spawn-User'], USER_B)
  }

  // 4. Consent & photo validation: placeholder-1, missing items, bad MIME, oversized >10MiB rejected before upstream.
  {
    let fetchCalled = 0
    const deps = {
      env: ENV_ON,
      userId: async () => USER_A,
      fetch: async () => { fetchCalled++; throw new Error('must not call upstream on invalid intake') },
    }
    assert.equal((await proxy.handleCreateSpawn(makeCreateRequest({ consent: JSON.stringify(CONSENT_P1) }), deps)).status, 422, 'placeholder-1 rejected with 422')
    assert.equal((await proxy.handleCreateSpawn(makeCreateRequest({ consent: JSON.stringify({ ...CONSENT_P2, items: ['photo_use', 'adult'] }) }), deps)).status, 422, 'missing consent items rejected with 422')
    const tail = JSON.stringify(CONSENT_P2).slice(1)
    for (const consent of [
      '{"version":"placeholder-1",' + tail,
      '{"acceptedAt":null,' + tail,
      '{"it\\u0065ms":[],' + tail,
      JSON.stringify({ ...CONSENT_P2, extra: true }),
      JSON.stringify({ ...CONSENT_P2, items: [...CONSENT_P2.items, 'adult'] }),
      JSON.stringify({ ...CONSENT_P2, items: [...CONSENT_P2.items, 'unknown'] }),
      ...['2026-02-29T10:00:00Z', '2026-04-31T10:00:00+05:30', '2024-02-29T24:00:00Z',
          '0000-01-01T10:00:00Z', '2024-02-29T10:00:00'].map(acceptedAt =>
        JSON.stringify({ ...CONSENT_P2, acceptedAt })),
    ]) {
      assert.equal((await proxy.handleCreateSpawn(makeCreateRequest({ consent }), deps)).status, 422)
    }
    assert.equal((await proxy.handleCreateSpawn(makeCreateRequest({ photoType: 'image/gif' }), deps)).status, 422, 'bad MIME rejected with 422')
    assert.equal((await proxy.handleCreateSpawn(makeCreateRequest({ photoBytes: Buffer.alloc(10 * 1024 * 1024 + 1) }), deps)).status, 413, '>10MiB rejected with 413')
    assert.equal(fetchCalled, 0, 'invalid intake must make 0 upstream calls')
  }

  // 5. Valid create forwards exact W4 headers, ignores spoofed browser owner, sends server-derived owner & placeholder-2 consent.
  {
    const seen = []
    const deps = {
      env: ENV_ON,
      userId: async () => USER_A,
      fetch: async (url, init) => {
        const body = init.body
        seen.push({
          url,
          method: init.method,
          headers: init.headers,
          owner: JSON.parse(body.get('owner')),
          consent: JSON.parse(body.get('consent')),
          photoName: body.get('photo').name,
        })
        return new Response(JSON.stringify({ id: JOB_ID, status: 'intake' }), { status: 202 })
      },
    }
    const req = makeCreateRequest({ extraOwner: { app: 'spoof', tenantId: 'spoof', userId: USER_B } })
    const res = await proxy.handleCreateSpawn(req, deps)
    assert.equal(res.status, 202)
    assert.deepEqual(await res.json(), { id: JOB_ID, status: 'intake' })
    assert.equal(seen.length, 1)
    assert.equal(seen[0].url, `${UPSTREAM_URL}/v1/spawns`)
    assert.deepEqual(seen[0].headers, {
      'X-Spawn-App': 'deckster',
      'X-Spawn-App-Key': APP_KEY,
      'X-Spawn-Tenant': 'deckster',
      'X-Spawn-User': USER_A,
    })
    assert.deepEqual(seen[0].owner, { app: 'deckster', tenantId: 'deckster', userId: USER_A }, 'server session owner overrides spoofed browser owner')
    assert.equal(seen[0].consent.version, 'placeholder-2')
    assert.equal(seen[0].photoName, 'upload.png', 'local filename stripped')
  }

  // 6. GET status maps pack_id -> same-origin /api/avatar/pack/<packId> ONLY when ready; never forwards raw bucket URL.
  {
    const deps = {
      env: ENV_ON,
      userId: async () => USER_A,
      fetch: async () => new Response(JSON.stringify({
        id: JOB_ID,
        status: 'ready',
        progress: 157,
        pack_id: PACK_ID,
        packBaseUrl: 'https://raw-bucket.supabase.invalid/avatar-packs/' + PACK_ID,
        candidates: [],
      }), { status: 200 }),
    }
    const res = await proxy.handleGetSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}`), JOB_ID, deps)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.packId, PACK_ID)
    assert.equal(body.packBaseUrl, `/api/avatar/pack/${PACK_ID}`, 'must map ready pack_id to same-origin /api/avatar/pack/<id>')
    assert.ok(!JSON.stringify(body).includes('supabase.invalid'), 'raw bucket URL never forwarded')
  }

  // 7. Missing upstream config fails closed with 503 and NEVER leaks appKey or service URL.
  {
    const badEnv = { ...ENV_ON, AVATAR_SPAWN_SERVICE_URL: '' }
    const deps = {
      env: badEnv,
      userId: async () => USER_A,
      fetch: async () => { throw new Error('must not call fetch when unconfigured') },
    }
    const res = await proxy.handleGetSpawn(new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}`), JOB_ID, deps)
    assert.equal(res.status, 503)
    const text = await res.text()
    assert.ok(!text.includes(APP_KEY), '503 body must never leak AVATAR_SPAWN_APP_KEY')
    assert.ok(!text.includes(UPSTREAM_URL), '503 body must never leak service URL')
  }

  // Studio can only confirm deletion from a complete, consistent one-job receipt.
  const fixture = (reply, status = 200) => ({
    env: ENV_ON, userId: async () => USER_A, fetch: async () => Response.json(reply, { status }),
  })
  const erase = (reply, status) => proxy.handleDeleteSpawn(
    new Request('https://studio.invalid', {method:'DELETE'}), JOB_ID, fixture(reply, status))
  const complete = {erased:true, spawns:1, packs:0, files:0}
  for (const invalid of [{erased:'false'}, {spawns:0}, {packs:2}, {files:-1}, {files:0.5}, {erased:false}]) {
    assert.equal((await erase({...complete,...invalid})).status, 503)
  }
  assert.equal((await erase(complete, 202)).status, 503)
  assert.equal((await erase(complete)).status, 200)
  assert.equal((await erase({erased:true})).status, 503)
  const negative = await erase({erased:false, spawns:0, packs:0, files:0})
  assert.deepEqual(await negative.json(), {id:JOB_ID, erased:false})

  // A response for another job or unrecognized status cannot be attributed to this job.
  const read = reply => proxy.handleGetSpawn(new Request('https://studio.invalid'), JOB_ID, fixture(reply))
  assert.equal((await read({id:'different',status:'intake'})).status, 503)
  assert.equal((await read({id:JOB_ID,status:'unexpected'})).status, 503)
  for (const code of ['quality','under_18_unconfirmed','not_a_photo','public_figure']) {
    const res = await read({id:JOB_ID, status:'refused', refusal:{code,message:'private-marker'}})
    const body = await res.json()
    assert.equal(body.refusal.code, code)
    assert.ok(!JSON.stringify(body).includes('private-marker'))
  }
  assert.equal((await read({id:JOB_ID,status:'refused',refusal:{code:'unexpected'}})).status, 503)
  const failed = await read({id:JOB_ID,status:'failed',failure:{code:'private-marker'}})
  assert.deepEqual((await failed.json()).failure, {code:'spawn_failed'})
  const cancelled = await read({id:JOB_ID,status:'failed',failure:{code:'cancelled'}})
  assert.deepEqual((await cancelled.json()).failure, {code:'cancelled'})

  const premature = { id: JOB_ID, status: 'intake' }
  assert.equal((await proxy.handleCreateSpawn(makeCreateRequest(), fixture(premature, 200))).status, 503)
  assert.equal((await proxy.handleCreateSpawn(makeCreateRequest(), fixture({...premature, status:'ready'}, 202))).status, 503)

  // The active-job response is actionable and contains no service details.
  const busy = await proxy.handleCreateSpawn(makeCreateRequest(), fixture({detail:'private-marker'}, 409))
  assert.equal(busy.status, 409)
  assert.ok(!(await busy.text()).includes('private-marker'))

  // Daily generation cap 429 forwards cleanly with private, no-store and zero upstream detail leakage.
  const capped = await proxy.handleCreateSpawn(
    makeCreateRequest(),
    fixture({ error: 'daily_cap', detail: 'private-cap-marker-account-42' }, 429),
  )
  assert.equal(capped.status, 429)
  assert.equal(capped.headers.get('cache-control'), 'private, no-store')
  const cappedText = await capped.text()
  assert.deepEqual(JSON.parse(cappedText), { error: 'Daily generation limit reached' })
  assert.ok(!cappedText.includes('private-cap-marker'), '429 response must never leak upstream detail')

  // Candidate preview URL rewriting: /v1/spawns/candidates/<id> -> /api/avatar/spawn/<jobId>/candidates/<id>,
  // while keeping safe relative '/' and 'https://' preview URLs and dropping unsafe URLs.
  {
    const awaiting = await read({
      id: JOB_ID,
      status: 'awaiting_pick',
      progress: 40,
      candidates: [
        { id: 'm1', previewUrl: '/v1/spawns/candidates/m1' },
        { id: 'm2', previewUrl: '/v1/spawns/candidates/legacy-alias' },
        { id: 'm3', previewUrl: '/api/avatar/spawn/preview/m3' },
        { id: 'm4', previewUrl: 'https://cdn.example.invalid/m4.png' },
        { id: 'm5', previewUrl: '/v1/spawns/candidates/../secret' },
        { id: 'm6', previewUrl: 'javascript:alert(1)' },
        { id: 'm7', previewUrl: '//evil.invalid/m7.png' },
      ],
    })
    assert.equal(awaiting.status, 200)
    const body = await awaiting.json()
    assert.deepEqual(body.candidates, [
      { id: 'm1', previewUrl: `/api/avatar/spawn/${JOB_ID}/candidates/m1` },
      { id: 'm2', previewUrl: `/api/avatar/spawn/${JOB_ID}/candidates/m2` },
      { id: 'm3', previewUrl: '/api/avatar/spawn/preview/m3' },
      { id: 'm4', previewUrl: 'https://cdn.example.invalid/m4.png' },
    ])
  }

  // handleGetSpawnCandidate: method check, invalid ids, upstream errors, non-PNG / empty rejection, and happy-path PNG proxy.
  {
    // Non-GET when flag ON -> 405
    const nonGet = await proxy.handleGetSpawnCandidate(
      new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`, { method: 'POST' }),
      JOB_ID,
      'm1',
      { env: ENV_ON, userId: async () => USER_A, fetch: async () => { throw new Error('must not fetch on 405') } },
    )
    assert.equal(nonGet.status, 405)
    assert.equal(nonGet.headers.get('cache-control'), 'private, no-store')

    // Invalid jobId / candidateId -> uniform 404 without calling fetch
    for (const [badJob, badCand] of [['../bad', 'm1'], ['', 'm1'], [JOB_ID, '../bad'], [JOB_ID, 'a/b'], [JOB_ID, '']]) {
      let called = 0
      const res = await proxy.handleGetSpawnCandidate(
        new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`),
        badJob,
        badCand,
        { env: ENV_ON, userId: async () => USER_A, fetch: async () => { called++; throw new Error('must not fetch invalid id') } },
      )
      assert.equal(res.status, 404)
      assert.equal(await res.text(), baseline404)
      assert.equal(called, 0)
    }

    // Upstream 404 / 401 -> uniform 404
    for (const status of [404, 401]) {
      const res = await proxy.handleGetSpawnCandidate(
        new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`),
        JOB_ID,
        'm1',
        { env: ENV_ON, userId: async () => USER_A, fetch: async () => new Response('nope', { status }) },
      )
      assert.equal(res.status, 404)
      assert.equal(await res.text(), baseline404)
    }

    // Upstream non-200 / non-PNG content-type / empty body -> 503
    for (const badResp of [
      new Response(PIXEL_PNG, { status: 500, headers: { 'Content-Type': 'image/png' } }),
      new Response(PIXEL_PNG, { status: 200, headers: { 'Content-Type': 'image/jpeg' } }),
      new Response('<svg/>', { status: 200, headers: { 'Content-Type': 'image/svg+xml' } }),
      new Response(PIXEL_PNG, { status: 200 }),
      new Response(new Uint8Array(0), { status: 200, headers: { 'Content-Type': 'image/png' } }),
    ]) {
      const res = await proxy.handleGetSpawnCandidate(
        new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`),
        JOB_ID,
        'm1',
        { env: ENV_ON, userId: async () => USER_A, fetch: async () => badResp },
      )
      assert.equal(res.status, 503)
    }

    // Happy path: 200 image/png + private, no-store + nosniff + exact bytes + W4 auth headers
    const calls = []
    const okRes = await proxy.handleGetSpawnCandidate(
      new Request(`http://studio.test/api/avatar/spawn/${JOB_ID}/candidates/m1`),
      JOB_ID,
      'm1',
      {
        env: ENV_ON,
        userId: async () => USER_A,
        fetch: async (url, init) => {
          calls.push({ url, init })
          return new Response(PIXEL_PNG, { status: 200, headers: { 'Content-Type': 'Image/PNG; charset=binary' } })
        },
      },
    )
    assert.equal(okRes.status, 200)
    assert.equal(okRes.headers.get('content-type'), 'image/png')
    assert.equal(okRes.headers.get('cache-control'), 'private, no-store')
    assert.equal(okRes.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(Buffer.from(await okRes.arrayBuffer()), PIXEL_PNG)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, `${UPSTREAM_URL}/v1/spawns/${JOB_ID}/candidates/m1`)
    assert.equal(calls[0].init.method, 'GET')
    assert.equal(calls[0].init.cache, 'no-store')
    assert.equal(calls[0].init.redirect, 'error')
    assert.deepEqual(calls[0].init.headers, {
      'X-Spawn-App': 'deckster',
      'X-Spawn-App-Key': APP_KEY,
      'X-Spawn-Tenant': 'deckster',
      'X-Spawn-User': USER_A,
    })
  }
  for (const field of ['consent','photo[]','extra']) {
    const form = await makeCreateRequest().formData()
    if (field === 'consent') form.append(field, '{}')
    else form.append(field, new Blob([PIXEL_PNG], {type:'image/png'}), 'fixture.png')
    let called = false
    const req = new Request('https://studio.invalid', {method:'POST',body:form})
    const res = await proxy.handleCreateSpawn(req, {...fixture({}),fetch:async () => { called=true }})
    assert.equal(res.status, 422)
    assert.equal(called, false)
  }

  // 8. Disallowed HTTP method returns 405 when enabled.
  assert.equal(proxy.handleMethodNotAllowed(ENV_ON).status, 405)
}

async function runHttpClientSuite(httpSource = SRC.http) {
  const { mod: lib, url: libUrl } = await loadTs(SRC.lib)
  const { mod: httpMod } = await loadTs(httpSource, { './studio-avatar-spawn': libUrl })

  // Consent placeholder-2 constants & verbatim PK P1 wording check.
  assert.equal(lib.CONSENT_VERSION, 'placeholder-1')
  assert.equal(lib.CONSENT_VERSION_LIVE, 'placeholder-2')
  const photoUseLive = lib.CONSENT_ITEMS_LIVE.find(i => i.id === 'photo_use')
  assert.equal(
    photoUseLive?.text,
    'I understand what happens to my photo: it is sent once to our image provider to draw my cartoon. Deckster deletes its copy when I pick my look. The image provider may keep the photo for up to 30 days to check for abuse, and then deletes it. It is not used to train models.',
  )
  const recP1 = lib.buildConsentRecord(['photo_use', 'cartoon_result', 'adult', 'own_face'], Date.parse(NOW_ISO))
  const recP2 = lib.buildConsentRecord(['photo_use', 'cartoon_result', 'adult', 'own_face'], Date.parse(NOW_ISO), lib.CONSENT_VERSION_LIVE)
  assert.equal(recP1.version, 'placeholder-1')
  assert.equal(recP2.version, 'placeholder-2')

  // Full HttpSpawnClient offline lifecycle via injected fake fetch.
  const calls = []
  let pollStep = 0
  const pollResponses = [
    { id: JOB_ID, status: 'intake', progress: 0, candidates: [] },
    { id: JOB_ID, status: 'master', progress: 0, candidates: [] },
    {
      id: JOB_ID,
      status: 'awaiting_pick',
      progress: 0,
      candidates: [
        { id: 'm1', previewUrl: '/api/avatar/spawn/preview/m1' },
        { id: 'm2', previewUrl: '/api/avatar/spawn/preview/m2' },
        { id: 'm3', previewUrl: '/api/avatar/spawn/preview/m3' },
      ],
    },
    { id: JOB_ID, status: 'body', progress: 78, candidates: [] },
    { id: JOB_ID, status: 'ready', progress: 157, packId: PACK_ID, packBaseUrl: `/api/avatar/pack/${PACK_ID}`, candidates: [] },
  ]

  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body })
    if (url === '/api/avatar/spawn' && init.method === 'POST') {
      return new Response(JSON.stringify({ id: JOB_ID, status: 'intake' }), { status: 202 })
    }
    if (url === `/api/avatar/spawn/${JOB_ID}` && (init.method || 'GET') === 'GET') {
      const payload = pollResponses[Math.min(pollStep++, pollResponses.length - 1)]
      return new Response(JSON.stringify(payload), { status: 200 })
    }
    if (url === `/api/avatar/spawn/${JOB_ID}/pick` && init.method === 'POST') {
      return new Response(JSON.stringify({ id: JOB_ID, status: 'body', progress: 0, candidates: [] }), { status: 200 })
    }
    if (url === `/api/avatar/spawn/${JOB_ID}` && init.method === 'DELETE') {
      return new Response(JSON.stringify({ id: JOB_ID, erased: true }), { status: 200 })
    }
    if (url === '/api/avatar/companions') {
      return new Response(JSON.stringify({ companions: [{ id: PACK_ID, displayName: 'PK', packBaseUrl: `/api/avatar/pack/${PACK_ID}` }] }), { status: 200 })
    }
    return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 })
  }

  const memStore = new Map()
  const fakeStorage = {
    getItem: k => (memStore.has(k) ? memStore.get(k) : null),
    setItem: (k, v) => { memStore.set(k, String(v)) },
  }
  const client = new httpMod.HttpSpawnClient({ userId: USER_A, fetch: fakeFetch, storage: fakeStorage, now: () => Date.parse(NOW_ISO) })

  // Rejects placeholder-1 on createJob.
  await assert.rejects(() => client.createJob(recP1), /consent_version_unsupported/)

  const pending = await client.createJob(recP2)
  assert.equal(pending.stage, 'upload')
  const submitted = await client.submitPhoto(pending.id, new Blob([PIXEL_PNG], { type: 'image/png' }))
  assert.equal(submitted.id, JOB_ID)
  assert.equal(submitted.stage, 'intake')

  assert.equal((await client.getJob(JOB_ID)).stage, 'intake')
  assert.equal((await client.getJob(JOB_ID)).stage, 'masters')
  const pickJob = await client.getJob(JOB_ID)
  assert.equal(pickJob.stage, 'pick')
  assert.equal(pickJob.candidates.length, 3)
  assert.equal(pickJob.candidates[0].label, 'Option 1')

  const afterPick = await client.pickMaster(JOB_ID, 'm2')
  assert.equal(afterPick.stage, 'building')
  assert.equal((await client.getJob(JOB_ID)).stage, 'building')

  const ready = await client.getJob(JOB_ID)
  assert.equal(ready.stage, 'ready')
  assert.equal(ready.packId, PACK_ID)
  assert.equal(ready.packBaseUrl, `/api/avatar/pack/${PACK_ID}`)

  // saveDisplayName MUST NOT send displayName to the spawn service (0 network calls).
  const callsBeforeName = calls.length
  const saved = await client.saveDisplayName(JOB_ID, 'My Clay Pal')
  assert.equal(saved.displayName, 'My Clay Pal')
  assert.equal(calls.length, callsBeforeName, 'saveDisplayName must never send displayName to spawn service')

  // listPacks merges server /api/avatar/companions with local display name.
  const listed = await client.listPacks()
  assert.equal(listed.length, 1)
  assert.equal(listed[0].displayName, 'My Clay Pal')
  assert.equal(listed[0].packBaseUrl, `/api/avatar/pack/${PACK_ID}`)

  // Existing explicit job DELETE is still supported.
  const receipt = await client.deletePack(JOB_ID)
  assert.deepEqual(receipt, { id: JOB_ID, erased: true })

  // Refusal maps cleanly and never loops; failure throws cleanly.
  const refusedClient = new httpMod.HttpSpawnClient({
    userId: USER_A,
    storage: null,
    fetch: async () => new Response(JSON.stringify({ id: 'j-ref', status: 'refused', progress: 0, refusal: { code: 'quality', message: 'Low quality' } }), { status: 200 }),
  })
  const refusedJob = await refusedClient.getJob('j-ref')
  assert.equal(refusedJob.stage, 'refused')
  assert.equal(refusedJob.refusal, 'quality')

  const failedClient = new httpMod.HttpSpawnClient({
    userId: USER_A,
    storage: null,
    fetch: async () => new Response(JSON.stringify({ id: 'j-fail', status: 'failed', progress: 0, failure: { code: 'cap_reached' } }), { status: 200 }),
  })
  await assert.rejects(() => failedClient.getJob('j-fail'), /cap_reached/)

  const confirmed = { id: JOB_ID, status: 'failed', failure: { code: 'cancelled' } }
  for (const [body, status, expected] of [
    [confirmed, 200, true],
    [{ ...confirmed, id: 'different-job' }, 200, false],
    [{ ...confirmed, status: 'ready' }, 200, false],
    [{ ...confirmed, failure: { code: 'cap_reached' } }, 200, false],
    [null, 200, false],
    [confirmed, 404, false],
  ]) {
    const cancellable = new httpMod.HttpSpawnClient({
      userId: USER_A,
      storage: null,
      fetch: async (url, init) => {
        assert.equal(url, `/api/avatar/spawn/${JOB_ID}/cancel`)
        assert.equal(init.method, 'POST')
        return Response.json(body, { status })
      },
    })
    assert.equal(await cancellable.cancelJob(JOB_ID), expected)
  }
}

function defer() {
  let resolve, reject
  const promise = new Promise((onResolve, onReject) => { resolve = onResolve; reject = onReject })
  return { promise, resolve, reject }
}

function mountLiveSpawn(client, { startAtConsent = true } = {}) {
  const require = createRequire(import.meta.url)
  const modules = new Map()
  const imports = {
    '@/lib/studio-avatar-spawn': LIB_REL,
    './steps': 'components/studio-avatar-spawn/steps.tsx',
  }
  const intervals = new Set()
  const revoked = []
  const urls = { createObjectURL: () => 'blob:synthetic-preview', revokeObjectURL: url => revoked.push(url) }
  const env = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_SPAWN: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_SPAWN_LIVE: 'true',
  }
  function load(rel) {
    if (modules.has(rel)) return modules.get(rel).exports
    const module = { exports: {} }
    modules.set(rel, module)
    const getImport = spec => spec in imports ? load(imports[spec]) : spec.endsWith('.css') ? {} : require(spec)
    const { outputText } = ts.transpileModule(read(rel), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS },
      fileName: rel,
    })
    new Function('module', 'exports', 'require', 'process', 'URL', 'setInterval', 'clearInterval', outputText)(
      module, module.exports, getImport, { env }, urls,
      fn => { intervals.add(fn); return fn }, fn => intervals.delete(fn),
    )
    return module.exports
  }

  const { StudioAvatarSpawnApp } = load(APP_REL)
  const root = new Root()
  root.setElement(React.createElement(StudioAvatarSpawnApp, { userId: USER_A, client, startAtConsent }))
  root.flush()
  const nodes = (type, filter = () => true) => hostNodes(root.tree).filter(node => node.type === type && filter(node))
  const button = label => nodes('button', node => textOf(node).trim() === label)[0]
  const settle = async () => { await new Promise(resolve => setImmediate(resolve)); root.flush() }
  async function click(label) {
    const control = button(label)
    assert.ok(control && !control.props.disabled, label + ' is enabled')
    control.props.onClick()
    await settle()
  }
  return { root, nodes, button, settle, click, intervals, revoked, text: () => textOf(root.tree) }
}

async function runCancelUI() {
  const job = (stage, fields = {}) => ({ id: JOB_ID, stage, progress: 12, candidates: [], ...fields })
  async function reachUpload(app) {
    for (const checkbox of app.nodes('input', node => node.props.type === 'checkbox')) {
      checkbox.props.onChange()
      app.root.flush()
    }
    await app.click('Continue')
    const input = () => app.nodes('input', node => node.props.type === 'file')[0]
    assert.equal(input().props.accept, 'image/jpeg,image/png,image/webp')
    for (const file of [{type:'image/heic',size:20}, {type:'image/jpeg',size:0}, {type:'image/png',size:10485761}]) {
      input().props.onChange({ target:{ files:[file] } })
      app.root.flush()
      assert.equal(app.button('Make my avatar').props.disabled, true)
      assert.match(app.text(), /JPEG, PNG or WebP/)
    }
    input().props.onChange({ target: { files: [new Blob([PIXEL_PNG], { type: 'image/png' })] } })
    app.root.flush()
    assert.match(app.text(), /send your photo for creation/)
    assert.doesNotMatch(app.text(), /Your photo stays in this tab/)
  }

  for (const status of [409, 413, 422]) {
    const rejected = mountLiveSpawn({
      createJob: async () => job('upload'), listPacks: async () => [],
      submitPhoto: async () => { throw new Error('spawn_create_failed_' + status) },
    })
    try {
      await reachUpload(rejected)
      await rejected.click('Make my avatar')
      assert.deepEqual(rejected.revoked, ['blob:synthetic-preview'])
      assert.match(rejected.text(), status === 409 ? /already in progress/ : /upload was declined/)
      assert.doesNotMatch(rejected.text(), /could not confirm the upload|Creation cancelled/)
      await rejected.click('Create my avatar')
      const consent = rejected.nodes('input', node => node.props.type === 'checkbox')
      assert.equal(consent.length, 4)
      assert.ok(consent.every(n => !n.props.checked))
    } finally {
      rejected.root.unmount()
    }
  }

  const unknownSubmit = defer()
  const upload = mountLiveSpawn({ createJob: async () => job('upload'), submitPhoto: () => unknownSubmit.promise, listPacks: async () => [] })
  try {
    await reachUpload(upload)
    const staleLocalCancel = upload.button('Cancel').props.onClick
    await upload.click('Make my avatar')
    assert.equal(upload.button('Cancel').props.disabled, true)
    staleLocalCancel()
    unknownSubmit.reject(new Error('no receipt'))
    await upload.settle()
    staleLocalCancel()
    await upload.settle()
    assert.match(upload.text(), /could not confirm the upload/)
    assert.doesNotMatch(upload.text(), /Creation cancelled/)
    assert.equal(upload.button('Make my avatar').props.disabled, true)
    assert.deepEqual(upload.revoked, ['blob:synthetic-preview'])
  } finally {
    upload.root.unmount()
  }

  const stalePoll = defer()
  const firstCancel = defer()
  const confirmedCancel = defer()
  const picked = job('pick', { candidates: [{ id: 'choice-1', previewUrl: '/fixture', label: 'Fixture' }] })
  let polls = 0, cancels = 0, picks = 0
  const postSubmit = mountLiveSpawn({
    createJob: async () => job('upload'),
    submitPhoto: async () => job('intake'),
    getJob: () => ++polls === 1 ? stalePoll.promise : Promise.resolve(picked),
    cancelJob: id => {
      assert.equal(id, JOB_ID)
      return ++cancels === 1 ? firstCancel.promise : confirmedCancel.promise
    },
    pickMaster: async () => { picks++; return job('building') },
    listPacks: async () => [],
  })
  try {
    await reachUpload(postSubmit)
    await postSubmit.click('Make my avatar')
    const poll = [...postSubmit.intervals][0]
    assert.ok(poll)
    poll()
    await postSubmit.click('Cancel')
    assert.deepEqual(postSubmit.revoked, ['blob:synthetic-preview'])
    stalePoll.resolve(picked)
    await postSubmit.settle()
    assert.equal(postSubmit.nodes('section', node => node.props['data-sas-step'] === 'pick').length, 0)
    firstCancel.resolve(false)
    await postSubmit.settle()
    assert.match(postSubmit.text(), /could not confirm cancellation/)
    assert.doesNotMatch(postSubmit.text(), /Creation cancelled/)

    poll()
    await postSubmit.settle()
    assert.match(postSubmit.text(), /Choose your look/)
    assert.doesNotMatch(postSubmit.text(), /placeholders from our existing cast|let go of for good/)
    postSubmit.nodes('input', node => node.props.type === 'radio')[0].props.onChange()
    postSubmit.root.flush()
    const stalePick = postSubmit.button("That's me").props.onClick
    await postSubmit.click('Cancel')
    stalePick()
    confirmedCancel.resolve(true)
    await postSubmit.settle()
    stalePick()
    await postSubmit.settle()
    assert.equal(picks, 0)
    assert.match(postSubmit.text(), /Creation cancelled/)
    assert.equal(postSubmit.intervals.size, 0)
  } finally {
    postSubmit.root.unmount()
  }
}

async function runGeneratedEraseRoute() {
  const { url: proxyUrl } = await loadTs(SRC.proxy)
  const { url: registryUrl } = await loadTs(read('lib/server/avatar-pack-access.ts'))
  const { url: authUrl } = await loadTs('export async function getServerSession() { return globalThis.__eraseFixtureSession }')
  const { url: authOptionsUrl } = await loadTs('export const authOptions = {}')
  const { mod: route } = await loadTs(read('app/api/avatar/spawn/packs/[id]/route.ts'), {
    'next-auth': authUrl,
    '@/lib/auth-options': authOptionsUrl,
    '@/lib/server/avatar-pack-access': registryUrl,
    '@/lib/server/avatar-spawn-proxy': proxyUrl,
  })
  const previousEnv = process.env
  const previousFetch = globalThis.fetch
  const calls = []
  let receipt = { erased: true, spawns: 1, packs: 1, files: 3, jobId: 'private-fixture-job' }
  process.env = { ...ENV_ON, AVATAR_SPAWN_ALLOWED_USERS: '[]' }
  globalThis.__eraseFixtureSession = { user: { id: USER_A } }
  globalThis.fetch = async (url, init) => {
    calls.push([String(url), init])
    const owner = init.headers['X-Spawn-User']
    const accepted = owner === USER_A && url === `${UPSTREAM_URL}/v1/packs/${PACK_ID}`
    return Response.json(accepted ? receipt : { error: 'Not found' }, { status: accepted ? 200 : 404 })
  }
  const erase = id => route.DELETE(new Request(`http://studio.test/api/avatar/spawn/packs/${id}`, {
    method: 'DELETE', headers: { 'X-Spawn-User': USER_B },
  }), { params: Promise.resolve({ id }) })

  try {
    const res = await erase(PACK_ID)
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('cache-control'), 'private, no-store')
    assert.deepEqual(await res.json(), { id: PACK_ID, erased: true })
    assert.equal(calls[0][1].headers['X-Spawn-User'], USER_A)
    assert.equal(calls[0][1].method, 'DELETE')
    assert.equal(calls[0][1].body, undefined)
    assert.equal(calls[0][1].redirect, 'error')

    receipt = { erased: false, spawns: 0, packs: 0, files: 0 }
    assert.deepEqual(await (await erase(PACK_ID)).json(), { id: PACK_ID, erased: false })
    receipt = { erased: 'true', spawns: 1, packs: 1, files: 3 }
    assert.equal((await erase(PACK_ID)).status, 503)

    const unknown = await erase('u-' + 'z'.repeat(26))
    assert.equal(unknown.status, 404)
    const uniform = await unknown.text()
    globalThis.__eraseFixtureSession = { user: { id: USER_B } }
    const other = await erase(PACK_ID)
    assert.equal(other.status, 404)
    assert.equal(await other.text(), uniform)
    assert.equal(calls.at(-1)[1].headers['X-Spawn-User'], USER_B)

    const checked = calls.length
    globalThis.__eraseFixtureSession = null
    assert.equal(await (await erase(PACK_ID)).text(), uniform)
    globalThis.__eraseFixtureSession = { user: { id: USER_A } }
    process.env.AVATAR_COMPANIONS_REGISTRY = JSON.stringify([{ id: PACK_ID, displayName: 'Fixture', owner: { userId: USER_A } }])
    assert.equal(await (await erase(PACK_ID)).text(), uniform)
    assert.equal(await (await erase('malformed')).text(), uniform)
    process.env.STUDIO_AVATAR_SPAWN_LIVE_ENABLED = 'false'
    assert.equal(await (await erase(PACK_ID)).text(), uniform)
    assert.equal(calls.length, checked)
  } finally {
    process.env = previousEnv
    globalThis.fetch = previousFetch
    delete globalThis.__eraseFixtureSession
  }
}

async function runGeneratedEraseUI() {
  const { url: libUrl } = await loadTs(SRC.lib)
  const { mod: http } = await loadTs(SRC.http, { './studio-avatar-spawn': libUrl })
  const generated = { id: PACK_ID, displayName: 'Fixture', packBaseUrl: `/api/avatar/pack/${PACK_ID}` }
  const listPath = '/api/avatar/companions'
  const erasePath = '/api/avatar/spawn/packs/' + PACK_ID

  for (const scenario of ['confirmed', 'negative', 'missing', 'mismatch', 'stale', 'hidden', 'fallback', 'unscoped']) {
    const calls = []
    let erased = false
    const client = new http.HttpSpawnClient({
      userId: USER_A,
      storage: null,
      fetch: async (url, init) => {
        calls.push([url, init.method])
        if (url === listPath) {
          const confirmErased = init.headers?.['X-Avatar-Confirm-Erase']
          assert.equal(confirmErased, erased ? PACK_ID : undefined)
          const hide = erased && scenario !== 'stale'
          const marker = !erased || scenario === 'unscoped' ? 'current'
            : scenario === 'fallback' ? null
            : scenario === 'hidden' || scenario === 'stale' ? 'present' : 'absent'
          const companions = scenario === 'hidden' && erased
            ? Array.from({ length: 20 }, (_, index) => {
              const id = 'u-' + index.toString(36).padStart(26, 'q')
              return { id, packBaseUrl: '/api/avatar/pack/' + id, displayName: 'Other fixture' }
            })
            : hide ? [] : [generated]
          return Response.json({ companions }, {
            headers: marker ? { 'X-Avatar-Generated-Packs': marker } : {},
          })
        }
        assert.equal(url, erasePath)
        assert.equal(init.method, 'DELETE')
        if (scenario === 'missing') return new Response(null, { status: 404 })
        erased = !['negative', 'mismatch'].includes(scenario)
        return Response.json({ id: scenario === 'mismatch' ? 'fixture-other' : PACK_ID, erased: scenario !== 'negative' })
      },
    })

    const app = mountLiveSpawn(client, { startAtConsent: false })
    const rows = () => app.nodes('li', node => node.props['data-sas-companion'] === PACK_ID).length
    try {
      await app.settle()
      assert.equal(rows(), 1)
      await app.click('Delete')
      await app.click('Delete companion')
      if (scenario === 'confirmed') {
        assert.equal(rows(), 0)
        assert.match(app.text(), /Deleted Fixture\./)
      } else {
        assert.equal(rows(), 1, scenario)
        assert.doesNotMatch(app.text(), /Deleted Fixture\./)
        assert.match(app.text(), /could not confirm deletion/)
      }
      assert.deepEqual(calls, [[listPath, 'GET'], [erasePath, 'DELETE'], ...(erased ? [[listPath, 'GET']] : [])])
    } finally {
      app.root.unmount()
    }
  }
}

await check('Server spawn proxy dark mode, allow-list of one, owner erase, consent placeholder-2, W4 headers, packBaseUrl mapping, 503 fail-closed', () => runProxySuite())
await check('HttpSpawnClient offline lifecycle, placeholder-2 wording, local displayName isolation, refusal/failure handling', () => runHttpClientSuite())
await check('Live cancellation confirms the matching receipt, drops the preview, and rejects stale work', () => runCancelUI())
await check('Generated erase route scopes owner, preserves privacy and sanitizes the receipt', () => runGeneratedEraseRoute())
await check('Fresh generated-pack erase awaits a matching receipt and authoritative refreshed state', () => runGeneratedEraseUI())
await check('Zero console.* calls, zero browser-side server-secret references, clean strip & env block', () => {
  const stripComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')
  for (const rel of [PROXY_REL, LIB_REL, HTTP_REL, APP_REL, ...ROUTES]) {
    assert.doesNotMatch(stripComments(read(rel)), /\bconsole\b/, `${rel} must have zero console calls`)
  }
  for (const rel of [LIB_REL, HTTP_REL, APP_REL]) {
    assert.doesNotMatch(read(rel), /AVATAR_SPAWN_APP_KEY|AVATAR_SPAWN_SERVICE_URL|AVATAR_SPAWN_ALLOWED_USERS|SUPABASE_SERVICE_ROLE_KEY/, `${rel} must not name server secrets`)
  }
  assert.ok(
    read('app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts').includes('handleGetSpawnCandidate') &&
    read('app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts').includes("export const dynamic = 'force-dynamic'") &&
    read('app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts').includes("export const runtime = 'nodejs'") &&
    read('app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts').includes('getServerSession(authOptions)') &&
    read('app/api/avatar/spawn/[id]/candidates/[candidateId]/route.ts').includes('handleMethodNotAllowed(process.env)'),
    'candidate preview route follows exact auth, runtime, and method-not-allowed contract',
  )
  assert.ok(read('.env.example').includes(AVATAR_SPAWN_LIVE_ENV_BLOCK.trim()), '.env.example contains exact AV-B3 block')
  assert.ok(
    read(APP_REL).includes('Create your own companion from a photo. Deckster deletes its copy when you pick your look, cancel, or are refused (and after 24 hours if abandoned); our image provider may keep the photo for up to 30 days for abuse checks.'),
    'live intro copy matches placeholder-2 consent and W4 24h/cancel/refusal deletion truth (T2-670-1)',
  )
  // Strip idempotency check.
  for (const rel of [LIB_REL, APP_REL, 'scripts/studio-later-changes.mjs', 'scripts/test-studio-avatar-spawn.mjs']) {
    const once = stripAvatarSpawnLive(rel, read(rel))
    const twice = stripAvatarSpawnLive(rel, once)
    assert.equal(once, twice, `stripAvatarSpawnLive must be idempotent on ${rel}`)
  }
  assert.equal(AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES.size, 12, 'original exact 12-file fence')
  assert.deepEqual([...AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES].sort(), [
    'app/(app)/studio/companions/page.tsx',
    'app/(app)/studio/companions/creation-access.ts',
    'app/(app)/studio/companions/layout.tsx',
    'app/(app)/studio/companions/create/page.tsx',
    'app/(app)/studio/companions/coexist.test.mjs',
    'scripts/test-studio-avatar-spawn.mjs',
    'components/studio-avatar-spawn/creation-access-context.tsx',
    'components/studio-avatar-spawn/my-companions-page.tsx',
    'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
    'scripts/studio-avatar-spawn-live-strip.mjs',
    'scripts/test-studio-avatar-spawn-live.mjs',
  ].sort(), 'coexistence is fenced separately from the AV-B3 draft')
  assert.deepEqual([...AVATAR_SPAWN_LIVE_CANCEL_SCOPE_FILES].sort(), [
    'components/studio-avatar-spawn/steps.tsx',
    'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
    'lib/studio-avatar-spawn-http.ts',
    'lib/studio-avatar-spawn.ts',
    'scripts/studio-avatar-spawn-live-strip.mjs',
    'scripts/test-studio-avatar-spawn-live.mjs',
  ].sort(), 'cancellation is fenced separately from coexistence')
  assert.deepEqual([...AVATAR_SPAWN_LIVE_PACKS_SCOPE_FILES].sort(), [
    'app/api/avatar/companions/route.ts',
    'app/api/avatar/pack/[packId]/[...path]/route.ts',
    'lib/server/avatar-pack-access.ts',
    'lib/server/avatar-spawn-proxy.ts',
    'scripts/studio-avatar-spawn-live-strip.mjs',
    'scripts/test-studio-avatar-pack-route.mjs',
    'scripts/test-studio-avatar-spawn-live.mjs',
  ].sort(), 'generated pack integration is fenced separately')
  assert.deepEqual([...AVATAR_SPAWN_LIVE_ERASE_SCOPE_FILES].sort(), [
    'app/api/avatar/spawn/packs/[id]/route.ts',
    'components/studio-avatar-spawn/studio-avatar-spawn-app.tsx',
    'lib/server/avatar-pack-access.ts',
    'lib/server/avatar-spawn-proxy.ts',
    'lib/studio-avatar-spawn-http.ts',
    'lib/studio-avatar-spawn.ts',
    'scripts/studio-avatar-spawn-live-strip.mjs',
    'scripts/test-studio-avatar-pack-route.mjs',
    'scripts/test-studio-avatar-spawn-live.mjs',
  ].sort(), 'generated pack erasure is fenced separately')
  assert.deepEqual(AVATAR_SPAWN_LIVE_SCOPE_FILES, new Set([
    ...AVATAR_SPAWN_LIVE_BASE_SCOPE_FILES, ...AVATAR_SPAWN_LIVE_COEXIST_SCOPE_FILES,
    ...AVATAR_SPAWN_LIVE_CANCEL_SCOPE_FILES, ...AVATAR_SPAWN_LIVE_PACKS_SCOPE_FILES, ...AVATAR_SPAWN_LIVE_ERASE_SCOPE_FILES,
  ]), 'the existing registry sees both Avatar fences')
})

// ---- In-memory mutants (11 mutants, all MUST fail) ----
let caught = 0
const missed = []
async function mutant(label, fn) {
  try {
    await fn()
    missed.push(label)
    console.error(`MISSED mutant: ${label}`)
  } catch (err) {
    if (err instanceof SwapError || err?.code !== 'ERR_ASSERTION') {
      missed.push(label)
      console.error(`MISSED mutant (non-assertion): ${label}: ${err?.message ?? err}`)
    } else {
      caught++
      console.log(`CAUGHT mutant: ${label}`)
    }
  }
}

await mutant('1. accepting placeholder-1 consent', () =>
  runProxySuite(swap(SRC.proxy, 'if (obj.version !== LIVE_CONSENT_VERSION) return null', "if (obj.version !== LIVE_CONSENT_VERSION && obj.version !== 'placeholder-1') return null")))

await mutant('2. bypassing allow-list when empty', () =>
  runProxySuite(swap(SRC.proxy, '  if (!isAllowedSpawnUser(deps.env, userId)) return refuse()\n\n  let form: FormData', '  if (parseAllowedUsers(deps.env[SPAWN_ALLOWED_USERS_VAR]).size > 0 && !isAllowedSpawnUser(deps.env, userId)) return refuse()\n\n  let form: FormData')))

await mutant('3. trusting client-supplied owner.userId', () =>
  runProxySuite(swap(SRC.proxy, "outbound.set('owner', JSON.stringify({ app: config.app, tenantId: config.tenantId, userId }))", "outbound.set('owner', typeof form.get('owner') === 'string' ? String(form.get('owner')) : JSON.stringify({ app: config.app, tenantId: config.tenantId, userId }))")))

await mutant('4. exposing /api/avatar/spawn when flag OFF', () =>
  runProxySuite(swap(SRC.proxy, 'export async function handleCreateSpawn(request: Request, deps: SpawnProxyDeps): Promise<Response> {\n  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()', 'export async function handleCreateSpawn(request: Request, deps: SpawnProxyDeps): Promise<Response> {')))

await mutant('5. leaking AVATAR_SPAWN_APP_KEY in 503 body', () =>
  runProxySuite(swap(SRC.proxy, "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n\n  const config = resolveUpstreamConfig(deps.env)\n  if (config === null) return unavailable()\n\n  let upstream: Response\n  try {\n    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}`, {\n      method: 'GET',", "  if (typeof jobId !== 'string' || !JOB_ID_PATTERN.test(jobId)) return refuse()\n\n  const config = resolveUpstreamConfig(deps.env)\n  if (config === null) return jsonResponse({ error: 'missing ' + (deps.env[SPAWN_APP_KEY_VAR] || '') }, 503)\n\n  let upstream: Response\n  try {\n    upstream = await deps.fetch(`${config.baseUrl}/v1/spawns/${encodeURIComponent(jobId)}`, {\n      method: 'GET',")))

await mutant('6. sending displayName to spawn service in saveDisplayName', () =>
  runHttpClientSuite(swap(SRC.http, "this.saveLocalEntries(at >= 0 ? entries.map((e, i) => (i === at ? entry : e)) : [...entries, entry])", "await this.fetchImpl('/api/avatar/spawn/name', { method: 'POST', body: JSON.stringify({ displayName: name }) }); this.saveLocalEntries(at >= 0 ? entries.map((e, i) => (i === at ? entry : e)) : [...entries, entry])")))

await mutant('7. blocking owner erase when removed from allow-list', () =>
  runProxySuite(swap(SRC.proxy, 'export async function handleDeleteSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {\n  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()\n  if (request.method.toUpperCase() !== \'DELETE\') return jsonResponse({ error: \'Method not allowed\' }, 405)\n  const userId = await sessionUserId(deps)\n  if (userId === null) return refuse()', 'export async function handleDeleteSpawn(request: Request, jobId: string, deps: SpawnProxyDeps): Promise<Response> {\n  if (!studioAvatarSpawnLiveServerOn(deps.env)) return refuse()\n  if (request.method.toUpperCase() !== \'DELETE\') return jsonResponse({ error: \'Method not allowed\' }, 405)\n  const userId = await sessionUserId(deps)\n  if (userId === null || !parseAllowedUsers(deps.env[SPAWN_ALLOWED_USERS_VAR]).has(userId)) return refuse()')))

await mutant('8. forwarding raw upstream bucket URL instead of same-origin /api/avatar/pack/<id>', () =>
  runProxySuite(swap(SRC.proxy, 'packBaseUrl = `${PACK_ROUTE_BASE}/${rawPackId}`', "packBaseUrl = typeof obj.packBaseUrl === 'string' ? obj.packBaseUrl : `${PACK_ROUTE_BASE}/${rawPackId}`")))

await mutant('9. accepting a repeated consent field when the last value is valid', () =>
  runProxySuite(swap(SRC.proxy, 'separators?.length !== 3 || ', '')))

await mutant('10. accepting invalid dates normalized by Date.parse', () =>
  runProxySuite(swap(SRC.proxy, 'return Number.isFinite(midnight) && new Date(midnight).toISOString().slice(0, 10) === day', 'return Number.isFinite(midnight)')))

await mutant('11. accepting extra consent items', () =>
  runProxySuite(swap(SRC.proxy, ' || obj.items.length !== REQUIRED_CONSENT_ITEMS.length', '')))

await mutant('12. swallowing upstream 429 as 503', () =>
  runProxySuite(swap(SRC.proxy, "  if (upstream.status === 429) return jsonResponse({ error: 'Daily generation limit reached' }, 429)\n", '')))

await mutant('13. forwarding raw /v1/spawns/candidates/ previewUrl without rewrite', () =>
  runProxySuite(swap(SRC.proxy, "rawPreview === `/v1/spawns/candidates/${c.id}` || rawPreview.startsWith('/v1/spawns/candidates/')", 'false')))

await mutant('14. accepting non-PNG content-type in handleGetSpawnCandidate', () =>
  runProxySuite(swap(SRC.proxy, "if (typeof contentType !== 'string' || !contentType.trim().toLowerCase().startsWith('image/png')) {", 'if (false) {')))

fs.rmSync(tmp, { recursive: true, force: true })
console.log(`\n${passed} passed, ${failed.length} failed; mutants ${caught} caught, ${missed.length} missed`)
if (failed.length > 0 || missed.length > 0) process.exit(1)
