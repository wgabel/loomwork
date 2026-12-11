import {enclosingDisk} from './island-reservation.js';
import {translate,withGeometry} from './disclosure-geometry.js';

/** Exclusive translation ownership for a parent-before-child visible scene.
 * Expanded markers own their local family; collapsed/leaf markers join
 * their parent's family unless explicitly detached. A nested family's
 * anchor is a reference to the parent body, not a second movable member.
 * Detached classification is an input from the spatial placement policy,
 * never a mutation of the model's containment edges.
 */
export function buildIslandRegistry(scene,{padding=0,detachedIds=[],contextualIds=[]}={}){
 if(!Number.isFinite(padding)||padding<0)throw new Error('Invalid island padding');
 const byId=new Map(),order=new Map(),parents=new Map(),hasChildren=new Set();
 for(const n of scene.nodes){
  if(typeof n.id!=='string'||!n.id||byId.has(n.id))throw new Error('Invalid island node identity');
  order.set(n.id,order.size);byId.set(n.id,n);
 }
 for(const {from,to} of scene.edges){
  if(!byId.has(from.id)||!byId.has(to.id)||parents.has(to.id)||order.get(from.id)>=order.get(to.id))throw new Error('Expected single parent-before-child island hierarchy');
  parents.set(to.id,from.id);hasChildren.add(from.id);
 }
 const detached=new Set(detachedIds),contextual=new Set(contextualIds);
 for(const id of contextual)if(!byId.has(id))throw new Error('Unknown contextual island: '+id);
 for(const id of detached)if(!parents.has(id)||!byId.get(id)?.pinned)throw new Error('Detached island must be a visible pinned child');
 const ownerByNode=new Map(),families=new Map();
 for(const n of scene.nodes){
  const parent=parents.get(n.id);
  const own=parent===undefined||hasChildren.has(n.id)||detached.has(n.id)||contextual.has(n.id);
  const id=own?n.id:ownerByNode.get(parent);
  ownerByNode.set(n.id,id);
  if(!families.has(id))families.set(id,[]);
  families.get(id).push(n);
 }
 const bodies=[];
 for(const [id,members] of families){
  const [anchor,...children]=members;
  const parentBodyId=ownerByNode.get(parents.get(id))??null;
  bodies.push({id,parentBodyId,...enclosingDisk(anchor,children,padding),
   memberIds:members.map(n=>n.id),fixed:members.some(n=>Boolean(n.pinned)),
   detached:detached.has(id)});
 }
 return {bodies,ownerByNode};
}

/** Apply each body's displacement once to the scene used to build the
 * registry. Displacements are world-space deltas, not new centers.
 * Rebuild membership on semantic changes before applying any motion.
 * Fixed-body movement is rejected rather than silently dropping a pin.
 */
export function translateIslandScene(scene,registry,displacements){
 const bodies=new Map(registry.bodies.map(b=>[b.id,b]));
 for(const [id,d] of displacements){
  const body=bodies.get(id);
  if(!body||!Number.isFinite(d?.x)||!Number.isFinite(d?.y))throw new Error('Invalid island displacement');
  if(body.fixed&&(d.x!==0||d.y!==0))throw new Error('Cannot translate fixed island');
 }
 if(scene.nodes.length!==registry.ownerByNode.size)throw new Error('Island registry does not match scene');
 const nodes=scene.nodes.map(n=>{
  const id=registry.ownerByNode.get(n.id);
  if(!bodies.has(id))throw new Error('Missing island owner');
  const copy={...n},d=displacements.get(id);
  if(d&&(d.x!==0||d.y!==0)){
   if(n.pinned)throw new Error('Cannot translate pinned marker');
   translate(copy,d.x,d.y);
  }
  return copy;
 });
 return withGeometry(scene,nodes);
}
