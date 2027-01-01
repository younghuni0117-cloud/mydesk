// Apache-2.0 ports: The MjLab Developers, mjlab 1.3.0 terrain/swing rewards.
// Modified for pinned flat terrain, JS MuJoCo rays and explicit float32 operations; see NOTICE.md.
const f=Math.fround;
export function validateHeightModel(mj,model,data,p){
 const ids=[];for(let i=0;i<model.ngeom;i++)if(p.geom_groups.includes(model.geom_group[i]))ids.push(i);
 const id=p.plane_geom_id,m=data.geom_xmat;
 if(JSON.stringify(ids)!==JSON.stringify(p.included_geom_ids)||ids.length!==1||model.geom_type[id]!==mj.mjtGeom.mjGEOM_PLANE.value||Math.abs(m[id*9+2])>1e-8||Math.abs(m[id*9+5])>1e-8||m[id*9+8]<1-1e-8||p.directions.some(v=>v[0]!==0||v[1]!==0||v[2]!==-1)||p.offsets.some(v=>v[2]!==0))throw Error('Only the verified horizontal-plane height sensor is supported');
}
export function readHeight(mj,model,data,p){
 validateHeightModel(mj,model,data,p);const groups=Array.from({length:6},(_,i)=>Number(p.geom_groups.includes(i))),distances=[],heights=[];
 for(const site of p.site_ids){const pos=Array.from(data.site_xpos.slice(site*3,site*3+3)),m=data.site_xmat.slice(site*9,site*9+9);let x=m[0],y=m[3],n=Math.hypot(x,y);if(n<.1){const yn=Math.max(1e-6,Math.hypot(m[1],m[4]));x=m[4]/yn;y=-m[1]/yn;n=1;}x/=Math.max(1e-6,n);y/=Math.max(1e-6,n);const rays=[];
  for(const offset of p.offsets){const origin=[pos[0]+x*offset[0]-y*offset[1],pos[1]+y*offset[0]+x*offset[1],pos[2]],distance=mj.mj_ray(model,data,origin,[0,0,-1],groups,true,model.site_bodyid[site],new Int32Array(1),new Float64Array(3));rays.push(distance<0||distance>p.max_distance?-1:distance);}
  distances.push(rays);const allMiss=rays.every(d=>d<0);heights.push(f(Math.min(...rays.map(d=>d>=0?d:allMiss?Math.max(0,Math.min(p.max_distance,pos[2])):p.max_distance))));
 }return{heights,distances};
}
export class HeightRewards{
 constructor(parameters){this.p=parameters;this.reset();}
 reset(){this.peaks=new Float32Array(2);}
 compute({heights,found,velocities,command,firstContact}){
  const p=this.p,active=name=>Math.hypot(command[0],command[1])+Math.abs(command[2])>p.terms[name].parameters.command_threshold;
  let clearance=0,swing=0;for(let i=0;i<2;i++){const height=f(heights[i]);if(found[i]===0)this.peaks[i]=Math.max(this.peaks[i],height);clearance+=Math.abs(f(height-f(p.terms.foot_clearance.parameters.target_height)))*Math.hypot(velocities[i][0],velocities[i][1]);const error=f(f(this.peaks[i]/f(p.terms.foot_swing_height.parameters.target_height))-1);if(firstContact[i])swing=f(swing+f(error*error));}
  const result={foot_clearance:active('foot_clearance')?clearance:0,foot_swing_height:active('foot_swing_height')?swing:0};for(let i=0;i<2;i++)if(firstContact[i])this.peaks[i]=0;return result;
 }
 values(){return Array.from(this.peaks);}
}
