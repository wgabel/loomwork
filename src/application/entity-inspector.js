import {describeWork,entityPathLabel} from './work-query.js';
import {canDeleteNode} from './deletion.js';
import {nodeContextCounts} from './atlas-query.js';

/** Bound DOM-facing choices; keep an eligible selection first and materialize
 * hierarchy labels only for returned matches. */
function findNodeChoices(organization,eligible,query='',include){
  const key=query.trim().toLowerCase(),matches=[];
  const choice=n=>({id:n.id,name:entityPathLabel(organization,n.id)});
  const current=organization.get(include);
  if(current&&eligible(current))matches.push(choice(current));
  for(const node of organization.values()){
    if(matches.length>=30)break;
    if(node.id!==include&&node.name.toLowerCase().includes(key)&&eligible(node))matches.push(choice(node));
  }
  return matches;
}

/** Presentation-neutral inspector model. Discovery is not authorization. */
export function describeEntity(organization,id){
  const node=organization.get(id);
  if(!node)return null;
  const parent=node.parentId===null?null:organization.get(node.parentId);
  const findParents=(query='',include=parent?.id)=>parent?
    findNodeChoices(organization,n=>organization.canMoveTo(id,n.id),query,include):[];
  const candidates=findParents();
  const external=node.parentId===null&&id!==organization.rootId;
  const canAddExternal=id===organization.rootId;
  const links=organization.relationships.filter(l=>l.kind!=='mention'&&(l.externalId===id||l.internalId===id));
  const findLinkTargets=(query='',include)=>external?
    findNodeChoices(organization,n=>organization.canLinkTo(id,n.id),query,include):[];
  const linkCandidates=findLinkTargets();
  return {node,parent,canDelete:canDeleteNode(organization,id),candidates,findParents,actions:[{type:'add',parentId:id}],children:organization.childrenOf(id),descendantCount:organization.descendantCount(id),canAddExternal,linkCandidates,findLinkTargets,links,contextCounts:nodeContextCounts(organization,id),work:describeWork(organization,id)};
}
