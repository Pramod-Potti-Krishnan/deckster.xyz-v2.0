import React, { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CompanionPlayer, type CompanionPlayerProps } from '@/components/builder/voice-call/companion-player'
import { assetRoot, loadCastSource, type CastSource } from '@/lib/avatar-cast'
import { SCENE_REVISION, sceneCamera, sceneRigs } from '@/lib/avatar-scene'
import { mayaVideoCallPack } from '@/lib/avatar-pilot-call'
import { isHumanCallId } from '@/lib/studio-human-call'
import { browserVoiceEnv } from '@/lib/studio-voice-call-browser'
import type { VoicePlayer } from '@/lib/studio-voice-call-controller'
import type { ArticulationEventV2 } from '@/lib/avatar-speech-shapes'

type Tier = 'motion' | 'face'
type Case = { id: string; tier: Tier; voice: 'ava' | 'andrew' | 'alloy'; lineIndex: number }
type Row = { lineIndex: number; text: string }
type Paint = { sampledMs?: number; blend?: number; dominant?: string; quiet?: boolean; mediaMs: number; wallMs: number; mouth: string; raster: number | null; amplitude: number; mode:string; heardSamples:number|null }
type Recordings = Map<number, string>
const query = new URLSearchParams(location.search)
const replaySource = query.get('source') === 'stream' ? 'stream' : 'prepared'
const controlMode = query.get('controls') === '1'
const mutant = query.get('mutant') || 'none'
const workerDurations:number[] = []
const acousticCache = new Map<string,{rms:number[];durationMs:number}>()
const shapes = new Set(['closed','slight','ah','ee','oh','oo','fv','mbp'])
const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
async function until(predicate: () => boolean, ms: number, code: string) {
  const deadline = performance.now() + ms
  while (!predicate()) { if (performance.now() > deadline) throw new Error(code); await wait(20) }
}
// Observe the actual production worker, retaining only durations and outcome.
const NativeWorker = window.Worker
let worker = { sent: 0, received: 0, failed: false, started: 0, elapsedMs: -1 }
window.Worker = class extends NativeWorker {
  constructor(url: string | URL, options?: WorkerOptions) {
    super(url, options)
    this.addEventListener('error', () => { worker.failed = true })
    this.addEventListener('message', () => { worker.received++; worker.elapsedMs = performance.now() - worker.started; workerDurations.push(worker.elapsedMs) })
  }
  postMessage(message: unknown, transferOrOptions?: Transferable[] | StructuredSerializeOptions): void {
    if (message && typeof message === 'object' && 'pcm' in message) { worker.sent++; worker.started = performance.now() }
    super.postMessage(message, transferOrOptions as StructuredSerializeOptions)
  }
}

async function acoustic(blob:Blob, sha:string) {
  const cached=acousticCache.get(sha); if(cached)return cached
  const context=new AudioContext()
  try {
    const decoded=await context.decodeAudioData(await blob.arrayBuffer())
    const channels=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i))
    const pcm=new Float32Array(decoded.length)
    for (const channel of channels) for(let i=0;i<pcm.length;i++)pcm[i]+=channel[i]/channels.length
    const rms:number[]=[], rate=decoded.sampleRate, half=Math.floor(.02*rate)
    for(let k=0;k*.01<pcm.length/rate;k++) {
      const center=Math.floor(k*.01*rate),lo=Math.max(0,center-half),hi=Math.min(pcm.length,center+half)
      let power=0;for(let i=lo;i<hi;i++)power+=pcm[i]*pcm[i]
      rms.push(hi>lo?Math.sqrt(power/(hi-lo)):0)
    }
    const result={rms,durationMs:pcm.length/rate*1000};acousticCache.set(sha,result);return result
  } finally {await context.close()}
}
function frozenAcousticScore(frames:Paint[], audio:{rms:number[];durationMs:number}) {
  const openness:Record<string,number>={closed:0,mbp:0,slight:.3,fv:.3,ah:1,ee:1,oh:1,oo:1}
  const sampled:string[]=[];let fi=0, unknown=0, silent=0,closed=0,run=-1,pauseViolations=0
  for(let i=0;i<audio.rms.length;i++) {
    const t=i*10
    while(fi+1<frames.length&&frames[fi+1].mediaMs<=t)fi++
    const shape=frames.length && t>=frames[0].mediaMs ? frames[fi].mouth : 'unknown';sampled.push(shape)
    if (!(shape in openness)) unknown++
    if(audio.rms[i]<10**(-45/20)) {
      silent++;if(shape==='closed')closed++;if(run<0)run=i
      if(i-run>=15 && shape!=='closed')pauseViolations++
    } else run=-1
  }
  let best:{lagMs:number;correlation:number}|null=null
  for(let lag=-50;lag<=50;lag++) {
    let n=0,sx=0,sy=0,sxx=0,syy=0,sxy=0
    for(let i=Math.max(0,-lag);i<Math.min(audio.rms.length,audio.rms.length-lag);i++) {
      const y=openness[sampled[i+lag]];if(y===undefined)continue
      const x=audio.rms[i];n++;sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y
    }
    const denom=Math.sqrt((n*sxx-sx*sx)*(n*syy-sy*sy))
    if(denom>0){const correlation=(n*sxy-sx*sy)/denom;if(!best||correlation>best.correlation)best={lagMs:lag*10,correlation}}
  }
  return {durationMs:audio.durationMs,silentSamples:silent,quietClosedRatio:silent?closed/silent:null,pauseViolationSamples:pauseViolations,lagMs:best?.lagMs ?? null,correlation:best?.correlation ?? null,unknownSamples:unknown}
}

function metrics(frames: Paint[], events: readonly ArticulationEventV2[], duration: number) {
  const display:Paint[]=[];let cursor=0
  for(let t=0;t<duration;t+=1000/60) {
    while(cursor+1<frames.length&&frames[cursor+1].mediaMs<=t)cursor++
    const frame=frames.length&&frames[0].mediaMs<=t?frames[cursor]:null
    display.push(frame?{...frame,mediaMs:t}:{mediaMs:t,wallMs:0,mouth:'unknown',raster:null,amplitude:0,mode:'rest',heardSamples:null})
  }
  const changes: Paint[] = []
  for (const frame of display) if (!changes.length || changes[changes.length-1].mouth !== frame.mouth) changes.push(frame)
  let peak = 0, left = 1, reversals = 0
  for (let i=0;i<changes.length;i++) {
    while (left <= i && changes[i].mediaMs-changes[left].mediaMs >= 1000) left++
    if (i > 0) peak = Math.max(peak, i-left+1)
    if (i>=2 && changes[i].mouth===changes[i-2].mouth && changes[i].mediaMs-changes[i-2].mediaMs<=120) reversals++
  }
  let shortHolds100=0,shortSlightHolds180=0
  for(let i=0;i<changes.length;i++) {
    const item=changes[i],until=i+1<changes.length?changes[i+1].mediaMs:duration,hold=until-item.mediaMs
    if(item.mouth!=='closed'&&item.mouth!=='unknown'&&hold<100-1e-6)shortHolds100++
    if(item.mouth==='slight'&&hold<180-1e-6)shortSlightHolds180++
  }
  const contacts = events.filter((event): event is Extract<ArticulationEventV2,{kind:'contact'}> => event.kind==='contact')
  const lags: number[] = []; let missed=0
  for (const event of contacts) {
    const visible = frames.find(frame => frame.mouth === event.shape && frame.mediaMs >= event.atMs && frame.mediaMs <= event.soundToMs + 80)
    if (!visible) missed++; else lags.push(visible.mediaMs-event.soundFromMs)
  }
  const quiet = frames.filter(frame => frame.amplitude <= .015)
  const closed = quiet.filter(frame => frame.mouth==='closed').length
  return { displayGridHz:60,shortHolds100,shortSlightHolds180Diagnostic:shortSlightHolds180,transitions: Math.max(0,changes.length-1), meanChangesPerSecond: duration>0 ? Math.max(0,changes.length-1)*1000/duration : null,
    peakChangesPerSecond: peak, reversals120ms: reversals,
    plannedContacts:contacts.length, missedPlannedContacts:missed, maxAbsPlannedContactLagMs:lags.length ? Math.max(...lags.map(Math.abs)) : null,
    quietFrames:quiet.length, quietClosedRatio:quiet.length ? closed/quiet.length : null,
    distinctMouths:new Set(frames.map(frame=>frame.mouth)).size,
    distinctRasters:new Set(frames.map(frame=>frame.raster).filter(value=>value!==null)).size }
}

export function Timing() {
  const host = useRef<HTMLDivElement>(null)
  const player = useRef<VoicePlayer | null>(null)
  const paints = useRef<Paint[]>([])
  const capturing = useRef(false)
  const phase = useRef<'preroll'|'play'|'pause'|'idle'>('preroll')
  const rest = useRef<{phase:string;mouth:string;raster:number|null;wallMs:number}[]>([])
  const media = useRef<HTMLAudioElement|null>(null)
  const lastSignal = useRef<ReturnType<NonNullable<VoicePlayer['timingSignal']>>>(null)
  const staleAt = useRef(0)
  const earChanges = useRef(0)
  const observed = useRef<{mouth:string;raster:number|null;dominant:string;blend:number} | null>(null)
  const latest = useRef<readonly ArticulationEventV2[]>([])
  const rolling = useRef<{duration:number;events:Map<string,ArticulationEventV2>}>({duration:0,events:new Map()})
  const [selected, select] = useState<{id:string;tier:Tier;source:CastSource} | null>(null)
  const [state, setState] = useState('loading')
  useEffect(() => {
    let alive=true, busy=false
    const OriginalAudio=window.Audio
    const ObservedAudio = class extends OriginalAudio { constructor(src?:string) {super(src);media.current=this} }
    window.Audio=ObservedAudio as typeof Audio
    const instrumented=window as unknown as {__avatarTimingObserve?: (data:any)=>void}
    instrumented.__avatarTimingObserve = data => {
      if (!capturing.current || !data?.ok || !data.context) return
      let mouth:string = data.shape ?? 'unknown', x=data.x, y=data.y
      if (data.kind==='layer') {
        const sample=data.sample, layers=data.layers as Array<{src:string;opacity:number;patch:{x:number;y:number;w:number;h:number}}>
        if (!layers?.length) return
        const winner=layers.reduce((a,b)=>b.opacity>=a.opacity?b:a)
        const expected=(sample?.mouthMix ?? 1)>=.5 ? sample?.mouth : sample?.previousMouth
        mouth=expected && data.sources?.[expected]===winner.src ? expected : 'unknown'
        const patch=winner.patch, point=data.context.getTransform().transformPoint({x:patch.x+patch.w/2,y:patch.y+patch.h/2})
        x=point.x;y=point.y
      }
      let raster:number|null=null
      try {
        const ctx=data.context as CanvasRenderingContext2D
        if (x>=1 && y>=1 && x<ctx.canvas.width-1 && y<ctx.canvas.height-1) {
          const bytes=ctx.getImageData(Math.floor(x)-1,Math.floor(y)-1,3,3).data;let hash=2166136261
          for (const byte of bytes) hash=Math.imul(hash ^ byte,16777619)
          raster=hash>>>0
        }
      } catch {}
      const blend=Number.isFinite(data.sample?.mouthMix)?data.sample.mouthMix:1
      const dominant=data.kind==='mask' && blend<.5 ? data.sample.previousMouth : mouth
      observed.current={mouth,raster,blend,dominant:shapes.has(dominant)?dominant:'unknown'}
    }
    const sourcePromise = loadCastSource(SCENE_REVISION)
    const linesPromise: Promise<Recordings> = fetch('/fixtures/lines').then(async response => {
      if (!response.ok) throw new Error('lines_unavailable')
      const rows = await response.json() as Row[]
      if (!Array.isArray(rows) || !rows.length || rows.some(r=>!Number.isInteger(r.lineIndex)||typeof r.text!=='string'||!r.text)) throw new Error('lines_invalid')
      return new Map(rows.map(row=>[row.lineIndex,row.text]))
    })
    player.current = browserVoiceEnv().createPlayer()
    player.current.prime?.(); player.current.warmHumanSpeech?.()
    const ready = Promise.all([sourcePromise, linesPromise]).then(([source,lines]) => {
      if (alive) setState('ready')
      return {source,lines}
    })
    const api = {
      ready: async () => { const {source,lines}=await ready; return {source:replaySource, controls:controlMode, mutant, revision:source.revision, ids:source.entries.map(e=>e.id), tiers:['motion','face'], voices:['ava','andrew','alloy'], lineIndices:[...lines.keys()].sort((a,b)=>a-b)} },
      run: async (item: Case) => {
        if (busy) throw new Error('case_busy')
        busy=true
        const abort = new AbortController()
        let completed=false
        try {
          const {source,lines}=await ready
          if (!source.entries.some(entry=>entry.id===item.id) || !['motion','face'].includes(item.tier) ||
              !['ava','andrew','alloy'].includes(item.voice) || !Number.isInteger(item.lineIndex) || !lines.has(item.lineIndex)) throw new Error('case_invalid')
          if (!['none','delay','drop-fv','stale','ear'].includes(mutant) || (controlMode && replaySource==='stream') || (mutant==='stale'&&!controlMode) || (mutant==='ear'&&(item.id!=='tao'||item.tier!=='motion'))) throw new Error('control_invalid')
          const text=lines.get(item.lineIndex)!
          phase.current='preroll';rest.current=[];capturing.current=true
          flushSync(()=>select({id:item.id,tier:item.tier,source}))
          await until(()=>!!host.current?.querySelector('[data-studio-voice-companion="pack"] canvas'), 20000, 'painter_unavailable')
          const canvas=host.current?.querySelector('canvas')
          if (!(canvas instanceof HTMLCanvasElement) || !canvas.getContext('2d')) throw new Error('canvas_unavailable')
          const response=await fetch('/fixtures/voice/'+item.voice+'/'+item.lineIndex,{signal:abort.signal})
          if (!response.ok) throw new Error('audio_unavailable')
          const blob=await response.blob(); if (!blob.size) throw new Error('audio_empty')
          const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
          const audioSha256=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('')
          const decoded=await acoustic(blob,audioSha256)
          const speaker=player.current!; const prior=worker.received, firstWorker=workerDurations.length, workerWarm=worker.sent>0
          if (replaySource==='prepared') {
            speaker.prepareHumanSpeech?.(blob,text,abort.signal)
            await until(()=>worker.received>prior || worker.failed,15000,'alignment_timeout')
            if (worker.failed) throw new Error('worker_failed')
          }
          const preparationMs=replaySource==='prepared'?worker.elapsedMs:null
          const pre=rest.current.filter(frame=>frame.phase==='preroll').at(-1)
          latest.current=[]
          paints.current=pre?[{mediaMs:0,wallMs:pre.wallMs,mouth:pre.mouth,raster:pre.raster,amplitude:0,mode:'preroll',heardSamples:replaySource==='stream'?0:null}]:[]
          rest.current=[];earChanges.current=0;lastSignal.current=null;staleAt.current=0;phase.current='play';rolling.current={duration:0,events:new Map()};capturing.current=true
          let events: readonly ArticulationEventV2[] = [], duration=0, mode='rest', started=false
          const streamingMetrics:Record<string,number>={}
          let pauseStarted=false,pauseResumed=false,pauseTimer:ReturnType<typeof setTimeout>|undefined
          await new Promise<void>((resolve,reject) => {
            const timer=setTimeout(()=>reject(new Error('audio_timeout')),25000)
            speaker.play(blob,{text,alignHumanSpeech:true,readyPlayback:true,stream:replaySource==='stream',
              measure(stage,value){if(typeof value==='number'&&Number.isFinite(value))streamingMetrics[stage]=value;else streamingMetrics[stage]=(streamingMetrics[stage]??0)+1},
              onStart(){started=true;const signal=speaker.timingSignal?.();mode=signal?.speechMode ?? 'rest';duration=signal?.durationMs ?? 0;events=signal?.articulationPlan?.events ?? [];const open=events.find(event=>event.kind==='vowel');staleAt.current=open?open.atMs+open.blendMs+20:0
                if(controlMode) pauseTimer=setTimeout(()=>{void (async()=>{
                  const element=media.current;if(!element)throw new Error('pause_unavailable')
                  phase.current='pause';element.pause();pauseStarted=true
                  await wait(5000);if(abort.signal.aborted)return
                  phase.current='play';await element.play();pauseResumed=true
                })().catch(()=>reject(new Error('pause_resume_failed')))},Math.max(200,Math.min(900,duration/3)))
              },
              onEnd(){clearTimeout(timer);if(pauseTimer)clearTimeout(pauseTimer);resolve()},onError(){clearTimeout(timer);if(pauseTimer)clearTimeout(pauseTimer);reject(new Error('audio_failed'))}})
          })
          phase.current='idle'
          await wait(controlMode ? 10000 : 200)
          capturing.current=false
          if (replaySource==='stream') {events=[...rolling.current.events.values()];duration=Math.max(duration,rolling.current.duration)}
          const result = metrics(paints.current,events,decoded.durationMs)
          const frozen=frozenAcousticScore(paints.current,decoded)
          // Retain the original grade unchanged. Compare against the exact
          // paint clock and the dominant blend separately. Count only events
          // present in the last observed plan through the last observed sample.
          const sampled=paints.current.map(frame=>({...frame,mediaMs:frame.sampledMs??frame.mediaMs,mouth:frame.dominant??frame.mouth}))
          const through=sampled.at(-1)?.mediaMs??0
          const observedPlan=(replaySource==='stream'?latest.current:events).filter(cue=>cue.atMs<=through)
          const alternate=metrics(sampled,observedPlan,decoded.durationMs)
          const firstWall=paints.current.find(frame=>frame.mode!=='preroll')?.wallMs??0
          const clockAudit={
            boundary:'paint cursor and blend winner, last observed plan through final draw, diagnostic only',
            acoustic:frozenAcousticScore(sampled,decoded),planned:alternate.plannedContacts,missed:alternate.missedPlannedContacts,
            // Only relative numeric times and categorical pose information.
            columns:['sampledMs','readbackMs','wallFromFirstDrawMs','dominant','mix','quiet'],
            samples:paints.current.map((f,i)=>[Number(sampled[i]!.mediaMs.toFixed(3)),Number(f.mediaMs.toFixed(3)),
              f.mode==='preroll'?null:Number((f.wallMs-firstWall).toFixed(3)),sampled[i]!.mouth,f.blend??null,f.quiet??null]),
          }
          const alignedFrames=paints.current.filter(frame=>frame.mode==='aligned').length
          const fallbackFrames=paints.current.filter(frame=>frame.mode!=='aligned' && frame.mode!=='preroll').length
          const heard=paints.current.filter(frame=>frame.heardSamples!==null)
          const clockSkewSamples=heard.length?Math.max(...heard.map(frame=>Math.abs(frame.heardSamples!-frame.mediaMs*24))):null
          const pauseFrames=rest.current.filter(frame=>frame.phase==='pause'), idleFrames=rest.current.filter(frame=>frame.phase==='idle')
          const controlResult=controlMode?{pauseStarted,pauseResumed,pauseFrames:pauseFrames.length,pauseClosed:pauseFrames.every(frame=>frame.mouth==='closed'),idleFrames:idleFrames.length,idleClosed:idleFrames.every(frame=>frame.mouth==='closed'),idleMouthRasters:new Set(idleFrames.map(frame=>frame.raster).filter(value=>value!==null)).size}:null
          const reasons:string[]=[]
          if(controlMode&&(!pauseStarted||!pauseResumed||!pauseFrames.length||!controlResult?.pauseClosed||!idleFrames.length||!controlResult?.idleClosed||controlResult.idleMouthRasters!==1))reasons.push('pause_or_idle')
          if(earChanges.current)reasons.push('outside_mouth_change')
          if (!started || (replaySource==='prepared' ? mode!=='aligned' : alignedFrames===0)) reasons.push('alignment')
          if (workerWarm && preparationMs!==null && preparationMs>=50) reasons.push('worker_over_50ms')
          if (replaySource==='stream' && (fallbackFrames>0 || (streamingMetrics.degraded_ms ?? 0)>0)) reasons.push('stream_degraded')
          if (replaySource==='stream' && (clockSkewSamples===null || clockSkewSamples>1)) reasons.push('stream_clock')
          if (!paints.current.length) reasons.push('no_painted_frames')
          if (result.distinctMouths<2 || result.distinctRasters<2) reasons.push('frozen_or_unobserved')
          if (result.missedPlannedContacts) reasons.push('planned_contact_missed')
          if (result.maxAbsPlannedContactLagMs !== null && result.maxAbsPlannedContactLagMs>80) reasons.push('planned_contact_lag')
          const diagnosticReasons:string[]=[]
          if (result.quietClosedRatio !== null && result.quietClosedRatio<.95) diagnosticReasons.push('raw_quiet_closure')
          if (frozen.quietClosedRatio===null || frozen.quietClosedRatio<.95) reasons.push('silence_share')
          if (frozen.pauseViolationSamples) reasons.push('pause_over_150ms')
          if (frozen.lagMs===null || Math.abs(frozen.lagMs)>80) reasons.push('acoustic_lag')
          if (frozen.unknownSamples) reasons.push('unobserved_paint')
          if (result.meanChangesPerSecond !== null && result.meanChangesPerSecond>5) reasons.push('mean_cadence')
          if (result.peakChangesPerSecond>6 || result.reversals120ms) reasons.push('peak_or_reversal')
          if (result.shortHolds100) reasons.push('hold_short')
          const fvContacts=events.filter(event=>event.kind==='contact'&&event.shape==='fv').length
          const controlApplicable=mutant==='none'?null:mutant==='drop-fv'?fvContacts>0:mutant==='stale'?staleAt.current>0&&idleFrames.length>0:mutant==='ear'?paints.current.length>0:true
          const controlDetected=mutant==='none'?null:mutant==='delay'?reasons.includes('acoustic_lag')||reasons.includes('planned_contact_lag'):mutant==='drop-fv'?fvContacts>0&&result.missedPlannedContacts>0:mutant==='stale'?!!controlResult&&!controlResult.idleClosed:earChanges.current>0
          if(mutant!=='none'&&(!controlApplicable||!controlDetected))reasons.push('negative_control_undetected')
          completed=true
          return {schema:1,source:replaySource,controls:controlMode,mutant,controlApplicable,controlDetected,controlResult,earChangedPixels:earChanges.current,case:{...item},revision:source.revision,audioSha256,mode,durationMs:duration,workerMs:preparationMs,workerWarm,frozen,diagnosticReasons,workerWindows:workerDurations.slice(firstWorker),alignedFrames,fallbackFrames,clockSkewSamples,streamingMetrics,paintedFrames:paints.current.length,...result,reasons,
            clockAudit,
            trace:paints.current.map(frame=>[Math.round(frame.mediaMs),frame.mouth,frame.raster,Number(frame.amplitude.toFixed(4)),frame.mode,frame.heardSamples]),
            contacts:events.filter((event): event is Extract<ArticulationEventV2,{kind:'contact'}> => event.kind==='contact').map(event=>({atMs:event.atMs,soundFromMs:event.soundFromMs,soundToMs:event.soundToMs,shape:event.shape})),
            scope:'instrumented actual paint and media clock; 3×3 mouth-region hash is diagnostic, not independent visual approval',acceptance:'HELD',
            held:['independent audible contacts and listening','full-mask pixel registration and negative controls','full-canvas idle motion and soft-hold classification']}
        } finally { capturing.current=false;abort.abort();if (!completed) player.current?.stop();busy=false }
      },
    }
    Object.assign(window,{avatarTiming:api})
    ready.catch(()=>{if(alive)setState('unavailable')})
    return ()=>{alive=false;capturing.current=false;player.current?.stop();if(window.Audio===ObservedAudio)window.Audio=OriginalAudio;delete instrumented.__avatarTimingObserve;delete (window as unknown as {avatarTiming?:unknown}).avatarTiming}
  },[])
  const observe: NonNullable<CompanionPlayerProps['onMotionFrame']> = entry => {
    if (!capturing.current) return
    if (phase.current !== 'play') {
      const painted=observed.current;observed.current=null
      rest.current.push({phase:phase.current,mouth:painted?.mouth ?? 'unknown',raster:painted?.raster ?? null,wallMs:performance.now()});return
    }
    if (entry.audioTimeMs === null || !Number.isFinite(entry.audioTimeMs)) return
    const canvas=host.current?.querySelector('canvas'), speaker=player.current
    if (!canvas || !speaker) return
    const painted=observed.current;observed.current=null
    const raster=painted?.raster ?? null
    const signal=speaker.timingSignal?.(), mouth=painted && shapes.has(painted.mouth)?painted.mouth:'unknown'
    if(signal)lastSignal.current=signal
    if(mutant==='ear' && selected?.id==='tao' && selected.tier==='motion') {
      const ctx=canvas.getContext('2d')!, rig=sceneRigs.tao
      const camera=sceneCamera(rig,'motion',canvas.width,canvas.height,{width:768,height:768})
      const x=Math.floor(camera.plan.ox+292*camera.plan.k),y=Math.floor(camera.plan.oy+180*camera.plan.k)
      if(x>=0&&y>=0&&x<canvas.width&&y<canvas.height) {
        const before=ctx.getImageData(x,y,1,1),after=new ImageData(new Uint8ClampedArray(before.data),1,1)
        after.data[0]^=255;ctx.putImageData(after,x,y)
        const actual=ctx.getImageData(x,y,1,1).data
        if(actual.some((value,i)=>value!==before.data[i]))earChanges.current++
      }
    }
    if (replaySource==='stream' && signal) {
      latest.current=signal.articulationPlan?.events??latest.current
      rolling.current.duration=Math.max(rolling.current.duration,signal.durationMs)
      for(const event of signal.articulationPlan?.events ?? []) rolling.current.events.set(JSON.stringify(event),event)
    }
    const actualMs=signal?.getAudioTimeMs() ?? entry.audioTimeMs
    paints.current.push({mediaMs:actualMs,wallMs:performance.now(),mouth,raster,sampledMs:entry.audioTimeMs,
      dominant:painted?.dominant,blend:painted?.blend,quiet:signal?.isSilentAt?.(entry.audioTimeMs),amplitude:signal?.getAmplitudeAt(actualMs) ?? 0,mode:signal?.speechMode ?? 'rest',heardSamples:signal?.getHeardSamples?.() ?? null})
  }
  let props: Partial<CompanionPlayerProps> = {}
  if (selected) {
    const {id,tier,source}=selected
    const root=assetRoot(id,source.revision,source.service)+'/'
    props=id==='maya'?{packContext:mayaVideoCallPack(),mayaCallUpgrade:true,faceTier:tier==='face'}:
      isHumanCallId(id)?{stockHumanCall:id,faceTier:tier==='face'}:{scenePack:{id,root,tier}}
  }
  return <main data-timing-state={state}><h1>Offline timing measurement</h1><p>Stock-only diagnostic. Results are not acceptance.</p>
    <div ref={host}>{selected && <CompanionPlayer key={selected.id+'/'+selected.tier} {...props} pack={selected.id} scene="speaking"
      framing={selected.tier==='face'?'chest':'full'} size={380} maxWidth={500} panelWidth={500} panelHeight={380}
      dance={false} reducedMotion={false} getLevel={()=>player.current?.level() ?? 0}
      getTimingSignal={()=>{
        const signal=player.current?.timingSignal?.() ?? null
        if(mutant==='stale'&&phase.current==='idle'&&lastSignal.current&&staleAt.current>0) {
          const retained=Object.create(lastSignal.current)
          Object.defineProperties(retained,{active:{value:true},getAudioTimeMs:{value:()=>staleAt.current},mediaTimeSec:{value:()=>staleAt.current/1000}})
          return retained
        }
        if(!signal||mutant==='none'||mutant==='ear'||mutant==='stale')return signal
        const altered=Object.create(signal)
        if(mutant==='delay')Object.defineProperties(altered,{getAudioTimeMs:{value:()=>Math.max(0,signal.getAudioTimeMs()-120)},mediaTimeSec:{value:()=>Math.max(0,(signal.mediaTimeSec?.() ?? signal.getAudioTimeMs()/1000)-.12)}})
        if(mutant==='drop-fv'&&signal.articulationPlan)Object.defineProperty(altered,'articulationPlan',{value:{...signal.articulationPlan,events:signal.articulationPlan.events.map(event=>event.kind==='contact'&&event.shape==='fv'?{...event,shape:'slight'}:event)}})
        return altered
      }} onMotionFrame={observe}/>}</div>
  </main>
}
