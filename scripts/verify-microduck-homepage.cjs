// Real HTTPS-origin/CORS API, real PPO worker and real checkpoint/mesh downloads.
const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
(async()=>{
 const origin=process.env.MICRODUCK_FRONTEND,port=Number(process.env.MICRODUCK_PORT),backend=`http://127.0.0.1:${port}`;
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:390,height:844}}),errors=[];
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  const diagnostics=[];page.on('console',message=>{if(message.type()==='error')diagnostics.push(message.text());});
  let automaticRequests=0;page.on('request',request=>{if(request.url().startsWith(backend+'/api/'))automaticRequests++;});
  await page.goto(origin+'/microduck-rl.html');await page.locator('#connect-panel').waitFor({state:'visible'});
  assert.equal(automaticRequests,0,'No loopback access before explicit pairing');
  await page.locator('#device-port').fill(String(port));
  await page.locator('#access-code').fill(fs.readFileSync('.microduck/access-code','utf8').trim());
  await page.locator('#connect-form button').click();
  try{await page.waitForFunction(()=>document.querySelector('#connection').textContent==='로컬 CPU 연결됨',{}, {timeout:20000});}
  catch(error){console.error(JSON.stringify({message:await page.locator('#message').textContent(),consoleErrors:diagnostics}));throw error;}
  assert.ok(page.url().startsWith(origin));
  await page.locator('input[name="iterations"]').fill('1');await page.locator('input[name="max_seconds"]').fill('180');
  const created=page.waitForResponse(response=>response.url()===backend+'/api/runs'&&response.request().method()==='POST');
  await page.locator('#start').click();const run=await (await created).json();assert.ok(run.id);
  await page.reload();await page.waitForFunction(()=>document.querySelector('#connection').textContent==='로컬 CPU 연결됨');
  await page.waitForFunction(()=>document.querySelector('#run-state').textContent.startsWith('완료'),{}, {timeout:180000});
  const status=JSON.parse(fs.readFileSync(path.join('.microduck/runs',run.id,'status.json'),'utf8'));
  assert.equal(status.state,'completed');assert.ok(status.metric.actor_weight_max_abs_delta>0);
  await page.locator('#tab-models').click();
  const downloading=page.waitForEvent('download');await page.getByRole('link',{name:'PT 저장',exact:true}).first().click();
  const download=await downloading,filename=download.suggestedFilename(),saved='.microduck-validation/homepage-checkpoint.pt';await download.saveAs(saved);
  const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  assert.equal(hash(saved),hash(path.join('.microduck/runs',run.id,'checkpoints',filename)));
  const packaging=page.waitForResponse(response=>response.url()===backend+'/api/backups'&&response.request().method()==='POST');
  await page.getByRole('button',{name:'백업 ZIP 만들기',exact:true}).first().click();
  const backup=await (await packaging).json();assert.ok(backup.id);
  await page.locator('#backups').getByRole('link',{name:'백업 ZIP 저장',exact:true}).first().waitFor();
  const zipDownloading=page.waitForEvent('download');await page.locator('#backups').getByRole('link',{name:'백업 ZIP 저장',exact:true}).first().click();
  const zipDownload=await zipDownloading;await zipDownload.saveAs('.microduck-validation/homepage-backup.zip');
  assert.equal(hash('.microduck-validation/homepage-backup.zip'),backup.sha256);
  let github=null;
  if(process.env.MICRODUCK_VERIFY_GITHUB==='1'){
   await page.locator('#github-repository').fill('younghuni0117-cloud/mydesk');
   await page.locator('#backups').getByRole('button',{name:'GitHub draft에 저장',exact:true}).first().click();
   await page.waitForFunction(()=>{const text=document.querySelector('#backups').textContent;return text.includes('GitHub draft 저장·SHA 검증 완료')||text.includes('GitHub 저장 실패');},{}, {timeout:240000});
   const meta=JSON.parse(fs.readFileSync(path.join('.microduck/backups',backup.id,'metadata.json'),'utf8'));
   fs.writeFileSync('docs/microduck/evidence/phase-6/github.json',JSON.stringify({draftCreated:!!meta.github,zipUploadVerified:meta.github_state==='verified_draft',state:meta.github_state,github:meta.github,error:meta.error},null,2));
   assert.equal(meta.github_state,'verified_draft');assert.equal(meta.github.draft,true);github=meta.github;
  }
  await page.locator('#tab-evaluation').click();
  const evaluated=fs.readdirSync('.microduck/evaluations').find(id=>{try{return JSON.parse(fs.readFileSync(`.microduck/evaluations/${id}/result.json`,'utf8')).complete;}catch{return false;}});
  assert.ok(evaluated,'A real completed evaluation is required');
  await page.locator('#evaluations button').filter({hasText:evaluated.slice(0,8)}).click();await page.locator('#load-replay').click();
  await page.waitForFunction(()=>document.querySelector('#duck-viewer canvas')?.dataset.modelTriangles==='515228',{}, {timeout:60000});
  await page.waitForFunction(()=>document.querySelector('#duck-viewer canvas')?.dataset.frame==='0');
  const canvas=page.locator('#duck-viewer canvas');assert.ok(await canvas.getAttribute('data-checkpoint'));
  for(const width of [320,390,768,1280]){await page.setViewportSize({width,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);}
  await page.locator('#tab-settings').click();const reportDownload=page.waitForEvent('download');
  await page.locator('a[download="microduck-device-report.json"]').click();
  await (await reportDownload).saveAs('.microduck-validation/homepage-device-report.json');
  assert.equal(JSON.parse(fs.readFileSync('.microduck-validation/homepage-device-report.json','utf8')).schema,'mydesk-device-report-v1');
  await page.locator('#disconnect').click();await page.locator('#connect-panel').waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('mydesk.microduck.pair.v1')),null);
  assert.deepEqual(errors,[]);
  fs.writeFileSync('docs/microduck/evidence/phase-6/homepage.json',JSON.stringify({passed:true,browser:browser.version(),testFrontend:'local HTTPS origin; separate real HTTP loopback API',publicNetworkPermissionPolicyTested:false,androidHardwareTested:false,automaticBackendRequestsBeforePairing:0,actualPpoRun:run.id,actorWeightMaxAbsDelta:status.metric.actor_weight_max_abs_delta,authenticatedReload:true,checkpointDownloadShaMatched:true,backupZipShaMatched:true,backupId:backup.id,github,realViewerTriangles:515228,reportDownload:true,disconnected:true,viewportWidths:[320,390,768,1280],pageErrors:errors},null,2));
  console.log('HTTPS cross-origin pairing, real CPU PPO, checkpoint/mesh/report downloads and disconnect passed');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
