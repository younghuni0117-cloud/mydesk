import {area,contains,discretize,distance,mix} from './geometry.mjs';

// A valid line creates exactly two connected regions and leaves all holes intact.
export function cutCandidates(geometry,settings){
  const loops=discretize(geometry,settings.size,settings.tolerance,settings.curvature);
  const [outer,...holes]=loops;
  const bounds=[0,1].map(axis=>[Math.min(...outer.map(p=>p[axis])),Math.max(...outer.map(p=>p[axis]))]);
  const span=bounds.map(([lo,hi])=>hi-lo),scale=Math.max(...span),domain=loops.reduce((sum,loop)=>sum+area(loop),0);
  const eps=scale*1e-8;
  const candidates=[];
  for(let axis=0;axis<2;axis++)for(const fraction of [.31,.5,.69]){
    const position=bounds[axis][0]+span[axis]*fraction, side=p=>p[axis]-position;
    if(loops.flat().some(p=>Math.abs(side(p))<eps))continue;
    if(holes.some(loop=>loop.some(p=>side(p)<0)&&loop.some(p=>side(p)>0)))continue;
    const ends=[],left=[],right=[];
    for(const [i,p] of outer.entries()){
      const q=outer[(i+1)%outer.length];
      (side(p)<0?left:right).push(p);
      if(side(p)*side(q)<0){
        const x=mix(p,q,-side(p)/(side(q)-side(p)));x[axis]=position;
        if(Math.min(distance(p,x),distance(q,x))<eps)continue;
        ends.push(x);left.push(x);right.push(x);
      }
    }
    if(ends.length!==2)continue;
    const regions=[[left],[right]];
    for(const hole of holes)regions[side(hole[0])<0?0:1].push(hole);
    const sizes=regions.map(region=>region.reduce((sum,loop)=>sum+area(loop),0));
    const balance=Math.min(...sizes)/domain, length=distance(...ends);
    if(balance<.13||length<settings.minSize||!contains(outer,mix(...ends,.5)))continue;
    const features=[1,span[0]/scale,span[1]/scale,holes.length/16,axis,fraction,balance,length/scale,
      Math.min(settings.size/scale,2),Math.min(1,outer.length/130),geometry.level/4,0,0,0];
    candidates.push({valid:true,features,regions,ends,label:(axis?'가로':'세로')+' 절단 '+Math.round(fraction*100)+'%',score:.2*balance-length/scale});
  }
  return [{valid:true,features:[0,span[0]/scale,span[1]/scale,holes.length/16,0,0,1,0,Math.min(settings.size/scale,2),Math.min(1,outer.length/130),geometry.level/4,0,0,0],label:'원형상 유지',score:0},...candidates];
}
