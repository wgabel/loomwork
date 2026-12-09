export const FIXED_STEP_MS=1000/60;
const MAX_STEPS=2,EPS_MS=1e-8;

/** A bounded time accumulator, not a scheduler. The owner calls once per
 * paint. step receives seconds; timestamps and accounting are milliseconds.
 * canContinue may decline a step when the CPU budget has been used.
 * Excess whole steps are discarded, never carried into the next frame.
 */
export class BoundedMotionClock {
 #last=null;#remainder=0;
 reset(){this.#last=null;this.#remainder=0;}
 advance(nowMs,step,canContinue=()=>true){
  const idle=()=>({steps:0,alpha:this.#remainder/FIXED_STEP_MS,discardedMs:0,admittedMs:0});
  if(!Number.isFinite(nowMs)||nowMs<0)return idle();
  if(this.#last===null){this.#last=nowMs;return idle();}
  if(nowMs<=this.#last)return idle();
  const delta=nowMs-this.#last;this.#last=nowMs;
  const admittedMs=Math.min(delta,MAX_STEPS*FIXED_STEP_MS);
  let discardedMs=delta-admittedMs;
  this.#remainder+=admittedMs;
  let steps=0;
  while(steps<MAX_STEPS&&this.#remainder+EPS_MS>=FIXED_STEP_MS&&canContinue()){
   step(1/60);steps++;
   this.#remainder=Math.max(0,this.#remainder-FIXED_STEP_MS);
  }
  const skipped=Math.floor((this.#remainder+EPS_MS)/FIXED_STEP_MS);
  if(skipped){discardedMs+=skipped*FIXED_STEP_MS;this.#remainder=Math.max(0,this.#remainder-skipped*FIXED_STEP_MS);}
  return {steps,alpha:this.#remainder/FIXED_STEP_MS,discardedMs,admittedMs};
 }
}
