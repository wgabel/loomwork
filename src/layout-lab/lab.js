import {Camera} from '../canvas/camera.js';
import {CanvasRenderer} from '../canvas/renderer.js';
import {ProjectionTransition} from '../canvas/morph.js';
import {ViewportRuntime} from '../canvas/viewport-runtime.js';
import {bindCanvas} from '../canvas/interaction.js';
import {incrementalDisclosure} from '../canvas/incremental-disclosure.js';
import {readCanvasTheme} from '../presentation/theme.js';
import {fixture,sceneFor} from './fixtures.js';

const byId=id=>document.getElementById(id),canvas=byId('lab-canvas'),camera=new Camera();
const renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let f,scene,expanded=false;
const viewport=new ViewportRuntime(camera,{draw:now=>{
 if(document.hidden)return false;
 const active=transition.active?transition.advance(now):(draw(now),false);
 return active||viewport.motion.active||renderer.labelsAnimating;
}});
const transition=new ProjectionTransition(viewport,{draw,onComplete:report=>{
 canvas.dataset.transition='idle';
 byId('motion-time').textContent=report.discardedMs===undefined?'—':report.discardedMs.toFixed(1)+' ms';
 byId('motion-steps').textContent=report.maxSteps===undefined?'—':String(report.maxSteps);
}});
canvas.dataset.transition='idle';
function draw(now){
 viewport.motion.advance(now);
 if(viewport.scene)renderer.draw(viewport.scene,viewport.index,camera,'parent',{now,reducedMotion:motion.matches});
}
function invalidate(){viewport.invalidate();}
function fit(){
 const target=new Camera();
 target.fit(scene.bounds,viewport.width,viewport.height,Math.min(36,viewport.width*.08,viewport.height*.08));
 transition.releaseCamera();
 viewport.focus(target,performance.now(),motion.matches);invalidate();
}
function localView(){
 const target=new Camera();
 target.scale=Math.min(1.3,viewport.width/430,viewport.height/350);
 target.center(0,0,viewport.width,viewport.height);return target;
}
/** The intended endpoint is solver state, never the source of the next morph.
 * ProjectionTransition always starts from the actual displayed viewport scene. */
function present(target,cameraTarget={...camera}){
 viewport.motion.cancel();
 if(!viewport.scene){viewport.setScene(target);Object.assign(camera,cameraTarget);invalidate();return;}
 canvas.dataset.transition='running';
 byId('motion-time').textContent='—';byId('motion-steps').textContent='—';
 transition.start(target,cameraTarget,{duration:motion.matches?0:450,strategy:byId('motion-strategy').value});
 invalidate();
}
function metrics(elapsed=0){
 const d=scene.disclosure??{movedCount:0,maxDisplacement:0,conflicts:[]};
 byId('moved').textContent=String(d.movedCount);
 byId('distance').textContent=d.maxDisplacement.toFixed(2);
 byId('conflicts').textContent=String(d.conflicts.length);
 byId('time').textContent=elapsed.toFixed(2)+' ms';
 byId('visible').textContent=String(scene.nodes.length);
 byId('disclose').textContent=expanded?'Collapse':'Expand';
 byId('disclose').setAttribute('aria-expanded',String(expanded));
}
function reset(){
 expanded=false;f=fixture(byId('scenario').value);scene=sceneFor(f,false);
 metrics();present(scene,localView());
}
function disclose(){
 const before=scene,t=performance.now();expanded=!expanded;
 scene=incrementalDisclosure(before,sceneFor(f,expanded));
 metrics(performance.now()-t);present(scene);
}
byId('scenario').addEventListener('change',reset);
// Strategy changes affect future transitions; rebase an active one on the
// currently displayed frame so the last intent still wins.
byId('motion-strategy').addEventListener('change',()=>{if(transition.active)present(scene);});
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
motion.addEventListener('change',()=>{if(transition.active)present(scene);else invalidate();});
document.addEventListener('visibilitychange',()=>{
 transition.resetMotionClock();
 if(document.hidden)viewport.cancelFrame();else invalidate();
});
resize();reset();
