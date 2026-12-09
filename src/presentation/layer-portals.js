import {button,element} from './dom.js';
import {layerColors} from './entity-colors.js';
const svgNS='http://www.w3.org/2000/svg';
const kinds=['projects','history'];
const details={projects:{color:layerColors.projects,path:'M4 7H10L12 9H20V19H4Z M4 7V4H10L12 6H20V9',noun:'project'},history:{color:layerColors.notes,path:'M12 8V12L15 14 M3 12a9 9 0 1 0 3-7 M3 3V8H8',noun:'entry'}};

/** At most two real buttons for the current selection. Native focus/touch
 * and the existing action port; connectors are drawn by the canvas renderer. */
export class LayerPortals {
  constructor(surface,activate,fallback){
    this.activate=activate;this.fallback=fallback;this.id=null;this.controls=new Map();
    for(const kind of kinds){
      const d=details[kind],control=button(undefined,()=>{if(this.id)activate(kind,this.id);},'layer-portal');
      control.dataset.kind=kind;control.hidden=true;control.style.setProperty('--portal-color',d.color);
      const marker=element('span',undefined,'portal-marker'),svg=document.createElementNS(svgNS,'svg'),path=document.createElementNS(svgNS,'path');
      svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',d.path);svg.append(path);marker.append(svg);
      const label=element('span',undefined,'portal-label');control.append(marker,label);surface.append(control);
      this.controls.set(kind,{control,label,key:null});
    }
  }
  hide(){this.present([],null);}
  present(placements,node){
    this.id=node?.id??null;
    for(const kind of kinds){
      const item=this.controls.get(kind),{control,label}=item,box=placements.find(p=>p.kind===kind);
      if(!box||!node){
        if(!control.hidden&&document.activeElement===control)this.fallback();
        control.hidden=true;item.key=null;continue;
      }
      const noun=details[kind].noun+(box.count===1?'':'s'),key=JSON.stringify([node.id,node.name,box.count,box.left,box.top]);
      if(item.key===key&&!control.hidden)continue;
      item.key=key;control.dataset.entityId=node.id;control.dataset.count=String(box.count);
      label.textContent=(box.count>999?'999+':box.count)+' '+noun;
      control.setAttribute('aria-label','Open '+(kind==='projects'?'Projects':'History')+' for '+node.name+' ('+box.count+' related '+noun+')');
      control.title=control.getAttribute('aria-label');
      control.style.transform='translate('+box.left+'px,'+box.top+'px)';control.hidden=false;
    }
  }
}
