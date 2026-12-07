import {cutCandidates} from './cuts.mjs?v=globalsize8';
import {library,randomGeometry} from './geometry.mjs';
import {MeshEnvironment} from './mesh.mjs?v=globalsize8';
import {DQN,baseline,observation} from './agent.mjs?v=globalsize8';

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
async function episode(geometry,settings,job,agent,policy,index,visual,cut=null,attempt=1){
  const started=performance.now();
  const learning=policy==='DQN Training'||policy==='DQN Fitting';
  let env,candidates=[],message='';
  const snap=()=>publish('frame',{frame:env.snapshot(candidates),episode:index,elapsed:elapsed(job),policy,attempt});
  try{
    env=new MeshEnvironment(geometry,settings,cut);
    candidates=env.candidates();
    if(visual)snap();
    let last=performance.now(), batch=0;
    while(candidates.length&&env.steps<settings.maxSteps){
      if(!await ready(job))break;
      const choose=options=>policy==='Baseline'?baseline(options):agent.select(observation(options),learning?settings.epsilon:0,policy==='Initial DQN'?agent.initial:agent.net);
      let choice=candidates[0]?.move===undefined?choose(candidates):-1;
      while(choice<0&&candidates[0]?.move===undefined&&env.backtracks<settings.backtracks&&env.rollback()){
        if(visual){snap();await sleep(70);}
        candidates=env.candidates();
        choice=choose(candidates);
      }
      const smoothing=candidates[0]?.move!==undefined;
      const actions=smoothing?env.collectSmoothingBatch(candidates,Math.min(32,settings.maxSteps-env.steps),choose):[{candidates,choice}];
      if(!actions.length||actions.some(a=>a.choice<0))throw Error('현재 Front에서 유효한 Quad 후보가 없습니다.');
      const transitions=actions.map(action=>({...action,reward:env.step(action.candidates[action.choice])}));
      env.smoothBatch=smoothing?actions.length:0;
      const next=env.candidates();
      if(learning){
        const terminal=!next.length||env.steps>=settings.maxSteps;
        const penalty=terminal&&env.pending.size?settings.penaltyWeight:0;
        env.reward-=penalty;
        const nextState=observation(next);
        for(const [i,{candidates:from,choice,reward}] of transitions.entries()){
          const following=transitions[i+1];
          agent.learn(observation(from),choice,reward-(following?0:penalty),following?observation(following.candidates):nextState,terminal&&!following);
        }
      }
      candidates=next;
      batch++;
      const speed=attempt>1&&job.speed===1?2:job.speed;
      const now=performance.now(),delay=smoothing?([120,60,16,0][speed]??60):([100,25,8,0][speed]??25);
      const frameSteps=smoothing?1:([1,3,12,80][speed]??3);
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
  return {geometry:geometry.name,policy,success,message:message||'메쉬 검증 완료',metrics:env?.metrics(),step:env?.steps||0,reward:env?.reward||0,time:(performance.now()-started)/1000,frame:visual&&env?env.snapshot():null};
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
function cutScore(result){
  const m=result.metrics;
  return result.success?m.jac+.35/m.aspect+.2*m.minJac-.55*m.bad/m.count:-1;
}
function meetsTarget(result){
  const m=result.metrics;
  return result.success&&m.jac>=.88&&m.minJac>=.45&&m.aspect<=1.85&&m.bad/m.count<=.25;
}
async function fitWithCuts(data,job,agent){
  const {settings,geometry}=data,index=(data.completed||0)+1;
  const cutter=new DQN({...settings,seed:(settings.seed+137)>>>0},data.cutCheckpoint);
  const plans=settings.cutting?cutCandidates(geometry,settings):[];
  const state=observation(plans);
  const prior=plans.map(plan=>2*plan.score/(1+cutter.updates/16));
  const choice=cutter.select(state,0,cutter.net,prior),plan=plans[choice]??null;
  const label=plan?.label??'절단선 없음 · 원형상 유지';
  publish('cut-attempt',{label,cuts:plan?.segments??[],cutAnchors:plan?.anchors??[],regions:plan?.regions??null});
  await sleep(job.speed<2?720:250);
  if(!await ready(job)){
    publish('result',{result:{success:false,message:'사용자가 중지했습니다.'}});
    return;
  }
  const {frame,...result}=await episode(geometry,settings,job,agent,'DQN Fitting',index,true,plan);
  const score=cutScore(result);
  if(plan&&!job.stopped)cutter.learn(state,choice,score,observation([]),true,1);
  if(frame)publish('frame',{frame,episode:index,elapsed:elapsed(job)});
  const completed={...result,cutLabel:label,qualityTarget:meetsTarget(result)};
  if(!job.stopped){
    publish('cut-trial',{trials:[{label,score,success:result.success,metrics:result.metrics,segments:plan?.segments.length??0}]});
    if(result.success)publish('episode',{result:completed,index,elapsed:elapsed(job)});
  }
  publish('checkpoint',{checkpoint:agent.checkpoint(),cutCheckpoint:cutter.checkpoint()});
  publish('result',{result:completed});
}
async function run(data,job){
  const {settings,geometry,mode,checkpoint,scope}=data;
  const agent=new DQN(settings,checkpoint);
  if(mode==='generation'){await fitWithCuts(data,job,agent);return;}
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
    const {frame,...result}=await episode(shape,settings,job,agent,'DQN Training',index,job.visual);
    if(job.stopped)break;
    publish('episode',{result,index,elapsed:elapsed(job)});
    if(i===settings.episodes||i%5===0)publish('checkpoint',{checkpoint:agent.checkpoint()});
  }
  publish('checkpoint',{checkpoint:agent.checkpoint()});
  publish('training-end',{elapsed:elapsed(job),stopped:job.stopped});
}
