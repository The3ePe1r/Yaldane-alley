// Display-only compatibility helpers for the original hand-held model.
export const canSmoke=actor=>actor===101||actor===111
export const capacity=20, burnTime=120000
export const durations={pack:520,open:480,take:1500,stow:650,lighter:520,light:1900,cancel:550,puff:3050,ash:650,out:900,discard:1100}
export function stage(s,now){
  const age=now-s.at
  const burning=s.lit&&now>=s.lit+burnTime?'finished':'lit'
  switch(s.action){
    case 'pack':return 'pack'
    case 'open':return 'open'
    case 'take':return 'unlit'
    case 'lighter':case 'cancel':return 'lighter'
    case 'light':return age<1150?'lighting':burning
    case 'puff':return burning==='finished'?burning:age<1500?'puffing':age<3050?'exhaling':burning
    case 'ash':return burning
    case 'out':return 'extinguished'
    default:return 'idle'
  }
}
