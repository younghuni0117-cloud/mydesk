const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // Never read or mutate production learning data during QA.
  await page.route('**/rest/v1/**',r=>r.fulfill({json:[]}));
  await page.goto((process.env.DOG_BASE||'http://127.0.0.1:3000')+'/robotdog.html');
  await page.waitForFunction(()=>window.robotDogStudy?.graphics?.assetReady&&!document.querySelector('#dog-train').disabled,{},{timeout:60000});
  assert.equal(await page.locator('#dog-terrain option[value="gym"]').count(),0);assert.equal(await page.locator('#dog-arena-view').count(),0);
  for(const terrain of ['gymStairs','gymSlope','gymObstacles','barkour','barkourEasy','mujoco']){
   await page.selectOption('#dog-terrain',terrain);
   await page.waitForFunction(t=>robotDogStudy.frame.terrain===t&&robotDogStudy.graphics.terrain===t,terrain);
   assert.equal(await page.evaluate(()=>robotDogStudy.graphics.terrainDetails.rocks),0);
   assert.equal(await page.evaluate(()=>robotDogStudy.graphics.terrainDetails.grass>0),terrain.startsWith('gym'));
   assert.equal(await page.evaluate(()=>robotDogStudy.graphics.grass),terrain.startsWith('gym'));assert.equal(await page.evaluate(()=>robotDogStudy.graphics.terrainDetails.backgroundGroundPlanes),0);
   if(['barkour','mujoco'].includes(terrain))await page.screenshot({path:'/tmp/robotdog-'+terrain+'-natural.png'});
   if(terrain==='gymStairs')await page.screenshot({path:'/tmp/robotdog-arena-stairs.png'});
   await page.click('#dog-run');
   await page.waitForFunction(()=>robotDogStudy.frame.time>.15);
   assert.ok(await page.evaluate(()=>Number.isFinite(robotDogStudy.frame.reward)));
  }
  await page.selectOption('#dog-terrain','barkourEasy');
  await page.selectOption('#dog-goal','stand');await page.uncheck('#dog-mixed');
  await page.selectOption('#dog-seconds','4');await page.evaluate(()=>document.querySelector('#dog-count').add(new Option('테스트 1회','1')));await page.selectOption('#dog-count','1');
  await page.click('#dog-train');
  await page.waitForFunction(()=>robotDogStudy.model.attempts>=1&&!robotDogStudy.training,{},{timeout:180000});
  assert.equal(await page.evaluate(()=>robotDogStudy.model.policies.balance.evaluation.terrain),'barkourEasy');
  assert.equal(await page.evaluate(()=>robotDogStudy.model.history.at(-1).terrain),'barkourEasy');
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.reload();await page.waitForFunction(()=>window.robotDogStudy?.graphics?.assetReady);
  assert.equal(await page.locator('#dog-terrain').inputValue(),'barkourEasy');
  assert.equal(await page.evaluate(()=>robotDogStudy.model.attempts),1);
  assert.deepEqual(errors,[]);
  await page.screenshot({path:'/tmp/robotdog-public-terrain.png'});
  console.log(JSON.stringify({passed:true,terrains:6,workerTrial:true,fixedEvaluation:true,mobile:true,persistence:true,errors}));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
