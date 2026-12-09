import test from 'node:test';
import assert from 'node:assert/strict';
import * as policy from '../src/canvas/child-slots.js';
const {preferredChildSlots:slots}=policy;
const close=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-6,message??(a+' != '+b));
const marker=(id,x,y,radius)=>({id,x,y,radius});
const parent=marker('parent',0,0,18),ancestor=marker('ancestor',-150,0,20);
function checkClearance(parent,children,positions,gap){
 assert.deepEqual(positions.map(n=>n.id),children.map(n=>n.id));
 const markers=[parent,...positions.map((p,i)=>({...p,radius:children[i].radius}))];
 for(let i=0;i<markers.length;i++)for(let j=i+1;j<markers.length;j++){
  const a=markers[i],b=markers[j];
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)+1e-6>=a.radius+b.radius+gap, a.id+' overlaps '+b.id);
 }
}
test('radial triple reserves incoming slot and keeps compact baseline geometry',()=>{
 const children=['a','b','c'].map(id=>marker(id,0,0,10));
 const result=slots({parent,ancestor,children});
 const expected=[[0,-64],[64,0],[0,64]];
 for(let i=0;i<result.length;i++){close(result[i].x,expected[i][0]);close(result[i].y,expected[i][1]);}
 checkClearance(parent,children,result,16);
});
test('directional siblings use common forward rank and centered mixed-radius envelope',()=>{
 const children=[marker('a',0,0,5),marker('b',0,0,15),marker('c',0,0,10)];
 const h=slots({parent,ancestor,children,mode:'horizontal'});
 const v=slots({parent,ancestor,children,mode:'vertical'});
 // occupied span 10+16+30+16+20=92, centered about y=0
 for(let i=0;i<3;i++){close(h[i].x,64);close(h[i].y,[-41,-5,36][i]);close(v[i].x,h[i].y);close(v[i].y,h[i].x);}
 checkClearance(parent,children,h,16);checkClearance(parent,children,v,16);
});
test('empty, singleton, zero gap and coincident incoming edge are defined',()=>{
 assert.deepEqual(slots({parent,children:[]}),[]);
 assert.throws(()=>slots({parent,children:[],mode:'unknown'}),/layout/i);
 const children=[marker('a',0,0,0)];
 const result=slots({parent,ancestor:{...parent},children,gap:0});
 close(result[0].x,64);close(result[0].y,0);
});
test('generated local groups preserve clearance, ordering, axis and translation invariance',()=>{
 let seed=0x5eed1234;
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 for(let trial=0;trial<256;trial++){
  const caseSeed=seed;
  const p=marker('p',Math.round(next()*2000)-1000,Math.round(next()*2000)-1000,Math.round(next()*40));
  const angle=next()*Math.PI*2,a=marker('root',p.x-150*Math.cos(angle),p.y-150*Math.sin(angle),20);
  const gap=Math.round(next()*32),children=Array.from({length:1+Math.floor(next()*64)},(_,i)=>marker('n'+i,0,0,Math.round(next()*40)));
  const input={parent:p,ancestor:a,children,gap},original=JSON.stringify(input);
  try{
   const r=slots(input),h=slots({...input,mode:'horizontal'}),v=slots({...input,mode:'vertical'});
   for(const result of [r,h,v])checkClearance(p,children,result,gap);
   const radius=Math.hypot(r[0].x-p.x,r[0].y-p.y);
   for(let i=0;i<children.length;i++){
    close(Math.hypot(r[i].x-p.x,r[i].y-p.y),radius);
    close(h[i].x,h[0].x);close(v[i].y,v[0].y);
    assert.ok(h[i].x>p.x&&v[i].y>p.y);
    close(v[i].x-p.x,h[i].y-p.y);close(v[i].y-p.y,h[i].x-p.x);
    if(i>0)assert.ok(h[i].y>=h[i-1].y);
   }
   close((h[0].y-children[0].radius+h.at(-1).y+children.at(-1).radius)/2,p.y);
   const shift={x:125,y:-78},move=n=>({...n,x:n.x+shift.x,y:n.y+shift.y});
   for(const mode of ['radial','horizontal','vertical']){
    const base=slots({...input,mode}),translated=slots({...input,mode,parent:move(p),ancestor:move(a)});
    for(let i=0;i<base.length;i++){close(translated[i].x-base[i].x,shift.x);close(translated[i].y-base[i].y,shift.y);}
   }
   assert.equal(JSON.stringify(input),original);
  }catch(e){throw new Error('Generated trial '+trial+' seed '+caseSeed,{cause:e});}
 }
});
