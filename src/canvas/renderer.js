import {pinMarkerBounds,drawPinMarker} from './pin-marker.js';
import {labelCandidates,labelObstacles,contextMarkerBounds,structureDisclosure,structureMarkerRadius} from './labels.js';
import {packCanvasLabels,paintCanvasLabels} from './label-painter.js';
import {LabelMotion} from './label-motion.js';
import {resizeCanvasBackingStore} from './viewport-runtime.js';
import {placeLayerPortals} from './context-portals.js';
import {hierarchyColors} from '../presentation/exploration-summaries.js';
import {layerColors} from '../presentation/entity-colors.js';

/** Rendering contract: resize(width,height,dpr), draw(scene,index,camera,selectedId), dispose via owner. */
export function visibleNode(node,scale) { return node.radius>6||node.radius*scale>=0.65; }
const opacity=n=>n.opacity??1;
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
    const size=resizeCanvasBackingStore(this.#canvas,width,height,dpr);
    this.#width=size.width;this.#height=size.height;this.#dpr=size.dpr;
  }
  draw(scene,index,camera,selectedId,{showWork=false,reserved=[],resolveOverlay=null,now=performance.now(),reducedMotion=false,contextActive=false,hoveredId=null,resolvePortals=null,entityFocus=null}={}) {
    const c=this.#ctx, theme=this.#theme, scale=camera.scale, table=scene.table??0;
    const disclosure=structureDisclosure(scene,selectedId,contextActive,hoveredId);
    const focus=table<.5?Math.max(0,Math.min(1,entityFocus?.progress??0)):0;
    const focusAlpha=n=>n.id===selectedId?1:1-.48*focus;
    const emphasis=n=>(table+(1-table)*disclosure.emphasis(n))*focusAlpha(n);
    let focusRing=null;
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
      const alpha=Math.ceil(Math.min(opacity(edge.from)*emphasis(edge.from),opacity(edge.to)*emphasis(edge.to))*8);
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
        c.globalAlpha=(1-table)*Math.min(opacity(link.from)*focusAlpha(link.from),opacity(link.to)*focusAlpha(link.to))*.85;
        c.beginPath();c.moveTo(link.from.x,link.from.y);c.lineTo(link.to.x,link.to.y);c.stroke();
      }
      c.setLineDash([]);c.globalAlpha=1;
    }
    const queryBounds={minX:bounds.minX-(table?570:110/scale),maxX:bounds.maxX+110/scale,minY:bounds.minY-25/scale,maxY:bounds.maxY+25/scale};
    const nodes=index.query(queryBounds).filter(n=>opacity(n)>0&&(visibleNode(n,scale)||table>=0.95||n.id===selectedId));
    const groups=new Map();
    for (const n of nodes) {
      const alpha=Math.ceil(opacity(n)*emphasis(n)*8)/8,key=n.color+':'+alpha;
      if (!groups.has(key)) groups.set(key,{color:n.color,alpha,items:[]});
      groups.get(key).items.push(n);
    }
    for (const {color,alpha,items} of groups.values()) {
      c.globalAlpha=alpha;c.beginPath(); c.fillStyle=color;
      for (const n of items) {
        const r=structureMarkerRadius(n,scale,table)/scale;
        c.moveTo(n.x+r,n.y); c.arc(n.x,n.y,r,0,Math.PI*2);
      }
      c.fill();
    }
    c.globalAlpha=1;c.setTransform(this.#dpr,0,0,this.#dpr,0,0);
    c.font=theme.font; c.textAlign='center'; c.textBaseline='top';
    for (const n of nodes) {
      const p=camera.worldToScreen(n.x,n.y),r=structureMarkerRadius(n,scale,table);
      c.globalAlpha=opacity(n)*focusAlpha(n);
      if (n.id===selectedId) {
        if(p.x>=0&&p.x<=this.#width&&p.y>=0&&p.y<=this.#height)
          selectedAnchor={left:p.x-r-7,top:p.y-r-7,right:p.x+r+7,bottom:p.y+r+7};
        c.beginPath(); c.strokeStyle=theme.selection; c.lineWidth=2; c.arc(p.x,p.y,r+5,0,Math.PI*2); c.stroke();
        if(focus>0&&entityFocus.hierarchy){
          const {total,groups}=entityFocus.hierarchy,outer=r+10+12*focus;
          // Partition the full circumference by actual descendant counts.
          // Shared palette matches the selected entity's actionable legend.
          c.globalAlpha=focus*opacity(n);c.lineWidth=3;
          c.strokeStyle=theme.edge;c.beginPath();c.arc(p.x,p.y,outer,0,Math.PI*2);c.stroke();
          let angle=-Math.PI/2;
          for(let i=0;i<groups.length;i++){
            const span=2*Math.PI*groups[i].size/total,gap=Math.min(span*.2,3/outer);
            c.strokeStyle=hierarchyColors[i];c.beginPath();c.arc(p.x,p.y,outer,angle+gap/2,angle+span-gap/2);c.stroke();angle+=span;
          }
          c.globalAlpha=opacity(n);
          focusRing={left:p.x-outer-3,top:p.y-outer-3,right:p.x+outer+3,bottom:p.y+outer+3,radius:outer+3};include(focusRing);
        }
      }
      const pin=disclosure.pin(n)&&pinMarkerBounds(n,p,r,table);
      if(pin){
        drawPinMarker(c,pin,theme.muted);
        if(n.id===selectedId)include(pin);
      }
      if(table<.5&&disclosure.emphasis(n)===1)for(const mark of contextMarkerBounds(n,p,r)){
        c.strokeStyle=mark.kind==='projects'?layerColors.projects:layerColors.notes;c.lineWidth=2.5;
        c.lineCap='round';c.beginPath();c.arc(mark.cx,mark.cy,mark.radius,mark.start,mark.end);c.stroke();c.lineCap='butt';
        if(n.id===selectedId)include(mark);
      }
      if(n.secondaryRoot&&table<.5){
        c.strokeStyle='#e5b763';c.lineWidth=1.5;c.setLineDash([3,3]);
        c.beginPath();c.arc(p.x,p.y,r+3,0,Math.PI*2);c.stroke();c.setLineDash([]);
      }
      if (n.collapsed && n.childCount && r>=8) {
        c.fillStyle=theme.background; c.font=theme.symbolFont; c.textBaseline='middle'; const count=String(n.childCount);c.fillText(r>=14&&c.measureText(count).width<=r*1.45?count:'+',p.x,p.y); c.textBaseline='top';
      }
      if(table>0.65 && p.y>=-20 && p.y<=this.#height+20){
        c.globalAlpha=table*opacity(n);
        const left=camera.worldToScreen(0,0).x,right=camera.worldToScreen(570,0).x;
        c.strokeStyle=theme.row;c.lineWidth=1;c.beginPath();c.moveTo(left,p.y+18*scale);c.lineTo(right,p.y+18*scale);c.stroke();
        c.textBaseline='middle';c.textAlign='left';c.font=theme.font;c.fillStyle=theme.muted;
        if(table>0.85&&scale>=0.35)c.fillText(n.root?'Root':n.childCount+' children',camera.worldToScreen(465,0).x,p.y,100);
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
      const candidates=labelCandidates(nodes,camera,selectedId,this.#width,this.#height,showWork,this.#labelMotion,disclosure);
      const obstacles=labelObstacles(nodes,camera,selectedId,disclosure);
      if(focusRing){
        obstacles.push(focusRing);
        const candidate=candidates.find(label=>label.selected);
        if(candidate){const d=Math.max(0,focusRing.radius-candidate.marker);candidate.marker+=d;candidate.y+=d;candidate.aboveY-=d;}
      }
      const labels=packCanvasLabels(c,candidates,this.#width,this.#height,theme,{reserved,obstacles});
      for(const label of labels)if(label.selected)include(label.box);
      // A caller may reserve a screen-space overlay after label packing. It
      // cannot cover the selected anchor and may reclaim other label rows.
      const labelBoxes=labels.flatMap(label=>label.lines.map(line=>line.box));
      const overlay=resolveOverlay?.(selectedAnchor,labelBoxes)??null;
      const selected=scene.byId.get(selectedId);
      const portals=resolvePortals&&contextActive&&selectedAnchor&&selected&&table===0?
        placeLayerPortals(selected,selectedAnchor,{left:0,top:0,right:this.#width,bottom:this.#height},[...reserved,...obstacles,...labelBoxes,...(overlay?[overlay]:[])]):[];
      if(portals.length){
        const p=camera.worldToScreen(selected.x,selected.y),radius=structureMarkerRadius(selected,scale)+7;
        c.lineWidth=1;c.setLineDash([3,5]);c.globalAlpha=.65;
        for(const portal of portals){
          const x=(portal.left+portal.right)/2,y=portal.top+22,angle=Math.atan2(y-p.y,x-p.x);
          c.strokeStyle=portal.kind==='projects'?layerColors.projects:layerColors.notes;
          c.beginPath();c.moveTo(p.x+Math.cos(angle)*radius,p.y+Math.sin(angle)*radius);c.lineTo(x,y);c.stroke();
        }
        c.setLineDash([]);c.globalAlpha=1;
      }
      resolvePortals?.(portals,selected);
      paintCanvasLabels(c,labels,theme,{overlay,motion:this.#labelMotion,alphaFor:focusAlpha});
      this.#labelMotion.endFrame();
      c.globalAlpha=1;
    }else{
      this.#labelMotion.reset();
      resolveOverlay?.(selectedAnchor,[]);resolvePortals?.([],null);
    }
    return selectedAnchor;
  }
}
