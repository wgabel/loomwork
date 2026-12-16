import {addMentionReference} from '../application/mentions.js';
import {mentionPicker} from './mention-picker.js';
import {button,element,field} from './dom.js';
import {contextEntity,contextReferenceLabel,searchContextReferences} from '../application/atlas-query.js';
import {noteDocument} from '../domain/note-document.js';
import {noteBlockEditor} from './note-block-editor.js';
import {historyKinds} from '../domain/history.js';

const pad=n=>String(n).padStart(2,'0');
export function localHistoryTime(timestamp){
  const d=new Date(timestamp);
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())+':'+pad(d.getSeconds());
}

/** Same command builder for all capture and edit entry points. */
export function manuscriptCommand({entry=null,id,title='',timestamp,kind='note',document,attachments=[],references=[]}){
  const firstLine=document.blocks.reduce((text,block)=>text+(block.type==='text'?block.text:'\n'),'').split(/\r?\n/).map(line=>line.trim()).find(Boolean);
  const automatic=firstLine?.slice(0,200).replace(/[\uD800-\uDBFF]$/,'').trimEnd()||
    (document.blocks.some(block=>block.type==='image')?'Screenshot note':'');
  const name=title.trim()?title:automatic;
  if(!name||!references.length)return null;
  return {type:entry?'history-update':'history-add',id,title:name,timestamp,kind,document,
    ...(attachments.length?{attachments}:{}),references};
}
const kindLabel={note:'Note',meeting:'Meeting',decision:'Decision'};
const typeLabel={node:'Node',project:'Project',ticket:'Task'};
const dateLabel=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
const timeLabel=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false});
function referenceMark(type){
  const mark=element('span',undefined,'manuscript-reference-mark');mark.dataset.type=type;
  mark.setAttribute('aria-hidden','true');return mark;
}

/** One document-first form; metadata disclosure never replaces the draft. */
export function historyEditor({organization,entry=null,initialReferences=[],view,session,onSaved,loadImage=async()=>null}){
  const original=entry??{title:'',content:'',kind:'note',timestamp:new Date().toISOString(),references:initialReferences};
  const form=element('form',undefined,'inspector-form manuscript-form');
  // The editor validates timestamps and context itself, including when
  // the metadata controls are collapsed. Do not let native validation
  // suppress the submit event before the context picker can be revealed.
  form.noValidate=true;
  const paper=element('div',undefined,'manuscript-paper');
  const title=element('input',undefined,'manuscript-title');title.name='history-title';title.maxLength=200;title.value=original.title;
  title.placeholder='Title (optional)';title.setAttribute('aria-label','Note title');title.disabled=!view.writable;
  const time=element('input');time.type='datetime-local';time.step='1';time.name='history-time';time.value=localHistoryTime(original.timestamp);time.disabled=!view.writable;
  const initialTime=time.value;
  const kind=element('select');kind.name='history-kind';kind.disabled=!view.writable;
  for(const value of historyKinds){const option=element('option',kindLabel[value]);option.value=value;kind.append(option);}kind.value=original.kind;
  const save=element('button','Save','primary');save.type='submit';save.disabled=!view.writable;
  const note=noteBlockEditor({document:noteDocument(original),noteId:entry?.id,loadImage,view,save});
  paper.append(title,note.root);
  const metadata=element('section',undefined,'manuscript-metadata');
  const summary=element('div',undefined,'manuscript-summary');
  const stamp=element('span',undefined,'manuscript-stamp');
  const toggle=button('Details',()=>setExpanded(!expanded),'quiet manuscript-disclosure');
  toggle.setAttribute('aria-expanded','false');
  const chevron=element('span','⌄','manuscript-chevron');chevron.setAttribute('aria-hidden','true');toggle.append(chevron);
  summary.append(stamp,toggle);
  const chips=element('div',undefined,'manuscript-references');
  const details=element('div',undefined,'manuscript-details');details.dataset.open='false';details.inert=true;details.setAttribute('aria-hidden','true');
  const inner=element('div',undefined,'manuscript-details-inner'),fields=element('div',undefined,'manuscript-detail-fields');
  const dates=element('div',undefined,'manuscript-date-fields');dates.append(field('Date and time',time),field('Type',kind));
  const references=original.references.map(ref=>({...ref})),list=element('div',undefined,'history-references manuscript-link-list');
  const search=element('input');search.type='search';search.placeholder='Find a node, project or task…';search.setAttribute('aria-label','Find reference');search.disabled=!view.writable;
  const matches=element('div',undefined,'manuscript-matches');matches.setAttribute('aria-label','Matching references');
  fields.append(dates,element('h3','Linked context'),search,list,matches);inner.append(fields);details.append(inner);
  metadata.append(summary,chips,details);
  let expanded=false,removals=[],choices=[],referencePage=0,choicePage=0;
  const pageSize=2;
  const key=ref=>JSON.stringify([ref.type,ref.id]);
  function setExpanded(value){
    expanded=value;
    if(!value&&details.contains(globalThis.document.activeElement))toggle.focus({preventScroll:true});
    details.inert=!value;details.dataset.open=String(value);details.setAttribute('aria-hidden',String(!value));
    toggle.setAttribute('aria-expanded',String(value));
  }
  function unregister(controls){
    for(const control of controls){const i=view.controls.indexOf(control);if(i>=0)view.controls.splice(i,1);}
  }
  // Page metadata rather than making a second scrollable region. Search and
  // linked references share the same bounded slot, while the draft is untouched.
  function appendPageControls(target,controls,page,total,change,label){
    const count=Math.ceil(total/pageSize);
    if(count<=1)return;
    const nav=element('div',undefined,'manuscript-page-controls');
    const prev=button('‹',()=>{if(!save.disabled)change(page-1);},'quiet');
    const next=button('›',()=>{if(!save.disabled)change(page+1);},'quiet');
    prev.setAttribute('aria-label','Previous '+label);next.setAttribute('aria-label','Next '+label);
    prev.disabled=!view.writable||page===0;next.disabled=!view.writable||page===count-1;
    nav.append(prev,element('span',(page+1)+' / '+count),next);target.append(nav);
    controls.push(prev,next);
  }
  function refreshStamp(){
    const date=new Date(time.value);
    const dateText=Number.isFinite(date.getTime())?dateLabel.format(date)+' · '+(!entry&&time.value===initialTime?'at save':timeLabel.format(date)):'Choose a date';
    stamp.textContent=dateText+' · '+kindLabel[kind.value];
  }
  function renderChoices(){
    unregister(choices);choices=[];matches.replaceChildren();
    const query=search.value.trim();
    list.hidden=Boolean(query);
    if(!query)return;
    const candidates=['node','project','ticket'].flatMap(type=>searchContextReferences(organization,query,10,type))
      .filter(candidate=>!references.some(ref=>key(ref)===key(candidate.reference)));
    choicePage=Math.max(0,Math.min(choicePage,Math.ceil(candidates.length/pageSize)-1));
    for(const {reference,label} of candidates.slice(choicePage*pageSize,(choicePage+1)*pageSize)){
      const choice=button(undefined,()=>{
        if(save.disabled)return;
        references.push({...reference});referencePage=Math.floor((references.length-1)/pageSize);choicePage=0;search.value='';search.removeAttribute('aria-invalid');renderReferences();renderChoices();view.updateDirty();search.focus({preventScroll:true});
      },'quiet manuscript-match');
      choice.setAttribute('aria-label','Add reference '+label);choice.disabled=!view.writable;
      choice.append(referenceMark(reference.type),element('span',label),element('small',typeLabel[reference.type]),element('span','+','manuscript-add-mark'));choices.push(choice);matches.append(choice);
    }
    if(!choices.length)matches.append(element('p','No additional matching entities','muted'));
    appendPageControls(matches,choices,choicePage,candidates.length,page=>{choicePage=page;renderChoices();search.focus({preventScroll:true});},'matching references');
    view.controls.push(...choices);
  }
  function renderReferences(){
    unregister(removals);removals=[];chips.replaceChildren();list.replaceChildren();
    referencePage=Math.max(0,Math.min(referencePage,Math.ceil(references.length/pageSize)-1));
    for(const [i,ref] of references.entries()){
      const entity=contextEntity(organization,ref),label=contextReferenceLabel(organization,ref),name=entity?.name??entity?.title??label;
      const chip=element('span',undefined,'manuscript-chip');chip.title=typeLabel[ref.type]+': '+label;
      if(i<2){chip.append(referenceMark(ref.type),element('span',name));chips.append(chip);}
      if(i<referencePage*pageSize||i>=(referencePage+1)*pageSize)continue;
      const row=element('div',undefined,'history-reference');
      const remove=button('×',()=>{
        if(save.disabled)return;
        references.splice(i,1);renderReferences();renderChoices();view.updateDirty();search.focus({preventScroll:true});
      },'quiet manuscript-remove');
      remove.setAttribute('aria-label','Remove reference '+label);remove.title='Remove reference';remove.disabled=!view.writable;
      removals.push(remove);row.append(referenceMark(ref.type),element('span',label),remove);list.append(row);
    }
    if(references.length>2)chips.append(element('span','+'+(references.length-2),'manuscript-reference-count'));
    appendPageControls(list,removals,referencePage,references.length,page=>{referencePage=page;renderReferences();search.focus({preventScroll:true});},'linked references');
    view.controls.push(...removals);
    if(!references.length){
      chips.append(element('span','Linked context required','muted'));
      list.append(element('p','Link a node, project or task before saving.','muted'));
    }
  }
  search.addEventListener('input',()=>{choicePage=0;renderChoices();});
  for(const input of [title,note.body])mentionPicker(form,input,organization,id=>{
    if(addMentionReference(references,id)){
      referencePage=Math.floor((references.length-1)/pageSize);
      renderReferences();renderChoices();
    }
    view.updateDirty();
  });
  time.addEventListener('input',refreshStamp);kind.addEventListener('change',refreshStamp);
  const dirty=()=>title.value!==original.title||time.value!==initialTime||kind.value!==original.kind||note.dirty()||JSON.stringify(references)!==JSON.stringify(original.references);
  view.draftChecks.push(dirty);view.controls.push(title,time,kind,search,toggle,save);
  form.addEventListener('input',view.updateDirty);form.addEventListener('change',view.updateDirty);
  function requireContext(){
    if(references.length)return true;
    setExpanded(true);search.setAttribute('aria-invalid','true');
    view.announce('Link a node, project or task before saving.','error');
    search.focus({preventScroll:true});return false;
  }
  // Handle the visible Save action before the browser attempts form
  // submission; keyboard/programmatic submission uses the same guard.
  save.addEventListener('click',event=>{
    if(!note.pending()&&!save.disabled&&!requireContext())event.preventDefault();
  });
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    if(note.pending()||save.disabled||!requireContext())return;
    let timestamp;
    try{timestamp=time.value===initialTime?(entry?original.timestamp:new Date().toISOString()):new Date(time.value).toISOString();}
    catch{view.announce('Enter a valid date and time','error');setExpanded(true);time.focus();return;}
    const command=manuscriptCommand({entry,id:entry?.id??crypto.randomUUID(),title:title.value,timestamp,kind:kind.value,
      document:note.document(),attachments:note.attachments(),references});
    if(!command){view.announce('Write a note, add a screenshot or enter a title before saving.','error');return;}
    if(await session.run(view,command,dirty))onSaved?.(command.id);
  });
  const actions=element('div',undefined,'manuscript-actions');actions.append(save);
  form.append(paper,metadata,actions);
  refreshStamp();renderReferences();
  return form;
}
