import {area,contains,cross,meshLoops,meshTolerance,cadDirection,distance,mix} from './geometry.mjs?v=globalsize8';

function segmentDistance(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],den=dx*dx+dy*dy;
  const t=den?((p[0]-a[0])*dx+(p[1]-a[1])*dy)/den:0;
  return distance(p,mix(a,b,Math.max(0,Math.min(1,t))));
}
const edges=loop=>loop.map((a,i)=>[a,loop[(i+1)%loop.length]]);
const regionArea=region=>region.reduce((sum,loop)=>sum+area(loop),0);

function splitRegion(region,{axis,position,anchor},minLength,epsilon){
  const [loop,...holes]=region;
  const side=p=>p[axis]-position,along=1-axis;
  if(holes.some(hole=>Math.min(...hole.map(side))<=epsilon&&Math.max(...hole.map(side))>=-epsilon))return null;
  const expanded=[],hits=[];
  for(const [a,b] of edges(loop)){
    if(Math.abs(side(a))<=epsilon)hits.push(expanded.length);
    expanded.push(a);
    if(side(a)*side(b)<0&&Math.min(Math.abs(side(a)),Math.abs(side(b)))>epsilon){
      const p=mix(a,b,-side(a)/(side(b)-side(a)));
      p[axis]=position;hits.push(expanded.length);expanded.push(p);
    }
  }
  hits.sort((a,b)=>expanded[a][along]-expanded[b][along]);
  const intervals=[];
  for(let i=1;i<hits.length;i++){
    const ia=hits[i-1],ib=hits[i],a=expanded[ia],b=expanded[ib],middle=mix(a,b,.5);
    if(distance(a,b)<minLength||!contains(loop,middle)||
      edges(loop).some(([x,y])=>segmentDistance(middle,x,y)<=epsilon))continue;
    intervals.push([Math.min(ia,ib),Math.max(ia,ib)]);
  }
  // Choose one connected interior chord in this region. Further distinct positions can split its children.
  let best=null;
  for(const [i,j] of intervals){
    const pair=[[expanded.slice(i,j+1)],[expanded.slice(j).concat(expanded.slice(0,i+1))]];
    if(pair.some(part=>part[0].length<3||area(part[0])<=epsilon))continue;
    for(const hole of holes){
      const owner=pair.find(part=>contains(part[0],hole[0]));
      if(owner)owner.push(hole);
    }
    if(pair[0].length+pair[1].length!==holes.length+2)continue;
    const smaller=Math.min(...pair.map(regionArea));
    if(smaller<Math.max(regionArea(region)*.075,minLength**2))continue;
    const segment=[expanded[i],expanded[j]];
    if(anchor&&segment.every(p=>distance(p,anchor)>epsilon))continue;
    if(!best||smaller>best.smaller)best={regions:pair,segment,smaller};
  }
  return best;
}
function symmetry(loops,axis,center,tolerance){
  const segments=loops.flatMap(edges);
  return loops.flat().every(p=>{
    const mirror=[...p];mirror[axis]=2*center-p[axis];
    return segments.some(([a,b])=>segmentDistance(mirror,a,b)<=tolerance);
  });
}
function coordinates(geometry,outer,axis,lo,hi,epsilon,toLocal){
  const nominal=geometry.outer.map(segment=>{
    if(segment.a)return segment.a;
    if(Math.abs(segment.end-segment.start)>=2*Math.PI-1e-9)return null;
    return [segment.x+segment.rx*Math.cos(segment.start),segment.y+segment.ry*Math.sin(segment.start)];
  }).filter(Boolean).map(toLocal);
  const cad=[];
  for(const [i,p] of outer.entries()){
    if(p[axis]<=lo+epsilon||p[axis]>=hi-epsilon||!nominal.some(v=>distance(v,p)<=epsilon))continue;
    const a=outer.at(i-1),b=outer[(i+1)%outer.length];
    const concave=cross(a,p,b)< -epsilon;
    if(!cad.some(entry=>distance(entry.anchor,p)<=epsilon))cad.push({axis,position:p[axis],anchor:p,source:'CAD 점',priority:concave?2:1});
  }
  return cad.sort((a,b)=>b.priority-a.priority).slice(0,8);
}

export function cutCandidates(geometry,settings){
  // A single round face is already meshed by the conforming ring solver.
  if(!geometry.holes.length&&geometry.outer.length===1&&['arc','ellipse'].includes(geometry.outer[0].type))return [];
  const direction=cadDirection(geometry),rotated=Math.abs(direction)>1e-8;
  const c=Math.cos(direction),s=Math.sin(direction);
  const toLocal=rotated?([x,y])=>[x*c+y*s,y*c-x*s]:p=>p;
  const points=new Map();
  const toWorld=p=>{
    if(!rotated)return p;
    if(!points.has(p))points.set(p,[p[0]*c-p[1]*s,p[0]*s+p[1]*c]);
    return points.get(p);
  };
  const loops=meshLoops(geometry,settings).map(loop=>loop.map(toLocal));
  const [outer,...holes]=loops;
  const bounds=[0,1].map(axis=>[Math.min(...outer.map(p=>p[axis])),Math.max(...outer.map(p=>p[axis]))]);
  const span=bounds.map(([lo,hi])=>hi-lo),scale=Math.max(...span),domain=regionArea(loops),epsilon=scale*1e-8;
  const candidates=[];
  const maxSegments=Math.max(1,Math.min(12,settings.maxCutSegments??6));
  for(let axis=0;axis<2;axis++){
    const [lo,hi]=bounds[axis],center=(lo+hi)/2;
    const cad=coordinates(geometry,outer,axis,lo,hi,epsilon,toLocal);
    const symmetric=symmetry(loops,axis,center,Math.max(epsilon,meshTolerance(settings)*.65));
    const lines=[...(symmetric?[{axis,position:center,source:'대칭축',priority:2}]:[]),...cad,
      ...[.31,.5,.69].map(t=>({axis,position:lo+span[axis]*t,source:'비율',priority:0}))];
    const valid=[];
    for(const line of lines){
      if(valid.some(item=>Math.abs(item.line.position-line.position)<=epsilon))continue;
      const split=splitRegion(loops,line,settings.minSize,epsilon);
      if(split)valid.push({line,split});
    }
    function add(regions,segments,lines){
      if(segments.length>maxSegments)return;
      const size=Math.min(...regions.map(regionArea)),balance=size/domain;
      const length=segments.reduce((sum,[a,b])=>sum+distance(a,b),0);
      const fraction=(lines.reduce((sum,line)=>sum+line.position,0)/lines.length-lo)/span[axis];
      const priority=lines.reduce((sum,line)=>sum+line.priority,0)/lines.length;
      const orthogonality=regions.reduce((sum,[outer])=>{
        const sides=edges(outer);
        const perimeter=sides.reduce((length,[a,b])=>length+distance(a,b),0);
        return sum+sides.reduce((length,[a,b])=>{
          const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
          return length+distance(a,b)*Math.abs(Math.cos(2*angle));
        },0)/perimeter;
      },0)/regions.length;
      const features=[1,span[0]/scale,span[1]/scale,holes.length/16,axis,fraction,balance,length/scale,
        Math.min(settings.size/scale,2),Math.min(1,outer.length/130),geometry.level/4,segments.length/3,
        Number(lines.some(line=>line.source==='CAD 점')),Number(lines.some(line=>line.source==='대칭축'))];
      const sources=[...new Set(lines.map(line=>line.source))].join('·');
      const positions=lines.map(line=>line.position).sort((a,b)=>a-b).map(position=>Math.round(100*(position-lo)/span[axis])+'%').join(' / ');
      candidates.push({valid:true,features,regions,segments,sources,anchors:lines.flatMap(line=>line.anchor?[line.anchor]:[]),
        label:(rotated?'CAD ':'')+(axis?'가로':'세로')+' 절단 '+positions+' · '+sources,
        score:.35*balance-length/(scale*segments.length)+.10*priority+.14*Math.min(2,segments.length-1)+.25*orthogonality});
    }
    for(const {line,split} of valid)add(split.regions,[split.segment],[line]);
    function extend(regions,segments,line){
      const nextRegions=[],nextSegments=[...segments];
      for(const region of regions){
        const split=splitRegion(region,line,settings.minSize,epsilon);
        if(split){nextRegions.push(...split.regions);nextSegments.push(split.segment);}
        else nextRegions.push(region);
      }
      if(nextSegments.length===segments.length||nextSegments.length>maxSegments)return null;
      return {regions:nextRegions,segments:nextSegments};
    }
    const seeds=valid.slice(0,10);
    for(let i=0;i<seeds.length;i++)for(let j=i+1;j<seeds.length&&maxSegments>=2;j++){
      const {line:first,split}=seeds[i],{line:second}=seeds[j];
      if(Math.abs(first.position-second.position)<settings.minSize)continue;
      const pair=extend(split.regions,[split.segment],second);
      if(!pair)continue;
      add(pair.regions,pair.segments,[first,second]);
      let expanded=pair;
      const selected=[first,second];
      for(let k=j+1;k<seeds.length&&expanded.segments.length<maxSegments;k++){
        const {line}=seeds[k];
        if(selected.some(chosen=>Math.abs(chosen.position-line.position)<Math.max(settings.minSize,settings.size*.75)))continue;
        const next=extend(expanded.regions,expanded.segments,line);
        if(!next)continue;
        expanded=next;selected.push(line);
        add(expanded.regions,expanded.segments,[...selected]);
      }
    }
  }
  candidates.sort((a,b)=>b.score-a.score);
  // Preserve alternatives for the DQN even when one family supplies many similar cuts.
  const ordered=[];
  for(const predicate of [p=>p.segments.length>1,p=>p.sources.includes('CAD 점'),p=>p.sources.includes('대칭축'),p=>p.segments.length===1]){
    const plan=candidates.find(p=>!ordered.includes(p)&&predicate(p));
    if(plan)ordered.push(plan);
  }
  ordered.push(...candidates.filter(p=>!ordered.includes(p)));
  return ordered.slice(0,8).map(plan=>({...plan,segments:plan.segments.map(segment=>segment.map(toWorld)),
    anchors:plan.anchors.map(toWorld),regions:plan.regions.map(region=>region.map(loop=>loop.map(toWorld)))}));
}
