import {LayerDeck,layerNames} from './layer-deck.js';
import {AtlasMap} from '../canvas/atlas-map.js';
import {buildProjectMap,buildHistoryMap} from '../canvas/atlas-layout.js';
import {projectsInContext} from '../application/atlas-query.js';
import {entityPathLabel,describeWorkItem} from '../application/work-query.js';
import {createPartnerDemo} from '../infrastructure/demo.js';
import {exampleHistory} from '../infrastructure/history-example.js';
import {readCanvasTheme} from './theme.js';
import {button,element} from './dom.js';
import {Breadcrumbs} from './breadcrumbs.js';
import {organizationColor,projectColor,ticketColor,layerColors} from './entity-colors.js';
import {colorEditor} from './color-editor.js';
import {EditorSession} from './editor-session.js';
import {workStatusNames as statusNames,workStatusText} from './work-status.js';
import {atlasContextActions} from './context-toolbar.js';
const byId=id=>document.getElementById(id);


/** Composition adapter for the atlas prototype. No new mutations or synthetic persisted data. */
export class AtlasController {
  constructor({root,getWorkspace,onSelection=()=>{},canChangeLayer=()=>true,onReturn,onLayerChange=()=>{},navigateOrganization,execute,getEditState,toolbar,openInspector}){
    this.toolbar=toolbar;this.openInspector=openInspector;
    this.onLayerChange=onLayerChange;this.getWorkspace=getWorkspace;this.onSelection=onSelection;this.canChangeLayer=canChangeLayer;this.onReturn=onReturn;this.navigateOrganization=navigateOrganization;this.execute=execute;this.getEditState=getEditState;
    this.breadcrumbs=new Breadcrumbs(byId('breadcrumbs'));this.detailKey=null;
    this.editorSession=new EditorSession((command,revision)=>this.execute(command,revision));this.discardColorDraft=null;
    this.sample=createPartnerDemo();this.anchor=null;this.lastAnchor=undefined;this.source=null;this.lastScope=undefined;
    this.projectOrg=null;this.sampleProjects=false;this.projectContext=null;
    const theme=readCanvasTheme(document.documentElement);
    this.maps={
      projects:new AtlasMap(byId('project-canvas'),byId('project-zoom'),'projects',theme,node=>this.selected('projects',node),id=>id===this.maps.projects.selectedId||this.canLeave()),
      notes:new AtlasMap(byId('history-canvas'),byId('history-zoom'),'notes',theme,node=>this.selected('notes',node))
    };
    this.deck=new LayerDeck(root,(layer,previous)=>this.change(layer,previous),()=>this.canLeave()&&this.canChangeLayer());
    for(const map of Object.values(this.maps)){
      map.resolveOverlay=(anchor,labels,reserved)=>{
        if(!this.toolbar||!anchor||!map.selectedId)return null;
        const hard=map.kind==='notes'?[...reserved,...labels]:reserved;
        if(hard.some(r=>r.left<=anchor.left&&r.right>=anchor.right&&r.top<=anchor.top&&r.bottom>=anchor.bottom))return null;
        return this.toolbar.position(anchor,{left:0,top:0,right:map.width,bottom:map.height},hard,map.kind==='notes'?[]:labels);
      };
      map.presentOverlay=position=>{if(map.active)this.toolbar?.present(position);};
    }

    for(const b of this.deck.buttons)b.setAttribute('aria-label',layerNames[b.dataset.layerTarget]);


  }
  get busy(){return this.editorSession.busy;}
  announce(message){
    const status=byId('atlas-details').querySelector('[role="status"]');
    if(this.deck.active==='projects'&&status)status.textContent=message;
  }
  canLeave(){return this.editorSession.canLeave({confirmDiscard:()=>window.confirm('Discard unsaved color change?'),discard:this.discardColorDraft});}
  reset(){
    this.detailKey=null;this.editorSession.reset();this.discardColorDraft=null;
    this.anchor=null;this.lastAnchor=undefined;this.source=null;this.lastScope=undefined;this.projectOrg=null;this.projectContext=null;
    for(const map of Object.values(this.maps))map.reset();
    this.deck.go('companies');
    this.maps.notes.setScene(buildHistoryMap(exampleHistory));
  }
  update(){
    if(!this.getWorkspace())return;
    if(this.deck.active!=='companies')this.updateProjects();
    if(this.deck.active==='projects'){this.renderNavigation();this.renderDetails();this.syncToolbar();}
    this.updateLandmarks();
  }
  change(layer,previous){
    this.onLayerChange(layer,previous);
    const w=this.getWorkspace();if(!w)return;
    const companies=layer==='companies';
    for(const id of ['organization-tools','organization-navigation','details'])byId(id).hidden=!companies;
    for(const id of ['atlas-navigation','atlas-details'])byId(id).hidden=companies;
    this.detailKey=null;this.editorSession.clearView();this.discardColorDraft=null;
    document.querySelector('.skip-link').href='#'+(companies?(byId('folder-table').hidden?'canvas':'folder-grid'):layer==='projects'?'project-canvas':'history-canvas');
    if(previous==='companies'&&!companies){
      const selected=w.selectedId===w.organization.rootId?null:w.selectedId;
      if(selected!==this.lastAnchor){this.anchor=selected;this.lastAnchor=selected;}
    }
    if(!companies)this.updateProjects();
    if(layer==='notes'&&!this.maps.notes.scene)this.maps.notes.setScene(buildHistoryMap(exampleHistory));
    if(companies)this.onReturn();
    else {this.renderNavigation();this.renderDetails();this.toolbar?.mount(this.maps[layer].surface);this.syncToolbar();}
    this.updateLandmarks();
  }
  updateProjects(){
    const org=this.getWorkspace()?.organization;if(!org)return;
    const sample=!org.work.projects.length;
    const source=sample?this.sample:org;
    const scope=sample?null:this.anchor;
    if(this.source!==source||this.lastScope!==scope){
      const refit=this.lastScope!==scope||!this.source;
      this.source=source;this.lastScope=scope;this.projectOrg=source;this.sampleProjects=sample;
      this.maps.projects.setScene(buildProjectMap(source,projectsInContext(source,scope)),{refit});
      if(!this.maps.projects.selectedId)this.projectContext=null;
    }
    byId('project-scope').textContent=sample?'Example project · not saved':'';
    byId('project-empty').hidden=Boolean(this.maps.projects.scene?.nodes.length);
  }
  selected(layer,node){
    if(layer==='projects'){
      this.projectContext=node.kind==='project'?node.id:node.record.projectId;
    }
    if(this.deck.active!==layer)return;
    this.renderDetails();this.updateLandmarks();this.onSelection();this.syncToolbar();
  }
  syncToolbar(){
    const map=this.maps[this.deck.active],node=map?.scene?.byId.get(map.selectedId);
    if(!map||!this.toolbar)return;
    if(!node){this.toolbar.hide();map.invalidate();return;}
    const writable=this.getEditState().writable&&!this.sampleProjects&&map.kind==='projects';
    this.toolbar.setActions(node,atlasContextActions(node,writable));map.invalidate();
  }
  contextAction(action,id){
    const map=this.maps[this.deck.active],node=map?.scene?.byId.get(map.selectedId);
    if(!node||node.id!==id)return;
    const writable=this.getEditState().writable&&!this.sampleProjects&&map.kind==='projects';
    if(!atlasContextActions(node,writable).includes(action))return;
    this.openInspector?.();
    const target=action==='edit-color'?byId('atlas-details').querySelector('input[name="entity-color"]:not(:disabled)'):byId('atlas-details').querySelector('h2');
    if(target){if(action==='more')target.tabIndex=-1;target.focus();}
  }
  updateLandmarks(){
    const org=this.getWorkspace()?.organization;if(!org)return;
    const selected=org.get(this.getWorkspace().selectedId);
    byId('company-landmark').textContent=selected?.name??'All nodes';
    byId('company-landmark').previousElementSibling.previousElementSibling.style.color=organizationColor(org,selected?.id);
    const project=this.projectOrg?.work.project(this.projectContext);
    byId('project-landmark').textContent=project?.title??'All projects';
    byId('project-landmark').previousElementSibling.previousElementSibling.style.color=projectColor(project);
    byId('history-scope').textContent=project&&!this.sampleProjects
      ?'No stored notes for '+project.title+' · fictional December 2026 example below'
      :'December 2026 · fictional example · not saved';
    this.renderBreadcrumbs();
  }
  goOrganization(id){if(this.deck.active!=='companies'&&!this.deck.go('companies'))return;this.navigateOrganization(id);}
  allProjects(){
    if(!this.canLeave())return;if(this.deck.active!=='projects'&&!this.deck.go('projects'))return;this.anchor=null;this.projectContext=null;this.updateProjects();this.maps.projects.clearSelection();this.renderNavigation();this.renderDetails();this.updateLandmarks();this.syncToolbar();
  }
  goProject(id){if(!this.canLeave())return;if(this.deck.active!=='projects'&&!this.deck.go('projects'))return;this.maps.projects.select(id,{center:true});}
  renderBreadcrumbs(){
    const w=this.getWorkspace(),org=w.organization,layer=this.deck.active;
    const items=[{id:'layer:companies',title:'Structure',color:layerColors.companies,activate:()=>this.goOrganization(null)}];
    const pathId=layer==='companies'?w.selectedId:this.anchor;
    for(const n of org.pathTo(pathId))items.push({id:'org:'+n.id,title:n.name,color:organizationColor(org,n.id),activate:()=>this.goOrganization(n.id)});
    if(layer!=='companies'){
      items.push({id:'layer:projects',title:'Projects',color:layerColors.projects,activate:()=>this.allProjects()});
      const p=this.projectOrg?.work.project(this.projectContext),selected=this.maps.projects.scene?.byId.get(this.maps.projects.selectedId);
      if(p)items.push({id:'project:'+p.id,title:p.title,color:projectColor(p),activate:()=>this.goProject(p.id)});
      if(p&&selected?.kind==='ticket')items.push({id:'ticket:'+selected.id,title:selected.name,color:ticketColor(this.projectOrg,selected.record),activate:()=>this.goProject(selected.id)});
      if(layer==='notes'){
        items.push({id:'layer:history',title:'History',color:layerColors.notes,activate:()=>{this.maps.notes.clearSelection();this.renderDetails();this.updateLandmarks();this.syncToolbar();}});
        const note=this.maps.notes.scene?.byId.get(this.maps.notes.selectedId);
        if(note)items.push({id:'note:'+note.id,title:note.name,color:layerColors.notes,activate:()=>this.maps.notes.select(note.id,{center:true})});
      }
    }
    this.breadcrumbs.render(items);
  }
  renderNavigation(){
    const layer=this.deck.active,map=this.maps[layer],root=byId('atlas-navigation');
    if(!map)return;
    const nodes=map.scene?.nodes??[];
    const title=element('h3',layer==='projects'?'Find a project or ticket':'Find an example meeting','section-title');
    const search=element('input');search.type='search';search.placeholder='Search this layer';search.setAttribute('aria-label','Search '+layerNames[layer].toLowerCase());
    const list=element('div',undefined,'atlas-list');
    const render=()=>{
      const query=search.value.toLowerCase().trim();
      const matches=nodes.filter(n=>!query?n.kind==='project'||layer==='notes':n.name.toLowerCase().includes(query)).slice(0,30);
      const rows=matches.map(n=>{
        const b=button(n.name,()=>map.select(n.id,{center:true}),'nav-item');
        b.append(element('small',layer==='notes'?n.record.day+' · '+n.record.time:n.kind==='ticket'?'Ticket · '+statusNames[n.record.status]:'Project · '+n.total+' tickets'));
        return b;
      });
      list.replaceChildren(...(rows.length?rows:[element('p','No matches','muted')]));
    };
    search.addEventListener('input',render);root.replaceChildren(title,search,list);render();
  }
  renderDetails(){
    const layer=this.deck.active,map=this.maps[layer],root=byId('atlas-details');if(!map)return;
    const node=map.scene?.byId.get(map.selectedId),edit=this.getEditState();
    const key=JSON.stringify([layer,node?.id,edit.revision,edit.writable,this.sampleProjects,node?.color]);
    if(key===this.detailKey)return;this.detailKey=key;this.editorSession.clearView();this.discardColorDraft=null;
    if(!node){
      root.replaceChildren(element('h2',layerNames[layer]),element('p',layer==='projects'?'Select a project or ticket on the map. Edit work through the existing node inspector.':'Zoom into a day or select a meeting. This history is a fictional example, not your saved notes.','muted'));return;
    }
    const children=[element('h2',node.name)];
    if(layer==='notes'){
      children.push(element('p',node.record.day+' · '+node.record.time+' · '+node.kind,'muted'),element('p',node.record.body),element('p','Example note · not saved','muted'));
    }else if(node.kind==='project'){
      children.push(element('p',node.done+' of '+node.total+' tickets done','muted'),element('p','Owner: '+entityPathLabel(this.projectOrg,node.record.ownerId)));
      const items=this.projectOrg.work.inProject(node.id),assignees=[...new Set(items.map(i=>i.assigneeId))];
      if(assignees.length){
        children.push(element('h3','Assigned nodes'));
        for(const id of assignees.slice(0,20))children.push(element('p',entityPathLabel(this.projectOrg,id),'muted'));
        if(assignees.length>20)children.push(element('p','And '+(assignees.length-20)+' more','muted'));
      }
    }else{
      const detail=describeWorkItem(this.projectOrg,node.record);
      children.push(element('p',workStatusText(detail.status,detail.blocked),'muted'));
      children.push(element('p','Assigned to: '+detail.assigneeName));
      children.push(element('p','Project: '+detail.projectTitle));
      for(const dependency of detail.dependencies)children.push(element('p','Depends on: '+dependency.title,'muted'));
      const parent=button('Go to project',()=>map.select(node.record.projectId,{center:true}),'quiet');children.push(parent);
    }
    if(layer==='projects'){
      const writable=edit.writable&&!this.sampleProjects;
      const status=element('p','','muted');status.setAttribute('role','status');
      const view=this.editorSession.beginView({writable,revision:edit.revision,announce:message=>{status.textContent=message;},onSaved:()=>{this.detailKey=null;this.renderDetails();this.announce('Changes saved');}});
      const editor=colorEditor({id:node.id,color:node.color,custom:node.record.color,writable,onSave:command=>this.editorSession.run(view,command,colorDirty)});
      const colorDirty=()=>editor.input.value!==node.color;
      view.draftChecks.push(colorDirty);editor.input.addEventListener('input',view.updateDirty);editor.input.addEventListener('change',view.updateDirty);
      view.controls.push(editor.input,editor.save,editor.reset);
      this.discardColorDraft=()=>{editor.input.value=node.color;};children.push(editor.form,status);
      if(this.sampleProjects)children.push(element('p','Example project · not saved','muted'));
    }
    root.replaceChildren(...children);
  }
}
