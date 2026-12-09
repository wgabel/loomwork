import {canOwnProject,canReceiveWork,workStatuses} from '../domain/work.js';

/** Full hierarchy label for inspector details, not the canvas's short labels. */
export function entityPathLabel(org,id){return org.pathTo(id).map(n=>n.name).join(' / ');}

/** Progress of the already selected project items, including empty projects. */
export function projectProgress(items){
  return {total:items.length,done:items.filter(i=>i.status==='done').length};
}

/** Selected work-item facts shared by Structure and Project detail views. */
export function describeWorkItem(org,item){
  const work=org.work;
  return {...item,projectTitle:work.project(item.projectId).title,assigneeName:entityPathLabel(org,item.assigneeId),
    blocked:work.isBlocked(item.id),dependencies:item.dependsOn.map(id=>{
      const dependency=work.item(id);return {id,title:dependency.title,status:dependency.status};
    })};
}

/** Shared bounded node choices. Preserve an eligible current selection. */
export function findWorkNodes(org,query='',include){
  const key=query.trim().toLowerCase(),matches=[],choice=n=>({id:n.id,title:entityPathLabel(org,n.id)});
  const current=org.get(include);if(current)matches.push(choice(current));
  for(const node of org.values()){
    if(matches.length>=30)break;
    if(node.id!==include&&canReceiveWork(node)&&node.name.toLowerCase().includes(key))matches.push(choice(node));
  }
  return matches;
}

/** Contextual work is a query, not a second containment model. */
export function describeWork(org,id){
  const node=org.get(id),work=org.work;
  const projects=id===org.rootId?work.projects:work.ownedBy(id);
  const items=new Map(work.assignedTo(id).map(item=>[item.id,item]));
  for(const project of projects)for(const item of work.inProject(project.id))items.set(item.id,item);
  const label=id=>entityPathLabel(org,id);
  return {
    id,canCreateProject:canOwnProject(node),canCreateItem:canReceiveWork(node),
    projects:projects.map(p=>({...p,ownerName:label(p.ownerId),...projectProgress(work.inProject(p.id))})),
    projectChoices:work.projects.map(p=>({id:p.id,title:p.title})),
    items:[...items.values()].map(item=>describeWorkItem(org,item)),statuses:workStatuses,
    findAssignees:(query,include)=>findWorkNodes(org,query,include),
    findDependencies:(query,itemId)=>{const item=work.item(itemId),key=query.trim().toLowerCase(),matches=[];for(const candidate of work.items)if(candidate.id!==itemId&&!item.dependsOn.includes(candidate.id)&&candidate.title.toLowerCase().includes(key)){matches.push({id:candidate.id,title:candidate.title+' · '+work.project(candidate.projectId).title});if(matches.length===30)break;}return matches;},
    openCount:work.openCount(id)
  };
}
