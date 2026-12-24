import { OfflineDirector, OfflineSessionRoute, type OfflineRouter } from '@/lib/avatar-stream/rehearsal'
import { BLOCK, mediaFrame, RATE, simulateOutput, type MediaPart, type SimulatedSource, type Watermark } from '@/lib/avatar-stream/protocol'
import { sessionGrant } from '@/lib/server/avatar-voice-session'
import { pinPreference } from '@/lib/avatar-stock-preferences'
import { mixToMono, resampleLinear } from '@/lib/studio-voice-call-ui'
import type { VoiceMic } from '@/lib/studio-voice-call-controller'

export const prompts=[
  {question:'Which page would you keep?',line:11,kind:'chat'},
  {question:'How could we show all three sites?',line:10,kind:'chat'},
  {question:'How did revenue compare with plan?',line:1,kind:'slide'},
  {question:'What does the first chart show?',line:5,kind:'slide'},
] as const
type Prompt=typeof prompts[number]
type Actor={id:string; name:string}
type Recording=(voice:string,line:number,signal?:AbortSignal)=>Promise<Blob>
const prerequisites={enabled:true,allowlisted:true,authenticated:true,csrf:true,permitted:true,configured:true,voiceApproved:true,offlineCapture:true,bounded:true}
async function pcm(blob:Blob){
  const context=new OfflineAudioContext(1,1,RATE)
  const b=await context.decodeAudioData(await blob.arrayBuffer())
  const data=resampleLinear(mixToMono(Array.from({length:b.numberOfChannels},(_,i)=>b.getChannelData(i))),b.sampleRate,RATE)
  return Int16Array.from(data,s=>Math.max(-32768,Math.min(32767,Math.round(s*32768))))
}

/** Test-only in-memory Router. No real capture, browser grant endpoint or external transport.
 * The recorded microphone provides the sound envelope. Its scripted transcript is a QA boundary.
 * Each question receives exactly one item. The deck path must also obtain a verified result. */
export class GuidedCall {
  readonly proof={grants:0,commits:0,director:0,admitted:0,complete:0,cancelled:0,confirmed:0,standardSends:0,failures:0}
  private router?:OfflineRouter
  private turn=0
  private part?:MediaPart
  private output?:Watermark
  private response=''
  private settled=false
  private choice:Prompt=prompts[0]
  private voice=''
  private route=new OfflineSessionRoute(Date.now,location.origin)
  private director=new OfflineDirector()
  constructor(private automatic:boolean,private audio:Recording,private lines:Map<number,string>){}
  next(){return prompts[this.turn%prompts.length]!}
  current(){return this.choice}
  async open(chat:string,actor:Actor):Promise<VoiceMic>{
    const mode=this.automatic?'hands_free':'hold'
    const origin=location.origin
    const session=crypto.randomUUID()
    const binding={origin,session,conversationId:chat,presenter:actor.id,limit:1000}
    const voice=pinPreference(chat,actor.id)?.voice
    if(!voice||!['ava','andrew','alloy'].includes(voice))throw Error('Recording missing')
    this.voice=voice
    const body={conversationId:chat,mode} as const
    // This server-side request double is never fetched. Browser Request strips
    // Origin and Sec-Fetch-* on construction because the user agent owns them.
    const request={
      url:origin+'/api/studio/voice/realtime/session',method:'POST',
      headers:new Headers({origin,'sec-fetch-site':'same-origin','content-type':'application/json'}),
      body:new Blob([JSON.stringify(body)]).stream(),
    } as Request
    const res=await sessionGrant(request,{
      enabled:true,origin,now:Date.now,socketUrl:'wss://localhost/v1/studio/voice/realtime',
      authenticate:async()=>({owner:'offline-fixture',session}),csrf:()=>true,
      resolve:async(identity,key)=>key===chat&&identity.session===session?{presenter:actor.id,allowed:true,active:false,costLimit:binding.limit,approvedStockVoice:voice}:null,
      issue:async()=>{
        const ticket=this.route.issue(body,binding,prerequisites)
        if(ticket.status!==200||!('body' in ticket))return {status:503 as const}
        return {status:200 as const,value:ticket.body}
      }
    })
    if(!res.ok)throw Error('Fixture grant unavailable')
    const {grant}=await res.json()
    const router=this.router=this.route.open({type:'open',v:1,grant},binding,Date.now(),this.director)
    this.proof.grants++
    this.turn=0
    const blob=await this.audio('ava',6).catch(error=>{router.close();throw error})
    const input=await pcm(blob).catch(error=>{router.close();throw error})
    return {
      level:()=>0,
      record:()=>{
        this.choice=this.next()
        const turn=++this.turn
        const scope={turn,epoch:router.epoch,part:0}
        router.begin(turn,this.choice.kind,80)
        let count=0,offset=0,done=false
        const send=()=>{
          if(done||offset>=input.length)return
          const block=input.subarray(offset,offset+BLOCK)
          router.input(mediaFrame(scope,count++,offset,block))
          offset+=block.length
        }
        send()
        const timer=window.setInterval(send,20)
        const clear=()=>{done=true;window.clearInterval(timer)}
        return {
          cancel(){clear();router.mute(true);router.mute(false)},
          stop:async()=>{
            clear()
            if(offset<24*300){
              router.mute(true);router.mute(false)
              return {blob,durationMs:0,peak:0}
            }
            const key='input-'+turn
            if(!router.commit(key,this.automatic))throw Error('duplicate')
            this.proof.commits++
            router.transcript(key,this.choice.question,0)
            return {blob,durationMs:offset/24,peak:.38}
          }
        }
      },
      setMuted:value=>router.mute(value),
      close:()=>{router.close();if(this.router===router)this.router=undefined;this.part=undefined;this.output=undefined}
    }
  }
  source=(text:string):SimulatedSource=>async function* (this:GuidedCall,scope:MediaPart['scope'],signal:AbortSignal){
    const router=this.router
    if(!router||text.trim()!==this.lines.get(this.choice.line)?.trim())throw Error('unexpected answer')
    const turn=this.turn
    if(this.choice.kind==='slide'){
      const tool='query-'+turn
      if(router.admit(tool,10)!=='ask_director')throw Error('ownership')
      router.askDirector({request:this.choice.question},{text,approved:false,verified:true,version:1,citation:true},1,true)
      router.settle(tool,0)
      this.proof.director++
    }
    const id=this.response='answer-'+turn
    if(router.admit(id,60)!=='speech')throw Error('ownership')
    this.proof.admitted++
    this.settled=false
    const part=this.part=router.startPart(id,scope.part,0)
    this.output={...scope,type:'played',heardSamples:0}
    const recording=await this.audio(this.voice,this.choice.line,signal)
    const samples=await pcm(recording)
    // Router and local player have independent cancellation epochs. Re-envelope
    // each packet at that boundary, leaving sequence and sample numbers intact.
    for await (const frame of simulateOutput(part.scope,samples,text,signal,{burst:56})){
      if(signal.aborted||this.part!==part)return
      if(frame instanceof ArrayBuffer){
        const pcmBlock=part.push(frame)
        const view=new DataView(frame)
        yield mediaFrame(scope,view.getUint32(12,true),view.getUint32(16,true),pcmBlock)
      }else{
        part.control(frame)
        if(frame.type==='part_end'){router.settle(id,0);this.settled=true}
        yield {...frame,...scope}
      }
    }
  }.bind(this)
  mark=(mark:Watermark)=>{
    const router=this.router, part=this.part, expected=this.output
    if(!router||!part||!expected||mark.epoch!==expected.epoch||mark.turn!==expected.turn||mark.part!==expected.part)return
    try{
      router.playback({...mark,...part.scope})
      if(mark.type!=='interrupt'&&(!part.complete||mark.heardSamples!==part.samples))return
      if(!this.settled)router.settle(this.response,0)
      router.reconcile(true,part.samples)
      if(mark.type==='interrupt')this.proof.cancelled++
      else this.proof.complete++
      if(router.confirmed.at(-1)?.text)this.proof.confirmed++
      this.part=undefined;this.output=undefined
    }catch{this.proof.failures++;router.close()}
  }
}
