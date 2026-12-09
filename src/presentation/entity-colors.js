/** Single identity palette for projections, inspectors and breadcrumbs.
 * Immutable aggregate instances allow a cached O(n) traversal, not per-frame color computation.
 */
const branchPalette=Object.freeze(['#7e9ef3','#45c1ad','#e5b763','#b49aee','#e88d9e','#69b9e8','#9bbf76','#eaa277']);
const cache=new WeakMap();
export const layerColors=Object.freeze({companies:'#8eafff',projects:'#64d8b0',notes:'#f3c879'});
export function organizationColors(org){
  if(cache.has(org))return cache.get(org);
  const colors=new Map();
  const stack=org.rootIds.map(id=>({id,fallback:id===org.rootId?'#9bb9ff':'#e5b763',custom:false})).reverse();
  while(stack.length){
    const {id,fallback,custom}=stack.pop(),node=org.get(id),color=node.color??fallback,hasCustom=custom||Boolean(node.color);
    colors.set(id,color);
    const children=org.childrenOf(id);
    for(let i=children.length-1;i>=0;i--)stack.push({id:children[i],fallback:node.parentId===null&&!hasCustom?branchPalette[i%branchPalette.length]:color,custom:hasCustom});
  }
  cache.set(org,colors);return colors;
}
export function organizationColor(org,id){return organizationColors(org).get(id)??layerColors.companies;}
export function projectColor(project){return project?.color??layerColors.projects;}
export function ticketColor(org,item){return item.color??projectColor(org.work.project(item.projectId));}
