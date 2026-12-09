import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo} from '../src/infrastructure/demo.js';
import {describeEntity} from '../src/application/entity-inspector.js';
import {applyCommand} from '../src/application/commands.js';
test('inspector discovers child commands from domain containment rules',()=>{
 const org=createDemo(2,2,2);
 for(const id of ['company','d-0','d-0-t-0','p-0']){
  const m=describeEntity(org,id);assert.deepEqual(m.actions,[{type:'add',parentId:id}]);
  assert.equal(applyCommand(org,{...m.actions[0],id:'new',name:'New'}).get('new').parentId,id);
 }
 assert.equal(describeEntity(org,'p-0').candidates.length,14);
 const branch=describeEntity(org,'d-0');
 assert.ok(branch.candidates.every(n=>!org.pathTo(n.id).some(p=>p.id==='d-0')));
 assert.ok(describeEntity(createDemo(16,16,40),'p-0').candidates.length<=30);
 assert.equal(describeEntity(org,'company').candidates.length,0);
});

test('parent discovery delegates eligibility to Organization and preserves ordered bounded choices',()=>{
 const org=createDemo(8,8,16),id='p-0',parent=org.get(id).parentId;
 const original=org.canMoveTo.bind(org),calls=[];
 org.canMoveTo=(source,target)=>{calls.push([source,target]);return original(source,target);};
 const model=describeEntity(org,id);
 assert.ok(calls.length>0,'inspector must call the domain eligibility rule');
 assert.ok(calls.every(([source])=>source===id));
 assert.equal(model.candidates.length,30);
 assert.equal(model.candidates[0].id,parent);
 const expected=[parent,...[...org.values()].filter(n=>n.id!==parent&&original(id,n.id)).map(n=>n.id)].slice(0,30);
 assert.deepEqual(model.candidates.map(n=>n.id),expected);
 const target=[...org.values()].reverse().find(n=>n.id!==parent&&original(id,n.id));
 const searched=model.findParents(target.name,parent);
 assert.equal(searched[0].id,parent);
 assert.ok(searched.every(n=>original(id,n.id)));
 assert.ok(searched.length<=30);
 assert.deepEqual(model.findParents('no such node',target.id).map(n=>n.id),[target.id]);
});
