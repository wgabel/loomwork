import {element,button} from './dom.js';
import {placeContextToolbar,fixedContextToolbar,creationContextPosition,explorationShellWidth} from './context-toolbar-position.js';
import {hierarchyColors} from './exploration-summaries.js';
import {RevealMotion} from '../canvas/reveal-motion.js';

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

/** The controller supplies source writability, not just workspace writability.
 * Never infer a mutation from a mismatched layer or entity kind. */
export function atlasContextActions(node,writable,layer='projects'){
  if(!node)return [];
  const read=['explore','more'];
  if(!writable)return read;
  if(layer==='notes')return ['note','meeting','decision'].includes(node.kind)?['edit-history',...read]:read;
  if(layer==='projects'&&(node.kind==='project'||node.kind==='ticket'))
    return ['edit-work',...(node.kind==='project'?['add-task']:[]),...read];
  return read;
}

/** More retains the same operations without promoting all of them to quick actions. */
export function atlasAdvancedActions(node,writable,layer='projects'){
  if(!node)return [];
  const actions=[{id:'read-context',label:'Details'}];
  if(writable&&layer==='projects'&&(node.kind==='project'||node.kind==='ticket')){
    actions.push({id:'edit-color',label:'Change color'},{id:'history',label:'Show related history'});
  }
  return actions;
}

/** Secondary actions are discovered from the existing entity description.
 * Placement is local presentation state, including in read-only demos. */
export function advancedContextActions(model,{writable,spatial,collapsed=false}){
  const actions=[];
  const add=(id,label)=>actions.push({id,label});
  if(writable)add('edit-color','Change color');
  if(spatial)add('focus','Focus hierarchy');
  if(model.contextCounts?.projects)add('projects','Show related projects');
  if(model.contextCounts?.history)add('history','Show related history');
  if(writable&&model.parent)add('move','Change parent');
  if(writable&&model.canAddExternal)add('add-root','Add root node');
  if(model.links.length||(writable&&model.linkCandidates.length))add('relationships','Relationships');
  if(spatial)add('placement','Canvas placement');
  if(model.children.length){add('children','Children');add('toggle-children',collapsed?'Expand children':'Collapse children');}
  if(model.work&&(model.work.projects.length||model.work.items.length||(writable&&(model.work.canCreateProject||model.work.canCreateItem))))add('work','Work');
  add('entity-details','Entity details');
  if(writable)add('refresh','Refresh workspace');
  return actions;
}

/** Structure projections expose the same operations, except spatial-only Explore. */
export function structureContextActions(model,writable,{spatial=true}={}){
  const actions=contextActions(model,writable).filter(action=>!['projects','history','focus','more'].includes(action));
  return [...actions,spatial?'explore':'focus','more'];
}

const editorTitles={
  edit:'Rename',add:'Add child','edit-color':'Change color',more:'More actions',
  move:'Change parent','add-root':'Add root node',relationships:'Relationships',
  placement:'Canvas placement',children:'Children','entity-details':'Entity details',
  'edit-work':'Edit work','edit-history':'Edit history entry','read-context':'Details',work:'Work','new-project':'New project','new-task':'New task','new-history':'New history entry'
};

const definitions={
  'edit-history':['Edit','Edit history entry','M4 20l4-1 12-12-3-3L5 16z M14 7l3 3'],
  'edit-work':['Edit','Edit selected work','M4 20l4-1 12-12-3-3L5 16z M14 7l3 3'],
  'add-task':['Task','Add task','M12 5v14M5 12h14'],
  'edit-color':['Color','Edit selected color','M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1-3.7 2 2 0 0 1 1-3.7h2a4 4 0 0 0 4-4C21 6 17 3 12 3z M7 11h.01M10 7h.01M15 7h.01'],
  edit:['Rename','Edit selected entity','M4 20l4-1 12-12-3-3L5 16z M14 7l3 3'],
  add:['Add child','Add to selected entity','M12 5v14M5 12h14'],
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
  #root;#surface;#key=null;#size=null;#activate;#fallback;#observer;#summary=null;#summaryContent=null;#summaryLines=[];#viewport=null;#focused=false;#fixed=false;
  #reveal=new RevealMotion();#wanted=false;#pending=null;#lastPosition=null;#clipLimit=1;#viewportKey=null;#focusProgress=0;
  #actionsRoot;#editor=null;#editMotion=new RevealMotion();#editorOpen=false;#invalidate;#returnAction=null;#editorNext=null;
  constructor(surface,{activate,fallback,invalidate}){
    this.#surface=surface;this.#activate=activate;this.#fallback=fallback;this.#invalidate=invalidate;
    this.#root=element('div',undefined,'context-toolbar');
    this.#root.id='context-toolbar';this.#root.setAttribute('role','group');
    this.#root.dataset.visible='false';this.#root.inert=true;
    this.#actionsRoot=element('div',undefined,'context-toolbar-actions');this.#root.append(this.#actionsRoot);
    this.#root.dataset.editorProgress='0';this.#root.dataset.editorActive='false';this.dock();
    this.#observer=new ResizeObserver(()=>{this.#measure();invalidate();});
    this.#observer.observe(this.#root);
  }
  #measure(){this.#size={width:this.#root.offsetWidth,height:this.#root.offsetHeight};}
  setEntity(model,writable,{explore=true}={}){
    this.setActions(model.node,structureContextActions(model,writable,{spatial:explore}));
  }
  setActions(node,actions){
    const key=JSON.stringify([node.id,node.name,actions]);
    if(this.#pending?.key===key)return;
    if(key===this.#key){this.#pending=null;return;}
    // Retire the displayed menu before replacing its identity. The selection
    // itself is already committed by the owner; only visual chrome waits.
    if(this.#fixed&&this.#root.dataset.entityId!==node.id&&this.#reveal.value>0&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      this.#pending={node,actions,key};this.hide();return;
    }
    this.#pending=null;this.#applyActions(node,actions,key);
  }
  #applyActions(node,actions,key){
    const {id,name}=node;
    if(this.#actionsRoot.contains(document.activeElement))this.#fallback();
    this.#key=key;this.#root.dataset.entityId=id;this.#root.dataset.extended=String(actions.length>4);
    this.#root.setAttribute('aria-label','Actions for '+name);
    this.#actionsRoot.replaceChildren(...actions.map(action=>actionButton(action,()=>this.#activate(action,id))));
    this.#summary=element('div',undefined,'context-focus-summary');
    this.#summaryContent=element('div',undefined,'context-summary-content');this.#summary.append(this.#summaryContent);
    this.#summary.hidden=!this.#fixed;this.#summary.inert=!this.#focused;this.#actionsRoot.prepend(this.#summary);
    this.#renderSummary();
    const progress=this.#focusProgress;this.#focusProgress=-1;this.setFocusProgress(Math.max(0,progress));
    this.#syncExplore();
    this.#measure();
  }
  mount(surface){
    if(surface!==this.#surface){
      this.cancelEditorContinuation();this.#finishEditor();
      this.#reveal.start(0,performance.now(),0);this.#wanted=false;this.#lastPosition=null;this.#viewportKey=null;this.#pending=null;this.#key=null;
      this.#root.dataset.visible='false';this.#root.inert=true;this.#paintReveal();
    }
    this.#surface=surface;this.setFocus(false);this.dock();
  }
  dock(container=null){
    const parent=container??this.#surface;
    if(this.#root.parentElement!==parent)parent.append(this.#root);
    this.#root.dataset.docked=String(Boolean(container));
    const wasFixed=this.#fixed;
    this.#fixed=!container&&['companies','projects','notes'].includes(this.#surface.dataset.surface);
    if(wasFixed!==this.#fixed){
      this.cancelEditorContinuation();this.#finishEditor();
      this.#reveal.start(0,performance.now(),0);this.#focusProgress=0;this.#wanted=false;this.#lastPosition=null;this.#viewportKey=null;
      if(this.#pending){const p=this.#pending;this.#pending=null;this.#applyActions(p.node,p.actions,p.key);}
      for(const name of ['opacity','clip-path','visibility'])this.#root.style.removeProperty(name);
      this.#root.dataset.visible='false';this.#root.inert=true;
    }
    this.#root.dataset.fixed=String(this.#fixed);
    if(this.#summary)this.#summary.hidden=!this.#fixed;
    if(wasFixed!==this.#fixed&&this.#fixed){this.#focusProgress=-1;this.setFocusProgress(0);}
    if(!this.#fixed){this.#root.style.removeProperty('max-width');this.#root.style.removeProperty('max-height');this.#root.style.removeProperty('width');this.#viewport=null;}
    this.#measure();
  }
  get size(){return this.#size;}
  get editing(){return this.#editorOpen;}
  get editorTransitioning(){return this.#editMotion.active;}
  showEditor(action,borrowed,onBack){
    if(this.#editorOpen||this.#editor)return false;
    const host=element('div',undefined,'context-inline-editor');
    const header=element('div',undefined,'context-editor-heading');
    const back=button('Back',onBack,'quiet');back.dataset.contextBack='';
    header.append(element('strong',editorTitles[action]??'Entity actions'),back);
    host.append(header,borrowed.content);this.#root.append(host);
    this.#editor={host,wide:this.#surface.dataset.surface==='notes'&&['edit-history','new-history','read-context'].includes(action),borrowed:{...borrowed,input:borrowed.input??back}};this.#editorOpen=true;const returnAction=action==='new-task'?'add-task':action;
    this.#returnAction=this.#actionsRoot.querySelector('[data-action="'+returnAction+'"]')?returnAction:'more';
    this.#root.dataset.editorActive='true';this.#actionsRoot.inert=true;host.inert=false;
    this.#editMotion.start(1,performance.now(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:220);
    this.#paintEditor();this.#invalidate();return true;
  }
  cancelEditorContinuation(){this.#editorNext=null;}
  closeEditor({restoreFocus=true,onClosed=null}={}){
    if(!this.#editorOpen)return;
    this.#editorOpen=false;this.#editorNext=onClosed;
    this.#editor.host.inert=true;this.#actionsRoot.inert=false;
    if(!restoreFocus)this.#returnAction=null;
    this.#editMotion.start(0,performance.now(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:220);
    this.#paintEditor();this.#invalidate();
  }
  #finishEditor(){
    if(!this.#editor)return;
    const {host,borrowed}=this.#editor;this.#editor=null;this.#editorOpen=false;
    borrowed.release();host.remove();this.#actionsRoot.inert=false;
    for(const prop of ['max-height','opacity','overflow','visibility'])this.#actionsRoot.style.removeProperty(prop);
    this.#root.dataset.editorProgress='0';this.#root.dataset.editorActive='false';
    this.#editMotion.start(0,performance.now(),0);this.#paintWidth();
    if(this.#returnAction&&this.#root.dataset.visible==='true')this.#actionsRoot.querySelector('[data-action="'+this.#returnAction+'"]')?.focus({preventScroll:true});
    this.#returnAction=null;this.#measure();
    const next=this.#editorNext;this.#editorNext=null;next?.();
  }
  #paintEditor(){
    if(!this.#editor)return;
    const v=this.#editMotion.value,{host,borrowed}=this.#editor;
    this.#root.dataset.editorProgress=String(v);this.#paintWidth();
    if(v===0&&!this.#editorOpen){this.#finishEditor();return;}
    Object.assign(this.#actionsRoot.style,{maxHeight:(1-v)*this.#actionsRoot.scrollHeight+'px',opacity:String(1-v),overflow:'hidden',visibility:v===1?'hidden':'visible'});
    Object.assign(host.style,{maxHeight:v===1?'none':v*host.scrollHeight+'px',opacity:String(v),overflow:v===1?'visible':'hidden',visibility:v===0?'hidden':'visible'});
    if(v===1&&this.#editorOpen&&!this.#editor.focused&&!this.#root.inert){
      borrowed.input.focus({preventScroll:true});
      this.#editor.focused=document.activeElement===borrowed.input;
      if(this.#editor.focused&&borrowed.input.type==='text')borrowed.input.select();
    }
    this.#measure();
  }
  #paintWidth(){
    if(this.#fixed&&this.#viewport){
      const progress=Math.max(0,this.#focusProgress,this.#editor?.wide?this.#editMotion.value:0);
      this.#root.style.width=explorationShellWidth(this.#viewport,progress)+'px';
    }
  }
  configureViewport(viewport){
    if(!this.#fixed||this.#pending&&this.#lastPosition)return;
    const side=viewport.side??(viewport.right-viewport.left>=600?'right':'bottom');
    const key=JSON.stringify(viewport);if(key===this.#viewportKey)return;this.#viewportKey=key;
    this.#root.dataset.side=side;this.#viewport={...viewport,side};
    const maxWidth=Math.max(1,viewport.right-viewport.left-16);
    const available=viewport.bottom-viewport.top;
    const maxHeight=Math.max(1,side==='bottom'?Math.min(available-16,Math.floor(available*.55)):available-16);
    this.#root.style.maxWidth=maxWidth+'px';this.#root.style.maxHeight=maxHeight+'px';
    this.#paintWidth();
    this.#measure();
  }
  /** No selected entity exists: use the initiating control instead of
   * inventing a graph node or moving the map. */
  prepareCreation(title){
    this.setActions({id:'',name:title},[]);
  }
  creationPosition(anchor,viewport){
    // Retire the previous entity menu from its displayed side first.
    if(this.#pending&&this.#lastPosition)return this.#lastPosition;
    this.#clipLimit=1;
    this.configureViewport({...viewport,top:anchor.bottom,side:'bottom'});
    if(!this.#size)return null;
    return creationContextPosition(anchor,this.#size,viewport);
  }
  targetSize(focused=this.#focused){
    if(!this.#size)return null;
    if(this.#editorOpen&&this.#editor){const maximum=Number.parseFloat(this.#root.style.maxHeight)||Infinity;return {width:this.#editor.wide&&this.#viewport?explorationShellWidth(this.#viewport,1):this.#size.width,height:Math.min(maximum,this.#editor.host.scrollHeight+12)};}
    const current=this.#summary?.offsetHeight??0;
    const expanded=this.#summaryContent?this.#summaryContent.scrollHeight+12:0;
    const maximum=Number.parseFloat(this.#root.style.maxHeight)||Infinity;
    const width=this.#viewport?explorationShellWidth(this.#viewport,focused?1:0):this.#size.width;
    // Use intrinsic action height even when the shell is already scrolling.
    const actionHeight=Math.max(this.#size.height-current,this.#actionsRoot.scrollHeight-current+10);
    return {width,height:Math.min(maximum,Math.max(0,actionHeight)+(focused?expanded:0))};
  }
  get fixed(){return this.#fixed;}
  #syncExplore(){const b=this.#root.querySelector('[data-action=explore]');if(b){b.querySelector('span').textContent=this.#focused?'Exit':'Explore';const name=this.#focused?'Exit entity focus':'Explore selected entity';b.title=name;b.setAttribute('aria-label',name);}}
  #renderSummary(){
    if(!this.#summaryContent)return;
    const sections=[];
    for(const fact of this.#summaryLines){
      if(typeof fact==='string'){sections.push(element('p',fact));continue;}
      if(fact.kind==='hierarchy'){
        const metrics=element('div',undefined,'context-summary-metrics');
        for(const [value,label] of [[fact.direct,'Direct children'],[fact.total,'Descendants']]){
          const metric=element('div',undefined,'context-summary-metric');
          metric.append(element('strong',String(value)),element('span',label));metrics.append(metric);
        }
        const legend=element('div',undefined,'context-summary-branches');
        legend.setAttribute('aria-label','Descendants by direct branch, including the child itself');
        fact.groups.forEach((group,i)=>{
          const row=button(undefined,()=>this.#activate(group.id===null?'more':'explore-child',group.id??this.#root.dataset.entityId),'context-summary-branch quiet');
          const swatch=element('span',undefined,'context-summary-swatch');swatch.style.background=hierarchyColors[i];swatch.setAttribute('aria-hidden','true');
          row.append(swatch,element('span',group.name),element('strong',String(group.size)));
          row.setAttribute('aria-label',group.name+', '+group.size+' nodes'+(group.id===null?', more actions':', navigate to child'));
          legend.append(row);
        });
        sections.push(metrics,legend);
      }else if(fact.kind==='open-work'){
        const labels={'todo':'To do','in-progress':'In progress',blocked:'Blocked'};
        const section=element('div',undefined,'context-summary-content');
        section.append(element('p','Open work'));
        const strip=element('div',undefined,'context-work-strip');strip.setAttribute('aria-hidden','true');
        for(const group of fact.groups){
          const part=element('span');part.dataset.workStatus=group.id;part.style.flex=String(group.count);strip.append(part);
        }
        section.append(strip);
        for(const group of fact.groups){
          const row=element('div',undefined,'context-fact-row');
          const mark=element('span',undefined,'context-work-mark');mark.dataset.workStatus=group.id;mark.setAttribute('aria-hidden','true');
          row.append(mark,element('span',labels[group.id]),element('strong',String(group.count)));section.append(row);
        }
        sections.push(section);
      }else if(fact.kind==='note-preview'){
        const preview=button(fact.text,()=>this.#activate('read-context',this.#root.dataset.entityId),'context-note-preview quiet');
        preview.setAttribute('aria-label','Read full note: '+fact.text);sections.push(preview);
      }else if(fact.kind==='history-references'){
        const labels={node:'Nodes',project:'Projects',ticket:'Tasks'};
        const row=button(undefined,()=>this.#activate('read-context',this.#root.dataset.entityId),'context-reference-groups quiet');
        for(const group of fact.groups){
          const part=element('span',undefined,'context-reference-group');
          part.append(element('strong',String(group.count)),element('span',labels[group.id]));row.append(part);
        }
        row.setAttribute('aria-label','Linked references: '+fact.groups.map(g=>g.count+' '+labels[g.id]).join(', ')+'. View details');
        sections.push(row);
      }else if(['relationships','projects','history'].includes(fact.kind)){
        const labels={relationships:'Relationships',projects:'Projects',history:'History'};
        const action=fact.kind==='relationships'?'relationships':fact.kind;
        const row=button(undefined,()=>this.#activate(action,this.#root.dataset.entityId),'context-summary-link quiet');
        row.append(element('span',labels[fact.kind]),element('strong',String(fact.count)));
        row.setAttribute('aria-label',labels[fact.kind]+': '+fact.count);sections.push(row);
      }
    }
    this.#summaryContent.replaceChildren(...sections);this.#summary.inert=!this.#focused;
  }
  setFocus(focused,summary=[]){
    const changed=JSON.stringify(summary)!==JSON.stringify(this.#summaryLines);
    this.#focused=focused;this.#root.dataset.focused=String(focused);this.#syncExplore();
    if(focused&&changed){this.#summaryLines=summary;this.#renderSummary();const p=this.#focusProgress;this.#focusProgress=-1;this.setFocusProgress(Math.max(0,p));}
    if(this.#summary)this.#summary.inert=!focused;
    this.#measure();
  }
  setFocusProgress(progress){
    if(!this.#fixed||!this.#summary)return;
    const value=Math.max(0,Math.min(1,progress));
    if(this.#focusProgress===value&&this.#summary.style.maxHeight)return;
    this.#focusProgress=value;
    this.#paintWidth();
    const contentHeight=this.#summaryContent?.scrollHeight??0;
    Object.assign(this.#summary.style,{maxHeight:value===1?'none':contentHeight*value+'px',opacity:String(value),padding:(6*value)+'px 6px',
      borderBottomWidth:value+'px',visibility:value===0?'hidden':'visible',overflow:value===1?'visible':'hidden'});
    this.#measure();
  }
  presentDocked(){this.#root.dataset.visible='true';this.#root.inert=false;}
  get animating(){return this.#editMotion.active||(this.#fixed&&this.#reveal.active);}
  resetMotionClock(){this.#reveal.resetClock();this.#editMotion.resetClock();}
  advance(now){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches){this.#reveal.finishImmediately();this.#editMotion.finishImmediately();}
    else {this.#reveal.advance(now);this.#editMotion.advance(now);}
    this.#paintEditor();
    if(!this.#fixed)return;
    if(this.#pending&&this.#reveal.value===0&&!this.#reveal.active){
      const p=this.#pending;this.#pending=null;this.#lastPosition=null;
      this.#applyActions(p.node,p.actions,p.key);
    }
    this.#paintReveal();
  }
  #revealTo(visible){
    if(this.#wanted===visible)return;
    this.#wanted=visible;
    this.#reveal.start(visible?1:0,performance.now(),matchMedia('(prefers-reduced-motion: reduce)').matches?0:visible?220:180);
  }
  #paintReveal(){
    if(!this.#fixed)return;
    const value=Math.min(this.#reveal.value,this.#clipLimit),cut=100*(1-value);
    this.#root.style.opacity=String(this.#reveal.value);
    this.#root.style.clipPath=this.#root.dataset.side==='bottom'?'inset(0 0 '+cut+'% 0)':'inset(0 '+cut+'% 0 0)';
    this.#root.style.visibility=value>0?'visible':'hidden';
  }
  hide(){
    if(this.#root.contains(document.activeElement))this.#fallback();
    this.#root.dataset.visible='false';this.#root.inert=true;
    if(this.#fixed){this.#revealTo(false);this.#paintReveal();}
  }
  /** Resolve the rectangle before label drawing, then present it once per frame. */
  position(anchor,viewport,reserved=[],preferred=[]){
    if(!anchor||!this.#key||!this.#size)return null;
    this.#clipLimit=1;
    if(this.#fixed&&this.#pending&&this.#lastPosition){
      const p=this.#lastPosition;
      // A new selection made via navigation can be behind the old closing
      // surface. Limit its visible slice to keep that new anchor protected.
      if(p.left<anchor.right&&p.right>anchor.left&&p.top<anchor.bottom&&p.bottom>anchor.top){
        this.#clipLimit=Math.max(0,Math.min(1,p.side==='bottom'?(anchor.top-p.top)/(p.bottom-p.top):(anchor.left-p.left)/(p.right-p.left)));
      }
      const value=Math.min(this.#reveal.value,this.#clipLimit);
      if(value===0)return null;
      return {...p,right:p.side==='right'?p.left+(p.right-p.left)*value:p.right,bottom:p.side==='bottom'?p.top+(p.bottom-p.top)*value:p.bottom};
    }
    const point=this.#fixed?fixedContextToolbar(anchor,this.#size,viewport):placeContextToolbar(anchor,this.#size,viewport,reserved,preferred);
    return point?{...point,right:point.left+this.#size.width,bottom:point.top+this.#size.height}:null;
  }
  layout(anchor,viewport,reserved=[]){
    this.present(this.position(anchor,viewport,reserved));
  }
  present(position){
    if(!position){this.hide();return;}
    if(this.#fixed&&this.#pending){this.#paintReveal();return;}
    if(position.side)this.#root.dataset.side=position.side;
    this.#lastPosition=position;
    this.#root.style.transform='translate('+position.left+'px,'+position.top+'px)';
    this.#root.dataset.visible='true';this.#root.inert=false;
    if(this.#fixed){this.#revealTo(true);this.#paintReveal();
      if(this.#editorOpen&&!this.#editor?.focused&&this.#editMotion.value===1)this.#paintEditor();
    }
  }
}
