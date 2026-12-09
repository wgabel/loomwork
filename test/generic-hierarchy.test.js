import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {applyCommand} from '../src/application/commands.js';
import {describeEntity} from '../src/application/entity-inspector.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {labelCandidates} from '../src/canvas/labels.js';
import {Camera} from '../src/canvas/camera.js';

const root={id:'bike',name:'Bike',parentId:null};
function bike(){
 let org=new Organization([root]);
 for(const [id,name,parentId] of [['wheel1','Wheel 1','bike'],['wheel2','Wheel 2','bike'],['rubber','Rubber','wheel1'],['screw1','Screw 1','rubber'],['screw2','Screw 2','rubber'],['washer','Washer','screw1']]){
  org=applyCommand(org,{type:'add',id,name,parentId});
 }
 return org;
}
test('arbitrary untyped hierarchies support children at any depth',()=>{
 const org=bike();
 assert.equal(org.rootId,'bike');
 assert.deepEqual(org.get('washer'),{id:'washer',name:'Washer',parentId:'screw1'});
 assert.deepEqual(org.pathTo('washer').map(n=>n.name),['Bike','Wheel 1','Rubber','Screw 1','Washer']);
 assert.equal(org.depthOf('washer'),4);
 assert.deepEqual(describeEntity(org,'washer').actions,[{type:'add',parentId:'washer'}]);
 const moved=applyCommand(org,{type:'move',id:'wheel2',parentId:'washer'});
 assert.equal(moved.depthOf('wheel2'),5);
 assert.throws(()=>applyCommand(moved,{type:'move',id:'wheel1',parentId:'wheel2'}),/cycle/i);
 assert.throws(()=>applyCommand(moved,{type:'move',id:'wheel2',parentId:'wheel2'}),/cycle/i);
 assert.throws(()=>applyCommand(moved,{type:'move',id:'wheel2',parentId:'missing'}));
});
test('nodes can be both parents and work owners or assignees',()=>{
 let org=new Organization([{id:'c',name:'Root',parentId:null},{id:'p',name:'Existing',parentId:'c'}]);
 org=applyCommand(org,{type:'add',id:'part',name:'Part',parentId:'p'});
 assert.equal(org.get('p').name,'Existing');
 assert.ok(describeEntity(org,'p').actions.some(a=>a.parentId==='p'));
 assert.ok(!describeEntity(org,'p').candidates.some(n=>n.id==='part'||n.id==='p'));
 org=applyCommand(org,{type:'project-add',id:'pr',title:'Work',ownerId:'p'});
 org=applyCommand(org,{type:'work-add',id:'item',title:'Task',projectId:'pr',assigneeId:'c'});
 assert.equal(org.work.item('item').assigneeId,'c');
});
test('both projections use structure, not predefined kinds',()=>{
 const w=new Workspace(bike());w.expandAll();
 const radial=project(w,'radial'),folder=project(w,'folder');
 assert.deepEqual(radial.nodes.map(n=>n.id).sort(),folder.nodes.map(n=>n.id).sort());
 assert.equal(folder.byId.get('washer').depth,4);
 assert.ok(radial.nodes.every(n=>Number.isFinite(n.radius)&&Number.isFinite(n.x)&&Number.isFinite(n.y)));
 const c=new Camera(),node=radial.byId.get('rubber');c.scale=3;c.center(node.x,node.y,800,600);
 assert.equal(node.parentId,'wheel1');
 assert.equal(node.childCount,2);
 assert.deepEqual(labelCandidates([node],c,null,800,600)[0].details,[]);
});
test('cycle and disconnected parent chains are rejected before traversal',()=>{
 assert.throws(()=>new Organization([root,{id:'a',name:'A',parentId:'b'},{id:'b',name:'B',parentId:'a'}]),/cycle/i);
 assert.throws(()=>new Organization([root,{id:'x',name:'X',parentId:'missing'}]));
});
test('separate roots need not represent companies or collaboration partners',()=>{
 const org=applyCommand(bike(),{type:'add',id:'engine',name:'Engine',parentId:null});
 assert.deepEqual(org.rootIds,['bike','engine']);
 assert.deepEqual(org.get('engine'),{id:'engine',name:'Engine',parentId:null});
});

test('typed POC records and typed add commands are rejected',()=>{
 assert.throws(()=>new Organization([{...root,kind:'company'}]),/Unknown node property/);
 assert.throws(()=>applyCommand(bike(),{type:'add',id:'legacy',kind:'person',name:'Legacy',parentId:'bike'}),/no predefined type/);
});

test('move eligibility matches the ancestor reference for unordered forests and rebuilt aggregates',()=>{
 const records=[
  {id:'deep',name:'Deep',parentId:'branch'},
  {id:'root-a',name:'A',parentId:null},
  {id:'other-child',name:'Other child',parentId:'root-b'},
  {id:'leaf',name:'Leaf',parentId:'root-a'},
  {id:'branch',name:'Branch',parentId:'root-a'},
  {id:'root-b',name:'B',parentId:null},
  {id:'sibling',name:'Sibling',parentId:'branch'}
 ];
 const original=new Organization(records),moved=applyCommand(original,{type:'move',id:'branch',parentId:'leaf'});
 for(const org of [original,moved]){
  const ids=[...org.values()].map(n=>n.id).concat('missing');
  for(const id of ids)for(const parentId of ids){
   const node=org.get(id),parent=org.get(parentId);
   const expected=Boolean(node&&node.parentId!==null&&parent&&org.rootOf(id)===org.rootOf(parentId)&&!org.pathTo(parentId).some(n=>n.id===id));
   assert.equal(org.canMoveTo(id,parentId),expected,id+' -> '+parentId);
  }
  assert.deepEqual([...org.values()].map(n=>n.id),records.map(n=>n.id));
  assert.deepEqual(org.rootIds,['root-a','root-b']);
 }
 assert.equal(original.depthOf('deep'),2);
 assert.equal(moved.depthOf('deep'),3);
});

test('deep hierarchy eligibility does not allocate or walk ancestor paths per candidate',()=>{
 const records=[{id:'root',name:'Root',parentId:null}];
 for(let i=0;i<12000;i++)records.push({id:'n'+i,name:'Node '+i,parentId:i?'n'+(i-1):'root'});
 records.push({id:'sibling',name:'Sibling',parentId:'root'},{id:'other',name:'Other',parentId:null});
 const org=new Organization(records);
 assert.equal(org.depthOf('n11999'),12000);
 // Instrument the existing public path lookup: eligibility must be indexed.
 org.pathTo=()=>assert.fail('move eligibility must not walk or allocate ancestor paths');
 assert.equal(org.canMoveTo('n0','n11999'),false);
 assert.equal(org.canMoveTo('n11999','n0'),true);
 assert.equal(org.canMoveTo('n11999','sibling'),true);
 assert.equal(org.canMoveTo('n11999','other'),false);
 assert.equal(org.canMoveTo('root','sibling'),false);
 assert.equal(org.canMoveTo('n11999','missing'),false);
 for(let i=0;i<12000;i++)assert.equal(org.canMoveTo('n6000','n'+i),i<6000);
});
