import {listRuns,getRun,saveRun,encodeRun,decodeRun} from './storage.mjs';
import {json,unpack,digest} from './assets.mjs';
import {BrowserPPO,checkpointHash} from './ppo.mjs';
const $=id=>document.getElementById(id);
let worker=null,busy=false,selected='',viewer=null,drawnRun=null;
const number=(n,d=3)=>Number.isFinite(n)?n.toFixed(d):'N/A';
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=String(error);$('logs').textContent=($('logs').textContent+'\n'+new Date().toLocaleTimeString()+' '+text).slice(-12000);}
function controls(){const has=Boolean(selected);for(const id of ['start','runs','import'])$(id).disabled=busy;for(const id of ['resume','export','evaluate-initial','evaluate-latest','replay-saved'])$(id).disabled=busy||!has;for(const id of ['stop','force'])$(id).disabled=!busy;}
function chart(rows){const canvas=$('chart'),ctx=canvas.getContext('2d'),w=canvas.width=Math.max(200,canvas.clientWidth)*devicePixelRatio,h=canvas.height=180*devicePixelRatio;ctx.clearRect(0,0,w,h);$('chart-empty').hidden=rows.length>0;if(!rows.length)return;const values=rows.map(x=>x.meanRolloutReward),min=Math.min(...values),max=Math.max(...values),span=Math.max(.001,max-min);ctx.strokeStyle='#287c72';ctx.lineWidth=2*devicePixelRatio;ctx.beginPath();values.forEach((v,i)=>{const x=12*devicePixelRatio+(w-24*devicePixelRatio)*i/Math.max(1,values.length-1),y=h-20*devicePixelRatio-(v-min)/span*(h-40*devicePixelRatio);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.stroke();ctx.fillStyle='#526272';ctx.font=`${12*devicePixelRatio}px sans-serif`;ctx.fillText(number(max),12*devicePixelRatio,14*devicePixelRatio);ctx.fillText(number(min),12*devicePixelRatio,h-2*devicePixelRatio);}
function render(run){drawnRun=run;const m=run?.metrics.at(-1),items=[['환경 step',m?.steps,0],['PPO update',m?.updates,0],['steps/s',m?.stepsPerSecond,1],['ETA (초)',busy?m?.etaSeconds:null,1],['Policy loss',m?.policyLoss],['Value loss',m?.valueLoss],['가중치 최대 변화',m?.actorWeightMaxAbsDelta,7],['Episode 평균 보상',m?.meanEpisodeReward],['Episode 평균 길이',m?.meanEpisodeLength,1],['종료 episode',m?.completedEpisodes,0],['낙상·범위 이탈 종료',m?.falls,0]];$('metrics').replaceChildren(...items.map(([label,v,d])=>{const box=document.createElement('div'),a=document.createElement('strong'),b=document.createElement('span');a.textContent=number(v,d??3);b.textContent=label;box.append(a,b);return box;}));
 $('saved-info').textContent=run?`${run.id} · 마지막 저장 ${new Date(run.savedAt).toLocaleString()} · ${run.checkpoint?.steps??m?.steps??0} step · ${run.status==='running'&&!busy?'중단된 세션: 마지막 저장부터 복원 가능':run.reason||run.status} · SHA-256 ${run.sha256}`:'아직 저장된 checkpoint 없음';chart(run?.metrics??[]);}
async function refresh(id=selected){const runs=await listRuns();selected=runs.some(r=>r.id===id)?id:runs[0]?.id??'';$('runs').replaceChildren(...(runs.length?runs.map(run=>{const option=document.createElement('option');option.value=run.id;option.textContent=`${new Date(run.createdAt).toLocaleString()} · ${run.checkpoint.steps} step`;return option;}):[new Option('아직 작업 없음','')]));$('runs').value=selected;render(runs.find(r=>r.id===selected));controls();await storageInfo();}
async function storageInfo(){const estimate=await navigator.storage?.estimate?.();$('storage').textContent=estimate?`이 사이트 전체 저장: ${number(estimate.usage/1048576,1)} MiB / 할당량 ${number(estimate.quota/1048576,0)} MiB. 자동 삭제 방지 요청은 브라우저 정책에 따릅니다.`:'저장 용량 조회 불가';}
function startWorker(message){if(busy)return;busy=true;controls();worker=new Worker(new URL('../microduck-browser.html.worker.mjs',import.meta.url),{type:'module'});const current=worker;let failed=false;
 worker.onmessage=async({data})=>{if(current!==worker)return;try{
  if(data.type==='progress')status(data.text);
  else if(data.type==='saved'||data.type==='metric'){selected=data.run.id;render(data.run);status(data.type==='saved'?'초기 checkpoint 저장 완료':`실제 PPO update ${data.metric.updates} · ${data.metric.steps} step · checkpoint 저장 완료`);}
  else if(data.type==='done')status(`${data.run.reason} · ${data.run.checkpoint?.steps??data.run.metrics.at(-1)?.steps??0} step 저장됨`);
  else if(data.type==='evaluation'){status('독립 평가 저장 완료');await showEvaluation(data.result);}
  else if(data.type==='error'){failed=true;status(`작업 오류: ${data.text}. 마지막 저장 checkpoint를 확인하세요.`,true);}
  else if(data.type==='idle'){worker.terminate();worker=null;busy=false;await refresh();if(!failed&&document.hidden)status('백그라운드 전환 후 마지막 완료 update 저장됨');}
 }catch(error){status(error.message,true);}};
 worker.onerror=async event=>{if(current!==worker)return;status(`Worker 오류: ${event.message}. 마지막 저장부터 재개하세요.`,true);worker.terminate();worker=null;busy=false;await refresh();};worker.postMessage(message);status('CPU Worker 준비 중 · 다른 탭으로 이동하면 저장 후 중단 요청');}
function config(){return Object.fromEntries(Array.from(new FormData($('train-form')).entries()).map(([key,value])=>[key,Number(value)]));}
$('train-form').onsubmit=async event=>{event.preventDefault();if(!$('train-form').reportValidity())return;try{await navigator.storage?.persist?.();startWorker({type:'train',config:config()});}catch(error){status(error.message,true);}};
$('resume').onclick=()=>{if($('train-form').reportValidity())startWorker({type:'train',id:selected,config:config()});};
$('stop').onclick=()=>worker?.postMessage({type:'stop'});
$('force').onclick=async()=>{worker?.terminate();worker=null;busy=false;status('Worker 강제 종료됨. 마지막 완료 update만 저장되어 있습니다.');await refresh();};
$('runs').onchange=async()=>{selected=$('runs').value;await refresh();};
for(const [id,checkpoint]of [['evaluate-initial','initial'],['evaluate-latest','checkpoint']])$(id).onclick=()=>startWorker({type:'evaluate',id:selected,checkpoint});
$('replay-saved').onclick=async()=>{try{const run=await getRun(selected),result=run.evaluations.at(-1);if(!result)throw Error('저장된 평가 없음');await showEvaluation(result);}catch(error){status(error.message,true);}};
async function showEvaluation(result){
 $('eval-result').textContent=`${result.checkpoint==='initial'?'초기':'마지막 저장'} 정책 · ${number(result.duration,2)}초 · 수평 이동 ${number(result.distance)} m · 평균 수평 속력 ${number(result.meanSpeed)} m/s · 전진 속도 MAE ${number(result.meanForwardTrackingError)} m/s · Reward ${number(result.reward)} · 낙상/범위 이탈 ${result.fallen?'있음':'없음'} · checkpoint SHA ${result.sha256}`;
 try{const [{MicroduckReplay},manifest,model]=await Promise.all([import('../microduck-replay.mjs'),json('manifest.json'),json('model.json')]);const bytes=await unpack(manifest.files['model.bin']);if(!viewer){$('viewer').replaceChildren();viewer=new MicroduckReplay($('viewer'),frame=>{$('frame-info').textContent=`저장된 독립 평가 · frame ${frame} · ${viewer?.trace?.checkpoint??result.trace.checkpoint}`;});viewer.setModel(model,bytes);}viewer.setTrace(result.trace,result.poses.buffer);for(const id of ['play','pause','reset'])$(id).disabled=false;}catch(error){status(`평가는 저장됨. 3D 표시 오류: ${error.message}`,true);}
}
$('play').onclick=()=>viewer?.play();$('pause').onclick=()=>viewer?.pause();$('reset').onclick=()=>viewer?.reset();
$('export').onclick=async()=>{try{const run=await getRun(selected),blob=await new Response(new Blob([encodeRun(run)]).stream().pipeThrough(new CompressionStream('gzip'))).blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`microduck-${run.id}.json.gz`;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);status('백업 파일 생성 완료. 다운로드 목록에서 저장 여부를 확인하세요.');}catch(error){status(error.message,true);}};
$('import').onchange=async()=>{const file=$('import').files[0];if(!file)return;busy=true;controls();try{
 if(file.size>32*1048576)throw Error('가져오기 최대 압축 크기 32MiB');
 const reader=file.stream().pipeThrough(new DecompressionStream('gzip')).getReader(),parts=[];let size=0;
 while(true){const{value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>80*1048576){await reader.cancel();throw Error('가져오기 최대 해제 크기 80MiB');}parts.push(value);}
 const run=decodeRun(await new Blob(parts).text()),ref=await json('contract.json');
 const identity='browser-smoke-v1:'+ref.binary_sha256+':'+await digest(new TextEncoder().encode(JSON.stringify(ref.smoke_contract)));
 if(run.schema!=='microduck-browser-run-v1'||!Array.isArray(run.metrics)||run.metrics.length>100000||!Array.isArray(run.evaluations)||run.evaluations.length>1000||!run.config||!Number.isInteger(run.config.seed))throw Error('올바른 작업 백업이 아닙니다.');
 const p=new BrowserPPO({identity,hidden:ref.smoke_contract.hidden_dims});p.restore(run.initial);p.restore(run.checkpoint);
 if(await checkpointHash(run.checkpoint)!==run.sha256)throw Error('Checkpoint SHA 불일치');
 run.id=crypto.randomUUID();run.savedAt=Date.now();run.createdAt=Date.now();run.status='stopped';run.reason='호환 백업에서 가져옴';
 await saveRun(run);selected=run.id;status('백업의 가중치·optimizer·normalizer 검증 및 저장 완료');
 }catch(error){status(`가져오기 실패: ${error.message}`,true);}finally{busy=false;$('import').value='';await refresh();}};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&worker)worker.postMessage({type:'stop'});});
window.addEventListener('pagehide',()=>worker?.postMessage({type:'stop'}));
window.addEventListener('resize',()=>chart(drawnRun?.metrics??[]));
try{if(!window.isSecureContext||!window.Worker||!window.indexedDB||!window.DecompressionStream)throw Error('HTTPS, Worker, IndexedDB, gzip 지원이 필요한 브라우저입니다.');const ref=await json('contract.json');$('profile').textContent=JSON.stringify({enabled_rewards:ref.smoke_contract.reward_terms,disabled_rewards:ref.smoke_contract.disabled_reward_terms},null,2);await refresh();status('준비됨 · 학습 계산은 이 기기의 CPU Worker에서 실행됩니다.');
 if('serviceWorker' in navigator){navigator.serviceWorker.register('./microduck-browser-sw.js',{scope:'./microduck-browser.html'}).then(()=>navigator.serviceWorker.ready).then(()=>{$('offline').textContent='화면 오프라인 캐시 준비됨. 모델은 첫 학습 다운로드 완료 후 기기에 캐시됩니다. 저장 공간이 회수되면 다시 연결해야 합니다.';}).catch(()=>{$('offline').textContent='화면 오프라인 캐시를 만들지 못했습니다. 새로 열 때 인터넷 연결이 필요합니다.';});}}catch(error){status(error.message,true);$('start').disabled=true;}
