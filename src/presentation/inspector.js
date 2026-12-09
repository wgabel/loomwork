import {element,button,field} from './dom.js';
import {renderWorkSection} from './work-section.js';
import {colorEditor} from './color-editor.js';

/** One inspector for every entity type. Receives data and commands through ports. */
export class Inspector {
  #root;#callbacks;#key=null;#dirty=false;#pending=false;#toggleButton=null;#status=null;#layoutControls=null;
  constructor(root,callbacks){this.#root=root;this.#callbacks=callbacks;}
  get busy(){return this.#dirty||this.#pending;}
  announce(message,state=''){if(this.#status){this.#status.textContent=message;this.#status.dataset.state=state;}}
  canLeave(){if(this.#pending){this.announce('Wait for the current save to finish.','error');return false;}return !this.#dirty||window.confirm('Discard unsaved changes to this entity?');}
  reset(){this.#status=null;this.#toggleButton=null;this.#layoutControls=null;this.#key=null;this.#dirty=false;this.#pending=false;this.#root.replaceChildren();}
  syncLayout(layout){
    if(!this.#layoutControls)return;
    const {section,pin,reset,arrows,mode}=this.#layoutControls;
    section.hidden=!layout?.radial;
    pin.textContent=layout?.pinned?'Unpin position':'Pin position';
    pin.disabled=!layout?.enabled&&!layout?.pinned;
    reset.disabled=!layout?.radial;
    for(const control of [...arrows,mode])control.disabled=!layout?.enabled;
  }
  render(model,{writable,revision,color,layout}){
    const {node,parent,candidates,findParents,actions,children,canAddExternal,externalTypes,linkCandidates,links}=model;
    const key=JSON.stringify([node.id,revision,writable,node.name,node.parentId,children.length,color]);
    if(key===this.#key){if(this.#toggleButton)this.#toggleButton.textContent=this.#callbacks.collapsed(node.id)?'Expand':'Collapse';this.syncLayout(layout);return;}
    const workWasOpen=Boolean(this.#root.querySelector('.work-section')?.open),layoutWasOpen=Boolean(this.#layoutControls?.section.open);
    this.#toggleButton=null;
    this.#key=key;this.#dirty=false;this.#pending=false;
    const heading=element('h2',node.name);
    const subtitle=element('p',children.length+' direct '+(children.length===1?'child':'children'));
    const status=element('p','','inspector-status');status.setAttribute('role','status');this.#status=status;
    const header=element('div',undefined,'entity-heading');header.append(heading,subtitle);
    const controls=[],draftChecks=[];
    const updateDirty=()=>{this.#dirty=draftChecks.some(check=>check());};
    const form=element('form',undefined,'inspector-form');
    const name=element('input');name.name='entity-name';name.value=node.name;name.required=true;name.maxLength=200;name.disabled=!writable;
    const save=button('Save name',null,'primary');save.type='submit';save.disabled=!writable;controls.push(name,save);
    form.append(field('Name',name),save);
    const nameDirty=()=>name.value!==node.name;draftChecks.push(nameDirty);name.addEventListener('input',updateDirty);
    const id=element('code',node.id,'entity-id');
    const props=element('div',undefined,'inspector-properties');
    props.append(element('h3','Properties'),form);
    const advanced=element('details',undefined,'entity-advanced');advanced.append(element('summary','Entity details'),field('ID',id));
    const run=async(command,ownDraft)=>{
      if(this.#pending||!writable)return;
      if(draftChecks.some(check=>check!==ownDraft&&check())&&!window.confirm('Saving this action will discard other unsaved changes. Continue?'))return;
      this.#pending=true;
      for(const control of controls)control.disabled=true;
      this.announce('Saving…');
      try{
        await this.#callbacks.execute(command,revision);
        if(this.#key===key){this.#dirty=false;this.#pending=false;this.announce('Changes saved','success');}
      }catch(error){
        if(this.#key===key){this.announce(error.message,'error');this.#pending=false;}
      }finally{
        if(this.#key===key)for(const control of controls)control.disabled=false;
      }
    };
    form.addEventListener('submit',e=>{e.preventDefault();if(name.value.trim()!==node.name)run({type:'rename',id:node.id,name:name.value.trim()},nameDirty);});
    const editor=colorEditor({id:node.id,color,custom:node.color,writable,onSave:command=>run(command,colorDirty)});
    const colorDirty=()=>editor.input.value!==color;draftChecks.push(colorDirty);editor.input.addEventListener('input',updateDirty);
    controls.push(editor.input,editor.save);if(node.color)controls.push(editor.reset);props.append(editor.form);
    if(parent){
      const moveForm=element('form',undefined,'inspector-form');
      const search=element('input');search.type='search';search.placeholder='Search nodes';search.disabled=!writable;
      const select=element('select');select.name='entity-parent';select.disabled=!writable;
      for(const candidate of candidates){const option=element('option',candidate.name);option.value=candidate.id;select.append(option);}
      select.value=parent.id;
      const move=button('Move');move.type='submit';move.disabled=!writable;
      controls.push(search,select,move);moveForm.append(field('Find parent',search),field('Parent',select),move);
      search.addEventListener('input',()=>{
        const current=select.value;
        select.replaceChildren(...findParents(search.value,current).map(candidate=>{const option=element('option',candidate.name);option.value=candidate.id;return option;}));
        select.value=current;updateDirty();
      });
      moveForm.addEventListener('submit',e=>{e.preventDefault();if(select.value!==parent.id)run({type:'move',id:node.id,parentId:select.value},parentDirty);});
      const parentDirty=()=>select.value!==parent.id;draftChecks.push(parentDirty);select.addEventListener('change',updateDirty);
      props.append(moveForm);
    }
    const actionBlock=element('div',undefined,'inspector-actions');
    actionBlock.append(element('h3','Actions'));
    for(const action of actions){
      const addForm=element('form',undefined,'inspector-form');
      const input=element('input');input.name='child-name';input.required=true;input.maxLength=200;input.placeholder='New '+action.kind+' name';input.disabled=!writable;
      const add=button('Add '+action.kind);add.type='submit';add.disabled=!writable;controls.push(input,add);
      addForm.append(field('New '+action.kind,input),add);
      const childDirty=()=>Boolean(input.value);draftChecks.push(childDirty);input.addEventListener('input',updateDirty);
      addForm.addEventListener('submit',e=>{e.preventDefault();if(input.value.trim())run({...action,id:crypto.randomUUID(),name:input.value.trim()},childDirty);});
      actionBlock.append(addForm);
    }
    if(canAddExternal){
      const externalForm=element('form',undefined,'inspector-form');
      const externalName=element('input');externalName.name='external-name';externalName.required=true;externalName.maxLength=200;externalName.disabled=!writable;
      const type=element('select');type.name='organization-type';type.disabled=!writable;
      const none=element('option','None');none.value='';type.append(none);
      for(const value of externalTypes){const option=element('option',value);option.value=value;type.append(option);}
      const add=button('Add root node');add.type='submit';add.disabled=!writable;
      controls.push(externalName,type,add);
      externalForm.append(field('Root node name',externalName),field('Optional relationship',type),add);
      const dirty=()=>Boolean(externalName.value);draftChecks.push(dirty);externalName.addEventListener('input',updateDirty);
      externalForm.addEventListener('submit',e=>{e.preventDefault();if(externalName.value.trim())run({type:'add',kind:'node',id:crypto.randomUUID(),parentId:null,...(type.value?{organizationType:type.value}:{}),name:externalName.value.trim()},dirty);});
      actionBlock.append(externalForm);
    }
    const collaboration=element('div',undefined,'children');
    if(links.length||linkCandidates.length){
      collaboration.append(element('h3','Collaboration'));
      for(const link of links){
        const row=element('div',undefined,'actions'),other=link.externalId===node.id?link.internalId:link.externalId;
        row.append(button(this.#callbacks.name(other),()=>this.#callbacks.select(other),'nav-item'));
        const remove=button('Remove link',()=>{if(window.confirm('Remove this collaboration link?'))run({type:'unlink',id:link.id});});
        remove.disabled=!writable;controls.push(remove);row.append(remove);collaboration.append(row);
      }
      if(linkCandidates.length){
        const form=element('form',undefined,'inspector-form'),target=element('select');target.name='collaboration-target';target.disabled=!writable;
        for(const candidate of linkCandidates){const option=element('option',candidate.name);option.value=candidate.id;target.append(option);}
        const add=button('Link to node');add.type='submit';add.disabled=!writable;controls.push(target,add);
        form.append(field('Node in primary structure',target),add);
        form.addEventListener('submit',e=>{e.preventDefault();run({type:'link',id:crypto.randomUUID(),externalId:node.id,internalId:target.value});});
        collaboration.append(form);
      }
    }
    const nav=element('div',undefined,'actions');
    nav.append(button('Focus',()=>this.#callbacks.focus(node.id)));
    if(children.length){this.#toggleButton=button(this.#callbacks.collapsed(node.id)?'Expand':'Collapse',()=>this.#callbacks.toggle(node.id));nav.append(this.#toggleButton);}
    const reset=button('Discard draft / refresh',()=>{if(!this.canLeave())return;this.#dirty=false;this.#key=null;this.#callbacks.refresh();});
    actionBlock.append(nav);
    const layoutSection=element('details',undefined,'layout-settings');
    layoutSection.append(element('summary','Canvas placement'));
    layoutSection.open=layoutWasOpen;
    const pin=button('Pin position',()=>this.#callbacks.layout(pin.textContent==='Pin position'?'pin':'unpin',node.id));
    const resetLayout=button('Reset branch layout',()=>this.#callbacks.layout('reset-branch',node.id));
    const pinActions=element('div',undefined,'layout-actions');pinActions.append(pin,resetLayout);
    const mode=element('input');mode.type='checkbox';
    const modeLabel=element('label',undefined,'layout-mode');modeLabel.append(mode,element('span','Move only selected node'));
    const direction=element('div',undefined,'layout-nudge');
    const arrows=[['←','left',-24,0],['↑','up',0,-24],['↓','down',0,24],['→','right',24,0]].map(([symbol,label,x,y])=>{
      const b=button(symbol,()=>this.#callbacks.layout('nudge',node.id,x,y,mode.checked));
      b.setAttribute('aria-label','Move '+label);return b;
    });
    direction.append(...arrows);layoutSection.append(pinActions,modeLabel,direction);
    this.#layoutControls={section:layoutSection,pin,reset:resetLayout,mode,arrows};this.syncLayout(layout);
    actionBlock.append(layoutSection);
    const childList=element('div',undefined,'children');
    if(children.length)childList.append(element('h3','Children'));
    for(const childId of children.slice(0,100))childList.append(button(this.#callbacks.name(childId),()=>this.#callbacks.select(childId),'nav-item'));
    if(children.length>100)childList.append(element('p','Use search for remaining children.'));
    if(!writable)status.textContent='Read-only demo. Choose Local workspace to edit.';
    const workSection=renderWorkSection(model.work,{writable,controls,draftChecks,updateDirty,run});workSection.open=workWasOpen;
    this.#root.replaceChildren(header,props,actionBlock,status,workSection,...(writable?[reset]:[]),childList,...(links.length||linkCandidates.length?[collaboration]:[]),advanced);
  }
}
