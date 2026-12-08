import {dayWidth,dayAt} from './atlas-layout.js';
import {packLabels} from './labels.js';
const short=(text,n)=>text.length>n?text.slice(0,n-1)+'…':text;
function line(c,a,b){c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();}
function dot(c,x,y,r){c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();}
function diamond(c,x,y,r){c.beginPath();c.moveTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.lineTo(x-r,y);c.closePath();c.fill();}
const inside=(edge,b)=>edge.minX<=b.maxX&&edge.maxX>=b.minX&&edge.minY<=b.maxY&&edge.maxY>=b.minY;
export function drawAtlas(c,scene,index,camera,selectedId,width,height,dpr,theme,kind){
  c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=theme.background;c.fillRect(0,0,width,height);
  if(!scene)return;
  const scale=camera.scale,bounds=camera.bounds(width,height),world=(x,y)=>camera.worldToScreen(x,y);
  c.font=theme.font;c.textAlign='center';c.textBaseline='top';c.lineWidth=1;
  if(kind==='notes'){
    const a=world(bounds.minX,0),b=world(bounds.maxX,0);
    c.strokeStyle=theme.edge;line(c,a,b);
    // Calendar dates retain real spacing, including days with no notes.
    const spacing=scale*dayWidth,step=spacing>=58?1:spacing>=10?7:30;
    const start=Math.max(0,Math.floor(bounds.minX/dayWidth)),end=Math.min(scene.last-scene.first,Math.ceil(bounds.maxX/dayWidth));
    for(let offset=Math.floor(start/step)*step;offset<=end;offset+=step){
      const p=world(offset*dayWidth,0),date=dayAt(scene.first+offset);
      c.fillStyle=theme.muted;dot(c,p.x,p.y,2);
      c.textBaseline='bottom';c.fillText(date.slice(5).replace('-','/'),p.x,p.y-8);c.textBaseline='top';
    }
    const notes=index.query(bounds,150/scale);
    for(const node of notes){
      const p=world(node.x,node.y),anchor=world(node.x,0),chosen=node.id===selectedId;
      c.strokeStyle=theme.edge;line(c,anchor,p);
      c.fillStyle=node.kind==='decision'?'#f3c879':'#8eafff';
      const r=chosen?7:Math.max(3,Math.min(6,scale*8));
      if(node.kind==='decision')diamond(c,p.x,p.y,r);else dot(c,p.x,p.y,r);
      if(chosen){c.strokeStyle=theme.selection;c.beginPath();c.arc(p.x,p.y,r+5,0,Math.PI*2);c.stroke();}
      if(spacing>=105||chosen){
        c.textAlign='left';c.fillStyle=theme.muted;c.fillText(node.record.time,p.x+12,p.y-15);
        c.fillStyle=chosen?theme.selection:theme.label;c.fillText(short(node.name,36),p.x+12,p.y,Math.max(60,Math.min(200,spacing-20)));
        if(scale>=1.5){c.fillStyle=theme.muted;c.fillText(short(node.record.body,48),p.x+12,p.y+18,Math.min(240,spacing-16));}
        c.textAlign='center';
      }
    }
    return;
  }
  const visible=index.query(bounds,130/scale).filter(n=>n.kind==='project'||scale>=.18||n.id===selectedId);
  const candidates=[];
  // Containment and dependency remain visually different; dependency edges appear at detail zoom.
  c.strokeStyle=theme.edge;c.beginPath();
  for(const edge of scene.edges)if(edge.kind==='hierarchy'&&scale>=.18&&inside(edge,bounds)){
    const a=world(edge.from.x,edge.from.y),b=world(edge.to.x,edge.to.y);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);
  }
  c.stroke();
  if(scale>=.65){
    c.strokeStyle='#f3c879';c.setLineDash([4,5]);c.beginPath();
    for(const edge of scene.edges)if(edge.kind==='dependency'&&inside(edge,bounds)){const a=world(edge.from.x,edge.from.y),b=world(edge.to.x,edge.to.y);c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);}
    c.stroke();c.setLineDash([]);
  }
  for(const node of visible){
    const p=world(node.x,node.y),chosen=node.id===selectedId,r=Math.max(3,Math.min(48,node.radius*scale));
    if(node.kind==='project'){
      c.fillStyle=node.color;c.globalAlpha=.22;dot(c,p.x,p.y,r);c.globalAlpha=1;
      c.strokeStyle=node.color;c.lineWidth=1.5;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.stroke();
      c.lineWidth=3;c.strokeStyle=node.color;c.beginPath();c.arc(p.x,p.y,r+2,-Math.PI/2,-Math.PI/2+Math.PI*2*(node.total?node.done/node.total:0));c.stroke();c.lineWidth=1;
      if(r>=13){c.fillStyle=theme.label;c.textBaseline='middle';c.fillText(node.done+'/'+node.total,p.x,p.y);c.textBaseline='top';}
    }else{
      c.fillStyle=node.color;
      if(node.record.status==='todo'){c.strokeStyle=c.fillStyle;c.strokeRect(p.x-r,p.y-r,2*r,2*r);}
      else c.fillRect(p.x-r,p.y-r,2*r,2*r);
      if(r>=8&&node.record.status!=='todo'){
        c.strokeStyle=theme.background;c.lineWidth=2;c.beginPath();
        if(node.record.status==='done'){c.moveTo(p.x-r*.5,p.y);c.lineTo(p.x-r*.1,p.y+r*.4);c.lineTo(p.x+r*.55,p.y-r*.45);}
        else{c.moveTo(p.x-r*.5,p.y);c.lineTo(p.x+r*.5,p.y);}
        c.stroke();c.lineWidth=1;
      }
      if(node.blocked&&node.record.status!=='done'&&r>=5){c.strokeStyle='#f3c879';c.strokeRect(p.x-r-3,p.y-r-3,2*r+6,2*r+6);}
    }
    if(chosen){c.strokeStyle=theme.selection;c.lineWidth=2;c.beginPath();c.arc(p.x,p.y,r+6,0,Math.PI*2);c.stroke();c.lineWidth=1;}
    if(chosen||node.kind==='project'||scale>=.58)candidates.push({node,x:p.x,y:p.y+r+8,selected:chosen,text:node.name});
  }
  const ordered=[...candidates.filter(n=>n.selected),...candidates.filter(n=>!n.selected&&n.node.kind==='project'),...candidates.filter(n=>!n.selected&&n.node.kind==='ticket')];
  for(const label of packLabels(ordered,width,height,s=>c.measureText(s).width)){
    c.fillStyle=theme.background;c.fillRect(label.box.left,label.box.top,label.box.right-label.box.left,label.box.bottom-label.box.top);
    c.fillStyle=label.selected?theme.selection:theme.label;c.fillText(label.text,label.x,label.y,160);
  }
}
