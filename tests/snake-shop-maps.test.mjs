import test from 'node:test';
import assert from 'node:assert/strict';
import {SnakeGame,sameCell} from '../snake/model.mjs';
import {MAPS,mapObstacles} from '../snake/maps.mjs';
import {SHOP_KEY,SHOP_ITEMS,readWallet,cleanWallet,earnCoins,buyItem,equipItem,unlockMap} from '../snake/shop.mjs';

const storage=()=>{const values=new Map();return{values,getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};};
const fresh=()=>{const g=new SnakeGame({},()=>.2);g.start();return g;};
test('coins appear in complete random groups of two or three on distinct free cells',()=>{
 for(const random of [.2,.8]){const g=new SnakeGame({},()=>random);g.start();g.startFrenzy();g.spawnCoins();
  assert.equal(g.coins.length,random<.5?2:3);assert.equal(new Set(g.coins.map(p=>p.x+','+p.y)).size,g.coins.length);
  assert.ok(g.coins.every(p=>![...g.snake,g.food,...g.bonusApples].some(n=>sameCell(n,p))));
  const before=JSON.stringify(g.coins);g.spawnCoins();assert.equal(JSON.stringify(g.coins),before);
 }
});
test('coin collection awards currency only and coin timers freeze during pause and respawn',()=>{
 const g=fresh();g.food={x:0,y:0};g.coins=[{x:g.snake[0].x+1,y:g.snake[0].y}];g.step();
 assert.equal(g.coinsEarned,1);assert.equal(g.coins.length,0);assert.equal(g.score,0);assert.equal(g.snake.length,4);
 const timer=g.coinCooldown;g.pause();g.update(2);assert.equal(g.coinCooldown,timer);
 g.resume();g.crash('test');g.update(.2);assert.equal(g.coinCooldown,timer);
});
test('coin spawn probability uses active time and insufficient space cannot produce a one-coin batch',()=>{
 const g=new SnakeGame({coinCooldown:0},()=>0);g.start();g.advanceEvents(.1);assert.equal(g.coins.length,2);
 const h=new SnakeGame({columns:8,rows:8},()=>.2);h.snake=Array.from({length:62},(_,i)=>({x:i%8,y:Math.floor(i/8)}));h.food={x:6,y:7};h.spawnCoins();assert.equal(h.coins.length,0);
});
test('all themed maps have no obstacles and every walking cell is connected',()=>{
 for(const map of MAPS.slice(1,4)){
  const hazards=mapObstacles(map.id,24,24,()=>.2),blocked=new Set(hazards.map(p=>p.y*24+p.x));
  assert.equal(hazards.length,0);assert.equal(hazards.length,map.count);assert.ok(hazards.every((p,i)=>hazards.slice(i+1).every(q=>Math.hypot(p.x-q.x,p.y-q.y)>=6)));assert.equal(blocked.size,hazards.length);assert.ok(hazards.every(p=>p.kind===map.hazard&&Math.abs(p.y-12)>2));
  const seen=new Set([0]),queue=[0];for(let i=0;i<queue.length;i++){const n=queue[i],x=n%24,y=Math.floor(n/24);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy,k=ny*24+nx;if(nx>=0&&nx<24&&ny>=0&&ny<24&&!seen.has(k)&&!blocked.has(k)){seen.add(k);queue.push(k);}}}
  assert.equal(seen.size,576-hazards.length);
 }
});
test('former grass, crab and rock cells can be crossed without losing a life',()=>{
 for(let stage=2;stage<=4;stage++){
  const g=fresh();g.reset(stage);g.start();g.food={x:0,y:0};g.snake=[{x:1,y:2},{x:0,y:2}];g.direction='right';g.step();
  assert.equal(g.lives,3);assert.equal(g.phase,'running');assert.deepEqual(g.snake[0],{x:2,y:2});assert.equal(g.obstacles.length,0);
 }
});
test('boss defeat unlocks the next stage and advancing preserves score, lives and earned coins',()=>{
 const g=fresh();g.score=100;g.coinsEarned=7;g.lives=2;g.ensureBoss();const b=g.boss;b.collected=2;g.bombFlights=[{boss:b,start:{...g.snake[0]},elapsed:0,duration:.7}];g.advanceBombs(.7);
 assert.equal(g.phase,'stageclear');assert.equal(g.pendingStage,2);const snake=JSON.stringify(g.snake);g.update(10);assert.equal(JSON.stringify(g.snake),snake);
 assert.ok(g.advanceStage());assert.equal(g.stage,2);assert.equal(g.score,100);assert.equal(g.lives,2);assert.equal(g.coinsEarned,7);assert.equal(g.obstacles.length,0);assert.equal(g.boss,null);assert.equal(g.advanceStage(),false);
 g.score=200;g.ensureBoss();assert.equal(g.boss.required,6);
});
test('every next map keeps a long snake, its direction and safe movement; deaths still reset length',()=>{
 const g=fresh(),path=Array.from({length:100},(_,i)=>({x:Math.floor(i/24)%2?23-i%24:i%24,y:Math.floor(i/24)}));
 g.snake=path.reverse();g.direction='right';g.foods=96;
 for(let stage=2;stage<=5;stage++){
  const before=JSON.stringify(g.snake);g.phase='stageclear';g.pendingStage=stage;assert.ok(g.advanceStage());
  assert.equal(g.snake.length,100);assert.equal(JSON.stringify(g.snake),before);assert.equal(g.direction,'right');assert.deepEqual(g.previous,g.snake);
  assert.ok(!g.snake.some(p=>sameCell(p,g.food)));assert.ok(!g.bossCells().some(p=>g.snake.some(n=>sameCell(n,p))));
 }
 g.boss=null;g.completed=true;g.food={x:23,y:23};g.step();assert.equal(g.snake.length,100);assert.equal(g.lives,3);
 g.advanceEvents(5);g.crash('test');g.update(1);assert.equal(g.snake.length,g.config.initialLength);
});
test('giant worm has moving collision segments and thirty actual bomb impacts are required',()=>{
 const g=fresh();g.reset(5);g.start();const b=g.boss;assert.equal(b.kind,'giant');assert.equal(b.required,30);assert.equal(b.segments.length,7);
 const oldHead={x:b.x,y:b.y};b.ticks=b.moveEvery-1;g.moveBoss();assert.deepEqual(b.segments[0],oldHead);
 assert.ok(g.bossCells().every(p=>p.x>=0&&p.x<24&&p.y>=0&&p.y<24));
 for(let i=0;i<30;i++){g.bombFlights.push({boss:b,start:{...g.snake[0]},elapsed:0,duration:.7});g.advanceBombs(.7);if(i<29){assert.equal(g.phase,'running');assert.equal(b.collected,i+1);}}
 assert.equal(g.boss,null);assert.equal(g.phase,'won');assert.equal(g.completed,true);assert.equal(g.defeatedBosses,1);assert.equal(g.pendingStage,null);
 const h=fresh();h.boss={kind:'giant',x:0,y:0,size:2,segments:[{x:13,y:12}],required:30,collected:0};h.step();assert.equal(h.lives,2);assert.equal(h.lastEvent,'collision');
});
test('coin purchases, equipment and stage unlocks restore without touching old character data',()=>{
 const s=storage();s.setItem('mydesk.snake.character.v1','peach');let w=earnCoins(s,readWallet(s),100).wallet;
 assert.deepEqual(SHOP_ITEMS.map(i=>i.price),[15,25,35,50,80]);w=buyItem(s,w,'bow').wallet;assert.equal(w.coins,85);
 const duplicate=buyItem(s,w,'bow');assert.equal(duplicate.wallet.coins,85);assert.ok(duplicate.error);
 assert.ok(equipItem(s,w,'wizard').error);w=equipItem(s,w,'bow').wallet;assert.equal(w.accessory,'bow');w=buyItem(s,w,'mint').wallet;w=equipItem(s,w,'mint').wallet;
 assert.equal(w.coins,35);assert.equal(w.character,'mint');w=unlockMap(s,w,4).wallet;w=unlockMap(s,w,2).wallet;assert.equal(w.unlockedStage,4);
 assert.deepEqual(readWallet(s),w);assert.equal(s.getItem('mydesk.snake.character.v1'),'peach');
 const poor=buyItem(s,w,'ember');assert.ok(poor.error);assert.equal(poor.wallet.coins,35);assert.ok(!poor.wallet.owned.includes('ember'));
 const noHat=equipItem(s,w,'bow');assert.equal(noHat.wallet.accessory,null);
});
test('malformed wallets and blocked storage are safe without deleting session earnings',()=>{
 const s=storage();s.setItem(SHOP_KEY,'{broken');assert.equal(readWallet(s).coins,0);
 const bad=cleanWallet({coins:-20,owned:['bow','bow','unknown'],character:'mint',accessory:'bow',unlockedStage:999});assert.deepEqual(bad,{version:1,coins:0,owned:['bow'],character:null,accessory:'bow',unlockedStage:1});
 const blocked={getItem(){throw Error('blocked')},setItem(){throw Error('quota')}};let r=earnCoins(blocked,readWallet(blocked),20);assert.equal(r.saved,false);assert.equal(r.wallet.coins,20);
 r=buyItem(blocked,r.wallet,'bow');assert.equal(r.saved,false);assert.equal(r.wallet.coins,5);assert.deepEqual(r.wallet.owned,['bow']);
 assert.equal(earnCoins(s,r.wallet,-1).wallet.coins,5);
});
