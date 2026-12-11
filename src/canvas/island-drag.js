import {placementFor} from './manual-layout.js';
import {buildIslandRegistry,translateIslandScene} from './island-registry.js';
import {auditIslandLayout} from './island-placement.js';
import {withGeometry,translate} from './disclosure-geometry.js';
import {createIslandDynamics} from './island-dynamics.js';
import {BoundedMotionClock} from './bounded-motion-clock.js';

const GAP=16;

/** Direct manipulation owns the dragged marker/family. The contact solver
 * moves only affected neighboring islands using the shared bounded clock.
 * All geometry is transient until an independently audited drop commits.
 */
export class IslandDrag {
 constructor(scene,org,id,single=false){
  this.original=scene;this.org=org;this.id=id;
  const registry=buildIslandRegistry(scene);
  const owner=registry.ownerByNode.get(id),body=registry.bodies.find(b=>b.id===owner);
  if(!body)throw new Error('Unknown drag node');
  this.home=registry.bodies.find(b=>b.id===org.get(id).parentId);
  this.isLeaf=org.childrenOf(id).length===0&&org.get(id).parentId!==null;
  this.ids=new Set(!single&&id===owner&&!this.isLeaf?body.memberIds:[id]);
  this.scene=withGeometry(scene,scene.nodes.map(n=>({...n})));
  this.clock=new BoundedMotionClock();this.dx=0;this.dy=0;this.solver=null;
 }
 // Reuse the original home radius, translated with its current anchor.
 // A leaf outside the home becomes a separate kinematic micro-island.
 position(scene,dx,dy){
  const home=this.home,homeId=home?.id;
  const startHome=this.original.byId.get(homeId),currentHome=scene.byId.get(homeId);
  return withGeometry(scene,scene.nodes.map(n=>{
   const copy={...n};
   if(this.ids.has(n.id)){
    const start=this.original.byId.get(n.id);
    translate(copy,start.x+dx-n.x,start.y+dy-n.y);
   }
   if(n.id===this.id){
    copy.pinned=true;copy.worldPinned=true;
    if(this.isLeaf){
     const x=home&&home.x+currentHome.x-startHome.x,y=home&&home.y+currentHome.y-startHome.y;
     const radius=copy.footprintRadius??copy.radius;
     if(!home||Math.hypot(copy.x-x,copy.y-y)+radius>home.radius+1e-6)copy.detached=true;
     else delete copy.detached;
    }
   }
   return copy;
  }));
 }
 preview(dx,dy){
  if(!Number.isFinite(dx)||!Number.isFinite(dy))return;
  if(this.solver&&dx===this.dx&&dy===this.dy)return;
  const velocities=new Map((this.solver?.snapshot().bodies??[]).map(b=>[b.id,b]));
  this.dx=dx;this.dy=dy;
  this.scene=this.position(this.scene,dx,dy);
  this.seedScene=this.scene;this.registry=buildIslandRegistry(this.seedScene);
  const owner=this.registry.ownerByNode.get(this.id);
  const inputs=this.registry.bodies.map(b=>({
   ...b,occupied:b,vx:velocities.get(b.id)?.vx??0,vy:velocities.get(b.id)?.vy??0
  }));
  this.solver=createIslandDynamics(inputs,{seedIds:[owner],gap:GAP});
 }
 applySnapshot(){
  const initial=new Map(this.registry.bodies.map(b=>[b.id,b]));
  const displacements=new Map(this.solver.snapshot().bodies.map(b=>{
   const seed=initial.get(b.id);return [b.id,{x:b.x-seed.x,y:b.y-seed.y}];
  }));
  this.scene=translateIslandScene(this.seedScene,this.registry,displacements);
 }
 advance(now){
  if(this.solver?.status!=='running')return false;
  const result=this.clock.advance(now,dt=>this.solver.step(dt),()=>this.solver.status==='running');
  if(result.steps)this.applySnapshot();
  return this.solver.status==='running';
 }
 resetClock(){this.clock.reset();}
 cancel(){
  this.clock.reset();this.solver=null;this.dx=0;this.dy=0;
  this.scene=withGeometry(this.original,this.original.nodes.map(n=>({...n})));
 }
 finish(){
  // Compute a bounded release correction from the last painted geometry;
  // the host animates it rather than replacing that displayed scene.
  const painted=this.scene;
  if(this.solver?.status==='running'){
   for(let i=0;i<120&&this.solver.status==='running';i++)this.solver.step(1/60);
   this.applySnapshot();
  }
  const solved=this.scene;this.scene=painted;
  const offsets=[{x:0,y:0}];
  for(const distance of [16,32,64,96,144])for(let i=0;i<8;i++){
   const a=i*Math.PI/4;offsets.push({x:distance*Math.cos(a),y:distance*Math.sin(a)});
  }
  for(const offset of offsets){
   const endpoint=offset.x||offset.y?this.position(solved,this.dx+offset.x,this.dy+offset.y):solved;
   if(auditIslandLayout(endpoint,buildIslandRegistry(endpoint).bodies).length)continue;
   const placements=endpoint.nodes.filter(n=>this.ids.has(n.id)&&n.pinned).map(n=>({
    ...placementFor(endpoint,this.org,n),
    world:{x:n.x,y:n.y},...(n.detached?{detached:true}:{})
   }));
   return {scene:endpoint,placements,accepted:true};
  }
  return {scene:this.original,placements:[],accepted:false};
 }
}

/** World pins are an explicit candidate-layout policy, not a change to
 * the legacy parent-relative production projection. */
export function applyIslandPins(scene,preferences){
 const nodes=scene.nodes.map(n=>{
  const pin=preferences.get(n.id,n.parentId??null);
  if(!pin?.world)return n;
  const copy={...n,pinned:true,worldPinned:true};
  translate(copy,pin.world.x-copy.x,pin.world.y-copy.y);
  if(pin.detached)copy.detached=true;
  return copy;
 });
 return withGeometry(scene,nodes);
}
