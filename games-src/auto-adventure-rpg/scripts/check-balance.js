import { begin, selectAbility, selectEncounter, selectPath, step } from '../src/combat.js';
import { balance, weapons } from '../src/content.js';
import { choosePet, equip, identifyItem, newProfile, stats, workshop } from '../src/profile.js';

const builds=[
  {kind:'bow',tactic:'균형형',focus:['fire','multi','power','burn','rapid']},
  {kind:'blade',tactic:'생존형',focus:['leech','guard','whirl','power','barrier']},
  {kind:'wand',tactic:'균형형',focus:['meteor','explosion','lightning','power','rapid']},
  {kind:'revolver',tactic:'저격형',focus:['crit','rapid','power','lightning','pierce']},
];
const seeds=process.argv.slice(2).map(Number);
if(!seeds.length)seeds.push(117,341);
if(seeds.some(seed=>!Number.isInteger(seed)||seed<=0||seed>0xffffffff))throw new Error('Use positive 32-bit integer seeds.');
const secondsLimit=720;

function fight(profile,build,stage,mode,seed){
  if(!begin(profile,stage,mode,seed))throw new Error('Cannot start '+mode+' '+stage);
  const preferred=[...build.focus,'leech','guard','revive','vital','barrier','turret','regen','fleet','remedy'];
  let noAction=0;
  for(let tick=0;tick<secondsLimit/balance.step&&profile.active;tick++){
    const run=profile.active;
    if(run.phase==='ability')selectAbility(profile,preferred.find(key=>run.choices.includes(key))??run.choices[0]);
    if(run.phase==='path'){
      const hp=stats(profile,run.growth).hp;
      selectPath(profile,run.p.hp<hp*.72||run.potions===0?'회복의 샘':run.choices[2]??'보물 창고');
    }
    if(run.phase==='event')selectEncounter(profile,'accept')||selectEncounter(profile,'leave');
    const previous=run.log.damage;
    step(profile);
    if(!run.enemies.length||run.log.damage>previous)noAction=0;
    else noAction++;
    if(noAction>45/balance.step)return {room:run.room,t:run.t,stuck:run.p.action,log:run.log};
    if(mode==='endless'&&run.room>=12)return {room:run.room,t:run.t,checkpoint:true,log:run.log};
  }
  if(profile.active)return {room:profile.active.room,t:profile.active.t,timeout:true,log:profile.active.log};
  return profile.result;
}

function upgradeBuild(profile,kind){
  const candidates=profile.loot.filter(item=>item.slot==='weapon'&&item.kind===kind).sort((a,b)=>b.power+b.tier*2-a.power-a.tier*2);
  for(const item of candidates){
    if(item.unidentified)identifyItem(profile,item);
    if(equip(profile,item))break;
  }
  const weapon=profile.loot.find(item=>item.id===profile.gear.weapon);
  if(weapon)for(let i=0;i<2;i++)workshop(profile,weapon,'upgrade');
  const otherSlots=['offhand','armor','head','gloves','boots','belt','amulet','ring'];
  for(const slot of otherSlots){
    const options=profile.loot.filter(item=>item.slot===slot&&item.weight<=3.2&&(slot!=='offhand'||item.kind==='shield'))
      .sort((a,b)=>(b.armor+.2*b.grade)-(a.armor+.2*a.grade));
    for(const item of options){
      if(item.unidentified)identifyItem(profile,item);
      if(equip(profile,item))break;
    }
  }
  if(!profile.pet&&Object.hasOwn(profile.pets,'fairy'))choosePet(profile,'fairy');
}

function summarize(outcome){
  return {
    outcome:outcome.stuck?'stuck: '+outcome.stuck:outcome.timeout?'timeout':outcome.checkpoint?'checkpoint':outcome.win?'clear':'defeat',
    room:outcome.room, seconds:Math.round(outcome.t), damageTaken:Math.round(outcome.log.taken),
  };
}

for(const build of builds)for(const seed of seeds){
  const profile=newProfile();
  profile.tactic=build.tactic;
  // Isolate combat archetypes while keeping progression, rewards and equipment checks unchanged.
  Object.assign(profile.loot[0],{kind:build.kind,power:weapons[build.kind].power,weight:weapons[build.kind].weight});
  const results=[];
  for(let stage=1;stage<=6;stage++){
    let result;
    for(let attempt=0;attempt<2;attempt++){
      result=fight(profile,build,stage,'story',seed+stage+1000*attempt);
      results.push({stage,attempt:attempt+1,...summarize(result)});
      if(profile.active)break;
      upgradeBuild(profile,build.kind);
      if(result.win)break;
    }
    if(!result.win)break;
  }
  if(profile.cleared.includes(6))for(const mode of ['hard','endless']){
    const copy=structuredClone(profile);
    const stage=mode==='hard'?6:3;
    results.push({stage,mode,...summarize(fight(copy,build,stage,mode,seed+2244))});
  }
  console.log(JSON.stringify({build:build.kind,seed,results}));
}
