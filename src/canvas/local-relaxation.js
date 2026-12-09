import {SpatialIndex} from './spatial.js';
import {EPS,pointBounds,translate,rigidGroups,placeChildren,withGeometry} from './disclosure-geometry.js';

const H=1/60;
const defaults={omega:14,maxSpeed:120,maxAcceleration:2400,stableSteps:12,maxSteps:120,maxChecks:500000};
const tolerance=.1,sleepSpeed=1,sleepMove=.02;
function limited(x,y,limit){
 const length=Math.hypot(x,y);
 return length>limit?{x:x*limit/length,y:y*limit/length}:{x,y};
}
function options(config){
 const result={...defaults,...config};
 for(const k of Object.keys(defaults)){
  const v=result[k];
  if(!Number.isFinite(v)||v<=0||(['stableSteps','maxSteps','maxChecks'].includes(k)&&!Number.isSafeInteger(v)))throw new Error('Invalid relaxation '+k);
 }
 // Semi-implicit integration with explicit damping. Do not accept an
 // arbitrarily stiff controller at the fixed 60 Hz simulation rate.
 if(result.omega*H>.5)throw new Error('Relaxation omega exceeds fixed-step stability range');
 return result;
}

/** Logical reveal slots, not displayed coordinates. The renderer must
 * introduce entering markers from their contextual anchors separately.
 * Ancestors and all new sibling ranks are fixed in this first experiment.
 */
function prepare(previous,target,mode,gap){
 const parents=new Map(target.edges.map(e=>[e.to.id,e.from.id])),current=new Map(),pending=new Map(),fresh=new Set(),path=new Set();
 for(const n of target.nodes){
  if(!Number.isFinite(n.x)||!Number.isFinite(n.y)||!Number.isFinite(n.radius)||n.radius<0)throw new Error('Invalid relaxation geometry');
  const old=previous.byId.get(n.id);
  if(old){
   if(!Number.isFinite(old.x)||!Number.isFinite(old.y))throw new Error('Invalid previous geometry');
   const copy={...n,x:old.x,y:old.y};
   if(old.anchorX!==undefined){copy.anchorX=old.anchorX;copy.anchorY=old.anchorY;}
   current.set(n.id,copy);
  }else{
   fresh.add(n.id);
   const p=parents.get(n.id);
   if(p===undefined)current.set(n.id,{...n});
   else{
    if(!pending.has(p))pending.set(p,[]);
    pending.get(p).push(n);
    for(let id=p;id!==undefined&&!path.has(id);id=parents.get(id))path.add(id);
   }
  }
 }
 const {groups,fixed}=rigidGroups(current,target.nodes,parents,new Set([...path,...fresh]));
 // Newly revealed ranks avoid fixed obstacles and preceding new ranks,
 // but do not avoid movable old branches: contact drives their response.
 for(const id of fresh){const n=current.get(id);if(n&&!fixed.includes(n))fixed.push(n);}
 for(const template of target.nodes){
  const children=pending.get(template.id);if(!children?.length)continue;
  const parent=current.get(template.id);
  if(!parent)throw new Error('Expected parent-before-child scene');
  const ancestor=current.get(parents.get(template.id));
  const result=placeChildren(parent,ancestor,children,template,fixed,gap,mode);
  for(const n of result.nodes){current.set(n.id,n);fixed.push(n);}
 }
 const nodes=target.nodes.map(n=>current.get(n.id));
 for(const group of new Set(groups.values()))Object.assign(group,{vx:0,vy:0,wave:Infinity});
 return {nodes,current,parents,groups,fresh};
}

/** Bounded headless contact relaxation for disclosure only. Existing
 * branches translate rigidly; new ranks are fixed preferred geometry.
 * No frame clock, rendering, global repulsion or persistence here.
 * Stationary index contains immutable seed points; once a group wakes,
 * ignore its seed entries and query only its current moving index.
 */
export function createRelaxation(previous,target,{mode='radial',gap=16,config={}}={}){
 if(!['radial','horizontal','vertical'].includes(mode))throw new Error('Unknown relaxation layout: '+mode);
 if(!Number.isFinite(gap)||gap<0)throw new Error('Invalid relaxation gap');
 const settings=options(config);
 const {nodes,current,parents,groups,fresh}=prepare(previous,target,mode,gap);
 const order=new Map(nodes.map((n,i)=>[n.id,i]));
 const stationary=new SpatialIndex(nodes.map(n=>({...n})));
 const active=new Set(),freshNodes=nodes.filter(n=>fresh.has(n.id));
 const movable=n=>{const g=groups.get(n.id);return g&&!g.fixed?g:null;};
 let status='running',ticks=0,stable=0,checks=0,maxSpeed=0,maxMovement=0,contacts=[],overBudget=false;
 function inspect(all=false){
  const movingNodes=[...active].flatMap(g=>g.nodes);
  const moving=new SpatialIndex(movingNodes);
  const sources=all?nodes:[...freshNodes,...movingNodes];
  const found=[],seen=new Set();let inspected=0;
  outer:for(const a of sources){
   const box=pointBounds(a),pad=a.radius+stationary.maxRadius+gap;
   const near=[...stationary.query(box,pad).filter(n=>!active.has(movable(n))),...moving.query(box,pad)];
   for(const candidate of near){
    if(a.id===candidate.id)continue;
    const b=current.get(candidate.id),ia=order.get(a.id),ib=order.get(b.id),lo=Math.min(ia,ib),hi=Math.max(ia,ib);
    const key=lo+':'+hi;if(seen.has(key))continue;seen.add(key);
    if(++inspected>settings.maxChecks){overBudget=true;break outer;}
    const left=nodes[lo],right=nodes[hi];
    const distance=Math.hypot(right.x-left.x,right.y-left.y),depth=left.radius+right.radius+gap-distance;
    if(depth>EPS)found.push({a:left,b:right,depth,distance});
   }
  }
  checks+=inspected;return found;
 }
 function hardConflicts(){return contacts.filter(c=>c.depth>tolerance);}
 function stop(next){status=next;}
 function classifyInitial(){
  contacts=inspect(true);
  if(overBudget){stop('budget-exhausted');return;}
  for(const c of hardConflicts()){
   const a=movable(c.a),b=movable(c.b);
   // Do not repair unrelated existing overlap or deform a rigid group.
   if((!fresh.has(c.a.id)&&!fresh.has(c.b.id))||a===b||(!a&&!b)){stop('blocked');return;}
   if(a){active.add(a);a.wave=0;}if(b){active.add(b);b.wave=0;}
  }
  if(!active.size)stop('settled');
 }
 classifyInitial();

 function normal(c){
  if(c.distance>EPS)return {x:(c.b.x-c.a.x)/c.distance,y:(c.b.y-c.a.y)/c.distance};
  // Coincident centers: outward from the new marker's parent when
  // possible, otherwise deterministic model-order +x. No random jitter.
  const entering=fresh.has(c.a.id)?c.a:fresh.has(c.b.id)?c.b:null;
  const parent=entering&&current.get(parents.get(entering.id));
  if(parent){
   const dx=entering.x-parent.x,dy=entering.y-parent.y,d=Math.hypot(dx,dy),sign=entering===c.a?1:-1;
   if(d>EPS)return {x:sign*dx/d,y:sign*dy/d};
  }
  return {x:1,y:0};
 }

 function step(dt){
  if(status!=='running')return status;
  if(!Number.isFinite(dt)||Math.abs(dt-H)>1e-9)throw new Error('Expected fixed 1/60 second relaxation step');
  ticks++;
  const corrections=new Map(),waking=new Map();
  function offer(g,x,y,depth,wave=0){
   if(!g)return;
   if(!active.has(g))waking.set(g,Math.min(waking.get(g)??Infinity,wave));
   // Largest penetration per group gives a deterministic bounded
   // correction; opposing contact errors are re-evaluated next tick.
   const old=corrections.get(g);
   if(!old||depth>old.depth)corrections.set(g,{x,y,depth});
  }
  for(const c of contacts){
   if(c.depth<=tolerance)continue;
   const a=movable(c.a),b=movable(c.b);
   if(a===b||(!a&&!b)){stop('blocked');return status;}
   const u=normal(c);
   // Contact waves travel away from the original reveal. Prefer moving
   // the downstream branch instead of pushing upstream into the reveal.
   // Equally ranked active groups share correction. Fixed obstacles
   // still correct the movable group, irrespective of its wake depth.
   if(a&&b&&a.wave!==b.wave){
    if(a.wave<b.wave)offer(b,u.x*c.depth,u.y*c.depth,c.depth,a.wave+1);
    else offer(a,-u.x*c.depth,-u.y*c.depth,c.depth,b.wave+1);
   }else{
    const portion=a&&b ? .5 : 1;
    offer(a,-u.x*c.depth*portion,-u.y*c.depth*portion,c.depth);
    offer(b,u.x*c.depth*portion,u.y*c.depth*portion,c.depth);
   }
  }
  for(const [g,wave] of waking){g.wave=wave;active.add(g);}
  maxSpeed=0;maxMovement=0;
  for(const g of active){
   const c=corrections.get(g)??{x:0,y:0};
   const acceleration=limited(settings.omega**2*c.x-2*settings.omega*g.vx,settings.omega**2*c.y-2*settings.omega*g.vy,settings.maxAcceleration);
   const v=limited(g.vx+acceleration.x*H,g.vy+acceleration.y*H,settings.maxSpeed);
   g.vx=v.x;g.vy=v.y;
   const dx=v.x*H,dy=v.y*H;
   maxSpeed=Math.max(maxSpeed,Math.hypot(v.x,v.y));maxMovement=Math.max(maxMovement,Math.hypot(dx,dy));
   for(const n of g.nodes)translate(n,dx,dy);
  }
  contacts=inspect();
  if(overBudget){stop('budget-exhausted');return status;}
  const unresolved=hardConflicts();
  if(!unresolved.length&&maxSpeed<=sleepSpeed&&maxMovement<=sleepMove&&!waking.size)stable++;
  else stable=0;
  if(stable>=settings.stableSteps){
   // A final complete indexed check certifies the endpoint, not merely
   // that the interacting groups have stopped moving.
   contacts=inspect(true);
   stop(overBudget?'budget-exhausted':hardConflicts().length?'blocked':'settled');
  }else if(ticks>=settings.maxSteps)stop('budget-exhausted');
  return status;
 }
 function metrics(){
  const conflicts=hardConflicts().map(c=>({ids:[c.a.id,c.b.id],kind:'unresolved-clearance',depth:c.depth}));
  if(overBudget)conflicts.push({ids:[],kind:'contact-budget'});
  return {ticks,wokenGroups:active.size,activeGroups:status==='running'?active.size:0,contactChecks:checks,
   maxResidual:contacts.reduce((max,c)=>Math.max(max,c.depth),0),maxSpeed,maxMovement,conflicts};
 }
 return {get status(){return status;},get metrics(){return metrics();},step,snapshot(){return {...withGeometry(target,nodes.map(n=>({...n}))),relaxation:{status,...metrics()}};}};
}
