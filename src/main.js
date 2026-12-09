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
import {button,readCanvasExclusions} from './presentation/dom.js';
import {WorkspacePanels} from './presentation/panels.js';
import {readCanvasTheme} from './presentation/theme.js';
import {pickScene} from './canvas/picking.js';
import {AtlasController} from './presentation/atlas-controller.js';
import {organizationColor} from './presentation/entity-colors.js';
import {ViewportRuntime,FrameClock} from './canvas/viewport-runtime.js';
import {bindViewportControls} from './presentation/viewport-controls.js';
import {FolderTable} from './presentation/folder-table.js';
import {folderCamera} from './presentation/folder-geometry.js';
import {organizationFocusCamera} from './canvas/organization-focus.js';
import {BranchDrag,placementFor} from './canvas/manual-layout.js';
import {loadLayout,saveLayout} from './infrastructure/layout-storage.js';

const byId=id=>document.getElementById(id);
const canvas=byId('canvas'), camera=new Camera(),renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
let workspace,scene,index,width=1,height=1,transition=0,revision=null,loading=0;
let transitionTarget=null,manualCamera=false;
let dragBinding=null,activeDrag=null,contextSelected=false;
function cancelLayoutDrag(){dragBinding?.cancelDrag();}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.addEventListener('change',()=>invalidate());
const labelsAnimating=()=>byId('atlas-stage').dataset.layer==='companies'&&renderer.labelsAnimating;
const viewport=new ViewportRuntime(camera,{onState:state=>{canvas.dataset.cameraTransition=state;}}),cameraMotion=viewport.motion;
canvas.dataset.cameraTransition='idle';
const frameClock=new FrameClock(fn=>requestAnimationFrame(fn),id=>cancelAnimationFrame(id),now=>{
  if(transition||folder.visible)return false;
  drawNow(now);
  return cameraMotion.active||labelsAnimating();
});
const staticHosting=document.documentElement.dataset.hosting==='static';
const client=staticHosting?new BrowserWorkspace(localStorage):new OrganizationClient();
const connectionLabel=staticHosting?'Browser-local demo · not shared with CLI':'Local workspace · synced with CLI';
if(staticHosting)byId('dataset').querySelector('[value="shared"]').textContent='Editable browser demo';
const view=()=>byId('view').value;
let activeDataset=byId('dataset').value;
const panels=new WorkspacePanels({navigation:{panel:byId('navigation-panel'),toggle:byId('toggle-navigation'),close:byId('close-navigation')},inspector:{panel:byId('inspector-panel'),toggle:byId('toggle-inspector'),close:byId('close-inspector')}});
const companySurface=canvas.closest('.atlas-surface');
const folder=new FolderTable(byId('folder-table'),{
  select,toggle,openEditor:()=>contextAction('more',workspace.selectedId),
  densityChanged:()=>{if(workspace&&view()==='folder')rebuild({refit:false});}
});
let radialPose=null;
const pose=()=>({center:camera.screenToWorld(width/2,height/2),scale:camera.scale});
function restoreRadialPose(target){
  if(radialPose){target.scale=radialPose.scale;target.center(radialPose.center.x,radialPose.center.y,width,height);}
}
const makeScene=()=>project(workspace,view(),{rowHeight:folder.rowHeight});
function setFolderMode(enabled){
  const controls=byId('organization-canvas-controls');
  controls.hidden=enabled;
  byId('atlas-stage').dataset.organizationView=enabled?'folder':'radial';
  canvas.inert=enabled;canvas.tabIndex=enabled?-1:0;
  if(enabled)canvas.setAttribute('aria-hidden','true');else canvas.removeAttribute('aria-hidden');
  if(byId('atlas-stage').dataset.layer==='companies')document.querySelector('.skip-link').href=enabled?'#folder-grid':'#canvas';
}
function showFolder({reveal=false}={}){
  if(!scene||view()!=='folder'||scene.table!==1)return;
  folder.prepare(scene,workspace.selectedId,{reveal,showWork:byId('show-work').checked});
  const active=byId('atlas-stage').dataset.layer==='companies';
  if(active)contextToolbar.dock(byId('folder-actions'));
  setFolderMode(true);canvas.dataset.tableVisible='true';
  byId('relationship-legend').hidden=true;
  folder.show();
  if(active){if(contextSelected&&folder.selectedIndex>=0)contextToolbar.presentDocked();else contextToolbar.hide();}
}
function hideFolder(){
  const focused=folder.hide();
  if(byId('atlas-stage').dataset.layer==='companies'){contextToolbar.hide();contextToolbar.dock();}
  canvas.dataset.tableVisible='false';
  if(focused)canvas.focus({preventScroll:true});
  return focused;
}
const toolbarExclusions=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, [data-surface=companies] .canvas-controls, #relationship-legend, #navigation-panel, #inspector-panel')];
const contextToolbar=new ContextToolbar(companySurface,{
  activate:contextAction,fallback:()=>byId('toggle-inspector').focus(),invalidate:()=>{
    const layer=byId('atlas-stage').dataset.layer;
    if(layer==='companies')invalidate();else atlas.maps[layer]?.invalidate();
  }
});
function contextAction(action,id){
  if(byId('atlas-stage').dataset.layer!=='companies'){atlas.contextAction(action,id);return;}
  if(workspace?.selectedId!==id)return;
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
  return readCanvasExclusions(canvas,width,height,toolbarExclusions);
}
function resolveContextToolbar(anchor,labels,reserved){
  if(view()==='folder'||!contextSelected||activeDrag||!anchor||reserved===null)return null;
  // An occluded entity is not a useful toolbar anchor; the header remains a fallback.
  if(reserved.some(r=>r.left<=anchor.left&&r.right>=anchor.right&&r.top<=anchor.top&&r.bottom>=anchor.bottom))return null;
  return contextToolbar.position(anchor,{left:0,top:0,right:width,bottom:height},reserved,labels);
}
const overlayObserver=new MutationObserver(invalidate);
for(const id of ['inspector-panel','navigation-panel'])overlayObserver.observe(byId(id),{attributes:true,attributeFilter:['hidden']});
companySurface.addEventListener('transitionend',event=>{if(event.target===companySurface)invalidate();});
const atlas=new AtlasController({root:byId('atlas-stage'),getWorkspace:()=>workspace,onSelection:()=>panels.revealSelection(),canChangeLayer,onReturn:()=>{
  contextToolbar.mount(companySurface);
  if(workspace){const model=describeEntity(workspace.organization,workspace.selectedId);contextToolbar.setEntity(model,revision!==null&&byId('dataset').value==='shared');}
  if(folder.visible&&folder.scene)showFolder();else invalidate();
},onLayerChange:()=>{cancelLayoutDrag();contextToolbar.hide();renderer.resetLabels();},navigateOrganization,execute:executeCommand,toolbar:contextToolbar,openInspector:()=>panels.open('inspector',{focus:true}),getEditState:()=>({revision,writable:revision!==null&&byId('dataset').value==='shared'})});
function cancelTransition(){cancelLayoutDrag();cameraMotion.cancel();if(transition){cancelAnimationFrame(transition);transition=0;}transitionTarget=null;canvas.dataset.transition='idle';}
function beginManipulation(){cameraMotion.cancel();if(transition)manualCamera=true;}
function zoomToSelection(id){
  if(view()==='folder'){showFolder({reveal:true});return;}
  const targetScene=transitionTarget??scene,node=targetScene?.byId.get(id);if(!node)return;
  if(transition)manualCamera=true;
  const target=organizationFocusCamera(targetScene,node,width,height,camera);
  viewport.focus(target,performance.now(),reducedMotion.matches);invalidate();
}
function drawNow(now=performance.now()){
  if(!scene||folder.visible)return;
  cameraMotion.advance(now);
  const reserved=canvasExclusions();
  let toolbarPosition=null;
  renderer.draw(scene,index,camera,workspace.selectedId,{
    showWork:byId('show-work').checked,reserved:reserved??[],now,reducedMotion:reducedMotion.matches,
    resolveOverlay:(anchor,labels)=>toolbarPosition=resolveContextToolbar(anchor,labels,reserved)
  });
  byId('zoom').textContent=Math.round(camera.scale*1000)/10+'%';
  if(byId('atlas-stage').dataset.layer==='companies')contextToolbar.present(toolbarPosition);
}
function setScene(next){scene=next;index=new SpatialIndex(scene.nodes);}
function fitCamera(target,forView) {
  const c=new Camera();
  if(forView==='folder'){
    folder.prepare(target,workspace.selectedId,{reveal:!folder.scene||folder.selectedId!==workspace.selectedId,showWork:byId('show-work').checked});
    return folderCamera(folder.rowHeight,folder.scrollTop);
  }
  c.fit(target.bounds,width,height);return c;
}
function animateProjection(reason,anchorId=null){
  if(!scene)return;
  cancelTransition();
  // Native table expansion is immediate: scroll and row focus are preserved.
  if(folder.visible&&view()==='folder'&&reason!=='view'){
    if(reason==='overview')radialPose=null;
    setScene(makeScene());updatePanels();showFolder();return;
  }
  if(reason==='view'&&view()==='folder'&&(scene.table??0)===0)radialPose=pose();
  if(folder.visible){
    Object.assign(camera,folderCamera(folder.rowHeight,folder.scroll.scrollTop));
    setFolderMode(false);hideFolder();
  }
  setFolderMode(view()==='folder');
  const from=scene,to=makeScene(),start={x:camera.x,y:camera.y,scale:camera.scale},target=fitCamera(to,view());
  if(reason==='view'&&view()==='radial')restoreRadialPose(target);
  const morph=new SceneMorph(from,to);
  transitionTarget=to;manualCamera=false;
  const started=performance.now();
  const intervals=[],cpu=[];let previous=null;
  canvas.dataset.transition='running';
  updatePanels(to);
  frameClock.cancel();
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
      if(view()==='folder')showFolder();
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
  if(id===null){if(!canChangeSelection(workspace.organization.rootId))return false;if(view()==='folder')radialPose=null;workspace.overview();contextSelected=false;contextToolbar.hide();panels.revealSelection();animateProjection('overview');return true;}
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
function invalidate(){if(!transition&&!folder.visible)frameClock.invalidate();}
function fit(){if(!workspace||view()==='folder')return;cancelTransition();setScene(makeScene());viewport.fit(scene.bounds);invalidate();}
function rebuild({refit=true}={}) {
  cancelTransition();setScene(makeScene());
  if(view()==='folder'){updatePanels();showFolder({reveal:refit});return;}
  setFolderMode(false);if(folder.visible)hideFolder();
  if(refit)Object.assign(camera,fitCamera(scene,view()));
  updatePanels();invalidate();
}
function select(id) { if(!canChangeSelection(id))return false;if(workspace?.select(id)){contextSelected=true;panels.revealSelection();updatePanels();zoomToSelection(id);invalidate();return true;}return false; }
function focus(id) { if(!canChangeSelection(id))return false;if(workspace?.focus(id)){contextSelected=true;if(view()==='folder')radialPose=null;panels.revealSelection();rebuild();return true;}return false; }
function reveal(id) { if(!canChangeSelection(id))return false;if(workspace?.reveal(id)) {contextSelected=true;if(view()==='folder')radialPose=null;panels.revealSelection();rebuild(); const n=scene.byId.get(id);if(view()==='radial'&&n&&id!==workspace.focusId){camera.center(n.x,n.y,width,height);invalidate();}return true;}return false; }
function toggle(id) { if(workspace.toggle(id))animateProjection('branch',id); }
function updatePanels(targetScene=scene) {
  const org=workspace.organization;
  const node=org.get(workspace.selectedId);
  byId('scope').textContent=workspace.isOverview&&org.rootIds.length>1?'Workspace overview':org.get(workspace.focusId).name;
  byId('relationship-legend').hidden=view()==='folder'||!workspace.isOverview||org.rootIds.length===1;
  const companies=org.rootIds.map(id=>button(org.get(id).name+(id===org.rootId?' · internal':' · '+org.get(id).organizationType),()=>{if(scene.byId.has(id))select(id);else reveal(id);},'nav-item'));
  byId('companies').replaceChildren(...companies);
  byId('counts').textContent=targetScene.nodes.length.toLocaleString()+' visible / '+org.size.toLocaleString()+' total nodes';
  const model=describeEntity(org,node.id),writable=revision!==null&&byId('dataset').value==='shared';
  if(byId('atlas-stage').dataset.layer==='companies')contextToolbar.setEntity(model,writable);
  if(folder.visible&&view()==='folder'&&!transitionTarget)showFolder();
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
  folder.reset();radialPose=null;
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
dragBinding=bindCanvas(canvas,{camera,invalidate,beginManipulation,enabled:()=>byId('atlas-stage').dataset.layer==='companies'&&view()==='radial'&&!folder.visible,
  dragCandidate:(p,options)=>{const n=hit(p,options);return n&&layoutEnabled(n.id)?{id:n.id,single:options.single}:null;},
  beginNodeDrag:beginLayoutDrag,
  pick:(p,options)=>{const n=hit(p,options);if(n)select(n.id);},focus:p=>{const n=hit(p);if(n)focus(n.id);}});
byId('reset-layout').addEventListener('click',()=>{byId('workspace-menu').open=false;if(workspace&&window.confirm('Restore automatic placement for every organization in this workspace?'))layoutAction('reset-all');});
byId('dataset').addEventListener('change',()=>{
  if(!inspector.canLeave()||!atlas.canLeave()){byId('dataset').value=activeDataset;return;}
  byId('workspace-menu').open=false;loadDemo();
});
byId('view').addEventListener('change',()=>{
  const keyboardFocus=document.activeElement===byId('view');
  byId('workspace-menu').open=false;animateProjection('view');
  if(keyboardFocus)byId('workspace-menu').querySelector('summary').focus();
});
byId('show-work').addEventListener('change',()=>{if(folder.visible)showFolder();else invalidate();});
byId('search').addEventListener('input',updateSearch);
byId('expand-all').addEventListener('click',()=>{byId('workspace-menu').open=false;if(workspace){workspace.expandAll();animateProjection('expand-all');}});
byId('collapse-all').addEventListener('click',()=>{byId('workspace-menu').open=false;if(workspace){workspace.collapseTeams();animateProjection('collapse-all');}});
bindViewportControls(byId('organization-canvas-controls'),{fit,zoom:factor=>{
  if(view()==='folder')return;
  cancelLayoutDrag();beginManipulation();viewport.zoom(factor);invalidate();
}});
const resize=()=>{
  const rect={width:canvas.clientWidth,height:canvas.clientHeight};
  const first=width===1&&height===1;
  const changed=rect.width!==width||rect.height!==height,retarget=changed&&cameraMotion.active;
  if(changed){cancelLayoutDrag();if(transition)manualCamera=true;}
  viewport.resize(rect.width,rect.height,{preserve:view()==='radial'});
  width=viewport.width;height=viewport.height;
  renderer.resize(width,height,window.devicePixelRatio);
  if(scene){
    if(folder.visible){showFolder();return;}
    if(first)fit();else if(retarget)zoomToSelection(workspace.selectedId);
    invalidate();
  }
};
new ResizeObserver(resize).observe(canvas);
resize();loadDemo();
