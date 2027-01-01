"""CPU source oracle for the selected flat terrain-height sensor and two rewards."""
import os,sys,json,hashlib,inspect,subprocess,argparse,importlib.metadata
from pathlib import Path
from types import SimpleNamespace as NS
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT));CACHE=ROOT/'.microduck/cache'
os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MPLCONFIGDIR=str(CACHE/'matplotlib'),XDG_CACHE_HOME=str(CACHE),WARP_CACHE_PATH=str(CACHE/'warp'))
import torch,numpy as np,mujoco
import mjlab.tasks
from mjlab.envs import ManagerBasedRlEnv
from mjlab.sensor.terrain_height_sensor import TerrainHeightSensor
from mjlab.sensor.raycast_sensor import RayCastSensor
from mjlab.sensor.contact_sensor import ContactSensor
from microduck_service.common import SOURCE_COMMIT,validate_config
from microduck_service.engine import configs

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--metadata-only',action='store_true');args=parser.parse_args()
 assert torch.version.cuda is None and importlib.metadata.version('mjlab')=='1.3.0';torch.set_num_threads(1)
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT/'.microduck-validation/microduck_rl',text=True).strip()==SOURCE_COMMIT
 ref=json.loads((ROOT/'assets/microduck-browser/contract.json').read_text());binary=ROOT/'.microduck-validation/browser/bridge/bam-model.mjb';assert hashlib.sha256(binary.read_bytes()).hexdigest()==ref['binary_sha256']
 model=mujoco.MjModel.from_binary_path(str(binary));cfg,_=configs(validate_config({}));sensor_cfg=next(s for s in cfg.scene.sensors if s.name=='foot_height_scan');offsets,directions=sensor_cfg.pattern.generate_rays(model,'cpu');sites=[mujoco.mj_name2id(model,mujoco.mjtObj.mjOBJ_SITE,'robot/'+f.name) for f in sensor_cfg.frame]
 selected=np.flatnonzero(np.isin(model.geom_group,sensor_cfg.include_geom_groups)).tolist();assert len(selected)==1 and model.geom_type[selected[0]]==mujoco.mjtGeom.mjGEOM_PLANE
 assert sensor_cfg.ray_alignment=='yaw' and sensor_cfg.reduction=='min' and sensor_cfg.exclude_parent_body and min(sites)>=0
 terms={}
 for name in ['foot_clearance','foot_swing_height']:
  t=cfg.rewards[name];terms[name]={'weight':t.weight,'parameters':{k:v for k,v in t.params.items() if k!='asset_cfg'},'function':t.func.__module__+'.'+t.func.__name__,'source_sha256':hashlib.sha256(Path(inspect.getsourcefile(t.func)).read_bytes()).hexdigest(),'units_raw':'m^2/s' if name=='foot_clearance' else 'dimensionless squared relative landing-height error'}
 p={'source_commit':SOURCE_COMMIT,'mjlab_version':'1.3.0','model_sha256':ref['binary_sha256'],'site_ids':sites,'site_names':[f.name for f in sensor_cfg.frame],'offsets':offsets.tolist(),'directions':directions.tolist(),'geom_groups':list(sensor_cfg.include_geom_groups),'included_geom_ids':selected,'plane_geom_id':selected[0],'max_distance':sensor_cfg.max_distance,'alignment':sensor_cfg.ray_alignment,'reduction':sensor_cfg.reduction,'exclude_parent_body':True,'control_dt':cfg.decimation*model.opt.timestep,'height_timing':'reset and after control-boundary forward; rewards use previous sense result','terrain_scope':'Only the pinned single upward horizontal plane in included group; reject other geometry','sensor_source_sha256':hashlib.sha256(Path(inspect.getsourcefile(TerrainHeightSensor)).read_bytes()).hexdigest(),'ray_source_sha256':hashlib.sha256(Path(inspect.getsourcefile(RayCastSensor)).read_bytes()).hexdigest(),'native_swing_reset_hook':hasattr(cfg.rewards['foot_swing_height'].func,'reset'),'peak_reset_on_environment_reset':True,'landing_tolerance':inspect.signature(ContactSensor.compute_first_contact).parameters['abs_tol'].default,'terms':terms}
 (ROOT/'assets/microduck-browser/height-profile.json').write_text(json.dumps(p,indent=2)+'\n')
 if args.metadata_only:return
 # Same upstream class, supplied numeric sensor data. These fixtures are not training trajectories.
 height=object.__new__(TerrainHeightSensor);height._num_frames=2
 h=torch.zeros((1,2),dtype=torch.float32);height._cache_valid=True;height._cached_data=NS(heights=h)
 contact=NS(data=NS(found=torch.zeros((1,2))),compute_first_contact=lambda dt:torch.zeros((1,2),dtype=torch.bool))
 scene={'foot_height_scan':height,'feet_ground_contact':contact,'robot':NS(data=NS(site_lin_vel_w=torch.zeros((1,2,3),dtype=torch.float64)))}
 command=torch.tensor([[.1,0,0]],dtype=torch.float32);env=NS(scene=scene,num_envs=1,device='cpu',step_dt=p['control_dt'],command_manager=NS(get_command=lambda _:command),extras={'log':{}})
 swing=cfg.rewards['foot_swing_height'].func(cfg.rewards['foot_swing_height'],env);rng=np.random.default_rng(1501);cases=[]
 for i in range(192):
  heights=rng.uniform(0,.09,2).astype(np.float32);found=rng.integers(0,4,2);first=np.array([i%7==0,i%11==0]);vel=rng.normal(0,.4,(2,3));command[:]=torch.tensor([[.1,0,0] if i%5 else [0,0,0]])
  height._cached_data=NS(heights=torch.tensor([heights],dtype=torch.float32));contact.data.found=torch.tensor([found]);contact.compute_first_contact=lambda dt:torch.tensor([first]);scene['robot'].data.site_lin_vel_w=torch.tensor([vel],dtype=torch.float64)
  a=cfg.rewards['foot_clearance'];params={k:v for k,v in a.params.items() if k!='asset_cfg'};params['asset_cfg']=NS(name='robot',site_ids=[0,1]);clear=float(a.func(env,**params)[0]);cost=float(swing(env,**terms['foot_swing_height']['parameters'])[0])
  cases.append({'heights':heights.tolist(),'found':found.tolist(),'firstContact':first.tolist(),'velocities':vel.tolist(),'command':command[0].tolist(),'expected':{'foot_clearance':clear,'foot_swing_height':cost},'peaksAfter':swing.peak_heights[0].tolist()})
 # Actual Warp CPU terrain rays, with real model poses including high/underground misses.
 physical=[];native_cfg,_=configs(validate_config({}));native=ManagerBasedRlEnv(native_cfg,device='cpu')
 try:
  native.reset(seed=1);base=np.array(ref['initial_qpos']);trajectory=json.loads((ROOT/'docs/microduck/evidence/phase-14/native-contact-diagnostic.json').read_text())['traces'][0]['rows']
  states=[np.array(trajectory[k]['qpos']) for k in [0,24,49,74,99,124,139,149]]
  for z in [-.4,.15,.6,1.5]:
   q=base.copy();q[2]=z;states.append(q)
  for q in states:
   q=np.asarray(q,dtype=np.float32);native.sim.data.qpos[0]=torch.tensor(q);native.sim.data.qvel.zero_();native.sim.forward();native.scene.update(dt=native.physics_dt);native.sim.sense();data=native.scene['foot_height_scan'].data
   physical.append({'qpos':q.tolist(),'qvel':[0.0]*model.nv,'heights':data.heights[0].cpu().tolist(),'distances':data.distances[0].cpu().tolist(),'frame_positions':data.frame_pos_w[0].cpu().tolist()})
 finally:native.close()
 (ROOT/'tests/fixtures/microduck-height-reference.json').write_text(json.dumps({'scope':'Upstream CPU numeric fixtures, not learned walking','parameters':p,'sequence':cases,'physical':physical},indent=2)+'\n');print('Exported 2 rewards /192 sequential cases /12 actual CPU ray states; rays per foot:',len(p['offsets']))
if __name__=='__main__':main()
