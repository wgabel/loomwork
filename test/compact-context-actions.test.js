import test from 'node:test';
import assert from 'node:assert/strict';
import * as toolbar from '../src/presentation/context-toolbar.js';
import * as summaries from '../src/presentation/exploration-summaries.js';

const model={node:{id:'n',name:'Node'},parent:{id:'p'},actions:[{type:'add'}],children:['c'],links:[],linkCandidates:[],contextCounts:{projects:2,history:1},work:{canCreateProject:true}};
test('Structure and atlas quick actions omit the secondary menu',()=>{
  assert.deepEqual(toolbar.structureContextActions(model,true),['edit','add','create-project','create-note','projects','history','explore']);
  assert.deepEqual(toolbar.structureContextActions(model,true,{spatial:false}),['edit','add','create-project','create-note','projects','history','focus']);
  assert.deepEqual(toolbar.atlasContextActions({kind:'project'},true,'projects'),['edit-work','add-task','explore']);
});
test('open work partition counts blocked only once and omits completed tasks',()=>{
  assert.deepEqual(summaries.openWorkSummary([{status:'todo'},{status:'in-progress'},{status:'todo',blocked:true},{status:'done'}]),{kind:'open-work',total:3,groups:[{id:'todo',count:1},{id:'in-progress',count:1},{id:'blocked',count:1}]});
  assert.equal(summaries.openWorkSummary([{status:'done'}]),null);
});
test('history reference groups deduplicate identities and omit empty categories',()=>{
  assert.deepEqual(summaries.historyReferenceSummary([{type:'node',id:'n'},{type:'node',id:'n'},{type:'project',id:'p'},{type:'ticket',id:'t'}]),{kind:'history-references',groups:[{id:'node',count:1},{id:'project',count:1},{id:'ticket',count:1}]});
  assert.equal(summaries.historyReferenceSummary([]),null);
});
