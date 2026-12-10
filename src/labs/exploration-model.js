export {RevealMotion} from '../canvas/reveal-motion.js';
export {explorationSummaries} from '../presentation/exploration-summaries.js';

// Experimental thresholds in projected CSS pixels, independent of domain state.
export function detailLevel(radius,selected,previous=1){
  const limit=selected?4:2;
  const enter=[0,0,16,30,45],exit=[0,0,14,26,38];
  let level=Math.max(1,Math.min(limit,previous));
  while(level>1&&radius<exit[level])level--;
  while(level<limit&&radius>=enter[level+1])level++;
  return level;
}
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export const GAP=12, PAD=8;
export function composition(width,height,focus=0){
  const side=width>=600?'right':'bottom';
  const w=side==='right'?Math.min(width-2*PAD,204+156*focus,Math.floor(width*.46)):Math.max(1,width-2*PAD);
  const h=side==='right'?Math.max(1,Math.min(height-2*PAD,146+184*focus)):Math.max(1,Math.min(Math.floor(height*.51),146+184*focus,Math.max(1,height-2*PAD-GAP-140)));
  return {side,width:w,height:h,viewportWidth:width,viewportHeight:height};
}
/** A single side, independent of neighbors. Only perpendicular alignment is clamped. */
export function anchoredRect(anchor,layout){
  const {side,width,height,viewportWidth:w,viewportHeight:h}=layout;
  return {left:side==='right'?anchor.x+anchor.halfWidth+GAP:clamp(anchor.x-width/2,PAD,w-width-PAD),
    top:side==='bottom'?anchor.y+anchor.halfHeight+GAP:clamp(anchor.y-height/2,PAD,h-height-PAD),width,height};
}
/** Reserve the subject and panel in screen space without changing world coordinates.
 * radius includes the requested ring extent. Label footprint is bounded independently. */
export function fitSubject(point,layout,radius,focused=false){
  const {side,width,height,viewportWidth:w,viewportHeight:h}=layout;
  const freeW=w-2*PAD-(side==='right'?width+GAP:0);
  const freeH=h-2*PAD-(side==='bottom'?height+GAP:0);
  const r=Math.max(1,Math.min(radius,freeW/2-5,freeH/2-46));
  const halfWidth=Math.max(r+5,Math.min(90,freeW/2));
  const halfHeight=r+46;
  const minX=PAD+halfWidth,maxX=PAD+freeW-halfWidth;
  const minY=PAD+halfHeight,maxY=PAD+freeH-halfHeight;
  return {x:focused?PAD+freeW/2:clamp(point.x,minX,maxX),
    y:focused?PAD+freeH/2:clamp(point.y,minY,maxY),halfWidth,halfHeight,radius:r};
}
