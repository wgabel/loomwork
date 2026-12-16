import test from 'node:test';
import assert from 'node:assert/strict';
import {Workspace} from '../src/application/workspace.js';
import {createWorkDemo,createDemo} from '../src/infrastructure/demo.js';
import {ForceStructure} from '../src/canvas/force-structure.js';
import {project} from '../src/canvas/projections.js';
import {pickScene} from '../src/canvas/picking.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {Camera} from '../src/canvas/camera.js';
import {canvasContextActions} from '../src/presentation/canvas-context-menu.js';

for(const view of ['radial','cluster'])test(view+' layer links are ordinary physics leaves with owner-scoped activation',()=>{
  const org=createWorkDemo(),workspace=new Workspace(org),force=new ForceStructure(workspace,view);
  const scene=force.prepare(),owner='d-0';
  const links=scene.nodes.filter(n=>n.parentId===owner&&n.destination);
  assert.deepEqual(links.map(n=>n.destination).sort(),['history','projects']);
  const camera=new Camera(),index=new SpatialIndex(scene.nodes);
  for(const node of links){
    assert.equal(node.kind,'node');
    assert.equal(node.childCount,0);
    assert.equal(org.get(node.id),undefined);
    assert.ok(scene.edges.some(e=>e.from.id===owner&&e.to===node));
    assert.equal(pickScene(scene,index,camera,camera.worldToScreen(node.x,node.y)).id,node.id);
    assert.deepEqual(canvasContextActions('companies',{node,writable:true,pin:'pin'}).map(a=>a.id),[node.destination,'pin']);
  }
  const link=links[0];
  assert.ok(force.beginDrag(link.id));
  force.dragBy(45,34);force.endDrag();
  const moved=force.scene().byId.get(link.id);
  assert.equal(moved.x,link.x+45);
  assert.ok(force.pin(link.id));
  force.toggle(owner);
  assert.ok(!force.scene().byId.has(link.id));
  force.toggle(owner);
  assert.equal(force.prepare().byId.get(link.id).x,moved.x);
  const restored=new ForceStructure(new Workspace(org,workspace.layout,workspace.clusterLayout),view);
  assert.ok(restored.isPinned(link.id));
  assert.ok(!project(workspace,'folder').byId.has(link.id));
  workspace.replaceOrganization(createDemo(3,2,2));
  force.refresh();
  assert.ok(!force.scene().nodes.some(n=>n.destination));
  assert.equal(force.preferences.size,0);
});
