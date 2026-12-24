import React, { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { CompanionPlayer, type CompanionPlayerProps } from '@/components/builder/voice-call/companion-player'
import { assetRoot, loadCastSource, type CastSource } from '@/lib/avatar-cast'
import { SCENE_REVISION } from '@/lib/avatar-scene'
import { mayaVideoCallPack } from '@/lib/avatar-pilot-call'
import { isHumanCallId } from '@/lib/studio-human-call'
import { browserVoiceEnv } from '@/lib/studio-voice-call-browser'
import type { VoicePlayer } from '@/lib/studio-voice-call-controller'
import type { ArticulationEventV2 } from '@/lib/avatar-speech-shapes'

type Tier = 'motion' | 'face'
type Case = { id: string; tier: Tier; voice: 'ava' | 'andrew' | 'alloy'; lineIndex: number }
type Row = { lineIndex: number; text: string }
type Paint = { mediaMs: number; wallMs: number; mouth: string; raster: number | null; amplitude: number; mode:string; heardSamples:number|null }
type Recordings = Map<number, string>
const replaySource = new URLSearchParams(location.search).get('source') === 'stream' ? 'stream' : 'prepared'
const workerDurations:number[] = []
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

function metrics(frames: Paint[], events: readonly ArticulationEventV2[], duration: number) {
  const changes: Paint[] = []
  for (const frame of frames) if (!changes.length || changes[changes.length-1].mouth !== frame.mouth) changes.push(frame)
  let peak = 0, left = 1, reversals = 0
  for (let i=0;i<changes.length;i++) {
    while (left <= i && changes[i].mediaMs-changes[left].mediaMs >= 1000) left++
    if (i > 0) peak = Math.max(peak, i-left+1)
    if (i>=2 && changes[i].mouth===changes[i-2].mouth && changes[i].mediaMs-changes[i-2].mediaMs<=120) reversals++
  }
  const contacts = events.filter((event): event is Extract<ArticulationEventV2,{kind:'contact'}> => event.kind==='contact')
  const lags: number[] = []; let missed=0
  for (const event of contacts) {
    const visible = frames.find(frame => frame.mouth === event.shape && frame.mediaMs >= event.atMs && frame.mediaMs <= event.soundToMs + 80)
    if (!visible) missed++; else lags.push(visible.mediaMs-event.soundFromMs)
  }
  const quiet = frames.filter(frame => frame.amplitude <= .015)
  const closed = quiet.filter(frame => frame.mouth==='closed').length
  return { transitions: Math.max(0,changes.length-1), meanChangesPerSecond: duration>0 ? Math.max(0,changes.length-1)*1000/duration : null,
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
  const observed = useRef<{mouth:string;raster:number|null} | null>(null)
  const rolling = useRef<{duration:number;events:Map<string,ArticulationEventV2>}>({duration:0,events:new Map()})
  const [selected, select] = useState<{id:string;tier:Tier;source:CastSource} | null>(null)
  const [state, setState] = useState('loading')
  useEffect(() => {
    let alive=true, busy=false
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
      observed.current={mouth,raster}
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
      ready: async () => { const {source,lines}=await ready; return {source:replaySource, revision:source.revision, ids:source.entries.map(e=>e.id), tiers:['motion','face'], voices:['ava','andrew','alloy'], lineIndices:[...lines.keys()].sort((a,b)=>a-b)} },
      run: async (item: Case) => {
        if (busy) throw new Error('case_busy')
        busy=true
        const abort = new AbortController()
        let completed=false
        try {
          const {source,lines}=await ready
          if (!source.entries.some(entry=>entry.id===item.id) || !['motion','face'].includes(item.tier) ||
              !['ava','andrew','alloy'].includes(item.voice) || !Number.isInteger(item.lineIndex) || !lines.has(item.lineIndex)) throw new Error('case_invalid')
          const text=lines.get(item.lineIndex)!
          flushSync(()=>select({id:item.id,tier:item.tier,source}))
          await until(()=>!!host.current?.querySelector('[data-studio-voice-companion="pack"] canvas'), 20000, 'painter_unavailable')
          const canvas=host.current?.querySelector('canvas')
          if (!(canvas instanceof HTMLCanvasElement) || !canvas.getContext('2d')) throw new Error('canvas_unavailable')
          const response=await fetch('/fixtures/voice/'+item.voice+'/'+item.lineIndex,{signal:abort.signal})
          if (!response.ok) throw new Error('audio_unavailable')
          const blob=await response.blob(); if (!blob.size) throw new Error('audio_empty')
          const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())
          const audioSha256=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('')
          const speaker=player.current!; const prior=worker.received, firstWorker=workerDurations.length
          if (replaySource==='prepared') {
            speaker.prepareHumanSpeech?.(blob,text,abort.signal)
            await until(()=>worker.received>prior || worker.failed,15000,'alignment_timeout')
            if (worker.failed) throw new Error('worker_failed')
          }
          const preparationMs=replaySource==='prepared'?worker.elapsedMs:null
          paints.current=[];rolling.current={duration:0,events:new Map()};capturing.current=true
          let events: readonly ArticulationEventV2[] = [], duration=0, mode='rest', started=false
          const streamingMetrics:Record<string,number>={}
          await new Promise<void>((resolve,reject) => {
            const timer=setTimeout(()=>reject(new Error('audio_timeout')),25000)
            speaker.play(blob,{text,alignHumanSpeech:true,readyPlayback:true,stream:replaySource==='stream',
              measure(stage,value){if(typeof value==='number'&&Number.isFinite(value))streamingMetrics[stage]=value;else streamingMetrics[stage]=(streamingMetrics[stage]??0)+1},
              onStart(){started=true;const signal=speaker.timingSignal?.();mode=signal?.speechMode ?? 'rest';duration=signal?.durationMs ?? 0;events=signal?.articulationPlan?.events ?? []},
              onEnd(){clearTimeout(timer);resolve()},onError(){clearTimeout(timer);reject(new Error('audio_failed'))}})
          })
          capturing.current=false
          await wait(200)
          if (replaySource==='stream') {events=[...rolling.current.events.values()];duration=Math.max(duration,rolling.current.duration)}
          const result = metrics(paints.current,events,duration)
          const alignedFrames=paints.current.filter(frame=>frame.mode==='aligned').length
          const fallbackFrames=paints.current.filter(frame=>frame.mode!=='aligned').length
          const heard=paints.current.filter(frame=>frame.heardSamples!==null)
          const clockSkewSamples=heard.length?Math.max(...heard.map(frame=>Math.abs(frame.heardSamples!-frame.mediaMs*24))):null
          const reasons:string[]=[]
          if (!started || (replaySource==='prepared' ? mode!=='aligned' : alignedFrames===0)) reasons.push('alignment')
          if (preparationMs!==null && preparationMs>=50) reasons.push('worker_over_50ms')
          if (replaySource==='stream' && (fallbackFrames>0 || (streamingMetrics.degraded_ms ?? 0)>0)) reasons.push('stream_degraded')
          if (replaySource==='stream' && (clockSkewSamples===null || clockSkewSamples>1)) reasons.push('stream_clock')
          if (!paints.current.length) reasons.push('no_painted_frames')
          if (result.distinctMouths<2 || result.distinctRasters<2) reasons.push('frozen_or_unobserved')
          if (result.missedPlannedContacts) reasons.push('planned_contact_missed')
          if (result.maxAbsPlannedContactLagMs !== null && result.maxAbsPlannedContactLagMs>80) reasons.push('planned_contact_lag')
          if (result.quietClosedRatio !== null && result.quietClosedRatio<.95) reasons.push('quiet_closure')
          if (result.meanChangesPerSecond !== null && result.meanChangesPerSecond>5) reasons.push('mean_cadence')
          if (result.peakChangesPerSecond>6 || result.reversals120ms) reasons.push('peak_or_reversal')
          completed=true
          return {schema:1,source:replaySource,case:{...item},revision:source.revision,audioSha256,mode,durationMs:duration,workerMs:preparationMs,workerWindows:workerDurations.slice(firstWorker),alignedFrames,fallbackFrames,clockSkewSamples,streamingMetrics,paintedFrames:paints.current.length,...result,reasons,
            trace:paints.current.map(frame=>[Math.round(frame.mediaMs),frame.mouth,frame.raster,Number(frame.amplitude.toFixed(4)),frame.mode,frame.heardSamples]),
            contacts:events.filter((event): event is Extract<ArticulationEventV2,{kind:'contact'}> => event.kind==='contact').map(event=>({atMs:event.atMs,soundFromMs:event.soundFromMs,soundToMs:event.soundToMs,shape:event.shape})),
            scope:'instrumented actual paint and media clock; 3×3 mouth-region hash is diagnostic, not independent visual approval',acceptance:'HELD',
            held:['independent audible contacts and listening','full-mask pixel registration and negative controls','pause/idle and four negative controls']}
        } finally { capturing.current=false;abort.abort();if (!completed) player.current?.stop();busy=false }
      },
    }
    Object.assign(window,{avatarTiming:api})
    ready.catch(()=>{if(alive)setState('unavailable')})
    return ()=>{alive=false;capturing.current=false;player.current?.stop();delete instrumented.__avatarTimingObserve;delete (window as unknown as {avatarTiming?:unknown}).avatarTiming}
  },[])
  const observe: NonNullable<CompanionPlayerProps['onMotionFrame']> = entry => {
    if (!capturing.current || entry.audioTimeMs === null || !Number.isFinite(entry.audioTimeMs)) return
    const canvas=host.current?.querySelector('canvas'), speaker=player.current
    if (!canvas || !speaker) return
    const painted=observed.current;observed.current=null
    const raster=painted?.raster ?? null
    const signal=speaker.timingSignal?.(), mouth=painted && shapes.has(painted.mouth)?painted.mouth:'unknown'
    if (replaySource==='stream' && signal) {
      rolling.current.duration=Math.max(rolling.current.duration,signal.durationMs)
      for(const event of signal.articulationPlan?.events ?? []) rolling.current.events.set(JSON.stringify(event),event)
    }
    paints.current.push({mediaMs:entry.audioTimeMs,wallMs:performance.now(),mouth,raster,amplitude:signal?.getAmplitudeAt(entry.audioTimeMs) ?? 0,mode:signal?.speechMode ?? 'rest',heardSamples:signal?.getHeardSamples?.() ?? null})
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
      getTimingSignal={()=>player.current?.timingSignal?.() ?? null} onMotionFrame={observe}/>}</div>
  </main>
}
