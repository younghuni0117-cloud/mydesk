import { stagePointMax } from './permanent-abilities.js';
import { roomTerrain } from './room-layout.js';
import { monsterAffinity, signatureEnemies } from './combat-content.js';
import { recordImpact, recordRecovery } from './analytics.js';
import { bounties, journal, recordClear, recordKill } from './journal.js';
import { encounters, eventRules, regions } from './regions.js';
import { abilities, availableUpgrades, awakenings, balance, baseGems, bossPets, difficulty, dragonSet, enemyMovement, gems, meteorRules, pets, runes, stages, supportAbilityRules, supportAwakenings, tactics } from './content.js';
import { combatStats, freshGrowth, permanentLevel, receiveDrop, rollItem, stats, xpTarget } from './profile.js';

const { bounds, front, rear, rooms, entrance } = balance;
const TAU = Math.PI * 2;
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const gap = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const affinityOf=(run,enemy)=>monsterAffinity(run.stage,enemy.type,regionOf(run).affinity);
const direction = (a,b) => Math.atan2(b.z-a.z,b.x-a.x);
const attacks = ['slime','archer','wolf','golem','healer'];
const regionOf = run => regions[run.stage-1];
const terrainOf = run => roomTerrain(run.stage,run.roomFlow?run.room:0);
const bossType = type => type==='boss'||type==='hidden';
const labelOf = (run,enemy) => bounties.find(entry=>entry.id===enemy.bounty)?.name ?? ( enemy.type==='goblin' ? '황금 고블린' : enemy.type==='hidden' ? '봉인된 파수꾼'
  : enemy.type==='boss' ? stages[run.stage-1].boss : regionOf(run).monsters[enemy.type]);

function discoverAwakening(profile,run,current){
  for(const recipe of [current.awakening,current.supportAwakening]){
    if(!recipe)continue;
    journal(profile).awakened=true;
    if(!profile.discoveries.includes(recipe.name)){
      profile.discoveries.push(recipe.name);
      run.notices.unshift('무기 각성 · '+recipe.name);
    }
  }
}
export function begin(profile, stage, mode, seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1) {
  if (profile.active || !stages[stage-1] || stage > profile.unlocked) return false;
  if (!['story','farm','hard','endless'].includes(mode)) return false;
  if (mode === 'farm' && !profile.cleared.includes(stage)) return false;
  if ((mode === 'hard' || mode === 'endless') && !profile.cleared.includes(6)) return false;
  const growth = mode === 'story' ? structuredClone(profile.growth) : freshGrowth();
  const initial=stats(profile,growth);
  const p = { x:0,z:4,vx:0,vz:0,hp:initial.hp,shield:initial.shield,cool:0,offhand:0,hit:0,wind:0,angle:-Math.PI/2,action:'탐색' };
  const run = { id:crypto.randomUUID(), seed, seq:0, stage, mode, growth, p, room:1, wave:1, t:0, waveTime:0,
    phase:'fight', roomFlow:true, choices:[], enemies:[], shots:[], zones:[], drops:[], effects:[], notices:[], rest:0, petCd:0, combo:0, lastKill:-100,
    log:{kill:0,damage:0,peak:0,taken:0,healing:0,gold:0,xp:0,dodged:0,hit:0,loot:[], out:{},in:{}, bossHp:null} };
  profile.active = run;
  populate(run);
  discoverAwakening(profile,run,initial);
  recordEndless(profile,run);
  return true;
}
function random(run) {
  let n = run.seed | 0;
  n ^= n << 13; n ^= n >>> 17; n ^= n << 5;
  run.seed = n >>> 0;
  return run.seed / 4294967296;
}
const pick = (run,list) => list[Math.floor(random(run)*list.length)];
const id = run => ++run.seq;
const stageScale = run => 1+(run.stage-1)*difficulty.stageGrowth;
const isBoss = run => run.mode==='endless' ? run.room%difficulty.endlessBossEvery===0 : run.room===rooms;
function waveCount(run){
  if(run.mode==='endless')return difficulty.endlessWaves;
  const regionalBonus=run.mode!=='hard'&&run.room>=4&&run.room<rooms?balance.regionalWaveBonus[run.stage-1]:0;
  return (balance.stageWaves[run.room-1]??1)+regionalBonus;
}
function encounterScale(run,health){
  const mode=run.mode==='hard'?(health?difficulty.hardHealth:difficulty.hardDamage)
    :run.mode==='endless'?1+run.room*(health?difficulty.endlessHealthGrowth:difficulty.endlessDamageGrowth):1;
  const room=1+(run.room-1)*(health?difficulty.roomHealth:difficulty.roomDamage);
  return stageScale(run)*mode*room*(run.roomFlow&&!health ? (run.stage===1 ? balance.starterRoomDamage : balance.roomDamage) : 1);
}
function enemy(run,type,x,z,elite = false) {
  const boss = bossType(type);
  const base = { slime:26,archer:25,wolf:23,golem:55,healer:25,boss:475,hidden:225,goblin:46 }[type];
  const hp = Math.round(base * encounterScale(run,true) * balance.stageHealth[run.stage-1] * balance.enemyHealth * (elite ? 1.7 : 1) * (run.roomFlow && boss ? .65 : 1));
  const r = boss ? 1.56 : type === 'golem' ? .85 : .58;
  run.enemies.push({id:id(run),type,x,z,hp,max:hp,r, angle:0,cd:.65+random(run),hit:0, slow:0, elite, phase:1,
    entering:z<=-entrance.distance,
    variant:elite ? pick(run,run.stage===1?['haste','ward','burst']:['haste','ward','burst','ember','frost','toxic','mirror','rally']) : null });
}
function releaseSpawns(run) {
  const queue=run.spawnQueue;
  while(queue?.length && queue[0].at<=run.waveTime){
    const {type,x,z,elite,bounty}=queue.shift();
    enemy(run,type,x,z,elite);
    const spawned=run.enemies.at(-1);
    if(bounty)spawned.bounty=bounty;
    run.notices.unshift(labelOf(run,spawned)+' 출현');
  }
  run.notices.length=Math.min(run.notices.length,5);
}
function populate(run) {
  if(!run.roomFlow){populateLegacy(run);return;}
  run.p.x=0;run.p.z=balance.rear-2;run.p.vx=0;run.p.vz=0;
  run.p.angle=-Math.PI/2;
  run.p.fireHold=0;run.p.retreating=false;
  run.waveTime=0;run.rest=0;
  run.shots=[];run.zones=[];run.effects=[];run.spawnQueue=[];
  const boss=isBoss(run);
  const count=boss?1:4+Math.min(4,Math.floor(run.room/2));
  const available=attacks.slice(0,Math.min(attacks.length,2+Math.floor((run.room+run.stage)/3)));
  const common=pick(run,available);
  const newcomer=pick(run,available.filter(type=>type!==common));
  const formation=pick(run,['same','one','mixed']);
  const bounty=run.room===5&&!boss?bounties[run.stage-1]:null;
  for(let i=0;i<count;i++){
    const target=i===0?bounty:null;
    const type=boss?'boss':target?.type??(formation==='mixed'?pick(run,available):formation==='one'&&i===count-1?newcomer:common);
    let x=boss?0:((i%4)-1.5)*3.3;
    const z=boss?-13:-15+Math.floor(i/4)*4+random(run)*2;
    if(terrainOf(run).some(obstacle=>gap({x,z},obstacle)<obstacle.r+.9))x*=.55;
    enemy(run,type,x,z,Boolean(target));
    if(target)run.enemies.at(-1).bounty=target.id;
  }
}
function populateLegacy(run) {
  run.wave ??= 1;
  run.waveTime = 0;
  run.rest = 0;
  const boss=isBoss(run);
  const pattern=boss?'spread':pick(run,['spread','stagger','group']);
  const count=boss?1:4+Math.min(6,Math.floor(run.room*.73));
  const roll=random(run);
  const width=pattern==='group'?entrance.groupWidth:entrance.entryWidth*2;
  const center=pattern==='group'?(roll-.5)*(entrance.entryWidth*2-width):0;
  const bounty=run.room===5&&run.wave===1&&!boss?bounties[run.stage-1]:null;
  let at=0;
  run.spawnQueue=[];
  for(let i=0;i<count;i++){
    const target=i===0?bounty:null;
    const offset=count===1?0:(i/(count-1)-.5)*width;
    const depth=entrance.distance+random(run)*entrance.spread;
    const type=boss?'boss':target?.type??pick(run,run.room===1?attacks.slice(0,3):attacks);
    const elite=!boss&&(Boolean(target)||(run.room===5&&i===0)||(run.room>2&&random(run)<.09));
    if(pattern==='stagger'&&i>0)at+=entrance.delayMin+random(run)*entrance.delaySpread;
    run.spawnQueue.push({at,type,x:center+offset,z:-depth,elite,bounty:target?.id});
  }
  releaseSpawns(run);
}
function move(run,actor,dt,radius) {
  actor.x = clamp(actor.x + actor.vx*dt, -bounds+radius,bounds-radius);
  actor.z = clamp(actor.z + actor.vz*dt, front+radius,rear-radius);
  for (const obs of terrainOf(run)) {
    const dist = gap(actor,obs);
    if (dist < radius+obs.r) {
      const a = dist ? direction(obs,actor) : 0;
      actor.x = obs.x + Math.cos(a)*(obs.r + radius);
      actor.z = obs.z + Math.sin(a)*(obs.r + radius);
    }
  }
}
function blocked(run,from,to) {
  const dx=to.x-from.x, dz=to.z-from.z;
  const length=dx*dx+dz*dz || 1;
  return terrainOf(run).some(obs=>{
    const t=clamp(((obs.x-from.x)*dx+(obs.z-from.z)*dz)/length,0,1);
    return Math.hypot(obs.x-from.x-t*dx,obs.z-from.z-t*dz)<obs.r*.84;
  });
}
function heading(run,p, angle) {
  const trial = { x:p.x + Math.cos(angle)*1.55, z:p.z + Math.sin(angle)*1.55 };
  return Math.abs(trial.x)<bounds-.5 && trial.z>front+.5 && trial.z<rear-.5 && terrainOf(run).every(obs => gap(obs,trial)>obs.r+.47);
}
function shot(run,src,angle,opts) {
  run.shots.push({sourceEnemy:opts.hostile?labelOf(run,src):null,sourceId:opts.hostile?src.id:null,id:id(run),x:src.x,z:src.z, angle, hitIds:[], observed:null, hitPlayer:false, ...opts});
}
function heal(run,s,amount,source) {
  const delta = Math.max(0,Math.min(s.hp-run.p.hp,amount*s.healBoost));
  run.p.hp += delta; run.log.healing += delta;
  recordRecovery(run.log,source,delta);
}
function hurt(run,s,amount,type,element,source,blockedByShield=false,sourceId=null) {
  if(run.p.hp<=0)return;
  const reduction = Math.min(.65,s.armor/(s.armor+35) + s.reduction + (type==='원거리'?(s.support?.mitigation??0):0));
  const mitigated = blockedByShield?0:amount*(1-(element ? s.res[element]??0 : reduction));
  const absorbed=Math.min(run.p.shield??0,mitigated);
  run.p.shield=(run.p.shield??0)-absorbed;
  const hit = Math.min(run.p.hp,mitigated-absorbed);
  run.p.hp -= hit; if(!blockedByShield)run.p.hit = .22;
  recordImpact(run,{source,type,element,prevented:amount-mitigated,absorbed,lost:hit,blockedByShield});
  if(!blockedByShield)run.log.hit++;
  run.log.taken += hit; run.log.in[type] = (run.log.in[type] ?? 0) + hit;
  if(!blockedByShield)run.effects.push({id:id(run),kind:'hit',x:run.p.x,z:run.p.z,t:.58,value:Math.round(hit),hostile:true});
  if(run.p.hp>0&&(hit>0||blockedByShield)&&s.counterRank>0&&run.t>=(run.counterAt??0)){
    const attacker=run.enemies.find(enemy=>enemy.id===sourceId&&enemy.hp>0);
    if(attacker&&gap(run.p,attacker)<=supportAbilityRules.counterRange&&!blocked(run,run.p,attacker)){
      run.counterAt=run.t+supportAbilityRules.counterInterval;
      hitEnemy(run,s,attacker,s.counterRank*supportAbilityRules.counterDamage,'반격');
      run.effects.push({id:id(run),kind:'pet-lightning',x:run.p.x,z:run.p.z,
        angle:direction(run.p,attacker),length:gap(run.p,attacker),t:.23});
    }
  }

}
function hitEnemy(run,s,e,points,source,critical = false) {
  if (e.hp <= 0 || points<=0) return;
  const damage = Math.min(e.hp, points * (e.type==='boss'?s.bossDamage:1) * (e.variant === 'ward' ? .80+s.penetration*.20 : 1));
  run.log.damage += damage; run.log.peak = Math.max(run.log.peak,damage);
  run.log.out[source] = (run.log.out[source] ?? 0) + damage;
  e.hp -= damage; e.hit = .16; e.slow = s.frost ? 1.1 : e.slow;
  heal(run,s,damage*s.leech,'생명력 흡수');
  run.effects.push({id:id(run),kind:'hit',x:e.x,z:e.z,t:.55,value:Math.round(damage),critical});
}
function status(run,enemy,id,damage,duration){
  if(enemy.hp<=0||damage<=0)return;
  const effects=enemy.statuses??={};
  const prior=effects[id];
  effects[id]={damage:Math.max(prior?.damage??0,damage),until:run.t+duration,next:prior?.next??run.t+.55};
}
function elementAttack(run,s,e,fire,scale=1){
  const affinity=affinityOf(run,e), perk=s.perks;
  const poison=s.poison*scale*(affinity.poison??1);
  const dark=s.dark*scale*(affinity.dark??1)*(e.hp<e.max*.35?1.45:1);
  const flame=fire*(affinity.fire??1);
  const damage=flame+s.ice*scale*(affinity.ice??1)+s.lightning*scale*(affinity.lightning??1)+poison+dark;
  hitEnemy(run,s,e,damage*(1+(s.support?.spellBoost??0)),'속성');
  if(poison>0)status(run,e,'독',poison*.34,2.25);
  if(perk.burn&&fire>0){
    for(const target of run.enemies)if(gap(e,target)<1.65+perk.burn*.12)
      status(run,target,'화상',fire*.25*(affinityOf(run,target).fire??1),2.0);
  }
  if(perk.iceburst&&(s.ice>0||s.frost>0)){
    for(const target of run.enemies)if(gap(e,target)<1.6+perk.iceburst*.15){
      target.supportSlow=Math.max(target.supportSlow??0,.23+perk.iceburst*.05);
      target.slow=Math.max(target.slow,1.2);
    }
  }
  if(perk.chain&&s.lightning>0&&run.t>=(run.abilityChainAt??0)){
    const other=run.enemies.find(target=>target!==e&&target.hp>0&&gap(e,target)<3.7&&!blocked(run,e,target));
    if(other){
      run.abilityChainAt=run.t+.65;
      hitEnemy(run,s,other,s.lightning*(.45+perk.chain*.09)*(affinityOf(run,other).lightning??1),'특수 능력');
      run.effects.push({id:id(run),kind:'pet-lightning',x:e.x,z:e.z,angle:direction(e,other),length:gap(e,other),t:.24});
    }
  }
  if(perk.toxic&&run.t>=(run.toxicAt??0)){
    run.toxicAt=run.t+1.8;
    (run.toxicFields??=[]).push({id:id(run),x:e.x,z:e.z,r:1.55+perk.toxic*.15,until:run.t+2.2,next:run.t+.35,power:3+perk.toxic*2});
  }
}
function burst(run,s,origin,radius,damage){
  for(const enemy of run.enemies)if(enemy!==origin&&gap(origin,enemy)<radius)hitEnemy(run,s,enemy,damage,'속성');
  run.effects.push({id:id(run),kind:'blast',x:origin.x,z:origin.z,t:.33,r:radius});
}
function grantItem(profile,run,s,boss=false,allowSalvage=false){
  const item=rollItem(() => random(run),run.id+'-'+id(run),run.stage,s.LUK,boss);
  const {material}=receiveDrop(profile,item,allowSalvage);
  if(material){
    run.log.salvaged=(run.log.salvaged??0)+material;
    run.notices.unshift('자동 분해 · '+item.name+' → 재료 '+material);
  } else run.log.loot.push(item.id);
  const data=journal(profile); data.highestDrop=Math.max(data.highestDrop,item.grade);
  if(!material)run.notices.unshift('획득 · '+item.name);
  if(!profile.discoveries.includes(item.name))profile.discoveries.push(item.name);
}
function gainPet(profile,run,pet){
  if(Object.hasOwn(profile.pets,pet))return false;
  profile.pets[pet]=0;
  const name=pets[pet][0];
  run.notices.unshift('동료 · '+name);
  if(!profile.discoveries.includes(name))profile.discoveries.push(name);
  return true;
}
function reward(profile,run,s,boss = false, chest = false) {
  const amount = Math.round((boss ? 65 : 3+random(run)*3) * (1+(run.stage-1)*.18)*(1+(s.companion?.data.gold??0)*(s.companion?.scale??1)));
  profile.gold += amount; run.log.gold += amount;
  const xp = boss ? 45 : 4 + run.stage;
  profile.xp += xp; run.log.xp += xp;
  if(boss||random(run)<.20+(s.companion?.data.loot??0)*(s.companion?.scale??1))grantItem(profile,run,s,boss&&!chest,!boss&&!chest);
  if (boss || random(run)<.25) profile.material += boss ? 5 : 1;
  for (const [key,table,rate] of [['gems',gems,.075],['runes',runes,.06]]) {
    if (boss || random(run)<rate) {
      const item = pick(run,key==='gems'?(boss||random(run)<.65?regionOf(run).loot:baseGems):Object.keys(table));
      profile[key][item] = (profile[key][item] ?? 0)+1; run.notices.unshift('획득 · '+table[item][0]);
      if(!profile.discoveries.includes(table[item][0]))profile.discoveries.push(table[item][0]);
    }
  }
  if (!chest && (boss || random(run) < .006)) {
    const pet = boss ? bossPets[run.stage-1] : pick(run,Object.keys(pets));
    gainPet(profile,run,pet);
  }
  run.notices = run.notices.slice(0,5);
}
function offer(profile,run,roomReward=false) {
  if(run.roomFlow&&!roomReward)return false;
  const options=availableUpgrades(run.stage,run.room).filter(a=>(run.growth.picks[a.id]??0)<a.max);
  if((!roomReward&&run.growth.xp<xpTarget(run.growth.level))||!options.length)return false;
  const primary=profile.loot.find(item=>item.id===profile.gear.weapon);
  const secondary=profile.loot.find(item=>item.id===profile.gear.offhand);
  const recipes=[awakenings[primary?.kind],supportAwakenings[secondary?.kind]];
  const weight=entry=>{
    const rank=run.growth.picks[entry.id]??0;
    return 1+(rank>0?.75:0)+(recipes.some(recipe=>(recipe?.need[entry.id]??0)>rank)?1.8:0);
  };
  run.growth.xp=Math.max(0,run.growth.xp-xpTarget(run.growth.level++));
  run.choices=[];
  if(run.gateOpen&&run.room<=3){
    const range=options.findIndex(entry=>entry.id==='range');
    if(range>=0){
      options.splice(range,1);
      run.choices.push('range');
    }
  }
  while(options.length&&run.choices.length<3){
    let cursor=random(run)*options.reduce((sum,entry)=>sum+weight(entry),0);
    const index=options.findIndex(entry=>(cursor-=weight(entry))<0);
    run.choices.push(options.splice(index,1)[0].id);
  }
  run.phase='ability';
  return true;
}
export function selectAbility(profile,key) {
  const run = profile.active;
  if (!run || run.phase !== 'ability' || !run.choices.includes(key)) return false;
  const before = stats(profile,run.growth);
  run.growth.picks={...run.growth.picks,[key]:(run.growth.picks[key]??0)+1};
  const updated=stats(profile,run.growth);
  discoverAwakening(profile,run,updated);
  run.p.hp += updated.hp-before.hp;
  run.p.shield=(run.p.shield??0)+Math.max(0,updated.shield-before.shield);
  const name = abilities.find(a => a.id === key).name;
  if (!profile.discoveries.includes(name)) profile.discoveries.push(name);
  run.choices = []; run.phase = 'fight'; offer(profile,run); return true;
}
export function resumeFromOldPath(profile){
  const run=profile.active;
  if(run?.phase!=='path')return false;
  run.phase='fight';run.choices=[];run.room++;run.wave=1;
  populate(run);recordEndless(profile,run);
  return true;
}
export function selectPath(profile,key) {
  const run = profile.active;
  if (!run || run.phase !== 'path' || !run.choices.includes(key)) return false;
  const s = stats(profile,run.growth);
  run.phase='fight'; run.choices=[]; run.room++; run.wave=1; populate(run);
  recordEndless(profile,run);
  if (key === '회복의 샘') heal(run,s,s.hp*.38,'회복의 샘');
  if (key === '보물 창고') reward(profile,run,s);
  if (key === '위험한 지름길') { enemy(run,'golem',-3,run.roomFlow?-18:-entrance.distance,true); reward(profile,run,s); }
  if(key==='저주받은 상자'){
    run.p.hp=Math.max(1,run.p.hp-s.hp*.18*(1-s.curseRes));
    reward(profile,run,s,true,true);
  }
  if(key==='비밀 포털'){
    enemy(run,'hidden',0,run.roomFlow?-18:-entrance.distance);
    run.notices.unshift('비밀 포털 · 봉인된 파수꾼 출현');
  }
  if(key==='황금 고블린'){
    enemy(run,'goblin',3,run.roomFlow?-18:-entrance.distance);
    run.enemies.at(-1).escapeAt=run.t+eventRules.goblinSeconds+(run.roomFlow?0:(entrance.distance+front)/entrance.speed);
    run.notices.unshift('황금 고블린 출현');
  }
  if(key==='비밀 보물방'||key==='미스터리 통로'){
    run.encounter=key==='비밀 보물방'?'vault':pick(run,['merchant','smith','egg']);
    run.phase='event';
  }
  if (key === '고대 제단' && run.p.hp>s.hp*.23) { run.p.hp -= s.hp*.21*(1-s.curseRes); run.growth.xp += xpTarget(run.growth.level); offer(profile,run,true); }
  return true;
}
export function selectEncounter(profile, choice){
  const run=profile.active;
  if(!run||run.phase!=='event'||!Object.hasOwn(encounters,run.encounter))return false;
  if(choice!=='accept'&&choice!=='leave')return false;
  const encounter=run.encounter;
  if(choice==='accept'){
    if(encounter==='merchant'){
      if(profile.gold<eventRules.merchantGold)return false;
      profile.gold-=eventRules.merchantGold;
      grantItem(profile,run,stats(profile,run.growth));
    } else if(encounter==='smith')profile.material+=eventRules.smithMaterial;
    else if(encounter==='egg'){
      const available=Object.keys(pets).filter(pet=>!Object.hasOwn(profile.pets,pet));
      if(available.length)gainPet(profile,run,pick(run,available));
      else profile.material+=eventRules.smithMaterial;
    } else if(encounter==='vault')reward(profile,run,stats(profile,run.growth),true,true);
    const name=encounters[encounter].name;
    if(!profile.discoveries.includes(name))profile.discoveries.push(name);
    run.notices.unshift(name+' · 보상 획득');
    run.notices=run.notices.slice(0,5);
  }
  delete run.encounter;
  run.phase='fight';
  return true;
}
function recordEndless(profile,run){
  if(run.mode!=='endless')return;
  profile.best=Math.max(profile.best??0,run.room);
  const best=profile.endlessBest??={kills:0,damage:0};
  best.kills=Math.max(best.kills,run.log.kill);
  best.damage=Math.max(best.damage,run.log.damage);
}
function finish(profile,run,win) {
  const boss=run.enemies.find(enemy=>enemy.type==='boss');
  if(boss)run.log.bossHp=Math.max(0,boss.hp/boss.max);
  if (run.mode === 'story') {
    recordClear(profile,win);
    profile.growth = win ? run.growth : freshGrowth();
    if (win) {
      if (!profile.cleared.includes(run.stage)) profile.cleared.push(run.stage);
      profile.unlocked = Math.max(profile.unlocked,Math.min(6,run.stage+1));
    }
  }
  recordEndless(profile,run);
  const abilityPoints=win?1+Math.floor(random(run)*stagePointMax):0;
  profile.abilityPoints=(profile.abilityPoints??0)+abilityPoints;
  profile.result = { abilityPoints, stage:run.stage, mode:run.mode, room:run.room, t:run.t, win, log:run.log, ending:win && run.mode === 'story' && run.stage === 6 };
  profile.active = null;
}
function steer(run,s,dt) {
  const p = run.p;
  if(run.gateOpen){
    const door={x:0,z:front+1.2};
    const goal=Math.abs(p.x)>1?{x:0,z:p.z}:door;
    const aim=direction(p,goal);
    const angle=[0,.55,-.55,1.1,-1.1,1.6,-1.6].map(offset=>aim+offset).find(angle=>heading(run,p,angle))??aim;
    const speed=Math.min(s.movement*balance.gateSpeed,gap(p,goal)/dt);
    p.angle=angle;p.action='상단 문으로 이동';
    p.vx=Math.cos(angle)*speed;p.vz=Math.sin(angle)*speed;
    move(run,p,dt,.4);
    return;
  }
  const [, caution] = tactics['균형형'];
  const goblin=run.enemies.find(e=>e.type==='goblin'&&e.hp>0);
  const closest = run.enemies.reduce((best,e) => e.hp>0&&(!best||gap(p,e)<gap(p,best))?e:best,null);
  const nearest = goblin ?? closest;
  const distance = nearest ? gap(p,nearest) : Infinity;
  const goal={x:0,z:-2};
  const aim = direction(p,nearest??goal);
  let angle = aim, speed = 1;
  p.action = nearest ? '적 추적' : '다음 구역 이동';
  const ranged=s.main?.kind!=='blade'&&!s.weapon.melee;
  const inRange=nearest && distance<=s.weapon.range && !blocked(run,p,nearest);
  if(ranged&&closest){
    const minimum=Math.min(2.15,s.weapon.range*.31);
    const safe=Math.min(3.75,s.weapon.range*.61);
    const distanceToClosest=gap(p,closest);
    p.retreating=distanceToClosest<(p.retreating?safe:minimum);
    if(p.retreating){
      angle=direction(closest,p);
      p.action='거리 벌리기';
    }else if(inRange){
      speed=0;
      p.action='정조준';
    }
  }else{
    p.retreating=false;
    const reach=s.weapon.range*.52;
    if(distance<=reach){angle+=distance<reach*.74?Math.PI:Math.PI*.52;speed=.72;}
  }
  if(nearest&&!p.retreating&&blocked(run,p,nearest)){
    angle=aim+Math.PI*.44;
    p.action='엄폐물 우회';
  }
  if (!nearest && gap(p,goal)<.5) speed=0;
  let threat = null;
  for (const projectile of run.shots) {
    if (!projectile.hostile || gap(p,projectile) > s.detection*caution) continue;
    const a = direction(projectile,p);
    const along = Math.cos(a-projectile.angle)*gap(projectile,p);
    const side = Math.sin(a-projectile.angle)*gap(projectile,p);
    if (along <= 0 || Math.abs(side) > .88) continue;
    projectile.observed ??= run.t;
    if (run.t-projectile.observed >= s.reaction && (!threat || along/projectile.speed<threat.time)) {
      threat={angle:projectile.angle+(side < 0 ? -1 : 1)*Math.PI*.5,time:along/projectile.speed};
    }
  }
  for (const zone of run.zones) if (gap(p,zone)<zone.r + .85 && run.t-zone.started>=s.reaction && (!threat || zone.t<threat.time)) {
    threat={angle:direction(zone,p),time:zone.t};
  }
  const reloading=p.reload>0;
  const holding=(p.fireHold??0)>run.t||p.beamTicks>0;
  if(reloading)p.action='재장전';
  if (threat&&!holding) { angle=threat.angle; speed=Math.min(1,caution); p.action='위험 회피'; }
  if(holding){speed=0;if(!reloading)p.action='공격';}
  const alternatives = [0,.6,-.6,1.15,-1.15,1.57,-1.57,2.1,-2.1,Math.PI];
  angle = alternatives.map(offset => angle + offset).find(a => heading(run,p,a)) ?? angle;
  const limit = s.movement*speed*(p.wind>0||p.beamTicks>0 ? s.weapon.motion : 1)*(p.hit>0 ? .76 : 1);
  const diffX = Math.cos(angle)*limit-p.vx, diffZ = Math.sin(angle)*limit-p.vz;
  const blend = Math.min(1,s.acceleration*dt/(Math.hypot(diffX,diffZ)||1));
  p.vx += diffX*blend; p.vz += diffZ*blend;
  move(run,p,dt,.4);
  if (nearest) p.angle = aim;
  const readyToFire=!ranged||Math.hypot(p.vx,p.vz)<.24;
  if(!holding && !p.retreating && inRange && readyToFire && p.cool<=0 && !(p.beamTicks>0) && !reloading && (p.action !== '위험 회피' || caution<=1)) {
    p.cool = s.interval; p.wind=.19; p.action='공격';
    if(ranged)holdForShot(run);
    if(s.weapon.magazine){
      p.rounds=(p.rounds??s.weapon.magazine)-1;
      if(p.rounds<=0){
        p.reload=Math.max(s.interval,s.weapon.reload);
        p.rounds=s.weapon.magazine;
      }
    }
    if(s.weapon.channel){
      p.beamTicks=s.weapon.ticks;
      p.beamAt=run.t;
    } else if (s.main?.kind === 'blade'||s.weapon.melee) {
      for (const e of run.enemies) if (e.hp>0 && gap(e,p)<s.weapon.range && !blocked(run,p,e) && (!s.weapon.melee||e===nearest)) {
        const critical=s.weapon.melee&&random(run)<s.crit;
        hitEnemy(run,s,e,s.damage*(critical?s.critDamage:1),'주무기',critical);
        elementAttack(run,s,e,s.fire);
        if(s.dragon>=3||s.explosion>0)burst(run,s,e,(s.dragon>=3?dragonSet.burst:0)+s.explosion,s.fire+s.damage*.28);
      }
      run.effects.push({id:id(run),kind:'slash',x:p.x,z:p.z,t:.25});
    } else {
      const angles=Array.from({length:s.shots},(_,i)=>[aim+(i-(s.shots-1)/2)*Math.min(.135,1.02/Math.max(1,s.shots-1)),1/(1+(s.shots-1)*.20)]);
      if(s.perks.rear)angles.push([aim+Math.PI,.64+(s.perks.rear-1)*.085]);
      if(s.perks.side)for(const sign of [-1,1])angles.push([aim+sign*Math.PI*.5,.42+(s.perks.side-1)*.085]);
      for(const [angle,multiplier] of angles){
        const critical=random(run)<s.crit, flight=s.weapon.range/s.projectileSpeed;
        shot(run,p,angle,{speed:s.projectileSpeed,life:s.weapon.returnSpeed?flight+2:flight+.23,
          returnAt:s.weapon.returnSpeed?run.t+flight:null,returnSpeed:s.weapon.returnSpeed??null,basePierce:s.pierce,
          r:s.awakened?.23:.12,power:s.damage*(critical?s.critDamage:1)*multiplier,pierce:s.pierce,fire:s.fire,critical,
          burst:(s.weapon.burst??0)+(s.dragon>=3?dragonSet.burst:s.fire>10?1.4:0)+s.explosion,
          source:'주무기',style:s.awakening?.style??s.main?.kind,freeze:s.awakening?.freeze??0,chain:s.awakening?.chainRadius??0,
          bounces:s.perks.bounce??0,homing:s.perks.homing??0});
      }
    }
  }
  if(p.beamTicks>0&&run.t>=p.beamAt){
    const stride=s.weapon.channel/s.weapon.ticks;
    p.beamTicks--;p.beamAt+=stride;
    if(inRange){
      const damage=s.damage*(1+(s.shots-1)*.15)/s.weapon.ticks;
      const delta=Math.min(distance,s.weapon.range);
      const aligned=run.enemies.filter(e=>{
        const heading=direction(p,e)-aim, reach=gap(p,e);
        return e.hp>0&&reach<=s.weapon.range&&Math.cos(heading)>0&&Math.abs(Math.sin(heading)*reach)<e.r+.23&&!blocked(run,p,e);
      }).sort((a,b)=>gap(p,a)-gap(p,b)).slice(0,1+s.pierce);
      for(const e of aligned){
        hitEnemy(run,s,e,damage,'주무기');elementAttack(run,s,e,s.fire/s.weapon.ticks,1/s.weapon.ticks);
      }
      const length=aligned.length?gap(p,aligned.at(-1)):delta;
      run.effects.push({id:id(run),kind:'beam',x:p.x,z:p.z,t:stride+.02,angle:aim,length});
    }
  }
}
function holdForShot(run){
  run.p.vx=0;
  run.p.vz=0;
  run.p.fireHold=run.t+balance.fireHold;
}
function supportTargets(run,origin,range){
  return run.enemies.filter(e=>e.hp>0&&gap(origin,e)<=range&&!blocked(run,origin,e))
    .sort((a,b)=>gap(origin,a)-gap(origin,b));
}
function supportShot(run,origin,target,support,power,source){
  shot(run,origin,direction(origin,target),{
    speed:support.speed,life:support.range/support.speed+.16,r:.15,power,
    pierce:support.pierce??0,element:support.element??null,burst:support.burst??0,
    frost:support.frost??0,source,style:support.style,
  });
}
function turretStep(run,support,key,power,source,ready){
  if(run[key]&&run.t>=run[key].until)delete run[key];
  const p=run.p;
  const created=!run[key]&&ready&&supportTargets(run,p,support.range).length>0;
  if(created)run[key]={id:id(run),x:p.x,z:p.z,angle:p.angle,until:run.t+support.duration,next:run.t};
  const turret=run[key];
  if(turret&&run.t>=turret.next){
    const target=supportTargets(run,turret,support.range)[0];
    if(target){
      turret.angle=direction(turret,target);
      supportShot(run,turret,target,support,power,source);
      turret.next=run.t+support.pulse;
    }
  }
  return created;
}
function offhandStep(run,s){
  const support=s.support,p=run.p;
  if(!support?.power)return;
  const power=support.power+s.offhand.tier*2;
  const awake=s.supportAwakening;
  if(support.duration){
    if(turretStep(run,support,'turret',power,'보조무기',p.offhand<=0))p.offhand=support.interval;
    return;
  }
  if(p.offhand>0||(p.retreating&&!support.melee&&s.offhand.kind!=='drone'))return;
  const side=p.angle+Math.PI/2;
  const origin=s.offhand.kind==='drone'?{x:p.x+Math.cos(side)*.78,z:p.z+Math.sin(side)*.78}:p;
  const targets=supportTargets(run,origin,support.range);
  if(!targets.length)return;
  p.offhand=awake?.interval??support.interval;
  if(support.melee){
    const target=targets[0];
    hitEnemy(run,s,target,power,'보조무기');
    run.effects.push({id:id(run),kind:'slash',x:target.x,z:target.z,t:.21,r:.9});
  } else if(awake?.targets){
    const plasma={...support,element:'lightning',style:'plasma'};
    for(const target of targets.slice(0,awake.targets))supportShot(run,origin,target,plasma,power+awake.damage,'각성');
  } else {
    if(origin===p)holdForShot(run);
    supportShot(run,origin,targets[0],support,power,'보조무기');
  }
}
function supportAbilityStep(run,s){
  const rules=supportAbilityRules;
  if(s.turretRank>0){
    const bonus=s.supportAwakening?.turretBonus??0;
    const config=bonus?{...rules.turret,pulse:.50,style:'plasma'}:rules.turret;
    if(turretStep(run,config,'abilityTurret',config.power+s.turretRank*2+bonus,bonus?'각성':'특수 능력',run.t>=(run.abilityTurretAt??2)))
      run.abilityTurretAt=run.t+config.interval;
  }
}

function bossAttack(run,e,angle,phase,power){
  const p=run.p;
  const {style,element,add}=regionOf(run).boss;
  e.cd=2.2-phase*.31;
  const zone=(x,z,r,t,damage)=>run.zones.push({id:id(run),x,z,r,t,started:run.t,power:damage*power,element,sourceEnemy:labelOf(run,e),sourceId:e.id});
  const volley=(count,spread,speed,damage)=>{
    for(let i=0;i<count;i++)shot(run,e,angle+(i-(count-1)/2)*spread,
      {hostile:true,speed,life:2.9,r:.24,power:damage*power});
  };
  switch(style){
    case 'rings':
      volley(7+phase*2,TAU/(7+phase*2),7+phase,10);
      if(phase>=2)zone(e.x,e.z,3.6,.85,20);
      break;
    case 'lanes':
      volley(3,.12,12,10);
      for(let i=0;i<=phase;i++)zone(e.x+Math.cos(angle)*(2+i*1.7),e.z+Math.sin(angle)*(2+i*1.7),1.48,.74+i*.12,15);
      break;
    case 'frost':
      volley(phase+4,.30,8+phase,10);
      zone(p.x+p.vx*.42,p.z+p.vz*.42,1.55+phase*.35,1.05,17);
      break;
    case 'meteor':
      volley(3,.32,9,10);
      for(let i=0;i<=phase;i++){
        const theta=i*TAU/(phase+1)+angle;
        zone(p.x+Math.cos(theta)*1.55,p.z+Math.sin(theta)*1.55,1.32,.9+i*.12,16);
      }
      break;
    case 'battery':
      volley(1+phase*2,.14,14+phase,10);
      if(phase>=2)for(const offset of [0,.6,-.6])
        zone(p.x+Math.cos(angle+offset)*2,p.z+Math.sin(angle+offset)*2,1.5,.82,16);
      break;
    default:
      if(phase>=2)zone(p.x+p.vx*.24,p.z+p.vz*.24,2.05+phase*.21,1.04-phase*.12,18);
      volley(phase*2+1,.24,8.5+phase*1.7,13);
  }
  if(e.type==='boss' && phase===3 && run.enemies.length<3 && random(run)<.4)enemy(run,add,clamp(e.x+2,-entrance.entryWidth,entrance.entryWidth),run.roomFlow?-18:-entrance.distance);
}
function enemyStep(run,s,dt) {
  const p = run.p;
  for (const e of run.enemies) {
    if (e.hp<=0) continue;
    // Approach along the outer terrain before using the bounded combat movement.
    if(e.entering && e.z<front+e.r*.64){
      e.angle=Math.PI/2;
      e.vx=Math.cos(e.angle)*entrance.speed;
      e.vz=Math.sin(e.angle)*entrance.speed;
      e.x+=e.vx*dt;
      e.z+=e.vz*dt;
      continue;
    }
    e.entering=false;
    if(e.type==='goblin'){
      const away=direction(p,e);
      const angle=[0,.7,-.7,1.4,-1.4,2.1,-2.1,Math.PI].map(turn=>away+turn).find(a=>heading(run,e,a));
      if(angle!==undefined){
        e.angle=angle;
        e.vx=Math.cos(angle)*eventRules.goblinSpeed; e.vz=Math.sin(angle)*eventRules.goblinSpeed;
        move(run,e,dt,e.r*.64);
      }
      continue;
    }
    if((e.frozenUntil??0)>run.t){e.vx=0;e.vz=0;continue;}
    const boss = bossType(e.type);
    const a = direction(e,p), dist = gap(e,p);
    e.angle=a; e.cd-=dt; e.hit-=dt; e.slow-=dt; if(e.slow<=0)e.supportSlow=0;
    const ranged = boss || ['archer','healer'].includes(e.type);
    const phase = e.hp/e.max<.35 ? 3 : e.hp/e.max<.68 ? 2 : 1;
    e.phase = boss ? phase : 1;
    const paceVariation=(e.id%7-3)/3*enemyMovement.individualSpread;
    const speed=enemyMovement.base[e.type]*(1+paceVariation)*(1+(run.stage-1)*enemyMovement.regionalGrowth)
      *(e.slow>0?1-Math.max(s.frost,e.supportSlow??0):1)*(e.variant==='haste'?enemyMovement.haste:1);
    const close = boss ? 4.4 : ranged ? 6.4 : 1.07+e.r*.23;
    const obstruction=blocked(run,e,p);
    if (dist>close || obstruction || (ranged&&!boss&&dist<3)) {
      const desired = obstruction ? a-.78 : ranged && dist<3 ? a+Math.PI : a;
      const angle = [0,.66,-.66,1.25,-1.25].map(n=>desired+n).find(k=>heading(run,e,k)) ?? desired;
      e.vx=Math.cos(angle)*speed; e.vz=Math.sin(angle)*speed; move(run,e,dt,e.r*.64);
    }
    if (e.cd>0 || dist>close+.7 || obstruction) continue;
    const signature=signatureEnemies[run.stage-1];
    const trait=e.type===signature.type?signature:null;
    const variation={ember:'fire',frost:'ice',toxic:'poison'}[e.variant];
    const element=variation??trait?.element??null;
    const power=encounterScale(run,false)*(trait?.damage??1);
    if(e.variant==='rally'){
      for(const target of run.enemies)if(target!==e&&target.hp>0&&gap(target,e)<4.5)target.cd=Math.min(target.cd,.45);
    }
    if (boss) {
      bossAttack(run,e,a,phase,power);
    } else if (e.type==='healer') {
      e.cd=2.9;
      for (const target of run.enemies) if (target.hp>0 && gap(target,e)<5) target.hp=Math.min(target.max,target.hp+7*power);
      shot(run,e,a,{hostile:true,speed:8,life:2.5,r:.18,power:7*power});
    } else if (ranged) {
      e.cd=1.75;
      shot(run,e,a,{hostile:true,speed:10+run.stage*.6,life:2.4,r:.19,power:9*power,element});
    } else {
      e.cd=e.type==='wolf' ? 1.18 : 1.65;
      run.zones.push({id:id(run),x:e.x+Math.cos(a)*.55,z:e.z+Math.sin(a)*.55,r:1.03+e.r*.39,t:e.type==='wolf'?.34:.54,started:run.t,power:(e.type==='golem'?16:10)*power,melee:true,element,sourceEnemy:labelOf(run,e),sourceId:e.id});
    }
  }
}
function physics(run,s,dt) {
  for (const zone of run.zones) {
    zone.t -= dt;
    if (zone.t<=0) {
      if (gap(run.p,zone)<zone.r+.39) { hurt(run,s,zone.power,zone.melee?'근접':'광역',zone.element,zone.sourceEnemy,false,zone.sourceId); }
      else if (gap(run.p,zone)<zone.r+2.8) run.log.dodged++;
      run.effects.push({id:id(run),kind:'blast',x:zone.x,z:zone.z,t:.29, r:zone.r,hostile:true});
    }
  }
  run.zones=run.zones.filter(z=>z.t>0);
  for (const a of run.shots) {
    a.life -= dt;
    if(a.returnSpeed&&a.returnAt!=null&&run.t>=a.returnAt){
      a.returnAt=null;a.returning=true;a.hitIds=[];a.pierce=a.basePierce;
    }
    if(a.returning){
      a.angle=direction(a,run.p);
      a.speed=a.returnSpeed;
      if(gap(a,run.p)<=a.speed*dt+.30){a.life=0;continue;}
    }
    if(a.homing&&!a.returning){
      const target=run.enemies.find(e=>e.hp>0&&!a.hitIds.includes(e.id)&&gap(a,e)<4&&Math.cos(direction(a,e)-a.angle)>0);
      if(target){
        const delta=direction(a,target)-a.angle;
        a.angle+=clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-dt*(1.3+a.homing*.7),dt*(1.3+a.homing*.7));
      }
    }
    const oldX=a.x,oldZ=a.z;
    a.x+=Math.cos(a.angle)*a.speed*dt;
    a.z+=Math.sin(a.angle)*a.speed*dt;
    const obstacle=terrainOf(run).find(obs=>gap(obs,a)<obs.r*.77);
    const overX=Math.abs(a.x)>bounds,overZ=(a.z<front||a.z>rear);
    const clipped=Boolean(obstacle)||Math.abs(a.x)>bounds+2||(a.z<front-2||a.z>rear+2)||Boolean(a.bounces&&(overX||overZ));
    if(clipped&&a.bounces>0&&!a.returning){
      const normal=obstacle?Math.atan2(oldZ-obstacle.z,oldX-obstacle.x):overX?0:Math.PI/2;
      a.angle=2*normal-a.angle+Math.PI;a.bounces--;
      a.x=oldX;a.z=oldZ;a.life+=.16;
      continue;
    }
    if(clipped&&!a.returning){
      if(a.returnSpeed)a.returnAt=run.t;
      else a.life=0;
    }
    if(a.life<=0||clipped) continue;
    if (a.hostile) {
      if (gap(run.p,a)<a.r+.39) {
        const awake=s.supportAwakening,arc=awake?.guardArc??s.support?.guardArc;
        const guard=arc&&(run.p.guardCd??0)<=0&&Math.cos(a.angle+Math.PI-run.p.angle)>=Math.cos(arc);
        if(guard)run.p.guardCd=awake?.guardCooldown??s.support.guardCooldown;
        hurt(run,s,a.power,'원거리',a.element,a.sourceEnemy,Boolean(guard),a.sourceId);
        if(guard){
          run.effects.push({id:id(run),kind:'guard',x:run.p.x,z:run.p.z,t:.3,r:awake?.radius??.82});
          if(awake?.restore){
            run.p.shield=Math.max(run.p.shield,Math.min(s.shield,run.p.shield+awake.restore));
            for(const e of run.enemies)if(gap(run.p,e)<awake.radius)hitEnemy(run,s,e,10+s.counterRank*4,'각성');
          }
        }
        if(!guard)run.effects.push({id:id(run),kind:'impact-player',x:a.x,z:a.z,t:.16});
        a.hitPlayer=true; a.life=0;
      }
      continue;
    }
    for (const e of run.enemies) {
      if (e.hp<=0 || (a.returnSpeed&&a.pierce<0) || a.hitIds.includes(e.id) || gap(a,e)>=a.r+e.r) continue;
      if(e.variant==='mirror'&&!a.returnSpeed&&run.t>=(e.reflectAt??0)){
        e.reflectAt=run.t+2.5;a.life=0;
        shot(run,e,direction(e,run.p),{hostile:true,speed:14,life:2,r:.16,power:a.power*.4});
        run.effects.push({id:id(run),kind:'guard',x:e.x,z:e.z,t:.30,r:e.r});
        break;
      }
      const affinity=affinityOf(run,e)[a.element]??1;
      hitEnemy(run,s,e,a.power*affinity,a.source,a.critical);
      run.effects.push({id:id(run),kind:'impact-enemy',x:a.x,z:a.z,t:.16,r:Math.min(1.8,e.r+.35)});
      if(a.frost){e.supportSlow=a.frost;e.slow=Math.max(e.slow,1.25);}
      if (a.source==='주무기') elementAttack(run,s,e,a.fire??0);
      if(a.freeze&&e.hp>0)e.frozenUntil=Math.max(e.frozenUntil??0,run.t+a.freeze*(bossType(e.type)?.45:1));
      if(a.chain&&run.t>=(run.chainAt??0)){
        const next=run.enemies.find(target=>target!==e&&target.hp>0&&gap(e,target)<=a.chain&&!blocked(run,e,target));
        if(next){
          run.chainAt=run.t+s.awakening.chainInterval;
          hitEnemy(run,s,next,(s.lightning+a.power*.45)*(affinityOf(run,next).lightning??1),'각성');
          run.effects.push({id:id(run),kind:'pet-lightning',x:e.x,z:e.z,angle:direction(e,next),length:gap(e,next),t:.24});
        }
      }
      if(a.burst&&a.source==='보조무기'){
        for(const other of run.enemies){
          if(other!==e&&gap(e,other)<a.burst){
            hitEnemy(run,s,other,a.power*.55*(affinityOf(run,other)[a.element]??1),a.source);
            if(a.frost){other.supportSlow=a.frost;other.slow=Math.max(other.slow,1.25);}
          }
        }
        run.effects.push({id:id(run),kind:'blast',x:e.x,z:e.z,t:.33,r:a.burst});
      } else if(a.burst)burst(run,s,e,a.burst,a.fire+a.power*.28);
      a.hitIds.push(e.id);
      if (a.pierce-- <=0 && !a.returnSpeed) { a.life=0; break; }
    }
  }
  for (const a of run.shots) if(a.life<=0 && a.hostile && a.observed!==null && !a.hitPlayer) run.log.dodged++;
  run.shots=run.shots.filter(a=>a.life>0);
}
function meteorStep(run,s){
  if(!s.meteorRank&&!run.meteors?.length)return;
  const events=run.meteors??=[];
  if(s.meteorRank&&run.t>=(run.meteorNext??2)){
    const target=run.enemies.find(e=>e.hp>0&&gap(run.p,e)<12);
    if(target){
      const empowered=s.awakening?.meteor??0;
      events.push({id:id(run),x:target.x,z:target.z,at:run.t+meteorRules.warning,
        r:meteorRules.radius+empowered*2,damage:(meteorRules.baseDamage+s.meteorRank*meteorRules.rankDamage)*(1+empowered),
        source:empowered?'각성':'특수 능력'});
      run.meteorNext=run.t+meteorRules.interval;
    }
  }
  run.meteors=events.filter(event=>{
    if(event.at>run.t)return true;
    for(const target of run.enemies)if(gap(event,target)<event.r)
      hitEnemy(run,s,target,event.damage*(affinityOf(run,target).fire??1),event.source);
    run.effects.push({id:id(run),kind:'blast',x:event.x,z:event.z,r:event.r,t:.55});
    return false;
  });
}
function perkStep(run,s){
  const perk=s.perks,p=run.p;
  for(const enemy of run.enemies)for(const [name,effect] of Object.entries(enemy.statuses??{})){
    if(run.t>effect.until){delete enemy.statuses[name];continue;}
    if(run.t>=effect.next){
      hitEnemy(run,s,enemy,effect.damage,'속성');
      effect.next+=.55;
    }
  }
  if(run.toxicFields?.length)run.toxicFields=run.toxicFields.filter(field=>{
    if(run.t>=field.until)return false;
    if(run.t>=field.next){
      for(const e of run.enemies)if(gap(field,e)<field.r)hitEnemy(run,s,e,field.power*(affinityOf(run,e).poison??1),'특수 능력');
      field.next+=.48;
    }
    return true;
  });
  if(perk.whirl&&run.t>=(run.whirlAt??1.8)){
    const radius=2.15+perk.whirl*.20;
    run.whirlAt=run.t+3.15;
    for(const e of run.enemies)if(gap(p,e)<radius)hitEnemy(run,s,e,7+perk.whirl*4,'특수 능력');
    run.effects.push({id:id(run),kind:'slash',x:p.x,z:p.z,r:radius,t:.38});
  }
  if(perk.orbit){
    const orbit=run.orbit??={hits:{}};
    const angle=run.t*3.4,radius=1.72;
    orbit.x=p.x+Math.cos(angle)*radius;orbit.z=p.z+Math.sin(angle)*radius;
    for(const e of run.enemies)if(gap(orbit,e)<e.r+.36&&run.t>=(orbit.hits[e.id]??0)){
      hitEnemy(run,s,e,4+perk.orbit*3,'특수 능력');
      orbit.hits[e.id]=run.t+.65;
    }
    for(const key of Object.keys(orbit.hits))if(orbit.hits[key]<run.t)delete orbit.hits[key];
  }
  if(perk.summon&&run.t>=(run.summonAt??3)){
    const target=supportTargets(run,p,8)[0];
    if(target){
      run.summonAt=run.t+5.8;
      for(const e of run.enemies)if(gap(target,e)<1.8)hitEnemy(run,s,e,10+perk.summon*5,'특수 능력');
      run.effects.push({id:id(run),kind:'dragon',x:target.x,z:target.z,r:1.8,t:.60});
    }
  }
}
function companionStep(run,s){
  const companion=s.companion;
  if(!companion?.data.interval||run.petCd>0)return;
  const {id:kind,data,level,scale}=companion,p=run.p;
  run.petCd=data.interval;
  const power=(data.power+level-1)*scale;
  const available=run.enemies.filter(e=>e.hp>0&&gap(p,e)<data.range&&!blocked(run,p,e));
  const target=available.reduce((best,e)=>!best||gap(p,e)<gap(p,best)?e:best,null);
  if(!target)return;
  if(kind==='drone'){
    shot(run,p,direction(p,target),{speed:21,life:data.range/21+.16,r:.13,power,pierce:0,source:'펫',style:'drone'});
    return;
  }
  if(kind==='storm'){
    const struck=new Set();
    let origin=p, enemy=target;
    for(let jump=0;jump<data.jumps&&enemy;jump++){
      hitEnemy(run,s,enemy,power*(1-jump*.19),'펫');
      run.effects.push({id:id(run),kind:'pet-lightning',x:origin.x,z:origin.z,t:.25,angle:direction(origin,enemy),length:gap(origin,enemy)});
      struck.add(enemy.id);origin=enemy;
      enemy=available.find(e=>e.hp>0&&!struck.has(e.id)&&gap(origin,e)<4&&!blocked(run,origin,e));
    }
    return;
  }
  hitEnemy(run,s,target,power,'펫');
  if(data.slow){target.supportSlow=Math.max(target.supportSlow??0,data.slow);target.slow=Math.max(target.slow,1.35);}
  if(data.area){
    for(const e of run.enemies)if(e!==target&&gap(target,e)<data.area)hitEnemy(run,s,e,power*.65,'펫');
    run.effects.push({id:id(run),kind:'dragon',x:target.x,z:target.z,r:data.area,t:.5});
  } else run.effects.push({id:id(run),kind:data.slow?'guard':'slash',x:target.x,z:target.z,r:.9,t:.22});
}
export function step(profile,dt=balance.step) {
  const run = profile.active;
  if (!run || run.phase!=='fight') return false;
  const s = combatStats(profile), p=run.p;
  run.t+=dt; run.waveTime+=dt; p.cool-=dt; p.offhand-=dt; p.guardCd=Math.max(0,(p.guardCd??0)-dt); p.wind-=dt; p.hit-=dt; p.reload=Math.max(0,(p.reload??0)-dt); run.petCd-=dt;
  releaseSpawns(run);
  const expired=run.enemies.find(e=>e.type==='goblin'&&e.hp>0&&run.t>=e.escapeAt);
  if(expired){
    run.enemies=run.enemies.filter(e=>e!==expired);
    run.notices.unshift('황금 고블린이 도망쳤습니다.');
    run.notices=run.notices.slice(0,5);
  }
  steer(run,s,dt);
  offhandStep(run,s);supportAbilityStep(run,s); enemyStep(run,s,dt); physics(run,s,dt);
  if(p.hp<=0){
    if(!s.perks.revive||run.revived){finish(profile,run,false);return true;}
    run.revived=true;
    if(run.log.defense)delete run.log.defense.fatal;
    heal(run,s,s.hp*.38,'불굴');
    run.notices.unshift('불굴 · 부활');
    run.effects.push({id:id(run),kind:'guard',x:p.x,z:p.z,r:2,t:.65});
    return true;
  }
  perkStep(run,s);
  meteorStep(run,s);
  companionStep(run,s);
  if(s.dragon>=4 && run.enemies.length && run.t>=(run.dragonNext??dragonSet.interval)){
    run.dragonNext=run.t+dragonSet.interval;
    const target=run.enemies.find(e=>e.hp>0&&gap(p,e)<8);
    if(target){
      for(const e of run.enemies)if(gap(e,target)<3)hitEnemy(run,s,e,dragonSet.dragonDamage+s.fire,'세트');
      run.effects.push({id:id(run),kind:'dragon',x:target.x,z:target.z,t:.65,r:2.5});
    }
  }
  let important=Boolean(expired);
  for (const e of run.enemies) {
    if(e.type==='boss') run.log.bossHp=Math.max(0, e.hp/e.max);
    if(e.hp>0) continue;
    if(s.regen)heal(run,s,s.regen,'처치 회복');
    if(s.companion?.id==='fairy')heal(run,s,(s.companion.data.power+s.companion.level-1)*s.companion.scale*.45,'요정');
    if(s.companion?.id==='golem')
      run.p.shield=Math.max(run.p.shield??0,Math.min(s.shield+s.companion.data.power,(run.p.shield??0)+s.companion.scale*2));
    important=true; run.log.kill++; profile.kills++; recordKill(profile,e);
    run.growth.xp += bossType(e.type) ? 35 : e.elite ? 18 : 8;
    run.combo=run.t-run.lastKill<2.7 ? run.combo+1 : 1;
    if(run.combo%5===0) { profile.gold+=5; run.log.gold+=5; }
    run.lastKill=run.t;
    if (s.main) profile.mastery[s.main.kind]=(profile.mastery[s.main.kind] ?? 0)+1;
    if (profile.pet) profile.pets[profile.pet]++;
    const label = labelOf(run,e);
    if (!profile.discoveries.includes(label)) profile.discoveries.push(label);
    if(bossType(e.type)||e.bounty||e.type==='goblin'){
      reward(profile,run,s,true,e.type!=='boss');
      run.effects.push({id:id(run),kind:'blast',x:e.x,z:e.z,t:.65,r:3.3});
    } else run.drops.push({id:id(run),x:e.x,z:e.z,t:0});
    if(e.variant==='burst') run.zones.push({id:id(run),x:e.x,z:e.z,r:2.3,t:.5,started:run.t,power:14,sourceEnemy:labelOf(run,e),sourceId:e.id});
  }
  run.enemies=run.enemies.filter(e=>e.hp>0);
  run.effects=run.effects.filter(e=>(e.t-=dt)>0);
  for(const d of run.drops) {
    d.t+=dt;
    const dist=gap(p,d);
    if(dist<3.25 || d.t>1.5 || !run.enemies.length) {
      const a=direction(d,p);
      d.x+=Math.cos(a)*Math.min(dist,dt*13); d.z+=Math.sin(a)*Math.min(dist,dt*13);
    }
    if(gap(p,d)<.5) { reward(profile,run,s); d.done=true; important=true; }
  }
  run.drops=run.drops.filter(d=>!d.done);
  if(important)recordEndless(profile,run);
  offer(profile,run);
  if (run.phase!=='fight') return true;
  if(run.roomFlow && !run.enemies.length && !run.spawnQueue?.length && !run.drops.length){
    if(!run.gateOpen){
      run.gateOpen=true;
      run.shots=[];run.zones=[];
      offer(profile,run,true);
      return true;
    }
    if(gap(p,{x:0,z:front+1.2})>.85)return important;
    run.gateOpen=false;
    if(isBoss(run)&&run.mode!=='endless')finish(profile,run,true);
    else{
      run.room++;run.wave=1;populate(run);recordEndless(profile,run);
    }
    return true;
  }
  if (!run.enemies.length && !run.spawnQueue?.length && !run.drops.length) {
    run.rest+=dt;
    if(run.rest>1.15){
      if(isBoss(run) && run.mode!=='endless') finish(profile,run,true);
      else if(!isBoss(run) && run.wave<waveCount(run)){ run.wave++; populate(run); }
      else { run.room++; run.wave=1; populate(run); recordEndless(profile,run); }
      return true;
    }
  }
  return important;
}
