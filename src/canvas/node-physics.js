// The interactive solver remains exact for ordinary graphs. Large disclosures
// use a deterministic spatial broad phase; only distant repulsion is truncated.
const EXACT_LIMIT=256,CELL=128,REPULSION_RANGE=384;
function* pairs(nodes,range){
 if(nodes.length<=EXACT_LIMIT){
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++)yield [nodes[i],nodes[j]];
  return;
 }
 const cells=new Map(),key=(x,y)=>x+','+y;
 for(let i=0;i<nodes.length;i++){
  const n=nodes[i],k=key(Math.floor(n.x/CELL),Math.floor(n.y/CELL));
  if(!cells.has(k))cells.set(k,[]);cells.get(k).push(i);
 }
 for(let i=0;i<nodes.length;i++){
  const a=nodes[i],x=Math.floor(a.x/CELL),y=Math.floor(a.y/CELL),reach=Math.ceil(range/CELL);
  for(let cy=y-reach;cy<=y+reach;cy++)for(let cx=x-reach;cx<=x+reach;cx++){
   for(const j of cells.get(key(cx,cy))??[]){
    if(j<=i)continue;
    const b=nodes[j];if(Math.abs(a.x-b.x)<=range&&Math.abs(a.y-b.y)<=range)yield [a,b];
   }
  }
 }
}
/** Independent node-level force engine. No DOM, renderer, island solver or domain mutation. */
export class NodePhysics {
 #nodes=[]; #byId=new Map(); #pins=new Map(); #drag=null; #single=false; #last=null; #remainder=0;
 /** Replace visible membership, keeping surviving positions and velocities.
  * Records are parent-before-child, with finite cold coordinates and radii. */
 replace(records,{spawnNear=true,resetIds=new Set()}={}){
  const old=this.#byId,next=new Map(),initial=old.size===0,cold=new Map(records.map(n=>[n.id,n]));
  for(const record of records){
   if(next.has(record.id)||![record.x,record.y,record.radius].every(Number.isFinite)||record.radius<0)throw new Error("Invalid physics marker");
   const previous=resetIds.has(record.id)?undefined:old.get(record.id),pin=this.#pins.get(record.id);
   let x=previous?.x??record.x,y=previous?.y??record.y;
   const parent=next.get(record.parentId);
   if(!previous&&!initial&&!pin&&parent){
    const coldParent=cold.get(record.parentId);
    const dx=record.x-coldParent.x,dy=record.y-coldParent.y;
    if(spawnNear&&!resetIds.has(record.id)){
     const angle=Math.atan2(dy,dx);x=parent.x+Math.cos(angle)*8;y=parent.y+Math.sin(angle)*8;
    }else{x=parent.x+dx;y=parent.y+dy;}
   }
   if(pin){x=pin.x;y=pin.y;}
   next.set(record.id,{...record,x,y,vx:pin?0:previous?.vx??0,vy:pin?0:previous?.vy??0,opacity:previous?.opacity??(initial||pin?1:0)});
  }
  this.#byId=next;this.#nodes=[...next.values()];
  if(this.#drag&&!next.has(this.#drag))this.#drag=null;
 }
 /** Synchronize explicit world pins, including hidden nodes. */
 setPins(records){
  this.#pins=new Map(records.map(p=>[p.id,{x:p.world.x,y:p.world.y}]));
  for(const n of this.#nodes){
   const p=this.#pins.get(n.id);if(p){n.x=p.x;n.y=p.y;n.vx=n.vy=0;}
  }
  if(this.#pins.has(this.#drag))this.#drag=null;
 }
 /** Rebase interrupted presentation from its actually displayed coordinates. */
 adoptDisplayed(nodes){
  for(const p of nodes){
   const n=this.#byId.get(p.id);
   if(n&&!this.isPinned(n.id)){n.x=p.x;n.y=p.y;n.vx=n.vy=0;n.opacity=p.opacity??1;}
  }
 }
 revealAll(){for(const n of this.#nodes)n.opacity=1;}
 position(id){const n=this.#byId.get(id);return n?{x:n.x,y:n.y}:undefined;}
 isPinned(id){return this.#pins.has(id);}
 pin(id){const n=this.#byId.get(id);if(!n)return false;this.#pins.set(id,{x:n.x,y:n.y});n.vx=n.vy=0;if(this.#drag===id)this.#drag=null;return true;}
 unpin(id){return this.#pins.delete(id);}
 beginDrag(id,single=false){if(!this.#byId.has(id)||this.isPinned(id))return false;this.#drag=id;this.#single=single;const n=this.#byId.get(id);n.vx=n.vy=0;return true;}
 endDrag(){this.#drag=null;}
 dragBy(dx,dy){
  if(!this.#drag||![dx,dy].every(Number.isFinite))return;
  const root=this.#byId.get(this.#drag),reachable=new Set([root.id]);
  for(const n of this.#nodes){
   if(n.id!==root.id&&(this.#single||!reachable.has(n.parentId)))continue;
   // A pin stops inherited translation, not spring/contact dynamics.
   if(this.isPinned(n.id))continue;
   reachable.add(n.id);
   n.x+=dx;n.y+=dy;
   if(n===root)n.vx=n.vy=0;else{n.vx*=.3;n.vy*=.3;}
  }
 }
 #fixed(n){return this.isPinned(n.id)||this.#drag===n.id;}
 step(){
  const nodes=this.#nodes,forces=new Map(nodes.map(n=>[n.id,{x:0,y:0}]));
  const add=(n,x,y)=>{const f=forces.get(n.id);f.x+=x;f.y+=y;};
  for(const n of nodes){
   n.opacity=Math.min(1,n.opacity+.075);
   const p=this.#byId.get(n.parentId);if(!p)continue;
   const dx=n.x-p.x,dy=n.y-p.y,d=Math.max(.1,Math.hypot(dx,dy));
   const f=(d-(n.depth===1?150:96))*.025;
   add(n,-dx/d*f,-dy/d*f);add(p,dx/d*f,dy/d*f);
  }
  for(const [a,b] of pairs(nodes,REPULSION_RANGE)){
   let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
   if(d<.01){dx=1;dy=.13;d=Math.hypot(dx,dy);}
   const f=Math.min(5,7200/(d*d+600))+Math.max(0,a.radius+b.radius+14-d)*.16;
   add(a,-dx/d*f,-dy/d*f);add(b,dx/d*f,dy/d*f);
  }
  const clamp=v=>Math.max(-12,Math.min(12,v));
  for(const n of nodes){
   if(this.#fixed(n)){n.vx=n.vy=0;continue;}
   const f=forces.get(n.id);n.vx=clamp((n.vx+f.x)*.83);n.vy=clamp((n.vy+f.y)*.83);n.x+=n.vx;n.y+=n.vy;
  }
  const contactRange=nodes.reduce((r,n)=>Math.max(r,n.radius),0)*2+14;
  for(let pass=0;pass<3;pass++)for(const [a,b] of pairs(nodes,contactRange)){
   let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
   if(d<.001){dx=1;dy=0;d=1;}
   const overlap=a.radius+b.radius+14-d;if(overlap<=0)continue;
   const ah=this.#fixed(a),bh=this.#fixed(b);if(ah&&bh)continue;
   const wa=ah?0:bh?1:.5,wb=bh?0:ah?1:.5;
   a.x-=dx/d*overlap*wa*.8;a.y-=dy/d*overlap*wa*.8;
   b.x+=dx/d*overlap*wb*.8;b.y+=dy/d*overlap*wb*.8;
  }
 }
 resetClock(){this.#last=null;this.#remainder=0;}
 /** 60 Hz simulation, max three steps per frame, no deferred whole steps. */
 advance(now){
  if(!Number.isFinite(now))return 0;
  if(this.#last===null){this.#last=now;return 0;}
  if(now<=this.#last)return 0;
  const h=1000/60;this.#remainder+=Math.min(50,now-this.#last);this.#last=now;
  let steps=0;while(steps<3&&this.#remainder+1e-8>=h){this.step();this.#remainder=Math.max(0,this.#remainder-h);steps++;}
  this.#remainder%=h;return steps;
 }
 snapshot(){return this.#nodes.map(n=>({...n,pinned:this.isPinned(n.id)}));}
}
