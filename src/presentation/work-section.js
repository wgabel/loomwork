import {element,button,field} from './dom.js';
import {workStatusNames as statusLabel,workStatusText} from './work-status.js';
import {projectEditor,taskEditor} from './work-editor.js';
const option=(id,title)=>{const n=element('option',title);n.value=id;return n;};
const input=(name,value='')=>{const n=element('input');n.name=name;n.value=value;n.maxLength=200;return n;};

/** Contextual work controls share the inspector's command, draft and save lifecycle.
 * Only expanded rows materialize editors; lists render in batches.
 */
export function renderWorkSection(model,{writable,controls,draftChecks,updateDirty,run}){
  const view={writable,controls,draftChecks,updateDirty};
  const root=element('details',undefined,'work-section');
  root.append(element('summary','Work'+(model.openCount?' · '+model.openCount+' open in branch':'')));
  const body=element('div',undefined,'work-body');
  root.append(body);
  const register=(...nodes)=>{for(const n of nodes){n.disabled=!writable;controls.push(n);}};
  const form=(...children)=>{const n=element('form',undefined,'inspector-form');n.append(...children);return n;};
  const submit=title=>{const n=button(title);n.type='submit';return n;};
  const select=(name,choices)=>{const n=element('select');n.name=name;for(const c of choices)n.append(option(c.id,c.title));return n;};
  function batch(container,values,render){
    let offset=0;const more=button('Show more',()=>append());
    function append(){more.remove();for(const value of values.slice(offset,offset+20))container.append(render(value));offset+=20;if(offset<values.length)container.append(more);}
    append();
  }
  if(model.canCreateProject){
    body.append(projectEditor({ownerId:model.id,view,run}));
  }
  if(model.projects.length){
    body.append(element('h3','Projects'));
    const list=element('div',undefined,'work-list');body.append(list);
    batch(list,model.projects,p=>{
      const row=element('details',undefined,'work-row');
      row.append(element('summary',p.title+' · '+p.done+'/'+p.total+' done'));
      row.append(element('p',p.ownerName));
      row.append(projectEditor({record:p,view,run}));return row;
    });
  }
  if(model.canCreateItem){
    if(model.projectChoices.length){
      body.append(taskEditor({projectChoices:model.projectChoices,assigneeId:model.id,view,run,createLabel:'Create work item'}));
    }else body.append(element('p','Create a project on any node first.'));
  }
  if(model.items.length){
    body.append(element('h3','Work items'));
    const list=element('div',undefined,'work-list');body.append(list);
    batch(list,model.items,item=>{
      const row=element('details',undefined,'work-row');
      row.append(element('summary',item.title+' · '+workStatusText(item.status,item.blocked)));
      let built=false;
      row.addEventListener('toggle',()=>{
        if(!row.open||built)return;built=true;
        const editor=element('div',undefined,'work-editor');
        editor.append(element('p',item.projectTitle+' / '+item.assigneeName));
        const edit=taskEditor({record:item,projectTitle:item.projectTitle,statuses:model.statuses,findNodes:model.findAssignees,allowAssignee:true,view,run});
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
