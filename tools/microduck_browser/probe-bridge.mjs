import {bamM6Step} from './bam-m6.mjs';
export async function probeBridge(mj){
 const loadStarted=performance.now();
 const ref=await (await fetch('./bam-bridge-reference.json')).json();
 const bytes=await (await fetch('./bam-model.mjb')).arrayBuffer();
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(sha!==ref.binary_sha256)throw Error('Compiled model SHA mismatch');
 const vfs=new mj.MjVFS();let model,data;
 try{
  mj.FS.writeFile('/bam-model.mjb',new Uint8Array(bytes),{canOwn:true});model=mj.MjModel.from_binary_path('/bam-model.mjb',vfs);mj.FS.unlink('/bam-model.mjb');
  if(model.opt.timestep!==ref.physics_timestep_s)throw Error('Compiled model timestep changed');
  data=new mj.MjData(model);data.qpos.set(ref.initial_qpos);data.qvel.set(ref.initial_qvel);mj.mj_forward(model,data);
  let previous=Array(15).fill(0);const errors={qpos:0,qvel:0,motor_torque:0,frictionloss:0};
  const started=performance.now(),loadMs=started-loadStarted;
  for(const expected of ref.rows){
   const frictionForce=new Float64Array(model.nv),types=data.efc_type,ids=data.efc_id,forces=data.efc_force;
   for(let i=0;i<data.nefc;i++)if(types[i]===mj.mjtConstraint.mjCNSTR_FRICTION_DOF.value)frictionForce[ids[i]]+=forces[i];
   const out=bamM6Step(ref.parameters,{target:ref.target,position:ref.qpos_addresses.map(id=>data.qpos[id]),
    velocity:ref.dof_addresses.map(id=>data.qvel[id]),previous_motor_torque:previous,
    previous_actuator_torque:ref.dof_addresses.map(id=>data.qfrc_actuator[id]),
    external_torque:ref.dof_addresses.map(id=>-data.qfrc_bias[id]+data.qfrc_constraint[id]-frictionForce[id]),
    vin:ref.vin,drop_gain:ref.drop_gain,kp_scale:1,kd_scale:1,friction_scale:1});
   for(let j=0;j<15;j++){model.dof_frictionloss[ref.dof_addresses[j]]=out.frictionloss[j];model.dof_damping[ref.dof_addresses[j]]=out.damping[j];data.ctrl[ref.actuator_ids[j]]=out.motor_torque[j];}
   previous=out.motor_torque;mj.mj_step(model,data);
   const actual={qpos:Array.from(data.qpos),qvel:Array.from(data.qvel),motor_torque:out.motor_torque,frictionloss:out.frictionloss};
   for(const key of Object.keys(errors))for(let i=0;i<actual[key].length;i++){if(!Number.isFinite(actual[key][i]))throw Error('Bridge non-finite');errors[key]=Math.max(errors[key],Math.abs(actual[key][i]-expected[key][i]));}
  }
  return{scope:ref.scope,steps:ref.rows.length,physics_timestep_s:model.opt.timestep,compiled_bytes:bytes.byteLength,
   finite:true,load_ms:loadMs,physics_steps_per_second:ref.rows.length/((performance.now()-started)/1000),max_abs_errors:errors,
   within_tolerance:Object.values(errors).every(value=>value<1e-5),ppo_verified:false,full_rl_environment_verified:false};
 }finally{data?.delete();model?.delete();vfs.delete();}
}
