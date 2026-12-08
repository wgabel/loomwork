import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir,cpus} from 'node:os';
import assert from 'node:assert/strict';

const dir=await mkdtemp(join(tmpdir(),'loomwork-browser-'));
const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0',LOOMWORK_DATA:join(dir,'org.json')},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Server startup timeout')),10000);let output='';
  server.once('error',reject);server.once('exit',code=>reject(new Error('Server exited: '+code)));
  server.stdout.on('data',c=>{output+=c;const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}});
 });
 browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'no-preference'});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error:',e.message);});
 page.on('console',message=>{if(message.type()==='error')console.error('Browser console:',message.text());});
 page.on('requestfailed',request=>console.error('Request failed:',request.url(),request.failure()?.errorText));
 await page.goto(url);await page.locator('#counts').waitFor();
 await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 const setDataset=async(value)=>{await page.locator('#workspace-menu summary').click();await page.selectOption('#dataset',value);};
 const screenshotDir=process.env.LOOMWORK_SCREENSHOTS;
 if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'desktop-overview.png')});}
 // Navigation rail preserves the mounted organization viewport, and compresses previous layers.
 const layer=name=>page.locator('[data-layer-target="'+name+'"]');
 const settle=async name=>{await page.waitForFunction(name=>document.querySelector('#atlas-stage').dataset.layer===name,name);await page.locator('[data-surface="'+name+'"]').evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));});};
 const beforeAtlasZoom=await page.locator('#zoom').textContent();
 await page.click('#zoom-in');
 await page.waitForFunction(before=>document.querySelector('#zoom').textContent!==before,beforeAtlasZoom);
 const savedZoom=await page.locator('#zoom').textContent();
 await layer('projects').click();await settle('projects');
 assert.equal(await layer('projects').getAttribute('aria-current'),'step');
 assert.equal(await page.locator('[data-landmark="companies"]').isVisible(),true);
 assert.equal(await page.locator('[data-surface="companies"]').evaluate(el=>el.inert),true);
 const beforeProjectZoom=await page.locator('#project-zoom').textContent();
 await page.locator('[data-map="projects"][data-action="in"]').click();
 await page.waitForFunction(before=>document.querySelector('#project-zoom').textContent!==before,beforeProjectZoom);
 const savedProjectZoom=await page.locator('#project-zoom').textContent();
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'atlas-projects.png')});
 await layer('notes').click();await settle('notes');
 assert.equal(await page.locator('[data-landmark="projects"]').isVisible(),true);
 assert.ok((await page.locator('#history-scope').textContent()).includes('example'));
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'atlas-history.png')});
 await page.locator('[data-landmark="projects"]').click();await settle('projects');
 assert.equal(await page.locator('#project-zoom').textContent(),savedProjectZoom);
 await layer('companies').click();await settle('companies');
 assert.equal(await page.locator('#zoom').textContent(),savedZoom);
 // Rapid layer changes are last-intent-wins, without waiting for transition completion.
 await page.evaluate(()=>{for(const name of ['projects','notes','companies','notes','companies'])document.querySelector('[data-layer-target="'+name+'"]').click();});
 await settle('companies');assert.equal(await layer('companies').getAttribute('aria-current'),'step');
 await page.emulateMedia({reducedMotion:'reduce'});
 await layer('companies').focus();await page.keyboard.press('ArrowDown');await settle('projects');
 assert.equal(await page.locator('[data-surface="projects"]').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 await page.keyboard.press('Home');await settle('companies');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await setDataset('large');
 const clickTransition=(selector)=>page.evaluate(selector=>new Promise((resolve,reject)=>{
  const canvas=document.querySelector('#canvas'),timer=setTimeout(()=>reject(new Error('Branch transition did not finish: '+selector)),5000);
  canvas.addEventListener('loomwork:transition',e=>{clearTimeout(timer);resolve(e.detail);},{once:true});
  document.querySelector(selector).click();
 }),selector);
 const expansion=await clickTransition('#expand-all');
 assert.equal(expansion.reason,'expand-all');assert.equal(expansion.nodes,10513);assert.ok(expansion.frames>1);
 await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('10,513 visible'));
 const selected=await page.locator('#details h2').textContent();
 const metrics=[expansion];
 for(const view of ['folder','radial','folder','radial']){
  const result=await page.evaluate(view=>new Promise((resolve,reject)=>{
   const canvas=document.querySelector('#canvas');
   const timer=setTimeout(()=>reject(new Error('Transition did not complete')),5000);
   canvas.addEventListener('loomwork:transition',e=>{clearTimeout(timer);resolve(e.detail);},{once:true});
   const select=document.querySelector('#view');select.value=view;select.dispatchEvent(new Event('change'));
  }),view);
  assert.equal(result.nodes,10513);assert.equal(result.view,view);assert.ok(result.frames>1);
  assert.equal(await page.locator('#details h2').textContent(),selected);metrics.push(result);
 }
 const collapse=await clickTransition('#collapse-all');
 assert.equal(collapse.reason,'collapse-all');assert.equal(collapse.nodes,273);assert.ok(collapse.frames>1);metrics.push(collapse);
 await setDataset('shared');
 await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('synced with CLI')||document.querySelector('#connection').textContent.includes('Workspace unavailable'));
 assert.match(await page.locator('#connection').textContent(),/synced with CLI/);
 // A selected root can collapse and expand using its inspector without changing selection.
 const branchButton='#details .actions button:nth-child(2)';
 const branchCollapse=await clickTransition(branchButton);
 assert.equal(branchCollapse.reason,'branch');assert.equal(branchCollapse.nodes,1);
 const branchExpand=await clickTransition(branchButton);
 assert.equal(branchExpand.reason,'branch');assert.ok(branchExpand.nodes>1);
 assert.equal(await page.locator('#details h2').textContent(),selected);
 const cli=spawn(process.execPath,['scripts/cli.mjs','--url',url,'add','--kind','person','--parent','d-0-t-0','--name','Browser sync check','--id','browser-sync'],{stdio:'ignore'});
 const [code]=await once(cli,'exit');assert.equal(code,0);
 await page.fill('#search','Browser sync check');
 await page.waitForFunction(()=>document.querySelector('#results').textContent.includes('Browser sync check'));
 await page.locator('#results button').first().click();assert.equal(await page.locator('#details h2').textContent(),'Browser sync check');
 await page.locator('#details input[name="entity-name"]').fill('Unsaved draft');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.click('#root');
 assert.equal(await page.locator('#details h2').textContent(),'Browser sync check');
 assert.equal(await page.locator('#details input[name="entity-name"]').inputValue(),'Unsaved draft');
 await page.click('#close-inspector');await page.click('#toggle-inspector');
 assert.equal(await page.locator('#details input[name="entity-name"]').inputValue(),'Unsaved draft');
 await page.locator('#details input[name="entity-name"]').fill('Renamed in browser');
 await page.getByRole('button',{name:'Save name',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Renamed in browser');
 await page.click('#root');
 await page.locator('#details input[name="child-name"]').fill('Browser department');
 await page.getByRole('button',{name:'Add department',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Browser department');
 await page.click('#root');
 await page.locator('#details input[name="external-name"]').fill('External browser vendor');
 await page.getByRole('button',{name:'Add external company',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='External browser vendor');
 await page.locator('#details select[name="collaboration-target"]').selectOption('d-0-t-0');
 await page.getByRole('button',{name:'Link to internal team',exact:true}).click();
 await page.getByRole('button',{name:'Remove link',exact:true}).waitFor();
 // Create a project and assign a task through the same contextual inspector.
 await page.click('#root');
 await page.locator('#details .work-section>summary').click();
 await page.locator('#details input[name="project-title"]').fill('Browser project');
 await page.getByRole('button',{name:'Create project',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details .work-section').textContent.includes('Browser project'));
 await page.fill('#search','Renamed in browser');
 await page.locator('#results button').first().click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Renamed in browser');
 await page.locator('#details input[name="work-title"]').fill('Browser task');
 await page.getByRole('button',{name:'Create work item',exact:true}).click();
 const taskRow=page.locator('#details .work-row').filter({hasText:'Browser task'});
 await taskRow.locator('summary').click();
 await taskRow.locator('select[name="work-status"]').selectOption('in-progress');
 await taskRow.getByRole('button',{name:'Save work item',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details .work-section').textContent.includes('Browser task · In progress'));
 const snapshot=await (await page.request.get(url+'/api/organization')).json();
 assert.ok(snapshot.work.projects.some(p=>p.title==='Browser project'));
 assert.ok(snapshot.work.items.some(i=>i.title==='Browser task'&&i.assigneeId==='browser-sync'&&i.status==='in-progress'));
 const vendor=snapshot.records.find(n=>n.name==='External browser vendor');
 assert.equal(vendor.parentId,null);assert.equal(vendor.organizationType,'vendor');
 assert.ok(snapshot.relationships.some(l=>l.externalId===vendor.id&&l.internalId==='d-0-t-0'));
 assert.ok(snapshot.records.some(n=>n.id==='browser-sync'&&n.name==='Renamed in browser'));
 assert.ok(snapshot.records.some(n=>n.kind==='department'&&n.name==='Browser department'));
 const staticPage=await browser.newPage({viewport:{width:1440,height:900}});
 staticPage.on('pageerror',e=>{errors.push(e.message);console.error('Static browser error:',e.message);});
 await staticPage.route(url+'/',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text()).replace('<html lang="en">','<html lang="en" data-hosting="static">')});
 });
 await staticPage.goto(url+'/');
 await staticPage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Browser-local demo'));
 await staticPage.locator('#details input[name="child-name"]').fill('Static department');
 await staticPage.getByRole('button',{name:'Add department',exact:true}).click();
 await staticPage.waitForFunction(()=>document.querySelector('#details h2').textContent==='Static department');
 await staticPage.reload();
 await staticPage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Browser-local demo'));
 await staticPage.fill('#search','Static department');
 await staticPage.waitForFunction(()=>document.querySelector('#results').textContent.includes('Static department'));
 await staticPage.close();
 const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 mobile.on('pageerror',e=>errors.push(e.message));
 await mobile.goto(url+'/');await mobile.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 for(const width of [390,320]){
  await mobile.setViewportSize({width,height:844});
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),false);
  assert.equal(await mobile.locator('#inspector-panel').isVisible(),false);
  assert.ok((await mobile.locator('#canvas').boundingBox()).width>=width-2);
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-'+width+'.png')});
  await mobile.click('#toggle-navigation');
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),true);
  await mobile.click('#toggle-inspector');
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),false);
  assert.equal(await mobile.locator('#inspector-panel').isVisible(),true);
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-inspector-'+width+'.png')});
  await mobile.keyboard.press('Escape');
  assert.equal(await mobile.locator('#inspector-panel').isVisible(),false);
  assert.equal(await mobile.locator('#toggle-inspector').evaluate(el=>el===document.activeElement),true);
 }
 // Exercise the real pointer adapter using CDP touch events (two-finger gesture).
 const cdp=await mobile.context().newCDPSession(mobile);
 const rect=await mobile.locator('#canvas').boundingBox(),cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
 const beforeZoom=parseFloat(await mobile.locator('#zoom').textContent());
 const touch=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 await touch('touchStart',[{x:cx-30,y:cy,id:1},{x:cx+30,y:cy,id:2}]);
 await touch('touchMove',[{x:cx-60,y:cy,id:1},{x:cx+60,y:cy,id:2}]);
 await touch('touchEnd',[]);
 await mobile.waitForFunction(before=>parseFloat(document.querySelector('#zoom').textContent)>before*1.5,beforeZoom);
 assert.equal(await mobile.locator('#inspector-panel').isVisible(),false);
 await cdp.detach();await mobile.close();
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browser:browser.version(),cpu:cpus()[0]?.model,viewport:'1440x900',headless:true,metrics},null,2));
}finally{
 if(browser)await browser.close();
 if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
 await rm(dir,{recursive:true,force:true});
}
