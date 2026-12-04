import test from 'node:test';import assert from 'node:assert/strict';
import {DogTrainer,freshModel,saveModel,loadModel,rolloutSteps,ROLLOUT_CHOICES} from '../robotdog-learning.mjs';
test('collection size validates supported settings and persists without resetting learned state',()=>{
 for(const n of ROLLOUT_CHOICES)assert.equal(rolloutSteps(String(n)),n);
 for(const n of [null,0,50,513,Infinity,'broken'])assert.equal(rolloutSteps(n),512);
 const m=freshModel();m.rolloutSteps=1024;m.attempts=7;m.policies.balance.learner.actorAdam.t=8;const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};assert.ok(saveModel(m,storage));assert.deepEqual(loadModel(storage),m);assert.equal(new DogTrainer(m).options.rolloutSteps,1024);assert.equal(new DogTrainer(m,{rolloutSteps:128}).options.rolloutSteps,128);
});
test('selected collection size governs real PPO updates at episode boundaries and prevents partial updates',async()=>{
 const t=new DogTrainer(freshModel(),{seconds:1,evaluationSeconds:.1,rolloutSteps:128}),progress=[];t.onPipeline=p=>progress.push(p);
 await t.trial();assert.equal(t.buffers.balance.length,30);assert.equal(await t.update(),false);assert.equal(t.buffers.balance.length,30);
 for(let i=0;i<3;i++)await t.trial();assert.equal(t.engines.balance.updates,0);assert.equal(t.buffers.balance.length,120);
 await t.trial();assert.equal(t.engines.balance.updates,1);assert.equal(t.buffers.balance.length,0);assert.ok(progress.some(p=>p.phase==='update'&&p.collected===150&&p.target===128));assert.equal(t.model.rolloutSteps,128);
});
