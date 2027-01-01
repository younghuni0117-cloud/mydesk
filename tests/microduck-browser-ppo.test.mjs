// Numerical/component fixtures only; these are not reported as physics or learned policies.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MLP,Random,gae,logProbability,BrowserPPO} from '../microduck-browser/ppo.mjs';
test('ELU MLP backpropagation matches central finite differences for every weight',()=>{const net=new MLP([2,3,2,1],new Random(1),.1),x=Float64Array.from([.7,-.3]),cache=net.forward(x),g=new Float64Array(net.w.length);net.gradient(cache,[.7],g);for(let i=0;i<net.w.length;i++){const old=net.w[i],eps=1e-6;net.w[i]=old+eps;const hi=.7*net.forward(x).y[0];net.w[i]=old-eps;const lo=.7*net.forward(x).y[0];net.w[i]=old;assert.ok(Math.abs(g[i]-(hi-lo)/(2*eps))<1e-7,`weight ${i}`);}});
test('Gaussian mean and log-std score gradients match finite differences',()=>{const z=[.8,-.3],mean=[.1,.2],s=[-.5,-.7],eps=1e-6;for(let i=0;i<2;i++){let a=[...mean],b=[...mean];a[i]+=eps;b[i]-=eps;assert.ok(Math.abs((logProbability(z,a,s)-logProbability(z,b,s))/(2*eps)-(z[i]-mean[i])/Math.exp(2*s[i]))<1e-7);a=[...s];b=[...s];a[i]+=eps;b[i]-=eps;assert.ok(Math.abs((logProbability(z,mean,a)-logProbability(z,mean,b))/(2*eps)-((z[i]-mean[i])**2/Math.exp(2*s[i])-1))<1e-7);}});
test('GAE bootstraps a timeout but not a true termination or a later episode',()=>{const row={reward:1,value:.3,nextValue:10};assert.ok(Math.abs(gae([{...row,terminated:true}]).returns[0]-1)<1e-12);assert.ok(Math.abs(gae([{...row,truncated:true},{reward:100,value:0,nextValue:0,terminated:true}]).returns[0]-10.9)<1e-12);});
test('Checkpoint dimensions and optimizer corruption are rejected',()=>{const policy=new BrowserPPO(),s=policy.snapshot();s.actor=s.actor.slice(1);assert.throws(()=>policy.restore(s));const bad=policy.snapshot();bad.actorAdam.v[0]=-1;assert.throws(()=>policy.restore(bad));});

test('invalid late checkpoint fields do not partially mutate a live policy',()=>{
 const p=new BrowserPPO(),s=p.snapshot(),before=p.snapshot();s.actor[0]=99;s.settings.minibatch=0;
 assert.throws(()=>p.restore(s));assert.deepEqual(p.snapshot(),before);
});
