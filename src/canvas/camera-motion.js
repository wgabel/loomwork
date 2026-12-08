/** Shared, interruptible camera tween. The owning renderer supplies its existing frame clock.
 * A retarget starts from the actual displayed camera, not an obsolete target.
 */
export const FOCUS_DURATION=320;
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
    if(p===1){Object.assign(this.camera,target);this.cancel();return false;}
    this.camera.x=from.x+(target.x-from.x)*t;
    this.camera.y=from.y+(target.y-from.y)*t;
    this.camera.scale=Math.exp(Math.log(from.scale)+(Math.log(target.scale)-Math.log(from.scale))*t);
    return true;
  }
}
