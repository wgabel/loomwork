import {pinMarkerBounds} from './pin-marker.js';
import {semanticLevel} from './label-motion.js';
import {workStatusText} from '../presentation/work-status.js';

/** Screen-space semantic labels; no scene mutation, DOM or Canvas2D dependency.
 * Identity is packed before optional detail, so zoom never trades a name for metadata.
 */
// Spatial priority depends only on structural position / marker size.
const isRoot=n=>n.root===true;
const identityThreshold=n=>n.kind==='project'||isRoot(n)?0:n.kind==='ticket'?6:n.radius>=22?8:n.radius>=13?9:6;
const labelPriority=n=>n.kind==='project'||isRoot(n)?1:n.kind==='ticket'||n.radius>=22?2:n.radius>=13?3:4;

function semanticDetails(node,level,showWork,selected){
  if(level<2)return [];
  if(node.kind==='project')return [
    node.done+' of '+node.total+(node.total===1?' ticket done':' tickets done'),
    level>=3&&node.ownerName?'Owner: '+node.ownerName:''
  ].filter(Boolean);
  if(node.kind==='ticket')return [
    workStatusText(node.record.status,node.blocked),
    level>=3&&node.assigneeName?'Assigned: '+node.assigneeName:''
  ].filter(Boolean);
  // Structure ancestry and expanded child counts are already conveyed by
  // the graph; keep detailed values in the inspector. Only selected work
  // counts are worth a secondary row, when that overlay is enabled.
  return selected&&showWork&&node.openWork?[node.openWork+' open']:[];
}

/** Presentation-only scope. Root/major landmarks remain recognizable;
 * the selected branch's path and immediate children are preferentially read.
 * No global traversal or domain query runs in the frame loop. */
export function structureDisclosure(scene,selectedId,active,hoveredId=null){
  const selected=scene.byId.get(selectedId),anchor=active&&selected&&!selected.root?(selected.childCount?selected:scene.byId.get(selected.parentId)):null;
  const path=new Set();
  for(let n=anchor;n&&!path.has(n.id);n=scene.byId.get(n.parentId))path.add(n.id);
  const local=n=>path.has(n.id)||(anchor!==null&&n.parentId===anchor?.id);
  const landmark=n=>n.root||n.depth===1;
  return {
    hoveredId,
    threshold:n=>n.root||path.has(n.id)?0:n.depth===1?8:local(n)?(n.childCount?9:12):anchor?Infinity:n.childCount?20:18,
    emphasis:n=>!anchor||landmark(n)||local(n)||n.id===selectedId||n.id===hoveredId?1:.58,
    pin:n=>n.id===selectedId||n.id===hoveredId,
    priority:n=>local(n)?2:landmark(n)?1:3
  };
}

/** Screen-space cap protects visual hierarchy without changing packing or
 * world coordinates. Use the same geometry for labels, rendering and picking. */
export function structureMarkerRadius(node,scale,table=0){
  const cap=node.root?34:node.depth===1?26:node.depth===2?19:12;
  const natural=node.radius*scale,spatial=Math.min(cap,natural);
  return Math.max(2*(node.opacity??1),spatial+(natural-spatial)*table);
}

// Include the actually drawn selection/external outline, with a small safety margin.
export const projectMarkerRadius=(node,scale)=>Math.max(3,Math.min(48,node.radius*scale));
function markerRadius(node,camera,selectedId,disclosure=null){
  if(node.kind==='project'||node.kind==='ticket'){
    const r=projectMarkerRadius(node,camera.scale);
    return r+(node.id===selectedId?7:node.kind==='project'||(node.blocked&&node.record.status!=='done'&&r>=5)?4:1);
  }
  const r=disclosure?structureMarkerRadius(node,camera.scale):Math.max(node.radius*camera.scale,2*(node.opacity??1));
  return r+(node.id===selectedId?6:node.secondaryRoot?5:1);
}

/** Quiet presence marks: square for projects, circle for history. Counts
 * themselves use the existing semantic label budget at detail zoom. */
export function contextMarkerBounds(node,point,radius){
  if(!node.contextCounts||radius<5)return [];
  const kinds=['projects','history'].filter(kind=>node.contextCounts[kind]);
  return kinds.map((kind,i)=>({kind,left:point.x+radius+4,top:point.y-5+i*11,right:point.x+radius+12,bottom:point.y+3+i*11}));
}

/** All visible markers, including those without an eligible name, are obstacles. */
export function labelObstacles(nodes,camera,selectedId,disclosure=null){
  const boxes=[];
  for(const node of nodes){
    if((node.opacity??1)<.45&&node.id!==selectedId)continue;
    const p=camera.worldToScreen(node.x,node.y),r=markerRadius(node,camera,selectedId,disclosure);
    boxes.push({left:p.x-r,top:p.y-r,right:p.x+r,bottom:p.y+r});
    const radius=disclosure?structureMarkerRadius(node,camera.scale):Math.max(node.radius*camera.scale,2*(node.opacity??1));
    const pin=(!disclosure||disclosure.pin(node))&&pinMarkerBounds(node,p,radius);
    if(pin)boxes.push(pin);
    if(node.contextCounts&&(!disclosure||disclosure.emphasis(node)===1))boxes.push(...contextMarkerBounds(node,p,radius));
  }
  return boxes;
}

export function labelCandidates(nodes,camera,selectedId,width,height,showWork=false,motion=null,disclosure=null){
  const groups=[[],[],[],[],[]];
  for(const node of nodes){
    const selected=node.id===selectedId,p=camera.worldToScreen(node.x,node.y);
    const r=Math.max(2,node.radius*camera.scale);
    if(p.x<0||p.x>width||p.y<0||p.y>height)continue;
    if(!selected&&(node.opacity??1)<.45)continue;
    const threshold=disclosure?disclosure.threshold(node):identityThreshold(node);
    const level=motion?motion.eligibility(node.id,r,threshold):semanticLevel(r,threshold);
    // Selection makes a name eligible, but cannot create natural zoom history.
    const hovered=disclosure?.hoveredId===node.id;
    if(!selected&&!hovered&&level===0)continue;
    const marker=markerRadius(node,camera,selectedId,disclosure);
    groups[selected?0:hovered?1:disclosure?disclosure.priority(node):labelPriority(node)].push({node,x:p.x,y:p.y+marker+5,aboveY:p.y-marker-23,centerY:p.y,marker,selected,text:node.name,details:semanticDetails(node,level,showWork,selected),previousPlacement:motion?.previousPlacement(node.id)});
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

/** measure(text, kind) returns the width in the actual screen-space font.
 * Optional obstacles and shell exclusions are CSS-pixel rectangles. Seed the
 * same bounded grid with these before reserving any identity or detail row.
 */
export function packLabels(candidates,width,height,measure,{reserved=[],obstacles=[]}={}){
  const cells=new Map(),cell=32,accepted=[],anchors=new Set(),budget=Math.max(1,Math.min(350,Math.floor(width*height/2200)));
  const maxWidth=Math.min(160,width-8);
  if(maxWidth<=0)return accepted;
  const overlap=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
  function keys(box){
    const result=[];
    for(let y=Math.floor(box.top/cell);y<=Math.floor(box.bottom/cell);y++)for(let x=Math.floor(box.left/cell);x<=Math.floor(box.right/cell);x++)result.push(x+','+y);
    return result;
  }
  function insert(box,covered){
    for(const key of covered){if(!cells.has(key))cells.set(key,[]);cells.get(key).push(box);}
  }
  for(const source of [...reserved,...obstacles]){
    const box={left:Math.max(0,source.left),top:Math.max(0,source.top),right:Math.min(width,source.right),bottom:Math.min(height,source.bottom)};
    if(box.left<box.right&&box.top<box.bottom)insert(box,keys(box));
  }
  function reserve(box){
    if(box.left<0||box.right>width||box.top<0||box.bottom>height)return false;
    const covered=keys(box);
    if(covered.some(key=>(cells.get(key)??[]).some(other=>overlap(box,other))))return false;
    insert(box,covered);return true;
  }
  function prepare(text,kind){
    if(!text)return null;
    const fitted=fitText(text,maxWidth,t=>measure(t,kind));
    return fitted?{text:fitted,kind,w:measure(fitted,kind)+8,h:kind==='identity'?20:17}:null;
  }
  function row(spec,x,y,align='center'){
    if(!spec)return null;
    const {text,kind,w,h}=spec;
    if(align==='center')x=Math.max(w/2,Math.min(width-w/2,x));
    else x+=align==='left'?w/2:-w/2;
    const box={left:x-w/2,right:x+w/2,top:y-2,bottom:y-2+h};
    return reserve(box)?{text,kind,x,y,box}:null;
  }
  // Stable priority, one identity per coincident anchor. Try only four nearby
  // slots, never an unbounded search or an offset in world space.
  for(const label of candidates){
    if(accepted.length>=budget)break;
    const key=Number.isFinite(label.centerY)?label.x+','+label.centerY:null;
    if(key!==null&&anchors.has(key))continue;
    const spec=prepare(label.text??label.node.name,'identity');
    if(!spec)continue;
    const slots=[['below',label.x,label.y,'center']];
    if(Number.isFinite(label.aboveY))slots.push(['above',label.x,label.aboveY,'center']);
    if(Number.isFinite(label.marker)){
      const y=label.centerY-8;
      slots.push(['left',label.x-label.marker-5,y,'right'],['right',label.x+label.marker+5,y,'left']);
    }
    // Stick to the last rendered slot as long as it remains collision-free.
    // The fallback order and selected/company priority remain deterministic.
    const previousIndex=slots.findIndex(slot=>slot[0]===label.previousPlacement);
    if(previousIndex>0)slots.unshift(...slots.splice(previousIndex,1));
    for(const [placement,x,y,align] of slots){
      const line=row(spec,x,y,align);
      if(!line)continue;
      if(key!==null)anchors.add(key);
      accepted.push({...label,text:line.text,x:line.x,y:line.y,box:line.box,lines:[line],placement,above:placement==='above',detailX:align==='center'?line.x:x,align});
      break;
    }
  }
  // Optional metadata has a separate bounded row budget. It never evicts identity.
  let remaining=Math.min(700,Math.floor(width*height/4000));
  for(const label of accepted){
    if(remaining<=0)break;
    if(label.above)continue;
    for(const text of label.details??[]){
      if(remaining<=0)break;
      const line=row(prepare(text,'detail'),label.detailX,label.box.bottom+2,label.align);
      if(!line)break;
      label.lines.push(line);remaining--;
      label.box={left:Math.min(label.box.left,line.box.left),right:Math.max(label.box.right,line.box.right),top:label.box.top,bottom:line.box.bottom};
    }
  }
  return accepted;
}

/** A contextual overlay may reclaim space from other labels. Preserve only a
 * contiguous prefix of each label, so no detail remains without its identity.
 */
export function labelLinesOutside(label,overlay){
  if(!overlay)return label.lines;
  const blocked=label.lines.findIndex(({box})=>box.left<overlay.right&&box.right>overlay.left&&box.top<overlay.bottom&&box.bottom>overlay.top);
  return blocked<0?label.lines:label.lines.slice(0,blocked);
}
