import test from 'node:test';
import assert from 'node:assert/strict';
import {Workspace} from '../src/application/workspace.js';
import {createDemo} from '../src/infrastructure/demo.js';
import {project} from '../src/canvas/projections.js';
import {Camera} from '../src/canvas/camera.js';
import {bindCanvas} from '../src/canvas/interaction.js';

test('workspace deselection survives a snapshot refresh without changing disclosure',()=>{
 const org=createDemo(2,2,3),w=new Workspace(org);w.focus('d-0-t-0');
 const before=project(w,'radial').nodes.map(n=>[n.id,n.x,n.y]);
 assert.equal(w.deselect(),true);assert.equal(w.selectedId,null);
 w.replaceOrganization(org);assert.equal(w.selectedId,null);
 assert.deepEqual(project(w,'radial').nodes.map(n=>[n.id,n.x,n.y]),before);
 assert.equal(w.deselect(),false);assert.equal(w.select('d-0'),true);
 assert.equal(w.selectedId,'d-0');
});
function adapter(){
 const listeners=new Map(),calls={pick:0,clear:0},camera=new Camera();
 const canvas={clientWidth:400,clientHeight:300,getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),
 classList:{add(){},remove(){}},setPointerCapture(){},addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener(){}};
 bindCanvas(canvas,{camera,invalidate(){},pick(){calls.pick++;return null;},focus(){},deselect(){calls.clear++;}});
 const emit=(type,extra={})=>{const e={type,button:0,pointerId:1,pointerType:'mouse',clientX:40,clientY:40,detail:1,preventDefault(){this.defaultPrevented=true;},...extra};listeners.get(type)(e);return e;};
 return {calls,emit,camera};
}
test('Escape requests deselection through the shared canvas adapter',()=>{
 const {calls,emit}=adapter();const e=emit('keydown',{key:'Escape'});
 assert.equal(calls.clear,1);assert.equal(e.defaultPrevented,true);
});
test('mouse/touch pans and pinch never become background clicks',()=>{
 const {calls,emit}=adapter();
 emit('pointerdown');emit('pointermove',{clientX:100});emit('pointerup',{clientX:100});emit('click');assert.equal(calls.pick,0);
 emit('pointerdown',{pointerType:'touch'});emit('pointerdown',{pointerType:'touch',pointerId:2,clientX:90});emit('pointermove',{pointerType:'touch',pointerId:2,clientX:130});emit('pointerup',{pointerType:'touch',pointerId:2});emit('pointerup',{pointerType:'touch'});assert.equal(calls.pick,0);
 emit('pointerdown',{pointerType:'touch'});emit('pointerup',{pointerType:'touch'});assert.equal(calls.pick,1);
});
