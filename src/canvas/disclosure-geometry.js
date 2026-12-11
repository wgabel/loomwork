import {childSlotPlan} from './child-slots.js';

export const EPS=1e-6;
export const anchor=n=>({x:n.anchorX??n.x,y:n.anchorY??n.y});
export const collision=(a,b,gap)=>Math.hypot(a.x-b.x,a.y-b.y)<a.radius+b.radius+gap-EPS/2;
export const pointBounds=n=>({minX:n.x,minY:n.y,maxX:n.x,maxY:n.y});
export function translate(n,x,y){
 n.x+=x;n.y+=y;
 if(n.anchorX!==undefined)n.anchorX+=x;
 if(n.anchorY!==undefined)n.anchorY+=y;
}
function setPosition(n,x,y){translate(n,x-n.x,y-n.y);}

/** Distance interval along unit ray in which a moving circle hits a fixed
 * circle. Exact for marker geometry, not an enclosing subtree rectangle. */
export function blocked(origin,u,r,other,gap){
 const dx=other.x-origin.x,dy=other.y-origin.y,reach=r+other.radius+gap;
 const side=Math.abs(dx*u.y-dy*u.x);
 if(side>=reach)return null;
 const projection=dx*u.x+dy*u.y,half=Math.sqrt((reach-side)*(reach+side));
 return [projection-half,projection+half];
}
export function firstFree(intervals,start){
 intervals.sort((a,b)=>a[0]-b[0]);
 let d=start;
 for(const [lo,hi] of intervals){
  if(d<=lo)break;
  if(d<hi)d=hi+EPS;
 }
 return d;
}

/** Partition the visible tree into rigid off-path branches. The caller's
 * fixed path and branches containing explicit pins are fixed.
 * Pin-containing groups are conservatively fixed in this prototype. */
export function rigidGroups(current,ordered,parents,path){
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
export function placeChildren(parent,ancestor,templates,targetParent,fixed,gap,mode='radial'){
 const plan=childSlotPlan({parent,ancestor,children:templates,gap,mode});
 const automatic=[],pinned=[];
 for(let i=0;i<templates.length;i++){
  const template=templates[i],n={...template};
  if(n.pinned){
   // A pin is a parent-relative world-axis anchor plus a self-only offset.
   const old=anchor(targetParent),actual=anchor(parent);
   if(!n.worldPinned)translate(n,actual.x-old.x,actual.y-old.y);pinned.push(n);
  }else{
   automatic.push({n,u:plan.rays[i].direction,origin:plan.rays[i].origin});
  }
 }
 let distance=plan.distance;
 const intervals=[];
 for(const {n,u,origin} of automatic)for(const obstacle of [...fixed,...pinned]){
  const interval=blocked(origin,u,n.radius,obstacle,gap);
  if(interval)intervals.push(interval);
 }
 distance=firstFree(intervals,distance);
 for(const {n,u,origin} of automatic){
  setPosition(n,origin.x+u.x*distance,origin.y+u.y*distance);
  // Automatic anchors coincide with the marker.
  if(n.anchorX!==undefined){n.anchorX=n.x;n.anchorY=n.y;}
 }
 const byId=new Map([...automatic.map(a=>a.n),...pinned].map(n=>[n.id,n]));
 return {nodes:templates.map(t=>byId.get(t.id)),distance};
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

export function withGeometry(target,nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return {...target,nodes,byId,edges:links(target.edges,byId),relationships:links(target.relationships??[],byId),bounds:sceneBounds(nodes),packing:undefined};
}
