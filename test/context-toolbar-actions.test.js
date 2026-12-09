import test from 'node:test';
import assert from 'node:assert/strict';
import {contextActions,atlasContextActions} from '../src/presentation/context-toolbar.js';

const model=(kind,actions=[],canAddExternal=false)=>({node:{id:'selected',name:'Selected',kind},actions,canAddExternal});
const department=model('department',[{type:'add',kind:'team',parentId:'selected'}]);
test('editable department exposes discovered creation and navigation actions',()=>{
  assert.deepEqual(contextActions(department,true),['edit','add','focus','more']);
});
test('read-only organization exposes only navigation and details',()=>{
  assert.deepEqual(contextActions(department,false),['focus','more']);
});
test('all nodes may expose the same actions, including legacy leaf kinds',()=>{
  assert.deepEqual(contextActions(model('person',[{type:'add',kind:'node',parentId:'selected'}]),true),['edit','add','focus','more']);
});
test('external creation capability is supplied by the query',()=>{
  assert.deepEqual(contextActions(model('company',[],true),true),['edit','add','focus','more']);
  assert.deepEqual(contextActions(model('company'),true),['edit','focus','more']);
});

test('projects and tickets expose only implemented work actions',()=>{
 assert.deepEqual(atlasContextActions({kind:'project'},true),['edit-work','add-task','history','more']);
 assert.deepEqual(atlasContextActions({kind:'ticket'},true),['edit-work','history','more']);
 assert.deepEqual(atlasContextActions({kind:'ticket'},false),['more']);
});
test('fictional history remains read-only even in a writable workspace',()=>{
 assert.deepEqual(atlasContextActions({kind:'meeting'},true),['more']);
 assert.deepEqual(atlasContextActions({kind:'decision'},true),['more']);
 assert.deepEqual(atlasContextActions(null,true),[]);
});
