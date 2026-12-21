import {communityArea,communityInterior,communityPlot,COMMUNITY} from './community.js'
// One public recreation complex off the original street. No housing coordinates change.
export const CAMP_AREA=Object.freeze({id:'yalda',name:'کمپ شب‌نشینی',x:-40,z:28,entryX:-40,entryZ:12.24,minX:-54,maxX:-26,minZ:20,maxZ:40})
export function campWalkable(x,z){
  const c=CAMP_AREA
  return Number.isFinite(x)&&Number.isFinite(z)&&(
    Math.abs(x-c.entryX)<=3.4&&z>=11.5&&z<=c.minZ+.5||
    x>=c.minX&&x<=c.maxX&&z>=c.minZ&&z<=c.maxZ)
}
// Keep the original reserved opening at -70 forever. Moving the reservation
// would renumber all later south-side homes. The venues sit behind the yards.
export const CINEMA_GATE=-70,CINEMA_X=-110,CINEMA_Z=50
// Renderer and DOM projection use the same physical face and dimensions.
export const CINEMA_SCREEN=Object.freeze({width:7.36,height:4.14,y:2.88,z:CINEMA_Z+5.604})
export const cinemaAuditorium=(x,z)=>Math.abs(x-CINEMA_X)<4.30&&z>=CINEMA_Z-5.8&&z<CINEMA_Z+5.59
export const ARENA_GATE=73.4,ARENA_RADIUS=16
export const ANAR_CENTER=Object.freeze({x:140,z:55})
export function cinemaWalkable(x,z){
  const local=z-CINEMA_Z+19
  return Number.isFinite(x)&&Number.isFinite(z)&&local>=12&&local<=24.28&&Math.abs(x-CINEMA_X)<=(local<14?1.64:4.29)
}
export function arenaWalkable(x,z){
  return Math.abs(x-ANAR_CENTER.x)<=ARENA_RADIUS&&Math.abs(z-ANAR_CENTER.z)<=ARENA_RADIUS||
    Math.abs(x-ANAR_CENTER.x)<=3&&z>=37&&z<39
}
// These rectangles are shared by rendering, movement and scenery clearance.
export const FESTIVAL_ROADS=Object.freeze([
  {gate:CINEMA_GATE,to:CINEMA_X,half:2.08,name:'سینما مهتاب'},
  {gate:ARENA_GATE,to:ANAR_CENTER.x,half:1.10,name:'انارقاپی'}
].map(Object.freeze))
export const FESTIVAL_TURN_Z=37,FESTIVAL_LANE_HALF=2.2
export const FESTIVAL_LANES=Object.freeze(FESTIVAL_ROADS.flatMap(({gate,to,half})=>[
  {left:gate-half,right:gate+half,front:11.5,back:FESTIVAL_TURN_Z+FESTIVAL_LANE_HALF},
  {left:Math.min(gate,to)-half,right:Math.max(gate,to)+half,front:FESTIVAL_TURN_Z-FESTIVAL_LANE_HALF,back:FESTIVAL_TURN_Z+FESTIVAL_LANE_HALF}
]).concat([
  {left:CINEMA_X-14.2,right:CINEMA_X+14.2,front:35,back:43.1},
  {left:ANAR_CENTER.x-2.85,right:ANAR_CENTER.x+2.85,front:37,back:ANAR_CENTER.z-ARENA_RADIUS+.25}
]).map(Object.freeze))
const intersectsLane=(x,z,rx,rz,r)=>x+rx>=r.left&&x-rx<=r.right&&z+rz>=r.front&&z-rz<=r.back
export function festivalPath(x,z){
  return FESTIVAL_LANES.some(r=>intersectsLane(x,z,0,0,r))
}
export function festivalClear(x,z,rx,rz){
  return !FESTIVAL_LANES.some(r=>intersectsLane(x,z,rx,rz,r))
}
export const arenaGatePath=(x,z)=>Math.abs(x-ARENA_GATE)<=FESTIVAL_ROADS[1].half&&z>=11.5&&z<=FESTIVAL_TURN_Z
export const CINEMA_COUNTERS=Object.freeze({
  cinemaSnacks:Object.freeze({x:CINEMA_X-9.7,z:CINEMA_Z-6.55}),
  cinemaTickets:Object.freeze({x:CINEMA_X+9.7,z:CINEMA_Z-6.55})
})
export function cinemaCounterNear(x,z){
  return Object.keys(CINEMA_COUNTERS).find(id=>{
    const p=CINEMA_COUNTERS[id]
    return z<p.z+.12&&Math.abs(z-p.z)<2.9&&Math.abs(x-p.x)<2.45
  })??null
}
export function outdoorWalkable(x,z){
  return Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x)<=1e7&&(
    z>=3.35&&z<=(Math.abs(x-20)<9.36?19.39:12.24)||festivalPath(x,z)||arenaWalkable(x,z)||cinemaWalkable(x,z)||campWalkable(x,z)||communityArea(x,z)||southHouseApron(x,z))
}
// Alternate left and right from the first lot, without moving existing homes.
export function lot(index){
  return index===0?0:Math.ceil(index/2)*(index%2?-1:1)
}
// A home address is derived from its plate. Never key saved content by position.
export const SOUTH_DOOR_Z=13
const southReserved=new Set([CINEMA_GATE/10,CAMP_AREA.entryX/10,1,2,3])
for(let at=COMMUNITY.firstLot;at<=COMMUNITY.lastLot;at++)if(communityPlot(at))southReserved.add(at)
const lotRank=at=>at===0?0:Math.abs(at)*2-(at<0?1:0)
const reservedRanks=[...southReserved].map(lotRank).sort((a,b)=>a-b)
export function housePlacement(index,twoSided=true){
  if(!twoSided)return {at:lot(index),side:'north',doorZ:3,yaw:0}
  const south=index%2===1
  let rank=Math.floor(index/2)
  if(south)for(const skip of reservedRanks)if(rank>=skip)rank++
  return {at:lot(rank),side:south?'south':'north',doorZ:south?SOUTH_DOOR_Z:3,yaw:south?Math.PI:0}
}
export function southHouseApron(x,z){
  const at=Math.round(x/10)
  return z>=12.2&&z<=12.86&&!southReserved.has(at)&&Math.abs(x-at*10)<=1.32
}
// Rotating 180° around the street centre maps the relocated room to its
// canonical coordinates. The same transform is its own inverse.
export function southRoomPose(x,z,yaw){return {x:-x,z:16-z,yaw:yaw+Math.PI}}
export function street(data){
  const homes=new Map(),plates=new Map(),addresses=new Map(),south=new Map()
  // Keep the square accessible before the first homes opposite it are built.
  let left=0,right=3
  const actor=Number(data.actor),home=Number(data.home??actor)
  Object.entries(data.homes).forEach(([id,name],i)=>{
    const index=data.live?Number(id)-101:i
    const placement=housePlacement(index,data.twoSided===true)
    const {at,side}=placement,key=side==='south'?'s:'+at:at
    const entry={...placement,key,id,name,index,theme:data.themes[id]||0,own:Number(id)===actor,inside:Number(id)===home,open:!!data.doors?.[id]}
    homes.set(key,entry)
    if(side==='south')south.set(at,entry)
    addresses.set(String(id),entry)
    plates.set(id,at)
    left=Math.min(left,at)
    right=Math.max(right,at)
  })
  return {homes,plates,addresses,south,left,right,actor,origin:plates.get(String(actor)),home,homeAt:plates.get(String(home))}
}
export function houseDoorNearby(layout,id,x,z,offset){
  const addr=layout?.addresses.get(String(id))
  if(!addr)return false
  return addr.side==='south'
    ? Math.abs(x+offset-addr.at*10)<.7&&z>=12.08&&z<=12.9
    : nearDoor(x,z,offset,addr.at)
}
// Rebase the active room without changing the player's world position.
export function rebaseX(x,oldOffset,newOffset){return x+oldOffset-newOffset}
export function nearDoor(x,z,offset,lot){return Math.abs(x+offset-lot*10)<.7&&z>=3.3&&z<=4.3}
// Ownership is based on the active room and plate, not facade variant or raycast.
export function ownDoorNearby(layout,x,z,offset){
  return !!layout&&(layout.actor==null?layout.homeAt===layout.origin:layout.home===layout.actor)&&Number.isFinite(layout.origin)&&Number.isFinite(x)&&Number.isFinite(z)&&Math.abs(x+offset-layout.origin*10)<=1.25&&z>=1.8&&z<=4.8
}
export function doorwayPassage(x,z,open){return Math.abs(x)<=.68&&Math.abs(z-3)<=.35&&open===true}
// The entry aisle is clear of the korsi and all other indoor furniture.
export function ownInteriorSpawn(layout,offset){
  if(!layout||(layout.actor==null?layout.homeAt!==layout.origin:layout.home!==layout.actor)||!Number.isFinite(layout.origin)||!Number.isFinite(offset))return null
  return {x:layout.origin*10-offset,y:1.59,z:2.1}
}
// A door may close on a player during a server update (lease expiry).
export function retreatFromClosedDoor(x,z){
  if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>1.05||z<2.66||z>3.34)return null
  return {x:0,z:z<3?2.48:3.72}
}
// Shared, bounded snowball trajectory in world coordinates. The server
// supplies the origin and the eligible outdoor players, never the client.
export function snowballPath(x,z,yaw,pitch,players=[]){
  const angle=Math.max(-.55,Math.min(.65,pitch))
  const vx=-Math.sin(yaw)*10*Math.cos(angle),vz=-Math.cos(yaw)*10*Math.cos(angle)
  const vy=2+10*Math.sin(angle),y=1.35
  const landing=(vy+Math.sqrt(vy*vy+28*(y-.08)))/14
  let duration=.05,target=null,endX=x,endZ=z,endY=y
  for(let i=1;i<=60;i++){
    const t=Math.min(i*.02,landing),px=x+vx*t,pz=z+vz*t,py=y+vy*t-7*t*t
    if(!outdoorWalkable(px,pz)||communityInterior(px,pz))break
    duration=t;endX=px;endZ=pz;endY=Math.max(.08,py)
    if(t>=landing)break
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
  return Array.from({length:19},(_,i)=>center+i-9)
}


// Shared catalog: UI, presence validation and avatar animation agree on IDs.
export const EMOTES=Object.freeze({
  wave:'دست تکون دادن',dance:'رقصیدن',laugh:'خندیدن',bow:'سلام کردن',sit:'نشستن',
  clap:'دست زدن',cheer:'تشویق',heart:'قلب ساختن',salute:'احترام نظامی',
  shrug:'نمی‌دونم',facepalm:'ای بابا!',cry:'گریه',angry:'عصبانیت',
  shiver:'لرزیدن',think:'فکر کردن',dab:'دَب',party:'شادی و جشن'
})
export function extraEmotePose(kind,t,sit=false){
  const sin=Math.sin
  const arm=(x=0,z=0,y=0)=>({x,z,y})
  const pose=(left,right,bodyX=0,bodyZ=0,lift=0,headX=0,headZ=0,leg=0)=>({left,right,bodyX,bodyZ,lift:sit?0:lift,headX,headZ,leg:sit?0:leg})
  switch(kind){
    case 'clap': {const a=.48+.39*sin(t*11);return pose(arm(-1.45,a,-.46),arm(-1.45,-a,.46))}
    case 'cheer':return pose(arm(-.4,-2.65),arm(-.4,2.65),-.08,0,.13*Math.abs(sin(t*6)))
    case 'heart':return pose(arm(-2.35,.52,-.55),arm(-2.35,-.52,.55),0,.06*sin(t*3),0,-.08)
    case 'salute':return pose(arm(),arm(-2.48,1.08,.65),-.05,0,0,-.06)
    case 'shrug':return pose(arm(-.85,-1.22-.15*sin(t*4)),arm(-.85,1.22+.15*sin(t*4)),0,.07*sin(t*3),0,0,.12)
    case 'facepalm':return pose(arm(),arm(-2.18,.34,.45),.16,0,0,.28)
    case 'cry':return pose(arm(-1.95,.28,-.24),arm(-1.95,-.28,.24),.24+.06*sin(t*12),.04*sin(t*10),0,.21)
    case 'angry':return pose(arm(-.8-.4*sin(t*8),-.48),arm(-.8+.4*sin(t*8),.48),.2,0,0,-.15,0,.3*Math.abs(sin(t*8)))
    case 'shiver':return pose(arm(-1.2,.3,-.45),arm(-1.2,-.3,.45),.12,.06*sin(t*22),.018*Math.abs(sin(t*22)),0,.035*sin(t*22))
    case 'think':return pose(arm(-.65,.25),arm(-1.9,.12,.35),0,0,0,.12,-.19)
    case 'dab':return pose(arm(-.25,-2.1),arm(-1.8,1.3,.7),.17,-.22,0,.15,-.23)
    case 'party':return pose(arm(-.65+.7*sin(t*7),-1.8-.65*sin(t*7)),arm(-.65-.7*sin(t*7),1.8-.65*sin(t*7)),0,.2*sin(t*5),.22*Math.abs(sin(t*7)),0,.12*sin(t*5),.45*sin(t*7))
    default:return null
  }
}
