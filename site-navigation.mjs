import {SHARED_MODEL_URL,SHARED_MODEL_KEY} from './robot-shared-config.mjs';
import {DEFAULT_MENUS,visibleMenus,validateMenus,menuPath,legacyMenuId,safeMenuHref,withSwingMenu,withCartPoleEvolution,withFEMMenu,withNeonJumpMenu,withLLMMenu,withRLMeshMenu,withAutoAdventureMenu,withMicroduckMenu,withHanbandoMenu} from './navigation-data.mjs?v=hanbando1';
const endpoint=SHARED_MODEL_URL.replace(/robot_shared_model$/,'site_navigation'),key='mydesk.navigation.v1';
function withNewsMenus(menus) {
 const result = menus.map(menu => ({...menu}));
 if (!result.some(menu => menu.id === 'news')) result.push({id:'news',parent_id:null,label:'뉴스',kind:'folder',href:null});
 if (!result.some(menu => menu.id === 'lg-display-news')) result.push({id:'lg-display-news',parent_id:'news',label:'LG디스플레이 뉴스',kind:'link',href:'lg-display-news.html'});
 return result;
}
function hydrateMenus(menus){
 return withHanbandoMenu(withMicroduckMenu(withAutoAdventureMenu(withRLMeshMenu(withNewsMenus(withLLMMenu(withNeonJumpMenu(withFEMMenu(withCartPoleEvolution(withSwingMenu(menus))))))))));
}
let state={id:'main',menus:withNewsMenus(structuredClone(DEFAULT_MENUS)),revision:0,online:false},loading=null,selection;
try{const cached=JSON.parse(localStorage.getItem(key)||'null');if(cached){validateMenus(cached.menus);state={...cached,menus:hydrateMenus(cached.menus),online:false};}}catch{}
export const navigationState=()=>state;
function saveCache(){try{localStorage.setItem(key,JSON.stringify(state));}catch{}}
export function selectNavigationMenu(id){selection=id;renderNavigation();}
export function acceptNavigation(row){validateMenus(row.menus);state={...row,menus:hydrateMenus(row.menus),online:true};saveCache();renderNavigation();window.dispatchEvent(new CustomEvent('navigation-updated',{detail:state}));return state;}
export async function loadNavigation(refresh=false){
 if(loading&&!refresh)return loading;
 loading=(async()=>{try{const response=await fetch(endpoint+'?id=eq.main&select=id,menus,revision,updated_at',{headers:{apikey:SHARED_MODEL_KEY}});if(!response.ok)throw Error('Unavailable');const [row]=await response.json();if(!row)throw Error('Missing');return acceptNavigation(row);}catch{state.online=false;renderNavigation();return state;}})();return loading;
}
export async function saveNavigation(menus,token,postMoves=[]){
 validateMenus(menus);if(!state.online)throw Error('서버에 연결된 후 메뉴를 수정해 주세요.');
 const response=await fetch(endpoint.replace(/site_navigation$/,'rpc/blog_navigation_save'),{method:'POST',headers:{apikey:SHARED_MODEL_KEY,'Content-Type':'application/json','x-client-info':'mydesk-blog/'+token},body:JSON.stringify({expected_revision:state.revision,new_menus:menus,post_moves:postMoves})});
 if(!response.ok){let detail;try{detail=await response.json();}catch{}throw Error(detail?.message||'메뉴를 저장하지 못했습니다. 관리 연결과 인터넷 연결을 확인해 주세요.');}
 return acceptNavigation(await response.json());
}
function makeLink(label,href,active=false){const a=document.createElement('a');a.className='nav-item';a.textContent=label;a.href=href;if(active){a.classList.add('is-current');a.setAttribute('aria-current','page');}if(href.startsWith('https://')&&new URL(href).origin!==location.origin){a.target='_blank';a.rel='noopener noreferrer';}return a;}
export function renderNavigation(){
 const nav=document.querySelector('#sidebar nav');if(!nav)return;
 const open=new Set([...nav.querySelectorAll('details[open]')].map(el=>el.dataset.menuId)),menus=visibleMenus(state.menus).filter(m=>!['maze','cartpole','ai-office'].includes(m.id)&&!['maze.html','cartpole.html','ai-office.html'].includes(m.href?.split(/[?#]/)[0])),query=new URLSearchParams(location.search),selected=selection??legacyMenuId(query,menus),ancestors=new Set(menuPath(menus,selected).map(m=>m.id));
 const currentFile=location.pathname.split('/').pop()||'index.html';
 const homeStudioAncestors=currentFile==='index.html'?new Set(menuPath(menus,'rl-mesh-studio').map(item=>item.id)):new Set();
 const activeLinkAncestors=new Set(menuPath(menus,menus.find(item=>item.href===currentFile)?.id).map(item=>item.id));
 function build(parent){const fragment=document.createDocumentFragment();for(const m of menus.filter(m=>m.parent_id===parent)){
  const href=m.kind==='folder'?'blog.html?menu='+encodeURIComponent(m.id):m.href;
  if(m.kind==='link'&&!safeMenuHref(href))continue;
  const active=m.kind==='folder'?document.body.dataset.page==='blog'&&selected===m.id:!href.startsWith('https://')&&href.split(/[?#]/)[0]===currentFile;
  if(m.kind==='folder'&&menus.some(c=>c.parent_id===m.id)){
   const d=document.createElement('details');d.className='nav-group';d.dataset.menuId=m.id;d.open=open.has(m.id)||ancestors.has(m.id)||['learning','experiments'].includes(m.id)||m.id==='games'&&currentFile==='index.html'||activeLinkAncestors.has(m.id)||homeStudioAncestors.has(m.id);
   const summary=document.createElement('summary'),label=document.createElement('a');label.className='nav-folder-link';label.textContent=m.label;label.href=href;if(active)label.setAttribute('aria-current','page');summary.append(['llm-lab','news'].includes(m.id) ? m.label : label);d.append(summary);
   const children=document.createElement('div');children.className='nav-submenu';children.append(build(m.id));d.append(children);fragment.append(d);
  }else{const a=makeLink(m.label,href,active);a.dataset.menuId=m.id;fragment.append(a);}
 }return fragment;}
 nav.replaceChildren(build(null));window.syncCalendarMenuLinks?.();
}
renderNavigation();
