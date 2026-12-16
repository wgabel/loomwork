import {spatialTree} from './atlas-query.js';
import {LayoutPreferences} from './layout-preferences.js';
import {WorkspaceSync} from './workspace-state.js';
/** Navigation state and commands; no DOM or canvas dependencies. */
export class Workspace {
  #organization;
  #collapsed = new Set();
  #selectedId;
  #searchIndex;
  constructor(organization,layout=new LayoutPreferences(),clusterLayout=new LayoutPreferences()) {
    this.layout=layout;this.clusterLayout=clusterLayout;this.#pruneLayouts(organization);
    this.#organization = organization;
    this.#selectedId = organization.rootId;
    this.#searchIndex = Array.from(organization.values(), node => ({node, key: node.name.toLowerCase()}));
    this.collapseDeepBranches();
  }
  replaceOrganization(organization) {
    const previousPath=this.#organization.pathTo(this.#selectedId);
    this.#organization=organization;this.#pruneLayouts(organization);
    this.#searchIndex=Array.from(organization.values(),node=>({node,key:node.name.toLowerCase()}));
    for(const id of this.#collapsed) if(!organization.get(id)) this.#collapsed.delete(id);
    if(this.#selectedId!==null&&!organization.get(this.#selectedId)) this.#selectedId=previousPath.reverse().find(n=>organization.get(n.id))?.id??organization.rootId;
  }
  #pruneLayouts(org){
    const tree=spatialTree(org).organization;
    this.layout.prune(tree);this.clusterLayout.prune(tree);
  }
  get spatialOrganization(){return spatialTree(this.#organization).organization;}
  get organization() { return this.#organization; }
  layoutFor(view){return view==='cluster'?this.clusterLayout:this.layout;}
  get visibleRoots(){return this.#organization.rootIds;}
  overview(){return this.select(this.#organization.rootId);}
  get selectedId() { return this.#selectedId; }
  /** Clear identity only; preserve expansion and manual layout preferences. */
  deselect() {
    if(this.#selectedId===null)return false;
    this.#selectedId=null;return true;
  }
  isCollapsed(id) { return this.#collapsed.has(id); }
  visibleChildren(id,organization=this.#organization) { return this.isCollapsed(id) ? [] : organization.childrenOf(id); }
  select(id) {
    if (!this.#organization.get(id)) return false;
    this.#selectedId = id;
    return true;
  }
  /** Reveal the selected branch in the same forest. Only its ancestor path
   * and the target itself open; unrelated disclosure state is untouched. */
  focus(id,accept=()=>true) {
    const selected=this.#selectedId;
    if (!this.select(id)) return false;
    const opened=[];
    for(const node of this.#organization.pathTo(id)){
      if(this.#collapsed.delete(node.id))opened.push(node.id);
    }
    // A synchronous navigation feasibility gate may reject disclosure.
    // Roll back only navigation, never domain records or stored edits.
    if(opened.length&&!accept()){
      for(const openedId of opened)this.#collapsed.add(openedId);
      this.#selectedId=selected;
      return false;
    }
    return {projectionChanged:opened.length>0};
  }
  toggle(id,accept=()=>true) {
    if (!this.spatialOrganization.childrenOf(id).length) return false;
    const wasCollapsed=this.#collapsed.has(id);
    if(wasCollapsed)this.#collapsed.delete(id);
    else this.#collapsed.add(id);
    if(!accept()){
      if(wasCollapsed)this.#collapsed.add(id);else this.#collapsed.delete(id);
      return false;
    }
    return true;
  }
  expandAll() { this.#collapsed.clear(); }
  collapseDeepBranches() {
    this.#collapsed.clear();
    for (const node of this.#organization.values()) if (this.#organization.depthOf(node.id)>=2&&this.#organization.childrenOf(node.id).length) this.#collapsed.add(node.id);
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
    this.#workspace=new Workspace(organization,this.loadLayout(mode),this.loadLayout(mode,'cluster'));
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
