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
test('incremental expansion reflows sibling territories together and is history independent',()=>{
 const records=[{id:'root',name:'Root',parentId:null},...['A','B','C'].map(id=>({id,name:id,parentId:'root'})),...Array.from({length:48},(_,i)=>({id:'a'+i,name:'Leaf '+i,parentId:'A'})),...['B','C'].flatMap(id=>[1,2].map(i=>({id:id+i,name:id+i,parentId:id})))];
 const w=new Workspace(new Organization(records));w.expandAll();w.toggle('A');
 const before=project(w,'cluster');w.toggle('A');
 const after=project(w,'cluster',{previousCluster:before.packing});
 assertClear(after);
 assert.deepEqual(pos(after.byId.get('root')),pos(before.byId.get('root')));
 assert.notDeepEqual(pos(after.byId.get('B')),pos(before.byId.get('B')));
 const fresh=project(w,'cluster');
 assert.deepEqual(after.nodes.map(pos),fresh.nodes.map(pos));
 for(const id of ['B','C']){
  const old=childDistances(before,id),next=childDistances(after,id);
  for(let i=0;i<old.length;i++)assert.ok(Math.abs(old[i]-next[i])<1e-6);
 }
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

function smallBranchFixture(){
 const records=[{id:'root',name:'Root',parentId:null},{id:'parent',name:'Parent',parentId:'root'},
  ...['A','B'].map(id=>({id,name:id,parentId:'parent'})),
  ...['A','B'].flatMap(id=>[1,2,3].map(i=>({id:id+i,name:id+i,parentId:id})))];
 return new Workspace(new Organization(records));
}
function childDistances(scene,id){
 const parent=scene.byId.get(id);
 return scene.edges.filter(e=>e.from===parent).map(e=>Math.hypot(e.to.x-parent.x,e.to.y-parent.y));
}
function assertCompactTriple(scene,id){
 const distances=childDistances(scene,id);
 assert.equal(distances.length,3);
 assert.ok(Math.max(...distances)<=96,'long links: '+id+' '+distances);
 assert.ok(Math.max(...distances)-Math.min(...distances)<1e-6,'uneven links: '+id+' '+distances);
}
test('small terminal branches expand with equal compact links in both spatial projections',()=>{
 for(const view of ['radial','cluster'])for(const order of [['A','B'],['B','A']]){
  const w=smallBranchFixture();let scene=project(w,view);
  for(const id of order){
   w.toggle(id);scene=project(w,view,{previousCluster:scene.packing});
   assertCompactTriple(scene,id);assertClear(scene);
  }
  for(const id of order)assertCompactTriple(scene,id);
  const same=project(w,view,{previousCluster:scene.packing});
  assert.deepEqual(scene.nodes.map(pos),same.nodes.map(pos));
 }
});
test('cluster replaces stretched automatic triple offsets but preserves explicit child pins',()=>{
 const w=smallBranchFixture();w.toggle('A');
 const first=project(w,'cluster'),stretched=new Map(first.packing),old=stretched.get('A1');
 stretched.set('A1',{...old,x:old.x+500});
 const compact=project(w,'cluster',{previousCluster:stretched});
 assertCompactTriple(compact,'A');assertClear(compact);
 w.layoutFor('cluster').set(placementFor(compact,w.organization,compact.byId.get('A1'),300,0));
 const pinned=project(w,'cluster',{previousCluster:compact.packing}),parent=pinned.byId.get('A');
 assert.equal(pinned.byId.get('A1').pinned,true);
 assert.ok(Math.hypot(pinned.byId.get('A1').x-parent.x,pinned.byId.get('A1').y-parent.y)>96);
 assertClear(pinned);
});
test('radial compact expansion respects a manually translated branch anchor',()=>{
 const w=smallBranchFixture(),before=project(w,'radial'),a=before.byId.get('A');
 w.layoutFor('radial').set(placementFor(before,w.organization,a,600,-600));
 const pinned=project(w,'radial');w.toggle('A');
 const expanded=project(w,'radial');
 assert.deepEqual(pos(expanded.byId.get('A')),pos(pinned.byId.get('A')));
 assertCompactTriple(expanded,'A');assertClear(expanded);
});

const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
const closeNumber=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
function assertSymmetric(scene,id){
 const parent=scene.byId.get(id),ancestor=scene.byId.get(parent.parentId);
 const children=scene.edges.filter(e=>e.from===parent).map(e=>e.to);
 const axis=Math.atan2(parent.y-ancestor.y,parent.x-ancestor.x),step=2*Math.PI/(children.length+1);
 const offsets=children.map(n=>angleDelta(Math.atan2(n.y-parent.y,n.x-parent.x),axis)).sort((a,b)=>a-b);
 const distances=childDistances(scene,id);
 for(let i=0;i<children.length;i++){
  closeNumber(offsets[i],-Math.PI+(i+1)*step);
  closeNumber(distances[i],distances[0]);
 }
}
test('cluster reserves the incoming slot and places every child at equal angular and radial spacing',()=>{
 for(let count=1;count<=24;count++){
  const records=[{id:'root',name:'Root',parentId:null},{id:'parent',name:'Parent',parentId:'root'},
   ...Array.from({length:count},(_,i)=>({id:'c'+i,name:'Child '+i,parentId:'parent'}))];
  const w=new Workspace(new Organization(records));w.expandAll();
  for(const [x,y] of [[1200,0],[0,1200],[-900,-900]]){
   w.layoutFor('cluster').set({id:'parent',parentId:'root',anchor:{x,y}});
   const scene=project(w,'cluster');assertSymmetric(scene,'parent');assertClear(scene);
  }
 }
});
test('cluster expansion moves a neighboring territory as a group without stretching its children',()=>{
 const w=smallBranchFixture(),collapsed=project(w,'cluster');w.toggle('A');
 const before=project(w,'cluster');
 w.toggle('B');const after=project(w,'cluster',{previousCluster:before.packing});
 assertSymmetric(after,'A');assertSymmetric(after,'B');assertSymmetric(after,'parent');
 assertClear(after);
 assert.notDeepEqual(pos(collapsed.byId.get('B')),pos(before.byId.get('B')));
 const old=childDistances(before,'A'),next=childDistances(after,'A');
 for(let i=0;i<old.length;i++)closeNumber(old[i],next[i]);
 const other=smallBranchFixture();other.toggle('B');const intermediate=project(other,'cluster');other.toggle('A');
 assert.deepEqual(project(other,'cluster',{previousCluster:intermediate.packing}).nodes.map(pos),after.nodes.map(pos));
 w.toggle('B');assert.deepEqual(project(w,'cluster',{previousCluster:after.packing}).nodes.map(pos),before.nodes.map(pos));
});
test('cluster reports conflicting explicit pins instead of silently shifting them',()=>{
 const w=smallBranchFixture();w.toggle('A');
 for(const id of ['A1','A2'])w.layoutFor('cluster').set({id,parentId:'A',anchor:{x:200,y:0}});
 const scene=project(w,'cluster'),a=scene.byId.get('A1'),b=scene.byId.get('A2');
 assert.deepEqual(pos(a),pos(b));assert.equal(a.pinned,true);assert.equal(b.pinned,true);
 assert.ok(scene.layoutConflicts.some(c=>c.ids.includes('A1')&&c.ids.includes('A2')));
});
test('cluster uses the actual manually pinned branch direction for symmetric expansion',()=>{
 const w=smallBranchFixture();w.toggle('A');
 w.layoutFor('cluster').set({id:'A',parentId:'parent',anchor:{x:-200,y:350}});
 const scene=project(w,'cluster');assertSymmetric(scene,'A');assertClear(scene);
 const a=scene.byId.get('A'),p=scene.byId.get('parent');
 closeNumber(a.x-p.x,-200);closeNumber(a.y-p.y,350);
});
