import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasContextActions} from '../src/presentation/canvas-context-menu.js';
const ids=(layer,options)=>canvasContextActions(layer,options).map(a=>a.id);
const node={id:'n',name:'Node'},model={node,canDelete:true,actions:[{type:'add'}],work:{canCreateProject:true}};
test('empty canvas exposes the same creation menu contract in every layer',()=>{
  assert.deepEqual(ids('companies',{writable:true}),['add-root']);
  assert.deepEqual(ids('projects',{writable:true}),['create-project']);
  assert.deepEqual(ids('notes',{writable:true}),['create-note']);
  for(const layer of ['companies','projects','notes'])assert.deepEqual(ids(layer,{writable:false}),[]);
});
test('node menus reuse contextual actions and expose the existing placement action explicitly',()=>{
  assert.deepEqual(ids('companies',{node,model,writable:true,pin:'pin'}),['edit','add','create-project','create-note','explore','pin','delete-node']);
  assert.deepEqual(ids('companies',{node,model,writable:false,pin:'unpin'}),['explore','unpin']);
  assert.deepEqual(ids('projects',{node:{kind:'project'},writable:true}),['edit-work','add-task','create-note','explore','delete-project']);
  assert.deepEqual(ids('projects',{node:{kind:'ticket'},writable:true}),['edit-work','create-note','explore','delete-task']);
  assert.deepEqual(ids('notes',{node:{kind:'meeting'},writable:true}),['edit-history','read-context','delete-note','explore']);
});
test('example records remain read-only and structural projection anchors are not work nodes',()=>{
  assert.deepEqual(ids('projects',{node:{kind:'ticket'},writable:false}),['explore']);
  assert.deepEqual(ids('notes',{node:{kind:'note'},writable:false}),['read-context','explore']);
  assert.deepEqual(ids('projects',{node:{kind:'structure'},writable:true}),[]);
});

test('project disclosure is available from the shared keyboard context menu even when read-only',()=>{
  for(const collapsed of [false,true]){
    const actions=canvasContextActions('projects',{node:{kind:'project',total:3,collapsed},writable:false});
    assert.deepEqual(actions.at(-1),{id:'toggle-project',label:collapsed?'Expand tasks':'Collapse tasks'});
  }
  assert.ok(!ids('projects',{node:{kind:'project',total:0},writable:true}).includes('toggle-project'));
});

test('last root does not offer deletion',()=>{
 assert.ok(!ids('companies',{node,model:{...model,canDelete:false},writable:true}).includes('delete-node'));
});

test('Structure branches expose exactly the current disclosure action, including in read-only demos',()=>{
  for(const writable of [false,true])for(const collapsed of [false,true]){
    const target={node:{...node,collapsed},model:{...model,children:['child']},writable};
    const actions=ids('companies',target);
    assert.deepEqual(actions.filter(id=>id==='expand'||id==='collapse'),[collapsed?'expand':'collapse']);
    assert.ok(!ids('companies',{...target,model:{...model,children:[]}}).includes(collapsed?'expand':'collapse'));
  }
});
