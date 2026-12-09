/** Storage-neutral row mapping for both databases. Position preserves the
 * domain's input/sibling/dependency order even when records are read by ID. */
export const tableFields=Object.freeze({
  nodes:Object.freeze(['id','name','parentId','color','position']),
  relationships:Object.freeze(['id','externalId','internalId','position']),
  projects:Object.freeze(['id','title','ownerId','color','position']),
  work_items:Object.freeze(['id','title','projectId','assigneeId','status','color','position']),
  dependencies:Object.freeze(['id','itemId','dependencyId','position'])
});
export const workspaceTables=Object.freeze(Object.keys(tableFields));
const ordered=rows=>[...rows].sort((a,b)=>a.position-b.position);
const withColor=(row,color)=>color==null?row:{...row,color};

/** @param {import('../application/workspace-state.js').WorkspaceSnapshot} snapshot */
export function workspaceRows(snapshot){
  return {
    nodes:snapshot.records.map((n,position)=>({id:n.id,name:n.name,parentId:n.parentId,color:n.color??null,position})),
    relationships:snapshot.relationships.map((l,position)=>({id:l.id,externalId:l.externalId,internalId:l.internalId,position})),
    projects:snapshot.work.projects.map((p,position)=>({id:p.id,title:p.title,ownerId:p.ownerId,color:p.color??null,position})),
    work_items:snapshot.work.items.map((w,position)=>({id:w.id,title:w.title,projectId:w.projectId,assigneeId:w.assigneeId,status:w.status,color:w.color??null,position})),
    dependencies:snapshot.work.items.flatMap(w=>w.dependsOn.map((dependencyId,position)=>({id:JSON.stringify([w.id,dependencyId]),itemId:w.id,dependencyId,position})))
  };
}
/**
 * @param {number} revision
 * @returns {import('../application/workspace-state.js').WorkspaceSnapshot}
 */
export function workspaceSnapshot(revision,rows){
  const deps=new Map();
  for(const d of ordered(rows.dependencies)){
    if(!deps.has(d.itemId))deps.set(d.itemId,[]);
    deps.get(d.itemId).push(d.dependencyId);
  }
  return {
    revision,
    records:ordered(rows.nodes).map(n=>withColor({id:n.id,name:n.name,parentId:n.parentId},n.color)),
    relationships:ordered(rows.relationships).map(l=>({id:l.id,externalId:l.externalId,internalId:l.internalId})),
    work:{
      projects:ordered(rows.projects).map(p=>withColor({id:p.id,title:p.title,ownerId:p.ownerId},p.color)),
      items:ordered(rows.work_items).map(w=>withColor({id:w.id,title:w.title,projectId:w.projectId,assigneeId:w.assigneeId,status:w.status,dependsOn:deps.get(w.id)??[]},w.color))
    }
  };
}
/** A full domain snapshot is still validated in memory, but only changed
 * database rows are written. Comparison uses the declared fields, not object
 * property insertion order or the database's native object prototype. */
export function workspaceChanges(previous,next){
  return workspaceTables.map(table=>{
    const before=new Map((previous?.[table]??[]).map(row=>[row.id,row]));
    const upsert=[];
    for(const row of next[table]){
      const old=before.get(row.id);
      if(!old||tableFields[table].some(field=>old[field]!==row[field]))upsert.push(row);
      before.delete(row.id);
    }
    return {table,upsert,remove:[...before.keys()]};
  });
}
