import {element,button} from './dom.js';
import {placeContextToolbar,fixedContextToolbar} from './context-toolbar-position.js';

/** Action availability comes from the same entity query consumed by Inspector.
 * These are presentation affordances, not authorization or domain commands.
 */
export function contextActions(model,writable){
  const actions=[];
  if(writable){
    actions.push('edit');
    if(model.actions.length||model.canAddExternal)actions.push('add');
  }
  if(model.contextCounts?.projects)actions.push('projects');
  if(model.contextCounts?.history)actions.push('history');
  actions.push('focus');
  actions.push('more');
  return actions;
}

/** Work and example history expose only actions already supported by their adapters. */
export function atlasContextActions(node,writable){
  if(!node)return [];
  return writable&&node.kind==='project'?['edit-work','add-task','history','more']:writable&&node.kind==='ticket'?['edit-work','history','more']:['more'];
}

const definitions={
  'edit-work':['Edit','Edit selected work','M4 20l4-1 12-12-3-3L5 16z M14 7l3 3'],
  'add-task':['Task','Add task','M12 5v14M5 12h14'],
  'edit-color':['Color','Edit selected color','M4 20l4-1 12-12-3-3L5 16z M14 7l3 3'],
  edit:['Edit','Edit selected entity','M4 20l4-1 12-12-3-3L5 16z M14 7l3 3'],
  add:['Add','Add to selected entity','M12 5v14M5 12h14'],
  explore:['Explore','Explore selected entity','M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0'],
  focus:['Focus','Focus selected hierarchy','M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4'],
  projects:['Projects','Show related projects','M3 7H9L11 9H21V20H3Z M3 7V4H9L11 6H21V9'],
  history:['History','Show related history','M12 8V12L15 14 M3 12a9 9 0 1 0 3-7 M3 3V8H8'],
  more:['More','More selected entity actions','M5 12h.01M12 12h.01M19 12h.01']
};
const ns='http://www.w3.org/2000/svg';
function actionButton(action,activate){
  const [label,name,path]=definitions[action];
  const control=button(undefined,activate,'context-action');
  control.title=name;control.setAttribute('aria-label',name);
  control.dataset.action=action;
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  const shape=document.createElementNS(ns,'path');shape.setAttribute('d',path);
  svg.append(shape);control.append(svg,element('span',label));
  return control;
}

/** One screen-space toolbar, independent of graph size. The owner supplies a
 * rendered anchor, viewport and occlusion rectangles; actions go to the
 * existing editor/navigation ports. No domain mutation or camera motion here.
 */
export class ContextToolbar {
  #root;#surface;#key=null;#size=null;#activate;#fallback;#observer;#summary=null;#focused=false;#fixed=false;
  constructor(surface,{activate,fallback,invalidate}){
    this.#surface=surface;this.#activate=activate;this.#fallback=fallback;
    this.#root=element('div',undefined,'context-toolbar');
    this.#root.id='context-toolbar';this.#root.setAttribute('role','group');
    this.#root.dataset.visible='false';this.#root.inert=true;
    this.dock();
    this.#observer=new ResizeObserver(()=>{this.#measure();invalidate();});
    this.#observer.observe(this.#root);
  }
  #measure(){this.#size={width:this.#root.offsetWidth,height:this.#root.offsetHeight};}
  setEntity(model,writable){
    const actions=contextActions(model,writable);
    if(this.#surface.dataset.surface==='companies')actions.splice(actions.length-1,0,'explore');
    this.setActions(model.node,actions);
  }
  setActions(node,actions){
    const {id,name}=node;
    const key=JSON.stringify([id,name,actions]);
    if(key===this.#key)return;
    if(this.#root.contains(document.activeElement))this.#fallback();
    this.#key=key;this.#root.dataset.entityId=id;this.#root.dataset.extended=String(actions.length>4);
    this.#root.setAttribute('aria-label','Actions for '+name);
    this.#root.replaceChildren(...actions.map(action=>actionButton(action,()=>this.#activate(action,id))));
    this.#summary=element('div',undefined,'context-focus-summary');
    this.#summary.hidden=!this.#focused;this.#root.append(this.#summary);
    this.#syncExplore();
    this.#measure();
  }
  mount(surface){this.#surface=surface;this.#focused=false;this.dock();this.#syncExplore();}
  dock(container=null){
    const parent=container??this.#surface;
    if(this.#root.parentElement!==parent)parent.append(this.#root);
    this.#root.dataset.docked=String(Boolean(container));
    this.#fixed=!container&&this.#surface.dataset.surface==='companies';
    this.#root.dataset.fixed=String(this.#fixed);
    this.#measure();
  }
  get size(){return this.#size;}
  get fixed(){return this.#fixed;}
  #syncExplore(){const b=this.#root.querySelector('[data-action=explore]');if(b){b.querySelector('span').textContent=this.#focused?'Exit':'Explore';b.setAttribute('aria-label',this.#focused?'Exit entity focus':'Explore selected entity');}}
  setFocus(focused,summary=[]){
    this.#focused=focused;this.#root.dataset.focused=String(focused);this.#syncExplore();
    if(this.#summary){this.#summary.hidden=!focused;this.#summary.replaceChildren(...summary.map((line,i)=>element(i===0?'strong':'p',line)));}
    this.#measure();
  }
  presentDocked(){this.#root.dataset.visible='true';this.#root.inert=false;}
  hide(){
    if(this.#root.dataset.visible==='false')return;
    if(this.#root.contains(document.activeElement))this.#fallback();
    this.#root.dataset.visible='false';this.#root.inert=true;
  }
  /** Resolve the rectangle before label drawing, then present it once per frame. */
  position(anchor,viewport,reserved=[],preferred=[]){
    if(!anchor||!this.#key||!this.#size)return null;
    const point=this.#fixed?fixedContextToolbar(anchor,this.#size,viewport):placeContextToolbar(anchor,this.#size,viewport,reserved,preferred);
    return point?{...point,right:point.left+this.#size.width,bottom:point.top+this.#size.height}:null;
  }
  layout(anchor,viewport,reserved=[]){
    this.present(this.position(anchor,viewport,reserved));
  }
  present(position){
    if(!position){this.hide();return;}
    if(position.side)this.#root.dataset.side=position.side;
    this.#root.style.transform='translate('+position.left+'px,'+position.top+'px)';
    this.#root.dataset.visible='true';this.#root.inert=false;
  }
}
