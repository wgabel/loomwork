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
