// Offline end-to-end proof + mutation suite for OWNER-G COMP-1/COMP-2 voice profile & 10 ms timing signal wiring fix.
// Plain node, zero network, zero disk mutations.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'

import {
  STUDIO_COMP12_VOICE_TIMING_WIRING_BASE_COMMIT,
  STUDIO_COMP12_VOICE_TIMING_WIRING_FLAGS,
  STUDIO_COMP12_VOICE_TIMING_WIRING_REGISTRY_LINES,
  STUDIO_COMP12_VOICE_TIMING_WIRING_SCOPE_FILES,
  stripStudioComp12VoiceTimingWiring,
} from './studio-comp12-voice-timing-wiring-strip.mjs'
import {
  LATER_CHANGE_FILES,
  LATER_STRIPS,
  stripLaterChanges,
} from './studio-later-changes.mjs'
import { stripMyCompanionsSession, stripMyCompanionsSessionForBase } from './studio-my-companions-session-strip.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
const plain = v => JSON.parse(JSON.stringify(v))

const PROFILE_COMP_REL = 'lib/studio-profile-companions.ts'
const VOICE_PROFILE_REL = 'lib/studio-voice-presenter-profile.ts'
const VOICE_TIMING_REL = 'lib/studio-voice-timing.ts'
const STAGE_REL = 'components/builder/voice-call/voice-call-stage.tsx'
const CSS_REL = 'components/builder/voice-call/voice-call.css'
const PACK_ACCESS_REL = 'lib/server/avatar-pack-access.ts'
const U_OWNED = 'u-abcdefghijklmnopqrstuvwxyz'

function compileTs(source, fileName) {
  const out = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
      esModuleInterop: true,
      isolatedModules: true,
    },
  })
  const errors = (out.diagnostics ?? []).filter(d => d.category === ts.DiagnosticCategory.Error)
  assert.equal(errors.length, 0, `${fileName} transpile errors: ${errors.map(e => e.messageText).join('; ')}`)
  return out.outputText
}

function loadBare(source, fileName, { env = {}, globals = {}, stubs = {} } = {}) {
  const mod = { exports: {} }
  const req = spec => {
    if (spec in stubs) return stubs[spec]
    throw new Error(`Unexpected import ${spec} in ${fileName}`)
  }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: req,
    process: { env: { ...env } },
    Math,
    Number,
    String,
    Object,
    Array,
    Set,
    Map,
    Date,
    RegExp,
    Error,
    JSON,
    Promise,
    Float32Array,
    Float64Array,
    TextEncoder,
    Response,
    URL,
    encodeURIComponent,
    decodeURIComponent,
    ...globals,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(compileTs(source, fileName), sandbox, { filename: fileName })
  return { exports: mod.exports, sandbox }
}

function makeStageSnapshot(mode) {
  return {
    active: true,
    starting: false,
    mode,
    scene: 'speaking',
    chip: 'Speaking',
    dance: false,
    muted: false,
    holding: false,
    latched: false,
    reducedMotion: false,
    progress: null,
    caption: null,
    notice: null,
    transcript: [],
    controls: { stop: true, mute: true, end: true, talk: true },
  }
}

async function runBug1RoundTripSuite(profileCompSrc = read(PROFILE_COMP_REL)) {
  const server = loadBare(read(PACK_ACCESS_REL), PACK_ACCESS_REL).exports
  const storageMap = new Map([[`deckster:studio:voice-profile:v1:${U_OWNED}`, 'alloy']])
  const fakeLocalStorage = {
    getItem: k => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => { storageMap.set(k, String(v)) },
    removeItem: k => { storageMap.delete(k) },
  }
  const client = loadBare(profileCompSrc, PROFILE_COMP_REL, {
    env: { NEXT_PUBLIC_STUDIO_PROFILE_COMPANIONS_ENABLED: 'true' },
    globals: { localStorage: fakeLocalStorage },
  }).exports

  // In-memory cookie-backed profile store wired directly into real F-N1 handleCompanions!
  let persistedStore = { by_pack: {} }
  const serverEnv = {
    NEXT_PUBLIC_STUDIO_V4_SHELL: 'true',
    NEXT_PUBLIC_STUDIO_MY_COMPANIONS: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_PRESENTER_PROFILE_ENABLED: 'true',
    NEXT_PUBLIC_STUDIO_AVATAR_PRIMARY_COMPANION_ENABLED: 'true',
    AVATAR_COMPANIONS_REGISTRY: JSON.stringify([
      { id: U_OWNED, displayName: 'PK Avatar', owner: { userId: 'owner-pk' } },
    ]),
  }
  const deps = {
    env: serverEnv,
    userId: async () => 'owner-pk',
    profileStore: {
      read: async () => persistedStore,
      write: async (_uid, next) => {
        persistedStore = plain(next)
        return 'deckster_avatar_profile=signed; HttpOnly; Path=/; SameSite=Lax'
      },
    },
  }

  const statuses = []
  const realFetch = async (url, init = {}) => {
    assert.equal(url, '/api/avatar/companions')
    const req = {
      method: init.method ?? 'GET',
      text: async () => (typeof init.body === 'string' ? init.body : ''),
    }
    const res = await server.handleCompanions(req, deps)
    statuses.push({ method: req.method, status: res.status })
    const rawText = await res.text()
    return {
      ok: res.status >= 200 && res.status < 300,
      status: res.status,
      json: async () => JSON.parse(rawText),
    }
  }

  // 1a. Before saving: GET returns server neutral { label: 'neutral', voice_id: 'alloy' } -> parses cleanly (NOT "Voice not set"!)
  const before = plain(await client.fetchProfileCompanions(realFetch))
  assert.equal(before.ok, true)
  assert.equal(before.ownedCompanions.length, 1)
  assert.deepEqual(before.ownedCompanions[0].presenterProfile, {
    presenterType: 'neutral',
    voiceId: 'alloy',
    pace: 'normal',
  })
  const beforeCards = plain(client.buildProfileCompanionCards({
    ownedCompanions: before.ownedCompanions,
    requestedPrimaryId: before.primaryCompanionId,
  }))
  const beforePrivate = beforeCards.find(c => c.id === U_OWNED)
  assert.equal(beforePrivate.voiceId, 'alloy')
  assert.notEqual(beforePrivate.voiceLabel, 'Voice not set')

  // 1b. Save via saveCompanionPresenterProfile -> real handleCompanions PATCH returns HTTP 200 (NOT 400!), persists to cookie store, and clears stale localStorage override
  const saved = plain(await client.saveCompanionPresenterProfile(
    U_OWNED,
    { presenterType: 'man', voiceId: 'andrew', pace: 'normal' },
    realFetch,
  ))
  assert.equal(saved.ok, true, 'real handleCompanions PATCH must succeed with HTTP 200')
  assert.equal(statuses.at(-1).method, 'PATCH')
  assert.equal(statuses.at(-1).status, 200)
  assert.deepEqual(persistedStore.by_pack[U_OWNED], { label: 'man', voice_id: 'andrew' })
  assert.equal(storageMap.has(`deckster:studio:voice-profile:v1:${U_OWNED}`), false, 'stale localStorage voice override cleared on profile save')

  // 1c. Subsequent GET -> fetchProfileCompanions -> sanitizePresenterProfile reads back { presenterType: 'man', voiceId: 'andrew' }
  const after = plain(await client.fetchProfileCompanions(realFetch))
  assert.equal(after.ok, true)
  assert.deepEqual(after.ownedCompanions[0].presenterProfile, {
    presenterType: 'man',
    voiceId: 'andrew',
    pace: 'normal',
  })
  const afterCards = plain(client.buildProfileCompanionCards({
    ownedCompanions: after.ownedCompanions,
    requestedPrimaryId: after.primaryCompanionId,
  }))
  const afterPrivate = afterCards.find(c => c.id === U_OWNED)
  assert.equal(afterPrivate.voiceId, 'andrew')
  assert.equal(afterPrivate.voiceLabel, 'Andrew — Clear, lower register')

  // 1d. Server label='boy' | 'girl' also parses cleanly on read, while saveCompanionPresenterProfile still rejects disabled 'boy' | 'girl'
  assert.deepEqual(plain(client.sanitizePresenterProfile({ label: 'boy', voice_id: 'andrew' })), {
    presenterType: 'man',
    voiceId: 'andrew',
    pace: 'normal',
  })
  assert.deepEqual(plain(client.sanitizePresenterProfile({ label: 'girl', voice_id: 'ava' })), {
    presenterType: 'woman',
    voiceId: 'ava',
    pace: 'normal',
  })
  const boyWrite = plain(await client.saveCompanionPresenterProfile(U_OWNED, { presenterType: 'boy', voiceId: 'andrew', pace: 'normal' }, realFetch))
  assert.equal(boyWrite.ok, false)
}

function runBug1bVoiceResolveSuite(voiceProfileSrc = read(VOICE_PROFILE_REL)) {
  const offMod = loadBare(voiceProfileSrc, VOICE_PROFILE_REL, { env: {} }).exports
  assert.equal(offMod.resolveCompanionVoiceId({ companionId: 'felix' }), undefined)
  assert.equal(offMod.resolveCompanionVoiceId({ companionId: 'bob' }), undefined)
  assert.equal(offMod.resolveCompanionVoiceId({ companionId: 'maya' }), undefined)

  const onMod = loadBare(voiceProfileSrc, VOICE_PROFILE_REL, {
    env: { NEXT_PUBLIC_STUDIO_VOICE_PRESENTER_PROFILE_ENABLED: 'true' },
  }).exports
  assert.equal(onMod.resolveCompanionVoiceId({ companionId: 'felix' }), 'andrew')
  assert.equal(onMod.resolveCompanionVoiceId({ companionId: 'bob' }), 'alloy')
  assert.equal(onMod.resolveCompanionVoiceId({ companionId: 'maya' }), 'ava')
  // Private companion with server presenter_profile.voice_id='andrew' resolves to 'andrew' (NOT 'alloy' or 'ava')
  assert.equal(
    onMod.resolveCompanionVoiceId({
      companionId: U_OWNED,
      companionPresenterProfile: { label: 'man', voice_id: 'andrew' },
      userPickedVoiceId: null,
    }),
    'andrew',
  )
  // Explicit user pick still wins over stock catalog default
  assert.equal(onMod.resolveCompanionVoiceId({ companionId: 'felix', userPickedVoiceId: 'ava' }), 'ava')
  // Non-stock unknown companion without profile still falls back to 'ava' (zero name/face guessing)
  assert.equal(onMod.resolveCompanionVoiceId({ companionId: 'mr-john' }), 'ava')
  assert.equal(onMod.resolveCompanionVoiceId({ companionId: U_OWNED }), 'ava')
}

function runBug2StageForwardingSuite(stageSrc = read(STAGE_REL), timingSrc = read(VOICE_TIMING_REL)) {
  const icons = new Proxy({}, { get: (_t, key) => () => React.createElement('span', { 'data-icon': String(key) }) })
  const loadStage = (env, capturedProps) => {
    const profileMod = loadBare(read(VOICE_PROFILE_REL), VOICE_PROFILE_REL, { env }).exports
    const timingMod = loadBare(timingSrc, VOICE_TIMING_REL, { env }).exports
    const uiMod = loadBare(read('lib/studio-voice-call-ui.ts'), 'lib/studio-voice-call-ui.ts', { env }).exports
    const myMod = loadBare(read('lib/studio-my-companions.ts'), 'lib/studio-my-companions.ts', { env }).exports
    const { exports: stageMod } = loadBare(stageSrc, STAGE_REL, {
      env,
      stubs: {
        react: React,
        'react/jsx-runtime': jsxRuntime,
        'react-dom': { createPortal: child => child },
        'lucide-react': icons,
        './voice-call.css': {},
        './companion-player': {
          CompanionPlayer: props => {
            capturedProps.push(props)
            return React.createElement('div', { 'data-player-framing': props.framing })
          },
        },
        '@/lib/studio-voice-call-ui': uiMod,
        '@/lib/studio-voice-presenter-profile': profileMod,
        '@/lib/studio-voice-timing': timingMod,
        '@/lib/studio-my-companions': myMod,
      },
    })
    return stageMod.VoiceCallStage
  }

  const getTimingSignal = () => ({
    utteranceId: 'utt-1',
    durationMs: 200,
    sampleIntervalMs: 10,
    frames: [{ tMs: 0, amplitude: 0.5 }],
    active: true,
    getAudioTimeMs: () => 50,
    getAmplitudeAt: () => 0.5,
  })
  const baseProps = mode => ({
    snapshot: makeStageSnapshot(mode),
    pack: 'felix',
    choices: ['felix', 'bob'],
    onChooseCompanion: () => {},
    getLevel: () => 0.2,
    onTalkPress: () => {},
    onTalkRelease: () => {},
    onStop: () => {},
    onMute: () => {},
    onEnd: () => {},
    onRetry: () => {},
    onDismissNotice: () => {},
    getTimingSignal,
  })

  // Flag OFF: getTimingSignal is NOT forwarded to either CompanionPlayer (0 extra props, 0 leaked marker text)
  for (const mode of ['video', 'audio']) {
    const seen = []
    const Stage = loadStage({}, seen)
    const html = renderToStaticMarkup(React.createElement(Stage, baseProps(mode)))
    assert.equal(seen.length, 1, `OFF ${mode}: rendered 1 CompanionPlayer`)
    assert.equal('getTimingSignal' in seen[0], false, `OFF ${mode}: must NOT pass getTimingSignal prop`)
    assert.equal(html.includes('COMP12-VOICE-TIMING-WIRING'), false, `OFF ${mode}: no marker text leaked in markup`)
  }

  // Flag ON: getTimingSignal IS forwarded to BOTH video & audio disc CompanionPlayer instances!
  for (const mode of ['video', 'audio']) {
    const seen = []
    const Stage = loadStage({ NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' }, seen)
    const html = renderToStaticMarkup(React.createElement(Stage, baseProps(mode)))
    assert.equal(seen.length, 1, `ON ${mode}: rendered 1 CompanionPlayer`)
    assert.equal(seen[0].getTimingSignal, getTimingSignal, `ON ${mode}: CompanionPlayer receives exact getTimingSignal callback`)
    assert.equal(html.includes('COMP12-VOICE-TIMING-WIRING'), false, `ON ${mode}: no marker text leaked in markup`)
  }
}

function runBug2GlobalBusSuite(timingSrc = read(VOICE_TIMING_REL)) {
  const sampleSignal = {
    utteranceId: 'utt-live-1',
    durationMs: 120,
    sampleIntervalMs: 10,
    frames: [
      { tMs: 0, amplitude: 0 },
      { tMs: 10, amplitude: 0.8 },
    ],
    active: true,
    getAudioTimeMs: () => 10,
    getAmplitudeAt: () => 0.8,
  }

  // Flag OFF: globalThis.__decksterGetUtteranceTimingSignal stays undefined (0 global writes!)
  const offCtx = loadBare(timingSrc, VOICE_TIMING_REL, { env: {} })
  offCtx.exports.publishUtteranceTimingSignal(sampleSignal)
  assert.equal(offCtx.sandbox.__decksterGetUtteranceTimingSignal, undefined, 'OFF must not write globalThis.__decksterGetUtteranceTimingSignal')

  // Flag ON: publishUtteranceTimingSignal wires globalThis.__decksterGetUtteranceTimingSignal (matching companion-player.tsx:216)
  const onCtx = loadBare(timingSrc, VOICE_TIMING_REL, {
    env: { NEXT_PUBLIC_STUDIO_VOICE_TIMING_SIGNAL_ENABLED: 'true' },
  })
  onCtx.exports.publishUtteranceTimingSignal(sampleSignal)
  assert.equal(typeof onCtx.sandbox.__decksterGetUtteranceTimingSignal, 'function', 'ON wires global fallback getter')
  assert.equal(onCtx.sandbox.__decksterGetUtteranceTimingSignal(), sampleSignal, 'global fallback returns live 10 ms signal')
  onCtx.exports.publishUtteranceTimingSignal(null)
  assert.equal(onCtx.sandbox.__decksterGetUtteranceTimingSignal(), null, 'global fallback returns null after clear')
}

function runFullBleedStageSuite(stageSrc = read(STAGE_REL)) {
  const icons = new Proxy({}, { get: (_t, key) => () => React.createElement('span', { 'data-icon': String(key) }) })
  const loadStageMod = (env, capturedProps) => {
    const profileMod = loadBare(read(VOICE_PROFILE_REL), VOICE_PROFILE_REL, { env }).exports
    const timingMod = loadBare(read(VOICE_TIMING_REL), VOICE_TIMING_REL, { env }).exports
    const uiMod = loadBare(read('lib/studio-voice-call-ui.ts'), 'lib/studio-voice-call-ui.ts', { env }).exports
    const myMod = loadBare(read('lib/studio-my-companions.ts'), 'lib/studio-my-companions.ts', { env }).exports
    return loadBare(stageSrc, STAGE_REL, {
      env,
      stubs: {
        react: React,
        'react/jsx-runtime': jsxRuntime,
        'react-dom': { createPortal: child => child },
        'lucide-react': icons,
        './voice-call.css': {},
        './companion-player': {
          CompanionPlayer: props => {
            capturedProps.push(props)
            return React.createElement('div', { 'data-player-framing': props.framing })
          },
        },
        '@/lib/studio-voice-call-ui': uiMod,
        '@/lib/studio-voice-presenter-profile': profileMod,
        '@/lib/studio-voice-timing': timingMod,
        '@/lib/studio-my-companions': myMod,
      },
    }).exports
  }

  const baseProps = mode => ({
    snapshot: makeStageSnapshot(mode),
    pack: 'felix',
    choices: ['felix', 'bob'],
    onChooseCompanion: () => {},
    getLevel: () => 0.2,
    onTalkPress: () => {},
    onTalkRelease: () => {},
    onStop: () => {},
    onMute: () => {},
    onEnd: () => {},
    onRetry: () => {},
    onDismissNotice: () => {},
  })

  // Flag OFF: zero full-bleed attribute and zero panelWidth/panelHeight/centerOffsetRatio props
  for (const mode of ['video', 'audio']) {
    const seen = []
    const mod = loadStageMod({}, seen)
    const html = renderToStaticMarkup(React.createElement(mod.VoiceCallStage, baseProps(mode)))
    assert.equal(html.includes('data-studio-voice-fullbleed'), false, `OFF ${mode}: must not emit data-studio-voice-fullbleed`)
    assert.equal(seen.length, 1)
    assert.equal('panelWidth' in seen[0], false, `OFF ${mode}: must not forward panelWidth`)
    assert.equal('panelHeight' in seen[0], false, `OFF ${mode}: must not forward panelHeight`)
    assert.equal('centerOffsetRatio' in seen[0], false, `OFF ${mode}: must not forward centerOffsetRatio`)
  }

  // Flag ON + video: emits data-studio-voice-fullbleed="true" and forwards panelWidth, panelHeight, centerOffsetRatio
  {
    const seen = []
    const mod = loadStageMod({ NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true' }, seen)
    const html = renderToStaticMarkup(React.createElement(mod.VoiceCallStage, baseProps('video')))
    assert.equal(html.includes('data-studio-voice-fullbleed="true"'), true, 'ON video: emits data-studio-voice-fullbleed="true"')
    assert.equal(seen.length, 1)
    assert.equal(typeof seen[0].panelWidth, 'number', 'ON video: forwards numeric panelWidth')
    assert.equal(typeof seen[0].panelHeight, 'number', 'ON video: forwards numeric panelHeight')
    assert.equal(typeof seen[0].centerOffsetRatio, 'number', 'ON video: forwards numeric centerOffsetRatio')
    assert.equal(seen[0].centerOffsetRatio, 0, 'ON video: bottom-docked transcript keeps horizontal centerOffsetRatio === 0')
    // AV-G9: no pose/method/rig reveals in rendered markup
    assert.equal(/\b(clay|viseme|layered-face|puppet|rig)\b/i.test(html), false, 'AV-G9: no pose/method reveals in stage markup')
    // Pure centerOffsetRatio helper checks
    assert.equal(mod.fullBleedCenterOffsetRatio({ phone: true, transcriptOpen: true, transcriptSide: 'right' }), 0)
    assert.equal(mod.fullBleedCenterOffsetRatio({ phone: false, transcriptOpen: false, transcriptSide: 'right' }), 0)
    assert.equal(mod.fullBleedCenterOffsetRatio({ phone: false, transcriptOpen: true, transcriptSide: 'bottom' }), 0)
    assert.equal(mod.fullBleedCenterOffsetRatio({ phone: false, transcriptOpen: true, transcriptSide: 'right' }), -0.08)
    assert.equal(mod.fullBleedCenterOffsetRatio({ phone: false, transcriptOpen: true, transcriptSide: 'left' }), 0.08)
  }

  // Flag ON + audio disc: stays untouched (no fullbleed attribute, no fullbleed props)
  {
    const seen = []
    const mod = loadStageMod({ NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED: 'true' }, seen)
    const html = renderToStaticMarkup(React.createElement(mod.VoiceCallStage, baseProps('audio')))
    assert.equal(html.includes('data-studio-voice-fullbleed'), false, 'ON audio: disc mode must not emit data-studio-voice-fullbleed')
    assert.equal(seen.length, 1)
    assert.equal('panelWidth' in seen[0], false, 'ON audio: disc mode must not receive panelWidth')
    assert.equal('panelHeight' in seen[0], false, 'ON audio: disc mode must not receive panelHeight')
    assert.equal('centerOffsetRatio' in seen[0], false, 'ON audio: disc mode must not receive centerOffsetRatio')
  }
}

function runFullBleedCssSuite(cssSrc = read(CSS_REL)) {
  const fullBleedLines = cssSrc.split('\n').filter(line => line.includes('[data-studio-voice-fullbleed="true"]'))
  assert.ok(fullBleedLines.length >= 12, 'voice-call.css defines scoped full-bleed rules')
  assert.equal(/object-fit:\s*(fill|cover)/.test(cssSrc), false, 'voice-call.css must never use object-fit cover/fill')
  for (const line of fullBleedLines) {
    const sel = line.slice(0, line.indexOf('{'))
    for (const part of sel.split(',')) {
      assert.ok(part.includes('[data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"]'), `every selector part keyed to stage+fullbleed: ${part}`)
    }
  }
  const block = fullBleedLines.join('\n')
  assert.ok(block.includes('.studio-voice-figure { align-items: stretch; justify-content: stretch; padding: 0; }'), 'removes 92px bottom padding for full-bleed figure')
  assert.ok(block.includes('.studio-voice-actor { width: 100%; height: 100%; filter: none; border-radius: 0; box-shadow: none; }'), 'removes drop-shadow and inner box on actor')
  assert.ok(block.includes('.studio-voice-companion { width: 100% !important; height: 100% !important; max-width: none !important; border-radius: 0; box-shadow: none; }'), 'companion fills canvas edge-to-edge')
  assert.ok(/\.studio-voice-canvas::before \{[^}]*pointer-events: none;[^}]*linear-gradient\(/.test(block), 'top translucent gradient scrim with pointer-events: none')
  assert.ok(/\.studio-voice-canvas::after \{[^}]*pointer-events: none;[^}]*linear-gradient\(/.test(block), 'bottom translucent gradient scrim with pointer-events: none')
  assert.ok(block.includes('.dark [data-studio-voice-call="stage"][data-studio-voice-fullbleed="true"] .studio-voice-end'), 'dark mode high-contrast end/mute icon override (>=4.5:1)')
}

const baseLaterChangesSrc = git('show', `${STUDIO_COMP12_VOICE_TIMING_WIRING_BASE_COMMIT}:scripts/studio-later-changes.mjs`)
const baseStripsStart = baseLaterChangesSrc.indexOf('export const LATER_STRIPS = [')
const baseStripsEnd = baseLaterChangesSrc.indexOf('// one line per later change, above this comment', baseStripsStart)
const BASE_STRIP_COUNT = (baseLaterChangesSrc.slice(baseStripsStart, baseStripsEnd).match(/await import\(/g) ?? []).length

function stripPeersAfter(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioComp12VoiceTimingWiring)
  if (idx === -1) return text
  return LATER_STRIPS.slice(idx + 1).reduceRight((out, strip) => {
    if (strip === stripMyCompanionsSession) return stripMyCompanionsSessionForBase(rel, out, baseLaterChangesSrc)
    return strip(rel, out) ?? out
  }, text)
}

function stripPeersBetweenBaseAndSelf(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioComp12VoiceTimingWiring)
  if (idx <= BASE_STRIP_COUNT) return text
  return LATER_STRIPS.slice(BASE_STRIP_COUNT, idx).reduceRight((out, s) => s(rel, out) ?? out, text)
}

function stripAllPeersSinceBase(rel, text) {
  const idx = LATER_STRIPS.indexOf(stripStudioComp12VoiceTimingWiring)
  const peers = LATER_STRIPS.slice(BASE_STRIP_COUNT).filter((_s, offset) => BASE_STRIP_COUNT + offset !== idx)
  return peers.reduceRight((out, s) => s(rel, out) ?? out, text)
}

let passed = 0
async function check(label, fn) {
  await fn()
  passed++
  console.log(`PASS [${passed}]: ${label}`)
}

await check('1. Bug 1 round-trip against real handleCompanions: PATCH HTTP 200, cookie persist, GET reads { label, voice_id } cleanly, clears stale localStorage', () => runBug1RoundTripSuite())
await check('2. Bug 1b voice resolution: stock catalog defaults (felix->andrew, bob->alloy, maya->ava), private presenter_profile, OFF=undefined, zero name guessing', () => runBug1bVoiceResolveSuite())
await check('3. Bug 2 VoiceCallStage: forwards getTimingSignal to BOTH video & audio disc CompanionPlayer when ON, omits when OFF', () => runBug2StageForwardingSuite())
await check('4. Bug 2 global bus fallback: publishUtteranceTimingSignal wires globalThis.__decksterGetUtteranceTimingSignal when ON, 0 global writes when OFF', () => runBug2GlobalBusSuite())
await check('5. Full-bleed companion call stage: gated on NEXT_PUBLIC_STUDIO_AVATAR_CLAY_SETTING_ENABLED, forwards panelWidth/panelHeight/centerOffsetRatio in video mode only, audio disc untouched, AV-G9 clean', () => runFullBleedStageSuite())
await check('6. Full-bleed companion call CSS: strictly scoped to [data-studio-voice-fullbleed="true"], removes frame/shadow/padding, adds top/bottom pointer-events:none scrims & light/dark >=4.5:1 contrast', () => runFullBleedCssSuite())

await check('7. Stack-safe strip identity, registry registration, and strict ownership fence (0 F-owned files touched)', () => {
  const base = STUDIO_COMP12_VOICE_TIMING_WIRING_BASE_COMMIT
  assert.equal(base, '86cad747bf7b4c0736067e703d7b2043d60bdd2f')
  assert.equal(STUDIO_COMP12_VOICE_TIMING_WIRING_FLAGS.length, 4)
  assert.equal(STUDIO_COMP12_VOICE_TIMING_WIRING_REGISTRY_LINES.length, 2)
  assert.ok(LATER_STRIPS.includes(stripStudioComp12VoiceTimingWiring))
  const newFiles = new Set([
    'scripts/studio-comp12-voice-timing-wiring-strip.mjs',
    'scripts/test-studio-comp12-voice-timing-wiring.mjs',
  ])
  for (const rel of STUDIO_COMP12_VOICE_TIMING_WIRING_SCOPE_FILES) {
    assert.ok(LATER_CHANGE_FILES.has(rel), `${rel} registered in LATER_CHANGE_FILES`)
    assert.ok(!rel.startsWith('app/api/avatar/'), `must not touch F-owned ${rel}`)
    assert.ok(!rel.startsWith('lib/avatar-'), `must not touch F-owned ${rel}`)
    assert.ok(rel !== 'components/builder/voice-call/companion-player.tsx', `must not touch F-owned ${rel}`)
    assert.ok(rel !== 'components/builder/voice-call/layered-face.ts', `must not touch F-owned ${rel}`)
    assert.ok(rel !== 'lib/studio-my-companions.ts', `must not touch F-owned ${rel}`)
    assert.ok(rel !== 'lib/server/avatar-pack-access.ts', `must not touch F-owned ${rel}`)
    if (newFiles.has(rel)) continue
    const cur = stripPeersAfter(rel, read(rel))
    const stripped = stripStudioComp12VoiceTimingWiring(rel, cur)
    assert.equal(stripStudioComp12VoiceTimingWiring(rel, stripped), stripped, `${rel} strip is idempotent`)
    const restored = stripPeersBetweenBaseAndSelf(rel, stripped)
    const orig = stripPeersBetweenBaseAndSelf(rel, git('show', `${base}:${rel}`))
    assert.equal(restored, orig, `${rel} strip restores base byte-for-byte`)
    assert.equal(stripLaterChanges(rel, read(rel)), stripLaterChanges(rel, git('show', `${base}:${rel}`)), `${rel} stripLaterChanges parity`)
  }
  for (const fOwned of [
    'components/builder/voice-call/companion-player.tsx',
    'components/builder/voice-call/layered-face.ts',
    'lib/studio-my-companions.ts',
    'lib/server/avatar-pack-access.ts',
    'app/api/avatar/companions/route.ts',
    '.env.example',
    'prisma/schema.prisma',
    'package.json',
  ]) {
    assert.equal(stripAllPeersSinceBase(fOwned, read(fOwned)), stripAllPeersSinceBase(fOwned, git('show', `${base}:${fOwned}`)), `${fOwned} untouched`)
  }
})

// Dedicated mutation suite catching regression of every fix!
const profileCompSrc = read(PROFILE_COMP_REL)
const voiceProfileSrc = read(VOICE_PROFILE_REL)
const timingSrc = read(VOICE_TIMING_REL)
const stageSrc = read(STAGE_REL)
const cssSrc = read(CSS_REL)

const mutateOnce = (src, from, to, name) => {
  assert.equal(src.split(from).length - 1, 1, `mutant anchor (${name}) must appear once`)
  return src.replace(from, to)
}

const MUTANTS = [
  ['M1: sanitizePresenterProfile ignores rec.label', () => runBug1RoundTripSuite(mutateOnce(profileCompSrc, 'rec.label ?? rec.presenter_type ?? rec.presenterType', 'rec.presenter_type ?? rec.presenterType', 'M1'))],
  ['M2: saveCompanionPresenterProfile sends presenter_type instead of label', () => runBug1RoundTripSuite(mutateOnce(profileCompSrc, 'label: clean.presenterType, // COMP12-VOICE-TIMING-WIRING', 'presenter_type: clean.presenterType,', 'M2'))],
  ['M3: saveCompanionPresenterProfile forgets to clear stale localStorage voice override', () => runBug1RoundTripSuite(mutateOnce(profileCompSrc, "try { (globalThis as { localStorage?: { removeItem?: (key: string) => void } }).localStorage?.removeItem?.(`${VOICE_PROFILE_STORAGE_PREFIX}${companionId}`) } catch {} // COMP12-VOICE-TIMING-WIRING", '', 'M3'))],
  ['M4: saveCompanionPresenterProfile allows disabled boy write', () => runBug1RoundTripSuite(mutateOnce(profileCompSrc, 'if (!profile || !isPresenterType(profile.presenterType) || !isProfileVoiceId(profile.voiceId)) { // COMP12-VOICE-TIMING-WIRING', 'if (false) {', 'M4'))],
  ['M5: resolveCompanionVoiceId drops stock catalog default for felix', () => runBug1bVoiceResolveSuite(mutateOnce(voiceProfileSrc, "felix: 'andrew', // COMP12-VOICE-TIMING-WIRING", "felix: 'ava',", 'M5'))],
  ['M6: resolveCompanionVoiceId drops stock catalog default for bob', () => runBug1bVoiceResolveSuite(mutateOnce(voiceProfileSrc, "bob: 'alloy', // COMP12-VOICE-TIMING-WIRING", "bob: 'ava',", 'M6'))],
  ['M7: VoiceCallStage omits getTimingSignal on video CompanionPlayer', () => runBug2StageForwardingSuite(mutateOnce(stageSrc, 'maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */} />', 'maxWidth={stageWidth > 0 ? stageWidth - 16 : undefined} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */} />', 'M7'))],
  ['M8: VoiceCallStage omits getTimingSignal on audio disc CompanionPlayer', () => runBug2StageForwardingSuite(mutateOnce(stageSrc, 'framing="disc" size={discPx} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} {...(STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}) /* COMP12-VOICE-TIMING-WIRING */} />', 'framing="disc" size={discPx} reducedMotion={snapshot.reducedMotion} getLevel={getLevel} />', 'M8'))],
  ['M9: VoiceCallStage forwards getTimingSignal even when flag OFF', () => runBug2StageForwardingSuite(mutateOnce(stageSrc, 'STUDIO_VOICE_TIMING_SIGNAL_ENABLED && getTimingSignal ? { getTimingSignal } : {}', 'getTimingSignal ? { getTimingSignal } : {}', 'M9'))],
  ['M10: publishUtteranceTimingSignal skips globalThis.__decksterGetUtteranceTimingSignal', () => runBug2GlobalBusSuite(mutateOnce(timingSrc, "if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED && typeof globalThis !== 'undefined') { // COMP12-VOICE-TIMING-WIRING", 'if (false) {', 'M10'))],
  ['M11: publishUtteranceTimingSignal writes globalThis.__decksterGetUtteranceTimingSignal even when flag OFF', () => runBug2GlobalBusSuite(mutateOnce(timingSrc, "if (STUDIO_VOICE_TIMING_SIGNAL_ENABLED && typeof globalThis !== 'undefined') { // COMP12-VOICE-TIMING-WIRING", "if (typeof globalThis !== 'undefined') {", 'M11'))],
  ['M12: VoiceCallStage omits data-studio-voice-fullbleed when AVATAR_CLAY_SETTING_ENABLED is ON', () => runFullBleedStageSuite(mutateOnce(stageSrc, "{...(fullBleedVideo ? { 'data-studio-voice-fullbleed': 'true' } : {}) /* COMP12-VOICE-TIMING-WIRING */}", '', 'M12'))],
  ['M13: VoiceCallStage enables fullBleedVideo even when AVATAR_CLAY_SETTING_ENABLED is OFF', () => runFullBleedStageSuite(mutateOnce(stageSrc, "const fullBleedVideo = AVATAR_CLAY_SETTING_ENABLED && mode === 'video' // COMP12-VOICE-TIMING-WIRING", "const fullBleedVideo = mode === 'video'", 'M13'))],
  ['M14: VoiceCallStage omits panelWidth/panelHeight/centerOffsetRatio on video CompanionPlayer', () => runFullBleedStageSuite(mutateOnce(stageSrc, '{...(fullBleedVideo ? { panelWidth, panelHeight, centerOffsetRatio } : {}) /* COMP12-VOICE-TIMING-WIRING */}', '', 'M14'))],
  ['M15: voice-call.css drops padding: 0 on full-bleed figure', () => runFullBleedCssSuite(mutateOnce(cssSrc, '.studio-voice-figure { align-items: stretch; justify-content: stretch; padding: 0; }', '.studio-voice-figure { align-items: flex-end; padding-bottom: 92px; }', 'M15'))],
  ['M16: voice-call.css drops pointer-events: none on top scrim', () => runFullBleedCssSuite(mutateOnce(cssSrc, 'height: 96px; pointer-events: none; background: linear-gradient(', 'height: 96px; background: linear-gradient(', 'M16'))],
]

for (const [name, fn] of MUTANTS) {
  await check(`Mutant caught — ${name}`, async () => {
    let caught = false
    try {
      await fn()
    } catch {
      caught = true
    }
    assert.equal(caught, true, `MUTANT SURVIVED: ${name}`)
  })
}

console.log(`\nALL ${passed} CHECKS PASSED (including ${MUTANTS.length}/${MUTANTS.length} mutants caught).`)
