import test from 'node:test';
import assert from 'node:assert/strict';
import {ForceStructure} from '../src/canvas/force-structure.js';
import {createPhysicsWorkspace} from '../src/node-physics-lab/fixture.js';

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
 assert.ok(Math.abs(moved.x-child.x-30)<1e-8&&Math.abs(moved.y-child.y-40)<1e-8);
 force.endDrag();force.settle();
 assert.deepEqual(xy(force.scene().byId.get('design')),fixed);
 assert.equal(force.scene().byId.get('design').pinned,true);
 force.toggle('product');force.toggle('product');
 assert.deepEqual(xy(force.scene().byId.get('design')),fixed);
});
