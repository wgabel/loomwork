import test from 'node:test';
import assert from 'node:assert/strict';
import * as placement from '../src/presentation/context-toolbar-position.js';
import {advancedContextActions} from '../src/presentation/context-toolbar.js';

test('unanchored creation opens below its initiating control and stays inside viewport',()=>{
  const viewport={left:0,top:0,right:900,bottom:600,side:'right'};
  const size={width:192,height:300};
  assert.deepEqual(placement.creationContextPosition({left:110,top:8,right:200,bottom:40},size,viewport),{left:110,top:48,right:302,bottom:348,side:'bottom'});
  assert.deepEqual(placement.creationContextPosition({left:260,top:8,right:310,bottom:40},{width:192,height:200},{left:0,top:0,right:320,bottom:400,side:'bottom'}),{left:120,top:48,right:312,bottom:248,side:'bottom'});
});
test('creation does not overlap its initiating control when vertical space is insufficient',()=>{
  assert.equal(placement.creationContextPosition({left:10,top:80,right:100,bottom:100},{width:192,height:150},{left:0,top:0,right:320,bottom:220}),null);
});
test('Structure work is directly available without full properties',()=>{
  const model={parent:null,children:[],links:[],linkCandidates:[],canAddExternal:false,work:{canCreateProject:true,canCreateItem:true,projects:[],items:[]}};
  assert.ok(advancedContextActions(model,{writable:true,spatial:true}).some(a=>a.id==='work'));
  assert.ok(!advancedContextActions(model,{writable:false,spatial:true}).some(a=>a.id==='work'));
  model.work.items=[{id:'task'}];
  assert.ok(advancedContextActions(model,{writable:false,spatial:true}).some(a=>a.id==='work'));
});
