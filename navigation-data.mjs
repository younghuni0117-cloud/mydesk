export const DEFAULT_MENUS=[
 {id:'simulation-lab',parent_id:null,label:'Simulation',kind:'folder',href:null},
 {id:'fem-live',parent_id:'simulation-lab',label:'FEM 시각화',kind:'link',href:'fem-live.html'},
 {id:'llm-lab',parent_id:null,label:'LLM 만들기',kind:'folder',href:null},
 {id:'llm-grow',parent_id:'llm-lab',label:'LLM 성장시키기',kind:'link',href:'llm-lab.html'},
 {id:'home',parent_id:null,label:'홈',kind:'link',href:'index.html'},
 {id:'calendar',parent_id:null,label:'가족 달력',kind:'link',href:'calendar.html'},
 {id:'mindmap',parent_id:null,label:'마인드맵',kind:'link',href:'mindmap.html'},
 {id:'restaurants',parent_id:null,label:'맛집 기록',kind:'link',href:'restaurants.html'},
 {id:'career',parent_id:null,label:'커리어',kind:'folder',href:null},
 {id:'experienced-jobs',parent_id:'career',label:'경력직 공고',kind:'folder',href:null},
 {id:'career-resume',parent_id:'career',label:'내 이력서',kind:'link',href:'resume.html'},
 {id:'learning',parent_id:null,label:'학습정보',kind:'folder',href:null},
 {id:'ai',parent_id:'learning',label:'AI',kind:'folder',href:null},
 {id:'reinforcement-learning',parent_id:'ai',label:'강화학습',kind:'folder',href:null},
 {id:'simulation',parent_id:'learning',label:'Simulation',kind:'folder',href:null},
 {id:'physicsnemo',parent_id:'simulation',label:'PhysicsNeMo',kind:'folder',href:null},
 {id:'experiments',parent_id:null,label:'강화학습 체험',kind:'folder',href:null},
 {id:'maze',parent_id:'experiments',label:'미로 탐험',kind:'link',href:'maze.html'},
 {id:'cartpole',parent_id:'experiments',label:'카트폴',kind:'link',href:'cartpole.html'},
 {id:'cartpole-evolution',parent_id:'experiments',label:'Cart-Pole Evolution Lab',kind:'link',href:'cartpole-evolution.html'},
 {id:'robot',parent_id:'experiments',label:'로봇 강화학습',kind:'link',href:'robot.html'},
 {id:'robot-evolution',parent_id:'experiments',label:'로봇 강화학습2',kind:'link',href:'robot-evolution.html'},
 {id:'robotdog',parent_id:'experiments',label:'로봇독 강화학습',kind:'link',href:'robotdog.html'},
 {id:'microduck-rl',parent_id:'experiments',label:'Microduck CPU RL',kind:'link',href:'microduck-browser.html'},
 {id:'swing',parent_id:'experiments',label:'그네타기 강화학습',kind:'link',href:'swing.html'},
 {id:'neon-jump',parent_id:'experiments',label:'Neon Jump',kind:'link',href:'neon-jump.html'},
 {id:'games',parent_id:null,label:'게임',kind:'folder',href:null},
 {id:'auto-adventure-rpg',parent_id:'games',label:'Auto Adventure RPG',kind:'link',href:'auto-adventure-rpg.html'},
 {id:'hanbando-time-war',parent_id:'games',label:'한반도: 시대의 전쟁',kind:'link',href:'hanbando-time-war.html'},
 {id:'rl-mesh-studio',parent_id:'reinforcement-learning',label:'RL Mesh Studio',kind:'link',href:'rl-mesh-studio.html'}
];
export function withMicroduckMenu(menus){
 if(menus.some(m=>m.id==='microduck-rl'&&m.href==='microduck-rl.html'))return menus.map(m=>m.id==='microduck-rl'&&m.href==='microduck-rl.html'?{...m,href:'microduck-browser.html'}:m);
 if(menus.some(m=>m.id==='microduck-rl'||['microduck-rl.html','microduck-browser.html'].includes(m.href)))return menus;
 const next=menus.map(m=>({...m}));
 if(!next.some(m=>m.id==='experiments'))next.push({...DEFAULT_MENUS.find(m=>m.id==='experiments')});
 next.push({...DEFAULT_MENUS.find(m=>m.id==='microduck-rl')});
 return validateMenus(next);
}
export function withFEMMenu(menus){
 const next=menus.map(m=>({...m}));
 for(const entry of DEFAULT_MENUS.filter(m=>['simulation-lab','fem-live'].includes(m.id)))if(!next.some(m=>m.id===entry.id))next.push({...entry});
 return validateMenus(next);
}
export function safeMenuHref(href){
 if(typeof href!=='string'||/\s/.test(href))return false;
 if(/^[a-zA-Z0-9_-]+\.html(?:[?#][^\s]*)?$/.test(href))return true;
 try{const u=new URL(href);return /^https:\/\//.test(href)&&u.protocol==='https:'&&!!u.hostname&&!u.username&&!u.password;}catch{return false;}
}
export function validateMenus(menus){
 if(!Array.isArray(menus)||menus.length>100)throw Error('메뉴는 최대 100개까지 만들 수 있습니다.');
 const ids=new Map();
 for(const menu of menus){
  if(!menu||typeof menu!=='object'||typeof menu.id!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(menu.id)||ids.has(menu.id))throw Error('메뉴 ID가 올바르지 않거나 중복되었습니다.');
  if(typeof menu.label!=='string'||!menu.label.trim()||menu.label.length>80)throw Error('메뉴 이름은 1~80자로 입력해 주세요.');
  if(!['folder','link'].includes(menu.kind)||(menu.kind==='link'&&!safeMenuHref(menu.href)))throw Error('페이지 주소는 .html 경로나 https 주소로 입력해 주세요.');
  if(menu.parent_id!==null&&typeof menu.parent_id!=='string')throw Error('상위 메뉴를 선택해 주세요.');
  if(menu.hidden!==undefined&&typeof menu.hidden!=='boolean')throw Error('숨김 설정이 올바르지 않습니다.');
  ids.set(menu.id,menu);
 }
 for(const menu of menus){
  let current=menu,depth=0;const seen=new Set();
  while(current){
   if(seen.has(current.id))throw Error('자기 자신이나 하위 메뉴 안으로 이동할 수 없습니다.');
   if(++depth>8)throw Error('메뉴는 8단계까지 만들 수 있습니다.');
   seen.add(current.id);
   if(current.parent_id===null)break;
   const parent=ids.get(current.parent_id);if(!parent||parent.kind!=='folder')throw Error('상위 메뉴가 없거나 글 메뉴가 아닙니다.');current=parent;
  }
 }
 return menus;
}
export function menuPath(menus,id){const path=[],seen=new Set();let m=menus.find(m=>m.id===id);while(m&&!seen.has(m.id)){seen.add(m.id);path.unshift(m);m=menus.find(p=>p.id===m.parent_id);}return path;}
export function visibleMenus(menus){return menus.filter(m=>!menuPath(menus,m.id).some(p=>p.hidden===true));}
export function descendantIds(menus,id){const ids=new Set([id]);for(let n=0;n<menus.length;n++){let changed=false;for(const m of menus)if(ids.has(m.parent_id)&&!ids.has(m.id)){ids.add(m.id);changed=true;}if(!changed)break;}return ids;}
export function orderedMenus(menus,parent=null,depth=0){return menus.filter(m=>m.parent_id===parent).flatMap(m=>[{...m,depth},...orderedMenus(menus,m.id,depth+1)]);}
export function folderOptions(menus,excluded=new Set()){return orderedMenus(menus).filter(m=>m.kind==='folder'&&!excluded.has(m.id)).map(m=>({id:m.id,label:menuPath(menus,m.id).map(p=>p.label).join(' / ')}));}
export function legacyMenuId(query,menus){
 if(query.has('menu'))return query.get('menu');
 if(query.get('topic')==='PhysicsNeMo')return 'physicsnemo';
 if(query.get('topic')==='강화학습')return 'reinforcement-learning';
 return query.get('category')==='structural'?'simulation':query.get('category')==='ai'?'ai':null;
}
export function postMenuId(post){return post.menu_id||(post.category==='ai'?'reinforcement-learning':'physicsnemo');}
export function locationFields(menus,id){const menu=menus.find(m=>m.id===id);if(!menu||menu.kind!=='folder')throw Error('글을 저장할 메뉴를 선택해 주세요.');return {menu_id:id,category:menuPath(menus,id).some(m=>m.id==='ai')?'ai':'structural',topic:menu.label};}
export function reorderMenu(menus,id,direction){const copy=structuredClone(menus),item=copy.find(m=>m.id===id),siblings=copy.filter(m=>m.parent_id===item.parent_id),index=siblings.findIndex(m=>m.id===id),other=siblings[index+direction];if(!other)return copy;const a=copy.findIndex(m=>m.id===id),b=copy.findIndex(m=>m.id===other.id);[copy[a],copy[b]]=[copy[b],copy[a]];return copy;}
export function removeMenu(menus,id){const item=menus.find(m=>m.id===id);return menus.filter(m=>m.id!==id).map(m=>m.parent_id===id?{...m,parent_id:item.parent_id}:m);}

// Introduce the new experiment to older shared/cached navigation without replacing custom menus.
export function withSwingMenu(menus){
 if(menus.some(m=>m.id==='swing'||m.href==='swing.html'))return menus;
 const robot=menus.find(m=>m.id==='robot'||m.href==='robot.html');
 if(!robot)return menus;
 const next=menus.slice();next.splice(next.indexOf(robot)+1,0,{id:'swing',parent_id:robot.parent_id,label:'그네타기 강화학습',kind:'link',href:'swing.html'});
 return next;
}

export function withCartPoleEvolution(menus){
 if(menus.length>=100||menus.some(m=>m.id==='cartpole-evolution'||m.href==='cartpole-evolution.html'))return menus;
 const cart=menus.find(m=>m.id==='cartpole'&&m.kind==='link');
 if(!cart)return menus;
 const next=menus.slice();
 next.splice(next.indexOf(cart)+1,0,{...DEFAULT_MENUS.find(m=>m.id==='cartpole-evolution'),parent_id:cart.parent_id});
 return next;
}

export function withNeonJumpMenu(menus){
 const entry=DEFAULT_MENUS.find(m=>m.id==='neon-jump');
 if(menus.length>=100||menus.some(m=>m.id===entry.id||m.href===entry.href))return menus;
 if(!menus.some(m=>m.id===entry.parent_id&&m.kind==='folder'))return menus;
 return [...menus,{...entry}];
}

export function withLLMMenu(menus){
 const [folder,link]=DEFAULT_MENUS.filter(m=>m.id==='llm-lab'||m.id==='llm-grow');
 if(menus.some(m=>m.id===link.id||m.href===link.href))return menus;
 const existing=menus.find(m=>m.id===folder.id);
 if(existing?.kind==='link'||menus.length+(existing?1:2)>100)return menus;
 return [...menus,...(existing?[]:[{...folder}]),{...link}];
}

export function withRLMeshMenu(menus){
 const entry=DEFAULT_MENUS.find(menu=>menu.id==='rl-mesh-studio');
 const hasFolder=menus.some(menu=>menu.id===entry.parent_id&&menu.kind==='folder');
 const existing=menus.find(menu=>menu.id===entry.id||menu.href===entry.href);
 if(existing){
  if(hasFolder&&existing.id===entry.id&&existing.href===entry.href&&existing.parent_id==='experiments'){
   return menus.map(menu=>menu===existing?{...menu,parent_id:entry.parent_id}:menu);
  }
  return menus;
 }
 if(menus.length>=100)return menus;
 const fallback=menus.some(menu=>menu.id==='experiments'&&menu.kind==='folder')?'experiments':null;
 return [...menus,{...entry,parent_id:hasFolder?entry.parent_id:fallback}];
}


export function withAutoAdventureMenu(menus){
 const entry=DEFAULT_MENUS.find(menu=>menu.id==='auto-adventure-rpg');
 const parent=menus.find(menu=>menu.id===entry.parent_id);
 const existing=menus.find(menu=>menu.id===entry.id||menu.href===entry.href);
 if(parent&&parent.kind!=='folder'||existing&&existing.kind!=='link')return menus;
 if(menus.length+(parent?0:1)+(existing?0:1)>100)return menus;
 const next=parent?menus:[...menus,{...DEFAULT_MENUS.find(menu=>menu.id===entry.parent_id)}];
 if(!existing)return [...next,{...entry}];
 if(existing.parent_id===entry.parent_id)return next;
 return next.map(menu=>menu===existing?{...menu,parent_id:entry.parent_id}:menu);
}

export function withHanbandoMenu(menus){
 const entry=DEFAULT_MENUS.find(menu=>menu.id==='hanbando-time-war');
 if(menus.length>=100||menus.some(menu=>menu.id===entry.id||menu.href===entry.href))return menus;
 if(!menus.some(menu=>menu.id==='games'&&menu.kind==='folder'))return menus;
 return [...menus,{...entry}];
}
