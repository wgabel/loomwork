import assert from 'node:assert/strict';
import {join} from 'node:path';

/** Exercise the public lab, using the same renderer and input as production.
 * Reduced motion isolates pointer translation from subsequent physical ticks;
 * node-physics unit tests separately exercise actual collisions and springs.
 */
export async function verifyNodePhysicsLab(browser,url){
 for(const mobile of [false,true]){
  const lab=await browser.newPage({viewport:mobile?{width:412,height:860}:{width:1100,height:800},deviceScaleFactor:1,hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'});
  const errors=[];lab.on('pageerror',e=>errors.push(e.message));
  let cdp;
  try{
   // Old bookmarks lead to the only maintained laboratory.
   await lab.goto(url+'/src/layout-lab/index.html');
   await lab.waitForURL('**/src/node-physics-lab/index.html');
   assert.equal(await lab.locator('select').count(),0);
   await lab.evaluate(async()=>{
    const {CanvasRenderer}=await import('/src/canvas/renderer.js'),original=CanvasRenderer.prototype.draw;
    CanvasRenderer.prototype.draw=function(scene,index,camera,...args){
     window.physicsFrame={nodes:scene.nodes.map(n=>({id:n.id,x:n.x,y:n.y,radius:n.radius,markerCap:n.markerCap,pinned:Boolean(n.pinned)})),
      camera:{x:camera.x,y:camera.y,scale:camera.scale}};
     return original.call(this,scene,index,camera,...args);
    };
   });
   const fit=async()=>{
    await lab.locator('#fit').click();
    await lab.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   };
   await fit();
   await lab.waitForFunction(()=>window.physicsFrame?.nodes.some(n=>n.id==='design'));
   const frame=()=>lab.evaluate(()=>window.physicsFrame);
   const get=(f,id)=>{const n=f.nodes.find(n=>n.id===id);assert.ok(n,'Missing node '+id);return n;};
   const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
   const screen=async(f,id)=>{
    const n=get(f,id),box=await lab.locator('#lab-canvas').boundingBox();
    return {x:box.x+f.camera.x+n.x*f.camera.scale,y:box.y+f.camera.y+n.y*f.camera.scale};
   };
   const select=async id=>{
    const p=await screen(await frame(),id);
    if(mobile)await lab.touchscreen.tap(p.x,p.y);else await lab.mouse.click(p.x,p.y);
   };
   const click=async selector=>{
    const control=lab.locator(selector);if(mobile)await control.tap();else await control.click();
   };
   const tick=()=>lab.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   if(mobile)cdp=await lab.context().newCDPSession(lab);
   async function dragHeld(id,dx,dy){
    const before=await frame(),start=await screen(before,id),end={x:start.x+dx,y:start.y+dy};
    if(mobile){
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...start,id:0}]});
     await lab.waitForTimeout(430);
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...end,id:0}]});
    }else{
     await lab.mouse.move(start.x,start.y);await lab.mouse.down();await lab.mouse.move(end.x,end.y);
    }
    await lab.waitForFunction(({id,x,y})=>window.physicsFrame?.nodes.some(n=>n.id===id&&Math.hypot(n.x-x,n.y-y)>1),get(before,id));
    return {before,held:await frame()};
   }
   async function release(){
    if(mobile)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await lab.mouse.up();
    await tick();
   }
   const initial=await frame();
   // Equal descendant counts, not hierarchy depth, determine world marker size.
   assert.ok(get(initial,'root').radius>get(initial,'product').radius);
   assert.ok(get(initial,'product').radius>get(initial,'design').radius);
   assert.equal(get(initial,'design').radius,get(initial,'operations').radius);
   assert.equal(get(initial,'product').radius,get(initial,'engineering').radius);
   assert.equal(get(initial,'roadmap').radius,12);
   const protectedIds=['product','design','roadmap','features'];
   await select('product');await click('#pin');await tick();
   assert.equal(get(await frame(),'product').pinned,true);
   await fit();
   const {before,held}=await dragHeld('root',32,24);
   const delta={x:get(held,'root').x-get(before,'root').x,y:get(held,'root').y-get(before,'root').y};
   assert.ok(Math.hypot(delta.x,delta.y)>1);
   for(const id of protectedIds)assert.ok(distance(get(before,id),get(held,id))<1e-6,id+' inherited drag through pin');
   for(const id of ['engineering','frontend','backend','testing']){
    const a=get(before,id),b=get(held,id);
    assert.ok(Math.hypot(b.x-a.x-delta.x,b.y-a.y-delta.y)<1e-6,id+' failed to follow root');
    assert.equal(b.pinned,false);
   }
   await release();
   assert.ok(distance(get(before,'product'),get(await frame(),'product'))<1e-6);
   // A pin survives hidden membership and is not inherited.
   await fit();await select('root');await click('#disclose');
   await lab.waitForFunction(()=>window.physicsFrame?.nodes.length===1);
   assert.equal(get(await frame(),'root').radius,get(initial,'root').radius);
   await click('#disclose');
   await lab.waitForFunction(()=>window.physicsFrame?.nodes.some(n=>n.id==='product'&&n.pinned));
   assert.ok(distance(get(before,'product'),get(await frame(),'product'))<1e-6);
   assert.equal(get(await frame(),'product').radius,get(initial,'product').radius);
   await fit();await select('product');await click('#pin');await tick();
   assert.equal(get(await frame(),'product').pinned,false);
   await fit();
   const free=await dragHeld('root',-30,20);
   const movement={x:get(free.held,'root').x-get(free.before,'root').x,y:get(free.held,'root').y-get(free.before,'root').y};
   for(const id of protectedIds){
    const a=get(free.before,id),b=get(free.held,id);
    assert.ok(Math.hypot(b.x-a.x-movement.x,b.y-a.y-movement.y)<1e-6,id+' did not follow after unpin');
   }
   await release();
   await click('#reset');await tick();
   assert.ok((await frame()).nodes.every(n=>!n.pinned));
   if(process.env.LOOMWORK_SCREENSHOTS)await lab.screenshot({path:join(process.env.LOOMWORK_SCREENSHOTS,'node-physics-'+(mobile?'mobile':'desktop')+'.png')});
   assert.deepEqual(errors,[]);
  }finally{if(cdp)await cdp.detach();await lab.close();}
 }
}
