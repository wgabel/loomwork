import {projectRelationships} from './relationships.js';
const TAU = Math.PI * 2;
const palette = ['#7e9ef3','#45c1ad','#e5b763','#b49aee','#e88d9e','#69b9e8','#9bbf76','#eaa277'];
const radii = Object.freeze({company:32,department:22,team:13,person:6});
const ringGap = 130;

/** Deterministic scene from a visible containment tree. Scene geometry is independent of the camera. */
function buildCluster(workspace,rootId) {
  const org = workspace.organization;
  const levels = [];
  function measure(id, depth, color) {
    const node = org.get(id);
    const children = workspace.visibleChildren(id).map((child, i) => measure(child, depth+1, depth===0 ? palette[i%palette.length] : color));
    return {node, depth, color, children, weight:children.length ? children.reduce((sum,c)=>sum+c.weight,0) : 1};
  }
  const root=org.get(rootId),external=root.kind==='company'&&root.organizationType!=='internal';
  const tree = measure(rootId, 0, external?'#e5b763':'#9bb9ff');
  function assign(entry, start, span, parentId) {
    const angle = start+span/2;
    (levels[entry.depth] ??= []).push({entry,angle,parentId});
    let cursor = start;
    for (const child of entry.children) {
      const childSpan = span * child.weight / entry.weight;
      assign(child,cursor,childSpan,entry.node.id);
      cursor += childSpan;
    }
  }
  assign(tree,-Math.PI,TAU,null);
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
          const spacing = radii[a.entry.node.kind]+radii[b.entry.node.kind]+12;
          required = Math.max(required,spacing/(2*Math.sin(Math.max(1e-9,Math.min(gap,TAU-gap))/2)));
        }
      }
      radius=required;
    }
    for (const {entry,angle,parentId} of level) {
      const {node,color} = entry;
      const item = {id:node.id,kind:node.kind,name:node.name,x:Math.cos(angle)*radius,y:Math.sin(angle)*radius,radius:node.kind==='company'&&node.organizationType!=='internal'?24:radii[node.kind],color,...(node.kind==='company'?{organizationType:node.organizationType}:{}),childCount:org.childrenOf(node.id).length,collapsed:workspace.isCollapsed(node.id)};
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

/** Deterministic forest layout. Primary stays at origin; external clusters occupy a separate band. */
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
