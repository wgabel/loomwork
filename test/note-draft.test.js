import test from 'node:test';
import assert from 'node:assert/strict';
import * as draftModule from '../src/presentation/note-draft.js';
const image=(id)=>({type:'image',id,mime:'image/png',width:1,height:1,byteLength:72,alt:'Screenshot'});
const bytes=new Uint8Array(72);
const textBlock=text=>({type:'text',text});
test('unchanged runs preserve exact text and block boundaries including CRLF',()=>{
 const document={version:1,blocks:[textBlock('A\r\n'),textBlock('B'),image('old'),textBlock('C')]};
 const draft=new draftModule.NoteDraft(document);
 assert.equal(draft.parts[0].text,'A\nB');
 assert.deepEqual(draft.document(),document);
 assert.equal(draft.dirty,false);
 draft.setText(draft.parts[2],'Changed');
 assert.deepEqual(draft.document().blocks,[...document.blocks.slice(0,3),textBlock('Changed')]);
 assert.equal(draft.dirty,true);
 assert.deepEqual(draft.attachments(),[]);
});
test('paste splits selected text and preserves ordered screenshots and payload identity',()=>{
 const draft=new draftModule.NoteDraft({version:1,blocks:[textBlock('Before replace After')]});
 const tail=draft.insert(draft.parts[0],7,14,[{block:image('a'),bytes},{block:image('b'),bytes}]);
 assert.equal(tail.text,' After');
 assert.deepEqual(draft.document().blocks,[textBlock('Before '),image('a'),image('b'),textBlock(' After')]);
 assert.deepEqual(draft.attachments().map(x=>x.id),['a','b']);
 draft.remove('a');
 assert.deepEqual(draft.attachments().map(x=>x.id),['b']);
 assert.deepEqual(draft.document().blocks,[textBlock('Before '),image('b'),textBlock(' After')]);
});
test('invalid paste batch is atomic and retained image IDs cannot be replaced',()=>{
 const document={version:1,blocks:[textBlock('A'),image('old'),textBlock('B')]};
 const draft=new draftModule.NoteDraft(document);
 assert.throws(()=>draft.insert(draft.parts[0],0,0,[{block:image('new'),bytes},{block:image('old'),bytes}]),/image/i);
 assert.deepEqual(draft.document(),document);
 assert.equal(draft.dirty,false);
 assert.deepEqual(draft.attachments(),[]);
});
test('new bytes and image count are bounded before mutation',()=>{
 const draft=new draftModule.NoteDraft({version:1,blocks:[textBlock('A')]});
 assert.throws(()=>draft.insert(draft.parts[0],0,0,Array.from({length:65},(_,i)=>({block:image(String(i)),bytes}))),/image/i);
 assert.throws(()=>draft.insert(draft.parts[0],0,0,[{block:image('bad'),bytes:new Uint8Array(1)}]),/image/i);
 assert.equal(draft.dirty,false);
});
test('image-only documents provide editable text before and after without persisting artificial empty runs',()=>{
 const document={version:1,blocks:[image('old')]};
 const draft=new draftModule.NoteDraft(document);
 assert.equal(draft.parts.length,3);
 assert.deepEqual(draft.document(),document);
 draft.setText(draft.parts[2],'After');
 assert.deepEqual(draft.document().blocks,[image('old'),textBlock('After')]);
});
