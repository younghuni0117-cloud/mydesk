// A real CPU WASM probe, not a policy, reward, or animation substitute.
import loadMujoco from './engine/mujoco.js';
import {bamM6Step} from './bam-m6.mjs';
import {probeBridge} from './probe-bridge.mjs';
import {probePPO} from './probe-ppo.mjs';
const finite=values=>Array.from(values).every(Number.isFinite);
let mj,model,data,vfs;
try{
 postMessage({type:'progress',stage:'raw-model'});
 const started=performance.now();
 mj=await loadMujoco();
 if(mj.mj_versionString()!=='3.10.0')throw Error('MuJoCo version mismatch');
 if(new URL(self.location.href).searchParams.get('resume')==='1'){postMessage({status:'passed',resume:await probePPO(mj,{resume:true})});}else{
 const manifest=await (await fetch('./manifest.json')).json();
 vfs=new mj.MjVFS();
 for(const [name,expected] of Object.entries(manifest.files)){
  const response=await fetch('./model/'+name);if(!response.ok)throw Error('Missing official model asset');
  const bytes=await response.arrayBuffer();
  const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(sha!==expected.sha256||bytes.byteLength!==expected.bytes)throw Error('Model asset hash mismatch');
  const path='/'+name,directory=path.slice(0,path.lastIndexOf('/'))||'/';
  mj.FS.mkdirTree(directory);mj.FS.writeFile(path,new Uint8Array(bytes),{canOwn:true});
 }
 model=mj.MjModel.from_xml_path('/scene_walk.xml',vfs);data=new mj.MjData(model);
 for(const name of Object.keys(manifest.files))mj.FS.unlink('/'+name);
 const key=mj.mj_name2id(model,mj.mjtObj.mjOBJ_KEY.value,'STAND');if(key<0)throw Error('Missing official STAND keyframe');
 mj.mj_resetDataKeyframe(model,data,key);mj.mj_forward(model,data);
 const initial=Array.from(data.qpos),mass=Array.from(model.body_mass),inertia=Array.from(model.body_inertia);
 const early=[];for(let i=0;i<8;i++){mj.mj_step(model,data);early.push(Array.from(data.qpos));}
 mj.mj_resetDataKeyframe(model,data,key);mj.mj_forward(model,data);
 const loadMs=performance.now()-started,stepStart=performance.now();
 for(let i=0;i<1000;i++){mj.mj_step(model,data);if(!finite(data.qpos)||!finite(data.qvel))throw Error('Non-finite real physics');}
 const elapsed=(performance.now()-stepStart)/1000;
 let bamMath=null;
 if(manifest.bam_reference){
  const reference=await (await fetch('./bam-reference.json')).json(),errors={vin:0,duty:0,control:0,motor_torque:0,frictionloss:0,damping:0};
  for(const row of reference.cases){const actual=bamM6Step(reference.parameters,row.input);for(const key of Object.keys(errors)){const a=Array.isArray(actual[key])?actual[key]:[actual[key]],b=Array.isArray(row.expected[key])?row.expected[key]:[row.expected[key]];for(let i=0;i<a.length;i++)errors[key]=Math.max(errors[key],Math.abs(a[i]-b[i]));}}
  if(Object.values(errors).some(error=>!Number.isFinite(error)||error>1e-10))throw Error('Browser BAM math parity failed');
  bamMath={cases:reference.cases.length,max_abs_errors:errors,full_closed_loop_verified:false};
 }
 const result={status:'passed',scope:manifest.scope,source_commit:manifest.source_commit,mujoco:mj.mj_versionString(),
  device:'CPU WebAssembly',worker:true,crossOriginIsolated:self.crossOriginIsolated,sharedArrayBufferRequired:false,
  model_files:Object.keys(manifest.files).length,model_bytes:Object.values(manifest.files).reduce((n,f)=>n+f.bytes,0),
  nq:model.nq,nv:model.nv,nu:model.nu,body_mass_kg:mass,body_inertia_kg_m2:inertia,total_mass_kg:mass.reduce((a,b)=>a+b,0),
  physics_timestep_s:model.opt.timestep,initial_qpos:initial,early_qpos:early,final_qpos:Array.from(data.qpos),
  simulated_seconds:data.time,steps:1000,physics_steps_per_second:1000/elapsed,physics_wall_seconds:elapsed,load_ms:loadMs,
  finite:true,qpos_delta_l2:Math.hypot(...Array.from(data.qpos,(v,i)=>v-initial[i])),bam_math:bamMath,ppo_verified:false,bam_verified:false,android_tested:false};
 data.delete();data=null;model.delete();model=null;vfs.delete();vfs=null;
 if(manifest.bam_bridge){postMessage({type:'progress',stage:'bam-bridge'});result.bam_bridge=await probeBridge(mj);}
 if(manifest.ppo_smoke){result.ppo_probe=await probePPO(mj);result.ppo_verified=result.ppo_probe.status==='passed';result.full_official_environment_verified=false;}
 postMessage(result);
 }
}catch(error){postMessage({status:'failed',error:String(error),ppo_verified:false,bam_verified:false});}
finally{data?.delete();model?.delete();vfs?.delete();}
