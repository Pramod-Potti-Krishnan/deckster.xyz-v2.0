/**
 * Virtual sample-clock interruption proof. No audio sink, renderer, network,
 * microphone, authorization service or generated speech. Epochs belong only
 * to the in-process protocol double. Output is a numeric receipt.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { local } from './load.mjs'
import { guard } from './resources.mjs'

guard()
const { StreamOutput } = local('lib/avatar-stream/player.ts')
const { OfflineReviewStore } = local('lib/avatar-stream/review-store.ts')
const { OfflineDirector,OfflineSessionRoute } = local('lib/avatar-stream/rehearsal.ts')
const { mediaFrame, BLOCK } = local('lib/avatar-stream/protocol.ts')
const code = readFileSync('public/avatar-stream/pcm.js','utf8')
const rate = 48_000
const quantum = 128
const total = 28_800
const flush = () => new Promise(finish => setImmediate(finish))
const round = n => Math.round(n*1000)/1000
const stages = {
  onset:[0,3,7,12,18,25],
  midWord:[245,255,266,278,289,301],
  gesturePeak:[571,581,592,603,613,622],
  end:[1160,1168,1178,1185,1191,1196],
  queuedTail:[110,240,456,649,804,1062],
}
const scope = {origin:'https://localhost',session:'case',conversationId:'case',presenter:'fixture',limit:100}
const body = {conversationId:'case',mode:'hold'}
const gates = {
  enabled:true,allowlisted:true,authenticated:true,csrf:true,permitted:true,configured:true,
  voiceApproved:true,offlineCapture:true,bounded:true,
}

let clock = 0
let tick, node, hidden, triggerHide, firstPacketDeadline
globalThis.performance = { now:()=>clock }
globalThis.document = {
  get hidden() { return hidden },
  addEventListener(name,fn) { if (name === 'visibilitychange') triggerHide = fn },
}
globalThis.window = {
  setInterval(fn,ms) { assert.equal(ms,10); tick=fn; return 1 },
  clearInterval() { tick=undefined },
  setTimeout(fn,ms) { if (ms===5000) firstPacketDeadline={fn,ms}; if (ms === 10) node.disconnectLater = fn; return 2 },
  clearTimeout() {}, addEventListener() {},
}
globalThis.AudioWorkletNode = class {
  constructor(ctx, name, options) {
    node = this
    this.frames = []
    this.stopDelay = 0
    this.messages = 0
    this.port = {
      postMessage: data => {
        if (data === 'stop' && this.stopDelay) this.stopAt = ctx.frame + this.stopDelay*quantum
        else this.send(data)
      },
      close:()=>{ this.closed=true },
    }
    const adapter = this
    const device = {
      currentFrame:0, sampleRate:rate,
      AudioWorkletProcessor:class {
        port = {
          postMessage(message) {
            adapter.messages++
            adapter.port.onmessage({data:message})
          },
          close() {},
        }
      },
      registerProcessor(id,ctor) { assert.equal(id,name); adapter.output = new ctor(options) },
    }
    this.context = ctx
    this.device = device
    runInNewContext(code,device)
  }
  send(data) { this.output.port.onmessage({data}) }
  connect(target) { return target }
  disconnect() { this.detached=true }

  render() {
    const ctx = this.context
    if (ctx.frame === this.stopAt) this.send('stop')
    this.device.currentFrame = ctx.frame
    const samples = new Float32Array(quantum)
    this.output.process([],[[samples]])
    for (let i=0; i<quantum; i++) {
      const at = ctx.frame+i
      const gain = ctx.rampEnd === undefined ? 1 :
        Math.max(0,Math.min(1,(ctx.rampEnd-at)/(ctx.rampEnd-ctx.rampStart)))
      this.frames.push(samples[i]*gain)
    }
    ctx.frame += quantum
    clock = ctx.currentTime*1000
    if (ctx.frame >= ctx.nextTick) {
      ctx.lastPoll=ctx.frame
      ctx.nextTick += rate/100
      tick?.()
    }
  }
}

function contextFor(lag) {
  return {
    frame:0, sampleRate:rate, state:'running', baseLatency:0, outputLatency:lag/rate, nextTick:rate/100,
    get currentTime() { return this.frame/rate },
    audioWorklet:{ async addModule(path) { assert.equal(path,'/avatar-stream/pcm.js') } },
    createGain() {
      return {
        gain:{
          setValueAtTime:(value,at)=>{ assert.equal(value,1); this.rampStart=Math.round(at*rate) },
          linearRampToValueAtTime:(value,at)=>{ assert.equal(value,0); this.rampEnd=Math.round(at*rate) },
        },
        connect(){},disconnect(){},
      }
    },
  }
}

function connect(limit=100, mode='hold') {
  const router = new OfflineSessionRoute(()=>clock,scope.origin)
  const lock = {...scope,limit}
  const deck = new OfflineReviewStore(lock)
  const director = new OfflineDirector(deck)
  const call = router.issue({...body,mode},lock,gates)
  assert.equal(call.status,200)
  const session = router.open({type:'open',v:1,grant:call.body.grant},lock,clock,director)
  return {router,session,director,deck}
}

function grantTurn(session, turn, amount=5) {
  session.begin(turn,'chat',amount)
  const input = mediaFrame({epoch:session.epoch,turn,part:0},0,0,new Int16Array(BLOCK))
  session.input(input)
  return session.commit('item'+turn,false)
}

function routeChecks() {
  clock=0
  const checks = {}
  const route = new OfflineSessionRoute(()=>clock,scope.origin)
  const redeem = (grant,lock=scope,connected=0) => route.open({type:'open',v:1,grant},lock,connected,new OfflineDirector())
  for (const [name,expected] of Object.entries({
    enabled:404,authenticated:401,csrf:403,allowlisted:403,permitted:403,voiceApproved:403,
    offlineCapture:403,configured:503,bounded:503,
  })) {
    const denial = route.issue(body,scope,{...gates,[name]:false})
    assert.equal(denial.status,expected)
    assert.equal(denial.body,undefined)
  }
  checks.missingPrerequisites = 9
  for (const key of Object.keys(scope)) {
    const offer = route.issue(body,scope,gates)
    assert.equal(offer.cache,'no-store')
    assert.equal(offer.body.expiresAt-clock,30_000)
    const other = {...scope,[key]:key==='limit'?1:'unbound'}
    assert.throws(()=>redeem(offer.body.grant,other,clock))
    assert.throws(()=>redeem(offer.body.grant,scope,clock))
  }
  checks.substitutionAndReplay = 5
  const slow = route.issue(body,scope,gates).body
  clock = 3001
  assert.throws(()=>redeem(slow.grant))
  const expiring = route.issue(body,scope,gates).body
  clock += 30_000
  assert.throws(()=>redeem(expiring.grant,scope,clock))
  const open = route.issue(body,scope,gates).body
  const held = redeem(open.grant,scope,clock-3000)
  assert.equal(held.semanticVad,null)
  assert.equal(route.issue(body,scope,gates).status,409)
  held.close()
  assert.throws(()=>redeem(open.grant,scope,clock))
  checks.singleActive = true
  const {session} = connect(10)
  assert.equal(session.profile.maxOutputTokens,384)
  for (let turn=1;turn<=10;turn++) {
    assert(grantTurn(session,turn,1))
    assert.equal(session.commit('item'+turn,false),false)
    assert.throws(()=>session.begin(turn+1,'chat',1))
    const key = 'response'+turn
    assert.throws(()=>session.admit(key,2))
    assert.equal(session.admit(key,1),'speech')
    const part = session.startPart(key,1,0)
    part.push(mediaFrame(part.scope,0,0,new Int16Array(17)))
    part.control({...part.scope,type:'part_end',totalSamples:17})
    session.playback({...part.scope,type:'played',heardSamples:17})
    assert(session.settle(key,0))
    assert.equal(session.settle(key,0),false)
    session.reconcile(true,17)
  }
  assert.throws(()=>session.begin(11,'chat',1),/limit/u)
  checks.completedTurns = session.confirmed.length
  const {session:ledger} = connect(5)
  grantTurn(ledger,1,4)
  assert(ledger.transcript('item1','',1))
  assert.equal(ledger.transcript('item1','duplicate',1),false)
  assert.equal(ledger.admit('short',4),'speech')
  const item = ledger.startPart('short',1,0)
  item.push(mediaFrame(item.scope,0,0,new Int16Array(21)))
  assert.throws(()=>ledger.playback({...item.scope,type:'played',heardSamples:22}))
  ledger.playback({...item.scope,type:'played',heardSamples:12})
  assert.throws(()=>ledger.playback({...item.scope,type:'played',heardSamples:9}))
  ledger.playback({...item.scope,type:'interrupt',heardSamples:12})
  assert.throws(()=>ledger.reconcile(true,21))
  assert(ledger.settle('short',4))
  ledger.reconcile(true,21)
  assert.throws(()=>ledger.begin(2,'chat',1),/limit/u)
  checks.exactDebitStop = true
  for (const unknown of [undefined,6]) {
    const {session:unsettled,router} = connect(5)
    grantTurn(unsettled,1)
    unsettled.admit('budget',5)
    assert.throws(()=>unsettled.settle('budget',unknown),/limit/u)
    assert.equal(router.issue(body,scope,gates).status,503)
  }
  checks.unknownAndOverLimit = 2
  const {session:hands} = connect(20,'hands_free')
  assert.equal(hands.semanticVad.create_response,false)
  assert.equal(hands.semanticVad.interrupt_response,false)
  const incoming = turn => mediaFrame({epoch:hands.epoch,turn,part:0},0,0,new Int16Array(BLOCK))
  hands.begin(1,'chat',1)
  hands.input(incoming(1))
  hands.mute(true)
  assert.throws(()=>hands.input(incoming(1)))
  assert.throws(()=>hands.commit('abandoned',true))
  assert.throws(()=>hands.begin(2,'chat',1))
  hands.mute(false)
  hands.begin(2,'chat',1)
  hands.input(incoming(2))
  assert.throws(()=>hands.commit('second',false))
  assert(hands.commit('second',true))
  assert.equal(hands.commit('second',true),false)
  checks.muteRecovery = true
  for (const period of [60_000,300_000]) {
    const {session:timed} = connect()
    const origin = clock
    if (period===300_000) {
      for (let turn=1; turn<=6; turn++) {
        clock=origin+turn*49000
        timed.begin(turn,'chat',1)
        timed.mute(true)
        timed.mute(false)
      }
    }
    clock=origin+period
    assert.throws(()=>timed.begin(period===60_000?1:7,'chat',1),/reconnect/u)
  }
  checks.idleAndCallCutoff = true
  for (const intent of ['slide','decision','create','edit']) {
    const {session:policy,director,deck}=connect(20)
    const card = intent === 'slide' ? undefined : deck.propose(scope,{
      transaction:'policy-'+intent, action:intent, version:1, slide:1, choice:2,
    })
    if (card) deck.confirm(scope,card)
    policy.begin(1,intent,20,card)
    policy.input(mediaFrame({epoch:policy.epoch,turn:1,part:0},0,0,new Int16Array(BLOCK)))
    policy.commit('decision',false)
    assert.equal(policy.admit('question',8),'ask_director')
    assert.throws(()=>policy.startPart('question',1,0))
    const verified = {verified:true,version:1,approved:true,citation:true,text:'fixture'}
    const ask = (result,allowed=true) => policy.askDirector({request:'review'},result,1,allowed)
    assert.throws(()=>ask({...verified,citation:false}))
    assert.throws(()=>ask({...verified,version:2}))
    assert.throws(()=>ask({...verified,verified:false}))
    assert.throws(()=>ask(verified,false))
    if (intent!=='slide') assert.throws(()=>ask({...verified,approved:false}))
    assert.equal(director.applied,0)
    const first = ask(verified)
    assert.equal(first,ask({...verified,text:'different retry'}))
    assert.equal(director.applied,Number(intent!=='slide'))
    policy.settle('question',5)
    assert.equal(policy.admit('continue',8),'speech')
    assert.throws(()=>policy.startPart('continue',1,1))
    policy.settle('continue',0)
    assert.throws(()=>policy.admit('third',1))
    policy.close()
  }
  checks.verifiedHandoffs = 4
  for (const actual of [undefined,2]) {
    const {session:transcribing,router} = connect(5)
    grantTurn(transcribing,1,4)
    assert.throws(()=>transcribing.transcript('item1',null,actual),/limit/u)
    assert.equal(router.issue(body,scope,gates).status,503)
  }
  checks.transcriptionDebt = 2
  const {session:failed,router} = connect()
  grantTurn(failed,1)
  failed.admit('part',4)
  const audio = failed.startPart('part',1,0)
  audio.push(mediaFrame(audio.scope,0,0,new Int16Array(BLOCK)))
  failed.settle('part',1)
  failed.playback({...audio.scope,type:'interrupt',heardSamples:31})
  failed.reconcile(false,BLOCK)
  assert.throws(()=>failed.begin(2,'chat',1),/reconnect/u)
  assert.equal(failed.confirmed.length,0)
  assert.equal(router.issue(body,scope,gates).status,200)
  checks.failedReconciliationResets = true
  return checks
}

async function cut(stage,requestedMs,repeat) {
  clock=0
  const lag = [0,1,2,4,8,12][repeat]*quantum
  const delivery = [0,1,2,3,4,9][repeat]
  const ctx=contextFor(lag)
  const {session,director,deck} = connect()
  const ticket = deck.propose(scope,{transaction:'cut',action:'edit',version:1,slide:1,choice:2})
  deck.confirm(scope,ticket)
  session.begin(1,'edit',20,ticket)
  session.input(mediaFrame({epoch:session.epoch,turn:1,part:0},0,0,new Int16Array(BLOCK)))
  assert(session.commit('fixture',false))
  assert.equal(session.admit('handoff',8),'ask_director')
  assert.throws(()=>session.startPart('handoff',1,0))
  const verified = { verified:true,version:1,approved:true,citation:true,text:'fixture' }
  const action = () => session.askDirector({request:'fixture'},verified,1,true)
  assert.deepEqual(action(),action())
  assert.equal(director.applied,1)
  session.settle('handoff',4)
  assert.equal(session.admit('voice',8),'speech')
  const part = session.startPart('voice',1,0)
  const queued = stage === 'queuedTail'
  const marks = []
  let release, aborted=0, failed=0, confirmed=0, ended=0, started=0, abandoned=0
  const receipt = []
  const source = async function* (address,signal) {
    assert.deepEqual(address,part.scope)
    signal.addEventListener('abort',()=>{ aborted++ },{once:true})
    const text = {...address,type:'text_delta',text:'unconfirmed fixture',seq:0,final:false}
    part.control(text)
    yield text
    const size = queued ? total : Math.min(total, Math.ceil((requestedMs+250)/20)*BLOCK)
    for (let first=0;first<size;first+=BLOCK) {
      // Nonzero integer counters permit direct inspection of stale samples.
      const counters = Int16Array.from({length:BLOCK},(_,i)=>1800 + (first+i)%127)
      const frame = mediaFrame(address,first/BLOCK,first,counters)
      part.push(frame)
      yield frame
    }
    const final = {...address,type:'text_delta',text:'complete fixture',seq:1,final:true}
    if (queued) {
      part.control(final)
      yield final
      const end = {...address,type:'part_end',totalSamples:total}
      part.control(end)
      yield end
      session.settle('voice',3)
    } else {
      await new Promise(done=>{release=done})
      abandoned++
      yield final
    }
  }
  const compiler = { postMessage(){}, terminate(){this.dead=true} }
  const owner = new StreamOutput(ctx,{
    turn:1,part:1,source,compiler,
    onWatermark(mark) {
      session.playback(mark)
      marks.push(mark)
      receipt.push(ctx.frame)
    },
    onText(){confirmed++}, onStart(){started++}, onEnd(){ended++}, onError(){failed++},
  },session.epoch,80,()=>{})
  const run=owner.play(new Blob())
  await flush()
  const expected = requestedMs*rate/1000
  while (ctx.frame-lag < expected) {
    node.render()
    await Promise.resolve()
  }
  // Put a plan and caption into the worker queue immediately before the cut.
  const data={ from:0, to:part.samples/24, degraded:false, confidence:.2,
    events:[{kind:'rest',atMs:0,blendMs:0,shape:'closed'}] }
  compiler.onmessage({data})
  assert(owner.signal.articulationPlan)
  const cutAt=ctx.frame
  const audibleFrame = Math.max(0,cutAt-lag)
  const expectedHeard = audibleFrame/2
  const previousTick=tick
  const oldCount=node.messages
  node.stopDelay = delivery
  const beforeStart=started
  assert.equal(beforeStart,Number(ctx.lastPoll>lag))
  owner.stop()
  owner.stop()
  assert.equal(aborted,1)
  assert.equal(owner.signal.active,false)
  assert.equal(owner.signal.articulationPlan,undefined)
  assert.equal(owner.signal.streamedText(),'')
  assert.equal(owner.signal.getAmplitudeAt(requestedMs),0)
  assert.equal(compiler.dead,true)
  assert.equal(node.closed,true)
  assert.equal(marks.at(-1).type,'interrupt')
  const heard=marks.at(-1).heardSamples
  assert(Math.abs(expectedHeard-heard)<=1)
  assert(heard<part.samples)
  assert.equal(receipt.at(-1),cutAt)
  const gaps = marks.slice(0,-1).map((mark,index)=>mark.heardSamples-(marks[index-1]?.heardSamples??0))
  // Count progress using both the device and the heard-sample clock. Include
  // the interval to the final interrupt, which can be shorter than a poll.
  const fractions = marks.map((mark,index) =>
    Math.abs(mark.heardSamples - Math.max(0,receipt[index]-lag)/2))
  const receipts = receipt.map((frame,index) =>
    frame - (receipt[index-1] ?? Math.min(lag,frame)))
  const finalGap = heard - (marks.at(-2)?.heardSamples ?? 0)
  assert(fractions.every(error => error<=1))
  assert(gaps.every(gap=>gap>=2000 && gap<=2400))
  assert(finalGap>=0 && finalGap<=2400)
  assert(receipts.every(frames=>frames*1000<=100*rate))
  assert(marks.every((mark,i)=>!i || mark.heardSamples>=marks[i-1].heardSamples))
  const cancellation = session.cancellations[0]
  assert.deepEqual(cancellation,{cancel:!queued,truncateMs:Math.floor(heard/24),contentIndex:0})
  assert.equal(session.cancellations.length,1)
  assert.throws(()=>session.playback(marks.at(-1)))
  assert.throws(()=>session.begin(2,'chat',1))
  assert.throws(()=>part.push(mediaFrame(part.scope,part.samples/BLOCK,part.samples,new Int16Array(BLOCK))))
  assert.throws(()=>part.control({...part.scope,type:'text_delta',seq:1,text:'late',final:true}))
  if (!queued) {
    assert.throws(()=>session.reconcile(true,part.samples))
    session.settle('voice',3)
    assert.equal(session.settle('voice',3),false)
    release()
  }
  await run
  assert.equal(abandoned,queued?0:1)
  compiler.onmessage({data})
  previousTick()
  for (let i=0;i<20;i++) node.render()
  node.disconnectLater()
  const lateOutput = node.frames.slice(audibleFrame)
  const last = lateOutput.findLastIndex(value=>value!==0)
  const silenceMs = (last+1)*1000/rate
  assert.equal(ctx.rampEnd-ctx.rampStart,288)
  assert.equal(ctx.rampStart,cutAt)
  const modelFrames = lag+Math.min(delivery*quantum,288,total*2-cutAt)
  assert(last+1<=modelFrames)
  assert(last+2>=modelFrames)
  assert(lateOutput.slice(lag+288).every(value=>value===0))
  assert(!node.messages || delivery || node.messages===oldCount)
  assert.equal(owner.signal.getHeardSamples(),heard)
  assert.equal(owner.signal.articulationPlan,undefined)
  assert.equal(owner.signal.streamedText(),'')
  assert.equal(marks.filter(mark=>mark.type==='interrupt').length,1)
  assert.equal(marks.at(-1).type,'interrupt')
  assert.equal(confirmed+failed+ended,0)
  assert.equal(started,beforeStart)
  session.reconcile(true,part.samples)
  assert.deepEqual(session.confirmed,[{turn:1,samples:heard,text:null,interrupted:true}])
  assert.equal(session.standardSends,0)
  assert.equal(director.applied,1)
  assert(grantTurn(session,2))
  assert.throws(()=>session.playback(marks.at(-1)))
  session.close()
  return {
    stage,requestedMs,startsBeforeStop:beforeStart,staleStarts:started-beforeStart,modeledOutputLagMs:round(lag*1000/rate),stopDelayQuanta:delivery,
    deviceSamples:expectedHeard,reportedSamples:heard,submittedSamples:part.samples,
    truncationMs:cancellation.truncateMs, pendingCancelled:cancellation.cancel,
    periodicMarks:gaps.length,maximumProgressGapMs:round(Math.max(finalGap,...gaps)/24),
    maximumDispatchGapMs:round(Math.max(...receipts)*1000/rate),
    maximumCursorErrorSamples:Math.max(...fractions),
    localStopMs:round(silenceMs),postStopFrames:Math.max(0,last+1-lag),belowModelByFrames:modelFrames-last-1,finalWatermarkDelayMs:0,
  }
}

async function starvation(kind) {
  clock=0
  hidden=false
  const events=[]
  let unblock
  const source = async function* (address) {
    if (kind==='underrun') {
      for (let j=0;j<10;j++) yield mediaFrame(address,j,j*BLOCK,new Int16Array(BLOCK))
    }
    await new Promise(done=>{unblock=done})
  }
  const compiler = { postMessage(){}, terminate(){} }
  const ctx=contextFor(0)
  const player = new StreamOutput(ctx,{
    turn:1,part:1,source,compiler,
    onStart(){},onEnd(){assert.fail('unexpected end')},
    onError(){events.push('error')},
    measure(key){if (key==='reconnect') events.push('reconnect')},
    onWatermark(mark){if(mark.type==='interrupt') events.push('interrupt')},
  },1,80,()=>{})
  const playing=player.play(new Blob())
  await flush()
  assert.equal(typeof unblock,'function')
  if (kind==='firstPacket') {
    assert.equal(firstPacketDeadline.ms,5000)
    clock=firstPacketDeadline.ms
    firstPacketDeadline.fn()
  } else if (kind==='hidden') {
    hidden=true
    triggerHide()
    hidden=false
  } else {
    for (let n=0;n<90;n++) { node.render(); await Promise.resolve() }
    assert.equal(player.signal.active,false)
    const frozen=player.signal.getHeardSamples()
    // The interpolator keeps its unpaired tail until its neighbor arrives.
    assert(frozen===4799 || frozen===4800)
    clock=699
    tick()
    assert.deepEqual(events,[])
    assert.equal(player.signal.getHeardSamples(),frozen)
    // Last progress occurs at the 200 ms device tick.
    clock=701
    tick()
  }
  assert.deepEqual(events,['interrupt','reconnect','error'])
  unblock()
  await playing
  assert.equal(player.signal.active,false)
  return { kind, interrupted:true, reconnect:true, sourceRetries:0 }
}

function summary(rows) {
  const values=rows.map(row=>row.localStopMs).sort((a,b)=>a-b)
  const pick=fraction=>values[Math.ceil(fraction*values.length)-1]
  return {cases:values.length,p50Ms:pick(.50),p95Ms:pick(.95),worstMs:Math.max(...values)}
}
const controls = routeChecks()
const faults=[]
for (const kind of ['firstPacket','underrun','hidden']) faults.push(await starvation(kind))
const rows=[]
for (const [stage,targets] of Object.entries(stages)) {
  guard()
  for (const [index,milliseconds] of targets.entries()) rows.push(await cut(stage,milliseconds,index))
}
assert.equal(rows.length,30)
const timing=summary(rows)
assert(timing.p95Ms<=100)
guard()
process.stdout.write(JSON.stringify({
  schema:1,kind:'offline-interruption',wallTimeOrigin:'virtual output frame at local stop',
  pcmRate:24000,deviceRate:rate,quantum,intervalWatchdogMs:10,scheduledRampMs:6,
  data:'integer counter fixture', serviceCalls:0,
  timing, byStage:Object.entries(stages).map(([stage])=>({stage,...summary(rows.filter(row=>row.stage===stage))})),
  adversarial:{
    activeCancels:rows.filter(row=>row.pendingCancelled).length,
    settledTruncations:rows.filter(row=>!row.pendingCancelled).length,
    staleStarts:rows.reduce((sum,row)=>sum+row.staleStarts,0),
    maximumMarkErrorSamples:Math.max(...rows.map(row=>Math.abs(row.deviceSamples-row.reportedSamples))),
    periodicMarks:rows.reduce((n,row)=>n+row.periodicMarks,0),
    maximumProgressGapMs:Math.max(...rows.map(row=>row.maximumProgressGapMs)),
    maximumDispatchGapMs:Math.max(...rows.map(row=>row.maximumDispatchGapMs)),
    maximumCursorErrorSamples:Math.max(...rows.map(row=>row.maximumCursorErrorSamples)),
    stopWatermarks:rows.length, staleAudioRejected:rows.length, staleTextRejected:rows.length,
    stalePlansRejected:rows.length, reconciliationBlocks:rows.length, repeatedDirectorCalls:rows.length,
    duplicateActions:0, interruptedTextConfirmed:0, lateSourceCallbacks:rows.filter(row=>row.pendingCancelled).length,
  },
  hardwareClock:false, speechOnsetDetectionMs:null, firstClosedLipsMs:null, handsAtRestMs:null,
  castFrames:0, syntheticCueLandmarks:true, controls, faults, rows,
})+'\n')
