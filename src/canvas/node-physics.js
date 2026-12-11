/** Independent node-level force engine. No DOM, renderer, island solver or domain mutation. */
export class NodePhysics {
 #nodes=[]; #byId=new Map(); #pins=new Map(); #drag=null; #last=null; #remainder=0;
 /** Replace visible membership, keeping surviving positions and velocities.
  * Records are parent-before-child, with finite cold coordinates and radii. */
 replace(records){
  const old=this.#byId,next=new Map(),initial=old.size===0;
  for(const record of records){
   if(next.has(record.id)||![record.x,record.y,record.radius].every(Number.isFinite)||record.radius<0)throw new Error("Invalid physics marker");
   const previous=old.get(record.id),pin=this.#pins.get(record.id);
   let x=previous?.x??record.x,y=previous?.y??record.y;
   const parent=next.get(record.parentId);
   if(!previous&&!initial&&!pin&&parent){
    const coldParent=records.find(n=>n.id===record.parentId);
    const angle=Math.atan2(record.y-coldParent.y,record.x-coldParent.x);
    x=parent.x+Math.cos(angle)*8;y=parent.y+Math.sin(angle)*8;
   }
   if(pin){x=pin.x;y=pin.y;}
   next.set(record.id,{...record,x,y,vx:pin?0:previous?.vx??0,vy:pin?0:previous?.vy??0,opacity:previous?.opacity??(initial||pin?1:0)});
  }
  this.#byId=next;this.#nodes=[...next.values()];
  if(this.#drag&&!next.has(this.#drag))this.#drag=null;
 }
 position(id){const n=this.#byId.get(id);return n?{x:n.x,y:n.y}:undefined;}
 isPinned(id){return this.#pins.has(id);}
 pin(id){const n=this.#byId.get(id);if(!n)return false;this.#pins.set(id,{x:n.x,y:n.y});n.vx=n.vy=0;if(this.#drag===id)this.#drag=null;return true;}
 unpin(id){return this.#pins.delete(id);}
 beginDrag(id){if(!this.#byId.has(id)||this.isPinned(id))return false;this.#drag=id;const n=this.#byId.get(id);n.vx=n.vy=0;return true;}
 endDrag(){this.#drag=null;}
 dragBy(dx,dy){
  if(!this.#drag||![dx,dy].every(Number.isFinite))return;
  const root=this.#byId.get(this.#drag),reachable=new Set([root.id]);
  for(const n of this.#nodes){
   if(n.id!==root.id&&!reachable.has(n.parentId))continue;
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
  for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
   const a=nodes[i],b=nodes[j];let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
   if(d<.01){dx=1;dy=.13;d=Math.hypot(dx,dy);}
   const f=Math.min(5,7200/(d*d+600))+Math.max(0,a.radius+b.radius+14-d)*.16;
   add(a,-dx/d*f,-dy/d*f);add(b,dx/d*f,dy/d*f);
  }
  const clamp=v=>Math.max(-12,Math.min(12,v));
  for(const n of nodes){
   if(this.#fixed(n)){n.vx=n.vy=0;continue;}
   const f=forces.get(n.id);n.vx=clamp((n.vx+f.x)*.83);n.vy=clamp((n.vy+f.y)*.83);n.x+=n.vx;n.y+=n.vy;
  }
  for(let pass=0;pass<3;pass++)for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
   const a=nodes[i],b=nodes[j];let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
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
