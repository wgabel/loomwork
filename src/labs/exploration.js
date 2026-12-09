import {Camera} from '../canvas/camera.js';
import {CameraMotion} from '../canvas/camera-motion.js';
import {button,element,field} from '../presentation/dom.js';
import {detailLevel,detailPlacement} from './exploration-model.js';

const $=id=>document.getElementById(id);
const stage=$('lab-stage'),nodes=$('nodes'),edges=$('edges'),detail=$('detail'),actions=$('actions'),edit=$('edit');
const camera=new Camera(),motion=new CameraMotion(camera,()=>{},{bounded:true});
const media=matchMedia('(prefers-reduced-motion: reduce)');
const reduced=()=>media.matches||$('reduce').checked;
const svgNS='http://www.w3.org/2000/svg';
const colors=['#8eafff','#64b9a2','#f3c879','#bba3e2','#d68b96'];
const base=[
  {id:'root',name:'Workspace',x:0,y:-154,parent:null,color:'#9aa8bb'},
  {id:'eng',name:'Engineering',x:0,y:0,parent:'root',color:colors[0]},
  {id:'front',name:'Frontend',x:-145,y:125,parent:'eng',color:colors[0]},
  {id:'back',name:'Backend',x:145,y:125,parent:'eng',color:colors[0]},
  {id:'infra',name:'Infrastructure',x:0,y:181,parent:'eng',color:colors[0]},
  {id:'design',name:'Design',x:-230,y:-22,parent:'root',color:colors[1]},
  {id:'product',name:'Product',x:230,y:-22,parent:'root',color:colors[2]}
];
let records=[],selected=null,rendered=new Map(),lines=new Map(),levels=new Map(),frame=0,lastSize=null;
let detailKey='',actionsKey='',forceDetail=false,forceActions=false,editState=null,serial=0;
const pointers=new Map();
const get=id=>records.find(n=>n.id===id);
const children=id=>records.filter(n=>n.parent===id);
const rect=(x,y,w,h)=>({left:x,top:y,right:x+w,bottom:y+h});
const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const dimensions=()=>({width:stage.clientWidth,height:stage.clientHeight});
function invalidate(){if(!frame)frame=requestAnimationFrame(draw);}
function travel(target){motion.start(target,performance.now(),reduced()?0:320);invalidate();}
function centerOn(node,scale=camera.scale){
  const {width,height}=dimensions();
  travel({x:width/2-node.x*scale,y:height/2-node.y*scale,scale});
}
function fit(){
  const {width,height}=dimensions();
  if(!width||!height)return;
  const target=new Camera();
  target.fit({minX:Math.min(...records.map(n=>n.x))-25,maxX:Math.max(...records.map(n=>n.x))+25,minY:Math.min(...records.map(n=>n.y))-25,maxY:Math.max(...records.map(n=>n.y))+25},width,height,Math.min(48,width/8,height/8));
  travel(target);
}
function zoom(factor,point=null){
  const target=new Camera();Object.assign(target,camera);
  const {width,height}=dimensions(),anchor=get(selected);
  const p=point??(anchor?camera.worldToScreen(anchor.x,anchor.y):{x:width/2,y:height/2});
  target.zoomAt(p.x,p.y,factor);travel(target);
}
function leaveEdit(){
  if(!editState)return true;
  if(editState.input.value!==editState.initial&&!confirm('Discard unsaved changes?'))return false;
  closeEdit();return true;
}
function closeEdit(){editState=null;edit.hidden=true;edit.replaceChildren();}
function select(id){
  if(selected===id)return;
  if(!leaveEdit())return;
  selected=id;forceDetail=false;forceActions=false;detailKey='';actionsKey='';
  if(id){const n=get(id);centerOn(n,Math.max(camera.scale,1.3));}
  invalidate();
}
function reset(){
  if(!leaveEdit())return;
  records=base.map(n=>({...n}));
  const scenario=$('scenario').value;
  if(scenario==='long')records[1].name='Engineering and infrastructure coordination across all workspaces';
  if(scenario==='crowded'){
    for(let i=0;i<16;i++){
      const angle=i*Math.PI/8,r=84+(i%2)*35;
      records.push({id:'extra'+i,name:'Node '+(i+1),x:Math.cos(angle)*r,y:Math.sin(angle)*r,parent:'eng',color:colors[0]});
    }
  }
  selected=null;forceDetail=false;forceActions=false;detailKey='';actionsKey='';serial=0;levels.clear();
  rendered.clear();lines.clear();nodes.replaceChildren();edges.replaceChildren();
  rebuild();fit();
}
function rebuild(){
  for(const n of records){
    if(!rendered.has(n.id)){
      const control=button('',()=>select(n.id),'lab-node');
      const dot=element('span',undefined,'lab-dot'),label=element('span',n.name,'lab-label'),meta=element('span',undefined,'lab-meta');
      control.append(dot,label,meta);nodes.append(control);rendered.set(n.id,{control,label,meta});
      if(n.parent){const line=document.createElementNS(svgNS,'line');edges.append(line);lines.set(n.id,line);}
    }
  }
  invalidate();
}
function editAction(kind){
  const n=get(selected);if(!n||!leaveEdit())return;
  const input=element('input');input.required=true;
  const initial=kind==='rename'?n.name:kind==='color'?n.color:'';
  input.value=initial;input.type=kind==='color'?'color':'text';input.maxLength=200;
  editState={kind,id:n.id,input,initial};
  const title=kind==='rename'?'Rename':kind==='color'?'Change color':'Add child';
  const save=button('Save',null,'primary');save.type='submit';
  const cancel=button('Cancel',()=>{closeEdit();invalidate();});
  const controls=element('div',undefined,'buttons');controls.append(cancel,save);
  edit.replaceChildren(element('h2',title),element('p',n.name,'muted'),field(kind==='color'?'Color':'Name',input),controls);
  edit.hidden=false;input.focus();if(input.type==='text')input.select();invalidate();
}
edit.addEventListener('submit',e=>{
  e.preventDefault();if(!editState)return;
  const {kind,id,input}=editState,n=get(id),value=input.value.trim();
  if(!value||!n)return;
  if(kind==='rename')n.name=value;
  else if(kind==='color')n.color=value;
  else{
    // Fixture-only placement; the production island solver is deliberately untouched.
    let point=null;
    for(let ring=1;ring<=10&&!point;ring++)for(let i=0;i<12&&!point;i++){
      const a=i*Math.PI/6,dist=100*ring,x=n.x+Math.cos(a)*dist,y=n.y+Math.sin(a)*dist;
      if(records.every(other=>Math.hypot(x-other.x,y-other.y)>65))point={x,y};
    }
    if(!point)return;
    records.push({id:'new'+(++serial),name:value,parent:id,color:n.color,...point});
    rebuild();
  }
  closeEdit();detailKey='';invalidate();rendered.get(id)?.control.focus({preventScroll:true});
});
function content(n,level){
  const parent=get(n.parent),count=children(n.id).length;
  const key=JSON.stringify([n.id,n.name,n.color,level,count,parent?.name]);
  if(key===detailKey)return;
  detailKey=key;
  const title=element('h2',n.name);title.style.borderBottom='2px solid '+n.color;
  detail.replaceChildren(title,element('p',parent?'Parent: '+parent.name:'Root node','muted'),element('p',count+' direct '+(count===1?'child':'children')));
  if(level>=4&&count){
    const list=element('div',undefined,'lab-related');
    list.append(element('p','Explore children','muted'));
    for(const child of children(n.id).slice(0,3))list.append(button(child.name,()=>select(child.id),'quiet'));
    if(count>3)list.append(element('p','+'+(count-3)+' more on the map','muted'));
    detail.append(list);
  }
}
function actionContent(n){
  if(actionsKey===n.id)return;
  actionsKey=n.id;
  actions.replaceChildren(button('Rename',()=>editAction('rename')),button('+ Add',()=>editAction('add')),button('Color',()=>editAction('color')));
}
function locate(panel,anchor,viewport,reserved,preferred,force=false,within=false){
  panel.hidden=false;panel.dataset.mode='';panel.dataset.within=String(within);
  const w=panel.offsetWidth,h=panel.offsetHeight;
  let p=null;
  if(within){
    const x=(anchor.left+anchor.right-w)/2,y=(anchor.top+anchor.bottom-h)/2;
    const r=rect(x,y,w,h);
    if(r.left>=8&&r.top>=8&&r.right<=viewport.right-8&&r.bottom<=viewport.bottom-8&&!reserved.some(o=>overlap(o,r)))p={left:x,top:y};
  }
  p??=detailPlacement(anchor,{width:w,height:h},viewport,reserved,preferred);
  if(!p){
    if(!force){panel.hidden=true;return null;}
    panel.dataset.mode='fallback';p={left:8,top:8};
  }
  panel.style.left=p.left+'px';panel.style.top=p.top+'px';
  return rect(p.left,p.top,w,h);
}
function draw(now){
  frame=0;motion.advance(now);
  const {width,height}=dimensions(),viewport=rect(0,0,width,height);
  const geometry=new Map(),markerRects=[],labelRects=[];
  for(const n of records){
    const p=camera.worldToScreen(n.x,n.y),r=Math.max(5,Math.min(100,16*camera.scale));
    const level=detailLevel(r,n.id===selected,levels.get(n.id));levels.set(n.id,level);
    const {control,label,meta}=rendered.get(n.id);
    control.style.left=p.x+'px';control.style.top=p.y+'px';control.style.setProperty('--diameter',2*r+'px');control.style.setProperty('--identity',n.color);
    control.setAttribute('aria-pressed',String(n.id===selected));control.setAttribute('aria-label',n.name);
    label.textContent=n.name;label.hidden=level===1&&n.id!==selected&&n.parent!==null;
    meta.textContent=children(n.id).length+' children';meta.hidden=level!==2||n.id!==selected;
    const marker=rect(p.x-r-4,p.y-r-4,2*r+8,2*r+8);
    const anchor=rect(marker.left,marker.top,marker.right-marker.left,marker.bottom-marker.top+(label.hidden?0:22)+(meta.hidden?0:20));
    geometry.set(n.id,{p,marker,anchor,level});
    if(n.id!==selected){markerRects.push(marker);if(!label.hidden)labelRects.push(rect(p.x-90,p.y+r+4,180,22));}
  }
  for(const n of records){
    const line=lines.get(n.id),p=geometry.get(n.id)?.p,parent=geometry.get(n.parent)?.p;
    if(line&&p&&parent){line.setAttribute('x1',parent.x);line.setAttribute('y1',parent.y);line.setAttribute('x2',p.x);line.setAttribute('y2',p.y);}
  }
  const n=get(selected),g=geometry.get(selected);
  $('zoom').value=Math.round(camera.scale*100)+'%';
  $('context').textContent=n?(get(n.parent)?.name?get(n.parent).name+' / ':'')+n.name:'Select a node';
  $('level').textContent=n?['','Overview','Context','Detail','Close-up'][g.level]:'';
  $('details-fallback').hidden=true;$('action-fallback').hidden=true;
  if(n){
    const z=stage.querySelector('.lab-zoom').getBoundingClientRect(),s=stage.getBoundingClientRect();
    const reserved=[...markerRects,rect(z.left-s.left,z.top-s.top,z.width,z.height)];
    if(editState){
      detail.hidden=true;actions.hidden=true;
      locate(edit,g.anchor,viewport,reserved,labelRects,true);
      if(motion.active)invalidate();return;
    }
    if(g.level>=3||forceDetail){
      content(n,Math.max(g.level,3));
      const d=locate(detail,g.anchor,viewport,reserved,labelRects,forceDetail,$('placement').value==='within'&&g.level===4);
      if(d)reserved.push(d);else $('details-fallback').hidden=false;
    }else{detail.hidden=true;$('details-fallback').hidden=false;}
    if(forceDetail)$('details-fallback').hidden=false;
    $('details-fallback').textContent=forceDetail?'Close details':'Read details';
    actionContent(n);
    const a=locate(actions,g.anchor,viewport,reserved,labelRects,forceActions);
    if(!a||forceActions)$('action-fallback').hidden=false;
    $('action-fallback').textContent=forceActions?'Close actions':'Actions';
  }else{detail.hidden=true;actions.hidden=true;}
  if(motion.active)invalidate();
}
$('scenario').addEventListener('change',reset);
$('placement').addEventListener('change',invalidate);
$('reduce').addEventListener('change',()=>{document.body.dataset.reduce=String(reduced());if(reduced())motion.finishImmediately();invalidate();});
media.addEventListener('change',()=>{if(reduced())motion.finishImmediately();invalidate();});
$('in').addEventListener('click',()=>zoom(1.45));$('out').addEventListener('click',()=>zoom(1/1.45));$('fit').addEventListener('click',fit);
$('details-fallback').addEventListener('click',()=>{forceDetail=!forceDetail;forceActions=false;invalidate();});
$('action-fallback').addEventListener('click',()=>{forceActions=!forceActions;forceDetail=false;invalidate();});
const local=e=>{const r=stage.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
stage.addEventListener('wheel',e=>{if(e.target.closest('form,.lab-detail,.lab-actions,.lab-zoom'))return;e.preventDefault();zoom(Math.exp(-e.deltaY*.002),local(e));},{passive:false});
stage.addEventListener('pointerdown',e=>{
  if(e.target.closest('button,form,.lab-detail,.lab-actions'))return;
  motion.cancel();pointers.set(e.pointerId,local(e));stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;
  const previous=[...pointers.values()],next=local(e);pointers.set(e.pointerId,next);
  const current=[...pointers.values()];
  if(previous.length===2){
    const mid=a=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2});
    const dist=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
    camera.gesture(mid(previous),mid(current),dist(current)/Math.max(1,dist(previous)));
  }else if(previous.length===1)camera.pan(next.x-previous[0].x,next.y-previous[0].y);
  invalidate();
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(event,e=>pointers.delete(e.pointerId));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(editState){if(leaveEdit())invalidate();}else if(forceDetail||forceActions){forceDetail=false;forceActions=false;invalidate();}else select(null);}
  if(e.target.matches('input,select,textarea'))return;
  if(e.key==='+'||e.key==='=')zoom(1.45);
  if(e.key==='-')zoom(1/1.45);
});
new ResizeObserver(()=>{
  const size=dimensions();
  if(lastSize){motion.cancel();camera.pan((size.width-lastSize.width)/2,(size.height-lastSize.height)/2);}
  lastSize=size;invalidate();
}).observe(stage);
reset();
