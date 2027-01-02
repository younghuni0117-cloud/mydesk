import {attemptGoal,completedAttempts} from './microduck-browser/attempt-plan.mjs';
// Filename remains inside the narrow offline Service Worker scope.
import loadMujoco from './assets/microduck-browser/mujoco.mjs';
import {json,unpack} from './microduck-browser/assets.mjs';
import {createEnvironment} from './microduck-browser/environment.mjs';
import {BrowserPPO,checkpointHash} from './microduck-browser/ppo.mjs';
import {getRun,saveRun} from './microduck-browser/storage.mjs';
import {AUDIT,EXPLORATION,TRAINING,GROUNDED,BALANCE,isCpuTraining,DEFAULT_PROFILE,PROFILE_KEYS,profileKeyForRun,resolveProfile,copyWarmStart} from './microduck-browser/profiles.mjs';
import {RolloutCollector} from './microduck-browser/rollout.mjs';
import {LiveSnapshots} from './microduck-browser/live-snapshots.mjs';
import {attemptHistory,appendAttempts} from './microduck-browser/chart-history.mjs';
import {LocomotionAudit} from './microduck-browser/locomotion-audit.mjs';
let busy=false,stop=false,liveEnabled=true,liveSampler=null;
const send=(type,payload={})=>postMessage({type,...payload});
const yieldTask=()=>new Promise(resolve=>setTimeout(resolve,0));
function validate(config){
 const profileKey=config?.profileKey??DEFAULT_PROFILE;if(!PROFILE_KEYS.includes(profileKey))throw Error('Invalid training profile');
 for(const[key,min,max]of [['updates',1,1000],['seed',0,2147483647],['maxSeconds',10,isCpuTraining(profileKey)?3600:600]])if(!Number.isInteger(config?.[key])||config[key]<min||config[key]>max)throw Error('Invalid training configuration');
 const cpu=isCpuTraining(profileKey),rolloutSteps=cpu?256:(config.rolloutSteps??24),initialStd=cpu?1:(config.initialStd??.1);if(!cpu&&(![24,48,96].includes(rolloutSteps)||![.05,.1,.2].includes(initialStd)))throw Error('Invalid exploration/rollout configuration');
 const learningRate=config.learningRate??(cpu?.001:[AUDIT,EXPLORATION].includes(profileKey)?.0001:.001);if(!Number.isFinite(learningRate)||learningRate<.000001||learningRate>.01)throw Error('Invalid learning rate');
 return{rolloutSteps,initialStd,learningRate,updates:config.updates,seed:config.seed,maxSeconds:config.maxSeconds,profileKey,totalAttempts:attemptGoal(config.totalAttempts??1000)};
}
async function engine(profileKey){
 send('progress',{text:'공식 CPU 엔진 다운로드 · 캐시 확인'});
 const[manifest,baseRef,metadata,rewards,contacts,heights,base]=await Promise.all([json('manifest.json'),json('contract.json'),json('training-profiles.json'),json('reward-profile.json'),json('contact-profile.json'),json('height-profile.json'),json('base-profile.json')]);
 const profile=await resolveProfile(baseRef,metadata,profileKey,rewards,contacts,heights,base);
 const wasm=await unpack(manifest.files['mujoco.wasm']);
 const mj=await loadMujoco({wasmBinary:new Uint8Array(wasm)});
 send('progress',{text:'공식 모델 다운로드 · 첫 실행 약 40MB'});
 const bytes=await unpack(manifest.files['model.mjb'],text=>send('progress',{text}));
 if(manifest.files['model.mjb'].sha256!==baseRef.binary_sha256)throw Error('Model/contract identity mismatch');
 return{mj,baseRef,metadata,rewards,contacts,heights,base,...profile,env:createEnvironment(mj,profile.ref,bytes)};
}
function learner(ref,identity,seed,snapshot){const p=new BrowserPPO({seed,hidden:ref.smoke_contract.hidden_dims,identity});if(snapshot)p.restore(snapshot);return p;}
async function training(message){
 const config=validate(message.config);let env;
 try{
  if(message.mode!==undefined&&message.mode!=='warm-start')throw Error('Invalid training mode');
  const warm=message.mode==='warm-start';
  if(warm&&message.id)throw Error('Warm start와 resume은 별개입니다.');
  const loaded=message.id?await getRun(message.id):null;
  if(message.id&&!loaded)throw Error('저장된 작업 없음');
  const source=warm?await getRun(message.sourceId):null;
  if(warm&&!source)throw Error('Warm start 원본 작업 없음');
  const key=loaded?profileKeyForRun(loaded):config.profileKey;
  const rolloutSteps=loaded?(loaded.config.rolloutSteps??24):config.rolloutSteps;if(!(isCpuTraining(key)?[256]:[24,48,96]).includes(rolloutSteps))throw Error('Invalid saved rollout');if(![EXPLORATION,TRAINING,GROUNDED,BALANCE].includes(key)&&(rolloutSteps!==24||(!loaded&&config.initialStd!==.1)))throw Error('v1~v6는 rollout24/초기std0.1 고정입니다. 실험 설정은 v7을 사용하세요.');
  const e=await engine(key);env=e.env;
  if(loaded&&await checkpointHash(loaded.checkpoint)!==loaded.sha256)throw Error('Saved checkpoint hash mismatch');
  const p=learner(e.ref,e.identity,loaded?.config.seed??config.seed,loaded?.checkpoint);
  if(!loaded){p.settings.lr=config.learningRate;if(isCpuTraining(key)){p.settings.epochs=5;p.settings.minibatch=64;}if(!warm)p.logStd.fill(Math.log(config.initialStd));}if(isCpuTraining(key)&&(p.settings.minibatch!==64||p.settings.epochs!==5))throw Error('CPU checkpoint settings mismatch');if(rolloutSteps%p.settings.minibatch)throw Error('Rollout/minibatch mismatch');
  let lineage=null;
  if(warm){
   if(await checkpointHash(source.checkpoint)!==source.sha256)throw Error('Warm start 원본 hash 불일치');
   const original=await resolveProfile(e.baseRef,e.metadata,profileKeyForRun(source),e.rewards,e.contacts,e.heights,e.base);
   const previous=learner(original.ref,original.identity,source.config.seed,source.checkpoint);
   const copyCritic=original.ref.smoke_contract.target_speed===e.ref.smoke_contract.target_speed&&JSON.stringify(original.ref.smoke_contract.reward_terms)===JSON.stringify(e.ref.smoke_contract.reward_terms)&&JSON.stringify(original.ref.smoke_contract.ground_contact)===JSON.stringify(e.ref.smoke_contract.ground_contact);
   copyWarmStart(previous,p,{copyCritic});
   lineage={mode:copyCritic?'weights-and-normalizer-only':'actor-and-normalizer-only',copiedCritic:copyCritic,sourceRunId:source.id,sourceSha256:source.sha256,sourceProfile:original.key,targetProfile:key,initialStdMode:'copied-source-log-std',optimizerReset:true,countersReset:true,newSeed:config.seed};
  }
  const run=loaded??{schema:'microduck-browser-run-v1',id:crypto.randomUUID(),createdAt:Date.now(),config:{...config,profileKey:key},profile:e.ref.smoke_contract,metrics:[],evaluations:[],initial:p.snapshot(),checkpoint:p.snapshot(),lineage};
  run.profileKey=key;
  if(isCpuTraining(key)&&!run.trainingGoal?.totalAttempts)run.trainingGoal={...run.trainingGoal,unit:'attempts',totalAttempts:config.totalAttempts};
  const totalUpdates=isCpuTraining(key)?(completedAttempts(run)>=run.trainingGoal.totalAttempts?0:Infinity):config.updates;
  const timeLimit=isCpuTraining(key)?config.maxSeconds:Math.min(config.maxSeconds,600);
  const sessionId=crypto.randomUUID();
  const visual=await json('model.json');liveSampler=new LiveSnapshots({bodyIds:visual.bodies.map(x=>x.id),runId:run.id,sessionId,seed:run.config.seed,enabled:liveEnabled});
  let visibleAttempts=completedAttempts(run);const initialAttempts=visibleAttempts;
  function emitLive(steps,updates,force=false){try{const frame=liveSampler.capture(env,{steps,updates,force});if(frame){frame.trainingAttempts=visibleAttempts;send('live-frame',{frame});}}catch(error){liveSampler.setEnabled(false);send('live-error',{text:String(error.message)});}}
  if(loaded)run.physicsResumeResets=(run.physicsResumeResets??0)+1;
  if(!Array.isArray(run.trainingAttempts)){const h=attemptHistory(run);run.trainingAttempts=h.rows;run.attemptHistoryOrigin=h.retainedOnly?'retained-metrics':'run-start';}
  run.status='running';run.error=null;run.savedAt=Date.now();run.sha256=await checkpointHash(run.checkpoint);await saveRun(run);
  send('saved',{run:summary(run)});
  run.attemptAccumulator={reward:0,length:0};const started=performance.now();let sessionSteps=0,reason='완료';
  send('live-phase',{sessionId,phase:'rollout'});emitLive(p.steps,p.updates,true);
  const collector=new RolloutCollector(env,p,{resetAtRollout:e.resetAtRollout});
  for(let update=0;update<totalUpdates;update++){
   if(stop){reason='저장 후 중단';break;}
   if(performance.now()-started>=timeLimit*1000){reason=isCpuTraining(key)?'세션 시간 한도 · 저장 후 이어서 학습':'시간 한도';break;}
   let liveStep=0;send('live-phase',{sessionId,phase:'rollout'});
   if(e.resetAtRollout)run.attemptAccumulator={reward:0,length:0};
   const rollout=await collector.collect(rolloutSteps,yieldTask,async (transition,observedEnv,lastAction)=>{liveStep++;if(transition.terminated||transition.truncated)visibleAttempts++;if(liveEnabled){const at=performance.now();emitLive(p.steps+liveStep,p.updates,Boolean(transition.terminated||transition.truncated));await new Promise(resolve=>setTimeout(resolve,Math.max(0,20-(performance.now()-at))));if(transition.reason==='fell_over'){send('live-phase',{sessionId,phase:'fall-observe'});emitLive(p.steps+liveStep,p.updates,true);for(let tail=0;tail<Math.ceil(1.5/env.dt)&&liveEnabled&&!stop;tail++){env.step(lastAction);emitLive(p.steps+liveStep,p.updates);await new Promise(resolve=>setTimeout(resolve,20));}emitLive(p.steps+liveStep,p.updates,true);send('live-phase',{sessionId,phase:'fall-hold'});await new Promise(resolve=>setTimeout(resolve,1000));send('live-phase',{sessionId,phase:'rollout'});}}},()=>isCpuTraining(key)&&visibleAttempts>=run.trainingGoal.totalAttempts);
   send('live-phase',{sessionId,phase:'optimizer'});
   const metric=p.update(rollout.rows,{allowPartial:isCpuTraining(key)});appendAttempts(run,rollout,p.steps);sessionSteps+=rollout.rows.length;
   // PPO/serialization must not move physics or clear actuator/observation history.
   if(await env.fingerprint()!==rollout.diagnostic.endStateSha256)throw Error('PPO update changed physical state');
   const elapsed=(performance.now()-started)/1000,stepsPerSecond=sessionSteps/elapsed;
   const record={...metric,liveViewer:liveSampler.diagnostics(),ratioDiagnostics:{...p.ratioDiagnostics},time:Date.now(),sessionId,profileKey:key,episodeStatisticsScope:'current worker session; incomplete interrupted episodes excluded',elapsedSeconds:elapsed,stepsPerSecond,etaSeconds:isCpuTraining(key)?(visibleAttempts>initialAttempts?Math.max(0,run.trainingGoal.totalAttempts-visibleAttempts)*elapsed/(visibleAttempts-initialAttempts):null):(totalUpdates-update-1)*rolloutSteps/stepsPerSecond,meanRolloutReward:rollout.rows.reduce((s,r)=>s+r.reward,0)/rollout.rows.length,...rollout.statistics,continuity:rollout.diagnostic};
   run.metrics.push(record);if(isCpuTraining(key)&&run.metrics.length>10000){run.metrics.shift();run.metricsDropped=(run.metricsDropped??0)+1;}run.checkpoint=p.snapshot();run.sha256=await checkpointHash(run.checkpoint);run.savedAt=Date.now();
   await saveRun(run);send('metric',{metric:record,run:summary(run)});
   if(isCpuTraining(key)&&visibleAttempts>=run.trainingGoal.totalAttempts)break;
   await yieldTask();
  }
  if(isCpuTraining(key)&&visibleAttempts>=run.trainingGoal.totalAttempts)reason='목표 학습 시도 도달';
  emitLive(p.steps,p.updates,true);send('live-phase',{sessionId,phase:'finished'});
  run.liveViewerSessions=[...(run.liveViewerSessions??[]).slice(-99),{sessionId,...liveSampler.diagnostics()}];
  run.status='stopped';run.reason=reason;run.savedAt=Date.now();await saveRun(run);send('done',{run:summary(run)});
 }finally{liveSampler=null;env?.dispose();}
}
function summary(run){const{initial,checkpoint,evaluations,...rest}=run;return{...rest,metrics:run.metrics.slice(-100),evaluations:(evaluations||[]).map(({poses,...x})=>x)};}
async function evaluate(message){let env;try{
 const run=await getRun(message.id);if(!run)throw Error('작업 없음');
 const requested=message.duration??5;if(!Number.isInteger(requested)||requested<1||requested>20)throw Error('평가 시간은 1~20초입니다.');
 const checkpoint=message.checkpoint==='initial'?'initial':'checkpoint';
 const e=await engine(profileKeyForRun(run));env=e.env;
 const p=learner(e.ref,e.identity,run.config.seed,run[checkpoint]),before=await checkpointHash(p.snapshot());
 const model=await json('model.json'),ids=model.bodies.map(x=>x.id),frames=[],times=[],started=performance.now();
 const horizon=Math.min(requested,e.ref.smoke_contract.episode_seconds),continuous=e.key!=='legacy-smoke-v1';
 const x0=env.data.qpos[0],y0=env.data.qpos[1];let terminalAction=null;let lastX=x0,lastY=y0,pathLength=0,reward=0,error=0,fallen=false,count=0,reason='evaluation_horizon';
 function frame(){const row=[];for(const id of ids)row.push(...env.data.xpos.slice(id*3,id*3+3),...env.data.xquat.slice(id*4,id*4+4));frames.push(...row);times.push(env.data.time);}
 const rewardTermTotals={},locomotion=new LocomotionAudit({dt:env.dt,targetSpeed:e.ref.smoke_contract.target_speed,initialPosition:[x0,y0]});
 frame();
 for(let i=0;i<Math.ceil(horizon/env.dt);i++){
  if(stop)throw Error('평가 중단');
  const action=Array.from(p.actor.forward(p.normalizer.apply(env.observation())).y),transition=env.step(action);
  const q=env.data.qpos;locomotion.observe({position:[q[0],q[1]],tilt:Math.acos(Math.max(-1,Math.min(1,1-2*(q[4]**2+q[5]**2)))),forwardVelocity:transition.bodyForwardVelocity,contact:transition.contactDiagnostics?.found,clearance:transition.contactDiagnostics?.heightInput,rewardTerms:transition.weightedRewardTerms});
  e.mj.mj_kinematics(env.model,env.data);frame();
  pathLength+=Math.hypot(env.data.qpos[0]-lastX,env.data.qpos[1]-lastY);lastX=env.data.qpos[0];lastY=env.data.qpos[1];
  count++;reward+=transition.reward;for(const[name,value]of Object.entries(transition.weightedRewardTerms))rewardTermTotals[name]=(rewardTermTotals[name]??0)+value;error+=Math.abs((continuous?transition.bodyForwardVelocity:env.data.qvel[0])-e.ref.smoke_contract.target_speed);fallen=transition.terminated;
  if(transition.terminated||transition.truncated){reason=transition.reason;if(reason==='fell_over')terminalAction=action;break;}
  if(i%4===3)await yieldTask();
 }
 const duration=count*env.dt,distance=Math.hypot(env.data.qpos[0]-x0,env.data.qpos[1]-y0);
 const postFall={seconds:0,control:'last commanded action held',scope:'Actual MuJoCo settling after termination; excluded from evaluation metrics and PPO'};if(terminalAction){for(let tail=0;tail<Math.ceil(1.5/env.dt)&&!stop;tail++){env.step(terminalAction);e.mj.mj_kinematics(env.model,env.data);frame();postFall.seconds+=env.dt;if(tail%4===3)await yieldTask();}}
 if(await checkpointHash(p.snapshot())!==before)throw Error('Evaluation mutated policy/normalizer');
 const result={trainingAttempts:attemptHistory(run).rows.at(-1)?.attempt??0,trainingSteps:p.steps,postFall,id:crypto.randomUUID(),checkpoint,profileKey:e.key,sha256:before,createdAt:Date.now(),duration,requestedDuration:requested,horizon,distance,pathLength,meanSpeed:(continuous?pathLength:distance)/duration,meanForwardTrackingError:error/count,trackingFrame:continuous?'body':'world',metricVersion:continuous?'body-forward-v2':'world-forward-v1',terminationReason:reason,reward,rewardTermTotals,locomotionAudit:locomotion.summary(),fallen,frozenPolicyVerified:true,wallSeconds:(performance.now()-started)/1000,scope:'Canonical deterministic reset; frozen policy/normalizer; one initial condition; not walking success',poses:new Float32Array(frames),trace:{metric_end_time:duration,post_fall_seconds:postFall.seconds,format:'mujoco-body-poses-v1',checkpoint:`${run.id}/${checkpoint}`,seed:run.config.seed,seed_scope:'policy initialization/action RNG; deterministic canonical environment reset',body_ids:ids,frame_count:times.length,pose_stride:ids.length*7,times}};
 run.evaluations.push(result);run.savedAt=Date.now();await saveRun(run);send('evaluation',{result});
 }finally{env?.dispose();}}
onmessage=async({data})=>{
 if(data.type==='live-ack'){if(data.sessionId===liveSampler?.sessionId)liveSampler.acknowledge(data.sequence);return;}
 if(data.type==='live-control'){liveEnabled=Boolean(data.enabled);liveSampler?.setEnabled(liveEnabled);return;}
 if(data.type==='stop'){stop=true;send('progress',{text:'현재 PPO update 완료 후 저장·중단 요청됨'});return;}
 if(busy)return;busy=true;stop=false;liveEnabled=data.liveView!==false;
 try{if(!navigator.locks)throw Error('이 브라우저는 안전한 단일 작업 잠금을 지원하지 않습니다.');
  await navigator.locks.request('mydesk.microduck.compute.v1',{ifAvailable:true},async lock=>{if(!lock)throw Error('다른 탭에서 Microduck 계산 중입니다. 해당 작업을 중단한 뒤 실행하세요.');if(data.type==='train')await training(data);else if(data.type==='evaluate')await evaluate(data);else if(data.type==='preview'){const e=await engine(GROUNDED);try{const visual=await json('model.json');const sampler=new LiveSnapshots({bodyIds:visual.bodies.map(b=>b.id),runId:'preview',sessionId:'preview',seed:1});send('preview',{frame:sampler.capture(e.env,{steps:0,updates:0,force:true})});}finally{e.env.dispose();}}else throw Error('Unknown worker operation');});
 }catch(error){send('error',{text:String(error?.message||error)});}finally{busy=false;send('idle');}
};
