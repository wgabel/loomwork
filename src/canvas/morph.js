/** Prepared transition. Allocates geometry once, then updates in place.
 * Endpoints are never mutated. Intermediate scene is borrowed until next sample.
 * Its index is linear because all positions change each frame; steady state uses a spatial grid.
 */
export class SceneMorph {
  constructor(from,to){
    this.to=to;this.fromTable=from.table??0;this.toTable=to.table??0;
    this.nodes=to.nodes.map(n=>({...n}));
    this.byId=new Map(this.nodes.map(n=>[n.id,n]));
    this.starts=this.nodes.map(n=>{const a=from.byId.get(n.id)??n;return [a.x,a.y,a.radius];});
    this.ends=this.nodes.map(n=>[n.x,n.y,n.radius]);
    this.edges=to.edges.map(e=>({from:this.byId.get(e.from.id),to:this.byId.get(e.to.id),minX:0,minY:0,maxX:0,maxY:0}));
    this.bounds={...from.bounds};this.startBounds={...from.bounds};
    this.scene={nodes:this.nodes,byId:this.byId,edges:this.edges,bounds:this.bounds,table:this.fromTable};
    this.index=new MovingIndex(this.nodes);
  }
  sample(t){
    t=Math.max(0,Math.min(1,t));
    for(let i=0;i<this.nodes.length;i++){
      const n=this.nodes[i],a=this.starts[i],b=this.ends[i];
      n.x=a[0]+(b[0]-a[0])*t;n.y=a[1]+(b[1]-a[1])*t;n.radius=a[2]+(b[2]-a[2])*t;
    }
    for(const e of this.edges){
      e.minX=Math.min(e.from.x,e.to.x);e.minY=Math.min(e.from.y,e.to.y);
      e.maxX=Math.max(e.from.x,e.to.x);e.maxY=Math.max(e.from.y,e.to.y);
    }
    for(const k of Object.keys(this.bounds))this.bounds[k]=this.startBounds[k]+(this.to.bounds[k]-this.startBounds[k])*t;
    this.scene.table=this.fromTable+(this.toTable-this.fromTable)*t;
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
