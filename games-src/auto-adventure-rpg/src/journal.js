import { stages, words } from './content.js';

export const bounties = [
  ['이끼투성이 파수꾼','golem'], ['수정 사냥꾼','wolf'],
  ['왕릉의 맹독 전갈','slime'], ['서리의 추적자','wolf'],
  ['잿불의 집행자','archer'], ['탈주한 중장갑 병기','golem'],
].map(([name,type],index)=>({id:'bounty-'+(index+1),name,type,stage:index+1}));

export function journal(profile){
  return profile.journal ??= {claimed:{},bounties:{},elite:0,highestDrop:0,clearStreak:0,bestClearStreak:0,awakened:false,dragon:false};
}

export function recordKill(profile,enemy){
  if(!enemy.elite&&!enemy.bounty)return;
  const data=journal(profile);
  if(enemy.elite)data.elite++;
  if(enemy.bounty)data.bounties[enemy.bounty]=(data.bounties[enemy.bounty]??0)+1;
}

export function recordClear(profile,won){
  const data=journal(profile);
  data.clearStreak=won?data.clearStreak+1:0;
  data.bestClearStreak=Math.max(data.bestClearStreak,data.clearStreak);
}

const achievements = [
  {id:'first-boss',name:'첫 번째 수호자',description:'정규 스테이지 보스 최초 처치',goal:1,value:p=>p.cleared.length,gold:75,material:3},
  {id:'campaign',name:'여섯 지역의 모험가',description:'정규 스테이지 6개 클리어',goal:6,value:p=>p.cleared.length,gold:320,material:15},
  {id:'kills',name:'베테랑 모험가',description:'몬스터 누적 처치',goal:150,value:p=>p.kills,gold:120,material:5},
  {id:'elite',name:'정예 사냥꾼',description:'엘리트 누적 처치',goal:15,value:(_,j)=>j.elite,gold:150,material:6},
  ...[[3,'희귀'],[5,'전설'],[6,'신화']].map(([rank,name])=>({
    id:'drop-'+rank,name:name+' 전리품',description:name+' 등급 이상의 장비 획득',goal:1,
    value:(p,j)=>Number(j.highestDrop>=rank||p.loot.some(item=>item.grade>=rank)),gold:rank*30,material:rank,
  })),
  {id:'word',name:'룬의 언어',description:'룬워드 발견',goal:1,value:p=>Number(words.some(word=>p.discoveries.includes(word.name))),gold:95,material:5},
  {id:'dragon',name:'용의 갑주',description:'드래곤 세트 5부위 동시 착용',goal:1,value:(_,j)=>Number(j.dragon),gold:230,material:10},
  {id:'awaken',name:'잠든 힘',description:'영구 장비 각성 또는 전투 무기 각성',goal:1,value:(p,j)=>Number(j.awakened||p.loot.some(item=>item.awakened)),gold:140,material:6},
  {id:'pets',name:'함께하는 모험',description:'동료 수집',goal:3,value:p=>Object.keys(p.pets).length,gold:150,material:6},
  {id:'streak',name:'멈추지 않는 모험',description:'정규 스테이지 연속 클리어',goal:3,value:(_,j)=>j.bestClearStreak,gold:180,material:8},
  {id:'endless',name:'무한의 경계',description:'무한 모험 10구역 도달',goal:10,value:p=>p.best,gold:240,material:10},
];
const missions=bounties.map(target=>({
  id:target.id,name:target.name,description:stages[target.stage-1].name+' · 5구역의 현상금 몬스터 처치',
  group:'bounty',goal:1,value:(_,j)=>j.bounties[target.id]??0,stage:target.stage,gold:55+target.stage*15,material:2+target.stage,
}));

export function journalEntries(profile, group){
  const data=journal(profile);
  return (group==='bounty'?missions:achievements).map(entry=>entryState(profile,data,entry));
}
function entryState(profile,data,{value,...entry}){
  const progress=Math.min(entry.goal,value(profile,data));
  return {...entry,progress,claimed:Boolean(data.claimed[entry.id]),locked:entry.stage>profile.unlocked};
}
export function claimJournalReward(profile,id){
  if(profile.active)return false;
  const entry=[...achievements,...missions].find(e=>e.id===id);
  if(!entry)return false;
  const data=journal(profile);
  const {progress,goal,claimed,locked}=entryState(profile,data,entry);
  if(claimed||locked||progress<goal)return false;
  data.claimed[id]=true;
  profile.gold+=entry.gold;
  profile.material+=entry.material;
  return true;
}
