import {centeredDetailCamera} from './viewport-runtime.js';
/** Focus targets depend on marker size, not an entity's semantic role. */
export function organizationFocusCamera(scene,node,width,height,current){
  const scale=node.radius>=24?.9:node.radius>=22?1.2:node.radius>=13?1.8:3;
  return centeredDetailCamera(node,width,height,current,scale);
}
