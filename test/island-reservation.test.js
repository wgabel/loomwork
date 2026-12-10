import test from 'node:test';
import assert from 'node:assert/strict';
import {enclosingDisk,reserveSiblingIsland} from '../src/canvas/island-reservation.js';

const node=(id,x,y,radius,extra={})=>({id,x,y,radius,...extra});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8);
const contains=(body,n,padding)=>assert.ok(Math.hypot(body.x-n.x,body.y-n.y)+(n.footprintRadius??n.radius)+padding<=body.radius+1e-8);

test('empty family retains parent footprint and padding',()=>{
 const p=node('p',3,4,10,{footprintRadius:15});
 const {home,detached}=reserveSiblingIsland(p,[],{padding:5});
 assert.deepEqual(home,{id:'p',x:3,y:4,radius:20,memberIds:['p']});
 assert.deepEqual(detached,[]);
});
test('detached pinned child is fixed independently without enlarging home',()=>{
 const p=node('p',0,0,10),a=node('a',30,0,8),b=node('b',900,500,12,{pinned:true,footprintRadius:20});
 const result=reserveSiblingIsland(p,[a,b],{padding:4,detachedIds:['b']});
 assert.deepEqual(result.home,reserveSiblingIsland(p,[a],{padding:4}).home);
 assert.deepEqual(result.detached,[{id:'b',x:900,y:500,radius:24,memberIds:['b'],fixed:true}]);
 assert.equal(b.x,900);
});
test('invalid geometry, duplicate identity and invalid detachment rejected',()=>{
 const p=node('p',0,0,10),a=node('a',10,0,5);
 assert.throws(()=>reserveSiblingIsland(p,[a],{detachedIds:['a']}));
 assert.throws(()=>reserveSiblingIsland(p,[a],{detachedIds:['missing']}));
 assert.throws(()=>reserveSiblingIsland(p,[a,a]));
 assert.throws(()=>reserveSiblingIsland(p,[node('b',NaN,0,5)]));
 assert.throws(()=>reserveSiblingIsland(p,[node('b',0,0,5,{footprintRadius:4})]));
 assert.throws(()=>reserveSiblingIsland(p,[],{padding:-1}));
});
test('generated member disks are enclosed, translation equivariant and inputs immutable',()=>{
 let seed=8731;
 const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let trial=0;trial<256;trial++){
  const p=node('p',random()*200-100,random()*200-100,random()*30);
  const children=Array.from({length:Math.floor(random()*64)},(_,i)=>node('n'+i,p.x+random()*400-200,p.y+random()*400-200,random()*30));
  const padding=random()*20,original=JSON.stringify([p,children]);
  const result=enclosingDisk(p,children,padding);
  for(const n of [p,...children])contains(result,n,padding);
  const shift=n=>({...n,x:n.x+123,y:n.y-71});
  const translated=enclosingDisk(shift(p),children.map(shift),padding);
  near(translated.x,result.x+123);near(translated.y,result.y-71);near(translated.radius,result.radius);
  assert.deepEqual(enclosingDisk(p,children,padding),result);
  assert.equal(JSON.stringify([p,children]),original);
 }
});
