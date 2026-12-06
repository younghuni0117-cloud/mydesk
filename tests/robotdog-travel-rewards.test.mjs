import test from 'node:test';
import assert from 'node:assert/strict';
import {travelAssessment,footSlipCost,travelEffortCost,levelAssessment,travelProgress,TRAVEL_REWARD_VERSION} from '../robotdog-rewards.mjs';
import {DogWorld,DOG} from '../robotdog-core.mjs';
import {DogTrainer,freshModel,trainingContext,saveModel,loadModel} from '../robotdog-learning.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
test('slow forward and backward commands have no idle cost at or above target, and stopped tracking is distinguishable',()=>{
 for(const target of [.1,.2,.4,1,3,-.1,-.4,-1]){
  const exact=travelAssessment(target,0,target),stopped=travelAssessment(0,0,target),wrong=travelAssessment(-target,0,target);
  near(exact.idle,0);near(exact.tracking,1);assert.ok(stopped.tracking<.22);assert.ok(stopped.idle>0);assert.ok(wrong.idle>=stopped.idle);assert.ok(wrong.tracking<stopped.tracking);
  near(travelAssessment(target*1.1,0,target).idle,0);
 }
});
test('travel permits small terrain-relative pitch without stacking gates, but still penalizes large tilt',()=>{
 const state={rear:[-.3,.6,0],front:[.3,.6,0],goal:'move',speed:.4,target:.4,potential:1,up:1,supported:1};
 for(const goal of ['move','backward'])for(const angle of [-10,-5,0,5,10]){const r=levelAssessment({...state,goal,speed:goal==='backward'?-.4:.4,front:[.3,.6+.6*Math.tan(angle*Math.PI/180),0]});near(r.gate,1);near(r.penalty,0);near(r.bonus,2);}
 const large=levelAssessment({...state,front:[.3,.6+.6*Math.tan(Math.PI/6),0]});assert.ok(large.penalty>3);assert.ok(large.bonus<.1);
 const sloped=levelAssessment({...state,front:[.3,.8,0],groundRear:0,groundFront:.2});near(sloped.penalty,0);near(sloped.bonus,2);
});
test('slip is tangential world-space motion of sustained contacts, excluding swing, touchdown and ground-normal motion',()=>{
 const p=Array.from({length:4},()=>[0,0,0]),contacts=Array(4).fill(true),none=Array(4).fill(false),normals=Array.from({length:4},()=>[0,1,0]),move=Array.from({length:4},()=>[.01,0,0]);
 near(footSlipCost(p,p,contacts,contacts,normals,.01),0);near(footSlipCost(p,move,none,contacts,normals,.01),0);near(footSlipCost(p,move,contacts,none,normals,.01),0);near(footSlipCost(p,Array.from({length:4},()=>[0,.01,0]),contacts,contacts,normals,.01),0);near(footSlipCost(p,move,contacts,contacts,normals,.01),.5);
 const n=[Math.SQRT1_2,Math.SQRT1_2,0];near(footSlipCost(p,Array.from({length:4},()=>n.map(x=>x*.01)),contacts,contacts,Array(4).fill(n),.01),0);
 assert.ok(footSlipCost(p,Array.from({length:4},()=>[10,0,0]),contacts,contacts,normals,.01)<=.5);
});
test('travel torque cost uses a meaningful reference with a bounded penalty',()=>{near(travelEffortCost(Array(12).fill(0)),0);near(travelEffortCost(Array(12).fill(80)),.02);assert.ok(travelEffortCost(Array(12).fill(10))>.00001);near(travelEffortCost(Array(12).fill(1000)),.08);});
test('real travel physics accrues slip and torque costs in the actual PPO reward ledger without adding forces',()=>{
 const w=new DogWorld({goal:'move',seconds:1}),other=new DogWorld({goal:'stand',seconds:1});let slip=false;
 for(let i=0;i<60;i++){const action=Array.from({length:12},(_,j)=>Math.sin(i*.2+j)*.3);w.stepAction(action);other.stepAction(action);assert.deepEqual(w.q,other.q);assert.deepEqual(w.p,other.p);near(w.reward,w.ledger.total);const effort=w.ledger.pending.get('effort-');assert.ok(!effort||effort.value<=0);slip ||= !!w.ledger.pending.get('footSlip-');}
 assert.ok(slip);assert.ok(Number.isFinite(w.reward));
});
test('reward protocol archives old score summaries while preserving policies, optimizer, curriculum, counts and history',async()=>{
 const m=freshModel(),p=m.policies.forward;p.rewardProtocol='old';p.recent=[8,9];p.reward=8.5;p.best=9;p.attempts=17;p.learner.actorAdam.m[0]=.123;m.attempts=17;m.history=[{attempt:17,reward:8,best:9,rewardVersion:'old'}];
 const weights=structuredClone(p.weights),learner=structuredClone(p.learner),curriculum=structuredClone(p.curriculum),trainer=new DogTrainer(m,{goal:'move',evaluationSeconds:.05});await trainer.baseline('forward');const next=trainer.checkpoint(),np=next.policies.forward;
 assert.equal(np.rewardProtocol,TRAVEL_REWARD_VERSION);assert.deepEqual(np.previousTravelSummary.recent,[8,9]);assert.deepEqual(np.recent,[]);assert.deepEqual(np.weights,weights);assert.deepEqual(np.learner,learner);assert.deepEqual(np.curriculum,curriculum);assert.equal(np.attempts,17);assert.deepEqual(next.history,m.history);assert.equal(m.policies.forward.rewardProtocol,'old');
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};assert.ok(saveModel(next,storage));assert.deepEqual(loadModel(storage).policies.forward.weights,weights);assert.ok(trainingContext(.4,6,'flat','move').includes(TRAVEL_REWARD_VERSION));assert.ok(!trainingContext(.4,6,'flat','stand').includes(TRAVEL_REWARD_VERSION));
 // A resumed current-protocol model does not archive its fresh scores again.
 np.recent=[3];const resumed=new DogTrainer(next,{goal:'move',evaluationSeconds:.05});await resumed.baseline('forward');assert.deepEqual(resumed.model.policies.forward.recent,[3]);
});

test('travel progress cannot prefer uncontrolled overspeed and reverse movement remains a cost',()=>{
 for(const command of [.1,.4,2,-.1,-.4]){const dt=DOG.dt,exact=travelProgress(command*dt,command,dt),fast=travelProgress(command*10*dt,command,dt),reverse=travelProgress(-command*dt,command,dt);near(exact,fast);assert.ok(exact>0);assert.ok(reverse<0);}
});

test('forward earns up to three points per half metre while backward scale and speed cap are preserved',()=>{
 let half=0,reverse=0,backward=0;for(let i=0;i<150;i++){half+=travelProgress(.4*DOG.dt,.4,DOG.dt);reverse+=travelProgress(-.4*DOG.dt,.4,DOG.dt);backward+=travelProgress(-.4*DOG.dt,-.4,DOG.dt);}near(half,3);near(half*2,6);near(reverse,-3);near(backward,1.5);
 near(travelProgress(.4*DOG.dt*10,.4,DOG.dt),travelProgress(.4*DOG.dt,.4,DOG.dt));
});
