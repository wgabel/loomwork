import test from 'node:test';
import assert from 'node:assert/strict';
import {pushReservations,makeIslandRoom} from '../src/canvas/island-push.js';
import {createRoomDisclosure,createIslandDisclosure} from '../src/canvas/island-disclosure.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {auditIslandLayout} from '../src/canvas/island-placement.js';
import {ProjectionTransition} from '../src/canvas/morph.js';
const disk=(id,x,y,radius=10)=>({id,x,y,radius});
const shift=(b,d,t=1)=>({...b,x:b.x+d.x*t,y:b.y+d.y*t});
test('driven island cannot tunnel through a row of other islands',()=>{
 const bodies=[disk('a',0,0),disk('b',50,0),disk('c',100,0),disk('far',50,500)];
 const delta=pushReservations(bodies,'a',{x:1,y:0},{drive:180});
 assert.deepEqual(delta.get('a'),{x:180,y:0});
 assert.ok(delta.get('b').x>0&&delta.get('c').x>0);
 assert.equal(Math.hypot(delta.get('far').x,delta.get('far').y),0);
 for(let i=0;i<=100;i++){
  const poses=bodies.map(b=>shift(b,delta.get(b.id),i/100));
  for(let a=0;a<poses.length;a++)for(let b=a+1;b<poses.length;b++)
   assert.ok(Math.hypot(poses[a].x-poses[b].x,poses[a].y-poses[b].y)>=36-1e-6);
 }
});
test('room making resolves future reservation overlap around a stationary anchor',()=>{
 const bodies=[{...disk('a',0,0,95),occupied:disk('a',0,0,10)},disk('left',-50,0),disk('right',50,0),disk('up',0,-50),disk('down',0,50),disk('far',0,500)];
 const delta=makeIslandRoom(bodies,'a'),poses=bodies.map(b=>shift(b,delta.get(b.id)));
 assert.equal(Math.hypot(delta.get('a').x,delta.get('a').y),0);
 assert.equal(Math.hypot(delta.get('far').x,delta.get('far').y),0);
 for(let a=0;a<poses.length;a++)for(let b=a+1;b<poses.length;b++)
  assert.ok(Math.hypot(poses[a].x-poses[b].x,poses[a].y-poses[b].y)>=poses[a].radius+poses[b].radius+16-1e-6);
});
function scene(nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 const edges=nodes.filter(n=>n.parentId!==null).map(to=>({from:byId.get(to.parentId),to}));
 return {nodes,byId,edges,relationships:[],bounds:{minX:-500,minY:-500,maxX:500,maxY:500},islandPush:true};
}
test('candidate expansion with pinned obstructions automatically makes room and reveals the branch',()=>{
 const node=(id,parentId,x,y,extra={})=>({...disk(id,x,y),parentId,...extra});
 const before=scene([node('r',null,-200,0,{childCount:2}),node('p','r',0,0,{childCount:3,pinned:true,worldPinned:true}),node('q','r',80,0,{childCount:1,pinned:true,worldPinned:true}),node('qleaf','q',135,0),node('far',null,0,500)]);
 const target=scene([...before.nodes,node('a','p',0,0),node('b','p',0,0),node('c','p',0,0)]);
 assert.equal(createIslandDisclosure(before,target).status,'blocked','original fixed pin conflict');
 const planned=createRoomDisclosure(before,target).snapshot();
 assert.equal(planned.status,'settled');assert.deepEqual(auditIslandLayout(planned.endpoint,buildIslandRegistry(planned.endpoint).bodies),[]);
 const v={camera:{x:0,y:0,scale:1},scene:before,setScene(s){this.scene=s;}};
 let now=0,report;
 const transition=new ProjectionTransition(v,{now:()=>now,draw(){},onComplete:r=>report=r});
 transition.start(target,{...v.camera},{strategy:'island-force'});
 for(let i=0;i<1500&&transition.active;i++)transition.advance(now+=1000/60);
 assert.equal(transition.active,false);assert.equal(report.relaxation.status,'settled');
 assert.ok(v.scene.byId.has('c'));assert.equal(v.scene.byId.get('p').x,0);
 assert.ok(Math.hypot(v.scene.byId.get('q').x-80,v.scene.byId.get('q').y)>0);
 assert.equal(v.scene.byId.get('q').pinned,true);
 assert.equal(v.scene.byId.get('far').y,500);
 assert.deepEqual(auditIslandLayout(v.scene,buildIslandRegistry(v.scene).bodies),[]);
});
