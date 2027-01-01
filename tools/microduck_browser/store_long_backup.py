"""Store one verified browser-format research model in the existing private draft, never publish."""
from pathlib import Path
import datetime,hashlib,json,subprocess
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/microduck/evidence/phase-21'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def gh(*args):return subprocess.check_output(['gh',*args],cwd=ROOT,text=True)
def main():
 receipt=json.loads((OUT/'browser-package.json').read_text());interop=json.loads((OUT/'browser-interop.json').read_text());target=json.loads((ROOT/'microduck-browser/github-target.json').read_text())
 assert target['repository']=='younghuni0117-cloud/mydesk' and target['releaseId']==506075478 and target['expectedDraft'] is True
 assert receipt['seed']==1 and receipt['steps']==23040 and interop['evaluationMatchesLongTrial'] and interop['originalSha256']==receipt['checkpointSha256']
 archive=(ROOT/receipt['archiveFile']).resolve();manifest=(ROOT/receipt['manifestFile']).resolve()
 for p in (archive,manifest):p.relative_to(ROOT/'.microduck-validation/phase-21/browser-backup')
 m=json.loads(manifest.read_text());assert m['schema']=='microduck-browser-backup-manifest-v1' and m['target']['releaseId']==target['releaseId'];assert m['archive']['name']==archive.name and m['steps']==23040 and m['checkpointSha256']==receipt['checkpointSha256'];assert archive.stat().st_size==m['archive']['bytes'] and sha(archive)==m['archive']['sha256']
 api=f"repos/{target['repository']}/releases/{target['releaseId']}"
 def get():
  r=json.loads(gh('api',api));assert r['draft'] is True and r['id']==target['releaseId'] and r['tag_name']==target['tag'];return r
 before=get();existing={a['name'] for a in before['assets']};missing=[str(p) for p in (archive,manifest) if p.name not in existing]
 if missing:subprocess.run(['gh','release','upload',target['tag'],'--repo',target['repository'],*missing],cwd=ROOT,check=True)
 after=get();assets={a['name']:a for a in after['assets']};assert all(p.name in assets for p in (archive,manifest))
 downloaded=ROOT/'.microduck-validation/phase-21/remote-download'/m['id'];downloaded.mkdir(parents=True,exist_ok=True)
 subprocess.run(['gh','release','download',target['tag'],'--repo',target['repository'],'--pattern',archive.name,'--pattern',manifest.name,'--dir',str(downloaded),'--skip-existing'],cwd=ROOT,check=True)
 for p in (archive,manifest):assert sha(downloaded/p.name)==sha(p) and assets[p.name]['size']==p.stat().st_size
 assert json.loads((downloaded/manifest.name).read_text())==m
 final=get();assert final['draft'] is True
 result={'scope':'One predetermined Seed1 23040-step checkpoint; uploaded to existing unpublished draft and re-downloaded; browser app stays manual','verifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'repository':target['repository'],'releaseId':target['releaseId'],'releaseUrl':target['url'],'draftVerified':True,'published':False,'seed':1,'steps':23040,'checkpointSha256':receipt['checkpointSha256'],'archiveSha256':sha(archive),'archiveName':archive.name,'manifestName':manifest.name,'assets':[{'id':assets[p.name]['id'],'name':p.name,'bytes':p.stat().st_size,'downloadSha256':sha(downloaded/p.name)} for p in (archive,manifest)],'remoteUploadVerified':True,'redownloadVerified':True,'downloadedDirectory':str(downloaded.relative_to(ROOT))}
 receipt['remoteUploadVerified']=True;receipt['redownloadVerified']=True;receipt['remoteProof']='remote-backup.json';(OUT/'browser-package.json').write_text(json.dumps(receipt,indent=2)+'\n')
 (OUT/'remote-backup.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result,indent=2))
if __name__=='__main__':main()
