// Execute the real asynchronous part owner, source iterator, output processor,
// and device clock under a monotonic deterministic driver. No sound device.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { local } from './load.mjs'
import { guard } from './resources.mjs'

guard()
const { StreamOutput } = local('lib/avatar-stream/player.ts')
const { mediaFrame, BLOCK } = local('lib/avatar-stream/protocol.ts')
const worklet = readFileSync('public/avatar-stream/pcm.js','utf8')

const saved = { window: globalThis.window, document: globalThis.document, AudioWorkletNode: globalThis.AudioWorkletNode, Worker: globalThis.Worker }
let wall = 0
let tick
let deviceFrame = 0
let current
const flush = async () => { await new Promise(done => setImmediate(done)) }
globalThis.document = { hidden: false, addEventListener() {} }
globalThis.window = {
  setInterval(fn) { tick = fn; return 1 },
  clearInterval() { tick = undefined },
  setTimeout: () => 2, clearTimeout() {}, addEventListener() {},
}
globalThis.Worker = class {
  postMessage() {}
  terminate() {}
}
const context = {
  currentTime: 0, sampleRate: 48000, state: 'running', baseLatency: 0,
  audioWorklet: { async addModule(name) { assert.equal(name, '/avatar-stream/pcm.js') } },
  createGain() {
    return { gain: { setValueAtTime() {}, linearRampToValueAtTime(value) { assert.equal(value,0) } },
      connect() {}, disconnect() {} }
  },
}
globalThis.AudioWorkletNode = class {
  constructor(ctx, name, opts) {
    current = this
    this.port = { postMessage: data => this.processor.port.onmessage({ data }), close() {} }
    const adapter = this
    const realm = {
      sampleRate: ctx.sampleRate,
      currentFrame: deviceFrame,
      AudioWorkletProcessor: class {
        port = { close() {}, postMessage(data) { adapter.port.onmessage({ data }) } }
      },
      registerProcessor(id, processor) { assert.equal(name,id); adapter.processor = new processor(opts) },
    }
    this.realm = realm
    runInNewContext(worklet, realm)
  }
  connect(node) { return node }
  disconnect() {}
  step() {
    this.realm.currentFrame = deviceFrame
    this.processor.process([], [[new Float32Array(128)]])
    deviceFrame += 128
    context.currentTime = deviceFrame / context.sampleRate
    wall = context.currentTime * 1000
    tick?.()
  }
}

async function partTrial(samples, cutMs, pauseMs = 0) {
  const marks = []
  const changes = []
  const plays = []
  const words = []
  let generated = 0
  let end = false
  let resume
  const source = async function* (scope, signal) {
    yield { ...scope, type: 'text_delta', text: 'provisional', seq: 0, final: false }
    let next = 0
    for (let i = 0; i < samples; i += BLOCK) {
      if (signal.aborted) return
      const packet = new Int16Array(Math.min(BLOCK, samples - i))
      if (i === BLOCK * 8 && pauseMs) await new Promise(resolve => { resume = resolve })
      generated += packet.length
      yield mediaFrame(scope, next++, i, packet)
    }
    yield { ...scope, type: 'text_delta', text: 'verified phrase', seq: 1, final: true }
    yield { ...scope, type: 'part_end', totalSamples: samples }
    end = true
  }
  const hooks = {
    source, turn: 3, part: 4, onWatermark: mark => marks.push(mark),
    onStart() { plays.push('start') }, onEnd() { plays.push('end') }, onError() { plays.push('error') },
    onText(text, final) { words.push([text,final]) }, measure(stage,value) { changes.push({stage,value}) },
  }
  const owner = new StreamOutput(context, hooks, 6, 80, () => {})
  const run = owner.play(new Blob())
  await flush()
  assert.equal(generated, pauseMs ? 8*BLOCK : samples)
  const start = wall
  let captured
  for (let i = 0; i < 700; i++) {
    current.step()
    await Promise.resolve()
    if (pauseMs && wall - start >= 180 && !captured) {
      captured = owner.signal.getHeardSamples()
      assert(!owner.signal.active)
    }
    if (resume && wall - start >= pauseMs + 160) {
      assert.equal(owner.signal.getHeardSamples(), captured)
      resume()
      resume = undefined
      await flush()
    }
    if (wall - start >= cutMs || plays.includes('end')) break
  }
  if (Number.isFinite(cutMs)) {
    const device = owner.signal.getHeardSamples()
    owner.stop()
    owner.stop()
    assert.equal(owner.signal.active,false)
    assert.equal(owner.signal.articulationPlan,undefined)
    assert.equal(marks.at(-1).type,'interrupt')
    assert.equal(marks.at(-1).heardSamples,device)
    assert.equal(current.processor.process([],[[new Float32Array(128)]]),false)
    assert.deepEqual(words,[])
    assert(!plays.includes('end'))
    assert.equal(end,true)
    assert.equal(plays.includes('error'),false)
  } else {
    assert.deepEqual(plays,['start','end'])
    assert.equal(marks.at(-1).type,'played')
    assert.equal(marks.at(-1).heardSamples,samples)
    assert.deepEqual(words,[['verified phrase',true]])
    if (pauseMs) assert.equal(changes.filter(event => event.stage === 'underrun').length,1)
  }
  await run
  assert(marks.every((mark, i) => !i || mark.heardSamples >= marks[i-1].heardSamples))
  return { samples, heard: marks.at(-1).heardSamples, stopped: !plays.includes('end') }
}

try {
  const cuts = []
  for (let repeat = 0; repeat < 6; repeat++) {
    for (const at of [1,80,320,880,1190]) cuts.push(await partTrial(28800,at))
  }
  const normal = await partTrial(28807,Infinity)
  const stall = await partTrial(28807,Infinity,250)
  assert.equal(normal.heard,stall.heard)
  assert.equal(cuts.length,30)
  console.log(JSON.stringify({ virtualDevice:true, spokenSamples:normal.heard, pausedSamples:stall.heard,
    cuts:cuts.length, marksMatched:cuts.every(row => row.stopped), reviewedDeviceLatency:false }))
} finally {
  Object.assign(globalThis,saved)
}
