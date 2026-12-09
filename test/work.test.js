import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {createPartnerDemo,createDemo} from '../src/infrastructure/demo.js';
import {applyCommand} from '../src/application/commands.js';
import {describeWork} from '../src/application/work-query.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
test('project ownership, work assignment and dependencies preserve containment',()=>{
 const original=createPartnerDemo();
 let org=applyCommand(original,{type:'project-add',id:'pr',title:'New project',ownerId:'d-0'});
 org=applyCommand(org,{type:'work-add',id:'a',title:'Prepare',projectId:'pr',assigneeId:'d-0-t-0'});
 org=applyCommand(org,{type:'work-add',id:'b',title:'Deliver',projectId:'pr',assigneeId:'ext-studio-t'});
 org=applyCommand(org,{type:'dependency-add',id:'b',dependencyId:'a'});
 assert.equal(org.work.isBlocked('b'),true);
 assert.equal(org.work.openCount('ext-studio'),2);
 assert.equal(org.companyOf('ext-studio-t'),'ext-studio');
 assert.deepEqual([...original.values()],[...org.values()]);
 assert.equal(original.work.project('pr'),undefined);
 org=applyCommand(org,{type:'work-update',id:'a',status:'done'});
 assert.equal(org.work.isBlocked('b'),false);
 org=applyCommand(org,{type:'work-update',id:'b',assigneeId:'ext-systems-t',title:'Deliver integration'});
 assert.equal(org.work.item('b').assigneeId,'ext-systems-t');
 assert.equal(org.work.openCount('ext-studio'),1);
 const owned=describeWork(org,'d-0');
 assert.ok(owned.items.some(i=>i.id==='b'));
 assert.ok(describeWork(org,'ext-systems-t').items.some(i=>i.id==='b'));
 const renamed=applyCommand(org,{type:'rename',id:'ext-systems',name:'Renamed vendor'});
 assert.deepEqual(renamed.work.snapshot(),org.work.snapshot());
 assert.deepEqual(new Organization([...org.values()],org.relationships,org.work.snapshot()).work.snapshot(),org.work.snapshot());
});
test('rejects invalid owners, assignees, duplicate IDs and cycles',()=>{
 let org=createPartnerDemo();
 const apply=command=>applyCommand(org,command);
 assert.throws(()=>apply({type:'project-add',id:'p',title:'Bad owner',ownerId:'missing'}));
 assert.throws(()=>apply({type:'work-add',id:'w',title:'Bad assignee',projectId:'demo-project',assigneeId:'missing'}));
 assert.throws(()=>apply({type:'work-add',id:'company',title:'Duplicate',projectId:'demo-project',assigneeId:'d-0-t-0'}));
 assert.throws(()=>apply({type:'dependency-add',id:'demo-work-1',dependencyId:'demo-work-3'}),/Dependency cycle/);
 assert.throws(()=>apply({type:'dependency-add',id:'demo-work-2',dependencyId:'demo-work-1'}),/Duplicate dependency/);
 assert.throws(()=>apply({type:'work-update',id:'demo-work-3',status:'unknown'}));
 org=apply({type:'dependency-remove',id:'demo-work-3',dependencyId:'demo-work-2'});
 assert.equal(org.work.isBlocked('demo-work-3'),false);
});
test('work overlay rolls up counts without changing graph identity or geometry',()=>{
 const org=createPartnerDemo(),w=new Workspace(org);
 const radial=project(w,'radial'),folder=project(w,'folder');
 for(const scene of [radial,folder]){
  assert.equal(scene.byId.get('ext-studio').openWork,1);
  assert.equal(scene.byId.get('ext-systems').openWork,1);
  assert.equal(scene.byId.get('company').openWork,undefined);
 }
 const legacy=createDemo();assert.deepEqual(legacy.work.snapshot(),{projects:[],items:[]});
});
