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
  constructor(camera,onState=()=>{}){this.camera=camera;this.onState=onState;}
  get active(){return this.#motion!==null;}
  start(target,now,duration=FOCUS_DURATION){
    this.#motion={from:{...this.camera},target:{...target},started:now,duration};
    this.onState('running');
    if(duration===0)this.advance(now);
  }
  cancel(){if(this.#motion){this.#motion=null;this.onState('idle');}}
  advance(now){
    if(!this.#motion)return false;
    const {from,target,started,duration}=this.#motion;
    const p=duration?Math.max(0,Math.min(1,(now-started)/duration)):1,t=p*p*(3-2*p);
    interpolateCameraPose(this.camera,from,target,t);
    if(p===1){this.cancel();return false;}
    return true;
  }
}
