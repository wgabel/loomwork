import test from 'node:test';
import assert from 'node:assert/strict';
import * as toolbar from '../src/presentation/context-toolbar.js';

const model={parent:{id:'parent'},children:['child'],links:[{id:'link'}],linkCandidates:[],canAddExternal:false};
const actions=(m,writable,spatial=true)=>toolbar.advancedContextActions(m,{writable,spatial}).map(a=>a.id);
test('advanced operations are progressively disclosed by actual entity eligibility',()=>{
  assert.equal(typeof toolbar.advancedContextActions,'function');
  assert.deepEqual(actions(model,true),['edit-color','focus','move','relationships','placement','children','toggle-children','entity-details','refresh']);
  assert.deepEqual(actions({...model,parent:null,children:[],links:[],canAddExternal:true},true),['edit-color','focus','add-root','placement','entity-details','refresh']);
});
test('read-only still permits navigation, relationship reading and local placement',()=>{
  assert.deepEqual(actions(model,false),['focus','relationships','placement','children','toggle-children','entity-details']);
  assert.deepEqual(actions({...model,parent:null,children:[],links:[],linkCandidates:[{id:'x'}]},false,false),['entity-details']);
});
test('nonspatial views do not offer placement',()=>{
  assert.deepEqual(actions(model,true,false),['edit-color','move','relationships','children','toggle-children','entity-details','refresh']);
});
