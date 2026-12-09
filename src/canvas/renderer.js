import {labelCandidates,packLabels,labelObstacles,labelLinesOutside} from './labels.js';
import {LabelMotion} from './label-motion.js';

/** Rendering contract: resize(width,height,dpr), draw(scene,index,camera,selectedId), dispose via owner. */
export function visibleNode(node,scale) { return node.kind!=='person'||node.radius*scale>=0.65; }
const opacity=n=>n.opacity??1;
const bucket=n=>Math.ceil(opacity(n)*8);
function intersects(a,b) { return a.minX<=b.maxX&&a.maxX>=b.minX&&a.minY<=b.maxY&&a.maxY>=b.minY; }

export class CanvasRenderer {
  #canvas; #ctx; #theme; #width=1; #height=1; #dpr=1; #labelMotion=new LabelMotion();
  get labelsAnimating(){return this.#labelMotion.active;}
  resetLabels(){this.#labelMotion.reset();}
  constructor(canvas,theme) {
    this.#theme=theme;
    this.#canvas=canvas;
    this.#ctx=canvas.getContext('2d',{alpha:false});
    if (!this.#ctx) throw new Error('Canvas2D unavailable');
  }
  resize(width,height,dpr=1) {
    this.#width=Math.max(1,width); this.#height=Math.max(1,height); this.#dpr=Math.max(1,Math.min(2,dpr));
    this.#canvas.width=Math.max(1,Math.round(this.#width*this.#dpr));
    this.#canvas.height=Math.max(1,Math.round(this.#height*this.#dpr));
  }
  draw(scene,index,camera,selectedId,{showWork=false,reserved=[],resolveOverlay=null,now=performance.now(),reducedMotion=false}={}) {
    const c=this.#ctx, theme=this.#theme, scale=camera.scale, table=scene.table??0;
    c.setTransform(this.#dpr,0,0,this.#dpr,0,0);
    c.fillStyle=theme.background; c.fillRect(0,0,this.#width,this.#height);
    let selectedAnchor=null;
    const include=(box)=>{
      if(!selectedAnchor)return;
      selectedAnchor={left:Math.min(selectedAnchor.left,box.left),top:Math.min(selectedAnchor.top,box.top),
        right:Math.max(selectedAnchor.right,box.right),bottom:Math.max(selectedAnchor.bottom,box.bottom)};
    };
    const bounds=camera.bounds(this.#width,this.#height);
    const pad=4/scale;
    const edgeBounds={minX:bounds.minX-pad,minY:bounds.minY-pad,maxX:bounds.maxX+pad,maxY:bounds.maxY+pad};
    c.setTransform(this.#dpr*scale,0,0,this.#dpr*scale,this.#dpr*camera.x,this.#dpr*camera.y);
    c.lineWidth=1/scale;
    c.strokeStyle=theme.edge;
    const edgeGroups=new Map();
    for (const edge of table>=0.95?[]:scene.edges) {
      const alpha=Math.min(bucket(edge.from),bucket(edge.to));
      if (!alpha||(!table&&!visibleNode(edge.to,scale))||!intersects(edge,edgeBounds)) continue;
      if(!edgeGroups.has(alpha))edgeGroups.set(alpha,[]);
      edgeGroups.get(alpha).push(edge);
    }
    for(const [alpha,edges] of edgeGroups){
      c.globalAlpha=(1-table*0.85)*alpha/8;c.beginPath();
      for(const edge of edges){c.moveTo(edge.from.x,edge.from.y);c.lineTo(edge.to.x,edge.to.y);}
      c.stroke();
    }
    c.globalAlpha=1;
    if(table<.95&&scene.relationships?.length){
      c.strokeStyle='#e5b763';c.lineWidth=1.5/scale;c.setLineDash([6/scale,5/scale]);
      for(const link of scene.relationships){
        c.globalAlpha=(1-table)*Math.min(opacity(link.from),opacity(link.to))*.85;
        c.beginPath();c.moveTo(link.from.x,link.from.y);c.lineTo(link.to.x,link.to.y);c.stroke();
      }
      c.setLineDash([]);c.globalAlpha=1;
    }
    const queryBounds={minX:bounds.minX-(table?570:110/scale),maxX:bounds.maxX+110/scale,minY:bounds.minY-25/scale,maxY:bounds.maxY+25/scale};
    const nodes=index.query(queryBounds).filter(n=>opacity(n)>0&&(visibleNode(n,scale)||table>=0.95||n.id===selectedId));
    const groups=new Map();
    for (const n of nodes) {
      const key=n.color+':'+bucket(n);
      if (!groups.has(key)) groups.set(key,{color:n.color,alpha:bucket(n)/8,items:[]});
      groups.get(key).items.push(n);
    }
    for (const {color,alpha,items} of groups.values()) {
      c.globalAlpha=alpha;c.beginPath(); c.fillStyle=color;
      for (const n of items) {
        const r=Math.max(n.radius,2*opacity(n)/scale);
        c.moveTo(n.x+r,n.y); c.arc(n.x,n.y,r,0,Math.PI*2);
      }
      c.fill();
    }
    c.globalAlpha=1;c.setTransform(this.#dpr,0,0,this.#dpr,0,0);
    c.font=theme.font; c.textAlign='center'; c.textBaseline='top';
    for (const n of nodes) {
      const p=camera.worldToScreen(n.x,n.y),r=Math.max(n.radius*scale,2*opacity(n));
      c.globalAlpha=opacity(n);
      if (n.id===selectedId) {
        if(p.x>=0&&p.x<=this.#width&&p.y>=0&&p.y<=this.#height)
          selectedAnchor={left:p.x-r-7,top:p.y-r-7,right:p.x+r+7,bottom:p.y+r+7};
        c.beginPath(); c.strokeStyle=theme.selection; c.lineWidth=2; c.arc(p.x,p.y,r+5,0,Math.PI*2); c.stroke();
      }
      if(n.pinned&&table<.5&&r>=5){
        c.strokeStyle=theme.label;c.lineWidth=1.2;c.beginPath();
        const x=p.x+r+4,y=p.y-r-4;c.moveTo(x-3,y-3);c.lineTo(x+3,y-3);c.lineTo(x,y+1);c.lineTo(x,y+5);c.stroke();
      }
      if(n.organizationType&&n.organizationType!=='internal'&&table<.5){
        c.strokeStyle='#e5b763';c.lineWidth=1.5;c.setLineDash([3,3]);
        c.beginPath();c.arc(p.x,p.y,r+3,0,Math.PI*2);c.stroke();c.setLineDash([]);
      }
      if (n.collapsed && n.childCount && r>=8) {
        c.fillStyle=theme.background; c.font=theme.symbolFont; c.textBaseline='middle'; c.fillText('+',p.x,p.y); c.textBaseline='top';
      }
      if(table>0.65 && p.y>=-20 && p.y<=this.#height+20){
        c.globalAlpha=table*opacity(n);
        const left=camera.worldToScreen(0,0).x,right=camera.worldToScreen(570,0).x;
        c.strokeStyle=theme.row;c.lineWidth=1;c.beginPath();c.moveTo(left,p.y+18*scale);c.lineTo(right,p.y+18*scale);c.stroke();
        c.textBaseline='middle';c.textAlign='left';c.font=theme.font;c.fillStyle=theme.muted;
        if(table>0.85&&scale>=0.35)c.fillText(n.organizationType??n.kind,camera.worldToScreen(465,0).x,p.y,100);
        c.globalAlpha=opacity(n);c.textBaseline='top';
      }
      if (table>0.5&&p.y>=-20&&p.y<=this.#height+20&&(scale>=0.35||n.id===selectedId)) {
        c.font=theme.font;c.fillStyle=theme.label;c.textAlign=table>0.5?'left':'center';
        const text=n.name+(showWork&&n.openWork?' · '+n.openWork+' open':'');
        const x=p.x+(r+7)*table,y=p.y+(r+5)*(1-table)-6*table;
        c.fillText(text,x,y,300);
        if(n.id===selectedId)include({left:x-2,top:y-2,right:x+Math.min(300,c.measureText(text).width)+4,bottom:y+16});
      }
    }
    c.globalAlpha=1;
    if(table<=0.5){
      c.font=theme.font;c.textAlign='center';c.textBaseline='top';
      this.#labelMotion.beginFrame(now,{reducedMotion});
      const candidates=labelCandidates(nodes,camera,selectedId,this.#width,this.#height,showWork,this.#labelMotion);
      const font=kind=>kind==='identity'?(theme.identityFont??theme.font):(theme.detailFont??theme.font);
      const useFont=kind=>{const next=font(kind);if(c.font!==next)c.font=next;};
      const obstacles=labelObstacles(nodes,camera,selectedId);
      const labels=packLabels(candidates,this.#width,this.#height,(text,kind)=>{useFont(kind);return c.measureText(text).width;},{reserved,obstacles});
      for(const label of labels)if(label.selected)include(label.box);
      // A caller may reserve a screen-space overlay after label packing. It
      // cannot cover the selected anchor and may reclaim other label rows.
      const overlay=resolveOverlay?.(selectedAnchor,labels.flatMap(label=>label.lines.map(line=>line.box)))??null;
      for(const label of labels){
        c.globalAlpha=opacity(label.node);
        const rows=this.#labelMotion.present(label,labelLinesOutside(label,overlay));
        for(const line of rows){
          c.globalAlpha=opacity(label.node);
          useFont(line.kind);
          c.fillStyle=theme.background;
          c.fillRect(line.box.left,line.box.top,line.box.right-line.box.left,line.box.bottom-line.box.top);
          c.fillStyle=line.kind==='detail'?theme.muted:label.selected?theme.selection:theme.label;
          c.globalAlpha=opacity(label.node)*line.alpha;
          c.fillText(line.text,line.x,line.y);
        }
      }
      this.#labelMotion.endFrame();
      c.globalAlpha=1;
    }else{
      this.#labelMotion.reset();
      resolveOverlay?.(selectedAnchor,[]);
    }
    return selectedAnchor;
  }
}
