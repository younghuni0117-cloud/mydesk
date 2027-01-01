"""Summarize actual phase18 evidence; never invent unavailable metrics."""
from pathlib import Path
import hashlib,json,statistics
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'docs/microduck/evidence/phase-18'

def main():
    raw=json.loads((OUT/'reward-ablation.json').read_text())
    archives=json.loads((OUT/'checkpoint-manifest.json').read_text())
    assert raw['status']=='passed' and len(raw['results'])==len(archives)==9
    by_name={r['name']:r for r in archives}
    for row in raw['results']:
        assert row['steps']==2304 and row['updates']==96 and row['adam']==192
        assert row['final']['policyFrozen'] and row['checkpoint']['restoredReplayExact']
        entry=by_name[row['checkpoint']['name']]
        assert entry['checkpointSha256']==row['sha256']
        data=(ROOT/entry['file']).read_bytes()
        assert hashlib.sha256(data).hexdigest()==entry['archiveSha256']
    groups={}
    for name in dict.fromkeys(r['arm'] for r in raw['results']):
        rows=[r for r in raw['results'] if r['arm']==name]
        groups[name]={
            'seeds':[r['seed'] for r in rows],
            'finalSeconds':[r['final']['seconds'] for r in rows],
            'finalFallen':[r['final']['fallen'] for r in rows],
            'finalSignedUprightForwardMps':[r['final']['locomotion']['meanSignedBodyForwardSpeed'] for r in rows],
            'finalUprightSeconds':[r['final']['locomotion']['uprightSeconds'] for r in rows],
            'finalQualifiedLandings':[r['final']['locomotion']['qualifiedLandings'] for r in rows],
            'finalQualifiedAlternations':[r['final']['locomotion']['qualifiedAlternations'] for r in rows],
            'trainingCompletedQualifiedAlternations':[r['training']['qualifiedAlternations'] for r in rows],
            'trainingCompletedQualifiedLandings':[r['training']['qualifiedLandings'] for r in rows],
            'medianFinalSeconds':statistics.median(r['final']['seconds'] for r in rows),
            'observedClippingFraction':[r['observation']['clippedCoordinates']/r['observation']['totalCoordinates'] for r in rows],
            'commonBaselineReward':[r['final']['commonBaselineReward'] for r in rows],
            'ownRewardSameTrace':[r['final']['ownRewardOnSameTrace'] for r in rows]
        }
    result={'device':raw['device'],'totalTrainingSteps':sum(r['steps'] for r in raw['results']),
      'localArchives':len(archives),'archiveBytes':sum(r['bytes'] for r in archives),
      'allBaselinePhase17HashesExact':all(r['baselineHashExact'] is True for r in raw['results'] if r['arm']=='baseline'),
      'allArchivesVerified':True,'remoteUploadVerified':False,'groups':groups,
      'limitations':'Three NN/action seeds; one canonical physical reset; 2304 steps/condition; not convergence or statistical proof of causal failure'}
    (OUT/'reward-summary.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
