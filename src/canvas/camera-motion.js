import {BoundedMotionClock} from './bounded-motion-clock.js';
/** Shared, interruptible camera tween. The owning renderer supplies its existing frame clock.
 * A retarget starts from the actual displayed camera, not an obsolete target.
 */
export const FOCUS_DURATION=320;
/** Interpolate a displayed pose; callers own easing, duration and cancellation. */
export function interpolateCameraPose(camera,from,target,t){
  if(t===0){Object.assign(camera,from);return;}
  if(t===1){Object.assign(camera,target);return;}
  camera.x=from.x+(target.x-from.x)*t;
  camera.y=from.y+(target.y-from.y)*t;
  camera.scale=Math.exp(Math.log(from.scale)+(Math.log(target.scale)-Math.log(from.scale))*t);
}
export class CameraMotion {
  #motion=null;
  constructor(camera,onState=()=>{},{bounded=false}={}){this.camera=camera;this.onState=onState;this.bounded=bounded;}
  get active(){return this.#motion!==null;}
  start(target,now,duration=FOCUS_DURATION){
    const clock=this.bounded&&duration!==0?new BoundedMotionClock():null;
    clock?.advance(now,()=>{});
    this.#motion={from:{...this.camera},target:{...target},started:now,duration,clock,elapsed:0};
    this.onState('running');
    if(duration===0)this.advance(now);
  }
  cancel(){if(this.#motion){this.#motion=null;this.onState('idle');}}
  resetClock(){this.#motion?.clock?.reset();}
  finishImmediately(){if(this.#motion){Object.assign(this.camera,this.#motion.target);this.cancel();}}
  advance(now){
    if(!this.#motion)return false;
    const motion=this.#motion,{from,target,started,duration,clock}=motion;
    if(clock)motion.elapsed+=clock.advance(now,()=>{}).admittedMs;
    const elapsed=clock?motion.elapsed:now-started;
    const p=duration?Math.max(0,Math.min(1,elapsed/duration)):1,t=p*p*(3-2*p);
    interpolateCameraPose(this.camera,from,target,t);
    if(p===1){this.cancel();return false;}
    return true;
  }
}
