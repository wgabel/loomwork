import test from 'node:test';
import assert from 'node:assert/strict';
import * as query from '../src/application/atlas-query.js';
import {initialWorkspace,executeWorkspace,hydrateWorkspace} from '../src/application/workspace-state.js';
import {workspaceRows,workspaceSnapshot,workspaceChanges} from '../src/infrastructure/workspace-rows.js';
import {Organization} from '../src/domain/organization.js';

const timestamp='2026-12-09T10:30:00Z';
const make=()=>initialWorkspace(new Organization([
 {id:'root',name:'Root',parentId:null},{id:'team',name:'Team',parentId:'root'},
 {id:'alex',name:'Alex',parentId:'team'},{id:'sam',name:'Sam',parentId:'team'},
 {id:'other',name:'Other root',parentId:null}
],[],{projects:[{id:'p',title:'Build',ownerId:'team'},{id:'q',title:'Other',ownerId:'other'}],
 items:[{id:'t',title:'Task',projectId:'p',assigneeId:'alex',status:'todo'}]}));
const run=(s,c)=>executeWorkspace(s,c,s.revision);
const note=(id,references)=>({type:'history-add',id,title:'Meeting',timestamp,content:'Notes',kind:'meeting',references});
const ids=records=>records.map(r=>r.id);
test('project context distinguishes root, all, direct, branch and explicit participants',()=>{
 let s=make(),org=hydrateWorkspace(s);
 assert.deepEqual(ids(query.projectsInContext(org,'root')),['p']);
 assert.deepEqual(ids(query.projectsInContext(org,null)),['p','q']);
 assert.deepEqual(ids(query.projectsInContext(org,'root','direct')),[]);
 assert.deepEqual(ids(query.projectsInContext(org,'sam')),[]);
 s=run(s,{type:'project-update',id:'p',participantIds:['sam']});org=hydrateWorkspace(s);
 assert.deepEqual(ids(query.projectsInContext(org,'sam','direct')),['p']);
 assert.throws(()=>run(s,{type:'project-update',id:'p',participantIds:['missing']}),/participant/i);
});
test('history stores one record with several valid references and queries by context',()=>{
 let s=make();
 s=run(s,note('n',[{type:'node',id:'alex'},{type:'project',id:'p'},{type:'ticket',id:'t'}]));
 s=run(s,note('other-note',[{type:'node',id:'other'}]));
 const org=hydrateWorkspace(s);
 assert.equal(s.history.length,2);
 assert.deepEqual(ids(query.historyInContext(org,{type:'node',id:'team'},'branch')),['n']);
 assert.deepEqual(ids(query.historyInContext(org,{type:'node',id:'team'},'direct')),[]);
 assert.deepEqual(ids(query.historyInContext(org,{type:'node',id:'sam'},'branch')),[]);
 assert.deepEqual(ids(query.historyInContext(org,{type:'project',id:'p'},'branch')),['n']);
 assert.deepEqual(ids(query.historyInContext(org,{type:'ticket',id:'t'},'direct')),['n']);
 assert.equal(query.historyInContext(org,null).length,2);
 assert.throws(()=>run(s,note('bad',[{type:'project',id:'alex'}])),/reference/i);
 assert.throws(()=>run(s,note('bad',[{type:'node',id:'alex'},{type:'node',id:'alex'}])),/duplicate/i);
 assert.throws(()=>run(s,note('p',[])),/duplicate/i);
 assert.throws(()=>run(s,{...note('bad',[]),timestamp:'yesterday'}),/timestamp/i);
 const updated=run(s,{type:'history-update',id:'n',content:'Revised'});
 assert.equal(updated.history[0].content,'Revised');assert.equal(s.history[0].content,'Notes');
 assert.deepEqual(updated.history[0].references,s.history[0].references);
 assert.deepEqual(ids(run(updated,{type:'history-remove',id:'n'}).history),['other-note']);
});
test('history and participants survive ordered row roundtrip; unrelated edits preserve history',()=>{
 let s=run(make(),{type:'project-update',id:'p',participantIds:['sam','alex']});
 s=run(s,note('n',[{type:'ticket',id:'t'},{type:'node',id:'sam'}]));
 const rows=workspaceRows(s);
 for(const records of Object.values(rows))records.reverse();
 assert.deepEqual(workspaceSnapshot(s.revision,rows),s);
 const next=run(s,{type:'rename',id:'sam',name:'Renamed'});
 assert.deepEqual(next.history,s.history);
 assert.deepEqual(workspaceChanges(workspaceRows(s),workspaceRows(next)).flatMap(c=>c.upsert.map(r=>[c.table,r.id])),[['nodes','sam']]);
});

test('layer navigation distinguishes direct Structure history from project or ticket history',()=>{
 const org=hydrateWorkspace(make()),node={type:'node',id:'team'},project={type:'project',id:'p'},ticket={type:'ticket',id:'t'};
 assert.deepEqual(query.historyAnchorForLayer(org,'companies',node,ticket),node);
 assert.deepEqual(query.historyAnchorForLayer(org,'projects',node,ticket),ticket);
 assert.deepEqual(query.historyAnchorForLayer(org,'projects',node,project),project);
 assert.deepEqual(query.historyAnchorForLayer(org,'projects',node,{type:'project',id:'missing'}),node);
 assert.equal(query.defaultContextScope(org,node),'branch');
 assert.equal(query.defaultContextScope(org,{type:'node',id:'alex'}),'direct');
 assert.equal(query.defaultContextScope(org,ticket),'direct');
 assert.equal(query.defaultContextScope(org,project),'branch');
 assert.equal(query.defaultContextScope(org,null),'all');
});
test('reference search returns typed stable identities and bounded results',()=>{
 const org=hydrateWorkspace(make());
 assert.deepEqual(query.searchContextReferences(org,'sam').map(r=>r.reference),[{type:'node',id:'sam'}]);
 assert.deepEqual(query.searchContextReferences(org,'build').map(r=>r.reference),[{type:'project',id:'p'}]);
 assert.deepEqual(query.searchContextReferences(org,'task').map(r=>r.reference),[{type:'ticket',id:'t'}]);
 assert.equal(query.searchContextReferences(org,'',2).length,2);
});

test('real history projection converts UTC timestamp to local calendar and preserves stable identity',async()=>{
 const {buildHistoryMap}=await import('../src/canvas/atlas-layout.js');
 const date=new Date(timestamp),pad=n=>String(n).padStart(2,'0');
 const day=date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate());
 const entry={id:'n',title:'Meeting',timestamp,kind:'meeting',content:'Notes',references:[]};
 const scene=buildHistoryMap([entry]);
 assert.equal(scene.byId.get('n').record.day,day);
 assert.equal(scene.byId.get('n').record.body,'Notes');
 assert.equal(scene.byId.get('n').record.timestamp,timestamp);
});

test('Structure indicators agree with default context queries and deduplicate references',()=>{
 let s=make();
 s=run(s,{type:'project-update',id:'p',participantIds:['alex','sam']});
 s=run(s,note('n',[{type:'node',id:'alex'},{type:'project',id:'p'},{type:'ticket',id:'t'}]));
 s=run(s,note('other-note',[{type:'node',id:'other'}]));
 const org=hydrateWorkspace(s);
 for(const node of org.values()){
   const ref={type:'node',id:node.id},scope=query.defaultContextScope(org,ref);
   assert.deepEqual(query.nodeContextCounts(org,node.id),{
     projects:query.projectsInContext(org,node.id,scope).length,
     history:query.historyInContext(org,ref,scope).length
   });
 }
 assert.deepEqual(query.nodeContextCounts(org,'team'),{projects:1,history:1});
 assert.deepEqual(query.nodeContextCounts(org,'sam'),{projects:1,history:0});
 assert.deepEqual(query.nodeContextCounts(org,'other'),{projects:1,history:1});
});

test('history requires at least one valid context on creation and update',()=>{
 const s=make(),unlinked=note('unlinked',[]);
 assert.throws(()=>run(s,unlinked),/reference|context/i);
 const {references,...omitted}=unlinked;
 assert.throws(()=>run(s,omitted),/reference|context/i);
 let next=run(s,note('project-note',[{type:'project',id:'p'}]));
 next=run(next,note('task-note',[{type:'ticket',id:'t'}]));
 assert.throws(()=>run(next,{type:'history-update',id:'project-note',references:[]}),/reference|context/i);
 assert.deepEqual(next.history.map(n=>n.references),[[{type:'project',id:'p'}],[{type:'ticket',id:'t'}]]);
 assert.throws(()=>hydrateWorkspace({...s,history:[{id:'orphan',title:'Unlinked',timestamp,content:'Notes',kind:'note',references:[]}]}),/reference|context/i);
});
