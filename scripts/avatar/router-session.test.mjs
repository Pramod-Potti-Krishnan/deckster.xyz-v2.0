// node --experimental-transform-types --test scripts/avatar/router-session.test.mjs
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
registerHooks({resolve(specifier,ctx,next){
  return next(specifier.startsWith('.') && !specifier.endsWith('.ts') ? specifier+'.ts' : specifier,ctx)
}})
const {attachStudioDuplex}=await import('../../lib/avatar-stream/duplex.ts')
const {mediaFrame}=await import('../../lib/avatar-sdk/stream/protocol.ts')

const origin='wss://router.invalid'
const url=origin+'/v1/studio/voice/realtime'
const session='offline-session-01'
const grant={v:1,socketUrl:url,voiceSession:session,grant:'a'.repeat(43),
  context:JSON.stringify({v:1,role:'speaker',deckTitle:'Test',currentSlide:0,slides:[]})}
const scope={epoch:1,turn:1,part:1}
class Channel extends EventTarget {
  readyState=1
  url=url
  bufferedAmount=0
  sent=[]
  send(data){this.sent.push(data)}
  close(){this.readyState=3}
  emit(data){this.dispatchEvent(new MessageEvent('message',{data:data instanceof ArrayBuffer?data:JSON.stringify(data)}))}
}
function host(){
  const socket=new Channel(), abort=new AbortController()
  const state={ends:0,workers:0,connections:0,failures:[],lock:true,heard:[],aec:true}
  const track=Object.assign(new EventTarget(),{readyState:'live',getSettings:()=>({echoCancellation:state.aec})})
  class Link {
    connect(target){state.connections++;return target}
    disconnect(){state.connections--}
  }
  globalThis.document=Object.assign(new EventTarget(),{hidden:false})
  globalThis.window=Object.assign(new EventTarget(),{setTimeout,setInterval})
  globalThis.requestAnimationFrame=cb=>{state.tick=cb;return 1}
  globalThis.cancelAnimationFrame=()=>{state.tick=undefined}
  globalThis.Worker=class {
    constructor(){state.workers++}
    postMessage(){}
    terminate(){state.workers--}
  }
  globalThis.AudioWorkletNode=class extends Link {
    constructor(){super();state.node=this}
    port={postMessage:data=>{if(data.type==='start')state.generation=data.generation},close(){}}
  }
  const context=Object.assign(new EventTarget(),{
    state:'running',currentTime:0,sampleRate:24000,destination:{},
    audioWorklet:{addModule:async()=>{}},createMediaStreamSource:()=>new Link(),
    createGain:()=>Object.assign(new Link(),{gain:{value:1}}),
  })
  const options={socket,context,signal:abort.signal,microphone:{getAudioTracks:()=>[track]},
    trustedRouterOrigin:origin,grant:{...grant,expiresAt:Date.now()+25000},enabled:true,
    capabilities:{deskRest:true,hands:['present','welcome'],brows:['lift'],head:[]},
    isCurrentLock:()=>state.lock, reducedMotion:false,onEnd:()=>state.ends++,
    onHeardText:(s,n)=>state.heard.push([s,n]),onFailure:code=>state.failures.push(code)}
  function start(){
    const promise=attachStudioDuplex(options)
    assert.deepEqual(JSON.parse(socket.sent[0]),{type:'open',v:1,grant:grant.grant,context:grant.context})
    socket.emit({type:'ready',rateHz:24000,epoch:1})
    return promise
  }
  function cleaned(){
    assert.equal(socket.readyState,3)
    assert.equal(state.ends,1)
    assert.equal(state.workers,0)
    assert.equal(state.connections,0)
    assert.equal(state.tick,undefined)
  }
  return {state,options,socket,abort,context,start,cleaned}
}
test('no first frame without opt-in, active presenter and confirmed echo cancellation',async()=>{
  for(const key of ['enabled','lock','aec']){
    const h=host()
    if(key==='enabled')delete h.options.enabled
    else h.state[key]=false
    await assert.rejects(attachStudioDuplex(h.options),{code:'denied'})
    assert.equal(h.socket.sent.length,0);h.cleaned()
  }
})
test('denial before ready surfaces one safe reason and never starts audio',async()=>{
  const h=host()
  const result=attachStudioDuplex(h.options)
  h.socket.emit({type:'error',code:'limit'})
  await assert.rejects(result,{code:'limit'})
  assert.deepEqual(h.state.failures,['limit'])
  h.cleaned()
})
test('abort while the audio module loads releases worker and never connects a track',async()=>{
  const h=host()
  let resume
  h.context.audioWorklet.addModule=()=>new Promise(r=>resume=r)
  const result=h.start()
  await new Promise(setImmediate)
  h.abort.abort()
  h.cleaned()
  resume()
  await assert.rejects(result)
  h.cleaned()
})
test('one live player survives a deck request, reports only heard words and cleans up on lock loss',async()=>{
  const h=host()
  const call=await h.start()
  h.socket.emit({type:'delegate',id:session+':1',text:'Test'})
  h.socket.emit({type:'text_delta',...scope,seq:0,final:false,text:'First, ',sample:0})
  for(let i=0;i<10;i++)h.socket.emit(mediaFrame(scope,i,i*480,new Int16Array(480).fill(5000)))
  h.socket.emit({type:'text_delta',...scope,seq:1,final:false,text:'later.',sample:4800})
  h.state.node.port.onmessage({data:{type:'render',epoch:1,generation:h.state.generation,
    span:{frame:0,first:0,received:4800,written:4800,done:false,starved:false}}})
  h.context.currentTime=.1
  h.state.tick()
  assert.equal(call.getTimingSignal().getHeardSamples(),2400)
  assert.ok(call.getLevel()>0)
  assert.deepEqual(h.state.heard,[['First,',2400]])
  h.state.lock=false
  h.socket.emit(mediaFrame(scope,10,4800,new Int16Array(480)))
  assert.equal(call.getTimingSignal(),null)
  assert.equal(call.getHumanCallBehavior(),null)
  assert.equal(call.getLevel(),0)
  assert.deepEqual(h.state.failures,['denied'])
  call.dispose()
  h.cleaned()
})
test('active abort, tab hidden, error and normal stop each close exactly once',async()=>{
  for(const how of ['abort','hide','error','dispose']){
    const h=host(), call=await h.start()
    if(how==='abort')h.abort.abort()
    if(how==='hide'){document.hidden=true;document.dispatchEvent(new Event('visibilitychange'))}
    if(how==='error')h.socket.emit({type:'error',code:'reconnect',epoch:1,turn:1})
    if(how==='dispose')call.dispose()
    h.cleaned()
    call.dispose()
    h.cleaned()
  }
})
