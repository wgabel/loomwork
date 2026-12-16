/** Storage-neutral row mapping for both databases. Position preserves the
 * domain's input/sibling/dependency order even when records are read by ID. */
export const tableFields=Object.freeze({
  nodes:Object.freeze(['id','name','parentId','color','position']),
  relationships:Object.freeze(['id','externalId','internalId','kind','position']),
  projects:Object.freeze(['id','title','ownerId','color','position']),
  work_items:Object.freeze(['id','title','projectId','assigneeId','status','color','position']),
  dependencies:Object.freeze(['id','itemId','dependencyId','position']),
  project_participants:Object.freeze(['id','projectId','nodeId','position']),
  history_entries:Object.freeze(['id','title','timestamp','content','document','kind','position']),
  history_references:Object.freeze(['id','entryId','targetType','targetId','position'])
});
export const workspaceTables=Object.freeze(Object.keys(tableFields));
const ordered=rows=>[...rows].sort((a,b)=>a.position-b.position);
const withColor=(row,color)=>color==null?row:{...row,color};

/** Legacy journals allowed entries with no context. Identify only entries
 * with no stored reference; linked records and their ordering are preserved. */
export function unlinkedHistoryIds(entries,references){
  const linked=new Set(references.map(ref=>ref.entryId));
  return entries.filter(entry=>!linked.has(entry.id)).map(entry=>entry.id);
}

/** @param {import('../application/workspace-state.js').WorkspaceSnapshot} snapshot */
export function workspaceRows(snapshot){
  return {
    nodes:snapshot.records.map((n,position)=>({id:n.id,name:n.name,parentId:n.parentId,color:n.color??null,position})),
    relationships:snapshot.relationships.map((l,position)=>({id:l.id,externalId:l.externalId,internalId:l.internalId,kind:l.kind??null,position})),
    projects:snapshot.work.projects.map((p,position)=>({id:p.id,title:p.title,ownerId:p.ownerId,color:p.color??null,position})),
    work_items:snapshot.work.items.map((w,position)=>({id:w.id,title:w.title,projectId:w.projectId,assigneeId:w.assigneeId,status:w.status,color:w.color??null,position})),
    dependencies:snapshot.work.items.flatMap(w=>w.dependsOn.map((dependencyId,position)=>({id:JSON.stringify([w.id,dependencyId]),itemId:w.id,dependencyId,position}))),
    project_participants:snapshot.work.projects.flatMap(p=>(p.participantIds??[]).map((nodeId,position)=>({id:JSON.stringify([p.id,nodeId]),projectId:p.id,nodeId,position}))),
    history_entries:(snapshot.history??[]).map((n,position)=>({id:n.id,title:n.title,timestamp:n.timestamp,content:n.content,document:n.document===undefined?null:JSON.stringify(n.document),kind:n.kind,position})),
    history_references:(snapshot.history??[]).flatMap(n=>n.references.map((ref,position)=>({id:JSON.stringify([n.id,ref.type,ref.id]),entryId:n.id,targetType:ref.type,targetId:ref.id,position})))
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
  const participants=new Map(),references=new Map();
  for(const p of ordered(rows.project_participants??[])){if(!participants.has(p.projectId))participants.set(p.projectId,[]);participants.get(p.projectId).push(p.nodeId);}
  for(const r of ordered(rows.history_references??[])){if(!references.has(r.entryId))references.set(r.entryId,[]);references.get(r.entryId).push({type:r.targetType,id:r.targetId});}
  return {
    revision,
    records:ordered(rows.nodes).map(n=>withColor({id:n.id,name:n.name,parentId:n.parentId},n.color)),
    relationships:ordered(rows.relationships).map(l=>({id:l.id,externalId:l.externalId,internalId:l.internalId,...(l.kind?{kind:l.kind}:{})})),
    work:{
      projects:ordered(rows.projects).map(p=>withColor({id:p.id,title:p.title,ownerId:p.ownerId,...(participants.has(p.id)?{participantIds:participants.get(p.id)}:{})},p.color)),
      items:ordered(rows.work_items).map(w=>withColor({id:w.id,title:w.title,projectId:w.projectId,assigneeId:w.assigneeId,status:w.status,dependsOn:deps.get(w.id)??[]},w.color))
    },
    history:ordered(rows.history_entries??[]).map(n=>({id:n.id,title:n.title,timestamp:n.timestamp,content:n.content,...(n.document==null?{}:{document:JSON.parse(n.document)}),kind:n.kind,references:references.get(n.id)??[]}))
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
      if(!old||tableFields[table].some(field=>field==='document'?(old[field]??null)!==(row[field]??null):old[field]!==row[field]))upsert.push(row);
      before.delete(row.id);
    }
    return {table,upsert,remove:[...before.keys()]};
  });
}
