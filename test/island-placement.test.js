import test from 'node:test';
import assert from 'node:assert/strict';
import {packIslandScene,auditIslandLayout} from '../src/canvas/island-placement.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

const node=(id,parentId,x,y,extra={})=>({id,parentId,x,y,radius:10,...extra});
function scene(nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return {nodes,byId,edges:nodes.filter(n=>byId.has(n.parentId)).map(to=>({from:byId.get(to.parentId),to})),relationships:[]};
}
function verify(s){
 const bodies=buildIslandRegistry(s).bodies;
 assert.deepEqual(auditIslandLayout(s,bodies),[]);
 return bodies;
}
test('initial layout repairs an interleaved collapsed branch without changing the graph',()=>{
 const raw=scene([node('r',null,0,0),node('p','r',10,0,{childCount:3,collapsed:true}),node('a','r',64,0),node('b','r',10,64),node('c','r',-64,0)]);
 const before=JSON.stringify(raw.nodes);
 assert.ok(auditIslandLayout(raw,buildIslandRegistry(raw).bodies).length>0);
 for(const mode of ['radial','horizontal','vertical']){
  const result=packIslandScene(raw,{mode});
  assert.equal(result.status,'settled');
  assert.deepEqual(verify(result.scene).map(b=>b.memberIds),[['r','a','b','c'],['p']]);
  assert.deepEqual(result.scene.nodes.map(n=>[n.id,n.parentId]),raw.nodes.map(n=>[n.id,n.parentId]));
  assert.deepEqual(packIslandScene(raw,{mode}).scene.nodes,result.scene.nodes);
  assert.equal(JSON.stringify(raw.nodes),before);
 }
});
test('already expanded nested branch islands are mutually exclusive at first layout',()=>{
 const raw=scene([node('r',null,0,0),node('a','r',30,0),node('p','r',25,0),node('x','p',28,0),node('q','p',30,0),node('y','q',32,0)]);
 const result=packIslandScene(raw);
 assert.equal(result.status,'settled');
 assert.deepEqual(verify(result.scene).map(b=>b.memberIds),[['r','a'],['p','x'],['q','y']]);
});
test('cold placement preserves world-space pins and reports impossible fixed overlap',()=>{
 const pinned=node('p','r',0,0,{pinned:true,childCount:1});
 const raw=scene([node('r',null,0,0),node('a','r',40,0),pinned]);
 const result=packIslandScene(raw);
 assert.equal(result.status,'settled');verify(result.scene);
 assert.deepEqual(result.scene.byId.get('p'),pinned);
 const bad=scene([node('r',null,0,0,{pinned:true}),pinned]);
 const blocked=packIslandScene(bad);
 assert.equal(blocked.status,'blocked');assert.equal(blocked.scene,null);
 assert.ok(blocked.conflicts.some(c=>c.kind==='fixed-overlap'));
});
test('all strict lab fixtures are valid before the first expansion',()=>{
 for(const name of ['free','collision','pinned','dense','nested','islands','1000','10000']){
  const result=packIslandScene(sceneFor(fixture(name,{island:true}),false));
  assert.equal(result.status,'settled',name);verify(result.scene);
 }
});
