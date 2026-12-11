import {placementFor} from './manual-layout.js';
import {buildIslandRegistry} from './island-registry.js';
import {withGeometry,translate,collision} from './disclosure-geometry.js';
import {SpatialIndex} from './spatial.js';
import {pushReservations,makeIslandRoom,applyIslandPush} from './island-push.js';

/** Direct manipulation: the pointer is the kinematic driver, never a
 * request for a later drop correction. Each move propagates contact
 * displacement through the current scene; untouched islands keep their
 * exact positions. A true leaf can leave its home and become independent.
 * A branch anchor carries its rigid attached leaf family.
 */
export class IslandDrag {
 constructor(scene,org,id){
  this.original=scene;this.org=org;this.id=id;
  this.isLeaf=org.childrenOf(id).length===0&&org.get(id).parentId!==null;
  this.scene=withGeometry(scene,scene.nodes.map(n=>({...n})));
  this.index=new SpatialIndex(this.scene.nodes);
  this.dx=0;this.dy=0;
 }
 preview(dx,dy){
  const x=dx-this.dx,y=dy-this.dy;
  if(!x&&!y)return;
  this.dx=dx;this.dy=dy;
  const registry=buildIslandRegistry(this.scene),owner=registry.ownerByNode.get(this.id);
  if(owner===this.id){
   // A rigid island sweeps through the whole pointer displacement.
   // The contact pass moves bodies ahead before the driver can cross them.
   this.scene=applyIslandPush(this.scene,registry,pushReservations(registry.bodies,owner,{x,y},{drive:Math.hypot(x,y)}));
   const n=this.scene.byId.get(this.id);n.pinned=true;n.worldPinned=true;
  }else{
   // A leaf changes the home reservation while inside it. Once outside,
   // or when it meets a sibling, detach and treat it as its own driver.
   const home=registry.bodies.find(b=>b.id===owner);
   const nodes=this.scene.nodes.map(n=>{
    const copy={...n};
    if(n.id===this.id){
     translate(copy,x,y);copy.pinned=true;copy.worldPinned=true;
     const r=copy.footprintRadius??copy.radius;
     if(Math.hypot(copy.x-home.x,copy.y-home.y)+r>home.radius+1e-6||
      home.memberIds.some(id=>id!==this.id&&collision({...copy,radius:r},this.scene.byId.get(id),16)))copy.detached=true;
    }
    return copy;
   });
   const proposed=withGeometry(this.scene,nodes),next=buildIslandRegistry(proposed),driver=next.ownerByNode.get(this.id);
   this.scene=applyIslandPush(proposed,next,makeIslandRoom(next.bodies,driver));
  }
  this.index=new SpatialIndex(this.scene.nodes);
 }
 cancel(){
  this.scene=this.original;this.index=new SpatialIndex(this.scene.nodes);this.dx=0;this.dy=0;
 }
 finish(){
  const placements=this.scene.nodes.filter(n=>{
   const old=this.original.byId.get(n.id);
   return n.pinned&&(n.id===this.id||n.x!==old.x||n.y!==old.y);
  }).map(n=>({...placementFor(this.scene,this.org,n),world:{x:n.x,y:n.y},...(n.detached?{detached:true}:{})}));
  return {scene:this.scene,placements,accepted:true};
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
