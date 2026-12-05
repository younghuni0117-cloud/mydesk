import test from 'node:test';import assert from 'node:assert/strict';
import {packModel,unpackModel} from '../robotdog-storage.mjs';
import {freshModel,loadModel,saveModel,MODEL_KEY,trainingContext} from '../robotdog-learning.mjs';
import {DogSharedStore} from '../robotdog-shared.mjs';
const jsonb=value=>Array.isArray(value)?'['+value.map(jsonb).join(', ')+']':value&&typeof value==='object'?'{'+Object.entries(value).map(([k,v])=>JSON.stringify(k)+': '+jsonb(v)).join(', ')+'}':JSON.stringify(value);
export function longModel(){const m=freshModel();m.attempts=10000;const context=trainingContext(.4,6,'flat');m.history=Array.from({length:10000},(_,i)=>({attempt:i+1,policyAttempt:i+1,policy:'balance',reward:(i%97)/3,best:30,terrain:'flat',...(i>=9000?{rewardVersion:'split-policies-v2',goal:'stand',context,update:Math.floor(i/10),level:0}:{})}));m.policies.balance.attempts=10000;m.policies.balance.learner.steps=600000;m.policies.balance.learner.updates=1000;return m;}
test('10,000 training records round trip losslessly and fit the actual 2 MiB JSONB storage limit',()=>{
 const m=longModel(),packed=packModel(m);assert.ok(Buffer.byteLength(jsonb(m))>2097152);assert.ok(Buffer.byteLength(jsonb(packed))<1800000);assert.deepEqual(unpackModel(JSON.parse(JSON.stringify(packed))),m);assert.equal(packed.policies,m.policies);
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};assert.equal(saveModel(m,storage),true);assert.deepEqual(loadModel(storage),m);assert.ok(JSON.parse(data.get(MODEL_KEY)).historyPack);
});
test('legacy ordinary checkpoints and records appended by an older tab still restore fully',()=>{
 const m=longModel();assert.equal(unpackModel(m),m);const packed=packModel(m);packed.history=[{attempt:10001,policyAttempt:10001,policy:'balance',reward:20,best:30}];const restored=unpackModel(packed);assert.equal(restored.history.length,10000);assert.equal(restored.history[0].attempt,2);assert.equal(restored.history.at(-1).attempt,10001);
});
test('pending uploads reuse one compact local checkpoint instead of a second full model in metadata',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem(k,v){const next=new Map(data);next.set(k,v);if([...next].reduce((sum,[k,v])=>sum+2*(k.length+v.length),0)>5*1024*1024)throw Error('quota');data.set(k,v);},removeItem:k=>data.delete(k)};
 const m=longModel(),s=new DogSharedStore({storage});assert.equal(s.queue(m),true);assert.ok(data.get('mydesk.robotdog.sync.v1').length<500);assert.equal(new DogSharedStore({storage}).pending.attempts,10000);assert.deepEqual(loadModel(storage).policies,m.policies);
});
