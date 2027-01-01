"""CPU-only diagnostic. Constant HOME targets are fixtures, never a gait/policy."""
import os,sys,json,hashlib,inspect,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT))
CACHE=ROOT/'.microduck/cache'
os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MPLCONFIGDIR=str(CACHE/'matplotlib'),XDG_CACHE_HOME=str(CACHE),WARP_CACHE_PATH=str(CACHE/'warp'))
import numpy as np
import torch,mujoco
import mjlab.tasks
from mjlab.envs import ManagerBasedRlEnv
from microduck_service.common import validate_config,SOURCE_COMMIT
from microduck_service.engine import configs
from mjlab_microduck import bam_servos,layout
from mjlab_microduck.actuator.friction_dr_bam import FrictionDRBamActuator
from mjlab_microduck.robot.microduck_constants import METAL_GEAR_PER_JOINT_MOTORS

def main():
 torch.set_num_threads(1);assert torch.version.cuda is None
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT/'.microduck-validation/microduck_rl',text=True).strip()==SOURCE_COMMIT
 ref=json.loads((ROOT/'assets/microduck-browser/contract.json').read_text());path=ROOT/'.microduck-validation/browser/bridge/bam-model.mjb'
 assert hashlib.sha256(path.read_bytes()).hexdigest()==ref['binary_sha256']
 sensors=[];m=mujoco.MjModel.from_binary_path(str(path))
 for i in range(m.nsensor):
  if m.sensor_type[i]==mujoco.mjtSensor.mjSENS_CONTACT:sensors.append({'id':i,'name':mujoco.mj_id2name(m,mujoco.mjtObj.mjOBJ_SENSOR,i),'address':int(m.sensor_adr[i]),'dimension':int(m.sensor_dim[i]),'object_id':int(m.sensor_objid[i]),'parameters':m.sensor_intprm[i].tolist()})
 sites=[mujoco.mj_name2id(m,mujoco.mjtObj.mjOBJ_SITE,'robot/'+name) for name in ['left_foot','right_foot']];assert min(sites)>=0
 carrier,models,_=bam_servos.resolve_joint_models(layout.JOINT_NAMES,'xl330','m6',METAL_GEAR_PER_JOINT_MOTORS)
 bam_servos.vectorize_parameters(carrier,models,lambda value:torch.tensor(value,dtype=torch.float64))
 actuator=object.__new__(FrictionDRBamActuator);actuator._bam_model=carrier;actuator._joint_models=models;actuator.friction_scale=torch.ones((1,1),dtype=torch.float64)
 qadr=ref['qpos_addresses'];dadr=ref['dof_addresses'];dt=m.opt.timestep;traces=[]
 def tilt(q):return float(np.arccos(np.clip(1-2*(q[4]**2+q[5]**2),-1,1)))
 def sample(model,data):
  velocities=[]
  for site in sites:
   vel=np.zeros(6);mujoco.mj_objectVelocity(model,data,mujoco.mjtObj.mjOBJ_SITE,site,vel,0);velocities.append(vel[3:].tolist())
  return {'qpos':data.qpos.tolist(),'qvel':data.qvel.tolist(),'sensors':data.sensordata.tolist(),'ncon':int(data.ncon),'tilt':tilt(data.qpos),'foot_velocities':velocities}
 for forward in [False,True]:
  model=mujoco.MjModel.from_binary_path(str(path));data=mujoco.MjData(model);data.qpos[:]=ref['initial_qpos'];data.qvel[:]=ref['initial_qvel'];model.dof_frictionloss[dadr]=0;model.dof_damping[dadr]=0;mujoco.mj_forward(model,data);previous=np.zeros(15);rows=[];first=None
  for k in range(600):
   friction_force=np.zeros(model.nv)
   for i in range(data.nefc):
    if data.efc_type[i]==mujoco.mjtConstraint.mjCNSTR_FRICTION_DOF:friction_force[data.efc_id[i]]+=data.efc_force[i]
   vel=torch.tensor(data.qvel[dadr].copy());external=-data.qfrc_bias[dadr]+data.qfrc_constraint[dadr]-friction_force[dadr]
   act=carrier.actuator;act.vin=max(ref['parameters']['vin_min'],ref['vin']-ref['drop_gain']*np.abs(previous).sum());act.kp=ref['parameters']['kp']
   voltage=act.compute_control(torch.tensor(ref['target']),torch.tensor(data.qpos[qadr].copy()),vel,dt);torque=act.compute_torque(voltage,True,torch.tensor(data.qpos[qadr].copy()),vel)
   coeff=torch.exp(-torch.pow(torch.abs(vel)/carrier.dtheta_stribeck.value,carrier.alpha.value));friction=actuator._compute_friction_budget(torch.tensor(data.qfrc_actuator[dadr].copy()).unsqueeze(0),torch.tensor(external).unsqueeze(0),coeff.unsqueeze(0))[0]
   model.dof_frictionloss[dadr]=friction.numpy();model.dof_damping[dadr]=carrier.friction_viscous.value.numpy();data.ctrl[ref['actuator_ids']]=torque.numpy();previous=torque.numpy().copy();mujoco.mj_step(model,data)
   if k%4==3:
    row=sample(model,data);row['seconds']=(k+1)*dt;rows.append(row)
    if first is None and row['tilt']>ref['smoke_contract']['fell_over_angle']:first=row['seconds']
    if forward:mujoco.mj_forward(model,data)
  traces.append({'mode':'forward_at_control_boundary' if forward else 'legacy_no_boundary_forward','firstFallSeconds':first,'rows':rows})
 # Actual official CPU env, reduced adapter configuration. No rewards/resets are used as a controller.
 cfg,_=configs(validate_config({}));cfg.terminations={};env=ManagerBasedRlEnv(cfg,device='cpu');official=[]
 try:
  env.reset(seed=1)
  for k in range(150):
   env.step(torch.zeros((1,15),device='cpu'));q=env.sim.data.qpos[0].cpu().numpy();official.append({'seconds':(k+1)*env.step_dt,'qpos':q.tolist(),'tilt':tilt(q),'feet_found':env.scene['feet_ground_contact'].data.found[0].cpu().tolist(),'air_time':env.scene['feet_ground_contact'].data.current_air_time[0].cpu().tolist()})
 finally:env.close()
 out=ROOT/'.microduck-validation/browser/contact-diagnostic.json';out.write_text(json.dumps({'scope':'Constant HOME physical diagnosis, no learned policy; official CPU diagnostic has termination reset disabled','source_commit':SOURCE_COMMIT,'model_sha256':ref['binary_sha256'],'sensors':sensors,'site_ids':sites,'traces':traces,'official_cpu':official},indent=2)+'\n')
 print(json.dumps({'file':str(out),'traces':[{k:v for k,v in x.items() if k!='rows'} for x in traces],'officialFirstFall':next((x['seconds'] for x in official if x['tilt']>ref['smoke_contract']['fell_over_angle']),None),'officialFinal':official[-1]},indent=2))
if __name__=='__main__':main()
