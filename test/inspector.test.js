import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../src/infrastructure/demo.js';
import {describeEntity} from '../src/application/entity-inspector.js';
import {applyCommand} from '../src/application/commands.js';
test('inspector discovers child commands from domain containment rules',()=>{
 const org=createDemo(2,2,2);
 for(const id of ['company','d-0','d-0-t-0','p-0']){
  const m=describeEntity(org,id);assert.deepEqual(m.actions,[{type:'add',kind:'node',parentId:id}]);
  assert.equal(applyCommand(org,{...m.actions[0],id:'new',name:'New'}).get('new').parentId,id);
 }
 assert.equal(describeEntity(org,'p-0').candidates.length,14);
 const branch=describeEntity(org,'d-0');
 assert.ok(branch.candidates.every(n=>!org.pathTo(n.id).some(p=>p.id==='d-0')));
 assert.ok(describeEntity(createDemo(16,16,40),'p-0').candidates.length<=30);
 assert.equal(describeEntity(org,'company').candidates.length,0);
});
