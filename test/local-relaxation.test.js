import test from 'node:test';
import assert from 'node:assert/strict';
import {createRelaxation} from '../src/canvas/local-relaxation.js';
import {fixture,sceneFor} from '../src/layout-lab/fixtures.js';
const h=1/60,xy=n=>[n.x,n.y];
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
function clear(scene,gap=16){
 for(let i=0;i<scene.nodes.length;i++)for(let j=i+1;j<scene.nodes.length;j++){
  const a=scene.nodes[i],b=scene.nodes[j];
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+.100001>=a.radius+b.radius+gap,a.id+' overlaps '+b.id);
 }
}
function setup(name,options={},modify=()=>{}){
 const f=fixture(name);modify(f);
 const before=sceneFor(f,false),target=sceneFor(f,true);
 return {before,target,session:createRelaxation(before,target,options)};
}
function run(session,onStep=()=>{}){
 for(let i=0;i<120&&session.status==='running';i++){session.step(h);onStep(session.snapshot());}
 assert.notEqual(session.status,'running');
 return session.snapshot();
}
test('free expansion preserves every existing node and directional child order',()=>{
 for(const mode of ['radial','horizontal','vertical']){
  const {before,session}=setup('free',{mode});
  const after=run(session,s=>{for(const n of before.nodes)assert.deepEqual(xy(s.byId.get(n.id)),xy(n));});
  assert.equal(session.status,'settled');clear(after);
  for(const n of before.nodes)assert.deepEqual(xy(after.byId.get(n.id)),xy(n));
  const kids=after.nodes.filter(n=>n.parentId==='parent');
  if(mode==='horizontal')for(let i=1;i<kids.length;i++){near(kids[i].x,kids[0].x);assert.ok(kids[i].y>kids[i-1].y);}
  if(mode==='vertical')for(let i=1;i<kids.length;i++){near(kids[i].y,kids[0].y);assert.ok(kids[i].x>kids[i-1].x);}
 }
});
test('contact wakes only the obstructing rigid branch; steps and terminal work are bounded',()=>{
 const {before,session}=setup('collision');let last=session.snapshot().byId.get('neighbor').x;
 const after=run(session,s=>{
  const a=s.byId.get('neighbor'),b=s.byId.get('neighbor-child');
  near(b.x-a.x,46);near(b.y-a.y,0);
  assert.ok(Math.abs(a.x-last)<=2.000001);last=a.x;
  for(const id of ['root','parent','distant'])assert.deepEqual(xy(s.byId.get(id)),xy(before.byId.get(id)));
 });
 assert.equal(session.status,'settled');clear(after);
 assert.ok(after.byId.get('neighbor').x>64);assert.equal(session.metrics.wokenGroups,1);
 const metrics=session.metrics;session.step(h);assert.deepEqual(session.metrics,metrics);
 assert.deepEqual(session.snapshot().nodes,after.nodes);
});
test('a contact chain wakes a previously sleeping group without affecting remote nodes',()=>{
 const {before,session}=setup('collision',{},f=>f.records.push({...f.records[2],id:'chain',x:152,y:0,radius:12}));
 const after=run(session);assert.equal(session.status,'settled',JSON.stringify(session.metrics));clear(after);
 assert.ok(after.byId.get('chain').x>152);assert.ok(session.metrics.wokenGroups>=2);
 assert.deepEqual(xy(after.byId.get('distant')),xy(before.byId.get('distant')));
});
test('fixed pins are respected, and incompatible fixed positions cannot report settled',()=>{
 const {before,session}=setup('pinned');const after=run(session);
 assert.equal(session.status,'settled');clear(after);
 for(const n of before.nodes)assert.deepEqual(xy(after.byId.get(n.id)),xy(n));
 const blocked=setup('pinned',{},f=>f.records.push({...f.records[3],id:'other-pin'})).session;
 assert.equal(blocked.status,'blocked');assert.ok(blocked.metrics.conflicts.length>0);
});
test('short computation budget reports exhaustion, not convergence',()=>{
 const {session}=setup('collision',{config:{maxSteps:1}});
 session.step(h);assert.equal(session.status,'budget-exhausted');assert.ok(session.metrics.conflicts.length);
});
test('snapshots are independent and collapse preserves the surviving positions',()=>{
 const {before,target,session}=setup('collision');const first=session.snapshot();const source=before.nodes.map(xy);
 assert.throws(()=>session.step(2),/fixed/i);const after=run(session);
 assert.deepEqual(before.nodes.map(xy),source);assert.equal(target.byId.get('child-1').x,0);
 assert.equal(first.byId.get('neighbor').x,64);
 for(const e of after.edges){assert.equal(e.from,after.byId.get(e.from.id));assert.equal(e.to,after.byId.get(e.to.id));}
 const collapsed=createRelaxation(after,before),result=run(collapsed);
 for(const n of result.nodes)assert.deepEqual(xy(n),xy(after.byId.get(n.id)));
});
test('distant 1k and 10k forests remain asleep',()=>{
 for(const name of ['1000','10000']){
  const {before,session}=setup(name);const after=run(session);
  assert.equal(session.status,'settled');assert.equal(session.metrics.wokenGroups,0);
  for(const n of before.nodes)assert.deepEqual(xy(after.byId.get(n.id)),xy(n));
 }
});
test('generated disclosure sessions terminate with finite geometry, stable IDs and exact pins',()=>{
 let seed=0x13ab789c;
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 for(let trial=0;trial<80;trial++){
  const caseSeed=seed,f=fixture(trial%2?'collision':'pinned',{count:1+Math.floor(next()*12),angle:next()*Math.PI*2});
  const before=sceneFor(f,false),target=sceneFor(f,true),mode=['radial','horizontal','vertical'][trial%3];
  const session=createRelaxation(before,target,{mode}),after=run(session);
  try{
   assert.deepEqual(after.nodes.map(n=>n.id),target.nodes.map(n=>n.id));
   for(const n of after.nodes){assert.ok(Number.isFinite(n.x)&&Number.isFinite(n.y));if(n.pinned)assert.deepEqual(xy(n),xy(before.byId.get(n.id)));}
   assert.deepEqual(xy(after.byId.get('distant')),xy(before.byId.get('distant')));
   if(session.status==='settled')clear(after);else assert.ok(session.metrics.conflicts.length||session.status==='budget-exhausted');
  }catch(e){throw new Error('trial '+trial+' seed '+caseSeed,{cause:e});}
 }
});

test('contact checks have an explicit bounded failure status',()=>{
 const {session}=setup('dense',{config:{maxChecks:1}});
 assert.equal(session.status,'budget-exhausted');
 assert.ok(session.metrics.conflicts.some(c=>c.kind==='contact-budget'));
});
test('dense and nested sessions report actual residuals, not unconditional convergence',()=>{
 for(const name of ['dense','nested']){
  const {before,session}=setup(name),after=run(session);
  assert.deepEqual(xy(after.byId.get('root')),xy(before.byId.get('root')));
  assert.deepEqual(xy(after.byId.get('parent')),xy(before.byId.get('parent')));
  assert.deepEqual(xy(after.byId.get('distant')),xy(before.byId.get('distant')));
  assert.ok(session.metrics.ticks<=120);
  if(session.status==='settled')clear(after);
  else assert.ok(session.metrics.conflicts.length||session.status==='budget-exhausted',name);
 }
});

test('contact response is reproducible and fixed-step configuration is validated',()=>{
 const first=setup('collision').session,second=setup('collision').session;
 assert.deepEqual(run(first).nodes,run(second).nodes);
 assert.deepEqual(first.metrics,second.metrics);
 assert.throws(()=>setup('free',{config:{omega:1000}}),/stability/i);
 assert.throws(()=>setup('free',{config:{maxSteps:0}}),/maxSteps/i);
 assert.throws(()=>setup('free',{gap:-1}),/gap/i);
});
