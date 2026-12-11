import {BranchDrag,placementFor} from './manual-layout.js';
import {buildIslandRegistry} from './island-registry.js';
import {auditIslandLayout} from './island-placement.js';
import {withGeometry,translate} from './disclosure-geometry.js';

/** The same manual drag preview as Structure, with island ownership and
 * an audited release. Only an island anchor moves its attached family;
 * dragging a leaf moves that marker. Separate branch islands stay put.
 * Pointer preview is temporary; the returned endpoint alone is committed.
 */
export class IslandDrag {
 constructor(scene,org,id,single=false){
  this.original=scene;this.org=org;this.id=id;
  const registry=buildIslandRegistry(scene);
  const owner=registry.ownerByNode.get(id),body=registry.bodies.find(b=>b.id===owner);
  if(!body)throw new Error('Unknown drag node');
  this.home=registry.bodies.find(b=>b.id===org.get(id).parentId);
  this.isLeaf=org.childrenOf(id).length===0&&org.get(id).parentId!==null;
  this.scene=withGeometry(scene,scene.nodes.map(n=>({...n})));
  this.ids=new Set(!single&&id===owner&&!this.isLeaf?body.memberIds:[id]);
  this.drag=new BranchDrag(this.scene,org,id,single,this.scene.nodes.filter(n=>this.ids.has(n.id)));
  this.index=this.drag.index;
 }
 preview(dx,dy){this.drag.preview(dx,dy);}
 cancel(){this.drag.cancel();}
 get dx(){return this.drag.dx;}
 get dy(){return this.drag.dy;}
 finish(){
  const requested={x:this.dx,y:this.dy};
  // Keep the drop preview available as the animation's actual start.
  // Search a bounded nearest-free correction without moving other islands.
  const offsets=[{x:0,y:0}];
  for(const distance of [16,32,64,96,144])for(let i=0;i<8;i++){
   const a=i*Math.PI/4;offsets.push({x:distance*Math.cos(a),y:distance*Math.sin(a)});
  }
  for(const offset of offsets){
   const dx=requested.x+offset.x,dy=requested.y+offset.y;
   const nodes=this.original.nodes.map(n=>{
    const copy={...n};
    if(this.ids.has(n.id))translate(copy,dx,dy);
    if(n.id===this.id){
     copy.pinned=true;copy.worldPinned=true;
     if(this.isLeaf){
      const h=this.home,r=copy.footprintRadius??copy.radius;
      if(!h||Math.hypot(copy.x-h.x,copy.y-h.y)+r>h.radius+1e-6)copy.detached=true;
      else delete copy.detached;
     }
    }
    return copy;
   });
   const endpoint=withGeometry(this.original,nodes);
   const bodies=buildIslandRegistry(endpoint).bodies;
   if(auditIslandLayout(endpoint,bodies).length)continue;
   const placements=nodes.filter(n=>this.ids.has(n.id)&&n.pinned).map(n=>({
    ...placementFor(endpoint,this.org,n),
    world:{x:n.x,y:n.y},...(n.detached?{detached:true}:{})
   }));
   return {scene:endpoint,placements,accepted:true};
  }
  return {scene:this.original,placements:[],accepted:false};
 }
}

/** World pins are an explicit candidate-layout policy, not a change to
 * the legacy parent-relative production projection. */
export function applyIslandPins(scene,preferences){
 const nodes=scene.nodes.map(n=>{
  const pin=preferences.get(n.id,n.parentId??null);
  if(!pin?.world)return n;
  const copy={...n,pinned:true,worldPinned:true};
  translate(copy,pin.world.x-copy.x,pin.world.y-copy.y);
  if(pin.detached)copy.detached=true;
  return copy;
 });
 return withGeometry(scene,nodes);
}
