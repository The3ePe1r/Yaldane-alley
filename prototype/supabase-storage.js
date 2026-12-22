const endpoint='https://wbubycplwlrynveptjwp.supabase.co/functions/v1/alley-storage'
async function storage(op,name,extra={}){
 const token=process.env.VERCEL_ENV==='production'?process.env.ALLEY_PROD_STORAGE_TOKEN:process.env.ALLEY_STORAGE_TOKEN
 if(!token)throw Error('Storage credential missing')
 const res=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op,name,...extra}),signal:AbortSignal.timeout(15000)})
 if(!res.ok){const detail=await res.json().catch(()=>({}));const e=new Error(detail.error||('Supabase storage '+res.status));e.status=res.status;e.detail=detail;if(res.status===409)e.name='BlobPreconditionFailedError';throw e}
 return res.json()
}
// Only two private documents, held in the server process. Never trust a local
// snapshot without a fresh, authenticated version check in Supabase.
const cache=new Map()
let scopeToken
function tokenScope(){
 const token=process.env.VERCEL_ENV==='production'?process.env.ALLEY_PROD_STORAGE_TOKEN:process.env.ALLEY_STORAGE_TOKEN
 if(token!==scopeToken){scopeToken=token;cache.clear()}
 return token
}
const cacheable=name=>name==='village-v1.json'||name==='street-presence-v1.json'
const snapshot=entry=>({stream:new Response(entry.body).body,blob:{etag:entry.version}})
export async function get(name){
 const token=tokenScope(),cached=cache.get(name)
 const data=await storage('get',name,cached?{ifVersion:cached.version}:{})
 if(data.unchanged===true){
  if(!cached||data.version!==cached.version)throw Error('Invalid storage version response')
  return snapshot(cached)
 }
 const {row}=data
 if(!row){if(scopeToken===token)cache.delete(name);return null}
 const entry={version:row.version,body:JSON.stringify(row.body)}
 if(scopeToken===token&&cacheable(name))cache.set(name,entry)
 return snapshot(entry)
}
export async function put(name,body,options){
 const token=tokenScope()
 const result=await storage('put',name,{body:JSON.parse(body),version:options.ifMatch??null})
 if(scopeToken===token&&cacheable(name)&&typeof result.version==='string')cache.set(name,{version:result.version,body})
 return result
}
export async function cinemaStorage(op,extra={}){return storage(op,'cinema-videos',extra)}
