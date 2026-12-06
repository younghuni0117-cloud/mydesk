import test from 'node:test';import assert from 'node:assert/strict';
import {evaluationPlan,DogTrainer,freshModel,saveModel,loadModel} from '../robotdog-learning.mjs';
import {evaluationCases} from '../robotdog-policies.mjs';
test('forward quick checks reduce nominal work by 75 percent and full checks recur every five validation cycles',()=>{
 for(const updates of [0,5,10,15,20,30,35,40,45]){const p=evaluationPlan('forward',updates);assert.equal(p.mode,'quick');assert.equal(p.seconds,3);assert.equal(p.seeds.length*evaluationCases('forward').length,8);assert.equal(p.seconds*p.seeds.length*4,24);}
 for(const updates of [25,50,75]){const p=evaluationPlan('forward',updates);assert.equal(p.mode,'full');assert.equal(p.seconds,6);assert.equal(p.seeds.length*4,16);}
 assert.equal(evaluationPlan('recovery').seconds,20);for(const id of ['balance','backward','turn']){assert.equal(evaluationPlan(id).seeds.length,4);assert.equal(evaluationPlan(id).seconds,6);}assert.equal(evaluationPlan('forward',25,.1).seconds,.1);
});
test('real rollouts and progress totals follow the selected bank and preserve all four forward conditions',async()=>{
 const t=new DogTrainer(freshModel(),{goal:'move',evaluationSeconds:.1}),observed=[],reports=[];t.onObservation=o=>{if(o.frame.time===0)observed.push(o.frame);};t.onPipeline=p=>reports.push(p);
 const quick=await t.evaluateScheduled(t.model.policies.forward.weights,'forward');assert.equal(observed.length,8);assert.equal(new Set(observed.map(f=>f.episodeId.split(':')[0])).size,2);assert.equal(quick.validation.total,8);assert.equal(Object.keys(quick.skills).length,4);assert.ok(reports.some(p=>p.evaluationTotal===8&&p.evaluationMode==='quick'));
 observed.length=0;const full=await t.evaluateScheduled(t.model.policies.forward.weights,'forward',evaluationPlan('forward',25,.1));assert.equal(observed.length,16);assert.equal(full.validation.total,16);assert.equal(new Set(observed.map(f=>f.episodeId.split(':')[0])).size,4);assert.ok(reports.some(p=>p.evaluationTotal===16&&p.evaluationMode==='full'));
});
function mockedTrainer(delta=1){const t=new DogTrainer(freshModel(),{goal:'move',rolloutSteps:128}),calls=[];t.engines.forward.updates=24;t.engines.forward.update=function*(){this.updates++;this.actor.w[0]+=delta;yield{epoch:1,batch:1,batches:1};};t.evaluateScheduled=async(weights,id,plan=t.plan(id))=>{calls.push({mode:plan.mode,weight:weights[0]});return{score:weights[0],success:0,validation:plan,skills:{straight:{score:weights[0],success:0}}};};t.buffers.forward=Array(128).fill({});return{t,calls};}
test('switching to full validation re-evaluates the retained policy on the same bank before comparing the candidate',async()=>{
 const{t,calls}=mockedTrainer();const original=t.model.policies.forward.weights[0];await t.update('forward');assert.deepEqual(calls,[{mode:'quick',weight:original},{mode:'full',weight:original},{mode:'full',weight:original+1}]);assert.equal(t.model.policies.forward.lastDecision.scoreGain,1);assert.equal(t.model.policies.forward.lastDecision.validation.mode,'full');assert.equal(t.model.policies.forward.lastDecision.retained,true);
 // Adoption invalidates banks from older weights; subsequent identical baselines are reused.
 await t.baseline('forward',evaluationPlan('forward',30));assert.deepEqual(calls.at(-1),{mode:'quick',weight:original+1});const count=calls.length;await t.baseline('forward',evaluationPlan('forward',30));assert.equal(calls.length,count);
 const next=t.checkpoint(),data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};assert.ok(saveModel(next,storage));assert.equal(loadModel(storage).policies.forward.weights[0],original+1);
});
test('rejecting a candidate retains valid cached scores and original weights across bank switches',async()=>{
 const{t,calls}=mockedTrainer(-1);const original=t.model.policies.forward.weights[0];await t.update('forward');assert.equal(t.model.policies.forward.lastDecision.retained,false);assert.equal(t.model.policies.forward.weights[0],original);const count=calls.length;await t.baseline('forward',evaluationPlan('forward',30));assert.equal(calls.length,count);assert.equal(t.best,original);
});
test('default quick worlds really use three simulation seconds',()=>{const t=new DogTrainer(freshModel(),{goal:'move'});let frame;t.onObservation=o=>frame=o.frame;const run=t.evaluationRollouts(t.model.policies.forward.weights,'forward');run.next();assert.equal(frame.episodeSeconds,3);run.return();});
