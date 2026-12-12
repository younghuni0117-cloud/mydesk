import { abilityBonus, abilityRank, canRollAbility, permanentAbilities, permanentAbilityMax, rollPermanentAbility, stagePointMax } from './permanent-abilities.js';
import { createLocalSave } from './save-data.js';
import { connectCloudSave } from './cloud-save.js';
import { gameDeployment } from './game-meta.js';
import { createGraphicsQuality } from './graphics-quality.js';
import { monsterAffinity, signatureEnemies } from './combat-content.js';
import { bossRelics, elementLabels, infusionRules, itemSpecial } from './special-gear.js';
import { audioSettings, createAudio } from './audio.js';
import { planPreset, presetEntries, presetNameLimit, removePreset, savePreset } from './presets.js';
import { bounties } from './journal.js';
import { encounters, eventRules, regions } from './regions.js';
import './style.css';
import { abilities, awakenings, balance, dragonSet, game, gems, offhands, petEvolution, pets, rarity, runes, slots, stages, supportAwakenings, weapons } from './content.js';
import { canSalvage, salvageItems, choosePet, craftCost, craftItem, combatStats, equip, evolvePet, fuseItems, fusionPlan, identifyCost, identifyItem, petLevel, getWord, mergeGems, newProfile, permanentLevel, stats, workshop, xpTarget } from './profile.js';
import { begin, selectAbility, selectEncounter, resumeFromOldPath, step } from './combat.js';
import { createScene } from './scene.js';

const icons = {
  compass:'<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
  back:'<path d="m12 19-7-7 7-7m-7 7h14"/>',
  sword:'<path d="m4 20 5-5m-3-3 6 6m-3-3L19 5l2-2-2 6-7 7"/>',
  shield:'<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z"/>',
  bag:'<path d="M5 9h14l2 12H3L5 9Zm4 0V6a3 3 0 0 1 6 0v3m-6 6h6"/>',
  hammer:'<path d="m4 20 9-9m-3-3 5-5 6 6-5 5zm-2 9-3-3"/>',
  gem:'<path d="m3 8 4-5h10l4 5-9 13L3 8Zm0 0h18M8 8l4 13 4-13m-8 0 4-5 4 5"/>',
  paw:'<path d="M8 14c2-3 6-3 8 0 3 2 4 7-1 6l-3-1-3 1c-5 1-4-4-1-6Z"/><circle cx="5" cy="10" r="1.5"/><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="19" cy="10" r="1.5"/>',
  book:'<path d="M12 5v16M3 4h5l4 2 4-2h5v15h-5l-4 2-4-2H3Z"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-1 3-3 1-2 3 2 2-1 4 3 2 3-1 3 4 3-2v-3l3-2v-3l-3-2-1-4-3-1-3 2Z"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  arrow:'<path d="m9 18 6-6-6-6"/>', play:'<path d="m8 5 12 7-12 7Z"/>', pause:'<path d="M9 5v14m6-14v14"/>',
  heart:'<path d="M20 5a5 5 0 0 0-8 2 5 5 0 0 0-8-2c-4 4 1 9 8 15 7-6 12-11 8-15Z"/>',
  bolt:'<path d="m14 2-9 12h7l-2 8 9-12h-7l2-8Z"/>',
  target:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  coin:'<circle cx="12" cy="12" r="8"/><path d="m12 8 3 4-3 4-3-4 3-4Z"/>',
  box:'<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Zm0 9 8-4.5M12 12 4 7.5m8 4.5v9"/>',
  map:'<path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16"/>',
  rotate:'<path d="M5 10a7 7 0 1 1 0 5m0-10v5h5"/>',
  check:'<path d="m5 12 4 4L19 6"/>',
  close:'<path d="m6 6 12 12M6 18 18 6"/>',
  leaf:'<path d="M5 19c-4-7 3-13 14-14 0 11-6 18-13 13m-2 3 9-9"/>',
  signal:'<path d="M5 18v-3m5 3v-6m5 6V8m5 10V4"/>',
};
const ic = (id,size=18) => '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+icons[id]+'</svg>';
const escape = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const deployment=gameDeployment(import.meta.env);
const mydeskHome=deployment.home;
const key = game.id + ':profile:v1';
let stale=false,battleDetails=false;
let profile, storage='local', scene, renderError, paused=false, speed=1, stage, tab='stage', panel='', itemId='', rotate=0, toast='', nextToast=0, filter='', query='', grade='', sort='new', page=0;
let cloud,cloudProblem='',local,localProblem=null,localStart=null;
if(deployment.savePath){
  document.querySelector('#app').textContent='MyDesk 저장 데이터를 불러오는 중…';
  try{
    cloud=await connectCloudSave({path:deployment.savePath,onStatus:cloudStatus});
    profile=cloud.profile;
    storage=cloud.state;
    if(storage==='conflict')cloudProblem='conflict';
  } catch(error){
    cloudProblem=error.message==='session'?'session':'connection';
    storage=cloudProblem;
  }
} else {
  try {
    local=createLocalSave(localStorage,key);
    localStart=local.load();
  } catch {localStart={state:'unavailable',raw:null,backup:null};}
  if(localStart.state==='ready')profile=localStart.profile;
  else if(localStart.state!=='empty'){
    localProblem=localStart;
    storage=localProblem.state==='incompatible'?'incompatible':'error';
  }
}
profile ??= newProfile();
const continuedOldPath=!cloudProblem&&!localProblem&&resumeFromOldPath(profile);
stage = profile.active?.stage ?? profile.unlocked;
const getItem = id => profile.loot.find(i=>i.id===id);
const run = () => profile.active;
const currentStats = () => combatStats(profile);
const graphicsQuality=createGraphicsQuality();
const num = (value,precision=0) => Number(value).toLocaleString('ko-KR',{maximumFractionDigits:precision});
const saveLabels={local:'기기 저장',incompatible:'저장 버전 확인 필요',error:'기기 저장 실패',new:'클라우드 저장 대기',
  pending:'클라우드 저장 대기',saving:'클라우드에 저장 중',saved:'클라우드 저장 완료',offline:'기기에 백업됨 · 재시도 중',
  unprotected:'기기 백업 실패',conflict:'클라우드 저장 충돌',session:'MyDesk 로그인 필요',connection:'클라우드 연결 실패'};
const saveText=()=>saveLabels[storage]??saveLabels.error;
function renderSaveStatus(){
  const status=document.querySelector('#save-status');
  if(status){
    status.classList.toggle('failed',!['local','saved'].includes(storage));
    status.lastChild.textContent=saveText();
  }
}
function cloudStatus(next){
  storage=next;
  renderSaveStatus();
  if(next==='conflict'||next==='session'){
    cloudProblem=next;
    audio.mute();
    renderOverlay();
  }
}
function save(options){
  if(stale||cloudProblem||localProblem)return false;
  if(cloud)return cloud.save(profile);
  storage=local?.save(profile,options)?'local':'error';
  renderSaveStatus();
  return storage==='local';
}
const nav = [
  ['stage','map','모험'], ['equipment','shield','장비'], ['workshop','hammer','제작소'],
  ['sockets','gem','보석 · 룬'], ['pets','paw','동료'], ['ability-room','bolt','능력'],
];
document.querySelector('#app').innerHTML = '<header class="top"><div class="top-in"><a class="back" href="'+escape(mydeskHome)+'" aria-label="MyDesk로 돌아가기">'+ic('back',16)+'<span>MyDesk</span></a>'+
  '<div class="top-right"><div class="wallet"><span class="gold-wallet" title="보유 골드"><i class="gold-medal" aria-hidden="true">✦</i><strong id="wallet-gold" aria-label="골드"></strong></span><span title="제작 재료">'+ic('box',16)+'<strong id="wallet-material" aria-label="제작 재료"></strong></span></div>'+
  '<span id="save-status" class="cloud"><i></i>'+saveText()+'</span><button type="button" class="icon-button" data-panel="설정" aria-label="설정">'+ic('settings',19)+'</button></div></div></header>'+
  '<main id="game-main"><div id="layout" class="layout"><section class="arena" aria-label="3D 모험 필드"><canvas id="field"></canvas><div class="arena-shade"></div><div id="labels"></div><div id="arena-ui"></div></section><aside id="side" aria-label="모험 및 전투 정보"></aside></div><div id="battle-status" hidden></div><nav id="nav" class="nav" aria-label="게임 메뉴"></nav><footer><span>MYDESK ARCADE</span><span>'+game.category+' <b>·</b> '+game.version+'</span></footer></main><div id="overlay"></div><div id="toast" role="status"></div>';
const el = id => document.getElementById(id);
try {scene=createScene(el('field'),el('labels'));}
catch {renderError=true;}
let contextLost=false,resumeAfterRestore=false;
el('field').addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  if(stopped||contextLost)return;
  resumeAfterRestore=Boolean(run()&&!paused);
  renderError=true;contextLost=true;paused=true;
  audio.mute();save();update();
});
el('field').addEventListener('webglcontextrestored',()=>{
  if(stopped||!scene||!contextLost)return;
  renderError=false;contextLost=false;
  if(resumeAfterRestore)paused=false;
  resumeAfterRestore=false;
  graphicsQuality.reset();scene.resize();update();
});
el('field').addEventListener('pointerdown',event=>{
  if(run())return;
  el('field').setPointerCapture(event.pointerId);
});
el('field').addEventListener('pointermove',event=>{
  if(!run()&&el('field').hasPointerCapture(event.pointerId)) rotate += event.movementX*.017;
});
function tell(message){toast=message;nextToast=performance.now()+2900;el('toast').textContent=toast;el('toast').classList.add('show');}
function cardHeader(icon,title,extra=''){
  return '<div class="card-head"><span class="square">'+ic(icon,18)+'</span><h2>'+title+'</h2>'+extra+'</div>';
}
function meter(value,max,kind){return '<div class="meter '+kind+'"><span style="width:'+Math.max(0,Math.min(100,value/max*100))+'%"></span></div>';}
function renderHeading(){
  const active=run(), data=stages[(active?.stage??stage)-1];
  if(!active)battleDetails=false;
  el('game-main').classList.toggle('battle-screen',Boolean(active));
  el('layout').classList.toggle('in-battle',Boolean(active));
  el('game-main').classList.toggle('lobby-screen',!active);
  el('game-main').classList.toggle('lobby-adventure',!active&&tab==='stage');
  el('game-main').classList.toggle('lobby-abilities',!active&&tab==='ability-room');
  el('game-main').classList.toggle('lobby-equipment',!active&&tab==='equipment');
  el('layout').classList.toggle('full-room',Boolean(active?.roomFlow));
  el('nav').hidden=Boolean(active);
  refreshWallet();
  const ui=el('arena-ui');
  const status=el('battle-status');
  status.hidden=!active;
  if(active){
    ui.innerHTML='<div id="combat-banner"></div>';
    status.innerHTML=
    '<div class="battle-hud"><div class="battle-meters"><div class="hud-top"><span>'+ic('heart',15)+' <span id="combat-hp"></span></span><span id="combat-level"></span></div>'+
    meter(0,1,'hp')+meter(0,1,'xp')+'</div>'+
    '<div class="controls"><button data-action="speed" aria-label="배속 조절">'+speed+'×</button><button data-action="pause">'+ic(paused?'play':'pause',14)+(paused?'계속':'일시정지')+'</button><button data-action="camp">'+ic('back',14)+'캠프로</button><button id="battle-details" data-action="battle-details" aria-controls="side" aria-expanded="'+battleDetails+'">'+ic('target',14)+'전투 정보</button></div></div>';
    refreshCombatHud(active);
  } else if(tab==='equipment'){
    ui.innerHTML='<div class="portrait-caption"><span>모험가 · Lv. '+permanentLevel(profile)+'</span><button class="rotate" data-action="rotate" aria-label="캐릭터 회전">'+ic('rotate',17)+'</button></div>';
  } else {
    ui.innerHTML='<div class="arena-top"><div class="region"><small><i></i> STAGE '+String(stage).padStart(2,'0')+'</small><h1>'+data.name+'</h1></div><span class="arena-tag">'+ic('leaf',15)+'지역 미리보기</span></div><div class="arena-bottom"><div class="character"><span class="char-icon">'+ic('shield',19)+'</span><div><strong>모험가</strong><small>영구 레벨 '+permanentLevel(profile)+'</small></div></div><button class="rotate" data-action="rotate" aria-label="캐릭터 회전">'+ic('rotate',18)+'</button></div>';
  }
  if(renderError)ui.insertAdjacentHTML('beforeend','<div class="render-error">'+(contextLost?'3D 화면을 복구하는 동안 전투를 일시정지했습니다.':'3D 화면을 열 수 없습니다. WebGL을 지원하는 브라우저에서 다시 열어주세요.')+'</div>');
}
function refreshWallet(){
  el('wallet-gold').textContent=num(profile.gold);
  el('wallet-material').textContent=num(profile.material);
}
function refreshCombatHud(active){
  const banner=el('combat-banner');
  if(!active||!banner)return;
  const s=currentStats(),data=stages[active.stage-1];
  const goblin=active.enemies.find(e=>e.type==='goblin');
  const target=active.enemies.find(e=>e.bounty);
  const bounty=bounties.find(entry=>entry.id===target?.bounty);
  const boss=active.enemies.find(e=>e.type==='boss')??active.enemies.find(e=>e.type==='hidden');
  const markup='<div class="arena-top"><div class="region"><small><i></i> STAGE '+String(active.stage).padStart(2,'0')+' · 구역 '+active.room+
    (active.mode==='endless'?'':' / '+balance.rooms)+(active.roomFlow?'':' · 웨이브 '+(active.wave??1))+' · '+modeLabels[active.mode]+'</small><h1>'+data.name+
    '</h1></div></div>'+
    (goblin?'<div class="bounty-label">'+ic('coin',15)+' 황금 고블린 · '+Math.max(0,Math.ceil(goblin.escapeAt-active.t))+'초</div>':
    bounty?'<div class="bounty-label">'+ic('target',15)+' 현상금 · '+bounty.name+'</div>':'')+
    (boss?'<div class="boss-bar"><span>'+(boss.type==='hidden'?'봉인된 파수꾼':data.boss)+' · '+boss.phase+'단계</span>'+
      meter(boss.hp,boss.max,'danger')+'</div>':'');
  if(banner.combatMarkup!==markup){banner.combatMarkup=markup;banner.innerHTML=markup;}
  const setText=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  refreshWallet();
  setText(el('combat-hp'),num(active.p.hp)+' / '+num(s.hp));
  setText(el('combat-level'),'LV. '+active.growth.level+((active.p.shield??0)>0?' · 보호막 '+num(active.p.shield):''));
  const hud=el('battle-status');
  hud.querySelector('.meter.hp span').style.width=Math.max(0,Math.min(100,active.p.hp/s.hp*100))+'%';
  hud.querySelector('.meter.xp span').style.width=Math.min(100,active.growth.xp/xpTarget(active.growth.level)*100)+'%';
}
const modeLabels={story:'정규 모험',farm:'반복 파밍',hard:'상위 난이도',endless:'무한 모험'};
function renderStages() {
  const data=stages[stage-1];
  const region=regions[stage-1],signature=signatureEnemies[stage-1];
  const affinity=monsterAffinity(stage,signature.type,region.affinity);
  const weakness=Object.entries(affinity).filter(([,v])=>v>1).map(([element])=>elementLabels[element]);
  const resistance=Object.entries(affinity).filter(([,v])=>v<1).map(([element])=>elementLabels[element]);
  const hint=[weakness.length?'약점 '+weakness.join('·'):'',resistance.length?'저항 '+resistance.join('·'):''].filter(Boolean).join(' / ');
  return cardHeader('map','모험 지도','<span class="sub-label">'+profile.cleared.length+' / '+stages.length+' 완료</span>')+
    '<div class="stage-list">'+stages.map(entry=>{
      const locked=entry.level>profile.unlocked, chosen=entry.level===stage, cleared=profile.cleared.includes(entry.level);
      return '<button type="button" class="stage'+(chosen?' selected':'')+'" data-stage="'+entry.level+'" '+(locked?'disabled':'')+'><span class="stage-no">'+String(entry.level).padStart(2,'0')+'</span><span class="stage-name">'+entry.name+(chosen?'<small>'+data.boss+'</small>':'')+'</span><span class="stage-icon">'+ic(locked?'lock':cleared?'check':'arrow',15)+'</span></button>';
    }).join('')+'</div>'+
    '<p class="stage-note">보스 유물 · '+bossRelics[stage-1].name+'<br>'+region.monsters[signature.type]+(hint?' · '+hint:'')+'</p>'+
    '<button class="primary" data-action="start" '+(renderError?'disabled':'')+'>'+ic('play',19)+(profile.result?.stage===stage&&!profile.result.win?'다시 도전':'모험 시작')+'<span>'+ic('arrow',17)+'</span></button>'+
    (profile.cleared.includes(stage)?'<button class="secondary" data-action="farm">반복 파밍</button>':'')+
    (profile.cleared.includes(6)?'<div class="split"><button class="secondary" data-action="hard">상위 난이도</button><button class="secondary" data-action="endless">무한 모험</button></div>':'');
}
const statRows = s => [
  ['sword','공격 피해',num(s.damage,1)],['heart','최대 체력',num(s.hp)],['shield','방어력',num(s.armor,1)],['bolt','이동 속도',num(s.movement,2)],
];
const shortStats = s => '<div class="stats-grid">'+statRows(s).map(([icon,label,value])=>'<div>'+ic(icon,17)+'<small>'+label+'</small><strong>'+value+'</strong></div>').join('')+'</div>';
const gearTiles=['bow','crossbow','pistol','revolver','machinegun','scatter','sniper','wand','blade','dagger','boomerang','laser','cloth','leather','chain','iron','magic','mech','shield','spellbook','orb'];
const accessoryTiles=['head','gloves','boots','belt','amulet','ring','drone','turret','gem'];
function accessoryArt(kind){
  const index=accessoryTiles.indexOf(kind);
  if(index<0)return '<span aria-hidden="true" class="item-icon">'+ic('shield',17)+'</span>';
  return '<span aria-hidden="true" class="item-icon accessory-art" style="background-position:'+(index%3)*50+'% '+Math.floor(index/3)*50+'%"></span>';
}
function itemArt(item){
  const index=['weapon','armor','offhand'].includes(item.slot)?gearTiles.indexOf(item.kind):-1;
  if(index<0)return accessoryArt(item.slot==='offhand'?item.kind:item.slot);
  return '<span aria-hidden="true" class="item-icon gear-art" style="background-position:'+(index%5)*25+'% '+Math.floor(index/5)*25+'%"></span>';
}
function itemButton(item,suffix=''){
  return '<button class="item" data-item="'+item.id+'">'+itemArt(item)+'<span><strong style="color:'+rarity[item.grade][1]+'">'+escape(item.name)+(item.tier?' +'+item.tier:'')+'</strong><small>'+rarity[item.grade][0]+' · '+slots[item.slot]+(item.unidentified?' · 미감정':'')+suffix+'</small></span>'+ic('arrow',15)+'</button>';
}
let favoriteOnly=false;
const salvageSelection=new Set();
function renderInventory(){
  for(const id of salvageSelection){const item=getItem(id);if(!item||!canSalvage(profile,item))salvageSelection.delete(id);}
  let items=profile.loot.filter(item=>(!favoriteOnly||item.favorite)&&(!filter||item.slot===filter)&&(grade===''||item.grade===Number(grade))&&item.name.toLowerCase().includes(query.toLowerCase()));
  if(sort==='new')items.reverse();
  else items.sort((a,b)=>sort==='tier'?b.tier-a.tier:b.power+b.armor-a.power-a.armor);
  const pageSize=16;
  const pages=Math.max(1,Math.ceil(items.length/pageSize));
  page=Math.min(page,pages-1);
  return cardHeader('bag','수집한 아이템','<span class="sub-label">'+profile.loot.length+'개</span>')+
    '<div class="filters"><input id="search" placeholder="장비 이름 검색" aria-label="장비 이름 검색" value="'+escape(query)+'"><select id="sort" aria-label="정렬"><option value="new">최신순</option><option value="power" '+(sort==='power'?'selected':'')+'>공격·방어</option><option value="tier" '+(sort==='tier'?'selected':'')+'>강화순</option></select>'+
    '<select id="filter" aria-label="장비 종류"><option value="">모든 장비</option>'+Object.entries(slots).map(([id,label])=>'<option value="'+id+'" '+(filter===id?'selected':'')+'>'+label+'</option>').join('')+'</select>'+
    '<select id="grade" aria-label="등급"><option value="">모든 등급</option>'+rarity.map(([label],i)=>'<option value="'+i+'" '+(grade===String(i)?'selected':'')+'>'+label+'</option>').join('')+'</select></div>'+
    '<div class="inventory-tools"><label><input id="favorite-only" type="checkbox" '+(favoriteOnly?'checked':'')+'> 즐겨찾기만</label>'+
    '<label for="auto-salvage">자동 분해</label><select id="auto-salvage">'+[['off','사용 안 함'],['0','낡은'],['1','일반 이하'],['2','고급 이하']].map(([id,label])=>
      '<option value="'+id+'" '+(String(profile.settings.autoSalvage??'off')===id?'selected':'')+'>'+label+'</option>').join('')+'</select></div>'+
    '<div class="actions record-button"><button data-action="salvage-review" '+(salvageSelection.size?'':'disabled')+'>선택 장비 '+salvageSelection.size+'개 분해</button>'+
    '<button data-action="fusion-review" '+(salvageSelection.size===3?'':'disabled')+'>선택 장비 합성</button></div>'+
    '<div class="item-grid compact-inventory">'+(items.length?items.slice(page*pageSize,(page+1)*pageSize).map(item=>{
      const suffix=(Object.values(profile.gear).includes(item.id)?' · 착용 중':'')+(item.favorite?' · 즐겨찾기':'')+(item.lock?' · 잠금':'');
      return '<div class="inventory-entry"><input type="checkbox" aria-label="'+escape(item.name)+' 선택" data-salvage="'+item.id+'" '+
        (canSalvage(profile,item)?'':'disabled')+' '+(salvageSelection.has(item.id)?'checked':'')+'>'+itemButton(item,suffix)+'</div>';
    }).join(''):'<p class="empty">조건에 맞는 장비가 없습니다.</p>')+'</div>'+
    (pages>1?'<div class="pager"><button data-action="prev" '+(!page?'disabled':'')+'>이전</button><span>'+(page+1)+' / '+pages+'</span><button data-action="next" '+(page+1>=pages?'disabled':'')+'>다음</button></div>':'');
}
const foldLayout=matchMedia('(min-width: 600px) and (max-width: 1080px) and (orientation: portrait)');
foldLayout.addEventListener('change',()=>renderSide());
let lastPermanentAbility='', inspectedAbility='';
const abilityAmount=(value,unit)=>num(unit==='%'?value*100:value,2)+(unit==='%'?'%p':unit);
function renderAbilityRoom(){
  const points=profile.abilityPoints;
  const available=canRollAbility(profile);
  return cardHeader('bolt','능력실','<span class="sub-label">영구 성장</span>')+
    '<div class="permanent-ability-wallet"><div><span>능력 포인트</span><strong id="ability-point-count">'+num(points)+'</strong></div>'+
    '<button class="primary" data-action="roll-permanent" '+(points&&available?'':'disabled')+'>'+ic('bolt',19)+'무작위 강화 · 1포인트</button></div>'+
    '<p class="description">'+(available?'보스 클리어 보상 1~'+stagePointMax+'포인트 · 카드를 눌러 효과 보기':'모든 영구 능력이 최대 단계에 도달했습니다.')+'</p>'+
    '<div class="permanent-grid">'+Object.entries(permanentAbilities).map(([id,ability])=>{
      const rank=abilityRank(profile,id);
      return '<button type="button" class="permanent-card'+(id===lastPermanentAbility?' newly-raised':'')+'" data-permanent-stat="'+id+'" aria-haspopup="dialog">'+
        upgradeArt(ability.art)+'<span class="permanent-name">'+ability.label+'</span>'+
        '<span class="permanent-values"><span>Lv. '+rank+'</span><strong>+'+abilityAmount(abilityBonus(profile,id),ability.unit)+'</strong></span></button>';
    }).join('')+'</div>';
}
function renderEquipment(s){
  const slotsColumn=ids=>'<div class="equipped-column">'+ids.map(slot=>{
    const item=getItem(profile.gear[slot]);
    return item?itemButton(item):'<div class="equipped-empty">'+ic('shield',15)+'<span>'+slots[slot]+'<small>비어 있음</small></span></div>';
  }).join('')+'</div>';
  return cardHeader('shield','장비')+
    '<div class="equipped-layout">'+slotsColumn(['head','weapon','armor','gloves','boots'])+
    '<div id="equipment-portrait"></div>'+slotsColumn(['offhand','amulet','belt','ring'])+'</div>'+
    '<div class="equipment-stats">'+shortStats(s)+'<button class="secondary" data-panel="presets">빌드 프리셋</button>'+
    '<div class="chips base">'+['STR','DEX','INT','VIT','PER','LUK'].map(k=>'<span>'+k+' '+s[k]+'</span>').join('')+'</div></div>'+
    '<section id="equipment-collection" aria-label="수집한 아이템">'+renderInventory()+'</section>';
}
function renderSide(){
  const active=run(),side=el('side');
  const fold=foldLayout.matches;
  side.hidden=Boolean(active&&!battleDetails&&!fold);
  el('layout').classList.toggle('details-open',Boolean(active&&(battleDetails||fold)));
  if(side.hidden)return;
  const s=currentStats();
  let content;
  if(active){
    content=cardHeader('target','전투 정보','<span class="sub-label">'+(paused?'일시정지':'진행 중')+'</span>')+[s.awakening,s.supportAwakening].filter(Boolean).map(recipe=>'<p class="awakening-status">'+ic('bolt',16)+' '+recipe.name+'</p>').join('')+shortStats(s)+
      '<div class="readout"><span>처치 <b>'+active.log.kill+'</b></span></div>'+
      '<h3 class="section-label">전투 능력</h3><div class="battle-abilities">'+(Object.entries(active.growth.picks).map(([id,rank])=>{
        const name=abilities.find(a=>a.id===id).name+' Lv. '+rank;
        return '<span class="battle-ability" title="'+escape(name)+'" role="img" aria-label="'+escape(name)+'">'+upgradeArt(id)+'<b>'+rank+'</b></span>';
      }).join('')||'<small>선택한 전투 능력이 없습니다.</small>')+'</div>';
  } else if(tab==='stage') content=renderStages();
  else if(tab==='ability-room') content=renderAbilityRoom();
  else if(tab==='equipment') content=renderEquipment(s);
  else if(tab==='workshop'||tab==='sockets') {
    content=cardHeader(tab==='workshop'?'hammer':'gem',tab==='workshop'?'제작소':'보석 · 룬')+
      (tab==='sockets'?'<div class="stack">'+Object.entries(profile.gems).filter(([id,n])=>gems[id]&&n>0).map(([id,n])=>
        '<div class="gem-row material-row">'+accessoryArt('gem')+'<span>'+gems[id][0]+' ×'+n+'</span>'+(gems[id][3]?'<button class="secondary" data-merge="'+id+'" '+(n<3?'disabled':'')+'>3개 합성</button>':'')+'</div>').join('')+
        '</div><div class="chips base">'+Object.entries(profile.runes).filter(([id,n])=>runes[id]&&n>0).map(([id,n])=>'<span>'+runes[id][0]+' ×'+n+'</span>').join('')+'</div>':'')+
      (tab==='workshop'?'<div class="inline"><select id="craft-slot" aria-label="제작할 장비 부위">'+Object.entries(slots).filter(([id])=>id!=='offhand'||profile.unlocked>=2).map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')+'</select><button class="secondary" data-action="craft">제작 · '+craftCost.gold+'G / 재료 '+craftCost.material+'</button></div><button class="secondary record-button" data-action="fusion-inventory">합성할 장비 3개 선택</button>':'')+
      '<p class="empty">정비할 장비를 선택하세요.</p><div class="item-grid">'+profile.loot.slice(-12).reverse().map(item=>itemButton(item,' · 소켓 '+item.sockets.length+'/'+item.capacity)).join('')+'</div>';
  } else if(tab==='pets'){
    content=cardHeader('paw','동료','<span class="sub-label">'+Object.keys(profile.pets).length+' / '+Object.keys(pets).length+'</span>')+
      (Object.keys(profile.pets).length?'<div class="stack">'+Object.keys(profile.pets).filter(id=>pets[id]).map(id=>{
        const level=petLevel(profile,id), evolved=profile.evolvedPets?.[id], equipped=profile.pet===id;
        const canEvolve=level>=petEvolution.level&&profile.gold>=petEvolution.gold&&profile.material>=petEvolution.material;
        return '<article class="journal-entry"><h3>'+pets[id][0]+' · Lv. '+level+(evolved?' · 진화':'')+'</h3><p>'+pets[id][1]+'</p>'+
          '<div class="actions"><button data-pet="'+id+'" '+(equipped?'disabled':'')+'>'+(equipped?'동행 중':'동행')+'</button>'+
          (!evolved?'<button data-evolve-pet="'+id+'" '+(canEvolve?'':'disabled')+'>진화 · Lv. '+petEvolution.level+' · '+petEvolution.gold+'G / 재료 '+petEvolution.material+'</button>':'')+'</div></article>';
      }).join('')+'</div>':'<p class="empty">아직 만난 동료가 없습니다. 초록 숲의 보스를 처치하면 요정이 합류합니다.</p>')+
      (profile.pet?'<button class="secondary" data-pet="none">동료 해제</button>':'');
  }
  el('side').classList.toggle('stage-panel',!active&&tab==='stage');
  const arena=el('field').closest('.arena');
  if(side.contains(arena))side.before(arena);
  side.innerHTML=content;
  if(!active&&tab==='equipment')el('equipment-portrait').append(arena);
}
function renderNav(){
  el('nav').innerHTML=nav.map(([id,icon,label])=>'<button data-tab="'+id+'" '+(run()?'disabled':'')+' class="'+(tab===id?'current':'')+'">'+ic(icon,20)+'<span>'+label+'</span></button>').join('');
}
function equipmentComparison(item){
  const equipped=getItem(profile.gear[item.slot]);
  if(equipped?.id===item.id)return '';
  const card=(entry,label)=>'<div class="compare-card"><small>'+label+'</small>'+
    (entry?itemArt(entry)+'<strong style="color:'+rarity[entry.grade][1]+'">'+escape(entry.name)+(entry.tier?' +'+entry.tier:'')+'</strong>'+
      '<span>'+rarity[entry.grade][0]+' · '+slots[entry.slot]+(entry.unidentified?' · 미감정':'')+'</span>':
      '<span class="compare-empty">'+ic('shield',22)+'</span><strong>비어 있음</strong><span>'+slots[item.slot]+'</span>')+'</div>';
  const cards='<div class="compare-cards">'+card(equipped,'현재 착용')+card(item,'선택 장비')+'</div>';
  if(item.unidentified)return cards;
  const before=currentStats(),after=stats(profile,profile.growth,{...profile.gear,[item.slot]:item.id});
  const rows=[
    ['공격 피해',before.damage,after.damage],['최대 체력',before.hp,after.hp],
    ['방어력',before.armor,after.armor],['이동 속도',before.movement,after.movement],
    ['주무기 사거리',before.weapon.range,after.weapon.range],
    ['공격 속도',1/before.interval,1/after.interval,'회/초'],
    ['치명타 확률',before.crit*100,after.crit*100,'%'],
    ['장착 무게',before.weight,after.weight,'',true],
  ];
  const extras=[['화염 피해','fire'],['냉기 피해','ice'],['번개 피해','lightning'],['독 피해','poison'],['암흑 피해','dark'],['보호막','shield']];
  for(const [label,key] of extras)if(before[key]!==after[key])rows.push([label,before[key],after[key]]);
  const changes=rows.flatMap(([label,from,to,unit='',lowerIsBetter=false])=>{
    const change=Math.round((to-from)*100)/100;
    if(!change)return [];
    const favorable=lowerIsBetter?change<0:change>0;
    return '<div><dt>'+label+'</dt><dd class="'+(favorable?'positive':'negative')+'">'+
      (change>0?'+':'')+num(change,2)+(unit==='%'?'%p':unit)+'</dd></div>';
  });
  return cards+(changes.length?'<dl class="compare-changes" aria-label="장착 시 변화">'+changes.join('')+'</dl>':
    '<p class="description">장착 시 능력치 변화 없음</p>');
}
function details(item){
  if(item.unidentified){
    const cost=identifyCost(item);
    return equipmentComparison(item)+
      '<p class="description">감정하면 숨은 옵션이 공개되고 장착할 수 있습니다.</p>'+
      '<div class="actions"><button data-item-action="identify" '+(profile.gold>=cost?'':'disabled')+'>감정 · '+cost+'G</button>'+
      '<button data-item-action="lock">'+(item.lock?'잠금 해제':'장비 잠금')+'</button>'+
      '<button data-item-action="break" '+(canSalvage(profile,item)?'':'disabled')+'>분해</button></div>';
  }

  const s=currentStats();
  const worn=profile.gear[item.slot]===item.id;
  const special=itemSpecial(item);
  const weapon=item.slot==='weapon'?weapons[item.kind]:null;
  const recipe=weapon?awakenings[item.kind]:item.slot==='offhand'?supportAwakenings[item.kind]:null;
  const support=item.slot==='offhand'?offhands[item.kind]:null;
  const transfer=profile.loot.filter(i=>i.id!==item.id&&i.slot===item.slot&&i.tier>item.tier);
  const socketNames=item.sockets.map(i=>(gems[i.id]??runes[i.id])?.[0]??'알 수 없는 재료');
  const available=['gems','runes'].flatMap(type=>Object.entries(profile[type]).filter(([,n])=>n>0).map(([id,n])=>'<option value="'+type+'/'+id+'">'+(gems[id]??runes[id])[0]+' ×'+n+'</option>'));
  const affix={armor:'방어력',power:'공격 피해',hp:'최대 체력'};
  return (worn?'<div class="item-summary" style="color:'+rarity[item.grade][1]+'">'+itemArt(item)+'<span>'+rarity[item.grade][0]+' · '+slots[item.slot]+' · 현재 착용</span></div>':equipmentComparison(item))+
    (!worn?'<button class="primary compare-equip" data-item-action="equip">장착</button>':'')+
    '<details class="gear-management" data-gear-id="'+escape(item.id)+'" '+(worn||tab==='workshop'||tab==='sockets'||document.querySelector('.gear-management[open]')?.dataset.gearId===item.id?'open':'')+'>'+
    '<summary>장비 상세 및 관리</summary>'+
    '<div class="detail-grid"><span>공격 피해 <b>'+item.power+'</b></span><span>방어력 <b>'+item.armor+'</b></span><span>무게 <b>'+item.weight+'</b></span><span>필요 힘 <b>'+item.str+'</b></span><span>강화 <b>+'+item.tier+' / 8</b></span><span>소켓 <b>'+item.sockets.length+' / '+item.capacity+'</b></span></div>'+
    (item.affix?'<p class="description">'+affix[item.affix.stat]+' +'+item.affix.value+'</p>':'')+
    (item.set==='dragon'?'<p class="positive">'+dragonSet.name+' · '+s.dragon+' / 5</p><div class="chips base">'+dragonSet.descriptions.map(text=>'<span>'+text+'</span>').join('')+'</div>':'')+
    (weapon?'<div class="chips base"><span>사거리 '+weapon.range+'</span><span>기본 공격 간격 '+weapon.interval+'초</span>'+
      (weapon.magazine?'<span>장탄 '+weapon.magazine+'회 · 재장전 '+weapon.reload+'초</span>':'')+
      (weapon.stationary?'<span>정지 사격</span>':weapon.channel?'<span>지속 광선</span>':weapon.returnSpeed?'<span>왕복 투척</span>':weapon.melee?'<span>근접 단일 공격</span>':'')+'</div>':'')+
    (recipe?'<p class="description">전투 각성 · '+recipe.name+' · '+Object.entries(recipe.need).map(([id,rank])=>
      abilities.find(a=>a.id===id).name+' Lv. '+rank).join(' + ')+'<br>'+recipe.description+'</p>':'')+
    (support?'<p class="description">'+support.description+'</p>'+
      (support.interval?'<div class="chips base"><span>자동 발동 '+support.interval+'초</span><span>사거리 '+support.range+'</span></div>':''):'')+
    (special?'<p class="positive">'+escape(special.description)+'</p>':'')+
    (item.element?'<p class="positive">'+elementLabels[item.element]+(item.slot==='weapon'?' 피해 +'+infusionRules.damage:' 저항 +'+num(infusionRules.resistance*100)+'%')+'</p>':'')+
    '<div class="inline"><select id="infusion-element" aria-label="부여할 속성">'+Object.entries(elementLabels).map(([id,name])=>'<option value="'+id+'" '+(item.element===id?'selected':'')+'>'+name+'</option>').join('')+'</select>'+
    '<button class="secondary" data-item-action="infuse">속성 부여 · '+infusionRules.gold+'G / 재료 '+infusionRules.material+'</button></div>'+
    (item.awakened?'<p class="positive">영구 각성 · 화염 피해 +5</p>':'')+
    (item.sockets.length?'<p class="description">'+socketNames.join(' → ')+'</p>':'')+
    (getWord(item)?'<p class="positive">'+getWord(item).name+'</p>':'')+
    '<div class="actions"><button data-item-action="lock">'+(item.lock?'잠금 해제':'장비 잠금')+'</button><button data-item-action="favorite">'+(item.favorite?'즐겨찾기 해제':'즐겨찾기')+'</button><button data-item-action="upgrade">강화 · '+(18+item.tier*11)+'G / 재료 '+(1+item.tier)+'</button><button data-item-action="break" '+(!canSalvage(profile,item)?'disabled':'')+'>분해</button><button data-item-action="drill" '+(item.capacity>=3?'disabled':'')+'>소켓 추가 · 재료 4</button><button data-item-action="awaken" '+(item.awakened||item.tier<5?'disabled':'')+'>각성 · 재료 12</button></div>'+
    (item.affix?'<div class="inline"><button class="secondary" data-item-action="reroll">추가 옵션 재설정 · 30G / 재료 2</button></div>':'')+
    (socketNames.length?'<div class="inline"><select id="extract-choice" aria-label="추출할 소켓">'+socketNames.map((name,index)=>'<option value="'+index+'">'+(index+1)+'번 · '+name+'</option>').join('')+'</select><button class="secondary" data-item-action="extract">추출</button></div>':'')+
    (available.length&&item.sockets.length<item.capacity?'<div class="inline"><select id="socket-choice" aria-label="보석 및 룬">'+available.join('')+'</select><button class="secondary" data-item-action="socket">삽입</button></div><div id="socket-preview" aria-live="polite"></div>':'')+
    (transfer.length?'<div class="inline"><select id="transfer-choice" aria-label="강화 이전 원본">'+transfer.map(i=>'<option value="'+i.id+'">'+escape(i.name)+' +'+i.tier+'</option>').join('')+'</select><button class="secondary" data-item-action="transfer">이전 · 25G</button></div>':'')+'</details>';
}
function renderSocketPreview(){
  const output=el('socket-preview'), item=getItem(itemId);
  if(!output||!item)return;
  const [type,id]=el('socket-choice').value.split('/');
  const gear={...profile.gear,[item.slot]:item.id};
  const candidate={...item,sockets:[...item.sockets,{type,id}]};
  const preview={...profile,loot:profile.loot.map(entry=>entry===item?candidate:entry)};
  const before=stats(profile,profile.growth,gear),after=stats(preview,profile.growth,gear);
  const labels={damage:'공격 피해',hp:'최대 체력',armor:'방어력',movement:'이동 속도',fire:'화염 피해',ice:'냉기 피해',lightning:'번개 피해',regen:'처치 회복',shield:'보호막',poison:'독 피해',dark:'암흑 피해',LUK:'행운',critDamage:'치명타 피해 배율',leech:'흡혈 비율',penetration:'관통 비율',reduction:'피해 감소 비율',curseRes:'저주 저항 비율',bossDamage:'보스 피해 배율',interval:'공격 간격',frost:'둔화 비율'};
  const rows=Object.entries(labels).filter(([key])=>before[key]!==after[key]).map(([key,label])=>[label,before[key],after[key]]);
  const resNames={fire:'화염',ice:'냉기',lightning:'번개',poison:'독',dark:'암흑'};
  for(const [key,name] of Object.entries(resNames))if(before.res[key]!==after.res[key]) rows.push([name+' 저항 (%)',before.res[key]*100,after.res[key]*100]);
  const word=getWord(candidate);
  output.innerHTML='<p class="description">이 장비 착용 기준 · 삽입 전후</p><div class="detail-grid">'+rows.map(([label,from,to])=>'<span>'+label+' <b>'+num(from,3)+' → '+num(to,3)+'</b></span>').join('')+'</div>'+(word?'<p class="positive">'+word.name+'</p>':'');
}
function results(record){
  const {log}=record;
  const time=Math.floor(record.t/60)+'분 '+Math.floor(record.t%60)+'초';
  const lines=[['도달 구역',record.room],['전투 시간',time],['처치',num(log.kill)],['획득 골드',num(log.gold)],['획득 장비',log.loot.length+'개']];
  if(record.abilityPoints)lines.push(['능력 포인트','+'+num(record.abilityPoints)]);
  return '<div class="detail-grid">'+lines.map(([name,value])=>'<span>'+name+' <b>'+value+'</b></span>').join('')+'</div>'+
    (record.abilityPoints?'<button class="primary" data-tab="ability-room">능력실 열기</button>':'')+
    (!record.win&&log.defense?.fatal?.source?'<p class="description">마지막 피격 · '+escape(log.defense.fatal.source)+'</p>':'');
}
function renderPresets(){
  const entries=presetEntries(profile);
  return '<form id="preset-form" class="inline"><input name="preset-name" aria-label="프리셋 이름" required maxlength="'+presetNameLimit+'" placeholder="프리셋 이름"><button class="secondary" type="submit">현재 빌드 저장</button></form>'+
    '<p class="description">장비, 보석·룬 순서와 동료를 저장합니다.</p>'+
    '<div class="stack">'+entries.map(([id,preset])=>{
      const {reason}=planPreset(profile,id);
      const gear=Object.values(preset.gear).map(itemId=>getItem(itemId)?.name??'분해된 장비').join(' · ');
      return '<article class="journal-entry"><h3>'+escape(preset.name)+'</h3><p>'+escape(gear)+'</p><p>'+
        escape(pets[preset.pet]?.[0]??'동료 없음')+'</p>'+
        (reason?'<p class="negative">'+escape(reason)+'</p>':'')+
        '<div class="actions"><button data-preset="'+id+'" data-preset-action="apply" '+(reason?'disabled':'')+'>불러오기</button>'+
        '<button data-preset="'+id+'" data-preset-action="replace">현재 빌드로 갱신</button><button data-preset="'+id+'" data-preset-action="remove">삭제</button></div></article>';
    }).join('')+'</div>';
}

function commitProfile(next,message){
  if(!next)return false;
  const previous=profile;
  profile=next;
  if(!save()){
    profile=previous;
    tell('변경 사항을 저장할 수 없습니다.');
    return false;
  }
  update();tell(message);return true;
}
function audioControls(){
  const options=audioSettings(profile.settings);
  const toggle=(id,label)=>'<label><span>'+label+'</span><input id="'+id+'" type="checkbox" '+(options[id]?'checked':'')+'></label>';
  const volume=(id,label)=>'<label class="volume"><span>'+label+'</span><input id="'+id+'" aria-label="'+label+
    '" type="range" min="0" max="100" step="1" value="'+options[id]+'"><output for="'+id+'">'+options[id]+'%</output></label>';
  return toggle('music','전투 배경음')+volume('musicVolume','배경음 볼륨')+
    toggle('sound','전투 효과음')+volume('effectsVolume','효과음 볼륨');
}
const upgradeTiles='range power rapid fleet vital sense multi pierce fire frost leech guard lightning explosion meteor barrier counter turret crit rear side bounce homing velocity poison dark burn iceburst chain toxic regen remedy revive whirl orbit summon'.split(' ');
function upgradeArt(id){
  const index=upgradeTiles.indexOf(id);
  return '<span class="upgrade-art" aria-hidden="true" style="background-position:'+(index%6)*20+'% '+Math.floor(index/6)*20+'%"></span>';
}
function renderOverlay(){
  const active=run(), item=getItem(itemId), record=profile.result;
  let title='', content='', mandatory=false;
  if(localProblem){
    mandatory=true;
    title=localProblem.state==='incompatible'?'저장 버전 확인 필요':localProblem.state==='invalid'?'기기 저장 복구':'기기 저장소 접근 실패';
    content='<p class="description">'+(localProblem.state==='invalid'
      ?localProblem.backup?'기기 저장을 읽지 못했습니다. 마지막 백업을 복원할 수 있습니다. 손상된 원본은 기기에 보관됩니다.':
        '기기 저장을 읽지 못했고 복원 가능한 백업이 없습니다. 원본 파일을 내려받을 수 있습니다.'
      :localProblem.state==='incompatible'?'현재 빌드에서 열 수 없는 버전입니다. 저장 원본을 내려받을 수 있습니다.':
        '현재 브라우저에서 기기 저장소를 읽을 수 없습니다.')+'</p><div class="actions">'+
      (localProblem.state==='invalid'&&localProblem.backup?'<button data-action="local-restore">마지막 기기 백업 복원</button>':'')+
      (localProblem.raw!==null?'<button data-action="local-export">저장 원본 다운로드</button>':'')+
      '<a class="secondary" href="'+escape(location.pathname)+'">다시 시도</a>'+
      '<a class="secondary" href="'+escape(mydeskHome)+'">MyDesk로 돌아가기</a></div>';
  } else if(cloudProblem){
    mandatory=true;
    title=cloudProblem==='conflict'?'클라우드 저장 충돌':
      cloudProblem==='session'?'MyDesk 로그인이 필요합니다':'클라우드 저장 연결 실패';
    content='<p class="description">'+(cloudProblem==='conflict'?'다른 기기의 저장이 먼저 반영됐습니다. 최신 클라우드 진행을 불러오면 이 기기의 미전송 진행은 삭제됩니다.':
      cloudProblem==='session'?'MyDesk에 로그인한 뒤 게임을 다시 열어주세요.':'연결이 복구되면 다시 시도할 수 있습니다.')+'</p>'+
      '<div class="actions">'+(cloudProblem==='conflict'?'<button data-action="cloud-discard">기기 변경을 버리고 클라우드 진행 불러오기</button>':
        '<a class="secondary" href="'+escape(location.pathname)+'">다시 시도</a>')+
      '<a class="secondary" href="'+escape(mydeskHome)+'">MyDesk로 돌아가기</a></div>';
  } else if(active?.phase==='ability'){
    title=active.gateOpen?'구역 클리어 · 강화 선택':'새로운 힘을 선택하세요'; mandatory=true;
    content='<p class="description">전투 레벨 '+active.growth.level+(active.gateOpen?' · 하나를 선택하면 상단 문으로 이동합니다.':' · 하나를 선택하면 전투가 재개됩니다.')+'</p><div class="choices">'+active.choices.map(id=>abilities.find(a=>a.id===id)).map(a=>'<button data-ability="'+a.id+'">'+upgradeArt(a.id)+'<strong>'+a.name+'</strong><small>'+a.description+'</small><em>Lv. '+((active.growth.picks[a.id]??0)+1)+'</em></button>').join('')+'</div>';
  } else if(active?.phase==='event'&&encounters[active.encounter]){
    const event=encounters[active.encounter];
    const canTrade=active.encounter!=='merchant'||profile.gold>=eventRules.merchantGold;
    title=event.name; mandatory=true;
    content='<p class="description">'+event.description+'</p>'+
      (!canTrade?'<p class="description">거래에 필요한 골드가 부족합니다.</p>':'')+
      '<div class="actions"><button data-encounter="accept" '+(canTrade?'':'disabled')+'>'+event.action+'</button>'+
      '<button data-encounter="leave">그대로 지나가기</button></div>';
  } else if(panel==='permanent-detail'&&!active&&Object.hasOwn(permanentAbilities,inspectedAbility)){
    const ability=permanentAbilities[inspectedAbility];
    const rank=abilityRank(profile,inspectedAbility);
    title=ability.label;
    content='<p class="description">'+ability.description+'</p><div class="detail-grid">'+
      '<span>강화 단계 <b>'+rank+' / '+permanentAbilityMax+'</b></span>'+
      '<span>현재 영구 증가 <b>+'+abilityAmount(abilityBonus(profile,inspectedAbility),ability.unit)+'</b></span>'+
      '<span>강화당 증가 <b>+'+abilityAmount(ability.amount,ability.unit)+'</b></span></div>';
  } else if(panel==='presets'&&!active){
    title='빌드 프리셋';content=renderPresets();
  } else if(panel==='fusion'&&!active){
    title='장비 합성';
    const plan=fusionPlan(profile,salvageSelection);
    if(plan.reason)content='<p class="description">'+escape(plan.reason)+'</p>';
    else content='<p class="description">선택한 장비 3개와 골드 '+plan.gold+'를 사용해 '+rarity[plan.grade][0]+' 등급의 '+slots[plan.slot]+' 한 점을 만듭니다. 장착된 보석과 룬은 반환됩니다.</p>'+
      '<div class="chips base">'+plan.items.map(item=>'<span>'+escape(item.name)+'</span>').join('')+'</div>'+
      '<button class="primary" data-action="fusion-confirm">장비 3개 합성하기</button>';
  } else if(panel==='salvage'&&!active){
    title='선택 장비 분해';
    const items=[...salvageSelection].map(getItem).filter(i=>i&&canSalvage(profile,i));
    const material=items.reduce((sum,item)=>sum+1+item.grade,0);
    content='<p class="description">장비 '+items.length+'개에서 제작 재료 '+material+'개를 얻습니다. 장착된 보석과 룬은 가방으로 돌아옵니다.</p>'+
      '<div class="chips base">'+items.map(item=>'<span>'+escape(item.name)+'</span>').join('')+'</div>'+
      '<button class="primary" data-action="salvage-confirm" '+(items.length?'':'disabled')+'>장비 '+items.length+'개 분해하기</button>';
  } else if(panel==='설정'){
    title='설정';
    content='<div class="settings"><label><span>피해량 표시</span><input id="damage" type="checkbox" '+(profile.settings.damage?'checked':'')+'></label>'+audioControls()+'<label><span>그래픽 품질</span><select id="quality">'+[['auto','자동'],['low','낮음'],['high','높음']].map(([key,name])=>'<option value="'+key+'" '+(profile.settings.quality===key?'selected':'')+'>'+name+'</option>').join('')+'</select></label></div>';
    content+='<div class="actions record-button"><button data-action="reset-review" class="negative">게임 진행 초기화</button></div>';
  } else if(panel==='reset'){
    title='게임 진행을 초기화할까요?';
    content='<p class="description">Auto Adventure RPG의 장비, 재화, 스테이지 기록과 진행 중인 전투가 모두 초기화됩니다. 이 작업은 되돌릴 수 없습니다.</p>'+
      '<div class="actions"><button data-panel="설정">취소</button><button class="negative" data-action="reset-confirm">초기화하고 처음부터 시작</button></div>';
  } else if(panel==='item'&&item&&!active){title=escape(item.name);content=details(item);}
  else if(panel==='result'&&record){title=record.ending?'기본 모험 완료':record.win?'스테이지 클리어':'모험 종료';content=results(record);}
  else if(panel==='camp'&&active){title='모험을 종료할까요?';content='<p class="description">현재 모험을 끝내고 대기실로 돌아갑니다. 지금까지 획득한 골드와 장비는 보관됩니다.</p><div class="actions"><button data-action="close">계속 모험</button><button class="primary" data-action="leave">'+ic('back',16)+'모험 종료하고 대기실로</button></div>';}
  el('app').querySelector('main').inert=Boolean(title);
  el('app').querySelector('.top').inert=Boolean(title);
  el('overlay').innerHTML=title?'<div class="scrim"><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-head"><h2 id="dialog-title">'+title+'</h2>'+(mandatory?'':'<button class="icon-button" data-action="close" aria-label="닫기">'+ic('close',20)+'</button>')+'</div>'+content+'</section></div>':'';
  renderSocketPreview();
}
function update(){renderHeading();renderSide();renderNav();renderOverlay();}
update();
if(!cloudProblem&&!localProblem&&(continuedOldPath||cloud?.state==='new'||localStart?.state==='empty'))save();
const audio=createAudio();
function chime(freq=420){if(!document.hidden)audio.cue(freq,profile.settings);}
document.addEventListener('keydown',event=>{
  if(event.isTrusted&&['Enter',' ','ArrowLeft','ArrowRight'].includes(event.key))audio.unlock();
});
document.addEventListener('click',event=>{
  if(event.isTrusted&&event.target.closest('button,input,select,canvas'))audio.unlock();
  const button=event.target.closest('button');
  if(!button||button.disabled)return;
  const {stage:selected,tab:section,panel:dialog,item,pet,action,ability,itemAction}=button.dataset;
  if(selected&&!run()){stage=Number(selected);update();return;}
  if(section&&!run()){tab=section;panel='';update();window.scrollTo(0,0);return;}
  if(!run()&&tab==='ability-room'&&Object.hasOwn(permanentAbilities,button.dataset.permanentStat)){
    inspectedAbility=button.dataset.permanentStat;panel='permanent-detail';renderOverlay();return;
  }
  if(dialog){panel=dialog;renderOverlay();return;}
  if(item&&!run()){itemId=item;panel='item';renderOverlay();return;}
  if(button.dataset.evolvePet){
    const next=structuredClone(profile);
    if(evolvePet(next,button.dataset.evolvePet))commitProfile(next,'동료가 진화했습니다.');
    return;
  }
  if(pet&&choosePet(profile,pet==='none'?null:pet)){save();update();return;}
  if(ability&&selectAbility(profile,ability)){chime();save();update();return;}
  if(button.dataset.encounter&&selectEncounter(profile,button.dataset.encounter)){chime();save();update();return;}
  if(button.dataset.preset){
    const {preset,presetAction}=button.dataset;
    if(presetAction==='apply'){
      const next=planPreset(profile,preset);
      if(next.reason)tell(next.reason);else commitProfile(next.profile,'프리셋을 적용했습니다.');
    }
    if(presetAction==='replace')commitProfile(savePreset(profile,'',preset),'프리셋을 갱신했습니다.');
    if(presetAction==='remove')commitProfile(removePreset(profile,preset),'프리셋을 삭제했습니다.');
    return;
  }
  if(button.dataset.merge){if(mergeGems(profile,button.dataset.merge)){save();update();tell('보석을 합성했습니다.');}return;}
  if(itemAction){
    const selected=getItem(itemId);
    if(!selected||run())return;
    let ok;
    if(itemAction==='identify'){
      const next=structuredClone(profile);
      if(identifyItem(next,next.loot.find(item=>item.id===selected.id)))commitProfile(next,'숨은 옵션을 감정했습니다.');
      return;
    }
    if(itemAction==='equip')ok=equip(profile,selected);
    else if(itemAction==='favorite'){selected.favorite=!selected.favorite;ok=true;}
    else if(itemAction==='lock'){selected.lock=!selected.lock;ok=true;}
    else {
      const [type,id]=(el('socket-choice')?.value??'/').split('/');
      ok=workshop(profile,selected,itemAction,{type,id,element:el('infusion-element')?.value,index:el('extract-choice')?Number(el('extract-choice').value):undefined,from:getItem(el('transfer-choice')?.value)});
    }
    if(!ok){tell(itemAction==='equip'?'착용 능력치나 무게 제한을 확인하세요.':'재료와 장비 조건을 확인하세요.');return;}
    if(itemAction==='break')panel='';
    tell('장비 변경을 저장했습니다.');save();update();return;
  }
  if(['start','farm','hard','endless'].includes(action)){
    const mode=action==='start'?(profile.cleared.includes(stage)?'farm':'story'):action;
    if(begin(profile,stage,mode)){paused=false;panel='';chime();save();update();}
  }
  if(action==='craft'){
    const created=craftItem(profile,el('craft-slot')?.value);
    if(!created){tell('제작에 필요한 골드와 재료를 확인하세요.');return;}
    itemId=created.id;panel='item';save();update();return;
  }
  if(action==='fusion-inventory'&&!run()){
    tab='equipment';update();el('equipment-collection').scrollIntoView({block:'start'});tell('같은 부위와 등급의 장비 3개를 선택하세요.');return;
  }
  if(action==='fusion-review'&&!run()){panel='fusion';renderOverlay();return;}
  if(action==='fusion-confirm'&&!run()){
    const next=structuredClone(profile);
    const created=fuseItems(next,salvageSelection);
    if(created){
      itemId=created.id;panel='item';
      if(commitProfile(next,'장비 합성을 완료했습니다.'))salvageSelection.clear();
      else {panel='fusion';renderOverlay();}
    }
    return;
  }
  if(action==='salvage-review'&&!run()){panel='salvage';renderOverlay();return;}
  if(action==='salvage-confirm'&&!run()){
    const next=structuredClone(profile);
    const count=salvageItems(next,salvageSelection);
    if(count){
      panel='';
      if(commitProfile(next,'장비 '+count+'개를 분해했습니다.'))salvageSelection.clear();
    }
    return;
  }
  if(action==='roll-permanent'){
    const rolled=rollPermanentAbility(profile);
    if(!rolled)return;
    const {label,amount,unit}=permanentAbilities[rolled.id];
    if(commitProfile(rolled.profile,label+' +'+abilityAmount(amount,unit)+' · 영구 강화')){
      lastPermanentAbility=rolled.id;
      renderSide();
      el('side').querySelector('[data-action="roll-permanent"]:enabled')?.focus({preventScroll:true});
      chime(710);
    }
    return;
  }
  if(action==='rotate')rotate+=Math.PI/4;
  if(action==='close'){panel='';renderOverlay();}
  if(action==='speed'){speed=speed%3+1;button.textContent=speed+'×';}
  if(action==='battle-details'&&run()){
    battleDetails=!battleDetails;
    button.setAttribute('aria-expanded',String(battleDetails));
    renderSide();
    return;
  }
  if(action==='pause'){paused=!paused;button.innerHTML=ic(paused?'play':'pause',14)+(paused?'계속':'일시정지');renderSide();}
  if(action==='camp'&&run()){panel='camp';renderOverlay();return;}
  if(action==='reset-review'){panel='reset';renderOverlay();return;}
  if(action==='reset-confirm'&&panel==='reset'){
    const previous=profile;
    profile=newProfile();
    if(!save({checkpoint:true})){
      profile=previous;
      tell('초기화 내용을 저장할 수 없습니다. 다른 탭을 닫고 다시 시도하세요.');
      return;
    }
    void cloud?.flush();
    stage=profile.unlocked;
    lastPermanentAbility='';
    tab='stage';panel='';itemId='';paused=false;speed=1;rotate=0;
    filter='';query='';grade='';sort='new';page=0;
    salvageSelection.clear();
    update();
    tell('게임 진행을 초기화했습니다.');
    return;
  }
  if(action==='local-restore'&&localProblem?.state==='invalid'){
    if(local.restore(localProblem.raw))location.reload();
    else tell('저장 상태가 바뀌었거나 기기 공간이 부족합니다.');
    return;
  }
  if(action==='local-export'&&localProblem?.raw!=null){
    const href=URL.createObjectURL(new Blob([localProblem.raw],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=href;link.download='auto-adventure-rpg-save-original.json';link.click();
    setTimeout(()=>URL.revokeObjectURL(href),30000);
    return;
  }
  if(action==='cloud-discard'&&cloud&&cloudProblem==='conflict'){
    button.disabled=true;
    cloud.discardLocal().then(done=>{if(done)location.reload();else tell('현재 로그인 계정을 확인하세요.');})
      .catch(()=>tell('클라우드 저장을 다시 불러올 수 없습니다.')).finally(()=>{button.disabled=false;});
    return;
  }
  if(action==='leave'&&run()&&panel==='camp'){
    if(!commitProfile({...profile,active:null},'대기실로 돌아왔습니다.'))return;
    stage=profile.unlocked;tab='stage';panel='';paused=false;speed=1;
    void cloud?.flush();
    update();
    return;
  }
  if(action==='prev'||action==='next'){page+=action==='prev'?-1:1;renderSide();}
});
document.addEventListener('submit',event=>{
  if(event.target.id!=='preset-form')return;
  event.preventDefault();
  const name=new FormData(event.target).get('preset-name');
  const next=savePreset(profile,name);
  if(!next){tell('프리셋 이름을 확인하세요. 같은 이름은 이미 사용 중일 수 있습니다.');return;}
  commitProfile(next,'현재 빌드를 저장했습니다.');
});
document.addEventListener('change',event=>{
  const {id,value,checked}=event.target;
  if(event.target.dataset.salvage){
    const item=getItem(event.target.dataset.salvage);
    if(item&&canSalvage(profile,item)){
      if(checked)salvageSelection.add(item.id);else salvageSelection.delete(item.id);
      renderSide();
      [...el('side').querySelectorAll('[data-salvage]')].find(input=>input.dataset.salvage===item.id)?.focus({preventScroll:true});
    }
  }
  if(id==='favorite-only'){favoriteOnly=checked;page=0;renderSide();}
  if(id==='auto-salvage'&&!run()&&['off','0','1','2'].includes(value)){
    const next={...profile,settings:{...profile.settings,autoSalvage:value==='off'?null:Number(value)}};
    if(!commitProfile(next,'자동 분해 설정을 저장했습니다.'))renderSide();
    return;
  }
  if(id==='socket-choice')renderSocketPreview();
  if(id==='damage')profile.settings.damage=checked;
  if(id==='sound'||id==='music')profile.settings[id]=checked;
  if(id==='musicVolume'||id==='effectsVolume')profile.settings[id]=Number(value);
  if(id==='quality')profile.settings.quality=value;
  if(id==='filter'){filter=value;page=0;renderSide();}
  if(id==='grade'){grade=value;page=0;renderSide();}
  if(id==='sort'){sort=value;page=0;renderSide();}
  if(['damage','sound','music','musicVolume','effectsVolume','quality'].includes(id))save();
});
document.addEventListener('input',event=>{
  const {id,value}=event.target;
  if(id==='musicVolume'||id==='effectsVolume'){
    profile.settings[id]=Number(value);
    event.target.nextElementSibling.value=value+'%';
    return;
  }
  if(id!=='search')return;
  query=event.target.value;page=0;
  const caret=event.target.selectionStart;renderSide();el('search').focus();el('search').setSelectionRange(caret,caret);
});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&panel){panel='';renderOverlay();}});
let frame, last=performance.now(), accumulated=0, lastSave=last, uiTick=last, stopped=false, lastDraw=0;
function loop(now){
  if(stopped)return;
  const active=run();
  const elapsed=now-last,dt=Math.min(.10,elapsed/1000);last=now;
  if(active?.phase==='fight'&&!paused&&!renderError&&!document.hidden&&!panel&&!cloudProblem&&!localProblem){
    if(profile.settings.quality==='auto')graphicsQuality.sample(elapsed);
    const priorKills=active.log.kill;
    const priorLoot=active.log.loot.length;
    accumulated+=dt*speed;
    let dirty=false;
    while(accumulated>=balance.step&&run()?.phase==='fight'){dirty=step(profile)||dirty;accumulated-=balance.step;}
    if(dirty||now-lastSave>=balance.autosave){save();lastSave=now;}
    if(!run()){panel='result';stage=profile.unlocked;chime(profile.result.win?680:180);update();}
    else if(active.phase!=='fight'){chime(520);update();}
    else if(active.log.loot.length>priorLoot){chime(640);tell('전리품 · '+getItem(active.log.loot.at(-1)).name);}
    else if(active.log.kill>priorKills)chime(270);
    if(run()&&uiTick+200<now){refreshCombatHud(run());renderSide();uiTick=now;}
  } else accumulated=0;
  const live=run();
  const musicStage=live?.phase==='fight'&&!paused&&!renderError&&!document.hidden&&!panel&&!cloudProblem&&!localProblem?live.stage:0;
  audio.update(profile.settings,musicStage,Boolean(musicStage&&live.enemies.some(e=>e.type==='boss'||e.type==='hidden')));
  const quality=graphicsQuality.options(profile.settings.quality);
  const period=Math.max(quality.interval,live?0:29);
  if(scene&&!renderError&&!document.hidden&&(live||tab==='stage'||tab==='equipment')&&now-lastDraw>=period-1){
    scene.draw(profile,currentStats(),now,!live,rotate,stage,quality,!live&&tab==='equipment');
    lastDraw=now-lastDraw<period*2?lastDraw+period:now;
  }
  if(toast&&now>nextToast){toast='';el('toast').classList.remove('show');}
  frame=requestAnimationFrame(loop);
}
frame=requestAnimationFrame(loop);
document.addEventListener('visibilitychange',()=>{
  last=performance.now();accumulated=0;graphicsQuality.reset();
  if(document.hidden){audio.mute();save();void cloud?.flush();}
});
window.addEventListener('pagehide',event=>{
  save();void cloud?.flush();audio.mute();
  if(!event.persisted){stopped=true;cancelAnimationFrame(frame);scene?.dispose();audio.close();cloud?.close();}
});
window.addEventListener('storage',event=>{
  if(event.key!==(cloud?.key??key)||stale)return;
  // Suspend stale writers. A reload reads the complete replacement snapshot.
  cloud?.close();audio.close();stale=true;stopped=true;cancelAnimationFrame(frame);paused=true;
  el('app').querySelector('main').inert=true;
  el('app').querySelector('.top').inert=true;
  el('overlay').innerHTML='<div class="scrim"><section class="dialog" role="dialog"><h2>다른 탭에서 게임을 저장했습니다</h2><p>최신 진행 상태를 불러오려면 페이지를 새로고침하세요.</p><a class="secondary" href="'+escape(location.pathname)+'">새로고침</a></section></div>';
});
