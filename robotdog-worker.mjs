import {yieldToMessages} from './robotdog-scheduler.mjs?v=dog62';
import {DogTrainer,validModel,freshModel,POLICY_IDS} from './robotdog-learning.mjs?v=dog62';
let generation=0,trainer=null,paused=false,previewCredit=0,latestClip=null,lastSent=null,clip=null,lastCheckpoint=0,sessionOptions=null;
function sendPreview(){if(previewCredit&&latestClip&&latestClip.stream!==lastSent){postMessage({type:'preview',...latestClip});lastSent=latestClip.stream;previewCredit--;}}
self.onmessage=async({data})=>{
 if(data.type==='reset-session'){generation++;trainer=null;sessionOptions=null;paused=false;latestClip=clip=null;previewCredit=0;return;}
 if(data.type==='preview-request'){previewCredit=Math.min(2,previewCredit+1);sendPreview();return;}
 if(data.type==='kick'){trainer?.queueKick(data.strength);return;}
 if(data.type==='pause'){paused=true;if(trainer)postMessage({type:'checkpoint',model:trainer.checkpoint()});return;}
 if(data.type==='resume'){paused=false;return;}
 if(data.type==='stop'){const tail=trainer?.buffers[trainer.activeId]?.at(-1);if(tail)tail.truncated=true;generation++;paused=false;if(trainer)postMessage({type:'done',model:trainer.checkpoint()});return;}
 if(data.type!=='train')return;
 const current=++generation,count=Math.max(1,Math.min(100000,Number(data.count)||100));paused=false;previewCredit=1;latestClip=clip=null;lastSent=null;lastCheckpoint=performance.now();
 try{
  // Reuse the active session's partial rollout. Never optimize a small leftover batch.
  const settings=JSON.stringify(data.options);
  if(!trainer||sessionOptions!==settings||trainer.model.attempts!==data.model?.attempts||trainer.model.trainingEpoch!==data.model?.trainingEpoch||!POLICY_IDS.every(id=>trainer.engines[id].random.state===data.model?.policies[id]?.learner.random&&trainer.engines[id].updates===data.model?.policies[id]?.learner.updates))trainer=new DogTrainer(validModel(data.model)?data.model:freshModel(),data.options);
  sessionOptions=settings;
  trainer.onObservation=o=>{if(current!==generation||o.phase!=='training')return;if(clip?.stream!==o.stream)clip={stream:o.stream,phase:o.phase,policy:o.policy,frames:[]};clip.frames.push(o.frame);if(o.frame.done){latestClip=clip;sendPreview();}};
  let pipelineAt=0,pipelineKey='';trainer.onPipeline=p=>{const key=[p.phase,p.epoch,p.batch,p.evaluationIndex,p.cycle].join(':');if(current===generation&&(key!==pipelineKey||performance.now()-pipelineAt>=80)){pipelineAt=performance.now();pipelineKey=key;postMessage({type:'pipeline',...p});}};
  trainer.onPhase=p=>{if(current===generation)postMessage({type:'phase',...p});};trainer.isPaused=()=>paused;trainer.isCancelled=()=>current!==generation;
  for(let i=0;i<count;i++){
   while(paused&&current===generation)await new Promise(r=>setTimeout(r,100));if(current!==generation)return;
   const result=await trainer.trial(false);if(current!==generation)return;
   postMessage({type:'pipeline',...trainer.pipelineState});
   const p=trainer.model.policies[result.policy],{learner,weights,...policy}=p;
   postMessage({type:'progress',completed:i+1,count,...result,delta:{policy,skills:trainer.model.skills,history:trainer.model.history.at(-1),learnerState:{random:trainer.engines[result.policy].random.state,steps:trainer.engines[result.policy].steps,updates:trainer.engines[result.policy].updates},...(result.updated?{learner:trainer.engines[result.policy].snapshot(),weights:[...p.weights]}:{})}});
   if(performance.now()-lastCheckpoint>=15000){postMessage({type:'checkpoint',model:trainer.checkpoint()});lastCheckpoint=performance.now();}
   await yieldToMessages();
  }
  if(current===generation)postMessage({type:'done',model:trainer.checkpoint()});
 }catch(error){if(current===generation)postMessage({type:'error',message:error.message,model:trainer?.checkpoint()});}
};
