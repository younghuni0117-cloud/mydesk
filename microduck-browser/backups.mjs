// Browser-local packages for manual GitHub draft attachment. No token or upload API.
import {encodeRun} from './storage.mjs';
import {checkpointHash} from './ppo.mjs';
import {digest} from './assets.mjs';
const MAX_ARCHIVE=32*1048576,MAX_JSON=80*1048576,sha=/^[a-f0-9]{64}$/;
export function validateTarget(target){
 if(!target||!/^[-A-Za-z0-9]+\/[A-Za-z0-9_.-]+$/.test(target.repository)||!Number.isSafeInteger(target.releaseId)||target.releaseId<1||target.expectedDraft!==true)throw Error('올바른 GitHub 초안 설정이 아닙니다.');
 const url=new URL(target.url);
 if(url.origin!=='https://github.com'||url.username||url.password||url.search||url.hash||!url.pathname.startsWith('/'+target.repository+'/releases/tag/')||!/^[-A-Za-z0-9_.]+$/.test(url.pathname.split('/').at(-1)))throw Error('GitHub 초안 주소가 올바르지 않습니다.');
 return target;
}
export function validateManifest(m){
 if(m?.schema!=='microduck-browser-backup-manifest-v1'||typeof m.id!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(m.id)||typeof m.runId!=='string'||!/^[-a-zA-Z0-9]{1,80}$/.test(m.runId)||!sha.test(m.checkpointSha256)||!sha.test(m.archive?.sha256)||!Number.isSafeInteger(m.archive.bytes)||m.archive.bytes<1||m.archive.bytes>MAX_ARCHIVE||!/^microduck-[-A-Za-z0-9]+\.json\.gz$/.test(m.archive.name))throw Error('백업 확인표 형식이 올바르지 않습니다.');
 if(typeof m.createdAt!=='string'||m.createdAt.length>40||!Number.isFinite(Date.parse(m.createdAt))||typeof m.identity!=='string'||!m.identity||m.identity.length>256||typeof m.sourceCommit!=='string'||! /^[a-f0-9]{40}$/.test(m.sourceCommit))throw Error('백업 버전·생성 시각이 올바르지 않습니다.');
 for(const key of ['steps','updates'])if(!Number.isSafeInteger(m[key])||m[key]<0)throw Error('백업 카운터가 올바르지 않습니다.');
 validateTarget(m.target);return m;
}
export async function createPackage(run,target,sourceCommit){
 validateTarget(target);
 if(run?.schema!=='microduck-browser-run-v1'||!/^[-A-Za-z0-9]{1,80}$/.test(run.id)||!/^[a-f0-9]{40}$/.test(sourceCommit)||await checkpointHash(run.checkpoint)!==run.sha256)throw Error('호환 작업 또는 checkpoint 무결성 확인 실패');
 const raw=new Blob([encodeRun(run)],{type:'application/json'});if(raw.size>MAX_JSON)throw Error('백업의 해제 크기가 80MiB 한도를 넘습니다.');
 const archive=await new Response(raw.stream().pipeThrough(new CompressionStream('gzip'))).blob();if(archive.size>MAX_ARCHIVE)throw Error('백업 압축 크기가 32MiB 한도를 넘습니다.');
 const id=crypto.randomUUID(),createdAt=new Date().toISOString(),manifest={schema:'microduck-browser-backup-manifest-v1',id,createdAt,runId:run.id,steps:run.checkpoint.steps,updates:run.checkpoint.updates,checkpointSha256:run.sha256,identity:run.checkpoint.identity,sourceCommit,profile:run.profile?.label??'Reduced four-reward browser profile; not official PT',archive:{name:`microduck-${run.id}-u${run.checkpoint.updates}-${id.slice(0,8)}.json.gz`,bytes:archive.size,sha256:await digest(await archive.arrayBuffer())},target:{...target}};
 validateManifest(manifest);return{id,createdAt,manifest,archive,localFileCheckedAt:null};
}
export async function verifyPackageFile(file,manifest){validateManifest(manifest);if(file.size!==manifest.archive.bytes)throw Error('선택한 파일의 크기가 백업 확인표와 다릅니다.');const actual=await digest(await file.arrayBuffer());if(actual!==manifest.archive.sha256)throw Error('선택한 파일의 SHA-256이 백업 확인표와 다릅니다.');return {sha256:actual,bytes:file.size,checkedAt:new Date().toISOString()};}
// Separate database: no schema upgrade or overwrite of runs/robotdog data.
async function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open('mydesk.microduck.browser.backups.v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('packages',{keyPath:'id'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function operation(mode,action){const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('packages',mode),request=action(tx.objectStore('packages'));let result;request.onsuccess=()=>result=request.result;tx.oncomplete=()=>resolve(result);tx.onerror=tx.onabort=()=>reject(tx.error||Error('백업 파일 저장 실패'));});}finally{db.close();}}
export const savePackage=record=>operation('readwrite',store=>store.add(record));
export const getPackage=id=>operation('readonly',store=>store.get(id));
export const listPackages=async()=>(await operation('readonly',store=>store.getAll())).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
export async function recordFileCheck(id,checkedAt,file){const db=await database();try{await new Promise((resolve,reject)=>{const tx=db.transaction('packages','readwrite'),store=tx.objectStore('packages'),r=store.get(id);r.onsuccess=()=>{if(!r.result){tx.abort();return;}r.result.localFileCheckedAt=checkedAt;if(!r.result.archive&&file)r.result.archive=file;store.put(r.result);};tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error||Error('백업 확인 기록 실패'));});}finally{db.close();}}
