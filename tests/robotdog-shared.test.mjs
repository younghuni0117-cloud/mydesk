import test from 'node:test';import assert from 'node:assert/strict';
import {DogSharedStore} from '../robotdog-shared.mjs';import {freshModel} from '../robotdog-learning.mjs';
const local=()=>{const m=new Map();return{getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)}};
function server(){let row=null,offline=false;return{get row(){return structuredClone(row)},offline:v=>offline=v,fetcher:async(url,o={})=>{if(offline)throw Error('offline');const q=new URL(url).searchParams;let result=[];if(!o.method){if(row)result=[q.get('select')==='revision'?{revision:row.revision}:structuredClone(row)];}else if(o.method==='POST'){if(!row){row={model:JSON.parse(o.body).model,revision:1};result=[structuredClone(row)];}}else if(o.method==='PATCH'&&row&&q.get('revision')==='eq.'+row.revision){row={model:JSON.parse(o.body).model,revision:row.revision+1};result=[structuredClone(row)];}return{ok:true,json:async()=>result}}};}
const make=(s,storage=local())=>new DogSharedStore({fetcher:s.fetcher,storage,url:'https://example.test/models',key:'test'});
test('two devices share learned weights and optimizer; stale device cannot overwrite a new checkpoint',async()=>{const s=server(),a=make(s),b=make(s);await a.connect(freshModel());await b.connect(freshModel());const learned=freshModel();learned.attempts=12;learned.weights[0]=.7;learned.learner.actorAdam.t=3;a.queue(learned);assert.equal((await a.flush()).ok,true);const restored=await b.poll();assert.equal(restored.attempts,12);assert.equal(restored.weights[0],.7);assert.equal(restored.learner.actorAdam.t,3);const stale=make(s);await stale.connect(freshModel());const next=structuredClone(learned);next.attempts=13;a.queue(next);await a.flush();stale.queue(learned);const conflict=await stale.flush();assert.equal(conflict.conflict,true);assert.equal(s.row.model.attempts,13);});
test('offline pending model retries after reconnect and normal page opening never uploads an unchanged cache',async()=>{const s=server(),storage=local(),a=make(s,storage);await a.connect(freshModel());const learned=freshModel();learned.attempts=3;a.queue(learned);s.offline(true);assert.equal((await a.flush()).ok,false);s.offline(false);const reopened=make(s,storage);assert.equal((await reopened.connect(freshModel())).attempts,3);const rev=s.row.revision;await reopened.poll();assert.equal(s.row.revision,rev);});

test('old-epoch pending uploads cannot resurrect retired training on another device',async()=>{const s=server(),a=make(s);const fresh=freshModel();await a.connect(fresh);const old=structuredClone(fresh);old.rigVersion=6;old.trainingEpoch='retired';old.attempts=3773;const storage=local();storage.setItem('mydesk.robotdog.sync.v1',JSON.stringify({revision:1,pending:old}));const stale=make(s,storage),restored=await stale.connect(freshModel());assert.equal(restored.attempts,0);assert.equal(restored.trainingEpoch,fresh.trainingEpoch);assert.equal(s.row.revision,1);assert.equal(stale.pending,null);});

import {threePolicyModel} from './robotdog-model-fixture.mjs';
test('old shared checkpoint migrates with CAS and reaches a second device without resetting learned data',async()=>{const s=server(),old=threePolicyModel();await s.fetcher('https://example.test/models',{method:'POST',body:JSON.stringify({model:old})});const a=make(s),first=await a.connect(freshModel());assert.equal(first.bundleVersion,2);assert.equal(first.attempts,25);assert.equal(s.row.revision,2);assert.deepEqual(s.row.model.policies.balance,old.policies.balance);assert.deepEqual(s.row.model.previousGait.policy,old.policies.gait);const second=await make(s).connect(freshModel());assert.deepEqual(second,first);assert.equal(s.row.revision,2);});
test('offline pending v1 learning migrates and uploads only against its matching base revision',async()=>{const s=server(),old=threePolicyModel();await s.fetcher('https://example.test/models',{method:'POST',body:JSON.stringify({model:old})});const storage=local(),pending=structuredClone(old);pending.attempts=26;pending.policies.gait.attempts=18;storage.setItem('mydesk.robotdog.sync.v1',JSON.stringify({revision:1,pending}));const a=make(s,storage),restored=await a.connect(freshModel());assert.equal(restored.attempts,26);assert.equal(restored.previousGait.policy.attempts,18);assert.equal(s.row.model.bundleVersion,2);assert.equal(s.row.revision,2);const staleStorage=local();staleStorage.setItem('mydesk.robotdog.sync.v1',JSON.stringify({revision:1,pending}));const b=make(s,staleStorage);assert.equal((await b.connect(freshModel())).attempts,26);assert.equal(s.row.revision,2);assert.equal(b.pending,null);});

test('source Spot rig resets an old shared checkpoint with CAS; retired pending data cannot overwrite it',async()=>{const s=server(),old=freshModel();old.rigVersion=8;old.trainingEpoch='selected-terrain-20261122';old.attempts=791;old.terrain='rough';old.policies.balance.attempts=791;old.policies.balance.weights[0]=777;old.policies.balance.learner.actorAdam.t=79;await s.fetcher('https://example.test/models',{method:'POST',body:JSON.stringify({model:old})});const storage=local();storage.setItem('mydesk.robotdog.sync.v1',JSON.stringify({revision:1,pending:old}));const a=make(s,storage),current=await a.connect(freshModel());assert.equal(current.rigVersion,9);assert.equal(current.trainingEpoch,'mobile-ppo-20261204');assert.equal(current.attempts,0);assert.equal(current.terrain,'rough');assert.ok(Object.values(current.policies).every(p=>p.attempts===0&&p.learner.actorAdam.t===0&&p.weights[0]!==777));assert.equal(s.row.revision,2);const stale=await s.fetcher('https://example.test/models?revision=eq.1',{method:'PATCH',body:JSON.stringify({model:old})});assert.deepEqual(await stale.json(),[]);assert.equal(s.row.model.rigVersion,9);assert.equal((await make(s).connect(freshModel())).attempts,0);});

test('automatic final save waits for an in-flight checkpoint and then uploads the newest complete model',async()=>{
 const s=server(),a=make(s);await a.connect(freshModel());const fetcher=a.fetcher;let release,started;
 const entered=new Promise(r=>started=r),gate=new Promise(r=>release=r);let held=false;
 a.fetcher=async(url,options={})=>{if(options.method==='PATCH'&&!held){held=true;started();await gate;}return fetcher(url,options);};
 const checkpoint=freshModel();checkpoint.attempts=1;a.queue(checkpoint);const saving=a.flush();await entered;
 const final=structuredClone(checkpoint);final.attempts=2;final.policies.balance.learner.actorAdam.t=8;a.queue(final);
 let finished=false;const end=a.flushLatest().then(r=>{finished=true;return r;});await Promise.resolve();assert.equal(finished,false);assert.equal(s.row.model.attempts,0);
 release();await saving;assert.equal((await end).ok,true);assert.equal(s.row.model.attempts,2);assert.equal(s.row.model.policies.balance.learner.actorAdam.t,8);assert.equal(s.row.revision,3);assert.equal(a.pending,null);assert.equal(a.busy,false);
});
test('automatic final save preserves an offline pending model and retries it after reconnection',async()=>{
 const s=server(),storage=local(),a=make(s,storage);await a.connect(freshModel());const m=freshModel();m.attempts=12;a.queue(m);s.offline(true);
 assert.equal((await a.flushLatest()).ok,false);assert.equal(JSON.parse(storage.getItem('mydesk.robotdog.ppo.v2')).attempts,12);assert.equal(s.row.model.attempts,0);
 s.offline(false);assert.equal((await a.flushLatest()).ok,true);assert.equal(s.row.model.attempts,12);assert.equal(a.pending,null);
});

test('leaving during an earlier upload cannot discard the newer final save on re-entry',async()=>{
 const s=server(),storage=local(),a=make(s,storage);await a.connect(freshModel());const base=a.fetcher;let received;
 a.fetcher=async(url,o={})=>{const response=await base(url,o);if(o.method==='PATCH'){received?.();throw Error('page left after server committed');}return response;};
 const older=freshModel();older.attempts=4;a.queue(older);const entered=new Promise(r=>received=r),flight=a.flush();await entered;
 const final=freshModel();final.attempts=5;a.queue(final);await flight;
 assert.equal(s.row.model.attempts,4);const reopened=make(s,storage),restored=await reopened.connect(freshModel());assert.equal(restored.attempts,5);assert.equal(s.row.model.attempts,5);assert.equal(reopened.pending,null);
});

test('same-page retry after an unacknowledged successful write rebases only its own checkpoint',async()=>{
 const s=server(),storage=local(),a=make(s,storage);await a.connect(freshModel());const base=a.fetcher;let fail=true;
 a.fetcher=async(url,o={})=>{const response=await base(url,o);if(o.method==='PATCH'&&fail){fail=false;throw Error('response lost');}return response;};
 const old=freshModel();old.attempts=7;a.queue(old);assert.equal((await a.flush()).ok,false);
 const latest=freshModel();latest.attempts=8;a.queue(latest);assert.equal((await a.flush()).ok,true);assert.ok(a.pending);assert.equal(a.blocked,false);
 const restored=await make(s,storage).connect(freshModel());assert.equal(restored.attempts,8);assert.equal(s.row.model.attempts,8);
});
