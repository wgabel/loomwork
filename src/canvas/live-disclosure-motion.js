import {BoundedMotionClock,FIXED_STEP_MS} from './bounded-motion-clock.js';
import {dampedProgress} from './endpoint-pd.js';
import {createRelaxation} from './local-relaxation.js';
import {withGeometry} from './disclosure-geometry.js';

/** Rebase logical survivors on displayed centers, excluding visual exits.
 * Radii and metadata come from the intended scene, not its fading markers.
 */
export function displayedBaseline(previous,displayed){
 return withGeometry(previous,previous.nodes.map(n=>{
  const shown=displayed.byId.get(n.id);if(!shown)return {...n};
  const copy={...n,x:shown.x,y:shown.y};
  if(n.anchorX!==undefined){copy.anchorX=n.anchorX+shown.x-n.x;copy.anchorY=n.anchorY+shown.y-n.y;}
  return copy;
 }));
}

/** Live solver driver. No RAF or rendering: ProjectionTransition owns
 * presentation. A single bounded clock advances physical work and reveal
 * time; immutable snapshots bracket the latest fixed simulation tick.
 */
export class LiveDisclosureMotion {
 #clock=new BoundedMotionClock();#elapsed=0;
 constructor(previous,target,displayed,{mode='radial',now=()=>performance.now()}={}){
  this.now=now;
  this.solver=createRelaxation(displayedBaseline(previous,displayed),target,{mode});
  this.current=this.solver.snapshot();this.previous=this.current;
  this.survivors=new Set(previous.nodes.map(n=>n.id));
 }
 resetClock(){this.#clock.reset();this.previous=this.current;}
 finish(){
  while(this.solver.status==='running')this.solver.step(1/60);
  this.current=this.solver.snapshot();this.previous=this.current;
  return this.current;
 }
 advance(timestamp){
  const start=this.now();let steps=0;
  const frame=this.#clock.advance(timestamp,dt=>{
   if(this.solver.status!=='running')return;
   this.previous=this.current;this.solver.step(dt);this.current=this.solver.snapshot();steps++;
  },()=>this.solver.status!=='running'||steps===0||this.now()-start<4);
  this.#elapsed+=frame.admittedMs/1000;
  const desired=dampedProgress(this.#elapsed),reveal=desired>=.999?1:desired;
  const terminal=this.solver.status!=='running';
  return {logical:this.current,previous:terminal?this.current:this.previous,alpha:terminal?1:frame.alpha,
   reveal,ready:terminal&&reveal===1,steps,discardedMs:frame.discardedMs,
   capPx:12*Math.min(1,frame.admittedMs/FIXED_STEP_MS)};
 }
}
