import test from 'node:test';
import assert from 'node:assert/strict';
import {detailLevel,composition,anchoredRect,fitSubject,RevealMotion} from '../src/labs/exploration-model.js';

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
test('fixed right/bottom placement never searches other sides',()=>{
  const anchor={x:100,y:100,halfWidth:40,halfHeight:25};
  const wide=composition(900,600,0),narrow=composition(390,650,0);
  assert.equal(wide.side,'right');assert.equal(narrow.side,'bottom');
  assert.equal(anchoredRect(anchor,wide).left,152);
  assert.equal(anchoredRect(anchor,narrow).top,137);
});
test('camera fit keeps subject and full panel inside each viewport',()=>{
  for(const [w,h] of [[900,600],[390,650],[320,400],[850,240]]){
    for(const focused of [false,true]){
      const layout=composition(w,h,focused?1:0);
      const p=fitSubject({x:w-10,y:h-10},layout,90,focused);
      const a={x:p.x,y:p.y,halfWidth:p.halfWidth,halfHeight:p.halfHeight};
      const r=anchoredRect(a,layout);
      assert.ok(r.left>=0&&r.top>=0&&r.left+r.width<=w+.01&&r.top+r.height<=h+.01);
      assert.ok(layout.side==='right'?r.left>=p.x+p.halfWidth:r.top>=p.y+p.halfHeight);
    }
  }
});
test('reveal is bounded through stalls and retargets from displayed progress',()=>{
  const m=new RevealMotion();m.start(1,0,240);
  m.advance(16);const p=m.value;assert.ok(p>0&&p<1);
  m.advance(1000);assert.ok(m.value>p&&m.value<.5);
  const mid=m.value;m.start(0,1000,240);assert.equal(m.value,mid);
  m.advance(1016);assert.ok(m.value<mid&&m.value>0);
  for(let i=2;i<30;i++)m.advance(1000+i*16);
  assert.equal(m.value,0);assert.equal(m.active,false);
});
test('reduced motion settles immediately',()=>{
  const m=new RevealMotion();m.start(1,0,0);assert.equal(m.value,1);assert.equal(m.active,false);
  m.start(0,1,0);assert.equal(m.value,0);
});
