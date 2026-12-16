import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import * as workspace from '../src/application/workspace-state.js';
import {noteText,editNoteDocument} from '../src/domain/note-document.js';

// Synthetic 1x1 PNG; no real screenshot or private data.
const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC';
const image={type:'image',id:'shot',mime:'image/png',width:1,height:1,byteLength:72,alt:'Synthetic screenshot'};
const document={version:1,blocks:[{type:'text',text:'Before\n'},image,{type:'text',text:'After'}]};
const initial=()=>workspace.initialWorkspace(new Organization([{id:'root',name:'Root',parentId:null}],[],{},[]));
const command={type:'history-add',id:'note',title:'Meeting',timestamp:'2026-12-10T10:00:00Z',document,attachments:[{id:'shot',data}],references:[{type:'node',id:'root'}]};
test('image bytes are prepared separately from canonical snapshot',()=>{
 const result=workspace.prepareWorkspaceCommand(initial(),command,0);
 assert.equal(result.snapshot.history[0].content,'Before\nAfter');
 assert.deepEqual(result.snapshot.history[0].document,document);
 assert.equal(result.attachments.add.length,1);
 assert.equal(result.attachments.add[0].bytes.length,image.byteLength);
 assert.equal(result.attachments.add[0].id,JSON.stringify(['note','shot']));
 assert.deepEqual(result.attachments.remove,[]);
 assert.ok(!JSON.stringify(result.snapshot).includes(data));
});
test('new image requires exact matching payload; invalid and extra data fail',()=>{
 for(const attachments of [[],[{id:'shot',data:'PHN2Zy8+'}],[{id:'shot',data:data.slice(0,-4)}],[{id:'shot',data},{id:'extra',data}],[{id:'shot',data},{id:'shot',data}]]){
   assert.throws(()=>workspace.prepareWorkspaceCommand(initial(),{...command,attachments},0),/image|attachment|PNG/i);
 }
 assert.throws(()=>workspace.prepareWorkspaceCommand(initial(),{...command,document:{version:1,blocks:[{...image,width:2}]}},0),/image|PNG/i);
 assert.throws(()=>workspace.prepareWorkspaceCommand(initial(),{type:'rename',id:'root',name:'Changed',attachments:command.attachments},0),/attachment/i);
});
test('metadata edits preserve bytes, plain text cannot silently discard images, removal cleans up',()=>{
 const s=workspace.prepareWorkspaceCommand(initial(),command,0).snapshot;
 const retained=workspace.prepareWorkspaceCommand(s,{type:'history-update',id:'note',title:'Retitled'},1);
 assert.deepEqual(retained.attachments,{add:[],remove:[]});
 assert.deepEqual(editNoteDocument(s.history[0],noteText(document)),document);
 assert.throws(()=>workspace.executeWorkspace(s,{type:'history-update',id:'note',content:'Changed'},1),/image/i);
 assert.throws(()=>workspace.prepareWorkspaceCommand(s,{type:'history-update',id:'note',document:{version:1,blocks:[{...image,height:2}]}},1),/image/i);
 const removed=workspace.prepareWorkspaceCommand(s,{type:'history-remove',id:'note'},1);
 assert.deepEqual(removed.attachments,{add:[],remove:[JSON.stringify(['note','shot'])]});
 assert.throws(()=>workspace.prepareWorkspaceCommand(s,{type:'history-remove',id:'note'},0),/Revision conflict/);
});
