let activeXhr=null,cancelRequested=false
const chunkSize=8*1024*1024
export function cancelCinemaUpload(){cancelRequested=true;activeXhr?.abort()}
function request(url,file,start,end,onProgress,onXhr){
  return new Promise((resolve,reject)=>{
    if(cancelRequested)return reject(Object.assign(Error('آپلود لغو شد.'),{cancelled:true}))
    const xhr=new XMLHttpRequest();activeXhr=xhr;onXhr?.(xhr)
    xhr.open('PUT',url)
    xhr.setRequestHeader('Content-Type',file.type||'application/octet-stream')
    xhr.setRequestHeader('Content-Range','bytes '+start+'-'+(end-1)+'/'+file.size)
    xhr.upload.onprogress=e=>{if(e.lengthComputable)onProgress(start+Math.min(e.loaded,end-start))}
    xhr.onload=()=>{
      if(xhr.status===200||xhr.status===201||xhr.status===204)return resolve({done:true})
      if(xhr.status===308)return resolve({done:false,range:xhr.getResponseHeader('Range')||''})
      let detail='';try{detail=JSON.parse(xhr.responseText||'{}').message||''}catch{}
      reject(Object.assign(Error(detail||'Mux upload failed ('+xhr.status+').'),{status:xhr.status}))
    }
    xhr.onerror=()=>reject(Error('اتصال به Mux قطع شد.'))
    xhr.onabort=()=>reject(Object.assign(Error('آپلود لغو شد.'),{cancelled:true}))
    xhr.send(file.slice(start,end))
  })
}
export async function uploadCinemaFile(file,signed,{onProgress=()=>{},onXhr=()=>{}}={}){
  cancelRequested=false
  let offset=0,retries=0
  while(offset<file.size){
    if(cancelRequested)throw Object.assign(Error('آپلود لغو شد.'),{cancelled:true})
    const end=Math.min(file.size,offset+chunkSize)
    try{
      const result=await request(signed.url,file,offset,end,onProgress,onXhr)
      offset=end;retries=0;onProgress(offset)
      if(result.done&&offset<file.size)throw Error('Mux آپلود را زودتر از اندازهٔ فایل نهایی کرد.')
    }catch(error){
      if(error.cancelled)throw error
      if(++retries>4)throw error
      await new Promise(resolve=>setTimeout(resolve,Math.min(8000,1000*2**(retries-1))))
    }
  }
  return {resumable:true}
}
