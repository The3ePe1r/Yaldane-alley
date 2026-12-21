// Canonical CSS reference rectangle. The embedded player's own viewport is
// 640x360; perspective is applied to its outer element, not its controls.
export const PLAYER_WIDTH=640,PLAYER_HEIGHT=360
const cross=(a,b,c)=>(b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x)

// The four corners come from the same camera and mesh bounds as WebGL.
export function screenProjection(points,width,height){
  if(points.length!==4||!width||!height)return null
  if(points.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<6||p.x>width-6||p.y<7||p.y>height-34))return null
  if(points.some((p,i)=>cross(p,points[(i+1)%4],points[(i+2)%4])<240))return null
  const [a,b,c,d]=points
  if(Math.min(Math.hypot(b.x-a.x,b.y-a.y),Math.hypot(c.x-d.x,c.y-d.y))<118||
    Math.min(Math.hypot(d.x-a.x,d.y-a.y),Math.hypot(c.x-b.x,c.y-b.y))<68)return null
  const sx=a.x-b.x+c.x-d.x,sy=a.y-b.y+c.y-d.y
  const dx1=b.x-c.x,dx2=d.x-c.x,dy1=b.y-c.y,dy2=d.y-c.y
  const det=dx1*dy2-dx2*dy1
  if(Math.abs(det)<.01)return null
  const g=(sx*dy2-dx2*sy)/det,h=(dx1*sy-sx*dy1)/det
  if(Math.min(1+g,1+h,1+g+h)<.12)return null
  const u=PLAYER_WIDTH,v=PLAYER_HEIGHT
  return [(b.x-a.x+g*b.x)/u,(b.y-a.y+g*b.y)/u,0,g/u,
    (d.x-a.x+h*d.x)/v,(d.y-a.y+h*d.y)/v,0,h/v,
    0,0,1,0,a.x,a.y,0,1]
}

export function mahtabEmbed(film,now,origin,sound){
  if(typeof film?.id!=='string'||!/^[A-Za-z0-9_-]{11}$/.test(film.id)||!Number.isFinite(film.started))return null
  const query=new URLSearchParams({origin,enablejsapi:'1',playsinline:'1',autoplay:'1',controls:'1',mute:sound?'0':'1',
    start:String(Math.max(0,Math.floor((now-film.started)/1000))),rel:'0'})
  return 'https://www.youtube-nocookie.com/embed/'+film.id+'?'+query
}
