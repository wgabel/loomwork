import test from 'node:test';
import assert from 'node:assert/strict';
import {ProjectionTransition} from '../src/canvas/morph.js';
import {sweepClear} from '../src/canvas/island-motion.js';
import {packIslandScene,auditIslandLayout,createStructuralIslandPlan,projectStructuralIslandPlan} from '../src/canvas/island-placement.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

import {Organization} from '../src/domain/organization.js';
import {Workspace} from '../src/application/workspace.js';
import {LayoutPreferences} from '../src/application/layout-preferences.js';
import {StructureScenes,structureMotionStrategy} from '../src/canvas/structure-scenes.js';

// Signed zero is the same painted coordinate. Keep exact comparisons
// for every nonzero value (including subpixel motion).
const pose=n=>[n.x===0?0:n.x,n.y===0?0:n.y,n.radius,n.opacity??1];
const capture=s=>new Map(s.nodes.map(n=>[n.id,pose(n)]));
const visible=s=>s.nodes.filter(n=>(n.opacity??1)>0);
function setup(name='collision',mode='radial',scale=1,reserved=false){
 const f=fixture(name,{island:true}),raw=sceneFor(f,true);
 const plan=reserved?createStructuralIslandPlan(raw,{mode}).plan:null;
 const closed=plan?projectStructuralIslandPlan(plan,sceneFor(f,false)):packIslandScene(sceneFor(f,false),{mode}).scene;
 const open=plan?projectStructuralIslandPlan(plan,raw):raw;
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
  const offset=h.closed.byId.get('neighbor-child').x-h.closed.byId.get('neighbor').x;
  assert.ok(Math.abs(s.byId.get('neighbor-child').x-n.x-offset)<1e-6);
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
  const s=h.viewport.scene,root=s.byId.get('root'),oldRoot=h.closed.byId.get('root');
  assert.deepEqual(auditIslandLayout(s,buildIslandRegistry(s).bodies),[]);
  for(const n of h.closed.nodes.filter(n=>n.parentId==='root'&&n.childCount===0)){
   const moved=s.byId.get(n.id);
   assert.ok(Math.hypot((moved.x-root.x)-(n.x-oldRoot.x),(moved.y-root.y)-(n.y-oldRoot.y))<1e-6);
  }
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

test('dense root leaf island never splits while the project island expands',()=>{
 const h=setup('dense'),initial=buildIslandRegistry(h.closed),root=initial.bodies.find(b=>b.id==='root');
 assert.equal(root.memberIds.length,7);
 assert.deepEqual(initial.bodies.find(b=>b.id==='parent').memberIds,['parent']);
 h.start(h.open);
 let moved=false;
 while(h.transition.active){
  h.advance();const s=h.viewport.scene,r=s.byId.get('root'),before=h.closed.byId.get('root');
  for(const id of root.memberIds){
   const a=h.closed.byId.get(id),b=s.byId.get(id);
   assert.ok(Math.hypot((b.x-r.x)-(a.x-before.x),(b.y-r.y)-(a.y-before.y))<1e-6);
  }
  if(Math.hypot(r.x-before.x,r.y-before.y)>1)moved=true;
  const painted=visible(s),ids=new Set(painted.map(n=>n.id));
  const bodyScene={...s,nodes:painted,edges:s.edges.filter(e=>ids.has(e.from.id)&&ids.has(e.to.id))};
  const disks=buildIslandRegistry(bodyScene).bodies;
  for(let i=0;i<disks.length;i++)for(let j=i+1;j<disks.length;j++)
   assert.ok(Math.hypot(disks[i].x-disks[j].x,disks[i].y-disks[j].y)+1e-5>=disks[i].radius+disks[j].radius);
 }
 assert.equal(h.report.relaxation.status,'settled');assert.ok(moved);
});

test('reserved nested disclosure leaves all existing markers stationary through stalls and reversals',()=>{
 const h=setup('nested','radial',6,true);
 const fixed=capture(h.closed);h.start(h.open);h.advance(0);
 let partial=false,prior=capture(h.viewport.scene);
 for(const dt of [8.333,8.334,16.667,500,2000,30000,...Array(1500).fill(1000/120)]){
  if(!h.transition.active)break;
  h.advance(dt);const s=h.viewport.scene;
  for(const [id,p] of fixed)assert.deepEqual(pose(s.byId.get(id)),p);
  for(const n of s.nodes){
   const old=prior.get(n.id);
   if(old)assert.ok(Math.hypot(n.x-old[0],n.y-old[1])*6<=12.25001);
   if(!fixed.has(n.id)&&(n.opacity??1)>0&&(n.opacity??1)<1)partial=true;
  }
  prior=capture(s);
 }
 assert.equal(h.transition.active,false);assert.equal(h.report.relaxation.status,'settled');
 assert.ok(partial);assert.ok(h.report.discardedMs>30000);assert.ok(h.report.maxSteps<=2);
 assert.equal(h.report.relaxation.ticks,0);
 for(let i=0;i<5;i++){h.start(i%2===0?h.closed:h.open);h.advance();h.advance();}
 drain(h);assert.equal(h.report.relaxation.status,'settled');
 assert.deepEqual(capture(h.viewport.scene),fixed);
});
test('structural plan uses identical slots after repeated complete expansions and collapse',()=>{
 const h=setup('dense','radial',1,true);
 const fixed=capture(h.closed),open=capture(h.open);
 for(let i=0;i<3;i++){
  h.start(h.open);drain(h);assert.equal(h.report.relaxation.status,'settled');
  assert.deepEqual(capture(h.viewport.scene),open);
  h.start(h.closed);drain(h);assert.equal(h.report.relaxation.status,'settled');
  assert.deepEqual(capture(h.viewport.scene),fixed);
 }
});


test('shared Structure workspace escapes a symmetric pinned cage before revealing children',()=>{
 // Real Organization, Workspace, manual world pins, projection geometry,
 // scene preparation and the same transition used by the public preview.
 const roots=['east','north','west','south'];
 const records=[{id:'p',name:'Parent',parentId:null},...['a','b','c'].map(id=>({id,name:id,parentId:'p'})),
  ...roots.map(id=>({id,name:id,parentId:null}))];
 const points=[{x:110,y:0},{x:0,y:110},{x:-110,y:0},{x:0,y:-110}];
 const prefs=new LayoutPreferences(roots.map((id,i)=>({id,parentId:null,world:points[i]})));
 const workspace=new Workspace(new Organization(records),prefs);
 assert.equal(workspace.toggle('p'),true);
 const scenes=new StructureScenes(),options={islands:true};
 const before=scenes.build(workspace,'radial','initial',options);
 assert.ok(before);assert.deepEqual(auditIslandLayout(before,buildIslandRegistry(before).bodies),[]);
 assert.deepEqual(pose(before.byId.get('p')).slice(0,2),[0,0]);
 let target;
 assert.equal(workspace.toggle('p',()=>Boolean(target=scenes.build(workspace,'radial','branch',options))),true);
 let now=0,report,intermediate=false,partial=false;
 const viewport={camera:{x:0,y:0,scale:1},scene:before,setScene(scene){this.scene=scene;}};
 const transition=new ProjectionTransition(viewport,{now:()=>now,draw(){},onComplete:r=>report=r});
 transition.start(target,{...viewport.camera},{strategy:structureMotionStrategy('radial','branch',options)});
 let prior=before.byId.get('p');
 for(let i=0;i<1500&&transition.active;i++){
  transition.advance(now+=i===20?30000:1000/60);
  const scene=viewport.scene,p=scene.byId.get('p');
  assert.ok(Math.hypot(p.x-prior.x,p.y-prior.y)<=12.25001);
  const kids=visible(scene).filter(n=>['a','b','c'].includes(n.id));
  if(!kids.length&&Math.hypot(p.x,p.y)>1)intermediate=true;
  if(kids.some(n=>(n.opacity??1)<1)){assert.ok(intermediate);partial=true;}
  for(const id of roots){
   const pin=scene.byId.get(id);
   assert.deepEqual(pose(pin),pose(before.byId.get(id)));
   assert.ok(Math.hypot(p.x-pin.x,p.y-pin.y)+1e-6>=p.radius+pin.radius);
  }
  prior={...p};
 }
 assert.equal(transition.active,false);
 assert.equal(report.relaxation.status,'settled');
 assert.ok(intermediate&&partial);
 assert.equal(workspace.isCollapsed('p'),false);
 assert.deepEqual(auditIslandLayout(viewport.scene,buildIslandRegistry(viewport.scene).bodies),[]);
 assert.equal(viewport.scene.nodes.length,records.length);
});
