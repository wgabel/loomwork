import test from 'node:test';
import assert from 'node:assert/strict';
import {incrementalDisclosure} from '../src/canvas/incremental-disclosure.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

const xy=n=>[n.x,n.y];
function clear(scene){
 for(let i=0;i<scene.nodes.length;i++)for(let j=i+1;j<scene.nodes.length;j++){
  const a=scene.nodes[i],b=scene.nodes[j];
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-5>=a.radius+b.radius+16,a.id+' overlaps '+b.id);
 }
}
function expand(name){
 const f=fixture(name),before=sceneFor(f,false),target=sceneFor(f,true);
 return {f,before,target,after:incrementalDisclosure(before,target)};
}
test('unobstructed disclosure moves exactly zero existing nodes',()=>{
 const {before,after}=expand('free');
 for(const n of before.nodes)assert.deepEqual(xy(after.byId.get(n.id)),xy(n));
 assert.equal(after.disclosure.movedCount,0);assert.equal(after.disclosure.conflicts.length,0);clear(after);
});
test('only obstructing branch moves, with rigid translation and fixed parent and distant branches',()=>{
 const {before,after}=expand('collision');
 const moved=before.nodes.filter(n=>xy(n).some((v,i)=>v!==xy(after.byId.get(n.id))[i])).map(n=>n.id).sort();
 assert.deepEqual(moved,['neighbor','neighbor-child']);
 const a=before.byId.get('neighbor'),b=before.byId.get('neighbor-child'),c=after.byId.get(a.id),d=after.byId.get(b.id);
 assert.ok(Math.abs((b.x-a.x)-(d.x-c.x))<1e-8);
 assert.ok(Math.abs((b.y-a.y)-(d.y-c.y))<1e-8);
 assert.equal(after.disclosure.conflicts.length,0);clear(after);
});
test('pinned obstacle remains fixed and automatic ring expands symmetrically outside its territory',()=>{
 const {before,after}=expand('pinned');
 for(const n of before.nodes)if(n.id!=='parent')assert.deepEqual(xy(after.byId.get(n.id)),xy(n));
 const p=after.byId.get('parent'),children=after.edges.filter(e=>e.from.id===p.id).map(e=>e.to);
 const distances=children.map(n=>Math.hypot(n.x-p.x,n.y-p.y));
 assert.ok(Math.max(...distances)-Math.min(...distances)<1e-7);
 assert.equal(after.disclosure.conflicts.length,0);clear(after);
});
test('collapse never pulls surviving nodes back and repeated disclosure is stable',()=>{
 const {before,target,after}=expand('collision');
 const collapsed=incrementalDisclosure(after,before);
 for(const n of collapsed.nodes)assert.deepEqual(xy(n),xy(after.byId.get(n.id)));
 const again=incrementalDisclosure(collapsed,target);
 for(const n of after.nodes)assert.deepEqual(xy(again.byId.get(n.id)),xy(n));
 assert.equal(again.disclosure.movedCount,0);
});
test('symmetric ring follows incoming edge for arbitrary orientations and child counts',()=>{
 for(let count=1;count<=24;count++)for(const angle of [0,.9,-2.4]){
  const f=fixture('free',{count,angle}),before=sceneFor(f,false),after=incrementalDisclosure(before,sceneFor(f,true));
  const p=after.byId.get('parent'),a=after.byId.get('root'),axis=Math.atan2(p.y-a.y,p.x-a.x);
  const children=after.edges.filter(e=>e.from.id===p.id).map(e=>e.to);
  const radius=Math.hypot(children[0].x-p.x,children[0].y-p.y);
  for(let i=0;i<count;i++){
   const n=children[i],expected=axis-Math.PI+(i+1)*2*Math.PI/(count+1);
   assert.ok(Math.abs(n.x-p.x-radius*Math.cos(expected))<1e-6);
   assert.ok(Math.abs(n.y-p.y-radius*Math.sin(expected))<1e-6);
  }
  assert.equal(after.disclosure.movedCount,0);clear(after);
 }
});
test('dense and nested fixtures have no unresolved marker collisions',()=>{
 for(const name of ['dense','nested']){
  const {after}=expand(name);assert.equal(after.disclosure.conflicts.length,0,name);clear(after);
 }
});
test('large visible forests preserve all distant positions',()=>{
 for(const name of ['1000','10000']){
  const {before,after}=expand(name);
  assert.equal(after.disclosure.movedCount,0);
  assert.equal(after.disclosure.conflicts.length,0);
  for(const n of before.nodes)assert.deepEqual(xy(after.byId.get(n.id)),xy(n));
 }
});
test('scene endpoints are immutable and all output links reference output markers',()=>{
 const f=fixture('collision'),before=sceneFor(f,false),target=sceneFor(f,true);
 const old=before.nodes.map(xy),ideal=target.nodes.map(xy);
 const after=incrementalDisclosure(before,target);
 assert.deepEqual(before.nodes.map(xy),old);assert.deepEqual(target.nodes.map(xy),ideal);
 for(const e of after.edges){assert.equal(e.from,after.byId.get(e.from.id));assert.equal(e.to,after.byId.get(e.to.id));}
});
