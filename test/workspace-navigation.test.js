import test from 'node:test';
import assert from 'node:assert/strict';
import * as panels from '../src/presentation/panels.js';

test('workspace navigation retains compact selection and Escape focus without a second panel',()=>{
  const previous=globalThis.document;
  const listeners={};
  const doc={activeElement:null,addEventListener:(name,fn)=>{listeners[name]=fn;},getElementById:()=>null};
  globalThis.document=doc;
  try{
    const control=()=>({handlers:{},attributes:{},addEventListener(name,fn){this.handlers[name]=fn;},setAttribute(name,value){this.attributes[name]=value;},focus(){doc.activeElement=this;}});
    const toggle=control(),close=control(),panel={hidden:false,contains:node=>node===close};
    const media={matches:true,addEventListener(name,fn){this.change=fn;}};
    const nav=new panels.WorkspaceNavigation({panel,toggle,close,media});
    assert.equal(panel.hidden,true);
    toggle.handlers.click();assert.equal(panel.hidden,false);assert.equal(doc.activeElement,close);
    nav.revealSelection();assert.equal(panel.hidden,true);assert.equal(doc.activeElement,toggle);
    toggle.handlers.click();const event={key:'Escape',defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
    listeners.keydown(event);assert.equal(panel.hidden,true);assert.equal(event.defaultPrevented,true);assert.equal(doc.activeElement,toggle);
    media.matches=false;media.change();assert.equal(panel.hidden,false);
    nav.revealSelection();assert.equal(panel.hidden,false);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
