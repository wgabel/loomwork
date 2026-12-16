import test from 'node:test';
import assert from 'node:assert/strict';
import {DockedEditorPanel} from '../src/presentation/docked-editor-panel.js';

function setup(){
  const body={},canvas={},other={},doc={activeElement:canvas,body},workspace={dataset:{editorOpen:'false'}};
  const events={},stage={inert:false},styles=new Map(),controls=new Map();
  workspace.querySelector=()=>stage;
  const panel={ownerDocument:doc,dataset:{},inert:true,setAttribute(){},style:{setProperty:(name,value)=>styles.set(name,value),removeProperty:name=>styles.delete(name)},querySelector:selector=>{
    if(!controls.has(selector))controls.set(selector,{hidden:true,attributes:new Map(),addEventListener(){},setAttribute(name,value){this.attributes.set(name,value);}});
    return controls.get(selector);
  },addEventListener:(name,fn)=>events[name]=fn};
  const content={replaceChildren(...nodes){this.nodes=nodes;}};
  let frame=null,releases=0,attempts=0,ready=false;
  const controller=new DockedEditorPanel(workspace,panel,content,{back(){},focusCanvas(){doc.activeElement=canvas;},reducedMotion:{matches:true,addEventListener(){}},requestFrame:fn=>{frame=fn;return 1;},cancelFrame:()=>{frame=null;}});
  const input={focus(){attempts++;if(ready)doc.activeElement=input;}};
  const show=()=>controller.show('selected',{content:{},input,release(){releases++;}});
  return {controller,doc,input,canvas,other,panel,show,stage,styles,controls,content,ready(){ready=true;},paint(){const callback=frame;frame=null;callback?.();},end(){events.transitionend({target:panel,propertyName:'flex-basis'});},attempts:()=>attempts,releases:()=>releases};
}
test('docked editor retries focus after layout if the initial attempt fails',()=>{
  const h=setup();h.show();assert.equal(h.attempts(),1);assert.equal(h.doc.activeElement,h.canvas);
  h.ready();h.paint();assert.equal(h.doc.activeElement,h.input);
  h.end();assert.equal(h.attempts(),2);
});
test('docked editor retries at transition end if the first frame was still clipped',()=>{
  const h=setup();h.show();h.paint();h.ready();h.end();assert.equal(h.doc.activeElement,h.input);
});
test('docked editor focus retry respects a deliberate focus change',()=>{
  const h=setup();h.show();h.doc.activeElement=h.other;h.ready();h.paint();h.end();
  assert.equal(h.doc.activeElement,h.other);assert.equal(h.attempts(),1);
});
test('closing cancels scheduled focus and releases the loan once',()=>{
  const h=setup();h.show();h.controller.close();h.ready();h.paint();h.end();
  assert.equal(h.doc.activeElement,h.canvas);assert.equal(h.releases(),1);assert.equal(h.panel.inert,true);
});

test('all editor kinds use the same host and retain explicit mode and identity',()=>{
  const h=setup();h.ready();
  for(const mode of ['create','edit','task','read']){
    h.controller.show('id-'+mode,{content:{},input:h.input,release(){}},{title:mode,mode});
    assert.equal(h.controller.mode,mode);assert.equal(h.controller.entityId,'id-'+mode);
    h.controller.close({restoreFocus:false});assert.equal(h.controller.mode,null);
  }
});

test('note size and focus reuse the same loan without discarding its state',()=>{
  const h=setup();h.ready();
  const document={querySelector:selector=>selector==='.manuscript-form'?{}:null};
  let released=0;
  h.controller.show('note',{content:document,input:h.input,release(){released++;}});
  assert.equal(h.controller.documentOpen,true);
  assert.equal(h.styles.get('--note-share'),'70%');
  h.controller.setShare(67,{persist:false,snap:true});
  assert.equal(h.styles.get('--note-share'),'70%');
  h.controller.setShare(55,{persist:false});
  assert.equal(h.styles.get('--note-share'),'55%');
  assert.equal(h.controller.setFocus(true),true);
  assert.equal(h.stage.inert,true);
  assert.equal(h.panel.dataset.focused,'true');
  assert.equal(h.content.nodes[0],document);
  assert.equal(h.doc.activeElement,h.input);
  assert.equal(released,0);
  assert.equal(h.controller.setFocus(false),true);
  assert.equal(h.stage.inert,false);
  assert.equal(h.styles.get('--note-share'),'55%');
  h.controller.close();
  assert.equal(released,1);
  assert.equal(h.panel.dataset.document,undefined);
  assert.equal(h.styles.has('--note-share'),false);
  h.show();
  assert.equal(h.controller.documentOpen,false);
  assert.equal(h.styles.has('--note-share'),false);
});
