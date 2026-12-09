import {SpatialIndex} from './spatial.js';

const TAU=2*Math.PI,EPS=1e-6;
const anchor=n=>({x:n.anchorX??n.x,y:n.anchorY??n.y});
const direction=a=>({x:Math.cos(a),y:Math.sin(a)});
const collision=(a,b,gap)=>Math.hypot(a.x-b.x,a.y-b.y)<a.radius+b.radius+gap-EPS/2;
const pointBounds=n=>({minX:n.x,minY:n.y,maxX:n.x,maxY:n.y});
function translate(n,x,y){
 n.x+=x;n.y+=y;
 if(n.anchorX!==undefined)n.anchorX+=x;
 if(n.anchorY!==undefined)n.anchorY+=y;
}
function setPosition(n,x,y){translate(n,x-n.x,y-n.y);}

/** Distance interval along unit ray in which a moving circle hits a fixed
 * circle. Exact for marker geometry, not an enclosing subtree rectangle. */
function blocked(origin,u,r,other,gap){
 const dx=other.x-origin.x,dy=other.y-origin.y,reach=r+other.radius+gap;
 const side=Math.abs(dx*u.y-dy*u.x);
 if(side>=reach)return null;
 const projection=dx*u.x+dy*u.y,half=Math.sqrt((reach-side)*(reach+side));
 return [projection-half,projection+half];
}
function firstFree(intervals,start){
 intervals.sort((a,b)=>a[0]-b[0]);
 let d=start;
 for(const [lo,hi] of intervals){
  if(d<=lo)break;
  if(d<hi)d=hi+EPS;
 }
 return d;
}

/** Partition the visible tree into rigid off-path branches. The expanded
 * parent, its ancestors, and branches containing explicit pins are fixed.
 * Pin-containing groups are conservatively fixed in this prototype. */
function groupsFor(current,ordered,parents,parent){
 const path=new Set();
 for(let id=parent.id;id!=null;id=parents.get(id))path.add(id);
 const groups=new Map(),fixed=[];
 for(const node of ordered){
  const n=current.get(node.id);if(!n)continue;
  if(path.has(n.id)){fixed.push(n);continue;}
  let group=groups.get(parents.get(n.id));
  if(!group)group={nodes:[],ids:new Set(),fixed:false};
  group.nodes.push(n);group.ids.add(n.id);group.fixed ||= Boolean(n.pinned);
  groups.set(n.id,group);
 }
 for(const group of new Set(groups.values()))if(group.fixed)fixed.push(...group.nodes);
 return {groups,fixed};
}
function ring(parent,ancestor,templates,targetParent,fixed,gap){
 const axis=ancestor?Math.atan2(parent.y-ancestor.y,parent.x-ancestor.x):0;
 const count=templates.length,slots=count+(ancestor?1:0),maxRadius=Math.max(...templates.map(n=>n.radius));
 const automatic=[],pinned=[];
 for(let i=0;i<count;i++){
  const template=templates[i],n={...template};
  if(n.pinned){
   // A pin is a parent-relative world-axis anchor plus a self-only offset.
   const old=anchor(targetParent),actual=anchor(parent);
   translate(n,actual.x-old.x,actual.y-old.y);pinned.push(n);
  }else{
   const angle=axis+(ancestor?-Math.PI+(i+1)*TAU/slots:i*TAU/slots);
   automatic.push({n,u:direction(angle)});
  }
 }
 let distance=Math.max(64,parent.radius+maxRadius+gap);
 if(slots>1&&count>1)distance=Math.max(distance,(2*maxRadius+gap)/(2*Math.sin(Math.PI/slots)));
 const intervals=[];
 for(const {n,u} of automatic)for(const obstacle of [...fixed,...pinned]){
  const interval=blocked(parent,u,n.radius,obstacle,gap);
  if(interval)intervals.push(interval);
 }
 distance=firstFree(intervals,distance);
 for(const {n,u} of automatic){
  setPosition(n,parent.x+u.x*distance,parent.y+u.y*distance);
  // Automatic anchors coincide with the marker.
  if(n.anchorX!==undefined){n.anchorX=n.x;n.anchorY=n.y;}
 }
 return {nodes:templates.map(t=>automatic.find(a=>a.n.id===t.id)?.n??pinned.find(n=>n.id===t.id)),distance};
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
function links(edges,byId){
 return edges.map(e=>{
  const from=byId.get(e.from.id),to=byId.get(e.to.id);
  return {...e,from,to,minX:Math.min(from.x,to.x),minY:Math.min(from.y,to.y),maxX:Math.max(from.x,to.x),maxY:Math.max(from.y,to.y)};
 });
}
function sceneBounds(nodes){
 const b={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 for(const n of nodes){b.minX=Math.min(b.minX,n.x-n.radius);b.minY=Math.min(b.minY,n.y-n.radius);b.maxX=Math.max(b.maxX,n.x+n.radius);b.maxY=Math.max(b.maxY,n.y+n.radius);}
 return nodes.length?b:{minX:0,minY:0,maxX:0,maxY:0};
}

/** Incremental disclosure of a parent-before-child scene. Intended for
 * expand/collapse, not arbitrary reparenting, edits or cold layout. Inputs
 * are immutable; the caller owns the last settled scene, not global state.
 * Bounded search failure is reported rather than silently reflowing. */
export function incrementalDisclosure(previous,target,{gap=16}={}){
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
  const fresh=ring(parent,ancestor,children,template,fixed,gap);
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
 const nodes=target.nodes.map(n=>current.get(n.id)),byId=new Map(nodes.map(n=>[n.id,n]));
 let movedCount=0,maxDisplacement=0,totalDisplacement=0;
 for(const n of nodes){
  const old=previous.byId.get(n.id);if(!old)continue;
  const d=Math.hypot(n.x-old.x,n.y-old.y);
  if(d>EPS){movedCount++;maxDisplacement=Math.max(maxDisplacement,d);totalDisplacement+=d;}
 }
 return {...target,nodes,byId,edges:links(target.edges,byId),relationships:links(target.relationships??[],byId),
  bounds:sceneBounds(nodes),packing:undefined,disclosure:{movedCount,movedGroups,maxDisplacement,totalDisplacement,conflicts}};
}
