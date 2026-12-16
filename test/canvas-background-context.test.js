import test from 'node:test';
import assert from 'node:assert/strict';
import {bindCanvas} from '../src/canvas/interaction.js';

function setup({eligible=true,node=false}={}){
  const canvas=new EventTarget();
  Object.assign(canvas,{clientWidth:400,clientHeight:300,getBoundingClientRect:()=>({left:0,top:0,width:400,height:300}),setPointerCapture(){},classList:{add(){},remove(){}}});
  const calls={open:0,pick:0,pan:0,drag:0,pinch:0,keyboard:0};
  const dispose=bindCanvas(canvas,{
    camera:{scale:1,pan(){calls.pan++;},gesture(){calls.pinch++;},zoomAt(){}},invalidate(){},
    pick(){calls.pick++;},focus(){},dragCandidate:()=>node?{id:'n'}:null,
    beginNodeDrag:()=>{calls.drag++;return {move(){},finish(){},cancel(){}};},
    contextMenu:{eligible:()=>eligible,open:(_point,options)=>{assert.equal(options.touch,true);calls.open++;return true;},keyboard:()=>{calls.keyboard++;return true;}}
  });
  const pointer=(type,{id=1,x=100,y=100}={})=>{
    const e=new Event(type,{cancelable:true});
    Object.assign(e,{button:0,pointerId:id,pointerType:'touch',clientX:x,clientY:y});canvas.dispatchEvent(e);
  };
  return {canvas,pointer,calls,dispose};
}
test('stationary background touch hold opens once and release never selects',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const {pointer,calls,dispose}=setup();
  pointer('pointerdown');t.mock.timers.tick(499);assert.equal(calls.open,0);
  t.mock.timers.tick(1);assert.equal(calls.open,1);
  pointer('pointermove',{x:120});pointer('pointerup');assert.equal(calls.pick,0);assert.equal(calls.pan,0);
  dispose();
});
test('tap, pan, second touch and cancellation do not open a background menu',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  for(const finish of ['tap','pan','pinch','cancel']){
    const {pointer,calls,dispose}=setup();pointer('pointerdown');
    if(finish==='tap')pointer('pointerup');
    if(finish==='pan')pointer('pointermove',{x:120});
    if(finish==='pinch')pointer('pointerdown',{id:2,x:200});
    if(finish==='cancel')pointer('pointercancel');
    t.mock.timers.tick(600);assert.equal(calls.open,0,finish);dispose();
  }
});
test('moving after a node hold drags, stationary release opens its menu, and read-only blank touch stays inert',t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const n=setup({node:true});n.pointer('pointerdown');t.mock.timers.tick(500);
  assert.equal(n.calls.drag,0);assert.equal(n.calls.open,0);
  n.pointer('pointermove',{x:120});n.pointer('pointerup',{x:120});
  assert.equal(n.calls.drag,1);assert.equal(n.calls.open,0);n.dispose();
  const stationary=setup({node:true});stationary.pointer('pointerdown');t.mock.timers.tick(500);
  stationary.pointer('pointerup');
  assert.equal(stationary.calls.open,1);assert.equal(stationary.calls.drag,0);assert.equal(stationary.calls.pick,0);stationary.dispose();
  const r=setup({eligible:false});r.pointer('pointerdown');t.mock.timers.tick(500);
  assert.equal(r.calls.open,0);r.pointer('pointerup');r.dispose();
});
test('keyboard canvas context action is available without a pointer',()=>{
  const {canvas,calls,dispose}=setup();const e=new Event('keydown',{cancelable:true});
  Object.assign(e,{key:'F10',shiftKey:true});canvas.dispatchEvent(e);
  assert.equal(calls.keyboard,1);assert.equal(e.defaultPrevented,true);dispose();
});
