import test from 'node:test';
import assert from 'node:assert/strict';
import {NoteDraft} from '../src/presentation/note-draft.js';
import {readNoteTokens} from '../src/presentation/note-block-editor.js';
const image=id=>({type:'image',id,mime:'image/png',width:1,height:1,byteLength:72,alt:'Screenshot'});
const bytes=new Uint8Array(72),textBlock=text=>({type:'text',text}),ref=id=>({type:'image',id});
test('unchanged runs preserve exact text and block boundaries including CRLF',()=>{
 const document={version:1,blocks:[textBlock('A\r\n'),textBlock('B'),image('old'),textBlock('C')]};
 const draft=new NoteDraft(document);
 draft.replaceContent([textBlock('A\nB'),ref('old'),textBlock('C')]);
 assert.deepEqual(draft.document(),document);assert.equal(draft.dirty,false);
 draft.replaceContent([textBlock('A\nB'),ref('old'),textBlock('Changed')]);
 assert.deepEqual(draft.document().blocks,[...document.blocks.slice(0,3),textBlock('Changed')]);assert.equal(draft.dirty,true);
 assert.deepEqual(draft.attachments(),[]);
});
test('single document retains ordered screenshots and payload identity, including removal and undo',()=>{
 const draft=new NoteDraft({version:1,blocks:[textBlock('Before replace After')]});
 const tokens=[textBlock('Before '),ref('a'),ref('b'),textBlock(' After')];
 draft.replaceContent(tokens,[{block:image('a'),bytes},{block:image('b'),bytes}]);
 assert.deepEqual(draft.document().blocks,[textBlock('Before '),image('a'),image('b'),textBlock(' After')]);
 assert.deepEqual(draft.attachments().map(x=>x.id),['a','b']);
 draft.replaceContent(tokens.filter(t=>t.id!=='a'));
 assert.deepEqual(draft.attachments().map(x=>x.id),['b']);
 draft.replaceContent(tokens);
 assert.deepEqual(draft.attachments().map(x=>x.id),['a','b']);
});
test('invalid paste batch is atomic and retained image IDs cannot be replaced',()=>{
 const document={version:1,blocks:[textBlock('A'),image('old'),textBlock('B')]};
 const draft=new NoteDraft(document);
 assert.throws(()=>draft.replaceContent([ref('new'),ref('old')],[{block:image('new'),bytes},{block:image('old'),bytes}]),/image/i);
 assert.deepEqual(draft.document(),document);assert.equal(draft.dirty,false);assert.deepEqual(draft.attachments(),[]);
});
test('new bytes and image count are bounded before mutation',()=>{
 const draft=new NoteDraft({version:1,blocks:[textBlock('A')]});
 const captures=Array.from({length:65},(_,i)=>({block:image(String(i)),bytes}));
 assert.throws(()=>draft.replaceContent(captures.map(c=>ref(c.block.id)),captures),/image/i);
 assert.throws(()=>draft.replaceContent([ref('bad')],[{block:image('bad'),bytes:new Uint8Array(1)}]),/image/i);
 assert.equal(draft.dirty,false);
});
test('image-only documents provide text insertion without artificial empty runs',()=>{
 const document={version:1,blocks:[image('old')]},draft=new NoteDraft(document);
 draft.replaceContent([ref('old')]);assert.deepEqual(draft.document(),document);
 draft.replaceContent([ref('old'),textBlock('After')]);assert.deepEqual(draft.document().blocks,[image('old'),textBlock('After')]);
});
const text=value=>({nodeType:3,nodeValue:value});
const el=(tagName,childNodes=[],dataset={})=>({nodeType:1,tagName,childNodes,dataset});
test('DOM traversal ignores image controls, preserves literal text and native paragraph breaks',()=>{
 const img=el('DIV',[el('BUTTON',[text('View original')]),el('INPUT')],{imageId:'a'});
 const root=el('DIV',[text('Before '),img,text(' After'),el('DIV',[text('Next')]),el('DIV',[el('BR')])]);
 assert.deepEqual(readNoteTokens(root),[textBlock('Before '),ref('a'),textBlock(' After\nNext\n')]);
});
test('empty root, adjacent images and terminal browser caret placeholder do not create text blocks',()=>{
 assert.deepEqual(readNoteTokens(el('DIV',[el('BR')])),[]);
 assert.deepEqual(readNoteTokens(el('DIV',[el('DIV',[],{imageId:'a'}),el('DIV',[],{imageId:'b'}),el('BR')])),[ref('a'),ref('b')]);
});

test('browser-inserted image layout breaks are not text, but deliberate breaks remain',()=>{
 const img=el('DIV',[],{imageId:'a'});
 const layout=el('BR',[],{noteLayoutBreak:''}),intentional=el('BR');
 assert.deepEqual(readNoteTokens(el('DIV',[text('Before '),layout,img,text(' After')])),[textBlock('Before '),ref('a'),textBlock(' After')]);
 assert.deepEqual(readNoteTokens(el('DIV',[text('Before '),intentional,layout,img,text(' After')])),[textBlock('Before \n'),ref('a'),textBlock(' After')]);
});
