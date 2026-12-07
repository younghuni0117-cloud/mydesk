import {area,mix,distance} from './geometry.mjs';

const TAU=2*Math.PI;
function singleEllipse(segments){
  if(segments.length!==1)return null;
  const s=segments[0];
  return ['arc','ellipse'].includes(s.type)&&Math.abs(Math.abs(s.end-s.start)-TAU)<1e-9?s:null;
}
const box=(x0,y0,x1,y1)=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
function rectangle(loop){
  if(loop.length!==4||loop.some((p,i)=>p[0]!==loop[(i+1)%4][0]&&p[1]!==loop[(i+1)%4][1]))return null;
  const xs=loop.map(p=>p[0]),ys=loop.map(p=>p[1]);
  return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
function ring(corners,n){
  return corners.flatMap((p,i)=>Array.from({length:n},(_,j)=>mix(p,corners[(i+1)%4],j/n)));
}
function ellipseRing(s,n){
  return Array.from({length:n*4},(_,i)=>{
    const angle=5*Math.PI/4+TAU*i/(n*4);
    return [s.x+s.rx*Math.cos(angle),s.y+s.ry*Math.sin(angle)];
  });
}

export function ellipseBlocks(geometry,loops,settings,edge,quality){
  const exterior=singleEllipse(geometry.outer);
  const rect=rectangle(loops[0]);
  const holes=geometry.holes.map(singleEllipse);
  const outerEllipse=exterior&&!holes.length;
  if(!outerEllipse&&(!rect||!holes.length||holes.some(h=>!h)))return null;
  const ellipses=outerEllipse?[exterior]:holes.sort((a,b)=>a.x-b.x);
  const radius=Math.max(...ellipses.map(s=>Math.max(s.rx,s.ry)));
  const target=Math.min(settings.size,settings.maxSize);
  const toleranceCount=Math.ceil((TAU/4)*Math.sqrt(radius/(8*settings.tolerance)));
  const padding=Math.min(target*.65,radius*.5);
  const band=rect?[
    Math.max(rect[1],Math.min(...holes.map(h=>h.y-h.ry))-padding),
    Math.min(rect[3],Math.max(...holes.map(h=>h.y+h.ry))+padding)
  ]:null;
  const n=Math.max(3,toleranceCount,Math.ceil((Math.PI*radius/2)/target),band?Math.ceil((band[1]-band[0])/target):0);
  const boundaryError=radius*(TAU/(n*4))**2/8;
  const points=[],patches=[],boundary=new Map(),ids=new Map(),holeLoops=[];
  let outerLoop;
  const resolution=Math.max(1,radius)*1e-11;
  const node=p=>{
    const key=p.map(value=>Math.round(value/resolution)).join(':');
    if(!ids.has(key))ids.set(key,points.push(p)-1);
    return ids.get(key);
  };
  function add(cell){
    if(!(quality(cell).jac>1e-8))return false;
    const ids=cell.map(node);
    for(const [i,a] of ids.entries()){
      const b=ids[(i+1)%4],key=edge(a,b);
      if(boundary.has(key))boundary.delete(key);else boundary.set(key,[a,b]);
    }
    patches.push(ids);
    return patches.length<=settings.maxElements;
  }
  function addRing(inner,outer,n){
    const spoke=Math.max(...inner.map((p,i)=>distance(p,outer[i])));
    const near=inner.reduce((s,p,i)=>s+distance(p,inner[(i+1)%inner.length]),0)/inner.length;
    const far=outer.reduce((s,p,i)=>s+distance(p,outer[(i+1)%outer.length]),0)/outer.length;
    const layers=Math.max(1,Math.round(spoke/Math.min(target,(near+far)/2)),Math.ceil(spoke/settings.maxSize));
    const bias=Math.max(.7,Math.min(1.5,Math.sqrt(far/near)));
    for(let j=0;j<layers;j++)for(let i=0;i<4*n;i++){
      const k=(i+1)%(4*n),lo=(j/layers)**bias,hi=((j+1)/layers)**bias;
      const point=(i,t)=>t===0?inner[i]:t===1?outer[i]:mix(inner[i],outer[i],t);
      if(!add([point(i,lo),point(i,hi),point(k,hi),point(k,lo)]))return false;
    }
    return true;
  }
  function addRectangle(x0,y0,x1,y1,nx,ny){
    if(x1<=x0||y1<=y0)return true;
    const coord=(i,j)=>[x0+(x1-x0)*i/nx,y0+(y1-y0)*j/ny];
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++)if(!add([coord(i,j),coord(i+1,j),coord(i+1,j+1),coord(i,j+1)]))return false;
    return true;
  }
  if(outerEllipse){
    const s=exterior,x=s.x,y=s.y,rx=s.rx*.51,ry=s.ry*.51;
    if(!addRectangle(x-rx,y-ry,x+rx,y+ry,n,n))return null;
    outerLoop=ellipseRing(s,n);
    if(!addRing(ring(box(x-rx,y-ry,x+rx,y+ry),n),outerLoop,n))return null;
  }else{
    const [x0,y0,x1,y1]=rect;
    const split=[x0];
    for(let i=1;i<holes.length;i++){
      const left=holes[i-1].x+holes[i-1].rx,right=holes[i].x-holes[i].rx;
      if(left>=right)return null;
      split.push((left+right)/2);
    }
    split.push(x1);
    for(const [i,s] of holes.entries()){
      if(s.x-s.rx<=split[i]||s.x+s.rx>=split[i+1]||s.y-s.ry<=y0||s.y+s.ry>=y1)return null;
      const hole=ellipseRing(s,n),[low,high]=band;
      holeLoops.push(hole.slice().reverse());
      const left=Math.max(split[i],s.x-s.rx-padding),right=Math.min(split[i+1],s.x+s.rx+padding);
      if(!addRing(hole,ring(box(left,low,right,high),n),n))return null;
      const xs=[split[i],left,right,split[i+1]],ys=[y0,low,high,y1];
      const cells=(a,b)=>Math.max(1,Math.round((b-a)/target),Math.ceil((b-a)/settings.maxSize));
      for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        if(row===1&&col===1)continue;
        const nx=col===1?n:cells(xs[col],xs[col+1]),ny=row===1?n:cells(ys[row],ys[row+1]);
        if(!addRectangle(xs[col],ys[row],xs[col+1],ys[row+1],nx,ny))return null;
      }
    }
    outerLoop=loops[0];
  }
  const blockLoops=[outerLoop,...holeLoops];
  return {points,patches,boundary,domain:blockLoops.reduce((sum,loop)=>sum+area(loop),0),structured:true,loops:blockLoops,boundaryError};
}

export function mappedQuadrilateral(loops,settings,edge,quality){
  const [loop]=loops;
  if(loops.length!==1||loop.length!==4||!(quality(loop).jac>1e-8))return null;
  const [a,b,c,d]=loop;
  const divisions=(u,v)=>Math.max(1,Math.round((u+v)/(2*settings.size)),Math.ceil(Math.max(u,v)/settings.maxSize));
  const nx=divisions(distance(a,b),distance(d,c)),ny=divisions(distance(a,d),distance(b,c));
  if(nx*ny>settings.maxElements)throw Error('Maximum Element Count를 초과했습니다.');
  const points=[],patches=[],boundary=new Map();
  for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
    points.push(mix(mix(a,b,i/nx),mix(d,c,i/nx),j/ny));
    if(i===0||j===0)continue;
    const k=points.length-1,quad=[k-nx-2,k-nx-1,k,k-1];
    patches.push(quad);
    for(const [m,u] of quad.entries()){
      const v=quad[(m+1)%4],key=edge(u,v);
      if(boundary.has(key))boundary.delete(key);else boundary.set(key,[u,v]);
    }
  }
  return {points,patches,boundary,domain:area(loop),structured:true};
}
