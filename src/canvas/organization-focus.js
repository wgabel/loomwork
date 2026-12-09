import {Camera} from './camera.js';
import {centeredDetailCamera} from './viewport-runtime.js';
/** Focus targets depend on marker size, not an entity's semantic role. */
export function organizationFocusCamera(scene,node,width,height,current){
  const scale=node.radius>=24?.9:node.radius>=22?1.2:node.radius>=13?1.8:3;
  return centeredDetailCamera(node,width,height,current,scale);
}

/** Frame immediate structural context, not the entire forest. The parent
 * and direct children retain their real IDs, positions and containment edges. */
export function organizationContextCamera(scene,node,organization,width,height,current){
  const record=organization.get(node.id);
  const neighbors=[node,scene.byId.get(record.parentId),...organization.childrenOf(node.id).map(id=>scene.byId.get(id))].filter(Boolean);
  if(neighbors.length===1)return organizationFocusCamera(scene,node,width,height,current);
  const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const n of neighbors){
    bounds.minX=Math.min(bounds.minX,n.x-n.radius);bounds.maxX=Math.max(bounds.maxX,n.x+n.radius);
    bounds.minY=Math.min(bounds.minY,n.y-n.radius);bounds.maxY=Math.max(bounds.maxY,n.y+n.radius);
  }
  const target=new Camera(),usableWidth=Math.max(1,width-60);
  target.fit(bounds,usableWidth,height,Math.min(70,usableWidth*.1,height*.1));
  return target;
}
