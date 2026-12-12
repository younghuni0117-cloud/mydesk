import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLocalSave, parseSave } from '../src/save-data.js';
import { newProfile } from '../src/profile.js';
import { begin, selectAbility, step } from '../src/combat.js';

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

test('적은 방 진입 시 배치되며 단일 유형과 한 종류가 추가된 편성이 모두 나온다',()=>{
  const variants=new Set();
  for(let seed=1;seed<=50;seed++){
    const profile=newProfile();
    begin(profile,1,'story',seed*987);
    const {enemies,p,spawnQueue}=profile.active;
    assert.equal(spawnQueue.length,0);
    assert.ok(enemies.every(enemy=>enemy.z<p.z&&!enemy.entering));
    variants.add(new Set(enemies.map(enemy=>enemy.type)).size);
  }
  assert.ok(variants.has(1)&&variants.has(2));
});

test('마지막 적을 처치한 뒤 강화 선택을 저장할 수 있고 문까지 이동해야 다음 방에 도착한다',()=>{
  const profile=newProfile();
  begin(profile,1,'story',123);
  const run=profile.active;
  run.enemies=[];
  step(profile);
  assert.equal(run.gateOpen,true);
  assert.equal(run.phase,'ability');
  assert.equal(run.choices.length,3);
  const restored=parseSave(JSON.stringify(profile)).profile;
  assert.deepEqual(restored.active.choices,run.choices);
  assert.ok(selectAbility(restored,run.choices[0]));
  step(restored);
  assert.equal(restored.active.room,1);
  for(let i=0;i<2400&&restored.active.room===1;i++)step(restored);
  assert.equal(restored.active.room,2);
  assert.ok(restored.active.enemies.length>0);
});
