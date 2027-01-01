const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  page.on('console',message=>{if(message.text().startsWith('probe-stage'))console.log(message.text());});
  await page.goto(process.env.MICRODUCK_WASM_ORIGIN+'/probe.html');
  await page.waitForFunction(()=>window.probeResult,{}, {timeout:240000});
  const actual=await page.evaluate(()=>window.probeResult);
  fs.mkdirSync('docs/microduck/evidence/phase-7',{recursive:true});
  fs.writeFileSync('.microduck-validation/browser/wasm-result.json',JSON.stringify(actual,null,2));
  assert.equal(actual.status,'passed',actual.error);
  const reference=JSON.parse(fs.readFileSync('.microduck-validation/browser/native-reference.json','utf8'));
  for(const key of ['mujoco','nq','nv','nu','physics_timestep_s'])assert.equal(actual[key],reference[key],key);
  const difference=(a,b)=>{assert.equal(a.length,b.length);return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));};
  const massError=difference(actual.body_mass_kg,reference.body_mass_kg),inertiaError=difference(actual.body_inertia_kg_m2,reference.body_inertia_kg_m2);
  const initialError=difference(actual.initial_qpos,reference.initial_qpos),trajectoryError=difference(actual.early_qpos.flat(),reference.early_qpos.flat());
  assert.ok(massError<1e-10);assert.ok(inertiaError<1e-10);assert.ok(initialError<1e-10);assert.ok(trajectoryError<1e-7);
  assert.equal(actual.crossOriginIsolated,false);assert.equal(actual.nu,15);assert.ok(actual.qpos_delta_l2>0);assert.deepEqual(errors,[]);
  assert.equal(actual.bam_math.cases,96);
  assert.equal(actual.bam_bridge.within_tolerance,true,JSON.stringify(actual.bam_bridge));
  assert.equal(actual.ppo_probe.status,'passed');assert.equal(actual.ppo_probe.actual_environment_steps,48);assert.equal(actual.ppo_probe.optimizer_normalizer_exact,true);assert.equal(actual.ppo_probe.restored_inference_max_abs_error,0);
  await page.goto(process.env.MICRODUCK_WASM_ORIGIN+'/probe.html?resume=1');
  await page.waitForFunction(()=>window.probeResult,{}, {timeout:120000});
  const reopened=await page.evaluate(()=>window.probeResult);assert.equal(reopened.status,'passed',reopened.error);assert.equal(reopened.resume.status,'passed');assert.equal(reopened.resume.before_sha256,actual.ppo_probe.indexeddb_restore_sha256);assert.equal(reopened.resume.steps_before,48);assert.equal(reopened.resume.steps_after,72);assert.equal(reopened.resume.updates_after,3);actual.ppo_probe.fresh_worker_resume=reopened.resume;
  const result={...actual,browser:browser.version(),native_comparison:{mass_max_abs_error:massError,inertia_max_abs_error:inertiaError,initial_qpos_max_abs_error:initialError,eight_step_qpos_max_abs_error:trajectoryError},page_errors:errors};
  fs.writeFileSync('docs/microduck/evidence/phase-7/wasm-physics.json',JSON.stringify(result,null,2)+'\n');
  console.log(JSON.stringify({status:actual.status,mujoco:actual.mujoco,nu:actual.nu,model_files:actual.model_files,physics_steps_per_second:actual.physics_steps_per_second,native_trajectory_error:trajectoryError,bam_bridge_verified:actual.bam_bridge.within_tolerance,ppo_smoke_verified:actual.ppo_verified,fresh_worker_resumed_steps:reopened.resume.steps_after,full_official_environment_verified:false}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
