import test from 'node:test';
import assert from 'node:assert/strict';
import {DogTrainer,freshModel,loadModel,MODEL_KEY,MOBILE_PPO} from '../robotdog-learning.mjs';
import {DogPPO,logProbability} from '../robotdog-ppo.mjs';
import {DogWorld} from '../robotdog-core.mjs';
test('mobile rollout enforces 512 rows, retains short leftovers, and evaluates only every fifth update',async()=>{
 const t=new DogTrainer(freshModel(),{evaluationSeconds:.1,seconds:1});let evaluations=0;const actual=t.evaluateScheduled.bind(t);t.evaluateScheduled=async(...args)=>{evaluations++;return actual(...args);};
 const phases=[];t.onPipeline=p=>phases.push(p);await t.trial();const short=t.buffers.balance.length;
 assert.ok(short>0&&short<512);assert.equal(await t.update(),false);assert.equal(t.buffers.balance.length,short);
 // Actual collected transitions are sufficient to exercise optimizer scheduling repeatedly.
 const rows=structuredClone(t.buffers.balance);while(!t.engines.balance.updates)await t.trial();
 assert.equal(evaluations,1);assert.ok(phases.some(p=>p.phase==='update'&&p.batch>0));
 for(let i=1;i<5;i++){const actor=t.engines.balance;t.buffers.balance=Array.from({length:512},(_,j)=>{const r=structuredClone(rows[j%rows.length]);r.logp=logProbability(r.z,actor.actor.forward(r.obs).y,actor.logStd);return r;});await t.update();assert.equal(evaluations,i===4?2:1);}
 const decision=phases.find(p=>p.phase==='decision');assert.equal(decision.scoreGain,decision.candidateScore-decision.retainedScore);assert.equal(t.model.policies.balance.lastDecision.scoreGain,decision.scoreGain);assert.equal(t.engines.balance.updates,5);assert.ok(phases.some(p=>p.phase==='decision'&&typeof p.retained==='boolean'));assert.equal(t.pipelineState.cycle,2);assert.equal(t.pipelineState.completedUpdates,0);assert.equal(MOBILE_PPO.evaluationSeeds.length,4);assert.equal(MOBILE_PPO.evaluationSeconds,6);
});
test('KL is measured against the updated policy over the complete rollout and stops at target threshold',()=>{
 const p=new DogPPO(),obs=new DogWorld().observations();const rows=Array.from({length:512},(_,i)=>{const a=p.action(obs);return{obs,...a,reward:i%2?1:-1,nextValue:0,terminated:false,truncated:true};});p.settings.targetKL=1e-12;p.settings.lr=.003;let batches=0;for(const progress of p.update(rows)){batches++;assert.ok(progress.batch<=8);}
 const kl=rows.reduce((s,r)=>s+r.logp-logProbability(r.z,p.actor.forward(r.obs).y,p.logStd),0)/rows.length;
 assert.ok(Math.abs(p.last.kl-kl)<1e-10);assert.ok(p.last.earlyStopped);assert.ok(batches<32);assert.equal(new DogPPO().settings.targetKL,.01);
});
test('same-rig previous epoch resets weights, optimizers, history and pending uploads while retaining settings',()=>{
 const old=freshModel();old.trainingEpoch='menagerie-spot-20261122';old.attempts=123;old.history=[{attempt:123,reward:9,best:8}];old.seconds=17;old.terrain='barkour';old.policies.balance.learner.actorAdam.t=55;
 const data=new Map([[MODEL_KEY,JSON.stringify(old)],['mydesk.robotdog.sync.v1',JSON.stringify({pending:old})],['mydesk.calendar.family','keep']]);const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const m=loadModel(storage);assert.equal(m.attempts,0);assert.equal(m.history.length,0);assert.equal(m.seconds,17);assert.equal(m.terrain,'barkour');assert.ok(Object.values(m.policies).every(p=>p.learner.actorAdam.t===0&&p.learner.updates===0&&p.attempts===0));assert.equal(data.has('mydesk.robotdog.sync.v1'),false);assert.equal(data.get('mydesk.calendar.family'),'keep');
});
