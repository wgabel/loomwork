import test from 'node:test';
import assert from 'node:assert/strict';
import {initialWorkspace,executeWorkspace,RevisionConflict} from '../src/application/workspace-state.js';
import * as workspaceState from '../src/application/workspace-state.js';
import {createPartnerDemo,createDemo} from '../src/infrastructure/demo.js';
import {workspaceRows,workspaceSnapshot,workspaceChanges} from '../src/infrastructure/workspace-rows.js';
import {BrowserWorkspace} from '../src/infrastructure/browser-workspace.js';

test('both database adapters use the same lossless ordered record mapping',()=>{
 let s=initialWorkspace(createPartnerDemo());
 s=executeWorkspace(s,{type:'set-color',id:'d-0',color:'#abcdef'},s.revision);
 s=executeWorkspace(s,{type:'set-color',id:'demo-work-1',color:'#123abc'},s.revision);
 const rows=workspaceRows(s);
 // IndexedDB getAll may return primary-key order, not domain order.
 for(const table of Object.values(rows))table.reverse();
 assert.deepEqual(workspaceSnapshot(s.revision,rows),s);
});

test('one node rename changes one row, leaving work and links unchanged',()=>{
 const s=initialWorkspace(createPartnerDemo());
 const next=executeWorkspace(s,{type:'rename',id:'d-0',name:'Renamed'},s.revision);
 const changes=workspaceChanges(workspaceRows(s),workspaceRows(next));
 assert.deepEqual(changes.flatMap(c=>c.upsert.map(r=>[c.table,r.id])),[['nodes','d-0']]);
 assert.equal(changes.flatMap(c=>c.remove).length,0);
});

test('revision and invalid-command validation is shared and does not mutate prior snapshots',()=>{
 const initial=initialWorkspace(createDemo(2,2,3));
 const next=executeWorkspace(initial,{type:'add',id:'child',name:'Child',parentId:'d-0-t-0'},0);
 assert.equal(next.revision,1);
 assert.throws(()=>executeWorkspace(next,{type:'rename',id:'child',name:'Stale'},0),RevisionConflict);
 assert.throws(()=>executeWorkspace(next,{type:'move',id:'d-0',parentId:'child'},1),/cycle/i);
 assert.equal(initial.records.some(n=>n.id==='child'),false);
 assert.equal(next.records.find(n=>n.id==='child').name,'Child');
});

test('dependency removals are individual database row deletions',()=>{
 const s=initialWorkspace(createPartnerDemo());
 const next=executeWorkspace(s,{type:'dependency-remove',id:'demo-work-3',dependencyId:'demo-work-2'},0);
 const changes=workspaceChanges(workspaceRows(s),workspaceRows(next));
 const deps=changes.find(c=>c.table==='dependencies');
 assert.deepEqual(deps.remove,[JSON.stringify(['demo-work-3','demo-work-2'])]);
 assert.equal(deps.upsert.length,0);
});

test('IndexedDB unavailability is surfaced rather than silently saving to another store',async()=>{
 const workspace=new BrowserWorkspace(null);
 await assert.rejects(workspace.snapshot(),/IndexedDB is unavailable/);
 await workspace.close();
});

test('shared snapshot hydration preserves validation and optional collections',()=>{
 assert.equal(typeof workspaceState.hydrateWorkspace,'function','shared snapshot hydration must be exported');
 const initial=initialWorkspace(createPartnerDemo());
 const restored=workspaceState.hydrateWorkspace(initial);
 assert.deepEqual(initialWorkspace(restored),initial);
 const minimal=workspaceState.hydrateWorkspace({revision:0,records:[{id:'root',name:'Root',parentId:null}],relationships:null,work:null});
 assert.equal(minimal.rootId,'root');
 assert.deepEqual(minimal.relationships,[]);
 assert.deepEqual(minimal.work.snapshot(),{projects:[],items:[]});
 assert.throws(()=>workspaceState.hydrateWorkspace({records:[]}),/Missing root/);
});

test('workspace sync accepts initial and command snapshots but rejects stale or equal refreshes',()=>{
 assert.equal(typeof workspaceState.WorkspaceSync,'function','workspace sync must be exported');
 const sync=new workspaceState.WorkspaceSync(),token=sync.beginDataset();
 const initial=initialWorkspace(createDemo(1,1,1));
 const next=executeWorkspace(initial,{type:'rename',id:'d-0',name:'New name'},0);
 let applied=[];
 const apply=org=>applied.push(org.get('d-0').name);
 assert.equal(sync.revision,null);
 assert.equal(sync.accept(token,initial,apply),true);
 assert.equal(sync.revision,0);
 assert.equal(sync.accept(token,next,apply),true);
 assert.equal(sync.revision,1);
 assert.equal(sync.accept(token,next,apply),false);
 assert.equal(sync.accept(token,initial,apply,{allowEqual:true}),false);
 assert.equal(sync.accept(token,next,apply,{allowEqual:true}),true);
 assert.deepEqual(applied,[initial.records.find(n=>n.id==='d-0').name,'New name','New name']);
});

test('obsolete dataset generation rejects responses before hydration or application',()=>{
 assert.equal(typeof workspaceState.WorkspaceSync,'function');
 const sync=new workspaceState.WorkspaceSync(),old=sync.beginDataset();
 const initial=initialWorkspace(createDemo(1,1,1));
 assert.equal(sync.accept(old,initial,()=>{}),true);
 const current=sync.beginDataset();
 assert.notEqual(current,old);
 assert.equal(sync.generation,current);
 assert.equal(sync.isCurrent(old),false);
 assert.equal(sync.isCurrent(current),true);
 assert.equal(sync.revision,null);
 assert.equal(sync.accept(old,{revision:99,records:[]},()=>assert.fail('obsolete response applied')),false);
 assert.equal(sync.accept(current,initial,()=>{}),true);
 assert.equal(sync.revision,0);
});

test('failed hydration or application does not advance accepted revision',()=>{
 assert.equal(typeof workspaceState.WorkspaceSync,'function');
 const sync=new workspaceState.WorkspaceSync(),token=sync.beginDataset();
 const initial=initialWorkspace(createDemo(1,1,1));
 const next=executeWorkspace(initial,{type:'rename',id:'d-0',name:'New name'},0);
 assert.equal(sync.accept(token,initial,()=>{}),true);
 assert.throws(()=>sync.accept(token,{revision:1,records:[]},()=>assert.fail('invalid snapshot applied')),/Missing root/);
 assert.equal(sync.revision,0);
 assert.throws(()=>sync.accept(token,next,()=>{throw new Error('Apply failed');}),/Apply failed/);
 assert.equal(sync.revision,0);
 assert.equal(sync.accept(token,next,()=>{}),true);
 assert.equal(sync.revision,1);
});

test('deferred older snapshot cannot revert an already accepted newer response',async()=>{
 assert.equal(typeof workspaceState.WorkspaceSync,'function');
 const sync=new workspaceState.WorkspaceSync(),token=sync.beginDataset();
 const initial=initialWorkspace(createDemo(1,1,1));
 const next=executeWorkspace(initial,{type:'rename',id:'d-0',name:'New name'},0);
 let name;
 const apply=org=>{name=org.get('d-0').name;};
 sync.accept(token,initial,apply);
 let resolveOld;
 const older=new Promise(resolve=>{resolveOld=resolve;}).then(s=>sync.accept(token,s,apply));
 assert.equal(sync.accept(token,next,apply,{allowEqual:true}),true);
 resolveOld(initial);
 assert.equal(await older,false);
 assert.equal(name,'New name');
 assert.equal(sync.revision,1);
});
