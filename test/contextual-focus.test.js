import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {Workspace} from '../src/application/workspace.js';
import {project} from '../src/canvas/projections.js';
import {SceneMorph} from '../src/canvas/morph.js';
import {Camera} from '../src/canvas/camera.js';
import {organizationContextCamera} from '../src/canvas/organization-focus.js';
import {bindCanvas} from '../src/canvas/interaction.js';

function fixture(){
  return new Workspace(new Organization([
    {id:'bike',name:'Bike',parentId:null},
    {id:'wheel',name:'Wheel',parentId:'bike'},
    {id:'rubber',name:'Rubber',parentId:'wheel'},
    {id:'screw',name:'Screw',parentId:'rubber'},
    {id:'washer',name:'Washer',parentId:'screw'},
    {id:'other',name:'Other',parentId:'bike'},
    {id:'closed',name:'Closed',parentId:'other'},
    {id:'hidden',name:'Hidden',parentId:'closed'},
    {id:'engine',name:'Engine',parentId:null}
  ]));
}
test('focus opens a folded node in both projections, keeping parent, edge, siblings and other roots',()=>{
  const w=fixture(),before=project(w,'radial');
  assert.equal(w.isCollapsed('rubber'),true);
  assert.deepEqual(w.focus('rubber'),{projectionChanged:true});
  assert.equal(w.selectedId,'rubber');
  assert.equal(w.isCollapsed('closed'),true);
  assert.equal(w.isCollapsed('screw'),true);
  for(const view of ['radial','folder']){
    const s=project(w,view);
    for(const id of ['bike','wheel','rubber','screw','other','engine'])assert.ok(s.byId.has(id),id);
    assert.ok(s.edges.some(e=>e.from.id==='wheel'&&e.to.id==='rubber'));
    assert.equal(s.byId.has('hidden'),false);
  }
  const after=project(w,'radial'),morph=new SceneMorph(before,after);
  const initial=morph.sample(0);
  assert.equal(initial.byId.get('screw').x,before.byId.get('rubber').x);
  assert.equal(initial.byId.get('screw').y,before.byId.get('rubber').y);
  assert.equal(initial.byId.get('screw').opacity,0);
  assert.equal(morph.sample(.5).byId.get('wheel').opacity??1,1);
  assert.equal(morph.sample(1).byId.get('screw').id,'screw');
});
test('focus opens only the required ancestor path for a hidden search result',()=>{
  const w=fixture();
  assert.deepEqual(w.focus('washer'),{projectionChanged:true});
  assert.equal(w.selectedId,'washer');
  assert.equal(w.isCollapsed('rubber'),false);
  assert.equal(w.isCollapsed('screw'),false);
  assert.equal(w.isCollapsed('closed'),true);
  assert.deepEqual(w.focus('washer'),{projectionChanged:false});
  assert.deepEqual(w.focus('bike'),{projectionChanged:false});
  assert.equal(w.focus('missing'),false);
  assert.equal(w.selectedId,'bike');
});
test('context camera frames parent and direct children at root, branch and leaf levels',()=>{
  const w=fixture();w.expandAll();
  const scene=project(w,'radial'),camera=new Camera(),width=800,height=600;
  for(const id of ['bike','wheel','rubber','screw','washer','engine']){
    const target=organizationContextCamera(scene,scene.byId.get(id),w.organization,width,height,camera);
    for(const member of [id,w.organization.get(id).parentId,...w.organization.childrenOf(id)].filter(Boolean)){
      const n=scene.byId.get(member),p=target.worldToScreen(n.x,n.y),r=n.radius*target.scale;
      assert.ok(p.x-r>=0&&p.x+r<=width&&p.y-r>=0&&p.y+r<=height,member+' is outside '+id+' context');
    }
  }
});
test('double click focuses the first picked identity even when the camera moves between clicks',()=>{
  const canvas=new EventTarget();
  Object.assign(canvas,{clientWidth:800,clientHeight:600,getBoundingClientRect:()=>({left:0,top:0,width:800,height:600}),setPointerCapture(){},classList:{add(){},remove(){}}});
  const picks=[],focused=[];
  const dispose=bindCanvas(canvas,{camera:new Camera(),invalidate(){},pick:p=>{picks.push(p.x);return picks.length===1?'first':'different';},focus:id=>focused.push(id)});
  function fire(type,detail=0){
    const e=new Event(type);Object.assign(e,{button:0,pointerId:1,pointerType:'mouse',clientX:20,clientY:20,detail});canvas.dispatchEvent(e);
  }
  fire('pointerdown');fire('pointerup');fire('click',1);
  fire('pointerdown');fire('pointerup');fire('click',2);fire('dblclick',2);
  assert.deepEqual(picks,[20]);assert.deepEqual(focused,['first']);
  fire('pointerdown');fire('pointerup');fire('click',1);
  fire('pointerdown');fire('pointercancel');fire('click',2);fire('dblclick',2);
  assert.deepEqual(focused,['first'],'a cancelled second gesture must not focus the old node');
  dispose();
});

test('touch focus follows the first tap across camera movement and rejects interrupted pairs',()=>{
  const canvas=new EventTarget(),focused=[],picks=[];
  Object.assign(canvas,{clientWidth:390,clientHeight:844,getBoundingClientRect:()=>({left:0,top:0,width:390,height:844}),setPointerCapture(){},classList:{add(){},remove(){}}});
  const dispose=bindCanvas(canvas,{camera:new Camera(),doubleTap:true,invalidate(){},
    pick:p=>{picks.push(p.x);return 'node-'+picks.length;},focus:id=>focused.push(id)});
  function fire(type,time,x=90,id=1){
    const e=new Event(type);
    Object.defineProperty(e,'timeStamp',{value:time});
    Object.assign(e,{button:0,pointerId:id,pointerType:'touch',clientX:x,clientY:100});
    canvas.dispatchEvent(e);
  }
  function tap(time,x){fire('pointerdown',time,x);fire('pointerup',time+40,x);}
  tap(0);tap(170,98);fire('dblclick',220);
  assert.deepEqual(picks,[90]);assert.deepEqual(focused,['node-1']);
  tap(800);tap(900,170);tap(1500,170);
  assert.equal(picks.length,4);
  fire('pointerdown',1600,170);fire('pointercancel',1620,170);tap(1650,170);
  fire('pointerdown',1800,170);fire('pointermove',1810,210);fire('pointerup',1820,210);tap(1850,170);
  fire('pointerdown',1960,170);fire('pointerdown',1970,210,2);
  fire('pointerup',2000,210,2);fire('pointerup',2010,170);tap(2050,170);
  assert.deepEqual(focused,['node-1']);
  dispose();
});
