import {library,randomGeometry} from './geometry.mjs';
import {MeshEnvironment} from './mesh.mjs?v=remesh4';
import {DQN,baseline,observation} from './agent.mjs?v=remesh4';

let control;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const publish=(type,data={})=>postMessage({type,...data});
onmessage=({data})=>{
  if(data.type==='run'){
    if(control)return;
    const job={paused:false,stopped:false,speed:data.speed,visual:data.visual,started:performance.now(),pausedFor:0};
    control=job;
    run(data,job).catch(error=>publish('error',{message:error.message})).finally(()=>{control=null;publish('idle');});
  }else if(control){
    if(data.type==='pause'&&!control.paused){control.paused=true;control.pauseAt=performance.now();}
    if(data.type==='resume'&&control.paused){
      control.paused=false;control.pausedFor+=performance.now()-control.pauseAt;
    }
    if(data.type==='stop')control.stopped=true;
    if(data.type==='speed')control.speed=data.value;
  }
};
const elapsed=job=>Math.max(0,(performance.now()-job.started-job.pausedFor-(job.paused?performance.now()-job.pauseAt:0))/1000);
async function ready(job){
  while(job.paused&&!job.stopped)await sleep(30);
  return !job.stopped;
}
async function episode(geometry,settings,job,agent,policy,index,visual){
  const started=performance.now();
  const learning=policy==='DQN Training'||policy==='DQN Fitting';
  let env,candidates=[],message='';
  const snap=()=>publish('frame',{frame:env.snapshot(candidates),episode:index,elapsed:elapsed(job),policy});
  try{
    env=new MeshEnvironment(geometry,settings);
    candidates=env.candidates();
    if(visual)snap();
    let last=performance.now(), batch=0;
    while(candidates.length&&env.steps<settings.maxSteps){
      if(!await ready(job))break;
      const choose=()=>policy==='Baseline'?baseline(candidates):agent.select(observation(candidates),learning?settings.epsilon:0,policy==='Initial DQN'?agent.initial:agent.net);
      let choice=choose();
      while(choice<0&&env.backtracks<settings.backtracks&&env.rollback()){
        if(visual){snap();await sleep(70);}
        candidates=env.candidates();
        choice=choose();
      }
      if(choice<0)throw Error('현재 Front에서 유효한 Quad 후보가 없습니다.');
      const reward=env.step(candidates[choice]);
      const next=env.candidates();
      if(learning){
        const terminal=!next.length||env.steps>=settings.maxSteps;
        const penalty=terminal&&env.pending.size?settings.penaltyWeight:0;
        env.reward-=penalty;
        agent.learn(observation(candidates),choice,reward-penalty,observation(next),terminal);
      }
      candidates=next;
      batch++;
      const now=performance.now(),delay=(env.motion||env.reconnection)?([150,75,8,0][job.speed]??75):([100,25,8,0][job.speed]??25);
      const frameSteps=(env.motion||env.reconnection)?([1,1,5,25][job.speed]??1):([1,3,12,80][job.speed]??3);
      if(visual && (batch>=frameSteps||now-last>70||!next.length)){
        snap();last=performance.now();
        await sleep(delay);batch=0;
      }else if(!visual&&(batch>=40||now-last>=100)){
        if(!visual)publish('progress',{episode:index,elapsed:elapsed(job),step:env.steps,reward:env.reward});
        await sleep(0);batch=0;last=performance.now();
      }
    }
    if(job.stopped)message='사용자가 중지했습니다.';
    else if(candidates.length&&env.pending.size)message='Maximum Step에 도달했습니다. 미생성 영역이 남았습니다.';
    else {
      if(visual)publish('stage',{phase:'4/4 경계·요소 검증'});
      env.validate();
      if(candidates.length)message='메쉬 검증 완료 · Maximum Step에서 최적화 종료';
    }
  }catch(error){message=error.message;}
  if(visual&&env&&(!env.quads.length||job.stopped||message))snap();
  const success=!!env&&!env.pending.size&&!job.stopped&&(!message||message.startsWith('메쉬 검증 완료'));
  return {geometry:geometry.name,policy,success,message:message||'메쉬 검증 완료',metrics:env?.metrics(),step:env?.steps||0,reward:env?.reward||0,time:(performance.now()-started)/1000};
}
function trainingGeometry(scope,geometry,index,settings){
  if(scope==='random')return randomGeometry(settings.seed+index,1+(index-1)%4);
  if(scope==='all')return library[(index-1)%library.length];
  if(scope==='curriculum'){
    const level=Math.min(4,1+Math.floor((index-1)/Math.max(1,Math.ceil(settings.episodes/4))));
    const pool=library.filter(g=>g.level===level);
    return pool[(index-1)%pool.length];
  }
  return geometry;
}
async function run(data,job){
  const {settings,geometry,mode,checkpoint,scope}=data;
  const agent=new DQN(settings,checkpoint);
  if(mode==='generation'){
    const index=(data.completed||0)+1;
    const result=await episode(geometry,settings,job,agent,'DQN Fitting',index,true);
    if(!job.stopped)publish('episode',{result,index,elapsed:elapsed(job)});
    publish('checkpoint',{checkpoint:agent.checkpoint()});
    publish('result',{result});return;
  }
  if(mode==='benchmark'){
    const cases=scope==='random'?Array.from({length:4},(_,i)=>randomGeometry(settings.seed+10000+i,i+1)):scope==='all'?library:[geometry];
    const rows=[];
    for(const shape of cases)for(const policy of ['Baseline','Initial DQN',...(agent.updates?['Trained DQN']:[])]){
      if(!await ready(job))break;
      rows.push(await episode(shape,settings,job,agent,policy,rows.length+1,false));
    }
    publish('benchmark',{rows,stopped:job.stopped});return;
  }
  for(let i=1;i<=settings.episodes&&await ready(job);i++){
    const index=(data.completed||0)+i, shape=trainingGeometry(scope,geometry,scope==='curriculum'?i:index,settings);
    const result=await episode(shape,settings,job,agent,'DQN Training',index,job.visual);
    if(job.stopped)break;
    publish('episode',{result,index,elapsed:elapsed(job)});
    if(i===settings.episodes||i%5===0)publish('checkpoint',{checkpoint:agent.checkpoint()});
  }
  publish('checkpoint',{checkpoint:agent.checkpoint()});
  publish('training-end',{elapsed:elapsed(job),stopped:job.stopped});
}
