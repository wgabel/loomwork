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
import {focusCamera} from '../src/canvas/atlas-focus.js';
import {Camera} from '../src/canvas/camera.js';
import {fixture as islandFixture,sceneFor as islandSceneFor} from '../src/layout-lab/fixtures.js';
import {createStructuralIslandPlan} from '../src/canvas/island-placement.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {LayoutPreferences} from '../src/application/layout-preferences.js';
import {layoutStorageKey} from '../src/infrastructure/layout-storage.js';

async function installStructureProbe(page){
 await page.evaluate(async()=>{
  if(window.forceProbeInstalled)return;
  const {CanvasRenderer}=await import('/src/canvas/renderer.js'),draw=CanvasRenderer.prototype.draw;
  CanvasRenderer.prototype.draw=function(scene,index,camera,...args){
   window.forceFrame={nodes:scene.nodes.map(n=>({id:n.id,x:n.x,y:n.y,pinned:Boolean(n.pinned),opacity:n.opacity??1})),camera:{x:camera.x,y:camera.y,scale:camera.scale}};
   return draw.call(this,scene,index,camera,...args);
  };
  window.forceProbeInstalled=true;
 });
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
 // The public preview exercises direct manipulation, not comparison controls.
 // Use the actual shared renderer input to locate nodes for real pointer gestures.
 for(const mobile of [false,true]){
  const lab=await browser.newPage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  const errors=[];lab.on('pageerror',e=>errors.push(e.message));
  try{
   await lab.goto(url+'/src/layout-lab/index.html');
   assert.equal(await lab.locator('select').count(),0);
   await lab.evaluate(async()=>{
    const {CanvasRenderer}=await import('/src/canvas/renderer.js');
    const original=CanvasRenderer.prototype.draw;
    CanvasRenderer.prototype.draw=function(scene,index,camera,...args){
     window.previewFrame={nodes:scene.nodes.filter(n=>(n.opacity??1)>0).map(n=>({id:n.id,x:n.x,y:n.y,pinned:Boolean(n.pinned),detached:Boolean(n.detached)})),
      camera:{x:camera.x,y:camera.y,scale:camera.scale}};
     return original.call(this,scene,index,camera,...args);
    };
   });
   const idle=()=>lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   const frame=()=>lab.evaluate(()=>window.previewFrame);
   const fitPreview=async()=>{await lab.locator('#fit').click();await lab.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));};
   await fitPreview();await idle();
   await lab.waitForFunction(()=>window.previewFrame?.nodes.length===9);
   const before=await frame(),box=await lab.locator('#lab-canvas').boundingBox();
   const screen=(p,c)=>({x:box.x+c.x+p.x*c.scale,y:box.y+c.y+p.y*c.scale});
   const start=screen(before.nodes.find(n=>n.id==='root-leaf-0'),before.camera);
   const end=screen({x:-30,y:-240},before.camera);
   if(mobile){
    const cdp=await lab.context().newCDPSession(lab);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...start,id:0}]});
    await lab.waitForTimeout(430);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...end,id:0}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await cdp.detach();
   }else{
    await lab.mouse.move(start.x,start.y);await lab.mouse.down();
    await lab.mouse.move(end.x,end.y);await lab.mouse.up();
   }
   await idle();
   await lab.waitForFunction(()=>window.previewFrame?.nodes.some(n=>n.id==='root-leaf-0'&&n.pinned&&n.detached));
   const dragged=await frame(),pin=dragged.nodes.find(n=>n.id==='root-leaf-0');
   assert.ok(Math.hypot(pin.x+30,pin.y+240)<2,'drag must reach the requested world position');
   for(const n of before.nodes.filter(n=>n.id!==pin.id)){
    const after=dragged.nodes.find(a=>a.id===n.id);
    assert.ok(Math.hypot(after.x-n.x,after.y-n.y)<1e-6,'unrelated node moved during drag');
   }
   async function toggle(id,count){
    await fitPreview();
    const f=await frame(),p=screen(f.nodes.find(n=>n.id===id),f.camera);
    if(mobile){await lab.touchscreen.tap(p.x,p.y);await lab.locator('#disclose').tap();}
    else await lab.mouse.dblclick(p.x,p.y);
    await idle();await lab.waitForFunction(count=>window.previewFrame?.nodes.length===count,count);
    assert.equal(await lab.locator('#lab-status').textContent(),'');
   }
   await toggle('parent',12);
   await toggle('child-1',14);
   await toggle('root',2);
   await toggle('root',14);
   const reopened=(await frame()).nodes.find(n=>n.id===pin.id);
   assert.ok(reopened.pinned&&reopened.detached);
   assert.ok(Math.hypot(reopened.x-pin.x,reopened.y-pin.y)<1e-6,'reopened pin drifted');
   await lab.locator('#reset').click();await idle();
   await lab.waitForFunction(()=>window.previewFrame?.nodes.length===9);
   assert.equal((await frame()).nodes.find(n=>n.id===pin.id).pinned,false);
   // Normal motion: move a branch into another reservation and keep the
   // pointer down. Inspect renderer input BEFORE release, not just endpoint.
   await lab.emulateMedia({reducedMotion:'no-preference'});
   const contactStart=await frame();
   const a=contactStart.nodes.find(n=>n.id==='parent'),b=contactStart.nodes.find(n=>n.id==='neighbor');
   const distance=Math.hypot(a.x-b.x,a.y-b.y);
   const wanted={x:b.x+(a.x-b.x)/distance*16,y:b.y+(a.y-b.y)/distance*16};
   const from=screen(a,contactStart.camera),to=screen(wanted,contactStart.camera);
   let cdp;
   if(mobile){
    cdp=await lab.context().newCDPSession(lab);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...from,id:0}]});
    await lab.waitForTimeout(430);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...to,id:0}]});
   }else{
    await lab.mouse.move(from.x,from.y);await lab.mouse.down();await lab.mouse.move(to.x,to.y);
   }
   await lab.waitForFunction(({x,y})=>{
    const n=window.previewFrame?.nodes.find(n=>n.id==='neighbor');
    return n&&Math.hypot(n.x-x,n.y-y)>1;
   },{x:b.x,y:b.y});
   const held=await frame(),heldParent=held.nodes.find(n=>n.id==='parent');
   assert.ok(Math.hypot(heldParent.x-wanted.x,heldParent.y-wanted.y)<2,'dragged anchor follows pointer while neighbor moves');
   const remote=contactStart.nodes.find(n=>n.id==='distant'),heldRemote=held.nodes.find(n=>n.id==='distant');
   assert.ok(Math.hypot(heldRemote.x-remote.x,heldRemote.y-remote.y)<1e-6,'unaffected remote island moved');
   if(mobile){await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
   else await lab.mouse.up();
   await idle();
   assert.deepEqual(errors,[]);
  }finally{await lab.close();}
 }
 // The historical comparison controls exist only in CI. The actual
 // laboratory is now the one direct-manipulation preview.
 const solverFixturePage=async options=>{
  const page=await browser.newPage(options);
  await page.route('**/scripts/browser-fixtures/layout-lab.*',route=>{
   const name=new URL(route.request().url()).pathname.split('/').at(-1);
   const mime={'layout-lab.html':'text/html','layout-lab.js':'text/javascript','layout-lab.css':'text/css'}[name];
   return mime?route.fulfill({path:'scripts/browser-fixtures/'+name,contentType:mime}):route.abort();
  });
  return page;
 };
 // Isolated layout lab: exercise actual controls at desktop and touch sizes.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:mobile?2.625:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  const labErrors=[];lab.on('pageerror',e=>labErrors.push(e.message));
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   for(const [scenario,moved] of [['free',0],['collision',2],['pinned',null],['dense',null],['nested',null],['islands',3],['1000',0],['10000',0]]){
    await lab.selectOption('#scenario',scenario);
    const control=lab.locator('#disclose');
    if(mobile)await control.tap();else await control.click();
    assert.equal(await control.textContent(),'Collapse');
    assert.equal(await lab.locator('#conflicts').textContent(),'0',scenario);
    if(moved!==null)assert.equal(Number(await lab.locator('#moved').textContent()),moved,scenario);
    if(process.env.LOOMWORK_SCREENSHOTS&&['free','collision','pinned','dense'].includes(scenario)){
     await mkdir(process.env.LOOMWORK_SCREENSHOTS,{recursive:true});
     await lab.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
     await lab.screenshot({path:join(process.env.LOOMWORK_SCREENSHOTS,'layout-lab-'+scenario+(mobile?'-mobile':'-desktop')+'.png')});
    }
    if(mobile)await control.tap();else await control.click();
    assert.equal(await lab.locator('#moved').textContent(),'0');
   }
   assert.deepEqual(labErrors,[]);
  }finally{await lab.close();}
 }
 // Territory-only collision: the three existing family markers must
 // translate together, including intermediate actual Canvas2D frames.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   await lab.selectOption('#scenario','islands');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.selectOption('#motion-strategy','endpoint-pd');
   await lab.evaluate(async()=>{
    const {CanvasRenderer}=await import('/src/canvas/renderer.js');
    const original=CanvasRenderer.prototype.draw,ctx=document.querySelector('#lab-canvas').getContext('2d');
    window.islandFrames=[];
    CanvasRenderer.prototype.draw=function(scene,index,camera,...args){
     const points={},arc=ctx.arc,transform=ctx.setTransform,ids=['parent','neighbor','neighbor-child','neighbor-child-2','child-1'];
     let transforms=0;
     ctx.setTransform=function(...values){transforms++;return transform.apply(this,values);};
     ctx.arc=function(x,y,r,...rest){
      if(transforms===2)for(const id of ids){
       const n=scene.byId.get(id);
       if(n&&Math.abs(n.x-x)<1e-7&&Math.abs(n.y-y)<1e-7)points[id]=[x,y];
      }
      return arc.call(this,x,y,r,...rest);
     };
     try{return original.call(this,scene,index,camera,...args);}
     finally{ctx.arc=arc;ctx.setTransform=transform;window.islandFrames.push({points,scale:camera.scale});}
    };
   });
   const control=lab.locator('#disclose');if(mobile)await control.tap();else await control.click();
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   assert.equal(await lab.locator('#conflicts').textContent(),'0');
   assert.equal(await lab.locator('#moved').textContent(),'3');
   const frames=await lab.evaluate(()=>window.islandFrames.filter(f=>f.points.neighbor&&f.points['neighbor-child']&&f.points['neighbor-child-2']));
   assert.ok(frames.length>4,'must paint family markers throughout the translation');
   const end=frames.at(-1).points.neighbor;
   assert.ok(Math.hypot(end[0]-120,end[1])>1);
   assert.ok(frames.some(f=>Math.hypot(f.points.neighbor[0]-120,f.points.neighbor[1])>1&&Math.hypot(f.points.neighbor[0]-end[0],f.points.neighbor[1]-end[1])>1));
   for(let i=0;i<frames.length;i++){
    const {points:p,scale}=frames[i],b=p.neighbor,c=p['neighbor-child'],d=p['neighbor-child-2'];
    assert.ok(Math.abs(c[0]-b[0])<1e-6&&Math.abs(c[1]-b[1]+65)<1e-6);
    assert.ok(Math.abs(d[0]-b[0])<1e-6&&Math.abs(d[1]-b[1]-65)<1e-6);
    if(i){const prev=frames[i-1].points.neighbor;assert.ok(Math.hypot(b[0]-prev[0],b[1]-prev[1])*scale<=12.01);}
    if(p.parent)assert.ok(Math.hypot(...p.parent)<1e-6);
   }
   if(process.env.LOOMWORK_SCREENSHOTS)await lab.screenshot({path:join(process.env.LOOMWORK_SCREENSHOTS,'sibling-islands-'+(mobile?'mobile':'desktop')+'.png')});
  }finally{await lab.close();}
 }
 // Normal motion must actually paint intermediate marker positions on desktop and touch.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   await lab.selectOption('#scenario','collision');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.evaluate(()=>{
    const canvas=document.querySelector('#lab-canvas'),ctx=canvas.getContext('2d'),arc=ctx.arc;
    window.neighborSamples=[];
    ctx.arc=function(x,y,r,...rest){
     if(Math.abs(r-12)<1e-5&&x>=0&&x<200&&Math.abs(y)<200)window.neighborSamples.push([x,y]);
     return arc.call(this,x,y,r,...rest);
    };
   });
   const control=lab.locator('#disclose');
   if(mobile)await control.tap();else await control.click();
   await lab.waitForFunction(()=>window.neighborSamples.some(([x,y])=>Math.hypot(x-64,y)>1));
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   const points=await lab.evaluate(()=>window.neighborSamples);
   const end=points.at(-1),distance=Math.hypot(end[0]-64,end[1]);
   assert.ok(distance>1,'obstructing marker must move');
   assert.ok(points.some(([x,y])=>Math.hypot(x-64,y)>1&&Math.hypot(x-end[0],y-end[1])>1),'normal motion must paint intermediate positions');
   if(process.env.LOOMWORK_SCREENSHOTS)await lab.screenshot({path:join(process.env.LOOMWORK_SCREENSHOTS,'layout-lab-motion-'+(mobile?'mobile':'desktop')+'.png')});
  }finally{await lab.close();}
 }
 // Stall-safe endpoint and live PD: sample actual marker draw positions at fixed camera.
 for(const strategy of ['endpoint-pd','live-pd'])for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  const labErrors=[];lab.on('pageerror',e=>labErrors.push(e.message));
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   await lab.selectOption('#scenario','collision');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.selectOption('#motion-strategy',strategy);
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.evaluate(()=>{
    const canvas=document.querySelector('#lab-canvas'),ctx=canvas.getContext('2d'),arc=ctx.arc;
    window.pdSamples=[];window.pdStalled=false;
    ctx.arc=function(x,y,r,...rest){
     if(Math.abs(r-12)<1e-5&&x>=0&&x<200&&Math.abs(y)<200){
      const m=this.getTransform();window.pdSamples.push([m.a*x+m.e,m.d*y+m.f]);
      if(!window.pdStalled&&Math.hypot(x-64,y)>1){
       window.pdStalled=true;const stop=performance.now()+500;while(performance.now()<stop){}
      }
     }
     return arc.call(this,x,y,r,...rest);
    };
   });
   const control=lab.locator('#disclose');if(mobile)await control.tap();else await control.click();
   await lab.waitForFunction(()=>window.pdStalled&&document.querySelector('#lab-canvas').dataset.transition==='idle');
   const points=await lab.evaluate(()=>window.pdSamples);
   assert.ok(points.length>4,'PD must paint intermediate frames');
   assert.ok(Math.hypot(points.at(-1)[0]-points[0][0],points.at(-1)[1]-points[0][1])>1,'obstructing marker must move');
   for(let i=1;i<points.length;i++)assert.ok(Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])<=12.01,'post-stall marker jump');
   assert.ok(parseFloat(await lab.locator('#motion-time').textContent())>400,'excess time must be discarded');
   assert.ok(Number(await lab.locator('#motion-steps').textContent())<=2);
   if(strategy==='live-pd'){
    assert.equal(await lab.locator('#solver-state').textContent(),'settled');
    assert.equal(await lab.locator('#conflicts').textContent(),'0');
    // Interrupt successive reversals while their exiting markers are
    // still visible. The final semantic intent is collapsed.
    await lab.evaluate(async()=>{
     const control=document.querySelector('#disclose');
     for(let i=0;i<5;i++){
      control.click();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
     }
    });
    await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
    assert.equal(await control.textContent(),'Expand');
    assert.equal(await lab.locator('#visible').textContent(),'5');
   }
   if(process.env.LOOMWORK_SCREENSHOTS)await lab.screenshot({path:join(process.env.LOOMWORK_SCREENSHOTS,'layout-lab-'+strategy+'-'+(mobile?'mobile':'desktop')+'.png')});
   assert.deepEqual(labErrors,[]);
  }finally{await lab.close();}
 }
 // Structural dense island layout: sample actual world-space canvas markers
 // after reset and after expansion. Parent/child envelopes must be
 // disjoint even though the graph still connects their anchors.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  const labErrors=[];lab.on('pageerror',e=>labErrors.push(e.message));
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   await lab.selectOption('#motion-strategy','island-force');
   await lab.selectOption('#scenario','dense');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.evaluate(()=>{
    const canvas=document.querySelector('#lab-canvas'),ctx=canvas.getContext('2d'),arc=ctx.arc,fill=ctx.fillRect;
    window.strictMarkers=[];
    ctx.fillRect=function(x,y,w,h){
     if(x===0&&y===0&&w===canvas.clientWidth&&h===canvas.clientHeight)window.strictMarkers=[];
     return fill.call(this,x,y,w,h);
    };
    ctx.arc=function(x,y,r,...rest){
     const m=this.getTransform();
     if((m.e!==0||m.f!==0)&&[10,12,18,20].some(n=>Math.abs(r-n)<1e-5))window.strictMarkers.push({x,y,r});
     return arc.call(this,x,y,r,...rest);
    };
   });
   await lab.locator('#reset').click();
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle'&&window.strictMarkers.length>=8);
   const get=()=>lab.evaluate(()=>window.strictMarkers);
   const closed=await get();
   const assertIslands=(markers,count)=>{
    const r=markers.find(n=>Math.abs(n.r-20)<1e-5),p=markers.find(n=>Math.abs(n.r-18)<1e-5);
    assert.ok(r&&p);
    const leaves=markers.filter(n=>Math.abs(n.r-12)<1e-5),kids=markers.filter(n=>Math.abs(n.r-10)<1e-5);
    assert.equal(leaves.length,6);assert.equal(kids.length,count);
    // Dense fixture's six root leaves are compact and symmetric.
    const disk=(anchor,children)=>{
     const all=[anchor,...children],mean={x:all.reduce((s,n)=>s+n.x,0)/all.length,y:all.reduce((s,n)=>s+n.y,0)/all.length};
     const at=center=>({...center,r:Math.max(...all.map(n=>Math.hypot(n.x-center.x,n.y-center.y)+n.r))});
     const a=at(anchor),b=at(mean);return a.r<=b.r?a:b;
    };
    const a=disk(r,leaves),b=disk(p,kids);
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-4>=a.r+b.r+16,'parent and branch reservation overlap');
    const offsets=leaves.map(n=>[n.x-r.x,n.y-r.y]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    return {r,offsets};
   };
   const before=assertIslands(closed,0);
   const control=lab.locator('#disclose');if(mobile)await control.tap();else await control.click();
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   assert.equal(await lab.locator('#solver-state').textContent(),'settled');
   const after=assertIslands(await get(),3);
   for(const a of before.offsets)assert.ok(after.offsets.some(b=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5),'root leaf island split during expansion');
   assert.ok(Math.hypot(after.r.x-before.r.x,after.r.y-before.r.y)<1e-5,'preallocated island should not move');
   assert.equal(await lab.locator('#moved').textContent(),'0');
   assert.deepEqual(labErrors,[]);
  }finally{await lab.close();}
 }
 // Nested branches use their preallocated independent slots from the
 // initial frame. Compare actual marker centers with the measured plan.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  const labErrors=[];lab.on('pageerror',e=>labErrors.push(e.message));
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   await lab.selectOption('#motion-strategy','island-force');
   await lab.selectOption('#scenario','nested');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   const f=islandFixture('nested',{island:true}),plan=createStructuralIslandPlan(islandSceneFor(f,true)).plan;
   const ids=new Set(f.records.map(n=>n.id));
   const expected={closed:plan.scene.nodes.filter(n=>ids.has(n.id)&&n.id!=='distant'),open:plan.scene.nodes.filter(n=>n.id!=='distant')};
   await lab.evaluate(()=>{
    const canvas=document.querySelector('#lab-canvas'),ctx=canvas.getContext('2d'),arc=ctx.arc,fill=ctx.fillRect;
    window.nestedMarkers=[];window.nestedFrames=[];window.nestedStalled=false;window.captureNested=false;
    ctx.fillRect=function(x,y,w,h){
     if(x===0&&y===0&&w===canvas.clientWidth&&h===canvas.clientHeight){
      if(window.captureNested&&window.nestedMarkers.length)window.nestedFrames.push(window.nestedMarkers);
      window.nestedMarkers=[];
     }
     return fill.call(this,x,y,w,h);
    };
    ctx.arc=function(x,y,r,...rest){
     const m=this.getTransform();
     if(m.e!==0||m.f!==0){
      window.nestedMarkers.push({x,y,r});
      if(window.captureNested&&!window.nestedStalled&&r>2&&r<7){
       window.nestedStalled=true;const stop=performance.now()+500;while(performance.now()<stop){}
      }
     }
     return arc.call(this,x,y,r,...rest);
    };
   });
   await lab.locator('#reset').click();
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle'&&window.nestedMarkers.length>=4);
   const get=()=>lab.evaluate(()=>window.nestedMarkers);
   const match=(markers,n)=>markers.some(m=>Math.hypot(n.x-m.x,n.y-m.y)<1e-5&&Math.abs(n.radius-m.r)<1e-5);
   const before=await get();
   for(const n of expected.closed)assert.ok(match(before,n),'incorrect collapsed branch placement: '+n.id);
   await lab.evaluate(()=>{window.captureNested=true;});
   const control=lab.locator('#disclose');if(mobile)await control.tap();else await control.click();
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   assert.equal(await lab.locator('#solver-state').textContent(),'settled');
   assert.equal(await lab.locator('#moved').textContent(),'0');
   assert.equal(await lab.locator('#visible').textContent(),'10');
   const after=await get();
   for(const n of expected.open)assert.ok(match(after,n),'incorrect reserved reveal position: '+n.id);
   const frames=await lab.evaluate(()=>{window.captureNested=false;return window.nestedFrames;});
   assert.ok(frames.length>4,'reserved reveal must paint intermediate frames');
   assert.equal(await lab.evaluate(()=>window.nestedStalled),true,'exercise a real reveal frame stall');
   assert.ok(parseFloat(await lab.locator('#motion-time').textContent())>400);
   assert.ok(Number(await lab.locator('#motion-steps').textContent())<=2);
   for(const frame of frames)for(const n of expected.closed)assert.ok(match(frame,n),'survivor moved during reserved reveal: '+n.id);
   await lab.evaluate(async()=>{
    const control=document.querySelector('#disclose');
    for(let i=0;i<5;i++){control.click();await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}
   });
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   assert.equal(await lab.locator('#visible').textContent(),'5');
   assert.equal(await control.textContent(),'Expand');
   for(const n of expected.closed)assert.ok(match(await get(),n));
   assert.deepEqual(labErrors,[]);
  }finally{await lab.close();}
 }
 // On-demand mode exercises a different path from structural preallocation:
 // select a nested branch independently and observe real neighbor motion.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  const labErrors=[];lab.on('pageerror',e=>labErrors.push(e.message));
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   await lab.selectOption('#motion-strategy','island-dynamic');
   await lab.selectOption('#scenario','nested');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   assert.equal(await lab.locator('#visible').textContent(),'5');
   await lab.evaluate(()=>{
    const canvas=document.querySelector('#lab-canvas'),ctx=canvas.getContext('2d'),arc=ctx.arc;
    window.dynamicNeighbor=[];
    ctx.arc=function(x,y,r,...rest){
     const m=this.getTransform();
     if(Math.abs(r-12)<1e-5&&(m.e!==0||m.f!==0)&&Math.abs(y)<200&&x>=0&&x<400)
      window.dynamicNeighbor.push([x,y]);
     return arc.call(this,x,y,r,...rest);
    };
   });
   const idle=()=>lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   const control=lab.locator('#disclose');
   async function toggle(id){
    await lab.selectOption('#branch-target',id);
    if(mobile)await control.tap();else await control.click();
    await idle();
    assert.equal(await lab.locator('#solver-state').textContent(),'settled',id);
    assert.equal(await lab.locator('#conflicts').textContent(),'0',id);
   }
   await toggle('parent');
   assert.equal(await lab.locator('#visible').textContent(),'8');
   assert.ok(Number(await lab.locator('#moved').textContent())>0);
   const points=await lab.evaluate(()=>window.dynamicNeighbor);
   assert.ok(points.length>4);
   assert.ok(Math.hypot(points.at(-1)[0]-points[0][0],points.at(-1)[1]-points[0][1])>1,'neighbor must actually move');
   await toggle('child-1');assert.equal(await lab.locator('#visible').textContent(),'10');
   assert.ok(Number(await lab.locator('#moved').textContent())>0);
   await lab.locator('#island-outlines').check();
   await toggle('parent');assert.equal(await lab.locator('#visible').textContent(),'5');
   await toggle('parent');assert.equal(await lab.locator('#visible').textContent(),'10');
   await toggle('child-1');assert.equal(await lab.locator('#visible').textContent(),'8');
   assert.deepEqual(labErrors,[]);
  }finally{await lab.close();}
 }
 // Integration smoke test: the default laboratory uses real Workspace
 // records, production projections and shared Structure scene preparation.
 // Inspect the actual scene supplied to CanvasRenderer, not fixture coordinates.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'no-preference'});
  const labErrors=[];lab.on('pageerror',e=>labErrors.push(e.message));
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   assert.equal(await lab.locator('#motion-strategy').inputValue(),'structure-islands');
   await lab.evaluate(async()=>{
    const {CanvasRenderer}=await import('/src/canvas/renderer.js');
    const original=CanvasRenderer.prototype.draw;
    CanvasRenderer.prototype.draw=function(scene,...args){
     window.sharedStructureFrame={nodes:scene.nodes.filter(n=>(n.opacity??1)>0).map(n=>({id:n.id,x:n.x,y:n.y,radius:n.radius,pinned:Boolean(n.pinned)})),
      edges:scene.edges.filter(e=>(e.from.opacity??1)>0&&(e.to.opacity??1)>0).map(e=>[e.from.id,e.to.id])};
     return original.call(this,scene,...args);
    };
   });
   const idle=()=>lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.selectOption('#scenario','pinned');await idle();
   const frame=await lab.evaluate(()=>window.sharedStructureFrame);
   assert.ok(frame.edges.some(([a,b])=>a==='root'&&b==='neighbor'));
   assert.ok(!frame.edges.some(([a,b])=>a==='parent'&&b==='neighbor'));
   const byId=new Map(frame.nodes.map(n=>[n.id,n]));
   assert.equal(byId.get('root').radius,32);
   assert.equal(byId.get('parent').radius,22);
   assert.equal(byId.get('neighbor').pinned,true);
   const root=byId.get('root'),neighbor=byId.get('neighbor'),parent=byId.get('parent');
   const dx=neighbor.x-root.x,dy=neighbor.y-root.y;
   const t=((parent.x-root.x)*dx+(parent.y-root.y)*dy)/(dx*dx+dy*dy);
   assert.ok(t<=0||t>=1||Math.hypot(parent.x-root.x-t*dx,parent.y-root.y-t*dy)>=parent.radius,'parent obscures the neighbor hierarchy');
   await lab.selectOption('#scenario','free');await idle();
   const control=lab.locator('#disclose');
   if(mobile)await control.tap();else await control.click();
   await idle();assert.equal(await lab.locator('#solver-state').textContent(),'settled');
   assert.equal(await lab.locator('#visible').textContent(),'6');
   await lab.selectOption('#motion-strategy','structure');await idle();
   assert.equal(await lab.locator('#visible').textContent(),'3');
   if(mobile)await control.tap();else await control.click();
   await idle();assert.equal(await lab.locator('#visible').textContent(),'6');
   assert.deepEqual(labErrors,[]);
  }finally{await lab.close();}
 }
 // All four strategies consume identical directional child-placement rules
 // in the unobstructed fixture; reduced motion still completes logical work.
 for(const mobile of [false,true]){
  const lab=await solverFixturePage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  try{
   await lab.goto(url+'/scripts/browser-fixtures/layout-lab.html');
   // These regressions intentionally use controlled solver fixtures.
   await lab.selectOption('#motion-strategy','smoothstep');
   await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
   await lab.waitForFunction(()=>document.querySelector('#visible').textContent==='3');
   for(const mode of ['horizontal','vertical','radial'])for(const strategy of ['smoothstep','endpoint-pd','live-pd','island-force']){
    await lab.selectOption('#layout-policy',mode);await lab.selectOption('#motion-strategy',strategy);
    await lab.locator('#reset').click();
    await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
    const control=lab.locator('#disclose');if(mobile)await control.tap();else await control.click();
    await lab.waitForFunction(()=>document.querySelector('#lab-canvas').dataset.transition==='idle');
    assert.equal(await lab.locator('#visible').textContent(),'6');
    assert.equal(await lab.locator('#moved').textContent(),'0');
    assert.equal(await lab.locator('#conflicts').textContent(),'0');
    if(['live-pd','island-force'].includes(strategy))assert.equal(await lab.locator('#solver-state').textContent(),'settled');
   }
  }finally{await lab.close();}
 }
 const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:'no-preference'});
 const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Browser error:',e.message);});
 page.on('console',message=>{if(message.type()==='error')console.error('Browser console:',message.text());});
 page.on('requestfailed',request=>console.error('Request failed:',request.url(),request.failure()?.errorText));
 await page.goto(url);await page.locator('#counts').waitFor({state:'attached'});
 await page.waitForFunction(()=>document.querySelector('#counts').textContent.includes('total nodes'));
 const editorShell=target=>target.locator('#context-toolbar');
 const waitEditor=target=>target.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 const waitEditorClosed=target=>target.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 const openQuick=async(target,action)=>{
   await waitEditorClosed(target);
   await editorShell(target).locator('[data-action="'+action+'"]').click();
   await waitEditor(target);
 };
 const openSecondary=async(target,action,selector)=>{
   await openQuick(target,'more');
   await editorShell(target).locator('[data-context-choice="'+action+'"]').click();
   if(selector)await target.waitForFunction(selector=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar '+selector),selector);
 };
 const selectRoot=async target=>{
   if(!await target.locator('#navigation-panel').isVisible())await target.click('#toggle-navigation');
   await target.locator('#companies button').first().click();
   await target.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 };
 const setDataset=async(value)=>{await page.locator('#workspace-menu summary').click();await page.selectOption('#dataset',value);};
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
   const controls=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, [data-surface=companies] .canvas-controls, #relationship-legend, #navigation-panel, #context-toolbar[data-visible=true], .layer-portal')].filter(el=>!el.hidden);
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
    await openSecondary(focusPage,'toggle-children');
    await waitEditorClosed(focusPage);
    await focusPage.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
    // Keep the focused camera, so the reveal is visible even on the edge
    // of the cold overview. Start sampling after the contextual menu settles.
    await focusPage.evaluate(()=>{
     window.structureFrames=[];window.sampleDisclosure=true;
     document.querySelector('#canvas').addEventListener('loomwork:transition',e=>{window.branchTransition=e.detail;},{once:true});
    });
    await openSecondary(focusPage,'toggle-children');
    await focusPage.waitForFunction(()=>window.branchTransition?.reason==='branch'&&document.querySelector('#canvas').dataset.transition==='idle');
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
    await openSecondary(focusPage,'placement','.layout-settings');
    await focusPage.getByRole('button',{name:'Pin position',exact:true}).click();
    assert.equal(await focusPage.getByRole('button',{name:'Unpin position',exact:true}).isVisible(),true);
    const stored=await focusPage.evaluate(()=>JSON.parse(localStorage.getItem('loomwork:layout:cluster:v2:shared')??'[]'));
    assert.ok(stored.some(p=>p.id==='d-0-t-0'));
   }
  }finally{await focusPage.close();}
 }
 // Navigation rail preserves the mounted organization viewport, and compresses previous layers.
 // Count real Canvas2D work after the existing motion/observer events settle.
 const verifyIdleCanvases=async label=>{
  const counts=await page.evaluate(async()=>{
   const ids=['canvas','project-canvas','history-canvas'];
   const contexts=ids.map(id=>document.getElementById(id).getContext('2d'));
   const originals=contexts.map(c=>c.fillRect),counts=[0,0,0];
   const frames=async n=>{for(let i=0;i<n;i++)await new Promise(resolve=>requestAnimationFrame(resolve));};
   // Allow label and shell transitions to settle before the idle sample.
   await frames(40);
   contexts.forEach((ctx,i)=>{ctx.fillRect=function(...args){counts[i]++;return originals[i].apply(this,args);};});
   try{await frames(12);}finally{contexts.forEach((ctx,i)=>{ctx.fillRect=originals[i];});}
   return counts;
  });
  assert.deepEqual(counts,[0,0,0],label+' idle canvases must not draw');
  console.log('Idle Canvas2D fillRect calls '+label+': '+counts.join(','));
 };
 const layer=name=>page.locator('[data-layer-target="'+name+'"]');
 const settle=async name=>{await page.waitForFunction(name=>document.querySelector('#atlas-stage').dataset.layer===name,name);await page.locator('[data-surface="'+name+'"]').evaluate(async el=>{await Promise.all(el.getAnimations().map(a=>a.finished.catch(()=>{})));});};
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
 const layoutToolbar=page.locator('#context-toolbar');
 await layoutToolbar.getByRole('button',{name:'More selected entity actions'}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 await layoutToolbar.locator('[data-context-choice=placement]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar .layout-settings'));
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await layoutToolbar.getByRole('button',{name:'Unpin position',exact:true}).isVisible(),true);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'manual-branch-layout.png')});
 await page.getByRole('button',{name:'Reset branch layout',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='running');
 await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)??'[]').length===0,layoutKey);
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle');
 await layoutToolbar.locator('[data-context-back]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar [data-context-choice=placement]'));
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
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
 // Contextual toolbar is a single screen-space surface for the selected department.
 const toolbar=page.locator('#context-toolbar');
 await toolbar.waitFor({state:'visible'});
 assert.equal(await toolbar.getAttribute('data-entity-id'),'d-0');
 assert.equal(await toolbar.locator('.context-action').count(),4);
 await verifyStructureExploration(page);
 const toolbarSize=await toolbar.boundingBox();
 const beforeToolbarZoom=parseFloat(await page.locator('#zoom').textContent());
 await page.click('#zoom-in');
 await page.waitForFunction(before=>parseFloat(document.querySelector('#zoom').textContent)>before,beforeToolbarZoom);
 const zoomedToolbar=await toolbar.boundingBox();
 assert.equal(zoomedToolbar.width,toolbarSize.width);
 assert.equal(zoomedToolbar.height,toolbarSize.height);
 const deepLabels=await renderedLabels();
 await verifyLabelExclusions(page);
 assert.ok(!deepLabels.some(r=>r.text==='Loomwork Company'&&r.font.includes('12px')&&r.argCount===3));
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'semantic-zoom-detail.png')});
 await toolbar.getByRole('button',{name:'Edit selected entity',exact:true}).click();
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
 assert.ok(intermediate.some(x=>x.progress>0&&x.progress<1&&x.opacity>0&&x.opacity<1&&x.height>0&&x.actionsOpacity>0&&x.actionsOpacity<1),'actual intermediate editor crossfade');
 // Save through the borrowed original form; then restore the fixture name.
 for(const name of ['Engineering contextual','Engineering']){
   await toolbar.getByRole('button',{name:'Edit selected entity',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
   await toolbar.locator('[name=entity-name]').fill(name);
   await toolbar.getByRole('button',{name:'Save name',exact:true}).click();
   await page.waitForFunction(expected=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#details h2')?.textContent===expected&&document.querySelector('#canvas').dataset.transition==='idle',name);
   assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
   assert.equal(await page.locator('#details [name=entity-name]').inputValue(),name);
 }
 await toolbar.getByRole('button',{name:'Add to selected entity',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await toolbar.locator('[name=child-name]').evaluate(el=>el===document.activeElement),true);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'context-toolbar.png')});
 await toolbar.locator('[data-context-back]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 await openSecondary(page,'edit-color','[name=entity-color]');
 assert.equal(await toolbar.locator('[name=entity-color]').count(),1);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');

 // More provides one task-specific editor, never the full inspector.
 const openAdvanced=async action=>{
   await toolbar.getByRole('button',{name:'More selected entity actions'}).click();
   await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
   await toolbar.locator('[data-context-choice="'+action+'"]').click();
 };
 await openAdvanced('move');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar [name=entity-parent]'));
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await toolbar.locator('[name=entity-parent]').inputValue(),'company');
 await toolbar.locator('[name=entity-parent]').selectOption('d-1');
 page.once('dialog',dialog=>dialog.dismiss());
 await toolbar.locator('[data-context-back]').click();
 assert.equal(await toolbar.locator('[name=entity-parent]').inputValue(),'d-1');
 await toolbar.locator('[name=entity-parent]').selectOption('company');
 await toolbar.locator('[data-context-back]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar [data-context-choice=move]'));
 await toolbar.locator('[data-context-choice=children]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar [data-context-section=children]'));
 assert.ok(await toolbar.locator('[data-context-section=children] button').count()>0);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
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
 assert.equal(await folderShell.locator('.context-action').count(),4);
 await grid.focus();await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await folderShell.locator('[data-context-choice=placement]').count(),0);
 assert.equal(await folderShell.locator('[data-context-choice=full-properties]').count(),0);
 assert.equal(await folderShell.locator('[data-context-choice=toggle-children]').count(),1);
 assert.equal(await folderShell.locator('[data-context-choice=refresh]').count(),1);
 assert.equal(await folderShell.locator('[data-context-choice=edit-color]').count(),1);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 const folderFrames=await page.evaluate(async()=>{
   const shell=document.querySelector('#context-toolbar'),samples=[];
   shell.querySelector('[data-action=edit]').click();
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
 await folderShell.getByRole('button',{name:'Edit selected entity',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 await folderShell.locator('[name=entity-name]').fill('Engineering');
 await folderShell.getByRole('button',{name:'Save name',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('.folder-row[aria-selected=true] .folder-name-text')?.textContent==='Engineering');
 // Branch toggle is explicit in the chooser, not dependent on Properties.
 await folderShell.getByRole('button',{name:'More selected entity actions'}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 const expandedBefore=await page.locator('.folder-row[aria-selected=true]').getAttribute('aria-expanded');
 await folderShell.locator('[data-context-choice=toggle-children]').click();
 await page.waitForFunction(before=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('.folder-row[aria-selected=true]').getAttribute('aria-expanded')!==before,expandedBefore);
 await folderShell.getByRole('button',{name:'More selected entity actions'}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 await folderShell.locator('[data-context-choice=toggle-children]').click();
 await page.waitForFunction(before=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('.folder-row[aria-selected=true]').getAttribute('aria-expanded')===before,expandedBefore);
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
 await layer('projects').click();await settle('projects');
 assert.equal(await layer('projects').getAttribute('aria-current'),'step');
 assert.equal(await page.locator('[data-landmark="companies"]').isVisible(),true);
 assert.equal(await page.locator('[data-surface="companies"]').evaluate(el=>el.inert),true);
 // Click actual canvas nodes, not merely list rows.
 const demoOrg=createPartnerDemo(),projectScene=buildProjectMap(demoOrg,demoOrg.work.projects);
 const prRect=await page.locator('#project-canvas').boundingBox();
 const initialCamera=new Camera();initialCamera.fit(projectScene.bounds,prRect.width,prRect.height,Math.min(70,prRect.width*.12));
 const prNode=projectScene.byId.get('demo-project'),prPoint=initialCamera.worldToScreen(prNode.x,prNode.y);
 await page.mouse.click(prRect.x+prPoint.x,prRect.y+prPoint.y);
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Platform migration'&&document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.ok(parseFloat(await page.locator('#project-zoom').textContent())>=initialCamera.scale*100-0.1);
 const focused=focusCamera(projectScene,prNode,prRect.width,prRect.height,initialCamera),ticket=projectScene.byId.get('demo-work-1'),ticketPoint=focused.worldToScreen(ticket.x,ticket.y);
 await page.mouse.click(prRect.x+ticketPoint.x,prRect.y+ticketPoint.y);
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Review integration requirements'&&document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
 assert.ok(parseFloat(await page.locator('#project-zoom').textContent())>=240);
 assert.equal(await page.locator('#breadcrumbs [aria-current=location]').textContent(),'Review integration requirements');
 // Inspect real Canvas2D project labels at deeper zoom, not inspector text.
 const projectDetail=await page.evaluate(async()=>{
  const canvas=document.querySelector('#project-canvas'),ctx=canvas.getContext('2d');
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
  const reserved=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, #navigation-panel, .atlas-landmarks [data-landmark], [data-surface=projects] .canvas-controls, [data-surface=projects] .atlas-context-label')].filter(el=>!el.hidden).map(el=>{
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
 await projectToolbar.waitFor({state:'visible'});
 assert.equal(await page.locator('#context-toolbar').count(),1);
 assert.equal(await projectToolbar.locator('.context-action').count(),2);
 assert.equal(await projectToolbar.getAttribute('data-fixed'),'true');
 await projectToolbar.getByRole('button',{name:'More selected entity actions'}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.match(await projectToolbar.locator('.context-atlas-reading').textContent(),/Assigned to:/);
 await projectToolbar.locator('[data-context-back]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
 const projectFocusZoom=await page.locator('#project-zoom').textContent();
 const focusFrames=await page.evaluate(async()=>{
   const shell=document.querySelector('#context-toolbar'),samples=[];
   shell.querySelector('[data-action=explore]').click();
   for(let i=0;i<240;i++){
     await new Promise(resolve=>requestAnimationFrame(resolve));
     const summary=shell.querySelector('.context-focus-summary');
     samples.push({opacity:Number(getComputedStyle(summary).opacity),height:summary.getBoundingClientRect().height});
     if(samples.at(-1).opacity===1&&document.querySelector('#project-canvas').dataset.cameraTransition==='idle')break;
   }
   return samples;
 });
 assert.ok(focusFrames.some(f=>f.opacity>0&&f.opacity<1&&f.height>0),'actual atlas focus intermediate');
 assert.match(await projectToolbar.locator('.context-focus-summary').textContent(),/Assigned to:/);
 assert.ok(!(await projectToolbar.locator('.context-focus-summary').textContent()).includes('Project: Platform migration'));
 await projectToolbar.getByRole('button',{name:'Exit entity focus'}).click();
 await page.waitForFunction(()=>document.querySelector('#project-canvas').dataset.cameraTransition==='idle'&&Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0);
 assert.equal(await page.locator('#project-zoom').textContent(),projectFocusZoom);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'project-semantic-detail.png')});

 await page.locator('#breadcrumbs [data-crumb-id="project:demo-project"]').click();
 await page.waitForFunction(()=>document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
 assert.equal(await page.locator('#breadcrumbs [aria-current=location]').textContent(),'Platform migration');
 await projectToolbar.getByRole('button',{name:'Explore selected entity'}).click();
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===1&&document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
 assert.ok(await projectToolbar.locator('.context-work-strip').count()>0,'actual outstanding-work distribution');
 assert.match(await projectToolbar.locator('.context-focus-summary').textContent(),/Owner:/);
 await projectToolbar.getByRole('button',{name:'Exit entity focus'}).click();
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0&&document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
 const beforeProjectZoom=await page.locator('#project-zoom').textContent();
 await page.locator('[data-map="projects"][data-action="in"]').click();
 await page.waitForFunction(before=>document.querySelector('#project-zoom').textContent!==before,beforeProjectZoom);
 const savedProjectZoom=await page.locator('#project-zoom').textContent();
 await verifyIdleCanvases('Projects');
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'atlas-projects.png')});
 await layer('notes').click();await settle('notes');
 assert.equal(await page.locator('[data-landmark="projects"]').isVisible(),true);
 assert.ok((await page.locator('#history-scope').textContent()).includes('example'));
 assert.equal(await page.locator('[data-surface=notes] #context-toolbar').count(),1);
 assert.equal(await page.locator('#context-toolbar').count(),1);
 const historyScene=buildHistoryMap(exampleHistory),historyRect=await page.locator('#history-canvas').boundingBox();
 const historyCamera=new Camera();
 historyCamera.fit(historyScene.bounds,historyRect.width,historyRect.height,Math.min(70,historyRect.width*.12));
 const note=historyScene.byId.get('example-note-1'),notePoint=historyCamera.worldToScreen(note.x,note.y);
 await page.mouse.click(historyRect.x+notePoint.x,historyRect.y+notePoint.y);
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Kickoff'&&document.querySelector('#history-canvas').dataset.cameraTransition==='idle');
 assert.ok(parseFloat(await page.locator('#history-zoom').textContent())>=150);
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const historyToolbar=page.locator('[data-surface=notes] #context-toolbar');
 await historyToolbar.waitFor({state:'visible'});
 assert.equal(await historyToolbar.locator('.context-action').count(),2);
 assert.equal(await historyToolbar.getAttribute('data-fixed'),'true');
 await historyToolbar.getByRole('button',{name:'More selected entity actions'}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.match(await historyToolbar.locator('.context-atlas-reading').textContent(),/Example note · not saved/);
 await historyToolbar.locator('[data-context-back]').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#history-canvas').dataset.cameraTransition==='idle');

 await historyToolbar.getByRole('button',{name:'Explore selected entity'}).click();
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===1&&document.querySelector('#history-canvas').dataset.cameraTransition==='idle');
 assert.equal(await historyToolbar.locator('.context-note-preview').count(),1);
 await historyToolbar.locator('.context-note-preview').click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.match(await historyToolbar.locator('.context-atlas-reading').textContent(),/Example note · not saved/);
 await historyToolbar.locator('[data-context-back]').click();await waitEditorClosed(page);
 await historyToolbar.getByRole('button',{name:'Exit entity focus'}).click();
 await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#context-toolbar .context-focus-summary')).opacity)===0&&document.querySelector('#history-canvas').dataset.cameraTransition==='idle');
 await verifyIdleCanvases('History');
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
 await openQuick(page,'more');
 const branchCollapse=await clickTransition('#context-toolbar [data-context-choice=toggle-children]');
 assert.equal(branchCollapse.reason,'branch');assert.equal(branchCollapse.nodes,1);
 await openQuick(page,'more');
 const branchExpand=await clickTransition('#context-toolbar [data-context-choice=toggle-children]');
 assert.equal(branchExpand.reason,'branch');assert.ok(branchExpand.nodes>1);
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
 await openSecondary(page,'edit-color','[name=entity-color]');
 await toolbar.locator('[name=entity-color]').fill('#ab12cd');
 await toolbar.getByRole('button',{name:'Save color',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#breadcrumbs [aria-current=location]').style.getPropertyValue('--crumb-color')==='#ab12cd'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 await selectRoot(page);
 await openQuick(page,'add');
 await toolbar.locator('[name=child-name]').fill('Browser department');
 await toolbar.getByRole('button',{name:'Add node',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Browser department'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 await selectRoot(page);
 await openSecondary(page,'add-root','[name=external-name]');
 await toolbar.locator('[name=external-name]').fill('External browser vendor');
 await toolbar.getByRole('button',{name:'Add root node',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='External browser vendor'&&document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 // A new root may be placed at the edge of the force layout. Verify that
 // the real menu button remains actionable without forcing the click.
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.transition==='idle'&&document.querySelector('#canvas').dataset.cameraTransition==='idle');
 await toolbar.getByRole('button',{name:'More selected entity actions'}).click({trial:true});
 await openSecondary(page,'relationships','[name=collaboration-target]');
 await toolbar.getByLabel('Find link target',{exact:true}).fill('');
 await toolbar.locator('[name=collaboration-target]').selectOption('d-0-t-0');
 await toolbar.getByRole('button',{name:'Link to node',exact:true}).click();
 await waitEditorClosed(page);
 await openSecondary(page,'relationships','[data-context-section=relationships]');
 await toolbar.getByRole('button',{name:'Remove link',exact:true}).waitFor();
 await page.keyboard.press('Escape');await waitEditorClosed(page);
 // Create a project and assign a task through the contextual Work section.
 await selectRoot(page);
 const workToolbar=page.locator('#context-toolbar');
 const openWork=async()=>{
   await openAdvanced('work');
   await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1'&&document.querySelector('#context-toolbar .work-section'));
   assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 };
 await openWork();
 await workToolbar.locator('input[name="project-title"]').fill('Browser project');
 await workToolbar.getByRole('button',{name:'Create project',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#details .work-section').textContent.includes('Browser project'));
 await page.fill('#search','Renamed in browser');
 await page.locator('#results button').first().click();
 await page.waitForFunction(()=>document.querySelector('#details h2').textContent==='Renamed in browser');
 await openWork();
 await workToolbar.locator('input[name="work-title"]').fill('Browser task');
 await workToolbar.getByRole('button',{name:'Create work item',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#details .work-section').textContent.includes('Browser task'));
 await openWork();
 const taskRow=workToolbar.locator('.work-row').filter({hasText:'Browser task'});
 await taskRow.locator('summary').click();
 await taskRow.locator('select[name="work-status"]').selectOption('in-progress');
 await taskRow.getByRole('button',{name:'Save work item',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#details .work-section').textContent.includes('Browser task · In progress'));
 await page.click('#root');
 await layer('projects').click();await settle('projects');
 await page.locator('#atlas-navigation .nav-item').filter({hasText:'Browser project'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Browser project');
 // Create directly within Projects without returning to Structure.
 await page.click('#project-new');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const creationToolbar=page.locator('#context-toolbar');
 await creationToolbar.locator('[name="project-title"]').fill('Direct project');
 assert.equal(await creationToolbar.locator('[name="project-owner"]').inputValue(),'company');
 await creationToolbar.locator('[name="project-owner"]').selectOption('d-0');
 await creationToolbar.locator('summary').filter({hasText:'Participants'}).click();
 await creationToolbar.locator('[name="participant-search"]').fill('Engineering 1');
 await creationToolbar.getByRole('button',{name:'Add participant',exact:true}).click();
 await creationToolbar.getByRole('button',{name:'Create project',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#atlas-details h2')?.textContent==='Direct project');
 let directSnapshot=await (await page.request.get(url+'/api/organization')).json();
 const directProject=directSnapshot.work.projects.find(p=>p.title==='Direct project');
 assert.equal(directProject.ownerId,'d-0');assert.deepEqual(directProject.participantIds,['d-0-t-0']);
 await creationToolbar.getByRole('button',{name:'Add task',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await creationToolbar.getAttribute('data-entity-id'),directProject.id);
 assert.equal(await creationToolbar.locator('[name="work-assignee"]').inputValue(),'d-0');
 await creationToolbar.locator('[name="work-title"]').fill('Direct task');
 await creationToolbar.locator('[name="work-assignee"]').selectOption('d-0-t-0');
 await creationToolbar.getByRole('button',{name:'Create task',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#atlas-details h2')?.textContent==='Direct task');
 directSnapshot=await (await page.request.get(url+'/api/organization')).json();
 const directTask=directSnapshot.work.items.find(i=>i.title==='Direct task');
 assert.equal(directTask.projectId,directProject.id);assert.equal(directTask.assigneeId,'d-0-t-0');
 // Edit an actual task using the same anchored menu and restore the fixture title.
 for(const title of ['Direct task revised','Direct task']){
   await page.locator('#context-toolbar').getByRole('button',{name:'Edit selected work',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
   assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
   await page.locator('#context-toolbar [name=work-edit-title]').fill(title);
   await page.locator('#context-toolbar').getByRole('button',{name:'Save work item',exact:true}).click();
   await page.waitForFunction(expected=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#atlas-details h2')?.textContent===expected,title);
 }
 await openSecondary(page,'history');
 await settle('notes');await page.click('#history-new');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.match(await creationToolbar.locator('.history-references').textContent(),/Direct task/);
 await creationToolbar.locator('[name=history-title]').fill('Cancelled note');
 page.once('dialog',dialog=>dialog.dismiss());
 await page.keyboard.press('Escape');
 assert.equal(await creationToolbar.locator('[name=history-title]').inputValue(),'Cancelled note');
 page.once('dialog',dialog=>dialog.accept());
 await creationToolbar.getByRole('button',{name:'Cancel',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
 await layer('projects').click();await settle('projects');
 await page.locator('#atlas-navigation .nav-item').filter({hasText:'Browser project'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#atlas-details h2')?.textContent==='Browser project');
 // R0 characterization: project editor retains a draft when navigation is cancelled,
 // surfaces a rejected save, and prevents layer changes while a save is pending.
 await openSecondary(page,'edit-color','[name=entity-color]');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 const projectColorInput=page.locator('#context-toolbar input[name="entity-color"]');
 const projectColorSave=page.locator('#context-toolbar').getByRole('button',{name:'Save color',exact:true});
 await projectColorInput.fill('#8459dd');
 page.once('dialog',dialog=>dialog.dismiss());
 await layer('notes').click();
 assert.equal(await page.locator('#atlas-stage').getAttribute('data-layer'),'projects');
 assert.equal(await projectColorInput.inputValue(),'#8459dd');
 await page.route(url+'/api/organization/commands',route=>route.fulfill({
  status:409,contentType:'application/json',body:JSON.stringify({error:'Revision conflict; reload and retry'})
 }),{times:1});
 await projectColorSave.click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar [role="status"]').textContent.includes('Revision conflict'));
 assert.equal(await projectColorInput.inputValue(),'#8459dd');
 assert.equal(await projectColorSave.isEnabled(),true);
 let releaseProjectSave,projectSaveStarted;
 const projectSaveGate=new Promise(resolve=>{releaseProjectSave=resolve;});
 const projectSaveRequest=new Promise(resolve=>{projectSaveStarted=resolve;});
 await page.route(url+'/api/organization/commands',async route=>{
  projectSaveStarted();
  await projectSaveGate;
  await route.continue();
 },{times:1});
 try{
  await projectColorSave.click();
  await projectSaveRequest;
  assert.equal(await projectColorSave.isEnabled(),false);
  await layer('notes').click();
  assert.equal(await page.locator('#atlas-stage').getAttribute('data-layer'),'projects');
 }finally{releaseProjectSave();}
 await page.waitForFunction(()=>document.querySelector('#breadcrumbs [aria-current=location]').style.getPropertyValue('--crumb-color')==='#8459dd');
 // The accepted revision must announce success visibly, not only in a backing form.
 assert.equal(await page.locator('#atlas-details [role="status"]').textContent(),'Changes saved');
 assert.equal(await page.locator('#workspace-action-status').textContent(),'Changes saved');
 assert.equal(await page.locator('#workspace-action-status').isVisible(),true);
 assert.notEqual(await page.locator('#details [role="status"]').textContent(),'Changes saved','Project save must not announce success in the hidden Structure inspector');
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
 await layer('notes').click();await settle('notes');
 assert.match(await page.locator('#history-scope').textContent(),/Engineering/);
 const anchor=page.locator('#atlas-context-anchor');
 assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
 assert.equal(await anchor.getAttribute('data-entity-type'),'node');
 assert.equal(await anchor.isVisible(),true);
 assert.equal(await anchor.locator('.anchor-name').textContent(),'Engineering');
 await page.waitForFunction(()=>document.querySelector('#atlas-context-anchor').dataset.motion==='idle');
 assert.equal(await page.locator('#history-empty').isVisible(),true);
 assert.equal(await page.locator('#atlas-navigation .nav-item').count(),0);
 await page.click('#history-new');
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await creationToolbar.getAttribute('data-side'),'bottom');
 await creationToolbar.locator('[name=history-title]').fill('Engineering meeting');
 const noteText='Decision: review API\n\nŻółć <img src=x onerror=alert(1)>';
 await creationToolbar.locator('[name=history-content]').fill(noteText);
 assert.match(await creationToolbar.locator('.history-references').textContent(),/Engineering/);
 await page.getByRole('combobox',{name:'Reference type',exact:true}).selectOption('project');
 await page.getByRole('searchbox',{name:'Find reference'}).fill('Browser project');
 await page.getByRole('button',{name:'Add reference',exact:true}).click();
 await page.getByRole('button',{name:'Save entry',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#atlas-details h2')?.textContent==='Engineering meeting');
 const journal=await (await page.request.get(url+'/api/organization')).json();
 const entry=journal.history.find(n=>n.title==='Engineering meeting');
 assert.equal(entry.content,noteText);
 assert.deepEqual(entry.document,{version:1,blocks:[{type:'text',text:noteText}]});
 assert.equal(entry.references.length,2);
 assert.equal(entry.references[0].id,'d-0');
 assert.equal(entry.references[1].type,'project');
 assert.equal(await page.locator('#atlas-navigation .nav-item').count(),1);
 await page.locator('#context-toolbar').getByRole('button',{name:'Edit history entry',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 assert.equal(await page.locator('#inspector-panel,#toggle-inspector').count(),0);
 assert.equal(await page.locator('#context-toolbar [name=history-content]').inputValue(),noteText);
 const revisedNote=noteText+'\nRevised decision';
 await page.locator('#context-toolbar [name=history-content]').fill(revisedNote);
 await page.locator('#context-toolbar').getByRole('button',{name:'Save changes',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0'&&document.querySelector('#atlas-details [role=status]')?.textContent==='Changes saved');
 const editedEntry=(await (await page.request.get(url+'/api/organization')).json()).history.find(n=>n.id===entry.id);
 assert.deepEqual(editedEntry.document,{version:1,blocks:[{type:'text',text:revisedNote}]});
 assert.equal(editedEntry.content,revisedNote);
 await page.locator('#context-toolbar').getByRole('button',{name:'More selected entity actions'}).click();
 await page.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
 const noteReader=page.locator('#context-toolbar .atlas-reading-body');
 assert.equal(await noteReader.textContent(),revisedNote);
 assert.equal(await noteReader.locator('img,script').count(),0,'note markup remains literal text');
 await page.locator('#context-toolbar [data-context-back]').click();await waitEditorClosed(page);
 await layer('companies').click();await settle('companies');
 // Explicitly select a populated branch; portals must use native controls and
 // the same source identity and scope as the ordinary layer transition.
 await page.fill('#search','Engineering');
 await page.locator('#results button').filter({hasText:'Engineering'}).first().click();
 await page.waitForFunction(()=>document.querySelector('#canvas').dataset.cameraTransition==='idle'&&document.querySelector('#canvas').dataset.transition==='idle');
 const projectsPortal=page.locator('.layer-portal[data-kind=projects]'),historyPortal=page.locator('.layer-portal[data-kind=history]');
 await projectsPortal.waitFor({state:'visible'});await historyPortal.waitFor({state:'visible'});
 assert.equal(await projectsPortal.getAttribute('data-entity-id'),'d-0');
 assert.equal(await historyPortal.getAttribute('data-entity-id'),'d-0');
 assert.ok(Number(await projectsPortal.getAttribute('data-count'))>=1);
 assert.ok(Number(await historyPortal.getAttribute('data-count'))>=1);
 await verifyLabelExclusions(page);
 if(screenshotDir)await page.screenshot({path:join(screenshotDir,'structure-context-portals.png')});
 await projectsPortal.focus();await page.keyboard.press('Enter');await settle('projects');
 assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
 assert.match(await page.locator('#project-scope').textContent(),/Engineering/);
 assert.equal(await projectsPortal.isVisible(),false);
 await anchor.click();await settle('companies');
 await historyPortal.waitFor({state:'visible'});
 await historyPortal.click();await settle('notes');
 assert.equal(await anchor.getAttribute('data-entity-id'),'d-0');
 assert.match(await page.locator('#history-scope').textContent(),/Engineering/);
 await anchor.click();await settle('companies');
 // Capture the rendered arc midpoint rather than guessing world coordinates.
 const orbitPoint=await page.evaluate(async()=>{
  const canvas=document.querySelector('#canvas'),ctx=canvas.getContext('2d'),original=ctx.arc,arcs=[];
  ctx.arc=function(x,y,r,start,end,...rest){arcs.push({x,y,r,start,end,color:this.strokeStyle});return original.call(this,x,y,r,start,end,...rest);};
  try{document.querySelector('#show-work').dispatchEvent(new Event('change'));await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}finally{ctx.arc=original;}
  const selected=arcs.find(a=>Math.abs(a.end-a.start-2*Math.PI)<1e-6&&a.color===getComputedStyle(document.documentElement).getPropertyValue('--accent-selection').trim());
  // Selection stroke is normalized by Canvas2D; if not found by color, use
  // the matching center of an actual project arc and its selection outline.
  const orbit=arcs.find(a=>a.color==='#64d8b0'&&Math.abs(a.start-205*Math.PI/180)<1e-6&&(!selected||Math.abs(a.x-selected.x)<1e-6&&Math.abs(a.y-selected.y)<1e-6));
  if(!orbit)return null;
  const r=canvas.getBoundingClientRect(),angle=(orbit.start+orbit.end)/2;
  return {x:r.left+orbit.x+Math.cos(angle)*orbit.r,y:r.top+orbit.y+Math.sin(angle)*orbit.r};
 });
 assert.ok(orbitPoint,'Expected a rendered orbital indicator');
 await page.mouse.click(orbitPoint.x,orbitPoint.y);await settle('projects');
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
   await editorShell(racePage).getByRole('button',{name:'Save name',exact:true}).click();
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
     const command={type:'history-add',id:'image-note',title:'Image note',timestamp:'2026-12-10T10:00:00Z',document,attachments:[{id:'shot',data}]};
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
       const req=indexedDB.open(name,3);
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
  // Portals are a fixed pair of native controls, never per-node DOM.
  assert.equal(await mobile.locator('.layer-portal').count(),2);
  const mobileToolbar=mobile.locator('#context-toolbar');
  await mobile.waitForFunction(()=>{const canvas=document.querySelector('#canvas');return canvas.dataset.cameraTransition==='idle'&&canvas.dataset.transition==='idle';});
  // A freshly loaded radial toolbar must already have the floating layout
  // state; changing views must not be required for responsive rules to apply.
  const initialToolbar=await mobileToolbar.evaluate(el=>({docked:el.dataset.docked,extended:el.dataset.extended,display:getComputedStyle(el).display,width:el.offsetWidth,height:el.offsetHeight,buttons:el.children.length}));
  assert.equal(initialToolbar.docked,'false',JSON.stringify({viewport:width,...initialToolbar}));
  assert.equal(initialToolbar.extended,'false',JSON.stringify(initialToolbar));
  assert.equal(initialToolbar.display,'grid',JSON.stringify(initialToolbar));
  try{await mobileToolbar.waitFor({state:'visible'});}catch(error){
    const geometry=await mobile.evaluate(()=>{const canvas=document.querySelector('#canvas'),toolbar=document.querySelector('#context-toolbar');return {canvas:canvas.getBoundingClientRect().toJSON(),toolbar:toolbar.getBoundingClientRect().toJSON(),rail:document.querySelector('.atlas-rail').getBoundingClientRect().toJSON(),zoom:document.querySelector('#zoom').textContent,buttons:[...toolbar.children].map(el=>({action:el.dataset.action,width:el.offsetWidth,height:el.offsetHeight}))};});
    throw new Error('Mobile contextual toolbar hidden: '+JSON.stringify({viewport:width,...geometry}),{cause:error});
  }
  assert.equal(await mobileToolbar.locator('.context-action').count(),4);
  assert.equal(await mobileToolbar.getByRole('button',{name:'Show related history'}).count(),0);
  assert.equal(await mobileToolbar.getByRole('button',{name:'Show related projects'}).count(),0);
  const bounds=await mobileToolbar.boundingBox(),mapBounds=await mobile.locator('#canvas').boundingBox();
  assert.ok(bounds.x>=mapBounds.x&&bounds.x+bounds.width<=mapBounds.x+mapBounds.width);
  assert.ok(bounds.y>=mapBounds.y&&bounds.y+bounds.height<=mapBounds.y+mapBounds.height);
  for(const control of await mobileToolbar.locator('button').all()){
    const target=await control.boundingBox(),layout=await control.evaluate(el=>({width:el.offsetWidth,height:el.offsetHeight}));
    // CSS transforms can introduce fractional coordinate rounding. Check the
    // actual layout target and allow only subpixel error in the rendered box.
    assert.ok(layout.width>=44&&layout.height>=44&&target.width>=43.95&&target.height>=43.95,JSON.stringify({viewport:width,target,layout}));
  }
  await verifyLabelExclusions(mobile);
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'mobile-context-toolbar-'+width+'.png')});
  const zoomBeforeEdit=await mobile.locator('#zoom').textContent();
  await mobileToolbar.getByRole('button',{name:'Edit selected entity',exact:true}).click();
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
  await mobileToolbar.getByRole('button',{name:'Edit selected entity',exact:true}).click();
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
  await mobile.locator('[data-layer-target=notes]').click();
  await mobile.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer==='notes'&&document.querySelector('[data-surface=notes]').getAnimations().length===0);
  await mobile.click('#history-new');
  await mobile.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='1');
  const newBounds=await mobileToolbar.boundingBox(),newButton=await mobile.locator('#history-new').boundingBox(),historyBounds=await mobile.locator('#history-canvas').boundingBox();
  assert.ok(newBounds.y>=newButton.y+newButton.height-1&&newBounds.y+newBounds.height<=historyBounds.y+historyBounds.height+1,'creation stays below its button and inside map');
  assert.equal(await mobile.locator('#inspector-panel,#toggle-inspector').count(),0);
  await mobileToolbar.locator('[data-context-back]').click();
  await mobile.waitForFunction(()=>document.querySelector('#context-toolbar').dataset.editorProgress==='0');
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
  await touch('touchStart',touchPoints);
  await pinchPainted();
  await touch('touchMove',[{x:cx-60,y:cy,id:1},{x:cx+60,y:cy,id:2}]);
  await pinchPainted();
  await touch('touchEnd',[]);
  try{
   await mobile.waitForFunction(before=>parseFloat(document.querySelector('#zoom').textContent)>before*1.5,beforeZoom);
  }catch(error){
   const afterZoom=await mobile.locator('#zoom').textContent();
   throw new Error('Production pinch did not increase zoom: before='+beforeZoom+'%, after='+afterZoom,{cause:error});
  }
  assert.equal(await mobile.locator('#inspector-panel,#toggle-inspector').count(),0);
 }finally{await cdp.detach();await mobile.close();}
 // Large editable fixture: real domain commands over intercepted HTTP,
 // separate from the real SQLite save scenario above.
 const largeLinkPage=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
 largeLinkPage.on('pageerror',e=>errors.push(e.message));
 try{
  const {initialWorkspace,executeWorkspace}=await import('../src/application/workspace-state.js');
  const {applyCommand}=await import('../src/application/commands.js');
  let largeOrg=createDemo(16,16,40);
  largeOrg=applyCommand(largeOrg,{type:'add',id:'large-vendor',name:'Large search vendor',parentId:null});
  largeOrg=applyCommand(largeOrg,{type:'add',id:'far-target',name:'ZZZ searchable collaboration target',parentId:largeOrg.rootId});
  let fixture=initialWorkspace(largeOrg);
  await largeLinkPage.route(url+'/api/organization',route=>route.fulfill({json:fixture}));
  await largeLinkPage.route(url+'/api/organization/commands',route=>{
   const {command,revision}=route.request().postDataJSON();
   fixture=executeWorkspace(fixture,command,revision);
   return route.fulfill({json:fixture});
  });
  await largeLinkPage.goto(url);
  await largeLinkPage.waitForFunction(()=>document.querySelector('#connection').textContent.includes('synced with CLI')&&document.querySelector('#counts').textContent.includes('10,515 total nodes'));
  await largeLinkPage.fill('#search','Large search vendor');
  await largeLinkPage.locator('#results button').first().click();
  await largeLinkPage.waitForFunction(()=>document.querySelector('#details h2')?.textContent==='Large search vendor');
  await openSecondary(largeLinkPage,'relationships','[name=collaboration-target]');
  const target=editorShell(largeLinkPage).locator('[name="collaboration-target"]');
  const search=editorShell(largeLinkPage).getByLabel('Find link target',{exact:true});
  assert.equal(await target.locator('option').count(),30,'large editable link selector must render only 30 choices');
  assert.equal(await target.isEnabled(),true);
  await search.fill('ZZZ searchable');
  assert.equal(await target.locator('option').count(),2);
  await target.focus();await target.press('End');
  assert.equal(await target.inputValue(),'far-target');
  await search.fill('no matching node');
  assert.equal(await target.locator('option').count(),1);
  assert.equal(await target.inputValue(),'far-target');
  if(screenshotDir)await largeLinkPage.screenshot({path:join(screenshotDir,'desktop-bounded-link-search.png')});
  await editorShell(largeLinkPage).getByRole('button',{name:'Link to node',exact:true}).click();
  await waitEditorClosed(largeLinkPage);
  await openSecondary(largeLinkPage,'relationships','[data-context-section=relationships]');
  await editorShell(largeLinkPage).getByRole('button',{name:'Remove link',exact:true}).waitFor();
  assert.ok(fixture.relationships.some(l=>l.externalId==='large-vendor'&&l.internalId==='far-target'));
  await search.fill('ZZZ searchable');
  assert.equal(await target.locator('option[value="far-target"]').count(),0);
 }finally{await largeLinkPage.close();}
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
  assert.equal(await clearPage.locator('.layer-portal:visible').count(),0);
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
  await clearPage.waitForFunction(()=>document.querySelector('#project-canvas').dataset.cameraTransition==='idle');
  await painted(clearPage);
  const projectZoom=await clearPage.locator('#project-zoom').textContent();
  point=await blankPoint(clearPage,'#project-canvas');await clearPage.mouse.click(point.x,point.y);
  assert.equal(await clearPage.locator('#atlas-details h2').textContent(),'Projects');
  await painted(clearPage);
  assert.equal(await clearPage.locator('#project-zoom').textContent(),projectZoom);
  assert.equal(await clearPage.locator('#project-scope').textContent(),'All projects');
  await clearPage.locator('[data-layer-target=notes]').click();
  await clearPage.waitForFunction(()=>document.querySelector('#atlas-stage').dataset.layer==='notes');
  await clearPage.locator('#atlas-navigation .nav-item').first().click();
  await clearPage.waitForFunction(()=>document.querySelector('#history-canvas').dataset.cameraTransition==='idle');
  await painted(clearPage);
  const historyZoom=await clearPage.locator('#history-zoom').textContent(),historyScope=await clearPage.locator('#history-scope').textContent();
  await clearPage.locator('#history-canvas').focus();await clearPage.keyboard.press('Escape');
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
  assert.equal(await touchClear.locator('.layer-portal:visible').count(),0);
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
 const created=await runCli(['history-add','--id','http-image-note','--title','Screenshot fixture','--document',JSON.stringify(imageDocument),'--attachments-file',file]);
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
 await verifyInlineScreenshotNotes(browser,url);
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browser:browser.version(),cpu:cpus()[0]?.model,viewport:'1440x900',headless:true,metrics},null,2));
}finally{
 if(browser)await browser.close();
 if(server.exitCode===null&&server.signalCode===null){const done=once(server,'exit');server.kill();await done;}
 await rm(dir,{recursive:true,force:true});
}
