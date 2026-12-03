import test from 'node:test';
import assert from 'node:assert/strict';
import {PUBLIC_TERRAINS,publicSurface} from '../robotdog-heightfield.mjs';
import {TERRAINS,terrainKind,terrainStyle,surface,terrainRocks} from '../robotdog-terrain.mjs';
import {DogWorld} from '../robotdog-core.mjs';
import {logProbability,logTanhJacobian,entropy} from '../robotdog-ppo.mjs';
const near=(a,b,t=1e-6)=>assert.ok(Math.abs(a-b)<t,`${a} != ${b}`);
test('public heightfields have finite normalized normals, matching analytic gradients and no extra rocks',()=>{
 for(const [kind,spec] of Object.entries(PUBLIC_TERRAINS)){
  assert.equal(terrainKind(kind),kind);assert.ok(TERRAINS[kind]);assert.ok(terrainStyle(kind).ground);assert.equal(terrainRocks(kind,0,0).length,0);
  for(const x of [-100,-14,-8,-.373,0,.413,8,14,100])for(const z of [-35,-.287,0,.619,35]){
   const s=surface(kind,x,z),e=1e-6;
   assert.ok(Object.values(s).flat().every(Number.isFinite));near(Math.hypot(...s.normal),1);
   near(s.height,publicSurface(kind,x,z).height);assert.ok(Math.abs(s.height)<=spec.amplitude/2+1e-6);
   near(s.dx,(surface(kind,x+e,z).height-surface(kind,x-e,z).height)/(2*e),2e-5);
   near(s.dz,(surface(kind,x,z+e).height-surface(kind,x,z-e).height)/(2*e),2e-5);
  }
 }
});
test('Barkour easy variant retains source shape at lower height',()=>{for(let i=-20;i<20;i++){const a=surface('barkour',i*.33,i*.19),b=surface('barkourEasy',i*.33,i*.19);for(const k of ['height','dx','dz'])near(b[k],a[k]*.22/.65);}});
test('every imported terrain runs real physics with finite rewards and observations',()=>{
 for(const terrain of Object.keys(PUBLIC_TERRAINS))for(const goal of ['stand','move','backward','turn','recover']){
  const w=new DogWorld({terrain,goal,seconds:.3,seed:491,jitter:true});
  while(!w.done)w.stepAction(Array(12).fill(0));
  assert.equal(w.frame().terrain,terrain);assert.ok(Number.isFinite(w.reward));assert.ok(w.observations().every(Number.isFinite));
  near(w.ledger.total,w.reward);
 }
});
test('saturated tanh actions have finite symmetric probability correction and entropy',()=>{
 for(const z of [0,1,20,400,1000]){near(logTanhJacobian(z),logTanhJacobian(-z));assert.ok(Number.isFinite(logProbability([-z],[0],[-1])));assert.ok(Number.isFinite(entropy(-z,-1).value));}
 near(logTanhJacobian(.3),Math.log(1-Math.tanh(.3)**2));
});

import {improvesEvaluation} from '../robotdog-policies.mjs';
test('higher reward never adopts a policy that loses measured task success',()=>{
 const old={score:10,skills:{straight:{score:10,success:1},left:{score:10,success:.5}}};
 const candidate={score:12,skills:{straight:{score:12,success:1},left:{score:12,success:.5}}};
 assert.equal(improvesEvaluation(candidate,old),true);
 assert.equal(improvesEvaluation({...candidate,skills:{...candidate.skills,left:{score:20,success:0}}},old),false);
 assert.equal(improvesEvaluation({...candidate,skills:{straight:candidate.skills.straight}},old),false);
 assert.equal(improvesEvaluation({...candidate,skills:{...candidate.skills,left:{score:7,success:1}}},old),false);
 assert.equal(improvesEvaluation({...candidate,score:NaN},old),false);
});
