"""Actual four upstream reward functions: same-input oracle and native body-field mapping."""
import os,sys,json,inspect,hashlib,subprocess,importlib.metadata,argparse
from pathlib import Path
from types import SimpleNamespace as NS
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT));os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',MPLCONFIGDIR=str(ROOT/'.microduck/cache/matplotlib'))
import torch,numpy as np,mujoco
import mjlab.tasks
from microduck_service.common import SOURCE_COMMIT,validate_config
from microduck_service.engine import configs
from mjlab.utils.lab_api.math import quat_apply_inverse

def main():
 parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--metadata-only',action='store_true');args=parser.parse_args();torch.set_num_threads(1);assert torch.version.cuda is None and importlib.metadata.version('mjlab')=='1.3.0'
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT/'.microduck-validation/microduck_rl',text=True).strip()==SOURCE_COMMIT
 ref=json.loads((ROOT/'assets/microduck-browser/contract.json').read_text());binary=ROOT/'.microduck-validation/browser/bridge/bam-model.mjb';assert hashlib.sha256(binary.read_bytes()).hexdigest()==ref['binary_sha256'];model=mujoco.MjModel.from_binary_path(str(binary));cfg,_=configs(validate_config({}));root=int(model.body_rootid[model.jnt_bodyid[ref['joint_ids'][0]]]);upright_name=cfg.rewards['upright'].params['asset_cfg'].body_names[0];upright_id=mujoco.mj_name2id(model,mujoco.mjtObj.mjOBJ_BODY,'robot/'+upright_name);assert upright_id>=0
 gravity=(model.opt.gravity/np.linalg.norm(model.opt.gravity)).tolist();terms={};names=['track_linear_velocity','track_angular_velocity','upright','action_rate_l2']
 for name in names:
  t=cfg.rewards[name];terms[name]={'weight':t.weight,'std':t.params.get('std'),'function':t.func.__module__+'.'+t.func.__name__,'source_sha256':hashlib.sha256(Path(inspect.getsourcefile(t.func)).read_bytes()).hexdigest()}
 p={'source_commit':SOURCE_COMMIT,'mjlab_version':'1.3.0','model_sha256':ref['binary_sha256'],'root_body_id':root,'root_body_name':mujoco.mj_id2name(model,mujoco.mjtObj.mjOBJ_BODY,root),'upright_body_id':upright_id,'upright_body_name':'robot/'+upright_name,'gravity_world':gravity,'input_timing':'native pre-integration derived fields after final physics substep, before control-boundary forward','terms':terms,'ppo_ratio_gradient':'consistent derivative of exp(clamp(logRatio,-30,30)); separate browser algorithm, not rsl_rl equivalence'}
 (ROOT/'assets/microduck-browser/base-profile.json').write_text(json.dumps(p,indent=2)+'\n')
 if args.metadata_only:return
 def expected(row):
  q=torch.tensor([row['quaternion']],dtype=torch.float64);entity=NS(data=NS(root_link_lin_vel_b=torch.tensor([row['linear_b']],dtype=torch.float64),root_link_ang_vel_b=torch.tensor([row['angular_b']],dtype=torch.float64),root_link_quat_w=q,body_link_quat_w=q.unsqueeze(1),gravity_vec_w=torch.tensor([gravity],dtype=torch.float64)))
  env=NS(scene={'robot':entity},command_manager=NS(get_command=lambda _:torch.tensor([row['command']],dtype=torch.float64)),action_manager=NS(action=torch.tensor([row['action']],dtype=torch.float64),prev_action=torch.tensor([row['previous_action']],dtype=torch.float64)))
  out={}
  for name in names:
   t=cfg.rewards[name];fn=t.func(t,env) if inspect.isclass(t.func) else t.func;params={k:v for k,v in t.params.items() if k!='asset_cfg'}
   if name!='action_rate_l2':params['asset_cfg']=NS(name='robot',body_ids=[0])
   out[name]=float(fn(env,**params)[0])
  return out
 rng=np.random.default_rng(1601);cases=[]
 for _ in range(128):
  q=rng.normal(size=4);q/=np.linalg.norm(q);row={'quaternion':q.tolist(),'linear_b':rng.normal(size=3).tolist(),'angular_b':rng.normal(size=3).tolist(),'command':[.1,0,0],'action':rng.normal(size=15).tolist(),'previous_action':rng.normal(size=15).tolist()};row['expected']=expected(row);cases.append(row)
 data=mujoco.MjData(model);physical=[];trajectory=json.loads((ROOT/'docs/microduck/evidence/phase-14/native-contact-diagnostic.json').read_text())['traces'][0]['rows']
 for k in [0,24,49,74,99,124,139,149]:
  data.qpos[:]=trajectory[k]['qpos'];data.qvel[:]=trajectory[k]['qvel'];mujoco.mj_forward(model,data);vel=np.zeros(6);mujoco.mj_objectVelocity(model,data,mujoco.mjtObj.mjOBJ_XBODY,root,vel,0);q=torch.tensor(data.xquat[root:root+1],dtype=torch.float64);lin=quat_apply_inverse(q,torch.tensor(vel[3:][None],dtype=torch.float64))[0].tolist();ang=quat_apply_inverse(q,torch.tensor(vel[:3][None],dtype=torch.float64))[0].tolist();row={'qpos':data.qpos.tolist(),'qvel':data.qvel.tolist(),'quaternion':data.xquat[upright_id].tolist(),'linear_b':lin,'angular_b':ang,'command':[.1,0,0],'action':[.01]*15,'previous_action':[0.0]*15};row['expected']=expected(row);physical.append(row)
 (ROOT/'tests/fixtures/microduck-base-reference.json').write_text(json.dumps({'scope':'Source CPU function and body-field fixtures, not learned walking','parameters':p,'cases':cases,'physical':physical},indent=2)+'\n');print('Exported four actual source rewards,128 cases,8 physical states')
if __name__=='__main__':main()
