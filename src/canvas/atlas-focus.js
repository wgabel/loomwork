import {Camera} from './camera.js';
/** Focus the project subtree or an individual ticket without changing graph geometry. */
export function focusCamera(scene,node,width,height,current){
  const c=new Camera(),usableWidth=Math.max(1,width-60);
  if(node.kind==='project'){
    const members=scene.nodes.filter(n=>n.id===node.id||n.record.projectId===node.id);
    const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
    for(const n of members){
      bounds.minX=Math.min(bounds.minX,n.x-Math.max(n.radius,75));bounds.maxX=Math.max(bounds.maxX,n.x+Math.max(n.radius,75));
      bounds.minY=Math.min(bounds.minY,n.y-n.radius-20);bounds.maxY=Math.max(bounds.maxY,n.y+n.radius+45);
    }
    c.fit(bounds,usableWidth,height,Math.min(45,usableWidth*.1));
    c.x+=0; // Reserve the fixed right-hand navigation rail.
  }else{
    c.scale=Math.min(6,Math.max(current.scale,node.kind==='ticket'?2.4:1.5));
    c.center(node.x,node.y,usableWidth,height);
  }
  return c;
}
