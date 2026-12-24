// Run as a module in the isolated Playwright host. Never save audio, text, cookies or private paths.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {strict as assert} from 'node:assert'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43170)
const mode=process.env.MODE||'standard'
const all='gabe bob tao maya arjun kofi hana noor lucia dottie sage ember rook penny vera juno felix ollie clover ziggy'.split(' ')
const selected=process.env.IDS?.split(',')||all
assert(selected.every(id=>all.includes(id)))
const sizes={wide:[1440,900],medium:[1024,768],phone:[390,844]}
const parallel=Number(process.env.APP_LANES||1)
assert(Number.isInteger(parallel)&&parallel>=1&&parallel<=5)
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--disable-component-update','--disable-extensions','--disable-sync','--no-first-run','--disable-breakpad']})
let failures=0
const emit=data=>console.log(JSON.stringify(data))
try{
for(const size of (process.env.SIZES||'wide').split(',')){
 const targets=selected.slice()
 await Promise.all(Array.from({length:parallel},async()=>{
 const [width,height]=sizes[size]
 const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'})
 let page=await context.newPage()
 const blocked=[]
 await page.route('**/*',route=>{
   if(route.request().url().startsWith(origin+'/'))return route.continue()
   blocked.push('external');return route.abort()
 })
 page.on('response',response=>{if(response.status()>=400)blocked.push('http '+response.status()+' '+new URL(response.url()).pathname.slice(-60))})
 page.on('pageerror',e=>blocked.push('exception '+e.name+' '+(e.message.match(/^[a-zA-Z0-9_ .:-]{1,75}$/)?.[0]??'redacted')+' '+(e.stack?.split('\n')[1]?.match(/(?:review\.js|worker\.ts):[0-9:]+/)?.[0]??'')))
 page.setDefaultTimeout(12500)
 const btn=name=>page.getByRole('button',{name,exact:true})
 const open=async(id)=>{
    const label=id[0].toUpperCase()+id.slice(1)
    await page.waitForSelector('nav button.accent:enabled')
    if(!await page.locator('.profiles').count())await btn('Settings').click()
    const option=page.getByRole('option',{name:new RegExp('^'+label+'( |$)')})
    await option.waitFor()
    await page.waitForLoadState("networkidle")
    await page.getByRole('searchbox').fill(label)
    await page.getByRole('searchbox').press('ArrowDown')
    await page.getByRole('listbox').press('Enter')
    if(!((await option.innerText()).includes('Primary'))){
       await btn('Make primary').click()
       await page.getByText(label+' is now your primary companion.').waitFor()
    }
    await btn('New chat').click()
    await page.locator('main[data-current="'+id+'"]').waitFor()
    assert.deepEqual(await page.evaluate(()=>window.reviewTrace.wire),{companion_id:id,companion_name:label})
    await page.locator('[data-video]').click()
 }
 const check=async(id,tier)=>{
    const element=page.locator('canvas[data-scene-ready=true][data-scene-id="'+id+'"][data-scene-tier="'+tier+'"]')
    await element.waitFor()
    await page.waitForFunction(sel=>{const c=document.querySelector(sel);return c&&Number(getComputedStyle(c).opacity)>.95},'canvas[data-scene-ready=true][data-scene-tier="'+tier+'"]')
    const output=await element.evaluate(c=>{
      let b=c.getBoundingClientRect(),p=c.closest('.studio-voice-canvas').getBoundingClientRect()
      return {pose:c.dataset.scenePose,mouth:c.dataset.sceneMouth,visible:Math.round(Math.min(b.width,p.width)*Math.min(b.height,p.height)),support:c.dataset.sceneSupport}
    })
    assert(output.visible>16000,'occluded')
    assert.equal(output.mouth,'closed','first mouth')
    assert(!await page.locator('select[data-studio-voice-profile-select],select.studio-voice-pack').count(),'in-call picker')
    if(blocked.length)throw Error(blocked.join(' '))
    return output
 }
 const speak=async(id,tier,first)=>{
    const before=await page.evaluate(()=>window.reviewTrace.sent)
    const talk=btn('Hold to talk')
    await talk.click({delay:520})
    await page.waitForFunction(n=>window.reviewTrace.sent===n+1,before)
    const result=await page.evaluate(async({initial})=>{
      const t0=performance.now(),tone=new Set(),marks=[],poses=[],pixels=new Set(),mouths=new Set(),lower=new Set()
      let last='',lastPose='',end=0,frames=0
      const probe=document.createElement('canvas');probe.width=96;probe.height=80
      const ctx=probe.getContext('2d',{willReadFrequently:true})
      function hash(bytes){let h=2166136261;for(let i=0;i<bytes.length;i+=4)h=Math.imul(h^bytes[i],16777619);return h>>>0}
      while(performance.now()-t0<24500){
        await new Promise(r=>requestAnimationFrame(r))
        const c=document.querySelector('canvas[data-scene-ready=true]')
        if(!c)continue
        const {sceneMouth:m,scenePose:p,sceneTiming:t}=c.dataset
        const time=Math.round(performance.now()-t0)
        const state=document.querySelector('[data-voice-scene]').dataset.voiceScene
        if(t!=='rest'){tone.add(t);end=time}
        if(p!==lastPose){poses.push([time,p]);lastPose=p}
        const key=[p,m,t].join('/')
        if(key!==last){
          ctx.drawImage(c,0,0,96,80)
          const full=hash(ctx.getImageData(17,1,62,76).data)
          const body=hash(ctx.getImageData(22,44,52,23).data)
          marks.push([time,m,p,t,full,body]);last=key
          pixels.add(full);lower.add(body);mouths.add(m)
        }
        frames++
        if(end&&time-end>700&&state!=='speaking')break
      }
      const beats=poses.filter(([,p],i)=>p!==initial&&poses[i-1]?.[1]===initial).length
      const awayMs=poses.reduce((sum,[t,p],i)=>sum+(p===initial||!poses[i+1]?0:poses[i+1][0]-t),0)
      return {frames,awayMs,voice:window.reviewTrace.voice,aligned:[...tone],poses,beats,mouths:mouths.size,pixels:pixels.size,lower:lower.size,marks}
    },{initial:first.pose})
    const reasons=[]
    if(result.mouths<3||result.pixels<3)reasons.push('frozen')
    if(result.aligned.length!==1||result.aligned[0]!=='aligned')reasons.push('timing')
    if(result.beats!==(tier==='motion'?2:0))reasons.push('beats')
    if(tier==='motion'&&first.pose==='rest'&&mode==='standard'&&(result.awayMs<2000||result.awayMs>3000))reasons.push('desk duration')
    if(tier==='motion'&&result.lower<2)reasons.push('body pixels')
    if(result.poses.at(-1)?.[1]!==first.pose||result.marks.at(-1)?.[1]!=='closed'||result.marks.at(-1)?.[3]!=='rest')reasons.push('return')
    if(blocked.length)reasons.push(...blocked)
    if(reasons.length)failures++
    emit({id,tier,size,mode,first,...result,reasons})
 }
 while(targets.length){
  const id=targets.shift()
  blocked.length=0
  try{
   if(page.url()==='about:blank'||failures)await page.goto(origin+'/?mode='+mode)
   await page.locator('main.review').waitFor()
   await open(id)
   for(const tier of ['motion','face']){
     if(tier==='face')await page.locator('[data-studio-voice-framing=full]').click()
     const first=await check(id,tier)
     if(mode==='picker')emit({id,tier,size,mode,first,reasons:[]})
     else await speak(id,tier,first)
   }
   await btn('End call').click()
   await page.waitForSelector('.studio-voice-stage',{state:'detached'})
   await page.waitForSelector('nav button.accent:enabled')
  }catch(e){
    failures++
    emit({id,size,mode,error:String(e.message).split('\n')[0].slice(0,126),blocked,stage:await page.evaluate(()=>[document.querySelector('main')?.dataset.current,document.querySelector('canvas')?.dataset?.sceneId,document.querySelector('canvas')?.dataset?.sceneTier,document.querySelectorAll('[role=option]').length]).catch(()=>[])})
  }
 }
 await context.close()
 }))
}
}finally{await browser.close()}
if(failures)process.exitCode=1
