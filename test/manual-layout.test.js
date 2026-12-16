import test from 'node:test';
import assert from 'node:assert/strict';
import {LayoutPreferences} from '../src/application/layout-preferences.js';
import {loadLayout,saveLayout,layoutStorageKey} from '../src/infrastructure/layout-storage.js';
import {Workspace} from '../src/application/workspace.js';
import {createPartnerDemo,createDemo} from '../src/infrastructure/demo.js';
import {project} from '../src/canvas/projections.js';
import {BranchDrag,placementFor,avoidOverlap} from '../src/canvas/manual-layout.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {pinMarkerBounds} from '../src/canvas/pin-marker.js';
const pos=n=>({x:n.x,y:n.y});
const close=(a,b)=>{assert.ok(Math.abs(a.x-b.x)<1e-8);assert.ok(Math.abs(a.y-b.y)<1e-8);};
test('branch placement translates descendants, preserves fixed nodes and nested pins',()=>{
 const org=createPartnerDemo(),w=new Workspace(org);w.expandAll();
 const initial=project(w,'radial'),dept=initial.byId.get('d-0'),team=initial.byId.get('d-0-t-0');
 w.layout.set(placementFor(initial,org,team,12,-7));
 const before=project(w,'radial'),p=before.byId.get('d-0');
 w.layout.set(placementFor(before,org,p,450,280));
 const after=project(w,'radial');
 for(const n of before.nodes){
   const moved=w.spatialOrganization.pathTo(n.id).some(p=>p.id==='d-0');
   close(pos(after.byId.get(n.id)),{x:n.x+(moved?450:0),y:n.y+(moved?280:0)});
 }
 assert.equal(after.byId.get('d-0').pinned,true);
 assert.equal(after.byId.get('d-0-t-0').pinned,true);
 assert.deepEqual([...org.values()],[...w.organization.values()]);
 assert.equal(dept.id,p.id);
 for(const e of after.edges){assert.equal(e.minX,Math.min(e.from.x,e.to.x));assert.equal(e.maxY,Math.max(e.from.y,e.to.y));}
 // Changing the automatic ring radii does not change pinned parent-relative anchors.
 w.collapseDeepBranches();const collapsed=project(w,'radial');
 close(pos(collapsed.byId.get('d-0')),pos(after.byId.get('d-0')));
 w.expandAll();close(pos(project(w,'radial').byId.get('d-0-t-0')),pos(after.byId.get('d-0-t-0')));
});
test('single-node movement leaves descendants where they were and preserves hidden pins',()=>{
 const w=new Workspace(createDemo(2,2,3));w.expandAll();const org=w.organization,before=project(w,'radial');
 const node=before.byId.get('d-0-t-0');
 w.layout.set(placementFor(before,org,node,64,-45,true));
 const after=project(w,'radial');
 for(const n of before.nodes)close(pos(after.byId.get(n.id)),{x:n.x+(n.id===node.id?64:0),y:n.y+(n.id===node.id?-45:0)});
 w.layout.set(placementFor(after,org,after.byId.get('p-0'),20,5));
 w.collapseDeepBranches();w.layout.resetBranch(org,'d-0-t-0');
 assert.equal(w.layout.size,0);
 assert.deepEqual(project(w,'folder').nodes,project(new Workspace(org),'folder').nodes);
});
test('drag preview updates geometry, uses hybrid hit index, cancellation restores originals',()=>{
 const w=new Workspace(createDemo(2,2,3));w.expandAll();const org=w.organization,s=project(w,'radial');
 const n=s.byId.get('d-0'),original=pos(n),before=s.nodes.map(pos),drag=new BranchDrag(s,org,n.id);
 drag.preview(100,50);
 close(pos(n),{x:original.x+100,y:original.y+50});
 assert.ok(drag.index.query({minX:n.x,minY:n.y,maxX:n.x,maxY:n.y},0).some(p=>p.id===n.id));
 drag.cancel();assert.deepEqual(s.nodes.map(pos),before);assert.equal(n.pinned,undefined);
 const fixed=new SpatialIndex([{id:'obstacle',x:50,y:0,radius:10}]);
 const offset=avoidOverlap([{id:'m',x:0,y:0,radius:10}],fixed,50,0);
 assert.ok(Math.hypot(offset.x-50,offset.y)>=28-1e-8);
});
test('layout storage is dataset scoped, validated, and does not survive reparenting',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
 const org=createDemo(2,2,3),w=new Workspace(org),s=project(w,'radial');
 w.layout.set(placementFor(s,org,s.byId.get('d-0'),100,10));
 assert.equal(saveLayout(storage,'shared',w.layout),true);
 assert.deepEqual(loadLayout(storage,'shared').snapshot(),w.layout.snapshot());
 assert.equal(loadLayout(storage,'partners').size,0);
 data.set(layoutStorageKey('partners'),'invalid JSON');
 assert.equal(loadLayout(storage,'partners').size,0);
 const invalid=new LayoutPreferences([{id:'d-0',parentId:'invalid',anchor:{x:1,y:2}},{id:'missing',parentId:null,anchor:{x:3,y:4}}]);
 invalid.prune(org);assert.equal(invalid.size,0);
 assert.throws(()=>invalid.set({id:'bad',parentId:null,anchor:{x:Infinity,y:0}}));
});

test('only explicitly pinned nodes have pin markers, not descendants moved with a branch',()=>{
 const w=new Workspace(createDemo(2,2,3));w.expandAll();
 const org=w.organization;
 const markers=scene=>scene.nodes.filter(n=>pinMarkerBounds(n,n,n.radius,scene.table)).map(n=>n.id);
 const original=project(w,'radial');
 assert.deepEqual(markers(original),[]);
 w.layout.set(placementFor(original,org,original.byId.get('d-0'),100,50));
 const moved=project(w,'radial');
 assert.deepEqual(markers(moved),['d-0']);
 assert.deepEqual(markers(project(w,'folder')),[]);
 w.layout.remove('d-0');
 assert.deepEqual(markers(project(w,'radial')),[]);
});

test('committed drop can retain the displayed preview as transition source',()=>{
 const w=new Workspace(createDemo(2,2,3)),org=w.organization,s=project(w,'cluster');
 const drag=new BranchDrag(s,org,'d-0');
 drag.preview(100,50);
 const preview=s.nodes.map(pos);
 const placement=drag.finish({preservePreview:true});
 assert.deepEqual(s.nodes.map(pos),preview,'drop must not jump back to pre-drag coordinates');
 w.layoutFor('cluster').set(placement);
 assert.equal(project(w,'cluster').byId.get('d-0').pinned,true);
 drag.cancel();
 assert.notDeepEqual(s.nodes.map(pos),preview);
});
