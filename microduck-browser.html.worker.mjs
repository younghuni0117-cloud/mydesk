// Filename is intentionally within the narrow offline Service Worker scope.
import loadMujoco from './assets/microduck-browser/mujoco.mjs';
import {json,unpack,digest} from './microduck-browser/assets.mjs';
import {createEnvironment} from './microduck-browser/environment.mjs';
import {BrowserPPO,checkpointHash} from './microduck-browser/ppo.mjs';
import {getRun,saveRun} from './microduck-browser/storage.mjs';
let busy=false,stop=false;
const send=(type,payload={})=>postMessage({type,...payload});
const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));
function validate(config){for(const [key,min,max]of [['updates',1,1000],['seed',0,2147483647],['maxSeconds',10,600]])if(!Number.isInteger(config?.[key])||config[key]<min||config[key]>max)throw Error('Invalid training configuration');return {updates:config.updates,seed:config.seed,maxSeconds:config.maxSeconds};}
async function engine(){
 send('progress',{text:'공식 CPU 엔진 다운로드 · 캐시 확인'});
 const [manifest,ref]=await Promise.all([json('manifest.json'),json('contract.json')]);
 const wasm=await unpack(manifest.files['mujoco.wasm']);
 const mj=await loadMujoco({wasmBinary:new Uint8Array(wasm)});
 send('progress',{text:'공식 모델 다운로드 · 첫 실행 약 40MB'});
 const bytes=await unpack(manifest.files['model.mjb'],text=>send('progress',{text}));
 if(manifest.files['model.mjb'].sha256!==ref.binary_sha256)throw Error('Model/contract identity mismatch');
 const identity='browser-smoke-v1:'+ref.binary_sha256+':'+await digest(new TextEncoder().encode(JSON.stringify(ref.smoke_contract)));
 return {mj,ref,identity,env:createEnvironment(mj,ref,bytes)};
}
function learner(ref,identity,seed,snapshot){const p=new BrowserPPO({seed,hidden:ref.smoke_contract.hidden_dims,identity});if(snapshot)p.restore(snapshot);return p;}
async function training(message){
 const config=validate(message.config);let env;
 try{
  const loaded=message.id?await getRun(message.id):null;
  if(message.id&&!loaded)throw Error('저장된 작업 없음');
  const e=await engine();env=e.env;
  if(loaded&&await checkpointHash(loaded.checkpoint)!==loaded.sha256)throw Error('Saved checkpoint hash mismatch');
  const p=learner(e.ref,e.identity,loaded?.config.seed??config.seed,loaded?.checkpoint);
  const run=loaded??{schema:'microduck-browser-run-v1',id:crypto.randomUUID(),createdAt:Date.now(),config,profile:e.ref.smoke_contract,metrics:[],evaluations:[],initial:p.snapshot(),checkpoint:p.snapshot()};
  // Preserve the original seed/config on resume. "updates" is additional work for this session.
  run.status='running';run.error=null;run.savedAt=Date.now();run.sha256=await checkpointHash(run.checkpoint);await saveRun(run);
  send('saved',{run:summary(run)});
  const started=performance.now();let sessionSteps=0,reason='완료';
  let episodeReward=0,episodeSteps=0,episodeSum=0,episodeLengthSum=0,episodes=0,falls=0;
  for(let update=0;update<config.updates;update++){
   if(stop){reason='저장 후 중단';break;}
   if(performance.now()-started>=config.maxSeconds*1000){reason='시간 한도';break;}
   env.reset();episodeReward=0;episodeSteps=0;const rows=[];
   for(let i=0;i<24;i++){
    const sample=p.action(env.observation()),transition=env.step(sample.action);
    rows.push({...sample,...transition,nextValue:p.value(env.observation())});
    episodeReward+=transition.reward;episodeSteps++;
    if(transition.terminated||transition.truncated){episodes++;episodeSum+=episodeReward;episodeLengthSum+=episodeSteps;if(transition.terminated)falls++;episodeReward=0;episodeSteps=0;env.reset();}
    if(i%4===3)await yieldTask();
   }
   // Reset at each 24-step rollout is part of this smoke profile. Bootstrap its final value,
   // but do not label this artificial rollout boundary as a completed episode.
   const metric=p.update(rows);sessionSteps+=rows.length;
   const elapsed=(performance.now()-started)/1000,stepsPerSecond=sessionSteps/elapsed;
   const next=p.snapshot();
   const record={...metric,time:Date.now(),elapsedSeconds:elapsed,stepsPerSecond,etaSeconds:(config.updates-update-1)*24/stepsPerSecond,meanRolloutReward:rows.reduce((s,r)=>s+r.reward,0)/rows.length,meanEpisodeReward:episodes?episodeSum/episodes:null,meanEpisodeLength:episodes?episodeLengthSum/episodes:null,completedEpisodes:episodes,falls};
   run.metrics.push(record);run.checkpoint=next;run.sha256=await checkpointHash(next);run.savedAt=Date.now();
   await saveRun(run);send('metric',{metric:record,run:summary(run)});
   await yieldTask();
  }
  run.status='stopped';run.reason=reason;run.savedAt=Date.now();await saveRun(run);send('done',{run:summary(run)});
 }finally{env?.dispose();}
}
function summary(run){const {initial,checkpoint,evaluations,...rest}=run;return {...rest,metrics:run.metrics.slice(-100),evaluations:(evaluations||[]).map(({poses,...x})=>x)};}
async function evaluate(message){let env;try{
 const run=await getRun(message.id);if(!run)throw Error('작업 없음');
 const checkpoint=message.checkpoint==='initial'?'initial':'checkpoint';
 const e=await engine();env=e.env;const p=learner(e.ref,e.identity,run.config.seed,run[checkpoint]);
 const model=await json('model.json'),ids=model.bodies.map(x=>x.id),frames=[],times=[],started=performance.now();
 env.reset();const x0=env.data.qpos[0],y0=env.data.qpos[1];let reward=0,error=0,fallen=false,count=0;
 function frame(){const row=[];for(const id of ids){row.push(...env.data.xpos.slice(id*3,id*3+3),...env.data.xquat.slice(id*4,id*4+4));}frames.push(...row);times.push(env.data.time);}
 frame();
 for(let i=0;i<50;i++){
  if(stop)throw Error('평가 중단');
  const raw=env.observation(),action=Array.from(p.actor.forward(p.normalizer.apply(raw)).y);
  const transition=env.step(action);e.mj.mj_kinematics(env.model,env.data);frame();
  count++;reward+=transition.reward;error+=Math.abs(env.data.qvel[0]-e.ref.smoke_contract.target_speed);fallen=transition.terminated;
  if(transition.terminated||transition.truncated)break;
  if(i%4===3)await yieldTask();
 }
 const duration=count*env.dt,distance=Math.hypot(env.data.qpos[0]-x0,env.data.qpos[1]-y0);
 const result={id:crypto.randomUUID(),checkpoint,sha256:await checkpointHash(run[checkpoint]),createdAt:Date.now(),duration,distance,meanSpeed:distance/duration,meanForwardTrackingError:error/count,reward,fallen,wallSeconds:(performance.now()-started)/1000,scope:'Canonical deterministic reset; frozen policy/normalizer; maximum 1 second; not walking success',poses:new Float32Array(frames),trace:{format:'mujoco-body-poses-v1',checkpoint:`${run.id}/${checkpoint}`,seed:run.config.seed,body_ids:ids,frame_count:times.length,pose_stride:ids.length*7,times}};
 run.evaluations.push(result);run.savedAt=Date.now();await saveRun(run);
 send('evaluation',{result});
 }finally{env?.dispose();}}
onmessage=async({data})=>{
 if(data.type==='stop'){stop=true;send('progress',{text:'현재 PPO update 완료 후 저장·중단 요청됨'});return;}
 if(busy)return;busy=true;stop=false;
 try{if(!navigator.locks)throw Error('이 브라우저는 안전한 단일 작업 잠금을 지원하지 않습니다.');
  await navigator.locks.request('mydesk.microduck.compute.v1',{ifAvailable:true},async lock=>{if(!lock)throw Error('다른 탭에서 Microduck 계산 중입니다. 해당 작업을 중단한 뒤 실행하세요.');if(data.type==='train')await training(data);else if(data.type==='evaluate')await evaluate(data);else throw Error('Unknown worker operation');});}
 catch(error){send('error',{text:String(error?.message||error)});}
 finally{busy=false;send('idle');}
};
