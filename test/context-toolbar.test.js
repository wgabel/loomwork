import test from 'node:test';
import assert from 'node:assert/strict';
import {placeContextToolbar,fixedContextToolbar,accommodateContextCamera,contextCameraCorrection,contextViewportBounds} from '../src/presentation/context-toolbar-position.js';

const viewport={left:0,top:0,right:320,bottom:400};
const size={width:176,height:44};
const anchor={left:140,top:150,right:180,bottom:210};

test('toolbar prefers above the selected node and its label',()=>{
  assert.deepEqual(placeContextToolbar(anchor,size,viewport),{left:72,top:98});
});
test('toolbar moves below when there is no space above',()=>{
  assert.deepEqual(placeContextToolbar({...anchor,top:10,bottom:70},size,viewport),{left:72,top:78});
});
test('toolbar stays within the usable mobile viewport',()=>{
  assert.deepEqual(placeContextToolbar({left:0,top:150,right:12,bottom:210},size,{...viewport,right:270}),{left:8,top:98});
});
test('toolbar avoids reserved controls by trying another side',()=>{
  assert.deepEqual(placeContextToolbar(anchor,size,viewport,[{left:65,top:90,right:255,bottom:145}]),{left:72,top:218});
});
test('toolbar hides when anchor is offscreen or no placement fits',()=>{
  assert.equal(placeContextToolbar({...anchor,left:400,right:420},size,viewport),null);
  assert.equal(placeContextToolbar(anchor,{width:320,height:44},viewport),null);
  assert.equal(placeContextToolbar(anchor,size,viewport,[viewport]),null);
});

test('toolbar shifts horizontally beside a persistent narrow-screen rail',()=>{
  assert.deepEqual(placeContextToolbar(anchor,size,viewport,[{left:225,top:0,right:320,bottom:400}]),{left:8,top:98});
});

test('toolbar prefers a position not covering existing labels',()=>{
  const aboveLabel={left:65,top:90,right:255,bottom:145};
  assert.deepEqual(placeContextToolbar(anchor,size,viewport,[],[aboveLabel]),{left:72,top:218});
});
test('toolbar can reclaim label space but never covers hard exclusions',()=>{
  const reserved=[{left:65,top:90,right:255,bottom:145}];
  assert.deepEqual(placeContextToolbar(anchor,size,viewport,reserved,[viewport]),{left:72,top:218});
  assert.equal(placeContextToolbar(anchor,size,viewport,[viewport],[]),null);
});

test('fixed toolbar only uses the right or bottom, even with insufficient room',()=>{
  const wide={left:0,top:0,right:900,bottom:600};
  assert.deepEqual(fixedContextToolbar(anchor,size,wide),{left:188,top:158,side:'right'});
  assert.deepEqual(fixedContextToolbar(anchor,size,viewport),{left:72,top:218,side:'bottom'});
  assert.equal(fixedContextToolbar({...anchor,left:850,right:890},size,wide).left,898);
});
test('camera accommodation translates rather than changing scale or world geometry',()=>{
  const p={x:850,y:300,scale:2};
  const target=accommodateContextCamera(p,{x:0,y:0},{left:0,top:0,right:900,bottom:600},size,{halfWidth:80,halfHeight:70});
  assert.equal(target.scale,2);
  assert.ok(target.x+80+8+size.width<=892);
  assert.equal(target.y,p.y);
});

test('actual painted correction only moves the required axis and protects the anchor',()=>{
  const wide={left:0,top:0,right:900,bottom:600};
  assert.deepEqual(contextCameraCorrection({left:600,top:100,right:780,bottom:160},{side:'right',left:788,top:100,right:964,bottom:144},wide),{dx:-72,dy:0});
  assert.deepEqual(contextCameraCorrection({left:10,top:20,right:780,bottom:160},{side:'right',left:788,top:100,right:964,bottom:144},wide),{dx:-2,dy:0});
  assert.deepEqual(contextCameraCorrection({left:80,top:200,right:180,bottom:300},{side:'bottom',left:70,top:308,right:246,bottom:440},viewport),{dx:0,dy:-48});
});

test('shared atlas canvas reserves both stacked previous-layer bars above an expanded editor',()=>{
  const width=1000,height=800;
  const bars=[{left:0,top:42,right:width,bottom:84},{left:0,top:0,right:width,bottom:42}];
  const rail={left:940,top:300,right:1000,bottom:500};
  const bounds=contextViewportBounds(width,height,[...bars,rail]);
  assert.equal(bounds.top,84);
  const position=fixedContextToolbar({left:200,right:260,top:110,bottom:150},{width:360,height:580},bounds);
  assert.ok(position.top>=92,'editor header must not be hidden beneath previous-layer controls');
  assert.equal(position.side,'right');
});
test('narrow atlas keeps bottom editor below landmarks but does not reserve unrelated partial-width labels',()=>{
  const bounds=contextViewportBounds(390,760,[{left:0,top:0,right:390,bottom:44},{left:0,top:44,right:390,bottom:88},{left:8,top:94,right:230,bottom:140}]);
  assert.equal(bounds.top,88);
  assert.equal(fixedContextToolbar({left:120,right:160,top:50,bottom:75},{width:190,height:250},bounds).top,96);
  assert.equal(contextViewportBounds(390,760,[]).top,0);
});
