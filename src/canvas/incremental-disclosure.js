import {SpatialIndex} from './spatial.js';
import {siblingTerritories,territoryConstraint,territoryObstacles,territoryHits} from './sibling-territories.js';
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
 * speculative cascade or per-frame force simulation is required. Local
 * sibling reservations participate in the same translation search. */
function nearestTranslation(group,index,territories,constrained,hit,gap,limit,directions=null,allowed=()=>true){
 const normal=Math.atan2(hit.old.y-hit.fresh.y,hit.old.x-hit.fresh.x);
 const rays=directions??Array.from({length:16},(_,i)=>direction(normal+i*TAU/16));
 const shapes=[...group.nodes,...territories.filter(t=>group.ids.has(t.id))];
 let best=null;
 for(const u of rays){
  const intervals=[],reach=best?.distance??limit;
  for(const n of shapes){
   const x=n.x+u.x*reach,y=n.y+u.y*reach;
   const box={minX:Math.min(n.x,x),minY:Math.min(n.y,y),maxX:Math.max(n.x,x),maxY:Math.max(n.y,y)};
   for(const other of territoryObstacles(n,index,territories,gap,box)){
    if(group.ids.has(other.id)||!constrained(n,other))continue;
    const interval=blocked(n,u,n.radius,other,gap);
    if(interval)intervals.push(interval);
   }
  }
  const distance=firstFree(intervals,0);
  if(distance<=reach&&allowed(u,distance)&&(!best||distance<best.distance-EPS))best={x:u.x*distance,y:u.y*distance,distance};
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
  if(old){const copy={...n,x:old.x,y:old.y,anchorX:old.anchorX??old.x,anchorY:old.anchorY??old.y};current.set(n.id,copy);}
  else if(!parents.has(n.id))current.set(n.id,{...n});
  else{
   const parent=parents.get(n.id);
   if(!pending.has(parent))pending.set(parent,[]);
   pending.get(parent).push(n);
  }
 }
 let movedGroups=0;
 const constrained=territoryConstraint(parents);
 const report=(a,b,kind='unresolved-clearance')=>{
  const ids=[a.id,b.id].sort(),key=JSON.stringify([kind,...ids]);
  if(!conflictKeys.has(key)){conflictKeys.add(key);conflicts.push({ids,kind});}
 };
 for(const template of target.nodes){
  const children=pending.get(template.id);if(!children?.length)continue;
  const parent=current.get(template.id),ancestor=current.get(parents.get(template.id));
  const {groups,fixed}=groupsFor(current,target.nodes,parents,parent);
  const fresh=placeChildren(parent,ancestor,children,template,fixed,gap,mode);
  const obstacles=new Map();
  for(const n of fresh.nodes)current.set(n.id,n);
  let index,territories,island;
  const refresh=()=>{
   const nodes=[...current.values()];
   index=new SpatialIndex(nodes);territories=siblingTerritories(nodes,parents);
   island=territories.find(t=>t.id===parent.id);
  };
  refresh();
  const collect=()=>{
   const contacts=[];
   for(const n of fresh.nodes)for(const other of index.query(pointBounds(n),n.radius+index.maxRadius+gap)){
    if(n!==other&&collision(n,other,gap))contacts.push({fresh:n,old:other,kind:'unresolved-clearance'});
   }
   if(island)for(const other of territoryHits(island,index,territories,gap,constrained)){
    contacts.push({fresh:island,old:other,kind:'unresolved-territory'});
   }
   return contacts;
  };
  for(const hit of collect()){
   const group=groups.get(hit.old.id);
   if(group&&!group.fixed&&!obstacles.has(group))obstacles.set(group,hit);
  }
  for(const [group,hit] of obstacles){
   const displacement=nearestTranslation(group,index,territories,constrained,hit,gap,Math.max(256,fresh.distance*2,(island?.radius??0)*4));
   if(!displacement)continue;
   if(displacement.distance>EPS){
    for(const n of group.nodes)translate(n,displacement.x,displacement.y);
    movedGroups++;refresh();
   }
  }
  // If a fixed neighboring island encloses the proposed ring, growing
  // the ring cannot help. As a last resort move the expanding, unpinned
  // branch along its incoming axis, preserving ring symmetry and pins.
  // Never move an ancestor or silently accept a failed constraint.
  const unresolved=collect();
  if(unresolved.some(h=>h.kind==='unresolved-territory')){
   const path=new Set();
   for(let id=parents.get(parent.id);id!=null;id=parents.get(id))path.add(id);
   const whole=rigidGroups(current,target.nodes,parents,path).groups.get(parent.id);
   if(whole&&!whole.fixed){
    const dx=parent.x-(ancestor?.x??parent.x-1),dy=parent.y-(ancestor?.y??parent.y),distance=Math.hypot(dx,dy);
    const u=distance?{x:dx/distance,y:dy/distance}:{x:1,y:0};
    const rays=ancestor?[u,{x:-u.x,y:-u.y}]:null;
    const allowed=(v,d)=>!ancestor||v.x*u.x+v.y*u.y>=0||d<distance-EPS;
    const hit=unresolved.find(h=>h.kind==='unresolved-territory');
    const displacement=nearestTranslation(whole,index,territories,constrained,{fresh:hit.old,old:hit.fresh},gap,Math.max(512,fresh.distance*4,(island?.radius??0)*8),rays,allowed);
    if(displacement&&displacement.distance>EPS){
     for(const n of whole.nodes)translate(n,displacement.x,displacement.y);
     movedGroups++;refresh();
    }
   }
  }
 }
 const nodes=target.nodes.map(n=>current.get(n.id));
 // Multiple disclosures can change geometry accepted by earlier steps.
 // Audit the final endpoint, rather than reporting stale intermediate
 // contacts. Do not repair unrelated pre-existing cold/manual overlaps.
 if(pending.size){
  const index=new SpatialIndex(nodes),territories=siblingTerritories(nodes,parents);
  for(const n of nodes){
   if(previous.byId.has(n.id)||!parents.has(n.id))continue;
   for(const other of index.query(pointBounds(n),n.radius+index.maxRadius+gap)){
    if(n!==other&&collision(n,other,gap))report(n,other);
   }
  }
  for(const island of territories){
   if(!pending.has(island.id))continue;
   for(const other of territoryHits(island,index,territories,gap,constrained))report(island,other,'unresolved-territory');
  }
 }
 let movedCount=0,maxDisplacement=0,totalDisplacement=0;
 for(const n of nodes){
  const old=previous.byId.get(n.id);if(!old)continue;
  const d=Math.hypot(n.x-old.x,n.y-old.y);
  if(d>EPS){movedCount++;maxDisplacement=Math.max(maxDisplacement,d);totalDisplacement+=d;}
 }
 return {...withGeometry(target,nodes),disclosure:{movedCount,movedGroups,maxDisplacement,totalDisplacement,conflicts}};
}
