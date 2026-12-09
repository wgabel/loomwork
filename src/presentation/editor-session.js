/** Draft and save lifecycle shared by the existing inspectors.
 * Rendering, navigation, messages and revision ownership stay with callers.
 */
export class EditorSession {
  #execute;#view=null;#pending=null;
  constructor(execute){this.#execute=execute;}
  beginView({writable,revision,announce=()=>{},confirmOtherDraft=()=>false,onSaved}){
    const view={writable,revision,announce,confirmOtherDraft,onSaved,controls:[],draftChecks:[],dirty:false};
    view.updateDirty=()=>{view.dirty=view.draftChecks.some(check=>check());};
    this.#view=view;
    return view;
  }
  clearView(){this.#view=null;}
  reset(){this.clearView();this.#pending=null;}
  get busy(){return Boolean(this.#pending||this.#view?.dirty);}
  canLeave({confirmDiscard=()=>false,discard,onPending}={}){
    if(this.#pending){onPending?.();return false;}
    if(!this.#view?.dirty)return true;
    if(!confirmDiscard())return false;
    if(discard){discard();this.#view?.updateDirty();}
    return true;
  }
  async run(view,command,ownDraft){
    if(view!==this.#view||this.#pending||!view.writable)return false;
    if(view.draftChecks.some(check=>check!==ownDraft&&check())&&!view.confirmOtherDraft())return false;
    const operation={};
    this.#pending=operation;
    const disabled=view.controls.map(control=>[control,control.disabled]);
    for(const [control] of disabled)control.disabled=true;
    view.announce('Saving…');
    try{
      await this.#execute(command,view.revision);
      if(this.#view===view&&this.#pending===operation){
        view.dirty=false;
        if(view.onSaved)view.onSaved();
        else view.announce('Changes saved','success');
      }
      return true;
    }catch(error){
      if(this.#view===view&&this.#pending===operation)view.announce(error.message,'error');
      return false;
    }finally{
      if(this.#view===view&&this.#pending===operation)for(const [control,wasDisabled] of disabled)control.disabled=wasDisabled;
      if(this.#pending===operation)this.#pending=null;
    }
  }
}
