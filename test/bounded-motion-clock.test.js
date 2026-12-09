import test from 'node:test';
import assert from 'node:assert/strict';
import * as timing from '../src/canvas/bounded-motion-clock.js';
import * as motion from '../src/canvas/endpoint-pd.js';
const {BoundedMotionClock}=timing,{EndpointPD}=motion;
const h=1000/60,near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
test('clock admits at most two fixed steps after a stall and never repays backlog',()=>{
 const clock=new BoundedMotionClock(),steps=[],tick=dt=>steps.push(dt);
 assert.equal(clock.advance(0,tick).steps,0);
 let frame=clock.advance(2000,tick);
 assert.equal(frame.steps,2);near(frame.discardedMs,2000-2*h);
 assert.equal(clock.advance(2000,tick).steps,0);
 assert.equal(clock.advance(2000+h,tick).steps,1);
 assert.equal(steps.length,3);for(const dt of steps)near(dt,1/60);
});
test('clock keeps fraction but discards refused work and resets on resume',()=>{
 const clock=new BoundedMotionClock(),tick=()=>{};
 clock.advance(0,tick);
 near(clock.advance(h/2,tick).alpha,.5);
 const blocked=clock.advance(2*h,tick,()=>false);
 assert.equal(blocked.steps,0);near(blocked.alpha,0);near(blocked.discardedMs,2*h);
 assert.equal(clock.advance(2*h+1,tick).steps,0);
 clock.reset();assert.equal(clock.advance(30000,tick).steps,0);
 assert.equal(clock.advance(30000+h,tick).steps,1);
});
test('invalid and backward timestamps cannot corrupt the accepted clock',()=>{
 const clock=new BoundedMotionClock(),tick=()=>{};
 clock.advance(100,tick);
 for(const now of [NaN,Infinity,-Infinity,90,100])assert.equal(clock.advance(now,tick).steps,0);
 assert.equal(clock.advance(100+h,tick).steps,1);
});
test('generated timing sequences conserve admitted work and discarded time',()=>{
 let seed=0x9d37ad12;const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 for(let trial=0;trial<128;trial++){
  const initialSeed=seed,clock=new BoundedMotionClock();let now=0,ticks=0,discarded=0;
  clock.advance(now,()=>{});
  for(let i=0;i<100;i++){
   now+=[0,1000/120,h,1000/30,100,250,500,2000,30000][Math.floor(next()*9)];
   const allow=next()>.2;let n=0;
   const f=clock.advance(now,dt=>{near(dt,1/60);n++;},()=>allow);
   assert.equal(f.steps,n);assert.ok(n<=2&&f.alpha>=0&&f.alpha<1&&f.discardedMs>=0,'seed '+initialSeed);
   ticks+=n;discarded+=f.discardedMs;
   assert.ok(Math.abs(now-(ticks+f.alpha)*h-discarded)<1e-5,'time conservation seed '+initialSeed);
  }
 }
});
test('endpoint PD begins at rest, never overshoots, and bounds final travel after stalls',()=>{
 const pd=new EndpointPD({distance:400,scale:1}),frames=[0,h,2*h,2000,2000+h,30000];
 let last=0;
 for(let now of frames){
  const f=pd.advance(now,1);assert.ok(f.progress>=last&&f.progress<=1);
  assert.ok((f.progress-last)*400<=12+1e-8);
  if(now===0)assert.equal(f.progress,0);
  last=f.progress;
 }
 let now=30000;
 for(let i=0;i<300&&!pd.done;i++){
  const f=pd.advance(now+=h,1);assert.ok(f.progress>=last&&f.progress<=1);
  assert.ok((f.progress-last)*400<=12+1e-8);
  if(f.done)assert.ok((1-last)*400<=.25+1e-8);
  last=f.progress;
 }
 assert.equal(pd.done,true);assert.equal(last,1);
 const settled=pd.advance(now+30000,1);assert.equal(settled.steps,0);assert.equal(settled.progress,1);
});
test('endpoint progress advances at small distances and retains bounds after zoom and resume',()=>{
 for(const distance of [0,.001,64,1000]){
  const pd=new EndpointPD({distance,scale:1});let now=0,last=0;
  for(let i=0;i<1500&&!pd.done;i++){
   const scale=i<4?1:6;if(i===7)pd.resetClock();
   now+=i===7?30000:h;
   const f=pd.advance(now,scale);
   assert.ok(f.progress>=last);assert.ok((f.progress-last)*distance*scale<=12+1e-7);
   if(i===7&&!f.done)assert.equal(f.progress,last);
   if(f.done)assert.ok((1-last)*distance*scale<=.25+1e-7);
   last=f.progress;
  }
  assert.equal(pd.done,true,'distance '+distance);
 }
});
