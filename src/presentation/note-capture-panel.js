/** Sibling note pane. The existing inspector owns the borrowed form and
 * its revision/draft; this adapter only owns geometry, focus and the loan. */
export class NoteCapturePanel {
  #loan=null;#timer=null;
  constructor(workspace,panel,content,{back,focusCanvas,reducedMotion}){
    this.workspace=workspace;this.panel=panel;this.content=content;this.focusCanvas=focusCanvas;this.reducedMotion=reducedMotion;
    panel.querySelector('#note-capture-back').addEventListener('click',back);
    panel.addEventListener('transitionend',event=>{
      if(event.target===panel&&event.propertyName==='flex-basis'&&!this.open)this.finish();
    });
    reducedMotion.addEventListener('change',()=>{if(reducedMotion.matches&&!this.open)this.finish();});
  }
  get open(){return this.workspace.dataset.noteOpen==='true';}
  show(id,borrowed){
    this.finish();
    this.#loan=borrowed;this.panel.dataset.entityId=id;
    this.content.replaceChildren(borrowed.content);
    this.panel.inert=false;this.workspace.dataset.noteOpen='true';
    borrowed.input?.focus({preventScroll:true});
  }
  close({restoreFocus=true}={}){
    if(!this.open)return;
    this.workspace.dataset.noteOpen='false';this.panel.inert=true;
    if(restoreFocus)this.focusCanvas();
    // Keep the inert content mounted for the exit; release its original
    // inspector slots on completion, including an interrupted CSS transition.
    if(this.reducedMotion.matches)this.finish();
    else this.#timer=setTimeout(()=>{if(!this.open)this.finish();},400);
  }
  finish(){
    if(this.#timer!==null){clearTimeout(this.#timer);this.#timer=null;}
    if(this.#loan){this.#loan.release();this.#loan=null;}
    this.content.replaceChildren();delete this.panel.dataset.entityId;
  }
}
