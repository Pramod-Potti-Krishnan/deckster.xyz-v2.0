import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CompanionPlayer, type CompanionPlayerProps } from '@/components/builder/voice-call/companion-player'
import { stockCompanionDefaultVoiceId } from '@/lib/studio-voice-presenter-profile'
import { RELEASED_HUMAN_COMPANIONS } from '@/lib/studio-companion'
import { assetRoot, loadCastSource, type CastSource } from '@/lib/avatar-cast'
import { SCENE_REVISION } from '@/lib/avatar-scene'
import { mayaVideoCallPack } from '@/lib/avatar-pilot-call'
import { isHumanCallId } from '@/lib/studio-human-call'
import { createHumanArticulationClient } from '@/lib/studio-human-articulation'
import { bindAvatarBehavior, readAvatarBehaviorCues } from '@/lib/studio-avatar-behavior-cues'
import { createUtteranceTimingSignal, extractAmplitudeEnvelope, type UtteranceTimingSignal } from '@/lib/studio-voice-timing'
import { CALL_ROOM_IDS, type CallRoomId } from '@/lib/avatar-call-rooms'
import './board.css'

type Row = { text: string; lineIndex: number }
type Tier = 'motion' | 'face'
const query = new URLSearchParams(location.search)
const title = (value: string) => value[0].toUpperCase() + value.slice(1)

export function Board() {
  const [source, setSource] = useState<CastSource>()
  const [id, setId] = useState(query.get('id') || 'bob')
  const [tier, setTier] = useState<Tier>(query.get('tier') === 'face' ? 'face' : 'motion')
  const [room, setRoom] = useState<CallRoomId>('studio')
  const [error, setError] = useState('')
  useEffect(() => {
    loadCastSource(SCENE_REVISION).then(setSource, () => setError('The local stock catalog could not be loaded.'))
  }, [])
  const selected = source?.entries.find(row => row.id === id) ?? source?.entries[0]
  const choose = (next: string, framing: Tier) => {
    history.replaceState(null, '', '/board?id=' + next + '&tier=' + framing)
    setId(next)
    setTier(framing)
  }
  return <main className="scene-board">
    <header><div><a href="/">← Studio review</a><h1>Presenter comparison</h1></div>
      <div className="scene-board-selectors">
        <label>Presenter
          <select value={selected?.id} onChange={event => choose(event.target.value, tier)}>
            {(['birds','animals','people'] as const).map(group => <optgroup key={group} label={title(group)}>
              {source?.entries.filter(row => row.group === group).map(row =>
                <option value={row.id} key={row.id}>{row.displayName}</option>)}
            </optgroup>)}
          </select>
        </label>
        <label>Background
          <select value={room} onChange={event => setRoom(event.target.value as CallRoomId)}>
            {CALL_ROOM_IDS.map(id => <option key={id} value={id}>{title(id)}</option>)}
          </select>
        </label>
        <div role="group" aria-label="Camera">{(['motion','face'] as const).map(value =>
          <button key={value} aria-pressed={tier === value} onClick={() => choose(selected?.id ?? id, value)}>{title(value)}</button>)}
        </div>
      </div>
    </header>
    {error && <p role="alert">{error}</p>}
    {selected && source && <Pair key={selected.id} source={source} id={selected.id} room={room} tier={tier}/>}
    <footer>Stock comparison · Retained preseal · Inventory SHA-256 <code>{SCENE_REVISION}</code></footer>
  </main>
}

function Pair({ source, id, room, tier }: { source: CastSource; id: string; room: CallRoomId; tier: Tier }) {
  const [rows, setRows] = useState<Row[]>([])
  const [line, setLine] = useState(11)
  const [voice, setVoice] = useState<string>(() => isHumanCallId(id)
    ? RELEASED_HUMAN_COMPANIONS[id].voice : stockCompanionDefaultVoiceId(id) ?? 'ava')
  const [error, setError] = useState('')
  const [playing, setPlaying] = useState(false)
  const [slow, setSlow] = useState(1)
  const [duration, setDuration] = useState(0)
  const [position, setPosition] = useState(0)
  const [silent, setSilent] = useState(false)
  const [info, setInfo] = useState('')
  const output = useRef<HTMLDivElement>(null)
  const [presentersReady,setPresentersReady] = useState(false)
  const [epoch, setEpoch] = useState(1)
  const [clock, setClock] = useState<UtteranceTimingSignal>()
  const audio = useRef<HTMLAudioElement>(null)
  const hold = useRef(0)
  const player = useRef<HTMLDivElement>(null)
  const entry = source.entries.find(row => row.id === id)!
  const clip = rows.find(item => item.lineIndex === line)
  const closeup = tier === 'face'
  const human = entry.group === 'people'
  const base = assetRoot(id, source.revision, source.service) + '/'
  const [width, setWidth] = useState(460)

  useEffect(() => {
    const ctrl = new AbortController()
    void fetch('/fixtures/lines', { signal:ctrl.signal }).then(async response => {
      if (!response.ok) throw new Error()
      const list: Row[] = await response.json()
      if (ctrl.signal.aborted) return
      if (!list.length) throw new Error()
      setRows(list)
      if (!list.some(row => row.lineIndex === 11)) setLine(list[0].lineIndex)
    }).catch(() => {
      if (!ctrl.signal.aborted) setError('Local recording list unavailable. Silent movement is available.')
    })
    const observer = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)))
    observer.observe(player.current!)
    return () => { ctrl.abort(); observer.disconnect() }
  }, [])

  useEffect(() => {
    const element = audio.current!
    const controller = new AbortController()
    const { signal } = controller
    let resource = ''
    const dictionary = createHumanArticulationClient()
    let decoder: AudioContext | undefined
    hold.current = 0
    setEpoch(x=>x+1)
    setClock(undefined)
    setPlaying(false)
    setPosition(0)
    if (clip || silent) setError('')
    setDuration(0)
    const time = () => silent ? hold.current : element.currentTime * 1000
    async function prepare() {
      if (!clip && !silent) return
      const url = '/fixtures/voice/' + voice + '/' + line
      let envelope = { frames: [], durationMs: 4800, sampleIntervalMs: 10 } as ReturnType<typeof extractAmplitudeEnvelope>
      let articulationPlan
      if (!silent) {
        const recording = await fetch(url,{signal})
        if (!recording.ok) throw new Error()
        const file = await recording.blob()
        if (signal.aborted) return
        dictionary.warm()
        decoder = new AudioContext({ sampleRate: 24000 })
        const data = await decoder.decodeAudioData(await file.arrayBuffer())
        await decoder.close()
        if (signal.aborted) return
        const samples = data.getChannelData(0)
        envelope = extractAmplitudeEnvelope(samples, data.sampleRate)
        articulationPlan = await dictionary.plan(clip!.text, samples, data.sampleRate, signal) ?? undefined
        dictionary.stop()
        if (signal.aborted) return
        resource = URL.createObjectURL(file)
        element.src = resource
        element.load()
      }
      const timing = createUtteranceTimingSignal({
        ...envelope, utteranceId:'stock-board-' + line, getAudioTimeMs:time,
        isActive:() => time()>0 && time()<envelope.durationMs,
      })
      timing.mediaTimeSec = () => time()/1000
      timing.speechMode = silent ? 'rest' : articulationPlan?.status === 'aligned' ? 'aligned' : 'level'
      timing.articulationPlan = articulationPlan
      setClock(timing)
      setDuration(envelope.durationMs)
    }
    void prepare().catch(() => {
      if (!signal.aborted) setError('Local recording or dictionary unavailable. Choose Silent movement to inspect the art.')
    })
    return () => {
      controller.abort()
      dictionary.stop()
      if (decoder && decoder.state !== 'closed') void decoder.close()
      element.pause()
      element.removeAttribute('src')
      element.load()
      if (resource) URL.revokeObjectURL(resource)
    }
  }, [clip, voice, line, silent, human])

  const behavior = useMemo(() => {
    const text = silent ? 'Here are the options.' : clip?.text ?? ''
    const frame = { role:'assistant', type:'chat_message', payload:{spoken:text,
      ...(silent ? { avatar_behavior:{ schema:1, items:[{
        index:0, text, head:null, brows:[], hands:[{id:'rehearsal',kind:'present',startMs:500,peakMs:1100,endMs:1700}],
      }] } } : {}),
    }}
    const cue = readAvatarBehaviorCues(frame, [text]).get(0)
    return cue && duration ? bindAvatarBehavior({ cue, sequence:epoch }, 'speech', Math.floor(duration)) : null
  }, [clip, silent, duration, epoch])
  const playback = () => behavior && clock && clock.active ? {
    ...behavior, clock:{phase:'speech' as const,positionMs:Math.floor(clock.getAudioTimeMs())},
  } : null

  useEffect(() => {
    if (!playing || !clock) return
    let last = performance.now()
    let raf = 0
    function tick(now: number) {
      if (silent) hold.current = Math.min(duration,hold.current + (now-last)*slow)
      const t = clock!.getAudioTimeMs()
      setPosition(t)
      if (t >= duration || audio.current?.ended) setPlaying(false)
      else raf = requestAnimationFrame(tick)
      last = now
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [clock, duration, playing, silent, slow])

  const seek = (ms: number) => {
    audio.current?.pause()
    setPlaying(false)
    hold.current = Math.max(0,Math.min(ms,duration))
    if (!silent && audio.current) audio.current.currentTime = hold.current/1000
    setEpoch(x=>x+1)
    setPosition(hold.current)
  }
  const toggle = async () => {
    if (playing) { seek(clock?.getAudioTimeMs() ?? 0); return }
    if (position >= duration-1) seek(0)
    if (!silent && audio.current) {
      audio.current.playbackRate = slow
      try { await audio.current.play() }
      catch { setError('This recording could not play. Choose a different line or Silent movement.'); return }
    }
    setPlaying(true)
  }
  const legacy = useMemo(() => ({ entry, revision:source.revision, service:source.service }),[entry,source])
  const height = Math.round(width * (width < 370 ? .62 : .76))
  const props: CompanionPlayerProps = {
    pack:id, scene:clock && (playing || (position > 0 && position < duration)) ? 'speaking' : 'idle',
    framing:closeup?'chest':'full', size:height, maxWidth:width, panelWidth:width, panelHeight:height,
    backgroundRoom:room, reducedMotion:false, dance:false,
    getLevel:()=>clock?.getAmplitudeAt(clock.getAudioTimeMs()) ?? 0, getTimingSignal:()=>clock ?? null,
    getHumanCallBehavior:playback,
  }
  const actual: Partial<CompanionPlayerProps> = id==='maya' ? {packContext:mayaVideoCallPack(),mayaCallUpgrade:true as const,faceTier:closeup}
    : isHumanCallId(id) ? {stockHumanCall:id,faceTier:closeup}
    : {scenePack:{id,root:base,tier}}
  const prior = <CompanionPlayer {...props} packContext={legacy} />
  useEffect(() => {
    setPresentersReady(false)
    let frame = 0
    const inspect = () => {
      const updated = output.current?.querySelector('canvas')?.dataset
      const both = [player,output].map(box => box.current?.querySelector('[data-studio-voice-companion]')?.getAttribute('data-studio-voice-companion'))
      setPresentersReady(both.every(item => item === 'pack'))
      if (updated?.sceneReady) setInfo([updated.sceneMouth,updated.scenePose].join(' · '))
      else setInfo(both.includes('fallback') ? 'Presenter unavailable' : 'Loading art…')
      frame = requestAnimationFrame(inspect)
    }
    frame = requestAnimationFrame(inspect)
    return () => cancelAnimationFrame(frame)
  }, [tier])
  const ready = !!clock && !!duration && presentersReady
  const framingLabel = closeup ? 'Native close-up' : human ? 'Reviewed desk poses' : 'Full body with support'
  return <>
    <div className="board-pair" data-board-id={id} data-board-tier={tier}>
      <section><h2>Before <small>Legacy framing and level timing</small></h2>
        <div ref={player} className="board-shot">{prior}</div>
      </section>
      <section><h2>After <small>{framingLabel}</small></h2>
        <div className="board-shot" ref={output}><CompanionPlayer {...props} {...actual}/></div>
      </section>
    </div>
    <section className="board-transport">
      <audio hidden ref={audio} preload="auto" onEnded={()=>{setPlaying(false);setPosition(duration)}}
        onError={()=>{if(audio.current?.hasAttribute('src')) setError('Unavailable recording. Select Silent movement to continue.')}}/>
      {error && <p role="alert">{error}</p>}
      <div className="board-controls">
        <button disabled={!ready} className="board-primary" onClick={()=>void toggle()}>{playing?'Pause':position>=duration&&duration?'Replay':'Play'}</button>
        <button disabled={!ready} onClick={()=>seek(0)}>Restart</button>
        <button disabled={!ready} aria-label="Previous frame" onClick={()=>seek(position-1000/30)}>−1 frame</button>
        <button disabled={!ready} aria-label="Next frame" onClick={()=>seek(position+1000/30)}>+1 frame</button>
        <select aria-label="Speed" value={slow} onChange={e=>{
          const rate=Number(e.target.value)
          setSlow(rate)
          if(audio.current) audio.current.playbackRate=rate
        }}>{[.25,.5,1].map(rate=><option key={rate} value={rate}>{rate}×</option>)}</select>
        <span>{Math.round(position)} / {Math.round(duration)} ms</span>
      </div>
      <input aria-label="Media position" type="range" value={position} min={0} max={duration || 1} step="any" disabled={!ready} onChange={e=>seek(Number(e.target.value))}/>
      <div className="board-controls">
        <button aria-pressed={silent} onClick={()=>setSilent(v=>!v)}>Silent movement</button>
        <select aria-label="Voice" disabled={silent} value={voice} onChange={e=>setVoice(e.target.value)}>
          {['ava','andrew','alloy'].map(v=><option key={v} value={v}>{title(v)}</option>)}
        </select>
        <select aria-label="Recording" disabled={silent} value={line} onChange={e=>setLine(Number(e.target.value))}>
          {rows.map(r=><option key={r.lineIndex} value={r.lineIndex}>{r.lineIndex+1} · {r.text}</option>)}
        </select>
      </div>
      <p>{silent ? 'Silent · cue rehearsal' : !ready ? 'Preparing local recording…' : clock.speechMode === 'aligned' ? 'Aligned to local recording' : 'Level fallback · alignment failed'}{info && ' · ' + info}</p>
      {['ember','penny','juno','vera'].includes(id) && <p>Diagnostic bird art · missing distinct mouth shapes under review.</p>}
    </section>
  </>
}
