export const combatPerks=[
  ['rear','후방 발사','뒤쪽으로 발사체를 추가합니다.','↶'],
  ['side','좌우 발사','좌우로 보조 발사체를 발사합니다.','↔'],
  ['bounce','반사','발사체가 지형에 닿을 때 튕겨 나갑니다.','⇄'],
  ['homing','유도 공격','발사체가 가까운 적에게 방향을 틉니다.','◎'],
  ['velocity','고속 발사체','발사체 속도를 18% 높입니다.','➟'],
  ['poison','맹독','명중 피해와 지속 독 피해를 줍니다.','♧'],
  ['dark','암흑','생명력이 낮은 적에게 암흑 피해가 커집니다.','◆'],
  ['burn','화상 확산','화염에 맞은 적과 주변 적에게 지속 피해를 줍니다.','✹'],
  ['iceburst','빙결 폭발','냉기 공격이 주변 적도 느리게 만듭니다.','❆'],
  ['chain','연쇄 번개','번개 공격이 인접한 적에게 이어집니다.','ϟ'],
  ['toxic','맹독 지대','명중한 위치에 잠시 지속되는 독 지대를 만듭니다.','◌'],
  ['regen','처치 회복','적을 처치할 때 체력을 1.2 회복합니다.','✚'],
  ['remedy','회복 증폭','물약을 포함한 모든 회복량이 10% 증가합니다.','♥'],
  ['revive','불굴','치명적인 공격을 받으면 모험 중 한 번 부활합니다.','✧',1],
  ['whirl','회오리','주기적으로 주변의 적을 타격합니다.','◉'],
  ['orbit','궤도 구슬','모험가 주변을 도는 구슬이 접촉한 적을 공격합니다.','⊙'],
  ['summon','정령 소환','주기적으로 정령이 나타나 적을 공격합니다.','✦'],
];

const affinities=[
  {slime:{fire:1.35,poison:.65},archer:{dark:1.18},wolf:{ice:1.26},golem:{fire:1.30,lightning:.82}},
  {slime:{lightning:1.30},archer:{ice:.88,dark:1.24},wolf:{fire:1.16},golem:{lightning:1.45,ice:.58}},
  {slime:{poison:.55,ice:1.42},archer:{fire:.72},wolf:{lightning:1.22},golem:{dark:.69,ice:1.36}},
  {slime:{ice:.48,fire:1.44},archer:{lightning:1.20},wolf:{fire:1.39},golem:{poison:.78}},
  {slime:{fire:.49,ice:1.48},archer:{ice:1.38},wolf:{dark:1.22},golem:{fire:.44,ice:1.54}},
  {slime:{poison:.42},archer:{lightning:1.42},wolf:{fire:1.08},golem:{lightning:1.54,poison:.50}},
];
export function monsterAffinity(stage,type,region){
  return affinities[stage-1]?.[type]??region;
}
export const signatureEnemies=[
  {type:'wolf',damage:1.04,color:0x90aa6b},
  {type:'archer',damage:1.07,element:'ice',color:0xa991d9},
  {type:'slime',damage:1.14,element:'poison',color:0xa5935b},
  {type:'golem',damage:1.09,element:'ice',color:0xa4d7eb},
  {type:'archer',damage:1.13,element:'fire',color:0xee8e65},
  {type:'archer',damage:1.17,element:'lightning',color:0x62c7cc},
];

export const regionWeapons=[
  ['bow','blade','dagger'],['crossbow','wand','boomerang'],['revolver','scatter','blade'],
  ['sniper','crossbow','wand'],['machinegun','scatter','wand'],['laser','machinegun','pistol'],
];
export const eliteColors={haste:0xdfe67c,ward:0x8fa9ed,burst:0xf5ab65,ember:0xe67a51,frost:0x8dd6ef,toxic:0x8cca77,mirror:0xc0c9d7,rally:0xc797e4};
