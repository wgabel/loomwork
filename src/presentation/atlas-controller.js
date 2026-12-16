import {LayerDeck,layerNames} from './layer-deck.js';
import {screenScene} from '../canvas/layer-canvas-morph.js';
import {AtlasMap} from '../canvas/atlas-map.js';
import {buildProjectMap,buildHistoryMap} from '../canvas/atlas-layout.js';
import {projectsInContext,historyInContext,defaultContextScope,historyAnchorForLayer,contextReferenceLabel,contextEntity,historyContextReferences} from '../application/atlas-query.js';
import {activateNoteMedia} from './note-media.js';
import {renderNoteDocument,noteExportControls} from './note-document-view.js';
import {historyEditor} from './history-editor.js';
import {projectEditor,taskEditor} from './work-editor.js';
import {workStatuses} from '../domain/work.js';
import {ContextAnchor} from './context-anchor.js';
import {entityPathLabel,describeWorkItem,findWorkNodes} from '../application/work-query.js';
import {createPartnerDemo} from '../infrastructure/demo.js';
import {exampleHistory} from '../infrastructure/history-example.js';
import {readCanvasTheme} from './theme.js';
import {button,element,field,borrowControls} from './dom.js';
import {Breadcrumbs} from './breadcrumbs.js';
import {organizationColor,projectColor,ticketColor,layerColors} from './entity-colors.js';
import {colorEditor} from './color-editor.js';
import {EditorSession} from './editor-session.js';
import {workStatusNames as statusNames,workStatusText} from './work-status.js';
import {openWorkSummary,historyReferenceSummary} from './exploration-summaries.js';
import {atlasContextActions} from './context-toolbar.js';
const byId=id=>document.getElementById(id);


/** Composition adapter for the atlas prototype. No new mutations or synthetic persisted data. */
export class AtlasController {
  constructor({root,getWorkspace,onSelection=()=>{},canChangeLayer=()=>true,onReturn,onLayerChange=()=>{},navigateOrganization,execute,getEditState,toolbar,editorPanel,feedback=()=>{},structureAnchorPoint,structureScene,layerMorph,contextMenu,loadImage=async()=>null}){
    this.layerMorph=layerMorph;this.structureScene=structureScene;this.editorPanel=editorPanel;this.root=root;this.toolbar=toolbar;this.loadImage=loadImage;this.feedback=feedback;this.structureAnchorPoint=structureAnchorPoint;
    this.visualAnchor=new ContextAnchor(root,ref=>this.returnToAnchor(ref));
    this.anchorFlight=null;
    this.onLayerChange=onLayerChange;this.getWorkspace=getWorkspace;this.onSelection=onSelection;this.canChangeLayer=canChangeLayer;this.onReturn=onReturn;this.navigateOrganization=navigateOrganization;this.execute=execute;this.getEditState=getEditState;
    this.breadcrumbs=new Breadcrumbs(byId('breadcrumbs'));this.detailKey=null;this.creation=null;
    this.editorSession=new EditorSession((command,revision)=>this.execute(command,revision));this.discardDraft=null;
    this.sample=createPartnerDemo();this.anchor=null;this.lastAnchor=undefined;this.source=null;this.lastScope=undefined;
    this.projectOrg=null;this.sampleProjects=false;this.projectContext=null;this.projectScope='all';this.collapsedProjects=new Set();
    this.historyAnchor=null;this.historyScope='all';this.historySource=null;this.historyKey=null;this.sampleHistory=false;
    const theme=readCanvasTheme(document.documentElement);
    this.maps={
      projects:new AtlasMap(byId('canvas'),byId('project-zoom'),'projects',theme,node=>this.selected('projects',node),id=>(!this.creation&&(!this.editorPanel.open||this.taskEditorOpen)&&id===this.maps.projects.selectedId)||this.canLeave(),()=>this.deselect('projects'),layerMorph),
      notes:new AtlasMap(byId('canvas'),byId('history-zoom'),'notes',theme,node=>this.selected('notes',node),id=>(!this.creation&&(!this.editorPanel.open||this.taskEditorOpen)&&id===this.maps.notes.selectedId)||this.canLeave(),()=>this.deselect('notes'),layerMorph)
    };
    this.maps.notes.onReference=ref=>this.returnToAnchor(ref);
    this.maps.projects.onProjectToggle=id=>this.toggleProject(id);
    this.maps.projects.onProjectOwner=id=>{if(!this.sampleProjects&&this.canLeave())this.goOrganization(id);};
    this.maps.projects.onRevealTask=id=>this.setProjectCollapsed(id,false);
    this.deck=new LayerDeck(root,(layer,previous)=>this.change(layer,previous),()=>this.canLeave()&&this.canChangeLayer(),(layer,previous)=>{this.layerFrom=this.layerMorph?.capture(this.screenScene(previous));this.captureAnchor(layer,previous);});
    for(const map of Object.values(this.maps)){
      map.contextMenu=contextMenu;map.toolbar=this.toolbar;map.editorOpen=()=>this.editorPanel.open;map.taskEditing=()=>this.taskEditorOpen;
      map.resolveOverlay=(anchor,labels,reserved)=>{
        if(!this.toolbar||this.editorPanel.open)return null;
        if(!anchor||!map.selectedId)return null;
        if(reserved.some(r=>r.left<=anchor.left&&r.right>=anchor.right&&r.top<=anchor.top&&r.bottom>=anchor.bottom))return null;
        const bounds=map.contextBounds(reserved);this.toolbar.configureViewport(bounds);
        return this.toolbar.position(anchor,bounds,reserved,labels);
      };
      map.presentOverlay=position=>{if(map.active)this.toolbar?.present(position);};
    }

    for(const b of this.deck.buttons)b.setAttribute('aria-label',layerNames[b.dataset.layerTarget]);


  }
  screenScene(layer){
    if(layer==='companies')return this.structureScene?.();
    const map=this.maps[layer];return screenScene(map.scene,map.camera,layer,map.width,map.height);
  }
  get taskEditorOpen(){return this.editorPanel.mode==='task';}
  closeTaskPanel(){return this.taskEditorOpen?this.deselect('projects'):false;}
  showTaskEditor(node){
    if(this.taskEditorOpen&&this.editorPanel.entityId===node.id)return;
    this.editorPanel.finish();
    const root=byId('atlas-details'),input=root.querySelector('[name="work-edit-title"]');
    const borrowed=borrowControls(root,input);
    this.toolbar.hide();
    this.editorPanel.show(node.id,borrowed,{title:'Task',mode:'task'});
  }
  get busy(){return this.editorSession.busy;}
  announce(message){
    const status=(this.editorPanel.open?this.editorPanel.content.querySelector('[role="status"]'):null)??byId('atlas-details').querySelector('[role="status"]');
    if(this.deck.active!=='companies'){
      if(status)status.textContent=message;
      if(message==='Changes saved')this.feedback(message,'success');
      else if(!this.editorPanel.open)this.feedback(message,'error');
    }
  }
  canLeave(){
    if(this.deck?.active!=='companies'&&this.editorPanel.open)return this.closeContextEditor({restoreFocus:false});
    return this.editorSession.canLeave({confirmDiscard:()=>window.confirm('Discard unsaved changes?'),discard:this.discardDraft});
  }
  closeContextEditor({saved=false,restoreFocus=true,next=null}={}){
    if(!this.editorPanel.open)return true;
    // Creation selects its committed record; selected tasks keep their live form.
    if(saved&&(this.creation||this.taskEditorOpen))return true;
    const dirty=this.editorSession.busy;
    if(!saved&&!this.editorSession.canLeave({confirmDiscard:()=>window.confirm('Discard unsaved changes?'),onPending:()=>this.announce('Wait for the current save to finish.')}))return false;
    const creation=this.creation,map=this.maps[this.deck.active];
    const task=this.taskEditorOpen;
    this.editorPanel.close({restoreFocus});
    if(task)this.editorPanel.finish();
    if(creation&&!saved){
      this.creation=null;
      map.selectedId=map.scene?.byId.has(creation.returnId)?creation.returnId:null;
      if(map.kind==='projects'){
        const selected=map.scene?.byId.get(map.selectedId);
        this.projectContext=selected?(selected.kind==='project'?selected.id:selected.record.projectId):null;
      }
      this.detailKey=null;this.editorSession.clearView();this.renderDetails();this.renderBreadcrumbs();this.syncToolbar();
    }else if(!saved&&dirty){this.detailKey=null;this.renderDetails();}
    next?.();
    map?.invalidate();return true;
  }
  openContextEditor(action,node){
    if(this.editorPanel.open||this.creation)return;
    this.editorPanel.finish();
    if(this.editorSession.busy){
      if(!this.canLeave())return;
      this.detailKey=null;this.renderDetails();
    }
    const root=byId('atlas-details');
    let borrowed;
    if(action==='read-context'){
      const content=element('div',undefined,'context-editor-fields context-atlas-reading');
      content.append(...this.readContext(node,this.deck.active));
      borrowed={content,input:null,release:()=>{}};
    }else{
      const selector=action==='edit-work'?'[name="project-edit-title"],[name="work-edit-title"]':action==='edit-color'?'[name="entity-color"]':'[name="history-content"]';
      const input=root.querySelector(selector);
      if(!input||input.disabled)return;
      borrowed=borrowControls(input.closest('form'),input,root.querySelector('[role="status"]'));
    }
    if(!borrowed)return;
    const titles={'read-context':'Note','edit-work':node.kind==='project'?'Edit project':'Edit task','edit-history':'Edit note','edit-color':'Change color'};
    this.showEditor(node.id,borrowed,titles[action]??'Editor',action==='read-context'?'read':'edit');
    this.maps[this.deck.active].invalidate();
  }
  showEditor(id,borrowed,title,mode){
    let stopMedia=()=>{};const release=borrowed.release;
    borrowed.release=()=>{stopMedia();release();};
    this.toolbar.hide();
    this.editorPanel.show(id,borrowed,{title,mode});
    stopMedia=activateNoteMedia(borrowed.content);
  }
  focusSummary(node,layer){
    if(layer==='notes'){
      const body=(node.record.body??node.record.content??'').trim();
      const references=historyReferenceSummary(node.record.references??[]);
      const screenshots=(node.record.document?.blocks??[]).filter(block=>block.type==='image').length;
      return [
        ...(body?[{kind:'note-preview',text:body.length>280?body.slice(0,280).trimEnd()+'…':body}]:[]),
        ...(screenshots?[{kind:'note-preview',text:screenshots+' screenshot'+(screenshots===1?'':'s')}]:[]),
        ...(references?[references]:[]),
        ...(this.sampleHistory?['Example note · not saved']:[])
      ];
    }
    if(node.kind==='project'){
      const work=this.projectOrg.work;
      const outstanding=openWorkSummary(work.inProject(node.id).map(item=>({status:item.status,blocked:work.isBlocked(item.id)})));
      return [...(outstanding?[outstanding]:[]),'Owner: '+entityPathLabel(this.projectOrg,node.record.ownerId)];
    }
    const detail=describeWorkItem(this.projectOrg,node.record);
    return ['Assigned to: '+detail.assigneeName,
      ...detail.dependencies.slice(0,3).map(dependency=>'Depends on: '+dependency.title),
      ...(detail.dependencies.length>3?['And '+(detail.dependencies.length-3)+' more dependencies']:[])];
  }
  toggleFocus(node,map){
    if(!this.canLeave())return;
    if(map.focusId===node.id){map.leaveFocus();return;}
    map.enterFocus(node,this.focusSummary(node,map.kind));
  }
  reset(){
    this.layerMorph?.cancel();this.visualAnchor.hide();this.anchorFlight=null;
    this.creation=null;this.detailKey=null;this.editorSession.reset();this.discardDraft=null;
    this.anchor=null;this.lastAnchor=undefined;this.source=null;this.lastScope=undefined;this.projectOrg=null;this.projectContext=null;
    this.collapsedProjects.clear();this.projectScope='all';this.historyAnchor=null;this.historyScope='all';this.historySource=null;this.historyKey=null;this.sampleHistory=false;
    for(const map of Object.values(this.maps))map.reset();
    this.deck.go('companies');
  }
  update(){
    if(!this.getWorkspace())return;
    if(this.deck.active!=='companies')this.updateProjects();
    if(this.deck.active==='notes')this.updateHistory();
    if(this.deck.active!=='companies'){this.renderNavigation();this.renderDetails();this.syncToolbar();}
    this.renderBreadcrumbs();this.syncAnchor();
  }
  change(layer,previous){
    
    const departing=this.maps[previous];
    if(departing){
      departing.finishProjectTransition();departing.leaveFocus({restore:true,immediate:true});departing.motion.cancel();
      departing.output.textContent=Math.round(departing.camera.scale*1000)/10+'%';
    }
    byId('canvas').dataset.cameraTransition='idle';
    this.onLayerChange(layer,previous);
    const w=this.getWorkspace();if(!w)return;
    const companies=layer==='companies';
    for(const id of ['organization-tools','organization-navigation','details'])byId(id).hidden=!companies;
    for(const id of ['atlas-navigation','atlas-details'])byId(id).hidden=companies;
    this.creation=null;this.detailKey=null;this.editorSession.clearView();this.discardDraft=null;
    document.querySelector('.skip-link').href='#'+(companies&&!byId('folder-table').hidden?'folder-grid':'canvas');
    if(!companies)this.maps[layer].resize();
    if(previous==='companies'&&!companies){
      const selected=w.selectedId;
      if(selected!==this.lastAnchor){
        this.anchor=selected;this.lastAnchor=selected;
        this.projectScope=defaultContextScope(w.organization,{type:'node',id:selected});
        this.projectContext=null;this.maps.projects.selectedId=null;
      }
    }
    if(!companies)this.updateProjects();
    if(layer==='notes'){
      const selected=this.maps.projects.scene?.byId.get(this.maps.projects.selectedId);
      const structure=previous==='projects'&&this.projectScope==='all'?null:{type:'node',id:w.selectedId};
      const work=!this.sampleProjects&&selected?{type:selected.kind,id:selected.id}:null;
      const anchor=historyAnchorForLayer(w.organization,previous,structure,work);
      if(JSON.stringify(anchor)!==JSON.stringify(this.historyAnchor)||!this.historySource){
        this.historyAnchor=anchor;this.historyScope=defaultContextScope(w.organization,anchor);
        this.maps.notes.selectedId=null;
      }
      this.updateHistory();
    }
    if(companies)this.onReturn();
    else {this.renderNavigation();this.renderDetails();this.toolbar?.mount(this.maps[layer].surface);this.syncToolbar();}
    this.renderBreadcrumbs();this.finishAnchor(layer,previous);
    const to=this.screenScene(layer);
    if(to&&this.layerFrom)this.layerMorph?.start(this.layerFrom,to,{reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches});
    else this.layerMorph?.cancel();
    this.layerFrom=null;this.maps[layer]?.invalidate();
  }
  openNodeContext(id,layer){
    this.lastAnchor=undefined;
    return this.deck.go(layer);
  }
  /** Project creation keeps the explicit Structure owner. Notes are captured
   * in the Structure inspector without leaving the selected node. */
  createProjectForNode(nodeId){
    const workspace=this.getWorkspace();
    if(this.deck.active!=='companies'||!this.getEditState().writable||
       nodeId==null||workspace?.selectedId!==nodeId||
       !workspace.organization.get(nodeId))return false;
    if(!this.openNodeContext(nodeId,'projects'))return false;
    this.beginCreation('project',null,nodeId);
    return true;
  }
  returnToAnchor(ref){
    if(ref.type==='node'&&this.getWorkspace().selectedId===ref.id)return this.deck.go('companies');
    if(ref.type!=='node'&&this.maps.projects.selectedId===ref.id)return this.deck.go('projects');
    return ref.type==='node'?this.goOrganization(ref.id):this.goProject(ref.id);
  }
  anchorRef(layer=this.deck.active){
    if(layer==='projects'&&!this.sampleProjects&&this.projectScope!=='all'&&this.anchor)return {type:'node',id:this.anchor};
    if(layer==='notes'&&!this.sampleHistory&&this.historyScope!=='all')return this.historyAnchor;
    return null;
  }
  anchorModel(ref){
    const org=this.getWorkspace()?.organization,entity=org&&contextEntity(org,ref);
    if(!entity)return null;
    return {ref,name:entity.name??entity.title,color:ref.type==='node'?organizationColor(org,ref.id):ref.type==='project'?projectColor(entity):ticketColor(org,entity),status:entity.status};
  }
  pointFor(ref,settled=false){
    const layer=ref.type==='node'?'companies':'projects';
    const local=layer==='companies'?this.structureAnchorPoint?.(ref.id):this.maps.projects.anchorPoint(ref.id);
    return this.visualAnchor.surfacePoint(layer,local,settled);
  }
  captureAnchor(layer,previous){
    const org=this.getWorkspace()?.organization;if(!org)return;
    const current=this.anchorRef(previous);
    const selected=this.maps.projects.scene?.byId.get(this.maps.projects.selectedId);
    const source=previous==='companies'?(this.getWorkspace().selectedId===null?null:{type:'node',id:this.getWorkspace().selectedId}):previous==='projects'&&layer==='notes'&&selected&&!this.sampleProjects?{type:selected.kind,id:selected.id}:current;
    const shown=source&&this.visualAnchor.matches(source)?this.visualAnchor.currentPoint():null;
    this.anchorFlight={source,point:shown??(source?this.pointFor(source):null)};
  }
  finishAnchor(layer,previous){
    const flight=this.anchorFlight;this.anchorFlight=null;
    const ref=this.anchorRef(layer),model=this.anchorModel(ref);

    const returning=flight?.source&&((layer==='companies'&&flight.source.type==='node')||(layer==='projects'&&flight.source.type!=='node'))&&this.visualAnchor.matches(flight.source);
    if(returning){
      this.visualAnchor.returnTo(this.pointFor(flight.source,true),()=>{if(this.deck.active===layer)this.syncAnchor();this.maps[layer]?.invalidate();});
    }else if(model){
      const same=flight?.source?.type===ref.type&&flight.source.id===ref.id;
      this.visualAnchor.show(model,layer,same?flight.point:null);
    }else this.visualAnchor.hide();
    this.maps[layer]?.invalidate();
  }
  syncAnchor(){
    const model=this.anchorModel(this.anchorRef());
    if(this.visualAnchor.returning)return;
    if(model)this.visualAnchor.show(model,this.deck.active);else this.visualAnchor.hide();
  }
  updateProjects(){
    const org=this.getWorkspace()?.organization;if(!org)return;
    if(this.anchor&&!org.get(this.anchor)){this.anchor=null;this.lastAnchor=undefined;this.projectScope='all';}
    for(const id of this.collapsedProjects)if(!org.work.project(id))this.collapsedProjects.delete(id);
    const writable=this.getEditState().writable;
    const fallback=!writable&&!org.work.projects.length;
    const source=fallback?this.sample:org;
    const anchor=fallback?null:this.anchor,scope=fallback?'all':this.projectScope;
    const key=JSON.stringify([anchor,scope]);
    this.sampleProjects=!writable;this.projectFallback=fallback;
    if(this.source!==source||this.lastScope!==key){
      const refit=this.lastScope!==key||!this.source||!this.maps.projects.scene?.nodes.length;
      this.source=source;this.lastScope=key;this.projectOrg=source;
      const map=this.maps.projects,next=buildProjectMap(source,projectsInContext(source,anchor,scope),{anchorId:anchor,collapsed:this.collapsedProjects});
      const removed=!refit&&map.targetScene?.nodes.some(n=>!next.byId.has(n.id));
      map.setScene(next,{refit,animate:removed});
      const selected=map.targetScene.byId.get(map.selectedId);
      this.projectContext=selected?(selected.kind==='project'?selected.id:selected.record.projectId):null;
    }
    const label=scope==='all'?'All projects':contextReferenceLabel(org,{type:'node',id:anchor});
    byId('project-scope').textContent=(this.sampleProjects?'Example · not saved · ':'')+label;
    byId('project-empty').hidden=Boolean(this.maps.projects.targetScene?.nodes.some(n=>n.kind==='project'));
  }
  setProjectCollapsed(id,collapsed){
    const org=this.projectOrg,map=this.maps.projects;
    if(!org?.work.project(id)||!org.work.inProject(id).length||this.collapsedProjects.has(id)===collapsed)return false;
    if(collapsed)this.collapsedProjects.add(id);else this.collapsedProjects.delete(id);
    const anchor=this.projectFallback?null:this.anchor,scope=this.projectFallback?'all':this.projectScope;
    map.setScene(buildProjectMap(org,projectsInContext(org,anchor,scope),{anchorId:anchor,collapsed:this.collapsedProjects}),{animate:true});
    return true;
  }
  toggleProject(id){
    if(this.deck.active!=='projects'||!this.canLeave())return false;
    const map=this.maps.projects,closing=!this.collapsedProjects.has(id),selected=map.scene?.byId.get(map.selectedId);
    if(closing&&selected?.kind==='ticket'&&selected.record.projectId===id){map.clearSelection({refit:false});this.projectContext=null;this.detailKey=null;this.renderDetails();this.renderBreadcrumbs();this.syncToolbar();}
    return this.setProjectCollapsed(id,closing);
  }
  updateHistory(){
    const org=this.getWorkspace()?.organization;if(!org)return;
    if(this.historyAnchor&&!contextEntity(org,this.historyAnchor)){this.historyAnchor=null;this.historyScope='all';}
    const writable=this.getEditState().writable;
    const sample=!writable&&!org.history.snapshot().length;
    const key=JSON.stringify([this.historyAnchor,this.historyScope,sample]);
    if(this.historySource!==org||this.historyKey!==key){
      const refit=this.historyKey!==key||!this.historySource||!this.maps.notes.scene?.nodes.length;
      this.historySource=org;this.historyKey=key;this.sampleHistory=sample;
      const entries=sample?exampleHistory:historyInContext(org,this.historyAnchor,this.historyScope);
      const map=this.maps.notes,old=map.targetScene,ids=new Set(entries.map(n=>n.id));
      const removed=!refit&&old?.nodes.some(n=>!ids.has(n.id));
      map.setScene(buildHistoryMap(entries,{org:sample?null:org,anchor:this.historyAnchor,scope:this.historyScope,calendarOrigin:!refit?old?.first??null:null}),{refit,animate:removed});
    }
    byId('history-empty').hidden=Boolean(this.maps.notes.targetScene?.nodes.length);
    byId('history-scope').textContent=sample?'Fictional example · not saved':this.historyScope==='all'?'All history':contextReferenceLabel(org,this.historyAnchor);
  }
  changeScope(scope){
    if(!this.canLeave())return false;
    this.maps[this.deck.active]?.leaveFocus({restore:false});
    this.creation=null;
    if(this.deck.active==='projects'){
      if(scope!=='all'&&!this.anchor)this.anchor=this.getWorkspace().selectedId??this.getWorkspace().organization.rootId;
      this.projectScope=scope;this.updateProjects();
    }else if(this.deck.active==='notes'){
      if(scope!=='all'&&!this.historyAnchor)this.historyAnchor={type:'node',id:this.getWorkspace().selectedId??this.getWorkspace().organization.rootId};
      this.historyScope=scope;this.updateHistory();
    }else return false;
    this.detailKey=null;this.renderNavigation();this.renderDetails();this.renderBreadcrumbs();this.syncAnchor();this.syncToolbar();return true;
  }
  beginCreation(kind,projectId=null,nodeId=null,references=null){
    this.feedback();
    const layer=kind==='history'?'notes':'projects',map=this.maps[layer];
    if(!this.getEditState().writable||this.deck.active!==layer)return;
    if(kind==='task'&&!this.getWorkspace().organization.work.project(projectId))return;
    if(!this.canLeave())return;
    this.editorPanel.finish();map.leaveFocus({restore:true});
    const returnId=map.selectedId;
    this.creation={kind,projectId,returnId,nodeId,references};this.detailKey=null;
    // A task is anchored to its real parent. Background creation uses the
    // active context, even on an empty map.
    map.selectedId=kind==='task'?projectId:null;map.correctionPending=false;
    this.renderDetails();this.renderBreadcrumbs();
    const root=byId('atlas-details'),form=root.querySelector('form'),input=form?.querySelector(kind==='history'?'[name="history-content"]':'input:not([type=search])');
    const borrowed=borrowControls(form,input,root.querySelector('[role="status"]'));
    if(!borrowed){this.creation=null;map.selectedId=returnId;this.detailKey=null;this.renderDetails();this.syncToolbar();return;}
    this.showEditor(kind==='task'?projectId:nodeId,borrowed,kind==='history'?'New note':kind==='task'?'New task':'New project','create');
    map.invalidate();
  }
  newProject(){this.beginCreation('project');}
  newTask(projectId){this.beginCreation('task',projectId);}
  newEntry(){this.beginCreation('history');}
  cancelCreation(){if(this.creation)this.closeContextEditor();}
  creationSaved(layer,id){
    if(this.deck.active!==layer)return;
    if(this.creation)this.editorPanel.close({restoreFocus:false});
    this.creation=null;this.detailKey=null;this.editorSession.clearView();
    const map=this.maps[layer];
    if(layer==='projects'){
      this.updateProjects();if(!map.scene.byId.has(id)){this.projectScope='all';this.updateProjects();}
    }else{
      this.updateHistory();if(!map.scene.byId.has(id)){this.historyScope='all';this.updateHistory();}
    }
    this.renderNavigation();this.syncAnchor();map.select(id,{center:true});this.announce('Changes saved');
  }
  historySaved(id){this.creationSaved('notes',id);}
  /** Selection is independent of the current contextual query. A background
   * click must not refit the map or reset Direct/Branch/All. */
  deselect(layer=this.deck.active){
    const map=this.maps[layer];
    if(this.deck.active!==layer||!map||(!map.selectedId&&!this.creation)||!this.canLeave())return false;
    if(map.leaveFocus())return true;
    this.creation=null;this.detailKey=null;this.editorSession.clearView();this.discardDraft=null;
    map.clearSelection({refit:false});
    if(layer==='projects')this.projectContext=null;
    this.renderDetails();this.renderBreadcrumbs();this.syncToolbar();return true;
  }
  selected(layer,node){
    this.creation=null;
    if(layer==='projects'){
      this.projectContext=node.kind==='project'?node.id:node.record.projectId;
    }
    if(this.deck.active!==layer)return;
    this.renderDetails();
    if(layer==='projects'&&node.kind==='ticket'&&this.getEditState().writable&&!this.sampleProjects)this.showTaskEditor(node);
    this.renderBreadcrumbs();this.onSelection();this.syncToolbar();
  }
  syncToolbar(){
    const map=this.maps[this.deck.active],node=map?.scene?.byId.get(map.selectedId);
    if(!map||!this.toolbar)return;
    if(this.creation){map.invalidate();return;}
    if(this.editorPanel.open){this.toolbar.hide();map.invalidate();return;}
    if(!node){this.toolbar.hide();map.invalidate();return;}
    const writable=this.getEditState().writable&&!(map.kind==='projects'?this.sampleProjects:this.sampleHistory);
    this.toolbar.setActions(node,atlasContextActions(node,writable,map.kind));
    if(map.focusId===node.id)this.toolbar.setFocus(true,this.focusSummary(node,map.kind));
    map.invalidate();
  }
  /** Read-only hit testing: opening a menu never changes selection or camera. */
  canvasMenuContext(point,options={}){
    const layer=this.deck.active,map=this.maps[layer];
    if(!map?.gesturesEnabled()||this.busy||!this.getWorkspace())return null;
    const node=options.keyboard?map.targetScene?.byId.get(map.selectedId):map.hitTest(point,options);
    const writable=this.getEditState().writable&&!(layer==='projects'?this.sampleProjects:this.sampleHistory);
    return {layer,node:node??null,writable};
  }
  runCanvasAction(layer,action,id){
    if(this.deck.active!==layer)return;
    const map=this.maps[layer];
    if(!map)return;
    if(id==null){
      if(action==='create-project')this.newProject();
      else if(action==='create-note')this.newEntry();
      return;
    }
    const node=map.targetScene?.byId.get(id);
    if(!node)return;
    if(action==='toggle-project')return this.toggleProject(id);
    // Selection invokes the same live task editor and draft protections as
    // a normal canvas click, but only after choosing the action.
    if(map.selectedId!==id&&!map.select(id,{center:true}))return;
    if(action==='edit-work'&&this.taskEditorOpen&&this.editorPanel.entityId===id)return;
    if(action==='create-note'&&layer==='projects'){
      if(!this.getEditState().writable||this.sampleProjects)return;
      if(this.deck.go('notes'))this.beginCreation('history',null,null,[{type:node.kind,id}]);
      return;
    }
    this.contextAction(action,id);
  }
  contextAction(action,id){
    this.feedback();
    const map=this.maps[this.deck.active],node=map?.scene?.byId.get(map.selectedId);
    if(!node||node.id!==id)return;
    const writable=this.getEditState().writable&&!(map.kind==='projects'?this.sampleProjects:this.sampleHistory);
    if(!atlasContextActions(node,writable,map.kind).includes(action)&&!(action==='read-context'&&map.kind==='notes'))return;
    if(action==='add-task')return this.newTask(node.id);
    if(action==='explore')return this.toggleFocus(node,map);
    this.openContextEditor(action,node);
  }
  goOrganization(id){if(this.deck.active!=='companies'&&!this.deck.go('companies'))return;this.navigateOrganization(id);}
  allProjects(){
    if(!this.canLeave())return;if(this.deck.active!=='projects'&&!this.deck.go('projects'))return;this.creation=null;this.projectScope='all';this.projectContext=null;this.maps.projects.clearSelection();this.updateProjects();this.detailKey=null;this.renderNavigation();this.renderDetails();this.renderBreadcrumbs();this.syncAnchor();this.syncToolbar();
  }
  goProject(id){if(!this.canLeave())return;if(this.deck.active!=='projects'&&!this.deck.go('projects'))return;if(!this.maps.projects.scene?.byId.has(id)){this.projectScope='all';this.updateProjects();this.renderNavigation();this.syncAnchor();}this.maps.projects.select(id,{center:true});}
  renderBreadcrumbs(){
    const w=this.getWorkspace(),org=w.organization,layer=this.deck.active;
    const items=[{id:'layer:companies',title:'Structure',color:layerColors.companies,activate:()=>this.goOrganization(null)}];
    const pathId=layer==='companies'?w.selectedId:layer==='projects'?(this.projectScope==='all'?null:this.anchor):this.historyScope==='all'?null:this.historyAnchor?.type==='node'?this.historyAnchor.id:this.anchor;
    for(const n of org.pathTo(pathId))items.push({id:'org:'+n.id,title:n.name,color:organizationColor(org,n.id),activate:()=>this.goOrganization(n.id)});
    if(layer!=='companies'){
      if(layer==='projects'||(this.historyScope!=='all'&&this.historyAnchor&&this.historyAnchor.type!=='node')){
        items.push({id:'layer:projects',title:'Projects',color:layerColors.projects,activate:()=>this.allProjects()});
        const p=this.projectOrg?.work.project(this.projectContext),selected=this.maps.projects.scene?.byId.get(this.maps.projects.selectedId);
        if(p)items.push({id:'project:'+p.id,title:p.title,color:projectColor(p),activate:()=>this.goProject(p.id)});
        if(p&&selected?.kind==='ticket')items.push({id:'ticket:'+selected.id,title:selected.name,color:ticketColor(this.projectOrg,selected.record),activate:()=>this.goProject(selected.id)});
      }
      if(layer==='notes'){
        items.push({id:'layer:history',title:'History',color:layerColors.notes,activate:()=>{if(!this.canLeave())return;this.creation=null;this.detailKey=null;this.maps.notes.clearSelection();this.renderDetails();this.renderBreadcrumbs();this.syncToolbar();}});
        const note=this.maps.notes.scene?.byId.get(this.maps.notes.selectedId);
        if(note)items.push({id:'note:'+note.id,title:note.name,color:layerColors.notes,activate:()=>this.maps.notes.select(note.id,{center:true})});
      }
    }
    this.breadcrumbs.render(items);
  }
  renderNavigation(){
    const layer=this.deck.active,map=this.maps[layer],root=byId('atlas-navigation');
    if(!map)return;
    const nodes=(map.targetScene?.nodes??[]).filter(n=>n.kind!=='structure');
    const title=element('h3',layer==='projects'?'Find a project or ticket':'Find a history entry','section-title');
    const search=element('input');search.type='search';search.placeholder='Search this layer';search.setAttribute('aria-label','Search '+layerNames[layer].toLowerCase());
    const list=element('div',undefined,'atlas-list');
    const render=()=>{
      const query=search.value.toLowerCase().trim();
      const matches=nodes.filter(n=>!query?n.kind==='project'||layer==='notes':(n.name.toLowerCase().includes(query)||(layer==='notes'&&(n.contexts??[]).some(ref=>ref.fullPath.toLowerCase().includes(query))))).slice(0,30);
      const rows=matches.map(n=>{
        const b=button(n.name,()=>map.select(n.id,{center:true}),'nav-item');
        b.append(element('small',layer==='notes'?n.record.day+' · '+n.record.time:n.kind==='ticket'?'Ticket · '+statusNames[n.record.status]:'Project · '+n.total+' tickets'));
        if(layer==='notes'&&n.contexts?.length){
          const context=n.contexts.map(ref=>ref.path).join(' · ');
          const summary=element('small',context,'history-navigation-context');
          summary.title=n.contexts.map(ref=>ref.fullPath).join(' · ');
          b.append(summary);
        }
        return b;
      });
      list.replaceChildren(...(rows.length?rows:[element('p','No matches','muted')]));
    };
    const scope=element('select');scope.id='atlas-context-scope';
    for(const value of ['direct','branch','all']){const option=element('option',value==='direct'?'Direct':value==='branch'?'Branch':'All');option.value=value;scope.append(option);}
    scope.value=layer==='projects'?this.projectScope:this.historyScope;
    scope.disabled=layer==='projects'?this.projectFallback:this.sampleHistory;
    scope.addEventListener('change',()=>{if(!this.changeScope(scope.value))scope.value=layer==='projects'?this.projectScope:this.historyScope;});
    search.addEventListener('input',render);root.replaceChildren(title,field('Context scope',scope),search,list);render();
  }
  readContext(node,layer){
    const children=[];
    const map=this.maps[layer];
    if(layer==='notes'){
      children.push(element('p',node.record.day+' · '+node.record.time+' · '+node.kind,'muted'),renderNoteDocument(node.record,this.loadImage));
      if(this.sampleHistory)children.push(element('p','Example note · not saved','muted'));
      else{
        // Full paths remain available even in Direct scope or when the
        // canvas compresses long/multiple reference labels.
        const org=this.getWorkspace().organization;
        for(const context of historyContextReferences(org,node.record)){
          const link=button(context.fullPath,()=>this.returnToAnchor(context.ref),'quiet history-reference-link');
          link.setAttribute('aria-label','Go to '+context.fullPath);
          children.push(link);
        }
        const entry=this.getWorkspace().organization.history.get(node.id);
        if(entry)children.push(noteExportControls(entry,this.loadImage));
      }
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
    return children;
  }
  renderDetails(){
    const layer=this.deck.active,map=this.maps[layer],root=byId('atlas-details');if(!map)return;
    const node=map.targetScene?.byId.get(map.selectedId),edit=this.getEditState();
    // An accepted command updates the scene before its editor promise resolves.
    // Keep creation UI mounted until creationSaved selects the committed record.
    if(this.creation&&this.editorSession.busy&&this.detailKey!==null)return;
    const key=JSON.stringify([layer,node?.id,edit.revision,edit.writable,this.sampleProjects,node?.color,this.historyKey,this.creation]);
    if(key===this.detailKey)return;this.detailKey=key;this.editorSession.clearView();this.discardDraft=null;
    if(layer==='projects'&&edit.writable&&this.creation){
      const org=this.getWorkspace().organization,creation=this.creation;
      const status=element('p','','muted');status.setAttribute('role','status');
      const view=this.editorSession.beginView({writable:true,revision:edit.revision,announce:message=>{status.textContent=message;}});
      const common={view,run:(command,dirty)=>this.editorSession.run(view,command,dirty),findNodes:(query,include)=>findWorkNodes(org,query,include),onSaved:id=>this.creationSaved('projects',id),onCancel:()=>this.cancelCreation()};
      const project=org.work.project(creation.projectId),ownerId=creation.nodeId??(this.projectScope==='all'?org.rootId:(this.anchor??org.rootId));
      const editor=creation.kind==='project'?projectEditor({...common,ownerId,allowOwner:true,allowParticipants:true}):taskEditor({...common,projectId:project.id,projectTitle:project.title,assigneeId:project.ownerId,allowAssignee:true});
      root.replaceChildren(element('h2',creation.kind==='project'?'New project':'New task'),editor,status);return;
    }
    if(layer==='notes'&&edit.writable&&!this.sampleHistory&&(node||this.creation?.kind==='history')){
      const org=this.getWorkspace().organization,entry=!this.creation&&node?org.history.get(node.id):null;
      const status=element('p','','muted');status.setAttribute('role','status');
      const view=this.editorSession.beginView({writable:true,revision:edit.revision,announce:message=>{status.textContent=message;}});
      const refs=this.creation?.references??(this.historyScope==='all'||!this.historyAnchor?[]:[this.historyAnchor]);
      const editor=historyEditor({organization:org,entry,initialReferences:refs,view,loadImage:this.loadImage,session:this.editorSession,onSaved:id=>this.historySaved(id)});
      root.replaceChildren(element('h2',entry?.title??'New history entry'),editor,status);return;
    }
    if(!node){
      root.replaceChildren(element('h2',layerNames[layer]),element('p',layer==='projects'?'Select a project or task, or create a new project.':'Select a history entry or create a new entry.','muted'));return;
    }
    const children=[element('h2',node.name),...this.readContext(node,layer)];
    if(layer==='projects'){
      const writable=edit.writable&&!this.sampleProjects;
      const status=element('p','','muted');status.setAttribute('role','status');
      const view=this.editorSession.beginView({writable,revision:edit.revision,confirmOtherDraft:()=>window.confirm('Saving will discard other unsaved changes. Continue?'),announce:message=>{status.textContent=message;},onSaved:()=>{this.detailKey=null;this.renderDetails();this.announce('Changes saved');}});
      if(writable){
        const org=this.getWorkspace().organization,common={view,run:(command,dirty)=>this.editorSession.run(view,command,dirty),findNodes:(query,include)=>findWorkNodes(org,query,include)};
        children.push(node.kind==='project'?projectEditor({...common,record:node.record,allowOwner:true,allowParticipants:true}):taskEditor({...common,record:node.record,projectTitle:org.work.project(node.record.projectId).title,statuses:workStatuses,allowAssignee:true}));
        if(node.kind==='project')children.push(button('Add task',()=>this.newTask(node.id),'quiet'));
      }
      const editor=colorEditor({id:node.id,color:node.color,custom:node.record.color,writable,onSave:command=>this.editorSession.run(view,command,colorDirty)});
      const colorDirty=()=>editor.input.value!==node.color;
      view.draftChecks.push(colorDirty);editor.input.addEventListener('input',view.updateDirty);editor.input.addEventListener('change',view.updateDirty);
      view.controls.push(editor.input,editor.save,editor.reset);
      this.discardDraft=()=>{editor.input.value=node.color;};children.push(editor.form,status);
      if(this.sampleProjects)children.push(element('p','Example project · not saved','muted'));
    }
    root.replaceChildren(...children);
  }
}
