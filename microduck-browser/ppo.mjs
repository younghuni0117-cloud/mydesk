// Independent CPU PPO for the browser smoke profile. No Torch/PT compatibility claim.
// GAE/Adam organization follows MyDesk's existing robotdog PPO, generalized to ELU MLPs.
const clip=(x,a,b)=>Math.max(a,Math.min(b,x));
export class Random{
 constructor(seed=1){this.state=seed>>>0;}
 uniform(){this.state=(Math.imul(this.state,1664525)+1013904223)>>>0;return(this.state+.5)/4294967296;}
 normal(){return Math.sqrt(-2*Math.log(this.uniform()))*Math.cos(2*Math.PI*this.uniform());}
}
export class MLP{
 constructor(sizes,random,lastScale=.01){this.sizes=[...sizes];this.offsets=[];let length=0;for(let l=0;l<sizes.length-1;l++){this.offsets.push(length);length+=(sizes[l]+1)*sizes[l+1];}this.w=new Float64Array(length);for(let l=0;l<sizes.length-1;l++){const ni=sizes[l],no=sizes[l+1],scale=l===sizes.length-2?lastScale:Math.sqrt(6/(ni+no));for(let o=0;o<no;o++)for(let i=1;i<=ni;i++)this.w[this.offsets[l]+o*(ni+1)+i]=(random.uniform()*2-1)*scale;}}
 forward(input){const layers=[input];for(let l=0;l<this.offsets.length;l++){const ni=this.sizes[l],no=this.sizes[l+1],out=new Float64Array(no),last=l===this.offsets.length-1;for(let o=0;o<no;o++){let p=this.offsets[l]+o*(ni+1),sum=this.w[p++];for(let i=0;i<ni;i++)sum+=this.w[p++]*layers[l][i];out[o]=last||sum>=0?sum:Math.expm1(sum);}layers.push(out);}return{layers,y:layers.at(-1)};}
 gradient(cache,dy,gradient){let delta=Float64Array.from(dy);for(let l=this.offsets.length-1;l>=0;l--){const ni=this.sizes[l],no=this.sizes[l+1],back=new Float64Array(ni),x=cache.layers[l],out=cache.layers[l+1];for(let o=0;o<no;o++){const d=delta[o]*(l===this.offsets.length-1||out[o]>=0?1:out[o]+1);let p=this.offsets[l]+o*(ni+1);gradient[p++]+=d;for(let i=0;i<ni;i++){back[i]+=d*this.w[p];gradient[p++]+=d*x[i];}}delta=back;}}
}
export class Normalizer{
 constructor(n){this.count=0;this.mean=new Float64Array(n);this.m2=new Float64Array(n);}
 apply(values,update=false){if(values.length!==this.mean.length||!Array.from(values).every(Number.isFinite))throw Error('Invalid observation');if(update){this.count++;for(let i=0;i<values.length;i++){const delta=values[i]-this.mean[i];this.mean[i]+=delta/this.count;this.m2[i]+=delta*(values[i]-this.mean[i]);}}return Float64Array.from(values,(x,i)=>clip((x-this.mean[i])/Math.sqrt(this.m2[i]/Math.max(1,this.count)+1e-6),-10,10));}
}
export class Adam{
 constructor(n){this.m=new Float64Array(n);this.v=new Float64Array(n);this.t=0;}
 step(w,g,lr){let square=0;for(const x of g)square+=x*x;const norm=Math.sqrt(square),scale=Math.min(1,1/Math.max(norm,1e-12));this.t++;const b1=1-.9**this.t,b2=1-.999**this.t;for(let i=0;i<w.length;i++){const d=g[i]*scale;this.m[i]=.9*this.m[i]+.1*d;this.v[i]=.999*this.v[i]+.001*d*d;w[i]-=lr*(this.m[i]/b1)/(Math.sqrt(this.v[i]/b2)+1e-8);}return norm;}
}
export function logProbability(z,mean,logStd){let sum=0;for(let i=0;i<z.length;i++){const diff=(z[i]-mean[i])/Math.exp(logStd[i]);sum+=-.5*diff*diff-logStd[i]-.5*Math.log(2*Math.PI);}return sum;}
export function gae(rows,gamma=.99,lambda=.95){let next=0;const advantages=new Float64Array(rows.length),returns=new Float64Array(rows.length);for(let i=rows.length-1;i>=0;i--){const r=rows[i],delta=r.reward+gamma*(r.terminated?0:r.nextValue)-r.value;next=delta+gamma*lambda*(r.terminated||r.truncated?0:1)*next;advantages[i]=next;returns[i]=next+r.value;}return{advantages,returns};}
export class BrowserPPO{
 constructor({seed=1,hidden=[512,256,128],identity='browser-smoke-v1'}={}){this.identity=identity;this.consistentRatioGradient=identity.startsWith('browser-audit-v6:')||identity.startsWith('browser-exploration-v7:')||identity.startsWith('browser-training-v8:')||identity.startsWith('browser-grounded-v9:')||identity.startsWith('browser-balance-v10:');this.random=new Random(seed);this.actor=new MLP([65,...hidden,15],this.random);this.critic=new MLP([65,...hidden,1],this.random,.1);this.logStd=new Float64Array(15).fill(Math.log(.1));this.actorAdam=new Adam(this.actor.w.length);this.criticAdam=new Adam(this.critic.w.length);this.stdAdam=new Adam(15);this.normalizer=new Normalizer(65);this.steps=0;this.updates=0;this.settings={lr:.001,clip:.2,entropy:.01,gamma:.99,lambda:.95,epochs:1,minibatch:12};this.last={};}
 action(raw){const obs=this.normalizer.apply(raw,true),mean=this.actor.forward(obs).y,z=Float64Array.from(mean,(x,i)=>x+Math.exp(this.logStd[i])*this.random.normal());return{obs,z,action:Array.from(z),logp:logProbability(z,mean,this.logStd),value:this.critic.forward(obs).y[0]};}
 value(raw){return this.critic.forward(this.normalizer.apply(raw)).y[0];}
 update(rows,{allowPartial=false}={}){this.ratioDiagnostics={clamped:0,maxAbsLogRatio:0};if(allowPartial?rows.length<1:(rows.length<2||rows.length%this.settings.minibatch))throw Error('Invalid rollout/minibatch');const before=this.actor.w.slice(),{advantages,returns}=gae(rows,this.settings.gamma,this.settings.lambda);let mean=0;for(const v of advantages)mean+=v/rows.length;let variance=0;for(const v of advantages)variance+=(v-mean)**2/rows.length;const normalized=Float64Array.from(advantages,v=>(v-mean)/Math.sqrt(variance+1e-8));let policyLoss=0,valueLoss=0,entropy=0,batches=0,samples=0;
  for(let epoch=0;epoch<this.settings.epochs;epoch++){const order=Array.from({length:rows.length},(_,i)=>i);for(let i=order.length-1;i>0;i--){const j=Math.floor(this.random.uniform()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
   for(let start=0;start<rows.length;start+=this.settings.minibatch){const ids=order.slice(start,start+this.settings.minibatch),ag=new Float64Array(this.actor.w.length),vg=new Float64Array(this.critic.w.length),sg=new Float64Array(15);
    for(const i of ids){const r=rows[i],a=this.actor.forward(r.obs),v=this.critic.forward(r.obs),lp=logProbability(r.z,a.y,this.logStd),logRatio=lp-r.logp,ratio=Math.exp(clip(logRatio,-30,30)),adv=normalized[i],active=(adv>=0?ratio<=1+this.settings.clip:ratio>=1-this.settings.clip)&&(!this.consistentRatioGradient||Math.abs(logRatio)<=30),dlog=active?-adv*ratio:0,dm=new Float64Array(15);policyLoss-=Math.min(ratio*adv,clip(ratio,1-this.settings.clip,1+this.settings.clip)*adv);this.ratioDiagnostics.maxAbsLogRatio=Math.max(this.ratioDiagnostics.maxAbsLogRatio,Math.abs(logRatio));if(Math.abs(logRatio)>30)this.ratioDiagnostics.clamped++;
     for(let j=0;j<15;j++){const diff=r.z[j]-a.y[j],varj=Math.exp(2*this.logStd[j]);dm[j]=dlog*diff/varj/ids.length;sg[j]+=(dlog*(diff*diff/varj-1)-this.settings.entropy)/ids.length;entropy+=(this.logStd[j]+.5*Math.log(2*Math.PI*Math.E))/15;}
     this.actor.gradient(a,dm,ag);this.critic.gradient(v,[(v.y[0]-returns[i])/ids.length],vg);valueLoss+=.5*(v.y[0]-returns[i])**2;samples++;
    }
    this.actorAdam.step(this.actor.w,ag,this.settings.lr);this.criticAdam.step(this.critic.w,vg,this.settings.lr);this.stdAdam.step(this.logStd,sg,this.settings.lr);for(let i=0;i<15;i++)this.logStd[i]=clip(this.logStd[i],-4,1);batches++;
   }
  }
  this.steps+=rows.length;this.updates++;let delta=0;for(let i=0;i<before.length;i++)delta=Math.max(delta,Math.abs(this.actor.w[i]-before[i]));this.last={policyLoss:policyLoss/samples,valueLoss:valueLoss/samples,entropy:entropy/samples,batches,steps:this.steps,updates:this.updates,actorWeightMaxAbsDelta:delta};for(const a of [this.actor.w,this.critic.w,this.logStd])if(!a.every(Number.isFinite))throw Error('Non-finite PPO update');return this.last;
 }
 snapshot(){return{schema:'microduck-browser-ppo-probe-v1',identity:this.identity,actorSizes:[...this.actor.sizes],criticSizes:[...this.critic.sizes],actor:this.actor.w.slice(),critic:this.critic.w.slice(),logStd:this.logStd.slice(),actorAdam:structuredClone(this.actorAdam),criticAdam:structuredClone(this.criticAdam),stdAdam:structuredClone(this.stdAdam),normalizer:structuredClone(this.normalizer),random:this.random.state,steps:this.steps,updates:this.updates,settings:{...this.settings},last:{...this.last}};}
 restore(s){
  if(!s||s.schema!=='microduck-browser-ppo-probe-v1'||s.identity!==this.identity||JSON.stringify(s.actorSizes)!==JSON.stringify(this.actor.sizes)||JSON.stringify(s.criticSizes)!==JSON.stringify(this.critic.sizes))throw Error('Incompatible browser checkpoint');
  const valid=(a,n,positive=false)=>a instanceof Float64Array&&a.length===n&&a.every(x=>Number.isFinite(x)&&(!positive||x>=0));
  for(const [key,dst]of [['actor',this.actor.w],['critic',this.critic.w],['logStd',this.logStd]])if(!valid(s[key],dst.length))throw Error('Invalid checkpoint weights');
  for(const name of ['actorAdam','criticAdam','stdAdam']){const a=s[name];if(!a||!valid(a.m,this[name].m.length)||!valid(a.v,this[name].v.length,true)||!Number.isSafeInteger(a.t)||a.t<0)throw Error('Invalid Adam state');}
  if(!Number.isSafeInteger(s.normalizer?.count)||s.normalizer.count<0||!valid(s.normalizer.mean,65)||!valid(s.normalizer.m2,65,true))throw Error('Invalid normalizer');
  for(const key of ['steps','updates','random'])if(!Number.isSafeInteger(s[key])||s[key]<0)throw Error('Invalid counters');
  if(s.random>4294967295)throw Error('Invalid RNG state');
  const limits={lr:[.000001,.01],clip:[.01,.5],entropy:[0,.1],gamma:[.8,1],lambda:[0,1],epochs:[1,10],minibatch:[2,256]};
  if(!s.settings||Object.keys(s.settings).length!==Object.keys(limits).length)throw Error('Invalid PPO settings');
  for(const [key,[min,max]]of Object.entries(limits))if(!Number.isFinite(s.settings[key])||s.settings[key]<min||s.settings[key]>max||(['epochs','minibatch'].includes(key)&&!Number.isInteger(s.settings[key])))throw Error('Invalid PPO settings');
  if(!s.last||Object.values(s.last).some(x=>!Number.isFinite(x)))throw Error('Invalid metrics');
  // Validate the entire payload before changing any live state.
  this.actor.w.set(s.actor);this.critic.w.set(s.critic);this.logStd.set(s.logStd);
  for(const name of ['actorAdam','criticAdam','stdAdam']){this[name].m.set(s[name].m);this[name].v.set(s[name].v);this[name].t=s[name].t;}
  this.normalizer.count=s.normalizer.count;this.normalizer.mean.set(s.normalizer.mean);this.normalizer.m2.set(s.normalizer.m2);
  this.random.state=s.random;this.steps=s.steps;this.updates=s.updates;this.settings={...s.settings};this.last={...s.last};
 }

}
export async function checkpointHash(s){const arrays=[s.actor,s.critic,s.logStd,s.actorAdam.m,s.actorAdam.v,s.criticAdam.m,s.criticAdam.v,s.stdAdam.m,s.stdAdam.v,s.normalizer.mean,s.normalizer.m2],meta=new TextEncoder().encode(JSON.stringify({schema:s.schema,identity:s.identity,actorSizes:s.actorSizes,criticSizes:s.criticSizes,t:[s.actorAdam.t,s.criticAdam.t,s.stdAdam.t],count:s.normalizer.count,random:s.random,steps:s.steps,updates:s.updates,settings:s.settings,last:s.last}));const bytes=new Uint8Array(arrays.reduce((n,a)=>n+a.byteLength,meta.byteLength));let offset=0;for(const a of arrays){bytes.set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),offset);offset+=a.byteLength;}bytes.set(meta,offset);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
