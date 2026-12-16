import {dayWidth,dayAt} from './atlas-layout.js';
import {paintNodeGlyph} from './node-glyph.js';
import {labelCandidates,labelObstacles,projectMarkerRadius} from './labels.js';
import {packCanvasLabels,paintCanvasLabels} from './label-painter.js';
const monthNames=['January','February','March','April','May','June','July','August','September','October','November','December'];
const historyDateLabel=iso=>iso.slice(8,10)+'/'+monthNames[Number(iso.slice(5,7))-1];
const short=(text,n)=>text.length>n?text.slice(0,n-1)+'…':text;
function line(c,a,b){c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();}
function dot(c,x,y,r){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
const inside=(edge,b)=>edge.minX<=b.maxX&&edge.maxX>=b.minX&&edge.minY<=b.maxY&&edge.maxY>=b.minY;
const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const clamp01=n=>Math.max(0,Math.min(1,n));
function fitTagName(c,value,width){
  if(c.measureText(value).width<=width)return value;
  let lo=0,hi=Math.min(value.length,160);
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(c.measureText(value.slice(0,mid)+'…').width<=width)lo=mid;else hi=mid-1;}
  return lo?value.slice(0,lo)+'…':'';
}
const historyMarkerRadius=(scale,chosen,focus)=>chosen?9+7*focus:Math.max(3,Math.min(8,scale*10));
const historyTextX=(p,chosen,focus)=>p.x+16+(chosen?7*focus:0);
const historyHasPreview=scale=>scale>=1.15;

/** Explicit references are inline identity tags, never extra timeline nodes.
 * Keep actual painted hit rectangles and the note's original navigation.
 * At overview zoom retain compact glyphs rather than unreadable text. */
function paintHistoryTags(c,notes,world,scale,width,height,theme,alphaFor,reserved,labelBoxes,selectedId,focus,include){
  const hits=[],spacing=scale*dayWidth;
  if(spacing<48)return hits;
  const obstacles=[...reserved,...labelBoxes];
  const markerBoxes=notes.map(node=>{
    const p=world(node.x,node.y),r=historyMarkerRadius(scale,node.id===selectedId,focus)+5;
    return {left:p.x-r,right:p.x+r,top:p.y-r,bottom:p.y+r};
  });
  const free=box=>box.left>=2&&box.right<=width-2&&box.top>=2&&box.bottom<=height-2&&
    !obstacles.some(b=>intersects(box,b))&&!markerBoxes.some(b=>intersects(box,b));
  const add=(node,ref,box)=>{
    hits.push({noteId:node.id,ref:ref.ref,box});
    obstacles.push(box);labelBoxes.push(box);
    if(node.id===selectedId)include(box);
  };
  for(const node of notes){
    const refs=node.contexts??[];if(!refs.length)continue;
    const p=world(node.x,node.y),chosen=node.id===selectedId,alpha=alphaFor(node)*clamp01((spacing-48)/16);
    if(alpha<=0)continue;
    const detailed=scale>=.85||chosen;
    const x0=historyTextX(p,chosen,focus);
    const top=p.y+(detailed?19+19*clamp01((scale-.85)/.30):10);
    const right=Math.min(width-2,p.x+spacing-8,x0+320);
    let x=x0;
    const rowHeight=20,gap=5;
    if(!detailed){
      const box={left:x,right:x+14,top,bottom:top+14};
      if(free(box)){
        c.globalAlpha=alpha;paintNodeGlyph(c,refs[0],x+7,top+7,5,theme);add(node,refs[0],box);
      }
      continue;
    }
    let painted=0;
    const limit=Math.min(2,refs.length);
    for(let i=0;i<limit;i++){
      const ref=refs[i],remaining=right-x;
      const budget=i===0&&limit>1?Math.max(remaining/2,remaining-70-gap):remaining;
      const value=fitTagName(c,ref.name,budget-28);
      if(!value)break;
      const w=c.measureText(value).width+28;
      const box={left:x,right:x+w,top,bottom:top+rowHeight};
      if(!free(box))break;
      c.globalAlpha=alpha*.22;c.fillStyle=ref.color??theme.muted;
      c.beginPath();c.roundRect(x,top,w,rowHeight,rowHeight/2);c.fill();
      c.globalAlpha=alpha;paintNodeGlyph(c,ref,x+10,top+rowHeight/2,4.5,theme);
      c.fillStyle=theme.label;c.textAlign='left';c.fillText(value,x+19,top+3);
      c.textAlign='center';add(node,ref,box);painted++;x+=w+gap;
    }
    if(painted&&refs.length>painted){
      const value='+'+(refs.length-painted),w=c.measureText(value).width+8;
      const box={left:x,right:x+w,top,bottom:top+rowHeight};
      if(box.right<=right&&free(box)){
        c.globalAlpha=alpha;c.fillStyle=theme.muted;c.textAlign='left';c.fillText(value,x+4,top+3);c.textAlign='center';
        obstacles.push(box);labelBoxes.push(box);if(chosen)include(box);
      }
    }
  }
  c.globalAlpha=1;c.textAlign='center';
  return hits;
}

export function drawAtlas(c,scene,index,camera,selectedId,width,height,dpr,theme,kind,{motion=null,now=performance.now(),reducedMotion=false,reserved=[],resolveOverlay=null,resolveReferences=null,focusProgress=0}={}){
  c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=theme.background;c.fillRect(0,0,width,height);
  if(!scene){motion?.reset();resolveOverlay?.(null,[]);resolveReferences?.([]);return;}
  const scale=camera.scale,bounds=camera.bounds(width,height),world=(x,y)=>camera.worldToScreen(x,y);
  c.font=theme.font;c.textAlign='center';c.textBaseline='top';c.lineWidth=1;
  let selectedAnchor=null;
  const focus=Math.max(0,Math.min(1,focusProgress)),alphaFor=node=>node?.id===selectedId?1:1-.72*focus;
  const include=box=>{if(selectedAnchor)selectedAnchor={left:Math.min(selectedAnchor.left,box.left),top:Math.min(selectedAnchor.top,box.top),right:Math.max(selectedAnchor.right,box.right),bottom:Math.max(selectedAnchor.bottom,box.bottom)};};
  const setSelectedAnchor=(p,r)=>{if(p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height)selectedAnchor={left:p.x-r,top:p.y-r,right:p.x+r,bottom:p.y+r};};
  if(kind==='notes'){
    motion?.reset();
    const a=world(bounds.minX,0),b=world(bounds.maxX,0);
    c.globalAlpha=1-.6*focus;c.strokeStyle=theme.edge;line(c,a,b);
    // Calendar dates retain real spacing, including days with no notes.
    const spacing=scale*dayWidth,step=spacing>=58?1:spacing>=10?7:30;
    // Full month names are wider than numeric dates. Keep tick positions, but
    // thin labels deterministically at overview zoom to avoid overlap.
    const labelWidth=Math.max(...monthNames.map(month=>c.measureText('28/'+month).width))+8;
    const labelEvery=Math.max(1,Math.ceil(labelWidth/Math.max(1,spacing*step)));
    const start=Math.max(0,Math.floor(bounds.minX/dayWidth)),end=Math.min(scene.last-scene.first,Math.ceil(bounds.maxX/dayWidth));
    for(let offset=Math.floor(start/step)*step;offset<=end;offset+=step){
      const p=world(offset*dayWidth,0),date=dayAt(scene.first+offset);
      c.fillStyle=theme.muted;dot(c,p.x,p.y,2);
      if((offset/step)%labelEvery===0){
        c.textBaseline='bottom';c.fillText(historyDateLabel(date),p.x,p.y-8);c.textBaseline='top';
      }
    }
    // Inline tags may extend beyond the marker into the note's text lane.
    const notes=index.query(bounds,340/scale),labelBoxes=[];
    for(const node of notes){
      const p=world(node.x,node.y),timelinePoint=world(node.x,0),chosen=node.id===selectedId;
      c.globalAlpha=alphaFor(node);c.strokeStyle=theme.edge;line(c,timelinePoint,p);
      const r=historyMarkerRadius(scale,chosen,focus);
      paintNodeGlyph(c,node,p.x,p.y,r,theme);
      if(chosen){setSelectedAnchor(p,r+7);c.strokeStyle=theme.selection;c.beginPath();c.arc(p.x,p.y,r+5,0,Math.PI*2);c.stroke();}
      if(spacing>=105||chosen){
        c.textAlign='left';
        const x=historyTextX(p,chosen,focus);
        const text=(value,y,max=Infinity)=>{
          const box={left:x-2,right:x+Math.min(max,c.measureText(value).width)+2,top:y-2,bottom:y+16};
          labelBoxes.push(box);if(chosen)include(box);
          if(Number.isFinite(max))c.fillText(value,x,y,max);else c.fillText(value,x,y);
        };
        const timeX=p.x-r-10,timeY=p.y-7,timeWidth=c.measureText(node.record.time).width;
        const timeBox={left:timeX-timeWidth-2,right:timeX+2,top:timeY-2,bottom:timeY+16};
        if(timeBox.left>=2){
          c.textAlign='right';c.fillStyle=theme.muted;c.fillText(node.record.time,timeX,timeY);
          labelBoxes.push(timeBox);if(chosen)include(timeBox);
        }
        c.textAlign='left';c.font='600 '+theme.font;
        c.fillStyle=chosen?theme.selection:theme.label;text(short(node.name,36),p.y-7,Math.max(40,Math.min(200,spacing-74)));
        c.font=theme.font;
        if(historyHasPreview(scale)){c.fillStyle=theme.muted;text(short(node.record.body,48),p.y+18,Math.min(240,spacing-24));}
        c.textAlign='center';
      }
    }
    const referenceRegions=paintHistoryTags(c,notes,world,scale,width,height,theme,alphaFor,reserved,labelBoxes,selectedId,focus,include);
    c.globalAlpha=1;resolveOverlay?.(selectedAnchor,labelBoxes);
    resolveReferences?.(referenceRegions);
    return;
  }
  const visible=index.query(bounds,130/scale).filter(n=>n.kind==='project'||n.kind==='structure'||scale>=.18||n.id===selectedId);
  // Containment and dependency remain visually different; dependency edges appear at detail zoom.
  c.globalAlpha=1-.72*focus;c.strokeStyle=theme.edge;c.beginPath();
  for(const edge of scene.edges)if(edge.kind==='hierarchy'&&scale>=.18&&inside(edge,bounds)){
    const a=world(edge.from.x,edge.from.y),b=world(edge.to.x,edge.to.y);c.moveTo(a.x,a.y);
    if(edge.from.kind==='project'&&edge.to.kind==='ticket'){
      const trunk=world(edge.from.x+65,edge.to.y-38);c.lineTo(trunk.x,a.y);c.lineTo(trunk.x,trunk.y);c.lineTo(b.x,trunk.y);
    }else if(edge.from.kind==='structure'&&edge.to.kind==='structure')c.lineTo(a.x,b.y);
    else if(edge.from.kind==='structure'&&edge.to.kind==='project')c.lineTo(a.x,b.y);
    c.lineTo(b.x,b.y);
  }
  c.stroke();
  if(scale>=.65){
    c.strokeStyle='#f3c879';c.setLineDash([4,5]);c.beginPath();
    for(const edge of scene.edges)if(edge.kind==='dependency'&&inside(edge,bounds)){const a=world(edge.from.x,edge.from.y),b=world(edge.to.x,edge.to.y);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);}
    c.stroke();c.setLineDash([]);
  }
  for(const node of visible){
    const p=world(node.x,node.y),chosen=node.id===selectedId,r=projectMarkerRadius(node,scale),alpha=alphaFor(node);
    c.globalAlpha=alpha;
    if(node.kind==='structure')c.globalAlpha=.72*alpha;
    paintNodeGlyph(c,node,p.x,p.y,r,theme);
    c.globalAlpha=alpha;
    if(chosen){setSelectedAnchor(p,r+8);c.strokeStyle=theme.selection;c.lineWidth=2;c.beginPath();c.arc(p.x,p.y,r+6,0,Math.PI*2);c.stroke();c.lineWidth=1;}
  }
  c.globalAlpha=1;motion?.beginFrame(now,{reducedMotion});
  const candidates=labelCandidates(visible,camera,selectedId,width,height,false,motion);
  const obstacles=labelObstacles(visible,camera,selectedId);
  const labels=packCanvasLabels(c,candidates,width,height,theme,{reserved,obstacles});
  for(const label of labels)if(label.selected)include(label.box);
  const overlay=resolveOverlay?.(selectedAnchor,labels.flatMap(label=>label.lines.map(line=>line.box)))??null;
  paintCanvasLabels(c,labels,theme,{motion,overlay,alphaFor});
  motion?.endFrame();
}
