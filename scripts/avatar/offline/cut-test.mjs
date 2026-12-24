// Stock-only interruption study on the real call control and canvas in the offline component harness.
// No media retention, device input or word logging. The virtual output test separately scores the audio tail.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {statfsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43180)
const guard=()=>{
 const fs=statfsSync('.')
 assert(fs.bavail*fs.bsize>=8*1024**3)
 assert(Number(execFileSync('/usr/bin/memory_pressure',['-Q'],{encoding:'utf8'}).match(/free percentage: (\d+)%/)?.[1])>=25)
}
guard()
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--disable-breakpad','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
const queue=['gabe','bob','tao','maya','hana','arjun']
let failures=0
try{
 await Promise.all([1,2,3].map(async()=>{
  while(queue.length){
   const id=queue.shift(),name=id[0].toUpperCase()+id.slice(1)
   const page=await browser.newPage({viewport:{width:1440,height:900},permissions:[],serviceWorkers:'block'})
   const errors=[]
   let stage='open'
   page.on('pageerror',e=>errors.push(e.name))
   page.setDefaultTimeout(12000)
   await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
   const btn=name=>page.getByRole('button',{name,exact:true})
   try{
    await page.goto(origin+'/?mode=stream')
    const choice=page.getByRole('option',{name:new RegExp('^'+name+'( |$)')})
    await choice.click()
    if(!(await choice.innerText()).includes('Primary')){
      await btn('Make primary').click()
      await page.getByText(name+' is now your primary companion.').waitFor()
    }
    await btn('New chat').click()
    await page.locator('[data-video]:enabled').click()
    const canvas=page.locator('canvas[data-scene-ready=true][data-scene-id="'+id+'"]')
    await canvas.waitFor()
    // One conversational turn per cut. A fresh input turn re-arms semantic spacing.
    for(const target of [60,620,1100,2040,3550]){
      guard()
      stage='speech-'+target
      const before=await page.evaluate(()=>window.reviewTrace.sent)
      await btn('Hold to talk').click({delay:770})
      await page.waitForFunction(n=>window.reviewTrace.sent===n+1,before)
      const cut=await canvas.evaluate(async(c,target)=>{
        const frame=()=>new Promise(ok=>requestAnimationFrame(ok))
        const s=document.querySelector('button[aria-label="Stop"]')
        const probe=document.createElement('canvas')
        probe.width=120;probe.height=90
        const ctx=probe.getContext('2d',{willReadFrequently:true})
        function hash(){
          ctx.clearRect(0,0,120,90);ctx.drawImage(c,0,0,120,90)
          const rgb=ctx.getImageData(10,52,100,22).data
          let h=2166136261
          for(const n of rgb)h=Math.imul(h^n,16777619)
          return h>>>0
        }
        const seen=performance.now()
        let start,rest=hash(),initial=c.dataset.scenePose
        if(initial!=='neutral'&&initial!=='rest')throw Error('busy')
        while(performance.now()-seen<8500){
          if(c.dataset.sceneTiming!=='rest')start??=performance.now()
          if(start!==undefined&&performance.now()-start>=target&&!s.disabled)break
          await frame()
        }
        if(start===undefined||s.disabled||c.dataset.sceneTiming==='rest')throw Error('start')
        const active=initial!==c.dataset.scenePose
        const wasOpen=c.dataset.sceneMouth!=='closed'
        const changed=rest!==hash()
        const t=performance.now(),clocks=window.reviewTrace.metrics.length
        s.click()
        let closedMs=null,restMs=null,reopened=false,raisedAgain=false,samples=0
        while(performance.now()-t<860){
          await frame()
          samples++
          const elapsed=Math.ceil(performance.now()-t)
          if(c.dataset.sceneMouth==='closed'&&c.dataset.sceneTiming==='rest')closedMs??=elapsed
          else if(closedMs!==null)reopened=true
          if(c.dataset.scenePose===initial&&hash()===rest)restMs??=elapsed
          else if(restMs!==null)raisedAgain=true
        }
        const stale=window.reviewTrace.metrics.slice(clocks).filter(m=>m.stage==='playing').length
        return {target,observed:Math.round(t-start),active,changed,wasOpen,closedMs,restMs,samples,stale,reopened,raisedAgain}
      },target)
      const pass=!errors.length&&cut.samples>5&&cut.closedMs!==null&&cut.closedMs<=100&&cut.restMs!==null&&cut.restMs<=700&&
         !cut.reopened&&!cut.raisedAgain&&!cut.stale&&(!cut.active||cut.changed)
      console.log(JSON.stringify({id,...cut,pass}))
      if(!pass)failures++
      // Allow the minimum interval between semantic cues across turns.
      await page.waitForTimeout(Math.max(0,3300-target-860-700))
    }
   }catch(e){failures++;console.log(JSON.stringify({id,stage,error:e.name,errors,pass:false}))}
   finally{await page.close()}
  }
 }))
}finally{await browser.close()}
if(failures)process.exitCode=1
