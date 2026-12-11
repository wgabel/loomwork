import {buildIslandRegistry,translateIslandScene} from './island-registry.js';
import {createIslandDynamics} from './island-dynamics.js';
import {placeChildren,withGeometry} from './disclosure-geometry.js';
import {auditIslandLayout} from './island-placement.js';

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
 const detached=new Set(detachedIds);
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
 const solver=createIslandDynamics(registry.bodies,{seedIds:[...seeds],preferredIds:[...preferred],gap,config});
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
