import {createHash,randomUUID,createSign} from 'node:crypto'
import {get,cinemaStorage} from '../supabase-storage.js'
import {isMayor,playerBlock} from '../mayor.js'
import {cinemaWalkable} from '../street.js'

const MAX_BYTES=5*1024*1024*1024
const reply=(res,status,body)=>res.status(status).json(body)
const validId=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value)
const b64url=value=>Buffer.from(value).toString('base64url')
const muxAuth=()=> 'Basic '+Buffer.from(String(process.env.MUX_TOKEN_ID||'')+':'+String(process.env.MUX_TOKEN_SECRET||'')).toString('base64')
async function mux(path,init={}){
  if(!process.env.MUX_TOKEN_ID||!process.env.MUX_TOKEN_SECRET)throw Error('Mux credentials missing')
  const response=await fetch('https://api.mux.com/video/v1/'+path,{...init,headers:{Authorization:muxAuth(),'Content-Type':'application/json',...(init.headers||{})},signal:AbortSignal.timeout(20000)})
  const data=await response.json().catch(()=>({}))
  if(!response.ok){const error=new Error(data?.error?.messages?.join('; ')||data?.error?.message||'Mux API request failed');error.status=response.status;throw error}
  return data.data
}
function playbackToken(playbackId){
  const keyId=process.env.MUX_SIGNING_KEY_ID
  const privateKey=process.env.MUX_SIGNING_KEY_PRIVATE_KEY
  if(!keyId||!privateKey)throw Error('Mux playback signing key missing')
  const now=Math.floor(Date.now()/1000)
  const header={alg:'RS256',typ:'JWT',kid:keyId}
  const payload={sub:playbackId,aud:'v',exp:now+604800}
  const unsigned=b64url(JSON.stringify(header))+'.'+b64url(JSON.stringify(payload))
  const signer=createSign('RSA-SHA256');signer.update(unsigned);signer.end()
  const pem=Buffer.from(privateKey,'base64').toString('utf8')
  const signature=signer.sign(pem).toString('base64url')
  return unsigned+'.'+signature
}
const currentPosition=(state,now)=>{
  if(state?.status==='playing'&&Number.isSafeInteger(state.anchor_server_ms))
    return Math.max(0,(now-state.anchor_server_ms)/1000)
  return Math.max(0,Number(state?.position_seconds)||0)
}
export default async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store')
  if(req.method!=='POST')return reply(res,405,{error:'روش درخواست پشتیبانی نمی‌شود.'})
  const token=req.headers.authorization||''
  if(!/^Bearer [a-f0-9-]{36}$/.test(token))return reply(res,403,{error:'احراز هویت نامعتبر است.'})
  try{
    const accounts=await get('village-v1.json',{access:'private',useCache:false})
    const world=accounts?await new Response(accounts.stream).json():[]
    const hash=createHash('sha256').update(token).digest('hex')
    const player=world.find(p=>p.hash===hash&&p.personal)
    if(!player)return reply(res,403,{error:'حساب معتبر نیست.'})
    const blocked=playerBlock(player,Date.now())
    if(blocked)return reply(res,403,{error:'دسترسی حساب موقتاً محدود است.',code:blocked.code})
    const action=req.body?.action,mayor=isMayor(player)
    if(action==='state'){
      const includeUrl=req.body?.includeUrl===true
      if(includeUrl){
        const presenceFile=await get('street-presence-v1.json',{access:'private',useCache:false})
        const rows=presenceFile?await new Response(presenceFile.stream).json():[]
        const current=rows.find(p=>p.actor===player.actor&&p.home==null&&Number.isFinite(p.at)&&Date.now()-p.at<10000)
        if(!current||!cinemaWalkable(current.x,current.z))return reply(res,403,{error:'برای دریافت ویدیو باید داخل سالن سینما باشی.'})
      }
      const data=await cinemaStorage('cinema-state-get',{include_url:false})
      if(includeUrl&&data.movie?.object_path?.startsWith('mux-asset:')){
        const assetId=data.movie.object_path.slice('mux-asset:'.length)
        const asset=await mux('assets/'+encodeURIComponent(assetId))
        const playbackId=asset.playback_ids?.find(p=>p.policy==='signed')?.id
        if(!playbackId)return reply(res,503,{error:'نسخهٔ قابل پخش فیلم هنوز آماده نیست.'})
        const jwt=playbackToken(playbackId)
        data.playUrl='https://stream.mux.com/'+encodeURIComponent(playbackId)+'.m3u8?token='+encodeURIComponent(jwt)
      }
      return res.status(200).json({...data,serverTime:Date.now()})
    }
    if(!mayor)return reply(res,403,{error:'فقط شهردار اجازه مدیریت سینما را دارد.'})
    if(action==='list')return res.status(200).json(await cinemaStorage('cinema-list'))
    if(action==='uploadUrl'){
      const {title,mimeType,sizeBytes,durationSeconds}=req.body||{}
      if(typeof title!=='string'||!title.trim()||title.trim().length>120)return reply(res,400,{error:'عنوان فیلم باید بین ۱ تا ۱۲۰ نویسه باشد.'})
      if(!['video/mp4','video/webm'].includes(mimeType))return reply(res,400,{error:'فقط فایل MP4 یا WebM پشتیبانی می‌شود.'})
      if(!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>MAX_BYTES)return reply(res,413,{error:'حجم فایل از سقف ۵ گیگابایت بیشتر است.'})
      if(!Number.isFinite(durationSeconds)||durationSeconds<=0||durationSeconds>86400)return reply(res,400,{error:'مدت‌زمان فایل معتبر نیست.'})
      const id=randomUUID(),origin=req.headers.origin||'https://yaldane.ir'
      if(!['https://yaldane.ir','https://www.yaldane.ir'].includes(origin))return reply(res,403,{error:'مبدأ آپلود مجاز نیست.'})
      const upload=await mux('uploads',{method:'POST',body:JSON.stringify({cors_origin:origin,timeout:86400,new_asset_settings:{playback_policies:['signed'],video_quality:'basic',passthrough:id,meta:{external_id:id}}})})
      try{
        await cinemaStorage('cinema-mux-register',{id,title:title.trim(),mime_type:mimeType,size_bytes:sizeBytes,duration_seconds:durationSeconds,upload_id:upload.id})
      }catch(error){console.error('cinema register failed:',error?.message||'unknown');return reply(res,503,{error:'ثبت اطلاعات آپلود در کتابخانه ناموفق بود.'})}
      return res.status(201).json({id,url:upload.url,uploadId:upload.id})
    }
    if(action==='complete'){
      if(!validId(req.body?.id))return reply(res,400,{error:'شناسه فیلم معتبر نیست.'})
      const pending=await cinemaStorage('cinema-mux-pending',{id:req.body.id})
      if(!pending.movie)return reply(res,404,{error:'آپلود در کتابخانه پیدا نشد.'})
      const uploadId=String(pending.movie.object_path||'').replace(/^mux-upload:/,'')
      if(!uploadId||uploadId===pending.movie.object_path)return reply(res,409,{error:'شناسه آپلود Mux معتبر نیست.'})
      const upload=await mux('uploads/'+encodeURIComponent(uploadId))
      if(upload.status!=='asset_created'||!upload.asset_id)return res.status(202).json({processing:true,status:upload.status})
      const asset=await mux('assets/'+encodeURIComponent(upload.asset_id))
      if(asset.status!=='ready')return res.status(202).json({processing:true,status:asset.status})
      if(!asset.playback_ids?.some(p=>p.policy==='signed'))return reply(res,422,{error:'فیلم فاقد شناسه پخش خصوصی است.'})
      const data=await cinemaStorage('cinema-mux-complete',{id:req.body.id,asset_id:asset.id})
      return res.status(200).json({...data,processing:false})
    }
    if(action==='delete'){
      if(!validId(req.body?.id))return reply(res,400,{error:'شناسه فیلم معتبر نیست.'})
      const pending=await cinemaStorage('cinema-mux-pending',{id:req.body.id})
      const path=pending.movie?.object_path||''
      if(path.startsWith('mux-asset:'))await mux('assets/'+encodeURIComponent(path.slice(10)),{method:'DELETE'})
      return res.status(200).json(await cinemaStorage('cinema-delete',{id:req.body.id}))
    }
    if(action==='control'){
      const now=Date.now(),stateData=await cinemaStorage('cinema-state-get'),old=stateData.state||{}
      const command=req.body?.command
      let movieId=old.movie_id??null,status=old.status||'stopped'
      let position=currentPosition(old,now),anchor=status==='playing'?old.anchor_server_ms:null
      let volume=Number.isInteger(old.volume)?old.volume:70
      if(command==='select'){
        const id=req.body?.movieId
        if(!validId(id))return reply(res,400,{error:'فیلم انتخاب‌شده معتبر نیست.'})
        const list=await cinemaStorage('cinema-list')
        if(!list.movies?.some(m=>m.id===id))return reply(res,404,{error:'فیلم در کتابخانه پیدا نشد.'})
        movieId=id;status='stopped';position=0;anchor=null
      }else if(command==='play'||command==='resume'){
        if(!movieId)return reply(res,409,{error:'ابتدا یک فیلم انتخاب کن.'})
        status='playing';anchor=Math.round(now-position*1000)
      }else if(command==='pause'){status='paused';anchor=null}
      else if(command==='stop'){status='stopped';position=0;anchor=null}
      else if(command==='restart'){if(!movieId)return reply(res,409,{error:'ابتدا یک فیلم انتخاب کن.'});status='playing';position=0;anchor=now}
      else if(command==='seek'){const next=Number(req.body?.positionSeconds);if(!Number.isFinite(next)||next<0||next>86400)return reply(res,400,{error:'زمان انتخاب‌شده معتبر نیست.'});position=next;anchor=status==='playing'?Math.round(now-position*1000):null}
      else if(command==='volume'){const next=req.body?.volume;if(!Number.isInteger(next)||next<0||next>100)return reply(res,400,{error:'بلندی صدای عمومی باید بین صفر تا صد باشد.'});volume=next}
      else if(command==='screenOff'){status='screen_off';anchor=null}
      else if(command==='screenOn'){status=movieId?'paused':'stopped';anchor=null}
      else return reply(res,400,{error:'فرمان سینما شناخته نشد.'})
      const data=await cinemaStorage('cinema-state-set',{movie_id:movieId,status,position_seconds:position,anchor_server_ms:anchor,volume})
      return res.status(200).json({...data,serverTime:now})
    }
    return reply(res,400,{error:'درخواست سینما شناخته نشد.'})
  }catch(error){
    console.error('cinema api:',error?.message||'unknown')
    if(error?.status===413)return reply(res,413,{error:'Mux ظرفیت آپلود این فایل را نمی‌پذیرد.'})
    if(error?.status===409)return reply(res,409,{error:'این فایل قبلاً ثبت شده یا درخواست با وضعیت فعلی تداخل دارد.'})
    return reply(res,503,{error:'ارتباط با سامانه سینما برقرار نشد. کمی بعد دوباره تلاش کن.'})
  }
}
