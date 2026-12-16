import test from 'node:test';
import assert from 'node:assert/strict';
import {manuscriptCommand} from '../src/presentation/history-editor.js';
import {textDocument} from '../src/domain/note-document.js';
import {createDemo} from '../src/infrastructure/demo.js';
import {applyCommand} from '../src/application/commands.js';
const timestamp='2026-12-16T08:00:00.000Z';
const make=(document,attachments=[])=>manuscriptCommand({id:'quick-note',timestamp,document,attachments,references:[{type:'node',id:'d-0'}]});
test('quick capture derives metadata and keeps exact original multiline content',()=>{
  const content='\n  Engineering meeting  \n\nSecond line';
  const command=make(textDocument(content));
  assert.deepEqual(command,{type:'history-add',id:'quick-note',title:'Engineering meeting',timestamp,kind:'note',document:textDocument(content),references:[{type:'node',id:'d-0'}]});
  const saved=applyCommand(createDemo(2,2,2),command).history.get('quick-note');
  assert.equal(saved.content,content);
  assert.equal(saved.title,'Engineering meeting');
  assert.deepEqual(saved.references,[{type:'node',id:'d-0'}]);
});
test('empty notes are not created; long Unicode titles fit the existing limit',()=>{
  assert.equal(make(textDocument(' \n\t')),null);
  const title=make(textDocument('x'.repeat(199)+'😀')).title;
  assert.equal(title,'x'.repeat(199));
});
test('screenshot-only capture keeps attachments and gets a meaningful fallback title',()=>{
  const document={version:1,blocks:[{type:'image',id:'screenshot',mime:'image/png',width:1,height:1,byteLength:69,alt:''}]};
  const attachments=[{id:'screenshot',data:'example'}];
  const command=make(document,attachments);
  assert.equal(command.title,'Screenshot note');
  assert.deepEqual(command.document,document);
  assert.deepEqual(command.attachments,attachments);
});

test('general capture and explicit metadata use the same command',()=>{
  const document=textDocument('First line\nSecond line');
  const general=manuscriptCommand({id:'general',timestamp,document});
  assert.equal(general.title,'First line');assert.deepEqual(general.references,[]);
  const references=[{type:'project',id:'project'},{type:'ticket',id:'task'}];
  assert.deepEqual(manuscriptCommand({id:'new',timestamp,document,title:'Explicit title',kind:'decision',references}),
    {type:'history-add',id:'new',timestamp,document,title:'Explicit title',kind:'decision',references});
});
test('editing preserves explicit title, timestamp, kind, typed references and ordered document',()=>{
  const document=textDocument('Edited text'),references=[{type:'ticket',id:'task'}];
  const entry={id:'existing',title:'Original title',timestamp,kind:'meeting',references};
  assert.deepEqual(manuscriptCommand({entry,id:entry.id,title:entry.title,timestamp:entry.timestamp,kind:entry.kind,references,document}),
    {type:'history-update',id:'existing',title:'Original title',timestamp,kind:'meeting',references,document});
});
test('a title-only entry remains valid',()=>{
  assert.equal(manuscriptCommand({id:'title-only',timestamp,title:'Reminder',document:{version:1,blocks:[]}}).title,'Reminder');
});

test('automatic titles never join separate text around a screenshot',()=>{
  const document={version:1,blocks:[{type:'text',text:'Before'}, {type:'image',id:'screenshot',mime:'image/png',width:1,height:1,byteLength:69,alt:''},{type:'text',text:'After'}]};
  assert.equal(make(document).title,'Before');
});
