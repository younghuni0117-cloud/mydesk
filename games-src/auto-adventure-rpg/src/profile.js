import { abilityBonus } from './permanent-abilities.js';
import { regionWeapons } from './combat-content.js';
import { bossRelics, elementLabels, infusionRules, itemSpecial, specialGear } from './special-gear.js';
import { journal } from './journal.js';
import { awakenings, balance, dragonSet, elements, gems, offhands, petEvolution, pets, rangeUpgrade, rarity, runes, slots, supportAbilityRules, supportAwakenings, weapons, words } from './content.js';

export const freshGrowth = () => ({ level:1, xp:0, picks:{} });
export const permanentLevel = profile => Math.floor(Math.sqrt(profile.xp / 65)) + 1;
export const xpTarget = level => balance.xp + (level - 1) * 11;
const starter = [
  { id:'starter-bow', name:'낡은 나무 활', slot:'weapon', kind:'bow', grade:0, power:10, armor:0, weight:2, str:2, tier:0, sockets:[], capacity:0 },
  { id:'starter-cloth', name:'낡은 천옷', slot:'armor', kind:'cloth', grade:0, power:0, armor:1, weight:1, str:1, tier:0, sockets:[], capacity:0 },
];
export const profileSchema=1;
export function newProfile() {
  return {
    schema:profileSchema, xp:0, gold:0, material:0, abilityPoints:0, permanentAbilityRanks:{}, loot:structuredClone(starter), gear:{weapon:'starter-bow',armor:'starter-cloth'},
    unlocked:1, cleared:[], growth:freshGrowth(), tactic:'균형형', active:null, result:null, mastery:{},
    gems:{}, runes:{}, pets:{}, pet:null, discoveries:[], kills:0, best:0, settings:{damage:true,quality:'auto',sound:true}, presets:{},
  };
}
export function getWord(item) {
  return words.find(word => word.slots.includes(item.slot) && item.capacity === word.order.length
    && item.sockets.length === word.order.length && word.order.every((id,i) => item.sockets[i]?.type === 'runes' && item.sockets[i].id === id));
}
export function stats(profile, growth = profile.growth, gear = profile.gear) {
  const level = permanentLevel(profile) - 1;
  const basic = { STR:4 + level, DEX:4 + level, INT:3 + level, VIT:5 + level * 2, PER:3 + level, LUK:2 + level };
  for(const id of ['STR','DEX','VIT','PER','LUK'])basic[id]+=abilityBonus(profile,id);
  const items = Object.values(gear).map(id => profile.loot.find(item => item.id === id)).filter(Boolean);
  const main = items.find(item => item.slot === 'weapon');
  const offhand=items.find(item=>item.slot==='offhand');
  const weight = items.reduce((sum,item) => sum + item.weight,0);
  const maxWeight = 6 + basic.STR * 1.6;
  const burden = Math.min(.44, weight / maxWeight * .43);
  const rank = id => growth.picks[id] ?? 0;
  const baseWeapon = weapons[main?.kind] ?? weapons.bow;
  const rangeRank = Math.min(rangeUpgrade.max,rank('range'));
  const weapon = {...baseWeapon,range:(baseWeapon.range+abilityBonus(profile,'range'))*(1+rangeRank*rangeUpgrade.perRank)};
  const add = {};
  const bonus = (key,value) => { add[key] = (add[key] ?? 0) + value; };
  for (const item of items) {
    bonus('power', item.power + (item.power ? item.tier * 2 : 0));
    bonus('armor', item.armor + (item.armor ? item.tier : 0));
    if (item.affix&&!item.unidentified) bonus(item.affix.stat,item.affix.value);
    if (item.awakened) bonus('fire',5);
    const special=item.unidentified?null:itemSpecial(item);
    for(const [key,value] of Object.entries(special?.stats??{}))bonus(key,value);
    if(item.element)bonus(item.slot==='weapon'?item.element:item.element+'Res',item.slot==='weapon'?infusionRules.damage:infusionRules.resistance);
    for (const socket of item.sockets) {
      const entry = (socket.type === 'gems' ? gems : runes)[socket.id];
      if (!entry) continue;
      if (socket.type === 'gems') {
        const [,effects,rank] = entry;
        const region = ['weapon','offhand'].includes(item.slot) ? 0 : ['ring','amulet'].includes(item.slot) ? 2 : 1;
        const [key,value] = effects[region];
        bonus(key,value*(1+(rank-1)*.7));
      } else bonus(entry[1],entry[2]);
    }
    for (const [key,value] of Object.entries(getWord(item)?.bonus ?? {})) bonus(key,value*(special?.wordBoost??1));
  }
  const dragon=items.filter(item=>item.set==='dragon').length;
  if(dragon>=2) bonus('fire',dragonSet.damage);
  if(dragon>=5) bonus('shield',dragonSet.finalShield);
  const eligible=recipe=>recipe&&Object.entries(recipe.need).every(([id,level])=>rank(id)>=level)?recipe:null;
  const awakening=eligible(awakenings[main?.kind]);
  const supportAwakening=eligible(supportAwakenings[offhand?.kind]);
  return {
    ...basic, dragon, LUK:basic.LUK+(add.LUK??0), weight, maxWeight, burden, weapon, main, armorKind:items.find(item=>item.slot==='armor')?.kind, awakening, supportAwakening, awakened:Boolean(awakening||supportAwakening),
    damage:(4 + basic.STR * 1.05 + (add.power ?? weapon.power) + Math.floor((profile.mastery[main?.kind] ?? 0)/45)) * (1 + rank('power') * .24),
    hp:Math.max(25,65 + basic.VIT * 11 + rank('vital') * 22 + rank('guard') * 8 + (add.hp ?? 0)),
    armor:1 + abilityBonus(profile,'armor') + basic.VIT * .35 + rank('guard') * 4 + (add.armor ?? 0),
    interval:weapon.interval / Math.min(3, 1 + basic.DEX * .014 + rank('rapid') * .18 + (add.rapid ?? 0)),
    movement:Math.max(.8,(balance.baseMovement + abilityBonus(profile,'movement') + basic.DEX * .11 + rank('fleet') * .55 + (add.movement ?? 0)) * (1 - burden)),
    acceleration:(9 + basic.DEX * .65 + rank('fleet') * 1.8 + (add.acceleration??0)) * (1 - burden),
    reaction:Math.max(.08,.37 - basic.PER * .024 - rank('sense') * .052) + burden * .23,
    detection:4.3 + basic.PER * .51 + rank('sense') * 1.45,
    shots:weapon.shots + rank('multi'), pierce:(weapon.pierce ?? 0) + rank('pierce')+(awakening?.pierce??0)+(add.pierce??0),
    fire:rank('fire') * 4 + (add.fire ?? 0) + (awakening?.fire??0),
    frost:Math.min(.65, rank('frost') * .11 + (add.frost ?? 0)),
    leech:Math.min(.35,rank('leech') * .05 + (add.leech ?? 0)),
    crit:Math.min(.65,.04 + basic.LUK * .012 + abilityBonus(profile,'crit') + rank('crit') * .09 + (weapon.crit??0)),
    critDamage:1.7+(add.critDamage??0), regen:(add.regen??0)+rank('regen')*1.2, shield:(add.shield??0)+rank('barrier')*supportAbilityRules.barrierSize+(supportAwakening?.shield??0),
    reduction:Math.min(.35,add.reduction??0), curseRes:Math.min(.85,add.curseRes??0),
    penetration:Math.min(.80,add.penetration??0), bossDamage:1+(add.bossDamage??0),
    poison:(add.poison??0)+rank('poison')*3,dark:(add.dark??0)+rank('dark')*4,
    perks:growth.picks,
    projectileSpeed:weapon.speed*(1+rank('velocity')*.18),
    healBoost:1+rank('remedy')*.10,
    ice:(add.ice??0)+(awakening?.ice??0),
    lightning:(add.lightning??0)+rank('lightning')*3+(awakening?.lightning??0),
    explosion:(rank('explosion')?1.1+rank('explosion')*.22:0)+(awakening?.blast??0),
    meteorRank:rank('meteor'),counterRank:rank('counter'),turretRank:rank('turret'),
    res:Object.fromEntries(elements.map(e=>[e,Math.min(.75,(add[e+'Res']??0)+(add.allRes??0))])),
    offhand, support:offhands[offhand?.kind],
    companion:profile.pet&&pets[profile.pet]?{id:profile.pet, data:pets[profile.pet][2],level:petLevel(profile,profile.pet),
      scale:profile.evolvedPets?.[profile.pet]?petEvolution.multiplier:1}:null,
  };
}
const combatCache=new WeakMap();
export function combatStats(profile){
  const run=profile.active;
  if(!run)return stats(profile);
  const previous=combatCache.get(run);
  const level=permanentLevel(profile);
  const pet=profile.pet, companionLevel=pet?petLevel(profile,pet):0;
  const mastery=Math.floor((profile.mastery[previous?.value.main?.kind]??0)/45);
  const picks=run.growth.picks;
  if(previous&&previous.profile===profile&&previous.level===level&&previous.pet===pet
    &&previous.companionLevel===companionLevel&&previous.mastery===mastery&&previous.picks===picks
    &&previous.gear===profile.gear&&previous.loot===profile.loot)return previous.value;
  const value=stats(profile,run.growth);
  combatCache.set(run,{
    profile,level,pet,companionLevel,picks,value,
    mastery:Math.floor((profile.mastery[value.main?.kind]??0)/45),gear:profile.gear,loot:profile.loot,
  });
  return value;
}
const armorTypes = [
  ['cloth','천옷',1], ['leather','가죽 갑옷',2], ['chain','사슬 갑옷',4],
  ['iron','철제 갑옷',6], ['magic','마법 갑옷',3], ['mech','기계 갑옷',5],
];
export function rollItem(rng, id, stage, luck, boss = false, requestedSlot, targetGrade) {
  const random = list => list[Math.floor(rng() * list.length)];
  let chance = Math.min(.99999, rng() + Math.min(.21,(stage-1)*.015 + luck*.002 + (boss?.08:0)));
  const grade = balance.weights.findIndex((weight) => (chance -= weight) < 0);
  const relic=boss?bossRelics[stage-1]:null;
  const slot = relic?.slot ?? requestedSlot ?? random(['weapon','weapon','weapon','armor','armor','head','gloves','boots','belt','amulet','ring',...(stage > 1 ? ['offhand','offhand'] : [])]);
  const [kind, base, weight] = relic?.kind
    ? [relic.kind,relic.name,(weapons[relic.kind]??offhands[relic.kind])?.weight??3]
    : slot === 'weapon'
    ? random((stage>=2&&targetGrade==null&&rng()<.48?regionWeapons[stage-1]:Object.keys(weapons)).map(key=>[key,weapons[key].name,weapons[key].weight]))
    : slot === 'armor' ? random(armorTypes)
    : slot === 'offhand' ? random(Object.entries(offhands).map(([key,value])=>[key,value.name,value.weight]))
    : [slot,slots[slot],1];
  const quality=targetGrade??Math.max(relic?3:0,grade);
  const set = !relic && quality>=3 && dragonSet.slots.includes(slot) && rng()<.17 ? 'dragon' : null;
  const item={
    id, slot, kind, set, name:relic?.name??(set?'용의 '+base:base), grade:quality, boss,
    power:slot === 'weapon' ? Math.round(weapons[kind].power * (.85 + rng() * .40) + stage + quality * 1.7) : 0,
    armor:slot === 'weapon' ? 0 : Math.round(weight * .7 + rng() * 2 + stage * .42 + quality * .65),
    weight:Math.round((weight * (.85 + rng() * .3)) * 10) / 10,
    str:Math.ceil(weight * .85 + stage * .29), tier:0, sockets:[],
    capacity:Math.min(3, Math.floor(rng()*(quality + 2))),
    affix:quality > 0 ? {stat:random(['armor','power','hp']),value:1 + quality + Math.floor(rng()*4)} : null,
  };
  if(relic)item.relic=relic.id;
  else if(targetGrade==null&&stage>=2&&quality>=3){
    if(rng()<.24)item.unidentified=true;
    if(!set&&rng()<.18){
      const candidates=['cursed','mutated',...(['weapon','offhand','armor','head'].includes(slot)?['runic']:[])];
      item.special=random(candidates);
      item.name=specialGear[item.special].name+' '+item.name;
      if(item.special==='runic')item.capacity=3;
    }
  }
  return item;
}
export function equip(profile, item) {
  if (profile.active || !item || item.unidentified || !profile.loot.includes(item) || (item.slot === 'offhand' && profile.unlocked < 2)) return false;
  const gear = { ...profile.gear, [item.slot]:item.id };
  const next = stats(profile, profile.growth, gear);
  if (next.STR < item.str || next.weight > next.maxWeight) return false;
  profile.gear = gear;
  if(next.dragon>=5)journal(profile).dragon=true;
  return true;
}
export const craftCost = {gold:45,material:5};
export function craftItem(profile,slot) {
  if(profile.active || !Object.hasOwn(slots,slot) || (slot==='offhand'&&profile.unlocked<2)
    || profile.gold<craftCost.gold || profile.material<craftCost.material) return false;
  const item=rollItem(Math.random,crypto.randomUUID(),profile.unlocked,stats(profile).LUK,false,slot);
  profile.gold-=craftCost.gold;
  profile.material-=craftCost.material;
  profile.loot.push(item);
  const data=journal(profile); data.highestDrop=Math.max(data.highestDrop,item.grade);
  if(!profile.discoveries.includes(item.name))profile.discoveries.push(item.name);
  return item;
}
export function mergeGems(profile,id) {
  const next = Object.hasOwn(gems,id) && gems[id][3];
  if (profile.active || !next || (profile.gems[id]??0)<3) return false;
  profile.gems[id]-=3;
  profile.gems[next]=(profile.gems[next]??0)+1;
  if(!profile.discoveries.includes(gems[next][0]))profile.discoveries.push(gems[next][0]);
  return true;
}
export function canSalvage(profile,item){
  return !item.lock&&!item.favorite&&!Object.values(profile.gear).includes(item.id);
}
function releaseSockets(profile,item){
  for(const {type,id} of item.sockets)profile[type][id]=(profile[type][id]??0)+1;
}
export const identifyCost=item=>10+item.grade*4;
export function identifyItem(profile,item){
  if(profile.active||!profile.loot.includes(item)||!item.unidentified||profile.gold<identifyCost(item))return false;
  profile.gold-=identifyCost(item);
  delete item.unidentified;
  return true;
}
export function fusionPlan(profile,ids){
  const error=reason=>({reason});
  if(profile.active)return error('전투가 끝난 뒤 장비를 합성할 수 있습니다.');
  const unique=new Set(ids);
  if(unique.size!==3)return error('같은 부위와 등급의 장비 3개를 선택하세요.');
  const items=profile.loot.filter(item=>unique.has(item.id));
  const [first]=items;
  if(items.length!==3||items.some(item=>!canSalvage(profile,item)))return error('장착·잠금·즐겨찾기 장비는 재료로 사용할 수 없습니다.');
  if(items.some(item=>item.tier>0||item.awakened))return error('강화 또는 각성 장비는 재료로 사용할 수 없습니다.');
  if(items.some(item=>item.unidentified))return error('미감정 장비를 먼저 감정하세요.');
  if(items.some(item=>item.slot!==first.slot||item.grade!==first.grade))return error('합성 재료는 모두 같은 부위와 등급이어야 합니다.');
  if(first.grade>=rarity.length-1)return error('신화 등급은 최고 등급입니다.');
  const gold=20+first.grade*10;
  if(profile.gold<gold)return error('합성에 골드 '+gold+'가 필요합니다.');
  return {items,slot:first.slot,grade:first.grade+1,gold};
}
export function fuseItems(profile,ids){
  const plan=fusionPlan(profile,ids);
  if(plan.reason)return null;
  const item=rollItem(Math.random,crypto.randomUUID(),profile.unlocked,stats(profile).LUK,false,plan.slot,plan.grade);
  const consumed=new Set(plan.items);
  for(const source of consumed)releaseSockets(profile,source);
  profile.loot=profile.loot.filter(source=>!consumed.has(source));
  profile.loot.push(item);
  profile.gold-=plan.gold;
  const data=journal(profile);data.highestDrop=Math.max(data.highestDrop,item.grade);
  if(!profile.discoveries.includes(item.name))profile.discoveries.push(item.name);
  return item;
}
export function salvageItems(profile,ids){
  if(profile.active)return 0;
  const wanted=new Set(ids);
  let count=0;
  profile.loot=profile.loot.filter(item=>{
    if(!wanted.has(item.id)||!canSalvage(profile,item))return true;
    releaseSockets(profile,item);
    profile.material+=1+item.grade;
    count++;
    return false;
  });
  return count;
}
export function receiveDrop(profile,item,allowSalvage=true){
  const limit=profile.settings.autoSalvage;
  const material=1+item.grade;
  if(allowSalvage&&Number.isInteger(limit)&&limit>=0&&limit<=2&&item.grade<=limit&&!item.boss&&!item.set&&!item.sockets.length&&canSalvage(profile,item)){
    profile.material+=material;
    return {material};
  }
  profile.loot.push(item);
  return {material:0};
}
export function workshop(profile, item, action, args = {}) {
  if (profile.active || !profile.loot.includes(item) || (item.unidentified && action!=='break')) return false;
  const cost = [18 + item.tier * 11, 1 + item.tier];
  if(action==='infuse'&&Object.hasOwn(elementLabels,args.element)&&item.element!==args.element
    &&profile.gold>=infusionRules.gold&&profile.material>=infusionRules.material){
    profile.gold-=infusionRules.gold;
    profile.material-=infusionRules.material;
    item.element=args.element;
    return true;
  }
  if (action === 'upgrade' && item.tier < 8 && profile.gold >= cost[0] && profile.material >= cost[1]) {
    profile.gold -= cost[0]; profile.material -= cost[1]; item.tier += 1; return true;
  }
  if (action === 'transfer' && args.from !== item && profile.loot.includes(args.from) && args.from.slot === item.slot && args.from.tier > item.tier && profile.gold >= 25) {
    profile.gold -= 25; item.tier = args.from.tier; args.from.tier = 0; return true;
  }
  if(action==='reroll' && item.affix && profile.gold>=30 && profile.material>=2){
    const types=['armor','power','hp'].filter(stat=>stat!==item.affix.stat);
    profile.gold-=30;profile.material-=2;
    item.affix={stat:types[Math.floor(Math.random()*types.length)],value:1+item.grade+Math.floor(Math.random()*4)};
    return true;
  }
  if(action==='break')return salvageItems(profile,[item.id])===1;
  if (action === 'socket' && ['gems','runes'].includes(args.type) && (profile[args.type][args.id] ?? 0) > 0 && item.sockets.length < item.capacity) {
    profile[args.type][args.id]--; item.sockets.push({type:args.type,id:args.id});
    const word = getWord(item);
    if (word && !profile.discoveries.includes(word.name)) profile.discoveries.push(word.name);
    return true;
  }
  if (action === 'extract' && item.sockets.length) {
    const index=args.index ?? item.sockets.length-1;
    if(!Number.isInteger(index)||index<0||index>=item.sockets.length)return false;
    const [entry] = item.sockets.splice(index,1); profile[entry.type][entry.id] = (profile[entry.type][entry.id] ?? 0) + 1; return true;
  }
  if (action === 'drill' && item.capacity < 3 && profile.material >= 4) {
    profile.material -= 4; item.capacity++; return true;
  }
  if (action === 'awaken' && item.tier >= 5 && !item.awakened && profile.material >= 12) {
    item.awakened = true; journal(profile).awakened=true; profile.material -= 12; return true;
  }
  return false;
}
export function choosePet(profile, id) {
  if (profile.active || (id && (!pets[id] || !Object.hasOwn(profile.pets,id)))) return false;
  profile.pet = id;
  return true;
}

export function petLevel(profile,id){
  return 1+Math.floor(Math.sqrt((profile.pets[id]??0)/20));
}
export function evolvePet(profile,id){
  if(profile.active||!Object.hasOwn(pets,id)||!Object.hasOwn(profile.pets,id)
    || profile.evolvedPets?.[id]||petLevel(profile,id)<petEvolution.level
    || profile.gold<petEvolution.gold||profile.material<petEvolution.material)return false;
  profile.gold-=petEvolution.gold;profile.material-=petEvolution.material;
  (profile.evolvedPets??={})[id]=true;
  const name=pets[id][0]+' 진화';
  if(!profile.discoveries.includes(name))profile.discoveries.push(name);
  return true;
}
