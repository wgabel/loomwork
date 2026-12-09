import test from 'node:test';
import assert from 'node:assert/strict';
import * as editor from '../src/presentation/editor-session.js';

const make=execute=>{
  assert.equal(typeof editor.EditorSession,'function','shared editor session must exist');
  return new editor.EditorSession(execute);
};
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};

test('editor drafts guard navigation and preserve editor-specific discard behavior',()=>{
  const session=make(()=>{});
  const view=session.beginView({writable:true,revision:0});
  let value='original',asked=0;
  view.draftChecks.push(()=>value!=='original');
  assert.equal(session.busy,false);
  value='changed';view.updateDirty();
  assert.equal(session.busy,true);
  assert.equal(session.canLeave({confirmDiscard:()=>{asked++;return false;}}),false);
  assert.equal(value,'changed');
  assert.equal(session.canLeave({confirmDiscard:()=>{asked++;return true;},discard:()=>{value='original';}}),true);
  assert.equal(session.busy,false);
  assert.equal(asked,2);
});

test('read-only, foreign drafts and pending operations guard shared save execution',async()=>{
  const gate=deferred(),calls=[],messages=[];
  const session=make((...args)=>{calls.push(args);return gate.promise;});
  let view=session.beginView({writable:false,revision:2});
  assert.equal(await session.run(view,{type:'rename'},null),false);
  const own=()=>true,other=()=>true;
  let allow=false;
  view=session.beginView({writable:true,revision:7,confirmOtherDraft:()=>allow,announce:(...args)=>messages.push(args)});
  view.draftChecks.push(own,other);
  const enabled={disabled:false},disabled={disabled:true};
  view.controls.push(enabled,disabled);
  const command={type:'rename',id:'node',name:'New'};
  assert.equal(await session.run(view,command,own),false);
  assert.equal(calls.length,0);
  allow=true;
  const saving=session.run(view,command,own);
  assert.equal(session.busy,true);
  assert.equal(enabled.disabled,true);
  assert.equal(await session.run(view,command,own),false);
  assert.equal(session.canLeave({onPending:()=>messages.push(['pending'])}),false);
  assert.deepEqual(calls,[[command,7]]);
  gate.resolve();
  assert.equal(await saving,true);
  assert.equal(enabled.disabled,false);
  assert.equal(disabled.disabled,true);
  assert.equal(session.busy,false);
  assert.deepEqual(messages,[['Saving…'],['pending'],['Changes saved','success']]);
});

test('save rejection leaves draft and prior disabled state intact',async()=>{
  const session=make(async()=>{throw new Error('Revision conflict');});
  const messages=[],view=session.beginView({writable:true,revision:3,announce:(...args)=>messages.push(args)});
  const own=()=>true,control={disabled:false},reset={disabled:true};
  view.draftChecks.push(own);view.updateDirty();
  view.controls.push(control,reset);
  assert.equal(await session.run(view,{type:'set-color'},own),false);
  assert.equal(session.busy,true);
  assert.equal(control.disabled,false);
  assert.equal(reset.disabled,true);
  assert.deepEqual(messages,[['Saving…'],['Revision conflict','error']]);
});

test('synchronous save rerender retains pending guard without stale announcements',async()=>{
  const gate=deferred(),messages=[];
  const session=make(()=>gate.promise);
  const view=session.beginView({writable:true,revision:4,announce:(...args)=>messages.push(args)});
  const save=session.run(view,{type:'rename'});
  const replacement=session.beginView({writable:true,revision:5,announce:(...args)=>messages.push(['new',...args])});
  assert.equal(session.busy,true);
  assert.equal(await session.run(replacement,{type:'rename'}),false);
  gate.resolve();
  assert.equal(await save,true);
  assert.equal(session.busy,false);
  assert.deepEqual(messages,[['Saving…']]);
});

test('obsolete completion cannot unlock a later save after reset',async()=>{
  const first=deferred(),second=deferred(),messages=[];
  let calls=0;
  const session=make(()=>++calls===1?first.promise:second.promise);
  const view=session.beginView({writable:true,revision:1,announce:(...args)=>messages.push(args)});
  const old=session.run(view,{type:'rename'});
  session.reset();
  const replacement=session.beginView({writable:true,revision:2});
  const current=session.run(replacement,{type:'rename'});
  first.reject(new Error('obsolete'));
  assert.equal(await old,false);
  assert.equal(session.busy,true);
  assert.deepEqual(messages,[['Saving…']]);
  second.resolve();
  assert.equal(await current,true);
  assert.equal(session.busy,false);
});

test('editor-specific success callback may replace its view',async()=>{
  const session=make(async()=>{});
  let saved=0;
  const view=session.beginView({writable:true,revision:0,onSaved:()=>{saved++;session.beginView({writable:true,revision:1});}});
  assert.equal(await session.run(view,{type:'set-color'}),true);
  assert.equal(saved,1);
  assert.equal(session.busy,false);
});
