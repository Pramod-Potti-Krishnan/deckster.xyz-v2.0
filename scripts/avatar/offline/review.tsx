import React,{useEffect,useState,useSyncExternalStore} from 'react'
import {createRoot} from 'react-dom/client'
import {ProfileCompanionsSection} from '@/components/settings/profile-companions-section'
import {studioCompanionStore as store} from '@/lib/studio-companion'
import {voiceCallBus as bus} from '@/lib/studio-voice-call-ui'
import {useStudioVoiceCall,type UseStudioVoiceCallOptions} from '@/hooks/use-studio-voice-call'
import {DeckReplay} from '../scene/deck'
import {Board} from '../scene/board'
import { GuidedCall } from './guided'
import './review.css'
const mode=new URLSearchParams(location.search).get('mode')==='stream'?'stream':'standard'
const lines=new Map<number,string>()
const capture=new URLSearchParams(location.search).get('capture')
const guided=mode==='stream'&&['hold','hands_free'].includes(capture||'')?new GuidedCall(capture==='hands_free',audio,lines):null
let startRecordedTurn:(()=>void)|null=null
const metrics:unknown[]=[]
let requests=0
const trace={metrics,guided:guided?.proof,wire:{},sent:0,voice:'',get requests(){return requests}}
Object.assign(window,{reviewTrace:trace})
async function audio(voice:string,line:number,signal?:AbortSignal){
  const response=await fetch('/fixtures/voice/'+voice+'/'+line,{signal})
  if(!response.ok)throw new Error('Recording missing')
  return response.blob()
}
const replay:NonNullable<UseStudioVoiceCallOptions['replay']>={
  offlineStream:mode==='stream',onVoiceMetric:m=>metrics.push(m),
  ...(guided?{offlineSource:guided.source,onWatermark:guided.mark,bindRecordedTurn:(fn:(()=>void)|null)=>{startRecordedTurn=fn}}:{}),
  async openMic(){
    if(guided)return guided.open(sessionStorage.getItem('chat')!,store.get()).catch(e=>{guided.proof.failures++;throw e})
    return {record(){return {cancel(){},async stop(){return {blob:await audio('ava',6),durationMs:2928,peak:.38}}}},close(){}}},
  port:{
    async speak(text,opts){
      const item=[...lines].find(([,value])=>value.trim()===text.trim())
      if(!item)throw new Error('No authorized recording for this sentence')
      const preferred=opts?.voice||'ava'
      const voice=['ava','andrew','alloy'].includes(preferred)?preferred:'ava'
      trace.voice=voice
      requests++
      return {audio:await audio(voice,item[0],opts?.signal),costUsd:0}
    },
    async transcribe(blob){if(!blob.size)throw new Error('Empty recording');return {text:guided?.current().question??lines.get(6)!,costUsd:0}},
  }
}
function respond(){
  bus.frame?.({role:'assistant',type:'chat_message',message_id:crypto.randomUUID(),
    payload:{companion_state:'reporting',spoken:(guided?[guided.current().line]:[11,7,10]).map(i=>lines.get(i)).join(' ')}})
}
function Shell(){
 const [settings,show]=useState(!sessionStorage.getItem('chat'))
 const [id,setId]=useState(sessionStorage.getItem('chat'))
 const [ready,enable]=useState(false)
 const [error,fail]=useState('')
 const who=useSyncExternalStore(store.subscribe,store.get)
 const call=useStudioVoiceCall({enabled:true,sessionKey:id,connected:true,replay,sendAction:()=>false,sendTurn(text){
   bus.sent?.(text);trace.sent++;queueMicrotask(respond);return true
 }})
 const c=call.composerProps
 function lock(key:string){
   store.setSession(key)
   const wire=new URLSearchParams()
   store.handshake(wire,key)
   const companion={id:wire.get('companion_id'),name:wire.get('companion_name')}
   if(!companion.id||!companion.name){fail('Presenter lock unavailable. Return to Settings and try again.');return}
   trace.wire=Object.fromEntries(wire)
   store.echo(key,companion)
   sessionStorage.setItem('chat',key);setId(key);show(false)
 }
 useEffect(()=>{void Promise.all([store.readAccount(window.fetch.bind(window),true),fetch('/fixtures/lines').then(r=>r.json())]).then(([,rows])=>{
   for(const {lineIndex,text} of rows)lines.set(lineIndex,text)
   if(![6,11,7,10].every(i=>lines.has(i)))throw new Error()
   if(id)lock(id)
   enable(true)
 }).catch(()=>fail('Local speech or profile missing. Check the fixture inventory before replay.'))},[])
 return <main data-studio-v4-shell="true" className="review" data-current={who.id}>
  <header><div><small>DECKSTER &nbsp; / &nbsp; OFFLINE</small><h1>{settings?'Presenter settings':id?'Chat with '+who.name:'Start a conversation'}</h1></div>
   {!c?.active&&<nav>{id&&<a href="/deck">Present deck</a>}<a href={"/board?id="+who.id+"&tier=motion"}>Compare</a><button onClick={()=>show(!settings)}>{settings?'Back to chat':'Settings'}</button>
    {document.querySelector('meta[name=studio-build]')&&<a href="/settings/profile#companions">Built Studio</a>}
    <button className="accent" disabled={!ready} onClick={async()=>{await store.readAccount(window.fetch.bind(window),true);lock(crypto.randomUUID())}}>New chat</button></nav>}
  </header>
  {error&&<p role="alert">{error}</p>}
  {settings?<section className="profiles"><ProfileCompanionsSection/></section>:
    <><div className="toolbar">
      {!c?.active?<><a href="?mode=standard" aria-current={mode==='standard'}>Standard</a><a href="?mode=stream" aria-current={mode==='stream'&&!guided}>Realtime simulator</a>
      <a href="?mode=stream&capture=hold" aria-current={capture==='hold'}>Guided · hold</a>
      <a href="?mode=stream&capture=hands_free" aria-current={capture==='hands_free'}>Guided · hands-free</a>
      <button className="accent" disabled={!id||!c||c.disabled||c.busy||!ready} data-video onClick={()=>c?.onStart('video')}>Video call</button></>:
      <><b>{mode==='standard'?'Standard':'Realtime simulator'}</b>{guided?<><span data-question>{guided.next().question}</span>{capture==='hands_free'&&<button className="accent" data-automatic onClick={()=>startRecordedTurn?.()}>Start recorded turn</button>}</>:<button className="accent" disabled={c.busy} data-replay onClick={respond}>Replay answer</button>}</>}
     </div>
     {c?.active?<div className="dock">{call.dock}</div>:<section className="empty"><h2>{id?'Ready for a local call':'Choose New chat to lock your presenter'}</h2>
     <p>{guided?'Four scripted turns use a local session grant, recorded input and two verified deck answers. '+(capture==='hands_free'?'Start recorded turn simulates speech onset and automatic end detection.':'Hold to talk for a second and release.')+' Interrupt while a hand is raised, then continue.':'Tap the talk button twice in the call to send the recorded question. Replay answer repeats the response. Stop interrupts it.'}</p>{call.dock}</section>}</>}
  <footer>Local stock recordings · simulated Director and microphone · unsealed artwork · $0 provider spend</footer>
 </main>
}
createRoot(document.getElementById('root')!).render(location.pathname==='/board'?<Board/>:location.pathname==='/deck'?<DeckReplay/>:<Shell/>)
