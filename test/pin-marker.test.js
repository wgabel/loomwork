import test from 'node:test';
import assert from 'node:assert/strict';
import {pinMarkerBounds,drawPinMarker} from '../src/canvas/pin-marker.js';
import {labelObstacles} from '../src/canvas/labels.js';
import {Camera} from '../src/canvas/camera.js';

const node={id:'team',kind:'team',x:100,y:100,radius:12,pinned:true};
test('pin visibility requires explicit pin and readable radial marker',()=>{
 const p={x:100,y:100};
 assert.equal(pinMarkerBounds({...node,pinned:false},p,12),null);
 assert.equal(pinMarkerBounds({...node,pinned:undefined},p,12),null);
 assert.equal(pinMarkerBounds({...node,pinned:'false'},p,12),null);
 assert.equal(pinMarkerBounds(node,p,4),null);
 assert.equal(pinMarkerBounds(node,p,12,.5),null);
 assert.ok(pinMarkerBounds(node,p,12));
});
test('pin is a closed symmetric head with a separate centered needle',()=>{
 const paths=[],c={beginPath:()=>paths.push([]),moveTo:(x,y)=>paths.at(-1).push(['M',x,y]),lineTo:(x,y)=>paths.at(-1).push(['L',x,y]),closePath:()=>paths.at(-1).push(['Z']),stroke(){}};
 const box=pinMarkerBounds(node,node,12);
 drawPinMarker(c,box,'#9aa8bb');
 const path=paths[0],points=path.filter(p=>p.length===3);
 assert.ok(path.some(p=>p[0]==='Z'));
 assert.equal(path.filter(p=>p[0]==='M').length,2);
 const needle=path.slice(-2);
 assert.equal(needle[0][1],needle[1][1]);
 assert.ok(needle[1][2]>needle[0][2]);
 assert.ok(points.every(([,x,y])=>x>box.left&&x<box.right&&y>box.top&&y<box.bottom));
 assert.equal(c.strokeStyle,'#9aa8bb');
});
test('label obstacles exactly reserve the rendered pin bounds, not automatic nodes',()=>{
 const camera=new Camera(),box=pinMarkerBounds(node,node,12);
 assert.deepEqual(labelObstacles([node],camera,null).slice(1),[box]);
 assert.equal(labelObstacles([{...node,pinned:false}],camera,null).length,1);
});
