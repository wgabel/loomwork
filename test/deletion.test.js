import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {applyCommand} from '../src/application/commands.js';
import {planDeletion} from '../src/application/deletion.js';
import {initialWorkspace,prepareWorkspaceCommand} from '../src/application/workspace-state.js';
const nodes=[{id:'root',name:'Root',parentId:null},{id:'a',name:'A',parentId:'root'},{id:'child',name:'Child',parentId:'a'},{id:'b',name:'B',parentId:'root'}];
const ref=(type,id)=>({type,id});
const note=(id,references)=>({id,title:id,content:'content',kind:'note',timestamp:'2026-12-10T10:00:00Z',references});
const fixture=()=>new Organization(nodes,[],{projects:[{id:'p',title:'P',ownerId:'a'},{id:'q',title:'Q',ownerId:'b',participantIds:['child']}],items:[
 {id:'t',title:'T',projectId:'p',assigneeId:'child',status:'todo'},
 {id:'u',title:'U',projectId:'q',assigneeId:'child',status:'todo',dependsOn:['t']}
]},[note('only',[ref('ticket','t')]),note('shared',[ref('project','p'),ref('node','b')]),note('branch',[ref('node','child')])]);
test('task deletion removes dependency and orphan note but preserves project',()=>{
 const org=fixture(),next=applyCommand(org,{type:'work-remove',id:'t'});
 assert.equal(next.work.item('t'),undefined);assert.ok(next.work.project('p'));
 assert.deepEqual(next.work.item('u').dependsOn,[]);assert.equal(next.history.get('only'),undefined);
 assert.ok(org.work.item('t'));assert.ok(org.history.get('only'));
});
test('project deletion removes owned tasks and preserves notes with surviving references',()=>{
 const next=applyCommand(fixture(),{type:'project-remove',id:'p'});
 assert.equal(next.work.project('p'),undefined);assert.equal(next.work.item('t'),undefined);
 assert.deepEqual(next.history.get('shared').references,[ref('node','b')]);assert.equal(next.history.get('only'),undefined);
 assert.ok(next.work.item('u'));
});
test('node deletion cascades contained work but reassigns surviving foreign work and cleans references',()=>{
 const org=fixture(),command={type:'node-remove',id:'a'};
 const plan=planDeletion(org,command),next=applyCommand(org,command);
 assert.deepEqual(plan.impact,{nodes:2,projects:1,tasks:1,notes:2,reassigned:1,participants:1,dependencies:1,updatedNotes:1,links:0});
 assert.deepEqual([...next.values()].map(n=>n.id),['root','b']);
 assert.equal(next.work.item('u').assigneeId,'b');assert.deepEqual(next.work.project('q').participantIds??[],[]);
 assert.deepEqual(next.history.snapshot().map(n=>n.id),['shared']);
 assert.throws(()=>applyCommand(org,{type:'node-remove',id:'root'}),/last root/);
 assert.throws(()=>applyCommand(org,{type:'project-remove',id:'missing'}),/Unknown/);
});
test('deleting a primary root is safe when another root remains and collaboration links are removed',()=>{
 const org=new Organization([{id:'root',name:'Root',parentId:null},{id:'other',name:'Other',parentId:null}],[{id:'link',externalId:'other',internalId:'root'}]);
 const next=applyCommand(org,{type:'node-remove',id:'root'});
 assert.equal(next.rootId,'other');assert.equal(next.relationships.length,0);
});
test('cascade removes image payloads atomically and stale revision cannot delete',()=>{
 const image={type:'image',id:'shot',mime:'image/png',width:1,height:1,byteLength:72,alt:'Synthetic'};
 const org=fixture(),initial=initialWorkspace(org);
 const rich={...note('rich',[ref('ticket','t')]),document:{version:1,blocks:[image]}};
 delete rich.content;
 const s=prepareWorkspaceCommand(initial,{...rich,type:'history-add',attachments:[{id:'shot',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC'}]},0).snapshot;
 const result=prepareWorkspaceCommand(s,{type:'work-remove',id:'t'},1);
 assert.deepEqual(result.attachments.remove,[JSON.stringify(['rich','shot'])]);
 assert.equal(result.snapshot.history.some(n=>n.id==='rich'),false);
 assert.throws(()=>prepareWorkspaceCommand(s,{type:'work-remove',id:'t'},0),/Revision conflict/);
});
