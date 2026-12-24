// Loaded after the existing bounded T4 pipe adapter. No listener, HTTP socket, persistent media or real user.
const qaRoot='https://fixture.invalid'
const compile=require('esbuild').buildSync({
  absWorkingDir:studio,bundle:true,write:false,platform:'node',format:'cjs',
  stdin:{resolveDir:studio,contents:`
    export {HttpSpawnClient} from './lib/studio-avatar-spawn-http'
    export {compatCatalog} from './lib/studio-voice-call-ui'
    export {parseBirdMotionManifest} from './lib/studio/voice/bird-motion'
  `},
})
const target={exports:{}}
Function('module','exports','require',compile.outputFiles[0].text)(target,target.exports,require)
const {HttpSpawnClient,compatCatalog,parseBirdMotionManifest}=target.exports
const manifestURL=studioReview+'/motion/manifest.json'
const local=account=>async(path,init={})=>{
  const req=new Request(new URL(path,qaRoot),init)
  req.headers.set('origin',qaRoot)
  req.headers.set('sec-fetch-site','same-origin')
  assert.equal(new URL(req.url).origin,qaRoot)
  const deps={env:{...env,AVATAR_SPAWN_ALLOWED_USERS:account},userId:async()=>account,fetch:(p,o)=>rpcFetch(p,o,account)}
  if(path==='/api/avatar/spawn/current')return proxy.handleCurrentSpawn(req,deps)
  if(path==='/api/avatar/spawn/'+id&&req.method==='GET')return proxy.handleGetSpawn(req,id,deps)
  if(path===studioReview&&req.method==='POST')return proxy.handleDecideSpawnReview(req,id,deps)
  if(path.startsWith(studioReview+'/')&&req.method==='GET')
    return proxy.handleReadSpawnReview(req,id,path.slice(studioReview.length+1).split('/'),deps)
  throw Error('Unexpected client route')
}
const owner=local('fixture-a'),other=local('fixture-b')
const session=()=>new HttpSpawnClient({staged:true,userId:'fixture-a',fetch:owner})
const getPack=async()=>{
  const res=await owner(manifestURL)
  assert.equal(res.status,200)
  assert.match(res.headers.get('cache-control'),/no-store/)
  const view=compatCatalog(await res.json())
  assert(view.layered)
  const manifest=parseBirdMotionManifest(view.catalog)
  const frames=Object.values(manifest.frames)
  assert.equal(frames.length,77)
  return frames
}
async function checkOwner(){
  const job=await session().getCurrentJob()
  assert.equal(job.stage,'review')
  assert.equal((await other(manifestURL)).status,404)
  const frames=await getPack()
  const canvas=require('@napi-rs/canvas')
  for(const {src} of frames){
    const response=await owner(studioReview+'/motion/'+src)
    assert.equal(response.status,200)
    assert.match(response.headers.get('cache-control'),/no-store/)
    const data=Buffer.from(await response.arrayBuffer())
    const image=await canvas.loadImage(data)
    assert(image.width>0&&image.height>0)
  }
  const resumed=await session().getCurrentJob()
  assert.equal(resumed.stage,'review')
  assert.equal(resumed.reviewToken,job.reviewToken)
  assert.deepEqual(await getPack(),frames)
  const accepted=await session().decideReview(resumed,'approve')
  assert.equal(accepted.stage,'building')
  const ready=await session().getJob(job.id)
  assert.equal(ready.stage,'ready')
  assert.equal((await owner(manifestURL)).status,404)
  assert.equal((await other(manifestURL)).status,404)
  process.stdin.pause()
  process.stdin.unref()
}
checkOwner().then(()=>process.exit(0)).catch(e=>{
  // Numeric-only diagnostics. Do not print untrusted response bodies, private IDs or exception text.
  const location=/check-client.mjs:(\d+):/.exec(e.stack||'')
  const code=/^spawn_(?:status|review)_failed_([0-9]{3})$/.exec(e.message)?.[1]
  console.error('CLIENT_CHECK_FAILED_'+(location?.[1]||0)+'_'+(code??(['AssertionError','Error','SyntaxError','TypeError'].indexOf(e.name)+1))+'_'+(Number.isInteger(e.actual)?e.actual:0))
  process.exit(1)
})
