import {SpatialIndex} from './spatial.js';
import {blocked,firstFree} from './disclosure-geometry.js';
import {FIXED_STEP_MS} from './bounded-motion-clock.js';

const H=FIXED_STEP_MS/1000,EPS=1e-7;
const defaults={stiffness:196,damping:16,maxSpeed:240,maxAcceleration:3600,stableSteps:12,maxSteps:600,maxChecks:2000000};
const finite=Number.isFinite;
function limited(x,y,max){
 const length=Math.hypot(x,y);
 return length>max?{x:x/length*max,y:y/length*max}:{x,y};
}
function settingsFor(config){
 const settings={...defaults,...config};
 for(const key of Object.keys(settings)){
  if(!(key in defaults)||!finite(settings[key])||settings[key]<=0)throw new Error('Invalid island dynamics option: '+key);
 }
 for(const key of ['stableSteps','maxSteps','maxChecks'])if(!Number.isSafeInteger(settings[key]))throw new Error('Invalid island dynamics budget: '+key);
 if(Math.sqrt(settings.stiffness)*H>.5||settings.damping*H>1)throw new Error('Unstable fixed-step island dynamics settings');
 return settings;
}

/** Pure, bounded island contact solver. Inputs are already-computed
 * full reservation disks, not individual nodes or animated radii.
 * Seed IDs identify the operation's affected territory; disconnected
 * pre-existing overlaps are reported instead of globally rearranged.
 * Preferred anchors are harder to move, not immovable. Fixed bodies
 * never move. Callers may carry velocities and painted centers into a
 * replacement solver; membership/reveal/persistence are separate.
 *
 * Optional constrained(aId,bId) is a stable symmetric pair policy.
 * Only settled snapshots certify constrained disk clearance (within EPS).
 * Running snapshots can contain reservation overlaps and MUST NOT
 * authorize child reveal. No RAF, DOM, wall clock or domain mutation.
 */
export function createIslandDynamics(input,{seedIds=[],preferredIds=[],gap=0,config={},constrained=()=>true}={}){
 if(typeof constrained!=='function')throw new Error('Invalid island constraint');
 if(!finite(gap)||gap<0||gap>1e12)throw new Error('Invalid island gap');
 const settings=settingsFor(config),ids=new Set(),occupied=new Map();
 const bodies=input.map(b=>{
  if(typeof b.id!=='string'||!b.id||ids.has(b.id)||![b.x,b.y,b.radius,b.vx??0,b.vy??0].every(finite)||b.radius<0||Math.max(Math.abs(b.x),Math.abs(b.y),b.radius)>1e12)throw new Error('Invalid island body');
  ids.add(b.id);
  if(b.occupied){
   const o=b.occupied;
   if(![o.x,o.y,o.radius].every(finite)||o.radius<0)throw new Error('Invalid occupied island disk');
   occupied.set(b.id,{dx:o.x-b.x,dy:o.y-b.y,radius:o.radius});
  }
  const fixed=Boolean(b.fixed),v=fixed?{x:0,y:0}:limited(b.vx??0,b.vy??0,settings.maxSpeed);
  return {id:b.id,x:b.x,y:b.y,radius:b.radius,fixed,vx:v.x,vy:v.y};
 });
 const active=new Set(seedIds),preferred=new Set(preferredIds);
 for(const id of [...active,...preferred])if(!ids.has(id))throw new Error('Unknown island id: '+id);
 for(const b of bodies)if(b.vx||b.vy)active.add(b.id);
 let stalled=0,escape=null;
 const attempted=new Set();
 let status='running',ticks=0,checks=0,stable=0,contacts=[],conflicts=[],maxSpeed=0,occupiedIndexedEntries=0;

 // The stationary index contains immutable seed positions. Once an
 // island wakes, query its live position instead of its stale entry.
 // Full initial/final audits certify clearance; intermediate ticks
 // inspect only contacts involving the affected bodies.
 const order=new Map(bodies.map((b,i)=>[b.id,i]));
 const stationary=new SpatialIndex(bodies.map(b=>({...b})));
 // An occupied disk translates rigidly with its reservation but can have
 // a different center and radius. Index its initial pose once. After a
 // body wakes, exclude its stale entry and query its live pose instead.
 const occupiedPose=b=>{
  const o=occupied.get(b.id);
  return o?{id:b.id,x:b.x+o.dx,y:b.y+o.dy,radius:o.radius}:null;
 };
 const occupiedSeeds=bodies.map(occupiedPose).filter(Boolean);
 const occupiedStationary=new SpatialIndex(occupiedSeeds);
 occupiedIndexedEntries+=occupiedSeeds.length;
 function inspect(all=false){
  const movingBodies=[...active].map(id=>bodies[order.get(id)]);
  const moving=new SpatialIndex(movingBodies);
  const sources=all?bodies:movingBodies,found=[];
  for(const a of sources){
   const box={minX:a.x,maxX:a.x,minY:a.y,maxY:a.y};
   const near=[...stationary.query(box,a.radius+stationary.maxRadius+gap).filter(b=>!active.has(b.id)),
    ...moving.query(box,a.radius+moving.maxRadius+gap)];
   for(const candidate of near){
    if(candidate.id===a.id)continue;
    const ia=order.get(a.id),ib=order.get(candidate.id);
    if((all||active.has(candidate.id))&&ia>ib)continue;
    if(++checks>settings.maxChecks){status='budget-exhausted';conflicts=[{ids:[],kind:'contact-budget'}];return found;}
    const left=bodies[Math.min(ia,ib)],right=bodies[Math.max(ia,ib)];
    if(!constrained(left.id,right.id))continue;
    const reach=left.radius+right.radius+gap,dx=right.x-left.x,dy=right.y-left.y;
    const distance=Math.hypot(dx,dy),depth=reach-distance;
    if(depth>EPS)found.push({a:left,b:right,depth,nx:distance>EPS?dx/distance:1,ny:distance>EPS?dy/distance:0});
   }
  }
  return found;
 }
 const conflict=(c,kind)=>({ids:[c.a.id,c.b.id],kind,depth:c.depth});
 function classify(all=false){
  contacts=inspect(all);
  if(status!=='running')return;
  const fixed=contacts.filter(c=>c.a.fixed&&c.b.fixed);
  if(fixed.length){status='blocked';conflicts=fixed.map(c=>conflict(c,'fixed-overlap'));return;}
  // Contact graph reachability is linear in observed contacts; wake only
  // islands touched by the current operation or its propagated wave.
  const neighbors=new Map();
  function add(a,b){if(!neighbors.has(a))neighbors.set(a,[]);neighbors.get(a).push(b);}
  for(const c of contacts){add(c.a.id,c.b.id);add(c.b.id,c.a.id);}
  const queue=[...active];
  for(let i=0;i<queue.length;i++)for(const id of neighbors.get(queue[i])??[]){
   if(!active.has(id)){active.add(id);queue.push(id);}
  }
  const unrelated=contacts.filter(c=>!active.has(c.a.id));
  if(unrelated.length){status='blocked';conflicts=unrelated.map(c=>conflict(c,'unrelated-overlap'));}
 }
 const speed=()=>bodies.reduce((max,b)=>Math.max(max,Math.hypot(b.vx,b.vy)),0);
 maxSpeed=speed();classify(true);
 if(status==='running'&&!contacts.length&&maxSpeed===0)status='settled';
 // Full target reservations drive the soft forces. Already painted
 // members have a smaller, offset occupied disk. Project proposed travel
 // onto non-penetrating contact half-spaces before committing any pose.
 // For a relative linear sweep, maintaining the separating projection on
 // the initial normal is a sufficient clearance condition. Existing
 // overlap cannot deepen. Fixed bodies have zero mobility.
 function guardTravel(travel){
  if(!occupied.size||!travel.size)return true;
  const maxTravel=settings.maxSpeed*H;
  const disks=[...active].map(id=>occupiedPose(bodies[order.get(id)])).filter(Boolean);
  const moving=new SpatialIndex(disks);
  occupiedIndexedEntries+=disks.length;
  // A contact can wake a previously stationary body during projection.
  // Until this tick commits, its occupied pose remains the initial pose.
  const byId=new Map(disks.map(d=>[d.id,d]));
  const pose=id=>byId.get(id)??occupiedPose(bodies[order.get(id)]);
  const pairs=[],seen=new Set(),queue=[...travel.keys()],queued=new Set(queue);
  const zero={x:0,y:0};
  const get=id=>travel.get(id)??zero;
  const mobility=id=>bodies[order.get(id)].fixed?0:preferred.has(id) ? .15 : 1;
  for(let i=0;i<queue.length;i++){
   const a=pose(queue[i]);if(!a)continue;
   const box={minX:a.x,maxX:a.x,minY:a.y,maxY:a.y},padding=a.radius+2*maxTravel+.001;
   const near=[...occupiedStationary.query(box,padding+occupiedStationary.maxRadius).filter(b=>!active.has(b.id)),
    ...moving.query(box,padding+moving.maxRadius)];
   // Match the original uniform-grid query order even when combining
   // two indexes; iterative constraint projection is order-sensitive.
   near.sort((a,b)=>Math.floor(a.y/128)-Math.floor(b.y/128)||Math.floor(a.x/128)-Math.floor(b.x/128)||order.get(a.id)-order.get(b.id));
   for(const b of near){
    if(a.id===b.id)continue;
    const ia=order.get(a.id),ib=order.get(b.id),key=Math.min(ia,ib)+':'+Math.max(ia,ib);
    if(seen.has(key))continue;seen.add(key);
    if(++checks>settings.maxChecks){status='budget-exhausted';conflicts=[{ids:[],kind:'occupied-contact-budget'}];return false;}
    if(!constrained(bodies[Math.min(ia,ib)].id,bodies[Math.max(ia,ib)].id))continue;
    const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy),reach=a.radius+b.radius+.0001;
    if(d>reach+2*maxTravel)continue;
    const wa=mobility(a.id),wb=mobility(b.id);
    if(!wa&&!wb)continue;
    pairs.push({a:a.id,b:b.id,nx:d>EPS?dx/d:1,ny:d>EPS?dy/d:0,slack:Math.max(0,d-reach),wa,wb});
    if(!queued.has(b.id)){queued.add(b.id);queue.push(b.id);}
   }
  }
  const relative=p=>{const a=get(p.a),b=get(p.b);return (b.x-a.x)*p.nx+(b.y-a.y)*p.ny;};
  for(let iteration=0;iteration<24;iteration++){
   let adjusted=false;
   for(const p of pairs){
    const deficit=-p.slack-relative(p);
    if(deficit<=1e-10)continue;
    const a=get(p.a),b=get(p.b),total=p.wa+p.wb;
    if(p.wa)travel.set(p.a,limited(a.x-p.nx*deficit*p.wa/total,a.y-p.ny*deficit*p.wa/total,maxTravel));
    if(p.wb)travel.set(p.b,limited(b.x+p.nx*deficit*p.wb/total,b.y+p.ny*deficit*p.wb/total,maxTravel));
    adjusted=true;
   }
   if(!adjusted)break;
  }
  // If the bounded projection did not converge, shorten the entire
  // proposed step to a certified fraction rather than permit penetration.
  let fraction=1;
  for(const p of pairs){
   const closing=-relative(p);
   if(closing>p.slack+1e-8)fraction=Math.min(fraction,p.slack/closing);
  }
  if(fraction<1)for(const d of travel.values()){d.x*=fraction;d.y*=fraction;}
  return true;
 }
 // If fixed obstacles balance contact forces, the expanding island can
 // remain stationary despite a clear escape route for its painted disk.
 // Sample deterministic straight rays to a free *full reservation*.
 // Reject rays crossing any occupied disk. Keep fixed pins fixed, count
 // the search against the same budget, and use normal bounded integration
 // and occupied-contact projection to follow the selected direction.
 function findEscape(){
  for(const id of preferred){
   const b=bodies[order.get(id)],paint=occupiedPose(b);
   if(b.fixed||!paint||attempted.has(id)||!contacts.some(c=>(c.a===b&&c.b.fixed)||(c.b===b&&c.a.fixed)))continue;
   attempted.add(id);
   let best=null;
   for(let i=0;i<32;i++){
    const angle=i*Math.PI/16,u={x:Math.cos(angle),y:Math.sin(angle)},intervals=[],paintIntervals=[];
    for(const other of bodies){
     if(other===b||!constrained(b.id,other.id))continue;
     if(++checks>settings.maxChecks){status='budget-exhausted';conflicts=[{ids:[],kind:'escape-contact-budget'}];return null;}
     const full=blocked(b,u,b.radius,other,gap+2);
     if(full)intervals.push(full);
     const o=occupiedPose(other);
     if(o){const hit=blocked(paint,u,paint.radius,o,.001);if(hit)paintIntervals.push(hit);}
    }
    const distance=firstFree(intervals,0);
    if(!Number.isFinite(distance)||distance<=EPS||paintIntervals.some(([lo,hi])=>lo<distance&&hi>0))continue;
    if(!best||distance<best.distance-EPS)best={id,x:b.x+u.x*distance,y:b.y+u.y*distance,distance};
   }
   if(best)return best;
  }
  return null;
 }
 function step(dt){
  if(status!=='running')return status;
  if(!finite(dt)||Math.abs(dt-H)>1e-9)throw new Error('Expected fixed 1/60 second island step');
  ticks++;
  stalled=contacts.length&&maxSpeed<=.05?stalled+1:0;
  if(!escape&&stalled>=12){
   escape=findEscape();
   if(status!=='running')return status;
  }
  const forces=new Map();
  function offer(b,x,y){
   if(b.fixed)return;
   const f=forces.get(b.id)??{x:0,y:0};f.x+=x;f.y+=y;forces.set(b.id,f);
  }
  const mobility=b=>b.fixed?0:preferred.has(b.id) ? .15 : 1;
  for(const c of contacts){
   const wa=mobility(c.a),wb=mobility(c.b),total=wa+wb;
   // Small separation cushion lets the damped velocity carry the body
   // through the clearance boundary instead of approaching asymptotically.
   const force=settings.stiffness*(c.depth+.5);
   offer(c.a,-c.nx*force*wa/total,-c.ny*force*wa/total);
   offer(c.b,c.nx*force*wb/total,c.ny*force*wb/total);
  }
  const travel=new Map();
  for(const b of bodies){
   if(b.fixed||!active.has(b.id))continue;
   const f=forces.get(b.id)??{x:0,y:0};
   let a=limited(f.x-settings.damping*b.vx,f.y-settings.damping*b.vy,settings.maxAcceleration);
   if(escape?.id===b.id){
    const dx=escape.x-b.x,dy=escape.y-b.y,distance=Math.hypot(dx,dy);
    if(distance<=.05&&Math.hypot(b.vx,b.vy)<=.5)escape=null;
    else {
     const desired=limited(dx*8,dy*8,settings.maxSpeed);
     a=limited((desired.x-b.vx)/H,(desired.y-b.vy)/H,settings.maxAcceleration);
    }
   }
   const v=limited(b.vx+a.x*H,b.vy+a.y*H,settings.maxSpeed);
   travel.set(b.id,{x:v.x*H,y:v.y*H});
  }
  if(!guardTravel(travel))return status;
  for(const [id,d] of travel){
   const b=bodies[order.get(id)];
   b.vx=d.x/H;b.vy=d.y/H;b.x+=d.x;b.y+=d.y;
   if(d.x||d.y)active.add(id);
  }
  maxSpeed=speed();classify();
  if(status!=='running')return status;
  stable=!contacts.length&&maxSpeed<=.05?stable+1:0;
  if(stable>=settings.stableSteps){
   classify(true);
   if(status!=='running')return status;
   if(contacts.length){stable=0;return status;}
   for(const b of bodies){b.vx=0;b.vy=0;}
   maxSpeed=0;status='settled';
  }else if(ticks>=settings.maxSteps){
   status='budget-exhausted';conflicts=contacts.map(c=>conflict(c,'unresolved-clearance'));
   conflicts.push({ids:[],kind:'step-budget'});
  }
  return status;
 }
 function snapshot(){
  return {status,ticks,contactChecks:checks,occupiedIndexedEntries,wokenBodies:active.size,maxSpeed,
   maxResidual:contacts.reduce((max,c)=>Math.max(max,c.depth),0),
   conflicts:conflicts.map(c=>({...c,ids:[...c.ids]})),bodies:bodies.map(b=>({...b}))};
 }
 return {get status(){return status;},step,snapshot};
}
