import test from 'node:test';
import assert from 'node:assert/strict';
import {SceneMorph} from '../src/canvas/morph.js';
import {project,interpolateScene} from '../src/canvas/projections.js';
import {Workspace} from '../src/application/workspace.js';
import {createDemo} from '../src/infrastructure/demo.js';
test('prepared morph agrees with reference and retains buffers at 10k nodes',()=>{
 const w=new Workspace(createDemo(16,16,40));w.expandAll();
 const a=project(w,'radial'),b=project(w,'folder'),m=new SceneMorph(a,b);
 const reference=interpolateScene(a,b,.4),s=m.sample(.4),node=s.nodes[100];
 assert.equal(s.nodes.length,10513);assert.deepEqual(s.nodes,reference.nodes);
 assert.deepEqual(s.edges,reference.edges);
 assert.equal(m.sample(.7),s);assert.equal(s.nodes[100],node);
 assert.deepEqual(m.sample(1).nodes,b.nodes);
 const reverse=new SceneMorph(m.sample(.6),a);
 const start=reverse.sample(0);
 assert.equal(start.byId.get('p-0').x,m.scene.byId.get('p-0').x);
 assert.deepEqual(reverse.sample(1).nodes,a.nodes);
});
