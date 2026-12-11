import test from 'node:test';
import assert from 'node:assert/strict';
import {StructureScenes,structureMotionStrategy} from '../src/canvas/structure-scenes.js';
import {createLaboratoryWorkspace} from '../src/layout-lab/workspace-fixtures.js';
import {project} from '../src/canvas/projections.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {auditIslandLayout} from '../src/canvas/island-placement.js';
import {ProjectionTransition} from '../src/canvas/morph.js';

const xy=n=>[n.x===0?0:n.x,n.y===0?0:n.y];
function assertNoForeignMarkerOnEdge(scene){
 for(const e of scene.edges){
  const dx=e.to.x-e.from.x,dy=e.to.y-e.from.y,l=dx*dx+dy*dy;
  for(const n of scene.nodes){
   if(n.id===e.from.id||n.id===e.to.id)continue;
   const t=l?((n.x-e.from.x)*dx+(n.y-e.from.y)*dy)/l:0;
   if(t>0&&t<1)assert.ok(Math.hypot(n.x-e.from.x-t*dx,n.y-e.from.y-t*dy)>=n.radius-1e-6,e.from.id+' → '+e.to.id+' crosses '+n.id);
  }
 }
}
test('laboratory workspace contains only domain records and explicit pin preferences',()=>{
 const w=createLaboratoryWorkspace('pinned');
 assert.equal(w.organization.get('neighbor').parentId,'root');
 assert.equal(w.isCollapsed('parent'),true);
 assert.equal(w.isCollapsed('neighbor'),false);
 for(const n of w.organization.values())assert.deepEqual(Object.keys(n).sort(),['id','name','parentId']);
 assert.equal(w.layoutFor('radial').size,1);
 assert.equal(w.layoutFor('cluster').size,1);
});
test('production laboratory uses the identical StructureScenes projection and transition policy',()=>{
 for(const view of ['radial','cluster']){
  const w=createLaboratoryWorkspace('nested'),history=new StructureScenes();
  const closed=history.build(w,view,'initial');
  assert.deepEqual(closed.nodes,project(w,view).nodes);
  assert.equal(structureMotionStrategy(view,'branch'),'endpoint-pd');
  assert.equal(structureMotionStrategy(view,'view'),'bounded-smoothstep');
  w.toggle('parent');
  const open=history.build(w,view,'branch',{rejectTerritory:true});
  assert.ok(open);
  assert.ok(open.byId.has('child-1'));assert.ok(!open.byId.has('grandchild-0'));
 }
});
test('shared candidate cold placement uses angular branch slots and complete production marker metadata',()=>{
 for(const view of ['radial','cluster']){
  const w=createLaboratoryWorkspace('pinned'),h=new StructureScenes();
  const s=h.build(w,view,'initial',{islands:true});
  assert.ok(s);
  assert.deepEqual(auditIslandLayout(s,buildIslandRegistry(s).bodies),[]);
  assertNoForeignMarkerOnEdge(s);
  const original=project(w,view);
  for(const n of s.nodes){
   const o=original.byId.get(n.id);
   assert.equal(n.radius,o.radius);assert.equal(n.childCount,o.childCount);
   assert.equal(n.name,o.name);assert.equal(n.pinned,o.pinned);
   if(n.pinned)assert.deepEqual(xy(n),xy(o));
  }
  assert.equal(structureMotionStrategy(view,'branch',{islands:true}),'island-force');
 }
});
test('shared candidate prepares independent nested disclosure targets from Workspace and uses the existing transition',()=>{
 const w=createLaboratoryWorkspace('nested'),h=new StructureScenes();
 const initial=h.build(w,'cluster','initial',{islands:true});
 const v={camera:{x:0,y:0,scale:1},scene:initial,setScene(s){this.scene=s;}};
 let now=0,report;
 const transition=new ProjectionTransition(v,{now:()=>now,draw(){},onComplete:r=>report=r});
 for(const id of ['parent','child-1','parent','parent']){
  assert.ok(w.toggle(id));
  const target=h.build(w,'cluster','branch',{islands:true});
  const strategy=structureMotionStrategy('cluster','branch',{islands:true});
  transition.start(target,{...v.camera},{strategy});
  for(let i=0;i<1500&&transition.active;i++)transition.advance(now+=1000/60);
  assert.equal(transition.active,false);
  assert.equal(report.relaxation.status,'settled',id);
  assert.deepEqual(v.scene.nodes.map(n=>n.id),target.nodes.map(n=>n.id));
  assert.deepEqual(auditIslandLayout(v.scene,buildIslandRegistry(v.scene).bodies),[]);
 }
});
