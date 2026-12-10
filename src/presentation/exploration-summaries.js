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


/** Completed work already has a canvas progress ring. Partition only
 * outstanding work here; blocked is exclusive, not a second count. */
export function openWorkSummary(items){
  const counts={'todo':0,'in-progress':0,blocked:0};
  for(const item of items){
    if(item.status==='done'||!['todo','in-progress'].includes(item.status))continue;
    counts[item.blocked?'blocked':item.status]++;
  }
  const groups=Object.entries(counts).filter(([,count])=>count>0).map(([id,count])=>({id,count}));
  const total=groups.reduce((sum,g)=>sum+g.count,0);
  return total?{kind:'open-work',total,groups}:null;
}

/** Distinct reference identities, grouped by the existing journal contract. */
export function historyReferenceSummary(references){
  const groups=['node','project','ticket'].map(type=>({
    id:type,count:new Set(references.filter(ref=>ref.type===type&&typeof ref.id==='string'&&ref.id).map(ref=>ref.id)).size
  })).filter(group=>group.count>0);
  return groups.length?{kind:'history-references',groups}:null;
}
