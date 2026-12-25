// Offline, in-process timing and protocol checks. Uses inert sample counters.
// The actual processor runs in an isolated JS realm with a virtual render quantum.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { local } from './load.mjs'
import { guard } from './resources.mjs'
import { reviewHandoff } from './handback.mjs'

guard()

const { silenceDetector, quietInRing } = local('lib/studio-voice-timing.ts')
for (const rate of [16000,24000,44100,48000]) {
  const silence = new Float32Array(rate/5)
  const quiet = silenceDetector(silence,rate)
  assert(quiet(0) && quiet(100))
  assert(!quiet(-1) && !quiet(NaN))
  const control = new Float32Array(rate/5)
  control[Math.floor(rate * .105)] = 1
  const strike = silenceDetector(control,rate)
  assert(!strike(100))
  assert(strike(140))
  assert(quiet(100))
}
const rolling = new Float32Array(48000)
assert(quietInRing(rolling,50000,2000,false))
assert(!quietInRing(rolling,50000,0,false))
assert(!quietInRing(rolling,50000,2080,false))
assert(quietInRing(rolling,50000,2080,true))
rolling[0] = 1
assert(!quietInRing(rolling,50000,2000,true))

const { VoiceCallController } = local('lib/studio-voice-call-controller.ts')
const { restAtSilence } = local('lib/avatar-paint-clock.ts')
const settled = {
  speechMode:'aligned', durationMs:650, isSilentAt:t=>t>=300,
  articulationPlan:{events:[{kind:'vowel',atMs:75},{kind:'rest',atMs:300}]},
}
assert(restAtSilence(settled,295))
assert(!restAtSilence(settled,290))
assert(!restAtSilence({...settled,stream:true},295))
assert(!restAtSilence({...settled,speechMode:'level'},295))
assert(!restAtSilence({...settled,isSilentAt:t=>t>=300&&t<330},295))
assert(!restAtSilence({...settled,isSilentAt:t=>t>=300||t===235},295))
for(const kind of ['contact','release','rest','vowel']){
 const atMs=kind==='vowel'?120:60
 assert(!restAtSilence({...settled,articulationPlan:{events:[{kind,atMs},settled.articulationPlan.events[1]]}},295))
}

const { simulateOutput, MediaPart, mediaFrame, BLOCK } = local('lib/avatar-stream/protocol.ts')
// Simulated source only. Compare the production generator's deadlines and
// source counters under a deterministic clock, with all timers restored.
async function packetTimes(burst,refill){
 const saved=[globalThis.performance,globalThis.setTimeout,globalThis.clearTimeout]
 let now=0
 const pending=[], times=[]
 const scope={epoch:1,turn:1,part:1}, part=new MediaPart(scope)
 const ids=Int16Array.from({length:BLOCK*63+7},(_,i)=>1+i%1000)
 try {
   globalThis.performance={now:()=>now}
   globalThis.setTimeout=(fn,ms)=>pending.push({fn,ms})
   globalThis.clearTimeout=()=>{}
   const controller=new AbortController()
   const producer=simulateOutput(scope,ids,'',controller.signal,{delayMs:null,burst,refill})
   while(true){
     const task=producer.next()
     while(pending.length){const job=pending.shift();now+=job.ms;job.fn()}
     const {done,value}=await task
     if(done)break
     if(value instanceof ArrayBuffer){
       const start=part.samples,block=part.push(value)
       assert.deepEqual(block,ids.subarray(start,start+block.length))
       times.push(now)
     }else part.control(value)
   }
   assert(part.complete&&part.samples===ids.length)
   return times
 }finally{[globalThis.performance,globalThis.setTimeout,globalThis.clearTimeout]=saved}
}
const refillTimes=await packetTimes(56,'rolling'),groupedTimes=await packetTimes(56)
assert.deepEqual(refillTimes.slice(0,60),groupedTimes.slice(0,60))
assert.deepEqual(refillTimes.slice(60),[100,120,140,160])
assert.equal(groupedTimes[60],1200)
assert.deepEqual(await packetTimes(1,'rolling'),await packetTimes(1))

const { AudibleClock, adjustBuffer } = local('lib/avatar-stream/clock.ts')
const { RollingPlan, analyzeWindow } = local('lib/avatar-stream/rolling.ts')
const { OfflineDirector, OfflineSessionRoute } = local('lib/avatar-stream/rehearsal.ts')
const { bindStreamingBeat, readAvatarBehaviorCues } = local('lib/studio-avatar-behavior-cues.ts')
const { compileHumanBehavior, createHumanBehaviorPlaybackSampler } = local('lib/avatar-human-behavior.ts')
const off = () => { throw new Error('unexpected external effect') }
const flush = () => new Promise(done => setImmediate(done))

const line = 'Here are two ways to begin.'
const report = (text = line) => ({
  type: 'chat_message', role: 'assistant', message_id: 'fixture',
  payload: { companion_state: 'reporting', spoken: text },
})
const card = {
  type: 'action_request', role: 'assistant', message_id: 'choice',
  payload: { companion_state: 'waiting', prompt_text: line, spoken: line,
    actions: [{ label: 'First', value: 'first' }, { label: 'Second', value: 'second' }] },
}
async function call(readyPlayback, offlineStream = false, withoutWords = false) {
  let wall = 0
  let deliver
  let started
  const metrics = []
  const sent = []
  const marker = new Blob([Uint8Array.of(18,24)], { type: 'application/octet-stream' })
  const controller = new VoiceCallController({
    readyPlayback, offlineStream,
    getHumanBehaviorSession: () => 'controlled', isHumanBehaviorEnabled: () => true,
    onVoiceMetric: event => metrics.push(event),
    env: {
      createPlayer: () => ({
        play: (_audio, callbacks) => { started = callbacks; callbacks.onStart() },
        stop: () => { started = null },
        level: () => 0,
      }),
      openMic: async () => ({
        record: () => ({ cancel() {}, async stop() { return { blob: marker, durationMs: 1000, peak: .5 } } }),
        close() {},
      }),
      secureContext: () => true, hasMic: () => true, now: () => wall,
      setTimer: () => 1, clearTimer() {}, reducedMotion: () => false, mac: () => false, macApp: () => false,
    },
    port: {
      speak: () => new Promise(resolve => { deliver = () => resolve({ audio: new Blob(), costUsd: 0 }) }),
      async transcribe(input) {
        assert.equal(input,marker)
        assert.deepEqual([...new Uint8Array(await input.arrayBuffer())],[18,24])
        return { text: withoutWords ? '' : 'Show one option.', costUsd: 0 }
      },
    },
    sendTurn(text) { sent.push(text); controller.onSent(text) },
    sendAction: off, isConnected: () => true,
  })
  await controller.startCall('video')
  return {
    controller, metrics, sent,
    get started() { return started },
    async deliver(ms) {
      wall = ms
      assert(deliver)
      deliver()
      await flush()
    },
    tick(ms) { wall = ms; controller.tick() },
  }
}

const questions = {
  type: 'action_request', message_id: 'question-notice',
  payload: {
    companion_state: 'waiting', spoken: 'Who is the audience?',
    prompt_text: 'Who is the audience?',
    question_set: { id: 'set', questions: [{ id: 'audience', text: 'Who is the audience?' }] },
    actions: [{ label: 'Skip', value: 'skip_questions' }],
  },
}
const notices = []
for (const delay of [50,300,800]) {
  const fixture = await call(true)
  fixture.controller.onFrame(questions)
  await fixture.deliver(delay)
  assert.equal(fixture.started.text, 'Please answer the questions below.')
  assert.equal(fixture.started.alignHumanSpeech, true)
  fixture.started.onEnd()
  fixture.controller.readQuestionSetAloud()
  assert.equal(fixture.controller.getSnapshot().readingQuestions,true)
  await fixture.deliver(delay + 10)
  assert(fixture.started.text.includes('audience'))
  fixture.controller.stopReadingQuestions()
  assert.equal(fixture.started,null)
  fixture.controller.dispose()
  notices.push({ delay, handoff:true, prompt:true, stop:true })
}

const prepared = []
for (const frame of [report(), card]) {
  for (const ready of [false, true]) {
    for (const delay of [50, 300, 800]) {
      const fixture = await call(ready)
      fixture.controller.onFrame(frame)
      if (delay >= 500) fixture.tick(500)
      assert.equal(fixture.controller.getSnapshot().active, true)
      await fixture.deliver(delay)
      if (!ready && delay < 500) {
        assert(!fixture.started)
        fixture.tick(500)
        await flush()
      }
      assert(fixture.started)
      const first = fixture.metrics.find(metric => metric.stage === 'playing').atMs
      assert.equal(first, ready ? delay : Math.max(delay, 500))
      if (ready) assert.equal(first - fixture.metrics.find(event => event.stage === 'audio_ready').atMs, 0)
      fixture.started.onEnd()
      fixture.controller.dispose()
      prepared.push({ ready, delay, first, question: frame === card })
    }
  }
}
for (let cut = 0; cut < 30; cut++) {
  const fixture = await call(true, true)
  const c = fixture.controller
  c.onFrame(report())
  await fixture.deliver(0)
  const old = fixture.started
  assert(old)
  assert.equal(c.getSnapshot().transcript.length, 0)
  fixture.tick([1, 60, 240, 700, 1199][cut % 5])
  if (cut % 3 === 0) c.stop()
  if (cut % 3 === 1) c.pttDown()
  if (cut % 3 === 2) c.setMuted(true)
  assert.equal(fixture.started, null)
  old.onText('unheard', true)
  old.onStart()
  old.onEnd()
  assert.equal(c.getTimingSignal(), null)
  assert(!c.getSnapshot().transcript.some(row => row.text.includes('unheard')))
  c.dispose()
}
const emptyInput = await call(true, false, true)
emptyInput.controller.pttDown()
await emptyInput.controller.pttUp()
await flush()
assert.deepEqual(emptyInput.sent, [])
assert.equal(emptyInput.controller.getSnapshot().phase,'idle')
assert(emptyInput.controller.getSnapshot().notice)
emptyInput.controller.dispose()

const exchange = await call(true)
exchange.controller.pttDown()
await exchange.controller.pttUp()
await flush()
assert.deepEqual(exchange.sent, ['Show one option.'])
exchange.controller.onFrame(report())
await exchange.deliver(50)
assert(exchange.started)
exchange.controller.dispose()

const scope = { epoch: 1, turn: 1, part: 1 }
const block = new Int16Array(BLOCK)
block[0] = -32768
const frame = mediaFrame(scope, 0, 0, block)
const part = new MediaPart(scope)
const send = (first, seq, overrides = {}) => mediaFrame({ ...scope, ...overrides }, seq, first, block)
for (const wrong of [send(0, 1), send(1, 0), send(0, 0, { epoch: 2 }), frame.slice(0, -1)]) {
  assert.throws(() => part.push(wrong))
  assert.equal(part.samples, 0)
}
assert.equal(part.push(frame)[0], -32768)
assert.throws(() => part.push(frame))
part.control({ ...scope, type: 'text_delta', text: 'draft', seq: 0, final: false })
part.control({ ...scope, type: 'text_delta', text: 'verified', seq: 1, final: true })
assert.equal(part.text, 'verified')
part.push(mediaFrame(scope, 1, BLOCK, new Int16Array(7)))
const inputPart = new MediaPart({ ...scope, part: 0 })
inputPart.push(mediaFrame(inputPart.scope, 0, 0, new Int16Array(7)))
assert.throws(() => inputPart.push(mediaFrame(inputPart.scope, 1, 7, block)))
part.control({ ...scope, type: 'part_end', totalSamples: BLOCK + 7 })
assert.throws(() => part.push(frame))

const worklet = readFileSync('public/avatar-stream/pcm.js', 'utf8')
const quanta = []
for (const sampleRate of [24000, 44100, 48000, 96000]) {
  const clock = new AudibleClock(sampleRate)
  let Processor
  const scope = {
    sampleRate, currentFrame: 0,
    AudioWorkletProcessor: class {
      port = { postMessage: event => clock.add(event), close() {} }
    },
    registerProcessor(name, ctor) { assert.equal(name, 'studio-pcm-output'); Processor = ctor },
  }
  runInNewContext(worklet, scope)
  const output = new Processor({ processorOptions: { target: 1920 } })
  const send = data => output.port.onmessage({ data })
  const step = () => {
    const channel = new Float32Array(128)
    const live = output.process([], [[channel]])
    scope.currentFrame += 128
    return { live, channel, cursor: clock.at(scope.currentFrame) }
  }
  for (let i = 0; i < 3; i++) { send(block); assert.equal(step().cursor.heard, 0) }
  send(block)
  let result = step()
  assert.equal(result.channel[0], -1)
  for (let i = 0; i < 100; i++) result = step()
  assert.equal(result.cursor.running, false)
  assert(result.cursor.heard <= 1920)
  const watermark = result.cursor.heard
  for (let i = 0; i < 100; i++) assert.equal(step().cursor.heard, watermark)
  send(new Int16Array(73))
  send('end')
  do { result = step() } while (result.live)
  assert.deepEqual(result.cursor, { heard: 1993, running: false, finished: true })
  quanta.push({ sampleRate, sourceSamples: result.cursor.heard })
}
const resumed = new AudibleClock(48000)
const quantum = { frame: 0, written: 128, first: 0, received: 480, done: false, starved: false }
resumed.add(quantum)
resumed.add(quantum)
resumed.add({ ...quantum, first: 128*24000 })
resumed.add({ ...quantum, frame: -1 })
assert.equal(resumed.at(256).heard,128)

assert.equal(adjustBuffer(80, 1), 100)
assert.equal(adjustBuffer(140, 1), 140)
assert.equal(adjustBuffer(60, 0), 60)
const quiet = analyzeWindow({ pcm: new Float32Array(2400), text: '', offsetMs: 0, final: false })
assert.equal(quiet.degraded, true)
assert(quiet.events.every(event => event.shape === 'closed'))
const plan = new RollingPlan()
const vowel = atMs => ({ atMs, kind: 'vowel', shape: 'ah', blendMs: 20 })
plan.merge({ from: 0, to: 100, events: [vowel(10), vowel(49)], degraded: false, confidence: .4 }, 0)
const old = plan.snapshot(100)
plan.merge({ from: 0, to: 160, events: [vowel(29), { ...vowel(66), shape: 'oh' }], degraded: false, confidence: .5 }, 40)
assert.deepEqual(plan.snapshot(160).events.filter(event => event.atMs < 60), old.events.filter(event => event.atMs < 60))
assert.equal(plan.snapshot(160).events.at(-1).shape, 'oh')
plan.merge(quiet, 80)
assert.equal(plan.snapshot(160).events.at(-1).shape, 'oh')
assert.equal(plan.degradedMs(160), 0)
plan.merge({ from: 0,to: 190,events: [],degraded: true,confidence: 15 },50)
assert.equal(plan.degradedMs(190),30)
assert.equal(plan.supports(158),true)
assert.equal(plan.supports(169),false)
// The following acoustic window can arrive after the old plan has already
// committed its closure. Recover the opening only after the freeze horizon.
for (const shape of ['mbp','fv']) {
  const contact = { atMs:40, kind:'contact', shape, blendMs:15, soundFromMs:70, soundToMs:154 }
  const release = { atMs:134, kind:'release', shape:'ah', blendMs:40, soundFromMs:70, soundToMs:154 }
  function update(cues, degraded=false) {
    const track = new RollingPlan()
    track.merge({from:0,to:158,events:[contact],degraded:false,confidence:.4},0)
    const locked = track.snapshot(158)
    track.merge({from:0,to:350,events:cues,degraded,confidence:degraded?15:.4},150)
    const events=track.snapshot(350).events
    assert.deepEqual(events.filter(c=>c.atMs<170),locked.events)
    return events
  }
  assert.deepEqual(update([contact,release]).at(-1),{...release, atMs:170, blendMs:20})
  const following={...contact,atMs:177,soundFromMs:200,soundToMs:240}
  const dense=update([contact,release,following])
  assert.deepEqual(dense.at(-2),{...release,atMs:170,blendMs:7})
  assert.deepEqual(dense.at(-1),following)
  for (const cues of [[release],[{...contact,shape:shape==='mbp'?'fv':'mbp'},release],
    [contact,{...release,soundFromMs:140}], [contact,{...release,soundToMs:230}]]) {
    assert.equal(update(cues).at(-1).kind,'contact')
  }
  assert.equal(update([contact,release],true).at(-1).kind,'contact')
  const closed={atMs:170,shape:'closed',kind:'rest',blendMs:0}
  assert.deepEqual(update([contact,release,closed]).at(-1),closed)
}

// Optional vowel reversals are distinct from protected releases and rests.
{
  const track = new RollingPlan()
  const event = (atMs,shape) => ({...vowel(atMs),shape})
  const push = (events,heard=0,to=420,degraded=false) =>
    track.merge({from:0,to,events,degraded,confidence:degraded?15:.4},heard)
  push([event(30,'oh'),event(130,'ah')])
  push([event(30,'oh'),event(130,'ah'),event(175,'oh')],170)
  assert.equal(track.snapshot(420).events.at(-1).shape,'ah')
  push([event(30,'oh'),event(130,'ah'),event(250,'oh')],170)
  assert.equal(track.snapshot(420).events.at(-1).shape,'oh')
  const cut={kind:'rest',shape:'closed',atMs:260,blendMs:0}
  push([cut],240)
  assert.deepEqual(track.snapshot(420).events.at(-1),cut)
  const next=event(440,'ah')
  push([event(300,'ah'),event(400,'slight')],280,430,true)
  push([next],420,650)
  assert.deepEqual(track.snapshot(650).events.at(-1),next)
}


const cue = readAvatarBehaviorCues(report(), [line]).get(0)
assert(cue)
const queued = { cue, sequence: 5 }
assert.equal(bindStreamingBeat(queued, line, 'Here', 200, 1500), undefined)
assert.equal(bindStreamingBeat(queued, line, line, 200, 280), undefined)
const playback = bindStreamingBeat(queued, line, line, 200, 1500)
const action = compileHumanBehavior(playback.plan, playback.identity)
assert.equal(action.hands.length, 1)
const admitted = bindStreamingBeat(queued, line, line, 0, 1500)
assert.equal(admitted.plan.hands[0].startMs,160)
assert.equal(bindStreamingBeat(queued, line, 'Changed sentence.', 0, 1800),undefined)
assert(action.hands[0].peakMs - action.hands[0].startMs >= 400)
assert(action.hands[0].endMs - action.hands[0].peakMs <= 700)

{
  assert.equal(bindStreamingBeat(queued, line, line, 0, 1079, false),undefined)
  const live = bindStreamingBeat(queued, line, line, 0, 1080, false)
  assert.equal(live.plan.hands[0].endMs,1560)
  assert.equal(bindStreamingBeat(queued, line, line, 0, 1080, true).plan.hands[0].endMs,960)
  let now=0
  const sample=createHumanBehaviorPlaybackSampler(()=>now)
  const caps={deskRest:true,hands:['present'],head:[],brows:[]}
  const options={audible:true,reducedMotion:false}
  const item={...live,streaming:true,clock:{phase:'speech',positionMs:860}}
  assert.equal(sample(item,caps,options).hands.progress,1)
  now=1250
  assert.equal(sample(item,caps,options).hands.progress,1)
  now+=220
  const tail=sample(null,caps,options)
  assert.equal(tail.hands.progress,0.5)
  assert(!tail.brows&&!tail.head&&tail.returning)
  now+=220
  assert.equal(sample(null,caps,options).hands,null)
  assert.equal(sample(item,caps,options).hands,null)
}

let time = 0
const lock = { origin: 'https://localhost', session: 'example', conversationId: 'example', presenter: 'stock', limit: 20 }
const request = { conversationId: 'example', mode: 'hold' }
const prerequisites = {
  enabled: true, allowlisted: true, authenticated: true, csrf: true, permitted: true,
  configured: true, voiceApproved: true, offlineCapture: true, bounded: true,
}
const sessions = new OfflineSessionRoute(() => time, lock.origin)
const { OfflineReviewStore } = local('lib/avatar-stream/review-store.ts')
const deck = new OfflineReviewStore(lock)
const cardForEdit = deck.propose(lock, { transaction:'turn-one', action:'edit', slide:1, version:1, choice:2 })
const director = new OfflineDirector(deck)
const issue = () => sessions.issue(request, lock, prerequisites).body
const open = body => sessions.open({ type: 'open', v: 1, grant: body.grant }, lock, time, director)
for (const [key, status] of Object.entries({ enabled: 404, csrf: 403, authenticated: 401, permitted: 403, configured: 503, bounded: 503 })) {
  assert.equal(sessions.issue(request, lock, { ...prerequisites, [key]: false }).status, status)
}
assert.equal(sessions.issue({ ...request, voice: 'test' }, lock, prerequisites).status, 403)
assert.equal(sessions.issue(request, { ...lock, origin: 'http://localhost' }, prerequisites).status, 403)
const expired = issue()
time += 30_000
assert.throws(() => open(expired))
const cross = issue()
assert.throws(() => sessions.open({ type: 'open', v: 1, grant: cross.grant }, { ...lock, presenter: 'other' }, time, director))
const body = issue()
const service = open(body)
assert.throws(() => open(body))
assert.equal(sessions.issue(request, lock, prerequisites).status, 409)
assert.equal(sessions.issue(request, { ...lock, session: 'other' }, prerequisites).status, 409)
assert.throws(() => service.begin(1, 'edit', 21))
service.begin(1, 'edit', 20, cardForEdit)
service.input(mediaFrame({ ...scope, epoch: service.epoch, part: 0 }, 0, 0, block))
assert(service.commit('one', false))
assert.equal(service.commit('one', false), false)
assert.throws(() => service.transcript('unknown', null, 0))
assert(service.transcript('one', null, 0))
assert.equal(service.transcript('one', 'duplicate', 0), false)
assert.equal(service.admit('initial', 12), 'ask_director')
assert.throws(() => service.startPart('initial', 1, 0))
const tool = { request: 'edit' }
const ok = { verified: true, version: 1, approved: true, citation: true, text: 'Confirmed' }
assert.throws(() => service.askDirector(tool, { ...ok, verified: false }, 1, true))
assert.throws(() => service.askDirector(tool, { ...ok, approved: false }, 1, true))
assert.throws(() => service.askDirector(tool, ok, 2, true))
assert.throws(() => service.askDirector(tool, ok, 1, false))
assert.throws(() => service.askDirector(tool, ok, 1, true))
assert.equal(director.applied, 0)
assert.equal(deck.snapshot(lock).version, 1)
deck.confirm(lock, cardForEdit)
assert.equal(director.applied, 0)
assert.deepEqual(service.askDirector(tool, ok, 1, true), service.askDirector(tool, ok, 1, true))
assert.equal(director.applied, 1)
assert.equal(deck.snapshot(lock).slides[0].layout,2)
assert.throws(() => service.startPart('initial',1,0))
assert.throws(() => service.startPart('initial',1,1))
assert.throws(() => service.admit('extra', 9))
service.settle('initial', 4)
assert.equal(service.settle('initial', 4), false)
assert.equal(service.admit('continuation', 8), 'speech')
const response = service.startPart('continuation', 1, 0)
response.push(mediaFrame(response.scope, 0, 0, block))
service.settle('continuation', 2)
service.playback({ ...response.scope, type: 'interrupt', heardSamples: 121 })
assert.throws(() => response.push(mediaFrame(response.scope, 1, BLOCK, block)))
assert.equal(service.cancellations.at(-1).truncateMs, 5)
assert.equal(service.cancellations.at(-1).cancel, false)
assert.throws(() => response.push(mediaFrame(response.scope, 1, BLOCK, block)))
assert.throws(() => service.playback({ ...response.scope, type: 'played', heardSamples: 480 }))
assert.throws(() => service.begin(2, 'chat', 1))
service.reconcile(true, BLOCK)
assert.equal(service.confirmed[0].text, null)
assert.equal(service.standardSends, 0)
assert.throws(() => service.playback({ ...response.scope, type: 'played', heardSamples: 121 }))
service.begin(2, 'chat', 8)
service.input(mediaFrame({ epoch: service.epoch, turn: 2, part: 0 }, 0, 0, block))
service.commit('two', false)
assert.equal(service.admit('next', 8), 'speech')
assert.throws(() => service.settle('next', undefined))
assert.throws(() => service.begin(3, 'chat', 1))
assert.equal(sessions.issue(request, lock, prerequisites).status, 503)
const fresh = new OfflineSessionRoute(() => time, lock.origin)
const retry = fresh.issue({ ...request, mode: 'hands_free' }, lock, prerequisites).body
const hands = fresh.open({ type: 'open', v: 1, grant: retry.grant }, lock, time, director)
assert.equal(hands.semanticVad.create_response, false)
hands.begin(1, 'chat', 10)
hands.input(mediaFrame({ ...scope, epoch: hands.epoch, part: 0 }, 0, 0, block))
hands.mute(true)
assert.throws(() => hands.commit('muted', true))
time += 60_000
assert.throws(() => hands.begin(2, 'chat', 1))
// A model discovering a slide question during ordinary conversation cannot
// narrate its own outcome or convert that initial response into an edit.
const mixed = new OfflineSessionRoute(()=>time,lock.origin)
const grant = mixed.issue(request,lock,prerequisites).body
const switched = mixed.open({type:'open',v:1,grant:grant.grant},lock,time,director)
switched.begin(1,'chat',16)
switched.input(mediaFrame({...scope,epoch:switched.epoch,part:0},0,0,block))
switched.commit('casual',false)
assert.equal(switched.admit('direct',8),'speech')
const answer={...ok,version:2,approved:false}
assert.throws(()=>switched.askDirector({request:'question',approved:true},answer,2,true))
assert.throws(()=>switched.startPart('direct',1,0))
assert.throws(()=>switched.askDirector({request:'question'},{...answer,approved:true},2,true))
assert.equal(switched.askDirector({request:'question'},answer,2,true).verified,true)
assert.throws(()=>switched.startPart('direct',1,0))
assert.equal(director.applied,1)
switched.settle('direct',4)
assert.equal(switched.admit('checked',8),'speech')
assert(switched.startPart('checked',1,0))
switched.settle('checked',0)
switched.close()
const deckReview = await reviewHandoff()
console.log(JSON.stringify({ sustainedRest:true,experimentalRefillTested:true,unexpectedHandoff:true, deckReview, prepared, notices, quanta, staleCuts: 30, inputRecovery:true, clockReset:true, grants: true, toolActions: director.applied, network: 0 }))
