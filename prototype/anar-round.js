import {arenaWalkable} from './street.js'
import {nearAnarSign,ANAR_CENTER,ANAR_BASKETS,ANAR_SPOTS,anarDistance} from './city.js'

// Stored once with the temporary presence array. The existing conditional write
// commits movement and fruit ownership together, including on conflict retries.
const replace=(game,index,now,delay)=>{
  const id=++game.serial
  game.fruit[index]={id,value:id%5===0?3:1,ready:now+delay}
}
function start(now){
  const game={id:now,start:now+12000,end:now+102000,players:[],fruit:[],serial:0}
  ANAR_SPOTS.forEach((_,i)=>replace(game,i,game.start,0))
  return game
}
const eligible=p=>p&&p.home==null&&!p.seated&&!p.taxi&&!p.invisible&&arenaWalkable(p.x,p.z)
export function updateRound(previous,result,actor,command,now,connected){
  const {rows}=result
  const self=rows.find(p=>p.actor===actor)
  let game=previous,changed=false
  if(game&&now>=game.end+10000){game=null;changed=true}
  const join=command?.type==='join'&&eligible(self)&&nearAnarSign(self)
  if(!game&&join)game=start(now)
  if(!game){
    if(changed)result.save=true
    return
  }
  const running=now>=game.start&&now<game.end
  const me=game.players.find(p=>p.actor===actor)
  if(join&&now<game.start&&!me&&game.players.length<ANAR_BASKETS.length){
    game.players.push({actor,name:self.name,seat:game.players.length,score:0})
    changed=true
  }
  for(const p of game.players){
    const row=rows.find(r=>r.actor===p.actor)
    if(!eligible(row)||!running||p.actor===actor&&!connected&&p.held){
      if(p.held){
        const index=game.fruit.findIndex(f=>f.id===p.held.id)
        if(index!==-1)game.fruit[index]={...p.held,id:++game.serial,ready:now}
        delete p.held;changed=true
      }
      continue
    }
    if(row.actor===actor&&row.elevation!=null){delete row.elevation;changed=true}
  }
  if(me&&running&&eligible(self)&&command?.round===game.id){
    if(command.type==='pick'&&!me.held){
      const index=game.fruit.findIndex(f=>f.id===command.id&&!f.owner&&now>=f.ready)
      if(index!==-1&&anarDistance(self,ANAR_SPOTS[index])<=.72){
        const fruit=game.fruit[index]
        me.held={id:fruit.id,value:fruit.value}
        fruit.owner=actor
        changed=true
      }
    }else if(command.type==='deliver'&&me.held&&command.id===me.held.id&&command.seat===me.seat&&anarDistance(self,ANAR_BASKETS[me.seat])<=.72){
      const index=game.fruit.findIndex(f=>f.id===command.id&&f.owner===actor)
      if(index!==-1){
        me.score+=me.held.value
        me.drop={...me.held,at:now}
        delete me.held
        replace(game,index,now,850)
        changed=true
      }
    }
  }
  if(changed)result.save=true
  if(rows.length)rows[0].anarRound=game
  if(self&&self.home==null&&anarDistance(self,ANAR_CENTER)<27)result.anar=game
}
