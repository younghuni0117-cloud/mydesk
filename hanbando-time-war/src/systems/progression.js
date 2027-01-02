import {byId} from '../core/data.js';
export function upgradeCost(def,level,weapon=null){const base=weapon?weapon.upgradeBase*def.baseCost:def.baseCost;return Math.ceil(base*Math.pow(def.scale,level)/5)*5}
export function characterStats(save){const l=save.characterLevels;return {maxHp:100+(l.vitality||0)*15,armor:l.armor||0,pace:1+(l.pace||0)*.06,evasion:Math.min(.3,(l.evasion||0)*.02),reward:1+(l.wisdom||0)*.08}}
export function weaponStats(weapon,save){const l=save.weaponLevels[weapon.id]||{};return {...weapon,damage:weapon.damage*(1+(l.damage||0)*.12),interval:weapon.interval*Math.pow(.95,l.rate||0),speed:weapon.speed*(1+(l.velocity||0)*.07),pierce:weapon.pierce+(l.pierce||0),crit:weapon.crit+(l.critical||0)*.02}}
export function purchase(save,data,kind,id,weaponId){const def=byId(data.upgrades[kind],id);if(!def)return false;const weapon=kind==='weapon'?byId(data.weapons,weaponId):null;if(kind==='weapon'&&(!weapon||!save.ownedWeapons.includes(weaponId)))return false;const levels=kind==='weapon'?(save.weaponLevels[weaponId]??={}):save.characterLevels;const level=levels[id]||0;if(level>=def.maxLevel)return false;const cost=upgradeCost(def,level,weapon);if(save.points<cost)return false;save.points-=cost;levels[id]=level+1;return true}
export function completeMission(save,data,mission,stats,success){
 const prior=save.best[mission.id]||{};
 save.best[mission.id]={distance:Math.max(prior.distance||0,Math.floor(stats.distance)),kills:Math.max(prior.kills||0,stats.kills),completed:success||prior.completed||false};
 if(!success)return {newWeapons:[],chapterComplete:false};
 if(!save.completed.includes(mission.id))save.completed.push(mission.id);
 const chapter=byId(data.chapters,mission.chapterId);
 const next=data.missions.find(row=>row.chapterId===mission.chapterId&&row.number===mission.number+1);
 if(next&&!save.unlocked.includes(next.id))save.unlocked.push(next.id);
 save.currentMission=next?.id||mission.id;
 const newWeapons=[];
 for(const weapon of data.weapons)if(weapon.eraId===chapter.eraId&&weapon.unlockMission===mission.number+1&&!save.ownedWeapons.includes(weapon.id)){
  save.ownedWeapons.push(weapon.id);newWeapons.push(weapon);
 }
 const chapterComplete=chapter.missionIds.length>0&&chapter.missionIds.every(id=>save.completed.includes(id));
 if(chapterComplete){
  save.completedChapters??=[];
  if(!save.completedChapters.includes(chapter.id)){save.completedChapters.push(chapter.id);save.points+=chapter.completionReward}
  save.chapterUnlocked=true;
  const nextChapter=byId(data.chapters,chapter.nextChapterId);
  const first=nextChapter&&data.missions.find(row=>row.chapterId===nextChapter.id&&row.number===1);
  if(first){if(!save.unlocked.includes(first.id))save.unlocked.push(first.id);save.currentMission=first.id}
 }
 return {newWeapons,chapterComplete};
}
