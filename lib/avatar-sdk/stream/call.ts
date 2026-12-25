import { createDuplexDevice } from './device'
import { createLivePresenter, type LiveOptions } from './live'
import { mediaFrame, type PartEvent, type Watermark } from './protocol'

/** Host supplies an authenticated, already admitted Router channel. Never a provider URL or secret. */
export interface DuplexPort {
  epoch: number
  subscribe(listener:(event:PartEvent | {type:'closed'})=>void):()=>void
  send(event:ArrayBuffer | Watermark | {type:'mute',epoch:number,turn:1,muted:boolean}):void
  close():void
}

export interface DuplexCallOptions extends Omit<LiveOptions,'device'> {
  context:AudioContext
  microphone:MediaStream
  workletUrl:string
  port:DuplexPort
  signal?:AbortSignal
  onClose?:(reason:'ended'|'interrupted'|'error'|'hidden')=>void
}

/** Start after the user's gesture and an authorized ready handshake. The host owns its tracks. */
export async function startDuplexCall(options:DuplexCallOptions){
  const {context,microphone,workletUrl,port}=options
  const {epoch}=port
  let sending=false,closed=false,sequence=0,first=0
  let animation=0, drain=false, muted=false
  let unsubscribe:(()=>void)|undefined
  let device:Awaited<ReturnType<typeof createDuplexDevice>>|undefined
  let player:ReturnType<typeof createLivePresenter>|undefined
  const listeners=new AbortController()
  let silence:number|undefined, deadline:number|undefined
  let release=0
  function close(reason:'ended'|'interrupted'|'error'|'hidden'){
    if(closed)return
    closed=true
    sending=false
    listeners.abort()
    clearTimeout(deadline)
    cancelAnimationFrame(animation)
    clearInterval(silence)
    try{unsubscribe?.()}catch{}
    try{player?.dispose()}catch{}
    if(!player)options.worker?.terminate()
    try{device?.dispose()}finally{port.close()}
    options.onClose?.(reason)
  }
  function input(pcm:Int16Array){
    if(!sending||closed||muted)return
    try{
      const frame=mediaFrame({epoch,turn:1,part:0},sequence++,first,pcm)
      first+=pcm.length
      port.send(frame)
    }catch{close('error')}
  }
  function tick(){
    if(!player||closed)return
    try{
      const playing=player.tick()
      if(!playing&&drain){
        release ||= performance.now()+460
        if(performance.now()>=release)return close('ended')
      }
      if(!closed)animation=requestAnimationFrame(tick)
    }catch{close('error')}
  }
  try{
    if(options.signal?.aborted)throw Error('Retired call')
    options.signal?.addEventListener('abort',()=>close('ended'),{once:true,signal:listeners.signal})
    if(document.hidden||context.state!=='running'||!microphone.getAudioTracks().some(t=>t.readyState==='live'))
      throw Error('Active visible call required')
    const pendingDevice=await createDuplexDevice(context,microphone,workletUrl,input,listeners.signal)
    if(closed){pendingDevice.dispose();throw Error('Retired call')}
    device=pendingDevice
    if(document.hidden||context.state!=='running'||!microphone.getAudioTracks().some(t=>t.readyState==='live'))throw Error('Lost call focus')
    player=createLivePresenter({...options,device,onWatermark(mark){
      if(!drain || mark.type==='played')port.send(mark)
      options.onWatermark?.(mark)
    }})
    const stream=player.begin(epoch)
    unsubscribe=port.subscribe(event=>{
      if(closed)return
      try{
        if(!(event instanceof ArrayBuffer)&&event.type==='closed'){
          if(!drain)close('error')
          return
        }
        if(!(event instanceof ArrayBuffer)&&event.type==='part_end'){drain=true;sending=false}
        stream.accept(event)
      }catch{close('error')}
    })
    if(closed){unsubscribe();throw Error('Stream ended during setup')}
    sending=!drain
    deadline=window.setTimeout(()=>close('ended'),300000)
    const opts={signal:listeners.signal}
    document.addEventListener('visibilitychange',()=>{if(document.hidden)close('hidden')},opts)
    window.addEventListener('pagehide',()=>close('hidden'),opts)
    context.addEventListener('statechange',()=>{if(context.state!=='running')close('error')},opts)
    for(const track of microphone.getAudioTracks())track.addEventListener('ended',()=>close('ended'),opts)
    animation=requestAnimationFrame(tick)
  }catch{
    close('error')
    throw Error('Duplex call unavailable')
  }
  return {
    mute(value:boolean){
      if(closed||drain||muted===value)return
      muted=value
      device?.mute(value)
      try{
        port.send({type:'mute',muted:value,epoch,turn:1})
        // A muted call still needs an audio clock. Send zero samples only.
        clearInterval(silence)
        if(value)silence=window.setInterval(()=>{
          if(closed||!sending||!muted)return
          try{
            for(let i=0;i<5;i++){
              port.send(mediaFrame({epoch,turn:1,part:0},sequence++,first,new Int16Array(480)))
              first+=480
            }
          }catch{close('error')}
        },100)
      }catch{close('error')}
    },
    setReducedMotion(value:boolean){if(!closed)player?.setReducedMotion(value)},
    interrupt(){close('interrupted')},
    dispose(){close('ended')},
  }
}
