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
 assert.deepEqual(labelCandidates([node],c,null,800,600)[0].details,['2 children','Wheel 1']);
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
