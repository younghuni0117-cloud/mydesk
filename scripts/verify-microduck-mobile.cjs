// Exercises the real local API and responsive UI; no training metrics are mocked.
const {chromium}=require('playwright');
const fs=require('node:fs');
const path=require('node:path');
(async()=>{
 const base=process.env.MICRODUCK_BASE||'http://127.0.0.1:8765';
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844}});
 const errors=[];
 const connected=await context.request.post(base+'/api/connect',{data:{code:fs.readFileSync(path.resolve('.microduck/access-code'),'utf8').trim()}});
 if(connected.status()!==200)throw Error('Local service connection failed');
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/microduck-rl.html');
 await page.waitForFunction(()=>document.querySelector('#connection').textContent==='로컬 CPU 연결됨');
 await page.waitForSelector('.run-list button');
 const layouts=[];
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  for(const tab of ['training','models','settings']){
   await page.locator('#tab-'+tab).click();
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
   if(overflow)throw Error('Horizontal overflow at '+width+' / '+tab);
  }
  layouts.push({width,horizontalOverflow:false,tabs:['training','models','settings']});
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('#tab-models').click();
 if(await page.locator('#panel-training').isVisible())throw Error('Tab switching failed');
 await page.locator('#tab-settings').click();
 if(!await page.locator('#environment').isVisible())throw Error('Environment panel missing');
 const downloading=page.waitForEvent('download');
 await page.locator('a[href="/api/device-report"]').click();
 const download=await downloading;
 await download.saveAs('.microduck-validation/device-report-from-ui.json');
 const reportText=fs.readFileSync('.microduck-validation/device-report-from-ui.json','utf8');
 const deviceReport=JSON.parse(reportText);
 if(deviceReport.schema!=='mydesk-device-report-v1')throw Error('Device report format mismatch');
 if(reportText.includes(fs.readFileSync('.microduck/access-code','utf8').trim()))throw Error('Access code leaked');
 for(const width of [320,390,768,1280]){
  await page.setViewportSize({width,height:844});
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Settings overflow at '+width);
 }
 await page.setViewportSize({width:390,height:844});
 await page.locator('#tab-training').click();
 await page.reload();await page.waitForFunction(()=>document.querySelector('#connection').textContent==='로컬 CPU 연결됨');
 await page.locator('#menu-toggle').click();
 if(!await page.locator('#sidebar a[href="microduck-rl.html"]').isVisible())throw Error('Microduck navigation missing');
 await page.keyboard.press('Escape');
 await page.screenshot({path:'.microduck-validation/mobile-390.png',fullPage:true});
 if(errors.length)throw Error(errors.join('\n'));
 fs.writeFileSync('.microduck-validation/mobile-check.json',JSON.stringify({layouts,pageErrors:errors,authenticatedReload:true,deviceReportDownload:true,androidHardwareTested:false},null,2));
 await browser.close();console.log('Responsive mobile UI, tabs, navigation and authenticated reload passed');
})().catch(error=>{console.error(error);process.exit(1);});
