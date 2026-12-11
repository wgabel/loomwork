import {interpolateCameraPose} from './camera-motion.js';
import {ease} from './projections.js';
import {EndpointPD} from './endpoint-pd.js';
import {BoundedMotionClock} from './bounded-motion-clock.js';
import {LiveDisclosureMotion} from './live-disclosure-motion.js';
import {IslandMotion} from './island-motion.js';

/** Prepared transition. Matches stable IDs, including entering and exiting branches.
 * Endpoints are never mutated. Intermediate geometry is borrowed until the next sample.
 * The moving index uses a linear scan; the settled scene uses a spatial grid.
 */
const opacity=n=>n.opacity??1;
function parents(scene){return new Map(scene.edges.map(e=>[e.to.id,e.from.id]));}
function anchor(id,parentIds,other,fallback){
  for(let parent=parentIds.get(id);parent!==undefined;parent=parentIds.get(parent)){
    const match=other.byId.get(parent);
    if(match)return match;
  }
  return fallback;
}
function pose(node,visible=true){return [node.x,node.y,visible?node.radius:0,visible?opacity(node):0];}
function edgeKey(e){return JSON.stringify([e.from.id,e.to.id]);}

export class SceneMorph {
  constructor(from,to,{entryOrigins=new Map(),inPlaceExits=false}={}){
    this.to=to;this.fromTable=from.table??0;this.toTable=to.table??0;
    const fromParents=parents(from),toParents=parents(to);
    const union=[...to.nodes,...from.nodes.filter(n=>!to.byId.has(n.id))];
    this.nodes=union.map(n=>({...n}));
    this.byId=new Map(this.nodes.map(n=>[n.id,n]));
    this.starts=union.map(n=>{
      const a=from.byId.get(n.id);
      return a?pose(a):pose(entryOrigins.get(n.id)??anchor(n.id,toParents,from,n),false);
    });
    this.ends=union.map(n=>{
      const b=to.byId.get(n.id);
      return b?pose(b):pose(inPlaceExits?n:anchor(n.id,fromParents,to,n),false);
    });
    // One shared progress value preserves rigid translations, including
    // entering and exiting markers, without per-frame distance scans.
    this.maxTravel=0;
    for(let i=0;i<this.starts.length;i++){
      const a=this.starts[i],b=this.ends[i];
      this.maxTravel=Math.max(this.maxTravel,Math.hypot(b[0]-a[0],b[1]-a[1]));
    }
    const edges=new Map();
    for(const e of to.edges)edges.set(edgeKey(e),e);
    for(const e of from.edges){const key=edgeKey(e);if(!edges.has(key))edges.set(key,e);}
    this.edges=Array.from(edges.values(),e=>({from:this.byId.get(e.from.id),to:this.byId.get(e.to.id),minX:0,minY:0,maxX:0,maxY:0}));
    this.bounds={...from.bounds};this.startBounds={...from.bounds};
    const relations=new Map();
    for(const link of to.relationships??[])relations.set(link.id,link);
    for(const link of from.relationships??[])if(!relations.has(link.id))relations.set(link.id,link);
    this.relationships=Array.from(relations.values(),l=>({...l,from:this.byId.get(l.from.id),to:this.byId.get(l.to.id)}));
    this.scene={nodes:this.nodes,byId:this.byId,edges:this.edges,relationships:this.relationships,bounds:this.bounds,table:this.fromTable};
    this.index=new MovingIndex(this.nodes);
  }
  /** Follow live logical survivors directly (interpolate only between
   * adjacent fixed ticks); reveal/exit use the existing contextual poses.
   * A coherent last-painted-to-desired cap preserves rigid translations.
   * Logical settling and presentation settling are deliberately separate.
   */
  sampleLive(frame,scale,survivors,validate=null){
    if(!this.liveDesired){
      this.sample(0);
      this.liveDesired=this.starts.map(a=>[...a]);
    }
    const blend=(a,b,t)=>t===0?a:t===1?b:a+(b-a)*t;
    let distance=0,opacityDistance=0;
    for(let i=0;i<this.nodes.length;i++){
      const n=this.nodes[i],a=this.starts[i],b=this.ends[i],p=this.liveDesired[i];
      const logical=frame.logical.byId.get(n.id),previous=frame.previous.byId.get(n.id);
      if(logical&&survivors.has(n.id)){
        p[0]=blend(previous?.x??logical.x,logical.x,frame.alpha);
        p[1]=blend(previous?.y??logical.y,logical.y,frame.alpha);
      }else{
        p[0]=blend(a[0],logical?.x??b[0],frame.reveal);
        p[1]=blend(a[1],logical?.y??b[1],frame.reveal);
      }
      p[2]=blend(a[2],b[2],frame.reveal);p[3]=blend(a[3],b[3],frame.reveal);
      distance=Math.max(distance,Math.hypot(n.x-p[0],n.y-p[1]),Math.abs(n.radius-p[2]));
      opacityDistance=Math.max(opacityDistance,Math.abs(opacity(n)-p[3]));
    }
    const fraction=frame.capPx===0?0:distance===0?1:Math.min(1,frame.capPx/(distance*scale));
    const complete=frame.ready&&distance*scale<=.25&&opacityDistance<=.001&&fraction===1;
    if(validate&&distance>0){
      const proposed=this.nodes.map((n,i)=>({...n,x:blend(n.x,this.liveDesired[i][0],fraction),y:blend(n.y,this.liveDesired[i][1],fraction),radius:blend(n.radius,this.liveDesired[i][2],fraction)}));
      if(!validate(this.nodes,proposed)){this.liveConflict=true;return false;}
    }
    if(complete)return true;
    if(fraction>0){
      const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
      for(let i=0;i<this.nodes.length;i++){
        const n=this.nodes[i],p=this.liveDesired[i];
        n.x=blend(n.x,p[0],fraction);n.y=blend(n.y,p[1],fraction);n.radius=blend(n.radius,p[2],fraction);
        const o=blend(opacity(n),p[3],fraction);if(o===1)delete n.opacity;else n.opacity=o;
        bounds.minX=Math.min(bounds.minX,n.x-n.radius);bounds.minY=Math.min(bounds.minY,n.y-n.radius);
        bounds.maxX=Math.max(bounds.maxX,n.x+n.radius);bounds.maxY=Math.max(bounds.maxY,n.y+n.radius);
      }
      if(this.nodes.length)Object.assign(this.bounds,bounds);
      for(const e of this.edges){
        e.minX=Math.min(e.from.x,e.to.x);e.minY=Math.min(e.from.y,e.to.y);
        e.maxX=Math.max(e.from.x,e.to.x);e.maxY=Math.max(e.from.y,e.to.y);
      }
    }
    this.scene.relaxation=frame.logical.relaxation;
    return false;
  }
  sample(t){
    t=Math.max(0,Math.min(1,t));
    if(t===1)return this.to;
    const blend=(x,y)=>t===0?x:x+(y-x)*t;
    for(let i=0;i<this.nodes.length;i++){
      const n=this.nodes[i],a=this.starts[i],b=this.ends[i];
      n.x=blend(a[0],b[0]);n.y=blend(a[1],b[1]);n.radius=blend(a[2],b[2]);
      if(a[3]!==1||b[3]!==1)n.opacity=blend(a[3],b[3]);else if('opacity' in n)delete n.opacity;
    }
    for(const e of this.edges){
      e.minX=Math.min(e.from.x,e.to.x);e.minY=Math.min(e.from.y,e.to.y);
      e.maxX=Math.max(e.from.x,e.to.x);e.maxY=Math.max(e.from.y,e.to.y);
    }
    for(const k of Object.keys(this.bounds))this.bounds[k]=blend(this.startBounds[k],this.to.bounds[k]);
    this.scene.table=blend(this.fromTable,this.toTable);
    return this.scene;
  }
}
class MovingIndex {
  maxRadius=32;
  constructor(nodes){this.nodes=nodes;this.results=[];}
  query(b,p=this.maxRadius){
    const x0=b.minX-p,x1=b.maxX+p,y0=b.minY-p,y1=b.maxY+p;
    this.results.length=0;
    for(const n of this.nodes)if(n.x>=x0&&n.x<=x1&&n.y>=y0&&n.y<=y1)this.results.push(n);
    return this.results;
  }
}

const p95=values=>values.length?[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1]:null;

/** Owns projection animation state, not scheduling or presentation.
 * The viewport's single frame clock calls advance; callers own UI effects. */
export class ProjectionTransition {
  #session=null;
  constructor(viewport,{now=()=>performance.now(),draw,onComplete=()=>{}}){
    this.viewport=viewport;this.now=now;this.draw=draw;this.onComplete=onComplete;
  }
  get active(){return this.#session!==null;}
  get target(){return this.#session?.to??null;}
  start(to,target,{duration=450,onComplete=this.onComplete,strategy='smoothstep',previous,mode='radial',detachedIds=[]}={}){
    const from=this.viewport.scene;
    const {x,y,scale}=this.viewport.camera;
    if(!['smoothstep','bounded-smoothstep','endpoint-pd','live-pd','island-force'].includes(strategy))throw new Error('Unknown transition strategy: '+strategy);
    const live=strategy==='live-pd'?new LiveDisclosureMotion(previous??from,to,from,{mode,now:this.now}):null;
    const island=strategy==='island-force'?new IslandMotion(from,to,{Morph:SceneMorph,mode,now:this.now,detachedIds}):null;
    if(live)to=live.current;
    if(island)to=island.current;
    const morph=island?null:new SceneMorph(from,to);
    const pd=strategy==='endpoint-pd'&&duration!==0?new EndpointPD({distance:morph.maxTravel}):null;
    const clock=strategy==='bounded-smoothstep'&&duration!==0?new BoundedMotionClock():null;
    this.#session={to,target:{...target},fromPose:{x,y,scale},morph,duration,onComplete,pd,live,island,clock,elapsed:0,
      started:this.now(),manualCamera:false,previous:null,intervals:[],cpu:[],discardedMs:0,maxSteps:0};
  }
  resetMotionClock(){this.#session?.pd?.resetClock();this.#session?.live?.resetClock();this.#session?.island?.resetClock();this.#session?.clock?.reset();}
  finishImmediately(){if(this.#session){this.#session.duration=0;this.#session.pd=null;this.#session.clock=null;}}
  cancel(){this.#session=null;}
  releaseCamera(){if(this.#session)this.#session.manualCamera=true;}
  advanceLive(session,now,tick){
    const {live,morph,target,fromPose,cpu,intervals,started}=session;
    const scale=session.manualCamera?this.viewport.camera.scale:Math.max(this.viewport.camera.scale,target.scale);
    let done,progress;
    if(session.duration===0){
      session.to=live.finish();done=true;progress=1;
    }else{
      const frame=live.advance(now);session.to=frame.logical;
      session.discardedMs+=frame.discardedMs;session.maxSteps=Math.max(session.maxSteps,frame.steps);
      done=morph.sampleLive(frame,scale,live.survivors);progress=frame.reveal;
    }
    if(session.previous!==null)intervals.push(now-session.previous);
    session.previous=now;
    this.viewport.setScene(done?session.to:morph.scene,done?undefined:morph.index);
    if(!session.manualCamera)interpolateCameraPose(this.viewport.camera,fromPose,target,progress);
    this.draw(now);cpu.push(this.now()-tick);
    if(!done)return true;
    this.#session=null;
    session.onComplete({frames:cpu.length,p95FrameMs:p95(intervals),p95CpuMs:p95(cpu),started,
      discardedMs:session.discardedMs,maxSteps:session.maxSteps,relaxation:session.to.relaxation});
    return false;
  }
  advanceIsland(session,now,tick){
    const scale=session.manualCamera?this.viewport.camera.scale:Math.max(this.viewport.camera.scale,session.target.scale);
    const frame=session.duration===0?session.island.finish():session.island.advance(now,scale);
    session.to=frame.scene;
    session.discardedMs+=frame.discardedMs??0;session.maxSteps=Math.max(session.maxSteps,frame.steps??0);
    if(session.previous!==null)session.intervals.push(now-session.previous);
    session.previous=now;
    this.viewport.setScene(frame.scene,frame.done?undefined:frame.index);
    if(!session.manualCamera)interpolateCameraPose(this.viewport.camera,session.fromPose,session.target,frame.progress??0);
    this.draw(now);session.cpu.push(this.now()-tick);
    if(!frame.done)return true;
    this.#session=null;
    session.onComplete({frames:session.cpu.length,p95FrameMs:p95(session.intervals),p95CpuMs:p95(session.cpu),started:session.started,
      discardedMs:session.discardedMs,maxSteps:session.maxSteps,relaxation:frame.scene.relaxation});
    return false;
  }
  advance(now){
    const session=this.#session;if(!session)return false;
    const {to,target,fromPose,morph,duration,started,intervals,cpu}=session;
    const tick=this.now();
    if(session.live)return this.advanceLive(session,now,tick);
    if(session.island)return this.advanceIsland(session,now,tick);
    const scale=session.manualCamera?this.viewport.camera.scale:Math.max(this.viewport.camera.scale,target.scale);
    const frame=session.pd?.advance(now,scale),bounded=session.clock?.advance(now,()=>{});
    if(bounded)session.elapsed+=bounded.admittedMs;
    const elapsed=bounded?session.elapsed:now-started;
    const progress=frame?frame.progress:duration===0?1:Math.max(0,Math.min(1,elapsed/duration));
    const t=frame?progress:ease(progress);
    const timing=frame??bounded;
    if(timing){session.discardedMs+=timing.discardedMs;session.maxSteps=Math.max(session.maxSteps,timing.steps);}
    
    if(session.previous!==null)intervals.push(now-session.previous);
    session.previous=now;
    if(progress===1)this.viewport.setScene(to);
    else this.viewport.setScene(morph.sample(t),morph.index);
    if(!session.manualCamera)interpolateCameraPose(this.viewport.camera,fromPose,target,t);
    this.draw(now);cpu.push(this.now()-tick);
    if(progress<1)return true;
    this.#session=null;
    session.onComplete({frames:cpu.length,p95FrameMs:p95(intervals),p95CpuMs:p95(cpu),started,...(session.pd||session.clock?{discardedMs:session.discardedMs,maxSteps:session.maxSteps}:{})});
    return false;
  }
}
