export const permanentAbilities = {
  STR:{label:'힘', art:'power', amount:1, unit:'', description:'공격 피해와 장비 착용 한도가 증가합니다.'},
  DEX:{label:'민첩', art:'rapid', amount:1, unit:'', description:'공격 속도, 이동 속도와 가속력이 증가합니다.'},
  VIT:{label:'체력', art:'vital', amount:1, unit:'', description:'최대 체력과 방어력이 증가합니다.'},
  PER:{label:'감각', art:'sense', amount:1, unit:'', description:'적의 공격을 더 멀리서 감지하고 더 빨리 반응합니다.'},
  LUK:{label:'행운', art:'crit', amount:1, unit:'', description:'치명타 확률과 전리품 등급 보정이 증가합니다.'},
  movement:{label:'이동 속도', art:'fleet', amount:.13, unit:'', description:'기본 이동 속도가 증가합니다.'},
  armor:{label:'방어력', art:'guard', amount:.85, unit:'', description:'물리 공격으로 받는 피해를 줄입니다.'},
  crit:{label:'치명타 확률', art:'lightning', amount:.008, unit:'%', description:'공격이 치명타로 적중할 확률이 증가합니다.'},
  range:{label:'공격 사거리', art:'range', amount:.12, unit:'', description:'주무기로 더 먼 적을 공격할 수 있습니다.'},
};
export const permanentAbilityMax = 20;
export const stagePointMax = 3;
export const abilityRank = (profile,id) => profile.permanentAbilityRanks?.[id]??0;
export const abilityBonus = (profile,id) => abilityRank(profile,id)*permanentAbilities[id].amount;
export const canRollAbility = profile => Object.keys(permanentAbilities).some(id=>abilityRank(profile,id)<permanentAbilityMax);

export function rollPermanentAbility(profile,random=Math.random){
  if(profile.active||!Number.isSafeInteger(profile.abilityPoints)||profile.abilityPoints<1)return null;
  const available=Object.keys(permanentAbilities).filter(id=>abilityRank(profile,id)<permanentAbilityMax);
  if(!available.length)return null;
  const id=available[Math.floor(random()*available.length)];
  const rank=abilityRank(profile,id)+1;
  return {
    id,
    profile:{...profile,abilityPoints:profile.abilityPoints-1,permanentAbilityRanks:{...profile.permanentAbilityRanks,[id]:rank}},
  };
}
