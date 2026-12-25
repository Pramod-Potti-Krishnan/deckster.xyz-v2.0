import { nextRenderSequence } from '../render-epoch'
import { RATE, MediaPart, type PartEvent, type Watermark } from './protocol'
import { RollingPlan, type WindowInput, type WindowPlan } from './rolling'
import { LiveBehavior } from './behavior'
import { quietInRing, type UtteranceTimingSignal } from '../timing'
import { readSpeechMouth, FALLBACK_SLIGHT_REST } from '../avatar-mouth-mask'
import { createHumanBehaviorPlaybackSampler, type HumanTierCapabilities } from '../avatar-human-behavior'
import type { PresenterFrame } from '../presenter'

export interface LiveDevice {
  start(epoch:number, bufferMs:number):void
  push(pcm:Int16Array):void
  end():void
  read():{heard:number;running:boolean;finished:boolean}
  stop():void
}
export interface LiveOptions {
  device: LiveDevice
  paint: (frame: PresenterFrame) => void
  tracks?: HumanTierCapabilities
  bufferMs?: number
  reducedMotion?: boolean
  /** Supply a dedicated module worker. The player owns it until disposal. */
  worker?: Worker
  /** Local only. Never add transcript text to the played/interrupt frames. */
  onHeardText?: (text:string, heardSamples:number) => void
  onWatermark?: (mark:Watermark)=>void
}
const standard: HumanTierCapabilities = { head:[], hands:['present','welcome'], brows:['lift'], deskRest:true }

/** One output lane per live session. All motion follows the audible sample, including under backpressure. */
export function createLivePresenter(options:LiveOptions) {
  const {device,paint,tracks=standard,bufferMs=100}=options
  if(!Number.isInteger(bufferMs)||bufferMs<80||bufferMs>150) throw RangeError('Invalid live buffer')
  let epoch=0, disposed=false, reduced=!!options.reducedMotion, worker=options.worker
  const samplePose=createHumanBehaviorPlaybackSampler()
  let active: ReturnType<typeof open> | undefined
  let inFlight=false, queued=false
  function open(part:MediaPart) {
    const behavior=new LiveBehavior(nextRenderSequence()*2+1, tracks)
    const ring=new Float32Array(RATE*2)
    const rolling=new RollingPlan()
    let heard=0, lastSent=0, lastWindow=0, lastVoice=0, base=0, prefix='', text=''
    let memory=FALLBACK_SLIGHT_REST
    let running=false
    const silent=(ms:number)=>quietInRing(ring,part.samples,ms,part.complete)
    function amplitude(ms:number) {
      const first=Math.floor(ms*24)
      if(first<0||first>=part.samples||first<part.samples-ring.length) return 0
      const end=Math.min(first+240,part.samples)
      let power=0
      for(let i=first;i<end;i++)power+=ring[i%ring.length]!**2
      return Math.min(1,Math.sqrt(power/(end-first))*4)
    }
    const signal:UtteranceTimingSignal={
      stream:true, utteranceId:'live-'+part.scope.epoch, frames:[],sampleIntervalMs:10,
      get active(){return running&&active?.part===part},
      get streamComplete(){return part.complete},
      get durationMs(){return Math.ceil(part.samples/24)},
      get degradedMs(){return rolling.degradedMs(heard/24)},
      get speechMode(){return rolling.supports(heard/24)?'aligned':'level'},
      get articulationPlan(){return rolling.snapshot(Math.ceil(part.samples/24))},
      isSilentAt:silent,getHeardSamples:()=>heard,getAmplitudeAt:amplitude,
      streamedText:()=>part.text,mediaTimeSec:()=>heard/RATE,getAudioTimeMs:()=>heard/24,
    }
    function analyze(){
      if(!worker || !part.samples || active?.part!==part) return
      if(inFlight){queued=true;return}
      // Pause boundaries reset dictionary time. The audio and device clocks never reset.
      const first=Math.max(base, Math.floor(heard/240)*240-7680)
      const until=Math.min(part.samples,Math.max(heard,first)+9600)
      if(until-first<240)return
      const pcm=new Float32Array(until-first)
      for(let i=0;i<pcm.length;i++)pcm[i]=ring[(first+i)%ring.length]!
      const request:WindowInput={pcm,offsetMs:(first-base)/24,text,final:part.complete&&until===part.samples}
      const offset=base/24
      lastWindow=until
      inFlight=true
      worker.onmessage=({data}:MessageEvent<WindowPlan>)=>{
        inFlight=false
        if(active?.part===part&&base/24===offset){
          const events=data.events.map(e=>e.kind==='contact'||e.kind==='release'
            ? {...e, atMs:e.atMs+offset,soundFromMs:e.soundFromMs+offset,soundToMs:e.soundToMs+offset}
            : {...e, atMs:e.atMs+offset})
          rolling.merge({...data,from:data.from+offset,to:data.to+offset,events},heard/24)
        }
        if(queued){queued=false;active?.analyze()}
      }
      worker.postMessage(request,[pcm.buffer])
    }
    function accept(event:PartEvent){
      if(event instanceof ArrayBuffer){
        const start=part.samples
        const pcm=part.push(event)
        if(part.samples-heard>ring.length-7680)throw Error('Audio backlog')
        let energy=0
        for(let i=0;i<pcm.length;i++){
          const value=pcm[i]!/32768
          ring[(start+i)%ring.length]=value
          energy+=value*value
        }
        if(energy>pcm.length*10**-4.5)lastVoice=part.samples
        else if(part.samples-lastVoice>=RATE*.5 && start-base>=RATE*.5){
          base=Math.max(0,Math.floor(start/240)*240-480)
          prefix=part.text
          text=''
        }
        device.push(pcm)
        if(part.samples-lastWindow>=960 && (lastVoice>base||text))analyze()
      }else{
        part.control(event)
        if(event.type==='part_end')device.end()
        else text=part.text.startsWith(prefix)?part.text.slice(prefix.length):part.text
        analyze()
      }
    }
    function mark(type:Watermark['type']){
      lastSent=heard
      // The host's transcript observer cannot prevent audio teardown.
      try { options.onHeardText?.(part.heardText(heard),heard) } catch {}
      return {...part.scope,type,heardSamples:heard}
    }
    function read(){
      const state=device.read()
      if(!Number.isSafeInteger(state.heard)||state.heard<heard||state.heard>part.samples)throw Error('Invalid device position')
      heard=state.heard
      running=state.running
      return state
    }
    function tick(){
      const state=read()
      if(state.finished){
        if(!part.complete||heard!==part.samples)throw Error('Truncated audio')
        retire('played')
        return false
      }
      if(heard-lastSent>=RATE*.08)options.onWatermark?.(mark('played'))
      if(active?.part!==part)return false
      if(lastWindow+960<=part.samples && lastWindow<heard+3840 && !inFlight && lastVoice>base)analyze()
      const at=heard/24
      const level=running?amplitude(at):0
      const playback=behavior.sample(at,text,level,reduced)
      const pose=samplePose(playback,tracks,{audible:running,reducedMotion:reduced})
      const mouth=readSpeechMouth(signal,level,at,running,reduced,memory,true)
      memory=mouth.memory
      paint({epoch,positionMs:at,shape:mouth.sample,pose,playback,signal:running&&!reduced?signal:null,reducedMotion:reduced})
      return true
    }
    function clear(){
      running=false
      part.invalidate()
      ring.fill(0)
      rolling.clear()
      text=prefix=''
    }
    return {part,accept,tick,mark,read,clear,analyze}
  }
  function rest(){
    paint({epoch,positionMs:0,signal:null,playback:null,reducedMotion:reduced||disposed,
      shape:{mouth:'closed',previousMouth:'closed',mouthMix:1},
      pose:samplePose(null,tracks,{audible:false,reducedMotion:reduced||disposed})})
  }
  function retire(type:Watermark['type']){
    const previous=active
    if(!previous)return
    active=undefined
    queued=false
    const mark=previous.mark(type)
    previous.clear()
    try{device.stop()}finally{rest()}
    options.onWatermark?.(mark)
  }
  function interrupt(){
    if(!active)return
    try{active.read()}finally{retire('interrupt')}
  }
  if(worker)worker.onerror=()=>{worker?.terminate();worker=undefined;inFlight=queued=false}
  rest()
  return {
    begin(id:number){
      if(disposed||id<=epoch)throw Error('Expired live epoch')
      const part=new MediaPart({epoch:id,turn:1,part:1})
      interrupt()
      epoch=id
      active=open(part)
      try{device.start(id,bufferMs)}catch(error){retire('interrupt');throw error}
      return {accept(event:PartEvent){
        if(active?.part!==part)return false
        try{active.accept(event);return true}catch(error){retire('interrupt');throw error}
      }}
    },
    tick(){
      if(disposed)return false
      if(!active){rest();return false}
      try{return active.tick()}catch(error){retire('interrupt');throw error}
    },
    interrupt,
    setReducedMotion(value:boolean){reduced=value;if(!disposed){if(active)active.tick();else rest()}},
    dispose(){
      if(disposed)return
      disposed=true
      try{interrupt()}finally{worker?.terminate();worker=undefined}
    },
  }
}
