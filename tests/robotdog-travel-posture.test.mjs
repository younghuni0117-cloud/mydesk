import test from 'node:test';import assert from 'node:assert/strict';
import {TravelPosture,averageGaitMetrics,gaitDoesNotRegress} from '../robotdog-rewards.mjs';
import {DogWorld,DOG} from '../robotdog-core.mjs';
import {DogTrainer,freshModel} from '../robotdog-learning.mjs';
import {improvesEvaluation} from '../robotdog-policies.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`),base={dt:.01,enabled:true,forces:[125,125,125,125],pitch:0,height:.58,referenceHeight:.58};
function run(s,seconds,values={}){let result;for(let i=0;i<Math.round(seconds/.01);i++)result=s.step({...base,...values});return result;}
test('one-second front impulse window allows alternating support and does not demand 50:50 balance',()=>{
 const s=new TravelPosture();let r;for(let i=0;i<400;i++)r=s.step({...base,forces:i%40<20?[250,0,0,250]:[0,250,250,0]});near(r.frontFraction,.5);near(r.totalCost,0);assert.ok(s.window.length<=101);
 const uneven=new TravelPosture();r=run(uneven,3,{forces:[55,55,195,195]});near(r.frontFraction,.22);near(r.totalCost,0);
});
test('persistent rear-only support is penalized after window warmup and grace, normal support clears it',()=>{
 const s=new TravelPosture();let r=run(s,1.4,{forces:[0,0,250,250]});near(r.frontCost,0);r=run(s,1.1,{forces:[0,0,250,250]});near(r.frontCost,.3);assert.ok(s.summary().frontDeficitSeconds>0);r=run(s,1.5);near(r.frontCost,0);assert.ok(r.frontFraction>.49);
});
test('brief pitch and crouch do not accrue persistent penalties; combined new costs never exceed one point per simulated second',()=>{
 const s=new TravelPosture();let r=run(s,.4,{pitch:.5,height:.35});near(r.totalCost,0);r=run(s,.1);near(r.tiltDuration,0);near(r.lowDuration,0);near(r.totalCost,0);
 r=run(s,3,{pitch:1,height:.2,forces:[0,0,250,250]});near(r.totalCost,1);assert.ok(s.summary().tiltRate>0);assert.ok(s.summary().lowRate>0);
 const healthy=new TravelPosture();r=run(healthy,3,{pitch:10*Math.PI/180,height:.50});near(r.totalCost,0);
});
test('out-of-scope or perturbation suspension clears timers and windows without erasing diagnostic history',()=>{
 const s=new TravelPosture();run(s,3,{pitch:1,forces:[0,0,250,250]});const before=s.summary().seconds;const r=run(s,.5,{enabled:false});near(r.totalCost,0);assert.equal(r.frontFraction,null);near(s.summary().seconds,before);assert.equal(s.window.length,0);near(run(s,.4,{pitch:1}).tiltCost,0);
 const air=new TravelPosture();near(run(air,3,{forces:[0,0,0,0]}).frontCost,0);
});
test('real contact impulses sum to total foot support and frame copies cannot mutate solver support',()=>{
 const w=new DogWorld({goal:'move',seconds:1});for(let i=0;i<90;i++){w.stepAction(Array(12).fill(0));near(w.support.feet.reduce((s,f)=>s+f,0),w.support.foot);assert.ok(w.support.feet.every(f=>f>=0));near(w.reward,w.ledger.total);}
 assert.ok(w.frame().gait.seconds>0);assert.ok(Number.isFinite(w.frame().gait.frontTrackingError));const expected=w.support.feet[0],frame=w.frame();frame.support.feet[0]=999;near(w.support.feet[0],expected);
});
test('posture guard is restricted to low-speed flat forward motion and excludes hammer recovery',()=>{
 for(const options of [{goal:'move',target:2},{goal:'move',terrain:'steps'},{goal:'backward'},{goal:'stand'}]){const w=new DogWorld({...options,seconds:.3});while(!w.done)w.stepAction(Array(12).fill(0));near(w.frame().gait.seconds,0);}
 const hit=new DogWorld({goal:'move',seconds:.5});hit.kick(1);while(!hit.done)hit.stepAction(Array(12).fill(0));near(hit.frame().gait.seconds,0);
});
test('fixed validation stores gait quality and front actuator diagnostics, with no change to the control solver',async()=>{
 const trainer=new DogTrainer(freshModel(),{goal:'move',evaluationSeconds:.15});await trainer.baseline('forward');const skills=trainer.model.policies.forward.evaluation.skills;assert.ok(skills.straight.gait.seconds>0);near(skills.running.gait.seconds,0);assert.ok(Number.isFinite(skills.straight.gait.frontTrackingError));assert.ok(Number.isFinite(skills.straight.gait.frontJointLimit));
 const a=new DogWorld({goal:'move',seconds:1}),b=new DogWorld({goal:'stand',seconds:1});for(let i=0;i<70;i++){const action=Array.from({length:12},(_,j)=>Math.sin(i*.1+j)*.2);a.stepAction(action);b.stepAction(action);assert.deepEqual(a.q,b.q);assert.deepEqual(a.p,b.p);}
});
test('validation aggregation is exposure weighted and established walking cannot trade posture regressions for score',()=>{
 const good={seconds:6,tiltRate:.1,lowRate:0,frontDeficitRate:0,frontTrackingError:.2},bad={...good,tiltRate:.4};const avg=averageGaitMetrics([{gait:good},{gait:{...bad,seconds:2}}]);near(avg.seconds,4);near(avg.tiltRate,.175);assert.equal(gaitDoesNotRegress(bad,good),false);assert.equal(gaitDoesNotRegress({...good,seconds:1},good),false);assert.equal(gaitDoesNotRegress(good,good),true);
 const previous={score:2,skills:{straight:{score:2,success:1,gait:good}}};assert.equal(improvesEvaluation({score:3,skills:{straight:{score:3,success:1,gait:bad}}},previous),false);assert.equal(improvesEvaluation({score:3,skills:{straight:{score:3,success:1,gait:good}}},previous),true);
 // Early policies may improve from no walking success, while the actual reward still charges posture costs.
 previous.skills.straight.success=0;assert.equal(improvesEvaluation({score:3,skills:{straight:{score:3,success:.25,gait:bad}}},previous),true);
});

test('switching execution goals clears stale gait windows before returning to forward motion',()=>{const w=new DogWorld({goal:'move'});for(let i=0;i<20;i++)w.stepAction(Array(12).fill(0));assert.ok(w.travelPosture.window.length>0);w.setCommand('stand',0);assert.equal(w.travelPosture.window.length,0);w.setCommand('move',.4);near(w.travelPosture.summary().seconds,0);});
