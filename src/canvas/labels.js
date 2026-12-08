/** Screen-space label packing, independent of Canvas2D and the domain.
 * Priority passes are O(n), with bounded spatial cells and a screen-area budget.
 */
const priority={company:1,department:2,team:3,person:4};
export function labelCandidates(nodes,camera,selectedId,width,height,showWork=false){
  const groups=[[],[],[],[],[]];
  for(const node of nodes){
    const selected=node.id===selectedId,p=camera.worldToScreen(node.x,node.y);
    const r=Math.max(2,node.radius*camera.scale);
    if(p.x<-100||p.x>width+100||p.y<-20||p.y>height+20)continue;
    if(!selected&&(node.opacity??1)<.45)continue;
    if(!selected&&r<(node.kind==='company'?6:node.kind==='department'?8:node.kind==='team'?9:6))continue;
    groups[selected?0:priority[node.kind]??4].push({node,x:p.x,y:p.y+r+5,selected,text:(node.organizationType&&node.organizationType!=='internal'?node.name+' · '+node.organizationType:node.name)+(showWork&&node.openWork?' · '+node.openWork+' open':'')});
  }
  return groups.flat();
}
export function packLabels(candidates,width,height,measure){
  const cells=new Map(),cell=32,accepted=[],budget=Math.max(1,Math.min(350,Math.floor(width*height/2200)));
  for(const label of candidates){
    if(accepted.length>=budget)break;
    const w=Math.min(160,measure(label.text??label.node.name))+8;
    const box={left:label.x-w/2,right:label.x+w/2,top:label.y-2,bottom:label.y+16};
    if(box.right<0||box.left>width||box.bottom<0||box.top>height)continue;
    const keys=[];
    let blocked=false;
    for(let y=Math.floor(box.top/cell);y<=Math.floor(box.bottom/cell);y++){
      for(let x=Math.floor(box.left/cell);x<=Math.floor(box.right/cell);x++){
        const key=x+','+y;keys.push(key);
        for(const other of cells.get(key)??[]){
          if(box.left<other.right&&box.right>other.left&&box.top<other.bottom&&box.bottom>other.top){blocked=true;break;}
        }
      }
    }
    if(blocked)continue;
    accepted.push({...label,box});
    for(const key of keys){if(!cells.has(key))cells.set(key,[]);cells.get(key).push(box);}
  }
  return accepted;
}
