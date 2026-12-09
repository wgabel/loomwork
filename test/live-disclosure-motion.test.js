import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectionTransition} from '../src/canvas/morph.js';
import {incrementalDisclosure} from '../src/canvas/incremental-disclosure.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

function setup(name='collision',mode='radial',scale=1){
 const f=fixture(name),closed=sceneFor(f,false),open=sceneFor(f,true);
 let now=0,paints=0,report;
 const viewport={camera:{x:0,y:0,scale},scene:closed,setScene(scene){this.scene=scene;}};
 const transition=new ProjectionTransition(viewport,{now:()=>now,draw(){paints++;},onComplete:r=>{report=r;}});
 const start=(previous,target,duration=450)=>transition.start(target,{...viewport.camera},{strategy:'live-pd',previous,mode,duration});
 const advance=(dt=1000/60)=>transition.advance(now+=dt);
 return {closed,open,viewport,transition,start,advance,get paints(){return paints;},get report(){return report;}};
}
const pose=n=>[n.x,n.y,n.radius,n.opacity??1];
function bounded(before,after,scale){
 for(const n of after.nodes){
  const old=before.get(n.id);if(!old)continue;
  assert.ok(Math.hypot(n.x-old[0],n.y-old[1])*scale<=12.00001,n.id+' jumped');
 }
}
function capture(s){return new Map(s.nodes.map(n=>[n.id,pose(n)]));}
function drain(h,dt=1000/60){
 for(let i=0;i<1200&&h.transition.active;i++)h.advance(dt);
 assert.equal(h.transition.active,false);
}
test('live projection follows actual solver ticks, contextual reveal, rigid branches and stall bounds',()=>{
 const h=setup('collision','radial',6);h.start(h.closed,h.open);h.advance(0);
 let s=h.viewport.scene;
 assert.deepEqual(pose(s.byId.get('child-1')),[0,0,0,0]);
 assert.equal(s.byId.get('neighbor').x,64);
 assert.equal(s.relaxation.ticks,0);
 let previous=capture(s),lastTicks=0,intermediate=false;
 for(const dt of [8.333,8.334,16.667,500,2000,30000,...Array(600).fill(1000/120)]){
  if(!h.transition.active)break;
  h.advance(dt);s=h.viewport.scene;
  bounded(previous,s,6);
  assert.ok(s.relaxation.ticks-lastTicks<=2);
  assert.deepEqual(pose(s.byId.get('parent')),pose(h.closed.byId.get('parent')));
  assert.deepEqual(pose(s.byId.get('distant')),pose(h.closed.byId.get('distant')));
  assert.ok(Math.abs(s.byId.get('neighbor-child').x-s.byId.get('neighbor').x-46)<1e-6);
  if(s.byId.get('child-1').opacity>0&&s.byId.get('child-1').opacity<1)intermediate=true;
  previous=capture(s);lastTicks=s.relaxation.ticks;
 }
 assert.equal(h.transition.active,false);assert.equal(s.relaxation.status,'settled');assert.equal(s.relaxation.activeGroups,0);
 assert.ok(intermediate);assert.ok(s.byId.get('neighbor').x>100);
 assert.ok(h.report.discardedMs>30000);assert.ok(h.report.maxSteps<=2);
 const paints=h.paints;h.advance(30000);assert.equal(h.paints,paints);
});
test('reset clock and retarget preserve the actual displayed frame and last intent',()=>{
 const h=setup();h.start(h.closed,h.open);h.advance(0);
 for(let i=0;i<16;i++)h.advance();
 const shown=capture(h.viewport.scene);h.transition.resetMotionClock();h.advance(30000);
 assert.deepEqual(capture(h.viewport.scene),shown);
 h.start(h.open,h.closed);h.advance(0);
 assert.deepEqual(capture(h.viewport.scene),shown);
 for(let i=0;i<12;i++)h.advance();
 const reversed=capture(h.viewport.scene);
 h.start(h.closed,h.open);h.advance(0);
 assert.deepEqual(capture(h.viewport.scene),reversed);
 drain(h);
 assert.deepEqual(h.viewport.scene.nodes.map(n=>n.id),h.open.nodes.map(n=>n.id));
});
test('reduced motion performs bounded logical work and commits the same endpoint',()=>{
 const normal=setup();normal.start(normal.closed,normal.open);drain(normal);
 const reduced=setup();reduced.start(reduced.closed,reduced.open,0);reduced.advance(0);
 assert.equal(reduced.transition.active,false);assert.equal(reduced.paints,1);
 assert.deepEqual(reduced.viewport.scene.nodes,normal.viewport.scene.nodes);
 assert.equal(reduced.viewport.scene.relaxation.status,'settled');
});
test('directional preferred positions use the same policy for live and endpoint modes',()=>{
 for(const mode of ['horizontal','vertical']){
  const h=setup('free',mode);h.start(h.closed,h.open);drain(h);
  const a=h.viewport.scene,b=incrementalDisclosure(h.closed,h.open,{mode});
  assert.equal(a.relaxation.status,'settled');
  assert.deepEqual(a.nodes.map(n=>[n.id,n.x,n.y]),b.nodes.map(n=>[n.id,n.x,n.y]));
  const kids=a.nodes.filter(n=>n.parentId==='parent');
  for(let i=1;i<kids.length;i++){
   if(mode==='horizontal'){assert.equal(kids[i].x,kids[0].x);assert.ok(kids[i].y>kids[i-1].y);}
   else{assert.equal(kids[i].y,kids[0].y);assert.ok(kids[i].x>kids[i-1].x);}
  }
 }
});
test('large free disclosure sleeps immediately logically, but still animates its entries',()=>{
 const h=setup('10000');h.start(h.closed,h.open);h.advance(0);
 assert.equal(h.viewport.scene.relaxation.ticks,0);
 assert.equal(h.transition.active,true);assert.equal(h.viewport.scene.byId.get('child-0').radius,0);
 drain(h);
 assert.equal(h.viewport.scene.relaxation.ticks,0);
 assert.equal(h.viewport.scene.relaxation.status,'settled');
});
