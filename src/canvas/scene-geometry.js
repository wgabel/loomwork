// Rebuild borrowed scene geometry from live marker coordinates.
function links(edges,byId){
 return edges.map(e=>{
  const from=byId.get(e.from.id),to=byId.get(e.to.id);
  return {...e,from,to,minX:Math.min(from.x,to.x),minY:Math.min(from.y,to.y),maxX:Math.max(from.x,to.x),maxY:Math.max(from.y,to.y)};
 });
}
function sceneBounds(nodes){
 const b={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 for(const n of nodes){b.minX=Math.min(b.minX,n.x-n.radius);b.minY=Math.min(b.minY,n.y-n.radius);b.maxX=Math.max(b.maxX,n.x+n.radius);b.maxY=Math.max(b.maxY,n.y+n.radius);}
 return nodes.length?b:{minX:0,minY:0,maxX:0,maxY:0};
}

export function withGeometry(target,nodes){
 const byId=new Map(nodes.map(n=>[n.id,n]));
 return {...target,nodes,byId,edges:links(target.edges,byId),relationships:links(target.relationships??[],byId),bounds:sceneBounds(nodes),packing:undefined};
}
