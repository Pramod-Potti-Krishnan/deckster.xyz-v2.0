// Synthetic audio state and clock, with the real controller and pose sampler.
// No browser, recording, network, or speech provider.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const sourceRoot = fileURLToPath(new URL('../../../', import.meta.url))
const modules = new Map()
const offline = () => { throw new Error('Unexpected external effect') }
const processStub = { env: {
  NEXT_PUBLIC_STUDIO_V4_SHELL: 'true', NEXT_PUBLIC_STUDIO_CHAT_V2: 'true', NEXT_PUBLIC_STUDIO_VOICE_CALL_CC_ENABLED: 'true',
} }

function load(file) {
  if (modules.has(file)) return modules.get(file)
  const exports = {}
  modules.set(file, exports)
  const source = readFileSync(join(sourceRoot, file), 'utf8')
  const compiled = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  })
  assert.deepEqual(compiled.diagnostics, [])
  function requireLocal(specifier) {
    assert(specifier.startsWith('@/') || specifier.startsWith('.'), 'Unexpected dependency')
    const path = specifier.startsWith('@/') ? specifier.slice(2) : join(dirname(file), specifier)
    const dependency = [path, path + '.ts', join(path, 'index.ts')].find(candidate =>
      candidate.endsWith('.ts') && existsSync(join(sourceRoot, candidate)))
    assert(dependency, 'Missing local fixture dependency')
    return load(dependency)
  }
  Function('exports', 'require', 'process', 'fetch', compiled.outputText)(exports, requireLocal, processStub, offline)
  return exports
}

const { VoiceCallController } = load('lib/studio-voice-call-controller.ts')
const { createHumanBehaviorPlaybackSampler } = load('lib/avatar-human-behavior.ts')
const { readAvatarBehaviorCues } = load('lib/studio-avatar-behavior-cues.ts')
const { readAccountCompanion, studioCompanionStore } = load('lib/studio-companion.ts')
const motion = { head: ['greeting'], hands: ['present'], brows: ['lift'], deskRest: true }
const face = { head: ['greeting'], brows: ['lift'], deskRest: false }
const neutral = { head: null, hands: null, brows: null }
const spoken = 'Here are two options.'
const options = id => ({
  type: 'action_request', role: 'assistant', message_id: id,
  payload: {
    companion_state: 'waiting', prompt_text: spoken, spoken,
    actions: [{ label: 'First', value: 'first' }, { label: 'Second', value: 'second' }],
  },
})
const reply = (id, extension, line = spoken) => ({
  type: 'chat_message', role: 'assistant', message_id: id,
  payload: { companion_state: 'reporting', spoken: line, ...(extension === undefined ? {} : { avatar_behavior: extension }) },
})
const authored = {
  schema: 1,
  items: [{
    index: 0, text: spoken,
    head: { kind: 'greeting', startMs: 20, endMs: 350 },
    hands: [{ id: 'offer', kind: 'present', startMs: 260, peakMs: 560, endMs: 860 }],
    brows: [{ id: 'brow', kind: 'lift', startMs: 370, peakMs: 500, endMs: 630 }],
  }],
}

async function fixture({ durationMs = 1500, session = 'fixture-conversation', enabled = true, mode = 'video' } = {}) {
  let wall = 0
  let current = null
  let timing = null
  let speechRequests = 0
  const preparations = []
  const plays = []
  const player = {
    play(_audio, hooks) {
      const item = { hooks, startedAt: wall, positionMs: 0, active: true, audio: _audio }
      item.signal = {
        utteranceId: 'synthetic-' + (plays.length + 1), durationMs,
        frames: [], sampleIntervalMs: 10,
        get active() { return item.active },
        getAudioTimeMs: () => item.positionMs,
        getAmplitudeAt: () => { throw new Error('Behavior must not sample volume') },
      }
      current = item
      timing = item.signal
      plays.push(item)
      hooks.onStart()
    },
    stop() { current = timing = null },
    level: offline,
    prepareHumanSpeech(audio, text, signal) { preparations.push({audio, text, signal}) },
    timingSignal: () => timing,
  }
  const controller = new VoiceCallController({
    env: {
      createPlayer: () => player,
      openMic: async () => ({ record: () => ({ cancel() {}, stop: offline }), close() {} }),
      secureContext: () => true, hasMic: () => true, now: () => wall,
      setTimer: () => 1, clearTimer() {}, reducedMotion: () => false,
      mac: () => false, macApp: () => false,
    },
    port: {
      async speak() { speechRequests++; return { audio: new Blob([new Uint8Array([0])]), costUsd: 0 } },
      transcribe: offline,
    },
    sendTurn: offline, sendAction: offline, isConnected: () => true,
    getHumanBehaviorSession: () => session,
    isHumanBehaviorEnabled: () => enabled,
  })
  const sample = createHumanBehaviorPlaybackSampler()
  await controller.startCall(mode)
  return {
    controller, plays, preparations,
    get speechRequests() { return speechRequests },
    async at(ms) {
      wall = ms
      controller.tick()
      await Promise.resolve()
      await Promise.resolve()
    },
    media(ms, active = true) {
      assert(current)
      current.positionMs = ms
      current.active = active
    },
    endAudio() {
      assert(current)
      const finished = current
      current = timing = null
      finished.hooks.onEnd()
    },
    useSignal(signal) { timing = signal },
    session(value) { session = value },
    capability(value) { enabled = value },
    pose(capabilities = motion, reducedMotion = false) {
      const playback = controller.getHumanCallBehavior()
      return sample(playback, capabilities, { audible: playback?.clock.phase === 'speech', reducedMotion })
    },
  }
}

const device = new Map()
studioCompanionStore.useStorage(() => ({
  getItem: key => device.get(key) ?? null,
  setItem: (key, value) => device.set(key, value),
}))
studioCompanionStore.setSession('new')
studioCompanionStore.setAccount(readAccountCompanion(404, null))
assert.equal(studioCompanionStore.get().id, 'maya')
assert.equal(studioCompanionStore.get().from, 'default')
const lockedSession = 'fixture-conversation'
studioCompanionStore.setSession(lockedSession)
assert.equal(studioCompanionStore.get().id, 'maya')
assert.equal(studioCompanionStore.get().from, 'lock')
assert.equal(studioCompanionStore.hasCurrentLock(lockedSession, 'maya'), true)
assert.equal(studioCompanionStore.hasCurrentLock('stale-session', 'maya'), false)
studioCompanionStore.useStorage(() => null)
studioCompanionStore.setSession('temporary-session')
assert.equal(studioCompanionStore.hasCurrentLock('temporary-session', 'maya'), true)

const choices = await fixture({ session: lockedSession })
choices.controller.onFrame(options('choice'))
await choices.at(499)
assert.equal(choices.plays.length, 0)
assert.deepEqual(choices.pose(), neutral)
await choices.at(500)
assert.equal(choices.plays[0].startedAt, 500)
assert.equal(choices.speechRequests, 1)
choices.media(159)
assert.deepEqual(choices.pose(), neutral)
choices.media(385)
assert.equal(choices.pose().hands.kind, 'present')
assert.equal(choices.pose().hands.progress, 0.5)
choices.media(610)
assert.deepEqual(choices.pose().hands, { kind: 'present', progress: 1 })
assert.equal(choices.pose(face).hands, null)
assert.deepEqual(choices.pose(motion, true), neutral)
choices.media(900, false)
await choices.at(1000)
assert.deepEqual(choices.pose().hands, { kind: 'present', progress: 1 })
choices.media(1060)
assert.deepEqual(choices.pose(), neutral)
const retiredChoice = choices.plays[0]
choices.controller.stop()
retiredChoice.hooks.onStart()
retiredChoice.hooks.onEnd()
assert.equal(choices.controller.getHumanCallBehavior(), null)
assert.deepEqual(choices.pose(), neutral)
choices.controller.dispose()

const cue = await fixture()
cue.controller.onFrame(reply('authored', authored))
await cue.at(200)
assert.equal(cue.pose().head.kind, 'greeting')
await cue.at(350)
assert.deepEqual(cue.pose(), neutral)
await cue.at(500)
assert.equal(cue.plays[0].startedAt, 500)
cue.media(560)
assert.equal(cue.pose().hands.progress, 1)
assert.equal(cue.pose().head, null)
assert.equal(cue.pose().brows.kind, 'lift')
cue.media(860)
assert.deepEqual(cue.pose(), neutral)
cue.endAudio()
assert.equal(cue.controller.getHumanCallBehavior(), null)
const neutralLine = 'The document is available in this chat.'
cue.controller.onFrame(reply('next-no-behavior', undefined, neutralLine))
await cue.at(1000)
cue.media(560)
assert.deepEqual(cue.pose(), neutral)
cue.controller.dispose()

const short = await fixture({ durationMs: 790 })
const longLead = {
  ...authored,
  items: [{ ...authored.items[0], head: { kind: 'greeting', startMs: 65, endMs: 405 } }],
}
short.controller.onFrame(reply('too-late', longLead))
await short.at(250)
assert.deepEqual(short.pose(), neutral)
await short.at(500)
assert.equal(short.plays[0].startedAt, 500)
short.endAudio()
short.controller.onFrame(options('short'))
await short.at(1000)
short.media(500)
assert.deepEqual(short.pose(), neutral)
assert.equal(short.speechRequests, 2)
short.controller.dispose()

const stale = await fixture()
stale.controller.onFrame(options('item-a'))
await stale.at(500)
stale.media(610)
assert.equal(stale.pose().hands.progress, 1)
const first = stale.plays[0]
stale.endAudio()
stale.controller.onFrame(options('item-b'))
await stale.at(1000)
stale.useSignal(first.signal)
assert.equal(stale.controller.getHumanCallBehavior(), null)
stale.useSignal(stale.plays[1].signal)
stale.media(610)
assert.equal(stale.pose().hands.progress, 1)
stale.controller.pttDown()
assert.equal(stale.controller.getSnapshot().phase, 'listening')
assert.equal(stale.controller.getHumanCallBehavior(), null)
assert.deepEqual(stale.pose(), neutral)
stale.plays[1].hooks.onStart()
assert.deepEqual(stale.pose(), neutral)
stale.controller.dispose()

const other = await fixture({ session: null })
other.controller.onFrame(options('other-presenter'))
await other.at(500)
other.media(610)
other.session('later-conversation')
assert.equal(other.controller.getHumanCallBehavior(), null)
assert.deepEqual(other.pose(), neutral)
assert.equal(other.plays.length, 1)
assert.equal(other.plays[0].hooks.alignHumanSpeech, false)
assert.equal(other.preparations.length, 0)
other.controller.dispose()

const moved = await fixture()
moved.controller.onFrame(options('old-conversation'))
await moved.at(500)
moved.media(610)
assert.equal(moved.pose().hands.progress, 1)
moved.session('new-conversation')
assert.deepEqual(moved.pose(), neutral)
moved.controller.dispose()

const malformed = options('malformed')
malformed.payload.avatar_behavior = { schema: 1, items: [{ ...authored.items[0], text: 'Different chunk.' }] }
assert.equal(readAvatarBehaviorCues(malformed, [spoken]).size, 0)
assert.equal(readAvatarBehaviorCues({ ...options('non-assistant'), role: 'user' }, [spoken]).size, 0)
const incomplete = options('requires-input')
incomplete.payload.actions[1].requires_input = true
assert.equal(readAvatarBehaviorCues(incomplete, [spoken]).size, 0)
assert.equal(readAvatarBehaviorCues(reply('narration', undefined, neutralLine), [neutralLine]).size, 0)

// A normal reporting reply can produce three contextual beats with rests. Opening a video
// while UAT capability is pending must not lock out capability after it resolves.
const live = await fixture({ durationMs: 3300, enabled: false })
live.capability(true)
const turn = 'Here are two ways to start your business. First, test a small offer with people you know. Second, ask what they heard before you build the deck.'
live.controller.onFrame(reply('ordinary-reply', undefined, turn))
await live.at(500)
for (const index of [0, 1, 2]) {
  assert.equal(live.plays[index].hooks.alignHumanSpeech, true)
  assert.equal(live.preparations[index].audio, live.plays[index].audio)
  assert.match(live.preparations[index].text, /^(Here|First|Second)\b/)
  live.media(100)
  assert.deepEqual(live.pose(), neutral)
  live.media(720)
  assert.deepEqual(live.pose(), { head: null, hands: { kind: 'present', progress: 1 }, brows: null })
  live.media(1280)
  assert.deepEqual(live.pose(), neutral)
  live.endAudio()
  await live.at(510 + index)
}
assert.equal(live.speechRequests, 3)
assert.deepEqual(live.pose(), neutral)
live.controller.dispose()
assert.ok(live.preparations.every(({ signal }) => signal.aborted))

const ordinary = await fixture({ durationMs: 3600 })
const normalReply = 'A short story about a customer facing the problem gives your audience a reason to care about the data. Which audience would you like to reach?'
ordinary.controller.onFrame(reply('normal-director-reply', undefined, normalReply))
await ordinary.at(500)
ordinary.media(580)
assert.deepEqual(ordinary.pose(), neutral)
ordinary.media(1460)
assert.deepEqual(ordinary.pose().hands, { kind: 'present', progress: 1 })
ordinary.media(2100)
assert.deepEqual(ordinary.pose(), neutral)
ordinary.endAudio()
await ordinary.at(501)
ordinary.media(720)
assert.equal(ordinary.pose().hands?.kind, 'present')
ordinary.media(1280)
assert.deepEqual(ordinary.pose(), neutral)
ordinary.controller.dispose()

const question = await fixture({ durationMs: 1750 })
question.controller.onFrame({
  type: 'action_request', message_id: 'normal-question-card',
  payload: {
    companion_state: 'waiting', spoken: 'Who is this presentation for?',
    prompt_text: 'Can you tell me a bit about the audience?',
    question_set: { id: 'q-set', questions: [{ id: 'audience', text: 'Who is this presentation for?' }] },
    actions: [{ label: 'Skip', value: 'skip_questions' }],
  },
})
await question.at(500)
assert.equal(question.plays[0].hooks.text, 'Please answer the questions below.')
assert.equal(question.plays[0].hooks.alignHumanSpeech, true)
question.media(610)
assert.deepEqual(question.pose().hands, { kind: 'present', progress: 1 })
question.media(1060)
assert.deepEqual(question.pose(), neutral)
question.endAudio()
question.controller.readQuestionSetAloud()
await question.at(501)
question.media(610)
assert.equal(question.pose().hands?.kind, 'present')
question.controller.dispose()

const opening = await fixture()
opening.controller.onFrame(reply('greeting', undefined, 'Hi there!'))
await opening.at(195)
assert.equal(opening.pose().head?.kind, 'greeting')
assert.equal(opening.pose().hands, null)
await opening.at(500)
opening.media(610)
assert.deepEqual(opening.pose(), neutral)
opening.controller.dispose()

const audioOnly = await fixture({ mode: 'audio' })
audioOnly.controller.onFrame(reply('audio-only', undefined, turn))
await audioOnly.at(500)
assert.equal(audioOnly.plays[0].hooks.alignHumanSpeech, false)
assert.equal(audioOnly.preparations.length, 0)
assert.equal(audioOnly.controller.getHumanCallBehavior(), null)
audioOnly.controller.dispose()

console.log('Maya behavior passed: actual queue, scoped speech preparation, ordinary contextual replies, desk returns, neutral gaps, stop and preemption.')
