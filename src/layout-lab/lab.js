import {Camera} from '../canvas/camera.js';
import {CanvasRenderer} from '../canvas/renderer.js';
import {ProjectionTransition} from '../canvas/morph.js';
import {ViewportRuntime} from '../canvas/viewport-runtime.js';
import {bindCanvas} from '../canvas/interaction.js';
import {StructureScenes,structureMotionStrategy} from '../canvas/structure-scenes.js';
import {IslandDrag} from '../canvas/island-drag.js';
import {readCanvasTheme} from '../presentation/theme.js';
import {createLaboratoryWorkspace} from './workspace-fixtures.js';

// This is the current Structure candidate, not a solver selector.
// The old coordinate-controlled experiments run only in automated tests.
const VIEW='radial',OPTIONS={islands:true};
const byId=id=>document.getElementById(id),canvas=byId('lab-canvas'),camera=new Camera();
const renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
const motion=matchMedia('(prefers-reduced-motion: reduce)'),scenes=new StructureScenes();
let workspace,target,dragBinding,activeDrag=null,pendingDrag=null,resetting=false;
const invalidate=()=>viewport.invalidate();
const viewport=new ViewportRuntime(camera,{draw:now=>{
 if(document.hidden)return false;
 const active=activeDrag?advanceDrag(now):transition.active?transition.advance(now):(draw(now),false);
 return active||viewport.motion.active||renderer.labelsAnimating;
}});
const transition=new ProjectionTransition(viewport,{draw,onComplete:report=>{
 canvas.dataset.transition='idle';resetting=false;
 target=viewport.scene;
 if(report.relaxation?.status==='blocked'){
  // Keep the accepted, actually displayed disclosure state after a failed solve.
  const opened=new Set(target.edges.filter(e=>(e.from.opacity??1)>0&&(e.to.opacity??1)>0).map(e=>e.from.id));
  for(const n of target.nodes)if(n.childCount>0&&(n.opacity??1)>0&&workspace.isCollapsed(n.id)===opened.has(n.id))workspace.toggle(n.id);
  if(workspace.selectedId&&!target.byId.has(workspace.selectedId))workspace.deselect();
  status('Not enough clear space. Move a nearby node and try again.');
 }
 sync();
}});
canvas.dataset.transition='idle';
function status(message=''){byId('lab-status').textContent=message;}
function sync(){
 const node=target?.byId.get(workspace?.selectedId);
 const disclose=byId('disclose');
 disclose.hidden=!node?.childCount;
 disclose.disabled=resetting;
 disclose.textContent=node&&workspace.isCollapsed(node.id)?'Expand':'Collapse';
 disclose.setAttribute('aria-expanded',String(Boolean(node&&!workspace.isCollapsed(node.id))));
}
function draw(now){
 viewport.motion.advance(now);
 if(viewport.scene)renderer.draw(viewport.scene,viewport.index,camera,workspace?.selectedId,{now,reducedMotion:motion.matches});
}
function flushDrag(){
 if(!pendingDrag||!activeDrag)return;
 const {dx,dy}=pendingDrag;pendingDrag=null;
 activeDrag.preview(dx,dy);
}
function advanceDrag(now){
 flushDrag();
 const active=activeDrag.advance(now);
 if(viewport.scene!==activeDrag.scene)viewport.setScene(activeDrag.scene);
 draw(now);return active;
}
function fitPose(scene){
 const result=new Camera();
 result.fit(scene.bounds,viewport.width,viewport.height,Math.min(64,viewport.width*.1,viewport.height*.1));
 result.scale=Math.min(1.3,result.scale);
 result.center((scene.bounds.minX+scene.bounds.maxX)/2,(scene.bounds.minY+scene.bounds.maxY)/2,viewport.width,viewport.height);
 return result;
}
function fit(){
 if(!viewport.scene)return;
 transition.releaseCamera();
 viewport.focus(fitPose(viewport.scene),performance.now(),motion.matches);invalidate();
}
function present(scene,strategy,cameraTarget={...camera}){
 target=scene;viewport.motion.cancel();
 if(!viewport.scene){
  viewport.setScene(scene);Object.assign(camera,cameraTarget);
  canvas.dataset.transition='idle';resetting=false;sync();invalidate();return;
 }
 canvas.dataset.transition='running';
 transition.start(scene,cameraTarget,{duration:motion.matches?0:450,strategy});
 sync();invalidate();
}
function reset(){
 dragBinding?.cancelDrag();transition.cancel();status();scenes.clear();
 workspace=createLaboratoryWorkspace('playground');workspace.deselect();
 const scene=scenes.build(workspace,VIEW,'initial',OPTIONS);
 if(!scene){status('Initial layout could not be placed.');return;}
 resetting=Boolean(viewport.scene);
 present(scene,structureMotionStrategy(VIEW,'initial',OPTIONS),fitPose(scene));
}
function select(id){
 if(resetting)return null;
 if(!id){workspace.deselect();sync();invalidate();return null;}
 if(!target?.byId.has(id)||!workspace.select(id))return null;
 sync();invalidate();return id;
}
function disclose(id=workspace.selectedId){
 if(resetting||!id||!target?.byId.get(id)?.childCount)return;
 dragBinding?.cancelDrag();status();
 let scene;
 if(!workspace.toggle(id,()=>{
  scene=scenes.build(workspace,VIEW,'branch',OPTIONS);return Boolean(scene);
 }))return;
 if(workspace.selectedId&&!scene.byId.has(workspace.selectedId))workspace.select(id);
 present(scene,structureMotionStrategy(VIEW,'branch',OPTIONS));
}
function hit(point,options){return viewport.pick(point,{...options,target});}
function beginDrag(candidate){
 if(resetting||transition.active||!target?.byId.has(candidate.id))return null;
 select(candidate.id);status();
 const drag=new IslandDrag(viewport.scene,workspace.organization,candidate.id,candidate.single);
 activeDrag=drag;
 viewport.setScene(drag.scene);
 const restore=()=>{
  activeDrag=null;pendingDrag=null;drag.cancel();
  // Neighboring islands may already have moved; cancellation explains
  // their return with the same transition as an audited drop.
  present(drag.original,structureMotionStrategy(VIEW,'layout',OPTIONS));
 };
 return {
  move:(dx,dy)=>{pendingDrag={dx,dy};},
  cancel:restore,
  finish:()=>{
   flushDrag();
   if(Math.hypot(drag.dx,drag.dy)*camera.scale<4){restore();return;}
   activeDrag=null;
   const result=drag.finish();
   for(const pin of result.placements)workspace.layoutFor(VIEW).set(pin);
   if(!result.accepted)status('No clear drop position. Try moving the node farther away.');
   // Start the correction from the displayed drop, never a new cold layout.
   present(result.scene,structureMotionStrategy(VIEW,'layout',OPTIONS));
  }
 };
}
byId('reset').addEventListener('click',reset);
byId('fit').addEventListener('click',fit);
byId('disclose').addEventListener('click',()=>disclose());
dragBinding=bindCanvas(canvas,{camera,invalidate,
 enabled:()=>!resetting&&Boolean(workspace),
 beginManipulation:()=>{viewport.motion.cancel();transition.releaseCamera();},
 dragCandidate:(point,options)=>{
  if(transition.active)return null;
  const n=hit(point,options);return n?{id:n.id,single:options.single}:null;
 },
 beginNodeDrag:beginDrag,
 pick:(point,options)=>select(hit(point,options)?.id),
 focus:disclose,deselect:()=>select(null)
});
function resize(){
 if(viewport.resize(canvas.clientWidth,canvas.clientHeight))transition.releaseCamera();
 renderer.resize(viewport.width,viewport.height,devicePixelRatio);invalidate();
}
new ResizeObserver(resize).observe(canvas);
motion.addEventListener('change',()=>{if(motion.matches)transition.finishImmediately();invalidate();});
document.addEventListener('visibilitychange',()=>{
 transition.resetMotionClock();activeDrag?.resetClock();
 if(document.hidden)viewport.cancelFrame();else invalidate();
});
resize();reset();
