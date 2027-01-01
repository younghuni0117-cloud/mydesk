"""Read the pinned official task's episode limit without creating a simulator."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT))
CACHE=ROOT/'.microduck/cache'
CACHE.mkdir(parents=True,exist_ok=True)
os.environ.update(CUDA_VISIBLE_DEVICES='',OMP_NUM_THREADS='1',OPENBLAS_NUM_THREADS='1',MPLCONFIGDIR=str(CACHE/'matplotlib'),XDG_CACHE_HOME=str(CACHE))

def export_metadata(destination):
    import torch
    from microduck_service.common import validate_config,SOURCE_COMMIT,TASK
    from microduck_service.engine import configs
    assert torch.version.cuda is None
    source=ROOT/'.microduck-validation/microduck_rl'
    head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=source,text=True).strip()
    if head!=SOURCE_COMMIT:raise ValueError('Unpinned official source')
    cfg,_=configs(validate_config({}))
    snapshot=ROOT/'docs/microduck/evidence/config/official-env.yaml'
    recorded=float(re.search(r'^episode_length_s: ([0-9.]+)$',snapshot.read_text(),re.M).group(1))
    if float(cfg.episode_length_s)!=recorded:raise ValueError('Official episode duration differs from the recorded source configuration')
    result={'source_commit':head,'task':TASK,'official_episode_seconds':float(cfg.episode_length_s),'provenance':'microduck_service.engine.configs from pinned official task; episode_length_s unchanged','snapshot_path':str(snapshot.relative_to(ROOT)),'snapshot_sha256':hashlib.sha256(snapshot.read_bytes()).hexdigest()}
    Path(destination).write_text(json.dumps(result,indent=2)+'\n')
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,default=ROOT/'assets/microduck-browser/training-profiles.json')
    print(json.dumps(export_metadata(parser.parse_args().output),indent=2))
