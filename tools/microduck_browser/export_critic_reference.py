"""Actual selected upstream critic observation and normalizer function fixtures (CPU)."""
import os,sys,json,hashlib,inspect,subprocess,importlib.metadata
from pathlib import Path
from types import SimpleNamespace as NS
ROOT=Path(__file__).resolve().parents[2];sys.path.insert(0,str(ROOT));os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',MPLCONFIGDIR=str(ROOT/'.microduck/cache/matplotlib'))
import torch,numpy as np,mujoco
from microduck_service.common import validate_config,SOURCE_COMMIT
from microduck_service.engine import configs
from mjlab.sensor.terrain_height_sensor import TerrainHeightSensor
from rsl_rl.modules import EmpiricalNormalization

def main():
 torch.set_num_threads(1);assert torch.version.cuda is None
 assert importlib.metadata.version('mjlab')=='1.3.0'
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT/'.microduck-validation/microduck_rl',text=True).strip()==SOURCE_COMMIT
 cfg,_=configs(validate_config({}));terms=cfg.observations['critic'].terms
 names=['base_lin_vel','foot_height','foot_air_time','foot_contact','foot_contact_forces'];provenance={n:{'function':terms[n].func.__module__+'.'+terms[n].func.__name__,'sourceHash':hashlib.sha256(Path(inspect.getsourcefile(terms[n].func)).read_bytes()).hexdigest()} for n in names}
 def expected(s):
  terrain=object.__new__(TerrainHeightSensor);terrain._cache_valid=True;terrain._cached_data=NS(heights=torch.tensor([s['heights']],dtype=torch.float64))
  scene={'robot':NS(data=NS(root_link_lin_vel_b=torch.tensor([s['linear']],dtype=torch.float64))),'foot_height_scan':terrain,'feet_ground_contact':NS(data=NS(current_air_time=torch.tensor([s['air']],dtype=torch.float64),found=torch.tensor([s['found']],dtype=torch.float64),force=torch.tensor([s['force']],dtype=torch.float64)))}
  e=NS(scene=scene);out=[]
  for n in names: out+=terms[n].func(e,**terms[n].params).flatten().tolist()
  return out
 rng=np.random.default_rng(2001);cases=[]
 for k in range(64):
  s={'linear':rng.normal(size=3).tolist(),'heights':rng.uniform(-.01,.3,2).tolist(),'air':rng.uniform(0,.5,2).tolist(),'found':rng.integers(0,4,2).tolist(),'force':rng.normal(0,10,(2,3)).tolist()};s['expected']=expected(s);cases.append(s)
 # Sanitizing wrappers are verified on same-input numerical fixtures; no fake robot metrics.
 special={'linear':[0,0,0],'heights':[float('nan'),float('inf')],'air':[float('-inf'),.2],'found':[0,1],'force':[[float('nan'),float('inf'),float('-inf')],[-10,0,10]]};special['expected']=expected(special)
 # JSON nonfinite inputs use explicit labels, decoded only by fixture tests.
 for key in ['heights','air']:special[key]=[x if np.isfinite(x) else str(x) for x in special[key]]
 special['force']=[[x if np.isfinite(x) else str(x) for x in row] for row in special['force']]
 norm=EmpiricalNormalization(5).double();normalization=[]
 for k in range(64):
  x=torch.tensor(rng.normal(size=(1,5)),dtype=torch.float64);norm.update(x);normalization.append({'input':x[0].tolist(),'expected':norm(x)[0].tolist()})
 out=ROOT/'tests/fixtures/microduck-critic-reference.json';out.write_text(json.dumps({'scope':'Actual source same-input numeric fixtures; not gait data','sourceCommit':SOURCE_COMMIT,'provenance':provenance,'officialTermOrder':list(terms),'adapterOrder':['actor65','base_lin_vel3','foot_height2','foot_air_time2','foot_contact2','signed_log_force6'],'dimension':80,'cases':cases,'sanitization':special,'normalization':normalization},indent=2)+'\n');print('Exported actual upstream critic blocks/normalization fixtures')
if __name__=='__main__':main()
