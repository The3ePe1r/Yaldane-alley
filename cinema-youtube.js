let frame=null,frameId=null,lastRevision=null,inside=false,lastState=null;
const origin='https://www.youtube.com';
function send(func,args=[]){if(frame?.contentWindow)frame.contentWindow.postMessage(JSON.stringify({event:'command',func,args}),origin)}
function ensure(id){
 if(frame&&frameId===id)return;
 remove();
 const wrap=document.createElement('div');wrap.id='cinema-youtube-screen';
 Object.assign(wrap.style,{position:'fixed',left:'50%',top:'50%',transform:'translate(-50%,-50%)',width:'min(76vw,960px)',aspectRatio:'16 / 9',zIndex:'8',background:'#050408',boxShadow:'0 12px 50px #000b',border:'2px solid #6d3b45',borderRadius:'4px',overflow:'hidden'});
 const iframe=document.createElement('iframe');iframe.title='پخش فیلم سینما';iframe.allow='autoplay; encrypted-media; picture-in-picture';iframe.referrerPolicy='strict-origin-when-cross-origin';iframe.allowFullscreen=true;
 iframe.src=origin+'/embed/'+encodeURIComponent(id)+'?enablejsapi=1&origin='+encodeURIComponent(location.origin)+'&playsinline=1&rel=0&controls=0&disablekb=1';
 Object.assign(iframe.style,{width:'100%',height:'100%',border:'0'});
 wrap.append(iframe);document.body.append(wrap);frame=iframe;frameId=id;lastRevision=null;
}
function remove(){document.querySelector('#cinema-youtube-screen')?.remove();frame=null;frameId=null;lastRevision=null}
export function updateYoutubeCinema(payload,{inCinema=false,sound=true,muted=false}={}){
 const state=payload?.state,id=state?.youtube_video_id;
 inside=!!inCinema;
 if(!inside||!id||!state||state.status==='stopped'){remove();return !!id}
 ensure(id);lastState=state;
 const rev=state.revision??[state.status,state.position_seconds,state.anchor_server_ms].join(':');
 if(lastRevision!==rev){
  if(state.status==='playing'){
   const now=Number(payload.serverTime)||Date.now();
   const target=Number.isFinite(Number(state.anchor_server_ms))?Math.max(0,(now-Number(state.anchor_server_ms))/1000):Number(state.position_seconds)||0;
   send('seekTo',[target,true]);send('playVideo');
  }else if(state.status==='paused'||state.status==='screen_off'){send('pauseVideo');if(state.status==='paused')send('seekTo',[Number(state.position_seconds)||0,true])}
  lastRevision=rev;
 }
 send('setVolume',[Math.max(0,Math.min(100,Number(state.volume)||0))]);
 if(!sound||muted)send('mute');else send('unMute');
 const wrap=document.querySelector('#cinema-youtube-screen');if(wrap)wrap.style.display=state.status==='screen_off'?'none':'block';
 return true;
}
export function hideYoutubeCinema(){inside=false;remove()}
