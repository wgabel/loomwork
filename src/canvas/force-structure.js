import {NodePhysics} from './node-physics.js';
import {project} from './projections.js';
import {withGeometry} from './scene-geometry.js';

/** Shared production/lab adapter. Workspace owns membership and explicit
 * world pins; physics owns coordinates. Cold projections seed new bodies,
 * never enforce old manual placement or island constraints.
 */
export class ForceStructure {
 #physics=new NodePhysics(); #target=null;
 constructor(workspace,view='radial',{linkOwner=null,markerSize=n=>({radius:n.root?32:n.childCount?26:19})}={}){this.workspace=workspace;this.view=view;this.markerSize=markerSize;this.refresh({linkOwner});}
 get preferences(){return this.workspace.layoutFor(this.view);}
 get size(){return this.#target.nodes.length;}
 refresh({bulk=false,resetIds=new Set(),linkOwner=this.linkOwner}={}){
  this.linkOwner=linkOwner;
  this.#target=project(this.workspace,this.view,{manualLayout:false,linkOwner});
  this.#physics.setPins(this.preferences.snapshot().filter(p=>p.world));
  this.#physics.replace(this.#target.nodes.map(n=>({...n,focusRadius:n.radius,...this.markerSize(n,this.workspace.spatialOrganization)})),
   {spawnNear:!bulk&&this.#target.nodes.length<=256,resetIds});
 }
 adoptDisplayed(scene){if(scene)this.#physics.adoptDisplayed(scene.nodes);}
 toggle(id){
  if(!this.workspace.toggle(id))return false;
  this.refresh();
  if(!this.#target.byId.has(this.workspace.selectedId))this.workspace.deselect();
  return true;
 }
 pin(id){
  if(!this.#physics.pin(id))return false;
  const n=this.workspace.spatialOrganization.get(id);
  this.preferences.set({id,parentId:n.parentId,world:this.#physics.position(id)});
  return true;
 }
 unpin(id){this.preferences.remove(id);return this.#physics.unpin(id);}
 isPinned(id){return this.#physics.isPinned(id);}
 beginDrag(id,single=false){return this.#physics.beginDrag(id,single);}
 dragBy(dx,dy){this.#physics.dragBy(dx,dy);}
 endDrag(){this.#physics.endDrag();}
 resetClock(){this.#physics.resetClock();}
 advance(now){return this.#physics.advance(now);}
 settle(steps=60){for(let i=0;i<steps;i++)this.#physics.step();}
 /** Precompute a bounded physics endpoint for existing projection morphs.
  * Bulk views keep their cold seeds rather than spawning thousands at one point.
  * Drag previews use live ticks, not this endpoint calculation.
  */
 prepare(){this.settle(this.size>1000?1:this.size>256?8:60);this.#physics.revealAll();this.resetClock();return this.scene();}
 scene(){
  return withGeometry(this.#target,this.#physics.snapshot().map(n=>({
   ...n,anchorX:n.x,anchorY:n.y,worldPinned:n.pinned
  })));
 }
}
