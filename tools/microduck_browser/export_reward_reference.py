"""Export actual selected reward parameters/mapping and CPU source-function golden cases."""
import argparse,copy,hashlib,inspect,json,os,subprocess,sys
from pathlib import Path
from types import SimpleNamespace
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
CACHE=ROOT/'.microduck/cache';CACHE.mkdir(parents=True,exist_ok=True)
os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MPLCONFIGDIR=str(CACHE/'matplotlib'),XDG_CACHE_HOME=str(CACHE),WARP_CACHE_PATH=str(CACHE/'warp'))
NAMES=('pose','body_ang_vel','dof_pos_limits','mouth_tracking','head_pose_tracking','angular_momentum')

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,default=ROOT/'assets/microduck-browser/reward-profile.json')
    parser.add_argument('--reference',type=Path,default=ROOT/'.microduck-validation/browser/reward-reference.json')
    args=parser.parse_args()
    import importlib.metadata
    import numpy as np
    import torch,mujoco
    from mjlab.envs import ManagerBasedRlEnv
    from microduck_service.common import SOURCE_COMMIT,validate_config
    from microduck_service.engine import configs
    from mjlab_microduck import layout
    torch.set_num_threads(1);assert torch.version.cuda is None
    assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT/'.microduck-validation/microduck_rl',text=True).strip()==SOURCE_COMMIT
    cfg,_=configs(validate_config({}));env=ManagerBasedRlEnv(cfg,device='cpu')
    try:
        env.reset(seed=1);robot=env.scene['robot'];joint_names=list(robot.joint_names)
        ref=json.loads((ROOT/'assets/microduck-browser/contract.json').read_text())
        assert joint_names==ref['parameters']['joints'] and len(joint_names)==15
        assert not any(n.startswith('passive_') for n in joint_names)
        indices={};params={};functions={}
        for name in NAMES:
            term=cfg.rewards[name];p=copy.deepcopy(term.params)
            if 'asset_cfg' in p:
                p['asset_cfg'].resolve(env.scene)
                ids=p['asset_cfg'].joint_ids if name!='body_ang_vel' else p['asset_cfg'].body_ids
                indices[name]=list(range(len(joint_names)))[ids] if isinstance(ids,slice) else [int(i) for i in ids]
            params[name]=p
            functions[name]=term.func(term,env) if inspect.isclass(term.func) else term.func
        head_ids,head_names=robot.find_joints_by_actuator_names(cfg.rewards['head_pose_tracking'].func.__globals__['_NECK_JOINT_PATTERNS'])
        mouth_id=joint_names.index(layout.MOUTH_NAME)
        trunk_name=robot.body_names[indices['body_ang_vel'][0]]
        trunk_id=mujoco.mj_name2id(env.sim.mj_model,mujoco.mjtObj.mjOBJ_BODY,'robot/'+trunk_name)
        posture=functions['pose']
        sensor_name=cfg.rewards['angular_momentum'].params['sensor_name']
        sensor_id=mujoco.mj_name2id(env.sim.mj_model,mujoco.mjtObj.mjOBJ_SENSOR,sensor_name)
        assert sensor_id>=0 and int(env.sim.mj_model.sensor_dim[sensor_id])==3
        extra={
            'source_commit':SOURCE_COMMIT,'mjlab_version':importlib.metadata.version('mjlab'),
            'model_sha256':ref['binary_sha256'],'joint_names':joint_names,
            'home':robot.data.default_joint_pos[0].cpu().tolist(),
            'soft_limits':robot.data.soft_joint_pos_limits[0].cpu().tolist(),
            'pose_joint_indices':indices['pose'],'limit_joint_indices':indices['dof_pos_limits'],
            'head_joint_indices':[int(i) for i in head_ids],'mouth_joint_index':mouth_id,
            'angular_momentum_sensor':{'id':int(sensor_id),'name':sensor_name,'address':int(env.sim.mj_model.sensor_adr[sensor_id]),'dimension':3},
            'trunk_body_id':int(trunk_id),'trunk_body_name':'robot/'+trunk_name,
            'passive_backlash':False,'body_angular_velocity_source':'MuJoCo data.cvel world angular component; one physics-substep lag as native reward manager',
            'pose_variances':{name:(getattr(posture,'std_'+name)**2).cpu().tolist() for name in ['standing','walking','running']},
            'walking_threshold':params['pose']['walking_threshold'],'running_threshold':params['pose']['running_threshold'],
            'terms':{}
        }
        for name in NAMES:
            term=cfg.rewards[name];sig=inspect.signature(term.func.__call__ if inspect.isclass(term.func) else term.func)
            scalars={key:value for key,value in term.params.items() if isinstance(value,(int,float,bool,str))}
            if name in ['mouth_tracking','head_pose_tracking']:
                for key in ['std','fine_std','fine_weight']:
                    if key not in scalars:scalars[key]=sig.parameters[key].default
            units={'pose':'dimensionless','body_ang_vel':'(rad/s)^2 world xy','dof_pos_limits':'rad beyond soft limits','mouth_tracking':'dimensionless','head_pose_tracking':'dimensionless','angular_momentum':'(kg m^2/s)^2'}
            extra['terms'][name]={'units_raw':units[name],'weight':float(term.weight),'parameters':scalars,'function':term.func.__module__+'.'+term.func.__qualname__,'source_sha256':hashlib.sha256(inspect.getsource(term.func).encode()).hexdigest()}
        # Same numeric inputs are supplied to actual upstream Torch functions. Fixtures are not learned policies.
        def evaluate(positions,twist,head,mouth,angular,momentum):
            positions=torch.tensor([positions],dtype=torch.float64)
            velocities=torch.zeros((1,len(robot.body_names),3),dtype=torch.float64)
            velocities[:,indices['body_ang_vel'][0],:]=torch.tensor(angular,dtype=torch.float64)
            entity=SimpleNamespace(joint_names=joint_names,data=SimpleNamespace(joint_pos=positions,default_joint_pos=torch.tensor([extra['home']],dtype=torch.float64),soft_joint_pos_limits=torch.tensor([extra['soft_limits']],dtype=torch.float64),body_link_ang_vel_w=velocities),find_joints_by_actuator_names=robot.find_joints_by_actuator_names)
            commands={'twist':torch.tensor([twist],dtype=torch.float64),'head_pose':torch.tensor([head],dtype=torch.float64),'mouth':torch.tensor([[mouth]],dtype=torch.float64)}
            stub=SimpleNamespace(scene={'robot':entity,sensor_name:SimpleNamespace(data=torch.tensor([momentum],dtype=torch.float64))},device='cpu',command_manager=SimpleNamespace(get_command=lambda name:commands[name]),extras={'log':{}})
            return {name:float(functions[name](stub,**params[name])[0]) for name in NAMES}
        assert np.array_equal(np.array(extra['home']),np.array(ref['target']))
        rng=np.random.default_rng(1301);cases=[]
        for i in range(128):
            positions=(np.array(extra['home'])+rng.normal(0,.35,15)).tolist()
            if i<4:positions=extra['home'].copy()
            twist=[0,0,0] if i%4==0 else ([.01,0,0] if i%4==1 else ([1.5,0,0] if i%4==2 else rng.uniform(-2,2,3).tolist()))
            head=rng.uniform(-.6,.6,4).tolist() if i>=4 else [0]*4
            mouth=float(rng.uniform(-.09,.52)) if i>=4 else ref['smoke_contract']['mouth_command']
            angular=rng.uniform(-6,6,3).tolist() if i>=4 else [0,0,0]
            momentum=rng.uniform(-.1,.1,3).tolist() if i>=4 else [0,0,0]
            expected=evaluate(positions,twist,head,mouth,angular,momentum)
            cases.append({'positions':positions,'twist':twist,'head_command':head,'mouth_command':mouth,'body_angular_velocity_world':angular,'angular_momentum':momentum,'expected':expected})
        # Physical states come from the earlier native BAM trajectory, not a made-up gait.
        bridge=ROOT/'.microduck-validation/browser/bridge'
        assert hashlib.sha256((bridge/'bam-model.mjb').read_bytes()).hexdigest()==ref['binary_sha256']
        native=mujoco.MjModel.from_binary_path(str(bridge/'bam-model.mjb'));data=mujoco.MjData(native)
        assert mujoco.mj_id2name(native,mujoco.mjtObj.mjOBJ_BODY,trunk_id)==extra['trunk_body_name']
        assert int(native.sensor_adr[sensor_id])==extra['angular_momentum_sensor']['address']
        trajectory=json.loads((bridge/'bam-bridge-reference.json').read_text())['rows'];physical=[]
        for index in [0,4,9,19,39,59,79,99]:
            data.qpos[:]=trajectory[index]['qpos'];data.qvel[:]=trajectory[index]['qvel'];mujoco.mj_forward(native,data)
            positions=data.qpos[ref['qpos_addresses']].tolist();angular=data.cvel[trunk_id,:3].tolist()
            adr=extra['angular_momentum_sensor']['address'];momentum=data.sensordata[adr:adr+3].tolist()
            twist=[ref['smoke_contract']['target_speed'],0,0];head=[0]*4;mouth=ref['smoke_contract']['mouth_command']
            physical.append({'qpos':data.qpos.tolist(),'qvel':data.qvel.tolist(),'body_angular_velocity_world':angular,'angular_momentum':momentum,'expected':evaluate(positions,twist,head,mouth,angular,momentum)})
        args.output.parent.mkdir(parents=True,exist_ok=True);args.reference.parent.mkdir(parents=True,exist_ok=True)
        args.output.write_text(json.dumps(extra,indent=2)+'\n');args.reference.write_text(json.dumps({'scope':'Upstream Torch-function fixtures; not gait evidence','parameters':extra,'cases':cases,'physical_states':physical},indent=2)+'\n')
        print(json.dumps({'terms':list(extra['terms']),'weights':{k:v['weight'] for k,v in extra['terms'].items()},'pose_joints':indices['pose'],'limits':indices['dof_pos_limits'],'head':extra['head_joint_indices'],'body':extra['trunk_body_name'],'cases':len(cases),'physical_states':len(physical)},indent=2))
    finally:env.close()

if __name__=='__main__':main()
