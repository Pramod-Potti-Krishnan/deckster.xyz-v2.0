// Capture only the two publicly drawn canvas views. Never screenshot audio, text, or user controls.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {mkdirSync,statfsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const root=process.cwd(), {chromium}=createRequire(join(root,'tools/package.json'))('playwright')
const out=join(root,'out/compare')
assert(root.startsWith('/private/tmp/av-offline-check.'))
mkdirSync(out,{recursive:true})
const guard=()=>{
  const fs=statfsSync(out)
  assert(fs.bavail*fs.bsize>=8*1024**3)
  assert(Number(execFileSync('/usr/bin/memory_pressure',['-Q'],{encoding:'utf8'}).match(/free percentage: (\d+)%/)?.[1])>=25)
}
guard()
const origin='http://127.0.0.1:'+Number(process.env.AVATAR_REVIEW_PORT)
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--disable-background-networking','--mute-audio','--disable-component-update','--disable-extensions','--disable-sync','--no-first-run','--disable-breakpad','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
const all='gabe bob tao maya arjun kofi hana noor lucia dottie sage ember rook penny vera juno felix ollie clover ziggy'.split(' ')
const queue=process.env.IDS?.split(',')||all
let failures=0
try{
 await Promise.all([1,2,3].map(async()=>{
  while(queue.length) {
   guard()
   const id=queue.shift()
   assert(all.includes(id))
   const context=await browser.newContext({viewport:{width:1220,height:980},serviceWorkers:'block',permissions:[]})
   const p=await context.newPage()
   p.setDefaultTimeout(12000)
   let stage='load',sent=0
   await p.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort())
   p.on('response',r=>{if(r.url().endsWith('/fixtures/voice/ava/0')&&r.status()===200)sent++})
   const play=p.getByRole('button',{name:'Play',exact:true})
   try{
    await p.goto(origin+'/board?id='+id+'&tier=motion')
    const snapshot=await p.locator('meta[name=studio-build]').getAttribute('content')
    assert(snapshot)
    await p.getByLabel('Voice',{exact:true}).selectOption('ava')
    await p.getByLabel('Recording',{exact:true}).selectOption('0')
    await p.waitForFunction(()=>document.querySelector('.board-primary')?.disabled===false&&
      document.querySelector('audio').readyState>=1&&document.querySelector('[data-scene-ready=true]'))
    assert(sent>0)
    stage='advance'
    await play.click()
    await p.waitForFunction(()=>document.querySelector('audio').currentTime>.18)
    await p.getByRole('button',{name:'Pause',exact:true}).click()
    stage='compare'
    const marks=await p.evaluate(async id=>{
      const wait=()=>new Promise(done=>requestAnimationFrame(done))
      const input=document.querySelector('[aria-label="Media position"]')
      const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
      const nodes=[...document.querySelectorAll('.board-shot canvas')]
      if(nodes.length!==2)throw Error('pair')
      const output=document.createElement('section')
      output.id='stock-only'
      output.style.cssText='background:#f6f5ef;color:#123d34;padding:22px;display:grid;gap:8px;grid-template-columns:88px repeat(4,248px);width:max-content;font:16px system-ui'
      const add=(text)=>{let t=document.createElement('strong');t.textContent=text;t.style.alignSelf='center';output.append(t)}
      const frames=[],marks=[]
      add(id[0].toUpperCase()+id.slice(1))
      for(const [ms,expected] of [[0,'closed'],[395,'oo'],[605,'mbp'],[1680,'fv']]){
        set.call(input,String(ms));input.dispatchEvent(new Event('input',{bubbles:true}))
        for(let n=0;n<6;n++)await wait()
        const actual=nodes[1].dataset.sceneMouth
        const at=Math.round(document.querySelector('audio').currentTime*1000)
        marks.push({at,expected,actual})
        add(at+' ms · '+expected+' / '+actual)
        frames.push(nodes.map(node=>{
          const can=document.createElement('canvas')
          can.width=node.width;can.height=node.height
          can.style.cssText='display:block;width:248px;height:auto;background:#e6eae4;border-radius:8px'
          can.getContext('2d').drawImage(node,0,0)
          return can
        }))
      }
      for(let i=0;i<=1;i++){
        add(i?'After':'Before')
        for(const pair of frames)output.append(pair[i])
      }
      document.body.append(output)
      return marks
    },id)
    await p.locator('#stock-only').screenshot({path:join(out,id+'.png')})
    stage='end'
    await p.evaluate(()=>{
      const s=document.querySelector('[aria-label="Media position"]')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,String(+s.max-200))
      s.dispatchEvent(new Event('input',{bubbles:true}))
    })
    await play.click()
    await p.waitForFunction(()=>document.querySelector('audio').ended&&document.querySelector('[data-scene-ready=true]').dataset.sceneMouth==='closed')
    await p.getByRole('button',{name:'Replay',exact:true}).waitFor()
    await p.reload()
    await p.waitForFunction(()=>document.querySelector('.board-primary')?.disabled===false&&document.querySelector('[data-scene-ready=true]').dataset.sceneMouth==='closed')
    const match=marks.every(({actual,expected,at},i)=>actual===expected&&Math.abs(at-[0,395,605,1680][i])<=2)
    if(!match)failures++
    console.log(JSON.stringify({id,snapshot,match,marks,advanced:true,lastClosed:true,reload:true}))
   }catch(error){failures++;console.log(JSON.stringify({id,stage,error:error.name}))}
   finally{await context.close()}
  }
 }))
}finally{await browser.close()}
if(failures)process.exitCode=1
