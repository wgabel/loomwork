import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {organizationFocusCamera} from '../src/canvas/organization-focus.js';
import {ForceStructure} from '../src/canvas/force-structure.js';
import {createPhysicsWorkspace} from '../src/node-physics-lab/fixture.js';
import {descendantMarkerSize} from '../src/node-physics-lab/descendant-marker-size.js';

const xy=n=>({x:n.x,y:n.y});
test('real workspace disclosure and rendering scene use the force engine',()=>{
 const workspace=createPhysicsWorkspace(),force=new ForceStructure(workspace);
 assert.equal(force.scene().byId.has('ux'),false);
 const before=xy(force.scene().byId.get('product'));
 assert.equal(force.toggle('design'),true);
 const scene=force.scene();
 assert.ok(scene.byId.has('ux'));
 assert.deepEqual(xy(scene.byId.get('product')),before);
 assert.ok(scene.edges.some(e=>e.from.id==='design'&&e.to.id==='ux'));
 const fixed=xy(scene.byId.get('design'));force.pin('design');
 assert.equal(force.beginDrag('product'),true);
 const child=xy(force.scene().byId.get('ux'));
 force.dragBy(30,40);
 assert.deepEqual(xy(force.scene().byId.get('design')),fixed);
 const moved=force.scene().byId.get('ux');
 assert.deepEqual(xy(moved),child);
 force.endDrag();force.settle();
 assert.deepEqual(xy(force.scene().byId.get('design')),fixed);
 assert.equal(force.scene().byId.get('design').pinned,true);
 force.toggle('product');force.toggle('product');
 assert.deepEqual(xy(force.scene().byId.get('design')),fixed);
});

for(const view of ['radial','cluster'])test(view+' production adapter persists only explicit world pins and preserves drag boundaries',()=>{
 const workspace=createPhysicsWorkspace(),force=new ForceStructure(workspace,view);
 force.prepare();
 const first=force.scene(),root=xy(first.byId.get('root')),product=xy(first.byId.get('product'));
 assert.equal(force.beginDrag('root'),true);force.dragBy(40,20);force.endDrag();
 assert.equal(workspace.layoutFor(view).size,0);
 assert.deepEqual(xy(force.scene().byId.get('root')),{x:root.x+40,y:root.y+20});
 assert.ok(Math.abs(force.scene().byId.get('product').x-product.x-40)<1e-8);
 force.pin('product');
 const fixed=xy(force.scene().byId.get('product'));
 assert.deepEqual(workspace.layoutFor(view).get('product','root').world,fixed);
 const protectedIds=['design','roadmap','features'];
 const before=protectedIds.map(id=>xy(force.scene().byId.get(id)));
 force.beginDrag('root');force.dragBy(100,-10);
 assert.deepEqual(protectedIds.map(id=>xy(force.scene().byId.get(id))),before);
 force.settle(3);
 assert.deepEqual(xy(force.scene().byId.get('product')),fixed);
 force.endDrag();
 const restored=new ForceStructure(workspace,view);restored.prepare();
 assert.deepEqual(xy(restored.scene().byId.get('product')),fixed);
 assert.equal(restored.scene().byId.get('product').pinned,true);
 restored.toggle('root');restored.toggle('root');restored.prepare();
 assert.deepEqual(xy(restored.scene().byId.get('product')),fixed);
 restored.unpin('product');assert.equal(workspace.layoutFor(view).size,0);
});

test('both spatial views retain their own explicit pin preferences',()=>{
 const w=createPhysicsWorkspace(),radial=new ForceStructure(w,'radial'),cluster=new ForceStructure(w,'cluster');
 radial.pin('product');assert.equal(cluster.isPinned('product'),false);
 assert.equal(w.layoutFor('cluster').size,0);
});

for(const view of ['radial','cluster'])test(view+' force body size does not change semantic selection zoom',()=>{
 const force=new ForceStructure(createPhysicsWorkspace(),view);
 force.toggle('design');
 const scene=force.scene(),camera=new Camera();
 camera.scale=.25;
 for(const [id,bodyRadius,focusRadius,expected] of [
  ['root',32,32,.9],['product',26,22,1.2],['design',26,13,1.8],['ux',19,6,3]
 ]){
  const n=scene.byId.get(id);
  assert.equal(n.radius,bodyRadius);
  assert.equal(n.focusRadius,focusRadius);
  assert.equal(organizationFocusCamera(n,1200,800,camera).scale,expected,id);
 }
});

test('experimental node size represents full branch size and survives disclosure',()=>{
 const w=createPhysicsWorkspace(),force=new ForceStructure(w,'radial',{markerSize:(n,org)=>descendantMarkerSize(org.descendantCount(n.id))});
 const initial=force.scene(),root=initial.byId.get('root'),product=initial.byId.get('product'),design=initial.byId.get('design');
 assert.equal(root.radius,descendantMarkerSize(22).radius);
 assert.equal(product.radius,descendantMarkerSize(6).radius);
 assert.equal(design.radius,descendantMarkerSize(3).radius);
 assert.equal(design.radius,initial.byId.get('operations').radius);
 assert.equal(initial.byId.get('roadmap').radius,12);
 force.toggle('design');assert.equal(force.scene().byId.get('design').radius,design.radius);
 assert.equal(force.scene().byId.get('ux').radius,12);
 force.toggle('root');assert.equal(force.scene().byId.get('root').radius,root.radius);
 force.toggle('root');assert.equal(force.scene().byId.get('product').radius,product.radius);
 const ordinary=new ForceStructure(createPhysicsWorkspace());assert.equal(ordinary.scene().byId.get('root').radius,32);
});
