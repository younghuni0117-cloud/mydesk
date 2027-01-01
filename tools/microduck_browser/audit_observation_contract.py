"""Read saved official config without executing YAML tags; compare adapter contracts."""
from pathlib import Path
import hashlib,json
from importlib.metadata import distribution
import yaml
ROOT=Path(__file__).resolve().parents[2]

def main():
    files={n:ROOT/'docs/microduck/evidence/config'/n for n in ('official-env.yaml','official-agent.yaml','official-contract.json')}
    # BaseLoader treats Python tags as plain containers/scalars, never imports/calls them.
    env=yaml.load(files['official-env.yaml'].read_text(),Loader=yaml.BaseLoader)
    agent=yaml.load(files['official-agent.yaml'].read_text(),Loader=yaml.BaseLoader)
    def terms(group):
        return {name:{key:term.get(key) for key in ('scale','clip','noise','delay_min_lag','delay_max_lag')} for name,term in env['observations'][group]['terms'].items()}
    actor=terms('actor');critic=terms('critic')
    contract=json.loads(files['official-contract.json'].read_text())
    dist=distribution('rsl-rl-lib')
    native_files={n:dist.locate_file('rsl_rl/'+n) for n in ('modules/normalization.py','modules/distribution.py','models/mlp_model.py')}
    result={
      'scope':'Static contract comparison; not a causal training experiment or full native parity test',
      'provenance':{str(p.relative_to(ROOT)):hashlib.sha256(p.read_bytes()).hexdigest() for p in files.values()},
      'nativePackage':{'name':'rsl-rl-lib','version':dist.version,'sourceHashes':{n:hashlib.sha256(p.read_bytes()).hexdigest() for n,p in native_files.items()},'normalizer':'separate actor/critic; (x-mean)/(sqrt(populationVariance)+1e-2); no output clipping in EmpiricalNormalization','gaussianScalarMeaning':'15 learned std parameters, not a single shared scalar; browser learns15 log-std instead'},
      'official':{'task':contract['task'],'actorDimension':contract['actor_observation_dim'],'actorTerms':actor,'criticTerms':critic,'criticOnlyTerms':[n for n in critic if n not in actor],'actor':agent['actor'],'critic':agent['critic'],'algorithm':agent['algorithm'],'rollout':int(agent['num_steps_per_env'])},
      'browser':{'actorDimension':65,'criticDimension':65,'criticUsesSameActorObservation':True,'normalizer':'shared per-sample Welford; population variance; epsilon1e-6; clip[-10,10]','initialStd':.1,'stdParameters':15,'learningRate':.0001,'epochs':1,'minibatch':12,'actionScale':1,'actionTargetLimit':'hard physical joint limit clipping','noise':False,'baseImuDelay':0,'jointVelocityDelayControlSteps':1},
      'findings':[
        'Official critic adds privileged base_lin_vel, foot_height, foot_air_time, foot_contact and foot_contact_forces; browser critic shares65D actor input.',
        'Official actor and critic each have their own empirical normalizer; browser shares a Welford normalizer.',
        'Official Gaussian init_std=1.0 with15 directly learned std parameters (scalar std_type means non-log parameterization); browser default0.1 with15 learned log-std values. Prior phase17 only tested0.05/0.1/0.2, not official1.0.',
        'Official actor IMU has0..1 control-step delay/noise and misalignment; browser deterministic IMU is current. Joint velocity one-control-step lag is retained.',
        'Official PPO uses5 epochs,4 mini-batches and adaptive lr with clipped value loss; browser uses1 epoch,mini-batch12,fixed lr and un-clipped value loss.',
        'These are material adaptation differences; no single difference is established as the cause of failed gait by static inspection.'
      ]}
    out=ROOT/'docs/microduck/evidence/phase-18/observation-contract.json'
    out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'criticOnlyTerms':result['official']['criticOnlyTerms'],'officialInitStd':agent['actor']['distribution_cfg']['init_std'],'output':str(out.relative_to(ROOT))}))
if __name__=='__main__':main()
