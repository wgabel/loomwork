import {Organization} from '../domain/organization.js';

/** Context scopes are presentation-independent. All is explicit; a selected
 * root is not shorthand for the entire forest. */
export const contextScopes=Object.freeze(['direct','branch','all']);
function matcher(org,id,scope){
  if(!contextScopes.includes(scope))throw new Error('Invalid context scope');
  return scope==='all'||id==null?()=>true:scope==='direct'?candidate=>candidate===id&&Boolean(org.get(id)):candidate=>org.contains(id,candidate);
}
export function projectsInContext(org,anchorId=null,scope='branch'){
  const matches=matcher(org,anchorId,scope);
  if(anchorId==null||scope==='all')return org.work.projects;
  return org.work.projects.filter(p=>matches(p.ownerId)||(p.participantIds??[]).some(matches)||org.work.inProject(p.id).some(item=>matches(item.assigneeId)));
}

/** Direct means explicit reference. Branch additionally includes descendants
 * and work owned/assigned within the branch. Project participation alone is
 * not evidence of attendance at a meeting; a project ref does not imply
 * references to all its participants or assignees. */
export function historyInContext(org,anchor=null,scope='branch'){
  if(!contextScopes.includes(scope))throw new Error('Invalid context scope');
  const entries=org.history.snapshot();
  if(!anchor||scope==='all')return entries;
  const matches=anchor.type==='node'?matcher(org,anchor.id,scope):null;
  return entries.filter(entry=>entry.references.some(ref=>{
    if(ref.type===anchor.type&&ref.id===anchor.id)return true;
    if(scope==='direct')return false;
    if(anchor.type==='project')return ref.type==='ticket'&&org.work.item(ref.id)?.projectId===anchor.id;
    if(anchor.type!=='node')return false;
    if(ref.type==='node')return matches(ref.id);
    if(ref.type==='project')return matches(org.work.project(ref.id)?.ownerId);
    if(ref.type==='ticket'){
      const item=org.work.item(ref.id);
      return Boolean(item&&(matches(item.assigneeId)||matches(org.work.project(item.projectId)?.ownerId)));
    }
    return false;
  }));
}

/** A reference is a navigation anchor, never an ownership change. */
export function contextEntity(org,ref){
  if(!ref)return null;
  return ref.type==='node'?org.get(ref.id):ref.type==='project'?org.work.project(ref.id):ref.type==='ticket'?org.work.item(ref.id):null;
}
export function defaultContextScope(org,ref){
  if(!ref||!contextEntity(org,ref))return 'all';
  return ref.type==='ticket'||(ref.type==='node'&&!org.childrenOf(ref.id).length)?'direct':'branch';
}
export function historyAnchorForLayer(org,previous,structure,work){
  return previous==='projects'&&contextEntity(org,work)?work:contextEntity(org,structure)?structure:null;
}
export function contextReferenceLabel(org,ref){
  const entity=contextEntity(org,ref);
  if(!entity)return '';
  return ref.type==='node'?org.pathTo(ref.id).map(n=>n.name).join(' / '):entity.title;
}
/** Explicit note links, with their actual navigation paths. Never infer
 * additional note references from ownership, assignment or branch inclusion.
 * Direct hides only a sole redundant anchor; other explicit links survive. */
export function historyContextReferences(org,entry,anchor=null,scope='all'){
  const references=entry.references??[];
  const same=(a,b)=>a?.type===b?.type&&a?.id===b?.id;
  if(scope==='direct'&&references.length===1&&same(references[0],anchor))return [];
  const result=[];
  for(const ref of references){
    const entity=contextEntity(org,ref);
    if(!entity)continue;
    const project=ref.type==='project'?entity:ref.type==='ticket'?org.work.project(entity.projectId):null;
    const path=org.pathTo(ref.type==='node'?ref.id:project?.ownerId).map(n=>({type:'node',id:n.id,name:n.name}));
    if(project)path.push({type:'project',id:project.id,name:project.title});
    if(ref.type==='ticket')path.push({type:'ticket',id:ref.id,name:entity.title});
    const index=scope==='all'?-1:path.findIndex(part=>same(part,anchor));
    const relative=index>=0?path.slice(Math.min(index+1,path.length-1)):path;
    result.push({ref,name:entity.name??entity.title,path:relative.map(p=>p.name).join(' › '),fullPath:path.map(p=>p.name).join(' › '),inContext:index>=0});
  }
  // Prefer the visible branch's links if a note also references outside it.
  return result.sort((a,b)=>Number(b.inContext)-Number(a.inContext));
}
export function searchContextReferences(org,query,limit=30,onlyType=null){
  const key=query.trim().toLowerCase(),results=[];
  const groups=[['node',org.values()],['project',org.work.projects],['ticket',org.work.items]];
  for(const [type,records] of groups){
    if(onlyType&&type!==onlyType)continue;
    for(const record of records){
      const name=record.name??record.title;
      if(!name.toLowerCase().includes(key)&&!record.id.toLowerCase().includes(key))continue;
      const reference={type,id:record.id};
      results.push({reference,label:contextReferenceLabel(org,reference)});
      if(results.length>=limit)return results;
    }
  }
  return results;
}

/** Build once per immutable aggregate; count each project/entry at most once
 * per anchor. Matches the default Direct (leaf) / Branch (non-leaf) queries. */
const countCache=new WeakMap(),emptyCounts=Object.freeze({projects:0,history:0});
function buildNodeCounts(org){
  const result=new Map();
  const add=(direct,branch,field)=>{
    const targets=new Set();
    for(const id of direct)if(!org.childrenOf(id).length)targets.add(id);
    for(const id of branch)for(const node of org.pathTo(id))if(org.childrenOf(node.id).length)targets.add(node.id);
    for(const id of targets){
      if(!result.has(id))result.set(id,{projects:0,history:0});
      result.get(id)[field]++;
    }
  };
  for(const project of org.work.projects){
    const related=new Set([project.ownerId,...(project.participantIds??[]),...org.work.inProject(project.id).map(item=>item.assigneeId)]);
    add(related,related,'projects');
  }
  for(const entry of org.history.snapshot()){
    const direct=new Set(),branch=new Set();
    for(const ref of entry.references){
      if(ref.type==='node'){direct.add(ref.id);branch.add(ref.id);}
      else if(ref.type==='project')branch.add(org.work.project(ref.id).ownerId);
      else if(ref.type==='ticket'){
        const ticket=org.work.item(ref.id);
        branch.add(ticket.assigneeId);branch.add(org.work.project(ticket.projectId).ownerId);
      }
    }
    add(direct,branch,'history');
  }
  for(const counts of result.values())Object.freeze(counts);
  return result;
}
function nodeCounts(org){
  if(!countCache.has(org))countCache.set(org,buildNodeCounts(org));
  return countCache.get(org);
}
export function nodeContextCounts(org,id){
  return nodeCounts(org).get(id)??emptyCounts;
}

/** Derived leaf records exist only in the spatial tree. Resolve counts before
 * adding children so leaf Direct and parent Branch queries keep their meaning. */
const spatialTrees=new WeakMap();
export function spatialTree(org){
  if(spatialTrees.has(org))return spatialTrees.get(org);
  const links=[],destinations=new Map(),linkIds=new Set(org.relationships.map(link=>link.id));
  for(const [parentId,counts] of nodeCounts(org)){
    for(const action of ['projects','history']){
      const count=counts[action];
      if(!count)continue;
      let id=JSON.stringify(['layer',parentId,action]);
      while(linkIds.has(id)||org.get(id)||org.work.project(id)||org.work.item(id)||org.history.get(id))id=':'+id;
      links.push({id,parentId,name:(action==='projects'?'Projects':'Notes')+' · '+count});
      destinations.set(id,action);
    }
  }
  const organization=links.length?new Organization([...org.values(),...links],org.relationships):org;
  const tree={organization,destinations};
  spatialTrees.set(org,tree);
  return tree;
}
