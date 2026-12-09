import test from 'node:test';
import assert from 'node:assert/strict';
import {contextActions} from '../src/presentation/context-toolbar.js';

const model=(kind,actions=[],canAddExternal=false)=>({node:{id:'selected',name:'Selected',kind},actions,canAddExternal});
const department=model('department',[{type:'add',kind:'team',parentId:'selected'}]);
test('editable department exposes discovered creation and navigation actions',()=>{
  assert.deepEqual(contextActions(department,true),['edit','add','focus','more']);
});
test('read-only organization exposes only navigation and details',()=>{
  assert.deepEqual(contextActions(department,false),['focus','more']);
});
test('person has no invented child creation or subtree focus action',()=>{
  assert.deepEqual(contextActions(model('person'),true),['edit','more']);
});
test('external creation capability is supplied by the query',()=>{
  assert.deepEqual(contextActions(model('company',[],true),true),['edit','add','focus','more']);
  assert.deepEqual(contextActions(model('company'),true),['edit','focus','more']);
});
