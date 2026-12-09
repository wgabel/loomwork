import test from 'node:test';
import assert from 'node:assert/strict';
import {detailLevel,detailPlacement} from '../src/labs/exploration-model.js';

test('only selection receives deep details',()=>{
  assert.equal(detailLevel(50,false,4),2);
  assert.equal(detailLevel(50,true,1),4);
  assert.equal(detailLevel(8,true,4),1);
});
test('thresholds retain detail through small zoom reversals',()=>{
  assert.equal(detailLevel(16,true,1),2);
  assert.equal(detailLevel(15,true,2),2);
  assert.equal(detailLevel(13,true,2),1);
  assert.equal(detailLevel(30,true,2),3);
  assert.equal(detailLevel(27,true,3),3);
  assert.equal(detailLevel(45,true,3),4);
  assert.equal(detailLevel(40,true,4),4);
  assert.equal(detailLevel(37,true,4),3);
});
test('detail respects other markers and chooses a free candidate',()=>{
  const anchor={left:140,top:140,right:180,bottom:180};
  const reserved=[{left:60,top:35,right:250,bottom:135}];
  const result=detailPlacement(anchor,{width:120,height:80},{left:0,top:0,right:320,bottom:320},reserved);
  assert.ok(result);
  assert.ok(result.top>=188);
});
test('no fit is explicit instead of covering the anchor',()=>{
  assert.equal(detailPlacement({left:40,top:40,right:80,bottom:80},{width:120,height:80},{left:0,top:0,right:140,bottom:120},[]),null);
});
