import test from 'node:test';import assert from 'node:assert/strict';
import {SnakeGame,sameCell} from '../snake/model.mjs';import {readRankings,recordRanking,RANKING_KEY} from '../snake/rankings.mjs';
const fresh=()=>{const g=new SnakeGame({},()=>.2);g.start();return g;};
test('apple frenzy adds twelve unique unoccupied apples and ends after ten active seconds',()=>{const g=fresh();g.startFrenzy();assert.equal(g.frenzyLeft,10);assert.equal(g.bonusApples.length,12);assert.equal(new Set(g.bonusApples.map(p=>p.x+','+p.y)).size,12);assert.ok(g.bonusApples.every(p=>!sameCell(p,g.food)&&!g.snake.some(n=>sameCell(n,p))));g.advanceEvents(9.9);assert.ok(g.frenzyLeft>0);g.advanceEvents(.11);assert.equal(g.frenzyLeft,0);assert.equal(g.bonusApples.length,0);});
test('random frenzy uses active time and pauses cannot consume bonus time',()=>{const g=new SnakeGame({frenzyCooldown:0},()=>0);g.start();g.advanceEvents(.1);assert.equal(g.frenzyLeft,10);g.pause();g.update(10);assert.equal(g.frenzyLeft,10);});
test('bonus apples award the normal ten points and growth without eating bombs',()=>{const g=fresh();g.startFrenzy();g.bonusApples[0]={x:g.snake[0].x+1,y:g.snake[0].y};g.step();assert.equal(g.score,10);assert.equal(g.snake.length,5);assert.equal(g.bonusApples.length,12);});
test('100/200/300 point bosses require 3/6/9 bombs, get faster, and spawn away from the snake',()=>{const g=fresh(),intervals=[];for(let level=1;level<=3;level++){g.boss=null;g.stage=level;g.nextBossScore=level*100;g.score=level*100;g.ensureBoss();assert.equal(g.boss.level,level);assert.equal(g.boss.required,level*3);intervals.push(g.boss.moveEvery);assert.ok(!g.bossCells().some(p=>g.snake.some(n=>sameCell(n,p))));assert.ok(Math.abs(g.boss.x-g.snake[0].x)+Math.abs(g.boss.y-g.snake[0].y)>=7);}assert.ok(intervals[0]>intervals[1]&&intervals[1]>intervals[2]);});
test('only one boss exists at a time and crossing further thresholds queues fights',()=>{const g=fresh();g.score=100;g.ensureBoss();const boss=g.boss;g.score=300;g.ensureBoss();assert.equal(g.boss,boss);assert.equal(g.nextBossScore,200);});
test('bombs spawn only while fighting, avoid occupied cells, and the third bomb defeats first boss',()=>{const g=fresh();g.advanceEvents(1);assert.equal(g.bomb,null);g.score=100;g.ensureBoss();g.boss.moveEvery=999;g.advanceEvents(.1);assert.ok(g.bomb);assert.ok(!g.snake.some(p=>sameCell(p,g.bomb)));assert.ok(!g.bossCells().some(p=>sameCell(p,g.bomb)));for(let i=0;i<3;i++){g.bomb={x:g.snake[0].x+1,y:g.snake[0].y};g.step();assert.equal(g.boss.collected,i);assert.equal(g.bombFlights.length,1);g.advanceBombs(g.config.bombFlightSeconds);if(i<2){assert.equal(g.boss.collected,i+1);assert.equal(g.bombTimer,g.config.bombInterval);}}assert.equal(g.boss,null);assert.equal(g.defeatedBosses,1);assert.equal(g.score,100);assert.equal(g.snake.length,4);});
test('touching a boss and a moving boss hitting the body both cost exactly one life',()=>{const g=fresh();g.boss={x:13,y:12,size:2,level:1,required:3,collected:0,ticks:0,moveEvery:9};g.step();assert.equal(g.lives,2);assert.equal(g.deathRecords[0].cause,'보스 충돌');g.step();assert.equal(g.lives,2);const h=fresh();h.boss={x:13,y:12,size:2,level:1,required:3,collected:0,ticks:0,moveEvery:1};h.moveBoss();assert.equal(h.lives,2);});
test('respawn relocates the boss safely and retains collected bombs and score',()=>{const g=fresh();g.score=100;g.ensureBoss();g.boss.collected=2;g.crash('벽 / 몸 충돌');g.update(1);assert.equal(g.boss.collected,2);assert.equal(g.score,100);assert.ok(!g.bossCells().some(p=>g.snake.some(n=>sameCell(n,p))));});
test('every life lost records that exact score once before the next life begins',()=>{const g=fresh();g.score=20;g.crash('보스 충돌');g.update(1);g.score=50;g.crash('벽 / 몸 충돌');assert.deepEqual(g.deathRecords.map(r=>r.score),[20,50]);assert.deepEqual(g.deathRecords.map(r=>r.death),[1,2]);});
test('rankings restore in descending score order, retain ties and deduplicate only the same death',()=>{const values=new Map(),s={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)},record=(id,score,time)=>({id,score,time,character:'sprout',cause:'벽 / 몸 충돌',bosses:0});let result=recordRanking(s,record('a',20,1));result=recordRanking(s,record('b',100,2),result.rows);result=recordRanking(s,record('c',100,3),result.rows);result=recordRanking(s,record('a',20,1),result.rows);assert.equal(result.rows.length,3);assert.deepEqual(readRankings(s).map(r=>r.id),['b','c','a']);assert.ok(values.get(RANKING_KEY));const bad={getItem(){throw Error('blocked')},setItem(){throw Error('quota')}};const offline=recordRanking(bad,record('d',200,4),result.rows);assert.equal(offline.saved,false);assert.equal(offline.rows[0].id,'d');});

const fighting=()=>{const g=fresh();g.score=100;g.ensureBoss();g.boss.moveEvery=999;g.bomb={x:g.snake[0].x+1,y:g.snake[0].y};g.step();return g;};
test('a collected bomb travels from the pickup to the moving boss and damages only on arrival',()=>{
 const g=fighting(),b=g.boss,f=g.bombFlights[0];
 assert.deepEqual(g.bombFlightPosition(f),g.snake[0]);assert.equal(b.collected,0);
 g.advanceBombs(.35);const halfway=g.bombFlightPosition(f);assert.ok(halfway.x!==f.start.x||halfway.y!==f.start.y);assert.equal(b.collected,0);
 b.x=2;b.y=4;g.advanceBombs(.35);
 assert.equal(b.collected,1);assert.equal(g.bombFlights.length,0);assert.equal(g.bombImpacts.length,1);
 assert.equal(g.bombImpacts[0].x,2.5);assert.ok(Math.abs(g.bombImpacts[0].y-4.5)<1e-12);
 g.advanceBombs(.5);assert.equal(b.collected,1);assert.equal(g.bombImpacts.length,0);
});
test('flight and health freeze while paused or respawning and reset clears combat effects',()=>{
 const g=fighting(),f=g.bombFlights[0];g.update(.1);const elapsed=f.elapsed;g.pause();g.update(5);assert.equal(f.elapsed,elapsed);assert.equal(g.boss.collected,0);
 g.resume();g.crash('벽 / 몸 충돌');g.update(.4);assert.equal(f.elapsed,elapsed);g.update(.7);assert.equal(f.elapsed,elapsed);
 g.update(.1);assert.ok(f.elapsed>elapsed);assert.equal(g.boss.collected,0);
 g.reset();assert.equal(g.bombFlights.length,0);assert.equal(g.bombImpacts.length,0);assert.equal(g.boss,null);
});
test('overlapping finishing hits defeat once, remove leftover bombs and cannot damage the next boss',()=>{
 const g=fighting(),b=g.boss;b.collected=2;
 g.bombFlights.push({...g.bombFlights[0],start:{...g.snake[0]}});g.bomb={x:0,y:0};
 g.advanceBombs(1);assert.equal(g.defeatedBosses,1);assert.equal(b.collected,3);assert.equal(g.bombFlights.length,0);assert.equal(g.bomb,null);
 assert.equal(g.phase,'stageclear');assert.ok(g.advanceStage());g.score=200;g.ensureBoss();assert.equal(g.boss.required,6);g.advanceBombs(1);assert.equal(g.boss.collected,0);assert.equal(g.defeatedBosses,1);
});
test('the final in-flight bomb reserves its hit instead of spawning surplus ammunition',()=>{
 const g=fighting();g.boss.collected=2;g.bombTimer=0;g.advanceEvents(.1);assert.equal(g.bomb,null);
});

const nextStage=()=>{const g=fresh();g.phase='stageclear';g.pendingStage=2;g.advanceStage();return g;};
test('next-stage immunity lasts five active seconds and reset does not grant it',()=>{
 const g=nextStage();assert.equal(g.invincibleLeft,5);g.pause();g.update(30);assert.equal(g.invincibleLeft,5);g.resume();
 for(let i=0;i<19;i++)g.update(.25);assert.equal(g.invincibleLeft,.25);assert.equal(g.lives,3);
 g.update(.25);assert.equal(g.invincible,false);g.snake=[{x:23,y:5},{x:22,y:5}];g.direction='right';g.step();assert.equal(g.lives,2);assert.equal(g.deathRecords.length,1);
 g.reset(3);g.start();assert.equal(g.invincibleLeft,0);
});
test('immunity protects all collisions, keeps wall wrapping in bounds and preserves food growth',()=>{
 const g=nextStage();g.snake=[{x:23,y:5},{x:22,y:5},{x:21,y:5},{x:20,y:5}];g.food={x:0,y:5};g.step();
 assert.deepEqual(g.snake[0],{x:0,y:5});assert.equal(g.snake.length,5);assert.equal(g.score,10);assert.equal(g.lives,3);
 g.snake=[{x:5,y:5},{x:5,y:6},{x:6,y:6},{x:6,y:5},{x:6,y:4}];g.food={x:0,y:0};g.step();assert.deepEqual(g.snake[0],{x:6,y:5});assert.equal(g.lives,3);
 g.boss={x:7,y:5,size:2,ticks:0,moveEvery:1};g.step();g.crash('보스 충돌');assert.equal(g.lives,3);assert.equal(g.deathRecords.length,0);
 g.advanceEvents(5);g.crash('보스 충돌');assert.equal(g.lives,2);
});
