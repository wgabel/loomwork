/** Screen-space geometry shared by drawing, label placement and pointer hit testing. */
const tau=2*Math.PI,angles=Object.freeze({projects:[205,265],history:[15,75]});
const radians=degrees=>degrees*Math.PI/180;
export function orbitMarks(node,point,radius){
  if(!node.contextCounts||radius<5)return [];
  return Object.entries(angles).filter(([kind])=>node.contextCounts[kind]>0).map(([kind,degrees])=>{
    const [start,end]=degrees.map(radians),r=radius+8;
    const samples=[start,end,...[0,Math.PI/2,Math.PI,Math.PI*1.5,tau].filter(a=>a>start&&a<end)];
    const xs=samples.map(a=>point.x+Math.cos(a)*r),ys=samples.map(a=>point.y+Math.sin(a)*r);
    return {ownerId:node.id,kind,count:node.contextCounts[kind],cx:point.x,cy:point.y,radius:r,start,end,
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
