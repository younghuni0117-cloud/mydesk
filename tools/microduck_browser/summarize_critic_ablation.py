"""Summarize actual CPU critic trials and verify local model archives."""
from pathlib import Path
import gzip,hashlib,json
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/microduck/evidence/phase-20'
def main():
 raw=json.loads((OUT/'critic-ablation.json').read_text());archives=json.loads((OUT/'checkpoint-manifest.json').read_text());assert raw['status']=='passed' and len(raw['results'])==len(archives)==9
 by={r['name']:r for r in archives};extra_weights={}
 for row in raw['results']:
  assert row['steps']==2304 and row['adam']==192 and row['final']['policyFrozen'] and row['checkpoint']['restoredReplayExact']
  a=by[row['checkpoint']['name']];assert a['checkpointSha256']==row['sha256'];data=(ROOT/a['file']).read_bytes();assert hashlib.sha256(data).hexdigest()==a['archiveSha256']
  stored=json.loads(gzip.decompress(data));state=stored['checkpoint']
  if row['arm']=='privileged-native':
   weights=state['critic']['$f64'];width=state['criticSizes'][1];value=max(abs(weights[o*81+i]) for o in range(width) for i in range(66,81));assert value>0;extra_weights[str(row['seed'])]=value
 groups={}
 for name in ('baseline','split-native','privileged-native'):
  rows=[r for r in raw['results'] if r['arm']==name]
  groups[name]={'criticDimension':[r['criticDimension'] for r in rows],'finalSeconds':[r['final']['seconds'] for r in rows],'finalFallen':[r['final']['fallen'] for r in rows],'uprightForwardMps':[r['final']['locomotion']['meanSignedBodyForwardSpeed'] for r in rows],'finalQualifiedLandings':[r['final']['locomotion']['qualifiedLandings'] for r in rows],'finalQualifiedAlternations':[r['final']['locomotion']['qualifiedAlternations'] for r in rows],'trainingCompletedQualifiedLandings':[r['training']['qualifiedLandings'] for r in rows],'trainingCompletedQualifiedAlternations':[r['training']['qualifiedAlternations'] for r in rows],'criticNormalizerCount':[r['criticNormalizerCount'] for r in rows],'ratioClamped':[r['clamped'] for r in rows]}
 result={'device':raw['device'],'totalTrainingSteps':sum(r['steps'] for r in raw['results']),'allBaselinePhase19HashesExact':all(r['baselineHashExact'] is True for r in raw['results'] if r['arm']=='baseline'),'nativePhysicalParity':raw['parity'],'archives':len(archives),'archiveBytes':sum(a['bytes'] for a in archives),'remoteUploadVerified':False,'extraInputWeightMaxAbs':extra_weights,'groups':groups,'scope':'Actor input/normalizer and rewards fixed; actor learns; initialstd1; source critic formula per sample, adapter80 order differs from official full critic; canonical physical reset only; short trial not convergence'}
 (OUT/'critic-summary.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
if __name__=='__main__':main()
