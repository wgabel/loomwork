import {SceneMorph} from './morph.js';
import {projectMarkerRadius,structureMarkerRadius} from './labels.js';

/** Convert a displayed scene into CSS-pixel geometry. No second canvas or RAF.
 * The active viewport advances the shared cross-layer transition. */
export function screenScene(scene,camera,layer,width,height){
  const nodes=(scene?.nodes??[]).map(n=>{
    const point=camera.worldToScreen(n.x,n.y);
    const kind=layer==='companies'?'structure':n.kind;
    const radius=layer==='companies'?structureMarkerRadius(n,camera.scale,scene.table??0):layer==='notes'?Math.max(3,Math.min(6,camera.scale*8)):projectMarkerRadius(n,camera.scale);
    return {...n,...point,kind,radius};
  });
  const byId=new Map(nodes.map(n=>[n.id,n]));
  const edges=(scene?.edges??[]).filter(e=>e.kind!=='dependency'&&byId.has(e.from.id)&&byId.has(e.to.id)).map(e=>({...e,from:byId.get(e.from.id),to:byId.get(e.to.id)}));
  return {nodes,byId,edges,bounds:{minX:0,minY:0,maxX:width,maxY:height}};
}
export class LayerCanvasMorph {
  constructor(canvas,theme){this.canvas=canvas;this.theme=theme;this.current=null;this.morph=null;this.duration=480;}
  get active(){return this.morph!==null;}
  capture(fallback){return this.current??fallback;}
  start(from,to,{now=performance.now(),reducedMotion=false}={}){
    this.cancel();
    if(!from||!to||reducedMotion)return;
    const origins=new Map(),center={x:to.bounds.maxX/2,y:to.bounds.maxY/2};
    const children=new Set(to.edges.map(e=>e.to.id));
    for(const n of to.nodes)if(!from.byId.has(n.id)){
      const related=n.record?.references?.map(ref=>from.byId.get(ref.id)).find(Boolean);
      // SceneMorph already follows hierarchy edges to a surviving owner.
      if(related)origins.set(n.id,related);
      else if(!children.has(n.id))origins.set(n.id,center);
    }
    this.morph=new SceneMorph(from,to,{entryOrigins:origins,inPlaceExits:false});
    this.current=from;this.started=now;this.canvas.dataset.layerTransition='running';
  }
  cancel(){this.current=null;this.morph=null;this.canvas.dataset.layerTransition='idle';}
  paint(now){
    if(!this.morph)return false;
    const p=Math.max(0,Math.min(1,(now-this.started)/this.duration));
    if(p===1){this.cancel();return false;}
    const t=p*p*(3-2*p),scene=this.current=this.morph.sample(t);
    const c=this.canvas.getContext('2d'),w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    c.setTransform(this.canvas.width/Math.max(1,w),0,0,this.canvas.height/Math.max(1,h),0,0);
    c.globalAlpha=1;c.fillStyle=this.theme.background;c.fillRect(0,0,w,h);
    c.lineWidth=1;c.strokeStyle=this.theme.edge;
    for(const e of scene.edges){
      const a=e.from,b=e.to,alpha=Math.min(a.opacity??1,b.opacity??1);
      if(alpha<.015)continue;
      c.globalAlpha=alpha;c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
    }
    c.font=this.theme.font;c.textAlign='center';c.textBaseline='top';
    for(const n of scene.nodes){
      const alpha=n.opacity??1,r=n.radius;
      if(alpha<.015||r<.2||n.x<-100||n.x>w+100||n.y<-100||n.y>h+100)continue;
      c.globalAlpha=alpha;c.fillStyle=n.color??this.theme.muted;c.beginPath();
      if(n.kind==='ticket')c.rect(n.x-r,n.y-r,2*r,2*r);
      else if(n.kind==='project'){c.moveTo(n.x,n.y-r);c.lineTo(n.x+r,n.y);c.lineTo(n.x,n.y+r);c.lineTo(n.x-r,n.y);c.closePath();}
      else c.arc(n.x,n.y,r,0,Math.PI*2);
      c.fill();
      if(r>=7&&alpha>.45){c.fillStyle=this.theme.label;c.fillText(n.name,n.x,n.y+r+5,150);}
    }
    c.globalAlpha=1;return true;
  }
}
