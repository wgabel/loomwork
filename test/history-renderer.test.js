import test from 'node:test';
import assert from 'node:assert/strict';
import {Organization} from '../src/domain/organization.js';
import {buildHistoryMap} from '../src/canvas/atlas-layout.js';
import {exampleHistory} from '../src/infrastructure/history-example.js';
import {drawAtlas} from '../src/canvas/atlas-renderer.js';
import {Camera} from '../src/canvas/camera.js';
import {SpatialIndex} from '../src/canvas/spatial.js';

const scene=buildHistoryMap(exampleHistory),index=new SpatialIndex(scene.nodes);
const theme={background:'#10151e',edge:'#40516a',label:'#cbd5e1',muted:'#9aa8bb',selection:'#8eafff',font:'12px system-ui'};
function draw(id,centerId=id,scale=1.5){
  const c=new Camera(),node=scene.byId.get(centerId);c.scale=scale;c.center(node.x,node.y,800,600);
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

test('full month names do not overlap at overview zoom',()=>{
  const {rows}=draw(null,'example-note-1',.34);
  const dates=rows.filter(r=>/^\d{2}\/[A-Za-z]+$/.test(r[0]));
  assert.ok(dates.length>1);
  for(let i=1;i<dates.length;i++){
    const [previous,x]=dates[i-1],[current,nextX]=dates[i];
    assert.ok(nextX-x>=(previous.length+current.length)*3+8);
  }
});

const org=new Organization([
  {id:'root',name:'Workspace',parentId:null,color:'#90aaff'},
  {id:'child',name:'Child',parentId:'root',color:'#45c1ad'},
  {id:'leaf',name:'Leaf',parentId:'child',color:'#e5b763'},
  {id:'other',name:'Other root',parentId:null,color:'#b49aee'}
],[],{projects:[{id:'p',title:'Project',ownerId:'child'}],items:[{id:'t',title:'Task',projectId:'p',assigneeId:'leaf',status:'done'}]});
const entry=(id,references)=>({id,kind:'note',title:'Fixture '+id,content:'Body',timestamp:'2026-12-16T10:00:00Z',references});
const refs=[{type:'node',id:'leaf'},{type:'project',id:'p'},{type:'ticket',id:'t'},{type:'node',id:'other'}];
test('history projection preserves chronology and exposes real relative context without duplicate notes',()=>{
  const entries=[entry('n',refs),entry('direct',[{type:'node',id:'root'}])];
  const branch=buildHistoryMap(entries,{org,anchor:{type:'node',id:'root'},scope:'branch'});
  const plain=buildHistoryMap(entries);
  assert.deepEqual(branch.nodes.map(n=>[n.id,n.x,n.y]),plain.nodes.map(n=>[n.id,n.x,n.y]));
  const contexts=branch.byId.get('n').contexts;
  assert.deepEqual(contexts.map(c=>c.path),['Child › Leaf','Child › Project','Child › Project › Task','Other root']);
  assert.equal(contexts[0].color,'#e5b763');
  assert.equal(branch.byId.get('direct').contexts[0].path,'Workspace');
  const all=buildHistoryMap(entries,{org,anchor:{type:'node',id:'root'},scope:'all'});
  assert.equal(all.byId.get('n').contexts[0].path,'Workspace › Child › Leaf');
  const direct=buildHistoryMap(entries,{org,anchor:{type:'node',id:'root'},scope:'direct'});
  assert.deepEqual(direct.byId.get('direct').contexts,[]);
  assert.equal(direct.byId.get('n').contexts.length,4);
  const project=buildHistoryMap([entry('task',[refs[2]])],{org,anchor:{type:'project',id:'p'},scope:'branch'});
  assert.equal(project.nodes[0].contexts[0].path,'Task');
});
function paintLinked(scene,{scale=1.5,selected=null,reserved=[]}={}){
  const index=new SpatialIndex(scene.nodes),camera=new Camera();
  camera.scale=scale;camera.center(0,70,1000,600);
  const rows=[],hits=[],pills=[],colors=[],arcs=[];
  const ctx={font:'',measureText:s=>({width:s.length*6}),
    fillText(value,x,y){rows.push({value,x,y,font:this.font,align:this.textAlign});},
    fill(){colors.push(this.fillStyle);},roundRect(x,y,w,h,r){pills.push({x,y,w,h,r,color:this.fillStyle});},
    arc(x,y,r){arcs.push({x,y,r});}};
  for(const name of ['setTransform','fillRect','strokeRect','beginPath','moveTo','lineTo','stroke','closePath'])ctx[name]=()=>{};
  drawAtlas(ctx,scene,index,camera,selected,1000,600,1,theme,'notes',{now:0,reserved,resolveReferences:regions=>hits.push(...regions)});
  return {rows,hits,pills,colors,arcs};
}
test('history note has a bold title, time to the left, and linked identity pills beneath its preview',()=>{
  const scene=buildHistoryMap([entry('n',refs.slice(0,2))],{org,anchor:{type:'node',id:'root'},scope:'branch'});
  const {rows,hits,pills,colors}=paintLinked(scene);
  const title=rows.find(r=>r.value==='Fixture n'),body=rows.find(r=>r.value==='Body');
  const time=rows.find(r=>r.value===scene.nodes[0].record.time);
  assert.match(title.font,/^(bold|600|700) /);
  assert.ok(time.x<500&&time.align==='right');
  assert.ok(body.x>500);
  assert.deepEqual(hits.map(h=>h.ref),refs.slice(0,2));
  assert.equal(pills.length,2);
  assert.ok(pills.every(p=>p.x>500&&p.y>body.y+12&&p.w>p.h&&p.r===p.h/2));
  assert.equal(pills[0].color,'#e5b763');
  assert.ok(colors.includes('#e5b763'));
  assert.ok(rows.some(r=>r.value==='Leaf'&&r.x>500));
  assert.ok(rows.some(r=>r.value==='Project'&&r.x>500));
  assert.ok(hits.every((h,i)=>h.noteId==='n'&&h.box.left===pills[i].x&&h.box.top===pills[i].y&&h.box.right===pills[i].x+pills[i].w));
});
test('linked identity tags stay bounded and shrink to glyphs at overview zoom',()=>{
  const longOrg=new Organization([
    {id:'root',name:'Workspace',parentId:null},
    {id:'b',name:'A very long authentication team name that will not fit in the tag',parentId:'root',color:'#45c1ad'}
  ]);
  const reference={type:'node',id:'b'};
  const scene=buildHistoryMap([entry('n',[reference])],{org:longOrg,scope:'all'});
  const normal=paintLinked(scene,{scale:1});
  assert.equal(normal.hits.length,1);
  assert.ok(normal.rows.some(r=>r.value.startsWith('A very long')&&r.value.endsWith('…')));
  assert.ok(normal.pills[0].x+normal.pills[0].w<680);
  const overview=paintLinked(scene,{scale:.5});
  assert.equal(overview.pills.length,0);
  assert.equal(overview.hits.length,1);
  assert.ok(overview.colors.includes('#45c1ad'));
  assert.ok(overview.hits[0].box.left>500);
  assert.equal(paintLinked(scene,{scale:.2}).hits.length,0);
  assert.equal(paintLinked(scene,{reserved:[{left:510,right:900,top:330,bottom:390}]}).hits.length,0);
});
test('linked note rows do not overlap at normal zoom',()=>{
  const scene=buildHistoryMap([entry('n',refs),entry('second',refs)],{org,scope:'all'});
  const {hits,rows}=paintLinked(scene,{scale:1});
  assert.ok(hits.some(h=>h.noteId==='n')&&hits.some(h=>h.noteId==='second'));
  const next=rows.find(r=>r.value==='Fixture second');
  assert.ok(hits.filter(h=>h.noteId==='n').every(h=>h.box.bottom<next.y));
});
