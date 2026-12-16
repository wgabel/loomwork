import {Organization} from '../domain/organization.js';

/** The same deletion plan drives confirmation and authoritative command
 * execution. All dependent records are resolved in a single revision. */
export const deletionCommandTypes=Object.freeze(['node-remove','project-remove','work-remove','history-remove']);
export function canDeleteNode(org,id){
  const node=org.get(id);
  return Boolean(node&&(node.parentId!==null||org.rootIds.length>1));
}
/** @typedef {{type:'node-remove'|'project-remove'|'work-remove'|'history-remove',id:string}} DeletionCommand */
export function planDeletion(org,command){
  const {type,id}=command;
  const nodes=new Set(),projects=new Set(),tasks=new Set(),notes=new Set();
  const entity=type==='node-remove'?org.get(id):type==='project-remove'?org.work.project(id):type==='work-remove'?org.work.item(id):type==='history-remove'?org.history.get(id):null;
  if(!entity)throw new Error('Unknown deletion target');
  if(type==='node-remove'){
    if(!canDeleteNode(org,id))throw new Error('Cannot delete the last root node');
    for(const n of org.values())if(org.contains(id,n.id))nodes.add(n.id);
  }
  if(type==='project-remove')projects.add(id);
  if(type==='work-remove')tasks.add(id);
  if(type==='history-remove')notes.add(id);
  for(const p of org.work.projects)if(nodes.has(p.ownerId))projects.add(p.id);
  for(const t of org.work.items)if(projects.has(t.projectId))tasks.add(t.id);
  const records=[...org.values()].filter(n=>!nodes.has(n.id));
  const relationships=org.relationships.filter(l=>!nodes.has(l.internalId)&&!nodes.has(l.externalId));
  let reassigned=0,participants=0,dependencies=0,updatedNotes=0;
  const work={
    projects:org.work.projects.filter(p=>!projects.has(p.id)).map(p=>{
      const before=p.participantIds??[],after=before.filter(id=>!nodes.has(id));
      participants+=before.length-after.length;
      return after.length===before.length?p:{...p,participantIds:after};
    }),
    items:org.work.items.filter(t=>!tasks.has(t.id)).map(t=>{
      // Work in another surviving project must not be silently destroyed.
      // Its existing owner is the deterministic, valid fallback assignee.
      const reassign=nodes.has(t.assigneeId);
      const dependsOn=t.dependsOn.filter(dep=>!tasks.has(dep));
      if(reassign)reassigned++;
      dependencies+=t.dependsOn.length-dependsOn.length;
      return !reassign&&dependsOn.length===t.dependsOn.length?t:
        {...t,assigneeId:reassign?org.work.project(t.projectId).ownerId:t.assigneeId,dependsOn};
    })
  };
  const history=[];
  for(const note of org.history.snapshot()){
    if(notes.has(note.id))continue;
    const references=note.references.filter(ref=>!(ref.type==='node'?nodes:ref.type==='project'?projects:tasks).has(ref.id));
    if(!references.length){notes.add(note.id);continue;}
    if(references.length!==note.references.length){updatedNotes++;history.push({...note,references});}
    else history.push(note);
  }
  return {name:entity.name??entity.title,records,relationships,work,history,impact:{
    nodes:nodes.size,projects:projects.size,tasks:tasks.size,notes:notes.size,reassigned,participants,dependencies,updatedNotes,
    links:org.relationships.length-relationships.length
  }};
}
export function applyDeletion(org,command){
  const plan=planDeletion(org,command);
  return new Organization(plan.records,plan.relationships,plan.work,plan.history);
}
