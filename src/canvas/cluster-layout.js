import {radiusOf,structureMarker} from './layout.js';
import {projectRelationships} from './relationships.js';
import {organizationColors} from '../presentation/entity-colors.js';

// World-space constraints, independent of camera and expansion history.
const TAU=2*Math.PI,minRadius=64,nodeGap=16,branchGap=32,rootGap=80;
const origin={x:0,y:0};
const dot=(a,b)=>a.x*b.x+a.y*b.y;
const along=(u,d)=>({x:u.x*d,y:u.y*d});
const translate=(a,p)=>({x:a.x+p.x,y:a.y+p.y,r:a.r});
const gapBetween=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)-a.r-b.r;
const diskBounds=d=>({minX:d.x-d.r,minY:d.y-d.r,maxX:d.x+d.r,maxY:d.y+d.r});
const union=(a,b)=>({minX:Math.min(a.minX,b.minX),minY:Math.min(a.minY,b.minY),maxX:Math.max(a.maxX,b.maxX),maxY:Math.max(a.maxY,b.maxY)});
const padding=e=>e.children.length?branchGap/2:nodeGap/2;

/** Smallest disk enclosing two disks. Unlike a disk forced to be centered
 * on the branch anchor, this grows linearly along a single-child chain. */
function enclose(a,b){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  if(a.r>=d+b.r)return a;
  if(b.r>=d+a.r)return b;
  const r=(d+a.r+b.r)/2,k=(r-a.r)/d;
  return {x:a.x+dx*k,y:a.y+dy*k,r};
}

/** All automatic siblings share a radius. A child's territory must fit
 * inside its angular slot; the incoming slot remains empty at non-roots.
 * For a fixed obstacle, compute the interval of radii that would intersect
 * it, rather than moving any child individually. */
function blockedInterval(child,obstacle,gap){
  const u=child.unit,delta={x:obstacle.x-child.disk.x,y:obstacle.y-child.disk.y};
  const projection=dot(delta,u),side=Math.abs(delta.x*u.y-delta.y*u.x);
  const reach=child.disk.r+obstacle.r+gap;
  if(side>=reach)return null;
  const half=Math.sqrt(Math.max(0,(reach-side)*(reach+side)));
  return [projection-half,projection+half];
}
function commonRadius(entry,automatic,fixed){
  if(!automatic.length)return 0;
  let distance=minRadius;
  const n=entry.children.length,half=Math.PI/(n+(entry.parent?1:0));
  const sin=Math.sin(half),cos=Math.cos(half),intervals=[];
  for(const child of automatic){
    const u=child.unit,d=child.disk;
    distance=Math.max(distance,entry.radius+child.radius+nodeGap);
    // For one child of a root there is no sibling sector to constrain.
    if(n>1||entry.parent){
      const forward=dot(d,u),side=Math.abs(d.x*u.y-d.y*u.x);
      distance=Math.max(distance,(d.r+padding(child)+side*Math.max(0,cos))/sin-forward);
    }
    const own=blockedInterval(child,entry.own,nodeGap);
    if(own)intervals.push(own);
    for(const f of fixed){
      const interval=blockedInterval(child,f.disk,padding(child)+padding(f.entry));
      if(interval)intervals.push(interval);
    }
  }
  intervals.sort((a,b)=>a[0]-b[0]);
  for(const [lo,hi] of intervals){
    if(distance<=lo)break;
    if(distance<hi)distance=hi+1e-7;
  }
  return distance;
}
function recordConflict(conflicts,a,b,first,second){
  if(gapBetween(a,b)<-1e-6)conflicts.push({ids:[first,second],kind:'pinned-territory'});
}

/** Measure children after their own territories have settled. Pins remain
 * exact parent-anchor offsets and are explicit exceptions to symmetry. */
function measure(entry,conflicts){
  const fixed=[],automatic=[];
  for(const child of entry.children){
    if(child.pin?.anchor){
      child.offset=child.pin.anchor;
      const disk=translate(child.disk,child.offset);
      recordConflict(conflicts,entry.own,disk,entry.id,child.id);
      for(const f of fixed)recordConflict(conflicts,f.disk,disk,f.entry.id,child.id);
      fixed.push({entry:child,disk});
    }else automatic.push(child);
  }
  const distance=commonRadius(entry,automatic,fixed);
  for(const child of automatic)child.offset=along(child.unit,distance);
  let enclosing=entry.own,centered=entry.radius+Math.hypot(entry.own.x,entry.own.y);
  for(const child of entry.children){
    const disk=translate(child.disk,child.offset);
    enclosing=enclose(enclosing,disk);
    centered=Math.max(centered,Math.hypot(disk.x,disk.y)+disk.r);
  }
  // Prefer a centered territory whenever it is no larger. No cached
  // positions are involved, so collapse/reopen cannot accumulate drift.
  entry.disk=centered<enclosing.r?{...origin,r:centered}:enclosing;
}

/** Assign incoming directions before measuring, since a pinned child uses
 * its explicit world-axis offset. Self-only offsets do not rotate a branch. */
function childDirection(entry,index,count){
  const slots=count+(entry.parent?1:0);
  return entry.angle+(entry.parent?-Math.PI+(index+1)*TAU/slots:index*TAU/slots);
}

function placeRoots(roots,conflicts){
  const occupied=[];
  const primary=roots[0];
  primary.offset=primary.pin?.anchor??origin;
  const reserve=e=>{
    const disk=translate(e.disk,e.offset);
    for(const f of occupied)recordConflict(conflicts,f.disk,disk,f.entry.id,e.id);
    occupied.push({entry:e,disk});
  };
  reserve(primary);
  for(const root of roots.slice(1))if(root.pin?.anchor){root.offset=root.pin.anchor;reserve(root);}
  let right=occupied.reduce((max,f)=>Math.max(max,f.disk.x+f.disk.r),-Infinity);
  for(const root of roots.slice(1)){
    if(root.pin?.anchor)continue;
    root.offset={x:right+rootGap+root.disk.r-root.disk.x,y:primary.offset.y-root.disk.y};
    right+=rootGap+2*root.disk.r;
  }
}

/** Iterative direction, territory measurement and placement passes.
 * Geometry is settled once per projection change; no physics or frame loop.
 * Manual positions are applied here because their territories affect packing. */
export function buildClusterScene(workspace,{manualLayout=true}={}){
  const org=workspace.organization,prefs=manualLayout?workspace.layoutFor('cluster'):{get:()=>undefined},colors=organizationColors(org),entries=[],roots=[],layoutConflicts=[];
  const stack=workspace.visibleRoots.map(id=>({id,parent:null,angle:0})).reverse();
  while(stack.length){
    const {id,parent,angle}=stack.pop(),node=org.get(id),pin=prefs.get(id,node.parentId),radius=radiusOf(org,node);
    const fixed=pin?.anchor;
    const direction=parent&&fixed&&Math.hypot(fixed.x,fixed.y)>1e-8?Math.atan2(fixed.y,fixed.x):angle;
    const own={...(pin?.self??origin),r:radius};
    const e={id,node,parent,pin,radius,angle:direction,unit:{x:Math.cos(direction),y:Math.sin(direction)},own,disk:own,children:[],offset:origin};
    entries.push(e);(parent?parent.children:roots).push(e);
    const children=workspace.visibleChildren(id);
    for(let i=children.length-1;i>=0;i--)stack.push({id:children[i],parent:e,angle:childDirection(e,i,children.length)});
  }
  for(let i=entries.length-1;i>=0;i--)measure(entries[i],layoutConflicts);
  placeRoots(roots,layoutConflicts);
  const nodes=[],edges=[],byId=new Map(),packing=new Map();let bounds=null;
  for(const e of entries){
    const parent=byId.get(e.node.parentId);
    const anchorX=(parent?.anchorX??0)+e.offset.x,anchorY=(parent?.anchorY??0)+e.offset.y;
    const x=anchorX+e.own.x,y=anchorY+e.own.y;
    const item=structureMarker(workspace,e.node,colors.get(e.id),x,y);
    item.anchorX=anchorX;item.anchorY=anchorY;if(e.pin)item.pinned=true;
    nodes.push(item);byId.set(e.id,item);
    packing.set(e.id,{parentId:e.node.parentId,x:e.offset.x,y:e.offset.y,bounds:diskBounds(e.disk)});
    const b=diskBounds({x,y,r:item.radius});bounds=bounds?union(bounds,b):b;
    if(parent)edges.push({from:parent,to:item,minX:Math.min(parent.x,x),minY:Math.min(parent.y,y),maxX:Math.max(parent.x,x),maxY:Math.max(parent.y,y)});
  }
  return {nodes,edges,byId,bounds,packing,layoutConflicts,relationships:projectRelationships(org,byId)};
}
