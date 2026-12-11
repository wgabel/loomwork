import test from 'node:test';
import assert from 'node:assert/strict';
import {createIslandDisclosure} from '../src/canvas/island-disclosure.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

const xy=n=>[n.x,n.y];
const disk=(id,parentId,x,y,radius=10,extra={})=>({id,parentId,x,y,radius,...extra});
function scene(nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return {nodes,byId,edges:nodes.filter(n=>byId.has(n.parentId)).map(to=>({from:byId.get(to.parentId),to})),relationships:[]};
}
function run(adapter){
 let ticks=0;
 while(adapter.status==='running'&&ticks++<1000)adapter.step(1/60);
 return adapter.snapshot();
}
test('reserves complete local slots but exposes only survivors during contact motion',()=>{
 const f=fixture('islands'),previous=sceneFor(f,false),target=sceneFor(f,true);
 const adapter=createIslandDisclosure(previous,target);
 const first=adapter.snapshot();
 assert.equal(first.status,'running');
 assert.equal(first.visible.nodes.length,previous.nodes.length);
 assert.equal(first.endpoint,null);
 assert.equal(first.visible.byId.has('child-0'),false);
 const old=previous.byId.get('neighbor');
 adapter.step(1/60);
 const middle=adapter.snapshot();
 assert.equal(middle.visible.byId.has('child-0'),false);
 assert.ok(middle.visible.byId.get('neighbor').x>old.x);
 const end=run(adapter);
 assert.equal(end.status,'settled');assert.ok(end.endpoint);
 assert.equal(end.endpoint.nodes.length,target.nodes.length);
 assert.ok(end.endpoint.byId.get('neighbor').x>old.x);
 assert.deepEqual(xy(end.endpoint.byId.get('distant')),xy(previous.byId.get('distant')));
 for(const id of ['neighbor-child','neighbor-child-2']){
  const n=previous.byId.get(id),m=end.endpoint.byId.get(id);
  assert.ok(Math.abs((m.x-end.endpoint.byId.get('neighbor').x)-(n.x-old.x))<1e-8);
  assert.ok(Math.abs((m.y-end.endpoint.byId.get('neighbor').y)-(n.y-old.y))<1e-8);
 }
 assert.equal(target.byId.get('child-0').x,0);
});
test('unobstructed radial, horizontal and vertical disclosure reserves measured footprints',()=>{
 for(const mode of ['radial','horizontal','vertical']){
  const previous=scene([disk('root',null,-400,0),disk('p','root',0,0)]);
  const target=scene([...previous.nodes,disk('a','p',0,0,10,{footprintRadius:40}),disk('b','p',0,0,10,{footprintRadius:35})]);
  const end=run(createIslandDisclosure(previous,target,{mode,gap:16,padding:8}));
  assert.equal(end.status,'settled');assert.ok(end.endpoint);
  const a=end.endpoint.byId.get('a'),b=end.endpoint.byId.get('b');
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=40+35+16-1e-6);
  assert.equal(a.radius,10);assert.equal(b.radius,10);
  assert.deepEqual(xy(end.endpoint.byId.get('p')),xy(previous.byId.get('p')));
 }
});
test('collapse does not move survivors or reveal removed markers',()=>{
 const f=fixture('free'),a=sceneFor(f,false),b=run(createIslandDisclosure(a,sceneFor(f,true))).endpoint;
 assert.ok(b);
 const end=run(createIslandDisclosure(b,a));
 assert.equal(end.status,'settled');
 for(const n of end.endpoint.nodes)assert.deepEqual(xy(n),xy(b.byId.get(n.id)));
 assert.equal(end.endpoint.byId.has('child-0'),false);
});
test('detached pinned bodies remain fixed and are not exempt from their own family',()=>{
 const root=disk('root',null,-400,0),p=disk('p','root',0,0),pin=disk('pin','p',65,0,16,{pinned:true});
 const previous=scene([root,p,pin]),target=scene([root,p,pin,disk('a','p',0,0)]);
 const adapter=createIslandDisclosure(previous,target,{detachedIds:['pin']});
 const without=scene([root,p,disk('a','p',0,0)]);
 const baseline=createIslandDisclosure(scene([root,p]),without).snapshot();
 assert.equal(adapter.snapshot().bodies.find(b=>b.id==='p').radius,baseline.bodies.find(b=>b.id==='p').radius);
 const end=run(adapter);
 assert.equal(end.status,'settled');
 assert.deepEqual(xy(end.visible.byId.get('pin')),xy(pin));
 assert.deepEqual(xy(end.endpoint.byId.get('pin')),xy(pin));
 assert.ok(end.endpoint.byId.get('p').x<0);
});
test('contextual sibling makes room without moving the remote root',()=>{
 const root=disk('root',null,-300,0),p=disk('p','root',0,0),sibling=disk('s','root',45,0);
 const previous=scene([root,p,sibling]),target=scene([root,p,sibling,disk('a','p',0,0),disk('b','p',0,0)]);
 const end=run(createIslandDisclosure(previous,target));
 assert.equal(end.status,'settled');assert.ok(end.endpoint);
 assert.deepEqual(xy(end.endpoint.byId.get('root')),xy(root));
 assert.ok(Math.hypot(end.endpoint.byId.get('s').x-sibling.x,end.endpoint.byId.get('s').y-sibling.y)>0);
 assert.equal(end.conflicts.length,0);
});
test('fixed reservation conflicts preserve survivor geometry and withhold endpoint',()=>{
 const root=disk('root',null,-300,0),p=disk('p','root',0,0,18,{pinned:true}),q=disk('q','root',70,0,12,{pinned:true}),qc=disk('qc','q',110,0);
 const previous=scene([root,p,q,qc]),target=scene([...previous.nodes,disk('a','p',0,0),disk('b','p',0,0),disk('c','p',0,0)]);
 const end=run(createIslandDisclosure(previous,target));
 assert.equal(end.status,'blocked');assert.equal(end.endpoint,null);
 assert.deepEqual(xy(end.visible.byId.get('p')),xy(p));assert.deepEqual(xy(end.visible.byId.get('q')),xy(q));
});
test('reparenting and newly introduced visible roots are not disclosure operations',()=>{
 const previous=scene([disk('r',null,0,0),disk('a','r',100,0),disk('b','r',200,0)]);
 assert.throws(()=>createIslandDisclosure(previous,scene([disk('r',null,0,0),disk('a','r',100,0),disk('b','a',200,0)])));
 assert.throws(()=>createIslandDisclosure(previous,scene([...previous.nodes,disk('other',null,500,0)])));
});

test('certified snapshots cannot mutate subsequent endpoint poses',()=>{
 const f=fixture('free'),a=createIslandDisclosure(sceneFor(f,false),sceneFor(f,true));
 const first=run(a),x=first.endpoint.byId.get('parent').x;
 first.endpoint.byId.get('parent').x=999;
 assert.equal(a.snapshot().endpoint.byId.get('parent').x,x);
});
test('dense and nested disclosure resolve contacts while distant landmarks stay stationary',()=>{
 for(const name of ['dense','nested']){
  const f=fixture(name),before=sceneFor(f,false),end=run(createIslandDisclosure(before,sceneFor(f,true)));
  assert.equal(end.status,'settled',name);
  assert.ok(end.endpoint);assert.equal(end.conflicts.length,0);
  assert.deepEqual(xy(end.endpoint.byId.get('distant')),xy(before.byId.get('distant')));
  assert.deepEqual(xy(end.endpoint.byId.get('root')),xy(before.byId.get('root')));
  for(const a of end.endpoint.nodes)for(const b of end.endpoint.nodes)if(a.id!==b.id)
   assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-6>=a.radius+b.radius+16,a.id+' overlaps '+b.id);
 }
});

test('sparse 10k disclosure does not relocate contextual sibling branches',()=>{
 const f=fixture('10000'),before=sceneFor(f,false),end=run(createIslandDisclosure(before,sceneFor(f,true)));
 assert.equal(end.status,'settled');
 assert.equal(end.ticks,0);
 assert.ok(end.contactChecks<200000);
 for(const n of before.nodes)assert.deepEqual(xy(end.endpoint.byId.get(n.id)),xy(n));
});
