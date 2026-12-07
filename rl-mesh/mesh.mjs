import earcut,{refine} from './earcut.mjs';
import {ellipseBlocks,mappedQuadrilateral} from './blocks.mjs?v=globalsize8';
import {area,cross,distance,meshLoops,meshTolerance,cadDirection,mix,contains,validateLoops} from './geometry.mjs?v=globalsize8';

export const defaults={size:12,minSize:2,maxSize:28,tolerance:.25,autoTolerance:true,local:true,remesh:true,cutting:true,maxCutSegments:6,maxElements:9500,smoothing:2,maxSteps:3800,backtracks:10,rate:.002,episodes:15,epsilon:.24,gamma:.95,buffer:2400,seed:42,coverageWeight:2,qualityWeight:1,sizeWeight:.3,finishWeight:1,angleWeight:.35,aspectWeight:.2,uniformWeight:.2,boundaryWeight:.15,penaltyWeight:.5};
export const edge=(a,b)=>a<b?a+':'+b:b+':'+a;
const pairs=ids=>ids.map((id,i)=>[id,ids[(i+1)%ids.length]]);
const mean=pts=>pts[0].map((_,i)=>pts.reduce((sum,p)=>sum+p[i],0)/pts.length);
export function quality(points){
  const lengths=pairs(points).map(([a,b])=>distance(a,b));
  const corners=points.map((p,i)=>{
    const a=points.at(i-1),b=points[(i+1)%4],product=lengths[i]*lengths[(i+3)%4];
    return [cross(a,p,b)/product,Math.acos(Math.max(-1,Math.min(1,((a[0]-p[0])*(b[0]-p[0])+(a[1]-p[1])*(b[1]-p[1]))/product)))*180/Math.PI];
  });
  const jac=Math.min(...corners.map(c=>c[0])),aspect=Math.max(...lengths)/Math.min(...lengths);
  const minAngle=Math.min(...corners.map(c=>c[1])),maxAngle=Math.max(...corners.map(c=>c[1]));
  return {jac,aspect,minAngle,maxAngle,bad:jac<.5||aspect>3||minAngle<60||maxAngle>120};
}
function rectilinear(loops,settings,cuts=[]){
  if(loops.some(loop=>pairs(loop).some(([a,b])=>a[0]!==b[0]&&a[1]!==b[1])))return null;
  const coordinates=loops.flat().concat(cuts.flat());
  const breaks=[0,1].map(i=>[...new Set(coordinates.map(p=>p[i]))].sort((a,b)=>a-b));
  const spans=breaks.map(axis=>axis.slice(1).map((v,i)=>v-axis[i]));
  const target=Math.min(settings.size,settings.maxSize);
  const candidates=[.76,.82,.88,.94,1,1.06,1.12,1.18,1.24,1.30].map(factor=>{
    const widths=spans.map(axis=>axis.map(span=>{
      const count=Math.max(1,Math.round(span/(target*factor)),Math.ceil(span/settings.maxSize));
      return {count,length:span/count};
    }));
    const lengths=widths.flat().map(entry=>entry.length);
    const sizeError=lengths.reduce((sum,length)=>sum+Math.abs(Math.log(length/target)),0)/lengths.length;
    return {widths,score:Math.log(Math.max(...lengths)/Math.min(...lengths))+.32*sizeError};
  });
  const {widths}=candidates.reduce((best,item)=>item.score<best.score?item:best);
  const [xs,ys]=widths.map((axis,i)=>{
    const result=[breaks[i][0]];
    for(const [j,{count,length}] of axis.entries()){
      if(result.length+count>settings.maxElements+1)throw Error('Maximum Element Count를 초과했습니다.');
      for(let k=1;k<=count;k++)result.push(k===count?breaks[i][j+1]:breaks[i][j]+length*k);
    }
    return result;
  });
  const points=[],ids=new Map(),patches=[],boundary=new Map(),seam=new Map();
  if((xs.length-1)*(ys.length-1)>settings.maxElements*16)throw Error('Maximum Element Count를 초과했습니다.');
  const node=(i,j)=>{
    const key=i+':'+j;
    if(!ids.has(key))ids.set(key,points.push([xs[i],ys[j]])-1);
    return ids.get(key);
  };
  for(let j=0;j<ys.length-1;j++)for(let i=0;i<xs.length-1;i++){
    const center=[(xs[i]+xs[i+1])/2,(ys[j]+ys[j+1])/2];
    if(!contains(loops[0],center)||loops.slice(1).some(loop=>contains(loop,center)))continue;
    if(patches.length>=settings.maxElements)throw Error('Maximum Element Count를 초과했습니다.');
    const ids=[node(i,j),node(i+1,j),node(i+1,j+1),node(i,j+1)];
    patches.push(ids);
    for(const [a,b] of pairs(ids)){
      const key=edge(a,b);
      if(boundary.has(key)){
        boundary.delete(key);
        if(cuts.some(([u,v])=>{
          const axis=u[0]===v[0]?0:1,along=1-axis;
          return [points[a],points[b]].every(p=>p[axis]===u[axis]&&p[along]>=Math.min(u[along],v[along])-1e-9&&p[along]<=Math.max(u[along],v[along])+1e-9);
        }))seam.set(key,[a,b]);
      }else boundary.set(key,[a,b]);
    }
  }
  return {points,patches,boundary,seam,domain:loops.reduce((sum,loop)=>sum+area(loop),0),structured:true};
}

function orthogonalGrid(loops,settings,cuts,direction){
  if(Math.abs(direction)<1e-8)return rectilinear(loops,settings,cuts);
  const c=Math.cos(direction),s=Math.sin(direction),origin=loops[0][0];
  const size=Math.max(1,...loops[0].map(p=>distance(p,origin))),step=size*1e-10;
  const snap=value=>Math.round(value/step)*step;
  const local=([x,y])=>{
    const u=x-origin[0],v=y-origin[1];
    return [snap(u*c+v*s),snap(v*c-u*s)];
  };
  const grid=rectilinear(loops.map(loop=>loop.map(local)),settings,cuts.map(segment=>segment.map(local)));
  if(!grid)return null;
  grid.points=grid.points.map(([u,v])=>[origin[0]+u*c-v*s,origin[1]+u*s+v*c]);
  return grid;
}

function angleFit(q){
  return 1-Math.max(90-q.minAngle,q.maxAngle-90)/90;
}
function squareFit(q){
  return angleFit(q)**2/q.aspect;
}

function directionalFit(points,direction){
  return pairs(points).reduce((sum,[a,b])=>{
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0])-direction;
    return sum+Math.cos(4*angle);
  },0)/points.length;
}
function pairTriangles(triangles,points,seam,direction){
  const edgeOwners=new Map(), candidates=[];
  for(const [id,tri] of triangles.entries())for(const [a,b] of pairs(tri)){
    const key=edge(a,b), previous=edgeOwners.get(key);
    if(seam?.has(key))continue;
    if(previous===undefined){edgeOwners.set(key,id);continue;}
    const c=tri.find(v=>v!==a&&v!==b),d=triangles[previous].find(v=>v!==a&&v!==b);
    const quad=[a,d,b,c],coords=quad.map(i=>points[i]),q=quality(coords);
    if(q.jac<=0||angleFit(q)<.35||q.aspect>4)continue;
    // Protect all four proposed corner quads, including those adjacent to curved CAD boundaries.
    const mids=pairs(coords).map(([u,v])=>mix(u,v,.5)),center=mean(coords);
    if(coords.some((p,i)=>quality([p,mids[i],center,mids.at(i-1)]).jac<=1e-8))continue;
    candidates.push({id,previous,quad,score:squareFit(q)+.38*directionalFit(coords,direction)});
  }
  candidates.sort((a,b)=>b.score-a.score);
  const paired=new Map(),consumed=new Set();
  for(const {id,previous,quad} of candidates){
    if(consumed.has(id)||consumed.has(previous))continue;
    consumed.add(id);consumed.add(previous);
    paired.set(previous,quad);
  }
  return triangles.flatMap((tri,i)=>paired.has(i)?[paired.get(i)]:consumed.has(i)?[]:[tri]);
}

function seedInterior(triangles,points,loops,settings,direction){
  const spacing=Math.min(settings.size*1.65,settings.maxSize*1.65);
  const c=Math.cos(direction),s=Math.sin(direction),rotate=([x,y])=>[x*c+y*s,y*c-x*s];
  const fromGrid=([x,y])=>[x*c-y*s,x*s+y*c];
  const outer=loops[0],aligned=outer.map(rotate),xs=aligned.map(p=>p[0]),ys=aligned.map(p=>p[1]);
  const width=Math.max(...xs)-Math.min(...xs),height=Math.max(...ys)-Math.min(...ys);
  const nx=Math.floor(width/spacing),ny=Math.floor(height/spacing);
  if(!nx||!ny||nx*ny>Math.min(settings.maxElements/5,1400))return triangles;
  const x0=(Math.max(...xs)+Math.min(...xs)-(nx-1)*spacing)/2,y0=(Math.max(...ys)+Math.min(...ys)-(ny-1)*spacing)/2;
  const sides=loops.flatMap(loop=>pairs(loop));
  const clearance=spacing*.36;
  const nearBoundary=p=>sides.some(([a,b])=>{
    const dx=b[0]-a[0],dy=b[1]-a[1],t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy);
    return distance(p,mix(a,b,Math.max(0,Math.min(1,t))))<clearance;
  });
  const eps=spacing**2*1e-10;
  for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
    const p=fromGrid([x0+i*spacing,y0+j*spacing]);
    if(!contains(outer,p)||loops.slice(1).some(loop=>contains(loop,p))||nearBoundary(p))continue;
    const covered=[];
    for(const [id,tri] of triangles.entries()){
      const signs=pairs(tri).map(([a,b])=>cross(points[a],points[b],p));
      if(signs.some(v=>v< -eps))continue;
      const on=signs.map((v,i)=>Math.abs(v)<=eps?i:-1).filter(i=>i>=0);
      if(on.length>1){covered.length=0;break;}
      covered.push({id,tri,on:on[0]});
    }
    if(!covered.length)continue;
    const id=points.push(p)-1;
    for(const {id:index,tri,on} of covered){
      const parts=pairs(tri).filter((_,i)=>i!==on).map(([a,b])=>[a,b,id]);
      triangles[index]=parts[0];triangles.push(...parts.slice(1));
    }
  }
  const refined=triangles.flat();
  refine(refined,points.flat());
  return triangles.map((_,i)=>refined.slice(i*3,i*3+3));
}

function triangulate(loops,settings,useLattice=false,cut=null,direction=0){
  const points=[],ids=new Map(),boundary=new Map(),seam=new Map(),triangles=[];
  const get=p=>{
    if(!ids.has(p))ids.set(p,points.push(p)-1);
    return ids.get(p);
  };
  for(const [p,q] of cut?.segments??[]){
    const a=get(p),b=get(q);seam.set(edge(a,b),[a,b]);
  }
  for(const region of cut?.regions??[loops]){
    const vertices=[],holes=[];
    for(const loop of region){
      if(vertices.length)holes.push(vertices.length);
      for(const [a,b] of pairs(loop)){
        const u=get(a),v=get(b),key=edge(u,v);
        if(!seam.has(key))boundary.set(key,[u,v]);
        vertices.push(u);
      }
    }
    const values=vertices.flatMap(i=>points[i]),indices=earcut(values,holes);
    refine(indices,values);
    const local=[];
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=indices.slice(i,i+3).map(k=>vertices[k]),sign=cross(points[a],points[b],points[c]);
      if(Math.abs(sign)>1e-10)local.push(sign>0?[a,b,c]:[a,c,b]);
    }
    triangles.push(...(useLattice?seedInterior(local,points,region,settings,direction):local));
  }
  let working=triangles;
  const domain=loops.reduce((sum,loop)=>sum+area(loop),0);
  const mid=(a,b)=>{const id=points.push(mix(points[a],points[b],.5))-1;return id;};
  const threshold=Math.min(settings.maxSize*2,Math.max(settings.minSize*2,settings.size*2.15));
  for(let round=0;round<18;round++){
    if(working.length*3>settings.maxElements)throw Error('Maximum Element Count를 초과했습니다.');
    const splits=new Map();
    for(const tri of working){
      const sides=pairs(tri).map(([a,b])=>({a,b,len:distance(points[a],points[b])})).sort((a,b)=>b.len-a.len);
      const {a,b,len}=sides[0];
      const target=settings.local && sides.some(s=>boundary.has(edge(s.a,s.b))) ? Math.max(settings.minSize*2,threshold*.8):threshold;
      if(len<=target||splits.has(edge(a,b)))continue;
      const key=edge(a,b),id=mid(a,b);
      splits.set(key,id);
      const constraint=boundary.has(key)?boundary:seam.has(key)?seam:null;
      if(constraint){
        const [u,v]=constraint.get(key);
        constraint.delete(key);
        constraint.set(edge(u,id),[u,id]);constraint.set(edge(id,v),[id,v]);
      }
    }
    if(!splits.size)break;
    working=working.flatMap(tri=>{
      const m=pairs(tri).map(([a,b])=>splits.get(edge(a,b)));
      const count=m.filter(x=>x!==undefined).length;
      if(!count)return [tri];
      if(count===3){
        const [a,b,c]=tri,[x,y,z]=m;
        return [[a,x,z],[x,b,y],[z,y,c],[x,y,z]];
      }
      const i=count===1?m.findIndex(x=>x!==undefined):m.findIndex(x=>x===undefined);
      const [a,b,c]=[tri[i],tri[(i+1)%3],tri[(i+2)%3]], [x,y,z]=[m[i],m[(i+1)%3],m[(i+2)%3]];
      return count===1?[[a,x,c],[x,b,c]]:[[c,z,y],[a,b,y],[a,y,z]];
    });
    // Reconnect interior diagonals after adding points while holding every CAD edge fixed.
    if(cut){
      const regions=cut.regions.map(()=>[]);
      for(const tri of working){
        const center=mean(tri.map(i=>points[i]));
        const index=cut.regions.findIndex(([outer,...holes])=>contains(outer,center)&&!holes.some(hole=>contains(hole,center)));
        if(index<0)throw Error('절단 영역에 맞춰 메쉬를 다시 나눌 수 없습니다.');
        regions[index].push(...tri);
      }
      const values=points.flat();
      regions.forEach(indices=>refine(indices,values));
      const refined=regions.flat();
      working=working.map((_,i)=>refined.slice(i*3,i*3+3));
    }else{
      const refined=working.flat();
      refine(refined,points.flat());
      working=working.map((_,i)=>refined.slice(i*3,i*3+3));
    }
  }
  const patches=pairTriangles(working,points,seam,direction);
  if(patches.reduce((sum,patch)=>sum+patch.length,0)>settings.maxElements)throw Error('Maximum Element Count를 초과했습니다.');
  const counts=new Map();
  let sum=0;
  for(const tri of working){
    sum+=area(tri.map(id=>points[id]));
    for(const [a,b] of pairs(tri)){const key=edge(a,b);counts.set(key,(counts.get(key)||0)+1);}
  }
  if(!working.length||Math.abs(sum-domain)>domain*1e-7||[...counts].some(([k,v])=>v!==(boundary.has(k)?1:2))||
    [...boundary.keys()].some(k=>counts.get(k)!==1)||[...seam.keys()].some(k=>counts.get(k)!==2))throw Error('경계와 일치하는 초기 분할을 구성하지 못했습니다.');
  return {points,patches,boundary,seam,domain,structured:false};
}
function generalGrid(loops,settings,cut,direction){
  const standard=triangulate(loops,settings,false,cut,direction);
  if(!settings.local)return standard;
  let lattice;
  try{lattice=triangulate(loops,settings,true,cut,direction);}catch{return standard;}
  const rank=({points,patches})=>{
    let fit=0,count=0;
    for(const patch of patches){
      const coords=patch.map(i=>points[i]),mids=pairs(coords).map(([a,b])=>mix(a,b,.5)),center=mean(coords);
      for(const [i,p] of coords.entries()){
        const quad=[p,mids[i],center,mids.at(i-1)];
        fit+=squareFit(quality(quad))+.38*directionalFit(quad,direction);
        count++;
      }
    }
    return fit/count;
  };
  return rank(lattice)>rank(standard)?lattice:standard;
}
export const ACTIONS=8;
export const FEATURES=14;
export class MeshEnvironment {
  constructor(geometry,settings,cut=null){
    this.settings=settings;
    this.boundaryError=0;
    this.direction=cadDirection(geometry);
    const tolerance=meshTolerance(settings);
    this.loops=meshLoops(geometry,settings,error=>{this.boundaryError=Math.max(this.boundaryError,error);});
    if(this.boundaryError>tolerance)throw Error('Boundary Tolerance를 만족하지 못했습니다.');
    validateLoops(this.loops);
    this.cuts=cut?.segments??[];this.cutAnchors=cut?.anchors??[];
    const grid=orthogonalGrid(this.loops,settings,this.cuts,this.direction)??(this.cuts.length?generalGrid(this.loops,settings,cut,this.direction)
      :mappedQuadrilateral(this.loops,settings,edge,quality)??ellipseBlocks(geometry,this.loops,{...settings,tolerance},edge,quality)??generalGrid(this.loops,settings,null,this.direction));
    const {points,patches,boundary,domain,structured}=grid;
    if(grid.loops){this.loops=grid.loops;this.boundaryError=grid.boundaryError;}
    this.points=points;this.regions=patches;this.domain=domain;this.structured=structured;
    this.fixedGrid=structured&&!grid.loops;this.movedNodes=new Set();this.remeshCount=0;this.remeshPass=0;
    this.quads=[];this.boundary=new Set();this.boundaryEdges=new Set();this.front=new Set();this.edges=new Map();
    this.patches=[];this.rejected=new Map();this.mids=new Map();this.pending=new Set(patches.keys());this.ready=new Set();this.neighbors=new Map();
    this.covered=0;this.steps=0;this.reward=0;this.backtracks=0;this.latest=[];this.smoothPass=0;
    this.adjacency=Array.from({length:points.length},()=>[]);
    this.seamEdges=new Set();this.seamNodes=new Set();
    for(const [a,b] of grid.seam?.values()??[]){
      this.seamNodes.add(a);this.seamNodes.add(b);
      if(structured)this.seamEdges.add(edge(a,b));
      else{
        const mid=this.midpoint(a,b);
        this.seamEdges.add(edge(a,mid));this.seamEdges.add(edge(mid,b));this.seamNodes.add(mid);
      }
    }
    for(const [a,b] of boundary.values()){
      this.boundary.add(a);this.boundary.add(b);
      if(structured)this.boundaryEdges.add(edge(a,b));
      else{
        const m=this.midpoint(a,b);
        this.boundary.add(m);this.boundaryEdges.add(edge(a,m));this.boundaryEdges.add(edge(m,b));
      }
    }
    for(const [id,tri] of patches.entries()){
      for(const [a,b] of pairs(tri)){
        const k=edge(a,b);
        if(boundary.has(k))this.ready.add(id);
        if(!this.neighbors.has(k))this.neighbors.set(k,[]);
        this.neighbors.get(k).push(id);
      }
    }
    this.extent=Math.max(...this.loops[0].flat().map(Math.abs),1);
    this.curvature=structured?[]:this.loops.flatMap(loop=>loop.map((p,i)=>{
      const a=loop.at(i-1),b=loop[(i+1)%loop.length];
      const turn=Math.atan2(cross(a,p,b),(p[0]-a[0])*(b[0]-p[0])+(p[1]-a[1])*(b[1]-p[1]));
      return Math.abs(turn)/Math.PI;
    }));
  }
  addPoint(p){
    this.adjacency.push([]);
    return this.points.push(p)-1;
  }
  midpoint(a,b){
    const k=edge(a,b);
    if(!this.mids.has(k))this.mids.set(k,this.addPoint(mix(this.points[a],this.points[b],.5)));
    return this.mids.get(k);
  }
  candidates(){
    if(!this.pending.size){
      const smoothing=this.smoothingCandidates();
      if(smoothing.length)return smoothing;
      return this.remeshCandidates();
    }
    const available=[...this.ready].filter(id=>this.pending.has(id)).sort((a,b)=>a-b).slice(0,this.structured?ACTIONS:2);
    if(!available.length)available.push(this.pending.values().next().value);
    return available.flatMap(id=>{
      const region=this.regions[id],points=region.map(i=>this.points[i]),n=points.length;
      const mids=pairs(points).map(([a,b])=>mix(a,b,.5));
      const center=mean(points),pivot=points.reduce((best,p)=>distance(p,center)>distance(best,center)?p:best,points[0]);
      const offsets=this.structured?[0]:[0,.09,-.09,.18];
      const choices=offsets.map(t=>{
        const position=mix(center,pivot,t);
        const cells=this.structured?[points]:points.map((p,i)=>[p,mids[i],position,mids.at(i-1)]);
        const metrics=cells.map(quality),size=Math.sqrt(area(points)/cells.length);
        const adjacentIds=pairs(region).flatMap(([u,v])=>this.neighbors.get(edge(u,v)).filter(t=>!this.pending.has(t)));
        const adjacent=adjacentIds.length;
        const sizes=adjacentIds.map(t=>Math.sqrt(area(this.regions[t].map(v=>this.points[v]))/(this.structured?1:this.regions[t].length)));
        const uniform=adjacent?sizes.reduce((sum,s)=>sum+Math.min(size,s)/Math.max(size,s),0)/adjacent:0;
        const curvature=Math.max(...region.map(v=>this.curvature[v]||0));
        const onBoundary=region.filter(v=>this.boundary.has(v)).length/n;
        const localWidth=2*area(points)/Math.max(...pairs(points).map(([u,v])=>distance(u,v)));
        const unequal=Math.max(...metrics.map(q=>q.aspect));
        const valid=metrics.every(q=>q.jac>1e-8)&&!this.rejected.get(id)?.has(position.join(','));
        const jac=Math.min(...metrics.map(q=>q.jac));
        const angle=Math.min(...metrics.map(q=>Math.min(q.minAngle,180-q.maxAngle)))/90;
        const sizeFit=Math.exp(-Math.abs(Math.log(size/this.settings.size)));
        const squareness=Math.min(...metrics.map(squareFit));
        const alignment=cells.reduce((sum,cell)=>sum+directionalFit(cell,this.direction),0)/cells.length;
        const score=squareness+.25*jac+.2*alignment;
        return {id,position,cells,valid,score,squareness,alignment,jac,angle,aspect:unequal,sizeFit,onBoundary,uniform,
          features:[jac,1/unequal,angle,sizeFit,position[0]/this.extent,position[1]/this.extent,adjacent/n,onBoundary,this.covered/this.domain,Math.min(2,localWidth/this.settings.size),Math.min(2,size/this.settings.size),0,curvature,uniform]};
      });
      const best=Math.max(...choices.filter(action=>action.valid).map(action=>action.squareness));
      for(const action of choices)if(action.squareness<best*.88)action.valid=false;
      return choices;
    });
  }
  smoothNodeOrder(){
    if(this.smoothOrder)return this.smoothOrder;
    const groups=[],colors=new Map();
    for(const [id,quads] of this.adjacency.entries()){
      if(this.boundary.has(id)||this.seamNodes.has(id)||quads.length<2)continue;
      const used=new Set(quads.flatMap(i=>this.quads[i].map(node=>colors.get(node))));
      let color=0;
      while(used.has(color))color++;
      colors.set(id,color);
      (groups[color]??=[]).push(id);
    }
    this.smoothOrder=groups.flat();
    return this.smoothOrder;
  }
  smoothingCandidates(blocked=null){
    if(this.fixedGrid||this.smoothPass>=this.settings.smoothing)return [];
    while(this.smoothPass<this.settings.smoothing){
      if(!this.smoothQueue)this.smoothQueue=this.smoothNodeOrder().values();
      for(let id=this.smoothDeferred??this.smoothQueue.next().value;id!==undefined;id=this.smoothQueue.next().value){
        this.smoothDeferred=undefined;
        if(this.boundary.has(id)||this.seamNodes.has(id)||this.adjacency[id].length<2)continue;
        const quads=this.adjacency[id].map(i=>this.quads[i]), original=this.points[id];
        const neighbors=new Set();
        for(const q of quads){const i=q.indexOf(id);neighbors.add(q[(i+1)%4]);neighbors.add(q[(i+3)%4]);}
        const center=mean([...neighbors].map(i=>this.points[i]));
        const before=quads.map(q=>quality(q.map(i=>this.points[i])));
        const worst=Math.min(...before.map(q=>q.jac));
        const fit=values=>.65*Math.min(...values.map(squareFit))+.35*values.reduce((sum,q)=>sum+squareFit(q),0)/values.length;
        const beforeFit=fit(before);
        const moves=[0,.25,.5,.85].map(t=>{
          const position=mix(original,center,t);
          const cells=quads.map(q=>q.map(i=>i===id?position:this.points[i]));
          const values=cells.map(quality),jac=Math.min(...values.map(q=>q.jac));
          const aspect=Math.max(...values.map(q=>q.aspect));
          const angle=Math.min(...values.map(q=>Math.min(q.minAngle,180-q.maxAngle)))/90;
          const delta=jac-worst;
          const improvement=fit(values)-beforeFit+.25*delta;
          return {move:id,position,cells,valid:jac>=worst-1e-9&&improvement>1e-7,score:improvement,jac,angle,aspect,delta,
            features:[jac,1/aspect,angle,scoreDistance(original,position,this.settings.size),position[0]/this.extent,position[1]/this.extent,0,0,1,0,delta,1,0,0]};
        });
        if(!moves.some(m=>m.valid))continue;
        if(blocked&&this.adjacency[id].some(quad=>blocked.has(quad))){
          this.smoothDeferred=id;
          return null;
        }
        return moves;
      }
      this.smoothPass++;this.smoothQueue=null;
      if(blocked)return null;
    }
    return [];
  }
  collectSmoothingBatch(first,limit,select){
    const blocked=new Set(),batch=[];
    let candidates=first;
    while(candidates&&batch.length<limit){
      const choice=select(candidates);
      if(choice<0)break;
      batch.push({candidates,choice});
      for(const quad of this.adjacency[candidates[choice].move])blocked.add(quad);
      if(batch.length<limit)candidates=this.smoothingCandidates(blocked);
    }
    return batch;
  }
  remeshCandidates(){
    if(!this.settings.remesh||this.fixedGrid)return [];
    const patchScore=metrics=>metrics.reduce((sum,q)=>sum+squareFit(q)+.25*q.jac,0)/metrics.length;
    while(this.remeshPass<2){
      if(!this.remeshQueue)this.remeshQueue=this.quads.keys();
      for(const first of this.remeshQueue){
        const current=this.quads[first];
        const beforeFirst=quality(current.map(node=>this.points[node]));
        const choices=[];
        for(const [a,b] of pairs(current)){
          const other=this.adjacency[a].find(id=>id>first&&this.adjacency[b].includes(id)&&
            pairs(this.quads[id]).some(([u,v])=>u===b&&v===a));
          if(other===undefined)continue;
          const neighbor=this.quads[other];
          const before=[beforeFirst,quality(neighbor.map(node=>this.points[node]))];
          if(before.every(q=>squareFit(q)>.84))continue;
          const oldEdge=edge(a,b),rim=new Map();
          if(this.seamEdges.has(oldEdge))continue;
          for(const [u,v] of [...pairs(current),...pairs(neighbor)])if(edge(u,v)!==oldEdge)rim.set(u,v);
          if(rim.size!==6)continue;
          const loop=[a];
          for(let i=1;i<6;i++)loop.push(rim.get(loop.at(-1)));
          if(new Set(loop).size!==6||rim.get(loop.at(-1))!==a)continue;
          const coords=loop.map(id=>this.points[id]),originalArea=area(coords);
          if(!(originalArea>0))continue;
          for(let offset=0;offset<3;offset++){
            const rotated=loop.slice(offset).concat(loop.slice(0,offset));
            const [u,,,v]=rotated,newEdge=edge(u,v);
            if(this.edges.has(newEdge))continue;
            const cells=[rotated.slice(0,4),rotated.slice(3).concat(rotated[0])];
            const points=cells.map(cell=>cell.map(node=>this.points[node]));
            const after=points.map(quality),jac=Math.min(...after.map(q=>q.jac));
            const previousJac=Math.min(...before.map(q=>q.jac));
            const score=patchScore(after)-patchScore(before);
            if(!(jac>1e-8&&jac>=previousJac-1e-9&&score>.012))continue;
            if(Math.abs(points.reduce((sum,cell)=>sum+area(cell),0)-originalArea)>originalArea*1e-8)continue;
            const aspect=Math.max(...after.map(q=>q.aspect)),angle=Math.min(...after.map(angleFit));
            const position=mix(this.points[u],this.points[v],.5);
            choices.push({remesh:[first,other],cells:points,connectivity:cells,previous:[a,b],next:[u,v],valid:true,score,
              features:[jac,1/aspect,angle,1,position[0]/this.extent,position[1]/this.extent,0,0,1,0,score,-1,0,0]});
          }
        }
        if(choices.length)return choices.sort((a,b)=>b.score-a.score).slice(0,ACTIONS);
      }
      this.remeshQueue=null;this.remeshPass++;
    }
    return [];
  }
  replaceConnection(action){
    const previous=action.remesh.map(id=>this.quads[id]);
    for(const [i,id] of action.remesh.entries()){
      for(const node of previous[i])this.adjacency[node].splice(this.adjacency[node].indexOf(id),1);
    }
    for(const [i,id] of action.remesh.entries()){
      this.quads[id]=action.connectivity[i];
      for(const node of this.quads[id])this.adjacency[node].push(id);
    }
    this.edges.delete(edge(...action.previous));
    this.edges.set(edge(...action.next),2);
    this.reconnection={before:action.previous.map(id=>this.points[id]),after:action.next.map(id=>this.points[id])};
    this.latest=action.remesh;this.highlight=undefined;this.remeshCount++;
  }
  rollback(){
    const patch=this.patches.pop();
    if(!patch||!this.pending.size)return false;
    this.backtracks++;
    this.pending.add(patch.id);
    this.ready=new Set(this.pending.values());
    for(const id of this.ready){
      if(!pairs(this.regions[id]).some(([a,b])=>{
        const m=this.mids.get(edge(a,b));
        return this.boundaryEdges.has(edge(a,b))||this.boundary.has(m)||this.neighbors.get(edge(a,b)).some(t=>!this.pending.has(t));
      }))this.ready.delete(id);
    }
    const removed=this.quads.splice(-patch.count);
    this.removed=removed.map(q=>q.map(id=>this.points[id]));
    for(const q of removed){
      for(const id of q)this.adjacency[id].pop();
      for(const [a,b] of pairs(q)){
        const k=edge(a,b),count=this.edges.get(k)-1;
        if(count)this.edges.set(k,count);else this.edges.delete(k);
        if(count===1&&!this.boundaryEdges.has(k))this.front.add(k);else this.front.delete(k);
      }
    }
    this.covered=patch.area;this.reward=patch.reward-this.settings.penaltyWeight;
    if(!this.rejected.has(patch.id))this.rejected.set(patch.id,new Set());
    this.rejected.get(patch.id).add(patch.position.join(','));
    this.latest=[];this.highlight=undefined;
    return true;
  }
  step(action){
    const {settings}=this;
    const {id,move,position}=action;
    const coverage=this.covered/this.domain;
    if(!action.valid)throw Error('유효하지 않은 후보입니다.');
    this.latest=[];this.removed=undefined;this.motion=undefined;this.reconnection=undefined;
    if(action.remesh)this.replaceConnection(action);
    else if(move!==undefined){
      this.motion={node:move,from:this.points[move],to:position};
      this.movedNodes.add(move);
      this.points[move]=position;
      this.latest=[...this.adjacency[move]];
      this.highlight=position;
    }else{
      const region=this.regions[id],count=this.structured?1:region.length;
      this.patches.push({id,position,count,area:this.covered,reward:this.reward});
      this.pending.delete(id);this.ready.delete(id);
      for(const [a,b] of pairs(region))for(const t of this.neighbors.get(edge(a,b)))if(this.pending.has(t))this.ready.add(t);
      let elements=[region];
      if(!this.structured){
        const mids=pairs(region).map(([a,b])=>this.midpoint(a,b)),center=this.addPoint(position);
        elements=region.map((node,i)=>[node,mids[i],center,mids.at(i-1)]);
      }
      for(const ids of elements){
        const index=this.quads.push(ids)-1;
        this.latest.push(index);
        for(const node of ids)this.adjacency[node].push(index);
        for(const [u,v] of pairs(ids)){
          const k=edge(u,v), count=(this.edges.get(k)||0)+1;
          this.edges.set(k,count);
          if(count===1&&!this.boundaryEdges.has(k))this.front.add(k);else this.front.delete(k);
        }
      }
      this.covered+=area(region.map(i=>this.points[i]));
      this.highlight=position;
    }
    this.steps++;
    const gained=this.covered/this.domain-coverage;
    let reward=action.remesh?settings.qualityWeight*action.score:move!==undefined
      ? settings.qualityWeight*action.score-(action.score<=1e-7?.01*settings.penaltyWeight:0)
      : settings.coverageWeight*gained+settings.qualityWeight*action.jac+settings.aspectWeight/action.aspect+
        settings.angleWeight*action.angle+action.squareness+.2*action.alignment+settings.sizeWeight*action.sizeFit+
        settings.boundaryWeight*action.onBoundary+settings.uniformWeight*action.uniform-
        settings.penaltyWeight*(action.jac<.25?.25:0);
    if(coverage<1-1e-8&&!this.pending.size)reward+=settings.finishWeight;
    this.reward+=reward;
    return reward;
  }
  metrics(){
    const values=this.quads.map(q=>quality(q.map(i=>this.points[i])));
    let aligned=0,totalLength=0;
    for(const key of this.edges.keys()){
      const [a,b]=key.split(':').map(Number).map(id=>this.points[id]),length=distance(a,b);
      if(Math.cos(4*(Math.atan2(b[1]-a[1],b[0]-a[0])-this.direction))>=.5-1e-9)aligned+=length;
      totalLength+=length;
    }
    const nodeCount=new Set(this.quads.flat()).size;
    const meshArea=this.quads.reduce((sum,q)=>sum+area(q.map(i=>this.points[i])),0);
    let minJac=1,maxJac=0,jac=0,aspect=0,minAspect=Infinity,maxAspect=0,minAngle=180,maxAngle=0,bad=0,folded=0,nearSquare=0;
    const distribution=[0,0,0,0,0];
    for(const q of values){
      minJac=Math.min(minJac,q.jac);maxJac=Math.max(maxJac,q.jac);jac+=q.jac;aspect+=q.aspect;
      minAspect=Math.min(minAspect,q.aspect);maxAspect=Math.max(maxAspect,q.aspect);
      minAngle=Math.min(minAngle,q.minAngle);maxAngle=Math.max(maxAngle,q.maxAngle);
      nearSquare+=Number(q.aspect<=1.25+1e-9&&q.minAngle>=75-1e-9&&q.maxAngle<=105+1e-9);
      bad+=Number(q.bad);folded+=Number(!(q.jac>0));
      distribution[Math.min(4,Math.max(0,Math.floor(q.jac*5)))]++;
    }
    const n=values.length||1;
    return {coverage:Math.min(1,Math.max(0,meshArea/this.domain)),nodeCount,count:values.length,quadRate:values.length?1:0,
      directionRate:totalLength?aligned/totalLength:0,nearSquareRate:nearSquare/n,movedNodes:this.movedNodes.size,remeshCount:this.remeshCount,meshArea,boundaryError:this.boundaryError,jac:jac/n,minJac:values.length?minJac:0,maxJac,aspect:aspect/n,minAspect:values.length?minAspect:0,maxAspect,
      minAngle:values.length?minAngle:0,maxAngle,bad,folded,distribution};
  }
  validate(){
    const metrics=this.metrics();
    const fail=()=>{throw Error('경계, 연결 관계 또는 요소 품질 검증 실패');};
    if(this.pending.size||Math.abs(metrics.meshArea-this.domain)>this.domain*1e-7||metrics.folded||this.front.size)fail();
    const incidence=new Map(),cells=new Set();
    for(const ids of this.quads){
      const cell=ids.slice().sort((a,b)=>a-b).join(',');
      if(cells.has(cell)||new Set(ids).size!==4)fail();
      cells.add(cell);
      const center=mean(ids.map(id=>this.points[id]));
      if(!contains(this.loops[0],center)||this.loops.slice(1).some(loop=>contains(loop,center)))fail();
      for(const [a,b] of pairs(ids)){
        const k=edge(a,b),record=incidence.get(k)||{a,b,count:0,balance:0};
        record.count++;record.balance+=a<b?1:-1;incidence.set(k,record);
      }
    }
    if([...this.boundaryEdges].some(k=>incidence.get(k)?.count!==1)||[...this.seamEdges].some(k=>incidence.get(k)?.count!==2))fail();
    for(const [k,{count,balance}] of incidence){
      if(!this.boundaryEdges.has(k)&&(count!==2||balance!==0))fail();
    }
    if(hasCrossing([...incidence.values()],this.points))fail();
    return metrics;
  }
  snapshot(candidates=[]){
    return {points:this.points,quads:this.quads,boundary:[...this.boundary],front:[...this.front].map(k=>k.split(':').map(Number)),
      loops:this.loops,cuts:this.cuts,cutAnchors:this.cutAnchors,cutEdges:[...this.seamEdges].map(k=>k.split(':').map(Number)),latest:this.latest,removed:this.removed,highlight:this.highlight,motion:this.motion,smoothBatch:this.smoothBatch??0,reconnection:this.reconnection,candidate:candidates.find(c=>c.valid)?.cells,metrics:this.metrics(),
      step:this.steps,reward:this.reward,phase:this.removed?'요소 재배치':this.pending.size?'1/4 요소 생성':this.reconnection?'3/4 국부 재메쉬':'2/4 노드 이동·최적화'};
  }
}
const scoreDistance=(a,b,size)=>distance(a,b)/size;

// Sweep edge bounding boxes to catch geometric crossings with no shared endpoint.
function hasCrossing(edges,points){
  const segments=edges.map(({a,b})=>{
    const u=points[a],v=points[b];
    return {a,b,u,v,left:Math.min(u[0],v[0]),right:Math.max(u[0],v[0]),bottom:Math.min(u[1],v[1]),top:Math.max(u[1],v[1])};
  }).sort((a,b)=>a.left-b.left);
  let active=[];
  const opposite=(a,b)=>a>1e-8&&b< -1e-8||a< -1e-8&&b>1e-8;
  const interior=(p,e)=>Math.abs(cross(e.u,e.v,p))<1e-8&&
    (p[0]-e.u[0])*(p[0]-e.v[0])+(p[1]-e.u[1])*(p[1]-e.v[1])< -1e-8;
  for(const e of segments){
    active=active.filter(f=>f.right>=e.left-1e-8);
    for(const f of active){
      if(e.bottom>f.top+1e-8||f.bottom>e.top+1e-8)continue;
      if(e.a===f.a||e.a===f.b||e.b===f.a||e.b===f.b)continue;
      if((opposite(cross(e.u,e.v,f.u),cross(e.u,e.v,f.v))&&opposite(cross(f.u,f.v,e.u),cross(f.u,f.v,e.v)))||
        interior(e.u,f)||interior(e.v,f)||interior(f.u,e)||interior(f.v,e))return true;
    }
    active.push(e);
  }
  return false;
}
