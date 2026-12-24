// Offline QA boundary. No Next route, real credentials, provider or persistent account.
import { startPage } from './start.mjs'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFileSync as read, openSync, readSync, closeSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { homedir } from 'node:os'

import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
export const studio = fileURLToPath(new URL('../../../', import.meta.url))
const run = resolve(studio, '..')


const source = resolve(process.env.AVATAR_PRESEAL || join(run,'stage/retained-preseal-20261221'))
const json = path => JSON.parse(read(path,'utf8'))
const digest = buf => createHash('sha256').update(buf).digest('hex')
const sha = '65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'
const inventory = read(join(source,'candidate-inventory.tsv'))
assert.equal(digest(inventory),sha)
const ids = 'bob sage ember rook penny vera juno felix tao ollie clover ziggy maya arjun gabe kofi hana noor lucia dottie'.split(' ')
assert.deepEqual(json(join(source,'preseal.json')).ids,ids)
const assets = new Map(inventory.toString().trimEnd().split('\n').map(row => {
  const [path,bytes,sha256] = row.split('\t')
  return [path,{bytes:Number(bytes),sha256}]
}))
const root = '/companions/cast/'+sha+'/'
const entries = ids.map((id,i) => ({ id, displayName:id[0].toUpperCase()+id.slice(1),
  group:i<7?'birds':i<12?'animals':'people',style:'clay',rig:i<12?'frames':'layers',
  motion:'motion/manifest.json',face:i<12?'motion/face/manifest.json':'face/manifest.json',
  portrait:'portrait-256.webp',mask:i<12?'mouth-map.json':null,clips:i>=7&&i<12?62:61 }))
const bundles = ['human-call','maya-call'].map(name=>({name,base:'/api/avatar/pilot/'+name+'/',
  index:json(join(studio,'pilot-assets',name,'index.json'))}))
const clips = json(process.env.AVATAR_LOCAL_RECORDINGS || join(homedir(),'Downloads','ca2-345-3voices-36lines.json')).items
const usable = clips.filter(c=>['ava','andrew','alloy'].includes(c.voice)&&Number.isInteger(c.lineIndex)&&c.text&&c.base64)
assert.equal(new Set(usable.map(c=>c.voice+'/'+c.lineIndex)).size,36,'36 permitted local recordings required')
const outputs = process.env.AVATAR_PREBUILT==='1' ? new Map(
  ['/review.css','/timing.js','/review.js','/studio-human-articulation.worker.ts','/avatar-stream/compiler.worker.ts','/compiler.worker.ts'].map(path=>{
    const file=join(run,'out/offline/frontend',path)
    return [path,read(file)]
  })
) : (await import('./compile.mjs')).outputs
// Freeze executable assets and dictionary alongside the compiled bundles for the entire run.
for (const path of ['/avatar-stream/pcm.js','/speech-shapes/cmudict/cmudict.compact.txt']) outputs.set(path, read(join(studio,'public',path)))
const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Presenter studio · Offline review</title><link rel="stylesheet" href="/review.css"><div id="root"></div><script type="module" src="/review.js"></script></html>'
const types={'.webp':'image/webp','.js':'text/javascript','.ts':'text/javascript','.css':'text/css','.json':'application/json','.txt':'text/plain','.png':'image/png','.svg':'image/svg+xml'}
const snapshot = process.env.AVATAR_SHELL_BUILD
const shell = new Map()
if (snapshot) {
  assert(/^[A-Za-z0-9_-]{8,50}$/.test(snapshot))
  const base = join(run,'out/offline/offline-shell',snapshot)
  const inventory = json(join(base,'files.json'))
  assert.equal(inventory.build,snapshot)
  for (const [name,sum] of inventory.files) {
    assert(!name.split('/').includes('..') && /^(?:static\/.+\.(?:js|woff2?|css)|builder\.html|profile\.html)$/.test(name))
    const bytes = read(join(base,name))
    assert.equal(digest(bytes),sum)
    if(name.endsWith('.html')){
      const template=bytes.toString('utf8')
      const data=template.replace('<head>','<head><script src="/app-fixture.js"></script>')
      assert.notEqual(template,data)
      shell.set(name==='builder.html'?'/builder':'/settings/profile',[data,'text/html; charset=utf-8'])
    }else shell.set('/_next/'+name,[bytes,types[extname(name)]||'font/'+extname(name).slice(1)])
  }
  shell.set('/app-fixture.js',[read(join(studio,'scripts/avatar/offline/app-fixture.js')),types['.js']])
}
export function offlineServer(port=43170){
 const host='127.0.0.1:'+port
 return createServer(async (req,res)=>{
   res.setHeader('Cache-Control','no-store')
   res.setHeader('Cross-Origin-Resource-Policy','same-origin')
   res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'")
   res.setHeader('Permissions-Policy','microphone=(), camera=()')
   res.setHeader('X-Content-Type-Options','nosniff')
   const fail=(status=404)=>{res.writeHead(status);res.end()}
   const send=(data,mime='application/json')=>{res.writeHead(200,{'Content-Type':mime});res.end(mime==='application/json'&&!Buffer.isBuffer(data)?JSON.stringify(data):data)}
   try{
    if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host) || !['same-origin','none',undefined].includes(req.headers['sec-fetch-site']))return fail(403)
    const path=decodeURIComponent(req.url.split('?')[0])
    if(snapshot && req.method==='GET' && shell.has(path)){
      if(path==='/builder'||path==='/settings/profile'){
        res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
      }
      return send(...shell.get(path))
    }
    if(!/^\/[a-zA-Z0-9./_-]*$/.test(path)||path.includes('..'))return fail(400)
    const mime=types[extname(path)]
    const current=req.headers.cookie?.match(/(?:^|; )review=([a-z]+)(?:;|$)/)?.[1]
    const primary=ids.includes(current)?current:null
    if(path==='/api/avatar/companions'&&req.method==='PATCH'){
      if(req.headers.origin!=='http://'+host)return fail(403)
      let body=''
      for await(const chunk of req){body+=chunk;if(body.length>512)return fail(400)}
      const id=JSON.parse(body).primary_companion_id
      if(!ids.includes(id))return fail(400)
      res.setHeader('Set-Cookie','review='+id+'; HttpOnly; SameSite=Strict; Path=/')
      return send({primary_companion_id:id,companions:[]})
    }
    if(!['GET','HEAD'].includes(req.method))return fail(405)
    if(path==='/start')return send(startPage(entries,root,snapshot),'text/html; charset=utf-8')
    if(path==='/'||path==='/board'||path==='/timing'||path==='/deck')return send(path==='/timing'?html.replace('/review.js','/timing.js'):snapshot?html.replace('<title>', '<meta name="studio-build" content="'+snapshot+'"><title>'):html,'text/html; charset=utf-8')
    if(outputs.has(path))return send(outputs.get(path),mime)
    if(snapshot){
      const user={id:'offline-fixture',email:'qa@example.invalid',name:'QA',approved:true,tier:'free'}
      if(path==='/api/auth/session')return send({user,expires:new Date(Date.now()+3600000).toISOString()})
      if(path==='/api/director/ws-token')return send({auth_enabled:false})
      if(path==='/api/profile')return send({user,profile:user})
      if(path==='/api/sessions')return send({sessions:[],total:0,hasMore:false})
      if(/^\/api\/sessions\/[A-Za-z0-9_-]{1,100}$/.test(path))return send({session:{id:path.split('/').pop(),status:'active',currentStage:0,messages:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}})
      if(path==='/api/version')return send({buildId:snapshot})
      if(path==='/api/subscription')return send({subscription:null})
      if(path==='/api/themes/standard')return send({themes:[]})
    }
    if(path==='/api/avatar/companions')return send({primary_companion_id:primary||'maya',companions:[],primary_companion_explicit:!!primary})
    if(path==='/api/avatar/companion-choice')return send({chosen:!!primary,primary_companion_id:primary})
    if(path==='/api/avatar/cast/status')return send({service:false})
    if(path===root+'catalog.json')return send({schema:1,revision:sha,entries})
    if(path==='/fixtures/lines')return send(usable.filter(c=>c.voice==='ava').map(({text,lineIndex})=>({text,lineIndex})))
    const sample=/^\/api\/narration\/voice\/sample\/(ava|andrew|alloy)$/.exec(path)
    if(sample && req.headers['sec-fetch-site']==='same-origin'){
      const clip=usable.find(c=>c.voice===sample[1]&&c.lineIndex===6)
      if(!clip)return fail()
      return send(Buffer.from(clip.base64,'base64'),'audio/mpeg')
    }
    if(path.startsWith('/fixtures/voice/')){
      if(req.headers['sec-fetch-site']!=='same-origin')return fail(403)
      const item=usable.find(c=>path==='/fixtures/voice/'+c.voice+'/'+c.lineIndex)
      if(!item)return fail()
      return send(Buffer.from(item.base64,'base64'),'audio/mpeg')
    }
    if(path.startsWith(root)){
      const key=path.slice(root.length)
      const row=assets.get(key)
      if(!row)return fail()
      const bytes=read(join(source,'packs',key))
      assert(bytes.length===row.bytes&&digest(bytes)===row.sha256)
      return send(bytes,mime)
    }
    for(const {base,index,name} of bundles)if(path.startsWith(base)){
      const key=path.slice(base.length), row=Object.hasOwn(index.files,key)?index.files[key]:null
      if(!row)return fail()
      if(req.method==='HEAD'){
        res.writeHead(204,{[name==='human-call'?'X-Studio-Human-Call':'X-Studio-Maya-Call']:'enabled'});return res.end()
      }
      const fd=openSync(join(studio,'pilot-assets',name,name==='human-call'?key.split('/')[0]+'.bin':'packs.bin'),'r')
      const bytes=Buffer.alloc(row.bytes)
      try{assert.equal(readSync(fd,bytes,0,row.bytes,row.offset),row.bytes)}finally{closeSync(fd)}
      assert.equal(digest(bytes),row.sha256)
      return send(bytes,mime)
    }
    fail()
   }catch{fail(422)}
 })
}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.AVATAR_REVIEW_PORT||43170)
 offlineServer(port).listen(port,'127.0.0.1',()=>console.log('Local Studio replay http://127.0.0.1:'+port+'/ · preseal '+sha.slice(0,12)))
}
