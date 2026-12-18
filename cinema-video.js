import * as T from './three.module.js'

let video=null,texture=null,hls=null
const screens=new Set()
let inside=false,activeState=null,lastUrl='',localMuted=false,soundEnabled=true,globalVolume=70
function clearStream(){
  if(hls){hls.destroy();hls=null}
  if(video){video.pause();video.removeAttribute('src');video.load()}
  lastUrl=''
}
function attachStream(url){
  const v=element()
  if(v.canPlayType('application/vnd.apple.mpegurl')){v.src=url;v.load();return}
  const H=window.Hls
  if(H&&H.isSupported()){
    hls=new H({enableWorker:true,lowLatencyMode:false,maxBufferLength:30})
    hls.loadSource(url);hls.attachMedia(v)
    hls.on(H.Events.MANIFEST_PARSED,attemptPlay)
    hls.on(H.Events.ERROR,(_,data)=>{if(data?.fatal)document.dispatchEvent(new CustomEvent('cinemaPlaybackError',{detail:'پخش زندهٔ فیلم با خطا روبه‌رو شد.'}))})
    return
  }
  document.dispatchEvent(new CustomEvent('cinemaPlaybackError',{detail:'این مرورگر از پخش HLS پشتیبانی نمی‌کند.'}))
}
function element(){
  if(video)return video
  video=document.createElement('video');video.preload='none';video.playsInline=true;video.crossOrigin='anonymous'
  video.setAttribute('webkit-playsinline','');video.disablePictureInPicture=true;video.controls=false
  video.addEventListener('loadedmetadata',fitScreens)
  video.addEventListener('error',()=>document.dispatchEvent(new CustomEvent('cinemaPlaybackError',{detail:'فایل ویدیو قابل پخش نیست.'})))
  return video
}
function fitScreens(){
  const v=element(),ratio=v.videoWidth>0&&v.videoHeight>0?v.videoWidth/v.videoHeight:16/9
  const maxW=14.5,maxH=6.45,screenRatio=maxW/maxH,w=ratio>screenRatio?maxW:maxH*ratio,h=ratio>screenRatio?maxW/ratio:maxH
  for(const s of screens)s.scale.set(w,h,1)
}
export function cinemaScreen(root){
  const v=element()
  if(!texture){texture=new T.VideoTexture(v);texture.colorSpace=T.SRGBColorSpace;texture.minFilter=T.LinearFilter;texture.magFilter=T.LinearFilter;texture.generateMipmaps=false}
  const backing=new T.Mesh(new T.PlaneGeometry(14.7,6.55),new T.MeshBasicMaterial({color:0x050408,side:T.DoubleSide,toneMapped:false}))
  backing.position.set(0,4.12,17.955);backing.rotation.y=Math.PI;backing.visible=false
  const screen=new T.Mesh(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({map:texture,color:0xffffff,side:T.DoubleSide,toneMapped:false}))
  screen.position.set(0,4.12,17.94);screen.rotation.y=Math.PI;screen.visible=false;screen.userData.cinemaVideoScreen=true;backing.userData.cinemaVideoScreen=true
  root.add(backing,screen);screens.add(screen);fitScreens();return {screen,backing}
}
export function cinemaPlaybackError(){return !video||video.error?video?.error?.message||'پخش ویدیو در این مرورگر ممکن نیست.':null}
export function setCinemaInside(value){
  inside=!!value
  if(!inside){activeState=null;clearStream();if(video){video.muted=true;video.playbackRate=1}
    for(const s of [...screens]){s.visible=false;const backing=s.parent?.children?.find(x=>x.userData?.cinemaVideoScreen&&x!==s);if(backing)backing.visible=false;if(!s.parent)screens.delete(s)}return}
  if(activeState?.status==='playing')attemptPlay()
}
function attemptPlay(){if(!inside||!video||activeState?.status!=='playing'||!video.src&&!hls)return;video.play().catch(()=>{})}
for(const event of ['pointerdown','touchend','keydown'])document.addEventListener(event,attemptPlay,{passive:true})
export function updateCinemaPlayback(payload,{inCinema=false,sound=true,muted=false}={}){
  setCinemaInside(inCinema);if(!inCinema||!payload?.state)return
  const state=payload.state,movie=payload.movie;activeState=state;soundEnabled=!!sound;localMuted=!!muted
  globalVolume=Math.max(0,Math.min(100,Number(state.volume)||0));const v=element();v.volume=globalVolume/100;v.muted=!soundEnabled||localMuted
  const showBacking=!!movie&&state.status!=='stopped',showVideo=showBacking&&state.status!=='screen_off'
  for(const s of screens){s.visible=showVideo;const backing=s.parent?.children?.find(x=>x.userData?.cinemaVideoScreen&&x!==s);if(backing)backing.visible=showBacking}
  if(!movie||state.status==='stopped'){clearStream();delete v.dataset.movieId;return}
  if(state.status==='screen_off'){v.pause();return}
  const nextUrl=payload.playUrl
  if(nextUrl&&(!v.dataset.movieId||movie.id!==v.dataset.movieId)){
    clearStream();v.dataset.movieId=movie.id;lastUrl=nextUrl;attachStream(nextUrl)
  }else if(nextUrl&&lastUrl!==nextUrl&&movie.id===v.dataset.movieId){
    const resumeAt=v.currentTime,wasPlaying=state.status==='playing';clearStream();lastUrl=nextUrl;attachStream(nextUrl)
    v.addEventListener('loadedmetadata',()=>{try{v.currentTime=resumeAt}catch{}if(wasPlaying)attemptPlay()},{once:true})
  }
  const now=Number(payload.serverTime)||Date.now(),target=state.status==='playing'&&Number.isFinite(Number(state.anchor_server_ms))?Math.max(0,(now-Number(state.anchor_server_ms))/1000):Math.max(0,Number(state.position_seconds)||0)
  if(Number.isFinite(v.duration)&&v.duration>0&&target>v.duration-.15){v.pause();return}
  if(Math.abs(v.currentTime-target)>1.25){try{v.currentTime=target}catch{}}
  if(state.status==='playing'){const drift=target-v.currentTime;v.playbackRate=Math.abs(drift)>.35?Math.max(.95,Math.min(1.05,1+drift*.025)):1;attemptPlay()}
  else{v.pause();v.playbackRate=1;if(Math.abs(v.currentTime-target)>.12)try{v.currentTime=target}catch{}}
}
export function cinemaLocalMute(value){localMuted=!!value;if(video)video.muted=localMuted||!soundEnabled}
