import {Camera,MAX_SCALE} from './camera.js';
import {CameraMotion,FOCUS_DURATION} from './camera-motion.js';
import {SpatialIndex} from './spatial.js';
import {pickScene} from './picking.js';

/** Shared CSS-pixel to backing-store sizing. Avoid resetting an unchanged canvas. */
export function resizeCanvasBackingStore(canvas,width,height,dpr=1){
  width=Math.max(1,width);height=Math.max(1,height);dpr=Math.max(1,Math.min(2,dpr));
  const pixelsWide=Math.max(1,Math.round(width*dpr)),pixelsHigh=Math.max(1,Math.round(height*dpr));
  if(canvas.width!==pixelsWide)canvas.width=pixelsWide;
  if(canvas.height!==pixelsHigh)canvas.height=pixelsHigh;
  return {width,height,dpr};
}

/** One coalescing frame clock; the supplied draw returns whether work remains. */
export class FrameClock {
  #pending=null;
  constructor(request,cancel,draw){this.request=request;this.cancelFrame=cancel;this.draw=draw;}
  invalidate(){
    if(this.#pending!==null)return;
    this.#pending=this.request(now=>{
      this.#pending=null;
      if(this.draw(now))this.invalidate();
    });
  }
  cancel(){if(this.#pending!==null)this.cancelFrame(this.#pending);this.#pending=null;}
}

/** Shared camera manipulation and resize lifecycle; projection-specific focus
 * targets and drawing remain adapter responsibilities. */
export class ViewportRuntime {
  #scene=null;#index=null;#clock=null;
  get scene(){return this.#scene;}
  get index(){return this.#index;}
  /** Install settled geometry or borrow its explicitly supplied moving index. */
  setScene(scene,index){
    const nextIndex=scene===null?null:index??new SpatialIndex(scene.nodes);
    this.#scene=scene;this.#index=nextIndex;
  }
  pick(point,options){return pickScene(this.#scene,this.#index,this.camera,point,options);}
  constructor(camera=new Camera(),{onState=()=>{},draw,boundedCamera=false,requestFrame=fn=>requestAnimationFrame(fn),cancelFrame=id=>cancelAnimationFrame(id)}={}){
    this.camera=camera;this.motion=new CameraMotion(camera,onState,{bounded:boundedCamera});this.width=1;this.height=1;
    if(draw)this.#clock=new FrameClock(requestFrame,cancelFrame,draw);
  }
  /** Schedule at most one frame; the caller's draw policy decides continuation. */
  invalidate(){this.#clock?.invalidate();}
  cancelFrame(){this.#clock?.cancel();}
  resize(width,height,{preserve=true}={}){
    const w=Math.max(1,width),h=Math.max(1,height);
    const changed=w!==this.width||h!==this.height;
    if(changed){
      const center=this.camera.screenToWorld(this.width/2,this.height/2);
      this.motion.cancel();this.width=w;this.height=h;
      if(preserve)this.camera.center(center.x,center.y,w,h);
    }
    return changed;
  }
  zoom(factor){this.motion.cancel();this.camera.zoomAt(this.width/2,this.height/2,factor);}
  fit(bounds,padding=70){this.motion.cancel();this.camera.fit(bounds,this.width,this.height,padding);}
  focus(target,now,reducedMotion=false){this.motion.start(target,now,reducedMotion?0:FOCUS_DURATION);}
}
export function centeredDetailCamera(node,width,height,current,minScale){
  const target=new Camera();
  target.scale=Math.min(MAX_SCALE,Math.max(current.scale,minScale));
  target.center(node.x,node.y,Math.max(1,width-60),height);
  return target;
}
