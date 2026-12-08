/** Prepared transition. Matches stable IDs, including entering and exiting branches.
 * Endpoints are never mutated. Intermediate geometry is borrowed until the next sample.
 * The moving index uses a linear scan; the settled scene uses a spatial grid.
 */
const opacity=n=>n.opacity??1;
function parents(scene){return new Map(scene.edges.map(e=>[e.to.id,e.from.id]));}
function anchor(id,parentIds,other,fallback){
  for(let parent=parentIds.get(id);parent!==undefined;parent=parentIds.get(parent)){
    const match=other.byId.get(parent);
    if(match)return match;
  }
  return fallback;
}
function pose(node,visible=true){return [node.x,node.y,visible?node.radius:0,visible?opacity(node):0];}
function edgeKey(e){return JSON.stringify([e.from.id,e.to.id]);}

export class SceneMorph {
  constructor(from,to){
    this.to=to;this.fromTable=from.table??0;this.toTable=to.table??0;
    const fromParents=parents(from),toParents=parents(to);
    const union=[...to.nodes,...from.nodes.filter(n=>!to.byId.has(n.id))];
    this.nodes=union.map(n=>({...n}));
    this.byId=new Map(this.nodes.map(n=>[n.id,n]));
    this.starts=union.map(n=>{
      const a=from.byId.get(n.id);
      return a?pose(a):pose(anchor(n.id,toParents,from,n),false);
    });
    this.ends=union.map(n=>{
      const b=to.byId.get(n.id);
      return b?pose(b):pose(anchor(n.id,fromParents,to,n),false);
    });
    const edges=new Map();
    for(const e of to.edges)edges.set(edgeKey(e),e);
    for(const e of from.edges){const key=edgeKey(e);if(!edges.has(key))edges.set(key,e);}
    this.edges=Array.from(edges.values(),e=>({from:this.byId.get(e.from.id),to:this.byId.get(e.to.id),minX:0,minY:0,maxX:0,maxY:0}));
    this.bounds={...from.bounds};this.startBounds={...from.bounds};
    const relations=new Map();
    for(const link of to.relationships??[])relations.set(link.id,link);
    for(const link of from.relationships??[])if(!relations.has(link.id))relations.set(link.id,link);
    this.relationships=Array.from(relations.values(),l=>({...l,from:this.byId.get(l.from.id),to:this.byId.get(l.to.id)}));
    this.scene={nodes:this.nodes,byId:this.byId,edges:this.edges,relationships:this.relationships,bounds:this.bounds,table:this.fromTable};
    this.index=new MovingIndex(this.nodes);
  }
  sample(t){
    t=Math.max(0,Math.min(1,t));
    if(t===1)return this.to;
    const blend=(x,y)=>t===0?x:x+(y-x)*t;
    for(let i=0;i<this.nodes.length;i++){
      const n=this.nodes[i],a=this.starts[i],b=this.ends[i];
      n.x=blend(a[0],b[0]);n.y=blend(a[1],b[1]);n.radius=blend(a[2],b[2]);
      if(a[3]!==1||b[3]!==1)n.opacity=blend(a[3],b[3]);else if('opacity' in n)delete n.opacity;
    }
    for(const e of this.edges){
      e.minX=Math.min(e.from.x,e.to.x);e.minY=Math.min(e.from.y,e.to.y);
      e.maxX=Math.max(e.from.x,e.to.x);e.maxY=Math.max(e.from.y,e.to.y);
    }
    for(const k of Object.keys(this.bounds))this.bounds[k]=blend(this.startBounds[k],this.to.bounds[k]);
    this.scene.table=blend(this.fromTable,this.toTable);
    return this.scene;
  }
}
class MovingIndex {
  maxRadius=32;
  constructor(nodes){this.nodes=nodes;this.results=[];}
  query(b,p=this.maxRadius){
    const x0=b.minX-p,x1=b.maxX+p,y0=b.minY-p,y1=b.maxY+p;
    this.results.length=0;
    for(const n of this.nodes)if(n.x>=x0&&n.x<=x1&&n.y>=y0&&n.y<=y1)this.results.push(n);
    return this.results;
  }
}
