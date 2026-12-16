import test from 'node:test';
import assert from 'node:assert/strict';
import {structureContextActions} from '../src/presentation/context-toolbar.js';

test('project and note creation are explicit while root and task creation stay out of Structure quick actions',()=>{
  const model={node:{id:'root',name:'Root'},actions:[{type:'add'}],canAddExternal:true,work:{canCreateProject:true,canCreateItem:true}};
  assert.deepEqual(structureContextActions(model,true),['edit','add','create-project','create-note','explore']);
});

test('read-only selections expose neither creation action; project eligibility is honored',()=>{
  const model={node:{id:'n',name:'Node'},actions:[],work:{canCreateProject:false}};
  assert.deepEqual(structureContextActions(model,true),['edit','create-note','explore']);
  assert.deepEqual(structureContextActions(model,false),['explore']);
});
