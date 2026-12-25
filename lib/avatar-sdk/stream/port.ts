import type { DuplexPort } from './call'
import type { PartEvent } from './protocol'

/** Connected, app-authenticated Router channel. No endpoint or credentials in the SDK. */
export interface AdmittedChannel extends EventTarget {
  binaryType:string
  readonly readyState:number
  readonly bufferedAmount:number
  send(data:string|ArrayBuffer):void
  close():void
}

/** Attach before sending the host's one-use grant. Readiness must come from the trusted Router. */
export function waitForDuplexPort(channel:AdmittedChannel,signal?:AbortSignal):Promise<DuplexPort>{
  return new Promise((resolve,reject)=>{
    let epoch=0,closed=false,queuedBytes=0,subscribed=false
    let receiver:Parameters<DuplexPort['subscribe']>[0]|undefined
    const pending:PartEvent[]=[]
    const owner=new AbortController()
    const opts={signal:owner.signal}
    const deadline=setTimeout(fail,5000)
    function close(){
      if(closed)return
      closed=true
      clearTimeout(deadline)
      owner.abort()
      pending.length=0
      receiver=undefined
      channel.close()
    }
    function fail(){
      if(closed)return
      const notify=receiver
      close()
      if(!epoch)reject(Error('Router unavailable'))
      else notify?.({type:'closed'})
    }
    if(signal?.aborted||channel.readyState!==1){fail();return}
    channel.binaryType='arraybuffer'
    signal?.addEventListener('abort',fail,opts)
    channel.addEventListener('error',fail,opts)
    channel.addEventListener('close',fail,opts)
    channel.addEventListener('message',raw=>{
      try{
        const data=(raw as MessageEvent).data
        const binary=data instanceof ArrayBuffer
        if(binary ? data.byteLength>984 : typeof data!=='string'||data.length>16384)throw Error()
        const event=binary?data:JSON.parse(data)
        if(!epoch){
          if(event?.type!=='ready'||event.rateHz!==24000||!Number.isInteger(event.epoch)||
             event.epoch<1||event.epoch>0xffffffff)throw Error()
          epoch=event.epoch
          resolve({
            epoch,
            subscribe(listener){
              if(subscribed||closed)throw Error('Router channel unavailable')
              subscribed=true
              clearTimeout(deadline)
              receiver=listener
              for(const item of pending){if(closed)break;listener(item)}
              pending.length=0
              return ()=>{receiver=undefined}
            },
            send(value){
              if(closed||channel.readyState!==1||channel.bufferedAmount>65536)throw Error('Router stalled')
              channel.send(value instanceof ArrayBuffer?value:JSON.stringify(value))
            },
            close,
          })
          return
        }
        if(!binary&&event?.type!=='text_delta'&&event?.type!=='part_end')throw Error()
        if(receiver)receiver(event)
        else{
          queuedBytes+=binary?data.byteLength:data.length*2
          if(subscribed||queuedBytes>65536||pending.length>=128)throw Error()
          pending.push(event)
        }
      }catch{fail()}
    },opts)
  })
}
