import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {labelCandidates,packLabels,labelLinesOutside} from '../src/canvas/labels.js';
import {LabelMotion,DETAIL_REVEAL_MS} from '../src/canvas/label-motion.js';

const entity=(id,kind,radius,extra={})=>Object.freeze({id,kind,x:160,y:120,radius,childCount:0,name:id,...extra});
const measure=text=>Array.from(text).length*7;
const viewport={width:400,height:400};
function frame(motion,node,scale,now,{selected=null,reserved=[],overlay=null,reducedMotion=false}={}){
  const c=new Camera();c.scale=scale;c.center(node.x,node.y,200,200);
  // Center at the same screen point regardless of scale.
  c.center(node.x,node.y,viewport.width,viewport.height);
  motion.beginFrame(now,{reducedMotion});
  const candidates=labelCandidates([node],c,selected,viewport.width,viewport.height,false,motion);
  const label=packLabels(candidates,viewport.width,viewport.height,measure,{reserved})[0];
  const rows=label?motion.present(label,labelLinesOutside(label,overlay)):[];
  motion.endFrame();
  return {label,rows,active:motion.active};
}
test('metadata stays eligible across small reversals at both thresholds',()=>{
 const m=new LabelMotion(),n=entity('Engineering','project',22,{done:1,total:2,ownerName:'Acme'});
 const at=(radius,now)=>frame(m,n,radius/22,now).rows.length;
 assert.equal(at(15.9,0),1);
 assert.equal(at(16.1,10),2);
 assert.equal(at(15.5,20),2);
 assert.equal(at(13.9,30),1);
 assert.equal(at(15.9,40),1);
 assert.equal(at(28.1,50),3);
 assert.equal(at(27,60),3);
 assert.equal(at(24.9,70),2);
});
test('selection does not seed natural identity hysteresis',()=>{
 const m=new LabelMotion(),n=entity('Alex','person',6);
 assert.equal(frame(m,n,.9,0,{selected:n.id}).rows.length,1);
 assert.equal(frame(m,n,.9,10).rows.length,0);
 assert.equal(frame(m,n,1.1,20).rows.length,1);
 assert.equal(frame(m,n,.9,30).rows.length,1);
 assert.equal(frame(m,n,.7,40).rows.length,0);
});
test('keep a valid previous placement even after the preferred slot clears',()=>{
 const m=new LabelMotion(),n=entity('Engineering','department',22);
 const below={left:100,right:300,top:225,bottom:275};
 const a=frame(m,n,1,0,{reserved:[below]});
 assert.equal(a.label.placement,'above');
 const b=frame(m,n,1,20);
 assert.equal(b.label.placement,'above');
 const above={left:100,right:300,top:140,bottom:180};
 const c=frame(m,n,1,30,{reserved:[above]});
 assert.equal(c.label.placement,'below');
});
test('new metadata fades in, identities are immediate, idle work ends',()=>{
 const m=new LabelMotion(),n=entity('Engineering','project',22,{done:1,total:2});
 const first=frame(m,n,1,0);
 assert.equal(first.rows[0].alpha,1);
 assert.ok(first.rows[1].alpha>0&&first.rows[1].alpha<1);
 assert.equal(first.active,true);
 const middle=frame(m,n,1,DETAIL_REVEAL_MS/2);
 assert.ok(middle.rows[1].alpha>first.rows[1].alpha&&middle.rows[1].alpha<1);
 const end=frame(m,n,1,DETAIL_REVEAL_MS);
 assert.equal(end.rows[1].alpha,1);
 assert.equal(end.active,false);
 assert.equal(frame(m,n,1,500).active,false);
});
test('hard occlusion removes metadata immediately and reappearance restarts reveal',()=>{
 const m=new LabelMotion(),n=entity('Engineering','project',22,{done:1,total:2});
 const a=frame(m,n,1,0);
 const b=frame(m,n,1,200,{overlay:a.rows[1].box});
 assert.equal(b.rows.length,1);assert.equal(b.active,false);
 const c=frame(m,n,1,210);
 assert.equal(c.rows.length,2);assert.equal(c.active,true);
 assert.equal(c.rows[1].alpha,a.rows[1].alpha);
});
test('reduced motion is immediate even during an existing reveal',()=>{
 const m=new LabelMotion(),n=entity('Engineering','project',22,{done:1,total:2});
 assert.equal(frame(m,n,1,0).active,true);
 const reduced=frame(m,n,1,10,{reducedMotion:true});
 assert.equal(reduced.rows[1].alpha,1);assert.equal(reduced.active,false);
 assert.equal(frame(m,n,1,20).active,false);
});
test('reset and disappearance discard previous frame state',()=>{
 const m=new LabelMotion(),n=entity('Engineering','project',22,{done:1,total:2});
 frame(m,n,1,0);
 frame(m,n,1,200);
 m.reset();
 assert.equal(frame(m,n,.7,210).rows.length,1);
 assert.equal(frame(m,n,1,220).active,true);
 m.beginFrame(230);m.endFrame();
 assert.equal(m.previousPlacement(n.id),undefined);
 assert.equal(m.active,false);
 assert.equal(frame(m,n,1,240).active,true);
});
