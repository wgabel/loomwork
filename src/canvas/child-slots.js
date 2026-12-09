const TAU=2*Math.PI;
const MIN_DISTANCE=64;
const validRadius=r=>Number.isFinite(r)&&r>=0;
const validPoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);

/** Local geometry policy only. The caller owns obstacle handling, pins,
 * and tree-wide ordering. Each ray shares one forward distance; translating
 * that distance preserves the radial or directional sibling arrangement.
 * Children are in model order and have stable, unique IDs and finite radii.
 */
export function childSlotPlan({parent,ancestor,children,gap=16,mode='radial'}){
 if(!['radial','horizontal','vertical'].includes(mode))throw new Error('Unknown child layout: '+mode);
 if(!validPoint(parent)||!validRadius(parent.radius)||ancestor&&!validPoint(ancestor)||!validRadius(gap)||children.some(n=>!validRadius(n.radius)))throw new Error('Invalid child layout geometry');
 const count=children.length;
 if(!count)return {distance:0,rays:[]};
 const maxRadius=children.reduce((max,n)=>Math.max(max,n.radius),0);
 let distance=Math.max(MIN_DISTANCE,parent.radius+maxRadius+gap);
 if(mode==='radial'){
  const axis=ancestor?Math.atan2(parent.y-ancestor.y,parent.x-ancestor.x):0;
  const slots=count+(ancestor?1:0);
  if(slots>1&&count>1)distance=Math.max(distance,(2*maxRadius+gap)/(2*Math.sin(Math.PI/slots)));
  const rays=children.map((n,i)=>{
   const angle=axis+(ancestor?-Math.PI+(i+1)*TAU/slots:i*TAU/slots);
   return {id:n.id,origin:{x:parent.x,y:parent.y},direction:{x:Math.cos(angle),y:Math.sin(angle)}};
  });
  return {distance,rays};
 }
 // Directional sibling rank: preserve model order, center the occupied
 // envelope (including marker sizes), and share the axis-swapped policy.
 const horizontal=mode==='horizontal';
 const span=children.reduce((sum,n)=>sum+2*n.radius,0)+gap*(count-1);
 let cursor=-span/2;
 const rays=children.map(n=>{
  const cross=cursor+n.radius;cursor+=2*n.radius+gap;
  return {id:n.id,origin:{x:parent.x+(horizontal?0:cross),y:parent.y+(horizontal?cross:0)},direction:{x:horizontal?1:0,y:horizontal?0:1}};
 });
 return {distance,rays};
}

/** Preferred local marker centers, before collision resolution. */
export function preferredChildSlots(options){
 const {distance,rays}=childSlotPlan(options);
 return rays.map(({id,origin,direction})=>({id,x:origin.x+direction.x*distance,y:origin.y+direction.y*distance}));
}
