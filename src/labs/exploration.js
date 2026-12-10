import {Camera} from '../canvas/camera.js';
import {CameraMotion} from '../canvas/camera-motion.js';
import {button,element,field} from '../presentation/dom.js';
import {detailLevel,composition,anchoredRect,fitSubject,RevealMotion,explorationSummaries} from './exploration-model.js';

const $=id=>document.getElementById(id);
const stage=$('lab-stage'),nodes=$('nodes'),edges=$('edges'),shell=$('shell'),detail=$('detail'),edit=$('edit');
const camera=new Camera(),motion=new CameraMotion(camera,()=>{},{bounded:true});
const reveal=new RevealMotion(),focusMotion=new RevealMotion(),ringMotion=new RevealMotion(),editMotion=new RevealMotion();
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
  {id:'api',name:'API',x:195,y:220,parent:'back',color:colors[0]},
  {id:'storage',name:'Storage',x:95,y:230,parent:'back',color:colors[0]},
  {id:'design',name:'Design',x:-230,y:-22,parent:'root',color:colors[1]},
  {id:'product',name:'Product',x:230,y:-22,parent:'root',color:colors[2]}
];
let records=[],selected=null,rendered=new Map(),lines=new Map(),levels=new Map(),frame=0,lastSize=null;
let menuOpen=false,focused=false,withRings=false,savedCamera=null,savedMenuOpen=false,pendingSelection,detailKey='',editState=null,serial=0;
let dataVersion=0,summary=[],afterEdit=null;
const pointers=new Map(),entries=new Map();
const get=id=>records.find(n=>n.id===id);
const children=id=>records.filter(n=>n.parent===id);
const descendants=id=>{let count=0;const queue=children(id);while(queue.length){const n=queue.pop();count++;queue.push(...children(n.id));}return count;};
const dimensions=()=>({width:stage.clientWidth,height:stage.clientHeight});
const pose=()=>({x:camera.x,y:camera.y,scale:camera.scale});
const visualRadius=scale=>Math.max(5,Math.min(100,16*scale));
const duration=ms=>reduced()?0:ms;
function invalidate(){if(!frame)frame=requestAnimationFrame(draw);}
function travel(target,ms=320){motion.start(target,performance.now(),duration(ms));invalidate();}
function animate(channel,target,ms){channel.start(target,performance.now(),duration(ms));invalidate();}
function layout(f=focusMotion.value){const {width,height}=dimensions();return composition(width,height,f);}
function fit(){
  if(focused) return;
  if(menuOpen&&!closeMenu())return;
  const {width,height}=dimensions();if(!width||!height)return;
  const target=new Camera();
  target.fit({minX:Math.min(...records.map(n=>n.x))-25,maxX:Math.max(...records.map(n=>n.x))+25,minY:Math.min(...records.map(n=>n.y))-25,maxY:Math.max(...records.map(n=>n.y))+25},width,height,Math.min(48,width/8,height/8));
  travel(target);
}
function accommodatedPose(n,target,focus=false,rings=false,center=false){
  const l=layout(focus?1:0),point=target.worldToScreen(n.x,n.y);
  const desired=focus?Math.max(target.scale,3.2):target.scale,extra=rings&&children(n.id).length?18:0;
  let p=fitSubject(point,l,visualRadius(desired)+extra,focus);
  const scale=Math.min(desired,Math.max(.25,(p.radius-extra)/16));
  const destination=center?{x:l.viewportWidth/2,y:l.viewportHeight/2}:point;
  p=fitSubject(destination,l,visualRadius(scale)+extra,focus);
  return {x:p.x-n.x*scale,y:p.y-n.y*scale,scale};
}
function zoom(factor,point=null){
  if(focused)return;
  const target=new Camera();Object.assign(target,camera);
  const {width,height}=dimensions(),n=get(selected);
  const p=point??(n?camera.worldToScreen(n.x,n.y):{x:width/2,y:height/2});
  target.zoomAt(p.x,p.y,factor);
  travel(menuOpen&&n?accommodatedPose(n,target):target);
}
function leaveEdit(){
  afterEdit=null;
  if(!editState)return true;
  if(editState.input&&editState.input.value!==editState.initial&&!confirm('Discard unsaved changes?'))return false;
  closeEdit();return true;
}
function closeEdit(next=null){
  if(!editState)return;
  editState=null;afterEdit=typeof next==='function'?next:null;
  edit.inert=true;animate(editMotion,0,180);detail.inert=false;detail.style.visibility='visible';
  detail.querySelector('.lab-action-list button')?.focus({preventScroll:true});
}
function openMenu(center=false){
  const n=get(selected);if(!n)return;
  menuOpen=true;detailKey='';animate(reveal,1,240);
  const target=new Camera();Object.assign(target,camera);
  if(center)target.scale=Math.max(camera.scale,1.3);
  travel(accommodatedPose(n,target,false,false,center),320);
}
function exitFocus({keepMenu=savedMenuOpen}={}){
  if(!focused)return true;
  if(!leaveEdit())return false;
  focused=false;withRings=false;
  animate(focusMotion,0,440);animate(ringMotion,0,440);
  const target=savedCamera;
  if(target)travel(target,440);
  if(!keepMenu){menuOpen=false;animate(reveal,0,220);}
  return true;
}
function closeMenu(){
  if(!leaveEdit())return false;
  if(focused)return exitFocus({keepMenu:false});
  menuOpen=false;animate(reveal,0,200);return true;
}
function enterFocus(){
  const n=get(selected);if(!n||focused||pendingSelection!==undefined||!leaveEdit())return;
  if($('variant').value==='quick')$('variant').value='focus';
  if(!savedCamera){savedCamera=pose();savedMenuOpen=menuOpen;}
  focused=true;withRings=$('variant').value==='rings';menuOpen=true;
  animate(reveal,1,440);animate(focusMotion,1,440);animate(ringMotion,withRings?1:0,440);
  const target=new Camera();Object.assign(target,camera);
  travel(accommodatedPose(n,target,true,withRings),440);
}
function focusToggle(){if(focused)exitFocus();else enterFocus();}
function beginSelection(id){
  selected=id;pendingSelection=undefined;detailKey='';
  if(id)openMenu(true);else invalidate();
}
function select(id){
  if(id===selected&&pendingSelection===undefined){if(id&&!menuOpen)openMenu();return;}
  if(!leaveEdit())return;
  if(reveal.value>0||menuOpen||focused){
    pendingSelection=id;closeMenu();invalidate();
  }else beginSelection(id);
}
function reset(){
  if(!leaveEdit())return;
  // Scenario change is a deliberate replacement of isolated example data.
  for(const m of [reveal,focusMotion,ringMotion,editMotion])m.start(0,performance.now(),0);
  focused=false;withRings=false;savedCamera=null;menuOpen=false;pendingSelection=undefined;
  records=base.map(n=>({...n}));
  const scenario=$('scenario').value;
  if(scenario==='long')records[1].name='Engineering and infrastructure coordination across all workspaces';
  if(scenario==='crowded'){
    for(let i=0;i<16;i++){
      const angle=i*Math.PI/8,r=84+(i%2)*35;
      records.push({id:'extra'+i,name:'Node '+(i+1),x:Math.cos(angle)*r,y:Math.sin(angle)*r,parent:'eng',color:colors[0]});
    }
  }
  selected=null;detailKey='';summary=[];dataVersion++;serial=0;levels.clear();entries.clear();
  rendered.clear();lines.clear();nodes.replaceChildren();edges.replaceChildren();
  rebuild();fit();
}
function circle(radius,color){
  const c=document.createElementNS(svgNS,'circle');
  c.setAttribute('cx','0');c.setAttribute('cy','0');c.setAttribute('r',radius);c.setAttribute('fill','none');c.setAttribute('stroke',color);return c;
}
function rebuild(){
  for(const n of records){
    if(rendered.has(n.id))continue;
    const control=button('',()=>select(n.id),'lab-node');
    control.dataset.id=n.id;
    const dot=element('span',undefined,'lab-dot'),label=element('span',n.name,'lab-label'),meta=element('span',undefined,'lab-meta');
    const ring=document.createElementNS(svgNS,'svg');ring.setAttribute('class','lab-ring');ring.setAttribute('aria-hidden','true');
    const track=circle(40,'#40516a');
    const orbit=document.createElementNS(svgNS,'g');
    ring.append(track,orbit);control.append(dot,ring,label,meta);nodes.append(control);
    rendered.set(n.id,{control,label,meta,ring,track,orbit});
    if(n.parent){const line=document.createElementNS(svgNS,'line');edges.append(line);lines.set(n.id,line);}
  }
  invalidate();
}
function editAction(kind){
  if(editState?.kind==='more'){closeEdit(()=>editAction(kind));return;}
  const n=get(selected);if(!n||!leaveEdit())return;
  const input=element('input');input.required=true;
  const initial=kind==='rename'?n.name:kind==='color'?n.color:'';
  input.value=initial;input.type=kind==='color'?'color':'text';input.maxLength=200;
  editState={kind,id:n.id,input,initial};
  const title=kind==='rename'?'Rename':kind==='color'?'Change color':'Add child';
  const save=button('Save',null,'primary');save.type='submit';
  const cancel=button('Cancel',leaveEdit);
  const controls=element('div',undefined,'buttons');controls.append(cancel,save);
  edit.replaceChildren(element('h2',title),field(kind==='color'?'Color':'Name',input),controls);
  edit.inert=false;edit.style.visibility='visible';detail.inert=true;animate(editMotion,1,180);
  input.focus({preventScroll:true});if(input.type==='text')input.select();
}
edit.addEventListener('submit',e=>{
  e.preventDefault();if(!editState?.input)return;
  const {kind,id,input}=editState,n=get(id),value=input.value.trim();if(!value||!n)return;
  if(kind==='rename')n.name=value;
  else if(kind==='color')n.color=value;
  else{
    // Fixture-only placement; production island solver untouched.
    let point=null;
    for(let ring=1;ring<=10&&!point;ring++)for(let i=0;i<12&&!point;i++){
      const a=i*Math.PI/6,dist=100*ring,x=n.x+Math.cos(a)*dist,y=n.y+Math.sin(a)*dist;
      if(records.every(other=>Math.hypot(x-other.x,y-other.y)>65))point={x,y};
    }
    if(!point)return;
    const childId='new'+(++serial);
    records.push({id:childId,name:value,parent:id,color:n.color,...point});
    const entry=new RevealMotion();entry.start(1,performance.now(),duration(320));entries.set(childId,entry);
    rebuild();
  }
  dataVersion++;detailKey='';closeEdit();invalidate();
});
function openMore(){
  const n=get(selected);if(!n||!leaveEdit())return;
  editState={kind:'more',id:n.id};
  const back=button('Back',leaveEdit,'quiet');
  const actions=element('div',undefined,'lab-related');
  actions.append(button('Change color',()=>editAction('color'),'quiet'));
  for(const child of children(n.id))actions.append(button(child.name,()=>select(child.id),'quiet'));
  edit.replaceChildren(back,actions);edit.inert=false;edit.style.visibility='visible';
  detail.inert=true;animate(editMotion,1,180);back.focus({preventScroll:true});
}
const branchColors=['#8eafff','#b5c5e1','#7084a6'];
/** Bound the visual legend, not the domain. The remaining branches stay
 * accessible in More, and their sizes are included in the aggregate. */
function groups(hierarchy){
  if(!hierarchy)return [];
  const branches=hierarchy.branches;
  return branches.length<=3?branches:[...branches.slice(0,2),
    {id:null,name:'Other branches ('+(branches.length-2)+')',size:branches.slice(2).reduce((sum,b)=>sum+b.size,0)}];
}
function content(n){
  const key=JSON.stringify([n.id,dataVersion]);
  if(key===detailKey)return;detailKey=key;
  summary=explorationSummaries({children:children(n.id).map(child=>({id:child.id,name:child.name,size:1+descendants(child.id)})),descendantCount:descendants(n.id)});
  const hierarchy=summary.find(s=>s.kind==='hierarchy');
  const extra=element('div',undefined,'lab-focus-extra');extra.id='focus-extra';
  if(hierarchy){
    const metrics=element('div',undefined,'lab-metrics');
    for(const [value,label] of [[hierarchy.direct,'Direct children'],[hierarchy.total,'Descendants']]){
      const cell=element('div',undefined,'lab-metric');
      cell.append(element('strong',String(value)),element('span',label,'muted'));metrics.append(cell);
    }
    const branches=element('div',undefined,'lab-branches');
    branches.setAttribute('aria-label','Descendants by direct branch, including the child itself');
    const strip=element('div',undefined,'lab-branch-strip');strip.setAttribute('aria-hidden','true');
    groups(hierarchy).forEach((group,i)=>{
      const segment=element('span');segment.style.flex=String(group.size);segment.style.background=branchColors[i];strip.append(segment);
      const row=button(undefined,()=>group.id?select(group.id):openMore(),'lab-branch-row quiet');
      const swatch=element('span',undefined,'lab-branch-swatch');swatch.style.background=branchColors[i];swatch.setAttribute('aria-hidden','true');
      row.append(swatch,element('span',group.name),element('strong',String(group.size)));
      row.setAttribute('aria-label',group.name+', '+group.size+' nodes'+(group.id?', explore branch':', view children'));
      branches.append(row);
    });
    extra.append(metrics,strip,branches);
  }
  const actionList=element('div',undefined,'lab-action-list');
  const explore=button('Explore',focusToggle,'quiet');explore.id='shell-focus';
  actionList.append(button('Rename',()=>editAction('rename')),button('Add child',()=>editAction('add')),explore,button('More',openMore));
  detail.replaceChildren(extra,actionList);
}
/** Keep focus information in the same shell and reveal its actual height and
 * opacity continuously. No replacement of content when crossing zoom thresholds. */
function revealContent(control,value,interactive){
  if(!control)return;
  control.style.maxHeight=(value*control.scrollHeight)+'px';
  control.style.opacity=String(value);
  control.style.visibility=value===0?'hidden':'visible';
  control.inert=!interactive;
}
function draw(now){
  frame=0;motion.advance(now);
  for(const m of [reveal,focusMotion,ringMotion,editMotion])m.advance(now);
  if(afterEdit&&!editMotion.active&&editMotion.value===0){const next=afterEdit;afterEdit=null;next();}
  if(!focused&&!focusMotion.active&&focusMotion.value===0&&!motion.active)savedCamera=null;
  if(pendingSelection!==undefined&&reveal.value===0&&!reveal.active&&!focusMotion.active&&!ringMotion.active){
    const next=pendingSelection;beginSelection(next);
  }
  const {width,height}=dimensions(),l=layout(),geometry=new Map();
  const focus=focusMotion.value,ringProgress=ringMotion.value;
  const selectedNode=get(selected);if(selectedNode&&reveal.value>0)content(selectedNode);
  const hierarchy=summary.find(s=>s.kind==='hierarchy');
  for(const n of records){
    const entry=entries.get(n.id);if(entry){entry.advance(now);if(!entry.active)entries.delete(n.id);}
    const ep=entry?.value??1,parent=get(n.parent);
    const wx=parent?parent.x+(n.x-parent.x)*ep:n.x,wy=parent?parent.y+(n.y-parent.y)*ep:n.y;
    const p=camera.worldToScreen(wx,wy),r=visualRadius(camera.scale)*Math.max(.15,ep);
    const active=n.id===selected,level=detailLevel(r,active,levels.get(n.id));levels.set(n.id,level);
    const {control,label,meta,ring,track,orbit}=rendered.get(n.id);
    const direct=children(n.id).length;
    const rp=active&&direct?ringProgress:0,ringSpace=rp*18;
    control.style.left=p.x+'px';control.style.top=p.y+'px';control.style.setProperty('--diameter',2*r+'px');control.style.setProperty('--identity',n.color);control.style.setProperty('--ring-space',ringSpace+'px');
    control.style.opacity=String(ep*(active?1:1-.48*focus));
    control.inert=focused&&!active;
    control.setAttribute('aria-pressed',String(active));control.setAttribute('aria-label',n.name);
    label.textContent=n.name;label.style.opacity=level===1&&!active&&n.parent!==null?'0':'1';
    meta.textContent='';meta.style.opacity='0';
    const rr=r+ringSpace,diameter=2*(rr+4);
    ring.style.width=diameter+'px';ring.style.height=diameter+'px';ring.setAttribute('viewBox',[-rr-4,-rr-4,diameter,diameter].join(' '));
    ring.style.opacity=String(rp);track.setAttribute('r',rr);
    if(rp>0&&hierarchy){
      // A partition of real branches, not a progress ring. Every segment
      // represents its share of descendants; the adjacent legend names it.
      const parts=groups(hierarchy),perimeter=2*Math.PI*rr;
      while(orbit.children.length>parts.length)orbit.lastChild.remove();
      while(orbit.children.length<parts.length)orbit.append(circle(rr,'none'));
      let offset=0;
      [...orbit.children].forEach((arc,i)=>{
        const span=perimeter*parts[i].size/hierarchy.total;
        arc.setAttribute('r',rr);arc.setAttribute('stroke',branchColors[i]);
        arc.setAttribute('stroke-dasharray',Math.max(0,span-3)+' '+(perimeter-Math.max(0,span-3)));
        arc.setAttribute('stroke-dashoffset',-offset);arc.setAttribute('transform','rotate(-90)');
        offset+=span;
      });
    }
    const extent=r+ringSpace;
    const anchor={x:p.x,y:p.y,halfWidth:Math.max(90,extent+5),halfHeight:extent+46};
    geometry.set(n.id,{p,anchor,level});
  }
  edges.style.opacity=String(1-.48*focus);
  for(const n of records){
    const line=lines.get(n.id),p=geometry.get(n.id)?.p,parent=geometry.get(n.parent)?.p;
    if(line&&p&&parent){line.setAttribute('x1',parent.x);line.setAttribute('y1',parent.y);line.setAttribute('x2',p.x);line.setAttribute('y2',p.y);}
  }
  const n=get(selected),g=geometry.get(selected);
  $('zoom').value=Math.round(camera.scale*100)+'%';
  const context=n?(get(n.parent)?.name?get(n.parent).name+' / ':'')+n.name:'Select a node';
  $('context').textContent=context;$('context').title=context;
  $('level').textContent=n?focused?'Focus':['','Overview','Context','Detail','Close-up'][g.level]:'';
  $('action-toggle').disabled=!n;$('action-toggle').textContent=menuOpen?'Close actions':'Actions';
  $('focus-toggle').disabled=!n;$('focus-toggle').textContent=focused?'Exit focus':'Enter focus';
  for(const id of ['in','out','fit'])$(id).disabled=focused;
  shell.inert=!menuOpen||reveal.value===0;
  if(n&&reveal.value>0){
    content(n);
    $('shell-focus').textContent=focused?'Exit exploration':'Explore';
    // The ring variant uses the canvas partition, not a duplicate bar.
    const strip=detail.querySelector('.lab-branch-strip');
    if(strip){strip.style.maxHeight=8*(1-ringProgress)+'px';strip.style.opacity=String(1-ringProgress);}
    revealContent($('focus-extra'),focus,focused);
    const box=anchoredRect(g.anchor,l),v=reveal.value;
    Object.assign(shell.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',visibility:'visible',
      clipPath:l.side==='right'?'inset(0 '+(100*(1-v))+'% 0 0)':'inset(0 0 '+(100*(1-v))+'% 0)',opacity:String(v)});
    shell.dataset.side=l.side;
    detail.style.opacity=String(1-editMotion.value);edit.style.opacity=String(editMotion.value);
    detail.inert=Boolean(editState);edit.inert=!editState;
    detail.style.visibility=editMotion.value===1?'hidden':'visible';edit.style.visibility=editMotion.value===0&&!editState?'hidden':'visible';
  }else shell.style.visibility='hidden';
  const active=motion.active||[reveal,focusMotion,ringMotion,editMotion].some(m=>m.active)||entries.size>0;
  stage.dataset.transition=active?'running':'idle';stage.dataset.mode=focused?withRings?'rings':'focus':menuOpen?'quick':'normal';
  stage.dataset.reveal=String(reveal.value);stage.dataset.focus=String(focus);
  if(active)invalidate();
}
$('scenario').addEventListener('change',reset);
$('variant').addEventListener('change',()=>{
  if(!focused)return;
  if($('variant').value==='quick'){exitFocus();return;}
  withRings=$('variant').value==='rings';animate(ringMotion,withRings?1:0,440);
  const n=get(selected),target=new Camera();Object.assign(target,camera);travel(accommodatedPose(n,target,true,withRings),440);
});
function motionPreference(){document.body.dataset.reduce=String(reduced());if(reduced()){motion.finishImmediately();for(const m of [reveal,focusMotion,ringMotion,editMotion,...entries.values()])m.finishImmediately();}invalidate();}
$('reduce').addEventListener('change',motionPreference);media.addEventListener('change',motionPreference);
$('in').addEventListener('click',()=>zoom(1.45));$('out').addEventListener('click',()=>zoom(1/1.45));$('fit').addEventListener('click',fit);
$('action-toggle').addEventListener('click',()=>{if(menuOpen)closeMenu();else openMenu();});
$('focus-toggle').addEventListener('click',focusToggle);
const local=e=>{const r=stage.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
stage.addEventListener('wheel',e=>{if(e.target.closest('.lab-shell,.lab-zoom'))return;e.preventDefault();zoom(Math.exp(-e.deltaY*.002),local(e));},{passive:false});
stage.addEventListener('pointerdown',e=>{
  if(focused||e.target.closest('button,.lab-shell,.lab-zoom'))return;
  if(menuOpen&&!closeMenu())return;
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
  if(e.key==='Escape'){if(editState)leaveEdit();else if(focused)exitFocus();else if(menuOpen)closeMenu();else select(null);e.preventDefault();}
  if(e.target.matches('input,select,textarea'))return;
  if(e.key==='+'||e.key==='=')zoom(1.45);if(e.key==='-')zoom(1/1.45);
});
new ResizeObserver(()=>{
  const size=dimensions();
  if(lastSize&&(size.width!==lastSize.width||size.height!==lastSize.height)){
    const dx=(size.width-lastSize.width)/2,dy=(size.height-lastSize.height)/2;
    if(savedCamera){savedCamera.x+=dx;savedCamera.y+=dy;}
    // During focus exit, resize must rebase the saved destination, not
    // replace it with an accommodated intermediate camera.
    if(!focused&&savedCamera)travel(savedCamera,440);
    else{
      const target=new Camera();Object.assign(target,camera);target.pan(dx,dy);
      const n=get(selected);travel(n&&menuOpen?accommodatedPose(n,target,focused,withRings):target);
    }
  }
  lastSize=size;invalidate();
}).observe(stage);
reset();
