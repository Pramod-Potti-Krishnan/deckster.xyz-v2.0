import {createRequire} from 'node:module'
import {join} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(join(process.cwd(),'package.json'))('playwright')
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT||43170)
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--no-first-run','--disable-sync']})
const p=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block'})
p.setDefaultTimeout(8500)
const btn=name=>p.getByRole('button',{name,exact:true})
const trace=[],errors=[]
const log=(key,value)=>{trace.push(key);console.log(JSON.stringify({key,value}))}
p.on('pageerror',e=>errors.push(e.name))
p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),new URL(r.url()).pathname.slice(-64)])})
await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort())
const go=async path=>{await p.goto(origin+path);await p.waitForLoadState('networkidle')}
const newChat=async()=>{await btn('New chat').click();await p.waitForSelector('[data-video]:enabled')}
const select=async name=>{
  await p.getByRole('option',{name:new RegExp('^'+name)}).click()
  await btn('Make primary').click()
  await p.getByText(name+' is now your primary companion.').waitFor()
}
async function step(key,run){
 errors.length=0
 try{const result=await run();assert.deepEqual(errors,[]);log(key,{status:'PASS',...result})}
 catch(e){log(key,{status:'FAIL',reason:e.message.split('\n')[0].slice(0,96),errors:errors.slice(0,3),buttons:await p.locator('button').evaluateAll(bs=>bs.map(b=>b.getAttribute('aria-label')||b.innerText.slice(0,20)).slice(0,15))});process.exitCode=1}
}
try{
 await step('F10',async()=>{
   await go('/')
   assert.equal(await p.locator('main').getAttribute('data-current'),'maya')
   await select('Gabe');await newChat()
   await btn('Settings').click();await select('Bob');await btn('Back to chat').click()
   assert.equal(await p.locator('main').getAttribute('data-current'),'gabe')
   await go('/')
   assert.equal(await p.locator('main').getAttribute('data-current'),'gabe')
   await newChat()
   assert.equal(await p.locator('main').getAttribute('data-current'),'bob')
   await p.locator('[data-video]').click()
   await p.locator('canvas[data-scene-id="bob"]').waitFor()
   await p.locator('[data-studio-voice-cc-pill]').click()
   const rooms=p.locator('[data-studio-voice-cc-room]')
   await rooms.first().waitFor()
   assert.equal(await p.locator('[aria-label=Companions],[aria-label=Voice]').count(),0)
   const before=await p.locator('[data-voice-room]').getAttribute('data-voice-room')
   await p.locator('[data-studio-voice-cc-room]:not([data-studio-voice-cc-room="'+before+'"])').first().click()
   await p.waitForFunction(value=>document.querySelector('[data-voice-room]').dataset.voiceRoom!==value,before)
   assert.equal(await p.locator('canvas').getAttribute('data-scene-id'),'bob')
   return {primary:'bob',oldChat:'gabe',changedRoom:true}
 })
 await step('board',async()=>{
   await go('/board?id=gabe&tier=motion')
   await btn('Play').click()
   const time=()=>p.locator('[aria-label="Media position"]').inputValue().then(Number)
   await p.waitForFunction(()=>Number(document.querySelector('[aria-label="Media position"]').value)>250)
   await btn('Pause').click();await p.waitForTimeout(120)
   const t=await time()
   await btn('Next frame').click()
   assert(Math.abs((await time())-t-1000/30)<4)
   await p.getByLabel('Speed').selectOption({index:1})
   await btn('Restart').click();assert((await time())<50)
   await btn('Silent movement').click()
   await btn('Play').click()
   await p.waitForTimeout(310);await btn('Pause').click()
   await p.reload();await btn('Play').waitFor()
   return {seek:true,silent:true}
 })
 await step('deck',async()=>{
   await go('/deck')
   await p.locator('main[data-deck-actor=bob]').waitFor()
   const play=p.locator('button.primary')
   const tile=p.locator('[data-studio-comp3-tile=root]')
   const placements=[]
   async function layout(){
     await p.waitForTimeout(260)
     const info=await tile.evaluate(element=>{
       const b=element.getBoundingClientRect()
       const box=document.querySelector('.stock-deck-page').getBoundingClientRect()
       const hits=[...document.querySelectorAll('[data-deck-content],.stock-deck-chat')].filter(node=>{
         const r=node.getBoundingClientRect()
         return Math.min(r.right,b.right)>Math.max(r.left,b.left)&&Math.min(r.bottom,b.bottom)>Math.max(r.top,b.top)
       })
       return {overlap:hits.length,corner:element.dataset.comp3Corner,w:b.width,h:b.height,ratio:b.width/box.width,
         outside:b.left<box.left-1||b.right>box.right+1||b.top<box.top-1||b.bottom>box.bottom+1}
     })
     placements.push(info)
     assert(!info.outside&&!info.overlap,JSON.stringify(info))
     assert(info.ratio>=.082&&info.ratio<=.251&&Math.abs(info.w-info.h*16/9)<3,JSON.stringify(info))
   }
   await tile.waitFor()
   await layout()
   const resize=await btn('Resize presenter tile').boundingBox()
   await p.mouse.move(resize.x+5,resize.y+5)
   await p.mouse.down();await p.mouse.move(resize.x+62,resize.y+26,{steps:6});await p.mouse.up()
   await layout()
   assert.notEqual(placements[1].w,placements[0].w)
   const handle=await p.locator('.comp3-tile-stage').boundingBox()
   const target=await p.locator('.stock-deck-page').boundingBox()
   await p.mouse.move(handle.x+handle.width/2,handle.y+handle.height*.65)
   await p.mouse.down();await p.mouse.move(target.x+target.width*.16,target.y+target.height*.88,{steps:8});await p.mouse.up()
   await layout()
   assert.notEqual(placements[1].corner,placements[2].corner)
   await btn('Minimize presenter').click()
   await btn('Expand presenter').click()
   await btn('Hide presenter').click()
   await btn('Show presenter').click()
   await tile.waitFor()
   await play.click();await p.waitForTimeout(450);await btn('Pause').click()
   await play.click();await btn('Next').click()
   await layout()
   await btn('Questions').click()
   await layout()
   await p.locator('.stock-deck-chat summary').click()
   await btn('Load spoken question').click()
   await play.click();await p.waitForTimeout(360)
   await btn('Interrupt').click()
   await btn('Ask the recorded question').click()
   await play.click();await p.waitForTimeout(420)
   await btn('Interrupt').click()
   await p.reload()
   await p.locator('main[data-deck-actor=bob]').waitFor()
   await p.locator('button.primary:enabled').waitFor()
   assert.equal(await play.innerText(),'Play answer')
   await play.click()
   await p.waitForFunction(()=>document.querySelector('audio').currentTime>.15)
   await btn('Interrupt').click()
   await btn('Restart').click()
   await play.click()
   await p.waitForFunction(()=>document.querySelector('audio').currentTime>.15)
   await btn('Back to slide narration').click()
   await btn('Close questions').click();await btn('Next').click()
   await p.locator('[data-layout="2"]').waitFor()
   await btn('Previous').click();await p.locator('[data-layout="1"]').waitFor()
   await layout()
   await btn('Next').click();await layout()
   await btn('Next').click()
   await p.locator('.comp3-tile-chip').waitFor()
   await p.locator('button.primary:enabled').waitFor()
   await p.locator('.comp3-tile-chip').click()
   await p.waitForFunction(()=>document.querySelector('audio').currentTime>.12)
   await p.locator('.comp3-tile-chip').click()
   return {actor:'bob',transport:true,interrupt:true,reentry:true,chip:true,placements}
 })
}finally{await browser.close()}
