import test from 'node:test';
import assert from 'node:assert/strict';
import {createIslandDynamics} from '../src/canvas/island-dynamics.js';

const dt=1/60;
const disk=(id,x,y,radius=20,extra={})=>({id,x,y,radius,...extra});
const byId=(s,id)=>s.bodies.find(b=>b.id===id);
const run=(solver)=>{
 let count=0;
 while(solver.status==='running'&&count++<1000)solver.step(dt);
 return solver.snapshot();
};
function clear(s,gap){
 for(let i=0;i<s.bodies.length;i++)for(let j=i+1;j<s.bodies.length;j++){
  const a=s.bodies[i],b=s.bodies[j];
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-6>=a.radius+b.radius+gap,a.id+' overlaps '+b.id);
 }
}
test('full expansion reservation pushes a neighbor continuously and leaves distant landmarks still',()=>{
 const bodies=[disk('grow',0,0,40,{fixed:true}),disk('near',45,0),disk('far',600,200)];
 const before=JSON.stringify(bodies),solver=createIslandDynamics(bodies,{seedIds:['grow'],gap:4});
 assert.equal(solver.status,'running');
 assert.equal(byId(solver.snapshot(),'near').x,45);
 solver.step(dt);
 const first=byId(solver.snapshot(),'near');
 assert.ok(first.x>45&&first.x<64);
 assert.ok(first.vx>0);
 const end=run(solver);
 assert.equal(end.status,'settled');clear(end,4);
 assert.equal(byId(end,'grow').x,0);
 assert.equal(byId(end,'far').x,600);assert.equal(byId(end,'far').y,200);
 assert.equal(byId(end,'near').vx,0);
 assert.equal(JSON.stringify(bodies),before);
 solver.step(dt);assert.deepEqual(solver.snapshot(),end);
});
test('contact propagates to a formerly stationary neighboring island',()=>{
 const bodies=[disk('grow',0,0,40,{fixed:true}),disk('a',45,0),disk('b',90,0),disk('far',500,0)];
 const solver=createIslandDynamics(bodies,{seedIds:['grow'],gap:4});
 assert.equal(byId(solver.snapshot(),'b').x,90);
 const end=run(solver);
 assert.equal(end.status,'settled');clear(end,4);
 assert.ok(byId(end,'b').x>90);
 assert.equal(byId(end,'far').x,500);
});
test('a pinned obstacle stays fixed while the preferred expanding body yields when necessary',()=>{
 const solver=createIslandDynamics([disk('grow',0,0,40),disk('pin',45,0,20,{fixed:true})],{seedIds:['grow'],preferredIds:['grow'],gap:4});
 const end=run(solver);assert.equal(end.status,'settled');clear(end,4);
 assert.equal(byId(end,'pin').x,45);assert.ok(byId(end,'grow').x<0);
});
test('preferred anchor moves less than its movable neighbor',()=>{
 const end=run(createIslandDynamics([disk('grow',0,0,40),disk('a',45,0)],{seedIds:['grow'],preferredIds:['grow'],gap:4}));
 assert.equal(end.status,'settled');clear(end,4);
 assert.ok(Math.abs(byId(end,'grow').x)<Math.abs(byId(end,'a').x-45));
});
test('fixed/fixed and unrelated baseline overlap are explicit conflicts, not global reflow',()=>{
 const fixed=createIslandDynamics([disk('a',0,0,20,{fixed:true}),disk('b',10,0,20,{fixed:true})],{seedIds:['a']});
 assert.equal(fixed.status,'blocked');assert.equal(fixed.snapshot().conflicts[0].kind,'fixed-overlap');
 const baseline=createIslandDynamics([disk('a',0,0),disk('b',500,0),disk('c',510,0)],{seedIds:['a']});
 assert.equal(baseline.status,'blocked');assert.equal(baseline.snapshot().conflicts[0].kind,'unrelated-overlap');
 assert.equal(byId(baseline.snapshot(),'b').x,500);
});
test('coincident centers separate deterministically, without random jitter',()=>{
 const bodies=[disk('a',0,0,20,{fixed:true}),disk('b',0,0)];
 const solve=()=>run(createIslandDynamics(bodies,{seedIds:['a']}));
 const first=solve();assert.equal(first.status,'settled');clear(first,0);assert.deepEqual(solve(),first);
});
test('retarget starts at the supplied painted pose and carries bounded velocity',()=>{
 const solver=createIslandDynamics([disk('a',0,0,20,{vx:60,vy:0})]);
 solver.step(dt);
 const previous=solver.snapshot(),a=byId(previous,'a');
 const next=createIslandDynamics(previous.bodies,{seedIds:['a']});
 assert.equal(byId(next.snapshot(),'a').x,a.x);assert.equal(byId(next.snapshot(),'a').vx,a.vx);
 next.step(dt);assert.ok(byId(next.snapshot(),'a').x>a.x);
 assert.equal(run(next).status,'settled');
});
test('idle scenes sleep immediately and fixed timestep and work budgets are enforced',()=>{
 const idle=createIslandDynamics([disk('a',0,0),disk('b',100,0)],{seedIds:['a']});
 assert.equal(idle.status,'settled');
 const bodies=[disk('a',0,0,40,{fixed:true}),disk('b',10,0)];
 const s=createIslandDynamics(bodies,{seedIds:['a'],config:{maxSteps:1}});
 assert.throws(()=>s.step(1));s.step(dt);assert.equal(s.status,'budget-exhausted');
 assert.equal(createIslandDynamics(bodies,{seedIds:['a'],config:{maxChecks:1}}).step(dt),'budget-exhausted');
 assert.throws(()=>createIslandDynamics([disk('a',NaN,0)]));
 assert.throws(()=>createIslandDynamics([disk('a',0,0),disk('a',100,0)]));
 assert.throws(()=>createIslandDynamics(bodies,{seedIds:['missing']}));
});
test('generated two-body contacts settle with finite bounded steps and immutable inputs',()=>{
 let seed=1199;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<128;i++){
  const r1=10+rand()*35,r2=5+rand()*25,gap=rand()*8,angle=rand()*Math.PI*2;
  const d=(r1+r2+gap)*(.2+.7*rand()),x=rand()*200-100,y=rand()*200-100;
  const bodies=[disk('a',x,y,r1,{fixed:true}),disk('b',x+Math.cos(angle)*d,y+Math.sin(angle)*d,r2)];
  const s=createIslandDynamics(bodies,{seedIds:['a'],gap});
  while(s.status==='running'){
   const prev=byId(s.snapshot(),'b');s.step(dt);const next=byId(s.snapshot(),'b');
   assert.ok(Number.isFinite(next.x)&&Number.isFinite(next.y)&&Number.isFinite(next.vx)&&Number.isFinite(next.vy));
   assert.ok(Math.hypot(next.x-prev.x,next.y-prev.y)<=4+1e-8);
  }
  assert.equal(s.status,'settled');clear(s.snapshot(),gap);
  assert.equal(byId(s.snapshot(),'a').x,x);assert.equal(byId(s.snapshot(),'a').y,y);
 }
});

test('sparse 10k-island scene settles locally without repeatedly auditing distant pairs',()=>{
 const bodies=[disk('grow',0,0,40,{fixed:true}),disk('near',45,0)];
 for(let i=0;i<10000;i++)bodies.push(disk('far-'+i,600+(i%100)*80,600+Math.floor(i/100)*80,8));
 const end=run(createIslandDynamics(bodies,{seedIds:['grow'],gap:4}));
 assert.equal(end.status,'settled');
 assert.ok(end.contactChecks<10000);
 assert.equal(end.wokenBodies,2);
 for(let i=2;i<bodies.length;i++){
  assert.equal(end.bodies[i].x,bodies[i].x);assert.equal(end.bodies[i].y,bodies[i].y);
 }
});

test('occupied territory is protected throughout contact propagation, not only at the endpoint',()=>{
 const bodies=[disk('grow',0,0,90,{fixed:true}),disk('a',70,0),disk('b',111,0),disk('c',152,0),disk('far',600,0)];
 for(const b of bodies)b.occupied={x:b.x,y:b.y,radius:b.id==='grow'?10:b.radius};
 const s=createIslandDynamics(bodies,{seedIds:['grow'],gap:16});
 while(s.status==='running'){
  const before=s.snapshot();s.step(dt);const after=s.snapshot();
  for(let i=0;i<bodies.length;i++)for(let j=i+1;j<bodies.length;j++){
   const a=before.bodies[i],b=before.bodies[j],c=after.bodies[i],d=after.bodies[j];
   const x=a.x-b.x,y=a.y-b.y,dx=c.x-d.x-x,dy=c.y-d.y-y,v=dx*dx+dy*dy;
   const t=v?Math.max(0,Math.min(1,-(x*dx+y*dy)/v)):0;
   assert.ok(Math.hypot(x+t*dx,y+t*dy)+1e-6>=bodies[i].occupied.radius+bodies[j].occupied.radius,a.id+' / '+b.id+' occupied sweep');
  }
  for(const b of after.bodies)assert.ok(Math.hypot(b.vx,b.vy)<=240+1e-7);
 }
 assert.equal(s.status,'settled');clear(s.snapshot(),16);
 assert.equal(byId(s.snapshot(),'grow').x,0);
 assert.equal(byId(s.snapshot(),'far').x,600);
 assert.ok(byId(s.snapshot(),'c').x>152);
});

test('occupied contact indexing scales with moving islands, not the entire scene each tick',()=>{
 const local=[disk('grow',0,0,90,{fixed:true}),disk('a',70,0),disk('b',111,0),disk('c',152,0)];
 // The growing reservation has an offset occupied center. The safety
 // index must use that occupied center rather than the reservation center.
 for(const b of local)b.occupied={x:b.x+(b.id==='grow'?-10:0),y:b.y,radius:b.id==='grow'?10:b.radius};
 const reference=run(createIslandDynamics(local,{seedIds:['grow'],gap:16}));
 assert.equal(reference.status,'settled');
 const remote=Array.from({length:10000},(_,i)=>disk('remote-'+i,1000+i%100*80,1000+Math.floor(i/100)*80,8));
 for(const b of remote)b.occupied={x:b.x,y:b.y,radius:b.radius};
 const all=[...local,...remote],solver=createIslandDynamics(all,{seedIds:['grow'],gap:16});
 const result=run(solver);
 assert.equal(result.status,'settled');assert.equal(result.wokenBodies,4);
 assert.deepEqual(result.bodies.slice(0,4),reference.bodies);
 assert.equal(result.ticks,reference.ticks);
 assert.ok(result.occupiedIndexedEntries>=all.length,'count initial occupied index inserts');
 assert.ok(result.occupiedIndexedEntries<=all.length+4*result.ticks,'only active occupied bodies may be reindexed');
 assert.ok(result.contactChecks<100000); // Includes both full reservation audits.
 for(let i=4;i<all.length;i++){
  assert.equal(result.bodies[i].x,all[i].x);assert.equal(result.bodies[i].y,all[i].y);
  assert.equal(result.bodies[i].vx,0);assert.equal(result.bodies[i].vy,0);
 }
});
