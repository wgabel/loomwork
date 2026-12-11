import {buildIslandRegistry,translateIslandScene} from './island-registry.js';
import {enclosingDisk} from './island-reservation.js';
import {createIslandDynamics} from './island-dynamics.js';
import {placeChildren,withGeometry} from './disclosure-geometry.js';
import {auditIslandLayout,projectStructuralIslandPlan} from './island-placement.js';
import {makeIslandRoom,applyIslandPush} from './island-push.js';

const footprint=n=>({...n,radius:n.footprintRadius??n.radius});
const parentsOf=s=>new Map(s.edges.map(e=>[e.to.id,e.from.id]));

/** Plan target geometry from the currently displayed survivor centers.
 * Existing slots are retained; only entering sibling ranks are planned.
 * The layout policy sees conservative measured footprint radii, while
 * the output retains actual marker radii for rendering. Existing pins
 * retain their displayed world position; entering pin templates must
 * already supply the intended world pose.
 */
function prepare(previous,target,mode,gap,detached){
 const parents=parentsOf(target),oldParents=parentsOf(previous),nodes=new Map(),entering=new Set(),pending=new Map(),siblings=new Map();
 const branches=new Set([...parents.values(),...target.nodes.filter(n=>n.childCount>0).map(n=>n.id)]);
 for(const n of target.nodes){
  const old=previous.byId.get(n.id),parent=parents.get(n.id);
  if(old){
   if(parent!==oldParents.get(n.id))throw new Error('Island disclosure cannot reparent a survivor');
   const copy={...n,x:old.x,y:old.y};
   for(const key of ['anchorX','anchorY']){
    if(old[key]!==undefined)copy[key]=old[key];
    else if(copy[key]!==undefined)copy[key]=old[key==='anchorX'?'x':'y'];
   }
   nodes.set(n.id,copy);
   if(parent!==undefined){
    if(!siblings.has(parent))siblings.set(parent,[]);
    siblings.get(parent).push(copy);
   }
  }else{
   if(parent===undefined)throw new Error('Island disclosure cannot introduce a visible root');
   entering.add(n.id);
   if(!pending.has(parent))pending.set(parent,[]);
   pending.get(parent).push(n);
  }
 }
 for(const template of target.nodes){
  const children=pending.get(template.id);if(!children?.length)continue;
  const parent=nodes.get(template.id),ancestor=nodes.get(parents.get(template.id));
  if(!parent)throw new Error('Expected parent-before-child disclosure scene');
  const existing=siblings.get(parent.id)??[];
  const fixed=[parent,...existing.filter(n=>!branches.has(n.id)&&!detached.has(n.id))].map(footprint);
  const original=new Map(children.map(n=>[n.id,n]));
  for(const n of children)if(detached.has(n.id))nodes.set(n.id,{...n});
  // True leaf ranks belong to the anchor's home island. Child branches
  // are independent seeds, never counted in that leaf rank or envelope.
  const leaves=children.filter(n=>!detached.has(n.id)&&!branches.has(n.id));
  const branchSeeds=children.filter(n=>!detached.has(n.id)&&branches.has(n.id));
  const local=placeChildren(footprint(parent),ancestor&&footprint(ancestor),leaves.map(footprint),parent,fixed,gap,mode).nodes;
  const seedObstacles=[...fixed,...local,...existing.filter(n=>branches.has(n.id)).map(footprint)];
  const branchSlots=placeChildren(footprint(parent),ancestor&&footprint(ancestor),branchSeeds.map(footprint),parent,seedObstacles,gap,mode).nodes;
  for(const n of [...local,...branchSlots])nodes.set(n.id,{...n,radius:original.get(n.id).radius});
 }
 return {scene:withGeometry(target,target.nodes.map(n=>nodes.get(n.id))),parents,entering};
}

function visibleOnly(scene,entering){
 const nodes=scene.nodes.filter(n=>!entering.has(n.id)),ids=new Set(nodes.map(n=>n.id));
 const links=edges=>edges.filter(e=>ids.has(e.from.id)&&ids.has(e.to.id));
 return withGeometry({...scene,edges:links(scene.edges),relationships:links(scene.relationships??[])},nodes);
}

/** A complete structural plan already reserves all hidden islands.
 * A visibility-only operation does not wake the physics solver. The
 * shared motion driver still catches up from actual painted geometry
 * before revealing new markers, including interrupted resets.
 */
function reservedDisclosure(previous,target){
 const plan=target.structuralPlan;
 const endpoint=projectStructuralIslandPlan(plan,target);
 const entering=new Set(endpoint.nodes.filter(n=>!previous.byId.has(n.id)).map(n=>n.id));
 const oldParents=parentsOf(previous),parents=parentsOf(endpoint),conflicts=[];
 for(const n of endpoint.nodes){
  const old=previous.byId.get(n.id);
  if(!old)continue;
  if(oldParents.get(n.id)!==parents.get(n.id))throw new Error('Island disclosure cannot reparent a survivor');
  if(old.pinned&&Math.hypot(n.x-old.x,n.y-old.y)>1e-6)conflicts.push({ids:[n.id],kind:'structural-pin-mismatch'});
 }
 // All hidden branch disks were certified together at plan creation.
 // A stale or invalid plan must be rebuilt by its layout owner.
 const status=conflicts.length?'blocked':'settled';
 return {status,step:()=>status,snapshot:()=>({
  status,visible:visibleOnly(endpoint,entering),
  endpoint:conflicts.length?null:withGeometry(endpoint,endpoint.nodes.map(n=>({...n}))),
  bodies:plan.bodies.map(b=>({...b,vx:0,vy:0,memberIds:[...b.memberIds]})),
  enteringIds:[...entering],conflicts:conflicts.map(c=>({...c,ids:[...c.ids]})),
  ticks:0,contactChecks:0,maxResidual:0
 })};
}

/** Resolve a valid disclosure even when the soft contact solver is
 * blocked by manual pins or an unsuitable sweep. Start at the actual
 * displayed survivors, keep the expanding owner anchored, and use the
 * same unbounded contact propagation as pointer dragging. Existing
 * occupied disks and the full future envelopes constrain the same
 * parallel displacement, so the presentation can safely follow it.
 */
export function createRoomDisclosure(previous,target,{mode='radial',gap=16,padding=0,detachedIds=[]}={}){
 const detached=new Set([...detachedIds,...target.nodes.filter(n=>n.pinned&&n.detached).map(n=>n.id)]);
 const parents=parentsOf(target);
 // A previously hidden world-pinned leaf is an independent obstacle on
 // reopening, not a local slot that can overlap the moved home anchor.
 for(const n of target.nodes)if(!previous.byId.has(n.id)&&n.worldPinned&&n.pinned&&n.childCount===0&&parents.has(n.id))detached.add(n.id);
 const prepared=prepare(previous,target,mode,gap,detached);
 const planned=withGeometry(prepared.scene,prepared.scene.nodes.map(n=>detached.has(n.id)?{...n,detached:true}:n));
 const registry=buildIslandRegistry(planned,{padding,detachedIds:detached});
 const bodies=registry.bodies.map(b=>{
  const members=b.memberIds.map(id=>previous.byId.get(id)).filter(Boolean);
  return members.length?{...b,occupied:enclosingDisk(members[0],members.slice(1))}:b;
 });
 const entering=prepared.entering,first=entering.values().next().value;
 const pivot=registry.ownerByNode.get(parents.get(first))??bodies[0]?.id;
 const shifts=pivot?makeIslandRoom(bodies,pivot,{gap}):new Map();
 const endpoint=applyIslandPush(planned,registry,shifts);
 const final=buildIslandRegistry(endpoint,{padding,detachedIds:detached}).bodies;
 const conflicts=auditIslandLayout(endpoint,final,gap);
 const status=conflicts.length?'blocked':'settled';
 const result={status,visible:visibleOnly(endpoint,entering),endpoint:conflicts.length?null:endpoint,
  bodies:final.map(b=>({...b,vx:0,vy:0})),enteringIds:[...entering],conflicts,ticks:0,contactChecks:0,maxResidual:0};
 return {status,step:()=>status,snapshot:()=>result};
}

/** Headless bridge from disclosure intent to island reservations. Running
 * snapshots expose survivor motion and full target disks separately;
 * entering geometry is withheld until a settled, audited endpoint.
 * Neither a settled endpoint nor survivor snapshots certify swept or
 * interpolated paint paths. The subsequent presentation adapter must
 * validate those paths and stage exits, reveal and rollback.
 */
export function createIslandDisclosure(previous,target,{mode='radial',gap=16,padding=0,detachedIds=[],config={}}={}){
 if(!['radial','horizontal','vertical'].includes(mode))throw new Error('Unknown island disclosure mode');
 if(!Number.isFinite(gap)||gap<0)throw new Error('Invalid island disclosure gap');
 if(target.structuralPlan)return reservedDisclosure(previous,target);
 const detached=new Set([...detachedIds,...target.nodes.filter(n=>n.pinned&&n.detached).map(n=>n.id)]);
 const planned=prepare(previous,target,mode,gap,detached);
 const registry=buildIslandRegistry(planned.scene,{padding,detachedIds:detached});
 const bodies=new Map(registry.bodies.map(b=>[b.id,b])),seeds=new Set(),preferred=new Set();
 for(const id of planned.entering){
  seeds.add(registry.ownerByNode.get(id));
  const parentBody=registry.ownerByNode.get(planned.parents.get(id));
  seeds.add(parentBody);preferred.add(parentBody);
 }
 // All distinct bodies collide, including parent/child bodies. Keep
 // root/leaf families rigid; do not decompose them into local obstacles.
 const inputs=registry.bodies.map(b=>{
  const members=b.memberIds.map(id=>previous.byId.get(id)).filter(Boolean);
  return members.length?{...b,occupied:enclosingDisk(members[0],members.slice(1))}:b;
 });
 const solver=createIslandDynamics(inputs,{seedIds:[...seeds],preferredIds:[...preferred],gap,config});
 let endpoint=null,endpointConflicts=[],audited=false;
 function project(s){
  const deltas=new Map(s.bodies.map(b=>{const origin=bodies.get(b.id);return [b.id,{x:b.x-origin.x,y:b.y-origin.y}];}));
  return translateIslandScene(planned.scene,registry,deltas);
 }
 function certify(){
  if(solver.status!=='settled'||audited)return;
  audited=true;
  const s=solver.snapshot(),scene=project(s);
  endpointConflicts=auditIslandLayout(scene,s.bodies,gap,config.maxChecks??2000000);
  if(!endpointConflicts.length)endpoint=scene;
 }
 certify();
 const status=()=>endpointConflicts.length?'blocked':solver.status;
 return {get status(){return status();},
  step(dt){if(status()==='running'){solver.step(dt);certify();}return status();},
  snapshot(){
   const s=solver.snapshot();
   return {status:status(),visible:visibleOnly(project(s),planned.entering),
    endpoint:endpoint&&withGeometry(endpoint,endpoint.nodes.map(n=>({...n}))),bodies:s.bodies.map(b=>({...b,memberIds:[...bodies.get(b.id).memberIds],detached:bodies.get(b.id).detached,parentBodyId:bodies.get(b.id).parentBodyId})),enteringIds:[...planned.entering],
    conflicts:[...s.conflicts,...endpointConflicts],ticks:s.ticks,contactChecks:s.contactChecks,maxResidual:s.maxResidual};
  }};
}
