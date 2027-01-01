// Uses real compiled geometry, real recorded poses and the authenticated local API.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const base='http://127.0.0.1:8765',id=process.env.EVALUATION_ID;
 assert.ok(id,'Set EVALUATION_ID to a completed actual evaluation');
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844}}),errors=[];
  assert.equal((await context.request.post(base+'/api/connect',{data:{code:fs.readFileSync('.microduck/access-code','utf8').trim()}})).status(),200);
  const detail=await (await context.request.get(`${base}/api/evaluations/${id}`)).json();assert.equal(detail.result.complete,true);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/microduck-rl.html');await page.waitForFunction(()=>document.querySelector('#connection').textContent==='로컬 CPU 연결됨');
  await page.locator('#tab-evaluation').click();await page.locator('#evaluations button').filter({hasText:id.slice(0,8)}).click();
  await page.waitForFunction(()=>document.querySelector('#evaluation-summary tr')?.textContent.includes('Checkpoint'));
  await page.waitForFunction(()=>document.querySelector('#replay-trace').options.length===9);
  await page.locator('#replay-trace').selectOption(detail.result.policies[0].episodes[0].trace_file);
  await page.locator('#load-replay').click();
  await page.waitForFunction(()=>document.querySelector('#duck-viewer canvas')?.dataset.checkpoint,{},{timeout:30000});
  const canvas=page.locator('#duck-viewer canvas');assert.ok(Number(await canvas.getAttribute('data-model-triangles'))>1000);
  assert.match(await page.locator('#replay-identity').textContent(),/checkpoint-00000000/);
  const prefix=`${base}/api/evaluations/${id}/files/`;
  const model=await (await context.request.get(prefix+'model.json')).json();
  const trace=await (await context.request.get(prefix+detail.result.policies[0].episodes[0].trace_file)).json();
  const poses=await (await context.request.get(prefix+trace.poses_file)).body();
  const trunk=model.bodies.findIndex(body=>body.name.endsWith('/trunk_base'));
  const layouts=[];
  for(const width of [320,390,768,1280]){
   await page.setViewportSize({width,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'Overflow at '+width);
   layouts.push(width);
  }
  await page.setViewportSize({width:390,height:844});await canvas.scrollIntoViewIfNeeded();
  await page.screenshot({path:'.microduck-validation/viewer-standing-390.png',fullPage:true});
  await page.locator('#replay-frame').evaluate((el,index)=>{el.value=String(index);el.dispatchEvent(new Event('input',{bubbles:true}));},trace.frame_count-1);
  assert.equal(Number(await canvas.getAttribute('data-frame')),trace.frame_count-1);
  const shown=JSON.parse(await canvas.getAttribute('data-trunk-pose')),offset=((trace.frame_count-1)*trace.pose_stride+trunk*7)*4;
  shown.forEach((value,index)=>assert.ok(Math.abs(value-poses.readFloatLE(offset+index*4))<1e-7));
  await page.screenshot({path:'.microduck-validation/viewer-terminal-390.png',fullPage:true});
  assert.deepEqual(errors,[]);
  await page.locator('#replay-reset').click();await page.locator('#replay-play').click();await page.waitForFunction(()=>Number(document.querySelector('#duck-viewer canvas').dataset.frame)>0,{},{timeout:10000});
  await page.locator('#replay-pause').click();const stopped=await canvas.getAttribute('data-frame');await page.waitForTimeout(150);assert.equal(await canvas.getAttribute('data-frame'),stopped);
  await page.locator('#replay-reset').click();const box=await canvas.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+40,box.y+box.height/2+20);await page.mouse.up();
  assert.deepEqual(errors,[]);
  fs.writeFileSync('.microduck-validation/viewer-check.json',JSON.stringify({realEvaluation:id,modelTriangles:model.triangle_count,terminalPoseMatched:true,playPauseReset:true,cameraDrag:true,viewportWidths:layouts,pageErrors:errors,androidHardwareTested:false},null,2));
  console.log('Real mesh renderer, exact terminal pose, playback and responsive layouts passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
