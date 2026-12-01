import {SnakeGame,DIRECTIONS} from './model.mjs?v=1';
import {TouchController,readBest,writeBest} from './controller.mjs?v=1';
const $=id=>document.getElementById('snake-'+id),canvas=$('canvas'),ctx=canvas.getContext('2d'),game=new SnakeGame(),controller=new TouchController();
let width=0,height=0,board=null,frame=0,lastTime=null,best=0,lastScore=-1,lastPhase='',lastPaused=null,foodFlash=null,lastDeaths=0;
try{best=readBest(localStorage);}catch{}$('best').textContent=best;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
function announce(text){$('status').textContent=text;}
function size(){const rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;width=rect.width;height=rect.height;canvas.width=Math.max(1,Math.round(width*dpr));canvas.height=Math.max(1,Math.round(height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);const cell=Math.min((width-28)/game.config.columns,(height-28)/game.config.rows);board={cell:Math.max(1,cell),x:(width-cell*game.config.columns)/2,y:(height-cell*game.config.rows)/2};controller.clear();render();}
function point(e){const r=canvas.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};}
function setPause(){if(game.paused)game.resume();else game.pause();controller.clear();lastTime=null;sync();requestFrame();}
function play(){if(['gameover','won'].includes(game.phase))reset();if(game.phase==='ready')game.start();else game.resume();lastTime=null;sync();requestFrame();canvas.focus({preventScroll:true});}
function reset(){game.reset();foodFlash=null;controller.clear();lastTime=null;lastDeaths=0;sync();render();}
$('play').onclick=play;$('toggle').onclick=()=>game.phase==='ready'||['gameover','won'].includes(game.phase)?play():setPause();$('reset').onclick=reset;
canvas.addEventListener('pointerdown',e=>{if(e.button>0||game.phase!=='running'||game.paused)return;const p=point(e);if(!controller.start(e.pointerId,p.x,p.y,width,height))return;e.preventDefault();canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true});render();});
canvas.addEventListener('pointermove',e=>{if(controller.pointer!==e.pointerId)return;e.preventDefault();const p=point(e),direction=controller.move(e.pointerId,p.x,p.y);if(direction)game.turn(direction);render();});
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,e=>{if(controller.end(e.pointerId))render();});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('keydown',e=>{if(e.target.matches('input,textarea,select')||document.body.classList.contains('menu-open'))return;const key=e.key.toLowerCase(),direction={arrowup:'up',w:'up',arrowdown:'down',s:'down',arrowleft:'left',a:'left',arrowright:'right',d:'right'}[key];if(direction){e.preventDefault();game.turn(direction);}else if(e.code==='Space'&&e.target===canvas){e.preventDefault();if(game.phase==='ready')play();else if(['running','respawning'].includes(game.phase))setPause();}});
function pauseForLeaving(){game.pause();controller.clear();lastTime=null;sync();render();}
document.addEventListener('visibilitychange',()=>{if(document.hidden){pauseForLeaving();cancelAnimationFrame(frame);frame=0;}else{size();requestFrame();}});window.addEventListener('blur',pauseForLeaving);window.addEventListener('pagehide',pauseForLeaving);
new MutationObserver(()=>{if(document.body.classList.contains('menu-open'))pauseForLeaving();}).observe(document.body,{attributes:true,attributeFilter:['class']});
window.screen.orientation?.addEventListener('change',pauseForLeaving);window.addEventListener('orientationchange',pauseForLeaving);
new ResizeObserver(size).observe($('stage'));window.addEventListener('resize',size);
function sync(){
 if(game.score!==lastScore){$('score').textContent=game.score;if(game.score>best){const result=(()=>{try{return writeBest(localStorage,game.score,best);}catch{return{best:game.score,saved:false};}})();best=result.best;$('best').textContent=best;if(!result.saved)announce('최고 점수는 이번 화면에만 유지됩니다. 브라우저 저장소에 기록하지 못했습니다.');}if(lastScore>=0&&game.score>lastScore){const head=game.snake[0];foodFlash={x:head.x,y:head.y,time:performance.now()};announce('먹이 획득. '+game.score+'점');}lastScore=game.score;}
 $('lives').textContent=game.lives;
 if(game.deaths!==lastDeaths){lastDeaths=game.deaths;controller.clear();foodFlash=null;announce(game.lives?'충돌했습니다. 남은 목숨 '+game.lives+'개. 잠시 후 다시 시작합니다.':'게임 오버. 최종 '+game.score+'점');}
 if(lastPhase===game.phase&&lastPaused===game.paused)return;lastPhase=game.phase;lastPaused=game.paused;const show=game.phase==='ready'||game.paused||['gameover','won'].includes(game.phase);$('overlay').hidden=!show;
 if(game.phase==='ready'){$('heading').textContent='지렁이 게임';$('message').textContent='화면을 누르고 원하는 방향으로 끌어 주세요.';$('play').textContent='게임 시작';}
 else if(game.phase==='gameover'){$('heading').textContent='GAME OVER';$('message').textContent='최종 '+game.score+'점 · 최고 '+best+'점';$('play').textContent='다시 시작';}
 else if(game.phase==='won'){$('heading').textContent='모든 먹이를 먹었어요!';$('message').textContent='최종 '+game.score+'점 · 최고 '+best+'점';$('play').textContent='다시 시작';}
 else if(game.paused){$('heading').textContent='잠깐 쉬어가기';$('message').textContent='계속 버튼을 누르면 이어서 움직입니다.';$('play').textContent='계속';}
 $('toggle').textContent=game.phase==='ready'?'시작':game.phase==='gameover'||game.phase==='won'?'다시 시작':game.paused?'계속':'일시정지';
}
function round(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function cellPoint(p){return{x:board.x+(p.x+.5)*board.cell,y:board.y+(p.y+.5)*board.cell};}
function render(){if(!board||width<1||height<1)return;ctx.clearRect(0,0,width,height);const c=board.cell,bw=c*game.config.columns,bh=c*game.config.rows;
 const bg=ctx.createLinearGradient(0,0,width,height);bg.addColorStop(0,'#f1f7ef');bg.addColorStop(1,'#e4efdf');ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
 ctx.fillStyle='#f9fcf6';round(board.x,board.y,bw,bh,Math.min(12,c*.6));ctx.fill();ctx.strokeStyle='#9eb99e';ctx.lineWidth=2;ctx.stroke();
 ctx.fillStyle='#dce7d6';for(let y=0;y<game.config.rows;y++)for(let x=0;x<game.config.columns;x++){const p=cellPoint({x,y});ctx.beginPath();ctx.arc(p.x,p.y,Math.max(.6,c*.035),0,Math.PI*2);ctx.fill();}
 if(game.food){const p=cellPoint(game.food);ctx.save();ctx.translate(p.x,p.y);ctx.fillStyle='#e57b65';ctx.beginPath();ctx.ellipse(-c*.12,0,c*.22,c*.31,-.2,0,Math.PI*2);ctx.ellipse(c*.12,0,c*.22,c*.31,.2,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#8b7658';ctx.lineWidth=Math.max(1.5,c*.07);ctx.beginPath();ctx.moveTo(0,-c*.24);ctx.quadraticCurveTo(-c*.06,-c*.4,c*.03,-c*.44);ctx.stroke();ctx.fillStyle='#72a465';ctx.beginPath();ctx.ellipse(c*.15,-c*.34,c*.15,c*.065,-.5,0,Math.PI*2);ctx.fill();ctx.fillStyle='#fff5eaaa';ctx.beginPath();ctx.ellipse(-c*.15,-c*.08,c*.05,c*.1,.3,0,Math.PI*2);ctx.fill();ctx.restore();}
 const alpha=motion.matches?1:Math.min(1,game.accumulator*game.stepsPerSecond),positions=game.snake.map((p,i)=>{const prev=game.previous[i]||game.previous.at(-1)||p;return cellPoint({x:prev.x+(p.x-prev.x)*alpha,y:prev.y+(p.y-prev.y)*alpha});});
 ctx.save();ctx.lineCap='round';ctx.lineJoin='round';if(game.phase==='respawning')ctx.globalAlpha=.5;
 if(positions.length){ctx.strokeStyle='#5d9561';ctx.lineWidth=c*.76;ctx.beginPath();positions.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.stroke();ctx.strokeStyle='#88b575';ctx.lineWidth=c*.47;ctx.stroke();for(let i=positions.length-1;i>0;i--){const p=positions[i];ctx.fillStyle=i%2?'#9ac481':'#8cba76';ctx.beginPath();ctx.arc(p.x,p.y,c*.31,0,Math.PI*2);ctx.fill();}
 const h=positions[0],d=DIRECTIONS[game.direction],angle=Math.atan2(d.y,d.x);ctx.save();ctx.translate(h.x,h.y);ctx.rotate(angle);ctx.fillStyle='#72a75e';ctx.beginPath();ctx.ellipse(0,0,c*.45,c*.4,0,0,Math.PI*2);ctx.fill();for(const side of [-1,1]){ctx.fillStyle='#fffdf3';ctx.beginPath();ctx.arc(c*.18,side*c*.21,c*.115,0,Math.PI*2);ctx.fill();ctx.fillStyle='#253d30';ctx.beginPath();ctx.arc(c*.22,side*c*.21,c*.055,0,Math.PI*2);ctx.fill();}ctx.strokeStyle='#355b39';ctx.lineWidth=Math.max(1,c*.04);ctx.beginPath();ctx.arc(c*.14,0,c*.15,-.55,.55);ctx.stroke();ctx.restore();}ctx.restore();
 if(foodFlash&&!motion.matches){const age=(performance.now()-foodFlash.time)/500;if(age<1){const p=cellPoint(foodFlash);ctx.strokeStyle=`rgba(96,155,85,${1-age})`;ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,c*(.45+age),0,Math.PI*2);ctx.stroke();}else foodFlash=null;}
 if(game.phase==='respawning'){ctx.fillStyle='#ffffffd9';round(width/2-94,20,188,36,10);ctx.fill();ctx.fillStyle='#5c735e';ctx.font='500 14px sans-serif';ctx.textAlign='center';ctx.fillText('다시 출발할 준비 중…',width/2,43);}
 if(controller.pointer!==null)drawController();
}
function drawController(){const {center:pos,drawRadius:r,direction}=controller;ctx.save();ctx.translate(pos.x,pos.y);ctx.fillStyle='#ffffff75';ctx.strokeStyle='#44785980';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
 const arm=r*.3,reach=r*.88;ctx.fillStyle='#5e906640';ctx.beginPath();ctx.moveTo(-arm,-reach);ctx.lineTo(arm,-reach);ctx.lineTo(arm,-arm);ctx.lineTo(reach,-arm);ctx.lineTo(reach,arm);ctx.lineTo(arm,arm);ctx.lineTo(arm,reach);ctx.lineTo(-arm,reach);ctx.lineTo(-arm,arm);ctx.lineTo(-reach,arm);ctx.lineTo(-reach,-arm);ctx.lineTo(-arm,-arm);ctx.closePath();ctx.fill();
 for(const [key,d]of Object.entries(DIRECTIONS)){ctx.save();ctx.translate(d.x*r*.62,d.y*r*.62);ctx.rotate(Math.atan2(d.y,d.x));ctx.fillStyle=direction===key?'#356746cc':'#4e755a80';ctx.beginPath();ctx.moveTo(r*.09,0);ctx.lineTo(-r*.055,-r*.075);ctx.lineTo(-r*.055,r*.075);ctx.closePath();ctx.fill();ctx.restore();}const len=Math.hypot(controller.delta.x,controller.delta.y),scale=Math.min(1,r*.22/Math.max(1,len));ctx.fillStyle='#57876480';ctx.beginPath();ctx.arc(controller.delta.x*scale,controller.delta.y*scale,r*.17,0,Math.PI*2);ctx.fill();ctx.restore();}
function requestFrame(){if(!frame&&!document.hidden)frame=requestAnimationFrame(loop);}
function loop(time){frame=0;const active=['running','respawning'].includes(game.phase)&&!game.paused&&!document.hidden;if(active){if(lastTime!==null)game.update((time-lastTime)/1000);lastTime=time;sync();render();requestFrame();}else{lastTime=null;sync();render();}}
size();sync();requestFrame();
