import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {ViewportRuntime} from '../src/canvas/viewport-runtime.js';
import {labelCandidates,packLabels} from '../src/canvas/labels.js';
import {pickScene} from '../src/canvas/picking.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {SceneMorph} from '../src/canvas/morph.js';
import * as morphApi from '../src/canvas/morph.js';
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

test('viewport picking preserves per-layer tolerance and eligibility in CSS pixels',()=>{
 const structure=new ViewportRuntime(),atlas=new ViewportRuntime();
 assert.equal(typeof structure.pick,'function','shared viewport picking must exist');
 assert.equal(structure.pick({x:0,y:0}),null);
 const s=scene([node('a','project',100,100,10),node('b','ticket',150,100,10),node('fade','ticket',200,100,10,.2)]);
 structure.setScene(s);atlas.setScene(s);
 for(const runtime of [structure,atlas]){runtime.camera.scale=2;runtime.camera.pan(30,40);}
 const at=(x,y)=>structure.camera.worldToScreen(x,y);
 const atlasOptions={mouseTolerance:7,touchTolerance:14,minOpacity:null};
 // Marker radius is 20 CSS pixels; offsets 26 and 33 exceed the
 // Structure tolerances but remain inside the atlas tolerances.
 assert.equal(structure.pick(at(113,100)),null);
 assert.equal(atlas.pick(at(113,100),atlasOptions)?.id,'a');
 assert.equal(structure.pick(at(116.5,100),{touch:true}),null);
 assert.equal(atlas.pick(at(116.5,100),{...atlasOptions,touch:true})?.id,'a');
 assert.equal(structure.pick(at(200,100)),null);
 assert.equal(atlas.pick(at(200,100),atlasOptions)?.id,'fade');
 assert.equal(atlas.pick(at(150,100),{...atlasOptions,eligible:n=>n.kind==='project'}),null);
 assert.equal(structure.pick(at(100,100))?.id,'a');
 atlas.setScene(null);assert.equal(atlas.pick(at(100,100)),null);
 assert.equal(structure.pick(at(100,100))?.id,'a');
});

test('shared hit algorithm keeps index ordering, morph destination filtering and table rows',()=>{
 const runtime=new ViewportRuntime();
 assert.equal(typeof runtime.pick,'function');
 const a=scene([node('first','team',50,50),node('second','team',50,50),node('exit','team',150,50)]);
 runtime.setScene(a);
 assert.equal(runtime.pick({x:50,y:50})?.id,runtime.index.hit(50,50,5)?.id);
 assert.equal(runtime.pick({x:50,y:50},{eligible:n=>n.id!=='first'})?.id,'second');
 const b=scene([node('first','team',250,50),node('second','team',50,50)]);
 const morph=new SceneMorph(a,b);
 runtime.setScene(morph.sample(.5),morph.index);
 assert.equal(runtime.pick({x:150,y:50},{target:b})?.id,'first');
 assert.equal(runtime.pick({x:50,y:50},{target:b})?.id,'second');
 const table={...scene([node('row','team',24,100,5)]),table:1};
 runtime.setScene(table);
 assert.equal(runtime.pick({x:500,y:110})?.id,'row');
 assert.equal(runtime.pick({x:500,y:119}),null);
});

test('projection transition advances displayed geometry and camera, and reports settled metrics',()=>{
 assert.equal(typeof morphApi.ProjectionTransition,'function','projection transition lifecycle must exist');
 const runtime=new ViewportRuntime(),a=scene([node('a','team',0,0)]),b=scene([node('a','team',200,0)]);
 runtime.setScene(a);let clock=0;const frames=[],completions=[];
 const transition=new morphApi.ProjectionTransition(runtime,{now:()=>clock,draw:now=>{frames.push(now);clock+=3;},onComplete:metrics=>{assert.equal(transition.active,false);assert.equal(transition.target,null);completions.push(metrics);}});
 transition.start(b,{x:100,y:50,scale:4},{duration:450});
 assert.equal(transition.active,true);assert.equal(transition.target,b);
 clock=225;assert.equal(transition.advance(225),true);
 assert.equal(runtime.scene.byId.get('a').x,100);assert.equal(runtime.camera.x,50);assert.equal(runtime.camera.scale,2);
 const moving=runtime.index;
 clock=450;assert.equal(transition.advance(450),false);
 assert.equal(runtime.scene,b);assert.notEqual(runtime.index,moving);
 assert.deepEqual({...runtime.camera},{x:100,y:50,scale:4});
 assert.deepEqual(frames,[225,450]);
 assert.deepEqual(completions,[{frames:2,p95FrameMs:225,p95CpuMs:3,started:0}]);
 assert.equal(transition.advance(500),false);assert.equal(completions.length,1);
});

test('projection interruption retargets from displayed scene and can release camera ownership',()=>{
 assert.equal(typeof morphApi.ProjectionTransition,'function');
 const runtime=new ViewportRuntime(),a=scene([node('a','team',0,0)]),b=scene([node('a','team',200,0)]),c=scene([node('a','team',400,0)]);
 runtime.setScene(a);let clock=0,completed=0;
 const transition=new morphApi.ProjectionTransition(runtime,{now:()=>clock,draw:()=>{},onComplete:()=>completed++});
 transition.start(b,{x:100,y:0,scale:4},{duration:400});
 clock=200;transition.advance(200);
 const displayed=runtime.scene,pose={...runtime.camera};
 transition.cancel();assert.equal(transition.active,false);assert.equal(transition.target,null);assert.equal(runtime.scene,displayed);assert.equal(completed,0);
 transition.start(c,{x:300,y:0,scale:6},{duration:400});
 transition.advance(200);assert.equal(runtime.scene.byId.get('a').x,100);assert.deepEqual({...runtime.camera},pose);
 transition.releaseCamera();runtime.camera.pan(25,10);const manual={...runtime.camera};
 clock=600;assert.equal(transition.advance(600),false);
 assert.equal(runtime.scene,c);assert.deepEqual({...runtime.camera},manual);assert.equal(completed,1);
 transition.start(a,{x:0,y:0,scale:1},{duration:0});
 assert.equal(transition.advance(600),false);assert.equal(runtime.scene,a);assert.equal(completed,2);
});
