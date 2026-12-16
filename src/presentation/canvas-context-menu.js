import {element,button,field} from './dom.js';
import {EditorSession} from './editor-session.js';
import {structureContextActions,atlasContextActions} from './context-toolbar.js';

const labels={'add-root':'Add root node','create-project':'Create project','create-note':'Create note',edit:'Edit node',add:'Add child',explore:'Explore',focus:'Focus','add-task':'Add task','edit-history':'Edit note','read-context':'Read note','delete-note':'Delete note','delete-node':'Delete node','delete-project':'Delete project','delete-task':'Delete task',pin:'Pin node',unpin:'Unpin node'};

/** The same availability policies used by the contextual toolbar, with
 * background creation and explicit menu-only actions. No domain rules here. */
export function canvasContextActions(layer,{node=null,model=null,writable=false,pin=null,spatial=true}={}){
  let ids=[];
  if(!node){
    const create={companies:'add-root',projects:'create-project',notes:'create-note'}[layer];
    if(writable&&create)ids.push(create);
  }else if(layer==='companies'&&model){
    ids=structureContextActions(model,writable,{spatial});
    if(pin)ids.push(pin);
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
  return ids.map(id=>({id,label:id==='edit-work'?(node.kind==='project'?'Edit project':'Edit task'):id==='toggle-project'?(node.collapsed?'Expand tasks':'Collapse tasks'):labels[id]}));
}

/** One canvas popover for every layer and entity. Only root creation
 * needs its existing compact name form; all other actions use their owners. */
export class CanvasContextMenu {
  #canvas;#root;#actions;#form;#input;#submit;#cancel;#status;#editor;#view;#point;#canCreate;#active=false;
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
  open(point,revision,actions,activate){
    if(!actions.length||!this.close({restoreFocus:false}))return false;
    this.#point=point;this.#active=true;
    this.#input.value='';this.#status.textContent='';this.#status.dataset.state='';
    this.#form.hidden=true;this.#actions.hidden=false;
    this.#actions.replaceChildren(...actions.map(({id,label})=>{
      const control=button(label,()=>{
        if(id==='add-root'){if(this.#canCreate())this.#showForm();return;}
        this.#dismiss(true);activate(id);
      },'quiet');control.dataset.action=id;return control;
    }));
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
    this.#root.hidePopover();if(restoreFocus)this.#canvas.focus({preventScroll:true});
  }
}
