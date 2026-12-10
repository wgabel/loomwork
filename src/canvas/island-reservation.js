/** Conservative circular reservation of already-positioned local members.
 * A footprintRadius supplied by presentation may include a label or other
 * visible geometry. This module owns geometry only, not membership policy,
 * hierarchy, physics or painting.
 */
function footprint(n){
 const r=n?.footprintRadius??n?.radius;
 if(!n||!Number.isFinite(n.x)||!Number.isFinite(n.y)||!Number.isFinite(n.radius)||n.radius<0||!Number.isFinite(r)||r<n.radius)throw new Error('Invalid island member geometry');
 return r;
}
export function enclosingDisk(parent,children,padding=0){
 if(!Number.isFinite(padding)||padding<0)throw new Error('Invalid island padding');
 const members=[parent,...children];
 const radii=members.map(footprint);
 const mean=members.reduce((p,n)=>({x:p.x+n.x/members.length,y:p.y+n.y/members.length}),{x:0,y:0});
 const disk=center=>({x:center.x,y:center.y,radius:members.reduce((r,n,i)=>Math.max(r,Math.hypot(n.x-center.x,n.y-center.y)+radii[i]),0)+padding});
 const a=disk(parent),b=disk(mean);
 return a.radius<=b.radius?a:b;
}

/** Explicit detached spatial membership is supplied by the caller.
 * A pin is not automatically detached merely because it is pinned.
 * This local reservation does not mutate positions or logical parent IDs.
 * Global ownership across nested islands belongs to the later registry.
 */
export function reserveSiblingIsland(parent,children,{padding=0,detachedIds=[]}={}){
 const members=[parent,...children],ids=new Set(members.map(n=>n.id));
 if(ids.size!==members.length||members.some(n=>typeof n.id!=='string'||!n.id))throw new Error('Invalid island member identity');
 const detachedSet=new Set(detachedIds),childById=new Map(children.map(n=>[n.id,n]));
 for(const id of detachedSet)if(!childById.get(id)?.pinned)throw new Error('Detached island must be a pinned child');
 const attached=children.filter(n=>!detachedSet.has(n.id));
 const home={id:parent.id,...enclosingDisk(parent,attached,padding),memberIds:[parent.id,...attached.map(n=>n.id)]};
 const detached=children.filter(n=>detachedSet.has(n.id)).map(n=>({id:n.id,...enclosingDisk(n,[],padding),memberIds:[n.id],fixed:true}));
 return {home,detached};
}
