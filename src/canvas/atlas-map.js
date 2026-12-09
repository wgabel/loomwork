import {Camera} from './camera.js';
import {SpatialIndex} from './spatial.js';
import {bindCanvas} from './interaction.js';
import {drawAtlas} from './atlas-renderer.js';
import {focusCamera} from './atlas-focus.js';
import {CameraMotion,FOCUS_DURATION} from './camera-motion.js';
import {LabelMotion} from './label-motion.js';
import {readCanvasExclusions} from '../presentation/dom.js';

/** Reuses the camera, pointer adapter and spatial index, with a different projection/drawing adapter. */
export class AtlasMap {
  constructor(canvas,output,kind,theme,onSelect,canSelect=()=>true){
    this.canvas=canvas;this.output=output;this.kind=kind;this.theme=theme;this.onSelect=onSelect;this.canSelect=canSelect;
    this.ctx=canvas.getContext('2d',{alpha:false});this.camera=new Camera();this.motion=new CameraMotion(this.camera,state=>{canvas.dataset.cameraTransition=state;});canvas.dataset.cameraTransition='idle';this.width=1;this.height=1;
    this.scene=null;this.selectedId=null;this.frame=0;this.initial=true;
    this.labelMotion=new LabelMotion();this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    this.surface=canvas.closest('.atlas-surface');
    this.exclusions=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, #navigation-panel, #inspector-panel, .atlas-landmarks [data-landmark]'),...this.surface.querySelectorAll('.canvas-controls, .atlas-context-label')];
    this.reducedMotion.addEventListener('change',()=>this.invalidate());
    new MutationObserver(()=>{if(!this.active)this.labelMotion.reset();this.invalidate();}).observe(this.surface,{attributes:true,attributeFilter:['data-position']});
    this.surface.addEventListener('transitionend',event=>{if(event.target===this.surface)this.invalidate();});
    const panels=new MutationObserver(()=>{if(this.active)this.invalidate();});
    for(const panel of document.querySelectorAll('#navigation-panel, #inspector-panel'))panels.observe(panel,{attributes:true,attributeFilter:['hidden']});
    bindCanvas(canvas,{camera:this.camera,invalidate:()=>this.invalidate(),beginManipulation:()=>this.cancelMotion(),pick:(point,options)=>this.pick(point,options),focus:point=>{if(this.kind!=='projects'){const node=this.pick(point);if(node)this.center(node,true);}}});
    new ResizeObserver(()=>this.resize()).observe(canvas);this.resize();
  }
  get active(){return this.surface.dataset.position==='active';}
  reset(){this.labelMotion.reset();this.cancelMotion();this.initial=true;this.selectedId=null;this.scene=null;this.invalidate();}
  resize(){
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    const changed=w!==this.width||h!==this.height,retarget=changed&&this.motion.active&&this.scene?.byId.get(this.selectedId);
    if(changed)this.cancelMotion();
    const center=this.camera.screenToWorld(this.width/2,this.height/2);
    this.width=w;this.height=h;this.dpr=Math.max(1,Math.min(2,window.devicePixelRatio));
    this.canvas.width=Math.round(w*this.dpr);this.canvas.height=Math.round(h*this.dpr);
    if(this.scene){if(this.initial)this.fit();else this.camera.center(center.x,center.y,w,h);}
    if(retarget)this.center(retarget,true);
    this.invalidate();
  }
  setScene(scene,{refit=false}={}){
    this.scene=scene;this.index=new SpatialIndex(scene.nodes);
    if(!scene.byId.has(this.selectedId))this.selectedId=null;
    if(this.initial||refit)this.fit();else this.invalidate();
  }
  fit(){
    if(!this.scene)return;this.cancelMotion();this.camera.fit(this.scene.bounds,this.width,this.height,Math.min(70,this.width*.12));this.initial=false;this.invalidate();
  }
  zoom(factor){this.cancelMotion();this.camera.zoomAt(this.width/2,this.height/2,factor);this.invalidate();}
  cancelMotion(){this.motion.cancel();}
  center(node,detail=false){
    const target=detail?focusCamera(this.scene,node,this.width,this.height,this.camera):new Camera();
    if(!detail){target.scale=this.camera.scale;target.center(node.x,node.y,this.width,this.height);}
    this.motion.start(target,performance.now(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:FOCUS_DURATION);this.invalidate();
  }
  clearSelection(){this.selectedId=null;this.fit();}
  select(id,{center=false}={}){
    const node=this.scene?.byId.get(id);if(!node||!this.canSelect(id))return false;this.selectedId=id;this.onSelect(node);if(center)this.center(node,true);this.invalidate();return true;
  }
  pick(point,options={}){
    if(!this.scene)return null;const p=this.camera.screenToWorld(point.x,point.y),scale=this.camera.scale;
    const node=this.index.hit(p.x,p.y,(options.touch?14:7)/scale,n=>this.kind==='notes'||n.kind==='project'||scale>=.18);
    if(node&&!this.select(node.id,{center:this.kind==='projects'}))return null;return node;
  }
  invalidate(){
    if(this.frame)return;
    this.frame=requestAnimationFrame(now=>{
      this.frame=0;
      this.motion.advance(now);
      const active=this.active;
      const reserved=active&&this.kind==='projects'?readCanvasExclusions(this.canvas,this.width,this.height,this.exclusions)??[]:[];
      drawAtlas(this.ctx,this.scene,this.index,this.camera,this.selectedId,this.width,this.height,this.dpr,this.theme,this.kind,{
        motion:this.labelMotion,now,reducedMotion:this.reducedMotion.matches||!active,reserved
      });
      this.output.textContent=Math.round(this.camera.scale*1000)/10+'%';
      if(this.motion.active||(active&&this.labelMotion.active))this.invalidate();
    });
  }
}
