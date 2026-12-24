// Runs only against the local synthetic QA copy of the Next pages. No access to audio devices.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43170)
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--disable-component-update','--disable-extensions','--disable-sync','--no-first-run','--disable-breakpad','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
let fail=0
try{
for (const id of (process.env.IDS||'gabe').split(',')){
 const context=await browser.newContext({viewport:{width:1440,height:940},serviceWorkers:'block',permissions:[]})
 const page=await context.newPage()
 const errors=[],refusals=new Set()
 page.setDefaultTimeout(9500)
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
 page.on('pageerror',e=>errors.push(e.name+' '+e.message.replace(/[^A-Za-z ]/g,'').slice(0,60)))
 page.on('response',r=>{if(r.status()>=400)refusals.add(r.status()+':'+new URL(r.url()).pathname.replace(/[a-f0-9-]{20,}/g,'…').slice(0,100))})
 let stage='settings'
 const report=async()=>({id,stage,errors,refusals:[...refusals],...await page.evaluate(()=>({state:window.avatarTest,
    build:location.pathname, video:document.querySelector('button[data-studio-chat-v2-icon-button=video],button[data-voice-mode=video]')?.disabled,
    notice:document.querySelector('[role=alert]')?.innerText?.slice(-100),summary:document.body.innerText.slice(-380),
    videoCount:document.querySelectorAll('[data-studio-chat-v2-icon-button=video]').length,
    scene:document.querySelector('canvas[data-scene-id]')?.dataset.sceneId,options:document.querySelectorAll('[role=option]').length}))})
 try{
  await page.goto(origin+'/settings/profile#companions')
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
  await call.click()
  stage='loading'
  const canvas=page.locator('canvas[data-scene-ready=true][data-scene-id="'+id+'"]')
  await canvas.waitFor()
  const [initial,lips]=await canvas.evaluate(c=>[c.dataset.scenePose,c.dataset.sceneMouth])
  assert.equal(lips,'closed')
  assert(['rest','neutral'].includes(initial))
  stage='capture'
  await page.getByRole('button',{name:'Hold to talk',exact:true}).click({delay:950})
  await page.waitForFunction(()=>window.avatarTest.transcribed===1)
  stage='speech'
  await page.waitForFunction(()=>window.avatarTest.played>0)
  const playback=await canvas.evaluate(async(c)=>{
    const poses=[],mouths=new Set(),pixels=new Set()
    const probe=document.createElement('canvas');probe.width=80;probe.height=80
    const ctx=probe.getContext('2d',{willReadFrequently:true})
    const start=performance.now();let last=0
    while(performance.now()-start<22000){
      await new Promise(r=>requestAnimationFrame(r))
      const {scenePose:pose,sceneMouth:mouth,sceneTiming:timing}=c.dataset
      if(timing!=='rest')last=performance.now()
      if(poses.at(-1)!==pose)poses.push(pose)
      if(!mouths.has(mouth)){
        ctx.drawImage(c,0,0,80,80)
        const data=ctx.getImageData(20,10,40,48).data
        let sum=0;for(let i=0;i<data.length;i+=4)sum=Math.imul(sum,31)+data[i]|0
        pixels.add(sum)
      }
      mouths.add(mouth)
      if(last&&performance.now()-last>700&&window.avatarTest.played===3)break
    }
    return {poses,pixels:pixels.size,mouths:mouths.size,final:c.dataset.sceneMouth}
  })
  const record=await report()
  const beats=playback.poses.filter((p,i,a)=>p!==initial&&a[i-1]===initial).length
  const pass=record.state.played===3&&record.state.turns===1&&!record.state.errors.length&&!errors.length&&!record.refusals.some(path=>/:(?:\/api\/avatar|\/companions|\/api\/studio\/voice|\/avatar-stream|\/speech-shapes|\/_next\/static)\//.test(path))&&beats===2&&
   playback.pixels>3&&playback.mouths>3&&playback.poses.at(-1)===initial&&playback.final==='closed'
  if(!pass)fail++
  console.log(JSON.stringify({...record,initial,beats,playback,pass}))
 }catch(e){
   fail++;console.log(JSON.stringify({...await report(),error:e.name,detail:e.message?.slice(0,360),pass:false}))
 }finally{await context.close()}
}
}finally{await browser.close()}
if(fail)process.exitCode=1
