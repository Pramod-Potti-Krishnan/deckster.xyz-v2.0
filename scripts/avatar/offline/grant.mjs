import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
const require=createRequire(resolve('../tools/package.json'))
const source=require('esbuild').buildSync({stdin:{contents:`export * from './lib/server/avatar-voice-session';export * from './lib/avatar-stream/rehearsal';export * from './app/api/studio/voice/realtime/session/route'`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'cjs',write:false})
const m={exports:{}}
Function('exports','module',source.outputFiles[0].text)(m.exports,m)
const {sessionGrant,OfflineSessionRoute,OfflineDirector,POST}=m.exports
const origin='https://offline.invalid',socketUrl='wss://localhost/v1/studio/voice/realtime',body={conversationId:'local-review',mode:'hold'}
let t=100000, tickets=0, checks=0
const gateway=new OfflineSessionRoute(()=>t,origin),director=new OfflineDirector()
const id={owner:'fixture',session:'fixture-login'},rights={presenter:'gabe',allowed:true,costLimit:80,active:false,approvedStockVoice:'marin'}
const binding={origin,session:id.session,conversationId:body.conversationId,presenter:rights.presenter,limit:rights.costLimit}
const post=(payload=body,extra={})=>new Request(origin+'/api/studio/voice/realtime/session',{method:'POST',headers:{origin,'sec-fetch-site':'same-origin','content-type':'application/json',...extra},body:JSON.stringify(payload)})
const allowed={enabled:true,allowlisted:true,authenticated:true,csrf:true,permitted:true,configured:true,voiceApproved:true,offlineCapture:true,bounded:true}
const deps={enabled:true,origin,socketUrl,now:()=>t,authenticate:async()=>id,csrf:()=>true,
 resolve:async(_,key)=>key===body.conversationId?rights:null,
 issue:async input=>{
  tickets++
  assert.equal(input.owner,id.owner);assert.equal(input.presenter,rights.presenter)
  const {status,body:value}=gateway.issue({conversationId:input.conversationId,mode:input.mode},binding,allowed)
  return {status,value}
 }}
async function check(status,overrides={},req=post()){
 const res=await sessionGrant(req,{...deps,...overrides})
 assert.equal(res.status,status);assert.match(res.headers.get('cache-control'),/no-store/);checks++
 if(status!==200){assert.equal(await res.text(),'');return}
 const data=await res.json()
 assert.deepEqual(Object.keys(data).sort(),['expiresAt','grant','socketUrl','v'])
 return {type:'open',v:1,grant:data.grant}
}
delete process.env.STUDIO_VOICE_REALTIME_ENABLED
assert.equal((await POST(post())).status,404)
process.env.STUDIO_VOICE_REALTIME_ENABLED='true'
assert.equal((await POST(post())).status,503)
await check(404,{enabled:false});await check(401,{authenticate:async()=>null})
await check(403,{csrf:()=>false});await check(403,{},post(body,{origin:'https://elsewhere.invalid'}))
await check(403,{},post({...body,conversationId:'other'}))
for(const key of ['voice','owner','instructions','budget','tools'])await check(403,{},post({...body,[key]:'override'}))
await check(403,{},post({...body,mode:'auto'}))
await check(409,{resolve:async()=>({...rights,active:true})})
await check(503,{resolve:async()=>({...rights,costLimit:0})})
await check(503,{socketUrl:socketUrl+'?key=x'})
assert.equal(tickets,0)
// A tick elapsing between validation and issue must not reject a fresh ticket.
const delayed=await check(200,{issue:async input=>{t+=1;return deps.issue(input)}})
gateway.open(delayed,binding,t,director).close()
for(const lifetime of [0,-1,30001]){
 await check(503,{issue:async()=>({status:200,value:{socketUrl,grant:'a'.repeat(36),expiresAt:t+lifetime}})})
}
for(const shift of [30000,-1]){
 await check(503,{issue:async()=>{t+=shift;return {status:200,value:{socketUrl,grant:'b'.repeat(36),expiresAt:t+30000}}}})
}
const expired=await check(200);t+=30000
assert.throws(()=>gateway.open(expired,binding,t,director))
const other=await check(200);assert.throws(()=>gateway.open(other,{...binding,presenter:'bob'},t,director))
const ticket=await check(200)
const router=gateway.open(ticket,binding,t,director)
await check(409);router.close()
assert.throws(()=>gateway.open(ticket,binding,t,director))
const last=await check(200,{},post({...body,mode:'hands_free'}))
gateway.open(last,binding,t,director).close()
console.log(JSON.stringify({checks,dark:true,expired:true,replayDenied:true,wrongPresenterDenied:true,network:0}))
