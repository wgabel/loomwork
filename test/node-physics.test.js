import test from 'node:test';
import assert from 'node:assert/strict';
import {NodePhysics} from '../src/canvas/node-physics.js';

test("drag translates every unpinned descendant, including below a pinned ancestor",()=>{
 const e=new NodePhysics();e.replace([{id:"r",x:0,y:0,radius:32,depth:0},{id:"p",parentId:"r",x:150,y:0,radius:26,depth:1},{id:"c",parentId:"p",x:246,y:0,radius:26,depth:2},{id:"g",parentId:"c",x:342,y:0,radius:19,depth:3},{id:"s",parentId:"r",x:0,y:150,radius:19,depth:1}]);
 assert.equal(e.isPinned("r"),false);e.pin("c");assert.equal(e.beginDrag("p"),true);e.dragBy(30,40);
 assert.deepEqual(e.position("p"),{x:180,y:40});assert.deepEqual(e.position("c"),{x:246,y:0});assert.deepEqual(e.position("g"),{x:372,y:40});
 assert.deepEqual(e.position("s"),{x:0,y:150});e.endDrag();
});

test("all free nodes respond to springs and collisions, including dragged descendants",()=>{
 const e=new NodePhysics();e.replace([{id:"r",x:0,y:0,radius:32,depth:0},{id:"p",parentId:"r",x:150,y:0,radius:26,depth:1},{id:"c",parentId:"p",x:246,y:0,radius:19,depth:2},{id:"s",parentId:"r",x:0,y:150,radius:26,depth:1}]);
 e.beginDrag("p");e.dragBy(-150,150);const child=e.position("c"),sibling=e.position("s"),held=e.position("p");
 for(let i=0;i<5;i++)e.step();
 assert.deepEqual(e.position("p"),held);assert.notDeepEqual(e.position("s"),sibling);assert.notDeepEqual(e.position("c"),child);
});

test("pins retain exact coordinates across forces, drag, collapse and reopening",()=>{
 const r={id:"r",x:0,y:0,radius:32,depth:0},p={id:"p",parentId:"r",x:150,y:0,radius:26,depth:1},c={id:"c",parentId:"p",x:246,y:0,radius:19,depth:2};
 const e=new NodePhysics();e.replace([r,p,c]);e.pin("c");const fixed=e.position("c");assert.equal(e.beginDrag("c"),false);
 e.beginDrag("p");e.dragBy(96,0);for(let i=0;i<30;i++)e.step();e.endDrag();assert.deepEqual(e.position("c"),fixed);
 e.replace([r,p]);e.replace([r,p,c]);assert.deepEqual(e.position("c"),fixed);assert.equal(e.isPinned("c"),true);
 e.unpin("c");e.step();assert.notDeepEqual(e.position("c"),fixed);
});

test("expansion spawns new nodes near the moving parent without a feasibility gate",()=>{
 const r={id:"r",x:0,y:0,radius:32,depth:0},p={id:"p",parentId:"r",x:150,y:0,radius:26,depth:1},c={id:"c",parentId:"p",x:246,y:0,radius:19,depth:2};
 const e=new NodePhysics();e.replace([r,p]);e.beginDrag("p");e.dragBy(40,40);e.endDrag();e.replace([r,p,c]);
 const q=e.position("p"),v=e.position("c");assert.ok(Math.abs(Math.hypot(v.x-q.x,v.y-q.y)-8)<1e-8);
 assert.deepEqual(q,{x:190,y:40});e.step();assert.ok(Math.hypot(e.position("c").x-q.x,e.position("c").y-q.y)>8);
});

test("long frames discard elapsed time instead of accumulating catch-up",()=>{
 const e=new NodePhysics();e.replace([{id:"r",x:0,y:0,radius:32,depth:0},{id:"s",parentId:"r",x:500,y:0,radius:19,depth:1}]);
 assert.equal(e.advance(0),0);assert.equal(e.advance(10000),3);assert.equal(e.advance(10001),0);e.resetClock();assert.equal(e.advance(99999),0);
});

test("generated drag and physics sequences preserve pins and finite positions",()=>{
 for(let seed=1;seed<=24;seed++){const e=new NodePhysics(),records=Array.from({length:12},(_,i)=>({id:String(i),parentId:i?String(Math.floor((i-1)/2)):null,x:Math.cos(i*seed)*150,y:Math.sin(i*seed)*150,radius:19,depth:i?2:0}));
 e.replace(records);e.pin("3");e.pin("7");const p=e.position("3"),q=e.position("7");e.beginDrag("0");
 for(let j=0;j<20;j++){e.dragBy(Math.sin(j*seed)*20,Math.cos(j*seed)*20);e.step();}
 e.endDrag();for(let j=0;j<20;j++)e.step();assert.deepEqual(e.position("3"),p);assert.deepEqual(e.position("7"),q);
 assert.ok(e.snapshot().every(n=>Number.isFinite(n.x)&&Number.isFinite(n.y)&&Number.isFinite(n.vx)&&Number.isFinite(n.vy)));
 }
});
