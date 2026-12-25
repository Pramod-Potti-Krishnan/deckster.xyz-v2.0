/** A11 grant admission. The trusted session and first-connect lock never come from the request body. */
type Mode='hold'|'hands_free'
type Identity={ owner:string; session:string }
type Entitlement={presenter:string;approvedStockVoice:string;allowed:boolean;costLimit:number;active:boolean}
type Grant={grant:string;expiresAt:number;socketUrl:string}
type Result={status:409|503}|{status:200;value:Grant}
export type GrantDependencies={
  enabled:boolean
  origin:string
  socketUrl:string
  now:()=>number
  authenticate:(req:Request)=>Promise<Identity|null>
  csrf:(req:Request,identity:Identity)=>boolean
  resolve:(identity:Identity,conversationId:string)=>Promise<Entitlement|null>
  issue:(input:Identity & Entitlement & {origin:string;conversationId:string;mode:Mode})=>Promise<Result>
}
const answer=(status:number,body?:unknown)=>new Response(body===undefined?null:JSON.stringify(body),{
  status,headers:{'Cache-Control':'private, no-store','Content-Type':'application/json','Referrer-Policy':'no-referrer'},
})
async function read(req:Request){
 const reader=req.body?.getReader()
 if(!reader)return
 let size=0,text=''
 const decoder=new TextDecoder('utf-8',{fatal:true})
 try{
   for(;;){
     const {value,done}=await reader.read()
     if(done)break
     size+=value.byteLength
     if(size>512){void reader.cancel();return}
     text+=decoder.decode(value,{stream:true})
   }
   const data=JSON.parse(text+decoder.decode())
   if(data && Object.keys(data).length===2 && typeof data.conversationId==='string' &&
      data.conversationId!=='new' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(data.conversationId) &&
      (data.mode==='hold'||data.mode==='hands_free'))return data as {conversationId:string;mode:Mode}
 }catch{return}finally{reader.releaseLock()}
}
/** Fail closed until the Router and Director have approved service implementations. No outbound default. */
export async function sessionGrant(request:Request,deps?:GrantDependencies):Promise<Response>{
 if(!deps?.enabled||request.method!=='POST')return answer(404)
 try{
   const identity=await deps.authenticate(request)
   if(!identity?.owner||!identity.session)return answer(401)
   if(request.headers.get('origin')!==deps.origin||new URL(request.url).origin!==deps.origin ||
      request.headers.get('sec-fetch-site')!=='same-origin'||!deps.csrf(request,identity)||
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return answer(403)
   const body=await read(request)
   if(!body)return answer(403)
   const lock=await deps.resolve(identity,body.conversationId)
   if(!lock?.allowed||!lock.presenter||!lock.approvedStockVoice)return answer(403)
   if(lock.active)return answer(409)
   if(!Number.isSafeInteger(lock.costLimit)||lock.costLimit<=0)return answer(503)
   const socket=new URL(deps.socketUrl)
   if(socket.protocol!=='wss:'||socket.username||socket.password||socket.search||socket.hash||
      socket.pathname!=='/v1/studio/voice/realtime')return answer(503)
   const requestedAt=deps.now()
   const result=await deps.issue({...identity,...lock,...body,origin:deps.origin})
   if(result.status!==200)return answer(result.status===409?409:503)
   const {socketUrl,expiresAt,grant}=result.value
   // The Router mints the grant after the request. Compare its remaining
   // lifetime at receipt, never add time to the issuer's expiry.
   const now=deps.now()
   if(now<requestedAt||now-requestedAt>=30000||socketUrl!==deps.socketUrl||!Number.isSafeInteger(expiresAt)||expiresAt<=now||
      expiresAt-now>30000||!/^[-a-zA-Z0-9_]{32,256}$/.test(grant))return answer(503)
   return answer(200,{v:1,socketUrl,expiresAt,grant})
 }catch{return answer(503)}
}
