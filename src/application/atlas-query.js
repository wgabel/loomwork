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
