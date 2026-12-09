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

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
async function makeSession(client){
 const {WorkspaceSession}=await import('../src/application/workspace.js');
 assert.equal(typeof WorkspaceSession,'function','workspace session coordinator must exist');
 return new WorkspaceSession(client,{initialMode:'shared',createDemo:mode=>mode==='partners'?createPartnerDemo():createDemo(1,1,1),loadLayout:()=>undefined});
}

test('session installs only current dataset and handles active initialization failure',async()=>{
 const slow=deferred(),session=await makeSession({snapshot:()=>slow.promise});
 const loaded=[];
 const pending=session.load('shared',result=>loaded.push(result.mode));
 assert.equal(session.writable,false);
 await session.load('partners',result=>loaded.push(result.mode));
 slow.resolve(initialWorkspace(createDemo(1,1,1)));
 await pending;
 assert.deepEqual(loaded,['partners']);assert.equal(session.activeDataset,'partners');assert.equal(session.writable,false);
 assert.equal(session.workspace.organization.rootIds.length>1,true);
 const failure=await makeSession({snapshot:async()=>{throw Error('offline');}});
 await failure.load('shared',result=>{assert.equal(result.mode,'small');assert.equal(result.error.message,'offline');});
 assert.equal(failure.activeDataset,'small');assert.equal(failure.revision,null);assert.equal(failure.writable,false);
});

test('session applies commands and preserves selection and revision conflict semantics',async()=>{
 let snapshot=initialWorkspace(createDemo(1,1,1));
 const session=await makeSession({snapshot:async()=>snapshot,execute:async(command,revision)=>snapshot=executeWorkspace(snapshot,command,revision)});
 await session.load('shared',()=>{});
 assert.equal(session.revision,0);assert.equal(session.writable,true);
 session.workspace.select('d-0-t-0');
 assert.equal(session.workspace.isCollapsed('d-0-t-0'),true);
 await session.execute({type:'add',id:'child',name:'Child',parentId:'d-0-t-0'},0,result=>assert.equal(result.organizationAdded,false));
 assert.equal(session.workspace.selectedId,'child');assert.equal(session.workspace.isCollapsed('d-0-t-0'),false);
 assert.equal(session.revision,1);
 await assert.rejects(session.execute({type:'rename',id:'child',name:'Conflict'},0,()=>assert.fail('conflict applied')),RevisionConflict);
 await session.execute({type:'add',id:'external',name:'External',parentId:null},1,result=>assert.equal(result.organizationAdded,true));
 assert.equal(session.workspace.selectedId,'external');assert.ok(session.workspace.visibleRoots.includes('external'));assert.equal(session.revision,2);
 await session.load('small',()=>{});
 await assert.rejects(session.execute({type:'rename',id:'d-0',name:'Forbidden'},2,()=>{}),/Choose Local workspace/);
});

test('session rechecks refresh guards and ignores stale refresh success and error',async()=>{
 const initial=initialWorkspace(createDemo(1,1,1)),next=executeWorkspace(initial,{type:'rename',id:'d-0',name:'New'},0);
 let source=Promise.resolve(initial),allowed=true,updates=0,errors=0;
 const session=await makeSession({snapshot:()=>source});
 await session.load('shared',()=>{});
 const refresh=()=>session.refresh(()=>allowed,()=>updates++,()=>errors++);
 const slow=deferred();source=slow.promise;const pending=refresh();allowed=false;slow.resolve(next);await pending;
 assert.equal(session.revision,0);assert.equal(updates,0);
 allowed=true;source=Promise.resolve(next);await refresh();await refresh();
 assert.equal(session.revision,1);assert.equal(updates,1);
 const stale=deferred();source=stale.promise;const obsolete=refresh();
 const broken=deferred();source=broken.promise;const obsoleteError=refresh();
 await session.load('small',()=>{});stale.resolve(next);broken.reject(Error('obsolete'));await Promise.all([obsolete,obsoleteError]);
 assert.equal(session.revision,null);assert.equal(updates,1);assert.equal(errors,0);
});

test('session rejects successful command reply from an obsolete dataset',async()=>{
 const initial=initialWorkspace(createDemo(1,1,1)),next=executeWorkspace(initial,{type:'rename',id:'d-0',name:'New'},0),slow=deferred();
 const session=await makeSession({snapshot:async()=>initial,execute:()=>slow.promise});
 await session.load('shared',()=>{});
 const pending=session.execute({type:'rename',id:'d-0',name:'New'},0,()=>assert.fail('obsolete command applied'));
 await session.load('small',()=>{});slow.resolve(next);await pending;
 assert.equal(session.activeDataset,'small');assert.equal(session.revision,null);assert.notEqual(session.workspace.organization.get('d-0').name,'New');
});
