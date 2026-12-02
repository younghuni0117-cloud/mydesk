import {formatControls,applyTextFormat} from './sticky-format.mjs?v=picker2';
import {COLORS,clamp,validKey,newKey,newNote,validNote,boardPoint,zoomAt,changeStatus,createdDate} from './sticky-data.mjs?v=format1';
import {NoteStorage} from './sticky-storage.mjs?v=format1';
import {cache} from './sticky-cache.mjs?v=1';
import {SHARED_MODEL_URL,SHARED_MODEL_KEY} from './robot-shared-config.mjs';
const $=id=>document.getElementById(id),board=$('board'),world=$('board-world'),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const paint={yellow:'#f7e8a2',pink:'#f0ccd1',blue:'#c7e0e9',green:'#d7e5b7',purple:'#dfd0e9'},names={yellow:'노랑',pink:'분홍',blue:'하늘',green:'연두',purple:'보라'};
let key,localAvailable=true;const incoming=new URLSearchParams(location.hash.slice(1)).get('board');try{key=validKey(incoming)?incoming:localStorage.getItem('mydesk.sticky.connection.v1');if(!validKey(key))key=newKey();localStorage.setItem('mydesk.sticky.connection.v1',key);}catch{localAvailable=false;key=validKey(incoming)?incoming:newKey();}if(incoming||!localAvailable){const u=new URL(location.href);u.hash=localAvailable?'':'board='+key;history.replaceState(null,'',u);}
const viewKey='mydesk.sticky.view.'+key.slice(-20);let view={x:0,y:0,z:1};try{const saved=JSON.parse(localStorage.getItem(viewKey)||'null');if(saved&&['x','y','z'].every(k=>Number.isFinite(saved[k]))&&saved.z>=.1&&saved.z<=2.5)view=saved;}catch{}
function boardRect(){const r=board.getBoundingClientRect();return {left:r.left+board.clientLeft,top:r.top+board.clientTop,width:board.clientWidth,height:board.clientHeight};}
let selected=null,drag=null,pinch=null,listMode='archived',persistTimer,suppressNoteClick=false,deferredRender=false;const elements=new Map(),pointers=new Map();
const store=new NoteStorage({key,url:SHARED_MODEL_URL.replace(/robot_shared_model$/,'rpc/sticky_board'),apiKey:SHARED_MODEL_KEY,cache:cache(),busy:()=>Boolean(drag||pinch),onchange:render,status:text=>{$('save-status').hidden=false;$('save-status').textContent=text;}});
function applyView(){world.style.transform=`translate(${view.x}px,${view.y}px) scale(${view.z})`;clearTimeout(persistTimer);persistTimer=setTimeout(()=>{try{localStorage.setItem(viewKey,JSON.stringify(view));}catch{$('save-status').textContent='화면 위치 저장 실패 · 메모의 웹 저장 상태를 확인하세요.';}},200);}
function origin(){const rect=boardRect();return boardPoint({x:rect.left+Math.min(rect.width*.3,160),y:rect.top+70},rect,view);}
function save(note){note.updatedAt=new Date().toISOString();try{store.queue(note);}catch(e){$('save-status').textContent=e.message;}}
function front(note){if(selected===note.id)return;selected=note.id;note.z=Math.max(...store.notes.map(n=>n.z),0)+1;save(note);render();}
function position(el,n){el.style.left=n.x+'px';el.style.top=n.y+'px';el.style.width=n.width+'px';el.style.height=n.height+'px';el.style.zIndex=n.z;el.style.setProperty('--angle',n.rotation+'deg');el.dataset.color=n.color;el.classList.toggle('is-selected',selected===n.id);el.querySelector('.note-date').textContent=createdDate(n);el.formatUI?.update(n);for(const b of el.querySelectorAll('.note-color'))b.setAttribute('aria-pressed',String(b.dataset.color===n.color));}
function createElement(n){const el=node('article');el.className='sticky-note';el.dataset.id=n.id;el.setAttribute('aria-label','포스트잇 메모');const handle=node('button','···');handle.className='note-handle';handle.setAttribute('aria-label','메모 이동 · 방향키로 이동');handle.title='잡아서 이동';handle.type='button';const text=node('textarea');text.className='note-text';text.maxLength=10000;text.placeholder='생각을 적어보세요…';text.setAttribute('aria-label','메모 내용');text.value=n.text;text.readOnly=true;let textScroll=null;text.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&document.activeElement===text)textScroll={id:e.pointerId,y:e.clientY,top:text.scrollTop};});text.addEventListener('pointermove',e=>{if(textScroll?.id===e.pointerId&&text.scrollHeight>text.clientHeight&&text.selectionStart===text.selectionEnd&&Math.abs(e.clientY-textScroll.y)>7){e.preventDefault();text.scrollTop=textScroll.top-(e.clientY-textScroll.y);}});for(const type of ['pointerup','pointercancel'])text.addEventListener(type,()=>{textScroll=null;});text.addEventListener('input',()=>{const current=store.notes.find(r=>r.id===n.id);if(current){current.text=text.value;save(current);}});text.addEventListener('focus',()=>{text.readOnly=false;const current=store.notes.find(r=>r.id===n.id);if(current)front(current);});const footer=node('div');footer.className='note-footer';const date=node('time');date.className='note-date';footer.append(date);el.formatUI=formatControls({noteId:n.id,paper:el,text,getNote:id=>store.notes.find(n=>n.id===id),save});footer.append(el.formatUI.element);el.formatUI.update(n);const actions=node('div');actions.className='note-actions';for(const [label,state]of [['보관','archived'],['휴지통','trashed']]){const b=node('button',label);b.onclick=()=>move(n.id,state);actions.append(b);}const resize=node('button');resize.className='note-resize';resize.setAttribute('aria-label','메모 크기 조절 · 방향키로 조절');el.append(handle,text,actions,footer,resize);handle.onkeydown=e=>keyboardMove(e,n.id,false);resize.onkeydown=e=>keyboardMove(e,n.id,true);return el;}
function render(){if(drag||pinch){deferredRender=true;return;}deferredRender=false;const notes=store.notes,active=notes.filter(n=>n.status==='active');if(drag?.note&&!active.some(n=>n.id===drag.note.id)){drag=null;pinch=null;pointers.clear();}for(const [id,el]of elements)if(!active.some(n=>n.id===id)){el.remove();elements.delete(id);}for(const n of active){let el=elements.get(n.id);if(!el){el=createElement(n);elements.set(n.id,el);world.append(el);}position(el,drag?.note?.id===n.id?drag.note:n);const text=el.querySelector('textarea');if(document.activeElement!==text&&text.value!==n.text)text.value=n.text;}$('board-empty').hidden=active.length>0;$('archive-count').textContent=notes.filter(n=>n.status==='archived').length;$('trash-count').textContent=notes.filter(n=>n.status==='trashed').length;if($('bin-dialog').open)renderList();}
function keyboardMove(e,id,resize){const delta={ArrowLeft:[-10,0],ArrowRight:[10,0],ArrowUp:[0,-10],ArrowDown:[0,10]}[e.key];if(!delta)return;e.preventDefault();const n=store.notes.find(n=>n.id===id);if(!n)return;if(resize){n.width=clamp(n.width+delta[0],160,600);n.height=clamp(n.height+delta[1],140,700);}else{n.x=clamp(n.x+delta[0],-10000,10000);n.y=clamp(n.y+delta[1],-10000,10000);}save(n);render();}
function move(id,status){const n=store.notes.find(n=>n.id===id);if(!n)return;const el=elements.get(id);if(el){const bin=$(status==='archived'?'archive-bin':'trash-bin'),a=el.getBoundingClientRect(),b=bin.getBoundingClientRect();el.style.setProperty('--away-x',((b.left+b.width/2-a.left-a.width/2)/view.z)+'px');el.style.setProperty('--away-y',((b.top+b.height/2-a.top-a.height/2)/view.z)+'px');el.classList.add('is-leaving');}setTimeout(()=>{const current=store.notes.find(n=>n.id===id);if(!current)return;save(changeStatus(current,status));render();},matchMedia('(prefers-reduced-motion:reduce)').matches?0:170);}
function restore(n){const visible=boardPoint({x:boardRect().left,y:boardRect().top},boardRect(),view);if(n.x<visible.x-600||n.x>visible.x+board.clientWidth/view.z||n.y<visible.y-700||n.y>visible.y+board.clientHeight/view.z)Object.assign(n,origin());n.z=Math.max(0,...store.notes.map(r=>r.z))+1;save(changeStatus(n,'active'));selected=n.id;render();}
function renderList(){$('bin-title').textContent=listMode==='archived'?'보관한 메모':'휴지통';$('empty-trash').hidden=listMode!=='trashed';$('bin-list').replaceChildren();const notes=store.notes.filter(n=>n.status===listMode);if(!notes.length)$('bin-list').append(node('p','메모가 없습니다.'));for(const n of notes){const card=node('article');card.className='bin-card';card.style.setProperty('--paper',paint[n.color]);const preview=node('p',n.text||'빈 메모');applyTextFormat(preview,n);card.append(preview,node('small',createdDate(n)));const back=node('button','복원');back.onclick=()=>restore({...n});card.append(back);const remove=node('button',listMode==='archived'?'휴지통':'영구 삭제');remove.onclick=()=>{if(listMode==='archived'){save(changeStatus(n,'trashed'));render();}else if(confirm('이 메모를 영구 삭제할까요? 복원할 수 없습니다.')){store.purge(n.id);render();}};card.append(remove);$('bin-list').append(card);}}
$('new-note').onclick=()=>{const n=newNote(store.notes,origin());n.color=COLORS[store.notes.length%COLORS.length];n.compact=true;selected=n.id;save(n);render();elements.get(n.id)?.querySelector('textarea').focus();};
board.addEventListener('contextmenu',e=>{if(e.target.closest('.note-text[readonly],.note-handle'))e.preventDefault();});
board.addEventListener('dragstart',e=>{if(e.target.closest('.sticky-note'))e.preventDefault();});
function binAt(x,y){for(const el of document.querySelectorAll('.board-bin')){const r=el.getBoundingClientRect();if(x>=r.left-12&&x<=r.right+12&&y>=r.top-12&&y<=r.bottom+12)return el;}return null;}
board.addEventListener('pointerdown',e=>{if(e.target.closest('.note-color,.note-actions,.board-bins,.note-format'))return;const text=e.target.closest('.note-text');if(text&&document.activeElement===text)return;suppressNoteClick=false;const entry=e.target.closest('.sticky-note'),rect=boardRect();if(!text&&document.activeElement?.closest('.sticky-note'))document.activeElement.blur();e.preventDefault();board.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2){if(drag?.note){save(drag.note);elements.get(drag.note.id)?.classList.remove('is-dragging');}drag=null;const [a,b]=[...pointers.values()];pinch={distance:Math.hypot(a.x-b.x,a.y-b.y),view:{...view},center:{x:(a.x+b.x)/2-rect.left,y:(a.y+b.y)/2-rect.top}};return;}if(entry){const n=store.notes.find(n=>n.id===entry.dataset.id);front(n);drag={pointerId:e.pointerId,note:{...n},original:{...n},x:e.clientX,y:e.clientY,resize:!!e.target.closest('.note-resize'),pendingText:text};if(!text)entry.classList.add('is-dragging');}else drag={pointerId:e.pointerId,view:{...view},x:e.clientX,y:e.clientY};});
document.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;if(e.cancelable)e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&pointers.size===2){const [a,b]=[...pointers.values()],rect=boardRect(),z=pinch.view.z*Math.hypot(a.x-b.x,a.y-b.y)/Math.max(1,pinch.distance);view=zoomAt(pinch.view,z,pinch.center);view.x+=(a.x+b.x)/2-rect.left-pinch.center.x;view.y+=(a.y+b.y)/2-rect.top-pinch.center.y;applyView();return;}if(!drag||drag.pointerId!==e.pointerId)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(drag.pendingText){if(Math.hypot(dx,dy)<8)return;drag.pendingText=null;suppressNoteClick=true;document.activeElement?.blur();elements.get(drag.note.id)?.classList.add('is-dragging');}if(drag.note){const n=drag.note,o=drag.original;if(drag.resize){n.width=clamp(o.width+dx/view.z,160,600);n.height=clamp(o.height+dy/view.z,140,700);}else{n.x=clamp(o.x+dx/view.z,-10000,10000);n.y=clamp(o.y+dy/view.z,-10000,10000);}position(elements.get(n.id),n);for(const bin of document.querySelectorAll('.board-bin'))bin.classList.toggle('is-target',!drag.resize&&bin===binAt(e.clientX,e.clientY));}else{view={...drag.view,x:drag.view.x+dx,y:drag.view.y+dy};applyView();}},{passive:false});
function endGesture(e){
 if(!pointers.has(e.pointerId))return;pointers.delete(e.pointerId);
 if(pinch){pinch=null;if(pointers.size===1){const [id,p]=[...pointers][0];drag={pointerId:id,view:{...view},x:p.x,y:p.y};return;}drag=null;render();return;}
 if(drag&&drag.pointerId!==e.pointerId)return;
 const finished=drag;drag=null;
 if(finished?.pendingText){if(e.type==='pointerup'){e.preventDefault();finished.pendingText.readOnly=false;finished.pendingText.focus();}if(deferredRender)render();return;}
 if(finished?.note){const latest=store.notes.find(n=>n.id===finished.note.id),n=latest?{...latest,x:finished.note.x,y:finished.note.y,width:finished.note.width,height:finished.note.height,z:finished.note.z}:null;
  elements.get(finished.note.id)?.classList.remove('is-dragging');
  if(n){const bin=e.type==='pointercancel'||finished.resize?null:binAt(e.clientX,e.clientY);save(n);if(bin)move(n.id,bin.dataset.bin);}
 }
 for(const bin of document.querySelectorAll('.board-bin'))bin.classList.remove('is-target');render();
}
board.addEventListener('click',e=>{if(suppressNoteClick){e.preventDefault();e.stopPropagation();suppressNoteClick=false;}},true);
document.addEventListener('pointerup',endGesture);document.addEventListener('pointercancel',endGesture);board.addEventListener('wheel',e=>{if(!e.ctrlKey||e.target.closest('textarea'))return;e.preventDefault();const r=boardRect();view=zoomAt(view,view.z*Math.exp(-e.deltaY*.005),{x:e.clientX-r.left,y:e.clientY-r.top});applyView();},{passive:false});
for(const [id,status]of [['archive-bin','archived'],['trash-bin','trashed']])$(id).onclick=()=>{listMode=status;renderList();$('bin-dialog').showModal();};$('close-bin').onclick=()=>$('bin-dialog').close();$('empty-trash').onclick=()=>{const notes=store.notes.filter(n=>n.status==='trashed');if(notes.length&&confirm(notes.length+'개 메모를 영구 삭제할까요?')){for(const n of notes)store.purge(n.id);render();}};
window.addEventListener('hashchange',async()=>{const next=new URLSearchParams(location.hash.slice(1)).get('board');if(validKey(next)&&next!==key){await store.persist();location.reload();}});
window.addEventListener('online',()=>store.poll());document.addEventListener('visibilitychange',()=>{if(document.hidden)store.flush();else store.poll();});window.addEventListener('beforeunload',e=>{if(store.pending.size&&store.failedLocal){e.preventDefault();e.returnValue='';}});setInterval(()=>{if(!document.hidden&&!drag&&!document.activeElement?.matches('.note-text'))store.poll();},5000);
applyView();$('new-note').disabled=true;board.inert=true;await store.init();for(const note of store.notes){if(!note.compact){save({...note,width:Math.max(160,note.width*.7),height:Math.max(140,note.height*.7),compact:true});}}render();$('new-note').disabled=false;board.inert=false;if(!localAvailable)$('save-status').textContent='기기 저장소를 사용할 수 없습니다. 이 페이지 주소를 보관해 주세요.';

const connectionBar = document.createElement('div');
connectionBar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;padding:8px 0';
const connectButton = node('button', '기기 연결');
connectButton.type = 'button';
const fitNotes = node('button', '메모 모아보기');
fitNotes.type = 'button';
fitNotes.onclick = () => {
 const notes = store.notes.filter(note => note.status === 'active');
 if (!notes.length) return;
 const left = Math.min(...notes.map(note => note.x));
 const top = Math.min(...notes.map(note => note.y));
 const right = Math.max(...notes.map(note => note.x + note.width));
 const bottom = Math.max(...notes.map(note => note.y + note.height));
 const z = clamp(Math.min((board.clientWidth - 60) / Math.max(160, right-left), (board.clientHeight - 100) / Math.max(150, bottom-top)), .1, 1);
 view = {x:30-left*z,y:30-top*z,z};
 applyView();
};
connectionBar.append(connectButton, fitNotes);
$('sticky-home-board').prepend(connectionBar);
const connectionDialog = document.createElement('dialog');
const connectionTitle = node('h2', '포스트잇 기기 연결');
const connectionHelp = node('p', '메모가 있는 기기에서 연결 링크를 복사해 다른 기기에서 여세요. 같은 게시판의 메모가 자동으로 동기화됩니다. 이 링크를 가진 사람은 메모를 읽고 수정할 수 있습니다.');
const connectionURL = document.createElement('input');
connectionURL.type = 'text';
connectionURL.readOnly = true;
connectionURL.setAttribute('aria-label', '현재 게시판 연결 링크');
connectionURL.style.cssText = 'display:block;width:100%;margin:12px 0';
const copyConnection = node('button', '연결 링크 복사');
copyConnection.type = 'button';
const connectionFeedback = node('p', '');
connectionFeedback.setAttribute('role', 'status');
copyConnection.onclick = async () => {
 await store.flush();
 await store.poll();
 if (!store.ready || store.pending.size) {
  connectionFeedback.textContent = '메모가 아직 웹에 저장되지 않았습니다. 인터넷 연결을 확인한 뒤 다시 복사해 주세요.';
  return;
 }
 try { await navigator.clipboard.writeText(connectionURL.value); connectionFeedback.textContent = '링크를 복사했습니다. 다른 기기에서 이 링크를 여세요.'; }
 catch { connectionURL.select(); connectionFeedback.textContent = '선택된 링크를 복사해 주세요.'; }
};
const importLabel = node('label', '다른 기기의 연결 링크');
const importConnection = document.createElement('input');
importConnection.type = 'url';
importConnection.id = 'sticky-connection-import';
importLabel.htmlFor = importConnection.id;
importConnection.style.cssText = 'display:block;width:100%;margin:12px 0';
const applyConnection = node('button', '이 게시판 연결');
applyConnection.type = 'button';
applyConnection.onclick = async () => {
 let target;
 try { target = new URL(importConnection.value); } catch { connectionFeedback.textContent = '연결 링크 전체를 입력해 주세요.'; return; }
 const next = new URLSearchParams(target.hash.slice(1)).get('board');
 if (target.origin !== location.origin || !validKey(next)) { connectionFeedback.textContent = 'My Desk 게시판 연결 링크를 확인해 주세요.'; return; }
 await store.flush();
 await store.persist();
 if (store.pending.size) { connectionFeedback.textContent = '현재 메모를 웹에 저장한 뒤 다시 연결해 주세요.'; return; }
 const destination = new URL(location.href);
 destination.hash = 'board=' + next;
 location.href = destination.href;
};
const closeConnection = node('button', '닫기');
closeConnection.type = 'button';
closeConnection.onclick = () => connectionDialog.close();
connectionDialog.append(connectionTitle, connectionHelp, connectionURL, copyConnection, importLabel, importConnection, applyConnection, closeConnection, connectionFeedback);
document.body.append(connectionDialog);
connectButton.onclick = async () => {
 const share = new URL('index.html', location.href);
 share.hash = 'board=' + key;
 connectionURL.value = share.href;
 connectionDialog.showModal();
 await store.flush();
 await store.poll();
 connectionFeedback.textContent = store.ready && !store.pending.size ? '웹에 저장된 메모 ' + store.notes.filter(note => note.status === 'active').length + '개 · 이 링크를 다른 기기에서 여세요.' : '웹 연결을 확인해 주세요. 아직 연결 링크를 전달하지 마세요.';
};

if (incoming) fitNotes.click();
