// Isolated retained-stock geometry and painter regression. No network, microphone or generated audio.
// From Studio: ../tools/node_modules/.bin/node scripts/avatar/scene/check.mjs ../stage/retained-preseal-20261221
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const stage = resolve(process.argv[2])
const tools = createRequire(resolve('../tools/package.json'))
const { createCanvas, loadImage, Path2D } = tools('@napi-rs/canvas')
globalThis.Path2D = Path2D
const { buildSync } = tools('esbuild')
const bundled = buildSync({
  stdin: { contents: `
    export * from './components/builder/voice-call/avatar-scene-stock'
    export * from './lib/avatar-scene'
    export * from './lib/avatar-cast'
    export * from './components/builder/voice-call/avatar-mouth-mask'
  `, resolveDir: process.cwd() },
  bundle: true, write: false, platform: 'node', format: 'cjs', target: 'node20',
  tsconfig: 'tsconfig.json',
})
const module = { exports: {} }
Function('exports', 'module', 'require', bundled.outputFiles[0].text)(module.exports, module, tools)
const { loadScenePack, registeredBody, createStockScene, sceneRigs, sceneCamera, SCENE_REVISION, assetRoot, mouthMaskAlpha } = module.exports
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const seal = read(join(stage, 'preseal.json'))
assert.equal(createHash('sha256').update(readFileSync(join(stage, 'candidate-inventory.tsv'))).digest('hex'), SCENE_REVISION)
assert.deepEqual(Object.keys(sceneRigs), seal.ids.slice(0,12))
const catalog = {
  schema: 1, revision: SCENE_REVISION,
  entries: seal.ids.map((id, i) => ({
    id, displayName: id[0].toUpperCase()+id.slice(1), group: i<7?'birds':i<12?'animals':'people',
    style: 'clay', rig: i<12?'frames':'layers',
    motion: 'motion/manifest.json', face: i<12?'motion/face/manifest.json':'face/manifest.json',
    portrait: 'portrait-256.webp', mask: i<12?'mouth-map.json':null, clips: i<7 || i>=12?61:62,
  })),
}
const root = '/companions/cast/' + SCENE_REVISION + '/'
const packs = join(stage, 'packs')
globalThis.fetch = async (url, init) => {
  assert.equal(init.credentials, 'omit')
  if (url === '/api/avatar/cast/status') return { ok: true, json: () => ({service:false}) }
  if (url === root + 'catalog.json') return { ok:true, json: () => catalog }
  assert.ok(url.startsWith(root) && !url.includes('..') && url.endsWith('.json'))
  return { ok:true, json: () => read(join(packs,url.slice(root.length))) }
}
globalThis.document = {createElement: tag => {
  assert.equal(tag,'canvas')
  return createCanvas(1,1)
}}

const cameras = [[1440,900],[1024,768],[390,844],[319,181],[697,375]]
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
// Use the transparent subject, not the backdrop: a branch or gradient behind a
// loose feather would make the whole rectangle look connected. A faint edge
// (alpha >= 32) can join adjacent antialiased pixels. Every opaque core
// (alpha >= 128) must belong to the same eight-connected silhouette.
const registrationIssues=[]
function measurePixel(box,x,y) {
  box.count++
  box.left=Math.min(box.left,x)
  box.right=Math.max(box.right,x)
  box.top=Math.min(box.top,y)
  box.bottom=Math.max(box.bottom,y)
}
const emptyBox=()=>({left:Infinity,top:Infinity,right:-1,bottom:-1,count:0})

function silhouette(data,width,queue) {
  const regions=[]
  const stride=width*4
  let cores=0,largest=0,fringe=0
  for(let start=3; start<data.length; start+=4) {
    if (data[start]<32) continue
    let count=1, opaque=data[start]>=128
    data[start]=0
    queue[0]=start
    for(let i=0;i<count;i++) {
      const at=queue[i]
      const x=(at>>>2)%width
      const left=x ? at-4 : at
      const right=x+1<width ? at+4 : at
      for (let dy=-stride;dy<=stride;dy+=stride) {
        for(let q=left+dy;q<=right+dy;q+=4) {
          if(q<0 || q>=data.length || data[q]<32) continue
          if(data[q]>=128) opaque=true
          data[q]=0
          queue[count++]=q
        }
      }
    }
    if(opaque) {
      const box=emptyBox()
      for(let i=0;i<count;i++){
        const n=queue[i]>>>2
        measurePixel(box,n%width,Math.floor(n/width))
      }
      regions.push(box)
      cores++
    }
    else fringe=Math.max(fringe,count)
    largest=Math.max(largest,count)
  }
  return { cores,largest,fringe,regions:regions.sort((a,b)=>b.count-a.count) }
}

// Negative control: a corner feather separated from the wing by transparent pixels.
const sampleAlpha = new Uint8Array(6*6*4)
for(const n of [0,1,6,7,28,29,34,35]) sampleAlpha[n*4+3]=255
assert.equal(silhouette(sampleAlpha,6,new Uint32Array(36)).cores,2)

function auditGestures(id,scene,manifest,frames){
  const rig=scene.rig
  const {width,height}=manifest.size
  const paint=registeredBody(manifest.size,scene,key=>frames.get(key))
  const queue=new Uint32Array(width*height)
  const board=createCanvas(248,189).getContext('2d')
  const fit=sceneCamera(rig,'motion',248,189,manifest.size).plan.dst
  const raw=createCanvas(width,height).getContext('2d')
  const read=ctx=>ctx.getImageData(0,0,ctx.canvas.width,ctx.canvas.height).data
  const start=registrationIssues.length
  const resting=paint(scene.rest)
  const baseline=read(resting.getContext('2d'))
  const project=body=>{
    board.clearRect(0,0,248,189)
    board.drawImage(body,fit.x,fit.y,fit.w,fit.h)
    return read(board)
  }
  // Penny's thin rear crest resolves to a separate two-pixel island on
  // this native canvas backend at 248x189. Preserve the entire rest head
  // (including the beak), not just the count of components. No motion-
  // generated pixel or relocated island is allowed through this check.
  const penny=id==='penny'
  const heldBoard=penny ? project(resting) : undefined
  const crest=[{left:156,top:36,right:157,bottom:36,count:2}]
  const pinnedHead=Math.floor(fit.y+fit.h*(rig.shoulders-3)/height)
  const heldRows=heldBoard?.subarray(0,4*248*pinnedHead)
  const control=heldBoard ? silhouette(heldBoard.slice(),248,queue).regions.slice(1) : []
  if(penny && JSON.stringify(control)!==JSON.stringify(crest)) {
    registrationIssues.push({id,issue:'unexpected resting crest',expected:crest,actual:control})
  }
  const poses=[scene.rest,...new Set([...scene.present,...scene.welcome])]
  const audit={frames:poses.length,raisedTipPixels:0,clearedFoldPixels:0,worstNativeFringe:0,worstBoardFringe:0}
  if(penny) audit.control={nativeHeadRows:rig.shoulders-2,boardHeadRows:pinnedHead,restingIslands:control}
  for(const key of poses){
    const issue=(problem,stats={})=>registrationIssues.push({id,key,problem,...stats})
    const tips=emptyBox(),folds=emptyBox()
    const body=paint(key)
    const rgba=read(body.getContext('2d'))
    raw.clearRect(0,0,width,height)
    raw.drawImage(frames.get(key),0,0)
    const authored=read(raw)
    const upper=rig.raisedTips, lower=rig.foldedTips
    for(let x=0;x<width;x++){
      // Independently compare the side windows against the raw pose. A clipped
      // hand is still connected, so a flood fill alone would miss that failure.
      if(upper && (x+.5<=upper[0]-36 || x+.5>=upper[1]+36)){
        for(let y=upper[2]+16;y<rig.shoulders+24;y++){
          const a=4*(y*width+x)+3
          if(authored[a]>=128 && baseline[a]<32) audit.raisedTipPixels++
          if(Math.abs(authored[a]-rgba[a])>1) measurePixel(tips,x,y)
        }
      }
      if(lower && (x+.5<=lower[0]-36 || x+.5>=lower[1]+36)){
        for(let y=rig.hips-38;y<lower[2]-16;y++){
          const a=4*(y*width+x)+3
          if(authored[a]<32 && baseline[a]>=128) audit.clearedFoldPixels++
          if(Math.abs(authored[a]-rgba[a])>1) measurePixel(folds,x,y)
        }
      }
    }
    if(tips.count) issue('cut upper silhouette',tips)
    if(folds.count) issue('retained folded wing',folds)
    const pinned=(from,to,problem)=>{
      const area=emptyBox()
      for(let p=from*width*4;p<to*width*4;p+=4){
        if(rgba[p]===baseline[p]&&rgba[p+1]===baseline[p+1]&&rgba[p+2]===baseline[p+2]&&rgba[p+3]===baseline[p+3]) continue
        measurePixel(area,(p>>>2)%width,Math.floor((p>>>2)/width))
      }
      if(area.count) issue(problem,area)
    }
    pinned(0,penny?rig.shoulders-2:rig.eyes,'head moved')
    pinned(Math.min(...rig.feet.map(f=>f[2]))-32,height,'stance moved')
    const native=silhouette(rgba,width,queue)
    const projected=project(body)
    if(heldRows && digest(projected.subarray(0,heldRows.length))!==digest(heldRows)) {
      issue('Penny head including crest and beak changed')
    }
    const scaled=silhouette(projected,248,queue)
    if(native.cores!==1) issue('isolated foreground at native scale',native)
    if(scaled.cores<1 || JSON.stringify(scaled.regions.slice(1))!==JSON.stringify(control)) {
      issue('isolated foreground at board scale',scaled)
    }
    audit.worstNativeFringe=Math.max(audit.worstNativeFringe,native.fringe)
    audit.worstBoardFringe=Math.max(audit.worstBoardFringe,scaled.fringe)
  }
  if(rig.raisedTips && !audit.raisedTipPixels) registrationIssues.push({id,issue:'missing authored high tip',count:0})
  if(rig.foldedTips && !audit.clearedFoldPixels) registrationIssues.push({id,issue:'missing old wing release',count:0})
  if(digest(read(paint(scene.rest).getContext('2d')))!==digest(baseline)) registrationIssues.push({id,issue:'return to rest'})
  return {...audit,scales:['native','248x189'],noNewDetachedCore:registrationIssues.length===start}
}

const outputs = []
for (const [id,rig] of Object.entries(sceneRigs)) {
  for (const tier of ['motion','face']) {
    const controller = new AbortController()
    const input = { id, tier, root: assetRoot(id,SCENE_REVISION,false)+'/' }
    const { scene, manifest, base } = await loadScenePack(input,controller.signal)
    assert.equal(scene.rig,rig)
    assert.equal(scene.tier,tier)
    assert.equal(scene.present.length,tier==='motion'?rig.present.length:0)
    assert.equal(scene.welcome.length,tier==='motion'?rig.welcome.length:0)
    assert.ok(scene.talk.length === 8)
    const frames = new Map()
    for (const key of scene.ids) {
      const frame = manifest.frames[key]
      const bitmap = await loadImage(readFileSync(join(packs,base.slice(root.length),frame.src)))
      assert.equal(bitmap.width,manifest.size.width)
      assert.equal(bitmap.height,manifest.size.height)
      frames.set(key,bitmap)
    }
    for (const [width,height] of cameras) {
      const { plan: { k,ox,oy }, supportY } = sceneCamera(rig,tier,width,height,manifest.size)
      const [x,y,r,b] = rig[tier]
      if (tier === 'motion') {
        assert.ok(ox+x*k >= width*.05-1e-5 && ox+r*k <= width*.95+1e-5)
        assert.ok(oy+y*k >= height*.06 && oy+b*k <= height*.96)
        for (const [, ,bottom] of rig.feet) assert.ok(oy+bottom*k <= supportY+1e-5)
      } else {
        const mouth = scene.mask[scene.rest]
        assert.ok(oy+manifest.size.height*k >= height-1e-5)
        assert.ok(oy+rig.faceEyes*k > 0 && oy+(mouth.cy+mouth.ry)*k < height, JSON.stringify({id,width,height,k,mouth,oy}))
        assert.ok(ox+(mouth.cx-mouth.rx)*k >= 0 && ox+(mouth.cx+mouth.rx)*k <= width, JSON.stringify({id,width,height,k,mouth,ox}))
      }
    }
    const canvas = createCanvas(535,383)
    canvas.dataset = {}
    const context = canvas.getContext('2d')
    const draw = createStockScene(scene,manifest,key => frames.get(key))
    let ms = 0
    const signal = {
      active:true, speechMode:'aligned', getAudioTimeMs:()=>ms, mediaTimeSec:()=>ms/1000,
      articulationPlan:{schema:2,durationMs:10000,status:'aligned',confidence:0.5,
        events:['closed','slight','ah','ee','oh','oo','fv','mbp','closed'].map((shape,n)=>({
          shape, atMs:n*200, blendMs:0, kind:shape==='closed'?'rest':n===6||n===7?'contact':'vowel',
        }))},
    }
    const identity = {turnId:'scene',epoch:1,durationMs:10000}
    const plan = { ...identity,schema:1,preRollMs:0,head:null,brows:[],hands:[
      {id:'a',kind:'present',startMs:2500,peakMs:3050,endMs:3600},
      {id:'b',kind:'welcome',startMs:5700,peakMs:6250,endMs:6800},
    ]}
    const render = (time,reducedMotion=false) => {
      ms=time
      context.fillStyle='#dde5ea'
      context.fillRect(0,0,canvas.width,canvas.height)
      context.save()
      draw(context,{getTimingSignal:()=>signal,getLevel:()=>0,reducedMotion,
        getHumanCallBehavior:()=>({identity,plan,clock:{phase:'speech',positionMs:ms}})},time,false)
      context.restore()
      return context.getImageData(0,0,canvas.width,canvas.height).data
    }
    const rest = Uint8ClampedArray.from(render(0))
    assert.equal(digest(render(0)),digest(rest),'rest repaint changed')
    assert.equal(digest(render(0)),digest(rest),'second rest repaint changed')
    const restSHA = digest(rest)
    const mouths = new Set()
    const {plan:{k,ox,oy}} = sceneCamera(rig,tier,canvas.width,canvas.height,manifest.size)
    const target = scene.mask[scene.rest]
    const pupil = tier==='face'?rig.faceEyes:rig.eyes
    const eyeY = Math.round(oy+pupil*k)
    const intrinsicMouth = new Set()
    for(let i=0;i<8;i++) {
      const frame=Uint8ClampedArray.from(render(200*i+75))
      mouths.add(digest(frame))
      const native = createCanvas(manifest.size.width,manifest.size.height)
      const ctx = native.getContext('2d')
      ctx.drawImage(frames.get(scene.talk[i]),0,0)
      const ref = scene.mask[scene.talk[i]]
      const box=ctx.getImageData(Math.floor(ref.cx-ref.rx),Math.floor(ref.cy-ref.ry),Math.ceil(2*ref.rx),Math.ceil(2*ref.ry))
      intrinsicMouth.add(digest(box.data))
      // Evaluate all altered backing pixels; the rest pose is the oracle for room, furniture, head and feet.
      let changed=0,outside=0,extent=[canvas.width,canvas.height,0,0]
      for(let p=0;p<frame.length;p+=4) {
        if (frame[p]===rest[p] && frame[p+1]===rest[p+1] && frame[p+2]===rest[p+2] && frame[p+3]===rest[p+3]) continue
        const py=Math.floor((p/4)/canvas.width), px=(p/4)%canvas.width
        changed++
        extent=[Math.min(extent[0],px),Math.min(extent[1],py),Math.max(extent[2],px),Math.max(extent[3],py)]
        if(mouthMaskAlpha(target,(px+.5-ox)/k,(py+.5-oy)/k)===0) outside++
      }
      if(outside) throw Error(JSON.stringify({id,tier,i,target,changed,outside,extent,ox,oy,k,pose:canvas.dataset.scenePose}))

    }
    assert.ok(mouths.size > 2,id+' frozen speech')
    const poses = new Set()
    for(const t of [3050,6250]) {
      const frame = render(t)
      if (tier==='motion') {
        assert.notEqual(digest(frame),restSHA)
        assert.equal(digest(frame.slice(535*302*4)),digest(rest.slice(535*302*4)))
        assert.equal(digest(frame.slice(0,535*(eyeY+2)*4)),digest(rest.slice(0,535*(eyeY+2)*4)))
        poses.add(canvas.dataset.scenePose)
      } else assert.equal(digest(frame),restSHA)
      assert.equal(digest(render(t+640)),restSHA)
      assert.equal(digest(render(t,true)),restSHA)
    }
    if(tier==='motion') {
      assert.equal(poses.size,2)
      const camera = sceneCamera(rig,tier,canvas.width,canvas.height,manifest.size)
      const {k,ox,oy} = camera.plan
      const subject = createCanvas(canvas.width,canvas.height).getContext('2d')
      subject.drawImage(frames.get(scene.rest),ox,oy,k*manifest.size.width,k*manifest.size.height)
      for(const [left,right,foot] of rig.feet) {
        const contact = Math.floor(oy+foot*k)
        const center = Math.max(0,Math.floor(ox+left*k))
        const pixels = subject.getImageData(center,contact-1,Math.ceil((right-left)*k),3).data
        assert.ok(pixels.some((channel,n)=>n%4===3 && channel>=100), id+' unsupported contact')
      }
    }
    signal.active=false
    assert.equal(digest(render(482)),restSHA)
    outputs.push({id,tier,shapes:mouths.size,distinctSourceBoxes:intrinsicMouth.size,poses:[...poses],eyeY,restSHA})
    if(tier==='motion') outputs.at(-1).silhouette = auditGestures(id,scene,manifest,frames)
    frames.clear()
  }
}
assert.equal(outputs.length,24)
if(registrationIssues.length){
  for(const issue of registrationIssues) console.error(JSON.stringify(issue))
  console.error('Stock registration issues:',registrationIssues.length)
  process.exitCode=1
}
console.log(JSON.stringify({kind:'bounded painter diagnostics with synthetic shape and gesture inputs',revision:SCENE_REVISION,rigSHA:digest(readFileSync('lib/avatar-sdk/avatar-scene.ts')),outputs},null,2))
