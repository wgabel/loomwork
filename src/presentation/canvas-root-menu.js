import {element,button,field} from './dom.js';
import {EditorSession} from './editor-session.js';

/** One background menu, independent of selection and graph size.
 * The existing revisioned command path owns creation and layout transitions. */
export class CanvasRootMenu {
  #canvas;#root;#action;#form;#input;#submit;#cancel;#status;#editor;#view;#point;#canCreate;#active=false;
  constructor(canvas,{execute,canCreate}){
    this.#canvas=canvas;this.#canCreate=canCreate;this.#editor=new EditorSession(execute);
    this.#root=element('div',undefined,'canvas-root-menu');
    this.#root.id='canvas-root-menu';this.#root.setAttribute('popover','manual');
    this.#root.setAttribute('role','group');this.#root.setAttribute('aria-label','Canvas actions');
    this.#action=button('Add root node',()=>this.#showForm(),'quiet');
    this.#form=element('form',undefined,'inspector-form');this.#form.hidden=true;
    this.#input=element('input');this.#input.name='external-name';this.#input.required=true;this.#input.maxLength=200;
    this.#submit=button('Add root node',null,'primary');this.#submit.type='submit';
    this.#cancel=button('Cancel',()=>this.close(),'quiet');
    this.#status=element('p','','muted');this.#status.setAttribute('role','status');
    this.#form.append(field('Root node name',this.#input),this.#submit,this.#cancel,this.#status);
    this.#root.append(this.#action,this.#form);document.body.append(this.#root);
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
      if(!this.#active||event.key!=='Escape')return;
      event.preventDefault();event.stopImmediatePropagation();this.close();
    },true);
    window.addEventListener('resize',()=>{if(this.#active)this.#position();});
  }
  get active(){return this.#active;}
  open(point,revision){
    if(!this.#canCreate()||!this.close({restoreFocus:false}))return false;
    this.#point=point;this.#active=true;
    this.#input.value='';this.#status.textContent='';this.#status.dataset.state='';
    this.#form.hidden=true;this.#action.hidden=false;
    for(const control of [this.#input,this.#submit,this.#cancel])control.disabled=false;
    this.#view=this.#editor.beginView({writable:true,revision,
      announce:(message,state='')=>{this.#status.textContent=message;this.#status.dataset.state=state;},
      onSaved:()=>this.#dismiss(true)});
    this.#view.controls.push(this.#input,this.#submit,this.#cancel);
    this.#view.draftChecks.push(()=>Boolean(this.#input.value));
    this.#root.showPopover();this.#position();
    this.#action.focus({preventScroll:true});return true;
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
    this.#action.hidden=true;this.#form.hidden=false;this.#position();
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
