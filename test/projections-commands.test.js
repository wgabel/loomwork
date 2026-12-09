import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../src/infrastructure/demo.js';
import {Workspace} from '../src/application/workspace.js';
import {applyCommand} from '../src/application/commands.js';
import {project} from '../src/canvas/projections.js';
import {interpolateScene} from '../scripts/test-support/morph-reference.mjs';

test('projections share identity, hierarchy, and selection; folder is preorder',()=>{
  const workspace=new Workspace(createDemo(2,2,2));workspace.expandAll();workspace.select('p-0');
  const radial=project(workspace,'radial'),folder=project(workspace,'folder');
  assert.deepEqual(radial.nodes.map(n=>n.id).sort(),folder.nodes.map(n=>n.id).sort());
  assert.equal(folder.nodes[0].id,'company');assert.equal(folder.nodes[3].id,'p-0');
  assert.equal(folder.byId.get('p-0').x,108);
  for(const scene of [radial,folder]){
    assert.equal(scene.byId.get('d-0').parentName,'Loomwork Company');
    assert.equal(scene.byId.get('p-0').parentName,'Engineering 1');
    assert.equal(scene.byId.get('company').parentName,undefined);
  }
  const mid=interpolateScene(radial,folder,0.5);
  assert.equal(mid.table,0.5);assert.equal(mid.nodes.length,radial.nodes.length);
  assert.equal(mid.byId.get('p-0').x,(radial.byId.get('p-0').x+folder.byId.get('p-0').x)/2);
  assert.equal(interpolateScene(radial,folder,0),radial);
  assert.equal(interpolateScene(radial,folder,1),folder);
  assert.equal(workspace.selectedId,'p-0');
});
test('shared commands are immutable and enforce acyclic containment',()=>{
  const original=createDemo(2,2,2);
  const added=applyCommand(original,{type:'add',id:'person-x',name:'Alex',parentId:'d-0-t-0'});
  assert.equal(original.get('person-x'),undefined);
  assert.equal(added.get('person-x').name,'Alex');
  const renamed=applyCommand(added,{type:'rename',id:'person-x',name:'Morgan'});
  const moved=applyCommand(renamed,{type:'move',id:'person-x',parentId:'d-1-t-0'});
  assert.equal(moved.get('person-x').name,'Morgan');assert.equal(moved.get('person-x').parentId,'d-1-t-0');
  assert.equal(applyCommand(moved,{type:'move',id:'person-x',parentId:'company'}).get('person-x').parentId,'company');
  assert.throws(()=>applyCommand(moved,{type:'move',id:'d-1',parentId:'person-x'}),/cycle/i);
  assert.throws(()=>applyCommand(moved,{type:'add',id:'person-x',name:'Duplicate',parentId:'d-0-t-0'}));
  const workspace=new Workspace(original);workspace.focus('d-0-t-0');workspace.replaceOrganization(added);
  assert.equal(workspace.selectedId,'d-0-t-0');assert.ok(project(workspace,'folder').byId.has('person-x'));
});

test('independent reference interpolator is not exposed by production projections',async()=>{
 const production=await import('../src/canvas/projections.js');
 assert.equal(Object.hasOwn(production,'interpolateScene'),false,'test oracle must not be a production export');
});
