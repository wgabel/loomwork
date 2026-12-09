import * as runtimeApi from '../src/canvas/viewport-runtime.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {virtualRows,scrollForRow,folderCamera,folderRowHeight} from '../src/presentation/folder-geometry.js';
import {ViewportRuntime,FrameClock} from '../src/canvas/viewport-runtime.js';
import {Camera} from '../src/canvas/camera.js';

test('folder virtualization bounds DOM rows on 10k dataset',()=>{
 assert.deepEqual(virtualRows(10513,3600,360,36,3),{start:97,end:113});
 assert.deepEqual(virtualRows(3,0,500,36,3),{start:0,end:3});
});
test('reveal only scrolls when necessary and clamps to content',()=>{
 assert.equal(scrollForRow(10,360,360,36,100),360);
 assert.equal(scrollForRow(9,360,360,36,100),324);
 assert.equal(scrollForRow(99,0,360,36,100),3240);
 assert.equal(scrollForRow(1,500,360,36,3),0);
});
test('folder camera matches row marker at every density, with no scaling or horizontal pan',()=>{
 for(const density of ['compact','normal','comfortable']){
  const h=folderRowHeight(density);
  const c=folderCamera(h,72,36);
  assert.equal(c.scale,1);assert.equal(c.x,0);
  assert.equal(c.worldToScreen(24,24+5*h).y,36+5*h+h/2-72);
 }
});
test('shared frame clock coalesces invalidations and stops on idle',()=>{
 let next=0,pending=new Map(),count=0;
 const clock=new FrameClock(fn=>{pending.set(++next,fn);return next},id=>pending.delete(id),()=>++count<2);
 clock.invalidate();clock.invalidate();assert.equal(pending.size,1);
 for(let i=0;i<2;i++){const [id,fn]=pending.entries().next().value;pending.delete(id);fn(i*16);}
 assert.equal(count,2);assert.equal(pending.size,0);
 clock.invalidate();clock.cancel();assert.equal(pending.size,0);
});
test('shared runtime preserves world center on resize and cancels focus on manual zoom',()=>{
 const camera=new Camera(),runtime=new ViewportRuntime(camera);
 runtime.resize(800,600);camera.scale=2;camera.center(20,30,800,600);
 runtime.resize(400,300);assert.deepEqual(camera.screenToWorld(200,150),{x:20,y:30});
 const target=new Camera();target.center(100,50,400,300);
 runtime.focus(target,0,false);assert.equal(runtime.motion.active,true);
 runtime.zoom(1.3);assert.equal(runtime.motion.active,false);
 assert.equal(camera.scale,2.6);
 runtime.focus(target,100,true);assert.equal(runtime.motion.active,false);
 assert.deepEqual(camera.screenToWorld(200,150),{x:100,y:50});
});

test('shared backing-store resize normalizes CSS dimensions and DPR without redundant resets',()=>{
 assert.equal(typeof runtimeApi.resizeCanvasBackingStore,'function','shared backing-store sizing must exist');
 let width=300,height=150,writes=0;
 const canvas={get width(){return width;},set width(value){width=value;writes++;},get height(){return height;},set height(value){height=value;writes++;}};
 assert.deepEqual(runtimeApi.resizeCanvasBackingStore(canvas,401,301,3),{width:401,height:301,dpr:2});
 assert.deepEqual([width,height,writes],[802,602,2]);
 assert.deepEqual(runtimeApi.resizeCanvasBackingStore(canvas,401,301,3),{width:401,height:301,dpr:2});
 assert.equal(writes,2);
 assert.deepEqual(runtimeApi.resizeCanvasBackingStore(canvas,401,301,1.25),{width:401,height:301,dpr:1.25});
 assert.deepEqual([width,height],[501,376]);
 assert.deepEqual(runtimeApi.resizeCanvasBackingStore(canvas,0,0,.5),{width:1,height:1,dpr:1});
 assert.deepEqual([width,height],[1,1]);
});

test('viewport owns independent scene and settled index without camera-driven rebuilds',()=>{
 const a=new ViewportRuntime(),b=new ViewportRuntime();
 assert.equal(typeof a.setScene,'function','shared scene installation must exist');
 assert.equal(a.scene,null);assert.equal(a.index,null);
 const scene={nodes:[{id:'one',x:10,y:20,radius:5}]};
 a.setScene(scene);
 const index=a.index;
 assert.equal(a.scene,scene);
 assert.equal(index.hit(10,20)?.id,'one');
 assert.equal(b.scene,null);assert.equal(b.index,null);
 a.resize(800,600);a.zoom(1.2);a.camera.pan(20,30);
 assert.equal(a.index,index);
 b.setScene({nodes:[{id:'two',x:100,y:100,radius:4}]});
 assert.notEqual(b.index,index);
 a.setScene(null);
 assert.equal(a.scene,null);assert.equal(a.index,null);
 assert.equal(b.index.hit(100,100)?.id,'two');
});

test('viewport borrows live morph index and explicitly settles or restores a grid',async()=>{
 const {SceneMorph}=await import('../src/canvas/morph.js');
 const {BranchDrag}=await import('../src/canvas/manual-layout.js');
 const {Organization}=await import('../src/domain/organization.js');
 const runtime=new ViewportRuntime();
 assert.equal(typeof runtime.setScene,'function');
 const scene=x=>{const nodes=[{id:'root',x:0,y:0,radius:5},{id:'child',x,y:50,radius:5}];return {nodes,byId:new Map(nodes.map(n=>[n.id,n])),edges:[],bounds:{minX:0,maxX:x,minY:0,maxY:50}};};
 const from=scene(100),to=scene(300),morph=new SceneMorph(from,to);
 runtime.setScene(from);const original=runtime.index;
 runtime.setScene(morph.sample(.25),morph.index);
 assert.equal(runtime.index,morph.index);
 runtime.setScene(morph.sample(.75),morph.index);
 assert.equal(runtime.index,morph.index);
 assert.deepEqual(runtime.index.query({minX:249,maxX:251,minY:49,maxY:51},0).map(n=>n.id),['child']);
 runtime.setScene(to);
 assert.notEqual(runtime.index,original);assert.notEqual(runtime.index,morph.index);
 assert.equal(runtime.index.hit(300,50)?.id,'child');
 const org=new Organization([{id:'root',name:'Root',parentId:null},{id:'child',name:'Child',parentId:'root'}]);
 const drag=new BranchDrag(to,org,'child');
 runtime.setScene(to,drag.index);drag.preview(200,0);
 assert.equal(runtime.index,drag.index);
 assert.deepEqual(runtime.index.query({minX:499,maxX:501,minY:49,maxY:51},0).map(n=>n.id),['child']);
 drag.cancel();runtime.setScene(to);
 assert.notEqual(runtime.index,drag.index);
 assert.equal(runtime.index.hit(300,50)?.id,'child');
 assert.equal(runtime.index.hit(500,50),null);
});

test('viewport owns a coalescing frame clock and stops when frame work is idle',()=>{
 let next=0,pending=new Map(),draws=[];
 const requestFrame=fn=>{pending.set(++next,fn);return next;};
 const cancelFrame=id=>pending.delete(id);
 const step=now=>{const [id,fn]=pending.entries().next().value;pending.delete(id);fn(now);};
 const runtime=new ViewportRuntime(new Camera(),{requestFrame,cancelFrame,draw:now=>{
  draws.push(now);
  if(now===16){runtime.invalidate();runtime.invalidate();return true;}
  return false;
 }});
 assert.equal(typeof runtime.invalidate,'function','shared viewport scheduling must exist');
 assert.equal(pending.size,0);
 runtime.invalidate();runtime.invalidate();assert.equal(pending.size,1);
 step(16);assert.equal(pending.size,1);
 step(32);assert.equal(pending.size,0);assert.deepEqual(draws,[16,32]);
 runtime.invalidate();runtime.cancelFrame();assert.equal(pending.size,0);
 runtime.invalidate();step(48);assert.equal(pending.size,0);
});

test('viewport frame policy can interrupt and replace morph work without affecting another viewport',()=>{
 let next=0,pending=new Map(),draws=[];
 const requestFrame=fn=>{pending.set(++next,fn);return next;};
 const cancelFrame=id=>pending.delete(id);
 let policy=()=>{draws.push('ordinary');return false;};
 const a=new ViewportRuntime(new Camera(),{requestFrame,cancelFrame,draw:now=>policy(now)});
 const b=new ViewportRuntime(new Camera(),{requestFrame,cancelFrame,draw:()=>{draws.push('other');return false;}});
 assert.equal(typeof a.invalidate,'function');
 a.invalidate();a.cancelFrame();
 policy=()=>{draws.push('old morph');return true;};
 a.invalidate();b.invalidate();assert.equal(pending.size,2);
 const step=()=>{const [id,fn]=pending.entries().next().value;pending.delete(id);fn(16);};
 step();assert.deepEqual(draws,['old morph']);assert.equal(pending.size,2);
 a.cancelFrame();assert.equal(pending.size,1);
 policy=()=>{draws.push('replacement morph');return false;};
 a.invalidate();step();step();
 assert.deepEqual(draws,['old morph','other','replacement morph']);assert.equal(pending.size,0);
});
