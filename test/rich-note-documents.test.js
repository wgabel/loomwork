import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {initialWorkspace,executeWorkspace,hydrateWorkspace} from '../src/application/workspace-state.js';
import {workspaceRows,workspaceSnapshot,workspaceChanges} from '../src/infrastructure/workspace-rows.js';
import * as notes from '../src/domain/note-document.js';

const raw='First\n\nŻółć <img src=x onerror=alert(1)>\nLast';
const legacy={id:'note',title:'Meeting',timestamp:'2026-12-10T10:00:00Z',kind:'note',content:raw,references:[{type:'node',id:'root'}]};
const initial=()=>initialWorkspace(new Organization([{id:'root',name:'Root',parentId:null}],[],{},[legacy]));
const doc={version:1,blocks:[{type:'text',text:'First\n\n'},{type:'text',text:'Żółć <img src=x onerror=alert(1)>\nLast'}]};

test('legacy notes read losslessly, without implicit record migration',()=>{
 const s=initial();assert.deepEqual(s.history,[legacy]);
 assert.deepEqual(notes.noteDocument(s.history[0]),{version:1,blocks:[{type:'text',text:raw}]});
 assert.equal(notes.noteText(notes.noteDocument(legacy)),raw);
});
test('rich document is authoritative, immutable and round trips through shared rows',()=>{
 const s=initial(),next=executeWorkspace(s,{type:'history-update',id:'note',document:doc},s.revision);
 assert.equal(next.history[0].content,raw);
 assert.deepEqual(next.history[0].document,doc);
 assert.ok(Object.isFrozen(next.history[0].document.blocks[0]));
 assert.deepEqual(workspaceSnapshot(next.revision,workspaceRows(next)),next);
 assert.deepEqual(hydrateWorkspace(next).history.get('note').document,doc);
 assert.deepEqual(notes.editNoteDocument(next.history[0],raw),doc);
 assert.deepEqual(notes.editNoteDocument(next.history[0],'New\ntext'),{version:1,blocks:[{type:'text',text:'New\ntext'}]});
});
test('invalid documents cannot introduce markup, unknown payloads or dangling image references',()=>{
 const s=initial();
 for(const document of [null,{version:2,blocks:[]},{version:1,blocks:[{type:'image',id:'missing'}]},{version:1,blocks:[{type:'text',text:'x',html:'<script>'}]},{version:1,blocks:[{type:'text',text:42}]},{version:1,blocks:[],data:'base64'}]){
   assert.throws(()=>executeWorkspace(s,{type:'history-update',id:'note',document},s.revision),/note document/i);
 }
 assert.throws(()=>executeWorkspace(s,{type:'history-update',id:'note',content:'different',document:doc},s.revision),/content.*document/i);
 assert.deepEqual(s.history,[legacy]);
});
test('plain CLI edits remain coherent; metadata and no-op edits retain block boundaries',()=>{
 const s=initial(),a=executeWorkspace(s,{type:'history-update',id:'note',document:doc},0);
 const b=executeWorkspace(a,{type:'history-update',id:'note',title:'Retitled'},1);
 assert.deepEqual(b.history[0].document,doc);
 const c=executeWorkspace(b,{type:'history-update',id:'note',content:raw},2);
 assert.deepEqual(c.history[0].document,doc);
 const d=executeWorkspace(c,{type:'history-update',id:'note',content:'Changed'},3);
 assert.deepEqual(d.history[0].document,{version:1,blocks:[{type:'text',text:'Changed'}]});
 assert.equal(d.history[0].content,'Changed');
 assert.throws(()=>executeWorkspace(d,{type:'history-update',id:'note',document:doc},0),/Revision conflict/);
});
test('legacy rows lacking the optional field stay untouched on unrelated commands',()=>{
 const s=initial(),before=workspaceRows(s);delete before.history_entries[0].document;
 assert.deepEqual(workspaceSnapshot(0,before),s);
 const next=executeWorkspace(s,{type:'rename',id:'root',name:'Renamed'},0);
 const delta=workspaceChanges(before,workspaceRows(next)).find(change=>change.table==='history_entries');
 assert.deepEqual(delta.upsert,[]);assert.deepEqual(delta.remove,[]);
});
test('new note can be created with document alone and empty text is valid',()=>{
 const s=initial(),next=executeWorkspace(s,{type:'history-add',id:'empty',title:'Empty',timestamp:legacy.timestamp,document:{version:1,blocks:[]},references:[{type:'node',id:'root'}]},0);
 assert.equal(next.history[1].content,'');
 assert.deepEqual(next.history[1].document,{version:1,blocks:[]});
});
