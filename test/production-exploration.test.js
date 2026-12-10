import test from 'node:test';
import assert from 'node:assert/strict';
import * as summary from '../src/presentation/exploration-summaries.js';
import * as placement from '../src/presentation/context-toolbar-position.js';

test('branch partition is bounded and retains every descendant',()=>{
  const hierarchy={branches:Array.from({length:5},(_,i)=>({id:String(i),name:'Branch '+i,size:i+1})),total:15,direct:5};
  assert.deepEqual(summary.hierarchyGroups(hierarchy),[
    hierarchy.branches[0],hierarchy.branches[1],{id:null,name:'Other branches (3)',size:12}
  ]);
  assert.equal(summary.hierarchyGroups(hierarchy).reduce((sum,b)=>sum+b.size,0),15);
  assert.deepEqual(summary.hierarchyGroups(null),[]);
});
test('focus width interpolates continuously and stays within the usable viewport',()=>{
  const wide={left:0,right:1000,side:'right'},narrow={left:0,right:270,side:'bottom'};
  assert.equal(placement.explorationShellWidth(wide,0),192);
  assert.equal(placement.explorationShellWidth(wide,1),360);
  assert.equal(placement.explorationShellWidth(wide,.5),276);
  assert.equal(placement.explorationShellWidth(narrow,1),254);
  assert.equal(placement.explorationShellWidth({left:0,right:120,side:'bottom'},0),104);
});
test('a medium right-side viewport retains a subject region',()=>{
  const bounds={left:0,right:520,side:'right'};
  assert.equal(placement.explorationShellWidth(bounds,1),239);
  assert.ok(placement.explorationShellWidth(bounds,.3)<placement.explorationShellWidth(bounds,.7));
});
