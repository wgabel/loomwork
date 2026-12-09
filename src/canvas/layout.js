import {projectRelationships} from './relationships.js';
const TAU = Math.PI * 2;
import {organizationColors} from '../presentation/entity-colors.js';
const radii=Object.freeze([32,22,13,6]);
export const radiusOf=(org,node)=>node.parentId===null&&org.rootOf(node.id)!==org.rootId?24:radii[Math.min(3,org.depthOf(node.id))];
const ringGap = 130;
export function structureMarker(workspace,node,color,x,y){
  const org=workspace.organization;
  return {id:node.id,kind:'node',name:node.name,x,y,radius:radiusOf(org,node),depth:org.depthOf(node.id),root:node.parentId===null,secondaryRoot:node.parentId===null&&node.id!==org.rootId,color,childCount:org.childrenOf(node.id).length,collapsed:workspace.isCollapsed(node.id)};
}

/** Deterministic scene from a visible containment tree. Scene geometry is independent of the camera. */
function buildCluster(workspace,rootId) {
  const org = workspace.organization;
  const levels = [],colors=organizationColors(org);
  // Iterative measurement and placement support arbitrary depth without
  // a JavaScript call-stack limit. Preserve sibling order and sector weights.
  const entries=[],stack=[{id:rootId,depth:0,parent:null}];
  while(stack.length){
    const {id,depth,parent}=stack.pop(),node=org.get(id);
    const entry={node,depth,color:colors.get(id),children:[],weight:0};
    entries.push(entry);if(parent)parent.children.push(entry);
    const children=workspace.visibleChildren(id);
    for(let i=children.length-1;i>=0;i--)stack.push({id:children[i],depth:depth+1,parent:entry});
  }
  for(let i=entries.length-1;i>=0;i--){
    const entry=entries[i];entry.weight=entry.children.length?entry.children.reduce((sum,c)=>sum+c.weight,0):1;
  }
  const assign=[{entry:entries[0],start:-Math.PI,span:TAU,parentId:null}];
  while(assign.length){
    const {entry,start,span,parentId}=assign.pop(),angle=start+span/2;
    (levels[entry.depth]??=[]).push({entry,angle,parentId});
    let cursor=start;
    const children=[];
    for(const child of entry.children){
      const childSpan=span*child.weight/entry.weight;
      children.push({entry:child,start:cursor,span:childSpan,parentId:entry.node.id});cursor+=childSpan;
    }
    for(let i=children.length-1;i>=0;i--)assign.push(children[i]);
  }
  const nodes = [], edges = [], byId = new Map();
  let radius = 0;
  for (let depth=0; depth<levels.length; depth++) {
    const level = levels[depth];
    if (depth>0) {
      let required = radius+ringGap;
      if (level.length>1) {
        for (let i=0;i<level.length;i++) {
          const a=level[i], b=level[(i+1)%level.length];
          const gap = (b.angle-a.angle+TAU)%TAU;
          const spacing = radiusOf(org,a.entry.node)+radiusOf(org,b.entry.node)+12;
          required = Math.max(required,spacing/(2*Math.sin(Math.max(1e-9,Math.min(gap,TAU-gap))/2)));
        }
      }
      radius=required;
    }
    for (const {entry,angle,parentId} of level) {
      const {node,color} = entry;
      const item = structureMarker(workspace,node,color,Math.cos(angle)*radius,Math.sin(angle)*radius);
      nodes.push(item); byId.set(item.id,item);
      if (parentId!==null) {
        const parent=byId.get(parentId);
        edges.push({from:parent,to:item,minX:Math.min(parent.x,item.x),minY:Math.min(parent.y,item.y),maxX:Math.max(parent.x,item.x),maxY:Math.max(parent.y,item.y)});
      }
    }
  }
  const bounds = {minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for (const n of nodes) {
    bounds.minX=Math.min(bounds.minX,n.x-n.radius);
    bounds.minY=Math.min(bounds.minY,n.y-n.radius);
    bounds.maxX=Math.max(bounds.maxX,n.x+n.radius);
    bounds.maxY=Math.max(bounds.maxY,n.y+n.radius);
  }
  return {nodes,edges,byId,bounds};
}

/** Deterministic forest layout. Primary stays at origin; other root clusters occupy a separate band. */
export function buildScene(workspace){
  const [first,...rest]=workspace.visibleRoots,base=buildCluster(workspace,first);
  if(!rest.length)return {...base,relationships:projectRelationships(workspace.organization,base.byId)};
  const clusters=rest.map(id=>buildCluster(workspace,id));
  const gap=180,totalHeight=clusters.reduce((sum,c)=>sum+c.bounds.maxY-c.bounds.minY,0)+gap*(clusters.length-1);
  let y=-totalHeight/2;
  for(const cluster of clusters){
    const dx=base.bounds.maxX+gap-cluster.bounds.minX,dy=y-cluster.bounds.minY;
    for(const n of cluster.nodes){n.x+=dx;n.y+=dy;base.nodes.push(n);base.byId.set(n.id,n);}
    for(const e of cluster.edges){
      e.minX+=dx;e.maxX+=dx;e.minY+=dy;e.maxY+=dy;base.edges.push(e);
    }
    y+=cluster.bounds.maxY-cluster.bounds.minY+gap;
  }
  for(const n of base.nodes){
    base.bounds.minX=Math.min(base.bounds.minX,n.x-n.radius);base.bounds.maxX=Math.max(base.bounds.maxX,n.x+n.radius);
    base.bounds.minY=Math.min(base.bounds.minY,n.y-n.radius);base.bounds.maxY=Math.max(base.bounds.maxY,n.y+n.radius);
  }
  return {...base,relationships:projectRelationships(workspace.organization,base.byId)};
}
