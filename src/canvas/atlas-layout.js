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
export function buildProjectMap(org,projects,{anchorId=null,collapsed=new Set()}={}){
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
  // A compact ordered tree with real card bounds. Project headers and their
  // tasks share one column; the existing containment IDs remain unchanged.
  let y=44,maxX=0;
  const depthStep=28,cardWidth=480,headerHeight=54,taskHeight=42;
  const pending=roots.map(n=>({n,depth:0})).reverse();
  while(pending.length){
    const {n,depth}=pending.pop(),left=32+depth*depthStep;
    const pillWidth=Math.max(84,Math.min(190,44+Array.from(n.name).length*8));
    const owner=add({id:n.id,kind:'structure',name:n.name,x:left+pillWidth/2,y:y+15,radius:8,boxWidth:pillWidth,boxHeight:30,color:organizationColor(org,n.id),record:n,parentId:n.parentId,root:depth===0,depth});
    maxX=Math.max(maxX,left+pillWidth+24);
    const parent=byId.get(n.parentId);if(parent)edges.push(edge(parent,owner,'hierarchy'));
    y+=42;
    for(const p of owned.get(n.id)??[]){
      const items=org.work.inProject(p.id),closed=items.length>0&&collapsed.has(p.id);
      const projectLeft=left+32,x=projectLeft+cardWidth/2,headerY=y+headerHeight/2;
      const root=add({id:p.id,kind:'project',name:p.title,x,y:headerY,radius:29,boxWidth:cardWidth,boxHeight:headerHeight,collapsed:closed,record:p,color:projectColor(p),...projectProgress(items),ownerName:n.name});
      edges.push(edge(owner,root,'hierarchy'));
      items.forEach((item,i)=>{
        const t=add({id:item.id,kind:'ticket',name:item.title,x,y:closed?headerY:y+headerHeight+taskHeight*(i+.5),radius:11,boxWidth:cardWidth-16,boxHeight:taskHeight,opacity:closed?0:1,record:item,color:ticketColor(org,item),blocked:org.work.isBlocked(item.id),assigneeName:org.get(item.assigneeId).name});
        edges.push(edge(root,t,'hierarchy'));
      });
      maxX=Math.max(maxX,projectLeft+cardWidth+24);
      y+=headerHeight+(closed?0:items.length*taskHeight)+16;
    }
    const descendants=children.get(n.id)??[];
    for(let i=descendants.length-1;i>=0;i--)pending.push({n:descendants[i],depth:depth+1});
  }
  for(const node of nodes)if(node.kind==='ticket')for(const dep of node.record.dependsOn){
    const predecessor=byId.get(dep);if(predecessor)edges.push(edge(predecessor,node,'dependency'));
  }
  return result(nodes,edges,{minX:0,maxX:Math.max(160,maxX),minY:0,maxY:Math.max(100,y+16)});
}
const pad=n=>String(n).padStart(2,'0');
function calendarEntry(entry){
  if(!entry.timestamp)return entry;
  const d=new Date(entry.timestamp);
  const day=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const time=pad(d.getHours())+':'+pad(d.getMinutes());
  return {...entry,day,time,body:entry.content};
}
export function buildHistoryMap(entries,{org=null,anchor=null,scope='all',calendarOrigin=null}={}){
  const sorted=entries.map(calendarEntry).sort((a,b)=>a.day.localeCompare(b.day)||(a.timestamp&&b.timestamp?Date.parse(a.timestamp)-Date.parse(b.timestamp):a.time.localeCompare(b.time))||a.id.localeCompare(b.id));
  const earliest=sorted.length?dayNumber(sorted[0].day):dayNumber('1970-01-01');
  const first=calendarOrigin!==null?Math.min(earliest===dayNumber('1970-01-01')&&!sorted.length?calendarOrigin:earliest,calendarOrigin):earliest;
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
