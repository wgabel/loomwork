import {Camera,MAX_SCALE} from './camera.js';
const detailScale=Object.freeze({company:.9,department:1.2,team:1.8,person:3});

/** Selection zoom is a camera operation, not a subtree filter or collapse command.
 * Keep the selected object centered in the radial view; folder rows retain readable left alignment.
 */
export function organizationFocusCamera(scene,node,width,height,current){
  const c=new Camera(),usableWidth=Math.max(1,width-60);
  if((scene.table??0)>=.95){
    // In a table, zoom the row to a readable width without panning its name out of view.
    c.scale=Math.min(1.4,Math.max(current.scale,Math.min(1,(usableWidth-24)/570),.35));
    c.x=12;c.y=height/2-node.y*c.scale;
  }else{
    c.scale=Math.min(MAX_SCALE,Math.max(current.scale,detailScale[node.kind]??1));
    c.center(node.x,node.y,usableWidth,height);
  }
  return c;
}
