import {SpatialIndex} from './spatial.js';
import {withGeometry,translate} from './disclosure-geometry.js';

const EPS=1e-5;
const dot=(p,u)=>p.x*u.x+p.y*u.y;
const center=b=>b.occupied??b;
const disks=b=>b.occupied?[b,b.occupied]:[b];

/** Make room along a common axis, keeping the driver at its requested
 * position. On each side of the driver, process disks in projected order.
 * A contact transfers just enough travel to the next disk to maintain
 * separation. There is no finite container, so this pass cannot jam.
 * Existing occupied centers determine order; future reservations and
 * occupied disks both constrain travel. All translations are parallel,
 * hence initially clear occupied pairs cannot tunnel through each other.
 * Manual positions yield only if a propagated contact requires it.
 */
export function pushReservations(bodies,pivotId,axis,{drive=0,gap=16}={}){
 const length=Math.hypot(axis.x,axis.y);
 if(!length||!Number.isFinite(length)||!Number.isFinite(drive)||drive<0)throw new Error('Invalid push');
 const u={x:axis.x/length,y:axis.y/length},pivot=bodies.find(b=>b.id===pivotId);
 if(!pivot)throw new Error('Unknown push driver');
 const origin=dot(center(pivot),u),index=new SpatialIndex([]),placed=new Map(),deltas=new Map();
 const order=bodies.filter(b=>b!==pivot).map((b,i)=>({b,i,d:dot(center(b),u)-origin}))
  .sort((a,b)=>Math.abs(a.d)-Math.abs(b.d)||a.i-b.i);
 function commit(b,x,y){
  deltas.set(b.id,{x,y});placed.set(b.id,{b,x,y});
  // Enclose the entire swept reservation in a broad-phase disk.
  const radius=Math.max(...disks(b).map(d=>Math.hypot(d.x-b.x,d.y-b.y)+d.radius));
  index.add({id:b.id,x:b.x+x/2,y:b.y+y/2,radius:radius+Math.hypot(x,y)/2});
 }
 commit(pivot,u.x*drive,u.y*drive);
 for(const {b,d} of order){
  const sign=d<0?-1:1,v={x:u.x*sign,y:u.y*sign};
  let distance=0;
  const radius=Math.max(...disks(b).map(o=>Math.hypot(o.x-b.x,o.y-b.y)+o.radius));
  const checked=new Set();
  for(;;){
   const x=b.x+v.x*distance,y=b.y+v.y*distance;
   const near=index.query({minX:Math.min(b.x,x),maxX:Math.max(b.x,x),minY:Math.min(b.y,y),maxY:Math.max(b.y,y)},radius+index.maxRadius+gap);
   let next=distance;
   for(const hit of near){
    if(checked.has(hit.id))continue;checked.add(hit.id);
    const a=placed.get(hit.id);
    function constrain(first,second,spacing){
     const dx=second.x-first.x-a.x,dy=second.y-first.y-a.y;
     const cross=Math.abs(dx*v.y-dy*v.x),reach=first.radius+second.radius+spacing;
     if(cross>=reach)return;
     const forward=dx*v.x+dy*v.y,half=Math.sqrt(Math.max(0,(reach-cross)*(reach+cross)));
     // Preserve relative order along the sweep. If a body was previously
     // on the other side in the *future* envelope, the occupied order wins.
     next=Math.max(next,half-forward+EPS);
    }
    constrain(a.b,b,gap);
    if(a.b.occupied&&b.occupied)constrain(a.b.occupied,b.occupied,0);
   }
   if(next<=distance+EPS/10)break;
   distance=next;
  }
  commit(b,v.x*distance,v.y*distance);
 }
 return deltas;
}

/** Choose the smallest contact displacement among deterministic axes.
 * The selected island never moves; unaffected bodies retain exact poses.
 * This is a geometric fallback for future-envelope growth, not a second
 * animation loop. The caller interpolates the returned parallel motion.
 */
export function makeIslandRoom(bodies,pivotId,{gap=16}={}){
 let best=null,score=Infinity;
 for(const angle of [0,Math.PI/4,Math.PI/2,3*Math.PI/4]){
  const shifts=pushReservations(bodies,pivotId,{x:Math.cos(angle),y:Math.sin(angle)},{gap});
  const cost=[...shifts.values()].reduce((sum,d)=>sum+Math.hypot(d.x,d.y),0);
  if(cost<score-EPS){best=shifts;score=cost;}
  if(cost===0)break;
 }
 return best;
}

/** Candidate manual positions are preferred, not immovable obstacles.
 * Retain pin identity while updating the physical position. */
export function applyIslandPush(scene,registry,shifts){
 return withGeometry(scene,scene.nodes.map(n=>{
  const copy={...n},d=shifts.get(registry.ownerByNode.get(n.id));
  if(d&&(d.x||d.y))translate(copy,d.x,d.y);
  return copy;
 }));
}
