import {seeded} from './geometry.mjs';
import {ACTIONS,FEATURES} from './mesh.mjs?v=globalsize8';

const hidden=24;
export function observation(candidates){
  return Array.from({length:ACTIONS},(_,i)=>candidates[i]?.valid?candidates[i].features:null);
}
export const baseline=candidates=>candidates.reduce((best,candidate,index)=>
  candidate.valid&&(best<0||candidate.score>candidates[best].score)?index:best,-1);
const clone=net=>structuredClone(net);
function forward(net,x){
  const activations=net.w.map((row,i)=>Math.tanh(row.reduce((sum,v,j)=>sum+v*x[j],net.b[i])));
  const value=activations.reduce((sum,a,i)=>sum+a*net.out[i],net.bias);
  return {activations,value};
}
export class DQN {
  constructor(settings,checkpoint){
    this.settings=settings;
    this.random=seeded(settings.seed);
    const draw=()=>this.random()*.3-.15;
    this.net={w:Array.from({length:hidden},()=>Array.from({length:FEATURES},draw)),b:Array(hidden).fill(0),out:Array.from({length:hidden},draw),bias:0};
    this.initial=clone(this.net);this.target=clone(this.net);this.updates=0;
    this.replay=[];this.cursor=0;
    if(checkpoint){
      this.net=clone(checkpoint.net);this.initial=clone(checkpoint.initial);this.target=clone(checkpoint.target);
      this.updates=checkpoint.updates;this.replay=structuredClone(checkpoint.replay||[]).slice(-settings.buffer);
      this.cursor=(checkpoint.cursor||0)%settings.buffer;
      if(checkpoint.randomState!==undefined)this.random=seeded(checkpoint.randomState);
    }
  }
  select(state, exploration=0, net=this.net, prior=null){
    const valid=state.flatMap((features,i)=>features?[i]:[]);
    if(!valid.length)return -1;
    if(exploration>0&&this.random()<exploration)return valid[Math.floor(this.random()*valid.length)];
    const score=i=>forward(net,state[i]).value+(prior?.[i]??0);
    return valid.reduce((best,i)=>score(i)>score(best)?i:best);
  }
  learn(state,index,reward,next,terminal,minReplay=16){
    const limit=this.settings.buffer;
    const experience={x:state[index],reward,next,terminal};
    if(this.replay.length<limit)this.replay.push(experience);
    else{this.replay[this.cursor]=experience;this.cursor=(this.cursor+1)%limit;}
    if(this.replay.length<minReplay)return;
    for(let i=0;i<6;i++){
      const item=this.replay[Math.floor(this.random()*this.replay.length)];
      const best=item.terminal?-1:this.select(item.next,0,this.target);
      const expected=item.reward+(best<0?0:this.settings.gamma*forward(this.target,item.next[best]).value);
      const {activations,value}=forward(this.net,item.x);
      const delta=Math.max(-1,Math.min(1,expected-value))*this.settings.rate/6;
      for(let k=0;k<hidden;k++){
        const grad=delta*this.net.out[k]*(1-activations[k]**2);
        for(let j=0;j<FEATURES;j++)this.net.w[k][j]+=grad*item.x[j];
        this.net.b[k]+=grad;this.net.out[k]+=delta*activations[k];
      }
      this.net.bias+=delta;
    }
    if(++this.updates%120===0)this.target=clone(this.net);
  }
  checkpoint(){
    return {net:this.net,initial:this.initial,target:this.target,updates:this.updates,replay:this.replay,cursor:this.cursor,randomState:this.random.state()};
  }
}
export function validateCheckpoint(model){
  const vector=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(Number.isFinite);
  const net=x=>x&&vector(x.b,hidden)&&vector(x.out,hidden)&&Number.isFinite(x.bias)&&Array.isArray(x.w)&&x.w.length===hidden&&x.w.every(row=>vector(row,FEATURES));
  if(!model||![model.net,model.initial,model.target].every(net)||!Number.isSafeInteger(model.updates)||model.updates<0||
    (model.randomState!==undefined&&(!Number.isInteger(model.randomState)||model.randomState<0||model.randomState>0xffffffff))||
    (model.cursor!==undefined&&(!Number.isInteger(model.cursor)||model.cursor<0))||
    (model.replay!==undefined&&(!Array.isArray(model.replay)||model.replay.length>10000||!model.replay.every(x=>x&&vector(x.x,FEATURES)&&Number.isFinite(x.reward)&&typeof x.terminal==='boolean'&&Array.isArray(x.next)&&x.next.length===ACTIONS&&x.next.every(s=>s===null||vector(s,FEATURES))))))throw Error('지원하지 않는 DQN 모델입니다.');
  return model;
}
