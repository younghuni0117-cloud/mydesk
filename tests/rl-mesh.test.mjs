import {test} from 'node:test';
import assert from 'node:assert/strict';
import {library,randomGeometry,discretize,meshLoops,meshTolerance,distance,validateLoops,area,contains} from '../rl-mesh/geometry.mjs';
import {defaults,MeshEnvironment,quality} from '../rl-mesh/mesh.mjs';
import {baseline,DQN,observation,validateCheckpoint} from '../rl-mesh/agent.mjs';
import {serialize} from '../rl-mesh/export.mjs';

function run(geometry,settings=defaults,agent=null,train=false){
  const env=new MeshEnvironment(geometry,settings);
  let candidates=env.candidates();
  while(candidates.length&&env.steps<settings.maxSteps){
    const state=observation(candidates),i=agent?agent.select(state,train?settings.epsilon:0):baseline(candidates);
    const reward=env.step(candidates[i]);
    candidates=env.candidates();
    if(train)agent.learn(state,i,reward,observation(candidates),!candidates.length);
  }
  const metrics=env.validate();
  return {env,metrics};
}

test('all 36 CAD definitions produce conforming quads with complete coverage at default settings',()=>{
  assert.equal(library.length,36);
  for(const geometry of library){
    const {env,metrics}=run(geometry);
    assert.equal(metrics.quadRate,1,geometry.name);
    assert.ok(Math.abs(metrics.coverage-1)<1e-8,geometry.name);
    assert.equal(metrics.folded,0,geometry.name);
    assert.equal(env.front.size,0,geometry.name);
    assert.ok(env.quads.every(q=>new Set(q).size===4));
    for(const quad of env.quads){
      const points=quad.map(id=>env.points[id]);
      const p=[0,1].map(axis=>points.reduce((s,v)=>s+v[axis]/4,0));
      assert.ok(contains(env.loops[0],p)&&!env.loops.slice(1).some(hole=>contains(hole,p)),geometry.name);
    }
    const meshArea=env.quads.reduce((s,q)=>s+area(q.map(id=>env.points[id])),0);
    assert.ok(Math.abs(meshArea-env.domain)<1e-6,geometry.name);
  }
});

test('seeded Random CAD is reproducible and validates across all difficulty levels',()=>{
  for(let level=1;level<=4;level++)for(let seed=0;seed<12;seed++){
    const geometry=randomGeometry(seed,level);
    assert.deepEqual(randomGeometry(seed,level),geometry);
    validateLoops(discretize(geometry));
    run(geometry,{...defaults,smoothing:0});
  }
});
test('DQN masks actions, changes weights through replay, and preserves inference after reload',()=>{
  const settings={...defaults,buffer:450},agent=new DQN(settings);
  for(let i=0;i<3;i++)run(library[11],settings,agent,true);
  assert.ok(agent.updates>120);
  assert.notDeepEqual(agent.net,agent.initial);
  const exported=JSON.parse(JSON.stringify(agent.checkpoint()));
  const restored=new DQN(settings,validateCheckpoint(exported));
  assert.equal(restored.updates,agent.updates);
  const state=observation(new MeshEnvironment(library[5],settings).candidates());
  state[0]=null;
  assert.notEqual(agent.select(state),0);
  assert.equal(agent.select(state),restored.select(state));
  const before=structuredClone(restored.net);
  run(library[5],settings,restored);
  assert.deepEqual(restored.net,before);
});
test('element quality is computed from actual coordinates and rejects reversal',()=>{
  const square=[[0,0],[1,0],[1,1],[0,1]];
  const q=quality(square);
  assert.deepEqual(q,{jac:1,aspect:1,minAngle:90,maxAngle:90,bad:false});
  assert.equal(quality([...square].reverse()).jac,-1);
});
test('exports share node IDs, valid counter-clockwise elements and boundary sets',()=>{
  const {env}=run(library[21]);
  const snapshot=env.snapshot();
  const [body]=serialize('json',snapshot,library[21],'CPS4');
  const {nodes,elements,boundary}=JSON.parse(body);
  assert.equal(nodes.length,new Set(nodes.map(p=>p.join(','))).size);
  assert.ok(boundary.every(id=>id>0&&id<=nodes.length));
  assert.ok(elements.every(q=>quality(q.map(id=>nodes[id-1])).jac>0));
  for(const type of ['CPS4','CPE4','S4']){
    const [inp]=serialize('inp',snapshot,library[21],type);
    assert.ok(inp.includes('*Element, type='+type+', elset=QUADS'));
    assert.ok(inp.includes('*Nset, nset=CAD_BOUNDARY'));
  }
  assert.ok(serialize('csv',snapshot,library[21])[0].startsWith('record,id,x,y'));
  assert.ok(serialize('svg',snapshot,library[21])[0].startsWith('<svg'));
});
test('mesh limits fail explicitly and incomplete meshes are rejected',()=>{
  assert.throws(()=>new MeshEnvironment(library[0],{...defaults,maxElements:10}),/Maximum Element/);
  const env=new MeshEnvironment(library[0],defaults);
  env.step(env.candidates()[0]);
  assert.throws(()=>env.validate(),/검증 실패/);
});

test('backtracking removes a patch, rejects the same candidate, and allows regeneration',()=>{
  const env=new MeshEnvironment(library[4],defaults);
  const candidate=env.candidates()[0];
  env.step(candidate);
  assert.equal(env.quads.length,candidate.cells.length);
  assert.equal(env.rollback(),true);
  assert.equal(env.quads.length,0);
  assert.equal(env.snapshot().removed.length,candidate.cells.length);
  assert.equal(env.covered,0);
  assert.equal(env.candidates().find(c=>c.id===candidate.id&&c.position.join()===candidate.position.join()).valid,false);
  let candidates;
  while((candidates=env.candidates()).length)env.step(candidates[baseline(candidates)]);
  assert.ok(Math.abs(env.validate().coverage-1)<1e-8);
});

test('navigation adds Studio to cached menus without changing a customized link',async()=>{
  const {DEFAULT_MENUS,withRLMeshMenu,validateMenus,visibleMenus}=await import('../navigation-data.mjs');
  const old=DEFAULT_MENUS.filter(m=>m.id!=='rl-mesh-studio');
  const hydrated=withRLMeshMenu(old);
  assert.equal(validateMenus(hydrated).length,old.length+1);
  assert.deepEqual(hydrated.slice(0,-1),old);
  assert.equal(hydrated.at(-1).parent_id,'reinforcement-learning');
  const previous=hydrated.map(m=>m.id==='rl-mesh-studio'?{...m,parent_id:'experiments'}:m);
  assert.deepEqual(withRLMeshMenu(previous),hydrated);
  const customized=hydrated.map(m=>m.id==='rl-mesh-studio'?{...m,parent_id:'ai'}:m);
  assert.equal(withRLMeshMenu(customized),customized);
  const withoutLearning=old.filter(m=>m.id!=='reinforcement-learning');
  assert.equal(withRLMeshMenu(withoutLearning).at(-1).parent_id,'experiments');
  const hidden=hydrated.map(m=>m.id==='rl-mesh-studio'?{...m,hidden:true}:m);
  assert.equal(withRLMeshMenu(hidden),hidden);
  assert.ok(!visibleMenus(hidden).some(m=>m.id==='rl-mesh-studio'));
});

test('imports planar DXF loops and validates editable CAD geometry',async()=>{
  const {parseDXF,validateGeometry}=await import('../rl-mesh/import.mjs');
  for(const geometry of library)assert.equal(validateGeometry(geometry),geometry);
  const dxf=[0,'SECTION',2,'ENTITIES',0,'LWPOLYLINE',90,4,70,1,
    10,-40,20,-20,42,.2,10,40,20,-20,10,40,20,20,10,-40,20,20,
    0,'CIRCLE',10,0,20,0,40,8,0,'ENDSEC',0,'EOF'].join('\n');
  const geometry=parseDXF(dxf,'DXF example');
  assert.equal(geometry.outer[0].type,'arc');
  assert.equal(geometry.holes.length,1);
  assert.equal(run(geometry).metrics.folded,0);
  assert.throws(()=>parseDXF(dxf.replace('\n70\n1\n','\n70\n0\n'),'open'),/닫아/);
  assert.throws(()=>validateGeometry({...geometry,outer:geometry.outer.slice(0,-1)}),/닫혀/);
});

test('orthogonal CAD produces right-angle quads with near-unit aspect on rectangular faces',()=>{
  for(const name of ['Rectangle','Square','L-Shape','T-Shape','U-Shape','Cross Shape']){
    const geometry=library.find(g=>g.name===name),{metrics}=run(geometry);
    assert.equal(metrics.bad,0,name);
    assert.equal(metrics.nearSquareRate,1,name);
    assert.ok(metrics.minJac>0.999999,name);
  }
  const {metrics}=run(library[1]);
  assert.ok(metrics.maxAspect<1.000001);
});
test('curved CAD uses conforming O-grids and reaches shape-specific quality floors',()=>{
  for(const [name,minAverage,maxAspect] of [['Circle',.95,1.4],['Circular Hole Plate',.82,2],['Multi Hole Plate',.75,2.6]]){
    const geometry=library.find(g=>g.name===name),{env,metrics}=run(geometry);
    assert.equal(env.structured,true,name);
    assert.ok(metrics.jac>=minAverage,name);
    assert.ok(metrics.aspect<=maxAspect,name);
    assert.ok(metrics.boundaryError<=meshTolerance(defaults),name);
  }
});

test('fitting moves real interior nodes while keeping all CAD and hole boundary coordinates fixed',()=>{
  const geometry=library.find(g=>g.name==='Circular Hole Plate');
  const initial=run(geometry,{...defaults,smoothing:0}).metrics;
  const {env,metrics}=run(geometry);
  assert.ok(metrics.movedNodes>20);
  assert.ok(metrics.jac>initial.jac);
  assert.ok(metrics.aspect<initial.aspect);
  assert.ok(env.motion&&env.movedNodes.has(env.motion.node));
  assert.notDeepEqual(env.motion.from,env.motion.to);
  assert.deepEqual(env.points[env.motion.node],env.motion.to);
  assert.ok([...env.movedNodes].every(node=>!env.boundary.has(node)));
  assert.ok(Math.abs(metrics.coverage-1)<1e-8);
});

test('local remesh changes interior connectivity while preserving nodes, patch quality, and CAD boundaries',()=>{
  const geometry=library.find(g=>g.name==='Multi Branch');
  const env=new MeshEnvironment(geometry,defaults);
  let candidates, applied=0;
  while((candidates=env.candidates()).length){
    const action=candidates[baseline(candidates)];
    if(action.remesh){
      const positions=structuredClone(env.points), boundary=[...env.boundaryEdges], elementCount=env.quads.length;
      const prior=action.remesh.map(index=>env.quads[index].slice());
      const before=Math.min(...prior.map(ids=>quality(ids.map(id=>positions[id])).jac));
      env.step(action);
      const after=action.remesh.map(index=>env.quads[index]);
      assert.notDeepEqual(after,prior);
      assert.ok(Math.min(...after.map(ids=>quality(ids.map(id=>positions[id])).jac))>=before-1e-9);
      assert.deepEqual(env.points,positions);
      assert.deepEqual([...env.boundaryEdges],boundary);
      assert.equal(env.quads.length,elementCount);
      assert.notDeepEqual(env.reconnection.before,env.reconnection.after);
      applied++;
    }else env.step(action);
  }
  assert.ok(applied>0);
  assert.equal(env.validate().remeshCount,applied);
  assert.equal(run(geometry,{...defaults,remesh:false}).metrics.remeshCount,0);
});

test('CAD cut partitions share conforming interior edges and preserve boundary and coverage',async()=>{
  const {cutCandidates}=await import('../rl-mesh/cuts.mjs');
  for(const name of ['Filleted L-Shape','Multi Hole Plate']){
    const geometry=library.find(g=>g.name===name);
    const cuts=cutCandidates(geometry,defaults);
    assert.ok(cuts.length,name);
    for(const cut of cuts){
      const env=new MeshEnvironment(geometry,defaults,cut);
      let actions;
      while((actions=env.candidates()).length)env.step(actions[baseline(actions)]);
      assert.ok(Math.abs(env.validate().coverage-1)<1e-8);
      assert.ok(env.seamEdges.size>0);
      for(const key of env.seamEdges){
        assert.equal(env.edges.get(key),2);
        assert.ok(!env.boundaryEdges.has(key));
      }
      assert.ok([...env.seamNodes].every(id=>!env.movedNodes.has(id)));
      const mesh=JSON.parse(serialize('json',env.snapshot(),geometry,'CPS4')[0]);
      assert.equal(mesh.cutEdges.length,env.seamEdges.size);
      assert.ok(mesh.cutEdges.flat().every(Number.isInteger));
    }
  }
});

test('each simultaneous smoothing batch moves several nodes without shared element conflicts',()=>{
  const geometry=library.find(g=>g.name==='Circular Hole Plate');
  const env=new MeshEnvironment(geometry,defaults);
  let candidates,maxBatch=0;
  while((candidates=env.candidates()).length){
    if(candidates[0].move===undefined){env.step(candidates[baseline(candidates)]);continue;}
    const batch=env.collectSmoothingBatch(candidates,32,baseline);
    const visited=new Set();
    for(const {candidates:options,choice} of batch){
      const moving=options[choice].move;
      assert.ok(!env.boundary.has(moving)&&!env.seamNodes.has(moving));
      for(const quad of env.adjacency[moving]){
        assert.ok(!visited.has(quad));
        visited.add(quad);
      }
    }
    for(const {candidates:options,choice} of batch)env.step(options[choice]);
    maxBatch=Math.max(maxBatch,batch.length);
  }
  assert.ok(maxBatch>4);
  assert.ok(Math.abs(env.validate().coverage-1)<1e-8);
});

test('multiple CAD-point cuts and detected symmetry axes can constrain one conforming quad mesh',async()=>{
  const {cutCandidates}=await import('../rl-mesh/cuts.mjs');
  const geometry=library.find(g=>g.name==='Cross Shape');
  const candidates=cutCandidates(geometry,defaults);
  assert.ok(candidates.length<=8);
  const cad=candidates.find(plan=>plan.segments.length>=2&&plan.anchors.length>=2);
  const symmetric=candidates.find(plan=>plan.sources.includes('대칭축'));
  assert.ok(cad&&symmetric);
  for(const anchor of cad.anchors)assert.ok(cad.segments.some(segment=>segment.includes(anchor)));
  for(const plan of [cad,symmetric]){
    assert.equal(plan.regions.length,plan.segments.length+1);
    const env=new MeshEnvironment(geometry,defaults,plan);
    let actions;
    while((actions=env.candidates()).length)env.step(actions[baseline(actions)]);
    const m=env.validate();
    assert.ok(Math.abs(m.coverage-1)<1e-8);
    assert.ok(m.minJac>.999999);
    assert.ok([...env.seamEdges].every(key=>env.edges.get(key)===2));
  }
  assert.ok(cutCandidates(geometry,{...defaults,maxCutSegments:1}).every(plan=>plan.segments.length===1));
});

test('curve segments are sampled at even lengths with fewer edges at a larger Global Size',()=>{
  const circle=library.find(g=>g.name==='Circle');
  const fine=meshLoops(circle,{...defaults,size:6})[0],coarse=meshLoops(circle,{...defaults,size:12})[0];
  assert.ok(fine.length>coarse.length);
  const chords=coarse.map((p,i)=>distance(p,coarse[(i+1)%coarse.length]));
  assert.ok(Math.max(...chords)/Math.min(...chords)<1.01);
  let error=0;
  meshLoops(circle,{...defaults,size:12,autoTolerance:false,tolerance:.15},value=>{error=Math.max(error,value);});
  assert.ok(error<=.15);
});

test('cut rectilinear mesh follows a rotated CAD local axis',async()=>{
  const rotate=([x,y])=>[x*Math.cos(.35)-y*Math.sin(.35),x*Math.sin(.35)+y*Math.cos(.35)];
  const original=library.find(g=>g.name==='Cross Shape');
  const geometry={...original,outer:original.outer.map(segment=>({...segment,a:rotate(segment.a),b:rotate(segment.b)}))};
  const {cutCandidates}=await import('../rl-mesh/cuts.mjs');
  const cut=cutCandidates(geometry,defaults).find(plan=>plan.segments.length>=2);
  assert.ok(cut);
  const env=new MeshEnvironment(geometry,defaults,cut);
  let c;while((c=env.candidates()).length)env.step(c[baseline(c)]);
  const metrics=env.validate();
  assert.ok(metrics.directionRate>.9999);
  assert.ok(metrics.minJac>.9999);
  assert.ok(env.seamEdges.size>0);
});
