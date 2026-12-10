import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {describeEntity} from '../src/application/entity-inspector.js';

test('entity focus counts include hidden descendants but not other roots',()=>{
  const org=new Organization([
    {id:'root',name:'Root',parentId:null},
    {id:'a',name:'A',parentId:'root'},
    {id:'b',name:'B',parentId:'root'},
    {id:'aa',name:'AA',parentId:'a'},
    {id:'other',name:'Other',parentId:null},
    {id:'oa',name:'OA',parentId:'other'}
  ]);
  assert.equal(org.descendantCount('root'),3);
  assert.equal(org.descendantCount('a'),1);
  assert.equal(org.descendantCount('b'),0);
  assert.equal(org.descendantCount('other'),1);
  assert.equal(org.descendantCount('missing'),0);
  const model=describeEntity(org,'root');
  assert.equal(model.children.length,2);
  assert.equal(model.descendantCount,3);
});
