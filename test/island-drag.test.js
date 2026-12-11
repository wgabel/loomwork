import test from 'node:test';
import assert from 'node:assert/strict';
import {IslandDrag,applyIslandPins} from '../src/canvas/island-drag.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {auditIslandLayout,packIslandScene} from '../src/canvas/island-placement.js';
import {createIslandDisclosure} from '../src/canvas/island-disclosure.js';
import {LayoutPreferences} from '../src/application/layout-preferences.js';

const marker=(id,parentId,x,y,extra={})=>({id,parentId,x,y,radius:10,...extra});
function fixture(nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 const org={get:id=>byId.get(id),childrenOf:id=>nodes.filter(n=>n.parentId===id).map(n=>n.id)};
 const edges=nodes.filter(n=>n.parentId!==null).map(to=>({from:byId.get(to.parentId),to}));
 return {org,scene:{nodes,byId,edges,relationships:[],bounds:{minX:-500,minY:-500,maxX:500,maxY:500}}};
}
const xy=n=>[n.x,n.y];
const clear=s=>assert.deepEqual(auditIslandLayout(s,buildIslandRegistry(s).bodies),[]);
function run(before,target){
 const a=createIslandDisclosure(before,target);
 for(let i=0;i<1000&&a.status==='running';i++)a.step(1/60);
 const s=a.snapshot();assert.equal(s.status,'settled');clear(s.endpoint);return s.endpoint;
}
test('dragging a leaf outside its home commits a separate fixed island without moving its siblings',()=>{
 const {org,scene}=fixture([marker('r',null,0,0,{childCount:3}),marker('a','r',64,0),marker('b','r',-64,0),
  marker('p','r',0,160,{childCount:1})]);
 const d=new IslandDrag(scene,org,'a');d.preview(200,40);
 assert.deepEqual(xy(d.scene.byId.get('a')),[264,40]);
 assert.deepEqual(xy(scene.byId.get('a')),[64,0]);
 const result=d.finish();assert.equal(result.accepted,true);clear(result.scene);
 assert.deepEqual(result.placements.map(p=>[p.id,p.detached,p.world]),[['a',true,{x:264,y:40}]]);
 const reg=buildIslandRegistry(result.scene);
 assert.equal(reg.ownerByNode.get('a'),'a');
 assert.equal(reg.bodies.find(b=>b.id==='a').fixed,true);
 for(const id of ['r','b','p'])assert.deepEqual(xy(result.scene.byId.get(id)),xy(scene.byId.get(id)));
 const target=fixture([...result.scene.nodes,marker('c','p',0,0)]).scene;
 const endpoint=run(result.scene,target);
 assert.deepEqual(xy(endpoint.byId.get('a')),[264,40]);
});
test('dragging an island anchor translates only its own family, not a separate nested branch',()=>{
 const {org,scene}=fixture([marker('r',null,-300,0,{childCount:1}),marker('p','r',0,0,{childCount:2}),
  marker('a','p',64,0),marker('q','p',200,0,{childCount:1}),marker('b','q',264,0)]);
 clear(scene);
 const d=new IslandDrag(scene,org,'p');d.preview(0,200);
 const result=d.finish();assert.equal(result.accepted,true);clear(result.scene);
 assert.deepEqual(xy(result.scene.byId.get('p')),[0,200]);
 assert.deepEqual(xy(result.scene.byId.get('a')),[64,200]);
 assert.deepEqual(xy(result.scene.byId.get('q')),[200,0]);
 assert.deepEqual(xy(result.scene.byId.get('b')),[264,0]);
 assert.deepEqual(result.placements.map(p=>p.id),['p']);
 assert.equal(result.scene.byId.get('p').worldPinned,true);
});
test('drag cancellation restores preview and an overlapping drop is corrected without moving a fixed obstacle',()=>{
 const {org,scene}=fixture([marker('r',null,0,0,{childCount:2}),marker('a','r',64,0),
  marker('p','r',200,0,{childCount:1,pinned:true})]);
 const d=new IslandDrag(scene,org,'a');d.preview(136,0);d.cancel();
 assert.deepEqual(xy(d.scene.byId.get('a')),[64,0]);
 d.preview(136,0);const result=d.finish();
 assert.equal(result.accepted,true);clear(result.scene);
 assert.deepEqual(xy(result.scene.byId.get('p')),[200,0]);
 assert.notDeepEqual(xy(result.scene.byId.get('a')),[200,0]);
 assert.deepEqual(xy(scene.byId.get('a')),[64,0]);
});
test('world pin preferences restore detached membership and position after a hidden leaf is reopened',()=>{
 const {org,scene}=fixture([marker('r',null,0,0,{childCount:2}),marker('a','r',64,0),marker('b','r',-64,0)]);
 const d=new IslandDrag(scene,org,'a');d.preview(180,120);
 const result=d.finish();assert.equal(result.accepted,true);
 const prefs=new LayoutPreferences(result.placements),stored=new LayoutPreferences(JSON.parse(JSON.stringify(prefs.snapshot())));
 const raw=fixture([marker('r',null,30,40,{childCount:2}),marker('a','r',5,5),marker('b','r',10,10)]).scene;
 const target=applyIslandPins(raw,stored);
 const a=target.byId.get('a');
 assert.deepEqual(xy(a),xy(result.scene.byId.get('a')));assert.equal(a.detached,true);
 const collapsed=fixture([marker('r',null,30,40,{childCount:2})]).scene;
 const endpoint=run(collapsed,target);
 assert.deepEqual(xy(endpoint.byId.get('a')),xy(a));
 assert.equal(buildIslandRegistry(endpoint).ownerByNode.get('a'),'a');
});
test('initial branch connections do not cross root leaf markers in the multi-branch preview',()=>{
 const {scene}=fixture([marker('r',null,0,0,{radius:32,childCount:7}),
  ...Array.from({length:3},(_,i)=>marker('p'+i,'r',150,0,{radius:22,childCount:1})),
  ...Array.from({length:4},(_,i)=>marker('l'+i,'r',0,0,{radius:22}))]);
 const result=packIslandScene(scene,{branchSlots:true});assert.equal(result.status,'settled');clear(result.scene);
 const root=result.scene.byId.get('r');
 for(const p of result.scene.nodes.filter(n=>n.id.startsWith('p'))){
  const dx=p.x-root.x,dy=p.y-root.y,l=dx*dx+dy*dy;
  for(const n of result.scene.nodes.filter(n=>n.id.startsWith('l'))){
   const t=Math.max(0,Math.min(1,((n.x-root.x)*dx+(n.y-root.y)*dy)/l));
   assert.ok(Math.hypot(n.x-root.x-t*dx,n.y-root.y-t*dy)>=n.radius-1e-6);
  }
 }
});


test('held branch drag pushes a chain of neighboring islands before release',()=>{
 const {org,scene}=fixture([marker('r',null,-500,0,{childCount:4}),
  marker('a','r',0,0,{childCount:1}),marker('b','r',100,0,{childCount:1}),
  marker('c','r',140,0,{childCount:1}),marker('remote','r',600,0,{childCount:1})]);
 clear(scene);
 const d=new IslandDrag(scene,org,'a');d.preview(90,0);
 assert.deepEqual(xy(d.scene.byId.get('a')),[90,0]);
 let previous=100;
 for(let i=0;i<60;i++){
  d.advance(i*1000/60);
  const x=d.scene.byId.get('b').x;
  assert.ok(Math.abs(x-previous)<=8.00001,'neighbor motion must be bounded per frame');
  previous=x;
 }
 assert.ok(d.scene.byId.get('b').x>101,'neighbor must move before release');
 assert.ok(d.scene.byId.get('c').x>141,'contact must propagate');
 assert.deepEqual(xy(d.scene.byId.get('remote')),[600,0]);
 assert.deepEqual(xy(d.scene.byId.get('a')),[90,0]);
 const result=d.finish();assert.equal(result.accepted,true);clear(result.scene);
 assert.deepEqual(xy(result.scene.byId.get('a')),[90,0]);
 assert.deepEqual(xy(scene.byId.get('b')),[100,0]);
});
test('live drag frame stall is bounded and cancellation restores displaced neighbors',()=>{
 const {org,scene}=fixture([marker('r',null,-500,0,{childCount:2}),
  marker('a','r',0,0,{childCount:1}),marker('b','r',100,0,{childCount:1})]);
 const d=new IslandDrag(scene,org,'a');d.preview(90,0);d.advance(0);d.advance(1000/60);
 const before=d.scene.byId.get('b').x;
 d.advance(30000);
 assert.ok(d.scene.byId.get('b').x-before<=8.00001);
 for(let i=1;i<=30;i++)d.advance(30000+i*1000/60);
 assert.ok(d.scene.byId.get('b').x>101);
 d.cancel();assert.deepEqual(d.scene.nodes.map(xy),scene.nodes.map(xy));
});
