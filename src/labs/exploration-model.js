import {placeContextToolbar} from '../presentation/context-toolbar-position.js';

// Experimental thresholds in projected CSS pixels, independent of domain state.
export function detailLevel(radius,selected,previous=1){
  const limit=selected?4:2;
  const enter=[0,0,16,30,45],exit=[0,0,14,26,38];
  let level=Math.max(1,Math.min(limit,previous));
  while(level>1&&radius<exit[level])level--;
  while(level<limit&&radius>=enter[level+1])level++;
  return level;
}
export function detailPlacement(anchor,size,viewport,markers,labels=[]){
  return placeContextToolbar(anchor,size,viewport,markers,labels);
}
