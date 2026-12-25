// Normal built call only. Keep all voice text and decoded media in the page.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {statfsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43182)
function safe(){
 const {bavail,bsize}=statfsSync('.')
 assert(bavail*bsize>=8*1024**3)
 assert(Number(/free percentage: (\d+)%/.exec(execFileSync('/usr/bin/memory_pressure',['-Q'],{encoding:'utf8'}))?.[1])>=25)
}
safe()
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--mute-audio','--disable-background-networking','--disable-component-update','--disable-extensions','--disable-sync','--no-first-run','--disable-breakpad','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
let fail=0
const timer=setInterval(()=>{try{safe()}catch{fail++;browser.close()}},1200)
async function test(id,mode) {
 const ctx=await browser.newContext({viewport:{width:1440,height:940},serviceWorkers:'block',permissions:[]})
 const page=await ctx.newPage()
 page.setDefaultTimeout(9000)
 let outside=0,errors=0,stage='entry',build
 const records=[]
 page.on('pageerror',()=>errors++)
 await page.route('**/*',r=>{
   if(r.request().url().startsWith(origin+'/'))return r.continue()
   outside++
   return r.abort()
 })
 const button=name=>page.getByRole('button',{name,exact:true})
 const stats=()=>page.evaluate(()=>{const a=window.avatarTest
   return a&&{mode:a.mode,actor:a.actor?.id,turns:a.turns,played:a.played,transcribed:a.transcribed,tour:a.tour,metrics:a.metrics,errors:a.errors.length}
 })
 try{
   await page.goto(origin+'/start')
   await page.locator('a[href*="replay='+mode+'&tour=1"]').click()
   build=await page.evaluate(()=>fetch('/api/version').then(r=>r.json()).then(v=>v.buildId))
   assert(build)
   stage='settings'
   assert.equal(await page.getByLabel('Recorded conversation').inputValue(),'1')
   assert.equal(await page.getByLabel('Offline playback for the next call').inputValue(),mode)
   const name=id[0].toUpperCase()+id.slice(1)
   const option=page.getByRole('option',{name:new RegExp('^'+name+'( |$)')})
   await option.click()
   if(!(await option.innerText()).includes('Primary')){
     await button('Make primary').click()
     await page.getByText(name+' is now your primary companion.').waitFor()
   }
   stage='builder'
   await page.locator('aside a[href="/builder"]').last().click()
   const call=page.locator('button[data-studio-chat-v2-icon-button=video]:visible,button[data-voice-mode=video]:visible').first()
   await call.waitFor()
   await page.waitForFunction(id=>window.avatarTest?.actor?.id===id,id)
   const splash=page.getByText('Enter the Studio',{exact:true})
   if(await splash.first().isVisible())await splash.first().click()
   await call.click()
   const canvas=page.locator('canvas[data-scene-ready=true][data-scene-tier=motion][data-scene-id="'+id+'"]')
   await canvas.waitFor()
   const initial=await canvas.evaluate(c=>[c.dataset.scenePose,c.dataset.sceneMouth])
   assert.equal(initial[1],'closed')
   assert.equal(initial[0],['maya','gabe','arjun','kofi','noor','hana','lucia','dottie'].includes(id)?'rest':id==='felix'?'hold_calm':'neutral')
   for(let i=0;i<4;i++){
     stage='input-'+i
     const start=await page.evaluate(()=>performance.now())
     await button('Hold to talk').click({delay:900})
     stage='speech-'+i
     await page.waitForFunction(n=>window.avatarTest.metrics.playing?.count===n,i+1)
     stage='paint-'+i
     const row=await canvas.evaluate(async(c,{i,start,initial})=>{
       const begin=performance.now(),stop=document.querySelector('button[aria-label="Stop"]')
       const data={turn:i+1,poses:[],mouths:0,firstMotionMs:null,cutMs:null,closedMs:null,restMs:null,done:false}
       const a=window.avatarTest
       const shapes=new Set()
       let cut,ended,lift
       while(performance.now()-begin<10000){
         await new Promise(r=>requestAnimationFrame(r))
         const now=performance.now()
         if(!c.isConnected||c.dataset.sceneId!==a.actor.id)throw Error()
         const pose=c.dataset.scenePose,mouth=c.dataset.sceneMouth
         if(data.poses.at(-1)!==pose)data.poses.push(pose)
         shapes.add(mouth)
         if(mouth!=='closed')data.firstMotionMs??=Math.round(now-start)
         if(i===0&&!cut&&pose!==initial){
           lift??=now
           if(now-lift>=160&&!stop.disabled){cut=performance.now();stop.click();data.cutMs=Math.ceil(cut-begin)}
         }
         if(cut){
           if(mouth==='closed')data.closedMs??=Math.ceil(now-cut)
           if(pose===initial)data.restMs??=Math.ceil(now-cut)
           if(data.closedMs!=null&&mouth!=='closed'||data.restMs!=null&&pose!==initial)throw Error()
           if(now-cut>950)break
         }else if(i>0&&a.tour.complete>=i){
           ended??=now
           if(now-ended>=750)break
         }
       }
       data.done=!!(cut||ended)&&c.dataset.scenePose===initial&&c.dataset.sceneMouth==='closed'
       data.mouths=shapes.size
       return data
     },{i,start,initial:initial[0]})
     records.push(row)
     // Finish all four turns even on a degraded recording. Keep the
     // strict mouth check separate and fail this run if it is not met.
     assert(row.done&&row.firstMotionMs!==null)
     if(!i)assert(row.closedMs!==null&&row.closedMs<=100&&row.restMs!==null&&row.restMs<=700)
     if(i===0)await page.waitForTimeout(700)
   }
   stage='cleanup'
   await button('End call').click()
   await canvas.waitFor({state:'detached'})
   const result=await stats()
   assert.equal(result.tour.complete,3)
   for(const key of ['requests','replies'])assert.equal(result.tour[key],4)
   assert.deepEqual(result.tour.parts.map(r=>r[2]),[11,10,1,5])
   assert.equal(new Set(result.tour.parts.map(r=>r[1])).size,1)
   assert.equal(result.tour.slides,2)
   assert.equal(result.transcribed,4)
   assert.equal(result.played,4)
   assert.equal(result.mode,mode)
   assert.equal(result.actor,id)
   assert.equal(result.errors+outside+errors,0)
   assert.equal(result.metrics.first_pcm?.count??0,mode==='stream'?4:0)
   const varied=records.every(row=>row.mouths>=3)
   if(!varied)fail++
   console.log(JSON.stringify({id,mode,build,records,pass:varied,conversation:true,
     quality:result.metrics.fallback||result.metrics.degraded_ms?'degraded':'prepared',outside,result}))
   return result.tour.parts
 }catch(e){
   fail++
   console.log(JSON.stringify({id,mode,build,stage,records,outside,errors,pass:false,error:e.name,result:await stats().catch(()=>null)}))
 }finally{await ctx.close()}
}
try{
 await Promise.all((process.env.IDS||'gabe,bob,tao,maya').split(',').map(async id=>{
   const a=await test(id,'standard'),b=await test(id,'stream')
   if(!a||!b||JSON.stringify(a)!==JSON.stringify(b))fail++
 }))
}finally{clearInterval(timer);await browser.close()}
if(fail)process.exitCode=1
