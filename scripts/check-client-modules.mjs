// Run against a fresh dist after node build-live.js. Stale assets can hide omissions.
import {readFileSync,existsSync} from 'node:fs'
import {resolve,dirname,relative} from 'node:path'
const root=resolve(process.argv[2]||'dist')
const seen=new Set(),missing=new Set()
function visit(file){
  if(seen.has(file))return
  seen.add(file)
  if(!existsSync(file)){missing.add(relative(root,file));return}
  const source=readFileSync(file,'utf8')
  for(const [,name] of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.\.?\/[^'"?]+\.js)(?:\?[^'"]*)?['"]/g)){
    visit(resolve(dirname(file),name))
  }
}
visit(resolve(root,'ui.js'))
for(const file of [...missing].sort())console.error('Missing',file)
console.log(seen.size,'client modules,',missing.size,'missing')
if(missing.size)process.exitCode=1
