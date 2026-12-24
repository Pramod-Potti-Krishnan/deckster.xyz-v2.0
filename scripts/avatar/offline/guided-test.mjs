import {createRequire} from 'node:module'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43170)
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run','--disable-breakpad']})
let failures=0
try{
for(const capture of ['hold','hands_free']){
 const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.name+' '+e.message.slice(0,90)))
 page.setDefaultTimeout(8500)
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
 const button=name=>page.getByRole('button',{name,exact:true})
 let stage='setup'
 const stats=()=>page.evaluate(()=>window.reviewTrace.guided)
 try{
  await page.goto(origin+'/?mode=stream&capture='+capture)
  stage='Gabe';await page.getByRole('option',{name:/^Gabe/}).click()
  stage='make primary';await button('Make primary').click()
  await page.getByText('Gabe is now your primary companion.').waitFor()
  stage='chat';await button('New chat').click()
  stage='call';await page.locator('[data-video]:enabled').click()
  stage='canvas';await page.locator('canvas[data-scene-id=gabe][data-scene-ready=true]').waitFor()
  const ask=()=>capture==='hold'?button('Hold to talk').click({delay:780}):button('Start recorded turn').click()
  stage='interrupt'
  await ask()
  await page.locator('canvas[data-scene-pose=present]').waitFor()
  await button('Stop').evaluate(b=>b.addEventListener('click',()=>{
    const start=performance.now()
    window.cutProof={}
    const read=()=>{
      const c=document.querySelector('canvas[data-scene-id=gabe]')
      if(c?.dataset.sceneMouth==='closed')window.cutProof.closedMs??=Math.ceil(performance.now()-start)
      if(c?.dataset.scenePose==='rest')window.cutProof.restMs??=Math.ceil(performance.now()-start)
      if(performance.now()-start<900)requestAnimationFrame(read)
      else window.cutProof.done=true
    }
    requestAnimationFrame(read)
  },{once:true,capture:true}))
  await button('Stop').click()
  await page.waitForFunction(()=>window.reviewTrace.guided.cancelled===1)
  assert.equal((await stats()).confirmed,0)
  await page.waitForFunction(()=>window.cutProof?.done)
  const cut=await page.evaluate(()=>window.cutProof)
  assert(cut.closedMs<=100 && cut.restMs<=700)
  await page.locator('canvas[data-scene-pose=rest][data-scene-mouth=closed]').waitFor({timeout:700})
  for(let i=1;i<=3;i++){
    stage='follow-up-'+i
    await ask()
    await page.waitForFunction(n=>window.reviewTrace.guided.complete===n,i,{timeout:12000})
    await page.waitForTimeout(250)
  }
  const record=await stats()
  assert.deepEqual(record,{grants:1,commits:4,director:2,admitted:4,complete:3,cancelled:1,confirmed:3,standardSends:0,failures:0})
  assert.equal(errors.length,0)
  console.log(JSON.stringify({capture,pass:true,cut,...record}))
 }catch(e){
   failures++
   console.log(JSON.stringify({capture,stage,pass:false,errors,code:e.name,cut:await page.evaluate(()=>window.cutProof),...await stats().catch(()=>({}))}))
 }finally{await page.close()}
}
}finally{await browser.close()}
if(failures)process.exitCode=1
