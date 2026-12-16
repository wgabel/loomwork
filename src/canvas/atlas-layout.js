import {organizationColor,projectColor,ticketColor} from '../presentation/entity-colors.js';
import {historyContextReferences,contextEntity} from '../application/atlas-query.js';
import {projectProgress} from '../application/work-query.js';
/** Pure world-space projections. No viewport, DOM, persistence or camera state. */
const dayMs=86400000;
export const dayWidth=180;
export const dayNumber=day=>Date.parse(day+'T00:00:00Z')/dayMs;
export const dayAt=n=>new Date(n*dayMs).toISOString().slice(0,10);
const edge=(from,to,kind='hierarchy')=>({from,to,kind,minX:Math.min(from.x,to.x),minY:Math.min(from.y,to.y),maxX:Math.max(from.x,to.x),maxY:Math.max(from.y,to.y)});
function result(nodes,edges,bounds,extra={}){
  return {nodes,edges,byId:new Map(nodes.map(n=>[n.id,n])),bounds,...extra};
}
/** A deterministic, pruned ownership tree. Ancestors are context, not projects.
 * Cross-branch participants/assignees do not change the actual owner. */
export function buildProjectMap(org,projects,{anchorId=null}={}){
  const nodes=[],edges=[],byId=new Map(),included=new Map(),owned=new Map();
  const add=n=>{nodes.push(n);byId.set(n.id,n);return n;};
  for(const p of projects){
    const path=org.pathTo(p.ownerId);
    for(const n of path)included.set(n.id,n);
    if(!owned.has(p.ownerId))owned.set(p.ownerId,[]);
    owned.get(p.ownerId).push(p);
  }
  if(anchorId&&org.get(anchorId))for(const n of org.pathTo(anchorId))included.set(n.id,n);
  const children=new Map(),roots=[];
  for(const n of included.values()){
    if(!included.has(n.parentId))roots.push(n);
    else {if(!children.has(n.parentId))children.set(n.parentId,[]);children.get(n.parentId).push(n);}
  }
  const compare=(a,b)=>a.id.localeCompare(b.id);
  roots.sort(compare);for(const list of children.values())list.sort(compare);
  for(const list of owned.values())list.sort(compare);
  let y=80,maxX=300;
  const depthStep=62,rowHeight=120;
  let maxIndent=0;
  const depthQueue=roots.map(n=>({n,indent:0}));
  while(depthQueue.length){const {n,indent}=depthQueue.pop();maxIndent=Math.max(maxIndent,indent);const list=children.get(n.id)??[];for(const child of list)depthQueue.push({n:child,indent:indent+(list.length>1?1:0)});}
  const projectX=Math.max(260,230+maxIndent*depthStep);
  const pending=roots.map(n=>({n,depth:0,x:60})).reverse();
  while(pending.length){
    const {n,depth,x}=pending.pop();
    const owner=add({id:n.id,kind:'structure',name:n.name,x,y,radius:8,color:organizationColor(org,n.id),record:n,parentId:n.parentId,root:depth===0,depth});
    const parent=byId.get(n.parentId);if(parent)edges.push(edge(parent,owner,'hierarchy'));
    const list=owned.get(n.id)??[];
    if(!list.length)y+=rowHeight;
    for(const p of list){
      const items=org.work.inProject(p.id),root=add({id:p.id,kind:'project',name:p.title,x:projectX,y,radius:29,record:p,color:projectColor(p),...projectProgress(items),ownerName:n.name});
      edges.push(edge(owner,root,'hierarchy'));
      const cols=5,rows=Math.max(1,Math.ceil(items.length/cols));
      items.forEach((item,i)=>{
        const col=i%cols,row=Math.floor(i/cols);
        const t=add({id:item.id,kind:'ticket',name:item.title,x:projectX+180+col*175,y:y+38+row*rowHeight,radius:11,record:item,color:ticketColor(org,item),blocked:org.work.isBlocked(item.id),assigneeName:org.get(item.assigneeId).name});
        edges.push(edge(root,t,'hierarchy'));maxX=Math.max(maxX,t.x+100);
      });
      maxX=Math.max(maxX,projectX+100);y+=rows*rowHeight;
    }
    const descendants=children.get(n.id)??[];
    for(let i=descendants.length-1;i>=0;i--)pending.push({n:descendants[i],depth:depth+1,x:x+(descendants.length>1?depthStep:0)});
  }
  for(const node of nodes)if(node.kind==='ticket')for(const dep of node.record.dependsOn){
    const predecessor=byId.get(dep);if(predecessor)edges.push(edge(predecessor,node,'dependency'));
  }
  return result(nodes,edges,{minX:0,maxX,minY:0,maxY:Math.max(180,y)});
}
const pad=n=>String(n).padStart(2,'0');
function calendarEntry(entry){
  if(!entry.timestamp)return entry;
  const d=new Date(entry.timestamp);
  const day=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const time=pad(d.getHours())+':'+pad(d.getMinutes());
  return {...entry,day,time,body:entry.content};
}
export function buildHistoryMap(entries,{org=null,anchor=null,scope='all'}={}){
  const sorted=entries.map(calendarEntry).sort((a,b)=>a.day.localeCompare(b.day)||(a.timestamp&&b.timestamp?Date.parse(a.timestamp)-Date.parse(b.timestamp):a.time.localeCompare(b.time))||a.id.localeCompare(b.id));
  const first=sorted.length?dayNumber(sorted[0].day):dayNumber('1970-01-01');
  const last=sorted.length?dayNumber(sorted.at(-1).day):first;
  const nodes=[],counts=new Map();
  let maxY=100;
  for(const note of sorted){
    const day=dayNumber(note.day),i=counts.get(day)??0;counts.set(day,i+1);
    const n={id:note.id,kind:note.kind,name:note.title,x:(day-first)*dayWidth,y:70+i*108,radius:8,record:note};
    n.contexts=org?historyContextReferences(org,note,anchor,scope).map(context=>{
      const entity=contextEntity(org,context.ref);
      const kind=context.ref.type==='node'?'structure':context.ref.type;
      const color=kind==='structure'?organizationColor(org,context.ref.id):kind==='project'?projectColor(entity):ticketColor(org,entity);
      return {...context,kind,color,record:entity};
    }):[];
    nodes.push(n);maxY=Math.max(maxY,n.y+75);
  }
  return result(nodes,[],{minX:-110,maxX:(last-first)*dayWidth+130,minY:-75,maxY},{first,last,counts});
}
