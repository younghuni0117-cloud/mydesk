// Actual official model + BAM; deliberately reduced four-reward browser profile.
import {bamM6Step} from './bam-m6.mjs';
import {digest} from './assets.mjs';
import {stateRewards} from './state-rewards.mjs';
function rotateInverse(q,v){const[w,x,y,z]=q,[a,b,c]=v;return[(1-2*(y*y+z*z))*a+2*(x*y+w*z)*b+2*(x*z-w*y)*c,2*(x*y-w*z)*a+(1-2*(x*x+z*z))*b+2*(y*z+w*x)*c,2*(x*z+w*y)*a+2*(y*z-w*x)*b+(1-2*(x*x+y*y))*c];}
export function createEnvironment(mj,ref,bytes){
 const c=ref.smoke_contract;
 if(c.activation!=='elu'||c.action_scale!==1||!c.use_default_offset||c.observation_dim!==65||c.action_dim!==15)throw Error('Unsupported browser contract');
 for(const scale of Object.values(c.observation_scales))if(scale!==null&&scale!==1)throw Error('Unsupported observation scaling');
 const vfs=new mj.MjVFS();let model,data;
 try{mj.FS.writeFile('/browser-model.mjb',new Uint8Array(bytes),{canOwn:true});model=mj.MjModel.from_binary_path('/browser-model.mjb',vfs);mj.FS.unlink('/browser-model.mjb');data=new mj.MjData(model);}catch(error){data?.delete();model?.delete();throw error;}finally{vfs.delete();}
 if(c.extra_rewards){const p=c.extra_rewards,s=p.angular_momentum_sensor;if(p.trunk_body_id<0||p.trunk_body_id>=model.nbody||model.sensor_dim[s.id]!==3||model.sensor_adr[s.id]!==s.address){data.delete();model.delete();throw Error('Reward sensor/body mapping mismatch');}}
  let previousTorque,lastAction,oldVelocity,queue,resets=0,controlSteps=0;const dt=model.opt.timestep*c.control_decimation;
  function reset(){resets++;controlSteps=0;mj.mj_resetData(model,data);data.qpos.set(ref.initial_qpos);data.qvel.set(ref.initial_qvel);for(const id of ref.dof_addresses){model.dof_frictionloss[id]=0;model.dof_damping[id]=0;}mj.mj_forward(model,data);previousTorque=Array(15).fill(0);lastAction=Array(15).fill(0);oldVelocity=ref.dof_addresses.map(id=>data.qvel[id]);queue=Array.from({length:c.fixed_action_delay},()=>[...ref.target]);}
  function observation(){const gravity=rotateInverse(Array.from(data.qpos.slice(3,7)),[0,0,-1]);return[...Array.from(data.qvel.slice(3,6)),...gravity,...ref.qpos_addresses.map((id,j)=>data.qpos[id]-ref.target[j]),...oldVelocity,...lastAction,c.target_speed,0,0,...Array(10).fill(0),c.mouth_command];}
  function step(action){if(action.length!==15||!action.every(Number.isFinite))throw Error('Invalid action');const target=action.map((a,j)=>{const value=ref.target[j]+c.action_scale*a;return c.joint_limited[j]?Math.max(c.joint_ranges[j][0],Math.min(c.joint_ranges[j][1],value)):value;});oldVelocity=ref.dof_addresses.map(id=>data.qvel[id]);
   for(let sub=0;sub<c.control_decimation;sub++){queue.push(target);const delayed=queue.shift(),friction=new Float64Array(model.nv),types=data.efc_type,ids=data.efc_id,forces=data.efc_force;for(let i=0;i<data.nefc;i++)if(types[i]===mj.mjtConstraint.mjCNSTR_FRICTION_DOF.value)friction[ids[i]]+=forces[i];const out=bamM6Step(ref.parameters,{target:delayed,position:ref.qpos_addresses.map(id=>data.qpos[id]),velocity:ref.dof_addresses.map(id=>data.qvel[id]),previous_motor_torque:previousTorque,previous_actuator_torque:ref.dof_addresses.map(id=>data.qfrc_actuator[id]),external_torque:ref.dof_addresses.map(id=>-data.qfrc_bias[id]+data.qfrc_constraint[id]-friction[id]),vin:ref.vin,drop_gain:ref.drop_gain,kp_scale:1,kd_scale:1,friction_scale:1});for(let j=0;j<15;j++){model.dof_frictionloss[ref.dof_addresses[j]]=out.frictionloss[j];model.dof_damping[ref.dof_addresses[j]]=out.damping[j];data.ctrl[ref.actuator_ids[j]]=out.motor_torque[j];}previousTorque=out.motor_torque;mj.mj_step(model,data);}
   const q=Array.from(data.qpos.slice(3,7)),gravity=rotateInverse(q,[0,0,-1]),velocity=rotateInverse(q,Array.from(data.qvel.slice(0,3))),angular=Array.from(data.qvel.slice(3,6)),terms=c.reward_terms;
   const raw={track_linear_velocity:Math.exp(-((velocity[0]-c.target_speed)**2+velocity[1]**2+velocity[2]**2)/terms.track_linear_velocity.std**2),track_angular_velocity:Math.exp(-angular.reduce((s,v)=>s+v*v,0)/terms.track_angular_velocity.std**2),upright:Math.exp(-(gravity[0]**2+gravity[1]**2)/terms.upright.std**2),action_rate_l2:action.reduce((s,v,j)=>s+(v-lastAction[j])**2,0)};
   if(c.extra_rewards){const p=c.extra_rewards,adr=p.angular_momentum_sensor.address;Object.assign(raw,stateRewards(p,{positions:ref.qpos_addresses.map(id=>data.qpos[id]),twist:[c.target_speed,0,0],head_command:[0,0,0,0],mouth_command:c.mouth_command,body_angular_velocity_world:Array.from(data.cvel.slice(p.trunk_body_id*6,p.trunk_body_id*6+3)),angular_momentum:Array.from(data.sensordata.slice(adr,adr+3))}));}
   const weightedRewardTerms=Object.fromEntries(Object.entries(raw).map(([name,value])=>[name,terms[name].weight*value*dt]));
   const reward=Object.entries(raw).reduce((s,[name,value])=>s+terms[name].weight*value*dt,0);lastAction=[...action];
   if(!Array.from(data.qpos).every(Number.isFinite)||!Array.from(data.qvel).every(Number.isFinite)||!Number.isFinite(reward))throw Error('Non-finite physics/reward');
   controlSteps++;const fellOver=Math.acos(Math.max(-1,Math.min(1,-gravity[2])))>c.fell_over_angle,outside=Math.hypot(data.qpos[0],data.qpos[1])>5,terminated=fellOver||outside,truncated=!terminated&&controlSteps>=Math.ceil(c.episode_seconds/dt);return{reward,rawRewardTerms:raw,weightedRewardTerms,terminated,truncated,reason:fellOver?'fell_over':outside?'out_of_bounds':truncated?'time_limit':null,bodyForwardVelocity:velocity[0]};
  }

 reset();
 async function fingerprint(){const state=new Float64Array([...data.qpos,...data.qvel,...data.ctrl,...previousTorque,...lastAction,...oldVelocity,...queue.flat(),...ref.dof_addresses.map(id=>model.dof_frictionloss[id]),...ref.dof_addresses.map(id=>model.dof_damping[id]),data.time,controlSteps,resets]);return digest(state.buffer);}
 return {model,data,reset,observation,step,dt,fingerprint,get resetCount(){return resets;},get controlSteps(){return controlSteps;},dispose(){data.delete();model.delete();}};
}
