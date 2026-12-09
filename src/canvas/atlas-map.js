import {Camera} from './camera.js';
import {bindCanvas} from './interaction.js';
import {drawAtlas} from './atlas-renderer.js';
import {focusCamera} from './atlas-focus.js';
import {ViewportRuntime,resizeCanvasBackingStore} from './viewport-runtime.js';
import {bindViewportControls} from '../presentation/viewport-controls.js';
import {LabelMotion} from './label-motion.js';
import {projectMarkerRadius} from './labels.js';
import {readCanvasExclusions,observeViewport} from '../presentation/dom.js';

/** Reuses the camera, pointer adapter and spatial index, with a different projection/drawing adapter. */
export class AtlasMap {
  constructor(canvas,output,kind,theme,onSelect,canSelect=()=>true,onDeselect=()=>{}){
    this.canvas=canvas;this.output=output;this.kind=kind;this.theme=theme;this.onSelect=onSelect;this.canSelect=canSelect;this.onDeselect=onDeselect;
    this.ctx=canvas.getContext('2d',{alpha:false});this.camera=new Camera();this.viewport=new ViewportRuntime(this.camera,{onState:state=>{canvas.dataset.cameraTransition=state;},draw:now=>this.draw(now)});this.motion=this.viewport.motion;canvas.dataset.cameraTransition='idle';this.width=1;this.height=1;
    this.selectedId=null;this.initial=true;this.resolveOverlay=null;this.presentOverlay=null;
    this.labelMotion=new LabelMotion();this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    this.surface=canvas.closest('.atlas-surface');
    this.exclusions=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, #navigation-panel, #inspector-panel, .atlas-landmarks [data-landmark]'),...this.surface.querySelectorAll('.canvas-controls, .atlas-context-label'),document.getElementById('atlas-context-anchor')];
    bindViewportControls(this.surface.querySelector('.canvas-controls'),{fit:()=>this.fit(),zoom:factor=>this.zoom(factor)});
    bindCanvas(canvas,{camera:this.camera,invalidate:()=>this.invalidate(),beginManipulation:()=>this.cancelMotion(),enabled:()=>this.active,pick:(point,options)=>this.pick(point,options)?.id??null,focus:id=>this.select(id,{center:true}),deselect:()=>this.onDeselect()});
    observeViewport({canvas,surface:this.surface,panels:[...document.querySelectorAll('#navigation-panel, #inspector-panel')],
      reducedMotion:this.reducedMotion,resize:()=>this.resize(),invalidate:()=>this.invalidate(),
      onPositionChange:()=>{if(!this.active)this.labelMotion.reset();},shouldInvalidatePanels:()=>this.active});
  }
  anchorPoint(id){const node=this.scene?.byId.get(id);return node?{...this.camera.worldToScreen(node.x,node.y),radius:projectMarkerRadius(node,this.camera.scale)}:null;}
  get scene(){return this.viewport.scene;}
  get index(){return this.viewport.index;}
  get active(){return this.surface.dataset.position==='active';}
  reset(){this.labelMotion.reset();this.cancelMotion();this.initial=true;this.selectedId=null;this.viewport.setScene(null);this.invalidate();}
  resize(){
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    const changed=w!==this.width||h!==this.height,retarget=changed&&this.motion.active&&this.scene?.byId.get(this.selectedId);
    this.viewport.resize(w,h);
    const size=resizeCanvasBackingStore(this.canvas,this.viewport.width,this.viewport.height,window.devicePixelRatio);
    this.width=size.width;this.height=size.height;this.dpr=size.dpr;
    if(this.scene&&this.initial)this.fit();
    if(retarget)this.center(retarget,true);
    this.invalidate();
  }
  setScene(scene,{refit=false}={}){
    this.viewport.setScene(scene);
    if(!scene.byId.has(this.selectedId))this.selectedId=null;
    if(this.initial||refit)this.fit();else this.invalidate();
  }
  fit(){
    if(!this.scene)return;this.viewport.fit(this.scene.bounds,Math.min(70,this.width*.12));this.initial=false;this.invalidate();
  }
  zoom(factor){this.viewport.zoom(factor);this.invalidate();}
  cancelMotion(){this.motion.cancel();}
  center(node,detail=false){
    const target=detail?focusCamera(this.scene,node,this.width,this.height,this.camera):new Camera();
    if(!detail){target.scale=this.camera.scale;target.center(node.x,node.y,this.width,this.height);}
    this.viewport.focus(target,performance.now(),this.reducedMotion.matches);this.invalidate();
  }
  clearSelection({refit=true}={}){this.selectedId=null;this.cancelMotion();if(refit)this.fit();else this.invalidate();}
  select(id,{center=false}={}){
    const node=this.scene?.byId.get(id);if(!node||!this.canSelect(id))return false;this.selectedId=id;this.onSelect(node);if(center)this.center(node,true);this.invalidate();return true;
  }
  pick(point,options={}){
    const node=this.viewport.pick(point,{touch:options.touch,mouseTolerance:7,touchTolerance:14,minOpacity:null,
      eligible:n=>this.kind==='notes'||n.kind==='project'||this.camera.scale>=.18});
    if(!node){this.onDeselect();return null;}
    if(!this.select(node.id,{center:true}))return null;return node;
  }
  invalidate(){this.viewport.invalidate();}
  draw(now){
    this.motion.advance(now);
    const active=this.active;
    const reserved=active?readCanvasExclusions(this.canvas,this.width,this.height,this.exclusions):null;
    let overlay=null;
    drawAtlas(this.ctx,this.scene,this.index,this.camera,this.selectedId,this.width,this.height,this.dpr,this.theme,this.kind,{
      motion:this.labelMotion,now,reducedMotion:this.reducedMotion.matches||!active,reserved:reserved??[],
      resolveOverlay:active&&reserved!==null&&this.resolveOverlay?(anchor,labels)=>overlay=this.resolveOverlay(anchor,labels,reserved):null
    });
    if(active)this.presentOverlay?.(overlay);
    this.output.textContent=Math.round(this.camera.scale*1000)/10+'%';
    return this.motion.active||(active&&this.labelMotion.active);
  }
}
