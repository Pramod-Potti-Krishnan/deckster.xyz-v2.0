import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FloatingPresenterTile } from '@/components/publish/floating-presenter-tile'
import { studioCompanionStore as store, RELEASED_HUMAN_COMPANIONS } from '@/lib/studio-companion'
import { pinPreference } from '@/lib/avatar-stock-preferences'
import { stockCompanionDefaultVoiceId } from '@/lib/studio-voice-presenter-profile'
import { loadCastSource, assetRoot } from '@/lib/avatar-cast'
import { SCENE_REVISION } from '@/lib/avatar-scene'
import { mayaVideoCallPack } from '@/lib/avatar-pilot-call'
import { isHumanCallId } from '@/lib/studio-human-call'
import { prepareDeckRecording, deckGestures } from '@/lib/avatar-deck-playback'
import type { TileRect } from '@/lib/studio-comp3-floating-tile'
import './deck.css'

type Recording = Awaited<ReturnType<typeof prepareDeckRecording>>
type Line = {lineIndex:number;text:string}
const questions = [
  { text:'How did revenue compare with plan?', line:1 },
  { text:'What does the first chart show?', line:5 },
  { text:'How could we show all three sites?', line:10 },
  { text:'Which page would you keep?', line:11 },
]
const layouts = [
  { title:'Picking a page', copy:questions[3].text, line:11 },
  { title:'Revenue and plan', copy:questions[0].text, line:1 },
  { title:'Three sites', copy:questions[2].text, line:10 },
  { title:'The first chart', copy:questions[1].text, line:5 },
]
type Turn = 'slide' | 'question' | 'answer'

function readPosition() {
  const params = new URLSearchParams(location.search)
  const slide = Number(params.get('slide'))-1
  const ask = Number(params.get('ask'))
  const turn = params.get('turn')
  return {
    index:Number.isInteger(slide) && layouts[slide] ? slide : 0,
    question:questions.find(row=>row.line===ask) ?? questions[0],
    turn:turn === 'answer' || turn === 'question' ? turn : 'slide',
    open:params.get('panel') === 'open' || turn === 'question' || turn === 'answer',
  } as const
}
const optIn = { presenterEnabled:true, helperEnabled:true }

async function resolveDeck() {
  const key = sessionStorage.getItem('chat')
  if (key) {
    await store.readAccount(window.fetch.bind(window),true)
    store.setSession(key)
  }
  const locked = store.get()
  const source = await loadCastSource(SCENE_REVISION)
  const actor = source.entries.find(row => row.id === (key ? locked.id : 'maya'))
  if (!actor) throw new Error('Choose a stock presenter for this review.')
  const pack = actor.id
  const presenter = pack === 'maya' ? {packContext:mayaVideoCallPack(),mayaCallUpgrade:true as const}
    : isHumanCallId(pack) ? {stockHumanCall:pack}
    : {scenePack:{ id:pack, tier:'motion' as const,root:assetRoot(pack,source.revision,source.service)+'/' }}
  const pinned = pinPreference(key, pack)
  const speed = pinned?.pace === 'slow' ? 130/150 : pinned?.pace === 'brisk' ? 170/150 : 1
  const voice = pinned?.voice ?? (key && locked.voiceId ? locked.voiceId : isHumanCallId(pack) ? RELEASED_HUMAN_COMPANIONS[pack].voice : stockCompanionDefaultVoiceId(pack) ?? 'ava')
  const lines = await fetch('/fixtures/lines')
  if (!lines.ok) throw new Error('No local narration.')
  return { actor, presenter, voice, speed, pace:pinned?.pace ?? 'normal', lines:await lines.json() as Line[] }
}

export function DeckReplay() {
  const [deck,setDeck] = useState<Awaited<ReturnType<typeof resolveDeck>>>()
  const [initial] = useState(readPosition)
  const [index,setIndex] = useState(initial.index)
  const [open,setOpen] = useState(initial.open)
  const [question,setQuestion] = useState(initial.question)
  const [mode,setMode] = useState<Turn>(initial.turn)
  const [playing,setPlaying] = useState(false)
  const [error,setError] = useState('')
  const [hidden,setHidden] = useState(false)
  const [recording,setRecording] = useState<Recording>()
  const [position,setPosition] = useState(0)
  const [entry,setEntry] = useState(0)
  const element = useRef<HTMLAudioElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const [boxes,setBoxes] = useState<{slide:TileRect; content:TileRect[]}>()
  const generation = useRef(0)
  const [epoch,setEpoch] = useState(0)
  const layout = layouts[index]
  const sample = mode === 'answer' ? question.line : mode === 'question' ? 6 : layout.line
  const line = deck?.lines.find(row => row.lineIndex === sample)
  const spokenQuestion = deck?.lines.find(row => row.lineIndex === 6)
  const returning = useRef(0)

  useEffect(()=>{
    const params = new URLSearchParams({slide:String(index+1)})
    if (open) {
      params.set('panel','open')
      params.set('ask',String(question.line))
      params.set('turn',mode)
    }
    history.replaceState(null,'','/deck?' + params)
  },[index,open,question,mode])

  useEffect(()=>{
    let active = true
    resolveDeck().then(value=>{if(active)setDeck(value)},()=>{if(active)setError('Unable to load the locked stock presenter.')})
    return ()=>{ active=false }
  },[])
  useEffect(()=>{
    const stage = canvas.current!
    const measure = ()=>{
      const bounds = stage.getBoundingClientRect()
      const content = Array.from(stage.querySelectorAll('[data-deck-content]'),node=>{
        const pos = node.getBoundingClientRect()
        return {x:pos.x-bounds.x,y:pos.y-bounds.y,width:pos.width,height:pos.height}
      })
      setBoxes({slide:{x:0,y:0,width:bounds.width,height:bounds.height},content})
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    stage.querySelectorAll('[data-deck-content]').forEach(node=>observer.observe(node))
    return ()=>observer.disconnect()
  },[index, open])

  useEffect(()=>{
    if(!deck) return
    const media = element.current!
    const controller = new AbortController()
    const { signal } = controller
    let resource = ''
    setError('')
    setPosition(0)
    setPlaying(false)
    setRecording(undefined)
    const turn = ++generation.current
    setEpoch(turn)
    async function load() {
      if (!line || !deck || !['ava','andrew','alloy'].includes(deck.voice)) throw new Error()
      const response = await fetch('/fixtures/voice/' + deck.voice + '/' + line.lineIndex,{signal})
      if (!response.ok) throw new Error()
      const clip = await response.blob()
      if (signal.aborted) return
      const ready = await prepareDeckRecording(media,clip,line.text,turn,signal)
      if (signal.aborted) return
      resource = URL.createObjectURL(clip)
      media.src=resource
      media.defaultPlaybackRate=deck.speed
      media.load()
      media.playbackRate=deck.speed
      // A fresh slide starts at zero. Returning from the panel restores the
      // previous narration position, on the element used by the new plan.
      if (mode === 'slide' && returning.current > 0) {
        media.currentTime = Math.min(returning.current, ready.timing.durationMs / 1000)
        setPosition(media.currentTime)
      }
      setRecording(ready)
    }
    void load().catch(()=>{if(!signal.aborted)setError('Local narration unavailable. Check the matching recording and worker.')})
    return ()=>{
      controller.abort()
      media.pause()
      media.removeAttribute('src')
      media.load()
      if(resource)URL.revokeObjectURL(resource)
    }
  },[deck,line,index,entry,mode])
  const gestures = useMemo(()=>recording && deckGestures(recording,epoch),[recording,epoch])
  const pause = React.useCallback(() => { element.current?.pause(); setPlaying(false) }, [])
  useEffect(()=>{
    const onVisibility = () => { if (document.hidden) pause() }
    document.addEventListener('visibilitychange',onVisibility)
    window.addEventListener('pagehide',pause)
    return ()=>{
      document.removeEventListener('visibilitychange',onVisibility)
      window.removeEventListener('pagehide',pause)
    }
  },[pause])
  const toggle = async ()=>{
    const media=element.current
    if(!media||!recording)return
    if(!media.paused){pause();return}
    if(media.ended) media.currentTime=0
    setEpoch(++generation.current)
    try{await media.play()}catch(err){
      if (err instanceof Error && err.name==='AbortError')return
      setError('The recording could not play. Retry this slide.')
    }
  }
  const change = (next:number, turn:Turn='slide')=>{
    if (index !== next || (turn === 'slide' && mode === 'slide')) returning.current = 0
    else if (mode === 'slide') returning.current = element.current?.currentTime ?? 0
    pause()
    setRecording(undefined)
    setPosition(0)
    setIndex(next)
    setMode(turn)
    setEntry(n=>n+1)
  }
  const toggleChat = () => {
    if (!open) pause()
    else if (mode !== 'slide') change(index)
    setOpen(!open)
  }
  const timing = recording?.timing
  const ended = timing && position >= timing.durationMs/1000 - .05
  const playLabel = mode === 'answer' ? 'Play answer' : mode === 'question' ? 'Play question' : 'Play narration'
  return <main className="stock-deck" data-deck-actor={deck?.actor.id} data-deck-voice={deck?.voice} data-deck-pace={deck?.pace}>
    <header><a href="/">← Studio review</a><h1>Project review</h1>
      <button onClick={toggleChat} aria-expanded={open}>{open?'Close questions':'Questions'}</button>
    </header>
    <div className="stock-deck-workspace" data-chat={open}>
      <div className="stock-deck-page" data-layout={index} ref={canvas}>
        <section data-deck-content>
          <small>PROJECT REVIEW · {index+1} / {layouts.length}</small>
          <h2>{layout.title}</h2>
          <p>{layout.copy}</p>
        </section>
        {index===3 && ['tl','tr','bl','br'].map((corner,k)=>
          <div key={corner} data-deck-content data-corner={corner}>{['Question','Example','Source','Answer'][k]}</div>)}
        {boxes && deck && !hidden && <FloatingPresenterTile deckKey="offline-example" flagEnabledOverride={true}
          optInOverride={optIn} slideRectOverride={boxes.slide} contentRects={boxes.content} qaOpen={open}
          companionId={deck.actor.id} companionName={deck.actor.displayName}
          playback={{presenter:deck.presenter,ready:Boolean(timing),playing,toggle:()=>void toggle(),getTimingSignal:()=>timing ?? null,
            getHumanCallBehavior:()=>gestures?.() ?? null,onHide:()=>setHidden(true)}}/>}
      </div>
      {open && <aside className="stock-deck-chat">
        <h2>Questions</h2>
        <label>Choose a question
          <select value={question.line} onChange={event=>{
            const next=questions.find(row=>row.line===Number(event.target.value))
            if (!next) return
            if (mode !== 'slide') change(index)
            setQuestion(next)
          }}>
            {questions.map(row=><option key={row.line} value={row.line}>{row.text}</option>)}
          </select>
        </label>
        <p>{question.text}</p>
        <button className="deck-submit" onClick={()=>change(index,'answer')}>Ask the recorded question</button>
        <details open={mode==='question' || undefined}>
          <summary>Spoken question card</summary>
          <p>{spokenQuestion?.text}</p>
          <button onClick={()=>change(index,'question')}>Load spoken question</button>
        </details>
        {mode !== 'slide' && <>
          {mode === 'answer' && <p>{line?.text}</p>}
          {playing && <button onClick={pause}>Interrupt</button>}
          <button onClick={()=>change(index)}>Back to slide narration</button>
        </>}
      </aside>}
    </div>
    <audio ref={element} hidden onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
      onEnded={()=>setPlaying(false)} onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)}/>
    {error && <p role="alert">{error}</p>}
    <div className="stock-deck-transport">
      <button onClick={()=>change(index-1)} disabled={!index}>Previous</button>
      <button onClick={()=>change(index+1)} disabled={index===layouts.length-1}>Next</button>
      <button className="primary" disabled={!timing} onClick={()=>void toggle()}>{playing?'Pause':ended?'Replay':playLabel}</button>
      <button disabled={!timing} onClick={()=>{pause(); if(element.current)element.current.currentTime=0;setPosition(0)}}>Restart</button>
      <input type="range" aria-label="Narration position" min={0} max={(timing?.durationMs??0)/1000} step={.01}
        disabled={!timing} value={position} onChange={event=>{
          const next=Number(event.target.value)
          pause()
          setEpoch(++generation.current)
          if(element.current)element.current.currentTime=next
          setPosition(next)
        }} />
      <span>{position.toFixed(1)} s</span>
      {hidden && <button onClick={()=>setHidden(false)}>Show presenter</button>}
    </div>
    <div className="stock-deck-caption" data-clock={timing?.speechMode || 'preparing'}>
      <strong>{deck?.actor.displayName ?? 'Presenter'} · {mode==='answer'?'Recorded answer':mode==='question'?'Recorded question':'Narration'}</strong>
      <p>{line?.text}</p>
    </div>
    <footer>Slide {index+1} · Offline sample · local recordings · {timing?.speechMode || 'preparing'} · presentation and Q&amp;A opt-ins remain off for published decks</footer>
  </main>
}
