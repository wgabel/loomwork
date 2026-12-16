import {nodeMentions} from './mention-picker.js';
import {element,button,field,searchableNodeSelect,borrowControls} from './dom.js';
import {renderWorkSection} from './work-section.js';
import {colorEditor} from './color-editor.js';
import {EditorSession} from './editor-session.js';
import {historyEditor} from './history-editor.js';
import {activateNoteMedia} from './note-media.js';

/** Owns live Structure editor controls and their shared command session.
 * The contextual shell borrows individual forms/sections; this source never opens as a panel. */
export class Inspector {
  #root;#callbacks;#session;#key=null;#status=null;#layoutControls=null;#createNote=null;
  constructor(root,callbacks){this.#root=root;this.#callbacks=callbacks;this.#session=new EditorSession((command,revision)=>callbacks.execute(command,revision));}
  get busy(){return this.#session.busy;}
  announce(message,state=''){if(this.#status){this.#status.textContent=message;this.#status.dataset.state=state;}}
  canLeave(){return this.#session.canLeave({onPending:()=>this.announce('Wait for the current save to finish.','error'),confirmDiscard:()=>window.confirm('Discard unsaved changes to this entity?')});}
  reset(){this.#createNote=null;this.#status=null;this.#layoutControls=null;this.#key=null;this.#session.reset();this.#root.replaceChildren();}
  clearSelection(){this.reset();this.#root.append(element('h2','Structure'),element('p','Select a node to inspect or edit it.','muted'));}
  /** Borrow existing controls and status with live EditorSession bindings.
   * Each loan owns its original slot, including temporarily opened sections. */
  borrowContextForm(action){
    if(action==='create-note')return this.#createNote?.()??null;
    const selectors={edit:'[name="entity-name"]',add:'[name="child-name"]','edit-color':'[name="entity-color"]',move:'[name="entity-parent"]','add-root':'[name="external-name"]'};
    const sections={relationships:'[data-context-section="relationships"]',placement:'.layout-settings',children:'[data-context-section="children"]','entity-details':'.entity-advanced',work:'.work-section'};
    const selector=selectors[action];
    let input=selector?this.#root.querySelector(selector):null;
    let section=input?.closest('form');
    if(selector&&(!section||input.disabled))return null;
    if(!selector&&sections[action]){
      section=this.#root.querySelector(sections[action]);
      if(!section||section.hidden)return null;
      input=section.querySelector('input:not(:disabled),select:not(:disabled),button:not(:disabled)');
    }
    return borrowControls(section,input,this.#status);
  }
  syncLayout(layout){
    if(!this.#layoutControls)return;
    const {section,pin,reset,arrows,mode}=this.#layoutControls;
    section.hidden=!layout?.spatial;
    pin.textContent=layout?.pinned?'Unpin position':'Pin position';
    pin.disabled=!layout?.enabled&&!layout?.pinned;
    reset.disabled=!layout?.spatial;
    for(const control of [...arrows,mode])control.disabled=!layout?.enabled;
  }
  render(model,{organization,writable,revision,color,layout}){
    const {node,parent,candidates,findParents,actions,children,canAddExternal,linkCandidates,findLinkTargets,links}=model;
    const key=JSON.stringify([node.id,revision,writable,node.name,node.parentId,children.length,color]);
    if(key===this.#key){this.syncLayout(layout);return;}
    const workWasOpen=Boolean(this.#root.querySelector('.work-section')?.open),layoutWasOpen=Boolean(this.#layoutControls?.section.open);
    this.#key=key;
    const heading=element('h2',node.name);
    const subtitle=element('p',children.length+' direct '+(children.length===1?'child':'children'));
    const status=element('p','','inspector-status');status.setAttribute('role','status');this.#status=status;
    const header=element('div',undefined,'entity-heading');header.append(heading,subtitle);
    const view=this.#session.beginView({writable,revision,announce:(message,state)=>this.announce(message,state),confirmOtherDraft:()=>window.confirm('Saving this action will discard other unsaved changes. Continue?')});
    const {controls,draftChecks,updateDirty}=view;
    // Build the notepad only when requested. Hidden node inspectors must not
    // allocate text drafts or activate screenshot media for every selection.
    this.#createNote=writable?()=>{
      const controlCount=controls.length,checkCount=draftChecks.length;
      const capture=historyEditor({organization,initialReferences:[{type:'node',id:node.id}],view,session:this.#session,loadImage:this.#callbacks.loadImage});
      this.#root.append(capture);
      const borrowed=borrowControls(capture,capture.querySelector('[name="history-content"]'),status);
      const release=borrowed.release,stopMedia=activateNoteMedia(borrowed.content);
      borrowed.release=()=>{
        stopMedia();release();capture.remove();
        controls.splice(controlCount);draftChecks.splice(checkCount);updateDirty();
      };
      return borrowed;
    }:null;
    const form=element('form',undefined,'inspector-form');
    const name=element('input');name.name='entity-name';name.value=node.name;name.required=true;name.maxLength=200;name.disabled=!writable;
    const save=button('Save name',null,'primary');save.type='submit';save.disabled=!writable;controls.push(name,save);
    form.append(field('Name',name));
    const mentions=nodeMentions(form,organization,node.id,view,id=>this.#callbacks.select(id));
    form.addEventListener('change',()=>{save.textContent=mentions.dirty()?'Save changes':'Save name';});
    form.append(save);
    const nameDirty=()=>name.value!==node.name||mentions.dirty();draftChecks.push(nameDirty);name.addEventListener('input',updateDirty);
    const id=element('code',node.id,'entity-id');
    const props=element('div',undefined,'inspector-properties');
    props.append(element('h3','Properties'),form);
    const advanced=element('details',undefined,'entity-advanced');advanced.append(element('summary','Entity details'),field('ID',id));
    const run=(command,ownDraft)=>this.#session.run(view,command,ownDraft);
    form.addEventListener('submit',e=>{e.preventDefault();if(nameDirty())run({type:'rename',id:node.id,name:name.value.trim(),...(mentions.dirty()?{mentionIds:mentions.ids}:{})},nameDirty);});
    const editor=colorEditor({id:node.id,color,custom:node.color,writable,onSave:command=>run(command,colorDirty)});
    const colorDirty=()=>editor.input.value!==color;draftChecks.push(colorDirty);editor.input.addEventListener('input',updateDirty);
    controls.push(editor.input,editor.save);if(node.color)controls.push(editor.reset);props.append(editor.form);
    if(parent){
      const moveForm=element('form',undefined,'inspector-form');
      const {search,select}=searchableNodeSelect({name:'entity-parent',choices:candidates,selected:parent.id,find:findParents,writable,onSearch:updateDirty});
      const move=button('Move');move.type='submit';move.disabled=!writable;
      controls.push(search,select,move);moveForm.append(field('Find parent',search),field('Parent',select),move);
      moveForm.addEventListener('submit',e=>{e.preventDefault();if(select.value!==parent.id)run({type:'move',id:node.id,parentId:select.value},parentDirty);});
      const parentDirty=()=>select.value!==parent.id;draftChecks.push(parentDirty);select.addEventListener('change',updateDirty);
      props.append(moveForm);
    }
    const actionBlock=element('div',undefined,'inspector-actions');
    actionBlock.append(element('h3','Actions'));
    for(const action of actions){
      const addForm=element('form',undefined,'inspector-form');
      const input=element('input');input.name='child-name';input.required=true;input.maxLength=200;input.placeholder='New node name';input.disabled=!writable;
      const add=button('Add node');add.type='submit';add.disabled=!writable;controls.push(input,add);
      addForm.append(field('New node',input),add);
      const childDirty=()=>Boolean(input.value);draftChecks.push(childDirty);input.addEventListener('input',updateDirty);
      addForm.addEventListener('submit',e=>{e.preventDefault();if(input.value.trim())run({...action,id:crypto.randomUUID(),name:input.value.trim()},childDirty);});
      actionBlock.append(addForm);
    }
    if(canAddExternal){
      const externalForm=element('form',undefined,'inspector-form');
      const externalName=element('input');externalName.name='external-name';externalName.required=true;externalName.maxLength=200;externalName.disabled=!writable;
      const add=button('Add root node');add.type='submit';add.disabled=!writable;
      controls.push(externalName,add);
      externalForm.append(field('Root node name',externalName),add);
      const dirty=()=>Boolean(externalName.value);draftChecks.push(dirty);externalName.addEventListener('input',updateDirty);
      externalForm.addEventListener('submit',e=>{e.preventDefault();if(externalName.value.trim())run({type:'add',id:crypto.randomUUID(),parentId:null,name:externalName.value.trim()},dirty);});
      actionBlock.append(externalForm);
    }
    const collaboration=element('div',undefined,'children');collaboration.dataset.contextSection='relationships';
    if(links.length||linkCandidates.length){
      collaboration.append(element('h3','Collaboration'));
      for(const link of links){
        const row=element('div',undefined,'actions'),other=link.externalId===node.id?link.internalId:link.externalId;
        row.append(button(this.#callbacks.name(other),()=>this.#callbacks.select(other),'nav-item'));
        const remove=button('Remove link',()=>{if(window.confirm('Remove this collaboration link?'))run({type:'unlink',id:link.id});});
        remove.disabled=!writable;controls.push(remove);row.append(remove);collaboration.append(row);
      }
      if(linkCandidates.length){
        const form=element('form',undefined,'inspector-form');
        const {search,select:target}=searchableNodeSelect({name:'collaboration-target',choices:linkCandidates,find:findLinkTargets,writable,onSearch:updateDirty});
        const initial=target.value,dirty=()=>target.value!==initial;draftChecks.push(dirty);target.addEventListener('change',updateDirty);
        const add=button('Link to node');add.type='submit';add.disabled=!writable;controls.push(search,target,add);
        form.append(field('Find link target',search),field('Node in primary structure',target),add);
        form.addEventListener('submit',e=>{e.preventDefault();if(target.value)run({type:'link',id:crypto.randomUUID(),externalId:node.id,internalId:target.value},dirty);});
        collaboration.append(form);
      }
    }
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
    const childList=element('div',undefined,'children');childList.dataset.contextSection='children';
    if(children.length)childList.append(element('h3','Children'));
    for(const childId of children.slice(0,100))childList.append(button(this.#callbacks.name(childId),()=>this.#callbacks.select(childId),'nav-item'));
    if(children.length>100)childList.append(element('p','Use search for remaining children.'));
    if(!writable)status.textContent='Read-only demo. Choose Local workspace to edit.';
    const workSection=renderWorkSection(model.work,{writable,controls,draftChecks,updateDirty,run});workSection.open=workWasOpen;
    this.#root.replaceChildren(header,props,actionBlock,status,workSection,childList,...(links.length||linkCandidates.length?[collaboration]:[]),advanced);
  }
}
