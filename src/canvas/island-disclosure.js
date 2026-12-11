import {buildIslandRegistry,translateIslandScene} from './island-registry.js';
import {createIslandDynamics} from './island-dynamics.js';
import {placeChildren,withGeometry,collision,pointBounds} from './disclosure-geometry.js';
import {territoryConstraint} from './sibling-territories.js';
import {SpatialIndex} from './spatial.js';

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
  const fixed=[parent,...(ancestor?[ancestor]:[]),...(siblings.get(parent.id)??[]).filter(n=>!detached.has(n.id))].map(footprint);
  // Detached pins are independent world-space obstacles, not local
  // slot constraints. Their reservation is handled by the global solver.
  const attached=children.filter(n=>!detached.has(n.id));
  for(const n of children)if(detached.has(n.id))nodes.set(n.id,{...n});
  const local=placeChildren(footprint(parent),ancestor&&footprint(ancestor),attached.map(footprint),parent,fixed,gap,mode);
  const original=new Map(children.map(n=>[n.id,n]));
  for(const n of local.nodes)nodes.set(n.id,{...n,radius:original.get(n.id).radius});
 }
 return {scene:withGeometry(target,target.nodes.map(n=>nodes.get(n.id))),parents,entering};
}

/** The ancestor-envelope exception applies only to contextual envelopes,
 * not detached pins or unrelated islands. The endpoint audit separately
 * certifies real marker clearance and rejects foreign markers inside
 * those contextual envelopes. No contextual exception permits a marker
 * collision. This is intentionally conservative: it reports an unsafe
 * endpoint instead of silently shifting an unrelated parent family.
 */
function audit(scene,registry,bodyPoses,constrained,gap,maxChecks){
 const nodes=scene.nodes.map(footprint),index=new SpatialIndex(nodes),order=new Map(nodes.map((n,i)=>[n.id,i]));
 const conflicts=[],seen=new Set();let checks=0;
 function add(ids,kind){
  const key=JSON.stringify([kind,...ids]);if(!seen.has(key)){seen.add(key);conflicts.push({ids,kind});}
 }
 const spend=()=>++checks<=maxChecks;
 for(const n of nodes){
  for(const other of index.query(pointBounds(n),n.radius+index.maxRadius+gap)){
   if(order.get(n.id)>=order.get(other.id))continue;
   if(!spend())return [{ids:[],kind:'endpoint-audit-budget'}];
   if(collision(n,other,gap))add([n.id,other.id],'marker-overlap');
  }
 }
 const bodies=new Map(registry.bodies.map(b=>[b.id,b]));
 for(const pose of bodyPoses){
  const body=bodies.get(pose.id),territory={...pose,territory:true};
  for(const n of index.query(pointBounds(pose),pose.radius+index.maxRadius+gap)){
   if(registry.ownerByNode.get(n.id)===body.id)continue;
   if(!spend())return [{ids:[],kind:'endpoint-audit-budget'}];
   if((body.detached||constrained(territory,n))&&collision(territory,n,gap))add([body.id,n.id],'foreign-marker-territory');
  }
 }
 return conflicts;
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
 // A contextual ancestor's broad envelope can cover remote siblings and
 // swallow a growing descendant. During disclosure represent its direct
 // branches as separate reservations rather than move the whole family.
 const growing=new Set([...planned.entering].map(id=>planned.parents.get(id))),contextParents=new Set();
 for(const id of growing)for(let p=planned.parents.get(id);p!==undefined;p=planned.parents.get(p))if(!growing.has(p))contextParents.add(p);
 const contextual=new Set(planned.scene.nodes.filter(n=>contextParents.has(planned.parents.get(n.id))).map(n=>n.id));
 const registry=buildIslandRegistry(planned.scene,{padding,detachedIds:detached,contextualIds:contextual});
 const bodies=new Map(registry.bodies.map(b=>[b.id,b])),constrained=territoryConstraint(planned.parents);
 const seeds=new Set(),preferred=new Set();
 for(const id of planned.entering){
  seeds.add(registry.ownerByNode.get(id));
  const parentBody=registry.ownerByNode.get(planned.parents.get(id));
  seeds.add(parentBody);preferred.add(parentBody);
 }
 // Context anchors stay fixed for this operation, independently of
 // persistent pins. Their separated branches remain movable.
 const solver=createIslandDynamics(registry.bodies.map(b=>contextParents.has(b.id)?{...b,fixed:true}:b),{seedIds:[...seeds],preferredIds:[...preferred],gap,config,
  constrained:(a,b)=>bodies.get(a).detached||bodies.get(b).detached||
   (contextParents.has(a)||contextParents.has(b)||growing.has(a)&&growing.has(b))||
   constrained({id:a,territory:true},{id:b,territory:true})});
 let endpoint=null,endpointConflicts=[],audited=false;
 function project(s){
  const deltas=new Map(s.bodies.map(b=>{const origin=bodies.get(b.id);return [b.id,{x:b.x-origin.x,y:b.y-origin.y}];}));
  return translateIslandScene(planned.scene,registry,deltas);
 }
 function certify(){
  if(solver.status!=='settled'||audited)return;
  audited=true;
  const s=solver.snapshot(),scene=project(s);
  endpointConflicts=audit(scene,registry,s.bodies,constrained,gap,config.maxChecks??2000000);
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
