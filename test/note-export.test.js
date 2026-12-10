import test from 'node:test';
import assert from 'node:assert/strict';
import * as exporter from '../src/application/note-export.js';
import {decodeImageData} from '../src/domain/note-image.js';
import {prepareWorkspaceCommand,initialWorkspace} from '../src/application/workspace-state.js';
import {Organization} from '../src/domain/organization.js';

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAAD0lEQVR4AQEEAPv/AP8AAAMBAQCNHeWCAAAAAElFTkSuQmCC';
const block={type:'image',id:'s',mime:'image/png',width:1,height:1,byteLength:72,alt:'<img onerror="x"> &'};
const note={id:'n',title:'Meeting <script>alert(1)</script>',timestamp:'2026-12-10T10:00:00Z',kind:'note',content:'Before\n<svg>After &',references:[{type:'node',id:'root'}],document:{version:1,blocks:[{type:'text',text:'Before\n<svg>'},block,{type:'text',text:'After &'}]}};
const load=async(noteId,id)=>{assert.equal(noteId,'n');assert.equal(id,'s');return {mime:'image/png',bytes:decodeImageData(png)};};
test('HTML is standalone escaped text and exact ordered embedded PNG',async()=>{
 const result=await exporter.exportNote(note,'html',load);
 assert.equal(result.mime,'text/html');
 assert.match(result.text,/Content-Security-Policy/);
 assert.ok(!result.text.includes('<script>')&&!result.text.includes('<svg>')&&!result.text.includes('alt="<img'));
 assert.ok(result.text.includes('alt="&lt;img onerror=&quot;x&quot;&gt; &amp;"'));
 const before=result.text.indexOf('Before\n&lt;svg&gt;'),image=result.text.indexOf('data:image/png;base64,'+png),after=result.text.indexOf('After &amp;');
 assert.ok(before>=0&&before<image&&image<after);
});
test('JSON note envelope contains original metadata and bytes, usable by existing history command',async()=>{
 const result=await exporter.exportNote(note,'json',load);
 assert.equal(result.mime,'application/json');
 const parsed=JSON.parse(result.text);
 assert.equal(parsed.version,1);assert.deepEqual(parsed.note,note);
 assert.deepEqual(parsed.attachments,[{id:'s',data:png}]);
 const initial=initialWorkspace(new Organization([{id:'root',name:'Root',parentId:null}],[],{},[]));
 const prepared=prepareWorkspaceCommand(initial,{type:'history-add',...parsed.note,attachments:parsed.attachments},0);
 assert.deepEqual(prepared.snapshot.history[0],note);
 assert.deepEqual(prepared.attachments.add[0].bytes,decodeImageData(png));
});
test('missing or mismatched bytes reject whole export',async()=>{
 await assert.rejects(exporter.exportNote(note,'html',async()=>null),/screenshot/i);
 await assert.rejects(exporter.exportNote(note,'json',async()=>({mime:'image/png',bytes:new Uint8Array(72)})),/PNG/i);
 await assert.rejects(exporter.exportNote(note,'pdf',load),/format/i);
});
test('legacy note stays literal; no image reads, safe filename and no fake migration',async()=>{
 const legacy={...note,title:'../a:b?',content:'Text <b> &',document:undefined};
 const result=await exporter.exportNote(legacy,'html',()=>{throw Error('unexpected load');});
 assert.ok(result.text.includes('Text &lt;b&gt; &amp;'));
 assert.ok(!/[\\/:?]/.test(result.filename));
 assert.ok(result.filename.endsWith('.html'));
 const json=JSON.parse((await exporter.exportNote(legacy,'json',()=>{throw Error('unexpected load');})).text);
 assert.equal(json.note.document,undefined);assert.deepEqual(json.attachments,[]);
});
