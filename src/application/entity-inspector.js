import {parentKind,childKinds,externalTypes} from '../domain/organization.js';
import {describeWork} from './work-query.js';

/** Presentation-neutral inspector model. Discovery is not authorization. */
export function describeEntity(organization,id){
  const node=organization.get(id);
  if(!node)return null;
  const parent=node.parentId===null?null:organization.get(node.parentId);
  const candidates=parent?Array.from(organization.values()).filter(n=>n.kind===parentKind(node.kind)&&organization.companyOf(n.id)===organization.companyOf(id)).map(n=>({id:n.id,name:organization.pathTo(n.id).map(p=>p.name).join(' / ')})):[];
  const external=node.kind==='company'&&node.organizationType!=='internal';
  const canAddExternal=id===organization.rootId;
  const links=organization.relationships.filter(l=>l.externalId===id||l.internalId===id);
  const linkCandidates=external?Array.from(organization.values()).filter(n=>n.kind!=='person'&&organization.companyOf(n.id)===organization.rootId&&!links.some(l=>l.internalId===n.id)).map(n=>({id:n.id,name:organization.pathTo(n.id).map(p=>p.name).join(' / ')})):[];
  return {node,parent,candidates,actions:childKinds(node.kind).map(kind=>({type:'add',kind,parentId:id})),children:organization.childrenOf(id),canAddExternal,externalTypes,linkCandidates,links,work:describeWork(organization,id)};
}
