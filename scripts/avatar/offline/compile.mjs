import {timingObserver,timingObserverDigests} from './timing-observer.mjs'
import {createRequire} from 'node:module'
import {writeFileSync,mkdirSync} from 'node:fs'
import {join,resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
export const studio=fileURLToPath(new URL('../../../',import.meta.url))
const require=createRequire(join(studio,'../tools/package.json'))
const sha = '65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4'
const {build}=require('esbuild')
const flags = 'V4_SHELL CHAT_V2 VOICE_CALL VOICE_CALL_CC_ENABLED PROFILE_COMPANIONS_ENABLED AVATAR_CAST_ENABLED AVATAR_CLAY_SETTING_ENABLED VOICE_PRESENTER_PROFILE_ENABLED VOICE_READY_PLAYBACK_ENABLED VOICE_TIMING_SIGNAL_ENABLED'.split(' ')
export const env = Object.fromEntries(flags.map(f=>['NEXT_PUBLIC_STUDIO_'+f,'true']))
env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION=sha
const define={'process.env':'{}','process.env.NODE_ENV':'"production"',...Object.fromEntries(Object.entries(env).map(([k,v])=>['process.env.'+k,JSON.stringify(v)]))}
const outputs = new Map()
const mockAccount = {name:'isolated-account',setup(api){
  api.onResolve({filter:/^@\/hooks\/use-auth$/},()=>({path:'auth',namespace:'offline'}))
  api.onLoad({filter:/.*/,namespace:'offline'},()=>({contents:'const account = {isAuthenticated:true,isLoading:false,user:{id:"stock-review"}}; export const useAuth=()=>account;'}))
}}
for (const [name,entry] of [['timing.js','scripts/avatar/offline/instrumented.tsx'],['review.js','scripts/avatar/offline/review.tsx'],['studio-human-articulation.worker.ts','lib/studio-human-articulation.worker.ts'],['avatar-stream/compiler.worker.ts','lib/avatar-stream/compiler.worker.ts']]) {
 const result=await build({absWorkingDir:studio,entryPoints:[entry],outfile:name.replace(/\.ts$/,'.js'),bundle:true,write:false,jsx:'automatic',format:'esm',define,plugins:name==='timing.js'?[mockAccount,timingObserver]:[mockAccount],banner:{js:'var process={env:{}};'}})
 for(const file of result.outputFiles) outputs.set('/'+(file.path.endsWith('.css')?'review.css':name),file.contents)
}
outputs.set('/compiler.worker.ts',outputs.get('/avatar-stream/compiler.worker.ts'))

export {outputs}
if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 mkdirSync(join(studio,'../out/offline/frontend'),{recursive:true})
 writeFileSync(join(studio,'../out/offline/frontend/observer.json'),JSON.stringify(timingObserverDigests()))
 for(const [path,data] of outputs){
   const target=join(studio,'../out/offline/frontend',path)
   mkdirSync(dirname(target),{recursive:true})
   writeFileSync(target,data)
 }
}
