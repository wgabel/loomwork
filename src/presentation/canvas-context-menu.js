import {element,button,field} from './dom.js';
import {EditorSession} from './editor-session.js';
import {structureContextActions,atlasContextActions} from './context-toolbar.js';

const labels={expand:'Expand',collapse:'Collapse',projects:'Open Projects',history:'Open History','add-root':'Add root node','create-project':'Create project','create-note':'Create note',edit:'Edit node',add:'Add child',explore:'Explore',focus:'Focus','add-task':'Add task','edit-history':'Edit note','read-context':'Read note','delete-note':'Delete note','delete-node':'Delete node','delete-project':'Delete project','delete-task':'Delete task',pin:'Pin node',unpin:'Unpin node'};

const iconPaths = {
  expand: 'M6 9L12 15L18 9',
  collapse: 'M6 15L12 9L18 15',
  projects: "M3 7H9L11 9H21V20H3Z M3 7V4H10L12 6H21V9",
  history: "M12 8V12L15 14 M3 12a9 9 0 1 0 3-7 M3 3V8H8",
  "edit-history": "M4 20l4-1 12-12-3-3L5 16z M14 7l3 3",
  "edit-work": "M4 20l4-1 12-12-3-3L5 16z M14 7l3 3",
  "add-task": "M12 5v14M5 12h14",
  "edit": "M4 20l4-1 12-12-3-3L5 16z M14 7l3 3",
  "add": "M12 5v14M5 12h14",
  "create-project": "M3 7H9L11 9H21V20H3Z M12 11V17 M9 14H15",
  "create-note": "M5 3H14L19 8V21H5Z M14 3V8H19 M12 11V17 M9 14H15",
  "explore": "M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  "focus": "M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4",
  "add-root": "M4 20h16M12 16V4M7 9h10",
  "read-context": "M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h8",
  "delete-node": "M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 10v7 M14 10v7",
  "pin": "M9 4h6 M10 4v6l-3 4v2h10v-2l-3-4V4 M12 16v5",
  "unpin": "M9 4h6 M10 4v3 M14 4v6l3 4v2h-4 M7 14v2h2 M12 17v4 M4 4l16 16",
  "toggle-project": "M4 6h16 M4 12h10 M4 18h10 M17 14l3 3 3-3"
};
const groups = [
  ['expand','collapse','projects','history','explore','focus','read-context','toggle-project'],
  ['edit','edit-work','edit-history','pin','unpin'],
  ['add-root','add','add-task','create-project','create-note'],
  ['delete-node','delete-project','delete-task','delete-note']
];

function actionIcon(id, expanded){
  const namespace='http://www.w3.org/2000/svg';
  const icon=document.createElementNS(namespace,'svg');
  icon.setAttribute('viewBox','0 0 24 24');
  icon.setAttribute('aria-hidden','true');
  const path=document.createElementNS(namespace,'path');
  path.setAttribute('d',expanded?'M4 6h16 M4 12h10 M4 18h10 M17 18l3-3 3 3':iconPaths[id]??iconPaths['delete-node']);
  icon.append(path);
  return icon;
}

/** The same availability policies used by the contextual toolbar, with
 * background creation and explicit menu-only actions. No domain rules here. */
export function canvasContextActions(layer,{node=null,model=null,writable=false,pin=null,spatial=true,focused=false}={}){
  let ids=[];
  if(!node){
    const create={companies:'add-root',projects:'create-project',notes:'create-note'}[layer];
    if(writable&&create)ids.push(create);
  }else if(layer==='companies'&&node.destination){
    ids=[node.destination];
    if(pin)ids.push(pin);
  }else if(layer==='companies'&&model){
    ids=structureContextActions(model,writable,{spatial});
    if(spatial&&!focused&&model.children?.length)ids.unshift(node.collapsed?'expand':'collapse');
    if(pin&&!focused)ids.push(pin);
    if(writable&&model.canDelete)ids.push('delete-node');
  }else if(layer==='projects'&&['project','ticket'].includes(node.kind)){
    ids=atlasContextActions(node,writable,layer);
    if(writable)ids.splice(ids.indexOf('explore'),0,'create-note');
    if(node.kind==='project'&&node.total>0)ids.push('toggle-project');
    if(writable)ids.push(node.kind==='project'?'delete-project':'delete-task');
  }else if(layer==='notes'&&['note','meeting','decision'].includes(node.kind)){
    ids=atlasContextActions(node,writable,layer);
    ids.splice(ids.indexOf('explore'),0,'read-context',...(writable?['delete-note']:[]));
  }
  return ids.map(id=>({id,label:id==='explore'&&focused?'Exit Explore':id==='edit-work'?(node.kind==='project'?'Edit project':'Edit task'):id==='toggle-project'?(node.collapsed?'Expand tasks':'Collapse tasks'):labels[id]}));
}

/** One canvas popover for every layer and entity. Only root creation
 * needs its existing compact name form; all other actions use their owners. */
export class CanvasContextMenu {
  #canvas;#root;#actions;#form;#input;#submit;#cancel;#status;#editor;#view;#point;#returnFocus;#canCreate;#active=false;
  constructor(canvas,{execute,canCreate}){
    this.#canvas=canvas;this.#canCreate=canCreate;this.#editor=new EditorSession(execute);
    this.#root=element('div',undefined,'canvas-context-menu');
    this.#root.id='canvas-context-menu';this.#root.setAttribute('popover','manual');
    this.#root.setAttribute('role','group');this.#root.setAttribute('aria-label','Canvas actions');
    this.#actions=element('div',undefined,'canvas-context-menu-actions');
    this.#form=element('form',undefined,'inspector-form');this.#form.hidden=true;
    this.#input=element('input');this.#input.name='external-name';this.#input.required=true;this.#input.maxLength=200;
    this.#submit=button('Add root node',null,'primary');this.#submit.type='submit';
    this.#cancel=button('Cancel',()=>this.close(),'quiet');
    this.#status=element('p','','muted');this.#status.setAttribute('role','status');
    this.#form.append(field('Root node name',this.#input),this.#submit,this.#cancel,this.#status);
    this.#root.append(this.#actions,this.#form);document.body.append(this.#root);
    this.#input.addEventListener('input',()=>this.#view?.updateDirty());
    this.#form.addEventListener('submit',event=>{
      event.preventDefault();
      const name=this.#input.value.trim();
      if(!name||!this.#canCreate()||!this.#view)return;
      this.#editor.run(this.#view,{type:'add',id:crypto.randomUUID(),parentId:null,name},this.#view.draftChecks[0]);
    });
    document.addEventListener('pointerdown',event=>{
      if(this.#active&&!this.#root.contains(event.target)&&!this.close({restoreFocus:false})){
        event.preventDefault();event.stopImmediatePropagation();
      }
    },true);
    document.addEventListener('keydown',event=>{
      if(!this.#active||event.key!=='Escape'||event.target?.closest?.('[aria-controls^=mentions-][aria-activedescendant]'))return;
      event.preventDefault();event.stopImmediatePropagation();this.close();
    },true);
    this.#root.addEventListener('keydown',event=>{
      if(this.#form.hidden&&['ArrowDown','ArrowUp','Home','End'].includes(event.key)){
        const controls=[...this.#actions.querySelectorAll('button')],i=controls.indexOf(document.activeElement);
        const next=event.key==='Home'?0:event.key==='End'?controls.length-1:(i+(event.key==='ArrowDown'?1:-1)+controls.length)%controls.length;
        event.preventDefault();controls[next]?.focus({preventScroll:true});
      }
    });
    window.addEventListener('resize',()=>{if(this.#active)this.#position();});
  }
  get active(){return this.#active;}
  open(point,revision,actions,activate,returnFocus=this.#canvas){
    if(!actions.length||!this.close({restoreFocus:false}))return false;
    this.#point=point;this.#returnFocus=returnFocus;this.#active=true;
    this.#input.value='';this.#status.textContent='';this.#status.dataset.state='';
    this.#form.hidden=true;this.#actions.hidden=false;
    const sections=groups.map(group=>actions.filter(({id})=>group.includes(id))).filter(section=>section.length);
    this.#actions.replaceChildren(...sections.flatMap((section,index)=>[
      ...(index?[element('hr',undefined,'canvas-context-divider')]:[]),
      ...section.map(({id,label})=>{
          const control=button(label,()=>{
          if(id==='add-root'){if(this.#canCreate())this.#showForm();return;}
          this.#dismiss(true);activate(id);
        },'quiet');
        control.dataset.action=id;
        control.prepend(actionIcon(id,id==='toggle-project'&&label==='Collapse tasks'));
        return control;
      })
    ]));
    for(const control of [this.#input,this.#submit,this.#cancel])control.disabled=false;
    this.#view=this.#editor.beginView({writable:true,revision,
      announce:(message,state='')=>{this.#status.textContent=message;this.#status.dataset.state=state;},
      onSaved:()=>this.#dismiss(true)});
    this.#view.controls.push(this.#input,this.#submit,this.#cancel);
    this.#view.draftChecks.push(()=>Boolean(this.#input.value));
    this.#root.showPopover();this.#position();
    this.#actions.querySelector('button')?.focus({preventScroll:true});return true;
  }
  #position(){
    const rect=this.#canvas.getBoundingClientRect(),margin=8;
    const left=Math.max(margin,rect.left+margin),top=Math.max(margin,rect.top+margin);
    const right=Math.min(innerWidth-margin,rect.right-margin),bottom=Math.min(innerHeight-margin,rect.bottom-margin);
    this.#root.style.maxWidth=Math.max(1,right-left)+'px';
    this.#root.style.maxHeight=Math.max(1,bottom-top)+'px';
    this.#root.style.left=Math.max(left,Math.min(this.#point.x,right-this.#root.offsetWidth))+'px';
    this.#root.style.top=Math.max(top,Math.min(this.#point.y,bottom-this.#root.offsetHeight))+'px';
  }
  #showForm(){
    this.#actions.hidden=true;this.#form.hidden=false;this.#position();
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      this.#form.animate([{opacity:0,transform:'translateY(-4px)'},{opacity:1,transform:'translateY(0)'}],{duration:160,easing:'ease-out'});
    this.#input.focus({preventScroll:true});
  }
  close({restoreFocus=true}={}){
    if(!this.#active)return true;
    if(!this.#editor.canLeave({confirmDiscard:()=>window.confirm('Discard the new root node name?'),
      onPending:()=>{this.#status.textContent='Wait for the current save to finish.';}}))return false;
    this.#dismiss(restoreFocus);return true;
  }
  #dismiss(restoreFocus){
    this.#active=false;this.#view=null;this.#editor.clearView();
    this.#root.hidePopover();if(restoreFocus)this.#returnFocus.focus({preventScroll:true});
  }
}
