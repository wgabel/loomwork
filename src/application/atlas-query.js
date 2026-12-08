/** Projects relevant to an explicit organization anchor; team assignment does not imply person participation. */
export function projectsInContext(org,anchorId=null){
  const projects=org.work.projects;
  if(!anchorId||anchorId===org.rootId)return projects;
  const matches=id=>org.pathTo(id).some(n=>n.id===anchorId);
  return projects.filter(p=>matches(p.ownerId)||org.work.inProject(p.id).some(item=>matches(item.assigneeId)));
}
