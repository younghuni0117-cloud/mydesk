import { permanentAbilities, permanentAbilityMax } from './permanent-abilities.js';
import { abilities, gems, pets, rarity, runes, slots, stages, tactics } from './content.js';
import { newProfile, profileSchema } from './profile.js';

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const money=value=>Number.isSafeInteger(value)&&value>=0;
const number=value=>typeof value==='number'&&Number.isFinite(value);
const strings=value=>Array.isArray(value)&&value.every(v=>typeof v==='string');
const subset=(value,source)=>record(value)&&Object.entries(value).every(([id,n])=>Object.hasOwn(source,id)&&money(n));
const abilitiesById=Object.fromEntries(abilities.map(ability=>[ability.id,ability]));
const growth=value=>record(value)&&Number.isSafeInteger(value.level)&&value.level>=1&&number(value.xp)&&value.xp>=0&&subset(value.picks,abilitiesById);
const socket=value=>record(value)&&((value.type==='gems'&&Object.hasOwn(gems,value.id))||(value.type==='runes'&&Object.hasOwn(runes,value.id)));
const validItem=item=>record(item)&&typeof item.id==='string'&&item.id.length>0&&typeof item.name==='string'
  &&Object.hasOwn(slots,item.slot)&&typeof item.kind==='string'&&money(item.grade)&&item.grade<rarity.length
  &&['power','armor','weight','str','tier','capacity'].every(key=>number(item[key])&&item[key]>=0)
  &&Array.isArray(item.sockets)&&item.sockets.length<=item.capacity&&item.sockets.every(socket);
const validLog=log=>record(log)&&record(log.in)&&record(log.out)&&strings(log.loot);
const modes=['story','farm','hard','endless'];
const phases=['fight','ability','path','event'];

function validBattle(run){
  return record(run)&&typeof run.id==='string'&&Number.isInteger(run.stage)&&stages[run.stage-1]&&modes.includes(run.mode)
    &&Number.isSafeInteger(run.room)&&run.room>=1&&number(run.t)&&run.t>=0&&number(run.seed)&&number(run.seq)
    &&phases.includes(run.phase)&&strings(run.choices)
    &&(run.phase!=='ability'||run.choices.every(id=>Object.hasOwn(abilitiesById,id)))
    &&growth(run.growth)&&record(run.p)&&['x','z','vx','vz','hp'].every(key=>number(run.p[key]))
    &&['enemies','shots','zones','drops','effects'].every(key=>Array.isArray(run[key])&&run[key].every(record))
    &&(run.spawnQueue===undefined||(Array.isArray(run.spawnQueue)&&run.spawnQueue.every((entry,index,queue)=>
      record(entry)&&['slime','archer','wolf','golem','healer','boss'].includes(entry.type)
      &&number(entry.at)&&entry.at>=0&&(index===0||entry.at>=queue[index-1].at)
      &&number(entry.x)&&number(entry.z)&&typeof entry.elite==='boolean')))
    &&strings(run.notices)&&validLog(run.log);
}

export function validateSave(data){
  if(!record(data))return {state:'invalid'};
  if(Number.isInteger(data.schema)&&data.schema!==profileSchema)return {state:'incompatible'};
  if(data.schema!==profileSchema)return {state:'invalid'};
  const defaults=newProfile();
  const profile={
    ...defaults,...data,
    settings:record(data.settings)?{...defaults.settings,...data.settings}:data.settings===undefined?defaults.settings:null,
  };
  if(!['gold','material','xp','kills','best','abilityPoints'].every(key=>money(profile[key]))||!Number.isSafeInteger(profile.unlocked)
    ||!stages[profile.unlocked-1]||!Array.isArray(profile.cleared)||!profile.cleared.every(value=>Number.isInteger(value)&&stages[value-1])
    ||!Array.isArray(data.loot)||!profile.loot.every(validItem)||!record(data.gear)||!growth(data.growth)
    ||!subset(profile.permanentAbilityRanks,permanentAbilities)||Object.values(profile.permanentAbilityRanks).some(rank=>rank>permanentAbilityMax)
    ||!record(profile.settings)||!record(profile.presets)||!record(profile.mastery)||!strings(profile.discoveries)
    ||!subset(profile.gems,gems)||!subset(profile.runes,runes)||!subset(profile.pets,pets)
    ||(profile.pet!==null&&!Object.hasOwn(profile.pets,profile.pet))
    ||!Object.hasOwn(tactics,profile.tactic)||(profile.active!==null&&!validBattle(profile.active))
    ||(profile.result!==null&&(!record(profile.result)||!validLog(profile.result.log)||(profile.result.abilityPoints!==undefined&&!money(profile.result.abilityPoints)))))return {state:'invalid'};
  const inventory=new Map(profile.loot.map(item=>[item.id,item.slot]));
  if(inventory.size!==profile.loot.length||!Object.hasOwn(profile.gear,'weapon')
    ||Object.entries(profile.gear).some(([slot,id])=>!Object.hasOwn(slots,slot)||inventory.get(id)!==slot))return {state:'invalid'};
  return {state:'ready',profile};
}

export function parseSave(raw){
  if(raw===null)return {state:'empty'};
  try{return validateSave(JSON.parse(raw));}catch{return {state:'invalid'};}
}

export function createLocalSave(storage,key,{clock=Date.now,interval=25000}={}){
  const backupKey=key+':backup';
  let lastCheckpoint=null,current=null;
  function load(){
    try {
      const raw=storage.getItem(key);
      const backup=storage.getItem(backupKey);
      current={...parseSave(raw),raw,backup:parseSave(backup).state==='ready'?backup:null};
      return current;
    } catch {return current={state:'unavailable',raw:null,backup:null};}
  }
  function save(profile,{checkpoint=false}={}){
    try {
      current??=load();
      if(!['ready','empty'].includes(current.state)||storage.getItem(key)!==current.raw)return false;
      const raw=JSON.stringify(profile);
      storage.setItem(key,raw);
      current={state:'ready',raw};
      const now=clock();
      if(checkpoint||lastCheckpoint===null||now-lastCheckpoint>=interval){
        try {storage.setItem(backupKey,raw);lastCheckpoint=now;}catch { /* The primary copy is already stored. */ }
      }
      return true;
    } catch {return false;}
  }
  function restore(expected){
    try{
      if(parseSave(expected).state!=='invalid'||storage.getItem(key)!==expected)return false;
      const backup=storage.getItem(backupKey);
      if(parseSave(backup).state!=='ready')return false;
      // Preserve the damaged original before replacing the primary record.
      if(expected!==null)storage.setItem(key+':recovery',expected);
      storage.setItem(key,backup);
      return true;
    } catch {return false;}
  }
  return {load,save,restore};
}
