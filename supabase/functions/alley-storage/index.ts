const url=Deno.env.get("SUPABASE_URL");
const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const headers={apikey:key!,Authorization:"Bearer "+key,"Content-Type":"application/json"};
const rest=async(path:string,init:RequestInit={})=>fetch(url+"/rest/v1/"+path,{...init,headers:{...headers,...(init.headers||{})}});
const storage=async(path:string,init:RequestInit={})=>fetch(url+"/storage/v1/"+path,{...init,headers:{...headers,...(init.headers||{})}});
const encoded=(path:string)=>path.split("/").map(encodeURIComponent).join("/");
async function storageUsage(){
 const r=await rest("rpc/alley_storage_total_bytes",{method:"POST",body:"{}"});
 if(!r.ok)throw Error("storage usage query failed");
 return Number(await r.json())||0;
}
async function cinema(input:any){
 const op=input.op;
 if(op==="cinema-aparat-register"){
  const {id,title,play_url,duration_seconds}=input;
  let parsed:URL;
  try{parsed=new URL(play_url)}catch{return reply({error:"invalid CDN URL"},400)}
  if(!/^[0-9a-f-]{36}$/i.test(id||"")||typeof title!=="string"||!title.trim()||title.trim().length>120||parsed.protocol!=="https:"||!parsed.hostname.endsWith(".asset.aparat.com")||!/^\/aparat-video\/[a-f0-9-]+-\d+p\.mp4$/i.test(parsed.pathname)||!parsed.searchParams.has("wmsAuthSign")||typeof duration_seconds!=="number"||!Number.isFinite(duration_seconds)||duration_seconds<=0||duration_seconds>86400)return reply({error:"invalid Aparat movie"},400);
  const ins=await rest("alley_cinema_movies",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({id,title:title.trim(),object_path:"aparat-url:"+parsed.href,mime_type:"video/mp4",size_bytes:0,duration_seconds,status:"ready",uploaded_by:101})});
  if(!ins.ok)return reply({error:"movie record unavailable"},503);
  return reply({movie:(await ins.json())[0]});
 }
 if(op==="cinema-upload-url"){
  const {id,path,title,mime_type,size_bytes,duration_seconds}=input;
  const ext=mime_type==="video/mp4"?"mp4":mime_type==="video/webm"?"webm":"";
  if(!/^[0-9a-f-]{36}$/i.test(id||"")||!ext||path!==id+"."+ext||
   typeof title!=="string"||!title.trim()||title.trim().length>120||
   !Number.isSafeInteger(size_bytes)||size_bytes<1||size_bytes>52428800||
   typeof duration_seconds!=="number"||!Number.isFinite(duration_seconds)||duration_seconds<=0||duration_seconds>86400)
   return reply({error:"invalid metadata"},400);
  const used=await storageUsage();
  if(used+size_bytes>1000000000)return reply({error:"storage quota exceeded",usedBytes:used,limitBytes:1000000000},413);
  const ins=await rest("alley_cinema_movies",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({id,title:title.trim(),object_path:path,mime_type,size_bytes,duration_seconds,status:"pending",uploaded_by:101})});
  if(!ins.ok)return reply({error:"movie record unavailable"},503);
  const signed=await storage("object/upload/sign/cinema-videos/"+encoded(path),{method:"POST",headers:{"x-upsert":"false"},body:"{}"});
  if(!signed.ok){await rest("alley_cinema_movies?id=eq."+id,{method:"DELETE"});return reply({error:"signed upload unavailable"},503);}
  const data=await signed.json();
  return reply({id,path,token:data.token,url:data.url||data.signedUrl||data.signedURL,expiresIn:7200});
 }
 if(op==="cinema-complete"){
  const id=input.id;
  if(!/^[0-9a-f-]{36}$/i.test(id||""))return reply({error:"invalid id"},400);
  const found=await rest("alley_cinema_movies?select=id,object_path,mime_type,size_bytes&id=eq."+id);
  if(!found.ok)return reply({error:"movie lookup failed"},503);
  const movie=(await found.json())[0];
  if(!movie)return reply({error:"movie not found"},404);
  const head=await storage("object/authenticated/cinema-videos/"+encoded(movie.object_path),{method:"HEAD"});
  if(!head.ok)return reply({error:"uploaded file not found"},409);
  const actual=Number(head.headers.get("content-length"));
  const type=(head.headers.get("content-type")||"").split(";")[0].toLowerCase();
  if(!Number.isSafeInteger(actual)||actual!==Number(movie.size_bytes)||actual>52428800||type!==movie.mime_type)
   return reply({error:"uploaded file validation failed"},422);
  const done=await rest("alley_cinema_movies?id=eq."+id,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({status:"ready"})});
  if(!done.ok)return reply({error:"movie completion failed"},503);
  return reply({movie:(await done.json())[0]});
 }
 if(op==="cinema-list"){
  const r=await rest("alley_cinema_movies?select=id,title,object_path,mime_type,size_bytes,duration_seconds,created_at,status&status=eq.ready&order=created_at.desc");
  if(!r.ok)return reply({error:"movie list unavailable"},503);
  return reply({movies:await r.json(),storageUsedBytes:await storageUsage(),storageLimitBytes:1000000000});
 }
 if(op==="cinema-delete"){
  const id=input.id;
  if(!/^[0-9a-f-]{36}$/i.test(id||""))return reply({error:"invalid id"},400);
  const found=await rest("alley_cinema_movies?select=id,object_path&id=eq."+id);
  if(!found.ok)return reply({error:"movie lookup failed"},503);
  const movie=(await found.json())[0];
  if(!movie)return reply({error:"movie not found"},404);
  if(!String(movie.object_path||"").startsWith("aparat-url:")){
   const del=await storage("object/cinema-videos",{method:"DELETE",body:JSON.stringify({prefixes:[movie.object_path]})});
   if(!del.ok)return reply({error:"storage delete failed"},503);
  }
  await rest("alley_cinema_state?id=eq.1&movie_id=eq."+id,{method:"PATCH",body:JSON.stringify({movie_id:null,status:"stopped",position_seconds:0,anchor_server_ms:null,revision:Date.now(),updated_at:new Date().toISOString()})});
  const row=await rest("alley_cinema_movies?id=eq."+id,{method:"DELETE"});
  if(!row.ok)return reply({error:"movie record delete failed"},503);
  return reply({ok:true});
 }
 if(op==="cinema-state-get"){
  const r=await rest("alley_cinema_state?select=*&id=eq.1");
  if(!r.ok)return reply({error:"state unavailable"},503);
  const state=(await r.json())[0]||null;
  if(!state||!state.movie_id)return reply({state,movie:null,playUrl:null});
  const m=await rest("alley_cinema_movies?select=id,title,object_path,mime_type,size_bytes,duration_seconds,status&id=eq."+state.movie_id+"&status=eq.ready");
  if(!m.ok)return reply({error:"movie unavailable"},503);
  const movie=(await m.json())[0];
  if(!movie)return reply({state:{...state,movie_id:null,status:"stopped"},movie:null,playUrl:null});
  if(input.include_url!==true)return reply({state,movie,playUrl:null,serverTime:Date.now()});
  if(String(movie.object_path||"").startsWith("aparat-url:"))return reply({state,movie,playUrl:String(movie.object_path).slice("aparat-url:".length),serverTime:Date.now()});
  const signed=await storage("object/sign/cinema-videos/"+encoded(movie.object_path),{method:"POST",body:JSON.stringify({expiresIn:900})});
  if(!signed.ok)return reply({error:"play URL unavailable"},503);
  const data=await signed.json();
  const signedPath=data.signedURL||data.signedUrl||data.url;
  return reply({state,movie,playUrl:signedPath?.startsWith("http")?signedPath:url+"/storage/v1"+signedPath,serverTime:Date.now()});
 }
 if(op==="cinema-state-set"){
  const {movie_id,status,position_seconds,anchor_server_ms,volume}=input;
  if(!["stopped","playing","paused","screen_off"].includes(status)||
    !Number.isFinite(position_seconds)||position_seconds<0||position_seconds>86400||
    !(anchor_server_ms===null||Number.isSafeInteger(anchor_server_ms))||
    !Number.isInteger(volume)||volume<0||volume>100)return reply({error:"invalid state"},400);
  if(movie_id!==null&&!/^[0-9a-f-]{36}$/i.test(movie_id||""))return reply({error:"invalid movie"},400);
  const current=await rest("alley_cinema_state?select=revision&id=eq.1");
  if(!current.ok)return reply({error:"state unavailable"},503);
  const revision=Number((await current.json())[0]?.revision||0)+1;
  const updated=await rest("alley_cinema_state?id=eq.1",{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify({movie_id,status,position_seconds,anchor_server_ms,volume,revision,updated_at:new Date().toISOString()})});
  if(!updated.ok)return reply({error:"state update failed"},503);
  return reply({state:(await updated.json())[0]||null});
 }
 return reply({error:"unknown operation"},400);
}
Deno.serve(async req=>{
 try{
  if(req.method!=="POST")return reply({error:"method"},405);
  const auth=req.headers.get("authorization")||"";
  if(!/^Bearer [0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(auth))return reply({error:"unauthorized"},401);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(auth.slice(7))))).map(x=>x.toString(16).padStart(2,"0")).join("");
  const cr=await rest("alley_storage_credentials?select=scope&token_hash=eq."+hash);
  if(!cr.ok)throw Error("credential query");
  const scope=(await cr.json())[0]?.scope;
  if(!scope)return reply({error:"unauthorized"},401);
  const raw=await req.text();
  if(raw.length>2000000)return reply({error:"payload too large"},413);
  let input;
  try{input=JSON.parse(raw)}catch{return reply({error:"invalid JSON"},400)}
  const {name,op,body,version}=input||{};
  if(typeof op==="string"&&op.startsWith("cinema-")){if(scope!=="production")return reply({error:"production scope required"},403);return await cinema(input);}
  if(!["village-v1.json","street-presence-v1.json"].includes(name))return reply({error:"invalid name"},400);
  const filter="scope=eq."+scope+"&name=eq."+encodeURIComponent(name);
  if(op==="get"){
   // Validate the cached UUID against authoritative storage on EVERY request.
   // A version match reveals no body; a mismatch or a cold client gets the latest row.
   if(typeof input.ifVersion==="string"&&/^[0-9a-f-]{36}$/i.test(input.ifVersion)){
    const check=await rest("alley_state?select=version&"+filter);
    if(!check.ok)throw Error("version check");
    const current=(await check.json())[0];
    if(current?.version===input.ifVersion)return reply({unchanged:true,version:current.version});
    if(!current&&scope==="production")return reply({error:"migration required"},503);
    if(!current)return reply({row:null});
   }
   const r=await rest("alley_state?select=body,version&"+filter);
   if(!r.ok)throw Error("read");
   const row=(await r.json())[0];
   if(!row&&scope==="production")return reply({error:"migration required"},503);
   return reply({row:row||null});
  }
  if(op!=="put"||!Array.isArray(body))return reply({error:"invalid write"},400);
  const next=crypto.randomUUID();
  const values={body,version:next,updated_at:new Date().toISOString()};
  if(version===null){
   if(scope==="production")return reply({error:"migration required"},503);
   const r=await rest("alley_state?select=version",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({scope,name,...values})});
   if(r.status===409)return reply({error:"conflict"},409);
   if(!r.ok)throw Error("insert");
  }else{
   if(typeof version!=="string"||!(/^[0-9a-f-]{36}$/i.test(version)))return reply({error:"invalid version"},400);
   const r=await rest("alley_state?select=version&"+filter+"&version=eq."+version,{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(values)});
   if(!r.ok)throw Error("update");
   if(!(await r.json()).length)return reply({error:"conflict"},409);
  }
  return reply({version:next});
 }catch(e){console.error("alley storage failure",e instanceof Error?e.message:"unknown");return reply({error:"storage unavailable"},503)}
});
