import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalSave, parseSave } from '../src/save-data.js';
import { newProfile } from '../src/profile.js';
import { begin, step } from '../src/combat.js';

const key='profile';
function storage(){
  const map=new Map();
  return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
}
test('이전 기기 저장은 기존 장비·재화를 보존하며 새 설정 기본값을 채운다',()=>{
  const profile=newProfile();
  profile.gold=72;delete profile.settings;delete profile.presets;
  const restored=parseSave(JSON.stringify(profile));
  assert.equal(restored.state,'ready');
  assert.equal(restored.profile.gold,72);
  assert.deepEqual(restored.profile.gear,profile.gear);
  assert.deepEqual(restored.profile.settings,newProfile().settings);
  assert.deepEqual(restored.profile.presets,{});
});
test('손상 저장을 덮어쓰지 않고 복원 시 원본을 별도로 보존한다',()=>{
  const device=storage(),p=newProfile();
  p.gold=40;
  assert.ok(createLocalSave(device,key).save(p));
  device.setItem(key,'{broken');
  const loaded=createLocalSave(device,key);
  assert.equal(loaded.load().state,'invalid');
  assert.equal(loaded.save(newProfile()),false);
  assert.equal(device.getItem(key),'{broken');
  assert.ok(loaded.restore('{broken'));
  assert.equal(device.getItem(key+':recovery'),'{broken');
  assert.equal(loaded.load().profile.gold,40);
});
test('새 버전과 다른 탭의 진행을 오래된 로컬 저장으로 덮어쓰지 않는다',()=>{
  const device=storage(),p=newProfile();
  const writer=createLocalSave(device,key);
  assert.ok(writer.save(p));
  const newer=JSON.stringify({...p,schema:p.schema+1});
  device.setItem(key,newer);
  assert.equal(writer.save(p),false);
  assert.equal(writer.load().state,'incompatible');
  assert.equal(writer.restore(newer),false);
  assert.equal(device.getItem(key),newer);
});
test('실행 중인 전투와 소켓이 있는 장비도 검증 후 저장에서 이어진다',()=>{
  const profile=newProfile();
  begin(profile,1,'story',123);
  for(let i=0;i<65;i++)step(profile);
  const raw=JSON.stringify(profile);
  const result=parseSave(raw);
  assert.equal(result.state,'ready');
  assert.equal(result.profile.active.id,profile.active.id);
  assert.equal(result.profile.active.p.hp,profile.active.p.hp);
  step(result.profile);
  assert.ok(result.profile.active.t>=profile.active.t);
});
test('초기화는 자동 백업 주기 중에도 이전 백업을 교체한다',()=>{
  const device=storage(),p=newProfile();
  const writer=createLocalSave(device,key,{clock:()=>100});
  p.gold=99;
  assert.ok(writer.save(p));
  const fresh=newProfile();
  assert.ok(writer.save(fresh,{checkpoint:true}));
  assert.equal(writer.load().profile.gold,fresh.gold);
  assert.equal(parseSave(device.getItem(key+':backup')).profile.gold,fresh.gold);
});

test('새 웨이브의 적은 먼 거리에서 시작하고 저장을 불러와도 연속적으로 접근한다',()=>{
  const profile=newProfile();
  begin(profile,1,'story',123);
  const first=profile.active.enemies[0];
  const start=structuredClone(first);
  assert.ok(Math.hypot(start.x,start.z)>=38);
  assert.equal(start.entering,true);
  step(profile);
  assert.ok(Math.hypot(first.x-start.x,first.z-start.z)<.3);
  const restored=parseSave(JSON.stringify(profile)).profile;
  for(let i=0;i<300;i++)step(restored);
  const arrived=restored.active.enemies.find(enemy=>enemy.id===start.id);
  assert.equal(arrived?.entering,false);
});

test('전방 분산, 시간차, 측면 집중 웨이브가 모두 등장하고 예약된 적은 재접속 후 나타난다',()=>{
  const spread=newProfile(),stagger=newProfile(),group=newProfile();
  begin(spread,1,'story',91);
  begin(stagger,1,'story',6000);
  begin(group,1,'story',65000);
  assert.equal(spread.active.enemies.length,4);
  const angle=enemy=>Math.atan2(enemy.z,enemy.x);
  const span=profile=>{
    const angles=profile.active.enemies.map(angle);
    return Math.max(...angles)-Math.min(...angles);
  };
  assert.ok(spread.active.enemies.every(enemy=>enemy.z< -46));
  assert.ok(span(spread)>.23);
  assert.equal(group.active.enemies.length,4);
  assert.ok(span(group)<.10);
  assert.equal(stagger.active.enemies.length,1);
  assert.equal(stagger.active.spawnQueue.length,3);
  stagger.active.enemies=[];
  const restored=parseSave(JSON.stringify(stagger)).profile;
  step(restored);
  assert.equal(restored.active.wave,1);
  assert.equal(restored.active.enemies.length,0);
  for(let tick=0;tick<360;tick++)step(restored);
  assert.equal(restored.active.wave,1);
  assert.equal(restored.active.spawnQueue.length,0);
  assert.equal(restored.active.enemies.length+restored.active.log.kill,3);
});
