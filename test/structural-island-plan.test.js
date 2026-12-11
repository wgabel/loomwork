import test from 'node:test';
import assert from 'node:assert/strict';
import {createStructuralIslandPlan,projectStructuralIslandPlan,auditIslandLayout} from '../src/canvas/island-placement.js';
import {createIslandDisclosure} from '../src/canvas/island-disclosure.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

function setup(name,mode='radial'){
 const f=fixture(name,{island:true}),full=sceneFor(f,true),result=createStructuralIslandPlan(full,{mode});
 assert.equal(result.status,'settled',name);
 return {f,plan:result.plan,closed:projectStructuralIslandPlan(result.plan,sceneFor(f,false)),open:projectStructuralIslandPlan(result.plan,full)};
}
const xy=n=>[n.x,n.y];
test('nested structural reservations exist before disclosure and are independently disjoint',()=>{
 const {plan,closed,open}=setup('nested');
 const bodies=new Map(plan.bodies.map(b=>[b.id,b]));
 for(const id of ['root','parent','neighbor','child-1'])assert.ok(bodies.has(id));
 assert.ok(!closed.byId.has('child-1'));
 assert.ok(bodies.get('parent').radius>closed.byId.get('parent').radius);
 assert.ok(bodies.get('child-1').radius>open.byId.get('child-1').radius);
 assert.ok(!bodies.get('parent').memberIds.includes('child-1'));
 assert.deepEqual(auditIslandLayout(plan.scene,plan.bodies),[]);
 const a=bodies.get('root'),b=bodies.get('parent'),c=bodies.get('neighbor');
 assert.ok((b.x-a.x)*(c.x-a.x)+(b.y-a.y)*(c.y-a.y)<0);
 assert.equal(closed.nodes.length,5);assert.equal(open.nodes.length,10);
 assert.equal(closed.edges.length,3);
});
test('all radial fixtures use certified structural slots without moving any survivor',()=>{
 for(const name of ['free','collision','pinned','dense','nested','islands','1000','10000']){
  const {plan,closed,open}=setup(name);
  const a=createIslandDisclosure(closed,open).snapshot();
  assert.equal(a.status,'settled',name);assert.equal(a.ticks,0);
  assert.deepEqual(a.conflicts,[]);
  assert.deepEqual(a.bodies.map(b=>b.memberIds),plan.bodies.map(b=>b.memberIds));
  assert.deepEqual(a.visible.nodes.map(n=>n.id),closed.nodes.map(n=>n.id));
  for(const n of closed.nodes)assert.deepEqual(xy(a.endpoint.byId.get(n.id)),xy(n));
  const b=createIslandDisclosure(a.endpoint,closed).snapshot();
  assert.equal(b.status,'settled');assert.equal(b.endpoint.nodes.length,closed.nodes.length);
  assert.deepEqual(b.bodies.map(b=>[b.id,b.x,b.y,b.radius]),a.bodies.map(b=>[b.id,b.x,b.y,b.radius]));
 }
});
test('directional plans also separate all nested reservations',()=>{
 for(const mode of ['horizontal','vertical']){
  const {plan,closed,open}=setup('nested',mode);
  assert.deepEqual(auditIslandLayout(plan.scene,plan.bodies),[]);
  assert.equal(createIslandDisclosure(closed,open).status,'settled');
 }
});
test('structural planning preserves explicit pins and rejects incomplete hierarchy',()=>{
 const {f,plan}=setup('pinned');
 const full=sceneFor(f,true),p=full.byId.get('neighbor');
 assert.deepEqual(xy(plan.scene.byId.get(p.id)),xy(p));
 const incomplete=createStructuralIslandPlan(sceneFor(f,false));
 assert.equal(incomplete.status,'blocked');assert.equal(incomplete.plan,null);
 assert.ok(incomplete.conflicts.some(c=>c.kind==='incomplete-structure'));
});
test('projection rejects stale child counts and footprint changes',()=>{
 const {f,plan}=setup('nested'),target=sceneFor(f,false);
 target.byId.get('parent').childCount++;
 assert.throws(()=>projectStructuralIslandPlan(plan,target));
 const changed=sceneFor(f,false);changed.byId.get('parent').radius++;
 assert.throws(()=>projectStructuralIslandPlan(plan,changed));
});
test('structural disclosure rejects displaced pinned survivors',()=>{
 const {closed,open}=setup('pinned');
 closed.byId.get('neighbor').x+=1;
 const a=createIslandDisclosure(closed,open).snapshot();
 assert.equal(a.status,'blocked');assert.equal(a.endpoint,null);
 assert.ok(a.conflicts.some(c=>c.kind==='structural-pin-mismatch'));
});
