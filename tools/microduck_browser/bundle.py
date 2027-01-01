"""Build distributable pinned CPU assets; requires the already-verified private inputs."""
import gzip, hashlib, json, shutil, subprocess, sys
from pathlib import Path
import mujoco
from microduck_service.view_geometry import export_model
root=Path(__file__).resolve().parents[2]
out=root/'assets/microduck-browser'
out.mkdir(parents=True,exist_ok=True)
bridge=root/'.microduck-validation/browser/bridge'
engine=root/'.microduck-validation/browser/npm/package'
pins=json.loads((root/'tools/microduck_browser/sources.json').read_text())
for name,sha in pins['mujoco']['files_sha256'].items():
    if hashlib.sha256((engine/name).read_bytes()).hexdigest()!=sha:raise RuntimeError('Unverified engine: '+name)
manifest={'format':'microduck-browser-assets-v1','files':{},'source_commit':'5cb94acc14fdaeca0e0e2b20e076b18761db0aaf'}
def pack(name,raw):
    compressed=gzip.compress(raw,mtime=0)
    (out/(name+'.gz')).write_bytes(compressed)
    manifest['files'][name]={'url':name+'.gz','sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'download_bytes':len(compressed)}
shutil.copyfile(engine/'mujoco.js',out/'mujoco.mjs')
pack('mujoco.wasm',(engine/'mujoco.wasm').read_bytes())
# Keep the exact validated compiled model. Do not alter geometry, dynamics or metadata.
model_bytes=(bridge/'bam-model.mjb').read_bytes()
ref=json.loads((bridge/'bam-bridge-reference.json').read_text())
if hashlib.sha256(model_bytes).hexdigest()!=ref['binary_sha256']:raise RuntimeError('Unverified model')
if ref['source_commit']!=pins['microduck_source_commit']:raise RuntimeError('Wrong source commit')
pack('model.mjb',model_bytes)
ref=json.loads((bridge/'bam-bridge-reference.json').read_text())
ref.pop('rows',None)
ref['scope']='Reduced browser smoke profile; not full official reward environment'
(out/'contract.json').write_text(json.dumps(ref,indent=2)+'\n')
model=mujoco.MjModel.from_binary_path(str(bridge/'bam-model.mjb'))
visual=export_model(model,out)
pack('model.bin',(out/'model.bin').read_bytes())
(out/'model.bin').unlink()
(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
shutil.copyfile(root/'.microduck-validation/microduck_rl/LICENSE-MODELS.md',out/'LICENSE-MODELS.md')
shutil.copyfile(root/'docs/microduck/third-party/Microduck-RL-LICENSE.txt',out/'Apache-2.0.txt')
from tools.microduck_browser.export_profiles import export_metadata
export_metadata(out/'training-profiles.json')
subprocess.run([sys.executable,str(root/'tools/microduck_browser/export_reward_reference.py')],check=True)
subprocess.run([sys.executable,str(root/'tools/microduck_browser/export_contact_reference.py'),'--metadata-only'],check=True)
subprocess.run([sys.executable,str(root/'tools/microduck_browser/export_height_reference.py'),'--metadata-only'],check=True)
subprocess.run([sys.executable,str(root/'tools/microduck_browser/export_base_reference.py'),'--metadata-only'],check=True)
print(json.dumps(manifest,indent=2))
