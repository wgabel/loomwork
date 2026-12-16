import test from 'node:test';
import assert from 'node:assert/strict';
import {LayerCanvasMorph,screenScene} from '../src/canvas/layer-canvas-morph.js';
import {SceneMorph} from '../src/canvas/morph.js';
import {Camera} from '../src/canvas/camera.js';
import {buildProjectMap} from '../src/canvas/atlas-layout.js';
import {createPartnerDemo} from '../src/infrastructure/demo.js';
test('project ownership context remains the same ID and moves continuously',()=>{
  const org=createPartnerDemo(),projects=org.work.projects,to=buildProjectMap(org,projects);
  const project=to.byId.get(projects[0].id),owner=to.byId.get(project.record.ownerId);
  assert.equal(owner.kind,'structure');assert.ok(owner.x<project.x);
  const task=to.nodes.find(n=>n.kind==='ticket');assert.equal(task.x,project.x);assert.ok(task.y>project.y);
  const original={...owner,x:900,y:300,radius:25};
  const source={nodes:[original],byId:new Map([[original.id,original]]),edges:[],bounds:to.bounds};
  const camera=new Camera(),a=screenScene(source,camera,'companies',1000,600),b=screenScene(to,camera,'projects',1000,600);
  const morph=new SceneMorph(a,b);
  const middle=morph.sample(.5).byId.get(owner.id);
  assert.equal(middle.x,(original.x+owner.x)/2);
  assert.equal(morph.sample(0).byId.get(project.id).opacity,0);
  assert.equal(morph.sample(1).byId.get(owner.id).x,owner.x);
});

test('layer animation paints entering notes as folded pages before settling',()=>{
  let path=[],fills=[];
  const ctx={setTransform(){},fillRect(){},fillText(){},beginPath(){path=[];},moveTo(x,y){path.push(['M',x,y]);},lineTo(x,y){path.push(['L',x,y]);},closePath(){path.push(['Z']);},arc(x,y,r){path.push(['A',x,y,r]);},fill(){fills.push(path.slice());},stroke(){}};
  const canvas={dataset:{},clientWidth:400,clientHeight:400,width:400,height:400,getContext:()=>ctx};
  const morph=new LayerCanvasMorph(canvas,{background:'#10151e',edge:'#40516a',muted:'#9aa8bb',label:'#cbd5e1',font:'12px system-ui'});
  const bounds={minX:0,minY:0,maxX:400,maxY:400};
  const node={id:'note',kind:'note',name:'Note',x:300,y:150,radius:12};
  morph.start({nodes:[],byId:new Map(),edges:[],bounds},{nodes:[node],byId:new Map([[node.id,node]]),edges:[],bounds},{now:0});
  assert.equal(morph.paint(240),true);
  assert.equal(morph.current.byId.get(node.id).x,250);
  assert.ok(fills.some(p=>p.length===6&&p.at(-1)[0]==='Z'));
  assert.ok(!fills.some(p=>p.some(v=>v[0]==='A')));
  assert.equal(morph.paint(480),false);
});
