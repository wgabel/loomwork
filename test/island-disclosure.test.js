import test from 'node:test';
import assert from 'node:assert/strict';
import {createIslandDisclosure} from '../src/canvas/island-disclosure.js';
import {packIslandScene,auditIslandLayout} from '../src/canvas/island-placement.js';
import {buildIslandRegistry} from '../src/canvas/island-registry.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';

const xy=n=>[n.x,n.y];
const initial=f=>packIslandScene(sceneFor(f,false)).scene;
function strictClear(s){assert.deepEqual(auditIslandLayout(s,buildIslandRegistry(s).bodies),[]);}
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
 const f=fixture('islands',{island:true}),previous=initial(f),target=sceneFor(f,true);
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
 const f=fixture('free',{island:true}),a=initial(f),b=run(createIslandDisclosure(a,sceneFor(f,true))).endpoint;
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
test('root and its leaf move together to make room for a separate branch island',()=>{
 const root=disk('root',null,-300,0),p=disk('p','root',0,0),sibling=disk('s','root',45,0);
 const previous=scene([root,p,sibling]),target=scene([root,p,sibling,disk('a','p',0,0),disk('b','p',0,0)]);
 const end=run(createIslandDisclosure(previous,target));
 assert.equal(end.status,'settled');assert.ok(end.endpoint);
 const r=end.endpoint.byId.get('root'),s=end.endpoint.byId.get('s');
 assert.ok(Math.abs((s.x-r.x)-(sibling.x-root.x))<1e-6);
 assert.ok(Math.abs((s.y-r.y)-(sibling.y-root.y))<1e-6);
 strictClear(end.endpoint);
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
 const f=fixture('free',{island:true}),a=createIslandDisclosure(initial(f),sceneFor(f,true));
 const first=run(a),x=first.endpoint.byId.get('parent').x;
 first.endpoint.byId.get('parent').x=999;
 assert.equal(a.snapshot().endpoint.byId.get('parent').x,x);
});
test('dense and nested disclosure separate all territories while unrelated islands stay stationary',()=>{
 for(const name of ['dense','nested']){
  const f=fixture(name,{island:true}),before=initial(f),end=run(createIslandDisclosure(before,sceneFor(f,true)));
  assert.equal(end.status,'settled',name);
  assert.ok(end.endpoint);assert.equal(end.conflicts.length,0);
  assert.deepEqual(xy(end.endpoint.byId.get('distant')),xy(before.byId.get('distant')));
  strictClear(before);strictClear(end.endpoint);
  const root=before.byId.get('root'),next=end.endpoint.byId.get('root');
  for(const n of before.nodes.filter(n=>n.parentId==='root'&&n.childCount===0)){
   const m=end.endpoint.byId.get(n.id);
   assert.ok(Math.abs((m.x-next.x)-(n.x-root.x))<1e-6);
   assert.ok(Math.abs((m.y-next.y)-(n.y-root.y))<1e-6);
  }
  for(const a of end.endpoint.nodes)for(const b of end.endpoint.nodes)if(a.id!==b.id)
   assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-6>=a.radius+b.radius+16,a.id+' overlaps '+b.id);
 }
});

test('sparse 10k disclosure does not relocate a remote leaf island',()=>{
 const f=fixture('10000',{island:true}),before=initial(f),end=run(createIslandDisclosure(before,sceneFor(f,true)));
 assert.equal(end.status,'settled');
 assert.equal(end.ticks,0);
 assert.ok(end.contactChecks<200000);
 for(const n of before.nodes)assert.deepEqual(xy(end.endpoint.byId.get(n.id)),xy(n));
});

test('collapsed project stays outside root leaf island before, during and after disclosure',()=>{
 const r=disk('root',null,0,0,18,{childCount:4});
 const p=disk('project','root',10,0,16,{childCount:3,collapsed:true});
 const children=[disk('a','root',70,0),disk('b','root',0,70),disk('c','root',-70,0)];
 const raw=scene([r,...children,p]),packed=packIslandScene(raw).scene;
 assert.ok(packed);strictClear(packed);
 const reg=buildIslandRegistry(packed);
 assert.deepEqual(reg.bodies.map(b=>b.memberIds),[['root','a','b','c'],['project']]);
 const target=scene([...raw.nodes.map(n=>n.id==='project'?{...n,collapsed:false}:n),
  disk('x','project',0,0),disk('y','project',0,0),disk('z','project',0,0)]);
 const adapter=createIslandDisclosure(packed,target);
 const first=adapter.snapshot();
 assert.deepEqual(first.bodies.map(b=>b.memberIds),[['root','a','b','c'],['project','x','y','z']]);
 const result=run(adapter);
 assert.equal(result.status,'settled');strictClear(result.endpoint);
 const before=packed.byId.get('root'),after=result.endpoint.byId.get('root');
 for(const n of children){
  const a=packed.byId.get(n.id),b=result.endpoint.byId.get(n.id);
  assert.ok(Math.hypot((b.x-after.x)-(a.x-before.x),(b.y-after.y)-(a.y-before.y))<1e-6);
 }
 const collapsed=run(createIslandDisclosure(result.endpoint,raw));
 assert.equal(collapsed.status,'settled');strictClear(collapsed.endpoint);
 assert.deepEqual(buildIslandRegistry(collapsed.endpoint).bodies.map(b=>b.memberIds),[['root','a','b','c'],['project']]);
});


test('symmetric pinned neighbors cannot stall a growing island when an occupied escape route exists',()=>{
 const nodes=[disk('r',null,-1000,0,20,{childCount:5}),disk('p','r',0,0,22,{childCount:3})];
 for(let i=0;i<4;i++){const angle=i*Math.PI/2;
  nodes.push(disk('b'+i,'r',80*Math.cos(angle),80*Math.sin(angle),10,{childCount:1,pinned:true}));}
 const before=scene(nodes),target=scene([...nodes,...['a','b','c'].map(id=>disk(id,'p',0,0,22))]);
 strictClear(before);
 const adapter=createIslandDisclosure(before,target);
 let prior=before,displaced=false;
 for(let i=0;i<600&&adapter.status==='running';i++){
  adapter.step(1/60);
  const s=adapter.snapshot(),p=s.visible.byId.get('p'),old=prior.byId.get('p');
  assert.ok(Math.hypot(p.x-old.x,p.y-old.y)<=4.000001);
  assert.equal(s.visible.byId.has('a'),false);
  for(const pin of nodes.filter(n=>n.pinned)){
   assert.deepEqual(xy(s.visible.byId.get(pin.id)),xy(pin));
   assert.ok(Math.hypot(p.x-pin.x,p.y-pin.y)>=p.radius+pin.radius-1e-6);
  }
  if(Math.hypot(p.x,p.y)>1)displaced=true;
  prior=s.visible;
 }
 const result=adapter.snapshot();
 assert.equal(result.status,'settled');assert.ok(displaced);strictClear(result.endpoint);
 assert.deepEqual(xy(result.endpoint.byId.get('r')),xy(nodes[0]));
 for(const n of nodes.filter(n=>n.pinned))assert.deepEqual(xy(result.endpoint.byId.get(n.id)),xy(n));
});
