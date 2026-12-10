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
