import {Camera} from '../canvas/camera.js';
import {CanvasRenderer} from '../canvas/renderer.js';
import {ProjectionTransition} from '../canvas/morph.js';
import {ViewportRuntime} from '../canvas/viewport-runtime.js';
import {bindCanvas} from '../canvas/interaction.js';
import {incrementalDisclosure} from '../canvas/incremental-disclosure.js';
import {createStructuralIslandPlan,projectStructuralIslandPlan} from '../canvas/island-placement.js';
import {displayedBaseline} from '../canvas/live-disclosure-motion.js';
import {readCanvasTheme} from '../presentation/theme.js';
import {fixture,sceneFor} from './fixtures.js';

const byId=id=>document.getElementById(id),canvas=byId('lab-canvas'),camera=new Camera();
const renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let f,scene,expanded=false,liveBefore=null,solveMs=0,lastMetrics=-Infinity,islandIntent=false,strictFixture=false,structuralPlan=null;
const viewport=new ViewportRuntime(camera,{draw:now=>{
 if(document.hidden)return false;
 const active=transition.active?transition.advance(now):(draw(now),false);
 return active||viewport.motion.active||renderer.labelsAnimating;
}});
const transition=new ProjectionTransition(viewport,{draw,onComplete:report=>{
 canvas.dataset.transition='idle';
 byId('motion-time').textContent=report.discardedMs===undefined?'—':report.discardedMs.toFixed(1)+' ms';
 byId('motion-steps').textContent=report.maxSteps===undefined?'—':String(report.maxSteps);
 if(report.relaxation){
  scene=viewport.scene;
  if(islandIntent&&report.relaxation.status!=='settled')expanded=f.entering.every(n=>scene.byId.has(n.id)&&(scene.byId.get(n.id).opacity??1)>0);
  metrics(solveMs);
  byId('solver-state').textContent=report.relaxation.status;
  byId('solver-detail').textContent=report.relaxation.ticks+' ticks · '+report.relaxation.maxResidual.toFixed(3)+' residual · '+(report.p95CpuMs??0).toFixed(2)+' ms p95 update/draw';
 }
}});
canvas.dataset.transition='idle';
function draw(now){
 viewport.motion.advance(now);
 if(viewport.scene)renderer.draw(viewport.scene,viewport.index,camera,'parent',{now,reducedMotion:motion.matches});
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
 if(!viewport.scene){viewport.setScene(target);Object.assign(camera,cameraTarget);invalidate();return;}
 canvas.dataset.transition='running';
 byId('motion-time').textContent='—';byId('motion-steps').textContent='—';
 const selected=byId('motion-strategy').value;
 const strategy=options.previous?'live-pd':['live-pd','island-force'].includes(selected)?'endpoint-pd':selected;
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
 byId('disclose').textContent=expanded?'Collapse':'Expand';
 byId('disclose').setAttribute('aria-expanded',String(expanded));
}
function reset(){
 const started=performance.now();
 expanded=false;liveBefore=null;islandIntent=false;
 strictFixture=byId('motion-strategy').value==='island-force';
 f=fixture(byId('scenario').value,{island:strictFixture});
 const raw=sceneFor(f,false);
 structuralPlan=null;
 if(strictFixture){
  const packed=createStructuralIslandPlan(sceneFor(f,true),{mode:byId('layout-policy').value});
  if(!packed.plan){
   byId('solver-state').textContent='blocked';byId('solver-detail').textContent=packed.conflicts.map(c=>c.kind).join(', ');
   byId('conflicts').textContent=String(packed.conflicts.length);byId('disclose').disabled=true;return;
  }
  structuralPlan=packed.plan;
  scene=projectStructuralIslandPlan(structuralPlan,raw);
 }else scene=raw;
 byId('disclose').disabled=false;
 metrics(strictFixture?performance.now()-started:0);present(scene,localView());
}
function disclose(){
 const before=scene,t=performance.now(),mode=byId('layout-policy').value;
 const wasLive=Boolean(liveBefore);expanded=!expanded;
 const raw=sceneFor(f,expanded);
 const target=structuralPlan?projectStructuralIslandPlan(structuralPlan,raw):raw;
 islandIntent=byId('motion-strategy').value==='island-force';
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
 if((byId('motion-strategy').value==='island-force')!==strictFixture)reset();
});
// Other strategy choices apply on the next disclosure.
byId('layout-policy').addEventListener('change',reset);
byId('reset').addEventListener('click',reset);
byId('fit').addEventListener('click',fit);
byId('disclose').addEventListener('click',disclose);
bindCanvas(canvas,{camera,invalidate,pick:()=>null,focus:()=>{},beginManipulation:()=>{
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
