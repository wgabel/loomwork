import {parentKind,childKinds} from '../domain/organization.js';

/** Presentation-neutral inspector model. Discovery is not authorization. */
export function describeEntity(organization,id){
  const node=organization.get(id);
  if(!node)return null;
  const parent=node.parentId===null?null:organization.get(node.parentId);
  const candidates=parent?Array.from(organization.values()).filter(n=>n.kind===parentKind(node.kind)).map(n=>({id:n.id,name:organization.pathTo(n.id).map(p=>p.name).join(' / ')})):[];
  return {node,parent,candidates,actions:childKinds(node.kind).map(kind=>({type:'add',kind,parentId:id})),children:organization.childrenOf(id)};
}
