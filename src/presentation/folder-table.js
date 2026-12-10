import {element,button} from './dom.js';
import {virtualRows,scrollForRow,folderRowHeight,FOLDER_HEADER_HEIGHT,FOLDER_FOOTER_HEIGHT} from './folder-geometry.js';
function typeName(n){return n.root?'Root':n.childCount?'Branch':'Leaf';}
function context(n,showWork){
  const parts=[n.childCount+' '+(n.childCount===1?'child':'children')];
  if(n.contextCounts?.projects)parts.push(n.contextCounts.projects+' project'+(n.contextCounts.projects===1?'':'s'));
  if(n.contextCounts?.history)parts.push(n.contextCounts.history+' history');
  if(showWork&&n.openWork)parts.push(n.openWork+' open');
  return parts.join(' · ');
}

/** Virtualized native scrolling treegrid. Selection and commands belong to
 * the workspace; only viewport/density/focus state is local to this adapter.
 */
export class FolderTable {
  constructor(root,{select,toggle,openEditor,densityChanged,deselect=()=>{}}){
    this.root=root;this.select=select;this.deselect=deselect;this.toggle=toggle;this.openEditor=openEditor;this.densityChanged=densityChanged;
    this.scroll=root.querySelector('.folder-scroll');this.content=root.querySelector('.folder-content');
    this.grid=root.querySelector('[role=treegrid]');this.density=root.querySelector('#folder-density');
    this.touch=matchMedia('(pointer:coarse)');
    if(this.touch.matches)this.density.value='comfortable';
    this.scene=null;this.selectedId=null;this.rowById=new Map();this.scrollTop=0;this.showWork=true;
    this.scroll.addEventListener('scroll',()=>{this.scrollTop=this.scroll.scrollTop;this.render();},{passive:true});
    this.density.addEventListener('change',()=>{
      const index=this.selectedIndex;
      this.scrollTop=scrollForRow(index,this.scrollTop,this.viewportHeight,this.rowHeight,this.scene?.nodes.length??0);
      densityChanged();
    });
    this.grid.addEventListener('keydown',e=>this.onKey(e));
    this.scroll.addEventListener('click',e=>{if(e.target===this.scroll||e.target===this.content||e.target===this.grid)this.deselect();});
    new ResizeObserver(()=>{if(!root.hidden){
      if(root.querySelector('#context-toolbar[data-editor-active=true]'))this.revealSelected();
      else {this.scrollTop=this.scroll.scrollTop;this.render();}
    }}).observe(this.scroll);
  }
  get visible(){return !this.root.hidden;}
  get rowHeight(){return folderRowHeight(this.density.value);}
  get viewportHeight(){
    if(this.visible&&this.scroll.clientHeight)return this.scroll.clientHeight;
    const parent=this.root.parentElement,rail=parseFloat(getComputedStyle(this.root).right)||128;
    return Math.max(1,parent.clientHeight-FOLDER_HEADER_HEIGHT-(parent.clientWidth-rail<=340?96:FOLDER_FOOTER_HEIGHT));
  }
  get selectedIndex(){return this.rowById.get(this.selectedId)??-1;}
  reset(){this.scene=null;this.rowById.clear();this.selectedId=null;this.scrollTop=0;this.content.replaceChildren();}
  prepare(scene,id,{reveal=false,showWork=true}={}){
    if(scene!==this.scene){this.scene=scene;this.rowById=new Map(scene.nodes.map((n,i)=>[n.id,i]));}
    this.selectedId=id;this.showWork=showWork;
    this.scrollTop=scrollForRow(reveal?this.selectedIndex:-1,this.scrollTop,this.viewportHeight,this.rowHeight,scene.nodes.length);
  }
  show(){
    this.root.hidden=false;
    this.scroll.style.setProperty('--folder-row-height',this.rowHeight+'px');
    this.content.style.height=(this.scene?.nodes.length??0)*this.rowHeight+'px';
    this.scroll.scrollTop=this.scrollTop;
    this.render();
  }
  revealSelected(){
    if(!this.visible||!this.scene)return;
    this.scrollTop=scrollForRow(this.selectedIndex,this.scroll.scrollTop,this.scroll.clientHeight,this.rowHeight,this.scene.nodes.length);
    if(this.scroll.scrollTop!==this.scrollTop)this.scroll.scrollTop=this.scrollTop;
    this.render();
  }
  hide(){
    const focused=this.root.contains(document.activeElement);
    if(this.visible)this.scrollTop=this.scroll.scrollTop;
    this.root.hidden=true;return focused;
  }
  render(){
    if(!this.visible||!this.scene)return;
    const nodes=this.scene.nodes,h=this.rowHeight;
    this.scroll.style.setProperty('--folder-row-height',h+'px');
    this.content.style.height=nodes.length*h+'px';
    this.grid.setAttribute('aria-rowcount',String(nodes.length+1));
    const {start,end}=virtualRows(nodes.length,this.scroll.scrollTop,this.scroll.clientHeight,h);
    const rows=[];
    for(let i=start;i<end;i++)rows.push(this.makeRow(nodes[i],i,h));
    this.content.replaceChildren(...rows);
    if(this.selectedIndex>=start&&this.selectedIndex<end)this.grid.setAttribute('aria-activedescendant','folder-row-'+this.selectedIndex);
    else this.grid.removeAttribute('aria-activedescendant');
  }
  makeRow(node,index,height){
    const row=element('div',undefined,'folder-row');
    row.id='folder-row-'+index;row.dataset.entityId=node.id;row.setAttribute('role','row');
    row.setAttribute('aria-rowindex',String(index+2));row.setAttribute('aria-level',String(node.depth+1));
    row.setAttribute('aria-selected',String(node.id===this.selectedId));
    if(node.childCount)row.setAttribute('aria-expanded',String(!node.collapsed));
    row.style.top=index*height+'px';row.style.setProperty('--folder-depth',Math.min(node.depth,12));
    const first=element('div',undefined,'folder-name');first.setAttribute('role','gridcell');
    const toggle=button(node.collapsed?'▸':'▾',e=>{e.stopPropagation();this.grid.focus({preventScroll:true});this.toggle(node.id);},'folder-disclosure');
    toggle.tabIndex=-1;toggle.setAttribute('aria-label',(node.collapsed?'Expand ':'Collapse ')+node.name);
    if(!node.childCount)toggle.style.visibility='hidden';
    const marker=element('span',undefined,'folder-marker');marker.style.background=node.color;marker.setAttribute('aria-hidden','true');
    const name=element('span',node.name,'folder-name-text');name.title=node.name;
    first.append(toggle,marker,name);
    const kind=element('div',typeName(node),'folder-kind');kind.setAttribute('role','gridcell');
    const detail=element('div',context(node,this.showWork),'folder-context');detail.setAttribute('role','gridcell');
    first.setAttribute('aria-label',node.name+' · '+typeName(node)+(detail.textContent?' · '+detail.textContent:''));
    row.append(first,kind,detail);
    row.addEventListener('click',()=>{this.grid.focus({preventScroll:true});this.select(node.id);});
    return row;
  }
  onKey(event){
    if(event.target!==this.grid||!this.scene?.nodes.length)return;
    if(event.key==='Escape'){this.deselect();event.preventDefault();return;}
    const nodes=this.scene.nodes,i=Math.max(0,this.selectedIndex),n=nodes[i];
    let next=i;
    switch(event.key){
      case 'ArrowDown':next=this.selectedIndex<0?0:Math.min(nodes.length-1,i+1);break;
      case 'ArrowUp':next=Math.max(0,i-1);break;
      case 'Home':next=0;break;
      case 'End':next=nodes.length-1;break;
      case 'PageDown':next=Math.min(nodes.length-1,i+Math.max(1,Math.floor(this.scroll.clientHeight/this.rowHeight)));break;
      case 'PageUp':next=Math.max(0,i-Math.max(1,Math.floor(this.scroll.clientHeight/this.rowHeight)));break;
      case 'ArrowRight':
        if(n.childCount&&n.collapsed){this.toggle(n.id);event.preventDefault();return;}
        if(nodes[i+1]?.depth>n.depth)next=i+1;break;
      case 'ArrowLeft':
        if(n.childCount&&!n.collapsed){this.toggle(n.id);event.preventDefault();return;}
        for(let j=i-1;j>=0;j--)if(nodes[j].depth<n.depth){next=j;break;}break;
      case 'Enter':if(this.selectedIndex>=0)this.openEditor();event.preventDefault();return;
      default:return;
    }
    event.preventDefault();
    if(this.select(nodes[next].id)!==false){
      this.scrollTop=scrollForRow(next,this.scroll.scrollTop,this.scroll.clientHeight,this.rowHeight,nodes.length);
      this.scroll.scrollTop=this.scrollTop;this.render();
    }
  }
}
