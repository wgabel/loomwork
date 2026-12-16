import test from 'node:test';
import assert from 'node:assert/strict';
import {layerPosition} from '../src/presentation/layer-deck.js';
import {buildProjectMap,buildHistoryMap,dayWidth} from '../src/canvas/atlas-layout.js';
import {projectsInContext} from '../src/application/atlas-query.js';
import {createPartnerDemo} from '../src/infrastructure/demo.js';
import {exampleHistory} from '../src/infrastructure/history-example.js';
test('atlas layers have stable vertical order',()=>{
 assert.equal(layerPosition('companies','projects'),'past');
 assert.equal(layerPosition('notes','projects'),'future');
 assert.equal(layerPosition('notes','notes'),'active');
 assert.throws(()=>layerPosition('invalid','notes'));
});
test('project map keeps project and ticket identities and explicit dependencies',()=>{
 const org=createPartnerDemo(),projects=projectsInContext(org);
 const scene=buildProjectMap(org,projects);
 assert.equal(scene.nodes.filter(n=>n.kind!=='structure').length,4);assert.ok(scene.nodes.some(n=>n.kind==='structure'));assert.ok(scene.edges.some(e=>e.from.kind==='structure'&&e.to.id==='demo-project'));assert.equal(scene.byId.get('demo-project').total,3);
 assert.equal(scene.edges.filter(e=>e.kind==='dependency').length,2);
 assert.equal(projectsInContext(org,'ext-studio').length,1);
 assert.equal(projectsInContext(org,'ext-studio-p0').length,0);
 assert.deepEqual(scene.nodes,buildProjectMap(org,projects).nodes);
});
test('history respects elapsed days and chronological order within each day',()=>{
 const scene=buildHistoryMap([...exampleHistory].reverse());
 const a=scene.byId.get('example-note-1'),b=scene.byId.get('example-note-2');
 assert.equal(b.x-a.x,2*dayWidth);
 const morning=scene.byId.get('example-note-4'),afternoon=scene.byId.get('example-note-5');
 assert.equal(morning.x,afternoon.x);assert.ok(morning.y<afternoon.y);
 assert.equal(scene.counts.size,4);
 assert.ok(Number.isFinite(scene.bounds.maxX));
});
