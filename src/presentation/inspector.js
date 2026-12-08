import {element,button,field} from './dom.js';

/** One inspector for every entity type. Receives data and commands through ports. */
export class Inspector {
  #root;#callbacks;#key=null;#dirty=false;#pending=false;#toggleButton=null;
  constructor(root,callbacks){this.#root=root;this.#callbacks=callbacks;}
  get busy(){return this.#dirty||this.#pending;}
  reset(){this.#toggleButton=null;this.#key=null;this.#dirty=false;this.#pending=false;this.#root.replaceChildren();}
  render(model,{writable,revision}){
    const {node,parent,candidates,actions,children}=model;
    const key=JSON.stringify([node.id,revision,writable,node.name,node.parentId,children.length]);
    if(key===this.#key){if(this.#toggleButton)this.#toggleButton.textContent=this.#callbacks.collapsed(node.id)?'Expand':'Collapse';return;}
    this.#toggleButton=null;
    this.#key=key;this.#dirty=false;this.#pending=false;
    const heading=element('h2',node.name);
    const subtitle=element('p',node.kind+' · '+children.length+' direct children');
    const status=element('p','','inspector-status');status.setAttribute('role','status');
    const controls=[],draftChecks=[];
    const updateDirty=()=>{this.#dirty=draftChecks.some(check=>check());};
    const form=element('form',undefined,'inspector-form');
    const name=element('input');name.name='entity-name';name.value=node.name;name.required=true;name.maxLength=200;name.disabled=!writable;
    const save=button('Save name');save.type='submit';save.disabled=!writable;controls.push(name,save);
    form.append(field('Name',name),save);
    draftChecks.push(()=>name.value!==node.name);name.addEventListener('input',updateDirty);
    const id=element('code',node.id,'entity-id');
    const kind=element('p',node.kind,'entity-kind');
    const props=element('div',undefined,'inspector-properties');
    props.append(field('ID',id),field('Type',kind),form);
    const run=async(command)=>{
      if(this.#pending||!writable)return;
      this.#pending=true;
      for(const control of controls)control.disabled=true;
      status.textContent='Saving…';
      try{
        await this.#callbacks.execute(command,revision);
        if(this.#key===key){this.#dirty=false;this.#pending=false;status.textContent='Saved';}
      }catch(error){
        if(this.#key===key){status.textContent=error.message;this.#pending=false;}
      }finally{
        if(this.#key===key)for(const control of controls)control.disabled=false;
      }
    };
    form.addEventListener('submit',e=>{e.preventDefault();if(name.value.trim()!==node.name)run({type:'rename',id:node.id,name:name.value.trim()});});
    if(parent){
      const moveForm=element('form',undefined,'inspector-form');
      const select=element('select');select.name='entity-parent';select.disabled=!writable;
      for(const candidate of candidates){const option=element('option',candidate.name);option.value=candidate.id;select.append(option);}
      select.value=parent.id;
      const move=button('Move');move.type='submit';move.disabled=!writable;
      controls.push(select,move);moveForm.append(field('Parent',select),move);
      moveForm.addEventListener('submit',e=>{e.preventDefault();if(select.value!==parent.id)run({type:'move',id:node.id,parentId:select.value});});
      draftChecks.push(()=>select.value!==parent.id);select.addEventListener('change',updateDirty);
      props.append(moveForm);
    }
    const actionBlock=element('div',undefined,'inspector-actions');
    actionBlock.append(element('h3','Actions'));
    for(const action of actions){
      const addForm=element('form',undefined,'inspector-form');
      const input=element('input');input.name='child-name';input.required=true;input.maxLength=200;input.placeholder='New '+action.kind+' name';input.disabled=!writable;
      const add=button('Add '+action.kind);add.type='submit';add.disabled=!writable;controls.push(input,add);
      addForm.append(field('New '+action.kind,input),add);
      draftChecks.push(()=>Boolean(input.value));input.addEventListener('input',updateDirty);
      addForm.addEventListener('submit',e=>{e.preventDefault();if(input.value.trim())run({...action,id:crypto.randomUUID(),name:input.value.trim()});});
      actionBlock.append(addForm);
    }
    const nav=element('div',undefined,'actions');
    if(node.kind!=='person')nav.append(button('Focus',()=>this.#callbacks.focus(node.id)));
    if(children.length){this.#toggleButton=button(this.#callbacks.collapsed(node.id)?'Expand':'Collapse',()=>this.#callbacks.toggle(node.id));nav.append(this.#toggleButton);}
    const reset=button('Discard draft / refresh',()=>{if(this.#pending)return;this.#dirty=false;this.#key=null;this.#callbacks.refresh();});
    actionBlock.append(nav);
    const childList=element('div',undefined,'children');
    if(children.length)childList.append(element('h3','Children'));
    for(const childId of children.slice(0,100))childList.append(button(this.#callbacks.name(childId),()=>this.#callbacks.select(childId),'nav-item'));
    if(children.length>100)childList.append(element('p','Use search for remaining children.'));
    if(!writable)status.textContent='Read-only demo. Choose Local workspace to edit.';
    this.#root.replaceChildren(heading,subtitle,props,actionBlock,status,...(writable?[reset]:[]),childList);
  }
}
