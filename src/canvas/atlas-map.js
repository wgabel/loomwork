import {Camera} from './camera.js';
import {SpatialIndex} from './spatial.js';
import {bindCanvas} from './interaction.js';
import {drawAtlas} from './atlas-renderer.js';

/** Reuses the camera, pointer adapter and spatial index, with a different projection/drawing adapter. */
export class AtlasMap {
  constructor(canvas,output,kind,theme,onSelect){
    this.canvas=canvas;this.output=output;this.kind=kind;this.theme=theme;this.onSelect=onSelect;
    this.ctx=canvas.getContext('2d',{alpha:false});this.camera=new Camera();this.width=1;this.height=1;
    this.scene=null;this.selectedId=null;this.frame=0;this.initial=true;
    bindCanvas(canvas,{camera:this.camera,invalidate:()=>this.invalidate(),pick:(point,options)=>this.pick(point,options),focus:point=>{const node=this.pick(point);if(node)this.center(node,true);}});
    new ResizeObserver(()=>this.resize()).observe(canvas);this.resize();
  }
  reset(){this.initial=true;this.selectedId=null;this.scene=null;this.invalidate();}
  resize(){
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    const center=this.camera.screenToWorld(this.width/2,this.height/2);
    this.width=w;this.height=h;this.dpr=Math.max(1,Math.min(2,window.devicePixelRatio));
    this.canvas.width=Math.round(w*this.dpr);this.canvas.height=Math.round(h*this.dpr);
    if(this.scene){if(this.initial)this.fit();else this.camera.center(center.x,center.y,w,h);}
    this.invalidate();
  }
  setScene(scene,{refit=false}={}){
    this.scene=scene;this.index=new SpatialIndex(scene.nodes);
    if(!scene.byId.has(this.selectedId))this.selectedId=null;
    if(this.initial||refit)this.fit();else this.invalidate();
  }
  fit(){
    if(!this.scene)return;this.camera.fit(this.scene.bounds,this.width,this.height,Math.min(70,this.width*.12));this.initial=false;this.invalidate();
  }
  zoom(factor){this.camera.zoomAt(this.width/2,this.height/2,factor);this.invalidate();}
  center(node,detail=false){if(detail)this.camera.scale=Math.max(this.camera.scale,this.kind==='notes'?1.5:1);this.camera.center(node.x,node.y,this.width,this.height);this.invalidate();}
  select(id,{center=false}={}){
    const node=this.scene?.byId.get(id);if(!node)return false;this.selectedId=id;if(center)this.center(node,true);this.invalidate();this.onSelect(node);return true;
  }
  pick(point,options={}){
    if(!this.scene)return null;const p=this.camera.screenToWorld(point.x,point.y),scale=this.camera.scale;
    const node=this.index.hit(p.x,p.y,(options.touch?14:7)/scale,n=>this.kind==='notes'||n.kind==='project'||scale>=.18);
    if(node)this.select(node.id);return node;
  }
  invalidate(){
    if(this.frame)return;
    this.frame=requestAnimationFrame(()=>{this.frame=0;drawAtlas(this.ctx,this.scene,this.index,this.camera,this.selectedId,this.width,this.height,this.dpr,this.theme,this.kind);this.output.textContent=Math.round(this.camera.scale*1000)/10+'%';});
  }
}
