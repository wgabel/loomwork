import {createDemo} from './infrastructure/demo.js';
import {Workspace} from './application/workspace.js';
import {project,ease} from './canvas/projections.js';
import {SceneMorph} from './canvas/morph.js';
import {Organization} from './domain/organization.js';
import {OrganizationClient} from './application/organization-client.js';
import {SpatialIndex} from './canvas/spatial.js';
import {Camera} from './canvas/camera.js';
import {CanvasRenderer,visibleNode} from './canvas/renderer.js';
import {bindCanvas} from './canvas/interaction.js';

const byId=id=>document.getElementById(id);
const canvas=byId('canvas'), camera=new Camera(),renderer=new CanvasRenderer(canvas);
let workspace,scene,index,frame=0,width=1,height=1,transition=0,revision=null,loading=0;
const client=new OrganizationClient();
const view=()=>byId('view').value;
function cancelTransition(){if(transition){cancelAnimationFrame(transition);transition=0;}canvas.dataset.transition='idle';}
function drawNow(){
  if(!scene)return;
  renderer.draw(scene,index,camera,workspace.selectedId);
  byId('zoom').textContent=Math.round(camera.scale*1000)/10+'%';
}
function setScene(next){scene=next;index=new SpatialIndex(scene.nodes);}
function fitCamera(target,forView) {
  const c=new Camera();
  if(forView==='folder'){
    c.scale=Math.min(1,Math.max(0.35,(width-24)/570));
    c.x=12;c.y=48;
    const selected=target.byId.get(workspace.selectedId);
    if(selected&&selected.y*c.scale>height-80)c.y=height/2-selected.y*c.scale;
  } else c.fit(target.bounds,width,height);
  return c;
}
function changeView(){
  if(!scene)return;
  cancelTransition();
  const from=scene,to=project(workspace,view()),start={x:camera.x,y:camera.y,scale:camera.scale},target=fitCamera(to,view());
  const morph=new SceneMorph(from,to);
  const started=performance.now();
  const intervals=[],cpu=[];let previous=null;
  canvas.dataset.transition='running';
  if(frame){cancelAnimationFrame(frame);frame=0;}
  const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:450;
  const animate=now=>{
    const progress=duration===0?1:Math.min(1,(now-started)/duration),t=ease(progress);
    const tick=performance.now();
    if(previous!==null)intervals.push(now-previous);previous=now;
    if(progress===1)setScene(to);
    else {scene=morph.sample(t);index=morph.index;}
    camera.x=start.x+(target.x-start.x)*t;camera.y=start.y+(target.y-start.y)*t;
    camera.scale=Math.exp(Math.log(start.scale)+(Math.log(target.scale)-Math.log(start.scale))*t);
    drawNow();cpu.push(performance.now()-tick);
    if(progress<1)transition=requestAnimationFrame(animate);
    else {
      transition=0;updatePanels();canvas.dataset.transition='idle';
      const p95=values=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]:null;
      canvas.dispatchEvent(new CustomEvent('loomwork:transition',{detail:{view:view(),nodes:to.nodes.length,frames:cpu.length,elapsedMs:performance.now()-started,p95FrameMs:p95(intervals),p95CpuMs:p95(cpu),dpr:window.devicePixelRatio}}));
    }
  };
  transition=requestAnimationFrame(animate);
}
const button=(text,action,className='')=>{const el=document.createElement('button');el.type='button';el.textContent=text;el.className=className;el.addEventListener('click',action);return el;};
function invalidate() {
  if (frame||transition) return;
  frame=requestAnimationFrame(()=>{
    frame=0;if(!transition)drawNow();
  });
}
function fit() {if(!workspace)return;cancelTransition();setScene(project(workspace,view()));const c=fitCamera(scene,view());Object.assign(camera,c);invalidate();}
function rebuild({refit=true}={}) {
  cancelTransition();setScene(project(workspace,view()));
  if (refit) {Object.assign(camera,fitCamera(scene,view()));invalidate();} else invalidate();
  updatePanels();
}
function select(id) { if(workspace?.select(id)){updatePanels();invalidate();} }
function focus(id) { if(workspace?.focus(id)) rebuild(); }
function reveal(id) { if(workspace.reveal(id)) {rebuild(); const n=scene.byId.get(id);if(n&&id!==workspace.focusId){camera.center(n.x,n.y,width,height);invalidate();}} }
function toggle(id) { if(workspace.toggle(id)) rebuild(); }
function updatePanels() {
  const org=workspace.organization;
  const node=org.get(workspace.selectedId);
  byId('scope').textContent=org.get(workspace.focusId).name;
  byId('counts').textContent=scene.nodes.length.toLocaleString()+' visible / '+org.size.toLocaleString()+' total nodes';
  const crumbs=org.pathTo(workspace.focusId).map((item,i)=>{const b=button('› '+item.name,()=>focus(item.id),'nav-item'+(item.id===workspace.focusId?' current':''));b.style.paddingLeft=(8+i*12)+'px';return b;});
  byId('breadcrumbs').replaceChildren(...crumbs);
  const heading=document.createElement('h2');heading.textContent=node.name;
  const subtitle=document.createElement('p');subtitle.textContent=node.kind+' · '+org.childrenOf(node.id).length+' direct children';
  const actions=document.createElement('div');actions.className='actions';
  if(node.kind!=='person') actions.append(button('Focus',()=>focus(node.id)));
  if(org.childrenOf(node.id).length) actions.append(button(workspace.isCollapsed(node.id)?'Expand':'Collapse',()=>toggle(node.id)));
  const children=document.createElement('div');children.className='children';
  for(const id of org.childrenOf(node.id).slice(0,100)) children.append(button(org.get(id).name,()=>scene.byId.has(id)?select(id):reveal(id),'nav-item'));
  if(org.childrenOf(node.id).length>100){const p=document.createElement('p');p.textContent='Use search for remaining children.';children.append(p);}
  byId('details').replaceChildren(heading,subtitle,actions,children);
}
function updateSearch() {
  if(!workspace)return;
  const matches=workspace.search(byId('search').value);
  const items=matches.map(node=>{
    const b=button(node.name,()=>{reveal(node.id);byId('search').value='';updateSearch();},'result');
    const small=document.createElement('small');small.textContent=node.kind+' · '+workspace.organization.pathTo(node.id).slice(0,-1).map(n=>n.name).join(' / ');b.append(small);return b;
  });
  if(!items.length&&byId('search').value.trim()){const message=document.createElement('p');message.className='muted';message.textContent='No matches';items.push(message);}
  byId('results').replaceChildren(...items);
}
async function loadDemo() {
  const token=++loading,mode=byId('dataset').value;
  revision=null;
  let org;
  if(mode==='shared'){
    try {
      const snapshot=await client.snapshot();
      if(token!==loading)return;
      org=new Organization(snapshot.records);revision=snapshot.revision;
      byId('connection').textContent='Local workspace · synced with CLI';
    } catch {
      if(token!==loading)return;
      byId('dataset').value='small';
      byId('connection').textContent='Local API unavailable; showing read-only demo.';
      org=createDemo();
    }
  } else {
    org=mode==='large'?createDemo(16,16,40):createDemo();
    byId('connection').textContent='Read-only synthetic demo';
  }
  if(token!==loading)return;
  workspace=new Workspace(org);
  byId('search').value='';updateSearch();rebuild();
}
async function refreshShared(){
  if(byId('dataset').value!=='shared'||revision===null||transition)return;
  const token=loading;
  try {
    const snapshot=await client.snapshot();
    if(token!==loading||byId('dataset').value!=='shared'||snapshot.revision<=revision||transition)return;
    workspace.replaceOrganization(new Organization(snapshot.records));revision=snapshot.revision;
    updateSearch();rebuild({refit:false});
    byId('connection').textContent='Local workspace · synced with CLI';
  }catch{byId('connection').textContent='Local API disconnected';}
}
setInterval(refreshShared,2500);
function hit(point) {
  const p=camera.screenToWorld(point.x,point.y);
  if(transition||!index)return null;
  if(view()==='folder'){
    const n=scene.nodes[Math.round((p.y-24)/36)];
    return n&&Math.abs(n.y-p.y)<=18&&p.x>=0&&p.x<=570?n:null;
  }
  return index.hit(p.x,p.y,3/camera.scale,n=>visibleNode(n,camera.scale));
}
bindCanvas(canvas,{camera,invalidate,pick:p=>{const n=hit(p);if(n)select(n.id);},focus:p=>{const n=hit(p);if(n)focus(n.id);}});
byId('dataset').addEventListener('change',loadDemo);
byId('view').addEventListener('change',changeView);
byId('search').addEventListener('input',updateSearch);
byId('root').addEventListener('click',()=>{if(workspace)focus(workspace.organization.rootId);});
byId('expand-all').addEventListener('click',()=>{if(workspace){workspace.expandAll();rebuild();}});
byId('collapse-all').addEventListener('click',()=>{if(workspace){workspace.collapseTeams();rebuild();}});
byId('fit').addEventListener('click',fit);
byId('zoom-in').addEventListener('click',()=>{camera.zoomAt(width/2,height/2,1.3);invalidate();});
byId('zoom-out').addEventListener('click',()=>{camera.zoomAt(width/2,height/2,1/1.3);invalidate();});
const resize=()=>{
  const rect=canvas.getBoundingClientRect();
  const first=width===1&&height===1;
  const center=camera.screenToWorld(width/2,height/2);
  width=Math.max(1,rect.width);height=Math.max(1,rect.height);
  renderer.resize(width,height,window.devicePixelRatio);
  if(scene){if(first)fit();else{camera.center(center.x,center.y,width,height);invalidate();}}
};
new ResizeObserver(resize).observe(canvas);
resize();loadDemo();
