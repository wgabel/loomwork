import {BoundedMotionClock,FIXED_STEP_MS} from './bounded-motion-clock.js';
import {EndpointPD} from './endpoint-pd.js';
import {createIslandDisclosure,createRoomDisclosure} from './island-disclosure.js';
import {withGeometry} from './disclosure-geometry.js';
import {enclosingDisk} from './island-reservation.js';
import {SpatialIndex} from './spatial.js';

const opacity=n=>n.opacity??1;
const footprint=n=>({...n,radius:n.footprintRadius??n.radius});
const EPS=1e-6;
function subset(scene,nodes){
 const ids=new Set(nodes.map(n=>n.id)),keep=e=>ids.has(e.from.id)&&ids.has(e.to.id);
 return withGeometry({...scene,edges:scene.edges.filter(keep),relationships:(scene.relationships??[]).filter(keep)},nodes);
}
function freeze(scene){return withGeometry(scene,scene.nodes.map(n=>({...n})));}

/** Relative linear sweep, including changing radii via a conservative maximum.
 * Existing overlap may not deepen. This gate never moves a node itself. */
export function sweepClear(a,b,c,d){
 const x=a.x-c.x,y=a.y-c.y,dx=b.x-d.x-x,dy=b.y-d.y-y;
 const vv=dx*dx+dy*dy,t=vv?Math.max(0,Math.min(1,-(x*dx+y*dy)/vv)):0;
 const reach=Math.max(a.radius,b.radius)+Math.max(c.radius,d.radius);
 return Math.hypot(x+t*dx,y+t*dy)+EPS>=Math.min(reach,Math.hypot(x,y));
}
function movingClear(before,after,skip=()=>false){
 const ends=new Map(after.map(n=>[n.id,n])),index=new SpatialIndex(before);
 let maxTravel=0;
 for(const n of before){const b=ends.get(n.id);maxTravel=Math.max(maxTravel,Math.hypot(b.x-n.x,b.y-n.y));}
 if(maxTravel<EPS)return true;
 for(const a of before){
  const b=ends.get(a.id),travel=Math.hypot(b.x-a.x,b.y-a.y);
  if(travel<EPS)continue;
  const reach=a.radius+index.maxRadius+travel+maxTravel;
  for(const c of index.query({minX:a.x,maxX:a.x,minY:a.y,maxY:a.y},reach)){
   if(c.id===a.id||skip(a,c))continue;
   if(!sweepClear(a,b,c,ends.get(c.id)))return false;
  }
 }
 return true;
}
function occupied(bodies,nodes){
 const byId=new Map(nodes.map(n=>[n.id,footprint(n)])),out=[];
 for(const body of bodies){
  const members=body.memberIds.map(id=>byId.get(id)).filter(Boolean);
  if(members.length)out.push({id:body.id,...enclosingDisk(members[0],members.slice(1))});
 }
 return out;
}
/** Use a contextual entry path only when its whole growing disk remains in
 * its own reservation and avoids every other reservation. Otherwise grow
 * in place at the audited destination. */
function entryOrigins(endpoint,bodies,visible){
 const owner=new Map(),origins=new Map();
 for(const b of bodies)for(const id of b.memberIds)owner.set(id,b);
 const parents=new Map(endpoint.edges.map(e=>[e.to.id,e.from.id]));
 const index=new SpatialIndex(bodies);
 for(const n of endpoint.nodes){
  if(visible.byId.has(n.id))continue;
  const p=visible.byId.get(parents.get(n.id)),home=owner.get(n.id);
  let origin=n;
  if(p&&home&&owner.get(p.id)===home&&Math.hypot(p.x-home.x,p.y-home.y)<=home.radius+EPS){
   const reach=Math.hypot(n.x-p.x,n.y-p.y)+(n.footprintRadius??n.radius)+index.maxRadius;
   const near=index.query({minX:p.x,maxX:p.x,minY:p.y,maxY:p.y},reach);
   if(near.every(b=>b.id===home.id||sweepClear({...p,radius:0},footprint(n),b,b)&&Math.hypot(p.x-b.x,p.y-b.y)>=b.radius+footprint(n).radius-EPS))origin=p;
  }
  origins.set(n.id,origin);
 }
 return origins;
}

/** One staged transition, driven only by ProjectionTransition's existing RAF.
 * Exits fade in place before reserving space. Full reservations stay hidden
 * until logical settling AND the survivor paint catch-up have completed.
 * A failed sweep retains the last safe painted frame; no unsafe endpoint
 * is committed. A subsequent intent starts from that actual frame. */
export class IslandMotion {
 constructor(from,target,{Morph,mode='radial',now=()=>performance.now(),detachedIds=[]}){
  this.Morph=Morph;this.mode=mode;this.now=now;this.target=target;this.detachedIds=detachedIds;
  this.current=freeze(from);this.clock=new BoundedMotionClock();
  this.stats={status:'running',ticks:0,maxResidual:0,conflicts:[],activeGroups:0};
  // A partially revealed marker is not a certified full-size survivor.
  // Clear it from its actual painted pose before replanning on reversal.
  // This avoids freezing a child at an unsafe intermediate local slot.
  this.survivors=subset(this.current,this.current.nodes.filter(n=>opacity(n)===1&&target.byId.has(n.id)&&n.radius===target.byId.get(n.id).radius));
  const exiting=this.current.nodes.some(n=>opacity(n)>0&&!this.survivors.byId.has(n.id));
  if(exiting)this.beginMorph('exit',this.current,this.survivors,{inPlaceExits:true});
  else this.beginSolve();
 }
 beginMorph(stage,from,to,options){
  this.stage=stage;this.morph=new this.Morph(from,to,options);
  this.pd=new EndpointPD({distance:this.morph.maxTravel});this.goal=to;
 }
 beginSolve(){
  const nodes=this.target.nodes.filter(n=>this.survivors.byId.has(n.id)).map(n=>{
   const old=this.survivors.byId.get(n.id),copy={...n,x:old.x,y:old.y};
   for(const k of ['anchorX','anchorY'])if(copy[k]!==undefined)copy[k]=old[k]??old[k==='anchorX'?'x':'y'];
   return copy;
  });
  const baseline=subset(this.target,nodes);
  // Collapse only changes membership and disclosure styling; no physics.
  if(nodes.length===this.target.nodes.length){
   this.endpoint=baseline;this.goal=baseline;this.stage='complete';return;
  }
  const ids=new Set(this.target.nodes.map(n=>n.id));
  this.adapter=createIslandDisclosure(baseline,this.target,{mode:this.mode,detachedIds:this.detachedIds.filter(id=>ids.has(id))});
  this.installAdapter();
 }
 installAdapter(){
  this.logical=this.adapter.snapshot();this.last=this.logical;
  this.bodyOwners=new Map();
  for(const b of this.logical.bodies)for(const id of b.memberIds)this.bodyOwners.set(id,b.id);
  this.stage='move';this.clock.reset();this.survivorIds=new Set(this.survivors.nodes.map(n=>n.id));
  this.morph=new this.Morph(this.survivors,this.paint(this.logical.visible));
 }
 // Retry from the last actually painted survivor pose, not the failed
 // logical endpoint. The fallback keeps the expansion intent and makes
 // room by translating the other rigid islands along a common axis.
 beginRoom(){
  if(!this.target.islandPush||this.roomAttempted)return false;
  this.roomAttempted=true;
  const nodes=this.current.nodes.filter(n=>opacity(n)===1&&this.target.byId.has(n.id)&&n.radius===this.target.byId.get(n.id).radius).map(n=>({...n}));
  this.survivors=subset(this.current,nodes);
  this.adapter=createRoomDisclosure(this.survivors,this.target,{mode:this.mode,detachedIds:this.detachedIds.filter(id=>this.target.byId.has(id))});
  this.installAdapter();return this.adapter.status==='settled';
 }
 paint(scene){
  return withGeometry(scene,scene.nodes.map(n=>{
   const old=this.survivors.byId.get(n.id),copy={...n,radius:old.radius,collapsed:old.collapsed};
   if(old.opacity!==undefined)copy.opacity=old.opacity;
   return copy;
  }));
 }
 resetClock(){this.clock.reset();this.pd?.resetClock();this.last=this.logical;}
 report(scene,status=this.stats.status,conflicts=this.stats.conflicts){
  scene.relaxation={...this.stats,status,conflicts,phase:this.stage};return scene;
 }
 result(scene,done,steps=0,discardedMs=0,progress=done?1:0){
  this.current=scene;return {scene,index:done?undefined:this.morph?.index,done,steps,discardedMs,progress};
 }
 fail(kind){
  this.stats.status='blocked';this.stats.conflicts=[...this.stats.conflicts,{ids:[],kind}];
  return this.result(this.report(freeze(this.current),'blocked'),true,0,0,0);
 }
 updateStats(s){
  this.stats={status:s.status,ticks:s.ticks,maxResidual:s.maxResidual,conflicts:s.conflicts,activeGroups:s.status==='running'?s.bodies.filter(b=>b.vx||b.vy).length:0};
 }
 advance(now,scale){
  if(this.stage==='complete')return this.result(this.report(this.goal,'settled'),true);
  if(this.stage==='exit'||this.stage==='reveal'){
   const f=this.pd.advance(now,scale),scene=this.morph.sample(f.progress);
   if(f.done&&this.stage==='exit'){
    this.survivors=freeze(scene);this.current=this.survivors;this.beginSolve();
    return {scene:this.report(scene,'running'),index:undefined,done:false,steps:f.steps,discardedMs:f.discardedMs};
   }
   if(f.done){this.stats.status='settled';return this.result(this.report(scene,'settled'),true,f.steps,f.discardedMs);}
   return this.result(this.report(scene,'running'),false,f.steps,f.discardedMs,this.stage==='reveal'?f.progress:0);
  }
  const start=this.now();let count=0;
  const f=this.clock.advance(now,dt=>{
   if(this.adapter.status!=='running')return;
   this.last=this.logical;this.adapter.step(dt);this.logical=this.adapter.snapshot();count++;
  },()=>this.adapter.status!=='running'||count===0||this.now()-start<4);
  const s=this.logical;this.updateStats(s);
  if(s.status!=='running'&&s.status!=='settled'){
   if(this.beginRoom())return {scene:this.report(this.current,'running'),index:undefined,done:false,steps:count,discardedMs:f.discardedMs};
   return this.fail('reservation-blocked');
  }
  const terminal=s.status==='settled',logical=this.paint(s.visible),previous=this.paint(terminal?s.visible:this.last.visible);
  const validate=(a,b)=>{
   if(!movingClear(a.map(footprint),b.map(footprint),(x,y)=>this.bodyOwners.get(x.id)===this.bodyOwners.get(y.id)))return false;
   return movingClear(occupied(s.bodies,a),occupied(s.bodies,b));
  };
  const ready=this.morph.sampleLive({logical,previous,alpha:terminal?1:f.alpha,reveal:1,ready:terminal,
   capPx:12*Math.min(1,f.admittedMs/FIXED_STEP_MS)},scale,this.survivorIds,validate);
  if(this.morph.liveConflict){
   if(this.beginRoom())return {scene:this.report(this.current,'running'),index:undefined,done:false,steps:count,discardedMs:f.discardedMs};
   return this.fail('unsafe-painted-sweep');
  }
  if(ready&&s.endpoint){
   this.endpoint=s.endpoint;this.survivors=freeze(logical);
   this.beginMorph('reveal',this.survivors,this.endpoint,{entryOrigins:entryOrigins(this.endpoint,s.bodies,this.survivors)});
   this.current=this.survivors;
   return {scene:this.report(this.survivors,'running'),index:undefined,done:false,steps:count,discardedMs:f.discardedMs};
  }
  return this.result(this.report(this.morph.scene,'running'),false,count,f.discardedMs);
 }
 finish(){
  if(this.stage==='exit'){this.survivors=freeze(this.goal);this.current=this.survivors;this.beginSolve();}
  if(this.stage==='move'){
   while(this.adapter.status==='running')this.adapter.step(1/60);
   let s=this.adapter.snapshot();this.updateStats(s);
   if(!s.endpoint&&this.beginRoom()){s=this.adapter.snapshot();this.updateStats(s);}
   if(!s.endpoint)return this.fail('reservation-blocked');
   this.endpoint=s.endpoint;
  }
  this.stats.status='settled';return this.result(this.report(freeze(this.endpoint??this.goal),'settled'),true);
 }
}
