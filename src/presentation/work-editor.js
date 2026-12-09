import {element,button,field,searchableNodeSelect} from './dom.js';
import {workStatusNames} from './work-status.js';

const input=(name,value='')=>{const el=element('input');el.name=name;el.value=value;el.required=true;el.maxLength=200;return el;};
const select=(name,choices)=>{const el=element('select');el.name=name;el.required=true;for(const choice of choices){const option=element('option',choice.title);option.value=choice.id;el.append(option);}return el;};
function nodeChoice(name,label,find,id,writable,updateDirty){
  const searcher=(query,include)=>find(query,include).map(n=>({id:n.id,name:n.title}));
  const {search,select}=searchableNodeSelect({name,choices:searcher('',id),selected:id,find:searcher,writable,onSearch:updateDirty});
  search.name=name+'-search';search.setAttribute('aria-label','Find '+label.toLowerCase());select.required=true;
  return {controls:[search,select],fields:[search,field(label,select)],value:()=>select.value};
}
/** A bounded, explicit participant list; ownership and task assignment remain
 * independent. Register dynamic removal controls in the existing save view. */
function participants(initial,find,view){
  const ids=[...initial],root=element('details'),list=element('div',undefined,'history-references');
  const search=element('input');search.type='search';search.name='participant-search';search.placeholder='Search nodes';search.setAttribute('aria-label','Find participant');
  const choice=select('participant-choice',[]);choice.required=false;choice.setAttribute('aria-label','Matching participant');
  const add=button('Add participant',()=>{if(!choice.value||ids.includes(choice.value))return;ids.push(choice.value);refresh();view.updateDirty();},'quiet');
  const summary=element('summary','Participants (optional)');
  let removals=[];
  function refresh(){
    summary.textContent='Participants'+(ids.length?' · '+ids.length:' (optional)');
    for(const control of removals){const index=view.controls.indexOf(control);if(index>=0)view.controls.splice(index,1);}
    removals=[];list.replaceChildren(...ids.map(id=>{
      const label=find('',id).find(n=>n.id===id)?.title??id;
      const remove=button('Remove',()=>{ids.splice(ids.indexOf(id),1);refresh();view.updateDirty();},'quiet');
      remove.setAttribute('aria-label','Remove participant '+label);remove.disabled=!view.writable;removals.push(remove);
      const row=element('div',undefined,'history-reference');row.append(element('span',label),remove);return row;
    }));
    view.controls.push(...removals);
    const matches=find(search.value).filter(n=>!ids.includes(n.id));choice.replaceChildren(...matches.map(n=>{const o=element('option',n.title);o.value=n.id;return o;}));
    add.disabled=!view.writable||!matches.length;
  }
  search.disabled=choice.disabled=!view.writable;view.controls.push(search,choice,add);
  search.addEventListener('input',refresh);
  root.append(summary,list,search,choice,add);refresh();
  return {root,ids};
}
function finish(form,view,controls,dirty,command,run,onSaved,onCancel,label){
  const save=element('button',label,'primary');save.type='submit';save.disabled=!view.writable;
  for(const control of controls){control.disabled=!view.writable;view.controls.push(control);}
  view.controls.push(save);view.draftChecks.push(dirty);
  form.addEventListener('input',view.updateDirty);form.addEventListener('change',view.updateDirty);
  form.addEventListener('submit',async e=>{e.preventDefault();const next=command();if(!next.title)return;if(await run(next,dirty))onSaved?.(next.id);});
  const actions=element('div',undefined,'editor-actions');
  actions.append(save);
  if(onCancel){const cancel=button('Cancel',onCancel,'quiet');view.controls.push(cancel);actions.append(cancel);}
  form.append(actions);return form;
}
/** Shared project form for Structure and Projects. A fixed owner in the
 * Structure inspector is still the same application command. */
export function projectEditor({record=null,ownerId,findNodes,view,run,onSaved,onCancel,allowOwner=false,allowParticipants=false}){
  const original=record??{title:'',ownerId,participantIds:[]},title=input(record?'project-edit-title':'project-title',original.title);
  const form=element('form',undefined,'inspector-form');form.append(field('Project name',title));
  const owner=allowOwner?nodeChoice('project-owner','Owner',findNodes,original.ownerId,view.writable,view.updateDirty):null;
  if(owner)form.append(...owner.fields);
  const people=allowParticipants?participants(original.participantIds??[],findNodes,view):null;
  if(people)form.append(people.root);
  const value=()=>({title:title.value.trim(),ownerId:owner?owner.value():original.ownerId,participantIds:people?[...people.ids]:[...(original.participantIds??[])]});
  const dirty=()=>title.value!==original.title||value().ownerId!==original.ownerId||JSON.stringify(value().participantIds)!==JSON.stringify(original.participantIds??[]);
  return finish(form,view,[title,...(owner?.controls??[])],dirty,()=>({type:record?'project-update':'project-add',id:record?.id??crypto.randomUUID(),...value()}),run,onSaved,onCancel,record?'Save project':'Create project');
}

/** Tasks always have a real project and assignee; the selected project is
 * fixed in Projects, while Structure can choose from its existing work list. */
export function taskEditor({record=null,projectId,projectTitle,projectChoices,assigneeId,findNodes,statuses,view,run,onSaved,onCancel,allowAssignee=false,createLabel='Create task'}){
  const original=record??{title:'',projectId,assigneeId,status:'todo'},title=input(record?'work-edit-title':'work-title',original.title);
  const form=element('form',undefined,'inspector-form');
  const project=!record&&projectChoices?select('work-project',projectChoices):null;
  if(project){if(original.projectId)project.value=original.projectId;form.append(field('Project',project));}
  else if(projectTitle)form.append(element('p','Project: '+projectTitle,'muted'));
  form.append(field(record?'Title':'Work item title',title));
  const status=record?select('work-status',statuses.map(id=>({id,title:workStatusNames[id]}))):null;
  if(status){status.value=original.status;form.append(field('Status',status));}
  const assignee=allowAssignee?nodeChoice('work-assignee','Assignee',findNodes,original.assigneeId,view.writable,view.updateDirty):null;
  if(assignee)form.append(...assignee.fields);
  const value=()=>({title:title.value.trim(),assigneeId:assignee?assignee.value():original.assigneeId,status:status?.value??original.status});
  const initialProject=project?.value??original.projectId;
  const dirty=()=>title.value!==original.title||value().assigneeId!==original.assigneeId||value().status!==original.status||(project?.value??original.projectId)!==initialProject;
  return finish(form,view,[title,...(project?[project]:[]),...(status?[status]:[]),...(assignee?.controls??[])],dirty,()=>({type:record?'work-update':'work-add',id:record?.id??crypto.randomUUID(),...value(),...(!record?{projectId:project?.value??original.projectId}:{})}),run,onSaved,onCancel,record?'Save work item':createLabel);
}
