import test from 'node:test';
import assert from 'node:assert/strict';
import {orbitMarks,hitOrbit,placeLayerPortals,portalSize} from '../src/canvas/context-portals.js';
const node={id:'p',name:'Product',contextCounts:{projects:3,history:8}},point={x:170,y:130};
const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
test('orbit segments are distinct, readable, outside the marker and selection ring',()=>{
 const marks=orbitMarks(node,point,20);
 assert.deepEqual(marks.map(m=>m.kind),['projects','history']);
 for(const m of marks){
  assert.ok(m.radius>=28);
  assert.ok(m.end>m.start);
  const a=(m.start+m.end)/2,p={x:point.x+Math.cos(a)*m.radius,y:point.y+Math.sin(a)*m.radius};
  assert.equal(hitOrbit(marks,p)?.kind,m.kind);
  assert.ok(p.x>=m.left&&p.x<=m.right&&p.y>=m.top&&p.y<=m.bottom);
 }
 assert.equal(hitOrbit(marks,point),null);
 assert.deepEqual(orbitMarks(node,point,4),[]);
 assert.deepEqual(orbitMarks({...node,contextCounts:{projects:0,history:0}},point,20),[]);
});
test('portals preserve count and avoid all hard exclusions without modifying anchors',()=>{
 const anchor={left:140,top:100,right:200,bottom:160},viewport={left:0,top:0,right:400,bottom:320};
 const blocked=[{left:230,top:0,right:400,bottom:90},{left:100,top:164,right:240,bottom:220}];
 const portals=placeLayerPortals(node,anchor,viewport,blocked);
 assert.deepEqual(portals.map(p=>[p.kind,p.count]),[['projects',3],['history',8]]);
 for(const p of portals){
  assert.equal(p.right-p.left,portalSize.width);assert.equal(p.bottom-p.top,portalSize.height);
  assert.ok(p.left>=viewport.left&&p.right<=viewport.right&&p.top>=viewport.top&&p.bottom<=viewport.bottom);
  assert.ok(!intersects(p,anchor));assert.ok(blocked.every(b=>!intersects(b,p)));
 }
 assert.ok(!intersects(...portals));
 assert.deepEqual(placeLayerPortals(node,anchor,viewport,blocked),portals);
 assert.deepEqual(placeLayerPortals(node,anchor,viewport,[viewport]),[]);
 assert.deepEqual(placeLayerPortals({...node,contextCounts:{projects:0,history:8}},anchor,viewport,[]).map(p=>p.kind),['history']);
});
