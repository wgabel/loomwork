import test from 'node:test';
import assert from 'node:assert/strict';
import {Camera} from '../src/canvas/camera.js';
import {labelCandidates,structureDisclosure} from '../src/canvas/labels.js';
const nodes=[
 {id:'root',name:'Root',kind:'node',root:true,depth:0,x:0,y:0,radius:32,childCount:2},
 {id:'a',name:'A',kind:'node',parentId:'root',depth:1,x:-100,y:0,radius:22,childCount:1,parentName:'Root'},
 {id:'b',name:'B',kind:'node',parentId:'root',depth:1,x:100,y:0,radius:22,childCount:1,parentName:'Root'},
 {id:'a1',name:'A1',kind:'node',parentId:'a',depth:2,x:-100,y:-70,radius:13,childCount:2,parentName:'A'},
 {id:'b1',name:'B1',kind:'node',parentId:'b',depth:2,x:100,y:-70,radius:13,childCount:1,parentName:'B'},
 {id:'aa',name:'AA',kind:'node',parentId:'a1',depth:3,x:-130,y:-120,radius:6,childCount:0,parentName:'A1',openWork:2},
 {id:'ab',name:'AB',kind:'node',parentId:'a1',depth:3,x:-70,y:-120,radius:6,childCount:0},
 {id:'bb',name:'BB',kind:'node',parentId:'b1',depth:3,x:100,y:-120,radius:6,childCount:0}
];
const scene={nodes,byId:new Map(nodes.map(n=>[n.id,n]))};
const candidates=(selected,scale,active=true)=>{const camera=new Camera();camera.scale=scale;camera.center(0,-50,1200,900);return labelCandidates(nodes,camera,selected,1200,900,true,null,structureDisclosure(scene,selected,active));};
test('overview shows only root and major landmarks at ordinary scale',()=>{
 assert.deepEqual(candidates('root',1,false).map(x=>x.node.id),['root','a','b']);
 assert.ok(candidates('root',1,false).every(x=>x.details.length===0));
});
test('selected leaf preserves its path and reveals local siblings, not unrelated descendants',()=>{
 const rows=candidates('aa',2);
 assert.deepEqual(rows.map(x=>x.node.id).sort(),['root','a','b','a1','aa','ab'].sort());
 assert.equal(rows[0].node.id,'aa');
 assert.ok(rows.every(x=>!x.details.some(t=>/children|^0 child|^Root$|^A1$/.test(t))));
 assert.ok(rows.filter(x=>x.node.id!=='aa').every(x=>x.details.length===0));
});
test('selected identity is retained even before ordinary zoom thresholds',()=>{
 const rows=candidates('aa',.2);
 assert.equal(rows[0].node.id,'aa');
});
