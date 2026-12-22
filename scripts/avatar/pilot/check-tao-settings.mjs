import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'

function load(relative, globals = {}) {
  const source = readFileSync(new URL('../../../' + relative, import.meta.url), 'utf8')
  const exports = {}
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  runInNewContext(outputText, { exports, Response, TextEncoder, URLSearchParams, process: { env: {} }, ...globals })
  return exports
}

const server = load('lib/server/avatar-pack-access.ts')
const profiles = load('lib/studio-profile-companions.ts')
const flags = {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
  NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
  NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true',
}
let stored = { by_pack: {} }
const deps = {
  env: flags,
  userId: async () => 'local-fixture',
  profileStore: {
    read: async () => stored,
    write: async (_, state) => { stored = state; return null },
  },
}
const get = { method: 'GET', url: 'https://deckster-xyz-uat.vercel.app/api/avatar/companions' }
const patch = { ...get, method: 'PATCH', json: async () => ({ primary_companion_id: 'tao' }) }
const enabled = { ...deps, pilotTaoAvailable: async () => true }
assert.equal((await server.handleCompanions(patch, deps)).status, 400)
assert.equal((await server.handleCompanions(patch, enabled)).status, 200)
assert.equal(stored.primary_companion_id, 'tao')
const on = await (await server.handleCompanions(get, enabled)).json()
const off = await (await server.handleCompanions(get, deps)).json()
assert.equal(on.pilot_tao_available, true)
assert.equal(on.primary_companion_id, 'tao')
assert.equal(off.primary_companion_id, 'felix')
assert.equal(off.pilot_tao_available, undefined)
assert.equal((await server.handleCompanions(get, { ...enabled, userId: async () => null })).status, 404)

const profileRead = await profiles.fetchProfileCompanions(async () => ({
  status: 200, json: async () => on,
}))
assert.equal(profileRead.pilotTaoAvailable, true)
const list = profiles.buildProfileCompanionCards({
  pilotTaoAvailable: profileRead.pilotTaoAvailable,
  requestedPrimaryId: profileRead.primaryCompanionId,
})
assert.equal(list.map(card => card.id).join(','), 'tao,felix,bob,maya')
assert.equal(list.filter(card => card.isPrimary).length, 1)
assert.equal(profiles.buildProfileCompanionCards({ requestedPrimaryId: 'tao' }).some(card => card.id === 'tao'), false)

const browser = host => load('lib/studio-companion.ts', {
  window: { location: { hostname: host } },
  process: { env: { STUDIO_AVATAR_PILOT_TAO_BUILD: 'true' } },
})
const f10 = browser('deckster-xyz-uat.vercel.app')
const choice = f10.readCompanionChoice(200, { chosen: true, primary_companion_id: 'tao' })
const account = f10.readAccountCompanion(200, on, choice)
assert.equal(f10.resolveCompanion({ account }).name, 'Tao')
assert.equal(f10.companionHandshake(account.choice).companion_id, 'tao')
assert.equal(f10.companionHandshake(account.choice).companion_name, 'Tao')
assert.equal(f10.companionPhoto('tao'), list[0].portraitUrl)
assert.equal(browser('localhost').companionLockOf('tao'), null)
assert.equal(load('lib/studio-companion.ts').companionLockOf('tao'), null)
console.log('Tao Settings proof passed: eligible GET/PATCH, off/anonymous refusal, one list, exact UAT host and existing F10 identity.')
