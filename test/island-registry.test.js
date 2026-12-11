import test from 'node:test';
import assert from 'node:assert/strict';
import {buildIslandRegistry,translateIslandScene} from '../src/canvas/island-registry.js';

const node=(id,parentId,x,y,extra={})=>({id,parentId,x,y,radius:8,...extra});
function scene(nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return {nodes,byId,edges:nodes.filter(n=>byId.has(n.parentId)).map(to=>({from:byId.get(to.parentId),to})),relationships:[]};
}
const nested=()=>scene([node('r',null,0,0),node('a','r',100,0),node('b','r',0,100),node('c','a',130,0),node('d','a',100,30),node('e','c',160,0)]);
test('expanded children own their own body and every marker has exactly one owner',()=>{
 const registry=buildIslandRegistry(nested(),{padding:4});
 assert.deepEqual(registry.bodies.map(b=>[b.id,b.memberIds,b.parentBodyId]),[
  ['r',['r','b'],null],['a',['a','d'],'r'],['c',['c','e'],'a']
 ]);
 assert.equal(registry.ownerByNode.get('c'),'c');
 assert.equal(registry.ownerByNode.size,6);
});
test('outside pinned leaf is independent and can grow into its own fixed island',()=>{
 const p=node('p','r',900,500,{pinned:true}),a=node('a','r',30,0),r=node('r',null,0,0);
 const registry=buildIslandRegistry(scene([r,a,p]),{detachedIds:['p']});
 assert.deepEqual(registry.bodies[0].memberIds,['r','a']);
 assert.equal(registry.bodies[1].fixed,true);
 const grown=buildIslandRegistry(scene([r,a,p,node('q','p',950,500)]),{detachedIds:['p']});
 assert.deepEqual(grown.bodies[1].memberIds,['p','q']);
 assert.equal(grown.bodies[1].fixed,true);
 const unpinned=buildIslandRegistry(scene([r,a,{...p,pinned:false}]));
 assert.deepEqual(unpinned.bodies[0].memberIds,['r','a','p']);
});
test('attached pin fixes only its own body; translating other bodies does not move it',()=>{
 const s=nested();s.byId.get('d').pinned=true;
 const reg=buildIslandRegistry(s);
 assert.equal(reg.bodies.find(b=>b.id==='a').fixed,true);
 assert.equal(reg.bodies.find(b=>b.id==='r').fixed,false);
 assert.throws(()=>translateIslandScene(s,reg,new Map([['a',{x:5,y:0}]])));
 const next=translateIslandScene(s,reg,new Map([['r',{x:10,y:20}],['c',{x:3,y:4}]]));
 assert.equal(next.byId.get('d').x,100);
 assert.equal(next.byId.get('c').x,133);
 assert.equal(next.byId.get('e').x,163);
 assert.equal(next.byId.get('b').y,120);
 assert.equal(s.byId.get('b').y,100);
 assert.equal(next.edges.find(e=>e.to.id==='c').from,next.byId.get('a'));
});
test('reject invalid detachment, unknown translation and out-of-order visible hierarchy',()=>{
 const s=nested(),r=buildIslandRegistry(s);
 assert.throws(()=>buildIslandRegistry(s,{detachedIds:['b']}));
 assert.throws(()=>buildIslandRegistry(s,{detachedIds:['missing']}));
 assert.throws(()=>translateIslandScene(s,r,new Map([['missing',{x:1,y:0}]])));
 assert.throws(()=>translateIslandScene(s,r,new Map([['r',{x:NaN,y:0}]])));
 assert.throws(()=>buildIslandRegistry(scene([node('x','y',0,0),node('y','x',20,0)])));
});
test('generated trees preserve ownership, containment, offsets, pin positions and determinism',()=>{
 let seed=91237;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let trial=0;trial<128;trial++){
  const nodes=[node('0',null,0,0)];
  const count=1+Math.floor(rand()*100);
  for(let i=1;i<count;i++)nodes.push(node(String(i),String(Math.floor(rand()*i)),rand()*600,rand()*600,{pinned:rand()<.15,footprintRadius:12}));
  const s=scene(nodes),before=JSON.stringify(nodes),detachedIds=nodes.filter(n=>n.pinned&&rand()<.5).map(n=>n.id),reg=buildIslandRegistry(s,{padding:6,detachedIds});
  const all=reg.bodies.flatMap(b=>b.memberIds);
  assert.equal(all.length,nodes.length);assert.equal(new Set(all).size,nodes.length);
  assert.deepEqual(buildIslandRegistry(s,{padding:6,detachedIds}),reg);
  const deltas=new Map(reg.bodies.map(b=>[b.id,b.fixed?{x:0,y:0}:{x:13,y:-7}]));
  const next=translateIslandScene(s,reg,deltas);
  for(const body of reg.bodies)for(const id of body.memberIds){
   const n=s.byId.get(id),m=next.byId.get(id),d=deltas.get(body.id);
   assert.equal(reg.ownerByNode.get(id),body.id);
   assert.ok(Math.hypot(n.x-body.x,n.y-body.y)+(n.footprintRadius??n.radius)+6<=body.radius+1e-8);
   assert.equal(m.x,n.x+d.x);assert.equal(m.y,n.y+d.y);assert.equal(m.parentId,n.parentId);
   if(n.pinned){assert.equal(m.x,n.x);assert.equal(m.y,n.y);}
  }
  assert.equal(JSON.stringify(nodes),before);
 }
});

test('known branch ownership stays stable across collapse and re-expansion',()=>{
 const full=nested();full.byId.get('c').childCount=1;
 const collapsed=scene(full.nodes.filter(n=>n.id!=='e'));
 const a=buildIslandRegistry(full),b=buildIslandRegistry(collapsed);
 assert.equal(a.ownerByNode.get('c'),'c');
 assert.equal(b.ownerByNode.get('c'),'c');
 assert.deepEqual(b.bodies.find(x=>x.id==='c').memberIds,['c']);
 assert.deepEqual(buildIslandRegistry(full),a);
 for(const n of collapsed.nodes)assert.deepEqual(n,full.byId.get(n.id));
});
test('external visible roots and empty scenes have deterministic independent ownership',()=>{
 const s=scene([node('a','hidden-parent',0,0),node('b','a',60,0),node('c',null,300,0)]);
 const r=buildIslandRegistry(s);
 assert.deepEqual(r.bodies.map(b=>[b.id,b.memberIds,b.parentBodyId]),[['a',['a','b'],null],['c',['c'],null]]);
 assert.deepEqual(buildIslandRegistry(scene([])).bodies,[]);
});

test('only true leaves join the root family; known branches and detached pins remain independent',()=>{
 const s=scene([node('r',null,0,0),node('a','r',100,0,{childCount:3,collapsed:true}),node('b','r',0,100,{pinned:true}),node('c','r',-100,0)]);
 const base=buildIslandRegistry(s);
 assert.deepEqual(base.bodies.map(b=>[b.id,b.memberIds,b.fixed]),[['r',['r','b','c'],true],['a',['a'],false]]);
 const reg=buildIslandRegistry(s,{detachedIds:['b']});
 assert.deepEqual(reg.bodies.map(b=>[b.id,b.memberIds,b.parentBodyId,b.fixed,b.detached]),[
  ['r',['r','c'],null,false,false],['a',['a'],'r',false,false],['b',['b'],'r',true,true]
 ]);
 const next=translateIslandScene(s,reg,new Map([['a',{x:10,y:15}]]));
 assert.equal(next.byId.get('a').parentId,'r');
 assert.equal(next.byId.get('a').x,110);
 assert.equal(next.byId.get('b').x,0);
 assert.equal(next.byId.get('c').x,-100);
 assert.deepEqual(buildIslandRegistry(s),base);
});
