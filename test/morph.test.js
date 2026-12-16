import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneMorph,ProjectionTransition} from '../src/canvas/morph.js';
import {project} from '../src/canvas/projections.js';
import {interpolateScene} from '../scripts/test-support/morph-reference.mjs';
import {Workspace} from '../src/application/workspace.js';
import {createDemo} from '../src/infrastructure/demo.js';
test('prepared morph agrees with reference and retains buffers at 10k nodes',()=>{
 const w=new Workspace(createDemo(16,16,40));w.expandAll();
 const a=project(w,'radial'),b=project(w,'folder'),m=new SceneMorph(a,b);
 const reference=interpolateScene(a,b,.4),s=m.sample(.4),node=s.nodes[100];
 assert.equal(s.nodes.length,10513);assert.deepEqual(s.nodes,reference.nodes);
 assert.deepEqual(s.edges,reference.edges);
 assert.equal(m.sample(.7),s);assert.equal(s.nodes[100],node);
 assert.deepEqual(m.sample(1).nodes,b.nodes);
 const reverse=new SceneMorph(m.sample(.6),a);
 const start=reverse.sample(0);
 assert.equal(start.byId.get('p-0').x,m.scene.byId.get('p-0').x);
 assert.deepEqual(reverse.sample(1).nodes,a.nodes);
});

for(const view of ['radial','folder'])test(view+' branch morph retains exits, anchors entries, and can reverse',()=>{
 const w=new Workspace(createDemo(2,2,2));
 const closed=project(w,view);w.toggle('d-0-t-0');const open=project(w,view);
 const expansion=new SceneMorph(closed,open),start=expansion.sample(0);
 const parent=closed.byId.get('d-0-t-0'),person=start.byId.get('p-0');
 assert.equal(person.x,parent.x);assert.equal(person.y,parent.y);assert.equal(person.radius,0);assert.equal(person.opacity,0);
 const mid=expansion.sample(.5);assert.equal(mid.byId.get('p-0').opacity,.5);
 const before={...mid.byId.get('p-0')};
 const reverse=new SceneMorph(mid,closed);const reversed=reverse.sample(0).byId.get('p-0');
 assert.equal(reversed.x,before.x);assert.equal(reversed.y,before.y);assert.equal(reversed.opacity,before.opacity);
 assert.equal(reverse.sample(.5).byId.get('p-0').opacity,.25);
 assert.equal(reverse.sample(1),closed);assert.equal(expansion.sample(1),open);
 const collapse=new SceneMorph(open,closed);
 assert.equal(collapse.sample(.75).byId.get('p-0').opacity,.25);
 assert.equal(collapse.sample(1).byId.has('p-0'),false);
});
test('bulk expansion and collapse preserve all 10k node identities until settled',()=>{
 const w=new Workspace(createDemo(16,16,40)),closed=project(w,'radial');
 w.expandAll();const open=project(w,'radial');
 const m=new SceneMorph(open,closed);
 assert.equal(m.sample(.5).nodes.length,10513);
 assert.equal(m.sample(1).nodes.length,closed.nodes.length);
});

test('a retarget starts from the displayed frame even if the next frame timestamp precedes the action',()=>{
 const w=new Workspace(createDemo(2,2,3)),a=project(w,'cluster');
 w.toggle('d-0-t-0');const b=project(w,'cluster');
 let now=100;const viewport={camera:{x:0,y:0,scale:1},scene:a,setScene(scene){this.scene=scene;}};
 const t=new ProjectionTransition(viewport,{now:()=>now,draw(){}});
 t.start(b,{...viewport.camera},{duration:400});t.advance(220);
 const displayed=viewport.scene.nodes.map(n=>[n.id,n.x,n.y,n.radius,n.opacity??1]);
 now=221;t.start(a,{...viewport.camera},{duration:400});t.advance(220);
 const same=new Map(viewport.scene.nodes.map(n=>[n.id,[n.id,n.x,n.y,n.radius,n.opacity??1]]));
 for(const n of displayed)assert.deepEqual(same.get(n[0]),n);
 t.advance(621);assert.equal(viewport.scene,a);
});

function motionScene(dx=0){
 const nodes=[{id:'p',x:0,y:0,radius:20,pinned:true},{id:'a',x:64+dx,y:0,radius:12},{id:'b',x:110+dx,y:0,radius:8}];
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return {nodes,byId,edges:[{from:nodes[0],to:nodes[1]},{from:nodes[1],to:nodes[2]}],bounds:{minX:-20,minY:-20,maxX:118+dx,maxY:20}};
}
test('PD projection renders bounded rigid movement and resumes from the actual frame',()=>{
 const a=motionScene(),b=motionScene(400);let now=0,paints=0,report;
 const viewport={camera:{x:0,y:0,scale:1},scene:a,setScene(scene){this.scene=scene;}};
 const t=new ProjectionTransition(viewport,{now:()=>now,draw(){paints++;},onComplete:r=>{report=r;}});
 t.start(b,{...viewport.camera},{strategy:'endpoint-pd'});
 let last=64;
 for(now of [0,16.7,33.4,2033.4,2050.1]){
  t.advance(now);const s=viewport.scene,x=s.byId.get('a').x;
  assert.ok(x>=last&&x-last<=12+1e-8);
  assert.ok(Math.abs(s.byId.get('b').x-x-46)<1e-8);
  assert.equal(s.byId.get('p').x,0);last=x;
 }
 t.resetMotionClock();now+=30000;t.advance(now);assert.equal(viewport.scene.byId.get('a').x,last);
 for(let i=0;i<200&&t.active;i++){now+=16.7;t.advance(now);const x=viewport.scene.byId.get('a').x;assert.ok(x-last<=12+1e-8);last=x;}
 assert.equal(viewport.scene,b);assert.equal(t.active,false);assert.ok(report.discardedMs>1900);assert.ok(report.maxSteps<=2);
 const count=paints;t.advance(now+30000);assert.equal(paints,count);
});
test('PD retarget preserves displayed coordinates and last intent, reduced motion settles immediately',()=>{
 const a=motionScene(),b=motionScene(400);let now=0;
 const viewport={camera:{x:0,y:0,scale:1},scene:a,setScene(scene){this.scene=scene;}};
 const t=new ProjectionTransition(viewport,{now:()=>now,draw(){}});
 const start=target=>t.start(target,{...viewport.camera},{strategy:'endpoint-pd'});
 start(b);t.advance(now);
 for(let i=0;i<5;i++){
  for(let j=0;j<12;j++){now+=16.7;t.advance(now);}
  const x=viewport.scene.byId.get('a').x;start(t.target===b?a:b);
  t.advance(now);assert.equal(viewport.scene.byId.get('a').x,x);
 }
 start(a);t.advance(now);
 for(let i=0;i<200&&t.active;i++){now+=16.7;t.advance(now);}
 assert.equal(viewport.scene,a);
 t.start(b,{...viewport.camera},{strategy:'endpoint-pd',duration:0});t.advance(now);
 assert.equal(viewport.scene,b);assert.equal(t.active,false);
});

test('bulk projection transition drops stalled time instead of jumping to its destination',()=>{
 const a=motionScene(),b=motionScene(400);let now=0,report;
 const viewport={camera:{x:0,y:0,scale:1},scene:a,setScene(scene){this.scene=scene;}};
 const t=new ProjectionTransition(viewport,{now:()=>now,draw(){},onComplete:r=>report=r});
 t.start(b,{x:200,y:40,scale:2},{strategy:'bounded-smoothstep',duration:450});
 t.advance(now);assert.equal(viewport.scene.byId.get('a').x,64);
 now=16.7;t.advance(now);const before=viewport.scene.byId.get('a').x;
 now+=2000;t.advance(now);
 assert.ok(t.active);assert.ok(viewport.scene.byId.get('a').x>before);
 assert.ok(viewport.scene.byId.get('a').x<164,'stall must not complete bulk motion');
 const displayed=viewport.scene.byId.get('a').x;
 t.resetMotionClock();now+=30000;t.advance(now);assert.equal(viewport.scene.byId.get('a').x,displayed);
 for(let i=0;i<100&&t.active;i++){now+=16.7;t.advance(now);}
 assert.equal(viewport.scene,b);assert.equal(t.active,false);
 assert.ok(report.discardedMs>1900);assert.ok(report.maxSteps<=2);
});

test('morph preserves typed work edges without adding properties to untyped structure edges',()=>{
 const from=motionScene(),to=motionScene(100);
 from.edges[0].kind='hierarchy';to.edges[0].kind='hierarchy';
 const middle=new SceneMorph(from,to).sample(.5);
 assert.equal(middle.edges[0].kind,'hierarchy');
 assert.equal(Object.hasOwn(middle.edges[1],'kind'),false);
 from.edges[0].kind='dependency';to.edges[0].kind='dependency';
 assert.equal(new SceneMorph(from,to).sample(.5).edges[0].kind,'dependency');
});
