import {centeredDetailCamera} from './viewport-runtime.js';
const detailScale=Object.freeze({company:.9,department:1.2,team:1.8,person:3});
/** Spatial selection targets use the common camera runtime. Folder selection
 * is native row selection and never calls this function. */
export function organizationFocusCamera(scene,node,width,height,current){
  return centeredDetailCamera(node,width,height,current,detailScale[node.kind]??1);
}
