import {SpatialIndex} from './spatial.js';
import {EPS,collision,pointBounds,translate,blocked,firstFree,rigidGroups,placeChildren,withGeometry} from './disclosure-geometry.js';

const TAU=2*Math.PI;
const direction=a=>({x:Math.cos(a),y:Math.sin(a)});
function groupsFor(current,ordered,parents,parent){
 const path=new Set();
 for(let id=parent.id;id!=null;id=parents.get(id))path.add(id);
 return rigidGroups(current,ordered,parents,path);
}
/** Search sampled directions, taking the first exact free distance along
 * each ray. Only a group already hit by the newly revealed ring may move.
 * Candidates are checked against all nearby other markers; thus no
 * speculative cascade or per-frame force simulation is required. */
function nearestTranslation(group,index,hit,gap,limit){
 const normal=Math.atan2(hit.old.y-hit.fresh.y,hit.old.x-hit.fresh.x);
 let best=null;
 for(let i=0;i<16;i++){
  const u=direction(normal+i*TAU/16),intervals=[],reach=best?.distance??limit;
  for(const n of group.nodes){
   const x=n.x+u.x*reach,y=n.y+u.y*reach;
   const box={minX:Math.min(n.x,x),minY:Math.min(n.y,y),maxX:Math.max(n.x,x),maxY:Math.max(n.y,y)};
   for(const other of index.query(box,n.radius+index.maxRadius+gap)){
    if(group.ids.has(other.id))continue;
    const interval=blocked(n,u,n.radius,other,gap);
    if(interval)intervals.push(interval);
   }
  }
  const distance=firstFree(intervals,0);
  if(distance<=reach&&(!best||distance<best.distance-EPS))best={x:u.x*distance,y:u.y*distance,distance};
 }
 return best;
}
/** Incremental disclosure of a parent-before-child scene. Intended for
 * expand/collapse, not arbitrary reparenting, edits or cold layout. Inputs
 * are immutable; the caller owns the last settled scene, not global state.
 * Bounded search failure is reported rather than silently reflowing. */
export function incrementalDisclosure(previous,target,{gap=16,mode='radial'}={}){
 const current=new Map(),parents=new Map(target.edges.map(e=>[e.to.id,e.from.id])),pending=new Map(),conflicts=[],conflictKeys=new Set();
 for(const n of target.nodes){
  const old=previous.byId.get(n.id);
  if(old){const copy={...n,x:old.x,y:old.y};if(old.anchorX!==undefined){copy.anchorX=old.anchorX;copy.anchorY=old.anchorY;}current.set(n.id,copy);}
  else if(!parents.has(n.id))current.set(n.id,{...n});
  else{
   const parent=parents.get(n.id);
   if(!pending.has(parent))pending.set(parent,[]);
   pending.get(parent).push(n);
  }
 }
 let movedGroups=0;
 const report=(a,b)=>{
  const ids=[a.id,b.id].sort(),key=JSON.stringify(ids);
  if(!conflictKeys.has(key)){conflictKeys.add(key);conflicts.push({ids,kind:'unresolved-clearance'});}
 };
 for(const template of target.nodes){
  const children=pending.get(template.id);if(!children?.length)continue;
  const parent=current.get(template.id),ancestor=current.get(parents.get(template.id));
  const {groups,fixed}=groupsFor(current,target.nodes,parents,parent);
  const fresh=placeChildren(parent,ancestor,children,template,fixed,gap,mode);
  const obstacles=new Map();
  let index=new SpatialIndex([...current.values()]);
  for(const n of fresh.nodes){
   for(const other of index.query(pointBounds(n),n.radius+index.maxRadius+gap)){
    if(!collision(n,other,gap))continue;
    const group=groups.get(other.id);
    if(group&&!group.fixed&&!obstacles.has(group))obstacles.set(group,{fresh:n,old:other});
   }
  }
  for(const n of fresh.nodes)current.set(n.id,n);
  index=new SpatialIndex([...current.values()]);
  for(const [group,hit] of obstacles){
   const displacement=nearestTranslation(group,index,hit,gap,Math.max(256,fresh.distance*2));
   if(!displacement)continue;
   if(displacement.distance>EPS){
    for(const n of group.nodes)translate(n,displacement.x,displacement.y);
    movedGroups++;index=new SpatialIndex([...current.values()]);
   }
  }
  for(const n of fresh.nodes)for(const other of index.query(pointBounds(n),n.radius+index.maxRadius+gap))
   if(n!==other&&collision(n,other,gap))report(n,other);
 }
 const nodes=target.nodes.map(n=>current.get(n.id));
 let movedCount=0,maxDisplacement=0,totalDisplacement=0;
 for(const n of nodes){
  const old=previous.byId.get(n.id);if(!old)continue;
  const d=Math.hypot(n.x-old.x,n.y-old.y);
  if(d>EPS){movedCount++;maxDisplacement=Math.max(maxDisplacement,d);totalDisplacement+=d;}
 }
 return {...withGeometry(target,nodes),disclosure:{movedCount,movedGroups,maxDisplacement,totalDisplacement,conflicts}};
}
