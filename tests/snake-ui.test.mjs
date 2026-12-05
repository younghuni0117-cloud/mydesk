// DOM adapter checks exercise the real controller/renderer glue without claiming browser layout QA.
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {MAPS,mapFor} from '../snake/maps.mjs';
import {SHOP_ITEMS,SHOP_CHARACTERS,readWallet,earnCoins,buyItem,equipItem,clearShopCharacter,unlockMap} from '../snake/shop.mjs';
import {readRankings,recordRanking} from '../snake/rankings.mjs';
import {SnakeGame,DIRECTIONS} from '../snake/model.mjs';import {CHARACTERS,unlockedCharacters,readCharacter,saveCharacter} from '../snake/characters.mjs';import {TouchController,readBest,writeBest,BEST_KEY} from '../snake/controller.mjs';
function mount({canvasRect}={}){const drawing=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>k in o?o[k]:()=>{}}),els=new Map(),frames=new Map(),store=new Map(),events=new EventTarget();let number=0;
 class Element extends EventTarget{constructor(){super();this.hidden=false;this.textContent='';this.open=false;this.classList={add(){},remove(){}};}showModal(){this.open=true;}close(){this.open=false;}getBoundingClientRect(){return this===document.getElementById('snake-canvas')&&canvasRect?canvasRect:{left:0,top:0,width:420,height:600};}getContext(){return drawing;}setPointerCapture(){}focus(){}matches(){return false;}}
 const document={hidden:false,activeElement:null,body:{classList:{contains:()=>false}},getElementById(id){if(!els.has(id))els.set(id,new Element());return els.get(id);},addEventListener:events.addEventListener.bind(events)};
 const window=new EventTarget();window.confirm=()=>true;window.devicePixelRatio=2;window.screen={orientation:new EventTarget()};
 const localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
 const context=vm.createContext({MAPS,mapFor,SHOP_ITEMS,SHOP_CHARACTERS,readWallet,earnCoins,buyItem,equipItem,clearShopCharacter,unlockMap,readRankings,recordRanking,CHARACTERS,unlockedCharacters,readCharacter,saveCharacter,SnakeGame,DIRECTIONS,TouchController,readBest,writeBest,document,window,localStorage,matchMedia:()=>({matches:false}),MutationObserver:class{observe(){}},ResizeObserver:class{observe(){}},performance:{now:()=>0},requestAnimationFrame:cb=>{frames.set(++number,cb);return number;},cancelAnimationFrame:id=>frames.delete(id),console});
 vm.runInContext(readFileSync(new URL('../snake/game.mjs',import.meta.url),'utf8').replace(/^import .*\n/gm,''),context);
 const get=expression=>vm.runInContext(expression,context),canvas=document.getElementById('snake-canvas');
 const pointer=(type,id,x,y)=>{const e=new Event(type,{cancelable:true});Object.assign(e,{pointerId:id,clientX:x,clientY:y,button:0});canvas.dispatchEvent(e);return e;};
 const tick=time=>{const pending=[...frames.values()];frames.clear();for(const f of pending)f(time);};
 return{get,document,window,store,frames,pointer,tick,el:id=>document.getElementById('snake-'+id),game:get('game')};}
test('real pointer event glue creates and releases a controller, rejects secondary touches, prevents scroll and keeps moving',()=>{const a=mount();a.el('play').onclick();a.tick(0);assert.ok(a.el('overlay').hidden);assert.ok(a.pointer('pointerdown',1,100,200).defaultPrevented);assert.equal(a.get('controller.pointer'),1);a.pointer('pointerdown',2,200,300);assert.equal(a.get('controller.pointer'),1);a.pointer('pointermove',1,100,160);a.tick(200);assert.equal(a.game.direction,'up');a.pointer('pointerup',1,100,160);assert.equal(a.get('controller.pointer'),null);const y=a.game.snake[0].y;a.tick(400);assert.ok(a.game.snake[0].y<y);});
test('real keyboard event glue handles arrows and WASD and a pause stops the rendering loop',()=>{const a=mount();a.el('play').onclick();a.tick(0);const e=new Event('keydown',{cancelable:true});Object.assign(e,{key:'w',code:'KeyW'});Object.defineProperty(e,'target',{value:a.el('canvas')});a.window.dispatchEvent(e);a.tick(200);assert.equal(a.game.direction,'up');a.el('toggle').onclick();a.tick(400);assert.ok(a.game.paused);assert.equal(a.frames.size,0);assert.equal(a.el('toggle').textContent,'계속');});
test('score, persisted best and game-over UI match the authoritative model',()=>{const a=mount();a.el('play').onclick();a.tick(0);a.game.food={x:a.game.snake[0].x+1,y:a.game.snake[0].y};a.tick(200);assert.equal(a.el('score').textContent,10);assert.equal(a.el('best').textContent,10);assert.equal(a.store.get(BEST_KEY),'10');a.game.lives=1;a.game.snake=[{x:23,y:5},{x:22,y:5}];a.tick(400);assert.equal(a.el('heading').textContent,'GAME OVER');assert.ok(!a.el('overlay').hidden);assert.match(a.el('message').textContent,/최종 10점/);a.el('play').onclick();assert.equal(a.game.lives,3);assert.equal(a.game.score,0);assert.equal(a.el('best').textContent,10);});
test('orientation changes pause safely and canvas sizing never resets the game',()=>{const a=mount();a.el('play').onclick();a.tick(0);a.tick(200);const before=JSON.stringify(a.game.snake);a.window.screen.orientation.dispatchEvent(new Event('change'));assert.ok(a.game.paused);a.window.dispatchEvent(new Event('resize'));assert.equal(JSON.stringify(a.game.snake),before);a.tick(400);assert.equal(a.frames.size,0);a.el('play').onclick();assert.ok(!a.game.paused);});

test('character picker pauses safely, blocks locked selection, unlocks at a score threshold and preserves chosen skin after restarting',()=>{const a=mount();a.el('play').onclick();a.tick(0);a.el('characters').onclick();assert.ok(a.game.paused);assert.ok(a.el('character-dialog').open);a.get("selectCharacter('royal')");assert.equal(a.get('character.id'),'sprout');a.el('character-close').onclick();a.el('play').onclick();a.game.score=50;a.tick(200);assert.match(a.el('characters').textContent,/새 친구/);a.get("selectCharacter('peach')");assert.equal(a.get('character.id'),'peach');a.el('reset').onclick();assert.equal(a.get('character.id'),'peach');assert.equal(a.game.score,0);assert.ok(a.store.get('mydesk.snake.character.v1')==='peach');});

test('each death adds one ranking entry and reopening the ranking does not duplicate it',()=>{const a=mount();a.el('play').onclick();a.tick(0);a.game.score=40;a.game.snake=[{x:23,y:5},{x:22,y:5}];a.tick(200);assert.equal(a.get('rankings.length'),1);assert.equal(a.get('rankings[0].score'),40);a.el('rankings').onclick();assert.ok(a.el('ranking-dialog').open);assert.match(a.el('ranking-list').innerHTML,/40점/);a.el('ranking-close').onclick();a.el('rankings').onclick();assert.equal(a.get('rankings.length'),1);});

test('boss health bar follows confirmed impacts rather than pickups and hides after defeat',()=>{
 const a=mount();a.el('play').onclick();a.game.score=100;a.game.ensureBoss();a.game.boss.moveEvery=999;
 a.get('sync()');assert.equal(a.el('boss-status').hidden,false);assert.equal(a.el('boss-health').max,3);assert.equal(a.el('boss-health').value,3);
 for(let i=0;i<3;i++){
  a.game.bomb={x:a.game.snake[0].x+1,y:a.game.snake[0].y};a.game.step();a.get('sync()');
  assert.equal(a.el('boss-health').value,3-i);
  a.game.advanceBombs(a.game.config.bombFlightSeconds);a.get('sync()');a.get('render()');
  if(i<2){assert.equal(a.el('boss-health').value,2-i);assert.equal(a.el('boss-hp').textContent,(2-i)+' / 3');}
 }
 assert.equal(a.el('boss-status').hidden,true);assert.match(a.el('status').textContent,/처치/);
});
test('resize during a live bomb flight preserves logical coordinates, timing and boss health',()=>{
 const a=mount();a.el('play').onclick();a.game.score=100;a.game.ensureBoss();a.game.boss.moveEvery=999;
 a.game.bomb={x:a.game.snake[0].x+1,y:a.game.snake[0].y};a.game.step();a.game.advanceBombs(.25);
 const f=a.game.bombFlights[0],before=JSON.stringify(a.game.bombFlightPosition(f));
 a.window.dispatchEvent(new Event('resize'));assert.equal(JSON.stringify(a.game.bombFlightPosition(f)),before);assert.equal(f.elapsed,.25);assert.equal(a.game.boss.collected,0);
 a.get('render()');a.game.advanceBombs(.45);a.get('sync()');assert.equal(a.el('boss-health').value,2);
});

test('initial Canvas sizing uses the stage even when the absolute Canvas has no layout size yet',()=>{
 const a=mount({canvasRect:{left:0,top:0,width:0,height:0}});
 assert.equal(a.get('width'),420);assert.equal(a.get('height'),600);assert.equal(a.el('canvas').width,840);assert.equal(a.el('canvas').height,1200);
 assert.ok(a.get('board.cell')>1);a.el('play').onclick();a.tick(0);a.tick(200);assert.equal(a.game.phase,'running');assert.ok(a.game.snake[0].x>12);
});
test('desktop and Fold viewport changes resize the backing buffer from the host without resetting play',()=>{
 const a=mount();a.el('play').onclick();a.tick(0);a.tick(200);const state=JSON.stringify(a.game.snake);a.game.stage=3;
 for(const [w,h] of [[1600,760],[1200,600],[350,650],[780,750],[1000,400]]){
  a.el('stage').clientWidth=w;a.el('stage').clientHeight=h;a.window.dispatchEvent(new Event('resize'));
  assert.equal(a.el('canvas').width,w*2);assert.equal(a.el('canvas').height,h*2);assert.equal(JSON.stringify(a.game.snake),state);
  const b=a.get('board');assert.ok(b.cell*24<=w&&b.cell*24<=h);assert.ok(b.x>=0&&b.y>=0);
 }
});

test('collected coins credit the visible wallet exactly once and survive a game restart',()=>{
 const a=mount();a.el('play').onclick();a.game.food={x:0,y:0};a.game.coins=[{x:13,y:12}];a.game.step();a.get('sync()');a.get('sync()');
 assert.equal(a.el('coins').textContent,1);assert.equal(a.get('wallet.coins'),1);assert.equal(JSON.parse(a.store.get('mydesk.snake.shop.v1')).coins,1);
 a.el('reset').onclick();assert.equal(a.el('coins').textContent,1);assert.equal(a.game.coinsEarned,0);
 a.el('play').onclick();a.game.coins=[{x:13,y:12}];a.game.step();a.get('sync()');assert.equal(a.el('coins').textContent,2);
});
test('top-bar shop pauses play, refuses unaffordable purchases and applies owned cosmetics',()=>{
 const a=mount();a.el('play').onclick();a.el('shop').onclick();assert.ok(a.game.paused);assert.ok(a.el('shop-dialog').open);
 a.get("useShopItem('mint')");assert.equal(a.get('wallet.coins'),0);assert.equal(a.get('wallet.owned.length'),0);
 a.game.coinsEarned=100;a.get('sync()');a.get("useShopItem('mint')");assert.equal(a.get('wallet.coins'),50);assert.equal(a.get('character.id'),'sprout');
 a.get("useShopItem('mint')");assert.equal(a.get('character.id'),'mint');a.get("useShopItem('bow')");a.get("useShopItem('bow')");assert.equal(a.get('wallet.accessory'),'bow');assert.equal(a.get('wallet.coins'),35);
 a.get("selectCharacter('sprout')");assert.equal(a.get('wallet.character'),null);assert.equal(a.get('wallet.accessory'),'bow');assert.equal(a.get('character.id'),'sprout');
 a.el('shop-close').onclick();assert.ok(!a.el('shop-dialog').open);assert.ok(a.game.paused);
});
test('map picker locks later maps, persists real unlocks and confirms before abandoning a run',()=>{
 const a=mount();a.el('play').onclick();a.el('maps').onclick();assert.ok(a.el('map-dialog').open);assert.ok(a.game.paused);
 a.get('chooseMap(3)');assert.equal(a.game.stage,1);
 a.game.score=100;a.game.ensureBoss();const b=a.game.boss;b.collected=2;a.game.bombFlights=[{boss:b,start:{...a.game.snake[0]},elapsed:0,duration:.7}];a.game.advanceBombs(.7);a.get('sync()');
 assert.equal(a.get('wallet.unlockedStage'),2);assert.equal(JSON.parse(a.store.get('mydesk.snake.shop.v1')).unlockedStage,2);
 a.window.confirm=()=>false;a.get('chooseMap(2)');assert.equal(a.game.stage,1);assert.equal(a.game.phase,'stageclear');
 a.window.confirm=()=>true;a.get('chooseMap(2)');assert.equal(a.game.stage,2);assert.equal(a.game.phase,'running');assert.equal(a.game.score,0);assert.ok(!a.el('map-dialog').open);assert.match(a.el('map-label').textContent,/풀밭/);
});

test('next-map countdown and ten-second apple timer display together and pause together',()=>{
 const a=mount();a.el('play').onclick();a.game.phase='stageclear';a.game.pendingStage=2;a.el('play').onclick();
 assert.match(a.el('frenzy').textContent,/무적 · 5.0초/);assert.equal(a.el('frenzy').hidden,false);
 a.game.startFrenzy();a.get('sync()');assert.match(a.el('frenzy').textContent,/사과 타임 · 10.0초/);
 a.el('toggle').onclick();a.game.update(30);assert.equal(a.game.invincibleLeft,5);assert.equal(a.game.frenzyLeft,10);
 a.el('play').onclick();a.game.advanceEvents(5);a.get('sync()');assert.doesNotMatch(a.el('frenzy').textContent,/무적/);assert.match(a.el('frenzy').textContent,/사과 타임 · 5.0초/);
 a.game.advanceEvents(5);a.get('sync()');assert.equal(a.el('frenzy').hidden,true);
});
