import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkDemo} from '../src/infrastructure/demo.js';
import {historyInContext,projectsInContext} from '../src/application/atlas-query.js';
import {buildHistoryMap,buildProjectMap} from '../src/canvas/atlas-layout.js';

test('work demo shows five projects and eight distinct days with direct node and project links',()=>{
  const org=createWorkDemo(),projects=projectsInContext(org),notes=historyInContext(org);
  assert.equal(buildProjectMap(org,projects).nodes.filter(n=>n.kind==='project').length,5);
  assert.equal(notes.length,8);
  assert.equal(buildHistoryMap(notes,{org}).counts.size,8);
  for(const project of projects){
    const linked=historyInContext(org,{type:'project',id:project.id},'direct');
    assert.ok(linked.length);
    const owned=historyInContext(org,{type:'node',id:project.ownerId},'direct');
    for(const entry of linked)assert.ok(owned.includes(entry));
  }
});
