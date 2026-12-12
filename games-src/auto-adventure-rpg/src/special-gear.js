export const elementLabels={fire:'화염',ice:'냉기',lightning:'번개',poison:'독',dark:'암흑'};
export const infusionRules={gold:36,material:3,damage:5,resistance:.08};

export const bossRelics=[
  {id:'forest',name:'숲심장 펜던트',slot:'amulet',description:'체력 +18 · 체력 재생 +0.45',stats:{hp:18,regen:.45}},
  {id:'crystal',name:'수정 핵 석궁',slot:'weapon',kind:'crossbow',description:'냉기 피해 +7 · 관통 +1',stats:{ice:7,pierce:1}},
  {id:'sand',name:'왕릉의 인장',slot:'ring',description:'독 피해 +5 · 독 저항 +14%',stats:{poison:5,poisonRes:.14}},
  {id:'frost',name:'빙룡 비늘 갑옷',slot:'armor',kind:'magic',description:'보호막 +24 · 냉기 저항 +14%',stats:{shield:24,iceRes:.14}},
  {id:'ember',name:'잿불 심장 마법봉',slot:'weapon',kind:'wand',description:'화염 피해 +10 · 화염 저항 +10%',stats:{fire:10,fireRes:.10}},
  {id:'machine',name:'제로 코어',slot:'offhand',kind:'drone',description:'번개 피해 +9 · 방어력 +5',stats:{lightning:9,armor:5}},
];
export const specialGear={
  cursed:{name:'저주받은',description:'공격 피해 +12 · 최대 체력 −22 · 이동 속도 −0.32',stats:{power:12,hp:-22,movement:-.32}},
  mutated:{name:'변이',description:'치명타 피해 배율 +0.20 · 가속력 +1.5',stats:{critDamage:.20,acceleration:1.5}},
  runic:{name:'룬 각인',description:'소켓 3개 · 룬워드 수치 효과 25% 강화',wordBoost:1.25},
};
export function itemSpecial(item){
  return bossRelics.find(relic=>relic.id===item.relic)??specialGear[item.special];
}
