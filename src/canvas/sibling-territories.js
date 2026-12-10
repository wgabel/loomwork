import {enclosingDisk} from './island-reservation.js';
import {collision,pointBounds} from './disclosure-geometry.js';

/** Invisible, local reservation for a parent and its immediate visible
 * children, not its recursive subtree. Two enclosing-circle candidates
 * (parent center and mean center) keep the calculation linear and
 * rotation/translation equivariant. Both contain every member disk.
 * The smaller candidate is conservative, not a minimum enclosing circle.
 */
export function siblingTerritories(nodes,parents){
 const byId=new Map(nodes.map(n=>[n.id,n])),families=new Map();
 for(const child of nodes){
  const owner=parents.get(child.id);
  if(!byId.has(owner))continue;
  if(!families.has(owner))families.set(owner,[byId.get(owner)]);
  families.get(owner).push(child);
 }
 const result=[];
 for(const [id,members] of families){
  const [parent,...children]=members;
  result.push({id,...enclosingDisk(parent,children),territory:true});
 }
 return result;
}

/** Containment-related islands may share their hierarchical context.
 * Markers in unrelated branches may not occupy an island; marker-marker
 * clearance always applies, including between ancestors and children.
 */
export function territoryConstraint(parents){
 const ancestor=(a,b)=>{
  for(let id=b;id!=null;id=parents.get(id))if(id===a)return true;
  return false;
 };
 return (a,b)=>a.id!==b.id&&(!(a.territory||b.territory)||(!ancestor(a.id,b.id)&&!ancestor(b.id,a.id)));
}

/** Query markers with the existing grid; territories are a separate small
 * collection so a huge ancestor envelope never inflates grid maxRadius.
 */
export function territoryObstacles(shape,index,territories,gap,box=pointBounds(shape)){
 return [...index.query(box,shape.radius+index.maxRadius+gap),...territories];
}

export function territoryHits(shape,index,territories,gap,constrained){
 return territoryObstacles(shape,index,territories,gap).filter(other=>constrained(shape,other)&&collision(shape,other,gap));
}
