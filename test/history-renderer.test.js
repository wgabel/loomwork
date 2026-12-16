import test from 'node:test';
import assert from 'node:assert/strict';
import {buildHistoryMap} from '../src/canvas/atlas-layout.js';
import {exampleHistory} from '../src/infrastructure/history-example.js';
import {drawAtlas} from '../src/canvas/atlas-renderer.js';
import {Camera} from '../src/canvas/camera.js';
import {SpatialIndex} from '../src/canvas/spatial.js';

const scene=buildHistoryMap(exampleHistory),index=new SpatialIndex(scene.nodes);
const theme={background:'#10151e',edge:'#40516a',label:'#cbd5e1',muted:'#9aa8bb',selection:'#8eafff',font:'12px system-ui'};
function draw(id,centerId=id){
  const c=new Camera(),node=scene.byId.get(centerId);c.scale=1.5;c.center(node.x,node.y,800,600);
  const rows=[],ctx={font:'',measureText:s=>({width:s.length*6}),fillText(...args){rows.push(args);}};
  for(const name of ['setTransform','fillRect','beginPath','moveTo','lineTo','stroke','fill','arc','closePath'])ctx[name]=()=>{};
  const overlays=[];
  drawAtlas(ctx,scene,index,c,id,800,600,1,theme,'notes',{now:0,resolveOverlay:(anchor,labels)=>{overlays.push({anchor,labels});return null;}});
  assert.equal(overlays.length,1);
  return {...overlays[0],rows};
}
test('selected history meeting supplies its marker and text bounds to the shared toolbar',()=>{
  const {anchor,labels,rows}=draw('example-note-1');
  assert.ok(anchor);
  assert.ok(anchor.left<=386&&anchor.right>=414&&anchor.top<=285&&anchor.bottom>=334);
  assert.ok(labels.length>0);
  assert.ok(rows.some(r=>r[0]==='Kickoff'));
});
test('selected history decision and note also resolve a toolbar anchor',()=>{
  for(const id of ['example-note-3','example-note-6'])assert.ok(draw(id).anchor);
});
test('unselected history does not expose a toolbar anchor',()=>{
  assert.equal(draw(null,'example-note-1').anchor,null);
});

test('history timeline labels use two-digit day and full English month name',()=>{
  const {rows}=draw('example-note-1');
  assert.ok(rows.some(r=>r[0]==='02/December'));
  assert.ok(rows.some(r=>r[0]==='03/December'));
  assert.ok(!rows.some(r=>r[0]==='12/02'));
});
