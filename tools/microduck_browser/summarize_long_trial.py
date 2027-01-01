"""Verify actual CPU trial archives and render measured learning curves."""
from pathlib import Path
import hashlib,json,os
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/microduck/evidence/phase-21'
def main():
 raw=json.loads((OUT/'long-trial.json').read_text());archives=json.loads((OUT/'checkpoint-manifest.json').read_text());assert raw['status']=='passed' and len(raw['results'])==3 and len(archives)==15
 indexed={a['name']:a for a in archives};curves=[]
 for row in raw['results']:
  assert row['steps']==23040 and row['updates']==960 and row['adam']==1920
  points=[]
  for e in row['evaluations']:
   a=indexed[e['archive']];assert a['checkpointSha256']==e['sha256'];assert hashlib.sha256((ROOT/a['file']).read_bytes()).hexdigest()==a['archiveSha256'];assert e['restoredReplayExact'] and e['evaluation']['policyFrozen']
   v=e['evaluation'];points.append({'steps':e['steps'],'seconds':v['seconds'],'fallen':v['fallen'],'uprightForwardMps':v['locomotion']['meanSignedBodyForwardSpeed'],'qualifiedLandings':v['locomotion']['qualifiedLandings'],'qualifiedAlternations':v['locomotion']['qualifiedAlternations'],'policySha256':e['sha256']})
  assert row['evaluations'][0]['baselineHashExact'];assert len(row['finalBattery'])==3
  curves.append({'seed':row['config']['seed'],'points':points,'trainingWallSeconds':row['trainingWallSeconds'],'stepsPerSecond':row['stepsPerSecond'],'totalRatioClamped':row['totalClamped'],'training':row['training'],'finalBattery':row['finalBattery']})
 result={'device':raw['device'],'totalTrainingSteps':sum(r['steps'] for r in raw['results']),'all2304StepHashesExact':True,'localArchives':len(archives),'archiveBytes':sum(a['bytes'] for a in archives),'remoteUploadVerified':False,'curves':curves,'scope':'5-second canonical independent curve; separate20-second pitch stress battery; rates are Linux training-only wall measurements excluding evaluation/archive; not Fold8 or convergence ETA'}
 (OUT/'long-summary.json').write_text(json.dumps(result,indent=2)+'\n')
 os.environ.setdefault('MPLCONFIGDIR',str(ROOT/'.microduck-validation/cache/matplotlib'))
 import matplotlib
 matplotlib.use('Agg')
 import matplotlib.pyplot as plt
 fig,axes=plt.subplots(2,2,figsize=(11,7),layout='constrained')
 for row,curve in zip(raw['results'],curves):
  points=curve['points'];label='Seed '+str(curve['seed']);xs=[0]+[p['steps'] for p in points]
  axes[0,0].plot(xs,[row['initial']['locomotion']['meanSignedBodyForwardSpeed']]+[p['uprightForwardMps'] for p in points],marker='o',label=label)
  axes[0,1].plot(xs,[row['initial']['seconds']]+[p['seconds'] for p in points],marker='o',label=label)
  axes[1,0].plot(xs,[row['initial']['locomotion']['qualifiedAlternations']]+[p['qualifiedAlternations'] for p in points],marker='o',label=label)
  axes[1,1].plot([m['steps'] for m in row['metrics']],[m['meanEpisodeReward'] if m['meanEpisodeReward'] is not None else float('nan') for m in row['metrics']],label=label)
 axes[0,0].axhline(.1,color='black',linestyle='--',label='Target0.1m/s');axes[0,0].set_ylabel('Upright-prefix signed forward speed (m/s)')
 axes[0,1].set_ylabel('Evaluation duration (s; horizon5s)');axes[0,1].set_ylim(0,5.5)
 axes[1,0].set_ylabel('Qualified alternations in mean-policy eval')
 axes[1,1].set_ylabel('Training: cumulative mean episode reward')
 for ax in axes.flat:ax.set_xlabel('Actual training control steps');ax.grid(alpha=.25);ax.legend(fontsize=8)
 fig.suptitle('Real CPU PPO: fixed v6 / initial std1; independent evaluation vs training reward\n5s non-fall is not walking success; Linux Chromium, not Fold8',fontsize=11)
 fig.savefig(OUT/'learning-curves.png',dpi=160);plt.close(fig)
 print(json.dumps({k:v for k,v in result.items() if k!='curves'},indent=2))
 for c in curves:print(c['seed'],c['points'],c['stepsPerSecond'])
if __name__=='__main__':main()
