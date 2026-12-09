import test from 'node:test';
import assert from 'node:assert/strict';
import * as dom from '../src/presentation/dom.js';

test('viewport observation preserves resize, layer and panel policies and disposes resources',()=>{
 assert.equal(typeof dom.observeViewport,'function','shared browser viewport observer must exist');
 const canvas=new EventTarget(),surface=new EventTarget(),panel=new EventTarget(),media=new EventTarget();
 const calls=[],observers=[];
 const originalResize=globalThis.ResizeObserver,originalMutation=globalThis.MutationObserver;
 class Observer{
  constructor(callback){this.callback=callback;this.targets=[];this.disconnected=false;observers.push(this);}
  observe(target,options){this.targets.push({target,options});}
  disconnect(){this.disconnected=true;}
 }
 globalThis.ResizeObserver=Observer;globalThis.MutationObserver=Observer;
 try{
  let active=false;
  const dispose=dom.observeViewport({canvas,surface,panels:[panel],reducedMotion:media,
   resize:()=>calls.push('resize'),invalidate:()=>calls.push('draw'),
   onPositionChange:()=>calls.push('position'),shouldInvalidatePanels:()=>active});
  assert.deepEqual(calls,['resize']);
  const resize=observers.find(o=>o.targets.some(t=>t.target===canvas));
  const mutation=observers.find(o=>o.targets.some(t=>t.target===panel));
  assert.deepEqual(mutation.targets.find(t=>t.target===panel).options,{attributes:true,attributeFilter:['hidden']});
  assert.deepEqual(mutation.targets.find(t=>t.target===surface).options,{attributes:true,attributeFilter:['data-position']});
  resize.callback([]);mutation.callback([{target:panel,attributeName:'hidden'}]);
  assert.deepEqual(calls,['resize','resize']);
  active=true;mutation.callback([{target:panel,attributeName:'hidden'}]);
  mutation.callback([{target:surface,attributeName:'data-position'}]);
  surface.dispatchEvent(new Event('transitionend'));media.dispatchEvent(new Event('change'));
  assert.deepEqual(calls,['resize','resize','draw','position','draw','draw','draw']);
  dispose();assert.ok(observers.every(o=>o.disconnected));
  surface.dispatchEvent(new Event('transitionend'));media.dispatchEvent(new Event('change'));
  assert.equal(calls.length,7);
 }finally{
  if(originalResize===undefined)delete globalThis.ResizeObserver;else globalThis.ResizeObserver=originalResize;
  if(originalMutation===undefined)delete globalThis.MutationObserver;else globalThis.MutationObserver=originalMutation;
 }
});
