/** Responsive, nonmodal workspace panels. Compact mode allows one at a time. */
export class WorkspacePanels {
  #compact;#panels;#media;#last=null;
  constructor({navigation,inspector,media=matchMedia('(max-width:900px)')}){
    this.#panels={navigation,inspector};this.#media=media;this.#compact=media.matches;
    for(const [name,entry] of Object.entries(this.#panels)){
      entry.toggle.addEventListener('click',()=>entry.panel.hidden?this.open(name,{focus:true}):this.close(name,{restore:true}));
      entry.close.addEventListener('click',()=>this.close(name,{restore:true}));
    }
    // The editor is opt-in at every viewport size. Breakpoint changes may
    // change the default navigation, but must never open an editor.
    this.set('inspector',false);
    const reset=()=>{
      this.#compact=media.matches;
      const nav=this.#panels.navigation;
      const focused=nav.panel.contains(document.activeElement);
      this.set('navigation',!this.#compact);
      if(this.#compact&&focused)nav.toggle.focus();
      if(this.#compact)this.#last=this.#panels.inspector.panel.hidden?null:'inspector';
    };
    media.addEventListener('change',reset);reset();
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||e.defaultPrevented)return;
      const menu=document.getElementById('workspace-menu');
      if(menu?.open){menu.open=false;menu.querySelector('summary').focus();e.preventDefault();return;}
      const active=Object.entries(this.#panels).find(([,entry])=>!entry.panel.hidden&&entry.panel.contains(document.activeElement));
      const name=active?.[0]??(this.#compact?this.#last:null);
      if(name&&!this.#panels[name].panel.hidden){this.close(name,{restore:true});e.preventDefault();}
    });
  }
  get compact(){return this.#compact;}
  /** A selection reveals the map, never opens a panel. An explicitly opened
   * editor remains open so its existing navigation and editing flows work.
   */
  revealSelection(){
    if(this.#compact&&!this.#panels.navigation.panel.hidden)this.close('navigation');
  }
  set(name,open){
    const entry=this.#panels[name];entry.panel.hidden=!open;entry.toggle.setAttribute('aria-expanded',String(open));
  }
  open(name,{focus=false}={}){
    const entry=this.#panels[name];
    const other=Object.keys(this.#panels).find(key=>key!==name);
    const previousFocus=this.#compact&&this.#panels[other].panel.contains(document.activeElement);
    if(this.#compact)this.set(other,false);
    this.set(name,true);this.#last=name;
    if(focus||previousFocus)entry.close.focus();
  }
  close(name,{restore=false}={}){
    const entry=this.#panels[name];
    const focused=entry.panel.contains(document.activeElement);
    this.set(name,false);
    if(restore||focused)entry.toggle.focus();
    if(this.#last===name)this.#last=null;
  }
}
