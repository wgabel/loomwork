/** Fixed-height native tree rows; geometry is also the morph destination. */
import {Camera} from '../canvas/camera.js';
export const FOLDER_HEADER_HEIGHT=36;
export const FOLDER_FOOTER_HEIGHT=56;
const heights=Object.freeze({compact:28,normal:36,comfortable:44});
export const folderRowHeight=density=>heights[density]??heights.normal;
export function virtualRows(count,scrollTop,height,rowHeight,overscan=4){
  const start=Math.min(count,Math.max(0,Math.floor(scrollTop/rowHeight)-overscan));
  const end=Math.max(start,Math.min(count,Math.ceil((scrollTop+height)/rowHeight)+overscan));
  return {start,end};
}
export function scrollForRow(index,scrollTop,height,rowHeight,count){
  const max=Math.max(0,count*rowHeight-height);
  let next=Math.max(0,Math.min(max,scrollTop));
  if(index>=0&&index<count){
    const top=index*rowHeight,bottom=top+rowHeight;
    if(top<next)next=top;
    else if(bottom>next+height)next=bottom-height;
  }
  return Math.max(0,Math.min(max,next));
}
export function folderCamera(rowHeight,scrollTop,headerHeight=FOLDER_HEADER_HEIGHT){
  const c=new Camera();
  c.scale=1;c.x=0;c.y=headerHeight+rowHeight/2-24-scrollTop;
  return c;
}
