import {Camera} from '../canvas/camera.js';
import {CanvasRenderer} from '../canvas/renderer.js';
import {ViewportRuntime} from '../canvas/viewport-runtime.js';
import {bindCanvas} from '../canvas/interaction.js';
import {structureMarkerRadius} from '../canvas/labels.js';
import {ForceStructure} from '../canvas/force-structure.js';
import {readCanvasTheme} from '../presentation/theme.js';
import {createPhysicsWorkspace} from './fixture.js';
import {descendantMarkerSize} from './descendant-marker-size.js';

const byId=id=>document.getElementById(id);
const canvas=byId('lab-canvas'),camera=new Camera();
const renderer=new CanvasRenderer(canvas,readCanvasTheme(document.documentElement));
const motion=matchMedia('(prefers-reduced-motion: reduce)');
let structure,workspace,dragBinding;
const viewport=new ViewportRuntime(camera,{draw:now=>{
 if(document.hidden||!structure)return false;
 const steps=motion.matches?0:structure.advance(now);
 if(steps)updateScene();
 viewport.motion.advance(now);
 renderer.draw(viewport.scene,viewport.index,camera,workspace.selectedId,{now,reducedMotion:motion.matches});
 return !motion.matches||viewport.motion.active||renderer.labelsAnimating;
}});
const invalidate=()=>viewport.invalidate();
function updateScene(){viewport.setScene(structure.scene());}
function sync(){
 const id=workspace.selectedId,n=viewport.scene.byId.get(id);
 const disclose=byId('disclose'),pin=byId('pin');
 disclose.hidden=!n?.childCount;
 disclose.textContent=n?.collapsed?'Expand':'Collapse';
 disclose.setAttribute('aria-expanded',String(Boolean(n?.childCount&&!n.collapsed)));
 pin.disabled=!n;
 pin.textContent=n&&structure.isPinned(id)?'Unpin':'Pin';
 pin.setAttribute('aria-pressed',String(Boolean(n&&structure.isPinned(id))));
 byId('lab-status').textContent=n?n.name+' · '+workspace.organization.descendantCount(id)+' descendants'+(n.pinned?' · Pinned':''):'';
}
function changed({settle=false}={}){
 if(settle&&motion.matches)structure.settle();
 updateScene();sync();invalidate();
}
function fit(){
 if(!viewport.scene)return;
 const target=new Camera();
 target.fit(viewport.scene.bounds,viewport.width,viewport.height,Math.min(64,viewport.width*.1,viewport.height*.1));
 target.scale=Math.min(1.3,target.scale);
 const b=viewport.scene.bounds;target.center((b.minX+b.maxX)/2,(b.minY+b.maxY)/2,viewport.width,viewport.height);
 viewport.focus(target,performance.now(),motion.matches);invalidate();
}
function reset(){
 dragBinding?.cancelDrag();viewport.motion.cancel();
 workspace=createPhysicsWorkspace();structure=new ForceStructure(workspace,'radial',{markerSize:(node,org)=>descendantMarkerSize(org.descendantCount(node.id))});
 structure.settle();renderer.resetLabels();changed();fit();
}
function select(id){
 if(id&&viewport.scene.byId.has(id))workspace.select(id);else workspace.deselect();
 sync();invalidate();return workspace.selectedId;
}
function toggle(id=workspace.selectedId){
 if(id&&structure.toggle(id))changed({settle:true});
}
function pin(id=workspace.selectedId){
 if(!id)return;
 if(structure.isPinned(id))structure.unpin(id);else structure.pin(id);
 changed({settle:true});
}
function hit(point,options){
 return viewport.pick(point,{...options,radiusOf:n=>structureMarkerRadius(n,camera.scale)/camera.scale});
}
function beginDrag({id}){
 select(id);
 if(!structure.beginDrag(id))return {move(){},cancel(){},finish(){}};
 let x=0,y=0;
 const finish=()=>{structure.endDrag();changed({settle:true});};
 return {move(dx,dy){structure.dragBy(dx-x,dy-y);x=dx;y=dy;changed();},cancel:finish,finish};
}
dragBinding=bindCanvas(canvas,{camera,invalidate,
 enabled:()=>Boolean(structure),
 beginManipulation:()=>viewport.motion.cancel(),
 dragCandidate:(point,options)=>{const n=hit(point,options);return n?{id:n.id}:null;},
 beginNodeDrag:beginDrag,pick:(point,options)=>select(hit(point,options)?.id),focus:toggle,deselect:()=>select(null)
});
canvas.addEventListener('contextmenu',event=>{
 event.preventDefault();const r=canvas.getBoundingClientRect();
 const n=hit({x:event.clientX-r.left,y:event.clientY-r.top},{minOpacity:.5});
 if(n){select(n.id);pin(n.id);}
});
canvas.addEventListener('keydown',event=>{
 if(event.key.toLowerCase()==='p'){event.preventDefault();pin();}
 if(event.key==='Enter'){event.preventDefault();toggle();}
});
byId('disclose').addEventListener('click',()=>toggle());
byId('pin').addEventListener('click',()=>pin());
byId('fit').addEventListener('click',fit);
byId('reset').addEventListener('click',reset);
function resize(){viewport.resize(canvas.clientWidth,canvas.clientHeight);renderer.resize(viewport.width,viewport.height,devicePixelRatio);invalidate();}
new ResizeObserver(resize).observe(canvas);
motion.addEventListener('change',()=>{structure?.resetClock();if(motion.matches)changed({settle:true});else invalidate();});
document.addEventListener('visibilitychange',()=>{
 structure?.resetClock();viewport.motion.resetClock();
 if(document.hidden)viewport.cancelFrame();else invalidate();
});
resize();reset();
