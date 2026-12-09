import test from 'node:test';
import assert from 'node:assert/strict';
import {initialWorkspace,executeWorkspace,RevisionConflict} from '../src/application/workspace-state.js';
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
