// Loaded only in a loopback QA snapshot. Never compiled into Studio.
(() => {
  if (location.hostname !== '127.0.0.1' || location.protocol !== 'http:') throw Error('Loopback only')
  const lines = fetch('/fixtures/lines').then(r=>r.json())
  const state = {opened:0,turns:0,actor:null,transcribed:0,played:0,errors:[]}
  const params=new URLSearchParams(location.search)
  const selected=params.get('replay')
  // Match the guided local recording library. Only scripted text crosses the
  // transcription boundary. Do not expose this control in a built deployment.
  const prompts=[
    ['Which page would you keep?',11,'Stop as the gesture rises.'],
    ['How could we show all three sites?',10,'Let the answer finish.'],
    ['How did revenue compare with plan?',1,'Listen to the slide answer.'],
    ['What does the first chart show?',5,'Let the last answer finish.'],
  ]
  if(location.pathname==='/settings/profile' && params.has('tour'))
    sessionStorage.setItem('avatarQATour',params.get('tour')==='1'?'1':'0')
  const guided=sessionStorage.getItem('avatarQATour')==='1'
  const route=guided?{requests:0,slides:0,replies:0,complete:0,mode:'recorded',parts:[]}:null
  if(route)state.tour=route
  let update=()=>{}
  let pending=null,answerDone=0,owner=null
  if(location.pathname==='/settings/profile' && ['standard','stream'].includes(selected))
    sessionStorage.setItem('avatarQAPlayback',selected)
  state.mode=sessionStorage.getItem('avatarQAPlayback')==='stream'?'stream':'standard'
  state.metrics={}
  state.timeline=[]
  state.metric=({stage,atMs,value})=>{
    if(!/^[a-z_]{1,24}$/.test(stage)||!Number.isFinite(atMs))return
    const line=state.metrics[stage]??={count:0,firstMs:Math.round(atMs)}
    line.count++
    if(route&&stage==='ended'){route.complete++;answerDone=state.turns;update()}
    if(state.timeline.length<256&&['audio_ready','aligned','fallback','playing','first_pcm','first_audible','degraded_ms','buffer_ms','ended','interrupted','error'].includes(stage)){
      state.timeline.push([stage,Math.round(atMs),Math.round(performance.now()),Number.isFinite(value)?Math.round(value):null])
    }
  }
  window.avatarTest = state
  // Real audio capture adapter, MediaRecorder and WAV conversion, with a stock
  // recording as the sole device input. The server also denies hardware access.
  const audio = fetch('/fixtures/voice/ava/6').then(r=>r.arrayBuffer())
  const input = {async getUserMedia(){
    const ctx=new AudioContext()
    const output=ctx.createMediaStreamDestination()
    const source=ctx.createBufferSource()
    source.buffer=await ctx.decodeAudioData((await audio).slice(0))
    source.loop=true
    source.connect(output)
    source.start()
    await ctx.resume()
    const track=output.stream.getAudioTracks()[0]
    const end=track.stop.bind(track)
    track.stop=()=>{end();source.stop();void ctx.close()}
    return output.stream
  }}
  Object.defineProperty(navigator,'mediaDevices',{value:input})
  class Director extends EventTarget {
    static CONNECTING=0; static OPEN=1; static CLOSING=2; static CLOSED=3
    CONNECTING=0; OPEN=1; CLOSING=2; CLOSED=3; readyState=0; bufferedAmount=0; protocol=''
    constructor(url){
      super()
      const params=new URL(url).searchParams
      this.key=params.get('session_id')
      const id=params.get('companion_id'),name=params.get('companion_name')
      const actors='bob sage ember rook penny vera juno felix tao ollie clover ziggy maya arjun gabe kofi hana noor lucia dottie'.split(' ')
      if(!this.key || !actors.includes(id) || name!==id[0].toUpperCase()+id.slice(1)) {
        state.errors.push('invalid identity'); setTimeout(()=>this.close(1008),0);return
      }
      const k='qa-lock-'+this.key
      this.actor=JSON.parse(sessionStorage.getItem(k)||'null')||{id,name}
      sessionStorage.setItem(k,JSON.stringify(this.actor))
      this.url='ws://127.0.0.1/ws'
      setTimeout(()=>{
        if(this.readyState!==0)return
        this.readyState=1;state.opened++;state.actor=this.actor;owner=this
        this.emit(new Event('open'))
        this.deliver('sync_response',{action:'skip_history',message_count:0,current_state:'INIT',has_strawman:false,companion:this.actor})
      },40)
    }
    emit(e){this['on'+e.type]?.(e);this.dispatchEvent(e)}
    deliver(type,payload){
      if(this.readyState!==1)return
      const message={session_id:this.key,role:'assistant',timestamp:new Date().toISOString(),message_id:crypto.randomUUID(),type,payload}
      this.emit(new MessageEvent('message',{data:JSON.stringify(message)}))
    }
    async send(data){
      if(data==='ping'){this.emit(new MessageEvent('message',{data:'pong'}));return}
      const request=JSON.parse(data)
      if(request.type!=='user_message')return
      const text=(await lines).map(row=>row.text)
      if(route){
        // Admit exactly one scripted turn after the recorded capture and
        // only to the Director fixture of this locked conversation.
        const seq=state.turns
        if(pending!==seq||seq>=prompts.length||owner!==this||state.actor?.id!==this.actor.id||this.readyState!==1)return
        pending=null
        const index=prompts[seq][1]
        const speech=text[index]
        if(!speech){state.errors.push('unavailable recording');update();return}
        state.turns++
        route.requests++
        update()
        setTimeout(()=>{
          if(owner!==this||this.readyState!==1||state.turns!==seq+1||state.actor?.id!==this.actor.id)return
          if(seq>=2)route.slides++
          route.replies++
          this.deliver('chat_message',{text:speech,spoken:speech,companion_state:'reporting',format:'text',sub_title:null,list_items:null})
        },160)
        return
      }
      const speech=(state.turns++ ? [5,1] : [11,7,10]).map(i=>text[i]).join(' ')
      setTimeout(()=>this.deliver('chat_message',{text:speech,spoken:speech,companion_state:'reporting',format:'text',sub_title:null,list_items:null}),160)
    }
    close(code=1000){
      if(this.readyState>=2)return
      this.readyState=3
      this.emit(new CloseEvent('close',{code,wasClean:true}))
    }
  }
  window.WebSocket=Director
  const original=window.fetch.bind(window)
  window.fetch=async (url,init)=>{
    const path=new URL(typeof url==='string'?url:url.url||url,location.href)
    if(path.origin!==location.origin)throw Error('No external requests in replay')
    // Never send recordings, typed content or session mutations to any server.
    if(path.pathname==='/api/studio/voice/transcribe'){
      const file=init?.body?.get('audio')
      if(!file?.size||file.type!=='audio/wav')return new Response(null,{status:400})
      if(route){
        if(state.turns>=prompts.length||pending!==null)return new Response(null,{status:409})
        pending=state.turns
        state.transcribed++
        return Response.json({text:prompts[pending][0]})
      }
      state.transcribed++
      return Response.json({text:(await lines).find(row=>row.lineIndex===6).text})
    }
    if(path.pathname==='/api/studio/voice/speak'){
      const {text,voice}=JSON.parse(init.body)
      const line=(await lines).find(row=>row.text.trim()===text.trim())
      if(!line||!['ava','andrew','alloy'].includes(voice)){
        state.errors.push(line?'unsupported stock voice':'unavailable recording')
        return new Response(null,{status:404})
      }
      if(route){
        const seq=state.turns-1
        if(!prompts[seq]||line.lineIndex!==prompts[seq][1]||route.parts.length!==seq){
          state.errors.push('unexpected spoken segment');update()
          return new Response(null,{status:409})
        }
        route.parts.push([seq,voice,line.lineIndex])
      }
      state.played++
      return original('/fixtures/voice/'+voice+'/'+line.lineIndex,{signal:init?.signal})
    }
    if(/^\/api\/sessions\/[a-zA-Z0-9_-]+(\/messages)?$/.test(path.pathname)&&['POST','PATCH','PUT'].includes(init?.method))
      return Response.json({success:true,session:{id:path.pathname.split('/')[3]},messages:[]})
    if(path.pathname==='/api/sessions'&&init?.method==='POST'){
      const row=JSON.parse(init.body)
      return Response.json({session:{...row,id:row.sessionId,status:'active',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),messages:[]},created:true},{status:201})
    }
    return original(url,init)
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const ribbon=document.createElement('aside')
    ribbon.style.cssText='position:fixed;bottom:8px;left:8px;z-index:2147483646;border-radius:9px;padding:7px 10px;background:#142e28;color:white;font:12px system-ui;box-shadow:0 1px 4px #0002'
    ribbon.innerHTML='Offline · recorded mic &nbsp; <a style="color:#aff3df" href="/settings/profile#companions">Settings</a> &nbsp; <a style="color:#aff3df" href="/builder">Studio</a> &nbsp; <a style="color:#aff3df" href="/">Compare modes</a>'
    if(location.pathname==='/settings/profile'){
      const choice=document.createElement('select')
      choice.setAttribute('aria-label','Offline playback for the next call')
      choice.style.cssText='margin-left:10px;padding:4px;color:#182925;background:white;border-radius:4px'
      choice.add(new Option('Standard · recorded','standard'))
      choice.add(new Option('Realtime · simulated','stream'))
      choice.value=state.mode
      choice.onchange=()=>sessionStorage.setItem('avatarQAPlayback',choice.value)
      ribbon.append(choice)
      const walkthrough=document.createElement('select')
      walkthrough.setAttribute('aria-label','Recorded conversation')
      walkthrough.style.cssText=choice.style.cssText
      walkthrough.add(new Option('One answer','0'))
      walkthrough.add(new Option('Four turns','1'))
      walkthrough.value=guided?'1':'0'
      walkthrough.onchange=()=>sessionStorage.setItem('avatarQATour',walkthrough.value)
      ribbon.append(walkthrough)
      ribbon.style.maxWidth='calc(100vw - 16px)'
    } else {
      ribbon.append(state.mode==='stream'?' · Realtime simulator':' · Standard')
      if(route){
        document.addEventListener('click',event=>{
          if(event.target.closest?.('button[aria-label="Stop"]')){answerDone=state.turns;update()}
        },true)
        const next=document.createElement('div')
        next.setAttribute('role','status')
        next.style.cssText='padding-top:6px;max-width:min(316px,80vw);line-height:1.45'
        ribbon.append(next)
        update=()=>{
          const seq=state.turns
          const label=prompts[seq]
          next.textContent=state.errors.length?'Replay unavailable. Check the local recordings.':
            seq===1&&!answerDone?'Stop as the gesture rises. Next, hold to talk for the follow-up.':
            seq>answerDone?'Turn '+seq+' of 4 · '+prompts[seq-1][2]:
            label?'Hold to talk · '+(seq+1)+' of 4 · '+label[0]+' '+label[2]:
            'End this call. Choose the other mode in Settings, then reopen Studio.'
        }
        update()
      }
    }
    document.body.append(ribbon)
  })
})()
