import test from 'node:test';
import assert from 'node:assert/strict';
import {Inspector} from '../src/presentation/inspector.js';

/** Small DOM identity fixture: the browser suite tests actual painted geometry.
 * This test specifically protects form ownership and original event bindings. */
class Node {
  constructor(tag){this.tag=tag;this.children=[];this.parentNode=null;this.className='';}
  remove(){if(this.parentNode){const siblings=this.parentNode.children;siblings.splice(siblings.indexOf(this),1);this.parentNode=null;}}
  append(...nodes){for(const node of nodes){node.remove();this.children.push(node);node.parentNode=this;}}
  before(node){const parent=this.parentNode;node.remove();parent.children.splice(parent.children.indexOf(this),0,node);node.parentNode=parent;}
  replaceWith(node){this.before(node);this.remove();}
  closest(tag){return this.tag===tag?this:this.parentNode?.closest(tag);}
}
test('borrowed context form retains original identity and releases to its exact slot',()=>{
  const previous=globalThis.document;
  globalThis.document={createElement:tag=>new Node(tag),createComment:()=>new Node('comment')};
  try{
    const root=new Node('section'),before=new Node('h2'),form=new Node('form'),after=new Node('p'),input=new Node('input');
    input.disabled=false;input.value='Draft';form.append(input);root.append(before,form,after);
    root.querySelector=selector=>selector==='[name="entity-name"]'?input:null;
    const editor=new Inspector(root,{execute:()=>{throw Error('borrow must not execute a command');}});
    const loan=editor.borrowContextForm('edit');
    assert.equal(loan.input,input);assert.equal(loan.content.children[0],form);assert.equal(root.children[1].tag,'comment');
    input.value='Changed draft';loan.release();
    assert.deepEqual(root.children,[before,form,after]);assert.equal(input.value,'Changed draft');
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
test('unavailable or disabled original forms cannot be borrowed',()=>{
  const form=new Node('form'),input=new Node('input');form.append(input);input.disabled=true;
  const root={querySelector:selector=>selector==='[name="child-name"]'?input:null};
  const editor=new Inspector(root,{execute:()=>{}});
  assert.equal(editor.borrowContextForm('add'),null);
  assert.equal(editor.borrowContextForm('more'),null);
  assert.equal(editor.borrowContextForm('edit-color'),null);
});

test('placement borrows the original disclosure and restores its previous open state',()=>{
  const previous=globalThis.document;
  globalThis.document={createElement:tag=>new Node(tag),createComment:()=>new Node('comment')};
  try{
    const root=new Node('section'),placement=new Node('details'),pin=new Node('button');
    placement.tagName='DETAILS';placement.open=false;placement.hidden=false;
    placement.querySelector=()=>pin;placement.append(pin);root.append(placement);
    root.querySelector=selector=>selector==='.layout-settings'?placement:null;
    const editor=new Inspector(root,{execute:()=>{}});
    const loan=editor.borrowContextForm('placement');
    assert.equal(loan.content.children[0],placement);assert.equal(loan.input,pin);assert.equal(placement.open,true);
    loan.release();assert.equal(root.children[0],placement);assert.equal(placement.open,false);
    placement.hidden=true;assert.equal(editor.borrowContextForm('placement'),null);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
test('move and root creation borrow their existing command forms',()=>{
  const previous=globalThis.document;
  globalThis.document={createElement:tag=>new Node(tag),createComment:()=>new Node('comment')};
  try{
    const root=new Node('section'),move=new Node('form'),parent=new Node('select'),add=new Node('form'),name=new Node('input');
    move.append(parent);add.append(name);root.append(move,add);
    root.querySelector=selector=>selector==='[name="entity-parent"]'?parent:selector==='[name="external-name"]'?name:null;
    const editor=new Inspector(root,{execute:()=>{}});
    for(const [action,form,input] of [['move',move,parent],['add-root',add,name]]){
      const loan=editor.borrowContextForm(action);assert.equal(loan.input,input);assert.equal(loan.content.children[0],form);loan.release();
    }
    assert.deepEqual(root.children,[move,add]);
  }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
