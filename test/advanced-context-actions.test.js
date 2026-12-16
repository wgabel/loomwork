import test from 'node:test';
import assert from 'node:assert/strict';
import {structureContextActions} from '../src/presentation/context-toolbar.js';

test('populated selections never restore removed advanced menu actions',()=>{
  const model={node:{id:'n',name:'Node'},actions:[{type:'add'}],parent:{id:'p'},children:['c'],links:[{id:'l'}],linkCandidates:[{id:'x'}],canAddExternal:true,contextCounts:{projects:2,history:1},work:{canCreateProject:true}};
  assert.deepEqual(structureContextActions(model,true),['edit','add','create-project','create-note','projects','history','explore']);
  assert.deepEqual(structureContextActions(model,false),['projects','history','explore']);
});
