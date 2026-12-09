import {describeWork} from './work-query.js';

/** Presentation-neutral inspector model. Discovery is not authorization. */
export function describeEntity(organization,id){
  const node=organization.get(id);
  if(!node)return null;
  const parent=node.parentId===null?null:organization.get(node.parentId);
  // Bound DOM-facing choices even when every node is a valid potential parent.
  // Search matches names; paths are materialized only for returned choices.
  const excluded=new Set([id]),stack=[id];
  while(stack.length){for(const child of organization.childrenOf(stack.pop())){excluded.add(child);stack.push(child);}}
  const eligible=n=>!excluded.has(n.id)&&organization.rootOf(n.id)===organization.rootOf(id);
  const choice=n=>({id:n.id,name:organization.pathTo(n.id).map(p=>p.name).join(' / ')});
  const findParents=(query='',include=parent?.id)=>{
    if(!parent)return [];
    const key=query.trim().toLowerCase(),matches=[];
    const current=organization.get(include);
    if(current&&eligible(current))matches.push(choice(current));
    for(const n of organization.values()){
      if(matches.length>=30)break;
      if(n.id!==include&&eligible(n)&&n.name.toLowerCase().includes(key))matches.push(choice(n));
    }
    return matches;
  };
  const candidates=findParents();
  const external=node.parentId===null&&id!==organization.rootId;
  const canAddExternal=id===organization.rootId;
  const links=organization.relationships.filter(l=>l.externalId===id||l.internalId===id);
  const linkCandidates=external?Array.from(organization.values()).filter(n=>organization.rootOf(n.id)===organization.rootId&&!links.some(l=>l.internalId===n.id)).map(n=>({id:n.id,name:organization.pathTo(n.id).map(p=>p.name).join(' / ')})):[];
  return {node,parent,candidates,findParents,actions:[{type:'add',parentId:id}],children:organization.childrenOf(id),canAddExternal,linkCandidates,links,work:describeWork(organization,id)};
}
