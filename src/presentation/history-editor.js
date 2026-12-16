import {button,element,field} from './dom.js';
import {contextReferenceLabel,searchContextReferences} from '../application/atlas-query.js';
import {noteDocument,noteText} from '../domain/note-document.js';
import {noteBlockEditor} from './note-block-editor.js';
import {historyKinds} from '../domain/history.js';

const pad=n=>String(n).padStart(2,'0');
export function localHistoryTime(timestamp){
  const d=new Date(timestamp);
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
}

/** One form for capture and editing; reference identity never depends on display
 * name. Only a bounded search result and selected references are mounted. */
export function historyEditor({organization,entry,initialReferences=[],view,session,onSaved,onCancel,loadImage=async()=>null}){
  const original=entry??{title:'',content:'',kind:'note',timestamp:new Date().toISOString(),references:initialReferences};
  const form=element('form',undefined,'inspector-form');
  const title=element('input');title.name='history-title';title.required=true;title.maxLength=200;title.value=original.title;
  const time=element('input');time.type='datetime-local';time.step='1';time.name='history-time';time.required=true;time.value=localHistoryTime(original.timestamp);
  const initialTime=time.value;
  const kind=element('select');kind.name='history-kind';
  for(const value of historyKinds){const option=element('option',value);option.value=value;kind.append(option);}kind.value=original.kind;
  const save=element('button',entry?'Save changes':'Save entry');save.type='submit';
  const note=noteBlockEditor({document:noteDocument(original),noteId:entry?.id,loadImage,view,save});
  const search=element('input');search.type='search';search.placeholder='Search nodes, projects or tickets';search.setAttribute('aria-label','Find reference');
  const type=element('select');type.setAttribute('aria-label','Reference type');
  for(const value of ['node','project','ticket']){const option=element('option',value==='node'?'Structure':value==='project'?'Project':'Ticket');option.value=value;type.append(option);}
  const options=element('select');options.setAttribute('aria-label','Matching reference');
  const references=original.references.map(ref=>({...ref})),list=element('div',undefined,'history-references');
  let removals=[];
  const key=ref=>JSON.stringify([ref.type,ref.id]);
  let candidates=[];
  function renderChoices(){
    candidates=searchContextReferences(organization,search.value,30,type.value).filter(r=>!references.some(ref=>key(ref)===key(r.reference)));
    options.replaceChildren(...candidates.map((r,i)=>{const option=element('option',r.label);option.value=String(i);return option;}));
    add.disabled=!candidates.length;
  }
  function renderReferences(){
    for(const control of removals){const index=view.controls.indexOf(control);if(index>=0)view.controls.splice(index,1);}
    removals=[];
    list.replaceChildren(...references.map((ref,i)=>{
      const row=element('div',undefined,'history-reference');
      const label=contextReferenceLabel(organization,ref);
      const remove=button('Remove',()=>{if(save.disabled)return;references.splice(i,1);renderReferences();renderChoices();view.updateDirty();},'quiet');
      remove.setAttribute('aria-label','Remove reference '+label);
      removals.push(remove);row.append(element('span',label),remove);return row;
    }));
    view.controls.push(...removals);
    if(!references.length)list.append(element('p','General entry · no references','muted'));
  }
  const add=button('Add reference',()=>{
    const match=candidates[Number(options.value)];
    if(!match)return;
    references.push(match.reference);renderReferences();renderChoices();view.updateDirty();
  },'quiet');
  search.addEventListener('input',renderChoices);type.addEventListener('change',renderChoices);
  const dirty=()=>title.value!==original.title||time.value!==initialTime||kind.value!==original.kind||note.dirty()||JSON.stringify(references)!==JSON.stringify(original.references);
  view.draftChecks.push(dirty);view.controls.push(title,time,kind,search,type,options,add,save);
  form.addEventListener('input',view.updateDirty);form.addEventListener('change',view.updateDirty);
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(note.pending()||save.disabled)return;
    const id=entry?.id??crypto.randomUUID();
    let timestamp;
    try{timestamp=time.value===initialTime?original.timestamp:new Date(time.value).toISOString();}catch{view.announce('Enter a valid date and time');return;}
    const attachments=note.attachments();
    const command={type:entry?'history-update':'history-add',id,title:title.value,timestamp,kind:kind.value,document:note.document(),...(attachments.length?{attachments}:{}),references};
    if(await session.run(view,command,dirty))onSaved?.(id);
  });
  const actions=element('div',undefined,'editor-actions');actions.append(save);
  if(onCancel){const cancel=button('Cancel',onCancel,'quiet');view.controls.push(cancel);actions.append(cancel);}
  form.append(field('Title',title),field('Date and time',time),field('Type',kind),note.root,element('h3','References'),list,field('Reference type',type),search,options,add,actions);
  renderReferences();renderChoices();
  return form;
}

/** Quick capture is still the ordinary history-add command. The first
 * meaningful line supplies the required title without another input. */
export function nodeNoteCommand({id,nodeId,document,attachments=[],timestamp}){
  const firstLine=noteText(document).split(/\r?\n/).map(line=>line.trim()).find(Boolean);
  const title=firstLine?.slice(0,200).replace(/[\uD800-\uDBFF]$/,'').trimEnd()||
    (document.blocks.some(block=>block.type==='image')?'Screenshot note':'');
  if(!title)return null;
  return {type:'history-add',id,title,timestamp,kind:'note',document,
    ...(attachments.length?{attachments}:{}),references:[{type:'node',id:nodeId}]};
}

/** Minimal form for the selected Structure node. Use the same block editor,
 * draft lifecycle, attachments and revisioned save as the full History form. */
export function nodeNoteEditor({nodeId,view,session,loadImage}){
  const form=element('form',undefined,'inspector-form note-capture-form');
  const save=element('button','Save','primary');save.type='submit';save.disabled=!view.writable;
  const note=noteBlockEditor({document:{version:1,blocks:[]},loadImage,view,save,compact:true});
  const dirty=()=>note.dirty();
  view.draftChecks.push(dirty);view.controls.push(save);
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(note.pending()||save.disabled)return;
    const command=nodeNoteCommand({id:crypto.randomUUID(),nodeId,document:note.document(),attachments:note.attachments(),timestamp:new Date().toISOString()});
    if(!command){view.announce('Write a note or add an image before saving.','error');return;}
    await session.run(view,command,dirty);
  });
  form.append(note.root,save);
  return form;
}
