"""Summarize actual CPU initial-exploration comparisons and verify saved archives."""
from pathlib import Path
import gzip,hashlib,json
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/microduck/evidence/phase-19'

def main():
    raw=json.loads((OUT/'std-ablation.json').read_text())
    archives=json.loads((OUT/'checkpoint-manifest.json').read_text())
    assert raw['status']=='passed' and len(raw['results'])==len(archives)==6
    indexed={r['name']:r for r in archives}
    final_rng={}
    for row in raw['results']:
        assert row['steps']==2304 and row['updates']==96 and row['adam']==192
        assert row['final']['policyFrozen'] and row['checkpoint']['restoredReplayExact']
        entry=indexed[row['checkpoint']['name']]
        assert entry['checkpointSha256']==row['sha256']
        data=(ROOT/entry['file']).read_bytes()
        assert hashlib.sha256(data).hexdigest()==entry['archiveSha256']
        stored=json.loads(gzip.decompress(data))
        final_rng.setdefault(row['seed'],[]).append(stored['checkpoint']['random'])
        assert row['actions']['coordinates']==2304*15
        assert row['observation']['samples']==2304
    groups={}
    for name in ('std-0.1','std-1'):
        rows=[r for r in raw['results'] if r['arm']==name]
        groups[name]={
          'finalSeconds':[r['final']['seconds'] for r in rows],
          'finalFallen':[r['final']['fallen'] for r in rows],
          'uprightForwardMps':[r['final']['locomotion']['meanSignedBodyForwardSpeed'] for r in rows],
          'qualifiedLandings':[r['final']['locomotion']['qualifiedLandings'] for r in rows],
          'qualifiedAlternations':[r['final']['locomotion']['qualifiedAlternations'] for r in rows],
          'completedTrainingQualifiedLandings':[r['training']['qualifiedLandings'] for r in rows],
          'completedTrainingQualifiedAlternations':[r['training']['qualifiedAlternations'] for r in rows],
          'clippedTargetCoordinateFraction':[r['actions']['clippedCoordinates']/r['actions']['coordinates'] for r in rows],
          'clippedTargetStepFraction':[r['actions']['clippedSteps']/2304 for r in rows],
          'observationClippedCoordinates':[r['observation']['clippedCoordinates'] for r in rows],
          'learnedStdRange':[r['learnedStdRange'] for r in rows],
          'ppoRatioClampedSamples':[r['clamped'] for r in rows]
        }
    result={'device':raw['device'],'totalTrainingSteps':sum(r['steps'] for r in raw['results']),
      'allBaselinePhase18HashesExact':all(r['baselineHashExact'] is True for r in raw['results'] if r['config']['initialStd']==.1),
      'pairedFinalRngStatesEqual':all(len(v)==2 and v[0]==v[1] for v in final_rng.values()),
      'localArchives':len(archives),'archiveBytes':sum(r['bytes'] for r in archives),
      'allArchivesVerified':True,'remoteUploadVerified':False,'groups':groups,
      'scope':'Only initial action std changed; browser log-std/critic/normalizer/PPO unchanged, not full official trainer parity; canonical physical reset only;2304 steps is not convergence validation'}
    (OUT/'std-summary.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
