import test from 'node:test';
import assert from 'node:assert/strict';
import {contextActions,atlasContextActions} from '../src/presentation/context-toolbar.js';

const model=(actions=[],canAddExternal=false)=>({node:{id:'selected',name:'Selected'},actions,canAddExternal,work:{canCreateProject:true}});
test('editable nodes expose rename, child creation, project creation, note creation and navigation',()=>{
  assert.deepEqual(contextActions(model([{type:'add'}]),true),['edit','add','create-project','create-note','focus']);
  assert.deepEqual(contextActions(model([{type:'add'}]),false),['focus']);
  assert.deepEqual(contextActions(model([],true),true),['edit','create-project','create-note','focus']);
});
test('atlas selections do not expose More or secondary actions',()=>{
  assert.deepEqual(atlasContextActions({kind:'project'},true),['edit-work','add-task','explore']);
  assert.deepEqual(atlasContextActions({kind:'ticket'},true),['edit-work','explore']);
  assert.deepEqual(atlasContextActions({kind:'ticket'},false),['explore']);
  for(const kind of ['note','meeting','decision']){
    assert.deepEqual(atlasContextActions({kind},true,'notes'),['edit-history','explore']);
    assert.deepEqual(atlasContextActions({kind},false,'notes'),['explore']);
  }
  for(const [kind,layer] of [['unknown','projects'],['project','notes'],['ticket','unknown']])
    assert.deepEqual(atlasContextActions({kind},true,layer),['explore']);
  assert.deepEqual(atlasContextActions(null,true),[]);
});
