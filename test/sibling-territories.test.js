import test from 'node:test';
import assert from 'node:assert/strict';
import {incrementalDisclosure} from '../src/canvas/incremental-disclosure.js';
import {sceneFor} from '../src/layout-lab/fixtures.js';
import {Workspace} from '../src/application/workspace.js';
import {StructureScenes} from '../src/canvas/structure-scenes.js';
import {createDemo} from '../src/infrastructure/demo.js';
import {project} from '../src/canvas/projections.js';
import {placementFor} from '../src/canvas/manual-layout.js';
import {siblingTerritories} from '../src/canvas/sibling-territories.js';
const n=(id,parentId,x,y,radius=10,pinned=false)=>({id,parentId,x,y,radius,pinned,root:parentId===null,name:id,kind:'node'});
const xy=n=>[n.x,n.y];
function gap(a,b){return Math.hypot(a.x-b.x,a.y-b.y)-a.radius-b.radius;}
function assertSeparate(s,a,b){
 // Independent oracle: each center-to-child segment (with its marker
 // radii) is contained in the reserved territory. Test foreign markers
 // against those segments, not the implementation's enclosing shape.
 const members=id=>[s.byId.get(id),...s.edges.filter(e=>e.from.id===id).map(e=>e.to)];
 for(const [owner,foreign] of [[a,b],[b,a]]){
  const [p,...children]=members(owner);
  for(const c of children)for(const m of members(foreign)){
   const dx=c.x-p.x,dy=c.y-p.y,d2=dx*dx+dy*dy;
   const t=d2?Math.max(0,Math.min(1,((m.x-p.x)*dx+(m.y-p.y)*dy)/d2)):0;
   const distance=Math.hypot(m.x-p.x-dx*t,m.y-p.y-dy*t);
   assert.ok(distance+1e-5>=m.radius+Math.min(p.radius,c.radius)+16,owner+' territory contains '+m.id);
  }
 }
}
function example(angle=0,pinned=false){
 const rotate=o=>({...o,x:o.x*Math.cos(angle)-o.y*Math.sin(angle),y:o.x*Math.sin(angle)+o.y*Math.cos(angle)});
 // The incoming edge of A points right. B is already expanded, with
 // markers that are individually clear of A's new children; its empty
 // interior intersects A's right-hand spoke.
 const records=[n('root',null,-220,0,20),n('a','root',0,0,18),n('b','root',120,0,12,pinned),
  n('b1','b',120,-65,8),n('b2','b',120,65,8),n('remote',null,1000,1000,12)].map(rotate);
 const entering=[n('a1','a',0,0,10),n('a2','a',0,0,10),n('a3','a',0,0,10)].map(rotate);
 return {records,entering};
}
test('territory collision moves an entire obstructing family even without marker overlap',()=>{
 const f=example(),before=sceneFor(f,false),target=sceneFor(f,true);
 const after=incrementalDisclosure(before,target);
 assert.deepEqual(xy(after.byId.get('root')),xy(before.byId.get('root')));
 assert.deepEqual(xy(after.byId.get('a')),xy(before.byId.get('a')));
 assert.deepEqual(xy(after.byId.get('remote')),xy(before.byId.get('remote')));
 assert.notDeepEqual(xy(after.byId.get('b')),xy(before.byId.get('b')));
 assertSeparate(after,'a','b');
 const delta=after.byId.get('b').x-before.byId.get('b').x,dy=after.byId.get('b').y-before.byId.get('b').y;
 for(const id of ['b1','b2']){assert.ok(Math.abs(after.byId.get(id).x-before.byId.get(id).x-delta)<1e-7);assert.ok(Math.abs(after.byId.get(id).y-before.byId.get(id).y-dy)<1e-7);}
 assert.equal(after.disclosure.conflicts.length,0);
});
test('foreign territory is kept clear for rotated disclosures; repeated collapse is stable',()=>{
 for(let i=0;i<24;i++){
  const f=example(i*Math.PI/12),before=sceneFor(f,false),target=sceneFor(f,true);
  const a=incrementalDisclosure(before,target),closed=incrementalDisclosure(a,before),again=incrementalDisclosure(closed,target);
  assertSeparate(a,'a','b');assertSeparate(again,'a','b');
  for(const node of closed.nodes)assert.deepEqual(xy(node),xy(a.byId.get(node.id)));
  for(const node of again.nodes)assert.ok(gap(node,a.byId.get(node.id))<=0&&Math.hypot(node.x-a.byId.get(node.id).x,node.y-a.byId.get(node.id).y)<1e-5);
 }
});
test('production adjacent expanded families use exclusive territories',()=>{
 for(const view of ['radial','cluster']){
  const w=new Workspace(createDemo(2,2,3)),h=new StructureScenes();
  h.build(w,view,'initial');w.toggle('d-0-t-0');h.build(w,view,'branch');
  w.toggle('d-0-t-1');const after=h.build(w,view,'branch');
  assertSeparate(after,'d-0-t-0','d-0-t-1');
  assert.equal(after.disclosure.conflicts.length,0);
 }
});

test('local envelopes contain all immediate markers and have exclusive clearance',()=>{
 const f=example(),before=sceneFor(f,false),after=incrementalDisclosure(before,sceneFor(f,true));
 const parents=new Map(after.edges.map(e=>[e.to.id,e.from.id]));
 const islands=siblingTerritories(after.nodes,parents);
 for(const island of islands){
  for(const marker of after.nodes.filter(n=>n.id===island.id||parents.get(n.id)===island.id))
   assert.ok(Math.hypot(island.x-marker.x,island.y-marker.y)+marker.radius<=island.radius+1e-6);
 }
 const a=islands.find(t=>t.id==='a'),b=islands.find(t=>t.id==='b');
 assert.ok(gap(a,b)>=16-1e-6);
});
test('opposing fixed families report an unresolved territory without moving a pin',()=>{
 const f=example(0,true);f.records.find(n=>n.id==='a').pinned=true;
 const before=sceneFor(f,false),after=incrementalDisclosure(before,sceneFor(f,true));
 assert.ok(after.disclosure.conflicts.some(c=>c.kind==='unresolved-territory'));
 for(const node of before.nodes)assert.deepEqual(xy(after.byId.get(node.id)),xy(node));
});
test('infeasible pinned disclosure is rejected atomically; focus restores selection and collapse state',()=>{
 for(const view of ['radial','cluster']){
  const w=new Workspace(createDemo(2,2,3)),h=new StructureScenes(),cold=project(w,view);
  const a='d-0-t-0',b='d-0-t-1',p=cold.byId.get('d-0');
  for(const [id,x] of [[a,1000],[b,1120]]){
   const node=cold.byId.get(id);
   w.layoutFor(view).set(placementFor(cold,w.organization,node,p.x+x-node.x,p.y-node.y));
  }
  h.build(w,view,'initial');
  let accepted;
  assert.equal(w.toggle(a,()=>Boolean(accepted=h.build(w,view,'branch',{rejectTerritory:true}))),true);
  assert.equal(accepted.disclosure.conflicts.length,0);
  assert.equal(w.toggle(b,()=>Boolean(h.build(w,view,'branch',{rejectTerritory:true}))),false);
  assert.equal(w.isCollapsed(b),true);
  assert.equal(w.focus(b,()=>Boolean(h.build(w,view,'focus',{rejectTerritory:true}))),false);
  assert.equal(w.selectedId,'company');assert.equal(w.isCollapsed(b),true);
  const after=h.build(w,view,'update');
  assert.deepEqual(after.nodes.map(n=>[n.id,...xy(n)]),accepted.nodes.map(n=>[n.id,...xy(n)]));
 }
});
