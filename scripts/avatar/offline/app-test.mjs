// Runs only against the local synthetic QA copy of the Next pages. No access to audio devices.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43170)
const mode=process.env.MODE||'standard'
assert(['standard','stream'].includes(mode))
const tier=process.env.CALL_TIER||'motion'
assert(['motion','face'].includes(tier))
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--disable-component-update','--disable-extensions','--disable-sync','--no-first-run','--disable-breakpad','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
let fail=0
const queue=(process.env.IDS||'gabe').split(',')
const lanes=Number(process.env.APP_LANES||1)
assert(Number.isInteger(lanes)&&lanes>=1&&lanes<=4)
try{
await Promise.all(Array.from({length:lanes},async()=>{
while(queue.length){
 const id=queue.shift()
 const context=await browser.newContext({viewport:{width:1440,height:940},serviceWorkers:'block',permissions:[]})
 const page=await context.newPage()
 const errors=[],refusals=new Set()
 page.setDefaultTimeout(9500)
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
 page.on('pageerror',e=>errors.push(e.name+' '+e.message.replace(/[^A-Za-z ]/g,'').slice(0,60)))
 page.on('response',r=>{if(r.status()>=400)refusals.add(r.status()+':'+new URL(r.url()).pathname.replace(/[a-f0-9-]{20,}/g,'…').slice(0,100))})
 let snapshot=null
 let stage='settings'
 const report=async()=>({id,tier,stage,snapshot,errors,refusals:[...refusals],...await page.evaluate(()=>({state:window.avatarTest,
    build:location.pathname, video:document.querySelector('button[data-studio-chat-v2-icon-button=video],button[data-voice-mode=video]')?.disabled,
    notice:Boolean(document.querySelector('[role=alert]')),
    videoCount:document.querySelectorAll('[data-studio-chat-v2-icon-button=video]').length,
    scene:document.querySelector('canvas[data-scene-id]')?.dataset.sceneId,options:document.querySelectorAll('[role=option]').length}))})
 try{
  await page.goto(origin+'/settings/profile#companions')
  snapshot=await page.evaluate(()=>fetch('/api/version').then(r=>r.json()).then(d=>d.buildId))
  assert(snapshot)
  await page.getByLabel('Offline playback for the next call').selectOption(mode)
  const name=id[0].toUpperCase()+id.slice(1)
  const option=page.getByRole('option',{name:new RegExp('^'+name+'( |$)')})
  await option.click()
  stage='primary'
  if(!(await option.innerText()).includes('Primary')){
    await page.getByRole('button',{name:'Make primary',exact:true}).click()
    await page.getByText(name+' is now your primary companion.').waitFor()
  }
  stage='builder'
  await page.goto(origin+'/builder')
  const call=page.locator('button[data-studio-chat-v2-icon-button=video]:visible,button[data-voice-mode=video]:visible').first()
  await call.waitFor()
  stage='handshake'
  await page.waitForFunction(id=>window.avatarTest?.actor?.id===id,id)
  stage='video'
  const splash=page.getByText('Enter the Studio',{exact:true})
  if(await splash.first().isVisible())await splash.first().click()
  await page.evaluate(()=>{
    const seen = new MutationObserver(()=>{
      const c=document.querySelector('canvas[data-scene-ready=true][data-scene-id]')
      if(!c||!c.dataset.scenePose)return
      const {sceneId:id,scenePose:pose,sceneMouth:mouth}=c.dataset
      window.avatarTest.first={id,pose,mouth}
      seen.disconnect()
    })
    seen.observe(document.body,{attributes:true,childList:true,subtree:true,attributeFilter:['data-scene-ready','data-scene-id','data-scene-pose']})
  })
  await page.evaluate(()=>{
    const qa=window.avatarTest
    const observer=new MutationObserver(()=>{
      const c=document.querySelector('canvas[data-scene-ready=true]')
      if(!c||c.dataset.sceneMouth==='closed'||c.dataset.sceneTiming==='rest')return
      if(qa.firstMotion===undefined)qa.firstMotion=Math.round(performance.now())
    })
    observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-scene-mouth','data-scene-timing']})
  })
  await call.click()
  stage='loading'
  const forTier=t=>page.locator('canvas[data-scene-ready=true][data-scene-id="'+id+'"][data-scene-tier="'+t+'"]')
  let canvas=forTier('motion')
  await canvas.waitFor()
  let [initial,lips]=await canvas.evaluate(c=>[c.dataset.scenePose,c.dataset.sceneMouth])
  assert.deepEqual(await page.evaluate(()=>window.avatarTest.first),{id,pose:initial,mouth:'closed'})
  assert.equal(lips,'closed')
  const desk = ['gabe','maya','arjun','kofi','hana','noor','lucia','dottie'].includes(id)
  assert.equal(initial, desk ? 'rest' : id === 'felix' ? 'hold_calm' : 'neutral')
  const entry=initial
  if(tier==='face'){
    stage='close-up'
    await page.getByRole('button',{name:'Show close-up',exact:true}).click()
    canvas=forTier('face')
    await canvas.waitFor()
    const close=await canvas.evaluate(c=>({pose:c.dataset.scenePose,mouth:c.dataset.sceneMouth}))
    assert.equal(close.mouth,'closed')
    assert.equal(close.pose,desk?'rest':'neutral')
    initial=close.pose
  }
  stage='capture'
  await page.getByRole('button',{name:'Hold to talk',exact:true}).click({delay:950})
  await page.waitForFunction(()=>window.avatarTest.transcribed===1)
  stage='speech'
  await page.waitForFunction(()=>window.avatarTest.played>0)
  const playback=await canvas.evaluate(async(c)=>{
    const poses=[],mouths=new Set(),pixels=new Set(),bodyPixels=[]
    const actor=c.dataset.sceneId,view=c.dataset.sceneTier
    // At entry to a blend the target can still have zero weight. Observe
    // Face throughout playback, including lower muzzles below row 57.
    const faceFrames=new Set(),changedBands=new Set()
    let firstFace
    let samples=0
    const probe=document.createElement('canvas');probe.width=80;probe.height=80
    const ctx=probe.getContext('2d',{willReadFrequently:true})
    const start=performance.now();let last=0,awayMs=0,previous=start;const transitions=[]
    while(performance.now()-start<22000){
      await new Promise(r=>requestAnimationFrame(r))
      const {scenePose:pose,sceneMouth:mouth,sceneTiming:timing}=c.dataset
      if(!c.isConnected||c.dataset.sceneId!==actor||c.dataset.sceneTier!==view)throw new Error('presentation changed')
      samples++
      if(timing!=='rest')last=performance.now()
      const now=performance.now()
      if(poses.length&&poses.at(-1)!==poses[0])awayMs+=now-previous
      previous=now
      if(poses.at(-1)!==pose){
        poses.push(pose);transitions.push(Math.round(now-start))
        ctx.clearRect(0,0,80,80);ctx.drawImage(c,0,0,80,80)
        const data=ctx.getImageData(8,46,64,17).data
        let sum=2166136261
        for(let i=0;i<data.length;i++)sum=Math.imul(sum^data[i],16777619)
        bodyPixels.push(sum>>>0)
      }
      if(view==='face'&&samples%3===1){
        ctx.clearRect(0,0,80,80)
        ctx.drawImage(c,0,0,80,80)
        const data=ctx.getImageData(10,0,60,80).data
        firstFace??=data
        let sum=2166136261
        for(let i=0;i<data.length;i++){
          if(data[i]!==firstFace[i])changedBands.add(Math.floor(i/2400))
          sum=Math.imul(sum^data[i],16777619)
        }
        faceFrames.add(sum>>>0)
      }
      if(!mouths.has(mouth)){
        ctx.drawImage(c,0,0,80,80)
        const data=ctx.getImageData(20,10,40,48).data
        let sum=0;for(let i=0;i<data.length;i+=4)sum=Math.imul(sum,31)+data[i]|0
        pixels.add(sum)
      }
      mouths.add(mouth)
      if(last&&performance.now()-last>700&&window.avatarTest.played===3)break
    }
    return {actor,view,samples,faceFrames:faceFrames.size,changedBands:[...changedBands].sort(),poses,transitions,bodyPixels,awayMs:Math.round(awayMs),pixels:pixels.size,mouths:mouths.size,final:c.dataset.sceneMouth}
  })
  let restored
  if(tier==='face'){
    stage='full-length'
    await page.getByRole('button',{name:'Show full length',exact:true}).click()
    const full=forTier('motion')
    await full.waitFor()
    restored=await full.evaluate(c=>({pose:c.dataset.scenePose,mouth:c.dataset.sceneMouth}))
    assert.deepEqual(restored,{pose:entry,mouth:'closed'})
  }
  const record=await report()
  const beats=playback.poses.filter((p,i,a)=>p!==initial&&a[i-1]===initial).length
  const sound=record.state.metrics
  const observed=record.state.timeline.filter(([name])=>name==='playing').length===3&&Number.isFinite(record.state.firstMotion)
  const correctMode=observed&&record.state.mode===mode&&(mode==='stream'?sound.first_pcm?.count===3&&!sound.error:!sound.first_pcm&&sound.playing?.count===3)
  const bodyMoved=playback.bodyPixels.some(hash=>hash!==playback.bodyPixels[0])
  const deskMotion=initial!=='rest'||(playback.bodyPixels.at(-1)===playback.bodyPixels[0]&&
    (playback.awayMs>=2000&&playback.awayMs<=3000))
  const movement=tier==='face'
    ? beats===0&&playback.poses.length===1&&playback.awayMs===0
    : beats===2&&bodyMoved&&deskMotion
  const pass=correctMode&&movement&&playback.samples>0&&playback.actor===id&&playback.view===tier&&record.state.played===3&&record.state.turns===1&&!record.state.errors.length&&!errors.length&&!record.refusals.some(path=>/:(?:\/api\/avatar|\/companions|\/api\/studio\/voice|\/avatar-stream|\/speech-shapes|\/_next\/static)\//.test(path))&&
   (tier==='face'?playback.faceFrames>3:playback.pixels>3)&&playback.mouths>3&&playback.poses.at(-1)===initial&&playback.final==='closed'
  if(!pass)fail++
  console.log(JSON.stringify({...record,entry,initial,beats,playback,restored,pass}))
 }catch(e){
   fail++;console.log(JSON.stringify({...await report(),error:e.name,assertion:e.code||null,pass:false}))
 }finally{await context.close()}
}
}))
}finally{await browser.close()}
if(fail)process.exitCode=1
