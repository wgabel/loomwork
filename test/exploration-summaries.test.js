import test from 'node:test';
import assert from 'node:assert/strict';
import * as model from '../src/labs/exploration-model.js';

test('hierarchy uses actual branch sizes and omits identity/type repetition',()=>{
  const summary=model.explorationSummaries({children:[{id:'a',name:'A',size:3},{id:'b',name:'B',size:1}],descendantCount:4});
  assert.deepEqual(summary,[{kind:'hierarchy',direct:2,total:4,branches:[{id:'a',name:'A',size:3},{id:'b',name:'B',size:1}]}]);
});
test('absent data does not create empty charts or fictional metrics',()=>{
  assert.deepEqual(model.explorationSummaries({children:[],descendantCount:0}),[]);
  assert.deepEqual(model.explorationSummaries({children:[{id:'a',name:'A',size:0}],descendantCount:1}),[]);
});
test('known aspects have stable order and no invented progress',()=>{
  const summaries=model.explorationSummaries({children:[],descendantCount:0,projects:2,history:4,links:1});
  assert.deepEqual(summaries,[{kind:'relationships',count:1},{kind:'projects',count:2},{kind:'history',count:4}]);
  assert.deepEqual(model.explorationSummaries({projects:-1,history:NaN,links:0}),[]);
});
