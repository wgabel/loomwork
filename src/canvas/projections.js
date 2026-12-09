import {buildScene} from './layout.js';
import {buildClusterScene} from './cluster-layout.js';
import {applyManualLayout} from './manual-layout.js';
import {organizationColors} from '../presentation/entity-colors.js';
import {projectRelationships} from './relationships.js';
import {nodeContextCounts} from '../application/atlas-query.js';

/** A projection maps shared entity IDs to geometry. No domain mutation. */
export function folderProjection(workspace,{rowHeight=36}={}) {
  const org=workspace.organization,nodes=[],edges=[],byId=new Map();
  const colors=organizationColors(org);
  const stack=workspace.visibleRoots.map(id=>({id,depth:0,parentId:null})).reverse();
  while(stack.length){
    const {id,depth,parentId}=stack.pop(),node=org.get(id);
    const item={id,kind:'node',name:node.name,depth,root:node.parentId===null,secondaryRoot:node.parentId===null&&id!==org.rootId,x:24+Math.min(depth,12)*28,y:24+nodes.length*rowHeight,radius:8,color:colors.get(id),childCount:org.childrenOf(id).length,collapsed:workspace.isCollapsed(id)};
    nodes.push(item);byId.set(id,item);
    if(parentId!==null)edges.push(edge(byId.get(parentId),item));
    const children=workspace.visibleChildren(id);
    for(let i=children.length-1;i>=0;i--)stack.push({id:children[i],depth:depth+1,parentId:id});
  }
  return {nodes,edges,byId,relationships:projectRelationships(org,byId),bounds:{minX:0,minY:0,maxX:570,maxY:nodes.length*rowHeight+12},table:1};
}
function edge(from,to) {return {from,to,minX:Math.min(from.x,to.x),minY:Math.min(from.y,to.y),maxX:Math.max(from.x,to.x),maxY:Math.max(from.y,to.y)};}
const registry=Object.freeze({radial:buildScene,cluster:buildClusterScene,folder:folderProjection});
export const isSpatialProjection=view=>view==='radial'||view==='cluster';
export function project(workspace,view,options={}) {
  if(!Object.hasOwn(registry,view)) throw new Error('Unknown projection: '+view);
  const scene=registry[view](workspace,options);
  if(isSpatialProjection(view))applyManualLayout(scene,workspace,workspace.layoutFor(view));
  const org=workspace.organization;
  for(const node of scene.nodes){
    const related=nodeContextCounts(org,node.id);
    if(related.projects||related.history)node.contextCounts=related;
    const count=org.work.openCount(node.id);if(count)node.openWork=count;
    const parent=org.get(org.get(node.id)?.parentId);if(parent)node.parentName=parent.name;
  }
  return scene;
}
const lerp=(a,b,t)=>a+(b-a)*t;
export const ease=t=>t*t*(3-2*t);
/** Both endpoints represent the same visible entity set. Interpolation retains identity. */
export function interpolateScene(from,to,t) {
  if(t<=0)return from;if(t>=1)return to;
  const nodes=to.nodes.map(n=>{
    const a=from.byId.get(n.id)??n;
    return {...n,x:lerp(a.x,n.x,t),y:lerp(a.y,n.y,t),radius:lerp(a.radius,n.radius,t)};
  });
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const edges=to.edges.map(e=>edge(byId.get(e.from.id),byId.get(e.to.id)));
  const bounds={};
  for(const key of ['minX','minY','maxX','maxY']) bounds[key]=lerp(from.bounds[key],to.bounds[key],t);
  return {nodes,edges,byId,bounds,table:lerp(from.table??0,to.table??0,t)};
}
