import test from 'node:test';
import assert from 'node:assert/strict';
import {orbitMarks,hitOrbit} from '../src/canvas/context-markers.js';
const node={id:'p',name:'Product',contextCounts:{projects:3,history:8}},point={x:170,y:130};
test('orbit segments are distinct, readable, outside the marker and selection ring',()=>{
 const marks=orbitMarks(node,point,20);
 assert.deepEqual(marks.map(m=>m.kind),['projects','history']);
 for(const m of marks){
  assert.ok(m.radius>=28);
  assert.ok(m.end>m.start);
  const a=(m.start+m.end)/2,p={x:point.x+Math.cos(a)*m.radius,y:point.y+Math.sin(a)*m.radius};
  assert.equal(hitOrbit(marks,p)?.kind,m.kind);
  assert.ok(p.x>=m.left&&p.x<=m.right&&p.y>=m.top&&p.y<=m.bottom);
 }
 assert.equal(hitOrbit(marks,point),null);
 assert.deepEqual(orbitMarks(node,point,4),[]);
 assert.deepEqual(orbitMarks({...node,contextCounts:{projects:0,history:0}},point,20),[]);
});

import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {createWorkDemo} from '../src/infrastructure/demo.js';

for(const view of ['radial','cluster'])test(view+' shows arcs before selection and keeps them alongside count links',()=>{
  const workspace=new Workspace(createWorkDemo());
  const overview=project(workspace,view);
  assert.ok(!overview.nodes.some(n=>n.destination));
  const marks=orbitMarks(overview.byId.get('d-0'),point,20);
  assert.deepEqual(marks.map(m=>[m.kind,m.count]),[['projects',2],['history',3]]);
  workspace.select('d-0');
  const selected=project(workspace,view,{linkOwner:'d-0'});
  assert.deepEqual(orbitMarks(selected.byId.get('d-0'),point,20),marks);
  const links=selected.nodes.filter(n=>n.destination);
  assert.equal(links.length,2);
  for(const link of links)assert.deepEqual(orbitMarks(link,point,20),[]);
});
