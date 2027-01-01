"""Codex/developer-side remote verification. No installation on the phone is required."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
from datetime import datetime,timezone

ROOT=Path(__file__).resolve().parents[2]
MAX_ARCHIVE=32*1048576

def request(path,binary=False):
    command=['gh','api']
    if binary:command+=['-H','Accept: application/octet-stream']
    result=subprocess.run(command+[path],capture_output=True,timeout=120)
    if result.returncode:raise ValueError('GitHub 인증 또는 API 요청 실패. 원격 저장은 검증되지 않았습니다.')
    return result.stdout if binary else json.loads(result.stdout)

def verify(manifest):
    target=json.loads((ROOT/'microduck-browser/github-target.json').read_text())
    if manifest.get('schema')!='microduck-browser-backup-manifest-v1' or manifest.get('target')!=target:raise ValueError('설정된 백업 대상과 확인표가 일치하지 않습니다.')
    if not re.fullmatch(r'[A-Za-z0-9-]+/[A-Za-z0-9_.-]+',target['repository']) or not isinstance(target['releaseId'],int):raise ValueError('대상 설정 오류')
    if not re.fullmatch(r'[-A-Za-z0-9]{1,80}',manifest.get('id','')):raise ValueError('백업 확인표 ID 오류')
    archive=manifest.get('archive',{})
    if not re.fullmatch(r'microduck-[-A-Za-z0-9]+\.json\.gz',archive.get('name','')) or not re.fullmatch(r'[a-f0-9]{64}',archive.get('sha256','')) or not isinstance(archive.get('bytes'),int) or not 0<archive['bytes']<=MAX_ARCHIVE:raise ValueError('백업 파일 확인표 오류')
    endpoint=f"repos/{target['repository']}/releases/{target['releaseId']}"
    release=request(endpoint)
    if release.get('draft') is not True:raise ValueError('대상이 미공개 초안이 아닙니다. 공개 상태를 확인하세요.')
    if release.get('html_url')!=target['url']:raise ValueError('원격 초안 URL 불일치')
    receipt={'schema':'microduck-browser-github-check-v1','checkedAt':datetime.now(timezone.utc).isoformat(),'repository':target['repository'],'releaseId':target['releaseId'],'draft':True,'archiveName':archive['name'],'expectedSha256':archive['sha256']}
    assets=[x for x in release.get('assets',[]) if x.get('name')==archive['name']]
    if not assets:return {**receipt,'state':'not_uploaded','remoteVerified':False,'reason':'이 파일명의 자산이 GitHub 초안에 없습니다.'}
    manifest_name=f"microduck-{manifest['id']}.manifest.json"
    manifests=[x for x in release.get('assets',[]) if x.get('name')==manifest_name]
    if not manifests:return {**receipt,'state':'incomplete_upload','remoteVerified':False,'reason':'백업 확인표 자산이 GitHub 초안에 없습니다.'}
    if len(manifests)!=1 or not isinstance(manifests[0].get('size'),int) or not 0<manifests[0]['size']<=65536 or manifests[0].get('state')!='uploaded':raise ValueError('원격 확인표 상태·크기 오류')
    if len(assets)!=1 or assets[0].get('size')!=archive['bytes'] or assets[0].get('state')!='uploaded':raise ValueError('원격 자산 개수·크기·업로드 상태 불일치')
    asset=assets[0]
    if not isinstance(asset.get('id'),int):raise ValueError('원격 자산 ID 오류')
    raw=request(f"repos/{target['repository']}/releases/assets/{asset['id']}",binary=True)
    actual=hashlib.sha256(raw).hexdigest()
    if len(raw)!=archive['bytes'] or actual!=archive['sha256']:raise ValueError('GitHub에서 다시 받은 파일의 크기·SHA-256 불일치')
    manifest_asset_id=manifests[0].get('id')
    if not isinstance(manifest_asset_id,int):raise ValueError('원격 확인표 자산 ID 오류')
    manifest_raw=request(f"repos/{target['repository']}/releases/assets/{manifest_asset_id}",binary=True)
    if len(manifest_raw)>65536 or json.loads(manifest_raw)!=manifest:raise ValueError('GitHub에서 다시 받은 확인표 불일치')
    if request(endpoint).get('draft') is not True:raise ValueError('검증 중 초안의 공개 상태가 변경되었습니다.')
    return {**receipt,'state':'verified_draft','remoteVerified':True,'assetId':asset['id'],'manifestAssetId':manifest_asset_id,'bytes':len(raw),'downloadSha256':actual}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest',type=Path,required=True)
    parser.add_argument('--output',type=Path)
    args=parser.parse_args()
    try:
        if args.manifest.stat().st_size>65536:raise ValueError('확인표가 64KiB 한도를 넘습니다.')
        result=verify(json.loads(args.manifest.read_text()))
    except (ValueError,OSError,subprocess.TimeoutExpired) as error:
        result={'schema':'microduck-browser-github-check-v1','state':'unverified','remoteVerified':False,'error':str(error)}
    text=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
    if args.output:args.output.parent.mkdir(parents=True,exist_ok=True);args.output.write_text(text)
    print(text,end='')
    return 0 if result.get('remoteVerified') else 2

if __name__=='__main__':raise SystemExit(main())
