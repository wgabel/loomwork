import {LayoutPreferences} from './layout-preferences.js';
import {WorkspaceSync} from './workspace-state.js';
/** Navigation state and commands; no DOM or canvas dependencies. */
export class Workspace {
  #organization;
  #collapsed = new Set();
  #focusId;
  #selectedId;
  #searchIndex;
  #overview=true;
  constructor(organization,layout=new LayoutPreferences()) {
    this.layout=layout;layout.prune(organization);
    this.#organization = organization;
    this.#focusId = this.#selectedId = organization.rootId;
    this.#searchIndex = Array.from(organization.values(), node => ({node, key: node.name.toLowerCase()}));
    this.collapseDeepBranches();
  }
  replaceOrganization(organization) {
    this.#organization=organization;this.layout.prune(organization);
    this.#searchIndex=Array.from(organization.values(),node=>({node,key:node.name.toLowerCase()}));
    for(const id of this.#collapsed) if(!organization.get(id)) this.#collapsed.delete(id);
    if(!organization.get(this.#focusId)) this.#focusId=organization.rootId;
    if(!organization.get(this.#selectedId)) this.#selectedId=this.#focusId;
  }
  get organization() { return this.#organization; }
  get focusId() { return this.#focusId; }
  get isOverview(){return this.#overview;}
  get visibleRoots(){return this.#overview?this.#organization.rootIds:[this.#focusId];}
  overview(){this.#overview=true;this.#focusId=this.#selectedId=this.#organization.rootId;return true;}
  get selectedId() { return this.#selectedId; }
  isCollapsed(id) { return this.#collapsed.has(id); }
  visibleChildren(id) { return this.isCollapsed(id) ? [] : this.#organization.childrenOf(id); }
  select(id) {
    if (!this.#organization.get(id)) return false;
    this.#selectedId = id;
    return true;
  }
  focus(id) {
    if (!this.select(id)) return false;
    this.#overview=false;
    this.#focusId = id;
    this.#collapsed.delete(id);
    return true;
  }
  toggle(id) {
    if (!this.#organization.childrenOf(id).length) return false;
    if (this.#collapsed.has(id)) this.#collapsed.delete(id);
    else this.#collapsed.add(id);
    return true;
  }
  expandAll() { this.#collapsed.clear(); }
  collapseDeepBranches() {
    this.#collapsed.clear();
    for (const node of this.#organization.values()) if (this.#organization.depthOf(node.id)>=2&&this.#organization.childrenOf(node.id).length) this.#collapsed.add(node.id);
    this.#collapsed.delete(this.#focusId);
  }
  /** Reveal a search result by focusing its immediate container if needed. */
  reveal(id) {
    const node = this.#organization.get(id);
    if (!node) return false;
    this.focus(node.parentId!==null&&!this.#organization.childrenOf(id).length ? node.parentId : id);
    this.select(id);
    return true;
  }
  search(query, limit = 30) {
    const key = query.trim().toLowerCase();
    if (!key || limit <= 0) return [];
    const matches = [];
    for (const entry of this.#searchIndex) {
      if (entry.key.includes(key)) matches.push(entry.node);
      if (matches.length >= limit) break;
    }
    return matches;
  }
}

/** Coordinates browser workspace sessions without depending on DOM, timers or
 * storage implementations. The supplied callbacks apply presentation effects
 * synchronously after a current response is accepted. */
export class WorkspaceSession {
  #sync=new WorkspaceSync();
  #workspace=null;
  #mode;
  #activeDataset;
  constructor(client,{createDemo,loadLayout,initialMode}){
    this.client=client;this.createDemo=createDemo;this.loadLayout=loadLayout;
    this.#mode=this.#activeDataset=initialMode;
  }
  get workspace(){return this.#workspace;}
  get revision(){return this.#sync.revision;}
  get activeDataset(){return this.#activeDataset;}
  get writable(){return this.revision!==null&&this.#mode==='shared';}
  #isCurrentShared(token){return this.#sync.isCurrent(token)&&this.#mode==='shared';}
  async load(mode,onLoaded){
    const token=this.#sync.beginDataset();
    this.#mode=mode;
    let organization,error=null;
    if(mode==='shared'){
      try{
        const snapshot=await this.client.snapshot();
        if(!this.#sync.accept(token,snapshot,org=>{organization=org;}))return;
      }catch(failure){
        if(!this.#sync.isCurrent(token))return;
        error=failure;this.#mode=mode='small';organization=this.createDemo(mode);
      }
    }else organization=this.createDemo(mode);
    if(!this.#sync.isCurrent(token))return;
    this.#activeDataset=mode;
    this.#workspace=new Workspace(organization,this.loadLayout(mode));
    onLoaded({mode,error});
  }
  async execute(command,revision,onAccepted){
    if(!this.writable)throw new Error('Choose Local workspace to edit');
    const token=this.#sync.generation,selected=this.#workspace.selectedId;
    const snapshot=await this.client.execute(command,revision);
    if(!this.#isCurrentShared(token)||!this.#sync.accept(token,snapshot,org=>this.#workspace.replaceOrganization(org),{allowEqual:true}))return;
    const workspace=this.#workspace;
    if(command.type==='add'&&workspace.selectedId===selected&&selected===command.parentId){
      if(workspace.isCollapsed(selected))workspace.toggle(selected);
      workspace.select(command.id);
    }
    const organizationAdded=command.type==='add'&&command.parentId===null;
    if(organizationAdded){workspace.overview();workspace.select(command.id);}
    onAccepted({organizationAdded});
  }
  async refresh(canRefresh,onAccepted,onError){
    if(!this.writable||!canRefresh())return;
    const token=this.#sync.generation;
    try{
      const snapshot=await this.client.snapshot();
      if(!this.#isCurrentShared(token)||!this.writable||!canRefresh()||
        !this.#sync.accept(token,snapshot,org=>this.#workspace.replaceOrganization(org)))return;
      onAccepted();
    }catch(error){
      if(this.#isCurrentShared(token))onError(error);
    }
  }
}
