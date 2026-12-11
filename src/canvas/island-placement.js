import {buildIslandRegistry,translateIslandScene} from './island-registry.js';
import {placeChildren,withGeometry,translate,blocked,firstFree,collision,pointBounds} from './disclosure-geometry.js';
import {SpatialIndex} from './spatial.js';
import {preferredChildSlots} from './child-slots.js';

const footprint=n=>({...n,radius:n.footprintRadius??n.radius});
const TAU=2*Math.PI;

/** Independently audit every island pair, including logical ancestors,
 * and every visible marker pair. An island contains every member's
 * footprint, so pairwise disjoint reservations also exclude foreign markers.
 * Return explicit conflicts on budget exhaustion, never a partial certificate.
 */
export function auditIslandLayout(scene,bodies,gap=16,maxChecks=2000000){
 let checks=0;const conflicts=[];
 for(const [items,kind] of [[bodies,'island-overlap'],[scene.nodes.map(footprint),'marker-overlap']]){
  const index=new SpatialIndex(items),order=new Map(items.map((n,i)=>[n.id,i]));
  for(const a of items){
   for(const b of index.query(pointBounds(a),a.radius+index.maxRadius+gap)){
    if(order.get(a.id)>=order.get(b.id))continue;
    if(++checks>maxChecks)return [{ids:[],kind:'endpoint-audit-budget'}];
    if(collision(a,b,gap))conflicts.push({ids:[a.id,b.id],kind});
   }
  }
 }
 return conflicts;
}

/** Compact high-fanout families on a square lattice, rather than a single
 * enormous ring. Only used for a cold radial layout with no pinned leaves.
 * The actual family is still one rigid reservation. */
function compactLeaves(parent,children,gap){
 const spacing=2*children.reduce((max,n)=>Math.max(max,n.radius),parent.radius)+gap;
 let i=0;
 const result=[];
 for(let ring=1;i<children.length;ring++){
  for(let y=-ring;y<=ring&&i<children.length;y++){
   for(let x=-ring;x<=ring&&i<children.length;x++){
    if(Math.max(Math.abs(x),Math.abs(y))!==ring)continue;
    const n={...children[i++]};translate(n,parent.x+x*spacing-n.x,parent.y+y*spacing-n.y);
    if(n.anchorX!==undefined)n.anchorX=n.x;
    if(n.anchorY!==undefined)n.anchorY=n.y;
    result.push(n);
   }
  }
 }
 return result;
}

/** Keep sibling branch connections between their owner's leaf markers.
 * Start with the shared radial rank, then choose the nearest angular
 * slot with clearance from both the leaf rays and previously placed
 * sibling reservations. No manual pin is moved. This runs at cold/reset
 * placement only; arbitrary manual arrangements can still obscure edges.
 */
function clearBranchSlots(context,ancestor,children,anchor,leaves,gap,mode){
 const slots=preferredChildSlots({parent:context,ancestor,children,gap,mode});
 if(mode!=='radial'||!leaves.length)return slots;
 const placed=children.filter(n=>n.fixed),result=[];
 const steps=ancestor?8:32;
 const offsets=[0];
 for(let i=1;i<=steps;i++)offsets.push(i*TAU/64,-i*TAU/64);
 for(let i=0;i<slots.length;i++){
  const slot=slots[i],body=children[i];
  if(body.fixed){result.push(slot);continue;}
  let best=slot,bestScore=-Infinity;
  for(const angle of offsets){
   const cos=Math.cos(angle),sin=Math.sin(angle),x=slot.x-context.x,y=slot.y-context.y;
   const candidate={...slot,x:context.x+x*cos-y*sin,y:context.y+x*sin+y*cos,radius:body.radius};
   if(placed.some(p=>collision(candidate,p,gap)))continue;
   const dx=candidate.x-anchor.x,dy=candidate.y-anchor.y,l=dx*dx+dy*dy;
   let score=Infinity;
   for(const leaf of leaves){
    const t=l?Math.max(0,Math.min(1,((leaf.x-anchor.x)*dx+(leaf.y-anchor.y)*dy)/l)):0;
    score=Math.min(score,Math.hypot(anchor.x+t*dx-leaf.x,anchor.y+t*dy-leaf.y)-leaf.radius);
   }
   if(score>bestScore+1e-6){best=candidate;bestScore=score;}
   if(score>=gap/2)break;
  }
  result.push(best);placed.push({...best,radius:body.radius});
 }
 return result;
}

/** Cold/reset placement, not a per-frame operation. Pack only true leaves
 * around their own anchor; measure all bodies before placing separate
 * branch islands. Keep existing island centers when clear and choose a
 * deterministic nearest free translation on sampled rays otherwise.
 * Pins are placed first and cannot be displaced.
 */
export function packIslandScene(input,{mode='radial',gap=16,padding=0,detachedIds=[],maxChecks=2000000,branchSlots=false}={}){
 if(!['radial','horizontal','vertical'].includes(mode)||!Number.isFinite(gap)||gap<0||!Number.isSafeInteger(maxChecks)||maxChecks<1)throw new Error('Invalid island placement options');
 const initial=buildIslandRegistry(input,{padding,detachedIds}),nodes=new Map(input.nodes.map(n=>[n.id,{...n}]));
 for(const body of initial.bodies){
  const parent=footprint(nodes.get(body.id)),children=body.memberIds.slice(1).map(id=>footprint(nodes.get(id)));
  const ancestor=body.parentBodyId===null?undefined:nodes.get(body.parentBodyId);
  const local=mode==='radial'&&children.length>32&&!children.some(n=>n.pinned)
   ?compactLeaves(parent,children,gap)
   :placeChildren(parent,ancestor,children,parent,[parent],gap,mode).nodes;
  for(const n of local)nodes.set(n.id,{...n,radius:input.byId.get(n.id).radius});
 }
 const packed=withGeometry(input,input.nodes.map(n=>nodes.get(n.id)));
 const registry=buildIslandRegistry(packed,{padding,detachedIds}),placed=new SpatialIndex([]),settled=new Map(),deltas=new Map(),conflicts=[];
 let checks=0;
 const spend=()=>++checks<=maxChecks;
 const fail=kind=>({status:'blocked',scene:null,conflicts:[...conflicts,{ids:[],kind}],checks});
 const ordered=[...registry.bodies.filter(b=>b.fixed),...registry.bodies.filter(b=>!b.fixed)];
 const children=new Map(),slots=new Map();
 if(branchSlots)for(const b of registry.bodies){
  if(b.parentBodyId===null)continue;
  if(!children.has(b.parentBodyId))children.set(b.parentBodyId,[]);
  children.get(b.parentBodyId).push(b);
 }
 for(const original of ordered){
  let body=original;
  const context=settled.get(body.parentBodyId);
  if(branchSlots&&!body.fixed&&context){
   if(!slots.has(context.id)){
    const ancestor=settled.get(context.parentBodyId);
    const d=deltas.get(context.id),members=context.memberIds.map(id=>{
     const n=footprint(packed.byId.get(id));return {...n,x:n.x+d.x,y:n.y+d.y};
    });
    slots.set(context.id,new Map(clearBranchSlots(context,ancestor,children.get(context.id),members[0],members.slice(1),gap,mode).map(n=>[n.id,n])));
   }
   const slot=slots.get(context.id).get(body.id);
   body={...body,x:slot.x,y:slot.y};
  }
  let overlaps=false;
  for(const other of placed.query(pointBounds(body),body.radius+placed.maxRadius+gap)){
   if(!spend())return fail('placement-budget');
   if(collision(body,other,gap)){
    overlaps=true;
    if(body.fixed)conflicts.push({ids:[body.id,other.id],kind:'fixed-overlap'});
   }
  }
  if(body.fixed&&overlaps)return {status:'blocked',scene:null,conflicts,checks};
  let dx=0,dy=0;
  if(overlaps){
   const context=settled.get(body.parentBodyId);
   const angle=context?Math.atan2(body.y-context.y,body.x-context.x):0;
   let best=Infinity;
   for(let i=0;i<16;i++){
    const a=angle+i*TAU/16,u={x:Math.cos(a),y:Math.sin(a)},intervals=[];
    for(const other of settled.values()){
     if(!spend())return fail('placement-budget');
     const interval=blocked(body,u,body.radius,other,gap);
     if(interval)intervals.push(interval);
    }
    const distance=firstFree(intervals,0);
    if(distance<best-1e-6){best=distance;dx=u.x*distance;dy=u.y*distance;}
   }
   if(!Number.isFinite(best))return fail('placement-blocked');
  }
  const pose={...body,x:body.x+dx,y:body.y+dy};
  placed.add(pose);settled.set(body.id,pose);deltas.set(body.id,{x:pose.x-original.x,y:pose.y-original.y});
 }
 const scene=translateIslandScene(packed,registry,deltas);
 const violations=auditIslandLayout(scene,[...settled.values()],gap,maxChecks);
 return {status:violations.length?'blocked':'settled',scene:violations.length?null:scene,conflicts:violations,checks};
}


/** Measure the complete known hierarchy once, before visibility changes.
 * A reservation covers its owner and true leaves, never a descendant
 * branch island. Hidden branches keep separate, disjoint reserved slots.
 * The plan is read-only layout data, not a second model or visible scene.
 * Callers must rebuild it on hierarchy, footprint, pin or layout changes.
 */
export function createStructuralIslandPlan(fullScene,options={}){
 const counts=new Map();
 for(const e of fullScene.edges)counts.set(e.from.id,(counts.get(e.from.id)??0)+1);
 const missing=fullScene.nodes.filter(n=>n.childCount!==undefined&&n.childCount!==(counts.get(n.id)??0));
 if(missing.length)return {status:'blocked',scene:null,plan:null,conflicts:missing.map(n=>({ids:[n.id],kind:'incomplete-structure'})),checks:0};
 const packed=packIslandScene(fullScene,{...options,branchSlots:true});
 if(!packed.scene)return {...packed,plan:null};
 const {gap=16,padding=0,detachedIds=[]}=options;
 const registry=buildIslandRegistry(packed.scene,{padding,detachedIds});
 const conflicts=auditIslandLayout(packed.scene,registry.bodies,gap,options.maxChecks??2000000);
 if(conflicts.length)return {...packed,status:'blocked',scene:null,plan:null,conflicts};
 return {...packed,plan:{scene:packed.scene,bodies:registry.bodies,gap,padding}};
}

/** Visibility is a projection of the complete plan. Hidden nodes and edges
 * never reach rendering, picking or visible counts. All structural disks
 * remain available for clearance/reveal checks without inflating markers.
 */
export function projectStructuralIslandPlan(plan,target){
 if(!plan?.scene||!Array.isArray(plan.bodies))throw new Error('Invalid structural island plan');
 const full=plan.scene,parents=new Map(full.edges.map(e=>[e.to.id,e.from.id]));
 const targetParents=new Map(target.edges.map(e=>[e.to.id,e.from.id]));
 const nodes=target.nodes.map(n=>{
  const slot=full.byId.get(n.id);
  if(!slot||parents.get(n.id)!==targetParents.get(n.id)||slot.radius!==n.radius||slot.childCount!==n.childCount||
     (slot.footprintRadius??slot.radius)!==(n.footprintRadius??n.radius)||Boolean(slot.pinned)!==Boolean(n.pinned))
   throw new Error('Structural island plan no longer matches '+n.id);
  const copy={...n,x:slot.x,y:slot.y};
  for(const key of ['anchorX','anchorY'])if(slot[key]!==undefined)copy[key]=slot[key];
  return copy;
 });
 return withGeometry({...target,structuralPlan:plan},nodes);
}
