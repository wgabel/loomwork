import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {labelCandidates,packLabels} from '../src/canvas/labels.js';
import {pickScene} from '../src/canvas/picking.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {SceneMorph} from '../src/canvas/morph.js';
const node=(id,kind,x,y,radius=12,opacity=1)=>({id,kind,x,y,radius,opacity,root:kind==='company',name:id});
const scene=nodes=>({nodes,byId:new Map(nodes.map(n=>[n.id,n])),edges:[],bounds:{minX:0,minY:0,maxX:300,maxY:300}});
test('pinch anchors world position at moving midpoint and clamps scale',()=>{
 const c=new Camera(),before={x:100,y:80},after={x:120,y:95},world=c.screenToWorld(before.x,before.y);
 c.gesture(before,after,2);
 assert.deepEqual(c.worldToScreen(world.x,world.y),after);
 c.gesture(after,before,1000);assert.equal(c.scale,6);
 assert.deepEqual(c.worldToScreen(world.x,world.y),before);
});
test('label collision favors selection and suppresses zoomed-out people',()=>{
 const c=new Camera(),nodes=[node('person','person',100,100,2),node('company','company',100,100),node('selected','team',100,100)];
 const candidates=labelCandidates(nodes,c,'selected',400,300);
 assert.deepEqual(candidates.map(n=>n.node.id),['selected','company']);
 const labels=packLabels(candidates,400,300,()=>80);
 assert.deepEqual(labels.map(n=>n.node.id),['selected']);
});
test('labels stay bounded on a large graph',()=>{
 const c=new Camera(),nodes=Array.from({length:10513},(_,i)=>node('n'+i,'team',i%1000,Math.floor(i/1000)*20));
 const result=packLabels(labelCandidates(nodes,c,'n99',1000,700),1000,700,()=>40);
 assert.ok(result.length<=318);assert.equal(result[0].node.id,'n99');
});
test('picking uses live morph positions, not stale or exiting nodes',()=>{
 const a=scene([node('a','team',50,50),node('exit','team',150,50)]);
 const b=scene([node('a','team',250,50)]);
 const morph=new SceneMorph(a,b),mid=morph.sample(.5),c=new Camera();
 assert.equal(pickScene(mid,morph.index,c,{x:150,y:50},{target:b})?.id,'a');
 assert.equal(pickScene(mid,morph.index,c,{x:50,y:50},{target:b}),null);
 assert.equal(pickScene(a,new SpatialIndex(a.nodes),c,{x:68,y:50},{touch:true})?.id,'a');
 assert.equal(pickScene(a,new SpatialIndex(a.nodes),c,{x:68,y:50}),null);
});
