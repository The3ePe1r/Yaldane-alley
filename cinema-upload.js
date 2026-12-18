let activeXhr=null,cancelRequested=false
export function cancelCinemaUpload(){cancelRequested=true;activeXhr?.abort()}
export async function uploadCinemaFile(file,signed,{onProgress=()=>{},onXhr=()=>{}}={}){
  cancelRequested=false
  if(!signed?.url||!signed?.headers)throw Error('لینک آپلود R2 معتبر نیست.')
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest();activeXhr=xhr;onXhr(xhr);xhr.open('PUT',signed.url)
    for(const [name,value] of Object.entries(signed.headers))xhr.setRequestHeader(name,value)
    xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(e.loaded)}
    xhr.onload=()=>{
      if(xhr.status>=200&&xhr.status<300){onProgress(file.size);resolve({uploaded:true});return}
      let detail=''
      try{const data=JSON.parse(xhr.responseText||'{}');detail=data.message||data.error||''}catch{}
      reject(Object.assign(Error(detail||('R2 upload failed ('+xhr.status+').')),{status:xhr.status,responseText:xhr.responseText||''}))
    }
    xhr.onerror=()=>reject(Error('اتصال به Cloudflare R2 برقرار نشد.'))
    xhr.onabort=()=>reject(Object.assign(Error('آپلود لغو شد.'),{cancelled:true}))
    if(cancelRequested)return xhr.abort()
    xhr.send(file)
  })
}