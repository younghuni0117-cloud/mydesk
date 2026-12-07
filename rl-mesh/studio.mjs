import {library,discretize,randomGeometry} from './geometry.mjs';
import {defaults} from './mesh.mjs?v=globalsize8';
import {validateCheckpoint} from './agent.mjs?v=globalsize8';
import {Viewport,previewPath,chart} from './view.mjs?v=globalsize8';
import {restore,persist} from './storage.mjs?v=globalsize8';
import {serialize,download} from './export.mjs?v=globalsize8';
import {parseDXF,validateGeometry} from './import.mjs';

const by=id=>document.getElementById(id);
const status=text=>{by('status').textContent=text;};
const fields={
  'mesh-settings':[
    ['minSize','Minimum Element Size',1,60,.5],['maxSize','Maximum Element Size',1,60,.5],
    ['autoTolerance','Global Size 기반 자동 형상 공차'],['tolerance','수동 형상 공차',.035,2,.001],['local','Local Refinement'],['remesh','국부 재메쉬'],['cutting','CAD 절단 탐색'],['maxCutSegments','최대 절단선',1,12,1],
    ['maxElements','Maximum Element Count',3,18000,1],['smoothing','Smoothing Iteration',0,6,1],
    ['maxSteps','Maximum Generation / RL Step',1,12000,1],['backtracks','Maximum Backtracking Count',0,80,1]
  ],
  'rl-settings':[
    ['episodes','Episode Count',1,500,1],['rate','Learning Rate',.0001,.03,.0001],
    ['epsilon','Exploration Rate',0,1,.01],['gamma','Discount Factor',0,.999,.001],
    ['buffer','Replay Buffer Size',16,10000,1],['seed','Random Seed',0,4294967295,1]
  ],
  'reward-settings':[
    ['coverageWeight','Coverage'],['qualityWeight','Scaled Jacobian'],['sizeWeight','Element Size'],
    ['finishWeight','Completion'],['angleWeight','Angle'],['aspectWeight','Aspect Ratio'],
    ['uniformWeight','Neighbor Size'],['boundaryWeight','Boundary'],['penaltyWeight','Penalty']
  ].map(([key,title])=>[key,title,0,20,.01])
};
for(const [group,items] of Object.entries(fields))for(const [key,title,min,max,step] of items){
  const label=document.createElement('label'), input=document.createElement('input');
  input.id=key;input.type=min===undefined?'checkbox':'number';
  if(min!==undefined)Object.assign(input,{min,max,step,required:true});
  label.append(title,input);by(group).append(label);
}
const dataFields=Object.values(fields).flat();
const viewport=new Viewport(by('canvas'),by('contour'));
const worker=new Worker(new URL('./worker.mjs?v=globalsize8',import.meta.url),{type:'module'});
let settings={...defaults},geometry=library.find(item=>item.name==='Filleted L-Shape'),frame=null,exportFrame=null;
let checkpoint=null,cutCheckpoint=null,history=[],completed=0,paused=false,mode=null,phase='대기 중',elapsed=0,episode=0,step=0,reward=0,ready=false;
const options=['scope','benchmark-scope','random-level','speed','view-mode'];
const initialSettings={scope:'selected','benchmark-scope':'selected','random-level':'1',speed:1,'view-mode':'filled',visual:false,theme:''};
let preferences={...initialSettings};
const preview=geometry=>discretize(geometry,5,.12);
const mobile=matchMedia('(max-width: 760px)');
function monitorLayout(){by('monitor').open=!mobile.matches;}
mobile.addEventListener('change',monitorLayout);monitorLayout();
const list=(target,entries)=>{
  if(!target.children.length)for(const [title] of entries){
    const div=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');
    dt.textContent=title;div.append(dt,dd);target.append(div);
  }
  entries.forEach(([,value],i)=>target.children[i].lastElementChild.textContent=value);
};
const number=(n,d=2)=>Number.isFinite(n)?n.toFixed(d):'—';
const percent=n=>number(n*100,1)+'%';
function monitoring(){
  const m=frame?.metrics,c=m?.coverage??0;
  by('remesh-legend').hidden=!frame?.reconnection||phase!=='3/4 국부 재메쉬';
  by('coverage').textContent=percent(c);by('coverage-bar').value=c;by('phase').textContent=paused?'일시정지':phase;by('fit-stage').textContent=paused?'일시정지':phase;
  list(by('metrics'),[
    ['Nodes',m?.nodeCount??0],['Elements',m?.count??0],['Quad 비율',m?.count?percent(m.quadRate):'—'],
    ['정사각형에 가까운 비율',m?.count?percent(m.nearSquareRate):'—'],['CAD 방향 정렬',m?.count&&m.directionRate!==undefined?percent(m.directionRate):'—'],['평균 Aspect Ratio',number(m?.count?m.aspect:undefined)],['평균 Scaled Jacobian',number(m?.count?m.jac:undefined,3)],
    ['최소 Scaled Jacobian',number(m?.count?m.minJac:undefined,3)],['이동한 노드',m?.movedNodes??0],['국부 재메쉬',m?.remeshCount??0],['품질 기준 미달',m?.bad??0],['Episode',episode],
    ['Step',step],['Reward',number(reward)],['실행 시간',number(elapsed,1)+' s'],['메쉬 모델 업데이트',checkpoint?.updates??0],['절단 모델 업데이트',cutCheckpoint?.updates??0]
  ]);
  list(by('ranges'),[['Jacobian 최소–최대',m?.count?number(m.minJac,3)+'–'+number(m.maxJac,3):'—'],['Aspect 최소–최대',m?.count?number(m.minAspect)+'–'+number(m.maxAspect):'—'],['각도 최소–최대',m?.count?number(m.minAngle,1)+'°–'+number(m.maxAngle,1)+'°':'—'],['반전 요소',m?.folded??0],['경계 오차 상한',number(m?.boundaryError,4)]]);
  by('histogram').textContent=m?.count?'Jacobian 구간별 요소 수 (0.2 간격) · '+m.distribution.join(' / '):'';
}
function charts(){
  chart(by('reward-chart'),history.slice(-100),h=>h.reward);
  chart(by('quality-chart'),history.slice(-100),h=>h.metrics?.jac??0,[0,1]);
}
new ResizeObserver(charts).observe(by('reward-chart'));
by('monitor').addEventListener('toggle',charts);
function buttons(){
  const running=!!mode;
  for(const id of ['library-button','generate','train','benchmark','reset-mesh','random','settings-button','load-model','reset-training','size'])by(id).disabled=running||!ready;
  by('pause').disabled=by('stop').disabled=!running;
  by('pause').textContent=paused?'Resume':'Pause';
  by('save-model').disabled=running||!checkpoint?.updates;
  by('export-button').disabled=running||!exportFrame;
  by('export-button').title='마지막으로 검증된 생성 메쉬 내보내기';
}
function updateGeometry(next,stored=null){
  geometry=next;frame=stored;exportFrame=stored;
  phase=stored?'메쉬 완료':'대기 중';elapsed=episode=step=reward=0;
  by('geometry-name').textContent=next.name;
  const loops=preview(next);
  by('selected-preview').setAttribute('d',previewPath(loops,36,28));
  viewport.setGeometry(loops,stored);monitoring();buttons();
}
function policy(id='DQN'){
  by('policy').textContent=id;
}
function save(){
  if(!ready)return;
  const session={version:2,settings,geometry,preferences,checkpoint,cutCheckpoint,history,completed,frame:exportFrame};
  persist(session).then(()=>{by('storage-status').textContent='이 브라우저에 저장됨';}).catch(()=>{by('storage-status').textContent='브라우저 저장 실패';});
}
function syncFields(){
  by('size').value=settings.size;
  by('tolerance').disabled=settings.autoTolerance;
  for(const [key,,min] of dataFields){
    if(min===undefined)by(key).checked=settings[key];else by(key).value=settings[key];
  }
  for(const key of options){
    if(key==='speed')by(key).selectedIndex=preferences[key];else by(key).value=preferences[key];
  }
  by('visual').checked=preferences.visual;
  viewport.setMode(preferences['view-mode']);
  applyTheme();
}
function applyTheme(){
  const dark=preferences.theme?preferences.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;
  document.body.dataset.meshTheme=dark?'dark':'light';
  by('theme').textContent=dark?'라이트 모드':'다크 모드';by('theme').setAttribute('aria-pressed',String(dark));charts();
}
function settingsFromControls(){
  const values={...settings,size:by('size').valueAsNumber};
  if(!by('size').checkValidity()||!Number.isFinite(values.size))throw Error('목표 Mesh Size를 확인하세요.');
  return values;
}
function start(nextMode){
  if(mode||!ready)return;
  try{settings=settingsFromControls();}catch(error){status(error.message);return;}
  if(settings.minSize>settings.size||settings.maxSize<settings.size){status('Minimum ≤ Global Size ≤ Maximum 범위에서 Mesh Size를 설정하세요.');return;}
  if(nextMode==='generation'){exportFrame=null;by('cut-trials').replaceChildren();by('cut-results').hidden=true;}
  if(nextMode!=='benchmark'){frame=null;viewport.setGeometry(preview(geometry));}
  mode=nextMode;paused=false;episode=step=reward=elapsed=0;
  phase=nextMode==='generation'?'CAD 경계 분석':nextMode==='training'?'DQN 학습':'Benchmark';
  policy(nextMode==='training'?'DQN 반복 학습':nextMode==='benchmark'?'Benchmark':'DQN 최적화');
  status(nextMode==='training'?'메쉬 생성을 반복해 모델을 업데이트합니다.':nextMode==='generation'
    ?'CAD 경계에 맞게 요소를 배치하고 내부 노드를 최적화합니다.'
    :phase+' 실행 중');
  buttons();monitoring();save();
  worker.postMessage({type:'run',mode,settings,geometry,checkpoint,cutCheckpoint,completed,
    scope:preferences[nextMode==='benchmark'?'benchmark-scope':'scope'],speed:preferences.speed,visual:preferences.visual});
}
function compare(rows,stopped){
  const table=by('benchmark-body'),details=by('benchmark-cases');
  table.replaceChildren();details.replaceChildren();
  for(const name of new Set(rows.map(r=>r.policy))){
    const items=rows.filter(r=>r.policy===name),avg=get=>items.reduce((sum,r)=>sum+get(r),0)/items.length;
    const tr=document.createElement('tr');
    for(const value of [name,percent(avg(r=>+r.success))+' ('+items.filter(r=>r.success).length+'/'+items.length+')',percent(avg(r=>r.metrics?.coverage||0)),
      number(avg(r=>r.metrics?.jac||0),3)+' / '+number(Math.min(...items.map(r=>r.metrics?.minJac||0)),3),
      number(avg(r=>r.metrics?.count||0),0),number(avg(r=>r.time),3)+' s',number(avg(r=>r.reward))]){
      const td=document.createElement('td');td.textContent=value;tr.append(td);
    }
    table.append(tr);
  }
  for(const row of rows){
    const li=document.createElement('li');
    li.textContent=row.geometry+' · '+row.policy+' · '+(row.success?'성공':'실패')+' · '+percent(row.metrics?.coverage||0)+' · '+row.message;details.append(li);
  }
  by('benchmark-results').hidden=false;
  by('benchmark-note').textContent=(stopped?'중지 · ':'')+rows.length+'회 실행'+(checkpoint?.updates?'':' · 메쉬를 한 번 생성하면 학습된 모델도 비교할 수 있습니다.');
}
worker.addEventListener('message',({data})=>{
  if(data.type==='frame'){
    frame=data.frame;
    if(mode==='training'&&episode!==data.episode)viewport.setGeometry(frame.loops,frame);else viewport.setFrame(frame);
    phase=frame.smoothBatch?'2/4 노드 일괄 조정 · '+frame.smoothBatch+'개':frame.phase;step=frame.step;reward=frame.reward;
    episode=data.episode;elapsed=data.elapsed;monitoring();
  }else if(data.type==='progress'){
    ({episode,step,reward,elapsed}=data);monitoring();
  }else if(data.type==='result'){
    const {result}=data;
    phase=result.success?'메쉬 완료':'생성 중단';
    if(result.success)exportFrame=frame;
    const moved=result.metrics?.movedNodes??0;
    const remeshed=result.metrics?.remeshCount??0;
    status(result.success?(result.qualityTarget===false?'품질 목표 미달 · 검증된 후보 중 최고 점수':result.message)+' · 적용: '+(result.cutLabel??'원형상 유지')+' · 노드 '+moved+'개 이동 · 재메쉬 '+remeshed+'회':result.message);
    monitoring();save();
  }else if(data.type==='episode'){
    completed=data.index;episode=data.index;step=data.result.step;reward=data.result.reward;elapsed=data.elapsed;
    if(mode==='training'&&!preferences.visual){
      frame=data.result.metrics?{metrics:data.result.metrics}:null;
    }
    history.push({index:data.index,...data.result});
    if(history.length>1000)history.shift();
    if(mode==='training')status(data.result.geometry+' · Episode '+episode+' · '+data.result.message);
    charts();monitoring();
  }else if(data.type==='cut-attempt'){
    phase='CAD 분할안 준비';
    frame=null;viewport.setGeometry(preview(geometry));
    if(data.cuts.length)viewport.setFrame({loops:preview(geometry),quads:[],boundary:[],latest:[],points:[],cuts:data.cuts,cutAnchors:data.cutAnchors,regions:data.regions});
    status(data.cuts.length?data.label+' · 이어서 분할 영역에 Quad를 생성합니다.':data.label);monitoring();
  }else if(data.type==='cut-trial'){
    by('cut-results').hidden=false;
    by('cut-trials').replaceChildren(...data.trials.map(trial=>{
      const item=document.createElement('li'),m=trial.metrics;
      item.textContent=trial.label+' · 절단선 '+trial.segments+'개 · '+(trial.success?'검증 통과':'검증 실패')
        +(m?' · 평균 Jacobian '+number(m.jac,3)+' · 종횡비 '+number(m.aspect):'');
      return item;
    }));
  }else if(data.type==='stage'){
    phase=data.phase;monitoring();
  }else if(data.type==='checkpoint'){
    checkpoint=data.checkpoint;cutCheckpoint=data.cutCheckpoint??cutCheckpoint;save();monitoring();
  }else if(data.type==='benchmark'){
    phase=data.stopped?'Benchmark 중지':'Benchmark 완료';compare(data.rows,data.stopped);
    status(phase);monitoring();
  }else if(data.type==='training-end'){
    elapsed=data.elapsed;phase=data.stopped?'학습 중지':'학습 완료';if(exportFrame){frame=exportFrame;viewport.setGeometry(preview(geometry),exportFrame);}
    status(phase+' · 모델 업데이트 '+(checkpoint?.updates??0)+'회 · 결과물을 만들려면 강화학습 기반 메쉬 생성을 누르세요.');monitoring();
  }else if(data.type==='error'){
    phase='실행 실패';status(data.message);monitoring();
  }else if(data.type==='idle'){
    mode=null;paused=false;policy();buttons();monitoring();
  }
});
worker.addEventListener('error',e=>{mode=null;paused=false;phase='Worker 오류';status(e.message||'연산 Worker를 시작할 수 없습니다.');buttons();monitoring();});
const action=(id,fn)=>by(id).addEventListener('click',fn);
action('generate',()=>start('generation'));action('benchmark',()=>start('benchmark'));
action('pause',()=>{paused=!paused;worker.postMessage({type:paused?'pause':'resume'});buttons();monitoring();});
action('stop',()=>{worker.postMessage({type:'stop'});status('현재 연산이 끝나면 중지합니다.');});
action('reset-mesh',()=>{updateGeometry(geometry);status('메쉬를 초기화했습니다.');save();});
action('reset-training',()=>{
  if(!checkpoint?.updates&&!history.length)return;
  if(!window.confirm('학습 모델과 이력을 초기화하시겠습니까?'))return;
  checkpoint=null;cutCheckpoint=null;history=[];completed=0;episode=0;step=0;reward=0;
  policy();charts();monitoring();buttons();status('학습 모델과 이력을 초기화했습니다.');save();
});
action('theme',()=>{preferences.theme=document.body.dataset.meshTheme==='dark'?'light':'dark';applyTheme();save();});
action('fit',()=>viewport.fit());action('zoom-in',()=>viewport.zoom(1.25));action('zoom-out',()=>viewport.zoom(.8));
action('fullscreen',async()=>{
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await by('viewport').requestFullscreen();
  }catch{status('이 브라우저에서 전체 화면을 사용할 수 없습니다.');}
});
function cards(){
  const level=Number(by('level-filter').value);
  const grid=by('geometry-grid');grid.replaceChildren();
  for(const item of library.filter(g=>!level||g.level===level)){
    const button=document.createElement('button'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS(svg.namespaceURI,'path'),level=document.createElement('small');
    button.type='button';button.setAttribute('aria-pressed',String(item.name===geometry.name));
    svg.setAttribute('viewBox','0 0 85 48');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',previewPath(preview(item),85,48));path.setAttribute('fill-rule','evenodd');svg.append(path);
    level.textContent='Level '+item.level;button.append(svg,item.name,level);grid.append(button);
    button.addEventListener('click',()=>{updateGeometry(item);by('library-dialog').close();status(item.name+' 선택됨');save();});
  }
}
action('library-button',()=>{cards();by('dxf-error').hidden=true;by('library-dialog').showModal();});
action('geometry-edit',()=>{
  by('geometry-json').value=JSON.stringify(geometry,null,2);by('geometry-error').textContent='';
  by('library-dialog').close();by('geometry-dialog').showModal();
});
by('geometry-form').addEventListener('submit',e=>{
  e.preventDefault();
  try{
    const json=by('geometry-json').value;
    if(json.length>250_000)throw Error('CAD JSON이 너무 큽니다.');
    const next=validateGeometry(JSON.parse(json));
    updateGeometry(next);by('geometry-dialog').close();status(next.name+' 적용됨');save();
  }catch(error){by('geometry-error').textContent=error.message;}
});
action('dxf-open',()=>by('dxf-file').click());
by('dxf-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>500_000)throw Error('DXF 파일이 너무 큽니다.');
    const next=parseDXF(await file.text(),file.name.replace(/\.dxf$/i,''));
    if(mode)return;
    updateGeometry(next);by('library-dialog').close();status(next.name+' 불러옴');save();
  }catch(error){by('dxf-error').hidden=false;by('dxf-error').textContent=error.message;}
});
by('level-filter').addEventListener('change',cards);
for(const button of document.querySelectorAll('[data-close]'))button.addEventListener('click',()=>by(button.dataset.close).close());
action('settings-button',()=>{syncFields();by('settings-error').textContent='';by('settings-dialog').showModal();});
by('settings-form').addEventListener('submit',e=>{
  e.preventDefault();
  try{
    const next=settingsFromControls();
    for(const [key,,min] of dataFields)next[key]=min===undefined?by(key).checked:by(key).valueAsNumber;
    if(next.minSize>next.maxSize)throw Error('Minimum Element Size는 Maximum Element Size 이하여야 합니다.');
    settings=next;
    for(const key of ['scope','benchmark-scope','random-level'])preferences[key]=by(key).value;
    preferences.visual=by('visual').checked;
    by('settings-dialog').close();save();
    if(e.submitter?.id==='train')start('training');
  }catch(error){by('settings-error').textContent=error.message;}
});
by('autoTolerance').addEventListener('change',()=>{by('tolerance').disabled=by('autoTolerance').checked;});
by('size').addEventListener('change',()=>{try{settings=settingsFromControls();save();}catch(error){status(error.message);}});
by('view-mode').addEventListener('change',()=>{preferences['view-mode']=by('view-mode').value;viewport.setMode(preferences['view-mode']);save();});
by('speed').addEventListener('change',()=>{preferences.speed=by('speed').selectedIndex;worker.postMessage({type:'speed',value:preferences.speed});save();});
action('random',()=>{
  try{
    const next=randomGeometry(settings.seed,Number(preferences['random-level']));
    updateGeometry(next);status(next.name+' · 같은 Seed로 재현할 수 있습니다.');save();
  }catch(error){status(error.message);}
});
action('export-button',()=>by('export-dialog').showModal());
by('format').addEventListener('change',()=>{by('element-label').hidden=by('format').value!=='inp';});
by('export-form').addEventListener('submit',e=>{
  e.preventDefault();
  const format=by('format').value;
  try{
    const [content,mime]=serialize(format,exportFrame,geometry,by('element-type').value);
    download('rl-mesh.'+format,content,mime);by('export-dialog').close();
  }catch(error){status(error.message);}
});
action('save-model',()=>download('rl-mesh-dqn.json',JSON.stringify({version:2,checkpoint,cutCheckpoint,history,completed}),'application/json'));
action('load-model',()=>by('model-file').click());
by('model-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>25_000_000)throw Error('모델 파일이 너무 큽니다.');
    const model=JSON.parse(await file.text());
    if(model.version!==2)throw Error('이전 메쉬 엔진의 모델입니다. 현재 엔진에서 AI 학습을 시작하세요.');
    const next=validateCheckpoint(model.checkpoint);
    if(mode)return;
    checkpoint=next;cutCheckpoint=model.cutCheckpoint?validateCheckpoint(model.cutCheckpoint):null;
    history=Array.isArray(model.history)?model.history.filter(h=>Number.isSafeInteger(h?.index)&&Number.isFinite(h.reward)&&(!h.metrics||Number.isFinite(h.metrics.jac))).slice(-1000):[];
    completed=Math.max(Number.isSafeInteger(model.completed)&&model.completed>=0?model.completed:0,history.at(-1)?.index??0);
    policy();charts();monitoring();buttons();status('DQN 모델을 불러왔습니다.');save();
  }catch(error){status(error.message);}
});
updateGeometry(geometry);syncFields();
try{
  const stored=await restore();
  if(stored?.version===1||stored?.version===2){
    settings={...defaults,...stored.settings};
    if(stored.settings?.autoTolerance===undefined&&Number.isFinite(stored.settings?.tolerance)&&stored.settings.tolerance!==defaults.tolerance)settings.autoTolerance=false;
    preferences={...initialSettings,...stored.preferences};
    const current=stored.version===2;
    checkpoint=current&&stored.checkpoint?validateCheckpoint(stored.checkpoint):null;
    cutCheckpoint=current&&stored.cutCheckpoint?validateCheckpoint(stored.cutCheckpoint):null;
    history=current?stored.history??[]:[];completed=current?stored.completed??0:0;episode=completed;
    if(stored.geometry){validateGeometry(stored.geometry);updateGeometry(stored.geometry,current?stored.frame:null);episode=completed;}
    syncFields();
    by('storage-status').textContent=current?'저장된 세션을 복원했습니다.':'형상과 설정을 복원했습니다. 새 엔진으로 메쉬를 다시 생성할 수 있습니다.';
  }
}catch{by('storage-status').textContent='저장된 세션을 읽을 수 없습니다.';}
ready=true;policy();monitoring();charts();buttons();
