import {Camera} from './camera.js';
import {centeredDetailCamera} from './viewport-runtime.js';
/** Focus the project subtree or an individual ticket without changing graph geometry. */
export function focusCamera(scene,node,width,height,current){
  const c=new Camera(),usableWidth=Math.max(1,width-60);
  if(node.kind==='project'){
    const ancestors=new Set();
    for(let id=node.record.ownerId;id!=null&&!ancestors.has(id);id=scene.byId.get(id)?.parentId)ancestors.add(id);
    const members=scene.nodes.filter(n=>n.opacity!==0&&(n.id===node.id||n.record?.projectId===node.id||ancestors.has(n.id)));
    const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
    for(const n of members){
      const halfWidth=(n.boxWidth??150)/2,halfHeight=(n.boxHeight??60)/2;
      bounds.minX=Math.min(bounds.minX,n.x-halfWidth);bounds.maxX=Math.max(bounds.maxX,n.x+halfWidth);
      bounds.minY=Math.min(bounds.minY,n.y-halfHeight);bounds.maxY=Math.max(bounds.maxY,n.y+halfHeight);
    }
    c.fit(bounds,usableWidth,height,Math.min(45,usableWidth*.1));
  }else{
    return centeredDetailCamera(node,width,height,current,node.kind==='ticket'?2.4:1.5);
  }
  return c;
}
