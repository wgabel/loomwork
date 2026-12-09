import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {labelCandidates,packLabels} from '../src/canvas/labels.js';

const entity=(id,kind,x,y,radius,extra={})=>Object.freeze({id,kind,x,y,radius,root:kind==='company',name:id,...extra});
const measure=text=>Array.from(text).length*7;
const label=(node,camera,selected=null,width=800,height=600,showWork=true)=>packLabels(labelCandidates([node],camera,selected,width,height,showWork),width,height,measure)[0];
const texts=label=>label.lines.map(line=>line.text);

test('zoom reveals actual context without changing geometry or text size class',()=>{
  const n=entity('Engineering','department',0,0,22,{childCount:4,parentName:'Acme',openWork:3});
  const c=new Camera();c.center(0,0,800,600);
  c.scale=.5;const far=label(n,c);
  assert.deepEqual(texts(far),['Engineering']);
  c.scale=1;const near=label(n,c);
  assert.deepEqual(texts(near),['Engineering','4 children']);
  c.scale=2;const deep=label(n,c);
  assert.deepEqual(texts(deep),['Engineering','4 children','Acme · 3 open']);
  assert.equal(far.lines[0].kind,deep.lines[0].kind);
  assert.deepEqual([n.x,n.y,n.radius],[0,0,22]);
});
test('selection prioritizes identity but does not force detail at distant zoom',()=>{
  const c=new Camera();c.scale=.2;c.center(0,0,800,600);
  const n=entity('Person','person',0,0,6,{parentName:'Platform'});
  assert.equal(label(n,c),undefined);
  assert.deepEqual(texts(label(n,c,'Person')),['Person']);
});
test('company landmarks remain eligible even at tiny projected radius',()=>{
  const c=new Camera();c.scale=.02;c.center(0,0,320,500);
  assert.deepEqual(texts(label(entity('Acme','company',0,0,32),c,null,320,500)),['Acme']);
});
test('actual context is used and work overlay is respected',()=>{
  const c=new Camera();c.scale=6;c.center(0,0,800,600);
  const p=entity('Alex','person',0,0,6,{parentName:'Platform',openWork:1,childCount:0});
  assert.deepEqual(texts(label(p,c,null,800,600,false)),['Alex','0 children','Platform']);
  const company=entity('Supplier','company',0,0,24,{organizationType:'vendor',childCount:0});
  assert.deepEqual(texts(label(company,c)),['Supplier','0 children']);
  assert.deepEqual(texts(label(entity('Unknown','team',0,0,13),c)),['Unknown']);
});
test('optional detail yields to neighboring identities and stays inside viewport',()=>{
  const c=new Camera();
  const a=entity('Alpha','department',150,100,22,{childCount:3});
  const b=entity('Beta','team',150,133,13);
  const labels=packLabels(labelCandidates([a,b],c,null,320,400),320,400,measure);
  assert.deepEqual(labels.map(l=>l.node.id),['Alpha','Beta']);
  assert.deepEqual(texts(labels[0]),['Alpha']);
  for(const l of labels)for(const line of l.lines){
    assert.ok(line.box.left>=0&&line.box.right<=320&&line.box.top>=0&&line.box.bottom<=400);
  }
});
test('long identity is ellipsized without compressing glyphs',()=>{
  const c=new Camera();const n=entity('Very long engineering organization name 😀','company',8,100,32);
  const l=label(n,c,null,320,400);
  assert.ok(l.lines[0].text.endsWith('…'));
  assert.ok(measure(l.lines[0].text)<=160);
  assert.ok(l.lines[0].box.left>=0);
});
test('selected anchor includes all accepted detail rows',()=>{
  const c=new Camera();c.scale=2;c.center(0,0,800,600);
  const n=entity('Engineering','department',0,0,22,{childCount:2,parentName:'Acme'});
  const l=label(n,c,'Engineering');
  assert.equal(l.lines.length,3);
  assert.equal(l.box.bottom,l.lines[2].box.bottom);
  assert.ok(l.lines.every(line=>line.box.left>=l.box.left&&line.box.right<=l.box.right));
});
