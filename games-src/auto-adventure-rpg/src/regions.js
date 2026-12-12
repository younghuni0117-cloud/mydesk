const obstacles = positions => positions.map(([x,z,r])=>({x,z,r}));
const region = (positions, monsters, boss, loot, affinity = {}) => ({ terrain:obstacles(positions), monsters, boss, loot, affinity });

export const regions = [
  region([[-7,-2,1.05],[6,2.8,1.3],[2,-6,.93],[-3,6,1.2]],
    {slime:'슬라임',archer:'고블린 정찰병',wolf:'숲 늑대',golem:'이끼 골렘',healer:'숲 주술사'},
    {style:'fan',color:0x719c65,element:null,add:'slime'}, ['ruby','emerald'], {fire:1.20}),
  region([[-6,1,1.2],[5,-3,1.25],[3,6,.90],[-3,-7,.83]],
    {slime:'수정 거미',archer:'동굴 박쥐',wolf:'동굴 사냥꾼',golem:'수정 골렘',healer:'수정 주술사'},
    {style:'rings',color:0x927cbd,element:'ice',add:'golem'}, ['sapphire','diamond'], {ice:.72,lightning:1.28}),
  region([[-7,3,1.12],[7,-3,1.15],[-3,-5,1.35],[4,6,.86]],
    {slime:'독 전갈',archer:'고대 궁병',wolf:'사막 추적자',golem:'모래 미라',healer:'왕릉 사제'},
    {style:'lanes',color:0xc19b61,element:'poison',add:'archer'}, ['emerald','obsidian'], {ice:1.24,fire:.84}),
  region([[-4,-5,1.23],[7,1,.88],[-7,2,1.14],[2,7,1.1]],
    {slime:'빙결 슬라임',archer:'얼음 정령',wolf:'설원 늑대',golem:'설인',healer:'서리 정령'},
    {style:'frost',color:0x77a8c2,element:'ice',add:'wolf'}, ['sapphire','amethyst'], {ice:.62,fire:1.34}),
  region([[-7,-4,.85],[4,-6,1.2],[6,4,1.07],[-4,5,1.19]],
    {slime:'잿불 악마',archer:'불꽃 악마',wolf:'잿빛 사냥개',golem:'화염 골렘',healer:'용암 정령'},
    {style:'meteor',color:0xca6955,element:'fire',add:'slime'}, ['ruby','obsidian'], {fire:.62,ice:1.34}),
  region([[-5,-5,1.25],[6,-4,1.25],[-6,4,1],[6,5,1]],
    {slime:'정비 로봇',archer:'전투 드론',wolf:'추적 로봇',golem:'중장갑 병기',healer:'수리 드론'},
    {style:'battery',color:0x73b6b0,element:'lightning',add:'archer'}, ['topaz','diamond'], {lightning:1.32,fire:.87}),
];

export const paths = {
  '회복의 샘':'최대 체력의 38%를 회복합니다.',
  '보물 창고':'골드와 전리품을 획득합니다.',
  '고대 제단':'체력을 바쳐 전투 능력을 얻습니다.',
  '위험한 지름길':'전리품을 획득하고 엘리트와 싸웁니다.',
  '저주받은 상자':'체력을 바쳐 장비와 제작 재료를 얻습니다.',
  '비밀 보물방':'숨겨진 보물방을 탐색합니다.',
  '황금 고블린':'도망치기 전에 황금 고블린을 처치하면 전리품을 얻습니다.',
  '미스터리 통로':'상인, 대장장이 또는 신비한 알을 만납니다.',
  '비밀 포털':'다음 구역에서 숨겨진 보스에 도전합니다.',
};

export const eventRules = {
  goblinSeconds:18,goblinSpeed:2.35,merchantGold:30,smithMaterial:6,
};
export const encounters = {
  merchant:{name:'수상한 상인',action:'장비 구매',description:'무작위 장비 한 점을 골드 '+eventRules.merchantGold+'에 거래합니다.'},
  smith:{name:'떠돌이 대장장이',action:'제작 재료 받기',description:'제작 재료 '+eventRules.smithMaterial+'개를 건넵니다. 장비 정비는 전투 후에 할 수 있습니다.'},
  egg:{name:'신비한 알',action:'알 부화시키기',description:'새로운 동료가 합류합니다. 모든 동료가 있다면 제작 재료를 얻습니다.'},
  vault:{name:'비밀 보물방',action:'보물 열기',description:'장비, 골드, 보석과 룬을 얻습니다.'},
};
