/** Uniform grid for point queries. Nodes are indexed by center; callers expand query bounds by maximum radius. */
export class SpatialIndex {
  #cells = new Map();
  #nodes;
  #cellSize;
  maxRadius=0;
  constructor(nodes, cellSize=128) {
    if (!(Number.isFinite(cellSize) && cellSize>0)) throw new Error('Invalid cell size');
    this.#nodes=[]; this.#cellSize=cellSize;
    for (const node of nodes) this.add(node);
  }
  /** Insert a settled point; existing points must not move while indexed. */
  add(node) {
    this.#nodes.push(node);
    this.maxRadius=Math.max(this.maxRadius,node.radius);
    const key=this.#key(Math.floor(node.x/this.#cellSize),Math.floor(node.y/this.#cellSize));
    if (!this.#cells.has(key)) this.#cells.set(key,[]);
    this.#cells.get(key).push(node);
  }
  #key(x,y) { return x+','+y; }
  query(bounds,padding=this.maxRadius) {
    const minX=bounds.minX-padding,minY=bounds.minY-padding,maxX=bounds.maxX+padding,maxY=bounds.maxY+padding;
    const x0=Math.floor(minX/this.#cellSize),x1=Math.floor(maxX/this.#cellSize),y0=Math.floor(minY/this.#cellSize),y1=Math.floor(maxY/this.#cellSize);
    const matches=n=>n.x>=minX&&n.x<=maxX&&n.y>=minY&&n.y<=maxY;
    if ((x1-x0+1)*(y1-y0+1)>this.#cells.size*2) return this.#nodes.filter(matches);
    const result=[];
    for (let y=y0;y<=y1;y++) for (let x=x0;x<=x1;x++) {
      for (const n of this.#cells.get(this.#key(x,y))??[]) if (matches(n)) result.push(n);
    }
    return result;
  }
  hit(x,y,tolerance=0,eligible=()=>true) {
    return hitCircular(this,x,y,tolerance,eligible);
  }
}

/** Nearest eligible center within its radius plus world-space tolerance.
 * Accepts settled and borrowed moving query indexes without rebuilding either. */
export function hitCircular(index,x,y,tolerance=0,eligible=()=>true,radiusOf=n=>n.radius){
  let best=null,distance=Infinity;
  for(const n of index.query({minX:x,minY:y,maxX:x,maxY:y},index.maxRadius+tolerance)){
    if(!eligible(n))continue;
    const d=Math.hypot(n.x-x,n.y-y);
    if(d<=radiusOf(n)+tolerance&&d<distance){best=n;distance=d;}
  }
  return best;
}
