"""Read actual contact mapping/rewards and generate upstream CPU golden fixtures."""
import os,sys,json,inspect,hashlib,subprocess,importlib.metadata,argparse
from pathlib import Path
from types import SimpleNamespace as NS
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT));os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',MPLCONFIGDIR=str(ROOT/'.microduck/cache/matplotlib'),XDG_CACHE_HOME=str(ROOT/'.microduck/cache'))
import torch,numpy as np,mujoco
import mjlab.tasks
from microduck_service.common import SOURCE_COMMIT,validate_config
from microduck_service.engine import configs
from mjlab.sensor.contact_sensor import ContactSensor,_AirTimeState

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--metadata-only',action='store_true');args=parser.parse_args()
 assert torch.version.cuda is None;assert importlib.metadata.version('mjlab')=='1.3.0';torch.set_num_threads(1)
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT/'.microduck-validation/microduck_rl',text=True).strip()==SOURCE_COMMIT
 ref=json.loads((ROOT/'assets/microduck-browser/contract.json').read_text());assert hashlib.sha256((ROOT/'.microduck-validation/browser/bridge/bam-model.mjb').read_bytes()).hexdigest()==ref['binary_sha256'];model=mujoco.MjModel.from_binary_path(str(ROOT/'.microduck-validation/browser/bridge/bam-model.mjb'));cfg,_=configs(validate_config({}));terms={}
 for name in ['air_time','foot_slip','self_collisions']:
  t=cfg.rewards[name];parameters={k:v for k,v in t.params.items() if k!='asset_cfg'}
  terms[name]={'weight':t.weight,'parameters':parameters,'function':t.func.__module__+'.'+t.func.__name__,'source_sha256':hashlib.sha256(Path(inspect.getsourcefile(t.func)).read_bytes()).hexdigest(),'units_raw':{'air_time':'count of feet in air-time window','foot_slip':'(m/s)^2','self_collisions':'found contact count'}[name]}
 def sensor(name):
  i=mujoco.mj_name2id(model,mujoco.mjtObj.mjOBJ_SENSOR,name);assert i>=0 and model.sensor_type[i]==mujoco.mjtSensor.mjSENS_CONTACT
  return {'id':i,'name':name,'address':int(model.sensor_adr[i]),'dimension':int(model.sensor_dim[i]),'parameters':model.sensor_intprm[i].tolist()}
 names=list(cfg.rewards['foot_slip'].params['asset_cfg'].site_names);assert names==['left_foot','right_foot'];sites=[mujoco.mj_name2id(model,mujoco.mjtObj.mjOBJ_SITE,'robot/'+n) for n in names];assert min(sites)>=0
 p={'source_commit':SOURCE_COMMIT,'mjlab_version':'1.3.0','model_sha256':ref['binary_sha256'],'site_names':names,'site_ids':sites,'found':[sensor('feet_ground_contact_'+n+'_collision_found') for n in names],'force':[sensor('feet_ground_contact_'+n+'_collision_force') for n in names],'self_found':sensor('self_collision_trunk_base_found'),'physics_timestep':model.opt.timestep,'terms':terms,'air_tracking_source_sha256':hashlib.sha256(Path(inspect.getsourcefile(ContactSensor)).read_bytes()).hexdigest(),'air_clock':'float32 physics clock and float32 state, matching mjlab CPU source','forward_after_control':True}
 (ROOT/'assets/microduck-browser/contact-profile.json').write_text(json.dumps(p,indent=2)+'\n')
 if args.metadata_only:return
 def evaluate(found,air,vel,collision,command):
  f=torch.tensor([found],dtype=torch.float64);scene={'feet_ground_contact':NS(data=NS(found=f,current_air_time=torch.tensor([air],dtype=torch.float64))),'self_collision':NS(data=NS(found=torch.tensor([[collision]],dtype=torch.float64),force_history=None)),'robot':NS(data=NS(site_lin_vel_w=torch.tensor([vel],dtype=torch.float64)))}
  e=NS(scene=scene,command_manager=NS(get_command=lambda _:torch.tensor([command],dtype=torch.float64)),extras={'log':{}})
  result={}
  for n in terms:
   params=dict(terms[n]['parameters'])
   if n=='foot_slip':params['asset_cfg']=NS(name='robot',site_ids=[0,1])
   result[n]=float(cfg.rewards[n].func(e,**params)[0])
  return result
 rng=np.random.default_rng(1401);cases=[]
 for k in range(128):
  f=rng.integers(0,5,2).tolist();a=rng.uniform(0,.5,2).tolist();v=rng.normal(0,.3,(2,3)).tolist();c=int(rng.integers(0,8));cmd=[.1,0,0] if k%3 else [0,0,0]
  if k<8:a=[0,.125,.1250001,.2999999,.3,.3000001,.2,.5][k:k+1]*2
  cases.append({'found':f,'air':a,'velocities':v,'selfFound':c,'command':cmd,'expected':evaluate(f,a,v,c,cmd)})
 s=object.__new__(ContactSensor);s.cfg=NS(fields=('found','force'));zero=lambda:torch.zeros((1,2));s._air_time_state=_AirTimeState(current_air_time=zero(),last_air_time=zero(),current_contact_time=zero(),last_contact_time=zero(),last_time=torch.zeros(1));s._data=NS(time=torch.zeros(1));sequence=[]
 for k in range(600):
  found=[int((k//37)%2),int((k//53)%2)];s._data.time+=model.opt.timestep;s._extract_sensor_data=lambda: NS(found=torch.tensor([found]));s._update_air_time_tracking();state=s._air_time_state
  sequence.append({'found':found,'time':float(s._data.time[0]),'air':state.current_air_time[0].tolist(),'contact':state.current_contact_time[0].tolist()})
 diagnostic=json.loads((ROOT/'.microduck-validation/browser/contact-diagnostic.json').read_text());data=mujoco.MjData(model);physical=[]
 for k in [0,24,49,74,99,124,139,149]:
  row=diagnostic['traces'][0]['rows'][k];data.qpos[:]=row['qpos'];data.qvel[:]=row['qvel'];mujoco.mj_forward(model,data);vel=[]
  for site in sites:
   value=np.zeros(6);mujoco.mj_objectVelocity(model,data,mujoco.mjtObj.mjOBJ_SITE,site,value,0);vel.append(value[3:].tolist())
  found=[float(data.sensordata[x['address']]) for x in p['found']];collision=float(data.sensordata[p['self_found']['address']]);physical.append({'qpos':data.qpos.tolist(),'qvel':data.qvel.tolist(),'found':found,'force':[data.sensordata[x['address']:x['address']+3].tolist() for x in p['force']],'selfFound':collision,'velocities':vel,'expected':evaluate(found,[.2,.2],vel,collision,[.1,0,0])})
 (ROOT/'assets/microduck-browser/contact-profile.json').write_text(json.dumps(p,indent=2)+'\n');(ROOT/'tests/fixtures/microduck-contact-reference.json').write_text(json.dumps({'scope':'Numerical reference fixtures, not learned walking','parameters':p,'cases':cases,'sequence':sequence,'physical':physical},indent=2)+'\n');print('Exported 3 source terms,128 cases,600 sensor updates,8 physical states')
if __name__=='__main__':main()
