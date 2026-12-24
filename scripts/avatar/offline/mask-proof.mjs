// Run the original W3 browser function without modifying it or generating a verdict.
import {readFileSync,statfsSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const cwd=process.cwd()
assert(cwd.startsWith('/private/tmp/av-offline-check.'))
const inventory=join(cwd,'stage/retained-preseal-20261221')
const sha=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const digest=sha(join(inventory,'candidate-inventory.tsv'))
assert(digest==='65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4')
const diagnostic=process.env.C2_DIAGNOSTIC==='1'
const script=resolve(cwd,diagnostic?'painter-deps-diagnostic.mjs':'stock-pixel-proof.mjs')
const toolHash=sha(script)
assert(toolHash===process.env.C2_HASH)
assert(toolHash===(diagnostic?'b5d564a7d1414b52ed8204f04a8715f5efd3eb1235fa63d622935284f4903c14':'77660ac89fc392a8af82adabdee8a550cc3fa6b2cdd3923ee3acf68370368ff7'))
const {pixelProof}=await import(pathToFileURL(script).href)
process.env.AV_OUTPUT_ROOT=join(cwd,'out')
process.env.AV_STUDIO_ROOT=join(cwd,'studio-offline')
const people='gabe maya kofi arjun hana noor lucia dottie'.split(' ')
const creatures='bob tao sage ember rook penny vera juno felix ollie clover ziggy'.split(' ')
for(const id of [...people,...creatures]){
 const disk=statfsSync(cwd)
 assert(disk.bavail*disk.bsize>=8*1024**3)
 assert(Number(execFileSync('/usr/bin/memory_pressure',['-Q'],{encoding:'utf8'}).match(/free percentage: (\d+)%/)?.[1])>=25)
 const pack=join(cwd,'next-run/public/companions/cast',digest,id)
 const rig=people.includes(id)?'layers':'frames'
 try{
  const proof=await pixelProof(pack,rig)
  console.log(JSON.stringify({id,digest,toolHash,diagnostic,pass:true,...proof}))
 }catch(error){
  console.log(JSON.stringify({id,digest,toolHash,diagnostic,pass:false,name:error.name,drift:error.message.startsWith('outside-patch')}))
  process.exitCode=1
 }
}
