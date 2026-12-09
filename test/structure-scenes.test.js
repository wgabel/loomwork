import test from 'node:test';
import assert from 'node:assert/strict';
import {StructureScenes} from '../src/canvas/structure-scenes.js';
import {Workspace} from '../src/application/workspace.js';
import {createDemo} from '../src/infrastructure/demo.js';
import {project} from '../src/canvas/projections.js';
import {placementFor} from '../src/canvas/manual-layout.js';
const xy=n=>[n.x,n.y];
const closedId='d-0-t-0';
for(const view of ['radial','cluster']){
 test(view+' production disclosure preserves the ancestor path, collapse survivors and view cache',()=>{
  const workspace=new Workspace(createDemo(2,2,3)),history=new StructureScenes();
  const closed=history.build(workspace,view,'initial');
  workspace.toggle(closedId);
  const expanded=history.build(workspace,view,'branch');
  assert.equal(expanded.nodes.length,closed.nodes.length+3);
  assert.deepEqual(xy(expanded.byId.get(closedId)),xy(closed.byId.get(closedId)));
  assert.deepEqual(xy(expanded.byId.get('company')),xy(closed.byId.get('company')));
  assert.equal(expanded.disclosure.conflicts.length,0);
  const kids=expanded.edges.filter(e=>e.from.id===closedId).map(e=>e.to);
  const p=expanded.byId.get(closedId),ancestor=expanded.byId.get('d-0');
  const axis=Math.atan2(p.y-ancestor.y,p.x-ancestor.x),d=Math.hypot(kids[0].x-p.x,kids[0].y-p.y);
  for(let i=0;i<kids.length;i++){
   const angle=axis-Math.PI+(i+1)*Math.PI/2;
   assert.ok(Math.hypot(kids[i].x-p.x-d*Math.cos(angle),kids[i].y-p.y-d*Math.sin(angle))<1e-6);
  }
  workspace.toggle(closedId);
  const collapsed=history.build(workspace,view,'branch');
  for(const n of collapsed.nodes)assert.deepEqual(xy(n),xy(expanded.byId.get(n.id)));
  workspace.toggle(closedId);
  const other=view==='radial'?'cluster':'radial';
  history.build(workspace,other,'view');
  const restored=history.build(workspace,view,'view');
  for(const n of collapsed.nodes)assert.deepEqual(xy(n),xy(restored.byId.get(n.id)));
  assert.deepEqual(restored.nodes.map(n=>n.id),project(workspace,view).nodes.map(n=>n.id));
  const refresh=history.build(workspace,view,'update');
  assert.deepEqual(refresh.nodes.map(xy),restored.nodes.map(xy));
 });
 test(view+' placement updates only the selected branch and maintains pin offsets on disclosure',()=>{
  const w=new Workspace(createDemo(2,2,3)),history=new StructureScenes();
  const before=history.build(w,view,'initial');
  const node=before.byId.get('d-0'),prefs=w.layoutFor(view);
  prefs.set(placementFor(before,w.organization,node,80,40));
  const after=history.build(w,view,'layout',{action:'nudge',id:node.id});
  for(const id of ['d-0','d-0-t-0','d-0-t-1']){
   const a=before.byId.get(id),b=after.byId.get(id);
   assert.ok(Math.abs(b.x-a.x-80)<1e-6&&Math.abs(b.y-a.y-40)<1e-6,id);
  }
  assert.deepEqual(xy(after.byId.get('d-1')),xy(before.byId.get('d-1')));
  w.toggle(closedId);const open=history.build(w,view,'branch');
  assert.deepEqual(xy(open.byId.get('d-0')),xy(after.byId.get('d-0')));
  assert.equal(open.byId.get('d-0').pinned,true);
 });
}
test('view histories are cleared for a new workspace even when IDs coincide',()=>{
 const h=new StructureScenes(),w=new Workspace(createDemo(2,2,3));
 h.build(w,'radial','initial');w.toggle(closedId);h.build(w,'radial','branch');
 const next=new Workspace(createDemo(2,2,3));
 const scene=h.build(next,'radial','initial'),cold=project(next,'radial');
 assert.deepEqual(scene.nodes.map(xy),cold.nodes.map(xy));
});
test('bulk expansion preserves explicit cold-layout behavior for 10k nodes',()=>{
 const w=new Workspace(createDemo(16,16,40)),h=new StructureScenes();
 h.build(w,'radial','initial');w.expandAll();
 const s=h.build(w,'radial','expand-all');
 assert.equal(s.nodes.length,10513);assert.ok(s.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
 w.collapseDeepBranches();const collapsed=h.build(w,'radial','collapse-all');
 for(const n of collapsed.nodes)assert.deepEqual(xy(n),xy(s.byId.get(n.id)));
});

test('wide production hierarchies preserve local ancestry and report any remaining actual reveal conflicts',()=>{
 for(const view of ['radial','cluster']){
  const w=new Workspace(createDemo(8,8,40)),h=new StructureScenes();
  const closed=h.build(w,view,'initial');w.toggle('d-0-t-0');
  const open=h.build(w,view,'branch');
  for(const id of ['company','d-0','d-0-t-0'])assert.deepEqual(xy(open.byId.get(id)),xy(closed.byId.get(id)));
  const fresh=open.nodes.filter(n=>!closed.byId.has(n.id));
  assert.equal(fresh.length,40);
  const conflicts=new Set(open.disclosure.conflicts.map(c=>JSON.stringify([...c.ids].sort())));
  for(const a of fresh)for(const b of open.nodes){
   if(a.id===b.id)continue;
   if(Math.hypot(a.x-b.x,a.y-b.y)<a.radius+b.radius+16-1e-5)
    assert.ok(conflicts.has(JSON.stringify([a.id,b.id].sort())),a.id+' / '+b.id+' unreported collision');
  }
  for(const e of open.edges){assert.equal(e.from,open.byId.get(e.from.id));assert.equal(e.to,open.byId.get(e.to.id));}
 }
});
