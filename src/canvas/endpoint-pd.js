import {BoundedMotionClock,FIXED_STEP_MS} from './bounded-motion-clock.js';
const OMEGA=14,MAX_FRAME_PX=12,FINAL_PX=.25,FINAL_FRACTION=.001;

export function dampedProgress(seconds){const u=OMEGA*seconds;return 1-(1+u)*Math.exp(-u);}

/** Exact critically damped unit-step response, from rest. One scalar drives
 * all endpoints, so rigid translations preserve branch offsets. This is
 * presentation only, not a live constraint or collision solver.
 */
export class EndpointPD {
 #clock=new BoundedMotionClock();#elapsed=0;#progress=0;#done=false;
 constructor({distance}){
  if(!Number.isFinite(distance)||distance<0)throw new Error('Invalid endpoint distance');
  this.distance=distance;
 }
 get done(){return this.#done;}
 resetClock(){this.#clock.reset();}
 advance(nowMs,scale){
  if(!Number.isFinite(scale)||scale<=0)throw new Error('Invalid endpoint scale');
  if(this.#done)return {progress:1,done:true,steps:0,discardedMs:0};
  // Analytic response needs no Euler integration. The same admission clock
  // provides bounded continuous time, including fractional high-refresh ticks.
  const frame=this.#clock.advance(nowMs,()=>{});
  if(frame.admittedMs>0){
   this.#elapsed+=frame.admittedMs/1000;
   const desired=dampedProgress(this.#elapsed),remaining=1-this.#progress;
   const pixels=this.distance*scale;
   if(remaining<=FINAL_FRACTION&&remaining*pixels<=FINAL_PX&&desired>=1-FINAL_FRACTION){
    this.#progress=1;this.#done=true;
   }else{
    const cap=pixels===0?1:MAX_FRAME_PX*Math.min(1,frame.admittedMs/FIXED_STEP_MS)/pixels;
    this.#progress=Math.max(this.#progress,Math.min(desired,this.#progress+cap,1-Number.EPSILON));
   }
  }
  return {progress:this.#progress,done:this.#done,steps:frame.steps,discardedMs:frame.discardedMs};
 }
}
