/** Screen-space semantic labels; no scene mutation, DOM or Canvas2D dependency.
 * Identity is packed before optional detail, so zoom never trades a name for metadata.
 */
const priority={company:1,department:2,team:3,person:4};
const kinds={company:'Company',department:'Department',team:'Team',person:'Person'};
const companyTypes={internal:'Internal company',vendor:'Vendor',contractor:'Contractor',partner:'Partner'};
const childNames={company:['department','departments'],department:['team','teams'],team:['person','people']};
const identityRadius={department:8,team:9,person:6};

// CSS-pixel radii, not global zoom percentages. Tune against rendered evidence.
const contextRadius=16,deepRadius=28;
function semanticDetails(node,r,showWork){
  if(r<contextRadius)return [];
  const kind=node.kind==='company'?(companyTypes[node.organizationType]??kinds.company):kinds[node.kind];
  const children=childNames[node.kind];
  const count=Number.isInteger(node.childCount)&&children?`${node.childCount} ${children[node.childCount===1?0:1]}`:null;
  const context=[kind,count].filter(Boolean).join(' · ');
  const deep=r>=deepRadius?[node.parentName,showWork&&node.openWork?`${node.openWork} open`:null].filter(Boolean).join(' · '):'';
  return [context,deep].filter(Boolean);
}

export function labelCandidates(nodes,camera,selectedId,width,height,showWork=false){
  const groups=[[],[],[],[],[]];
  for(const node of nodes){
    const selected=node.id===selectedId,p=camera.worldToScreen(node.x,node.y);
    const r=Math.max(2,node.radius*camera.scale);
    if(p.x<0||p.x>width||p.y<0||p.y>height)continue;
    if(!selected&&(node.opacity??1)<.45)continue;
    if(!selected&&node.kind!=='company'&&r<(identityRadius[node.kind]??6))continue;
    groups[selected?0:priority[node.kind]??4].push({node,x:p.x,y:p.y+r+5,aboveY:p.y-r-23,selected,text:node.name,details:semanticDetails(node,r,showWork)});
  }
  return groups.flat();
}

// Ellipsize in code points; never use Canvas2D maxWidth to squeeze glyphs.
function fitText(text,maxWidth,measure){
  if(measure(text)<=maxWidth)return text;
  if(measure('…')>maxWidth)return '';
  const chars=Array.from(text);let lo=0,hi=chars.length;
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(measure(chars.slice(0,mid).join('')+'…')<=maxWidth)lo=mid;else hi=mid-1;}
  return chars.slice(0,lo).join('').trimEnd()+'…';
}

/** measure(text, kind) returns the width in the actual screen-space font. */
export function packLabels(candidates,width,height,measure){
  const cells=new Map(),cell=32,accepted=[],budget=Math.max(1,Math.min(350,Math.floor(width*height/2200)));
  const maxWidth=Math.min(160,width-8);
  if(maxWidth<=0)return accepted;
  const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  function reserve(box){
    if(box.left<0||box.right>width||box.top<0||box.bottom>height)return false;
    const keys=[];
    for(let y=Math.floor(box.top/cell);y<=Math.floor(box.bottom/cell);y++)for(let x=Math.floor(box.left/cell);x<=Math.floor(box.right/cell);x++){
      const key=x+','+y;keys.push(key);
      if((cells.get(key)??[]).some(other=>overlap(box,other)))return false;
    }
    for(const key of keys){if(!cells.has(key))cells.set(key,[]);cells.get(key).push(box);}
    return true;
  }
  function row(text,kind,x,y){
    if(!text)return null;
    const fitted=fitText(text,maxWidth,t=>measure(t,kind));
    if(!fitted)return null;
    const w=measure(fitted,kind)+8,h=kind==='identity'?20:17;
    x=Math.max(w/2,Math.min(width-w/2,x));
    const box={left:x-w/2,right:x+w/2,top:y-2,bottom:y-2+h};
    return reserve(box)?{text:fitted,kind,x,y,box}:null;
  }
  // Selection and company landmarks are first, then the remaining hierarchy.
  for(const label of candidates){
    if(accepted.length>=budget)break;
    let line=row(label.text??label.node.name,'identity',label.x,label.y),above=false;
    if(!line&&label.y+18>height&&Number.isFinite(label.aboveY)){
      line=row(label.text??label.node.name,'identity',label.x,label.aboveY);above=true;
    }
    if(line)accepted.push({...label,text:line.text,x:line.x,y:line.y,box:line.box,lines:[line],above});
  }
  // Optional metadata has a separate bounded row budget. It never evicts identity.
  let remaining=Math.min(700,Math.floor(width*height/4000));
  for(const label of accepted){
    if(remaining<=0)break;
    if(label.above)continue;
    for(const text of label.details??[]){
      if(remaining<=0)break;
      const line=row(text,'detail',label.x,label.box.bottom+2);
      if(!line)break; // No orphaned deeper detail if the preceding row did not fit.
      label.lines.push(line);remaining--;
      label.box={left:Math.min(label.box.left,line.box.left),right:Math.max(label.box.right,line.box.right),top:label.box.top,bottom:line.box.bottom};
    }
  }
  return accepted;
}
