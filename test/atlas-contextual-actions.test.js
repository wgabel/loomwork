import test from 'node:test';
import assert from 'node:assert/strict';
import * as toolbar from '../src/presentation/context-toolbar.js';

test('editable projects and tasks expose compact edit and task actions',()=>{
  assert.deepEqual(toolbar.atlasContextActions({kind:'project'},true,'projects'),['edit-work','add-task','explore','more']);
  assert.deepEqual(toolbar.atlasContextActions({kind:'ticket'},true,'projects'),['edit-work','explore','more']);
});
test('history editing uses explicit edit and read actions for every entry kind',()=>{
  for(const kind of ['note','decision','meeting']){
    assert.deepEqual(toolbar.atlasContextActions({kind},true,'notes'),['edit-history','explore','more']);
    assert.deepEqual(toolbar.atlasContextActions({kind},false,'notes'),['explore','more']);
  }
});
test('read-only work remains explorable without mutations',()=>{
  assert.deepEqual(toolbar.atlasContextActions({kind:'project'},false,'projects'),['explore','more']);
  assert.deepEqual(toolbar.atlasContextActions(null,true,'notes'),[]);
});
