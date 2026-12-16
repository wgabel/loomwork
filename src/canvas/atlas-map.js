import {Camera} from './camera.js';
import {bindCanvas} from './interaction.js';
import {drawAtlas} from './atlas-renderer.js';
import {focusCamera} from './atlas-focus.js';
import {ViewportRuntime,resizeCanvasBackingStore} from './viewport-runtime.js';
import {bindViewportControls} from '../presentation/viewport-controls.js';
import {LabelMotion} from './label-motion.js';
import {projectMarkerRadius} from './labels.js';
import {RevealMotion} from './reveal-motion.js';
import {ProjectionTransition} from './morph.js';
import {projectRegionAt} from './project-block-renderer.js';
import {contextViewportBounds,accommodateContextCamera,contextCameraCorrection} from '../presentation/context-toolbar-position.js';
import {readCanvasExclusions,observeViewport} from '../presentation/dom.js';

/** Reuses the camera, pointer adapter and spatial index, with a different projection/drawing adapter. */
export class AtlasMap {
  constructor(canvas,output,kind,theme,onSelect,canSelect=()=>true,onDeselect=()=>{},layerMorph=null){
    this.canvas=canvas;this.output=output;this.kind=kind;this.theme=theme;this.onSelect=onSelect;this.canSelect=canSelect;this.onDeselect=onDeselect;
    this.ctx=canvas.getContext('2d',{alpha:false});this.camera=new Camera();this.viewport=new ViewportRuntime(this.camera,{boundedCamera:true,onState:state=>{if(this.active)canvas.dataset.cameraTransition=state;},draw:now=>this.draw(now)});this.motion=this.viewport.motion;canvas.dataset.cameraTransition='idle';this.width=1;this.height=1;
    this.selectedId=null;this.initial=true;this.resolveOverlay=null;this.presentOverlay=null;
    this.referenceRegions=[];this.onReference=null;
    this.projectRegions=[];this.onProjectToggle=null;this.onProjectOwner=null;this.onRevealTask=null;
    this.projectTransition=new ProjectionTransition(this.viewport,{draw:()=>{}});
    this.toolbar=null;this.contextMenu=null;this.editorOpen=()=>false;this.taskEditing=()=>false;this.exploration=new RevealMotion();this.focusId=null;this.returnPose=null;this.correctionPending=false;
    this.labelMotion=new LabelMotion();this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
    this.surface=document.querySelector('[data-surface="'+kind+'"]');this.layerMorph=layerMorph;
    this.exclusions=[...document.querySelectorAll('.atlas-rail, .atlas-rail .rail-label, #navigation-panel'),...this.surface.querySelectorAll('.canvas-controls, .atlas-context-label'),document.getElementById('atlas-context-anchor')];
    bindViewportControls(this.surface.querySelector('.canvas-controls'),{fit:()=>this.fit(),zoom:factor=>this.zoom(factor)});
    bindCanvas(canvas,{camera:this.camera,invalidate:()=>this.invalidate(),beginManipulation:()=>this.cancelMotion(),enabled:()=>this.gesturesEnabled(),contextMenu:{eligible:(point,options)=>this.contextMenu?.eligible(point,options),open:(point,options)=>this.contextMenu?.open(point,options),dismiss:()=>this.contextMenu?.dismiss(),keyboard:()=>this.contextMenu?.keyboard()},pick:(point,options)=>this.pick(point,options)?.id??null,focus:id=>this.select(id,{center:true}),deselect:()=>this.onDeselect()});
    observeViewport({canvas,surface:this.surface,panels:[...document.querySelectorAll('#navigation-panel')],
      reducedMotion:this.reducedMotion,resize:()=>this.resize(),invalidate:()=>this.invalidate(),
      onPositionChange:()=>{if(!this.active)this.labelMotion.reset();},shouldInvalidatePanels:()=>this.active});
  }
  anchorPoint(id){const node=this.scene?.byId.get(id);return node?{...this.camera.worldToScreen(node.x,node.y),radius:projectMarkerRadius(node,this.camera.scale)}:null;}
  get scene(){return this.viewport.scene;}
  get targetScene(){return this.projectTransition.target??this.scene;}
  get index(){return this.viewport.index;}
  get active(){return this.surface?.dataset.position==='active';}
  gesturesEnabled({contextMenu=false}={}){return this.active&&!this.layerMorph?.active&&(!this.editorOpen()||this.taskEditing())&&(contextMenu||this.focusId===null);}
  reset(){this.finishProjectTransition();this.projectRegions=[];this.referenceRegions=[];this.leaveFocus({restore:false,immediate:true});this.labelMotion.reset();this.cancelMotion();this.initial=true;this.selectedId=null;this.viewport.setScene(null);this.invalidate();}
  resize(){
    if(!this.active)return;
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    const changed=w!==this.width||h!==this.height,retarget=changed&&this.motion.active&&this.scene?.byId.get(this.selectedId);
    if(changed&&this.returnPose){this.returnPose.x+=(w-this.width)/2;this.returnPose.y+=(h-this.height)/2;}
    if(changed){this.referenceRegions=[];this.projectRegions=[];}
    this.viewport.resize(w,h);
    const size=resizeCanvasBackingStore(this.canvas,this.viewport.width,this.viewport.height,window.devicePixelRatio);
    this.width=size.width;this.height=size.height;this.dpr=size.dpr;
    if(this.scene&&this.initial)this.fit();
    if(changed&&this.focusId&&this.scene?.byId.has(this.focusId))this.focusCameraFor(this.scene.byId.get(this.focusId));
    else if(retarget)this.center(retarget,true);
    this.invalidate();
  }
  finishProjectTransition(){
    const target=this.projectTransition.target;
    if(target){this.projectTransition.cancel();this.viewport.setScene(target);}
  }
  setScene(scene,{refit=false,animate=false}={}){
    if(animate&&this.scene&&this.active){
      if(!scene.byId.has(this.selectedId)){this.leaveFocus({restore:false});this.selectedId=null;}
      this.projectTransition.start(scene,this.camera,{duration:this.reducedMotion.matches?0:300,strategy:'bounded-smoothstep'});
      this.projectTransition.releaseCamera();this.invalidate();return;
    }
    this.finishProjectTransition();this.projectRegions=[];
    const previous=this.scene?.byId.get(this.focusId);
    this.referenceRegions=[];
    this.viewport.setScene(scene);
    if(!scene.byId.has(this.selectedId)){this.leaveFocus({restore:false});this.selectedId=null;}
    if(!this.active){if(refit)this.initial=true;return;}
    if(this.initial||refit)this.fit();
    else{
      const current=scene.byId.get(this.focusId);
      if(current&&previous&&(current.x!==previous.x||current.y!==previous.y))this.focusCameraFor(current);
      else this.invalidate();
    }
  }
  fit(){
    if(!this.scene||(this.editorOpen()&&!this.taskEditing()))return;this.leaveFocus({restore:false});this.viewport.fit(this.scene.bounds,Math.min(70,this.width*.12));this.initial=false;this.invalidate();
  }
  zoom(factor){if((this.editorOpen()&&!this.taskEditing()))return;this.leaveFocus({restore:false});this.viewport.zoom(factor);this.invalidate();}
  cancelMotion(){this.leaveFocus({restore:false});this.correctionPending=false;this.motion.cancel();}
  center(node,detail=false){
    const target=detail?focusCamera(this.scene,node,this.width,this.height,this.camera):new Camera();
    if(!detail){target.scale=this.camera.scale;target.center(node.x,node.y,this.width,this.height);}
    if(node.kind==='ticket'&&this.taskEditing()){
      target.scale=Math.max(.7,this.camera.scale);target.center(node.x,node.y,this.width,this.height);
    }
    this.viewport.focus(target,performance.now(),this.reducedMotion.matches);this.correctionPending=true;this.invalidate();
  }
  clearSelection({refit=true}={}){this.leaveFocus({restore:false});this.selectedId=null;this.cancelMotion();if(refit)this.fit();else this.invalidate();}
  select(id,{center=false}={}){
    let node=(this.projectTransition.target??this.scene)?.byId.get(id);if(!node||node.kind==='structure'||!this.canSelect(id))return false;
    if(this.kind==='projects'&&node.kind==='ticket'&&node.opacity===0){this.onRevealTask?.(node.record.projectId);node=(this.projectTransition.target??this.scene)?.byId.get(id)??node;}
    if(id!==this.selectedId)this.leaveFocus({restore:false});this.selectedId=id;this.onSelect(node);if(center&&this.focusId!==id)this.center(node,true);this.invalidate();return true;
  }
  referenceAt(point){
    if(this.kind!=='notes')return null;
    return this.referenceRegions.find(({box,noteId})=>this.targetScene?.byId.has(noteId)&&point.x>=box.left&&point.x<=box.right&&point.y>=box.top&&point.y<=box.bottom)??null;
  }
  hitTest(point,options={}){
    // Right-click/hold on a reference belongs to its note, not empty canvas.
    if(this.kind==='projects'){
      const region=projectRegionAt(this.projectRegions,point),node=region&&(this.projectTransition.target??this.scene)?.byId.get(region.id);
      return node&&node.kind!=='structure'&&node.opacity!==0?node:null;
    }
    const reference=this.referenceAt(point);
    if(reference)return this.scene?.byId.get(reference.noteId)??null;
    return this.viewport.pick(point,{target:this.targetScene,touch:options.touch,mouseTolerance:7,touchTolerance:14,minOpacity:null,
      eligible:n=>n.kind!=='structure'&&(this.kind==='notes'||n.kind==='project'||this.camera.scale>=.18)});
  }
  pick(point,options={}){
    if(this.kind==='projects'){
      const region=projectRegionAt(this.projectRegions,point);
      if(region?.action==='toggle'){this.onProjectToggle?.(region.id);return null;}
      if(region?.action==='owner'){this.onProjectOwner?.(region.id);return null;}
    }
    const reference=this.referenceAt(point);
    if(reference&&this.onReference){this.onReference(reference.ref);return null;}
    const node=this.hitTest(point,options);
    if(!node){this.onDeselect();return null;}
    if(!this.select(node.id,{center:true}))return null;return node;
  }
  contextBounds(reserved=readCanvasExclusions(this.canvas,this.width,this.height,this.exclusions)??[]){
    const bounds=contextViewportBounds(this.width,this.height,reserved);
    // Inline tasks extend downward; keep desktop actions to the right.
    return bounds;
  }
  accommodate(target,node,focused=false){
    if(this.editorOpen()||!this.toolbar?.fixed||!this.active)return target;
    const bounds=this.contextBounds();this.toolbar.configureViewport(bounds);
    const size=this.toolbar.targetSize(focused);
    if(!size)return target;
    const radius=this.kind==='notes'?20:projectMarkerRadius(node,target.scale)+10;
    const extent={halfWidth:this.kind==='notes'?Math.max(radius,110):Math.min(260,Math.max(radius,(node.boxWidth??168)*target.scale/2)),halfHeight:this.kind==='projects'?Math.min(32,(node.boxHeight??64)*target.scale/2)+8:radius+42};
    return accommodateContextCamera(target,node,bounds,size,extent,{focus:focused});
  }
  accommodateEditor(){
    const node=this.scene?.byId.get(this.selectedId);
    if(!node)return;
    const target=this.accommodate(this.camera,node,this.focusId===node.id);
    if(Math.hypot(target.x-this.camera.x,target.y-this.camera.y)>1)
      this.motion.start(target,performance.now(),this.reducedMotion.matches?0:220);
    this.correctionPending=true;this.invalidate();
  }
  focusCameraFor(node){
    const target=new Camera();target.scale=Math.max(this.camera.scale,this.kind==='notes'?2.4:3.2);
    target.center(node.x,node.y,this.width,this.height);
    this.motion.start(this.accommodate(target,node,true),performance.now(),this.reducedMotion.matches?0:440);
    this.correctionPending=true;this.invalidate();
  }
  enterFocus(node,summary){
    if(!this.returnPose)this.returnPose={...this.camera};
    this.focusId=node.id;this.toolbar.setFocus(true,summary);
    this.exploration.start(1,performance.now(),this.reducedMotion.matches?0:440);
    this.focusCameraFor(node);
  }
  leaveFocus({restore=true,immediate=false}={}){
    if(this.focusId===null){if(!restore)this.returnPose=null;return false;}
    this.focusId=null;this.correctionPending=false;
    if(this.active)this.toolbar?.setFocus(false);
    const duration=immediate||this.reducedMotion.matches?0:440,now=performance.now();
    this.exploration.start(0,now,duration);
    if(restore&&this.returnPose)this.motion.start(this.returnPose,now,duration);
    else this.returnPose=null;
    this.invalidate();return true;
  }
  invalidate(){if(this.active)this.viewport.invalidate();}
  draw(now){
    if(document.hidden||!this.active)return false;
    if(this.layerMorph?.paint(now))return true;
    if(this.projectTransition.active){if(this.reducedMotion.matches)this.projectTransition.finishImmediately();this.projectTransition.advance(now);}
    this.motion.advance(now);this.exploration.advance(now);
    if(this.focusId===null&&!this.exploration.active&&!this.motion.active)this.returnPose=null;
    const active=this.active;
    if(active&&this.toolbar){this.toolbar.advance(now);this.toolbar.setFocusProgress(this.exploration.value);}
    const reserved=active?readCanvasExclusions(this.canvas,this.width,this.height,this.exclusions):null;
    let overlay=null,paintedAnchor=null;
    drawAtlas(this.ctx,this.scene,this.index,this.camera,this.selectedId,this.width,this.height,this.dpr,this.theme,this.kind,{
      motion:this.labelMotion,now,reducedMotion:this.reducedMotion.matches||!active,reserved:reserved??[],focusProgress:this.exploration.value,
      resolveReferences:regions=>{this.referenceRegions=regions;},
      resolveProjectRegions:regions=>{this.projectRegions=regions;},
      resolveOverlay:active&&reserved!==null&&this.resolveOverlay?(anchor,labels)=>{paintedAnchor=anchor;return overlay=this.resolveOverlay(anchor,labels,reserved);}:null
    });
    if(active){
      this.presentOverlay?.(overlay);
      if(this.correctionPending&&!this.motion.active&&!this.exploration.active&&!this.toolbar?.animating&&paintedAnchor&&overlay){
        this.correctionPending=false;
        const {dx,dy}=contextCameraCorrection(paintedAnchor,overlay,this.contextBounds(reserved??[]));
        if(Math.hypot(dx,dy)>1){this.motion.start({x:this.camera.x+dx,y:this.camera.y+dy,scale:this.camera.scale},now,this.reducedMotion.matches?0:240);this.invalidate();}
      }
    }
    this.output.textContent=Math.round(this.camera.scale*1000)/10+'%';
    return this.projectTransition.active||this.motion.active||this.exploration.active||(active&&(this.labelMotion.active||Boolean(this.toolbar?.animating)));
  }
}
