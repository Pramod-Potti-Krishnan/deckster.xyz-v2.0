import assert from 'node:assert/strict'
import * as crypto from 'node:crypto'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

const origin = 'https://deckster-xyz-uat.vercel.app'
const flags = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_CHAT_V2: 'true',
  NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true',
  NEXTAUTH_SECRET: 'local-synthetic-fixture-not-a-service-credential',
  NODE_ENV: 'production',
}
function load(path, globals = {}) {
  const source = readFileSync(new URL('../../../' + path, import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  runInNewContext(outputText, { exports, Headers, Response, TextEncoder, Buffer, process: { env: flags }, ...globals })
  return exports
}

const browser = where => load('lib/studio-companion.ts', { window: { location: { origin: where } } })
const f10 = browser(origin)
const outside = browser('https://deckster.xyz')
const server = load('lib/server/avatar-pack-access.ts')
const settings = load('lib/studio-profile-companions.ts')
const ids = ['arjun', 'gabe', 'kofi', 'hana', 'noor', 'lucia', 'dottie']
assert.equal(f10.RELEASED_HUMAN_COMPANION_IDS.join(), ids.join())
assert.equal(f10.isReleasedHumanCompanionId('constructor'), false)
assert.equal(f10.isReleasedHumanCompanionId('unknown'), false)
const cards = ids.map(id => ({ id, name: f10.RELEASED_HUMAN_COMPANIONS[id].name, kind: 'stock',
  voiceId: f10.RELEASED_HUMAN_COMPANIONS[id].voice, portraitUrl: f10.releasedHumanCompanionPortrait(id) }))
let userId = 'synthetic-settings-owner'
let enabled = true
let guardCalls = 0
const requireRoute = specifier => {
  switch (specifier) {
    case 'node:crypto': return crypto
    case 'next-auth': return { getServerSession: async () => userId ? { user: { id: userId } } : null }
    case '@/lib/auth-options': return { authOptions: {} }
    case '@/lib/studio-companion': return f10
    case '@/lib/server/avatar-pack-access': return server
    case '@/lib/server/avatar-pilot-access': return { canAccessAvatarPilot: async () => false }
    case '@/lib/server/human-call-assets': return { canAccessHumanCall: async req => {
      guardCalls++
      return enabled && new URL(req.url).origin === origin
    } }
    case '@/lib/server/avatar-spawn-proxy': return { listGeneratedSpawnPacks: async () => null }
    default: throw Error(`Unexpected module: ${specifier}`)
  }
}
const list = load('app/api/avatar/companions/route.ts', { require: requireRoute })
const choice = load('app/api/avatar/companion-choice/route.ts', { require: requireRoute })
let cookie = ''
function request(path, { host = origin, method = 'GET', id } = {}) {
  const headers = cookie ? { Cookie: cookie } : {}
  const body = id === undefined ? undefined : JSON.stringify({ primary_companion_id: id })
  return new Request(host + path, { method, headers, body })
}
const listPath = '/api/avatar/companions'
const choicePath = '/api/avatar/companion-choice'
function fetchFromRoutes(path, init = {}) {
  const isChoice = path === choicePath
  assert.ok(isChoice || path === listPath)
  if (init.method === 'PATCH') {
    return list.PATCH(request(path, { method: 'PATCH', id: JSON.parse(init.body).primary_companion_id })).then(response => {
      const setCookie = response.headers.get('Set-Cookie')
      if (setCookie) {
        assert.match(setCookie, /; HttpOnly; SameSite=Lax; Path=\/api\/avatar; Max-Age=\d+; Secure$/)
        cookie = setCookie.split(';', 1)[0]
      }
      return response
    })
  }
  return (isChoice ? choice : list).GET(request(path))
}
function memory() {
  const entries = new Map()
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) }
}

const fresh = await list.GET(request(listPath)).then(r => r.json())
assert.equal(fresh.pilot_human_available, true)
const unchosen = await choice.GET(request(choicePath)).then(r => r.json())
assert.equal(unchosen.chosen, false)
const disk = memory()
const store = f10.studioCompanionStore
store.useStorage(() => disk)
store.setSession('existing')
await store.readAccount(fetchFromRoutes)
assert.equal(store.get().id, 'maya')
const tested = []
for (const id of ids) {
  const expected = f10.RELEASED_HUMAN_COMPANIONS[id]
  const ok = await settings.savePrimaryCompanion(id, fetchFromRoutes, cards)
  assert.equal(ok.ok, true, id)
  assert.equal(ok.primaryCompanionId, id)
  const selected = await f10.withCompanionChoice(settings.fetchProfileCompanions(fetchFromRoutes, cards), fetchFromRoutes)
  assert.equal(selected.pilotHumanAvailable, true)
  assert.equal(selected.primaryCompanionId, id)
  const drawn = settings.buildProfileCompanionCards({ requestedPrimaryId: selected.primaryCompanionId, pilotHumanCards: cards })
  assert.equal(drawn.length, ids.length + 3)
  assert.equal(drawn[0].id, id)
  assert.equal(drawn[0].isPrimary, true)
  assert.equal(drawn.filter(card => card.isPrimary).length, 1)
  assert.equal(drawn[0].voiceId, expected.voice)
  assert.equal(drawn[0].portraitUrl, f10.companionPhoto(id))

  // Read the fresh choice on a new page while retaining the old conversation's disk lock.
  store.reset()
  store.useStorage(() => disk)
  store.setSession('existing')
  await store.readAccount(fetchFromRoutes)
  assert.equal(store.get().id, 'maya')
  const sid = `human-${id}`
  store.setSession(sid)
  assert.equal(store.get().id, id)
  assert.equal(store.get().voiceId, expected.voice)
  const wire = new URLSearchParams()
  store.handshake(wire, sid)
  assert.equal(wire.get('companion_id'), id)
  assert.equal(wire.get('companion_name'), expected.name)
  store.echo(sid, { id, name: 'Incorrect returned display label' })
  assert.equal(store.get().name, expected.name)
  assert.equal(store.get().from, 'director')
  tested.push(id)
}

// A failed capability check can hide or withhold a human, while retaining the exact lock for a restored session.
store.reset()
store.useStorage(() => disk)
store.setSession('human-dottie')
const withheld = new URLSearchParams()
store.handshake(withheld, 'human-dottie')
assert.equal(withheld.size, 0)
enabled = false
assert.equal((await list.PATCH(request(listPath, { method: 'PATCH', id: 'hana' }))).status, 400)
const disabled = await list.GET(request(listPath)).then(r => r.json())
assert.equal(disabled.pilot_human_available, undefined)
assert.equal(disabled.primary_companion_id, 'felix')
assert.equal((await choice.GET(request(choicePath)).then(r => r.json())).chosen, false)
await store.readAccount(fetchFromRoutes)
assert.equal(store.get().id, 'maya')
store.echo('human-dottie', { id: 'maya', name: 'Maya' })
assert.equal(f10.readCompanionLock(disk, 'human-dottie').id, 'dottie')
store.handshake(withheld, 'human-dottie')
assert.equal(withheld.size, 0)

enabled = true
const prod = 'https://deckster.xyz'
assert.equal((await list.PATCH(request(listPath, { host: prod, method: 'PATCH', id: 'hana' }))).status, 400)
assert.equal((await choice.GET(request(choicePath, { host: prod })).then(r => r.json())).chosen, false)
assert.equal(outside.companionHandshake({ id: 'dottie', name: 'Dottie' }, true), null)
assert.equal(outside.companionPhoto('dottie'), '/companions/maya/icon-96.webp')
assert.equal(outside.readCompanionChoice(200, { chosen: true, primary_companion_id: 'dottie' }, true).id, null)

userId = 'another-synthetic-owner'
assert.equal((await choice.GET(request(choicePath)).then(r => r.json())).chosen, false)
userId = null
const checkedBeforeDenial = guardCalls
assert.equal((await list.GET(request(listPath))).status, 404)
assert.equal((await list.PATCH(request(listPath, { method: 'PATCH', id: 'hana' }))).status, 404)
assert.equal((await choice.GET(request(choicePath))).status, 404)
assert.equal(guardCalls, checkedBeforeDenial)

userId = 'synthetic-settings-owner'
store.reset()
store.useStorage(() => disk)
store.setSession('human-dottie')
await store.readAccount(fetchFromRoutes)
assert.equal(store.get().id, 'dottie')
assert.equal(store.get().voiceId, 'alloy')
const blockedSave = await settings.savePrimaryCompanion('dottie', () => assert.fail('Unlisted human attempted PATCH'))
assert.equal(blockedSave.ok, false)
const wrongReply = await settings.savePrimaryCompanion('dottie', async () => ({ ok: true, json: async () => ({ primary_companion_id: 'maya' }) }), cards)
assert.equal(wrongReply.ok, false)
assert.equal(settings.buildProfileCompanionCards({}).some(card => ids.includes(card.id)), false)

console.log(JSON.stringify({ tested, checks: 'single Settings list, owner cookie, immutable F10 lock, canonical voice and Director wire, exact UAT, denied and restored capability', networkCalls: 0, providerCalls: 0 }))
