import {project,isSpatialProjection} from './projections.js';
import {incrementalDisclosure} from './incremental-disclosure.js';
import {anchor,withGeometry,pointBounds} from './disclosure-geometry.js';
import {SpatialIndex} from './spatial.js';
import {packIslandScene} from './island-placement.js';
import {applyIslandPins} from './island-drag.js';

const sameParent=(a,b)=>(a.parentId??null)===(b.parentId??null);
const pinMap=prefs=>new Map(prefs.snapshot().map(p=>[p.id,p]));
const pinEqual=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
function markerConflicts(scene){
 const pinned=scene.nodes.filter(n=>n.pinned);
 if(!pinned.length)return [];
 const index=new SpatialIndex(scene.nodes),found=[],seen=new Set();
 for(const n of pinned){
  for(const other of index.query(pointBounds(n),n.radius+index.maxRadius)){
   if(n===other)continue;
   if(Math.hypot(n.x-other.x,n.y-other.y)+1e-6>=n.radius+other.radius)continue;
   const ids=[n.id,other.id].sort(),key=JSON.stringify(ids);
   if(!seen.has(key)){seen.add(key);found.push({ids,kind:'pinned-marker'});}
  }
 }
 return found;
}
function pinPlacement(previous,cold,pins,oldPins,action,id){
 const nodes=[],byId=new Map(),reset=new Set();
 for(const n of cold.nodes){
  const old=previous.byId.get(n.id),parent=byId.get(n.parentId),oldParent=previous.byId.get(n.parentId),coldParent=cold.byId.get(n.parentId);
  const pa=parent?anchor(parent):{x:0,y:0},oa=oldParent?anchor(oldParent):{x:0,y:0},ca=coldParent?anchor(coldParent):{x:0,y:0};
  const pin=pins.get(n.id),oldPin=oldPins.get(n.id);
  if(action==='reset-branch'&&(n.id===id||reset.has(n.parentId)))reset.add(n.id);
  const useCold=!old||reset.has(n.id)||Boolean(oldPin?.anchor&&!pin?.anchor);
  const base=useCold?anchor(n):anchor(old),origin=useCold?ca:oa;
  const relative=pin?.anchor??{x:base.x-origin.x,y:base.y-origin.y};
  const x=pa.x+relative.x,y=pa.y+relative.y;
  // Preserve exact existing values when the inherited anchor did not move.
  const unchanged=old&&!useCold&&pinEqual(pin,oldPin)&&pa.x===oa.x&&pa.y===oa.y;
  const item={...n,anchorX:unchanged?anchor(old).x:x,anchorY:unchanged?anchor(old).y:y};
  item.x=unchanged?old.x:x+(pin?.self?.x??0);item.y=unchanged?old.y:y+(pin?.self?.y??0);
  nodes.push(item);byId.set(item.id,item);
 }
 return withGeometry(cold,nodes);
}
function compatible(previous,cold){
 for(const n of cold.nodes){
  const old=previous.byId.get(n.id);
  if(old&&(!sameParent(old,n)||old.radius!==n.radius))return false;
  if(!old&&n.root)return false;
 }
 return true;
}

/** Shared transition policy for Structure hosts. Island disclosure is an
 * explicit experimental policy; the deployed app retains endpoint PD. */
export function structureMotionStrategy(view,reason,{action,islands=false}={}){
 const local=isSpatialProjection(view)&&!['view','expand-all','collapse-all','overview','organization-added'].includes(reason)&&action!=='reset-all';
 if(islands&&local&&['branch','focus'].includes(reason))return 'island-force';
 return local?'endpoint-pd':'bounded-smoothstep';
}

/** Logical target history, scoped to a workspace and spatial projection.
 * Never cache a borrowed morph frame or a mutable pointer-drag preview.
 * Cold algorithms remain the deliberate bulk/reset/topology fallback.
 */
export class StructureScenes {
 #workspace=null;#views=new Map();
 clear(){this.#workspace=null;this.#views.clear();}
 build(workspace,view,reason='update',{rowHeight=36,action,id,rejectTerritory=false,islands=false,mode='radial'}={}){
  if(this.#workspace!==workspace){this.clear();this.#workspace=workspace;}
  const cold=project(workspace,view,{rowHeight});
  if(!isSpatialProjection(view))return cold;
  if(islands){
   // The live island transition plans from the actual displayed scene.
   // Do not feed it a second incremental endpoint or cache a morph frame.
   const pinned=applyIslandPins(cold,workspace.layoutFor(view));
   if(['branch','focus'].includes(reason))return {...pinned,islandPush:true};
   const result=packIslandScene(pinned,{mode,branchSlots:true});
   return result.scene;
  }
  const pins=pinMap(workspace.layoutFor(view)),cached=this.#views.get(view);
  const previous=cached?.scene;
  let scene=cold;
  if(previous&&compatible(previous,cold)&&reason!=='initial'&&reason!=='expand-all'&&action!=='reset-all'){
   const pinsChanged=[...new Set([...pins.keys(),...cached.pins.keys()])].some(id=>!pinEqual(pins.get(id),cached.pins.get(id)));
   if(pinsChanged||reason==='layout'){
    scene=pinPlacement(previous,cold,pins,cached.pins,action,id);
   }else{
    // Returning from Folder may reveal a large number of groups at once.
    // Avoid quadratic local placement for that explicit bulk view change.
    const newParents=new Set(cold.nodes.filter(n=>!previous.byId.has(n.id)).map(n=>n.parentId));
    if(!(reason==='view'&&newParents.size>32))scene=incrementalDisclosure(previous,cold);
   }
   if(scene!==cold){
    scene.layoutConflicts=[...(scene.disclosure?.conflicts??[]),...markerConflicts(scene)];
   }
  }
  // A rejected navigation must not replace the last accepted endpoint.
  if(rejectTerritory&&scene.disclosure?.conflicts.some(c=>c.kind==='unresolved-territory'))return null;
  this.#views.set(view,{scene,pins});return scene;
 }
}
