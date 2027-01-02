import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {formatYear,advanceYear} from '../src/core/data.js';
import {freshSave} from '../src/core/save.js';
import {completeMission,upgradeCost,purchase} from '../src/systems/progression.js';
const read=name=>JSON.parse(readFileSync(new URL(`../data/${name}.json`,import.meta.url)));
const data={missions:read('missions'),chapters:read('chapters'),weapons:read('weapons'),enemies:read('enemies'),upgrades:read('upgrades')};
test('첫 챕터의 열 미션과 모든 참조가 유효하다',()=>{assert.equal(data.missions.length,10);for(let i=0;i<10;i++){const m=data.missions[i];assert.equal(m.number,i+1);assert.equal(m.year,-10000+i*10);assert.ok(data.chapters.some(c=>c.id===m.chapterId));for(const wave of m.waves)for(const entry of wave.enemies)assert.ok(data.enemies.some(e=>e.id===entry.enemyId))}assert.ok(data.missions[9].waves.some(w=>w.enemies.some(e=>e.enemyId==='giant-bear')))});
test('BC에서 AD로 연도가 0 없이 넘어간다',()=>{assert.equal(formatYear(advanceYear(-1,1)),'AD 1');assert.equal(formatYear(advanceYear(1,-1)),'BC 1');assert.throws(()=>formatYear(0))});
test('성공 시 다음 미션과 무기가 해금되고 실패 시 성장이 유지된다',()=>{const save=freshSave();save.points=120;const stats={distance:100,kills:2};completeMission(save,data,data.missions[0],stats,false);assert.equal(save.points,120);assert.deepEqual(save.unlocked,['m01']);for(let i=0;i<10;i++)completeMission(save,data,data.missions[i],stats,true);assert.equal(save.completed.length,10);assert.ok(save.ownedWeapons.includes('stone-spear'));assert.ok(save.chapterUnlocked);assert.ok(save.points>=380)});
test('강화 비용이 증가하고 구매 후 포인트가 차감된다',()=>{const save=freshSave();save.points=100;const def=data.upgrades.character[0];assert.ok(upgradeCost(def,1)>upgradeCost(def,0));assert.ok(purchase(save,data,'character','vitality'));assert.equal(save.characterLevels.vitality,1);assert.ok(save.points<100)});

test('다음 챕터 데이터만 추가해도 첫 미션이 해금된다',()=>{const save=freshSave();const extension={...data,chapters:[...data.chapters,{id:'next-century',eraId:'paleolithic',name:'새 챕터',missionIds:['m11'],completionReward:100}],missions:[...data.missions,{id:'m11',chapterId:'next-century',number:1,year:-9900}]};for(const mission of data.missions)completeMission(save,extension,mission,{distance:100,kills:1},true);assert.ok(save.unlocked.includes('m11'));assert.equal(save.currentMission,'m11')});
