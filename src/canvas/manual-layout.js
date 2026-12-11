import {SpatialIndex} from './spatial.js';
const boundsOf=nodes=>{
  const b={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const n of nodes){b.minX=Math.min(b.minX,n.x-n.radius);b.maxX=Math.max(b.maxX,n.x+n.radius);b.minY=Math.min(b.minY,n.y-n.radius);b.maxY=Math.max(b.maxY,n.y+n.radius);}
  return b;
};
function updateEdge(e){e.minX=Math.min(e.from.x,e.to.x);e.maxX=Math.max(e.from.x,e.to.x);e.minY=Math.min(e.from.y,e.to.y);e.maxY=Math.max(e.from.y,e.to.y);}
const anchor=n=>({x:n.anchorX??n.x,y:n.anchorY??n.y});
/** Apply deterministic parent-relative pins after automatic spatial placement. */
export function applyManualLayout(scene,workspace,preferences=workspace.layout){
  if(!preferences.size)return scene;
  const org=workspace.organization,base=new Map(scene.nodes.map(n=>[n.id,{x:n.x,y:n.y}]));
  // Projection traversal is parent-before-child, including each external root.
  for(const n of scene.nodes){
    const record=org.get(n.id),parent=scene.byId.get(record.parentId),p=preferences.get(n.id,record.parentId);
    const original=base.get(n.id),parentBase=parent&&base.get(parent.id),pa=parent&&anchor(parent);
    const canAnchor=parent||record.parentId===null;
    const automatic=parent?{x:pa.x+original.x-parentBase.x,y:pa.y+original.y-parentBase.y}:original;
    const position=p?.anchor&&canAnchor?(parent?{x:pa.x+p.anchor.x,y:pa.y+p.anchor.y}:p.anchor):automatic;
    n.anchorX=position.x;n.anchorY=position.y;n.x=position.x+(p?.self?.x??0);n.y=position.y+(p?.self?.y??0);
    if(p)n.pinned=true;
  }
  for(const e of scene.edges)updateEdge(e);
  scene.bounds=boundsOf(scene.nodes);return scene;
}
export function placementFor(scene,org,node,dx=0,dy=0,single=false){
  const record=org.get(node.id),parent=scene.byId.get(record.parentId),a=anchor(node),pa=parent?anchor(parent):{x:0,y:0};
  const existingSelf={x:node.x-a.x,y:node.y-a.y};
  return {id:node.id,parentId:record.parentId,
    anchor:{x:a.x-pa.x+(single?0:dx),y:a.y-pa.y+(single?0:dy)},
    self:{x:existingSelf.x+(single?dx:0),y:existingSelf.y+(single?dy:0)}};
}
export function movableBranch(scene,org,id,single=false){
  if(single)return scene.byId.has(id)?[scene.byId.get(id)]:[];
  const result=[],stack=[id];
  while(stack.length){const next=stack.pop(),node=scene.byId.get(next);if(!node)continue;result.push(node);for(const child of org.childrenOf(next))stack.push(child);}
  return result;
}
/** One bounded nearest-free drop adjustment. Never move an unrelated or pinned neighbor. */
export function avoidOverlap(moving,fixed,dx,dy){
  const gap=8,maxRadius=fixed.maxRadius;
  const free=(x,y)=>{
    for(const n of moving){
      const nx=n.x+x,ny=n.y+y,padding=n.radius+maxRadius+gap;
      for(const other of fixed.query({minX:nx,maxX:nx,minY:ny,maxY:ny},padding)){
        if(Math.hypot(nx-other.x,ny-other.y)<n.radius+other.radius+gap)return false;
      }
    }
    return true;
  };
  if(free(dx,dy))return {x:dx,y:dy};
  // Keep the correction small and predictable. Dense destinations may remain overlapping.
  for(const distance of [16,32,64,96,144])for(let i=0;i<8;i++){
    const angle=i*Math.PI/4,x=dx+Math.cos(angle)*distance,y=dy+Math.sin(angle)*distance;
    if(free(x,y))return {x,y};
  }
  return {x:dx,y:dy};
}
/** A drag preview mutates only borrowed scene geometry. A static index for fixed nodes
 * and a linear moving subset avoid rebuilding a full spatial grid per pointer event.
 */
export class BranchDrag {
  constructor(scene,org,id,single=false,members=null){
    this.scene=scene;this.org=org;this.node=scene.byId.get(id);this.single=single;
    this.moving=members??movableBranch(scene,org,id,single);this.ids=new Set(this.moving.map(n=>n.id));
    this.starts=this.moving.map(n=>({x:n.x,y:n.y,pinned:n.pinned}));
    this.fixed=new SpatialIndex(scene.nodes.filter(n=>!this.ids.has(n.id)));
    this.edges=scene.edges.filter(e=>this.ids.has(e.from.id)||this.ids.has(e.to.id));
    this.originalBounds=scene.bounds;this.dx=0;this.dy=0;
    this.index={maxRadius:Math.max(this.fixed.maxRadius,...this.moving.map(n=>n.radius)),query:(b,p=32)=>{
      const matches=this.fixed.query(b,p);
      for(const n of this.moving)if(n.x>=b.minX-p&&n.x<=b.maxX+p&&n.y>=b.minY-p&&n.y<=b.maxY+p)matches.push(n);
      return matches;
    }};
  }
  preview(dx,dy){
    this.dx=dx;this.dy=dy;
    for(let i=0;i<this.moving.length;i++){const n=this.moving[i],s=this.starts[i];n.x=s.x+dx;n.y=s.y+dy;}
    this.node.pinned=true;for(const e of this.edges)updateEdge(e);
  }
  cancel(){
    for(let i=0;i<this.moving.length;i++){const n=this.moving[i],s=this.starts[i];n.x=s.x;n.y=s.y;if(s.pinned===undefined)delete n.pinned;else n.pinned=s.pinned;}
    for(const e of this.edges)updateEdge(e);this.scene.bounds=this.originalBounds;
  }
  finish({preservePreview=false}={}){
    const dx=this.dx,dy=this.dy;this.cancel();
    const adjusted=avoidOverlap(this.moving,this.fixed,dx,dy);
    const placement=placementFor(this.scene,this.org,this.node,adjusted.x,adjusted.y,this.single);
    // The correction morph starts at the displayed drop, not the pre-drag layout.
    if(preservePreview)this.preview(dx,dy);
    return placement;
  }
}
