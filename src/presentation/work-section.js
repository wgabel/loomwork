import {element,button,field} from './dom.js';
const statusLabel={'todo':'To do','in-progress':'In progress','done':'Done'};
const option=(id,title)=>{const n=element('option',title);n.value=id;return n;};
const input=(name,value='')=>{const n=element('input');n.name=name;n.value=value;n.maxLength=200;return n;};

/** Contextual work controls share the inspector's command, draft and save lifecycle.
 * Only expanded rows materialize editors; lists render in batches.
 */
export function renderWorkSection(model,{writable,controls,draftChecks,updateDirty,run}){
  const root=element('details',undefined,'work-section');
  root.append(element('summary','Work'+(model.openCount?' · '+model.openCount+' open in branch':'')));
  const body=element('div',undefined,'work-body');
  root.append(body);
  const register=(...nodes)=>{for(const n of nodes){n.disabled=!writable;controls.push(n);}};
  const draft=(check,...nodes)=>{draftChecks.push(check);for(const n of nodes){n.addEventListener('input',updateDirty);n.addEventListener('change',updateDirty);}return check;};
  const form=(...children)=>{const n=element('form',undefined,'inspector-form');n.append(...children);return n;};
  const submit=title=>{const n=button(title);n.type='submit';return n;};
  const select=(name,choices)=>{const n=element('select');n.name=name;for(const c of choices)n.append(option(c.id,c.title));return n;};
  function batch(container,values,render){
    let offset=0;const more=button('Show more',()=>append());
    function append(){more.remove();for(const value of values.slice(offset,offset+20))container.append(render(value));offset+=20;if(offset<values.length)container.append(more);}
    append();
  }
  if(model.canCreateProject){
    const title=input('project-title');title.required=true;
    const add=submit('Create project');register(title,add);
    const dirty=draft(()=>Boolean(title.value),title),create=form(field('Project name',title),add);
    create.addEventListener('submit',e=>{e.preventDefault();if(title.value.trim())run({type:'project-add',id:crypto.randomUUID(),title:title.value.trim(),ownerId:model.id},dirty);});
    body.append(create);
  }
  if(model.projects.length){
    body.append(element('h3','Projects'));
    const list=element('div',undefined,'work-list');body.append(list);
    batch(list,model.projects,p=>{
      const row=element('details',undefined,'work-row');
      row.append(element('summary',p.title+' · '+p.done+'/'+p.total+' done'));
      row.append(element('p',p.ownerName));
      const title=input('project-edit-title',p.title),save=submit('Save project');title.required=true;
      register(title,save);const dirty=draft(()=>title.value!==p.title,title),edit=form(field('Project name',title),save);
      edit.addEventListener('submit',e=>{e.preventDefault();if(title.value.trim())run({type:'project-update',id:p.id,title:title.value.trim()},dirty);});
      row.append(edit);return row;
    });
  }
  if(model.canCreateItem){
    if(model.projectChoices.length){
      const title=input('work-title');title.required=true;
      const project=select('work-project',model.projectChoices),add=submit('Create work item');
      register(title,project,add);const dirty=draft(()=>Boolean(title.value),title);
      const create=form(field('Project',project),field('Work item title',title),add);
      create.addEventListener('submit',e=>{e.preventDefault();if(title.value.trim())run({type:'work-add',id:crypto.randomUUID(),title:title.value.trim(),projectId:project.value,assigneeId:model.id},dirty);});
      body.append(create);
    }else body.append(element('p','Create a project on a company, department or team first.'));
  }
  if(model.items.length){
    body.append(element('h3','Work items'));
    const list=element('div',undefined,'work-list');body.append(list);
    batch(list,model.items,item=>{
      const row=element('details',undefined,'work-row');
      row.append(element('summary',item.title+' · '+statusLabel[item.status]+(item.blocked&&item.status!=='done'?' · Blocked':'')));
      let built=false;
      row.addEventListener('toggle',()=>{
        if(!row.open||built)return;built=true;
        const editor=element('div',undefined,'work-editor');
        editor.append(element('p',item.projectTitle+' / '+item.assigneeName));
        const title=input('work-edit-title',item.title),status=select('work-status',model.statuses.map(id=>({id,title:statusLabel[id]})));
        title.required=true;status.value=item.status;
        const assigneeSearch=input('assignee-search'),assignee=select('work-assignee',[{id:item.assigneeId,title:item.assigneeName}]);
        assigneeSearch.placeholder='Search teams or people';
        assigneeSearch.addEventListener('input',()=>{
          const current=assignee.value;assignee.replaceChildren(...model.findAssignees(assigneeSearch.value,current).map(c=>option(c.id,c.title)));
          assignee.value=current;
        });
        const save=submit('Save work item');register(title,status,assigneeSearch,assignee,save);
        const dirty=draft(()=>title.value!==item.title||status.value!==item.status||assignee.value!==item.assigneeId,title,status,assignee);
        const edit=form(field('Title',title),field('Status',status),field('Find assignee',assigneeSearch),field('Assignee',assignee),save);
        edit.addEventListener('submit',e=>{e.preventDefault();if(title.value.trim())run({type:'work-update',id:item.id,title:title.value.trim(),status:status.value,assigneeId:assignee.value},dirty);});
        editor.append(edit,element('h3','Depends on'));
        for(const dependency of item.dependencies){
          const line=element('div',undefined,'work-dependency');
          const remove=button('Remove dependency',()=>run({type:'dependency-remove',id:item.id,dependencyId:dependency.id}));register(remove);
          line.append(element('p',dependency.title+' · '+statusLabel[dependency.status]),remove);editor.append(line);
        }
        const search=input('dependency-search'),target=select('dependency-target',[]),add=submit('Add dependency');
        const refresh=()=>{
          const choices=model.findDependencies(search.value,item.id);
          target.replaceChildren(...choices.map(c=>option(c.id,c.title)));
          add.disabled=!writable||!choices.length;
        };
        register(search,target,add);search.addEventListener('input',refresh);refresh();
        const dependencyForm=form(field('Find predecessor',search),field('Predecessor',target),add);
        dependencyForm.addEventListener('submit',e=>{e.preventDefault();if(target.value)run({type:'dependency-add',id:item.id,dependencyId:target.value});});
        editor.append(dependencyForm);row.append(editor);
      });
      return row;
    });
  }else body.append(element('p','No work items in this context.'));
  return root;
}
