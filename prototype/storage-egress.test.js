import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID,createHash} from 'node:crypto'
const village='village-v1.json',presence='street-presence-v1.json'
test('real storage adapter + Edge handler: unchanged version saves full payload, writes remain conditional',async()=>{
 const prevFetch=globalThis.fetch,prevDeno=globalThis.Deno,env={...process.env}
 let handler,reads=[],transfers=[],outages=false
 const prodToken=randomUUID(),previewToken=randomUUID()
 const tokens=new Map([[prodToken,'production'],[previewToken,'preview']].map(([k,v])=>[createHash('sha256').update(k).digest('hex'),v]))
 const rows=new Map()
 const key=(scope,name)=>scope+':'+name
 const set=(scope,name,body)=>{const row={version:randomUUID(),body};rows.set(key(scope,name),row);return row}
 const json=(data,status=200)=>Response.json(data,{status})
 const original=set('production',village,[{actor:101,name:'demo',inbox:[{body:'x'.repeat(20000)}]}])
 set('production',presence,[])
 set('preview',village,[{actor:999}])
 try{
 globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?'https://database.fixture':'fixture-secret'},serve:fn=>{handler=fn}}
 await import('../supabase/functions/alley-storage/index.ts')
 process.env.VERCEL_ENV='production';process.env.ALLEY_PROD_STORAGE_TOKEN=prodToken;process.env.ALLEY_STORAGE_TOKEN=previewToken
 globalThis.fetch=async(url,init={})=>{
  const u=new URL(url)
  if(u.pathname==='/functions/v1/alley-storage'){
   const input=JSON.parse(init.body)
   const r=await handler(new Request(url,init))
   transfers.push({op:input.op,name:input.name,bytes:(await r.clone().text()).length,status:r.status})
   return r
  }
  const params=u.searchParams
  const eq=n=>params.get(n)?.slice(3)
  if(u.pathname.endsWith('/alley_storage_credentials'))return json(tokens.has(eq('token_hash'))?[{scope:tokens.get(eq('token_hash'))}]:[])
  assert.ok(u.pathname.endsWith('/alley_state'))
  if(outages)return json([],500)
  const rowKey=key(eq('scope'),eq('name')),row=rows.get(rowKey),select=params.get('select')
  reads.push({method:init.method||'GET',select})
  if(init.method==='PATCH'){
   if(!row||row.version!==eq('version'))return json([])
   const next=JSON.parse(init.body);rows.set(rowKey,next);return json([{version:next.version}])
  }
  if(!row)return json([])
  return json([select==='version'?{version:row.version}:row])
 }
 const {get,put}=await import('./supabase-storage.js')
 const read=async(name)=>{const r=await get(name);return [r.blob.etag,await new Response(r.stream).json()]}
 assert.deepEqual(await read(village),[original.version,original.body])
 const cold=transfers.at(-1).bytes
 for(let i=0;i<30;i++)assert.deepEqual(await read(village),[original.version,original.body])
 const warm=transfers.at(-1).bytes
 assert.ok(warm<cold/100)
 assert.equal(reads.filter(x=>x.select==='body,version').length,1)
 assert.equal(reads.filter(x=>x.select==='version').length,30)
 // Another server changes an account e.g. bans/logs out a player. The next
 // read MUST see it with no stale window, even if the same instance is warm.
 const external=set('production',village,[{actor:101,townBlock:{until:Date.now()+60000}}])
 assert.deepEqual(await read(village),[external.version,external.body])
 // Old version write must fail; new version writes still work and stay fresh.
 await assert.rejects(put(village,'[]',{ifMatch:original.version}),e=>e.status===409)
 const written=await put(village,JSON.stringify([{actor:103}]),{ifMatch:external.version})
 assert.deepEqual(await read(village),[written.version,[{actor:103}]])
 assert.ok(reads.filter(x=>x.method==='PATCH').every(x=>x.select==='version'))
 {
  process.env.VERCEL_ENV='preview';assert.deepEqual((await read(village))[1],[{actor:999}])
  process.env.VERCEL_ENV='production';assert.deepEqual((await read(village))[1],[{actor:103}])
 }
 // Revoked token or storage outage must never return the cached data.
 tokens.delete(createHash('sha256').update(prodToken).digest('hex'))
 await assert.rejects(get(village),e=>e.status===401)
 tokens.set(createHash('sha256').update(prodToken).digest('hex'),'production')
 outages=true;await assert.rejects(get(village),e=>e.status===503);outages=false
 await read(presence);assert.deepEqual((await read(presence))[1],[])
 // A production record disappearing is still a migration error, not stale success.
 rows.delete(key('production',presence));await assert.rejects(get(presence),e=>e.status===503)
 console.log('fixture full response',cold,'bytes; unchanged response',warm,'bytes')
 }finally{
  globalThis.fetch=prevFetch;globalThis.Deno=prevDeno
  for(const k of Object.keys(process.env))if(!(k in env))delete process.env[k]
  Object.assign(process.env,env)
 }
})
