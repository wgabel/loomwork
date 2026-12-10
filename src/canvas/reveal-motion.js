import {BoundedMotionClock} from './bounded-motion-clock.js';

/** Retarget from the last painted value; use the existing bounded clock and owning RAF. */
export class RevealMotion{
  value=0;#target=0;#from=0;#duration=0;#elapsed=0;#clock=null;
  get active(){return this.#clock!==null;}
  start(target,now,duration){
    this.#target=target;this.#from=this.value;this.#duration=duration;this.#elapsed=0;
    this.#clock=null;
    if(!duration||target===this.value){this.value=target;return;}
    this.#clock=new BoundedMotionClock();this.#clock.advance(now,()=>{});
  }
  advance(now){
    if(!this.#clock)return false;
    this.#elapsed+=this.#clock.advance(now,()=>{}).admittedMs;
    const p=Math.min(1,this.#elapsed/this.#duration),t=p*p*(3-2*p);
    this.value=this.#from+(this.#target-this.#from)*t;
    if(p===1){this.value=this.#target;this.#clock=null;}
    return this.active;
  }
  resetClock(){this.#clock?.reset();}
  finishImmediately(){this.value=this.#target;this.#clock=null;}
}
