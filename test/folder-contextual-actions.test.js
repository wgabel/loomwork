import test from 'node:test';
import assert from 'node:assert/strict';
import * as toolbar from '../src/presentation/context-toolbar.js';

const model={node:{id:'node',name:'Node'},actions:[{type:'add'}],parent:{id:'parent'},children:['child'],links:[],linkCandidates:[],canAddExternal:false};
test('Folder quick actions retain editing and hierarchy navigation without spatial exploration',()=>{
  assert.deepEqual(toolbar.structureContextActions(model,true,{spatial:false}),['edit','add','focus','more']);
  assert.deepEqual(toolbar.structureContextActions(model,true,{spatial:true}),['edit','add','explore','more']);
  assert.deepEqual(toolbar.structureContextActions(model,false,{spatial:false}),['focus','more']);
  assert.ok(toolbar.advancedContextActions(model,{writable:true,spatial:false}).some(a=>a.id==='edit-color'));
});
test('branch disclosure is available explicitly, including in read-only Folder',()=>{
  const actions=(collapsed)=>toolbar.advancedContextActions(model,{writable:false,spatial:false,collapsed});
  assert.equal(actions(true).find(a=>a.id==='toggle-children').label,'Expand children');
  assert.equal(actions(false).find(a=>a.id==='toggle-children').label,'Collapse children');
  assert.ok(!actions(false).some(a=>a.id==='placement'||a.id==='full-properties'));
});
test('leaf nodes do not offer branch disclosure',()=>{
  assert.ok(!toolbar.advancedContextActions({...model,children:[]},{writable:true,spatial:true}).some(a=>a.id==='toggle-children'));
});
