import earcut,{refine} from './earcut.mjs';
import {area,cross,distance,discretize,mix,contains,validateLoops} from './geometry.mjs';

export const defaults={size:12,minSize:2,maxSize:28,tolerance:.25,curvature:true,local:true,maxElements:9500,smoothing:2,maxSteps:3800,backtracks:10,rate:.002,episodes:15,epsilon:.24,gamma:.95,buffer:2400,seed:42,coverageWeight:2,qualityWeight:1,sizeWeight:.3,finishWeight:1,angleWeight:.35,aspectWeight:.2,uniformWeight:.2,boundaryWeight:.15,penaltyWeight:.5};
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
function triangulate(loops,settings){
  const points=loops.flat(), holes=[],boundary=new Map();
  let start=0;
  for(const loop of loops){
    if(start)holes.push(start);
    loop.forEach((_,i)=>{
      const a=start+i,b=start+(i+1)%loop.length;
      boundary.set(edge(a,b),[a,b]);
    });
    start+=loop.length;
  }
  const values=points.flat(),indices=earcut(values,holes);
  refine(indices,values);
  let triangles=[];
  for(let i=0;i<indices.length;i+=3){
    const [a,b,c]=indices.slice(i,i+3),sign=cross(points[a],points[b],points[c]);
    if(Math.abs(sign)>1e-10)triangles.push(sign>0?[a,b,c]:[a,c,b]);
  }
  const domain=loops.reduce((sum,loop)=>sum+area(loop),0);
  const mid=(a,b)=>{const id=points.push(mix(points[a],points[b],.5))-1;return id;};
  const threshold=Math.min(settings.maxSize*2,Math.max(settings.minSize*2,settings.size*2.15));
  for(let round=0;round<18;round++){
    if(triangles.length*3>settings.maxElements)throw Error('Maximum Element Count를 초과했습니다.');
    const splits=new Map();
    for(const tri of triangles){
      const sides=pairs(tri).map(([a,b])=>({a,b,len:distance(points[a],points[b])})).sort((a,b)=>b.len-a.len);
      const {a,b,len}=sides[0];
      const target=settings.local && sides.some(s=>boundary.has(edge(s.a,s.b))) ? Math.max(settings.minSize*2,threshold*.8):threshold;
      if(len<=target||splits.has(edge(a,b)))continue;
      const key=edge(a,b),id=mid(a,b);
      splits.set(key,id);
      if(boundary.has(key)){
        const [u,v]=boundary.get(key);
        boundary.delete(key);
        boundary.set(edge(u,id),[u,id]);boundary.set(edge(id,v),[id,v]);
      }
    }
    if(!splits.size)break;
    triangles=triangles.flatMap(tri=>{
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
    const refined=triangles.flat();
    refine(refined,points.flat());
    triangles=triangles.map((_,i)=>refined.slice(i*3,i*3+3));
  }
  if(triangles.length*3>settings.maxElements)throw Error('Maximum Element Count를 초과했습니다.');
  const counts=new Map();
  let sum=0;
  for(const tri of triangles){
    sum+=area(tri.map(id=>points[id]));
    for(const [a,b] of pairs(tri)){const key=edge(a,b);counts.set(key,(counts.get(key)||0)+1);}
  }
  if(!triangles.length||Math.abs(sum-domain)>domain*1e-7||[...counts].some(([k,v])=>v!==(boundary.has(k)?1:2))||
    [...boundary.keys()].some(k=>counts.get(k)!==1))throw Error('경계와 일치하는 초기 분할을 구성하지 못했습니다.');
  return {points,triangles,boundary,domain};
}
export const ACTIONS=8;
export const FEATURES=14;
export class MeshEnvironment {
  constructor(geometry,settings){
    this.settings=settings;
    this.boundaryError=0;
    this.loops=discretize(geometry,settings.size,settings.tolerance,settings.curvature,error=>{this.boundaryError=Math.max(this.boundaryError,error);});
    if(this.boundaryError>settings.tolerance)throw Error('Boundary Tolerance를 만족하지 못했습니다.');
    validateLoops(this.loops);
    const {points,triangles,boundary,domain}=triangulate(this.loops,settings);
    this.points=points;this.triangles=triangles;this.domain=domain;
    this.quads=[];this.boundary=new Set();this.boundaryEdges=new Set();this.front=new Set();this.edges=new Map();
    this.patches=[];this.rejected=new Map();this.mids=new Map();this.pending=new Set(triangles.keys());this.ready=new Set();this.neighbors=new Map();
    this.covered=0;this.steps=0;this.reward=0;this.backtracks=0;this.latest=[];this.smoothPass=0;
    this.adjacency=Array.from({length:points.length},()=>[]);
    for(const [a,b] of boundary.values()){
      const m=this.midpoint(a,b);
      this.boundary.add(a);this.boundary.add(b);this.boundary.add(m);
      this.boundaryEdges.add(edge(a,m));this.boundaryEdges.add(edge(m,b));
    }
    for(const [id,tri] of triangles.entries()){
      for(const [a,b] of pairs(tri)){
        const k=edge(a,b);
        if(boundary.has(k))this.ready.add(id);
        if(!this.neighbors.has(k))this.neighbors.set(k,[]);
        this.neighbors.get(k).push(id);
      }
    }
    this.extent=Math.max(...this.loops[0].flat().map(Math.abs),1);
    this.curvature=this.loops.flatMap(loop=>loop.map((p,i)=>{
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
    if(!this.pending.size)return this.smoothingCandidates();
    const available=[...this.ready].filter(id=>this.pending.has(id)).sort((a,b)=>a-b).slice(0,2);
    if(!available.length)available.push(this.pending.values().next().value);
    return available.flatMap(id=>{
      const tri=this.triangles[id], points=tri.map(i=>this.points[i]), [a,b,c]=points;
      const mids=[mix(a,b,.5),mix(b,c,.5),mix(c,a,.5)];
      const center=mean(points);
      const weighted=mean(points.map((p,i)=>mix(center,p,distance(points[(i+1)%3],points[(i+2)%3])/Math.max(...points.map((q,j)=>distance(q,points[(j+1)%3]))))));
      const pivot=points.reduce((best,p,i)=>distance(p,center)>distance(best,center)?p:best,a);
      return [center,weighted,mix(center,pivot,.13),mix(center,pivot,-.13)].map(position=>{
        const cells=points.map((p,i)=>[p,mids[i],position,mids[(i+2)%3]]);
        const metrics=cells.map(quality), size=Math.sqrt(area(points)/3);
        const adjacentIds=pairs(tri).flatMap(([u,v])=>this.neighbors.get(edge(u,v)).filter(t=>!this.pending.has(t)));
        const adjacent=adjacentIds.length;
        const sizes=adjacentIds.map(t=>Math.sqrt(area(this.triangles[t].map(v=>this.points[v]))/3));
        const uniform=adjacent?sizes.reduce((sum,s)=>sum+Math.min(size,s)/Math.max(size,s),0)/adjacent:0;
        const curvature=Math.max(...tri.map(v=>this.curvature[v]||0));
        const onBoundary=tri.filter(v=>this.boundary.has(v)).length;
        const localWidth=2*area(points)/Math.max(...pairs(points).map(([u,v])=>distance(u,v)));
        const unequal=Math.max(...metrics.map(q=>q.aspect));
        const valid=metrics.every(q=>q.jac>1e-8)&&!this.rejected.get(id)?.has(position.join(','));
        const jac=Math.min(...metrics.map(q=>q.jac));
        const angle=Math.min(...metrics.map(q=>Math.min(q.minAngle,180-q.maxAngle)))/90;
        const sizeFit=Math.exp(-Math.abs(Math.log(size/this.settings.size)));
        const score=jac+.2/unequal+.35*angle;
        return {id,position,cells,valid,score,jac,angle,aspect:unequal,sizeFit,onBoundary,uniform,
          features:[jac,1/unequal,angle,sizeFit,position[0]/this.extent,position[1]/this.extent,adjacent/3,onBoundary/3,this.covered/this.domain,Math.min(2,localWidth/this.settings.size),Math.min(2,size/this.settings.size),0,curvature,uniform]};
      });
    });
  }
  smoothingCandidates(){
    if(this.smoothPass>=this.settings.smoothing)return [];
    while(this.smoothPass<this.settings.smoothing){
      if(!this.smoothQueue)this.smoothQueue=this.points.keys();
      for(const id of this.smoothQueue){
        if(this.boundary.has(id)||this.adjacency[id].length<2)continue;
        const quads=this.adjacency[id].map(i=>this.quads[i]), original=this.points[id];
        const neighbors=new Set();
        for(const q of quads){const i=q.indexOf(id);neighbors.add(q[(i+1)%4]);neighbors.add(q[(i+3)%4]);}
        const center=mean([...neighbors].map(i=>this.points[i]));
        const before=quads.map(q=>quality(q.map(i=>this.points[i])));
        const worst=Math.min(...before.map(q=>q.jac));
        const moves=[0,.25,.5,.85].map(t=>{
          const position=mix(original,center,t);
          const cells=quads.map(q=>q.map(i=>i===id?position:this.points[i]));
          const values=cells.map(quality),jac=Math.min(...values.map(q=>q.jac));
          const aspect=Math.max(...values.map(q=>q.aspect));
          const angle=Math.min(...values.map(q=>Math.min(q.minAngle,180-q.maxAngle)))/90;
          const delta=jac-worst;
          const improvement=delta+.12*(1/aspect-1/Math.max(...before.map(q=>q.aspect)))+.15*(angle-Math.min(...before.map(q=>Math.min(q.minAngle,180-q.maxAngle)))/90);
          return {move:id,position,cells,valid:jac>1e-8&&improvement>=-1e-8,score:improvement,jac,angle,aspect,delta,
            features:[jac,1/aspect,angle,scoreDistance(original,position,this.settings.size),position[0]/this.extent,position[1]/this.extent,0,0,1,0,delta,1,0,0]};
        });
        if(moves.slice(1).some(m=>m.valid&&m.score>1e-7)) return moves;
      }
      this.smoothPass++;this.smoothQueue=null;
    }
    return [];
  }
  rollback(){
    const patch=this.patches.pop();
    if(!patch||!this.pending.size)return false;
    this.backtracks++;
    this.pending.add(patch.id);
    this.ready=new Set(this.pending.values());
    for(const id of this.ready){
      if(!pairs(this.triangles[id]).some(([a,b])=>{
        const m=this.mids.get(edge(a,b));
        return this.boundary.has(m)||this.neighbors.get(edge(a,b)).some(t=>!this.pending.has(t));
      }))this.ready.delete(id);
    }
    const removed=this.quads.splice(-3);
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
    this.latest=[];this.removed=undefined;
    if(move!==undefined){
      this.points[move]=position;
      this.latest=[...this.adjacency[move]];
      this.highlight=position;
    }else{
      this.patches.push({id,position,area:this.covered,reward:this.reward});
      const tri=this.triangles[id],m=pairs(tri).map(([a,b])=>this.midpoint(a,b)),center=this.addPoint(position);
      this.pending.delete(id);this.ready.delete(id);
      for(const [a,b] of pairs(tri))for(const t of this.neighbors.get(edge(a,b)))if(this.pending.has(t))this.ready.add(t);
      for(const [i,a] of tri.entries()){
        const ids=[a,m[i],center,m[(i+2)%3]], index=this.quads.push(ids)-1;
        this.latest.push(index);
        for(const node of ids)this.adjacency[node].push(index);
        for(const [u,v] of pairs(ids)){
          const k=edge(u,v), count=(this.edges.get(k)||0)+1;
          this.edges.set(k,count);
          if(count===1&&!this.boundaryEdges.has(k))this.front.add(k);else this.front.delete(k);
        }
      }
      this.covered+=area(tri.map(i=>this.points[i]));
      this.highlight=position;
    }
    this.steps++;
    const gained=this.covered/this.domain-coverage;
    let reward=move!==undefined
      ? settings.qualityWeight*action.score-(action.score<=1e-7?.01*settings.penaltyWeight:0)
      : settings.coverageWeight*gained+settings.qualityWeight*action.jac+settings.aspectWeight/action.aspect+
        settings.angleWeight*action.angle+settings.sizeWeight*action.sizeFit+
        settings.boundaryWeight*action.onBoundary/3+settings.uniformWeight*action.uniform-
        settings.penaltyWeight*(action.jac<.25?.25:0);
    if(coverage<1-1e-8&&!this.pending.size)reward+=settings.finishWeight;
    this.reward+=reward;
    return reward;
  }
  metrics(){
    const values=this.quads.map(q=>quality(q.map(i=>this.points[i])));
    const nodeCount=new Set(this.quads.flat()).size;
    const meshArea=this.quads.reduce((sum,q)=>sum+area(q.map(i=>this.points[i])),0);
    let minJac=1,maxJac=0,jac=0,aspect=0,minAspect=Infinity,maxAspect=0,minAngle=180,maxAngle=0,bad=0,folded=0;
    const distribution=[0,0,0,0,0];
    for(const q of values){
      minJac=Math.min(minJac,q.jac);maxJac=Math.max(maxJac,q.jac);jac+=q.jac;aspect+=q.aspect;
      minAspect=Math.min(minAspect,q.aspect);maxAspect=Math.max(maxAspect,q.aspect);
      minAngle=Math.min(minAngle,q.minAngle);maxAngle=Math.max(maxAngle,q.maxAngle);
      bad+=Number(q.bad);folded+=Number(!(q.jac>0));
      distribution[Math.min(4,Math.max(0,Math.floor(q.jac*5)))]++;
    }
    const n=values.length||1;
    return {coverage:Math.min(1,Math.max(0,meshArea/this.domain)),nodeCount,count:values.length,quadRate:values.length?1:0,
      meshArea,boundaryError:this.boundaryError,jac:jac/n,minJac:values.length?minJac:0,maxJac,aspect:aspect/n,minAspect:values.length?minAspect:0,maxAspect,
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
    if([...this.boundaryEdges].some(k=>incidence.get(k)?.count!==1))fail();
    for(const [k,{count,balance}] of incidence){
      if(!this.boundaryEdges.has(k)&&(count!==2||balance!==0))fail();
    }
    if(hasCrossing([...incidence.values()],this.points))fail();
    return metrics;
  }
  snapshot(candidates=[]){
    return {points:this.points,quads:this.quads,boundary:[...this.boundary],front:[...this.front].map(k=>k.split(':').map(Number)),
      loops:this.loops,latest:this.latest,removed:this.removed,highlight:this.highlight,candidate:candidates.find(c=>c.valid)?.cells,metrics:this.metrics(),
      step:this.steps,reward:this.reward,phase:this.removed?'Backtracking':this.pending.size?'Meshing Front':'Node Smoothing'};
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
