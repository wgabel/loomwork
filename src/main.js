import {createDemo,createPartnerDemo,createWorkDemo} from './infrastructure/demo.js';
import {WorkspaceSession} from './application/workspace.js';
import {isSpatialProjection} from './canvas/projections.js';
import {ProjectionTransition} from './canvas/morph.js';
import {LayerCanvasMorph,screenScene} from './canvas/layer-canvas-morph.js';
import {ForceStructure} from './canvas/force-structure.js';
import {project} from './canvas/projections.js';
import {OrganizationClient} from './application/organization-client.js';
import {BrowserWorkspace} from './infrastructure/browser-workspace.js';
import {Camera} from './canvas/camera.js';
import {CanvasRenderer,visibleNode} from './canvas/renderer.js';
import {structureMarkerRadius,structureDisclosure} from './canvas/labels.js';
import {orbitMarks,hitOrbit} from './canvas/context-portals.js';
import {LayerPortals} from './presentation/layer-portals.js';
import {bindCanvas} from './canvas/interaction.js';
import {describeEntity} from './application/entity-inspector.js';
import {planDeletion} from './application/deletion.js';
import {Inspector} from './presentation/inspector.js';
import {explorationSummaries,hierarchyGroups} from './presentation/exploration-summaries.js';
import {ContextToolbar} from './presentation/context-toolbar.js';
import {CanvasContextMenu,canvasContextActions} from './presentation/canvas-context-menu.js';
import {DockedEditorPanel} from './presentation/docked-editor-panel.js';
import {accommodateContextCamera,contextCameraCorrection,contextViewportBounds} from './presentation/context-toolbar-position.js';
import {RevealMotion} from './canvas/reveal-motion.js';
import {element,button,readCanvasExclusions,observeViewport} from './presentation/dom.js';
import {WorkspaceNavigation} from './presentation/panels.js';
import {readCanvasTheme} from './presentation/theme.js';
import {AtlasController} from './presentation/atlas-controller.js';
import {organizationColor} from './presentation/entity-colors.js';
import {ViewportRuntime} from './canvas/viewport-runtime.js';
import {bindViewportControls} from './presentation/viewport-controls.js';
import {FolderTable} from './presentation/folder-table.js';
import {folderCamera} from './presentation/folder-geometry.js';
import {organizationFocusCamera,organizationContextCamera} from './canvas/organization-focus.js';
import {loadLayout,saveLayout} from './infrastructure/layout-storage.js';

const byId=id=>document.getElementById(id);
const canvas=byId('canvas'), camera=new Camera(),renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
const layerMorph=new LayerCanvasMorph(canvas,readCanvasTheme(document.documentElement));
let width=1,height=1;
let dragBinding=null,activeDrag=null,contextSelected=false,hoveredId=null;
const explorationMotion=new RevealMotion();
let explorationId=null,explorationReturn=null,explorationModel=null,explorationFacts=[],contextCorrectionPending=false;
function cancelLayoutDrag(){dragBinding?.cancelDrag();}
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const labelsAnimating=()=>byId('atlas-stage').dataset.layer==='companies'&&renderer.labelsAnimating;
const viewport=new ViewportRuntime(camera,{
  boundedCamera:true,
  onState:state=>{if(byId('atlas-stage').dataset.layer==='companies')canvas.dataset.cameraTransition=state;},
  draw:now=>{
    if(document.hidden||byId('atlas-stage').dataset.layer!=='companies')return false;
    if(layerMorph.paint(now))return true;
    if(transition.active){const running=transition.advance(now);return running||cameraMotion.active||labelsAnimating()||explorationMotion.active||(byId('atlas-stage').dataset.layer==='companies'&&contextToolbar.animating);}
    if(folder.visible){
      if(byId('atlas-stage').dataset.layer!=='companies')return false;
      contextToolbar.advance(now);return contextToolbar.animating;
    }
    if(activeDrag&&byId('atlas-stage').dataset.layer==='companies'){
      if(activeDrag.force.advance(now))viewport.setScene(activeDrag.force.scene());
    }
    drawNow(now);
    return Boolean(activeDrag)||cameraMotion.active||labelsAnimating()||explorationMotion.active||(byId('atlas-stage').dataset.layer==='companies'&&contextToolbar.animating);
  }
}),cameraMotion=viewport.motion;
const transition=new ProjectionTransition(viewport,{draw:drawNow});
canvas.dataset.cameraTransition='idle';
const staticHosting=document.documentElement.dataset.hosting==='static';
const client=staticHosting?new BrowserWorkspace():new OrganizationClient();
const connectionLabel=staticHosting?'Browser-local demo · IndexedDB':'Local workspace · SQLite · synced with CLI';
if(staticHosting)byId('dataset').querySelector('[value="shared"]').textContent='Editable browser demo';
const view=()=>byId('view').value;
const session=new WorkspaceSession(client,{
  initialMode:byId('dataset').value,
  createDemo:mode=>mode==='work'?createWorkDemo():mode==='large'?createDemo(16,16,40):mode==='partners'?createPartnerDemo():createDemo(),
  loadLayout:(mode,projection)=>loadLayout(localStorage,mode,projection)
});
const navigation=new WorkspaceNavigation({panel:byId('navigation-panel'),toggle:byId('toggle-navigation'),close:byId('close-navigation')});
const companySurface=canvas.closest('.atlas-surface');
const folder=new FolderTable(byId('folder-table'),{
  select,toggle,deselect:deselectStructure,openEditor:()=>{const id=session.workspace.selectedId;if(id!==null&&(contextSelected||select(id)))contextAction(isWritable()?'edit':'focus',id);},
  densityChanged:()=>{if(session.workspace&&view()==='folder')rebuild({refit:false});}
});
let activeProjection=view(),lastSpatial='radial',contextFocus=false;
const spatialPoses=new Map(),forceViews=new Map();
const pose=()=>({center:camera.screenToWorld(width/2,height/2),scale:camera.scale});
function restorePose(target,saved){
  target.scale=saved.scale;target.center(saved.center.x,saved.center.y,width,height);
}
const spatial=()=>isSpatialProjection(view());
const placementView=()=>spatial()?view():lastSpatial;
const layoutPrefs=()=>session.workspace.layoutFor(placementView());
function currentForce(){return forceViews.get(view());}
function branchIds(org,id){
  const ids=new Set(),stack=[id];
  while(stack.length){const next=stack.pop();if(ids.has(next))continue;ids.add(next);stack.push(...org.childrenOf(next));}
  return ids;
}
function makeScene(reason='initial',options={}){
  if(!spatial())return project(session.workspace,view(),{rowHeight:folder.rowHeight});
  let force=currentForce();
  if(!force||force.workspace!==session.workspace||options.action==='reset-all'){
    force=new ForceStructure(session.workspace,view());forceViews.set(view(),force);
  }else{
    // Interruption starts from the actual painted spatial geometry. Do not
    // adopt folder or another projection's coordinate system.
    if(!options.keepPhysics&&!['initial','view'].includes(reason)&&viewport.scene&&(viewport.scene.table??0)===0)force.adoptDisplayed(viewport.scene);
    const resetIds=options.action==='reset-branch'?branchIds(session.workspace.organization,options.id):new Set();
    force.refresh({bulk:reason==='expand-all',resetIds});
  }
  return force.prepare();
}
function setFolderMode(enabled){
  const controls=byId('organization-canvas-controls');
  controls.hidden=enabled;
  byId('atlas-stage').dataset.organizationView=enabled?'folder':view();
  canvas.inert=enabled;canvas.tabIndex=enabled?-1:0;
  if(enabled)canvas.setAttribute('aria-hidden','true');else canvas.removeAttribute('aria-hidden');
  if(byId('atlas-stage').dataset.layer==='companies')document.querySelector('.skip-link').href=enabled?'#folder-grid':'#canvas';
}
function showFolder({reveal=false}={}){
  if(!viewport.scene||view()!=='folder'||viewport.scene.table!==1)return;
  folder.prepare(viewport.scene,session.workspace.selectedId,{reveal,showWork:byId('show-work').checked});
  const active=byId('atlas-stage').dataset.layer==='companies';
  if(active)contextToolbar.dock(byId('folder-actions'));
  setFolderMode(true);canvas.dataset.tableVisible='true';
  byId('relationship-legend').hidden=true;
  folder.show();layerPortals.hide();
  if(active){if(!editorPanel.open&&contextSelected&&folder.selectedIndex>=0)contextToolbar.presentDocked();else contextToolbar.hide();}
}
function hideFolder(){
  const focused=folder.hide();
  if(byId('atlas-stage').dataset.layer==='companies'){contextToolbar.hide();contextToolbar.dock();}
  canvas.dataset.tableVisible='false';
  if(focused)canvas.focus({preventScroll:true});
  return focused;
}
const toolbarExclusions=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, [data-surface=companies] .canvas-controls, #relationship-legend, #navigation-panel')];
function focusActiveViewport(){
  const layer=byId('atlas-stage').dataset.layer;
  byId(layer==='companies'&&folder.visible?'folder-grid':'canvas').focus({preventScroll:true});
}
function announceWorkspace(message='',state=''){
  const output=byId('workspace-action-status');output.textContent=message;output.dataset.state=state;output.title=message;
}
const contextToolbar=new ContextToolbar(companySurface,{
  activate:contextAction,fallback:focusActiveViewport,invalidate:()=>{
    const layer=byId('atlas-stage').dataset.layer;
    if(layer==='companies')invalidate();else atlas.maps[layer]?.invalidate();
  }
});
const layerPortals=new LayerPortals(companySurface,contextAction,focusActiveViewport);
const canvasMenu=new CanvasContextMenu(canvas,{execute:executeCommand,canCreate:()=>isWritable()});
const editorPanel=new DockedEditorPanel(byId('atlas-workspace'),byId('editor-panel'),byId('editor-panel-content'),{back:()=>atlas.taskEditorOpen?atlas.closeTaskPanel():closeContextEditor(),focusCanvas:focusActiveViewport,reducedMotion});
/** Closing an editor is a presentation operation, but cannot bypass its
 * existing revision, pending-save or draft contract. */
function closeContextEditor({saved=false,restoreFocus=true,next=null}={}){
  if(byId('atlas-stage').dataset.layer!=='companies')return atlas.closeContextEditor({saved,restoreFocus});
  if(editorPanel.open){
    if(!saved&&!inspector.canLeave())return false;
    if(!saved&&inspector.busy){inspector.reset();updatePanels(transition.target??viewport.scene);}
    editorPanel.close({restoreFocus});
    if(folder.visible)showFolder({reveal:true});else viewport.invalidate();
    return true;
  }
  if(!contextToolbar.editing){contextToolbar.cancelEditorContinuation();return true;}
  if(!saved&&!inspector.canLeave())return false;
  // Rebuild before closing: reduced motion can run the continuation synchronously.
  if(!saved&&inspector.busy){inspector.reset();updatePanels(transition.target??viewport.scene);}
  contextToolbar.closeEditor({restoreFocus,onClosed:next});
  return true;
}
function openContextEditor(action,id){
  if(editorPanel.open||contextToolbar.editorTransitioning||contextToolbar.editing)return;
  editorPanel.finish();
  if(inspector.busy){if(!inspector.canLeave())return;inspector.reset();updatePanels();}
  const borrowed=inspector.borrowContextForm(action);
  if(!borrowed)return;
  
  if(action==='create-note'){
    cancelLayoutDrag();contextCorrectionPending=false;cameraMotion.cancel();transition.releaseCamera();
    contextToolbar.hide();layerPortals.hide();
    editorPanel.show(id,borrowed,{title:'New note',mode:'create'});
    viewport.invalidate();return;
  }
  const back=()=>closeContextEditor();
  if(!contextToolbar.showEditor(action,borrowed,back)){borrowed.release();return;}
  if(folder.visible){folder.revealSelected();invalidate();return;}
  const node=(transition.target??viewport.scene)?.byId.get(id);
  if(node){
    const target=accommodateSelection(camera,node,{focus:explorationId===id});
    if(Math.hypot(target.x-camera.x,target.y-camera.y)>1){
      transition.releaseCamera();cameraMotion.start(target,performance.now(),reducedMotion.matches?0:220);
    }
    contextCorrectionPending=true;viewport.invalidate();
  }
}
function contextAction(action,id){
  announceWorkspace();
  if(byId('atlas-stage').dataset.layer!=='companies'){atlas.contextAction(action,id);return;}
  if(action==='explore-child'){
    const selected=session.workspace?.selectedId;
    if(explorationId===selected&&session.workspace.organization.childrenOf(selected).includes(id))focus(id);
    return;
  }
  if(id==null||session.workspace?.selectedId!==id)return;
  if((editorPanel.open||contextToolbar.editing)&&!closeContextEditor({restoreFocus:false}))return;
  if(action==='create-project'){atlas.createProjectForNode(id);return;}
  if(['edit','add','relationships','create-note'].includes(action)){openContextEditor(action,id);return;}
  if(action==='explore'){toggleEntityFocus(id);return;}
  if(action==='focus'){focus(id);return;}
  if(action==='projects'||action==='history'){atlas.openNodeContext(id,action==='projects'?'projects':'notes');return;}

}
// Read shell exclusions once per frame in canvas CSS coordinates. The
// renderer remains independent of DOM geometry and the contextual toolbar.
function canvasExclusions(){
  if(byId('atlas-stage').dataset.layer!=='companies')return null;
  return readCanvasExclusions(canvas,width,height,toolbarExclusions);
}
/** Reserve a consistent strip for the atlas rail and bottom controls.
 * Neighboring graph nodes are deliberately not exclusions. */
function contextViewport(reserved=canvasExclusions()??[]){return contextViewportBounds(width,height,reserved);}
function accommodateSelection(target,node,{focus=false}={}){
  if(editorPanel.open||!node||!contextSelected||!contextToolbar.fixed)return target;
  const bounds=contextViewport();
  contextToolbar.configureViewport(bounds);
  const size=contextToolbar.targetSize(focus);
  if(!size)return target;
  const marker=structureMarkerRadius(node,target.scale)+(focus?25:8);
  const extent={halfWidth:Math.max(marker,84),halfHeight:marker+42};
  return accommodateContextCamera(target,node,bounds,size,extent,{focus});
}
function focusSummary(model){
  const org=session.workspace.organization,counts=model.contextCounts??{};
  return explorationSummaries({children:model.children.map(id=>({id,name:org.get(id).name,size:1+org.descendantCount(id)})),
    descendantCount:model.descendantCount,links:model.links.length,projects:counts.projects,history:counts.history})
    .map(fact=>fact.kind==='hierarchy'?{...fact,groups:hierarchyGroups(fact)}:fact);
}
function toggleEntityFocus(id){
  if(!spatial()||!contextSelected)return;
  if(explorationId===id){leaveEntityFocus({restore:true});return;}
  if(!inspector.canLeave())return;
  const node=(transition.target??viewport.scene)?.byId.get(id);
  if(!node)return;
  if(!explorationReturn)explorationReturn=pose();
  explorationId=id;explorationModel=describeEntity(session.workspace.organization,id);
  explorationFacts=focusSummary(explorationModel);contextToolbar.setFocus(true,explorationFacts);
  contextFocus=false;cancelLayoutDrag();transition.releaseCamera();
  const target=organizationFocusCamera(node,width,height,camera);
  target.scale=Math.max(target.scale,3.2);
  target.center(node.x,node.y,width,height);
  const destination=accommodateSelection(target,node,{focus:true});contextCorrectionPending=true;
  const now=performance.now(),duration=reducedMotion.matches?0:440;
  explorationMotion.start(1,now,duration);cameraMotion.start(destination,now,duration);viewport.invalidate();
}
function leaveEntityFocus({restore=false,immediate=false}={}){
  if(explorationId===null){if(!restore)explorationReturn=null;return false;}
  explorationId=null;contextCorrectionPending=false;contextToolbar.setFocus(false);
  const now=performance.now(),duration=immediate||reducedMotion.matches?0:440;
  explorationMotion.start(0,now,duration);
  if(restore&&explorationReturn){
    const target=new Camera();restorePose(target,explorationReturn);
    transition.releaseCamera();cameraMotion.start(target,now,duration);
  }else explorationReturn=null;
  viewport.invalidate();return true;
}
function resolveContextToolbar(anchor,labels,reserved){
  if(editorPanel.open||view()==='folder'||!contextSelected||activeDrag||!anchor||reserved===null)return null;
  // An occluded entity is not a useful toolbar anchor; the header remains a fallback.
  if(reserved.some(r=>r.left<=anchor.left&&r.right>=anchor.right&&r.top<=anchor.top&&r.bottom>=anchor.bottom))return null;
  const bounds=contextViewport(reserved);
  contextToolbar.configureViewport(bounds);
  return contextToolbar.position(anchor,bounds,reserved,labels);
}
const atlas=new AtlasController({root:byId('atlas-stage'),editorPanel,loadImage:(noteId,imageId)=>client.getImage(noteId,imageId),getWorkspace:()=>session.workspace,structureAnchorPoint,structureScene:()=>folder.visible?null:screenScene(viewport.scene,camera,'companies',width,height),layerMorph,contextMenu:{eligible:canvasMenuEligible,open:showCanvasMenu,dismiss:dismissCanvasMenu,keyboard:keyboardCanvasMenu},onSelection:()=>navigation.revealSelection(),canChangeLayer,onReturn:()=>{
  contextToolbar.mount(companySurface);
  if(session.workspace?.selectedId!=null){const model=describeEntity(session.workspace.organization,session.workspace.selectedId);contextToolbar.setEntity(model);}else contextToolbar.hide();
  resize();if(folder.visible&&folder.scene)showFolder();else viewport.invalidate();
},onLayerChange:()=>{if(transition.active){const target=transition.target;transition.cancel();viewport.setScene(target);canvas.dataset.transition='idle';}announceWorkspace();leaveEntityFocus({restore:true});cancelLayoutDrag();contextToolbar.hide();layerPortals.hide();renderer.resetLabels();},navigateOrganization,execute:executeCommand,toolbar:contextToolbar,feedback:announceWorkspace,getEditState:()=>({revision:session.revision,writable:isWritable()})});
/** Return a marker in surface-local coordinates; the anchor adapter converts
 * to stage geometry before/after layer transforms. */
function structureAnchorPoint(id){
  if(folder.visible){
    const row=[...folder.content.querySelectorAll('.folder-row')].find(row=>row.dataset.entityId===id);
    const marker=row?.querySelector('.folder-marker');
    if(!marker)return null;
    const r=marker.getBoundingClientRect(),s=companySurface.getBoundingClientRect();
    if(!s.width||!s.height)return null;
    return {x:(r.left+r.width/2-s.left)*companySurface.clientWidth/s.width,y:(r.top+r.height/2-s.top)*companySurface.clientHeight/s.height,radius:8};
  }
  const node=viewport.scene?.byId.get(id);if(!node)return null;
  const point=camera.worldToScreen(node.x,node.y);
  return {...point,radius:structureMarkerRadius(node,camera.scale,viewport.scene.table??0)};
}
function cancelTransition(){cancelLayoutDrag();cameraMotion.cancel();if(transition.active){transition.cancel();viewport.cancelFrame();}canvas.dataset.transition='idle';}
function beginManipulation(){leaveEntityFocus();contextCorrectionPending=false;contextFocus=false;cameraMotion.cancel();transition.releaseCamera();}
function contextCamera(scene,id){
  const node=scene?.byId.get(id);
  return node?organizationContextCamera(scene,node,session.workspace.organization,width,height,camera,{centerOnSelection:view()==='cluster'}):null;
}
function zoomToSelection(id,context=false){
  contextFocus=context;
  if(view()==='folder'){showFolder({reveal:true});return;}
  const targetScene=transition.target??viewport.scene,node=targetScene?.byId.get(id);if(!node)return;
  transition.releaseCamera();
  const target=context?contextCamera(targetScene,id):organizationFocusCamera(node,width,height,camera);
  contextCorrectionPending=true;viewport.focus(accommodateSelection(target,node),performance.now(),reducedMotion.matches);invalidate();
}
function drawNow(now=performance.now()){
  if(!viewport.scene||folder.visible)return;
  cameraMotion.advance(now);explorationMotion.advance(now);
  if(byId('atlas-stage').dataset.layer==='companies'){contextToolbar.advance(now);contextToolbar.setFocusProgress(explorationMotion.value);}
  if(explorationId===null&&!explorationMotion.active&&!cameraMotion.active){explorationReturn=null;explorationModel=null;}
  const reserved=canvasExclusions();
  let toolbarPosition=null;
  const portalsEnabled=!editorPanel.open&&spatial()&&contextSelected&&!activeDrag&&reserved!==null&&byId('atlas-stage').dataset.layer==='companies';
  if(!portalsEnabled)layerPortals.hide();
  const anchor=renderer.draw(viewport.scene,viewport.index,camera,session.workspace.selectedId,{
    showWork:byId('show-work').checked,contextActive:contextSelected,hoveredId,reserved:reserved??[],now,reducedMotion:reducedMotion.matches,
    entityFocus:explorationModel?.node.id===session.workspace.selectedId?{progress:explorationMotion.value,hierarchy:explorationFacts.find(fact=>fact.kind==='hierarchy')}:null,
    resolveOverlay:(anchor,labels)=>toolbarPosition=resolveContextToolbar(anchor,labels,reserved),
    resolvePortals:portalsEnabled?(placements,node)=>layerPortals.present(placements,node):null
  });
  byId('zoom').textContent=Math.round(camera.scale*1000)/10+'%';
  if(byId('atlas-stage').dataset.layer==='companies'){
    contextToolbar.present(toolbarPosition);
    if(contextCorrectionPending&&!transition.active&&!cameraMotion.active&&!contextToolbar.animating&&!explorationMotion.active){
      contextCorrectionPending=false;
      if(contextSelected&&anchor&&toolbarPosition){
        const {dx,dy}=contextCameraCorrection(anchor,toolbarPosition,contextViewport(reserved??[]));
        if(Math.hypot(dx,dy)>1){cameraMotion.start({x:camera.x+dx,y:camera.y+dy,scale:camera.scale},now,reducedMotion.matches?0:240);viewport.invalidate();}
      }
    }
  }
}
function fitCamera(target,forView) {
  const c=new Camera();
  if(forView==='folder'){
    folder.prepare(target,session.workspace.selectedId,{reveal:!folder.scene||folder.selectedId!==session.workspace.selectedId,showWork:byId('show-work').checked});
    return folderCamera(folder.rowHeight,folder.scrollTop);
  }
  c.fit(target.bounds,width,height);return c;
}
function animateProjection(reason,anchorId=null,options={}){
  if(!viewport.scene)return;
  cancelTransition();
  if(byId('atlas-stage').dataset.layer!=='companies'){
    viewport.setScene(makeScene(reason,options));updatePanels();return;
  }
  if(reason==='view'||reason==='overview')leaveEntityFocus();
  if(reason!=='focus'&&reason!=='view')contextFocus=false;
  // Native table expansion is immediate: scroll and row focus are preserved.
  if(folder.visible&&view()==='folder'&&reason!=='view'){
    if(reason==='overview')spatialPoses.clear();
    viewport.setScene(makeScene());updatePanels();showFolder({reveal:reason==='focus'});return;
  }
  if(reason==='view'&&isSpatialProjection(activeProjection))spatialPoses.set(activeProjection,pose());
  activeProjection=view();if(spatial())lastSpatial=view();
  if(folder.visible){
    Object.assign(camera,folderCamera(folder.rowHeight,folder.scroll.scrollTop));
    setFolderMode(false);hideFolder();
  }
  setFolderMode(view()==='folder');
  const to=makeScene(reason,options);
  let target=reason==='focus'&&spatial()?contextCamera(to,anchorId):null;
  if(spatial()&&['branch','layout','update','collapse-all'].includes(reason)){target=new Camera();restorePose(target,pose());}
  if(!target)target=fitCamera(to,view());
  if(reason==='view'&&spatial()){
    const saved=spatialPoses.get(view());
    if(saved)restorePose(target,saved);
    else if(contextFocus)target=contextCamera(to,session.workspace.selectedId)??target;
  }
  // Force layout may move the selected marker on every geometry change,
  // not just explicit focus. Reserve room for its contextual actions at
  // the destination before animating. Keep the requested zoom unchanged.
  if(spatial()&&contextSelected&&byId('atlas-stage').dataset.layer==='companies'&&
     ['focus','organization-added','update','branch','layout','expand-all','collapse-all'].includes(reason)){
    const n=to.byId.get(session.workspace.selectedId);
    if(n){target=accommodateSelection(target,n);contextCorrectionPending=true;}
  }
  if(explorationId!==null&&spatial()){
    const n=to.byId.get(explorationId);
    if(n){target.scale=Math.max(target.scale,3.2);target=accommodateSelection(target,n,{focus:true});contextCorrectionPending=true;}
    else leaveEntityFocus();
  }
  // Only the shared force engine determines spatial destinations. The
  // existing morph explains disclosure, exits and projection switches.
  const strategy=spatial()&&!['view','expand-all','collapse-all','overview','organization-added'].includes(reason)&&options.action!=='reset-all'?'endpoint-pd':'bounded-smoothstep';
  transition.start(to,target,{duration:reducedMotion.matches?0:450,strategy,onComplete:metrics=>{
    updatePanels();canvas.dataset.transition='idle';
    if(view()==='folder')showFolder();
    if(cameraMotion.active||labelsAnimating()||explorationMotion.active||(byId('atlas-stage').dataset.layer==='companies'&&contextToolbar.animating)||contextCorrectionPending)invalidate();
    const {started,...sample}=metrics;
    canvas.dispatchEvent(new CustomEvent('loomwork:transition',{detail:{reason,view:view(),strategy,nodes:to.nodes.length,...sample,elapsedMs:performance.now()-started,dpr:window.devicePixelRatio}}));
  }});
  canvas.dataset.transition='running';
  updatePanels(to);
  viewport.cancelFrame();
  viewport.invalidate();
}
const inspector=new Inspector(byId('details'),{
  execute:executeCommand,
  loadImage:(noteId,imageId)=>client.getImage(noteId,imageId),
  name:id=>session.workspace.organization.get(id).name,
  select:id=>viewport.scene.byId.has(id)?select(id):focus(id),
  layout:layoutAction
});
function canChangeLayer(){
  if(!canvasMenu.close({restoreFocus:false}))return false;
  if(!closeContextEditor({restoreFocus:false}))return false;
  // A pending revision must never be replaced by another layer's view.
  if(byId('atlas-stage').dataset.layer!=='companies'||!inspector.busy)return true;
  if(!inspector.canLeave())return false;
  inspector.reset();updatePanels();
  return true;
}
function layoutEnabled(id){
  return Boolean(session.workspace&&spatial()&&!transition.active&&viewport.scene?.byId.has(id));
}
function persistLayout(){
  const ok=saveLayout(localStorage,session.activeDataset,layoutPrefs(),placementView());
  if(!ok){const message='Layout could not be saved in this browser.';inspector.announce(message,'error');announceWorkspace(message,'error');}
  return ok;
}
function layoutAction(action,id,dx=0,dy=0,single=false){
  if(!session.workspace||!spatial())return;
  cancelLayoutDrag();
  const force=currentForce();if(!force)return;
  if(action==='reset-all')layoutPrefs().clear();
  else if(action==='reset-branch')layoutPrefs().resetBranch(session.workspace.organization,id);
  else if(action==='unpin')force.unpin(id);
  else{
    if(!layoutEnabled(id))return;
    if(action==='pin'){
      force.adoptDisplayed(viewport.scene);
      if(!force.pin(id))return;
      viewport.setScene(force.scene());persistLayout();updatePanels();invalidate();return;
    }
    if(action==='nudge'){
      if(!force.beginDrag(id,single))return;
      force.dragBy(dx/camera.scale,dy/camera.scale);force.endDrag();
      // The endpoint calculation must use the nudge, not overwrite it
      // with the pre-nudge displayed positions.
      animateProjection('layout',null,{action,id,keepPhysics:true});return;
    }
  }
  animateProjection('layout',null,{action,id});persistLayout();
}
function beginLayoutDrag(candidate){
  if(!layoutEnabled(candidate.id))return null;
  const force=currentForce();if(!force)return null;
  // A pinned marker consumes the gesture, but is never translated.
  if(!force.beginDrag(candidate.id,candidate.single))return {move(){},cancel(){},finish(){}};
  force.resetClock();
  let x=0,y=0;
  activeDrag={force};
  const release=()=>{
    force.endDrag();force.resetClock();activeDrag=null;
    viewport.setScene(force.scene());invalidate();
  };
  return {
    move:(dx,dy)=>{
      force.dragBy(dx-x,dy-y);x=dx;y=dy;
      viewport.setScene(force.scene());invalidate();
    },
    cancel:release,
    finish:()=>{
      release();
      if(Math.hypot(x,y)*camera.scale>=4)animateProjection('layout',null,{action:'drag',id:candidate.id,keepPhysics:true});
    }
  };
}
function canChangeSelection(id){return !session.workspace||canvasMenu.close({restoreFocus:false})&&closeContextEditor({restoreFocus:false})&&(id===session.workspace.selectedId||inspector.canLeave());}
function navigateOrganization(id){
  if(!session.workspace)return false;
  if(id===null){if(!canChangeSelection(session.workspace.organization.rootId))return false;leaveEntityFocus();if(view()==='folder')spatialPoses.clear();contextFocus=false;session.workspace.overview();announceWorkspace();contextSelected=false;contextToolbar.hide();navigation.revealSelection();animateProjection('overview');return true;}
  return focus(id);
}
function isWritable(){return session.writable;}
function executeCommand(command,expectedRevision){
  return session.execute(command,expectedRevision,({organizationAdded})=>{
    if(editorPanel.open||contextToolbar.editing){
      if(byId('atlas-stage').dataset.layer==='companies'){inspector.announce('Changes saved','success');closeContextEditor({saved:true});}
      else atlas.closeContextEditor({saved:true});
    }
    updateSearch();
    if(organizationAdded){contextSelected=true;navigation.revealSelection();animateProjection('organization-added');}
    else if(spatial())animateProjection('update');
    else rebuild({refit:false});
    if(byId('atlas-stage').dataset.layer!=='companies')atlas.announce('Changes saved');
    else inspector.announce('Changes saved','success');
    announceWorkspace('Changes saved','success');
  });
}
function invalidate(){if(!transition.active&&(!folder.visible||byId('atlas-stage').dataset.layer==='companies'&&contextToolbar.animating))viewport.invalidate();}
function fit(){
  if(!closeContextEditor({restoreFocus:false}))return;
  if(!session.workspace||view()==='folder'||!viewport.scene)return;
  leaveEntityFocus();contextCorrectionPending=false;contextFocus=false;cancelLayoutDrag();transition.releaseCamera();
  const target=fitCamera(transition.target??viewport.scene,view());
  viewport.focus(target,performance.now(),reducedMotion.matches);viewport.invalidate();
}
function rebuild({refit=true}={}) {
  cancelTransition();activeProjection=view();if(spatial())lastSpatial=view();viewport.setScene(makeScene());
  if(view()==='folder'){updatePanels();showFolder({reveal:refit});return;}
  setFolderMode(false);if(folder.visible)hideFolder();
  if(refit)Object.assign(camera,fitCamera(viewport.scene,view()));
  updatePanels();invalidate();
}
/** Clear only selection. Leave the geometry transition running, but release
 * its camera target and stop any in-flight focus at the current pose. */
function deselectStructure(){
  if(!session.workspace||session.workspace.selectedId===null)return false;
  if(editorPanel.open||contextToolbar.editing)return closeContextEditor();
  if(!inspector.canLeave())return false;
  if(leaveEntityFocus({restore:true}))return true;
  session.workspace.deselect();announceWorkspace();contextCorrectionPending=false;contextSelected=false;contextFocus=false;hoveredId=null;
  cameraMotion.cancel();transition.releaseCamera();contextToolbar.hide();layerPortals.hide();
  inspector.clearSelection();updatePanels(transition.target??viewport.scene);invalidate();return true;
}
function select(id) { if(!canChangeSelection(id))return false;announceWorkspace();leaveEntityFocus();if(session.workspace?.select(id)){contextSelected=true;navigation.revealSelection();updatePanels();zoomToSelection(id);invalidate();return true;}return false; }
function focus(id) {
  if(!canChangeSelection(id))return false;
  announceWorkspace();leaveEntityFocus();
  const result=session.workspace?.focus(id);
  if(!result)return false;
  contextSelected=true;contextFocus=true;if(view()==='folder')spatialPoses.clear();navigation.revealSelection();
  if(result.projectionChanged)animateProjection('focus',id);
  else {updatePanels(transition.target??viewport.scene);zoomToSelection(id,true);invalidate();}
  return true;
}
function toggle(id) {
  if(!closeContextEditor({restoreFocus:false}))return;
  if(session.workspace.toggle(id)){
    const w=session.workspace,selected=w.selectedId;
    if(selected&&w.isCollapsed(id)&&w.organization.pathTo(selected).some(n=>n.id===id))w.select(id);
    animateProjection('branch',id);
  }
}
function updatePanels(targetScene=viewport.scene) {
  const org=session.workspace.organization;
  const node=org.get(session.workspace.selectedId);
  byId('scope').textContent=org.rootIds.length>1?'Workspace overview':org.get(org.rootId).name;
  byId('relationship-legend').hidden=view()==='folder'||!org.relationships.some(link=>link.kind!=='mention');
  const conflict=byId('layout-conflict'),conflicts=targetScene.layoutConflicts??[];
  conflict.hidden=!conflicts.length;
  conflict.textContent=conflicts.length?'Some nodes could not be separated. Adjust placement or reset the layout.':'';
  const companies=org.rootIds.map(id=>button(org.get(id).name,()=>{if(viewport.scene.byId.has(id))select(id);else focus(id);},'nav-item'));
  byId('companies').replaceChildren(...companies);
  byId('counts').textContent=targetScene.nodes.length.toLocaleString()+' visible / '+org.size.toLocaleString()+' total nodes';
  if(node){
    const model=describeEntity(org,node.id),writable=isWritable();
    if(byId('atlas-stage').dataset.layer==='companies'){
      contextToolbar.setEntity(model);
      if(explorationId===node.id){explorationModel=model;explorationFacts=focusSummary(model);contextToolbar.setFocus(true,explorationFacts);}
    }
    inspector.render(model,{organization:org,writable,revision:session.revision,color:organizationColor(org,node.id),layout:{enabled:layoutEnabled(node.id),pinned:Boolean(layoutPrefs().get(node.id,node.parentId)?.world),spatial:spatial()}});
  }else if(byId('atlas-stage').dataset.layer==='companies')contextToolbar.hide();
  if(byId('atlas-stage').dataset.layer==='companies'&&folder.visible&&view()==='folder'&&!transition.target)showFolder();
  atlas.update();
}
function updateSearch() {
  if(!session.workspace)return;
  const matches=session.workspace.search(byId('search').value);
  const items=matches.map(node=>{
    const b=button(node.name,()=>{if(focus(node.id)){byId('search').value='';updateSearch();}},'result');
    const small=document.createElement('small');small.textContent=session.workspace.organization.pathTo(node.id).slice(0,-1).map(n=>n.name).join(' / ')||'Root';b.append(small);return b;
  });
  if(!items.length&&byId('search').value.trim()){const message=document.createElement('p');message.className='muted';message.textContent='No matches';items.push(message);}
  byId('results').replaceChildren(...items);
}
function loadDemo(){
  leaveEntityFocus({immediate:true});explorationReturn=null;explorationModel=null;contextCorrectionPending=false;
  renderer.resetLabels();hoveredId=null;
  folder.reset();spatialPoses.clear();forceViews.clear();activeProjection=view();lastSpatial=spatial()?view():'radial';contextFocus=false;
  cancelLayoutDrag();
  const mode=byId('dataset').value;
  contextSelected=false;contextToolbar.hide();layerPortals.hide();announceWorkspace();inspector.reset();
  return session.load(mode,({mode,error})=>{
    if(error){
      console.error('Workspace initialization failed:',error);
      byId('dataset').value=mode;
      byId('connection').textContent='Workspace unavailable: '+error.message+'; showing read-only demo.';
    }else byId('connection').textContent=mode==='shared'?connectionLabel:'Read-only synthetic demo';
    atlas.reset();
    byId('search').value='';updateSearch();rebuild();
  });
}
function canRefreshShared(){return !canvasMenu.active&&!editorPanel.open&&!contextToolbar.editing&&!contextToolbar.editorTransitioning&&isWritable()&&!transition.active&&!activeDrag&&!cameraMotion.active&&!inspector.busy&&!atlas.busy;}
function refreshShared(){
  return session.refresh(canRefreshShared,()=>{
    updateSearch();if(spatial())animateProjection('update');else rebuild({refit:false});
    byId('connection').textContent=connectionLabel;
  },()=>{byId('connection').textContent='Workspace storage unavailable';});
}
setInterval(refreshShared,2500);
window.addEventListener('focus',refreshShared);
function hit(point,options={}){
  return viewport.pick(point,{...options,target:transition.target,radiusOf:n=>structureMarkerRadius(n,camera.scale,viewport.scene.table??0)/camera.scale,eligible:n=>(viewport.scene.table??0)>=.95||visibleNode(n,camera.scale)});
}
/** Arc clicks use the displayed geometry and existing contextual navigation.
 * Exact node bodies win over a nearby arc, especially on touch devices. */
function orbitAt(point,options={}){
  const scene=viewport.scene,index=viewport.index;
  if(!scene||!index||!spatial()||folder.visible||(scene.table??0)>=.5||activeDrag)return null;
  const world=camera.screenToWorld(point.x,point.y),tolerance=options.touch?7:4;
  const candidates=index.query({minX:world.x,maxX:world.x,minY:world.y,maxY:world.y},Math.max(index.maxRadius,34/camera.scale)+(8+tolerance)/camera.scale);
  const selected=session.workspace.selectedId,disclosure=structureDisclosure(scene,selected,contextSelected,hoveredId);
  let nearest=null,distance=Infinity;
  for(const node of candidates){
    if((node.opacity??1)<.45||!visibleNode(node,camera.scale)||transition.target&&!transition.target.byId.has(node.id))continue;
    const p=camera.worldToScreen(node.x,node.y),r=structureMarkerRadius(node,camera.scale);
    if(Math.hypot(point.x-p.x,point.y-p.y)<=r)return null;
    if(disclosure.emphasis(node)!==1)continue;
    const mark=hitOrbit(orbitMarks(node,p,r),point,tolerance);
    if(mark){const d=Math.abs(Math.hypot(point.x-p.x,point.y-p.y)-mark.radius);if(d<distance){nearest={id:node.id,kind:mark.kind};distance=d;}}
  }
  return nearest;
}
canvas.addEventListener('pointermove',event=>{
  if(byId('atlas-stage').dataset.layer!=='companies'||layerMorph.active||event.pointerType!=='mouse'||event.buttons||activeDrag||transition.active||!session.workspace||!spatial())return;
  const rect=canvas.getBoundingClientRect(),id=hit({x:event.clientX-rect.left,y:event.clientY-rect.top})?.id??null;
  if(id!==hoveredId){hoveredId=id;invalidate();}
});
canvas.addEventListener('pointerleave',()=>{if(hoveredId!==null){hoveredId=null;invalidate();}});
const structureGesturesEnabled=()=>byId('atlas-stage').dataset.layer==='companies'&&!layerMorph.active&&spatial()&&!folder.visible&&explorationId===null&&!editorPanel.open&&!contextToolbar.editing;
/** One context-menu router for the persistent canvas. Each projection
 * contributes its hit test and existing operations, not a second menu. */
function canvasMenuContext(point,options={}){
  if(!session.workspace)return null;
  const layer=byId('atlas-stage').dataset.layer;
  if(layer!=='companies')return atlas.canvasMenuContext(point,options);
  if(layerMorph.active||!spatial()||folder.visible||editorPanel.open||contextToolbar.editing||transition.active||contextToolbar.editorTransitioning||inspector.busy||activeDrag)return null;
  const node=options.keyboard?(contextSelected?viewport.scene?.byId.get(session.workspace.selectedId):null):hit(point,options);
  if(!node&&!options.keyboard&&orbitAt(point,options))return null;
  return {layer,node:node??null,writable:isWritable(),focused:Boolean(node&&explorationId===node.id),model:node?describeEntity(session.workspace.organization,node.id):null,
    pin:node&&layoutEnabled(node.id)?(currentForce()?.isPinned(node.id)?'unpin':'pin'):null};
}
function canvasMenuEligible(point,options={}){
  const target=canvasMenuContext(point,options);
  return Boolean(target&&canvasContextActions(target.layer,target).length);
}
function dismissCanvasMenu(){return canvasMenu.close({restoreFocus:false});}
function keyboardCanvasMenu(){return showCanvasMenu({x:canvas.clientWidth/2,y:canvas.clientHeight/2},{keyboard:true});}
function showCanvasMenu(point,options={}){
  const target=canvasMenuContext(point,options);
  if(!target)return false;
  const r=canvas.getBoundingClientRect();
  return openTargetMenu(target,{x:r.left+point.x*r.width/canvas.clientWidth,y:r.top+point.y*r.height/canvas.clientHeight});
}
function openTargetMenu(target,point,returnFocus=canvas){
  const {layer,node}=target,actions=canvasContextActions(layer,target);
  const revision=session.revision,organization=session.workspace.organization;
  return canvasMenu.open(point,revision,actions,action=>{
    if(byId('atlas-stage').dataset.layer!==layer)return;
    if(action.startsWith('delete-')){confirmDeletion(action,target,revision,organization);return;}
    if(layer!=='companies'){atlas.runCanvasAction(layer,action,node?.id);return;}
    if(!node)return;
    if(action==='pin'||action==='unpin'){layoutAction(action,node.id);return;}
    if((contextSelected&&session.workspace.selectedId===node.id)||select(node.id))contextAction(action,node.id);
  },returnFocus);
}
function confirmDeletion(action,target,revision,organization){
  const types={'delete-node':'node-remove','delete-project':'project-remove','delete-task':'work-remove','delete-note':'history-remove'};
  if(!target.writable||!isWritable()||!target.node||!types[action]||session.revision!==revision||session.workspace?.organization!==organization){announceWorkspace('Workspace changed; reopen the menu and retry.','error');return;}
  const command={type:types[action],id:target.node.id};
  try{
    const {name,impact}=planDeletion(session.workspace.organization,command);
    const lines=['Permanently delete '+action.slice(7)+' “'+name+'”?'];
    const counts=[['nodes','nodes deleted'],['projects','projects deleted'],['tasks','tasks deleted'],['notes','notes deleted (including notes losing their last reference)'],['reassigned','tasks reassigned to their project owners'],['updatedNotes','notes kept with remaining references'],['participants','participant links removed'],['dependencies','task dependency links removed'],['links','collaboration links removed']];
    for(const [key,label] of counts)if(impact[key])lines.push(impact[key]+' '+label);
    if(!window.confirm(lines.join('\n')+'\n\nThis cannot be undone.'))return;
    if(target.layer==='companies'?(!closeContextEditor({restoreFocus:false})||!inspector.canLeave()):!atlas.canLeave())return;
    Promise.resolve().then(()=>executeCommand(command,revision)).catch(error=>announceWorkspace(error.message,'error'));
  }catch(error){announceWorkspace(error.message,'error');}
}
// Folder rows use the shared popover with native row hit targets and focus.
const folderGrid=byId('folder-grid');
function openFolderRowMenu(row,point){
  if(!row||!folder.visible||byId('atlas-stage').dataset.layer!=='companies'||!session.workspace||inspector.busy||editorPanel.open||contextToolbar.editing||contextToolbar.editorTransitioning)return false;
  const node=folder.scene?.byId.get(row.dataset.entityId);
  return Boolean(node&&openTargetMenu({layer:'companies',node,writable:isWritable(),spatial:false,model:describeEntity(session.workspace.organization,node.id)},point,folderGrid));
}
byId('folder-table').addEventListener('contextmenu',event=>{
  if(openFolderRowMenu(event.target.closest('.folder-row'),{x:event.clientX,y:event.clientY}))event.preventDefault();
});
folderGrid.addEventListener('keydown',event=>{
  if(event.key!=='ContextMenu'&&!(event.key==='F10'&&event.shiftKey))return;
  const row=folderGrid.querySelector('.folder-row[aria-selected=true]');
  const rect=row?.getBoundingClientRect();
  if(rect&&openFolderRowMenu(row,{x:rect.left+16,y:rect.top+rect.height/2}))event.preventDefault();
});
dragBinding=bindCanvas(canvas,{camera,invalidate,beginManipulation,enabled:structureGesturesEnabled,
  contextMenu:{
    eligible:canvasMenuEligible,
    open:showCanvasMenu,
    dismiss:dismissCanvasMenu,
    keyboard:keyboardCanvasMenu
  },
  dragCandidate:(p,options)=>{if(orbitAt(p,options))return null;const n=hit(p,options);return n&&layoutEnabled(n.id)?{id:n.id,single:options.single}:null;},
  beginNodeDrag:beginLayoutDrag,
  pick:(p,options)=>{const orbit=orbitAt(p,options);if(orbit){if(select(orbit.id))contextAction(orbit.kind,orbit.id);return null;}const n=hit(p,options);if(!n){deselectStructure();return null;}return select(n.id)?n.id:null;},focus,deselect:deselectStructure});
canvas.addEventListener('contextmenu',event=>{
  // The single physical canvas has one native right-click owner. Touch
  // long-press already uses bindCanvas and must not open a second menu.
  event.preventDefault();
  if(event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents)return;
  const rect=canvas.getBoundingClientRect(),point={x:(event.clientX-rect.left)*canvas.clientWidth/Math.max(1,rect.width),y:(event.clientY-rect.top)*canvas.clientHeight/Math.max(1,rect.height)};
  showCanvasMenu(point);
});
function dismissCanvasSelection(){
  if(byId('atlas-stage').dataset.layer==='companies')deselectStructure();else atlas.deselect();
}
// Explore suspends ordinary picking and long-press. A tap outside the
// summary follows Escape's return path without selecting a different node.
canvas.addEventListener('click',event=>{
  if(event.defaultPrevented||canvasMenu.active||editorPanel.open||contextToolbar.editing||layerMorph.active)return;
  if(contextToolbar.exploring)dismissCanvasSelection();
});
// WorkspaceNavigation handles Escape for an open menu or focused panel first.
// A canvas/treegrid consumes its own Escape; other shell controls may clear
// the active selection without sending a second request or stealing input.
document.addEventListener('keydown',event=>{
  if(event.target?.closest?.('dialog[data-screenshot-viewer]'))return;
  if(event.key==='Escape'&&event.target?.hasAttribute?.('aria-activedescendant')&&event.target.getAttribute('aria-controls')?.startsWith('mentions-'))return;
  if(event.key==='Escape'&&editorPanel.focused){event.preventDefault();event.stopImmediatePropagation();editorPanel.setFocus(false);return;}
  if(event.key==='Escape'&&atlas.taskEditorOpen){event.preventDefault();event.stopImmediatePropagation();atlas.closeTaskPanel();return;}
  if(event.key==='Escape'&&(editorPanel.open||contextToolbar.editing||contextToolbar.editorTransitioning)){event.preventDefault();event.stopImmediatePropagation();closeContextEditor();}
},true);
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.target?.closest?.('input,textarea,select,[contenteditable=true],dialog[data-screenshot-viewer]'))return;
  dismissCanvasSelection();
  event.preventDefault();
});
byId('reset-layout').addEventListener('click',()=>{if(!closeContextEditor({restoreFocus:false}))return;byId('workspace-menu').open=false;if(session.workspace&&window.confirm('Restore automatic placement for the current spatial layout?'))layoutAction('reset-all');});
byId('dataset').addEventListener('change',()=>{
  if(!canvasMenu.close({restoreFocus:false})||!closeContextEditor({restoreFocus:false})||!inspector.canLeave()||!atlas.canLeave()){byId('dataset').value=session.activeDataset;return;}
  byId('workspace-menu').open=false;loadDemo();
});
byId('view').addEventListener('change',()=>{
  if(!canvasMenu.close({restoreFocus:false})||!closeContextEditor({restoreFocus:false})){byId('view').value=activeProjection;return;}
  const keyboardFocus=document.activeElement===byId('view');
  byId('workspace-menu').open=false;animateProjection('view');
  if(keyboardFocus)byId('workspace-menu').querySelector('summary').focus();
});
byId('show-work').addEventListener('change',()=>{if(folder.visible)showFolder();else invalidate();});
byId('search').addEventListener('input',updateSearch);
byId('expand-all').addEventListener('click',()=>{if(!closeContextEditor({restoreFocus:false}))return;byId('workspace-menu').open=false;if(session.workspace){session.workspace.expandAll();animateProjection('expand-all');}});
byId('collapse-all').addEventListener('click',()=>{if(!closeContextEditor({restoreFocus:false}))return;byId('workspace-menu').open=false;if(session.workspace){session.workspace.collapseDeepBranches();animateProjection('collapse-all');}});
bindViewportControls(byId('organization-canvas-controls'),{fit,zoom:factor=>{
  if(view()==='folder')return;
  if(!closeContextEditor({restoreFocus:false}))return;
  cancelLayoutDrag();beginManipulation();viewport.zoom(factor);invalidate();
}});
const resize=()=>{
  if(byId('atlas-stage').dataset.layer!=='companies')return;
  const rect={width:canvas.clientWidth,height:canvas.clientHeight};
  const first=width===1&&height===1;
  const changed=rect.width!==width||rect.height!==height,retarget=changed&&(cameraMotion.active||(contextFocus&&transition.active&&spatial()));
  if(changed){cancelLayoutDrag();transition.releaseCamera();}
  viewport.resize(rect.width,rect.height,{preserve:spatial()});
  width=viewport.width;height=viewport.height;
  renderer.resize(width,height,window.devicePixelRatio);
  if(viewport.scene){
    if(folder.visible){showFolder();return;}
    if(first)fit();else if(changed&&editorPanel.open){
      // ResizeObserver supplies the actual animated viewport. Preserve zoom,
      // and only translate a selected marker if the shrinking edge needs it.
      const node=(transition.target??viewport.scene).byId.get(session.workspace.selectedId);
      if(node&&spatial()){
        const point=camera.worldToScreen(node.x,node.y);
        const xMargin=Math.min(60,width/4),yMargin=Math.min(60,height/4);
        camera.x+=Math.max(xMargin,Math.min(width-xMargin,point.x))-point.x;
        camera.y+=Math.max(yMargin,Math.min(height-yMargin,point.y))-point.y;
      }
    }else if(changed&&explorationId!==null){
      const node=(transition.target??viewport.scene).byId.get(explorationId);
      if(node)cameraMotion.start(accommodateSelection(camera,node,{focus:true}),performance.now(),reducedMotion.matches?0:320);
    }else if(retarget)zoomToSelection(session.workspace.selectedId,contextFocus);
    else if(changed&&contextSelected&&spatial()){
      const node=(transition.target??viewport.scene).byId.get(session.workspace.selectedId);
      if(node){const target=accommodateSelection(camera,node);if(Math.hypot(target.x-camera.x,target.y-camera.y)>1)cameraMotion.start(target,performance.now(),reducedMotion.matches?0:320);}
    }
    invalidate();
  }
};
observeViewport({canvas,surface:companySurface,panels:[byId('navigation-panel')],
  reducedMotion,resize,invalidate});
document.addEventListener('visibilitychange',()=>{
  currentForce()?.resetClock();transition.resetMotionClock();cameraMotion.resetClock();explorationMotion.resetClock();contextToolbar.resetMotionClock();
  for(const map of Object.values(atlas.maps)){map.motion.resetClock();map.exploration.resetClock();if(!document.hidden&&map.active)map.invalidate();}
  if(document.hidden)viewport.cancelFrame();else viewport.invalidate();
});
reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches){layerMorph.cancel();transition.finishImmediately();cameraMotion.finishImmediately();explorationMotion.finishImmediately();for(const map of Object.values(atlas.maps)){map.motion.finishImmediately();map.exploration.finishImmediately();if(map.active)map.invalidate();}}viewport.invalidate();});
loadDemo();
