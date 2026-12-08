/** Single identity palette for projections, inspectors and breadcrumbs.
 * Immutable aggregate instances allow a cached O(n) traversal, not per-frame color computation.
 */
const branchPalette=Object.freeze(['#7e9ef3','#45c1ad','#e5b763','#b49aee','#e88d9e','#69b9e8','#9bbf76','#eaa277']);
const cache=new WeakMap();
export const layerColors=Object.freeze({companies:'#8eafff',projects:'#64d8b0',notes:'#f3c879'});
export function organizationColors(org){
  if(cache.has(org))return cache.get(org);
  const colors=new Map();
  function visit(id,fallback,custom=false){
    const node=org.get(id),color=node.color??fallback,hasCustom=custom||Boolean(node.color);
    colors.set(id,color);
    for(const [i,child] of org.childrenOf(id).entries())visit(child,node.kind==='company'&&!hasCustom?branchPalette[i%branchPalette.length]:color,hasCustom);
  }
  for(const id of org.rootIds)visit(id,id===org.rootId?'#9bb9ff':'#e5b763');
  cache.set(org,colors);return colors;
}
export function organizationColor(org,id){return organizationColors(org).get(id)??layerColors.companies;}
export function projectColor(project){return project?.color??layerColors.projects;}
export function ticketColor(org,item){return item.color??projectColor(org.work.project(item.projectId));}
