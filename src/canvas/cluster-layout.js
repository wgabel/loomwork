import {radiusOf,structureMarker} from './layout.js';
import {projectRelationships} from './relationships.js';
import {organizationColors} from '../presentation/entity-colors.js';

// World-space padding: related leaf markers are tighter than whole branches.
const leafGap=12,branchGap=32,rootGap=80;
const rect=(x,y,r)=>({minX:x-r,minY:y-r,maxX:x+r,maxY:y+r});
const translate=(b,x,y)=>({minX:b.minX+x,minY:b.minY+y,maxX:b.maxX+x,maxY:b.maxY+y});
const pad=(b,n)=>({minX:b.minX-n,minY:b.minY-n,maxX:b.maxX+n,maxY:b.maxY+n});
const union=(a,b)=>({minX:Math.min(a.minX,b.minX),minY:Math.min(a.minY,b.minY),maxX:Math.max(a.maxX,b.maxX),maxY:Math.max(a.maxY,b.maxY)});
const width=b=>b.maxX-b.minX,height=b=>b.maxY-b.minY;
const overlaps=(a,b)=>a.minX<b.maxX-1e-8&&a.maxX>b.minX+1e-8&&a.minY<b.maxY-1e-8&&a.maxY>b.minY+1e-8;
const sameBounds=(a,b)=>a&&b&&['minX','minY','maxX','maxY'].every(k=>Math.abs(a[k]-b[k])<1e-8);

/** Local mutable rectangle occupancy; exceptionally large territories are
 * indexed separately instead of allocating millions of grid cells. */
class Territories {
  constructor(cell){this.cell=Math.max(16,cell);this.cells=new Map();this.large=[];this.all=[];this.bounds=null;}
  keys(b){
    const x0=Math.floor(b.minX/this.cell),x1=Math.floor(b.maxX/this.cell),y0=Math.floor(b.minY/this.cell),y1=Math.floor(b.maxY/this.cell);
    if((x1-x0+1)*(y1-y0+1)>64)return null;
    const keys=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)keys.push(x+','+y);
    return keys;
  }
  free(b){
    const keys=this.keys(b);
    if(!keys)return !this.all.some(o=>overlaps(o,b));
    if(this.large.some(o=>overlaps(o,b)))return false;
    for(const k of keys)if(this.cells.get(k)?.some(o=>overlaps(o,b)))return false;
    return true;
  }
  add(b){
    this.all.push(b);this.bounds=this.bounds?union(this.bounds,b):b;
    const keys=this.keys(b);
    if(!keys){this.large.push(b);return;}
    for(const k of keys){if(!this.cells.has(k))this.cells.set(k,[]);this.cells.get(k).push(b);}
  }
}

const compactTriple=items=>items.length===3&&items.every(e=>e.parentId!==null&&!e.fixed&&!e.children.length);

/** Center-outward rectangular shelves. The parent stays at its actual
 * anchor, not at an arbitrary slot in a linear packing order. Sibling
 * territories alternate above/below a central left/right pair. */
function seeds(items,center){
  const result=new Map([[center,{x:0,y:0}]]),b=center.box;
  const cx=(b.minX+b.maxX)/2,cy=(b.minY+b.maxY)/2;
  const centered=(e,x,y)=>({x:x-(e.box.minX+e.box.maxX)/2,y:y-(e.box.minY+e.box.maxY)/2});
  if(!items.length)return result;
  const right=items[0],left=items[1];
  result.set(right,centered(right,b.maxX+width(right.box)/2,cy));
  if(!left)return result;
  result.set(left,centered(left,b.minX-width(left.box)/2,cy));
  // Equal-length equilateral placement for small, automatic terminal triples.
  // The radius accounts for the padded rectangular collision territories.
  if(compactTriple(items)){
    const maxW=Math.max(...items.map(e=>width(e.box))),maxH=Math.max(...items.map(e=>height(e.box)));
    const distance=Math.max((width(b)+maxW)/Math.sqrt(3),(height(b)+maxH)/2,maxW/Math.sqrt(3),maxH/1.5);
    result.set(items[0],centered(items[0],cx+Math.sqrt(3)*distance/2,cy+distance/2));
    result.set(items[1],centered(items[1],cx-Math.sqrt(3)*distance/2,cy+distance/2));
    result.set(items[2],centered(items[2],cx,cy-distance));
    return result;
  }
  // Other three-territory groups may be asymmetric; keep the shelf seed.
  if(items.length===3){
    const third=items[2],distance=height(b)/2+height(third.box)/2;
    result.set(third,centered(third,cx,cy-distance));
    for(const e of [right,left]){
      const p=result.get(e);p.y+=distance/2;
    }
    // A wide third territory might intersect a side territory; pack() still
    // checks every seed and uses its bounded collision fallback if needed.
    return result;
  }
  const middleHeight=Math.max(height(b),height(right.box),height(left.box));
  let area=width(b)*height(b),maxWidth=0;
  for(const e of items){area+=width(e.box)*height(e.box);maxWidth=Math.max(maxWidth,width(e.box));}
  const target=Math.max(Math.sqrt(area)*1.18,maxWidth);
  function shelves(entries,direction){
    let edge=cy+direction*middleHeight/2,row=[],w=0,h=0;
    function flush(){
      if(!row.length)return;
      let x=cx-w/2;
      for(const e of row){result.set(e,centered(e,x+width(e.box)/2,edge+direction*h/2));x+=width(e.box);}
      edge+=direction*h;row=[];w=0;h=0;
    }
    for(const e of entries){
      const ew=width(e.box),eh=height(e.box);
      if(row.length&&w+ew>target)flush();
      row.push(e);w+=ew;h=Math.max(h,eh);
    }
    flush();
  }
  const above=[],below=[];
  for(let i=2;i<items.length;i++)(i%2===0?above:below).push(items[i]);
  shelves(above,-1);shelves(below,1);
  return result;
}

/** Place fixed territories first, then unchanged previous offsets, then
 * growing/new territories. No solver runs during pan, zoom or animation. */
function pack(entries,center,previous){
  const ordered=[center,...entries];
  const seed=seeds(entries,center),sizes=ordered.map(e=>Math.max(width(e.box),height(e.box))).sort((a,b)=>a-b);
  const occupancy=new Territories(sizes[Math.floor(sizes.length/2)]||32);
  const result=new Map();
  function place(e,point){result.set(e,point);occupancy.add(translate(e.box,point.x,point.y));}
  place(center,{x:0,y:0});
  const remaining=[];
  for(const e of entries){
    if(e.fixed)place(e,e.fixed);
    else remaining.push(e);
  }
  const prior=e=>{const p=previous?.get(e.id);return p?.parentId===e.parentId?p:null;};
  const stable=[],changed=[],reseed=compactTriple(entries);
  for(const e of remaining){const old=prior(e);(!reseed&&old&&sameBounds(old.bounds,e.bounds)?stable:changed).push(e);}
  const stableSet=new Set(stable);
  for(const e of [...stable,...changed]){
    const old=prior(e),alternative=seed.get(e);
    const fits=p=>occupancy.free(translate(e.box,p.x,p.y));
    // Keep an unchanged territory where it was, but do not preserve a
    // stretched automatic triple or prioritize a stale growing offset.
    if(stableSet.has(e)&&fits(old)){place(e,{x:old.x,y:old.y});continue;}
    if(fits(alternative)){place(e,alternative);continue;}
    const candidates=[];
    if(old&&!reseed&&fits(old))candidates.push({x:old.x,y:old.y});
    const step=Math.max(24,Math.min(width(e.box),height(e.box))/2);
    for(const k of [1,2,4,8]){
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4,p={x:alternative.x+Math.cos(a)*step*k,y:alternative.y+Math.sin(a)*step*k};
        if(fits(p))candidates.push(p);
      }
    }
    // Guaranteed free sides; rank all feasible candidates by distance
    // from the actual parent marker (or root territory center).
    const b=occupancy.bounds;
    const sides=[{x:b.maxX-e.box.minX+leafGap,y:alternative.y},{x:b.minX-e.box.maxX-leafGap,y:alternative.y},{x:alternative.x,y:b.maxY-e.box.minY+leafGap},{x:alternative.x,y:b.minY-e.box.maxY-leafGap}];
    const cx=(center.box.minX+center.box.maxX)/2,cy=(center.box.minY+center.box.maxY)/2;
    const distance=p=>Math.hypot(p.x-cx,p.y-cy);
    place(e,[...candidates,...sides].reduce((best,p)=>distance(p)<distance(best)?p:best));
  }
  return result;
}

/** Iterative bottom-up packing of visible subtrees. Coordinates in packing
 * are parent-relative automatic anchors, not rendered/manual node offsets.
 * Previous snapshots are view-local and contain no domain objects. */
export function buildClusterScene(workspace,{previousCluster=null}={}){
  const org=workspace.organization,prefs=workspace.layoutFor('cluster'),colors=organizationColors(org),entries=[],roots=[];
  const stack=workspace.visibleRoots.map(id=>({id,parent:null})).reverse();
  while(stack.length){
    const {id,parent}=stack.pop(),node=org.get(id),pin=prefs.get(id,node.parentId),r=radiusOf(org,node);
    const self=pin?.self??{x:0,y:0},own=rect(self.x,self.y,r);
    const e={id,node,parentId:node.parentId,children:[],pin,own,bounds:own,offset:{x:0,y:0}};
    entries.push(e);(parent?parent.children:roots).push(e);
    const children=workspace.visibleChildren(id);
    for(let i=children.length-1;i>=0;i--)stack.push({id:children[i],parent:e});
  }
  for(let i=entries.length-1;i>=0;i--){
    const e=entries[i];if(!e.children.length)continue;
    const center={box:pad(e.own,leafGap/2)};
    const children=e.children.map(child=>({...child,box:pad(child.bounds,(child.children.length?branchGap:leafGap)/2),fixed:child.pin?.anchor}));
    const positions=pack(children,center,previousCluster);
    for(let j=0;j<children.length;j++){
      const child=e.children[j],point=positions.get(children[j]);child.offset=point;e.bounds=union(e.bounds,translate(child.bounds,point.x,point.y));
    }
  }
  // Root clusters share the same packing primitive. Keep primary origin fixed
  // (or honor its explicit absolute pin); independent roots get larger gaps.
  const primary=roots[0],primaryOffset=primary.pin?.anchor??{x:0,y:0};
  primary.offset=primaryOffset;
  if(roots.length>1){
    const center={box:pad(primary.bounds,rootGap/2)};
    const others=roots.slice(1).map(e=>({...e,box:pad(e.bounds,rootGap/2),fixed:e.pin?.anchor?{x:e.pin.anchor.x-primaryOffset.x,y:e.pin.anchor.y-primaryOffset.y}:null}));
    const old=previousCluster&&new Map(others.map(e=>{const p=previousCluster.get(e.id);return [e.id,p&&{...p,x:p.x-primaryOffset.x,y:p.y-primaryOffset.y}];}));
    const positions=pack(others,center,old);
    for(let i=0;i<others.length;i++){const p=positions.get(others[i]);roots[i+1].offset={x:p.x+primaryOffset.x,y:p.y+primaryOffset.y};}
  }
  const nodes=[],edges=[],byId=new Map(),packing=new Map();let bounds=null;
  for(const e of entries){
    const parent=byId.get(e.parentId),x=(parent?.x??0)+e.offset.x,y=(parent?.y??0)+e.offset.y;
    const item=structureMarker(workspace,e.node,colors.get(e.id),x,y);
    nodes.push(item);byId.set(e.id,item);
    packing.set(e.id,{parentId:e.parentId,x:e.offset.x,y:e.offset.y,bounds:e.bounds});
    bounds=bounds?union(bounds,rect(x,y,item.radius)):rect(x,y,item.radius);
    if(parent)edges.push({from:parent,to:item,minX:Math.min(parent.x,x),minY:Math.min(parent.y,y),maxX:Math.max(parent.x,x),maxY:Math.max(parent.y,y)});
  }
  return {nodes,edges,byId,bounds,packing,relationships:projectRelationships(org,byId)};
}
