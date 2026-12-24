// Node preload for the isolated QA build only. Simulates service + static stock
// responses in memory. It makes no HTTP requests. The OS denies outbound sockets.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const base=process.cwd()
if(!base.startsWith('/private/tmp/av-offline-check.')||!base.endsWith('/next-run')||!fs.existsSync('.isolated-test-root'))throw Error('QA only')
const revision=process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION
const old=process.env.AV_OFFLINE_PRIOR
const summary='qa-proxy-calls.txt'
const digest=data=>crypto.createHash('sha256').update(data).digest('hex')
globalThis.fetch=async function(input,init){
 const req=new Request(input,init)
 const url=new URL(req.url)
 const route=url.origin==='https://avatar-spawn-uat.up.railway.app'?'service':url.origin==='https://deckster-xyz-uat.vercel.app'?'fallback':'rejected'
 const prefix=route==='service'?'/cast/v1/':'/companions/cast/'
 const record=label=>fs.appendFileSync(summary,label+'\n')
 if(req.method!=='GET'||url.search||route==='rejected'||!url.pathname.startsWith(prefix)||
 ['cookie','authorization','x-spawn-app-key','x-spawn-user','x-spawn-tenant'].some(k=>req.headers.has(k))){
   record('rejected');throw Error('QA request outside scope')
 }
 const parts=url.pathname.slice(prefix.length).split('/')
 const rev=parts.shift()
 if(![revision,old].includes(rev)||!parts.every(p=>/^[a-z0-9_-]+(?:\.(?:webp|png|json))?$/.test(p))){
   record('rejected');throw Error('unknown fixture revision')
 }
 const key=parts.join('/')
 record(route)
 let data=fs.readFileSync(path.join('public/companions/cast',revision,key))
 if(rev===old&&key==='bob/motion/manifest.json')data=Buffer.concat([data,Buffer.from('\n')])
 if(rev===old&&key==='catalog.json')data=Buffer.from(data.toString('utf8').replace(revision,old))
 const tag='"'+digest(data)+'"'
 const mime=key.endsWith('json')?'application/json':key.endsWith('webp')?'image/webp':'image/png'
 const headers={'Content-Type':mime,ETag:tag}
 const fault=fs.readFileSync('qa-fault.txt','utf8')
 if(fault==='both'||route==='service'&&fault==='wrong')return new Response('tampered',{headers})
 if(route==='service'&&fault==='offline')throw Error('fixture down')
 if(req.headers.get('if-none-match')===tag)return new Response(null,{status:304,headers})
 return new Response(data,{headers})
}
