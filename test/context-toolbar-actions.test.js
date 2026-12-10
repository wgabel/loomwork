import test from 'node:test';
import assert from 'node:assert/strict';
import {contextActions,atlasContextActions,atlasAdvancedActions} from '../src/presentation/context-toolbar.js';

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

test('projects and tickets expose compact quick actions and preserve secondary operations',()=>{
 assert.deepEqual(atlasContextActions({kind:'project'},true),['edit-work','add-task','explore','more']);
 assert.deepEqual(atlasContextActions({kind:'ticket'},true),['edit-work','explore','more']);
 assert.deepEqual(atlasContextActions({kind:'ticket'},false),['explore','more']);
 for(const kind of ['project','ticket']){
   assert.deepEqual(atlasAdvancedActions({kind},true).map(action=>action.id),['read-context','edit-color','history']);
   assert.deepEqual(atlasAdvancedActions({kind},false).map(action=>action.id),['read-context']);
 }
});
test('non-work nodes never receive mutation actions without an explicit history layer',()=>{
 assert.deepEqual(atlasContextActions({kind:'meeting'},true),['explore','more']);
 assert.deepEqual(atlasContextActions({kind:'decision'},true),['explore','more']);
 assert.deepEqual(atlasContextActions(null,true),[]);
});

test('fictional history uses the selected source writability, not workspace writability',()=>{
  assert.deepEqual(atlasContextActions({kind:'meeting'},false,'notes'),['explore','more']);
  assert.deepEqual(atlasContextActions({kind:'decision'},false,'notes'),['explore','more']);
});
test('unknown or mismatched layer/entity combinations cannot expose mutations',()=>{
  assert.deepEqual(atlasContextActions({kind:'unknown'},true,'projects'),['explore','more']);
  assert.deepEqual(atlasContextActions({kind:'project'},true,'notes'),['explore','more']);
  assert.deepEqual(atlasContextActions({kind:'ticket'},true,'unknown'),['explore','more']);
  for(const [kind,layer] of [['unknown','projects'],['project','notes'],['ticket','unknown']]){
    assert.deepEqual(atlasAdvancedActions({kind},true,layer).map(action=>action.id),['read-context']);
  }
});
