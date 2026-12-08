import {canOwnProject,canReceiveWork,workStatuses} from '../domain/work.js';

/** Contextual work is a query, not a second containment model. */
export function describeWork(org,id){
  const node=org.get(id),work=org.work;
  const projects=id===org.rootId?work.projects:work.ownedBy(id);
  const items=new Map(work.assignedTo(id).map(item=>[item.id,item]));
  for(const project of projects)for(const item of work.inProject(project.id))items.set(item.id,item);
  const label=id=>org.pathTo(id).map(n=>n.name).join(' / ');
  const describe=item=>({...item,projectTitle:work.project(item.projectId).title,assigneeName:label(item.assigneeId),blocked:work.isBlocked(item.id),dependencies:item.dependsOn.map(dep=>({id:dep,title:work.item(dep).title,status:work.item(dep).status}))});
  return {
    id,canCreateProject:canOwnProject(node),canCreateItem:canReceiveWork(node),
    projects:projects.map(p=>({...p,ownerName:label(p.ownerId),total:work.inProject(p.id).length,done:work.inProject(p.id).filter(i=>i.status==='done').length})),
    projectChoices:work.projects.map(p=>({id:p.id,title:p.title})),
    items:[...items.values()].map(describe),statuses:workStatuses,
    findAssignees:(query,include)=>{const matches=[];const key=query.trim().toLowerCase();for(const n of org.values())if(canReceiveWork(n)&&(n.id===include||n.name.toLowerCase().includes(key))){matches.push({id:n.id,title:label(n.id)});if(matches.length===30)break;}if(include&&!matches.some(n=>n.id===include))matches.unshift({id:include,title:label(include)});return matches;},
    findDependencies:(query,itemId)=>{const item=work.item(itemId),key=query.trim().toLowerCase(),matches=[];for(const candidate of work.items)if(candidate.id!==itemId&&!item.dependsOn.includes(candidate.id)&&candidate.title.toLowerCase().includes(key)){matches.push({id:candidate.id,title:candidate.title+' · '+work.project(candidate.projectId).title});if(matches.length===30)break;}return matches;},
    openCount:work.openCount(id)
  };
}
