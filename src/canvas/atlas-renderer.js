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
function fitContextText(c,value,width){
  if(width<12)return '';
  if(c.measureText(value).width<=width)return value;
  // Keep the leaf of a hierarchy visible; trim the leading ancestors first.
  const parts=value.split(' › ');
  while(parts.length>1){
    parts.shift();const tail='… › '+parts.join(' › ');
    if(c.measureText(tail).width<=width)return tail;
  }
  const leaf=parts[0];if(c.measureText(leaf).width<=width)return leaf;
  let lo=0,hi=Math.min(leaf.length,160);
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(c.measureText(leaf.slice(0,mid)+'…').width<=width)lo=mid;else hi=mid-1;}
  return lo?leaf.slice(0,lo)+'…':'';
}

/** Context belongs to the left of the chronological marker, not to another
 * graph node. Paint only bounded, actually visible targets; all explicit
 * references remain available in the keyboard-accessible reader. */
function paintHistoryContexts(c,notes,world,scale,width,height,theme,alphaFor,reserved,labelBoxes,selectedId){
  const hits=[],spacing=scale*dayWidth;
  if(spacing<48)return hits;
  const obstacles=[...reserved,...labelBoxes];
  const markerBoxes=notes.map(node=>{const p=world(node.x,node.y);return {left:p.x-12,right:p.x+12,top:p.y-14,bottom:p.y+14};});
  const visible=(box)=>box.left>=2&&box.right<=width-2&&box.top>=2&&box.bottom<=height-2;
  for(const node of notes){
    const refs=node.contexts??[];if(!refs.length)continue;
    const p=world(node.x,node.y);
    // At overview zoom use a compact identity glyph; reveal names and then
    // relative paths as there is room. Do not spread adjacent day columns.
    const detailed=scale>=.72||node.id===selectedId;
    const count=detailed?Math.min(2,refs.length):1;
    const textAlpha=node.id===selectedId?1:clamp01((scale-.72)/.25);
    for(let i=0;i<count;i++){
      const ref=refs[i],y=p.y+(i-(count-1)/2)*18,x=p.x-25;
      const marker={left:x-7,right:x+7,top:y-8,bottom:y+8};
      if(!visible(marker)||reserved.some(b=>intersects(marker,b)))continue;
      if(obstacles.some(b=>intersects(marker,b))||markerBoxes.some(b=>intersects(marker,b)))continue;
      c.globalAlpha=alphaFor(node)*clamp01((spacing-48)/16);
      if(c.globalAlpha<=0)continue;
      c.strokeStyle=theme.edge;line(c,{x:x+6,y},{x:p.x-9,y:p.y});
      paintNodeGlyph(c,ref,x,y,4.5,theme);
      let box=marker;
      if(detailed&&textAlpha>0){
        const right=x-9;
        // The first calendar column has no preceding day to protect. Use
        // its otherwise empty left-hand space, even at ordinary zoom.
        const budget=node.x===0?270:Math.min(270,spacing-16);
        let left=Math.max(4,p.x-budget);
        const band={left,right,top:y-8,bottom:y+8};
        for(const other of [...obstacles,...markerBoxes])if(intersects(band,other))left=Math.max(left,other.right+4);
        const available=right-left;
        const value=fitContextText(c,scale>=1||node.id===selectedId?ref.path:ref.name,available);
        if(value){
          c.globalAlpha=alphaFor(node)*textAlpha;
          c.textAlign='right';c.fillStyle=theme.label;c.fillText(value,right,y-7);c.textAlign='center';
          box={left:right-c.measureText(value).width-3,right:marker.right,top:marker.top,bottom:marker.bottom};
        }
      }
      hits.push({noteId:node.id,ref:ref.ref,box});
      obstacles.push(box);labelBoxes.push(box);
    }
    if(detailed&&refs.length>count&&textAlpha>0){
      const value='+'+(refs.length-count),x=p.x-25,y=p.y+24;
      const box={left:x-c.measureText(value).width/2-2,right:x+c.measureText(value).width/2+2,top:y-2,bottom:y+14};
      if(visible(box)&&![...obstacles,...markerBoxes].some(b=>intersects(box,b))){
        c.globalAlpha=alphaFor(node)*textAlpha;c.fillStyle=theme.muted;c.fillText(value,x,y);
        obstacles.push(box);labelBoxes.push(box);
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
    // Context labels may extend 270 CSS pixels left of their marker.
    const notes=index.query(bounds,280/scale),labelBoxes=[];
    for(const node of notes){
      const p=world(node.x,node.y),timelinePoint=world(node.x,0),chosen=node.id===selectedId;
      c.globalAlpha=alphaFor(node);c.strokeStyle=theme.edge;line(c,timelinePoint,p);
      const r=chosen?7+7*focus:Math.max(3,Math.min(6,scale*8));
      paintNodeGlyph(c,node,p.x,p.y,r,theme);
      if(chosen){setSelectedAnchor(p,r+7);c.strokeStyle=theme.selection;c.beginPath();c.arc(p.x,p.y,r+5,0,Math.PI*2);c.stroke();}
      if(spacing>=105||chosen){
        c.textAlign='left';
        const text=(value,y,max=Infinity)=>{
          const x=p.x+12+(chosen?7*focus:0),box={left:x-2,right:x+Math.min(max,c.measureText(value).width)+2,top:y-2,bottom:y+16};
          labelBoxes.push(box);if(chosen)include(box);
          if(Number.isFinite(max))c.fillText(value,x,y,max);else c.fillText(value,x,y);
        };
        c.fillStyle=theme.muted;text(node.record.time,p.y-15);
        c.fillStyle=chosen?theme.selection:theme.label;text(short(node.name,36),p.y,Math.max(60,Math.min(200,spacing-20)));
        if(scale>=1.5){c.fillStyle=theme.muted;text(short(node.record.body,48),p.y+18,Math.min(240,spacing-16));}
        c.textAlign='center';
      }
    }
    const referenceRegions=paintHistoryContexts(c,notes,world,scale,width,height,theme,alphaFor,reserved,labelBoxes,selectedId);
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
