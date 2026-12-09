import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {Workspace} from '../src/application/workspace.js';
import {createDemo,createPartnerDemo} from '../src/infrastructure/demo.js';
import {project} from '../src/canvas/projections.js';
import {placementFor} from '../src/canvas/manual-layout.js';
import {loadLayout,saveLayout} from '../src/infrastructure/layout-storage.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
const pos=n=>[n.x,n.y];
function assertClear(scene){
 const index=new SpatialIndex(scene.nodes);
 for(const n of scene.nodes){
  assert.ok(Number.isFinite(n.x)&&Number.isFinite(n.y),n.id);
  for(const other of index.query({minX:n.x,minY:n.y,maxX:n.x,maxY:n.y},n.radius+index.maxRadius))
   if(other!==n)assert.ok(Math.hypot(n.x-other.x,n.y-other.y)+1e-6>=n.radius+other.radius,'overlap: '+n.id+' / '+other.id);
 }
}
test('cluster projection shares visible identity, hierarchy, colors and deterministic geometry',()=>{
 const w=new Workspace(createPartnerDemo());w.expandAll();
 const cluster=project(w,'cluster'),radial=project(w,'radial'),again=project(w,'cluster');
 assert.deepEqual([...cluster.byId.keys()].sort(),[...radial.byId.keys()].sort());
 assert.deepEqual(cluster.edges.map(e=>[e.from.id,e.to.id]).sort(),radial.edges.map(e=>[e.from.id,e.to.id]).sort());
 for(const n of cluster.nodes){assert.equal(n.color,radial.byId.get(n.id).color);assert.deepEqual(pos(n),pos(again.byId.get(n.id)));}
 assert.equal(cluster.relationships.length,radial.relationships.length);
 assertClear(cluster);
});
test('incremental expansion retains unaffected branches when previous territories fit',()=>{
 const records=[{id:'root',name:'Root',parentId:null},...['A','B','C'].map(id=>({id,name:id,parentId:'root'})),...Array.from({length:48},(_,i)=>({id:'a'+i,name:'Leaf '+i,parentId:'A'})),...['B','C'].flatMap(id=>[1,2].map(i=>({id:id+i,name:id+i,parentId:id})))];
 const w=new Workspace(new Organization(records));w.expandAll();w.toggle('A');
 const before=project(w,'cluster');w.toggle('A');
 const after=project(w,'cluster',{previousCluster:before.packing});
 assertClear(after);
 for(const id of ['root','B','B1','B2','C','C1','C2'])assert.deepEqual(pos(after.byId.get(id)),pos(before.byId.get(id)),id);
 assert.equal(after.nodes.length,56);
 const repeated=project(w,'cluster',{previousCluster:after.packing});
 for(const n of after.nodes)assert.deepEqual(pos(n),pos(repeated.byId.get(n.id)));
});
test('cluster pins use the same parent-relative contract but independent preferences',()=>{
 const w=new Workspace(createDemo(2,2,3));w.expandAll();
 const radial=project(w,'radial'),before=project(w,'cluster'),id='d-0';
 w.layoutFor('cluster').set(placementFor(before,w.organization,before.byId.get(id),900,200));
 const after=project(w,'cluster',{previousCluster:before.packing});
 assert.deepEqual(pos(after.byId.get(id)),[before.byId.get(id).x+900,before.byId.get(id).y+200]);
 assert.equal(after.byId.get(id).pinned,true);assert.equal(project(w,'radial').byId.get(id).pinned,undefined);
 assert.deepEqual(pos(project(w,'radial').byId.get(id)),pos(radial.byId.get(id)));assertClear(after);
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 saveLayout(storage,'shared',w.layoutFor('cluster'),'cluster');
 assert.deepEqual(loadLayout(storage,'shared','cluster').snapshot(),w.layoutFor('cluster').snapshot());
 assert.equal(loadLayout(storage,'shared').size,0);
});
test('cluster handles wide and deep trees without overlap or recursive placement',()=>{
 const records=[{id:'root',name:'Root',parentId:null},...Array.from({length:1024},(_,i)=>({id:'wide'+i,name:'Wide '+i,parentId:'root'})),...Array.from({length:512},(_,i)=>({id:'deep'+i,name:'Deep '+i,parentId:i?'deep'+(i-1):'root'}))];
 const w=new Workspace(new Organization(records));w.expandAll();
 const scene=project(w,'cluster');assert.equal(scene.nodes.length,records.length);assertClear(scene);
});

test('cold expansion distributes sibling markers around the parent instead of into one corner',()=>{
 for(const count of [2,3,4,5,8,12,48,100]){
  const records=[{id:'root',name:'Root',parentId:null},...Array.from({length:count},(_,i)=>({id:'n'+i,name:'Leaf '+i,parentId:'root'}))];
  const w=new Workspace(new Organization(records));w.toggle('root');
  const collapsed=project(w,'cluster');w.toggle('root');
  const scene=project(w,'cluster',{previousCluster:collapsed.packing}),parent=scene.byId.get('root'),children=scene.nodes.filter(n=>n.id!=='root');
  assertClear(scene);
  assert.deepEqual(pos(parent),pos(collapsed.byId.get('root')));
  const xs=children.map(n=>n.x-parent.x),ys=children.map(n=>n.y-parent.y);
  assert.ok(Math.min(...xs)<0&&Math.max(...xs)>0,'opposite horizontal sides: '+count);
  if(count>=4)assert.ok(Math.min(...ys)<0&&Math.max(...ys)>0,'opposite vertical sides: '+count);
  const mean=v=>v.reduce((sum,n)=>sum+n,0)/v.length;
  for(const axis of [xs,ys]){
   const span=Math.max(...axis)-Math.min(...axis);
   assert.ok(Math.abs(mean(axis))<=Math.max(20,span*.18),'unbalanced centroid: '+count+' '+mean(axis));
  }
 }
});
