import { permanentAbilities, permanentAbilityMax, rollPermanentAbility } from '../src/permanent-abilities.js';
import { parseSave } from '../src/save-data.js';
import { gameDeployment } from '../src/game-meta.js';
import { createGraphicsQuality } from '../src/graphics-quality.js';
import { audioSettings } from '../src/audio.js';
import { abilities, availableUpgrades, offhands, weapons } from '../src/content.js';
import { breakdown } from '../src/analytics.js';
import { planPreset, presetEntries, removePreset, savePreset } from '../src/presets.js';
import { claimJournalReward, journalEntries } from '../src/journal.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balance } from '../src/content.js';
import { begin, selectAbility, selectEncounter, selectPath, step } from '../src/combat.js';
import { choosePet, combatStats, fuseItems, fusionPlan, identifyItem, receiveDrop, salvageItems, evolvePet, petLevel, craftItem, mergeGems, equip, getWord, newProfile, rollItem, stats, workshop } from '../src/profile.js';

function prepare(seed = 91) {
  const p = newProfile();
  assert.equal(begin(p,1,'story',seed),true);
  return p;
}
function until(p, predicate, max = 600 * 60) {
  for(let tick=0;tick<max;tick++){
    if(predicate(p))return;
    const run=p.active;
    if(run?.phase==='ability'){
      assert.equal(new Set(run.choices).size,run.choices.length);
      const preferred=['range','leech','rapid','fire','power','guard','vital'].find(id=>run.choices.includes(id));
      selectAbility(p,preferred ?? run.choices[0]);
    }
    if(run?.phase==='path')selectPath(p,run.p.hp<75?'회복의 샘':'보물 창고');
    step(p);
  }
  assert.fail('조건 충족 전 전투 스텝 제한 도달');
}
test('초기 장비, 빈 동료 슬롯, 해금 조건과 전투 중 장비 잠금',()=>{
  const p=newProfile();
  assert.equal(p.gear.weapon,'starter-bow');
  assert.equal(p.gear.armor,'starter-cloth');
  assert.equal(p.pet,null);
  assert.equal(begin(p,2,'story'),false);
  assert.equal(begin(p,1,'farm'),false);
  p.pets.wolf=0;p.pets.fairy=0;
  assert.equal(choosePet(p,'wolf'),true);
  assert.equal(choosePet(p,'fairy'),true);
  assert.equal(p.pet,'fairy');
  begin(p,1,'story');
  assert.equal(equip(p,p.loot[0]),false);
  assert.equal(choosePet(p,null),false);
  assert.equal(workshop(p,p.loot[0],'drill'),false);
});
test('능력 선택 전에는 전투가 멈추며 저장을 복원해도 후보가 같다',()=>{
  const p=prepare();
  until(p,p=>p.active.phase==='ability');
  const q=JSON.parse(JSON.stringify(p));
  for(let i=0;i<100;i++)step(q);
  assert.deepEqual(q,p);
  assert.equal(selectAbility(q,'invalid'),false);
  assert.equal(selectAbility(q,q.active.choices[0]),true);
  assert.equal(q.active.phase,'fight');
  assert.equal(Object.values(q.active.growth.picks).reduce((a,b)=>a+b,0),1);
});
test('초기 장비로 정규 지역 클리어, 해금, 전투 성장 계승',()=>{
  const p=prepare(200);
  until(p,p=>!p.active);
  assert.equal(p.result.win,true);
  assert.deepEqual(p.cleared,[1]);
  assert.equal(p.unlocked,2);
  assert.ok(p.growth.level>1);
  assert.ok(p.result.log.dodged>0 && p.result.log.hit>0);
  assert.equal(begin(p,2,'story'),true);
  assert.deepEqual(p.active.growth,p.growth);
  assert.equal(p.active.p.hp,stats(p).hp);
});
test('반복 파밍 사망은 정규 능력을 보존하고 정규 사망은 전투 성장만 초기화',()=>{
  const p=newProfile();
  p.unlocked=2;p.cleared=[1];p.growth={level:3,xp:11,picks:{power:2}};p.gold=94;
  const forceDeath=()=>{
    p.active.p.hp=1;
    const {x,z}=p.active.p;
    p.active.zones.push({id:654,x,z,r:2,t:.001,started:0,power:100});
    step(p);
  };
  begin(p,1,'farm');assert.equal(p.active.growth.level,1);forceDeath();
  assert.equal(p.result.win,false);assert.equal(p.growth.picks.power,2);assert.equal(p.gold,94);
  begin(p,2,'story');forceDeath();
  assert.equal(p.result.stage,2);assert.equal(p.unlocked,2);assert.equal(p.growth.level,1);assert.equal(p.gold,94);
});
test('강화 이전은 원본에서 차감하고, 무게 및 힘 조건을 검사한다',()=>{
  const p=newProfile();
  const [first]=p.loot;first.tier=4;
  const other={...first,id:'new',tier:0,weight:10,str:20,sockets:[]};
  p.loot.push(other);p.gold=30;
  assert.equal(equip(p,other),false);
  assert.equal(workshop(p,other,'transfer',{from:first}),true);
  assert.equal(other.tier,4);assert.equal(first.tier,0);assert.equal(p.gold,5);
  assert.equal(workshop(p,other,'transfer',{from:first}),false);
  const before=stats(p);
  other.str=4;
  assert.equal(equip(p,other),true);
  const after=stats(p);
  assert.ok(after.movement<before.movement && after.acceleration<before.acceleration && after.reaction>before.reaction);
});
test('룬워드는 삽입 순서를 따르며 추출 시 능력치에서 제거된다',()=>{
  const p=newProfile(),item=p.loot[0];item.capacity=3;
  p.runes={fire:1,might:1,life:1};
  for(const id of ['fire','might','life'])assert.ok(workshop(p,item,'socket',{type:'runes',id}));
  assert.equal(getWord(item).name,'불멸의 불꽃');
  const boosted=stats(p);
  assert.ok(boosted.leech>0);
  assert.ok(workshop(p,item,'extract'));
  assert.equal(p.runes.life,1);assert.equal(stats(p).leech,0);
});
test('장비 수치는 획득할 때 확정되며 인벤토리에 슬롯 상한을 두지 않는다',()=>{
  const p=newProfile();
  for(let i=0;i<2500;i++)p.loot.push(rollItem(Math.random,'test-'+i,1,2));
  const clone=JSON.parse(JSON.stringify(p));
  assert.deepEqual(p.loot,clone.loot);
  assert.equal(new Set(p.loot.map(item=>item.id)).size,2502);
  assert.ok(new Set(p.loot.filter(item=>item.kind==='bow').map(item=>item.power)).size>1);
});
test('1×와 묶음 3× 스텝은 같은 시간 동안 동일한 전투 결과를 낸다',()=>{
  const p=prepare(), fast=structuredClone(p);
  for(let frame=0;frame<300;frame++)step(p,balance.step);
  for(let frame=0;frame<100;frame++)for(let inner=0;inner<3;inner++)step(fast,balance.step);
  assert.deepEqual(p,fast);
});

test('기존 보석 ID를 읽어 3개 합성하고 부위별 효과와 선택 소켓 추출을 적용한다',()=>{
  const p=newProfile(),[weapon,armor]=p.loot;
  weapon.capacity=2;armor.capacity=1;
  p.gems={ruby:4,sapphire:1};
  assert.ok(mergeGems(p,'ruby'));
  assert.deepEqual(p.gems,{ruby:1,sapphire:1,'ruby-2':1});
  assert.equal(mergeGems(p,'ruby'),false);
  const before=stats(p);
  assert.ok(workshop(p,weapon,'socket',{type:'gems',id:'ruby'}));
  assert.ok(workshop(p,weapon,'socket',{type:'gems',id:'sapphire'}));
  assert.ok(workshop(p,armor,'socket',{type:'gems',id:'ruby-2'}));
  assert.equal(stats(p).damage,before.damage+2);
  assert.equal(stats(p).ice,3);
  assert.equal(stats(p).hp,before.hp+17);
  assert.equal(workshop(p,weapon,'extract',{index:-1}),false);
  assert.ok(workshop(p,weapon,'extract',{index:0}));
  assert.equal(stats(p).damage,before.damage);
  assert.equal(stats(p).ice,3);
  assert.equal(p.gems.ruby,1);
  begin(p,1,'story');
  p.gems.ruby=3;
  assert.equal(mergeGems(p,'ruby'),false);
});
test('지정 부위 장비 제작은 비용을 차감하고 옵션 재설정은 장비를 유지한다',()=>{
  const p=newProfile();
  p.gold=75;p.material=7;
  assert.equal(craftItem(p,'offhand'),false);
  assert.equal(craftItem(p,'invalid'),false);
  const item=craftItem(p,'ring');
  assert.ok(item);assert.equal(item.slot,'ring');assert.ok(p.loot.includes(item));
  assert.equal(p.gold,30);assert.equal(p.material,2);
  item.affix={stat:'hp',value:2};
  assert.ok(workshop(p,item,'reroll'));
  assert.notEqual(item.affix.stat,'hp');assert.equal(p.gold,0);assert.equal(p.material,0);
  assert.ok(p.loot.includes(item));
});

test('드래곤 세트는 장착 개수로 피해와 보호막을 적용하고 펫 없이 숨결을 발동한다',()=>{
  const p=newProfile();
  for(const slot of ['armor','head','gloves','boots','belt']){
    const item={...p.loot[1],slot,id:'set-'+slot,set:'dragon'};
    p.loot.push(item);p.gear[slot]=item.id;
  }
  assert.equal(p.pet,null);assert.equal(stats(p).fire,6);assert.equal(stats(p).shield,35);
  begin(p,1,'story',3);
  p.active.t=6;
  p.active.enemies[0].x=p.active.p.x+1;
  p.active.enemies[0].z=p.active.p.z;
  step(p);
  assert.equal(p.active.p.shield,35);
  assert.ok(p.active.log.out['세트']>0);
  assert.ok(p.active.effects.some(effect=>effect.kind==='dragon'));
});

test('지역 보스의 3단계 패턴은 서로 다른 위험 범위와 투사체를 생성한다',()=>{
  const patterns=new Set();
  for(let stage=1;stage<=6;stage++){
    const p=newProfile();p.unlocked=6;
    begin(p,stage,'story',33);
    const run=p.active;
    run.room=balance.rooms;
    run.p.cool=10;run.p.z=4;
    run.enemies=[{type:'boss',id:900,x:0,z:0,r:1.56,hp:300,max:1000,cd:0,hit:0,slow:0}];
    step(p);
    assert.equal(run.enemies[0].phase,3);
    assert.ok(run.shots.some(shot=>shot.hostile));
    assert.ok(run.zones.every(zone=>zone.t>0));
    patterns.add(JSON.stringify([run.shots.length,run.zones.map(zone=>[zone.r,zone.element])]));
  }
  assert.equal(patterns.size,6);
});

test('저장 후 복원한 비밀 포털의 숨겨진 보스가 정규 해금 없이 보상을 준다',()=>{
  const initial=prepare();
  initial.active.room=3;
  initial.active.phase='path';initial.active.choices=['비밀 포털'];
  const p=JSON.parse(JSON.stringify(initial));
  assert.ok(selectPath(p,'비밀 포털'));
  const run=p.active;
  const hidden=run.enemies.find(e=>e.type==='hidden');
  assert.ok(hidden);
  hidden.hp=0;
  step(p);
  const gold=p.gold;
  assert.ok(gold>0);
  assert.ok(p.discoveries.includes('봉인된 파수꾼'));
  assert.equal(p.unlocked,1);
  assert.equal(p.active,run);
  step(p);
  assert.equal(p.gold,gold);
});

test('6지역의 최종 정규 보스 승리로 엔딩 및 상위·무한 모드가 열린다',()=>{
  const p=newProfile();p.unlocked=6;p.cleared=[1,2,3,4,5];
  begin(p,6,'story',15);
  const run=p.active;
  run.room=balance.rooms;
  run.enemies=[{type:'boss',id:900,x:0,z:0,r:1.56,hp:0,max:1000}];
  until(p,p=>!p.active,2000);
  assert.ok(p.result.ending);
  assert.ok(p.result.abilityPoints>=1&&p.result.abilityPoints<=3);
  assert.equal(p.abilityPoints,p.result.abilityPoints);
  step(p);
  assert.equal(p.abilityPoints,p.result.abilityPoints);
  assert.deepEqual(p.cleared,[1,2,3,4,5,6]);
  assert.ok(begin(structuredClone(p),6,'hard',15));
  assert.ok(begin(p,6,'endless',15));
  assert.equal(p.active.growth.level,1);
});

test('기존 기록으로 업적을 열고, 저장 복원 후 보상 중복 수령을 막는다',()=>{
  const p=newProfile();
  p.cleared=[1];p.kills=170;
  assert.equal(journalEntries(p,'achievement').find(e=>e.id==='kills').progress,150);
  assert.equal(claimJournalReward(p,'campaign'),false);
  assert.equal(claimJournalReward(p,'first-boss'),true);
  const restored=JSON.parse(JSON.stringify(p));
  assert.equal(claimJournalReward(restored,'first-boss'),false);
  assert.equal(restored.gold,75);assert.equal(restored.material,3);
});

test('5구역 진입으로 현상금 목표가 등장하며 처치와 수령은 별도로 한 번씩 기록된다',()=>{
  const p=prepare();
  const run=p.active;
  run.room=4;run.enemies=[];run.drops=[];run.shots=[];run.zones=[];
  until(p,p=>p.active.room===5,2000);
  const target=run.enemies.find(enemy=>enemy.bounty==='bounty-1');
  assert.ok(target?.elite);
  assert.equal(claimJournalReward(p,'bounty-1'),false);
  target.hp=0;step(p);step(p);
  assert.equal(p.journal.bounties['bounty-1'],1);
  assert.equal(p.journal.elite,1);
  assert.equal(claimJournalReward(p,'bounty-1'),false);
  const {x,z}=run.p;
  run.p.hp=1;
  run.zones.push({id:900,x,z,r:2,t:.001,started:0,power:1000});
  step(p);
  assert.equal(p.result.win,false);
  assert.equal(claimJournalReward(p,'bounty-1'),true);
  assert.equal(claimJournalReward(p,'bounty-1'),false);
  assert.equal(claimJournalReward(p,'bounty-2'),false);
});

test('비밀 보물방은 선택 전 전투를 멈추고 복원 후 한 번만 보상을 지급한다',()=>{
  const p=prepare();
  p.active.room=3;p.active.phase='path';p.active.choices=['비밀 보물방'];
  assert.ok(selectPath(p,'비밀 보물방'));
  const saved=JSON.parse(JSON.stringify(p));
  for(let tick=0;tick<60;tick++)step(saved);
  assert.deepEqual(saved,p);
  assert.equal(saved.active.encounter,'vault');
  assert.ok(selectEncounter(saved,'accept'));
  assert.equal(saved.active.phase,'fight');
  assert.equal(saved.active.log.loot.length,1);
  assert.ok(saved.gold>0&&Object.keys(saved.gems).length&&Object.keys(saved.runes).length);
  assert.equal(selectEncounter(JSON.parse(JSON.stringify(saved)),'accept'),false);
});
test('미스터리 이벤트 거래 비용과 재료 및 동료 보상이 선택 결과와 일치한다',()=>{
  const p=prepare();
  const run=p.active;
  run.phase='event';run.encounter='merchant';
  assert.equal(selectEncounter(p,'accept'),false);
  assert.equal(run.phase,'event');
  p.gold=30;
  assert.ok(selectEncounter(p,'accept'));
  assert.equal(p.gold,0);assert.equal(run.log.loot.length,1);
  run.phase='event';run.encounter='smith';
  assert.ok(selectEncounter(p,'accept'));
  assert.equal(p.material,6);
  run.phase='event';run.encounter='egg';
  assert.ok(selectEncounter(p,'accept'));
  assert.equal(Object.keys(p.pets).length,1);
  assert.equal(p.pet,null);
  run.phase='event';run.encounter='vault';
  assert.ok(selectEncounter(p,'leave'));
  assert.equal(p.gold,0);
});
test('황금 고블린은 도주하면 처치·보상 없이 사라지고 처치 시 한 번만 보상한다',()=>{
  const p=prepare();
  p.active.room=3;p.active.phase='path';p.active.choices=['황금 고블린'];
  assert.ok(selectPath(p,'황금 고블린'));
  const escaped=JSON.parse(JSON.stringify(p));
  const a=escaped.active;
  const goblin=a.enemies.find(enemy=>enemy.type==='goblin');
  a.t=goblin.escapeAt;
  step(escaped);
  assert.ok(!a.enemies.includes(goblin));
  assert.equal(escaped.kills,0);assert.equal(escaped.gold,0);
  assert.ok(!escaped.discoveries.includes('황금 고블린'));
  p.active.enemies.find(enemy=>enemy.type==='goblin').hp=0;
  step(p);
  assert.ok(p.gold>0);assert.equal(p.kills,1);
  assert.ok(p.discoveries.includes('황금 고블린'));
  const saved=JSON.parse(JSON.stringify(p));
  step(saved);
  assert.equal(saved.gold,p.gold);
  assert.equal(saved.loot.length,p.loot.length);
});

test('프리셋은 JSON 복원 후 룬 순서, 보석 재고, 동료 및 전투 성향을 함께 적용한다',()=>{
  const p=newProfile(),[bow,cloth]=p.loot;
  bow.capacity=3;
  bow.sockets=['fire','might','life'].map(id=>({type:'runes',id}));
  cloth.capacity=1;cloth.sockets=[{type:'gems',id:'ruby'}];
  p.pets.fairy=0;p.pet='fairy';p.tactic='생존형';
  const saved=JSON.parse(JSON.stringify(savePreset(p,'  화염 활  ')));
  const [[id,preset]]=presetEntries(saved);
  assert.equal(preset.name,'화염 활');
  assert.equal(savePreset(saved,'화염 활'),null);
  for(const item of saved.loot)while(item.sockets.length)assert.ok(workshop(saved,item,'extract'));
  saved.tactic='공격형';saved.pet=null;
  const next=planPreset(saved,id).profile;
  assert.equal(next.pet,'fairy');assert.equal(next.tactic,'생존형');
  assert.equal(getWord(next.loot[0]).name,'불멸의 불꽃');
  assert.equal(next.gems.ruby,0);assert.equal(next.runes.fire,0);
  assert.equal(saved.gems.ruby,1);assert.equal(saved.loot[0].sockets.length,0);
  const again=planPreset(next,id).profile;
  assert.deepEqual(again.gems,next.gems);assert.deepEqual(again.runes,next.runes);
  assert.equal(removePreset(again,id).presets[id],undefined);
});

test('프리셋은 소켓 재고가 부족하거나 장비·동료·착용 제한이 바뀌면 전체 적용을 거부한다',()=>{
  const p=newProfile();
  p.loot[0].capacity=1;p.loot[0].sockets=[{type:'gems',id:'ruby'}];
  p.pets.wolf=0;p.pet='wolf';
  const saved=savePreset(p,'사냥');
  const [[id]]=presetEntries(saved);
  const check=(change,pattern)=>{
    const copy=structuredClone(saved);
    change(copy);
    const before=structuredClone(copy);
    assert.match(planPreset(copy,id).reason,pattern);
    assert.deepEqual(copy,before);
  };
  check(p=>{p.loot[0].sockets=[];},/보유 수량/);
  check(p=>{p.loot.pop();},/분해/);
  check(p=>{p.loot[0].weight=100;},/무게/);
  check(p=>{p.loot[0].str=100;},/필요 힘/);
  check(p=>{delete p.pets.wolf;},/동료/);
  check(p=>{begin(p,1,'story',42);},/전투 중/);
  const updated=savePreset({...saved,tactic:'공격형'},'',id);
  assert.equal(updated.presets[id].name,'사냥');
  assert.equal(updated.presets[id].tactic,'공격형');
});

test('분석은 보호막·저항·실제 체력 손실과 마지막 공격을 분리해 저장한다',()=>{
  const p=prepare(),run=p.active;
  run.p.hp=10;run.p.shield=5;
  const armor=p.loot[1];
  armor.sockets=[{type:'gems',id:'diamond'}];
  const {x,z}=run.p;
  run.zones.push({id:900,x,z,r:2,t:.001,started:0,power:50,element:'fire',sourceEnemy:'불꽃 악마'});
  run.zones.push({id:901,x,z,r:2,t:.001,started:0,power:60,sourceEnemy:'다른 적'});
  step(p);
  const log=JSON.parse(JSON.stringify(p.result.log));
  assert.equal(p.result.win,false);
  assert.ok(Math.abs(log.defense.prevented-1.75)<1e-7);
  assert.equal(log.defense.absorbed,5);
  assert.equal(log.taken,10);
  assert.equal(log.hit,1);
  assert.deepEqual(log.defense.byEnemy,{'불꽃 악마':10});
  assert.deepEqual(log.defense.byElement,{fire:10});
  assert.equal(log.defense.fatal.source,'불꽃 악마');
  assert.equal(log.defense.fatal.damage,10);
});
test('실제 회복량만 회복 수단에 집계하고 비중을 계산한다',()=>{
  const p=prepare(),run=p.active;
  run.p.hp=10;
  step(p);
  assert.equal(run.p.hp,10);
  run.growth.picks={...run.growth.picks,regen:1};
  run.enemies[0].hp=0;
  step(p);
  assert.equal(run.log.recovery['처치 회복'],run.log.healing);
  const ratios=breakdown({근접:15,원거리:5,광역:0});
  assert.deepEqual(ratios,[{name:'근접',amount:15,share:.75},{name:'원거리',amount:5,share:.25}]);
  assert.deepEqual(breakdown(undefined),[]);
});

function weaponTrial(kind,distance=3){
  const p=newProfile();
  Object.assign(p.loot[0],{kind,power:weapons[kind].power,weight:weapons[kind].weight});
  begin(p,1,'story',246);
  const run=p.active;
  run.p.x=0;run.p.z=0;
  run.enemies=[{id:1000,type:'slime',x:distance,z:0,r:.65,hp:1000,max:1000,cd:100,hit:0,slow:100}];
  return p;
}

test('저격총은 감속 후 발사하고 탄창 소진 시 재장전한다',()=>{
  const p=weaponTrial('sniper',8),run=p.active;
  run.p.vz=3;run.p.rounds=1;
  step(p);
  assert.equal(run.p.action,'정조준');
  assert.equal(run.shots.length,0);
  for(let i=0;i<55&&!run.shots.length;i++)step(p);
  assert.equal(run.shots[0].style,'sniper');
  assert.ok(Math.hypot(run.p.vx,run.p.vz)<.24);
  assert.ok(run.p.reload>1);
  const remaining=run.p.reload;
  step(p);
  assert.equal(run.p.action,'재장전');
  assert.ok(run.p.reload<remaining);
});

test('레이저는 시간 간격을 둔 광선 피해를 기록하고 단검은 가까운 한 대상만 공격한다',()=>{
  const p=weaponTrial('laser'),run=p.active;
  step(p);
  const initial=run.log.out['주무기'];
  assert.ok(initial>0);
  assert.ok(run.effects.some(effect=>effect.kind==='beam'));
  assert.equal(run.shots.length,0);
  for(let i=0;i<36;i++)step(p);
  assert.ok(run.log.out['주무기']>initial*2);
  const melee=weaponTrial('dagger',1);
  const target=melee.active.enemies[0];
  melee.active.enemies.push({...target,id:1001,z:.6});
  step(melee);
  assert.ok(target.hp<1000);
  assert.equal(melee.active.enemies[1].hp,1000);
});

test('부메랑은 투척 후 방향을 되돌리고 저장 복원 후 같은 발사체를 계속 처리한다',()=>{
  const p=weaponTrial('boomerang');
  step(p);
  const restored=JSON.parse(JSON.stringify(p));
  const run=restored.active,shot=run.shots[0];
  assert.equal(shot.style,'boomerang');
  assert.ok(shot.returnAt>run.t);
  for(let i=0;i<60&&!shot.returning;i++)step(restored);
  assert.ok(shot.returning);
  assert.equal(shot.speed,weapons.boomerang.returnSpeed);
  assert.ok(Math.cos(shot.angle)<0);
});

test('리볼버 치명타와 기관총 발사 주기가 총기별로 다르다',()=>{
  assert.ok(stats(weaponTrial('revolver')).crit>stats(weaponTrial('pistol')).crit);
  assert.ok(stats(weaponTrial('machinegun')).interval<stats(weaponTrial('revolver')).interval);
});

function supportTrial(kind,distance=3){
  const p=weaponTrial('bow',distance);
  const def=offhands[kind];
  const item={id:'support-test',name:def.name,slot:'offhand',kind,weight:def.weight,str:1,tier:0,power:0,armor:0,capacity:0,sockets:[]};
  p.active.p.cool=100;
  p.loot.push(item);p.gear.offhand=item.id;
  return p;
}

test('보조 단검과 석궁은 주무기 대기시간과 별개로 공격한다',()=>{
  const dagger=supportTrial('dagger',1);
  step(dagger);
  assert.ok(dagger.active.log.out['보조무기']>0);
  assert.equal(dagger.active.log.out['주무기'],undefined);
  const crossbow=supportTrial('crossbow');
  step(crossbow);
  assert.equal(crossbow.active.shots[0].pierce,1);
  assert.equal(crossbow.active.shots[0].source,'보조무기');
  assert.equal(crossbow.active.p.offhand,offhands.crossbow.interval);
});

test('자동 포탑은 설치 위치를 유지하고 저장 복원 후 독립적으로 발사한다',()=>{
  const p=supportTrial('turret');
  step(p);
  const restored=JSON.parse(JSON.stringify(p));
  const run=restored.active,{id,x,z}=run.turret;
  for(let i=0;i<90;i++)step(restored);
  assert.ok(run.log.out['보조무기']>offhands.turret.power);
  assert.equal(run.turret.id,id);
  assert.equal(run.turret.x,x);assert.equal(run.turret.z,z);
  assert.notEqual(run.p.z,z);
});

test('마법 구슬은 보조무기 속성 범위 피해와 둔화를 주고 방패는 전방을 막는다',()=>{
  const orb=supportTrial('orb');
  const {enemies}=orb.active;
  enemies.push({...enemies[0],id:1001,z:1});
  for(let i=0;i<38;i++)step(orb);
  assert.ok(enemies.every(e=>e.hp<1000&&e.supportSlow>0));
  assert.ok(orb.active.log.out['보조무기']>offhands.orb.power);
  const shield=supportTrial('shield');
  const run=shield.active,hp=run.p.hp;
  const projectile={id:997,x:.25,z:0,speed:5,angle:Math.PI,r:.25,hostile:true,life:1,power:10,observed:null};
  run.shots.push(projectile);
  step(shield);
  assert.equal(run.p.hp,hp);
  assert.equal(run.log.defense.blocks,1);
  run.shots.push({...projectile,id:998,x:.25,life:1});
  step(shield);
  assert.ok(run.p.hp<hp);
  assert.equal(run.log.defense.blocks,1);
});

test('기존 보조 슬롯 해금 제한을 적용하고 마법서는 주무기 속성 피해를 강화한다',()=>{
  const neutral=supportTrial('pistol');
  const book=supportTrial('spellbook');
  for(const p of [neutral,book]){
    p.active.p.cool=0;p.active.p.offhand=100;p.active.growth.picks.fire=1;
    for(let i=0;i<31;i++)step(p);
  }
  assert.ok(book.active.log.out['속성']>neutral.active.log.out['속성']);
  const p=newProfile();
  const item=supportTrial('orb').loot.at(-1);
  p.loot.push(item);
  assert.equal(equip(p,item),false);
  p.unlocked=2;
  assert.ok(equip(p,item));
});

test('동료 진화는 기존 숫자 경험치를 보존하고 재료를 한 번만 사용한다',()=>{
  const p=newProfile();
  p.pets.golem=180;p.pets.fairy=0;
  p.gold=90;p.material=6;
  assert.equal(petLevel(p,'golem'),4);
  assert.equal(evolvePet(p,'fairy'),false);
  assert.ok(evolvePet(p,'golem'));
  const restored=JSON.parse(JSON.stringify(p));
  assert.equal(evolvePet(restored,'golem'),false);
  assert.equal(restored.pets.golem,180);
  assert.equal(restored.gold,0);assert.equal(restored.material,0);
  choosePet(restored,'golem');
  begin(restored,1,'story',92);
  step(restored);
  assert.equal(restored.active.p.shield,0);
  restored.active.enemies[0].hp=0;
  step(restored);
  assert.ok(restored.active.p.shield>0);
  assert.equal(restored.pet,'golem');
});

test('번개 정령은 연쇄 타격을 주고 황금 슬라임은 보스 보상 골드를 높인다',()=>{
  const p=weaponTrial('bow');
  p.pets.storm=0;p.pet='storm';p.active.p.cool=100;
  p.active.enemies.push({...p.active.enemies[0],id:1001,z:1});
  step(p);
  assert.ok(p.active.enemies.every(e=>e.hp<1000));
  assert.ok(p.active.effects.some(e=>e.kind==='pet-lightning'));
  const ordinary=prepare(),lucky=structuredClone(ordinary);
  lucky.pets.gold=0;lucky.pet='gold';
  for(const profile of [ordinary,lucky]){
    profile.active.enemies[0].type='boss';profile.active.enemies[0].hp=0;
    step(profile);
  }
  assert.ok(lucky.gold>ordinary.gold);
  assert.ok(Object.hasOwn(lucky.pets,'fairy'));
});

test('일괄 분해는 착용·잠금·즐겨찾기를 보호하고 소켓 자원을 한 번만 돌려준다',()=>{
  const p=newProfile();
  const make=(id,extra={})=>({...p.loot[0],id,grade:1,sockets:[],...extra});
  p.loot.push(make('locked',{lock:true}),make('favorite',{favorite:true}),make('free',{capacity:1,sockets:[{type:'runes',id:'fire'}]}));
  const ids=['starter-bow','locked','favorite','free','free'];
  assert.equal(salvageItems(p,ids),1);
  assert.equal(p.material,2);
  assert.equal(p.runes.fire,1);
  assert.equal(salvageItems(p,ids),0);
  assert.ok(p.loot.some(i=>i.id==='favorite'));
});
test('자동 분해는 설정한 등급 이하의 일반 드롭에만 재료를 지급한다',()=>{
  const p=newProfile();
  p.settings.autoSalvage=1;
  const base={...p.loot[0],grade:1,sockets:[]};
  assert.deepEqual(receiveDrop(p,{...base,id:'ordinary'}),{material:2});
  assert.deepEqual(receiveDrop(p,{...base,id:'boss',boss:true}),{material:0});
  assert.deepEqual(receiveDrop(p,{...base,id:'higher',grade:2}),{material:0});
  assert.deepEqual(receiveDrop(p,{...base,id:'bought'},false),{material:0});
  assert.equal(p.material,2);
  assert.deepEqual(p.loot.slice(-3).map(i=>i.id),['boss','higher','bought']);
});

test('기존 효과음 해제 설정을 유지하며 배경음과 효과음 볼륨을 독립적으로 읽는다',()=>{
  assert.deepEqual(audioSettings({sound:false}),{music:true,sound:false,musicVolume:32,effectsVolume:65});
  assert.deepEqual(audioSettings({music:false,sound:true,musicVolume:0,effectsVolume:24}),
    {music:false,sound:true,musicVolume:0,effectsVolume:24});
  assert.deepEqual(audioSettings({musicVolume:150,effectsVolume:-5}),{music:true,sound:true,musicVolume:100,effectsVolume:0});
});

test('미감정 옵션은 저장에서 유지되며 감정 비용을 한 번만 지불한다',()=>{
  const p=newProfile();
  p.gold=22;
  const item={...p.loot[0],id:'sealed',grade:3,unidentified:true,affix:{stat:'hp',value:8}};
  p.loot.push(item);
  const restored=JSON.parse(JSON.stringify(p)),owned=restored.loot.at(-1);
  assert.equal(equip(restored,owned),false);
  assert.equal(workshop(restored,owned,'reroll'),false);
  assert.ok(identifyItem(restored,owned));
  assert.deepEqual(owned.affix,{stat:'hp',value:8});
  assert.equal(restored.gold,0);
  assert.equal(identifyItem(restored,owned),false);
  assert.ok(equip(restored,owned));
  assert.equal(stats(restored).hp,stats(p).hp+8);
});
test('합성은 같은 부위·등급 장비 세 개만 소비하며 소켓을 반환하고 한 단계 높은 장비를 만든다',()=>{
  const p=newProfile(); p.gold=30;
  const ids=['fusion-a','fusion-b','fusion-c'];
  for(const id of ids)p.loot.push({...p.loot[0],id,grade:1,sockets:[{type:'gems',id:'ruby'}],capacity:1});
  const makeRejected=change=>{
    const copy=structuredClone(p);
    change(copy.loot.at(-1),copy);
    const before=structuredClone(copy);
    assert.equal(fuseItems(copy,ids),null);
    assert.deepEqual(copy,before);
  };
  assert.ok(fusionPlan(p,ids).items.length===3);
  makeRejected(item=>{item.grade=2;});
  makeRejected(item=>{item.slot='armor';});
  makeRejected(item=>{item.lock=true;});
  makeRejected(item=>{item.tier=1;});
  makeRejected(item=>{item.favorite=true;});
  makeRejected(item=>{item.unidentified=true;});
  makeRejected((_,p)=>{p.gear.weapon=ids[0];});
  makeRejected((_,p)=>{p.gold=29;});
  assert.equal(fuseItems(p,[ids[0],ids[0],ids[1]]),null);
  const product=fuseItems(p,ids);
  assert.equal(product.slot,'weapon');assert.equal(product.grade,2);
  assert.equal(p.gold,0);
  assert.equal(p.gems.ruby,3);assert.equal(p.material,0);
  assert.ok(!p.loot.some(item=>ids.includes(item.id)));
  assert.equal(fuseItems(p,ids),null);
});

test('연사와 번개 능력을 갖춘 기관총이 각성하고 실제 연쇄 피해를 기록한다',()=>{
  const p=weaponTrial('machinegun',3),run=p.active;
  run.growth.picks={rapid:2,lightning:1};
  run.phase='ability';run.choices=['lightning'];
  assert.equal(stats(p,run.growth).awakening,null);
  assert.ok(selectAbility(p,'lightning'));
  assert.equal(stats(p,run.growth).awakening.name,'플라즈마 기관총');
  assert.ok(p.discoveries.includes('플라즈마 기관총'));
  run.enemies.push({...run.enemies[0],id:1001,z:1});
  for(let i=0;i<18;i++)step(p);
  assert.ok(run.log.out['각성']>0);
  assert.ok(run.enemies[1].hp<1000);
});

test('각성 석궁은 명중 대상을 얼리며 정규 사망 후 전투 각성만 초기화된다',()=>{
  const p=weaponTrial('crossbow'),run=p.active;
  run.growth.picks={frost:2,pierce:2};
  p.growth.picks={...run.growth.picks};
  p.loot[0].awakened=true;
  assert.equal(stats(p,run.growth).awakening.style,'absolute-ice');
  for(let i=0;i<18;i++)step(p);
  assert.ok(run.enemies[0].frozenUntil>run.t);
  const {x,z}=run.p;
  run.p.hp=1;run.zones.push({id:900,x,z,r:2,t:.001,started:0,power:100});
  step(p);
  assert.equal(p.result.win,false);
  assert.equal(stats(p).awakening,null);
  assert.equal(p.loot[0].awakened,true);
});

test('각성 마법봉의 운석을 저장에서 복원하고 적에게 범위 피해를 준다',()=>{
  const p=weaponTrial('wand',2),run=p.active;
  run.growth.picks={explosion:2,meteor:2};run.t=2;
  run.p.cool=100;
  run.enemies[0].type='archer';
  step(p);
  assert.equal(stats(p,run.growth).awakening.name,'재앙의 지팡이');
  assert.equal(run.meteors.length,1);
  const restored=JSON.parse(JSON.stringify(p));
  for(let i=0;i<45;i++)step(restored);
  assert.equal(restored.active.meteors.length,0);
  assert.ok(restored.active.log.out['각성']>0);
});

test('각성 방패는 차단 시 보호막을 회복하고 충격파와 반격을 기록한다',()=>{
  const p=supportTrial('shield',2);
  const run=p.active;
  run.growth.picks={barrier:1,counter:2};
  run.p.shield=0;run.phase='ability';run.choices=['barrier'];
  assert.equal(stats(p,run.growth).supportAwakening,null);
  assert.ok(selectAbility(p,'barrier'));
  assert.equal(stats(p,run.growth).supportAwakening.name,'불멸의 수호자');
  assert.ok(p.discoveries.includes('불멸의 수호자'));
  const before=run.p.shield;
  run.p.shield=1;
  run.shots.push({id:990,x:.25,z:0,speed:5,angle:Math.PI,r:.25,hostile:true,life:1,power:40,sourceId:1000,observed:null});
  step(p);
  assert.ok(before>0);
  assert.ok(run.p.shield>1);
  assert.equal(run.log.defense.blocks,1);
  assert.ok(run.log.out['각성']>0&&run.log.out['반격']>0);
});
test('주무기와 지원 드론 각성을 함께 적용하며 개량 포탑은 저장 복원 뒤에도 동작한다',()=>{
  const p=supportTrial('drone',4),run=p.active;
  p.loot[0].kind='machinegun';
  run.growth.picks={lightning:2,rapid:2,turret:2};
  run.t=2;
  run.enemies.push({...run.enemies[0],id:1001,z:1},{...run.enemies[0],id:1002,z:-1});
  assert.equal(stats(p,run.growth).awakening.name,'플라즈마 기관총');
  assert.equal(stats(p,run.growth).supportAwakening.name,'기계 군단');
  step(p);
  assert.equal(run.shots.filter(a=>a.source==='각성').length,4);
  assert.ok(run.abilityTurret);
  const restored=JSON.parse(JSON.stringify(p));
  for(let i=0;i<36;i++)step(restored);
  assert.ok(restored.active.log.out['각성']>0);
  assert.equal(restored.active.abilityTurret.id,run.abilityTurret.id);
});

test('보스 유물 6종은 지역별 고유 종류와 고정 효과를 보존한다',()=>{
  const p=newProfile(), keys=new Set();
  for(let stage=1;stage<=6;stage++){
    const item=rollItem(()=>.04,'relic-'+stage,stage,0,true);
    keys.add(item.relic);
    assert.ok(item.boss&&item.grade>=3&&!item.unidentified);
    p.loot.push(item);
  }
  assert.equal(keys.size,6);
  assert.ok(equip(p,p.loot[2]));
  assert.equal(stats(p).regen,.45);
  assert.ok(stats(p).hp>130);
});
test('속성 부여 교체는 중첩되지 않고 저주와 룬 각인의 실제 효과를 적용한다',()=>{
  const p=newProfile(),[bow,cloth]=p.loot;
  p.gold=108;p.material=9;
  assert.ok(workshop(p,bow,'infuse',{element:'poison'}));
  assert.equal(stats(p).poison,5);
  assert.ok(workshop(p,bow,'infuse',{element:'dark'}));
  assert.equal(stats(p).poison,0);assert.equal(stats(p).dark,5);
  assert.ok(workshop(p,cloth,'infuse',{element:'dark'}));
  assert.equal(stats(p).res.dark,.08);
  assert.equal(p.gold,0);
  const before=stats(p);
  bow.special='cursed';
  assert.ok(stats(p).hp<before.hp&&stats(p).damage>before.damage);
  assert.ok(stats(p).movement<before.movement);
  bow.capacity=3;bow.sockets=['fire','might','life'].map(id=>({type:'runes',id}));
  bow.special='runic';
  assert.equal(getWord(bow).name,'불멸의 불꽃');
  assert.equal(stats(p).leech,.125);
});

test('추가 발사 방향, 속도 강화, 유도 및 벽 반사가 실제 투사체에 적용된다',()=>{
  const p=weaponTrial('bow'),run=p.active;
  run.growth.picks={rear:1,side:1,bounce:1,homing:1,velocity:1};
  step(p);
  assert.equal(run.shots.length,4);
  assert.ok(run.shots.some(shot=>Math.cos(shot.angle)<-.9));
  assert.ok(run.shots.every(shot=>shot.speed>weapons.bow.speed));
  const projectile=run.shots[0];
  Object.assign(projectile,{x:11.97,z:0,angle:0,homing:0});
  step(p);
  assert.equal(projectile.bounces,0);
  assert.ok(Math.cos(projectile.angle)<-.9);
  Object.assign(projectile,{x:0,z:-1,angle:0,homing:2});
  step(p);
  assert.ok(projectile.angle>0);
});
test('독은 저장 후에도 지속되고 몬스터별 저항은 같은 재료의 피해를 바꾼다',()=>{
  const trial=type=>{
    const p=weaponTrial('bow',3),run=p.active;
    run.enemies[0].type=type;run.growth.picks={poison:2,toxic:1};
    for(let t=0;t<16;t++)step(p);
    return p;
  };
  const slime=trial('slime'),archer=trial('archer');
  assert.ok(slime.active.log.out.속성<archer.active.log.out.속성);
  const restored=JSON.parse(JSON.stringify(archer)),original=restored.active.log.out.속성;
  restored.active.p.cool=100;
  for(let t=0;t<92;t++)step(restored);
  assert.ok(restored.active.log.out.속성>original);
  assert.ok(restored.active.log.out['특수 능력']>0);
});
test('불굴은 첫 치명상을 회복하고 저장 복원 후 두 번째 치명상에는 다시 발동하지 않는다',()=>{
  const p=weaponTrial('bow');
  p.active.growth.picks.revive=1;
  const lethal=profile=>{
    const run=profile.active,p=run.p;
    p.hp=1;run.zones.push({id:700,x:p.x,z:p.z,r:2,t:.001,started:0,power:999});
    step(profile);
  };
  lethal(p);
  assert.ok(p.active.revived&&p.active.p.hp>1);
  assert.equal(p.active.log.defense.fatal,undefined);
  const restored=JSON.parse(JSON.stringify(p));
  lethal(restored);
  assert.equal(restored.result.win,false);
  assert.equal(restored.result.log.defense.fatal.damage,1);
});

test('같은 시드의 상위 난이도는 일반보다 적 체력이 높고 정규 성장과 분리된다',()=>{
  const p=newProfile();
  p.unlocked=6;p.cleared=[1,2,3,4,5,6];
  p.growth={level:4,xp:15,picks:{power:2}};
  const hard=structuredClone(p);
  begin(p,6,'story',172);
  begin(hard,6,'hard',172);
  assert.deepEqual(hard.active.enemies.map(e=>e.type),p.active.enemies.map(e=>e.type));
  assert.ok(hard.active.enemies.every((enemy,i)=>enemy.hp>p.active.enemies[i].hp));
  assert.equal(hard.active.growth.level,1);
  assert.equal(p.active.growth.level,4);
});

test('무한 모험의 보스 구역을 지나면 최고 구역·처치·피해가 진행 중에도 저장된다',()=>{
  const p=newProfile();
  p.unlocked=6;p.cleared=[1,2,3,4,5,6];
  p.growth={level:3,xp:11,picks:{power:2}};
  begin(p,3,'endless',9);
  const run=p.active;
  assert.equal(p.best,1);
  run.room=4;run.enemies=[];run.drops=[];
  until(p,p=>p.active.room===5,2000);
  assert.equal(run.room,5);
  assert.ok(run.enemies.some(enemy=>enemy.type==='boss'));
  assert.equal(p.best,5);
  run.log.damage=125;
  run.enemies[0].hp=0;
  step(p);
  assert.deepEqual(p.endlessBest,{kills:1,damage:125});
  const restored=JSON.parse(JSON.stringify(p));
  if(restored.active.phase==='ability')selectAbility(restored,restored.active.choices[0]);
  until(restored,p=>p.active.room===6,2000);
  assert.equal(restored.active.room,6);
  assert.equal(restored.best,6);
  assert.deepEqual(restored.growth,p.growth);
});

test('자동 렌더링 품질은 지속적인 지연에 하향하고 안정적인 프레임에서만 회복한다',()=>{
  const quality=createGraphicsQuality();
  assert.equal(quality.options('auto').name,'medium');
  for(let i=0;i<30;i++)quality.sample(35);
  assert.equal(quality.options('auto').name,'low');
  assert.equal(quality.options('high').pixelRatio,2);
  for(let i=0;i<55;i++)quality.sample(17);
  quality.reset();
  for(let i=0;i<116;i++)quality.sample(17);
  assert.equal(quality.options('auto').name,'low');
  for(let i=0;i<58;i++)quality.sample(17);
  assert.equal(quality.options('auto').name,'medium');
  assert.equal(quality.options('low').labelLimit,12);
});
test('전투 능력치 캐시는 동료·숙련·영구 레벨·능력 선택 갱신을 반영한다',()=>{
  const p=newProfile();
  p.pets.wolf=19;p.pet='wolf';
  begin(p,1,'story',13);
  const initial=combatStats(p);
  assert.equal(initial,combatStats(p));
  p.pets.wolf++;
  assert.equal(combatStats(p).companion.level,2);
  const beforeMastery=combatStats(p).damage;
  p.mastery.bow=45;
  assert.equal(combatStats(p).damage,beforeMastery+1);
  p.xp=65;
  assert.ok(combatStats(p).hp>initial.hp);
  p.active.phase='ability';p.active.choices=['power'];
  assert.ok(selectAbility(p,'power'));
  assert.ok(combatStats(p).damage>beforeMastery+1);
  assert.deepEqual(combatStats(p),stats(p,p.active.growth));
});

test('MyDesk 하위 경로와 복귀 경로가 같은 사이트에서 설정된다',()=>{
  const defaults=gameDeployment();
  assert.equal(defaults.route,'/auto-adventure-rpg/');
  assert.equal(defaults.cover,'/auto-adventure-rpg/cover.webp');
  assert.equal(defaults.home,'/');
  const nested=gameDeployment({VITE_MYDESK_GAME_PATH:'/desk/games/adventure',VITE_MYDESK_HOME:'/desk/'});
  assert.equal(nested.route,'/desk/games/adventure/');
  assert.equal(nested.cover,'/desk/games/adventure/cover.webp');
  assert.equal(nested.home,'/desk/');
  for(const value of ['//other.example/','https://other.example/','/../other/','/a/%2e%2e/b','/\\other.example','/desk/?game=1']){
    assert.throws(()=>gameDeployment({VITE_MYDESK_HOME:value}));
  }
});

test('사거리 강화는 주무기 자동 발사 거리와 투사체 비행시간을 늘린다',()=>{
  const normal=weaponTrial('bow',9);
  const upgraded=weaponTrial('bow',9);
  upgraded.active.growth.picks.range=1;
  assert.equal(combatStats(upgraded).weapon.range,9.2);
  step(normal);
  step(upgraded);
  assert.equal(normal.active.shots.length,0);
  assert.ok(upgraded.active.shots.some(shot=>!shot.hostile&&shot.life>9/shot.speed));
});

test('구역 클리어 때 체력 및 보호막이 자동 회복되지 않는다',()=>{
  const profile=prepare();
  const run=profile.active;
  run.room=2;
  run.growth.picks={regen:4,barrier:4};
  run.p.hp=30;
  run.p.shield=0;
  run.t=8;
  run.enemies=[];
  run.spawnQueue=[];
  run.rest=1.15;
  step(profile);
  assert.equal(run.phase,'ability');
  assert.equal(run.p.hp,30);
  assert.equal(run.p.shield,0);
  assert.equal(Object.hasOwn(run,'potions'),false);
});

test('활은 이동을 멈춘 뒤 발사하고 발사 직후 잠깐 정지한다',()=>{
  const p=weaponTrial('bow',5), run=p.active;
  run.p.vx=2;
  step(p);
  assert.equal(run.shots.length,0);
  for(let i=0;i<60&&!run.shots.length;i++)step(p);
  assert.ok(run.shots.length>0);
  assert.equal(Math.hypot(run.p.vx,run.p.vz),0);
  const {x,z}=run.p;
  for(let i=0;i<6;i++)step(p);
  assert.equal(run.p.x,x);
  assert.equal(run.p.z,z);
});

test('3구역은 갈림길 없이 상단 문으로 빠르게 이동하며 사거리 강화를 제공한다',()=>{
  const profile=prepare(),run=profile.active;
  run.room=3;run.enemies=[];run.p.x=0;run.p.z=-12;
  step(profile);
  assert.ok(run.choices.includes('range'));
  assert.ok(selectAbility(profile,'range'));
  step(profile);
  assert.ok(Math.hypot(run.p.vx,run.p.vz)>combatStats(profile).movement*2);
  until(profile,p=>p.active.room===4,600);
  assert.equal(profile.active.phase,'fight');
});

test('강화 후보는 초반 기본 능력부터 다음 구역과 지역에서 점진적으로 늘어난다',()=>{
  const first=availableUpgrades(1,1).map(a=>a.id);
  assert.deepEqual(first,['range','power','rapid','fleet','vital','guard']);
  assert.ok(availableUpgrades(1,5).some(a=>a.id==='pierce'));
  assert.equal(availableUpgrades(1,14).some(a=>a.id==='frost'),false);
  assert.ok(availableUpgrades(2,1).some(a=>a.id==='frost'));
  assert.deepEqual(availableUpgrades(6,1),abilities);
});

test('실제 투사체 명중 위치에만 짧은 타격 섬광을 기록한다',()=>{
  const p=weaponTrial('pistol',3),run=p.active;
  step(p);
  assert.ok(run.shots.length>0);
  assert.equal(run.effects.some(effect=>effect.kind==='impact-enemy'),false);
  for(let i=0;i<30&&!run.effects.some(effect=>effect.kind==='impact-enemy');i++)step(p);
  assert.ok(run.effects.some(effect=>effect.kind==='impact-enemy'&&effect.t>0&&effect.t<.17));
});

test('원거리 모험가는 안전할 때 여러 번 같은 자리에서 쏘고 가까운 적에게서 물러난다',()=>{
  const profile=weaponTrial('bow',5),run=profile.active;
  const target=run.enemies[0];
  target.frozenUntil=90;
  let launches=0;
  for(let i=0;i<145;i++){
    step(profile);
    if(run.p.wind===.19)launches++;
  }
  assert.ok(launches>=3);
  assert.equal(run.p.x,0);
  assert.equal(run.p.z,0);
  target.x=1.5;
  for(let i=0;i<20;i++)step(profile);
  assert.ok(run.p.retreating);
  assert.ok(run.p.x<-.3);
  assert.equal(run.p.action,'거리 벌리기');
});

test('다중 발사 강화를 중복 선택할 때마다 실제 화살이 한 발씩 늘어난다',()=>{
  const profile=weaponTrial('bow',5),run=profile.active;
  for(let rank=1;rank<=5;rank++){
    run.phase='ability';run.choices=['multi'];
    assert.ok(selectAbility(profile,'multi'));
    run.shots=[];run.p.cool=0;run.p.fireHold=0;
    step(profile);
    assert.equal(run.shots.filter(shot=>shot.source==='주무기').length,rank+1);
  }
});

test('늑대가 빠르게 추격하고 궁수와 골렘은 서로 다른 느린 속도로 접근한다',()=>{
  const approach=type=>{
    const profile=weaponTrial('bow',8);
    const {p,enemies}=profile.active;
    p.cool=90;
    enemies[0].type=type;
    const before=enemies[0].x;
    step(profile);
    return (before-enemies[0].x)/balance.step;
  };
  const [wolf,slime,archer,golem]=['wolf','slime','archer','golem'].map(approach);
  assert.ok(wolf>2*slime&&slime>archer&&archer>golem&&golem>0);
  assert.ok(wolf<2.85&&archer<1);
});

test('영구 강화는 1포인트를 쓰고 무작위 능력을 한 단계 올리며 저장 후 전투에도 적용된다',()=>{
  const initial=newProfile();
  assert.equal(rollPermanentAbility(initial),null);
  initial.abilityPoints=2;
  const first=rollPermanentAbility(initial,()=>0);
  const second=rollPermanentAbility(first.profile,()=>.999);
  assert.equal(first.id,'STR');
  assert.equal(second.id,'range');
  assert.equal(initial.abilityPoints,2);
  assert.equal(second.profile.abilityPoints,0);
  const restored=parseSave(JSON.stringify(second.profile)).profile;
  assert.equal(stats(restored).STR,stats(initial).STR+1);
  assert.ok(stats(restored).weapon.range>stats(initial).weapon.range);
  begin(restored,1,'story',91);
  restored.abilityPoints=1;
  assert.equal(rollPermanentAbility(restored,()=>0),null);
  restored.active.p.hp=0;
  step(restored);
  assert.equal(restored.result.abilityPoints,0);
  assert.equal(restored.abilityPoints,1);
  assert.deepEqual(restored.permanentAbilityRanks,{STR:1,range:1});
});

test('이전 저장에는 포인트 기본값을 채우고 최대 단계의 능력은 뽑지 않는다',()=>{
  const profile=newProfile();
  delete profile.abilityPoints;
  delete profile.permanentAbilityRanks;
  const {profile:restored}=parseSave(JSON.stringify(profile));
  assert.equal(restored.abilityPoints,0);
  restored.abilityPoints=1;
  restored.permanentAbilityRanks={STR:permanentAbilityMax};
  assert.equal(rollPermanentAbility(restored,()=>0).id,'DEX');
  restored.permanentAbilityRanks=Object.fromEntries(Object.keys(permanentAbilities).map(id=>[id,permanentAbilityMax]));
  assert.equal(rollPermanentAbility(restored),null);
});
