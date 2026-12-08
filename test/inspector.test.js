import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../src/infrastructure/demo.js';
import {describeEntity} from '../src/application/entity-inspector.js';
import {applyCommand} from '../src/application/commands.js';
test('inspector discovers child commands from domain containment rules',()=>{
 const org=createDemo(2,2,2);
 for(const [id,kind] of [['company','department'],['d-0','team'],['d-0-t-0','person']]){
  const m=describeEntity(org,id);assert.deepEqual(m.actions,[{type:'add',kind,parentId:id}]);
  assert.equal(applyCommand(org,{...m.actions[0],id:'new',name:'New'}).get('new').parentId,id);
 }
 assert.deepEqual(describeEntity(org,'p-0').actions,[]);
 assert.equal(describeEntity(org,'p-0').candidates.length,4);
 assert.equal(describeEntity(org,'company').candidates.length,0);
});
