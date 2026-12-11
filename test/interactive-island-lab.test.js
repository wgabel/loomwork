import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,sceneFor,initialExpanded} from '../src/layout-lab/fixtures.js';
import {packIslandScene,auditIslandLayout} from '../src/canvas/island-placement.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {ProjectionTransition} from '../src/canvas/morph.js';

function setup(name){
 const f=fixture(name,{island:true}),open=initialExpanded(f),packed=packIslandScene(sceneFor(f,open));
 assert.equal(packed.status,'settled');
 const v={camera:{x:0,y:0,scale:1},scene:packed.scene,setScene(s){this.scene=s;}};
 let now=0,report;
 const transition=new ProjectionTransition(v,{now:()=>now,draw(){},onComplete:r=>report=r});
 function toggle(id){
  const before=v.scene,reg=buildIslandRegistry(before);
  if(open.has(id))open.delete(id);else open.add(id);
  const target=sceneFor(f,open);
  transition.start(target,{...v.camera},{strategy:'island-force'});
  let count=0,moved=false;
  while(transition.active&&count++<1500){
   transition.advance(now+=1000/60);
   for(const body of reg.bodies){
    const a=before.byId.get(body.id),b=v.scene.byId.get(body.id);
    if(!b||(b.opacity??1)<1)continue;
    for(const member of body.memberIds){
     const x=before.byId.get(member),y=v.scene.byId.get(member);
     if(!y||(y.opacity??1)<1)continue;
     assert.ok(Math.hypot((y.x-b.x)-(x.x-a.x),(y.y-b.y)-(x.y-a.y))<1e-5,'rigid island '+body.id);
    }
    if(Math.hypot(a.x-b.x,a.y-b.y)>1e-6)moved=true;
    if(body.fixed)assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-6);
   }
  }
  assert.equal(transition.active,false);
  assert.equal(report.relaxation.status,'settled',name+': '+id);
  assert.deepEqual(auditIslandLayout(v.scene,buildIslandRegistry(v.scene).bodies),[]);
  assert.deepEqual(v.scene.nodes.map(n=>n.id),target.nodes.map(n=>n.id));
  const remote=before.byId.get('distant'),next=v.scene.byId.get('distant');
  assert.equal(Math.hypot(remote.x-next.x,remote.y-next.y),0);
  return moved;
 }
 return {f,open,v,toggle};
}
test('independent nested disclosure retains branch identity and remembered descendant expansion',()=>{
 const f=fixture('nested',{island:true}),open=initialExpanded(f);
 assert.ok(!open.has('parent'));assert.ok(open.has('root'));assert.ok(open.has('neighbor'));
 const closed=sceneFor(f,open);
 assert.ok(!closed.byId.has('child-1'));assert.equal(closed.byId.get('parent').childCount,3);
 open.add('parent');const first=sceneFor(f,open);
 assert.ok(first.byId.has('child-1'));assert.ok(!first.byId.has('grandchild-0'));
 assert.equal(first.byId.get('child-1').childCount,2);
 open.add('child-1');assert.ok(sceneFor(f,open).byId.has('grandchild-0'));
 open.delete('parent');assert.ok(!sceneFor(f,open).byId.has('child-1'));
 open.add('parent');assert.ok(sceneFor(f,open).byId.has('grandchild-0'));
});
test('independent parent and nested branch expansions push neighbors and preserve rigid islands',()=>{
 const h=setup('nested');
 assert.equal(h.toggle('parent'),true);
 assert.equal(h.toggle('child-1'),true);
 h.toggle('parent');h.toggle('parent');h.toggle('child-1');
});
test('pinned obstacle remains fixed and independent neighbor toggles settle',()=>{
 const h=setup('pinned');assert.equal(h.toggle('parent'),true);
 h.toggle('neighbor');h.toggle('neighbor');
});
test('playground exposes several independently expandable branches',()=>{
 const h=setup('playground');
 assert.equal(h.toggle('side'),false);
 assert.equal(h.toggle('neighbor'),true);
 assert.equal(h.toggle('parent'),true);
 assert.ok(h.v.scene.byId.has('child-1'));
});

test('playground nested growth never reveals entering grandchildren after a blocked sweep',()=>{
 const f=fixture('playground',{island:true}),open=initialExpanded(f);
 let s=packIslandScene(sceneFor(f,open)).scene,now=0,report;
 const v={camera:{x:0,y:0,scale:1},scene:s,setScene(next){this.scene=next;}};
 const transition=new ProjectionTransition(v,{now:()=>now,draw(){},onComplete:r=>report=r});
 function expand(id){
  open.add(id);transition.start(sceneFor(f,open),{...v.camera},{strategy:'island-force'});
  for(let i=0;i<1500&&transition.active;i++)transition.advance(now+=1000/60);
  assert.equal(transition.active,false);
 }
 expand('parent');assert.equal(report.relaxation.status,'settled');
 expand('child-1');
 // This crowded contact sequence currently exposes a conservative sweep
 // rejection. It may settle after future solver improvements; in either
 // case the gate must not commit an uncertified entering child.
 if(report.relaxation.status==='blocked'){
  assert.ok(report.relaxation.conflicts.length>0);
  assert.equal(v.scene.byId.has('grandchild-0'),false);
  assert.equal(v.scene.byId.has('grandchild-1'),false);
 }else{
  assert.equal(report.relaxation.status,'settled');
  assert.deepEqual(auditIslandLayout(v.scene,buildIslandRegistry(v.scene).bodies),[]);
  assert.ok(v.scene.byId.has('grandchild-0'));
 }
});
