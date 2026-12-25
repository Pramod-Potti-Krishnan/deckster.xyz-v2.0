// QA-only esbuild observer: inject read-only callbacks after successful paint.
// No product files are modified; fail closed if either exact source anchor changes.
import {readFileSync} from 'node:fs'
import {basename, dirname} from 'node:path'
import {createHash} from 'node:crypto'
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const records={}
function add(text, anchor, inserted){
  if(text.split(anchor).length!==2)throw Error('Timing observer anchor mismatch')
  return text.replace(anchor,anchor+'\n'+inserted)
}
export const timingObserver = {
  name:'offline-timing-paint-observer',
  setup(build){
    build.onLoad({filter:/\/lib\/avatar-sdk\/(avatar-scene-stock|human\/layered-face)\.ts$/},({path})=>{
      const source=readFileSync(path,'utf8'),name=basename(path)
      const output=name==='avatar-scene-stock.ts'
        ? add(source,'    const mouth = ok ? shape.mouth : \'closed\'',
          "    globalThis.__avatarTimingObserve?.({kind:'mask',ok,shape:mouth,sample:shape,context,x:camera.plan.ox+target.cx*camera.plan.k,y:camera.plan.oy+target.cy*camera.plan.k})")
        : add(source,'        drawPatch(ctx, layers, input.maya?.art.overrides)',
          "        if (kind === 'mouth') globalThis.__avatarTimingObserve?.({kind:'layer',ok:true,layers,sample:mouthSample,sources:face.pieces.mouth[body.head.angle],context:ctx})")
      records[name]={source:sha(source),instrumented:sha(output)}
      return {contents:output,loader:'ts',resolveDir:dirname(path)}
    })
  },
}
export const timingObserverDigests=()=>({...records})
