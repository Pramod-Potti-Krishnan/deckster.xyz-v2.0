// Isolated build inputs only. This never writes to the release tree or issues a C5 verdict.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { castEntries, inspectInventory } from '../F3/stage.mjs'
const stage = 'qa-stock'
const sha = bytes=>createHash('sha256').update(bytes).digest('hex')
const bytes = readFileSync(stage+'/candidate-inventory.tsv')
const revision=sha(bytes)
assert.equal(revision,'65dbeebf5bf3c5e95b0f03378b399b0748c7263f3214bce8c67365821d2313c4')
assert.equal(process.env.NEXT_PUBLIC_STUDIO_AVATAR_CAST_REVISION,revision)
assert(!existsSync('.git') && existsSync('.isolated-test-root'))
const files = inspectInventory(bytes,revision)
assert.equal(files.size,6475)
const index='scripts/avatar/F3/installed'
const output='public/companions/cast/'+revision
mkdirSync(index+'/'+revision,{recursive:true})
mkdirSync(output,{recursive:true})
for(const [path,{digest,size}] of files){
 const data=readFileSync(stage+'/packs/'+path)
 assert(data.length===size&&sha(data)===digest)
 const dest=output+'/'+path
 mkdirSync(dest.slice(0,dest.lastIndexOf('/')),{recursive:true})
 writeFileSync(dest,data)
}
const catalog=JSON.stringify({schema:1,revision,entries:castEntries()})
writeFileSync(output+'/catalog.json',catalog)
writeFileSync(index+'/'+revision+'/inventory.tsv',bytes)
writeFileSync(index+'/'+revision+'/catalog.sha256',sha(catalog)+'\n')
writeFileSync(index+'/revisions.json',JSON.stringify({schema:1,current:revision,previous:null}))
console.log('QA preseal fixture. C5 held.',revision,files.size,sha(catalog))
