// Pure presentation descriptors: no invented values, entity types or domain mutations.
const positive=value=>Number.isSafeInteger(value)&&value>0;

/** Receives already queried facts; never traverse the domain in a draw frame.
 * Branch size includes the direct child itself. Optional aspects are omitted.
 * A later query can supply work/activity details without changing the shell. */
export function explorationSummaries({children=[],descendantCount=0,links,projects,history}={}){
  const result=[];
  if(Array.isArray(children)&&children.length&&positive(descendantCount)&&
    children.every(c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&positive(c.size))&&
    new Set(children.map(c=>c.id)).size===children.length&&children.reduce((sum,c)=>sum+c.size,0)===descendantCount){
    result.push({kind:'hierarchy',direct:children.length,total:descendantCount,
      branches:children.map(({id,name,size})=>({id,name,size}))});
  }
  for(const [kind,count] of [['relationships',links],['projects',projects],['history',history]])
    if(positive(count))result.push({kind,count});
  return result;
}


// Stable semantic palette and at most three visual groups, including the
// remainder. Counts still include every descendant.
export const hierarchyColors=Object.freeze(['#8eafff','#b5c5e1','#7084a6']);
export function hierarchyGroups(hierarchy){
  if(!hierarchy)return [];
  const branches=hierarchy.branches;
  return branches.length<=3?branches:[...branches.slice(0,2),
    {id:null,name:'Other branches ('+(branches.length-2)+')',size:branches.slice(2).reduce((sum,b)=>sum+b.size,0)}];
}
