import {buildIslandRegistry} from '../canvas/island-registry.js';

/** Debug-only outline of occupied island disks from the displayed frame.
 * Preallocated mode additionally shows its hidden structural reservations.
 * No layout mutation, picking, animation scheduler or production rendering.
 */
export function drawIslandOverlay(canvas,scene,camera,theme,{plan=null,selectedId=null}={}){
 const nodes=scene.nodes.filter(n=>(n.opacity??1)>0),order=new Map(nodes.map((n,i)=>[n.id,i]));
 const edges=scene.edges.filter(e=>order.has(e.from.id)&&order.has(e.to.id)&&order.get(e.from.id)<order.get(e.to.id));
 const {bodies,ownerByNode}=buildIslandRegistry({nodes,edges});
 const ctx=canvas.getContext('2d'),dpr=Math.max(1,Math.min(2,devicePixelRatio)),scale=camera.scale;
 const bounds=camera.bounds(canvas.clientWidth,canvas.clientHeight),selected=ownerByNode.get(selectedId);
 ctx.save();ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*camera.x,dpr*camera.y);
 function paint(items,planned){
  ctx.setLineDash(planned?[6/scale,5/scale]:[]);
  for(const b of items){
   if(b.x+b.radius<bounds.minX||b.x-b.radius>bounds.maxX||b.y+b.radius<bounds.minY||b.y-b.radius>bounds.maxY)continue;
   ctx.strokeStyle=b.id===selected?theme.selection:theme.edge;
   ctx.globalAlpha=planned?.75:1;
   ctx.lineWidth=(b.id===selected?2:1.5)/scale;
   ctx.beginPath();ctx.arc(b.x,b.y,b.radius,0,2*Math.PI);ctx.stroke();
  }
 }
 if(plan)paint(plan.bodies,true);
 paint(bodies,false);ctx.restore();
}
