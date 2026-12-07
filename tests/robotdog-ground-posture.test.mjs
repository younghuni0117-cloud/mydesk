import test from 'node:test';import assert from 'node:assert/strict';
import {groundPlane,planeHeight,terrainPosture,fallAssessment} from '../robotdog-ground.mjs';
import {DogWorld,DOG} from '../robotdog-core.mjs';import {DogTrainer,freshModel,saveModel,loadModel} from '../robotdog-learning.mjs';import {TRAVEL_REWARD_VERSION} from '../robotdog-rewards.mjs';
const near=(a,b,e=1e-8)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
test('nine-point plane fits both slope axes independent of yaw and rejects one isolated obstacle',()=>{
 for(const yaw of [0,.7,1.57]){let count=0;const x=3,z=4,c=Math.cos(yaw),s=Math.sin(yaw),outlier=[x+.45*c+.3*s,z-.45*s+.3*c],sample=(x,z)=>{count++;return{height:.2*x+.1*z+2+(Math.hypot(x-outlier[0],z-outlier[1])<1e-7?3:0)};},p=groundPlane(sample,x,z,yaw);assert.equal(count,9);near(p.dx,.2);near(p.dz,.1);near(p.height,3);near(planeHeight(p,4,5),3.3);}
 const edge=groundPlane((x,z)=>({height:100*x-50*z}),0,0);assert.ok(edge.normal[1]>=Math.SQRT1_2-1e-9);
});
test('terrain-aligned uphill, downhill and side-slope posture earns the same potential as level ground',()=>{
 const flat=terrainPosture(groundPlane(()=>({height:0}),0,0),[0,1,0],[0,0,1],[0,.55,0]);
 for(const [dx,dz]of[[.577,0],[-.577,0],[0,.577],[0,-.577]]){const p=groundPlane((x,z)=>({height:dx*x+dz*z}),0,0),n=p.normal,right=dz?[0,-n[2],n[1]]:[0,0,1],aligned=terrainPosture(p,n,right,n.map(v=>v*.55));near(aligned.potential,flat.potential);near(aligned.up,1);near(aligned.roll,0);assert.ok(aligned.gravityUp>.8);const vertical=terrainPosture(p,[0,1,0],[0,0,1],[0,.55/p.normal[1],0]);assert.ok(vertical.potential<aligned.potential);}
});
test('relative lateral tilt is measurable while gravity prevents a lying body from appearing upright on a steep reference',()=>{
 const p=groundPlane(()=>({height:0}),0,0),a=.4,state=terrainPosture(p,[0,Math.cos(a),Math.sin(a)],[0,-Math.sin(a),Math.cos(a)],[0,.55,0]);near(Math.abs(state.roll),a);const slope=groundPlane(x=>({height:x}),0,0),lying=terrainPosture(slope,[1,0,0],[0,0,1],[0,1,0]);near(lying.potential,0);
});
test('fall assessment preserves gravity-based flips and detects sustained belly support without confusing healthy slope support or knee bracing',()=>{
 const weight=DOG.mass*DOG.gravity;assert.equal(fallAssessment({gravityUp:.05,terrainUp:.9,height:100,weight}).eligible,true);assert.equal(fallAssessment({gravityUp:1,terrainUp:1,height:.15,bodyForce:weight*.8,footForce:weight*.1,weight}).eligible,true);assert.equal(fallAssessment({gravityUp:.707,terrainUp:1,height:.55,footForce:weight,weight}).eligible,false);assert.equal(fallAssessment({gravityUp:1,terrainUp:1,height:.2,bodyForce:0,footForce:0,weight}).eligible,false);
});
test('real slope worlds align observations, stance success and rewards to their ground reference without applying forces',()=>{
 const flat=new DogWorld({goal:'stand',terrain:'flat'}),up=new DogWorld({goal:'stand',terrain:'uphill'}),down=new DogWorld({goal:'stand',terrain:'downhill'});for(const w of [up,down]){near(w.terrainState().up,1);assert.ok(Math.abs(w.posePotential()-flat.posePotential())<.01);near(w.observations()[2],1);near(w.assessStand().posePenalty,0);for(let i=0;i<8;i++)w.stepAction(Array(12).fill(0));assert.equal(w.assessStand().safe,true);assert.ok(w.frame().terrainPosture);assert.ok(w.support.body>=0);near(w.reward,w.ledger.total);}
 const a=new DogWorld({goal:'move',terrain:'uphill',seconds:.5}),b=new DogWorld({goal:'stand',terrain:'uphill',seconds:.5});for(let i=0;i<40;i++){const action=Array.from({length:12},(_,j)=>Math.sin(i*.1+j)*.2);a.stepAction(action);b.stepAction(action);assert.deepEqual(a.q,b.q);assert.deepEqual(a.p,b.p);}
});
test('ground reference sampling is cached at 20Hz and explicit pose changes invalidate it',()=>{const w=new DogWorld({terrain:'uphill'}),first=w.terrainReference();w.stepAction(Array(12).fill(0));assert.equal(w.terrainReference(),first);for(let i=0;i<6;i++)w.stepAction(Array(12).fill(0));assert.notEqual(w.terrainReference(),first);const prior=w.terrainReference();w.setPose({p:[2,2,0]});assert.notEqual(w.terrainReference(),prior);});
test('posture reward upgrades retain balance weights, optimizer, counts and historical records',async()=>{
 const m=freshModel(),p=m.policies.balance;p.rewardProtocol='old';p.reward=7;p.recent=[7];p.attempts=42;p.learner.actorAdam.m[0]=.125;m.attempts=42;m.history=[{attempt:42,policy:'balance',policyAttempt:42,reward:7,best:8}];const before=structuredClone(p),t=new DogTrainer(m,{goal:'stand',evaluationSeconds:.1});await t.baseline('balance');const next=t.checkpoint();assert.equal(next.policies.balance.rewardProtocol,TRAVEL_REWARD_VERSION);assert.deepEqual(next.policies.balance.weights,before.weights);assert.deepEqual(next.policies.balance.learner,before.learner);assert.equal(next.policies.balance.attempts,42);assert.deepEqual(next.history,m.history);assert.equal(next.policies.balance.previousRewardSummary.reward,7);
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};assert.ok(saveModel(next,storage));assert.deepEqual(loadModel(storage).policies.balance.weights,before.weights);
});
