import {createHash,randomUUID} from 'node:crypto'
import {S3Client,PutObjectCommand,GetObjectCommand,HeadObjectCommand,DeleteObjectCommand} from '@aws-sdk/client-s3'
import {getSignedUrl} from '@aws-sdk/s3-request-presigner'
import {get,cinemaStorage} from '../supabase-storage.js'
import {isMayor,playerBlock} from '../mayor.js'
import {cinemaWalkable} from '../street.js'

const MAX_BYTES=50*1024*1024
const r2=()=>{
  const {R2_ACCOUNT_ID,R2_ACCESS_KEY_ID,R2_SECRET_ACCESS_KEY,R2_BUCKET_NAME}=process.env
  if(!R2_ACCOUNT_ID||!R2_ACCESS_KEY_ID||!R2_SECRET_ACCESS_KEY||!R2_BUCKET_NAME)throw Error('Cloudflare R2 is not configured')
  return {client:new S3Client({region:'auto',endpoint:'https://'+R2_ACCOUNT_ID+'.r2.cloudflarestorage.com',credentials:{accessKeyId:R2_ACCESS_KEY_ID,secretAccessKey:R2_SECRET_ACCESS_KEY}}),bucket:R2_BUCKET_NAME}
}
const reply=(res,status,body)=>res.status(status).json(body)
const validId=value=>typeof value==='string'&&/^[0-9a-f-]{36}$/i.test(value)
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
    const action=req.body?.action
    const mayor=isMayor(player)
    if(action==='state'){
      const includeUrl=req.body?.includeUrl===true
      if(includeUrl){
        const presenceFile=await get('street-presence-v1.json',{access:'private',useCache:false})
        const rows=presenceFile?await new Response(presenceFile.stream).json():[]
        const current=rows.find(p=>p.actor===player.actor&&p.home==null&&Number.isFinite(p.at)&&Date.now()-p.at<10000)
        if(!current||!cinemaWalkable(current.x,current.z))return reply(res,403,{error:'برای دریافت ویدیو باید داخل سالن سینما باشی.'})
      }
      const data=await cinemaStorage('cinema-state-get',{include_url:false})
      if(includeUrl&&data.movie?.object_path){const {client,bucket}=r2();data.playUrl=await getSignedUrl(client,new GetObjectCommand({Bucket:bucket,Key:data.movie.object_path}),{expiresIn:900})}
      return res.status(200).json({...data,serverTime:Date.now()})
    }
    if(!mayor)return reply(res,403,{error:'فقط شهردار اجازه مدیریت سینما را دارد.'})
    if(action==='list'){
      const data=await cinemaStorage('cinema-list')
      return res.status(200).json(data)
    }
    if(action==='uploadUrl'){
      const {title,mimeType,sizeBytes,durationSeconds}=req.body||{}
      if(typeof title!=='string'||!title.trim()||title.trim().length>120)
        return reply(res,400,{error:'عنوان فیلم باید بین ۱ تا ۱۲۰ نویسه باشد.'})
      if(!['video/mp4','video/webm'].includes(mimeType))
        return reply(res,400,{error:'فقط فایل MP4 یا WebM پشتیبانی می‌شود.'})
      if(!Number.isSafeInteger(sizeBytes)||sizeBytes<1||sizeBytes>MAX_BYTES)
        return reply(res,413,{error:'حجم فایل باید حداکثر ۵۰ مگابایت باشد؛ این سقف پلن فعلی Storage است.'})
      if(!Number.isFinite(durationSeconds)||durationSeconds<=0||durationSeconds>86400)
        return reply(res,400,{error:'مدت‌زمان فایل معتبر نیست.'})
      const id=randomUUID(),ext=mimeType==='video/mp4'?'mp4':'webm'
      const data=await cinemaStorage('cinema-upload-url',{id,path:id+'.'+ext,title:title.trim(),mime_type:mimeType,size_bytes:sizeBytes,duration_seconds:durationSeconds})
      const {client,bucket}=r2()
      const command=new PutObjectCommand({Bucket:bucket,Key:data.path,ContentType:mimeType})
      const url=await getSignedUrl(client,command,{expiresIn:900})
      return res.status(200).json({id:data.id,path:data.path,url,headers:{'Content-Type':mimeType},expiresIn:900})
    }
    if(action==='complete'){
      if(!validId(req.body?.id))return reply(res,400,{error:'شناسه فیلم معتبر نیست.'})
      const pending=await cinemaStorage('cinema-list')
      const movie=pending.movies?.find(m=>m.id===req.body.id)
      if(!movie)return reply(res,404,{error:'رکورد فیلم پیدا نشد.'})
      const {client,bucket}=r2()
      const head=await client.send(new HeadObjectCommand({Bucket:bucket,Key:movie.object_path}))
      if(Number(head.ContentLength)!==Number(movie.size_bytes)||(head.ContentType||'').split(';')[0].toLowerCase()!==movie.mime_type)
        return reply(res,422,{error:'فایل آپلودشده با مشخصات ثبت‌شده مطابقت ندارد.'})
      const data=await cinemaStorage('cinema-complete',{id:req.body.id})
      return res.status(200).json(data)
    }
    if(action==='delete'){
      if(!validId(req.body?.id))return reply(res,400,{error:'شناسه فیلم معتبر نیست.'})
      const pending=await cinemaStorage('cinema-list')
      const movie=pending.movies?.find(m=>m.id===req.body.id)
      if(!movie)return reply(res,404,{error:'فیلم پیدا نشد.'})
      const {client,bucket}=r2()
      await client.send(new DeleteObjectCommand({Bucket:bucket,Key:movie.object_path}))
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
      }else if(command==='pause'){
        status='paused';anchor=null
      }else if(command==='stop'){
        status='stopped';position=0;anchor=null
      }else if(command==='restart'){
        if(!movieId)return reply(res,409,{error:'ابتدا یک فیلم انتخاب کن.'})
        status='playing';position=0;anchor=now
      }else if(command==='seek'){
        const next=Number(req.body?.positionSeconds)
        if(!Number.isFinite(next)||next<0||next>86400)return reply(res,400,{error:'زمان انتخاب‌شده معتبر نیست.'})
        position=next;anchor=status==='playing'?Math.round(now-position*1000):null
      }else if(command==='volume'){
        const next=req.body?.volume
        if(!Number.isInteger(next)||next<0||next>100)return reply(res,400,{error:'بلندی صدای عمومی باید بین صفر تا صد باشد.'})
        volume=next
      }else if(command==='screenOff'){
        status='screen_off';anchor=null
      }else if(command==='screenOn'){
        status=movieId?'paused':'stopped';anchor=null
      }else return reply(res,400,{error:'فرمان سینما شناخته نشد.'})
      const data=await cinemaStorage('cinema-state-set',{movie_id:movieId,status,position_seconds:position,anchor_server_ms:anchor,volume})
      return res.status(200).json({...data,serverTime:now})
    }
    return reply(res,400,{error:'درخواست سینما شناخته نشد.'})
  }catch(error){
    console.error('cinema api:',error?.message||'unknown')
    if(error?.status===413)return reply(res,413,{error:'فضای ذخیره‌سازی پلن فعلی پر شده یا ظرفیت کافی برای این فایل ندارد.'})
    if(error?.status===409)return reply(res,409,{error:'این فایل قبلاً ثبت شده یا درخواست با وضعیت فعلی تداخل دارد.'})
    return reply(res,503,{error:'ارتباط با سامانه سینما برقرار نشد. کمی بعد دوباره تلاش کن.'})
  }
}
