export const CINEMA_AREA=Object.freeze({id:'cinema',name:'سینما مهتاب',x:-12,z:31,entryX:-12,entryZ:12.24,minX:-24,maxX:0,minZ:12.2,maxZ:50})
// One public recreation complex off the original street. No housing coordinates change.
export const CAMP_AREA=Object.freeze({id:'yalda',name:'کمپ شب‌نشینی',x:-40,z:28,entryX:-40,entryZ:12.24,minX:-54,maxX:-26,minZ:20,maxZ:40})
export function campWalkable(x,z){
  const c=CAMP_AREA
  return Number.isFinite(x)&&Number.isFinite(z)&&(
    Math.abs(x-c.entryX)<=3.4&&z>=11.5&&z<=c.minZ+.5||
    x>=c.minX&&x<=c.maxX&&z>=c.minZ&&z<=c.maxZ)
}
export function cinemaElevation(x,z){
  const c=CINEMA_AREA
  if(!Number.isFinite(x)||!Number.isFinite(z)||z<c.z-11.325||z>c.z+12.175)return 0
  const localX=Math.abs(x-c.x)
  // Keep the centre aisle and outer side lanes at floor level.
  if(localX<1.1||localX>9.25)return 0
  // Ten flat terraces, with a discrete 32 cm rise at each front-facing riser.
  const row=Math.max(0,Math.min(9,Math.floor((c.z+12.175-z)/2.35)))
  return row*.32
}
export function cinemaCanClimb(fromX,fromZ,toX,toZ){
  const c=CINEMA_AREA
  if(![fromX,fromZ,toX,toZ].every(Number.isFinite))return false
  const from=Math.abs(fromX-c.x),to=Math.abs(toX-c.x),dz=fromZ-toZ,dx=Math.abs(toX-fromX)
  // The only ascent is from the screen/front side toward the rear, across a
  // row's front riser. Sideways and rear-to-front entry cannot gain elevation.
  return dz>0&&dx<=dz*.4&&from>=1.1&&from<=9.25&&to>=1.1&&to<=9.25
}
export function cinemaWalkable(x,z){
  const c=CINEMA_AREA
  return Number.isFinite(x)&&Number.isFinite(z)&&(
    x>=c.minX&&x<=c.maxX&&z>=c.minZ&&z<=c.maxZ||
    Math.abs(x-c.entryX)<=3.4&&z>=11.5&&z<c.minZ)
}
export function outdoorWalkable(x,z){
  return Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x)<=1e7&&(
    z>=3.35&&z<=(Math.abs(x-20)<9.36?19.39:12.24)||campWalkable(x,z)||cinemaWalkable(x,z))
}
// Alternate left and right from the first lot, without moving existing homes.
export function lot(index){
  return index===0?0:Math.ceil(index/2)*(index%2?-1:1)
}
export function street(data){
  const homes=new Map(),plates=new Map()
  // Keep the square accessible before the first homes opposite it are built.
  let left=0,right=3
  const home=Number(data.home??data.actor)
  Object.entries(data.homes).forEach(([id,name],index)=>{
    const at=lot(data.live?Number(id)-101:index)
    homes.set(at,{id,name,index:data.live?Number(id)-101:index,theme:data.themes[id]||0,own:Number(id)===data.actor,inside:Number(id)===home,open:!!data.doors?.[id]})
    plates.set(id,at)
    left=Math.min(left,at)
    right=Math.max(right,at)
  })
  return {homes,plates,left,right,origin:plates.get(String(data.actor)),home,homeAt:plates.get(String(home))}
}
// Rebase the active room without changing the player's world position.
export function rebaseX(x,oldOffset,newOffset){return x+oldOffset-newOffset}
export function nearDoor(x,z,offset,lot){return Math.abs(x+offset-lot*10)<.7&&z>=3.3&&z<=4.3}
// Shared, bounded snowball trajectory in world coordinates. The server
// supplies the origin and the eligible outdoor players, never the client.
export function snowballPath(x,z,yaw,pitch,players=[]){
  const angle=Math.max(-.55,Math.min(.65,pitch))
  const vx=-Math.sin(yaw)*10*Math.cos(angle),vz=-Math.cos(yaw)*10*Math.cos(angle)
  const vy=2+10*Math.sin(angle),y=1.35
  let duration=.05,target=null,endX=x,endZ=z,endY=y
  for(let i=1;i<=24;i++){
    const t=i*.05,px=x+vx*t,pz=z+vz*t,py=y+vy*t-7*t*t
    if(!outdoorWalkable(px,pz))break
    duration=t;endX=px;endZ=pz;endY=Math.max(.08,py)
    if(py<=.08)break
    if(t>=.1&&py<1.95){
      const hit=players.find(p=>p.home==null&&Math.hypot(p.x-px,p.z-pz)<.56)
      if(hit){target=hit.actor;break}
    }
  }
  return {x,z,y,vx,vz,vy,duration,endX,endZ,endY,target}
}
export function nearby({left,right},center){
  const slots=[]
  for(let i=Math.max(left,center-8);i<=Math.min(right,center+8);i++)slots.push(i)
  return slots
}

// The same world-space road curve is used in the original village and all new lots.
// Keep the square flat and the existing doorway/world coordinates unchanged.
export function roadCenter(x){
  const blend=Math.max(0,Math.min(1,(Math.abs(x-20)-10)/6))
  return 8+.94*Math.sin(x*.18/.87)*blend
}
export const ROAD_STEP=.625
export function roadSamples(left,right){
  const samples=[]
  for(let n=Math.round(left/ROAD_STEP);n<Math.round(right/ROAD_STEP);n++){
    const x=(n+.5)*ROAD_STEP
    samples.push({x,z:roadCenter(x),n})
  }
  return samples
}
// Distant scenery is independent of the last occupied lot. Stream a bounded
// horizon on both sides, including behind the woodland at the end of the road.
export function scenerySlots(center){
  return Array.from({length:19},(_,i)=>center+i-9).filter(at=>Math.abs(at)>7)
}
