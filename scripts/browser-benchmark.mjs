import {chromium} from 'playwright';
import {verifyStructureExploration} from './structure-exploration-browser-check.mjs';
import {verifyInlineScreenshotNotes} from './note-editor-browser-check.mjs';
import {verifyExplorationLab} from './exploration-browser-check.mjs';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir,cpus} from 'node:os';
import assert from 'node:assert/strict';
import {OrganizationClient} from '../src/application/organization-client.js';
import {createDemo,createPartnerDemo} from '../src/infrastructure/demo.js';
import {buildProjectMap,buildHistoryMap} from '../src/canvas/atlas-layout.js';
import {exampleHistory} from '../src/infrastructure/history-example.js';
import {Camera} from '../src/canvas/camera.js';
import {verifyNodePhysicsLab} from './node-physics-browser-check.mjs';
import {Workspace} from '../src/application/workspace.js';
import {layoutStorageKey} from '../src/infrastructure/layout-storage.js';

async function installStructureProbe(page){
 await page.evaluate(async()=>{
  if(window.forceProbeInstalled)return;
  const {CanvasRenderer}=await import('/src/canvas/renderer.js'),draw=CanvasRenderer.prototype.draw;
  CanvasRenderer.prototype.draw=function(scene,index,camera,...args){
   window.forceFrame={nodes:scene.nodes.map(n=>({id:n.id,parentId:n.parentId,destination:n.destination,linkCount:n.linkCount,x:n.x,y:n.y,pinned:Boolean(n.pinned),opacity:n.opacity??1})),camera:{x:camera.x,y:camera.y,scale:camera.scale}};
   return draw.call(this,scene,index,camera,...args);
  };
  window.forceProbeInstalled=true;
 });
}
async function installAtlasProbe(page){
 await page.evaluate(async()=>{
  if(window.atlasProbeInstalled)return;
  const {AtlasMap}=await import('/src/canvas/atlas-map.js'),draw=AtlasMap.prototype.draw;
  AtlasMap.prototype.draw=function(now){
   const running=draw.call(this,now);
   if(this.active&&!this.layerMorph?.active&&this.scene){
    window.atlasProbeMap=this;
    window.atlasFrame={
    kind:this.kind,selected:this.selectedId,
    moving:this.motion.active||this.projectTransition.active||Boolean(this.toolbar?.animating),
    nodes:this.scene.nodes.map(n=>({id:n.id,...this.camera.worldToScreen(n.x,n.y)})),
    scale:this.camera.scale
    };
   }
   return running;
  };
  window.atlasProbeInstalled=true;
 });
}
async function atlasPoint(page,kind,id,selected){
 await page.waitForFunction(({kind,id,selected})=>{
  const frame=window.atlasFrame;
  return frame?.kind===kind&&frame.selected===selected&&!frame.moving&&frame.nodes.some(n=>n.id===id);
 },{kind,id,selected});
 const point=await page.evaluate(id=>window.atlasFrame.nodes.find(n=>n.id===id),id);
 const rect=await page.locator('#canvas').boundingBox();
 const x=rect.x+point.x,y=rect.y+point.y;
 assert.ok(x>=rect.x&&x<=rect.x+rect.width&&y>=rect.y&&y<=rect.y+rect.height,'Rendered node is inside canvas: '+id);
 const hit=await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,{x,y});
 assert.equal(hit,'canvas','Rendered node must not be covered by shell controls: '+id);
 return {x,y};
}
/** Atlas backgrounds can contain calendar ticks, edges and labels. Test the
 * actual non-mutating hit query instead of requiring a solid-color patch. */
async function atlasBlankPoint(page,kind){
 const handle=await page.waitForFunction(kind=>{
  const map=window.atlasProbeMap,canvas=document.querySelector('#canvas');
  if(!map||map.kind!==kind||!map.gesturesEnabled()||map.motion.active||map.width!==canvas.clientWidth||map.height!==canvas.clientHeight)return null;
  const rect=canvas.getBoundingClientRect();
  if(rect.width<1||rect.height<1)return null;
  for(let y=24;y<canvas.clientHeight-24;y+=24)for(let x=24;x<canvas.clientWidth-24;x+=24){
   const clientX=rect.left+x*rect.width/canvas.clientWidth,clientY=rect.top+y*rect.height/canvas.clientHeight;
   if(document.elementFromPoint(clientX,clientY)!==canvas)continue;
   if(!map.hitTest({x,y},{touch:false}))return {x:clientX,y:clientY};
  }
  return null;
 },kind);
 try{return await handle.jsonValue();}finally{await handle.dispose();}
}
async function structureFrame(page){
 await page.waitForFunction(()=>window.forceFrame?.nodes.length>0);
 return page.evaluate(()=>window.forceFrame);
}
async function structurePoint(page,id){
 const frame=await structureFrame(page),node=frame.nodes.find(n=>n.id===id);
 assert.ok(node,'Missing rendered Structure node '+id);
 const rect=await page.locator('#canvas').boundingBox();
 return {x:rect.x+node.x*frame.camera.scale+frame.camera.x,y:rect.y+node.y*frame.camera.scale+frame.camera.y,node};
}
const dir=await mkdtemp(join(tmpdir(),'loomwork-browser-'));
const server=spawn(process.execPath,['scripts/serve.mjs'],{env:{...process.env,PORT:'0',LOOMWORK_DATA:join(dir,'workspace.sqlite')},stdio:['ignore','pipe','inherit']});
let browser;
try{
 const url=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('Server startup timeout')),10000);let output='';
  server.once('error',reject);server.once('exit',code=>reject(new Error('Server exited: '+code)));
  server.stdout.on('data',c=>{output+=c;const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timer);resolve(match[0]);}});
 });
 browser=await chromium.launch({headless:true});
 await verifyExplorationLab(browser,url);
 await verifyNodePhysicsLab(browser,url);
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'no-preference'});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error:',e.message);});
 page.on('console',message=>{if(message.type()==='error')console.error('Browser console:',message.text());});
 page.on('requestfailed',request=>console.error('Request failed:',request.url(),request.failure()?.errorText));
 await page.goto(url);await page.locator('#counts').waitFor({state:'attached'});
 await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 const editorShell=target=>target.locator('#context-toolbar');
 const waitEditor=target=>target.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 const waitEditorClosed=target=>target.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 const waitDock=target=>target.waitForFunction(()=>{const w=document.querySelector('#atlas-workspace'),p=document.querySelector('#editor-panel');const mobile=innerWidth<=600;return w.dataset.editorOpen==='true'&&Math.abs((mobile?p.clientHeight/w.clientHeight:p.clientWidth/w.clientWidth)-(p.dataset.document==='true' ? .7 : mobile ? .48 : .4))<.005;});
 const waitDockClosed=target=>target.waitForFunction(()=>{const w=document.querySelector('#atlas-workspace'),p=document.querySelector('#editor-panel');return w.dataset.editorOpen==='false'&&(innerWidth<=600?p.clientHeight:p.clientWidth)<1;});
 const openSelectedMenu=async target=>{
   await target.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer!=='companies'||document.querySelector('#canvas').dataset.transition==='idle');
   const folder=await target.locator('#atlas-stage').getAttribute('data-layer')==='companies'&&await target.locator('#folder-table').isVisible();
   const viewport=folder?'#folder-grid':'#canvas';
   await target.locator(viewport).focus();
   await target.keyboard.press('Shift+F10');
   const menu=target.locator('#canvas-context-menu');
   await menu.waitFor({state:'visible'});
   return menu;
 };
 const chooseAction=async(target,id)=>(await openSelectedMenu(target)).locator('[data-action="'+id+'"]').click();
 const openQuick=async(target,action)=>{
   await waitEditorClosed(target);
   await chooseAction(target,action);
   await waitEditor(target);
   await target.waitForFunction(()=>document.activeElement?.matches('#context-toolbar .context-inline-editor input'));
 };

 const selectRoot=async target=>{
   if(!await target.locator('#navigation-panel').isVisible())await target.click('#toggle-navigation');
   await target.locator('#companies button').first().click();
   await target.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 };
 const setDataset=async(value)=>{await page.locator('#workspace-menu summary').click();await page.selectOption('#dataset',value);};
 const fixtureClient=new OrganizationClient(url);
 const executeFixture=async command=>fixtureClient.execute(command,(await fixtureClient.snapshot()).revision);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 // Inspect actual label background rectangles in CSS pixels, outside timed benchmarks.
 const verifyLabelExclusions=async target=>{
  const result=await target.evaluate(async()=>{
   const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d');
   const original=ctx.fillRect,boxes=[];
   ctx.fillRect=function(x,y,w,h){
    if(h===20||h===17)boxes.push({left:x,top:y,right:x+w,bottom:y+h});
    return original.call(this,x,y,w,h);
   };
   try{
    document.querySelector('#show-work').dispatchEvent(new Event('change'));
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   }finally{ctx.fillRect=original;}
   const map=canvas.getBoundingClientRect();
   const controls=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, [data-surface=companies] .canvas-controls, #relationship-legend, #navigation-panel, #context-toolbar[data-visible=true]')].filter(el=>!el.hidden);
   const reserved=controls.map(el=>{
    const r=el.getBoundingClientRect();
    return {left:r.left-map.left,top:r.top-map.top,right:r.right-map.left,bottom:r.bottom-map.top};
   }).filter(r=>r.right>r.left&&r.bottom>r.top);
   const overlap=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
   return {count:boxes.length,collisions:boxes.filter(box=>reserved.some(r=>overlap(box,r)))};
  });
  assert.ok(result.count>0,'Expected at least one visible label');
  assert.deepEqual(result.collisions,[],'Canvas labels must avoid visible shell and toolbar geometry');
 };
 const screenshotDir=process.env.LOOMWORK_SCREENSHOTS;
 if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'desktop-overview.png')});}
 // Touch the actual Structure marker. The second tap stays at the first
 // screen coordinate while the camera is already moving toward the node.
 const touchFocus=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
 touchFocus.on('pageerror',e=>errors.push(e.message));
 try{
  await touchFocus.goto(url);
  await touchFocus.waitForFunction(()=>document.querySelector('#counts').textContent==='7 visible / 19 total nodes');
  await installStructureProbe(touchFocus);
  const settled=async count=>touchFocus.waitForFunction(count=>{
    const canvas=document.querySelector('#canvas');
    return canvas.dataset.transition==='idle'&&canvas.dataset.cameraTransition==='idle'&&
      document.querySelector('#counts').textContent===count+' visible / 19 total nodes';
  },count);
  await touchFocus.click('#fit');await settled(7);
  const point=await structurePoint(touchFocus,'d-0-t-0');
  await touchFocus.touchscreen.tap(point.x,point.y);
  await touchFocus.waitForTimeout(100);
  await touchFocus.touchscreen.tap(point.x,point.y);
  await settled(10);
  assert.equal(await touchFocus.locator('#breadcrumbs [aria-current=location]').textContent(),'Engineering 1');
  const cdp=await touchFocus.context().newCDPSession(touchFocus);
  for(const [action,count] of [['collapse',7],['expand',10]]){
   const {x,y}=await structurePoint(touchFocus,'d-0-t-0');
   await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
   await touchFocus.waitForTimeout(500);
   await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
   const command=touchFocus.locator('#canvas-context-menu [data-action='+action+']');
   await command.waitFor({state:'visible'});
   if(screenshotDir)await touchFocus.screenshot({path:join(screenshotDir,'touch-'+action+'.png')});
   await command.tap();await settled(count);
  }
  await cdp.detach();
 }finally{await touchFocus.close();}
 // Exercise the real double-click path in a separate viewport so the existing
 // layout, editor and benchmark scenarios retain their independent baseline.
 for(const projection of ['radial','cluster'])for(const reducedMotion of ['no-preference','reduce']){
  const focusPage=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion});
  focusPage.on('pageerror',e=>errors.push(e.message));
  try{
   await focusPage.goto(url);
   await focusPage.waitForFunction(()=>document.querySelector('#counts').textContent==='7 visible / 19 total nodes');
   if(projection==='cluster'){
    await focusPage.evaluate(()=>{const select=document.querySelector('#view');select.value='cluster';select.dispatchEvent(new Event('change'));});
    await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#atlas-stage').dataset.organizationView==='cluster');
   }
   await installStructureProbe(focusPage);
   await focusPage.click('#fit');await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle');
   const point=await structurePoint(focusPage,'d-0-t-0');
   await focusPage.evaluate(()=>{
    document.querySelector('#canvas').addEventListener('loomwork:transition',e=>{window.focusTransition=e.detail;},{once:true});
   });
   await focusPage.mouse.dblclick(point.x,point.y);
   await focusPage.waitForFunction(()=>window.focusTransition?.reason==='focus'&&document.querySelector('#canvas').dataset.transition==='idle');
   const result=await focusPage.evaluate(()=>window.focusTransition);
   assert.equal(result.nodes,10);
   assert.equal(result.strategy,'endpoint-pd');
   assert.ok(reducedMotion==='reduce'?result.frames===1:result.frames>1);
   assert.equal(await focusPage.locator('#counts').textContent(),'10 visible / 19 total nodes');
   assert.equal(await focusPage.locator('#breadcrumbs [aria-current=location]').textContent(),'Engineering 1');
   assert.equal(await focusPage.locator('#inspector-panel,#toggle-inspector').count(),0);
   let focusZoom=await focusPage.locator('#zoom').textContent();
   if(screenshotDir)await focusPage.screenshot({path:join(screenshotDir,'contextual-focus-'+(projection==='cluster'?'cluster-':'')+reducedMotion+'.png')});
   if(reducedMotion==='no-preference'){
    // Production disclosure, not the lab. Capture actual Canvas2D marker
    // calls with stable IDs supplied by the renderer's input scene. The
    // hook is test-only; no diagnostics or globals in application code.
    await focusPage.evaluate(async()=>{
     const {CanvasRenderer}=await import('/src/canvas/renderer.js');
     const original=CanvasRenderer.prototype.draw,ctx=document.querySelector('#canvas').getContext('2d');
     window.structureFrames=[];window.structureStall=false;window.sampleDisclosure=false;
     CanvasRenderer.prototype.draw=function(scene,index,camera,...args){
      if(!window.sampleDisclosure||!scene.byId.has('d-0-t-0'))return original.call(this,scene,index,camera,...args);
      const points={},arc=ctx.arc,transform=ctx.setTransform,ids=['company','d-0','d-0-t-0','p-0','p-1','p-2'];
      let transforms=0;
      // The renderer's second transform is its world-space drawing pass;
      // the first and third are screen-space. Do not compare DOMMatrix
      // floating point values to the original JS camera values.
      ctx.setTransform=function(...values){transforms++;return transform.apply(this,values);};
      ctx.arc=function(x,y,r,...rest){
       if(transforms===2){
        for(const id of ids){const n=scene.byId.get(id);if(n&&Math.abs(n.x-x)<1e-7&&Math.abs(n.y-y)<1e-7)points[id]=[x,y,n.opacity??1];}
       }
       return arc.call(this,x,y,r,...rest);
      };
      try{const result=original.call(this,scene,index,camera,...args);
       window.structureFrames.push({points,scale:camera.scale,x:camera.x,y:camera.y});
       if(!window.structureStall&&['p-0','p-1','p-2'].some(id=>points[id]&&points[id][2]<1)){
        window.structureStall=true;const until=performance.now()+500;while(performance.now()<until){}
       }
       return result;
      }finally{ctx.arc=arc;ctx.setTransform=transform;}
     };
    });
     await focusPage.evaluate(()=>document.querySelector('#collapse-all').click());
    await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
    // Keep the focused camera, so the reveal is visible even on the edge
    // of the cold overview. Start sampling after the contextual menu settles.
    await focusPage.evaluate(()=>{
     window.structureFrames=[];window.sampleDisclosure=true;
     document.querySelector('#canvas').addEventListener('loomwork:transition',e=>{window.branchTransition=e.detail;},{once:true});
    });
     const closedBranch=await structurePoint(focusPage,'d-0-t-0');
     await focusPage.mouse.dblclick(closedBranch.x,closedBranch.y);
     await focusPage.waitForFunction(()=>window.branchTransition?.reason==='focus'&&document.querySelector('#canvas').dataset.transition==='idle');
    const sample=await focusPage.evaluate(()=>({frames:window.structureFrames,stalled:window.structureStall,report:window.branchTransition}));
    await focusPage.evaluate(()=>{window.sampleDisclosure=false;});
    assert.equal(sample.report.strategy,'endpoint-pd');
    assert.ok(sample.stalled,'production branch reveal must paint an intermediate marker: '+JSON.stringify(sample.frames.slice(0,3)));
    assert.ok(sample.report.discardedMs>400,'production branch must discard stalled time');
    assert.ok(sample.report.maxSteps<=2);
    const frames=sample.frames;
    // Free nodes may move during disclosure; retain finite, continuous rendered geometry.
    for(const frame of frames)for(const values of Object.values(frame.points))
     assert.ok(values.every(Number.isFinite),'non-finite marker during force disclosure');
    let compared=0;
    for(let i=1;i<frames.length;i++)for(const id of ['p-0','p-1','p-2']){
     const a=frames[i-1].points[id],b=frames[i].points[id];if(!a||!b)continue;
     compared++;assert.ok(Math.hypot(a[0]-b[0],a[1]-b[1])*Math.max(frames[i-1].scale,frames[i].scale)<=12.01,'production marker jumped');
    }
    assert.ok(compared>0,'must compare actual rendered markers');
    await waitEditorClosed(focusPage);
    await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle');
    focusZoom=await focusPage.locator('#zoom').textContent();
   }
   // Check the actual projected parent/children, not only the breadcrumb.
   await focusPage.evaluate(()=>{
    const select=document.querySelector('#view');select.value='folder';select.dispatchEvent(new Event('change'));
   });
   await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&!document.querySelector('#folder-table').hidden);
   for(const id of ['company','d-0','d-0-t-0','p-0','p-1','p-2','d-1']){
    assert.equal(await focusPage.locator('.folder-row[data-entity-id="'+id+'"]').count(),1,id+' must remain in the projected tree');
   }
   assert.equal(await focusPage.locator('.folder-row[data-entity-id="d-0-t-0"]').getAttribute('aria-expanded'),'true');
   if(projection==='cluster'){
    await focusPage.evaluate(()=>{const select=document.querySelector('#view');select.value='cluster';select.dispatchEvent(new Event('change'));});
    await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#folder-table').hidden);
    assert.equal(await focusPage.locator('#zoom').textContent(),focusZoom);
    await focusPage.evaluate(()=>{const select=document.querySelector('#view');for(const mode of ['radial','cluster','folder','radial','cluster']){select.value=mode;select.dispatchEvent(new Event('change'));}});
    await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#atlas-stage').dataset.organizationView==='cluster');
    assert.equal(await focusPage.locator('#details h2').textContent(),'Engineering 1');
     const pinTarget=await structurePoint(focusPage,'d-0-t-0');
     await focusPage.mouse.click(pinTarget.x,pinTarget.y,{button:'right'});
     await focusPage.locator('#canvas-context-menu [data-action=pin]').click();
     await focusPage.waitForFunction(()=>JSON.parse(localStorage.getItem('loomwork:layout:cluster:v2:shared')??'[]').some(p=>p.id==='d-0-t-0'));
    const stored=await focusPage.evaluate(()=>JSON.parse(localStorage.getItem('loomwork:layout:cluster:v2:shared')??'[]'));
    assert.ok(stored.some(p=>p.id==='d-0-t-0'));
   }
  }finally{await focusPage.close();}
 }
 // Navigation rail preserves the mounted organization viewport, and compresses previous layers.
 // Count real Canvas2D work after the existing motion/observer events settle.
 const verifyIdleCanvases=async label=>{
  const counts=await page.evaluate(async()=>{
   const ids=['canvas'];
   if(document.querySelectorAll('#atlas-stage canvas').length!==1)throw new Error('Expected one persistent canvas');
   const contexts=ids.map(id=>document.getElementById(id).getContext('2d'));
   const originals=contexts.map(c=>c.fillRect),counts=[0];
   const frames=async n=>{for(let i=0;i<n;i++)await new Promise(resolve=>requestAnimationFrame(resolve));};
   // Allow label and shell transitions to settle before the idle sample.
   await frames(40);
   contexts.forEach((ctx,i)=>{ctx.fillRect=function(...args){counts[i]++;return originals[i].apply(this,args);};});
   try{await frames(12);}finally{contexts.forEach((ctx,i)=>{ctx.fillRect=originals[i];});}
   return counts;
  });
  assert.deepEqual(counts,[0],label+' idle canvases must not draw');
  console.log('Idle Canvas2D fillRect calls '+label+': '+counts.join(','));
 };
 const layer=name=>page.locator('[data-layer-target="'+name+'"]');
 const settle=async name=>{await page.waitForFunction(name=>document.querySelector('#atlas-stage').dataset.layer===name,name);await page.locator('[data-surface="'+name+'"]').evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));});await page.waitForFunction(()=>document.querySelector('#canvas').dataset.layerTransition!=='running');};
 // Production drag uses free bodies; only explicit pinning persists.
 await verifyIdleCanvases('Structure');
 const layoutKey=layoutStorageKey('shared'),beforeLayout=await (await page.request.get(url+'/api/organization')).json();
 await installStructureProbe(page);
 await page.click('#fit');await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 const startPoint=await structurePoint(page,'d-0'),startNode=startPoint.node;
 await page.mouse.move(startPoint.x,startPoint.y);
 await page.mouse.down();await page.mouse.move(startPoint.x-80,startPoint.y+25,{steps:10});
 await page.waitForFunction(p=>window.forceFrame?.nodes.some(n=>n.id==='d-0'&&Math.hypot(n.x-p.x,n.y-p.y)>10),startNode);
 await page.mouse.up();
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle');
 const afterDragPins=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)??'[]'),layoutKey);
 assert.ok(!afterDragPins.some(p=>p.id==='d-0'),'ordinary drag must not create a pin');
 const pinPoint=await structurePoint(page,'d-0');
 await page.mouse.click(pinPoint.x,pinPoint.y,{button:'right'});
 await page.locator('#canvas-context-menu [data-action=pin]').click();
 await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??'[]').some(p=>p.id==='d-0'&&p.world),layoutKey);
 const storedPins=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),layoutKey);
 const pin=storedPins.find(p=>p.id==='d-0');
 assert.equal(pin.parentId,'company');assert.deepEqual(pin.world,{x:pinPoint.node.x,y:pinPoint.node.y});
 assert.deepEqual(await (await page.request.get(url+'/api/organization')).json(),beforeLayout);
 await page.reload();await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 await installStructureProbe(page);
 await page.click('#fit');await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle');
 const restoredPoint=await structurePoint(page,'d-0');
 assert.equal(restoredPoint.node.pinned,true);
 assert.deepEqual({x:restoredPoint.node.x,y:restoredPoint.node.y},pin.world);
 await page.mouse.click(restoredPoint.x,restoredPoint.y);
 await page.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Engineering'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await page.locator('#context-toolbar [data-action=more]').count(),0);
 const unpinPoint=await structurePoint(page,'d-0');
 await page.mouse.click(unpinPoint.x,unpinPoint.y,{button:'right'});
 await page.locator('#canvas-context-menu [data-action=unpin]').click();
 await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??'[]').length===0,layoutKey);
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle');
 await page.click('#root');await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle');
 // A real organization node click uses the same camera tween as a project click.
 await page.click('#fit');await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 const beforeZoomFrame=await structureFrame(page);
 const expectedZoom=beforeZoomFrame.camera.scale*100/Math.pow(1.3,3);
 for(let i=0;i<3;i++)await page.click('#zoom-out');
 await page.waitForFunction(expected=>Math.abs(parseFloat(document.querySelector('#zoom').textContent)-expected)<.11,expectedZoom);
 const deptPoint=await structurePoint(page,'d-0');
 const beforeCompanyZoom=parseFloat(await page.locator('#zoom').textContent());
 await page.mouse.click(deptPoint.x,deptPoint.y);
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='running');
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#details h2')?.textContent==='Engineering');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.ok(parseFloat(await page.locator('#zoom').textContent())>=120);
 assert.ok(parseFloat(await page.locator('#zoom').textContent())>beforeCompanyZoom);
 assert.equal(await page.locator('#breadcrumbs [aria-current=location]').textContent(),'Engineering');
 assert.equal(await page.locator('#counts').textContent(),'7 visible / 19 total nodes');
 // Capture real Canvas2D text calls for one on-demand frame, outside timed benchmarks.
 const renderedLabels=()=>page.evaluate(async()=>{
  const ctx=document.querySelector('#canvas').getContext('2d'),original=ctx.fillText,rows=[];
  ctx.fillText=function(...args){rows.push({text:args[0],font:this.font,argCount:args.length});return original.apply(this,args);};
  try{
   document.querySelector('#show-work').dispatchEvent(new Event('change'));
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   return rows;
  }finally{ctx.fillText=original;}
 });
 const nearLabels=await renderedLabels();
 assert.ok(nearLabels.some(r=>r.text==='Engineering'&&r.font.includes('14px')&&r.argCount===3));
 assert.ok(!nearLabels.some(r=>/\bchildren?\b/.test(r.text)&&r.font.includes('12px')));
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'company-focus.png')});
 const toolbar=page.locator('#context-toolbar');
 await toolbar.waitFor({state:'hidden'});
 assert.equal(await toolbar.getAttribute('data-entity-id'),'d-0');
 const structureMenu=await openSelectedMenu(page);
 assert.ok(await structureMenu.locator('hr').count()>0);
 assert.equal(await structureMenu.locator('button[data-action] svg[aria-hidden=true]').count(),await structureMenu.locator('button[data-action]').count());
 assert.equal(await structureMenu.locator('[data-action=add-task]').count(),0);
 await page.keyboard.press('Escape');
 await verifyStructureExploration(page);
 const beforeToolbarZoom=parseFloat(await page.locator('#zoom').textContent());
 await page.click('#zoom-in');
 await page.waitForFunction(before=>parseFloat(document.querySelector('#zoom').textContent)>before,beforeToolbarZoom);
 const deepLabels=await renderedLabels();
 await verifyLabelExclusions(page);
 assert.ok(!deepLabels.some(r=>r.text==='Loomwork Company'&&r.font.includes('12px')&&r.argCount===3));
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'semantic-zoom-detail.png')});
 await chooseAction(page,'edit');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 await toolbar.locator('[name=entity-name]').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await toolbar.locator('[name=entity-name]').evaluate(el=>el===document.activeElement),true);
 // Real draft guard: a rejected discard leaves the same live form in place.
 await toolbar.locator('[name=entity-name]').fill('Uncommitted contextual draft');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.keyboard.press('Escape');
 assert.equal(await toolbar.locator('[name=entity-name]').inputValue(),'Uncommitted contextual draft');
 assert.equal(await toolbar.getAttribute('data-editor-progress'),'1');
 await toolbar.locator('[name=entity-name]').fill('Engineering');
 const intermediate=await page.evaluate(async()=>{
   const shell=document.querySelector('#context-toolbar'),samples=[];
   shell.querySelector('[data-context-back]').click();
   for(let i=0;i<120;i++){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     const form=shell.querySelector('.context-inline-editor'),actions=shell.querySelector('.context-toolbar-actions');
     const progress=Number(shell.dataset.editorProgress);
     samples.push({progress,opacity:form?Number(getComputedStyle(form).opacity):0,height:form?.getBoundingClientRect().height??0,actionsOpacity:Number(getComputedStyle(actions).opacity)});
     if(progress===0)break;
   }
   return samples;
 });
 assert.ok(intermediate.some(x=>x.progress>0&&x.progress<1&&x.opacity>0&&x.opacity<1&&x.height>0),'actual intermediate editor reveal');
 // Save through the borrowed original form; then restore the fixture name.
 for(const name of ['Engineering contextual','Engineering']){
   await chooseAction(page,'edit');
   await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
   await toolbar.locator('[name=entity-name]').fill(name);
   await toolbar.getByRole('button',{name:'Save name',exact:true}).click();
   await page.waitForFunction(expected=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#details h2')?.textContent===expected&&document.querySelector('#canvas').dataset.transition==='idle',name);
   assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
   assert.equal(await page.locator('#details [name=entity-name]').inputValue(),name);
 }
 await chooseAction(page,'add');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await toolbar.locator('[name=child-name]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'context-toolbar.png')});
 await toolbar.locator('[data-context-back]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 assert.equal(await toolbar.locator('[data-action=more],[data-context-choice]').count(),0);
 // Folder is another projection of the same selected entity and editor.
 const switchStructureView=async value=>{
   await page.evaluate(value=>{const input=document.querySelector('#view');input.value=value;input.dispatchEvent(new Event('change'));},value);
   await page.waitForFunction(value=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#folder-table').hidden===(value!=='folder'),value);
 };
 await switchStructureView('folder');
 const grid=page.locator('#folder-grid'),folderShell=page.locator('#folder-actions #context-toolbar');
 assert.equal(await folderShell.getAttribute('data-docked'),'true');
 assert.equal(await folderShell.getByRole('button',{name:'Explore selected entity'}).count(),0);
 assert.equal(await folderShell.getByRole('button',{name:'Edit selected color'}).count(),0);
 assert.equal(await folderShell.locator('.context-action').count(),0);
 assert.equal(await folderShell.locator('[data-action=more],[data-context-choice]').count(),0);
 await grid.focus();await page.keyboard.press('Enter');await waitEditor(page);
 assert.equal(await folderShell.locator('[name=entity-name]').isVisible(),true);
 await page.keyboard.press('Escape');await waitEditorClosed(page);
 await openSelectedMenu(page);
 const folderFrames=await page.evaluate(async()=>{
   const shell=document.querySelector('#context-toolbar'),samples=[];
   document.querySelector('#canvas-context-menu [data-action=edit]').click();
   for(let i=0;i<180;i++){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     const form=shell.querySelector('.context-inline-editor'),scroll=document.querySelector('.folder-scroll');
     samples.push({progress:Number(shell.dataset.editorProgress),opacity:form?Number(getComputedStyle(form).opacity):0,height:form?.getBoundingClientRect().height??0,viewport:scroll.clientHeight});
     if(samples.at(-1).progress===1)break;
   }
   return samples;
 });
 assert.ok(folderFrames.some(f=>f.progress>0&&f.progress<1&&f.opacity>0&&f.opacity<1&&f.height>0),'painted intermediate docked editor');
 assert.equal(await folderShell.locator('[name=entity-name]').evaluate(el=>el===document.activeElement),true);
 assert.ok(await page.evaluate(()=>{
   const row=document.querySelector('.folder-row[aria-selected=true]')?.getBoundingClientRect(),scroll=document.querySelector('.folder-scroll').getBoundingClientRect();
   return row&&row.top>=scroll.top-1&&row.bottom<=scroll.bottom+1;
 }),'selected Folder row remains visible while editing');
 await folderShell.locator('[name=entity-name]').fill('Folder draft');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.evaluate(()=>{const input=document.querySelector('#view');input.value='radial';input.dispatchEvent(new Event('change'));});
 assert.equal(await page.locator('#view').inputValue(),'folder');
 assert.equal(await folderShell.locator('[name=entity-name]').inputValue(),'Folder draft');
 await folderShell.locator('[name=entity-name]').fill('Engineering folder');
 await folderShell.getByRole('button',{name:'Save name',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('.folder-row[aria-selected=true] .folder-name-text')?.textContent==='Engineering folder');
 await chooseAction(page,'edit');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 await folderShell.locator('[name=entity-name]').fill('Engineering');
 await folderShell.getByRole('button',{name:'Save name',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('.folder-row[aria-selected=true] .folder-name-text')?.textContent==='Engineering');
 const selectedRow=page.locator('.folder-row[aria-selected=true]');
 const expandedBefore=await selectedRow.getAttribute('aria-expanded');
 await selectedRow.locator('.folder-disclosure').click();
 await page.waitForFunction(before=>document.querySelector('.folder-row[aria-selected=true]').getAttribute('aria-expanded')!==before,expandedBefore);
 await selectedRow.locator('.folder-disclosure').click();
 await page.waitForFunction(before=>document.querySelector('.folder-row[aria-selected=true]').getAttribute('aria-expanded')===before,expandedBefore);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'folder-contextual-actions.png')});
 await switchStructureView('radial');
 // Example maps are available only in explicitly selected read-only demos.
 await setDataset('small');
 await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Read-only synthetic demo'));
 await page.click('#root');await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle');
 const beforeAtlasZoom=await page.locator('#zoom').textContent();
 await page.click('#zoom-in');
 await page.waitForFunction(before=>document.querySelector('#zoom').textContent!==before,beforeAtlasZoom);
 const savedZoom=await page.locator('#zoom').textContent();
 await installAtlasProbe(page);
 await layer('projects').click();await settle('projects');
 assert.equal(await layer('projects').getAttribute('aria-current'),'step');
 assert.equal(await page.locator('.atlas-landmarks,[data-landmark]').count(),0);
 assert.equal(await page.locator('[data-surface="companies"]').evaluate(el=>el.inert),true);
 // Click actual canvas nodes, not merely list rows.
 const demoOrg=createPartnerDemo(),projectScene=buildProjectMap(demoOrg,demoOrg.work.projects);
 const prRect=await page.locator('#canvas').boundingBox();
 const initialCamera=new Camera();initialCamera.fit(projectScene.bounds,prRect.width,prRect.height,Math.min(70,prRect.width*.12));
 const prPoint=await atlasPoint(page,'projects','demo-project',null);
 await page.mouse.click(prPoint.x,prPoint.y);
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Platform migration'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.ok(parseFloat(await page.locator('#project-zoom').textContent())>=initialCamera.scale*100-0.1);
 // Actual disclosure hit geometry and keyboard equivalent.
 const collapseHandle=await page.waitForFunction(()=>{
   const map=window.atlasProbeMap,canvas=document.querySelector('#canvas');
   if(map?.kind!=='projects'||map.motion.active||map.projectTransition.active)return null;
   const region=map.projectRegions.find(r=>r.id==='demo-project'&&r.action==='toggle');
   if(!region)return null;
   const b=region.box,rect=canvas.getBoundingClientRect();
   const x=rect.left+(b.left+b.right)/2*rect.width/canvas.clientWidth,y=rect.top+(b.top+b.bottom)/2*rect.height/canvas.clientHeight;
   return document.elementFromPoint(x,y)===canvas?{x,y}:null;
 });
 const collapsePoint=await collapseHandle.jsonValue();await collapseHandle.dispose();
 const initialBlock=await page.evaluate(()=>{
   const map=window.atlasProbeMap,p=map.scene.byId.get('demo-project'),t=map.scene.byId.get('demo-work-1');
   return {headerY:p.y,taskY:t.y};
 });
 await page.evaluate(()=>{
   window.projectDisclosureFrames=[];
   const start=performance.now();
   const sample=()=>{
     const map=window.atlasProbeMap,t=map.scene.byId.get('demo-work-1'),p=map.scene.byId.get('demo-project');
     window.projectDisclosureFrames.push({y:t.y,opacity:t.opacity??1,headerY:p.y});
     if(performance.now()-start<2000&&(!p.collapsed||map.projectTransition.active))requestAnimationFrame(sample);
   };
   requestAnimationFrame(sample);
 });
 await page.mouse.click(collapsePoint.x,collapsePoint.y);
 await page.waitForFunction(()=>window.atlasProbeMap?.scene.byId.get('demo-project')?.collapsed&&!window.atlasProbeMap.projectTransition.active);
 const disclosure=await page.evaluate(()=>({frames:window.projectDisclosureFrames,regions:window.atlasProbeMap.projectRegions.map(r=>r.id)}));
 assert.ok(disclosure.frames.some(f=>f.y>initialBlock.headerY&&f.y<initialBlock.taskY&&f.opacity>0&&f.opacity<1),'collapse paints intermediate task geometry');
 assert.ok(disclosure.frames.every(f=>f.headerY===initialBlock.headerY),'project header stays anchored');
 assert.ok(!disclosure.regions.includes('demo-work-1'),'collapsed tasks have no painted hit region');
 await page.locator('#canvas').focus();await page.keyboard.press('Shift+F10');
 await page.locator('#canvas-context-menu').getByRole('button',{name:'Expand tasks',exact:true}).click();
 await page.waitForFunction(()=>!window.atlasProbeMap?.scene.byId.get('demo-project')?.collapsed&&!window.atlasProbeMap.projectTransition.active);
 const ticketPoint=await atlasPoint(page,'projects','demo-work-1','demo-project');
 await page.mouse.click(ticketPoint.x,ticketPoint.y);
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Review integration requirements'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.ok(parseFloat(await page.locator('#project-zoom').textContent())>=240);
 assert.equal(await page.locator('#breadcrumbs [aria-current=location]').textContent(),'Review integration requirements');
 // Inspect real Canvas2D project labels at deeper zoom, not inspector text.
 const projectDetail=await page.evaluate(async()=>{
  const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d');
  const fillText=ctx.fillText,fillRect=ctx.fillRect,rows=[],boxes=[];
  ctx.fillText=function(...args){
   rows.push({text:args[0],font:this.font,argCount:args.length});
   return fillText.apply(this,args);
  };
  ctx.fillRect=function(x,y,w,h){
   if(h===20||h===17)boxes.push({left:x,top:y,right:x+w,bottom:y+h});
   return fillRect.call(this,x,y,w,h);
  };
  try{
   document.querySelector('[data-map="projects"][data-action="in"]').click();
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  }finally{ctx.fillText=fillText;ctx.fillRect=fillRect;}
  const map=canvas.getBoundingClientRect();
  const reserved=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, #navigation-panel, [data-surface=projects] .canvas-controls, [data-surface=projects] .atlas-context-label')].filter(el=>!el.hidden).map(el=>{
   const r=el.getBoundingClientRect();
   return {left:r.left-map.left,top:r.top-map.top,right:r.right-map.left,bottom:r.bottom-map.top};
  }).filter(r=>r.right>r.left&&r.bottom>r.top);
  const overlap=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
  return {rows,collisions:boxes.filter(box=>reserved.some(r=>overlap(box,r)))};
 });
 assert.ok(projectDetail.rows.some(r=>r.text==='Done'&&r.font.includes('12px')&&r.argCount===3));
 assert.ok(projectDetail.rows.some(r=>r.text==='Assigned: Engineering 1'&&r.font.includes('12px')&&r.argCount===3));
 assert.ok(projectDetail.rows.some(r=>r.text.startsWith('Review integration')&&r.font.includes('14px')&&r.argCount===3));
 assert.deepEqual(projectDetail.collisions,[]);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const projectToolbar=page.locator('[data-surface=projects] #context-toolbar');
 await projectToolbar.waitFor({state:'hidden'});
 assert.equal(await page.locator('#context-toolbar').count(),1);
 assert.equal(await projectToolbar.locator('.context-action').count(),0);
 assert.equal(await projectToolbar.getAttribute('data-fixed'),'true');
 assert.equal(await projectToolbar.locator('[data-action=more],[data-context-choice]').count(),0);
 const projectFocusZoom=await page.locator('#project-zoom').textContent();
 await openSelectedMenu(page);
 const focusFrames=await page.evaluate(async()=>{
   const shell=document.querySelector('#context-toolbar'),samples=[];
   document.querySelector('#canvas-context-menu [data-action=explore]').click();
   for(let i=0;i<240;i++){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     const summary=shell.querySelector('.context-focus-summary');
     samples.push({opacity:Number(getComputedStyle(summary).opacity),height:summary.getBoundingClientRect().height});
     if(samples.at(-1).opacity===1&&document.querySelector('#canvas').dataset.cameraTransition==='idle')break;
   }
   return samples;
 });
 assert.ok(focusFrames.some(f=>f.opacity>0&&f.opacity<1&&f.height>0),'actual atlas focus intermediate');
 assert.match(await projectToolbar.locator('.context-focus-summary').textContent(),/Assigned to:/);
 assert.ok(!(await projectToolbar.locator('.context-focus-summary').textContent()).includes('Project: Platform migration'));
 await chooseAction(page,'explore');
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0);
 assert.equal(await page.locator('#project-zoom').textContent(),projectFocusZoom);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'project-semantic-detail.png')});

 await page.locator('#breadcrumbs [data-crumb-id="project:demo-project"]').click();
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.equal(await page.locator('#breadcrumbs [aria-current=location]').textContent(),'Platform migration');
 await chooseAction(page,'explore');
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===1&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.ok(await projectToolbar.locator('.context-work-strip').count()>0,'actual outstanding-work distribution');
 assert.match(await projectToolbar.locator('.context-focus-summary').textContent(),/Owner:/);
 await chooseAction(page,'explore');
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 const beforeProjectZoom=await page.locator('#project-zoom').textContent();
 await page.locator('[data-map="projects"][data-action="in"]').click();
 await page.waitForFunction(before=>document.querySelector('#project-zoom').textContent!==before,beforeProjectZoom);
 const savedProjectZoom=await page.locator('#project-zoom').textContent();
 await verifyIdleCanvases('Projects');
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'atlas-projects.png')});
 await layer('notes').click();await settle('notes');
 assert.equal(await page.locator('.atlas-landmarks,[data-landmark]').count(),0);
 assert.ok((await page.locator('#history-scope').textContent()).includes('example'));
 assert.equal(await page.locator('[data-surface=notes] #context-toolbar').count(),1);
 assert.equal(await page.locator('#context-toolbar').count(),1);
 const historyScene=buildHistoryMap(exampleHistory),historyRect=await page.locator('#canvas').boundingBox();
 const historyCamera=new Camera();
 historyCamera.fit(historyScene.bounds,historyRect.width,historyRect.height,Math.min(70,historyRect.width*.12));
 const note=historyScene.byId.get('example-note-1'),notePoint=historyCamera.worldToScreen(note.x,note.y);
 await page.mouse.click(historyRect.x+notePoint.x,historyRect.y+notePoint.y);
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Kickoff'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.ok(parseFloat(await page.locator('#history-zoom').textContent())>=150);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const historyToolbar=page.locator('[data-surface=notes] #context-toolbar');
 await historyToolbar.waitFor({state:'hidden'});
 assert.equal(await historyToolbar.locator('.context-action').count(),0);
 assert.equal(await historyToolbar.getAttribute('data-fixed'),'true');
 assert.equal(await historyToolbar.locator('[data-action=more],[data-context-choice]').count(),0);

 await chooseAction(page,'explore');
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===1&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 assert.equal(await historyToolbar.locator('.context-note-preview').count(),1);
 await historyToolbar.locator('.context-note-preview').click();await waitDock(page);
 assert.match(await page.locator('#editor-panel .context-atlas-reading').textContent(),/Example note · not saved/);
 await page.locator('#editor-panel-back').click();await waitDockClosed(page);
 await chooseAction(page,'explore');
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 await verifyIdleCanvases('History');
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'atlas-history.png')});
 await layer('projects').click();await settle('projects');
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
 const radialZoom=await page.locator('#zoom').textContent();
 let folderScroll=0,folderVisits=0;
 for(const view of ['folder','radial','folder','radial']){
  const result=await page.evaluate(view=>new Promise((resolve,reject)=>{
   const canvas=document.querySelector('#canvas');
   const timer=setTimeout(()=>reject(new Error('Transition did not complete')),5000);
   canvas.addEventListener('loomwork:transition',e=>{clearTimeout(timer);resolve(e.detail);},{once:true});
   const select=document.querySelector('#view');select.value=view;select.dispatchEvent(new Event('change'));
  }),view);
  assert.equal(result.nodes,10513);assert.equal(result.view,view);assert.ok(result.frames>1);
  assert.equal(await page.locator('#details h2').textContent(),selected);metrics.push(result);
  if(view==='folder'){
    const table=page.locator('#folder-table'),grid=page.locator('#folder-grid'),scroll=page.locator('.folder-scroll');
    assert.equal(await table.isVisible(),true);
    assert.equal(await page.locator('#canvas').isVisible(),false);
    assert.equal(await page.locator('#organization-canvas-controls').isVisible(),false);
    assert.equal(await grid.getAttribute('aria-rowcount'),'10514');
    assert.ok(await page.locator('.folder-row').count()<100);
    if(folderVisits===0){
      await page.selectOption('#folder-density','comfortable');
      assert.equal(Math.round((await page.locator('.folder-row').first().boundingBox()).height),44);
      await page.selectOption('#folder-density','normal');
      await grid.focus();await page.keyboard.press('End');
      await page.waitForFunction(()=>document.querySelector('.folder-scroll').scrollTop>100000);
      assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
      assert.ok(await page.locator('.folder-row').count()<100);
      await page.keyboard.press('Home');
      await page.waitForFunction(()=>document.querySelector('.folder-scroll').scrollTop===0);
      assert.equal(await page.locator('#details h2').textContent(),selected);
      await scroll.hover();await page.mouse.wheel(0,600);
      await page.waitForFunction(()=>document.querySelector('.folder-scroll').scrollTop>0);
      folderScroll=await scroll.evaluate(el=>el.scrollTop);
      assert.ok(await page.locator('.folder-row').count()<100);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'folder-virtual-table.png')});
    }else{
      assert.ok(Math.abs((await scroll.evaluate(el=>el.scrollTop))-folderScroll)<=2,'Folder scroll position should survive radial mode');
    }
    folderVisits++;
  }else{
    assert.equal(await page.locator('#folder-table').isVisible(),false);
    assert.equal(await page.locator('#canvas').isVisible(),true);
    assert.equal(await page.locator('#organization-canvas-controls').isVisible(),true);
    assert.equal(await page.locator('#zoom').textContent(),radialZoom);
  }
 }
 // Compare the same 10k-node expanded scene in the new projection, then
 // restore radial before the existing collapse and editor scenarios.
 for(const projection of ['cluster','radial']){
  const result=await page.evaluate(projection=>new Promise((resolve,reject)=>{
   const canvas=document.querySelector('#canvas'),timer=setTimeout(()=>reject(new Error('Spatial transition did not finish: '+projection)),10000);
   canvas.addEventListener('loomwork:transition',e=>{clearTimeout(timer);resolve(e.detail);},{once:true});
   const select=document.querySelector('#view');select.value=projection;select.dispatchEvent(new Event('change'));
  }),projection);
  assert.equal(result.nodes,10513);assert.equal(result.view,projection);assert.ok(result.frames>1);metrics.push(result);
  if(projection==='cluster'&&screenshotDir)await page.screenshot({path:join(screenshotDir,'cluster-10k.png')});
 }
 assert.equal(await page.locator('#zoom').textContent(),radialZoom);
 const collapse=await clickTransition('#collapse-all');
 assert.equal(collapse.reason,'collapse-all');assert.equal(collapse.nodes,273);assert.ok(collapse.frames>1);metrics.push(collapse);
 await setDataset('shared');
 await page.waitForFunction(()=>document.querySelector('#connection').textContent.includes('synced with CLI')||document.querySelector('#connection').textContent.includes('Workspace unavailable'));
 assert.match(await page.locator('#connection').textContent(),/synced with CLI/);
 // The root is explicitly selected through native navigation; no default editor.
 await selectRoot(page);
 assert.equal(await toolbar.locator('[data-action=more],[data-context-choice]').count(),0);
 assert.equal(await page.locator('#details h2').textContent(),selected);
 const cli=spawn(process.execPath,['scripts/cli.mjs','--url',url,'add','--parent','d-0-t-0','--name','Browser sync check','--id','browser-sync'],{stdio:'ignore'});
 const [code]=await once(cli,'exit');assert.equal(code,0);
 await page.fill('#search','Browser sync check');
 await page.waitForFunction(()=>document.querySelector('#results').textContent.includes('Browser sync check'));
 await page.locator('#results button').first().click();assert.equal(await page.locator('#details h2').textContent(),'Browser sync check');
 await openQuick(page,'edit');
 await toolbar.locator('[name=entity-name]').fill('Unsaved draft');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.click('#root');
 assert.equal(await page.locator('#details h2').textContent(),'Browser sync check');
 assert.equal(await toolbar.locator('[name=entity-name]').inputValue(),'Unsaved draft');
 page.once('dialog',dialog=>dialog.dismiss());
 await layer('projects').click();
 assert.equal(await page.locator('#atlas-stage').getAttribute('data-layer'),'companies');
 assert.equal(await toolbar.locator('[name=entity-name]').inputValue(),'Unsaved draft');
 await toolbar.locator('[name=entity-name]').fill('Renamed in browser');
 await toolbar.getByRole('button',{name:'Save name',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Renamed in browser'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 assert.equal(await page.locator('#workspace-action-status').textContent(),'Changes saved');
 assert.equal(await page.locator('#workspace-action-status').isVisible(),true);
 await executeFixture({type:'set-color',id:'browser-sync',color:'#ab12cd'});
 await page.waitForFunction(()=>document.querySelector('#breadcrumbs [aria-current=location]').style.getPropertyValue('--crumb-color')==='#ab12cd'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 await selectRoot(page);
 await openQuick(page,'add');
 await toolbar.locator('[name=child-name]').fill('Browser department');
 await toolbar.getByRole('button',{name:'Add node',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Browser department'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 const emptyRootPoint=await blankPoint(page,'#canvas');
 await page.mouse.click(emptyRootPoint.x,emptyRootPoint.y);
 assert.equal(await page.locator('#details h2').textContent(),'Structure');
 await page.mouse.click(emptyRootPoint.x,emptyRootPoint.y,{button:'right'});
 const canvasMenu=page.locator('#canvas-context-menu');
 await canvasMenu.waitFor({state:'visible'});
 assert.equal(await canvasMenu.getByRole('button',{name:'Add root node',exact:true}).count(),1);
 assert.equal(await page.locator('#details h2').textContent(),'Structure');
 await canvasMenu.getByRole('button',{name:'Add root node',exact:true}).click();
 await canvasMenu.getByLabel('Root node name').fill('External browser vendor');
 await canvasMenu.getByRole('button',{name:'Add root node',exact:true}).click();
 await canvasMenu.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='External browser vendor'&&document.querySelector('#canvas').dataset.transition==='idle');
 const vendorId=(await fixtureClient.snapshot()).records.find(n=>n.name==='External browser vendor').id;
 assert.equal((await fixtureClient.snapshot()).records.find(n=>n.id===vendorId).parentId,null);
 await executeFixture({type:'link',id:'browser-vendor-link',externalId:vendorId,internalId:'d-0-t-0'});
 await executeFixture({type:'project-add',id:'browser-project',title:'Browser project',ownerId:'company'});
 await executeFixture({type:'project-update',id:'browser-project',color:'#8459dd'});
 const seeded=await executeFixture({type:'work-add',id:'browser-task',title:'Browser task',projectId:'browser-project',assigneeId:'browser-sync',status:'in-progress'});
 // Wait for the LAST fixture command, not merely the earlier link. The
 // editor freezes its revision at opening; polling stops while it is open.
 await page.waitForFunction(()=>document.querySelector('#details [data-context-section=relationships]')?.textContent.includes('Engineering 1'));
 await page.fill('#search','Renamed in browser');
 await page.locator('#results button').filter({hasText:'Renamed in browser'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Renamed in browser'&&document.querySelector('#details .work-section')?.textContent.includes('Browser task · In progress'));
 // Direct project creation from a non-root Structure node.
 await page.fill('#search','Engineering');
 await page.locator('#results button').filter({hasText:'Engineering'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.entityId==='d-0'&&document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 await chooseAction(page,'create-project');
 await settle('projects');
 await waitDock(page);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const creationToolbar=page.locator('#editor-panel');
 await creationToolbar.locator('[name="project-title"]').fill('Direct project');
 assert.equal(await creationToolbar.locator('[name="project-owner"]').inputValue(),'d-0');
 await creationToolbar.locator('summary').filter({hasText:'Participants'}).click();
 await creationToolbar.locator('[name="participant-search"]').fill('Engineering 1');
 await creationToolbar.getByRole('button',{name:'Add participant',exact:true}).click();
 const [createdProjectResponse]=await Promise.all([
  page.waitForResponse(response=>response.url()===url+'/api/organization/commands'&&response.request().method()==='POST'&&response.request().postDataJSON().command.type==='project-add'),
  creationToolbar.getByRole('button',{name:'Create project',exact:true}).click()
 ]);
 assert.equal(createdProjectResponse.request().postDataJSON().revision,seeded.revision,'project editor must capture the final fixture revision');
 assert.ok(createdProjectResponse.ok(),'direct project save failed: '+await createdProjectResponse.text());
 await waitDockClosed(page);await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Direct project');
 let directSnapshot=await (await page.request.get(url+'/api/organization')).json();
 const directProject=directSnapshot.work.projects.find(p=>p.title==='Direct project');
 assert.equal(directProject.ownerId,'d-0');assert.deepEqual(directProject.participantIds,['d-0-t-0']);
 await chooseAction(page,'add-task');
 await waitDock(page);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await creationToolbar.getAttribute('data-entity-id'),directProject.id);
 assert.equal(await creationToolbar.locator('[name="work-assignee"]').inputValue(),'d-0');
 await creationToolbar.locator('[name="work-title"]').fill('Direct task');
 await creationToolbar.locator('[name="work-assignee"]').selectOption('d-0-t-0');
 await creationToolbar.getByRole('button',{name:'Create task',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Direct task');await waitDock(page);
 directSnapshot=await (await page.request.get(url+'/api/organization')).json();
 const directTask=directSnapshot.work.items.find(i=>i.title==='Direct task');
 assert.equal(directTask.projectId,directProject.id);assert.equal(directTask.assigneeId,'d-0-t-0');
 // Task selection exposes the existing live editor in an animated split.
 await page.waitForFunction(()=>document.querySelector('#editor-panel').dataset.mode==='task');
 const taskPanel=page.locator('#editor-panel');
 await taskPanel.locator('[name=work-edit-title]').waitFor({state:'visible'});
 const split=await page.evaluate(()=>({canvas:document.querySelector('#canvas').getBoundingClientRect().width,stage:document.querySelector('#atlas-workspace').clientWidth,panel:document.querySelector('#editor-panel').getBoundingClientRect().width}));
 assert.ok(Math.abs(split.canvas/split.stage-.6)<.005&&Math.abs(split.panel/split.stage-.4)<.005);
 for(const title of ['Direct task revised','Direct task']){
   await taskPanel.locator('[name=work-edit-title]').fill(title);
   await taskPanel.getByRole('button',{name:'Save work item',exact:true}).click();
   await page.waitForFunction(expected=>document.querySelector('#atlas-details h2')?.textContent===expected,title);
 }
 await page.locator('#canvas').focus();await page.keyboard.press('Shift+F10');
 await canvasMenu.getByRole('button',{name:'Create note',exact:true}).click();
 await settle('notes');await waitDock(page);
 assert.match(await creationToolbar.locator('.manuscript-references').textContent(),/Direct task/);
 assert.equal(await creationToolbar.locator('.manuscript-details').evaluate(el=>el.inert),true);
 await creationToolbar.locator('[name=history-title]').fill('Cancelled note');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.keyboard.press('Escape');
 assert.equal(await creationToolbar.locator('[name=history-title]').inputValue(),'Cancelled note');
 page.once('dialog',dialog=>dialog.accept());
 await creationToolbar.locator('#editor-panel-back').click();
 await waitDockClosed(page);
 assert.equal(await page.locator('[data-surface=notes] .atlas-context-label button').count(),0);
 const historyBlank=await atlasBlankPoint(page,'notes');
 await page.mouse.click(historyBlank.x,historyBlank.y,{button:'right'});
 assert.equal(await canvasMenu.locator('.canvas-context-menu-actions button').count(),1);
 await canvasMenu.getByRole('button',{name:'Create note',exact:true}).click();await waitDock(page);
 await page.locator('#editor-panel-back').click();await waitDockClosed(page);
 await layer('projects').click();await settle('projects');
 assert.equal(await page.locator('[data-surface=projects] .atlas-context-label button').count(),0);
 const projectBlank=await atlasBlankPoint(page,'projects');
 await page.mouse.click(projectBlank.x,projectBlank.y,{button:'right'});
 assert.equal(await canvasMenu.locator('.canvas-context-menu-actions button').count(),1);
 assert.equal(await canvasMenu.getByRole('button',{name:'Create project',exact:true}).count(),1);
 await canvasMenu.getByRole('button',{name:'Create project',exact:true}).click();await waitDock(page);
 await page.locator('#editor-panel-back').click();await waitDockClosed(page);
 assert.equal(await page.locator('#canvas').evaluate(el=>el===document.activeElement),true);
 await page.locator('#atlas-navigation .nav-item').filter({hasText:'Browser project'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Browser project');
 // R0 characterization: project editor retains a draft when navigation is cancelled,
 // surfaces a rejected save, and prevents layer changes while a save is pending.
 await page.locator('#canvas').focus();await page.keyboard.press('Shift+F10');
 assert.equal(await canvasMenu.getByRole('button',{name:'Add task',exact:true}).count(),1);
 assert.equal(await canvasMenu.getByRole('button',{name:'Create note',exact:true}).count(),1);
 await canvasMenu.getByRole('button',{name:'Edit project',exact:true}).click();await waitDock(page);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const projectTitleInput=page.locator('#editor-panel input[name="project-edit-title"]');
 const projectTitleSave=page.locator('#editor-panel').getByRole('button',{name:'Save project',exact:true});
 await projectTitleInput.fill('Browser project revised');
 page.once('dialog',dialog=>dialog.dismiss());
 await layer('notes').click();
 assert.equal(await page.locator('#atlas-stage').getAttribute('data-layer'),'projects');
 assert.equal(await projectTitleInput.inputValue(),'Browser project revised');
 await page.route(url+'/api/organization/commands',route=>route.fulfill({
  status:409,contentType:'application/json',body:JSON.stringify({error:'Revision conflict; reload and retry'})
 }),{times:1});
 await projectTitleSave.click();
 await page.waitForFunction(()=>document.querySelector('#editor-panel [role="status"]').textContent.includes('Revision conflict'));
 assert.equal(await projectTitleInput.inputValue(),'Browser project revised');
 assert.equal(await projectTitleSave.isEnabled(),true);
 let releaseProjectSave,projectSaveStarted;
 const projectSaveGate=new Promise(resolve=>{releaseProjectSave=resolve;});
 const projectSaveRequest=new Promise(resolve=>{projectSaveStarted=resolve;});
 await page.route(url+'/api/organization/commands',async route=>{
  projectSaveStarted();
  await projectSaveGate;
  await route.continue();
 },{times:1});
 try{
  await projectTitleSave.click();
  await projectSaveRequest;
  assert.equal(await projectTitleSave.isEnabled(),false);
  await layer('notes').click();
  assert.equal(await page.locator('#atlas-stage').getAttribute('data-layer'),'projects');
 }finally{releaseProjectSave();}
 await waitDockClosed(page);await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Browser project revised');
 // The accepted revision must announce success visibly, not only in a backing form.
 assert.equal(await page.locator('#atlas-details [role="status"]').textContent(),'Changes saved');
 assert.equal(await page.locator('#workspace-action-status').textContent(),'Changes saved');
 assert.equal(await page.locator('#workspace-action-status').isVisible(),true);
 assert.notEqual(await page.locator('#details [role="status"]').textContent(),'Changes saved','Project save must not announce success in the hidden Structure inspector');
 await chooseAction(page,'edit-work');await waitDock(page);
 await projectTitleInput.fill('Browser project');await projectTitleSave.click();
 await waitDockClosed(page);await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Browser project');
 await page.click('#root');await settle('companies');
 const snapshot=await (await page.request.get(url+'/api/organization')).json();
 assert.equal(snapshot.records.find(n=>n.id==='browser-sync').color,'#ab12cd');
 assert.equal(snapshot.work.projects.find(p=>p.title==='Browser project').color,'#8459dd');
 assert.ok(snapshot.work.projects.some(p=>p.title==='Browser project'));
 assert.ok(snapshot.work.items.some(i=>i.title==='Browser task'&&i.assigneeId==='browser-sync'&&i.status==='in-progress'));
 const vendor=snapshot.records.find(n=>n.name==='External browser vendor');
 assert.equal(vendor.parentId,null);assert.equal('kind' in vendor,false);
 assert.ok(snapshot.relationships.some(l=>l.externalId===vendor.id&&l.internalId==='d-0-t-0'));
 assert.ok(snapshot.records.some(n=>n.id==='browser-sync'&&n.name==='Renamed in browser'));
 assert.ok(snapshot.records.some(n=>n.name==='Browser department'));
 // Actual history: direct Structure entry, project entry, deduplicated reference
 // and explicit All scope. Never display fictional entries in a writable workspace.
 await page.fill('#search','Engineering');
 await page.locator('#results button').filter({hasText:'Engineering'}).first().click();
 // The notepad is a real sibling pane: sample BOTH painted rectangles
 // through the slide, not merely an expanded overlay at the endpoint.
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 const notePanel=page.locator('#editor-panel');
 const noteFrames=await (await openSelectedMenu(page)).locator('[data-action=create-note]').evaluate(async button=>{
   const pane=document.querySelector('#editor-panel'),canvas=document.querySelector('#canvas'),workspace=document.querySelector('#atlas-workspace');
   const frames=[],start=performance.now(),sample=()=>{const p=pane.getBoundingClientRect(),c=canvas.getBoundingClientRect();return {width:p.width,canvas:c.width,gap:p.left-c.right,total:workspace.clientWidth,layer:document.querySelector('#atlas-stage').dataset.layer};};
   frames.push(sample());button.click();
   return new Promise(resolve=>{function tick(now){frames.push(sample());if(now-start>420)resolve(frames);else requestAnimationFrame(tick);}requestAnimationFrame(tick);});
 });
 assert.ok(noteFrames.every(frame=>frame.layer==='companies'&&Math.abs(frame.gap)<2&&Math.abs(frame.width+frame.canvas-frame.total)<2),'no overlap or uncovered gap during split');
 assert.ok(noteFrames.some(frame=>frame.width>1&&frame.width<noteFrames.at(-1).width-1),'real intermediate pane width');
 const splitNote=noteFrames.at(-1);
 assert.ok(Math.abs(splitNote.width/splitNote.total-.7)<.005&&Math.abs(splitNote.canvas/splitNote.total-.3)<.005,'exact 70/30 desktop note split');
 assert.equal(await notePanel.getAttribute('data-entity-id'),'d-0');
 assert.equal(await notePanel.locator('.manuscript-form').count(),1);
  assert.equal(await notePanel.locator('[name=history-content][contenteditable=true]').count(),1);
  assert.equal(await notePanel.locator('textarea').count(),0);
 assert.equal(await notePanel.locator('.manuscript-details').evaluate(el=>el.inert),true);
 assert.equal(await notePanel.locator('[name=history-time]').isVisible(),false);
 assert.match(await notePanel.locator('.manuscript-references').textContent(),/Engineering/);
 await page.waitForFunction(()=>document.querySelector('#editor-panel [name=history-content]')===document.activeElement);
 assert.equal(await notePanel.locator('[name=history-content]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await toolbar.isVisible(),false);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'desktop-docked-notepad.png')});
 // Long notes scroll only inside the writing surface; the chrome and
 // text measure must remain unchanged when overflow appears.
 const noteWritingGeometry=()=>page.evaluate(()=>{
   const body=document.querySelector('.note-document-editor'),pane=document.querySelector('#editor-panel-content'),save=document.querySelector('.manuscript-actions button'),style=getComputedStyle(body),box=body.getBoundingClientRect();
   return {width:body.clientWidth,height:body.clientHeight,scrollHeight:body.scrollHeight,overflow:style.overflowY,gutter:style.scrollbarGutter,padding:parseFloat(style.paddingRight),paper:style.backgroundColor,workspace:getComputedStyle(document.querySelector('.editor-panel-inner')).backgroundColor,paneOverflow:getComputedStyle(pane).overflowY,paneScroll:pane.scrollHeight-pane.clientHeight,saveTop:save.getBoundingClientRect().top,left:box.left};
 });
 const shortGeometry=await noteWritingGeometry();
 await notePanel.locator('[name=history-content]').fill('A long note with stable margins.\n'.repeat(120));
 const longGeometry=await noteWritingGeometry();
 assert.ok(longGeometry.scrollHeight>longGeometry.height,'long document overflows internally');
 assert.equal(longGeometry.overflow,'auto');assert.equal(longGeometry.paneOverflow,'hidden');
 assert.ok(longGeometry.paneScroll<=1,'outer inspector does not scroll');
 assert.ok(longGeometry.gutter.includes('stable')&&longGeometry.padding>=16,'reserved scroll gutter and internal margins');
 assert.notEqual(longGeometry.paper,longGeometry.workspace,'writing area itself has its own surface');
 assert.equal(shortGeometry.width,longGeometry.width);assert.equal(shortGeometry.left,longGeometry.left);assert.equal(shortGeometry.saveTop,longGeometry.saveTop);
 await notePanel.locator('[name=history-content]').evaluate(el=>{el.scrollTop=el.scrollHeight;});
 assert.ok(await notePanel.locator('[name=history-content]').evaluate(el=>el.scrollTop>0));
 const noteFocusFrames=await notePanel.locator('#editor-panel-expand').evaluate(async button=>{
   const pane=document.querySelector('#editor-panel'),workspace=document.querySelector('#atlas-workspace'),frames=[],start=performance.now();
   button.click();return new Promise(resolve=>{function tick(now){frames.push(pane.clientWidth/workspace.clientWidth);if(now-start>420)resolve(frames);else requestAnimationFrame(tick);}requestAnimationFrame(tick);});
 });
 assert.ok(noteFocusFrames.some(r=>r>.71&&r<.99),'focus mode animates through real intermediate widths');
 assert.ok(noteFocusFrames.at(-1)>.995,'focus mode fills workspace');
 assert.ok(await notePanel.locator('[name=history-content]').textContent().then(t=>t.includes('A long note')));
 await page.keyboard.press('Escape');await waitDock(page);
 assert.equal(await notePanel.locator('#editor-panel-expand').getAttribute('aria-pressed'),'false');
 const noteResizeDivider=notePanel.locator('#editor-panel-divider');
 await noteResizeDivider.focus();await page.keyboard.press('ArrowRight');
 await page.waitForFunction(()=>Math.abs(document.querySelector('#editor-panel').clientWidth/document.querySelector('#atlas-workspace').clientWidth-.65)<.005);
 await page.keyboard.press('ArrowLeft');await waitDock(page);
 const noteText='Engineering meeting\nDecision: review API\n\nŻółć <img src=x onerror=alert(1)>';
 await notePanel.locator('[name=history-content]').fill(noteText);
 page.once('dialog',dialog=>dialog.dismiss());
 await notePanel.getByRole('button',{name:'Back',exact:true}).click();
 assert.equal(await notePanel.locator('[name=history-content]').evaluate(async el=>(await import('/src/presentation/note-block-editor.js')).readNoteTokens(el).map(t=>t.text??'').join('')),noteText);
 await notePanel.getByRole('button',{name:'Save',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#atlas-workspace').dataset.editorOpen==='false'&&document.querySelector('#editor-panel').getBoundingClientRect().width<1);
 assert.equal(await page.locator('#atlas-stage').getAttribute('data-layer'),'companies');
 assert.equal(await page.locator('#details h2').textContent(),'Engineering');
 const captured=(await (await page.request.get(url+'/api/organization')).json()).history.find(n=>n.title==='Engineering meeting');
 assert.equal(captured.content,noteText);
 assert.deepEqual(captured.references,[{type:'node',id:'d-0'}]);
 assert.equal(captured.kind,'note');assert.ok(Number.isFinite(Date.parse(captured.timestamp)));
 await layer('notes').click();await settle('notes');
 assert.match(await page.locator('#history-scope').textContent(),/Engineering/);
 const anchor=page.locator('#atlas-context-anchor');
 assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
 assert.equal(await anchor.getAttribute('data-entity-type'),'node');
 assert.equal(await anchor.isVisible(),true);
 assert.equal(await anchor.locator('.anchor-name').textContent(),'Engineering');
 await page.waitForFunction(()=>document.querySelector('#atlas-context-anchor').dataset.motion==='idle');
 assert.equal(await page.locator('#history-empty').isVisible(),false);
 await page.locator('#atlas-navigation .nav-item').filter({hasText:'Engineering meeting'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Engineering meeting');
 const selectedNotePoint=await atlasPoint(page,'notes',captured.id,captured.id);
 await page.mouse.click(selectedNotePoint.x,selectedNotePoint.y,{button:'right'});
 assert.equal(await canvasMenu.getByRole('button',{name:'Read note',exact:true}).count(),1);
 assert.equal(await canvasMenu.getByRole('button',{name:'Delete note',exact:true}).count(),1);
 const beforeDeleteCancel=await (await page.request.get(url+'/api/organization')).json();
 page.once('dialog',async dialog=>{assert.equal(dialog.type(),'confirm');assert.match(dialog.message(),/Permanently delete note/);await dialog.dismiss();});
 await canvasMenu.getByRole('button',{name:'Delete note',exact:true}).click();
 assert.equal((await (await page.request.get(url+'/api/organization')).json()).revision,beforeDeleteCancel.revision);
 await page.mouse.click(selectedNotePoint.x,selectedNotePoint.y,{button:'right'});
 await canvasMenu.getByRole('button',{name:'Edit note',exact:true}).click();await waitDock(page);
 assert.match(await creationToolbar.locator('.manuscript-references').textContent(),/Engineering/);
 assert.equal(await creationToolbar.locator('.manuscript-form').count(),1);
 assert.equal(await creationToolbar.locator('.manuscript-details').evaluate(el=>el.inert),true);
 const detailFrames=await creationToolbar.locator('.manuscript-disclosure').evaluate(async button=>{
   const details=button.closest('.manuscript-metadata').querySelector('.manuscript-details'),frames=[];
   const start=performance.now();button.click();
   return new Promise(resolve=>{function tick(now){frames.push({height:details.getBoundingClientRect().height,opacity:Number(getComputedStyle(details).opacity)});if(now-start>400)resolve(frames);else requestAnimationFrame(tick);}requestAnimationFrame(tick);});
 });
 assert.ok(detailFrames.some(frame=>frame.height>1&&frame.height<detailFrames.at(-1).height-1&&frame.opacity>0&&frame.opacity<1),'metadata expands continuously');
 await creationToolbar.getByRole('searchbox',{name:'Find reference'}).fill('Browser project');
 await creationToolbar.getByRole('button',{name:'Add reference Browser project',exact:true}).click();
 assert.match(await creationToolbar.locator('.manuscript-references').textContent(),/Browser project/);
 await creationToolbar.locator('.manuscript-disclosure').click();
 await page.waitForFunction(()=>document.querySelector('#editor-panel .manuscript-details').getBoundingClientRect().height<1);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'desktop-manuscript-editor.png')});
 await creationToolbar.getByRole('button',{name:'Save',exact:true}).click();
 await waitDockClosed(page);
 const journal=await (await page.request.get(url+'/api/organization')).json();
 const entry=journal.history.find(n=>n.title==='Engineering meeting');
 assert.equal(entry.content,noteText);
 assert.deepEqual(entry.document,{version:1,blocks:[{type:'text',text:noteText}]});
 assert.equal(entry.references.length,2);
 assert.equal(entry.references[0].id,'d-0');
 assert.equal(entry.references[1].type,'project');
 assert.equal(await page.locator('#atlas-navigation .nav-item').count(),1);
 await chooseAction(page,'edit-history');
 await waitDock(page);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await page.locator('#editor-panel [name=history-content]').evaluate(async el=>(await import('/src/presentation/note-block-editor.js')).readNoteTokens(el).map(t=>t.text??'').join('')),noteText);
 const revisedNote=noteText+'\nRevised decision';
 await page.locator('#editor-panel [name=history-content]').fill(revisedNote);
 await page.locator('#editor-panel').getByRole('button',{name:'Save',exact:true}).click();
 await waitDockClosed(page);await page.waitForFunction(()=>document.querySelector('#atlas-details [role=status]')?.textContent==='Changes saved');
 const editedEntry=(await (await page.request.get(url+'/api/organization')).json()).history.find(n=>n.id===entry.id);
 assert.deepEqual(editedEntry.document,{version:1,blocks:[{type:'text',text:revisedNote}]});
 assert.equal(editedEntry.content,revisedNote);
 await chooseAction(page,'explore');
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===1);
 await page.locator('#context-toolbar .context-note-preview').first().click();await waitDock(page);
 const noteReader=page.locator('#editor-panel .atlas-reading-body');
 assert.equal(await noteReader.textContent(),revisedNote);
 assert.equal(await noteReader.locator('img,script').count(),0,'note markup remains literal text');
 const fullReferenceLinks=page.locator('#editor-panel .history-reference-link');
 assert.equal(await fullReferenceLinks.count(),2);
 assert.ok((await fullReferenceLinks.allTextContents()).some(text=>text.endsWith('Browser project')));
 assert.ok((await fullReferenceLinks.allTextContents()).some(text=>text.endsWith('Engineering')));
 await page.locator('#editor-panel-back').click();await waitDockClosed(page);
 if(await historyToolbar.getAttribute('data-focused')==='true')await chooseAction(page,'explore');
 await layer('companies').click();await settle('companies');
 // Pick the rendered layer leaves and check the same scope via the keyboard menu.
 await page.fill('#search','Engineering');
 await page.locator('#results button').filter({hasText:'Engineering'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 await verifyLabelExclusions(page);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'structure-layer-nodes.png')});
 for(const [destination,layerName,scope] of [['projects','projects','#project-scope'],['history','notes','#history-scope']]){
   await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
   const links=(await structureFrame(page)).nodes.filter(n=>n.destination);
   assert.equal(links.length,2);
   assert.ok(links.every(n=>n.parentId==='d-0'&&n.linkCount>0));
   const link=links.find(n=>n.destination===destination);
   assert.ok(link,'Expected a rendered '+destination+' leaf');
   const point=await structurePoint(page,link.id);
   await page.mouse.click(point.x,point.y,{button:'right'});
   const menu=page.locator('#canvas-context-menu');
   await menu.locator('[data-action=pin]').waitFor({state:'visible'});
   assert.equal(await menu.locator('[data-action=delete-node]').count(),0);
   await page.keyboard.press('Escape');
   await page.mouse.click(point.x,point.y);await settle(layerName);
   assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
   assert.match(await page.locator(scope).textContent(),/Engineering/);
   await anchor.click();await settle('companies');
 }
 // Test the actual painted arc midpoints as well as the separate dashed leaves.
 for(const [color,layerName] of [['#64d8b0','projects'],['#f3c879','notes']]){
   await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
   const owner=await structurePoint(page,'d-0');
   const point=await page.evaluate(async({color,owner})=>{
     const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d'),rect=canvas.getBoundingClientRect();
     const arc=ctx.arc;let point=null;
     ctx.arc=function(x,y,r,start,end,...rest){
       if(this.strokeStyle===color&&Math.abs(end-start-Math.PI/3)<.001&&Math.hypot(rect.left+x-owner.x,rect.top+y-owner.y)<1){
         const angle=(start+end)/2;
         point={x:rect.left+x+Math.cos(angle)*r,y:rect.top+y+Math.sin(angle)*r};
       }
       return arc.call(this,x,y,r,start,end,...rest);
     };
     try{
       document.querySelector('#show-work').dispatchEvent(new Event('change'));
       await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     }finally{ctx.arc=arc;}
     return point;
   },{color,owner});
   assert.ok(point,'Missing painted '+layerName+' arc');
   await page.mouse.click(point.x,point.y);await settle(layerName);
   assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
   await anchor.click();await settle('companies');
 }
 const linksMenu=await openSelectedMenu(page);
 await linksMenu.locator('[data-action=projects]').focus();await page.keyboard.press('Enter');await settle('projects');
 assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
 await layer('companies').click();await settle('companies');
 await page.click('#root');
 await layer('projects').click();await settle('projects');
 await page.locator('#atlas-navigation .nav-item').filter({hasText:'Browser project'}).first().click();
 await layer('notes').click();await settle('notes');
 assert.equal(await page.locator('#history-scope').textContent(),'Browser project');
 assert.equal(await anchor.getAttribute('data-entity-id'),entry.references[1].id);
 assert.equal(await anchor.getAttribute('data-entity-type'),'project');
 await page.waitForFunction(()=>document.querySelector('#atlas-context-anchor').dataset.motion==='idle');
 assert.equal(await page.locator('#atlas-navigation .nav-item').count(),1);
 const priorProjectZoom=await page.locator('#project-zoom').textContent();
 await anchor.click();await settle('projects');
 await page.waitForFunction(()=>document.querySelector('#atlas-context-anchor').dataset.motion==='idle');
 assert.equal(await page.locator('#project-zoom').textContent(),priorProjectZoom);
 assert.equal(await anchor.getAttribute('data-entity-type'),'node');
 await layer('notes').click();await settle('notes');
 await page.emulateMedia({reducedMotion:'reduce'});
 await layer('companies').click();await settle('companies');
 assert.equal(await anchor.isVisible(),false);
 await layer('projects').click();await settle('projects');
 assert.equal(await anchor.getAttribute('data-motion'),'idle');
 await layer('notes').click();await settle('notes');
 assert.equal(await anchor.getAttribute('data-motion'),'idle');
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.selectOption('#atlas-context-scope','all');
 assert.equal(await page.locator('#history-scope').textContent(),'All history');
 assert.equal(await anchor.isVisible(),false);
 // Navigate using a real, painted context target, not a guessed coordinate.
 await page.locator('#atlas-navigation .nav-item').filter({hasText:'Engineering meeting'}).first().click();
 await atlasPoint(page,'notes',entry.id,entry.id);
 const contextHandle=await page.waitForFunction(({noteId,projectId})=>{
   const map=window.atlasProbeMap,canvas=document.querySelector('#canvas');
   if(map?.kind!=='notes'||map.motion.active||!map.gesturesEnabled())return null;
   const region=map.referenceRegions.find(r=>r.noteId===noteId&&r.ref.type==='project'&&r.ref.id===projectId);
   if(!region)return null;
   const box=region.box,rect=canvas.getBoundingClientRect();
   const x=rect.left+(box.left+box.right)/2*rect.width/canvas.clientWidth,y=rect.top+(box.top+box.bottom)/2*rect.height/canvas.clientHeight;
   return document.elementFromPoint(x,y)===canvas?{x,y}:null;
 },{noteId:entry.id,projectId:entry.references[1].id});
 const contextPoint=await contextHandle.jsonValue();await contextHandle.dispose();
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'history-linked-context.png')});
 await page.mouse.click(contextPoint.x,contextPoint.y);await settle('projects');
 await page.waitForFunction(id=>window.atlasFrame?.kind==='projects'&&window.atlasFrame.selected===id&&!window.atlasFrame.moving,entry.references[1].id);
 await layer('companies').click();await settle('companies');
 // R0 characterization: an in-flight shared snapshot must not overwrite
 // a newer dataset selection. Hold the real HTTP response, not a sleep.
 const racePage=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 racePage.on('pageerror',e=>{errors.push(e.message);console.error('Snapshot race error:',e.message);});
 let releaseSnapshot;
 const snapshotGate=new Promise(resolve=>{releaseSnapshot=resolve;});
 try{
  await racePage.goto(url);
  await racePage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('synced with CLI')&&document.querySelector('#counts').textContent.includes('total nodes'));
  // Preserve the actual UI selection while exercising the same revisioned API
  // used by CLI and the local editor. Capture older responses before releasing them.
  await racePage.fill('#search','Renamed in browser');
  await racePage.locator('#results button').first().click();
  await racePage.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Renamed in browser'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
  const holdRefresh=async()=>{
   let release,started;
   const gate=new Promise(resolve=>{release=resolve;});
   const captured=new Promise(resolve=>{started=resolve;});
   await racePage.route(url+'/api/organization',async route=>{
    const response=await route.fetch();
    started({snapshot:await response.json(),request:route.request()});
    await gate;
    await route.fulfill({response});
   },{times:1});
   await racePage.evaluate(()=>window.dispatchEvent(new Event('focus')));
   return {...await captured,release};
  };
  const deliverRefresh=async held=>{
   const received=racePage.waitForResponse(response=>response.request()===held.request);
   held.release();
   const response=await received;
   await response.finished();
   await racePage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  };
  const renameExternally=async name=>{
   const current=await (await racePage.request.get(url+'/api/organization')).json();
   const response=await racePage.request.post(url+'/api/organization/commands',{data:{revision:current.revision,command:{type:'rename',id:'browser-sync',name}}});
   assert.equal(response.status(),200);
   return response.json();
  };
  const old=await holdRefresh();
  try{
   assert.equal(old.snapshot.records.find(n=>n.id==='browser-sync').name,'Renamed in browser');
   await openQuick(racePage,'edit');
   await editorShell(racePage).locator('[name=entity-name]').fill('Browser race saved');
   const [raceSave]=await Promise.all([
    racePage.waitForResponse(response=>response.url()===url+'/api/organization/commands'&&response.request().method()==='POST'),
    editorShell(racePage).getByRole('button',{name:'Save name',exact:true}).click()
   ]);
   assert.ok(raceSave.ok(),await raceSave.text());
   await racePage.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Browser race saved'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
   const committed=await (await racePage.request.get(url+'/api/organization')).json();
   assert.ok(committed.revision>old.snapshot.revision);
   await deliverRefresh(old);
   assert.equal(await racePage.locator('#details h2').textContent(),'Browser race saved');
  }finally{old.release();}
  // A later poll carrying a newer server revision must also win against
  // an earlier in-flight poll; this is distinct from a local command response.
  const intermediate=await renameExternally('Browser race older');
  const earlier=await holdRefresh();
  try{
   assert.equal(earlier.snapshot.revision,intermediate.revision);
   assert.equal(earlier.snapshot.records.find(n=>n.id==='browser-sync').name,'Browser race older');
   const latest=await renameExternally('Renamed in browser');
   assert.ok(latest.revision>earlier.snapshot.revision);
   await racePage.evaluate(()=>window.dispatchEvent(new Event('focus')));
   await racePage.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Renamed in browser');
   await deliverRefresh(earlier);
   assert.equal(await racePage.locator('#details h2').textContent(),'Renamed in browser');
  }finally{earlier.release();}
  let snapshotStarted;
  const snapshotRequest=new Promise(resolve=>{snapshotStarted=resolve;});
  await racePage.route(url+'/api/organization',async route=>{
   const response=await route.fetch();
   snapshotStarted();
   await snapshotGate;
   await route.fulfill({response});
  },{times:1});
  await racePage.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await snapshotRequest;
  await racePage.locator('#workspace-menu summary').click();
  await racePage.selectOption('#dataset','small');
  await racePage.waitForFunction(()=>document.querySelector('#connection').textContent==='Read-only synthetic demo'&&document.querySelector('#counts').textContent.includes('1,097 total nodes'));
  const delivered=racePage.waitForResponse(response=>response.url()===url+'/api/organization'&&response.request().method()==='GET');
  releaseSnapshot();
  const response=await delivered;await response.finished();
  await racePage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await racePage.locator('#dataset').inputValue(),'small');
  assert.match(await racePage.locator('#counts').textContent(),/1,097 total nodes/);
  assert.equal(await racePage.locator('#connection').textContent(),'Read-only synthetic demo');
  // A refresh failure belongs to the dataset that started the request.
  // First establish the active-workspace failure behavior, then switch away
  // while a second failing response is held. Neither case changes data.
  const selectRaceDataset=async value=>{
   await racePage.locator('#workspace-menu summary').click();
   await racePage.selectOption('#dataset',value);
   await racePage.waitForFunction(value=>document.querySelector('#connection').textContent.includes(value==='shared'?'synced with CLI':'Read-only synthetic demo'),value);
  };
  const holdFailedRefresh=async()=>{
   let release,started;
   const gate=new Promise(resolve=>{release=resolve;});
   const captured=new Promise(resolve=>{started=resolve;});
   await racePage.route(url+'/api/organization',async route=>{
    started(route.request());
    await gate;
    await route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Test storage outage'})});
   },{times:1});
   await racePage.evaluate(()=>window.dispatchEvent(new Event('focus')));
   return {request:await captured,release};
  };
  await selectRaceDataset('shared');
  const activeFailure=await holdFailedRefresh();
  try{
   await deliverRefresh(activeFailure);
   await racePage.waitForFunction(()=>document.querySelector('#connection').textContent==='Workspace storage unavailable');
  }finally{activeFailure.release();}
  await selectRaceDataset('small');
  await selectRaceDataset('shared');
  const obsoleteFailure=await holdFailedRefresh();
  try{
   await selectRaceDataset('small');
   await deliverRefresh(obsoleteFailure);
   assert.equal(await racePage.locator('#dataset').inputValue(),'small');
   assert.match(await racePage.locator('#counts').textContent(),/1,097 total nodes/);
   assert.equal(await racePage.locator('#connection').textContent(),'Read-only synthetic demo','A failed refresh from an obsolete dataset must not change the active connection status');
  }finally{obsoleteFailure.release();}
 }finally{releaseSnapshot();await racePage.close();}
 const staticPage=await browser.newPage({viewport:{width:1440,height:900}});
 staticPage.on('pageerror',e=>{errors.push(e.message);console.error('Static browser error:',e.message);});
 await staticPage.route(url+'/',async route=>{
  const response=await route.fetch();
  await route.fulfill({response,body:(await response.text()).replace('<html lang="en">','<html lang="en" data-hosting="static">')});
 });
 await staticPage.goto(url+'/');
 await staticPage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Browser-local demo'));
 assert.equal(await staticPage.locator('#inspector-panel,#toggle-inspector').count(),0);
 await selectRoot(staticPage);
 await openQuick(staticPage,'add');
 await editorShell(staticPage).locator('[name=child-name]').fill('Static department');
 await editorShell(staticPage).getByRole('button',{name:'Add node',exact:true}).click();
 await staticPage.waitForFunction(()=>document.querySelector('#details h2').textContent==='Static department');
 await staticPage.reload();
 await staticPage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('Browser-local demo'));
 await staticPage.fill('#search','Static department');
 await staticPage.waitForFunction(()=>document.querySelector('#results').textContent.includes('Static department'));
 // Exercise real IndexedDB transactions across independent connections.
 const idb=await staticPage.evaluate(async()=>{
   const {BrowserWorkspace}=await import('/src/infrastructure/browser-workspace.js');
   const name='loomwork-test-'+crypto.randomUUID();
   // Simulate the original v1 database before opening the current adapter.
   const {initialWorkspace}=await import('/src/application/workspace-state.js');
   const {createDemo}=await import('/src/infrastructure/demo.js');
   const {workspaceRows}=await import('/src/infrastructure/workspace-rows.js');
   const v1=initialWorkspace(createDemo(2,2,3));
   await new Promise((resolve,reject)=>{
     const request=indexedDB.open(name,1);
     request.onupgradeneeded=()=>{
       const db=request.result,rows=workspaceRows(v1);
       for(const table of ['metadata','nodes','relationships','projects','work_items','dependencies']){
         const store=db.createObjectStore(table,{keyPath:'id'});
         for(const row of table==='metadata'?[{id:'workspace',revision:7}]:rows[table])store.put(row);
       }
     };
     request.onsuccess=()=>{request.result.close();resolve();};request.onerror=()=>reject(request.error);
   });
   const a=new BrowserWorkspace(indexedDB,name),b=new BrowserWorkspace(indexedDB,name);
   try{
     const initial=await a.snapshot();
     const commands=await Promise.allSettled([
       a.execute({type:'add',id:'left',name:'Left',parentId:'company'},initial.revision),
       b.execute({type:'add',id:'right',name:'Right',parentId:'company'},initial.revision)
     ]);
     const current=await b.snapshot();
     const project=await a.execute({type:'project-add',id:'build',title:'Build',ownerId:'company',participantIds:['d-0']},current.revision);
     const first=await b.execute({type:'work-add',id:'first',title:'First',projectId:'build',assigneeId:'company'},project.revision);
     const second=await a.execute({type:'work-add',id:'second',title:'Second',projectId:'build',assigneeId:'company'},first.revision);
     const linked=await b.execute({type:'dependency-add',id:'second',dependencyId:'first'},second.revision);
     const legacy=await a.execute({type:'history-add',id:'journal',title:'Meeting',timestamp:'2026-12-09T10:30:00Z',content:'Notes\nŻółć',references:[{type:'node',id:'d-0'},{type:'ticket',id:'second'}]},linked.revision);
     const document={version:1,blocks:[{type:'text',text:'Notes\n'},{type:'text',text:'Żółć'}]};
     const noted=await b.execute({type:'history-update',id:'journal',document},legacy.revision);
     let invalid=false;
     try{await a.execute({type:'dependency-add',id:'first',dependencyId:'second'},noted.revision);}catch(e){invalid=/cycle/i.test(e.message);}
     const after=await a.snapshot();
     await a.close();await b.close();
     const reopened=new BrowserWorkspace(indexedDB,name);
     const saved=await reopened.snapshot();await reopened.close();
     return {fulfilled:commands.filter(r=>r.status==='fulfilled').length,conflict:commands.some(r=>r.status==='rejected'&&/Revision conflict/.test(r.reason.message)),revision:current.revision,invalid,unchanged:JSON.stringify(after)===JSON.stringify(noted),reopened:JSON.stringify(saved)===JSON.stringify(noted),upgraded:initial.revision===7&&initial.records.length===19&&initial.history.length===0,history:saved.history[0].references.length,rich:JSON.stringify(saved.history[0].document)===JSON.stringify(document)&&saved.history[0].content===legacy.history[0].content,participants:saved.work.projects[0].participantIds};
   }finally{
     await a.close();await b.close();
     await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Test database remained open'));});
   }
 });
 assert.deepEqual(idb,{fulfilled:1,conflict:true,revision:8,invalid:true,unchanged:true,reopened:true,upgraded:true,history:2,rich:true,participants:['d-0']});
 // Reopen a genuine version-2 store and exercise screenshot byte isolation.
 const idbImages=await staticPage.evaluate(async()=>{
   const {BrowserWorkspace}=await import('/src/infrastructure/browser-workspace.js');
   const {initialWorkspace}=await import('/src/application/workspace-state.js');
   const {createDemo}=await import('/src/infrastructure/demo.js');
   const {workspaceRows}=await import('/src/infrastructure/workspace-rows.js');
   const name='loomwork-images-'+crypto.randomUUID(),baseline=initialWorkspace(createDemo(2,2,3));
   await new Promise((resolve,reject)=>{
     const req=indexedDB.open(name,2);
     req.onupgradeneeded=()=>{
       const rows={metadata:[{id:'workspace',revision:baseline.revision}],...workspaceRows(baseline)};
       for(const [table,records] of Object.entries(rows)){
         const store=req.result.createObjectStore(table,{keyPath:'id'});for(const row of records)store.put(row);
       }
     };
     req.onsuccess=()=>{req.result.close();resolve();};req.onerror=()=>reject(req.error);
   });
   const a=new BrowserWorkspace(indexedDB,name),b=new BrowserWorkspace(indexedDB,name);
   try{
     const before=await a.snapshot();
     const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC';
     const image={type:'image',id:'shot',mime:'image/png',width:1,height:1,byteLength:72,alt:'Synthetic'};
     const document={version:1,blocks:[{type:'text',text:'Before'},image,{type:'text',text:'After'}]};
     const command={type:'history-add',id:'image-note',title:'Image note',timestamp:'2026-12-10T10:00:00Z',document,attachments:[{id:'shot',data}],references:[{type:'node',id:'company'}]};
     let rejected=false;try{await a.execute({...command,attachments:[]},before.revision);}catch(e){rejected=/Missing image/.test(e.message);}
     const unchanged=JSON.stringify(await b.snapshot())===JSON.stringify(before);
     const saved=await a.execute(command,before.revision);
     await a.close();const payload=await b.getImage('image-note','shot');
     const same=payload.mime==='image/png'&&btoa(String.fromCharCode(...payload.bytes))===data;
     const decoded=await createImageBitmap(new Blob([payload.bytes],{type:payload.mime}));
     const raster=decoded.width===1&&decoded.height===1;decoded.close();
     const ownerScoped=await b.getImage('other','shot')===null;
     const reopened=JSON.stringify(await a.snapshot())===JSON.stringify(saved);
     const rawBlob=await new Promise((resolve,reject)=>{
       const req=indexedDB.open(name,4);
       req.onerror=()=>reject(req.error);
       req.onsuccess=()=>{
         const db=req.result,tx=db.transaction('note_images','readonly');
         const get=tx.objectStore('note_images').get(JSON.stringify(['image-note','shot']));
         get.onsuccess=()=>resolve(get.result.blob instanceof Blob);
         get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();tx.onabort=()=>db.close();
       };
     });
     const removed=await b.execute({type:'history-remove',id:'image-note'},saved.revision);
     const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(key=>[key,v[key]])):v);
     return {upgraded:canonical(before)===canonical(baseline),rejected,unchanged,same,raster,ownerScoped,reopened,rawBlob,
       snapshotOnly:!JSON.stringify(saved).includes(data)&&saved.history[0].content==='BeforeAfter',
       removed:removed.history.length===0&&await a.getImage('image-note','shot')===null};
   }finally{
     await a.close();await b.close();
     await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Image database remained open'));});
   }
 });
 assert.deepEqual(idbImages,{upgraded:true,rejected:true,unchanged:true,same:true,raster:true,ownerScoped:true,reopened:true,rawBlob:true,snapshotOnly:true,removed:true});
 // A real v3 database can contain reference-less notes and their image rows.
 const orphanMigration=await staticPage.evaluate(async()=>{
   const {BrowserWorkspace}=await import('/src/infrastructure/browser-workspace.js');
   const {initialWorkspace,executeWorkspace}=await import('/src/application/workspace-state.js');
   const {createDemo}=await import('/src/infrastructure/demo.js');
   const {workspaceRows}=await import('/src/infrastructure/workspace-rows.js');
   const name='loomwork-orphans-'+crypto.randomUUID(),timestamp='2026-12-10T10:00:00Z';
   const initial=initialWorkspace(createDemo(2,2,3));
   const baseline=executeWorkspace(initial,{type:'history-add',id:'keep',title:'Keep',timestamp,content:'Linked',references:[{type:'node',id:'company'}]},initial.revision);
   await new Promise((resolve,reject)=>{
     const req=indexedDB.open(name,3);
     req.onupgradeneeded=()=>{
       const rows={metadata:[{id:'workspace',revision:baseline.revision}],...workspaceRows(baseline),note_images:[{id:JSON.stringify(['orphan','shot']),entryId:'orphan',mime:'image/png',blob:new Blob([new Uint8Array([1])])}]};
       rows.history_entries.push({id:'orphan',title:'Orphan',timestamp,content:'Unlinked',kind:'note',document:null,position:1});
       for(const [table,records] of Object.entries(rows)){
         const store=req.result.createObjectStore(table,{keyPath:'id'});for(const row of records)store.put(row);
       }
     };
     req.onsuccess=()=>{req.result.close();resolve();};req.onerror=()=>reject(req.error);
   });
   const db=new BrowserWorkspace(indexedDB,name);
   try{
     const cleaned=await db.snapshot(),gone=await db.getImage('orphan','shot')===null;
     await db.close();
     const reopened=await db.snapshot();
     return {ids:cleaned.history.map(n=>n.id),revision:cleaned.revision,expected:baseline.revision+1,gone,reopened:JSON.stringify(reopened)===JSON.stringify(cleaned)};
   }finally{
     await db.close();
     await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Orphan database remained open'));});
   }
 });
 assert.deepEqual(orphanMigration,{ids:['keep'],revision:orphanMigration.expected,expected:orphanMigration.expected,gone:true,reopened:true});
 await staticPage.close();
 const mobile=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 mobile.on('pageerror',e=>errors.push(e.message));
 await mobile.goto(url+'/');await mobile.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 for(const width of [390,320]){
  await mobile.setViewportSize({width,height:844});
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),false);
  assert.equal(await mobile.locator('#inspector-panel,#toggle-inspector').count(),0);
  assert.ok((await mobile.locator('#canvas').boundingBox()).width>=width-2);
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-'+width+'.png')});
  await mobile.click('#toggle-navigation');
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),true);
  await mobile.keyboard.press('Escape');
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),false);
  assert.equal(await mobile.locator('#toggle-navigation').evaluate(el=>el===document.activeElement),true);
  // Search reveals the canvas and never opens an editor implicitly.
  await mobile.click('#toggle-navigation');
  await mobile.locator('#search').fill('Engineering');
  await mobile.locator('#results button').filter({hasText:'Engineering'}).first().click();
  assert.equal(await mobile.locator('#inspector-panel,#toggle-inspector').count(),0);
  assert.equal(await mobile.locator('#navigation-panel').isVisible(),false);
  // Spatial links must not create their own DOM overlays.
  assert.equal(await mobile.locator('.layer-portal').count(),0);
  const mobileToolbar=mobile.locator('#context-toolbar');
  await mobile.waitForFunction(()=>{const canvas=document.querySelector('#canvas');return canvas.dataset.cameraTransition==='idle'&&canvas.dataset.transition==='idle';});
  await mobileToolbar.waitFor({state:'hidden'});
  const mobileMenu=await openSelectedMenu(mobile);
  const bounds=await mobileMenu.boundingBox(),mapBounds=await mobile.locator('#canvas').boundingBox();
  assert.ok(bounds.x>=mapBounds.x&&bounds.x+bounds.width<=mapBounds.x+mapBounds.width);
  assert.ok(bounds.y>=mapBounds.y&&bounds.y+bounds.height<=mapBounds.y+mapBounds.height);
  for(const control of await mobileMenu.locator('button[data-action]').all()){
    const target=await control.boundingBox(),layout=await control.evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight}));
    // CSS transforms can introduce fractional coordinate rounding. Check the
    // actual layout target and allow only subpixel error in the rendered box.
    assert.ok(layout.width>=44&&layout.height>=44&&target.width>=43.95&&target.height>=43.95,JSON.stringify({viewport:width,target,layout}));
  }
  await verifyLabelExclusions(mobile);
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-context-toolbar-'+width+'.png')});
  await mobile.keyboard.press('Escape');
  await chooseAction(mobile,'explore');
  await mobile.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&getComputedStyle(document.querySelector('.context-focus-summary')).opacity==='1');
  const info=await mobileToolbar.boundingBox();
  assert.ok(Math.abs(info.x-mapBounds.x-8)<2&&Math.abs(info.width-mapBounds.width+16)<2,'Explore uses both mobile gutters');
  assert.equal(await mobile.locator('.atlas-rail').isVisible(),false);
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-explore-'+width+'.png')});
  await mobile.touchscreen.tap(mapBounds.x+24,mapBounds.y+72);
  await mobile.locator('.atlas-rail').waitFor({state:'visible'});
  await mobileToolbar.waitFor({state:'hidden'});
  const zoomBeforeEdit=await mobile.locator('#zoom').textContent();
  await chooseAction(mobile,'edit');
  assert.equal(await mobile.locator('#inspector-panel,#toggle-inspector').count(),0);
  await mobile.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
  assert.equal(await mobile.locator('#zoom').textContent(),zoomBeforeEdit);
  assert.equal(await mobileToolbar.locator('[name=entity-name]').evaluate(el=>el===document.activeElement),true);
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-context-editor-'+width+'.png')});
  await mobileToolbar.locator('[data-context-back]').click();
  await mobile.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
  assert.equal(await mobile.locator('#zoom').textContent(),zoomBeforeEdit);
  await mobile.evaluate(()=>{const input=document.querySelector('#view');input.value='folder';input.dispatchEvent(new Event('change'));});
  await mobile.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&!document.querySelector('#folder-table').hidden);
  assert.equal(await mobileToolbar.getAttribute('data-docked'),'true');
  await chooseAction(mobile,'edit');
  await mobile.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
  assert.equal(await mobileToolbar.locator('[name=entity-name]').evaluate(el=>el===document.activeElement),true);
  assert.equal(await mobileToolbar.getByText('Name',{exact:true}).isVisible(),true);
  assert.ok(await mobile.evaluate(()=>{
    const row=document.querySelector('.folder-row[aria-selected=true]')?.getBoundingClientRect(),scroll=document.querySelector('.folder-scroll').getBoundingClientRect(),shell=document.querySelector('#context-toolbar').getBoundingClientRect(),table=document.querySelector('#folder-table').getBoundingClientRect();
    return row&&row.top>=scroll.top-1&&row.bottom<=scroll.bottom+1&&shell.left>=table.left-1&&shell.right<=table.right+1&&shell.bottom<=table.bottom+1;
  }),'mobile Folder editor stays in table and preserves selected row');
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-folder-editor-'+width+'.png')});
  await mobile.keyboard.press('Escape');
  await mobile.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
  await mobile.evaluate(()=>{const input=document.querySelector('#view');input.value='radial';input.dispatchEvent(new Event('change'));});
  await mobile.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#folder-table').hidden);
  await chooseAction(mobile,'create-note');
  const mobileNote=mobile.locator('#editor-panel');
  await mobile.waitForFunction(()=>{const panel=document.querySelector('#editor-panel'),workspace=document.querySelector('#atlas-workspace');return workspace.dataset.editorOpen==='true'&&Math.abs(panel.getBoundingClientRect().height/workspace.clientHeight-.7)<.005;});
  assert.equal(await mobile.locator('#atlas-stage').getAttribute('data-layer'),'companies');
  assert.equal(await mobileNote.getAttribute('data-entity-id'),'d-0');
  assert.equal(await mobileNote.locator('.manuscript-form').count(),1);
   assert.equal(await mobileNote.locator('[name=history-content][contenteditable=true]').count(),1);
   assert.equal(await mobileNote.locator('textarea').count(),0);
 assert.equal(await mobileNote.locator('.manuscript-details').evaluate(el=>el.inert),true);
  const mobileSplit=await mobile.evaluate(()=>{const c=document.querySelector('#canvas').getBoundingClientRect(),p=document.querySelector('#editor-panel').getBoundingClientRect();return {gap:p.top-c.bottom,canvasWidth:c.width,paneWidth:p.width};});
  assert.ok(Math.abs(mobileSplit.gap)<2&&Math.abs(mobileSplit.canvasWidth-mobileSplit.paneWidth)<2,'mobile notepad is a non-overlapping vertical split');
  await mobileNote.getByRole('button',{name:'Back',exact:true}).click();
  await mobile.waitForFunction(()=>document.querySelector('#atlas-workspace').dataset.editorOpen==='false'&&document.querySelector('#editor-panel').getBoundingClientRect().height<1);
  await mobile.reload();
  await mobile.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 }
 // Exercise the real pointer adapter using CDP touch events (two-finger gesture).
 // Counts are populated synchronously during rebuild, whereas the zoom output
 // is published by drawNow on the next frame. Wait for a completed paint
 // after reload rather than comparing against the HTML's initial 100%.
 await mobile.waitForFunction(()=>{
  const canvas=document.querySelector('#canvas');
  return document.querySelector('#atlas-stage').dataset.layer==='companies'&&
   canvas.dataset.transition==='idle'&&canvas.dataset.cameraTransition==='idle'&&
   document.querySelector('#folder-table').hidden;
 });
 const pinchPainted=()=>mobile.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await pinchPainted();
 const cdp=await mobile.context().newCDPSession(mobile);
 try{
  const rect=await mobile.locator('#canvas').boundingBox(),cx=rect.x+rect.width/2,cy=rect.y+rect.height/2;
  const beforeZoom=parseFloat(await mobile.locator('#zoom').textContent());
  assert.ok(Number.isFinite(beforeZoom)&&beforeZoom>0&&beforeZoom<=300,'pinch baseline must allow a twofold zoom: '+beforeZoom);
  // Check that neither initial contact is intercepted by an overlay.
  const touchPoints=[{x:cx-30,y:cy,id:1},{x:cx+30,y:cy,id:2}];
  assert.ok(await mobile.evaluate(points=>points.every(p=>document.elementFromPoint(p.x,p.y)?.id==='canvas'),touchPoints),'pinch contacts must hit the Structure canvas');
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  const blank=await blankPoint(mobile,'#canvas'),menu=mobile.locator('#canvas-context-menu');
  const selection=await mobile.locator('#details h2').textContent();
  await touch('touchStart',[{...blank,id:1}]);
  await menu.waitFor({state:'visible'});
  await touch('touchEnd',[]);
  assert.equal(await menu.getByRole('button',{name:'Add root node',exact:true}).count(),1);
  assert.equal(await mobile.locator('#details h2').textContent(),selection);
  await mobile.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
  await touch('touchStart',touchPoints);
  await pinchPainted();
  await touch('touchMove',[{x:cx-60,y:cy,id:1},{x:cx+60,y:cy,id:2}]);
  await pinchPainted();
  await touch('touchEnd',[]);
  assert.equal(await menu.isVisible(),false);
  try{
   await mobile.waitForFunction(before=>parseFloat(document.querySelector('#zoom').textContent)>before*1.5,beforeZoom);
  }catch(error){
   const afterZoom=await mobile.locator('#zoom').textContent();
   throw new Error('Production pinch did not increase zoom: before='+beforeZoom+'%, after='+afterZoom,{cause:error});
  }
  assert.equal(await mobile.locator('#inspector-panel,#toggle-inspector').count(),0);
 }finally{await cdp.detach();await mobile.close();}
 // The removed collaboration chooser is covered at the application-query boundary.
 // Deselect without refitting or collapsing the graph. Use a separate page
 // so this does not change the selection baseline of earlier scenarios.
 const clearPage=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'reduce'});
 clearPage.on('pageerror',e=>errors.push(e.message));
 // A reduced-motion focus reaches idle synchronously, before the next
 // draw publishes the zoom readout. Sample after a complete paint instead.
 const painted=target=>target.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 async function blankPoint(target,selector){
  return target.locator(selector).evaluate(el=>{
   const rect=el.getBoundingClientRect(),ctx=el.getContext('2d'),dpr=el.width/el.clientWidth;
   const bg=getComputedStyle(document.documentElement).getPropertyValue('--surface-canvas').trim();
   const rgb=bg.match(/^#([0-9a-f]{6})$/i);
   if(!rgb)throw Error('Expected canvas color token: '+bg);
   const color=[0,2,4].map(i=>parseInt(rgb[1].slice(i,i+2),16));
   // Check a padded blank patch and actual DOM hit target, not a guessed
   // coordinate that might be a node, toolbar or portal.
   for(let y=42;y<el.clientHeight-42;y+=44)for(let x=42;x<el.clientWidth-42;x+=44){
    if(document.elementFromPoint(rect.left+x,rect.top+y)!==el)continue;
    const pixels=ctx.getImageData(Math.round((x-20)*dpr),Math.round((y-20)*dpr),Math.round(40*dpr),Math.round(40*dpr)).data;
    let blank=true;for(let i=0;i<pixels.length;i+=4)if(pixels[i]!==color[0]||pixels[i+1]!==color[1]||pixels[i+2]!==color[2]){blank=false;break;}
    if(blank)return {x:rect.left+x,y:rect.top+y};
   }
   throw Error('No empty canvas patch available: '+el.id);
  });
 }
 try{
  await clearPage.goto(url);
  await clearPage.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
  const searchStructure=async()=>{await clearPage.fill('#search','Engineering');await clearPage.locator('#results button').filter({hasText:'Engineering'}).first().click();await clearPage.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Engineering'&&document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');};
  await searchStructure();
  await painted(clearPage);
  const zoom=await clearPage.locator('#zoom').textContent(),counts=await clearPage.locator('#counts').textContent();
  let point=await blankPoint(clearPage,'#canvas');
  await clearPage.mouse.click(point.x,point.y);
  assert.equal(await clearPage.locator('#details h2').textContent(),'Structure');
  assert.equal(await clearPage.locator('#breadcrumbs [aria-current=location]').textContent(),'Structure');
  assert.equal(await clearPage.locator('#context-toolbar').getAttribute('data-visible'),'false');
  await painted(clearPage);
  assert.equal(await clearPage.locator('#zoom').textContent(),zoom);
  assert.equal(await clearPage.locator('#counts').textContent(),counts);
  await searchStructure();
  point=await blankPoint(clearPage,'#canvas');
  await clearPage.mouse.move(point.x,point.y);await clearPage.mouse.down();await clearPage.mouse.move(point.x+40,point.y+15);await clearPage.mouse.up();
  assert.equal(await clearPage.locator('#details h2').textContent(),'Engineering');
  await openQuick(clearPage,'edit');
  await editorShell(clearPage).locator('[name=entity-name]').fill('Unsaved deselection draft');
  await clearPage.locator('#canvas').focus();
  clearPage.once('dialog',dialog=>dialog.dismiss());
  await clearPage.keyboard.press('Escape');
  assert.equal(await editorShell(clearPage).locator('[name=entity-name]').inputValue(),'Unsaved deselection draft');
  clearPage.once('dialog',dialog=>dialog.accept());
  await clearPage.keyboard.press('Escape');
  await waitEditorClosed(clearPage);
  assert.equal(await clearPage.locator('#details h2').textContent(),'Engineering');
  await clearPage.locator('#canvas').focus();await clearPage.keyboard.press('Escape');
  assert.equal(await clearPage.locator('#details h2').textContent(),'Structure');
  await clearPage.locator('[data-layer-target=projects]').click();
  await clearPage.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer==='projects');
  assert.equal(await clearPage.locator('#project-scope').textContent(),'All projects');
  await clearPage.locator('#atlas-navigation .nav-item').first().click();
  await clearPage.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle');
  await painted(clearPage);
  const projectZoom=await clearPage.locator('#project-zoom').textContent();
  point=await blankPoint(clearPage,'#canvas');await clearPage.mouse.click(point.x,point.y);
  assert.equal(await clearPage.locator('#atlas-details h2').textContent(),'Projects');
  await painted(clearPage);
  assert.equal(await clearPage.locator('#project-zoom').textContent(),projectZoom);
  assert.equal(await clearPage.locator('#project-scope').textContent(),'All projects');
  await clearPage.locator('[data-layer-target=notes]').click();
  await clearPage.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer==='notes');
  await clearPage.locator('#atlas-navigation .nav-item').first().click();
  await clearPage.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle');
  await painted(clearPage);
  const historyZoom=await clearPage.locator('#history-zoom').textContent(),historyScope=await clearPage.locator('#history-scope').textContent();
  await clearPage.locator('#canvas').focus();await clearPage.keyboard.press('Escape');
  assert.equal(await clearPage.locator('#atlas-details h2').textContent(),'History');
  await painted(clearPage);
  assert.equal(await clearPage.locator('#history-zoom').textContent(),historyZoom);
  assert.equal(await clearPage.locator('#history-scope').textContent(),historyScope);
  await clearPage.locator('[data-layer-target=companies]').click();
  await clearPage.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer==='companies');
  await searchStructure();
  await clearPage.evaluate(()=>{const v=document.querySelector('#view');v.value='folder';v.dispatchEvent(new Event('change'));});
  await clearPage.locator('#folder-table').waitFor({state:'visible'});
  await clearPage.locator('#folder-grid').focus();await clearPage.keyboard.press('Escape');
  assert.equal(await clearPage.locator('.folder-row[aria-selected=true]').count(),0);
  assert.equal(await clearPage.locator('#details h2').textContent(),'Structure');
 }finally{await clearPage.close();}
 const touchClear=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,reducedMotion:'reduce',hasTouch:true,isMobile:true});
 touchClear.on('pageerror',e=>errors.push(e.message));
 try{
  await touchClear.goto(url);await touchClear.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
  await touchClear.click('#toggle-navigation');await touchClear.fill('#search','Engineering');
  await touchClear.locator('#results button').filter({hasText:'Engineering'}).first().click();
  await touchClear.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Engineering'&&document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
  await painted(touchClear);
  const zoom=await touchClear.locator('#zoom').textContent(),point=await blankPoint(touchClear,'#canvas');
  await touchClear.touchscreen.tap(point.x,point.y);
  assert.equal(await touchClear.locator('#details h2').textContent(),'Structure');
  await painted(touchClear);
  assert.equal(await touchClear.locator('#zoom').textContent(),zoom);
 }finally{await touchClear.close();}
 // Exercise HTTP and CLI after visual scenarios, keeping their fixtures unchanged.
 {
 const imageClient=new OrganizationClient(url);
 const attachmentData='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC';
 const screenshot={type:'image',id:'shot',mime:'image/png',width:1,height:1,byteLength:72,alt:'Synthetic'};
 const imageDocument={version:1,blocks:[{type:'text',text:'Before'},screenshot,{type:'text',text:'After'}]};
 const file=join(dir,'attachments.json'),output=join(dir,'screenshot.png');
 await writeFile(file,JSON.stringify([{id:'shot',data:attachmentData}]));
 const runCli=async(args)=>{
   const child=spawn(process.execPath,['scripts/cli.mjs','--url',url,...args],{stdio:['ignore','pipe','pipe']});
   let out='',err='';child.stdout.on('data',data=>{out+=data;});child.stderr.on('data',data=>{err+=data;});
   const [code]=await once(child,'close');assert.equal(code,0,err);return JSON.parse(out);
 };
 const created=await runCli(['history-add','--id','http-image-note','--title','Screenshot fixture','--document',JSON.stringify(imageDocument),'--attachments-file',file,'--references',JSON.stringify([{type:'node',id:'company'}])]);
 const snapshot=await imageClient.snapshot();
 assert.deepEqual(snapshot.history.find(n=>n.id==='http-image-note').document,imageDocument);
 assert.ok(!JSON.stringify(snapshot).includes(attachmentData));
 assert.equal(created.historyEntry.content,'BeforeAfter');
 const response=await fetch(url+'/api/organization/image?note=http-image-note&image=shot');
 assert.equal(response.status,200);assert.equal(response.headers.get('content-type'),'image/png');
 assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('x-content-type-options'),'nosniff');
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),Buffer.from(attachmentData,'base64'));
 assert.equal(await imageClient.getImage('wrong-owner','shot'),null);
 const downloaded=await runCli(['history-image','--id','http-image-note','--image','shot','--output',output]);
 assert.equal(downloaded.byteLength,72);assert.deepEqual(await readFile(output),Buffer.from(attachmentData,'base64'));
 const htmlPath=join(dir,'portable-note.html'),jsonPath=join(dir,'portable-note.json');
 const htmlExport=await runCli(['history-export','--id','http-image-note','--format','html','--output',htmlPath]);
 assert.equal(htmlExport.mime,'text/html');
 assert.ok((await readFile(htmlPath,'utf8')).includes('data:image/png;base64,'+attachmentData));
 const jsonExport=await runCli(['history-export','--id','http-image-note','--format','json','--output',jsonPath]);
 assert.equal(jsonExport.mime,'application/json');
 const portable=JSON.parse(await readFile(jsonPath,'utf8'));
 assert.deepEqual(portable.note,snapshot.history.find(n=>n.id==='http-image-note'));
 assert.deepEqual(portable.attachments,[{id:'shot',data:attachmentData}]);
 await imageClient.execute({type:'history-remove',id:'http-image-note'},snapshot.revision);
 assert.equal(await imageClient.getImage('http-image-note','shot'),null);
 }
 await verifyInlineScreenshotNotes(browser,url,chooseAction);
 // Disposable fixture: exercise the native confirmation on every deletion
 // action without altering the data used by the earlier benchmark scenarios.
 const deletionClient=new OrganizationClient(url);
 for(const command of [
  {type:'add',id:'delete-fixture-node',parentId:null,name:'Deletion fixture root'},
  {type:'project-add',id:'delete-fixture-project',title:'Deletion fixture project',ownerId:'delete-fixture-node'},
  {type:'work-add',id:'delete-fixture-task',title:'Deletion fixture task',projectId:'delete-fixture-project',assigneeId:'delete-fixture-node'},
  {type:'history-add',id:'delete-fixture-note',title:'Deletion fixture note',content:'Fixture',kind:'note',timestamp:'2026-12-10T12:00:00Z',references:[{type:'node',id:'delete-fixture-node'}]}
 ])await deletionClient.execute(command,(await deletionClient.snapshot()).revision);
 const deletionPage=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 deletionPage.on('pageerror',e=>errors.push(e.message));
 try{
  await deletionPage.goto(url);
  await deletionPage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('synced with CLI')&&document.querySelector('#counts').textContent.includes('total nodes'));
  await installAtlasProbe(deletionPage);
  const go=async kind=>{
   await deletionPage.locator('[data-layer-target="'+kind+'"]').click();
   await deletionPage.waitForFunction(kind=>document.querySelector('#atlas-stage').dataset.layer===kind,kind);
   await deletionPage.waitForFunction(()=>document.querySelector('#canvas').dataset.layerTransition!=='running');
   if(kind!=='companies')await deletionPage.selectOption('#atlas-context-scope','all');
  };
  const openSelected=async title=>{
   await deletionPage.locator('#atlas-navigation input[type=search]').fill(title);
   await deletionPage.locator('#atlas-navigation .nav-item').filter({hasText:title}).first().click();
   await deletionPage.waitForFunction(title=>document.querySelector('#atlas-details h2')?.textContent===title,title);
   await deletionPage.waitForFunction(()=>window.atlasFrame&&!window.atlasFrame.moving);
   await deletionPage.locator('#canvas').focus();
   await deletionPage.keyboard.press('Shift+F10');
  };
  const confirm=async (label,type,id,reopen)=>{
   const menu=deletionPage.locator('#canvas-context-menu');
   const old=(await deletionClient.snapshot()).revision;
   deletionPage.once('dialog',async d=>{assert.equal(d.type(),'confirm');assert.match(d.message(),/Permanently delete/);await d.dismiss();});
   await menu.getByRole('button',{name:label,exact:true}).click();
   assert.equal((await deletionClient.snapshot()).revision,old);
   await reopen();
   const result=deletionPage.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/api/organization/commands')&&r.request().postDataJSON().command.type===type);
   deletionPage.once('dialog',d=>d.accept());
   await menu.getByRole('button',{name:label,exact:true}).click();
   const response=await result;assert.ok(response.ok(),await response.text());
   const saved=await response.json();
   assert.equal(saved.revision,old+1);
   assert.ok(![...saved.records,...saved.work.projects,...saved.work.items,...saved.history].some(n=>n.id===id));
   await deletionPage.waitForFunction(()=>document.querySelector('#workspace-action-status').textContent==='Changes saved');
  };
  await go('notes');
  await openSelected('Deletion fixture note');
  await confirm('Delete note','history-remove','delete-fixture-note',()=>openSelected('Deletion fixture note'));
  await go('projects');
  await openSelected('Deletion fixture task');
  await confirm('Delete task','work-remove','delete-fixture-task',()=>openSelected('Deletion fixture task'));
  await openSelected('Deletion fixture project');
  await confirm('Delete project','project-remove','delete-fixture-project',()=>openSelected('Deletion fixture project'));
  await go('companies');
  await deletionPage.evaluate(()=>{const input=document.querySelector('#view');input.value='folder';input.dispatchEvent(new Event('change'));});
  await deletionPage.locator('#folder-table').waitFor({state:'visible'});
  await deletionPage.fill('#search','Deletion fixture root');
  await deletionPage.locator('#results button').filter({hasText:'Deletion fixture root'}).first().click();
  const openNode=()=>deletionPage.locator('.folder-row[data-entity-id="delete-fixture-node"]').click({button:'right'});
  await openNode();
  await confirm('Delete node','node-remove','delete-fixture-node',openNode);
 }finally{await deletionPage.close();}
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browser:browser.version(),cpu:cpus()[0]?.model,viewport:'1440x900',headless:true,metrics},null,2));
}finally{
 if(browser)await browser.close();
 if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
 await rm(dir,{recursive:true,force:true});
}
