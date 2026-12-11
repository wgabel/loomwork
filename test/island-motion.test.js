import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectionTransition} from '../src/canvas/morph.js';
import {sweepClear} from '../src/canvas/island-motion.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

const pose=n=>[n.x,n.y,n.radius,n.opacity??1];
const capture=s=>new Map(s.nodes.map(n=>[n.id,pose(n)]));
const visible=s=>s.nodes.filter(n=>(n.opacity??1)>0);
function setup(name='collision',mode='radial',scale=1){
 const f=fixture(name),closed=sceneFor(f,false),open=sceneFor(f,true);
 let now=0,report,paints=0;
 const viewport={camera:{x:0,y:0,scale},scene:closed,setScene(scene){this.scene=scene;}};
 const transition=new ProjectionTransition(viewport,{now:()=>now,draw(){paints++;},onComplete:r=>report=r});
 return {closed,open,viewport,transition,start(target,duration=450){transition.start(target,{...viewport.camera},{strategy:'island-force',mode,duration});},
  advance(dt=1000/60){return transition.advance(now+=dt);},get report(){return report;},get paints(){return paints;}};
}
function drain(h,dt=1000/60){
 for(let i=0;i<1500&&h.transition.active;i++)h.advance(dt);
 assert.equal(h.transition.active,false);
}
test('neighbor island moves rigidly before first visible child and painted motion is stall-bounded',()=>{
 const h=setup('collision','radial',6);h.start(h.open);h.advance(0);
 let old=capture(h.viewport.scene),movedBeforeReveal=false,firstReveal=false,partial=false;
 for(const dt of [8.333,8.334,16.667,500,2000,30000,...Array(1500).fill(1000/120)]){
  if(!h.transition.active)break;
  h.advance(dt);const s=h.viewport.scene,n=s.byId.get('neighbor'),kids=visible(s).filter(n=>n.id.startsWith('child-'));
  for(const node of s.nodes){
   const prev=old.get(node.id);
   if(prev&&(prev[3]>0||(node.opacity??1)>0))assert.ok(Math.hypot(node.x-prev[0],node.y-prev[1])*6<=12.25001,node.id+' jumped');
  }
  assert.ok(Math.abs(s.byId.get('neighbor-child').x-n.x-46)<1e-6);
  assert.deepEqual(pose(s.byId.get('distant')),pose(h.closed.byId.get('distant')));
  if(!kids.length&&n.x>64)movedBeforeReveal=true;
  if(kids.length&&!firstReveal){assert.ok(movedBeforeReveal);assert.equal(s.relaxation.phase,'reveal');firstReveal=true;}
  if(kids.some(n=>(n.opacity??1)<1))partial=true;
  old=capture(s);
 }
 assert.equal(h.transition.active,false);assert.equal(h.report.relaxation.status,'settled');
 assert.ok(firstReveal&&partial);assert.ok(h.report.discardedMs>30000);assert.ok(h.report.maxSteps<=2);
 const paints=h.paints;h.advance(30000);assert.equal(h.paints,paints);
});
test('all existing fixture expansions settle through the shared transition',()=>{
 for(const name of ['free','collision','pinned','dense','nested','islands','1000','10000']){
  const h=setup(name);h.start(h.open);drain(h);
  assert.equal(h.report.relaxation.status,'settled',name);
  assert.equal(h.report.relaxation.conflicts.length,0);
  assert.deepEqual(h.viewport.scene.nodes.map(n=>n.id),h.open.nodes.map(n=>n.id));
  assert.deepEqual(pose(h.viewport.scene.byId.get('root')),pose(h.closed.byId.get('root')));
  assert.deepEqual(pose(h.viewport.scene.byId.get('distant')),pose(h.closed.byId.get('distant')));
 }
});
test('reset clock and repeated reversals retain actual survivor centers',()=>{
 const h=setup();h.start(h.open);h.advance(0);
 for(let i=0;i<16;i++)h.advance();
 const shown=pose(h.viewport.scene.byId.get('neighbor'));
 h.transition.resetMotionClock();h.advance(30000);
 assert.deepEqual(pose(h.viewport.scene.byId.get('neighbor')),shown);
 h.start(h.closed);h.advance(0);
 assert.deepEqual(pose(h.viewport.scene.byId.get('neighbor')),shown);
 h.start(h.open);h.advance(0);
 assert.deepEqual(pose(h.viewport.scene.byId.get('neighbor')),shown);
 drain(h);assert.equal(h.report.relaxation.status,'settled');
 h.start(h.closed);h.advance(0);
 for(let i=0;i<12;i++)h.advance();
 const child=h.viewport.scene.byId.get('child-0'),at=pose(child);
 assert.ok(at[3]>0&&at[3]<1);
 h.start(h.open);h.advance(0);
 assert.deepEqual(pose(h.viewport.scene.byId.get('child-0')),at);
 drain(h);assert.equal(h.report.relaxation.status,'settled');
});
test('collapse fades exits in place and leaves survivor centers stationary',()=>{
 const h=setup();h.start(h.open);drain(h);
 const before=capture(h.viewport.scene);h.start(h.closed);h.advance(0);h.advance(1000/60);
 const kid=h.viewport.scene.byId.get('child-0');
 assert.equal(kid.x,before.get(kid.id)[0]);assert.equal(kid.y,before.get(kid.id)[1]);
 assert.ok(kid.opacity<1&&kid.opacity>0);
 drain(h);for(const n of h.viewport.scene.nodes)assert.deepEqual(pose(n).slice(0,2),before.get(n.id).slice(0,2));
 assert.equal(h.viewport.scene.byId.has('child-0'),false);
});
test('reduced motion commits the certified endpoint without a frame loop',()=>{
 const a=setup('dense'),b=setup('dense');a.start(a.open);drain(a);
 b.start(b.open,0);b.advance(0);
 assert.equal(b.transition.active,false);assert.equal(b.paints,1);assert.equal(b.report.relaxation.status,'settled');
 assert.deepEqual(b.viewport.scene.nodes,a.viewport.scene.nodes);
});
test('swept disk gate rejects tunnelling and deepening existing overlaps',()=>{
 const p=(x,y,radius=5)=>({x,y,radius});
 assert.equal(sweepClear(p(-20,0),p(20,0),p(0,0),p(0,0)),false);
 assert.equal(sweepClear(p(-20,20),p(20,20),p(0,0),p(0,0)),true);
 assert.equal(sweepClear(p(-8,0),p(-12,0),p(0,0),p(0,0)),true);
 assert.equal(sweepClear(p(-8,0),p(-3,0),p(0,0),p(0,0)),false);
});

test('unobstructed children unfold from their parent through intermediate positions',()=>{
 const h=setup('free');h.start(h.open);let intermediate=false;
 while(h.transition.active){
  h.advance();const n=h.viewport.scene.byId.get('child-0'),p=h.viewport.scene.byId.get('parent');
  if(n&&(n.opacity??1)>0&&(n.opacity??1)<1){
   const d=Math.hypot(n.x-p.x,n.y-p.y);if(d>0&&d<63)intermediate=true;
  }
 }
 assert.ok(intermediate);assert.equal(h.report.relaxation.status,'settled');
});
test('reversal during partial reveal does not freeze children at intermediate slots',()=>{
 const h=setup('free');h.start(h.open);
 for(let i=0;i<100;i++){h.advance();const n=h.viewport.scene.byId.get('child-0');if(n&&(n.opacity??1)>.05&&(n.opacity??1)<.5)break;}
 const partial=h.viewport.scene.byId.get('child-0');assert.ok(partial&&(partial.opacity??1)<.5);
 h.start(h.closed);h.advance(0);h.advance();
 h.start(h.open);h.advance(0);drain(h);assert.equal(h.report.relaxation.status,'settled');
 for(const a of h.viewport.scene.nodes)for(const b of h.viewport.scene.nodes)if(a.id!==b.id)
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-6>=a.radius+b.radius+16);
});
test('fixed-island conflicts stop without exposing unverified entering markers',()=>{
 const h=setup('pinned');h.closed.byId.get('parent').pinned=true;h.open.byId.get('parent').pinned=true;
 h.start(h.open);drain(h);
 assert.equal(h.report.relaxation.status,'blocked');
 assert.ok(h.report.relaxation.conflicts.length>0);
 assert.equal(h.viewport.scene.byId.has('child-0'),false);
 assert.deepEqual(pose(h.viewport.scene.byId.get('parent')),pose(h.closed.byId.get('parent')));
});
