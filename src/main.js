import {createDemo,createPartnerDemo} from './infrastructure/demo.js';
import {Workspace} from './application/workspace.js';
import {project,ease} from './canvas/projections.js';
import {SceneMorph} from './canvas/morph.js';
import {Organization} from './domain/organization.js';
import {OrganizationClient} from './application/organization-client.js';
import {BrowserWorkspace} from './infrastructure/browser-workspace.js';
import {SpatialIndex} from './canvas/spatial.js';
import {Camera} from './canvas/camera.js';
import {CanvasRenderer,visibleNode} from './canvas/renderer.js';
import {bindCanvas} from './canvas/interaction.js';
import {describeEntity} from './application/entity-inspector.js';
import {Inspector} from './presentation/inspector.js';
import {ContextToolbar} from './presentation/context-toolbar.js';
import {button} from './presentation/dom.js';
import {WorkspacePanels} from './presentation/panels.js';
import {readCanvasTheme} from './presentation/theme.js';
import {pickScene} from './canvas/picking.js';
import {AtlasController} from './presentation/atlas-controller.js';
import {organizationColor} from './presentation/entity-colors.js';
import {CameraMotion,FOCUS_DURATION} from './canvas/camera-motion.js';
import {organizationFocusCamera} from './canvas/organization-focus.js';
import {BranchDrag,placementFor} from './canvas/manual-layout.js';
import {loadLayout,saveLayout} from './infrastructure/layout-storage.js';

const byId=id=>document.getElementById(id);
const canvas=byId('canvas'), camera=new Camera(),renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
let workspace,scene,index,frame=0,width=1,height=1,transition=0,revision=null,loading=0;
let transitionTarget=null,manualCamera=false;
let dragBinding=null,activeDrag=null,contextSelected=false;
function cancelLayoutDrag(){dragBinding?.cancelDrag();}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.addEventListener('change',()=>invalidate());
const labelsAnimating=()=>byId('atlas-stage').dataset.layer==='companies'&&renderer.labelsAnimating;
const cameraMotion=new CameraMotion(camera,state=>{canvas.dataset.cameraTransition=state;});canvas.dataset.cameraTransition='idle';
const staticHosting=document.documentElement.dataset.hosting==='static';
const client=staticHosting?new BrowserWorkspace(localStorage):new OrganizationClient();
const connectionLabel=staticHosting?'Browser-local demo · not shared with CLI':'Local workspace · synced with CLI';
if(staticHosting)byId('dataset').querySelector('[value="shared"]').textContent='Editable browser demo';
const view=()=>byId('view').value;
let activeDataset=byId('dataset').value;
const panels=new WorkspacePanels({navigation:{panel:byId('navigation-panel'),toggle:byId('toggle-navigation'),close:byId('close-navigation')},inspector:{panel:byId('inspector-panel'),toggle:byId('toggle-inspector'),close:byId('close-inspector')}});
const companySurface=canvas.closest('.atlas-surface');
const toolbarExclusions=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, [data-surface=companies] .canvas-controls, #relationship-legend, #navigation-panel, #inspector-panel')];
const contextToolbar=new ContextToolbar(companySurface,{
  activate:contextAction,fallback:()=>byId('toggle-inspector').focus(),invalidate
});
function contextAction(action,id){
  if(byId('atlas-stage').dataset.layer!=='companies'||workspace?.selectedId!==id)return;
  if(action==='focus'){focus(id);return;}
  panels.open('inspector',{focus:true});
  const details=byId('details');
  const target=action==='edit'?details.querySelector('input[name="entity-name"]:not(:disabled)'):
    action==='add'?details.querySelector('input[name="child-name"]:not(:disabled),input[name="external-name"]:not(:disabled)'):
      details.querySelector('.inspector-actions h3');
  if(target){if(action==='more')target.tabIndex=-1;target.focus();}
}
// Read shell exclusions once per frame in canvas CSS coordinates. The
// renderer remains independent of DOM geometry and the contextual toolbar.
function canvasExclusions(){
  if(byId('atlas-stage').dataset.layer!=='companies')return null;
  const rect=canvas.getBoundingClientRect();
  if(Math.abs(rect.width-width)>1||Math.abs(rect.height-height)>1)return null;
  const reserved=[];
  for(const control of toolbarExclusions){
    if(control.hidden)continue;
    const r=control.getBoundingClientRect();
    if(r.width&&r.height&&r.right>rect.left&&r.left<rect.right&&r.bottom>rect.top&&r.top<rect.bottom)
      reserved.push({left:r.left-rect.left,top:r.top-rect.top,right:r.right-rect.left,bottom:r.bottom-rect.top});
  }
  return reserved;
}
function resolveContextToolbar(anchor,labels,reserved){
  if(!contextSelected||activeDrag||!anchor||reserved===null)return null;
  // An occluded entity is not a useful toolbar anchor; the header remains a fallback.
  if(reserved.some(r=>r.left<=anchor.left&&r.right>=anchor.right&&r.top<=anchor.top&&r.bottom>=anchor.bottom))return null;
  return contextToolbar.position(anchor,{left:0,top:0,right:width,bottom:height},reserved,labels);
}
const overlayObserver=new MutationObserver(invalidate);
for(const id of ['inspector-panel','navigation-panel'])overlayObserver.observe(byId(id),{attributes:true,attributeFilter:['hidden']});
companySurface.addEventListener('transitionend',event=>{if(event.target===companySurface)invalidate();});
const atlas=new AtlasController({root:byId('atlas-stage'),getWorkspace:()=>workspace,onSelection:()=>panels.revealSelection(),canChangeLayer,onReturn:()=>{invalidate();},onLayerChange:()=>{cancelLayoutDrag();contextToolbar.hide();renderer.resetLabels();},navigateOrganization,execute:executeCommand,getEditState:()=>({revision,writable:revision!==null&&byId('dataset').value==='shared'})});
function cancelTransition(){cancelLayoutDrag();cameraMotion.cancel();if(transition){cancelAnimationFrame(transition);transition=0;}transitionTarget=null;canvas.dataset.transition='idle';}
function beginManipulation(){cameraMotion.cancel();if(transition)manualCamera=true;}
function zoomToSelection(id){
  const targetScene=transitionTarget??scene,node=targetScene?.byId.get(id);if(!node)return;
  if(transition)manualCamera=true;
  const target=organizationFocusCamera(targetScene,node,width,height,camera);
  cameraMotion.start(target,performance.now(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:FOCUS_DURATION);invalidate();
}
function drawNow(now=performance.now()){
  if(!scene)return;
  cameraMotion.advance(now);
  const reserved=canvasExclusions();
  let toolbarPosition=null;
  renderer.draw(scene,index,camera,workspace.selectedId,{
    showWork:byId('show-work').checked,reserved:reserved??[],now,reducedMotion:reducedMotion.matches,
    resolveOverlay:(anchor,labels)=>toolbarPosition=resolveContextToolbar(anchor,labels,reserved)
  });
  byId('zoom').textContent=Math.round(camera.scale*1000)/10+'%';
  contextToolbar.present(toolbarPosition);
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
function animateProjection(reason,anchorId=null){
  if(!scene)return;
  cancelTransition();
  const from=scene,to=project(workspace,view()),start={x:camera.x,y:camera.y,scale:camera.scale},target=fitCamera(to,view());
  // Keep the toggled folder row anchored on screen instead of scrolling to the top.
  if(reason==='branch'&&view()==='folder'&&from.byId.has(anchorId)&&to.byId.has(anchorId)){
    target.scale=start.scale;target.x=start.x;
    target.y=start.y+(from.byId.get(anchorId).y-to.byId.get(anchorId).y)*start.scale;
  }
  const morph=new SceneMorph(from,to);
  transitionTarget=to;manualCamera=false;
  const started=performance.now();
  const intervals=[],cpu=[];let previous=null;
  canvas.dataset.transition='running';
  updatePanels(to);
  if(frame){cancelAnimationFrame(frame);frame=0;}
  const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:450;
  const animate=now=>{
    const progress=duration===0?1:Math.min(1,(now-started)/duration),t=ease(progress);
    const tick=performance.now();
    if(previous!==null)intervals.push(now-previous);previous=now;
    if(progress===1)setScene(to);
    else {scene=morph.sample(t);index=morph.index;}
    if(!manualCamera){
      camera.x=start.x+(target.x-start.x)*t;camera.y=start.y+(target.y-start.y)*t;
      camera.scale=Math.exp(Math.log(start.scale)+(Math.log(target.scale)-Math.log(start.scale))*t);
    }
    drawNow(now);cpu.push(performance.now()-tick);
    if(progress<1)transition=requestAnimationFrame(animate);
    else {
      transition=0;transitionTarget=null;updatePanels();canvas.dataset.transition='idle';
      if(cameraMotion.active||labelsAnimating())invalidate();
      const p95=values=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]:null;
      canvas.dispatchEvent(new CustomEvent('loomwork:transition',{detail:{reason,view:view(),nodes:to.nodes.length,frames:cpu.length,elapsedMs:performance.now()-started,p95FrameMs:p95(intervals),p95CpuMs:p95(cpu),dpr:window.devicePixelRatio}}));
    }
  };
  transition=requestAnimationFrame(animate);
}
const inspector=new Inspector(byId('details'),{
  execute:executeCommand,focus,toggle,
  collapsed:id=>workspace.isCollapsed(id),
  name:id=>workspace.organization.get(id).name,
  select:id=>scene.byId.has(id)?select(id):reveal(id),
  refresh:()=>{updatePanels();refreshShared();},layout:layoutAction
});
function canChangeLayer(){
  // A company editor may have a draft even when the panel is closed.
  // Never let another layer's revision silently replace it.
  if(byId('atlas-stage').dataset.layer!=='companies'||!inspector.busy)return true;
  if(!inspector.canLeave())return false;
  inspector.reset();updatePanels();
  return true;
}
function layoutEnabled(id){
  return Boolean(workspace&&view()==='radial'&&!transition&&scene?.byId.has(id)&&(workspace.isOverview||id!==workspace.focusId));
}
function persistLayout(){
  const ok=saveLayout(localStorage,activeDataset,workspace.layout);
  if(!ok)inspector.announce('Layout could not be saved in this browser.','error');
  return ok;
}
function layoutAction(action,id,dx=0,dy=0,single=false){
  if(!workspace)return;
  cancelLayoutDrag();
  if(action==='reset-all'){workspace.layout.clear();}
  else if(action==='reset-branch'){workspace.layout.resetBranch(workspace.organization,id);}
  else if(action==='unpin'){workspace.layout.remove(id);}
  else{
    if(!layoutEnabled(id))return;
    if(action==='pin')workspace.layout.set(placementFor(scene,workspace.organization,scene.byId.get(id)));
    else if(action==='nudge'){
      const drag=new BranchDrag(scene,workspace.organization,id,single);
      drag.preview(dx/camera.scale,dy/camera.scale);workspace.layout.set(drag.finish());
    }
  }
  rebuild({refit:false});persistLayout();
}
function beginLayoutDrag(candidate){
  if(!layoutEnabled(candidate.id))return null;
  const drag=new BranchDrag(scene,workspace.organization,candidate.id,candidate.single);
  activeDrag=drag;index=drag.index;
  const restore=()=>{drag.cancel();activeDrag=null;index=new SpatialIndex(scene.nodes);invalidate();};
  return {
    move:(dx,dy)=>drag.preview(dx,dy),
    cancel:restore,
    finish:()=>{
      if(Math.hypot(drag.dx,drag.dy)*camera.scale<4){restore();return;}
      const placement=drag.finish();activeDrag=null;workspace.layout.set(placement);
      rebuild({refit:false});persistLayout();
    }
  };
}
function canChangeSelection(id){return !workspace||id===workspace.selectedId||inspector.canLeave();}
function navigateOrganization(id){
  if(!workspace)return false;
  if(id===null){if(!canChangeSelection(workspace.organization.rootId))return false;workspace.overview();contextSelected=false;contextToolbar.hide();panels.revealSelection();animateProjection('overview');return true;}
  if(workspace.organization.get(id)?.kind==='person')return reveal(id);
  return focus(id);
}
async function executeCommand(command,expectedRevision){
  if(byId('dataset').value!=='shared'||revision===null)throw new Error('Choose Local workspace to edit');
  const token=loading,selected=workspace.selectedId;
  const snapshot=await client.execute(command,expectedRevision);
  if(token!==loading||byId('dataset').value!=='shared')return;
  if(snapshot.revision<revision)return;
  workspace.replaceOrganization(new Organization(snapshot.records,snapshot.relationships??[],snapshot.work??{}));revision=snapshot.revision;
  if(command.type==='add'&&workspace.selectedId===selected&&selected===command.parentId){
    if(workspace.isCollapsed(selected))workspace.toggle(selected);
    workspace.select(command.id);
  }
  if(command.type==='add'&&command.kind==='company'){workspace.overview();workspace.select(command.id);updateSearch();animateProjection('organization-added');}
  else {updateSearch();rebuild({refit:false});}
  inspector.announce('Changes saved','success');
}
function invalidate() {
  if (frame||transition) return;
  frame=requestAnimationFrame(now=>{
    frame=0;if(!transition){drawNow(now);if(cameraMotion.active||labelsAnimating())invalidate();}
  });
}
function fit() {if(!workspace)return;cancelTransition();setScene(project(workspace,view()));const c=fitCamera(scene,view());Object.assign(camera,c);invalidate();}
function rebuild({refit=true}={}) {
  cancelTransition();setScene(project(workspace,view()));
  if (refit) {Object.assign(camera,fitCamera(scene,view()));invalidate();} else invalidate();
  updatePanels();
}
function select(id) { if(!canChangeSelection(id))return false;if(workspace?.select(id)){contextSelected=true;panels.revealSelection();updatePanels();zoomToSelection(id);invalidate();return true;}return false; }
function focus(id) { if(!canChangeSelection(id))return false;if(workspace?.focus(id)){contextSelected=true;panels.revealSelection();rebuild();return true;}return false; }
function reveal(id) { if(!canChangeSelection(id))return false;if(workspace?.reveal(id)) {contextSelected=true;panels.revealSelection();rebuild(); const n=scene.byId.get(id);if(n&&id!==workspace.focusId){camera.center(n.x,n.y,width,height);invalidate();}return true;}return false; }
function toggle(id) { if(workspace.toggle(id))animateProjection('branch',id); }
function updatePanels(targetScene=scene) {
  const org=workspace.organization;
  const node=org.get(workspace.selectedId);
  byId('scope').textContent=workspace.isOverview&&org.rootIds.length>1?'Workspace overview':org.get(workspace.focusId).name;
  byId('relationship-legend').hidden=!workspace.isOverview||org.rootIds.length===1;
  const companies=org.rootIds.map(id=>button(org.get(id).name+(id===org.rootId?' · internal':' · '+org.get(id).organizationType),()=>{if(scene.byId.has(id))select(id);else reveal(id);},'nav-item'));
  byId('companies').replaceChildren(...companies);
  byId('counts').textContent=targetScene.nodes.length.toLocaleString()+' visible / '+org.size.toLocaleString()+' total nodes';
  const model=describeEntity(org,node.id),writable=revision!==null&&byId('dataset').value==='shared';
  contextToolbar.setEntity(model,writable);
  inspector.render(model,{writable,revision,color:organizationColor(org,node.id),layout:{enabled:layoutEnabled(node.id),pinned:Boolean(workspace.layout.get(node.id,node.parentId)),radial:view()==='radial'}});
  atlas.update();
}
function updateSearch() {
  if(!workspace)return;
  const matches=workspace.search(byId('search').value);
  const items=matches.map(node=>{
    const b=button(node.name,()=>{if(reveal(node.id)){byId('search').value='';updateSearch();}},'result');
    const small=document.createElement('small');small.textContent=node.kind+' · '+workspace.organization.pathTo(node.id).slice(0,-1).map(n=>n.name).join(' / ');b.append(small);return b;
  });
  if(!items.length&&byId('search').value.trim()){const message=document.createElement('p');message.className='muted';message.textContent='No matches';items.push(message);}
  byId('results').replaceChildren(...items);
}
async function loadDemo() {
  renderer.resetLabels();
  cancelLayoutDrag();
  const token=++loading,mode=byId('dataset').value;
  contextSelected=false;contextToolbar.hide();panels.close('inspector');inspector.reset();revision=null;
  let org;
  if(mode==='shared'){
    try {
      const snapshot=await client.snapshot();
      if(token!==loading)return;
      org=new Organization(snapshot.records,snapshot.relationships??[],snapshot.work??{});revision=snapshot.revision;
      byId('connection').textContent=connectionLabel;
    } catch(error) {
      if(token!==loading)return;
      console.error('Workspace initialization failed:',error);
      byId('dataset').value='small';
      byId('connection').textContent='Workspace unavailable: '+error.message+'; showing read-only demo.';
      org=createDemo();
    }
  } else {
    org=mode==='large'?createDemo(16,16,40):mode==='partners'?createPartnerDemo():createDemo();
    byId('connection').textContent='Read-only synthetic demo';
  }
  if(token!==loading)return;
  activeDataset=byId('dataset').value;
  workspace=new Workspace(org,loadLayout(localStorage,activeDataset));atlas.reset();
  byId('search').value='';updateSearch();rebuild();
}
async function refreshShared(){
  if(byId('dataset').value!=='shared'||revision===null||transition||activeDrag||cameraMotion.active||inspector.busy||atlas.busy)return;
  const token=loading;
  try {
    const snapshot=await client.snapshot();
    if(token!==loading||byId('dataset').value!=='shared'||snapshot.revision<=revision||transition||activeDrag||cameraMotion.active||inspector.busy||atlas.busy)return;
    workspace.replaceOrganization(new Organization(snapshot.records,snapshot.relationships??[],snapshot.work??{}));revision=snapshot.revision;
    updateSearch();rebuild({refit:false});
    byId('connection').textContent=connectionLabel;
  }catch{byId('connection').textContent='Local API disconnected';}
}
if(!staticHosting)setInterval(refreshShared,2500);
else window.addEventListener('storage',e=>{if(e.key==='loomwork:demo:v1')refreshShared();});
function hit(point,options={}){
  return pickScene(scene,index,camera,point,{...options,target:transitionTarget,eligible:n=>(scene.table??0)>=.95||visibleNode(n,camera.scale)});
}
dragBinding=bindCanvas(canvas,{camera,invalidate,beginManipulation,
  dragCandidate:(p,options)=>{const n=hit(p,options);return n&&layoutEnabled(n.id)?{id:n.id,single:options.single}:null;},
  beginNodeDrag:beginLayoutDrag,
  pick:(p,options)=>{const n=hit(p,options);if(n)select(n.id);},focus:p=>{const n=hit(p);if(n)focus(n.id);}});
byId('reset-layout').addEventListener('click',()=>{byId('workspace-menu').open=false;if(workspace&&window.confirm('Restore automatic placement for every organization in this workspace?'))layoutAction('reset-all');});
byId('dataset').addEventListener('change',()=>{
  if(!inspector.canLeave()||!atlas.canLeave()){byId('dataset').value=activeDataset;return;}
  byId('workspace-menu').open=false;loadDemo();
});
byId('view').addEventListener('change',()=>{byId('workspace-menu').open=false;animateProjection('view');});
byId('show-work').addEventListener('change',invalidate);
byId('search').addEventListener('input',updateSearch);
byId('expand-all').addEventListener('click',()=>{byId('workspace-menu').open=false;if(workspace){workspace.expandAll();animateProjection('expand-all');}});
byId('collapse-all').addEventListener('click',()=>{byId('workspace-menu').open=false;if(workspace){workspace.collapseTeams();animateProjection('collapse-all');}});
byId('fit').addEventListener('click',fit);
byId('zoom-in').addEventListener('click',()=>{cancelLayoutDrag();beginManipulation();camera.zoomAt(width/2,height/2,1.3);invalidate();});
byId('zoom-out').addEventListener('click',()=>{cancelLayoutDrag();beginManipulation();camera.zoomAt(width/2,height/2,1/1.3);invalidate();});
const resize=()=>{
  const rect={width:canvas.clientWidth,height:canvas.clientHeight};
  const first=width===1&&height===1;
  const changed=rect.width!==width||rect.height!==height,retarget=changed&&cameraMotion.active;
  const center=camera.screenToWorld(width/2,height/2);
  width=Math.max(1,rect.width);height=Math.max(1,rect.height);
  renderer.resize(width,height,window.devicePixelRatio);
  if(scene){if(first)fit();else if(changed){cancelLayoutDrag();beginManipulation();camera.center(center.x,center.y,width,height);if(retarget)zoomToSelection(workspace.selectedId);invalidate();}else invalidate();}
};
new ResizeObserver(resize).observe(canvas);
resize();loadDemo();
