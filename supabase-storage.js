const endpoint='https://wbubycplwlrynveptjwp.supabase.co/functions/v1/alley-storage'
async function storage(op,name,extra={}){
 const token=process.env.VERCEL_ENV==='production'?process.env.ALLEY_PROD_STORAGE_TOKEN:process.env.ALLEY_STORAGE_TOKEN
 if(!token)throw Error('Storage credential missing')
 const res=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({op,name,...extra}),signal:AbortSignal.timeout(15000)})
 if(!res.ok){const detail=await res.json().catch(()=>({}));const e=new Error(detail.error||('Supabase storage '+res.status));e.status=res.status;e.detail=detail;if(res.status===409)e.name='BlobPreconditionFailedError';throw e}
 return res.json()
}
export async function get(name){const {row}=await storage('get',name);return row?{stream:new Response(JSON.stringify(row.body)).body,blob:{etag:row.version}}:null}
export async function put(name,body,options){return storage('put',name,{body:JSON.parse(body),version:options.ifMatch??null})}
export async function cinemaStorage(op,extra={}){return storage(op,'cinema-videos',extra)}
