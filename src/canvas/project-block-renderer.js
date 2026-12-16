import {paintNodeGlyph} from './node-glyph.js';
import {workStatusText} from '../presentation/work-status.js';

const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const box=(x,y,w,h)=>({left:x-w/2,right:x+w/2,top:y-h/2,bottom:y+h/2});
const inView=(b,w,h)=>b.right>0&&b.left<w&&b.bottom>0&&b.top<h;
function rounded(c,b,r){c.beginPath();c.roundRect(b.left,b.top,b.right-b.left,b.bottom-b.top,r);}
function segment(c,x,y,xx,yy){c.moveTo(x,y);c.lineTo(xx,yy);}
/** Intrinsic geometry is shared by painted rows, connectors, and hit targets. */
export function projectRowBox(node,camera){
  const p=camera.worldToScreen(node.x,node.y),s=camera.scale;
  const w=Math.min(node.kind==='structure'?220:520,(node.boxWidth??32)*s);
  const h=Math.min(node.kind==='project'?64:node.kind==='ticket'?52:34,(node.boxHeight??24)*s);
  return box(p.x,p.y,w,h);
}
export function projectRegionAt(regions,point){
  return regions.find(({box:b})=>point.x>=b.left&&point.x<=b.right&&point.y>=b.top&&point.y<=b.bottom)??null;
}
function fitName(c,value,width){
  if(width<=0)return '';
  if(c.measureText(value).width<=width)return value;
  let lo=0,hi=Math.min(value.length,200);
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(c.measureText(value.slice(0,mid)+'…').width<=width)lo=mid;else hi=mid-1;}
  return lo?value.slice(0,lo)+'…':'';
}
/** Paint the compact tree and embedded task lists in the existing Canvas2D
 * frame. No DOM per entity, no layout computation during zoom, no new RAF. */
export function paintProjectBlocks(c,scene,index,camera,selectedId,width,height,theme,{motion,now,reducedMotion,reserved=[],focus=0,resolveOverlay,resolveRegions}={}){
  const s=camera.scale,bounds=camera.bounds(width,height),visible=index.query(bounds,Math.max(300,100/s));
  const regions=[],occupied=[],rows=new Map(),groups=new Map();
  const opacity=n=>n.opacity??1;
  const emphasis=n=>opacity(n)*(n.id===selectedId?1:1-.72*focus);
  const selected=scene.byId.get(selectedId);
  const show=n=>opacity(n)>.015;
  // Include all children to calculate a continuous block extent during
  // disclosure, including a header just outside the viewport.
  for(const n of scene.nodes){
    if(n.kind==='ticket'&&show(n)){
      const id=n.record.projectId;
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(n);
    }
  }
  const get=n=>{if(!rows.has(n.id))rows.set(n.id,projectRowBox(n,camera));return rows.get(n.id);};
  const text=(n,value,x,y,max,font,color,alpha=1)=>{
    if(!value||max<=4)return;
    c.font=font;c.textAlign='left';c.textBaseline='top';
    const name=fitName(c,value,max);if(!name)return;
    const b={left:x,right:x+c.measureText(name).width,top:y,bottom:y+15};
    if(!inView(b,width,height)||reserved.some(r=>intersects(b,r)))return;
    c.globalAlpha=emphasis(n)*alpha;c.fillStyle=color;c.fillText(name,x,y,max);
  };
  // Only containment edges between structural owners and project blocks.
  // Task membership is expressed by the shared card, not extra graph levels.
  c.globalAlpha=1-.6*focus;c.strokeStyle=theme.edge;c.lineWidth=1;c.beginPath();
  for(const e of scene.edges){
    const a=e.from,b=e.to;if(!show(a)||!show(b)||e.kind==='dependency'||b.kind==='ticket'||a.kind!=='structure')continue;
    const from=get(a),to=get(b),x=from.left+Math.min(12,(from.right-from.left)/2);
    const y=(to.top+to.bottom)/2;
    if(Math.max(from.bottom,to.bottom)<0||Math.min(from.top,to.top)>height||Math.max(from.right,to.right)<0||Math.min(from.left,to.left)>width)continue;
    segment(c,x,from.bottom,x,y);c.lineTo(to.left,y);
  }
  c.stroke();
  // Dependencies remain available in the task inspector; at deep zoom draw
  // only cross-block dependencies in the left gutter to avoid crossing text.
  if(s>=1.8){
    c.globalAlpha=.5*(1-.6*focus);c.strokeStyle='#f3c879';c.setLineDash([4,5]);c.beginPath();
    for(const e of scene.edges)if(e.kind==='dependency'&&show(e.from)&&show(e.to)&&e.from.record.projectId!==e.to.record.projectId){
      const a=get(e.from),b=get(e.to),x=Math.min(a.left,b.left)-8,ay=(a.top+a.bottom)/2,by=(b.top+b.bottom)/2;
      segment(c,a.left,ay,x,ay);c.lineTo(x,by);c.lineTo(b.left,by);
    }
    c.stroke();c.setLineDash([]);
  }
  // Background of each complete project, behind header and task rows.
  for(const n of scene.nodes)if(n.kind==='project'&&show(n)){
    const header=get(n),children=groups.get(n.id)??[];
    let bottom=header.bottom;
    for(const t of children){const b=get(t);bottom=Math.max(bottom,header.bottom+(b.bottom-header.bottom)*opacity(t));}
    const block={...header,bottom:bottom+(children.length?Math.min(5,5*s):0)};
    if(!inView(block,width,height))continue;
    if(s>=.28){
      c.globalAlpha=emphasis(n)*.055;c.fillStyle=theme.label;rounded(c,block,Math.min(10,6*s));c.fill();
      c.globalAlpha=emphasis(n)*.45;c.strokeStyle=theme.edge;c.stroke();
    }
  }
  motion?.beginFrame(now,{reducedMotion});
  let anchor=null;
  for(const n of visible){
    if(!show(n))continue;
    const b=get(n),w=b.right-b.left,h=b.bottom-b.top,p=camera.worldToScreen(n.x,n.y),chosen=n.id===selectedId;
    if(!inView(b,width,height))continue;
    if(s<.28){
      if(n.kind==='ticket'&&!chosen)continue;
      c.globalAlpha=emphasis(n);paintNodeGlyph(c,n,p.x,p.y,Math.max(2,Math.min(6,n.radius*s)),theme);
      const small=box(p.x,p.y,14,14);
      regions.push({id:n.id,action:n.kind==='structure'?'owner':'select',box:small});
      if(chosen)anchor=small;
      continue;
    }
    const left=b.left+Math.min(12,w*.13),glyphRadius=clamp(7*s,3,9);
    const identityFont=theme.identityFont??theme.font,detailFont=theme.detailFont??theme.font;
    if(n.kind==='structure'){
      c.globalAlpha=emphasis(n)*.17;c.fillStyle=n.color??theme.muted;rounded(c,b,h/2);c.fill();
      c.globalAlpha=emphasis(n)*.7;c.strokeStyle=n.color??theme.muted;c.stroke();
      c.globalAlpha=emphasis(n);paintNodeGlyph(c,n,left+glyphRadius,p.y,glyphRadius,theme);
      if(h>=16)text(n,n.name,left+glyphRadius*2+7,p.y-7,b.right-left-glyphRadius*2-12,identityFont,theme.label);
      regions.push({id:n.id,action:'owner',box:b});occupied.push(b);continue;
    }
    if(n.kind==='project'){
      const right=b.right-Math.min(12,w*.08),hasTasks=n.total>0;
      const chevronWidth=Math.min(32,w*.2),chevron={left:right-chevronWidth,right:b.right,top:b.top,bottom:b.bottom};
      const available=right-left-(hasTasks?chevronWidth:0);
      const details=hasTasks&&available>=170&&h>=23;
      const progressWidth=details?Math.min(130,available*.32):0;
      const titleX=left+glyphRadius*2+9,titleY=p.y-(details?8:7);
      c.globalAlpha=emphasis(n);paintNodeGlyph(c,n,left+glyphRadius,p.y,glyphRadius+1,theme);
      if(h>=16)text(n,n.name,titleX,titleY,Math.max(0,right-titleX-(hasTasks?chevronWidth:0)-progressWidth-(details?58:0)),'600 '+identityFont,chosen?theme.selection:theme.label);
      if(details){
        const barRight=right-chevronWidth-8,barLeft=barRight-progressWidth,barY=p.y+6;
        text(n,n.done+' / '+n.total,Math.max(titleX,barLeft),p.y-12,progressWidth,detailFont,theme.muted);
        c.globalAlpha=emphasis(n)*.35;c.fillStyle=theme.muted;c.fillRect(barLeft,barY,progressWidth,4);
        c.globalAlpha=emphasis(n);c.fillStyle=n.color??theme.selection;
        if(n.done)c.fillRect(barLeft,barY,progressWidth*n.done/n.total,4);
      }
      if(hasTasks&&h>=14){
        const cx=(chevron.left+chevron.right)/2,cy=p.y,r=4;
        c.globalAlpha=emphasis(n);c.strokeStyle=theme.label;c.lineWidth=1.5;c.beginPath();
        if(n.collapsed){c.moveTo(cx-2,cy-r);c.lineTo(cx+2,cy);c.lineTo(cx-2,cy+r);}
        else{c.moveTo(cx-r,cy-2);c.lineTo(cx,cy+2);c.lineTo(cx+r,cy-2);}
        c.stroke();c.lineWidth=1;
        regions.push({id:n.id,action:'toggle',box:chevron});
      }
    }else{
      const project=scene.byId.get(n.record.projectId);
      if(project){
        const header=get(project);
        c.globalAlpha=emphasis(n)*.35;c.strokeStyle=theme.edge;c.beginPath();
        segment(c,b.left,b.top,b.right,b.top);c.stroke();
      }
      if(n.record.status==='done'){
        c.globalAlpha=emphasis(n)*.08;c.fillStyle=n.color??theme.selection;rounded(c,b,Math.min(6,h/4));c.fill();
      }
      c.globalAlpha=emphasis(n);paintNodeGlyph(c,n,left+glyphRadius,p.y,glyphRadius,theme);
      const titleX=left+glyphRadius*2+9,available=b.right-titleX-8;
      const detailed=s>=1.4&&h>=34;
      if(h>=16)text(n,n.name,titleX,p.y-(detailed?17:7),available,identityFont,chosen?theme.selection:theme.label);
      if(detailed){
        const status=workStatusText(n.record.status,n.blocked),assigned='Assigned: '+n.assigneeName;
        const details=[{kind:'identity',text:n.name},{kind:'detail',text:status},{kind:'detail',text:assigned}];
        const shown=motion?motion.present({node:n,placement:'inline'},details):details;
        const split=Math.min(150,available*.4);
        text(n,status,titleX,p.y+2,split,detailFont,theme.muted,shown[1]?.alpha??1);
        text(n,assigned,titleX+split+8,p.y+2,available-split-8,detailFont,theme.muted,shown[2]?.alpha??1);
      }
    }
    if(chosen){
      c.globalAlpha=1;c.strokeStyle=theme.selection;c.lineWidth=1.5;rounded(c,b,Math.min(7,h/3));c.stroke();c.lineWidth=1;
      anchor=b;
    }
    regions.push({id:n.id,action:'select',box:b});occupied.push(b);
  }
  motion?.endFrame();c.globalAlpha=1;c.textAlign='center';c.font=theme.font;
  // During collapse, only the actually painted target rows accept input.
  resolveRegions?.(regions);
  resolveOverlay?.(anchor,occupied);
}
