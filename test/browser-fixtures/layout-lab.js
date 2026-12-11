import {Camera} from '../../src/canvas/camera.js';
import {CanvasRenderer} from '../../src/canvas/renderer.js';
import {ProjectionTransition} from '../../src/canvas/morph.js';
import {ViewportRuntime} from '../../src/canvas/viewport-runtime.js';
import {bindCanvas} from '../../src/canvas/interaction.js';
import {incrementalDisclosure} from '../../src/canvas/incremental-disclosure.js';
import {packIslandScene,createStructuralIslandPlan,projectStructuralIslandPlan} from '../../src/canvas/island-placement.js';
import {displayedBaseline} from '../../src/canvas/live-disclosure-motion.js';
import {readCanvasTheme} from '../../src/presentation/theme.js';
import {fixture,sceneFor,initialExpanded} from '../../src/layout-lab/fixtures.js';
import {drawIslandOverlay} from '../../src/layout-lab/island-overlay.js';
import {StructureScenes,structureMotionStrategy} from '../../src/canvas/structure-scenes.js';
import {createLaboratoryWorkspace} from '../../src/layout-lab/workspace-fixtures.js';

const byId=id=>document.getElementById(id),canvas=byId('lab-canvas'),camera=new Camera();
const theme=readCanvasTheme(document.documentElement);
const renderer=new CanvasRenderer(canvas,theme);
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let f,scene,expanded=false,liveBefore=null,solveMs=0,lastMetrics=-Infinity,islandIntent=false,strictFixture=false,structuralPlan=null,openBranches=new Set(),selectedId='parent',resetStrategy=null,resetting=false,resetFailed=false,workspace=null,intentScene=null;
const structureScenes=new StructureScenes();
const strategyChoice=()=>byId('motion-strategy').value;
const integrated=()=>['structure','structure-islands'].includes(strategyChoice());
const candidate=()=>strategyChoice()==='structure-islands';
const dynamic=()=>integrated()||strategyChoice()==='island-dynamic';
const islandMode=()=>candidate()||['island-dynamic','island-force'].includes(strategyChoice());
const structureView=()=>byId('structure-view').value;
const branchScene=()=>integrated()?intentScene:sceneFor(f,openBranches);
const branchOpen=id=>integrated()?!workspace?.isCollapsed(id):openBranches.has(id);
const viewport=new ViewportRuntime(camera,{draw:now=>{
 if(document.hidden)return false;
 const active=transition.active?transition.advance(now):(draw(now),false);
 return active||viewport.motion.active||renderer.labelsAnimating;
}});
const transition=new ProjectionTransition(viewport,{draw,onComplete:report=>{
 canvas.dataset.transition='idle';
 if(resetting){resetting=false;byId('branch-target').disabled=false;if(dynamic())syncBranchControl();}
 byId('motion-time').textContent=report.discardedMs===undefined?'—':report.discardedMs.toFixed(1)+' ms';
 byId('motion-steps').textContent=report.maxSteps===undefined?'—':String(report.maxSteps);
 if(report.relaxation){
  scene=viewport.scene;
  if(islandIntent&&report.relaxation.status!=='settled'){
   if(integrated()){
    // Reconcile visible navigation only after an experimental blocked solve.
    // Hidden descendants retain their remembered disclosure state.
    const opened=new Set(scene.edges.filter(e=>(e.from.opacity??1)>0&&(e.to.opacity??1)>0).map(e=>e.from.id));
    for(const n of scene.nodes)if(n.childCount>0&&(n.opacity??1)>0&&workspace.isCollapsed(n.id)===opened.has(n.id))workspace.toggle(n.id);
    intentScene=scene;
   }else if(dynamic())openBranches=new Set(scene.edges.filter(e=>(e.from.opacity??1)>0&&(e.to.opacity??1)>0).map(e=>e.from.id));
   else expanded=f.entering.every(n=>scene.byId.has(n.id)&&(scene.byId.get(n.id).opacity??1)>0);
  }
  if(dynamic())syncBranchControl();
  metrics(solveMs);
  byId('solver-state').textContent=report.relaxation.status;
  byId('solver-detail').textContent=report.relaxation.ticks+' ticks · '+report.relaxation.maxResidual.toFixed(3)+' residual · '+(report.p95CpuMs??0).toFixed(2)+' ms p95 update/draw';
 }else if(integrated()){
  scene=viewport.scene;metrics(solveMs);
  byId('solver-state').textContent=scene.disclosure?.conflicts?.length?'blocked':'settled';
  byId('solver-detail').textContent=(report.p95CpuMs??0).toFixed(2)+' ms p95 update/draw';
 }
}});
canvas.dataset.transition='idle';
function draw(now){
 viewport.motion.advance(now);
 if(viewport.scene)renderer.draw(viewport.scene,viewport.index,camera,dynamic()?selectedId:'parent',{now,reducedMotion:motion.matches});
 if(viewport.scene&&islandMode()&&byId('island-outlines').checked&&(!transition.active||islandIntent))
  drawIslandOverlay(canvas,viewport.scene,camera,theme,{plan:structuralPlan,selectedId:dynamic()?selectedId:'parent'});
 if(transition.active&&liveBefore&&viewport.scene?.relaxation&&now-lastMetrics>=150){
  lastMetrics=now;scene=transition.target;metrics(solveMs);
 }
}
function invalidate(){viewport.invalidate();}
function fit(){
 const target=new Camera();
 target.fit((transition.target??scene).bounds,viewport.width,viewport.height,Math.min(36,viewport.width*.08,viewport.height*.08));
 transition.releaseCamera();
 viewport.focus(target,performance.now(),motion.matches);invalidate();
}
function localView(){
 const target=new Camera();
 if(integrated()&&workspace){
  const org=workspace.organization,bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const n of scene.nodes){
   if(org.rootOf(n.id)!==org.rootId)continue;
   bounds.minX=Math.min(bounds.minX,n.x-n.radius);bounds.minY=Math.min(bounds.minY,n.y-n.radius);
   bounds.maxX=Math.max(bounds.maxX,n.x+n.radius);bounds.maxY=Math.max(bounds.maxY,n.y+n.radius);
  }
  if(Number.isFinite(bounds.minX)){
   target.fit(bounds,viewport.width,viewport.height,Math.min(64,viewport.width*.12,viewport.height*.12));
   target.scale=Math.min(1.3,target.scale);
   target.center((bounds.minX+bounds.maxX)/2,(bounds.minY+bounds.maxY)/2,viewport.width,viewport.height);
   return target;
  }
 }
 if(structuralPlan){
  // Fit the connected local family, including hidden slots, without the
  // unrelated remote stress island shrinking the area under examination.
  const local=new Set(['root']),bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const b of structuralPlan.bodies){
   if(b.parentBodyId!==null&&local.has(b.parentBodyId))local.add(b.id);
   if(!local.has(b.id))continue;
   bounds.minX=Math.min(bounds.minX,b.x-b.radius);bounds.minY=Math.min(bounds.minY,b.y-b.radius);
   bounds.maxX=Math.max(bounds.maxX,b.x+b.radius);bounds.maxY=Math.max(bounds.maxY,b.y+b.radius);
  }
  if(Number.isFinite(bounds.minX)){
   target.fit(bounds,viewport.width,viewport.height,Math.min(36,viewport.width*.08,viewport.height*.08));
   target.scale=Math.min(1.3,target.scale);
   target.center((bounds.minX+bounds.maxX)/2,(bounds.minY+bounds.maxY)/2,viewport.width,viewport.height);
   return target;
  }
 }
 target.scale=Math.min(1.3,viewport.width/430,viewport.height/350);
 const parent=scene?.byId.get('parent');
 target.center(parent?.x??0,parent?.y??0,viewport.width,viewport.height);return target;
}
/** The intended endpoint is solver state, never the source of the next morph.
 * ProjectionTransition always starts from the actual displayed viewport scene. */
function present(target,cameraTarget={...camera},options={}){
 viewport.motion.cancel();
 if(!viewport.scene){viewport.setScene(target);Object.assign(camera,cameraTarget);invalidate();if(integrated())byId('solver-state').textContent='settled';return;}
 canvas.dataset.transition='running';
 byId('motion-time').textContent='—';byId('motion-steps').textContent='—';
 const selected=byId('motion-strategy').value;
 const strategy=options.previous?'live-pd':integrated()?structureMotionStrategy(structureView(),'initial'):['live-pd','island-force','island-dynamic'].includes(selected)?'endpoint-pd':selected;
 transition.start(target,cameraTarget,{duration:motion.matches?0:450,strategy,...options});
 if(options.previous||options.strategy==='island-force')scene=transition.target;
 invalidate();
}
function metrics(elapsed=0){
 let d=scene.disclosure??{movedCount:0,maxDisplacement:0,conflicts:[]};
 if(liveBefore&&scene.relaxation){
  d={movedCount:0,maxDisplacement:0,conflicts:scene.relaxation.conflicts};
  for(const n of scene.nodes){
   const old=liveBefore.byId.get(n.id);if(!old)continue;
   const distance=Math.hypot(n.x-old.x,n.y-old.y);
   if(distance>1e-6)d.movedCount++;
   d.maxDisplacement=Math.max(d.maxDisplacement,distance);
  }
  byId('solver-state').textContent=transition.active?'running':scene.relaxation.status;
  byId('solver-detail').textContent=(scene.relaxation.phase?scene.relaxation.phase+' · ':'')+scene.relaxation.activeGroups+' active · '+scene.relaxation.ticks+' ticks · '+scene.relaxation.maxResidual.toFixed(3)+' residual';
 }else{
  byId('solver-state').textContent='—';byId('solver-detail').textContent='—';
 }
 byId('moved').textContent=String(d.movedCount);
 byId('distance').textContent=d.maxDisplacement.toFixed(2);
 byId('conflicts').textContent=String(d.conflicts.length);
 byId('time').textContent=elapsed.toFixed(2)+' ms';
 byId('visible').textContent=String(scene.nodes.filter(n=>(n.opacity??1)>0).length);
 const isOpen=dynamic()?branchOpen(selectedId):expanded;
 byId('disclose').textContent=isOpen?'Collapse':'Expand';
 byId('disclose').setAttribute('aria-expanded',String(isOpen));
}
function syncBranchControl(){
 const control=byId('branch-target');
 const target=branchScene(),branches=(target?.nodes??[]).filter(n=>n.childCount>0);
 if(!branches.some(n=>n.id===selectedId))selectedId=branches[0]?.id??null;
 control.replaceChildren(...branches.map(n=>new Option(n.name,n.id)));
 if(integrated()&&selectedId)workspace.select(selectedId);
 control.value=selectedId??'';byId('disclose').disabled=!selectedId||resetting||resetFailed;
}
function selectBranch(id){
 if(!dynamic()||resetting||resetFailed||!branchScene()?.byId.get(id)?.childCount)return null;
 selectedId=id;if(integrated())workspace.select(id);syncBranchControl();metrics(solveMs);invalidate();return id;
}
function reset(){
 const started=performance.now();
 resetting=false;resetFailed=false;
 expanded=false;liveBefore=null;islandIntent=false;
 strictFixture=islandMode();resetStrategy=byId('motion-strategy').value;
 byId('branch-controls').hidden=!dynamic();byId('outline-controls').hidden=!strictFixture;selectedId='parent';
 byId('structure-controls').hidden=!integrated();byId('layout-controls').hidden=integrated()&&!candidate();
 workspace=null;intentScene=null;structureScenes.clear();
 structuralPlan=null;
 // Integrated modes do not construct a coordinate-based fixture scene.
 // Only the isolated experiments consume its marker templates.
 f=integrated()?null:fixture(byId('scenario').value,{island:strictFixture});
 openBranches=f?initialExpanded(f):new Set();
 const raw=f?sceneFor(f,dynamic()?openBranches:false):null;
 if(integrated()){
  workspace=createLaboratoryWorkspace(byId('scenario').value);
  scene=structureScenes.build(workspace,structureView(),'initial',{islands:candidate(),mode:byId('layout-policy').value});
  if(!scene){byId('solver-state').textContent='blocked';byId('solver-detail').textContent='Shared island placement could not certify this initial layout.';byId('conflicts').textContent='1';resetFailed=true;byId('disclose').disabled=true;return;}
  intentScene=scene;
 }else if(dynamic()){
  const packed=packIslandScene(raw,{mode:byId('layout-policy').value});
  if(!packed.scene){byId('solver-state').textContent='blocked';byId('solver-detail').textContent=packed.conflicts.map(c=>c.kind).join(', ');byId('conflicts').textContent=String(packed.conflicts.length);resetFailed=true;byId('disclose').disabled=true;return;}
  scene=packed.scene;
 }else if(strictFixture){
  const packed=createStructuralIslandPlan(sceneFor(f,true),{mode:byId('layout-policy').value});
  if(!packed.plan){
   byId('solver-state').textContent='blocked';byId('solver-detail').textContent=packed.conflicts.map(c=>c.kind).join(', ');
   byId('conflicts').textContent=String(packed.conflicts.length);resetFailed=true;byId('disclose').disabled=true;return;
  }
  structuralPlan=packed.plan;
  scene=projectStructuralIslandPlan(structuralPlan,raw);
 }else scene=raw;
 resetting=dynamic()&&Boolean(viewport.scene);byId('branch-target').disabled=resetting;
 byId('disclose').disabled=resetting;if(dynamic())syncBranchControl();
 solveMs=strictFixture||integrated()?performance.now()-started:0;
 metrics(solveMs);present(scene,localView());
}
function discloseShared(){
 if(!selectedId)return;
 const t=performance.now(),view=structureView(),mode=byId('layout-policy').value,islands=candidate();
 let target;
 const accepted=workspace.toggle(selectedId,()=>{
  target=structureScenes.build(workspace,view,'branch',{islands,mode,rejectTerritory:true});
  return Boolean(target);
 });
 if(!accepted){
  byId('solver-state').textContent='blocked';byId('solver-detail').textContent='Shared Structure rejected the disclosure.';return;
 }
 intentScene=target;syncBranchControl();
 islandIntent=islands;
 liveBefore=islands?displayedBaseline(viewport.scene,viewport.scene):null;
 lastMetrics=-Infinity;
 if(!islands)scene=target;
 present(target,{...camera},{strategy:structureMotionStrategy(view,'branch',{islands}),mode});
 solveMs=performance.now()-t;metrics(solveMs);
}
function disclose(){
 if(resetting||resetFailed)return;
 if(integrated()){discloseShared();return;}
 const before=scene,t=performance.now(),mode=byId('layout-policy').value;
 const wasLive=Boolean(liveBefore);
 if(dynamic()){
  if(!selectedId)return;
  if(openBranches.has(selectedId))openBranches.delete(selectedId);else openBranches.add(selectedId);
  syncBranchControl();
 }else expanded=!expanded;
 const raw=sceneFor(f,dynamic()?openBranches:expanded);
 const target=structuralPlan?projectStructuralIslandPlan(structuralPlan,raw):raw;
 islandIntent=islandMode();
 if(islandIntent){
  liveBefore=displayedBaseline(viewport.scene,viewport.scene);lastMetrics=-Infinity;
  present(target,{...camera},{strategy:'island-force',mode});
  solveMs=performance.now()-t;metrics(solveMs);
 }else if(byId('motion-strategy').value==='live-pd'){
  // Semantic previous scene supplies membership; the visible frame
  // supplies survivor positions. In-flight exits are not physical bodies.
  liveBefore=displayedBaseline(before,viewport.scene);lastMetrics=-Infinity;
  present(target,{...camera},{previous:before,mode});
  solveMs=performance.now()-t;metrics(solveMs);
 }else{
  const baseline=wasLive&&transition.active?displayedBaseline(before,viewport.scene):before;
  liveBefore=null;scene=incrementalDisclosure(baseline,target,{mode});
  metrics(performance.now()-t);present(scene);
 }
}
byId('scenario').addEventListener('change',reset);
// Crossing into/out of island mode changes initial ownership and geometry.
// Rebuild the closed fixture through the existing animated reset path.
byId('motion-strategy').addEventListener('change',()=>{
 const previousIntegrated=['structure','structure-islands'].includes(resetStrategy);
 if(integrated()||previousIntegrated||islandMode()!==strictFixture||(strictFixture&&resetStrategy!==strategyChoice()))reset();
});
// Other strategy choices apply on the next disclosure.
byId('layout-policy').addEventListener('change',reset);
byId('structure-view').addEventListener('change',reset);
byId('reset').addEventListener('click',reset);
byId('fit').addEventListener('click',fit);
byId('disclose').addEventListener('click',disclose);
byId('island-outlines').addEventListener('change',invalidate);
byId('branch-target').addEventListener('change',e=>selectBranch(e.target.value));
bindCanvas(canvas,{camera,invalidate,pick:(point,{touch})=>{
 if(!dynamic())return null;
 const n=viewport.pick(point,{touch,target:branchScene(),eligible:n=>n.childCount>0});
 return n&&selectBranch(n.id);
},focus:id=>{if(dynamic()&&selectBranch(id))disclose();},beginManipulation:()=>{
 viewport.motion.cancel();transition.releaseCamera();
}});
function resize(){
 if(viewport.resize(canvas.clientWidth,canvas.clientHeight))transition.releaseCamera();
 renderer.resize(viewport.width,viewport.height,devicePixelRatio);invalidate();
}
new ResizeObserver(resize).observe(canvas);
motion.addEventListener('change',()=>{if(motion.matches)transition.finishImmediately();invalidate();});
document.addEventListener('visibilitychange',()=>{
 transition.resetMotionClock();
 if(document.hidden)viewport.cancelFrame();else invalidate();
});
resize();reset();
