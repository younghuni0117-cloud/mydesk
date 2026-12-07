const tau = 2 * Math.PI;
export const cross = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
export const area = loop => loop.reduce((sum,a,i)=>{
  const b=loop[(i+1)%loop.length];
  return sum+a[0]*b[1]-b[0]*a[1];
},0)/2;
const line = (a,b) => ({type:'line',a,b});
const polygon = points => points.map((p,i)=>line(p,points[(i+1)%points.length]));
const box = (w,h,x=0,y=0) => [[x-w/2,y-h/2],[x+w/2,y-h/2],[x+w/2,y+h/2],[x-w/2,y+h/2]];
const arc = (x,y,rx,ry,start=0,end=tau) => ({type:rx===ry?'arc':'ellipse',x,y,rx,ry,start,end});
const ellipse = (x,y,rx,ry=rx) => [arc(x,y,rx,ry)];
const polar = (n,radius) => Array.from({length:n},(_,i)=>{
  const angle=i*tau/n;
  const r=radius(i,angle);
  return [r*Math.cos(angle),r*Math.sin(angle)];
});
function rounded(points, radius) {
  const corners=points.map((p,i)=>{
    const prev=points.at(i-1), next=points[(i+1)%points.length];
    return {p,a:mix(p,prev,Math.min(.45,radius/distance(p,prev))),b:mix(p,next,Math.min(.45,radius/distance(p,next)))};
  });
  return corners.flatMap(({a,b,p},i)=>[{type:'bezier',a,b,p},line(b,corners[(i+1)%corners.length].a)]);
}
const L=[[-55,-38],[55,-38],[55,-10],[-20,-10],[-20,38],[-55,38]];
const T=[[-14,-40],[14,-40],[14,12],[52,12],[52,38],[-52,38],[-52,12],[-14,12]];
const U=[[-56,-40],[56,-40],[56,40],[31,40],[31,-17],[-31,-17],[-31,40],[-56,40]];
const X=[[-14,-45],[14,-45],[14,-14],[53,-14],[53,14],[14,14],[14,45],[-14,45],[-14,14],[-53,14],[-53,-14],[-14,-14]];
const neck=(w)=>[[-60,-34],[-22,-34],[-14,-w],[14,-w],[24,-34],[60,-34],[60,34],[24,34],[14,w],[-14,w],[-22,34],[-60,34]];
const panel=[[-65,-29],[-47,-45],[20,-41],[25,-27],[60,-24],[64,18],[38,40],[-17,35],[-32,44],[-60,28]];
const beam=(r,s,a,b)=>[arc(0,0,r,r,a,b),line([r*Math.cos(b),r*Math.sin(b)],[s*Math.cos(b),s*Math.sin(b)]),arc(0,0,s,s,b,a),line([s*Math.cos(a),s*Math.sin(a)],[r*Math.cos(a),r*Math.sin(a)])];
const plate = polygon(box(118,76));
const kidney = rounded([[-48,-16],[-34,-43],[13,-41],[52,-17],[51,16],[25,39],[-14,32],[-4,9],[-18,-4]],19);
const shape = (name,level,outer,...holes) => ({name,level,outer,holes});
export const library = [
  shape('Rectangle',1,polygon(box(110,68))),shape('Square',1,polygon(box(78,78))),
  shape('Trapezoid',1,polygon([[-57,-34],[57,-34],[35,34],[-28,34]])),
  shape('Parallelogram',1,polygon([[-57,-34],[27,-34],[57,34],[-27,34]])),
  shape('Triangle',1,polygon([[-51,-36],[52,-36],[5,43]])),shape('Circle',1,ellipse(0,0,42)),
  shape('Ellipse',1,ellipse(0,0,56,32)),shape('Pentagon',1,polygon(polar(5,()=>45))),
  shape('Hexagon',1,polygon(polar(6,()=>48))),
  shape('Rounded Rectangle',2,rounded(box(110,72),15)),shape('Capsule',2,[line([-32,-25],[32,-25]),arc(32,0,25,25,-Math.PI/2,Math.PI/2),line([32,25],[-32,25]),arc(-32,0,25,25,Math.PI/2,3*Math.PI/2)]),
  shape('Filleted L-Shape',2,rounded(L,9)),shape('Curved Beam',2,beam(60,36,.25,2.9)),
  shape('Wave Plate',2,rounded([[-58,-23],[-28,-36],[0,-16],[30,-36],[58,-23],[58,23],[28,36],[0,16],[-30,36],[-58,23]],18)),
  shape('Dog Bone',2,rounded(neck(13),14)),
  shape('Crescent',2,[arc(0,0,44,44,.85,tau-.85),{type:'bezier',a:[44*Math.cos(.85),-44*Math.sin(.85)],p:[-63,0],b:[44*Math.cos(.85),44*Math.sin(.85)]}]),
  shape('L-Shape',3,polygon(L)),shape('T-Shape',3,polygon(T)),shape('U-Shape',3,polygon(U)),shape('Cross Shape',3,polygon(X)),
  shape('Circular Hole Plate',3,plate,ellipse(0,0,18)),
  shape('Multi Hole Plate',3,plate,ellipse(-32,0,10),ellipse(0,0,12),ellipse(32,0,10)),
  shape('Slotted Plate',3,plate,rounded(box(59,20),13)),
  shape('Mixed Hole Plate',3,plate,ellipse(-31,5,11),polygon(box(20,18,2,-7)),ellipse(32,7,12,7)),
  shape('Thin Wall',3,rounded(box(116,76),11),rounded(box(104,64),8)),
  shape('Notched Plate',3,polygon([[-58,-37],[58,-37],[58,37],[15,37],[4,12],[-8,37],[-58,37]])),
  shape('Gear Shape',4,polygon(polar(48,i=>i%4===1||i%4===2?52:44)),ellipse(0,0,15)),
  shape('Complex Bracket',4,rounded(L,7),ellipse(-39,17,8),ellipse(31,-24,7)),
  shape('Organic Shape',4,kidney),
  shape('Multi Branch',4,rounded(polar(20,i=>i%4===0||i%4===1?53:20),6)),
  shape('Complex Panel',4,rounded(panel,7),rounded(box(37,15,-20,5),6),ellipse(30,3,11)),
  shape('Narrow Passage',4,rounded(neck(4),5),ellipse(-39,0,11),ellipse(41,0,12)),
  shape('Multi Fillet Structure',4,rounded(U,13),ellipse(-43,15,5),ellipse(43,15,5)),
  shape('Irregular Multi Hole',4,polygon(panel),ellipse(-37,-13,10,7),rounded(box(23,15,0,10),5),ellipse(42,3,8)),
  shape('Complex Mechanical Part',4,rounded(X,7),ellipse(0,0,9),ellipse(-35,0,6),ellipse(35,0,6)),
  shape('Extreme Geometry',4,rounded(neck(2.8),7),ellipse(-43,3,14,8),ellipse(43,-9,7),ellipse(30,15,2.8),ellipse(49,15,3))
];
function point(segment,t) {
  if(segment.type==='line')return mix(segment.a,segment.b,t);
  if(segment.type==='bezier')return mix(mix(segment.a,segment.p,t),mix(segment.p,segment.b,t),t);
  const angle=segment.start+(segment.end-segment.start)*t;
  return [segment.x+segment.rx*Math.cos(angle),segment.y+segment.ry*Math.sin(angle)];
}
export function discretize(geometry, size=10, tolerance=.25, curvature=true, onChord) {
  return [geometry.outer,...geometry.holes].map((loop,index)=>{
    const nodes=[];
    for(const segment of loop){
      function split(t0,a,t1,b,depth){
        const tm=(t0+t1)/2,m=point(segment,tm);
        // A curve's interpolation error is bounded by the maximum second derivative times span² / 8.
        const arcError=segment.rx===undefined?0:Math.max(segment.rx,segment.ry)*((segment.end-segment.start)*(t1-t0))**2/8;
        const error=Math.max(arcError,distance(m,mix(a,b,.5)));
        if(depth<12 && segment.type!=='line' && (error>tolerance || (curvature&&distance(a,b)>size*1.35))){
          split(t0,a,tm,m,depth+1);split(tm,m,t1,b,depth+1);
        }else{nodes.push(a);onChord?.(error);}
      }
      split(0,point(segment,0),1,point(segment,1),0);
    }
    return (area(nodes)>0)===(index===0)?nodes:nodes.reverse();
  });
}
export function contains(loop,p){
  let inside=false;
  for(let i=0,j=loop.length-1;i<loop.length;j=i++){
    const [x,y]=loop[i],[u,v]=loop[j];
    if((y>p[1])!==(v>p[1]) && p[0]<(u-x)*(p[1]-y)/(v-y)+x) inside=!inside;
  }
  return inside;
}
function intersects(a,b,c,d){
  const orientation=[cross(a,b,c),cross(a,b,d),cross(c,d,a),cross(c,d,b)].map(v=>Math.abs(v)<1e-9?0:Math.sign(v));
  const overlap=i=>Math.max(Math.min(a[i],b[i]),Math.min(c[i],d[i]))<=Math.min(Math.max(a[i],b[i]),Math.max(c[i],d[i]))+1e-9;
  return overlap(0)&&overlap(1)&&orientation[0]*orientation[1]<=0&&orientation[2]*orientation[3]<=0;
}
export function validateLoops(loops){
  const edges=loop=>loop.map((a,i)=>[a,loop[(i+1)%loop.length]]);
  for(const [i,loop] of loops.entries()){
    if(loop.length<3 || Math.abs(area(loop))<1e-8) throw Error('경계 면적이 너무 작습니다.');
    const es=edges(loop);
    for(let j=0;j<es.length;j++) for(let k=j+2;k<es.length;k++){
      if(j===0&&k===es.length-1)continue;
      if(intersects(...es[j],...es[k]))throw Error('경계가 자기 교차합니다.');
    }
    if(i && !contains(loops[0],loop[0]))throw Error('Hole이 외곽선 밖에 있습니다.');
    for(let j=0;j<i;j++){
      if(es.some(e=>edges(loops[j]).some(f=>intersects(...e,...f))) ||
        (j>0&&(contains(loops[j],loop[0])||contains(loop,loops[j][0]))))throw Error('경계 또는 Hole이 겹칩니다.');
    }
  }
}
export function seeded(seed){
  let n=seed>>>0;
  const next=()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^n>>>15,1|n);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296;};
  next.state=()=>n>>>0;
  return next;
}
export function randomGeometry(seed,level){
  const rng=seeded(seed);
  for(let attempt=0;attempt<30;attempt++){
    const n=6+level*3, stretch=.76+rng()*.55, skew=(rng()-.5)*.7;
    const outline=level===4&&rng()<.5
      ? neck(3+rng()*7).map(([x,y])=>[x*stretch+y*skew,y*(.8+rng()*.4)])
      : polar(n,()=>54-rng()*(4+level*4)).map(([x,y])=>[x*stretch+y*skew,y]);
    const holes=Array.from({length:Math.floor(rng()*level)},(_,i)=>{
      const x=(i-(level-2)/2)*18+(rng()-.5)*7,y=(rng()-.5)*17;
      return ellipse(x,y,3+rng()*5,3+rng()*4);
    });
    const result=shape('Random CAD · '+seed,level,rounded(outline,2+rng()*9),...holes);
    try{validateLoops(discretize(result,5,.12));return result;}catch{}
  }
  throw Error('유효한 Random CAD를 생성하지 못했습니다.');
}

export function meshTolerance(settings){
  return settings.autoTolerance===false?settings.tolerance:Math.max(.15,settings.size*.08);
}

// Boundary segments are sampled at equal arc lengths. The linear chord error is still bounded.
export function meshLoops(geometry,settings,onChord){
  const tolerance=meshTolerance(settings),target=Math.min(settings.size,settings.maxSize)*2;
  return [geometry.outer,...geometry.holes].map((loop,index)=>{
    const nodes=[];
    for(const segment of loop){
      if(segment.type==='line'){nodes.push(segment.a);continue;}
      const samples=128,lengths=[0];
      let previous=point(segment,0);
      for(let i=1;i<=samples;i++){
        const next=point(segment,i/samples);
        lengths.push(lengths.at(-1)+distance(previous,next));previous=next;
      }
      const total=lengths.at(-1);
      const minimum=distance(point(segment,0),point(segment,1))<1e-8?4:1;
      let count=Math.min(4096,Math.max(minimum,Math.ceil(total/target)));
      let parameters;
      for(;;count++){
        parameters=[0];let k=1;
        for(let i=1;i<count;i++){
          const s=total*i/count;
          while(lengths[k]<s)k++;
          parameters.push((k-1+(s-lengths[k-1])/(lengths[k]-lengths[k-1]))/samples);
        }
        parameters.push(1);
        const errors=parameters.slice(1).map((end,i)=>{
          const start=parameters[i],span=end-start;
          if(segment.rx!==undefined)return Math.max(segment.rx,segment.ry)*((segment.end-segment.start)*span)**2/8;
          const a=point(segment,start),b=point(segment,end);
          return distance(point(segment,(start+end)/2),mix(a,b,.5));
        });
        if(errors.every(error=>error<=tolerance)||count>=4096){
          for(const [i,error] of errors.entries()){nodes.push(point(segment,parameters[i]));onChord?.(error);}
          break;
        }
      }
    }
    return (area(nodes)>0)===(index===0)?nodes:nodes.reverse();
  });
}

export function cadDirection(geometry){
  let x=0,y=0,total=0;
  for(const segment of geometry.outer){
    if(segment.type!=='line')continue;
    const length=distance(segment.a,segment.b), angle=Math.atan2(segment.b[1]-segment.a[1],segment.b[0]-segment.a[0]);
    x+=length**2*Math.cos(4*angle);y+=length**2*Math.sin(4*angle);total+=length**2;
  }
  return Math.hypot(x,y)>total*.12?Math.atan2(y,x)/4:0;
}
