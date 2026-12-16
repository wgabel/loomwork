/** CSS-pixel placement of a single selected-entity toolbar. Rectangles share a coordinate space.
 * The anchor includes the visible node, selection outline and its label. Reserved rectangles
 * are supplied by the shell (rail, controls, panels). No camera or DOM mutation occurs.
 * Prefer not covering existing label rows, but allow reclaiming their space.
 * Return null when the anchor is offscreen or no unobstructed placement is possible.
 */
export function placeContextToolbar(anchor,size,viewport,reserved=[],preferred=[]){
  const gap=8;
  const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  const {width,height}=size;
  const bounds={left:viewport.left+gap,top:viewport.top+gap,right:viewport.right-gap,bottom:viewport.bottom-gap};
  if(!overlaps(anchor,viewport)||width<=0||height<=0||width>bounds.right-bounds.left||height>bounds.bottom-bounds.top)return null;
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  const x=clamp((anchor.left+anchor.right-width)/2,bounds.left,bounds.right-width);
  const y=clamp((anchor.top+anchor.bottom-height)/2,bounds.top,bounds.bottom-height);
  const candidates=[{left:x,top:anchor.top-gap-height},{left:x,top:anchor.bottom+gap},
    {left:anchor.left-gap-width,top:y},{left:anchor.right+gap,top:y}];
  // On narrow screens the rail may block both centered placements.
  // Keep the preferred four candidates first, then try the viewport edges.
  for(const left of [bounds.left,bounds.right-width]){
    candidates.push({left,top:anchor.top-gap-height},{left,top:anchor.bottom+gap});
  }
  for(const top of [bounds.top,bounds.bottom-height]){
    candidates.push({left:anchor.left-gap-width,top},{left:anchor.right+gap,top});
  }
  let fallback=null;
  for(const candidate of candidates){
    const box={...candidate,right:candidate.left+width,bottom:candidate.top+height};
    if(box.left<bounds.left||box.top<bounds.top||box.right>bounds.right||box.bottom>bounds.bottom)continue;
    if(overlaps(box,anchor)||reserved.some(rect=>overlaps(box,rect)))continue;
    fallback??=candidate;
    if(!preferred.some(rect=>overlaps(box,rect)))return candidate;
  }
  return fallback;
}

/** Fixed side is a property of the viewport, not local graph density.
 * Allow clipping at the edge during camera motion, rather than flip sides. */
export function fixedContextToolbar(anchor,size,viewport){
  const gap=8,w=viewport.right-viewport.left,h=viewport.bottom-viewport.top;
  if(!anchor||!size.width||!size.height||w<16||h<16)return null;
  const side=viewport.side??(w>=600?'right':'bottom');
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  return {side,left:side==='right'?anchor.right+gap:clamp((anchor.left+anchor.right-size.width)/2,viewport.left+gap,viewport.right-gap-size.width),
    top:side==='bottom'?Math.max(viewport.top+gap,anchor.bottom+gap):clamp((anchor.top+anchor.bottom-size.height)/2,viewport.top+gap,viewport.bottom-gap-size.height)};
}
/** Translate a target camera only; caller owns timing and reserves chrome. */
export function accommodateContextCamera(camera,node,viewport,size,extent,{focus=false}={}){
  const {left,top,right,bottom}=viewport,w=right-left,h=bottom-top,gap=8;
  const side=viewport.side??(w>=600?'right':'bottom');
  const x=node.x*camera.scale+camera.x,y=node.y*camera.scale+camera.y;
  const minX=left+gap+extent.halfWidth,maxX=right-gap-extent.halfWidth-(side==='right'?size.width+gap:0);
  const minY=top+gap+extent.halfHeight,maxY=bottom-gap-extent.halfHeight-(side==='bottom'?size.height+gap:0);
  const choose=(v,min,max)=>max<min?(min+max)/2:focus?(min+max)/2:Math.max(min,Math.min(max,v));
  return {x:camera.x+choose(x,minX,maxX)-x,y:camera.y+choose(y,minY,maxY)-y,scale:camera.scale};
}

/** Correct once from the actually painted anchor, after estimated placement.
 * Never change scale or chase neighboring graph markers. */
export function contextCameraCorrection(anchor,position,viewport){
  const gap=8;
  if(!anchor||!position)return {dx:0,dy:0};
  const dx=position.side==='right'?Math.min(0,viewport.right-gap-position.right):0;
  const dy=position.side==='bottom'?Math.min(0,viewport.bottom-gap-position.bottom):0;
  return {dx:Math.max(dx,Math.min(0,viewport.left+gap-anchor.left)),
    dy:Math.max(dy,Math.min(0,viewport.top+gap-anchor.top))};
}


/** Keep the same side policy across atlas layers; reserve persistent rail
 * and bottom controls without inspecting neighboring graph entities. */
export function contextViewportBounds(width,height,reserved=[]){
  const rail=reserved.filter(r=>r.right>=width-75&&r.top<height*.72&&r.bottom>height*.28&&r.bottom-r.top<height*.8);
  const bottom=reserved.filter(r=>r.top>height*.72&&r.bottom>=height-75);
  const right=Math.max(Math.min(100,width),Math.min(width,...rail.map(r=>r.left)));
  const usableBottom=Math.max(Math.min(100,height),Math.min(height,...bottom.map(r=>r.top)));
  // A shared full-height canvas now extends behind the previous-layer bars.
  // Reserve contiguous full-width chrome at the top, just as we reserve the
  // rail and bottom controls. Partial-width labels are not full-width bars.
  let top=0;
  const header=reserved.filter(r=>r.left<=1&&r.right>=width-1&&r.bottom>0&&r.top<height).sort((a,b)=>a.top-b.top);
  for(const r of header){
    if(r.top>top+1)break;
    top=Math.max(top,r.bottom);
  }
  top=Math.min(top,Math.max(0,usableBottom-Math.min(100,height)));
  return {left:0,top,right,bottom:usableBottom,side:width>=600?'right':'bottom'};
}


/** Standalone creation has no entity marker. Its explicit initiating control
 * is the anchor; open below it without changing the map camera. */
export function creationContextPosition(anchor,size,viewport){
  const gap=8,top=anchor.bottom+gap;
  if(size.width<=0||size.height<=0||size.width>viewport.right-viewport.left-2*gap||top+size.height>viewport.bottom-gap)return null;
  const left=Math.max(viewport.left+gap,Math.min(anchor.left,viewport.right-gap-size.width));
  return {left,top,right:left+size.width,bottom:top+size.height,side:'bottom'};
}


/** One animated width policy, independent of graph neighbors. The same
 * endpoint is used by camera accommodation before the reveal starts. */
export function explorationShellWidth(viewport,progress){
  const w=Math.max(1,viewport.right-viewport.left),available=Math.max(1,w-16);
  const quick=Math.min(192,available);
  const expanded=Math.max(quick,Math.min(360,available,viewport.side==='right'?Math.floor(w*.46):available));
  return quick+(expanded-quick)*Math.max(0,Math.min(1,progress));
}
