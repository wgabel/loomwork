/** @typedef {import('../domain/work.js').WorkStatus} WorkStatus */
/**
 * Valid work commands. Update fields are optional; null color clears a custom color.
 * @typedef {(
 *   {type:'project-add',id:string,title:string,ownerId:string,participantIds?:string[]} |
 *   {type:'project-update',id:string,title?:string,ownerId?:string,participantIds?:string[],color?:string|null} |
 *   {type:'work-add',id:string,title:string,projectId:string,assigneeId:string,status?:WorkStatus} |
 *   {type:'work-update',id:string,title?:string,status?:WorkStatus,assigneeId?:string,color?:string|null} |
 *   {type:'dependency-add',id:string,dependencyId:string} |
 *   {type:'dependency-remove',id:string,dependencyId:string}
 * )} WorkCommand
 */

/** Work commands operate on snapshots; Organization revalidates the aggregate before persistence. */
export const workCommandTypes=Object.freeze(['project-add','project-update','work-add','work-update','dependency-add','dependency-remove']);
/**
 * @param {import('../domain/organization.js').Organization} organization
 * @param {WorkCommand} command
 * @returns {import('../domain/work.js').WorkSnapshot}
 */
export function applyWorkCommand(organization,command){
  const {projects,items}=organization.work.snapshot(),id=command.id;
  const project=organization.work.project(id),item=organization.work.item(id);
  const replace=(records,next)=>{records[records.findIndex(r=>r.id===id)]=next;};
  switch(command.type){
    case 'project-add':
      projects.push({id,title:command.title,ownerId:command.ownerId,participantIds:command.participantIds});break;
    case 'project-update':
      if(!project)throw new Error('Unknown project');
      replace(projects,{...project,...(command.title!==undefined?{title:command.title}:{}),...(command.ownerId!==undefined?{ownerId:command.ownerId}:{}),...(command.participantIds!==undefined?{participantIds:command.participantIds}:{}),...(command.color!==undefined?{color:command.color}:{})});break;
    case 'work-add':
      items.push({id,title:command.title,projectId:command.projectId,assigneeId:command.assigneeId,status:command.status??'todo',dependsOn:[]});break;
    case 'work-update':
      if(!item)throw new Error('Unknown work item');
      replace(items,{...item,...(command.title!==undefined?{title:command.title}:{}),...(command.status!==undefined?{status:command.status}:{}),...(command.assigneeId!==undefined?{assigneeId:command.assigneeId}:{}),...(command.color!==undefined?{color:command.color}:{})});break;
    case 'dependency-add':
    case 'dependency-remove':
      if(!item)throw new Error('Unknown work item');
      if(command.type==='dependency-remove'&&!item.dependsOn.includes(command.dependencyId))throw new Error('Unknown dependency');
      replace(items,{...item,dependsOn:command.type==='dependency-add'?[...item.dependsOn,command.dependencyId]:item.dependsOn.filter(dep=>dep!==command.dependencyId)});break;
    default:throw new Error('Unknown work command');
  }
  return {projects,items};
}
