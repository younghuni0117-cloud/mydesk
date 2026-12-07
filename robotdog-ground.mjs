// Robust local plane in metres: median directional slopes reject a single rock/step sample.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
export function groundPlane(sample,x,z,yaw=0){
 const xs=[-.45,0,.45],zs=[-.3,0,.3],c=Math.cos(yaw),s=Math.sin(yaw),heights=xs.map(dx=>zs.map(dz=>sample(x+dx*c+dz*s,z-dx*s+dz*c).height));
 let gx=median(zs.map((_,j)=>(heights[2][j]-heights[0][j])/.9)),gz=median(xs.map((_,i)=>(heights[i][2]-heights[i][0])/.6));
 const slope=Math.hypot(gx,gz),limit=1;if(slope>limit){gx*=limit/slope;gz*=limit/slope;}
 const height=median(xs.flatMap((dx,i)=>zs.map((dz,j)=>heights[i][j]-gx*dx-gz*dz))),dx=gx*c+gz*s,dz=-gx*s+gz*c,length=Math.hypot(dx,1,dz);
 return{x,z,height,dx,dz,normal:[-dx/length,1/length,-dz/length],samples:9};
}
export const planeHeight=(plane,x,z)=>plane.height+plane.dx*(x-plane.x)+plane.dz*(z-plane.z);
export function terrainPosture(plane,bodyUp,bodyRight,com){
 const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),up=clamp(dot(bodyUp,plane.normal),0,1),gravityUp=clamp(bodyUp[1],0,1),height=(com[1]-planeHeight(plane,com[0],com[2]))*plane.normal[1],roll=Math.asin(clamp(dot(bodyRight,plane.normal),-1,1));
 return{up,gravityUp,height,roll,normal:[...plane.normal],potential:clamp((height-.13)/.36,0,1)*up*clamp((gravityUp-.15)/.35,0,1)};
}
export function fallAssessment({gravityUp,terrainUp,height,bodyForce=0,footForce=0,weight}){
 const bodyDown=bodyForce>weight*.15&&footForce/(bodyForce+footForce)<.5&&(height<.22||terrainUp<.5);
 return{bodyDown,fallen:gravityUp<.25||bodyDown,eligible:gravityUp<.15||bodyDown};
}
