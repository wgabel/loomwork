import {projectColor,ticketColor} from '../presentation/entity-colors.js';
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
export function buildProjectMap(org,projects){
  const nodes=[],edges=[],byId=new Map();
  let left=0,maxY=180;
  const columns=5;
  for(const project of projects){
    const items=org.work.inProject(project.id),count=items.length;
    const cols=Math.max(1,Math.min(columns,Math.ceil(Math.sqrt(count||1))));
    const width=Math.max(300,cols*190+60);
    const root={id:project.id,kind:'project',name:project.title,x:left+width/2,y:40,radius:29,record:project,color:projectColor(project),
      ...projectProgress(items),ownerName:org.get(project.ownerId).name};
    nodes.push(root);byId.set(root.id,root);
    for(let i=0;i<count;i++){
      const item=items[i],col=i%cols,row=Math.floor(i/cols);
      const n={id:item.id,kind:'ticket',name:item.title,x:root.x+(col-(cols-1)/2)*190,y:200+row*115,radius:11,record:item,color:ticketColor(org,item),blocked:org.work.isBlocked(item.id),assigneeName:org.get(item.assigneeId).name};
      nodes.push(n);byId.set(n.id,n);edges.push(edge(root,n));
      maxY=Math.max(maxY,n.y+50);
    }
    left+=width+80;
  }
  for(const node of nodes)if(node.kind==='ticket')for(const dep of node.record.dependsOn){
    const predecessor=byId.get(dep);if(predecessor)edges.push(edge(predecessor,node,'dependency'));
  }
  return result(nodes,edges,{minX:0,maxX:Math.max(300,left-80),minY:-45,maxY});
}
const pad=n=>String(n).padStart(2,'0');
function calendarEntry(entry){
  if(!entry.timestamp)return entry;
  const d=new Date(entry.timestamp);
  const day=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const time=pad(d.getHours())+':'+pad(d.getMinutes());
  return {...entry,day,time,body:entry.content};
}
export function buildHistoryMap(entries){
  const sorted=entries.map(calendarEntry).sort((a,b)=>a.day.localeCompare(b.day)||a.time.localeCompare(b.time)||(a.timestamp&&b.timestamp?Date.parse(a.timestamp)-Date.parse(b.timestamp):0)||a.id.localeCompare(b.id));
  const first=sorted.length?dayNumber(sorted[0].day):dayNumber('1970-01-01');
  const last=sorted.length?dayNumber(sorted.at(-1).day):first;
  const nodes=[],counts=new Map();
  let maxY=100;
  for(const note of sorted){
    const day=dayNumber(note.day),i=counts.get(day)??0;counts.set(day,i+1);
    const n={id:note.id,kind:note.kind,name:note.title,x:(day-first)*dayWidth,y:70+i*108,radius:8,record:note};
    nodes.push(n);maxY=Math.max(maxY,n.y+75);
  }
  return result(nodes,[],{minX:-110,maxX:(last-first)*dayWidth+130,minY:-75,maxY},{first,last,counts});
}
