import {area,contains,discretize,distance,mix,validateLoops} from './geometry.mjs';

const tau=2*Math.PI;
const validNumber=n=>Number.isFinite(n)&&Math.abs(n)<=1e6;
const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(validNumber);
function endpoint(s,end){
  if(s.type==='line'||s.type==='bezier')return end?s.b:s.a;
  const t=end?s.end:s.start;
  return [s.x+s.rx*Math.cos(t),s.y+s.ry*Math.sin(t)];
}
export function validateGeometry(g){
  if(!g||typeof g.name!=='string'||!g.name.trim()||g.name.length>100||
    !Number.isInteger(g.level)||g.level<1||g.level>4||!Array.isArray(g.outer)||!Array.isArray(g.holes)||g.holes.length>16)throw Error('CAD 이름, 난이도 또는 경계 데이터가 올바르지 않습니다.');
  for(const loop of [g.outer,...g.holes]){
    if(!Array.isArray(loop)||!loop.length||loop.length>300)throw Error('각 경계는 1–300개 구간이어야 합니다.');
    for(const [i,s] of loop.entries()){
      const valid=s&&(s.type==='line'||s.type==='bezier'
        ?validPoint(s.a)&&validPoint(s.b)&&distance(s.a,s.b)>1e-7&&(s.type==='line'||validPoint(s.p))
        :['arc','ellipse'].includes(s.type)&&[s.x,s.y,s.rx,s.ry,s.start,s.end].every(validNumber)&&
          Math.min(s.rx,s.ry)>0&&Math.abs(s.end-s.start)>1e-7&&Math.abs(s.end-s.start)<=tau+1e-8);
      if(!valid)throw Error('지원하지 않는 경계 구간 또는 잘못된 좌표입니다.');
      if(i&&distance(endpoint(loop[i-1],true),endpoint(s,false))>1e-6)throw Error('경계 구간이 서로 이어지지 않습니다.');
    }
    if(distance(endpoint(loop.at(-1),true),endpoint(loop[0],false))>1e-6)throw Error('경계가 닫혀 있지 않습니다.');
  }
  const loops=discretize(g,12,.25,false);
  if(loops.reduce((sum,loop)=>sum+loop.length,0)>5000)throw Error('경계가 너무 복잡합니다. 좌표 단위 또는 곡선 구간을 줄여 주세요.');
  validateLoops(loops);
  return g;
}
function polyline(entity){
  const flags=Number(entity.find(([code])=>code===70)?.[1]||0);
  if(!(flags&1))throw Error('DXF 폴리라인을 닫아 주세요.');
  const vertices=[];
  for(const [code,value] of entity){
    if(code===10)vertices.push({p:[Number(value),NaN],bulge:0});
    else if(vertices.length&&(code===20||code===42)){
      const last=vertices.at(-1);
      if(code===20)last.p[1]=Number(value);else last.bulge=Number(value);
    }
  }
  if(vertices.length<3||vertices.length>300||vertices.some(v=>!validPoint(v.p)||!validNumber(v.bulge)))throw Error('DXF 폴리라인 좌표가 올바르지 않습니다.');
  return vertices.map(({p:a,bulge},i)=>{
    const b=vertices[(i+1)%vertices.length].p;
    if(Math.abs(bulge)<1e-9)return {type:'line',a,b};
    const mid=mix(a,b,.5),factor=(1-bulge**2)/(4*bulge);
    const x=mid[0]-(b[1]-a[1])*factor,y=mid[1]+(b[0]-a[0])*factor;
    const radius=distance(a,[x,y]),start=Math.atan2(a[1]-y,a[0]-x);
    return {type:'arc',x,y,rx:radius,ry:radius,start,end:start+4*Math.atan(bulge)};
  });
}
export function parseDXF(text,name){
  const lines=text.trim().split(/\r?\n/);
  const loops=[];
  let inside=false,closed=false,kind='',entity=[];
  function flush(){
    if(entity.some(([code,value])=>[210,220,230].includes(code)&&Number(value)!==(code===230?1:0)))throw Error('XY 평면의 DXF 경계만 지원합니다.');
    if(kind==='LWPOLYLINE')loops.push(polyline(entity));
    else if(kind==='CIRCLE'){
      const get=code=>Number(entity.find(([key])=>key===code)?.[1]);
      const x=get(10),y=get(20),r=get(40);
      if(![x,y,r].every(validNumber)||r<=0)throw Error('DXF 원의 좌표 또는 반경이 올바르지 않습니다.');
      loops.push([{type:'arc',x,y,rx:r,ry:r,start:0,end:tau}]);
    }else if(kind)throw Error('지원하지 않는 DXF 엔티티: '+kind);
    if(loops.length>17)throw Error('DXF 경계는 최대 17개입니다.');
  }
  for(let i=0;i+1<lines.length;i+=2){
    const code=Number(lines[i].trim()),value=lines[i+1].trim();
    if(code===2&&value==='ENTITIES'){inside=true;continue;}
    if(!inside)continue;
    if(code===0){
      flush();entity=[];
      if(value==='ENDSEC'){closed=true;break;}
      kind=value;
    }else entity.push([code,value]);
  }
  if(!closed||!loops.length)throw Error('DXF ENTITIES에서 닫힌 경계를 찾을 수 없습니다.');
  const byArea=loops.map(loop=>({loop,sample:discretize({outer:loop,holes:[]},12,.25,false)[0]}))
    .sort((a,b)=>Math.abs(area(b.sample))-Math.abs(area(a.sample)));
  if(byArea.slice(1).some(({sample})=>!contains(byArea[0].sample,sample[0])))throw Error('외곽선은 하나여야 하며 다른 경계는 그 안의 Hole이어야 합니다.');
  return validateGeometry({name:name.trim().slice(0,100)||'DXF Geometry',level:4,outer:byArea[0].loop,holes:byArea.slice(1).map(g=>g.loop)});
}
