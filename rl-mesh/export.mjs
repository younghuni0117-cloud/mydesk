import {quality} from './mesh.mjs';
export function exportable(frame){
  const ids=[...new Set(frame.quads.flat())].sort((a,b)=>a-b);
  const numbers=new Map(ids.map((id,i)=>[id,i+1]));
  const nodes=ids.map(id=>frame.points[id]);
  const elements=frame.quads.map(q=>q.map(id=>numbers.get(id)));
  if(!elements.length||nodes.some(p=>!p||!p.every(Number.isFinite))||elements.some(q=>new Set(q).size!==4||!(quality(q.map(id=>nodes[id-1])).jac>0)))throw Error('유효한 Quad 연결 정보를 확인할 수 없습니다.');
  return {nodes,elements,boundary:frame.boundary.filter(id=>numbers.has(id)).map(id=>numbers.get(id)),cutEdges:(frame.cutEdges??[]).map(ids=>ids.map(id=>numbers.get(id)))};
}
export function serialize(format,frame,geometry,type){
  const {nodes,elements,boundary,cutEdges}=exportable(frame);
  if(format==='json')return [JSON.stringify({geometry,nodes,elements,boundary,cutEdges,indexBase:1,metrics:frame.metrics},null,2),'application/json'];
  if(format==='csv'){
    const onBoundary=new Set(boundary);
    return [['record,id,x,y,n1,n2,n3,n4,boundary',...nodes.map(([x,y],i)=>['node',i+1,x,y,'','','','',Number(onBoundary.has(i+1))].join(',')),...elements.map((q,i)=>['quad',i+1,'','',...q,''].join(','))].join('\n'),'text/csv'];
  }
  if(format==='svg'){
    const xs=nodes.map(p=>p[0]),ys=nodes.map(p=>-p[1]);
    const minX=Math.min(...xs),minY=Math.min(...ys),w=Math.max(...xs)-minX,h=Math.max(...ys)-minY;
    return ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[minX-2,minY-2,w+4,h+4].join(' ')+'"><g fill="#d5f4f4" stroke="#126c78" stroke-width=".25">'+elements.map(q=>'<polygon points="'+q.map(id=>nodes[id-1][0]+','+(-nodes[id-1][1])).join(' ')+'"/>').join('')+'</g></svg>','image/svg+xml'];
  }
  if(!['CPS4','CPE4','S4'].includes(type))throw Error('지원하지 않는 Abaqus 요소 유형입니다.');
  const lines=['*Heading','RL Mesh Studio','*Node',...nodes.map(([x,y],i)=>[i+1,x,y,0].join(', ')),'*Element, type='+type+', elset=QUADS',...elements.map((q,i)=>[i+1,...q].join(', ')),'*Nset, nset=CAD_BOUNDARY'];
  for(let i=0;i<boundary.length;i+=16)lines.push(boundary.slice(i,i+16).join(', '));
  return [lines.join('\n')+'\n','text/plain'];
}
export function download(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type}));
  const link=document.createElement('a');link.href=url;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
