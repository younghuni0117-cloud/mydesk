import { combatPerks } from './combat-content.js';
export { game } from './game-meta.js';

export const stages = [
  ['초록 숲', '거대 숲의 수호자', 0x25493b, 0x142b24],
  ['수정 동굴', '거대 수정 골렘', 0x45456a, 0x212139],
  ['잊혀진 사막', '사막의 수호신', 0x856044, 0x433027],
  ['얼어붙은 설원', '거대 빙룡', 0x547484, 0x243b50],
  ['화염 지대', '화염 드래곤', 0x713c35, 0x351e22],
  ['기계 도시', '초거대 기계 병기', 0x4f5760, 0x292f3c],
].map(([name, boss, ground, dark], i) => ({ name, boss, ground, dark, level: i + 1 }));
export const tactics = {
  '공격형': [0.58, 0.78], '균형형': [0.75, 1], '생존형': [0.86, 1.25], '저격형': [0.97, 1.12], '수집형': [0.70, 1.18],
};
export const weapons = {
  bow: { name: '나무 활', power: 10, range: 8, interval: 0.8, speed: 16, weight: 2, motion: 0.55, shots: 1 },
  crossbow: { name: '석궁', power: 19, range: 9, interval: 1.35, speed: 22, weight: 4, motion: 0.45, shots: 1, pierce: 1 },
  pistol: { name: '권총', power: 8, range: 7, interval: 0.43, speed: 30, weight: 3, motion: 1, shots: 1 },
  blade: { name: '검', power: 19, range: 2.75, interval: 0.58, speed: 25, weight: 5, motion: 0.86, shots: 1 },
  wand: { name: '마법봉', power: 12, range: 7, interval: 0.92, speed: 12, weight: 2, motion: 0.8, shots: 1, burst: 1.75 },
  scatter: { name: '산탄총', power: 8, range: 5, interval: 1.20, speed: 22, weight: 6, motion: 0.5, shots: 3 },
  revolver: {name:'리볼버',power:15,range:7.8,interval:.52,speed:31,weight:3.4,motion:1,shots:1,crit:.16,magazine:6,reload:1.18},
  machinegun: {name:'기관총',power:5,range:7.5,interval:.18,speed:27,weight:6.5,motion:.47,shots:1,magazine:22,reload:1.65},
  sniper: {name:'저격총',power:42,range:13,interval:1.22,speed:49,weight:6,motion:.26,shots:1,pierce:1,stationary:true,magazine:4,reload:1.7},
  dagger: {name:'단검',power:11,range:1.9,interval:.31,speed:25,weight:1,motion:1,shots:1,melee:true,crit:.07},
  boomerang: {name:'부메랑',power:14,range:7.6,interval:1.06,speed:14,weight:2.6,motion:1,shots:1,returnSpeed:19},
  laser: {name:'레이저',power:18,range:9.5,interval:1.22,speed:30,weight:5.7,motion:.39,shots:1,channel:.64,ticks:4},

};
export const rangeUpgrade = { perRank: .15, max: 3 };

export const abilities = [
  ['range', '사거리 강화', '주무기 사거리 +15%', '◎', rangeUpgrade.max],
  ['power', '강화 화살', '공격 피해 +24%', '➶'],
  ['rapid', '신속한 손놀림', '공격 속도 +18%', 'ϟ'],
  ['fleet', '바람걸음', '이동 속도 +16%, 가속력 증가', '❯'],
  ['vital', '강인한 심장', '최대 체력 +22, 즉시 체력 회복', '♥'],
  ['sense', '육감', '위험 감지 거리 증가, 반응 지연 감소', '◉'],
  ['multi', '다중 발사', '선택할 때마다 한 번에 발사하는 화살·투사체 +1', '⋔'],
  ['pierce', '관통', '관통 횟수 +1', '➝'],
  ['fire', '화염', '화염 피해 및 폭발 범위 증가', '✦'],
  ['frost', '냉기', '명중한 적을 느리게 만듭니다', '❄'],
  ['leech', '흡혈', '가한 피해의 5%만큼 회복', '◇'],
  ['guard', '수호', '물리 피해 감소 및 최대 체력 증가', '⬡'],
  ['lightning','번개','주무기에 번개 피해 +3','ϟ'],
  ['explosion','폭발 공격','주무기 투사체가 충돌할 때 폭발합니다. 중첩마다 범위 증가','✷'],
  ['meteor','운석 낙하','주기적으로 적 위치에 운석을 떨어뜨립니다. 중첩마다 피해 증가','☄'],
  ['barrier','보호막','보호막 +12','⬡'],
  ['counter','반격','피격 또는 방패 차단 시 공격자에게 반격합니다','↶'],
  ['turret','자동 포탑','주기적으로 임시 포탑을 설치하며 중첩 시 피해가 증가합니다','⊕'],
  ['crit', '정밀 사격', '치명타 확률 +9%', '✧'],
  ...combatPerks,
].map(([id, name, description, icon, max=5]) => ({id, name, description, icon, max}));
const upgradeUnlocks=[
  [1,1,['range','power','rapid','fleet','vital','guard']],
  [1,5,['crit','pierce','fire','leech']],
  [1,9,['multi','regen']],
  [2,1,['frost','sense','barrier','velocity']],
  [3,1,['poison','remedy','rear','side']],
  [4,1,['iceburst','homing','bounce','orbit','whirl']],
  [5,1,['burn','explosion','meteor','dark','revive']],
  [6,1,['turret','counter','lightning','chain','toxic','summon']],
];
export function availableUpgrades(stage,room){
  const unlocked=new Set(upgradeUnlocks.filter(([region,area])=>stage>region||(stage===region&&room>=area))
    .flatMap(([, , ids])=>ids));
  return abilities.filter(ability=>unlocked.has(ability.id));
}
export const awakenings={
  bow:{name:'불사조의 활',style:'phoenix',need:{fire:2,multi:2},color:0xff9260,fire:12,description:'화염 화살과 폭발을 강화합니다.'},
  machinegun:{name:'플라즈마 기관총',style:'plasma',need:{lightning:2,rapid:2},color:0x6be9e5,lightning:5,chainRadius:3.6,chainInterval:.60,description:'탄환이 가까운 적에게 연쇄 번개를 일으킵니다.'},
  crossbow:{name:'절대영도의 석궁',style:'absolute-ice',need:{frost:2,pierce:2},color:0x9cdfff,ice:6,pierce:1,freeze:.48,description:'관통 화살이 맞은 적을 잠시 얼립니다.'},
  wand:{name:'재앙의 지팡이',style:'cataclysm',need:{explosion:2,meteor:2},color:0xee92ef,blast:1.15,meteor:.35,description:'투사체 폭발과 운석의 위력·범위를 강화합니다.'},
};
export const supportAwakenings={
  shield:{name:'불멸의 수호자',need:{barrier:2,counter:2},color:0x9ff0d0,guardArc:1.48,guardCooldown:.68,shield:18,restore:9,radius:2.7,description:'차단 범위와 빈도가 증가하고, 차단할 때 보호막을 회복하며 주변 적에게 충격파를 일으킵니다.'},
  drone:{name:'기계 군단',need:{lightning:2,turret:2},color:0xb9abff,interval:.78,targets:3,damage:5,turretBonus:5,description:'지원 드론이 여러 적에게 번개탄을 발사하고 임시 포탑도 개량됩니다.'},
};
export const supportAbilityRules={
  barrierSize:12,
  counterInterval:1.1,counterRange:7.5,counterDamage:7,
  turret:{interval:8,duration:4,pulse:.73,range:7.3,power:5,speed:23,style:'turret'},
};
export const meteorRules={interval:5,warning:.64,radius:2.05,baseDamage:18,rankDamage:6};
export const rarity = [
  ['낡은','#9daba9'], ['일반','#e4eee5'], ['고급','#82d7a0'], ['희귀','#71bfff'],
  ['영웅','#bf9aff'], ['전설','#f4bf72'], ['신화','#ff8287'],
];
export const balance = {
  step: 1 / 60, bounds: 9, front: -23, rear: 12, fireHold: .16, gateSpeed: 6.4, roomDamage: .82, starterRoomDamage: .58, enemyHealth: 1.18, baseMovement: 3.95, rooms: 14,
  entrance: { distance: 47, spread: 3, speed: 14, cameraHalfWidth: 23, groupWidth: 2.6, entryWidth: 7, delayMin: .7, delaySpread: 1.1 },
  stageWaves:[1,2,3,4,4,4,4,4,4,4,4,4,4,1], stageHealth:[1.08,1.48,1.78,2.09,2.43,2.76], regionalWaveBonus:[0,1,1,2,2,2],
  weights: [.25, .35, .23, .12, .04, .009, .001], xp: 25, autosave: 5000,
};
export const enemyMovement = {
  base:{wolf:2.50,slime:1.17,healer:.98,archer:.78,golem:.60,boss:1.21,hidden:1.34},
  regionalGrowth:.045,
  individualSpread:.10,
  haste:1.45,
};
export const difficulty = {
  stageGrowth:.32, roomHealth:.055, roomDamage:.037,
  hardHealth:1.24, hardDamage:1.52,
  endlessHealthGrowth:.08, endlessDamageGrowth:.085, endlessBossEvery:5, endlessWaves:3,
};
export const slots = { weapon:'주무기', armor:'갑옷', offhand:'보조무기', head:'투구', gloves:'장갑', boots:'신발', belt:'벨트', amulet:'목걸이', ring:'반지' };
const gemFamilies = {
  ruby:['루비',['power',2],['hp',10],['fireRes',.06]],
  sapphire:['사파이어',['ice',3],['armor',2],['iceRes',.06]],
  emerald:['에메랄드',['critDamage',.10],['movement',.22],['poisonRes',.06]],
  amethyst:['자수정',['leech',.025],['regen',.45],['darkRes',.06]],
  topaz:['토파즈',['lightning',3],['reduction',.025],['lightningRes',.06]],
  diamond:['다이아몬드',['bossDamage',.065],['allRes',.035],['LUK',2]],
  obsidian:['흑요석',['penetration',.065],['shield',8],['curseRes',.08]],
};
const gemRanks = ['조각난','일반','상급','완벽한','전설'];
export const gems = Object.fromEntries(Object.entries(gemFamilies).flatMap(([family,[name,...effects]]) =>
  gemRanks.map((rank,index) => [
    index===0?family:family+'-'+(index+1),
    [rank+' '+name,effects,index+1,index<4?family+'-'+(index+2):null],
  ])));
export const baseGems = Object.keys(gemFamilies);
export const runes = { fire:['화염', 'fire', 2], might:['힘', 'power', 2], life:['생명', 'hp', 10], guard:['수호', 'armor', 2], speed:['속도', 'movement', .2], storm:['폭풍', 'rapid', .12], machine:['기계', 'power', 2], frost:['냉기', 'frost', .12], dark:['암흑', 'power', 3], luck:['행운','LUK',2] };
export const elements = ['fire','ice','lightning','poison','dark'];
export const words = [
  { name:'불멸의 불꽃', order:['fire','might','life'], slots:['weapon'], bonus:{fire:9,leech:.10} },
  { name:'초월의 질풍', order:['speed','storm','machine'], slots:['weapon','offhand'], bonus:{rapid:.32,fire:5} },
  { name:'철벽의 수호자', order:['guard','life','might'], slots:['armor','head'], bonus:{armor:9,hp:34} },
  { name:'심연의 폭풍', order:['frost','dark','storm'], slots:['weapon'], bonus:{frost:.5,fire:6} },
];
export const pets = {
  fairy:['요정','적을 처치하면 소량의 체력을 회복시킵니다.',{power:5}],
  wolf:['늑대','가까운 적에게 달려들어 공격합니다.',{interval:1.55,power:10,range:4}],
  drone:['드론','적을 향해 원거리 지원 사격을 합니다.',{interval:1.65,power:8,range:9}],
  dragon:['드래곤','화염으로 적과 주변 무리를 공격합니다.',{interval:2.8,power:13,range:8,area:2.25}],
  golem:['골렘','적 처치 시 소량의 보호막을 얻습니다.',{power:8}],
  storm:['번개 정령','번개가 가까운 적 사이를 연쇄 이동합니다.',{interval:2.4,power:11,range:8,jumps:3}],
  frost:['얼음 정령','냉기 공격으로 적의 이동 속도를 낮춥니다.',{interval:2.1,power:8,range:8,slow:.32}],
  gold:['황금 슬라임','골드 획득량과 장비 드롭 확률을 높입니다.',{gold:.14,loot:.045}],
};
export const petEvolution={level:4,gold:90,material:6,multiplier:1.5};
export const bossPets=['fairy','frost','golem','storm','dragon','drone'];

export const dragonSet = {
  name:'드래곤 세트', slots:['armor','head','gloves','boots','belt'],
  damage:6, burst:1.4, interval:6, dragonDamage:24, finalShield:35,
  descriptions:['2개 · 화염 피해 +6','3개 · 화염 폭발','4개 · 6초마다 용의 숨결','5개 · 용의 갑주와 보호막 +35'],
};

export const offhands = {
  pistol:{name:'지원 권총',weight:2,range:7.8,interval:1.2,power:6,speed:19,style:'pistol',description:'독립적으로 단발 사격합니다.'},
  shield:{name:'수호 방패',weight:3,mitigation:.17,guardArc:1.05,guardCooldown:1.25,description:'전방 투사체를 주기적으로 막고 원거리 피해를 줄입니다.'},
  drone:{name:'지원 드론',weight:2,range:8.6,interval:1.5,power:8,speed:22,style:'drone',description:'모험가 옆에서 원거리 지원 사격을 합니다.'},
  dagger:{name:'보조 단검',weight:1.25,range:2.15,interval:.62,power:7,melee:true,description:'가까운 적을 독립적으로 빠르게 공격합니다.'},
  crossbow:{name:'보조 석궁',weight:3.1,range:9.3,interval:1.95,power:14,speed:24,style:'crossbow',pierce:1,description:'첫 적을 관통하는 화살을 발사합니다.'},
  spellbook:{name:'보조 마법서',weight:1.65,range:7.2,interval:2.8,power:10,speed:13,style:'spellbook',element:'fire',spellBoost:.16,description:'주무기 속성 피해를 16% 높이고 화염 투사체를 발사합니다.'},
  orb:{name:'마법 구슬',weight:1.45,range:6.7,interval:2.35,power:10,speed:11,style:'orb',element:'ice',burst:1.65,frost:.27,description:'착탄 시 냉기 피해를 퍼뜨리고 맞은 적을 둔화합니다.'},
  turret:{name:'자동 포탑',weight:3.55,range:7.5,interval:6,power:7,speed:23,style:'turret',duration:3.8,pulse:.56,description:'설치한 위치에서 약 4초간 주변 적을 자동 사격합니다.'},
};
