import test from 'node:test';
import assert from 'node:assert/strict';
import {structureContextActions} from '../src/presentation/context-toolbar.js';
const model={node:{id:'node',name:'Node'},actions:[{type:'add'}],parent:{id:'parent'},children:['child'],links:[],linkCandidates:[],canAddExternal:false,work:{canCreateProject:true}};
test('Folder retains rename, child creation and focus without More',()=>{
  assert.deepEqual(structureContextActions(model,true,{spatial:false}),['edit','add','create-project','create-note','focus']);
  assert.deepEqual(structureContextActions(model,false,{spatial:false}),['focus']);
});
