import test from 'node:test';
import assert from 'node:assert/strict';
import {descendantMarkerSize} from '../src/node-physics-lab/descendant-marker-size.js';
import {structureMarkerRadius} from '../src/canvas/labels.js';

test('leaf size is finite and larger branches grow monotonically within bounds',()=>{
 assert.equal(descendantMarkerSize(0).radius,12);
 const counts=[0,1,3,6,22,100,1000,10000,1000000];
 const radii=counts.map(n=>descendantMarkerSize(n).radius);
 for(let i=1;i<radii.length;i++){assert.ok(radii[i]>radii[i-1]);assert.ok(radii[i]<64);}
});
test('common fixed scale preserves the visual distinction at close zoom',()=>{
 for(const count of [0,1,3,22,1000]){
  const size=descendantMarkerSize(count);
  assert.equal(structureMarkerRadius({...size,depth:5},.5),size.radius*.5);
  assert.equal(structureMarkerRadius({...size,depth:5},4),size.markerCap);
  assert.equal(structureMarkerRadius({...size,root:true,depth:0},4),size.markerCap);
 }
});
test('ordinary production markers retain their previous caps',()=>{
 assert.equal(structureMarkerRadius({radius:32,root:true,depth:0},4),34);
 assert.equal(structureMarkerRadius({radius:26,depth:1},4),26);
 assert.equal(structureMarkerRadius({radius:19,depth:3},4),12);
});
