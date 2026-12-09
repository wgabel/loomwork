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
