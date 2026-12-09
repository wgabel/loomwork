import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import * as labels from '../src/canvas/labels.js';
const {labelCandidates,packLabels}=labels;
const measure=text=>Array.from(text).length*7;
const entity=(id,kind,x,y,radius,extra={})=>Object.freeze({id,kind,x,y,radius,root:kind==='company',name:id,...extra});
const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const pack=(nodes,{selected=null,reserved=[],obstacles=[],width=320,height=400}={})=>packLabels(labelCandidates(nodes,new Camera(),selected,width,height),width,height,measure,{reserved,obstacles});

test('rail and its text exclude label rows, with a nearby side fallback',()=>{
  const n=entity('Engineering','department',230,160,20);
  const rail={left:255,top:70,right:320,bottom:260};
  const result=pack([n],{selected:n.id,reserved:[rail]});
  assert.equal(result.length,1);
  assert.equal(result[0].placement,'left');
  assert.ok(result[0].lines.every(line=>!overlaps(line.box,rail)));
});
test('a node without an eligible name still excludes its rendered marker',()=>{
  const a=entity('Engineering','department',150,130,22);
  const b=entity('tiny','person',150,165,3);
  const obstacles=labels.labelObstacles([a,b],new Camera(),null);
  const result=pack([a,b],{obstacles});
  assert.equal(result.length,1);
  assert.equal(result[0].placement,'above');
  assert.ok(result[0].lines.every(line=>obstacles.every(box=>!overlaps(line.box,box))));
});
test('metadata yields to obstacles without losing the name',()=>{
  const a=entity('Engineering','department',150,100,22,{childCount:4,parentName:'Acme'});
  const blocker={left:80,top:150,right:220,bottom:200};
  const result=pack([a],{reserved:[blocker]});
  assert.deepEqual(result[0].lines.map(line=>line.text),['Engineering']);
});
test('nearby distinct company landmarks can use another position without displacing selection',()=>{
  const a=entity('Selected','team',145,100,12);
  const b=entity('Company','company',162,100,12);
  const result=pack([a,b],{selected:a.id});
  assert.deepEqual(result.map(l=>l.node.id),[a.id,b.id]);
  assert.equal(result[0].placement,'below');
  assert.notEqual(result[1].placement,'below');
  assert.ok(!overlaps(result[0].lines[0].box,result[1].lines[0].box));
});
test('coincident anchors keep the higher priority name',()=>{
  const a=entity('Selected','team',150,100,12),b=entity('Company','company',150,100,12);
  const result=pack([a,b],{selected:a.id});
  assert.deepEqual(result.map(l=>l.node.id),[a.id]);
});
test('a fully occluded viewport does not generate any labels',()=>{
  const n=entity('Engineering','department',150,100,22);
  assert.deepEqual(pack([n],{selected:n.id,reserved:[{left:0,top:0,right:320,bottom:400}]}),[]);
});
test('selected ring and external company outline are protected; fading markers do not block',()=>{
  const a=entity('Selected','team',100,100,12),b=entity('Vendor','company',200,100,24,{organizationType:'vendor'}),c=entity('Exit','person',100,160,6,{opacity:.2});
  assert.deepEqual(labels.labelObstacles([a,b,c],new Camera(),a.id),[
    {left:82,top:82,right:118,bottom:118},
    {left:171,top:71,right:229,bottom:129}
  ]);
});
test('dense 10,513-node fixture stays bounded, deterministic and immutable',()=>{
  const nodes=Array.from({length:10513},(_,i)=>entity('n'+i,'team',i%1000,Math.floor(i/1000)*20,12));
  const obstacles=labels.labelObstacles(nodes,new Camera(),null);
  const first=pack(nodes,{selected:'n99',width:1000,height:700,obstacles});
  const second=pack(nodes,{selected:'n99',width:1000,height:700,obstacles});
  assert.ok(first.length<=318);
  assert.deepEqual(first,second);
  assert.equal(nodes[99].x,99);
});

test('toolbar collision suppresses the intersecting row and deeper metadata only',()=>{
  const n=entity('Engineering','department',150,100,22,{childCount:4,parentName:'Acme'});
  const c=new Camera();c.scale=2;c.center(n.x,n.y,320,400);
  const label=packLabels(labelCandidates([n],c,n.id,320,400),320,400,measure)[0];
  assert.equal(label.lines.length,3);
  assert.deepEqual(labels.labelLinesOutside(label,label.lines[1].box),label.lines.slice(0,1));
  assert.deepEqual(labels.labelLinesOutside(label,label.lines[0].box),[]);
  assert.deepEqual(labels.labelLinesOutside(label,null),label.lines);
});
