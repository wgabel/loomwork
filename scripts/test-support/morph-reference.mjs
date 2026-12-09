// Independent reference oracle for prepared morph tests. Not shipped with the application.
function edge(from,to) {return {from,to,minX:Math.min(from.x,to.x),minY:Math.min(from.y,to.y),maxX:Math.max(from.x,to.x),maxY:Math.max(from.y,to.y)};}
const lerp=(a,b,t)=>a+(b-a)*t;
/** Both endpoints represent the same visible entity set. Interpolation retains identity. */
export function interpolateScene(from,to,t) {
  if(t<=0)return from;if(t>=1)return to;
  const nodes=to.nodes.map(n=>{
    const a=from.byId.get(n.id)??n;
    return {...n,x:lerp(a.x,n.x,t),y:lerp(a.y,n.y,t),radius:lerp(a.radius,n.radius,t)};
  });
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const edges=to.edges.map(e=>edge(byId.get(e.from.id),byId.get(e.to.id)));
  const bounds={};
  for(const key of ['minX','minY','maxX','maxY']) bounds[key]=lerp(from.bounds[key],to.bounds[key],t);
  return {nodes,edges,byId,bounds,table:lerp(from.table??0,to.table??0,t)};
}
