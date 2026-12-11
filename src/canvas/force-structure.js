import {NodePhysics} from './node-physics.js';
import {project} from './projections.js';
import {withGeometry} from './disclosure-geometry.js';

/** Adapter from shared Structure projection to the independent physics engine.
 * Workspace owns membership and selection; physics owns visible world positions.
 * Only explicit pin actions change mobility. Rendering cannot modify either.
 */
export class ForceStructure {
 #physics=new NodePhysics(); #target=null;
 constructor(workspace){this.workspace=workspace;this.refresh();}
 refresh(){
  this.#target=project(this.workspace,'radial');
  this.#physics.replace(this.#target.nodes.map(n=>({...n,radius:n.root?32:n.childCount?26:19})));
  if(!this.#target.byId.has(this.workspace.selectedId))this.workspace.deselect();
 }
 toggle(id){
  if(!this.workspace.toggle(id))return false;
  this.refresh();return true;
 }
 pin(id){return this.#physics.pin(id);}
 unpin(id){return this.#physics.unpin(id);}
 isPinned(id){return this.#physics.isPinned(id);}
 beginDrag(id){return this.#physics.beginDrag(id);}
 dragBy(dx,dy){this.#physics.dragBy(dx,dy);}
 endDrag(){this.#physics.endDrag();}
 resetClock(){this.#physics.resetClock();}
 advance(now){return this.#physics.advance(now);}
 settle(steps=60){for(let i=0;i<steps;i++)this.#physics.step();}
 scene(){
  return withGeometry(this.#target,this.#physics.snapshot().map(n=>({
   ...n,anchorX:n.x,anchorY:n.y,worldPinned:n.pinned,
   color:n.pinned?'#e7bd60':n.color
  })));
 }
}
