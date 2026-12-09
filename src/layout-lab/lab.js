import {Camera} from '../canvas/camera.js';
import {CanvasRenderer} from '../canvas/renderer.js';
import {SpatialIndex} from '../canvas/spatial.js';
import {SceneMorph} from '../canvas/morph.js';
import {bindCanvas} from '../canvas/interaction.js';
import {incrementalDisclosure} from '../canvas/incremental-disclosure.js';
import {readCanvasTheme} from '../presentation/theme.js';
import {fixture,sceneFor} from './fixtures.js';

const byId=id=>document.getElementById(id),canvas=byId('lab-canvas'),camera=new Camera();
const renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let f,scene,index,expanded=false,frame=0,morph=null,start=0,width=1,height=1;
function render(now=performance.now()){
 frame=0;
 if(morph){
  const progress=motion.matches?1:Math.min(1,(now-start)/360),t=progress*progress*(3-2*progress);
  const sample=morph.sample(t);
  renderer.draw(sample,progress===1?index:morph.index,camera,'parent',{now,reducedMotion:motion.matches});
  if(progress<1){invalidate();return;}
  morph=null;
 }else renderer.draw(scene,index,camera,'parent',{now,reducedMotion:motion.matches});
 if(renderer.labelsAnimating)invalidate();
}
function invalidate(){if(!frame)frame=requestAnimationFrame(render);}
function fit(){
 const bounds=scene.bounds;
 camera.fit(bounds,width,height,Math.min(36,width*.08,height*.08));invalidate();
}
function localView(){
 // Large fixtures still open at the expansion neighborhood, not an
 // unreadable fit of ten thousand distant markers. Fit remains explicit.
 camera.scale=Math.min(1.3,width/430,height/350);camera.center(0,0,width,height);invalidate();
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
 morph=null;expanded=false;f=fixture(byId('scenario').value);scene=sceneFor(f,false);
 index=new SpatialIndex(scene.nodes);renderer.resetLabels();metrics();localView();
}
function disclose(){
 const before=scene,t=performance.now();expanded=!expanded;
 scene=incrementalDisclosure(before,sceneFor(f,expanded));
 const elapsed=performance.now()-t;index=new SpatialIndex(scene.nodes);
 morph=new SceneMorph(before,scene);start=performance.now();metrics(elapsed);invalidate();
}
byId('scenario').addEventListener('change',reset);
byId('reset').addEventListener('click',reset);
byId('fit').addEventListener('click',fit);
byId('disclose').addEventListener('click',disclose);
bindCanvas(canvas,{camera,invalidate,pick:()=>null,focus:()=>{}});
function resize(){
 const old=camera.screenToWorld(width/2,height/2);
 width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight);
 renderer.resize(width,height,devicePixelRatio);camera.center(old.x,old.y,width,height);invalidate();
}
new ResizeObserver(resize).observe(canvas);
resize();reset();
