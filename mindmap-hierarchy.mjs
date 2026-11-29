// Optional hierarchy state; old maps without collapsedIds render exactly as before.
export function visibleNodeIds(map){
 const all=new Set(map.nodes.map(n=>n.id));
 if(!map.collapsedIds?.length)return all;
 const children=new Map(),incoming=new Set();for(const [a,b]of map.edges){if(!children.has(a))children.set(a,[]);children.get(a).push(b);incoming.add(b);}
 const collapsed=new Set(map.collapsedIds),seen=new Set(),queue=map.nodes.filter(n=>!incoming.has(n.id)).map(n=>n.id);
 if(!queue.length&&map.nodes.length)queue.push(map.nodes[0].id);
 for(let i=0;i<queue.length;i++){const id=queue[i];if(seen.has(id)||!all.has(id))continue;seen.add(id);if(!collapsed.has(id))queue.push(...(children.get(id)||[]));}return seen;
}
export function toggleBranch(map,id){
 if(!map.edges.some(([a])=>a===id))return false;
 const collapsed=new Set(map.collapsedIds||[]);if(collapsed.has(id))collapsed.delete(id);else collapsed.add(id);map.collapsedIds=[...collapsed];
 if(map.layoutMode==='hierarchical')layoutHierarchy(map);return true;
}
export function layoutHierarchy(map){
 const visible=visibleNodeIds(map),byId=new Map(map.nodes.map(n=>[n.id,n])),children=new Map(),incoming=new Set(),old=map.layoutBaseline||{},next={...old},visited=new Set();
 for(const [a,b]of map.edges){if(visible.has(a)&&visible.has(b)){if(!children.has(a))children.set(a,[]);children.get(a).push(b);incoming.add(b);}}
 let row=0;
 function place(id,depth){if(visited.has(id))return null;visited.add(id);const ys=(children.get(id)||[]).map(child=>place(child,depth+1)).filter(v=>v!==null),y=ys.length?(ys[0]+ys.at(-1))/2:row++*90,n=byId.get(id),base={x:depth*300,y};
  const previous=old[id];n.x=base.x+(previous?n.x-previous.x:0);n.y=base.y+(previous?n.y-previous.y:0);next[id]=base;return y;}
 for(const n of map.nodes)if(visible.has(n.id)&&!incoming.has(n.id))place(n.id,0);
 map.layoutBaseline=next;
}
