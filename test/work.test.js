import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {createPartnerDemo,createDemo} from '../src/infrastructure/demo.js';
import {applyCommand} from '../src/application/commands.js';
import {describeWork} from '../src/application/work-query.js';
import * as query from '../src/application/work-query.js';
import {buildProjectMap} from '../src/canvas/atlas-layout.js';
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
 assert.equal(org.rootOf('ext-studio-t'),'ext-studio');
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

test('shared progress facts match inspector and atlas before and after commands',()=>{
 assert.equal(typeof query.projectProgress,'function','shared progress query must exist');
 assert.deepEqual(query.projectProgress([]),{total:0,done:0});
 const original=createPartnerDemo();
 let org=original;
 org=applyCommand(org,{type:'project-add',id:'empty-project',title:'Empty project',ownerId:'d-0'});
 for(const current of [org,applyCommand(org,{type:'work-update',id:'demo-work-2',status:'done'})]){
  const details=describeWork(current,current.rootId),scene=buildProjectMap(current,current.work.projects);
  for(const p of current.work.projects){
   const progress=query.projectProgress(current.work.inProject(p.id)),detail=details.projects.find(row=>row.id===p.id),marker=scene.byId.get(p.id);
   assert.deepEqual(progress,{total:detail.total,done:detail.done});
   assert.deepEqual(progress,{total:marker.total,done:marker.done});
  }
 }
 assert.equal(original.work.project('empty-project'),undefined);
});

test('shared item detail preserves dependencies and full paths without changing short canvas labels',()=>{
 assert.equal(typeof query.entityPathLabel,'function','shared path query must exist');
 assert.equal(typeof query.describeWorkItem,'function','shared item query must exist');
 const original=createPartnerDemo();
 for(const org of [original,applyCommand(original,{type:'work-update',id:'demo-work-2',status:'done'})]){
  const item=org.work.item('demo-work-3'),detail=query.describeWorkItem(org,item);
  const scene=buildProjectMap(org,org.work.projects),marker=scene.byId.get(item.id);
  assert.deepEqual(detail,describeWork(org,org.rootId).items.find(row=>row.id===item.id));
  assert.equal(detail.assigneeName,query.entityPathLabel(org,item.assigneeId));
  assert.equal(detail.assigneeName,org.pathTo(item.assigneeId).map(n=>n.name).join(' / '));
  assert.equal(marker.assigneeName,org.get(item.assigneeId).name);
  assert.equal(detail.blocked,marker.blocked);
  assert.deepEqual(detail.dependencies,item.dependsOn.map(id=>({id,title:org.work.item(id).title,status:org.work.item(id).status})));
 }
 assert.equal(original.work.isBlocked('demo-work-3'),true);
});
