// Offline PK-2012-Q2. Actual F10 store, wire codec, call stage and menu.
// Server render captures player props and the loading portrait. No socket, browser or paid service.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const require = createRequire(import.meta.url)
const read = path => readFileSync(join(root, path), 'utf8')
const path = 'components/builder/voice-call/'
const sampleBehavior = () => null
const host = 'deckster-xyz-uat.vercel.app'
const config = ts.transpileModule(read('next.config.mjs'), {
  compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022 },
}).outputText
function buildValues(overrides = {}) {
  const exports = {}
  const env = {
    NEXT_PUBLIC_DECKSTER_BUILD_SHA:'synthetic', VERCEL_PROJECT_PRODUCTION_URL:host,
    STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED:'true', STUDIO_AVATAR_UAT_PILOT_ENABLED:'true',
    ...overrides,
  }
  Function('exports', 'require', 'process', config)(exports, () => ({}), {env})
  return exports.default.env
}
assert.equal(buildValues().STUDIO_AVATAR_MAYA_CALL_BUILD, 'true')
for (const change of [
  { STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED:undefined },
  { STUDIO_AVATAR_UAT_MAYA_CALL_ENABLED:'TRUE' },
  { STUDIO_AVATAR_UAT_PILOT_ENABLED:'false' },
  { NEXT_PUBLIC_STUDIO_AVATAR_CAST_ENABLED:'true' },
  { VERCEL_PROJECT_PRODUCTION_URL:'other.invalid' },
]) assert.equal(buildValues(change).STUDIO_AVATAR_MAYA_CALL_BUILD, 'false')
const enabled = {
  NEXT_PUBLIC_STUDIO_CHAT_V2:'true', NEXT_PUBLIC_STUDIO_V4_SHELL:'true',
  ...buildValues(),
  NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED:'true',
}
const compiled = new Map()
function fixture(env = enabled, hostname = host) {
  const modules = new Map()
  const players = []
  let readAsset
  const offline = (...args) => {
    assert(readAsset, 'Unexpected fetch')
    return readAsset(...args)
  }
  const window = { location: { host: hostname, hostname, protocol:'https:' } }
  function load(file) {
    if (modules.has(file)) return modules.get(file)
    const exports = {}
    modules.set(file, exports)
    if (!compiled.has(file)) compiled.set(file, ts.transpileModule(read(file), {
      fileName:file, compilerOptions: {
        module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022,
        jsx:ts.JsxEmit.ReactJSX, esModuleInterop:true,
      },
    }).outputText)
    const localRequire = spec => {
      if (spec === './companion-player') return {
        CompanionPlayer(props) {
          players.push(props)
          return React.createElement(load(path + 'companion-player.tsx').CompanionPlayer, props)
        },
      }
      if (spec.endsWith('.css')) return {}
      if (spec.startsWith('@/') || spec.startsWith('.')) {
        const bare = spec.startsWith('@/') ? spec.slice(2) : join(dirname(file), spec)
        const suffix = ['.ts','.tsx','/index.ts'].find(ext => existsSync(join(root, bare + ext)))
        assert(suffix, bare)
        return load(bare + suffix)
      }
      assert(['react','react-dom','react/jsx-runtime','lucide-react','node:fs/promises','node:crypto','node:path'].includes(spec), spec)
      return require(spec)
    }
    Function('exports','require','process','window','fetch',compiled.get(file))(
      exports, localRequire, {env, cwd:()=>root}, window, offline,
    )
    return exports
  }
  const f10 = load('lib/studio-companion.ts')
  const pilot = load('lib/avatar-pilot.ts')
  const { VoiceCallStage } = load(path + 'voice-call-stage.tsx')
  const { CompanionCallMenu } = load(path + 'companion-call-menu.tsx')
  const store = f10.studioCompanionStore
  const data = new Map()
  store.useStorage(() => ({ getItem:key => data.get(key) ?? null, setItem:(key,v) => data.set(key,v) }))
  const account = id => store.setAccount(f10.readAccountCompanion(
    200, { companions:[], primary_companion_id:id },
    f10.readCompanionChoice(200, { chosen:true, primary_companion_id:id }),
  ))
  const wire = key => {
    const params = new URLSearchParams()
    store.handshake(params, key)
    return [...params]
  }
  function stage(mode, pack = store.get().id, choices = [pack]) {
    const snapshot = { active:true, starting:false, scene:'idle', chip:'Ready', mode, transcript:[],
      controls:{ end:true, stop:false, mute:true, talk:true } }
    players.length = 0
    const html = renderToStaticMarkup(React.createElement(VoiceCallStage, {
      snapshot, pack, choices, names:{ [pack]:store.get().name }, getLevel:()=>0,
      getMayaCallBehavior:sampleBehavior,
      cc:{ room:'studio', voiceId:'ava', MenuComponent:CompanionCallMenu },
    }))
    assert(players.length <= 1)
    return { html, player:players[0] }
  }
  async function checkCatalog(player) {
    const { entry, revision } = player.packContext
    const base = pilot.pilotAssetRoot(player.pack) + '/'
    const calls = []
    const { readPilotAsset } = load('lib/server/avatar-pilot-assets.ts')
    const { loadPilotPack } = load('lib/avatar-pilot-pack.ts')
    const { signal } = new AbortController()
    readAsset = (url, init) => {
      assert(url.startsWith(base) && url.endsWith('.json'))
      assert.deepEqual(init, { credentials:'same-origin', redirect:'error', signal })
      calls.push(url.slice(base.length))
      return readPilotAsset(revision, [entry.id, ...url.slice(base.length).split('/')])
    }
    try {
      const catalog = await loadPilotPack(player.pack, player.framing, entry, signal)
      assert.equal(calls[0], player.framing === 'disc' ? entry.face : entry.motion)
      assert.equal(calls.filter(path => path.endsWith('/manifest.json')).length, 1)
      assert.equal(Boolean(catalog.layered), entry.id === 'maya')
      assert.equal(Boolean(catalog.mask), entry.id !== 'maya')
      assert.equal(Object.keys(catalog.manifest.clips).length, entry.id === 'tao' ? 62 : 61)
    } finally { readAsset = undefined }
  }
  return { f10, pilot, store, wire, account, stage, CompanionCallMenu, checkCatalog }
}

const { pilot, store, wire, account, stage, CompanionCallMenu, checkCatalog } = fixture()
store.setSession('new')
assert.deepEqual(wire('new'), [])
assert.deepEqual(wire('unsettled'), [])
const labels = { bob:'Bob', maya:'Maya', tao:'Tao' }
const expected = id => [['companion_id', id], ['companion_name', labels[id]]]
let stages = 0
for (const id of Object.keys(labels)) {
  const key = 'chat-' + id
  store.setSession('new')
  account(id)
  store.setSession(key)
  assert.deepEqual(wire(key), expected(id))
  store.echo('other-chat', { id:'maya', name:'Maya' })
  account(id === 'bob' ? 'tao' : 'bob')
  assert.equal(store.get().id, id)
  assert.deepEqual(wire(key), expected(id))
  store.echo(key, { id, name:'Untrusted alias' })
  assert.equal(store.get().from, 'director')
  assert.equal(store.get().name, labels[id])
  for (const mode of ['video','audio']) {
    const { html, player } = stage(mode)
    if (id !== 'maya' || mode !== 'video') {
      assert.equal(player?.packContext, undefined)
      assert.equal(player?.mayaCallUpgrade, undefined)
      continue
    }
    assert.equal(player.pack, 'maya')
    assert.equal(player.pilotCallPortrait, true)
    assert.equal(player.mayaCallUpgrade, true)
    assert.equal(player.getMayaCallBehavior, sampleBehavior)
    assert.equal(player.framing, 'chest')
    assert.equal(player.pilotSpeechMode, undefined)
    const context = player.packContext
    assert.equal(pilot.checkedPilotEntry(id, context)?.id, id)
    assert.equal(context.revision, pilot.PILOT_REVISION)
    assert.equal(context.service, false)
    const portrait = pilot.pilotAssetRoot(id) + '/portrait-256.webp'
    assert.match(html, /data-studio-voice-companion="loading"/)
    assert(html.includes('class="studio-voice-portrait" src="' + portrait + '"'))
    assert(!html.includes('/companions/' + id + '/'))
    assert.doesNotMatch(html, /data-studio-voice-character|data-studio-voice-profile-select|Change companion/)
    await checkCatalog(player)
    stages++
  }
}
store.setSession('chat-bob')
store.echo('chat-bob', { id:'tao', name:'Unexpected name' })
assert.deepEqual(wire('chat-bob'), expected('tao'))
const lockedTao = stage('video')
assert.equal(lockedTao.player, undefined)
assert(lockedTao.html.includes(fixture().f10.companionPhoto('tao')))
store.echo('chat-bob', { id:'invalid', name:'Bob' })
assert.deepEqual(wire('chat-bob'), expected('tao'))
store.setSession('new')
account('maya')
store.setSession('new-chat')
assert.deepEqual(wire('new-chat'), expected('maya'))
store.setSession('chat-bob')
assert.deepEqual(wire('chat-bob'), expected('tao'))

const phaseOne = fixture({...enabled, STUDIO_AVATAR_MAYA_CALL_BUILD:'false'})
for (const mode of ['video','audio']) {
  const still = phaseOne.stage(mode, 'tao')
  assert.equal(still.player, undefined)
  assert(still.html.includes(phaseOne.f10.companionPhoto('tao')))
  assert(!still.html.includes('/companions/tao/'))
  assert.doesNotMatch(still.html, /data-studio-voice-framing/)
}
const menu = renderToStaticMarkup(React.createElement(CompanionCallMenu, {
  open:true, pack:'tao', choices:['tao'], backgroundOnly:true, room:'city', voiceId:'ava',
}))
assert.match(menu, /aria-label="Call background"/)
assert.doesNotMatch(menu, /data-studio-voice-cc-(voice|preview|companion)=/)
assert.deepEqual([...menu.matchAll(/data-studio-voice-cc-room="([^"]+)"/g)].map(m => m[1]),
  ['studio','library','city','plain'])
const plain = fixture({...enabled, NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED:'false'})
const noMenu = plain.stage('video', 'maya')
assert.equal(noMenu.player.packContext.entry.id, 'maya')
assert.doesNotMatch(noMenu.html, /data-studio-voice-cc-pill|data-studio-voice-character|data-studio-voice-profile-select/)
for (const flag of ['STUDIO_AVATAR_MAYA_CALL_BUILD','NEXT_PUBLIC_STUDIO_V4_SHELL','NEXT_PUBLIC_STUDIO_CHAT_V2']) {
  assert.equal(fixture({...enabled,[flag]:'false'}).stage('video','maya').player.packContext, undefined)
}
assert.equal(fixture(enabled, 'other.invalid').stage('video','maya').player.packContext, undefined)
assert.equal(stage('video','maya',['bob','maya']).player.packContext, undefined)
assert.equal(stage('video','unknown').player.packContext, undefined)
assert.equal(stage('video','felix').player.packContext, undefined)
assert.equal(stage('video','bob',['maya']).player.packContext, undefined)
assert.equal(fixture({...enabled, STUDIO_AVATAR_PILOT_TAO_BUILD:'false'}).stage('video','maya').player.packContext.entry.id, 'maya')
assert.match(read(path + 'voice-call-stage.tsx'), /callPack \? \{ backgroundOnly: true \}/)
const socket = read('hooks/use-deckster-websocket-v2.ts')
assert.match(socket, /studioCompanionStore\.handshake\(handshakeUrl\.searchParams, socketSessionId\)/)
assert.match(socket, /parsedMessage\.type === 'sync_response' && parsedMessage\.session_id === socketSessionId\) studioCompanionStore\.echo\(socketSessionId, .*?\.companion\)/)
const hook = read('hooks/use-studio-voice-call.ts')
assert.match(hook, /chatV2Companion = useStudioCompanionSession\(sessionKey\)/)
assert.match(hook, /choices: \[chatV2Companion\.id\]/)
assert.match(hook, /snapshot, pack: companion,/)
console.log(JSON.stringify({ scope:'offline F10 store and stage props; no Director connection or browser', stages, catalogs:stages, wire:'three canonical pairs', upgraded:'Maya video only', menu:'background-only' }))
