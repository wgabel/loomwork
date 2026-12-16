import {buildScene} from './layout.js';
import {buildClusterScene} from './cluster-layout.js';
import {applyManualLayout} from './manual-layout.js';
import {organizationColors,layerColors} from '../presentation/entity-colors.js';
import {projectRelationships} from './relationships.js';
import {spatialTree,nodeContextCounts} from '../application/atlas-query.js';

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
  const org=workspace.organization;
  // The implicit overview root is not an explicit selection. Only include
  // links in the selected branch, before layout, physics and hit indexing.
  const owner=options.linkOwner===workspace.selectedId?workspace.selectedId:null;
  const tree=isSpatialProjection(view)&&owner!=null?spatialTree(org):null;
  const organization=tree?.organization??org;
  const layout=organization===org?workspace:{
    organization,visibleRoots:workspace.visibleRoots,layoutFor:v=>workspace.layoutFor(v),
    isCollapsed:id=>workspace.isCollapsed(id),
    visibleChildren:id=>workspace.visibleChildren(id,id===owner?organization:org)
  };
  const scene=registry[view](layout,options);
  // Cluster includes manual anchors in its territory measurement and placement.
  if(view==='radial'&&options.manualLayout!==false)applyManualLayout(scene,layout,workspace.layoutFor(view));
  for(const node of scene.nodes){
    if(view==='folder'){
      const counts=nodeContextCounts(org,node.id);
      if(counts.projects||counts.history)node.contextCounts=counts;
    }
    const destination=tree?.destinations.get(node.id);
    // Generated links never inflate a structural collapse badge.
    if(!destination)node.childCount=org.childrenOf(node.id).length;
    if(destination){
      node.destination=destination;
      node.linkCount=nodeContextCounts(org,owner)[destination];
      node.color=destination==='projects'?layerColors.projects:layerColors.notes;
    }
    const count=org.work.openCount(node.id);if(count)node.openWork=count;
    const parentId=organization.get(node.id).parentId;if(parentId!==null)node.parentId=parentId;
  }
  return scene;
}
export const ease=t=>t*t*(3-2*t);
