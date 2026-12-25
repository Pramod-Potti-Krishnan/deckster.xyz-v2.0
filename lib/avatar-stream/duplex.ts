import {startDuplexCall} from '../avatar-sdk/stream/call'
import {waitForDuplexPort} from '../avatar-sdk/stream/port'
import type {PresenterFrame} from '../avatar-sdk/presenter'
import type {HumanTierCapabilities} from '../avatar-sdk/avatar-human-behavior'

/** Host must own the active call, hold the sole speech lease and release its mic on close.
 * No automatic fallback after audio has been sent. No permission requests or provider keys here.
 */
export async function attachStudioDuplex(options:{
  socket:WebSocket
  grant:{v:1;socketUrl:string;grant:string;expiresAt:number}
  trustedRouterOrigin:string
  context:AudioContext
  microphone:MediaStream
  capabilities:HumanTierCapabilities
  reducedMotion:boolean
  isCurrentLock:()=>boolean
  signal:AbortSignal
  onEnd:()=>void
}){
  const {socket,grant,context,microphone,signal}=options
  let current:PresenterFrame|undefined
  let finished=false
  function finish(){
    if(finished)return
    finished=true
    current=undefined
    socket.close()
    options.onEnd()
  }
  try{
    const url=new URL(socket.url)
    const ttl=grant.expiresAt-Date.now()
    if(signal.aborted||!options.isCurrentLock()||socket.readyState!==1||grant.v!==1||
      !Number.isSafeInteger(ttl)||ttl<=0||ttl>30000||!/^[-a-zA-Z0-9_]{32,256}$/.test(grant.grant)||
      url.protocol!=='wss:'||url.username||url.password||url.search||url.hash||
      url.origin!==options.trustedRouterOrigin||url.href!==grant.socketUrl||
      url.pathname!=='/v1/studio/voice/realtime')throw Error('Invalid admission')
    const ready=waitForDuplexPort(socket,signal)
    socket.send(JSON.stringify({type:'open',v:1,grant:grant.grant}))
    const port=await ready
    if(signal.aborted||!options.isCurrentLock())throw Error('Retired call')
    const call=await startDuplexCall({
      port,context,microphone,tracks:options.capabilities,reducedMotion:options.reducedMotion,
      worker:new Worker(new URL('./compiler.worker.ts',import.meta.url),{type:'module'}),
      workletUrl:'/avatar-stream/duplex.js',bufferMs:100,
      paint(frame){
        if(!finished&&!options.isCurrentLock())throw Error('Retired call')
        current=frame
      },
      onClose:finish,
    })
    return {
      ...call,
      getTimingSignal:()=>current?.signal??null,
      getLevel:()=>current?.signal?.getAmplitudeAt(current.positionMs)??0,
      getHumanCallBehavior:()=>current?.playback??null,
    }
  }catch{
    finish()
    throw Error('Live session unavailable')
  }
}
