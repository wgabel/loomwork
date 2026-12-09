import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {createDemo} from '../src/infrastructure/demo.js';
import {Workspace} from '../src/application/workspace.js';
import {buildScene} from '../src/canvas/layout.js';
import {SpatialIndex} from '../src/canvas/spatial.js';
import {Camera} from '../src/canvas/camera.js';
import {visibleNode} from '../src/canvas/renderer.js';

test('hierarchy validates parent references, roots and duplicate IDs',()=>{
  const root={id:'c',name:'Company',parentId:null};
  assert.throws(()=>new Organization([]));
  assert.throws(()=>new Organization([root,root]));
  assert.equal(new Organization([root,{id:'x',name:'Person',parentId:'c'}]).get('x').parentId,'c');
  assert.deepEqual(new Organization([root,{id:'x',name:'Other',parentId:null}]).rootIds,['c','x']);
  assert.throws(()=>new Organization([root,{id:'x',name:'Dept',parentId:'missing'}]));
  const org=createDemo(2,2,2);
  assert.equal(org.size,15);assert.equal(org.pathTo('p-0').length,4);
  assert.equal(org.childrenOf('company').length,2);
});
test('workspace focuses, searches, reveals and toggles',()=>{
  const w=new Workspace(createDemo(2,2,2));
  assert.equal(buildScene(w).nodes.length,7);
  assert.equal(w.search('Engineering').length,3);
  assert.equal(w.search('x-not-present').length,0);
  assert.equal(w.toggle('d-0-t-0'),true);
  assert.equal(buildScene(w).nodes.length,9);
  assert.deepEqual(w.focus('p-2'),{projectionChanged:true});assert.equal(w.selectedId,'p-2');
  assert.equal(buildScene(w).nodes.length,11);
  assert.ok(buildScene(w).byId.has('d-0-t-1'));
  assert.equal(w.focus('invalid'),false);
});
test('scene is deterministic, finite, has one edge per non-root and handles 10k nodes',()=>{
  const w=new Workspace(createDemo(16,16,40));w.expandAll();
  const scene=buildScene(w),second=buildScene(w);
  assert.equal(scene.nodes.length,10513);assert.equal(scene.edges.length,10512);
  assert.deepEqual(scene.nodes,second.nodes);
  assert.ok(scene.nodes.every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)));
  assert.equal(scene.byId.get('company').x,0);
  const single=new Workspace(createDemo(0,0,0));
  assert.equal(buildScene(single).nodes.length,1);
});
test('spatial query matches brute-force and hit testing respects eligibility',()=>{
  const w=new Workspace(createDemo(8,8,16));w.expandAll();
  const scene=buildScene(w),index=new SpatialIndex(scene.nodes);
  for(const bounds of [{minX:-30,maxX:30,minY:-30,maxY:30},{minX:-1000,maxX:1000,minY:-1000,maxY:1000},scene.bounds]){
    const actual=index.query(bounds,0).map(n=>n.id).sort();
    const expected=scene.nodes.filter(n=>n.x>=bounds.minX&&n.x<=bounds.maxX&&n.y>=bounds.minY&&n.y<=bounds.maxY).map(n=>n.id).sort();
    assert.deepEqual(actual,expected);
  }
  assert.equal(index.hit(0,0).id,'company');assert.equal(index.hit(0,0,0,()=>false),null);
});
test('camera zoom is pointer anchored and fit contains normal bounds',()=>{
  const c=new Camera();c.pan(100,50);
  const p=c.screenToWorld(420,250);c.zoomAt(420,250,2);
  assert.deepEqual(c.screenToWorld(420,250),p);
  c.fit({minX:-300,minY:-200,maxX:300,maxY:200},800,600,50);
  const a=c.worldToScreen(-300,-200),b=c.worldToScreen(300,200);
  assert.ok(a.x>=50-1e-9&&a.y>=50-1e-9&&b.x<=750+1e-9&&b.y<=550+1e-9);
});
test('small marker level of detail follows zoom threshold',()=>{
  assert.equal(visibleNode({kind:'person',radius:6},0.01),false);
  assert.equal(visibleNode({kind:'person',radius:6},1),true);
  assert.equal(visibleNode({kind:'team',radius:13},0.01),true);
});
