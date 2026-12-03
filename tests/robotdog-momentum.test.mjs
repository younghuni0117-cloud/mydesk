import test from 'node:test';import assert from 'node:assert/strict';
import {DogWorld,DOG,headingVelocity} from '../robotdog-core.mjs';import {angularMomentum} from '../robotdog-dynamics.mjs';
const near=(a,b,e=1e-7)=>assert.ok(Math.abs(a-b)<e,`${a} != ${b}`);
test('airborne articulated motors preserve total angular momentum and ballistic COM without spin clamps',()=>{
 const w=new DogWorld({goal:'recover',seconds:3});w.setPose({p:[0,30,0],a:[.2,.3,.1]});w.w=[.4,-.3,.2];const initial=angularMomentum(w),start=[...w.com];let maxSpin=0;
 for(let i=0;i<120;i++){w.stepAction(Array.from({length:12},(_,k)=>Math.sin(i*.13+k)*.5));angularMomentum(w).forEach((v,k)=>near(v,initial[k]));maxSpin=Math.max(maxSpin,Math.hypot(...w.w));near(w.v[1],-(i+1)*DOG.dt*DOG.gravity);near(w.com[0],start[0]);near(w.com[2],start[2]);}
 assert.ok(maxSpin<4,`unexpected motor-driven spin ${maxSpin}`);
});
test('fixed airborne targets settle instead of sustaining oscillations in the coupled PD drive',()=>{
 const w=new DogWorld({goal:'recover',seconds:3});w.setPose({p:[0,100,0],a:[0,0,0]});const action=Array.from({length:12},(_,i)=>i%3===0?.2:-.2);
 for(let i=0;i<240;i++)w.stepAction(action);
 assert.ok(Math.max(...w.dq.map(Math.abs))<.03);assert.ok(Math.hypot(...w.w)<.03);angularMomentum(w).forEach(v=>near(v,0));
});

test('somersault vertical motion cannot earn ground-plane progress',()=>{for(const a of [[0,0,0],[1.2,.3,.8],[Math.PI,1,1.5]]){near(headingVelocity([0,10,0],a)[0],0);near(headingVelocity([0,-10,0],a)[0],0);}near(headingVelocity([1,0,0],[0,0,.8])[0],1);});
