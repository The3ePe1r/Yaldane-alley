const storageBase='https://wbubycplwlrynveptjwp.storage.supabase.co/storage/v1'
const tusEndpoint=storageBase+'/upload/resumable'
const chunkSize=6*1024*1024
let activeXhr=null,cancelRequested=false
export function cancelCinemaUpload(){cancelRequested=true;activeXhr?.abort()}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function request(method,url,headers,body,onProgress,onXhr){
  return new Promise((resolve,reject)=>{
    if(cancelRequested)return reject(Object.assign(Error('آپلود لغو شد.'),{cancelled:true}))
    const xhr=new XMLHttpRequest();activeXhr=xhr;onXhr?.(xhr);xhr.open(method,url)
    for(const [name,value] of Object.entries(headers||{}))xhr.setRequestHeader(name,value)
    if(onProgress&&xhr.upload)xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded)}
    xhr.onload=()=>{
      if(xhr.status>=200&&xhr.status<300)return resolve(xhr)
      let detail=''
      try{const data=JSON.parse(xhr.responseText||'{}');detail=data.message||data.error||data.msg||''}catch{}
      const message=detail?('Storage '+xhr.status+': '+detail):('Storage request failed ('+xhr.status+').')
      reject(Object.assign(Error(message),{status:xhr.status,responseText:xhr.responseText||''}))
    }
    xhr.onerror=()=>reject(Error('اتصال به Storage قطع شد.'))
    xhr.onabort=()=>reject(Object.assign(Error('آپلود لغو شد.'),{cancelled:true}))
    xhr.send(body??null)
  })
}
const b64=value=>btoa(value)
export async function uploadCinemaFile(file,signed,{onProgress=()=>{},onXhr=()=>{}}={}){
  cancelRequested=false
  const metadata=[
    'bucketName '+b64('cinema-videos'),
    'objectName '+b64(signed.path),
    'contentType '+b64(file.type),
    'cacheControl '+b64('3600')
  ].join(',')
  const created=await request('POST',tusEndpoint,{
    'Tus-Resumable':'1.0.0',
    'Upload-Length':String(file.size),
    'Upload-Metadata':metadata,
    'x-signature':signed.token
  },null,null,onXhr)
  const location=created.getResponseHeader('Location')
  if(!location)throw Error('Storage شناسهٔ آپلود ادامه‌پذیر را برنگرداند.')
  const target=new URL(location,tusEndpoint).href
  let offset=0,retries=0
  while(offset<file.size){
    if(cancelRequested)throw Object.assign(Error('آپلود لغو شد.'),{cancelled:true})
    const end=Math.min(file.size,offset+chunkSize),start=offset
    try{
      const response=await request('PATCH',target,{
        'Tus-Resumable':'1.0.0',
        'Upload-Offset':String(offset),
        'Content-Type':'application/offset+octet-stream'
      },file.slice(start,end),loaded=>onProgress(start+loaded),onXhr)
      const reported=Number(response.getResponseHeader('Upload-Offset'))
      offset=Number.isSafeInteger(reported)&&reported>=end?reported:end
      retries=0;onProgress(offset)
    }catch(error){
      if(error.cancelled)throw error
      if(++retries>4)throw error
      await wait(Math.min(8000,1000*2**(retries-1)))
      const head=await request('HEAD',target,{'Tus-Resumable':'1.0.0'},null,null,onXhr)
      const reported=Number(head.getResponseHeader('Upload-Offset'))
      if(!Number.isSafeInteger(reported)||reported<0||reported>file.size)throw Error('موقعیت ادامهٔ آپلود نامعتبر است.')
      offset=reported;onProgress(offset)
    }
  }
  return {resumable:true}
}
