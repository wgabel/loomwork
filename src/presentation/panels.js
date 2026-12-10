/** The navigation sidebar is the only workspace panel. Editors belong to
 * the contextual shell; opening navigation cannot create another editor. */
export class WorkspaceNavigation {
  #compact;#panel;#toggle;#close;
  constructor({panel,toggle,close,media=matchMedia('(max-width:900px)')}){
    this.#panel=panel;this.#toggle=toggle;this.#close=close;
    toggle.addEventListener('click',()=>panel.hidden?this.open():this.close());
    close.addEventListener('click',()=>this.close());
    const reset=()=>{
      this.#compact=media.matches;
      const focused=panel.contains(document.activeElement);
      this.set(!this.#compact);
      if(this.#compact&&focused)toggle.focus();
    };
    media.addEventListener('change',reset);reset();
    document.addEventListener('keydown',e=>{
      if(e.key!=='Escape'||e.defaultPrevented)return;
      const menu=document.getElementById('workspace-menu');
      if(menu?.open){menu.open=false;menu.querySelector('summary').focus();e.preventDefault();return;}
      if(!panel.hidden&&(this.#compact||panel.contains(document.activeElement))){this.close();e.preventDefault();}
    });
  }
  get compact(){return this.#compact;}
  revealSelection(){if(this.#compact&&!this.#panel.hidden)this.close({restore:false});}
  set(open){this.#panel.hidden=!open;this.#toggle.setAttribute('aria-expanded',String(open));}
  open(){this.set(true);this.#close.focus();}
  close({restore=true}={}){
    const focused=this.#panel.contains(document.activeElement);
    this.set(false);if(restore||focused)this.#toggle.focus();
  }
}
