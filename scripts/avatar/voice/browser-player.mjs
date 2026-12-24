// Run the production mode lock against a deterministic decoder and late worker.
// No sound, wall-clock delay, microphone, microphone permission, or provider.
import assert from 'node:assert/strict'
import { local } from './load.mjs'
import { guard } from './resources.mjs'

guard()
const { browserVoiceEnv } = local('lib/studio-voice-call-browser.ts')
const flush = () => new Promise(done => setImmediate(done))
const timers = new Map()
const jobs = []
let element
let cancelled = 0
const original = { window: globalThis.window, document: globalThis.document, Audio: globalThis.Audio, Worker: globalThis.Worker }
class MockAudio {
  currentTime = 0
  duration = 1
  ended = false
  paused = true
  constructor() { element = this }
  addEventListener() {}
  play() {
    this.paused = false
    this.onplaying()
    return Promise.resolve()
  }
  pause() { this.paused = true }
  removeAttribute() { this.src = '' }
  load() {}
}
class Context {
  state = 'running'
  createAnalyser() { return { connect() {}, getByteTimeDomainData(array) { array.fill(128) } } }
  createMediaElementSource() { return { connect() {} } }
  async decodeAudioData() {
    return { sampleRate: 24000, numberOfChannels: 1, getChannelData: () => new Float32Array(24000) }
  }
}
class Worker {
  postMessage(job) {
    if (typeof job !== 'string') jobs.push({
      plan: ready => this.onmessage({ data: { id: job.id, plan: ready } }),
    })
  }
  terminate() { cancelled++ }
}
globalThis.Audio = MockAudio
globalThis.Worker = Worker
globalThis.window = {
  AudioContext: Context,
  setTimeout(fn, ms) { assert.equal(ms,550); timers.set(1,fn); return 1 },
  clearTimeout(id) { timers.delete(id) },
}
globalThis.document = { hidden: false }
const v2 = {
  status: 'aligned', schema: 2, durationMs: 1000, events: [{ kind: 'rest', shape:'closed', atMs:0, blendMs:0 }],
}
try {
  let pace = 'slow'
  const env = browserVoiceEnv(() => pace)
  const player = env.createPlayer()
  player.prime()
  player.warmHumanSpeech()
  await flush()
  const starts = []
  const ended = []
  function stage(number) {
    const recording = new Blob(['decoder fixture'])
    const text = 'Offline item ' + number
    const abort = new AbortController()
    player.prepareHumanSpeech(recording, text, abort.signal)
    const hooks = {
      readyPlayback: true, text, alignHumanSpeech: true,
      onStart: () => starts.push(player.timingSignal()),
      onEnd: () => ended.push(number),
      onError: () => assert.fail('decoder'),
    }
    return { play: () => player.play(recording,hooks), cancel: () => abort.abort() }
  }
  const first = stage(1)
  const next = stage(2)
  await flush()
  assert.equal(jobs.length,2)
  first.play()
  assert.equal(starts.length,0)
  jobs[0].plan(v2)
  jobs[0].plan(null)
  await flush()
  assert.equal(starts[0].speechMode,'aligned')
  assert.equal(element.playbackRate, 130/150)
  const current = starts[0]
  const obsolete = element.onended
  element.currentTime = .125
  assert.equal(current.getAudioTimeMs(),125)
  element.paused = true
  assert.equal(current.active,false)
  element.paused = false
  assert.equal(current.active,true)
  element.onended()
  assert.deepEqual(ended,[1])
  assert.equal(current.active,false)
  pace = 'brisk'
  next.play()
  const late = timers.get(1)
  late()
  assert.equal(element.playbackRate,170/150)
  assert.equal(starts.at(-1).speechMode,'level')
  const second = starts.at(-1)
  jobs[1].plan(v2)
  await flush()
  assert.equal(player.timingSignal().speechMode,'level')
  obsolete()
  assert.equal(player.timingSignal().utteranceId,second.utteranceId)
  player.stop()
  assert.equal(second.active,false)
  assert.equal(player.timingSignal(),null)
  pace = 'normal'
  const stale = stage(3)
  stale.play()
  await flush()
  const wake = timers.get(1)
  stale.cancel()
  player.stop()
  wake()
  jobs[2].plan(v2)
  await flush()
  assert.equal(starts.length,2)
  assert.equal(timers.size,0)
  const defaultPlayer = browserVoiceEnv().createPlayer()
  defaultPlayer.prime()
  defaultPlayer.play(new Blob(['offline fixture']), {
    onStart() { assert.equal(element.playbackRate,1) },
    onEnd() {}, onError() { assert.fail('rate default') },
  })
  element.onended()
  defaultPlayer.stop()
  assert(cancelled >= 1)
  console.log(JSON.stringify({prepared:3,aligned:1,forcedLate:1,superseded:1,pause:true, staleEventsRejected:true}))
} finally { Object.assign(globalThis, original) }
