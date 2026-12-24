// Measure the production tile's server markup at rest; browser drag and playback need a separate run.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const tools = createRequire(resolve('../tools/package.json'))
const local = createRequire(resolve('package.json'))
const React = local('react')
const { renderToStaticMarkup } = local('react-dom/server')
const { buildSync } = tools('esbuild')
const payload = buildSync({
  entryPoints:['components/publish/floating-presenter-tile.tsx'], write:false, bundle:true, platform:'node',
  outfile:'placement.cjs', target:'node20', external:['react','react/*'], format:'cjs', jsx:'automatic',
  alias:{ 'lucide-react':resolve('node_modules/lucide-react') }, tsconfig:'tsconfig.json',
}).outputFiles.find(part=>part.path.endsWith('placement.cjs'))
const module = {exports:{}}
Function('module','exports','require',payload.text)(module,module.exports,local)
const {FloatingPresenterTile} = module.exports
const placement = (width,layout,qaOpen,enabled=true) => {
  const height=Math.round(width*9/16)
  const box=(x,y,w,h)=>({x:x*width,y:y*height,width:w*width,height:h*height})
  const painted = [[box(.05,.08,.6,.55)],[box(.28,.42,.68,.53)],
    [box(.06,.48,.88,.49)],[box(.03,.03,.94,.94)]][layout]
  const exclusions = qaOpen ? [box(.72,0,.28,1)] : []
  const html = renderToStaticMarkup(React.createElement(FloatingPresenterTile,{
    deckKey:'offline-example',flagEnabledOverride:true,
    optInOverride:{presenterEnabled:enabled,helperEnabled:enabled},
    slideRectOverride:box(0,0,1,1),contentRects:painted,excludedRects:exclusions,
    playback:{playing:false,toggle(){},getTimingSignal:()=>null,getHumanCallBehavior:()=>null,presenter:{},onHide(){}},
  }))
  if (!enabled) { assert.equal(html,''); return }
  const small = /data-comp3-minimized="true"/.test(html)
  if(layout===3){assert.ok(small || !html.includes('data-comp3-media'));return {width,layout,qaOpen,chip:true}}
  const attr = name=>Number(html.match(new RegExp(name+':(\\d+)px'))?.[1])
  const x = attr('left'),y = attr('top'),w = attr('width'),h = attr('height')
  assert.ok(Number.isFinite(x+y+w+h),html.slice(0,100))
  assert.ok(!small)
  assert.ok(Math.abs(w/width-.125)<=.005)
  assert.ok(Math.abs(w*9/16-h)<=1)
  assert.equal(Math.min(x,width-(x+w)),24)
  assert.equal(Math.min(y,height-(y+h)),24)
  for (const area of [...painted,...exclusions]) {
    assert.ok(x+w<=area.x || area.x+area.width<=x || y+h<=area.y || area.y+area.height<=y,
      JSON.stringify({width,layout,qaOpen,area,x,y,w,h}))
  }
  return {width,layout,qaOpen,x,y,w,h}
}
placement(1920,0,false,false)
const results=[]
for (const w of [1920,1440,1024,740]) {
  for (const qa of [false,true]) {
    for (let index=0;index<4;index++) results.push(placement(w,index,qa))
  }
}
console.log(JSON.stringify({ evidence:'production React tile initial markup with fixture rectangles',results },null,2))
