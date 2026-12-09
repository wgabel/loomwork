import test from 'node:test';
import assert from 'node:assert/strict';
import {placeContextToolbar} from '../src/presentation/context-toolbar-position.js';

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
