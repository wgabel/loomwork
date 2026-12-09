/** Screen-space presentation geometry only. No graph identities, camera
 * changes, domain queries or DOM. Drawing and pointer hit testing share arcs. */
const tau=2*Math.PI,angles=Object.freeze({projects:[205,265],history:[15,75]});
const radians=degrees=>degrees*Math.PI/180;
const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
export const portalSize=Object.freeze({width:90,height:64});
export function orbitMarks(node,point,radius){
  if(!node.contextCounts||radius<5)return [];
  return Object.entries(angles).filter(([kind])=>node.contextCounts[kind]>0).map(([kind,degrees])=>{
    const [start,end]=degrees.map(radians),r=radius+8;
    const samples=[start,end,...[0,Math.PI/2,Math.PI,Math.PI*1.5,tau].filter(a=>a>start&&a<end)];
    const xs=samples.map(a=>point.x+Math.cos(a)*r),ys=samples.map(a=>point.y+Math.sin(a)*r);
    return {kind,count:node.contextCounts[kind],cx:point.x,cy:point.y,radius:r,start,end,
      left:Math.min(...xs)-2,top:Math.min(...ys)-2,right:Math.max(...xs)+2,bottom:Math.max(...ys)+2};
  });
}
export function hitOrbit(marks,point,tolerance=4){
  let nearest=null,distance=Infinity;
  for(const mark of marks){
    const dx=point.x-mark.cx,dy=point.y-mark.cy,angle=(Math.atan2(dy,dx)+tau)%tau;
    const delta=Math.abs(Math.hypot(dx,dy)-mark.radius);
    if(angle>=mark.start&&angle<=mark.end&&delta<=tolerance&&delta<distance){nearest=mark;distance=delta;}
  }
  return nearest;
}

/** Bounded, deterministic candidates. Prefer two short diagonal links;
 * avoid existing markers, labels, toolbar and shell. A missing slot is
 * intentionally omitted: the existing toolbar is the accessible fallback. */
export function placeLayerPortals(node,anchor,viewport,reserved=[]){
  if(!anchor||!node?.contextCounts||!overlap(anchor,viewport))return [];
  const {width:w,height:h}=portalSize,cx=(anchor.left+anchor.right)/2,cy=(anchor.top+anchor.bottom)/2;
  const result=[],gap=18;
  for(const kind of ['projects','history']){
    const count=node.contextCounts[kind];if(!count)continue;
    const up=kind==='projects',above=anchor.top-gap-h,below=anchor.bottom+gap,
      left=anchor.left-gap-w,right=anchor.right+gap;
    const candidates=[[right,up?above:below],[left,up?above:below],[right,cy-h/2],[left,cy-h/2],[cx-w/2,up?above:below],[right,up?below:above],[left,up?below:above],[cx-w/2,up?below:above]];
    const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
    if(viewport.right-viewport.left<w+8||viewport.bottom-viewport.top<h+8)continue;
    for(const [x,y] of candidates){
      const l=clamp(x,viewport.left+4,viewport.right-w-4),t=clamp(y,viewport.top+4,viewport.bottom-h-4);
      const box={kind,count,left:l,top:t,right:l+w,bottom:t+h};
      if(overlap(box,anchor)||reserved.some(b=>overlap(box,b))||result.some(b=>overlap(box,b)))continue;
      result.push(box);break;
    }
  }
  return result;
}
